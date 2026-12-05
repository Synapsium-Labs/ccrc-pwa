// The Throne Room's start line (Overlord spec §4, "While it starts", and §3.2.1 C85, C86; auto-start PR 4, Task 6): L1, pure. No
// store, no DOM, no clock (`now` is the caller's) and no `lib/api.ts`; it imports types and L0 values, and `consentWords.ts`, so
// the server's mutation sets can load it by path (`startLineSets.ts`).
//
// ONE DECIDER, TWO QUESTIONS. `startLineOf` turns the start lane's cause (`ReadinessWire.start`), the designation, the consent
// and the Shadow lanes card's read into the one line under the header, or null. `startLineHoldsNotes` answers only whether the
// notes that yield to the line (`startNoteOf`, `stoppedNoteOf`: the slot holds one line, F8) step aside, from the first three, so
// they never wait on the card's read; they step aside for a moving or failed line only (D-9442). Both go through `coreLineOf`, so
// they cannot disagree.
//
// THE CAUSE HALF IS A TABLE (`START_CAUSE_LINE`, a full `Record<AutoStartCause, …>`) and so is the gate half
// (`START_GATE_PLACE`, a full `Record<AutoStartGate, …>`): a cause or a gate added to L0 is a compile error here until it has a
// row. THE LINE NEVER OFFERS A TAP THE LANE MAKES ITSELF: Try again is offered on a stop only, and not while one waits.
import type { AutoStartCause, AutoStartGate, AutoStartStop } from '../../../shared/overlord-autostart';
import type { ConsentAnswer, ConsentLane } from '../../../shared/overlord-consent';
import { CONSENT_LANES } from '../../../shared/overlord-consent';
import type { ReadinessStart, ReadinessWire } from '../../../shared/overlord-readiness';
import { armedMode } from '../../../shared/auth-modes';
import { baselineWaitOf, laneLiveIn, utcClockOf, type BaselineWait, type LaneArmRead, type SignInRead } from './consentWords';
import { ROUTES } from '../lib/routes';
import type { DesignationState } from './homePlace';
import type { ReadState } from './readState';

/** The one place that fixes a gate (C85, "a link to the one place that fixes it"). `restore` is the Confirm the restore banner on
 *  the Throne Room itself, so it carries no link. */
export type GatePlaceId = 'security' | 'restore' | 'updates' | 'shadow-lanes' | 'accounts' | 'session';
export interface GatePlace {
  /** The gate as the line names it: "Waiting on <name>". */
  readonly name: string;
  /** One plain sentence. */
  readonly sentence: string;
  readonly place: GatePlaceId;
  /** The link's words, or null where the fix is on this page. */
  readonly link: string | null;
}

/** Every gate a wait names, with its sentence and the one place that fixes it. */
export const START_GATE_PLACE: Readonly<Record<AutoStartGate, GatePlace>> = {
  'auth-off': {
    name: 'sign-in', place: 'security', link: 'Settings › Security',
    sentence: 'Console sign-in is off, and the Overlord starts only behind it.',
  },
  'insecure-origin': {
    name: 'a secure address', place: 'security', link: 'Settings › Security',
    sentence: 'The console is not served over a secure address, so its sign-in cannot be trusted.',
  },
  'authority-rolled-back': {
    name: 'the restore', place: 'restore', link: null,
    sentence: "The Overlord's records went back to an older state, and it starts only after you confirm the restore.",
  },
  'journal-unreadable': {
    name: 'the journal', place: 'restore', link: null,
    sentence: "The Overlord's authority journal cannot be read, so nothing starts until it can be.",
  },
  'capability-missing': {
    name: 'a build', place: 'updates', link: 'The Updates card',
    sentence: 'A box runs a build without a capability the start needs.',
  },
  'launch-profile-unmet': {
    name: 'the launch profile', place: 'updates', link: 'The Updates card',
    sentence: 'The boxes do not agree on the build that carries the launch profile.',
  },
  'overlord-lanes-unarmed': {
    name: 'the lanes', place: 'shadow-lanes', link: 'The Shadow lanes card in Settings › Debug',
    sentence: 'The lanes the Overlord needs are not live yet.',
  },
  'baseline-missing': {
    name: 'the baseline', place: 'shadow-lanes', link: 'The Shadow lanes card in Settings › Debug',
    sentence: 'The replay quiz has not made its first baseline, and the lanes cannot go live before it.',
  },
  'overlord-single-account': {
    name: 'a second account', place: 'accounts', link: 'The Accounts screen',
    sentence: 'Only one account is available, and the Overlord needs more than one.',
  },
  'bad-request': {
    name: 'its settings', place: 'session', link: 'The Its session card in Settings › The Overlord',
    sentence: "The Overlord's class or account set is not valid, so the start was refused.",
  },
};

/** A route's path, read from the route table (`lib/routes.ts#ROUTES`, the one spelling of every path; the plan census, D-8808,
 *  counts the literals). A missing route or a route with no path throws at load, so it is never read as "no link". */
function routePathOf(id: string): string {
  const path = ROUTES.find((r) => r.id === id)?.path;
  if (path === undefined || path === null) throw new Error(`startLine: no route path for ${id}`);
  return path;
}

/** Where each place is in the console: its route, or null for the place the line is drawn on (`restore`). The line links here,
 *  and so do the consent's refusals that Settings › Security fixes (`security`). */
export const GATE_PLACE_PATH: Readonly<Record<GatePlaceId, string | null>> = {
  security: routePathOf('settings-security'),
  restore: null,
  updates: routePathOf('settings-updates'),
  'shadow-lanes': routePathOf('settings-debug'),
  accounts: routePathOf('accounts'),
  session: routePathOf('settings-overlord'),
};

/** Whether the Throne Room needs the Shadow lanes card's read, and the key that says when to read it again: null for no read
 *  (the card is not needed), else a string that changes with the cause or gate that needs it. The read is for the confirm (the
 *  consent unconfirmed: its lanes and baseline wait) and for a wait on the baseline or on the lanes. */
export function laneArmKeyOf(consent: ConsentAnswer | undefined, start: ReadinessStart | null | undefined): string | null {
  if (consent?.read.word === 'unconfirmed') return 'confirm';
  if (start === undefined || start === null || start.cause !== 'waiting') return null;
  return start.gate === 'baseline-missing' || start.gate === 'overlord-lanes-unarmed' ? `waiting:${start.gate}` : null;
}

/** The line's fixed words beside what the deciders say. */
export const START_LINE_WORDS = {
  lanesNotLive: 'Not live yet:',
  tryAgain: 'Try again',
  trying: 'Trying…',
  tryAgainQueued: 'Your Try again is queued. The next try is made by itself.',
} as const;

/** What each stop says of itself, in the line's last sentence. */
export const START_STOP_WORDS: Readonly<Record<AutoStartStop, string>> = {
  third: 'Stopped after three failed starts in a row.',
  ceiling: 'Stopped at three failed starts in 24 hours.',
  recoveries: 'Stopped before a seventh restart or rebind in 24 hours.',
};

/** The line's kinds. */
export type StartLineKind =
  | 'confirm-once' | 'confirm-again' | 'starting' | 'waiting' | 'backing-off' | 'recovering' | 'failed' | 'could-not-start' | 'unread';

/** What each lane cause draws under a consent read of `on` (the only read that runs the lane's line): a line kind, or none
 *  (`live`). Full over the causes (F11). The lane's `unconfirmed` and `consent-off` are its last pass's, made before the consent
 *  changed, so they are stale under `on` and draw `starting` until its next pass (review 5093 C1, D-9440; over a bound Overlord
 *  no line, `coreLineOf`). `probe-due` is the lane asking the fleet box before a start. */
export const START_CAUSE_LINE: Readonly<Record<AutoStartCause, StartLineKind | null>> = {
  'consent-off': 'starting',
  unconfirmed: 'starting',
  waiting: 'waiting',
  'probe-due': 'starting',
  recovering: 'recovering',
  'backing-off': 'backing-off',
  failed: 'failed',
  unmeasured: 'unread',
  live: null,
  pending: 'starting',
};

/** One line under the header. `outcome` is the designation's last failed attempt's raw outcome (the draw words it with
 *  `attemptOutcomeText`), `until` the next try's instant. */
export type StartLine =
  | { readonly kind: 'confirm-once' }
  | { readonly kind: 'confirm-again' }
  | { readonly kind: 'starting' }
  | {
    readonly kind: 'waiting'; readonly gate: AutoStartGate; readonly place: GatePlaceId; readonly sentence: string;
    readonly link: string | null;
    /** On `baseline-missing`: why and how long, or null once the baseline is recorded. Null on every other gate. */
    readonly baselineWait: BaselineWait | null;
    /** On `overlord-lanes-unarmed`: the ticked lanes that are not live, or null when not measured (the card unread) and on every
     *  other gate. */
    readonly lanes: readonly ConsentLane[] | null;
  }
  | { readonly kind: 'backing-off'; readonly outcome: string | null; readonly until: number | null }
  | { readonly kind: 'recovering'; readonly recoveries: number | null }
  | {
    readonly kind: 'failed'; readonly stop: AutoStartStop | null; readonly outcome: string | null;
    /** Offered: no Try again waits for the lane to consume. */
    readonly tryAgain: boolean;
    /** The operator's Try again is already queued; the lane makes the next try itself. */
    readonly tryAgainQueued: boolean;
  }
  | { readonly kind: 'could-not-start'; readonly outcome: string | null }
  | { readonly kind: 'unread' };

/** The line before the card's read joins it: the waiting arm carries its gate only. */
type CoreLine = Exclude<StartLine, { kind: 'waiting' }> | { readonly kind: 'waiting'; readonly gate: AutoStartGate };

const outcomeOf = (d: DesignationState): string | null => (d.kind === 'failed-start' ? d.outcome : null);

/** Why the designation read served no consent, where that is a refusal the line can speak to: `auth-off` (the account gate
 *  refuses the read while sign-in is dark), or null for none (an answer, a read in flight, an older server, any other failure).
 *  Kept apart from the consent itself, which stays "not served" (review 5093 C2, D-9441). */
export type ConsentRefusal = 'auth-off' | null;

/** The line from the consent, the designation, the lane's cause and the console's sign-in alone; null for no line.
 *  With the designation read refused `auth-off` no consent is served, so the line is the readiness read's own (that read has no
 *  account gate): its wait on `auth-off`, and the lane's `unconfirmed` as the same wait, since the confirm needs sign-in; any other
 *  cause draws nothing (D-9441).
 *  An `unconfirmed` consent draws NO line for a bound Overlord (its body lives, and the prompt still confirms: that is
 *  `consentPromptShown`'s), so the stopped note says a dead body. Otherwise, with sign-in read off, it is a wait on the `auth-off`
 *  gate rather than a confirm the door would refuse; sign-in unread or armed, it is the confirm. */
function coreLineOf(
  consent: ConsentAnswer | undefined, refused: ConsentRefusal, d: DesignationState, start: ReadinessStart | null | undefined,
  signIn: SignInRead,
): CoreLine | null {
  if (consent === undefined) {
    if (refused !== 'auth-off' || start === undefined || start === null) return null;
    const waitsOnSignIn = (start.cause === 'waiting' && start.gate === 'auth-off') || start.cause === 'unconfirmed';
    return waitsOnSignIn ? { kind: 'waiting', gate: 'auth-off' } : null;
  }
  const read = consent.read;
  if (read.word === 'unmeasured') return { kind: 'unread' };
  if (read.word === 'unconfirmed') {
    if (d.kind === 'bound') return null;
    if (signIn.kind === 'read' && !armedMode(signIn.mode)) return { kind: 'waiting', gate: 'auth-off' };
    return { kind: read.why === 'held' ? 'confirm-again' : 'confirm-once' };
  }
  // Only `on` runs the lane's line: `off` draws none, and so does a word this build does not know (a newer server's).
  if (read.word !== 'on') return null;
  if (d.kind === 'pending') return { kind: 'starting' };
  if (start === undefined || start === null) return d.kind === 'failed-start' ? { kind: 'could-not-start', outcome: d.outcome } : null;
  const kind = START_CAUSE_LINE[start.cause];
  if (kind === null) return null;
  if (start.cause === 'unmeasured') return { kind: 'unread' };
  // The lane's stale cause (D-9440) over a bound Overlord: its body lives, and the lane's next pass reads it live.
  if ((start.cause === 'unconfirmed' || start.cause === 'consent-off') && d.kind === 'bound') return null;
  switch (kind) {
    case 'starting': return { kind };
    case 'waiting': return start.gate === null ? { kind: 'unread' } : { kind, gate: start.gate };
    case 'backing-off': return { kind, outcome: outcomeOf(d), until: start.until };
    case 'recovering': return { kind, recoveries: start.recoveries ?? null };
    case 'failed':
      return { kind, stop: start.stop, outcome: outcomeOf(d), tryAgain: !read.tryAgainPending, tryAgainQueued: read.tryAgainPending };
    default: return { kind: 'unread' };
  }
}

/** The lane's cause from the readiness read: its value while answered or stale, and otherwise undefined (not served: a read in
 *  flight, a failed one, an older server's). A served `start: null` stays null. */
export function startOfReadiness(read: ReadState<ReadinessWire>): ReadinessStart | null | undefined {
  return read.state === 'answered' || read.state === 'stale' ? read.value.start : undefined;
}

/** The lines the stopped note and the start note step aside for (F8: the slot holds one line): those that say the lane is moving
 *  or has failed. `could-not-start` says the start note's own words. An `unread`, a `waiting` or a confirm line leaves the notes
 *  drawn, so a bound, dead Overlord still says "It has stopped" beside a consent that cannot be read (review 5093 F4, D-9442). */
const HOLDS_NOTES: Readonly<Record<StartLineKind, boolean>> = {
  starting: true, recovering: true, 'backing-off': true, failed: true, 'could-not-start': true,
  unread: false, waiting: false, 'confirm-once': false, 'confirm-again': false,
};

/** Whether the notes that yield to the line step aside (`HOLDS_NOTES`). Independent of the Shadow lanes card's read. */
export function startLineHoldsNotes(
  consent: ConsentAnswer | undefined, refused: ConsentRefusal, designation: DesignationState, start: ReadinessStart | null | undefined,
  signIn: SignInRead,
): boolean {
  const core = coreLineOf(consent, refused, designation, start, signIn);
  return core !== null && HOLDS_NOTES[core.kind];
}

export interface StartLineInput {
  readonly consent: ConsentAnswer | undefined;
  /** Why no consent was served, where the line can speak to it (`ConsentRefusal`). */
  readonly refused: ConsentRefusal;
  readonly designation: DesignationState;
  readonly start: ReadinessStart | null | undefined;
  readonly laneArm: LaneArmRead;
  readonly signIn: SignInRead;
  readonly now: number;
}

/** The ticked lanes the card does not read live: those the consent carries, minus the rows that read live. Null when the card
 *  was not read (loading or failed), since a lane's state cannot be vouched for. */
function lanesNotLiveOf(consent: ConsentAnswer | undefined, laneArm: LaneArmRead): readonly ConsentLane[] | null {
  if (laneArm.kind !== 'read') return null;
  const read = consent?.read;
  const ticked: readonly ConsentLane[] = read !== undefined && read.word === 'on' ? read.values.lanes : [];
  return CONSENT_LANES.filter((lane) => ticked.includes(lane) && !laneLiveIn(laneArm.view, lane));
}

/** The one line under the header, or null (§4). */
export function startLineOf(input: StartLineInput): StartLine | null {
  const core = coreLineOf(input.consent, input.refused, input.designation, input.start, input.signIn);
  if (core === null) return null;
  if (core.kind !== 'waiting') return core;
  const place = START_GATE_PLACE[core.gate];
  return {
    kind: 'waiting', gate: core.gate, place: place.place, sentence: place.sentence, link: place.link,
    baselineWait: core.gate === 'baseline-missing' ? baselineWaitOf(input.laneArm, input.now) : null,
    lanes: core.gate === 'overlord-lanes-unarmed' ? lanesNotLiveOf(input.consent, input.laneArm) : null,
  };
}

/** The line's headline. `outcomeText` is the draw's wording of the line's outcome (null when it has none). */
export function startLineHeadOf(line: StartLine, outcomeText: string | null): string {
  const failure = outcomeText === null ? 'Could not start' : `Could not start: ${outcomeText}`;
  switch (line.kind) {
    case 'confirm-once': return 'Confirm once to start the Overlord';
    case 'confirm-again': return 'Confirm again to start the Overlord';
    case 'starting': return 'Starting the Overlord';
    case 'waiting': return `Waiting on ${START_GATE_PLACE[line.gate].name}`;
    case 'backing-off': return `${failure}.${line.until === null ? '' : ` Next try at ${utcClockOf(line.until)}.`}`;
    case 'recovering':
      return line.recoveries === null
        ? 'Bringing the Overlord back'
        : `Bringing the Overlord back: ${line.recoveries} ${line.recoveries === 1 ? 'restart or rebind' : 'restarts or rebinds'} in the last 24 hours.`;
    case 'failed': return `${failure}.${line.stop === null ? '' : ` ${START_STOP_WORDS[line.stop]}`}`;
    case 'could-not-start': return `${failure}.`;
    case 'unread': return 'The start could not be read';
  }
}
