// The console's home, decided once (Overlord W1 home, Task 1): `overlordShown`, `designationStateOf` and `homePlace`, each
// over the tables the module reads, so a designation kind or a rung class without a row is red here.
import { describe, expect, it } from 'vitest';
import { SERVER_CAPS } from '../../shared/api';
import type { DesignationView } from '../../shared/overlord-designation';
import type { ConsentAnswer } from '../../shared/overlord-consent';
import {
  CONSENT_ON_DOOR, consentHomeOf, designationStateOf, HOME_TABLE, HOME_TABLE_CONSENT_ON, homePlace as homePlaceOf,
  homeSettled, LADDER_WAITS, LADDER_WAITS_CONSENT_ON, NOT_ADVERTISED, OVERLORD_CAP, OVERLORD_DOOR, overlordDoorOf,
  overlordShown, rungClassOf, type CapRead, type ConsentHome, type DesignationState, type RungRead,
} from '../src/overlord/homePlace';
import type { ReadState } from '../src/overlord/readState';

/** The cases of the first wave say nothing of the consent: they read it as not served, which keeps today's answers. */
const homePlace = (caps: CapRead, d: DesignationState, rung: RungRead, consent: ConsentHome = 'not-served') =>
  homePlaceOf(caps, d, rung, consent);

const AT = 1_700_000_000_000;
const row = (over: Partial<DesignationView> = {}): DesignationView => ({
  bound: null, pending: null, term: 1, designatedTerm: 1, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false },
  pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [], ...over,
});
const answered = (value: DesignationView | null): ReadState<DesignationView | null> => ({ state: 'answered', value, at: AT });
const BOUND = row({ bound: { sessionId: 'lane-a-overlord', generation: 'g1' } });
const PENDING = row({
  pending: { sessionId: 'lane-a-overlord', kind: 'designate', deadlineAt: AT + 1, since: AT, actor: 'operator', generation: null },
});
const FAILED = row({ lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'create-failed', at: AT } });
const RETIRED = row({ lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'retired', at: AT } });

const WITH_WORD: CapRead = { kind: 'caps', caps: ['continuity-v1', OVERLORD_CAP] };
const WITHOUT_WORD: CapRead = { kind: 'caps', caps: ['continuity-v1'] };
const CAPS_UNMEASURED: CapRead = { kind: 'unmeasured' };

const STATES: Readonly<Record<DesignationState['kind'], DesignationState>> = {
  unmeasured: { kind: 'unmeasured', why: 'loading' },
  none: { kind: 'none' },
  'failed-start': { kind: 'failed-start', outcome: 'create-failed' },
  pending: { kind: 'pending', sessionId: 'lane-a-overlord' },
  bound: { kind: 'bound', sessionId: 'lane-a-overlord' },
};
const RUNGS: readonly RungRead[] = [
  { kind: 'unmeasured' }, { kind: 'rung', rung: 'off' }, { kind: 'rung', rung: 'chat' }, { kind: 'rung', rung: 'advise' },
  { kind: 'rung', rung: 'full' }, { kind: 'rung', rung: 'a-later-word' },
];

describe('overlordShown (plan question 9, ruled F4)', () => {
  it('is true only for an answered read naming the word', () => {
    expect(overlordShown(WITH_WORD)).toBe(true);
    expect(overlordShown(WITHOUT_WORD)).toBe(false);
    expect(overlordShown(CAPS_UNMEASURED)).toBe(false);
    expect(overlordShown({ kind: 'caps', caps: [] })).toBe(false);
    expect(OVERLORD_CAP).toBe('overlord-v1');
  });
  it('the server advertises the word the console draws on (overlord-v1, Table 1 H15)', () => {
    expect(SERVER_CAPS).toContain(OVERLORD_CAP);
  });
});

describe('designationStateOf (plan Task 1, the first table)', () => {
  it('loading, and a read that failed with no answer, are unmeasured with the reason', () => {
    expect(designationStateOf({ state: 'loading' })).toEqual({ kind: 'unmeasured', why: 'loading' });
    expect(designationStateOf({ state: 'unmeasured', error: 'HTTP 503' })).toEqual({ kind: 'unmeasured', why: 'HTTP 503' });
    expect(designationStateOf({ state: 'unmeasured', error: 'timeout' })).toEqual({ kind: 'unmeasured', why: 'timeout' });
  });
  it('an older server (absent) has no Overlord: none, never unmeasured', () => {
    expect(designationStateOf({ state: 'absent' })).toEqual({ kind: 'none' });
  });
  it('no row is none', () => {
    expect(designationStateOf(answered(null))).toEqual({ kind: 'none' });
  });
  it('a bound row is bound, even with a pending rebind beside it', () => {
    expect(designationStateOf(answered(BOUND))).toEqual({ kind: 'bound', sessionId: 'lane-a-overlord' });
    expect(designationStateOf(answered({ ...BOUND, pending: PENDING.pending }))).toEqual({ kind: 'bound', sessionId: 'lane-a-overlord' });
  });
  it('a pending row with no binding is pending', () => {
    expect(designationStateOf(answered(PENDING))).toEqual({ kind: 'pending', sessionId: 'lane-a-overlord' });
  });
  it('no binding, and a failed last attempt that stands, is failed-start', () => {
    expect(designationStateOf(answered(FAILED))).toEqual({ kind: 'failed-start', outcome: 'create-failed' });
  });
  it('a retired last attempt, or none, is none', () => {
    expect(designationStateOf(answered(RETIRED))).toEqual({ kind: 'none' });
    expect(designationStateOf(answered(row()))).toEqual({ kind: 'none' });
  });
  it('F6: a failed start, then a good start, then a retire reads none (goLive cleared the last attempt)', () => {
    expect(designationStateOf(answered(row({ lastAttempt: null })))).toEqual({ kind: 'none' });
  });
  it('a stale read keeps its last answer\'s state', () => {
    expect(designationStateOf({ state: 'stale', value: BOUND, at: AT, error: 'HTTP 503' }))
      .toEqual({ kind: 'bound', sessionId: 'lane-a-overlord' });
    expect(designationStateOf({ state: 'stale', value: null, at: AT, error: 'timeout' })).toEqual({ kind: 'none' });
  });
});

describe('homePlace (plan Task 1, the second table)', () => {
  it('the table has one row per designation kind and one cell per rung class', () => {
    expect(Object.keys(HOME_TABLE).sort()).toEqual(Object.keys(STATES).sort());
    for (const cells of Object.values(HOME_TABLE)) expect(Object.keys(cells).sort()).toEqual(['off', 'other', 'unmeasured']);
  });
  it('without the word, or with the caps unread, the home is the Fleet whatever else reads', () => {
    for (const caps of [WITHOUT_WORD, CAPS_UNMEASURED]) {
      for (const d of Object.values(STATES)) for (const r of RUNGS) expect(homePlace(caps, d, r)).toEqual(NOT_ADVERTISED);
    }
    expect(NOT_ADVERTISED).toEqual({ place: 'fleet', why: 'not-advertised' });
  });
  it('with the word, every cell of the table is what homePlace answers', () => {
    for (const d of Object.values(STATES)) {
      for (const r of RUNGS) expect(homePlace(WITH_WORD, d, r)).toEqual(HOME_TABLE[d.kind][rungClassOf(r)]);
    }
  });
  it('the rows, as the plan writes them', () => {
    for (const k of ['bound', 'pending'] as const) {
      expect(homePlace(WITH_WORD, STATES[k], { kind: 'rung', rung: 'off' })).toEqual({ place: 'fleet', why: 'rung-off' });
      expect(homePlace(WITH_WORD, STATES[k], { kind: 'unmeasured' })).toEqual({ place: 'overlord', why: 'rung-unmeasured' });
      for (const rung of ['chat', 'advise', 'full', 'a-later-word']) {
        expect(homePlace(WITH_WORD, STATES[k], { kind: 'rung', rung })).toEqual({ place: 'overlord', why: 'designated' });
      }
    }
    for (const r of RUNGS) {
      expect(homePlace(WITH_WORD, STATES['failed-start'], r)).toEqual({ place: 'fleet', why: 'failed-start' });
      expect(homePlace(WITH_WORD, STATES.none, r)).toEqual({ place: 'fleet', why: 'none' });
      expect(homePlace(WITH_WORD, STATES.unmeasured, r)).toEqual({ place: 'fleet', why: 'designation-unmeasured' });
    }
  });
  it('monotone: no unmeasured input and no missing word ever answers the Overlord as designated', () => {
    for (const caps of [WITH_WORD, WITHOUT_WORD, CAPS_UNMEASURED]) {
      for (const d of Object.values(STATES)) {
        for (const r of RUNGS) {
          const a = homePlace(caps, d, r);
          const unmeasured = caps.kind === 'unmeasured' || d.kind === 'unmeasured' || r.kind === 'unmeasured';
          if (unmeasured || !overlordShown(caps)) expect(a).not.toEqual({ place: 'overlord', why: 'designated' });
        }
      }
    }
  });
});

describe('the Overlord door table', () => {
  it('draws the door for bound, pending and a failed first start, and never for none or unmeasured', () => {
    expect(OVERLORD_DOOR).toEqual({ bound: true, pending: true, 'failed-start': true, none: false, unmeasured: false });
  });
});

const answerOf = (read: ConsentAnswer['read']): ConsentAnswer => ({ read, proposal: null, startsWith: null });
const V = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [] } as const;

describe('consentHomeOf (auto-start PR 4)', () => {
  it('on and unconfirmed read as on; off and unmeasured as themselves; no answer is not served', () => {
    expect(consentHomeOf(answerOf({ word: 'on', values: V, tryAgainPending: false }))).toBe('on');
    expect(consentHomeOf(answerOf({ word: 'unconfirmed', why: 'never' }))).toBe('on');
    expect(consentHomeOf(answerOf({ word: 'unconfirmed', why: 'held', values: V }))).toBe('on');
    expect(consentHomeOf(answerOf({ word: 'off', values: V }))).toBe('off');
    expect(consentHomeOf(answerOf({ word: 'unmeasured', detail: 'x' }))).toBe('unmeasured');
    expect(consentHomeOf(undefined)).toBe('not-served');
  });
});

describe('homePlace with the start consent (§4, "While it starts")', () => {
  const NOT_ON: readonly ConsentHome[] = ['off', 'unmeasured', 'not-served'];
  it('the consent table has a row per designation kind and a cell per rung class', () => {
    expect(Object.keys(HOME_TABLE_CONSENT_ON).sort()).toEqual(Object.keys(STATES).sort());
    for (const cells of Object.values(HOME_TABLE_CONSENT_ON)) expect(Object.keys(cells).sort()).toEqual(['off', 'other', 'unmeasured']);
  });
  it('with the consent on, none and a failed start are the Throne Room (start-consent) unless the rung is off', () => {
    for (const k of ['none', 'failed-start'] as const) {
      expect(homePlaceOf(WITH_WORD, STATES[k], { kind: 'rung', rung: 'chat' }, 'on')).toEqual({ place: 'overlord', why: 'start-consent' });
      expect(homePlaceOf(WITH_WORD, STATES[k], { kind: 'unmeasured' }, 'on')).toEqual({ place: 'overlord', why: 'start-consent' });
      expect(homePlaceOf(WITH_WORD, STATES[k], { kind: 'rung', rung: 'off' }, 'on')).toEqual({ place: 'fleet', why: 'rung-off' });
    }
  });
  it('with the consent on, a designated Overlord and an unreadable designation answer as before', () => {
    for (const k of ['bound', 'pending', 'unmeasured'] as const) {
      for (const r of RUNGS) expect(homePlaceOf(WITH_WORD, STATES[k], r, 'on')).toEqual(HOME_TABLE[k][rungClassOf(r)]);
    }
    expect(homePlaceOf(WITH_WORD, STATES.unmeasured, { kind: 'rung', rung: 'chat' }, 'on')).toEqual({ place: 'fleet', why: 'designation-unmeasured' });
  });
  it('with the consent off, unmeasured or not served, today\'s answers stand', () => {
    for (const consent of NOT_ON) for (const d of Object.values(STATES)) for (const r of RUNGS) {
      expect(homePlaceOf(WITH_WORD, d, r, consent)).toEqual(HOME_TABLE[d.kind][rungClassOf(r)]);
    }
  });
  it('without the word the home is the Fleet whatever the consent says', () => {
    for (const d of Object.values(STATES)) for (const r of RUNGS) expect(homePlaceOf(WITHOUT_WORD, d, r, 'on')).toEqual(NOT_ADVERTISED);
  });
});

describe('overlordDoorOf (the places list, §4 "Its door")', () => {
  it('with the consent on the door is drawn with nothing bound; an unreadable designation draws none', () => {
    expect(CONSENT_ON_DOOR).toEqual({ bound: true, pending: true, 'failed-start': true, none: true, unmeasured: false });
    for (const d of Object.values(STATES)) expect(overlordDoorOf(d, 'on')).toBe(CONSENT_ON_DOOR[d.kind]);
  });
  it('otherwise it is today\'s door', () => {
    for (const consent of ['off', 'unmeasured', 'not-served'] as const) {
      for (const d of Object.values(STATES)) expect(overlordDoorOf(d, consent)).toBe(OVERLORD_DOOR[d.kind]);
    }
  });
});

describe('homeSettled with the start consent (F7)', () => {
  const caps: ReadState<readonly string[]> = { state: 'answered', value: [OVERLORD_CAP], at: AT };
  const loading = { state: 'loading' } as const;
  const ladderAnswered: ReadState<unknown> = { state: 'answered', value: { operatorRung: 'chat' }, at: AT };
  it('the ladder tables name every designation kind', () => {
    expect(Object.keys(LADDER_WAITS).sort()).toEqual(Object.keys(STATES).sort());
    expect(LADDER_WAITS_CONSENT_ON).toEqual({ bound: true, pending: true, 'failed-start': true, none: true, unmeasured: false });
  });
  it('with the consent on, no Overlord or a failed start waits for the ladder, whose off would send it to the Fleet', () => {
    for (const d of [answered(null), answered(FAILED)]) {
      expect(homeSettled(caps, d, loading, 'on')).toBe(false);
      expect(homeSettled(caps, d, ladderAnswered, 'on')).toBe(true);
      expect(homeSettled(caps, d, { state: 'unmeasured', error: 'timeout' }, 'on')).toBe(true);
    }
  });
  it('with the consent off, unmeasured or not served, today\'s answer stands', () => {
    for (const consent of ['off', 'unmeasured', 'not-served'] as const) {
      expect(homeSettled(caps, answered(null), loading, consent)).toBe(true);
      expect(homeSettled(caps, answered(FAILED), loading, consent)).toBe(true);
      expect(homeSettled(caps, answered(BOUND), loading, consent)).toBe(false);
    }
  });
  it('an unreadable designation still settles with the ladder loading, the consent on', () => {
    expect(homeSettled(caps, { state: 'unmeasured', error: 'HTTP 503' }, loading, 'on')).toBe(true);
  });
});
