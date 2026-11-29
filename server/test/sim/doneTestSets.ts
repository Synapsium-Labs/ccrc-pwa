// Overlord W2 done tests A (plan w2-done-tests.md Task A3, Step 4; the floors rule is D-8217's): the mutants of
// `parseDoneTest` and `targetVerdict`, each run against the cases in `../doneTestCases.ts`. The plan's named mutants come
// first (swap rows 7 and 9, a failed run read as pending, `checking` read as passed, no `openedAt` filter on the lineage,
// an unknown run state read as open, a duplicate accepted, no measured-predicate check); the rest hold the other rows.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet } from './mutate.js';
import {
  doneTestVerdictCases, laneMoveOfCases, parseDoneTestCases, readDoneTestCases, requestAnswerCases, targetVerdictCases,
  type DoneTestDeciders, type DoneTestReaderModule,
} from '../doneTestCases.js';
import {
  dependencyMoveCases, followOnAdmitCases, followOnCandidatesCases, parentMoveCases, type FollowOnDeciders,
} from '../requestFollowOnCases.js';
import { requestMeasuresCases, type MeasuresDeciders } from '../requestMeasuresCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DECIDER_TS = path.join(ROOT, 'server/src/coord/doneTests.ts');

export const PARSE_DONE_TEST_KEY = 'server/src/coord/doneTests.ts#parseDoneTest';
export const TARGET_VERDICT_KEY = 'server/src/coord/doneTests.ts#targetVerdict';

export const PARSE_DONE_TEST_SET: MutantSet<DoneTestDeciders> = {
  modulePath: DECIDER_TS,
  suite: parseDoneTestCases,
  mutants: [
    { id: 'DT-PARSE-1', old: "if (new Set(words).size !== words.length) return { ok: false, why: 'duplicate' };", new: '' },
    { id: 'DT-PARSE-2', old: "if (!words.some((p) => (MEASURED_PREDICATES as readonly string[]).includes(p))) return { ok: false, why: 'no-measured-predicate' };", new: '' },
    { id: 'DT-PARSE-3', old: "if (!Array.isArray(v)) return { ok: false, why: 'not-a-list' };", new: "if (!Array.isArray(v)) return { ok: false, why: 'empty' };" },
    { id: 'DT-PARSE-4', old: "if (v.length === 0) return { ok: false, why: 'empty' };", new: '' },
    { id: 'DT-PARSE-5', old: 'if (v.length > DONE_TEST_BOUNDS.entries)', new: 'if (v.length > DONE_TEST_BOUNDS.entries + 1)' },
    { id: 'DT-PARSE-6', old: "if (keys.length !== 1 || keys[0] !== 'predicate') return null;", new: "if (!keys.includes('predicate')) return null;" },
    { id: 'DT-PARSE-7', old: 'return isPredicate(p) ? p : null;', new: 'return typeof p === \'string\' ? p as DonePredicate : null;' },
    { id: 'DT-PARSE-8', old: "if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;", new: "if (typeof v !== 'object' || v === null) return null;" },
    { id: 'DT-PARSE-9', old: 'return { ok: true, test: words.map((predicate) => ({ predicate })) };', new: 'return { ok: true, test: v as DoneTest };' },
    { id: 'DT-PARSE-10', old: "if (v.length > DONE_TEST_BOUNDS.entries) return { ok: false, why: 'too-many' };\n  const words", new: "const words" },
  ],
};

export const TARGET_VERDICT_SET: MutantSet<DoneTestDeciders> = {
  modulePath: DECIDER_TS,
  suite: targetVerdictCases,
  mutants: [
    // The plan's named mutants.
    { id: 'DT-TV-1', old: "if (c.kind === 'none') return unmeasurable('no-close-record');\n  return c.merged", new: "if (c.kind === 'none') return passed('pr-none');\n  return c.merged" },
    { id: 'DT-TV-2', old: "if (r.state === 'failed') return ended(failedEvidence(r.closeDetail));\n  const c = closePrOf(r.closePr);\n  if (c.kind === 'bad') return unmeasurable('close-record-unreadable');\n  if (c.kind === 'none')", new: "if (r.state === 'failed') return pending('failed');\n  const c = closePrOf(r.closePr);\n  if (c.kind === 'bad') return unmeasurable('close-record-unreadable');\n  if (c.kind === 'none')" },
    { id: 'DT-TV-3', old: "if (s === 'done') return passed", new: "if (s === 'done' || s === 'checking') return passed" },
    { id: 'DT-TV-4', old: 'if (n === pr && recordedAt >= from) named = true;', new: 'if (n === pr) named = true;' },
    { id: 'DT-TV-5', old: "if (!isRunState(r.state)) return unmeasurable('state-unknown');", new: '' },
    // The other rows.
    { id: 'DT-TV-6', old: 'if (facts.kind === \'threw\') return unmeasured(facts.why);', new: 'if (facts.kind === \'threw\') return unmeasurable(facts.why);' },
    { id: 'DT-TV-7', old: "if (facts.run === 'absent') return unmeasurable('no-such-row');", new: "if (facts.run === 'absent') return pending('no-such-row');" },
    { id: 'DT-TV-8', old: "if (facts.run === 'unreadable') return unmeasurable('run-unreadable');", new: "if (facts.run === 'unreadable') return unmeasurable('no-such-row');" },
    { id: 'DT-TV-9', old: "if (facts.item === 'absent') return unmeasurable('no-such-row');", new: "if (facts.item === 'absent') return ended('no-such-row');" },
    { id: 'DT-TV-10', old: "if (!isItemState(s)) return unmeasurable('state-unknown');", new: '' },
    { id: 'DT-TV-11', old: "if (s === 'dismissed' || s === 'withdrawn') return ended(s);", new: "if (s === 'dismissed') return ended(s);" },
    { id: 'DT-TV-12', old: "return c.merged ? passed(`pr-${c.pr}`) : ended(`pr-${c.pr}-not-merged`);", new: 'return passed(`pr-${c.pr}`);' },
    { id: 'DT-TV-13', old: "if (c.kind === 'bad') return unmeasurable('close-record-unreadable');\n  if (c.kind === 'none') return unmeasurable('no-close-record');", new: "if (c.kind !== 'ok') return unmeasurable('no-close-record');" },
    { id: 'DT-TV-14', old: "if (c.kind === 'ok' && c.pr === pr) return", new: "if (c.kind === 'ok') return" },
    { id: 'DT-TV-15', old: "return unmeasurable(named ? 'lineage-unattributed' : 'not-this-runs-pr');", new: "return named ? passed(`pr-${pr}`) : unmeasurable('not-this-runs-pr');" },
    { id: 'DT-TV-16', old: "return unmeasurable(named ? 'lineage-unattributed' : 'not-this-runs-pr');", new: "return unmeasurable(named ? 'not-this-runs-pr' : 'lineage-unattributed');" },
    { id: 'DT-TV-17', old: "if (named === 'bad') return unmeasurable('lineage-unreadable');", new: "if (named === 'bad') return unmeasurable('not-this-runs-pr');" },
    { id: 'DT-TV-18', old: "if (r.kind !== 'work') return unmeasurable('facts-mismatch');\n", new: '' },
    { id: 'DT-TV-19', old: 'const from = Math.floor(openedAt / 1000);', new: 'const from = openedAt;' },
    { id: 'DT-TV-20', old: "if (reviews.some((v) => !isTerminal(v.state))) return pending", new: "if (reviews.some((v) => v.state === 'working')) return pending" },
    { id: 'DT-TV-21', old: "if (reviews.some((v) => v.state === 'done')) return unmeasurable('verdict-not-recorded');", new: "if (reviews.some((v) => v.state === 'done')) return passed('review');" },
    { id: 'DT-TV-22', old: "if (reviews === undefined) return unmeasurable('reviews-unread');", new: "if (reviews === undefined) return pending('reviews-unread');" },
    { id: 'DT-TV-23', old: "if (reviews.some((v) => !isRunState(v.state))) return unmeasurable('state-unknown');", new: '' },
    { id: 'DT-TV-24', old: "if (!isTerminal(r.state)) return pending(`run-${id}-${r.state}`);\n  if (r.state === 'failed')", new: "if (r.state !== 'done' && r.state !== 'failed') return pending('open');\n  if (r.state === 'failed')" },
    { id: 'DT-TV-25', old: "if (!isPr(pr) || typeof merged !== 'boolean'", new: "if (typeof merged !== 'boolean'" },
    { id: 'DT-TV-26', old: "|| typeof head !== 'string' || !isHead40(head)) return { kind: 'bad' };", new: ') return { kind: \'bad\' };' },
    { id: 'DT-TV-27', old: "if (typeof n !== 'number' || typeof recordedAt !== 'number') return 'bad';", new: '' },
    { id: 'DT-TV-28', old: "/^[a-z][a-z0-9-]*/.exec(detail)?.[0]) ?? 'failed';", new: "null) ?? 'failed';" },
    { id: 'DT-TV-29', old: "if (facts.kind !== 'item') return unmeasurable('facts-mismatch');", new: '' },
    { id: 'DT-TV-30', old: "  if (r.state === 'failed') return ended(failedEvidence(r.closeDetail));\n  if (reviews === undefined)", new: '  if (reviews === undefined)' },
    { id: 'DT-TV-31', old: "if (r.kind !== 'work')", new: "if (r.kind === 'review')" },
  ],
};

// Done tests B (Tasks B1, B2 and B5): `doneTestVerdict`, the four follow-on deciders and the request measures, each against
// the cases its oracle wrote from the plan's tables without opening the decider. The plan's named mutants come first in each.
export const DONE_TEST_VERDICT_KEY = 'server/src/coord/doneTests.ts#doneTestVerdict';
export const DONE_TEST_VERDICT_SET: MutantSet<DoneTestDeciders> = {
  modulePath: DECIDER_TS,
  suite: doneTestVerdictCases,
  mutants: [
    // The plan's: unmeasured read as pending, the lane closing with nothing passed, an ended answer counted as passed.
    { id: 'DT-DV-1', old: "if (words.includes('unmeasured')) return 'hold';", new: '' },
    { id: 'DT-DV-2', old: "return ask === 'door' ? 'close-unverified' : 'none';", new: "return 'close-unverified';" },
    { id: 'DT-DV-3', old: "(a.kind === 'ended' ? 'pending' : a.kind)", new: "(a.kind === 'ended' ? 'passed' : a.kind)" },
    // The other rows.
    { id: 'DT-DV-4', old: "if (answers.length !== test.test.length) return 'hold';", new: '' },
    { id: 'DT-DV-5', old: "if (!test.ok) return 'none';", new: "if (!test.ok) return 'hold';" },
    { id: 'DT-DV-6', old: "if (words.includes('pending')) return 'none';", new: '' },
    { id: 'DT-DV-7', old: "if (words.includes('passed')) return 'close-unverified';", new: '' },
    { id: 'DT-DV-8', old: "if (words.every((w) => w === 'passed')) return 'close';", new: "if (words.includes('passed')) return 'close';" },
    { id: 'DT-DV-9', old: "(a.kind === 'ended' ? 'pending' : a.kind)", new: 'a.kind' },
    { id: 'DT-DV-10', old: "return ask === 'door' ? 'close-unverified' : 'none';", new: "return ask === 'door' ? 'none' : 'close-unverified';" },
  ],
};

// Stage 2: a request's answer over its linked rows, and the lane's move on a verdict.
export const REQUEST_ANSWER_KEY = 'server/src/coord/doneTests.ts#requestAnswer';
export const REQUEST_ANSWER_SET: MutantSet<DoneTestDeciders> = {
  modulePath: DECIDER_TS,
  suite: requestAnswerCases,
  mutants: [
    // The plan's (Task B1): read unmeasured as pending, count an ended run as passed, count a modification whose PR has not merged.
    { id: 'DT-RA-1', old: 'if (held !== undefined) return held;', new: "if (held !== undefined) return pending('held');" },
    { id: 'DT-RA-2', old: "const won = as.find((a) => a.kind === 'passed');", new: "const won = as.find((a) => a.kind === 'passed' || a.kind === 'ended');" },
    { id: 'DT-RA-3', old: 'const counted = read.mods.find((m) => m.pr === null || m.mergedAt !== null);', new: 'const counted = read.mods[0];' },
    // The other rows.
    { id: 'DT-RA-4', old: "if (predicate === 'operator-confirms') return unmeasurable('no-linked-item');", new: '' },
    { id: 'DT-RA-5', old: "if (read.kind === 'threw') return unmeasured(read.why);", new: "if (read.kind === 'threw') return pending(read.why);" },
    { id: 'DT-RA-6', old: "if (read.kind === 'no-owner') return pending('no-owner');", new: "if (read.kind === 'no-owner') return unmeasurable('no-owner');" },
    { id: 'DT-RA-7', old: "if (predicate === 'pr-merged' && won !== undefined) return won;", new: '' },
    { id: 'DT-RA-8', old: 'if (won !== undefined && open.length === 0) return won;', new: 'if (won !== undefined) return won;' },
    { id: 'DT-RA-9', old: "if (as.length === 0) return pending('no-linked-run');", new: "if (as.length === 0) return passed('no-linked-run');" },
    { id: 'DT-RA-10', old: 'if (cannot !== undefined) return cannot;', new: '' },
    { id: 'DT-RA-11', old: "if (open.length > 0) return pending(joined([...open, ...as.filter((a) => a.kind === 'ended')]));", new: '' },
    { id: 'DT-RA-12', old: "if (read.kind !== 'runs') return unmeasurable('facts-mismatch');", new: '' },
  ],
};

export const LANE_MOVE_OF_KEY = 'server/src/coord/doneTests.ts#laneMoveOf';
export const LANE_MOVE_OF_SET: MutantSet<DoneTestDeciders> = {
  modulePath: DECIDER_TS,
  suite: laneMoveOfCases,
  mutants: [
    // The plan's (Task B3): let the lane move a request whose verdict is `hold`.
    { id: 'DT-LM-1', old: "if (verdict === 'close' && (state", new: "if ((verdict === 'close' || verdict === 'hold') && (state" },
    // The other rows.
    { id: 'DT-LM-2', old: "if (verdict === 'close-unverified' && state === 'in-progress')", new: "if (verdict === 'close-unverified')" },
    { id: 'DT-LM-3', old: "(state === 'in-progress' || state === 'done-unverified')) return 'close';", new: "state === 'in-progress') return 'close';" },
    { id: 'DT-LM-4', old: "if (verdict === 'close-unverified' && state === 'in-progress') return 'close-unverified';", new: '' },
  ],
};

const FOLLOW_ON_TS = path.join(ROOT, 'server/src/coord/requestFollowOn.ts');
export const FOLLOW_ON_CANDIDATES_KEY = 'server/src/coord/requestFollowOn.ts#followOnCandidates';
export const FOLLOW_ON_ADMIT_KEY = 'server/src/coord/requestFollowOn.ts#followOnAdmit';
export const PARENT_MOVE_KEY = 'server/src/coord/requestFollowOn.ts#parentMove';
export const DEPENDENCY_MOVE_KEY = 'server/src/coord/requestFollowOn.ts#dependencyMove';

export const FOLLOW_ON_CANDIDATES_SET: MutantSet<FollowOnDeciders> = {
  modulePath: FOLLOW_ON_TS,
  suite: followOnCandidatesCases,
  mutants: [
    { id: 'DT-FC-1', old: "if (moved.parentRequestId !== null) out.push({ id: moved.parentRequestId, ask: 'parent' });", new: '' },
    { id: 'DT-FC-2', old: "if (moved.isParent) out.push({ id: moved.id, ask: 'parent' });", new: '' },
    { id: 'DT-FC-3', old: "if (moved.to === 'blocked')", new: "if (moved.to === 'needs-you')" },
    { id: 'DT-FC-4', old: 'if (isTerminalRequestState(moved.to)) out.push', new: "if (moved.to === 'done') out.push" },
    { id: 'DT-FC-5', old: "out.push({ id: moved.id, ask: 'dependents' });", new: "out.push({ id: moved.id, ask: 'dependency' });" },
    {
      id: 'DT-FC-6',
      old: "if (moved.parentRequestId !== null) out.push({ id: moved.parentRequestId, ask: 'parent' });\n  if (moved.isParent) out.push({ id: moved.id, ask: 'parent' });",
      new: "if (moved.isParent) out.push({ id: moved.id, ask: 'parent' });\n  if (moved.parentRequestId !== null) out.push({ id: moved.parentRequestId, ask: 'parent' });",
    },
  ],
};

export const FOLLOW_ON_ADMIT_SET: MutantSet<FollowOnDeciders> = {
  modulePath: FOLLOW_ON_TS,
  suite: followOnAdmitCases,
  mutants: [
    { id: 'DT-FA-1', old: 'if (s.moves >= FOLLOW_ON_CAP)', new: 'if (s.moves > FOLLOW_ON_CAP)' },
    { id: 'DT-FA-2', old: "if (s.seen) return 'seen';", new: '' },
    {
      id: 'DT-FA-3',
      old: "if (s.moves >= FOLLOW_ON_CAP) return 'capped';\n  if (s.seen) return 'seen';",
      new: "if (s.seen) return 'seen';\n  if (s.moves >= FOLLOW_ON_CAP) return 'capped';",
    },
    { id: 'DT-FA-4', old: 'export const FOLLOW_ON_CAP = 16;', new: 'export const FOLLOW_ON_CAP = 17;' },
  ],
};

// Two mutants are left out on purpose, being equivalent: dropping the terminal clause of row 1 (rows 2 to 5 each ask for a
// state no terminal parent holds), and reading row 5 over every child rather than the counting ones (a child that does not
// count has ended, so it is never open).
export const PARENT_MOVE_SET: MutantSet<FollowOnDeciders> = {
  modulePath: FOLLOW_ON_TS,
  suite: parentMoveCases,
  mutants: [
    // The plan's: count a child that failed before the operator's answer.
    { id: 'DT-PM-1', old: '!(endedBadly(c.state) && c.endedAt !== null && p.answeredAt !== null && c.endedAt < p.answeredAt)', new: 'true' },
    // The other rows.
    { id: 'DT-PM-2', old: 'c.endedAt < p.answeredAt', new: 'c.endedAt <= p.answeredAt' },
    { id: 'DT-PM-3', old: 'if (isTerminalRequestState(p.state) || p.takenFrom !== null) return null;', new: 'if (isTerminalRequestState(p.state)) return null;' },
    { id: 'DT-PM-5', old: "&& leaves('needs-you', p.state)) return", new: "&& p.state !== 'needs-you') return" },
    { id: 'DT-PM-6', old: 'if (counting.length > 0 && counting.every', new: 'if (counting.every' },
    { id: 'DT-PM-7', old: "counting.every((c) => c.state === 'done')", new: "counting.every((c) => c.state !== 'failed')" },
    { id: 'DT-PM-8', old: "(p.state === 'in-progress' || answeredNeedsYou)) {", new: "p.state === 'in-progress') {" },
    { id: 'DT-PM-9', old: "const answeredNeedsYou = p.state === 'needs-you' && p.answered;", new: "const answeredNeedsYou = p.state === 'needs-you';" },
    { id: 'DT-PM-10', old: 'p.children.some((c) => c.routed)', new: 'p.children.length > 0' },
    { id: 'DT-PM-12', old: "const endedBadly = (s: RequestState): boolean => s === 'failed' || s === 'dropped';", new: "const endedBadly = (s: RequestState): boolean => s === 'failed';" },
    { id: 'DT-PM-13', old: "if (counting.some((c) => endedBadly(c.state)) && leaves('needs-you', p.state))", new: "if (p.children.some((c) => endedBadly(c.state)) && leaves('needs-you', p.state))" },
  ],
};

export const DEPENDENCY_MOVE_SET: MutantSet<FollowOnDeciders> = {
  modulePath: FOLLOW_ON_TS,
  suite: dependencyMoveCases,
  mutants: [
    // The plan's: read the programme's state column without its durable end.
    { id: 'DT-DM-1', old: 'if (t.live || t.openRuns !== 0) return null;', new: 'if (t.openRuns !== 0) return null;' },
    // The other rows.
    { id: 'DT-DM-2', old: 'if (t.live || t.openRuns !== 0) return null;', new: 'if (t.live) return null;' },
    { id: 'DT-DM-3', old: 'if (dependsOnKind(d.dependsOn) !== t.kind) return null;', new: '' },
    { id: 'DT-DM-4', old: "if (t.state === 'done') return UNBLOCK;\n    if (endedBadly", new: "if (t.state === 'done' || t.state === 'done-unverified') return UNBLOCK;\n    if (endedBadly" },
    { id: 'DT-DM-5', old: 'if (endedBadly(t.state)) return ENDED;', new: '' },
    { id: 'DT-DM-6', old: "if (t.state === 'abandoned') return ENDED;", new: '' },
    { id: 'DT-DM-7', old: "  if (t.state === 'done') return UNBLOCK;\n  if (t.state === 'abandoned')", new: "  if (t.state === 'abandoned')" },
    { id: 'DT-DM-8', old: "/^request:./.test(v) ? 'request'", new: "v.startsWith('request') ? 'request'" },
    { id: 'DT-DM-9', old: "/^programme:./.test(v) ? 'programme'", new: "v.startsWith('programme') ? 'programme'" },
    // Review 4306 A6: a bare prefix names no row, so the character after the colon is required.
    { id: 'DT-DM-10', old: "/^request:./.test(v)", new: "/^request:/.test(v)" },
    { id: 'DT-DM-11', old: "/^programme:./.test(v)", new: "/^programme:/.test(v)" },
  ],
};

const MEASURES_TS = path.join(ROOT, 'server/src/coord/requestMeasures.ts');
export const REQUEST_MEASURES_KEY = 'server/src/coord/requestMeasures.ts#requestMeasures';
export const REQUEST_MEASURES_SET: MutantSet<MeasuresDeciders> = {
  modulePath: MEASURES_TS,
  suite: requestMeasuresCases,
  mutants: [
    // The plan's: drop the counter from the read-back, count `close-unverified` as done.
    { id: 'DT-RM-1', old: "const READ_BACK_MOVES: readonly string[] = ['acknowledge', 'counter'];", new: "const READ_BACK_MOVES: readonly string[] = ['acknowledge'];" },
    { id: 'DT-RM-2', old: "if (ending.toState === 'done') done += 1;", new: "if (ending.toState === 'done' || ending.toState === 'done-unverified') done += 1;" },
    // The other rows.
    { id: 'DT-RM-3', old: 'const inWindow = (at: number): boolean => at >= from && at <= now;', new: 'const inWindow = (at: number): boolean => at > from && at <= now;' },
    { id: 'DT-RM-4', old: 'samples.push(Math.max(0, back.at - route.at));', new: 'samples.push(back.at - route.at);' },
    { id: 'DT-RM-5', old: 'const back = list.slice(routeAt + 1).find', new: 'const back = list.find' },
    { id: 'DT-RM-6', old: 'for (const m of [...moves].sort((a, b) => a.id - b.id)) {', new: 'for (const m of [...moves]) {' },
    { id: 'DT-RM-7', old: 'p85Ms: percentile(samples, 85)', new: 'p85Ms: percentile(samples, 90)' },
    { id: 'DT-RM-8', old: "if (m.move !== 'needs-you' || m.actorKind !== 'server') continue;", new: "if (m.move !== 'needs-you') continue;" },
    { id: 'DT-RM-9', old: "const ENDING_STATES: readonly RequestState[] = ['done', 'done-unverified', 'failed', 'dropped'];", new: "const ENDING_STATES: readonly RequestState[] = ['done', 'done-unverified', 'failed'];" },
    { id: 'DT-RM-10', old: "const readBack: Quantiles = samples.length === 0 ? { kind: 'no-data' }", new: "const readBack: Quantiles = samples.length < 0 ? { kind: 'no-data' }" },
    { id: 'DT-RM-11', old: '(of === 0 ? { kind: \'no-data\' }', new: '(of < 0 ? { kind: \'no-data\' }' },
    { id: 'DT-RM-12', old: 'if (back === undefined) awaiting += 1;', new: 'if (back === undefined) awaiting += 0;' },
    { id: 'DT-RM-13', old: 'if (route !== undefined && inWindow(route.at)) {', new: 'if (route !== undefined) {' },
    { id: 'DT-RM-14', old: 'if (ending !== undefined && inWindow(ending.at)) {', new: 'if (ending !== undefined) {' },
    { id: 'DT-RM-15', old: "declines: windowed.filter((m) => m.move === 'decline').length", new: "declines: moves.filter((m) => m.move === 'decline').length" },
    { id: 'DT-RM-16', old: "if (m.reason === null) unreasoned += 1;", new: "if (m.reason === null) unreasoned += 0;" },
    { id: 'DT-RM-17', old: 'medianMs: percentile(samples, 50)', new: 'medianMs: percentile(samples, 51)' },
  ],
};

// Review 4306 A7: the request reader reads only an owner's work runs that carry the request's id.
export const READ_DONE_TEST_KEY = 'server/src/coord/doneTestRead.ts#readDoneTest';
export const READ_DONE_TEST_SET: MutantSet<DoneTestReaderModule> = {
  modulePath: path.join(ROOT, 'server/src/coord/doneTestRead.ts'),
  suite: readDoneTestCases,
  mutants: [
    { id: 'DT-RD-1', old: ".filter((r) => r.kind === 'work')", new: '' },
  ],
};

export const DONE_TEST_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [PARSE_DONE_TEST_KEY]: PARSE_DONE_TEST_SET as MutantSet<never>,
  [TARGET_VERDICT_KEY]: TARGET_VERDICT_SET as MutantSet<never>,
  [DONE_TEST_VERDICT_KEY]: DONE_TEST_VERDICT_SET as MutantSet<never>,
  [FOLLOW_ON_CANDIDATES_KEY]: FOLLOW_ON_CANDIDATES_SET as MutantSet<never>,
  [FOLLOW_ON_ADMIT_KEY]: FOLLOW_ON_ADMIT_SET as MutantSet<never>,
  [PARENT_MOVE_KEY]: PARENT_MOVE_SET as MutantSet<never>,
  [DEPENDENCY_MOVE_KEY]: DEPENDENCY_MOVE_SET as MutantSet<never>,
  [REQUEST_MEASURES_KEY]: REQUEST_MEASURES_SET as MutantSet<never>,
  [REQUEST_ANSWER_KEY]: REQUEST_ANSWER_SET as MutantSet<never>,
  [LANE_MOVE_OF_KEY]: LANE_MOVE_OF_SET as MutantSet<never>,
  [READ_DONE_TEST_KEY]: READ_DONE_TEST_SET as MutantSet<never>,
};
