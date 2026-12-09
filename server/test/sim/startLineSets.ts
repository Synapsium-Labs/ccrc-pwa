// The start consent's words and the Throne Room's start line (auto-start PR 4, Task 6): their oracle cases and mutant sets. The
// deciders are pure L1 functions in the PWA (`pwa/src/overlord/consentWords.ts`, `startLine.ts`, `placeWords.ts`); their cases are
// restated here over a loaded module, as `homeSets.ts` does, so `mutation-floors.test.ts` can run them against each textual
// mutant. The pwa suites (`overlord-consent-words.test.ts`, `overlord-start-line.test.ts`) pin the same behaviour against the
// real modules. The modules load by path at runtime, so vitest's import graph does not tie them to the floors suite.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// The loaded modules' shapes, written here and only as far as the cases use them (no type edge into `pwa/`, TS2835).
type Lane = 'continuity' | 'launch-profile' | 'anchor-slot';
interface LaneRow { lane: string; live: boolean }
interface Tick { week: string | null; act: string; outcome: 'ok' | 'waiting' | 'refused' | 'failed'; word: string | null; detail: null; account: null; at: number }
interface Quiz {
  baseline: { state: 'recorded'; at: number } | { state: 'not-yet' } | { state: 'unreadable'; detail: string };
  pending: { ok: true; runs: { id: number; recordedAt: number }[] } | { ok: false; detail: string };
  unattended?: { state: 'none' } | ({ state: 'reported' } & Tick) | { state: 'unreadable'; detail: string };
}
type LaneArmRead = { kind: 'loading' } | { kind: 'unread' } | { kind: 'read'; view: { lanes: LaneRow[]; quizBaseline?: Quiz } };
type SignIn = { kind: 'unread' } | { kind: 'read'; mode: 'off' | 'passphrase' | 'locked-out' };
type Wait =
  | { kind: 'loading' } | { kind: 'unread' } | { kind: 'narrow'; lane: Lane } | { kind: 'hand-run'; runId: number } | { kind: 'stopped'; word: string }
  | { kind: 'next-week'; week: string } | { kind: 'slot'; at: number };
interface Values { model: 'opus' | 'fable'; accountPools: { pools: string[]; untagged: boolean }; lanes: Lane[] }
type ConsentRead =
  | { word: 'on'; values: Values; tryAgainPending: boolean } | { word: 'off'; values: Values }
  | { word: 'unconfirmed'; why: 'never' } | { word: 'unconfirmed'; why: 'held'; values: Values } | { word: 'unmeasured'; detail: string };
interface Consent { read: ConsentRead; proposal: null; startsWith: null }
type CapRead = { kind: 'unmeasured' } | { kind: 'caps'; caps: string[] };
type DesignationState =
  | { kind: 'unmeasured'; why: string } | { kind: 'none' } | { kind: 'failed-start'; outcome: string }
  | { kind: 'pending'; sessionId: string } | { kind: 'bound'; sessionId: string };
type Start =
  | { cause: string; gate: string | null; until: number | null; stop: string | null; recoveries?: number } | { cause: 'unmeasured'; detail: string };

interface ConsentWordsModule {
  nextQuizSlot(now: number): number;
  utcClockOf(at: number): string;
  isoWeekOf(at: number): string;
  nextIsoWeek(now: number): string;
  baselineWaitOf(laneArm: LaneArmRead, now: number): Wait | null;
  baselineWaitText(w: Wait): string;
  consentPromptShown(consent: Consent | undefined, caps: CapRead, signIn: SignIn): boolean;
  consentPasskeyShown(
    consent: Consent | undefined, signIn: { mode?: string; passkeysEnrolled?: number },
    passkeys: { kind: string; list?: { credentials: unknown[] } }, caps: CapRead,
  ): boolean;
  consentRowOf(consent: Consent | undefined): { word: string; values: Values | null; switchOffered: boolean } | null;
  consentSwitchOf(row: { word: string; values: Values | null; switchOffered: boolean }): 'turn-off' | 'turn-on' | null;
  consentValuesText(v: Values): string;
  startNowConsentText(c: { recorded: true } | { recorded: false; word: string; detail: string } | undefined): string | null;
  consentRefusalOf(word: string | null, act: 'record' | 'try-again'): { text: string; link: boolean };
  startNowLabelOf(consent: Consent | undefined, fallback: string): string;
  consentConfirmStartOf(consent: FullConsent): StartsWith | null;
  consentStartsWithText(s: StartsWith): string;
  consentPickersShown(s: StartsWith): boolean;
  consentLanesNotLive(laneArm: LaneArmRead): readonly Lane[];
  consentLanesToPost(listed: readonly Lane[], ticked: boolean): readonly Lane[];
}
interface PoolsWire { pools: string[]; untagged: boolean }
interface StartsWith { model: 'opus' | 'fable'; accountPools: PoolsWire; from: 'row' | 'consent' | 'proposal' }
interface FullConsent { read: ConsentRead; proposal: { model: 'opus'; accountPools: PoolsWire } | null; startsWith: StartsWith | null }
type Line = { kind: string; [k: string]: unknown };
type Refused = 'auth-off' | null;
interface StartLineModule {
  startLineOf(i: {
    consent: Consent | undefined; refused: Refused; designation: DesignationState; start: Start | null | undefined; laneArm: LaneArmRead;
    signIn: SignIn; now: number;
  }): Line | null;
  startLineHoldsNotes(consent: Consent | undefined, refused: Refused, designation: DesignationState, start: Start | null | undefined, signIn: SignIn): boolean;
  startLineHeadOf(line: Line, outcomeText: string | null): string;
  startOfReadiness(read: { state: string; value?: { start?: Start | null } }): Start | null | undefined;
  laneArmKeyOf(consent: Consent | undefined, start: Start | null | undefined): string | null;
}
interface PlaceWordsModule {
  startNoteOf(d: DesignationState, startLineDrawn: boolean): { kind: string; outcome?: string } | null;
  stoppedNoteOf(
    d: DesignationState, readiness: unknown, pending: null, now: number, startLineDrawn: boolean,
  ): { kind: string } | null;
}

const NOW = Date.UTC(2026, 11, 5, 10, 0, 0);
const at = (h: number, m: number, d = 5): number => Date.UTC(2026, 11, d, h, m, 0);
const LANES: Lane[] = ['continuity', 'launch-profile', 'anchor-slot'];
const VALUES: Values = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: LANES };
const consent = (read: ConsentRead): Consent => ({ read, proposal: null, startsWith: null });
const ON = consent({ word: 'on', values: VALUES, tryAgainPending: false });
const ON_QUEUED = consent({ word: 'on', values: VALUES, tryAgainPending: true });
const OFF = consent({ word: 'off', values: VALUES });
const NEVER = consent({ word: 'unconfirmed', why: 'never' });
const HELD = consent({ word: 'unconfirmed', why: 'held', values: VALUES });
const UNMEASURED = consent({ word: 'unmeasured', detail: 'db' });
const WITH_WORD: CapRead = { kind: 'caps', caps: ['overlord-v1'] };
const NO_WORD: CapRead = { kind: 'caps', caps: [] };

const row = (lane: string, live: boolean): LaneRow => ({ lane, live });
const shadow = (): LaneRow[] => LANES.map((l) => row(l, false));
const tick = (over: Partial<Tick> = {}): Tick => ({ week: '2026-W49', act: 'arms', outcome: 'ok', word: null, detail: null, account: null, at: NOW, ...over });
const quiz = (over: Partial<Quiz> = {}): Quiz => ({ baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' }, ...over });
const read = (q: Quiz | undefined, lanes: LaneRow[] = shadow()): LaneArmRead =>
  ({ kind: 'read', view: { lanes, ...(q === undefined ? {} : { quizBaseline: q }) } });
const UNREAD: LaneArmRead = { kind: 'unread' };
const LOADING: LaneArmRead = { kind: 'loading' };
const ARMED: SignIn = { kind: 'read', mode: 'passphrase' };
const SIGN_IN_OFF: SignIn = { kind: 'read', mode: 'off' };
const SIGN_IN_UNREAD: SignIn = { kind: 'unread' };

// ── consentWords.ts ──────────────────────────────────────────────────────────────────────────────────────────────────

export function nextQuizSlotCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'the next of the four slots after now, at minute 17': () => {
      expect(m.nextQuizSlot(at(0, 0))).toBe(at(0, 17));
      expect(m.nextQuizSlot(at(0, 18))).toBe(at(6, 17));
      expect(m.nextQuizSlot(at(10, 0))).toBe(at(12, 17));
      expect(m.nextQuizSlot(at(12, 16))).toBe(at(12, 17));
      expect(m.nextQuizSlot(at(18, 16))).toBe(at(18, 17));
    },
    'a slot that is now has run: the next one is after it': () => {
      expect(m.nextQuizSlot(at(6, 17))).toBe(at(12, 17));
    },
    'rolls over midnight, month and year': () => {
      expect(m.nextQuizSlot(at(18, 17))).toBe(at(0, 17, 6));
      expect(m.nextQuizSlot(at(23, 59))).toBe(at(0, 17, 6));
      expect(m.nextQuizSlot(Date.UTC(2026, 11, 31, 20, 0))).toBe(Date.UTC(2027, 0, 1, 0, 17));
    },
    'is spelled in UTC': () => {
      expect(m.utcClockOf(at(6, 17))).toBe('06:17 UTC');
      expect(m.utcClockOf(at(0, 17))).toBe('00:17 UTC');
      expect(m.utcClockOf(at(18, 59))).toBe('18:59 UTC');
    },
  };
}

export function nextIsoWeekCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    "is the next week's key": () => {
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 5, 10))).toBe('2026-W50');
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 6, 23, 59))).toBe('2026-W50');
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 7, 0, 0))).toBe('2026-W51');
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 14))).toBe('2026-W52');
    },
    'rolls over the ISO year, the year of the week\'s Thursday': () => {
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 28))).toBe('2027-W01');
      expect(m.nextIsoWeek(Date.UTC(2026, 11, 22))).toBe('2026-W53');
      expect(m.nextIsoWeek(Date.UTC(2025, 11, 29))).toBe('2026-W02');
      expect(m.nextIsoWeek(Date.UTC(2024, 11, 23))).toBe('2025-W01');
    },
    'a week key is padded to two digits': () => {
      expect(m.isoWeekOf(Date.UTC(2026, 0, 6))).toBe('2026-W02');
    },
  };
}

export function baselineWaitCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  const slot = { kind: 'slot', at: m.nextQuizSlot(NOW) };
  const reported = (over: Partial<Tick>): Quiz => quiz({ unattended: { state: 'reported', ...tick(over) } });
  return {
    'nothing when the baseline is recorded, beside a stopped tick or a live lane': () => {
      const q = quiz({ baseline: { state: 'recorded', at: NOW }, unattended: { state: 'reported', ...tick({ outcome: 'failed' }) } });
      expect(m.baselineWaitOf(read(q, [row('continuity', true)]), NOW)).toBeNull();
    },
    'unread when the view was not read, has no quiz block, or its baseline cannot be read': () => {
      expect(m.baselineWaitOf(UNREAD, NOW)).toEqual({ kind: 'unread' });
      expect(m.baselineWaitOf(read(undefined), NOW)).toEqual({ kind: 'unread' });
      expect(m.baselineWaitOf(read(quiz({ baseline: { state: 'unreadable', detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
    },
    'narrow names the first consent lane that reads live; another lane does not narrow': () => {
      expect(m.baselineWaitOf(read(quiz(), [row('continuity', false), row('launch-profile', true)]), NOW)).toEqual({ kind: 'narrow', lane: 'launch-profile' });
      expect(m.baselineWaitOf(read(quiz(), [row('anchor-slot', true), row('continuity', true)]), NOW)).toEqual({ kind: 'narrow', lane: 'continuity' });
      expect(m.baselineWaitOf(read(quiz(), [row('roster-card', true), row('continuity', false)]), NOW)).toEqual(slot);
    },
    'narrow wins over a run waiting by hand and over a stopped tick': () => {
      const q = quiz({ pending: { ok: true, runs: [{ id: 3, recordedAt: 10 }] }, unattended: { state: 'reported', ...tick({ outcome: 'waiting', word: 'no-room' }) } });
      expect(m.baselineWaitOf(read(q, [row('continuity', true)]), NOW)).toEqual({ kind: 'narrow', lane: 'continuity' });
    },
    'hand-run names the oldest pending run, the lowest id on a tie': () => {
      const runs = [{ id: 9, recordedAt: 300 }, { id: 4, recordedAt: 100 }, { id: 7, recordedAt: 200 }];
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: true, runs } })), NOW)).toEqual({ kind: 'hand-run', runId: 4 });
      const tie = [{ id: 8, recordedAt: 100 }, { id: 5, recordedAt: 100 }, { id: 6, recordedAt: 100 }];
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: true, runs: tie } })), NOW)).toEqual({ kind: 'hand-run', runId: 5 });
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: true, runs: [{ id: 2, recordedAt: 5 }] } })), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
    },
    'hand-run wins over a stopped tick': () => {
      const q = quiz({ pending: { ok: true, runs: [{ id: 2, recordedAt: 5 }] }, unattended: { state: 'reported', ...tick({ outcome: 'failed', word: 'budget' }) } });
      expect(m.baselineWaitOf(read(q), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
    },
    'a pending list or a last tick that failed to read is unread, never a slot; a run known by hand or a live lane still wins': () => {
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: false, detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
      expect(m.baselineWaitOf(read(quiz({ unattended: { state: 'unreadable', detail: 'x' } })), NOW)).toEqual({ kind: 'unread' });
      const run = quiz({ pending: { ok: true, runs: [{ id: 2, recordedAt: 5 }] }, unattended: { state: 'unreadable', detail: 'x' } });
      expect(m.baselineWaitOf(read(run), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: false, detail: 'x' } }), [row('continuity', true)]), NOW)).toEqual({ kind: 'narrow', lane: 'continuity' });
    },
    'loading while the card is first read, and it draws no sentence': () => {
      expect(m.baselineWaitOf(LOADING, NOW)).toEqual({ kind: 'loading' });
      expect(m.baselineWaitText({ kind: 'loading' })).toBe('');
    },
    "stopped carries the week's word when the tick waits, was refused or failed; no word names the outcome": () => {
      for (const outcome of ['waiting', 'refused', 'failed'] as const) {
        expect(m.baselineWaitOf(read(reported({ outcome, word: 'no-room' })), NOW)).toEqual({ kind: 'stopped', word: 'no-room' });
      }
      expect(m.baselineWaitOf(read(reported({ outcome: 'failed', word: null })), NOW)).toEqual({ kind: 'stopped', word: 'failed' });
    },
    "next-week when this ISO week's tick is done and ok; an earlier week's, or one not done, is a slot": () => {
      expect(m.baselineWaitOf(read(reported({ act: 'done', week: '2026-W49' })), NOW)).toEqual({ kind: 'next-week', week: '2026-W50' });
      expect(m.baselineWaitOf(read(reported({ act: 'done', week: '2026-W48' })), NOW)).toEqual(slot);
      expect(m.baselineWaitOf(read(reported({ act: 'arms' })), NOW)).toEqual(slot);
    },
    'else the next slot, also with no tick reported': () => {
      expect(m.baselineWaitOf(read(quiz()), NOW)).toEqual(slot);
      expect(m.baselineWaitOf(read({ baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] } }), NOW)).toEqual(slot);
    },
    'the sentences': () => {
      expect(m.baselineWaitText({ kind: 'slot', at: at(12, 17) })).toBe("Waiting for the replay quiz's first baseline: next slot at 12:17 UTC");
      expect(m.baselineWaitText({ kind: 'narrow', lane: 'continuity' }))
        .toBe('The replay quiz can make its baseline only while all three lanes are in shadow: set continuity back to shadow');
      expect(m.baselineWaitText({ kind: 'next-week', week: '2026-W50' })).toBe("Waiting for the replay quiz's first baseline: the next run is in week 2026-W50");
      expect(m.baselineWaitText({ kind: 'stopped', word: 'no-room' })).toBe("The replay quiz's week stopped (no-room), so the first baseline waits");
      expect(m.baselineWaitText({ kind: 'hand-run', runId: 4 })).toBe('A replay quiz run recorded by hand (#4) waits for your confirm on the Shadow lanes card');
      expect(m.baselineWaitText({ kind: 'unread' })).toBe("The replay quiz's baseline could not be read");
    },
  };
}

export function promptCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'drawn while the consent reads unconfirmed and the server advertises the Overlord': () => {
      expect(m.consentPromptShown(NEVER, WITH_WORD, ARMED)).toBe(true);
      expect(m.consentPromptShown(HELD, WITH_WORD, ARMED)).toBe(true);
    },
    'not drawn for on, off, unmeasured, not served, or without the word': () => {
      for (const c of [ON, OFF, UNMEASURED, undefined]) expect(m.consentPromptShown(c, WITH_WORD, ARMED)).toBe(false);
      expect(m.consentPromptShown(NEVER, NO_WORD, ARMED)).toBe(false);
      expect(m.consentPromptShown(NEVER, { kind: 'unmeasured' }, ARMED)).toBe(false);
      expect(m.consentPromptShown(ON, NO_WORD, ARMED)).toBe(false);
    },
    'drawn with sign-in armed, locked out, or not read yet; not with sign-in read off': () => {
      expect(m.consentPromptShown(NEVER, WITH_WORD, { kind: 'read', mode: 'locked-out' })).toBe(true);
      expect(m.consentPromptShown(HELD, WITH_WORD, SIGN_IN_UNREAD)).toBe(true);
      expect(m.consentPromptShown(NEVER, WITH_WORD, SIGN_IN_OFF)).toBe(false);
      expect(m.consentPromptShown(HELD, WITH_WORD, SIGN_IN_OFF)).toBe(false);
      expect(m.consentPromptShown(ON, WITH_WORD, SIGN_IN_UNREAD)).toBe(false);
      expect(m.consentPromptShown(NEVER, NO_WORD, SIGN_IN_UNREAD)).toBe(false);
    },
  };
}

export function passkeyCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  const armed = { mode: 'passphrase', passkeysEnrolled: 1 };
  const list = { kind: 'read', list: { credentials: [{}] } };
  const empty = { kind: 'read', list: { credentials: [] } };
  return {
    'drawn with sign-in armed, a passkey, the consent unconfirmed and the word': () => {
      expect(m.consentPasskeyShown(NEVER, armed, list, WITH_WORD)).toBe(true);
      expect(m.consentPasskeyShown(HELD, { mode: 'locked-out', passkeysEnrolled: 2 }, { kind: 'failed' }, WITH_WORD)).toBe(true);
    },
    'a passkey is known from the count or from the list': () => {
      expect(m.consentPasskeyShown(NEVER, { mode: 'passphrase' }, list, WITH_WORD)).toBe(true);
      expect(m.consentPasskeyShown(NEVER, { mode: 'passphrase', passkeysEnrolled: 0 }, empty, WITH_WORD)).toBe(false);
      expect(m.consentPasskeyShown(NEVER, { mode: 'passphrase' }, { kind: 'pending' }, WITH_WORD)).toBe(false);
      expect(m.consentPasskeyShown(NEVER, { mode: 'passphrase', passkeysEnrolled: 0 }, { kind: 'pending' }, WITH_WORD)).toBe(false);
    },
    'not drawn with sign-in off or unknown': () => {
      expect(m.consentPasskeyShown(NEVER, { mode: 'off', passkeysEnrolled: 1 }, list, WITH_WORD)).toBe(false);
      expect(m.consentPasskeyShown(NEVER, { passkeysEnrolled: 1 }, list, WITH_WORD)).toBe(false);
      expect(m.consentPasskeyShown(NEVER, { mode: 'constructor', passkeysEnrolled: 1 }, list, WITH_WORD)).toBe(false);
    },
    'not drawn once confirmed, off, unmeasured, not served, or without the word': () => {
      for (const c of [ON, OFF, UNMEASURED, undefined]) expect(m.consentPasskeyShown(c, armed, list, WITH_WORD)).toBe(false);
      expect(m.consentPasskeyShown(NEVER, armed, list, NO_WORD)).toBe(false);
    },
  };
}

export function rowCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'no row for an older server': () => {
      expect(m.consentRowOf(undefined)).toBeNull();
    },
    'no row for a read word this build does not know': () => {
      expect(m.consentRowOf({ read: { word: 'paused' } as never, proposal: null, startsWith: null })).toBeNull();
    },
    'the word, the recorded values and whether a switch is offered': () => {
      expect(m.consentRowOf(ON)).toEqual({ word: 'on', values: VALUES, switchOffered: true });
      expect(m.consentRowOf(OFF)).toEqual({ word: 'off', values: VALUES, switchOffered: true });
      expect(m.consentRowOf(HELD)).toEqual({ word: 'unconfirmed', values: VALUES, switchOffered: true });
      expect(m.consentRowOf(NEVER)).toEqual({ word: 'unconfirmed', values: null, switchOffered: true });
    },
    'an unmeasured consent offers no switch': () => {
      expect(m.consentRowOf(UNMEASURED)).toEqual({ word: 'unmeasured', values: null, switchOffered: false });
    },
  };
}

const ROW = (word: string, switchOffered: boolean): { word: string; values: Values | null; switchOffered: boolean } => ({ word, values: null, switchOffered });
const SW: StartsWith = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: true }, from: 'consent' };

export function switchCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'on turns off; every other offered word turns on': () => {
      expect(m.consentSwitchOf(ROW('on', true))).toBe('turn-off');
      expect(m.consentSwitchOf(ROW('off', true))).toBe('turn-on');
      expect(m.consentSwitchOf(ROW('unconfirmed', true))).toBe('turn-on');
    },
    'no switch where none is offered': () => {
      expect(m.consentSwitchOf(ROW('unmeasured', false))).toBeNull();
      expect(m.consentSwitchOf(ROW('on', false))).toBeNull();
    },
  };
}

export function valuesTextCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'class, set and lanes, joined': () => {
      expect(m.consentValuesText({ model: 'fable', accountPools: { pools: ['pool-a', 'pool-b'], untagged: true }, lanes: ['continuity', 'anchor-slot'] }))
        .toBe('fable; pool-a, pool-b, untagged accounts; lanes set live: continuity, anchor-slot');
    },
    'no pool, no untagged, no lanes say so': () => {
      expect(m.consentValuesText({ model: 'opus', accountPools: { pools: [], untagged: false }, lanes: [] })).toBe('opus; no pool; no lanes set live');
      expect(m.consentValuesText({ model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['continuity'] }))
        .toBe('opus; pool-a; lanes set live: continuity');
    },
  };
}

export function startNowTextCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'nothing to say when the answer carried none or it was recorded': () => {
      expect(m.startNowConsentText(undefined)).toBeNull();
      expect(m.startNowConsentText({ recorded: true })).toBeNull();
    },
    'a refused record is said with the word and the detail': () => {
      expect(m.startNowConsentText({ recorded: false, word: 'auth-off', detail: 'sign-in is dark' }))
        .toBe('The Overlord is starting, but the consent was not recorded (auth-off: sign-in is dark). Turn it on in the row above.');
    },
  };
}

export function refusalCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'a known word has its sentence and the Security link': () => {
      expect(m.consentRefusalOf('auth-off', 'record')).toEqual({ text: 'Console sign-in is off, so the consent cannot be recorded.', link: true });
    },
    'on Try again the known word says the start needs sign-in, with the link': () => {
      expect(m.consentRefusalOf('auth-off', 'try-again')).toEqual({ text: "Console sign-in is off, and the start's Try again needs it.", link: true });
      expect(m.consentRefusalOf('step-up', 'try-again')).toEqual({ text: 'Refused: step-up', link: false });
      expect(m.consentRefusalOf('constructor', 'try-again')).toEqual({ text: 'Refused: constructor', link: false });
      expect(m.consentRefusalOf(null, 'try-again')).toEqual({ text: 'Refused', link: false });
    },
    'an unknown word is "Refused: word", with no link; a table name on the prototype is not a word it knows': () => {
      expect(m.consentRefusalOf('step-up', 'record')).toEqual({ text: 'Refused: step-up', link: false });
      expect(m.consentRefusalOf('constructor', 'record')).toEqual({ text: 'Refused: constructor', link: false });
    },
    'no word is "Refused"': () => {
      expect(m.consentRefusalOf(null, 'record')).toEqual({ text: 'Refused', link: false });
    },
  };
}

export function labelCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'Start now where the consent is served, the fallback for an older server': () => {
      expect(m.startNowLabelOf(undefined, 'Start')).toBe('Start');
      expect(m.startNowLabelOf(NEVER, 'Start')).toBe('Start now');
      expect(m.startNowLabelOf(ON, 'Begin')).toBe('Start now');
    },
  };
}

export function confirmStartCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  const proposal = { model: 'opus' as const, accountPools: { pools: ['pool-b'], untagged: false } };
  return {
    "the designation's startsWith is the one posted, as it is": () => {
      const c: FullConsent = { read: NEVER.read, proposal, startsWith: SW };
      expect(m.consentConfirmStartOf(c)).toBe(SW);
    },
    'else the proposal, marked as one': () => {
      expect(m.consentConfirmStartOf({ read: NEVER.read, proposal, startsWith: null })).toEqual({ model: 'opus', accountPools: { pools: ['pool-b'], untagged: false }, from: 'proposal' });
    },
    'else none: the accounts could not be read': () => {
      expect(m.consentConfirmStartOf({ read: NEVER.read, proposal: null, startsWith: null })).toBeNull();
    },
  };
}

export function startsWithTextCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'class, pools and untagged accounts, in one sentence': () => {
      expect(m.consentStartsWithText(SW)).toBe('It will start with: opus, pool-a, untagged accounts.');
      expect(m.consentStartsWithText({ ...SW, model: 'fable', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } })).toBe('It will start with: fable, pool-a, pool-b.');
    },
    'no pool says so': () => {
      expect(m.consentStartsWithText({ ...SW, accountPools: { pools: [], untagged: false } })).toBe('It will start with: opus, no pool.');
      expect(m.consentStartsWithText({ ...SW, accountPools: { pools: [], untagged: true } })).toBe('It will start with: opus, no pool, untagged accounts.');
    },
  };
}

export function pickersCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'drawn unless the row decides the start': () => {
      expect(m.consentPickersShown({ ...SW, from: 'row' })).toBe(false);
      expect(m.consentPickersShown({ ...SW, from: 'consent' })).toBe(true);
      expect(m.consentPickersShown({ ...SW, from: 'proposal' })).toBe(true);
    },
  };
}

export function lanesNotLiveCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'all three while the card is unread or still loading': () => {
      expect(m.consentLanesNotLive(UNREAD)).toEqual(LANES);
      expect(m.consentLanesNotLive(LOADING)).toEqual(LANES);
    },
    'the lanes not read live, in the consent order, whatever order the rows come in': () => {
      expect(m.consentLanesNotLive(read(quiz(), [row('anchor-slot', true), row('launch-profile', false)]))).toEqual(['continuity', 'launch-profile']);
      expect(m.consentLanesNotLive(read(quiz(), [row('continuity', true)]))).toEqual(['launch-profile', 'anchor-slot']);
      expect(m.consentLanesNotLive(read(quiz(), [row('roster-card', true)]))).toEqual(LANES);
    },
    'none when every lane is live; all when none is': () => {
      expect(m.consentLanesNotLive(read(quiz(), LANES.map((l) => row(l, true))))).toEqual([]);
      expect(m.consentLanesNotLive(read(quiz(), shadow()))).toEqual(LANES);
    },
  };
}

export function lanesToPostCases(m: ConsentWordsModule): Record<string, SuiteCase> {
  return {
    'ticked: the listed lanes, sorted by name': () => {
      expect(m.consentLanesToPost(['launch-profile', 'continuity', 'anchor-slot'], true)).toEqual(['anchor-slot', 'continuity', 'launch-profile']);
      expect(m.consentLanesToPost(['continuity'], true)).toEqual(['continuity']);
    },
    'ticked with none listed, or not ticked: none': () => {
      expect(m.consentLanesToPost([], true)).toEqual([]);
      expect(m.consentLanesToPost(['continuity', 'anchor-slot'], false)).toEqual([]);
    },
    'the list handed in is left as it was': () => {
      const listed = Object.freeze(['launch-profile', 'continuity'] as Lane[]);
      expect(m.consentLanesToPost(listed, true)).toEqual(['continuity', 'launch-profile']);
      expect(listed).toEqual(['launch-profile', 'continuity']);
    },
  };
}

// ── startLine.ts ─────────────────────────────────────────────────────────────────────────────────────────────────────

const NONE: DesignationState = { kind: 'none' };
const PENDING: DesignationState = { kind: 'pending', sessionId: 'lane-a-overlord' };
const BOUND: DesignationState = { kind: 'bound', sessionId: 'lane-a-overlord' };
const FAILED: DesignationState = { kind: 'failed-start', outcome: 'create-failed' };
const GATES = [
  'auth-off', 'insecure-origin', 'authority-rolled-back', 'journal-unreadable', 'capability-missing', 'launch-profile-unmet',
  'overlord-lanes-unarmed', 'baseline-missing', 'bad-request', 'overlord-single-account',
] as const;
const PLACE_OF: Record<(typeof GATES)[number], string> = {
  'auth-off': 'security', 'insecure-origin': 'security', 'authority-rolled-back': 'restore', 'journal-unreadable': 'restore',
  'capability-missing': 'updates', 'launch-profile-unmet': 'updates', 'overlord-lanes-unarmed': 'shadow-lanes',
  'baseline-missing': 'shadow-lanes', 'bad-request': 'session', 'overlord-single-account': 'accounts',
};
const cause = (c: string, over: Partial<Exclude<Start, { cause: 'unmeasured' }>> = {}): Start => ({ cause: c, gate: null, until: null, stop: null, ...over });

export function startLineCases(m: StartLineModule): Record<string, SuiteCase> {
  const line = (over: {
    consent?: Consent | undefined; refused?: Refused; designation?: DesignationState; start?: Start | null; laneArm?: LaneArmRead;
    signIn?: SignIn;
  } = {}): Line | null =>
    m.startLineOf({
      consent: 'consent' in over ? over.consent : ON, refused: over.refused ?? null, designation: over.designation ?? NONE,
      start: 'start' in over ? over.start : undefined,
      laneArm: over.laneArm ?? read(quiz()), signIn: over.signIn ?? ARMED, now: NOW,
    });
  return {
    'a bound Overlord draws no line for an unconfirmed consent, whatever the lane and the sign-in say': () => {
      for (const c of [NEVER, HELD]) {
        for (const start of [undefined, null, cause('live'), cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
          expect(line({ consent: c, designation: BOUND, start }), c.read.word).toBeNull();
        }
        expect(line({ consent: c, designation: BOUND, signIn: SIGN_IN_OFF })).toBeNull();
        expect(m.startLineHoldsNotes(c, null, BOUND, undefined, ARMED)).toBe(false);
      }
      expect(line({ consent: NEVER, designation: PENDING })).toMatchObject({ kind: 'confirm-once' });
      expect(line({ consent: HELD, designation: FAILED })).toMatchObject({ kind: 'confirm-again' });
    },
    'sign-in read off turns the confirm into a wait on sign-in; armed, locked out or unread it stays the confirm': () => {
      for (const c of [NEVER, HELD]) {
        for (const start of [undefined, cause('live'), cause('failed', { stop: 'third' })]) {
          expect(line({ consent: c, start, signIn: SIGN_IN_OFF })).toMatchObject({ kind: 'waiting', gate: 'auth-off', place: 'security', baselineWait: null, lanes: null });
        }
      }
      for (const signIn of [ARMED, { kind: 'read', mode: 'locked-out' } as SignIn, SIGN_IN_UNREAD]) {
        expect(line({ consent: NEVER, signIn })).toMatchObject({ kind: 'confirm-once' });
        expect(line({ consent: HELD, signIn })).toMatchObject({ kind: 'confirm-again' });
      }
      expect(line({ consent: ON, start: cause('live'), signIn: SIGN_IN_OFF })).toBeNull();
      expect(line({ consent: ON, start: cause('failed', { stop: 'third' }), signIn: SIGN_IN_OFF })).toMatchObject({ kind: 'failed' });
    },
    'a read word this build does not know draws no line': () => {
      expect(line({ consent: { read: { word: 'paused' } as never, proposal: null, startsWith: null }, start: cause('failed', { stop: 'third' }) })).toBeNull();
    },
    'a card still loading says nothing yet: a loading baseline wait, no lanes list': () => {
      expect(line({ start: cause('waiting', { gate: 'baseline-missing' }), laneArm: LOADING })).toMatchObject({ baselineWait: { kind: 'loading' } });
      expect(line({ start: cause('waiting', { gate: 'overlord-lanes-unarmed' }), laneArm: LOADING })).toMatchObject({ lanes: null });
    },
    'no line for an older server, the consent off, an absent start, and the live cause': () => {
      expect(line({ consent: undefined, start: cause('waiting', { gate: 'auth-off' }) })).toBeNull();
      expect(line({ consent: OFF, start: cause('failed', { stop: 'third' }) })).toBeNull();
      expect(line({ start: undefined })).toBeNull();
      expect(line({ start: null })).toBeNull();
      expect(line({ start: cause('live') })).toBeNull();
    },
    'confirm once, whatever the lane says; confirm again after a rollback': () => {
      for (const start of [undefined, cause('live'), cause('failed', { stop: 'third' }), cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
        expect(line({ consent: NEVER, start })).toMatchObject({ kind: 'confirm-once' });
        expect(line({ consent: HELD, start })).toMatchObject({ kind: 'confirm-again' });
      }
    },
    'under a consent read of on the lane\'s unconfirmed and consent-off are stale: starting, or no line over a bound Overlord (D-9440)': () => {
      for (const c of ['unconfirmed', 'consent-off']) {
        for (const d of [NONE, PENDING, FAILED]) expect(line({ designation: d, start: cause(c) }), c).toEqual({ kind: 'starting' });
        expect(line({ designation: BOUND, start: cause(c) }), c).toBeNull();
      }
    },
    'the designation read refused auth-off: the readiness read\'s own wait on sign-in, and nothing else (D-9441)': () => {
      for (const start of [cause('waiting', { gate: 'auth-off' }), cause('unconfirmed')]) {
        expect(line({ consent: undefined, refused: 'auth-off', start })).toMatchObject({ kind: 'waiting', gate: 'auth-off', place: 'security' });
      }
      for (const start of [undefined, null, cause('live'), cause('consent-off'), cause('failed', { stop: 'third' }), cause('waiting', { gate: 'baseline-missing' })]) {
        expect(line({ consent: undefined, refused: 'auth-off', start })).toBeNull();
      }
      expect(line({ consent: undefined, refused: null, start: cause('waiting', { gate: 'auth-off' }) })).toBeNull();
      expect(line({ consent: undefined, refused: null, start: cause('unconfirmed') })).toBeNull();
    },
    'starting while an attempt is pending, and for pending and probe-due': () => {
      expect(line({ designation: PENDING, start: cause('live') })).toMatchObject({ kind: 'starting' });
      expect(line({ start: cause('pending') })).toMatchObject({ kind: 'starting' });
      expect(line({ start: cause('probe-due') })).toMatchObject({ kind: 'starting' });
    },
    'a wait names its gate and the one place that fixes it, for all ten gates': () => {
      for (const g of GATES) expect(line({ start: cause('waiting', { gate: g }) }), g).toMatchObject({ kind: 'waiting', gate: g, place: PLACE_OF[g] });
      expect(m.startLineHeadOf(line({ start: cause('waiting', { gate: 'auth-off' }) })!, null)).toBe('Waiting on sign-in');
      expect(line({ start: cause('waiting') })).toMatchObject({ kind: 'unread' });
    },
    'the restore banner is on the page, so its gates carry no link; the others do': () => {
      for (const g of GATES) {
        const l = line({ start: cause('waiting', { gate: g }) })!;
        if (g === 'authority-rolled-back' || g === 'journal-unreadable') expect(l.link, g).toBeNull();
        else expect(typeof l.link, g).toBe('string');
        expect(typeof l.sentence, g).toBe('string');
      }
    },
    'backing-off carries the outcome and the next try': () => {
      const l = line({ designation: FAILED, start: cause('backing-off', { until: at(10, 5) }) });
      expect(l).toMatchObject({ kind: 'backing-off', outcome: 'create-failed', until: at(10, 5) });
      expect(m.startLineHeadOf(l!, 'The attempt failed')).toBe('Could not start: The attempt failed. Next try at 10:05 UTC.');
      expect(line({ start: cause('backing-off') })).toMatchObject({ outcome: null, until: null });
    },
    'recovering carries the count, or none when it is not served': () => {
      expect(line({ designation: BOUND, start: cause('recovering', { recoveries: 3 }) })).toMatchObject({ kind: 'recovering', recoveries: 3 });
      expect(line({ start: cause('recovering', { recoveries: 0 }) })).toMatchObject({ recoveries: 0 });
      expect(line({ start: cause('recovering') })).toMatchObject({ kind: 'recovering', recoveries: null });
      expect(m.startLineHeadOf(line({ start: cause('recovering', { recoveries: 3 }) })!, null)).toBe('Bringing the Overlord back: 3 restarts or rebinds in the last 24 hours.');
      expect(m.startLineHeadOf(line({ start: cause('recovering', { recoveries: 1 }) })!, null)).toBe('Bringing the Overlord back: 1 restart or rebind in the last 24 hours.');
      expect(m.startLineHeadOf(line({ start: cause('recovering') })!, null)).toBe('Bringing the Overlord back');
    },
    'a failed lane names its stop and offers Try again; a queued one is not offered again': () => {
      for (const stop of ['third', 'ceiling', 'recoveries']) {
        expect(line({ designation: FAILED, start: cause('failed', { stop }) })).toMatchObject({ kind: 'failed', stop, outcome: 'create-failed', tryAgain: true, tryAgainQueued: false });
      }
      expect(line({ consent: ON_QUEUED, start: cause('failed', { stop: 'third' }) })).toMatchObject({ tryAgain: false, tryAgainQueued: true });
      const heads = ['third', 'ceiling', 'recoveries'].map((stop) => m.startLineHeadOf(line({ start: cause('failed', { stop }) })!, 'Out of tries'));
      expect(new Set(heads).size).toBe(3);
      expect(m.startLineHeadOf(line({ start: cause('failed') })!, null)).toBe('Could not start.');
    },
    'Try again is on a failed stop and on no other line': () => {
      for (const c of ['unconfirmed', 'waiting', 'probe-due', 'recovering', 'backing-off', 'failed', 'live', 'consent-off', 'pending']) {
        const l = line({ start: cause(c, { gate: c === 'waiting' ? 'auth-off' : null, stop: c === 'failed' ? 'third' : null }) });
        expect(l !== null && l.tryAgain === true, c).toBe(c === 'failed');
      }
    },
    'the unread line for an unmeasured cause and for a consent that could not be read': () => {
      expect(line({ start: { cause: 'unmeasured', detail: 'row' } })).toMatchObject({ kind: 'unread' });
      expect(line({ consent: UNMEASURED, start: cause('live') })).toMatchObject({ kind: 'unread' });
    },
    'a failed first start shows with no lane cause served': () => {
      expect(line({ designation: FAILED, start: undefined })).toMatchObject({ kind: 'could-not-start', outcome: 'create-failed' });
      expect(m.startLineHeadOf(line({ designation: FAILED })!, 'The attempt failed')).toBe('Could not start: The attempt failed.');
      expect(line({ consent: OFF, designation: FAILED })).toBeNull();
      expect(line({ designation: BOUND, start: undefined })).toBeNull();
    },
    'baseline-missing carries the baseline wait: a slot, the lane to narrow, the next week, unread, or none once recorded': () => {
      const wait = cause('waiting', { gate: 'baseline-missing' });
      expect(line({ start: wait })).toMatchObject({ baselineWait: { kind: 'slot' } });
      expect(line({ start: wait, laneArm: read(quiz(), [row('continuity', true)]) })).toMatchObject({ baselineWait: { kind: 'narrow', lane: 'continuity' } });
      const done = quiz({ unattended: { state: 'reported', ...tick({ act: 'done' }) } });
      expect(line({ start: wait, laneArm: read(done) })).toMatchObject({ baselineWait: { kind: 'next-week', week: '2026-W50' } });
      expect(line({ start: wait, laneArm: UNREAD })).toMatchObject({ baselineWait: { kind: 'unread' } });
      expect(line({ start: wait, laneArm: read(quiz({ baseline: { state: 'recorded', at: NOW } })) })).toMatchObject({ baselineWait: null });
      expect(line({ start: cause('waiting', { gate: 'auth-off' }) })).toMatchObject({ baselineWait: null });
    },
    'overlord-lanes-unarmed names the ticked lanes not live; unread is not measured; other gates name none': () => {
      const unarmed = cause('waiting', { gate: 'overlord-lanes-unarmed' });
      const two = consent({ word: 'on', values: { ...VALUES, lanes: ['continuity', 'launch-profile'] }, tryAgainPending: false });
      const rows = [row('continuity', true), row('launch-profile', false), row('anchor-slot', false)];
      expect(line({ consent: two, start: unarmed, laneArm: read(quiz(), rows) })).toMatchObject({ lanes: ['launch-profile'] });
      expect(line({ start: unarmed, laneArm: read(quiz(), rows) })).toMatchObject({ lanes: ['launch-profile', 'anchor-slot'] });
      expect(line({ start: unarmed, laneArm: read(quiz(), []) })).toMatchObject({ lanes: LANES });
      expect(line({ start: unarmed, laneArm: UNREAD })).toMatchObject({ lanes: null });
      expect(line({ start: cause('waiting', { gate: 'baseline-missing' }) })).toMatchObject({ lanes: null });
    },
    'the notes step aside only for a moving or failed line, whatever the card says (D-9442)': () => {
      const consents = [undefined, ON, OFF, NEVER, HELD, UNMEASURED];
      const starts: (Start | null | undefined)[] = [
        undefined, null, ...['unconfirmed', 'waiting', 'probe-due', 'recovering', 'backing-off', 'failed', 'live', 'consent-off', 'pending'].map((c) => cause(c, { gate: 'auth-off' })),
        { cause: 'unmeasured', detail: 'x' },
      ];
      const HOLDS = ['starting', 'recovering', 'backing-off', 'failed', 'could-not-start'];
      for (const c of consents) for (const d of [NONE, PENDING, BOUND, FAILED]) for (const s of starts) for (const laneArm of [UNREAD, LOADING, read(quiz())]) {
        for (const signIn of [ARMED, SIGN_IN_OFF, SIGN_IN_UNREAD]) for (const refused of [null, 'auth-off'] as const) {
          const kind = m.startLineOf({ consent: c, refused, designation: d, start: s, laneArm, signIn, now: NOW })?.kind;
          expect(m.startLineHoldsNotes(c, refused, d, s, signIn)).toBe(kind !== undefined && HOLDS.includes(kind));
        }
      }
      expect(m.startLineHoldsNotes(ON, null, NONE, cause('failed', { stop: 'third' }), ARMED)).toBe(true);
      expect(m.startLineHoldsNotes(ON, null, BOUND, cause('recovering'), ARMED)).toBe(true);
      expect(m.startLineHoldsNotes(ON, null, NONE, cause('live'), ARMED)).toBe(false);
      expect(m.startLineHoldsNotes(NEVER, null, NONE, cause('live'), SIGN_IN_OFF)).toBe(false);
      expect(m.startLineHoldsNotes(UNMEASURED, null, BOUND, cause('live'), ARMED)).toBe(false);
      expect(m.startLineHoldsNotes(ON, null, NONE, cause('waiting', { gate: 'auth-off' }), ARMED)).toBe(false);
    },
    'the lane cause comes from the readiness read, answered or stale': () => {
      const c = cause('failed', { stop: 'third' });
      expect(m.startOfReadiness({ state: 'answered', value: { start: c } })).toEqual(c);
      expect(m.startOfReadiness({ state: 'stale', value: { start: c } })).toEqual(c);
      expect(m.startOfReadiness({ state: 'answered', value: { start: null } })).toBeNull();
      expect(m.startOfReadiness({ state: 'answered', value: {} })).toBeUndefined();
      for (const state of ['loading', 'unmeasured', 'absent']) expect(m.startOfReadiness({ state })).toBeUndefined();
    },
    'the headlines': () => {
      expect(m.startLineHeadOf({ kind: 'confirm-once' }, null)).toBe('Confirm once to start the Overlord');
      expect(m.startLineHeadOf({ kind: 'confirm-again' }, null)).toBe('Confirm again to start the Overlord');
      expect(m.startLineHeadOf({ kind: 'starting' }, null)).toBe('Starting the Overlord');
      expect(m.startLineHeadOf({ kind: 'unread' }, null)).toBe('The start could not be read');
    },
  };
}

export function laneArmKeyCases(m: StartLineModule): Record<string, SuiteCase> {
  return {
    'an unconfirmed consent reads the card to confirm, whatever the lane says': () => {
      for (const start of [undefined, null, cause('live'), cause('waiting', { gate: 'auth-off' }), cause('waiting', { gate: 'baseline-missing' })]) {
        expect(m.laneArmKeyOf(NEVER, start)).toBe('confirm');
        expect(m.laneArmKeyOf(HELD, start)).toBe('confirm');
      }
    },
    'a wait on the baseline or the lanes reads it, keyed by the gate, with or without a consent': () => {
      for (const c of [ON, OFF, UNMEASURED, undefined]) {
        expect(m.laneArmKeyOf(c, cause('waiting', { gate: 'baseline-missing' }))).toBe('waiting:baseline-missing');
        expect(m.laneArmKeyOf(c, cause('waiting', { gate: 'overlord-lanes-unarmed' }))).toBe('waiting:overlord-lanes-unarmed');
      }
    },
    'no read for another gate, a wait with no gate, another cause, or no start': () => {
      expect(m.laneArmKeyOf(ON, cause('waiting', { gate: 'auth-off' }))).toBeNull();
      expect(m.laneArmKeyOf(ON, cause('waiting'))).toBeNull();
      expect(m.laneArmKeyOf(ON, cause('failed', { stop: 'third', gate: 'baseline-missing' }))).toBeNull();
      expect(m.laneArmKeyOf(ON, cause('live'))).toBeNull();
      expect(m.laneArmKeyOf(ON, { cause: 'unmeasured', detail: 'x' })).toBeNull();
      expect(m.laneArmKeyOf(ON, undefined)).toBeNull();
      expect(m.laneArmKeyOf(ON, null)).toBeNull();
      expect(m.laneArmKeyOf(undefined, undefined)).toBeNull();
    },
  };
}

// ── placeWords.ts: the two notes yield to the line (F8) ──────────────────────────────────────────────────────────────

export function yieldCases(m: PlaceWordsModule): Record<string, SuiteCase> {
  const dead = { state: 'answered', value: { word: 'dead', why: 'asleep', restartable: true }, at: NOW };
  return {
    'the start note yields while the line is drawn and says its own words otherwise': () => {
      expect(m.startNoteOf(NONE, true)).toBeNull();
      expect(m.startNoteOf(FAILED, true)).toBeNull();
      expect(m.startNoteOf(NONE, false)).toEqual({ kind: 'none' });
      expect(m.startNoteOf(FAILED, false)).toMatchObject({ kind: 'failed' });
      expect(m.startNoteOf(BOUND, false)).toBeNull();
    },
    'the stopped note yields while the line is drawn and says its own words otherwise': () => {
      expect(m.stoppedNoteOf(BOUND, dead, null, NOW, true)).toBeNull();
      expect(m.stoppedNoteOf(BOUND, dead, null, NOW, false)).toEqual({ kind: 'restart' });
      expect(m.stoppedNoteOf(NONE, dead, null, NOW, false)).toBeNull();
    },
  };
}

const CONSENT_WORDS = path.join(ROOT, 'pwa/src/overlord/consentWords.ts');
const START_LINE = path.join(ROOT, 'pwa/src/overlord/startLine.ts');
const PLACE_WORDS = path.join(ROOT, 'pwa/src/overlord/placeWords.ts');

const NEXT_SLOT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'Q1', old: 'if (slot > now) return slot;', new: 'if (slot >= now) return slot;' },
    { id: 'Q2', old: 'return midnight + DAY_MS + (QUIZ_SLOT_HOURS_UTC[0] ?? 0)', new: 'return midnight + (QUIZ_SLOT_HOURS_UTC[0] ?? 0)' },
    { id: 'Q3', old: 'const slot = midnight + hour * HOUR_MS + QUIZ_SLOT_MINUTE * 60_000;', new: 'const slot = midnight + hour * HOUR_MS;' },
    { id: 'Q4', old: 'return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;', new: 'return `${two(d.getUTCHours())}:${two(d.getUTCMinutes() + 1)} UTC`;' },
    { id: 'Q5', old: 'return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;', new: 'return `${d.getUTCHours()}:${two(d.getUTCMinutes())} UTC`;' },
  ],
  suite: nextQuizSlotCases,
};
const NEXT_WEEK_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'W1', old: 'd.getUTCDate() + 7))', new: 'd.getUTCDate()))' },
    { id: 'W2', old: 'd.getUTCDate() + 7))', new: 'd.getUTCDate() + 6))' },
    // W3 to W7 mutated the console's own copy of the ISO week, which is gone: `isoWeekOf` is `shared/iso-week.ts#utcIsoWeek`'s
    // key (D-9444), whose set is `quizSets.ts`'s QUIZ_WEEK_SET (the year mutant W7 moved there as W6).
    { id: 'W8', old: 'return utcIsoWeek(at).key;', new: 'return utcIsoWeek(at - 86_400_000).key;' },
  ],
  suite: nextIsoWeekCases,
};
const BASELINE_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'B1', old: "if (laneArm.kind === 'unread') return { kind: 'unread' };", new: '' },
    { id: 'B2', old: "if (q === undefined) return { kind: 'unread' };", new: '' },
    { id: 'B3', old: "if (q.baseline.state === 'recorded') return null;", new: '' },
    { id: 'B4', old: "if (q.baseline.state === 'unreadable') return { kind: 'unread' };", new: '' },
    { id: 'B5', old: "if (live !== undefined) return { kind: 'narrow', lane: live };", new: '' },
    { id: 'B6', old: 'r.lane === lane && r.live', new: 'r.lane === lane' },
    { id: 'B7', old: 'q.pending.runs.length > 0', new: 'q.pending.runs.length > 1' },
    { id: 'B8', old: 'b.recordedAt < a.recordedAt ||', new: 'b.recordedAt > a.recordedAt ||' },
    { id: 'B9', old: 'b.recordedAt === a.recordedAt && b.id < a.id', new: 'b.recordedAt === a.recordedAt && b.id > a.id' },
    { id: 'B10', old: "if (STOP_OUTCOMES[tick.outcome] === true) return", new: 'if (false) return' },
    { id: 'B11', old: 'word: tick.word ?? tick.outcome', new: 'word: tick.outcome' },
    { id: 'B12', old: "tick.act === 'done' && ", new: '' },
    { id: 'B14', old: 'tick.week === isoWeekOf(now)', new: 'true' },
    { id: 'B15', old: "{ kind: 'next-week', week: nextIsoWeek(now) }", new: "{ kind: 'next-week', week: isoWeekOf(now) }" },
    { id: 'B16', old: "return { kind: 'slot', at: nextQuizSlot(now) };", new: "return { kind: 'slot', at: now };" },
    { id: 'B17', old: 'next slot at ${utcClockOf(w.at)}', new: 'next slot at ${w.at}' },
    { id: 'B18', old: '(#${w.runId})', new: '(#${w.runId + 1})' },
    { id: 'B19', old: 'set ${w.lane} back to shadow', new: 'set the lane back to shadow' },
    { id: 'B20', old: "if (laneArm.kind === 'loading') return { kind: 'loading' };", new: '' },
    { id: 'B21', old: "if (!q.pending.ok) return { kind: 'unread' };", new: '' },
    { id: 'B22', old: "if (!q.pending.ok) return { kind: 'unread' };", new: "if (q.pending.ok) return { kind: 'unread' };" },
    { id: 'B23', old: "if (tick !== undefined && tick.state === 'unreadable') return { kind: 'unread' };", new: '' },
    { id: 'B24', old: "case 'loading': return '';", new: "case 'loading': return 'Reading';" },
    { id: 'B25', old: "if (laneArm.kind === 'loading') return { kind: 'loading' };", new: "if (laneArm.kind === 'loading') return { kind: 'unread' };" },
  ],
  suite: baselineWaitCases,
};
const PROMPT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'P1', old: 'return overlordShown(caps) && isUnconfirmed(consent) &&', new: 'return isUnconfirmed(consent) &&' },
    { id: 'P2', old: 'return overlordShown(caps) && isUnconfirmed(consent) &&', new: 'return overlordShown(caps) &&' },
    { id: 'P3', old: 'return overlordShown(caps) && isUnconfirmed(consent) &&', new: 'return overlordShown(caps) || isUnconfirmed(consent) &&' },
    { id: 'P4', old: "consent?.read.word === 'unconfirmed'", new: "consent?.read.word !== 'on'" },
    { id: 'P5', old: "signIn.kind === 'unread' || armedMode(signIn.mode)", new: 'armedMode(signIn.mode)' },
    { id: 'P6', old: "signIn.kind === 'unread' || armedMode(signIn.mode)", new: "signIn.kind === 'unread'" },
    { id: 'P7', old: "signIn.kind === 'unread' || armedMode(signIn.mode)", new: "signIn.kind === 'unread' || !armedMode(signIn.mode)" },
    { id: 'P8', old: "signIn.kind === 'unread' || armedMode(signIn.mode)", new: 'true' },
    { id: 'P9', old: "signIn.kind === 'unread' ||", new: "signIn.kind !== 'unread' ||" },
  ],
  suite: promptCases,
};
const PASSKEY_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'K1', old: 'if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;', new: 'if (!isUnconfirmed(consent)) return false;' },
    { id: 'K2', old: 'if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;', new: 'if (!overlordShown(caps)) return false;' },
    { id: 'K3', old: 'if (!armedMode(signIn.mode)) return false;', new: '' },
    { id: 'K4', old: 'if (!armedMode(signIn.mode)) return false;', new: 'if (armedMode(signIn.mode)) return false;' },
    // K8 to K12 mutated the console's own armed-mode table, which is gone: `armedMode` is `shared/auth-modes.ts`'s (D-9443).
    { id: 'K5', old: "passkeys.kind === 'read' && passkeys.list.credentials.length > 0", new: "passkeys.kind === 'read'" },
    { id: 'K6', old: '(signIn.passkeysEnrolled ?? 0) > 0', new: '(signIn.passkeysEnrolled ?? 0) >= 0' },
    { id: 'K7', old: 'return listed || (signIn', new: 'return listed && (signIn' },
  ],
  suite: passkeyCases,
};
const ROW_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'R1', old: 'if (consent === undefined) return null;\n  const r', new: 'const r' },
    { id: 'R2', old: "values: r.why === 'held' ? r.values : null, switchOffered: true", new: "values: r.why === 'held' ? r.values : null, switchOffered: false" },
    { id: 'R3', old: "values: r.why === 'held' ? r.values : null", new: 'values: null' },
    { id: 'R4', old: "case 'unmeasured': return { word: 'unmeasured', values: null, switchOffered: false };", new: "case 'unmeasured': return { word: 'unmeasured', values: null, switchOffered: true };" },
    { id: 'R7', old: 'default: return null;', new: "default: return { word: 'unmeasured', values: null, switchOffered: false };" },
    { id: 'R8', old: 'default: return null;', new: '' },
    { id: 'R5', old: "case 'off': return { word: 'off', values: r.values, switchOffered: true };", new: "case 'off': return { word: 'on', values: r.values, switchOffered: true };" },
    { id: 'R6', old: "case 'on': return { word: 'on', values: r.values, switchOffered: true };", new: "case 'on': return { word: 'on', values: null, switchOffered: true };" },
  ],
  suite: rowCases,
};

const SWITCH_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'S1', old: 'if (!row.switchOffered) return null;', new: '' },
    { id: 'S2', old: 'if (!row.switchOffered) return null;', new: 'if (row.switchOffered) return null;' },
    { id: 'S3', old: "row.word === 'on' ? 'turn-off' : 'turn-on'", new: "row.word === 'on' ? 'turn-on' : 'turn-off'" },
    { id: 'S4', old: "row.word === 'on' ? 'turn-off'", new: "row.word !== 'off' ? 'turn-off'" },
    { id: 'S5', old: "row.word === 'on' ? 'turn-off'", new: "row.word === 'unconfirmed' ? 'turn-off'" },
  ],
  suite: switchCases,
};
/** The mutants of `poolSetText`, the one text of an account set that the row (`consentValuesText`) and the confirm
 *  (`consentStartsWithText`) both say: each set runs them through its own suite. */
function POOL_TEXT_MUTANTS(prefix: string): { id: string; old: string; new: string }[] {
  return [
    { id: `${prefix}P1`, old: "p.pools.length === 0 ? 'no pool'", new: "p.pools.length !== 0 ? 'no pool'" },
    { id: `${prefix}P2`, old: "p.pools.length === 0 ? 'no pool'", new: "p.pools.length === 0 ? 'none'" },
    { id: `${prefix}P3`, old: "p.pools.join(', ')", new: "p.pools.join(',')" },
    { id: `${prefix}P4`, old: "${p.untagged ? ', untagged accounts' : ''}", new: "${!p.untagged ? ', untagged accounts' : ''}" },
    { id: `${prefix}P5`, old: "${p.untagged ? ', untagged accounts' : ''}", new: "${p.untagged ? ', untagged' : ''}" },
  ];
}
const VALUES_TEXT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    ...POOL_TEXT_MUTANTS('V'),
    { id: 'V4', old: "v.lanes.length === 0 ? 'no lanes set live'", new: "v.lanes.length !== 0 ? 'no lanes set live'" },
    { id: 'V5', old: "`lanes set live: ${v.lanes.join(', ')}`", new: "`lanes set live: ${v.lanes.join(' ')}`" },
    { id: 'V6', old: "`lanes set live: ${v.lanes.join(', ')}`", new: '`lanes: ${v.lanes.join(\', \')}`' },
    { id: 'V7', old: '${poolSetText(v.accountPools)}; ${lanes}', new: '${poolSetText({ ...v.accountPools, untagged: false })}; ${lanes}' },
    { id: 'V8', old: '${poolSetText(v.accountPools)}; ${lanes}', new: '${poolSetText(v.accountPools)}, ${lanes}' },
    { id: 'V9', old: '`${v.model}; ${poolSetText(v.accountPools)}', new: '`${poolSetText(v.accountPools)}' },
    { id: 'V10', old: '`${v.model}; ${poolSetText(v.accountPools)}', new: '`${v.model}, ${poolSetText(v.accountPools)}' },
  ],
  suite: valuesTextCases,
};
const START_NOW_TEXT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'T1', old: 'c === undefined || c.recorded', new: 'c === undefined' },
    { id: 'T2', old: 'c === undefined || c.recorded', new: 'c.recorded' },
    { id: 'T3', old: 'c === undefined || c.recorded', new: 'c === undefined || !c.recorded' },
    { id: 'T4', old: '(${c.word}: ${c.detail})', new: '(${c.detail}: ${c.word})' },
    { id: 'T5', old: ' Turn it on in the row above.', new: '' },
    { id: 'T6', old: 'but the consent was not recorded', new: 'and the consent was recorded' },
  ],
  suite: startNowTextCases,
};
const REFUSAL_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'F1', old: 'Object.hasOwn(sentences, word)', new: 'word in sentences' },
    { id: 'F2', old: 'Object.hasOwn(sentences, word)', new: 'false' },
    { id: 'F3', old: 'sentences[word]!, link: true', new: 'sentences[word]!, link: false' },
    { id: 'F4', old: 'word === null ? CONSENT_START_NOW_WORDS.refused :', new: 'word !== null ? CONSENT_START_NOW_WORDS.refused :' },
    { id: 'F5', old: '`${CONSENT_START_NOW_WORDS.refused}: ${word}`, link: false', new: '`${CONSENT_START_NOW_WORDS.refused}: ${word}`, link: true' },
    { id: 'F6', old: '`${CONSENT_START_NOW_WORDS.refused}: ${word}`', new: '`${CONSENT_START_NOW_WORDS.refused} ${word}`' },
    { id: 'F7', old: "record: { 'auth-off': CONSENT_START_NOW_WORDS.signInOff }", new: "record: { 'auth-off': CONSENT_START_NOW_WORDS.refused }" },
    { id: 'F10', old: "'try-again': { 'auth-off': CONSENT_START_NOW_WORDS.signInOffTryAgain }", new: "'try-again': { 'auth-off': CONSENT_START_NOW_WORDS.signInOff }" },
    { id: 'F11', old: "signInOffTryAgain: \"Console sign-in is off, and the start's Try again needs it.\",", new: 'signInOffTryAgain: "Console sign-in is off.",' },
    { id: 'F12', old: 'const sentences = CONSENT_REFUSAL_SENTENCE[act];', new: 'const sentences = CONSENT_REFUSAL_SENTENCE.record;' },
    { id: 'F13', old: 'const sentences = CONSENT_REFUSAL_SENTENCE[act];', new: "const sentences = CONSENT_REFUSAL_SENTENCE['try-again'];" },
    { id: 'F8', old: "signInOff: 'Console sign-in is off, so the consent cannot be recorded.',", new: "signInOff: 'Console sign-in is off.'," },
    { id: 'F9', old: "refused: 'Refused',", new: "refused: 'Declined'," },
  ],
  suite: refusalCases,
};
const LABEL_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'N1', old: 'consent === undefined ? fallback :', new: 'consent !== undefined ? fallback :' },
    { id: 'N2', old: ': CONSENT_START_NOW_WORDS.label;', new: ': fallback;' },
    { id: 'N3', old: "label: 'Start now',", new: "label: 'Start'," },
    { id: 'N4', old: 'consent === undefined ? fallback :', new: 'false ? fallback :' },
  ],
  suite: labelCases,
};
const CONFIRM_START_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'C1', old: 'if (consent.startsWith !== null) return consent.startsWith;', new: 'if (consent.startsWith === null) return consent.startsWith;' },
    { id: 'C2', old: 'if (consent.startsWith !== null) return consent.startsWith;', new: '' },
    { id: 'C3', old: 'consent.proposal === null ? null :', new: 'consent.proposal !== null ? null :' },
    { id: 'C4', old: "model: consent.proposal.model, accountPools: consent.proposal.accountPools, from: 'proposal'", new: "model: consent.proposal.model, accountPools: consent.proposal.accountPools, from: 'consent'" },
    { id: 'C5', old: "model: consent.proposal.model, accountPools", new: "model: 'fable', accountPools" },
    { id: 'C6', old: 'accountPools: consent.proposal.accountPools, from', new: 'accountPools: { pools: [], untagged: false }, from' },
    { id: 'C7', old: 'return consent.startsWith;', new: 'return { ...consent.startsWith };' },
  ],
  suite: confirmStartCases,
};
const STARTS_WITH_TEXT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    ...POOL_TEXT_MUTANTS('X'),
    { id: 'X5', old: '${poolSetText(s.accountPools)}.`', new: '${poolSetText(s.accountPools)}`' },
    { id: 'X6', old: '${CONSENT_CONFIRM_WORDS.startsWith}: ${s.model}', new: '${CONSENT_CONFIRM_WORDS.startsWith} ${s.model}' },
    { id: 'X7', old: ': ${s.model}, ${poolSetText(s.accountPools)}', new: ': ${poolSetText(s.accountPools)}' },
    { id: 'X9', old: ': ${s.model}, ${poolSetText(s.accountPools)}', new: ': ${s.model}; ${poolSetText(s.accountPools)}' },
    { id: 'X8', old: "startsWith: 'It will start with',", new: "startsWith: 'It starts with'," },
  ],
  suite: startsWithTextCases,
};
const PICKERS_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'K1', old: "return startsWith.from !== 'row';", new: "return startsWith.from === 'row';" },
    { id: 'K2', old: "return startsWith.from !== 'row';", new: "return startsWith.from !== 'consent';" },
    { id: 'K3', old: "return startsWith.from !== 'row';", new: "return startsWith.from !== 'proposal';" },
    { id: 'K4', old: "return startsWith.from !== 'row';", new: 'return true;' },
  ],
  suite: pickersCases,
};
const LANES_NOT_LIVE_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'N1', old: "if (laneArm.kind !== 'read') return CONSENT_LANES;", new: '' },
    { id: 'N2', old: "if (laneArm.kind !== 'read') return CONSENT_LANES;", new: "if (laneArm.kind !== 'read') return [];" },
    { id: 'N3', old: "if (laneArm.kind !== 'read') return CONSENT_LANES;", new: "if (laneArm.kind === 'read') return CONSENT_LANES;" },
    { id: 'N7', old: "if (laneArm.kind !== 'read') return CONSENT_LANES;", new: "if (laneArm.kind === 'unread') return CONSENT_LANES;" },
    { id: 'N4', old: '(lane) => !laneLiveIn(laneArm.view, lane)', new: '(lane) => laneLiveIn(laneArm.view, lane)' },
    { id: 'N5', old: 'CONSENT_LANES.filter((lane) => !laneLiveIn', new: '[...CONSENT_LANES].reverse().filter((lane) => !laneLiveIn' },
    { id: 'N6', old: '(lane) => !laneLiveIn(laneArm.view, lane)', new: '() => true' },
  ],
  suite: lanesNotLiveCases,
};
const LANES_TO_POST_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'O1', old: 'ticked ? [...listed].sort() : []', new: 'ticked ? [...listed] : []' },
    { id: 'O2', old: 'ticked ? [...listed].sort() : []', new: 'ticked ? listed.sort() : []' },
    { id: 'O3', old: 'ticked ? [...listed].sort() : []', new: '!ticked ? [...listed].sort() : []' },
    { id: 'O4', old: 'ticked ? [...listed].sort() : []', new: 'ticked ? [...listed].sort() : listed' },
    { id: 'O5', old: 'ticked ? [...listed].sort() : []', new: '[...listed].sort()' },
    { id: 'O6', old: 'ticked ? [...listed].sort() : []', new: 'ticked ? [...listed].sort().reverse() : []' },
    { id: 'O7', old: 'ticked ? [...listed].sort() : []', new: 'ticked ? CONSENT_LANES : []' },
  ],
  suite: lanesToPostCases,
};
const LANE_ARM_KEY_SET: MutantSet<StartLineModule> = {
  modulePath: START_LINE,
  mutants: [
    { id: 'A1', old: "if (consent?.read.word === 'unconfirmed') return 'confirm';", new: '' },
    { id: 'A2', old: "if (consent?.read.word === 'unconfirmed') return 'confirm';", new: "if (consent?.read.word !== 'unconfirmed') return 'confirm';" },
    { id: 'A3', old: "return 'confirm';", new: "return 'confirmed';" },
    { id: 'A4', old: "consent?.read.word === 'unconfirmed') return 'confirm'", new: "consent?.read.word === 'unconfirmed' && start === undefined) return 'confirm'" },
    { id: 'A5', old: 'start === undefined || start === null || start.cause', new: 'start === null || start.cause' },
    { id: 'A6', old: 'start === undefined || start === null || start.cause', new: 'start === undefined || start.cause' },
    { id: 'A7', old: "start.cause !== 'waiting') return null;", new: "start.cause === 'waiting') return null;" },
    { id: 'A8', old: "start === null || start.cause !== 'waiting') return null;", new: 'start === null) return null;' },
    { id: 'A9', old: "start.gate === 'baseline-missing' || start.gate === 'overlord-lanes-unarmed'", new: "start.gate === 'overlord-lanes-unarmed'" },
    { id: 'A10', old: "start.gate === 'baseline-missing' || start.gate === 'overlord-lanes-unarmed'", new: "start.gate === 'baseline-missing'" },
    { id: 'A11', old: "start.gate === 'baseline-missing' || start.gate === 'overlord-lanes-unarmed'", new: "start.gate === 'baseline-missing' && start.gate === 'overlord-lanes-unarmed'" },
    { id: 'A12', old: '`waiting:${start.gate}`', new: "'waiting'" },
    { id: 'A13', old: '`waiting:${start.gate}` : null', new: '`waiting:${start.gate}` : start.gate' },
    { id: 'A14', old: '`waiting:${start.gate}`', new: '`waiting ${start.gate}`' },
  ],
  suite: laneArmKeyCases,
};

const placeMutants = GATES.map((g, i) => {
  const names: Record<(typeof GATES)[number], [string, string, string]> = {
    'auth-off': ["name: 'sign-in', place: 'security'", "name: 'sign-in', place: 'session'", ''],
    'insecure-origin': ["name: 'a secure address', place: 'security'", "name: 'a secure address', place: 'session'", ''],
    'authority-rolled-back': ["name: 'the restore', place: 'restore'", "name: 'the restore', place: 'session'", ''],
    'journal-unreadable': ["name: 'the journal', place: 'restore'", "name: 'the journal', place: 'session'", ''],
    'capability-missing': ["name: 'a build', place: 'updates'", "name: 'a build', place: 'session'", ''],
    'launch-profile-unmet': ["name: 'the launch profile', place: 'updates'", "name: 'the launch profile', place: 'session'", ''],
    'overlord-lanes-unarmed': ["name: 'the lanes', place: 'shadow-lanes'", "name: 'the lanes', place: 'session'", ''],
    'baseline-missing': ["name: 'the baseline', place: 'shadow-lanes'", "name: 'the baseline', place: 'session'", ''],
    'overlord-single-account': ["name: 'a second account', place: 'accounts'", "name: 'a second account', place: 'session'", ''],
    'bad-request': ["name: 'its settings', place: 'session'", "name: 'its settings', place: 'accounts'", ''],
  };
  const [old, neu] = names[g];
  return { id: `G${i + 1}`, old, new: neu };
});

const START_LINE_SET: MutantSet<StartLineModule> = {
  modulePath: START_LINE,
  mutants: [
    // L1 to L1d: no consent served, the designation read refused auth-off (D-9441).
    { id: 'L1', old: "if (refused !== 'auth-off' || start === undefined || start === null) return null;", new: 'if (start === undefined || start === null) return null;' },
    { id: 'L1b', old: "(start.cause === 'waiting' && start.gate === 'auth-off') || start.cause === 'unconfirmed'", new: "start.cause === 'waiting' && start.gate === 'auth-off'" },
    { id: 'L1c', old: "(start.cause === 'waiting' && start.gate === 'auth-off') || start.cause === 'unconfirmed'", new: "start.cause === 'waiting' || start.cause === 'unconfirmed'" },
    { id: 'L1d', old: "return waitsOnSignIn ? { kind: 'waiting', gate: 'auth-off' } : null;", new: "return waitsOnSignIn ? { kind: 'waiting', gate: 'auth-off' } : { kind: 'unread' };" },
    // L2 (the `off` line dropped) is L28 now: the one guard `read.word !== 'on'` answers `off` and an unknown word alike.
    { id: 'L3', old: "if (read.word === 'unmeasured') return { kind: 'unread' };", new: '' },
    { id: 'L4', old: "read.why === 'held' ? 'confirm-again' : 'confirm-once'", new: "read.why === 'held' ? 'confirm-once' : 'confirm-again'" },
    { id: 'L5', old: "if (d.kind === 'pending') return { kind: 'starting' };", new: '' },
    { id: 'L6', old: "return d.kind === 'failed-start' ? { kind: 'could-not-start', outcome: d.outcome } : null;", new: 'return null;' },
    { id: 'L7a', old: "'consent-off': 'starting',", new: "'consent-off': null," },
    { id: 'L7b', old: "unconfirmed: 'starting',", new: 'unconfirmed: null,' },
    // L31, L32: the lane's stale cause over a bound Overlord draws no line (D-9440).
    { id: 'L31', old: "if ((start.cause === 'unconfirmed' || start.cause === 'consent-off') && d.kind === 'bound') return null;", new: '' },
    { id: 'L32', old: "start.cause === 'unconfirmed' || start.cause === 'consent-off') && d.kind", new: "start.cause === 'unconfirmed') && d.kind" },
    { id: 'L7c', old: "waiting: 'waiting',", new: 'waiting: null,' },
    { id: 'L7d', old: "'probe-due': 'starting',", new: "'probe-due': null," },
    { id: 'L7e', old: "recovering: 'recovering',", new: 'recovering: null,' },
    { id: 'L7f', old: "'backing-off': 'backing-off',", new: "'backing-off': null," },
    { id: 'L7g', old: "failed: 'failed',", new: 'failed: null,' },
    { id: 'L7h', old: "unmeasured: 'unread',", new: 'unmeasured: null,' },
    { id: 'L7i', old: 'live: null,', new: "live: 'starting'," },
    { id: 'L7j', old: "pending: 'starting',", new: 'pending: null,' },
    { id: 'L8', old: 'if (kind === null) return null;', new: '' },
    { id: 'L10', old: "start.gate === null ? { kind: 'unread' } : { kind, gate: start.gate }", new: '{ kind, gate: start.gate as never }' },
    { id: 'L11a', old: 'return { kind, outcome: outcomeOf(d), until: start.until };', new: 'return { kind, outcome: null, until: start.until };' },
    { id: 'L11b', old: 'return { kind, outcome: outcomeOf(d), until: start.until };', new: 'return { kind, outcome: outcomeOf(d), until: null };' },
    { id: 'L12', old: 'recoveries: start.recoveries ?? null', new: 'recoveries: start.recoveries ?? 0' },
    { id: 'L13a', old: 'tryAgain: !read.tryAgainPending,', new: 'tryAgain: true,' },
    { id: 'L13b', old: 'tryAgainQueued: read.tryAgainPending }', new: 'tryAgainQueued: false }' },
    { id: 'L13c', old: 'return { kind, stop: start.stop, outcome: outcomeOf(d),', new: 'return { kind, stop: null, outcome: outcomeOf(d),' },
    { id: 'L13d', old: 'return { kind, stop: start.stop, outcome: outcomeOf(d),', new: 'return { kind, stop: start.stop, outcome: null,' },
    { id: 'L14a', old: "baselineWait: core.gate === 'baseline-missing' ? baselineWaitOf(input.laneArm, input.now) : null,", new: 'baselineWait: baselineWaitOf(input.laneArm, input.now),' },
    { id: 'L14b', old: "baselineWait: core.gate === 'baseline-missing' ? baselineWaitOf(input.laneArm, input.now) : null,", new: 'baselineWait: null,' },
    { id: 'L14c', old: "lanes: core.gate === 'overlord-lanes-unarmed' ? lanesNotLiveOf(input.consent, input.laneArm) : null,", new: 'lanes: lanesNotLiveOf(input.consent, input.laneArm),' },
    { id: 'L14d', old: "lanes: core.gate === 'overlord-lanes-unarmed' ? lanesNotLiveOf(input.consent, input.laneArm) : null,", new: 'lanes: null,' },
    { id: 'L15a', old: "if (laneArm.kind !== 'read') return null;", new: '' },
    { id: 'L15f', old: "if (laneArm.kind !== 'read') return null;", new: "if (laneArm.kind === 'unread') return null;" },
    { id: 'L23', old: "if (d.kind === 'bound') return null;", new: '' },
    { id: 'L24', old: "if (signIn.kind === 'read' && !armedMode(signIn.mode)) return { kind: 'waiting', gate: 'auth-off' };", new: '' },
    { id: 'L25', old: "signIn.kind === 'read' && !armedMode(signIn.mode)", new: "signIn.kind === 'read' && armedMode(signIn.mode)" },
    { id: 'L26', old: "signIn.kind === 'read' && !armedMode(signIn.mode)", new: "signIn.kind !== 'read' || !armedMode(signIn.mode)" },
    { id: 'L27', old: "return { kind: 'waiting', gate: 'auth-off' };", new: "return { kind: 'waiting', gate: 'insecure-origin' };" },
    { id: 'L28', old: "if (read.word !== 'on') return null;", new: '' },
    { id: 'L29', old: "if (d.kind === 'bound') return null;", new: "if (d.kind !== 'bound') return null;" },
    { id: 'L15b', old: "read !== undefined && read.word === 'on' ? read.values.lanes : []", new: 'CONSENT_LANES' },
    { id: 'L15c', old: 'ticked.includes(lane) && !laneLiveIn', new: '!laneLiveIn' },
    { id: 'L15d', old: '&& !laneLiveIn(laneArm.view, lane)', new: '&& laneLiveIn(laneArm.view, lane)' },
    // L15e (the live test's own `&& r.live` dropped) moved with the test into `consentWords.ts#laneLiveIn`: B6 mutates it there.
    // L16, L16b, L16c: the notes step aside for a moving or failed line only (D-9442).
    { id: 'L16', old: 'return core !== null && HOLDS_NOTES[core.kind];', new: 'return core !== null;' },
    { id: 'L16b', old: 'unread: false, waiting: false,', new: 'unread: true, waiting: false,' },
    { id: 'L16c', old: 'unread: false, waiting: false,', new: 'unread: false, waiting: true,' },
    { id: 'L30', old: 'const core = coreLineOf(input.consent, input.refused, input.designation, input.start, input.signIn);', new: 'const core = coreLineOf(input.consent, input.refused, input.designation, input.start, { kind: \'unread\' });' },
    { id: 'L33', old: 'const core = coreLineOf(input.consent, input.refused, input.designation, input.start, input.signIn);', new: 'const core = coreLineOf(input.consent, null, input.designation, input.start, input.signIn);' },
    { id: 'L17', old: "read.state === 'answered' || read.state === 'stale' ? read.value.start : undefined", new: "read.state === 'answered' ? read.value.start : undefined" },
    { id: 'L18', old: "'Confirm once to start the Overlord'", new: "'Confirm to start the Overlord'" },
    { id: 'L19', old: "line.recoveries === 1 ? 'restart or rebind'", new: "line.recoveries === 0 ? 'restart or rebind'" },
    { id: 'L20', old: "line.until === null ? '' : ` Next try", new: "line.until !== null ? '' : ` Next try" },
    { id: 'L21', old: "ceiling: 'Stopped at three failed starts in 24 hours.',", new: "ceiling: 'Stopped after three failed starts in a row.'," },
    { id: 'L22', old: "line.stop === null ? '' : ` ${START_STOP_WORDS[line.stop]}`", new: "line.stop === null ? ` ${START_STOP_WORDS.third}` : ` ${START_STOP_WORDS[line.stop]}`" },
    ...placeMutants.map((p) => ({ ...p })),
    { id: 'G11', old: "name: 'the restore', place: 'restore', link: null,", new: "name: 'the restore', place: 'restore', link: 'The restore'," },
    { id: 'G12', old: "name: 'the journal', place: 'restore', link: null,", new: "name: 'the journal', place: 'restore', link: 'The restore'," },
    { id: 'G13', old: "name: 'sign-in', place: 'security', link: 'Settings › Security',", new: "name: 'sign-in', place: 'security', link: null," },
  ],
  suite: startLineCases,
};
const START_NOTE_SET: MutantSet<PlaceWordsModule> = {
  modulePath: PLACE_WORDS,
  mutants: [{ id: 'Y1', old: "  if (startLineDrawn) return null;\n  if (d.kind === 'none')", new: "  if (d.kind === 'none')" }],
  suite: (m) => ({ 'the start note yields': yieldCases(m)['the start note yields while the line is drawn and says its own words otherwise']! }),
};
const STOPPED_NOTE_SET: MutantSet<PlaceWordsModule> = {
  modulePath: PLACE_WORDS,
  mutants: [{ id: 'Y2', old: "  if (startLineDrawn) return null;\n  if (d.kind !== 'bound') return null;", new: "  if (d.kind !== 'bound') return null;" }],
  suite: (m) => ({ 'the stopped note yields': yieldCases(m)['the stopped note yields while the line is drawn and says its own words otherwise']! }),
};

export const START_LINE_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'pwa/src/overlord/startLine.ts#startLineOf': START_LINE_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#baselineWaitOf': BASELINE_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#nextQuizSlot': NEXT_SLOT_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#nextIsoWeek': NEXT_WEEK_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentPromptShown': PROMPT_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentPasskeyShown': PASSKEY_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentRowOf': ROW_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentSwitchOf': SWITCH_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentValuesText': VALUES_TEXT_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#startNowConsentText': START_NOW_TEXT_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentRefusalOf': REFUSAL_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#startNowLabelOf': LABEL_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentConfirmStartOf': CONFIRM_START_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentStartsWithText': STARTS_WITH_TEXT_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentPickersShown': PICKERS_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentLanesNotLive': LANES_NOT_LIVE_SET as MutantSet<never>,
  'pwa/src/overlord/consentWords.ts#consentLanesToPost': LANES_TO_POST_SET as MutantSet<never>,
  'pwa/src/overlord/startLine.ts#laneArmKeyOf': LANE_ARM_KEY_SET as MutantSet<never>,
  'pwa/src/overlord/placeWords.ts#startNoteOf': START_NOTE_SET as MutantSet<never>,
  'pwa/src/overlord/placeWords.ts#stoppedNoteOf': STOPPED_NOTE_SET as MutantSet<never>,
};
