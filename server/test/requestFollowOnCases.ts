// The follow-on deciders' cases (Overlord W2 done tests B, Task B2; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-done-tests.md §7, Tables 5 and 6, and DT11 in §2), written once as suite cases over a module: `request-follow-on.test.ts`
// runs them against the real `server/src/coord/requestFollowOn.ts`, and the mutant sets run them against each named mutant.
// Every expected word is spelled out here, never read from the code the cases judge. The exhaustive sweeps judge the decider
// against independent oracle functions written below from the plan's tables, not against the decider's own helpers.
import { expect } from 'vitest';
import type { RequestState } from '../../shared/overlordRequests.js';
import type {
  DependencyMove, DependencyTarget, FollowOnAsk, ParentFacts, ParentMove,
} from '../src/coord/requestFollowOn.js';
import type { SuiteCase } from './sim/mutate.js';

export type FollowOnDeciders = typeof import('../src/coord/requestFollowOn.js');

/** The ten request states, written out (never derived from the vocabulary the decider also reads). */
export const ALL_STATES: readonly RequestState[] = [
  'received', 'routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified', 'done', 'failed', 'dropped',
];
const TERMINAL: readonly RequestState[] = ['done', 'failed', 'dropped'];
const isTerminal = (s: RequestState): boolean => TERMINAL.includes(s);

// ---------------------------------------------------------------------------------------------------------------------------
// followOnCandidates

type Moved = { id: number; to: RequestState; parentRequestId: number | null; isParent: boolean };
const moved = (o: Partial<Moved> = {}): Moved => ({ id: 7, to: 'in-progress', parentRequestId: null, isParent: false, ...o });

/** Independent oracle for the candidate list. */
function candidatesOracle(mv: Moved): { id: number; ask: FollowOnAsk }[] {
  const out: { id: number; ask: FollowOnAsk }[] = [];
  if (mv.parentRequestId !== null) out.push({ id: mv.parentRequestId, ask: 'parent' });
  if (mv.isParent) out.push({ id: mv.id, ask: 'parent' });
  if (mv.to === 'blocked') out.push({ id: mv.id, ask: 'dependency' });
  if (mv.to === 'done' || mv.to === 'failed' || mv.to === 'dropped') out.push({ id: mv.id, ask: 'dependents' });
  return out;
}

export function followOnCandidatesCases(m: Pick<FollowOnDeciders, 'followOnCandidates'>): Record<string, SuiteCase> {
  const run = (o: Partial<Moved>) => m.followOnCandidates(moved(o)).map((c) => ({ ...c }));
  return {
    'a plain move with no parent, not a parent, to a non-blocked open state names nothing': () => {
      expect(run({ to: 'in-progress' })).toEqual([]);
      expect(run({ to: 'needs-you' })).toEqual([]);
    },
    'row 1: a moved child names its parent with ask parent': () => {
      expect(run({ parentRequestId: 3 })).toEqual([{ id: 3, ask: 'parent' }]);
    },
    'row 2: a moved parent names itself with ask parent': () => {
      expect(run({ isParent: true })).toEqual([{ id: 7, ask: 'parent' }]);
    },
    'row 3: a move to blocked names itself with ask dependency': () => {
      expect(run({ to: 'blocked' })).toEqual([{ id: 7, ask: 'dependency' }]);
    },
    'row 4: a move to done, failed or dropped names itself with ask dependents': () => {
      for (const to of ['done', 'failed', 'dropped'] as const) expect(run({ to })).toEqual([{ id: 7, ask: 'dependents' }]);
    },
    'done-unverified is not terminal, so it asks no dependents': () => {
      expect(run({ to: 'done-unverified' })).toEqual([]);
    },
    'a parent that ended: its parent, itself as parent, then its dependents, in that order': () => {
      expect(run({ to: 'done', parentRequestId: 3, isParent: true })).toEqual([
        { id: 3, ask: 'parent' }, { id: 7, ask: 'parent' }, { id: 7, ask: 'dependents' },
      ]);
    },
    'a child that blocked: its parent first, then its own dependency': () => {
      expect(run({ to: 'blocked', parentRequestId: 3 })).toEqual([{ id: 3, ask: 'parent' }, { id: 7, ask: 'dependency' }]);
    },
    'a blocked parent: itself as parent, then dependency': () => {
      expect(run({ to: 'blocked', isParent: true })).toEqual([{ id: 7, ask: 'parent' }, { id: 7, ask: 'dependency' }]);
    },
    'the parent id is the parent request id, not the moved id (parent id 0 is still a parent)': () => {
      expect(run({ id: 9, parentRequestId: 0 })).toEqual([{ id: 0, ask: 'parent' }]);
    },
    'sweep: every state x parent x isParent equals the oracle (40 combinations)': () => {
      let n = 0;
      for (const to of ALL_STATES) {
        for (const parentRequestId of [null, 3]) {
          for (const isParent of [false, true]) {
            const mv = moved({ to, parentRequestId, isParent });
            expect(m.followOnCandidates(mv).map((c) => ({ ...c })), `${to} ${parentRequestId} ${isParent}`)
              .toEqual(candidatesOracle(mv));
            n += 1;
          }
        }
      }
      expect(n).toBe(40);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// followOnAdmit

export function followOnAdmitCases(m: Pick<FollowOnDeciders, 'followOnAdmit'>): Record<string, SuiteCase> {
  return {
    'a fresh candidate under the cap goes': () => {
      expect(m.followOnAdmit({ moves: 0, seen: false })).toBe('go');
      expect(m.followOnAdmit({ moves: 15, seen: false })).toBe('go');
    },
    'a candidate already seen under the cap is seen': () => {
      expect(m.followOnAdmit({ moves: 0, seen: true })).toBe('seen');
      expect(m.followOnAdmit({ moves: 15, seen: true })).toBe('seen');
    },
    'at the cap (16 moves) it is capped, seen or not': () => {
      expect(m.followOnAdmit({ moves: 16, seen: false })).toBe('capped');
      expect(m.followOnAdmit({ moves: 16, seen: true })).toBe('capped');
    },
    'past the cap it is capped, seen or not': () => {
      expect(m.followOnAdmit({ moves: 17, seen: false })).toBe('capped');
      expect(m.followOnAdmit({ moves: 100, seen: true })).toBe('capped');
    },
    'sweep: moves 0 to 40 x seen equals the oracle (82 combinations)': () => {
      let n = 0;
      for (let moves = 0; moves <= 40; moves += 1) {
        for (const seen of [false, true]) {
          const want = moves >= 16 ? 'capped' : seen ? 'seen' : 'go';
          expect(m.followOnAdmit({ moves, seen }), `${moves} ${seen}`).toBe(want);
          n += 1;
        }
      }
      expect(n).toBe(82);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// parentMove

type Child = ParentFacts['children'][number];
const child = (state: RequestState, endedAt: number | null = null, routed = false): Child => ({ state, endedAt, routed });
const parent = (o: Partial<ParentFacts> = {}): ParentFacts => ({
  state: 'in-progress', takenFrom: null, answered: false, answeredAt: null, children: [], ...o,
});
const NEEDS_YOU_FROM: readonly RequestState[] = ['received', 'routed', 'in-progress', 'blocked', 'declined'];

/** Independent oracle for Table 5, written from the rules in the plan. */
function parentOracle(p: ParentFacts): ParentMove | null {
  if (isTerminal(p.state) || p.takenFrom !== null) return null;
  const counts = (c: Child): boolean =>
    !((c.state === 'failed' || c.state === 'dropped') && c.endedAt !== null && p.answeredAt !== null && c.endedAt < p.answeredAt);
  const counting = p.children.filter(counts);
  if (counting.some((c) => c.state === 'failed' || c.state === 'dropped') && NEEDS_YOU_FROM.includes(p.state)) {
    return { move: 'needs-you', reason: 'child-ended' };
  }
  const closable = p.state === 'in-progress' || (p.state === 'needs-you' && p.answered);
  if (counting.length > 0 && counting.every((c) => c.state === 'done') && closable) {
    return { move: 'close-parent', reason: null };
  }
  if (p.state === 'received' && p.children.some((c) => c.routed)) return { move: 'start-parent', reason: null };
  if (p.state === 'needs-you' && p.answered && counting.some((c) => !isTerminal(c.state))) return { move: 'resume-parent', reason: null };
  return null;
}

const NEEDS: ParentMove = { move: 'needs-you', reason: 'child-ended' };
const CLOSE: ParentMove = { move: 'close-parent', reason: null };
const START: ParentMove = { move: 'start-parent', reason: null };
const RESUME: ParentMove = { move: 'resume-parent', reason: null };

export function parentMoveCases(m: Pick<FollowOnDeciders, 'parentMove'>): Record<string, SuiteCase> {
  const pm = (o: Partial<ParentFacts>) => m.parentMove(parent(o));
  return {
    'row 1: a terminal parent moves nothing, whatever its children say': () => {
      for (const state of TERMINAL) {
        expect(pm({ state, children: [child('failed')] }), state).toBeNull();
        expect(pm({ state, children: [child('done')] }), state).toBeNull();
        expect(pm({ state, children: [child('routed', null, true)] }), state).toBeNull();
      }
    },
    'row 1: a parent the operator took (takenFrom set) moves nothing, even with a failed child or all children done': () => {
      expect(pm({ takenFrom: 'in-progress', state: 'needs-you', children: [child('failed')] })).toBeNull();
      expect(pm({ takenFrom: 'in-progress', state: 'needs-you', answered: true, children: [child('done')] })).toBeNull();
      expect(pm({ takenFrom: 'routed', state: 'in-progress', children: [child('done')] })).toBeNull();
    },
    'row 2: a failed child moves an in-progress parent to needs-you, reason child-ended': () => {
      expect(pm({ state: 'in-progress', children: [child('failed', 10)] })).toEqual(NEEDS);
    },
    'row 2: a dropped child does the same': () => {
      expect(pm({ state: 'in-progress', children: [child('dropped', 10)] })).toEqual(NEEDS);
    },
    'row 2: every state the needs-you transition leaves moves, and needs-you and done-unverified do not': () => {
      for (const state of NEEDS_YOU_FROM) expect(pm({ state, children: [child('failed', 10)] }), state).toEqual(NEEDS);
      expect(pm({ state: 'needs-you', children: [child('failed', 10)] })).toBeNull();
      expect(pm({ state: 'done-unverified', children: [child('failed', 10)] })).toBeNull();
    },
    'row 2: one failed child among done children still moves needs-you': () => {
      expect(pm({ children: [child('done'), child('failed', 10), child('done')] })).toEqual(NEEDS);
    },
    'row 2 beats row 3: failed and done children on an in-progress parent is needs-you, not close': () => {
      expect(pm({ state: 'in-progress', children: [child('done', 5), child('failed', 6)] })).toEqual(NEEDS);
    },
    'row 2 beats row 4: a received parent with a routed child and a failed child is needs-you': () => {
      expect(pm({ state: 'received', children: [child('routed', null, true), child('failed', 6)] })).toEqual(NEEDS);
    },
    'row 3: every counting child done on an in-progress parent closes it': () => {
      expect(pm({ state: 'in-progress', children: [child('done', 4)] })).toEqual(CLOSE);
      expect(pm({ state: 'in-progress', children: [child('done', 4), child('done', 5)] })).toEqual(CLOSE);
    },
    'row 3: a needs-you parent closes only once answered': () => {
      expect(pm({ state: 'needs-you', answered: true, children: [child('done', 4)] })).toEqual(CLOSE);
      expect(pm({ state: 'needs-you', answered: false, children: [child('done', 4)] })).toBeNull();
    },
    'row 3: no children at all is not a close (at least one must count)': () => {
      expect(pm({ state: 'in-progress', children: [] })).toBeNull();
      expect(pm({ state: 'needs-you', answered: true, children: [] })).toBeNull();
    },
    'row 3: an open child blocks the close': () => {
      expect(pm({ state: 'in-progress', children: [child('done', 4), child('in-progress')] })).toBeNull();
      expect(pm({ state: 'in-progress', children: [child('done-unverified')] })).toBeNull();
    },
    'row 3: other parent states do not close (received, routed, blocked, declined, done-unverified)': () => {
      for (const state of ['routed', 'blocked', 'declined', 'done-unverified'] as const) {
        expect(pm({ state, children: [child('done', 4)] }), state).toBeNull();
      }
      expect(pm({ state: 'received', children: [child('done', 4)] })).toBeNull();
    },
    'row 3: a failed child that ended before the answer does not count, so the done ones close an answered needs-you parent': () => {
      const kids = [child('failed', 50), child('done', 40)];
      expect(pm({ state: 'needs-you', answered: true, answeredAt: 100, children: kids })).toEqual(CLOSE);
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('dropped', 50), child('done', 40)] })).toEqual(CLOSE);
    },
    'row 4: a received parent with a routed child starts': () => {
      expect(pm({ state: 'received', children: [child('routed', null, true)] })).toEqual(START);
      expect(pm({ state: 'received', children: [child('received'), child('routed', null, true)] })).toEqual(START);
    },
    'row 4: a received parent with no routed child stays': () => {
      expect(pm({ state: 'received', children: [child('received')] })).toBeNull();
      expect(pm({ state: 'received', children: [] })).toBeNull();
    },
    'row 4: only a received parent starts, however routed the child': () => {
      for (const state of ['routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified'] as const) {
        expect(pm({ state, children: [child('routed', null, true)] })?.move, state).not.toBe('start-parent');
      }
    },
    'row 4: an all-done received parent with a routed child starts, never closes': () => {
      expect(pm({ state: 'received', children: [child('done', 4, true)] })).toEqual(START);
    },
    'row 5: an answered needs-you parent with an open child resumes': () => {
      expect(pm({ state: 'needs-you', answered: true, children: [child('in-progress')] })).toEqual(RESUME);
      expect(pm({ state: 'needs-you', answered: true, children: [child('done', 4), child('routed')] })).toEqual(RESUME);
      expect(pm({ state: 'needs-you', answered: true, children: [child('done-unverified')] })).toEqual(RESUME);
    },
    'row 5: an unanswered needs-you parent stays, and so does any other state': () => {
      expect(pm({ state: 'needs-you', answered: false, children: [child('in-progress')] })).toBeNull();
      expect(pm({ state: 'in-progress', answered: true, children: [child('in-progress')] })).toBeNull();
    },
    'row 5: an answered needs-you parent whose children all ended failed stays put (the Overlord routes a new child)': () => {
      expect(pm({ state: 'needs-you', answered: true, answeredAt: 100, children: [child('failed', 50)] })).toBeNull();
      expect(pm({ state: 'needs-you', answered: true, answeredAt: 100, children: [child('failed', 50), child('dropped', 60)] })).toBeNull();
    },
    'row 6: no children, or nothing matching, is none': () => {
      expect(pm({ state: 'in-progress', children: [child('in-progress')] })).toBeNull();
      expect(pm({ state: 'blocked', children: [child('in-progress')] })).toBeNull();
      expect(pm({ state: 'in-progress', children: [] })).toBeNull();
    },
    'counting: a failed child that ended strictly before the answer does not count, so the parent stays': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('failed', 99)] })).toBeNull();
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('dropped', 50)] })).toBeNull();
    },
    'counting: a failed child that ended at the answer time counts': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('failed', 100)] })).toEqual(NEEDS);
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('dropped', 100)] })).toEqual(NEEDS);
    },
    'counting: a failed child that ended after the answer counts': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('failed', 101)] })).toEqual(NEEDS);
    },
    'counting: a failed child with no end time counts, answered or not': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('failed', null)] })).toEqual(NEEDS);
    },
    'counting: with no answer on record every failed child counts, whatever its end time': () => {
      expect(pm({ state: 'in-progress', answeredAt: null, children: [child('failed', 1)] })).toEqual(NEEDS);
      expect(pm({ state: 'in-progress', answeredAt: null, children: [child('dropped', 1)] })).toEqual(NEEDS);
    },
    'counting: an end time before the answer discounts only failed and dropped, never a done child': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('done', 10)] })).toEqual(CLOSE);
    },
    'counting: one discounted and one counting failed child still moves needs-you': () => {
      expect(pm({ state: 'in-progress', answeredAt: 100, children: [child('failed', 50), child('failed', 150)] })).toEqual(NEEDS);
    },
    'counting: the answered flag alone does not discount (it is answeredAt that does)': () => {
      expect(pm({ state: 'in-progress', answered: true, answeredAt: null, children: [child('failed', 50)] })).toEqual(NEEDS);
    },
    'scenario: a parent whose every child failed stays put after the answer': () => {
      expect(pm({
        state: 'needs-you', answered: true, answeredAt: 100, children: [child('failed', 20), child('dropped', 30), child('failed', 99)],
      })).toBeNull();
    },
    'scenario: after the answer the Overlord routes a new child, and the resumed parent resumes': () => {
      expect(pm({
        state: 'needs-you', answered: true, answeredAt: 100, children: [child('failed', 20), child('routed')],
      })).toEqual(RESUME);
    },
    'sweep: every parent x every list of 0, 1 or 2 children equals the oracle (118640 combinations)': () => {
      const parents: ParentFacts[] = [];
      for (const state of ALL_STATES) {
        for (const takenFrom of [null, 'in-progress'] as const) {
          for (const answered of [true, false]) {
            for (const answeredAt of [null, 100]) parents.push(parent({ state, takenFrom, answered, answeredAt }));
          }
        }
      }
      const variants: Child[] = [];
      for (const state of ALL_STATES) {
        for (const endedAt of isTerminal(state) ? [null, 50, 100, 150] : [null]) {
          for (const routed of [false, true]) variants.push(child(state, endedAt, routed));
        }
      }
      const lists: Child[][] = [[]];
      for (const a of variants) lists.push([a]);
      for (const a of variants) for (const b of variants) lists.push([a, b]);
      expect(variants.length).toBe(38);
      expect(lists.length).toBe(1483);
      expect(parents.length).toBe(80);
      let n = 0;
      for (const base of parents) {
        for (const children of lists) {
          const p = { ...base, children };
          const got = m.parentMove(p);
          const want = parentOracle(p);
          if (JSON.stringify(got) !== JSON.stringify(want)) expect(got, JSON.stringify(p)).toEqual(want);
          n += 1;
        }
      }
      expect(n).toBe(118_640);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// dependencyMove

const UNBLOCK: DependencyMove = { move: 'unblock', reason: null };
const ENDED: DependencyMove = { move: 'needs-you', reason: 'dependency-ended' };
const reqT = (state: RequestState): DependencyTarget => ({ kind: 'request', state });
const progT = (state: string, live: boolean, openRuns: number): DependencyTarget => ({ kind: 'programme', state, live, openRuns });
const UNREADABLE: DependencyTarget = { kind: 'unreadable' };

/** Independent oracle for Table 6, written from the rules in the plan. A prefix names a row only with something after its colon
 *  (a bare `request:` or `programme:` names none), as the store's target reader reads it. */
const names = (dependsOn: string, prefix: string): boolean => dependsOn.startsWith(prefix) && dependsOn.length > prefix.length;
function dependencyOracle(dependsOn: string, t: DependencyTarget): DependencyMove | null {
  if (t.kind === 'unreadable' || t.kind === 'absent') return null;
  if (t.kind === 'request') {
    if (!names(dependsOn, 'request:')) return null;
    if (t.state === 'done') return UNBLOCK;
    if (t.state === 'failed' || t.state === 'dropped') return ENDED;
    return null;
  }
  if (!names(dependsOn, 'programme:')) return null;
  if (t.live || t.openRuns !== 0) return null;
  if (t.state === 'done') return UNBLOCK;
  if (t.state === 'abandoned') return ENDED;
  return null;
}

export function dependencyMoveCases(m: Pick<FollowOnDeciders, 'dependencyMove'>): Record<string, SuiteCase> {
  const dm = (dependsOn: string, target: DependencyTarget) => m.dependencyMove({ dependsOn, target });
  return {
    'row 1: an unreadable target moves nothing, for either prefix': () => {
      expect(dm('request:4', UNREADABLE)).toBeNull();
      expect(dm('programme:p', UNREADABLE)).toBeNull();
    },
    'row 1: a target with no row (absent) moves nothing, for either prefix (stage 2: absent and unreadable stay apart)': () => {
      expect(dm('request:4', { kind: 'absent' })).toBeNull();
      expect(dm('programme:p', { kind: 'absent' })).toBeNull();
    },
    'row 1b: a prefix that disagrees with the target kind moves nothing': () => {
      expect(dm('programme:p', reqT('done'))).toBeNull();
      expect(dm('programme:p', reqT('failed'))).toBeNull();
      expect(dm('request:4', progT('done', false, 0))).toBeNull();
      expect(dm('request:4', progT('abandoned', false, 0))).toBeNull();
    },
    'row 1b: no prefix, no colon, an empty string or another prefix moves nothing': () => {
      for (const dependsOn of ['request', 'programme', '', 'other:4', 'requests:4', 'Request:4']) {
        expect(dm(dependsOn, reqT('done')), dependsOn).toBeNull();
        expect(dm(dependsOn, reqT('failed')), dependsOn).toBeNull();
        expect(dm(dependsOn, progT('done', false, 0)), dependsOn).toBeNull();
        expect(dm(dependsOn, progT('abandoned', false, 0)), dependsOn).toBeNull();
      }
    },
    'row 1b: a bare prefix (request: or programme: with nothing after the colon) names no row and moves nothing': () => {
      for (const target of [reqT('done'), reqT('failed'), reqT('dropped'), progT('done', false, 0), progT('abandoned', false, 0)]) {
        expect(dm('request:', target), JSON.stringify(target)).toBeNull();
        expect(dm('programme:', target), JSON.stringify(target)).toBeNull();
      }
      expect(dm('request:x', reqT('done'))).toEqual(UNBLOCK);
      expect(dm('programme:x', progT('done', false, 0))).toEqual(UNBLOCK);
    },
    'row 2: a done request unblocks': () => {
      expect(dm('request:4', reqT('done'))).toEqual(UNBLOCK);
    },
    'row 3: a failed or dropped request needs you, reason dependency-ended': () => {
      expect(dm('request:4', reqT('failed'))).toEqual(ENDED);
      expect(dm('request:4', reqT('dropped'))).toEqual(ENDED);
    },
    'row 7: a request still open, or done-unverified, moves nothing': () => {
      for (const s of ['received', 'routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified'] as const) {
        expect(dm('request:4', reqT(s)), s).toBeNull();
      }
    },
    'row 4: a live programme moves nothing, whatever its state and runs': () => {
      for (const state of ['done', 'abandoned', 'active', 'paused']) {
        expect(dm('programme:p', progT(state, true, 0)), state).toBeNull();
        expect(dm('programme:p', progT(state, true, 2)), state).toBeNull();
      }
    },
    'row 4: an ended plan with an open run moves nothing': () => {
      expect(dm('programme:p', progT('done', false, 1))).toBeNull();
      expect(dm('programme:p', progT('abandoned', false, 1))).toBeNull();
      expect(dm('programme:p', progT('done', false, 3))).toBeNull();
    },
    'row 5: an ended plan with no open run and state done unblocks': () => {
      expect(dm('programme:p', progT('done', false, 0))).toEqual(UNBLOCK);
    },
    'row 6: an ended plan with no open run and state abandoned needs you, reason dependency-ended': () => {
      expect(dm('programme:p', progT('abandoned', false, 0))).toEqual(ENDED);
    },
    'row 7: an ended plan with no open run in any other state moves nothing': () => {
      for (const state of ['active', 'paused', 'unknown', 'gone', '', 'DONE', 'finished']) {
        expect(dm('programme:p', progT(state, false, 0)), state).toBeNull();
      }
    },
    'scenario: a programme between two waves (state done, live) unblocks nothing': () => {
      expect(dm('programme:p', progT('done', true, 0))).toBeNull();
    },
    'scenario: a programme between two waves (state done, a run open) unblocks nothing': () => {
      expect(dm('programme:p', progT('done', false, 1))).toBeNull();
      expect(dm('programme:p', progT('done', true, 1))).toBeNull();
    },
    'scenario: a programme whose plan ended unblocks': () => {
      expect(dm('programme:p', progT('done', false, 0))).toEqual(UNBLOCK);
    },
    'scenario: the programme slug does not matter, only the prefix': () => {
      expect(dm('programme:other-slug', progT('done', false, 0))).toEqual(UNBLOCK);
      expect(dm('request:99', reqT('done'))).toEqual(UNBLOCK);
    },
    'sweep: every target x dependsOn equals the oracle (245 combinations)': () => {
      const targets: DependencyTarget[] = [UNREADABLE];
      for (const s of ALL_STATES) targets.push(reqT(s));
      for (const state of ['active', 'paused', 'done', 'abandoned', 'unknown', 'gone']) {
        for (const live of [false, true]) for (const openRuns of [0, 1]) targets.push(progT(state, live, openRuns));
      }
      const deps = ['request:4', 'programme:p', 'request', '', 'other:4', 'request:', 'programme:'];
      expect(targets.length).toBe(35);
      let n = 0;
      for (const target of targets) {
        for (const dependsOn of deps) {
          const got = m.dependencyMove({ dependsOn, target });
          const want = dependencyOracle(dependsOn, target);
          if (JSON.stringify(got) !== JSON.stringify(want)) expect(got, JSON.stringify({ dependsOn, target })).toEqual(want);
          n += 1;
        }
      }
      expect(n).toBe(245);
    },
  };
}
