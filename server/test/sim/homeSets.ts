// The console's home and places deciders (Overlord W1 home, Task 1, plan Global Constraints' "Mutation floors", F13): their
// oracle cases and mutant sets. Each decider is a pure L1 function in the PWA (`pwa/src/overlord/homePlace.ts`,
// `pwa/src/lib/places.ts`); its cases are restated here over a loaded module, as `faceSets.ts` does, so
// `mutation-floors.test.ts` can run them against each textual mutant. The pwa suites (`overlord-home-place.test.ts`,
// `places.test.ts`) pin the same behaviour against the real modules; the duplication is the point, the server runner needs a
// suite it can hand a copy. The modules load by path at runtime, so vitest's import graph does not tie them to the floors
// suite: a pull request that changes only a home decider runs no floor on its fast run, and the merge queue's full run does.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// The loaded modules' shapes, written here and only as far as the suite uses them: a type edge into `pwa/` would pull pwa
// sources into the server's node16 resolution (TS2835), and `modulePath` below is a runtime load, not a type edge.
type DesignationState =
  | { kind: 'unmeasured'; why: string } | { kind: 'none' } | { kind: 'failed-start'; outcome: string }
  | { kind: 'pending'; sessionId: string } | { kind: 'bound'; sessionId: string };
type CapRead = { kind: 'unmeasured' } | { kind: 'caps'; caps: readonly string[] };
type RungRead = { kind: 'unmeasured' } | { kind: 'rung'; rung: string };
interface HomeAnswer { place: 'overlord' | 'fleet'; why: string }
interface Row {
  bound: { sessionId: string; generation: string } | null;
  pending: { sessionId: string } | null;
  lastAttempt: { sessionId: string; outcome: string; at: number } | null;
}
type Read =
  | { state: 'loading' } | { state: 'answered'; value: Row | null; at: number }
  | { state: 'stale'; value: Row | null; at: number; error: string } | { state: 'unmeasured'; error: string } | { state: 'absent' };
type AnyRead<T> =
  | { state: 'loading' } | { state: 'answered'; value: T; at: number }
  | { state: 'stale'; value: T; at: number; error: string } | { state: 'unmeasured'; error: string } | { state: 'absent' };
// The start consent as the home reads it (auto-start PR 4): the real functions take it as a required last argument; the older
// cases below omit it, which reads as not served (`undefined` is no `on`), so they pin today's answers unchanged.
type ConsentHome = 'on' | 'off' | 'unmeasured' | 'not-served';
interface ConsentAnswerLike {
  read: { word: 'on' | 'off' | 'unconfirmed' | 'unmeasured'; why?: 'never' | 'held' };
}
interface HomeModule {
  OVERLORD_CAP: string;
  designationStateOf(read: Read): DesignationState;
  homePlace(caps: CapRead, d: DesignationState, rung: RungRead, consent?: ConsentHome): HomeAnswer;
  homeSettled(caps: AnyRead<readonly string[]>, designation: Read, ladder: AnyRead<unknown>, consent?: ConsentHome): boolean;
  consentHomeOf(answer: ConsentAnswerLike | undefined): ConsentHome;
  overlordDoorOf(d: DesignationState, consent?: ConsentHome): boolean;
  capReadOf(read: AnyRead<readonly string[]>): CapRead;
  rungReadOf(read: AnyRead<{ operatorRung: string }>): RungRead;
  designationWordOf(read: Read): string;
  DESIGNATION_WORDS: Readonly<Record<string, string>>;
  DESIGNATION_LOADING_WORD: string;
}
type Outcome<T> = { kind: 'value'; value: T } | { kind: 'absent' } | { kind: 'failed'; error: string };
interface ReadOutcomeModule {
  nextReadState<T>(prev: AnyRead<T>, outcome: Outcome<T>, at: number): AnyRead<T>;
  readFailed(read: AnyRead<unknown>): boolean;
}
interface Place { id: string }
interface PlacesModule {
  placesFor(shown: boolean, d: DesignationState, consent?: ConsentHome): readonly Place[];
  deskPlacesFor(shown: boolean, d: DesignationState, home: HomeAnswer, consent?: ConsentHome): readonly Place[];
  phoneDoorsFit(widthPx: number, places: readonly Place[]): readonly Place[];
}

// `sinceWords.ts` (Overlord W1 home B, Task 6): "Since you were last here", Table 4.1b's order, its cap of seven, and the rule that a
// failed read is "unmeasured" and never "quiet".
interface SinceLine { key: string; section: string; text: string; measured: boolean }
type SinceRead<T> = { state: 'answered'; value: T } | { state: 'failed' };
interface SinceProgrammes {
  closedToday: { operator: number; sweep: number; coordinator: number };
  appliedSince?: number;
  programmes: { slug: string; title: string; stuck?: number; waves: { working: number; waiting: number; queued: number } }[];
}
interface SinceFacts { waiting: SinceRead<{ items: { state: string }[]; approvals?: unknown[] }>; programmes: SinceRead<SinceProgrammes> }
interface SinceModule {
  SINCE_MAX_LINES: number;
  UNMEASURED_TEXT: string;
  sinceLines(facts: SinceFacts, lastHereMs: number | null, nowMs: number): readonly SinceLine[];
}

const AT = 1_700_000_000_000;
const row = (over: Partial<Row> = {}): Row => ({ bound: null, pending: null, lastAttempt: null, ...over });
const answered = (value: Row | null): Read => ({ state: 'answered', value, at: AT });
const S: Readonly<Record<DesignationState['kind'], DesignationState>> = {
  unmeasured: { kind: 'unmeasured', why: 'loading' },
  none: { kind: 'none' },
  'failed-start': { kind: 'failed-start', outcome: 'create-failed' },
  pending: { kind: 'pending', sessionId: 'lane-a-overlord' },
  bound: { kind: 'bound', sessionId: 'lane-a-overlord' },
};
const OFF: RungRead = { kind: 'rung', rung: 'off' };
const CHAT: RungRead = { kind: 'rung', rung: 'chat' };
const UNREAD: RungRead = { kind: 'unmeasured' };
const TODAY = ['fleet', 'waiting', 'inbox', 'runs', 'accounts', 'docs'];
/** A desk's places with no Overlord's door: today's less the fleet (D25), with Flows, a desk-only place (flows design
 *  2026-11-19 §9, D-8889), after Runs. The phone's list (`TODAY`) never holds it. */
const DESK = ['waiting', 'inbox', 'runs', 'flows', 'accounts', 'docs'];
const ids = (ps: readonly Place[]): string[] => ps.map((p) => p.id);

export function designationCases(m: HomeModule): Record<string, SuiteCase> {
  return {
    'loading and a failed read are unmeasured': () => {
      expect(m.designationStateOf({ state: 'loading' }).kind).toBe('unmeasured');
      expect(m.designationStateOf({ state: 'unmeasured', error: 'HTTP 503' })).toEqual({ kind: 'unmeasured', why: 'HTTP 503' });
    },
    'an older server (absent) is none, never unmeasured': () => {
      expect(m.designationStateOf({ state: 'absent' })).toEqual({ kind: 'none' });
    },
    'no row, a bare row and a retired attempt are none': () => {
      expect(m.designationStateOf(answered(null))).toEqual({ kind: 'none' });
      expect(m.designationStateOf(answered(row()))).toEqual({ kind: 'none' });
      expect(m.designationStateOf(answered(row({ lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'retired', at: AT } }))))
        .toEqual({ kind: 'none' });
    },
    'a failed attempt that stands is failed-start': () => {
      expect(m.designationStateOf(answered(row({ lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'create-failed', at: AT } }))))
        .toEqual({ kind: 'failed-start', outcome: 'create-failed' });
    },
    'bound before pending, pending before a failure': () => {
      const bound = row({ bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: { sessionId: 'lane-b-overlord' } });
      expect(m.designationStateOf(answered(bound))).toEqual({ kind: 'bound', sessionId: 'lane-a-overlord' });
      const pending = row({ pending: { sessionId: 'lane-b-overlord' }, lastAttempt: { sessionId: 'x', outcome: 'create-failed', at: AT } });
      expect(m.designationStateOf(answered(pending))).toEqual({ kind: 'pending', sessionId: 'lane-b-overlord' });
    },
    'a stale read keeps its last answer': () => {
      expect(m.designationStateOf({ state: 'stale', value: row({ bound: { sessionId: 'lane-a-overlord', generation: 'g1' } }), at: AT, error: 'x' }))
        .toEqual({ kind: 'bound', sessionId: 'lane-a-overlord' });
    },
  };
}

export function homeCases(m: HomeModule): Record<string, SuiteCase> {
  const word: CapRead = { kind: 'caps', caps: [m.OVERLORD_CAP] };
  return {
    'without the word the home is the Fleet, not advertised': () => {
      for (const caps of [{ kind: 'caps', caps: [] } as CapRead, { kind: 'unmeasured' } as CapRead]) {
        for (const d of Object.values(S)) for (const r of [OFF, CHAT, UNREAD]) expect(m.homePlace(caps, d, r)).toEqual({ place: 'fleet', why: 'not-advertised' });
      }
    },
    'a designated Overlord is the home unless the rung is off': () => {
      for (const d of [S.bound, S.pending]) {
        expect(m.homePlace(word, d!, CHAT)).toEqual({ place: 'overlord', why: 'designated' });
        expect(m.homePlace(word, d!, UNREAD)).toEqual({ place: 'overlord', why: 'rung-unmeasured' });
        expect(m.homePlace(word, d!, OFF)).toEqual({ place: 'fleet', why: 'rung-off' });
      }
    },
    'no Overlord, a failed start and an unread designation are the Fleet': () => {
      for (const r of [OFF, CHAT, UNREAD]) {
        expect(m.homePlace(word, S.none!, r)).toEqual({ place: 'fleet', why: 'none' });
        expect(m.homePlace(word, S['failed-start']!, r)).toEqual({ place: 'fleet', why: 'failed-start' });
        expect(m.homePlace(word, S.unmeasured!, r)).toEqual({ place: 'fleet', why: 'designation-unmeasured' });
      }
    },
    // Auto-start PR 4 (§4, "While it starts"): with the consent on, nothing bound is the Throne Room unless the rung is off.
    'the consent on: none and a failed start are the Throne Room, the rung off the Fleet': () => {
      for (const k of ['none', 'failed-start'] as const) {
        expect(m.homePlace(word, S[k]!, CHAT, 'on')).toEqual({ place: 'overlord', why: 'start-consent' });
        expect(m.homePlace(word, S[k]!, UNREAD, 'on')).toEqual({ place: 'overlord', why: 'start-consent' });
        expect(m.homePlace(word, S[k]!, OFF, 'on')).toEqual({ place: 'fleet', why: 'rung-off' });
      }
    },
    'the consent on: a designated Overlord and an unread designation answer as before': () => {
      expect(m.homePlace(word, S.bound!, CHAT, 'on')).toEqual({ place: 'overlord', why: 'designated' });
      expect(m.homePlace(word, S.pending!, OFF, 'on')).toEqual({ place: 'fleet', why: 'rung-off' });
      expect(m.homePlace(word, S.unmeasured!, CHAT, 'on')).toEqual({ place: 'fleet', why: 'designation-unmeasured' });
    },
    'the consent off, unmeasured or not served: today\'s answers': () => {
      for (const c of ['off', 'unmeasured', 'not-served'] as const) {
        expect(m.homePlace(word, S.none!, CHAT, c)).toEqual({ place: 'fleet', why: 'none' });
        expect(m.homePlace(word, S['failed-start']!, CHAT, c)).toEqual({ place: 'fleet', why: 'failed-start' });
      }
    },
    'without the word the consent changes nothing': () => {
      expect(m.homePlace({ kind: 'caps', caps: [] }, S.none!, CHAT, 'on')).toEqual({ place: 'fleet', why: 'not-advertised' });
    },
    'the consent words: unconfirmed reads as on, off and unmeasured as themselves, no answer is not served': () => {
      expect(m.consentHomeOf({ read: { word: 'on' } })).toBe('on');
      expect(m.consentHomeOf({ read: { word: 'unconfirmed', why: 'never' } })).toBe('on');
      expect(m.consentHomeOf({ read: { word: 'unconfirmed', why: 'held' } })).toBe('on');
      expect(m.consentHomeOf({ read: { word: 'off' } })).toBe('off');
      expect(m.consentHomeOf({ read: { word: 'unmeasured' } })).toBe('unmeasured');
      expect(m.consentHomeOf(undefined)).toBe('not-served');
    },
    'the Overlord door: drawn with nothing bound only under the consent on; never for an unread designation': () => {
      expect(m.overlordDoorOf(S.none!, 'on')).toBe(true);
      for (const c of ['off', 'unmeasured', 'not-served'] as const) expect(m.overlordDoorOf(S.none!, c)).toBe(false);
      for (const c of ['on', 'off', 'not-served'] as const) {
        expect(m.overlordDoorOf(S.unmeasured!, c)).toBe(false);
        for (const k of ['bound', 'pending', 'failed-start'] as const) expect(m.overlordDoorOf(S[k]!, c)).toBe(true);
      }
    },
  };
}

// Review 3319 F3: `homeSettled` says when `/` may replace itself. Each wait is a guard: without the caps wait the home lands
// before the word is known, without the designation wait it lands on the Fleet before the designation answers, and without
// the ladder wait a designated Overlord's home lands on the place before an `off` rung would send it to the Fleet.
export function settledCases(m: HomeModule): Record<string, SuiteCase> {
  const word = { state: 'answered', value: [m.OVERLORD_CAP], at: AT } as const;
  const bound = answered(row({ bound: { sessionId: 'lane-a-overlord', generation: 'g1' } }));
  const pending = answered(row({ pending: { sessionId: 'lane-a-overlord' } }));
  const loading = { state: 'loading' } as const;
  const chat = { state: 'answered', value: { operatorRung: 'chat' }, at: AT } as const;
  return {
    'the caps still loading: not settled, whatever else has answered': () => {
      expect(m.homeSettled(loading, bound, chat)).toBe(false);
      expect(m.homeSettled(loading, answered(null), chat)).toBe(false);
    },
    'no word (answered without it, or a failed caps read): settled at once': () => {
      expect(m.homeSettled({ state: 'answered', value: [], at: AT }, loading, loading)).toBe(true);
      expect(m.homeSettled({ state: 'unmeasured', error: 'HTTP 503' }, loading, loading)).toBe(true);
    },
    'with the word, the designation still loading: not settled': () => {
      expect(m.homeSettled(word, loading, loading)).toBe(false);
      expect(m.homeSettled(word, loading, chat)).toBe(false);
    },
    'a designated Overlord with its ladder still loading: not settled; answered or failed, settled': () => {
      for (const d of [bound, pending]) {
        expect(m.homeSettled(word, d, loading)).toBe(false);
        expect(m.homeSettled(word, d, chat)).toBe(true);
        expect(m.homeSettled(word, d, { state: 'unmeasured', error: 'timeout' })).toBe(true);
      }
    },
    'no Overlord, or a failed designation read: settled with the ladder still loading': () => {
      expect(m.homeSettled(word, answered(null), loading)).toBe(true);
      expect(m.homeSettled(word, { state: 'unmeasured', error: 'HTTP 503' }, loading)).toBe(true);
      expect(m.homeSettled(word, { state: 'absent' }, loading)).toBe(true);
    },
    // Auto-start PR 4 (F7): the consent on puts none and a failed start on the Throne Room, whose `off` rung sends it away.
    'the consent on: no Overlord or a failed start waits for the ladder; answered or failed, settled': () => {
      const failed = answered(row({ lastAttempt: { sessionId: 'lane-a-overlord', outcome: 'create-failed', at: AT } }));
      for (const d of [answered(null), failed]) {
        expect(m.homeSettled(word, d, loading, 'on')).toBe(false);
        expect(m.homeSettled(word, d, chat, 'on')).toBe(true);
        expect(m.homeSettled(word, d, { state: 'unmeasured', error: 'timeout' }, 'on')).toBe(true);
      }
      expect(m.homeSettled(word, { state: 'unmeasured', error: 'HTTP 503' }, loading, 'on')).toBe(true);
    },
    'the consent off, unmeasured or not served: no Overlord settles with the ladder loading': () => {
      for (const c of ['off', 'unmeasured', 'not-served'] as const) expect(m.homeSettled(word, answered(null), loading, c)).toBe(true);
    },
  };
}

// The read-to-input deciders (review 3319 F3 and A10): a stale caps read keeps its words, and an unread or absent ladder is
// an unmeasured rung, never `off` (which would send the home to the Fleet and hide the brake).
export function capReadCases(m: HomeModule): Record<string, SuiteCase> {
  return {
    'an answer and a stale read are their words; anything else is unmeasured': () => {
      expect(m.capReadOf({ state: 'answered', value: ['overlord-v1'], at: AT })).toEqual({ kind: 'caps', caps: ['overlord-v1'] });
      expect(m.capReadOf({ state: 'stale', value: ['overlord-v1'], at: AT, error: 'x' })).toEqual({ kind: 'caps', caps: ['overlord-v1'] });
      for (const r of [{ state: 'loading' }, { state: 'unmeasured', error: 'x' }, { state: 'absent' }] as const) {
        expect(m.capReadOf(r)).toEqual({ kind: 'unmeasured' });
      }
    },
  };
}
export function rungReadCases(m: HomeModule): Record<string, SuiteCase> {
  return {
    'an answer and a stale read are the rung; loading, a failure and an older server (absent) are unmeasured': () => {
      expect(m.rungReadOf({ state: 'answered', value: { operatorRung: 'off' }, at: AT })).toEqual({ kind: 'rung', rung: 'off' });
      expect(m.rungReadOf({ state: 'stale', value: { operatorRung: 'chat' }, at: AT, error: 'x' })).toEqual({ kind: 'rung', rung: 'chat' });
      for (const r of [{ state: 'loading' }, { state: 'unmeasured', error: 'x' }, { state: 'absent' }] as const) {
        expect(m.rungReadOf(r)).toEqual({ kind: 'unmeasured' });
      }
    },
  };
}
export function placeWordCases(m: HomeModule): Record<string, SuiteCase> {
  return {
    'a read in flight says it is loading, never that it could not be read': () => {
      expect(m.designationWordOf({ state: 'loading' })).toBe(m.DESIGNATION_LOADING_WORD);
      expect(m.designationWordOf({ state: 'loading' })).not.toBe(m.DESIGNATION_WORDS.unmeasured);
    },
    'a failed read could not be read; an answer takes its kind\'s word': () => {
      expect(m.designationWordOf({ state: 'unmeasured', error: 'HTTP 503' })).toBe(m.DESIGNATION_WORDS.unmeasured);
      expect(m.designationWordOf(answered(row({ bound: { sessionId: 'lane-a-overlord', generation: 'g1' } })))).toBe(m.DESIGNATION_WORDS.bound);
      expect(m.designationWordOf({ state: 'absent' })).toBe(m.DESIGNATION_WORDS.none);
    },
  };
}

// The failure contract (ruled F11) and the poll's retry (review 3319 F2), `readOutcome.ts`.
export function nextReadCases(m: ReadOutcomeModule): Record<string, SuiteCase> {
  const prior = { state: 'answered', value: 1, at: AT } as const;
  return {
    'a value is answered; the read\'s own 404 is absent, never unmeasured': () => {
      expect(m.nextReadState({ state: 'loading' }, { kind: 'value', value: 2 }, AT + 1)).toEqual({ state: 'answered', value: 2, at: AT + 1 });
      expect(m.nextReadState(prior, { kind: 'absent' }, AT + 1)).toEqual({ state: 'absent' });
      expect(m.nextReadState({ state: 'loading' }, { kind: 'absent' }, AT + 1)).toEqual({ state: 'absent' });
    },
    'a failure after an answer is stale with its last value; before one, unmeasured': () => {
      expect(m.nextReadState(prior, { kind: 'failed', error: 'timeout' }, AT + 5)).toEqual({ state: 'stale', value: 1, at: AT, error: 'timeout' });
      expect(m.nextReadState({ state: 'stale', value: 1, at: AT, error: 'a' }, { kind: 'failed', error: 'b' }, AT + 5))
        .toEqual({ state: 'stale', value: 1, at: AT, error: 'b' });
      expect(m.nextReadState({ state: 'loading' }, { kind: 'failed', error: 'HTTP 503' }, AT)).toEqual({ state: 'unmeasured', error: 'HTTP 503' });
    },
  };
}
export function readFailedCases(m: ReadOutcomeModule): Record<string, SuiteCase> {
  return {
    'unmeasured and stale are failures the poll reads again': () => {
      expect(m.readFailed({ state: 'unmeasured', error: 'HTTP 503' })).toBe(true);
      expect(m.readFailed({ state: 'stale', value: [], at: AT, error: 'timeout' })).toBe(true);
    },
    'an answer, an absence and a read in flight are not': () => {
      expect(m.readFailed({ state: 'answered', value: [], at: AT })).toBe(false);
      expect(m.readFailed({ state: 'absent' })).toBe(false);
      expect(m.readFailed({ state: 'loading' })).toBe(false);
    },
  };
}

export function placesCases(m: PlacesModule): Record<string, SuiteCase> {
  return {
    "today's places with no door": () => {
      for (const d of Object.values(S)) expect(ids(m.placesFor(false, d))).toEqual(TODAY);
      expect(ids(m.placesFor(true, S.none!))).toEqual(TODAY);
      expect(ids(m.placesFor(true, S.unmeasured!))).toEqual(TODAY);
    },
    'the Overlord first for bound, pending and a failed start': () => {
      for (const k of ['bound', 'pending', 'failed-start'] as const) expect(ids(m.placesFor(true, S[k]!))).toEqual(['overlord', ...TODAY]);
    },
    // Auto-start PR 4 (§4, "Its door"): the door with nothing bound while the consent is on.
    'the consent on draws the door with nothing bound, and none for an unread designation or without the word': () => {
      expect(ids(m.placesFor(true, S.none!, 'on'))).toEqual(['overlord', ...TODAY]);
      expect(ids(m.placesFor(true, S.unmeasured!, 'on'))).toEqual(TODAY);
      expect(ids(m.placesFor(false, S.none!, 'on'))).toEqual(TODAY);
    },
    'the consent off, unmeasured or not served: today\'s list with nothing bound': () => {
      for (const c of ['off', 'unmeasured', 'not-served'] as const) expect(ids(m.placesFor(true, S.none!, c))).toEqual(TODAY);
    },
  };
}

export function deskCases(m: PlacesModule): Record<string, SuiteCase> {
  const OVER: HomeAnswer = { place: 'overlord', why: 'designated' };
  return {
    'no Fleet door with no Overlord door (D25), whatever the home says': () => {
      expect(ids(m.deskPlacesFor(false, S.bound!, OVER))).toEqual(DESK);
      expect(ids(m.deskPlacesFor(true, S.none!, { place: 'fleet', why: 'none' }))).toEqual(DESK);
    },
    'the Fleet door second while the home is the Overlord': () => {
      expect(ids(m.deskPlacesFor(true, S.bound!, OVER))).toEqual(['overlord', 'fleet', ...DESK]);
    },
    'no Fleet door while the home is the Fleet': () => {
      expect(ids(m.deskPlacesFor(true, S.bound!, { place: 'fleet', why: 'rung-off' }))).toEqual(['overlord', ...DESK]);
    },
    // Auto-start PR 4: the consent on and nothing bound draws the Overlord's door and, the home being the Throne Room, the Fleet's.
    'the consent on, nothing bound: the Overlord door and the Fleet door second': () => {
      const START: HomeAnswer = { place: 'overlord', why: 'start-consent' };
      expect(ids(m.deskPlacesFor(true, S.none!, START, 'on'))).toEqual(['overlord', 'fleet', ...DESK]);
      expect(ids(m.deskPlacesFor(true, S['failed-start']!, START, 'on'))).toEqual(['overlord', 'fleet', ...DESK]);
      expect(ids(m.deskPlacesFor(true, S.none!, { place: 'fleet', why: 'rung-off' }, 'on'))).toEqual(['overlord', ...DESK]);
      expect(ids(m.deskPlacesFor(true, S.none!, START, 'off'))).toEqual(DESK);
      expect(ids(m.deskPlacesFor(true, S.none!, START, 'not-served'))).toEqual(DESK);
    },
  };
}

export function phoneCases(m: PlacesModule): Record<string, SuiteCase> {
  const eight = (): readonly Place[] => m.placesFor(true, S.bound!);
  return {
    'six doors at 320 px and seven at 360 and 390, dropped from the end': () => {
      expect(ids(m.phoneDoorsFit(320, eight()))).toEqual(['overlord', ...TODAY.slice(0, -2)]);
      expect(ids(m.phoneDoorsFit(360, eight()))).toEqual(['overlord', ...TODAY.slice(0, -1)]);
      expect(ids(m.phoneDoorsFit(390, eight()))).toEqual(['overlord', ...TODAY.slice(0, -1)]);
    },
    'all eight from 400 px': () => {
      expect(ids(m.phoneDoorsFit(400, eight()))).toEqual(['overlord', ...TODAY]);
      expect(ids(m.phoneDoorsFit(412, eight()))).toEqual(['overlord', ...TODAY]);
    },
    'the Overlord and the Fleet are never dropped': () => {
      expect(ids(m.phoneDoorsFit(132, eight()))).toEqual(['overlord', 'fleet']);
      expect(ids(m.phoneDoorsFit(88, eight()))).toEqual(['overlord', 'fleet']);
      expect(ids(m.phoneDoorsFit(88, m.placesFor(false, S.none!)))).toEqual(['fleet']);
    },
  };
}

const HOUR = 3_600_000;
const waves = { working: 0, waiting: 0, queued: 0 };
const stalled = (slug: string) => ({ slug, title: `Programme ${slug}`, stuck: 1, waves });
const sinceFacts = (over: Partial<SinceFacts> = {}): SinceFacts => ({
  waiting: { state: 'answered', value: { items: [{ state: 'open' }, { state: 'open' }, { state: 'done' }], approvals: [] } },
  programmes: { state: 'answered', value: { closedToday: { operator: 0, sweep: 1, coordinator: 2 }, programmes: [], appliedSince: AT - HOUR } }, ...over,
});

export function sinceCases(m: SinceModule): Record<string, SuiteCase> {
  return {
    "Table 4.1b's order: Needs you, then Changed that matters": () => {
      const lines = m.sinceLines(sinceFacts(), AT - HOUR, AT);
      expect(lines.map((l) => [l.key, l.section])).toEqual([['needs-you', 'needs-you'], ['closed', 'changed'], ['stalled', 'changed']]);
      expect(lines.map((l) => l.text)).toEqual(['2 items waiting on you', '3 runs closed since you were last here', 'no programme stalled']);
    },
    'a failed read is unmeasured on every line it feeds, never quiet and never 0': () => {
      const both = m.sinceLines({ waiting: { state: 'failed' }, programmes: { state: 'failed' } }, AT - HOUR, AT);
      expect(both.map((l) => l.text)).toEqual([m.UNMEASURED_TEXT, m.UNMEASURED_TEXT, m.UNMEASURED_TEXT]);
      expect(both.every((l) => !l.measured)).toBe(true);
      const waitingOnly = m.sinceLines(sinceFacts({ waiting: { state: 'failed' } }), AT - HOUR, AT);
      expect(waitingOnly.map((l) => l.text)).toEqual([m.UNMEASURED_TEXT, '3 runs closed since you were last here', 'no programme stalled']);
      const programmesOnly = m.sinceLines(sinceFacts({ programmes: { state: 'failed' } }), AT - HOUR, AT);
      expect(programmesOnly.map((l) => l.text)).toEqual(['2 items waiting on you', m.UNMEASURED_TEXT, m.UNMEASURED_TEXT]);
    },
    'the cap of seven: the sixth line is kept, the rest are counted': () => {
      const many = { closedToday: { operator: 0, sweep: 0, coordinator: 0 }, programmes: Array.from({ length: 9 }, (_, i) => stalled(`prog-${i}`)) };
      const lines = m.sinceLines(sinceFacts({ programmes: { state: 'answered', value: many } }), AT - HOUR, AT);
      expect(m.SINCE_MAX_LINES).toBe(7);
      expect(lines).toHaveLength(7);
      expect(lines.slice(0, 6).map((l) => l.key)).toEqual(['needs-you', 'closed', 'stalled:prog-0', 'stalled:prog-1', 'stalled:prog-2', 'stalled:prog-3']);
      // The count sits with the lines it hides (here Changed that matters), never in Routine.
      expect(lines[6]).toMatchObject({ key: 'more', section: 'changed', text: '5 more not shown' });
    },
    'a missing approvals field is not zero: the approvals are said to be unread': () => {
      const noItems = m.sinceLines(sinceFacts({ waiting: { state: 'answered', value: { items: [] } } }), AT - HOUR, AT);
      expect(noItems[0]!.text).toBe('no open items; parked approvals not read');
      const items = m.sinceLines(sinceFacts({ waiting: { state: 'answered', value: { items: [{ state: 'open' }] } } }), AT - HOUR, AT);
      expect(items[0]!.text).toBe('1 item waiting on you; parked approvals not read');
    },
    'a device with no stamp, or a stamp from the future, reads the last 24 hours': () => {
      for (const stamp of [null, AT + HOUR]) {
        const applied = { state: 'answered' as const, value: { closedToday: { operator: 0, sweep: 1, coordinator: 2 }, programmes: [], appliedSince: AT - 24 * HOUR } };
        expect(m.sinceLines(sinceFacts({ programmes: applied }), stamp, AT)[1]!.text).toBe('3 runs closed in the last 24 hours');
      }
    },
    'the closed line is worded by the window the server applied, and draws no count when it is unknown': () => {
      const closed = (appliedSince: number | undefined) => m.sinceLines(
        sinceFacts({ programmes: { state: 'answered', value: { closedToday: { operator: 0, sweep: 1, coordinator: 2 }, programmes: [], appliedSince } } }), AT - 100 * HOUR, AT)[1]!;
      expect(closed(AT - 48 * HOUR).text).toBe('3 runs closed in the last 48 hours');
      expect(closed(AT).text).toBe('no window to count runs closed in');
      expect(closed(undefined)).toMatchObject({ text: 'runs closed: the window counted is unknown', measured: false });
    },
  };
}

const HOME = path.join(ROOT, 'pwa/src/overlord/homePlace.ts');
const READ_OUTCOME = path.join(ROOT, 'pwa/src/overlord/readOutcome.ts');
const PLACES = path.join(ROOT, 'pwa/src/lib/places.ts');
const SINCE = path.join(ROOT, 'pwa/src/overlord/sinceWords.ts');

const DESIGNATION_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [
    { id: 'H3', old: " && row.lastAttempt.outcome !== 'retired'", new: '' },
    { id: 'H4', old: "if (read.state === 'absent') return { kind: 'none' };", new: "if (read.state === 'absent') return { kind: 'unmeasured', why: 'absent' };" },
  ],
  suite: designationCases,
};
const HOME_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [
    { id: 'H1', old: "= {\n  off: FLEET('rung-off'),\n  unmeasured: { place: 'overlord', why: 'rung-unmeasured' },", new: "= {\n  off: { place: 'overlord', why: 'designated' },\n  unmeasured: { place: 'overlord', why: 'rung-unmeasured' }," },
    { id: 'H2', old: 'if (!overlordShown(caps)) return NOT_ADVERTISED;', new: '' },
    // The consent rows (auto-start PR 4): the consent ignored, always applied, or each of its rows lost.
    { id: 'H19', old: "const table = consent === 'on' ? HOME_TABLE_CONSENT_ON : HOME_TABLE;", new: 'const table = HOME_TABLE;' },
    { id: 'H20', old: "const table = consent === 'on' ? HOME_TABLE_CONSENT_ON : HOME_TABLE;", new: 'const table = HOME_TABLE_CONSENT_ON;' },
    { id: 'H21', old: "  off: FLEET('rung-off'),\n  unmeasured: { place: 'overlord', why: 'start-consent' },", new: "  off: { place: 'overlord', why: 'start-consent' },\n  unmeasured: { place: 'overlord', why: 'start-consent' }," },
    { id: 'H22', old: "  other: { place: 'overlord', why: 'start-consent' },\n});", new: "  other: FLEET('none'),\n});" },
    { id: 'H23', old: "  none: START_CONSENT(),", new: '  none: HOME_TABLE.none,' },
    { id: 'H24', old: "  'failed-start': START_CONSENT(),", new: "  'failed-start': HOME_TABLE['failed-start']," },
    { id: 'H32', old: "unmeasured: { place: 'overlord', why: 'start-consent' },\n  other", new: "unmeasured: FLEET('none'),\n  other" },
    // `unconfirmed` read as off, the unmeasured word folded into on, and no answer read as a word.
    { id: 'H25', old: "unconfirmed: 'on',", new: "unconfirmed: 'off'," },
    { id: 'H26', old: "answer === undefined ? 'not-served'", new: "answer === undefined ? 'off'" },
    { id: 'H27', old: "unmeasured: 'unmeasured',\n};", new: "unmeasured: 'on',\n};" },
    // The door: the consent ignored, nothing-bound drawn for an unread designation, and nothing-bound lost.
    { id: 'H28', old: "(consent === 'on' ? CONSENT_ON_DOOR : OVERLORD_DOOR)[d.kind]", new: 'OVERLORD_DOOR[d.kind]' },
    { id: 'H29', old: '...OVERLORD_DOOR, none: true }', new: '...OVERLORD_DOOR, none: true, unmeasured: true }' },
    { id: 'H30', old: '...OVERLORD_DOOR, none: true }', new: '...OVERLORD_DOOR }' },
  ],
  suite: homeCases,
};
const SETTLED_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [
    { id: 'H9', old: "  if (designation.state === 'loading') return false;\n", new: '' },
    { id: 'H10', old: "return !(waits[d.kind] && ladder.state === 'loading');", new: 'return true;' },
    { id: 'H11', old: "  if (caps.state === 'loading') return false;\n", new: '' },
    // The consent's wait (F7): ignored, and each of its rows lost or widened.
    { id: 'H33', old: "const waits = consent === 'on' ? LADDER_WAITS_CONSENT_ON : LADDER_WAITS;", new: 'const waits = LADDER_WAITS;' },
    { id: 'H34', old: "const waits = consent === 'on' ? LADDER_WAITS_CONSENT_ON : LADDER_WAITS;", new: 'const waits = LADDER_WAITS_CONSENT_ON;' },
    { id: 'H35', old: "'failed-start': true, none: true,", new: "'failed-start': true," },
    { id: 'H36', old: "'failed-start': true, none: true,", new: 'none: true,' },
    { id: 'H37', old: "'failed-start': true, none: true,", new: "'failed-start': true, none: true, unmeasured: true," },
  ],
  suite: settledCases,
};
const CAP_READ_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [{
    id: 'H12',
    old: "read.state === 'answered' || read.state === 'stale' ? { kind: 'caps', caps: read.value }",
    new: "read.state === 'answered' ? { kind: 'caps', caps: read.value }",
  }],
  suite: capReadCases,
};
const RUNG_READ_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [{ id: 'H13', old: "rung: read.value.operatorRung } : { kind: 'unmeasured' }", new: "rung: read.value.operatorRung } : { kind: 'rung', rung: 'off' }" }],
  suite: rungReadCases,
};
const PLACE_WORD_SET: MutantSet<HomeModule> = {
  modulePath: HOME,
  mutants: [{ id: 'H14', old: "read.state === 'loading' ? DESIGNATION_LOADING_WORD : ", new: '' }],
  suite: placeWordCases,
};
const NEXT_READ_SET: MutantSet<ReadOutcomeModule> = {
  modulePath: READ_OUTCOME,
  mutants: [
    { id: 'H15', old: "if (outcome.kind === 'absent') return { state: 'absent' };", new: "if (outcome.kind === 'absent') return { state: 'unmeasured', error: 'absent' };" },
    { id: 'H16', old: "if (prev.state === 'answered' || prev.state === 'stale') return", new: 'if (false) return' },
  ],
  suite: nextReadCases,
};
const READ_FAILED_SET: MutantSet<ReadOutcomeModule> = {
  modulePath: READ_OUTCOME,
  mutants: [
    { id: 'H17', old: "return read.state === 'unmeasured' || read.state === 'stale';", new: "return read.state === 'stale';" },
    { id: 'H18', old: "return read.state === 'unmeasured' || read.state === 'stale';", new: "return read.state === 'unmeasured';" },
  ],
  suite: readFailedCases,
};
const PLACES_SET: MutantSet<PlacesModule> = {
  modulePath: PLACES,
  mutants: [
    { id: 'H5', old: 'shown && overlordDoorOf(d, consent) ?', new: 'shown ?' },
    { id: 'H38', old: 'overlordDoorOf(d, consent) ?', new: "overlordDoorOf(d, 'not-served') ?" },
    { id: 'H39', old: 'return allPlacesFor(shown, d, consent).filter', new: "return allPlacesFor(shown, d, 'not-served').filter" },
  ],
  suite: placesCases,
};
const DESK_SET: MutantSet<PlacesModule> = {
  modulePath: PLACES,
  mutants: [
    { id: 'H6', old: 'rest[0]?.id !== OVERLORD_PLACE.id || ', new: '' },
    { id: 'H40', old: "home.place === 'fleet' || ", new: '' },
    { id: 'H41', old: 'const all = allPlacesFor(shown, d, consent);\n  const rest', new: "const all = allPlacesFor(shown, d, 'not-served');\n  const rest" },
  ],
  suite: deskCases,
};
const PHONE_SET: MutantSet<PlacesModule> = {
  modulePath: PLACES,
  mutants: [
    { id: 'H7', old: 'Math.floor(widthPx / PHONE_DOOR_FIT_PX)', new: 'Math.ceil(widthPx / PHONE_DOOR_FIT_PX)' },
    { id: 'H8', old: 'if (PHONE_KEEPS.has(kept[i]!.id)) continue;', new: 'if (kept[i]!.id === FLEET_PLACE) continue;' },
  ],
  suite: phoneCases,
};

const SINCE_SET: MutantSet<SinceModule> = {
  modulePath: SINCE,
  mutants: [
    { id: 'S1', old: 'text: UNMEASURED_TEXT', new: "text: 'quiet'" },
    { id: 'S2', old: 'ordered.length <= SINCE_MAX_LINES', new: 'true' },
    { id: 'S3', old: "'needs-you': 1, changed: 2,", new: "'needs-you': 2, changed: 1," },
  ],
  suite: sinceCases,
};

// Overlord W2 Settings: the private-name list's text (`nameListWords.ts`) and the decision model's row words
// (`decisionModelWords.ts`). The pwa suites (`name-list-words.test.ts`, `decision-model-words.test.ts`) pin the same behaviour
// against the real modules. Synthetic names only.
type NameListText =
  | { ok: true; rows: readonly { text: string; mode: string }[]; lines: readonly number[] }
  | { ok: false; why: 'empty' } | { ok: false; why: 'mode'; line: number };
interface NameListModule {
  nameListRowsOf(text: string): NameListText;
  nameListRefusalText(err: unknown, lines: readonly number[], otherwise: (err: unknown) => string): string;
  nameListKeepsText(err: unknown): boolean;
  NAME_LIST_ROW_TEXT: Readonly<Record<string, string>>;
}
interface ApiErrorModule { ApiError: new (status: number, body: unknown) => Error }
interface RowSide { mode: string; ceiling: number; armedLine: { id: number; line: number } | null; held: boolean }
interface DecisionRow {
  id: string; side: RowSide; heldWhy: string | null; direction: 'advice' | 'gate'; privateState: boolean;
  today: { serve: number; maintenance: number; reserved: number; total: number };
  line: null; offered: { id: number; line: number } | null;
}
interface DecisionWordsModule {
  decisionRowLine(r: DecisionRow): { held: string | null; today: string; armedOn: string | null; offered: { text: string; id: number } | null };
  rowAnswerOf(body: unknown): { side: RowSide; heldWhy: string | null | undefined; offRefused: boolean; cause: string | null } | null;
  withRowAnswer(view: { rows: readonly DecisionRow[] }, id: string, a: { side: RowSide; heldWhy: string | null | undefined }): { rows: readonly DecisionRow[] };
  ceilingOf(text: string): number | null;
}

const API_ERROR = path.join(ROOT, 'pwa/src/lib/apiError.ts');
export function nameListCases(m: NameListModule): Record<string, SuiteCase> {
  return {
    'a plain line is part, a mode word in front sets the mode, and blank lines are skipped with their numbers kept': () => {
      expect(m.nameListRowsOf('zz-alpha\n\nexact: zq-bravo-x9')).toEqual({
        ok: true, rows: [{ text: 'zz-alpha', mode: 'part' }, { text: 'zq-bravo-x9', mode: 'exact' }], lines: [1, 3],
      });
    },
    'text with no name in it is refused empty, never zero rows': () => {
      expect(m.nameListRowsOf('')).toEqual({ ok: false, why: 'empty' });
      expect(m.nameListRowsOf('\n \n')).toEqual({ ok: false, why: 'empty' });
    },
    'a word before the colon that is no mode is refused with its line': () => {
      expect(m.nameListRowsOf('zz-alpha\nexat: zq-bravo-x9')).toEqual({ ok: false, why: 'mode', line: 2 });
    },
    'a refused row is worded by the line it came from': async () => {
      const { ApiError } = (await import(API_ERROR)) as ApiErrorModule;
      const err = new ApiError(400, { ok: false, error: 'bad-request', detail: 'row 1', row: 1, reason: 'length' });
      expect(m.nameListRefusalText(err, [1, 3], () => 'otherwise')).toBe(`Line 3: ${m.NAME_LIST_ROW_TEXT['length']}`);
    },
    // Review 4139 A2: the box keeps the names only to be edited, a refused row or a refused cap; a 401 and any other word empty it.
    'the names stay only for a refused row or cap, never after a 401 or another word': async () => {
      const { ApiError } = (await import(API_ERROR)) as ApiErrorModule;
      expect(m.nameListKeepsText(new ApiError(400, { ok: false, error: 'bad-request', row: 0, reason: 'length' }))).toBe(true);
      expect(m.nameListKeepsText(new ApiError(400, { ok: false, error: 'bad-request', detail: 'at most 500 rows' }))).toBe(true);
      expect(m.nameListKeepsText(new ApiError(413, { ok: false, error: 'oversize' }))).toBe(true);
      expect(m.nameListKeepsText(new ApiError(401, { ok: false, error: 'bad-request' }))).toBe(false);
      expect(m.nameListKeepsText(new ApiError(500, { ok: false, error: 'write-failed' }))).toBe(false);
    },
  };
}

const SIDE: RowSide = { mode: 'armed', ceiling: 300, armedLine: { id: 5, line: 0.8 }, held: false };
const decisionRow = (over: Partial<DecisionRow> = {}): DecisionRow => ({
  id: 'scope.widens', side: SIDE, heldWhy: null, direction: 'gate', privateState: false,
  today: { serve: 2, maintenance: 1, reserved: 0, total: 3 }, line: null, offered: null, ...over,
});
export function decisionWordsCases(m: DecisionWordsModule): Record<string, SuiteCase> {
  return {
    'a row that is not held says nothing of a hold; a held one names its cause': () => {
      expect(m.decisionRowLine(decisionRow({ heldWhy: 'drift' })).held).toBeNull();
      expect(m.decisionRowLine(decisionRow({ side: { ...SIDE, held: true }, heldWhy: 'no-key' })).held).toBe('Held: the key was removed. Resume to turn it on again.');
    },
    "today's calls are of the row's own ceiling": () => {
      expect(m.decisionRowLine(decisionRow()).today).toBe('Today: 3 of 300 calls.');
    },
    'an armed gate names its own line, offered a newer one or not': () => {
      expect(m.decisionRowLine(decisionRow()).armedOn).toBe('Armed on line 80% (#5).');
      expect(m.decisionRowLine(decisionRow({ offered: { id: 7, line: 0.9 } })).armedOn).toBe('Armed on line 80% (#5).');
    },
    'an off the journal refused is read as held, not off': () => {
      expect(m.rowAnswerOf({ ok: true, side: { ...SIDE, held: true }, offRefused: true, cause: 'x' })?.offRefused).toBe(true);
      expect(m.rowAnswerOf({ ok: true, side: SIDE })?.offRefused).toBe(false);
    },
    // Review 4139 A5: a row's answer is installed in the view, its held cause only when the answer says one.
    "a row's answer installs its side in its row only, and its held cause when it says one": () => {
      const off: RowSide = { ...SIDE, mode: 'off', armedLine: null };
      const view = { rows: [decisionRow({ heldWhy: 'drift' }), decisionRow({ id: 'programme.pick' })] };
      expect(m.rowAnswerOf({ ok: true, side: off, heldWhy: 'canary' })?.heldWhy).toBe('canary');
      expect(m.rowAnswerOf({ ok: true, side: off })?.heldWhy).toBeUndefined();
      const kept = m.withRowAnswer(view, 'scope.widens', { side: off, heldWhy: undefined });
      expect(kept.rows[0]!.side).toEqual(off);
      expect(kept.rows[0]!.heldWhy).toBe('drift');
      expect(kept.rows[1]!.side).toEqual(SIDE);
      expect(m.withRowAnswer(view, 'scope.widens', { side: off, heldWhy: null }).rows[0]!.heldWhy).toBeNull();
    },
    'the ceiling field sends a whole number only': () => {
      expect(m.ceilingOf('600')).toBe(600);
      expect(m.ceilingOf('6.5')).toBeNull();
      expect(m.ceilingOf('')).toBeNull();
    },
  };
}

const NAME_LIST = path.join(ROOT, 'pwa/src/overlord/nameListWords.ts');
const DECISION_WORDS = path.join(ROOT, 'pwa/src/overlord/decisionModelWords.ts');
const NAME_LIST_SET: MutantSet<NameListModule> = {
  modulePath: NAME_LIST,
  mutants: [
    // The plan's W1: a line with no mode read as `exact`.
    { id: 'N1', old: 'rows.push({ text: line, mode: DEFAULT_MODE })', new: "rows.push({ text: line, mode: 'exact' })" },
    // The plan's W4: empty text answers zero rows.
    { id: 'N2', old: "return rows.length === 0 ? { ok: false, why: 'empty' } : { ok: true, rows, lines };", new: 'return { ok: true, rows, lines };' },
    { id: 'N3', old: "    if (line === '') continue;\n", new: '' },
    { id: 'N4', old: "if (!isMode(word)) return { ok: false, why: 'mode', line: i + 1 };", new: '' },
    { id: 'N5', old: 'const line = lines[body.row];', new: 'const line = body.row + 1;' },
    // Review 4139 A2: a 401 keeps the names; the refused row's and the caps' words empty them; any word keeps them.
    { id: 'N6', old: "err.status === 401 || !isObj(err.body)", new: '!isObj(err.body)' },
    { id: 'N7', old: "new Set(['bad-request', 'oversize'])", new: 'new Set<string>([])' },
    { id: 'N8', old: "return typeof err.body.error === 'string' && KEEP_WORDS.has(err.body.error);", new: 'return true;' },
  ],
  suite: nameListCases,
};
const DECISION_WORDS_SET: MutantSet<DecisionWordsModule> = {
  modulePath: DECISION_WORDS,
  mutants: [
    { id: 'DW1', old: 'held: r.side.held ? ', new: 'held: true ? ' },
    { id: 'DW2', old: 'of ${r.side.ceiling} calls', new: 'of ${r.today.total} calls' },
    { id: 'DW3', old: 'armedOn: r.side.armedLine === null ? null', new: 'armedOn: r.offered === null ? null' },
    { id: 'DW4', old: 'const offRefused = body.offRefused === true;', new: 'const offRefused = false;' },
    { id: 'DW5', old: '/^\\d{1,9}$/', new: '/^[\\d.]{1,9}$/' },
    // Review 4139 A5: the answer installed in every row, its silence read as "not held", and the side left as it was.
    { id: 'DW6', old: 'r.id !== id ? r :', new: 'false ? r :' },
    { id: 'DW7', old: 'a.heldWhy === undefined ? r.heldWhy : a.heldWhy', new: 'a.heldWhy ?? null' },
    { id: 'DW8', old: '{ ...r, side: a.side, heldWhy:', new: '{ ...r, side: r.side, heldWhy:' },
  ],
  suite: decisionWordsCases,
};

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const HOME_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'pwa/src/overlord/homePlace.ts#designationStateOf': DESIGNATION_SET as MutantSet<never>,
  'pwa/src/overlord/homePlace.ts#homePlace': HOME_SET as MutantSet<never>,
  'pwa/src/overlord/homePlace.ts#homeSettled': SETTLED_SET as MutantSet<never>,
  'pwa/src/overlord/homePlace.ts#capReadOf': CAP_READ_SET as MutantSet<never>,
  'pwa/src/overlord/homePlace.ts#rungReadOf': RUNG_READ_SET as MutantSet<never>,
  'pwa/src/overlord/homePlace.ts#designationWordOf': PLACE_WORD_SET as MutantSet<never>,
  'pwa/src/overlord/readOutcome.ts#nextReadState': NEXT_READ_SET as MutantSet<never>,
  'pwa/src/overlord/readOutcome.ts#readFailed': READ_FAILED_SET as MutantSet<never>,
  'pwa/src/lib/places.ts#placesFor': PLACES_SET as MutantSet<never>,
  'pwa/src/lib/places.ts#deskPlacesFor': DESK_SET as MutantSet<never>,
  'pwa/src/lib/places.ts#phoneDoorsFit': PHONE_SET as MutantSet<never>,
  'pwa/src/overlord/sinceWords.ts#sinceLines': SINCE_SET as MutantSet<never>,
  'pwa/src/overlord/nameListWords.ts#nameListRowsOf': NAME_LIST_SET as MutantSet<never>,
  'pwa/src/overlord/decisionModelWords.ts#decisionRowLine': DECISION_WORDS_SET as MutantSet<never>,
};
