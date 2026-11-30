// The box frames recipe's reducer and the receiver's check (Desktop polish wave 187; plan
// docs/superpowers/plans/2026-11-26-box-frames-recipe.md section 5.2; the capture owner's calls 1549 and 1558, and its yes to
// packet 2 with the corrected rule 2). One case or more per rule, the owner's four rule-2 cases, the coordinator's two
// rule-row cases, idempotence, and the over-replacement on the recorded 2.1.300 panes, pinned as measured.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CANARY } from '../../shared/private-names.mjs';
import { framesScan } from '../../shared/framesScan.mjs';
import { FRAMES_NUDGE_TEXT, FRAMES_RECIPE_VERSION, framesOurs } from '../../shared/framesCapture.js';
import { FRAMES_PARTS, frameSize, FRAMES_VERSION_SHAPE } from '../../shared/framesResult.js';
import {
  FRAMES_DECORATION, FRAMES_MARK_RANGES, FRAMES_REPLACED, FRAMES_STATUS_TEXT, FRAMES_ONE_CELL_RANGES, FRAMES_WIDE_KEPT, PATH_LIKE, checkReducedFrame, credentialShaped, frameCellWidth, isRuleRow, reduceFrame,
  reducerFingerprint, rowIsOurs, runsToTheEdge, statusRowOf, type FramesScan,
} from '../../shared/framesReduce.js';

const ESC = '\x1b';
const PANE = { cols: 220, rows: 50 };
const NONE: FramesScan = () => false;
const COMMITTED: FramesScan = framesScan;
const OURS = ['frames row 001 of 003 abcdefghij', 'frames earlier turn ZQX-END-turn', FRAMES_NUDGE_TEXT];
/** The capture's status row, which sits directly under the frame's lowest rule (rule 8, review 4069's F3). */
const STATUS = `  ${FRAMES_STATUS_TEXT}`;
/** The box's lower rule as a frame draws it, the status row under it. */
const LOWER = '─'.repeat(60);
/** A frame of `rows` exactly as given: for the cases that draw their own rules and status row. */
const raw = (...rows: string[]): string => rows.join('\n') + '\n';
/** A frame of `rows` above the box's lower rule and the capture's status row, as every recipe frame ends (rule 8), so a
 *  case's rows are its first rows. */
const frame = (...rows: string[]): string => raw(...rows, LOWER, STATUS);
const reduced = (f: string, privates: readonly string[] = [], ours: readonly string[] = OURS): string => {
  const r = reduceFrame(f, PANE, ours, privates, NONE);
  if (r.kind !== 'reduced') throw new Error(`refused: ${r.refusal}`);
  return r.text;
};
const width = (row: string): number => Array.from(row.replace(/\x1b\[[0-9;:]*m/g, '')).length;
const plainOf = (row: string): string => row.replace(/\x1b\[[0-9;:]*m/g, '');
/** The recorded panes (each holds SGR only, measured). */
const PANES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'panes');
/** A recorded pane's real size, measured as the reader measures it: its rows and its widest row. */
const realPane = (recorded: string): { cols: number; rows: number } => {
  const s = frameSize(recorded);
  return { cols: s.width, rows: s.rows };
};
/** A recorded pane as the recipe meets it (review 4086, F-H): under the capture's settings the status row is drawn directly
 *  under the lowest rule (rule 8), a NEW row, so the pane's top row scrolls off and the frame keeps the pane's real height.
 *  Every other row the build drew is kept. Every recorded pane has a rule row (pinned below), so none is left as it is. */
const asTheRecipeMeetsIt = (recorded: string): string => {
  const rows = recorded.split('\n');
  let low = -1;
  rows.forEach((l, i) => { if (isRuleRow(plainOf(l))) low = i; });
  if (low < 1) throw new Error('a recorded pane with no rule row under its top row');
  return [...rows.slice(1, low + 1), STATUS, ...rows.slice(low + 1)].join('\n');
};

/** Inclusive ranges sorted and merged where adjacent: what a generated table holds. */
const merge = (ranges: [number, number][]): [number, number][] => {
  const sorted = [...ranges].sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last !== undefined && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
};
/** A generated table's source text as the generator writes it: eight pairs to a line. */
const generated = (ranges: readonly (readonly [number, number])[]): string => {
  const hex = (n: number): string => `0x${n.toString(16).toUpperCase().padStart(4, '0')}`;
  const items = ranges.map(([a, b]) => `[${hex(a)}, ${hex(b)}]`);
  const lines: string[] = [];
  for (let i = 0; i < items.length; i += 8) lines.push(`  ${items.slice(i, i + 8).join(', ')},\n`);
  return lines.join('');
};
/** The shared file's generated table `name` as source text: the lines between its opening line and its close. */
const tableSource = (shared: string, name: string): string => {
  const open = shared.indexOf(`export const ${name}`);
  const start = shared.indexOf('\n', open) + 1;
  return shared.slice(start, shared.indexOf(']);', start));
};

describe('rule 1: the shape gate', () => {
  it('refuses a frame with a hyperlink, never strips it', () => {
    expect(reduceFrame(frame(`${ESC}]8;;x${ESC}\\link`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
  });
  it('refuses a frame over the cap', () => {
    expect(reduceFrame(frame('x'.repeat(221)), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
  });
  // Review 4069's F1, the coordinator's ruling: by Unicode class, one case per class, on a row that is ours and on one that is not.
  for (const [name, c] of [
    ['a C1 control (a one-character CSI)', '\u009b'], ['a format character (a bidi isolate)', '⁦'], ['a format character (a joiner)', '‍'],
    ['the line separator', ' '], ['the paragraph separator', ' '], ['a lone surrogate', '\ud800'], ['a private-use character', ''],
  ] as const) {
    it(`refuses a frame holding ${name} whole, on our row and on a foreign one, here and in the receiver's check`, () => {
      expect(reduceFrame(frame(`❯ frames row 001 of 003${c} abcdefghij`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
      expect(reduceFrame(frame(`  plain${c} row`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
      expect(checkReducedFrame(frame(`  plain${c} row`), PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'not-a-frame' });
    });
  }
});

describe('a wrap through a private string or a path (review 4069, F2, the coordinator\'s ruling)', () => {
  const HOME = '/home/user-a';
  const WORK = '/srv/capture-x/work';
  // The box's strings as the runner gives them: the home, the user, the host and its short form, the capture's working directory.
  const BOX = [HOME, 'user-a', 'host-a.example', 'host-a', WORK];
  const refusedHere = (f: string, privates: readonly string[] = BOX): unknown => reduceFrame(f, PANE, OURS, privates, NONE);
  const REFUSED = { kind: 'refused', refusal: 'private-shape' };

  it('the reviewer\'s first frame: a home path wrapped across two rows is refused whole on the box', () => {
    expect(refusedHere(frame('working in /home/use', 'r-a/projects/x', 'ter/work'))).toEqual(REFUSED);
  });
  it('the reviewer\'s second frame: a path wrapped after the private string is refused whole on the box', () => {
    expect(refusedHere(frame(`cwd ${HOME}/proj`, 'ectname/src'))).toEqual(REFUSED);
  });
  for (const p of BOX) {
    it(`every split point of ${p}, with and without colour codes between the halves, refuses the frame whole`, () => {
      const cps = Array.from(p);
      for (let k = 1; k < cps.length; k++) {
        const [head, tail] = [cps.slice(0, k).join(''), cps.slice(k).join('')];
        expect(refusedHere(frame(`  some text ${head}`, `${tail} more text`)), `${head}|${tail}`).toEqual(REFUSED);
        expect(refusedHere(frame(`  some text ${head}${ESC}[0m`, `${ESC}[2m${tail} more text`)), `${head}|SGR|${tail}`).toEqual(REFUSED);
        expect(refusedHere(frame(`│ some text ${head} │`, `│ ${tail} more text │`)), `${head}|border|${tail}`).toEqual(REFUSED);
      }
    });
  }
  it('a path-like token run to a full-width row\'s last column and going on below is refused whole, with no string known', () => {
    const edge = `  see ${'x'.repeat(PANE.cols - 14)} /srv/ab`;
    expect(Array.from(edge)).toHaveLength(PANE.cols);
    expect(refusedHere(frame(edge, 'cdef rest'), [])).toEqual(REFUSED);
    expect(checkReducedFrame(frame(edge, 'cdef rest'), PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
  });
  it('a full-width row of words, or a rule row, above a row that begins with a slash is not a wrapped path', () => {
    const words = `  ${'word '.repeat(43)}wor`;
    expect(Array.from(words)).toHaveLength(PANE.cols);
    expect(reduced(frame(words, 'next words'))).toBe(frame(words, 'next words'));
    const ruled = raw('─'.repeat(PANE.cols), '  /help for help', '─'.repeat(30), STATUS);
    expect(reduced(ruled)).toBe(ruled);
  });

  // The server has none of the box's strings: it refuses by shape what a box without the fix sent.
  it('the receiver refuses the reviewer\'s first frame as the box sent it before this round: a token cut at a row\'s end', () => {
    const sent = frame(`${FRAMES_REPLACED.cwd} `, `${Array.from(FRAMES_REPLACED.cwd).slice(0, 16).join('')}`, 'ter/work');
    expect(checkReducedFrame(sent, PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
  });
  it('the receiver refuses the reviewer\'s second frame as the box sent it before this round: a whole token, then a row going on with a path', () => {
    const sent = frame(`${FRAMES_REPLACED.cwd}${' '.repeat(2)}`, 'ectname/src');
    expect(checkReducedFrame(sent, PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
  });
  it('the class: a cut token anywhere, either end, and a path\'s tail after any token or after a row run to the edge', () => {
    for (const f of [frame('  see ‹model here'), frame('  odel› and more'), frame('  ‹working dir› x'), frame(`  ${FRAMES_REPLACED.model} then ‹acc`)]) {
      expect(checkReducedFrame(f, PANE, OURS, NONE), f).toEqual({ ok: false, refusal: 'private-shape' });
    }
    for (const t of Object.values(FRAMES_REPLACED)) {
      expect(checkReducedFrame(frame(`│ ${t}     │`, '│ a/b more │'), PANE, OURS, NONE), t).toEqual({ ok: false, refusal: 'private-shape' });
    }
    const edge = `  ${'x'.repeat(PANE.cols - 2)}`;
    expect(checkReducedFrame(frame(edge, 'yz/q'), PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
  });
  it('a whole token with no path after it, and a path row after a row of ours, pass the receiver', () => {
    expect(checkReducedFrame(frame(`  ${FRAMES_REPLACED.model}  `, '  ? for shortcuts'), PANE, OURS, NONE)).toEqual({ ok: true });
    expect(checkReducedFrame(frame(`> ${FRAMES_NUDGE_TEXT.slice(0, 60)}`, `  ${FRAMES_NUDGE_TEXT.slice(60, 120)}`), PANE, OURS, NONE)).toEqual({ ok: true });
  });
  it('our own text wrapped at exactly the pane\'s width inside a path is ours on both rows, and reduces unchanged (review 4086, F-G)', () => {
    // The mail notice holds `~/.local/bin/…`; a turn of ours wrapped inside that path runs to the last column, and the row
    // under it goes on with the path. Both rows are ours, so the full-width rule does not read them as a wrapped path.
    const k = FRAMES_NUDGE_TEXT.indexOf('~/.local/bin/') + 5;
    const a = `${' '.repeat(PANE.cols - k - 2)}> ${FRAMES_NUDGE_TEXT.slice(0, k)}`;
    const b = `  ${FRAMES_NUDGE_TEXT.slice(k, k + 150)}`;
    expect([Array.from(a).length, a.endsWith('~/.lo'), b.trimStart().startsWith('cal/bin/')]).toEqual([PANE.cols, true, true]);
    expect(reduced(frame(a, b))).toBe(frame(a, b));
    expect(checkReducedFrame(frame(a, b), PANE, OURS, NONE)).toEqual({ ok: true });
  });
});

describe('the full-width rule counts screen cells, two for a wide character (review 4086, F-B, the coordinator\'s ruling)', () => {
  const P = { cols: 40, rows: 8 };
  const boxed = (...rows: string[]): string => raw(...rows, '─'.repeat(P.cols), STATUS);
  const both = (f: string): unknown[] => [reduceFrame(f, P, [], [], NONE), checkReducedFrame(f, P, [], NONE)];
  const REFUSED = [{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }];
  it('the reviewer\'s frame: a row that reaches the last column with a wide character, a path going on below, refuses on both hosts', () => {
    const edge = `🎯${'x'.repeat(33)} /pro`;
    expect(Array.from(edge)).toHaveLength(P.cols - 1); // 39 code points, 40 cells
    expect(both(boxed(edge, 'ject-x rest'))).toEqual(REFUSED);
    const cjk = `${'漢'.repeat(17)}x /pro`; // 23 code points, 40 cells
    expect(both(boxed(cjk, 'ject-x rest'))).toEqual(REFUSED);
  });
  it('an ASCII row run to the last column still refuses', () => {
    const edge = `${'x'.repeat(35)} /pro`;
    expect(Array.from(edge)).toHaveLength(P.cols);
    expect(both(boxed(edge, 'ject-x rest'))).toEqual(REFUSED);
  });
  it('a row of wide characters one cell short of the edge is not run to it, and reduces unchanged', () => {
    const short = `${'漢'.repeat(17)} /pro`; // 39 cells
    const f = boxed(short, 'ject-x rest');
    expect(both(f)).toEqual([{ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } }, { ok: true }]);
  });
});

describe('the width table is the Unicode East Asian Width data file (review 4109, R1; the coordinator\'s rulings 1 and 2 on wave 195, and on review 4133, F2)', () => {
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const FIXTURE_BYTES = readFileSync(path.join(HERE, 'fixtures', 'unicode-east-asian-width.txt'));
  const FIXTURE = FIXTURE_BYTES.toString('utf8');
  const SHARED = readFileSync(path.join(HERE, '..', '..', 'shared', 'framesReduce.ts'), 'utf8');
  const DATA_LINE = /^([0-9A-F]{4,6})(?:\.\.([0-9A-F]{4,6}))?\s*;\s*(N|Na|H|A|W|F)\s+#/;
  const ONE = ['N', 'Na', 'H', 'A'];
  /** Every data line of the fixture: its range and its property. */
  const dataLines = (): { a: number; b: number; p: string }[] =>
    FIXTURE.split('\n').filter((l) => /^[0-9A-F]/.test(l)).map((l) => {
      const m = DATA_LINE.exec(l);
      if (m === null) throw new Error(`not a data line of the width file: ${l}`);
      return { a: parseInt(m[1]!, 16), b: parseInt(m[2] ?? m[1]!, 16), p: m[3]! };
    });
  /** The fixture's one-cell lines (N, Na, H, A), merged: what the shared table must be. */
  const oneCellFromFixture = (): [number, number][] => merge(dataLines().filter((l) => ONE.includes(l.p)).map((l) => [l.a, l.b]));
  /** What the data file says of every code point, with no engine asked: 0 not listed (so unassigned in 17.0; not every unassigned one, since the file lists 56,166 of them as W), 1 one cell, 2 W or F. */
  const BY_FILE = ((): Uint8Array => {
    const by = new Uint8Array(0x110000);
    for (const l of dataLines()) for (let cp = l.a; cp <= l.b; cp++) by[cp] = ONE.includes(l.p) ? 1 : 2;
    return by;
  })();
  const inKept = (cp: number): boolean => FRAMES_WIDE_KEPT.some(([a, b]) => cp >= a && cp <= b);
  /** The width the table and the stated addition give a code point, with no engine asked. */
  const byTable = (cp: number): 1 | 2 => (inKept(cp) || BY_FILE[cp] !== 1 ? 2 : 1);
  /** The shared file's table as source text, as the generator writes it from the fixture. */
  const tableText = (): string => tableSource(SHARED, 'FRAMES_ONE_CELL_RANGES');
  /** THE RULE ON MAIN at 86b2c2d6e2, as data: its hand list's ranges, and an emoji drawn as one. */
  const MAIN_RANGES: readonly (readonly [number, number])[] = [
    [0x1100, 0x115f], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xac00, 0xd7a3],
    [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x20000, 0x3fffd],
  ];
  const inMain = (cp: number): boolean => MAIN_RANGES.some(([a, b]) => cp >= a && cp <= b);
  const everyCodePoint = (f: (cp: number, c: string) => void): void => {
    for (let cp = 0; cp <= 0x10ffff; cp++) if (cp < 0xd800 || cp > 0xdfff) f(cp, String.fromCodePoint(cp));
  };

  it('the fixture IS the public data file EastAsianWidth-17.0.0.txt, byte for byte, and the shared file names the same file', () => {
    expect(createHash('sha256').update(FIXTURE_BYTES).digest('hex')).toBe('ea7ce50f3444a050333448dffef1cadd9325af55cbb764b4a2280faf52170a33');
    expect(FIXTURE_BYTES.length).toBe(201595);
    expect(FIXTURE.split('\n').slice(0, 2)).toEqual(['# EastAsianWidth-17.0.0.txt', '# Date: 2025-07-24, 00:12:54 GMT']);
    expect(dataLines()).toHaveLength(2678);
    expect(SHARED).toContain('EastAsianWidth-17.0.0.txt');
  });
  it('the shared table is the fixture\'s N, Na, H and A lines merged, as the generator writes them: they cannot drift', () => {
    const want = oneCellFromFixture();
    expect(want).toHaveLength(747);
    expect(tableText()).toBe(generated(want));
    expect(FRAMES_ONE_CELL_RANGES.map(([a, b]) => [a, b])).toEqual(want);
  });
  it('the shared table\'s source text is ASCII only, byte for byte', () => {
    const bytes = [...new TextEncoder().encode(tableText())];
    expect(bytes.length).toBe(14426);
    expect(bytes.filter((b) => b > 0x7f)).toEqual([]);
  });
  it('the docs guard\'s allowance is generated rows only: the shared file spells the selector ranges pair once in each generated table, and nowhere else', () => {
    // `single-definition/docs-l0.test.ts` lets this file hold the docs path's selector ranges pair because the width
    // table has a generated row with the same range (the coordinator's ruling on the red guard), and since wave 197 the
    // mark table has one too (the variation selectors supplement is Mn). A hand-written copy anywhere else in the file
    // would ride that allowance, so it is held to exactly one per table, and two in the file.
    const PAIR = /0xe0100\s*,\s*0xe01ef/gi;
    expect(SHARED.match(PAIR) ?? []).toHaveLength(2);
    expect(tableText().match(PAIR) ?? []).toHaveLength(1);
    expect(tableSource(SHARED, 'FRAMES_MARK_RANGES').match(PAIR) ?? []).toHaveLength(1);
  });
  it('every line of the fixture, first, last and one inside, counts what the file says; the code point just outside each one-cell range counts two', () => {
    let outside = 0;
    for (const l of dataLines()) {
      for (const cp of [l.a, l.b, l.a + ((l.b - l.a) >> 1)]) {
        const c = String.fromCodePoint(cp);
        const want = ONE.includes(l.p) && !inKept(cp) && !/\p{Emoji_Presentation}/u.test(c) ? 1 : 2;
        expect(frameCellWidth(c), `${cp.toString(16)} ${l.p}`).toBe(want);
      }
    }
    for (const [a, b] of oneCellFromFixture()) {
      for (const cp of [a - 1, b + 1]) {
        if (cp < 0 || cp > 0x10ffff) continue;
        expect(frameCellWidth(String.fromCodePoint(cp)), cp.toString(16)).toBe(2);
        outside++;
      }
    }
    expect(outside).toBe(1493);
  });
  it('unknown is relative to the table, never to the engine: a code point the 17.0 file does not list counts two cells, whatever the engine has assigned', () => {
    // The reviewer's measured case (review 4133, F2): code points the next version's public data lists as Wide that this
    // file does not list (Jurchen, Khitan, Tangut components, a small archaic Katakana YE), and ruling 2's unassigned and
    // noncharacter samples. None is listed here; each counts two cells with no engine class asked.
    for (const cp of [0x18e00, 0x19191, 0x191a0, 0x191d2, 0x18cd6, 0x18cda, 0x18d1f, 0x18d20, 0x1b168, 0x0378, 0xfdd0, 0x1ffff]) {
      expect(BY_FILE[cp], cp.toString(16)).toBe(0);
      expect(frameCellWidth(String.fromCodePoint(cp)), cp.toString(16)).toBe(2);
    }
    let unlisted = 0;
    everyCodePoint((cp, c) => { if (BY_FILE[cp] === 0) { unlisted++; if (frameCellWidth(c) !== 2) throw new Error(`unlisted ${cp.toString(16)} counts one`); } });
    expect(unlisted).toBe(758564);
  });
  it('the engine\'s emoji class only widens: every code point counts at least what the table gives it, and every one it counts wider is an emoji drawn as one', () => {
    const widened: number[] = [];
    everyCodePoint((cp, c) => {
      const [w, t] = [frameCellWidth(c), byTable(cp)];
      if (w < t) throw new Error(`${cp.toString(16)} counts narrower than the table`);
      if (w > t) { widened.push(cp); if (!/\p{Emoji_Presentation}/u.test(c)) throw new Error(`${cp.toString(16)} widened by something else`); }
    });
    // The regional indicators, N in the data file, are emoji drawn as one: the class is what makes them two cells.
    for (let cp = 0x1f1e6; cp <= 0x1f1ff; cp++) expect(widened, cp.toString(16)).toContain(cp);
  });
  it('no code point counts narrower than it did on main, with no engine asked, and on this engine too: the one stated addition keeps the eight ambiguous ones main counted wide', () => {
    let wider = 0;
    const narrower: string[] = [];
    everyCodePoint((cp) => {
      const [now, was] = [byTable(cp), inMain(cp) ? 2 : 1];
      if (now < was) narrower.push(cp.toString(16));
      else if (now > was) wider++;
    });
    expect(narrower).toEqual([]);
    expect(wider).toBe(768240);
    // With the engine's emoji class on both sides, as main and this function each read it.
    const narrowerHere: string[] = [];
    everyCodePoint((cp, c) => { const ep = /\p{Emoji_Presentation}/u.test(c); if (frameCellWidth(c) < (inMain(cp) || ep ? 2 : 1)) narrowerHere.push(cp.toString(16)); });
    expect(narrowerHere).toEqual([]);
    // The addition is exactly U+3248 to U+324F, A in the data file, each two cells.
    expect(FRAMES_WIDE_KEPT.map(([a, b]) => [a, b])).toEqual([[0x3248, 0x324f]]);
    for (let cp = 0x3248; cp <= 0x324f; cp++) {
      expect(BY_FILE[cp], cp.toString(16)).toBe(1);
      expect(frameCellWidth(String.fromCodePoint(cp)), cp.toString(16)).toBe(2);
    }
  });
  it('the reviewer\'s and the panel\'s unlisted-before wide characters are two cells, and so is a regional indicator, which the file gives N', () => {
    for (const cp of [0x2329, 0xfe10, 0xa960, 0x16fe0, 0x17000, 0x1b000, 0x1f200, 0xac00, 0xff01]) {
      expect(frameCellWidth(String.fromCodePoint(cp)), cp.toString(16)).toBe(2);
    }
    expect(BY_FILE[0x1f1e6]).toBe(1);
    expect(frameCellWidth(String.fromCodePoint(0x1f1e6))).toBe(2);
  });
  it('a private-use code point is refused by the shape gate before any width is asked; were it asked, it would count one cell', () => {
    const P = { cols: 20, rows: 8 };
    const boxed = (...rows: string[]): string => raw(...rows, '─'.repeat(P.cols), STATUS);
    // Reaching the edge through an unlisted code point refuses a path going on below, on both hosts.
    const edge = `ab/${'c'.repeat(15)}${String.fromCodePoint(0x0378)}`;
    expect(reduceFrame(boxed(edge, 'tail rest'), P, [], [], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
    expect(checkReducedFrame(boxed(edge, 'tail rest'), P, [], NONE)).toEqual({ ok: false, refusal: 'private-shape' });
    const pua = `ab/${'c'.repeat(16)}${String.fromCodePoint(0xe000)}`;
    expect(reduceFrame(boxed(pua, 'tail rest'), P, [], [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
    expect(checkReducedFrame(boxed(pua, 'tail rest'), P, [], NONE)).toEqual({ ok: false, refusal: 'not-a-frame' });
    expect(frameCellWidth(String.fromCodePoint(0xe000))).toBe(1);
  });
});

describe('the mark table is the Unicode general category data file, so the leading-mark rule asks no engine (review 4168; the coordinator\'s item 3 for wave 197)', () => {
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const FIXTURE_BYTES = readFileSync(path.join(HERE, 'fixtures', 'unicode-derived-general-category.txt'));
  const FIXTURE = FIXTURE_BYTES.toString('utf8');
  const SHARED = readFileSync(path.join(HERE, '..', '..', 'shared', 'framesReduce.ts'), 'utf8');
  const DATA_LINE = /^([0-9A-F]{4,6})(?:\.\.([0-9A-F]{4,6}))?\s*;\s*([A-Z][a-z])\s+#/;
  const MARKS = ['Mn', 'Mc', 'Me'];
  const dataLines = (): { a: number; b: number; c: string }[] =>
    FIXTURE.split('\n').filter((l) => /^[0-9A-F]/.test(l)).map((l) => {
      const m = DATA_LINE.exec(l);
      if (m === null) throw new Error(`not a data line of the category file: ${l}`);
      return { a: parseInt(m[1]!, 16), b: parseInt(m[2] ?? m[1]!, 16), c: m[3]! };
    });
  /** The fixture's mark lines (Mn, Mc, Me), merged: what the shared table must be. */
  const marksFromFixture = (): [number, number][] => merge(dataLines().filter((l) => MARKS.includes(l.c)).map((l) => [l.a, l.b]));
  /** The 42 marks the 16.0 file does not list as marks and the 17.0 file does (measured against
   *  DerivedGeneralCategory-16.0.0.txt, which is not in the tree): the ones a 16.0 engine's mark class missed. */
  const NEW_IN_17: readonly (readonly [number, number])[] = [
    [0x1acf, 0x1add], [0x1ae0, 0x1aeb], [0x10efa, 0x10efb], [0x11b60, 0x11b67], [0x1e6e3, 0x1e6e3], [0x1e6e6, 0x1e6e6], [0x1e6ee, 0x1e6ef], [0x1e6f5, 0x1e6f5],
  ];
  const TURN = String.fromCodePoint(0x23fa);

  it('the fixture IS the public data file DerivedGeneralCategory-17.0.0.txt, byte for byte, and the shared file names the same file', () => {
    expect(createHash('sha256').update(FIXTURE_BYTES).digest('hex')).toBe('d62e5bab70ca74f099343f71224fa051cb1fdd61a1ab45c0488c44cfc0b6102e');
    expect(FIXTURE_BYTES.length).toBe(277514);
    expect(FIXTURE.split('\n').slice(0, 2)).toEqual(['# DerivedGeneralCategory-17.0.0.txt', '# Date: 2025-07-24, 00:12:50 GMT']);
    expect(dataLines()).toHaveLength(4144);
    expect(SHARED).toContain('DerivedGeneralCategory-17.0.0.txt');
  });
  it('the shared mark table is the fixture\'s Mn, Mc and Me lines merged, as the generator writes them: they cannot drift', () => {
    const want = marksFromFixture();
    expect(want).toHaveLength(327);
    expect(tableSource(SHARED, 'FRAMES_MARK_RANGES')).toBe(generated(want));
    expect(FRAMES_MARK_RANGES.map(([a, b]) => [a, b])).toEqual(want);
    const bytes = [...new TextEncoder().encode(tableSource(SHARED, 'FRAMES_MARK_RANGES'))];
    expect(bytes.length).toBe(6240);
    expect(bytes.filter((b) => b > 0x7f)).toEqual([]);
  });
  it('the rule asks no engine: the shared file\'s only property escape, in any spelling, is the emoji-presentation one (review 4217, R5)', () => {
    expect([...new Set(SHARED.match(/\\[pP]\{[^}]*\}/g) ?? [])]).toEqual(['\\p{Emoji_Presentation}']);
  });
  it('every mark the table lists, as the first code point of a next row after the turn marker, is a straddle: a row one cell short is at the edge', () => {
    const P = { cols: 20, rows: 8 };
    const short = `ab/${'x'.repeat(16)}`;
    let n = 0;
    for (const [a, b] of marksFromFixture()) {
      for (let cp = a; cp <= b; cp++) {
        n++;
        if (!runsToTheEdge(short, `${TURN}${String.fromCodePoint(cp)}je`, P)) throw new Error(`${cp.toString(16)} not read as a leading mark`);
      }
    }
    expect(n).toBe(2543);
    // The emoji selector (Mn) and the keycap mark (Me) are in the table, so their own arm is gone.
    for (const cp of [0xfe0f, 0x20e3]) expect(FRAMES_MARK_RANGES.some(([a, b]) => cp >= a && cp <= b), cp.toString(16)).toBe(true);
    // A narrow first character that is no mark is still not a straddle.
    for (const c of ['j', '1', '.', String.fromCodePoint(0x1160)]) expect(runsToTheEdge(short, `${TURN}${c}je`, P), c).toBe(false);
  });
  for (const cols of [20, 220]) {
    const W = { cols, rows: 8 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const on = (f: string): unknown[] => [reduceFrame(f, W, [], [], NONE), checkReducedFrame(f, W, [], NONE)];
    const short = `ab/${'x'.repeat(cols - 4)}`;
    it(`at ${cols} columns: the 42 marks new in Unicode 17.0, each as the first code point after the turn marker, bare and indented, make a straddle that refuses on both hosts, with no engine asked`, () => {
      let n = 0;
      for (const [a, b] of NEW_IN_17) {
        for (let cp = a; cp <= b; cp++) {
          n++;
          const m = String.fromCodePoint(cp);
          expect(FRAMES_MARK_RANGES.some(([x, y]) => cp >= x && cp <= y), cp.toString(16)).toBe(true);
          for (const next of [`${TURN}${m}ject rest`, `  ${TURN}${m}ject rest`]) {
            expect(on(at(short, next)), `${cp.toString(16)} ${JSON.stringify(next)}`).toEqual([{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }]);
          }
        }
      }
      expect(n).toBe(42);
    });
  }
});

describe('the capture owner\'s condition: a row truly at the edge is at the edge (review 4109, R1, the coordinator\'s rulings 3 and 4 on wave 195)', () => {
  // Pane 20 wide, the reviewer's measured frames: `ab/` and filler reach the last column, and `tail` goes on below. No
  // private string is known, so only the full-width rule can refuse them. Each is refused whole on the box (`reduceFrame`)
  // and by the server's check (`checkReducedFrame`): the one function.
  const P = { cols: 20, rows: 8 };
  const boxed = (...rows: string[]): string => raw(...rows, '─'.repeat(P.cols), STATUS);
  const both = (f: string): unknown[] => [reduceFrame(f, P, [], [], NONE), checkReducedFrame(f, P, [], NONE)];
  const REFUSED = [{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }];
  const KEPT = (f: string): unknown[] => [{ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } }, { ok: true }];
  const WIDE = String.fromCodePoint(0x6f22);

  it('a row reaching the last column through a wide character outside the old hand list, then a continued path tail, refuses on both hosts', () => {
    for (const cp of [0x2329, 0xfe10, 0xa960, 0x16fe0, 0x17000, 0x1b000, 0x1f200]) {
      const edge = `ab/${'c'.repeat(15)}${String.fromCodePoint(cp)}`; // 19 code points, 20 cells
      expect(both(boxed(edge, 'tail rest')), cp.toString(16)).toEqual(REFUSED);
    }
  });
  it('a straddler at the last column, then a continued tail: the row ends one cell short as drawn, with no trailing space, and refuses on both hosts', () => {
    const short = `ab/${'c'.repeat(16)}`; // 19 cells: the wide character did not fit in the last cell and was wrapped whole
    expect(both(boxed(short, `${WIDE}tail rest`))).toEqual(REFUSED);
  });
  it('the same straddle with the blank last cell read as a trailing space: measured after trailing spaces are dropped, it refuses on both hosts', () => {
    const drawn = `ab/${'c'.repeat(16)} `; // 20 code points as drawn, 19 cells once the trailing space is dropped
    expect(both(boxed(drawn, `${WIDE}tail rest`))).toEqual(REFUSED);
  });
  it('a row one cell short whose next row begins with a narrow character is a short row, not a wrap, and is kept', () => {
    // The narrow character would have fitted in the last cell, so the terminal did not wrap there.
    const short = `ab/${'c'.repeat(16)}`;
    expect(both(boxed(short, 'tail rest'))).toEqual(KEPT(boxed(short, 'tail rest')));
  });
  it('a row two cells short, even with a wide character below, is kept', () => {
    const short = `ab/${'c'.repeat(15)} `;
    expect(both(boxed(short, `${WIDE}tail rest`))).toEqual(KEPT(boxed(short, `${WIDE}tail rest`)));
  });

  // Review 4133's F1, the coordinator's ruling: ONE reader of the next row. The straddle asks the first character of the
  // same content the tail is read from, after the leading decoration, so a decorated next row cannot hide a straddle.
  const SEL = String.fromCodePoint(0xfe0f);
  const KEYCAP = String.fromCodePoint(0x20e3);
  const NBSP = String.fromCodePoint(0xa0);
  const DECORATED = [`  ${WIDE}tail rest`, `│${WIDE}tail rest`, `│ ${WIDE}tail rest`, `❯ ${WIDE}tail rest`, `⏺ ${WIDE}tail rest`, `${NBSP}${WIDE}tail rest`];
  const SELECTED = [
    `${String.fromCodePoint(0x2764)}${SEL}tail rest`, `${String.fromCodePoint(0x263a)}${SEL}tail rest`, `${String.fromCodePoint(0x270c)}${SEL}tail rest`,
    `1${SEL}${KEYCAP}tail rest`, `1${KEYCAP}tail rest`, `  ${String.fromCodePoint(0x2764)}${SEL}tail rest`,
  ];
  // The turn marker is a decoration, so the one reader strips it and leaves the selector, the keycap or the mark first.
  const TURN = String.fromCodePoint(0x23fa);
  const ACUTE = String.fromCodePoint(0x0301); // a combining mark, A in the data file, so one cell by the table
  const LEADING_SELECTOR = [
    `${TURN}${SEL}ject rest`, `  ${TURN}${SEL}ject rest`, `│${SEL}ject rest`, `${TURN}${KEYCAP}ject rest`, `  ${TURN}${KEYCAP}ject rest`,
  ];
  const LEADING_MARK = [`${TURN}${ACUTE}${WIDE}ject rest`, `  ${TURN}${ACUTE}${WIDE}ject rest`, `${TURN}${ACUTE}ject rest`, `│${ACUTE}ject rest`];
  // Review 4168's F1: the Unicode spaces off the decoration list. The ideographic space is two cells; the rest are one.
  const IDEO = String.fromCodePoint(0x3000);
  const EMSP = String.fromCodePoint(0x2003);
  const OFF_LIST_SPACES = [0x3000, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x202f, 0x205f, 0x1680]
    .map((cp) => String.fromCodePoint(cp));
  for (const cols of [20, 220]) {
    const W = { cols, rows: 8 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const on = (f: string): unknown[] => [reduceFrame(f, W, [], [], NONE), checkReducedFrame(f, W, [], NONE)];
    const short = `ab/${'x'.repeat(cols - 4)}`; // one cell short of the pane (a filler that is no hex run)
    it(`at ${cols} columns: a straddle whose next row begins with decoration before the wide character refuses on both hosts`, () => {
      for (const next of DECORATED) expect(on(at(short, next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    it(`at ${cols} columns: a straddle whose next row begins with a base character and the emoji selector or the keycap mark refuses on both hosts`, () => {
      for (const next of SELECTED) expect(on(at(short, next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    // Review 4161's F1, the coordinator's ruling on the class: when the decoration-stripped content begins with a code
    // point that cannot begin a character by itself, the first character counts two cells.
    it(`at ${cols} columns: a straddle whose next row is a decoration base, then the emoji selector or the keycap mark, refuses on both hosts (review 4161, F1)`, () => {
      for (const next of LEADING_SELECTOR) expect(on(at(short, next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    it(`at ${cols} columns: a straddle whose next row is a decoration base, then a combining mark, refuses on both hosts, before a wide character and, an accepted over-refusal, before a narrow one`, () => {
      for (const next of LEADING_MARK) expect(on(at(short, next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    const full = `ab/${'x'.repeat(cols - 3)}`; // the pane's whole width
    const kept = (f: string): unknown[] => [{ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } }, { ok: true }];
    it(`at ${cols} columns: a full row, then a next row that begins with a Unicode space off the decoration list, then the path's tail, refuses on both hosts (review 4168, F1)`, () => {
      for (const sp of OFF_LIST_SPACES) {
        for (const next of [`${sp}ject rest`, `  ${sp}ject rest`, `${TURN}${sp}ject rest`]) expect(on(at(full, next)), JSON.stringify(next)).toEqual(REFUSED);
      }
    });
    it(`at ${cols} columns: a row one cell short, then the ideographic space (the wide character that wrapped), then the tail, refuses on both hosts, bare and after the turn marker; a one-cell space there is no edge, and is kept`, () => {
      for (const next of [`${IDEO}ject rest`, `${TURN}${IDEO}ject rest`]) expect(on(at(short, next)), JSON.stringify(next)).toEqual(REFUSED);
      // The row did not reach the edge: a one-cell space does not wrap, so keeping it is the correct answer.
      for (const next of [`${EMSP}ject rest`, `${TURN}${EMSP}ject rest`]) expect(on(at(short, next)), JSON.stringify(next)).toEqual(kept(at(short, next)));
    });
    it(`at ${cols} columns: a token row, then the ideographic space or the em space, then a path, refuses on both hosts; an ASCII indent then a word that is not a path is kept`, () => {
      for (const t of Object.values(FRAMES_REPLACED).filter((t) => Array.from(t).length + 2 <= cols)) {
        for (const next of [`${IDEO}ject/rest`, `${EMSP}ject/rest`, `  ${IDEO}ject/rest`]) expect(on(at(`  ${t}`, next)), `${t} ${JSON.stringify(next)}`).toEqual(REFUSED);
        // Kept: the same text back and the server's ok (the account token is counted once as replaced, so counts are not pinned).
        const f = at(`  ${t}`, '  ject rest');
        expect(on(f), t).toMatchObject([{ kind: 'reduced', text: f }, { ok: true }]);
      }
      // A full row that holds no path, then such a space and a word: nothing to continue, so it is kept.
      const plainFull = 'x'.repeat(cols);
      for (const next of [`${IDEO}ject rest`, `${EMSP}ject rest`]) expect(on(at(plainFull, next)), JSON.stringify(next)).toEqual(kept(at(plainFull, next)));
    });
    it(`at ${cols} columns: decoration then a narrow character is still not a straddle, and is kept`, () => {
      // The last two have a mark LATER in the row, not first (review 4168: the mark test is anchored to the first code point).
      for (const next of ['  tail rest', '│ tail rest', '❯ tail rest', `${NBSP}tail rest`, `${TURN}tail rest`, `  ${TURN} tail rest`, `t${ACUTE}ail rest`, `${TURN}tail${ACUTE} rest`]) {
        expect(on(at(short, next)), JSON.stringify(next)).toEqual([{ kind: 'reduced', text: at(short, next), replaced: { cwd: 0, path: 0, model: 0, account: 0 } }, { ok: true }]);
      }
    });
  }
  it('a row whose last character is the decoration is not run to the edge, even at the full width (review 4133, A6)', () => {
    const bordered = `ab/${'c'.repeat(16)}│`; // 20 cells, its last a border character
    expect(both(boxed(bordered, 'tail rest'))).toEqual(KEPT(boxed(bordered, 'tail rest')));
  });
});

describe('a path\'s tail past the first run of the next row: the token-row arm and the full-row arm, told apart (review 4179, U8 and U7; the coordinator\'s ruling for wave 197)', () => {
  const WIDE = String.fromCodePoint(0x6f22);
  const BRAILLE = String.fromCodePoint(0x2800);
  const FILLER = String.fromCodePoint(0x3164);
  const IDEO = String.fromCodePoint(0x3000);
  const REFUSED = [{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }];
  // The reviewer's shapes: a directory name with a space wrapped (`Ja` then `ne Doe/...`), and a blank that is no
  // whitespace (U+2800, U+3164), a space, then a tail that holds the slash; bare and indented.
  const SLASH_LATER = ['ne Doe/project rest', `${BRAILLE} ject/rest`, `${FILLER} ject/rest`, '  ne Doe/pro rest'];
  const cellsOf = (s: string): number => Array.from(s).reduce((n, c) => n + frameCellWidth(c), 0);
  const padTo = (s: string, w: number): string => s + ' '.repeat(w - cellsOf(s));
  for (const cols of [20, 220]) {
    const W = { cols, rows: 8 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const on = (f: string, ours: readonly string[] = []): unknown[] => [reduceFrame(f, W, ours, [], NONE), checkReducedFrame(f, W, ours, NONE)];
    /** Kept: the same text back and the server's ok (the account token is counted once as replaced, so counts are not pinned). */
    const keeps = (f: string, ours: readonly string[] = []): void => { expect(on(f, ours), JSON.stringify(f)).toMatchObject([{ kind: 'reduced', text: f }, { ok: true }]); };
    const tokens = Object.values(FRAMES_REPLACED).filter((t) => cellsOf(t) + 2 <= cols);

    it(`at ${cols} columns, the token-row arm: a token row run to the edge (its pad reaches the last column), then a next row whose slash is past its first run, refuses on both hosts`, () => {
      for (const t of tokens) for (const next of SLASH_LATER) expect(on(at(padTo(`  ${t}`, cols), next)), `${t} ${JSON.stringify(next)}`).toEqual(REFUSED);
      // The box's own shape: a model row whose trailing spaces reach the edge is replaced, then refused by the same arm.
      for (const next of SLASH_LATER) expect(on(at(padTo('  Haiku 9', cols), next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    it(`at ${cols} columns, the token-row arm's straddle: a token row one cell short, then a wide character and a slash past the first run, refuses on both hosts`, () => {
      for (const t of tokens) expect(on(at(padTo(`  ${t}`, cols - 1), `${WIDE}ne Doe/x rest`)), t).toEqual(REFUSED);
    });
    it(`at ${cols} columns, the token-row arm's kept sides: a token row short of the edge, a token row closed by a border, a narrow character after a row one cell short, and no slash at all`, () => {
      for (const t of tokens) {
        for (const next of SLASH_LATER) keeps(at(padTo(`  ${t}`, cols - 2), next));
        if (cellsOf(t) + 3 <= cols) keeps(at(`${padTo(`│ ${t}`, cols - 1)}│`, 'ne Doe/project rest'));
        keeps(at(padTo(`  ${t}`, cols - 1), 'ne Doe/project rest'));
        keeps(at(padTo(`  ${t}`, cols), 'ne Doe project rest'));
      }
    });
    const full = `${'x'.repeat(cols - 3)} Ja`; // the pane's whole width, its last run holding no slash
    it(`at ${cols} columns, the full-row arm: a full row of words, then a next row whose slash is past its first run, refuses on both hosts`, () => {
      expect(cellsOf(full)).toBe(cols);
      for (const next of SLASH_LATER) expect(on(at(full, next)), JSON.stringify(next)).toEqual(REFUSED);
    });
    it(`at ${cols} columns, the full-row arm's straddle: a row one cell short, then a wide character and a slash past the first run, refuses on both hosts`, () => {
      expect(on(at(`${'x'.repeat(cols - 4)} Ja`, `${WIDE}ne Doe/x rest`))).toEqual(REFUSED);
    });
    it(`at ${cols} columns, the full-row arm's kept sides: a full row then a row with no slash anywhere, a full row then a row of ours, and a narrow character after a row one cell short`, () => {
      keeps(at(full, 'ne Doe project rest'));
      keeps(at(full, 'ne Doe/project rest'), ['ne Doe/project rest']);
      keeps(at(`${'x'.repeat(cols - 4)} Ja`, 'ne Doe/project rest'));
    });
    it(`at ${cols} columns: a full row with no slash, then the ideographic space, then a tail that holds the slash, refuses at the edge reader on both hosts (review 4179, U7)`, () => {
      for (const next of [`${IDEO}ject/rest`, `  ${IDEO}ject/rest`]) expect(on(at('x'.repeat(cols), next)), JSON.stringify(next)).toEqual(REFUSED);
    });
  }
});

describe('a variation selector or a combining mark inside a run is read through: each rule reads the text as drawn and less its marks (review 4086, F-D; the coordinator\'s item 5 for wave 197)', () => {
  const MARKS_IN = [0xfe0f, 0xfe00, 0x0301, 0x034f, 0xe0100].map((cp) => String.fromCodePoint(cp));
  for (const cols of [20, 220]) {
    const W = { cols, rows: 8 };
    /** A frame of one row filled to the pane's width with a word of filler, so a replaced row's token fits. */
    const one = (row: string): string => {
      const cells = Array.from(row).reduce((n, c) => n + frameCellWidth(c), 0);
      return raw(cells + 2 <= cols ? `${row} ${'y'.repeat(cols - cells - 1)}` : row, '─'.repeat(cols), STATUS);
    };
    const replacedBy = (f: string, privates: readonly string[], what: 'cwd' | 'path' | 'model' | 'account'): void => {
      const r = reduceFrame(f, W, [], privates, NONE);
      expect(r, JSON.stringify(f)).toMatchObject({ kind: 'reduced', replaced: { [what]: 1 } });
      if (r.kind === 'reduced') expect(checkReducedFrame(r.text, W, [], NONE), JSON.stringify(f)).toEqual({ ok: true });
    };
    it(`at ${cols} columns, the exact matchers: a private string, a short name, a model word and an account word with a mark inside are replaced on the box, the sent text passing the server's check, which refuses the unreduced model and account rows`, () => {
      for (const m of MARKS_IN) {
        replacedBy(one(`on ho${m}st-a now`), ['host-a'], 'cwd');
        replacedBy(one(`as b${m}o now`), ['bo'], 'cwd');
        replacedBy(one(`Hai${m}ku 5.5`), [], 'model');
        replacedBy(one(`Claude M${m}ax`), [], 'account');
        for (const row of [`Hai${m}ku 5.5`, `Claude M${m}ax`]) expect(checkReducedFrame(one(row), W, [], NONE), row).toEqual({ ok: false, refusal: 'private-shape' });
      }
    });
    it(`at ${cols} columns, the path rule: a path with a mark inside is replaced on the box, and the server refuses it unreduced`, () => {
      for (const m of MARKS_IN) {
        replacedBy(one(`/s${m}rv/x`), [], 'path');
        expect(checkReducedFrame(one(`/s${m}rv/x`), W, [], NONE)).toEqual({ ok: false, refusal: 'private-shape' });
      }
    });
    it(`at ${cols} columns, the private shapes, the credential shapes and the committed matcher: a mark inside refuses the frame whole on both hosts`, () => {
      for (const m of MARKS_IN) {
        const both = (f: string, scan: FramesScan = NONE): unknown[] => [reduceFrame(f, W, [], [], scan), checkReducedFrame(f, W, [], scan)];
        expect(both(one(`host 10.1${m}.2.3`))).toEqual([{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }]);
        if (cols >= 40) expect(both(one(`tok ${'a'.repeat(16)}${m}${'a'.repeat(16)}`))).toEqual([{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }]);
        expect(both(one(`sk-abcd${m}efgh`))).toEqual([{ kind: 'refused', refusal: 'masked' }, { ok: false, refusal: 'masked' }]);
        const canary = `${CANARY.slice(0, 6)}${m}${CANARY.slice(6)}`;
        expect(both(one(`see ${canary}`), COMMITTED)).toEqual([{ kind: 'refused', refusal: 'private-name' }, { ok: false, refusal: 'private-name' }]);
      }
    });
    it(`at ${cols} columns, the wrap rule: a private string wrapped across two rows with a mark inside refuses on the box`, () => {
      for (const m of MARKS_IN) {
        const f = raw('seen host-a.ex', `am${m}ple here`, '─'.repeat(cols), STATUS);
        expect(reduceFrame(f, W, [], ['host-a.example'], NONE), JSON.stringify(m)).toEqual({ kind: 'refused', refusal: 'private-shape' });
      }
    });
    it(`at ${cols} columns, a mark in the PRIVATE STRING and none in the text, and the other way, in one row and wrapped across two: replaced or refused on the box (review 4217, R6)`, () => {
      for (const m of MARKS_IN) {
        replacedBy(one('on host-a now'), [`ho${m}st-a`], 'cwd');
        replacedBy(one(`on ho${m}st-a now`), ['host-a'], 'cwd');
        for (const [rows, p] of [[['seen host-a.ex', 'ample here'], `host-a.ex${m}ample`], [['seen host-a.ex', `am${m}ple here`], 'host-a.example']] as const) {
          expect(reduceFrame(raw(...rows, '─'.repeat(cols), STATUS), W, [], [p], NONE), JSON.stringify([rows, p])).toEqual({ kind: 'refused', refusal: 'private-shape' });
        }
      }
    });
    it(`at ${cols} columns, a rule row's label: a model word, an account word or a path with a mark inside refuses the frame on both hosts (rule 7 never rewrites a label)`, () => {
      for (const m of MARKS_IN) {
        for (const label of [`Hai${m}ku 9`, `pl${m}an`, `/s${m}rv/x`]) {
          const f = raw(`${'─'.repeat(10)} ${label}`, 'plain row', '─'.repeat(cols), STATUS);
          expect([reduceFrame(f, W, [], [], NONE), checkReducedFrame(f, W, [], NONE)], label).toEqual([{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }]);
        }
      }
    });
  }
});

describe('a private string split across three rows or more is refused whole on the box (the coordinator\'s item 7 for wave 197)', () => {
  // A private string of the box that no rule of 4 to 6 reads (no slash, no model or account word). The server has none of
  // the box's strings, so this is the box's rule, as the two-row wrap rule is.
  const LONG = 'capture-host-a-long-name';
  const ACUTE = String.fromCodePoint(0x0301);
  const SPLITS = [
    ['on capture-host', '-a-lon', 'g-name here'],
    ['  on capture-host', '  -a-lon', '  g-name here'],
    ['│ on capture-host │', '│ -a-lon │', '│ g-name here │'],
    ['on capt', 'ure-host', '-a-lon', 'g-name here'],
    ['on capture-host', `-a${ACUTE}-lon`, 'g-name here'],
  ];
  for (const cols of [20, 220]) {
    const W = { cols, rows: 9 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    it(`at ${cols} columns: split across three rows, its middle row wholly inside it, bare, indented, inside a bordered box narrower than the pane, across four rows, and with a mark in the middle row, refuses on the box`, () => {
      for (const rows of SPLITS) expect(reduceFrame(at(...rows), W, [], [LONG], NONE), JSON.stringify(rows)).toEqual({ kind: 'refused', refusal: 'private-shape' });
    });
    it(`at ${cols} columns: the same rows with a string that does not cross them reduce unchanged, and the server clears them`, () => {
      for (const rows of SPLITS) {
        const f = at(...rows);
        expect(reduceFrame(f, W, [], ['other-host-b-name'], NONE), JSON.stringify(rows)).toEqual({ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
        expect(checkReducedFrame(f, W, [], NONE)).toEqual({ ok: true });
      }
    });
    it(`at ${cols} columns: an empty or border-only middle row stops the read, so a string is never joined across it, and the two rows side by side still refuse (review 4217, R3)`, () => {
      const box = Math.min(50, cols);
      const card = (...cs: string[]): string[] => cs.map((c) => `│ ${c.padEnd(box - 4)} │`);
      for (const rows of [['my pal', '', 'ice cream'], ['my pal', '   ', 'ice cream'], card('my pal', '', 'ice cream')]) {
        const f = at(...rows);
        expect(reduceFrame(f, W, [], ['alice'], NONE), JSON.stringify(rows)).toEqual({ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
      }
      for (const rows of [['my pal', 'ice cream'], card('my pal', 'ice cream')]) {
        expect(reduceFrame(at(...rows), W, [], ['alice'], NONE), JSON.stringify(rows)).toEqual({ kind: 'refused', refusal: 'private-shape' });
      }
    });
  }
});

describe('a box string with a space, wrapped AT that space, is refused whole on the box: the wrap rule reads the rows with their whitespace squashed too (review 4217, R1; the coordinator\'s fix round 1 for wave 197)', () => {
  // A wrap at a space takes the space out: a terminal breaks a row at the space, and a read may trim the blank it leaves.
  // The server holds none of the box's strings, so this is the box's rule, as the two-row wrap rule is; the server still
  // refuses the path form by its shape (rule 4 would replace its first row).
  const REFUSED = { kind: 'refused', refusal: 'private-shape' };
  const KEPT = (f: string): unknown => ({ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
  const NAME = 'Jane Doe Smith';
  for (const cols of [20, 220]) {
    const W = { cols, rows: 9 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const box = Math.min(50, cols);
    const card = (...cs: string[]): string[] => cs.map((c) => `│ ${c.padEnd(box - 4)} │`);
    // At 20 columns no box holds a row wide enough for its replacement token, so the path frame is bare rows only there
    // (a narrower row would be refused as too narrow on main too, which proves nothing).
    const [head, tail] = cols >= 50 ? ['working in /home/Jane', 'Doe Smith/project and more'] : ['seeing a /home/Jane', 'Doe Smith/pro x'];
    const PATHS = cols >= 50 ? ['/home/Jane Doe Smith/project', '/home/Jane Doe Smith'] : ['/home/Jane Doe Smith/pro', '/home/Jane Doe Smith'];
    const PATH_ROWS = cols >= 50 ? [card(head, tail), [head, tail]] : [[head, tail]];
    // The name broken at each of its two spaces, then the first break with the row run to the last column: its blank
    // last cell trimmed (one cell short) and kept (the row full, ending in the space).
    const edge = `${'x'.repeat(cols - 6)} Jane`;
    const NAME_ROWS = [
      ['hello Jane', 'Doe Smith here'], ['hello Jane Doe', 'Smith here'],
      card('hello Jane', 'Doe Smith here'), card('hello Jane Doe', 'Smith here'),
      [edge, 'Doe Smith here'], [`${edge} `, 'Doe Smith here'],
    ];
    it(`at ${cols} columns: the reviewer's path frame (a box narrower than the pane, and bare rows) refuses on the box, and the server refuses it unreduced by its shape`, () => {
      for (const rows of PATH_ROWS) {
        expect(reduceFrame(at(...rows), W, [], PATHS, NONE), JSON.stringify(rows)).toEqual(REFUSED);
        expect(checkReducedFrame(at(...rows), W, [], NONE), JSON.stringify(rows)).toEqual({ ok: false, refusal: 'private-shape' });
      }
    });
    it(`at ${cols} columns: a three-word name broken at each space, bare and in a box, and at the last column trimmed and untrimmed, refuses on the box`, () => {
      expect([Array.from(edge).length, Array.from(`${edge} `).length]).toEqual([cols - 1, cols]);
      for (const rows of NAME_ROWS) expect(reduceFrame(at(...rows), W, [], [NAME], NONE), JSON.stringify(rows)).toEqual(REFUSED);
    });
    it(`at ${cols} columns, the kept sides: the same rows with a string not in the box list reduce unchanged and the server clears them; the path rows have only their path replaced; a short name inside a longer word across the break is kept`, () => {
      for (const rows of NAME_ROWS) {
        const f = at(...rows);
        expect(reduceFrame(f, W, [], ['Jane Roe Smith'], NONE), JSON.stringify(rows)).toEqual(KEPT(f));
        expect(checkReducedFrame(f, W, [], NONE), JSON.stringify(rows)).toEqual({ ok: true });
      }
      for (const rows of PATH_ROWS) {
        expect(reduceFrame(at(...rows), W, [], ['/home/Ann Lee/x'], NONE), JSON.stringify(rows)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, path: 1 } });
      }
      // `bo` inside `robot`: the whole-word rule holds for a name of three characters or fewer, so the squashed reading,
      // which would read `therob` then `otruns`, does not read it.
      for (const rows of [['the rob', 'ot runs here'], card('the rob', 'ot runs here')]) {
        const f = at(...rows);
        expect(reduceFrame(f, W, [], ['bo'], NONE), JSON.stringify(rows)).toEqual(KEPT(f));
      }
      // And a short name whose letters a space splits across the break: squashed, `(n a` then `s) here` would read `nas`
      // as a whole word; it is not read so, as no reading of three characters or fewer is.
      for (const rows of [['(n a', 's) here'], card('(n a', 's) here')]) {
        const f = at(...rows);
        expect(reduceFrame(f, W, [], ['nas'], NONE), JSON.stringify(rows)).toEqual(KEPT(f));
      }
    });
  }
});

describe('a shape wrapped across rows is read joined: the wrapped-shape reading (review 4217, R2; the coordinator\'s item 1 and ruling for wave 203)', () => {
  // The shapes rules 5, 6 and 9 read one row at a time: a committed name, a private shape, a model word, an account word
  // and a credential. A row continues into the next by the edge arm (the row runs to the edge) or the card arm (a card row
  // whose content reaches its closing border); a chain of such rows is read joined, its decoration at the breaks stripped,
  // with nothing and with one space at each break. It runs on both hosts: it reads the reduced rows.
  const PRIVATE_SHAPE = { kind: 'refused', refusal: 'private-shape' };
  const MASKED = { kind: 'refused', refusal: 'masked' };
  const KEPT = (f: string): unknown => ({ kind: 'reduced', text: f, replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
  for (const cols of [20, 220]) {
    const W = { cols, rows: 10 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    /** A row that runs to the edge, ending in `head`. */
    const edge = (head: string): string => `${'x'.repeat(cols - Array.from(head).length - 1)} ${head}`;
    /** Rows drawn in a card whose content width is `inner`. */
    const card = (inner: number, ...cs: string[]): string[] => cs.map((c) => `│ ${c.padEnd(inner)} │`);
    const both = (f: string, scan: FramesScan, want: unknown): void => {
      expect(reduceFrame(f, W, [], [], scan), f).toEqual(want);
      const r = want as { refusal: string };
      expect(checkReducedFrame(f, W, [], scan), f).toEqual({ ok: false, refusal: r.refusal });
    };
    it(`at ${cols} columns, the edge arm, each check: a committed name, an address, a model word, an account word and a key, each split at the edge, refuse on both hosts`, () => {
      both(at(edge(CANARY.slice(0, 6)), `${CANARY.slice(6)} rest`), COMMITTED, { kind: 'refused', refusal: 'private-name' });
      both(at(edge('host 10.20.'), '30.40 rest'), NONE, PRIVATE_SHAPE);
      both(at(edge('Son'), 'net 4 here'), NONE, PRIVATE_SHAPE);
      both(at(edge('see acc'), 'ount page'), NONE, PRIVATE_SHAPE);
      both(at(edge('key sk-ant-ap'), 'i03-abcdefgh rest'), NONE, MASKED);
    });
    it(`at ${cols} columns, the card arm: a key and a model word wrapped inside a card, flush and indented, refuse on both hosts`, () => {
      both(at(...card(13, 'key sk-ant-ap', 'i03-abcdefgh')), NONE, MASKED);
      both(at(...card(13, 'the model Son', 'net 4 here')), NONE, PRIVATE_SHAPE);
      both(at(...card(13, 'key sk-ant-ap', 'i03-abcdefgh').map((r) => `  ${r}`)), NONE, MASKED);
    });
    it(`at ${cols} columns, a chain of three rows: a token whose every two rows hold no shape refuses on both hosts`, () => {
      const filler = 'ghijklmnopqrstuvwxyz'.repeat(12).slice(0, cols - 1);
      both(at(`${'x'.repeat(cols - 2)}ey`, `J${filler}`, '.eyJabc.x rest'), NONE, MASKED);
    });
    it(`at ${cols} columns, the stripped reading: a key whose next row is indented refuses on both hosts`, () => {
      both(at(edge('key sk-ant-ap'), '  i03-abcdefgh rest'), NONE, MASKED);
    });
    it(`at ${cols} columns, the space at the break: an account word of two or three words, its row full at the break, refuses on both hosts`, () => {
      both(at(edge('on Claude'), 'Max tier now'), NONE, PRIVATE_SHAPE);
      both(at(edge('see api usage'), 'billing page'), NONE, PRIVATE_SHAPE);
    });
    it(`at ${cols} columns, the marks-removed reading: a model word with a mark inside, split at the edge, refuses on both hosts`, () => {
      both(at(edge('Son'), `n${String.fromCodePoint(0x0301)}et 4 here`), NONE, PRIVATE_SHAPE);
    });
    it(`at ${cols} columns, the kept sides: a full row whose join makes no shape, a model word wholly in a full row, a row of ours after a full row, a short row, a card row short of its border`, () => {
      for (const f of [at(edge('hello there'), 'world here'), at(...card(14, 'on Claude', 'Max tier now')), at('on Claude', 'Max tier now')]) {
        expect(reduceFrame(f, W, [], [], NONE), f).toEqual(KEPT(f));
        expect(checkReducedFrame(f, W, [], NONE), f).toEqual({ ok: true });
      }
      // The card arm needs a card on both rows: a row that only ends in a border, and a card row followed by a row with no
      // border, are not chained.
      for (const f of [at('the Son │', '│ net 4 │'), at('│ the Son │', 'net 4 here')]) {
        expect(reduceFrame(f, W, [], [], NONE), f).toEqual(KEPT(f));
      }
      // A word wholly inside one row keeps its own rule: the row is replaced, the frame not refused.
      expect(reduceFrame(at(edge('opus'), 'next row here'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      // A row of ours is kept byte for byte after a full row: the shape our own text holds is no wrap.
      const ours = ['our plan is here'];
      const f = at(edge('hello'), 'our plan is here');
      expect(reduceFrame(f, W, ours, [], NONE)).toEqual(KEPT(f));
    });
    it(`at ${cols} columns, a card of several columns is not chained by the card arm: the cell under a cell is no continuation of the row, so no word is made across its columns; and the stated limits, pinned: a key wrapped inside one of its cells, or inside a card drawn with a border off the decoration list, is kept`, () => {
      for (const f of [
        at('│ x │ the Son │', '│ net 4 │ y     │'),
        at('│ a │ sk-ant-ap │', '│ b │ i03-abcdefgh │'),
        at('┃ key sk-ant-ap ┃', '┃ i03-abcdefgh  ┃'),
      ]) expect(reduceFrame(f, W, [], [], NONE), f).toEqual(KEPT(f));
    });
    it(`at ${cols} columns, each half of the several-columns guard alone: a border inside the first row only, or inside the next row only, is no card-arm chain (review 4358, F4); and the card end is one ASCII space, so a no-break space before the border is no chain either (a stated limit)`, () => {
      for (const f of [
        at('│ a │ sk-ant-ap │', '│ i03-abcdefgh  │'),
        at('│ key sk-ant-ap │', '│ i03-abcdefgh │ y│'),
        at(`│ key sk-ant-ap${String.fromCodePoint(0xA0)}│`, '│ i03-abcdefgh  │'),
      ]) expect(reduceFrame(f, W, [], [], NONE), f).toEqual(KEPT(f));
    });
    it(`at ${cols} columns, a row that hits a check alone excuses only the breaks beside it, never the chain's other breaks (review 4358, F1; the coordinator's ruling: per hit and per break)`, () => {
      const full = (head: string): string => `${head}${'x'.repeat(cols - head.length)}`;
      // The reviewer's frame: the third row becomes the account token, which the account check hits alone, and the account
      // word across the first break is refused, on the box and by the server's check of the text the box would store.
      both(at(edge('on Claude'), full('Max tier '), 'my plan here'), NONE, PRIVATE_SHAPE);
      expect(checkReducedFrame(at(edge('on Claude'), full('Max tier '), '‹account›'), W, [], NONE)).toEqual({ ok: false, refusal: 'private-shape' });
      // A row of ours in the middle of a chain that hits the account check alone, the account word across another break.
      const ours = [full('our plan ')];
      const f = at(edge('hello'), full('our plan '), edge('on Claude'), 'Max tier now');
      expect(reduceFrame(f, W, ours, [], NONE)).toEqual(PRIVATE_SHAPE);
      expect(checkReducedFrame(f, W, ours, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
      // A chain whose only hit is a row's own is kept, that row's own rule acting on it: a row of ours, and a model word
      // wholly inside the middle row of three.
      expect(reduceFrame(at(edge('hello'), full('our plan '), 'next row'), W, ours, [], NONE)).toEqual(KEPT(at(edge('hello'), full('our plan '), 'next row')));
      expect(reduceFrame(at(edge('hello there'), full('opus '), 'world here'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
    });
    it(`at ${cols} columns, a row that hits a check alone SPLITS its chain: the rows either side of it are never joined to each other, though joined they would hit (review 4372, A5)`, () => {
      const full = (head: string): string => `${head}${'x'.repeat(cols - head.length)}`;
      // `on Claude` ends the first row and `Max tier now` starts the third: joined they are an account word, but the row of
      // ours between them holds `plan` and hits the account check alone, so the chain is read in two windows of one row
      // each, and neither is read. Kept on both hosts; joining the neighbours across the dropped row would refuse it.
      const ours = [full('our plan ')];
      const f = at(edge('on Claude'), full('our plan '), 'Max tier now');
      expect(reduceFrame(f, W, ours, [], NONE)).toEqual(KEPT(f));
      expect(checkReducedFrame(f, W, ours, NONE)).toEqual({ ok: true });
    });
    it(`at ${cols} columns, the chain's other bounds (review 4358, F4): a chain of three rows ending at the frame's last row, under the status row; the committed matcher's marks-removed reading across a break; and the chains read from the reduced rows, so a row a token replaced continues no chain`, () => {
      const filler = 'ghijklmnopqrstuvwxyz'.repeat(12).slice(0, cols - 1);
      // The frame ends at the chain's third row, with no row break after it, so that row is the last the reducer reads.
      both(['plain row', '─'.repeat(cols), STATUS, `${'x'.repeat(cols - 2)}ey`, `J${filler}`, '.eyJabc.x rest'].join('\n'), NONE, MASKED);
      both(at(edge(CANARY.slice(0, 6)), `${CANARY.slice(6, 7)}${String.fromCodePoint(0x0301)}${CANARY.slice(7)} rest`), COMMITTED, { kind: 'refused', refusal: 'private-name' });
      // Both rows are replaced (rule 3 the first, which holds a box string, rule 5 the second, which holds a model word), so
      // neither runs on to the other as a token, and nothing of the key across their break is stored: the frame is kept.
      // Read from the rows as drawn, the key is joined and the frame refused. (Wave 211: this case's frame was the first
      // row alone replaced, the second stored; that frame IS the replaced row's straddle, now refused, its own case below.)
      expect(reduceFrame(at(edge('Ann Lee sk-ant-ap'), 'i03-abcdefgh opus'), W, [], ['Ann Lee'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1, model: 1 } });
    });
  }
});

describe('the replaced row\'s straddle: a shape across the break beside a token is read on the rows as drawn, by position (review 4372; the coordinator\'s ruling for wave 211)', () => {
  // A row rules 3 to 7 replace is stored as a token, which continues no chain, so a shape whose one half ended or started
  // that row at a break left its other half stored. Each break with a token on exactly one side, where the rows as drawn
  // continue, is read on the rows as drawn, and a check's match that crosses it refuses the frame. (Fix round 1 reads the
  // whole chain as drawn, every break of it: the next block.)
  const MASKED = { kind: 'refused', refusal: 'masked' };
  const SHAPE = { kind: 'refused', refusal: 'private-shape' };
  for (const cols of [20, 220]) {
    const W = { cols, rows: 6 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const edge = (head: string): string => `${'x'.repeat(cols - Array.from(head).length - 1)} ${head}`;
    const card = (inner: number, ...cs: string[]): string[] => cs.map((c) => `│ ${c.padEnd(inner)} │`);
    it(`at ${cols} columns, UP, the review's three shapes: a row holding the box string drawn with two spaces or with one, or a model word, at the edge in a key's head, then the key's tail, refuses on the box`, () => {
      for (const [head, privates] of [['Ann  Lee sk-ant-ap', ['Ann Lee']], ['Ann Lee sk-ant-ap', ['Ann Lee']], ['Sonnet 4 sk-ant-ap', []]] as const) {
        expect(reduceFrame(at(edge(head), 'i03-abcdefgh rest'), W, [], privates, NONE), head).toEqual(MASKED);
      }
      // The same in a card, its row's content run to its border (the card arm).
      expect(reduceFrame(at(...card(16, 'opus 4 sk-ant-ap', 'i03-abcdefgh')), W, [], [], NONE)).toEqual(MASKED);
      // A rule row rule 7 replaces, holding a short box string, at the edge in a key's head.
      expect(reduceFrame(at(`${'─'.repeat(cols - 10)}Jo sk-ant-`, 'api03-abcdefgh rest'), W, [], ['Jo'], NONE)).toEqual(MASKED);
      // The review's own frame, where it fits: the head a key by itself, the tail twelve characters.
      if (cols >= 40) expect(reduceFrame(at(edge('Ann  Lee sk-ant-api03-abcd'), 'efghijklmnop rest of it'), W, [], ['Ann Lee'], NONE)).toEqual(MASKED);
    });
    it(`at ${cols} columns, DOWN: a stored row at the edge in a key's head, then a replaced row starting with the key's tail, refuses on the box`, () => {
      expect(reduceFrame(at(edge('key sk-ant-ap'), 'i03-abcdefgh Ann Lee'), W, [], ['Ann Lee'], NONE)).toEqual(MASKED);
      expect(reduceFrame(at(edge('key sk-ant-ap'), 'i03-abcdefgh opus 4'), W, [], [], NONE)).toEqual(MASKED);
    });
    it(`at ${cols} columns, each check across a replaced row's break: an address, a model name, an account word and a committed name, each with its own word`, () => {
      expect(reduceFrame(at(edge('opus 4 10.20.'), '30.40 rest'), W, [], [], NONE)).toEqual(SHAPE);
      expect(reduceFrame(at(edge('opus 4 claude-op'), 'us-4-5 rest'), W, [], [], NONE)).toEqual(SHAPE);
      expect(reduceFrame(at(edge('opus 4 acc'), 'ount page'), W, [], [], NONE)).toEqual(SHAPE);
      expect(reduceFrame(at(edge(`opus 4 ${CANARY.slice(0, 6)}`), `${CANARY.slice(6)} rest`), W, [], [], COMMITTED)).toEqual({ kind: 'refused', refusal: 'private-name' });
      // The account word of two words, at the space the break reads.
      expect(reduceFrame(at(edge('opus 4 Claude'), 'Max tier now'), W, [], [], NONE)).toEqual(SHAPE);
      // A key whose tail opens with a mark: as drawn the mark stops every key shape at the break, less its marks the key
      // crosses it (the marks-removed reading).
      expect(reduceFrame(at(edge('opus 4 sk-ant-ap'), `${String.fromCodePoint(0x0301)}i03-abcdefgh rest`), W, [], [], NONE)).toEqual(MASKED);
    });
    it(`at ${cols} columns, the kept sides: no shape across the break, a whole word ending the replaced row, both rows replaced, a replaced row short of the edge`, () => {
      // No crossing: the replaced row's head and the next row join into no shape; and a model word wholly in the replaced
      // row ends exactly at the break, its match taking no character of the next row.
      expect(reduceFrame(at(edge('Sonnet 4 hello'), 'world here'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      expect(reduceFrame(at(edge('see a opus'), '(and more)'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      // Both rows replaced: nothing of the key is stored, and that break is not read.
      expect(reduceFrame(at(edge('Ann Lee sk-ant-ap'), 'i03-abcdefgh opus'), W, [], ['Ann Lee'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1, model: 1 } });
      // A replaced row short of the edge continues nothing, as a short row continues no chain.
      expect(reduceFrame(at('Sonnet 4 sk-ant-ap', 'i03-abcdefgh rest'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      // A match that starts AT the break lies wholly in the next row, which its own rules read: a row of ours there that
      // opens with a shape (the mail notice's `~/` path) is kept, never read as crossing.
      const ours = ['see ~/x/y here'];
      expect(reduceFrame(at(edge('Sonnet 4 hello'), '~/x/y here'), W, ours, [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
    });
    if (cols >= 40) {
      it(`at ${cols} columns, a shape that reads behind its start: a credential field's name ending the replaced row at the edge, its value starting the next row, refuses; the closing quote starting it is kept`, () => {
        expect(reduceFrame(at(edge('opus 4 "access_token": "'), 'abcdefgh rest'), W, [], [], NONE)).toEqual(MASKED);
        expect(reduceFrame(at(edge('opus 4 "access_token": "abcd'), '" rest of it'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      });
    }
  }
});

describe('the replaced row\'s straddle reads the chain as drawn: a shape over three rows, a field name before the break, a path in a card, and the committed matcher with no window excuse (review 4430; the coordinator\'s ruling for wave 211\'s fix round 1)', () => {
  // Every wrap chain of the rows as drawn that holds a replaced row and a stored row is read joined, and a match that takes
  // characters from both kinds refuses. Each refusing case below was kept by round 1 of this wave, which read one break
  // beside a token, except the F3 canary case, which round 1 refused already and is here as a pin; each kept side is kept
  // by both.
  const MASKED = { kind: 'refused', refusal: 'masked' };
  const SHAPE = { kind: 'refused', refusal: 'private-shape' };
  const NAME = { kind: 'refused', refusal: 'private-name' };
  // A stand-in for the committed matcher that hits a box string (as a box string usually is a committed name) and a second
  // invented name.
  const STAND: FramesScan = (t) => t.includes('Ann Lee') || t.includes('quill-harbour');
  for (const cols of [20, 220]) {
    const W = { cols, rows: 6 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    const edge = (head: string): string => `${'x'.repeat(cols - Array.from(head).length - 1)} ${head}`;
    const inner = Math.min(cols, 60) - 4;
    it(`at ${cols} columns, a shape over three rows whose first row is replaced: a JWT through a full row, and a hex id (F5)`, () => {
      const mid = 'hbGciOiJIUzI1NiJ9abc'.padEnd(cols, 'q');
      expect(reduceFrame(at(edge('opus 4 eyJ'), mid, '.eyJzdWIiOiIxIn0.sig'), W, [], [], NONE)).toEqual(MASKED);
      expect(reduceFrame(at(edge('Ann Lee eyJ'), mid, '.eyJzdWIiOiIxIn0.sig'), W, [], ['Ann Lee'], NONE)).toEqual(MASKED);
      // Thirty-nine hex characters, nine in the replaced row, twenty in the full middle row, ten in the last: no row alone,
      // and no two rows beside one break, hold thirty-two.
      if (cols === 20) expect(reduceFrame(at(edge('opus 4 012345678'), '9abcdef0123456789abc', 'def0123456 rest'), W, [], [], NONE)).toEqual(SHAPE);
    });
    it(`at ${cols} columns, a shape whose head is a stored row and whose rest runs through two replaced rows (F8)`, () => {
      const mid = `@mail-opus-relay-${'h'.repeat(cols)}`.slice(0, cols);
      expect(reduceFrame(at(edge('ann.lee'), mid, 't.io opus 4 rest'), W, [], [], NONE)).toEqual(SHAPE);
    });
    it(`at ${cols} columns, a credential field's name ending one row and its value starting the next, a character or more past the break, beside a replaced row (F4)`, () => {
      expect(reduceFrame(at(edge('opus 4 "access_tok'), 'en": "Zq9opaq" rest'), W, [], [], NONE)).toEqual(MASKED);
      if (cols >= 40) {
        expect(reduceFrame(at(edge('my plan 1, "access_token":'), '"Zq9.opaque-Value_77xyzw" rest'), W, [], [], NONE)).toEqual(MASKED);
        expect(reduceFrame(at(edge('opus 4 "id_token":'), ' "Zq9.opaque-Value_77xyzw" rest'), W, [], [], NONE)).toEqual(MASKED);
      }
      // Kept: the field's value closed in the replaced row, the next row opening with its closing quote.
      if (cols >= 40) expect(reduceFrame(at(edge('opus 4 "access_token": "abcd'), '" rest of it'), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
    });
    it(`at ${cols} columns, a path's head ending a card row at its border, its tail starting the next card row, beside a model row (F6)`, () => {
      const cardRow = (c: string, full: boolean): string => `│ ${full ? c.padStart(inner) : c.padEnd(inner)} │`;
      expect(reduceFrame(at(cardRow('opus 4 /home/', true), cardRow('annlee rest', false)), W, [], [], NONE)).toEqual(SHAPE);
      expect(reduceFrame(at(cardRow('opus 4 /home/ann', true), cardRow('lee rest', false)), W, [], [], NONE)).toEqual(SHAPE);
      // Kept: the card row short of its border continues nothing.
      expect(reduceFrame(at(cardRow('opus 4 /home/', false), cardRow('annlee rest', false)), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
      // Kept, a stated limit (the coordinator's ruling: F6's form (b)): a card's path over two STORED rows, neither row a
      // path alone, is read by rule 9 and the chains as on `main`; the edge's blanket rule refuses the same rows bare.
      expect(reduceFrame(at(cardRow('see ann/', true), cardRow('lee/x rest', false)), W, [], [], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
      expect(reduceFrame(at(edge('see ann/'), 'lee/x rest'), W, [], [], NONE)).toEqual(SHAPE);
    });
    it(`at ${cols} columns, the committed matcher reads the chain with no window excuse: a replaced row that hits it alone no longer excuses a name across its break, UP and DOWN (F7, F9)`, () => {
      expect(reduceFrame(at(edge('Ann Lee quill'), '-harbour rest'), W, [], ['Ann Lee'], STAND)).toEqual(NAME);
      expect(reduceFrame(at(edge('key quill'), '-harbour Ann Lee now'), W, [], ['Ann Lee'], STAND)).toEqual(NAME);
      // A replaced row at the edge that the matcher hits alone, over a stored row: refused, nothing excused.
      expect(reduceFrame(at(edge('Ann Lee here'), 'next row'), W, [], ['Ann Lee'], STAND)).toEqual(NAME);
      // Kept: the same row short of the edge (nineteen cells, the token's width) continues nothing, and is replaced.
      expect(reduceFrame(at('Ann Lee is here now', 'next row'), W, [], ['Ann Lee'], STAND)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      // Kept: a chain whose every row is replaced stores nothing, even where the matcher hits it.
      expect(reduceFrame(at(edge('Ann Lee here'), 'opus 4 is here now'), W, [], ['Ann Lee'], STAND)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1, model: 1 } });
    });
    if (cols === 20) it('at 20 columns, the committed matcher reads the whole chain, not each break: a name whose head ends a replaced row, through a full stored row, to its tail in a third row (review 4448, M1)', () => {
      // A stand-in that hits the whole invented name only: no two rows beside one break hold it, so a matcher read over
      // each adjacent pair keeps the frame with the middle row and the tail stored.
      const WHOLE: FramesScan = (t) => t.includes('quill-harbour-north-wind');
      expect(reduceFrame(at(edge('opus 4 qu'), 'ill-harbour-north-wi', 'nd rest'), W, [], [], WHOLE)).toEqual(NAME);
    });
    it(`at ${cols} columns, a match across the break of two replaced rows, in a chain that runs on into a stored row, is kept: it takes no character of a stored row`, () => {
      const full = (s: string): string => s + ' ' + 'x'.repeat(cols - Array.from(s).length - 1);
      expect(reduceFrame(at(edge('Ann Lee sk-ant-ap'), full('i03-abcdefgh opus'), 'rest here'), W, [], ['Ann Lee'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1, model: 1 } });
    });
    it(`at ${cols} columns, the committed matcher reads the chain less its marks: a mark inside the canary's tail across the break (F3)`, () => {
      const tail = `${CANARY.slice(6, 7)}${String.fromCodePoint(0x0301)}${CANARY.slice(7)} rest`;
      expect(reduceFrame(at(edge(`opus 4 ${CANARY.slice(0, 6)}`), tail), W, [], [], COMMITTED)).toEqual(NAME);
    });
  }
});

describe('the edits that stayed green (review 4217, M3, M4 and M6; review 4225, A4: O3, O4 and O5; the coordinator\'s item 2 for wave 203)', () => {
  const REFUSED = { kind: 'refused', refusal: 'private-shape' };
  for (const cols of [20, 220]) {
    const W = { cols, rows: 9 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    it(`at ${cols} columns: a box string that a replacement token's own text holds refuses the frame, because rule 9 reads the reduced rows for the box strings (M3)`, () => {
      // `model` is in the token a model row becomes, and `working` in the one a path row becomes: the stored text would hold
      // the box string, so the frame is refused, never kept.
      expect(reduceFrame(at('running opus here'), W, [], ['model'], NONE)).toEqual(REFUSED);
      expect(reduceFrame(at('see /a/b/c and more'), W, [], ['working'], NONE)).toEqual(REFUSED);
      // The same rows with a box string no token holds are reduced, the row replaced.
      expect(reduceFrame(at('running opus here'), W, [], ['/secret/x'], NONE)).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
    });
    it(`at ${cols} columns: a key whose field name carries a colour change and whose value is a mark alone is seen only by the masker's reading with the SGR removed (M4)`, () => {
      // As drawn, the colour change splits the field name; less its marks, the value is empty: only the middle reading hits.
      const f = at(`"acc${ESC}[1mess${ESC}[0m_token": "${String.fromCodePoint(0x0301)}"`);
      expect(reduceFrame(f, W, [], [], NONE)).toEqual({ kind: 'refused', refusal: 'masked' });
      expect(checkReducedFrame(f, W, [], NONE)).toEqual({ ok: false, refusal: 'masked' });
      // With a value of letters it is seen by the other readings too, and refused alike.
      expect(reduceFrame(at(`"acc${ESC}[1mess${ESC}[0m_token": "ab"`), W, [], [], NONE)).toEqual({ kind: 'refused', refusal: 'masked' });
    });
    it(`at ${cols} columns: a box string wholly inside one row, ending at its end or starting the next row, has its row replaced, never the frame refused: the straddle's bounds are strict (M6, O5)`, () => {
      // Ending exactly where the row ends (M6: the end bound loosened), and starting exactly where the next row starts (O5:
      // the start bound loosened): neither is a wrap, so rule 3 replaces the one row that holds it. Each such row is as wide
      // as the token it becomes.
      expect(reduceFrame(at('hello there Ann Lee', 'next row'), W, [], ['Ann Lee'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      expect(reduceFrame(at('next row', 'Ann Lee is here now'), W, [], ['Ann Lee'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      // One character of it across the break is a wrap, and refused.
      expect(reduceFrame(at('hello there Ann Le', 'e next row'), W, [], ['Ann Lee'], NONE)).toEqual(REFUSED);
    });
    it(`at ${cols} columns: a box string broken at its space, with a no-break or ideographic space elsewhere in it, refuses on the box: the squashed reading squashes every white space, not only spaces and tabs (O4)`, () => {
      expect(reduceFrame(at('hello Jane Doe', 'Smith here'), W, [], ['Jane Doe Smith'], NONE)).toEqual(REFUSED);
      expect(reduceFrame(at('hello Jane', '　Doe Smith here'), W, [], ['Jane Doe Smith'], NONE)).toEqual(REFUSED);
    });
    it(`at ${cols} columns: a blank row after a row is read before the read stops there, so a box string ending in a space is refused when the blank row's own space completes it (O3)`, () => {
      // The stop comes AFTER the straddle check: the blank row is read as drawn (its spaces) once, then the read ends.
      expect(reduceFrame(at('hi Ann', '   '), W, [], ['Ann '], NONE)).toEqual(REFUSED);
      // The stop still holds: the string is never joined through the blank row to the row after it (R3).
      expect(reduceFrame(at('hi An', '   ', 'n here'), W, [], ['Ann'], NONE)).toMatchObject({ kind: 'reduced' });
    });
  }
});

describe('a box string whose whitespace is drawn differently inside one row is the string: the spaced reading (review 4225, A7; the coordinator\'s item 4 for wave 203)', () => {
  // Two spaces, a no-break space or an ideographic space where the string has one space, inside ONE row: rule 3 replaces
  // the row, as the squashed reading already refuses the same pair across two rows. Tabs never reach a rule: the shape
  // gate refuses a frame holding one.
  for (const cols of [20, 220]) {
    const W = { cols, rows: 8 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(cols), STATUS);
    it(`at ${cols} columns: each other drawing of the space is replaced on the box, the text sent passing the server's check; the same row with a string not in the list, or a different word, is kept`, () => {
      // Each row is at least as wide as the token it becomes, and fits 20 columns.
      for (const sp of ['  ', ' ', '　', '  ']) {
        const f = at(`Ann${sp}Lee is here now`);
        const r = reduceFrame(f, W, [], ['Ann Lee'], NONE);
        expect(r, JSON.stringify(sp)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
        if (r.kind === 'reduced') expect(checkReducedFrame(r.text, W, [], NONE)).toEqual({ ok: true });
        // The string itself drawn with the odd space, and the row with one space, are read alike.
        expect(reduceFrame(at('Ann Lee is here now'), W, [], [`Ann${sp}Lee`], NONE), JSON.stringify(sp)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
        expect(reduceFrame(f, W, [], ['Ann Roe'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0 } });
      }
      // It joins no words: the whole-word rule of a short name holds on the spaced reading.
      expect(reduceFrame(at('J  Dx was here now o'), W, [], ['J D'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0 } });
      expect(reduceFrame(at('J  D was here now ok'), W, [], ['J D'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      // And it never joins two rows: rule 9 reads the rows with their row breaks, so a string's halves on two rows that
      // no wrap joined (a short row, then the next) are left to the wrap rule, which keeps a short name there.
      expect(reduceFrame(at('a row ends in J', 'D starts the next'), W, [], ['J D'], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0 } });
    });
    it(`at ${cols} columns: a mark standing alone between two blanks does not hide the string: the marks-removed reading is spaced too (review 4358, F3)`, () => {
      for (const m of [0x0301, 0xFE0F]) {
        // Nineteen cells and the mark: the frame's measure counts a mark standing alone after a blank as one cell, so the
        // row is twenty cells, the pane's width (one more would refuse it as not-a-frame).
        const f = at(`Ann ${String.fromCodePoint(m)} Lee was here x`);
        const r = reduceFrame(f, W, [], ['Ann Lee'], NONE);
        expect(r, m.toString(16)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
        if (r.kind === 'reduced') expect(checkReducedFrame(r.text, W, [], NONE)).toEqual({ ok: true });
        // And the string itself drawn with the lone mark between blanks reads as the row with one space.
        expect(reduceFrame(at('Ann Lee is here now'), W, [], [`Ann ${String.fromCodePoint(m)} Lee`], NONE), m.toString(16)).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      }
    });
    it(`at ${cols} columns: a string with a mark between blanks is read in both orders, marks removed after and before the spacing, so a text round 1 read as holding it is still read so, and refused, never replaced (review 4372, A7; review 4430, F1)`, () => {
      // Spaced after its marks are removed, `A <mark> B` is `A B`, three code points, so the whole-word rule keeps it beside
      // `x` and `y`; spaced before, it is `A` and `B` with two spaces, matched anywhere, as round 1 read it. That second
      // order is rule 9's: the frame is refused, and the row is not replaced, so it breaks no chain `main` read (F1).
      for (const m1 of [0x0301, 0xFE0F]) {
        for (const m2 of [0x0300, 0x20E3]) {
          const p = `A ${String.fromCodePoint(m1)} B`;
          const f = at(`xA ${String.fromCodePoint(m2)}${String.fromCodePoint(0xa0)}By rest here no`);
          expect(reduceFrame(f, W, [], [p], NONE), `${m1.toString(16)} ${m2.toString(16)}`).toEqual({ kind: 'refused', refusal: 'private-shape' });
          // Another string, read in either order, is not held: the row is kept.
          expect(reduceFrame(f, W, [], [`A ${String.fromCodePoint(m1)} C`], NONE)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0 } });
          // A row rules 4 to 6 replace first is replaced as on `main` (review 4430, F11: its token keeps its kind).
          const model = reduceFrame(at(`xA ${String.fromCodePoint(m2)}${String.fromCodePoint(0xa0)}By opus 4 here`), W, [], [p], NONE);
          expect(model).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, model: 1 } });
        }
      }
    });
    it(`at ${cols} columns: a row only the second order holds, heading a shape over three rows, is refused as main refuses it: the token no longer breaks the chain (review 4430, F1)`, () => {
      // The reviewer's frames, at the pane's width: a JWT and a 32-character hex id, each begun at the end of the row that
      // holds the string, run through a full second row into a third. `main` refuses each (`masked`, `private-shape`); round
      // 1 of this wave replaced the first row and kept the rest stored. Now the row is rule 9's, which refuses first. (The
      // no-break space after the mark is what keeps `main`'s order from holding the row: with a plain space it holds it.)
      const p = `A ${String.fromCodePoint(0x0301)} B`;
      const head = `xA ${String.fromCodePoint(0x0300)}${String.fromCodePoint(0xa0)}By`;
      const fill = (end: string): string => head + ' ' + 'q'.repeat(cols - 2 - head.length - end.length) + ' ' + end;
      const jwt = at(fill('eyJ'), 'hbGciOiJIUzI1NiJ9abc'.padEnd(cols, 'q'), '.eyJzdWIiOiIxIn0.sig');
      expect(reduceFrame(jwt, W, [], [p], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
      // A hex id of thirty-two through a full middle row, where the middle row alone is short of thirty-two.
      if (cols === 20) {
        const hex = at(fill('abcde'), '0123456789abcdef0123', '4567890 rest');
        expect(reduceFrame(hex, W, [], [p], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
      }
    });
  }
  it('a frame main refused can now be reduced, when the spaced reading replaces the whole row that held the other shape: the replaced row is the safe act, nothing of the row stored (review 4358, F2, accepted as intended)', () => {
    const W = { cols: 80, rows: 4 };
    const at = (...rows: string[]): string => raw(...rows, '─'.repeat(80), STATUS);
    for (const row of ['seen Ann  Lee at 10.1.2.3 today', 'seen Ann  Lee key sk-ant-api03-abcdefghijklmnop']) {
      const r = reduceFrame(at(row), W, [], ['Ann Lee'], NONE);
      expect(r, row).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
      if (r.kind === 'reduced') {
        expect(r.text).not.toContain('Lee');
        expect(r.text).not.toContain('10.1.2.3');
        expect(r.text).not.toContain('sk-ant');
        expect(checkReducedFrame(r.text, W, [], NONE)).toEqual({ ok: true });
      }
      // With one space the row was replaced on main too: the class is only the string drawn with other whitespace.
      expect(reduceFrame(at(row.replace('  ', ' ')), W, [], ['Ann Lee'], NONE), row).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
    }
  });
});

describe('what the box answers as reduced passes the server\'s check, by construction (review 4133, F3, the coordinator\'s ruling)', () => {
  const PANES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'panes');
  it('the reviewer\'s 40-column frame, a replaced row of one-code-point two-cell characters, refuses on the box with the server\'s word', () => {
    const P = { cols: 40, rows: 6 };
    const f = raw(`${String.fromCodePoint(0x0378).repeat(18)} /a/b`, '─'.repeat(40), STATUS);
    expect(reduceFrame(f, P, [], [], NONE)).toEqual({ kind: 'refused', refusal: 'not-a-frame' });
    // What the box answered before this round: the row padded to its 41 cells, 41 code points, which the server refuses.
    const sentBefore = raw(`${FRAMES_REPLACED.cwd}${' '.repeat(41 - Array.from(FRAMES_REPLACED.cwd).length)}`, '─'.repeat(40), STATUS);
    expect(checkReducedFrame(sentBefore, P, [], NONE)).toEqual({ ok: false, refusal: 'not-a-frame' });
  });
  it('over every recorded pane as the recipe meets it, and the capture owner\'s frames, a reduced answer passes the server\'s check', () => {
    const files = [
      ...readdirSync(PANES_DIR).filter((f) => /\.(txt|ansi)$/.test(f)).map((f) => path.join(PANES_DIR, f)),
      ...readdirSync(path.join(PANES_DIR, 'box')).filter((f) => f.endsWith('.ansi')).map((f) => path.join(PANES_DIR, 'box', f)),
    ];
    let reduced = 0;
    let checked = 0;
    for (const f of files) {
      const recorded = readFileSync(f, 'utf8');
      if (!recorded.split('\n').some((l) => isRuleRow(plainOf(l))) || recorded.split('\n').findIndex((l) => isRuleRow(plainOf(l))) < 1) continue;
      const pane = realPane(recorded);
      const r = reduceFrame(asTheRecipeMeetsIt(recorded), pane, [], [], NONE);
      checked++;
      if (r.kind !== 'reduced') continue;
      reduced++;
      expect(checkReducedFrame(r.text, pane, [], NONE), f).toEqual({ ok: true });
    }
    // Pinned exactly (review 4161, A6): the panes the recipe meets, and those it reduces. While the box checks its own
    // result this case holds by construction; the note names the mutant that makes it red.
    expect(checked).toBe(132);
    expect(reduced).toBe(128);
    // The capture owner's frames (review 4109, R1): each is refused, so none reaches the store.
    const P = { cols: 20, rows: 8 };
    for (const cp of [0x2329, 0xfe10, 0xa960, 0x16fe0, 0x17000, 0x1b000, 0x1f200]) {
      const f = raw(`ab/${'c'.repeat(15)}${String.fromCodePoint(cp)}`, 'tail rest', '─'.repeat(20), STATUS);
      const r = reduceFrame(f, P, [], [], NONE);
      if (r.kind === 'reduced') expect(checkReducedFrame(r.text, P, [], NONE)).toEqual({ ok: true });
      else expect(r.refusal).toBe('private-shape');
    }
  });
});

describe('a bare quote is Claude Code\'s own glyph, and a cut token is exact (review 4086, F-A, the coordinator\'s ruling)', () => {
  const NAMES = Object.values(FRAMES_REPLACED).map((t) => Array.from(t).slice(1, -1).join(''));
  const both = (f: string): unknown[] => [reduceFrame(f, PANE, OURS, [], NONE), checkReducedFrame(f, PANE, OURS, NONE)];
  const KEPT = (f: string): unknown[] => [{ kind: 'reduced', text: f }, { ok: true }];
  const REFUSED = [{ kind: 'refused', refusal: 'private-shape' }, { ok: false, refusal: 'private-shape' }];
  it('the two recorded held-stash panes, as the recipe meets them at their real size, reduce and keep the stash notice row byte for byte, on both hosts', () => {
    for (const f of ['stash-held-with-text.ansi', 'stash-held-during-turn.ansi']) {
      const recorded = readFileSync(path.join(PANES, 'box', f), 'utf8');
      const pane = realPane(recorded);
      expect(pane, f).toEqual({ cols: 220, rows: 50 });
      const text = asTheRecipeMeetsIt(recorded);
      const r = reduceFrame(text, pane, [], [], NONE);
      expect(r.kind, f).toBe('reduced');
      if (r.kind !== 'reduced') continue;
      const rows = text.split('\n');
      const notice = rows.findIndex((l) => plainOf(l).trim().startsWith('› stashed'));
      expect(notice, f).toBeGreaterThan(0);
      expect(r.text.split('\n')[notice], f).toBe(rows[notice]);
      // The one row replaced is the header's model and plan row, rule 5's, measured.
      expect(r.replaced, f).toEqual({ cwd: 0, path: 0, model: 1, account: 0 });
      expect(checkReducedFrame(r.text, pane, [], NONE), f).toEqual({ ok: true });
    }
  });
  it('a bare closing quote at a row\'s start, in mid-row and at its end is kept, and so is a bare opening quote', () => {
    for (const row of ['  › stashed · ✔ Update installed · Restart to update', '  one › two', '  it ends here ›', '  ›', '  ‹ opens here', '  a ‹ b › c']) {
      expect(both(frame(row)), row).toMatchObject(KEPT(frame(row)));
    }
  });
  it('each proper prefix of each name after the opening quote, and each proper suffix before the closing one, refuses on both hosts', () => {
    const rows = (head: string, tail: string): string[] => [`  see ${head} here`, `  ${head}`, `  x ${tail} and more`, `  ${tail}`];
    for (const n of NAMES) {
      const cps = Array.from(n);
      for (let k = 1; k < cps.length; k++) {
        for (const row of rows(`‹${cps.slice(0, k).join('')}`, `${cps.slice(cps.length - k).join('')}›`)) expect(both(frame(row)), row).toEqual(REFUSED);
      }
    }
    // The whole name with its other quote missing is a cut too: it is what a row too narrow for its token would leave. (A row
    // holding the whole word `account` is rule 6's, which replaces it on the box, so that name is not among these.)
    for (const n of NAMES.filter((x) => x !== 'account')) for (const row of rows(`‹${n}`, `${n}›`)) expect(both(frame(row)), row).toEqual(REFUSED);
  });
  it('a cut token after an earlier bare quote of the same kind in the same row still refuses on both hosts (review 4109, F3)', () => {
    // Every quote of a row is examined, not only its first: a bare `›` (or `‹`) before the cut does not hide it.
    for (const n of NAMES) {
      const cps = Array.from(n);
      for (let k = 1; k < cps.length; k++) {
        const tail = `${cps.slice(cps.length - k).join('')}›`;
        const head = `‹${cps.slice(0, k).join('')}`;
        for (const row of [`  one › two ${tail} more`, `  › x ›  ${tail}`, `  a ‹ b ${head} here`, `  ‹ ‹ ${head}`]) expect(both(frame(row)), row).toEqual(REFUSED);
      }
    }
  });
  it('a complete token is kept: alone, and, for the two no word rule reads, between words and twice in a row', () => {
    // `‹account›` holds the word rule 6 reads, so a row holding more than that token is that rule's, as before this round.
    for (const t of Object.values(FRAMES_REPLACED)) expect(both(frame(`  ${t}${' '.repeat(30)}`)), t).toMatchObject(KEPT(frame(`  ${t}${' '.repeat(30)}`)));
    for (const t of [FRAMES_REPLACED.cwd, FRAMES_REPLACED.model]) {
      for (const row of [`  see ${t} here and more`, `  ${t}${t}${' '.repeat(10)}`]) expect(both(frame(row)), row).toMatchObject(KEPT(frame(row)));
    }
  });
});

describe('a short user or host name is matched as a whole word (review 4069, F4, the coordinator\'s ruling)', () => {
  it('a name of one to three characters, bounded by the edge or a character not a letter, digit, dot, dash or underscore, is replaced', () => {
    for (const [name, row] of [['bo', '  logged in as bo today'], ['b', '  user b on this box now'], ['srv', '  (srv) answered from here']] as const) {
      expect(reduced(frame(row), [name]).split('\n')[0]!.trim(), row).toBe(FRAMES_REPLACED.cwd);
    }
  });
  it('inside a longer word, or joined by a dot, dash or underscore, it is not the name', () => {
    for (const row of ['  bob and boat are here', '  see bo.x and bo-y and bo_z', '  x9bo and bo9']) expect(reduced(frame(row), ['bo'])).toBe(frame(row));
  });
  it('beside a non-ASCII letter, digit or mark it is still the name: the word classes are fixed ASCII, no engine asked, and its row is replaced at 20 and 220 columns, the sent text passing the server\'s check (review 4161, A4; the coordinator\'s item 4 for wave 197)', () => {
    const [E, ZHE, HAN, AR3, ACUTE] = [0xe9, 0x436, 0x6f22, 0x663, 0x301].map((cp) => String.fromCodePoint(cp));
    for (const cols of [20, 220]) {
      const W = { cols, rows: 8 };
      for (const row of [`seen ${E}bo here`, `seen bo${E} here`, `seen bo${ZHE} here`, `seen ${HAN}bo here`, `seen ${AR3}bo here`, `seen bo${ACUTE} here`]) {
        const cells = Array.from(row).reduce((n, c) => n + frameCellWidth(c), 0);
        const f = raw(`${row} ${'y'.repeat(cols - cells - 1)}`, '─'.repeat(cols), STATUS);
        const r = reduceFrame(f, W, [], ['bo'], NONE);
        expect(r, `${cols} ${row}`).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
        if (r.kind === 'reduced') expect(checkReducedFrame(r.text, W, [], NONE), `${cols} ${row}`).toEqual({ ok: true });
      }
    }
  });
  it('a longer name is matched anywhere, as before', () => {
    expect(reduced(frame('  xuser-ax here and more words'), ['user-a']).split('\n')[0]!.trim()).toBe(FRAMES_REPLACED.cwd);
  });
  it('a short name wrapped across two rows is refused whole', () => {
    expect(reduceFrame(frame('  logged in as b', 'o today'), PANE, OURS, ['bo'], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
  });
});

describe('rule 2: ours after the closed decoration list (the owner\'s four cases)', () => {
  it('a box row with its glyph and our text is kept byte for byte, SGR and all', () => {
    const row = `${ESC}[2m❯ ${ESC}[0mframes row 001 of 003 abcdefghij   `;
    expect(reduced(frame(row))).toBe(frame(row));
  });
  it('an earlier turn\'s row of the mail notice, with its marker, is kept: path and all', () => {
    const row = `${ESC}[48;5;237m> ${FRAMES_NUDGE_TEXT.slice(0, 200)}${ESC}[0m`;
    expect(reduced(frame(row))).toBe(frame(row));
  });
  it('the same row with one foreign word after our text is read by the later rules, and replaced', () => {
    const row = `> ${FRAMES_NUDGE_TEXT.slice(0, 150)} intruder`;
    const out = reduced(frame(row)).split('\n')[0]!;
    expect(out.startsWith(`> ${FRAMES_REPLACED.cwd}`)).toBe(true);
    expect(width(out)).toBe(width(row));
  });
  it('a row holding only decoration is not ours', () => {
    expect(rowIsOurs('│      │', OURS.map((o) => o.replace(/\s+/g, '')))).toBe(false);
    expect(rowIsOurs('❯ ', OURS.map((o) => o.replace(/\s+/g, '')))).toBe(false);
  });
  it('a wrapped turn\'s fragment is ours', () => {
    expect(rowIsOurs(`  ${FRAMES_NUDGE_TEXT.slice(40, 120)}`, [FRAMES_NUDGE_TEXT.replace(/\s+/g, '')])).toBe(true);
  });
  it('the decoration list is closed: borders, the glyph, the turn markers and spaces', () => {
    expect(FRAMES_DECORATION).toEqual(['│', '╭', '╮', '╰', '╯', '❯', '>', '⏺', '●', '⎿', ' ', ' ']);
  });
});

describe('rules 3 to 6: a row replaced keeps its width and its border', () => {
  it('rule 3: an exact private string', () => {
    const row = '│ cwd: /srv/capture-x/captures/abc │';
    const out = reduced(frame(row), ['/srv/capture-x']).split('\n')[0]!;
    expect(out).toBe(`│ ${FRAMES_REPLACED.cwd}${' '.repeat(width(row) - 4 - width(FRAMES_REPLACED.cwd))} │`);
  });
  it('rule 4: a path cut short, with an ellipsis or a home mark, or two components', () => {
    for (const row of ['  …/projects/x and more words', '  ~/work here and more words', '  in work/projects/x now and later', '  /a/b and some more words']) {
      const out = reduced(frame(row)).split('\n')[0]!;
      expect(out.trim()).toBe(FRAMES_REPLACED.cwd);
      expect(width(out)).toBe(width(row));
    }
  });
  it('a row too narrow for its whole token refuses the frame: a token is never cut short to fit (review 4069, F2)', () => {
    // Before this round such a row became the token's first characters (`‹wo`), which the server cannot tell from a cut.
    for (const row of ['  …/projects/x', '  ~/work here', '  /a/b', '  Haiku', '  plan']) {
      expect(reduceFrame(frame(row), PANE, OURS, [], NONE), row).toEqual({ kind: 'refused', refusal: 'private-shape' });
    }
  });
  it('a replaced row is measured in screen cells: wide content as wide as the token is replaced, and keeps its width on screen (review 4109, F5)', () => {
    const cells = (row: string): number => Array.from(plainOf(row)).reduce((n, c) => n + frameCellWidth(c), 0);
    // Ten wide characters and a path: 15 code points but 25 cells, wider than the 19-cell token, so it is replaced, not refused.
    const row = `  ${'漢'.repeat(10)} /a/b`;
    const out = reduced(frame(row)).split('\n')[0]!;
    expect(out.trim()).toBe(FRAMES_REPLACED.cwd);
    expect(cells(out)).toBe(cells(row));
    expect(checkReducedFrame(reduced(frame(row)), PANE, OURS, NONE)).toEqual({ ok: true });
    // Four wide characters and the path are 13 cells, narrower than the token: refused, as before.
    expect(reduceFrame(frame(`  ${'漢'.repeat(4)} /a/b`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
  });
  it('rule 5: a model name, rule 6: an account or a plan', () => {
    expect(reduced(frame('  Haiku 9.9 · whatever')).split('\n')[0]!.trim()).toBe(FRAMES_REPLACED.model);
    expect(reduced(frame('  API Usage Billing')).split('\n')[0]!.trim()).toBe(FRAMES_REPLACED.account);
    expect(reduced(frame('  Claude Max')).split('\n')[0]!.trim()).toBe(FRAMES_REPLACED.account);
  });
  it('a plain build row is kept', () => {
    expect(reduced(frame('  ? for shortcuts'))).toBe(frame('  ? for shortcuts'));
  });
});

describe('rule 7: a rule row\'s label is kept byte for byte (the coordinator\'s condition 2)', () => {
  const rule = `${ESC}[38;5;244m${'─'.repeat(90)} ↑ 156 more ${'─'.repeat(90)}${ESC}[0m`;
  it('a rule row carrying an arrow, a number and a word survives reduction unchanged', () => {
    expect(reduced(frame(rule))).toBe(frame(rule));
  });
  it('the path rule does not read that label as a path', () => {
    expect(PATH_LIKE.test('↑ 156 more')).toBe(false);
    expect(isRuleRow(rule.replace(/\x1b\[[0-9;]*m/g, ''))).toBe(true);
  });
  it('a rule row whose label rules 4 to 6 would catch refuses the frame: never kept, never rewritten', () => {
    for (const label of ['…/work/x', 'Haiku 9', 'Claude Max']) {
      expect(reduceFrame(frame(`${'─'.repeat(20)} ${label} ${'─'.repeat(20)}`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
    }
  });
  it('a rule row holding a private string is replaced', () => {
    const out = reduced(frame(`${'─'.repeat(20)} /srv/capture-x ${'─'.repeat(20)}`), ['/srv/capture-x']);
    expect(out).toContain(FRAMES_REPLACED.cwd);
  });
});

describe('rule 8: the status position holds exactly the capture\'s status text (review 4069, F3, the capture owner\'s condition)', () => {
  const RULE = '─'.repeat(60);
  const box = (...under: string[]): string => raw(RULE, '❯ frames row 001 of 003 abcdefghij', RULE, ...under);
  const REFUSED = { kind: 'refused', refusal: 'status-row' };
  it('the text alone in that row passes, kept byte for byte, SGR and indent included, with a hint row under it', () => {
    for (const f of [box(STATUS), box(STATUS, '  ? for shortcuts'), box(`${ESC}[2m  ${FRAMES_STATUS_TEXT}${ESC}[0m   `)]) expect(reduced(f), f).toBe(f);
  });
  it('the text followed by any other text refuses the frame whole, a branch, a path or a mark at the row\'s far end', () => {
    for (const s of [`${STATUS} · main`, `${STATUS} ~/work`, `${STATUS}${' '.repeat(80)}● high`, `  ${FRAMES_STATUS_TEXT}x`]) {
      expect(reduceFrame(box(s), PANE, OURS, [], NONE), s).toEqual(REFUSED);
    }
  });
  it('a different text there refuses: the build\'s own hint, a mode row, a status of another layer, words of ours', () => {
    for (const s of ['  ? for shortcuts', '  ⏵⏵ auto mode on (shift+tab to cycle)', '  👤 cfg │ 🎯 repo', '  frames row 001 of 003 abcdefghij', `  ${FRAMES_STATUS_TEXT.slice(0, -1)}`]) {
      expect(reduceFrame(box(s), PANE, OURS, [], NONE), s).toEqual(REFUSED);
    }
  });
  it('a second status row refuses, wherever under the box it is drawn', () => {
    expect(reduceFrame(box(STATUS, STATUS), PANE, OURS, [], NONE)).toEqual(REFUSED);
    expect(reduceFrame(box(STATUS, '  ? for shortcuts', `  note ${FRAMES_STATUS_TEXT} again`), PANE, OURS, [], NONE)).toEqual(REFUSED);
  });
  it('an empty status position refuses: the lowest rule is the last row, or the row under it is blank', () => {
    expect(reduceFrame(box(), PANE, OURS, [], NONE)).toEqual(REFUSED);
    expect(reduceFrame(raw(RULE, '❯ x', RULE).slice(0, -1), PANE, OURS, [], NONE)).toEqual(REFUSED);
    expect(reduceFrame(box('   ', STATUS), PANE, OURS, [], NONE)).toEqual(REFUSED);
  });
  it('the position is under the LOWEST rule: a status text under an upper rule only is a second row or a refused one', () => {
    expect(reduceFrame(raw(RULE, STATUS, '❯ x', RULE, '  ? for shortcuts'), PANE, OURS, [], NONE)).toEqual(REFUSED);
    expect(statusRowOf([RULE, '❯ x', RULE, STATUS, ''])).toBe(3);
  });
  it('a frame with no rule row has no box and no status position, and is refused too (the coordinator\'s change 1, 39557)', () => {
    expect(statusRowOf(['  plain row', ''])).toBe('refused');
    for (const f of [raw('  plain row'), raw(STATUS), raw('❯ frames row 001 of 003 abcdefghij', STATUS), '']) {
      expect(reduceFrame(f, PANE, OURS, [], NONE), JSON.stringify(f)).toEqual(REFUSED);
      expect(checkReducedFrame(f, PANE, OURS, NONE), JSON.stringify(f)).toEqual({ ok: false, refusal: 'status-row' });
    }
  });
  it('the server\'s check refuses the same frames, and clears the one the box keeps', () => {
    for (const f of [box(`${STATUS} · main`), box('  ? for shortcuts'), box(STATUS, STATUS), box()]) {
      expect(checkReducedFrame(f, PANE, OURS, NONE), f).toEqual({ ok: false, refusal: 'status-row' });
    }
    expect(checkReducedFrame(box(STATUS, '  ? for shortcuts'), PANE, OURS, NONE)).toEqual({ ok: true });
  });
});

describe('rule 9: the scans refuse the whole frame', () => {
  it('a hit of the committed private-name matcher', () => {
    expect(reduceFrame(frame('plain row'), PANE, OURS, [], () => true)).toEqual({ kind: 'refused', refusal: 'private-name' });
  });
  it('the shared scan finds the committed canary on a row, and on a clean frame finds nothing', () => {
    expect(reduceFrame(frame(`  note ${CANARY} here`), PANE, OURS, [], COMMITTED)).toEqual({ kind: 'refused', refusal: 'private-name' });
    expect(framesScan(frame('  ? for shortcuts', '  plain row'))).toBe(false);
  });
  it('a private shape left on a row not ours: an address, a long hex run', () => {
    expect(reduceFrame(frame('  host 10.1.2.3 here'), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
    expect(reduceFrame(frame(`  id ${'ab'.repeat(16)}`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'private-shape' });
  });
  it('the masker over the whole frame, our rows included', () => {
    const key = 'sk-ant-api03-abcdefghijkl';
    expect(reduceFrame(frame(`❯ ${key}`), PANE, [key], [], NONE)).toEqual({ kind: 'refused', refusal: 'masked' });
  });
  it('a colour change inside a key does not split it past the masker', () => {
    expect(reduceFrame(frame(`  sk-ant-${ESC}[2mapi03-abcdefghijkl${ESC}[0m`), PANE, OURS, [], NONE)).toEqual({ kind: 'refused', refusal: 'masked' });
  });
  it('loopback passes', () => {
    expect(reduced(frame('  at 127.0.0.1 only'))).toBe(frame('  at 127.0.0.1 only'));
  });
  it('no fixed text of any case trips the masker\'s shapes or the committed matcher', () => {
    for (const p of FRAMES_PARTS) for (const t of framesOurs(p.case, p.pane)) {
      expect(credentialShaped(t)).toBe(false);
      expect(COMMITTED(t)).toBe(false);
    }
  });
});

describe('rule 10, and the receiver\'s check', () => {
  const mixed = raw(
    '  Haiku 9.9 · Claude Max', '  cwd /srv/capture-x/captures/abc', `${'─'.repeat(30)} ↑ 9 more ${'─'.repeat(30)}`,
    '❯ frames row 001 of 003 abcdefghij', `${'─'.repeat(70)}`, STATUS, '  ? for shortcuts',
  );
  it('idempotent: a reduced frame reduces to itself', () => {
    const once = reduced(mixed, ['/srv/capture-x']);
    expect(reduced(once)).toBe(once);
  });
  it('the receiver clears a reduced frame', () => {
    expect(checkReducedFrame(reduced(mixed, ['/srv/capture-x']), PANE, OURS, NONE)).toEqual({ ok: true });
  });
  it('the receiver refuses a frame the reducer would still change, and one the live masker would', () => {
    expect(checkReducedFrame(mixed, PANE, OURS, NONE)).toEqual({ ok: false, refusal: 'private-shape' });
    expect(checkReducedFrame(frame('plain row'), PANE, OURS, NONE, () => true)).toEqual({ ok: false, refusal: 'masked' });
  });
  it('the version folds in the reducer\'s probe answers', () => {
    expect(FRAMES_RECIPE_VERSION).toMatch(FRAMES_VERSION_SHAPE);
  });
  it('the probe table answers for a bare quote, a wide character at the edge, a row at the probe\'s width, a straddle, the stated addition at the edge, a table-only wide character at the edge, a trailing-space straddle, a leading selector, a leading ideographic space, and each rule wave 197 changed (review 4109, F9; review 4133, D1; review 4161, F1; review 4168, F1; review 4179, U6 and U8)', () => {
    // The nine probes after the eighteen of round 2, wave 197's eleven and wave 203's fifteen, each drawn in its box: a
    // change in what the reducer does with any of them moves the version. None has an answer that depends on the engine.
    const answers = JSON.parse(reducerFingerprint()) as { kind: string; refusal?: string; text?: string; replaced?: Record<string, number> }[];
    expect(answers).toHaveLength(61);
    expect(answers[18]).toMatchObject({ kind: 'reduced' });
    expect(answers[18]!.text).toContain('› stashed');
    // 27 U6 (a token row, then U+3000, then the tail), 28 U8's token-row arm, 29 its full-row arm, 30 the mark table's
    // straddle, 33 the three-row split; fix round 1: 34 a box string wrapped at its space (R1).
    for (const i of [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 33, 34]) expect(answers[i], String(i)).toEqual({ kind: 'refused', refusal: 'private-shape' });
    // 31 the ASCII word classes (a short name beside a non-ASCII letter), 32 a model word with a combining mark inside.
    expect(answers[31]).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
    expect(answers[32]).toMatchObject({ kind: 'reduced', replaced: { model: 1 } });
    // Fix round 1: 35 a string never joined across an empty middle row (R3), kept whole; 36 a short box string with a
    // mark inside it in the text (R4, the private-string reader's marks-removed half); 37 a credential shape with a mark
    // inside (R4, the masker's marks-removed reading).
    expect(answers[35]).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
    expect(answers[36]).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
    expect(answers[37]).toEqual({ kind: 'refused', refusal: 'masked' });
    // Wave 203: 38 a three-character box string split by a space across the break, kept by the short-name exception; 39 a
    // four-character one, refused by the squashed reading (review 4225, A3: the threshold from both sides); 40 a box
    // string drawn with two spaces inside one row, replaced by the spaced reading (review 4225, A7).
    expect(answers[38]).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
    expect(answers[39]).toEqual({ kind: 'refused', refusal: 'private-shape' });
    expect(answers[40]).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
    // Wave 203, the wrapped-shape reading (review 4217, R2): 41 its edge arm, 42 its card arm, 43 its space at the break,
    // 44 a chain of three rows.
    expect(answers.slice(41, 45)).toEqual([
      { kind: 'refused', refusal: 'private-shape' }, { kind: 'refused', refusal: 'masked' },
      { kind: 'refused', refusal: 'private-shape' }, { kind: 'refused', refusal: 'masked' },
    ]);
    // 45 an address and 46 a model word with a mark inside, each split at the edge, refused; 47 to 50 the card arm's
    // bounds, each kept whole: a card row short of its border, a card of two columns, a row that only ends in a border,
    // a card row over a row with none.
    expect(answers.slice(45, 47)).toEqual([{ kind: 'refused', refusal: 'private-shape' }, { kind: 'refused', refusal: 'private-shape' }]);
    for (const i of [47, 48, 49, 50]) expect(answers[i], String(i)).toMatchObject({ kind: 'reduced', replaced: { cwd: 0, path: 0, model: 0, account: 0 } });
    // Wave 203's fix round 1 (review 4358): 51 a chain whose last row hits the account check alone, an account word across
    // its first break, refused (F1: a row hitting alone excuses only the breaks beside it); 52 a box string with a mark
    // standing alone between two blanks, replaced (F3: the marks-removed reading is spaced too).
    expect(answers[51]).toEqual({ kind: 'refused', refusal: 'private-shape' });
    expect(answers[52]).toMatchObject({ kind: 'reduced', replaced: { cwd: 1 } });
    // Wave 211 (review 4372): 53 a box string with a mark between blanks, held by a text with another mark and a no-break
    // space, refused (A7: the marks-removed reading in both orders, the second rule 9's; review 4430's F1); 54 a row holding
    // a box string, at the edge in a key's head, then the key's tail, refused (the replaced row's straddle).
    expect(answers[53]).toEqual({ kind: 'refused', refusal: 'private-shape' });
    expect(answers[54]).toEqual({ kind: 'refused', refusal: 'masked' });
    // Wave 211's fix round 1 (review 4430): 55 a JWT over three rows, its first row a model row (the chain as drawn, F5);
    // 56 a field name across the break, its value a character past it (F4); 57 a path's head at a card row's border, its
    // tail in the next card row (the path rule's card arm, F6).
    expect(answers.slice(55, 58)).toEqual([{ kind: 'refused', refusal: 'masked' }, { kind: 'refused', refusal: 'masked' }, { kind: 'refused', refusal: 'private-shape' }]);
  });
});

describe('over-replacement on the recorded 2.1.300 panes (the coordinator\'s condition 3, measured and pinned)', () => {
  const dir = PANES;
  const files = readdirSync(dir).filter((f) => f.startsWith('cc300'));
  /** What the 61 recorded panes hold directly under their lowest rule, measured: each was drawn with no status line set. */
  const UNDER_THE_LOWEST_RULE = [
    '4. Chat about this', '5. Chat about this', 'paste again to expand',
    '←  ☒ Caching  ☒ Tracing  ✔ Submit  →', '←  ☒ Database  ☒ Deployment  ☒ Monitoring  ☒ Licensing  ✔ Submit  →',
    '←  ☒ Drink  ☒ Features  ☒ Tools  ✔ Submit  →', '←  ☒ Engine  ☒ Order  ☒ Notes  ☒ Region  ✔ Submit  →',
    '←  ☒ Pets  ☐ Size  ☒ Mode  ✔ Submit  →', '←  ☒ Tools  ☒ Sizes  ✔ Submit  →', '←  ☒ Tools  ✔ Submit  →',
    '⏵⏵ auto mode on (shift+tab to cycle)', '⏵⏵ auto mode on (shift+tab to cycle) · ← for agents', '❯ 4. Chat about this',
  ];
  it('ALTERED: each pane as the recipe meets it at its real size, the status row a NEW row under its lowest rule: replaces 38 model rows, 0 account rows and 5 path rows in 61 panes, never a box, rule or chip row, and keeps every width', () => {
    // The panes were not drawn under the capture's settings, so each gets the status row ours would draw
    // (`asTheRecipeMeetsIt`), at the pane's own width and height (review 4086, F-H), so the full-width rule runs too.
    const total = { cwd: 0, path: 0, model: 0, account: 0 };
    let boxReplaced = 0;
    for (const f of files) {
      const recorded = readFileSync(path.join(dir, f), 'utf8');
      const text = asTheRecipeMeetsIt(recorded);
      const r = reduceFrame(text, realPane(recorded), [], [], NONE);
      expect(r.kind, f).toBe('reduced');
      if (r.kind !== 'reduced') continue;
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r.replaced[k];
      const before = text.split('\n');
      const after = r.text.split('\n');
      expect(after.map(width)).toEqual(before.map(width));
      // The box: from the last glyph row up to the rule above it, down to the closing rule.
      const plain = before.map((l) => l.replace(/\x1b\[[0-9;:]*m/g, ''));
      let g = -1;
      plain.forEach((l, i) => { if (/^\s*❯/.test(l)) g = i; });
      if (g < 0) continue;
      let top = g; while (top > 0 && !isRuleRow(plain[top - 1]!)) top--;
      let bot = g; while (bot < plain.length - 1 && !isRuleRow(plain[bot + 1]!)) bot++;
      for (let i = Math.max(0, top - 1); i <= Math.min(plain.length - 1, bot + 1); i++) if (after[i] !== before[i]) boxReplaced++;
      for (const [i, l] of plain.entries()) if (/\[Pasted text #\d+/.test(l)) expect(after[i]).toBe(before[i]);
    }
    expect(files).toHaveLength(61);
    expect(total).toEqual({ cwd: 0, path: 5, model: 38, account: 0 });
    expect(boxReplaced).toBe(0);
  });
  it('as recorded, at its real size, every pane is refused status-row: none holds the capture\'s status text under its lowest rule', () => {
    const under = new Map<string, number>();
    let ruled = 0;
    for (const f of files) {
      const text = readFileSync(path.join(dir, f), 'utf8');
      const plain = text.split('\n').map(plainOf);
      let low = -1;
      plain.forEach((l, i) => { if (isRuleRow(l)) low = i; });
      expect(low, `${f} has a rule row`).toBeGreaterThan(0);
      ruled++;
      expect(reduceFrame(text, realPane(text), [], [], NONE), f).toEqual({ kind: 'refused', refusal: 'status-row' });
      const row = (plain[low + 1] ?? '').trim();
      under.set(row, (under.get(row) ?? 0) + 1);
    }
    expect(ruled).toBe(61);
    expect(under.has(FRAMES_STATUS_TEXT)).toBe(false);
    // What the build drew there (no status line was configured): a hint, the mode row, an ask dialog's last row, or nothing.
    expect([...under.keys()].sort()).toEqual(UNDER_THE_LOWEST_RULE);
  });
  // The coordinator's change 1 (39557): a frame with no rule row is refused, which costs a recipe frame nothing only if every
  // input box draws its rules. No pane per recipe case is recorded in the tree; every recorded input-box pane is, across
  // 2.1.29x and 2.1.300 (drafts, tall and capped boxes, stashes, chips, placeholders, asks): each has a rule row.
  it('every recorded input-box pane in the tree has a rule row: the 61 2.1.300 panes and the 29 of the panes\' box folder', () => {
    const boxDir = path.join(dir, 'box');
    const boxFiles = readdirSync(boxDir).filter((f) => f.endsWith('.ansi'));
    expect(boxFiles).toHaveLength(29);
    const unruled = [...files.map((f) => path.join(dir, f)), ...boxFiles.map((f) => path.join(boxDir, f))]
      .filter((f) => !readFileSync(f, 'utf8').split('\n').some((l) => isRuleRow(l.replace(/\x1b\[[0-9;:?]*[a-zA-Z]/g, ''))));
    expect(unruled).toEqual([]);
  });
  it('every recorded pane of the box folder, as the recipe meets it at its real size, reduces on both hosts (review 4086, F-H)', () => {
    // Each is reduced with the status row in place, at the pane's own width and height, so every rule runs as on a real
    // frame; any that does not reduce is named with its word. One limit, pinned: the third stash pane's notice row also
    // carries a path, so the path rule replaces the whole row and the notice is not in the stored frame.
    const boxDir = path.join(dir, 'box');
    const missed: string[] = [];
    const pathRows: string[] = [];
    for (const f of readdirSync(boxDir).filter((n) => n.endsWith('.ansi'))) {
      const recorded = readFileSync(path.join(boxDir, f), 'utf8');
      const pane = realPane(recorded);
      const r = reduceFrame(asTheRecipeMeetsIt(recorded), pane, [], [], NONE);
      if (r.kind !== 'reduced') { missed.push(`${f}: ${r.refusal}`); continue; }
      const c = checkReducedFrame(r.text, pane, [], NONE);
      if (!c.ok) missed.push(`${f}: the server's check, ${c.refusal}`);
      if (r.replaced.path > 0) pathRows.push(f);
    }
    expect(missed).toEqual([]);
    expect(pathRows).toContain('stash-after-cs.ansi');
  });
  it('the third stash pane: the row the path rule replaces is the stash notice row, and the notice is not in the stored text (review 4109, F8b)', () => {
    const recorded = readFileSync(path.join(dir, 'box', 'stash-after-cs.ansi'), 'utf8');
    const pane = realPane(recorded);
    const text = asTheRecipeMeetsIt(recorded);
    const r = reduceFrame(text, pane, [], [], NONE);
    if (r.kind !== 'reduced') throw new Error(`refused: ${r.refusal}`);
    const before = text.split('\n');
    const after = r.text.split('\n');
    const notice = before.findIndex((l) => plainOf(l).includes('› stashed'));
    expect(notice).toBeGreaterThan(0);
    // The one path row is the notice row (it shares its row with the tmux hint's `~/.tmux.conf`), replaced by the token.
    expect(r.replaced.path).toBe(1);
    const changed = before.map((l, i) => (after[i] !== l ? i : -1)).filter((i) => i >= 0);
    expect(changed).toContain(notice);
    expect(after[notice]!.trim()).toBe(FRAMES_REPLACED.cwd);
    expect(r.text).not.toContain('stashed');
  });
  it('the full-width rule has a candidate row in the recorded frames at their real sizes, at least in the six where it had one before wave 195 (review 4109, F8a)', () => {
    // A candidate row is one the rule reads as run to the edge (or to a straddle), with a row under it. Counted by frame
    // over the 61 2.1.300 panes and the box folder's, as the recipe meets them, so a size where the rule cannot fire is noticed.
    const all = [...files.map((f) => path.join(dir, f)), ...readdirSync(path.join(dir, 'box')).filter((f) => f.endsWith('.ansi')).map((f) => path.join(dir, 'box', f))];
    const withCandidate: string[] = [];
    for (const f of all) {
      const recorded = readFileSync(f, 'utf8');
      const pane = realPane(recorded);
      const plains = asTheRecipeMeetsIt(recorded).split('\n').map(plainOf);
      if (plains.some((p, i) => i + 1 < plains.length && runsToTheEdge(p, plains[i + 1]!, pane))) withCandidate.push(path.basename(f));
    }
    expect(all).toHaveLength(90);
    const BEFORE = [
      'cc300-ask-freetext-1000.txt', 'cc300-ask-review-4q-100col.txt', 'cc300-ask-wrapped-question-focused.txt', 'cc300-ask-wrapped-question.txt',
      'box-taller-than-capture.ansi', 'stash-held-during-turn.ansi',
    ];
    expect(withCandidate).toEqual(expect.arrayContaining(BEFORE));
    expect(withCandidate).toHaveLength(6);
  });
  it('the frame size of a recorded pane is measured as the reader measures it', () => {
    expect(frameSize(readFileSync(path.join(dir, files[0]!), 'utf8')).rows).toBeGreaterThan(0);
  });
});
