// The start consent's words and draw rules (Overlord spec §3.2.1, C84 and C85; auto-start PR 4, Task 6): L1, pure. No store, no
// DOM, no clock (`now` is the caller's) and no `lib/api.ts`; it imports types and L0 `shared/` values only, so the server's
// mutation sets can load it by path (`startLineSets.ts`).
//
// WHAT IT HOLDS:
// - each consent lane's full effect, word for word from C85, and the confirm's and the row's fixed words;
// - `baselineWaitOf`: how long the start lane waits for the replay quiz's first baseline and why, from the Shadow lanes card's
//   own read, one answer, first match (spec C85, "How long it waits, stated to the operator"), and its sentences;
// - `nextQuizSlot` and `nextIsoWeek`: the timer's next slot and the runner's next week key, both in UTC;
// - the three draw rules: the Throne Room's one-time prompt, the confirm beside the first passkey, and the Its session card's row.
import {
  CONSENT_LANES, type ConsentAnswer, type ConsentLane, type ConsentReadWord, type ConsentStartsWith, type ConsentValuesWire,
  type StartNowConsent,
} from '../../../shared/overlord-consent';
import type { AuthStatus } from '../../../shared/api';
import { QUIZ_SLOT_HOURS_UTC, QUIZ_SLOT_MINUTE, type LaneArmView } from '../../../shared/lane-arm';
import { overlordShown, type CapRead } from './homePlace';

/** Each consent lane's full effect, one sentence per entry, word for word from C85 (the lane names spelled plain): the launch
 *  profile and the `compact` ownership it takes with `continuity` live, continuity's renewals, and the anchor slot. */
export const CONSENT_LANE_EFFECT: Readonly<Record<ConsentLane, readonly string[]>> = {
  'launch-profile': [
    "launch-profile writes every session's launch profile into its route from its next launch.",
    'Auto memory is off for every role but plain, whose Settings row decides.',
    'Every long-lived role, coordinators included, gets its compaction window.',
    "With continuity also live, the launch-profile lane owns every session's compact field, and the route doors refuse it.",
  ],
  continuity: [
    'continuity renews every long-lived session through its generations, every coordinator among them.',
  ],
  'anchor-slot': [
    "anchor-slot replaces today's role card with the server's anchor in the first slot at every start of every top-level session.",
  ],
};

/** The confirm's fixed words. The button reads "Confirm", never "Start": the Throne Room draws no Start control. */
export const CONSENT_CONFIRM_WORDS = {
  title: 'Start the Overlord by itself',
  lead: 'The Overlord starts by itself once the fleet is ready for it. Confirm once, and it keeps starting without you.',
  startsWith: 'It will start with',
  classLabel: 'Model class',
  setLabel: 'Accounts it may use',
  lanesHead: 'These lanes are fleet-wide, so confirming does not arm them. Each one does this once it is live:',
  setLiveToo: 'Set these live too',
  setLiveNote: 'Nothing is armed now. Each lane goes live only after the replay quiz has made its first baseline.',
  confirm: 'Confirm',
  notByItself: 'Not by itself',
  cancel: 'Cancel',
  readingLanes: 'Reading the Shadow lanes card…',
} as const;

/** The Its session card's row words, one per read word. */
export const CONSENT_ROW_WORDS: Readonly<Record<ConsentReadWord, string>> = {
  on: 'On',
  off: 'Off',
  unconfirmed: 'Waiting for your confirm',
  unmeasured: 'Could not be read',
};

// ── The quiz's clock, in UTC ─────────────────────────────────────────────────────────────────────────────────────────────

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** The next of the weekly runner's slots strictly after `now`: four a day, at `QUIZ_SLOT_HOURS_UTC` and `QUIZ_SLOT_MINUTE` UTC,
 *  rolling over midnight. Epoch milliseconds. */
export function nextQuizSlot(now: number): number {
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  for (const hour of QUIZ_SLOT_HOURS_UTC) {
    const slot = midnight + hour * HOUR_MS + QUIZ_SLOT_MINUTE * 60_000;
    if (slot > now) return slot;
  }
  return midnight + DAY_MS + (QUIZ_SLOT_HOURS_UTC[0] ?? 0) * HOUR_MS + QUIZ_SLOT_MINUTE * 60_000;
}

/** An instant as "HH:MM UTC". */
export function utcClockOf(at: number): string {
  const d = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The ISO week of an instant, UTC, spelled `YYYY-Www` as the unattended runner spells its week keys
 *  (`deploy/history-quiz-unattended.mjs#weekKeyOf`; the ISO year is the year of the week's Thursday). */
export function isoWeekOf(at: number): string {
  const d = new Date(at);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const monday = midnight - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  const thursday = new Date(monday + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** The key of the ISO week after the one `now` is in, rolling over the year. A calendar step (the same UTC day of the next week,
 *  by `Date.UTC`'s day arithmetic), not a seven-day interval, so it adds no holder to the seven-day census
 *  (`server/test/token-shared.test.ts`). */
export function nextIsoWeek(now: number): string {
  const d = new Date(now);
  return isoWeekOf(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 7));
}

// ── The baseline wait ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The Shadow lanes card's read as the line takes it: in flight (`loading`, the first read of a key), failed (`unread`, never
 *  folded into a wait or into `loading`), or its view. */
export type LaneArmRead =
  | { readonly kind: 'loading' } | { readonly kind: 'unread' } | { readonly kind: 'read'; readonly view: LaneArmView };

/** Why and how long the start waits for the replay quiz's first baseline. Null from `baselineWaitOf` means no wait: it is recorded.
 *  `loading` is the read still in flight: nothing is said yet. */
export type BaselineWait =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unread' }
  | { readonly kind: 'narrow'; readonly lane: ConsentLane }
  | { readonly kind: 'hand-run'; readonly runId: number }
  | { readonly kind: 'stopped'; readonly word: string }
  | { readonly kind: 'next-week'; readonly week: string }
  | { readonly kind: 'slot'; readonly at: number };

/** Whether the Shadow lanes card reads `lane` live: the one test of a lane's state, which the baseline wait, the confirm's list
 *  and the start line's list all ask. */
export function laneLiveIn(view: LaneArmView, lane: ConsentLane): boolean {
  return view.lanes.some((r) => r.lane === lane && r.live);
}

const STOP_OUTCOMES: Readonly<Record<string, true>> = { waiting: true, refused: true, failed: true };

/** The baseline wait, one answer, first match (C85): nothing when the baseline is recorded; `unread` when it or the view cannot
 *  be read (the view, its baseline, its pending list, or the last tick, each a failed read and never a slot); `loading` while the
 *  card's first read is in flight; `narrow` naming the first of the three consent lanes that reads live (the quiz runs only with all three in shadow);
 *  `hand-run` naming the oldest pending run, which waits for the operator's confirm; `stopped` with the week's stop word when the
 *  last tick waits, was refused or failed; `next-week` when this ISO week's tick is done and ok with no baseline (a week that
 *  confirmed as a non-baseline runs nothing more); else `slot`, the timer's next one. */
export function baselineWaitOf(laneArm: LaneArmRead, now: number): BaselineWait | null {
  if (laneArm.kind === 'loading') return { kind: 'loading' };
  if (laneArm.kind === 'unread') return { kind: 'unread' };
  const q = laneArm.view.quizBaseline;
  if (q === undefined) return { kind: 'unread' };
  if (q.baseline.state === 'recorded') return null;
  if (q.baseline.state === 'unreadable') return { kind: 'unread' };
  const live = CONSENT_LANES.find((lane) => laneLiveIn(laneArm.view, lane));
  if (live !== undefined) return { kind: 'narrow', lane: live };
  if (!q.pending.ok) return { kind: 'unread' };
  if (q.pending.runs.length > 0) {
    const oldest = q.pending.runs.reduce((a, b) => (b.recordedAt < a.recordedAt || (b.recordedAt === a.recordedAt && b.id < a.id) ? b : a));
    return { kind: 'hand-run', runId: oldest.id };
  }
  const tick = q.unattended;
  if (tick !== undefined && tick.state === 'unreadable') return { kind: 'unread' };
  if (tick !== undefined && tick.state === 'reported') {
    if (STOP_OUTCOMES[tick.outcome] === true) return { kind: 'stopped', word: tick.word ?? tick.outcome };
    if (tick.act === 'done' && tick.outcome === 'ok' && tick.week === isoWeekOf(now)) return { kind: 'next-week', week: nextIsoWeek(now) };
  }
  return { kind: 'slot', at: nextQuizSlot(now) };
}

/** The wait's sentence, as the confirm, the prompt and the line say it. */
export function baselineWaitText(w: BaselineWait): string {
  switch (w.kind) {
    case 'loading': return '';
    case 'unread': return "The replay quiz's baseline could not be read";
    case 'narrow': return `The replay quiz can make its baseline only while all three lanes are in shadow: set ${w.lane} back to shadow`;
    case 'hand-run': return `A replay quiz run recorded by hand (#${w.runId}) waits for your confirm on the Shadow lanes card`;
    case 'stopped': return `The replay quiz's week stopped (${w.word}), so the first baseline waits`;
    case 'next-week': return `Waiting for the replay quiz's first baseline: the next run is in week ${w.week}`;
    case 'slot': return `Waiting for the replay quiz's first baseline: next slot at ${utcClockOf(w.at)}`;
  }
}

// ── The three draw rules ─────────────────────────────────────────────────────────────────────────────────────────────────

const isUnconfirmed = (consent: ConsentAnswer | undefined): boolean => consent?.read.word === 'unconfirmed';

/** The console's sign-in modes, each armed or not: a total table over `AuthStatus['mode']`, so a mode added to the wire is a compile
 *  error here until it says which. `locked-out` is armed (the limiter's window is closed, the gate stands). */
export const ARMED_SIGN_IN: Readonly<Record<AuthStatus['mode'], boolean>> = { off: false, passphrase: true, 'locked-out': true };

/** Whether the table says `mode` is armed: a mode this build does not know (or none) is not, so a rule that wants the armed
 *  posture is never met by a guess. */
function signInArmed(mode: string | undefined): boolean {
  return mode !== undefined && Object.hasOwn(ARMED_SIGN_IN, mode) && ARMED_SIGN_IN[mode as AuthStatus['mode']];
}

/** The console's sign-in as the Throne Room reads it (`GET /api/auth/status`): not read yet or failed (`unread`: the door is the
 *  authority, so a read in flight never hides what the door will decide), or the posture it said. */
export type SignInRead = { readonly kind: 'unread' } | { readonly kind: 'read'; readonly mode: AuthStatus['mode'] };

/** The Throne Room's one-time prompt (C84): drawn while the consent reads `unconfirmed`, the server advertises the Overlord and
 *  the box's sign-in is already armed (or not read yet). */
export function consentPromptShown(consent: ConsentAnswer | undefined, caps: CapRead, signIn: SignInRead): boolean {
  return overlordShown(caps) && isUnconfirmed(consent) && (signIn.kind === 'unread' || signInArmed(signIn.mode));
}

/** The sign-in posture as the card reads it (`GET /api/auth/status`, a subset of `Partial<AuthStatus>`). */
export interface ConsentSignIn { readonly mode?: string; readonly passkeysEnrolled?: number }
/** The passkey list's read, as far as the rule looks (a subset of Settings' `PasskeysRead`). */
export type ConsentPasskeys =
  | { readonly kind: 'read'; readonly list: { readonly credentials: readonly unknown[] } }
  | { readonly kind: 'unasked' | 'pending' | 'failed' };

/** The confirm beside the first passkey (Settings › Security, open choice 3): sign-in armed, at least one passkey known from the
 *  status count or the list, the consent `unconfirmed`, and the Overlord advertised. */
export function consentPasskeyShown(
  consent: ConsentAnswer | undefined, signIn: ConsentSignIn, passkeys: ConsentPasskeys, caps: CapRead,
): boolean {
  if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;
  if (!signInArmed(signIn.mode)) return false;
  const listed = passkeys.kind === 'read' && passkeys.list.credentials.length > 0;
  return listed || (signIn.passkeysEnrolled ?? 0) > 0;
}

/** The Its session card's consent row: its read word, the values the record holds (`on`, `off`, `unconfirmed` held), and whether
 *  a switch is offered, which is none for an unmeasured consent. */
export interface ConsentRow {
  readonly word: ConsentReadWord;
  readonly values: ConsentValuesWire | null;
  readonly switchOffered: boolean;
}

/** The row, or null for an older server that serves no `consent` (no row is drawn) and for a read word this build does not know
 *  (a newer server's: the wire is additive, so the row is left out rather than drawn from a guess). */
export function consentRowOf(consent: ConsentAnswer | undefined): ConsentRow | null {
  if (consent === undefined) return null;
  const r = consent.read;
  switch (r.word) {
    case 'on': return { word: 'on', values: r.values, switchOffered: true };
    case 'off': return { word: 'off', values: r.values, switchOffered: true };
    case 'unconfirmed': return { word: 'unconfirmed', values: r.why === 'held' ? r.values : null, switchOffered: true };
    case 'unmeasured': return { word: 'unmeasured', values: null, switchOffered: false };
    default: return null;
  }
}

/** The row's switch: what pressing it does. Null where none is offered (an unmeasured consent). `on` turns it off with no
 *  step-up; every other word opens the confirm. */
export type ConsentSwitch = 'turn-off' | 'turn-on';
export const CONSENT_SWITCH_WORDS: Readonly<Record<ConsentSwitch, string>> = { 'turn-off': 'Turn off', 'turn-on': 'Turn on' };
export function consentSwitchOf(row: ConsentRow): ConsentSwitch | null {
  if (!row.switchOffered) return null;
  return row.word === 'on' ? 'turn-off' : 'turn-on';
}

/** An account set as the row and the confirm say it: the pools joined, or "no pool", then ", untagged accounts" when it takes them.
 *  The one text of a set, so the row and the confirm cannot word it two ways. */
function poolSetText(p: { readonly pools: readonly string[]; readonly untagged: boolean }): string {
  return `${p.pools.length === 0 ? 'no pool' : p.pools.join(', ')}${p.untagged ? ', untagged accounts' : ''}`;
}

/** The values a record holds, as the row says them: class, set and lanes. */
export function consentValuesText(v: ConsentValuesWire): string {
  const lanes = v.lanes.length === 0 ? 'no lanes set live' : `lanes set live: ${v.lanes.join(', ')}`;
  return `${v.model}; ${poolSetText(v.accountPools)}; ${lanes}`;
}

// ── The confirm's and Start now's rules (auto-start PR 4, Tasks 9 and 11) ────────────────────────────────────────────────

/** Start now's words beside the consent (D-9292): its label, and the sentence its form says. */
export const CONSENT_START_NOW_WORDS = {
  label: 'Start now',
  alsoOn: 'Starting now also turns on "Start the Overlord by itself".',
  noAccounts: 'The accounts could not be read, so the class and set are not known yet.',
  signInOff: 'Console sign-in is off, so the consent cannot be recorded.',
  signInOffTryAgain: "Console sign-in is off, and the start's Try again needs it.",
  signInLink: 'Settings › Security',
  refused: 'Refused',
} as const;

/** What Start now's answer says of the consent it tried to record (D-9429): a sentence when the writer refused it (the start
 *  stands), none when it was recorded or the answer carried none. */
export function startNowConsentText(c: StartNowConsent | undefined): string | null {
  if (c === undefined || c.recorded) return null;
  return `The Overlord is starting, but the consent was not recorded (${c.word}: ${c.detail}). Turn it on in the row above.`;
}

/** What the operator was doing when the door refused: recording the consent (the confirm, the row, Start now) or the line's Try again. */
export type ConsentAct = 'record' | 'try-again';

/** The words a consent door's refusal is said with, per act. A table read by `Object.hasOwn`, never a comparison to a literal. */
const CONSENT_REFUSAL_SENTENCE: Readonly<Record<ConsentAct, Readonly<Record<string, string>>>> = {
  record: { 'auth-off': CONSENT_START_NOW_WORDS.signInOff },
  'try-again': { 'auth-off': CONSENT_START_NOW_WORDS.signInOffTryAgain },
};

/** A consent door's refusal in words: the sentence for a word the act's table knows (with `link` true where Settings › Security
 *  fixes it), else "Refused: <word>" (or "Refused" when the answer carried none). */
export function consentRefusalOf(word: string | null, act: ConsentAct): { readonly text: string; readonly link: boolean } {
  const sentences = CONSENT_REFUSAL_SENTENCE[act];
  if (word !== null && Object.hasOwn(sentences, word)) return { text: sentences[word]!, link: true };
  return { text: word === null ? CONSENT_START_NOW_WORDS.refused : `${CONSENT_START_NOW_WORDS.refused}: ${word}`, link: false };
}

/** The label of Start: "Start now" where the server serves the consent, else the designation's own (`fallback`). */
export function startNowLabelOf(consent: ConsentAnswer | undefined, fallback: string): string {
  return consent === undefined ? fallback : CONSENT_START_NOW_WORDS.label;
}

/** The class and set a confirm will post: the designation's `startsWith`, else the product's proposal, else none (the
 *  accounts could not be read). */
export function consentConfirmStartOf(consent: ConsentAnswer): ConsentStartsWith | null {
  if (consent.startsWith !== null) return consent.startsWith;
  return consent.proposal === null ? null : { model: consent.proposal.model, accountPools: consent.proposal.accountPools, from: 'proposal' };
}

/** The class and set a start will use, as one sentence: "It will start with: opus, pool-a, untagged accounts." */
export function consentStartsWithText(s: ConsentStartsWith): string {
  return `${CONSENT_CONFIRM_WORDS.startsWith}: ${s.model}, ${poolSetText(s.accountPools)}.`;
}

/** Whether the class picker and the set fieldset are drawn: only where they decide the start. A row that went live decides it
 *  (`row`), and the confirm then says it and posts its values. */
export function consentPickersShown(startsWith: ConsentStartsWith): boolean {
  return startsWith.from !== 'row';
}

/** The consent lanes the Shadow lanes card does not read live, in the consent's order; all three while the card is loading or
 *  unread (a lane's state cannot be vouched for). */
export function consentLanesNotLive(laneArm: LaneArmRead): readonly ConsentLane[] {
  if (laneArm.kind !== 'read') return CONSENT_LANES;
  return CONSENT_LANES.filter((lane) => !laneLiveIn(laneArm.view, lane));
}

/** The lanes a body carries, in the canonical form the door reads (`isConsentLaneList`: sorted by name, none twice): the lanes
 *  the form listed when its box is ticked, none when it is not or when it listed none. */
export function consentLanesToPost(listed: readonly ConsentLane[], ticked: boolean): readonly ConsentLane[] {
  return ticked ? [...listed].sort() : [];
}
