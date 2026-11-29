// The box frames recipe's SHAPE rule (Desktop polish wave 198; plan docs/superpowers/plans/2026-11-28-box-frames-alarm.md
// section 2, after section 7 of docs/superpowers/plans/2026-11-26-box-frames-recipe.md, agreed in substance by the capture
// owner). L0, pure: imports only `shared/` siblings, and no `node:*` module.
//
// From a frame's REDUCED text (what the store keeps, cleared by the receiver's check) to a token list and its hash. A token
// keeps a row's CLASS and the structure the send reads, and never the build's own words outside a rule label and a chip:
// two builds that draw the box in the same form give the same tokens for the same part, whatever their banners and hints
// say. The tokens and the hash are the server's own: nothing here is ever served (the status read carries words, build
// names and frame ids only, `framesStanding.ts`).
import { fnv1a } from './framesCapture.js';
import { FRAMES_DECORATION, isRuleRow, oursSquashed, rowIsOurs, spans } from './framesReduce.js';
import { stripFrameSgr } from './framesResult.js';
import { PROMPT_GLYPH } from './pane-glyph.js';

/** The prompt glyph (`pane-glyph.ts`, its one spelling), and its older form, as a row of the box starts with it. */
export const FRAME_GLYPHS: readonly string[] = Object.freeze([PROMPT_GLYPH, '>']);

/** The border characters a blank row may hold: the vertical border and the four rounded corners, which a rule label keeps. */
export const FRAME_BORDERS: readonly string[] = Object.freeze(['│', '╭', '╮', '╰', '╯']);

/** The vertical border, which marks a glyph row or a row of our text that holds it (a rounded box's side). */
const SIDE = '│';

/** Claude Code's own paste label, as the send reads it (`server/src/inject/send.ts`'s `PASTE_CHIP`, which an L0 file
 *  cannot import: a copy across the ring boundary, held equal to the send's by a text case in `frames-shape.test.ts`). */
export const FRAME_CHIP_LABEL = '[Pasted text #';

const DECOR = new Set(FRAMES_DECORATION);
const BORDER = new Set(FRAME_BORDERS);

// ── the skeletons ───────────────────────────────────────────────────────────────────────────────────────────────

/** Whitespace runs as one space, trimmed, and every run of digits as `9`. */
const skeleton = (s: string): string => s.replace(/\s+/gu, ' ').trim().replace(/\p{Nd}+/gu, '9');

/** A rule row's label skeleton: every `─` removed, the corners kept (a rounded box's rules and an open box's differ,
 *  the coordinator's ruling on fix round 1), then {@link skeleton}. `↑ 156 more` is `↑ 9 more`; `╭────╮` is `╭╮`. */
const ruleLabel = (plain: string): string => skeleton(Array.from(plain).filter((c) => c !== '─').join(''));

const CHIP = /\[Pasted text #\p{Nd}/u;
/** A chip's skeleton: from the paste label to the next `]` (or the row's end), then {@link skeleton}. */
function chipLabel(plain: string): string {
  const at = plain.indexOf(FRAME_CHIP_LABEL);
  const end = plain.indexOf(']', at);
  return skeleton(plain.slice(at, end < 0 ? undefined : end + 1));
}

/** Whether a row, its leading spaces and `│` dropped, starts with the prompt glyph. */
const startsWithGlyph = (plain: string): boolean => FRAME_GLYPHS.some((g) => plain.replace(/^[\s│]+/u, '').startsWith(g));

// ── dim ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The dim state after one SGR sequence's parameters: `2` on; `22`, `0` and an empty sequence off; the extended colour
 *  forms (`38`, `48`, `58`) take their arguments with them, so a colour index of 2 is never read as dim. */
export function dimAfter(dim: boolean, params: string): boolean {
  if (params === '') return false;
  const ps = params.split(';');
  for (let k = 0; k < ps.length; k++) {
    const p = ps[k]!;
    const head = p.split(':')[0]!;
    if (head === '38' || head === '48' || head === '58') {
      if (p.includes(':')) continue; // the colon form carries its arguments inside its own parameter
      if (ps[k + 1] === '5') k += 2;
      else if (ps[k + 1] === '2') k += 4;
      continue;
    }
    const n = head === '' ? 0 : Number(head);
    if (n === 0 || n === 22) dim = false;
    else if (n === 2) dim = true;
  }
  return dim;
}

const SGR_AT = /\x1b\[([0-9;:]*)m/y;
/** Whether one or more of a row's characters that are neither whitespace nor decoration is drawn while dim is on. */
export function rowIsDim(row: string): boolean {
  let dim = false;
  let i = 0;
  while (i < row.length) {
    if (row.charCodeAt(i) === 0x1b) {
      SGR_AT.lastIndex = i;
      const m = SGR_AT.exec(row);
      if (m !== null) { dim = dimAfter(dim, m[1]!); i = SGR_AT.lastIndex; continue; }
    }
    const ch = String.fromCodePoint(row.codePointAt(i)!);
    if (dim && !/\s/u.test(ch) && !DECOR.has(ch)) return true;
    i += ch.length;
  }
  return false;
}

// ── the classes ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A row's class (plan 2.1): rule, chip, glyph, our text, blank, other. The first that matches wins. Module-private: only
 *  the token leaves this file, so the class needs no runtime list. */
type FrameRowClass = 'R' | 'C' | 'G' | 'T' | 'B' | 'X';

/** One row's class and token. */
function rowToken(row: string, oursSq: readonly string[]): { readonly cls: FrameRowClass; readonly token: string } {
  const plain = stripFrameSgr(row);
  const dim = (): string => (rowIsDim(row) ? '~' : '');
  const side = (): string => (plain.includes(SIDE) ? '|' : '');
  if (isRuleRow(plain)) return { cls: 'R', token: `R:${ruleLabel(plain)}` };
  if (CHIP.test(plain)) return { cls: 'C', token: `C${startsWithGlyph(plain) ? 'g' : ''}${dim()}:${chipLabel(plain)}` };
  if (startsWithGlyph(plain)) return { cls: 'G', token: `G${dim()}${side()}` };
  if (rowIsOurs(plain, oursSq)) return { cls: 'T', token: `T${dim()}${side()}` };
  const rest = Array.from(plain).filter((c) => !/\s/u.test(c) && !BORDER.has(c));
  if (rest.length === 0) return { cls: 'B', token: Array.from(plain).some((c) => BORDER.has(c)) ? 'B|' : 'B' };
  const { lead, tail } = spans(plain);
  const indent = /^ */.exec(plain)![0].length;
  return { cls: 'X', token: `X${indent}|${(lead + tail).replace(/\s/gu, '')}` };
}

// ── the shape ───────────────────────────────────────────────────────────────────────────────────────────────────

/** A frame's shape: its tokens and their hash. */
export interface FrameShape { readonly tokens: readonly string[]; readonly hash: string }

/** 16 lowercase hex over `text`: the recipes' FNV-1a (`framesCapture.ts#fnv1a`, the frames files' one copy) at their
 *  two seeds. */
const hex16 = (text: string): string => [0x811c9dc5, 0x9e3779b9].map((s) => fnv1a(text, s).toString(16).padStart(8, '0')).join('');

/** THE SHAPE RULE (plan section 2). `text`: a reduced frame. `cursor`: its `[column, row]`, or null. `ours`: the part's own
 *  fixed texts (`framesCapture.ts#framesOurs`). One token per row; above the box's top rule (the rule row above the lowest
 *  one, or the only one) each run of other rows is one `X+` and each run of blank rows one `B+`; then one cursor token,
 *  `@<row less the top rule's row>,<column>`, or `@-`. */
export function frameShape(text: string, cursor: readonly [number, number] | null, ours: readonly string[]): FrameShape {
  const rows = text.split('\n');
  if (rows.length > 1 && rows[rows.length - 1] === '') rows.pop();
  const oursSq = oursSquashed(ours);
  const read = rows.map((r) => rowToken(r, oursSq));
  const rules = read.flatMap((r, i) => (r.cls === 'R' ? [i] : []));
  const top = rules.length >= 2 ? rules[rules.length - 2]! : (rules[0] ?? 0);
  const tokens: string[] = [];
  read.forEach((r, i) => {
    if (i < top && (r.cls === 'X' || r.cls === 'B')) {
      if (i > 0 && read[i - 1]!.cls === r.cls) return;
      tokens.push(`${r.cls}+`);
      return;
    }
    tokens.push(r.token);
  });
  tokens.push(cursor === null ? '@-' : `@${cursor[1] - top},${cursor[0]}`);
  return { tokens, hash: hex16(JSON.stringify(tokens)) };
}

/** The shape version a shape function gives: the hash of its answers on a fixed probe table (plan 2.5), so a change in
 *  what the rule does changes the version and a change in how it is spelled does not. */
export function frameShapeVersionOf(shape: typeof frameShape): string {
  const rule = '─'.repeat(12);
  const status = '  ccrc capture';
  const ours = ['frames row 001 of 003 abc', 'frames row 002 of 003 abc', 'earlier turn ZQX'];
  const boxed = (...rows: string[]): string => [...rows, rule, status].join('\n');
  // A probe: a reduced frame, its cursor, and (for one probe only) the part's own texts in place of `ours`.
  const probes: readonly (readonly [string, readonly [number, number] | null, (readonly string[])?])[] = [
    // Plan 2.6's three examples, shortened.
    [['╭' + rule + '╮', '│ ✻ Welcome to the box │', '│              │', '│ ‹working directory› │', '╰' + rule + '╯', '', rule,
      '❯ frames row 001 of 003 abc', '  frames row 002 of 003 abc', rule, status].join('\n'), [30, 9]],
    [['banner one', 'banner two', '', rule.slice(0, 4) + ' ↑ 156 more ' + rule, '  frames row 002 of 003 abc', rule, status].join('\n'), [30, 4]],
    [boxed(rule, '❯ \x1b[2mTry "write a test"\x1b[0m'), [2, 1]],
    [boxed(rule, '❯ [Pasted text #1 +0 lines]'), null],
    // Every class, and the precedence: a chip on no glyph, a glyph row of our text, our text, a bordered blank, an X row.
    [boxed('earlier turn ZQX', '  ⎿  some words here', rule, '[Pasted text #12 +3 lines]', '❯ frames row 001 of 003 abc',
      '  frames row 002 of 003 abc', '│          │', '  hint words'), [0, 0]],
    // Dim: on, combined, a colour index of 2, the colon form, a reset, dim on decoration only.
    [boxed(rule, '\x1b[1;2m  frames row 001 of 003 abc\x1b[0m', '\x1b[38;5;2m  frames row 002 of 003 abc\x1b[m',
      '\x1b[38:5:2m  earlier turn ZQX', '\x1b[2m❯\x1b[22m frames row 001 of 003 abc'), null],
    // A cursor above the box's top rule.
    [boxed('x', rule, '❯ frames row 001 of 003 abc'), [5, 0]],
    // The border (fix round 1): a rounded box of our rows, no cursor, which the open box's tokens must not equal.
    [['╭' + rule + '╮', '│ ❯ frames row 001 of 003 abc │', '│   frames row 002 of 003 abc │', '╰' + rule + '╯', status].join('\n'), null],
    // The anchor (the coordinator's ruling 1 on step 1): one rule row, and three (a separator inside the box).
    [['zz', 'qq', '❯ frames row 001 of 003 abc', rule, status].join('\n'), null],
    [['zz', rule, 'hint words', '❯ frames row 001 of 003 abc', rule, 'more words', rule, status].join('\n'), [1, 3]],
    // Wave 202 (review 4267 F2, the coordinator's ruling: every rule whose take-back changes a token has a probe row): an
    // other row with edge characters from the top rule down, the older glyph, whitespace runs inside a rule label, and a
    // chip with no closing bracket.
    [boxed(rule, '❯ frames row 001 of 003 abc', '  ⎿  some words here'), null],
    [boxed(rule, '> frames row 001 of 003 abc'), null],
    [[rule.slice(0, 4) + ' 12   of\t345 ' + rule, '❯ frames row 001 of 003 abc', rule, status].join('\n'), null],
    [boxed(rule, '❯ [Pasted text #2 +5 lines'), null],
    // Wave 202 fix round 1 (review 4340 F1, the coordinator's ruling (ii): the table meets the rule for the whole grammar,
    // so the version moves once). One row per rule-part whose take-back changes a token; the task note's section 12
    // lists every rule-part of this file with its row, or why no take-back of it can change a token.
    // The trailing-line pop, and its guard: a frame that ends in a newline, in two, and in a row of spaces; an empty frame.
    [boxed(rule, '❯ frames row 001 of 003 abc') + '\n', null],
    [boxed(rule, '❯ frames row 001 of 003 abc') + '\n\n', null],
    [boxed(rule, '❯ frames row 001 of 003 abc') + '\n   ', null],
    ['', null],
    // No rule row at all, with a cursor: the anchor falls to row 0, and nothing above it collapses.
    [['hint words', '❯ frames row 001 of 003 abc'].join('\n'), [3, 1]],
    // A digit outside ASCII in a rule label.
    [[rule.slice(0, 4) + ' ١٢ more ' + rule, '❯ frames row 001 of 003 abc', rule, status].join('\n'), null],
    // Where two classes meet: a rule row holding a chip, the glyph, or our text.
    [boxed(rule.slice(0, 4) + ' [Pasted text #3 ' + rule, '❯ frames row 001 of 003 abc'), null],
    [boxed('❯ ' + rule, '❯ frames row 001 of 003 abc'), null],
    [boxed(rule.slice(0, 4) + ' frames row 001 of 003 abc ' + rule, '❯ frames row 001 of 003 abc'), null],
    // A chip whose words are the part's own text (the chip wins), cut at its bracket with words after it.
    [boxed(rule, '  [Pasted text #5] chip words'), null, ['[Pasted text #5] chip words']],
    // A paste label with no digit after it (not a chip), and a chip drawn dim.
    [boxed(rule, '  [Pasted text #x more'), null],
    [boxed(rule, '\x1b[2m  [Pasted text #6 +1 lines]\x1b[0m'), null],
    // Blank rows: a plain one from the top rule down, one of a tab, and one holding a lone corner.
    [boxed(rule, '❯ frames row 001 of 003 abc', '    ', '\t ', '   ╰   '), null],
    // Other rows: a tab before the words (the indent counts spaces only), an edge at the row's end, and words drawn dim.
    [boxed(rule, '\thint words', '  some words ●', '\x1b[2mhint words\x1b[0m'), null],
    // The dim reader's other forms: the background and underline colour indexes, a truecolour 2, the colon form followed
    // by dim, a reset (0, and empty) before the text, dim on spaces only and on a tab only (a space is decoration, a tab is
    // not), dim with a sub-parameter, and a colour code with neither 5 nor 2 after it (nothing skipped, so the dim holds).
    [boxed(rule, '\x1b[48;5;2m  frames row 001 of 003 abc', '\x1b[58;5;2m  frames row 002 of 003 abc', '\x1b[38;2;2;2;2m  earlier turn ZQX',
      '\x1b[38:5:2;2m  frames row 001 of 003 abc', '\x1b[2m\x1b[0m  frames row 002 of 003 abc', '\x1b[2m\x1b[m  earlier turn ZQX',
      '\x1b[2m  \x1b[22mframes row 001 of 003 abc', '\x1b[2m\t\x1b[22mframes row 002 of 003 abc', '\x1b[2:1m  frames row 002 of 003 abc', '\x1b[38;9;2m  earlier turn ZQX'), null],
    // Wave 202 fix round 2 (review 4353, round 2): the rule-parts round 1's table still left without a row.
    // A `]` before the paste label (an image chip, then a paste chip): the bracket is searched for from the label.
    [boxed(rule, '❯ [Image #1] [Pasted text #2 +3 lines]'), null],
    // One blank row per corner of the border set (the lone `╰` is above, the side `│` in the class probe).
    [boxed(rule, '❯ frames row 001 of 003 abc', '   ╭   ', '   ╮   ', '   ╯   '), null],
    // A no-break space before the glyph: the glyph is found after any whitespace, not only a space.
    [boxed(rule, ' ❯ frames row 001 of 003 abc'), null],
    // A digit outside ASCII in the chip's number: a chip needs a digit of any script.
    [boxed(rule, '❯ [Pasted text #١ +3 lines]'), null],
    // A rule row that is also the part's own text (its own `ours` holds the run of `─`): the rule wins over our text.
    [boxed('─'.repeat(10) + ' rule words', '❯ frames row 001 of 003 abc'), null, ['─'.repeat(10) + ' rule words']],
  ];
  return hex16(JSON.stringify(probes.map(([t, c, o]) => shape(t, c, o ?? ours))));
}

/** THE shape version: this rule's answers on its probe table. */
export const FRAME_SHAPE_VERSION: string = frameShapeVersionOf(frameShape);
