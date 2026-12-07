// The consent's words and draw rules (auto-start PR 4, Task 6; spec §3.2.1 C85): each lane's effect word for word, the baseline
// wait's arms in first-match order, the quiz's next slot and next ISO week, and the three draw rules.
import { describe, expect, it } from 'vitest';
import { ARMED_MODES } from '../../shared/auth-modes';
import { CONSENT_LANES, type ConsentAnswer, type ConsentValuesWire } from '../../shared/overlord-consent';
import {
  ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, QUIZ_SLOT_HOURS_UTC, QUIZ_SLOT_MINUTE, type LaneArmQuizPending,
  type LaneArmQuizTick, type LaneArmQuizView, type LaneArmRowView, type LaneArmView,
} from '../../shared/lane-arm';
import {
  baselineWaitOf, baselineWaitText, CONSENT_CONFIRM_WORDS, CONSENT_LANE_EFFECT, CONSENT_ROW_WORDS, consentPasskeyShown,
  consentPromptShown, consentRowOf, nextIsoWeek, nextQuizSlot, utcClockOf, type LaneArmRead, type SignInRead,
  consentConfirmStartOf, consentRefusalOf, consentLanesNotLive, consentLanesToPost, consentPickersShown, consentStartsWithText, consentSwitchOf, consentValuesText, startNowConsentText, startNowLabelOf,
} from '../src/overlord/consentWords';
import type { CapRead } from '../src/overlord/homePlace';

const VALUES: ConsentValuesWire = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [...CONSENT_LANES] };
const answer = (read: ConsentAnswer['read']): ConsentAnswer => ({ read, proposal: null, startsWith: null });
const ON = answer({ word: 'on', values: VALUES, tryAgainPending: false });
const OFF = answer({ word: 'off', values: VALUES });
const NEVER = answer({ word: 'unconfirmed', why: 'never' });
const HELD = answer({ word: 'unconfirmed', why: 'held', values: VALUES });
const UNMEASURED = answer({ word: 'unmeasured', detail: 'db' });
const WITH_WORD: CapRead = { kind: 'caps', caps: ['overlord-v1'] };
const NO_WORD: CapRead = { kind: 'caps', caps: [] };

const NOW = Date.UTC(2026, 11, 5, 10, 0, 0);
const row = (lane: LaneArmRowView['lane'], live: boolean): LaneArmRowView => ({
  lane, stored: live ? 'live' : 'shadow', detail: null, live, updatedAt: null, imported: null, marker: null,
});
const shadowRows = (): LaneArmRowView[] => CONSENT_LANES.map((l) => row(l, false));
const tick = (over: Partial<LaneArmQuizTick> = {}): LaneArmQuizTick => ({
  week: '2026-W49', act: 'arms', outcome: 'ok', word: null, detail: null, account: null, at: NOW, ...over,
});
const pendingRun = (id: number, recordedAt: number): LaneArmQuizPending => ({
  id, recordedAt, reportShaPrefix: 'abcdef012345', recordedBy: 'hand', measuredAt: recordedAt, score: 0.8, lo: 0.7, hi: 0.9,
  questions: 10, families: 3, answered: 10, runFailed: 0, absent: 0,
});
const quiz = (over: Partial<LaneArmQuizView> = {}): LaneArmQuizView => ({
  baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' }, ...over,
});
const read = (q: LaneArmQuizView | undefined, lanes: LaneArmRowView[] = shadowRows()): LaneArmRead => ({
  kind: 'read', view: { lanes, ...(q === undefined ? {} : { quizBaseline: q }) } satisfies LaneArmView,
});

describe('each lane effect, word for word (C85)', () => {
  it('names every consent lane once', () => {
    expect(Object.keys(CONSENT_LANE_EFFECT).sort()).toEqual([...CONSENT_LANES].sort());
  });
  it('the launch profile, its compact ownership with continuity live, continuity and the anchor slot', () => {
    expect(CONSENT_LANE_EFFECT[LAUNCH_PROFILE_LANE]).toEqual([
      "launch-profile writes every session's launch profile into its route from its next launch.",
      "Auto memory is off for every role but plain, whose Settings row decides.",
      'Every long-lived role, coordinators included, gets its compaction window.',
      "With continuity also live, the launch-profile lane owns every session's compact field, and the route doors refuse it.",
    ]);
    expect(CONSENT_LANE_EFFECT[CONTINUITY_LANE]).toEqual([
      'continuity renews every long-lived session through its generations, every coordinator among them.',
    ]);
    expect(CONSENT_LANE_EFFECT[ANCHOR_SLOT_LANE]).toEqual([
      "anchor-slot replaces today's role card with the server's anchor in the first slot at every start of every top-level session.",
    ]);
  });
  it('the confirm\'s fixed words', () => {
    expect(CONSENT_CONFIRM_WORDS.setLiveToo).toBe('Set these live too');
    expect(CONSENT_CONFIRM_WORDS.confirm).toBe('Confirm');
    expect(CONSENT_CONFIRM_WORDS.confirm).not.toMatch(/start/i);
    expect(CONSENT_CONFIRM_WORDS.title).toBe('Start the Overlord by itself');
  });
});

describe('nextQuizSlot', () => {
  const at = (h: number, m: number, d = 5): number => Date.UTC(2026, 11, d, h, m, 0);
  it('the slots are the timer\'s four, at minute 17', () => {
    expect(QUIZ_SLOT_HOURS_UTC).toEqual([0, 6, 12, 18]);
    expect(QUIZ_SLOT_MINUTE).toBe(17);
  });
  it('is the next of the four slots after now', () => {
    expect(nextQuizSlot(at(0, 0))).toBe(at(0, 17));
    expect(nextQuizSlot(at(0, 18))).toBe(at(6, 17));
    expect(nextQuizSlot(at(10, 0))).toBe(at(12, 17));
    expect(nextQuizSlot(at(12, 16))).toBe(at(12, 17));
    expect(nextQuizSlot(at(18, 16))).toBe(at(18, 17));
  });
  it('a slot that is now has run: the next one is after it', () => {
    expect(nextQuizSlot(at(6, 17))).toBe(at(12, 17));
  });
  it('rolls over midnight, month and year', () => {
    expect(nextQuizSlot(at(18, 17))).toBe(at(0, 17, 6));
    expect(nextQuizSlot(at(23, 59))).toBe(at(0, 17, 6));
    expect(nextQuizSlot(Date.UTC(2026, 11, 31, 20, 0))).toBe(Date.UTC(2027, 0, 1, 0, 17));
  });
  it('is spelled in UTC', () => {
    expect(utcClockOf(at(6, 17))).toBe('06:17 UTC');
    expect(utcClockOf(at(0, 17))).toBe('00:17 UTC');
  });
});

describe('nextIsoWeek (the runner spells weeks YYYY-Www)', () => {
  it('is the next week\'s key', () => {
    expect(nextIsoWeek(Date.UTC(2026, 11, 5, 10))).toBe('2026-W50');
    expect(nextIsoWeek(Date.UTC(2026, 11, 6, 23, 59))).toBe('2026-W50');
    expect(nextIsoWeek(Date.UTC(2026, 11, 7, 0, 0))).toBe('2026-W51');
    expect(nextIsoWeek(Date.UTC(2026, 11, 14))).toBe('2026-W52');
  });
  it('rolls over the ISO year (the year of the week\'s Thursday)', () => {
    expect(nextIsoWeek(Date.UTC(2026, 11, 28))).toBe('2027-W01');
    expect(nextIsoWeek(Date.UTC(2026, 11, 22))).toBe('2026-W53');
    expect(nextIsoWeek(Date.UTC(2025, 11, 29))).toBe('2026-W02');
    // The next week's Thursday is in the ISO year after its calendar year (review 5093 R1: the year-end mutant, the instant's
    // own year for the Thursday's, left this file green).
    expect(nextIsoWeek(Date.UTC(2024, 11, 23))).toBe('2025-W01');
  });
});

describe('baselineWaitOf: one answer, first match', () => {
  it('nothing when the baseline is recorded, even beside a stopped tick or a live lane', () => {
    const q = quiz({ baseline: { state: 'recorded', at: NOW }, unattended: { state: 'reported', ...tick({ outcome: 'failed' }) } });
    expect(baselineWaitOf(read(q, [row(CONTINUITY_LANE, true)]), NOW)).toBeNull();
  });
  it('unread when the view was not read, has no quiz block, or its baseline cannot be read', () => {
    expect(baselineWaitOf({ kind: 'unread' }, NOW)).toEqual({ kind: 'unread' });
    expect(baselineWaitOf(read(undefined), NOW)).toEqual({ kind: 'unread' });
    expect(baselineWaitOf(read(quiz({ baseline: { state: 'unreadable', detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
  });
  it('narrow names the first consent lane that reads live', () => {
    expect(baselineWaitOf(read(quiz(), [row(CONTINUITY_LANE, false), row(LAUNCH_PROFILE_LANE, true)]), NOW))
      .toEqual({ kind: 'narrow', lane: LAUNCH_PROFILE_LANE });
    expect(baselineWaitOf(read(quiz(), [row(ANCHOR_SLOT_LANE, true), row(CONTINUITY_LANE, true)]), NOW))
      .toEqual({ kind: 'narrow', lane: CONTINUITY_LANE });
  });
  it('a live lane that is not one of the three does not narrow', () => {
    expect(baselineWaitOf(read(quiz(), [row('roster-card', true)]), NOW)).toEqual({ kind: 'slot', at: nextQuizSlot(NOW) });
  });
  it('narrow wins over a run waiting by hand and over a stopped tick', () => {
    const q = quiz({
      pending: { ok: true, runs: [pendingRun(3, 10)] }, unattended: { state: 'reported', ...tick({ outcome: 'waiting', word: 'no-room' }) },
    });
    expect(baselineWaitOf(read(q, [row(CONTINUITY_LANE, true)]), NOW)).toEqual({ kind: 'narrow', lane: CONTINUITY_LANE });
  });
  it('hand-run names the oldest pending run', () => {
    const q = quiz({ pending: { ok: true, runs: [pendingRun(9, 300), pendingRun(4, 100), pendingRun(7, 200)] } });
    expect(baselineWaitOf(read(q), NOW)).toEqual({ kind: 'hand-run', runId: 4 });
  });
  it('hand-run wins over a stopped tick; a pending list that failed to read is not a run', () => {
    const stopped = quiz({
      pending: { ok: true, runs: [pendingRun(2, 5)] }, unattended: { state: 'reported', ...tick({ outcome: 'failed', word: 'budget' }) },
    });
    expect(baselineWaitOf(read(stopped), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
  });
  it('a pending list or a last tick that failed to read is unread, never a slot', () => {
    expect(baselineWaitOf(read(quiz({ pending: { ok: false, detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
    expect(baselineWaitOf(read(quiz({ unattended: { state: 'unreadable', detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
    // a run waiting by hand is known whatever the tick says; a live lane narrows before either read matters
    const run = quiz({ pending: { ok: true, runs: [pendingRun(2, 5)] }, unattended: { state: 'unreadable', detail: 'x' } });
    expect(baselineWaitOf(read(run), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
    expect(baselineWaitOf(read(quiz({ pending: { ok: false, detail: 'x' } }), [row(CONTINUITY_LANE, true)]), NOW))
      .toEqual({ kind: 'narrow', lane: CONTINUITY_LANE });
  });
  it('loading is its own answer, not a failed read, and draws no sentence', () => {
    expect(baselineWaitOf({ kind: 'loading' }, NOW)).toEqual({ kind: 'loading' });
    expect(baselineWaitText({ kind: 'loading' })).toBe('');
  });
  it('stopped carries the week\'s word when the tick waits, was refused or failed', () => {
    for (const outcome of ['waiting', 'refused', 'failed'] as const) {
      const q = quiz({ unattended: { state: 'reported', ...tick({ outcome, word: 'no-room' }) } });
      expect(baselineWaitOf(read(q), NOW)).toEqual({ kind: 'stopped', word: 'no-room' });
    }
  });
  it('stopped with no word names the outcome', () => {
    const q = quiz({ unattended: { state: 'reported', ...tick({ outcome: 'failed', word: null }) } });
    expect(baselineWaitOf(read(q), NOW)).toEqual({ kind: 'stopped', word: 'failed' });
  });
  it('next-week when this ISO week\'s tick is done and ok with no baseline', () => {
    const q = quiz({ unattended: { state: 'reported', ...tick({ act: 'done', outcome: 'ok', week: '2026-W49' }) } });
    expect(baselineWaitOf(read(q), NOW)).toEqual({ kind: 'next-week', week: '2026-W50' });
  });
  it('a done tick of an earlier week, or one not yet done, is a slot', () => {
    const old = quiz({ unattended: { state: 'reported', ...tick({ act: 'done', outcome: 'ok', week: '2026-W48' }) } });
    expect(baselineWaitOf(read(old), NOW)).toEqual({ kind: 'slot', at: nextQuizSlot(NOW) });
    const running = quiz({ unattended: { state: 'reported', ...tick({ act: 'arms', outcome: 'ok' }) } });
    expect(baselineWaitOf(read(running), NOW)).toEqual({ kind: 'slot', at: nextQuizSlot(NOW) });
  });
  it('else the next slot, also with no tick reported', () => {
    expect(baselineWaitOf(read(quiz()), NOW)).toEqual({ kind: 'slot', at: nextQuizSlot(NOW) });
    expect(baselineWaitOf(read(quiz({ unattended: undefined })), NOW)).toEqual({ kind: 'slot', at: nextQuizSlot(NOW) });
  });
  it('the sentences', () => {
    expect(baselineWaitText({ kind: 'slot', at: Date.UTC(2026, 11, 5, 12, 17) }))
      .toBe("Waiting for the replay quiz's first baseline: next slot at 12:17 UTC");
    expect(baselineWaitText({ kind: 'narrow', lane: CONTINUITY_LANE })).toBe(
      'The replay quiz can make its baseline only while all three lanes are in shadow: set continuity back to shadow',
    );
    expect(baselineWaitText({ kind: 'next-week', week: '2026-W50' }))
      .toBe("Waiting for the replay quiz's first baseline: the next run is in week 2026-W50");
    expect(baselineWaitText({ kind: 'stopped', word: 'no-room' }))
      .toBe("The replay quiz's week stopped (no-room), so the first baseline waits");
    expect(baselineWaitText({ kind: 'hand-run', runId: 4 }))
      .toBe('A replay quiz run recorded by hand (#4) waits for your confirm on the Shadow lanes card');
    expect(baselineWaitText({ kind: 'unread' })).toBe("The replay quiz's baseline could not be read");
  });
});

describe('consentPromptShown (the Throne Room\'s panel)', () => {
  const ARMED_READ: SignInRead = { kind: 'read', mode: 'passphrase' };
  it('is drawn while the consent reads unconfirmed and the server advertises the Overlord', () => {
    expect(consentPromptShown(NEVER, WITH_WORD, ARMED_READ)).toBe(true);
    expect(consentPromptShown(HELD, WITH_WORD, ARMED_READ)).toBe(true);
  });
  it('is not drawn for on, off, unmeasured, not served or without the word', () => {
    for (const c of [ON, OFF, UNMEASURED, undefined]) expect(consentPromptShown(c, WITH_WORD, ARMED_READ)).toBe(false);
    expect(consentPromptShown(NEVER, NO_WORD, ARMED_READ)).toBe(false);
    expect(consentPromptShown(NEVER, { kind: 'unmeasured' }, ARMED_READ)).toBe(false);
  });
  it('is drawn on a box whose sign-in is armed (passphrase, locked out), and while the read is in flight or failed', () => {
    expect(consentPromptShown(NEVER, WITH_WORD, { kind: 'read', mode: 'locked-out' })).toBe(true);
    expect(consentPromptShown(NEVER, WITH_WORD, { kind: 'unread' })).toBe(true);
  });
  it('is not drawn while sign-in is read off (C84: only on a box whose sign-in is already armed)', () => {
    expect(consentPromptShown(NEVER, WITH_WORD, { kind: 'read', mode: 'off' })).toBe(false);
    expect(consentPromptShown(HELD, WITH_WORD, { kind: 'read', mode: 'off' })).toBe(false);
  });
  it('reads the one owner of "is sign-in armed" (shared/api.ts, D-9443): only off, and a mode it does not know, are not armed', () => {
    expect(ARMED_MODES).toEqual({ passphrase: true, 'locked-out': true });
    expect(consentPromptShown(NEVER, WITH_WORD, { kind: 'read', mode: 'locked-out' })).toBe(true);
    expect(consentPromptShown(NEVER, WITH_WORD, { kind: 'read', mode: 'device-bound' as never })).toBe(false);
  });
});

describe('consentPasskeyShown (Settings › Security, beside the first passkey)', () => {
  const armed = { mode: 'passphrase', passkeysEnrolled: 1 };
  const list = { kind: 'read', list: { credentials: [{}], storeUnreadable: false } } as const;
  const empty = { kind: 'read', list: { credentials: [], storeUnreadable: false } } as const;
  it('is drawn with sign-in armed, a passkey, the consent unconfirmed and the word', () => {
    expect(consentPasskeyShown(NEVER, armed, list, WITH_WORD)).toBe(true);
    expect(consentPasskeyShown(HELD, { mode: 'locked-out', passkeysEnrolled: 2 }, { kind: 'failed' }, WITH_WORD)).toBe(true);
  });
  it('a passkey is known from the count or from the list', () => {
    expect(consentPasskeyShown(NEVER, { mode: 'passphrase' }, list, WITH_WORD)).toBe(true);
    expect(consentPasskeyShown(NEVER, { mode: 'passphrase', passkeysEnrolled: 0 }, empty, WITH_WORD)).toBe(false);
    expect(consentPasskeyShown(NEVER, { mode: 'passphrase' }, { kind: 'pending' }, WITH_WORD)).toBe(false);
  });
  it('not drawn with sign-in off or unknown', () => {
    expect(consentPasskeyShown(NEVER, { mode: 'off', passkeysEnrolled: 1 }, list, WITH_WORD)).toBe(false);
    expect(consentPasskeyShown(NEVER, { passkeysEnrolled: 1 }, list, WITH_WORD)).toBe(false);
  });
  it('not drawn once confirmed, off, unmeasured, not served, or without the word', () => {
    for (const c of [ON, OFF, UNMEASURED, undefined]) expect(consentPasskeyShown(c, armed, list, WITH_WORD)).toBe(false);
    expect(consentPasskeyShown(NEVER, armed, list, NO_WORD)).toBe(false);
  });
});

describe('consentRowOf (the Its session card\'s row)', () => {
  it('is no row for an older server (not served)', () => {
    expect(consentRowOf(undefined)).toBeNull();
  });
  it('carries the word, the recorded values and whether a switch is offered', () => {
    expect(consentRowOf(ON)).toEqual({ word: 'on', values: VALUES, switchOffered: true });
    expect(consentRowOf(OFF)).toEqual({ word: 'off', values: VALUES, switchOffered: true });
    expect(consentRowOf(HELD)).toEqual({ word: 'unconfirmed', values: VALUES, switchOffered: true });
    expect(consentRowOf(NEVER)).toEqual({ word: 'unconfirmed', values: null, switchOffered: true });
  });
  it('an unmeasured consent offers no switch, never folded into on or off', () => {
    expect(consentRowOf(UNMEASURED)).toEqual({ word: 'unmeasured', values: null, switchOffered: false });
  });
  it('is no row for a read word this build does not know (a newer server), never a throw', () => {
    expect(consentRowOf({ read: { word: 'paused' }, proposal: null, startsWith: null } as never)).toBeNull();
  });
  it('has a word for every read word', () => {
    for (const w of ['on', 'off', 'unconfirmed', 'unmeasured'] as const) expect(CONSENT_ROW_WORDS[w].length).toBeGreaterThan(0);
  });
});

describe('the confirm\'s and Start now\'s rules (auto-start PR 4, Tasks 9 and 11)', () => {
  const POOLS = { pools: ['pool-a'], untagged: false };
  it('consentRefusalOf: auth-off says sign-in is off and links Security; any other word is quoted', () => {
    expect(consentRefusalOf('auth-off', 'record')).toEqual({ text: expect.stringContaining('sign-in is off'), link: true });
    expect(consentRefusalOf('bad-request', 'record')).toEqual({ text: 'Refused: bad-request', link: false });
    expect(consentRefusalOf('toString', 'record')).toEqual({ text: 'Refused: toString', link: false });
    expect(consentRefusalOf(null, 'record')).toEqual({ text: 'Refused', link: false });
  });
  it('consentRefusalOf: auth-off on Try again says the start needs sign-in, not that a consent cannot be recorded', () => {
    const r = consentRefusalOf('auth-off', 'try-again');
    expect(r).toEqual({ text: expect.stringContaining('Try again'), link: true });
    expect(r.text).toContain('sign-in is off');
    expect(r.text).not.toContain('cannot be recorded');
    expect(consentRefusalOf('bad-request', 'try-again')).toEqual({ text: 'Refused: bad-request', link: false });
  });
  it('startNowLabelOf: "Start now" only where the consent is served', () => {
    expect(startNowLabelOf(ON, 'Start The Overlord')).toBe('Start now');
    expect(startNowLabelOf(undefined, 'Start The Overlord')).toBe('Start The Overlord');
  });
  it('consentConfirmStartOf: startsWith, else the proposal, else nothing', () => {
    const sw = { model: 'fable', accountPools: POOLS, from: 'row' } as const;
    expect(consentConfirmStartOf({ read: NEVER.read, proposal: { model: 'opus', accountPools: POOLS }, startsWith: sw })).toEqual(sw);
    expect(consentConfirmStartOf({ read: NEVER.read, proposal: { model: 'opus', accountPools: POOLS }, startsWith: null }))
      .toEqual({ model: 'opus', accountPools: POOLS, from: 'proposal' });
    expect(consentConfirmStartOf({ read: NEVER.read, proposal: null, startsWith: null })).toBeNull();
  });
  it('startNowConsentText: a sentence only for a record the writer refused', () => {
    expect(startNowConsentText(undefined)).toBeNull();
    expect(startNowConsentText({ recorded: true })).toBeNull();
    expect(startNowConsentText({ recorded: false, word: 'unmeasured', detail: 'db' })).toContain('not recorded (unmeasured: db)');
  });
  it('consentSwitchOf: on turns off, off and unconfirmed turn on, unmeasured offers none', () => {
    expect(consentSwitchOf(consentRowOf(ON)!)).toBe('turn-off');
    expect(consentSwitchOf(consentRowOf(OFF)!)).toBe('turn-on');
    expect(consentSwitchOf(consentRowOf(NEVER)!)).toBe('turn-on');
    expect(consentSwitchOf(consentRowOf(HELD)!)).toBe('turn-on');
    expect(consentSwitchOf(consentRowOf(UNMEASURED)!)).toBeNull();
  });
  it('consentValuesText: class, set and lanes', () => {
    expect(consentValuesText(VALUES)).toBe('opus; pool-a; lanes set live: continuity, launch-profile, anchor-slot');
    expect(consentValuesText({ model: 'fable', accountPools: { pools: [], untagged: true }, lanes: [] }))
      .toBe('fable; no pool, untagged accounts; no lanes set live');
  });
  it('consentStartsWithText: the class, the pools and untagged', () => {
    expect(consentStartsWithText({ model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: true }, from: 'consent' }))
      .toBe('It will start with: opus, pool-a, pool-b, untagged accounts.');
    expect(consentStartsWithText({ model: 'fable', accountPools: { pools: [], untagged: false }, from: 'row' }))
      .toBe('It will start with: fable, no pool.');
  });
  it('consentPickersShown: not where a live row decides the start', () => {
    expect(consentPickersShown({ model: 'opus', accountPools: POOLS, from: 'row' })).toBe(false);
    expect(consentPickersShown({ model: 'opus', accountPools: POOLS, from: 'consent' })).toBe(true);
    expect(consentPickersShown({ model: 'opus', accountPools: POOLS, from: 'proposal' })).toBe(true);
  });
  it('consentLanesNotLive: every live lane left out, all three while the card is unread', () => {
    expect(consentLanesNotLive({ kind: 'unread' })).toEqual([...CONSENT_LANES]);
    expect(consentLanesNotLive({ kind: 'loading' })).toEqual([...CONSENT_LANES]);
    expect(consentLanesNotLive(read(undefined, shadowRows()))).toEqual([...CONSENT_LANES]);
    expect(consentLanesNotLive(read(undefined, [row(CONTINUITY_LANE, true), row(LAUNCH_PROFILE_LANE, false), row(ANCHOR_SLOT_LANE, false)])))
      .toEqual([LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE]);
    expect(consentLanesNotLive(read(undefined, CONSENT_LANES.map((l) => row(l, true))))).toEqual([]);
  });
  it('consentLanesToPost: sorted by name for the door, none when unticked', () => {
    expect(consentLanesToPost(CONSENT_LANES, true)).toEqual([ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE]);
    expect(consentLanesToPost(CONSENT_LANES, false)).toEqual([]);
    expect(consentLanesToPost([], true)).toEqual([]);
  });
});
