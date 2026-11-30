// The box frames recipe's REDUCER and the receiver's CHECK (Desktop polish wave 187; plan
// docs/superpowers/plans/2026-11-26-box-frames-recipe.md section 5.2; the capture owner's calls 1549 and 1558, and its yes
// to packet 2 with its corrected rule 2). L0, pure: imports only `shared/` siblings, and no `node:*` module. The private-name
// matcher (`shared/private-names.mjs#hitsIn`, which needs `node:crypto`) is INJECTED by each caller as `scan`: the runner
// on the test box, and the lane and the read on the server.
//
// - `reduceFrame` runs ON THE TEST BOX, on the frame the driver read, before anything leaves the capture. The raw frame
//   then goes out of scope and is never written or sent.
// - `checkReducedFrame` is its own check, run by the server before the lane stores a frame and again before the read
//   serves one: every refusing rule, and `reduceFrame` with no box-side list must leave the text as it is. One function,
//   the reducer's, never a copy (the owner's condition 1).
//
// A frame the reducer cannot clear is REFUSED WHOLE with its rule word. Nothing is ever cut out to make one pass.
import { CREDENTIAL_MASKS } from './api.js';
import { frameTextFits, stripFrameSgr, type FramesPane, type FramesRefusal } from './framesResult.js';
import { CLASSES } from './models.js';

/** Whitespace erased, as `server/src/inject/send.ts`'s `squash` reads a box row: wrapping moves only spaces. */
const squash = (s: string): string => s.replace(/\s+/g, '');

/** The `ours` list as rule 2 reads it: each text squashed, the empty ones dropped. The one builder of that list: the
 *  reducer's own rule 2 and the shape rule's our-text class (`framesShape.ts`, wave 198) both call it. */
export const oursSquashed = (ours: readonly string[]): string[] => ours.map(squash).filter((o) => o !== '');

/** THE DECORATION LIST (the owner's corrected rule 2): the characters a row may carry around our text at its two ends and
 *  still be ours. The box's and a card's border characters, the prompt glyph (and its older `>`), the turn markers and
 *  spaces. A closed list, no pattern: a character not on it is foreign. */
export const FRAMES_DECORATION: readonly string[] = Object.freeze([
  '│', '╭', '╮', '╰', '╯', '❯', '>', '⏺', '●', '⎿', ' ', ' ',
]);
const DECOR = new Set(FRAMES_DECORATION);

/** A row's three spans by code point: the decoration it starts with, its content, the decoration it ends with. Exported
 *  for the shape rule's other-row class (`framesShape.ts`, wave 198), which reads a row's edges by this one rule. */
export function spans(row: string): { readonly lead: string; readonly content: string; readonly tail: string } {
  const cps = Array.from(row);
  let a = 0;
  while (a < cps.length && DECOR.has(cps[a]!)) a++;
  let b = cps.length;
  while (b > a && DECOR.has(cps[b - 1]!)) b--;
  return { lead: cps.slice(0, a).join(''), content: cps.slice(a, b).join(''), tail: cps.slice(b).join('') };
}

/** RULE 2: a row is ours when, SGR removed and the decoration stripped from its two ends, what is left is not empty and,
 *  squashed, is a run of one of `ours` (squashed). One foreign character anywhere and it is not. A wrapped turn's
 *  fragment is a run of our text, so it is ours. */
export function rowIsOurs(plainRow: string, oursSquashed: readonly string[]): boolean {
  const left = squash(spans(plainRow).content);
  return left !== '' && oursSquashed.some((o) => o.includes(left));
}

/** A rule row: a run of 10 or more `─`. Its label is kept byte for byte (rule 7). */
const RULE_RUN = /─{10,}/;
export const isRuleRow = (plainRow: string): boolean => RULE_RUN.test(plainRow);

/** RULE 8's one text: what the capture's status line prints, the recorder's `STATUSLINE_REPLY`
 *  (`agent/src/testbox/captureRecord.ts`). Held here, once, for both hosts: the server's check must know it and cannot import
 *  agent code. The recorder keeps its own literal, a legitimately different copy across a process boundary (it runs as its
 *  own type-stripped process and imports no local module), and `testbox-capture-frames-run.test.ts` holds the two equal. */
export const FRAMES_STATUS_TEXT = 'ccrc capture';

/** RULE 8, THE STATUS POSITION (review 4069's F3, the capture owner's condition, the coordinator's rule): the row directly
 *  under the frame's LOWEST rule row, which in a box frame is the box's lower rule, where a configured status line is drawn
 *  (measured on the recorded 2.1.291 panes). It fails closed: that row, spaces trimmed, must be exactly
 *  `FRAMES_STATUS_TEXT`, and no later row may hold the text again; a blank or missing row there refuses too. A frame with
 *  no rule row has no box and so no status position, and it is refused too (the coordinator's change 1, 39557): every
 *  recipe case draws the input box between its rules. Answers the status row's index, or `refused`. */
export function statusRowOf(plainRows: readonly string[]): number | 'refused' {
  let low = -1;
  plainRows.forEach((p, i) => { if (isRuleRow(p)) low = i; });
  if (low < 0) return 'refused';
  const at = low + 1;
  if (at >= plainRows.length || plainRows[at]!.trim() !== FRAMES_STATUS_TEXT) return 'refused';
  for (let i = at + 1; i < plainRows.length; i++) if (plainRows[i]!.includes(FRAMES_STATUS_TEXT)) return 'refused';
  return at;
}

/** RULE 4: a path-like run, whole or cut short (the owner's condition 2). It is two or more components around `/`, a
 *  leading `/` before two components, or an ellipsis or a home mark followed by `/`. */
export const PATH_LIKE = /(?:[\w.-]+\/){2,}|(?:\/[\w.-]+){2,}|(?:…|\.\.\.|~)\//;

/** RULE 5: a model's name, as a word, case-insensitive (the stand-in's own model name included). The classes are
 *  `shared/models.ts`'s `CLASSES`, never a second list of them. */
export const MODEL_WORD = new RegExp(String.raw`\b(?:${CLASSES.join('|')}|claude-[a-z0-9.-]+|ccrc-capture-stand-in)\b`, 'i');

/** RULE 6: an account or a plan. */
export const ACCOUNT_WORD = /api usage billing|\bclaude (?:pro|max|team|enterprise)\b|\borganization\b|\baccount\b|\bplan\b|@[a-z0-9-]+\.[a-z]/i;

/** The fixed texts a replaced row's content becomes. */
export const FRAMES_REPLACED = Object.freeze({ cwd: '‹working directory›', model: '‹model›', account: '‹account›' });
const TOKENS: readonly string[] = Object.values(FRAMES_REPLACED);

/** A private string of at most this many code points (a short user or host name) is matched as a whole word (the
 *  coordinator's ruling on review 4069's F4): bounded on each side by the text's edge or by a character that is not an
 *  ASCII letter, digit, dot, dash or underscore. A longer one is matched anywhere. No name is dropped.
 *
 *  FIXED ASCII, no engine asked (review 4161's A4, wave 197): the classes were the engine's letter and number classes,
 *  so an engine that knew a newer letter kept a name beside it that an older one replaced, and every non-ASCII letter
 *  kept the name beside it. A short name beside any character that is not one of these 66 is now the name, and its row
 *  is replaced: the direction that keeps less text. The only new replacement is a short name next to a non-ASCII letter
 *  or digit, or a mark, and no recorded result moves (the recorded panes carry no box strings). */
export const FRAMES_SHORT_PRIVATE_MAX = 3;
const WORD_BEFORE = /[A-Za-z0-9._-]$/;
const WORD_AFTER = /^[A-Za-z0-9._-]/;

/** Every index (in code units) at which `p` occurs in `text` as the reducer counts an occurrence. */
function privateAt(text: string, p: string): number[] {
  const short = Array.from(p).length <= FRAMES_SHORT_PRIVATE_MAX;
  const out: number[] = [];
  for (let i = text.indexOf(p); i !== -1; i = text.indexOf(p, i + 1)) {
    const j = i + p.length;
    if (!short || (!WORD_BEFORE.test(text.slice(Math.max(0, i - 2), i)) && !WORD_AFTER.test(text.slice(j, j + 2)))) out.push(i);
  }
  return out;
}
/** Each run of whitespace inside a row made one space. A row break is kept, so rule 9's reading of the rows joined by
 *  row breaks never joins two rows. */
const spaced = (s: string): string => s.replace(/[^\S\n]+/g, ' ');
/** Whether `text` holds one of `privates`, counted as `privateAt` counts it: on the text as drawn, and on the text and
 *  the strings less their marks (wave 197, item 5), so a mark inside a private string does not hide it.
 *
 *  SPACED TOO (review 4225's A7, wave 203): each reading is read once more with every run of whitespace, in the text and
 *  in the strings, made one space, so a string whose whitespace is drawn differently inside one row (two spaces, a
 *  no-break space, an ideographic space) is still the string, as it already was across two rows (the wrap rule's
 *  squashed reading). It joins no words, so the whole-word rule of a short name holds on it. Its recorded cost is 0 of
 *  the 147 recorded panes the recipe meets. This reading only replaces.
 *  The marks-removed reading is spaced AFTER its marks are removed (review 4358's F3), so a mark standing alone between
 *  two blanks leaves one space, not two, and does not hide the string.
 *  AND BEFORE (review 4372's A7, wave 211): spaced after, a string with a mark between blanks (`A <mark> B`) can come out
 *  three code points or fewer (`A B`), so the whole-word rule applies to it and a text that held it as round 1 read it
 *  (`xA <another mark><no-break space>By`) was kept. So both orders are read, and the reading holds wherever either did:
 *  no hit of round 1's order is lost. Its measured cost: 0 of the recorded panes and of the spaced corpus move (the task
 *  note's 12.3).
 *  THE SECOND ORDER ONLY REFUSES (review 4430's F1, the coordinator's ruling for wave 211's fix round 1): rule 3 replaces a
 *  row by the first order alone (`replacesPrivate`, `main`'s reading), and this reading of both orders is rule 9's, which
 *  refuses the frame. A row only the second order holds was replaced in round 1 of this wave, and a token continues
 *  nothing, so a shape that row headed over three rows, which `main` refuses, was kept with its rest stored; and a row
 *  holding another shape beside the string, which `main` refuses, was kept as a token. Read by rule 9 instead, such a row
 *  refuses the frame (unless rules 4 to 6 replace it first, as on `main`), and every frame `main` refuses is refused. */
function heldIn(text: string, privates: readonly string[], bothOrders: boolean): boolean {
  return [false, true].some((sp) => {
    const read = (s: string): string => (sp ? spaced(s) : s);
    const t = read(text);
    const bareReads = [(s: string): string => read(lessMarks(s)), ...(bothOrders ? [(s: string): string => lessMarks(read(s))] : [])];
    return privates.some((p) => privateAt(t, read(p)).length > 0)
      || bareReads.some((b) => { const bt = b(text); return privates.some((p) => { const q = b(p); return q !== '' && privateAt(bt, q).length > 0; }); });
  });
}
export const holdsPrivate = (text: string, privates: readonly string[]): boolean => heldIn(text, privates, true);
/** Whether rule 3 (and rule 7) replaces a row: `holdsPrivate` with the marks-removed reading spaced after only. */
const replacesPrivate = (text: string, privates: readonly string[]): boolean => heldIn(text, privates, false);

/** A row less the decoration at its end, and a row less the decoration at its start. */
const lessTail = (row: string): string => { const s = spans(row); return s.lead + s.content; };
const lessLead = (row: string): string => { const s = spans(row); return s.content + s.tail; };

/** THE WRAP RULE, on the box (review 4069's F2): a private string whose head ends one row and whose tail starts the next,
 *  at any split point, read on the rows as drawn and again with the decoration at the break stripped, so padding or a
 *  border between the halves does not hide it. SGR is already gone from both rows, so a colour change between the halves
 *  does not either. A wrap through a private string means the pane is not laid out as the recipe expects: the frame is
 *  refused whole, never repaired.
 *
 *  ANY NUMBER OF ROWS (wave 197, item 7): an occurrence that starts in row `i` and runs past its end is read through as
 *  many rows as it needs, each middle row wholly inside it, so a split across three rows or more is caught too. A middle
 *  row is read as drawn, or, with the decoration at the breaks stripped, as its content only (a row of a bordered box
 *  narrower than the pane holds only what fits between its borders). Each reading is read again less its marks, with the
 *  strings less theirs (item 5). The read stops once the middle rows are longer than the longest string, and at an empty
 *  or border-only middle row (review 4217's R3), after reading that row once. A wrap that keeps its trailing blanks can
 *  leave a ONE-SPACE row inside a string (a row ending exactly at the string's space, then a word exactly as wide as the
 *  row, or twice as wide); the capture's read drops trailing blanks, so it hands that row over empty, and the stop then
 *  keeps the second half: a stated limit (review 4225's A1, the task note's section 11).
 *
 *  SQUASHED TOO (review 4217's R1, the coordinator's fix round 1): a word wrap breaks a row AT a space and takes that space
 *  out, and a read may trim the blank it leaves, so a string that holds a space and is wrapped there was kept in its second
 *  half. Each reading is read once more with its whitespace squashed out, rows and strings alike, the straddle measured on
 *  the squashed head. A string of three characters or fewer, squashed, is not read so: it keeps the whole-word rule on the
 *  readings above (`bo` is not read in `therob` then `otruns`). The length is the SQUASHED one, so a string of four or
 *  more as written and three or fewer squashed (`Al B`), wrapped at its space, is kept (review 4225's A2). This reading
 *  only refuses. */
function privateFrom(rows: readonly string[], i: number, privates: readonly string[]): boolean {
  const longest = Math.max(...privates.map((p) => p.length));
  for (const strip of [false, true]) {
    for (const bare of [false, true]) {
      for (const sq of [false, true]) {
        const read = (s: string): string => { const t = bare ? lessMarks(s) : s; return sq ? squash(t) : t; };
        const ps = (bare ? privates.map(lessMarks) : privates).map((p) => (sq ? squash(p) : p))
          .filter((p) => p !== '' && (!sq || Array.from(p).length > FRAMES_SHORT_PRIVATE_MAX));
        const head = read(strip ? lessTail(rows[i]!) : rows[i]!);
        let joined = head;
        for (let j = i + 1; j < rows.length; j++) {
          const upTo = joined + read(strip ? lessLead(rows[j]!) : rows[j]!);
          for (const p of ps) if (privateAt(upTo, p).some((k) => k < head.length && k + p.length > head.length)) return true;
          // R3: never read through an empty or border-only row. After the check above, so that row is read once (review
          // 4225's O3, a case); at the end of this body instead it would answer the same, since `joined` is read only by
          // the next pass (the task note's 11.2).
          if (spans(rows[j]!).content === '') break;
          joined += read(strip ? spans(rows[j]!).content : rows[j]!);
          if (joined.length - head.length >= longest) break;
        }
      }
    }
  }
  return false;
}

/** The first run of a row's content (after its leading decoration and any further leading whitespace), and whether it
 *  reads as the tail of a path: it holds a `/`. The whitespace skip is review 4168's F1: a content that begins with a
 *  Unicode space off the decoration list (U+3000, U+2000 to U+200A, U+202F, U+205F, U+1680) read as no run at all, so a
 *  path after it was kept. Those spaces stay off the decoration list, so the straddle test still sees U+3000 first. */
const pathTail = (row: string): boolean => (/^\s*(\S+)/u.exec(spans(row).content)?.[1] ?? '').includes('/');

/** THE ONE-CELL TABLE (review 4109's R1, the coordinator's rulings 1 and 2 on wave 195, and on review 4133's F2): every
 *  code point the Unicode Character Database file EastAsianWidth-17.0.0.txt lists as N (neutral), Na (narrow), H
 *  (halfwidth) or A (ambiguous), adjacent ranges merged, as inclusive `[first, last]` pairs in code point order. Every
 *  other code point counts two cells: what the file lists as W (wide) or F (fullwidth), and what it does not list at all.
 *  Every unlisted code point is unassigned in Unicode 17.0 (the file lists every assigned one), but not every unassigned
 *  one is unlisted: the file also lists 56,166 unassigned code points, all as W (reserved ranges of the CJK blocks and
 *  planes 2 and 3), so they count two cells as well. So UNKNOWN IS RELATIVE TO
 *  THE TABLE, NEVER TO THE ENGINE: the answer for a code point is the same on every engine version, and a code point
 *  assigned after 17.0 counts two cells until a newer data file says otherwise.
 *
 *  GENERATED, never edited by hand: the fixture `server/test/fixtures/unicode-east-asian-width.txt` IS that public data
 *  file, byte for byte (a case pins its sha256), and the table case in `server/test/frames-reduce.test.ts` parses it,
 *  merges the one-cell lines, prints this table's source text from them, and fails unless this table is that text, so
 *  the two cannot drift: a new data file version is a new fixture, and the case's own expected text is what goes here.
 *  Numbers, not regular expression escapes, so the table is ASCII by construction (a case holds that too). The engine's
 *  regular expressions have no East Asian Width property, so no property escape can stand in. */
export const FRAMES_ONE_CELL_RANGES: readonly (readonly [number, number])[] = Object.freeze([
  [0x0000, 0x0377], [0x037A, 0x037F], [0x0384, 0x038A], [0x038C, 0x038C], [0x038E, 0x03A1], [0x03A3, 0x052F], [0x0531, 0x0556], [0x0559, 0x058A],
  [0x058D, 0x058F], [0x0591, 0x05C7], [0x05D0, 0x05EA], [0x05EF, 0x05F4], [0x0600, 0x070D], [0x070F, 0x074A], [0x074D, 0x07B1], [0x07C0, 0x07FA],
  [0x07FD, 0x082D], [0x0830, 0x083E], [0x0840, 0x085B], [0x085E, 0x085E], [0x0860, 0x086A], [0x0870, 0x0891], [0x0897, 0x0983], [0x0985, 0x098C],
  [0x098F, 0x0990], [0x0993, 0x09A8], [0x09AA, 0x09B0], [0x09B2, 0x09B2], [0x09B6, 0x09B9], [0x09BC, 0x09C4], [0x09C7, 0x09C8], [0x09CB, 0x09CE],
  [0x09D7, 0x09D7], [0x09DC, 0x09DD], [0x09DF, 0x09E3], [0x09E6, 0x09FE], [0x0A01, 0x0A03], [0x0A05, 0x0A0A], [0x0A0F, 0x0A10], [0x0A13, 0x0A28],
  [0x0A2A, 0x0A30], [0x0A32, 0x0A33], [0x0A35, 0x0A36], [0x0A38, 0x0A39], [0x0A3C, 0x0A3C], [0x0A3E, 0x0A42], [0x0A47, 0x0A48], [0x0A4B, 0x0A4D],
  [0x0A51, 0x0A51], [0x0A59, 0x0A5C], [0x0A5E, 0x0A5E], [0x0A66, 0x0A76], [0x0A81, 0x0A83], [0x0A85, 0x0A8D], [0x0A8F, 0x0A91], [0x0A93, 0x0AA8],
  [0x0AAA, 0x0AB0], [0x0AB2, 0x0AB3], [0x0AB5, 0x0AB9], [0x0ABC, 0x0AC5], [0x0AC7, 0x0AC9], [0x0ACB, 0x0ACD], [0x0AD0, 0x0AD0], [0x0AE0, 0x0AE3],
  [0x0AE6, 0x0AF1], [0x0AF9, 0x0AFF], [0x0B01, 0x0B03], [0x0B05, 0x0B0C], [0x0B0F, 0x0B10], [0x0B13, 0x0B28], [0x0B2A, 0x0B30], [0x0B32, 0x0B33],
  [0x0B35, 0x0B39], [0x0B3C, 0x0B44], [0x0B47, 0x0B48], [0x0B4B, 0x0B4D], [0x0B55, 0x0B57], [0x0B5C, 0x0B5D], [0x0B5F, 0x0B63], [0x0B66, 0x0B77],
  [0x0B82, 0x0B83], [0x0B85, 0x0B8A], [0x0B8E, 0x0B90], [0x0B92, 0x0B95], [0x0B99, 0x0B9A], [0x0B9C, 0x0B9C], [0x0B9E, 0x0B9F], [0x0BA3, 0x0BA4],
  [0x0BA8, 0x0BAA], [0x0BAE, 0x0BB9], [0x0BBE, 0x0BC2], [0x0BC6, 0x0BC8], [0x0BCA, 0x0BCD], [0x0BD0, 0x0BD0], [0x0BD7, 0x0BD7], [0x0BE6, 0x0BFA],
  [0x0C00, 0x0C0C], [0x0C0E, 0x0C10], [0x0C12, 0x0C28], [0x0C2A, 0x0C39], [0x0C3C, 0x0C44], [0x0C46, 0x0C48], [0x0C4A, 0x0C4D], [0x0C55, 0x0C56],
  [0x0C58, 0x0C5A], [0x0C5C, 0x0C5D], [0x0C60, 0x0C63], [0x0C66, 0x0C6F], [0x0C77, 0x0C8C], [0x0C8E, 0x0C90], [0x0C92, 0x0CA8], [0x0CAA, 0x0CB3],
  [0x0CB5, 0x0CB9], [0x0CBC, 0x0CC4], [0x0CC6, 0x0CC8], [0x0CCA, 0x0CCD], [0x0CD5, 0x0CD6], [0x0CDC, 0x0CDE], [0x0CE0, 0x0CE3], [0x0CE6, 0x0CEF],
  [0x0CF1, 0x0CF3], [0x0D00, 0x0D0C], [0x0D0E, 0x0D10], [0x0D12, 0x0D44], [0x0D46, 0x0D48], [0x0D4A, 0x0D4F], [0x0D54, 0x0D63], [0x0D66, 0x0D7F],
  [0x0D81, 0x0D83], [0x0D85, 0x0D96], [0x0D9A, 0x0DB1], [0x0DB3, 0x0DBB], [0x0DBD, 0x0DBD], [0x0DC0, 0x0DC6], [0x0DCA, 0x0DCA], [0x0DCF, 0x0DD4],
  [0x0DD6, 0x0DD6], [0x0DD8, 0x0DDF], [0x0DE6, 0x0DEF], [0x0DF2, 0x0DF4], [0x0E01, 0x0E3A], [0x0E3F, 0x0E5B], [0x0E81, 0x0E82], [0x0E84, 0x0E84],
  [0x0E86, 0x0E8A], [0x0E8C, 0x0EA3], [0x0EA5, 0x0EA5], [0x0EA7, 0x0EBD], [0x0EC0, 0x0EC4], [0x0EC6, 0x0EC6], [0x0EC8, 0x0ECE], [0x0ED0, 0x0ED9],
  [0x0EDC, 0x0EDF], [0x0F00, 0x0F47], [0x0F49, 0x0F6C], [0x0F71, 0x0F97], [0x0F99, 0x0FBC], [0x0FBE, 0x0FCC], [0x0FCE, 0x0FDA], [0x1000, 0x10C5],
  [0x10C7, 0x10C7], [0x10CD, 0x10CD], [0x10D0, 0x10FF], [0x1160, 0x1248], [0x124A, 0x124D], [0x1250, 0x1256], [0x1258, 0x1258], [0x125A, 0x125D],
  [0x1260, 0x1288], [0x128A, 0x128D], [0x1290, 0x12B0], [0x12B2, 0x12B5], [0x12B8, 0x12BE], [0x12C0, 0x12C0], [0x12C2, 0x12C5], [0x12C8, 0x12D6],
  [0x12D8, 0x1310], [0x1312, 0x1315], [0x1318, 0x135A], [0x135D, 0x137C], [0x1380, 0x1399], [0x13A0, 0x13F5], [0x13F8, 0x13FD], [0x1400, 0x169C],
  [0x16A0, 0x16F8], [0x1700, 0x1715], [0x171F, 0x1736], [0x1740, 0x1753], [0x1760, 0x176C], [0x176E, 0x1770], [0x1772, 0x1773], [0x1780, 0x17DD],
  [0x17E0, 0x17E9], [0x17F0, 0x17F9], [0x1800, 0x1819], [0x1820, 0x1878], [0x1880, 0x18AA], [0x18B0, 0x18F5], [0x1900, 0x191E], [0x1920, 0x192B],
  [0x1930, 0x193B], [0x1940, 0x1940], [0x1944, 0x196D], [0x1970, 0x1974], [0x1980, 0x19AB], [0x19B0, 0x19C9], [0x19D0, 0x19DA], [0x19DE, 0x1A1B],
  [0x1A1E, 0x1A5E], [0x1A60, 0x1A7C], [0x1A7F, 0x1A89], [0x1A90, 0x1A99], [0x1AA0, 0x1AAD], [0x1AB0, 0x1ADD], [0x1AE0, 0x1AEB], [0x1B00, 0x1B4C],
  [0x1B4E, 0x1BF3], [0x1BFC, 0x1C37], [0x1C3B, 0x1C49], [0x1C4D, 0x1C8A], [0x1C90, 0x1CBA], [0x1CBD, 0x1CC7], [0x1CD0, 0x1CFA], [0x1D00, 0x1F15],
  [0x1F18, 0x1F1D], [0x1F20, 0x1F45], [0x1F48, 0x1F4D], [0x1F50, 0x1F57], [0x1F59, 0x1F59], [0x1F5B, 0x1F5B], [0x1F5D, 0x1F5D], [0x1F5F, 0x1F7D],
  [0x1F80, 0x1FB4], [0x1FB6, 0x1FC4], [0x1FC6, 0x1FD3], [0x1FD6, 0x1FDB], [0x1FDD, 0x1FEF], [0x1FF2, 0x1FF4], [0x1FF6, 0x1FFE], [0x2000, 0x2064],
  [0x2066, 0x2071], [0x2074, 0x208E], [0x2090, 0x209C], [0x20A0, 0x20C1], [0x20D0, 0x20F0], [0x2100, 0x218B], [0x2190, 0x2319], [0x231C, 0x2328],
  [0x232B, 0x23E8], [0x23ED, 0x23EF], [0x23F1, 0x23F2], [0x23F4, 0x2429], [0x2440, 0x244A], [0x2460, 0x25FC], [0x25FF, 0x2613], [0x2616, 0x262F],
  [0x2638, 0x2647], [0x2654, 0x267E], [0x2680, 0x2689], [0x2690, 0x2692], [0x2694, 0x26A0], [0x26A2, 0x26A9], [0x26AC, 0x26BC], [0x26BF, 0x26C3],
  [0x26C6, 0x26CD], [0x26CF, 0x26D3], [0x26D5, 0x26E9], [0x26EB, 0x26F1], [0x26F4, 0x26F4], [0x26F6, 0x26F9], [0x26FB, 0x26FC], [0x26FE, 0x2704],
  [0x2706, 0x2709], [0x270C, 0x2727], [0x2729, 0x274B], [0x274D, 0x274D], [0x274F, 0x2752], [0x2756, 0x2756], [0x2758, 0x2794], [0x2798, 0x27AF],
  [0x27B1, 0x27BE], [0x27C0, 0x2B1A], [0x2B1D, 0x2B4F], [0x2B51, 0x2B54], [0x2B56, 0x2B73], [0x2B76, 0x2CF3], [0x2CF9, 0x2D25], [0x2D27, 0x2D27],
  [0x2D2D, 0x2D2D], [0x2D30, 0x2D67], [0x2D6F, 0x2D70], [0x2D7F, 0x2D96], [0x2DA0, 0x2DA6], [0x2DA8, 0x2DAE], [0x2DB0, 0x2DB6], [0x2DB8, 0x2DBE],
  [0x2DC0, 0x2DC6], [0x2DC8, 0x2DCE], [0x2DD0, 0x2DD6], [0x2DD8, 0x2DDE], [0x2DE0, 0x2E5D], [0x303F, 0x303F], [0x3248, 0x324F], [0xA4D0, 0xA62B],
  [0xA640, 0xA6F7], [0xA700, 0xA7DC], [0xA7F1, 0xA82C], [0xA830, 0xA839], [0xA840, 0xA877], [0xA880, 0xA8C5], [0xA8CE, 0xA8D9], [0xA8E0, 0xA953],
  [0xA95F, 0xA95F], [0xA980, 0xA9CD], [0xA9CF, 0xA9D9], [0xA9DE, 0xA9FE], [0xAA00, 0xAA36], [0xAA40, 0xAA4D], [0xAA50, 0xAA59], [0xAA5C, 0xAAC2],
  [0xAADB, 0xAAF6], [0xAB01, 0xAB06], [0xAB09, 0xAB0E], [0xAB11, 0xAB16], [0xAB20, 0xAB26], [0xAB28, 0xAB2E], [0xAB30, 0xAB6B], [0xAB70, 0xABED],
  [0xABF0, 0xABF9], [0xD7B0, 0xD7C6], [0xD7CB, 0xD7FB], [0xD800, 0xF8FF], [0xFB00, 0xFB06], [0xFB13, 0xFB17], [0xFB1D, 0xFB36], [0xFB38, 0xFB3C],
  [0xFB3E, 0xFB3E], [0xFB40, 0xFB41], [0xFB43, 0xFB44], [0xFB46, 0xFDCF], [0xFDF0, 0xFE0F], [0xFE20, 0xFE2F], [0xFE70, 0xFE74], [0xFE76, 0xFEFC],
  [0xFEFF, 0xFEFF], [0xFF61, 0xFFBE], [0xFFC2, 0xFFC7], [0xFFCA, 0xFFCF], [0xFFD2, 0xFFD7], [0xFFDA, 0xFFDC], [0xFFE8, 0xFFEE], [0xFFF9, 0xFFFD],
  [0x10000, 0x1000B], [0x1000D, 0x10026], [0x10028, 0x1003A], [0x1003C, 0x1003D], [0x1003F, 0x1004D], [0x10050, 0x1005D], [0x10080, 0x100FA], [0x10100, 0x10102],
  [0x10107, 0x10133], [0x10137, 0x1018E], [0x10190, 0x1019C], [0x101A0, 0x101A0], [0x101D0, 0x101FD], [0x10280, 0x1029C], [0x102A0, 0x102D0], [0x102E0, 0x102FB],
  [0x10300, 0x10323], [0x1032D, 0x1034A], [0x10350, 0x1037A], [0x10380, 0x1039D], [0x1039F, 0x103C3], [0x103C8, 0x103D5], [0x10400, 0x1049D], [0x104A0, 0x104A9],
  [0x104B0, 0x104D3], [0x104D8, 0x104FB], [0x10500, 0x10527], [0x10530, 0x10563], [0x1056F, 0x1057A], [0x1057C, 0x1058A], [0x1058C, 0x10592], [0x10594, 0x10595],
  [0x10597, 0x105A1], [0x105A3, 0x105B1], [0x105B3, 0x105B9], [0x105BB, 0x105BC], [0x105C0, 0x105F3], [0x10600, 0x10736], [0x10740, 0x10755], [0x10760, 0x10767],
  [0x10780, 0x10785], [0x10787, 0x107B0], [0x107B2, 0x107BA], [0x10800, 0x10805], [0x10808, 0x10808], [0x1080A, 0x10835], [0x10837, 0x10838], [0x1083C, 0x1083C],
  [0x1083F, 0x10855], [0x10857, 0x1089E], [0x108A7, 0x108AF], [0x108E0, 0x108F2], [0x108F4, 0x108F5], [0x108FB, 0x1091B], [0x1091F, 0x10939], [0x1093F, 0x10959],
  [0x10980, 0x109B7], [0x109BC, 0x109CF], [0x109D2, 0x10A03], [0x10A05, 0x10A06], [0x10A0C, 0x10A13], [0x10A15, 0x10A17], [0x10A19, 0x10A35], [0x10A38, 0x10A3A],
  [0x10A3F, 0x10A48], [0x10A50, 0x10A58], [0x10A60, 0x10A9F], [0x10AC0, 0x10AE6], [0x10AEB, 0x10AF6], [0x10B00, 0x10B35], [0x10B39, 0x10B55], [0x10B58, 0x10B72],
  [0x10B78, 0x10B91], [0x10B99, 0x10B9C], [0x10BA9, 0x10BAF], [0x10C00, 0x10C48], [0x10C80, 0x10CB2], [0x10CC0, 0x10CF2], [0x10CFA, 0x10D27], [0x10D30, 0x10D39],
  [0x10D40, 0x10D65], [0x10D69, 0x10D85], [0x10D8E, 0x10D8F], [0x10E60, 0x10E7E], [0x10E80, 0x10EA9], [0x10EAB, 0x10EAD], [0x10EB0, 0x10EB1], [0x10EC2, 0x10EC7],
  [0x10ED0, 0x10ED8], [0x10EFA, 0x10F27], [0x10F30, 0x10F59], [0x10F70, 0x10F89], [0x10FB0, 0x10FCB], [0x10FE0, 0x10FF6], [0x11000, 0x1104D], [0x11052, 0x11075],
  [0x1107F, 0x110C2], [0x110CD, 0x110CD], [0x110D0, 0x110E8], [0x110F0, 0x110F9], [0x11100, 0x11134], [0x11136, 0x11147], [0x11150, 0x11176], [0x11180, 0x111DF],
  [0x111E1, 0x111F4], [0x11200, 0x11211], [0x11213, 0x11241], [0x11280, 0x11286], [0x11288, 0x11288], [0x1128A, 0x1128D], [0x1128F, 0x1129D], [0x1129F, 0x112A9],
  [0x112B0, 0x112EA], [0x112F0, 0x112F9], [0x11300, 0x11303], [0x11305, 0x1130C], [0x1130F, 0x11310], [0x11313, 0x11328], [0x1132A, 0x11330], [0x11332, 0x11333],
  [0x11335, 0x11339], [0x1133B, 0x11344], [0x11347, 0x11348], [0x1134B, 0x1134D], [0x11350, 0x11350], [0x11357, 0x11357], [0x1135D, 0x11363], [0x11366, 0x1136C],
  [0x11370, 0x11374], [0x11380, 0x11389], [0x1138B, 0x1138B], [0x1138E, 0x1138E], [0x11390, 0x113B5], [0x113B7, 0x113C0], [0x113C2, 0x113C2], [0x113C5, 0x113C5],
  [0x113C7, 0x113CA], [0x113CC, 0x113D5], [0x113D7, 0x113D8], [0x113E1, 0x113E2], [0x11400, 0x1145B], [0x1145D, 0x11461], [0x11480, 0x114C7], [0x114D0, 0x114D9],
  [0x11580, 0x115B5], [0x115B8, 0x115DD], [0x11600, 0x11644], [0x11650, 0x11659], [0x11660, 0x1166C], [0x11680, 0x116B9], [0x116C0, 0x116C9], [0x116D0, 0x116E3],
  [0x11700, 0x1171A], [0x1171D, 0x1172B], [0x11730, 0x11746], [0x11800, 0x1183B], [0x118A0, 0x118F2], [0x118FF, 0x11906], [0x11909, 0x11909], [0x1190C, 0x11913],
  [0x11915, 0x11916], [0x11918, 0x11935], [0x11937, 0x11938], [0x1193B, 0x11946], [0x11950, 0x11959], [0x119A0, 0x119A7], [0x119AA, 0x119D7], [0x119DA, 0x119E4],
  [0x11A00, 0x11A47], [0x11A50, 0x11AA2], [0x11AB0, 0x11AF8], [0x11B00, 0x11B09], [0x11B60, 0x11B67], [0x11BC0, 0x11BE1], [0x11BF0, 0x11BF9], [0x11C00, 0x11C08],
  [0x11C0A, 0x11C36], [0x11C38, 0x11C45], [0x11C50, 0x11C6C], [0x11C70, 0x11C8F], [0x11C92, 0x11CA7], [0x11CA9, 0x11CB6], [0x11D00, 0x11D06], [0x11D08, 0x11D09],
  [0x11D0B, 0x11D36], [0x11D3A, 0x11D3A], [0x11D3C, 0x11D3D], [0x11D3F, 0x11D47], [0x11D50, 0x11D59], [0x11D60, 0x11D65], [0x11D67, 0x11D68], [0x11D6A, 0x11D8E],
  [0x11D90, 0x11D91], [0x11D93, 0x11D98], [0x11DA0, 0x11DA9], [0x11DB0, 0x11DDB], [0x11DE0, 0x11DE9], [0x11EE0, 0x11EF8], [0x11F00, 0x11F10], [0x11F12, 0x11F3A],
  [0x11F3E, 0x11F5A], [0x11FB0, 0x11FB0], [0x11FC0, 0x11FF1], [0x11FFF, 0x12399], [0x12400, 0x1246E], [0x12470, 0x12474], [0x12480, 0x12543], [0x12F90, 0x12FF2],
  [0x13000, 0x13455], [0x13460, 0x143FA], [0x14400, 0x14646], [0x16100, 0x16139], [0x16800, 0x16A38], [0x16A40, 0x16A5E], [0x16A60, 0x16A69], [0x16A6E, 0x16ABE],
  [0x16AC0, 0x16AC9], [0x16AD0, 0x16AED], [0x16AF0, 0x16AF5], [0x16B00, 0x16B45], [0x16B50, 0x16B59], [0x16B5B, 0x16B61], [0x16B63, 0x16B77], [0x16B7D, 0x16B8F],
  [0x16D40, 0x16D79], [0x16E40, 0x16E9A], [0x16EA0, 0x16EB8], [0x16EBB, 0x16ED3], [0x16F00, 0x16F4A], [0x16F4F, 0x16F87], [0x16F8F, 0x16F9F], [0x1BC00, 0x1BC6A],
  [0x1BC70, 0x1BC7C], [0x1BC80, 0x1BC88], [0x1BC90, 0x1BC99], [0x1BC9C, 0x1BCA3], [0x1CC00, 0x1CCFC], [0x1CD00, 0x1CEB3], [0x1CEBA, 0x1CED0], [0x1CEE0, 0x1CEF0],
  [0x1CF00, 0x1CF2D], [0x1CF30, 0x1CF46], [0x1CF50, 0x1CFC3], [0x1D000, 0x1D0F5], [0x1D100, 0x1D126], [0x1D129, 0x1D1EA], [0x1D200, 0x1D245], [0x1D2C0, 0x1D2D3],
  [0x1D2E0, 0x1D2F3], [0x1D377, 0x1D378], [0x1D400, 0x1D454], [0x1D456, 0x1D49C], [0x1D49E, 0x1D49F], [0x1D4A2, 0x1D4A2], [0x1D4A5, 0x1D4A6], [0x1D4A9, 0x1D4AC],
  [0x1D4AE, 0x1D4B9], [0x1D4BB, 0x1D4BB], [0x1D4BD, 0x1D4C3], [0x1D4C5, 0x1D505], [0x1D507, 0x1D50A], [0x1D50D, 0x1D514], [0x1D516, 0x1D51C], [0x1D51E, 0x1D539],
  [0x1D53B, 0x1D53E], [0x1D540, 0x1D544], [0x1D546, 0x1D546], [0x1D54A, 0x1D550], [0x1D552, 0x1D6A5], [0x1D6A8, 0x1D7CB], [0x1D7CE, 0x1DA8B], [0x1DA9B, 0x1DA9F],
  [0x1DAA1, 0x1DAAF], [0x1DF00, 0x1DF1E], [0x1DF25, 0x1DF2A], [0x1E000, 0x1E006], [0x1E008, 0x1E018], [0x1E01B, 0x1E021], [0x1E023, 0x1E024], [0x1E026, 0x1E02A],
  [0x1E030, 0x1E06D], [0x1E08F, 0x1E08F], [0x1E100, 0x1E12C], [0x1E130, 0x1E13D], [0x1E140, 0x1E149], [0x1E14E, 0x1E14F], [0x1E290, 0x1E2AE], [0x1E2C0, 0x1E2F9],
  [0x1E2FF, 0x1E2FF], [0x1E4D0, 0x1E4F9], [0x1E5D0, 0x1E5FA], [0x1E5FF, 0x1E5FF], [0x1E6C0, 0x1E6DE], [0x1E6E0, 0x1E6F5], [0x1E6FE, 0x1E6FF], [0x1E7E0, 0x1E7E6],
  [0x1E7E8, 0x1E7EB], [0x1E7ED, 0x1E7EE], [0x1E7F0, 0x1E7FE], [0x1E800, 0x1E8C4], [0x1E8C7, 0x1E8D6], [0x1E900, 0x1E94B], [0x1E950, 0x1E959], [0x1E95E, 0x1E95F],
  [0x1EC71, 0x1ECB4], [0x1ED01, 0x1ED3D], [0x1EE00, 0x1EE03], [0x1EE05, 0x1EE1F], [0x1EE21, 0x1EE22], [0x1EE24, 0x1EE24], [0x1EE27, 0x1EE27], [0x1EE29, 0x1EE32],
  [0x1EE34, 0x1EE37], [0x1EE39, 0x1EE39], [0x1EE3B, 0x1EE3B], [0x1EE42, 0x1EE42], [0x1EE47, 0x1EE47], [0x1EE49, 0x1EE49], [0x1EE4B, 0x1EE4B], [0x1EE4D, 0x1EE4F],
  [0x1EE51, 0x1EE52], [0x1EE54, 0x1EE54], [0x1EE57, 0x1EE57], [0x1EE59, 0x1EE59], [0x1EE5B, 0x1EE5B], [0x1EE5D, 0x1EE5D], [0x1EE5F, 0x1EE5F], [0x1EE61, 0x1EE62],
  [0x1EE64, 0x1EE64], [0x1EE67, 0x1EE6A], [0x1EE6C, 0x1EE72], [0x1EE74, 0x1EE77], [0x1EE79, 0x1EE7C], [0x1EE7E, 0x1EE7E], [0x1EE80, 0x1EE89], [0x1EE8B, 0x1EE9B],
  [0x1EEA1, 0x1EEA3], [0x1EEA5, 0x1EEA9], [0x1EEAB, 0x1EEBB], [0x1EEF0, 0x1EEF1], [0x1F000, 0x1F003], [0x1F005, 0x1F02B], [0x1F030, 0x1F093], [0x1F0A0, 0x1F0AE],
  [0x1F0B1, 0x1F0BF], [0x1F0C1, 0x1F0CE], [0x1F0D1, 0x1F0F5], [0x1F100, 0x1F18D], [0x1F18F, 0x1F190], [0x1F19B, 0x1F1AD], [0x1F1E6, 0x1F1FF], [0x1F321, 0x1F32C],
  [0x1F336, 0x1F336], [0x1F37D, 0x1F37D], [0x1F394, 0x1F39F], [0x1F3CB, 0x1F3CE], [0x1F3D4, 0x1F3DF], [0x1F3F1, 0x1F3F3], [0x1F3F5, 0x1F3F7], [0x1F43F, 0x1F43F],
  [0x1F441, 0x1F441], [0x1F4FD, 0x1F4FE], [0x1F53E, 0x1F54A], [0x1F54F, 0x1F54F], [0x1F568, 0x1F579], [0x1F57B, 0x1F594], [0x1F597, 0x1F5A3], [0x1F5A5, 0x1F5FA],
  [0x1F650, 0x1F67F], [0x1F6C6, 0x1F6CB], [0x1F6CD, 0x1F6CF], [0x1F6D3, 0x1F6D4], [0x1F6E0, 0x1F6EA], [0x1F6F0, 0x1F6F3], [0x1F700, 0x1F7D9], [0x1F800, 0x1F80B],
  [0x1F810, 0x1F847], [0x1F850, 0x1F859], [0x1F860, 0x1F887], [0x1F890, 0x1F8AD], [0x1F8B0, 0x1F8BB], [0x1F8C0, 0x1F8C1], [0x1F8D0, 0x1F8D8], [0x1F900, 0x1F90B],
  [0x1F93B, 0x1F93B], [0x1F946, 0x1F946], [0x1FA00, 0x1FA57], [0x1FA60, 0x1FA6D], [0x1FB00, 0x1FB92], [0x1FB94, 0x1FBFA], [0xE0001, 0xE0001], [0xE0020, 0xE007F],
  [0xE0100, 0xE01EF], [0xF0000, 0xFFFFD], [0x100000, 0x10FFFD],
]);
/** THE ONE STATED ADDITION to the generated table (the coordinator's ruling on wave 195: no code point counts narrower
 *  than it did on main): U+3248 to U+324F, circled numbers on black squares. The data file gives them A (ambiguous
 *  width), so the table lists them as one cell; the hand list on main counted them two cells (its range U+3041 to U+33FF
 *  took them in). They stay two cells, because a terminal that draws an ambiguous character wide draws them in two, and
 *  over-counting only refuses. A case holds that, over every code point, nothing counts narrower than on main. */
export const FRAMES_WIDE_KEPT: readonly (readonly [number, number])[] = Object.freeze([[0x3248, 0x324F]]);
/** The engine's one class beside the table, a WIDENER only: an emoji drawn as one (`Emoji_Presentation`, which takes in
 *  the regional indicators the data file gives N). It can make a code point two cells that the table makes one, never
 *  the other way, so a newer engine only widens; a case holds that every code point counts at least what the table and
 *  the stated addition give it. A PRIVATE-USE code point (`Co`) never reaches the width: rule 1 refuses the frame whole
 *  (`not-a-frame`) first, as it does a surrogate, a control and a format character; were it asked, it would count one
 *  cell (the data file gives it A). */
const WIDE_CLASS = /\p{Emoji_Presentation}/u;
/** How many screen cells one character (one code point) takes: two when it is the stated addition, an emoji drawn as
 *  one, or not in the one-cell table (wide, fullwidth, or not listed in the 17.0 file); one otherwise. A row read with these widths
 *  is never narrower than a terminal that follows the 17.0 data draws it, with one exception: a terminal in an East Asian
 *  locale draws an ambiguous-width character (A) in two cells, and the table counts the A characters one cell, as main
 *  did, less the eight of the stated addition. The frames driver runs under `LANG=C.UTF-8` (read in
 *  `agent/src/testbox/captureFramesRun.ts`), which is not one; how the terminal draws them there is inferred, not
 *  measured. A combining or zero-width mark counts one though it is drawn in none, so a base character followed by the
 *  emoji selector (U+FE0F) or the keycap mark (U+20E3) counts at least two in a row: wider, never narrower. */
export function frameCellWidth(c: string): 1 | 2 {
  const cp = c.codePointAt(0) ?? 0;
  if (FRAMES_WIDE_KEPT.some(([a, b]) => cp >= a && cp <= b)) return 2;
  if (WIDE_CLASS.test(c)) return 2;
  return inTable(cp, FRAMES_ONE_CELL_RANGES) ? 1 : 2;
}
/** Whether `cp` is in one of `table`'s inclusive `[first, last]` ranges (in code point order, disjoint): the one search
 *  over both generated tables. */
function inTable(cp: number, table: readonly (readonly [number, number])[]): boolean {
  let lo = 0;
  let hi = table.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b] = table[mid]!;
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return true;
  }
  return false;
}
/** A row's width in screen cells. */
const cellsOf = (cps: readonly string[]): number => cps.reduce((n, c) => n + frameCellWidth(c), 0);

/** The emoji selector and the keycap mark: a base character before either is drawn as an emoji, two cells wide. */
const EMOJI_SELECTOR = String.fromCodePoint(0xfe0f);
const KEYCAP_MARK = String.fromCodePoint(0x20e3);
/** THE MARK TABLE (review 4168, the coordinator's ruling for wave 197): every code point the Unicode Character Database
 *  file DerivedGeneralCategory-17.0.0.txt lists as Mn (nonspacing), Mc (spacing) or Me (enclosing mark), adjacent ranges
 *  merged, as inclusive `[first, last]` pairs in code point order: a code point that cannot begin a character by itself.
 *  It is the same Unicode version as the width table, and it replaces the engine's mark class (a property escape), which was only
 *  as new as the engine: two hosts whose engines were both older than 17.0 counted a mark newer than their engine one
 *  cell, and kept a tail behind it (42 marks on a 16.0 engine). The rule now asks no engine. The emoji selector (Mn) and
 *  the keycap mark (Me) are in it.
 *
 *  GENERATED, never edited by hand, as the width table is: the fixture
 *  `server/test/fixtures/unicode-derived-general-category.txt` IS that public data file, byte for byte (a case pins its
 *  sha256), and the mark table case in `server/test/frames-reduce.test.ts` parses it, merges the three mark categories'
 *  lines, prints this table's source text from them, and fails unless this table is that text. */
export const FRAMES_MARK_RANGES: readonly (readonly [number, number])[] = Object.freeze([
  [0x0300, 0x036F], [0x0483, 0x0489], [0x0591, 0x05BD], [0x05BF, 0x05BF], [0x05C1, 0x05C2], [0x05C4, 0x05C5], [0x05C7, 0x05C7], [0x0610, 0x061A],
  [0x064B, 0x065F], [0x0670, 0x0670], [0x06D6, 0x06DC], [0x06DF, 0x06E4], [0x06E7, 0x06E8], [0x06EA, 0x06ED], [0x0711, 0x0711], [0x0730, 0x074A],
  [0x07A6, 0x07B0], [0x07EB, 0x07F3], [0x07FD, 0x07FD], [0x0816, 0x0819], [0x081B, 0x0823], [0x0825, 0x0827], [0x0829, 0x082D], [0x0859, 0x085B],
  [0x0897, 0x089F], [0x08CA, 0x08E1], [0x08E3, 0x0903], [0x093A, 0x093C], [0x093E, 0x094F], [0x0951, 0x0957], [0x0962, 0x0963], [0x0981, 0x0983],
  [0x09BC, 0x09BC], [0x09BE, 0x09C4], [0x09C7, 0x09C8], [0x09CB, 0x09CD], [0x09D7, 0x09D7], [0x09E2, 0x09E3], [0x09FE, 0x09FE], [0x0A01, 0x0A03],
  [0x0A3C, 0x0A3C], [0x0A3E, 0x0A42], [0x0A47, 0x0A48], [0x0A4B, 0x0A4D], [0x0A51, 0x0A51], [0x0A70, 0x0A71], [0x0A75, 0x0A75], [0x0A81, 0x0A83],
  [0x0ABC, 0x0ABC], [0x0ABE, 0x0AC5], [0x0AC7, 0x0AC9], [0x0ACB, 0x0ACD], [0x0AE2, 0x0AE3], [0x0AFA, 0x0AFF], [0x0B01, 0x0B03], [0x0B3C, 0x0B3C],
  [0x0B3E, 0x0B44], [0x0B47, 0x0B48], [0x0B4B, 0x0B4D], [0x0B55, 0x0B57], [0x0B62, 0x0B63], [0x0B82, 0x0B82], [0x0BBE, 0x0BC2], [0x0BC6, 0x0BC8],
  [0x0BCA, 0x0BCD], [0x0BD7, 0x0BD7], [0x0C00, 0x0C04], [0x0C3C, 0x0C3C], [0x0C3E, 0x0C44], [0x0C46, 0x0C48], [0x0C4A, 0x0C4D], [0x0C55, 0x0C56],
  [0x0C62, 0x0C63], [0x0C81, 0x0C83], [0x0CBC, 0x0CBC], [0x0CBE, 0x0CC4], [0x0CC6, 0x0CC8], [0x0CCA, 0x0CCD], [0x0CD5, 0x0CD6], [0x0CE2, 0x0CE3],
  [0x0CF3, 0x0CF3], [0x0D00, 0x0D03], [0x0D3B, 0x0D3C], [0x0D3E, 0x0D44], [0x0D46, 0x0D48], [0x0D4A, 0x0D4D], [0x0D57, 0x0D57], [0x0D62, 0x0D63],
  [0x0D81, 0x0D83], [0x0DCA, 0x0DCA], [0x0DCF, 0x0DD4], [0x0DD6, 0x0DD6], [0x0DD8, 0x0DDF], [0x0DF2, 0x0DF3], [0x0E31, 0x0E31], [0x0E34, 0x0E3A],
  [0x0E47, 0x0E4E], [0x0EB1, 0x0EB1], [0x0EB4, 0x0EBC], [0x0EC8, 0x0ECE], [0x0F18, 0x0F19], [0x0F35, 0x0F35], [0x0F37, 0x0F37], [0x0F39, 0x0F39],
  [0x0F3E, 0x0F3F], [0x0F71, 0x0F84], [0x0F86, 0x0F87], [0x0F8D, 0x0F97], [0x0F99, 0x0FBC], [0x0FC6, 0x0FC6], [0x102B, 0x103E], [0x1056, 0x1059],
  [0x105E, 0x1060], [0x1062, 0x1064], [0x1067, 0x106D], [0x1071, 0x1074], [0x1082, 0x108D], [0x108F, 0x108F], [0x109A, 0x109D], [0x135D, 0x135F],
  [0x1712, 0x1715], [0x1732, 0x1734], [0x1752, 0x1753], [0x1772, 0x1773], [0x17B4, 0x17D3], [0x17DD, 0x17DD], [0x180B, 0x180D], [0x180F, 0x180F],
  [0x1885, 0x1886], [0x18A9, 0x18A9], [0x1920, 0x192B], [0x1930, 0x193B], [0x1A17, 0x1A1B], [0x1A55, 0x1A5E], [0x1A60, 0x1A7C], [0x1A7F, 0x1A7F],
  [0x1AB0, 0x1ADD], [0x1AE0, 0x1AEB], [0x1B00, 0x1B04], [0x1B34, 0x1B44], [0x1B6B, 0x1B73], [0x1B80, 0x1B82], [0x1BA1, 0x1BAD], [0x1BE6, 0x1BF3],
  [0x1C24, 0x1C37], [0x1CD0, 0x1CD2], [0x1CD4, 0x1CE8], [0x1CED, 0x1CED], [0x1CF4, 0x1CF4], [0x1CF7, 0x1CF9], [0x1DC0, 0x1DFF], [0x20D0, 0x20F0],
  [0x2CEF, 0x2CF1], [0x2D7F, 0x2D7F], [0x2DE0, 0x2DFF], [0x302A, 0x302F], [0x3099, 0x309A], [0xA66F, 0xA672], [0xA674, 0xA67D], [0xA69E, 0xA69F],
  [0xA6F0, 0xA6F1], [0xA802, 0xA802], [0xA806, 0xA806], [0xA80B, 0xA80B], [0xA823, 0xA827], [0xA82C, 0xA82C], [0xA880, 0xA881], [0xA8B4, 0xA8C5],
  [0xA8E0, 0xA8F1], [0xA8FF, 0xA8FF], [0xA926, 0xA92D], [0xA947, 0xA953], [0xA980, 0xA983], [0xA9B3, 0xA9C0], [0xA9E5, 0xA9E5], [0xAA29, 0xAA36],
  [0xAA43, 0xAA43], [0xAA4C, 0xAA4D], [0xAA7B, 0xAA7D], [0xAAB0, 0xAAB0], [0xAAB2, 0xAAB4], [0xAAB7, 0xAAB8], [0xAABE, 0xAABF], [0xAAC1, 0xAAC1],
  [0xAAEB, 0xAAEF], [0xAAF5, 0xAAF6], [0xABE3, 0xABEA], [0xABEC, 0xABED], [0xFB1E, 0xFB1E], [0xFE00, 0xFE0F], [0xFE20, 0xFE2F], [0x101FD, 0x101FD],
  [0x102E0, 0x102E0], [0x10376, 0x1037A], [0x10A01, 0x10A03], [0x10A05, 0x10A06], [0x10A0C, 0x10A0F], [0x10A38, 0x10A3A], [0x10A3F, 0x10A3F], [0x10AE5, 0x10AE6],
  [0x10D24, 0x10D27], [0x10D69, 0x10D6D], [0x10EAB, 0x10EAC], [0x10EFA, 0x10EFF], [0x10F46, 0x10F50], [0x10F82, 0x10F85], [0x11000, 0x11002], [0x11038, 0x11046],
  [0x11070, 0x11070], [0x11073, 0x11074], [0x1107F, 0x11082], [0x110B0, 0x110BA], [0x110C2, 0x110C2], [0x11100, 0x11102], [0x11127, 0x11134], [0x11145, 0x11146],
  [0x11173, 0x11173], [0x11180, 0x11182], [0x111B3, 0x111C0], [0x111C9, 0x111CC], [0x111CE, 0x111CF], [0x1122C, 0x11237], [0x1123E, 0x1123E], [0x11241, 0x11241],
  [0x112DF, 0x112EA], [0x11300, 0x11303], [0x1133B, 0x1133C], [0x1133E, 0x11344], [0x11347, 0x11348], [0x1134B, 0x1134D], [0x11357, 0x11357], [0x11362, 0x11363],
  [0x11366, 0x1136C], [0x11370, 0x11374], [0x113B8, 0x113C0], [0x113C2, 0x113C2], [0x113C5, 0x113C5], [0x113C7, 0x113CA], [0x113CC, 0x113D0], [0x113D2, 0x113D2],
  [0x113E1, 0x113E2], [0x11435, 0x11446], [0x1145E, 0x1145E], [0x114B0, 0x114C3], [0x115AF, 0x115B5], [0x115B8, 0x115C0], [0x115DC, 0x115DD], [0x11630, 0x11640],
  [0x116AB, 0x116B7], [0x1171D, 0x1172B], [0x1182C, 0x1183A], [0x11930, 0x11935], [0x11937, 0x11938], [0x1193B, 0x1193E], [0x11940, 0x11940], [0x11942, 0x11943],
  [0x119D1, 0x119D7], [0x119DA, 0x119E0], [0x119E4, 0x119E4], [0x11A01, 0x11A0A], [0x11A33, 0x11A39], [0x11A3B, 0x11A3E], [0x11A47, 0x11A47], [0x11A51, 0x11A5B],
  [0x11A8A, 0x11A99], [0x11B60, 0x11B67], [0x11C2F, 0x11C36], [0x11C38, 0x11C3F], [0x11C92, 0x11CA7], [0x11CA9, 0x11CB6], [0x11D31, 0x11D36], [0x11D3A, 0x11D3A],
  [0x11D3C, 0x11D3D], [0x11D3F, 0x11D45], [0x11D47, 0x11D47], [0x11D8A, 0x11D8E], [0x11D90, 0x11D91], [0x11D93, 0x11D97], [0x11EF3, 0x11EF6], [0x11F00, 0x11F01],
  [0x11F03, 0x11F03], [0x11F34, 0x11F3A], [0x11F3E, 0x11F42], [0x11F5A, 0x11F5A], [0x13440, 0x13440], [0x13447, 0x13455], [0x1611E, 0x1612F], [0x16AF0, 0x16AF4],
  [0x16B30, 0x16B36], [0x16F4F, 0x16F4F], [0x16F51, 0x16F87], [0x16F8F, 0x16F92], [0x16FE4, 0x16FE4], [0x16FF0, 0x16FF1], [0x1BC9D, 0x1BC9E], [0x1CF00, 0x1CF2D],
  [0x1CF30, 0x1CF46], [0x1D165, 0x1D169], [0x1D16D, 0x1D172], [0x1D17B, 0x1D182], [0x1D185, 0x1D18B], [0x1D1AA, 0x1D1AD], [0x1D242, 0x1D244], [0x1DA00, 0x1DA36],
  [0x1DA3B, 0x1DA6C], [0x1DA75, 0x1DA75], [0x1DA84, 0x1DA84], [0x1DA9B, 0x1DA9F], [0x1DAA1, 0x1DAAF], [0x1E000, 0x1E006], [0x1E008, 0x1E018], [0x1E01B, 0x1E021],
  [0x1E023, 0x1E024], [0x1E026, 0x1E02A], [0x1E08F, 0x1E08F], [0x1E130, 0x1E136], [0x1E2AE, 0x1E2AE], [0x1E2EC, 0x1E2EF], [0x1E4EC, 0x1E4EF], [0x1E5EE, 0x1E5EF],
  [0x1E6E3, 0x1E6E3], [0x1E6E6, 0x1E6E6], [0x1E6EE, 0x1E6EF], [0x1E6F5, 0x1E6F5], [0x1E8D0, 0x1E8D6], [0x1E944, 0x1E94A], [0xE0100, 0xE01EF],
]);
/** Whether `c` (one code point) is a mark by the table. */
const isMark = (c: string): boolean => inTable(c.codePointAt(0) ?? 0, FRAMES_MARK_RANGES);
/** `s` less every mark the table lists (review 4086's F-D, the coordinator's item 5 for wave 197): what the matchers read
 *  beside the text as drawn, so a variation selector or a combining mark inside a private string, a model or account word,
 *  a path, a private shape or a credential shape no longer splits the run each rule reads. */
const lessMarks = (s: string): string => { let out = ''; for (const c of s) if (!isMark(c)) out += c; return out; };
/** A rule's pattern read on the text as drawn and on the text less its marks: either reading is a hit. */
const readsAs = (re: RegExp, s: string): boolean => re.test(s) || re.test(lessMarks(s));
/** How many cells the FIRST character of `content` takes, with what follows it (review 4133's F1, review 4161's F1): two
 *  when content begins with a code point that cannot begin a character by itself (a mark by the table, the emoji selector
 *  and the keycap mark among them: what is left when the leading decoration was a base the mark belonged to, as in the
 *  turn marker followed by the selector); two when its code point is two cells; two when the emoji selector or the keycap
 *  mark follows it, since a terminal may draw such a base in two cells though the base alone counts one; zero for an empty
 *  content. A mark before a narrow character also counts two, so such a next row refuses a row one cell short of the
 *  edge: an accepted over-refusal. */
function firstCells(content: string): number {
  const cps = Array.from(content);
  if (cps[0] === undefined) return 0;
  if (isMark(cps[0])) return 2;
  if (cps[1] === EMOJI_SELECTOR || cps[1] === KEYCAP_MARK) return 2;
  return frameCellWidth(cps[0]);
}

/** THE ONE READER OF THE NEXT ROW (the coordinator's ruling on review 4133's F1): its content after the leading
 *  decoration (`spans`), which both the straddle test and the tail are read from, so the two cannot disagree. */
const nextRowContent = (next: string): string => spans(next).content;

/** Whether a row's text runs to its last column (review 4086's F-B, review 4109's R1): measured in screen cells AFTER its
 *  trailing spaces are dropped, its last character is neither the decoration nor a rule's `─`, and it either fills the
 *  pane's width, or it ends ONE CELL SHORT and the next row's content (after its leading decoration, the one reader)
 *  begins with a two-cell character. That is a STRADDLE: a wide character that does not fit in the last cell is wrapped
 *  whole to the next row, and the last cell is left blank, which a read of the pane may give as a trailing space or as
 *  nothing (ruling 3). Measured on the row as drawn, a row that keeps that blank cell as a space would read as full but
 *  ending in a space, and the rule would keep the path it continues: the wrong direction. */
export function runsToTheEdge(row: string, next: string, pane: FramesPane): boolean {
  const cps = Array.from(row.replace(/\s+$/u, ''));
  const last = cps[cps.length - 1];
  if (last === undefined || DECOR.has(last) || last === '─') return false;
  const cells = cellsOf(cps);
  return cells >= pane.cols || (cells === pane.cols - 1 && firstCells(nextRowContent(next)) === 2);
}

/** THE FULL-WIDTH RULE, on both hosts (review 4069's F2): a token holding a `/` that runs to a full-width row's last
 *  column, or to the cell before a straddling wide character, and goes on at the start of the next row, which is not ours
 *  and not a rule row. The pane wrapped a path: refused whole.
 *
 *  THE FULL-ROW ARM (review 4179's U8, the coordinator's ruling for wave 197; new against main): after a row run to the
 *  edge, a `/` ANYWHERE in the next row's content refuses too, not only in its first run, so a wrapped path whose head and
 *  first run hold no slash (a directory name with a space: `…Ja` then `ne Doe/project`) is not kept. Its recorded cost is
 *  0 of the 147 recorded panes the recipe meets; the same widening after ANY row (no edge asked) would refuse 77 of the
 *  140 it reduces, which is why the edge is asked. The rule word is the same; the arm is told apart by its own case. */
function pathOffTheEdge(a: string, b: string, pane: FramesPane): boolean {
  if (!runsToTheEdge(a, b, pane)) return false;
  // The head is read where the edge was measured: after the trailing spaces a straddle's blank cell may leave.
  const head = /\S+$/u.exec(a.replace(/\s+$/u, ''))?.[0] ?? '';
  const tail = /^\s*(\S+)/u.exec(nextRowContent(b))?.[1] ?? ''; // whitespace skipped first, as in `pathTail` (review 4168, F1)
  if (tail !== '' && (head + tail).includes('/')) return true;
  return nextRowContent(b).includes('/'); // the full-row arm
}

/** THE TOKEN-ROW ARM's edge (review 4179's U8, the coordinator's ruling for wave 197): whether a row that ends in a token
 *  runs to the edge AS A TOKEN ROW. A replaced row is padded with spaces to its content's width, so it is measured as
 *  drawn, SGR removed and its trailing spaces KEPT (trimmed, every token row would read short): its last code point is
 *  not a decoration character other than the two spaces (a border closes the row), and its width in screen cells is at
 *  least the pane's, or one cell short with the next row's first character two cells (the straddle, as `runsToTheEdge`
 *  reads it). A row whose source had trailing spaces drawn out to the edge reads as at the edge too: that only refuses,
 *  and the recorded cost is 0 of 147. */
const SPACES = new Set([' ', String.fromCodePoint(0xa0)]);
function tokenRowAtTheEdge(a: string, b: string, pane: FramesPane): boolean {
  const cps = Array.from(a);
  const last = cps[cps.length - 1];
  if (last === undefined || (DECOR.has(last) && !SPACES.has(last))) return false;
  const cells = cellsOf(cps);
  return cells >= pane.cols || (cells === pane.cols - 1 && firstCells(nextRowContent(b)) === 2);
}

/** Each token less its opening quote (what follows a `‹`), and less its closing quote (what precedes a `›`). */
const AFTER_OPEN: readonly string[] = TOKENS.map((t) => t.slice(1));
const BEFORE_CLOSE: readonly string[] = TOKENS.map((t) => t.slice(0, -1));
/** How many code units of `s` follow `plain` from `i` on, and precede it up to `j`. */
const leadOf = (plain: string, i: number, s: string): number => { let k = 0; while (k < s.length && plain[i + k] === s[k]) k++; return k; };
const trailOf = (plain: string, j: number, s: string): number => { let k = 0; while (k < s.length && plain[j - 1 - k] === s[s.length - 1 - k]) k++; return k; };

/** THE SHAPE CHECKS ON A REDUCED TEXT, on both hosts, so the server, which has none of the box's strings, refuses by shape
 *  what a wrap left (review 4069's F2, the reviewer's two measured frames and their class): a replacement token cut, and a
 *  path's tail at the start of the row after a row that ends in a replacement token. A path's tail after a row run to the
 *  edge is the full-width rule's, which runs on both hosts too.
 *
 *  The cut is EXACT (the coordinator's ruling on review 4086's F-A): the opening quote followed by a non-empty part of the
 *  start of a token's name that does not go on to the whole token, or a non-empty part of the end of a name followed by the
 *  closing quote and not preceded by the rest of the token. The quotes are Claude Code's own glyphs too (it draws a held
 *  stash as a row that begins `› stashed`), so a bare quote, with no part of a token's name against it, is kept. The
 *  token names begin with three different letters and end with three different letters, so at most one name is against a
 *  quote. A row too narrow for its whole token is refused where it would be replaced (`reduceFrame`). */
function cutToken(plain: string): boolean {
  for (let i = plain.indexOf('‹'); i !== -1; i = plain.indexOf('‹', i + 1)) {
    if (AFTER_OPEN.some((s) => { const k = leadOf(plain, i + 1, s); return k > 0 && k < s.length; })) return true;
  }
  for (let j = plain.indexOf('›'); j !== -1; j = plain.indexOf('›', j + 1)) {
    if (BEFORE_CLOSE.some((s) => { const k = trailOf(plain, j, s); return k > 0 && k < s.length; })) return true;
  }
  return false;
}
const endsInToken = (row: string): boolean => TOKENS.some((t) => lessTail(row).endsWith(t));

/** A row with its content replaced by `token`, padded with spaces to the content's width, its two decoration spans kept,
 *  its SGR gone with its content: every row keeps its width on screen, both measured in screen cells (review 4109's F5),
 *  so a content of wide characters is as wide as it is drawn. `null` when the content is narrower than the token: a token
 *  is never cut short to fit (review 4069's F2), so the frame is refused. */
function replaced(plainRow: string, token: string): string | null {
  const s = spans(plainRow);
  const w = cellsOf(Array.from(s.content));
  const t = cellsOf(Array.from(token));
  return w < t ? null : s.lead + token + ' '.repeat(w - t) + s.tail;
}

/** RULE 9's private shapes, on rows not ours, after reduction: an absolute path under a home or a mount, a home-relative
 *  path, an email, an IPv4 address other than loopback, a dotted host name with a public suffix, and a run of 32 or more
 *  hex characters (an id or a token). */
export const PRIVATE_SHAPES: readonly RegExp[] = Object.freeze([
  /\/(?:home|Users|root|mnt)(?:\/|\b)/, /~\//, /[\w.+-]+@[\w-]+\.[\w.-]+/,
  /\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}\b/,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|dev|ai|app|cloud|ts\.net|duckdns\.org)\b/i,
  /[0-9a-f]{32,}/i,
]);

/** THE WRAPPED-SHAPE READING (review 4217's R2, the coordinator's ruling for wave 203; new against main). The checks of rules
 *  5, 6 and 9 read one row at a time, so a key, a hex id, an address, a model or account word or a committed name broken
 *  across rows by a wrap was kept. A row continues into the next (`wrapsInto`) by one of two arms:
 *  - THE EDGE ARM: the row runs to the edge, as `runsToTheEdge` measures it (the full-width rule's one reader);
 *  - THE CARD ARM: the row is a card row whose content runs to its closing border (its end decoration is the border
 *    alone or one space and the border), and the next row opens with the border too. A card of several columns (a
 *    border inside the content) is not chained by this arm: its next row's text belongs to each column, not to the row,
 *    and a wrap inside one of its cells is kept (a stated limit). A border off the decoration list (U+2503, say) is not a
 *    border to `spans`, so such a card is chained only by the edge arm, and a wrap inside it is kept too (review 4225's
 *    A8, carried).
 *  A CHAIN is a run of rows each of which but the last continues into the next, so a shape across three rows or more is
 *  one chain. Each chain is read joined two ways, the decoration at the breaks stripped (a next row's indent, its card
 *  border): with nothing at each break, and with one space, since a word wrap takes out the space it breaks at (the two-
 *  and three-word account words, a credential field's value). The rows as drawn are not a third reading: they differ from
 *  the first only by the decoration at the breaks, which no check needs (a lead of one space is the second reading). Each
 *  reading is read as drawn and less its marks.
 *  The card end is one ASCII space and the border: a card whose content is followed by a no-break space before its border
 *  (U+00A0 is decoration to `spans`) is not chained by the card arm, and a wrap inside it is kept (a stated limit). */
type WrapChain = readonly string[];
const CARD_END = /^ ?│$/;
function cardWrapsInto(a: string, b: string): boolean {
  const [sa, sb] = [spans(a), spans(b)];
  return sa.lead.includes('│') && CARD_END.test(sa.tail) && sb.lead.includes('│')
    && !sa.content.includes('│') && !sb.content.includes('│');
}
const wrapsInto = (a: string, b: string, pane: FramesPane): boolean => runsToTheEdge(a, b, pane) || cardWrapsInto(a, b);
/** Each chain's first and last row, by index. */
function wrapRuns(rows: readonly string[], pane: FramesPane): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    if (!wrapsInto(rows[i]!, rows[i + 1]!, pane)) continue;
    let k = i + 1;
    while (k + 1 < rows.length && wrapsInto(rows[k]!, rows[k + 1]!, pane)) k++;
    out.push([i, k]);
    i = k - 1;
  }
  return out;
}
const wrapChains = (rows: readonly string[], pane: FramesPane): WrapChain[] => wrapRuns(rows, pane).map(([i, k]) => rows.slice(i, k + 1));
/** A run of rows read joined, the decoration at its breaks stripped: with nothing and with one space at each break. */
function joinedReadings(rows: readonly string[]): string[] {
  const last = rows.length - 1;
  const pieces = rows.map((r, j) => { const s = spans(r); return j === 0 ? s.lead + s.content : j === last ? s.content + s.tail : s.content; });
  return [pieces.join(''), pieces.join(' ')];
}
/** Whether a check hits across a break of a chain. A row that hits the check on its own keeps its own rule (rules 5 and
 *  6 replace that row, rule 9 refuses), and joined with its neighbours it would hit every reading, so it is left out: the
 *  chain is read in the WINDOWS between such rows, each window of two rows or more joined (review 4358's F1, the
 *  coordinator's ruling: per hit and per break). One such row excuses only the two breaks beside it, never the chain's
 *  other breaks; a shape across a break beside it is kept (a stated limit). */
function acrossTheBreak(chains: readonly WrapChain[], hit: (t: string) => boolean): boolean {
  return chains.some((c) => {
    const windows: string[][] = [[]];
    for (const r of c) if (hit(r)) windows.push([]); else windows[windows.length - 1]!.push(r);
    return windows.some((w) => w.length > 1 && joinedReadings(w).some(hit));
  });
}

/** RULE 9's masker shapes on the test box: the product masker's credential shapes, from their one home. */
const CREDENTIAL_RES: readonly RegExp[] = CREDENTIAL_MASKS.map((m) => new RegExp(m.source));
/** Whether the product masker's shapes would change `text`. */
export const credentialShaped = (text: string): boolean => CREDENTIAL_RES.some((r) => r.test(text));

/** THE REPLACED ROW'S STRADDLE (review 4372's straddle, the coordinator's ruling for wave 211; new against main). A row
 *  rules 3 to 7 replace is stored as a token, and the wrapped-shape reading reads the REDUCED rows, where a token
 *  continues nothing. So a shape whose head ended that row at the edge and whose tail started the next (UP), or whose
 *  head ended a stored row and whose tail started the replaced one (DOWN), left its other half stored beside the token:
 *  the frame `main` keeps with `Ann  Lee sk-ant-api03-abcd` replaced and `efghijklmnop rest` stored.
 *
 *  THE CHAIN AS DRAWN (review 4430's F1, F5 and F8, the coordinator's ruling for wave 211's fix round 1): every wrap chain
 *  of the rows AS DRAWN (`wrapRuns` on the rows before reduction, the chains' own reader and bound) that holds a replaced
 *  row and a stored row is read joined as a chain is (the decoration at its breaks stripped; nothing and one space at each
 *  break; as drawn and less its marks). A check's match there that takes characters from a stored row and from a replaced
 *  row, or from stored rows on both sides of a replaced one (the rows from its first character's to its last character's,
 *  a space read at a break belonging to neither), refuses the frame with that check's word. So a shape over three rows
 *  whose first row is replaced (F5), whose middle and lower rows are (F8), or whose head is a row only a second reading
 *  holds (F1), refuses as a break beside one token did in round 1. A match wholly inside one row is that row's own rules'
 *  (a stored row's are rule 9's; a replaced row stores nothing of it), so a row of ours that opens with `~/` under a
 *  replaced row is kept. Read by position, not by the chains' windows, because a head alone can hit a check
 *  (`sk-ant-api03-abcd` is a key to the masker), and a window excuses a row that hits alone. A chain whose rows are all
 *  replaced stores nothing, and is not read.
 *
 *  A SHAPE THAT READS BEHIND ITS START (the credential field's value, its field name a lookbehind; review 4430's F4) is read
 *  with its context consumed (`withContext`), so its match runs from the field name to the end of the value: the field
 *  name, its colon or its opening quote in one row and the value in the next is a match over both rows, wherever in the
 *  lower row the value starts.
 *
 *  THE COMMITTED MATCHER answers only yes or no, so it is read on the whole chain joined, with no window excuse (review
 *  4430's F7 and the reviewer's O13): a mixed chain the matcher hits refuses `private-name`, even where the replaced row
 *  alone is what it hits. A replaced row that continues into nothing is not read (a committed name inside a model row short
 *  of the edge is stored as the token, and kept).
 *
 *  THE PATH SHAPE (review 4430's F6, the coordinator's ruling: its form (b)): rule 4's own shape, `PATH_LIKE`, is one of
 *  the checks, so a path's head ending a replaced row and its tail starting a stored row (or the other way), on the edge
 *  arm or the card arm, refuses `private-shape`. The full-width rule reads only a row run to the edge, so a card's path
 *  had no path rule across its break. A card's path over two STORED rows is read by rule 9 and the chains as on `main`,
 *  and the edge arm's blanket rule (a full row over any row holding a `/`) is not mirrored on the card arm (a stated limit,
 *  the task note's section 12). The form that mirrored both of the edge arm's tests on cards, form (a), refused 14.2% of
 *  the prose frames `main` keeps in all, the first push's refusals and its head-and-tail test included; the blanket test's
 *  own price was not measured alone (review 4448's W6).
 *
 *  The engine's preferred match at each start is read, which for these shapes (greedy, their alternatives with distinct
 *  heads) is the longest. It runs inside the reducer, before the box checks its own result, so a frame that check would
 *  refuse `not-a-frame` (a token row padded too wide) is refused with the straddle's word instead (review 4430's F10). */
const stickyOf = (re: RegExp): RegExp => new RegExp(re.source, `${re.flags.replace(/[gy]/g, '')}y`);
/** `re` with a lookbehind that opens it read as a group it consumes: its match then spans the context and the value. */
function withContext(re: RegExp): RegExp {
  const src = re.source;
  if (!src.startsWith('(?<=')) return re;
  let depth = 0;
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { i++; continue; }
    if (inClass) { if (c === ']') inClass = false; continue; }
    if (c === '[') inClass = true;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return new RegExp(`(?:${src.slice(4, i)})${src.slice(i + 1)}`, re.flags);
  }
  return re;
}
const straddleOf = (re: RegExp): RegExp => stickyOf(withContext(re));
const STRADDLE_CHECKS: readonly { readonly res: readonly RegExp[]; readonly refusal: FramesRefusal }[] = [
  { res: PRIVATE_SHAPES.map(straddleOf), refusal: 'private-shape' },
  { res: [straddleOf(MODEL_WORD)], refusal: 'private-shape' },
  { res: [straddleOf(ACCOUNT_WORD)], refusal: 'private-shape' },
  { res: CREDENTIAL_RES.map(straddleOf), refusal: 'masked' },
  { res: [straddleOf(PATH_LIKE)], refusal: 'private-shape' },
];
/** Whether a check's match in a drawn chain takes characters from a replaced row and a stored row (`token`: which rows of
 *  `rows` are replaced). */
function straddlesTheChain(rows: readonly string[], token: readonly boolean[], res: readonly RegExp[]): boolean {
  const last = rows.length - 1;
  // Whether rows `r` to the chain's end hold both kinds: a match starting in a row where they do not cannot mix them.
  const canMix = rows.map((_, r) => token.slice(r).includes(true) && token.slice(r).includes(false));
  for (const bare of [false, true]) {
    for (const gap of ['', ' ']) {
      let text = '';
      const owner: number[] = [];
      rows.forEach((r, j) => {
        const s = spans(r);
        const piece = j === 0 ? s.lead + s.content : j === last ? s.content + s.tail : s.content;
        if (j > 0) { text += gap; for (let g = 0; g < gap.length; g++) owner.push(-1); }
        const p = bare ? lessMarks(piece) : piece;
        text += p;
        for (let g = 0; g < p.length; g++) owner.push(j);
      });
      // The row of a character, or for a space read at a break, the row after it (a match's first character) or before it
      // (its last).
      const rowAt = (p: number, after: boolean): number => {
        if (owner[p]! >= 0) return owner[p]!;
        let q = p;
        while (owner[q] === -1) q += after ? 1 : -1;
        return owner[q] ?? (after ? last + 1 : -1);
      };
      for (const re of res) {
        for (let s = 0; s < text.length; s++) {
          const r1 = rowAt(s, true);
          if (r1 > last || !canMix[r1]) continue;
          re.lastIndex = s;
          const m = re.exec(text);
          if (m === null || m[0] === '') continue;
          const r2 = rowAt(s + m[0].length - 1, false);
          if (r2 > r1 && token.slice(r1, r2 + 1).includes(true) && token.slice(r1, r2 + 1).includes(false)) return true;
        }
      }
    }
  }
  return false;
}

/** The committed private-name matcher, as each caller composes it: `true` when it hits anything in `text`. */
export type FramesScan = (text: string) => boolean;

/** What `reduceFrame` decided, with how many rows each rule replaced (the owner's wave-done ask). */
export type ReduceAnswer =
  | { readonly kind: 'reduced'; readonly text: string; readonly replaced: { readonly cwd: number; readonly path: number; readonly model: number; readonly account: number } }
  | { readonly kind: 'refused'; readonly refusal: FramesRefusal };

/** THE REDUCER, rules 1 to 9 (plan 5.2). `ours`: the case's fixed texts (`framesCapture.ts#framesOurs`). `privates`: the
 *  exact strings this capture knows (none on the server). `scan`: the committed matcher. `mask`: whether the product's
 *  masker would change a text: its shapes on the box (the default), the live masker on the server.
 *
 *  WHAT IT RETURNS AS REDUCED PASSES THE SERVER'S CHECK, BY CONSTRUCTION (the coordinator's ruling on review 4133's F3):
 *  it runs that check on its own result, with its own `ours`, `scan` and `mask`, and refuses the frame with the check's
 *  word when the check would refuse it. The masks are not the same on the two hosts: the box reduces with the default
 *  (the masker's shapes) and the server checks with its live masker, so the server may still refuse (`masked`) a frame
 *  the box reduced. That loses a frame and leaks nothing (review 4161, A5). A replaced row is padded in screen cells, so a row of characters that count two
 *  cells but take one code point can come out longer in code points than the shape gate allows: the box refuses it
 *  (`not-a-frame`) rather than send what the server would drop. */
export function reduceFrame(
  frame: string, pane: FramesPane, ours: readonly string[], privates: readonly string[], scan: FramesScan, mask: (t: string) => boolean = credentialShaped,
): ReduceAnswer {
  const r = reduceOnce(frame, pane, ours, privates, scan, mask);
  if (r.kind === 'refused') return r;
  const c = checkOnce(r.text, pane, ours, scan, mask);
  return c.ok ? r : { kind: 'refused', refusal: c.refusal };
}

/** Rules 1 to 9, once: `reduceFrame` less its check of its own result. */
function reduceOnce(
  frame: string, pane: FramesPane, ours: readonly string[], privates: readonly string[], scan: FramesScan, mask: (t: string) => boolean,
): ReduceAnswer {
  // Rule 1: the shape gate.
  if (!frameTextFits(frame, pane)) return { kind: 'refused', refusal: 'not-a-frame' };
  const oursSq = oursSquashed(ours);
  const priv = privates.filter((p) => p !== '');
  const count = { cwd: 0, path: 0, model: 0, account: 0 };
  const scanned: string[] = [];
  let ruleLeak = false;
  let narrow = false;
  /** `replaced`, with a row too narrow for its token marked, so the frame is refused below. */
  const replace = (plain: string, token: string): string => { const r = replaced(plain, token); if (r === null) { narrow = true; return plain; } return r; };
  const drawn = frame.split('\n');
  const plains = drawn.map(stripFrameSgr);
  // Rule 8: the status position holds exactly the capture's status text, which is then ours; anything else refuses whole.
  const status = statusRowOf(plains);
  if (status === 'refused') return { kind: 'refused', refusal: 'status-row' };
  // The wrap rule (box only: it needs the box's strings) and the full-width rule, on the rows as drawn, SGR removed.
  for (let i = 0; i + 1 < plains.length; i++) {
    const [a, b] = [plains[i]!, plains[i + 1]!];
    if (priv.length > 0 && privateFrom(plains, i, priv)) return { kind: 'refused', refusal: 'private-shape' };
    if (!isRuleRow(b) && !rowIsOurs(b, oursSq) && pathOffTheEdge(a, b, pane)) return { kind: 'refused', refusal: 'private-shape' };
  }
  const ourRow = plains.map((p, i) => i === status || (!isRuleRow(p) && rowIsOurs(p, oursSq)));
  /** The rows rules 3 to 7 replace, for the replaced row's straddle. */
  const tokenRow = plains.map(() => false);
  const rows = drawn.map((row, i) => {
    const plain = plains[i]!;
    const hasPrivate = replacesPrivate(plain, priv);
    if (isRuleRow(plain)) {
      // Rule 7: a rule row's label is kept byte for byte, unless it holds a private string. A label rules 4 to 6 would
      // catch is never kept and never rewritten: the frame is refused (below), so a cut-short path, a model or a plan
      // cannot ride a rule row out of the box (the security review of F3).
      if (hasPrivate) { count.cwd++; tokenRow[i] = true; return replace(plain, FRAMES_REPLACED.cwd); }
      if (readsAs(PATH_LIKE, plain) || readsAs(MODEL_WORD, plain) || readsAs(ACCOUNT_WORD, plain)) ruleLeak = true;
      scanned.push(plain);
      return row;
    }
    // Rule 2: our rows stay byte for byte.
    if (ourRow[i]) return row;
    let out: string | null = null;
    if (hasPrivate) { count.cwd++; out = replace(plain, FRAMES_REPLACED.cwd); } // rule 3
    else if (readsAs(PATH_LIKE, plain)) { count.path++; out = replace(plain, FRAMES_REPLACED.cwd); } // rule 4
    else if (readsAs(MODEL_WORD, plain)) { count.model++; out = replace(plain, FRAMES_REPLACED.model); } // rule 5
    else if (readsAs(ACCOUNT_WORD, plain)) { count.account++; out = replace(plain, FRAMES_REPLACED.account); } // rule 6
    // Rule 8 judged the status row above (it is ours once it is exactly the capture's text). Any other row below the box
    // is read by rules 3 to 6 like any other.
    scanned.push(out ?? plain);
    tokenRow[i] = out !== null;
    return out ?? row;
  });
  // A row too narrow for its whole token: the frame is refused, never a token cut short.
  if (narrow) return { kind: 'refused', refusal: 'private-shape' };
  const text = rows.join('\n');
  // The shape checks on the reduced rows: no cut token, no path's tail after a token.
  const outPlain = rows.map(stripFrameSgr);
  if (outPlain.some(cutToken)) return { kind: 'refused', refusal: 'private-shape' };
  for (let i = 0; i + 1 < outPlain.length; i++) {
    const [a, b] = [outPlain[i]!, outPlain[i + 1]!];
    if (ourRow[i + 1] || isRuleRow(b) || !endsInToken(a)) continue;
    if (pathTail(b)) return { kind: 'refused', refusal: 'private-shape' };
    // The token-row arm (review 4179's U8): after a token row run to the edge, a `/` anywhere in the next row's content.
    if (tokenRowAtTheEdge(a, b, pane) && nextRowContent(b).includes('/')) return { kind: 'refused', refusal: 'private-shape' };
  }
  // Rule 9: the scans over every row not ours, then the masker's over the whole frame. A hit refuses it whole. Each reads
  // the text as drawn and the text less its marks (wave 197, item 5).
  const foreign = scanned.join('\n');
  if (scan(foreign) || scan(lessMarks(foreign))) return { kind: 'refused', refusal: 'private-name' };
  if (ruleLeak || PRIVATE_SHAPES.some((r) => readsAs(r, foreign)) || holdsPrivate(foreign, priv)) return { kind: 'refused', refusal: 'private-shape' };
  // The masker over the whole frame as drawn AND with its SGR removed, so a colour change inside a key cannot split it
  // past the shapes (the security review of F3), and less its marks, so a mark inside a key cannot either.
  if (mask(text) || mask(stripFrameSgr(text)) || mask(lessMarks(stripFrameSgr(text)))) return { kind: 'refused', refusal: 'masked' };
  // The wrapped-shape reading (wave 203), last, so a frame an older check refuses keeps its word: the reduced rows' wrap
  // chains, each check with its own word. A model or account word across a break has no one row to replace, so it refuses
  // the frame whole, as the wrap rule does a box string. It reads the reduced rows, so both hosts run it alike.
  const chains = wrapChains(outPlain, pane);
  if (acrossTheBreak(chains, (t) => scan(t) || scan(lessMarks(t)))) return { kind: 'refused', refusal: 'private-name' };
  if (acrossTheBreak(chains, (t) => PRIVATE_SHAPES.some((r) => readsAs(r, t)))) return { kind: 'refused', refusal: 'private-shape' };
  if (acrossTheBreak(chains, (t) => readsAs(MODEL_WORD, t))) return { kind: 'refused', refusal: 'private-shape' };
  if (acrossTheBreak(chains, (t) => readsAs(ACCOUNT_WORD, t))) return { kind: 'refused', refusal: 'private-shape' };
  if (acrossTheBreak(chains, (t) => mask(t) || mask(lessMarks(t)))) return { kind: 'refused', refusal: 'masked' };
  // The replaced row's straddle (wave 211), last of all: each wrap chain of the rows as drawn that holds a replaced row and
  // a stored row, read joined, the committed matcher on the whole chain, each other check by position, with its own word.
  const mixed = wrapRuns(plains, pane).filter(([i, k]) => { const t = tokenRow.slice(i, k + 1); return t.includes(true) && t.includes(false); })
    .map(([i, k]) => ({ rows: plains.slice(i, k + 1), token: tokenRow.slice(i, k + 1) }));
  if (mixed.some((c) => joinedReadings(c.rows).some((t) => scan(t) || scan(lessMarks(t))))) return { kind: 'refused', refusal: 'private-name' };
  for (const c of STRADDLE_CHECKS) if (mixed.some((m) => straddlesTheChain(m.rows, m.token, c.res))) return { kind: 'refused', refusal: c.refusal };
  return { kind: 'reduced', text, replaced: count };
}

/** THE RECEIVER'S CHECK (the owner's condition 1): the reducer's own rules on a text that is already reduced, with no
 *  box-side list. Clear only when the reducer refuses nothing and leaves the text as it is; a text a rule would still
 *  replace is a private shape left in it. */
export function checkReducedFrame(
  text: string, pane: FramesPane, ours: readonly string[], scan: FramesScan, mask: (t: string) => boolean = credentialShaped,
): { readonly ok: true } | { readonly ok: false; readonly refusal: FramesRefusal } {
  return checkOnce(text, pane, ours, scan, mask);
}
/** The check itself, which `reduceFrame` also runs on its own result: rules 1 to 9 once, with no box-side list. */
function checkOnce(
  text: string, pane: FramesPane, ours: readonly string[], scan: FramesScan, mask: (t: string) => boolean,
): { readonly ok: true } | { readonly ok: false; readonly refusal: FramesRefusal } {
  const r = reduceOnce(text, pane, ours, [], scan, mask);
  if (r.kind === 'refused') return { ok: false, refusal: r.refusal };
  return r.text === text ? { ok: true } : { ok: false, refusal: 'private-shape' };
}

/** What the reducer answers on a fixed probe table, folded into the recipe's version (`framesCapture.ts`), so a change in
 *  what the reducer does changes the version and a change in how it is spelled does not. */
export function reducerFingerprint(): string {
  const pane = { cols: 40, rows: 6 };
  const none: FramesScan = () => false;
  const probes = [
    '❯ ours text here', '│ /work/a/b and more │', 'see …/x/y here', 'Haiku 9 · Claude Max', 'Claude Pro account', '──────────── ↑ 9 more ──',
    'mail a@b.example.com', 'host 10.1.2.3', 'tok ' + 'a'.repeat(32), 'sk-ant-api03-abcdefghij', 'plain row', '\x1b]8;;x\x1b\\',
    'a\u2066b', 'see ‹model here', 'logged as bo now and', 'at /secr\net/x more', '‹model›\nx/y tail', '~/x',
    // Review 4109's F9: a bare quote (kept), a wide character reaching the edge (a Hangul syllable, which the table lists),
    // a row at the probe's own width, and a straddle (a row one cell short, the next beginning with a wide character).
    '› stashed · Restart to update', String.fromCodePoint(0xAC00).repeat(17) + 'xy /ab\ncd rest',
    'x'.repeat(35) + ' /pro\nject rest', 'x'.repeat(35) + ' /pr\n' + String.fromCodePoint(0x6F22) + 'ject rest',
    // The coordinator's ruling on wave 195: a row reaching the edge through the stated addition (U+3248, kept two cells).
    'x'.repeat(35) + ' /p' + String.fromCodePoint(0x3248) + '\nq rest',
    // Review 4133's D1: a table-only wide character (U+2329, W in the data file, not an emoji) reaching the edge, and a
    // straddle whose row keeps its blank last cell as a trailing space. No probe asks the engine for anything.
    'x'.repeat(35) + ' /a' + String.fromCodePoint(0x2329) + '\nb rest', 'x'.repeat(35) + ' /pr \n' + String.fromCodePoint(0x6F22) + 'ject rest',
    // Review 4161's F1: a straddle whose next row is the turn marker then the emoji selector, so the selector is left first
    // once the decoration is stripped. It asks the engine for nothing either.
    'x'.repeat(35) + ' /pr\n' + String.fromCodePoint(0x23FA) + String.fromCodePoint(0xFE0F) + 'ject rest',
    // Review 4168's F1: a full row, then a next row that begins with the ideographic space, then the path's tail.
    'x'.repeat(36) + ' /pr\n' + String.fromCodePoint(0x3000) + 'ject rest',
    // Wave 197, one probe per changed rule, none asking the engine: review 4179's U6 (a token row, then U+3000, then the
    // path's tail, which reaches the path-tail reader's whitespace skip); U8's token-row arm (a model row whose trailing
    // spaces reach the edge, then a slash after the first run) and its full-row arm (a full row of words, then the same);
    // the mark table (a straddle whose next row is the turn marker then a mark new in 17.0); the ASCII word classes (a
    // short name beside a non-ASCII letter); the marks-removed reading (a model word with a combining mark inside); and a
    // private string split across three rows.
    '‹model›\n' + String.fromCodePoint(0x3000) + 'x/y tail', 'Haiku 9' + ' '.repeat(33) + '\nne Doe/pro rest', 'x'.repeat(38) + 'Ja\nne Doe/pro rest',
    'x'.repeat(35) + ' /pr\n' + String.fromCodePoint(0x23FA) + String.fromCodePoint(0x1ACF) + 'ject rest',
    'seen bo' + String.fromCodePoint(0xE9) + ' here and more',
    'Hai' + String.fromCodePoint(0x0301) + 'ku 9 row', 'a /sec\nre\nt/x b',
    // Wave 197's fix round 1 (review 4217), one probe per changed rule, none asking the engine: R1 (a box string wrapped at
    // its space, the space gone); R3 (a short box string never joined across an empty middle row); R4 (the private-string
    // reader's marks-removed half: a short box string with a mark inside it in the text; and the masker's marks-removed
    // reading: a credential shape with a mark inside). The committed matcher's marks-removed reading is held by cases
    // only: this table's scan answers no.
    'seen Ann\nLee here', 'a b\n\no c', 'seen b' + String.fromCodePoint(0x0301) + 'o here and more', 'key sk-abcd' + String.fromCodePoint(0x0301) + 'efgh',
    // Wave 203, one probe per changed rule, none asking the engine: the short-name exception of the squashed reading
    // (review 4225's A3), from both sides of its threshold: a three-character box string split by a space across the
    // break, kept, and a four-character one, refused; and the spaced reading (review 4225's A7): a box string drawn with
    // two spaces inside one row.
    '(n a\ns) here', 'seen Jo\nLi here', 'we have seen Ann  Lee here',
    // And the wrapped-shape reading (review 4217's R2): its edge arm (a model word split at the edge), its card arm (a key
    // wrapped inside a card), its space at the break (an account word of two words, the row full at the first), and a
    // chain of three rows (a token whose every two rows hold no shape).
    'x'.repeat(36) + ' Son\nnet 4 here', '│ key sk-ant-ap │\n│ i03-abcdefgh  │', 'x'.repeat(33) + ' Claude\nMax tier here',
    'x'.repeat(38) + 'ey\nJ' + 'ghijklmnopqrstuvwxyz'.repeat(2).slice(0, 39) + '\n.eyJabc.x rest',
    // Its checks and the card arm's bounds, so taking one back moves the version too: an address split at the edge; a model
    // word with a mark inside, split at the edge; and, kept, a card row short of its border, a card of two columns, a row
    // that only ends in a border, and a card row over a row with none. The committed matcher's check, and the rule that a
    // row hitting alone is no wrap, are held by cases only: this table's scan answers no, and its rows of ours hold no shape.
    'x'.repeat(28) + ' host 10.20.\n30.40 rest', 'x'.repeat(36) + ' Son\nn' + String.fromCodePoint(0x0301) + 'et 4 here',
    '│ the Son     │\n│ net 4 here  │', '│ x │ the Son │\n│ net 4 │ y     │', 'the Son │\n│ net 4 │', '│ the Son │\nnet 4 here',
    // Wave 203's fix round 1 (review 4358), one probe per changed rule, none asking the engine: F1 (a chain of three rows
    // whose last row hits the account check alone, an account word across its first break, refused), and F3 (a box string
    // with a mark standing alone between two blanks, replaced).
    'x'.repeat(33) + ' Claude\nMax tier ' + 'x'.repeat(31) + '\nmy plan here', 'we saw Ann ' + String.fromCodePoint(0x0301) + ' Lee here',
    // Wave 211 (review 4372), one probe per changed rule, none asking the engine: A7 (a box string with a mark between
    // blanks, held by a text with another mark and a no-break space, read in round 1's order: replaced); and the replaced
    // row's straddle (a row holding a box string, at the edge in a key's head, then the key's tail: refused).
    'seen xQ ' + String.fromCodePoint(0x0300) + String.fromCodePoint(0xa0) + 'Ry here and more',
    'x'.repeat(22) + ' Ann Lee sk-ant-ap\ni03-abcdefgh rest',
    // Wave 211's fix round 1 (review 4430), one probe per changed rule: the chain as drawn (a JWT over three rows, its first
    // row a model row: refused, F5); a shape that reads behind its start, its field name across the break and its value a
    // character past it (refused, F4); and the path shape across a replaced row's break on the card arm (a model row's path
    // head at its card's border, the tail in the next card row: refused, F6). The committed matcher's chain reading is held by cases only: this table's scan
    // answers no. A7's second order, now rule 9's, moved probe 53 (refused).
    'x'.repeat(29) + ' opus 4 eyJ\n' + 'hbGciOiJIUzI1NiJ9abc'.padEnd(40, 'q') + '\n.eyJzdWIiOiIxIn0.sig',
    'x'.repeat(21) + ' opus 4 "access_tok\nen": "Zq9opaq" rest',
    '│ ' + 'opus 4 /home/'.padStart(20) + ' │\n│ ' + 'annlee rest'.padEnd(20) + ' │',
  ];
  // Each probe drawn as a box draws it: between two rules, the capture's status row under the lower one (rule 8). And the
  // status rule's own probes: no rule, another status text, the text twice.
  const rule = '─'.repeat(12);
  const boxed = (p: string): string => `${rule}\n${p}\n${rule}\n  ${FRAMES_STATUS_TEXT}\n`;
  const status = ['plain row\n', `${rule}\n  other status\n`, `${rule}\n  ${FRAMES_STATUS_TEXT}\n  ${FRAMES_STATUS_TEXT}\n`];
  return JSON.stringify([...probes.map(boxed), ...status].map((f) => reduceFrame(f, pane, ['ours text here'], ['/secret/x', 'bo', 'Ann Lee', 'nas', 'Jo Li', 'Q ' + String.fromCodePoint(0x0301) + ' R'], none)));
}
