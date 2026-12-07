// The session header's view (W2 Task S7a, D-5471): everything `SessionHeader` shows, derived in one pure function.
//
// Both skins' session chrome render from this (Refined's short header, S7c; Instrument's header row, S12), so a word,
// a chip or its order changes in one place. It is the header's own derivation moved out, not a second one: the bucket
// and its `dead` override, the status word, the chips in the order the header draws them, the ⋯ menu's items
// (`sessionMenu`, the menu's own reader, each with its command id) and Stop's state. The hooks stay in the part: it
// passes the clock (`now`, ticking at `headerTickMs`) and the pointer query (`finePointer`) in.
//
// The header draws one line from it (session overview card, plan wave D): the crumb and title, the status, the row's fault
// (`fault`) and the doors. The other chips (`chips`: who it works for, the lane, the model and effort, the details…) are
// the overview card's Session and Programme sections', read through `headerChip`, the one reader.
import { advisorLineOf, type AdvisorLine } from '../fleet/advisorWords';
import {
  backgroundWork, backgroundWords, isArchivedRow, sessionWithCoordinator, withCoordinatorWords,
  type FleetSession, type RosterWire, type RouteField, type SessionBucket, type SessionStatus,
} from '../../../shared/api';
import { restartWords, type RestartWords } from '../lib/restart';
import { programmeIsOpenable, programmePath } from '../lib/routes';
import { accountLabel } from '../lib/accounts';
import { sessionLabel } from '../fleet/sessionLabel';
import { hibernatedSince } from '../fleet/hibernated';
import { providerRetryNote } from '../fleet/providerRetryWords';
import {
  cardFacts, contextFact, headerMetaHasCells, headerStatusWord, WAITING_ON_WORKERS_TITLE, waitingOnWorkers,
} from '../fleet/sessionFacts';
import type { Coordination } from '../fleet/fleetTree';
import type { Fact, SessionFactSet } from '../fleet/sessionFacts';
import { liveStatus } from './liveStatus';
import { sessionMenu, type SessionMenuEntry } from './sessionMenu';

/** The effort chip's word before the pane reports an effort. The routing line says the same word on its effort door
 *  (`routingLine.ts`), so it is spelled here once. */
export const UNREAD_EFFORT = 'set effort';
/** The model chip's word before the pane reports a model (the old Routing section's "not read yet"; `routingLine.ts` says it
 *  too, from here). */
export const UNREAD_MODEL = 'not read yet';

export interface SessionHeaderViewInput {
  session: FleetSession | null;
  status: SessionStatus | null;
  statusUpdatedAt: number | null;
  queuedField?: RouteField | null;
  fallback?: { title: string; crumb?: string | null; wrapper: string };
  roster?: readonly RosterWire[];
  repo?: string | null;
  coordination?: Coordination | null;
  facts?: SessionFactSet | null;
  /** The part's clock (`useNow(headerTickMs(…))`). */
  now: number;
  /** `(pointer: fine)`: where a physical Escape key exists the Stop cap is absent. */
  finePointer: boolean;
  /** The session's programme, its slug (`sessionProgramme`, read off its fleet row and the runs) and its title
   *  (`programmeTitle`), or `null`/absent: in none. */
  programme?: { readonly slug: string; readonly title: string } | null;
  /** What the routing record says of each field beyond its value, in words (`routingLine`'s `chipMarks`, wave 231): the
   *  model and effort chips' pending marks say them. Absent: nothing to say. */
  marks?: ChipMarks;
}

/** The words the model and effort chips' pending marks say for the routing record (wave 231, spec §2.8: the Routing section
 *  that said them is gone): what is asked and not read back yet, else a field the lane sets, else a field that could not
 *  be read; null for a field with none of these. */
export interface ChipMarks {
  readonly model: string | null;
  readonly effort: string | null;
  /** The effort chip's word for an effort the pane has not read (desktop polish wave 232, carry F5 of the card trim review,
   *  the coordinator's ruling): the lane's word when the lane sets effort, as the Routing section's effort door said it,
   *  and then `effort` is null, so it is said once. Absent or null: the view's own `UNREAD_EFFORT`. */
  readonly effortWord?: string | null;
}

const NO_MARKS: ChipMarks = { model: null, effort: null };

/** The status strip's four tints (chat.css's `status-line--*`). */
export type StatusVariant = 'attention' | 'idle' | 'busy' | 'dead';

/** One chip of the header, in the order the header draws it. */
export type HeaderChip =
  /** D-5527: who this session works for, under the name (`SessionCoordination`). */
  | { kind: 'coordination'; facts: SessionFactSet; coordination: Coordination | null }
  | {
    kind: 'status'; bucket: SessionBucket; asleep: boolean; variant: StatusVariant; word: string;
    /** Wave 173: a coordinator waiting on its workers (`waitingOnWorkers` over this strip's bucket): the lamp says so. */
    waiting: boolean;
    /** D-5296: `with coordinator · <parent>` replaces the word. */
    coordinator: { short: string } | null; title: string | undefined;
  }
  | { kind: 'lane'; text: string; title: string | undefined }
  | { kind: 'restart'; text: string; title: string; cause: RestartWords['cause'] }
  | { kind: 'repo'; text: string }
  /** `parts` are the words as the chip draws them, `archived` then ` · merged #N` (two text runs, as main draws them,
   *  so the extraction moves no pixel); `text` is them joined. */
  | { kind: 'archived'; text: string; parts: readonly string[] }
  /** The model and effort chips are the session's chooser doors, drawn whenever the session has a fleet row (wave 231 review
   *  fix round 1, F3: the overview card is about to be their only home), whether or not the pane has read anything: `text`
   *  is the pane's value, else `UNREAD_MODEL` / `UNREAD_EFFORT`. `mark` (wave 231, spec §2.8): the routing record's words
   *  for the field (`ChipMarks`: "asked Opus", "set by the lane", "routing could not be read"), which the chip's pending
   *  mark says in place of `queued`; null when it has none. */
  | { kind: 'model'; text: string; queued: boolean; mark: string | null }
  | { kind: 'effort'; text: string; ultra: boolean; queued: boolean; mark: string | null }
  | { kind: 'branch'; text: string }
  /** D-5545: every other fact (the context fact among them), `SessionDetails`. The header's PR cap chip went with the
   *  header's PR door (desktop polish wave 229), and the overview card's PR section went in wave 232: the card's Landing
   *  section shows where the PR stands. */
  | { kind: 'details'; facts: SessionFactSet; coordination: Coordination | null };

export type HeaderChipKind = HeaderChip['kind'];

/** The view's chip of `kind`, or `undefined` when the view draws none: the one reader the header's parts and the overview
 *  card's sections ask. */
export function headerChip<K extends HeaderChipKind>(
  view: { readonly chips: readonly HeaderChip[] }, kind: K,
): Extract<HeaderChip, { kind: K }> | undefined {
  return view.chips.find((c): c is Extract<HeaderChip, { kind: K }> => c.kind === kind);
}

export interface SessionHeaderView {
  title: string;
  crumb: string | null;
  /** The title and crumb are a present workspace row's, so a change to them is a rename, which types in. False before
   *  the first fleet frame (the fallback) and for a main checkout, so a swap between the fallback and the row draws
   *  plainly rather than typing in as a rename that never happened (desktop polish T3c, D-6333). */
  renames: boolean;
  /** The session is its project's coordinator (`facts.coordinatorRole`, the card's own reading of the row): its title line draws the
   *  role badge right after the name (desktop polish C51, D-8834). False before the first fleet frame, when no facts are known. */
  coordinatorRole: boolean;
  chips: HeaderChip[];
  /** The session's acts, each with its command id and gate: `sessionMenu`, the one reader of their gates (the ⋯ menu's items
   *  until desktop polish wave 232 removed the menu). The overview card's Overview rows and the Session chips draw them, and
   *  the commands the palette runs ask the same gate. */
  menu: SessionMenuEntry[];
  /** What the Browser tools switch reads of the row (desktop polish wave 232): its route and what its run's spawn applied,
   *  or null before the first fleet frame. The switch adds the box default (`browserMcpView`). */
  browserRow: Pick<FleetSession, 'route' | 'browserMcp'> | null;
  /** The interrupt: shown where no Escape key exists, enabled only while the LIVE status is busy. */
  stop: { shown: boolean; enabled: boolean };
  /** GOALS FROM INSIDE A SESSION (desktop-polish PL11, D-7986; spec §2, D30): the door to the Goals page of the programme this
   *  session is in, through the one programme-path builder (`programmePath`), or `null`: a session in no programme, or one whose
   *  programme's slug the page would refuse (never a dead door). `label` is its accessible name and title, "Goals: <the
   *  programme's title>", which begins with the word the door shows (review 1537 A10). One place draws it: the overview
   *  card's Programme section, last on the coordination line (session overview card wave D; the header keeps one line). */
  goals: { href: string; label: string } | null;
  /** THE FAULT BESIDE THE STATUS (session overview card, plan wave D, task D1; spec §2.1 and §2.5): exactly the fleet row's
   *  one attention marker, `cardFacts(facts).marker`, so a fault that needs attention now is seen without opening the card
   *  and the header and the row never disagree. `null`: no marker, or no facts yet (before the first fleet frame). Both
   *  draw it with `CardMarker`. */
  fault: Fact | null;
}

/** The details row's own facts, each `null` when the row has none to say (`SessionDetails` draws them in this order): a main
 *  checkout's name, the run this wave belongs to, a programme hold verbatim, the PR, an away lane, and the question it waits
 *  on. One derivation: the row draws from it, and `detailsHaveFacts` asks it (desktop polish C51, review 2963 F3 to F6). */
export interface DetailRows {
  readonly name: string | null;
  readonly runId: number | null;
  readonly held: string | null;
  readonly pr: number | null;
  readonly lane: string | null;
  readonly asks: string | null;
  /** The coordinator advisor's readout (`advisorLineOf`, the one reader), or null when the advisor never touched it. */
  readonly advisor: AdvisorLine | null;
}

export function detailRows(facts: SessionFactSet, coordination: Coordination | null): DetailRows {
  const s = facts.session;
  const ctx = contextFact(facts);
  const asking = !facts.dead && s.hookState === 'waiting' && s.askSummary !== null && s.askSummary !== '';
  return {
    // A main checkout's heading is its project; the name the card leads with is here.
    name: s.workspace === null && s.name !== null ? s.name : null,
    runId: coordination?.run?.id ?? null,
    held: s.held !== null && ctx?.key === 'programme' ? s.held : null,
    pr: s.pr?.number ?? null,
    lane: facts.lane.away && facts.offPool === null && facts.lane.label !== undefined ? facts.lane.label : null,
    asks: asking ? (s.askSummary ?? '') : null,
    advisor: advisorLineOf(s.advisor),
  };
}

/** Whether the session's details row has anything to show: one of its own facts (`detailRows`) or a cell of its meta row
 *  (`headerMetaHasCells`). When it has none the header draws no row and no Details door: a door that opens nothing goes, and
 *  the line the row would stand on is not drawn (desktop polish C51, review 2963 F3 to F6). It reaches a worker's header as
 *  well as a coordinator's. A worktree is no longer one of its facts: the card's Worktrees section lists them (desktop polish
 *  wave 231, spec 2026-11-29 §2.8). */
export function detailsHaveFacts(facts: SessionFactSet, coordination: Coordination | null): boolean {
  const rows = detailRows(facts, coordination);
  return Object.values(rows).some((v) => v !== null) || headerMetaHasCells(facts);
}

/** The coordination line's clauses, each `null` when it has none: whose code it works on, its programme's run (a coordinator's
 *  own hold, or a child's run), and who coordinates it. One derivation: the line (`SessionCoordination`) draws it, and
 *  `hasCoordinationClause` asks it. */
export function coordinationClauses(facts: SessionFactSet, coordination: Coordination | null) {
  const ctx = contextFact(facts);
  const run = ctx?.key === 'programme' ? (facts.heldRun ?? facts.activeRun) : null;
  const workingOn = facts.workingOn ?? coordination?.workingOn ?? null;
  const coordinatorName = facts.coordinatorName ?? coordination?.coordinator ?? null;
  const from = coordinatorName ?? (coordination !== null && coordination.workingOn !== null ? coordination.card : null);
  return { workingOn, run, from };
}

/** Whether the coordination line has a clause of its own to draw, beside which the Goals door can stand (PL11, D-7986; review
 *  1537 F1). A coordinator that holds no run of its own has none: its runs bind its workers. */
export function hasCoordinationClause(facts: SessionFactSet, coordination: Coordination | null): boolean {
  const { workingOn, run, from } = coordinationClauses(facts, coordination);
  return workingOn !== null || run !== null || from !== null;
}

// THE bucket — the server's, never this header's. It used to OR `dialogPending`/`hookState` into an `attention` of its
// own, which is the second writer §1 of the spec forbids and which made the two screens contradict each other from ONE
// snapshot: a `done` session read `finished` on its fleet row and `idle` here; a `cleanup` one read "merged, ready to
// clean up" there and "not running" here.
//
// The fallback is not a re-derivation: on a deep link, before /ws/fleet lands, there IS no bucket — only the live
// stream's status — so it is translated into the same vocabulary ('busy' -> 'working'; idle and dead spell the same
// word in both) purely so the strip can paint something.
//
// And neither is the `dead` override. This screen holds a LIVE stream for one session; the fleet snapshot is up to a
// tick behind it. Making the header snapshot-first (Task 6) dropped the override entirely, so a session whose own
// stream has already reported it dead kept pulsing amber "waiting on you" — the header contradicting the socket it is
// attached to, over the one state that asks the reader to act on a process that is gone. It only ever DEMOTES: `dead`
// is never manufactured into attention, and the bucket the server chose is what paints in every other case. Archived
// rows are exempt because `ws-archive` stops the session by construction — `dead` is true of every one of them, and
// saying "not running" there would bury `cleanup`'s merge facts under a liveness fact nobody is waiting on.
function headerBucket(st: SessionStatus | null, session: FleetSession | null): SessionBucket | null {
  const snapshotBucket = session?.bucket ?? null;
  return st === 'dead' && session != null && !isArchivedRow(session)
    ? 'dead'
    : snapshotBucket ?? (st === null ? null : st === 'busy' ? 'working' : st);
}

/** How often the part's clock ticks: every second while `working` (the live elapsed clock), else every 30s. */
export function headerTickMs(status: SessionStatus | null, session: FleetSession | null): number {
  return headerBucket(liveStatus(status, session), session) === 'working' ? 1_000 : 30_000;
}

/**
 * The words of the quiet state, gated (D-5296, D-6325): `withCoordinatorWords` for a row whose parent holds its
 * question, and only while the row's bucket reads `working`. THE ONE DERIVATION: the header's chip and the ask
 * surface's "held" line both read it, so a `dead` or `idle` row that keeps a stale `withCoordinator` shows neither.
 * `status` is the live stream's, as the header receives it (`liveStatus` and `headerBucket` give the bucket).
 */
export function heldCoordinatorWords(
  session: FleetSession | null, status: SessionStatus | null,
): ReturnType<typeof withCoordinatorWords> | null {
  const bucket = headerBucket(liveStatus(status, session), session);
  const wc = bucket === 'working' && session != null ? sessionWithCoordinator(session) : null;
  return wc === null || session == null ? null : withCoordinatorWords(wc, session.project);
}

/** What a deep link's header shows before the first fleet frame names the session (desktop polish T3c, D-6333): the
 *  words the row will most likely give, so the title does not jump when the frame lands. Ids carry no colon: a
 *  workspace is `<project>-<slug>` (ccd's `$project-$slug`) and a main checkout `<lane>-<project>`, so the id is split
 *  at the longest name the fleet knows that prefixes it. That is a longest-prefix rule, not a proof: an id the rule
 *  reads wrongly (a project whose name begins with a lane id, say) shows the wrong split until the first frame
 *  corrects it, and that correction draws plainly (`renames`).
 *   1. The longest roster id that prefixes the id is the lane of a main checkout: titled by its project, no crumb.
 *   2. Else the longest known project that prefixes it makes the id a workspace: `ws/<slug>` (the label a born
 *      workspace's branch gives, `sessionLabel`) under that project.
 *   3. Else `today`: what the screen showed before this, unchanged. */
export function deepLinkFallback(
  id: string, roster: readonly Pick<RosterWire, 'id'>[], projects: readonly { name: string }[] | null,
  today: { title: string; wrapper: string },
): { title: string; crumb: string | null; wrapper: string } {
  const longest = (names: readonly string[]): string | null => names
    .filter((n) => n !== '' && id.startsWith(`${n}-`) && id.length > n.length + 1)
    .reduce<string | null>((best, n) => (best === null || n.length > best.length ? n : best), null);
  const lane = longest(roster.map((a) => a.id));
  if (lane !== null) return { title: id.slice(lane.length + 1), crumb: null, wrapper: lane };
  const project = longest((projects ?? []).map((p) => p.name));
  if (project !== null) return { title: `ws/${id.slice(project.length + 1)}`, crumb: project, wrapper: today.wrapper };
  return { title: today.title, crumb: null, wrapper: today.wrapper };
}

export function sessionHeaderView({
  session, status, statusUpdatedAt, queuedField = null, fallback, roster = [], repo = null, coordination = null,
  facts = null, now, finePointer, programme = null, marks = NO_MARKS,
}: SessionHeaderViewInput): SessionHeaderView {
  // Live stream status wins; the fleet snapshot fills in before it connects (`liveStatus`, the screen's one derivation).
  const st: SessionStatus | null = liveStatus(status, session);
  const at = statusUpdatedAt ?? session?.statusUpdatedAt ?? null;
  const bucket = headerBucket(st, session);
  // D-5242: a `dead` row `ccd hibernate` put to sleep reads `hibernated` beside the calm dot, never "✕ not running":
  // this screen wakes it on open (SessionScreen), and "not running" above "Waking…" would contradict it. Read off the
  // ROW (`hibernatedSince`, both halves), the same fact the wake trigger reads; the dead override above stays.
  const asleepAt = bucket === 'dead' && session != null ? hibernatedSince(session) : null;

  // `working` drives the visible clock's tempo; `busy` (the LIVE status, not the snapshot's bucket) stays the gate on
  // interrupting, because stopping a turn is a fact about the process right now, not about how the fleet last filed it.
  const working = bucket === 'working';
  const busy = st === 'busy';

  // D-5231: a `working` row whose last main Stop left delegated work running reads `working · N in background` (the
  // kinds in the title). The card says `in background`, uncounted, and keeps its count in the title (D-8771); the header
  // keeps the count, as the one allowance to the card-within-header rule.
  const bg = bucket === 'working' && session != null ? backgroundWork(session) : null;
  const bgWords = bg === null ? null : backgroundWords(bg);
  // D-5296: a `working` row whose parent holds its question reads `with coordinator · <parent>`, in the calm (idle)
  // tint, as the card does. The dialog stays answerable from this screen: nothing here gates it.
  const wcWords = heldCoordinatorWords(session, status);
  // D-5237: "restarted · out of memory · 3m ago" for an hour after a process end.
  const restart = session != null ? restartWords(session, now) : null;
  // D-5545 (verifier round 1): the word is the MODEL's (`headerStatusWord`), from the bucket this strip paints — it
  // always begins with the card's word (`exited` on both; the lamp still speaks `not running`), adding only what this
  // screen knows: the live clock, the age, `on you`, `ready to clean up`.
  // Wave 173: the rule over the bucket this strip paints (`headerBucket`: the fleet row's bucket whenever the row exists, so
  // the same bucket and the same workers the row reads), with the workers the facts measured. The one divergence from the
  // row: a live stream that says dead over a row filed done or idle paints `dead`, so the header reads exited while the row
  // may read waiting on workers, the done-versus-exited shape that predates this wave. With no facts yet (the fleet list
  // not loaded), the rule is off here.
  // The provider retry's words, off the row itself, as the card reads them: a question the coordinator holds keeps its word.
  const retry = session === null || wcWords !== null || bucket === 'dead' ? null : providerRetryNote(session, now);
  const waiting = bucket !== null && facts !== null && retry === null && waitingOnWorkers({
    coordinator: facts.coordinatorRole, bucket, asleep: asleepAt !== null, workersBusy: facts.workersBusy,
  });
  const word = bucket === null ? '' : headerStatusWord({ bucket, asleepAt, background: bgWords, at, now, waiting, retry: retry?.text ?? null });
  // Four tints for seven buckets, on purpose: `status-line--*` is the existing, contrast-verified set (chat.css) and
  // the glyph already carries the distinction colour must not carry alone. done/cleanup/archived take idle's matte
  // ink, exactly as their dots do (StatusDot's table).
  const variant: StatusVariant =
    bucket === 'attention' ? 'attention' : wcWords !== null || asleepAt !== null || retry !== null ? 'idle' : working ? 'busy' : bucket === 'dead' ? 'dead' : 'idle';

  // The session is the title (desktop polish T3c, D-6333): a workspace is named by its row's label, `sessionLabel`, the
  // same words its fleet row shows, and the project is the crumb before it, so two workspaces of one project read
  // apart. A main checkout IS the project's checkout: its title stays the project and there is no crumb.
  const workspace = session !== null && session.workspace !== null;
  const title = session === null ? (fallback?.title ?? '…') : workspace ? sessionLabel(session) : session.project;
  const crumb = session === null ? (fallback?.crumb ?? null) : workspace ? session.project : null;
  const wrapper = session?.wrapper ?? fallback?.wrapper ?? '';

  // Model / effort / ultracode / branch — read from the pane statusline the server already parses.
  const model = session?.model ?? null;
  const effort = session?.effort ?? null;
  const ultracode = session?.ultracode ?? false;
  const branch = session?.branch ?? null;
  const hasMeta = st !== 'dead' && (model !== null || branch !== null || effort !== null || ultracode);
  // With no chosen `name`, sessionLabel()'s fallback chain lands on `branch` — so the title above and this chip would
  // print the identical string a few pixels apart. Compare the actual rendered text (title vs branch), not the fields
  // that produced them, so the two can never disagree about what "duplicate" means. A workspace's only: a main
  // checkout's title is its project, which says nothing about its branch.
  const branchDuplicatesTitle = workspace && branch === title;

  const chips: HeaderChip[] = [];
  if (facts !== null) chips.push({ kind: 'coordination', facts, coordination });
  if (bucket !== null) {
    chips.push({
      kind: 'status', bucket, asleep: asleepAt !== null, variant, word, waiting,
      coordinator: wcWords === null ? null : { short: wcWords.short },
      title: wcWords?.title ?? retry?.title ?? (waiting ? WAITING_ON_WORKERS_TITLE : bgWords?.title),
    });
  }
  if (wrapper !== '') chips.push({ kind: 'lane', text: accountLabel(roster, wrapper), title: facts?.lane.label });
  if (restart !== null) chips.push({ kind: 'restart', text: restart.text, title: restart.title, cause: restart.cause });
  if (repo !== null) chips.push({ kind: 'repo', text: repo });
  // Derived from the archived bucket (`isArchivedRow`: archived or cleanup, OA-C15 (a), D-7188), never from pr.phase —
  // merging archives nothing, so a merged PR sits on a live workspace until a human archives it, and must not claim
  // the chip meanwhile.
  if (session != null && isArchivedRow(session)) {
    const parts = session.pr?.number != null ? ['archived', ` · merged #${session.pr.number}`] : ['archived'];
    chips.push({ kind: 'archived', text: parts.join(''), parts });
  }
  // The model and effort doors, whenever the session has a fleet row (F3): a dead session's, and a pane's that has read
  // nothing, with their unread words and their marks, as the Routing section drew them for any row. The branch keeps the
  // meta rule: a live pane that has read something.
  if (session !== null) {
    chips.push({ kind: 'model', text: model ?? UNREAD_MODEL, queued: queuedField === 'class', mark: marks.model });
    chips.push({
      kind: 'effort', text: ultracode ? 'ultracode' : (effort ?? marks.effortWord ?? UNREAD_EFFORT), ultra: ultracode,
      queued: queuedField === 'effort',
      mark: marks.effort,
    });
  }
  if (hasMeta && branch !== null && !branchDuplicatesTitle) chips.push({ kind: 'branch', text: branch });
  if (facts !== null) chips.push({ kind: 'details', facts, coordination });

  const goals = programme !== null && programmeIsOpenable(programme.slug)
    ? { href: programmePath(programme.slug), label: `Goals: ${programme.title}` }
    : null;
  const fault = facts === null ? null : cardFacts(facts).marker;
  return {
    title, crumb, renames: workspace, coordinatorRole: facts?.coordinatorRole === true, chips, menu: sessionMenu(session),
    browserRow: session,
    stop: { shown: !finePointer, enabled: busy }, goals, fault,
  };
}
