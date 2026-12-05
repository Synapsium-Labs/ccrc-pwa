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
type LaneArmRead = { kind: 'unread' } | { kind: 'read'; view: { lanes: LaneRow[]; quizBaseline?: Quiz } };
type Wait =
  | { kind: 'unread' } | { kind: 'narrow'; lane: Lane } | { kind: 'hand-run'; runId: number } | { kind: 'stopped'; word: string }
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
  consentPromptShown(consent: Consent | undefined, caps: CapRead): boolean;
  consentPasskeyShown(
    consent: Consent | undefined, signIn: { mode?: string; passkeysEnrolled?: number },
    passkeys: { kind: string; list?: { credentials: unknown[] } }, caps: CapRead,
  ): boolean;
  consentRowOf(consent: Consent | undefined): { word: string; values: Values | null; switchOffered: boolean } | null;
}
type Line = { kind: string; [k: string]: unknown };
interface StartLineModule {
  startLineOf(i: { consent: Consent | undefined; designation: DesignationState; start: Start | null | undefined; laneArm: LaneArmRead; now: number }): Line | null;
  startLineShown(consent: Consent | undefined, designation: DesignationState, start: Start | null | undefined): boolean;
  startLineHeadOf(line: Line, outcomeText: string | null): string;
  startOfReadiness(read: { state: string; value?: { start?: Start | null } }): Start | null | undefined;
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
    'hand-run wins over a stopped tick; a pending list that failed to read is not a run': () => {
      const q = quiz({ pending: { ok: true, runs: [{ id: 2, recordedAt: 5 }] }, unattended: { state: 'reported', ...tick({ outcome: 'failed', word: 'budget' }) } });
      expect(m.baselineWaitOf(read(q), NOW)).toEqual({ kind: 'hand-run', runId: 2 });
      expect(m.baselineWaitOf(read(quiz({ pending: { ok: false, detail: 'x' } })), NOW)).toEqual(slot);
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
    'else the next slot, also with no tick reported or one that cannot be read': () => {
      expect(m.baselineWaitOf(read(quiz()), NOW)).toEqual(slot);
      expect(m.baselineWaitOf(read(quiz({ unattended: { state: 'unreadable', detail: 'x' } })), NOW)).toEqual(slot);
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
      expect(m.consentPromptShown(NEVER, WITH_WORD)).toBe(true);
      expect(m.consentPromptShown(HELD, WITH_WORD)).toBe(true);
    },
    'not drawn for on, off, unmeasured, not served, or without the word': () => {
      for (const c of [ON, OFF, UNMEASURED, undefined]) expect(m.consentPromptShown(c, WITH_WORD)).toBe(false);
      expect(m.consentPromptShown(NEVER, NO_WORD)).toBe(false);
      expect(m.consentPromptShown(NEVER, { kind: 'unmeasured' })).toBe(false);
      expect(m.consentPromptShown(ON, NO_WORD)).toBe(false);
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
  const line = (over: { consent?: Consent | undefined; designation?: DesignationState; start?: Start | null; laneArm?: LaneArmRead } = {}): Line | null =>
    m.startLineOf({
      consent: 'consent' in over ? over.consent : ON, designation: over.designation ?? NONE, start: 'start' in over ? over.start : undefined,
      laneArm: over.laneArm ?? read(quiz()), now: NOW,
    });
  return {
    'no line for an older server, the consent off, an absent start, and the live and consent-off causes': () => {
      expect(line({ consent: undefined, start: cause('waiting', { gate: 'auth-off' }) })).toBeNull();
      expect(line({ consent: OFF, start: cause('failed', { stop: 'third' }) })).toBeNull();
      expect(line({ start: undefined })).toBeNull();
      expect(line({ start: null })).toBeNull();
      expect(line({ start: cause('live') })).toBeNull();
      expect(line({ start: cause('consent-off') })).toBeNull();
    },
    'confirm once, whatever the lane says; confirm again after a rollback; the lane\'s own unconfirmed too': () => {
      for (const start of [undefined, cause('live'), cause('failed', { stop: 'third' }), cause('waiting', { gate: 'auth-off' })]) {
        expect(line({ consent: NEVER, start })).toMatchObject({ kind: 'confirm-once' });
        expect(line({ consent: HELD, start })).toMatchObject({ kind: 'confirm-again' });
      }
      expect(line({ start: cause('unconfirmed') })).toMatchObject({ kind: 'confirm-once' });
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
    'startLineShown agrees with startLineOf whatever the card says': () => {
      const consents = [undefined, ON, OFF, NEVER, HELD, UNMEASURED];
      const starts: (Start | null | undefined)[] = [
        undefined, null, ...['unconfirmed', 'waiting', 'probe-due', 'recovering', 'backing-off', 'failed', 'live', 'consent-off', 'pending'].map((c) => cause(c, { gate: 'auth-off' })),
        { cause: 'unmeasured', detail: 'x' },
      ];
      for (const c of consents) for (const d of [NONE, PENDING, BOUND, FAILED]) for (const s of starts) for (const laneArm of [UNREAD, read(quiz())]) {
        expect(m.startLineShown(c, d, s)).toBe(m.startLineOf({ consent: c, designation: d, start: s, laneArm, now: NOW }) !== null);
      }
      expect(m.startLineShown(ON, NONE, cause('failed', { stop: 'third' }))).toBe(true);
      expect(m.startLineShown(ON, NONE, cause('live'))).toBe(false);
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
    { id: 'W1', old: 'return isoWeekOf(now + WEEK_MS);', new: 'return isoWeekOf(now);' },
    { id: 'W2', old: 'const WEEK_MS = 7 * DAY_MS;', new: 'const WEEK_MS = 6 * DAY_MS;' },
    { id: 'W3', old: '((d.getUTCDay() + 6) % 7)', new: '(d.getUTCDay() % 7)' },
    { id: 'W4', old: 'monday + 3 * DAY_MS', new: 'monday + 2 * DAY_MS' },
    { id: 'W5', old: "String(week).padStart(2, '0')", new: "String(week).padStart(1, '0')" },
    { id: 'W6', old: 'const week = 1 + Math.floor(', new: 'const week = Math.floor(' },
    { id: 'W7', old: 'const year = thursday.getUTCFullYear();', new: 'const year = d.getUTCFullYear();' },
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
  ],
  suite: baselineWaitCases,
};
const PROMPT_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'P1', old: 'return overlordShown(caps) && isUnconfirmed(consent);', new: 'return isUnconfirmed(consent);' },
    { id: 'P2', old: 'return overlordShown(caps) && isUnconfirmed(consent);', new: 'return overlordShown(caps);' },
    { id: 'P3', old: 'return overlordShown(caps) && isUnconfirmed(consent);', new: 'return overlordShown(caps) || isUnconfirmed(consent);' },
    { id: 'P4', old: "consent?.read.word === 'unconfirmed'", new: "consent?.read.word !== 'on'" },
  ],
  suite: promptCases,
};
const PASSKEY_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'K1', old: 'if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;', new: 'if (!isUnconfirmed(consent)) return false;' },
    { id: 'K2', old: 'if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;', new: 'if (!overlordShown(caps)) return false;' },
    { id: 'K4', old: "|| ARMED_SIGN_IN[signIn.mode] !== true", new: '|| false' },
    { id: 'K5', old: "passkeys.kind === 'read' && passkeys.list.credentials.length > 0", new: "passkeys.kind === 'read'" },
    { id: 'K6', old: '(signIn.passkeysEnrolled ?? 0) > 0', new: '(signIn.passkeysEnrolled ?? 0) >= 0' },
    { id: 'K7', old: 'return listed || (signIn', new: 'return listed && (signIn' },
    { id: 'K8', old: "{ passphrase: true, 'locked-out': true }", new: '{ passphrase: true }' },
  ],
  suite: passkeyCases,
};
const ROW_SET: MutantSet<ConsentWordsModule> = {
  modulePath: CONSENT_WORDS,
  mutants: [
    { id: 'R1', old: 'if (consent === undefined) return null;\n  const r', new: 'const r' },
    { id: 'R2', old: "values: r.why === 'held' ? r.values : null, switchOffered: true", new: "values: r.why === 'held' ? r.values : null, switchOffered: false" },
    { id: 'R3', old: "values: r.why === 'held' ? r.values : null", new: 'values: null' },
    { id: 'R4', old: "values: null, switchOffered: false };\n  }", new: "values: null, switchOffered: true };\n  }" },
    { id: 'R5', old: "case 'off': return { word: 'off', values: r.values, switchOffered: true };", new: "case 'off': return { word: 'on', values: r.values, switchOffered: true };" },
    { id: 'R6', old: "case 'on': return { word: 'on', values: r.values, switchOffered: true };", new: "case 'on': return { word: 'on', values: null, switchOffered: true };" },
  ],
  suite: rowCases,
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
    { id: 'L1', old: 'if (consent === undefined) return null;\n  const read', new: 'const read' },
    { id: 'L2', old: "if (read.word === 'off') return null;", new: '' },
    { id: 'L3', old: "if (read.word === 'unmeasured') return { kind: 'unread' };", new: '' },
    { id: 'L4', old: "read.why === 'held' ? 'confirm-again' : 'confirm-once'", new: "read.why === 'held' ? 'confirm-once' : 'confirm-again'" },
    { id: 'L5', old: "if (d.kind === 'pending') return { kind: 'starting' };", new: '' },
    { id: 'L6', old: "return d.kind === 'failed-start' ? { kind: 'could-not-start', outcome: d.outcome } : null;", new: 'return null;' },
    { id: 'L7a', old: "'consent-off': null,", new: "'consent-off': 'starting'," },
    { id: 'L7b', old: "unconfirmed: 'confirm-once',", new: 'unconfirmed: null,' },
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
    { id: 'L15a', old: "if (laneArm.kind === 'unread') return null;", new: '' },
    { id: 'L15b', old: "read !== undefined && read.word === 'on' ? read.values.lanes : []", new: 'CONSENT_LANES' },
    { id: 'L15c', old: 'ticked.includes(lane) && !laneLiveIn', new: '!laneLiveIn' },
    { id: 'L15d', old: '&& !laneLiveIn(laneArm.view, lane)', new: '&& laneLiveIn(laneArm.view, lane)' },
    // L15e (the live test's own `&& r.live` dropped) moved with the test into `consentWords.ts#laneLiveIn`: B6 mutates it there.
    { id: 'L16', old: 'return coreLineOf(consent, designation, start) !== null;', new: 'return coreLineOf(consent, designation, start) === null;' },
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
  'pwa/src/overlord/placeWords.ts#startNoteOf': START_NOTE_SET as MutantSet<never>,
  'pwa/src/overlord/placeWords.ts#stoppedNoteOf': STOPPED_NOTE_SET as MutantSet<never>,
};
