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
import { CONSENT_LANES, type ConsentAnswer, type ConsentLane, type ConsentReadWord, type ConsentValuesWire } from '../../../shared/overlord-consent';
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
const WEEK_MS = 7 * DAY_MS;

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

/** The key of the ISO week after the one `now` is in, rolling over the year. */
export function nextIsoWeek(now: number): string {
  return isoWeekOf(now + WEEK_MS);
}

// ── The baseline wait ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The Shadow lanes card's read as the line takes it: not read yet or failed (`unread`, never folded into a wait), or its view. */
export type LaneArmRead = { readonly kind: 'unread' } | { readonly kind: 'read'; readonly view: LaneArmView };

/** Why and how long the start waits for the replay quiz's first baseline. Null from `baselineWaitOf` means no wait: it is recorded. */
export type BaselineWait =
  | { readonly kind: 'unread' }
  | { readonly kind: 'narrow'; readonly lane: ConsentLane }
  | { readonly kind: 'hand-run'; readonly runId: number }
  | { readonly kind: 'stopped'; readonly word: string }
  | { readonly kind: 'next-week'; readonly week: string }
  | { readonly kind: 'slot'; readonly at: number };

const STOP_OUTCOMES: Readonly<Record<string, true>> = { waiting: true, refused: true, failed: true };

/** The baseline wait, one answer, first match (C85): nothing when the baseline is recorded; `unread` when it or the view cannot
 *  be read; `narrow` naming the first of the three consent lanes that reads live (the quiz runs only with all three in shadow);
 *  `hand-run` naming the oldest pending run, which waits for the operator's confirm; `stopped` with the week's stop word when the
 *  last tick waits, was refused or failed; `next-week` when this ISO week's tick is done and ok with no baseline (a week that
 *  confirmed as a non-baseline runs nothing more); else `slot`, the timer's next one. */
export function baselineWaitOf(laneArm: LaneArmRead, now: number): BaselineWait | null {
  if (laneArm.kind === 'unread') return { kind: 'unread' };
  const q = laneArm.view.quizBaseline;
  if (q === undefined) return { kind: 'unread' };
  if (q.baseline.state === 'recorded') return null;
  if (q.baseline.state === 'unreadable') return { kind: 'unread' };
  const live = CONSENT_LANES.find((lane) => laneArm.view.lanes.some((r) => r.lane === lane && r.live));
  if (live !== undefined) return { kind: 'narrow', lane: live };
  if (q.pending.ok && q.pending.runs.length > 0) {
    const oldest = q.pending.runs.reduce((a, b) => (b.recordedAt < a.recordedAt || (b.recordedAt === a.recordedAt && b.id < a.id) ? b : a));
    return { kind: 'hand-run', runId: oldest.id };
  }
  const tick = q.unattended;
  if (tick !== undefined && tick.state === 'reported') {
    if (STOP_OUTCOMES[tick.outcome] === true) return { kind: 'stopped', word: tick.word ?? tick.outcome };
    if (tick.act === 'done' && tick.outcome === 'ok' && tick.week === isoWeekOf(now)) return { kind: 'next-week', week: nextIsoWeek(now) };
  }
  return { kind: 'slot', at: nextQuizSlot(now) };
}

/** The wait's sentence, as the confirm, the prompt and the line say it. */
export function baselineWaitText(w: BaselineWait): string {
  switch (w.kind) {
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

/** The Throne Room's one-time prompt (C84): drawn while the consent reads `unconfirmed` and the server advertises the Overlord. */
export function consentPromptShown(consent: ConsentAnswer | undefined, caps: CapRead): boolean {
  return overlordShown(caps) && isUnconfirmed(consent);
}

/** The sign-in posture as the card reads it (`GET /api/auth/status`, a subset of `Partial<AuthStatus>`). */
export interface ConsentSignIn { readonly mode?: string; readonly passkeysEnrolled?: number }
/** The passkey list's read, as far as the rule looks (a subset of Settings' `PasskeysRead`). */
export type ConsentPasskeys =
  | { readonly kind: 'read'; readonly list: { readonly credentials: readonly unknown[] } }
  | { readonly kind: 'unasked' | 'pending' | 'failed' };

/** The console's armed sign-in modes (`passphrase`, and `locked-out` while the limiter's window is closed). */
const ARMED_SIGN_IN: Readonly<Record<string, true>> = { passphrase: true, 'locked-out': true };

/** The confirm beside the first passkey (Settings › Security, open choice 3): sign-in armed, at least one passkey known from the
 *  status count or the list, the consent `unconfirmed`, and the Overlord advertised. */
export function consentPasskeyShown(
  consent: ConsentAnswer | undefined, signIn: ConsentSignIn, passkeys: ConsentPasskeys, caps: CapRead,
): boolean {
  if (!overlordShown(caps) || !isUnconfirmed(consent)) return false;
  if (signIn.mode === undefined || ARMED_SIGN_IN[signIn.mode] !== true) return false;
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

/** The row, or null for an older server that serves no `consent` (no row is drawn). */
export function consentRowOf(consent: ConsentAnswer | undefined): ConsentRow | null {
  if (consent === undefined) return null;
  const r = consent.read;
  switch (r.word) {
    case 'on': return { word: 'on', values: r.values, switchOffered: true };
    case 'off': return { word: 'off', values: r.values, switchOffered: true };
    case 'unconfirmed': return { word: 'unconfirmed', values: r.why === 'held' ? r.values : null, switchOffered: true };
    case 'unmeasured': return { word: 'unmeasured', values: null, switchOffered: false };
  }
}
