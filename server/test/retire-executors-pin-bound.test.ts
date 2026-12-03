// The retire-executors pin keeps its step loops split, one case per row (wave 305).
//
// `retire-executors-pin.test.ts` drives every step row of three reasons' ladders. Its loops used to run all the
// rows of one ladder inside ONE case, under the suite's 20 s default case timeout: the temp-orphan notify case took
// 4.1 s alone and timed out on two unrelated pull requests on a loaded CI shard, and the file's other loops took 2.6 s
// to 6.3 s each. Each row is now its own case, so a case's cost is one rig and one run, and no loaded shard can
// carry it past its bound.
//
// This is a reading of the pin file's text, and it reads no other thing: it fails when a looping case there goes back
// to a `for` over a step or pair list, and when a split case loses its `it.each` over its source. A guard is proved by a
// red suite: the mutation rows of the pull request that added this file put each loop back and measured this red.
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

describe('the retire-executors pin: one case per step row', () => {
  it.each(SPLIT)('%s runs as an it.each, titled %s', (source, title) => {
    const head = new RegExp(`^\\s*it\\.each\\(${escape(source)}[^\\n]*?\\)\\('${escape(title)}`, 'm');
    expect(PIN, `the case "${title}" must be an it.each over ${source}, one case per row`).toMatch(head);
  });

  it('no case loops a step list or a pair list inside its body', () => {
    const loops = PIN.split('\n').filter((l) => /\bfor \((?:const|let) [^)]*\bof (?:COLLECT|CHILD|EXPIRY)_(?:STEPS|PAIRS)\b/.test(l));
    expect(loops, 'a looping case runs every row under one case timeout; make it an it.each').toEqual([]);
  });

  it('the acted outcome of a split loop is a case of its own', () => {
    for (const stem of ACTED) expect(PIN, stem).toContain(stem);
  });
});
