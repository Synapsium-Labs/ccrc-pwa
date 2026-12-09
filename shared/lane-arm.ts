// D-8274 (worktree economy spec 2026-10-28 R-6): Settings › Automation › Shadow lanes, the one card the operator arms a
// shadow lane from, instead of touching a `$REG/<name>` marker at a terminal on the fleet box. This file is its L0 half:
// the lanes the card has a row for, the two choices, the marker each row imports once and then retires, the wire view
// of `GET`/`POST /api/coord/lane-arm`, and the card's words. L0: the PWA bundles `shared/`, so this file takes no `node:`
// module; its value imports are the marker's name from the switchboard and the research project's name (the research row's
// lane), both L0 too. It sits outside `shared/api.ts`
// for `dispatch-abandon.ts`'s reason: other programmes append at that file's foot.
//
// ONE ROW PER SWITCH, ONE STORE, ONE ROUTE (R-6). A lane is live when, and only when, its row's stored choice is exactly
// `live` and the row's gate is open (`laneArmLive`; review 2006 N1). The row a lane gets lives in `lane_arm_settings` (coord.db), seeded `shadow`, written only by
// `POST /api/coord/lane-arm`. A switch that has a marker today imports it ONCE: the first server pass that can list the
// registry after the upgrade sets a never-written row Live when the marker stands, journals it in the feed naming the file,
// and from then on the marker is not read. A later lane joins by adding its name here and its seed row in a migration.
import type { ReadFailure } from './agent-protocol.js';
import { COORDINATOR_ROSTER_CARD_LIVE_MARKER } from './switches.js';
import { RESEARCH_PROJECT } from './research.js';

/** The roster card's row (durability D4, #757): the first lane on the card. */
export const ROSTER_CARD_LANE = 'roster-card';
/** The renewal lane's row (Overlord W1a, the generations piece): long-lived sessions renewed through their generations.
 *  In shadow the lane records each generation's would-be states in `shadowState`; live, it moves `state`. */
export const CONTINUITY_LANE = 'continuity';
/** The launch-profile lane's row (Overlord W1a, launch profiles PR B; spec §3.6 H1, §3.3.7 H14): each session's route names
 *  its role's launch profile. In shadow the lane counts the route writes it would make; live, it writes them, and from each
 *  session's next launch auto memory is off for every role but `plain` (whose Settings row decides). */
export const LAUNCH_PROFILE_LANE = 'launch-profile';
/** The anchor's row (Overlord W1a, the anchor piece; spec §3.3.3 C38): the card door's `part=anchor`. In shadow the door
 *  renders each anchor and logs its size, and answers `dark`, so the hook prints today's role card; live, it serves the
 *  anchor, which the hook prints in its first slot at every start of a session that is not a child, a fork's one refusal
 *  line, and the anchor once after an automatic compaction that brought no start. */
export const ANCHOR_SLOT_LANE = 'anchor-slot';
/** The park's row (approvals plan 2026-11-18, §3.3.3 F10): a child's permission prompt whose window ends unruled is parked
 *  (the hook prints a deny that says so, and the row reaches Waiting on you) instead of left to its pane's menu. In shadow
 *  the request route stores `shadow` at mint and a lapse records `wouldPark`; live, it stores `live` while sign-in is armed. */
export const APPROVAL_PARK_LANE = 'approval-park';
/** The waiting workers' row (D-8790; waiting workers spec 2026-11-19, Part 2): the run-done sleep's
 *  case for a dispatched worker on a `working` run whose turn marker has been quiet 30 minutes. In shadow the sleep lane
 *  logs the worker it would put to sleep; live, it puts it to sleep and mails the run's coordinator once. */
export const WORKING_IDLE_SLEEP_LANE = 'working-idle-sleep';
/** The dispatch cap's row (D-8792; waiting workers spec 2026-11-19, Part 3): a run holds a concurrency slot only while its
 *  worker works. In shadow the cap counts every active run as before and the caps view reports how many have a worker
 *  measured waiting; live, the cap leaves those out, hands the slots they free out at the wake budget's rate, and a
 *  send-back to a live or sleeping worker, or a resume of a live one, is never refused at the cap. Shadow is its off
 *  switch. */
export const CAP_COUNTS_WORKING_LANE = 'cap-counts-working';
/** The invariant monitor's row (Overlord W1, sequence plan Task 6, question 18; spec §10.4 "It ships in shadow"): in shadow the
 *  monitor records each finding with the mode `shadow` and raises nothing; live, each new finding raises the ladder's
 *  `invariant-violation` latch and one blocking item. */
export const INVARIANTS_LANE = 'invariants';
/** The kit's row (Kit W2, spec K8, K13; D-9193): a reviewer the review dispatch mints is given the kit its role and project
 *  layers decide, as the route field `kit`, and ccd pins it at the session's first launch. In shadow ccd records what the
 *  launch would carry and launches as today; live, the launch carries it (ccd's live arm, Kit W2 PR B), and the server
 *  mints a live kit only while the fleet box's ccd advertises `kit-live-v1`. */
export const KIT_LAUNCH_LANE = 'kit-launch';
/** The kit's other rows (Kit W3, spec §8 W3): one row per role, so each role goes live on its own. A worker a run dispatches,
 *  a plain session the console creates, and the Overlord its designation creates are each minted with their role's kit while
 *  their row stands; `kit-launch` stays the reviewer's. A coordinator is minted plain (no create knows it is one, K12). */
export const KIT_LAUNCH_WORKER_LANE = 'kit-launch-worker';
export const KIT_LAUNCH_PLAIN_LANE = 'kit-launch-plain';
export const KIT_LAUNCH_OVERLORD_LANE = 'kit-launch-overlord';
/** The credential gateway's row (Kit W4; spec §5): in shadow the gateway runs every check on a session's call and records
 *  its verdict on the Kit page, and calls no service; live, a call that passes every check is answered through the
 *  service (Linear first, through the server's Linear proxy). */
export const KIT_GATEWAY_LANE = 'kit-gateway';
/** The OAuth services' row (Kit W5): in shadow the gateway records what it would answer for a passthrough service (Atlassian
 *  first) and calls no remote service; live, a call that passes every check is passed through to the remote service with the
 *  console's sign-in. One row for every OAuth service; `kit-gateway` stays Linear's. */
export const KIT_GATEWAY_OAUTH_LANE = 'kit-gateway-oauth';
/** The ask list's row (collaboration spec 2026-12-01 §4.5): in shadow an item raised or an ask released with no class is stored
 *  `unclassed` and still reaches the operator; live, the raise is refused `class-required`, and so is the release, which
 *  leaves the ask held until its window ends. A wrong class is refused in both. */
export const ASK_CLASS_LANE = 'ask-class';
/** The adaptive cap's row (collaboration spec 2026-12-01 §5.3): in shadow the lane records each move of the effective cap
 *  it would make and the cap in force stays the ceiling (the operator's setting or the derived cap); live, the effective
 *  cap is the cap in force, lowered on two or more congestion signals and raised one step per clean window. */
export const CAP_ADAPTIVE_LANE = 'cap-adaptive';
/** The turn-end report's row (collaboration section 2): a worker's turn-end report to its coordinator. Unseeded, so it reads
 *  shadow until the operator sets it: shadow records what would have been reported and mails nothing; live mails. */
export const TURN_REPORT_LANE = 'turn-report';
/** The research lane's row (Overlord W2r PR 3, spec §3.9 C95): in shadow the Overlord's research ask door runs every check,
 *  records the question with each verdict and answers `research-shadow`, and nothing leaves; live, a research body answers it
 *  (W2r PRs 4 to 6). Gated until the lane's last pull request. Its name is the research project's, defined once. */
export const OVERLORD_RESEARCH_LANE = RESEARCH_PROJECT;
/** The work state's row (collaboration spec 2026-12-01 §3; plan `2026-12-05-overlord-collab-work-state.md`, Task 2): in
 *  shadow a session can record its work state and the server logs the size of what it would print after a compaction;
 *  live, each session is shown its own state after a compaction, a resume or a clear, and a coordinator's card carries it. */
export const WORK_STATE_LANE = 'work-state';
/** The Flows engine's row (Kit wave 15, plan `2026-12-03-kit-flows-engine-live.md` Decision 4): in shadow a reported outcome
 *  records the step it leads to and what entering it would send; live, an instruction or skill step's prompt is mailed to
 *  the session its role names, once. Its shadow record is the Flows page, so it has no log file and no marker. */
export const FLOWS_ENGINE_LANE = 'flows-engine';
/** The produced clock's row (collaboration 6.1 A): in shadow the stall sweep records, in the feed, each time the clock of
 *  the worker's last production would have rung the first stall check sooner, and each time the worker went on producing;
 *  live, that clock sets the first check's time and nothing else. */
export const STALL_PRODUCED_LANE = 'stall-produced';
/** The lanes the Shadow lanes card has a row for, in the card's order. */
export const LANE_ARM_LANES = [
  ROSTER_CARD_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE, APPROVAL_PARK_LANE, WORKING_IDLE_SLEEP_LANE, CAP_COUNTS_WORKING_LANE,
  INVARIANTS_LANE, KIT_LAUNCH_LANE, KIT_LAUNCH_WORKER_LANE, KIT_LAUNCH_PLAIN_LANE, KIT_LAUNCH_OVERLORD_LANE, KIT_GATEWAY_LANE,
  KIT_GATEWAY_OAUTH_LANE, ASK_CLASS_LANE, CAP_ADAPTIVE_LANE, TURN_REPORT_LANE, OVERLORD_RESEARCH_LANE, WORK_STATE_LANE,
  FLOWS_ENGINE_LANE, STALL_PRODUCED_LANE,
] as const;
/** The roles minted with a kit, each with its own row: the ONE table the mint (`kitRouteFor`) reads. */
export const KIT_ROLE_LANES = {
  reviewer: KIT_LAUNCH_LANE, worker: KIT_LAUNCH_WORKER_LANE, plain: KIT_LAUNCH_PLAIN_LANE, overlord: KIT_LAUNCH_OVERLORD_LANE,
} as const satisfies Record<string, (typeof LANE_ARM_LANES)[number]>;
export type KitLaunchRole = keyof typeof KIT_ROLE_LANES;
export type LaneArmLane = (typeof LANE_ARM_LANES)[number];
export function isLaneArmLane(v: unknown): v is LaneArmLane {
  return typeof v === 'string' && (LANE_ARM_LANES as readonly string[]).includes(v);
}

/** A row's two stored choices (`lane_arm_settings.choice`). Only an exact `live` arms the lane: a token a newer build
 *  writes reads here as not armed, never as live. The seed is `shadow`. */
export const LANE_ARM_CHOICES = ['shadow', 'live'] as const;
export type LaneArmChoice = (typeof LANE_ARM_CHOICES)[number];
export function isLaneArmChoice(v: unknown): v is LaneArmChoice {
  return typeof v === 'string' && (LANE_ARM_CHOICES as readonly string[]).includes(v);
}

/** The marker each row imports once at upgrade and then retires (spec R-6's table). A lane with no marker today is
 *  absent here, and its row imports nothing. */
export const LANE_ARM_MARKER: Readonly<Partial<Record<LaneArmLane, string>>> = {
  [ROSTER_CARD_LANE]: COORDINATOR_ROSTER_CARD_LIVE_MARKER,
};

/** Where the roster card's shadow record lives on the fleet box, `~`-relative: the session hook appends the card it
 *  would have injected there while the row is Shadow (`ccd/session-hook.sh`'s `_hook_roster_card`). The card names it,
 *  so the operator knows what to read before going live. */
export const ROSTER_CARD_SHADOW_LOG = '~/.ccrc/roster-card-shadow.log';
/** Where the kit rows' shadow record lives on the fleet box, `~`-relative (Kit W2): ccd appends a `kit-shadow` or
 *  `kit-shadow-refused` line for each kit session's first launch while its row is Shadow (`_kit_spawn_compose`). */
export const KIT_LAUNCH_SHADOW_LOG = '~/.cc-sessions/swap.log';
/** The shadow record each row names, where it has one: the ONE table the server's Live confirm (`laneArmShadowLog`) and
 *  the card read (Kit W2 PR B, review 4427). */
export const LANE_ARM_SHADOW_LOGS: Readonly<Record<LaneArmLane, string | null>> = {
  [ROSTER_CARD_LANE]: ROSTER_CARD_SHADOW_LOG, [CONTINUITY_LANE]: null, [LAUNCH_PROFILE_LANE]: null, [ANCHOR_SLOT_LANE]: null,
  [APPROVAL_PARK_LANE]: null, [WORKING_IDLE_SLEEP_LANE]: null, [CAP_COUNTS_WORKING_LANE]: null, [INVARIANTS_LANE]: null,
  [KIT_LAUNCH_LANE]: KIT_LAUNCH_SHADOW_LOG, [KIT_LAUNCH_WORKER_LANE]: KIT_LAUNCH_SHADOW_LOG, [KIT_LAUNCH_PLAIN_LANE]: KIT_LAUNCH_SHADOW_LOG,
  [KIT_LAUNCH_OVERLORD_LANE]: KIT_LAUNCH_SHADOW_LOG, [KIT_GATEWAY_LANE]: null,
  [KIT_GATEWAY_OAUTH_LANE]: null, [ASK_CLASS_LANE]: null, [CAP_ADAPTIVE_LANE]: null,
  [TURN_REPORT_LANE]: null,
  [OVERLORD_RESEARCH_LANE]: null,
  [WORK_STATE_LANE]: null,
  [FLOWS_ENGINE_LANE]: null,
  [STALL_PRODUCED_LANE]: null,
};
/** The least a row's shadow record must hold before Live is taken, where a row has such a floor (Kit wave 15, Decision 4):
 *  the server counts it at the door (`flowsStore.ts#countShadowSends` for `flows-engine`, the shadow rows whose recorded
 *  verdict is a send), and `laneArm.ts#laneArmRowRefusal` refuses `shadow-record-short` below it. The ONE name of each
 *  threshold (review 4868 N3). A row absent here has no floor. */
export const LANE_ARM_RECORD_MIN: Readonly<Partial<Record<LaneArmLane, number>>> = {
  [FLOWS_ENGINE_LANE]: 3,
};
/** The kit rows' shared confirm line: a package whose bytes are not on the fleet box stops the launch (K14). */
const kitPackageLine = (who: string, layer: string): string => `${who} whose kit names a package that is not on the fleet box `
  + `will not start. Only the ccrc package is there today, so trim the ${layer} layer to ccrc first.`;
/** Kit W3's rows (review 4574 F9, F4): what the role loses, and, until the end-to-end re-measure of each role's launch since the
 *  launch settings changed is recorded (follow-up kit-rig-dialog-remeasure), that it is owed. */
const kitRoleLines = (who: string, keeps = 'it launches with its kit alone'): string => `${who} loses its account home's own `
  + `plugins, skills and hooks: ${keeps}. This launch has not been measured end to end since its settings last changed; go live `
  + 'once that measurement is recorded.';
/** A row's own line on the Live confirm, beside the stock ones, where it has one. */
export const LANE_ARM_CONFIRM_EXTRA: Readonly<Partial<Record<LaneArmLane, string>>> = {
  [KIT_LAUNCH_LANE]: kitPackageLine('A reviewer', 'reviewer'),
  [KIT_LAUNCH_WORKER_LANE]: `${kitPackageLine('A worker', 'worker')} ${kitRoleLines('Each worker')}`,
  [KIT_LAUNCH_PLAIN_LANE]: `${kitPackageLine('A session the console creates', 'plain')} ${kitRoleLines('Each such session')}`,
  [KIT_LAUNCH_OVERLORD_LANE]: `${kitPackageLine('The Overlord', 'Overlord')} Its layer takes no package with a hook. ${kitRoleLines('The Overlord', 'it launches with its kit and its profile\'s own hooks and status line')}`,
  [KIT_GATEWAY_LANE]: 'Its shadow record is the Kit page\'s gateway line; read it first if you have not. A launch credential is '
    + 'attribution and an accident guard on one Unix user, not a wall: a process of that user can read another\'s files.',
  [KIT_GATEWAY_OAUTH_LANE]: 'Its shadow record is the Kit page\'s gateway line for the Kit OAuth services; read it first if you have not. Live passes a '
    + 'session\'s call to the remote service with your sign-in to it, so the session acts as you there: what it reads and '
    + 'writes is yours. In Live, a session\'s tools request may fetch the service\'s tool list with your sign-in. Sign in on '
    + 'the Kit page first; a service you are not signed in to answers that it is signed out.',
  [CAP_ADAPTIVE_LANE]: 'Live puts in force the effective cap the caps control shows now, including a cut made while in shadow; '
    + 'it never stops a running worker, it only holds back new starts.',
  [FLOWS_ENGINE_LANE]: 'Its shadow record is the Flows page; read each programme\'s last outcome first. A copy of the ccrc '
    + 'template sends its descriptive one-line prompts as they are written; edit them before going live. A step whose prompt '
    + 'names a value the engine does not have is held, not sent.',
  [STALL_PRODUCED_LANE]: 'Live moves only the time of the first stall check, from the worker\'s last production; it changes no '
    + 'later check, no cap and no reclaim.',
};

/** The field of the `GET /api/runs` reply that carries the roster card's switch to the session hook (R-6's "Readers"):
 *  `live` or `shadow`, absent when the server could not read the row. The hook arms the card on an exact `live` only. */
export const RUNS_ROSTER_CARD_FIELD = 'rosterCard';

/** How the one-time import of a row's marker went, once it ran. `stood`: the marker stood and the row was set Live;
 *  `stood-kept`: the marker stood but the operator had already set the row, so the row was left as it was; `absent`: no
 *  marker stood. */
export const LANE_ARM_IMPORTS = ['stood', 'stood-kept', 'absent'] as const;
export type LaneArmImport = (typeof LANE_ARM_IMPORTS)[number];
export function isLaneArmImport(v: unknown): v is LaneArmImport {
  return typeof v === 'string' && (LANE_ARM_IMPORTS as readonly string[]).includes(v);
}

/** One row of the card, as the server read it.
 *  - `stored`: the row's choice as this build reads it; `unknown` is a token this build does not know, `absent` a lost
 *    row, `unreadable` a read that failed (`detail` says why). None of the three arms the lane.
 *  - `live`: whether the lane is armed: `stored === 'live'` while the row's gate is open (`laneArmLive`). The card works it
 *    out again from the same rule and its own bundle's gate table, so it can differ from this field only across a PWA and
 *    server build skew, and the two ship together.
 *  - `updatedAt`: the row's last write (epoch ms; 0 is the seed), or null when there is no row to read.
 *  - `imported`: the one-time import of the row's marker, or null while it has not run (or the lane has no marker).
 *  - `marker`: the retired marker's name, or null for a lane that never had one. */
export interface LaneArmRowView {
  lane: LaneArmLane;
  stored: LaneArmChoice | 'unknown' | ReadFailure;
  detail: string | null;
  live: boolean;
  updatedAt: number | null;
  imported: { result: LaneArmImport; at: number } | null;
  marker: string | null;
}

/** The replay quiz's bootstrap as the server checks a single-arm report's interval against it (plan
 *  `2026-11-17-overlord-quiz-record.md` §5 rule 6): a frozen copy of three of `deploy/history-gate.mjs#BOOTSTRAP`'s values,
 *  which `continuity-quiz-route.test.ts` compares with the driver's own. L0 because the server may not import the driver. */
export const QUIZ_BOOTSTRAP = Object.freeze({ ci: 95, method: 'percentile', B: 10000 } as const);

/** How many hex characters of a pending run's report sha the card shows, and `ccrc quiz-record` prints (review 2442 F1). */
export const QUIZ_SHA_PREFIX = 12;

/** The weekly unattended run's slots (`deploy/systemd/ccd-quiz-weekly.timer`, `OnCalendar=*-*-* 00/6:17:00 UTC`): four a day,
 *  at these UTC hours and this minute. The console says the next one while the start lane waits for the first baseline
 *  (Overlord spec C85; auto-start PR 4, D-9431). `census-w8/cadence.test.ts` holds them equal to the timer's line. */
export const QUIZ_SLOT_HOURS_UTC: readonly number[] = Object.freeze([0, 6, 12, 18]);
export const QUIZ_SLOT_MINUTE = 17;
/** One pending replay quiz run, as the card shows it (plan §6): which run (its id, when it was recorded, the start of its
 *  report's sha and the verb's trace), when the arms ran, the score and its interval, the questions, families and counts. The
 *  operator matches the sha prefix with what `report` and `ccrc quiz-record` printed, then confirms or discards it there. */
export interface LaneArmQuizPending {
  id: number;
  recordedAt: number;
  reportShaPrefix: string;
  recordedBy: string;
  measuredAt: number;
  score: number;
  lo: number;
  hi: number;
  questions: number;
  families: number;
  answered: number;
  runFailed: number;
  absent: number;
}

/** The quiz baseline's three states on the card, a view word each, never a refusal. */
export const LANE_ARM_QUIZ_STATES = ['recorded', 'not-yet', 'unreadable'] as const;
export type LaneArmQuizState = (typeof LANE_ARM_QUIZ_STATES)[number];
export function isLaneArmQuizState(v: unknown): v is LaneArmQuizState {
  return typeof v === 'string' && (LANE_ARM_QUIZ_STATES as readonly string[]).includes(v);
}

/** The weekly unattended run's tick outcomes (run 3212; `deploy/history-quiz-unattended.mjs`): advanced or done, a stop
 *  that the next tick resumes, a stop that waits for attention (its word says why), and an internal failure. */
export const QUIZ_TICK_OUTCOMES = ['ok', 'waiting', 'refused', 'failed'] as const;
export type QuizTickOutcome = (typeof QUIZ_TICK_OUTCOMES)[number];
export function isQuizTickOutcome(v: unknown): v is QuizTickOutcome {
  return typeof v === 'string' && (QUIZ_TICK_OUTCOMES as readonly string[]).includes(v);
}
/** The unattended run's last tick as the server stored it (`POST /api/continuity/quiz-status`): the ISO week, the act it
 *  reached, its outcome and word, one line of detail, the account id (the week's when recorded, else the setup's), and when the
 *  tick ran. */
export interface LaneArmQuizTick {
  week: string | null;
  act: string;
  outcome: QuizTickOutcome;
  word: string | null;
  detail: string | null;
  account: string | null;
  at: number;
}
/** The unattended block's three states on the card: no tick reported yet, the last tick, or a read that failed. */
export const LANE_ARM_QUIZ_TICK_STATES = ['none', 'reported', 'unreadable'] as const;

/** The card's quiz block: the baseline (recorded with its date, not yet, or a read that failed, never folded into "not yet"),
 *  the pending runs, oldest first (or why they could not be read), and the unattended run's last tick (run 3212; additive:
 *  an older server sends none, and the card then shows no tick line). */
export interface LaneArmQuizView {
  baseline:
    | { state: Extract<LaneArmQuizState, 'recorded'>; at: number; id?: number }
    | { state: Extract<LaneArmQuizState, 'not-yet'> }
    | { state: Extract<LaneArmQuizState, 'unreadable'>; detail: string };
  pending: { ok: true; runs: LaneArmQuizPending[] } | { ok: false; detail: string };
  unattended?: { state: 'none' } | ({ state: 'reported' } & LaneArmQuizTick) | { state: 'unreadable'; detail: string };
}

/** `GET /api/coord/lane-arm`'s answer (and a POST's, read after the write): every row, in `LANE_ARM_LANES` order, and the
 *  replay quiz's block. `quizBaseline` is additive: an older server sends none, and the card then shows no block. */
export interface LaneArmView { lanes: LaneArmRowView[]; quizBaseline?: LaneArmQuizView }

/** `POST /api/coord/lane-arm`'s body: one row's choice, plus `confirm` only as the key a 409 `confirm-required` answered
 *  with. Shadow never needs one. */
export interface LaneArmRequest { lane: LaneArmLane; choice: LaneArmChoice; confirm?: string }

/** The 409 the POST answers to a Live with no key, or with a key the row no longer matches: the facts the server read
 *  and the key that binds them. The PWA opens its confirm sheet from these and sends the key back. */
export interface LaneArmConfirmRequired {
  ok: false;
  error: 'confirm-required';
  lane: LaneArmLane;
  confirmKey: string;
  facts: { stored: LaneArmRowView['stored']; updatedAt: number | null; shadowLog: string | null };
}

/** The words the POST refuses with (each a word of `REFUSAL_STATUS`), spelled once for the PWA's reader. `lane-gated` is the
 *  card's own (review 2003 F3): Live refused while the row's gate stands (`laneArmGate`). `baseline-missing` is the replay
 *  quiz's (W1a, W0-28): Live refused on a W1a row until the quiz's baseline is recorded. `shadow-record-short` is a
 *  floored row's (`LANE_ARM_RECORD_MIN`, Kit wave 15): Live refused until its shadow record holds the floor. */
export const LANE_ARM_REFUSALS = ['bad-request', 'not-configured', 'sign-in-unarmed', 'state-unreadable', 'lane-gated', 'baseline-missing',
  'shadow-record-short'] as const;
export type LaneArmRefusal = (typeof LANE_ARM_REFUSALS)[number];
export function isLaneArmRefusal(v: unknown): v is LaneArmRefusal {
  return typeof v === 'string' && (LANE_ARM_REFUSALS as readonly string[]).includes(v);
}

/** A row's GATE (review 2003 F3): while it stands, Live is refused at the door (`lane-gated`) and the card says why. Null
 *  for a row that can go live. The words are the gate: a row is gated exactly when it has them. */
export function laneArmGate(lane: LaneArmLane): string | null {
  return LANE_ARM_TEXT.rows[lane].gate;
}

/** Is a row live? Only on an exact stored `live` while its gate is open (review 2006 N1): a row stored `live` before its
 *  gate stood is not. The one rule the lanes, the server's view and the card read. */
export function laneArmLive(stored: string, gate: string | null): boolean {
  return stored === 'live' && gate === null;
}

/** The feed row's title when a row changes, and when the import sets a row Live. */
export const LANE_ARM_FEED_TITLE = { changed: 'shadow lane changed', imported: 'shadow lane marker imported' } as const;

/** The longest confirm key a body may carry, one bound for both bodies that carry one: the Shadow lanes door's
 *  (`laneArm.ts#decideLaneArmBody`) and a switch item's act (`ledgers.ts#parseItemActBody`). */
export const LANE_ARM_CONFIRM_MAX = 200;

/** The card's words. One sentence each; nothing in the PWA retypes one. */
export const LANE_ARM_TEXT = {
  title: 'Shadow lanes',
  purpose: 'Lanes that ship in shadow: each records what it would do until you set it live here, after reading its record.',
  shadow: 'Shadow',
  live: 'Live',
  rows: {
    [ROSTER_CARD_LANE]: {
      legend: 'Roster card',
      shadowNote: 'After a compaction, resume or clear, and on its first wake after an idle compaction, a coordinator '
        + 'gets no roster; the card it would have had is appended to the shadow log on the fleet box.',
      liveNote: 'After a compaction, resume or clear, and on its first wake after an idle compaction, a coordinator\'s '
        + 'context lists the open runs it claims and what is awaiting you.',
      gate: null,
    },
    [CONTINUITY_LANE]: {
      legend: 'Renew long-lived sessions',
      shadowNote: 'Each start of a coordinator mints a generation and every pass records whether a renewal would be due; '
        + 'nothing is held, refused or renewed.',
      liveNote: 'A coordinator that is due renews: its mail is held, it writes a handover note, ccd starts it fresh in the '
        + 'same session, and it reads its card and answers its probes before its mail is released. One that cannot is '
        + 'left working and raises an item. Live also ends an Overlord start that never settles at its deadline, settles '
        + 'a lost one again, and stops the Overlord bodies still owed a stop.',
      gate: null,
    },
    [LAUNCH_PROFILE_LANE]: {
      legend: 'Launch profiles',
      shadowNote: 'Each pass counts the route writes that would give each session its role\'s launch profile, and the server '
        + 'logs them; no route is written and no launch changes.',
      liveNote: 'Each session\'s route names its role\'s launch profile: from its next launch, auto memory is off for every '
        + 'role but plain sessions, which follow their Settings row. Nothing is deleted, and no compaction setting moves '
        + 'until the renewal lane is live too.',
      gate: null,
    },
    [ANCHOR_SLOT_LANE]: {
      legend: 'Anchor at every start',
      shadowNote: 'The server renders the anchor each start would get and logs its size to the server journal, as lines '
        + 'beginning "ccrc-server: anchor-slot shadow:"; every session still starts with today\'s role card, a fork '
        + 'included, and nothing is added after a compaction.',
      liveNote: 'Each start of a session that is not a child begins with its anchor (its role, its canaries and counts, '
        + 'and to read its card) in place of the role card; a fork gets one line saying it has no card, and the first '
        + 'prompt after an automatic compaction carries the anchor once.',
      gate: null,
    },
    [APPROVAL_PARK_LANE]: {
      legend: 'Park permission prompts',
      shadowNote: 'A child\'s permission prompt whose coordinator does not rule it in time stays in the child\'s pane as '
        + 'today; each one that would have been parked is recorded on its approval row.',
      liveNote: 'A child\'s permission prompt whose coordinator does not rule it in time is parked: the child is told the '
        + 'command did not run and to wait, the prompt is listed on Waiting on you, and a later ruling (its coordinator\'s, '
        + 'or yours) is met by the child\'s retry of the same command.',
      // INERT UNTIL PR 3v (the coordinator's rulings of 2026-11-19): the route hunks are in this build (item 486's
      // packet), but the fleet box's verifier does not yet read the operator's signed ruling, so Live is refused here.
      gate: 'This lane goes live once the fleet box\'s verifier reads a ruling signed for you; until then nothing parks.',
    },
    [WORKING_IDLE_SLEEP_LANE]: {
      legend: 'Sleep waiting workers',
      shadowNote: 'A worker on a working run whose last turn ended 30 minutes ago, with nothing running, scheduled, unread '
        + 'or open on a screen, is left awake; the server logs it to the server journal, as lines beginning '
        + '"ccrc-server: stop-done shadow:".',
      liveNote: 'A worker on a working run whose last turn ended 30 minutes ago, with nothing running, scheduled, unread '
        + 'or open on a screen, is put to sleep, and its coordinator is mailed once for that sleep. Its session ends; its '
        + 'workspace, branch and transcript are kept, and mail or a send-back starts it again. A worker holding a live '
        + 'claim, or named by a second active run, keeps running. While mail is switched off (mail-disabled), no waiting '
        + 'worker is put to sleep, because its coordinator could not be told. Every waiting worker is measured on the '
        + 'first pass after this is set Live, including one the shadow log named minutes before.',
      gate: null,
    },
    [CAP_COUNTS_WORKING_LANE]: {
      legend: 'Count only working workers',
      shadowNote: 'The workers cap counts every active run, as before. The caps control also says how many of them have a '
        + 'worker waiting (quiet 30 minutes with nothing running) or asleep, and a dispatch or send-back the cap refuses that '
        + 'arming would have let through is logged to the server journal, as lines beginning '
        + '"ccrc-server: cap-counts-working shadow:".',
      liveNote: 'A run whose worker is waiting or asleep holds no slot under the workers cap; the slots this frees are handed '
        + 'out a few at a time, and a send-back to a live or sleeping worker, or a resume of a live one, is never refused at '
        + 'the cap. A worker '
        + 'that wakes counts again at once. A coordinator the cap refused is told of a freed slot only when one can be handed '
        + 'out, so it is not told again every minute.',
      gate: null,
    },
    [INVARIANTS_LANE]: {
      legend: 'Invariant monitor',
      shadowNote: 'The monitor runs a pass once a minute. It reads The Overlord\'s invariants again when the sequence moves, the '
        + 'mode changes or ten minutes pass, and records each violation it finds, marked shadow; it raises no latch and no item. '
        + 'Read its record at GET /api/overlord/invariants once that door ships, at least seven days of it, before setting this Live.',
      liveNote: 'Each new violation the monitor finds raises the ladder\'s invariant-violation latch, which caps The Overlord '
        + 'at advise, and one blocking item on Waiting on you; a violation already open raises neither again.',
      gate: null,
    },
    [KIT_LAUNCH_LANE]: {
      legend: 'Kit for reviewers',
      shadowNote: 'Each reviewer is given the kit its role and project decide when it is dispatched, and at its first launch '
        + 'the fleet box pins that kit and records what the launch would carry, in its swap log; every reviewer still '
        + 'launches with its account home\'s own plugins and skills. The Kit page shows each pin.',
      liveNote: 'Each reviewer dispatched from now on launches with its pinned kit and none of its account home\'s own '
        + 'plugins, skills or hooks; a swap, a resume or a restart keeps that kit. A reviewer already running keeps the '
        + 'launch it started with, and setting this back to Shadow changes only reviewers dispatched after it.',
      gate: null,
    },
    [KIT_LAUNCH_WORKER_LANE]: {
      legend: 'Kit for workers',
      shadowNote: 'Each worker is given the kit its role and project decide when it is dispatched, and at its first launch the '
        + 'fleet box pins that kit and records what the launch would carry, in its swap log; every worker still launches with '
        + 'its account home\'s own plugins and skills. The Kit page shows each pin.',
      liveNote: 'Each worker dispatched from now on launches with its pinned kit and none of its account home\'s own plugins, '
        + 'skills or hooks; a swap, a resume or a restart keeps that kit. A worker already running keeps the launch it started '
        + 'with, and setting this back to Shadow changes only workers dispatched after it.',
      gate: null,
    },
    [KIT_LAUNCH_PLAIN_LANE]: {
      legend: 'Kit for sessions you create',
      shadowNote: 'Each session the console creates is given the plain kit its project decides, and at its first launch the '
        + 'fleet box pins that kit and records what the launch would carry, in its swap log; every such session still launches '
        + 'with its account home\'s own plugins and skills. A session that later coordinates a programme keeps that kit.',
      liveNote: 'Each session the console creates from now on launches with its pinned kit and none of its account home\'s own '
        + 'plugins, skills or hooks, a coordinator included; a swap, a resume or a restart keeps that kit. Claude Code started '
        + 'by hand in a home is unchanged, and a session already running keeps the launch it started with.',
      gate: null,
    },
    [KIT_LAUNCH_OVERLORD_LANE]: {
      legend: 'Kit for the Overlord',
      shadowNote: 'An Overlord its designation creates is given the Overlord kit, and at its first launch the fleet box pins '
        + 'that kit and records what the launch would carry, in its swap log; it still launches as its profile does today.',
      liveNote: 'An Overlord created from now on launches with its pinned kit on its profile\'s own settings sources and hooks, '
        + 'and none of its account home\'s own plugins, skills or hooks; a swap, a resume or a restart keeps that kit. The '
        + 'Overlord already running keeps the launch it started with.',
      gate: null,
    },
    [KIT_GATEWAY_LANE]: {
      legend: 'Kit gateway',
      shadowNote: 'A session\'s call to a service through the gateway is checked (its box token, who it is, its launch '
        + 'credential, whether its kit names the service) and the verdict is recorded on the Kit page; the budget is checked '
        + 'only in live, and the gateway calls no service and answers that it is in shadow.',
      liveNote: 'A call that passes every check is answered through the service, Linear first, through the server\'s Linear '
        + 'proxy; the key stays on the server. Setting this back to Shadow stops the next call.',
      gate: null,
    },
    [KIT_GATEWAY_OAUTH_LANE]: {
      legend: 'Kit gateway, OAuth services',
      shadowNote: 'A session\'s call to a service you signed in to on the Kit page (Atlassian first) is checked as the gateway '
        + 'checks every call, and the verdict is recorded on the Kit page; the gateway calls no remote service and answers '
        + 'that it is in shadow.',
      liveNote: 'A call that passes every check is passed through to the remote service with your sign-in, which the server '
        + 'holds and no session sees. In Live, a session\'s tools request may fetch the service\'s tool list with your sign-in. '
        + 'Setting this back to Shadow stops the next call.',
      gate: null,
    },
    [ASK_CLASS_LANE]: {
      legend: 'Ask class',
      shadowNote: 'A coordinator names the class of each item it raises and each ask it releases to you, O1 to O8. One with no '
        + 'class is stored unclassed and still reaches you; one naming a class outside the list, or a case that is never an '
        + 'ask, is refused. Waiting on you shows each row\'s class, and counts by class the rows you marked "could answer".',
      liveNote: 'An item raised with no class is refused class-required, and so is an ask released with no class, which then '
        + 'waits out its window and reaches you marked unchecked. Setting this back to Shadow lets the next one through '
        + 'unclassed.',
      gate: null,
    },
    [CAP_ADAPTIVE_LANE]: {
      legend: 'Adaptive run cap',
      shadowNote: 'Once a minute the cap reads five signs of a crowded box: memory pressure, a session ended out of memory, '
        + 'several stalled workers, provider failures on two accounts, and a test run waiting ten minutes for a slot. When two '
        + 'agree it records the lower cap it would set, and it records each step back up; the feed shows each move. The cap '
        + 'in force stays your setting, or the automatic cap when you set none.',
      liveNote: 'When two signs agree the run cap halves, at most once in 15 minutes, and it climbs back one step after 30 '
        + 'quiet minutes while a coordinator waits for a slot, or after an hour with none waiting. Your setting, or the '
        + 'automatic cap when you set none, is the most it can be. Running workers are never stopped; only new starts wait.',
      gate: null,
    },
    [STALL_PRODUCED_LANE]: {
      legend: 'Stall clock',
      shadowNote: 'Today the first stall check counts a worker\'s quiet time from its last turn end or the last mail either '
        + 'way, so a nudge to the worker restarts it. This row counts instead from what the worker produced: a turn that did '
        + 'work, a new commit on its branch, or mail it sent. The feed gets a line when that clock would have rung the first '
        + 'check sooner, and another when the worker then went on producing (a false ring). Nothing is sent and no check '
        + 'moves.',
      liveNote: 'The first stall check counts from what the worker produced, so a worker that only reads nudges is checked '
        + 'on sooner. Only the time of the first check moves; the later checks, the cap and the reclaim stay as they were. '
        + 'Setting this back to Shadow returns the first check to its old time.',
      gate: null,
    },
    [TURN_REPORT_LANE]: {
      legend: 'Turn reports to coordinators',
      shadowNote: 'Records when a worker\'s turn would have been reported; no mail',
      liveNote: 'Mails a worker\'s coordinator once per turn that ends without naming its wake',
      gate: null,
    },
    [OVERLORD_RESEARCH_LANE]: {
      legend: 'Overlord research',
      shadowNote: 'Each research question the Overlord asks is checked and recorded with every verdict, and answered that it is '
        + 'in shadow; no page is fetched and no research body starts.',
      liveNote: 'A question that passes every check is answered by a research body, which reads the public web through the '
        + 'server\'s fetcher and returns a record whose every value is checked against the pages it read.',
      gate: 'Live waits for the research lane\'s last pull request, which first proves its bodies\' transcripts closed: the '
        + 'history store skips the research project, and the history door refuses it. Until then each question is recorded in '
        + 'shadow and nothing leaves.',
    },
    [WORK_STATE_LANE]: {
      legend: 'Work state after a compaction',
      shadowNote: 'Sessions can record their work state, and the server logs the size of what it would print after a '
        + 'compaction. Nothing is printed and no card changes.',
      liveNote: 'After a compaction, a resume or a clear, each session is shown its own work state: its goal, phase, '
        + 'rejected approaches and artifacts, cut to fit. A coordinator\'s card carries it too, so while "Renew '
        + 'long-lived sessions" is Live and "Anchor at every start" is in shadow, a coordinator can be shown it twice '
        + 'after a resume or a clear.',
      gate: null,
    },
    [FLOWS_ENGINE_LANE]: {
      legend: 'Flows engine',
      shadowNote: 'When a coordinator reports a step\'s outcome, the engine records on the Flows page the step it leads to and '
        + 'what entering it would send; nothing is sent.',
      liveNote: 'When a coordinator reports a step\'s outcome and the next step is an instruction or skill, the engine mails '
        + 'that step\'s prompt to the coordinator, the run\'s worker or its reviewer, once. Steps after a dispatch or a review '
        + 'stay the coordinator\'s to send.',
      gate: null,
    },
  },
  shadowLog: (path: string): string => `Shadow record: ${path} on the fleet box. Read it before going live.`,
  importedLive: (marker: string): string => `Set Live at the upgrade because the ${marker} file stood; that file is no longer read and can be removed.`,
  importedKept: (marker: string): string => `The ${marker} file stood at the upgrade, but this row had already been set here, so it was kept; that file is no longer read and can be removed.`,
  unknown: 'The server holds a value this build does not know, so the lane stays in shadow. Choose one to set it.',
  absent: 'The server has no row for this lane, so it stays in shadow. Choose one to set it.',
  unreadable: 'The server could not read this row, so the lane stays in shadow.',
  stale: 'This card could not be refreshed; it shows the last answer it had.',
  unread: 'The server did not answer, so this card cannot say which lanes are live.',
  confirmTitle: 'Set this lane live?',
  confirmLabel: 'Go live',
  confirmLines: (legend: string, shadowLog: string | null, extra: string | null = null): string[] => [
    `${legend} stops recording in shadow and acts from its next event.`,
    ...(shadowLog === null ? [] : [`Its shadow record is ${shadowLog} on the fleet box; read it first if you have not.`]),
    ...(extra === null ? [] : [extra]),
    'Shadow sets it back at any time.',
  ],
  refused: 'The server refused the change',
  unanswered: 'The server did not answer; the change may or may not have been made',
  signInUnarmed: 'Going live needs a signed-in operator, and sign-in is not armed on this server.',
  baselineMissing: 'This lane goes live only after the replay quiz\'s baseline is recorded, so a later change can be compared '
    + 'with it; the baseline is the first quiz run recorded while every one of these lanes is in shadow.',
  baselineUnreadable: 'The server could not read whether the replay quiz\'s baseline is recorded',
  /** `shadow-record-short`'s detail (Kit wave 15): the count the server read, and the floor. */
  recordShort: (count: number, min: number): string => `This lane goes live only after its shadow record holds ${min} `
    + `recorded sends to read first; it holds ${count} of ${min}.`,
  recordUnreadable: 'The server could not count this lane\'s shadow record',
  quizBaseline: {
    recorded: (date: string): string => `Replay quiz baseline: recorded ${date}`,
    notYet: 'Replay quiz baseline: not yet',
    unreadable: 'Replay quiz baseline: could not be read',
  },
  quizPending: (measured: string, recorded: string, r: LaneArmQuizPending): string => `Replay quiz run ${r.id}, report sha `
    + `${r.reportShaPrefix}, recorded ${recorded} by ${r.recordedBy}; the arms ran ${measured}: score ${r.score.toFixed(2)} `
    + `(${r.lo.toFixed(2)} to ${r.hi.toFixed(2)}), ${r.questions} questions over ${r.families} families, ${r.answered} answered, `
    + `${r.runFailed} failed to run, ${r.absent} absent`,
  quizPendingUnreadable: 'The server could not read the replay quiz runs waiting for you',
  quizConfirm: 'Confirm',
  quizDiscard: 'Discard',
  /** Review 3232 F1e: the operator's undo of a wrong baseline. Optional; nothing asks for it. */
  quizWithdraw: 'Withdraw the baseline',
  quizWithdrawNote: 'Withdraw only a baseline you know is wrong: the run is kept and never counts again. Live on a W1a lane is '
    + 'then refused until a fresh run is recorded and confirmed while every W1a lane is in shadow; a run confirmed earlier is '
    + 'never promoted. A lane already live stays live.',
  /** Review 3254 F4: the withdraw cannot be undone, so it takes a second tap. */
  quizWithdrawTitle: 'Withdraw this baseline?',
  quizWithdrawLabel: 'Withdraw',
  quizWithdrawLines: ['The run is kept and never counts again; no door reinstates it.',
    'Live on a W1a lane is refused until a fresh run is confirmed. A lane already live stays live.'],
  quizRuleNote: 'Before you confirm, match the run\'s report sha with the one report and ccrc quiz-record printed, and '
    + 'discard any run you did not record. Confirm counts the run; the first one confirmed while every W1a lane is in shadow '
    + 'becomes the baseline. Discard keeps the row and never counts it.',
  quizTick: {
    none: 'Weekly unattended run: no run reported yet',
    unreadable: 'Weekly unattended run: its last report could not be read',
    reported: (date: string, t: LaneArmQuizTick): string => `Weekly unattended run, ${t.week ?? 'setup'}: ${t.act}, `
      + `${t.outcome}${t.word === null ? '' : ` (${t.word})`}, ${date}${t.account === null ? '' : `, account ${t.account}`}`,
  },
} as const;
