// The Throne Room's start line (auto-start PR 4, Task 6; spec §4, "One line under the header", and C85's gates): one line per
// case, the cause half and the gate half as full tables, Try again only on a stop, and the line's independence of the card's read.
import { describe, expect, it } from 'vitest';
import { AUTOSTART_CAUSES, AUTOSTART_GATES, AUTOSTART_STOPS, type AutoStartCause } from '../../shared/overlord-autostart';
import { CONSENT_LANES, type ConsentAnswer, type ConsentValuesWire } from '../../shared/overlord-consent';
import type { LaneArmQuizView, LaneArmRowView } from '../../shared/lane-arm';
import type { ReadinessStart } from '../../shared/overlord-readiness';
import type { LaneArmRead, SignInRead } from '../src/overlord/consentWords';
import type { DesignationState } from '../src/overlord/homePlace';
import { matchRoute } from '../src/lib/routes';
import {
  GATE_PLACE_PATH, START_CAUSE_LINE, START_GATE_PLACE, laneArmKeyOf, startLineHeadOf, startLineHoldsNotes, startLineOf, startOfReadiness,
  type StartLine,
} from '../src/overlord/startLine';

const NOW = Date.UTC(2026, 11, 5, 10, 0, 0);
const VALUES: ConsentValuesWire = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [...CONSENT_LANES] };
const answer = (read: ConsentAnswer['read']): ConsentAnswer => ({ read, proposal: null, startsWith: null });
const ON = answer({ word: 'on', values: VALUES, tryAgainPending: false });
const ON_QUEUED = answer({ word: 'on', values: VALUES, tryAgainPending: true });
const OFF = answer({ word: 'off', values: VALUES });
const NEVER = answer({ word: 'unconfirmed', why: 'never' });
const HELD = answer({ word: 'unconfirmed', why: 'held', values: VALUES });
const UNMEASURED = answer({ word: 'unmeasured', detail: 'db' });

const NONE: DesignationState = { kind: 'none' };
const PENDING: DesignationState = { kind: 'pending', sessionId: 'lane-a-overlord' };
const BOUND: DesignationState = { kind: 'bound', sessionId: 'lane-a-overlord' };
const FAILED: DesignationState = { kind: 'failed-start', outcome: 'create-failed' };

const cause = (c: Exclude<AutoStartCause, 'unmeasured'>, over: Partial<Extract<ReadinessStart, { gate: unknown }>> = {}): ReadinessStart =>
  ({ cause: c, gate: null, until: null, stop: null, ...over });
const row = (lane: LaneArmRowView['lane'], live: boolean): LaneArmRowView => ({
  lane, stored: live ? 'live' : 'shadow', detail: null, live, updatedAt: null, imported: null, marker: null,
});
const quiz = (over: Partial<LaneArmQuizView> = {}): LaneArmQuizView => ({
  baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' }, ...over,
});
const READ = (lanes: LaneArmRowView[] = CONSENT_LANES.map((l) => row(l, false)), q: LaneArmQuizView = quiz()): LaneArmRead =>
  ({ kind: 'read', view: { lanes, quizBaseline: q } });
const UNREAD: LaneArmRead = { kind: 'unread' };
const ARMED: SignInRead = { kind: 'read', mode: 'passphrase' };
const SIGN_IN_OFF: SignInRead = { kind: 'read', mode: 'off' };
const line = (over: {
  consent?: ConsentAnswer | undefined; designation?: DesignationState; start?: ReadinessStart | null; laneArm?: LaneArmRead;
  signIn?: SignInRead;
  refused?: 'auth-off' | null;
} = {}): StartLine | null => startLineOf({
  consent: 'consent' in over ? over.consent : ON, refused: over.refused ?? null, designation: over.designation ?? NONE, start: 'start' in over ? over.start : undefined,
  laneArm: over.laneArm ?? READ(), now: NOW, signIn: over.signIn ?? ARMED,
});

describe('no line', () => {
  it('for an older server (no consent served), the consent off, and an absent start', () => {
    expect(line({ consent: undefined, start: cause('waiting', { gate: 'auth-off' }) })).toBeNull();
    expect(line({ consent: OFF, start: cause('failed', { stop: 'third' }) })).toBeNull();
    expect(line({ consent: ON, start: undefined })).toBeNull();
    expect(line({ consent: ON, start: null })).toBeNull();
  });
  it('for the live cause', () => {
    expect(line({ start: cause('live') })).toBeNull();
  });
});

describe('the designation read refused auth-off: no consent served (review 5093 C2, D-9441)', () => {
  it('draws the readiness read\'s own wait on sign-in, and the lane\'s unconfirmed as the same wait', () => {
    for (const start of [cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
      expect(line({ consent: undefined, refused: 'auth-off', start })).toMatchObject({
        kind: 'waiting', gate: 'auth-off', place: 'security', link: 'Settings › Security', baselineWait: null, lanes: null,
      });
    }
    expect(startLineHeadOf(line({ consent: undefined, refused: 'auth-off', start: cause('waiting', { gate: 'auth-off' }) })!, null))
      .toBe('Waiting on sign-in');
  });
  it('draws no other cause from the readiness read, and nothing before it answers', () => {
    for (const start of [undefined, null, cause('live'), cause('consent-off'), cause('failed', { stop: 'third' }), cause('waiting', { gate: 'baseline-missing' })]) {
      expect(line({ consent: undefined, refused: 'auth-off', start })).toBeNull();
    }
  });
  it('without the refusal, no consent served is still no line', () => {
    expect(line({ consent: undefined, refused: null, start: cause('waiting', { gate: 'auth-off' }) })).toBeNull();
  });
});

describe('the consent on, the lane\'s last pass older (review 5093 C1, D-9440)', () => {
  it('the lane\'s unconfirmed or consent-off cause is stale: "Starting", never "Confirm once"', () => {
    for (const c of ['unconfirmed', 'consent-off'] as const) {
      for (const consent of [ON, ON_QUEUED]) {
        for (const designation of [NONE, PENDING, FAILED]) {
          expect(line({ consent, designation, start: cause(c) })).toEqual({ kind: 'starting' });
          expect(startLineHoldsNotes(consent, null, designation, cause(c), ARMED)).toBe(true);
        }
      }
    }
  });
  it('over a bound Overlord it draws no line: the body lives, and the lane\'s next pass reads it live', () => {
    for (const c of ['unconfirmed', 'consent-off'] as const) {
      expect(line({ consent: ON, designation: BOUND, start: cause(c) })).toBeNull();
    }
  });
});

describe('the consent not yet confirmed', () => {
  it('"Confirm once", whatever the lane\'s cause', () => {
    for (const start of [undefined, cause('live'), cause('failed', { stop: 'third' }), cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
      expect(line({ consent: NEVER, start })).toMatchObject({ kind: 'confirm-once' });
    }
  });
  it('"Confirm again" after a rollback held the record', () => {
    expect(line({ consent: HELD, start: cause('waiting', { gate: 'auth-off' }) })).toMatchObject({ kind: 'confirm-again' });
  });
  it('draws no Try again, whatever else', () => {
    expect(line({ consent: NEVER, start: cause('failed', { stop: 'third' }) })).not.toHaveProperty('tryAgain', true);
  });
  it('draws no line for a bound Overlord: the prompt confirms, and the stopped note says the dead body', () => {
    for (const consent of [NEVER, HELD]) {
      for (const start of [undefined, null, cause('live'), cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
        expect(line({ consent, designation: BOUND, start })).toBeNull();
        expect(startLineHoldsNotes(consent, null, BOUND, start, ARMED)).toBe(false);
      }
    }
  });
  it('a pending or failed attempt still draws the confirm line', () => {
    expect(line({ consent: NEVER, designation: PENDING })).toMatchObject({ kind: 'confirm-once' });
    expect(line({ consent: HELD, designation: FAILED })).toMatchObject({ kind: 'confirm-again' });
  });
  it('with sign-in read off it is a wait on sign-in, which links Security, not a confirm', () => {
    for (const consent of [NEVER, HELD]) {
      for (const start of [undefined, cause('live'), cause('failed', { stop: 'third' })]) {
        expect(line({ consent, start, signIn: SIGN_IN_OFF })).toMatchObject({
          kind: 'waiting', gate: 'auth-off', place: 'security', link: 'Settings › Security', baselineWait: null, lanes: null,
        });
        // A wait leaves the start note drawn (D-9442).
        expect(startLineHoldsNotes(consent, null, NONE, start, SIGN_IN_OFF)).toBe(false);
      }
    }
  });
  it('a bound Overlord with sign-in off is still no line; sign-in armed, locked out or unread confirms', () => {
    expect(line({ consent: NEVER, designation: BOUND, signIn: SIGN_IN_OFF })).toBeNull();
    for (const signIn of [{ kind: 'read', mode: 'locked-out' }, { kind: 'read', mode: 'passphrase' }, { kind: 'unread' }] as const) {
      expect(line({ consent: NEVER, signIn })).toMatchObject({ kind: 'confirm-once' });
      expect(line({ consent: HELD, signIn })).toMatchObject({ kind: 'confirm-again' });
    }
  });
  it('sign-in off changes nothing for a consent that is on', () => {
    expect(line({ consent: ON, start: cause('live'), signIn: SIGN_IN_OFF })).toBeNull();
    expect(line({ consent: ON, start: cause('failed', { stop: 'third' }), signIn: SIGN_IN_OFF })).toMatchObject({ kind: 'failed' });
  });
});

describe('with the consent on', () => {
  it('"Starting the Overlord" while an attempt is pending, and for pending and probe-due', () => {
    expect(line({ designation: PENDING, start: cause('live') })).toMatchObject({ kind: 'starting' });
    expect(line({ start: cause('pending') })).toMatchObject({ kind: 'starting' });
    expect(line({ start: cause('probe-due') })).toMatchObject({ kind: 'starting' });
  });
  it('"Waiting on <gate>" carries the gate, its sentence and the one place that fixes it', () => {
    const l = line({ start: cause('waiting', { gate: 'auth-off' }) });
    expect(l).toMatchObject({ kind: 'waiting', gate: 'auth-off', place: 'security' });
    expect(startLineHeadOf(l!, null)).toBe('Waiting on sign-in');
  });
  it('a waiting cause with no gate has no line to draw as a gate: it is the unread line', () => {
    expect(line({ start: cause('waiting') })).toMatchObject({ kind: 'unread' });
  });
  it('"Could not start: <outcome>. Next try at <time>" for a backing-off', () => {
    const l = line({ designation: FAILED, start: cause('backing-off', { until: Date.UTC(2026, 11, 5, 10, 5) }) });
    expect(l).toMatchObject({ kind: 'backing-off', outcome: 'create-failed', until: Date.UTC(2026, 11, 5, 10, 5) });
    expect(startLineHeadOf(l!, 'The attempt failed')).toBe('Could not start: The attempt failed. Next try at 10:05 UTC.');
  });
  it('"Bringing the Overlord back" with the count, or without one when it is not served', () => {
    const counted = line({ designation: BOUND, start: cause('recovering', { recoveries: 3 }) });
    expect(counted).toMatchObject({ kind: 'recovering', recoveries: 3 });
    expect(startLineHeadOf(counted!, null)).toBe('Bringing the Overlord back: 3 restarts or rebinds in the last 24 hours.');
    expect(startLineHeadOf(line({ start: cause('recovering', { recoveries: 1 }) })!, null))
      .toBe('Bringing the Overlord back: 1 restart or rebind in the last 24 hours.');
    const bare = line({ start: cause('recovering') });
    expect(bare).toMatchObject({ kind: 'recovering', recoveries: null });
    expect(startLineHeadOf(bare!, null)).toBe('Bringing the Overlord back');
  });
  it('a failed lane names which stop ended it and offers Try again', () => {
    for (const stop of AUTOSTART_STOPS) {
      const l = line({ designation: FAILED, start: cause('failed', { stop }) });
      expect(l).toMatchObject({ kind: 'failed', stop, outcome: 'create-failed', tryAgain: true });
    }
    const heads = AUTOSTART_STOPS.map((stop) => startLineHeadOf(line({ start: cause('failed', { stop }) })!, 'Out of tries'));
    expect(new Set(heads).size).toBe(AUTOSTART_STOPS.length);
    for (const h of heads) expect(h).toMatch(/^Could not start: Out of tries\./);
  });
  it('Try again is queued, not offered again, while the operator\'s one waits', () => {
    expect(line({ consent: ON_QUEUED, start: cause('failed', { stop: 'third' }) })).toMatchObject({ kind: 'failed', tryAgain: false, tryAgainQueued: true });
    expect(line({ start: cause('failed', { stop: 'third' }) })).toMatchObject({ tryAgainQueued: false });
  });
  it('Try again appears on a failed stop and on no other line', () => {
    const causes = AUTOSTART_CAUSES.filter((c) => c !== 'unmeasured');
    for (const c of causes) {
      const l = line({ start: cause(c as Exclude<AutoStartCause, 'unmeasured'>, { gate: c === 'waiting' ? 'auth-off' : null, stop: c === 'failed' ? 'third' : null }) });
      expect(l === null ? false : 'tryAgain' in l && l.tryAgain).toBe(c === 'failed');
    }
  });
  it('the unread line for an unmeasured cause, and for a consent that could not be read', () => {
    expect(line({ start: { cause: 'unmeasured', detail: 'row' } })).toMatchObject({ kind: 'unread' });
    expect(line({ consent: UNMEASURED, start: cause('live') })).toMatchObject({ kind: 'unread' });
  });
  it('a failed first start shows on the line with no lane cause served (§4, "overrides the failed-start case")', () => {
    expect(line({ designation: FAILED, start: undefined })).toMatchObject({ kind: 'could-not-start', outcome: 'create-failed' });
    expect(startLineHeadOf(line({ designation: FAILED })!, 'The attempt failed')).toBe('Could not start: The attempt failed.');
    expect(line({ consent: OFF, designation: FAILED })).toBeNull();
  });
});

describe('the tables are total', () => {
  it('START_CAUSE_LINE names every cause', () => {
    expect(Object.keys(START_CAUSE_LINE).sort()).toEqual([...AUTOSTART_CAUSES].sort());
    expect(START_CAUSE_LINE.live).toBeNull();
    // Under a consent read of on these two are stale (D-9440).
    for (const c of ['unconfirmed', 'consent-off'] as const) expect(START_CAUSE_LINE[c]).toBe('starting');
  });
  it('START_GATE_PLACE names all ten gates, each with one sentence and one place', () => {
    expect(AUTOSTART_GATES).toHaveLength(10);
    expect(Object.keys(START_GATE_PLACE).sort()).toEqual([...AUTOSTART_GATES].sort());
    for (const g of AUTOSTART_GATES) {
      expect(START_GATE_PLACE[g].sentence.length).toBeGreaterThan(0);
      expect(START_GATE_PLACE[g].name.length).toBeGreaterThan(0);
    }
  });
  it('each gate\'s place is the one C85 names', () => {
    const place = (g: (typeof AUTOSTART_GATES)[number]): string => START_GATE_PLACE[g].place;
    expect([place('auth-off'), place('insecure-origin')]).toEqual(['security', 'security']);
    expect([place('authority-rolled-back'), place('journal-unreadable')]).toEqual(['restore', 'restore']);
    expect([place('capability-missing'), place('launch-profile-unmet')]).toEqual(['updates', 'updates']);
    expect([place('overlord-lanes-unarmed'), place('baseline-missing')]).toEqual(['shadow-lanes', 'shadow-lanes']);
    expect(place('overlord-single-account')).toBe('accounts');
    expect(place('bad-request')).toBe('session');
  });
  it('the restore banner is on the page itself, so those gates carry no link', () => {
    expect(START_GATE_PLACE['authority-rolled-back'].link).toBeNull();
    expect(START_GATE_PLACE['journal-unreadable'].link).toBeNull();
    for (const g of AUTOSTART_GATES.filter((x) => x !== 'authority-rolled-back' && x !== 'journal-unreadable')) {
      expect(START_GATE_PLACE[g].link).not.toBeNull();
    }
  });
});

describe('the gates carry what the line adds', () => {
  it('baseline-missing carries the baseline wait (a slot while the quiz is healthy)', () => {
    const l = line({ start: cause('waiting', { gate: 'baseline-missing' }) });
    expect(l).toMatchObject({ kind: 'waiting', gate: 'baseline-missing', baselineWait: { kind: 'slot' } });
  });
  it('baseline-missing says the lane to set back to shadow, and the week after a narrowing', () => {
    const live = READ([row('continuity', true), row('launch-profile', false), row('anchor-slot', false)]);
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: live })).toMatchObject({ baselineWait: { kind: 'narrow', lane: 'continuity' } });
    const done = READ(undefined, quiz({
      unattended: { state: 'reported', week: '2026-W49', act: 'done', outcome: 'ok', word: null, detail: null, account: null, at: NOW },
    }));
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: done })).toMatchObject({ baselineWait: { kind: 'next-week', week: '2026-W50' } });
  });
  it('baseline-missing with the card unread says it is unread, never a slot', () => {
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: UNREAD })).toMatchObject({ baselineWait: { kind: 'unread' } });
  });
  it('baseline-missing with the baseline recorded since carries no wait', () => {
    const recorded = READ(undefined, quiz({ baseline: { state: 'recorded', at: NOW } }));
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: recorded })).toMatchObject({ baselineWait: null });
  });
  it('another gate carries no baseline wait', () => {
    expect(line({ start: cause('waiting', { gate: 'auth-off' }) })).toMatchObject({ baselineWait: null });
  });
  it('overlord-lanes-unarmed names the ticked lanes that are not live', () => {
    const two = answer({ word: 'on', values: { ...VALUES, lanes: ['continuity', 'launch-profile'] }, tryAgainPending: false });
    const rows = [row('continuity', true), row('launch-profile', false), row('anchor-slot', false)];
    expect(line({ consent: two, start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: READ(rows) }))
      .toMatchObject({ gate: 'overlord-lanes-unarmed', lanes: ['launch-profile'] });
    expect(line({ start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: READ(rows) }))
      .toMatchObject({ lanes: ['launch-profile', 'anchor-slot'] });
  });
  it('a lane the card does not list is not live; with the card unread the lanes are not measured', () => {
    expect(line({ start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: READ([]) }))
      .toMatchObject({ lanes: [...CONSENT_LANES] });
    expect(line({ start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: UNREAD })).toMatchObject({ lanes: null });
    expect(line({ start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: { kind: 'loading' } })).toMatchObject({ lanes: null });
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: { kind: 'loading' } })).toMatchObject({ baselineWait: { kind: 'loading' } });
  });
  it('another gate names no lanes', () => {
    expect(line({ start: cause('waiting', { gate: 'baseline-missing' }) })).toMatchObject({ lanes: null });
  });
});

describe('startOfReadiness: the lane\'s cause from the readiness read', () => {
  const ready = (start?: ReadinessStart | null) => ({
    word: 'ready', since: NOW, why: null, until: null, questionsGo: 'operator', restartable: false, strandCause: null, ...(start === undefined ? {} : { start }),
  }) as never;
  it('is the served cause while answered or stale; a served null stays null; nothing served is undefined', () => {
    const c = cause('failed', { stop: 'third' });
    expect(startOfReadiness({ state: 'answered', value: ready(c), at: NOW })).toEqual(c);
    expect(startOfReadiness({ state: 'stale', value: ready(c), at: NOW, error: 'x' })).toEqual(c);
    expect(startOfReadiness({ state: 'answered', value: ready(null), at: NOW })).toBeNull();
    expect(startOfReadiness({ state: 'answered', value: ready(), at: NOW })).toBeUndefined();
  });
  it('is undefined while loading, unmeasured or absent', () => {
    for (const r of [{ state: 'loading' }, { state: 'unmeasured', error: 'x' }, { state: 'absent' }] as const) {
      expect(startOfReadiness(r)).toBeUndefined();
    }
  });
});

describe('startLineHoldsNotes: whether the notes step aside, independent of the card\'s read (review 5093 F4, D-9442)', () => {
  it('only for a line that says the lane moves or failed, for every consent, designation and start, whatever the card says', () => {
    const consents = [undefined, ON, OFF, NEVER, HELD, UNMEASURED];
    const designations = [NONE, PENDING, BOUND, FAILED];
    const starts: (ReadinessStart | null | undefined)[] = [
      undefined, null, ...AUTOSTART_CAUSES.filter((c) => c !== 'unmeasured').map((c) => cause(c as Exclude<AutoStartCause, 'unmeasured'>, { gate: 'auth-off' })),
      { cause: 'unmeasured', detail: 'x' },
    ];
    const signIns: SignInRead[] = [ARMED, SIGN_IN_OFF, { kind: 'unread' }];
    for (const consent of consents) for (const designation of designations) for (const start of starts) for (const laneArm of [UNREAD, READ(), { kind: 'loading' } as const]) {
      for (const signIn of signIns) for (const refused of [null, 'auth-off'] as const) {
        const kind = startLineOf({ consent, refused, designation, start, laneArm, now: NOW, signIn })?.kind;
        const holds = kind === 'starting' || kind === 'recovering' || kind === 'backing-off' || kind === 'failed' || kind === 'could-not-start';
        expect(startLineHoldsNotes(consent, refused, designation, start, signIn)).toBe(holds);
      }
    }
  });
  it('an unread, a waiting or a confirm line leaves the notes drawn', () => {
    expect(startLineHoldsNotes(UNMEASURED, null, BOUND, cause('live'), ARMED)).toBe(false);
    expect(startLineHoldsNotes(ON, null, BOUND, cause('waiting', { gate: 'auth-off' }), ARMED)).toBe(false);
    expect(startLineHoldsNotes(NEVER, null, NONE, undefined, ARMED)).toBe(false);
    expect(startLineHoldsNotes(ON, null, BOUND, cause('recovering'), ARMED)).toBe(true);
  });
});

describe('laneArmKeyOf: when the Throne Room reads the Shadow lanes card (auto-start PR 4, Task 10)', () => {
  it('reads for the unconfirmed consent, whatever the cause', () => {
    for (const c of [NEVER, HELD]) for (const s of [undefined, null, cause('live')]) expect(laneArmKeyOf(c, s)).toBe('confirm');
  });
  it('reads for a wait on the baseline or on the lanes, keyed by its gate, and for no other cause or gate', () => {
    expect(laneArmKeyOf(ON, cause('waiting', { gate: 'baseline-missing' }))).toBe('waiting:baseline-missing');
    expect(laneArmKeyOf(ON, cause('waiting', { gate: 'overlord-lanes-unarmed' }))).toBe('waiting:overlord-lanes-unarmed');
    expect(laneArmKeyOf(ON, cause('waiting', { gate: 'auth-off' }))).toBeNull();
    expect(laneArmKeyOf(ON, cause('waiting', { gate: null }))).toBeNull();
    expect(laneArmKeyOf(ON, cause('backing-off', { gate: 'baseline-missing' }))).toBeNull();
    expect(laneArmKeyOf(ON, undefined)).toBeNull();
    expect(laneArmKeyOf(ON, null)).toBeNull();
    expect(laneArmKeyOf(undefined, cause('waiting', { gate: 'baseline-missing' }))).toBe('waiting:baseline-missing');
  });
});

describe('GATE_PLACE_PATH: one route for every place a gate names', () => {
  it('has a row for every place, and a link exactly where the gate has link words', () => {
    for (const [gate, place] of Object.entries(START_GATE_PLACE)) {
      expect(Object.hasOwn(GATE_PLACE_PATH, place.place), gate).toBe(true);
      expect(GATE_PLACE_PATH[place.place] === null, gate).toBe(place.link === null);
    }
  });
  it('every route the line links to is one the console routes (the pwa router\'s own matcher)', () => {
    for (const [place, path] of Object.entries(GATE_PLACE_PATH)) {
      if (path === null) continue;
      expect(matchRoute(path), place).not.toBeNull();
    }
  });
});
