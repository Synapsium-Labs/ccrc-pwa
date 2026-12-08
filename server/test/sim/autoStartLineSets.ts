// The record's log line's mutant set (auto-start PR 4, review 4903 A4): `autoStartRecordLine` is its own function, so it has a key
// and a floor of its own, apart from `autoStartRecordOf`'s (D-8217's rule: one entry per decider, every floor 1). Its mutants
// R57 to R65 used to run inside the record's set; they now run here, against the record cases that call the line function. The
// cases are the record cases of `../overlordAutoStartCases.ts` selected by name, not copied. Registered in
// mutation-floors.test.ts's MUTANT_SETS, with a floor in mutation-floors.json.
import { AUTOSTART_RECORD_CASES, type AutoStartCase } from '../overlordAutoStartCases.js';
import type { Mutant, MutantSet } from './mutate.js';
import { KEY, setOf } from './autoStartSets.js';

/** The start of each record case that asks `autoStartRecordLine`, so the suite is exactly them. */
const LINE_CASE_STARTS: readonly string[] = [
  'a written record is worth one line on a first write',
  'a fold that stores `ceiling` over a stored `third` is worth a line',
  'a wait over a stored stop names the gate, then the stop',
  'a word other than `failed` over a stored stop names the stop',
  'a `failed` verdict over no stored stop stores the verdict',
];
export const AUTOSTART_LINE_CASES: readonly AutoStartCase[] = LINE_CASE_STARTS.map((start) => {
  const hit = AUTOSTART_RECORD_CASES.filter((c) => c.name.startsWith(start));
  if (hit.length !== 1) throw new Error(`autoStartLineSets: expected one record case starting "${start}", found ${hit.length}`);
  return hit[0]!;
});

const LINE: readonly Mutant[] = [
  { id: 'R57 a first write logs nothing', old: 'const same = was !== null && ', new: 'const same = was === null || ' },
  { id: 'R58 a new word logs nothing', old: 'was.lastOutcome === next.lastOutcome && ', new: '' },
  { id: 'R59 a new stop logs nothing', old: ' && was.counts.stopped === next.counts.stopped', new: '' },
  { id: 'R60 a wait on a new gate logs nothing', old: ' && was.gate === next.gate;', new: ';' },
  { id: 'R61 the probe time logs', old: 'if (same) return null;', new: 'if (same && was.probeAskedAt === next.probeAskedAt) return null;' },
  { id: 'R62 the line names no gate or stop', old: "return parts.length === 0 ? `${next.lastOutcome}` : `${next.lastOutcome} (${parts.join('; ')})`;", new: 'return `${next.lastOutcome}`;' },
  // Review 4903 (auto-start PR 3, Task 1): A1 the gate, then the stop; A3 a stop under any word.
  { id: 'R63 the stop is named before the gate', old: "[next.lastOutcome === 'waiting' ? next.gate : null, next.counts.stopped]", new: "[next.counts.stopped, next.lastOutcome === 'waiting' ? next.gate : null]" },
  { id: 'R64 the stop is dropped from the line', old: "next.lastOutcome === 'waiting' ? next.gate : null, next.counts.stopped]", new: "next.lastOutcome === 'waiting' ? next.gate : null]" },
  { id: 'R65 a gate is named under any word', old: "[next.lastOutcome === 'waiting' ? next.gate : null,", new: '[next.gate,' },
];

export const AUTOSTART_LINE_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [KEY('autoStartRecordLine')]: setOf(AUTOSTART_LINE_CASES, LINE) as MutantSet<never>,
};
