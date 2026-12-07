// The start lane's decider cases (Overlord auto-start PR 2, plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`;
// the floors rule is D-8217's): the seven pure deciders of `server/src/coord/overlordAutoStart.ts`, written once as cases over a
// module, so `overlord-autostart-cases.test.ts` runs them against the real module and `sim/autoStartSets.ts` against each textual
// mutant of it. The fixtures follow `overlord-autostart-{verdict,counts,digest}.test.ts`; neutral names only.
import { expect } from 'vitest';
import { DEAD_CAUSES } from '../../shared/api.js';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, type LaneArmRowView } from '../../shared/lane-arm.js';
import { CONSENT_LANES, type ConsentLane } from '../../shared/overlord-consent.js';
import type { AttemptOutcome, DesignationRead, DesignationView, OverlordModelClass } from '../../shared/overlord-designation.js';
import type { PoolSet } from '../../shared/poolset.js';
import { AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_PROBE_EVERY_MS, AUTOSTART_WINDOW_MS } from '../../shared/overlord-autostart.js';
import type { ConsentRead, AutoStartRowSeen } from '../src/coord/overlordConsent.js';
import { DESIGNATE_LANES, overlordMembers } from '../src/coord/overlordDesignation.js';
import type { PoolAnswerRead } from '../src/poolrule.js';
import { afacts, dfacts, laneView, limit, ROSTER, SET_A, SET_AB } from './sim/designationSets.js';

export type AutoStartModule = typeof import('../src/coord/overlordAutoStart.js');
export interface AutoStartCase { readonly name: string; readonly run: (m: AutoStartModule) => void }
type CountsRow = Parameters<AutoStartModule['autoStartCounts']>[0];
type Facts = Parameters<AutoStartModule['autoStartVerdict']>[0];
type Verdict = ReturnType<AutoStartModule['autoStartVerdict']>;

const NOW = 5_000_000_000;
const MIN = 60_000;
const HOUR = 3_600_000;
const k = (name: string, run: (m: AutoStartModule) => void): AutoStartCase => ({ name, run });

// ── autoStartVerdict ──────────────────────────────────────────────────────────────────────────────────────────────────────────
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
const EMPTY: CountsRow = {
  failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null,
};
const rowWith = (counts: Partial<CountsRow> = {}, over: { lanesSpent?: readonly ConsentLane[]; lanesSpentFor?: string | null } = {}): Facts['row'] => ({
  kind: 'row', lastBootEpoch: null, heldOpKey: null, counts: { ...EMPTY, ...counts }, lanesSpent: over.lanesSpent ?? [], lanesSpentFor: over.lanesSpentFor ?? null,
  lastOutcome: null, cause: null, gate: null, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
});
const digestOf = (model: string, set: PoolSet): string => `${model}|${set.pools.join(',')}|${set.untagged}`;
const D_CONSENT = digestOf('opus', SET_AB);
const D_ROW = digestOf('fable', SET_A);
const d0 = dfacts();
const HEALTHY = Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay', 'lane-off'].map((id) => [id, limit({ disabled: id === 'lane-off' })]));
const SERVES_BOTH = afacts(HEALTHY, {
  roster: { ...ROSTER, accounts: ROSTER.accounts.map((a) => ({ ...a, fableBilling: 'included' as const })) },
  shares: Object.fromEntries(['lane-a', 'lane-b', 'lane-c'].map((id) => [id, { finishedAtS: d0.accounts.nowS, estimatePct: 5 }])),
});
const base = (over: Partial<Facts> = {}): Facts => ({
  ccdWords: d0.ccdWords, serverWords: d0.serverWords, builds: d0.builds, accounts: SERVES_BOTH, homeOf: () => d0.home, lanes: d0.lanes,
  fleetMode: d0.fleetMode, historyAgent: d0.historyAgent,
  consent: consentOn(), row: { kind: 'absent' }, signIn: 'armed', authority: { kind: 'coherent' }, read: NONE, body: null,
  probe: { read: ANSWER, at: NOW - 1000 }, baseline: { ok: true, exists: true }, recorded: { ok: true, value: 3 }, digestOf, now: NOW, ...over,
});
const lanesOf = (reads: readonly ('live' | 'shadow')[]): readonly LaneArmRowView[] => DESIGNATE_LANES.map((l, i) => laneView(l, reads[i]!));
const deadCause = DEAD_CAUSES.find((c) => c !== 'absent')!;
const onValues = (): Extract<ConsentRead, { word: 'on' }>['values'] => (consentOn() as Extract<ConsentRead, { word: 'on' }>).values;
const word = (v: Verdict): string => v.word;

export const AUTOSTART_VERDICT_CASES: readonly AutoStartCase[] = [
  k('the base facts answer start, with the create\'s wrapper, list and spelling, and the class and set used', (m) => {
    expect(m.autoStartVerdict(base())).toMatchObject({
      word: 'start', wrapper: 'lane-a', acctorder: 'lane-b,lane-a,lane-c', model: 'opus', accountPools: SET_AB, tryAgain: false, digest: D_CONSENT,
    });
  }),
  k('asks the projected home with the class and set it chose, and the create picks that home', (m) => {
    const asked: [string, PoolSet][] = [];
    const homeOf = (model: OverlordModelClass, set: PoolSet) => { asked.push([model, set]); return d0.home === null ? null : { ...d0.home, wrapper: 'lane-c' }; };
    expect(m.autoStartVerdict(base({ homeOf }))).toMatchObject({ word: 'start', wrapper: 'lane-c', model: 'opus', accountPools: SET_AB });
    expect(asked).toEqual([['opus', SET_AB]]);
    asked.length = 0;
    m.autoStartVerdict(base({ homeOf, read: { kind: 'not-designated', row: dview({ designatedTerm: 1 }) } }));
    expect(asked).toEqual([['fable', SET_A]]);
  }),
  k('the consent: off, unconfirmed (never and held) and unmeasured', (m) => {
    const values = onValues();
    expect(m.autoStartVerdict(base({ consent: { word: 'off', values } }))).toMatchObject({ word: 'consent-off', digest: null, tryAgain: false });
    expect(m.autoStartVerdict(base({ consent: { word: 'unconfirmed', why: 'never' } }))).toMatchObject({ word: 'unconfirmed', why: 'never' });
    expect(m.autoStartVerdict(base({ consent: { word: 'unconfirmed', why: 'held', values } }))).toMatchObject({ word: 'unconfirmed', why: 'held' });
    expect(m.autoStartVerdict(base({ consent: { word: 'unmeasured', detail: 'busy' } }))).toMatchObject({ word: 'unmeasured', detail: 'busy' });
  }),
  k('the consent is read before the sign-in and before the row', (m) => {
    const values = onValues();
    expect(word(m.autoStartVerdict(base({ consent: { word: 'off', values }, signIn: 'off' })))).toBe('consent-off');
    expect(word(m.autoStartVerdict(base({ consent: { word: 'off', values }, row: { kind: 'unreadable', detail: 'x' } })))).toBe('consent-off');
  }),
  k('an unreadable row is unmeasured, never a fresh count, and ahead of the sign-in', (m) => {
    expect(m.autoStartVerdict(base({ row: { kind: 'unreadable', detail: 'bad column' }, signIn: 'off' })))
      .toMatchObject({ word: 'unmeasured', detail: expect.stringContaining('bad column'), digest: null });
    expect(m.autoStartVerdict(base({ row: { kind: 'unreadable', detail: 'bad column' } })))
      .toMatchObject({ word: 'unmeasured', detail: expect.stringContaining('bad column') });
  }),
  k('sign-in off and insecure-origin wait', (m) => {
    expect(m.autoStartVerdict(base({ signIn: 'off' }))).toMatchObject({ word: 'waiting', gate: 'auth-off', detail: 'sign-in is off' });
    expect(m.autoStartVerdict(base({ signIn: 'insecure-origin' }))).toMatchObject({ word: 'waiting', gate: 'insecure-origin' });
  }),
  k('a bound body that is asleep or gone waits on the sign-in and the journal before any restart or rebind (C87; review 4891 A1)', (m) => {
    for (const body of [{ kind: 'asleep' }, { kind: 'gone', cause: deadCause }, { kind: 'gone', cause: 'absent' }] as const) {
      const f = { read: bound(), body };
      expect(word(m.autoStartVerdict(base(f)))).toMatch(/^(restart|rebind)$/);
      expect(m.autoStartVerdict(base({ ...f, signIn: 'off' }))).toMatchObject({ word: 'waiting', gate: 'auth-off' });
      expect(m.autoStartVerdict(base({ ...f, signIn: 'insecure-origin' }))).toMatchObject({ word: 'waiting', gate: 'insecure-origin' });
      expect(m.autoStartVerdict(base({ ...f, authority: { kind: 'unmeasured', why: 'unreadable' } }))).toMatchObject({ word: 'waiting', gate: 'journal-unreadable' });
      expect(m.autoStartVerdict(base({ ...f, authority: { kind: 'rolled-back', cause: 'older build' } }))).toMatchObject({ word: 'waiting', gate: 'authority-rolled-back' });
    }
  }),
  k('a rolled-back journal and an unmeasured one wait, with the cause and the reason as the detail', (m) => {
    expect(m.autoStartVerdict(base({ authority: { kind: 'rolled-back', cause: 'older build' } }))).toMatchObject({ word: 'waiting', gate: 'authority-rolled-back', detail: 'older build' });
    expect(m.autoStartVerdict(base({ authority: { kind: 'unmeasured', why: 'unreadable' } }))).toMatchObject({ word: 'waiting', gate: 'journal-unreadable', detail: 'unreadable' });
  }),
  k('an unmeasured designation read is unmeasured; a pending attempt is pending', (m) => {
    expect(m.autoStartVerdict(base({ read: { kind: 'unmeasured', why: 'x' } }))).toMatchObject({ word: 'unmeasured', detail: expect.stringContaining('x') });
    const pending = { sessionId: 'overlord-y', kind: 'designate' as const, deadlineAt: 9, since: 1, actor: 'op', generation: null };
    expect(m.autoStartVerdict(base({ read: { kind: 'not-designated', row: dview({ pending }) } }))).toMatchObject({ word: 'pending', sessionId: 'overlord-y' });
  }),
  k('a bound Overlord is never start', (m) => {
    for (const body of [null, { kind: 'up' }, { kind: 'down', since: null }, { kind: 'asleep' }, { kind: 'gone', cause: 'absent' }, { kind: 'unmeasured', why: 'x' }] as const) {
      expect(word(m.autoStartVerdict(base({ read: bound(), body })))).not.toBe('start');
    }
  }),
  k('up and down are live', (m) => {
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'up' } }))).toMatchObject({ word: 'live', sessionId: 'overlord-x' });
    expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'down', since: null } })))).toBe('live');
  }),
  k('a live body reads live over a stored stop: the stop holds the lane\'s acts, never the reading of a body that runs', (m) => {
    for (const stopped of ['third', 'ceiling', 'recoveries'] as const) {
      const r = rowWith({ digest: D_ROW, stopped, backoffCount: 3, failedStarts: [NOW - 3 * HOUR, NOW - 2 * HOUR, NOW - HOUR] });
      expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'up' }, row: r }))).toMatchObject({ word: 'live', sessionId: 'overlord-x' });
      expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'down', since: null }, row: r })))).toBe('live');
      expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: r }))).toMatchObject({ word: 'failed', stop: stopped });
    }
  }),
  k('an unmeasured body, and none read, are unmeasured and never an act, each with its own detail', (m) => {
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'unmeasured', why: 'doubt' } }))).toMatchObject({ word: 'unmeasured', detail: 'doubt' });
    expect(m.autoStartVerdict(base({ read: bound(), body: null }))).toMatchObject({ word: 'unmeasured', detail: 'the bound body was not read' });
  }),
  k('asleep, gone stopped and gone dead restart', (m) => {
    for (const body of [{ kind: 'asleep' }, { kind: 'gone', cause: 'stopped' }, { kind: 'gone', cause: deadCause }] as const) {
      expect(m.autoStartVerdict(base({ read: bound(), body }))).toMatchObject({ word: 'restart', sessionId: 'overlord-x', endAttempt: null, digest: D_ROW });
    }
  }),
  k('a restart with the anchor slot in shadow waits on the lanes', (m) => {
    const lanes = lanesOf(['live', 'live', 'shadow']);
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, lanes })))
      .toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed', lanes: [{ lane: ANCHOR_SLOT_LANE, reads: 'shadow' }] });
  }),
  k('a restart with no view of the anchor slot reads it unread, never live', (m) => {
    const lanes = lanesOf(['live', 'live', 'live']).filter((v) => v.lane !== ANCHOR_SLOT_LANE);
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, lanes })))
      .toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed', lanes: [{ lane: ANCHOR_SLOT_LANE, reads: 'unread' }] });
  }),
  k('gone absent is a rebind, never forced', (m) => {
    const v = m.autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' } }));
    expect(v).toMatchObject({ word: 'rebind', previous: 'overlord-x', wrapper: 'lane-a', model: 'fable', accountPools: SET_A });
    expect(JSON.stringify(v)).not.toMatch(/force/i);
  }),
  k('the sixth recovery is failed, and a back-off on a restart is backing-off', (m) => {
    const six = rowWith({ digest: D_ROW, recoveries: [1, 2, 3, 4, 5, 6].map((h) => NOW - h * HOUR) });
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: six }))).toMatchObject({ word: 'failed', stop: 'recoveries' });
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' }, row: six }))).toMatchObject({ word: 'failed', stop: 'recoveries' });
    const five = rowWith({ digest: D_ROW, recoveries: [1, 2, 3, 4, 5].map((h) => NOW - h * HOUR) });
    expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: five })))).toBe('restart');
    const waits = rowWith({ digest: D_ROW, backoffCount: 1, nextTryAt: NOW + 4 * MIN, failedStarts: [NOW - MIN] });
    expect(m.autoStartVerdict(base({ read: bound(), body: { kind: 'asleep' }, row: waits }))).toMatchObject({ word: 'backing-off', until: NOW + 4 * MIN });
    expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' }, row: waits })))).toBe('backing-off');
  }),
  k('a row never designated takes the consent\'s class and set', (m) => {
    for (const read of [NONE, { kind: 'not-designated', row: dview({ designatedTerm: 0 }) }] as const) {
      expect(m.autoStartVerdict(base({ read }))).toMatchObject({ word: 'start', model: 'opus', accountPools: SET_AB, digest: D_CONSENT });
    }
  }),
  k('a row once designated has its own', (m) => {
    const v = m.autoStartVerdict(base({ read: { kind: 'not-designated', row: dview({ designatedTerm: 1 }) } }));
    expect(v).toMatchObject({ word: 'start', model: 'fable', accountPools: SET_A, digest: D_ROW });
  }),
  k('one failed start on the digest is backing-off', (m) => {
    const r = rowWith({ digest: D_CONSENT, failedStarts: [NOW - MIN], backoffCount: 1, nextTryAt: NOW + 4 * MIN });
    expect(m.autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'backing-off', until: NOW + 4 * MIN, digest: D_CONSENT });
  }),
  k('a stored third stops the lane; with an unconsumed Try again it does not, and the answer says so', (m) => {
    const r = rowWith({ digest: D_CONSENT, stopped: 'third', backoffCount: 3 });
    expect(m.autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'failed', stop: 'third' });
    const v = m.autoStartVerdict(base({ row: r, consent: consentOn({ tryAgainAt: NOW - 1 }) }));
    expect(word(v)).not.toBe('failed');
    expect(v).toMatchObject({ word: 'start', tryAgain: true });
  }),
  k('three failed starts in the window are the ceiling, and a live body counts for the 2-hour rule', (m) => {
    const r = rowWith({ digest: 'other', failedStarts: [NOW - 3 * HOUR, NOW - 2 * HOUR, NOW - HOUR] });
    expect(m.autoStartVerdict(base({ row: r }))).toMatchObject({ word: 'failed', stop: 'ceiling' });
    const live = rowWith({ digest: D_ROW, backoffCount: 1, nextTryAt: NOW + MIN, wentLiveAt: NOW - 3 * HOUR });
    expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'up' }, row: live })))).toBe('live');
  }),
  k('a body up or down with nothing bound reads as live for the 2-hour rule, and a third on the digest is then lifted', (m) => {
    const r = rowWith({ digest: D_CONSENT, backoffCount: 3, wentLiveAt: NOW - 3 * HOUR });
    expect(word(m.autoStartVerdict(base({ row: r, body: { kind: 'up' } })))).toBe('start');
    expect(word(m.autoStartVerdict(base({ row: r, body: { kind: 'down', since: null } })))).toBe('start');
    expect(word(m.autoStartVerdict(base({ row: r, body: null })))).toBe('failed');
  }),
  k('a ccd word missing, a server word missing and the history op unserved wait as capability-missing', (m) => {
    expect(m.autoStartVerdict(base({ ccdWords: d0.ccdWords!.slice(1) }))).toMatchObject({ word: 'waiting', gate: 'capability-missing', needs: [d0.ccdWords![0]] });
    expect(m.autoStartVerdict(base({ serverWords: [] }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
    expect(m.autoStartVerdict(base({ fleetMode: 'remote', historyAgent: 'no-agent' }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
  }),
  k('no probe, a not-run probe and a probe 60 000 ms old are probe-due, never capability-missing', (m) => {
    expect(word(m.autoStartVerdict(base({ probe: null })))).toBe('probe-due');
    expect(word(m.autoStartVerdict(base({ probe: { read: { kind: 'not-run' }, at: NOW - 1 } })))).toBe('probe-due');
    expect(word(m.autoStartVerdict(base({ probe: { read: ANSWER, at: NOW - AUTOSTART_PROBE_EVERY_MS } })))).toBe('probe-due');
    expect(word(m.autoStartVerdict(base({ probe: { read: ANSWER, at: NOW - AUTOSTART_PROBE_EVERY_MS + 1 } })))).toBe('start');
  }),
  k('a probe stamped after the clock (a clock stepped back) is not fresh: probe-due, and one stamped now is fresh (review 4891 A2)', (m) => {
    expect(word(m.autoStartVerdict(base({ probe: { read: ANSWER, at: NOW + MIN } })))).toBe('probe-due');
    expect(word(m.autoStartVerdict(base({ probe: { read: ANSWER, at: NOW + 1 } })))).toBe('probe-due');
    expect(word(m.autoStartVerdict(base({ probe: { read: ANSWER, at: NOW } })))).toBe('start');
  }),
  k('a due probe over a bound body that is gone absent is probe-due too, never a rebind', (m) => {
    expect(word(m.autoStartVerdict(base({ read: bound(), body: { kind: 'gone', cause: 'absent' }, probe: null })))).toBe('probe-due');
  }),
  k('a missing word still decides while the probe is due', (m) => {
    expect(m.autoStartVerdict(base({ probe: null, serverWords: [] }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
  }),
  k('a fresh probe refused with code 2 waits as capability-missing', (m) => {
    expect(m.autoStartVerdict(base({ probe: { read: { kind: 'refused', code: 2 }, at: NOW - 1 } }))).toMatchObject({ word: 'waiting', gate: 'capability-missing' });
  }),
  k('skewed and unknown builds wait as launch-profile-unmet', (m) => {
    expect(m.autoStartVerdict(base({ builds: 'skewed' }))).toMatchObject({ word: 'waiting', gate: 'launch-profile-unmet' });
    expect(m.autoStartVerdict(base({ builds: 'unknown' }))).toMatchObject({ word: 'waiting', gate: 'launch-profile-unmet' });
  }),
  k('no baseline with all three in shadow is baseline-missing, blocked by none', (m) => {
    const v = m.autoStartVerdict(base({ lanes: lanesOf(['shadow', 'shadow', 'shadow']), baseline: { ok: true, exists: false } }));
    expect(v).toMatchObject({ word: 'waiting', gate: 'baseline-missing', detail: 'the replay quiz has no confirmed baseline' });
    expect((v as { blockedBy?: unknown }).blockedBy).toBeUndefined();
  }),
  k('no baseline with one lane live names it as blockedBy', (m) => {
    const v = m.autoStartVerdict(base({ lanes: lanesOf(['shadow', 'live', 'shadow']), baseline: { ok: true, exists: false } }));
    expect(v).toMatchObject({ word: 'waiting', gate: 'baseline-missing', blockedBy: LAUNCH_PROFILE_LANE });
  }),
  k('a baseline with the lanes ticked and unspent arms them', (m) => {
    expect(m.autoStartVerdict(base({ lanes: lanesOf(['shadow', 'shadow', 'shadow']) }))).toMatchObject({ word: 'arm', lanes: [...DESIGNATE_LANES], markSpent: [] });
  }),
  k('a live ticked lane is marked spent beside the writes, unless it is spent already', (m) => {
    const lanes = lanesOf(['live', 'shadow', 'shadow']);
    expect(m.autoStartVerdict(base({ lanes })))
      .toMatchObject({ word: 'arm', lanes: [LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE], markSpent: [CONTINUITY_LANE] });
    const spent = rowWith({}, { lanesSpent: [CONTINUITY_LANE], lanesSpentFor: 'op-1' });
    expect(m.autoStartVerdict(base({ lanes, row: spent }))).toMatchObject({ word: 'arm', lanes: [LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE], markSpent: [] });
  }),
  k('a live lane that is not ticked is not marked spent', (m) => {
    const lanes = lanesOf(['live', 'shadow', 'shadow']);
    expect(m.autoStartVerdict(base({ lanes, consent: consentOn({ lanes: [LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE] }) })))
      .toMatchObject({ word: 'arm', lanes: [LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE], markSpent: [] });
  }),
  k('a lane not ticked, or spent for this record, waits as overlord-lanes-unarmed', (m) => {
    const shadow = lanesOf(['shadow', 'shadow', 'shadow']);
    expect(m.autoStartVerdict(base({ lanes: shadow, consent: consentOn({ lanes: [] }) }))).toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed' });
    const spent = rowWith({}, { lanesSpent: [...CONSENT_LANES], lanesSpentFor: 'op-1' });
    expect(m.autoStartVerdict(base({ lanes: shadow, row: spent }))).toMatchObject({ word: 'waiting', gate: 'overlord-lanes-unarmed' });
  }),
  k('a lane spent for ANOTHER record does not count as spent', (m) => {
    const spent = rowWith({}, { lanesSpent: [...CONSENT_LANES], lanesSpentFor: 'op-0' });
    expect(word(m.autoStartVerdict(base({ lanes: lanesOf(['shadow', 'shadow', 'shadow']), row: spent })))).toBe('arm');
  }),
  // Kit wave 15, review 4899 F7: the floored rows' shadow record reaches the lanes' decider; no lane the start lane arms is
  // floored, so a short or unreadable record changes no answer.
  k('a short or unreadable shadow record changes no answer: no lane the start lane arms is floored', (m) => {
    const shadow = lanesOf(['shadow', 'shadow', 'shadow']);
    for (const recorded of [{ ok: true, value: 0 }, { ok: false, detail: 'no such table: flow_outcomes' }] as const) {
      expect(m.autoStartVerdict(base({ lanes: shadow, recorded }))).toMatchObject({ word: 'arm', lanes: [...DESIGNATE_LANES], markSpent: [] });
      expect(m.autoStartVerdict(base({ lanes: shadow, recorded, baseline: { ok: true, exists: false } }))).toMatchObject({ word: 'waiting', gate: 'baseline-missing' });
    }
  }),
  k('an unspellable set is bad-request', (m) => {
    expect(m.autoStartVerdict(base({ consent: consentOn({ accountPools: { pools: ['Bad Name'], untagged: false } }) }))).toMatchObject({ word: 'waiting', gate: 'bad-request' });
  }),
  k('an empty set and one counted account wait as overlord-single-account', (m) => {
    expect(m.autoStartVerdict(base({ consent: consentOn({ accountPools: { pools: [], untagged: false } }) })))
      .toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 0 });
    const one = afacts({ ...Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d'].map((id) => [id, limit()])), 'lane-c': limit({ authDead: true }) });
    expect(m.autoStartVerdict(base({ accounts: one, consent: consentOn({ accountPools: SET_A }) }))).toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 1 });
  }),
  k('an unmeasured count is the same word', (m) => {
    const f = afacts();
    const { 'lane-c': _gone, ...lanes } = f.lanes;
    const v = m.autoStartVerdict(base({ accounts: { ...f, lanes }, consent: consentOn({ accountPools: SET_A }) }));
    expect(v).toMatchObject({ word: 'waiting', gate: 'overlord-single-account', count: 1 });
    expect((v as { detail: string }).detail).toContain('unmeasured');
  }),
];

// ── autoStartCounts and autoStartNextTryOf ────────────────────────────────────────────────────────────────────────────────────
const CNOW = 1_000_000_000_000;
const row = (over: Partial<CountsRow> = {}): CountsRow => ({ ...EMPTY, digest: 'd1', ...over });
const at = (m: AutoStartModule, r: CountsRow, over: Partial<{ now: number; digest: string; tryAgainAt: number | null; liveNow: boolean }> = {}) =>
  m.autoStartCounts(r, { now: CNOW, digest: 'd1', tryAgainAt: null, liveNow: false, ...over });

export const AUTOSTART_NEXT_TRY_CASES: readonly AutoStartCase[] = [
  k('is plus 5 minutes after the first failed start, plus 30 after the second, and none otherwise', (m) => {
    expect(m.autoStartNextTryOf(1, CNOW)).toBe(CNOW + AUTOSTART_BACKOFF_FIRST_MS);
    expect(m.autoStartNextTryOf(2, CNOW)).toBe(CNOW + AUTOSTART_BACKOFF_SECOND_MS);
    expect(m.autoStartNextTryOf(0, CNOW)).toBeNull();
    expect(m.autoStartNextTryOf(3, CNOW)).toBeNull();
    expect(m.autoStartNextTryOf(4, CNOW)).toBeNull();
  }),
];

export const AUTOSTART_COUNTS_CASES: readonly AutoStartCase[] = [
  k('an empty row counts nothing and waits for nothing', (m) => {
    expect(at(m, row())).toEqual({ stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: false, cleared: false });
  }),
  k('one failed start on the digest backs off till plus 5 minutes, and the back-off ends at its time', (m) => {
    const failedAt = CNOW - MIN;
    const r = row({ failedStarts: [failedAt], backoffCount: 1, nextTryAt: failedAt + 300_000 });
    expect(at(m, r)).toMatchObject({ stop: null, backoffUntil: failedAt + 300_000, failed: 1 });
    expect(at(m, r, { now: failedAt + 300_000 }).backoffUntil).toBeNull();
    expect(at(m, r, { now: failedAt + 300_000 - 1 }).backoffUntil).toBe(failedAt + 300_000);
  }),
  k('two failed starts back off till plus 30 minutes', (m) => {
    const failedAt = CNOW - MIN;
    expect(at(m, row({ failedStarts: [CNOW - 10 * MIN, failedAt], backoffCount: 2, nextTryAt: failedAt + 1_800_000 })))
      .toMatchObject({ stop: null, backoffUntil: failedAt + 1_800_000, failed: 2 });
  }),
  k('the back-off stands only on the same digest', (m) => {
    const r = row({ failedStarts: [CNOW - MIN], backoffCount: 1, nextTryAt: CNOW + MIN });
    expect(at(m, r, { digest: 'd2' }).backoffUntil).toBeNull();
  }),
  k('a third on the same digest stops the lane: third, and the ceiling names it when three are in the window', (m) => {
    const r = row({ failedStarts: [CNOW - 30 * MIN, CNOW - 20 * MIN, CNOW - 10 * MIN], backoffCount: 3 });
    expect(at(m, r).stop).toBe('ceiling');
    const old = row({ failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS, CNOW - 30 * MIN, CNOW - 10 * MIN], backoffCount: 3 });
    expect(at(m, old)).toMatchObject({ stop: 'third', failed: 2 });
    expect(at(m, { ...old, backoffCount: 2 }).stop).toBeNull();
  }),
  k('a count of three on another digest is no third', (m) => {
    expect(at(m, row({ failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS], backoffCount: 3 }), { digest: 'd2' }).stop).toBeNull();
  }),
  k('three failed starts in 24 hours across three digests stop the lane: ceiling, two do not', (m) => {
    const r = row({ failedStarts: [CNOW - 5 * HOUR, CNOW - 3 * HOUR, CNOW - HOUR], backoffCount: 1, digest: 'd0' });
    expect(at(m, r)).toMatchObject({ stop: 'ceiling', failed: 3 });
    expect(at(m, { ...r, failedStarts: r.failedStarts.slice(1) })).toMatchObject({ stop: null, failed: 2 });
  }),
  k('a changed digest lifts third, and never ceiling nor recoveries', (m) => {
    const third = row({ failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS], backoffCount: 3, stopped: 'third', nextTryAt: CNOW + MIN });
    expect(at(m, third).stop).toBe('third');
    expect(at(m, third, { digest: 'd2' })).toMatchObject({ stop: null, backoffUntil: null });
    expect(at(m, row({ failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS], stopped: 'ceiling' }), { digest: 'd2' }).stop).toBe('ceiling');
    expect(at(m, row({ stopped: 'recoveries' }), { digest: 'd2' }).stop).toBe('recoveries');
  }),
  k('six recoveries in the window count six', (m) => {
    expect(at(m, row({ recoveries: [1, 2, 3, 4, 5, 6].map((h) => CNOW - h * HOUR) }))).toMatchObject({ recoveries: 6, stop: null });
  }),
  k('the window slides: 24 hours and 1 ms ago no longer counts, exactly 24 hours ago still does', (m) => {
    expect(at(m, row({ failedStarts: [CNOW - AUTOSTART_WINDOW_MS], recoveries: [CNOW - AUTOSTART_WINDOW_MS] }))).toMatchObject({ failed: 1, recoveries: 1 });
    expect(at(m, row({ failedStarts: [CNOW - AUTOSTART_WINDOW_MS - 1], recoveries: [CNOW - AUTOSTART_WINDOW_MS - 1] }))).toMatchObject({ failed: 0, recoveries: 0 });
  }),
  k('the 2-hour rule clears the back-off and the third derivation, never the 24-hour lists', (m) => {
    const failed = [CNOW - 5 * HOUR, CNOW - 4 * HOUR, CNOW - 3 * HOUR];
    const r = row({ failedStarts: failed, backoffCount: 2, nextTryAt: CNOW + MIN, wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS });
    expect(at(m, r, { liveNow: true })).toMatchObject({ cleared: true, backoffUntil: null, failed: 3, stop: 'ceiling' });
    expect(at(m, r, { liveNow: false })).toMatchObject({ cleared: false, backoffUntil: CNOW + MIN });
    expect(at(m, { ...r, wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS + 1 }, { liveNow: true }).cleared).toBe(false);
    const thirdOnly = row({ failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS], backoffCount: 3, wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS });
    expect(at(m, thirdOnly, { liveNow: true }).stop).toBeNull();
    expect(at(m, thirdOnly, { liveNow: false }).stop).toBe('third');
  }),
  k('the 2-hour rule needs a recorded go-live time', (m) => {
    const r = row({ backoffCount: 2, nextTryAt: CNOW + MIN, wentLiveAt: null });
    expect(at(m, r, { liveNow: true })).toMatchObject({ cleared: false, backoffUntil: CNOW + MIN });
  }),
  k('an unconsumed Try again lifts everything once', (m) => {
    const r = row({
      failedStarts: [CNOW - 3 * MIN, CNOW - 2 * MIN, CNOW - MIN], recoveries: [CNOW - MIN], backoffCount: 3, stopped: 'ceiling', nextTryAt: CNOW + MIN,
    });
    expect(at(m, r, { tryAgainAt: CNOW - 1 })).toEqual({ stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: true, cleared: false });
    for (const stopped of ['third', 'recoveries'] as const) expect(at(m, { ...r, stopped }, { tryAgainAt: CNOW - 1 }).stop).toBeNull();
  }),
  k('a consumed Try again lifts only entries at or before it, and the lane\'s own later failures count again', (m) => {
    const tap = CNOW - 10 * MIN;
    const r = row({
      failedStarts: [tap - 2 * MIN, tap - MIN, tap, tap + MIN, tap + 2 * MIN], recoveries: [tap - MIN, tap, tap + MIN],
      backoffCount: 2, tryAgainConsumedAt: tap, stopped: 'ceiling',
    });
    const got = at(m, r);
    expect(got).toMatchObject({ failed: 2, recoveries: 1, tryAgain: false });
    expect(got.stop).toBe('ceiling');
    expect(at(m, { ...r, stopped: null }).stop).toBeNull();
    expect(at(m, row({ failedStarts: [tap, tap + MIN, tap + 2 * MIN, tap + 3 * MIN], tryAgainConsumedAt: tap }))).toMatchObject({ failed: 3, stop: 'ceiling' });
  }),
  k('nothing but Try again lifts a stop: a later clock, a live body and the 2-hour rule leave ceiling and recoveries', (m) => {
    const r = row({ stopped: 'recoveries', wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS });
    expect(at(m, r, { liveNow: true, now: CNOW + 10 * AUTOSTART_WINDOW_MS }).stop).toBe('recoveries');
    expect(at(m, { ...r, stopped: 'ceiling' }, { liveNow: true }).stop).toBe('ceiling');
  }),
];

// ── autoStartDigestOf ─────────────────────────────────────────────────────────────────────────────────────────────────────────
type DigestInput = Parameters<AutoStartModule['autoStartDigestOf']>[0];
const LIMITS = { 'lane-a': limit(), 'lane-b': limit(), 'lane-c': limit(), 'lane-d': limit(), 'lane-pay': limit(), 'lane-off': limit({ disabled: true }) };
const dlanes = (read: 'live' | 'shadow' = 'live'): readonly LaneArmRowView[] => ([CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE] as const).map((l) => laneView(l, read));
const membersOf = (set: PoolSet, limits = LIMITS, roster = ROSTER) => overlordMembers(set, afacts(limits, { roster }));
const dbase = (over: Partial<DigestInput> = {}): DigestInput => ({
  builds: { server: 'srv-1', fleet: 'flt-1' }, profileDigest: 'prof-1', members: membersOf(SET_AB), lanes: dlanes(), consentOpKey: 'op-1', ...over,
});

export const AUTOSTART_DIGEST_CASES: readonly AutoStartCase[] = [
  k('is a stable string over the same inputs, carrying its version tag', (m) => {
    const d = (over: Partial<DigestInput> = {}) => m.autoStartDigestOf(dbase(over));
    expect(d()).toBe(d());
    expect(d()).toContain('autostart-digest-v1');
  }),
  k('each input changed alone changes it', (m) => {
    const d = (over: Partial<DigestInput> = {}) => m.autoStartDigestOf(dbase(over));
    const was = d();
    expect(d({ builds: { server: 'srv-2', fleet: 'flt-1' } })).not.toBe(was);
    expect(d({ builds: { server: 'srv-1', fleet: 'flt-2' } })).not.toBe(was);
    expect(d({ builds: { server: null, fleet: 'flt-1' } })).not.toBe(was);
    expect(d({ builds: { server: 'srv-1', fleet: null } })).not.toBe(was);
    expect(d({ profileDigest: 'prof-2' })).not.toBe(was);
    expect(d({ members: membersOf(SET_A) })).not.toBe(was);
    expect(d({ lanes: dlanes('shadow') })).not.toBe(was);
    expect(d({ lanes: dlanes().slice(0, 2) })).not.toBe(was);
    expect(d({ consentOpKey: 'op-2' })).not.toBe(was);
  }),
  k('a lane absent reads unread, which is no stored choice', (m) => {
    const d = (lanes: readonly LaneArmRowView[]) => m.autoStartDigestOf(dbase({ lanes }));
    expect(d(dlanes().slice(0, 2))).not.toBe(d(dlanes()));
    expect(d(dlanes('shadow').slice(0, 2))).not.toBe(d(dlanes('shadow')));
    expect(d([])).not.toBe(d(dlanes()));
    expect(d([])).not.toBe(d(dlanes('shadow')));
  }),
  k('each lane\'s own stored choice counts, not the first view\'s', (m) => {
    const d = (reads: readonly ('live' | 'shadow')[]) => m.autoStartDigestOf(dbase({ lanes: lanesOf(reads) }));
    const seen = new Set([d(['live', 'live', 'live']), d(['live', 'shadow', 'shadow']), d(['live', 'live', 'shadow']), d(['live', 'shadow', 'live']), d(['shadow', 'live', 'live'])]);
    expect(seen.size).toBe(5);
  }),
  k('the members are sorted, so the order they come in never changes it', (m) => {
    const d = (members: readonly string[]) => m.autoStartDigestOf(dbase({ members }));
    expect(d(['lane-b', 'lane-a', 'lane-c'])).toBe(d(['lane-a', 'lane-b', 'lane-c']));
    expect(d(['lane-a', 'lane-b'])).not.toBe(d(['lane-a', 'lane-c']));
  }),
  k('an account going unservable, signing out or coming back does not change it (a flapping account never resets the count)', (m) => {
    const d = (members: readonly string[]) => m.autoStartDigestOf(dbase({ members }));
    const was = d(membersOf(SET_AB));
    expect(d(membersOf(SET_AB, { ...LIMITS, 'lane-a': limit({ authDead: true }) }))).toBe(was);
    expect(d(membersOf(SET_AB, { ...LIMITS, 'lane-b': limit({ five: 100, seven: 100 }) }))).toBe(was);
  }),
  k('an account that is switched off leaves the membership, and so changes it', (m) => {
    const off = membersOf(SET_AB, { ...LIMITS, 'lane-a': limit({ disabled: true }) });
    expect(off).toEqual(['lane-b', 'lane-c']);
    expect(m.autoStartDigestOf(dbase({ members: off }))).not.toBe(m.autoStartDigestOf(dbase()));
  }),
  k('the set\'s pool order and the roster\'s order do not change it', (m) => {
    const d = (members: readonly string[]) => m.autoStartDigestOf(dbase({ members }));
    const was = d(membersOf(SET_AB));
    expect(d(membersOf({ pools: ['pool-a', 'pool-b'], untagged: false }))).toBe(was);
    expect(d(membersOf(SET_AB, LIMITS, { ...ROSTER, accounts: [...ROSTER.accounts].reverse() }))).toBe(was);
  }),
];

// ── autoStartSignInOf and autoStartMayAskProbe ────────────────────────────────────────────────────────────────────────────────
export const AUTOSTART_SIGN_IN_CASES: readonly AutoStartCase[] = [
  k('off when sign-in is off, whatever the origin; insecure-origin on an insecure origin; armed on https and loopback', (m) => {
    expect(m.autoStartSignInOf(false, 'https')).toBe('off');
    expect(m.autoStartSignInOf(false, 'loopback')).toBe('off');
    expect(m.autoStartSignInOf(false, 'insecure')).toBe('off');
    expect(m.autoStartSignInOf(true, 'insecure')).toBe('insecure-origin');
    expect(m.autoStartSignInOf(true, 'https')).toBe('armed');
    expect(m.autoStartSignInOf(true, 'loopback')).toBe('armed');
  }),
];

export const AUTOSTART_PROBE_CASES: readonly AutoStartCase[] = [
  k('never asked may ask; a minute after the last ask may ask; less than a minute may not', (m) => {
    expect(m.autoStartMayAskProbe(null, NOW)).toBe(true);
    expect(m.autoStartMayAskProbe(0, NOW)).toBe(true);
    expect(m.autoStartMayAskProbe(NOW - MIN, NOW)).toBe(true);
    expect(m.autoStartMayAskProbe(NOW - 2 * MIN, NOW)).toBe(true);
    expect(m.autoStartMayAskProbe(NOW - MIN + 1, NOW)).toBe(false);
    expect(m.autoStartMayAskProbe(NOW - 1, NOW)).toBe(false);
    expect(m.autoStartMayAskProbe(NOW, NOW)).toBe(false);
  }),
  k('a last ask in the future (a clock stepped back) may not ask, by a minute or by many', (m) => {
    expect(m.autoStartMayAskProbe(NOW + MIN, NOW)).toBe(false);
    expect(m.autoStartMayAskProbe(NOW + 10 * MIN, NOW)).toBe(false);
    expect(m.autoStartMayAskProbe(NOW + 1, NOW)).toBe(false);
  }),
];

// ── autoStartRecordOf ─────────────────────────────────────────────────────────────────────────────────────────────────────────
type Seen = Extract<AutoStartRowSeen, { kind: 'row' }>;
const seen = (over: Omit<Partial<Seen>, 'counts'> & { counts?: Partial<CountsRow> } = {}): Seen => ({
  kind: 'row', lastBootEpoch: 3, heldOpKey: null, lanesSpent: [], lanesSpentFor: null, lastOutcome: null, cause: null, gate: null,
  probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null, ...over, counts: row(over.counts),
});
const VERDICT: Verdict = { word: 'waiting', gate: 'auth-off', detail: 'sign-in is off', tryAgain: false, digest: 'd1' };
const LIVE: Verdict = { word: 'live', sessionId: 'overlord-x', tryAgain: false, digest: 'd1' };
const FACTS = { now: CNOW, lastAttempt: null, binding: null, body: null, probeAskedAt: null } as const;
const attempt = (sessionId: string, atMs: number, outcome: AttemptOutcome = 'create-failed') => ({ sessionId, at: atMs, outcome });
const BINDING = { sessionId: 'overlord-x', generation: 'g1' };
const UP = { kind: 'up' } as const;
/** A row that stands exactly where `autoStartRecordOf(…, LIVE, …)` leaves it for the live binding at `CNOW`. */
const settledLive = (over: Omit<Partial<Seen>, 'counts'> & { counts?: Partial<CountsRow> } = {}): Seen =>
  seen({ lastOutcome: 'live', cause: 'live', liveSessionId: 'overlord-x', liveGeneration: 'g1', ...over, counts: { digest: 'd1', wentLiveAt: CNOW, ...over.counts } });

export const AUTOSTART_RECORD_CASES: readonly AutoStartCase[] = [
  k('folds a failing outcome of the lane\'s own attempt once: +5 min after the first, +30 after the second, and a third that is also the third in 24 hours stores `ceiling` (review 4891 F1)', (m) => {
    let r = seen({ attemptId: 'a1' });
    let next = m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW - 100) });
    expect(next).toMatchObject({ attemptId: null, counts: { failedStarts: [CNOW - 100], backoffCount: 1, nextTryAt: CNOW - 100 + 5 * MIN, stopped: null } });
    r = seen({ attemptId: null, counts: next!.counts });
    expect(m.autoStartRecordOf({ ...r, ...next! }, VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW - 100) })).toBeNull();
    r = { ...r, ...next!, attemptId: 'a2' };
    next = m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a2', CNOW) });
    expect(next).toMatchObject({ counts: { failedStarts: [CNOW - 100, CNOW], backoffCount: 2, nextTryAt: CNOW + 30 * MIN, stopped: null } });
    r = { ...r, ...next!, attemptId: 'a3' };
    next = m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW + 1) });
    expect(next).toMatchObject({ counts: { backoffCount: 3, nextTryAt: null, stopped: 'ceiling' } });
  }),
  k('the third failed start on one digest, with fewer than three in 24 hours, stores `third`', (m) => {
    const r = seen({ attemptId: 'a3', counts: { digest: 'd1', failedStarts: [CNOW - 26 * HOUR, CNOW - 25 * HOUR], backoffCount: 2 } });
    expect(m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts).toMatchObject({ backoffCount: 3, stopped: 'third' });
  }),
  k('a stop on the third that is also the ceiling outlives the window and a changed digest (review 4891 F1, C86)', (m) => {
    const a: Verdict = { ...VERDICT, digest: 'A' };
    const r = seen({ attemptId: 'a3', counts: { digest: 'A', failedStarts: [CNOW - 35 * MIN, CNOW - 30 * MIN], backoffCount: 2 } });
    const first = m.autoStartRecordOf(r, a, { ...FACTS, lastAttempt: attempt('a3', CNOW) });
    expect(first?.counts.stopped).toBe('ceiling');
    const later = CNOW + 25 * HOUR;
    const second = m.autoStartRecordOf({ ...r, ...first!, attemptId: null }, { ...VERDICT, digest: 'B' }, { ...FACTS, now: later });
    expect(second?.counts).toMatchObject({ stopped: 'ceiling', digest: 'B' });
    expect(m.autoStartCounts(second!.counts, { now: later, digest: 'B', tryAgainAt: null, liveNow: false }).stop).toBe('ceiling');
  }),
  k('a changed digest starts a fresh count: the pass that sees it resets the count, the wait and a stored `third` (review 4891 F2)', (m) => {
    const old = [CNOW - 30 * HOUR, CNOW - 29 * HOUR, CNOW - 28 * HOUR];
    const r = seen({ counts: { digest: 'A', failedStarts: old, backoffCount: 3, nextTryAt: CNOW + MIN, stopped: 'third' } });
    const b: Verdict = { ...VERDICT, digest: 'B' };
    const first = m.autoStartRecordOf(r, b, FACTS);
    expect(first?.counts).toMatchObject({ digest: 'B', backoffCount: 0, nextTryAt: null, stopped: null, failedStarts: old });
    const settled: Seen = { ...r, ...first! };
    // the next pass on the same new digest changes nothing, and nothing stops the lane
    expect(m.autoStartRecordOf(settled, b, FACTS)).toBeNull();
    expect(m.autoStartCounts(settled.counts, { now: CNOW, digest: 'B', tryAgainAt: null, liveNow: false })).toMatchObject({ stop: null, backoffUntil: null });
    // one failure on the new digest counts one, not four
    const failed = m.autoStartRecordOf({ ...settled, attemptId: 'a4' }, b, { ...FACTS, lastAttempt: attempt('a4', CNOW + MIN) });
    expect(failed?.counts).toMatchObject({ backoffCount: 1, nextTryAt: CNOW + MIN + 5 * MIN, stopped: null });
  }),
  k('a changed digest never lifts a stored `ceiling` or `recoveries`', (m) => {
    for (const stopped of ['ceiling', 'recoveries'] as const) {
      const r = seen({ counts: { digest: 'A', backoffCount: 2, nextTryAt: CNOW + MIN, stopped } });
      expect(m.autoStartRecordOf(r, { ...VERDICT, digest: 'B' }, FACTS)?.counts).toMatchObject({ digest: 'B', backoffCount: 0, nextTryAt: null, stopped });
    }
  }),
  k('a fold never lowers a stored `ceiling` or `recoveries` to `third`, and keeps a stored `third` it does not raise (review 4897 A4)', (m) => {
    for (const stopped of ['ceiling', 'recoveries'] as const) {
      const r = seen({ attemptId: 'a3', counts: { digest: 'd1', stopped, backoffCount: 2, failedStarts: [CNOW - 30 * HOUR, CNOW - 29 * HOUR] } });
      expect(m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts).toMatchObject({ backoffCount: 3, stopped });
    }
    const third = seen({ attemptId: 'a1', counts: { digest: 'd1', stopped: 'third', backoffCount: 0 } });
    expect(m.autoStartRecordOf(third, VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW) })?.counts).toMatchObject({ backoffCount: 1, stopped: 'third' });
  }),
  k('a body that dies within 2 hours of going live is a failed start, counted once (C86; review 4891 F3)', (m) => {
    for (const body of [{ kind: 'gone', cause: 'absent' }, { kind: 'gone', cause: deadCause }, { kind: 'asleep' }] as const) {
      const r = settledLive({ counts: { wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS + 1 } });
      const next = m.autoStartRecordOf(r, LIVE, { ...FACTS, body, binding: BINDING });
      expect(next).toMatchObject({ liveSessionId: null, liveGeneration: null, counts: { failedStarts: [CNOW], backoffCount: 1, nextTryAt: CNOW + 5 * MIN } });
      // the next pass over the same dead body counts nothing more
      expect(m.autoStartRecordOf({ ...r, ...next! }, LIVE, { ...FACTS, body, binding: BINDING, now: CNOW + MIN })?.counts.failedStarts ?? [CNOW]).toEqual([CNOW]);
    }
  }),
  k('a death at exactly 2 hours, or later, is not counted: the body stayed live', (m) => {
    const r = settledLive({ counts: { wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS } });
    expect(m.autoStartRecordOf(r, LIVE, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING })?.counts.failedStarts ?? []).toEqual([]);
  }),
  k('no early death without a measured death of the binding last seen live', (m) => {
    const r = settledLive({ counts: { wentLiveAt: CNOW - MIN } });
    const dead = { kind: 'asleep' } as const;
    const none = (f: Parameters<AutoStartModule['autoStartRecordOf']>[2]): readonly number[] => m.autoStartRecordOf(r, LIVE, f)?.counts.failedStarts ?? [];
    expect(none({ ...FACTS, body: { kind: 'down', since: null }, binding: BINDING })).toEqual([]);
    expect(none({ ...FACTS, body: { kind: 'unmeasured', why: 'x' }, binding: BINDING })).toEqual([]);
    expect(none({ ...FACTS, body: null, binding: BINDING })).toEqual([]);
    expect(none({ ...FACTS, body: dead, binding: null })).toEqual([]);
    expect(none({ ...FACTS, body: dead, binding: { sessionId: 'overlord-x', generation: 'g2' } })).toEqual([]);
    expect(none({ ...FACTS, body: dead, binding: { sessionId: 'overlord-y', generation: 'g1' } })).toEqual([]);
    expect(m.autoStartRecordOf(seen({ counts: { wentLiveAt: CNOW - MIN } }), LIVE, { ...FACTS, body: dead, binding: BINDING })?.counts.failedStarts ?? []).toEqual([]);
    expect(m.autoStartRecordOf(settledLive({ counts: { wentLiveAt: null } }), LIVE, { ...FACTS, body: dead, binding: BINDING })?.counts.failedStarts ?? []).toEqual([]);
  }),
  k('an early death that is the third failed start stops the lane: `ceiling` inside 24 hours, `third` on the digest otherwise', (m) => {
    const recent = settledLive({ counts: { wentLiveAt: CNOW - MIN, backoffCount: 2, failedStarts: [CNOW - 40 * MIN, CNOW - 30 * MIN] } });
    expect(m.autoStartRecordOf(recent, LIVE, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING })?.counts).toMatchObject({ backoffCount: 3, stopped: 'ceiling' });
    const spread = settledLive({ counts: { wentLiveAt: CNOW - MIN, backoffCount: 2, failedStarts: [CNOW - 30 * HOUR, CNOW - 29 * HOUR] } });
    expect(m.autoStartRecordOf(spread, LIVE, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING })?.counts).toMatchObject({ backoffCount: 3, stopped: 'third' });
  }),
  k('three failed starts across digests inside 24 hours stop as `ceiling`', (m) => {
    const r = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [CNOW - 2 * HOUR, CNOW - HOUR], backoffCount: 2 } });
    expect(m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })).toMatchObject({ counts: { backoffCount: 1, stopped: 'ceiling', digest: 'd1' } });
    const two = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [CNOW - HOUR] } });
    expect(m.autoStartRecordOf(two, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBeNull();
  }),
  k('a failed start that is a day old counts for nothing toward the ceiling, and exactly a day old still does', (m) => {
    const old = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [CNOW - 2 * AUTOSTART_WINDOW_MS, CNOW - HOUR] } });
    expect(m.autoStartRecordOf(old, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBeNull();
    const exact = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [CNOW - AUTOSTART_WINDOW_MS, CNOW - HOUR] } });
    expect(m.autoStartRecordOf(exact, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBe('ceiling');
  }),
  k('a failed start at or before a consumed Try again counts for nothing toward the ceiling', (m) => {
    const tap = CNOW - 30 * MIN;
    const r = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [tap - MIN, tap], tryAgainConsumedAt: tap } });
    expect(m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBeNull();
    const after = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [tap + 1, tap + 2], tryAgainConsumedAt: tap } });
    expect(m.autoStartRecordOf(after, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBe('ceiling');
    const edge = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [tap - MIN, tap, tap + 1], tryAgainConsumedAt: tap } });
    expect(m.autoStartRecordOf(edge, VERDICT, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.stopped).toBeNull();
  }),
  k('a fold keeps a stored stop that it does not raise', (m) => {
    const r = seen({ attemptId: 'a1', counts: { stopped: 'recoveries' } });
    expect(m.autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW) })?.counts).toMatchObject({ stopped: 'recoveries', backoffCount: 1 });
  }),
  k('never folds another door\'s attempt, an attempt with no stored id, or a `retired` outcome', (m) => {
    expect(m.autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('other-door', CNOW) })?.counts.failedStarts ?? []).toEqual([]);
    expect(m.autoStartRecordOf(seen({ attemptId: null }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW) })?.counts.failedStarts ?? []).toEqual([]);
    const retired = m.autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW, 'retired') });
    expect(retired?.counts.failedStarts ?? []).toEqual([]);
    expect(retired?.counts.backoffCount ?? 0).toBe(0);
  }),
  k('another door\'s attempt leaves a settled row untouched (nothing is written)', (m) => {
    const settled = seen({ attemptId: 'a1', lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', counts: { digest: 'd1' } });
    expect(m.autoStartRecordOf(settled, VERDICT, { ...FACTS, lastAttempt: attempt('other-door', CNOW) })).toBeNull();
  }),
  ...(['overlord-sandbox-unmet', 'create-failed', 'deadline-passed', 'authority-unrecorded'] as const).map((outcome) =>
    k(`${outcome} is a failing outcome`, (m) => {
      expect(m.autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW, outcome) })?.counts.backoffCount).toBe(1);
    })),
  k('a new binding with the body up sets the mark and its time; the same binding next pass changes nothing', (m) => {
    expect(m.autoStartRecordOf(seen(), LIVE, { ...FACTS, body: UP, binding: BINDING })).toMatchObject({ liveSessionId: 'overlord-x', liveGeneration: 'g1', counts: { wentLiveAt: CNOW } });
    expect(m.autoStartRecordOf(settledLive({ counts: { wentLiveAt: CNOW } }), LIVE, { ...FACTS, body: UP, binding: BINDING, now: CNOW + MIN })).toBeNull();
  }),
  k('a new generation of the same session is a new go-live, with its own time', (m) => {
    const r = seen({ liveSessionId: 'overlord-x', liveGeneration: 'g0', counts: { wentLiveAt: 5 } });
    expect(m.autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.wentLiveAt).toBe(CNOW);
  }),
  k('a new session at the same generation is a new go-live', (m) => {
    const r = seen({ liveSessionId: 'overlord-old', liveGeneration: 'g1', counts: { wentLiveAt: 5 } });
    expect(m.autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding: BINDING })).toMatchObject({ liveSessionId: 'overlord-x', counts: { wentLiveAt: CNOW } });
  }),
  k('no go-live is recorded while the bound body is not up (down, unmeasured, asleep), or nothing is bound (review 4897 F1)', (m) => {
    // the binding differs from the mark last seen live, so only the body's reading holds the go-live back
    const r = settledLive({ liveSessionId: 'overlord-old', counts: { wentLiveAt: CNOW - HOUR } });
    for (const body of [{ kind: 'down', since: null }, { kind: 'unmeasured', why: 'x' }, { kind: 'asleep' }] as const) {
      const next = m.autoStartRecordOf(r, LIVE, { ...FACTS, body, binding: BINDING });
      expect(next?.liveSessionId ?? 'overlord-old').toBe('overlord-old');
      expect(next?.counts.wentLiveAt ?? CNOW - HOUR).toBe(CNOW - HOUR);
    }
    expect(m.autoStartRecordOf(seen(), LIVE, { ...FACTS, body: null, binding: null })?.liveSessionId ?? null).toBeNull();
  }),
  k('another door\'s go-live does not clear a stop; the lane\'s own does', (m) => {
    const stopped = { stopped: 'third' as const, digest: 'd1' };
    expect(m.autoStartRecordOf(seen({ attemptId: 'a1', counts: stopped }), LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.stopped).toBe('third');
    expect(m.autoStartRecordOf(seen({ attemptId: 'overlord-x', counts: stopped }), LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.stopped).toBeNull();
    expect(m.autoStartRecordOf(seen({ attemptId: null, counts: stopped }), LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.stopped).toBe('third');
  }),
  k('a start that fails and goes live in one pass is the lane\'s own go-live, judged by the id it held', (m) => {
    const r = seen({ attemptId: 'overlord-x', counts: { digest: 'd1', backoffCount: 2, failedStarts: [CNOW - 100] } });
    const next = m.autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding: BINDING, lastAttempt: attempt('overlord-x', CNOW - 50) });
    expect(next).toMatchObject({ attemptId: null, counts: { backoffCount: 3, stopped: null, wentLiveAt: CNOW } });
  }),
  k('after 2 hours live it clears backoffCount and nextTryAt, never the lists', (m) => {
    const r = settledLive({ counts: { wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS, backoffCount: 2, nextTryAt: CNOW + MIN, failedStarts: [CNOW - 5], recoveries: [CNOW - 6] } });
    expect(m.autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts)
      .toMatchObject({ backoffCount: 0, nextTryAt: null, failedStarts: [CNOW - 5], recoveries: [CNOW - 6] });
  }),
  k('before 2 hours, or with the bound body not up (down, unmeasured), or nothing bound, it clears nothing (review 4897 F1)', (m) => {
    const counts = { wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS + 1, backoffCount: 2, nextTryAt: CNOW + MIN };
    expect(m.autoStartRecordOf(settledLive({ counts }), LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.backoffCount ?? 2).toBe(2);
    const old = { ...counts, wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS };
    const live = settledLive({ counts: old });
    for (const body of [{ kind: 'down', since: null }, { kind: 'unmeasured', why: 'x' }] as const) {
      expect((m.autoStartRecordOf(live, LIVE, { ...FACTS, body, binding: BINDING }) ?? live).counts).toMatchObject({ backoffCount: 2, nextTryAt: CNOW + MIN });
    }
    expect(m.autoStartRecordOf(seen({ counts: { digest: 'd1', ...old } }), LIVE, FACTS)?.counts.backoffCount ?? 2).toBe(2);
  }),
  k('the 2-hour rule needs a recorded go-live time and a back-off to clear', (m) => {
    const noTime = settledLive({ counts: { wentLiveAt: null, backoffCount: 2, nextTryAt: CNOW + MIN } });
    expect(m.autoStartRecordOf(noTime, LIVE, { ...FACTS, body: UP, binding: BINDING })?.counts.backoffCount ?? 2).toBe(2);
    const none = settledLive({ counts: { wentLiveAt: CNOW - AUTOSTART_LIVE_CLEARS_MS, backoffCount: 0, nextTryAt: CNOW + MIN } });
    expect(m.autoStartRecordOf(none, LIVE, { ...FACTS, body: UP, binding: BINDING })).toBeNull();
  }),
  k('records the verdict word, its cause and gate, the digest, and keeps the old digest and probe time when the pass has none', (m) => {
    // a pass with no digest (every early verdict) keeps the count, the wait and a stored `third` with the old digest (review 4897 F2)
    const kept = { digest: 'old', backoffCount: 2, nextTryAt: CNOW + MIN, stopped: 'third' } as const;
    const next = m.autoStartRecordOf(seen({ probeAskedAt: 9, counts: kept }), { ...VERDICT, digest: null }, FACTS);
    expect(next).toMatchObject({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: 9, counts: kept });
    const arm: Verdict = { word: 'arm', lanes: ['anchor-slot'], markSpent: [], tryAgain: false, digest: 'd2' };
    expect(m.autoStartRecordOf(seen(), arm, { ...FACTS, probeAskedAt: 77 })).toMatchObject({ lastOutcome: 'arm', cause: 'waiting', gate: 'overlord-lanes-unarmed', probeAskedAt: 77, counts: { digest: 'd2' } });
    expect(m.autoStartRecordOf(seen(), LIVE, FACTS)).toMatchObject({ gate: null });
    expect(m.autoStartRecordOf(seen({ probeAskedAt: 9 }), VERDICT, { ...FACTS, probeAskedAt: 5 })?.probeAskedAt).toBe(5);
  }),
  k('with no row it starts from the empty values, and an unchanged pass answers null', (m) => {
    expect(m.autoStartRecordOf(null, VERDICT, FACTS)).toMatchObject({
      lastOutcome: 'waiting', counts: { failedStarts: [], backoffCount: 0, digest: 'd1' }, probeAskedAt: null, attemptId: null,
    });
    const settled = seen({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', counts: { digest: 'd1' } });
    expect(m.autoStartRecordOf(settled, VERDICT, FACTS)).toBeNull();
  }),
  k('a change of one column alone is written: the word, the gate, the digest, the probe time', (m) => {
    const settled = seen({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: 4, counts: { digest: 'd1' } });
    expect(m.autoStartRecordOf(settled, VERDICT, { ...FACTS, probeAskedAt: 5 })).toMatchObject({ probeAskedAt: 5 });
    expect(m.autoStartRecordOf(settled, { ...VERDICT, digest: 'd2' }, FACTS)).toMatchObject({ counts: { digest: 'd2' } });
    expect(m.autoStartRecordOf(settled, { ...VERDICT, gate: 'insecure-origin' } as Verdict, FACTS)).toMatchObject({ gate: 'insecure-origin' });
    expect(m.autoStartRecordOf(settled, { word: 'pending', sessionId: 'overlord-y', tryAgain: false, digest: 'd1' }, FACTS)).toMatchObject({ lastOutcome: 'pending' });
    expect(m.autoStartRecordOf(settled, { word: 'waiting', gate: 'auth-off', detail: 'x', tryAgain: false, digest: 'd1' }, FACTS)).toBeNull();
    // the word alone: `arm` and `waiting` share a cause, and `arm` carries the gate this row already holds
    const armed = seen({ lastOutcome: 'arm', cause: 'waiting', gate: 'overlord-lanes-unarmed', counts: { digest: 'd1' } });
    const unarmed: Verdict = { word: 'waiting', gate: 'overlord-lanes-unarmed', detail: 'x', tryAgain: false, digest: 'd1' };
    expect(m.autoStartRecordOf(armed, unarmed, FACTS)).toMatchObject({ lastOutcome: 'waiting' });
  }),
  k('a written record is worth one line on a first write or a change of the stored word, stop or gate, and on nothing else (review 4897 A2, A5)', (m) => {
    const was = seen({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: 4, counts: { digest: 'd1' } });
    expect(m.autoStartRecordLine(null, was)).toBe('waiting (auth-off)');
    // the probe's time alone, the counts alone: no line
    expect(m.autoStartRecordLine(was, { ...was, probeAskedAt: 5 })).toBeNull();
    expect(m.autoStartRecordLine(was, { ...was, counts: { ...was.counts, backoffCount: 1, failedStarts: [CNOW] } })).toBeNull();
    // a wait on a new gate, a new word, a new stop under the same word
    expect(m.autoStartRecordLine(was, { ...was, gate: 'insecure-origin' })).toBe('waiting (insecure-origin)');
    expect(m.autoStartRecordLine(was, { ...was, lastOutcome: 'start', gate: null })).toBe('start');
    // a new word under the same gate and stop: `arm` and a wait on the unarmed lanes share the gate
    const unarmed = { ...was, gate: 'overlord-lanes-unarmed' } as const;
    expect(m.autoStartRecordLine(unarmed, { ...unarmed, lastOutcome: 'arm' })).toBe('arm');
    const third = seen({ lastOutcome: 'failed', cause: 'failed', counts: { digest: 'd1', stopped: 'third' } });
    expect(m.autoStartRecordLine(null, third)).toBe('failed (third)');
    expect(m.autoStartRecordLine(third, { ...third, counts: { ...third.counts, stopped: 'ceiling' } })).toBe('failed (ceiling)');
  }),
  k('a fold that stores `ceiling` over a stored `third` is worth a line naming the ceiling (review 4897 A2)', (m) => {
    const r = seen({ lastOutcome: 'failed', cause: 'failed', attemptId: 'a3', counts: { digest: 'd1', stopped: 'third', backoffCount: 3, failedStarts: [CNOW - 40 * MIN, CNOW - 30 * MIN] } });
    const next = m.autoStartRecordOf(r, { word: 'failed', stop: 'third', tryAgain: false, digest: 'd1' }, { ...FACTS, lastAttempt: attempt('a3', CNOW) });
    expect(next?.counts.stopped).toBe('ceiling');
    expect(m.autoStartRecordLine(r, next!)).toBe('failed (ceiling)');
  }),
  k('a wait over a stored stop names the gate, then the stop (review 4903 A1)', (m) => {
    const third = seen({ lastOutcome: 'failed', cause: 'failed', counts: { digest: 'd1', stopped: 'third' } });
    const waiting = { ...third, lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off' } as const;
    expect(m.autoStartRecordLine(third, waiting)).toBe('waiting (auth-off; third)');
    expect(m.autoStartRecordLine(null, waiting)).toBe('waiting (auth-off; third)');
    // a wait with no gate stored over a stop names the stop alone, and a wait over no stop the gate alone
    expect(m.autoStartRecordLine(null, { ...waiting, gate: null })).toBe('waiting (third)');
    expect(m.autoStartRecordLine(null, { ...waiting, counts: { ...waiting.counts, stopped: null } })).toBe('waiting (auth-off)');
  }),
  k('a word other than `failed` over a stored stop names the stop (review 4903 A3)', (m) => {
    const over = (lastOutcome: Verdict['word'], stopped: 'third' | 'ceiling' | 'recoveries') =>
      m.autoStartRecordLine(null, seen({ lastOutcome, counts: { digest: 'd1', stopped } }));
    expect(over('live', 'ceiling')).toBe('live (ceiling)');
    expect(over('restart', 'third')).toBe('restart (third)');
    expect(over('consent-off', 'ceiling')).toBe('consent-off (ceiling)');
    expect(over('arm', 'recoveries')).toBe('arm (recoveries)');
  }),
  k('a `failed` verdict over no stored stop stores the verdict\'s stop, so the line is never a bare `failed` (review 4903 A5)', (m) => {
    for (const stop of ['third', 'ceiling', 'recoveries'] as const) {
      const next = m.autoStartRecordOf(seen({ counts: { digest: 'd1' } }), { word: 'failed', stop, tryAgain: false, digest: 'd1' }, FACTS);
      expect(next?.counts.stopped).toBe(stop);
      expect(m.autoStartRecordLine(null, next!)).toBe(`failed (${stop})`);
    }
    // a stored stop is never replaced by the verdict's
    const ceiling = seen({ counts: { digest: 'd1', stopped: 'ceiling' } });
    expect(m.autoStartRecordOf(ceiling, { word: 'failed', stop: 'third', tryAgain: false, digest: 'd1' }, FACTS)?.counts.stopped).toBe('ceiling');
    // no other word stores a stop
    expect(m.autoStartRecordOf(seen({ counts: { digest: 'd1' } }), VERDICT, FACTS)?.counts.stopped).toBeNull();
  }),
  k('a go-live that changes only the session, or only the generation, is written', (m) => {
    const f = { ...FACTS, body: UP, binding: BINDING };
    expect(m.autoStartRecordOf(settledLive({ liveSessionId: 'overlord-old' }), LIVE, f)).toMatchObject({ liveSessionId: 'overlord-x' });
    expect(m.autoStartRecordOf(settledLive({ liveGeneration: 'g0' }), LIVE, f)).toMatchObject({ liveGeneration: 'g1' });
    expect(m.autoStartRecordOf(settledLive(), LIVE, f)).toBeNull();
  }),
  // ── auto-start PR 3 (plan Task 4; PR 2's note "For PR 3") ──
  k('the lane\'s own go-live lifts a stored `third` only, never `ceiling` or `recoveries`, and spends its id', (m) => {
    const f = { ...FACTS, body: UP, binding: BINDING };
    const third = m.autoStartRecordOf(seen({ attemptId: 'overlord-x', counts: { digest: 'd1', stopped: 'third' } }), LIVE, f);
    expect(third).toMatchObject({ attemptId: null, counts: { stopped: null, wentLiveAt: CNOW } });
    for (const stopped of ['ceiling', 'recoveries'] as const) {
      expect(m.autoStartRecordOf(seen({ attemptId: 'overlord-x', counts: { digest: 'd1', stopped } }), LIVE, f)).toMatchObject({ attemptId: null, counts: { stopped } });
    }
  }),
  k('another door\'s go-live keeps the lane\'s id, which still names its own attempt', (m) => {
    const next = m.autoStartRecordOf(seen({ attemptId: 'overlord-mine', counts: { digest: 'd1' } }), LIVE, { ...FACTS, body: UP, binding: BINDING });
    expect(next).toMatchObject({ attemptId: 'overlord-mine', liveSessionId: 'overlord-x' });
  }),
  k('a lane attempt that go-live failed `consent-off` folds nothing: it counts nowhere (C83)', (m) => {
    const next = m.autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', CNOW, 'consent-off') });
    expect(next?.counts.failedStarts ?? []).toEqual([]);
    expect(next?.counts.backoffCount ?? 0).toBe(0);
  }),
  // Review 4992 F2: switched off or held, the lane counts nothing; what it observes is still recorded.
  k('with no standing consent an early death is not counted, and the dead binding is still forgotten (review 4992 F2)', (m) => {
    for (const v of [{ word: 'consent-off', tryAgain: false, digest: null }, { word: 'unconfirmed', why: 'held', tryAgain: false, digest: null }] as Verdict[]) {
      const r = settledLive({ counts: { wentLiveAt: CNOW - MIN, backoffCount: 2, failedStarts: [CNOW - 40 * MIN, CNOW - 30 * MIN] } });
      const next = m.autoStartRecordOf(r, v, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING });
      expect(next).toMatchObject({ lastOutcome: v.word, cause: v.word, liveSessionId: null, liveGeneration: null,
        counts: { failedStarts: [CNOW - 40 * MIN, CNOW - 30 * MIN], backoffCount: 2, stopped: null } });
    }
  }),
  k('with no standing consent the lane\'s failed attempt is not folded, and its id is still spent (review 4992 F2)', (m) => {
    for (const v of [{ word: 'consent-off', tryAgain: false, digest: null }, { word: 'unconfirmed', why: 'never', tryAgain: false, digest: null }] as Verdict[]) {
      const r = seen({ attemptId: 'a3', counts: { digest: 'd1', failedStarts: [CNOW - 2 * HOUR, CNOW - HOUR], backoffCount: 2 } });
      const next = m.autoStartRecordOf(r, v, { ...FACTS, lastAttempt: attempt('a3', CNOW) });
      expect(next).toMatchObject({ attemptId: null, counts: { failedStarts: [CNOW - 2 * HOUR, CNOW - HOUR], backoffCount: 2, stopped: null } });
    }
  }),
  k('with no standing consent a go-live is still recorded, so a death after the switch is turned on reads from the real go-live', (m) => {
    const next = m.autoStartRecordOf(seen({ counts: { digest: 'd1' } }), { word: 'consent-off', tryAgain: false, digest: null }, { ...FACTS, body: UP, binding: BINDING });
    expect(next).toMatchObject({ liveSessionId: 'overlord-x', liveGeneration: 'g1', counts: { wentLiveAt: CNOW } });
  }),
  k('CONTROL: under the consent (any other word) the same early death and the same failed attempt are counted', (m) => {
    const r = settledLive({ counts: { wentLiveAt: CNOW - MIN } });
    expect(m.autoStartRecordOf(r, LIVE, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING })?.counts.failedStarts).toEqual([CNOW]);
    const a = seen({ attemptId: 'a3', counts: { digest: 'd1' } });
    expect(m.autoStartRecordOf(a, { word: 'unmeasured', detail: 'x', tryAgain: false, digest: null }, { ...FACTS, lastAttempt: attempt('a3', CNOW) })?.counts.failedStarts).toEqual([CNOW]);
  }),
];

// ── autoStartActOf, autoStartIntentOf, autoStartItemOf (auto-start PR 3, Task 4) ───────────────────────────────────────────────
const START: Verdict = { word: 'start', wrapper: 'lane-a', acctorder: 'lane-a', poolset: 'pool-a', model: 'opus', accountPools: SET_A, tryAgain: false, digest: 'd1' };
const RESTART: Verdict = { word: 'restart', sessionId: 'overlord-x', endAttempt: null, tryAgain: false, digest: 'd1' };
const REBIND: Verdict = { word: 'rebind', previous: 'overlord-x', wrapper: 'lane-a', acctorder: 'lane-a', poolset: 'pool-a', model: 'opus', accountPools: SET_A, tryAgain: false, digest: 'd1' };
const ARM: Verdict = { word: 'arm', lanes: ['anchor-slot'], markSpent: [], tryAgain: false, digest: 'd1' };
const sixRecoveries = (now: number): number[] => [1, 2, 3, 4, 5, 6].map((i) => now - i * HOUR);

export const AUTOSTART_ACT_CASES: readonly AutoStartCase[] = [
  k('only the four act words act; every other word answers none (no-act)', (m) => {
    for (const v of [VERDICT, LIVE, { word: 'consent-off', tryAgain: false, digest: null }, { word: 'failed', stop: 'third', tryAgain: false, digest: 'd1' }] as Verdict[]) {
      expect(m.autoStartActOf(v, row(), CNOW)).toEqual({ act: 'none', why: 'no-act' });
    }
    for (const v of [START, RESTART, REBIND, ARM]) expect(m.autoStartActOf(v, row(), CNOW)).toEqual({ act: 'act', verdict: v });
  }),
  k('a stop the pass recorded answers none (stopped), whatever the act', (m) => {
    for (const v of [START, RESTART, REBIND, ARM]) {
      expect(m.autoStartActOf(v, row({ stopped: 'ceiling' }), CNOW)).toEqual({ act: 'none', why: 'stopped' });
      expect(m.autoStartActOf(v, row({ backoffCount: 3 }), CNOW)).toEqual({ act: 'none', why: 'stopped' });
    }
  }),
  k('a wait the pass recorded on the verdict\'s digest answers none (backing-off) until it ends; another digest\'s wait does not', (m) => {
    const waiting = row({ backoffCount: 1, nextTryAt: CNOW + MIN });
    expect(m.autoStartActOf(START, waiting, CNOW)).toEqual({ act: 'none', why: 'backing-off' });
    expect(m.autoStartActOf(START, waiting, CNOW + MIN)).toMatchObject({ act: 'act' });
    expect(m.autoStartActOf({ ...START, digest: 'd2' }, waiting, CNOW)).toMatchObject({ act: 'act' });
  }),
  k('a restart over a back-off the same pass stored answers none (review 4897 A1)', (m) => {
    // the first verdict read the body dead and asked a restart; the record folds that early death and sets a wait
    const r = settledLive({ counts: { wentLiveAt: CNOW - MIN } });
    const recorded = m.autoStartRecordOf(r, RESTART, { ...FACTS, body: { kind: 'asleep' }, binding: BINDING });
    expect(recorded?.counts.nextTryAt).toBe(CNOW + 5 * MIN);
    expect(m.autoStartActOf(RESTART, recorded!.counts, CNOW)).toEqual({ act: 'none', why: 'backing-off' });
  }),
  k('a restart or a rebind needs a recovery left in the window; a start and an arm do not', (m) => {
    const six = row({ recoveries: sixRecoveries(CNOW) });
    expect(m.autoStartActOf(RESTART, six, CNOW)).toEqual({ act: 'none', why: 'recoveries' });
    expect(m.autoStartActOf(REBIND, six, CNOW)).toEqual({ act: 'none', why: 'recoveries' });
    expect(m.autoStartActOf(START, six, CNOW)).toMatchObject({ act: 'act' });
    expect(m.autoStartActOf(ARM, six, CNOW)).toMatchObject({ act: 'act' });
    const five = row({ recoveries: sixRecoveries(CNOW).slice(1) });
    expect(m.autoStartActOf(RESTART, five, CNOW)).toMatchObject({ act: 'act' });
  }),
];

const REC = (over: { attemptId?: string | null; recoveries?: readonly number[] } = {}) => {
  const s = seen({ attemptId: over.attemptId ?? null, counts: { digest: 'd1', recoveries: [...(over.recoveries ?? [])] } });
  return { counts: s.counts, lastOutcome: s.lastOutcome, cause: s.cause, gate: s.gate, probeAskedAt: s.probeAskedAt, attemptId: s.attemptId, liveSessionId: s.liveSessionId, liveGeneration: s.liveGeneration };
};
const asAct = (v: Verdict) => v as Parameters<AutoStartModule['autoStartIntentOf']>[0];

export const AUTOSTART_INTENT_CASES: readonly AutoStartCase[] = [
  k('a start names the new body\'s id and counts no recovery', (m) => {
    const next = m.autoStartIntentOf(asAct(START), REC({ recoveries: [CNOW - HOUR] }), { now: CNOW, newId: 'overlord-new' });
    expect(next).toMatchObject({ attemptId: 'overlord-new', counts: { recoveries: [CNOW - HOUR] } });
  }),
  k('a rebind names the new body\'s id and appends a recovery at now', (m) => {
    const next = m.autoStartIntentOf(asAct(REBIND), REC({ attemptId: 'old', recoveries: [CNOW - HOUR] }), { now: CNOW, newId: 'overlord-new' });
    expect(next).toMatchObject({ attemptId: 'overlord-new', counts: { recoveries: [CNOW - HOUR, CNOW] } });
  }),
  k('a restart appends a recovery at now and keeps the id', (m) => {
    const next = m.autoStartIntentOf(asAct(RESTART), REC({ attemptId: 'kept', recoveries: [CNOW - HOUR] }), { now: CNOW, newId: 'overlord-new' });
    expect(next).toMatchObject({ attemptId: 'kept', counts: { recoveries: [CNOW - HOUR, CNOW] } });
  }),
  k('an arm changes nothing', (m) => {
    const rec = REC({ attemptId: 'kept', recoveries: [CNOW - HOUR] });
    expect(m.autoStartIntentOf(asAct(ARM), rec, { now: CNOW, newId: 'overlord-new' })).toEqual(rec);
  }),
  // The restart's answer (`autoStartRestartOutcomeOf`, review 4992 F1): the intent's companion, after the act.
  k('a failed restart is a failed start at now: the back-off, and the binding last seen live forgotten; the recoveries stand', (m) => {
    const rec = { ...REC({ recoveries: [CNOW] }), liveSessionId: 'overlord-x', liveGeneration: 'g1' };
    const next = m.autoStartRestartOutcomeOf(rec, { ok: false, binding: BINDING, now: CNOW });
    expect(next).toMatchObject({ liveSessionId: null, liveGeneration: null, counts: { failedStarts: [CNOW], backoffCount: 1, nextTryAt: CNOW + 5 * MIN, recoveries: [CNOW] } });
    const second = m.autoStartRestartOutcomeOf(next, { ok: false, binding: BINDING, now: CNOW + 5 * MIN });
    expect(second.counts).toMatchObject({ failedStarts: [CNOW, CNOW + 5 * MIN], backoffCount: 2, nextTryAt: CNOW + 35 * MIN, stopped: null });
  }),
  k('a third failed restart inside 24 hours stops the lane `ceiling`', (m) => {
    const rec = REC();
    const twice = { ...rec, counts: { ...rec.counts, failedStarts: [CNOW - 40 * MIN, CNOW - 35 * MIN], backoffCount: 2 } };
    expect(m.autoStartRestartOutcomeOf(twice, { ok: false, binding: BINDING, now: CNOW }).counts).toMatchObject({ backoffCount: 3, stopped: 'ceiling' });
  }),
  k('an ok restart is the body\'s go-live at now on the binding it restarted, and counts nothing', (m) => {
    const rec = { ...REC({ recoveries: [CNOW] }), liveSessionId: 'overlord-x', liveGeneration: 'g1' };
    const stale = { ...rec, counts: { ...rec.counts, wentLiveAt: CNOW - 3 * HOUR } };
    const next = m.autoStartRestartOutcomeOf(stale, { ok: true, binding: BINDING, now: CNOW });
    expect(next).toMatchObject({ liveSessionId: 'overlord-x', liveGeneration: 'g1', counts: { wentLiveAt: CNOW, failedStarts: [], backoffCount: 0, recoveries: [CNOW] } });
    // so a death within 2 hours of the restart is a failed start (C87)
    const died = m.autoStartRecordOf({ ...seen(), ...next, kind: 'row' } as Seen, LIVE, { ...FACTS, now: CNOW + 10 * MIN, body: { kind: 'asleep' }, binding: BINDING });
    expect(died?.counts.failedStarts).toEqual([CNOW + 10 * MIN]);
  }),
  k('an ok restart with no binding read changes nothing', (m) => {
    const rec = REC({ recoveries: [CNOW] });
    expect(m.autoStartRestartOutcomeOf(rec, { ok: true, binding: null, now: CNOW })).toEqual(rec);
  }),
];

export const AUTOSTART_ITEM_CASES: readonly AutoStartCase[] = [
  k('a stop with no item open raises; an item open with no stop settles; anything else is none', (m) => {
    for (const stop of ['third', 'ceiling', 'recoveries'] as const) {
      expect(m.autoStartItemOf(stop, null, 'failed')).toBe('raise');
      expect(m.autoStartItemOf(stop, 7, 'failed')).toBe('none');
    }
    expect(m.autoStartItemOf(null, 7, 'live')).toBe('settle');
    expect(m.autoStartItemOf(null, null, 'live')).toBe('none');
  }),
  k('with no standing consent a stop raises nothing; an open item still settles (review 4992 F2)', (m) => {
    for (const word of ['consent-off', 'unconfirmed'] as const) {
      expect(m.autoStartItemOf('ceiling', null, word)).toBe('none');
      expect(m.autoStartItemOf(null, 7, word)).toBe('settle');
    }
    for (const word of ['restart', 'unmeasured', 'waiting'] as const) expect(m.autoStartItemOf('ceiling', null, word)).toBe('raise');
  }),
];
