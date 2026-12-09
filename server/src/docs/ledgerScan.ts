// L1 (imports nothing, not even the shared kernel): the ledger scanner of the programme documents design (spec
// 2026-12-03 section 5.4; plan Task 2.3). It reads a programme ledger's lines, already split by the route, and returns the
// references a person wrote in it: inline links, and one-backtick code spans whose whole text is a repository path under one
// of the six section folders. It holds one state across lines (in a fence, in a comment, in indented code, or none) and
// follows the grammar table of section 5.4 row by row. It decides nothing about a reference: the extension, the
// programmes folder, an external address and the path gate are `ledgerReference`'s and the set decision's, later.
//
// THE BOUND. No Markdown library goes on the server and no regular expression runs here: every pass is an explicit index
// loop, and `steps` counts every read of one character by one pass. A pass reads a character at most a bounded number
// of times, so the total is at most 9 steps per character plus 2 per line on any input (the tests pin it on every hostile
// input of the design's table, and pin linearity at two sizes). What keeps each pass linear:
//   - a line's passes run in this order: the state read (fence closer, comment closer, the line's start), then ONE left to
//     right pass that finds code spans and comment openers, then ONE left to right link pass, then the references in order;
//   - a code span's closer is the next single-backtick run on the line, and a search that finds none is never repeated on
//     that line (`noSingle`), so unmatched backticks cost two reads a character at most;
//   - the link pass keeps the last `[` seen since the last `]`, and at a `](` finds the target's end in one lookup in a table
//     of the next space or `)`, built once per line from its end, so a failed link attempt reads nothing again and a
//     counted link's target, text and clean-up are read once, because accepted links never overlap; a target longer than
//     `targetMax` is skipped by its length alone (the passes before still count its characters, but it is never sliced,
//     cleaned or resolved), and no part of `maxRefs` is used;
//   - the span test reads a span's characters in three passes (folder gate, segment test, encoding) and no more.
//
// Two decisions the design leaves to the build: a reference on a plain line of the key section (not in a list item)
// counts, with `key` false, because the set takes every link in the ledger and "ignored" there means ignored as a key
// entry; and a link text cut to the title bound keeps `titleMax` characters in all, the ellipsis included.

export type LedgerRawRef =
  | { form: 'link'; target: string; text: string; key: boolean }
  | { form: 'span'; target: string; key: boolean };

export interface LedgerScanOptions {
  /** Stop at this many references (links, and spans that pass the span test, before duplicates collapse). */
  maxRefs: number;
  /** A link text is cleaned and then cut to this many characters, an ellipsis included. */
  titleMax: number;
  /**
   * A link whose target, as written, is longer than this many characters is not a reference: it is skipped before it is
   * sliced, cleaned or resolved, and before it counts towards `maxRefs`. The route passes the path gate's own figure, so
   * only a target padded past it (a long fragment, escapes, dot segments) around a path the gate would admit is lost, a
   * deliberate cost.
   */
  targetMax: number;
  /** The section folders a span may start with, as repository paths without a trailing slash. */
  folders: readonly string[];
}

export interface LedgerScan {
  /** In document order. A span carries a target already written relative to the ledger's folder. */
  refs: LedgerRawRef[];
  /** True when a top-level `## Key documents` heading was found. */
  keyHeading: boolean;
  /** True when the scan stopped because a further reference would have passed `maxRefs`. */
  capped: boolean;
  /** Every read of one character by one pass. */
  steps: number;
}

const SP = 32;
const TAB = 9;
const BANG = 33;
const HASH = 35;
const STAR = 42;
const PLUS = 43;
const COMMA = 44;
const DASH = 45;
const DOT = 46;
const SLASH = 47;
const COLON = 58;
const LT = 60;
const GT = 62;
const QUESTION = 63;
const LB = 91;
const RB = 93;
const UNDER = 95;
const TICK = 96;
const LBRACE = 123;
const RBRACE = 125;
const TILDE = 126;
const LP = 40;
const RP = 41;
/** `<!--`, compared character by character. */
const COMMENT_OPEN = [LT, BANG, DASH, DASH];
/** Where a ledger sits: `docs/superpowers/programs/<slug>.md`, so three folders up is the repository root. */
const LEDGER_ROOT = '../../../';
const KEY_HEADING = 'Key documents';
const ELLIPSIS = '…';

const isWs = (c: number): boolean => c === SP || c === TAB;
const isDigit = (c: number): boolean => c >= 48 && c <= 57;
const isHighSurrogate = (c: number): boolean => c >= 0xd800 && c <= 0xdbff;

/** A character a link text drops: the C0 and C1 controls, and the invisible separators and direction marks. */
function isDroppedControl(c: number): boolean {
  return c < 32 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029
    || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
}

/** A character of a span's path that fails the span test. */
function isBadPathChar(c: number): boolean {
  return c === SP || c === TAB || c === HASH || c === QUESTION || c === COLON || c === STAR || c === LB || c === RB
    || c === LBRACE || c === RBRACE || c === COMMA;
}

export function ledgerScan(lines: readonly string[], opts: LedgerScanOptions): LedgerScan {
  const { maxRefs, titleMax, targetMax } = opts;
  const folders = opts.folders.filter((f) => f.length > 0);
  const alive: number[] = new Array<number>(folders.length).fill(0);

  const refs: LedgerRawRef[] = [];
  let steps = 0;
  let capped = false;
  let keyHeading = false;

  // The state that lives across lines.
  let fenceCh = 0;
  let fenceLen = 0;
  let inComment = false;
  let inCode = false;
  /** The start of the ledger counts as after a blank line, as an indented first line is code in the reader. */
  let prevBlank = true;
  /** The last non-blank line was a list item or one of its continuation lines. */
  let listish = false;
  let keySection = false;
  /** The current line belongs to a list item of the key section. */
  let keyItem = false;

  // Scratch for one line, reused across lines. A dead entry is a code span or a comment, [start, end) in the line.
  const dA: number[] = [];
  const dB: number[] = [];
  /** 1 for a code span, 0 for a comment. */
  const dKind: number[] = [];
  /** 1 for a span that lies inside a counted link (its text or target), which then does not count on its own. */
  const dDrop: number[] = [];
  // A counted link: the `[` index, the text's end (the `]`), and the target's end (the `)`).
  const lOpen: number[] = [];
  const lTextEnd: number[] = [];
  const lTargetEnd: number[] = [];
  /** The next-space-or-`)` table of the line being read, built from its end on first need. */
  let nt = new Int32Array(1024);

  /** The start index of the `-->` that closes a comment, reading from `start`, or -1. Each character is read once. */
  const findCommentEnd = (line: string, start: number): number => {
    const n = line.length;
    let dashes = 0;
    for (let i = start; i < n; i++) {
      steps++;
      const c = line.charCodeAt(i);
      if (c === DASH) dashes++;
      else {
        if (c === GT && dashes >= 2) return i - 2;
        dashes = 0;
      }
    }
    return -1;
  };

  /** Does this line close the fence: at most three spaces, the opener's character in a run at least as long, then only spaces? */
  const fenceCloser = (line: string): boolean => {
    const n = line.length;
    let i = 0;
    while (i < n && i < 4 && line.charCodeAt(i) === SP) {
      i++;
      steps++;
    }
    if (i > 3 || i >= n) return false;
    steps++;
    if (line.charCodeAt(i) !== fenceCh) return false;
    let run = 0;
    while (i < n && line.charCodeAt(i) === fenceCh) {
      i++;
      run++;
      steps++;
    }
    if (run < fenceLen) return false;
    while (i < n) {
      steps++;
      if (!isWs(line.charCodeAt(i))) return false;
      i++;
    }
    return true;
  };

  /** Is the line from `i0` a list item's marker: `-`, `*` or `+`, or one to nine digits and `.` or `)`, then a space, a tab or the end? */
  const itemMarker = (line: string, i0: number): boolean => {
    const n = line.length;
    const c = line.charCodeAt(i0);
    if (c === DASH || c === STAR || c === PLUS) {
      steps++;
      if (i0 + 1 >= n) return true;
      steps++;
      return isWs(line.charCodeAt(i0 + 1));
    }
    if (!isDigit(c)) return false;
    let j = i0;
    while (j < n && j - i0 < 10 && isDigit(line.charCodeAt(j))) {
      j++;
      steps++;
    }
    if (j - i0 > 9 || j >= n) return false;
    steps++;
    const d = line.charCodeAt(j);
    if (d !== DOT && d !== RP) return false;
    if (j + 1 >= n) return true;
    steps++;
    return isWs(line.charCodeAt(j + 1));
  };

  /** Is the heading text (from `j`, after the `#` run) `Key documents`, once inline markup and closing `#` marks are stripped? */
  const isKeyHeading = (line: string, j: number): boolean => {
    const n = line.length;
    let s = j;
    while (s < n && isWs(line.charCodeAt(s))) {
      s++;
      steps++;
    }
    let e = n;
    while (e > s && isWs(line.charCodeAt(e - 1))) {
      e--;
      steps++;
    }
    let k = e;
    while (k > s && line.charCodeAt(k - 1) === HASH) {
      k--;
      steps++;
    }
    if (k < e && (k === s || isWs(line.charCodeAt(k - 1)))) {
      e = k;
      while (e > s && isWs(line.charCodeAt(e - 1))) {
        e--;
        steps++;
      }
    }
    let out = '';
    let p = s;
    while (p < e) {
      steps++;
      const c = line.charCodeAt(p);
      if (c === STAR || c === UNDER || c === TICK || c === LB) {
        p++;
        continue;
      }
      if (c === RB) {
        if (p + 1 < e && line.charCodeAt(p + 1) === LP) {
          // A link's target is not heading text: walk to its `)` once, and carry on after it (or end at the line's end).
          steps++;
          let q = p + 2;
          while (q < e && line.charCodeAt(q) !== RP) {
            steps++;
            q++;
          }
          p = q + 1;
          continue;
        }
        p++;
        continue;
      }
      out += line[p];
      if (out.length > 2 * KEY_HEADING.length) return false;
      p++;
    }
    return out.trim() === KEY_HEADING;
  };

  /** A link text for a title: marks and controls dropped, white space collapsed, trimmed, cut to `titleMax` with an ellipsis. */
  const cleanText = (line: string, a: number, b: number): string => {
    if (titleMax < 1) return '';
    let out = '';
    let pending = false;
    let cut = false;
    for (let p = a; p < b; p++) {
      steps++;
      const c = line.charCodeAt(p);
      if (c === TICK || c === STAR || c === UNDER) continue;
      if (c === SP || c === TAB || c === 0xa0) {
        if (out.length > 0) pending = true;
        continue;
      }
      if (isDroppedControl(c)) continue;
      if (out.length + (pending ? 2 : 1) > titleMax) {
        cut = true;
        break;
      }
      if (pending) out += ' ';
      pending = false;
      out += line[p];
    }
    if (!cut) return out;
    let kept = out.slice(0, titleMax - 1);
    if (kept.length > 0 && isHighSurrogate(kept.charCodeAt(kept.length - 1))) kept = kept.slice(0, -1);
    // White space is already collapsed to single spaces, so at most one trails the cut.
    if (kept.endsWith(' ')) kept = kept.slice(0, -1);
    return kept + ELLIPSIS;
  };

  /**
   * A span's text, line[s, e), as a target relative to the ledger's folder, or null when it fails the span test: no space at
   * either end, one of the caller's folders then `/`, and one or more clean segments, each percent-encoded.
   */
  const spanTarget = (line: string, s: number, e: number): string | null => {
    if (e - s < 1) return null;
    steps += e - s > 1 ? 2 : 1;
    if (isWs(line.charCodeAt(s)) || isWs(line.charCodeAt(e - 1))) return null;
    // The folder gate: each character of the text is read once while the folders still matching narrow down.
    let count = folders.length;
    for (let a = 0; a < count; a++) alive[a] = a;
    let matched = false;
    for (let k = 0; count > 0 && s + k < e && !matched; k++) {
      steps++;
      const ch = line.charCodeAt(s + k);
      let w = 0;
      for (let a = 0; a < count; a++) {
        const f = folders[alive[a]!]!;
        if (k === f.length) {
          if (ch === SLASH) matched = true;
        } else if (f.charCodeAt(k) === ch) alive[w++] = alive[a]!;
      }
      count = w;
    }
    if (!matched) return null;
    // The segment test, and the encoding of each segment (counted as its own pass).
    let out = LEDGER_ROOT;
    let segStart = s;
    for (let p = s; p <= e; p++) {
      if (p < e) {
        steps++;
        const c = line.charCodeAt(p);
        if (c !== SLASH) {
          if (isBadPathChar(c)) return null;
          continue;
        }
      }
      const len = p - segStart;
      if (len === 0) return null;
      if (line.charCodeAt(segStart) === DOT && (len === 1 || (len === 2 && line.charCodeAt(segStart + 1) === DOT))) return null;
      steps += len;
      let enc: string;
      try {
        enc = encodeURIComponent(line.slice(segStart, p));
      } catch {
        return null;
      }
      out += segStart === s ? enc : `/${enc}`;
      segStart = p + 1;
    }
    return out;
  };

  /** Reads one line's live text from `from`. Returns true when the scan must stop (the cap). */
  const processLine = (line: string, from: number, key: boolean): boolean => {
    const n = line.length;
    dA.length = 0;
    dB.length = 0;
    dKind.length = 0;
    dDrop.length = 0;
    lOpen.length = 0;
    lTextEnd.length = 0;
    lTargetEnd.length = 0;

    // Pass one: code spans first, and comment openers outside them.
    let noSingle = false;
    let i = from;
    while (i < n) {
      const c = line.charCodeAt(i);
      if (c === TICK) {
        steps++;
        let j = i + 1;
        while (j < n && line.charCodeAt(j) === TICK) {
          j++;
          steps++;
        }
        if (j - i === 1 && !noSingle) {
          let found = -1;
          let k = j;
          while (k < n) {
            steps++;
            if (line.charCodeAt(k) === TICK) {
              let m = k + 1;
              while (m < n && line.charCodeAt(m) === TICK) {
                m++;
                steps++;
              }
              if (m - k === 1) {
                found = k;
                k = m;
                break;
              }
              k = m;
              continue;
            }
            k++;
          }
          if (found >= 0) {
            dA.push(i);
            dB.push(found + 1);
            dKind.push(1);
            dDrop.push(0);
            i = found + 1;
            continue;
          }
          noSingle = true;
        }
        i = j;
        continue;
      }
      if (c === LT) {
        steps++;
        let m = 1;
        while (m < 4 && i + m < n) {
          steps++;
          if (line.charCodeAt(i + m) !== COMMENT_OPEN[m]) break;
          m++;
        }
        if (m === 4) {
          const k = findCommentEnd(line, i + 4);
          dA.push(i);
          dKind.push(0);
          dDrop.push(0);
          if (k < 0) {
            dB.push(n);
            inComment = true;
            i = n;
          } else {
            dB.push(k + 3);
            i = k + 3;
          }
          continue;
        }
        i++;
        continue;
      }
      steps++;
      i++;
    }

    // Pass two: links, over the live characters (a code span and a comment are jumped).
    const D = dA.length;
    let dp = 0;
    let lastOpen = -1;
    let openDp = 0;
    let prevC = 0;
    let ntBuilt = false;
    i = from;
    while (i < n) {
      while (dp < D && dB[dp]! <= i) dp++;
      if (dp < D && dA[dp]! <= i) {
        i = dB[dp]!;
        dp++;
        prevC = 0;
        continue;
      }
      steps++;
      const c = line.charCodeAt(i);
      if (c === LB) {
        lastOpen = prevC === BANG ? -1 : i;
        openDp = dp;
      } else if (c === RB) {
        let accepted = false;
        if (lastOpen >= 0 && i + 1 < n) {
          steps++;
          if (line.charCodeAt(i + 1) === LP) {
            if (!ntBuilt) {
              if (nt.length < n + 1) nt = new Int32Array(Math.max(n + 1, nt.length * 2));
              nt[n] = -1;
              for (let p = n - 1; p >= from; p--) {
                steps++;
                const t = line.charCodeAt(p);
                nt[p] = t === SP || t === TAB || t === RP ? p : nt[p + 1]!;
              }
              ntBuilt = true;
            }
            const e = nt[i + 2]!;
            if (e >= 0 && line.charCodeAt(e) === RP) {
              accepted = true;
              steps += e - (i + 2);
              lOpen.push(lastOpen);
              lTextEnd.push(i);
              lTargetEnd.push(e);
              let idx = openDp;
              while (idx < D && dA[idx]! <= e) {
                if (dKind[idx] === 1) dDrop[idx] = 1;
                idx++;
              }
              dp = idx;
              i = e + 1;
              lastOpen = -1;
              prevC = 0;
            }
          }
        }
        if (accepted) continue;
        lastOpen = -1;
      }
      prevC = c;
      i++;
    }

    // Pass three: the references in document order, links and the spans that count.
    let li = 0;
    let di = 0;
    const L = lOpen.length;
    for (;;) {
      while (di < D && (dKind[di] !== 1 || dDrop[di] === 1)) di++;
      const sPos = di < D ? dA[di]! : n + 1;
      const lPos = li < L ? lOpen[li]! : n + 1;
      if (sPos > n && lPos > n) break;
      if (lPos < sPos) {
        const textEnd = lTextEnd[li]!;
        // An overlong target is no reference, by its length alone (never sliced, cleaned or resolved), and it uses up no part
        // of `maxRefs`.
        if (lTargetEnd[li]! - (textEnd + 2) > targetMax) {
          li++;
          continue;
        }
        if (refs.length >= maxRefs) {
          capped = true;
          return true;
        }
        refs.push({
          form: 'link',
          target: line.slice(textEnd + 2, lTargetEnd[li]!),
          text: cleanText(line, lPos + 1, textEnd),
          key,
        });
        li++;
      } else {
        const target = spanTarget(line, sPos + 1, dB[di]! - 1);
        di++;
        if (target === null) continue;
        if (refs.length >= maxRefs) {
          capped = true;
          return true;
        }
        refs.push({ form: 'span', target, key });
      }
    }
    return false;
  };

  for (const line of lines) {
    const n = line.length;
    steps += 2;

    if (fenceCh !== 0) {
      if (fenceCloser(line)) fenceCh = 0;
      continue;
    }

    let from = 0;
    let key = false;
    if (inComment) {
      prevBlank = false;
      const k = findCommentEnd(line, 0);
      if (k < 0) continue;
      inComment = false;
      from = k + 3;
      key = keySection && keyItem;
    } else {
      // The line's start: indentation, then which kind of line it is.
      let i0 = 0;
      let indent = 0;
      while (i0 < n) {
        const c = line.charCodeAt(i0);
        if (c === SP) indent++;
        else if (c === TAB) indent = indent - (indent % 4) + 4;
        else break;
        i0++;
        steps++;
      }
      const blank = i0 === n;
      if (!blank) steps++;

      if (inCode) {
        if (blank) {
          prevBlank = true;
          continue;
        }
        if (indent >= 4) {
          prevBlank = false;
          continue;
        }
        inCode = false;
      }
      if (blank) {
        prevBlank = true;
        continue;
      }
      const afterBlank = prevBlank;
      prevBlank = false;
      if (indent >= 4 && afterBlank && !listish) {
        inCode = true;
        continue;
      }

      const first = line.charCodeAt(i0);
      let heading = false;
      let opened = false;
      if (indent <= 3 && (first === TICK || first === TILDE)) {
        // A fence opener: three or more of one character, and for a backtick fence an info string with no backtick.
        let j = i0;
        while (j < n && line.charCodeAt(j) === first) {
          j++;
          steps++;
        }
        if (j - i0 >= 3) {
          let ok = true;
          if (first === TICK) {
            for (let k = j; k < n; k++) {
              steps++;
              if (line.charCodeAt(k) === TICK) {
                ok = false;
                break;
              }
            }
          }
          if (ok) {
            fenceCh = first;
            fenceLen = j - i0;
            if (indent === 0) {
              listish = false;
              keyItem = false;
            }
            opened = true;
          }
        }
      }
      if (opened) continue;

      if (indent <= 3 && first === HASH) {
        let j = i0;
        while (j < n && line.charCodeAt(j) === HASH) {
          j++;
          steps++;
        }
        const level = j - i0;
        if (level <= 2) {
          if (j >= n) heading = true;
          else {
            steps++;
            heading = isWs(line.charCodeAt(j));
          }
        }
        if (heading) {
          // A level-one or level-two heading ends the key section; the first `## Key documents` opens it.
          keySection = false;
          if (level === 2 && !keyHeading && isKeyHeading(line, j)) {
            keyHeading = true;
            keySection = true;
          }
          listish = false;
          keyItem = false;
        }
      }
      if (!heading) {
        if ((indent <= 3 || listish) && itemMarker(line, i0)) {
          listish = true;
          if (indent <= 3) keyItem = keySection;
        } else if (!(indent >= 1 && listish)) {
          listish = false;
          keyItem = false;
        }
      }
      key = keySection && keyItem;
    }

    if (processLine(line, from, key)) break;
  }

  return { refs, keyHeading, capped, steps };
}
