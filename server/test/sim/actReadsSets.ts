// The act read's deciders' mutant sets (Overlord W2, act reads A, Tasks A3 and A4). The cases are `actReadsCases.ts`;
// `mutation-floors.test.ts` runs each set against its textual mutants (D-8217's every-run floors).
// Left out on purpose, as equivalent: `callsFor`'s `calls.filter((c) => c.class === 'big')` before `operatorCallRows`. Dropping it
// changes nothing, because `callIsForOperator` and `callClearedAt` each answer a non-big call as outside the group; the filter
// only saves the sort a pass over rows it would drop.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet, SuiteCase } from './mutate.js';
import {
  actCallClearedAtCases, actIsCallForOperatorCases, actReadArmCases, actReadProjectionCases, actViewOfCases, callsForCases,
  overlordCallViewOfCases, type CallsForModule, type ViewsModule,
} from '../actReadsCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWS_KEY = 'server/src/coord/overlordActViews.ts';
const CALLS_KEY = 'server/src/coord/callsFor.ts';

const views = (cases: (m: ViewsModule) => Record<string, SuiteCase>, mutants: MutantSet<ViewsModule>['mutants']): MutantSet<ViewsModule> =>
  ({ modulePath: path.join(ROOT, VIEWS_KEY), mutants, suite: cases });

const ARM_SET = views(actReadArmCases, [
  { id: 'R1 the arm chosen by sign-in, not the token', old: "if (c.token === 'ok') return 'coordinator';", new: "if (c.authEnabled) return 'coordinator';" },
  { id: 'R2 a bad token is no token', old: "  if (c.token === 'bad') return 'unauthenticated';\n", new: '' },
  { id: 'R3 an unconfigured server refuses every caller', old: "if (c.token === 'bad') return 'unauthenticated';", new: "if (c.token === 'bad' || c.token === 'unconfigured') return 'unauthenticated';" },
  { id: 'R4 the session ignored when armed', old: "return !c.authEnabled || c.session ? 'console' : 'unauthenticated';", new: "return !c.authEnabled ? 'console' : 'unauthenticated';" },
  { id: 'R5 an armed box serves every caller the console', old: "return !c.authEnabled || c.session ? 'console' : 'unauthenticated';", new: "return 'console';" },
  { id: 'R6 a dark box needs the session too', old: "return !c.authEnabled || c.session ? 'console' : 'unauthenticated';", new: "return c.session ? 'console' : 'unauthenticated';" },
  { id: 'R7 a valid token is the console\'s arm', old: "if (c.token === 'ok') return 'coordinator';", new: "if (c.token === 'ok') return 'console';" },
  { id: 'R8 a valid token needs a session', old: "if (c.token === 'ok') return 'coordinator';", new: "if (c.token === 'ok' && c.session) return 'coordinator';" },
]);

const PROJECTION_SET = views(actReadProjectionCases, [
  { id: 'P1 the whole row returned', old: 'return { kind: a.kind, target: {', new: 'return { ...a, kind: a.kind, target: {' },
  { id: 'P2 the why rides along', old: 'state: a.state, term: a.term };', new: 'state: a.state, term: a.term, why: a.why };' },
  { id: 'P3 the summary rides along', old: 'state: a.state, term: a.term };', new: 'state: a.state, term: a.term, summary: a.summary };' },
  { id: 'P4 the target\'s revision dropped', old: 'id: a.naturalId, revision: a.naturalRevision }', new: 'id: a.naturalId }' },
  { id: 'P5 the target\'s kind is the act\'s', old: 'target: { kind: a.naturalKind,', new: 'target: { kind: a.kind,' },
  { id: 'P6 the term dropped', old: 'state: a.state, term: a.term };', new: 'state: a.state };' },
  { id: 'P7 the authority dropped', old: 'authority: a.authority,\n    state: a.state', new: 'state: a.state' },
  { id: 'P8 the state dropped', old: 'state: a.state, term: a.term };', new: 'term: a.term };' },
]);

const SETTLED = 'const isSettled = (state: string): boolean => (ACT_SETTLED_STATES as readonly string[]).includes(state);';

const VIEW_SET = views(actViewOfCases, [
  { id: 'V1 the why not masked', old: 'why: mask(a.why), reason: maskOrNull(a.reason),\n    authority', new: 'why: a.why, reason: maskOrNull(a.reason),\n    authority' },
  { id: 'V2 the summary not masked', old: 'summary: mask(a.summary), why: mask(a.why), reason: maskOrNull(a.reason),\n    authority', new: 'summary: a.summary, why: mask(a.why), reason: maskOrNull(a.reason),\n    authority' },
  { id: 'V3 the overturn note not masked', old: 'overturnNote: maskOrNull(a.overturnNote)', new: 'overturnNote: a.overturnNote' },
  { id: 'V4 the checks passed through whole', old: 'checks: a.checks.map(checkViewOf).filter((c): c is ActCheckView => c !== null)', new: 'checks: a.checks as never' },
  { id: 'V5 the reason not masked', old: 'reason: maskOrNull(a.reason),\n    authority', new: 'reason: a.reason,\n    authority' },
  { id: 'V6 the chosen not masked', old: 'chosen: maskOrNull(a.chosen), checks:', new: 'chosen: a.chosen, checks:' },
  { id: 'V7 an absent text masked into a string', old: 'const maskOrNull = (t: string | null): string | null => (t === null ? null : mask(t));', new: "const maskOrNull = (t: string | null): string | null => mask(t ?? '');" },
  { id: 'V8 an entry with no row kept', old: "typeof c.row !== 'string' || ", new: '' },
  { id: 'V9 an entry with no outcome kept', old: " || typeof c.outcome !== 'string') return null;", new: ') return null;' },
  { id: 'V10 a band that is not text kept', old: "band: typeof c.band === 'string' ? c.band : null", new: 'band: c.band as never' },
  { id: 'V11 a check\'s own fields ride along', old: 'return { row: c.row, band:', new: 'return { ...c, row: c.row, band:' },
  { id: 'V12 a non-record check read', old: 'if (!isRecord(c) || ', new: 'if (' },
  { id: 'V13 the actor\'s kind and subject swapped', old: 'actor: { kind: a.actorKind, subject: a.actorSubject }', new: 'actor: { kind: a.actorSubject, subject: a.actorKind }' },
  { id: 'V14 the overturn filled', old: 'overturn: null,', new: 'overturn: {} as never,' },
]);

const OPEN_SET = views(actIsCallForOperatorCases, [
  { id: 'O1 the evidence arm dropped, big only', old: "(a.class === 'big' || a.evidenceClass === 'none')", new: "a.class === 'big'" },
  { id: 'O2 the class arm dropped, no evidence only', old: "(a.class === 'big' || a.evidenceClass === 'none')", new: "a.evidenceClass === 'none'" },
  { id: 'O3 both arms required', old: "(a.class === 'big' || a.evidenceClass === 'none')", new: "(a.class === 'big' && a.evidenceClass === 'none')" },
  { id: 'O4 the window dropped', old: ' && a.at > now - CALL_SEEN_WINDOW_MS;', new: ';' },
  { id: 'O5 the window inclusive at its start', old: 'a.at > now - CALL_SEEN_WINDOW_MS', new: 'a.at >= now - CALL_SEEN_WINDOW_MS' },
  { id: 'O6 the outcome check dropped', old: ' && a.outcome === null', new: '' },
  { id: 'O7 the Seen check dropped', old: 'a.seenAt === null && ', new: '' },
  { id: 'O8 the settled check dropped', old: ' && isSettled(a.state);', new: ';' },
  { id: 'O9 the answer kind check dropped', old: 'isAnswerKind(a.kind) && ', new: '' },
  { id: 'O10 every state but pending settled', old: SETTLED, new: "const isSettled = (state: string): boolean => state !== 'pending';" },
  { id: 'O11 effective not settled', old: SETTLED, new: "const isSettled = (state: string): boolean => state === 'done';" },
]);

const CLEARED_SET = views(actCallClearedAtCases, [
  { id: 'A1 the outcome time dropped', old: '[a.seenAt, a.outcomeAt, agedAt <= now ? agedAt : null]', new: '[a.seenAt, agedAt <= now ? agedAt : null]' },
  { id: 'A2 the Seen time dropped', old: '[a.seenAt, a.outcomeAt, agedAt <= now ? agedAt : null]', new: '[a.outcomeAt, agedAt <= now ? agedAt : null]' },
  { id: 'A3 the window\'s end dropped', old: '[a.seenAt, a.outcomeAt, agedAt <= now ? agedAt : null]', new: '[a.seenAt, a.outcomeAt]' },
  { id: 'A4 the latest, not the earliest', old: 'Math.min(...times)', new: 'Math.max(...times)' },
  { id: 'A5 the window\'s end always counted', old: 'agedAt <= now ? agedAt : null', new: 'agedAt' },
  { id: 'A6 the window\'s end exclusive at now', old: 'agedAt <= now ? agedAt', new: 'agedAt < now ? agedAt' },
  { id: 'A7 the listed check dropped', old: 'if (!isListedAnswer(a)) return null;\n  const agedAt', new: 'const agedAt' },
  { id: 'A8 no time is a number', old: 'return times.length === 0 ? null : Math.min(...times);', new: 'return Math.min(...times);' },
  { id: 'A9 the window\'s end is the start', old: 'const agedAt = a.at + CALL_SEEN_WINDOW_MS;', new: 'const agedAt = a.at;' },
  { id: 'A10 every state but pending settled', old: SETTLED, new: "const isSettled = (state: string): boolean => state !== 'pending';" },
  { id: 'A11 effective not settled', old: SETTLED, new: "const isSettled = (state: string): boolean => state === 'done';" },
]);

// Review 4293 F2: the Overlord's answers on "Calls made for you" are masked, one mutant per mask (`chosen` has no other mask).
const CALL_VIEW_SET = views(overlordCallViewOfCases, [
  { id: 'C1 the summary not masked', old: 'summary: mask(a.summary), why: mask(a.why),\n    chosen', new: 'summary: a.summary, why: mask(a.why),\n    chosen' },
  { id: 'C2 the why not masked', old: 'summary: mask(a.summary), why: mask(a.why),\n    chosen', new: 'summary: mask(a.summary), why: a.why,\n    chosen' },
  { id: 'C3 the chosen not masked', old: 'chosen: maskOrNull(a.chosen), state: a.state, seenAt: a.seenAt', new: 'chosen: a.chosen, state: a.state, seenAt: a.seenAt' },
  { id: 'C4 the clear time always carried', old: '...(clearedAt === null ? {} : { clearedAt }),', new: 'clearedAt: clearedAt as never,' },
  { id: 'C5 the clear time never carried', old: '...(clearedAt === null ? {} : { clearedAt }),', new: '' },
  { id: 'C6 the reason rides along', old: '...(clearedAt === null ? {} : { clearedAt }),', new: '...(clearedAt === null ? {} : { clearedAt }), reason: a.reason,' },
  { id: 'C7 the seen and outcome times swapped', old: 'seenAt: a.seenAt, outcome: a.outcome, outcomeAt: a.outcomeAt, targets', new: 'seenAt: a.outcomeAt, outcome: a.outcome, outcomeAt: a.seenAt, targets' },
]);

const calls = (mutants: MutantSet<CallsForModule>['mutants']): MutantSet<CallsForModule> =>
  ({ modulePath: path.join(ROOT, CALLS_KEY), mutants, suite: callsForCases });

const ACTS_PUSH = 'overlordCalls: actsOpen.map((a) => overlordCallViewOf(a)),';
const CALLS_SET = calls([
  { id: 'F1 the operator view\'s calls oldest first', old: 'const newest = [...calls].sort((a, b) => b.at - a.at || b.id - a.id);', new: 'const newest = [...calls].sort((a, b) => a.at - b.at || a.id - b.id);' },
  { id: 'F2 the operator view\'s calls tie by lower id', old: 'const newest = [...calls].sort((a, b) => b.at - a.at || b.id - a.id);', new: 'const newest = [...calls].sort((a, b) => b.at - a.at || a.id - b.id);' },
  { id: 'F3 the cleared calls oldest clear first', old: '.sort((a, b) => b.at - a.at || b.r.id - a.r.id)', new: '.sort((a, b) => a.at - b.at || b.r.id - a.r.id)' },
  { id: 'F4 the cleared calls tie by lower id', old: '.sort((a, b) => b.at - a.at || b.r.id - a.r.id)', new: '.sort((a, b) => b.at - a.at || a.r.id - b.r.id)' },
  { id: 'F5 the answers oldest first', old: 'const newest = [...acts].sort((a, b) => b.at - a.at || b.id - a.id);', new: 'const newest = [...acts].sort((a, b) => a.at - b.at || a.id - b.id);' },
  { id: 'F6 the answers tie by lower id', old: 'const newest = [...acts].sort((a, b) => b.at - a.at || b.id - a.id);', new: 'const newest = [...acts].sort((a, b) => b.at - a.at || a.id - b.id);' },
  { id: 'F7 the cleared answers oldest clear first', old: '.sort((x, y) => y.at - x.at || y.a.id - x.a.id)', new: '.sort((x, y) => x.at - y.at || y.a.id - x.a.id)' },
  { id: 'F8 the cleared answers tie by lower id', old: '.sort((x, y) => y.at - x.at || y.a.id - x.a.id)', new: '.sort((x, y) => y.at - x.at || x.a.id - y.a.id)' },
  { id: 'F9 the run view\'s calls newest first', old: 'const mine = calls.filter((c) => c.runId === view.runId).sort((a, b) => a.at - b.at || a.id - b.id);', new: 'const mine = calls.filter((c) => c.runId === view.runId).sort((a, b) => b.at - a.at || b.id - a.id);' },
  { id: 'F10 the run view\'s calls tie by higher id', old: 'const mine = calls.filter((c) => c.runId === view.runId).sort((a, b) => a.at - b.at || a.id - b.id);', new: 'const mine = calls.filter((c) => c.runId === view.runId).sort((a, b) => a.at - b.at || b.id - a.id);' },
  { id: 'F11 the run view\'s answers newest first', old: 'String(view.runId)))\n      .sort((a, b) => a.at - b.at || a.id - b.id);', new: 'String(view.runId)))\n      .sort((a, b) => b.at - a.at || b.id - a.id);' },
  { id: 'F12 the run view\'s answers tie by higher id', old: 'String(view.runId)))\n      .sort((a, b) => a.at - b.at || a.id - b.id);', new: 'String(view.runId)))\n      .sort((a, b) => a.at - b.at || b.id - a.id);' },
  { id: 'F13 an unmeasured read answered as empty lists', old: "if (typeof acts === 'string') return base;", new: "if (typeof acts === 'string') return { ...base, overlordCalls: [], overlordCallsCleared: [] };" },
  { id: 'F14 an unmeasured read answered as one empty list', old: "if (typeof acts === 'string') return base;", new: "if (typeof acts === 'string') return { ...base, overlordCalls: [] };" },
  { id: 'F15 the run view\'s unmeasured read answered as an empty list', old: '...(named === null ? {} : {', new: '...(named === null ? { overlordCalls: [] } : {' },
  { id: 'F16 the open answers put into calls', old: ACTS_PUSH, new: `calls: [...base.calls, ...actsOpen.map((a) => overlordCallViewOf(a))] as never, ${ACTS_PUSH}` },
  { id: 'F17 the cleared answers put into callsCleared', old: 'overlordCallsCleared: actsCleared.map((x) => overlordCallViewOf(x.a, x.at)),', new: 'callsCleared: [...base.callsCleared, ...actsCleared.map((x) => overlordCallViewOf(x.a, x.at))] as never, overlordCallsCleared: actsCleared.map((x) => overlordCallViewOf(x.a, x.at)),' },
  { id: 'F18 the cleared answers without their clear time', old: 'overlordCallsCleared: actsCleared.map((x) => overlordCallViewOf(x.a, x.at)),', new: 'overlordCallsCleared: actsCleared.map((x) => overlordCallViewOf(x.a)),' },
  { id: 'F19 the cleared calls without their clear time', old: 'callsCleared: cleared.map((r) => clearedCallViewOf(r, now))', new: 'callsCleared: cleared.map((r) => callViewOf(r))' },
  { id: 'F20 a cleared call kept past forty-eight hours', old: 'x is { r: CallRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS', new: 'x is { r: CallRow; at: number } => x.at !== null' },
  { id: 'F21 a cleared answer kept past forty-eight hours', old: 'x is { a: ActRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS', new: 'x is { a: ActRow; at: number } => x.at !== null' },
  { id: 'F22 a cleared call inclusive at forty-eight hours', old: 'x is { r: CallRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS', new: 'x is { r: CallRow; at: number } => x.at !== null && x.at >= now - CLEARED_WINDOW_MS' },
  { id: 'F23 a cleared answer inclusive at forty-eight hours', old: 'x is { a: ActRow; at: number } => x.at !== null && x.at > now - CLEARED_WINDOW_MS', new: 'x is { a: ActRow; at: number } => x.at !== null && x.at >= now - CLEARED_WINDOW_MS' },
  { id: 'F24 the run view lists every call', old: 'calls.filter((c) => c.runId === view.runId)', new: 'calls.filter((c) => c.runId !== null)' },
  { id: 'F25 the run view\'s answers of any target kind', old: "t.kind === 'run' && ", new: '' },
  { id: 'F26 the run view\'s answers of any target id', old: " && t.id === String(view.runId)", new: '' },
  { id: 'F27 the operator view\'s answers read through the coordinator\'s calls', old: 'const actsOpen = newest.filter((a) => actIsCallForOperator(a, now));', new: 'const actsOpen = newest;' },
  { id: 'F28 the answers cleared list reads none', old: '.map((a) => ({ a, at: actCallClearedAt(a, now) }))', new: '.map((a) => ({ a, at: null as number | null }))' },
  { id: 'F29 the act read reaches back the Seen window only', old: 'now - CALL_SEEN_WINDOW_MS - CLEARED_WINDOW_MS;', new: 'now - CALL_SEEN_WINDOW_MS;' },
  { id: 'F30 a measured read answered as unmeasured', old: "r.kind === 'measured' ? r.value : 'unmeasured'", new: "'unmeasured'" },
  { id: 'F31 the cleared calls never listed', old: 'x.at !== null && x.at > now - CLEARED_WINDOW_MS)\n    .sort((a, b)', new: 'false)\n    .sort((a, b)' },
  { id: 'F32 the run view\'s answers carry their Seen as a clear time', old: "{ overlordCalls: named.map((a) => overlordCallViewOf(a)) }", new: "{ overlordCalls: named.map((a) => overlordCallViewOf(a, a.seenAt)) }" },
  { id: 'F33 the run view\'s answers of any target kind but item', old: "t.kind === 'run' && ", new: "t.kind !== 'item' && " },
]);

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const ACT_READS_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${VIEWS_KEY}#actReadArm`]: ARM_SET as MutantSet<never>,
  [`${VIEWS_KEY}#actReadProjection`]: PROJECTION_SET as MutantSet<never>,
  [`${VIEWS_KEY}#actViewOf`]: VIEW_SET as MutantSet<never>,
  [`${VIEWS_KEY}#actIsCallForOperator`]: OPEN_SET as MutantSet<never>,
  [`${VIEWS_KEY}#actCallClearedAt`]: CLEARED_SET as MutantSet<never>,
  [`${CALLS_KEY}#callsFor`]: CALLS_SET as MutantSet<never>,
  [`${VIEWS_KEY}#overlordCallViewOf`]: CALL_VIEW_SET as MutantSet<never>,
};
