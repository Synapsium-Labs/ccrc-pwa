// The follow-up deciders' cases (Overlord W2 follow-up plan, Task 2). Written ONCE here, as suite cases over a module:
// `follow-up-policy.test.ts` runs them against the real module, and `sim/followUpSets.ts` runs them against each textual mutant
// (the every-run floors of D-8217). The expectations are spelled out here from the plan's Table 3 and its four properties,
// independently of the module: the sweep's ORACLE below encodes Table 3 row by row, so a wrong row in the module is a red case,
// never a mirrored one. Every constant is a number with a comment naming it; none is imported from the module.
import { expect } from 'vitest';
import type { Rung } from '../../shared/overlord-ladder.js';
import type { RequestState } from '../../shared/overlordRequests.js';
import type { SuiteCase } from './sim/mutate.js';

export type FollowUpModule = typeof import('../src/coord/followUp.js');
type M = FollowUpModule;
type Facts = Parameters<M['followUpDue']>[0];
type Action = ReturnType<M['followUpDue']>;
type Input = Extract<Action, { kind: 'follow-up' }>['skipped'][number];
type Runs = Extract<Facts['linkedRuns'], { kind: 'measured' }>['value'];
type Streak = Parameters<M['followUpStreak']>[0];
type Stamps = ReturnType<M['followUpStreak']>;
type Rows = Parameters<M['spreadAfterBoot']>[0];

const HOUR = 3_600_000;       // one hour: the interval of received, routed and declined (REQUEST_NEXT_MOVE_MS)
const DAY = 86_400_000;       // one day: the interval of in-progress (REQUEST_NEWS_EVERY_MS)
const GRACE = 600_000;        // the boot grace: ten minutes
const STEP = 30_000;          // the boot step: thirty seconds a row
const CAD = 60_000;           // the lane's cadence in these cases: a minute
const HOLD_PASSES = 30;       // the rung hold: thirty passes
const NOW = 1_800_000_000_000; // a fixed instant, also the default followUpAt (so the default facts are due, at the boundary)

const ALL_STATES: readonly RequestState[] = [
  'received', 'routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified', 'done', 'failed', 'dropped',
];
const CLOCKED: readonly RequestState[] = ['received', 'routed', 'in-progress', 'declined'];
const UNCLOCKED: readonly RequestState[] = ['needs-you', 'done-unverified', 'blocked'];
const TERMINAL: readonly RequestState[] = ['done', 'failed', 'dropped'];
const NO_CLOCK: readonly RequestState[] = [...UNCLOCKED, ...TERMINAL];
const RUNGS: readonly Rung[] = ['off', 'chat', 'advise', 'full'];
const RANK: Record<Rung, number> = { off: 0, chat: 1, advise: 2, full: 3 };

const ok = <T>(value: T) => ({ kind: 'measured' as const, value });
const UNM = { kind: 'unmeasured' as const, why: 'not read in this case' };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Due facts for an in-progress request at `full`, nothing wrong anywhere: the answer is `no-news`. */
const facts = (over: Partial<Facts> = {}): Facts => ({
  state: 'in-progress', followUpAt: NOW, nudges: 0, rung: ok<Rung>('full'), rungUnmeasuredSince: null, laneCadenceMs: CAD,
  coordinatorDead: ok(false), stallRepeated: ok(false), linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 1_000 }]), ...over,
});

// --------------------------------------------------------------------------------------------------------- the oracle

/** Table 3, row by row, first match; the skipped list built the way the contract words it. */
function oracle(f: Facts, now: number): Action {
  // row 1
  if (NO_CLOCK.includes(f.state) || f.followUpAt === null) return { kind: 'none' };
  // row 2
  if (now < f.followUpAt) return { kind: 'none' };
  // rows 3 and 4
  if (f.rung.kind === 'unmeasured') {
    const since = f.rungUnmeasuredSince;
    if (since === null) return { kind: 'hold', stampSince: now };
    if (now - since < HOLD_PASSES * f.laneCadenceMs) return { kind: 'hold', stampSince: null };
    return { kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: unmeasured' };
  }
  // row 5
  if (f.rung.value === 'chat') return { kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: chat' };
  if (f.rung.value === 'off') return { kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: off' };
  // row 6
  if (f.nudges >= 2) return { kind: 'needs-you', reason: 'two-silent-nudges', evidence: `nudges: ${f.nudges}` };
  // row 7
  if (f.state === 'received' || f.state === 'declined') return { kind: 'follow-up', reason: 'not-routed', skipped: [] };
  const skipped: Input[] = [];
  // row 8
  if (f.coordinatorDead.kind === 'unmeasured') skipped.push('coordinatorDead');
  else if (f.coordinatorDead.value) return { kind: 'follow-up', reason: 'coordinator-dead', skipped };
  // row 9
  if (f.stallRepeated.kind === 'unmeasured') skipped.push('stallRepeated');
  else if (f.stallRepeated.value) return { kind: 'follow-up', reason: 'stall-repeated', skipped };
  // row 10
  if (f.state === 'routed') return { kind: 'follow-up', reason: 'no-ack', skipped };
  // row 11 (the state is in-progress here, so its interval is a day)
  if (f.linkedRuns.kind === 'unmeasured') skipped.push('linkedRuns');
  else if (f.linkedRuns.value.some((r) => r.open && (r.lastActAt === null || now - r.lastActAt > DAY))) {
    return { kind: 'follow-up', reason: 'run-quiet', skipped };
  } else if (f.state === 'in-progress' && f.linkedRuns.value.length === 0) {
    // row 12
    return { kind: 'follow-up', reason: 'no-linked-work', skipped };
  }
  // row 13
  return { kind: 'follow-up', reason: 'no-news', skipped };
}

// ------------------------------------------------------------------------------------------------------------ the sweep

const NUDGES = [0, 1, 2, 3];
const TRI: readonly (FollowUpTri)[] = [ok(true), ok(false), UNM];
type FollowUpTri = Facts['coordinatorDead'];
const linkedVariants = (now: number): Facts['linkedRuns'][] => [
  UNM,
  ok<Runs>([]),
  ok<Runs>([{ open: true, lastActAt: now - 2 * DAY }]),   // one open run, quiet
  ok<Runs>([{ open: true, lastActAt: now - 1_000 }]),     // one open run, active
  ok<Runs>([{ open: false, lastActAt: now - 2 * DAY }]),  // a closed run only
  ok<Runs>([{ open: true, lastActAt: null }]),            // an open run that never acted
];

/** Every combination of the plan's sweep: state, rung (and unmeasured), nudges, both owner flags, linked runs, now, the stamp. */
function* sweep(): Generator<{ f: Facts; now: number }> {
  const rungs: Facts['rung'][] = [...RUNGS.map((r) => ok<Rung>(r)), UNM];
  for (const state of ALL_STATES) {
    for (const now of [NOW - 1, NOW, NOW + 1]) {                                   // before, at, after followUpAt
      for (const since of [null, now - (HOLD_PASSES - 1) * CAD, now - HOLD_PASSES * CAD]) { // unset, 29 passes old, 30 passes old
        for (const rung of rungs) {
          for (const nudges of NUDGES) {
            for (const coordinatorDead of TRI) {
              for (const stallRepeated of TRI) {
                for (const linkedRuns of linkedVariants(now)) {
                  yield { f: facts({ state, rung, nudges, coordinatorDead, stallRepeated, linkedRuns, rungUnmeasuredSince: since }), now };
                }
              }
            }
          }
        }
      }
    }
  }
}
const where = (f: Facts, now: number): string => JSON.stringify({ f, now });

// ------------------------------------------------------------------------------------------------------------ followUpDue

export function followUpDueCases(m: M): Record<string, SuiteCase> {
  // `reason` and `skipped` are read off the answer without narrowing first: an absent one is undefined, which the cases then see.
  const due = (f: Facts, now = NOW) => m.followUpDue(f, now) as Action & { reason?: string; skipped?: readonly Input[] };
  const cases: Record<string, SuiteCase> = {};

  // ---- Table 3, one named case per row, in order
  cases['row 1: a state without a clock (unclocked or terminal) is none, due and armed or not'] = () => {
    for (const state of NO_CLOCK) {
      expect(due(facts({ state })), state).toEqual({ kind: 'none' });
      expect(due(facts({ state, nudges: 5, rung: ok<Rung>('chat') })), `${state} chat`).toEqual({ kind: 'none' });
      expect(due(facts({ state, rung: UNM })), `${state} unmeasured`).toEqual({ kind: 'none' });
    }
  };
  for (const state of NO_CLOCK) {
    const kindOf = UNCLOCKED.includes(state) ? 'unclocked' : 'terminal';
    cases[`row 1: ${state} (${kindOf}) is none even when its clock is set and long past`] = () => {
      expect(due(facts({ state, followUpAt: NOW - DAY }), NOW + DAY)).toEqual({ kind: 'none' });
    };
  }
  cases['row 1: a clocked state with a null followUpAt is none, never hold or needs-you'] = () => {
    for (const state of CLOCKED) {
      expect(due(facts({ state, followUpAt: null })), state).toEqual({ kind: 'none' });
      expect(due(facts({ state, followUpAt: null, rung: UNM })), `${state} unmeasured`).toEqual({ kind: 'none' });
      expect(due(facts({ state, followUpAt: null, rung: ok<Rung>('off'), nudges: 4 })), `${state} off`).toEqual({ kind: 'none' });
    }
  };
  cases['row 2: before followUpAt is none, whatever else is wrong (rung, nudges, an unmeasured ladder)'] = () => {
    for (const state of CLOCKED) {
      expect(due(facts({ state, followUpAt: NOW + 1 })), state).toEqual({ kind: 'none' });
      expect(due(facts({ state, followUpAt: NOW + 1, rung: UNM })), `${state} unmeasured`).toEqual({ kind: 'none' });
      expect(due(facts({ state, followUpAt: NOW + 1, rung: ok<Rung>('chat'), nudges: 9 })), `${state} chat`).toEqual({ kind: 'none' });
    }
  };
  cases['row 3: an unmeasured ladder with no stamp holds and asks for the stamp to be set to now'] = () => {
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: null }))).toEqual({ kind: 'hold', stampSince: NOW });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: null }), NOW + 5_000)).toEqual({ kind: 'hold', stampSince: NOW + 5_000 });
    for (const state of CLOCKED) {
      expect(due(facts({ state, rung: UNM, rungUnmeasuredSince: null, nudges: 3 })), state).toEqual({ kind: 'hold', stampSince: NOW });
    }
  };
  cases['row 3: an unmeasured ladder with a young stamp holds and keeps the stamp (stampSince null)'] = () => {
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 10 * CAD }))).toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW }))).toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 10 * CAD, nudges: 3, state: 'routed' })))
      .toEqual({ kind: 'hold', stampSince: null });
  };
  cases['row 4: an unmeasured ladder whose stamp is 30 passes old or more is needs-you due-unarmed, evidence rung: unmeasured'] = () => {
    const want = { kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: unmeasured' };
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 30 * CAD }))).toEqual(want);
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 31 * CAD }))).toEqual(want);
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 1_000 * CAD, nudges: 3 }))).toEqual(want);
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 30 * CAD, state: 'received' }))).toEqual(want);
  };
  cases['row 5: a measured chat is needs-you due-unarmed, evidence rung: chat'] = () => {
    for (const state of CLOCKED) {
      expect(due(facts({ state, rung: ok<Rung>('chat') })), state)
        .toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: chat' });
    }
  };
  cases['row 5: a measured off is needs-you due-unarmed, evidence rung: off'] = () => {
    for (const state of CLOCKED) {
      expect(due(facts({ state, rung: ok<Rung>('off') })), state)
        .toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: off' });
    }
  };
  cases['row 5 before row 6: chat or off with nudges 2 and more is due-unarmed, not two-silent-nudges'] = () => {
    expect(due(facts({ rung: ok<Rung>('chat'), nudges: 2 }))).toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: chat' });
    expect(due(facts({ rung: ok<Rung>('off'), nudges: 7 }))).toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: off' });
  };
  cases['row 6: two nudges or more at advise or full is needs-you two-silent-nudges, evidence nudges: <n>'] = () => {
    for (const rung of ['advise', 'full'] as const) {
      expect(due(facts({ rung: ok<Rung>(rung), nudges: 2 })), `${rung} 2`)
        .toEqual({ kind: 'needs-you', reason: 'two-silent-nudges', evidence: 'nudges: 2' });
      expect(due(facts({ rung: ok<Rung>(rung), nudges: 3 })), `${rung} 3`)
        .toEqual({ kind: 'needs-you', reason: 'two-silent-nudges', evidence: 'nudges: 3' });
    }
  };
  cases['row 6 before row 7: a received or declined request with two nudges is two-silent-nudges, not not-routed'] = () => {
    for (const state of ['received', 'declined'] as const) {
      expect(due(facts({ state, nudges: 2 })), state).toEqual({ kind: 'needs-you', reason: 'two-silent-nudges', evidence: 'nudges: 2' });
    }
  };
  cases['row 6: one nudge is not enough (nudges 0 and 1 reach the follow-up rows)'] = () => {
    for (const nudges of [0, 1]) expect(due(facts({ nudges })).kind, `${nudges}`).toBe('follow-up');
  };
  cases['row 7: a received or declined request is a follow-up not-routed with nothing skipped, at advise and at full'] = () => {
    for (const state of ['received', 'declined'] as const) {
      for (const rung of ['advise', 'full'] as const) {
        expect(due(facts({ state, rung: ok<Rung>(rung) })), `${state} ${rung}`)
          .toEqual({ kind: 'follow-up', reason: 'not-routed', skipped: [] });
      }
    }
  };
  cases['row 7: no owner input is read: dead, repeated or unmeasured inputs change nothing, and nothing is listed'] = () => {
    for (const state of ['received', 'declined'] as const) {
      const want = { kind: 'follow-up', reason: 'not-routed', skipped: [] };
      expect(due(facts({ state, coordinatorDead: ok(true), stallRepeated: ok(true) })), `${state} true`).toEqual(want);
      expect(due(facts({ state, coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: UNM })), `${state} unmeasured`).toEqual(want);
    }
  };
  cases['row 8: a dead coordinator is a follow-up coordinator-dead, nothing skipped'] = () => {
    expect(due(facts({ state: 'in-progress', coordinatorDead: ok(true) })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
    expect(due(facts({ state: 'routed', coordinatorDead: ok(true) })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
  };
  cases['row 8 before row 9: dead and repeated at once is coordinator-dead'] = () => {
    expect(due(facts({ coordinatorDead: ok(true), stallRepeated: ok(true) })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
  };
  cases['row 8 before rows 10 to 12: dead beats no-ack, run-quiet and no-linked-work'] = () => {
    expect(due(facts({ state: 'routed', coordinatorDead: ok(true) })).kind).toBe('follow-up');
    expect(due(facts({ coordinatorDead: ok(true), linkedRuns: ok<Runs>([]) })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
    expect(due(facts({ coordinatorDead: ok(true), linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 2 * DAY }]) })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
  };
  cases['row 9: a repeated stall rung is a follow-up stall-repeated, nothing skipped when the coordinator measured alive'] = () => {
    expect(due(facts({ state: 'in-progress', stallRepeated: ok(true) })))
      .toEqual({ kind: 'follow-up', reason: 'stall-repeated', skipped: [] });
    expect(due(facts({ state: 'routed', stallRepeated: ok(true) }))).toEqual({ kind: 'follow-up', reason: 'stall-repeated', skipped: [] });
  };
  cases['row 9: a repeated stall with an unmeasured coordinator lists coordinatorDead'] = () => {
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: ok(true) })))
      .toEqual({ kind: 'follow-up', reason: 'stall-repeated', skipped: ['coordinatorDead'] });
  };
  cases['row 9 before rows 10 to 12: repeated beats no-ack, run-quiet and no-linked-work'] = () => {
    expect(due(facts({ state: 'routed', stallRepeated: ok(true) })).reason).toBe('stall-repeated');
    expect(due(facts({ stallRepeated: ok(true), linkedRuns: ok<Runs>([]) })))
      .toEqual({ kind: 'follow-up', reason: 'stall-repeated', skipped: [] });
  };
  cases['row 10: a routed request with nothing else wrong is no-ack, even with a quiet open run'] = () => {
    expect(due(facts({ state: 'routed' }))).toEqual({ kind: 'follow-up', reason: 'no-ack', skipped: [] });
    expect(due(facts({ state: 'routed', linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 3 * DAY }]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-ack', skipped: [] });
    expect(due(facts({ state: 'routed', linkedRuns: ok<Runs>([]) }))).toEqual({ kind: 'follow-up', reason: 'no-ack', skipped: [] });
  };
  cases['row 11: an in-progress request with an open run quiet for over a day is run-quiet'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - DAY - 1 }]) })))
      .toEqual({ kind: 'follow-up', reason: 'run-quiet', skipped: [] });
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 5 * DAY }]) })))
      .toEqual({ kind: 'follow-up', reason: 'run-quiet', skipped: [] });
  };
  cases['row 11: an open run that never acted is quiet'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: null }]) })))
      .toEqual({ kind: 'follow-up', reason: 'run-quiet', skipped: [] });
  };
  cases['row 11: the quiet run is any open run, among others; a closed quiet run is not'] = () => {
    const active = { open: true, lastActAt: NOW - 1_000 };
    const quiet = { open: true, lastActAt: NOW - 2 * DAY };
    const closedOld = { open: false, lastActAt: NOW - 2 * DAY };
    expect(due(facts({ linkedRuns: ok<Runs>([active, quiet]) })).reason).toBe('run-quiet');
    expect(due(facts({ linkedRuns: ok<Runs>([quiet, active]) })).reason).toBe('run-quiet');
    expect(due(facts({ linkedRuns: ok<Runs>([closedOld, active]) })).reason).toBe('no-news');
    expect(due(facts({ linkedRuns: ok<Runs>([closedOld, { open: false, lastActAt: null }]) })).reason).toBe('no-news');
  };
  cases['row 11 before row 12: a quiet open run is run-quiet, not no-linked-work'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 2 * DAY }]) })).reason).toBe('run-quiet');
  };
  cases['row 12: an in-progress request with no linked run is no-linked-work'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([]) }))).toEqual({ kind: 'follow-up', reason: 'no-linked-work', skipped: [] });
  };
  cases['row 13: an in-progress request with an active open run is no-news'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - 1_000 }]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: [] });
  };
  cases['row 13: an in-progress request whose only linked runs are closed is no-news, not no-linked-work'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: false, lastActAt: NOW - 2 * DAY }]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: [] });
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: false, lastActAt: null }]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: [] });
  };
  cases['advise behaves as full on rows 7 to 13'] = () => {
    for (const f of [
      facts({ state: 'received' }), facts({ state: 'routed' }), facts({ coordinatorDead: ok(true) }), facts({ stallRepeated: ok(true) }),
      facts({ linkedRuns: ok<Runs>([]) }), facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: null }]) }), facts(),
      facts({ nudges: 2 }),
    ]) expect(due({ ...f, rung: ok<Rung>('advise') }), where(f, NOW)).toEqual(due({ ...f, rung: ok<Rung>('full') }));
  };

  // ---- the boundaries
  cases['boundary: now one before followUpAt is none, at it is due, one after it is due'] = () => {
    expect(due(facts({ followUpAt: NOW }), NOW - 1)).toEqual({ kind: 'none' });
    expect(due(facts({ followUpAt: NOW }), NOW).kind).toBe('follow-up');
    expect(due(facts({ followUpAt: NOW }), NOW + 1).kind).toBe('follow-up');
    expect(due(facts({ followUpAt: NOW, rung: ok<Rung>('chat') }), NOW - 1).kind).toBe('none');
    expect(due(facts({ followUpAt: NOW, rung: ok<Rung>('chat') }), NOW).kind).toBe('needs-you');
    expect(due(facts({ followUpAt: 0 }), 0).kind).toBe('follow-up');
    expect(due(facts({ followUpAt: 0 }), -1).kind).toBe('none');
  };
  cases['boundary: rungUnmeasuredSince at 29 passes old holds, at 30 passes old is needs-you, at 31 stays needs-you'] = () => {
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 29 * CAD }))).toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 30 * CAD + 1 }))).toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 30 * CAD })).kind).toBe('needs-you');
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 31 * CAD })).kind).toBe('needs-you');
  };
  cases['boundary: the hold is 30 passes of the lane\'s own cadence, not a fixed span'] = () => {
    const slow = 600_000; // a ten-minute lane
    expect(due(facts({ laneCadenceMs: slow, rung: UNM, rungUnmeasuredSince: NOW - 30 * slow + 1 })))
      .toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ laneCadenceMs: slow, rung: UNM, rungUnmeasuredSince: NOW - 30 * slow })).kind).toBe('needs-you');
    expect(due(facts({ laneCadenceMs: slow, rung: UNM, rungUnmeasuredSince: NOW - 30 * CAD })), 'a minute\'s worth').toEqual({
      kind: 'hold', stampSince: null,
    });
    const fast = 1_000; // a one-second lane
    expect(due(facts({ laneCadenceMs: fast, rung: UNM, rungUnmeasuredSince: NOW - 29_999 }))).toEqual({ kind: 'hold', stampSince: null });
    expect(due(facts({ laneCadenceMs: fast, rung: UNM, rungUnmeasuredSince: NOW - 30_000 })).kind).toBe('needs-you');
  };
  cases['boundary: an unset stamp asks for now (the instant given), a set stamp asks for nothing'] = () => {
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: null }), NOW + 123)).toEqual({ kind: 'hold', stampSince: NOW + 123 });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: 0 }), NOW))
      .toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: unmeasured' });
    expect(due(facts({ rung: UNM, rungUnmeasuredSince: NOW - 1 }))).toEqual({ kind: 'hold', stampSince: null });
  };
  cases['boundary: an open run is quiet only when its last act is MORE than the state\'s interval old'] = () => {
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - DAY }]) })).reason).toBe('no-news');
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - DAY + 1 }]) })).reason).toBe('no-news');
    expect(due(facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - DAY - 1 }]) })).reason).toBe('run-quiet');
    const anHourQuiet = facts({ linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW - HOUR - 1 }]) });
    expect(due(anHourQuiet).reason, 'an hour is not the interval').toBe('no-news');
  };
  cases['boundary: nudges 1 follows up, nudges 2 asks the operator'] = () => {
    expect(due(facts({ nudges: 1 })).kind).toBe('follow-up');
    expect(due(facts({ nudges: 2 })).kind).toBe('needs-you');
  };

  // ---- the evidence strings, exactly
  cases['evidence: the three strings of needs-you are exact'] = () => {
    const ev = (f: Facts): string => {
      const a = due(f);
      return a.kind === 'needs-you' ? a.evidence : `(${a.kind})`;
    };
    expect(ev(facts({ rung: UNM, rungUnmeasuredSince: 0 }))).toBe('rung: unmeasured');
    expect(ev(facts({ rung: ok<Rung>('chat') }))).toBe('rung: chat');
    expect(ev(facts({ rung: ok<Rung>('off') }))).toBe('rung: off');
    expect(ev(facts({ nudges: 2 }))).toBe('nudges: 2');
    expect(ev(facts({ nudges: 3 }))).toBe('nudges: 3');
    expect(ev(facts({ nudges: 12 }))).toBe('nudges: 12');
  };

  // ---- the skipped list
  cases['skipped: an in-progress request with all three unmeasured is no-news listing all three in order'] = () => {
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: UNM })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: ['coordinatorDead', 'stallRepeated', 'linkedRuns'] });
  };
  cases['skipped: a routed request with all three unmeasured is no-ack listing only the two it reached'] = () => {
    expect(due(facts({ state: 'routed', coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: UNM })))
      .toEqual({ kind: 'follow-up', reason: 'no-ack', skipped: ['coordinatorDead', 'stallRepeated'] });
  };
  cases['skipped: a measured true coordinatorDead stops the read: stallRepeated unmeasured after it is not listed'] = () => {
    expect(due(facts({ coordinatorDead: ok(true), stallRepeated: UNM, linkedRuns: UNM })))
      .toEqual({ kind: 'follow-up', reason: 'coordinator-dead', skipped: [] });
  };
  cases['skipped: a measured true stallRepeated stops the read after it, keeping what came before it'] = () => {
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: ok(true), linkedRuns: UNM })))
      .toEqual({ kind: 'follow-up', reason: 'stall-repeated', skipped: ['coordinatorDead'] });
  };
  cases['skipped: a measured false is not unmeasured and is never listed'] = () => {
    expect(due(facts({ coordinatorDead: ok(false), stallRepeated: ok(false), linkedRuns: UNM })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: ['linkedRuns'] });
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: ok(false), linkedRuns: ok<Runs>([{ open: true, lastActAt: NOW }]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-news', skipped: ['coordinatorDead'] });
    expect(due(facts({ coordinatorDead: ok(false), stallRepeated: UNM, linkedRuns: ok<Runs>([]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-linked-work', skipped: ['stallRepeated'] });
  };
  cases['skipped: linkedRuns appears once, whether the matched row is 11, 12 or 13 (rows 11 and 12 read one input)'] = () => {
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: UNM })).skipped?.filter((i) => i === 'linkedRuns'))
      .toEqual(['linkedRuns']);
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: ok<Runs>([]) })))
      .toEqual({ kind: 'follow-up', reason: 'no-linked-work', skipped: ['coordinatorDead', 'stallRepeated'] });
    expect(due(facts({ coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: ok<Runs>([{ open: true, lastActAt: null }]) })))
      .toEqual({ kind: 'follow-up', reason: 'run-quiet', skipped: ['coordinatorDead', 'stallRepeated'] });
  };
  cases['skipped: row 7 lists nothing, whatever is unmeasured'] = () => {
    for (const state of ['received', 'declined'] as const) {
      expect(due(facts({ state, coordinatorDead: UNM, stallRepeated: UNM, linkedRuns: UNM })).skipped, state).toEqual([]);
    }
  };
  cases['skipped: the answer lists inputs in the fixed order, however the facts were written'] = () => {
    const a = due(facts({ linkedRuns: UNM, stallRepeated: UNM, coordinatorDead: UNM }));
    expect(a.kind === 'follow-up' ? a.skipped : null).toEqual(['coordinatorDead', 'stallRepeated', 'linkedRuns']);
  };

  // ---- the exhaustive sweep, one case
  cases['sweep: every state x rung x nudges x owner inputs x linked runs x now x stamp answers what the oracle (Table 3) answers'] = () => {
    for (const { f, now } of sweep()) {
      const got = due(f, now);
      const want = oracle(f, now);
      if (!same(got, want)) expect(got, `sweep ${where(f, now)}`).toEqual(want);
    }
  };

  // ---- the four properties, each over the same sweep
  cases['property 1: an unmeasured owner input changes only the reason, never the kind'] = () => {
    for (const { f, now } of sweep()) {
      const kind = due(f, now).kind;
      for (const input of ['coordinatorDead', 'stallRepeated', 'linkedRuns'] as const) {
        const kind2 = due({ ...f, [input]: UNM }, now).kind;
        if (kind2 !== kind) expect(kind2, `property 1, ${input} unmeasured: ${where(f, now)}`).toBe(kind);
      }
    }
  };
  cases[
    'property 2: a later now never turns a follow-up or needs-you into none or hold; more nudges never turn needs-you into follow-up'
  ] = () => {
    for (const { f, now } of sweep()) {
      const a = due(f, now);
      if (a.kind === 'follow-up' || a.kind === 'needs-you') {
        for (const later of [now + 1, now + HOUR, now + 3 * DAY]) {
          const b = due(f, later);
          if (b.kind === 'none' || b.kind === 'hold') expect(b.kind, `property 2, later ${later}: ${where(f, now)}`).toBe(a.kind);
        }
      }
      if (a.kind === 'needs-you') {
        for (const more of [f.nudges + 1, f.nudges + 5]) {
          const b = due({ ...f, nudges: more }, now);
          if (b.kind === 'follow-up') expect(b.kind, `property 2, nudges ${more}: ${where(f, now)}`).toBe('needs-you');
        }
      }
    }
  };
  cases['property 3: a lower measured rung never yields a follow-up where a higher one yields needs-you'] = () => {
    for (const { f, now } of sweep()) {
      if (f.rung.kind !== 'measured') continue;
      const hi = f.rung.value;
      if (due(f, now).kind !== 'needs-you') continue;
      for (const lo of RUNGS.filter((r) => RANK[r] < RANK[hi])) {
        const b = due({ ...f, rung: ok<Rung>(lo) }, now);
        if (b.kind === 'follow-up') expect(b.kind, `property 3, ${hi} needs-you but ${lo} follows up: ${where(f, now)}`).toBe('needs-you');
      }
    }
  };
  cases['property 4: an unmeasured ladder is not a lower rung: hold, then needs-you at 30 passes, never a follow-up'] = () => {
    for (const { f, now } of sweep()) {
      if (f.rung.kind !== 'unmeasured') continue;
      const a = due(f, now);
      const ctx = `property 4: ${where(f, now)}`;
      if (a.kind === 'follow-up') expect(a.kind, ctx).not.toBe('follow-up');
      const live = CLOCKED.includes(f.state) && f.followUpAt !== null && now >= f.followUpAt;
      if (!live) {
        if (a.kind !== 'none') expect(a, ctx).toEqual({ kind: 'none' });
      } else if (f.rungUnmeasuredSince === null) {
        if (!same(a, { kind: 'hold', stampSince: now })) expect(a, ctx).toEqual({ kind: 'hold', stampSince: now });
      } else if (now - f.rungUnmeasuredSince < HOLD_PASSES * f.laneCadenceMs) {
        if (!same(a, { kind: 'hold', stampSince: null })) expect(a, ctx).toEqual({ kind: 'hold', stampSince: null });
      } else if (a.kind !== 'needs-you' || a.reason !== 'due-unarmed') {
        expect(a, ctx).toEqual({ kind: 'needs-you', reason: 'due-unarmed', evidence: 'rung: unmeasured' });
      }
    }
  };

  return cases;
}

// ---------------------------------------------------------------------------------------------------------- followUpStreak

const streakIn = (over: Partial<Streak> = {}): Streak => ({
  state: 'in-progress', followUpAt: NOW, movedAt: null, movement: ok<number | null>(null), newsAt: null, newsSeenAt: null,
  newsResets: 0, ...over,
});
/** What the input alone says: nothing reset, the stamps as given, then the overrides. */
const stay = (f: Streak, over: Partial<Stamps> = {}): Stamps => ({
  nudgesReset: false, movedAt: f.movedAt, newsSeenAt: f.newsSeenAt, newsResets: f.newsResets, followUpAt: f.followUpAt, ...over,
});

export function followUpStreakCases(m: M): Record<string, SuiteCase> {
  const run = (f: Streak): Stamps => m.followUpStreak(f);
  const V = NOW + 1_000;  // a movement's instant
  const N = NOW + 2_000;  // a piece of news's instant
  return {
    'movement resets the streak and pushes the clock a day on for an in-progress request': () => {
      const f = streakIn({ movement: ok(V), newsResets: 2 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: null, newsResets: 0, followUpAt: V + DAY });
    },
    'movement pushes the clock an hour on for received, routed and declined': () => {
      for (const state of ['received', 'routed', 'declined'] as const) {
        const f = streakIn({ state, movement: ok(V) });
        expect(run(f), state).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: null, newsResets: 0, followUpAt: V + HOUR });
      }
    },
    'movement never pulls the clock in: a clock already later than the push stays': () => {
      const later = V + 3 * DAY;
      expect(run(streakIn({ movement: ok(V), followUpAt: later }))).toEqual({
        nudgesReset: true, movedAt: V, newsSeenAt: null, newsResets: 0, followUpAt: later,
      });
      expect(run(streakIn({ state: 'routed', movement: ok(V), followUpAt: V + HOUR + 1 })).followUpAt).toBe(V + HOUR + 1);
      expect(run(streakIn({ state: 'routed', movement: ok(V), followUpAt: V + HOUR })).followUpAt).toBe(V + HOUR);
      expect(run(streakIn({ state: 'routed', movement: ok(V), followUpAt: V + HOUR - 1 })).followUpAt).toBe(V + HOUR);
    },
    'movement keeps newsSeenAt as given and resets the news count to zero': () => {
      const f = streakIn({ movement: ok(V), newsSeenAt: NOW - 5, newsResets: 1 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: NOW - 5, newsResets: 0, followUpAt: V + DAY });
    },
    'movement after a recorded movedAt resets; at or before it does nothing': () => {
      const f = (v: number) => streakIn({ movedAt: V, movement: ok(v), newsResets: 1 });
      expect(run(f(V + 1))).toEqual({ nudgesReset: true, movedAt: V + 1, newsSeenAt: null, newsResets: 0, followUpAt: V + 1 + DAY });
      expect(run(f(V))).toEqual(stay(f(V)));
      expect(run(f(V - 1))).toEqual(stay(f(V - 1)));
      expect(run(f(V - 1)).nudgesReset).toBe(false);
    },
    'movement of zero against a null movedAt is a movement (a null movedAt is the only gate, not truthiness)': () => {
      const f = streakIn({ movement: ok(0), movedAt: null, followUpAt: 0 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: 0, newsSeenAt: null, newsResets: 0, followUpAt: DAY });
      expect(run(streakIn({ movement: ok(0), movedAt: 0 }))).toEqual(stay(streakIn({ movement: ok(0), movedAt: 0 })));
    },
    'a measured null movement resets nothing': () => {
      const f = streakIn({ movement: ok<number | null>(null), movedAt: V, newsResets: 2 });
      expect(run(f)).toEqual(stay(f));
    },
    'an unmeasured movement resets nothing': () => {
      const f = streakIn({ movement: UNM, movedAt: V, newsResets: 2 });
      expect(run(f)).toEqual(stay(f));
      expect(run(streakIn({ movement: UNM }))).toEqual(stay(streakIn({ movement: UNM })));
    },
    'the first news pushes the clock a day on (in-progress) and counts one': () => {
      const f = streakIn({ newsAt: N });
      expect(run(f)).toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 1, followUpAt: N + DAY });
    },
    'the first news pushes the clock an hour on for received, routed and declined': () => {
      for (const state of ['received', 'routed', 'declined'] as const) {
        expect(run(streakIn({ state, newsAt: N })), state)
          .toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 1, followUpAt: N + HOUR });
      }
    },
    'the second news pushes the clock and counts two': () => {
      const f = streakIn({ newsAt: N, newsSeenAt: N - 500, newsResets: 1 });
      expect(run(f)).toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 2, followUpAt: N + DAY });
    },
    'the third news (newsResets 2) only moves newsSeenAt: the clock and the count stay': () => {
      const f = streakIn({ newsAt: N, newsSeenAt: N - 500, newsResets: 2, followUpAt: NOW });
      expect(run(f)).toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 2, followUpAt: NOW });
      const g = streakIn({ state: 'routed', newsAt: N, newsSeenAt: null, newsResets: 5, followUpAt: NOW });
      expect(run(g)).toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 5, followUpAt: NOW });
    },
    'news never pulls the clock in: a clock later than the push stays': () => {
      const later = N + 3 * DAY;
      expect(run(streakIn({ newsAt: N, followUpAt: later }))).toEqual({
        nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 1, followUpAt: later,
      });
      expect(run(streakIn({ state: 'routed', newsAt: N, followUpAt: N + HOUR + 1 })).followUpAt).toBe(N + HOUR + 1);
      expect(run(streakIn({ state: 'routed', newsAt: N, followUpAt: N + HOUR - 1 })).followUpAt).toBe(N + HOUR);
    },
    'news at or before newsSeenAt does nothing': () => {
      const f = (newsAt: number) => streakIn({ newsAt, newsSeenAt: N, newsResets: 1 });
      expect(run(f(N))).toEqual(stay(f(N)));
      expect(run(f(N - 1))).toEqual(stay(f(N - 1)));
      expect(run(f(N + 1))).toEqual(stay(f(N + 1), { newsSeenAt: N + 1, newsResets: 2, followUpAt: N + 1 + DAY }));
    },
    'no news (a null newsAt) does nothing, and news of zero against a null newsSeenAt is news': () => {
      expect(run(streakIn({ newsAt: null, newsSeenAt: N, newsResets: 1 })))
        .toEqual(stay(streakIn({ newsAt: null, newsSeenAt: N, newsResets: 1 })));
      expect(run(streakIn({ newsAt: 0, newsSeenAt: null, followUpAt: 0 }))).toEqual({
        nudgesReset: false, movedAt: null, newsSeenAt: 0, newsResets: 1, followUpAt: DAY,
      });
    },
    'movement then news in one call: the count resets to zero, then the news counts one': () => {
      const f = streakIn({ movement: ok(V), newsAt: N, newsSeenAt: V - 10, newsResets: 2 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: N, newsResets: 1, followUpAt: N + DAY });
    },
    'movement then news: news older than the movement still counts against newsSeenAt and never pulls the clock in': () => {
      const f = streakIn({ movement: ok(V), newsAt: V - 100, newsSeenAt: V - 200, newsResets: 2 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: V - 100, newsResets: 1, followUpAt: V + DAY });
    },
    'movement with news already seen: only the movement acts': () => {
      const f = streakIn({ movement: ok(V), newsAt: N, newsSeenAt: N, newsResets: 2 });
      expect(run(f)).toEqual({ nudgesReset: true, movedAt: V, newsSeenAt: N, newsResets: 0, followUpAt: V + DAY });
    },
    'an unclocked state keeps a null clock while movement and news still count': () => {
      for (const state of UNCLOCKED) {
        expect(run(streakIn({ state, followUpAt: null, movement: ok(V) })), `${state} movement`).toEqual({
          nudgesReset: true, movedAt: V, newsSeenAt: null, newsResets: 0, followUpAt: null,
        });
        expect(run(streakIn({ state, followUpAt: null, newsAt: N })), `${state} news`).toEqual({
          nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 1, followUpAt: null,
        });
        expect(run(streakIn({ state, followUpAt: null, newsAt: N, newsSeenAt: null, newsResets: 2 })), `${state} third news`).toEqual({
          nudgesReset: false, movedAt: null, newsSeenAt: N, newsResets: 2, followUpAt: null,
        });
      }
    },
    'an unclocked or terminal state keeps whatever clock it had (nothing invents or moves one)': () => {
      for (const state of NO_CLOCK) {
        expect(run(streakIn({ state, followUpAt: NOW + 7, movement: ok(V), newsAt: N })).followUpAt, state).toBe(NOW + 7);
        expect(run(streakIn({ state, followUpAt: NOW + 7, movement: ok(V), newsAt: N })).newsResets, `${state} count`).toBe(1);
      }
    },
    'a clocked state with a null clock stays null, for movement and news alike': () => {
      for (const state of CLOCKED) {
        expect(run(streakIn({ state, followUpAt: null, movement: ok(V) })).followUpAt, `${state} movement`).toBeNull();
        expect(run(streakIn({ state, followUpAt: null, newsAt: N })).followUpAt, `${state} news`).toBeNull();
        expect(run(streakIn({ state, followUpAt: null, movement: ok(V), newsAt: N })), `${state} both`).toEqual({
          nudgesReset: true, movedAt: V, newsSeenAt: N, newsResets: 1, followUpAt: null,
        });
      }
    },
    'an input with nothing new returns the same stamps and nudgesReset false, in every state': () => {
      for (const state of ALL_STATES) {
        const f = streakIn({ state, followUpAt: state === 'in-progress' ? NOW : null, movedAt: V, newsSeenAt: N, newsResets: 2 });
        expect(run(f), state).toEqual(stay(f));
        expect(run(f).nudgesReset, `${state} reset`).toBe(false);
      }
      const g = streakIn({ movedAt: null, newsSeenAt: null, newsResets: 0 });
      expect(run(g)).toEqual({ nudgesReset: false, movedAt: null, newsSeenAt: null, newsResets: 0, followUpAt: NOW });
    },
    'the input is not mutated': () => {
      const f = streakIn({ movement: ok(V), newsAt: N, newsResets: 2 });
      const before = JSON.stringify(f);
      run(f);
      expect(JSON.stringify(f)).toBe(before);
    },
  };
}

// --------------------------------------------------------------------------------------------------------- nextFollowUpAt

export function nextFollowUpAtCases(m: M): Record<string, SuiteCase> {
  const from = NOW;
  const cases: Record<string, SuiteCase> = {};
  const want: Record<RequestState, number | null> = {
    received: from + HOUR, routed: from + HOUR, declined: from + HOUR, 'in-progress': from + DAY,
    blocked: null, 'needs-you': null, 'done-unverified': null, done: null, failed: null, dropped: null,
  };
  for (const state of ALL_STATES) {
    cases[`${state}: ${want[state] === null ? 'null (no clock)' : want[state] === from + HOUR ? 'an hour on' : 'a day on'}`] = () => {
      expect(m.nextFollowUpAt(state, from)).toBe(want[state]);
    };
  }
  cases['the clock counts from the instant given, from zero included'] = () => {
    expect(m.nextFollowUpAt('routed', 0)).toBe(HOUR);
    expect(m.nextFollowUpAt('in-progress', 0)).toBe(DAY);
    expect(m.nextFollowUpAt('received', 1_000)).toBe(1_000 + HOUR);
    expect(m.nextFollowUpAt('declined', 1_000)).toBe(1_000 + HOUR);
    expect(m.nextFollowUpAt('needs-you', 0)).toBeNull();
  };
  cases['every one of the ten states is answered, and only the four clocked ones have a number'] = () => {
    expect(ALL_STATES).toHaveLength(10);
    for (const state of ALL_STATES) expect(m.nextFollowUpAt(state, from) !== null, state).toBe(CLOCKED.includes(state));
  };
  return cases;
}

// -------------------------------------------------------------------------------------------------------- spreadAfterBoot

export function spreadAfterBootCases(m: M): Record<string, SuiteCase> {
  const boot = NOW;
  const at = (i: number): number => boot + GRACE + i * STEP;
  return {
    'orders by followUpAt then id, the first row a grace after the boot and each next row a step later': () => {
      const rows: Rows = [
        { id: 30, followUpAt: boot - 5_000 }, { id: 10, followUpAt: boot - 9_000 }, { id: 20, followUpAt: boot - 7_000 },
      ];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([
        { id: 10, followUpAt: at(0) }, { id: 20, followUpAt: at(1) }, { id: 30, followUpAt: at(2) },
      ]);
    },
    'ties on followUpAt are ordered by id, numerically, whatever the input order': () => {
      const rows: Rows = [
        { id: 10, followUpAt: boot - 10 }, { id: 9, followUpAt: boot - 10 }, { id: 100, followUpAt: boot - 10 },
        { id: 2, followUpAt: boot - 10 },
      ];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([
        { id: 2, followUpAt: at(0) }, { id: 9, followUpAt: at(1) }, { id: 10, followUpAt: at(2) }, { id: 100, followUpAt: at(3) },
      ]);
      expect(m.spreadAfterBoot([...rows].reverse(), boot)).toEqual(m.spreadAfterBoot(rows, boot));
    },
    'time orders before id: an earlier row with a larger id goes first': () => {
      const rows: Rows = [{ id: 1, followUpAt: boot - 1 }, { id: 99, followUpAt: boot - 2 }];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([{ id: 99, followUpAt: at(0) }, { id: 1, followUpAt: at(1) }]);
    },
    'a mix of ties and distinct times': () => {
      const rows: Rows = [
        { id: 5, followUpAt: boot - 10 }, { id: 3, followUpAt: boot - 10 }, { id: 9, followUpAt: boot - 20 }, { id: 1, followUpAt: boot },
      ];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([
        { id: 9, followUpAt: at(0) }, { id: 3, followUpAt: at(1) }, { id: 5, followUpAt: at(2) }, { id: 1, followUpAt: at(3) },
      ]);
    },
    'the grace is ten minutes and the step thirty seconds: spelled out for one and for six rows': () => {
      expect(m.spreadAfterBoot([{ id: 1, followUpAt: boot - 1 }], boot)).toEqual([{ id: 1, followUpAt: boot + 600_000 }]);
      const six: Rows = [1, 2, 3, 4, 5, 6].map((id) => ({ id, followUpAt: boot - 100 + id }));
      expect(m.spreadAfterBoot(six, boot).map((r) => r.followUpAt)).toEqual([
        boot + 600_000, boot + 630_000, boot + 660_000, boot + 690_000, boot + 720_000, boot + 750_000,
      ]);
    },
    'rows due after the boot are left out, and a row exactly at the boot is included': () => {
      const rows: Rows = [
        { id: 2, followUpAt: boot + 1 }, { id: 1, followUpAt: boot }, { id: 3, followUpAt: boot + HOUR }, { id: 4, followUpAt: boot - 1 },
      ];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([{ id: 4, followUpAt: at(0) }, { id: 1, followUpAt: at(1) }]);
    },
    'the index counts only the rows kept: a left-out row in the middle takes no slot': () => {
      const rows: Rows = [{ id: 1, followUpAt: boot - 3 }, { id: 2, followUpAt: boot + 5 }, { id: 3, followUpAt: boot - 1 }];
      expect(m.spreadAfterBoot(rows, boot)).toEqual([{ id: 1, followUpAt: at(0) }, { id: 3, followUpAt: at(1) }]);
    },
    'a row long overdue is spread from the boot, not from its own time': () => {
      expect(m.spreadAfterBoot([{ id: 1, followUpAt: 0 }], boot)).toEqual([{ id: 1, followUpAt: at(0) }]);
    },
    'an empty input answers an empty list': () => {
      expect(m.spreadAfterBoot([], boot)).toEqual([]);
    },
    'an input with no row due at the boot answers an empty list': () => {
      expect(m.spreadAfterBoot([{ id: 1, followUpAt: boot + 1 }, { id: 2, followUpAt: boot + DAY }], boot)).toEqual([]);
    },
    'the answer keeps only each row\'s id and its new time': () => {
      const out = m.spreadAfterBoot([{ id: 7, followUpAt: boot - 1 }], boot);
      expect(out).toHaveLength(1);
      expect(Object.keys(out[0] as object).sort()).toEqual(['followUpAt', 'id']);
    },
    'the input array and its rows are not mutated (frozen, and compared after)': () => {
      const rows: Rows = Object.freeze([
        Object.freeze({ id: 3, followUpAt: boot - 1 }), Object.freeze({ id: 1, followUpAt: boot - 2 }),
        Object.freeze({ id: 2, followUpAt: boot + 9 }),
      ]);
      const before = JSON.stringify(rows);
      const out = m.spreadAfterBoot(rows, boot);
      expect(JSON.stringify(rows)).toBe(before);
      expect(out.map((r) => r.id)).toEqual([1, 3]);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------- rungStampFrom
// Added in fix round 1 (review 4305 F4, F6), written from the ruling: a measured rung clears the stamp, and so does movement that
// reset the streak; otherwise the stamp stays as stored.

export function rungStampFromCases(m: M): Record<string, SuiteCase> {
  const STAMP = NOW - 5 * CAD; // a stamp five passes old
  const measured = { kind: 'measured', value: 'full' } as const;
  const unreadable = { kind: 'unmeasured', why: 'the ladder could not be read' } as const;
  return {
    'a measured rung clears a standing stamp, with or without a reset': () => {
      expect(m.rungStampFrom({ rung: measured, stamp: STAMP, streakReset: false })).toBeNull();
      expect(m.rungStampFrom({ rung: measured, stamp: STAMP, streakReset: true })).toBeNull();
    },
    'an unreadable ladder keeps the stamp while the streak goes on': () => {
      expect(m.rungStampFrom({ rung: unreadable, stamp: STAMP, streakReset: false })).toBe(STAMP);
    },
    'movement that reset the streak clears the stamp even while the ladder is unreadable': () => {
      expect(m.rungStampFrom({ rung: unreadable, stamp: STAMP, streakReset: true })).toBeNull();
    },
    'no stamp stays no stamp': () => {
      for (const rung of [measured, unreadable]) for (const streakReset of [false, true]) {
        expect(m.rungStampFrom({ rung, stamp: null, streakReset })).toBeNull();
      }
    },
  };
}
