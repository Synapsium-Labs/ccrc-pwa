// The done-test deciders (Overlord W2 done tests A; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md
// §5, Table 3). `parseDoneTest` is the one shape check of a done test (Q2, F8): the relay door stores what it accepts and
// the coordinator doors' counter validates with it. `targetVerdict` answers one bare target from the facts its one
// gatherer read (`doneTestRead.ts#readTarget`). `doneTestVerdict` (done tests B, Table 4) judges a request's test from one
// answer per entry, for the done-test lane and the Overlord's close door.
//
// Ring: L1, context C5 Coordination. Pure: no clock, no I/O. Each is first match and total, and an answer's evidence is
// ids and words only, never text a session wrote. A fact the gatherer could not read never moves an answer to `passed` or
// `ended` (DT3, the property in `done-tests-policy.test.ts`).
import { TERMINAL_RUN_STATES, isRunState } from '../../../shared/api.js';
import { ITEM_STATES, type ItemState } from '../../../shared/ledgers.js';
import { isHead40 } from '../../../shared/landing.js';
import type { ReadFailure } from '../../../shared/agent-protocol.js';
import {
  DONE_PREDICATES, DONE_TEST_BOUNDS, MEASURED_PREDICATES,
  type DonePredicate, type DoneTarget, type DoneTest, type DoneVerdict, type TargetAnswer,
} from '../../../shared/doneTests.js';

/** Why a done test is refused. The relay door and the counter map every one to `bad-request` (DT9). */
export type DoneTestRefusal = 'not-a-list' | 'empty' | 'too-many' | 'unknown-predicate' | 'duplicate' | 'no-measured-predicate';
const DONE_TEST_REFUSAL_MAP: Record<DoneTestRefusal, true> = {
  'not-a-list': true, empty: true, 'too-many': true, 'unknown-predicate': true, duplicate: true, 'no-measured-predicate': true,
};
export const DONE_TEST_REFUSALS = Object.keys(DONE_TEST_REFUSAL_MAP) as DoneTestRefusal[];

export type DoneTestParse = { ok: true; test: DoneTest } | { ok: false; why: DoneTestRefusal };

const isPredicate = (v: unknown): v is DonePredicate =>
  typeof v === 'string' && (DONE_PREDICATES as readonly string[]).includes(v);

/** One entry is a plain object whose ONLY key is `predicate`, naming a word of the vocabulary. Any other key, a missing
 *  `predicate`, or a word outside it is `unknown-predicate`: a done test never carries prose or a field nobody reads. */
const entryOf = (v: unknown): DonePredicate | null => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const keys = Object.keys(v);
  if (keys.length !== 1 || keys[0] !== 'predicate') return null;
  const p = (v as { predicate: unknown }).predicate;
  return isPredicate(p) ? p : null;
};

/** The shape check of a done test, first match: a list, not empty, at most `DONE_TEST_BOUNDS.entries`, every entry a known
 *  predicate alone, no predicate twice, and at least one this build can measure (DT9). The accepted test is rebuilt from
 *  the words, never the caller's objects. */
export function parseDoneTest(v: unknown): DoneTestParse {
  if (!Array.isArray(v)) return { ok: false, why: 'not-a-list' };
  if (v.length === 0) return { ok: false, why: 'empty' };
  if (v.length > DONE_TEST_BOUNDS.entries) return { ok: false, why: 'too-many' };
  const words: DonePredicate[] = [];
  for (const e of v) {
    const p = entryOf(e);
    if (p === null) return { ok: false, why: 'unknown-predicate' };
    words.push(p);
  }
  if (new Set(words).size !== words.length) return { ok: false, why: 'duplicate' };
  if (!words.some((p) => (MEASURED_PREDICATES as readonly string[]).includes(p))) return { ok: false, why: 'no-measured-predicate' };
  return { ok: true, test: words.map((predicate) => ({ predicate })) };
}

/** The run a target names, as the gatherer read it. `closePr` and `lineage` are the stored values, unvalidated: this
 *  decider reads them. `reviews` are the runs that review it, read only for `review-passed`. */
export type TargetRunFacts = {
  state: string; kind: string; openedAt: number; closeDetail: string | null; closePr: unknown; lineage: unknown;
};
export type TargetFacts =
  | { kind: 'threw'; why: string }
  | { kind: 'run'; run: TargetRunFacts | ReadFailure; reviews?: readonly { state: string }[] }
  | { kind: 'item'; item: { state: string } | 'absent' };

const passed = (evidence: string): TargetAnswer => ({ kind: 'passed', evidence });
const ended = (evidence: string): TargetAnswer => ({ kind: 'ended', evidence });
const pending = (evidence: string): TargetAnswer => ({ kind: 'pending', evidence });
/** Why a target is unmeasurable, each a fixed word (Table 3). */
const TARGET_WHY_MAP = {
  'close-record-unreadable': true, 'no-close-record': true, 'lineage-unreadable': true, 'not-this-runs-pr': true,
  'lineage-unattributed': true, 'reviews-unread': true, 'state-unknown': true, 'verdict-not-recorded': true,
  'facts-mismatch': true, 'no-such-row': true, 'run-unreadable': true,
} as const satisfies Record<string, true>;
type TargetWhy = keyof typeof TARGET_WHY_MAP;
/** The whys that can never change for the row they answer: a pull request only the run's lineage names, or one the run
 *  never closed with, and a run closed with no close record. Every other why may be answered by a later build or a later
 *  read (`state-unknown` is a word a newer build wrote), so a caller that ends something on an `unmeasurable` answer ends
 *  it only on these (remaining work B's edge arm, review 2439 F1). */
const PERMANENT_TARGET_WHY_MAP = {
  'lineage-unattributed': true, 'not-this-runs-pr': true, 'no-close-record': true,
} as const satisfies Partial<Record<TargetWhy, true>>;
export const isPermanentTargetWhy = (why: string): boolean => Object.hasOwn(PERMANENT_TARGET_WHY_MAP, why);

/** Every kebab word this context spells, for `mail-routes.test.ts`'s code scan: a predicate, a done test's refusal and why
 *  a target is unmeasurable. None is a mail rejection or a run refusal: a refusal is `bad-request` at its door (DT9). */
/** The words a request's answer spells that no bare target does (done tests B, `requestAnswer`). */
const REQUEST_ANSWER_WORD_MAP = {
  'no-owner': true, 'no-linked-run': true, 'no-linked-item': true, 'no-modification': true,
} as const satisfies Record<string, true>;
type RequestAnswerWord = keyof typeof REQUEST_ANSWER_WORD_MAP;

/** The `actorId`s the server's request moves carry (done tests B): the done-test lane's and the move writer's follow-on step's,
 *  never a session's. Spelled once, here. */
const SERVER_MOVER_MAP = { 'done-tests': true, 'follow-on': true } as const;
type ServerMover = keyof typeof SERVER_MOVER_MAP;
export const DONE_TEST_LANE_ACTOR_ID: ServerMover = 'done-tests';
export const FOLLOW_ON_ACTOR_ID: ServerMover = 'follow-on';

export const isDoneTestKebab = (tok: string): boolean => (DONE_PREDICATES as readonly string[]).includes(tok)
  || Object.hasOwn(DONE_TEST_REFUSAL_MAP, tok) || Object.hasOwn(TARGET_WHY_MAP, tok) || Object.hasOwn(REQUEST_ANSWER_WORD_MAP, tok)
  || Object.hasOwn(SERVER_MOVER_MAP, tok);

const unmeasured = (why: string): TargetAnswer => ({ kind: 'unmeasured', why });
const unmeasurable = (why: TargetWhy | RequestAnswerWord): TargetAnswer => ({ kind: 'unmeasurable', why });

const isTerminal = (s: string): boolean => (TERMINAL_RUN_STATES as readonly string[]).includes(s);
const isItemState = (s: string): s is ItemState => (ITEM_STATES as readonly string[]).includes(s);
const isPr = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

/** `runs.closePr` (DT7): `none` for NULL, `bad` for anything but `{ pr, merged, head }` JSON. */
type ClosePr = { kind: 'none' } | { kind: 'bad' } | { kind: 'ok'; pr: number; merged: boolean };
function closePrOf(raw: unknown): ClosePr {
  if (raw === null || raw === undefined) return { kind: 'none' };
  if (typeof raw !== 'string') return { kind: 'bad' };
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return { kind: 'bad' }; }
  if (typeof v !== 'object' || v === null) return { kind: 'bad' };
  const { pr, merged, head } = v as { pr?: unknown; merged?: unknown; head?: unknown };
  if (!isPr(pr) || typeof merged !== 'boolean' || typeof head !== 'string' || !isHead40(head)) return { kind: 'bad' };
  return { kind: 'ok', pr, merged };
}

/** Whether the lineage names `pr` in the run's own window; `bad` when the lineage is unreadable. It only tells "not
 *  this run's PR" from "unattributed": the fold keeps entries by the shared workspace branch and ccd stamps an outgoing
 *  PR when it is replaced, inside the replacing run's window, so no entry says whose it is (review 2377 F2, slug
 *  `pr-merged-reads-the-own-close-only`). `.prhistory`'s `recordedAt` is whole SECONDS (ccd's `int(time.time())`) and
 *  `openedAt` milliseconds, so the window is measured in seconds (slug `lineage-recorded-at-is-seconds`). */
function lineageNames(lineage: unknown, pr: number, openedAt: number): boolean | 'bad' {
  if (!Array.isArray(lineage)) return 'bad';
  const from = Math.floor(openedAt / 1000);
  let named = false;
  for (const e of lineage) {
    if (typeof e !== 'object' || e === null) return 'bad';
    const { pr: n, recordedAt } = e as { pr?: unknown; recordedAt?: unknown };
    if (typeof n !== 'number' || typeof recordedAt !== 'number') return 'bad';
    if (n === pr && recordedAt >= from) named = true;
  }
  return named;
}

/** A failed run's evidence: its close detail's first word (`abandon:<reason>` is `abandon`), or `failed` when the detail
 *  is absent or does not open with a lower-case word. Never the rest of the detail. */
const failedEvidence = (detail: string | null): string =>
  (detail === null ? null : /^[a-z][a-z0-9-]*/.exec(detail)?.[0]) ?? 'failed';

function runClosed(id: number, r: TargetRunFacts): TargetAnswer {
  if (!isTerminal(r.state)) return pending(`run-${id}-${r.state}`);
  if (r.state === 'failed') return ended(failedEvidence(r.closeDetail));
  const c = closePrOf(r.closePr);
  if (c.kind === 'bad') return unmeasurable('close-record-unreadable');
  if (c.kind === 'none') return unmeasurable('no-close-record');
  return c.merged ? passed(`pr-${c.pr}`) : ended(`pr-${c.pr}-not-merged`);
}

/** `pr-merged` means "this run's PR N merged" (review 2377 F2): only the run's own close record answers it. An unreadable
 *  record is unmeasurable before the lineage is read (slug `pr-merged-unreadable-close-is-unmeasurable`), and a PR only
 *  the lineage names is `lineage-unattributed`, never passed or ended. */
function prMerged(id: number, pr: number, r: TargetRunFacts): TargetAnswer {
  if (!isTerminal(r.state)) return pending(`run-${id}-${r.state}`);
  const c = closePrOf(r.closePr);
  if (c.kind === 'bad') return unmeasurable('close-record-unreadable');
  if (c.kind === 'ok' && c.pr === pr) return c.merged ? passed(`pr-${pr}`) : ended(`pr-${pr}-not-merged`);
  const named = lineageNames(r.lineage, pr, r.openedAt);
  if (named === 'bad') return unmeasurable('lineage-unreadable');
  return unmeasurable(named ? 'lineage-unattributed' : 'not-this-runs-pr');
}

/** A review run never has reviews of its own: a `review-passed` target naming one is the wrong row (review 2377 F6). */
function reviewPassed(id: number, r: TargetRunFacts, reviews: readonly { state: string }[] | undefined): TargetAnswer {
  if (r.kind !== 'work') return unmeasurable('facts-mismatch');
  if (r.state === 'failed') return ended(failedEvidence(r.closeDetail));
  if (reviews === undefined) return unmeasurable('reviews-unread');
  if (reviews.some((v) => !isRunState(v.state))) return unmeasurable('state-unknown');
  if (reviews.some((v) => !isTerminal(v.state))) return pending(`run-${id}-review-open`);
  if (reviews.some((v) => v.state === 'done')) return unmeasurable('verdict-not-recorded');
  return pending(`run-${id}-no-review`);
}

/** Table 3, first match and total. */
export function targetVerdict(target: DoneTarget, facts: TargetFacts): TargetAnswer {
  if (facts.kind === 'threw') return unmeasured(facts.why);
  if (target.predicate === 'operator-confirms') {
    if (facts.kind !== 'item') return unmeasurable('facts-mismatch');
    if (facts.item === 'absent') return unmeasurable('no-such-row');
    const s = facts.item.state;
    if (!isItemState(s)) return unmeasurable('state-unknown');
    if (s === 'done') return passed(`item-${target.itemId}-done`);
    if (s === 'dismissed' || s === 'withdrawn') return ended(s);
    return pending(`item-${target.itemId}-${s}`);
  }
  if (facts.kind !== 'run') return unmeasurable('facts-mismatch');
  if (facts.run === 'absent') return unmeasurable('no-such-row');
  if (facts.run === 'unreadable') return unmeasurable('run-unreadable');
  const r = facts.run;
  if (!isRunState(r.state)) return unmeasurable('state-unknown');
  if (target.predicate === 'run-closed') return runClosed(target.runId, r);
  if (target.predicate === 'pr-merged') return prMerged(target.runId, target.pr, r);
  return reviewPassed(target.runId, r, facts.reviews);
}

/** What a request's one predicate reads, as its gatherer (`doneTestRead.ts#readDoneTest`) read it (plan §6, DT6): the bare
 *  answers of its owner's linked work runs, its owner's modifications that cite it, no owner yet, or a read that threw. */
export type RequestAnswerFacts =
  | { kind: 'threw'; why: string }
  | { kind: 'no-owner' }
  | { kind: 'runs'; answers: readonly TargetAnswer[] }
  | { kind: 'modifications'; mods: readonly { id: number; pr: number | null; mergedAt: number | null }[] };

const evidenceOf = (a: TargetAnswer): string => ('evidence' in a ? a.evidence : a.why);
const joined = (as: readonly TargetAnswer[]): string => as.map(evidenceOf).join(',');

/** A request's answer for one predicate of its test (plan §6), first match. A read that threw holds (`unmeasured`) before any
 *  other row, so a transient failure never passes or ends anything. Over the linked work runs: `run-closed` passes when one
 *  passed and none is open; `pr-merged` passes when one's own PR merged; `review-passed` reads each run's review. An open run, no
 *  run, or a run that failed or closed unmerged is `pending` with its evidence (DT8: a request answer never reads `ended`), and
 *  `unmeasurable` stands only when nothing is open or passed. `goals-modified` passes on a modification with no PR or with its PR
 *  merged (F12). A request's `operator-confirms` has no linked item before W3 (DT5). */
export function requestAnswer(predicate: DonePredicate, read: RequestAnswerFacts): TargetAnswer {
  if (predicate === 'operator-confirms') return unmeasurable('no-linked-item');
  if (read.kind === 'threw') return unmeasured(read.why);
  if (read.kind === 'no-owner') return pending('no-owner');
  if (predicate === 'goals-modified') {
    if (read.kind !== 'modifications') return unmeasurable('facts-mismatch');
    const counted = read.mods.find((m) => m.pr === null || m.mergedAt !== null);
    if (counted !== undefined) return passed(`modification-${counted.id}`);
    return pending(read.mods.length === 0 ? 'no-modification' : read.mods.map((m) => `modification-${m.id}-unmerged`).join(','));
  }
  if (read.kind !== 'runs') return unmeasurable('facts-mismatch');
  const as = read.answers;
  const held = as.find((a) => a.kind === 'unmeasured');
  if (held !== undefined) return held;
  if (as.length === 0) return pending('no-linked-run');
  const open = as.filter((a) => a.kind === 'pending');
  const won = as.find((a) => a.kind === 'passed');
  if (predicate === 'pr-merged' && won !== undefined) return won;
  if (won !== undefined && open.length === 0) return won;
  if (open.length > 0) return pending(joined([...open, ...as.filter((a) => a.kind === 'ended')]));
  const cannot = as.find((a) => a.kind === 'unmeasurable');
  if (cannot !== undefined) return cannot;
  return pending(joined(as.filter((a) => a.kind === 'ended')));
}

/** Who asks for a request's verdict: the done-test lane, or the Overlord's close door (DT10). Only the door may close with
 *  nothing passed. */
const DONE_TEST_ASK_MAP = { lane: true, door: true } as const;
export type DoneTestAsk = keyof typeof DONE_TEST_ASK_MAP;
export const DONE_TEST_ASKS = Object.keys(DONE_TEST_ASK_MAP) as DoneTestAsk[];

/** A request's verdict over its parsed test and one answer per entry (done tests B, Task B1; plan §6, Table 4), first match.
 *  An `ended` answer is read as `pending` first (DT8: a linked run that failed leaves the work open). An answer list that does
 *  not match the test entry for entry holds, so a missing answer never reads as a passed one (slug
 *  `answers-must-match-the-test`). Any `unmeasured` answer holds (row 2): a read that failed now never closes a request. */
export function doneTestVerdict(test: DoneTestParse, answers: readonly TargetAnswer[], ask: DoneTestAsk): DoneVerdict {
  if (!test.ok) return 'none';
  if (answers.length !== test.test.length) return 'hold';
  const words = answers.map((a) => (a.kind === 'ended' ? 'pending' : a.kind));
  if (words.includes('unmeasured')) return 'hold';
  if (words.every((w) => w === 'passed')) return 'close';
  if (words.includes('pending')) return 'none';
  if (words.includes('passed')) return 'close-unverified';
  return ask === 'door' ? 'close-unverified' : 'none';
}

/** The move the done-test lane makes for a request in `state` on its verdict (§8, done tests B Task B3): `close` from
 *  `in-progress` or `done-unverified`; `close-unverified` from `in-progress` only, since a request already `done-unverified` can
 *  only close (Table 4's caption); nothing for any other verdict or state, a word this build lacks included. */
export function laneMoveOf(state: string, verdict: DoneVerdict): 'close' | 'close-unverified' | null {
  if (verdict === 'close' && (state === 'in-progress' || state === 'done-unverified')) return 'close';
  if (verdict === 'close-unverified' && state === 'in-progress') return 'close-unverified';
  return null;
}

/** What the drift grace gathers to ask whether a run's PR is merged (Linear hierarchy design §7.3: Linear's GitHub integration
 *  completes an issue when its PR merges): the run's stored lineage, unvalidated, its own workspace branch, and its session's PR
 *  as the newest fleet listing shows it (null when the listing has no row for that session), or why the run was not read. */
export type RunMergedFacts =
  | { run: ReadFailure }
  | { run: 'read'; lineage: unknown; ownBranch: string | null; listing: { phase: string | null; branch: string | null } | null };

/** Whether a run's PR is merged as the server knows it, for an open run as well as a closed one: a `merged` phase in its folded
 *  `.prhistory` lineage, else its session's listed PR merged on the run's own workspace branch. It is NOT `pr-merged`, which
 *  reads only the run's own close record: the grace asks while the run is still open (merging, no close record yet), and a
 *  wait for the close would restore an issue the merge just completed. A run not read, or a lineage that is no list, reads
 *  as no merge there; the grace then holds its usual one pass. Moved here from the drift pass (#2964 made this file the one
 *  decider of "merged" from a run's lineage; the coordinator's ruling on review 2408's fix round 3). */
export function runPrMergedSeen(f: RunMergedFacts): boolean {
  if (f.run !== 'read') return false;
  const inLineage = Array.isArray(f.lineage)
    && f.lineage.some((e) => typeof e === 'object' && e !== null && (e as { phase?: unknown }).phase === 'merged');
  if (inLineage) return true;
  const l = f.listing;
  return l !== null && l.phase === 'merged' && f.ownBranch !== null && l.branch !== null && l.branch === f.ownBranch;
}
