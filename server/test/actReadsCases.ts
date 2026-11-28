// The act read's deciders' cases (Overlord W2, act reads A, plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-reads.md`,
// Tasks A3 and A4). Written ONCE here, as suite cases over a module, after `actCases.ts`: a normal suite can run them against the
// real module, and `sim/actReadsSets.ts` runs them against each textual mutant (the every-run floors of D-8217). The expected
// values are spelled out here, independently of the modules' own lists and windows (seven days, forty-eight hours).
// `overlordActViews.ts`: actReadArm, actReadProjection, actViewOf, actIsCallForOperator, actCallClearedAt, overlordCallViewOf.
// `callsFor.ts`: callsFor, with operatorCallRows, operatorActsSince and actsInOf beside it.
import { expect } from 'vitest';
import type { CallRow } from '../src/coord/coordCalls.js';
import type { ActRow } from '../src/coord/overlordActViews.js';
import type { SuiteCase } from './sim/mutate.js';

export type ViewsModule = typeof import('../src/coord/overlordActViews.js');
export type CallsForModule = typeof import('../src/coord/callsFor.js');

const H = 3_600_000;
const DAY = 86_400_000;
const WINDOW = 7 * DAY;     // the Seen window
const CLEARED = 48 * H;     // the cleared window
const NOW = 1_000 * DAY;
const SECRET = `ghp_${'aB3'.repeat(12)}`;
const WORDS = 'please tell the-reviewer that the plan ships on Friday';
/** Every act state and whether an answer in it is settled, so the operator's group can list it (AR11, review 4293 F5): spelled out
 *  here, not read from `ACT_SETTLED_STATES`, and held to `ACT_STATES` so a new state must be placed. */
export const SETTLED_BY_STATE: Readonly<Record<string, boolean>> = {
  pending: false, done: true, refused: false, unknown: false, staged: false, effective: true, vetoed: false, voided: false,
  preempted: false, shadow: false,
};

const actRow = (o: Partial<ActRow> = {}): ActRow => ({
  id: 1, at: NOW - H, kind: 'answer-item', effect: null, class: 'big', effectiveClass: 'big', evidenceClass: 'none',
  requestId: null, targets: [], programme: null, widenedProgramme: null, naturalKind: 'item', naturalId: 7, naturalRevision: 2,
  summary: 's', why: 'w', reason: null, authority: 'overlord', reversibility: 'compensable', state: 'done', term: 3,
  outcome: null, outcomeAt: null, overturnedAt: null, overturnNote: null, seenAt: null, dependsSince: null,
  actorKind: 'overlord', actorSubject: 'x', identityStrength: 'strong', chosen: null, checks: [], ...o,
});
const callRow = (o: Partial<CallRow> = {}): CallRow => ({
  id: 1, class: 'big', runId: null, question: null, options: null, chosen: 'c', why: 'w', reversible: true, wakeOn: null,
  program: 'prog', madeBy: 'coord', expiresAt: null, at: NOW - H, seenAt: null, overturnedAt: null, overturnNote: null,
  wokenAt: null, build: null, ...o,
});

// ------------------------------------------------------------------------------------------------------------------ actReadArm

export function actReadArmCases(m: ViewsModule): Record<string, SuiteCase> {
  const arm = (token: 'ok' | 'legacy' | 'bad' | 'unconfigured', authEnabled: boolean, session: boolean) => m.actReadArm({ token, authEnabled, session });
  return {
    'a valid token is the coordinator\'s arm whatever sign-in and the session say': () => {
      for (const authEnabled of [true, false]) for (const session of [true, false]) expect(arm('ok', authEnabled, session)).toBe('coordinator');
    },
    'a token that does not match is unauthenticated, even with a session and sign-in dark': () => {
      for (const authEnabled of [true, false]) for (const session of [true, false]) expect(arm('bad', authEnabled, session)).toBe('unauthenticated');
    },
    'a server given no box token matches none, so the session decides as with no header': () => {
      expect(arm('unconfigured', false, false)).toBe('console');
      expect(arm('unconfigured', true, true)).toBe('console');
      expect(arm('unconfigured', true, false)).toBe('unauthenticated');
    },
    'no token: a dark box serves the console, whatever the session': () => {
      expect(arm('legacy', false, false)).toBe('console');
      expect(arm('legacy', false, true)).toBe('console');
    },
    'no token: an armed box serves the console to a session and refuses the rest': () => {
      expect(arm('legacy', true, true)).toBe('console');
      expect(arm('legacy', true, false)).toBe('unauthenticated');
    },
  };
}

// ------------------------------------------------------------------------------------------------------- actReadProjection

export function actReadProjectionCases(m: ViewsModule): Record<string, SuiteCase> {
  return {
    'exactly five fields, each from its own column': () => {
      const a = actRow({ kind: 'relay', naturalKind: 'request', naturalId: 41, naturalRevision: 9, authority: 'lane', state: 'effective', term: 6 });
      expect(m.actReadProjection(a)).toEqual({ kind: 'relay', target: { kind: 'request', id: 41, revision: 9 }, authority: 'lane', state: 'effective', term: 6 });
      expect(Object.keys(m.actReadProjection(a)).sort()).toEqual(['authority', 'kind', 'state', 'target', 'term']);
      expect(Object.keys(m.actReadProjection(a).target).sort()).toEqual(['id', 'kind', 'revision']);
    },
    'a revision of zero is still carried, and no word of the row rides along': () => {
      const w = `${SECRET} ${WORDS}`;
      const p = m.actReadProjection(actRow({ naturalRevision: 0, why: w, summary: w, overturnNote: w, chosen: w, reason: w }));
      expect(p.target.revision).toBe(0);
      expect('revision' in p.target).toBe(true);
      const s = JSON.stringify(p);
      expect(s).not.toContain(SECRET);
      expect(s).not.toContain('the-reviewer');
      expect(Object.keys(p)).toHaveLength(5);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------------ actViewOf

export function actViewOfCases(m: ViewsModule): Record<string, SuiteCase> {
  const w = `${SECRET} ${WORDS}`;
  const full = (): ActRow => actRow({
    id: 11, at: NOW - 5 * H, kind: 'relay', effect: 'nudge', class: 'big', effectiveClass: 'routine', evidenceClass: 'weak', requestId: 5,
    targets: [{ kind: 'run', id: '9', revision: 1 }], programme: 'prog-a', widenedProgramme: 'prog-b', naturalKind: 'request', naturalId: 77,
    naturalRevision: 4, summary: w, why: w, reason: w, authority: 'lane', reversibility: 'reversible', state: 'effective', term: 8,
    outcome: 'kept', outcomeAt: 100, overturnedAt: 200, overturnNote: w, seenAt: 300, dependsSince: 400, actorKind: 'session',
    actorSubject: 'lane-a-x', identityStrength: 'weak', chosen: w, checks: [{ row: 'r1', band: 'low', outcome: 'allow', p: 0.9, why: w }],
  });
  const masked = (s: string | null): void => { expect(s).not.toBeNull(); expect(s).not.toContain(SECRET); expect(s).toContain('the-reviewer'); };
  return {
    'summary is masked': () => { masked(m.actViewOf(full()).summary); },
    'why is masked': () => { masked(m.actViewOf(full()).why); },
    'reason is masked': () => { masked(m.actViewOf(full()).reason); },
    'chosen is masked': () => { masked(m.actViewOf(full()).chosen); },
    'overturnNote is masked': () => { masked(m.actViewOf(full()).overturnNote); },
    'every other field is carried from its own column, overturn is null': () => {
      const v = m.actViewOf(full());
      expect({ ...v, summary: '', why: '', reason: '', chosen: '', overturnNote: '' }).toEqual({
        id: 11, at: NOW - 5 * H, kind: 'relay', effect: 'nudge', class: 'big', effectiveClass: 'routine', evidenceClass: 'weak', requestId: 5,
        targets: [{ kind: 'run', id: '9', revision: 1 }], programme: 'prog-a', widenedProgramme: 'prog-b', summary: '', why: '', reason: '',
        authority: 'lane', reversibility: 'reversible', state: 'effective', term: 8, outcome: 'kept', outcomeAt: 100, overturnedAt: 200,
        overturnNote: '', seenAt: 300, dependsSince: 400, actor: { kind: 'session', subject: 'lane-a-x' }, identityStrength: 'weak', chosen: '',
        checks: [{ row: 'r1', band: 'low', outcome: 'allow' }], overturn: null,
      });
    },
    'an absent reason, chosen and overturnNote stay null': () => {
      const v = m.actViewOf(actRow({ reason: null, chosen: null, overturnNote: null }));
      expect([v.reason, v.chosen, v.overturnNote]).toEqual([null, null, null]);
    },
    'checks are cut to row, band and outcome, and an entry with no row or no outcome is left out': () => {
      const v = m.actViewOf(actRow({
        checks: [
          { row: 'r1', band: 'low', outcome: 'allow', p: 0.9, verdict: 'v', why: w },
          { band: 'low', outcome: 'allow' },
          { row: 'r2', band: 'low' },
          { row: 'r3', outcome: 'deny' },
          { row: 'r4', band: 7, outcome: 'hold' },
          { row: 5, outcome: 'hold' },
          { row: 'r6', outcome: 6 },
          'junk', null, [], 3,
        ],
      }));
      expect(v.checks).toEqual([{ row: 'r1', band: 'low', outcome: 'allow' }, { row: 'r3', band: null, outcome: 'deny' }, { row: 'r4', band: null, outcome: 'hold' }]);
      for (const c of v.checks) expect(Object.keys(c).sort()).toEqual(['band', 'outcome', 'row']);
      expect(JSON.stringify(v.checks)).not.toContain(SECRET);
    },
    'no check at all is an empty list': () => { expect(m.actViewOf(actRow({ checks: [] })).checks).toEqual([]); },
  };
}

// ------------------------------------------------------------------------------------------------------ actIsCallForOperator

export function actIsCallForOperatorCases(m: ViewsModule): Record<string, SuiteCase> {
  const open = (o: Partial<ActRow> = {}, now = NOW): boolean => m.actIsCallForOperator(actRow(o), now);
  return {
    'a settled, unseen, undecided big answer in the window is open': () => { expect(open()).toBe(true); },
    'an answer kind is required': () => {
      expect(open({ kind: 'nudge-owner' })).toBe(false);
      expect(open({ kind: 'relay' })).toBe(false);
    },
    'big or resting on no evidence, either one, and neither is not': () => {
      expect(open({ class: 'big', evidenceClass: 'strong' })).toBe(true);
      expect(open({ class: 'routine', evidenceClass: 'none' })).toBe(true);
      expect(open({ class: null, evidenceClass: 'none' })).toBe(true);
      expect(open({ class: 'routine', evidenceClass: 'strong' })).toBe(false);
      expect(open({ class: null, evidenceClass: null })).toBe(false);
    },
    'a done or effective state lists it and any other does not, over every act state': () => {
      for (const [state, settled] of Object.entries(SETTLED_BY_STATE)) expect(open({ state }), state).toBe(settled);
    },
    'a Seen takes it out': () => { expect(open({ seenAt: NOW - 1 })).toBe(false); expect(open({ seenAt: 0 })).toBe(false); },
    'an outcome takes it out, with or without its time': () => {
      expect(open({ outcome: 'kept', outcomeAt: NOW - 1 })).toBe(false);
      expect(open({ outcome: 'kept', outcomeAt: null })).toBe(false);
    },
    'the window: seven days, exclusive at its start': () => {
      expect(open({ at: NOW - WINDOW + 1 })).toBe(true);
      expect(open({ at: NOW - WINDOW })).toBe(false);
      expect(open({ at: NOW - WINDOW - H })).toBe(false);
      expect(open({ at: NOW })).toBe(true);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ actCallClearedAt

export function actCallClearedAtCases(m: ViewsModule): Record<string, SuiteCase> {
  const at = (o: Partial<ActRow>, now = NOW): number | null => m.actCallClearedAt(actRow(o), now);
  return {
    'an answer still in the group has no clear time': () => { expect(at({ at: NOW - H })).toBeNull(); },
    'a Seen alone clears it, at the Seen time': () => { expect(at({ at: NOW - H, seenAt: NOW - 30 * 60_000 })).toBe(NOW - 30 * 60_000); },
    'an outcome alone clears it, at the outcome time': () => { expect(at({ at: NOW - H, outcome: 'kept', outcomeAt: NOW - 20 * 60_000 })).toBe(NOW - 20 * 60_000); },
    'the window\'s end alone clears it, at at plus seven days': () => {
      expect(at({ at: NOW - WINDOW - 10 * H })).toBe(NOW - 10 * H);
    },
    'the window ends exactly now: cleared at now; one tick before, not yet': () => {
      expect(at({ at: NOW - WINDOW })).toBe(NOW);
      expect(at({ at: NOW - WINDOW + 1 })).toBeNull();
    },
    'the earliest of the three, in every order': () => {
      const old = NOW - WINDOW - 10 * H; // aged at NOW - 10h
      expect(at({ at: old, seenAt: NOW - 20 * H, outcomeAt: NOW - 15 * H })).toBe(NOW - 20 * H);
      expect(at({ at: old, seenAt: NOW - 15 * H, outcomeAt: NOW - 20 * H })).toBe(NOW - 20 * H);
      expect(at({ at: old, seenAt: NOW - 5 * H, outcomeAt: NOW - 3 * H })).toBe(NOW - 10 * H);
      expect(at({ at: old, seenAt: NOW - 12 * H, outcomeAt: NOW - 5 * H })).toBe(NOW - 12 * H);
      expect(at({ at: NOW - H, seenAt: NOW - 5 * H, outcomeAt: NOW - 3 * H })).toBe(NOW - 5 * H);
    },
    'an act that was never listed has no clear time, whatever it carries': () => {
      expect(at({ kind: 'nudge-owner', seenAt: NOW - 1 })).toBeNull();
      expect(at({ state: 'pending', seenAt: NOW - 1 })).toBeNull();
      expect(at({ class: 'routine', evidenceClass: 'strong', seenAt: NOW - 1 })).toBeNull();
      expect(at({ kind: 'nudge-owner', at: NOW - WINDOW - H })).toBeNull();
    },
    'a Seen answer has a clear time in a settled state only, over every act state': () => {
      for (const [state, settled] of Object.entries(SETTLED_BY_STATE)) expect(at({ state, seenAt: NOW - H }), state).toBe(settled ? NOW - H : null);
    },
  };
}

// ------------------------------------------------------------------------------------------------------- overlordCallViewOf

export function overlordCallViewOfCases(m: ViewsModule): Record<string, SuiteCase> {
  const w = `${SECRET} ${WORDS}`;
  const answer = (o: Partial<ActRow> = {}): ActRow => actRow({ id: 21, summary: w, why: w, chosen: w, reason: w, ...o });
  const masked = (s: string | null | undefined): void => { expect(s).toBeTypeOf('string'); expect(s).not.toContain(SECRET); expect(s).toContain('the-reviewer'); };
  return {
    'summary is masked': () => { masked(m.overlordCallViewOf(answer()).summary); },
    'why is masked': () => { masked(m.overlordCallViewOf(answer()).why); },
    'chosen is masked': () => { masked(m.overlordCallViewOf(answer()).chosen); },
    'no text of the row is carried unmasked, and the reason not at all': () => {
      const s = JSON.stringify(m.overlordCallViewOf(answer(), NOW - H));
      expect(s).not.toContain(SECRET);
      expect('reason' in m.overlordCallViewOf(answer())).toBe(false);
    },
    'an absent chosen stays null': () => { expect(m.overlordCallViewOf(answer({ chosen: null })).chosen).toBeNull(); },
    'every other field is carried from its own column, and clearedAt only when given': () => {
      const a = answer({ at: NOW - 5 * H, kind: 'answer-ask', class: 'routine', evidenceClass: 'none', state: 'effective', seenAt: NOW - 2 * H,
        outcome: 'kept', outcomeAt: NOW - 3 * H, targets: [{ kind: 'run', id: '9', revision: 1 }] });
      const open = m.overlordCallViewOf(a);
      expect({ ...open, summary: '', why: '', chosen: '' }).toEqual({ id: 21, at: NOW - 5 * H, kind: 'answer-ask', class: 'routine',
        evidenceClass: 'none', summary: '', why: '', chosen: '', state: 'effective', seenAt: NOW - 2 * H, outcome: 'kept', outcomeAt: NOW - 3 * H,
        targets: [{ kind: 'run', id: '9', revision: 1 }] });
      expect('clearedAt' in open).toBe(false);
      expect(m.overlordCallViewOf(a, NOW - H).clearedAt).toBe(NOW - H);
      expect(m.overlordCallViewOf(a, 0).clearedAt).toBe(0);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------------ callsFor

export function callsForCases(m: CallsForModule): Record<string, SuiteCase> {
  const op = (calls: CallRow[], acts: Parameters<CallsForModule['callsFor']>[2]) => m.callsFor({ view: 'operator' }, calls, acts, NOW);
  const run = (runId: number, calls: CallRow[], acts: Parameters<CallsForModule['callsFor']>[2]) => m.callsFor({ view: 'run', runId }, calls, acts, NOW);
  const ids = (l: ReadonlyArray<{ id: number }> | undefined): number[] | undefined => l?.map((x) => x.id);
  const tgt = (id: string, kind: 'run' | 'item' = 'run') => [{ kind, id, revision: 1 }];
  return {
    'operator view: open big calls newest first, ties by higher id first': () => {
      const calls = [
        callRow({ id: 1, at: NOW - 5 * H }), callRow({ id: 2, at: NOW - H }), callRow({ id: 3, at: NOW - 3 * H }),
        callRow({ id: 4, at: NOW - 3 * H }), callRow({ id: 5, class: 'routine', at: NOW - 2 * H }), callRow({ id: 6, class: 'block', at: NOW - 2 * H }),
      ];
      expect(ids(op(calls, []).calls)).toEqual([2, 4, 3, 1]);
    },
    'operator view: cleared calls by clear time newest first, ties by higher id, inside forty-eight hours, with clearedAt': () => {
      const calls = [
        callRow({ id: 1, at: NOW - 20 * H, seenAt: NOW - 10 * H }),
        callRow({ id: 2, at: NOW - 30 * H, overturnedAt: NOW - 2 * H }),
        callRow({ id: 3, at: NOW - WINDOW - H }),
        callRow({ id: 4, at: NOW - 40 * H, seenAt: NOW - CLEARED - H }),
        callRow({ id: 5, at: NOW - 40 * H, seenAt: NOW - 10 * H }),
        callRow({ id: 6, at: NOW - 40 * H, seenAt: NOW - CLEARED }),
      ];
      const r = op(calls, []);
      expect(ids(r.callsCleared)).toEqual([3, 2, 5, 1]);
      expect(r.callsCleared.map((c) => c.clearedAt)).toEqual([NOW - H, NOW - 2 * H, NOW - 10 * H, NOW - 10 * H]);
      expect(ids(r.calls)).toEqual([]);
    },
    'operator view: the Overlord\'s open answers newest first, ties by higher id first': () => {
      const acts = [
        actRow({ id: 1, at: NOW - 3 * H }), actRow({ id: 2, at: NOW - H }), actRow({ id: 3, at: NOW - 2 * H }), actRow({ id: 4, at: NOW - 2 * H }),
        actRow({ id: 5, at: NOW - H, seenAt: NOW - 1 }), actRow({ id: 6, kind: 'nudge-owner' }), actRow({ id: 7, state: 'pending' }),
      ];
      const r = op([], acts);
      expect(ids(r.overlordCalls)).toEqual([2, 4, 3, 1]);
      expect((r.overlordCalls ?? []).every((c) => c.clearedAt === undefined)).toBe(true);
    },
    'operator view: the Overlord\'s cleared answers by clear time newest first, ties by higher id, inside forty-eight hours, with clearedAt': () => {
      const acts = [
        actRow({ id: 1, at: NOW - 20 * H, seenAt: NOW - 10 * H }),
        actRow({ id: 2, at: NOW - 30 * H, outcome: 'kept', outcomeAt: NOW - 2 * H }),
        actRow({ id: 3, at: NOW - WINDOW - H }),
        actRow({ id: 4, at: NOW - 40 * H, seenAt: NOW - CLEARED - H }),
        actRow({ id: 5, at: NOW - 40 * H, seenAt: NOW - 10 * H }),
        actRow({ id: 6, at: NOW - 40 * H, seenAt: NOW - CLEARED }),
        actRow({ id: 7, kind: 'nudge-owner', seenAt: NOW - H }),
      ];
      const r = op([], acts);
      expect(ids(r.overlordCallsCleared)).toEqual([3, 2, 5, 1]);
      expect(r.overlordCallsCleared?.map((c) => c.clearedAt)).toEqual([NOW - H, NOW - 2 * H, NOW - 10 * H, NOW - 10 * H]);
      expect(ids(r.overlordCalls)).toEqual([]);
    },
    'operator view: an Overlord answer never rides calls or callsCleared, even with the same numeric id': () => {
      const r = op([callRow({ id: 42, chosen: 'call-text' }), callRow({ id: 44, at: NOW - 20 * H, seenAt: NOW - H, chosen: 'cleared-call' })],
        [actRow({ id: 42, summary: 'act-text' }), actRow({ id: 43, seenAt: NOW - H, summary: 'act-cleared' }), actRow({ id: 45, at: NOW - 2 * H })]);
      expect(ids(r.calls)).toEqual([42]);
      expect(ids(r.callsCleared)).toEqual([44]);
      expect(JSON.stringify([r.calls, r.callsCleared])).not.toContain('act-');
      expect(ids(r.overlordCalls)).toEqual([42, 45]);
      expect(ids(r.overlordCallsCleared)).toEqual([43]);
    },
    'operator view: unmeasured and withheld leave the Overlord keys off, never an empty list': () => {
      const c = [callRow({ id: 1 })];
      for (const acts of ['unmeasured', 'withheld'] as const) {
        const r = op(c, acts);
        expect(Object.keys(r).sort()).toEqual(['calls', 'callsCleared']);
        expect('overlordCalls' in r).toBe(false);
        expect('overlordCallsCleared' in r).toBe(false);
        expect(ids(r.calls)).toEqual([1]);
      }
    },
    'operator view: no answers is present and empty, in both keys': () => {
      const r = op([callRow({ id: 1 })], []);
      expect(Object.keys(r).sort()).toEqual(['calls', 'callsCleared', 'overlordCalls', 'overlordCallsCleared']);
      expect(r.overlordCalls).toEqual([]);
      expect(r.overlordCallsCleared).toEqual([]);
    },
    'run view: every call naming the run, oldest first, ties by lower id first, whatever its class': () => {
      const calls = [
        callRow({ id: 1, runId: 5, class: 'routine', at: NOW - H }), callRow({ id: 2, runId: 5, at: NOW - 5 * H }),
        callRow({ id: 3, runId: 6, at: NOW - 3 * H }), callRow({ id: 5, runId: 5, class: 'block', at: NOW - 3 * H }),
        callRow({ id: 4, runId: 5, class: 'block', at: NOW - 3 * H }), callRow({ id: 9, runId: null, at: NOW - 3 * H }),
      ];
      expect(ids(run(5, calls, []).calls)).toEqual([2, 4, 5, 1]);
    },
    'run view: the answers whose targets name the run, oldest first, ties by lower id first': () => {
      const acts = [
        actRow({ id: 1, at: NOW - H, targets: tgt('5') }), actRow({ id: 2, at: NOW - 4 * H, targets: tgt('5') }),
        actRow({ id: 3, at: NOW - 3 * H, targets: tgt('6') }), actRow({ id: 4, at: NOW - 2 * H, targets: tgt('5', 'item') }),
        actRow({ id: 6, at: NOW - 3 * H, targets: tgt('5') }), actRow({ id: 5, at: NOW - 3 * H, targets: [...tgt('7'), ...tgt('5')] }),
        actRow({ id: 7, at: NOW - H, targets: [] }),
      ];
      const r = run(5, [], acts);
      expect(ids(r.overlordCalls)).toEqual([2, 5, 6, 1]);
      expect((r.overlordCalls ?? []).every((c) => c.clearedAt === undefined)).toBe(true);
    },
    'run view: the answer in it need not be open: a Seen one is listed too': () => {
      expect(ids(run(5, [], [actRow({ id: 1, targets: tgt('5'), seenAt: NOW - 1 })]).overlordCalls)).toEqual([1]);
    },
    'run view: an answer carries no clear time, Seen or decided (review 4293 F6)': () => {
      const r = run(5, [], [actRow({ id: 1, targets: tgt('5'), seenAt: NOW - 2 * H }), actRow({ id: 2, targets: tgt('5'), outcome: 'kept', outcomeAt: NOW - H })]);
      expect(ids(r.overlordCalls)).toEqual([1, 2]);
      for (const c of r.overlordCalls ?? []) expect('clearedAt' in c).toBe(false);
    },
    'run view: only a run target names the run, whatever other kind carries the same id (review 4293 F6)': () => {
      const kinds = ['programme', 'session', 'request', 'ask', 'item', 'message', 'delivery', 'note'] as const;
      const acts = kinds.map((kind, i) => actRow({ id: 10 + i, targets: [{ kind, id: '5', revision: 1 }] }));
      expect(ids(run(5, [], [...acts, actRow({ id: 20, targets: tgt('5') })]).overlordCalls)).toEqual([20]);
    },
    'run view: unmeasured and withheld leave the Overlord key off, and keep the calls': () => {
      const calls = [callRow({ id: 1, runId: 5 })];
      for (const acts of ['unmeasured', 'withheld'] as const) {
        const r = run(5, calls, acts);
        expect(Object.keys(r)).toEqual(['calls']);
        expect(ids(r.calls)).toEqual([1]);
      }
      expect(run(5, calls, []).overlordCalls).toEqual([]);
    },
    'operatorCallRows: the open list and the cleared list, each in its order': () => {
      const r = m.operatorCallRows([
        callRow({ id: 1, at: NOW - 5 * H }), callRow({ id: 2, at: NOW - H }),
        callRow({ id: 3, at: NOW - 20 * H, seenAt: NOW - 10 * H }), callRow({ id: 4, at: NOW - 20 * H, seenAt: NOW - 2 * H }),
      ], NOW);
      expect(r.open.map((x) => x.id)).toEqual([2, 1]);
      expect(r.cleared.map((x) => x.id)).toEqual([4, 3]);
    },
    'operatorActsSince is now less the Seen window and the cleared window': () => {
      expect(m.operatorActsSince(NOW)).toBe(NOW - WINDOW - CLEARED);
    },
    'actsInOf maps a measured read to its rows and an unmeasured one to unmeasured': () => {
      const rows = [actRow()];
      expect(m.actsInOf({ kind: 'measured', value: rows })).toBe(rows);
      expect(m.actsInOf({ kind: 'unmeasured' })).toBe('unmeasured');
    },
  };
}
