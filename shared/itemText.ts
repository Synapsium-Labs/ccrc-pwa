// An item's text as one line of plain words, for every place that SUMMARISES it (a list row, a push, a mail subject,
// a notice, a card, a live region). The item's own page draws the Markdown; everywhere else the marks would read as noise.
//
// Ring: L0/L1, context Coordination. It imports nothing at all, because the PWA bundles `shared/*.ts` and the server
// reads the same file: ONE projection, so a surface cannot disagree with another about what a title says.
//
// It is a hand-written scanner, not a Markdown parser, and it removes only what an item writer MEANS as a mark: fences, inline
// code, asterisk emphasis, `~~`, links, images and autolinks (an address or a mail address in angle brackets). It KEEPS what old
// prose used as words: leading `#` and `> `, list markers, underscores (`snake_case`, `__init__`), a glob star
// (`src/*.ts`) and `5*3*2` (an asterisk run whose outer side is a letter, a digit, `/` or `.` is no emphasis), and a glob that
// ends a sentence (`Remove *.log. Keep src/* as it is.`: a run with `.` or `/` just inside its opener, or `/` just inside its
// closer, is no emphasis either), a backslash before punctuation and a character reference (`\\.`, `&amp;`), both as written,
// as the item page keeps them (fix round 1 of wave 186, A2). A paragraph's lines are read as one text, as the page reads them,
// so a code span or an emphasis across a soft line break is one mark (F7); `itemPlainLines` keeps the lines.
// Blocks the page draws as no words go too (wave 200, A6): a thematic break, a setext heading's underline, a table's
// delimiter row and the pipes around its cells (an escaped pipe in a cell is the pipe it holds), and a line-end backslash
// inside a paragraph (a line break on the page; the line form keeps it). Still shown as written: a link whose address is
// longer than `MAX_DEST`, which bounds the scan.
// Text with no marks comes back unchanged apart from its whitespace. Every scan is bounded: a hostile run of `*`, `[`, `~` or
// `<` costs steps linear in its length. Two shapes cost more: a run of link openers (`[a](`), each of which looks at most
// `MAX_DEST` characters ahead for its `)`, so up to `MAX_DEST` steps a character; and a series of backtick runs of rising
// length, about L·√L (each run looks ahead once for a closer of its own length, and a text of length L holds at most √(2L)
// different lengths). `itemPlainTextSteps` counts the steps, and the bounded-work case reads them (wave 200, A5).

const MAX_DEPTH = 8;
const MAX_DEST = 400;
/** CommonMark's two autolinks: an absolute address (a scheme, then no space or angle bracket) and a mail address. */
const URI_AUTOLINK = /^[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*$/;
const EMAIL_AUTOLINK = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

const isPunct = (c: string): boolean => c.length === 1 && c.charCodeAt(0) < 128 && /[!-/:-@[-`{-~]/.test(c);
const isSpace = (c: string | undefined): boolean => c === undefined || /\s/.test(c);
/** The outer side of an emphasis run may not be one of these: it is a word, a number, a path or a glob, not a mark. */
const wordish = (c: string | undefined): boolean => c !== undefined && (/[\p{L}\p{N}]/u.test(c) || c === '/' || c === '.');
/** After a closing run, a full stop ends the sentence (`*this*.`), so only a letter, a digit or `/` binds it; the item's
 *  renderer reads the same rule (`remarkItemGuard.ts`). */
const closeBound = (c: string | undefined): boolean => c !== undefined && (/[\p{L}\p{N}]/u.test(c) || c === '/');

/** Counts the scan's steps, one per character it looks at in a loop (the bounded-work case reads it: `itemPlainTextSteps`). */
interface Meter { n: number }

function runEnd(s: string, i: number, ch: string, m: Meter): number {
  let j = i;
  while (j < s.length && s[j] === ch) { j++; m.n++; }
  return j;
}

/** The index just past the `]` that closes the `[` at each position, or -1; one pass with a stack, so `[[[[` is linear. */
function bracketMatches(s: string, m: Meter): Int32Array {
  const match = new Int32Array(s.length).fill(-1);
  const stack: number[] = [];
  for (let i = 0; i < s.length; i++) {
    m.n++;
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '[') stack.push(i);
    else if (c === ']' && stack.length > 0) match[stack.pop()!] = i;
  }
  return match;
}

function inline(s: string, depth: number, meter: Meter): string {
  if (depth > MAX_DEPTH) return s;
  const brackets = s.includes('[') ? bracketMatches(s, meter) : null;
  const failed = new Set<string>();
  // A run length's first closer that turned out to end a glob (`src/*`) or to be bound (`*b*c`): every opener before it meets
  // that closer first, so each is refused at once, which keeps the scan linear.
  const globClose = new Map<string, number>();
  let out = '';
  let i = 0;
  while (i < s.length) {
    meter.n++;
    const c = s[i]!;
    // An escaped mark is no mark, and its backslash stays: old text reads as written (`ccrc-[0-9]+\\.log`).
    if (c === '\\' && i + 1 < s.length && isPunct(s[i + 1]!)) { out += s.slice(i, i + 2); i += 2; continue; }
    // A backslash at a line's end inside a paragraph is a line break on the page, so a summary reads a space (wave 200, A6).
    if (c === '\\' && s[i + 1] === '\n') { out += '\n'; i += 2; continue; }
    if (c === '`') {
      const end = runEnd(s, i, '`', meter);
      const n = end - i;
      let j = end;
      let close = -1;
      while (j < s.length) {
        meter.n++;
        if (s[j] !== '`') { j++; continue; }
        const e = runEnd(s, j, '`', meter);
        if (e - j === n) { close = j; break; }
        j = e;
      }
      if (close < 0) { out += s.slice(i, end); i = end; continue; }
      let body = s.slice(end, close);
      if (body.length > 2 && body.startsWith(' ') && body.endsWith(' ') && body.trim() !== '') body = body.slice(1, -1);
      out += body;
      i = close + n;
      continue;
    }
    if ((c === '[' || (c === '!' && s[i + 1] === '[')) && brackets !== null) {
      const open = c === '!' ? i + 1 : i;
      const m = brackets[open]!;
      if (m > open && s[m + 1] === '(') {
        let d = 1;
        let k = m + 2;
        const stop = Math.min(s.length, m + 2 + MAX_DEST);
        while (k < stop && d > 0) {
          meter.n++;
          if (s[k] === '\\') k++;
          else if (s[k] === '(') d++;
          else if (s[k] === ')') d--;
          k++;
        }
        if (d === 0) { out += inline(s.slice(open + 1, m), depth + 1, meter); i = k; continue; }
      }
      out += c; i++; continue;
    }
    if (c === '<') {
      const stop = Math.min(s.length, i + MAX_DEST);
      let k = i + 1;
      while (k < stop && s[k] !== '>' && s[k] !== '<' && !/\s/.test(s[k]!)) { k++; meter.n++; }
      const inner = s.slice(i + 1, k);
      if (k < stop && s[k] === '>' && (URI_AUTOLINK.test(inner) || EMAIL_AUTOLINK.test(inner))) { out += inner; i = k + 1; continue; }
      out += c; i++; continue;
    }
    if (c === '*' || c === '~') {
      const end = runEnd(s, i, c, meter);
      const n = end - i;
      const key = c + n;
      const ok = c === '*' ? n <= 3 : n === 2;
      const glob = s[end] === '.' || s[end] === '/' || (globClose.get(key) ?? -1) > i;
      if (ok && !glob && !failed.has(key) && !wordish(s[i - 1]) && !isSpace(s[end])) {
        let j = end;
        let close = -1;
        while (j < s.length) {
          meter.n++;
          if (s[j] === '\\') { j += 2; continue; }
          if (s[j] !== c) { j++; continue; }
          const e = runEnd(s, j, c, meter);
          if (e - j === n && !isSpace(s[j - 1])) { close = j; break; }
          j = e;
        }
        // The nearest closing run is the one the page's parser pairs, and the guard then refuses the pair when the closer ends
        // a glob (`src/*`) or is bound by what follows it (`*b*c`): the opener stays as written, and no later run closes it
        // (fix round 1 of wave 186, F7, the parity corpus).
        if (close >= 0 && (s[close - 1] === '/' || closeBound(s[close + n]))) globClose.set(key, close);
        else if (close >= 0) { out += inline(s.slice(end, close), depth + 1, meter); i = close + n; continue; }
        else failed.add(key);
      }
      out += s.slice(i, end); i = end; continue;
    }
    out += c; i++;
  }
  return out;
}

/** The text's lines outside a fence, read block by block: a run of non-blank lines is one paragraph, scanned as one text when
 *  `joined` (so a mark may cross a soft line break, as on the page), else line by line; a fenced block keeps its inner lines
 *  (fence lines and info string go). */
function plainBlocks(text: string, joined: boolean, meter: Meter): string[] {
  const lines = text.split(/\r\n|\r|\n/);
  const kept: string[] = [];
  let para: string[] = [];
  const flush = (): void => {
    if (para.length === 0) return;
    if (joined) kept.push(inline(para.join('\n'), 0, meter));
    else for (const l of para) kept.push(inline(l, 0, meter));
    para = [];
  };
  let fence: { ch: string; n: number } | null = null;
  // A table's cell count while its rows are read (they end at a blank line, a fence or a break), else null.
  let table: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    meter.n++;
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence === null) {
      if (m !== null && !(m[1]![0] === '`' && m[2]!.includes('`'))) { flush(); table = null; fence = { ch: m[1]![0]!, n: m[1]!.length }; continue; }
      if (line.trim() === '') { flush(); table = null; kept.push(''); continue; }
      // A thematic break, or a setext heading's underline under a paragraph, is drawn as no words (wave 200, A6).
      if (THEMATIC_BREAK.test(line) || (para.length > 0 && table === null && SETEXT_UNDERLINE.test(line))) { flush(); table = null; continue; }
      // A table: a header row, then a delimiter row of as many cells. It may interrupt a paragraph, as the page's parser lets it.
      const header: string[] | null = table === null && i + 1 < lines.length ? tableCells(line) : null;
      if (header !== null && header.length === tableDelimiter(lines[i + 1]!)) {
        flush();
        table = header.length;
        kept.push(header.map((c) => inline(c, 0, meter)).join(' '));
        i++;
        continue;
      }
      if (table !== null) { kept.push((tableCells(line) ?? [line]).map((c) => inline(c, 0, meter)).join(' ')); continue; }
      para.push(line);
    } else if (m !== null && m[1]![0] === fence.ch && m[1]!.length >= fence.n && m[2]!.trim() === '') {
      fence = null;
    } else {
      kept.push(line);
    }
  }
  flush();
  return kept;
}

/** A thematic break: three or more of one of `-`, `*` and `_`, with spaces between, indented at most three spaces. */
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** A setext heading's underline: a run of `=` or of `-`, indented at most three spaces. */
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;

/** A row's cells when the line holds an unescaped pipe, else null: the pipes at either end go, each cell is trimmed, and an
 *  escaped pipe is the pipe the cell holds (the page reads it so: `remarkItemGuard.ts`, wave 200 F8). Escapes are read in pairs,
 *  so an escaped backslash stays as written. */
function tableCells(line: string): string[] | null {
  const cells: string[] = [];
  let cell = '';
  let pipes = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '\\' && (line[i + 1] === '|' || line[i + 1] === '\\')) { cell += line[i + 1] === '|' ? '|' : '\\\\'; i++; continue; }
    if (c === '|') { cells.push(cell); cell = ''; pipes++; continue; }
    cell += c;
  }
  cells.push(cell);
  if (pipes === 0) return null;
  if (cells[0]!.trim() === '') cells.shift();
  if (cells.length > 0 && cells[cells.length - 1]!.trim() === '') cells.pop();
  return cells.map((c) => c.trim());
}

/** A delimiter row's cell count (`|---|:--:|`, each cell dashes with an optional colon at either end), or -1 for any other
 *  line. A row with no pipe is never one here, so a single `---` stays a heading's underline or a break. */
function tableDelimiter(line: string): number {
  const cells = tableCells(line);
  return cells !== null && cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c)) ? cells.length : -1;
}

/** Markdown item text as one line of plain text. A fenced block keeps its inner text (fence lines and info string go). */
export function itemPlainText(text: string): string {
  return plainBlocks(text, true, { n: 0 }).join(' ').replace(/\s+/g, ' ').trim();
}

/** The steps `itemPlainText` takes over a text, for the bounded-work case (wave 200, A5): it counts what the scan looks at, so
 *  the case asserts work, never wall-clock time. */
export function itemPlainTextSteps(text: string): number {
  const meter = { n: 0 };
  plainBlocks(text, true, meter);
  return meter.n;
}

/** The same projection, line by line: each line of the text as plain words, the lines joined by a newline, blank lines and
 *  fence lines dropped. For a summary that keeps a text's lines (a Waiting row's why of an action item, fix round 1 F6). */
export function itemPlainLines(text: string): string {
  return plainBlocks(text, false, { n: 0 }).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l !== '').join('\n');
}
