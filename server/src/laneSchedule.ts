// L0 — the watcher's one table of lane cadences (D-5862; ARCH-68 #803; spec 2026-10-19 K11, §2.3's clock row).
//
// One row per lane the watcher throttles: its cadence, the clock the throttle reads (as it is today, never as it may
// become), how a second caller is treated while a run is in flight, and the sentence a failure is caught with. The
// mechanism that reads the table is `LaneRunner` (`./laneRunner.ts`, behind `FleetWatcher.runLane`); this module is
// data, so the census and the tick-order pins read it without importing the watcher (a departure from K11's wording,
// which puts the table in `watch.ts`, recorded under D-5862).
//
// A cadence is how often a lane LOOKS; a safety interval is how long a lane WAITS before it acts on what it saw
// (`CHILD_RECLAIM_STALL_MS`, `COLLECT_AUDIT_STALL_MS`, the mail and PR backoffs, `DELEGATION_RECOVERY_RETRY_MS`). The
// two are different facts that happen to share a unit, so a safety interval is never a row and never a row's cadence.
// A clock kept outside this table on purpose (a safety interval, a UTC hour or day spent once, a timer of the composition
// root) is named with its reason in the schedule census's `LANE_SCHEDULE_EXCEPTIONS` (`server/test/consolidationCensus.ts`,
// D-8614), which finds such a clock in the watcher and in the composition root by its shape.

import { RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { TIMER_LANE_PERIOD_MS } from '../../shared/continuity-timers.js';
import { OUTBOX_SEND_DEADLINE_MS } from '../../shared/push-outbox.js';
import { LIMIT_SAMPLE_MS } from '../../shared/loadLines.js';
import { OVERLORD_READINESS_SWEEP_MS } from '../../shared/overlord-readiness.js';

/** The push outbox lane's beat: a refused row's first retry lands 30 to 60 s after the refusal (plan Task 2). */
export const OUTBOX_LANE_PERIOD_MS = 30_000;
/** The response lane's beat (Table 11.5's ten-minute `responses` cadence): it seals and deletes, and nothing waits on it. */
export const RESPONSES_LANE_PERIOD_MS = 10 * 60_000;

/** The catalogue lane's cadence (design 2026-09-20 §7), the SCHEDULED poll's own: `catalogue.ts` re-exports it, so
 *  `routes.ts`'s refresh-door interval derives `SCHEDULED_POLLS_PER_HOUR` from the SAME constant the watcher polls on
 *  (D-3218, D-3404), never a second copy. GitHub's unauthenticated listing budget is 60 requests an hour per IP and
 *  a 304 still spends one, so every 30 minutes is 2 scheduled polls an hour, leaving the rest of the budget to
 *  `POST /api/updates/refresh`. */
export const CATALOGUE_POLL_INTERVAL_MS = 30 * 60_000;

/** The Linear plan sync's beat (D-8182, Linear hierarchy §5.2): a tick takes the programmes due past their debounce. */
export const PLAN_SYNC_BEAT_MS = 5_000;
/** The weekly replay quiz lane's look (Overlord W1a, the replay quiz piece): once a day. The item it raises is weekly by its own
 *  key (the ISO week), so a day only bounds how late in a week the item appears. */
export const QUIZ_LANE_PERIOD_MS = 86_400_000;
/** The forecast lane's look (Overlord W2 forecasts A): once a minute, so a seal lands within a minute of its boundary, and
 *  forecasts B's spend arm reads a closed run's session before its workspace is reclaimed. */
export const FORECAST_LANE_PERIOD_MS = 60_000;
/** The done-test lane's look (Overlord W2 done tests B, DT12): once a minute, so news (a run's close stamps none) is seen
 *  within a minute, and a blocked request or an open parent a failed read held is measured again within one. */
export const DONE_TEST_LANE_PERIOD_MS = 60_000;
/** The invariant monitor's cadence (Overlord spec §10.4; `invariants` row): a minute, and the table invariants' own sweep, ten
 *  minutes, for the rows whose tables stamp no line. Starting values. */
export const INVARIANT_SWEEP_MS = 60_000;
export const INVARIANT_TABLE_SWEEP_MS = 10 * 60_000;
/** The decision model's anchor-set lane's look (Overlord W2, the decision model PR B): once a day, the quiz lane's period by
 *  reference. The anchors are re-asked daily because drift is counted in days (question 10: 4 of 20 moved against the line's
 *  baseline), and the maintenance cap that bounds a pass is a UTC day's, so a pass that runs short resumes the next day. */
export const DECISION_ANCHOR_PERIOD_MS = QUIZ_LANE_PERIOD_MS;
/** The label lane's look (Overlord W2, the label queue, LQ1): once a day, the quiz lane's period by reference. The pick is keyed
 *  on the UTC ISO week, so a daily look keeps a restart from skipping one, and a case recorded mid-week is carded that week. */
export const LABEL_LANE_PERIOD_MS = QUIZ_LANE_PERIOD_MS;

/** The server's own server-caps beat: once a minute, a third of `SERVER_CAPS_LEASE_S`, so one missed write never turns
 *  an arm off. The fleet node's writer (`ccd-update-sync.timer`, `OnUnitActiveSec=60s`) keeps the same period.
 *  `serverCaps.ts` re-exports it. */
export const SERVER_CAPS_WRITE_MS = 60_000;

/** The fourth lane. A ccd install is a deliberate act by a human who is waiting, so a minute is the longest anyone
 *  should have to wonder whether the fleet noticed, and the agent's stat gate means an unchanged ccd costs a stat,
 *  not a bash process. */
export const CAPS_REFRESH_MS = 60_000;

/** The inventory lane (design 2026-09-20 §8): seven small ~/.ccrc reads per node, lstat-gated and budget-bounded,
 *  once a minute, and at once after a `ready` frame (`triggerInventory`, wired in `index.ts`). */
export const UPDATE_INVENTORY_MS = 60_000;

/** Task sweeps read every task file of every session, so they run on their own slower clock than the 2 s pane poll: a
 *  plan advances on the scale of minutes, and the fleet chip is a glance, not a readout. The open session's own stream
 *  reads its list every tick, so the screen you're looking at stays live regardless. */
export const TASK_SWEEP_MS = 10_000;

/** The usage sidecar lane's own clock (routing slice 0), the task sweep's shape: a sidecar is fresh for `USAGE_FRESH_S`
 *  (30 minutes), so re-reading it every 2 s tick would buy nothing for the cost of one agent round trip per session in
 *  remote mode. */
export const USAGE_SWEEP_MS = 60_000;

/** The naming lane. Naming does NOT ride the 2 s tick: a title that appears ten seconds late costs nothing, and reading
 *  transcripts thirty times a minute to learn nothing costs real work (`claimTitleRead`'s docstring has the arithmetic:
 *  roughly 7.7 MB/min across the agent link at this cadence, five times that on the tick). */
export const NAME_SWEEP_MS = 10_000;

/** The census lane. A disagreement between sources is a human-timescale event (a rename, a hand-made worktree, a run
 *  left open) and each sweep reads `<projectsRoot>/<project>/.git/worktrees/` per project, so it runs six times slower
 *  than the name sweep. */
export const DIVERGENCE_SWEEP_MS = 60_000;

/** The journal mirror's lane (child-reclamation wave 6; build 9 wave 4). Short, because a destruction's intent and
 *  outcome pair should be visible while the operator is still looking at the screen. EXPORTED because `mirror.ts`
 *  cannot import it (L3 importing L4), so the staleness window is passed in from the one construction site;
 *  `watch.ts` re-exports it for the suites that import it from there. */
export const LC_SWEEP_MS = 5_000;

/** D13's two ledger lanes. The floor scan reads every plan and spec of every registry-named project, so it runs
 *  hourly; reconcile reads only the plans of projects with open allocations, every 15 minutes, because `landed` is the
 *  signal a coordinator watches for. */
export const LEDGER_FLOOR_SWEEP_MS = 3_600_000;
export const LEDGER_RECONCILE_SWEEP_MS = 900_000;

/** F3's lane. Ten minutes: slower than the divergence census because the answer only changes when someone installs a
 *  skill or edits a token, and faster than the ledger floor's hour because an operator waiting to start a program is
 *  watching this one. EXPORTED so its own suite advances by the real constant; `watch.ts` re-exports it. */
export const READINESS_SWEEP_MS = 600_000;

/** The PR lane. 8 projects x 1 call / 120 s is ~240 GraphQL calls an hour against a 5000/hr budget with ~4900 free,
 *  about 5%; measured latency 0.51-0.69 s per call. `PR_SWEEP_ACTIVE_MS` is the row's other cadence, chosen by the
 *  lane while any project has an open PR whose checks are pending. */
export const PR_SWEEP_MS = 120_000;
export const PR_SWEEP_ACTIVE_MS = 30_000;

/** The ceiling of the PR and mail backoffs (15 minutes). A SAFETY interval, not a cadence: it lives here only because
 *  `PR_SWEEP_STUCK_MS` follows it and the table cannot import the watcher. */
export const PR_BACKOFF_MAX_MS = 900_000;

/** How long one PR sweep may be in flight before the next is allowed to start anyway: the row's `staleAfterMs`. In
 *  local mode `realRunner` passes no timeout to `execFile`, so nothing bounds the awaited `ccd` call and a wedged `gh`
 *  would otherwise hold the single flight shut for the process's lifetime. Same 15 minutes as the backoff ceiling: far
 *  longer than any real sweep, short enough that wedged is not permanent. A safety interval, never a cadence. */
export const PR_SWEEP_STUCK_MS = PR_BACKOFF_MAX_MS;

/** Build 9 wave 7 (D12): the claim lease's lanes. 60 s: a 45-minute lease does not need the 2 s tick, and the divergence
 *  census already argues this cadence. Renew and lapse each keep their own row so neither starves the other's first run. */
export const CLAIM_SWEEP_MS = 60_000;

/** The stall watch's lane (spec 2026-09-29 §4.2, §10). It runs at `CLAIM_SWEEP_MS`'s cadence, for that constant's reason:
 *  a threshold of the quiet time (2 h built-in, 30 min at the least, stall watch settings §7) does not need the 2 s tick.
 *  A DECLARED REFERENCE (the row's `derivedFrom`), never a second literal. EXPORTED for its suite; `watch.ts` re-exports it. */
export const STALL_SWEEP_MS = CLAIM_SWEEP_MS;

/** `idle-compact-nudge` (D-5373): the lane's own clock. A nudge waits out `IDLE_NUDGE_SETTLE_MS` (30 s) anyway, so a 10 s
 *  beat costs at most one beat of extra delay; the transcript tail is re-read only when the file changed. */
export const IDLE_NUDGE_SWEEP_MS = 10_000;

/** The mail lane (the seventh; spec:159 fixes the cadence). Ten seconds is not how fast mail should arrive, it is how
 *  often the lane is allowed to ASK: delivery is bounded below by `MAIL_PACE`'s quiet time (`coord/mailPace.ts`), so mail lands at a turn boundary. */
export const MAIL_SWEEP_MS = 10_000;

/** The ask-release lane's own self-throttle (RULING F4, task-7-brief): not how fast a lapsed hold fires (that ceiling is
 *  `ASK_GRACE_MS`, measured in minutes) but how often the lane is allowed to ASK, as `MAIL_SWEEP_MS` is for mail. */
export const ASK_SWEEP_MS = 10_000;

/** The approvals lane's daily prune of the approval inputs and the asks' question text (D-5298). The lane itself
 *  (`sweepApprovals`: lapse, ceiling, deferred pushes) has NO throttle and runs on every tick; only this block is a row. */
export const APPROVAL_PRUNE_MS = 86_400_000;

/** The drift reconciler's beat (D-5922, spec §4.1): fifteen minutes, the ledger reconcile's own, a read-and-record pass. */
export const DRIFT_SWEEP_MS = 900_000;

/** The daily digest's beat (D-5300): once a minute at most it looks for a settled day. */
export const DIGEST_BEAT_MS = 60_000;
/** The act journal's head-signing beat (Overlord W2, act journal A): hourly, keyed on the digest's own day, so a day's head is
 *  recorded within an hour of its first act and the digest reads the same day's. A beat with today's row standing reads no file. */
export const ACT_HEAD_SIGN_BEAT_MS = 3_600_000;

/** The child-reclaim lane (child-reclamation wave 4, spec §5.7). The
 *  census's cadence, for the census's reason — a child's eligibility moves on
 *  human timescales (a run closes, a re-dispatch binds) — and the
 *  TWICE-OBSERVED rule is measured in these intervals: a child must read
 *  eligible on two passes at least this far apart before anything is
 *  composed. It is also the base of the failure backoff (spec §5.9: "retries
 *  back off in between"). The collector, the expiry lane and the dead-coordinator lane run at the same cadence, as
 *  siblings on the same tick. EXPORTED so its suite advances by the real constant; `watch.ts` re-exports it. */
export const CHILD_RECLAIM_SWEEP_MS = 60_000;

/** The temp-root collector's observation interval (spec §5.10): the lane spends a token only when its executor's own
 *  audit ARRIVED at least this long after an earlier audit of the id answered that same token, on this process's
 *  monotonic clock. The child lane's cadence, for that lane's reason, and DERIVED from it, never a second literal; L1
 *  takes it as an argument (it imports no L4 constant). EXPORTED for its suite; `watch.ts` re-exports it. */
export const COLLECT_OBSERVE_INTERVAL_MS = CHILD_RECLAIM_SWEEP_MS;

/** The stop-done lane's cadence (D-5370), the `run-done` sleep policy's: declared here, the L0 table, which cannot import
 *  an L1 file (the precedent of `CATALOGUE_POLL_INTERVAL_MS`); `stopDone.ts` re-exports it (D-7045). */
export const STOP_DONE_SWEEP_MS = 60_000;

/** Hibernation's cadence (D-5242), the `idle-hours` sleep policy's: declared here for the same reason; `coord/hibernate.ts`
 *  re-exports it (D-7045). */
export const HIBERNATE_SWEEP_MS = 5 * 60_000;

/** The checks lane's beat (PR landing in ccrc, stage 1): the fastest a project's read cadence goes. */
export const LANDING_CHECKS_BEAT_MS = 30_000;

/** The landing radar lane's look (landing order wave 4b, D-7481): the radar's own timer ticks every 5 minutes, so a 60 s
 *  look keeps the fleet frame's `landing` within one tick of the `probe` file. The pass's read deadline is half of it. */
export const LANDING_RADAR_SWEEP_MS = 60_000;

/** The disk alarm's clock (D-6615, spec §2.5): one `statfs` pass a minute. Declared here, the L0 table, which cannot
 *  import an L4 file; `diskAlarmLane.ts` re-exports it (D-7895). */
export const DISK_SWEEP_MS = 60_000;

/** The tmp sweep census lane's clock (D-6624, spec §2.1): the census is read and its mail queued every 5 minutes. Declared
 *  here for the reason `DISK_SWEEP_MS` is; `tmpSweepLane.ts` re-exports it (D-7895). */
export const TMP_SWEEP_CENSUS_MS = 5 * 60_000;

/** The stale-archive arm's cadence (D-6643, spec §2.7.5): hourly, which is also the gap between the two sightings a row
 *  needs. Declared here for the reason `DISK_SWEEP_MS` is (the L0 table imports no L3 file); `coord/staleArchive.ts`
 *  re-exports it (D-7895). */
export const STALE_ARCHIVE_SWEEP_MS = 60 * 60_000;

/** The stuck verdict's lane (D-8071; spec 2026-11-04 §7, A45): a read-only pass that measures each claimant once and fills the
 *  in-memory reader `RunVerdicts`. A minute, the census's own: a run's reason moves on the scale of an hour at the least, and
 *  a verdict may lag by one pass. It adds no statement to the 2-second tick. */
export const RUN_STUCK_SWEEP_MS = 60_000;
/** The runs-closed notice's drain (D-8073): a minute, as the stuck verdict's pass. */
export const RUN_UNTOLD_SWEEP_MS = 60_000;
/** D-8955: the disk-lane stall alert's beat. Its window is an hour, so a pass every five minutes says it at most five
 *  minutes late; each pass is one bounded journal read and the open items of one programme. */
export const DISK_LANE_STALL_SWEEP_MS = 5 * 60_000;
/** The run-close lane's pass (D-8077, rows E1 and E1r): a minute, the dead-coordinator lane's own sibling cadence. DERIVED from
 *  it by reference (`CHILD_RECLAIM_SWEEP_MS`), never a second literal: R7's budget is "per pass" and a pass is that throttle. */
export const RUN_CLOSE_SWEEP_MS = CHILD_RECLAIM_SWEEP_MS;
/** The adaptive run cap's sample (collaboration design 2026-12-01 section 5, plan Task 9): a minute. It IS `adaptiveCap.ts#ADAPTIVE_SAMPLE_MS`,
 *  declared here for the reason `STOP_DONE_SWEEP_MS` is (the L0 table imports no L1 file); `adaptive-cap-lane.test.ts` pins the two equal. */
export const ADAPTIVE_CAP_SWEEP_MS = 60_000;
/** The admission wake's lane (D-6095): a coordinator the concurrency cap refused is mailed when the cap has room, at most
 *  `WAKE_BURST` a window. Its cadence IS the wake budget's window (`WAKE_WINDOW_MS`, `coord/wakeBudget.ts`), declared here for
 *  the reason `STOP_DONE_SWEEP_MS` is (the L0 table imports no L1 file); `admission-wake.test.ts` pins the two equal. */
export const ADMISSION_WAKE_SWEEP_MS = 60_000;

/** Which clock a throttle reads: the watcher's monotonic clock (`Deps.monotonicMs`) or the wall clock (`Date.now()`). */
export type LaneClock = 'mono' | 'wall';

/** What a caller does when a run is already in flight: `skip` refuses (and, with `staleAfterMs`, abandons a run older
 *  than that), `join` hands back the run in flight, `join-rerun` joins and queues exactly one rerun, `none` lets
 *  runs overlap (the lane has no guard today). */
export type LaneFlight = 'skip' | 'join' | 'join-rerun' | 'none';

export type LaneName =
  | 'caps' | 'catalogue' | 'inventory' | 'landingChecks' | 'landingRadar' | 'landed' | 'fleetTickets' | 'serverCaps'
  | 'tasks' | 'usage' | 'pr' | 'names' | 'divergences' | 'lifecycle' | 'readiness' | 'ledgerReconcile' | 'ledgerFloor' | 'drift'
  | 'claimRenew' | 'claimLapse' | 'stalls' | 'blockWakes' | 'admissionWake' | 'adaptiveCap' | 'idleNudge' | 'mail' | 'mailHold' | 'inboxWake' | 'asks' | 'approvalPrune' | 'digestBeat' | 'pushOutbox'
  | 'childReclaim' | 'collect' | 'archivedExpiry' | 'deadCoordinator' | 'orphanTrees' | 'delegation'
  | 'sleepRunDone' | 'sleepIdleHours' | 'rollIdle' | 'diskAlarm' | 'diskLaneStall' | 'tmpCensus' | 'staleArchive' | 'runStuck' | 'runUntold' | 'runClose' | 'cases' | 'overlaps' | 'generations'
  | 'launchProfile' | 'advisorCount' | 'timers' | 'followUps' | 'sequenceRetention' | 'docCommentsErase' | 'quiz' | 'responses' | 'linearPlanSync' | 'linearDrift' | 'linearMigration' | 'forecasts' | 'labelQueue' | 'decisionAnchors' | 'skillInstall' | 'skillRollout' | 'limitSamples' | 'authorityWitness' | 'invariants' | 'overlordReadiness' | 'doneTests' | 'actHeadSign';

export interface LaneRow {
  readonly name: LaneName | (string & {});
  /** How often the lane looks, in milliseconds. */
  readonly cadenceMs: number;
  /** A second cadence the lane chooses while it has pending work (the PR sweep, while a check is pending). */
  readonly activeCadenceMs?: number;
  /** Set when `cadenceMs` is a reference to another module's constant: the constant, and why the lane follows it. */
  readonly derivedFrom: { readonly name: string; readonly reason: string } | null;
  readonly clock: LaneClock;
  readonly flight: LaneFlight;
  /** On a `skip` row that abandons a stuck run: the age, on the row's clock, past which a run counts as stuck. */
  readonly staleAfterMs?: number;
  /** The lane's catch sentence (`ccrc-server: …`), to which the failure's detail is appended; null when the caller
   *  keeps its own catch or the lane has its own latch. */
  readonly warnKey: string | null;
  /** True when the lane's old field started at `-Infinity`, not `0`: it is due at ANY reading of its clock, a reading
   *  injected by a caller (`sweepDigest(now)`) included. */
  readonly startsDue?: true;
}

// Every row throttles on the monotonic clock: the operator ruled OA-C4 (a) on 2026-10-24 (#803), so the 21 rows that
// throttled on `Date.now()` moved after the expiry and dead-coordinator pair (spec K11, §5.1 rule 1b). A cadence is real
// time: a wall clock stepped back runs a lane at its cadence, and one stepped forward never runs it early. Verdicts keep
// reading the wall clock (an `expiresAt`, a `closedAt`, a digest day); `LaneClock` keeps its 'wall' member for a row that
// might ask for it, and none does.
export const LANE_SCHEDULE: readonly LaneRow[] = [
  { name: 'caps', cadenceMs: CAPS_REFRESH_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  {
    name: 'catalogue', cadenceMs: CATALOGUE_POLL_INTERVAL_MS, derivedFrom: null, clock: 'mono', flight: 'none',
    warnKey: 'ccrc-server: the catalogue poller rejected — this is a bug, poll() should never reject',
  },
  { name: 'inventory', cadenceMs: UPDATE_INVENTORY_MS, derivedFrom: null, clock: 'mono', flight: 'join-rerun', warnKey: null },
  // PR landing in ccrc, stage 1 (spec §3.5): the checks lane looks every 30 s; each project's own read cadence (30 s
  // while an episode is unsettled or red, 120 s otherwise) is the lane's own memory. A pass still running after five
  // minutes (a hung ccd call is bounded by its own timeout) is abandoned, never allowed to hold the lane shut.
  {
    name: 'landingChecks', cadenceMs: LANDING_CHECKS_BEAT_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
    staleAfterMs: 5 * 60_000, warnKey: 'ccrc-server: the landing checks lane failed',
  },
  // Landing order wave 4b: the conflict radar's console half. One listing and one read a project a minute; a pass still
  // running after five minutes is abandoned, like the checks lane's.
  {
    name: 'landingRadar', cadenceMs: LANDING_RADAR_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
    staleAfterMs: 5 * 60_000, warnKey: 'ccrc-server: the landing radar lane failed',
  },
  // Landing order wave 5h: the landed reader. It reads what the PR lane reads, at the PR lane's beat, ten entries a sweep;
  // each entry's own due time is the lane's memory. A sweep still running after the PR lane's stuck age is abandoned.
  {
    name: 'landed', cadenceMs: PR_SWEEP_MS, clock: 'mono', flight: 'skip', staleAfterMs: PR_SWEEP_STUCK_MS,
    warnKey: 'ccrc-server: the landed reader lane failed',
    derivedFrom: { name: 'PR_SWEEP_MS', reason: 'the reader reads what the PR lane reads, at its beat' },
  },
  // D-9206: the fleet-ticket lane files and settles a ticket for a pull request with no run. It reads what the PR lane reads, at
  // its beat, at most five per-pull-request rows a pass; a pass still running after the PR lane's stuck age is abandoned.
  {
    name: 'fleetTickets', cadenceMs: PR_SWEEP_MS, clock: 'mono', flight: 'skip', staleAfterMs: PR_SWEEP_STUCK_MS,
    warnKey: 'ccrc-server: the fleet ticket lane failed',
    derivedFrom: { name: 'PR_SWEEP_MS', reason: 'the reader reads what the PR lane reads, at its beat' },
  },
  { name: 'serverCaps', cadenceMs: SERVER_CAPS_WRITE_MS, derivedFrom: null, clock: 'mono', flight: 'join', warnKey: null },
  { name: 'tasks', cadenceMs: TASK_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'usage', cadenceMs: USAGE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  {
    name: 'pr', cadenceMs: PR_SWEEP_MS, activeCadenceMs: PR_SWEEP_ACTIVE_MS, derivedFrom: null, clock: 'mono',
    flight: 'skip', staleAfterMs: PR_SWEEP_STUCK_MS, warnKey: null,
  },
  { name: 'names', cadenceMs: NAME_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'divergences', cadenceMs: DIVERGENCE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'lifecycle', cadenceMs: LC_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'readiness', cadenceMs: READINESS_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'ledgerReconcile', cadenceMs: LEDGER_RECONCILE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'drift', cadenceMs: DRIFT_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  { name: 'ledgerFloor', cadenceMs: LEDGER_FLOOR_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'claimRenew', cadenceMs: CLAIM_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'claimLapse', cadenceMs: CLAIM_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  {
    name: 'stalls', cadenceMs: STALL_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'CLAIM_SWEEP_MS', reason: 'the stall watch needs no finer beat than the claim lanes it runs after' },
  },
  // Block wakes (P7) are their own lane: they hold no stall-watch arming and no run, so a parked thread wakes with the
  // stall watch off and after its coordinator's last run closed. The cadence follows the stall sweep's.
  {
    name: 'blockWakes', cadenceMs: STALL_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'STALL_SWEEP_MS', reason: 'a block wake needs no finer beat than the sweep it was split from' },
  },
  // The admission wake (D-6095): mails refused coordinators when the cap has room. One pass at a time; it catches its own
  // failure with its own sentence, so no warnKey. Its beat is the wake budget's window (pinned equal in admission-wake.test.ts):
  // the lane wakes at most WAKE_BURST coordinators a window, so a finer beat buys nothing.
  { name: 'admissionWake', cadenceMs: ADMISSION_WAKE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  // The adaptive run cap's sample: one synchronous pass a minute that catches its own failure with its own sentence, so no
  // warnKey. `none`: the pass awaits nothing, so two can never overlap and there is no flight to guard.
  { name: 'adaptiveCap', cadenceMs: ADAPTIVE_CAP_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'idleNudge', cadenceMs: IDLE_NUDGE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  { name: 'mail', cadenceMs: MAIL_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  // The mailhold projection (mid-turn mail spec §3.4, plan Task 4.3; `coord/mailHoldLane.ts`): one pass at a time at the mail
  // lane's cadence by reference. A pass older than 60 s is abandoned, well inside the 120 s renewal margin, so one wedged write
  // never lets a held lease lapse, and the overtaken pass writes nothing more (`mailHoldPass`'s generation). It runs under `mail-disabled` too, where it only clears; a thrown pass is caught here.
  {
    name: 'mailHold', cadenceMs: MAIL_SWEEP_MS, clock: 'mono', flight: 'skip', staleAfterMs: 60_000,
    warnKey: 'ccrc-server: the mailhold lane failed',
    derivedFrom: { name: 'MAIL_SWEEP_MS', reason: 'a hold appears and clears with mail, so the projection looks as often as the mail lane does' },
  },
  // The Overlord inbox's coalesced wake (W1 inbox piece, Task 4; `coord/overlordInboxWake.ts`): one pass at a time at the mail lane's
  // cadence by reference; it queues at most one `inbox-wake` mail a pass, and a thrown pass is caught here.
  {
    name: 'inboxWake', cadenceMs: MAIL_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the inbox wake lane failed',
    derivedFrom: { name: 'MAIL_SWEEP_MS', reason: 'the wake rides the mail lane, so looking more often than the mail lane delivers buys nothing' },
  },
  { name: 'asks', cadenceMs: ASK_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  // The prune's failure is caught by `sweepApprovals`' own try (its sentence names the whole sweep), so no warnKey.
  { name: 'approvalPrune', cadenceMs: APPROVAL_PRUNE_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  { name: 'digestBeat', cadenceMs: DIGEST_BEAT_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null, startsDue: true },
  // The act journal's signed head (Overlord W2, act journal A, §7.6): one row a day, at most once an hour; the pass never throws
  // and keeps its own warn line (`coord/overlordActHeadLane.ts`), so no warnKey.
  { name: 'actHeadSign', cadenceMs: ACT_HEAD_SIGN_BEAT_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null, startsDue: true },
  // The push outbox (Overlord §6.7, Table 11.1c; W1): the held items' reach, every due row sent once per claim, and the purge.
  // One pass at a time; a pass older than two send deadlines is abandoned, since each send has its own deadline timer.
  { name: 'pushOutbox', cadenceMs: OUTBOX_LANE_PERIOD_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
    staleAfterMs: 2 * OUTBOX_SEND_DEADLINE_MS, warnKey: 'ccrc-server: the push outbox lane failed' },
  // The response lane (Overlord §4.3, Table 11.1c, Table 11.5; W1 responses B): seals each response row once its window
  // closes and deletes rows past the operator's retention. One pass at a time; it holds no deadline timer, so a pass older
  // than two periods is abandoned.
  { name: 'responses', cadenceMs: RESPONSES_LANE_PERIOD_MS, derivedFrom: null, clock: 'mono', flight: 'skip',
    staleAfterMs: 2 * RESPONSES_LANE_PERIOD_MS, warnKey: 'ccrc-server: the responses lane failed' },
  // The four lanes that select destructive acts. Child reclaim is the census's own cadence; the other three are its siblings on
  // the same tick, at the same cadence, and follow it by reference. All four throttle on the monotonic clock (spec K11, §5.1
  // rule 1b: a cadence is real time, so a wall clock stepped back must not hold a lane for the step, nor one stepped forward
  // run it early); the expiry and dead-coordinator lanes moved there from `Date.now()` in a commit of their own, and their
  // verdicts keep reading the wall clock. Child reclaim has no guard (a pass overtaken while it gathers
  // is dropped by its own pass counter), the collector keeps one pass at a time, and the dead-coordinator lane hands its pass to
  // the shutdown seal (`inFlight`). Their failures reach `tick`'s own catch, so no row warns.
  { name: 'childReclaim', cadenceMs: CHILD_RECLAIM_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  {
    name: 'collect', cadenceMs: CHILD_RECLAIM_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'childReclaim', reason: 'a sibling of the child lane on the same tick; its observation interval is the same real time' },
  },
  {
    name: 'archivedExpiry', cadenceMs: CHILD_RECLAIM_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'childReclaim', reason: 'a sibling of the child lane on the same tick, under the same switch' },
  },
  {
    name: 'deadCoordinator', cadenceMs: CHILD_RECLAIM_SWEEP_MS, clock: 'mono', flight: 'join', warnKey: null,
    derivedFrom: { name: 'childReclaim', reason: 'a sibling of the child lane on the same tick, under the same switch' },
  },
  // The orphan-worktree lane (fleet disk retention, D-6631): the fifth of the same-tick siblings, its beat moved here from a
  // `lastOrphanTreeSweep` field of the watcher (GitHub #1279) with the clock, cadence and flight it had: monotonic, one pass a
  // cadence, passes may overlap (`OrphanTreeSweep` refuses its own second), and its failure reaches `tick`'s own catch.
  {
    name: 'orphanTrees', cadenceMs: CHILD_RECLAIM_SWEEP_MS, clock: 'mono', flight: 'none', warnKey: null,
    derivedFrom: { name: 'childReclaim', reason: 'a sibling of the child lane on the same tick, shadow until its own switch' },
  },
  // The delegation lane (wave 3): the census's cadence, followed by reference. One pass at a time (a call beside a running pass
  // is refused); the lane catches its own failures with sentences of its own, so no row warns. It spends the cadence only once
  // it has a census to read (`kick` hands it back otherwise), which is why the lane, not `run`, decides what a throttled call is.
  {
    name: 'delegation', cadenceMs: DIVERGENCE_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'DIVERGENCE_SWEEP_MS', reason: 'the lane reads each census pass once, so it follows the census\'s own beat' },
  },
  // The two sleep lanes (ARCH-43, D-7045): `SLEEP_LANES`' rows name them (`run-done`, the stop-done lane, D-5370;
  // `idle-hours`, hibernation, D-5242), and `FleetWatcher.sweepSleep` starts each through its own row, never awaiting
  // the other. Each starts due, keeps one pass at a time (its own flight, never one shared by both) and catches its own
  // failure with its own sentence, so no row warns. They moved here from `Date.now()` under OA-C4 (a) (#803), whose
  // cover of these two lanes the operator ruled on 2026-10-26 (D-7052).
  { name: 'sleepRunDone', cadenceMs: STOP_DONE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  { name: 'sleepIdleHours', cadenceMs: HIBERNATE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  // D-7452: the automatic coordinator roll runs inside hibernation's clock (binary-lifecycle spec §7.4), one pass at a time.
  {
    name: 'rollIdle', cadenceMs: HIBERNATE_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'sleepIdleHours', reason: 'the roll shares hibernation\'s gate and its clock' },
  },
  // The disk-retention beats (D-7895, GitHub #1391): each kept a `Date.now()` throttle in its own class after the
  // consolidation moved it out of the watcher (#1279), and each is a row now, on the monotonic clock (OA-C4 (a), #803),
  // with the flight it had. Their verdicts keep reading the wall clock. The disk alarm (D-6615) starts due, lets passes
  // overlap as it always has (a pass spends its minute before it awaits anything), and never rejects, so no row warns;
  // `tick` dispatches it above the registry read's fail-shut return.
  { name: 'diskAlarm', cadenceMs: DISK_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  // The disk-lane stall alert (D-8955): one pass at a time, beside the disk alarm above the registry read's fail-shut
  // return; its pass catches its own failure with its own sentence, so no warnKey.
  { name: 'diskLaneStall', cadenceMs: DISK_LANE_STALL_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  // The tmp sweep census (D-6624) starts due as it always has, lets passes overlap, and its pass never rejects; `tick`
  // dispatches it beside the disk alarm, on the last good registry listing.
  { name: 'tmpCensus', cadenceMs: TMP_SWEEP_CENSUS_MS, derivedFrom: null, clock: 'mono', flight: 'none', warnKey: null },
  // The stale-archive arm (D-6643) starts due and keeps one pass at a time: its `sweeping` guard is this row's `skip`, with no
  // stuck-run age (a pass in flight was never abandoned). Its pass catches its own failure with its own sentence, so no warnKey.
  { name: 'staleArchive', cadenceMs: STALE_ARCHIVE_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  // The stuck verdict (D-8071, spec 2026-11-04 §7, A45): READ-ONLY, one pass at a time, on the registry pass. Its pass catches
  // its own failure with its own sentence, so no warnKey.
  { name: 'runStuck', cadenceMs: RUN_STUCK_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  // The runs-closed notice (D-8073, spec §11.7): one pass at a time; its pass catches its own failure, so no warnKey.
  { name: 'runUntold', cadenceMs: RUN_UNTOLD_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: null },
  {
    name: 'cases', cadenceMs: DRIFT_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the case lane failed',
    derivedFrom: { name: 'DRIFT_SWEEP_MS', reason: 'a read-and-record pass over durable rows, as the drift reconciler is; a case needs days of evidence, so the beat only bounds how late it is recorded' },
  },
  // The overlaps arm (Overlord spec §5.5 and §5.6, Table 11.1c; W2, plan w2-overlaps.md Task 4): one read-and-record pass at a
  // time over the refused claims' record, the radar's map and the claims history. In PR A it records pairs and sends nothing.
  {
    name: 'overlaps', cadenceMs: LANDING_RADAR_SWEEP_MS, clock: 'mono', flight: 'skip', staleAfterMs: 5 * 60_000,
    warnKey: 'ccrc-server: the overlaps arm failed',
    derivedFrom: { name: 'landingRadar', reason: 'the arm reads the radar\'s map, which changes no faster than the radar lane writes it' },
  },
  // The run-close lane (D-8077, spec 2026-11-04 §12; the ruled plan's W1): one pass at a time, on the dead-coordinator lane's
  // own cadence by reference. It starts in shadow, writes the `closes` map the screen counts down on, and closes only once the
  // operator arms its group. Its pass catches its own failure, so no warnKey.
  {
    name: 'runClose', cadenceMs: RUN_CLOSE_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: null,
    derivedFrom: { name: 'childReclaim', reason: 'its R7 budget is per pass, and a pass is the destructive lanes\' shared one-minute throttle' },
  },
  // The generations lane (Overlord spec §3.3.11, Table 11.1c "The renewal lane"; W1a): one read-and-record pass at a time, at
  // the renewal lane's period by reference, because its observed-time step cap is two of these periods. In shadow it mints
  // and records and acts on no session. Its pass catches nothing of its own, so a thrown pass is caught here.
  {
    name: 'generations', cadenceMs: RENEWAL_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the generations lane failed',
    derivedFrom: { name: 'RENEWAL_LANE_PERIOD_MS', reason: 'observed time advances by at most two of the lane\'s periods a step (observedStepCapMs), so the row runs at the period the cap is computed from' },
  },
  // The launch-profile lane (Overlord spec §3.6 H1, W1a launch profiles PR B): one pass at a time, at the usage lane's
  // cadence by reference, the plan's choice. It writes routes only once its Shadow lanes row is live, at most five a pass.
  {
    name: 'launchProfile', cadenceMs: USAGE_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the launch-profile lane failed',
    derivedFrom: { name: 'USAGE_SWEEP_MS', reason: 'the lane reads the usage sidecar\'s window, which changes no faster than that lane reads it, and a route it writes is applied only at the session\'s next launch' },
  },
  // The coordinator advisor's count lane (plan 2026-11-23-coordinator-advisor PR C, D-8971): one pass at a time, at the usage
  // lane's cadence by reference. It reads advised coordinators' transcripts forward and records their calls; a thrown pass is caught here.
  {
    name: 'advisorCount', cadenceMs: USAGE_SWEEP_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the advisor count lane failed',
    derivedFrom: { name: 'USAGE_SWEEP_MS', reason: 'a daily cap needs the count within minutes, and the launch-profile lane that reads it runs at this cadence' },
  },
  // The timers lane (Overlord spec §3.3.12, Table 11.1c; W1a): one pass at a time, once a minute. It cleans up, fires each due
  // timer with its one mail in one transaction and purges; a thrown pass is caught here.
  { name: 'timers', cadenceMs: TIMER_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the timers lane failed', derivedFrom: null },
  // The sequence's retention lane (Overlord spec §10.4, Table 11.5b's 90 days by the wall clock; `coord/sequenceRetentionLane.ts`):
  // one pass at a time, hourly; a pass deletes at most SEQUENCE_PRUNE_BATCH lines, so a long-stopped server catches up over a
  // few passes. The throttle is monotonic, as every row's is; the verdict reads the wall clock through the time port.
  { name: 'sequenceRetention', cadenceMs: 60 * 60_000, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the sequence retention lane failed' },
  // The section comments' erase lane (spec 2026-11-30 §9's retention, 90 days by the wall clock; `coord/docCommentsEraseLane.ts`;
  // D-9227): one pass at a time, hourly. No sweep on `main` erased rows like these, so this is a row of its own; a restore that
  // brings erased words back is erased again on the next pass. The throttle is monotonic; the verdict reads the wall clock.
  { name: 'docCommentsErase', cadenceMs: 60 * 60_000, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the doc comments erase lane failed' },
  // `invariants`: the invariant monitor's runner (Overlord spec §10.4, Table 11.1c; `coord/invariantLane.ts`). One pass at a time,
  // a minute; a pass gathers only when the sequence head moved, or at INVARIANT_TABLE_SWEEP_MS for the table invariants (I2, I7,
  // I17 read tables that stamp no line). Shadow until its row of the Shadow lanes card is Live.
  { name: 'invariants', cadenceMs: INVARIANT_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the invariant monitor failed' },
  // `overlordReadiness`: the Overlord's readiness word (Overlord spec §6.4, C23, H20; `coord/overlordReadinessLane.ts`). One pass at a
  // time, ten seconds (the mail and asks lanes' cadence, plan question 5); a pass stuck past a minute is abandoned, so a hung producer
  // read never freezes the word: the read door serves `stale` after READINESS_FRESH_MS with no pass.
  { name: 'overlordReadiness', cadenceMs: OVERLORD_READINESS_SWEEP_MS, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 60_000, warnKey: 'ccrc-server: the Overlord readiness lane failed' },
  // The weekly replay quiz lane (Overlord spec §3.3.9 C52, Table 11.1c; W1a, plan `w1a-replay-quiz.md` Task 4): it looks once a
  // day and raises at most one operator item an ISO week, keyed by the week (`quiz.ts#quizLaneVerdict`); a thrown pass is
  // caught here. It raises nothing while the record path is absent (`QUIZ_RECORD_READY`).
  { name: 'quiz', cadenceMs: QUIZ_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the quiz lane failed', derivedFrom: null },
  // The follow-up lane (Overlord W2, plan `w2-follow-up.md` Task 5, FU10, C65): once a minute on the monotonic clock, one pass at a time,
  // a row of its own and never the timers row (a follow-up is not a timer). It re-times and moves open requests through the request
  // store's bookkeeping and move writers (`coord/followUpLane.ts`); it sends no mail and raises no item. `followUpAt` is a stored wall
  // time, so each pass compares it with one `Clock.wall()` reading; the row's clock only governs the cadence. A thrown pass is caught here.
  { name: 'followUps', cadenceMs: 60_000, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the follow-up lane failed', derivedFrom: null },
  // The Linear plan sync (D-8182): one tick at a time. A tick's deadline plus one call's timeout stays under `staleAfterMs`, and
  // a tick restarted as stuck only joins the passes in flight (`planSync.ts`), so a restart never sends a second write.
  { name: 'linearPlanSync', cadenceMs: PLAN_SYNC_BEAT_MS, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 120_000, warnKey: 'ccrc-server: linear plan sync failed' },
  // The Linear drift pass (D-8183, §7.2): one tick a minute, and it takes at most ONE managed workspace whose own pass period
  // (`DRIFT_PASS_MS`, thirty minutes) has passed, so most beats read nothing; with no managed team it makes no call at all. A tick
  // is a handful of reads and one restore flight per programme met, bounded by `staleAfterMs`; a tick the runner restarts as
  // stuck finds the first still running (`DriftPass` returns at once) and never starts a second pass.
  { name: 'linearDrift', cadenceMs: 60_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 600_000, warnKey: 'ccrc-server: linear drift pass failed' },
  // D-8186: the per-team migration (Linear hierarchy design §10): mails for a map, applies an approved map, runs a put back asked for.
  { name: 'linearMigration', cadenceMs: 30_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 600_000, warnKey: 'ccrc-server: linear migration failed' },
  // The worker skill's self-install (D-8126, wave A7-5; `coord/skillInstallLane.ts`): one pass at a time, every 15 s, so an
  // install follows its dispatch's `skill-preflight:absent` within one beat. A pass runs at most `SKILL_INSTALL_PER_PASS`
  // verbs, each under `SKILL_ENSURE_DEADLINE_MS` (60 s), which `staleAfterMs` stays above, and never two on one home at once
  // (an overdue call holds its account until it settles); a thrown pass is caught here.
  { name: 'skillInstall', cadenceMs: 15_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 300_000, warnKey: 'ccrc-server: the skill self-install lane failed' },
  // The coordinator skill's rollout mail (D-8126, wave A9-3; `coord/skillRolloutLane.ts`): one pass at a time, every 30 s,
  // until a pass settles (every running coordinator told once, durably), then each beat returns at once. A pass is a few
  // synchronous reads and mails per claimant, far inside `staleAfterMs`; a thrown pass is caught here.
  { name: 'skillRollout', cadenceMs: 30_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 120_000, warnKey: 'ccrc-server: the skill rollout lane failed' },
  // The forecast lane (Overlord W2 forecasts A; spec Table 11.1d; plan `w2-forecasts-health.md` Task 4): one pass at a time,
  // once a minute, on the monotonic clock (no row is on the wall clock; review 2265, F4). It seals each closed work run at its
  // boundary and scores each seal at its 85% date (`coord/forecastLane.ts`); a thrown pass is caught here.
  { name: 'forecasts', cadenceMs: FORECAST_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the forecast lane failed', derivedFrom: null },
  // The done-test lane (Overlord W2 done tests B; plan `w2-done-tests.md` §8, DT12): one pass at a time, once a minute, on the
  // monotonic clock. It closes a request whose done test passed and re-measures every blocked request and open parent through the
  // move writer's follow-on walk (`coord/doneTestLane.ts`); it moves nothing but through that writer. A thrown pass is caught here.
  { name: 'doneTests', cadenceMs: DONE_TEST_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the done-test lane failed', derivedFrom: null },
  // The label lane (Overlord W2, plan `w2-label-queue.md` Task 4, Q16, LQ1): once a day on the quiz lane's period by reference,
  // due at boot, it picks at most ten cards a UTC ISO week for the operator (`coord/labelQueueLane.ts`). It sends no mail and
  // pushes nothing, and every row ships `off`, so it picks nothing until the operator switches a row to shadow. A thrown pass is
  // caught here.
  {
    name: 'labelQueue', cadenceMs: LABEL_LANE_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the label lane failed', startsDue: true,
    derivedFrom: { name: 'QUIZ_LANE_PERIOD_MS', reason: 'the pick is keyed on the week, and a daily look keeps a restart from skipping one' },
  },
  // The limit sampler (Overlord W1 serviceability PR B, `limitSampler.ts`; index question 8): every five minutes, the tick's own
  // reading of every Anthropic account into `limit_samples`, one row per reading; it adds no read. A thrown pass is caught here.
  { name: 'limitSamples', cadenceMs: LIMIT_SAMPLE_MS, derivedFrom: null, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the limit sampler failed' },
  // The decision model's anchor-set lane (Overlord W2, plan `w2-decision-model.md` Task 9, Table 11.1c): one pass at a time, once a
  // day on the quiz lane's period by reference. It re-asks the anchors, admits lines and runs the canary through `gatherDecisions`
  // on the maintenance count, holds an armed row that drifted, and asks nothing of a row that is off, so every row ships quiet.
  // A pass catches a throw in one row and goes on; a thrown pass is caught here.
  {
    name: 'decisionAnchors', cadenceMs: DECISION_ANCHOR_PERIOD_MS, clock: 'mono', flight: 'skip', warnKey: 'ccrc-server: the decision anchors lane failed',
    derivedFrom: { name: 'QUIZ_LANE_PERIOD_MS', reason: 'drift is counted in days against a UTC-day maintenance cap, so the lane looks once a day, as the quiz lane does' },
  },
  // The authority witness lane (Overlord W1 authority journal, plan Task 6, question 8): once a minute, one exchange with the agent
  // at a time (the exchange coalesces its own callers; the lane only nudges it). `staleAfterMs` is twice the witness op's 15 s
  // deadline, so a flight that outlived two deadlines is abandoned. The exchange never rejects; a thrown nudge is caught here.
  { name: 'authorityWitness', cadenceMs: 60_000, derivedFrom: null, clock: 'mono', flight: 'skip', staleAfterMs: 30_000, warnKey: 'ccrc-server: authority witness lane failed' },
];

export function laneRow(name: string): LaneRow {
  const row = LANE_SCHEDULE.find((r) => r.name === name);
  if (row === undefined) throw new Error(`LANE_SCHEDULE has no lane named ${name}`);
  return row;
}
