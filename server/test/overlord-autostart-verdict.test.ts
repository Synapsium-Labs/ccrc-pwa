// The start lane's words and its verdict (Overlord spec §3.2.1, Table 3.2a, C83 to C87; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Tasks 3 and 6).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_CAUSES, AUTOSTART_FAILED_STARTS_MAX, AUTOSTART_GATES,
  AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_PROBE_EVERY_MS, AUTOSTART_RECOVERIES_MAX, AUTOSTART_SIGN_IN_MAP, AUTOSTART_STOPS,
  AUTOSTART_VERDICTS, AUTOSTART_WINDOW_MS, isAutoStartCause, isAutoStartGate, isAutoStartStop,
} from '../../shared/overlord-autostart.js';
import { autoStartCauseOf, autoStartMayAskProbe, autoStartSignInOf, autoStartVerdict, type AutoStartCountsRow, type AutoStartFacts, type AutoStartVerdict } from '../src/coord/overlordAutoStart.js';
import { DESIGNATE_LANES } from '../src/coord/overlordDesignation.js';
import type { ConsentRead } from '../src/coord/overlordConsent.js';
import type { PoolAnswerRead } from '../src/poolrule.js';
import { DEAD_CAUSES } from '../../shared/api.js';
import type { DesignationRead, DesignationView, OverlordModelClass } from '../../shared/overlord-designation.js';
import { CONSENT_LANES, type ConsentLane } from '../../shared/overlord-consent.js';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, type LaneArmRowView } from '../../shared/lane-arm.js';
import type { PoolSet } from '../../shared/poolset.js';
import { afacts, dfacts, laneView, limit, ROSTER, SET_A, SET_AB } from './sim/designationSets.js';

describe('the lane\'s words', () => {
  it('the verdicts are the thirteen words, in order', () => {
    expect(AUTOSTART_VERDICTS).toEqual(['consent-off', 'unconfirmed', 'unmeasured', 'waiting', 'pending', 'live', 'failed', 'backing-off',
      'probe-due', 'arm', 'start', 'restart', 'rebind']);
  });
  it('the stops, the causes, the gates and the sign-in words are the listed ones', () => {
    expect(AUTOSTART_STOPS).toEqual(['third', 'ceiling', 'recoveries']);
    expect(AUTOSTART_CAUSES).toEqual(['consent-off', 'unconfirmed', 'waiting', 'probe-due', 'recovering', 'backing-off', 'failed',
      'unmeasured', 'live', 'pending']);
    expect(AUTOSTART_GATES).toEqual(['auth-off', 'insecure-origin', 'authority-rolled-back', 'journal-unreadable', 'capability-missing',
      'launch-profile-unmet', 'overlord-lanes-unarmed', 'baseline-missing', 'bad-request', 'overlord-single-account']);
    expect(Object.keys(AUTOSTART_SIGN_IN_MAP)).toEqual(['armed', 'off', 'insecure-origin']);
  });
  it('the guards accept their own words and nothing else', () => {
    expect(isAutoStartStop('third')).toBe(true);
    expect(isAutoStartStop('fourth')).toBe(false);
    expect(isAutoStartCause('recovering')).toBe(true);
    expect(isAutoStartCause('restart')).toBe(false);
    expect(isAutoStartGate('baseline-missing')).toBe(true);
    expect(isAutoStartGate(3)).toBe(false);
  });
  it('the constants are the spec\'s', () => {
    expect([AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_WINDOW_MS]).toEqual([300_000, 1_800_000, 7_200_000, 86_400_000]);
    expect([AUTOSTART_FAILED_STARTS_MAX, AUTOSTART_RECOVERIES_MAX, AUTOSTART_PROBE_EVERY_MS]).toEqual([3, 6, 60_000]);
  });
  it('the module imports only shared files', () => {
    const text = readFileSync(new URL('../../shared/overlord-autostart.ts', import.meta.url), 'utf8');
    const imports = text.split('\n').filter((l) => /^\s*import\b|\bfrom\s+'/.test(l));
    for (const l of imports) expect(l).toMatch(/from '\.\/[a-z0-9-]+\.js'/);
  });
});

// ── the verdict: one base where every gate passes and the answer is `start`, one input changed per case ─────────────────────────

const NOW = 5_000_000_000;
const MIN = 60_000;
const HOUR = 3_600_000;
const ANSWER: PoolAnswerRead = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
};
const dview = (over: Partial<DesignationView> = {}): DesignationView => ({
  bound: null, pending: null, term: 1, designatedTerm: 1, model: 'fable', accountPools: SET_A, pastIds: [], actor: 'op', lastAttempt: null, stopsOwed: [], ...over,
});
const NONE: DesignationRead = { kind: 'not-designated', row: null };
const bound = (over: Partial<DesignationView> = {}): DesignationRead => ({
  kind: 'designated', sessionId: 'overlord-x', term: 2, row: dview({ bound: { sessionId: 'overlord-x', generation: 'g1' }, ...over }),
});
const consentOn = (over: { lanes?: readonly ConsentLane[]; tryAgainAt?: number | null; model?: 'opus' | 'fable'; accountPools?: PoolSet } = {}): ConsentRead => ({
  word: 'on', tryAgainAt: over.tryAgainAt ?? null,
  values: { opKey: 'op-1', model: over.model ?? 'opus', accountPools: over.accountPools ?? SET_AB, lanes: over.lanes ?? [...CONSENT_LANES] },
});
const EMPTY: AutoStartCountsRow = {
  failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null,
};
const rowWith = (counts: Partial<AutoStartCountsRow> = {}, over: { lanesSpent?: readonly ConsentLane[]; lanesSpentFor?: string | null } = {}): AutoStartFacts['row'] => ({
  kind: 'row', lastBootEpoch: null, heldOpKey: null, counts: { ...EMPTY, ...counts }, lanesSpent: over.lanesSpent ?? [], lanesSpentFor: over.lanesSpentFor ?? null,
  lastOutcome: null, cause: null, gate: null, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
});
const digestOf = (model: string, set: PoolSet): string => `${model}|${set.pools.join(',')}|${set.untagged}`;
const D_CONSENT = digestOf('opus', SET_AB);
const D_ROW = digestOf('fable', SET_A);
const d0 = dfacts();
/** lane-a, lane-b and lane-c serve either class set-side: fable billing included and a fresh share reading under the ceiling (the
 *  row's class below is `fable`). */
const HEALTHY = Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay', 'lane-off'].map((id) => [id, limit({ disabled: id === 'lane-off' })]));
const SERVES_BOTH = afacts(HEALTHY, {
  roster: { ...ROSTER, accounts: ROSTER.accounts.map((a) => ({ ...a, fableBilling: 'included' as const })) },
  shares: Object.fromEntries(['lane-a', 'lane-b', 'lane-c'].map((id) => [id, { finishedAtS: d0.accounts.nowS, estimatePct: 5 }])),
});
const base = (over: Partial<AutoStartFacts> = {}): AutoStartFacts => ({
  ccdWords: d0.ccdWords, serverWords: d0.serverWords, builds: d0.builds, accounts: SERVES_BOTH, homeOf: () => d0.home, lanes: d0.lanes,
  fleetMode: d0.fleetMode, historyAgent: d0.historyAgent,
  consent: consentOn(), row: { kind: 'absent' }, signIn: 'armed', authority: { kind: 'coherent' }, read: NONE, body: null,
  probe: { read: ANSWER, at: NOW - 1000 }, baseline: { ok: true, exists: true }, recorded: { ok: true, value: 3 }, digestOf, now: NOW, ...over,
});
const lanesOf = (reads: readonly ('live' | 'shadow')[]): readonly LaneArmRowView[] => DESIGNATE_LANES.map((l, i) => laneView(l, reads[i]!));
const deadCause = DEAD_CAUSES.find((c) => c !== 'absent')!;

describe('autoStartVerdict', () => {
  it('the base facts answer start, with the create\'s wrapper, list and spelling, and the class and set used', () => {
    expect(autoStartVerdict(base())).toMatchObject({
      word: 'start', wrapper: 'lane-a', acctorder: 'lane-b,lane-a,lane-c', model: 'opus', accountPools: SET_AB, tryAgain: false, digest: D_CONSENT,
    });
  });

  // The projected home depends on the class and set the decider chose, so the caller binds the projection and the decider asks it
  // with its own choice: the consent's when never designated, the row's once designated (no second copy of that rule in L4).
  it('asks the projected home with the class and set it chose, and the create picks that home', () => {
    const asked: [string, PoolSet][] = [];
    const homeOf = (model: OverlordModelClass, set: PoolSet) => { asked.push([model, set]); return d0.home === null ? null : { ...d0.home, wrapper: 'lane-c' }; };
    expect(autoStartVerdict(base({ homeOf }))).toMatchObject({ word: 'start', wrapper: 'lane-c', model: 'opus', accountPools: SET_AB });
    expect(asked).toEqual([['opus', SET_AB]]);
    asked.length = 0;
    autoStartVerdict(base({ homeOf, read: { kind: 'not-designated', row: dview({ designatedTerm: 1 }) } }));
    expect(asked).toEqual([['fable', SET_A]]);
  });

  describe('the consent (step 1)', () => {
    it('off, unconfirmed (never and held) and unmeasured', () => {
      const values = (consentOn() as Extract<ConsentRead, { word: 'on' }>).values;
      expect(autoStartVerdict(base({ consent: { word: 'off', values } }))).toMatchObject({ word: 'consent-off', digest: null, tryAgain: false });
      expect(autoStartVerdict(base({ consent: { word: 'unconfirmed', why: 'never' } }))).toMatchObject({ word: 'unconfirmed', why: 'never' });
      expect(autoStartVerdict(base({ consent: { word: 'unconfirmed', why: 'held', values } }))).toMatchObject({ word: 'unconfirmed', why: 'held' });
      expect(autoStartVerdict(base({ consent: { word: 'unmeasured', detail: 'busy' } }))).toMatchObject({ word: 'unmeasured', detail: 'busy' });
    });
    it('is read before the sign-in and before the row', () => {
      const values = (consentOn() as Extract<ConsentRead, { word: 'on' }>).values;
      expect(autoStartVerdict(base({ consent: { word: 'off', values }, signIn: 'off' })).word).toBe('consent-off');
      expect(autoStartVerdict(base({ consent: { word: 'off', values }, row: { kind: 'unreadable', detail: 'x' } })).word).toBe('consent-off');
    });
  });

  describe('the row, the sign-in and the journal (steps 2 to 4)', () => {
    it('an unreadable row is unmeasured, never a fresh count, and ahead of the sign-in', () => {
      expect(autoStartVerdict(base({ row: { kind: 'unreadable', detail: 'bad column' }, signIn: 'off' })))
        .toMatchObject({ word: 'unmeasured', detail: expect.stringContaining('bad column') });
    });
    it('sign-in off and insecure-origin wait', () => {
      expect(autoStartVerdict(base({ signIn: 'off' }))).toMatchObject({ word: 'waiting', gate: 'auth-off' });
      expect(autoStartVerdict(base({ signIn: 'insecure-origin' }))).toMatchObject({ word: 'waiting', gate: 'insecure-origin' });
    });
    it('the facts carry no step-up (row 2): the type has none', () => {
      // @ts-expect-error a step-up is no input of the lane
      base({ stepUp: true });
      // No key of the facts names a step, in any case: the test typecheck reds on one, keyed on the type, not its text.
      type StepKeys = Extract<keyof AutoStartFacts, `${string}${'step' | 'Step'}${string}`>;
      const noStepKey: [StepKeys] extends [never] ? true : false = true;
      expect(noStepKey).toBe(true);
    });
    it('a rolled-back journal and an unmeasured one wait', () => {
      expect(autoStartVerdict(base({ authority: { kind: 'rolled-back', cause: 'older build' } }))).toMatchObject({ word: 'waiting', gate: 'authority-rolled-back' });
      expect(autoStartVerdict(base({ authority: { kind: 'unmeasured', why: 'unreadable' } }))).toMatchObject({ word: 'waiting', gate: 'journal-unreadable' });
    });
  });

  describe('the designation (steps 5 to 7)', () => {
    it('an unmeasured read is unmeasured; a pending attempt is pending', () => {
      expect(autoStartVerdict(base({ read: { kind: 'unmeasured', why: 'x' } })).word).toBe('unmeasured');
      const pending = { sessionId: 'overlord-y', kind: 'designate' as const, deadlineAt: 9, since: 1, actor: 'op', generation: null };
      expect(autoStartVerdict(base({ read: { kind: 'not-designated', row: dview({ pending }) } }))).toMatchObject({ word: 'pending', sessionId: 'overlord-y' });
    });
    it('a bound Overlord is never start', () => {
      for (const body of [null, { kind: 'up' }, { kind: 'down', since: null }, { kind: 'asleep' }, { kind: 'gone', cause: 'absent' }, { kind: 'unmeasured', why: 'x' }] as const) {
        expect(autoStartVerdict(base({ read: bound(), body })).word).not.toBe('start');
      }
    });
    it('up and down are live', () => {
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'up' } }))).toMatchObject({ word: 'live', sessionId: 'overlord-x' });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'down', since: null } })).word).toBe('live');
    });
    it('a live body reads live over a stored stop: the stop holds the lane\'s acts, never the reading of a body that runs', () => {
      for (const stopped of ['third', 'ceiling', 'recoveries'] as const) {
        const r = rowWith({ digest: D_ROW, stopped, backoffCount: 3, failedStarts: [NOW - 3 * HOUR, NOW - 2 * HOUR, NOW - HOUR] });
        expect(autoStartVerdict(base({ read: bound(), body: { kind: 'up' }, row: r }))).toMatchObject({ word: 'live', sessionId: 'overlord-x' });
        expect(autoStartVerdict(base({ read: bound(), body: { kind: 'down', since: null }, row: r })).word).toBe('live');
        expect(autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: r }))).toMatchObject({ word: 'failed', stop: stopped });
      }
    });
    it('an unmeasured body, and none read, are unmeasured and never an act', () => {
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'unmeasured', why: 'doubt' } })).word).toBe('unmeasured');
      expect(autoStartVerdict(base({ read: bound(), body: null })).word).toBe('unmeasured');
    });
    it('asleep, gone stopped and gone dead restart', () => {
      for (const body of [{ kind: 'asleep' }, { kind: 'gone', cause: 'stopped' }, { kind: 'gone', cause: deadCause }] as const) {
        expect(autoStartVerdict(base({ read: bound(), body }))).toMatchObject({ word: 'restart', sessionId: 'overlord-x', endAttempt: null, digest: D_ROW });
      }
    });
    it('a restart with the anchor slot in shadow waits on the lanes', () => {
      const lanes = lanesOf(['live', 'live', 'shadow']);
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, lanes })))
        .toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed', lanes: [{ lane: ANCHOR_SLOT_LANE, reads: 'shadow' }] });
    });
    it('gone absent is a rebind, never forced', () => {
      const v = autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' } }));
      expect(v).toMatchObject({ word: 'rebind', previous: 'overlord-x', wrapper: 'lane-a', model: 'fable', accountPools: SET_A });
      expect(JSON.stringify(v)).not.toMatch(/force/i);
    });
    it('the seventh recovery is failed, and a back-off on a restart is backing-off', () => {
      const six = rowWith({ digest: D_ROW, recoveries: [1, 2, 3, 4, 5, 6].map((h) => NOW - h * HOUR) });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: six }))).toMatchObject({ word: 'failed', stop: 'recoveries' });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' }, row: six }))).toMatchObject({ word: 'failed', stop: 'recoveries' });
      const waits = rowWith({ digest: D_ROW, backoffCount: 1, nextTryAt: NOW + 4 * MIN, failedStarts: [NOW - MIN] });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: waits }))).toMatchObject({ word: 'backing-off', until: NOW + 4 * MIN });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' }, row: waits })).word).toBe('backing-off');
    });
  });

  describe('the class and the set', () => {
    it('a row never designated takes the consent\'s class and set', () => {
      for (const read of [NONE, { kind: 'not-designated', row: dview({ designatedTerm: 0 }) }] as const) {
        const v = autoStartVerdict(base({ read }));
        expect(v).toMatchObject({ word: 'start', model: 'opus', accountPools: SET_AB, digest: D_CONSENT });
      }
    });
    it('a row once designated has its own', () => {
      const v = autoStartVerdict(base({ read: { kind: 'not-designated', row: dview({ designatedTerm: 1 }) } }));
      expect(v).toMatchObject({ word: 'start', model: 'fable', accountPools: SET_A, digest: D_ROW });
    });
  });

  describe('the stop, the back-off and Try again (step 6, row 10)', () => {
    it('one failed start on the digest is backing-off', () => {
      const r = rowWith({ digest: D_CONSENT, failedStarts: [NOW - MIN], backoffCount: 1, nextTryAt: NOW + 4 * MIN });
      expect(autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'backing-off', until: NOW + 4 * MIN, digest: D_CONSENT });
    });
    it('a stored third stops the lane; with an unconsumed Try again it does not, and the answer says so', () => {
      const r = rowWith({ digest: D_CONSENT, stopped: 'third', backoffCount: 3 });
      expect(autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'failed', stop: 'third' });
      const v = autoStartVerdict(base({ row: r, consent: consentOn({ tryAgainAt: NOW - 1 }) }));
      expect(v.word).not.toBe('failed');
      expect(v).toMatchObject({ word: 'start', tryAgain: true });
    });
    it('three failed starts in the window are the ceiling, and a live body counts for the 2-hour rule', () => {
      const r = rowWith({ digest: 'other', failedStarts: [NOW - 3 * HOUR, NOW - 2 * HOUR, NOW - HOUR] });
      expect(autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'failed', stop: 'ceiling' });
      const live = rowWith({ digest: D_ROW, backoffCount: 1, nextTryAt: NOW + MIN, wentLiveAt: NOW - 3 * HOUR });
      expect(autoStartVerdict(base({ read: bound(), body: { kind: 'up' }, row: live })).word).toBe('live');
    });
  });

  describe('the capability gates (step 5 of the create)', () => {
    it('a ccd word missing, a server word missing and the history op unserved wait as capability-missing', () => {
      expect(autoStartVerdict(base({ ccdWords: d0.ccdWords!.slice(1) }))).toMatchObject({ word: 'waiting', gate: 'capability-missing', needs: [d0.ccdWords![0]] });
      expect(autoStartVerdict(base({ serverWords: [] }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
      expect(autoStartVerdict(base({ fleetMode: 'remote', historyAgent: 'no-agent' }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
    });
    it('no probe, a not-run probe and a probe 60 000 ms old are probe-due, never capability-missing', () => {
      expect(autoStartVerdict(base({ probe: null })).word).toBe('probe-due');
      expect(autoStartVerdict(base({ probe: { read: { kind: 'not-run' }, at: NOW - 1 } })).word).toBe('probe-due');
      expect(autoStartVerdict(base({ probe: { read: ANSWER, at: NOW - AUTOSTART_PROBE_EVERY_MS } })).word).toBe('probe-due');
      expect(autoStartVerdict(base({ probe: { read: ANSWER, at: NOW - AUTOSTART_PROBE_EVERY_MS + 1 } })).word).toBe('start');
    });
    it('a missing word still decides while the probe is due', () => {
      expect(autoStartVerdict(base({ probe: null, serverWords: [] }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
    });
    it('a fresh probe refused with code 2 waits as capability-missing', () => {
      expect(autoStartVerdict(base({ probe: { read: { kind: 'refused', code: 2 }, at: NOW - 1 } }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
    });
    it('skewed and unknown builds wait as launch-profile-unmet', () => {
      expect(autoStartVerdict(base({ builds: 'skewed' }))).toMatchObject({ word: 'waiting', gate: 'launch-profile-unmet' });
      expect(autoStartVerdict(base({ builds: 'unknown' }))).toMatchObject({ word: 'waiting', gate: 'launch-profile-unmet' });
    });
  });

  describe('the lanes (row 7)', () => {
    const shadow = lanesOf(['shadow', 'shadow', 'shadow']);
    it('no baseline with all three in shadow is baseline-missing, blocked by none', () => {
      const v = autoStartVerdict(base({ lanes: shadow, baseline: { ok: true, exists: false } }));
      expect(v).toMatchObject({ word: 'waiting', gate: 'baseline-missing' });
      expect((v as { blockedBy?: unknown }).blockedBy).toBeUndefined();
    });
    it('no baseline with one lane live names it as blockedBy', () => {
      const v = autoStartVerdict(base({ lanes: lanesOf(['shadow', 'live', 'shadow']), baseline: { ok: true, exists: false } }));
      expect(v).toMatchObject({ word: 'waiting', gate: 'baseline-missing', blockedBy: LAUNCH_PROFILE_LANE });
    });
    it('a baseline with the lanes ticked and unspent arms them', () => {
      expect(autoStartVerdict(base({ lanes: shadow }))).toMatchObject({ word: 'arm', lanes: [...DESIGNATE_LANES], markSpent: [] });
    });
    it('a live ticked lane is marked spent beside the writes', () => {
      expect(autoStartVerdict(base({ lanes: lanesOf(['live', 'shadow', 'shadow']) })))
        .toMatchObject({ word: 'arm', lanes: [LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE], markSpent: [CONTINUITY_LANE] });
    });
    it('a lane not ticked, or spent for this record, waits as overlord-lanes-unarmed', () => {
      expect(autoStartVerdict(base({ lanes: shadow, consent: consentOn({ lanes: [] }) }))).toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed' });
      const spent = rowWith({}, { lanesSpent: [...CONSENT_LANES], lanesSpentFor: 'op-1' });
      expect(autoStartVerdict(base({ lanes: shadow, row: spent }))).toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed' });
    });
    it('spent for ANOTHER record does not count as spent', () => {
      const spent = rowWith({}, { lanesSpent: [...CONSENT_LANES], lanesSpentFor: 'op-0' });
      expect(autoStartVerdict(base({ lanes: shadow, row: spent })).word).toBe('arm');
    });
  });

  describe('the set (rows 8 and 9)', () => {
    it('an unspellable set is bad-request', () => {
      expect(autoStartVerdict(base({ consent: consentOn({ accountPools: { pools: ['Bad Name'], untagged: false } }) }))).toMatchObject({ word: 'waiting', gate: 'bad-request' });
    });
    it('an empty set and one counted account wait as overlord-single-account', () => {
      expect(autoStartVerdict(base({ consent: consentOn({ accountPools: { pools: [], untagged: false } }) })))
        .toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 0 });
      const one = afacts({ ...Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d'].map((id) => [id, limit()])), 'lane-c': limit({ authDead: true }) });
      expect(autoStartVerdict(base({ accounts: one, consent: consentOn({ accountPools: SET_A }) }))).toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 1 });
    });
    it('an unmeasured count is the same word', () => {
      const f = afacts();
      const { 'lane-c': _gone, ...lanes } = f.lanes;
      const v = autoStartVerdict(base({ accounts: { ...f, lanes }, consent: consentOn({ accountPools: SET_A }) }));
      expect(v).toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 1 });
      expect((v as { detail: string }).detail).toContain('unmeasured');
    });
  });

  describe('autoStartCauseOf', () => {
    it('arm and start are waiting, restart and rebind recovering, every other word itself', () => {
      for (const word of AUTOSTART_VERDICTS) {
        const expected = word === 'arm' || word === 'start' ? 'waiting' : word === 'restart' || word === 'rebind' ? 'recovering' : word;
        expect(autoStartCauseOf({ word } as AutoStartVerdict)).toBe(expected);
      }
    });
  });
});

// Task 9's two small deciders, which the shadow pass asks before and after the verdict.
describe('autoStartSignInOf (D-9309: read without a request)', () => {
  it('off when sign-in is off, whatever the origin; insecure-origin on an insecure origin; armed on https and loopback', () => {
    expect(autoStartSignInOf(false, 'https')).toBe('off');
    expect(autoStartSignInOf(false, 'insecure')).toBe('off');
    expect(autoStartSignInOf(true, 'insecure')).toBe('insecure-origin');
    expect(autoStartSignInOf(true, 'https')).toBe('armed');
    expect(autoStartSignInOf(true, 'loopback')).toBe('armed');
  });
});

describe('autoStartMayAskProbe (D-9311: at most once a minute)', () => {
  it('never asked may ask; a minute after the last ask may ask; less than a minute may not', () => {
    expect(autoStartMayAskProbe(null, NOW)).toBe(true);
    expect(autoStartMayAskProbe(NOW - MIN, NOW)).toBe(true);
    expect(autoStartMayAskProbe(NOW - MIN + 1, NOW)).toBe(false);
    expect(autoStartMayAskProbe(NOW, NOW)).toBe(false);
  });
  it('a last ask in the future (a clock stepped back) may not ask', () => {
    expect(autoStartMayAskProbe(NOW + MIN, NOW)).toBe(false);
  });
});
