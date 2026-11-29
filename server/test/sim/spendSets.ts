// The spend deciders' mutant sets (Overlord W2 home requests A, plan `w2-home-requests.md` Task 2 Step 6; the floors rule is
// D-8217's): `spendOfRuns` and `overlordSpendOf`, each run against the cases of `../spendCases.ts` over the mutated copy of
// server/src/coord/spend.ts. Registered in mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json.
// S1 to S4 are the plan's named mutants (S3, "sum the coordinator's session", reads here as summing a run outside the work and
// review kinds: the summation sees runs, never a coordinator). One mutant is left out on purpose: widening the rows' filter to
// every run changes nothing, because a row is only ever looked up by a listed run's id (the moved code keeps the filter as it was).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERLORD_SPEND_CASES, SPEND_OF_RUNS_CASES, type SpendCase, type SpendModule } from '../spendCases.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const MODULE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/coord/spend.ts');
export const SPEND_OF_RUNS_KEY = 'server/src/coord/spend.ts#spendOfRuns';
export const OVERLORD_SPEND_OF_KEY = 'server/src/coord/spend.ts#overlordSpendOf';

const suiteOf = (cases: readonly SpendCase[]) =>
  (m: SpendModule): Record<string, SuiteCase> => Object.fromEntries(cases.map((c) => [c.name, () => c.run(m)]));

export const SPEND_OF_RUNS_SET: MutantSet<SpendModule> = {
  modulePath: MODULE,
  suite: suiteOf(SPEND_OF_RUNS_CASES),
  mutants: [
    // Moved with the summation from `portfolioSets.ts`'s PORTFOLIO_FOR_SET (forecasts B, Task 8, and its fix round 1 F1, F4),
    // under the same ids. The plan's S1 is P-FOR-W3, S2 P-FOR-W4 and S3 P-FOR-W12 (a run outside the spend kinds summed).
    { id: 'P-FOR-W2', old: "row.state === 'measured' && row.cost !== null) add(row.class, row.cost); else runsUnmeasured += 1;", new: "row.cost !== null) add(row.class, row.cost); else runsUnmeasured += 1;" },
    { id: 'P-FOR-W3', old: 'add(row.class, row.cost); else runsUnmeasured += 1;', new: 'add(row.class, row.cost); else add(null, 0);' },
    { id: 'P-FOR-W4', old: 'if (counted.has(l.sessionId)) continue;', new: '' },
    { id: 'P-FOR-W5', old: 'redispatched: l.redispatched,', new: 'redispatched: false,' },
    { id: 'P-FOR-W6', old: "v.state !== 'measured' || v.cost === null) { runsUnmeasured += 1; continue; }", new: "v.state !== 'measured' || v.cost === null) { continue; }" },
    { id: 'P-FOR-W7', old: 'if (!SPEND_KINDS.includes(r.kind) || !isOpenRun(r) || r.dispatchedAt === null) continue;', new: 'if (!isOpenRun(r) || r.dispatchedAt === null) continue;' },
    { id: 'P-FOR-W8', old: '|| !isOpenRun(r) || r.dispatchedAt === null) continue;', new: '|| !isOpenRun(r)) continue;' },
    { id: 'P-FOR-W9', old: 'resumed: l.resumed, clearedAt: l.clearedAt,', new: 'resumed: false, clearedAt: null,' },
    { id: 'P-FOR-W12', old: "if (!SPEND_KINDS.includes(r.kind) || isOpenRun(r)) continue;", new: 'if (isOpenRun(r)) continue;' },
    { id: 'P-FOR-W15', old: 'conversation: l.conversation }', new: "conversation: l.reading.kind === 'reading' ? l.reading.sidecarUuid : null }" },
    { id: 'P-FOR-W16', old: 'dispatchedAt: r.dispatchedAt, closedAt: now,', new: 'dispatchedAt: r.dispatchedAt, closedAt: r.dispatchedAt,' },
    { id: 'P-FOR-W18', old: 'let total: number | null = null,', new: 'let total: number | null = 0,' },
    // This piece's (S4 is the plan's: a stale reading summed).
    { id: 'S4 a stale reading summed', old: "v === null || v.state !== 'measured' || v.cost === null", new: "v === null || (v.cost === null && v.state !== 'outside')" },
    { id: 'S7 an open run with no live row skipped', old: "if (l === undefined || v === null || v.state !== 'measured' || v.cost === null) { runsUnmeasured += 1; continue; }", new: "if (l === undefined) continue;\n    if (v === null || v.state !== 'measured' || v.cost === null) { runsUnmeasured += 1; continue; }" },
    { id: 'S8 a null class not bucketed', old: "const k = cls ?? 'unknown';", new: "const k = cls ?? 'opus';" },
  ],
};

export const OVERLORD_SPEND_OF_SET: MutantSet<SpendModule> = {
  modulePath: MODULE,
  suite: suiteOf(OVERLORD_SPEND_CASES),
  mutants: [
    { id: 'O1 an unread designation is unbound', old: "return { kind: 'unmeasured', why: 'designation-unmeasured' };", new: "return { kind: 'unmeasured', why: 'unbound' };" },
    { id: 'O2 no reading is stale', old: "if (reading.kind === 'none') return { kind: 'unmeasured', why: 'absent' };", new: "if (reading.kind === 'none') return { kind: 'unmeasured', why: 'stale' };" },
    { id: 'O3 unreadable is not-ready', old: "if (reading.kind === 'unreadable') return { kind: 'unmeasured', why: 'unreadable' };", new: "if (reading.kind === 'unreadable') return { kind: 'unmeasured', why: 'not-ready' };" },
    { id: 'O4 not-ready is unreadable', old: "if (reading.kind === 'not-ready') return { kind: 'unmeasured', why: 'not-ready' };", new: "if (reading.kind === 'not-ready') return { kind: 'unmeasured', why: 'unreadable' };" },
    { id: 'O5 a stale reading is measured', old: "if (v.state !== 'measured' || v.cost === null) return { kind: 'unmeasured', why: 'stale' };", new: "if (v.state !== 'measured' && reading.cost === null) return { kind: 'unmeasured', why: 'stale' };\n  if (v.cost === null) return { kind: 'measured', cost: reading.cost ?? 0, byClass: {}, at: reading.readAt, scope: 'generation' };" },
    { id: 'O6 a costless reading is stale', old: "if (v.state === 'absent') return { kind: 'unmeasured', why: 'absent' };", new: '' },
    { id: 'O7 a window from the reading', old: 'dispatchedAt: 0, closedAt: reading.readAt,', new: 'dispatchedAt: reading.readAt + 1, closedAt: reading.readAt,' },
    { id: 'O8 the conversation not checked', old: 'conversation: reading.conversationUuid }, reading);', new: 'conversation: reading.sidecarUuid }, { ...reading, conversationUuid: reading.sidecarUuid });' },
    { id: 'O9 a null class not bucketed', old: "byClass: { [v.class ?? 'unknown']: v.cost }", new: "byClass: { [v.class ?? 'opus']: v.cost }" },
    { id: 'O10 the time is the server clock', old: 'at: reading.readAt, scope', new: 'at: 0, scope' },
  ],
};

export const SPEND_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [SPEND_OF_RUNS_KEY]: SPEND_OF_RUNS_SET as MutantSet<never>,
  [OVERLORD_SPEND_OF_KEY]: OVERLORD_SPEND_OF_SET as MutantSet<never>,
};
