// The ladder's two single-definition guards (Overlord W1 ladder, plan `w1-ladder.md` Task 1, question 23 and ruling F15).
// (1) Each rung's `needs` word is a word the server advertises (`SERVER_CAPS`) or one named, shrink-only list says no
//     build carries yet (`RUNG_WORDS_NOT_YET_SHIPPED`), never both and never neither, and each is spelled in the spec's
//     Table 11.1d. Without it a typo leaves a rung unreachable with no red test. It reads a `docs/` file, so it lives
//     where `.github/ci/fast-plan.mjs#GUARD_TESTS` runs it on every fast pull request.
// (2) One home for the rung words and for the rung cells: no `'off' | 'chat' | 'advise' | 'full'` union and no SQL `IN`
//     list of the four words is spelled outside `shared/overlord-ladder.ts` (the tables carry no CHECK on the rung
//     words; the writer validates against `RUNGS`), and `RUNG_MAP` is defined once. The rung cells moved into the act
//     catalogue (`shared/overlord.ts`, W2 act catalogue A1), which is their one home.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SERVER_CAPS } from '../../../shared/api.js';
import { RUNGS, RUNG_WORDS_NOT_YET_SHIPPED, rungNeeds } from '../../../shared/overlord-ladder.js';
import { NOT_AN_ASK_CODES, OVERLORD_ACT_KIND_LIST, STATED_CLASSES, notAnAskText, overlordClassText, statedClassText } from '../../../shared/overlord.js';
import { ALL, ccrcRoot, rel } from './helpers.js';
import { MANUAL_PATH } from '../manualText.js';

const SPEC = path.join(ccrcRoot, 'docs/superpowers/specs/2026-11-09-overlord-design.md');

/** The text of Table 11.1d: the lines from Table 11.1c's caption to Table 11.1d's caption, both found by their italic
 *  caption lines. */
function table11_1d(): string {
  const text = readFileSync(SPEC, 'utf8');
  const start = text.indexOf('*Table 11.1c. Ports, adapters, lanes and processes.*');
  const end = text.indexOf('*Table 11.1d. Capability words, switches and settings.');
  expect(start, 'the caption of Table 11.1c is gone').toBeGreaterThan(-1);
  expect(end, 'the caption of Table 11.1d is gone').toBeGreaterThan(start);
  const body = text.slice(start, end);
  expect(body.length, 'Table 11.1d reads as empty').toBeGreaterThan(1000);
  return body;
}

const NEEDS = RUNGS.map(rungNeeds).filter((w): w is string => w !== null);
const NOT_YET = Object.keys(RUNG_WORDS_NOT_YET_SHIPPED);
const shipped = (w: string): boolean => (SERVER_CAPS as readonly string[]).includes(w);

describe('the rung `needs` words are checked (question 23)', () => {
  it('CONTROL: there are needs words to check, and the spec table was read', () => {
    expect(NEEDS.length).toBeGreaterThan(0);
    expect(table11_1d()).toContain('Capability words');
  });
  it('every needs word is in SERVER_CAPS or in RUNG_WORDS_NOT_YET_SHIPPED, never both and never neither', () => {
    const neither = NEEDS.filter((w) => !shipped(w) && !NOT_YET.includes(w));
    const both = NEEDS.filter((w) => shipped(w) && NOT_YET.includes(w));
    expect({ neither, both }).toEqual({ neither: [], both: [] });
  });
  it('the not-yet-shipped list holds only needs words (it is shrink-only: a shipped word leaves it)', () => {
    expect(NOT_YET.filter((w) => !NEEDS.includes(w))).toEqual([]);
    for (const wave of Object.values(RUNG_WORDS_NOT_YET_SHIPPED)) expect(wave).toMatch(/^W\d$/);
  });
  it('each needs word appears in the spec\'s Table 11.1d text', () => {
    const t = table11_1d();
    expect(NEEDS.filter((w) => !t.includes(`\`${w}\``))).toEqual([]);
  });
});

/** Source with line comments and the text of block comments removed, so prose that spells the four words is not a copy. */
const code = (f: string): string =>
  readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');

const holders = (re: RegExp): string[] => ALL.filter((f) => re.test(code(f))).map(rel).sort();

const HOME = 'shared/overlord-ladder.ts';
const CATALOGUE_HOME = 'shared/overlord.ts';
// Scan whole consecutive literal lists, rather than one order or quote style. Extra literals are allowed, but all four
// distinct rung words must be in the same list; separate smaller lists must never be joined into a false positive.
const literalList = (separator: '|' | ','): RegExp => {
  const sep = separator === '|' ? String.raw`\|` : ',';
  const literal = String.raw`(?:'[^'\n]*'|"[^"\n]*")`;
  return new RegExp(`${literal}(?:\\s*${sep}\\s*${literal})+`, 'g');
};
const hasRungList = (text: string, separator: '|' | ','): boolean =>
  [...text.matchAll(literalList(separator))].some(([list]) => {
    const words = [...list.matchAll(/(['"])(.*?)\1/g)].map((m) => m[2]);
    return RUNGS.every((r) => words.includes(r));
  });
const rungListHolders = (separator: '|' | ','): string[] =>
  ALL.filter((f) => hasRungList(code(f), separator)).map(rel).sort();

describe('one home for the rung words and the rung cells (F15)', () => {
  it('CONTROL: the scan sees the home file, and a spelled-out union would be found', () => {
    expect(ALL.map(rel)).toContain(HOME);
    expect(hasRungList(`type R = 'off' |\n  'chat' | 'advise' | 'full';`, '|')).toBe(true);
    expect(hasRungList(`type R = "full" | 'off' | "chat" | 'advise';`, '|')).toBe(true);
    expect(hasRungList(`["full", 'advise', "off", 'chat']`, ',')).toBe(true);
    expect(hasRungList(`['extra', 'chat', 'off', 'full', 'advise']`, ',')).toBe(true);
    expect(hasRungList(`'off' | 'chat' | 'advise'`, '|')).toBe(false);
    expect(hasRungList(`['off', 'chat']; ['advise', 'full']`, ',')).toBe(false);
    expect(hasRungList(`['off', 'off', 'chat', 'advise']`, ',')).toBe(false);
  });
  it('no `\'off\' | \'chat\' | \'advise\' | \'full\'` union is spelled anywhere', () => {
    expect(rungListHolders('|')).toEqual([]);
  });
  it('no SQL `IN (...)` list of the four rung words is spelled anywhere', () => {
    expect(holders(new RegExp(String.raw`\bIN\s*\(\s*'off'\s*,\s*'chat'`, 'i'))).toEqual([]);
  });
  it('the four words are spelled as one list in no file (the authority journal reads RUNGS)', () => {
    expect(rungListHolders(',')).toEqual([]);
  });
  it('RUNG_MAP is defined in the home file and nowhere else, and the rung cells only in the act catalogue (W2 act catalogue A1)', () => {
    expect(holders(/\bconst RUNG_MAP\b/)).toEqual([HOME]);
    expect(holders(/\bexport const RUNGS\b/)).toEqual([HOME]);
    // The cells moved: the catalogue's map is their one home, and the ladder's old names are gone everywhere, no alias left.
    expect(holders(/\bconst OVERLORD_ACT_KIND_MAP\b/)).toEqual([CATALOGUE_HOME]);
    expect(holders(/\bRUNG_CELL_MAP\b|\bRUNG_CELLS\b|\bLadderActKind\b|\bLADDER_ACT_KINDS\b/)).toEqual([]);
  });
});

// The act catalogue's one home (W2 act catalogue A3, plan §8 "One home"): no other file under the source roots defines a cell
// map, a list of act kinds, a map from class words to covers, a group's ceiling values or the map of the five cell words.
const CELL = String.raw`['"](?:allow|refuse|proposal|armed|by-grant)['"]`;
const CELL_MAP = new RegExp(String.raw`\{\s*chat:\s*${CELL}\s*,\s*advise:\s*${CELL}\s*,\s*full:\s*${CELL}\s*,?\s*\}`);
const CLASS_COVERS_MAP = /\bO[1-8]\s*:\s*\[\s*(?:\]|['"](?:grant|command|operator-request|stated-entry)['"])/;
/** The catalogue's kinds that are not plain words, so a list of three of them is a list of act kinds. */
const DISTINCT_KINDS = new Set<string>(OVERLORD_ACT_KIND_LIST.filter((k) => k.includes('-')));
/** A group's ceiling spelled as values (Table 5): a per-programme number or null beside an all number, in either order (act rows
 *  A, the coordinator's item 6: a copy with its fields swapped is still a copy). */
const CEILING_VALUE = /\bperProgramme\s*:\s*(?:\d+|null)\s*,\s*all\s*:\s*\d+|\ball\s*:\s*\d+\s*,\s*perProgramme\s*:\s*(?:\d+|null)/;
/** A map keyed by the five cell words: every one of them as a key within one stretch of text around a `by-grant` key. */
const CELL_WORD_KEYS = ['allow', 'refuse', 'proposal', 'armed'].map((w) => new RegExp(String.raw`(?:^|[\s{,])['"]?${w}['"]?\s*:`));
const hasCellWordMap = (text: string): boolean =>
  [...text.matchAll(/['"]by-grant['"]\s*:/g)].some((m) =>
    CELL_WORD_KEYS.every((re) => re.test(text.slice(Math.max(0, m.index - 600), m.index + 600))));
const hasKindList = (text: string): boolean =>
  [...text.matchAll(literalList(','))].some(([list]) =>
    new Set([...list.matchAll(/(['"])(.*?)\1/g)].map((m) => m[2]).filter((w) => DISTINCT_KINDS.has(w!))).size >= 3);

describe('one home for the act catalogue (W2 act catalogue A3)', () => {
  it('CONTROL: the scans see the catalogue, and a spelled-out copy would be found', () => {
    expect(ALL.map(rel)).toContain(CATALOGUE_HOME);
    expect(DISTINCT_KINDS.size).toBeGreaterThan(10);
    expect(CELL_MAP.test(`const x = { chat: 'refuse', advise: 'proposal', full: 'allow' };`)).toBe(true);
    expect(CELL_MAP.test(`const x = { chat: 'a', advise: 'b', full: 'c' };`)).toBe(false);
    expect(CLASS_COVERS_MAP.test(`const m = { O3: ['grant'], O1: [] };`)).toBe(true);
    expect(hasKindList(`export const K = ['drop-request', 'close-request', 'answer-item'];`)).toBe(true);
    expect(hasKindList(`const K = ['drop-request', 'read', 'acknowledge'];`)).toBe(false);
    expect(CEILING_VALUE.test(`const G = { relay: { perProgramme: 6, all: 30 } };`)).toBe(true);
    expect(CEILING_VALUE.test(`const G = { 'own-record': { perProgramme: null, all: 60 } };`)).toBe(true);
    expect(CEILING_VALUE.test(`const G = { relay: { all: 30, perProgramme: 6 } };`)).toBe(true);
    expect(CEILING_VALUE.test(`const G = { 'own-record': { all: 60, perProgramme: null } };`)).toBe(true);
    expect(CEILING_VALUE.test('if (count.all >= ceiling.all && ceiling.perProgramme !== null)')).toBe(false);
    expect(CEILING_VALUE.test('if (ceiling.perProgramme !== null && count.all >= ceiling.all)')).toBe(false);
    expect(hasCellWordMap(`const W = {\n  allow: 'a',\n  refuse: 'b',\n  proposal: 'c',\n  armed: 'd',\n  'by-grant': 'e',\n};`)).toBe(true);
    expect(hasCellWordMap(`const W = { refuse: 'b', proposal: 'c', armed: 'd', 'by-grant': 'e' };`)).toBe(false);
    expect(hasCellWordMap(`if (cell === 'by-grant') return;`)).toBe(false);
  });
  it('only the catalogue spells a group\'s ceiling values (the plan\'s one home for Table 5, review 4135 F3)', () => {
    expect(holders(CEILING_VALUE)).toEqual([CATALOGUE_HOME]);
  });
  it('only the catalogue spells the map of the five cell words (review 4135 F3)', () => {
    expect(ALL.filter((f) => hasCellWordMap(code(f))).map(rel).sort()).toEqual([CATALOGUE_HOME]);
  });
  it('only the catalogue spells a cell map at chat, advise and full', () => {
    expect(holders(CELL_MAP)).toEqual([CATALOGUE_HOME]);
  });
  it('only the catalogue maps class words to covers', () => {
    expect(holders(CLASS_COVERS_MAP)).toEqual([CATALOGUE_HOME]);
  });
  it('no file spells a list of act kinds (the catalogue derives its list from its map)', () => {
    expect(ALL.filter((f) => hasKindList(code(f))).map(rel).sort()).toEqual([]);
  });
});

// The closed list of what is and is not an ask has one home (collaboration spec 2026-12-01 §4.2, red case 8; plan
// `2026-12-04-overlord-collab-ask-list.md` Task 1): the skill text, the decision procedure and the console point at
// `shared/overlord.ts` and never copy its wording. Each not-an-ask text, and each class's text, O1 to O8 (review 4907 A6),
// is searched in the tracked text of every root a copy could hide in, prose included (a skill file is prose). Whitespace is
// folded, so a copy wrapped across lines is still found. The collaboration spec defines the list, so it is its source, not a
// copy; it is named by its full path (review 4907 A4), so a copy in any other spec is found.
const ASK_LIST_ROOTS = ['ccd', 'server/src', 'pwa/src', 'shared', 'docs'];
const ASK_LIST_SOURCE = 'docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md';
const fold = (t: string): string => t.replace(/\s+/g, ' ');
const ASK_LIST_TEXTS: readonly string[] = [...NOT_AN_ASK_CODES.map(notAnAskText), ...STATED_CLASSES.map(statedClassText)].map(fold);
const askListFiles = (): string[] => {
  const r = spawnSync('git', ['ls-files', '-z', '--', ...ASK_LIST_ROOTS], { cwd: ccrcRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`);
  return r.stdout.split('\0').filter((f) => f !== '' && f !== CATALOGUE_HOME && f !== ASK_LIST_SOURCE);
};
/** The list texts a file's text copies. */
const askListCopies =(text: string): string[] => {
  const t = fold(text);
  return ASK_LIST_TEXTS.filter((n) => t.includes(n));
};
/** The copies that predate the list (review 4907 A6), each by file and text. O1 to O6 were D-8126's classes before this list
 *  took them: the designs and plans that defined them, the coordinator's clause 21 (pinned verbatim) and the Overlord's
 *  constitution (R1) still carry their words, and the delegated rulings spec cites two. MAY ONLY SHRINK: a new copy, in any
 *  file or of any other text, reds the case below, and an entry whose copy has gone reds the control. */
const ASK_LIST_KNOWN_COPIES: Readonly<Record<string, readonly string[]>> = {
  'ccd/coordinator-skill/SKILL.md': ['O2', 'O3', 'O4'],
  'ccd/lib/overlord-constitution.md': ['O2', 'O4'],
  'docs/superpowers/plans/2026-11-09-coordinator-autonomy-default.md': ['O2', 'O4'],
  'docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-catalogue.md': ['O2', 'O3', 'O4', 'O5', 'O6'],
  'docs/superpowers/research/2026-11-10-overlord-model-check/round-three-accounts-privacy/REPORT.md': ['O5'],
  'docs/superpowers/specs/2026-11-09-coordinator-autonomy-default-design.md': ['O2', 'O3', 'O4', 'O5', 'O6'],
  'docs/superpowers/specs/2026-11-09-overlord-design.md': ['O2', 'O4', 'O5'],
  'docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md': ['N8', 'O6'],
  // Not a new copy: the README's "brought it to you" sentence, which the scan never read at the root, moved unchanged
  // into the manual under docs/ (spec 2026-12-09-readme-rewrite-design.md §2.1).
  [MANUAL_PATH]: ['O2', 'O6'],
};
const knownCopyText = (code: string): string =>
  fold(NOT_AN_ASK_CODES.includes(code as never) ? notAnAskText(code as never) : statedClassText(code as never));

describe('one home for the ask list (collaboration spec §4.2, red case 8)', () => {
  it('CONTROL: the texts were read, the scan sees the skill file, and a copy in a skill-shaped string is found', () => {
    expect(ASK_LIST_TEXTS).toHaveLength(NOT_AN_ASK_CODES.length + STATED_CLASSES.length);
    // The stated none (D-9355) has its text in the list too, so no file may copy it either: one home.
    expect(STATED_CLASSES).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'none']);
    expect(ASK_LIST_TEXTS).toContain(fold(statedClassText('none')));
    for (const t of ASK_LIST_TEXTS) expect(t.length).toBeGreaterThan(10);
    const files = askListFiles();
    expect(files).toContain('ccd/coordinator-skill/SKILL.md');
    expect(files).toContain('docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md');
    expect(files).not.toContain(CATALOGUE_HOME);
    expect(files).not.toContain(ASK_LIST_SOURCE);
    const skill = `25. Never ask the operator about\n${notAnAskText('N4').replace(/ /g, '\n  ')}; rule it yourself.`;
    expect(askListCopies(skill)).toEqual([fold(notAnAskText('N4'))]);
    expect(askListCopies('N4 is a case you rule yourself (shared/overlord.ts).')).toEqual([]);
    // A class the first guard did not read (O2 to O6) is found too, in the console's words module as anywhere.
    expect(askListCopies(`const O5_WORDS = '${overlordClassText('O5')}';`)).toEqual([fold(overlordClassText('O5'))]);
  });
  it('CONTROL: every known copy still stands, so the list only shrinks', () => {
    for (const [f, codes] of Object.entries(ASK_LIST_KNOWN_COPIES)) {
      const copies = askListCopies(readFileSync(path.join(ccrcRoot, f), 'utf8'));
      for (const c of codes) expect(copies, `${f}: ${c}`).toContain(knownCopyText(c));
    }
  });
  it('no tracked file outside shared/overlord.ts and the collaboration spec copies a list text, beyond the known copies', () => {
    const out: string[] = [];
    for (const f of askListFiles()) {
      let text: string;
      try { text = readFileSync(path.join(ccrcRoot, f), 'utf8'); } catch { continue; }
      if (text.includes('\0')) continue;
      const known = new Set((ASK_LIST_KNOWN_COPIES[f] ?? []).map(knownCopyText));
      for (const c of askListCopies(text)) if (!known.has(c)) out.push(`${f}: ${c}`);
    }
    expect(out).toEqual([]);
  });
});
