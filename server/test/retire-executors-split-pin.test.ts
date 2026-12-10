// The retire-executors pin keeps its step loops split, one case per row (wave 305).
//
// `retire-executors-pin.test.ts` drives every step row of three reasons' ladders. Its loops used to run all the
// rows of one ladder inside ONE case, under the suite's 20 s default case timeout: the temp-orphan notify case took
// 4.1 s alone and timed out on two unrelated pull requests on a loaded CI shard, and the file's other loops took 2.6 s
// to 6.3 s each. Each row is now its own case, so a case's cost is one rig and one run, and no loaded shard can
// carry it past its bound.
//
// This is a reading of the pin file's text, and it reads no other thing. It fails when a split case loses its `it.each`
// over its source; when a case loops one of the six named step and pair lists (`COLLECT_`, `CHILD_` and `EXPIRY_`, each
// `_STEPS` or `_PAIRS`) with a `for` again; and when a split table gains or loses a row without its count here moving with
// it, so a dropped row, which would quietly run one case fewer, is red. It does not refuse every loop: four cases still
// loop a short local list of step pairs named `pairs` (1.2 to 2.5 s each, far under the bound) and one loops `judged`;
// those were left as they were (review 4752 F2).
//
// Its name ends `-pin.test.ts` so the fast pull-request plan runs it as a guard suite (`.github/ci/fast-plan.mjs`,
// GUARD_TESTS): it imports nothing from the file it pins, so vitest's import graph never relates the two, and under its
// first name a pull request that changed only the pin file left it to the merge queue (review 4752 F1). A guard is proved
// by a red suite: the mutation rows of the pull requests that added and renamed this file put each loop back, and dropped
// a row from each table, and measured this red.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PIN = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'retire-executors-pin.test.ts'), 'utf8');
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each case that was one loop, as the `it.each` source it now runs over and the start of its title. */
const SPLIT: ReadonlyArray<readonly [string, string]> = [
  ['COLLECT_STEPS.map', 'temp-orphan: the executor calls notify zero times — step row %s'],
  ['COLLECT_STEPS.filter', 'temp-orphan: every other outcome clears nothing — step row %s'],
  ['EXPIRY_STEPS.map', 'archive-expired: the executor calls notify zero times — step row %s'],
  ['CHILD_STEPS.map', 'child-spent: the mail is cancelled on no other outcome — step row %s'],
  ['JUDGED', 'child-spent: the mail is cancelled on no other outcome — judged read %s'],
  ['OTHER_OUTCOMES', 'child-spent: the mail is cancelled on no other outcome — %s'],
  ['COLLECT_PAIRS.map', 'temp-orphan: a pair standing together answers the earlier step — %s'],
  ['CHILD_PAIRS.map', 'child-spent: a pair standing together answers the earlier step — %s'],
];

/** The final `acted` assertion of a split loop, kept as a case of its own. */
const ACTED: readonly string[] = [
  "it('temp-orphan: the executor calls notify zero times when it acts",
  "it('temp-orphan: the acted outcome clears nothing",
  "it('archive-expired: the executor calls notify zero times when it acts",
];

/** The rows of the table `name` declares in the pin file, as lines. A pair table is one line (`= [[1, 3], [3, 4]];`), so
 *  its rows are its pairs; any other table opens on a line ending `= [` and closes on `];` at the declaration's own indent,
 *  and a row is a line two spaces further in that opens with `[` or `{` (a row's continuation lines sit deeper). Empty when
 *  the table is not found, which every count below reads as a dropped table. */
function tableRows(name: string): string[] {
  const lines = PIN.split('\n');
  const at = lines.findIndex((l) => new RegExp(`^\\s*const ${name}\\b`).test(l));
  if (at === -1) return [];
  const indent = /^\s*/.exec(lines[at]!)![0];
  if (/= \[\[.*\];$/.test(lines[at]!)) return lines[at]!.match(/\[\d+, \d+\]/g) ?? [];
  let open = at;
  while (open < lines.length && !lines[open]!.trimEnd().endsWith('= [')) open++;
  const rows: string[] = [];
  let row = -1;
  for (let i = open + 1; i < lines.length && lines[i] !== `${indent}];`; i++) {
    if (new RegExp(`^${indent}  [[{]`).test(lines[i]!)) { rows.push(lines[i]!); row = rows.length - 1; }
    else if (row !== -1) rows[row] += `\n${lines[i]!}`;
  }
  return rows;
}

/** How many rows each split source runs over, as the pin file has them today (measured at the rename). A row added or
 *  dropped moves its count: change the number here in the same commit, on purpose. `COLLECT_STEPS` has 19 rows (the pull
 *  request that split the loops said 18 in its description; the table had 19 then too). */
const ROWS: ReadonlyArray<readonly [string, number]> = [
  ['COLLECT_STEPS', 19],
  ['EXPIRY_STEPS', 15],
  ['CHILD_STEPS', 18],
  ['JUDGED', 5],
  ['OTHER_OUTCOMES', 7],
  ['COLLECT_PAIRS', 9],
  ['CHILD_PAIRS', 10],
];
/** The rows of `COLLECT_STEPS` that clear nothing, which the `.filter` source runs over. */
const COLLECT_CLEARS_NOTHING = 12;

describe('the retire-executors pin: one case per step row', () => {
  it.each(SPLIT)('%s runs as an it.each, titled %s', (source, title) => {
    const head = new RegExp(`^\\s*it\\.each\\(${escape(source)}[^\\n]*?\\)\\('${escape(title)}`, 'm');
    expect(PIN, `the case "${title}" must be an it.each over ${source}, one case per row`).toMatch(head);
  });

  it('no case loops one of the six named step or pair lists with a for (local pair lists are not read)', () => {
    const loops = PIN.split('\n').filter((l) => /\bfor \((?:const|let) [^)]*\bof (?:COLLECT|CHILD|EXPIRY)_(?:STEPS|PAIRS)\b/.test(l));
    expect(loops, 'a looping case runs every row under one case timeout; make it an it.each').toEqual([]);
  });

  it('the acted outcome of a split loop is a case of its own', () => {
    for (const stem of ACTED) expect(PIN, stem).toContain(stem);
  });
});

describe('the retire-executors pin: every split table keeps its rows (review 4752)', () => {
  it('names every table a split source runs over', () => {
    const tables = new Set(SPLIT.map(([source]) => source.split('.')[0]!));
    expect([...tables].sort()).toEqual(ROWS.map(([name]) => name).sort());
  });

  it.each(ROWS)('%s has %i rows', (name, count) => {
    expect(tableRows(name), `${name}: a row was added or dropped; move its count here on purpose`).toHaveLength(count);
  });

  it(`COLLECT_STEPS has ${COLLECT_CLEARS_NOTHING} rows that clear nothing, the .filter source's rows`, () => {
    const empty = tableRows('COLLECT_STEPS').filter((row) => /\bclears: \[\]/.test(row));
    expect(empty).toHaveLength(COLLECT_CLEARS_NOTHING);
  });
});
