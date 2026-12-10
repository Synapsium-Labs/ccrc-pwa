// The console's home, decided once (Overlord W1 home, Task 1; spec 2026-11-09 §4, C8, R9): L1, pure. No store, no DOM, no
// clock and no `lib/api.ts`; it imports types only, so the server's mutation sets can load it by path (`homeSets.ts`).
//
// THREE ANSWERS, EACH FROM ONE READ OF THE STORE (`stores/overlord.ts`):
// - `overlordShown`: the server advertises `overlord-v1` (index question 33, ruled F4). Without the word nothing of the
//   Overlord's is drawn: no door, no palette row, no Start, no Settings section, and the home is the Fleet.
// - `designationStateOf`: the designation read, narrowed to five kinds. An older server's 404 (`absent`) is `none`, "this
//   server has no Overlord", never `unmeasured`; a read that failed with no answer before it is `unmeasured`, never a value.
// - `homePlace`: where `/` lands. The Overlord place while one is designated and the operator's rung is not `off`, and the
//   Fleet otherwise. A designated Overlord whose rung cannot be read is still the home: Pause and the ladder's controls live
//   on the place, so sending the operator to the Fleet would hide the brake (plan question 3, ruled F11).
//
// - `consentHomeOf`: the start consent (§3.2.1, C84), read from the designation answer's `consent` field (auto-start PR 4). With
//   the consent on, nothing bound and the rung not `off`, the home is the Throne Room too, so the operator sees why there is no
//   Overlord yet (§4, "While it starts"). `unconfirmed` reads as on: the consent is on by default and only waits for its confirm,
//   which is drawn on the Throne Room. `unmeasured` and an older server's no answer (`not-served`) keep today's answers.
//   A designation that cannot be read still goes to the Fleet. The door and `homeSettled`'s wait read the same word (F7).
//
// THE RULES ARE TABLES (`HOME_TABLE`, `HOME_TABLE_CONSENT_ON`, `OVERLORD_DOOR`, `CONSENT_ON_DOOR`, the two ladder-wait tables),
// read by the function and by the tests alike, so a new designation kind or rung class without a row is a compile error here
// and a red totality case there.
import type { ServerCap } from '../../../shared/api';
import type { ConsentAnswer } from '../../../shared/overlord-consent';
import type { DesignationView } from '../../../shared/overlord-designation';
import type { ReadState } from './readState';

/** The server capability word that draws the Overlord (plan question 9), typed against the server's one word list
 *  (`SERVER_CAP_MAP`'s keys, through a type-only import): a change that drops the word from the map makes this line a compile
 *  error, so the console's constant goes with the word (the overlord-v1 plan, question 6). */
export const OVERLORD_CAP: ServerCap = 'overlord-v1';

/** What the console knows of the designation, from one read. */
export type DesignationState =
  | { readonly kind: 'unmeasured'; readonly why: string }          // loading, 401, 5xx, timeout, network
  | { readonly kind: 'none' }                                     // no row, a retired row, or an older server (absent)
  | { readonly kind: 'failed-start'; readonly outcome: string }   // no binding, and the last attempt failed (§5.2)
  | { readonly kind: 'pending'; readonly sessionId: string }      // a designate or rebind awaiting its start
  | { readonly kind: 'bound'; readonly sessionId: string };

/** The ladder's `operatorRung`, or that it could not be read. */
export type RungRead = { readonly kind: 'unmeasured' } | { readonly kind: 'rung'; readonly rung: string };
/** The server's capability words (`GET /health`'s `caps`), or that they could not be read. */
export type CapRead = { readonly kind: 'unmeasured' } | { readonly kind: 'caps'; readonly caps: readonly string[] };

/** How the home reads the start consent: `on` (a confirmed `on`, or `unconfirmed`, which only waits for its confirm), `off`,
 *  `unmeasured` (a read that failed, never folded into on or off), and `not-served` (an older server sends no `consent`). */
export type ConsentHome = 'on' | 'off' | 'unmeasured' | 'not-served';

const CONSENT_HOME_BY_WORD: Readonly<Record<ConsentAnswer['read']['word'], ConsentHome>> = {
  on: 'on', unconfirmed: 'on', off: 'off', unmeasured: 'unmeasured',
};
export function consentHomeOf(answer: ConsentAnswer | undefined): ConsentHome {
  return answer === undefined ? 'not-served' : CONSENT_HOME_BY_WORD[answer.read.word];
}

export type HomeAnswer =
  | { readonly place: 'overlord'; readonly why: 'designated' | 'rung-unmeasured' | 'start-consent' }
  | { readonly place: 'fleet'; readonly why: 'not-advertised' | 'none' | 'failed-start' | 'designation-unmeasured' | 'rung-off' };

/** True only for an answered read that names `OVERLORD_CAP`. */
export function overlordShown(caps: CapRead): boolean {
  return caps.kind === 'caps' && caps.caps.includes(OVERLORD_CAP);
}

/** The designation read, narrowed (plan Task 1's first table). A stale read keeps its last answer's state. */
export function designationStateOf(read: ReadState<DesignationView | null>): DesignationState {
  if (read.state === 'loading') return { kind: 'unmeasured', why: 'loading' };
  if (read.state === 'unmeasured') return { kind: 'unmeasured', why: read.error };
  if (read.state === 'absent') return { kind: 'none' };
  const row = read.value;
  if (row === null) return { kind: 'none' };
  if (row.bound !== null) return { kind: 'bound', sessionId: row.bound.sessionId };
  if (row.pending !== null) return { kind: 'pending', sessionId: row.pending.sessionId };
  // Designation's `goLive` clears the last attempt with the pending slot (slug `golive-clears-last-attempt`), so a last
  // attempt that stands is a failure that stands, unless the operator retired it.
  if (row.lastAttempt !== null && row.lastAttempt.outcome !== 'retired') return { kind: 'failed-start', outcome: row.lastAttempt.outcome };
  return { kind: 'none' };
}

/** How the home reads a rung: `off` sends it to the Fleet, an unread rung keeps the place, any other word is a rung. */
export type RungClass = 'off' | 'unmeasured' | 'other';
export function rungClassOf(rung: RungRead): RungClass {
  if (rung.kind === 'unmeasured') return 'unmeasured';
  return rung.rung === 'off' ? 'off' : 'other';
}

const FLEET = (why: Extract<HomeAnswer, { place: 'fleet' }>['why']): HomeAnswer => ({ place: 'fleet', why });
const DESIGNATED: Readonly<Record<RungClass, HomeAnswer>> = {
  off: FLEET('rung-off'),
  unmeasured: { place: 'overlord', why: 'rung-unmeasured' },
  other: { place: 'overlord', why: 'designated' },
};
const ALWAYS = (a: HomeAnswer): Readonly<Record<RungClass, HomeAnswer>> => ({ off: a, unmeasured: a, other: a });

/** The home while the server advertises `overlord-v1` (plan Task 1's second table): one row per designation kind, one cell
 *  per rung class. */
export const HOME_TABLE: Readonly<Record<DesignationState['kind'], Readonly<Record<RungClass, HomeAnswer>>>> = {
  bound: DESIGNATED,
  pending: DESIGNATED,
  'failed-start': ALWAYS(FLEET('failed-start')),
  none: ALWAYS(FLEET('none')),
  unmeasured: ALWAYS(FLEET('designation-unmeasured')),
};

/** With the consent on, nothing bound or starting (`none`, `failed-start`) is the Throne Room, which says what the start waits on
 *  (why `start-consent`), unless the rung is `off`, which sends it to the Fleet as it does a designated one. Every other kind is
 *  its `HOME_TABLE` row: an unreadable designation still goes to the Fleet. */
const START_CONSENT = (): Readonly<Record<RungClass, HomeAnswer>> => ({
  off: FLEET('rung-off'),
  unmeasured: { place: 'overlord', why: 'start-consent' },
  other: { place: 'overlord', why: 'start-consent' },
});
export const HOME_TABLE_CONSENT_ON: Readonly<Record<DesignationState['kind'], Readonly<Record<RungClass, HomeAnswer>>>> = {
  ...HOME_TABLE,
  'failed-start': START_CONSENT(),
  none: START_CONSENT(),
};

/** The home without the word: the Fleet, whatever the designation reads. */
export const NOT_ADVERTISED: HomeAnswer = FLEET('not-advertised');

/** Where `/` lands. */
export function homePlace(caps: CapRead, d: DesignationState, rung: RungRead, consent: ConsentHome): HomeAnswer {
  if (!overlordShown(caps)) return NOT_ADVERTISED;
  const table = consent === 'on' ? HOME_TABLE_CONSENT_ON : HOME_TABLE;
  return table[d.kind][rungClassOf(rung)];
}

/** The caps read as the home reads it: an answer (or a stale one) is its words, anything else is unmeasured. */
export function capReadOf(read: ReadState<readonly string[]>): CapRead {
  return read.state === 'answered' || read.state === 'stale' ? { kind: 'caps', caps: read.value } : { kind: 'unmeasured' };
}

/** The ladder read as the home reads it: the operator's rung from an answer (or a stale one), and otherwise unmeasured. An
 *  older server with no ladder (`absent`) is unmeasured too: the rung is not known, and the place keeps the brake. */
export function rungReadOf(read: ReadState<{ readonly operatorRung: string }>): RungRead {
  return read.state === 'answered' || read.state === 'stale' ? { kind: 'rung', rung: read.value.operatorRung } : { kind: 'unmeasured' };
}

/** Whether the home is decided, so `/` may replace itself: no read the answer depends on is still loading. The caps decide
 *  first; with the word, the designation; for a designated Overlord, the ladder (its `off` sends the home to the Fleet). A
 *  failed read is decided (it answers the Fleet, or the place for an unread rung); only `loading` waits. */
export function homeSettled(
  caps: ReadState<readonly string[]>, designation: ReadState<DesignationView | null>, ladder: ReadState<unknown>,
  consent: ConsentHome,
): boolean {
  if (caps.state === 'loading') return false;
  if (!overlordShown(capReadOf(caps))) return true;
  if (designation.state === 'loading') return false;
  const d = designationStateOf(designation);
  const waits = consent === 'on' ? LADDER_WAITS_CONSENT_ON : LADDER_WAITS;
  return !(waits[d.kind] && ladder.state === 'loading');
}

/** Whether the home depends on the ladder for a designation kind, so `homeSettled` waits for it: a designated Overlord's `off`
 *  rung sends it to the Fleet. With the consent on, `none` and `failed-start` depend on it too (F7): their `off` rung sends the
 *  Throne Room's home to the Fleet. */
export const LADDER_WAITS: Readonly<Record<DesignationState['kind'], boolean>> = {
  bound: true, pending: true, 'failed-start': false, none: false, unmeasured: false,
};
export const LADDER_WAITS_CONSENT_ON: Readonly<Record<DesignationState['kind'], boolean>> = {
  ...LADDER_WAITS, 'failed-start': true, none: true,
};

/** Whether the Overlord's door is drawn for a designation kind (spec §4: "while one is designated, and while a failed first
 *  start stands"). Read by `overlordDoorOf`, beside the consent. */
export const OVERLORD_DOOR: Readonly<Record<DesignationState['kind'], boolean>> = {
  bound: true,
  pending: true,
  'failed-start': true,
  none: false,
  unmeasured: false,
};
/** The door with the consent on: the places list draws it with nothing bound too (§4, "Its door"), and an unreadable
 *  designation still draws none. */
export const CONSENT_ON_DOOR: Readonly<Record<DesignationState['kind'], boolean>> = { ...OVERLORD_DOOR, none: true };

/** Whether the Overlord's door is drawn: the one decider `placesFor` and `deskPlacesFor` read. */
export function overlordDoorOf(d: DesignationState, consent: ConsentHome): boolean {
  return (consent === 'on' ? CONSENT_ON_DOOR : OVERLORD_DOOR)[d.kind];
}

/** The place's state word for a designation kind (PR A draws the place as its heading and this word; PR B the whole place). */
export const DESIGNATION_WORDS: Readonly<Record<DesignationState['kind'], string>> = {
  bound: 'The Overlord is running.',
  pending: 'The Overlord is starting.',
  'failed-start': 'The last start failed.',
  none: 'No Overlord is designated.',
  unmeasured: 'The designation could not be read.',
};

/** What the place says while the designation read is still in flight. */
export const DESIGNATION_LOADING_WORD = 'Loading…';

/** The place's state word for the designation read itself (review 3319 A3): a read still in flight says so, and only a read
 *  that failed says it could not be read. Every answered or stale read takes its kind's word (`DESIGNATION_WORDS`). */
export function designationWordOf(read: ReadState<DesignationView | null>): string {
  return read.state === 'loading' ? DESIGNATION_LOADING_WORD : DESIGNATION_WORDS[designationStateOf(read).kind];
}
