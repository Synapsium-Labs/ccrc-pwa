// Shared API types — single source of truth between ccrc-server and the PWA.
//
// The only kind of import this file may ever have: a TYPE from a sibling in
// `shared/`, which erases at build time. `shared/` is L0 (the architecture
// doc) — it bundles into the PWA, so it imports no runtime module and nothing
// from `node:*`. `Hue` belongs to the roster's own file because `parseRoster`
// is what validates and auto-assigns it; `RosterWire` below only carries it.
// `AccountPoolWire` and `BuildInfo` belong to their decision/parser files for
// the parallel reason: this file carries their shapes but does not redefine
// them.
import type { Hue, RosterKindWire } from './roster.js';
import type { RosterFactsWire } from './rosterFacts.js';
import type { AccountPoolWire } from './poolrule.js';
import type { BuildInfo } from './buildinfo.js';
import type { BoxTokenView } from './box-token.js';
import type { ReadFailure } from './agent-protocol.js';
import type { PerfHealth } from './perf.js';
import type { HelperFrameMembers, HelperReportAnswer, HelperReportRequest, WorkflowView } from './workflows.js';
import type { OlderPageAnswer, OlderPageRequest } from './olderPage.js';
import type { WaitingView } from './ledgers.js';
import type { CHECKS_MAIL_TOKEN } from './landing.js';
import type { AdvisorApplyPath, AdvisorSpawnRecord, AdvisorState, FleetAdvisor } from './coordinatorAdvisor.js';
import type { CoordCapNow } from './runCap.js';
import type { ApprovalParkWord, ApprovalRulingAuthority, ApprovalRulingFamily } from './approval-park.js';
import type { LandingWrite } from './landingLine.js';
import { hookEventIs, type HookEvent } from './hook-events.js';
import { providerRetryOf, type ProviderRetryWire } from './provider-retry-wire.js';
import { sessionGenerationKey, type SessionGeneration } from './sessionGeneration.js';
import { PROGRAMME_RUN_REFUSAL_MAP, PROGRAMME_STORED_STATES, type ProgrammeLifecycleFields, type ProgrammeRunRefuseCode, type ProgrammesLifecycleAnswer, type ProgrammesWindowAnswer, type ProgrammeStoredState } from './programmeLifecycle.js';

export type SessionStatus = 'busy' | 'idle' | 'dead';

/** Whether a session is there (ARCH-48, #783): the wire word `readSession` derives (`server/src/sessionReading.ts`). The
 *  ONE definition, in L0, so the frame's field and the reading's part cannot name different words. */
export const PRESENCES = ['alive', 'asleep', 'dead', 'unknown'] as const;
export type Presence = typeof PRESENCES[number];

/** Which attention bucket a session belongs to. THE authority: the fleet
 *  screen's sections, its counts and the row's own state word all read this one
 *  field, so they cannot disagree. Computed by `sessionBucket` below — which
 *  the server runs on every assembled session, and which `reviveFleetSession`
 *  runs on a cached snapshot that predates the field. */
export type SessionBucket =
  | 'attention' | 'working' | 'done' | 'idle' | 'cleanup' | 'archived' | 'dead';

/** The ONE order the buckets read in (D-7188, OA-C14 (a), D-7265): Needs you, Done, Working, Idle, Cleanup, Archived,
 *  Dead, in both skins: the fleet list, the project cards, the bucket bar, Instrument's project mode and status table,
 *  and the palette's order all read it. A `Record`, so a new `SessionBucket` member is a compile error here, never a
 *  bucket with no place. Not which bucket a session is in: that is `sessionBucket`'s, below. */
export const BUCKET_RANK: Readonly<Record<SessionBucket, number>> = {
  attention: 0, done: 1, working: 2, idle: 3, cleanup: 4, archived: 5, dead: 6,
};

/** `BUCKET_RANK`'s keys, ascending: computed, never typed a second time. */
export const BUCKET_ORDER: readonly SessionBucket[] =
  (Object.keys(BUCKET_RANK) as SessionBucket[]).sort((a, b) => BUCKET_RANK[a] - BUCKET_RANK[b]);

/** "Is this row archived", read from the server's bucket (D-7188, OA-C15 (a), D-7265): archived, or archived with its
 *  PR merged, which `sessionBucket` files `cleanup`. It equals `archivedAt !== null && status === 'dead'`, the ladder's
 *  first rung, so an archived row whose pane is live is not an archived row here. The one reader: no PWA site tests
 *  `archivedAt` for absence, nor a bare `bucket === 'archived'`, which would drop the merged row. */
export const isArchivedRow = (s: { readonly bucket: SessionBucket }): boolean => s.bucket === 'archived' || s.bucket === 'cleanup';

/** The identity triple a registry read either measures or does not:
 *  `uuid`/`wrapper`/`workdir`, together — the fields `server/src/registry.ts`'s
 *  `SessionRecord.unmeasured` and `measuredIdentity()` gate on. Lives here,
 *  not only server-side, because `FleetSession.unmeasured` below carries the
 *  SAME evidence onto the wire (architecture doc, increment 1's second half,
 *  Task 2) — the registry ladder's presence/absence/unmeasurable vocabulary
 *  is exactly the kind of ubiquitous-language artifact `shared/` exists for,
 *  and the alternative (a second, server-only definition `fleet.ts` casts
 *  into) is the drift `UNCHECKED_PR`'s own docstring above spends thirty
 *  lines warning about. */
export type IdentityField = 'uuid' | 'wrapper' | 'workdir';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const IDENTITY_FIELD_MAP: Record<IdentityField, true> = { uuid: true, wrapper: true, workdir: true };

/** Whether a registry row is a CHILD (spec §4, §5.1). Three answers, never two: an unreadable or malformed
 *  marker is neither "a child" nor "not a child", and callers act on it in OPPOSITE directions — a bind
 *  REFUSES, a reclaim DEFERS. */
export type ChildMark =
  | { readonly kind: 'none' }                                  // no marker file: not a child
  | { readonly kind: 'child'; readonly runId: number }         // marker names the minting run
  | { readonly kind: 'unreadable' };                           // listed but unreadable, or not a decimal run id

/** The run id a child marker may carry — the server's ONE spelling of the set
 *  ccd's `_child_runid_valid` accepts under its shadowed `LC_ALL=C`
 *  (child-reclamation spec §5.1): at most ten ASCII digits, no sign, no
 *  leading zero. JavaScript's `[0-9]` is ASCII in every mode, and `$` without
 *  the `m` flag anchors at the end of the input only, so the two sets are
 *  equal; ten digits sit far below `Number.MAX_SAFE_INTEGER`, so `Number` of a
 *  match is exact. No `g` flag: `.test` must carry no `lastIndex` between
 *  calls. Anything else in a marker is `unreadable`, never a child. */
export const CHILD_RUN_ID = /^[1-9][0-9]{0,9}$/;

/** What a session IS to the routing (coordinator-first spec §8, D-5301): every
 *  session the operator creates is its project's `coordinator`; a workspace a
 *  dispatch minted is a `child`. DERIVED, never marked: `.child` is written only
 *  by a dispatch (`ws-add --no-rc --child`), at the only moment worker-ness is
 *  known, so every operator path — the PWA "+", the create sheets, the CLI — is
 *  covered with no new marker, and a recycled slug cannot inherit a stale role
 *  because `.child` is cleared with its row. Coordinator-ness is not parenthood:
 *  a run still binds a parent (spec §4). */
export type SessionRole = 'coordinator' | 'child';

/** Derived-enumeration discipline (`SESSION_LIFECYCLE_MAP`'s): a member added
 *  to the union with no key here fails LOUDLY (TS2741), and a stray key fails
 *  the other way (TS2353). */
const SESSION_ROLE_MAP: Record<SessionRole, true> = { coordinator: true, child: true };
export const SESSION_ROLES: readonly SessionRole[] = Object.keys(SESSION_ROLE_MAP) as SessionRole[];

/** The only way to narrow an untrusted value to a `SessionRole` — the
 *  snapshot-revival path reads one out of a cache an older or newer build
 *  wrote. The CONSTANT is cast, never the input (`isSessionLifecycle`'s rule). */
export function isSessionRole(v: unknown): v is SessionRole {
  return typeof v === 'string' && (SESSION_ROLES as readonly string[]).includes(v);
}

/** `FleetSession.limitWait`'s value (D-8123; `waitingBy`, D-8173): see the field's own doc. */
export interface LimitWait {
  readonly since: number; readonly reset: number | null; readonly account: string;
  readonly waiting: boolean; readonly waitingBy: 'operator' | 'auto' | null;
}

export interface FleetSession {
  id: string; wrapper: string; home: string; project: string; workdir: string;
  /** The worktree slug when this session is a workspace; null for a project's
   *  main checkout. Grouping and ws-rm both key off its presence. */
  workspace: string | null;
  name: string | null;                       // live display name from sessions/<pid>.json
  /** The operator's display title for a named workspace (`$REG/<id>.title`, written by `ccd ws-add --title` /
   *  `ws-title`); null = none was given. `sessionLabel` reads it FIRST, before `name`. Additive, no `FLEET_PROTO`
   *  bump: `reviveFleetSession` below reads it with `optStr`, so an older peer that omits it revives as null, and a
   *  present non-string rejects the session like `name` does. */
  title: string | null;
  status: SessionStatus;
  statusUpdatedAt: number | null;            // epoch ms
  limits: { five: number | null; seven: number | null } | null;  // account of current wrapper
  dialogPending: boolean;                    // watcher saw an unanswered pane menu
  version: string | null;
  // Read from the pane statusline/mode-line the watcher already captures.
  model: string | null;                      // display name, e.g. "Opus 4.8 (1M context)"
  effort: string | null;                     // effort level, e.g. "xhigh"
  ultracode: boolean;                        // ultracode super-mode active
  branch: string | null;                     // current git branch
  /** Context-window pressure Claude Code itself reports, straight off the
   *  pane's `▓ ctx <bar> NN%` segment (`Statusline.ctxPct`, D-2011).
   *  ADDITIVE: no `FLEET_PROTO` bump, and an older peer that omits the key
   *  reads as `undefined` on the live frame / revives as `null` below —
   *  NEVER `0`. A session Claude Code reports at 0% and a session this
   *  build never measured are two different claims, and collapsing them
   *  would be the overloaded-null this project's CLAUDE.md forbids: the
   *  fleet card would either paint a false "just compacted" badge on every
   *  session an older peer, a dead pane, or a hidden overlay left unread,
   *  or (the direction actually shipped) it would hide a real, reported
   *  0% behind the same null a genuine non-reading uses.
   *
   *  READ THIS BEFORE "CORRECTING" THE NUMBER — same note as `Statusline`'s
   *  own field: it is a percentage of what Claude Code BELIEVES its window
   *  is, not of any account's real usable wall (the gpt lane's belief is
   *  200,000 against a measured usable ceiling of ~196,000). It is honest
   *  as a PRESSURE signal for exactly that reason — it is the same number
   *  the pane's own compact/hard-block thresholds are computed against —
   *  and converting it to an absolute token count here would need a
   *  per-lane window table this project's account-name enumeration ban
   *  forbids. */
  ctxPct: number | null;
  /** The pane's width in columns, as far as THIS tick could see it: the
   *  length of the prompt box's bottom border (`Statusline.boxCols`), which
   *  Claude Code draws exactly as wide as the pane. A reading never
   *  OVERSTATES the width — no captured row is wider than its pane — so
   *  `paneCols >= READER_MIN_COLS` proves ccd's readers can see this pane.
   *  `null` when this tick saw no prompt box (a startup gate, a menu or an
   *  overlay is up, the pane is dead) or the server predates the field: both
   *  are "unmeasured", and neither may be read as wide. Additive, no
   *  `FLEET_PROTO` bump; read it through `paneWidth` below. */
  paneCols: number | null;
  tasks: TaskProgress | null;                // plan progress; null = this session has no task list
  /** This workspace's pull request, or null for a main checkout — which is the
   *  ONLY thing that suppresses the header control. */
  pr: PrState | null;
  /** Epoch SECONDS this workspace was archived (ccd writes `$REG/<id>.archived`
   *  as an epoch), or null. Every piece of archive copy in the UI derives from
   *  THIS, never from `pr.phase`: nothing archives a workspace on merge — a
   *  merged workspace stays live and supervised until a human archives it — so
   *  a merged PR whose workspace is still here must not claim it was
   *  archived. */
  archivedAt: number | null;
  /** The worktree size ws-archive measured AT ARCHIVE TIME. Null when the
   *  manifest is absent or half-written — never 0, which would argue
   *  against a cleanup that would free gigabytes. */
  archivedBytes: number | null;
  /** The workspace's program claim — the `.hold` file's reason string,
   *  verbatim; null when unheld. THE REASON STRING IS THE DISPLAY: this is
   *  what the fleet chip, the actions sheet's Release confirm and the
   *  held-merged push all render, with no parsing anywhere on any surface.
   *  `server/src/registry.ts`'s `SessionRecord.held` carries the fail-shut
   *  reasoning server-side — a present-but-unreadable `.hold` file reads as
   *  held THERE, never as this field's null.
   *
   *  `reviveFleetSession` below: absent → null (an older snapshot simply
   *  predates holds — degrade, do not reject), any non-string → reject the
   *  WHOLE session, the same split ruling `bucket` takes two fields up for
   *  the identical reason — an affirmative-looking value this build cannot
   *  parse must never be laundered into "unheld". */
  held: string | null;
  /** Hook-reported attention state, straight from `~/.cc-sessions/<id>.hookstate.json`
   *  (see `hookstate.ts`'s `readHookState`). Null means NO FRESH HOOK DATA —
   *  a hookless session, a stale file the freshness gate rejected, or a
   *  restarted session whose uuid moved on — never a fourth state. */
  hookState: 'working' | 'waiting' | 'done' | null;
  /** One line for the fleet card explaining what this session is blocked on
   *  (`fleet.ts`'s `hookAskSummary`). TWO sources, in order: a `waiting` hook
   *  state's `ask` envelope, and — when that produced nothing — Claude Code's
   *  own `waitingFor` reason off the live status file (D-76).
   *
   *  So this is NOT gated on `hookState === 'waiting'`: three of the four
   *  things Claude Code reports `waiting` for fire no hook event at all, and
   *  those rows carry a summary with `hookState` null. Still null whenever
   *  neither source said anything — a hook can report waiting before its ask
   *  write completes, and a `waiting` live file need not carry a reason —
   *  and never `''`, since this line renders unconditionally on a waiting
   *  card. */
  askSummary: string | null;
  /**
   * The ask pre-emption lane's chip (design doc §2.8, Task 19): computed
   * SERVER-SIDE in `fleet.ts`'s `assembleFleet`, reading `CoordStore`
   * directly — NOT a consumer of `GET /api/asks`, which keeps the parent's
   * cross-sibling read and any later PWA list view (D-2310, fix round 1:
   * the tracked spec/plan said otherwise at the time this shipped — see
   * those documents' own `## Deviations found` for the correction). Every
   * other `FleetSession` field is computed in `assembleFleet`, and routing
   * this one through an HTTP call to the server's own route would be a new
   * pattern for no gain (ruling F5).
   *
   * Only two of `AskState`'s seven members ever reach this field: `held`
   * while a parent may still pre-empt the child's live question, and
   * `answered` once one has ruled AND recently (`fleet.ts`'s
   * `ASK_ANSWERED_CHIP_WINDOW_MS`, fix round 1 item 4 — past that window
   * `answered` folds to `null` too, since the chip stops being a true
   * explanation of why the operator was not asked once "just now" has
   * become "a while ago"; `held` is bounded too, by `askwindow.ts`'s
   * `ASK_HELD_CHIP_MAX_MS` since the row's own mint — F2(b), correcting a
   * wave in which this field claimed a held ask is "live by definition").
   * The design doc's §2.8 gave the chip two sentences — "held — <parent>
   * may answer" and "ruled by <parent>" — and F1 made the second three,
   * because the OPERATOR can settle the same row from their own phone: see
   * `answeredBy` below, and `SessionLine.tsx`'s `askWords` for the wording
   * of each. `assembleFleet` folds the other five
   * (`answering`, `released`, `declined`, `stale`, `unknown`) to `null` rather than
   * pass them through raw: `answering` is the between-tick sliver while a
   * digit is in flight, so it is folded onto `held` (still, functionally,
   * "may answer") rather than shown as a state the design doc gives no
   * words for; `released`, `declined` and `stale` all mean the operator's own ordinary
   * push has already fired or the dialog itself is gone, so a chip
   * explaining why they were not asked would be explaining something no
   * longer true; `unknown` is an out-of-vocabulary token this build cannot
   * speak for.
   *
   * `parentId` is the session the row was ADDRESSED to — the one that may
   * pre-empt this question — and `answeredBy` is the principal that actually
   * ruled. THEY ARE NOT THE SAME FIELD, and this docstring said they were
   * for one wave (whole-branch review F1): it claimed "for `answered` this
   * is the same id `answeredBy` carries, since only a child's own derived
   * parent is ever allowed to press the digit". That stopped being true when
   * Task 12 landed — BEFORE this chip was written — because `server.ts`'s
   * `POST /api/sessions/:id/ask` takes the held row itself and settles it
   * with `ASK_OPERATOR_PRINCIPAL`. So an ask the operator answered from
   * their own phone, inside the grace window, rendered as "ruled by
   * <parent-session-id>": a false attribution on the one surface this lane
   * exists to make honest. `answeredBy` is carried through and rendered on
   * its own terms.
   *
   * `answeredBy` is `null` on every `held` chip (nobody has ruled) and —
   * REACHABLY — on an `answered` one whose row names no principal:
   * `settleAsk` is guarded on both answer routes precisely because it can
   * throw after the digit has already landed. `state` is what tells those
   * two apart, so the pair is not an overloaded null. A reader must NOT fill
   * a missing `answeredBy` in with `parentId`; that substitution is the
   * defect this field exists to close.
   *
   * `null` when this session has never raised an ask `CoordStore` still
   * holds a row for, when the relevant row is one of the four folded states
   * above (or an `answered` row past its window), or when this assembly had
   * no `CoordStore` open at all (a dark box, or a caller/test with no
   * `coord` fixture) — several different reasons, one answer, because none
   * is something the chip can act on differently from the others.
   *
   * ADDITIVE, `FLEET_PROTO` untouched. Read through `sessionAsk` below when
   * consuming a LIVE (cast, not revived) frame — the same tolerant-reader
   * discipline `substrateFault`/`graphReadCount` already state, because a
   * server predating this field omits the key at runtime despite this
   * being typed as required. `reviveFleetSession` below: absent (an older
   * snapshot predates the lane entirely) -> null; present-but-malformed
   * ALSO -> null, never a rejection of the whole session (D-2311, fix
   * round 1 — `reviveAsk`'s own docstring has the full argument: this
   * field gates no action, so there is no direction a degrade could get
   * backwards, and `reviveFleetSessions` rejecting one bad chip would cost
   * the operator their ENTIRE cached snapshot for it).
   */
  ask: { state: AskState; parentId: string; answeredBy: string | null } | null;
  /** Subagents the hook last reported running. Null mirrors `hookState`: no
   *  fresh hook data at all. `[]` is a MEASUREMENT — fresh hook data, zero
   *  subagents running — same null-vs-empty-array discipline as `WsAudit`'s
   *  array fields above. */
  subagents: { name: string; startedAt: number }[] | null;
  /** `background-aware-working` (D-5231): the DELEGATED background work the
   *  last main Stop listed and left running — `count` tasks, of the unique
   *  `kinds` (sorted). Set only when the live file's build covers delegation
   *  (`liveCoversWorkflows`), the hook state is a `Stop`'s `done`, and the
   *  count is above zero (`fleet.ts`); null everywhere else, an older peer's
   *  snapshot included (`reviveFleetSession`). While set, the bucket ladder
   *  keeps a live `busy` on `working` (`sessionBucket`'s `!delegated`) and the
   *  wedge qualifier stands down. ADDITIVE: no `FLEET_PROTO` bump. */
  background: { count: number; kinds: string[] } | null;
  /** `with-coordinator-state` (D-5296): this session's question is held by
   *  its parent (the coordinator), which may answer before the operator is
   *  notified. Set by `fleet.ts` from the session's NEWEST `asks` row while it
   *  is `held` or `answering` and the assembly's clock is before `notifyAt`
   *  (`askNotifyAt` of the row's mint time, D-5364); null in every other
   *  case. While set, `sessionBucket` skips the attention rung and answers
   *  `working`, dated `since`, so the child leaves Needs-you without a new
   *  `SessionBucket` member. `kind` is `question` today; plan Task 16 adds
   *  `approval` through the same computation. ADDITIVE: no `FLEET_PROTO`
   *  bump. Read a live (cast) frame through `sessionWithCoordinator`; a cached
   *  snapshot revives it as null (`reviveFleetSession`), which shows
   *  Needs-you, the safe direction. */
  withCoordinator: WithCoordinator | null;
  /** `interrupt-and-restart-causes-recorded` (D-5237): when and why this
   *  session's previous process ended, from `$REG/<id>.lastend` through
   *  `parseLastEnd`; null when the registry holds none or it is malformed.
   *  Read on a live frame through `recentLastEnd` (an older server omits the
   *  key), which shows it for `LAST_END_SHOWN_MS`. ADDITIVE: no `FLEET_PROTO`
   *  bump. */
  lastEnd: LastEnd | null;
  /** D-5242 (`hibernate-long-idle-sessions`): when `ccd hibernate` put this session to sleep, epoch MS, from
   *  `$REG/<id>.hibernated` (read only when the registry listing names it). Null when it is not asleep. A listed marker
   *  that gives no time carries the stop stamp's time instead, and null with no readable stop stamp (D-8067). ADDITIVE: the row's lifecycle reads `stopped` and its bucket `dead` as for any deliberate stop
   *  (no new `SessionBucket` member), and this field alone tells a sleeping session from one that is gone. */
  hibernatedAt: number | null;
  /** D-8121: what this session's last spawn applied for the browser MCP servers, from `$REG/<id>.browsermcp` (ccd's
   *  `_browser_spawn_compose`, rewritten at every spawn; read only when the registry listing names it): `on` (it starts
   *  the servers its account enables), `off` (they were denied), `unreadable` (listed, but its bytes did not come back as
   *  one of the two). Null: no record — a pane spawned before this ccd, which runs whatever its account enables. ABSENT
   *  (optional): an older server. The intended value is `route.fields.browser`, else the box default; the two differ
   *  until the next spawn (`browserMcpView`, the PWA's one reader). Display only: no decision reads it. ADDITIVE. */
  browserMcp?: BrowserMcpApplied | null;
  /** The coordinator advisor (plan 2026-11-23-coordinator-advisor, D-8967): what this session's last spawn applied, from
   *  `$REG/<id>.advisorspawn` (`registry.ts#advisorSpawnOf`); null: no record. ABSENT (optional): an older server. The roll's
   *  `advisor-stale` reason compares it with `route.fields.advisor` (`advisorStaleOf`). ADDITIVE. */
  advisorSpawn?: AdvisorSpawnRecord | 'unreadable' | null;
  /** The coordinator advisor's readout (spec §6): its state, today's calls and tokens against the cap, and which act applies
   *  a change. Present only for a session the advisor touches (its route asks for one, its spawn applied one, or it made
   *  calls today); computed once by the server (`advisorReadoutOf`), rendered by `pwa/src/fleet/advisorWords.ts`. ADDITIVE. */
  advisor?: FleetAdvisor;
  /** ARCH-48 (#783): whether this session is there, computed ONCE by the server's `readSession` (`sessionReading.ts`) and
   *  only rendered by a reader: `alive`, `asleep` (hibernated, woken by mail or ensure), `dead` (the pane is gone and the
   *  lifecycle is one `lifecycleIsDead` names) or `unknown` (a doubt: tmux did not answer, the lifecycle could not be
   *  read; doubt is never `dead`). ADDITIVE: no `FLEET_PROTO` bump, and an older server omits it, so a reader treats an
   *  absent key as "not said" (a cached row revives without it). */
  presence?: Presence;
  /** ARCH-48 (#783): when a `dead` presence began, epoch MS, from the stop stamp. THE NARROW READING: set ONLY for a
   *  `stopped` death (the stop stamp is the death's own instant), and null for every other row. A dead `orphan` gets null
   *  even though its last supervisor heartbeat has a time: that time is when supervision was last seen, not when the
   *  session died, and dating an orphan from it is a later decision. `never-started` has nothing to date. ADDITIVE like
   *  `presence`. */
  deadSince?: number | null;
  /** How many graph READS this session has made that returned an answer —
   *  `hookstate.ts`'s `graphQueries`, carried through unchanged. ADDITIVE: no `FLEET_PROTO`
   *  bump, and an older peer that omits it revives as `null` below.
   *
   *  `null` mirrors `hookState`/`subagents`: no fresh hook data, or a hook too
   *  old to count. `0` is a MEASUREMENT — the session reported and has read
   *  nothing — and the console shows the two differently (`graph 0` versus no
   *  chip at all), which is the whole reason this is not a `number`. */
  graphQueries: number | null;
  /** How many search calls the `PreToolUse` graphify gate has DENIED this
   *  session — `hookstate.ts`'s `graphGateDenials`, carried through
   *  unchanged. R5 of the read-side design, D-1613. ADDITIVE exactly as
   *  `graphQueries` above: no `FLEET_PROTO` bump, and an older peer that
   *  omits it revives as `null` below.
   *
   *  Beside the query count, never instead of it: R4 measures how often a
   *  session ASKED its graph, R5 how often it had to be told to, and the
   *  gate's own next reading is the second number beside the first. `null`
   *  mirrors `graphQueries` — no fresh hook data, or a hook too old to have a
   *  gate at all — and `0` is a MEASUREMENT: the gate is live in this session
   *  and has not had to fire. Read through `graphGateCount`, never raw. */
  graphGateDenials: number | null;
  bucket: SessionBucket;
  /** Epoch ms this session ENTERED `bucket`, as evidenced by the underlying
   *  record — never a watcher's memory of when it noticed, which would reset on
   *  every restart and paint the whole fleet as freshly-unseen after a deploy.
   *  Null when no evidence exists. Drives the PWA's unseen watermark. */
  bucketSince: number | null;
  /** Which of the identity triple THIS assembly could not measure (registry
   *  ladder — `server/src/registry.ts`'s `SessionRecord.unmeasured`, carried
   *  onto the wire verbatim by `fleet.ts`'s `assembleFleet`). Empty on every
   *  fully-measured row, which is every row before this field existed and
   *  the overwhelming majority after. Non-empty means DEGRADED: `status`,
   *  `branch`, and every other field this assembly could only derive via
   *  `configDirFor(wrapper)`/`readLiveState` may be frozen at a fallback
   *  default rather than freshly read, because the wrapper/uuid/workdir this
   *  pass needed for that lookup came back unreadable, not absent (THE
   *  PRINCIPLE: degrade-and-heal for display, never guess and call it fact).
   *
   *  Two consumers this field exists for: the PWA renders a degraded row in
   *  the small, honest `PrKeycap` grey+reason register — never a new banner
   *  (`pwa/src/fleet/SessionLine.tsx`) — and `pwa/src/lib/offline.ts`'s
   *  `saveFleetSnapshot` refuses to persist a frame carrying one as
   *  last-known-good, the same reasoning `lib/seen.ts`'s `prune` already
   *  states for an empty frame: absent evidence proves nothing, and a guess
   *  persisted as fact defeats the one thing a last-known-good cache is for. */
  unmeasured: readonly IdentityField[];
  /** True when this assembly could not measure this session's LIVE STATUS —
   *  `<cfgDir>/sessions/<pid>.json` was there and its bytes never came back —
   *  so the `status` word above is this surface's fail-shut guess (`busy`,
   *  see `fleet.ts`'s `assembleFleet`) rather than a reading.
   *
   *  A SECOND FIELD, NOT AN ENTRY IN `unmeasured` ABOVE (D-115). That array is
   *  typed `IdentityField[]` and means precisely "which of the identity TRIPLE
   *  this assembly could not measure"; `measuredIdentity` gates on its being
   *  EMPTY, so a non-identity marker pushed into it would make every such
   *  row's identity read as unmeasurable fleet-wide — a much larger lie than
   *  the one it would be fixing. The two facts are genuinely different: a
   *  degraded uuid/wrapper/workdir means the lookup never happened, while this
   *  means the lookup happened and the file would not answer.
   *
   *  The consumer this exists for is `watch.ts`'s `unmeasuredIds`, which is
   *  the UNION of the two routes: a row whose status is a guess must never
   *  fire the busy→idle "✓ Finished" push and must never overwrite
   *  `prevStatus`, whichever way the status stopped being a measurement.
   *  Absent on an older peer's frame → `false`, which is the honest tolerant
   *  reading: an older build had no way to guess, so its status word was
   *  always either measured or frozen at a default `unmeasured` already
   *  covers. */
  statusUnmeasured: boolean;
  /**
   * WHY this row is not alive — spec §4.3's classification, computed by
   * `sessionLifecycle` in `fleet.ts` from the pane plus three registry stamps.
   *
   * A NEW FIELD, NOT A NEW `SessionStatus`/`SessionBucket` MEMBER (M10). The
   * bucket ladder is untouched: a dead row stays in the `dead` bucket and gains
   * a qualifier — "stopped by pwa, 2d ago", "orphan — nothing is watching it",
   * "running unsupervised".
   *
   * `null` means NO LIFECYCLE WAS RECORDED, which today is exactly one thing: a
   * snapshot written before this build. It is never a fourth classification —
   * `unmeasurable` is what "we could not measure" looks like, and it is a
   * member of the union, not this null.
   */
  readonly lifecycle: SessionLifecycle | null;
  /** The deliberate stop, as recorded (§4.1). Epoch MS — the timebase
   *  `statusUpdatedAt`/`bucketSince` already use, NOT `archivedAt`'s seconds.
   *  Null when no stop was recorded. The surface is a DECLARATION: it says the
   *  caller claimed to be the PWA, not that anything authenticated it. */
  readonly stoppedBy: { readonly at: number; readonly surface: StopSurface } | null;
  /** The last swap refusal (§2.4), epoch MS and the reason verbatim. Null when
   *  no refusal stands — cleared by a successful swap and by any deliberate
   *  revival (`ccd start`/`enable`/`ensure`), because a revive control that
   *  leaves the refusal banner standing on the row it just revived teaches the
   *  operator to ignore banners. */
  readonly swapBlocked: { readonly at: number; readonly reason: string } | null;

  /** The supervisor's standing "nowhere to move this" record —
   *  `$REG/<id>.stranded`, written by `_strand_mark` when the pane is
   *  hard-blocked and no account in the project's pool can take it (spec §5.8,
   *  ruling 6). Epoch MS (converted from the registry's seconds in `fleet.ts`,
   *  like `swapBlocked`) and the reason carried VERBATIM through REST/WebSocket
   *  for wave 4's renderer, never parsed. Null when no strand stands.
   *
   *  AN AXIS, NOT A STATE, on `substrate`'s terms: a new FIELD beside
   *  `status`/`bucket`/`lifecycle`, never a member of any of them. `at: 0` is
   *  the "marker listed but unreadable" degrade from the registry read; a
   *  renderer must show the text without fabricating a 1970 timestamp.
   *
   *  `reviveFleetSession` below: absent → null (an older snapshot predates the
   *  axis), present-but-malformed → reject the WHOLE session — the
   *  `swapBlocked` contract, because free text has no vocabulary to degrade
   *  onto and "no strand recorded" over a flagged row is the direction that
   *  makes the loud cell silent. */
  readonly stranded: { readonly at: number; readonly reason: string } | null;
  /** The limit watchdog's "no account has measured room" record — `$REG/<id>.limitwait` (D-8123), the Waiting on you item's
   *  source: the session shows a usage-limit sign and the watchdog found no account to move it to. `since` and `reset` are
   *  epoch MS (converted from the registry's seconds in `fleet.ts`, like `stranded.at`); `reset` is null when neither the
   *  transcript's banner nor the account's window states one. `account` is the wrapper at the limit. `waiting` is true once
   *  a "Wait until reset" choice stands, and `waitingBy` says whose (null when none does): `'operator'`, the operator's tap
   *  (`POST /api/sessions/:id/limit-wait`), a pin that nothing moves before the reset, the row reading "Waiting until HH:MM";
   *  `'auto'`, ccd's own choice where no account had room (D-8173 ruling (a)), which is not a pin, so the row says ccrc is
   *  waiting and keeps the wait control that pins it. Both keep "Swap to…". Null when no record stands (closed by a landing
   *  or by a pass with no sign) and for a record the server could not read: an item with unknown fields would be a
   *  fabricated fact.
   *
   *  `reviveFleetSession`: absent → null (an older server's frame, or a snapshot from before the field), and a present value
   *  this build cannot read → null, because it is a display line that gates nothing server-side. An older server's value
   *  without `waitingBy` revives as `'operator'` when waiting (the only chooser it knew) and null otherwise. */
  readonly limitWait: LimitWait | null;
  /** The provider-failure ladder's retry of this session (`ProviderRetryWire`), off the stall pass (`coord/providerRetry.ts`).
   *  Absent: none is known. Read ONLY through `providerRetryOf`, live frames being cast. ADDITIVE: no `FLEET_PROTO` bump. */
  readonly providerRetry?: ProviderRetryWire | null;
  /** The supervisor's standing substrate fault — `$REG/<id>.substrate`, the
   *  decision record `cmd_supervise` writes while tmux answers neither `live`
   *  nor `gone` (spec §2). Epoch MS (converted from the registry's seconds in
   *  `fleet.ts`, like `stoppedBy`) and the reason VERBATIM; the reason is the
   *  display on every surface, never parsed. Null when no fault stands.
   *
   *  AN AXIS, NOT A STATE (spec §3, M10): a new FIELD riding beside
   *  `status`/`bucket`/`lifecycle`, never a new member of any of them — the
   *  row keeps whatever those said last, and this says the console currently
   *  cannot re-measure them. `at: 0` is the "marker listed but unreadable"
   *  degrade from the registry read; renderers show the text without
   *  fabricating a 1970 timestamp.
   *
   *  `reviveFleetSession` below: absent → null (an older snapshot predates
   *  the axis), present-but-malformed → reject the WHOLE session — the
   *  `swapBlocked` contract, because free text has no vocabulary to degrade
   *  onto and "no fault recorded" over a flagged row is the destructive
   *  direction (the affordance gates key off this field). Live frames are
   *  CAST, not revived — read this field through `substrateFault` below. */
  readonly substrate: { readonly at: number; readonly text: string } | null;
  /** `$REG/<id>.started` reads `1`. MEASURED every snapshot as
   *  `SessionRecord.started` and, before Wave 1, discarded one branch later
   *  inside `sessionLifecycle`. It reaches the wire because the spawn chip needs
   *  it: `swift-harbor` has NO `spawn` stamp, so `started === false` is the only
   *  signal that shape ever emits. */
  readonly started: boolean;
  /** How the LAST spawn attempt ended (§1.6b). `null` = NOT RECORDED — never
   *  `ready`, never a warning. ORTHOGONAL to `lifecycle`: a row can be `running`
   *  today after a failed spawn yesterday, and showing one as the other would be
   *  an adapter narrowing a distinction it received. */
  readonly spawnState: SpawnVerdict | null;
  /** The reading from the most recent sweep that could read the sidecar
   *  (routing spec 2026-09-14 §6). Absent and malformed drop to `null`; an
   *  UNREADABLE read carries the previous reading forward with its `stale`
   *  verdict re-derived against the current sweep (see
   *  `FleetWatcher.sweepUsage`) rather than copied byte-for-byte, since
   *  `stale` is a verdict computed at read time, not a property of the
   *  sidecar itself. `reviveFleetSession` is the one reader that cannot do
   *  that: it has no clock, so it REPUBLISHES whatever `stale` was persisted
   *  into `state-cache.json` — a verdict measured against the sweep that wrote
   *  it — and the first tick's `sweepUsage` re-derives it against the current
   *  one. */
  readonly usage: SessionUsage | null;
  /** WHICH CARD this row renders on — a display decision, never an identity.
   *  `project` above is unchanged and remains the primary key.
   *
   *  ADDITIVE; `FLEET_PROTO` is deliberately NOT bumped. `null` means THIS
   *  SERVER DID NOT DECIDE — an older peer, or a snapshot revived from a build
   *  predating the field — and the single reader falls back to `project`. Those
   *  two conditions collapse deliberately: a caller does the identical thing
   *  with both. What is NOT folded is "placed elsewhere" vs "placed home",
   *  which a reader gets from `boardProject !== project` and needs no field.
   *
   *  THREE conditions reach `null`, and they collapse deliberately: an older
   *  peer, a snapshot revived from a build predating the field, and — since
   *  wave 2 (D-2875) — a server whose placement read failed this tick
   *  (`coordPlacementStamps` refusing, or `node:sqlite` throwing on a closed
   *  connection or a lock race; `readCoordPlacements`, `server/src/fleet.ts`).
   *  The single reader (`boardHome`, below) does the identical thing with all
   *  three, and no reader may branch on `=== null` to tell them apart — that
   *  distinction is not on the wire. What IS distinct: "nothing stamped" is
   *  NOT a failure and answers the session's own project, a measurement. */
  boardProject: string | null;
  /**
   * The routing record ccd owns for this session (routing slice 6, Task 4;
   * MEASURED per controller ruling S6-R5, fix round 2) —
   * `server/src/registry.ts`'s `SessionRecord.route`, carried straight onto
   * the wire. Each of the seven `$REG/<id>.{class,effort,subagent,workflow,
   * compact,degraded,inert}` files is read through `fieldMeasured`, so a
   * transient agent-link failure is told apart from the file genuinely never
   * having been written. `null` ONLY when all seven measure ABSENT — the
   * ordinary state of a session ccd has never routed; NOT the same word
   * `degraded` already carries elsewhere on this interface, which means a
   * degraded ROW (a failed identity lookup) — the two never collide because
   * the routing values ride this ONE nested object instead of flat fields
   * (S6-R4). A read that measures UNREADABLE (rather than absent) on ANY of
   * the seven also makes `route` non-null — an unreadable field is reported
   * by name in `unreadable`, never silently folded into "never routed"
   * (`route: null`) or "never set" (absent from `fields`).
   *
   *   - `fields` — the writable fields present (`ROUTE_WRITABLE_FIELDS`)
   *     AND measured readable, values the raw trimmed strings the registry
   *     holds. UNVALIDATED beyond that shape — this is a reading, not
   *     `parseRouteFields`'s ingress guard, so the PWA validates nothing
   *     and shows what ccd actually wrote, even a value a newer/older ccd
   *     vocabulary does not recognise. A field named in `unreadable` is
   *     ABSENT from `fields` — its measured value is unknown, not "unset".
   *   - `degraded` — `$REG/<id>.degraded`'s word when measured readable,
   *     `null` when measured absent OR unreadable (an unreadable
   *     `.degraded` is named in `unreadable` instead).
   *   - `inert` — `$REG/<id>.inert`'s comma list, split and restricted to
   *     `ROUTE_WRITABLE_FIELDS` members, when measured readable; `[]` when
   *     measured absent or unreadable (an unreadable `.inert` is named in
   *     `unreadable` instead).
   *   - `unreadable` — every one of the seven files (`RouteReadField`) whose
   *     read measured UNREADABLE this pass AND which the registry listing
   *     the record was built from NAMES (a read that failed on a file the
   *     listing does not carry is measured ABSENT — `server/src/registry.ts`'s
   *     listing rung, which every other measured registry field already
   *     applies), `[]` when none did. A consumer
   *     treats a field named here as UNKNOWN — no active picker row, no
   *     queued badge — the same treatment an absent field already gets,
   *     never a positive "ccd cleared it" or "ccd never set it" claim.
   *     Required on every FRESHLY ASSEMBLED record; `reviveRoute` below is
   *     the one reader tolerating its absence on an OLDER PERSISTED frame
   *     (a `state-cache.json` a pre-fix-round-2 server wrote), defaulting
   *     absent to `[]` — optional on the wire, not optional in what a live
   *     read produces. The LIVE `fleet` WS frame carries the same
   *     optionality and is NOT tolerant on its own: `pwa/src/stores/
   *     fleet.ts`'s `asFleetMsg` casts the raw frame straight to `FleetMsg`
   *     rather than routing it through `reviveFleetSession`, so a frame
   *     from a pre-fix-round-2 server arrives with `route` non-null and
   *     `unreadable` genuinely absent. `SessionScreen.tsx`'s
   *     `routeUnreadable` (`routeInfo?.unreadable ?? []`) is the one reader
   *     on that path and tolerates it the same way `reviveRoute` does
   *     (whole-branch review fix wave, item #5).
   *
   * ADDITIVE, absence-permits: an older persisted `FleetSession[]` (a
   * `state-cache.json` from before this task) revives with `route: null`
   * through `reviveFleetSession` below — no `FLEET_PROTO` bump. */
  readonly route: {
    readonly fields: RouteFields; readonly degraded: string | null;
    readonly inert: readonly RouteField[]; readonly unreadable: readonly RouteReadField[];
  } | null;

  /**
   * Whether this workspace is a CHILD — minted by `dispatch` for a run and
   * marked so at creation (`$REG/<id>.child`, child-reclamation spec §5.1) —
   * `server/src/registry.ts`'s `SessionRecord.child`, carried straight onto
   * the wire. Three answers, never a boolean (`ChildMark`): `none`, `child`
   * with the minting run's id, or `unreadable` — a marker the registry listing
   * named whose bytes did not come back or did not parse as one run id.
   *
   * DISPLAY ONLY on this wire. No server decision reads it: the bind gate
   * (`coord/childBind.ts`) re-reads the registry at the instant it decides,
   * because a snapshot is exactly the staleness spec §5.3 refuses.
   *
   * ADDITIVE, absence-permits: an older persisted `FleetSession[]` revives
   * with `{ kind: 'none' }` through `reviveFleetSession` below — a frame
   * written before markers existed describes no children. The LIVE `fleet`
   * frame is CAST, not revived (`pwa/src/stores/fleet.ts`'s `asFleetMsg`), so a
   * frame from a server older than this field arrives with the key genuinely
   * absent: a PWA reader must read `s.child?.kind` and treat `undefined` as
   * `none`. No `FLEET_PROTO` bump.
   */
  readonly child: ChildMark;

  /**
   * What this session is to the routing (D-5301, coordinator-first spec §8):
   * `sessionRoleOf(child)` (`server/src/roleOf.ts#sessionRoleOf`), the one derivation, computed by
   * `server/src/fleet.ts` from the registry's `.child` reading. The PWA shows a
   * quiet "coordinator" badge from it before any run exists.
   *
   * ADDITIVE, absence-permits: `null` is "this record does not say" — an older
   * persisted `FleetSession[]` revives with `null` (`reviveFleetSession`), and
   * a live frame from an older server arrives with the key absent, so a PWA
   * reader treats `undefined` and `null` alike as no role, and shows no badge.
   * It is never re-derived from a revived `child`, which an older snapshot
   * defaults to `none`: that would badge a pre-marker child a coordinator.
   */
  readonly role: SessionRole | null;

  /** Where this workspace was RELEASED from, or `null` — `ReleasedFrom`, at the end of this file, carries the
   *  contract; `releasedFromOf` there is the field's one reader. */
  readonly releasedFrom: ReleasedFrom | null;

  /** The newest run that names THIS incarnation of the session, in any state, or `null` — `SessionRun`, at the end of this
   *  file, carries the contract; `sessionRunOf` there is the field's one reader. Optional on the type because the live
   *  frame is cast and an older server omits the key; the server's `assembleFleet` always sends it. */
  readonly run?: SessionRun | null;
  /** The newest OPEN run that names this incarnation, or `null`: the other named query beside `run`, with its contract. */
  readonly openRun?: SessionRun | null;
  /** The continuity lane's live generation of this session's identity (wave 355): `SessionGeneration`, in
   *  `sessionGeneration.ts`, carries the contract; `sessionGenerationOf` there is the field's one reader. */
  readonly generation?: SessionGeneration;
  /** The landing radar's reading of THIS session's pull request, or ABSENT (landing order wave 4b, `SessionLanding`
   *  below carries the contract). ADDITIVE and optional (`FLEET_PROTO` untouched). Absence DELIBERATELY collapses every
   *  condition in which the radar does not speak for the session now: no radar, no or stale, unreadable, oversized or
   *  unmeasured `probe`, a head with no match, a branch or PR that moved since the tick, an older server (D-7481). No
   *  reader may branch on which one applies, and absence is never "no conflict". The live frame is CAST, so the PWA
   *  reads the field only through `landingOf`, which also ages it. */
  readonly landing?: SessionLanding;
}

/** One merge answer of the radar, as the wire carries it (wave 3b's `clean`, `conflict` and `unmeasured`). */
export const LANDING_MERGE_STATES = ['clean', 'conflict', 'unmeasured'] as const;
export type LandingMergeState = (typeof LANDING_MERGE_STATES)[number];
export const isLandingMergeState = (v: unknown): v is LandingMergeState =>
  typeof v === 'string' && (LANDING_MERGE_STATES as readonly string[]).includes(v);

/** A predicted conflict of one head with ANOTHER open head: that head's PR number and the paths git named. */
export interface LandingConflict { pr: number; paths: string[]; pathsCut: boolean }

/** What the radar measured for one session's head (D-7479, D-7484): `at` is the doc's own clock. `base` is the head
 *  against the base branch `baseRef`. `paired` is whether the head was in the radar's pairwise set; `conflicts` and
 *  `unmeasuredWith` are the other heads it conflicts with or could not be measured against. `cut` says what the radar
 *  left out: `heads` and `pairs` are its own cuts, `unbound` is a fleet head the radar did not pair (D-7479). Every
 *  path is cut to 300 characters. "No predicted conflicts" is only ever said of a landing that is clean in every
 *  field (D-7480). */
export interface SessionLanding {
  at: string; pr: number; head: string; baseRef: string;
  base: { state: LandingMergeState; paths?: string[]; pathsCut?: boolean };
  paired: boolean; conflicts: LandingConflict[]; unmeasuredWith: number[];
  cut: { heads: boolean; pairs: boolean; unbound: boolean };
}

/**
 * Tolerant read of `FleetSession.unmeasured` for a value that has NOT been
 * through `reviveFleetSession` — i.e. the live `fleet` WS frame.
 * `pwa/src/stores/fleet.ts`'s `asFleetMsg` validates only
 * `Array.isArray(sessions)` and casts (`return m as FleetMsg`); a LIVE frame
 * never revives. `FLEET_PROTO` stays 1 for this field on purpose (additive,
 * so an older server keeps talking to a newer client by design), so a row
 * from a server that predates Task 2 — a rollback, a `dist-pwa` deployed
 * before the process restarts, a cached client shell reconnecting to an old
 * process — can genuinely omit the `unmeasured` key at runtime even though
 * the type says it is required. Reading `.unmeasured.length` directly on
 * such a row is a hard `TypeError` (blocking review finding 2, MEASURED: it
 * killed `saveFleetSnapshot` and, via `SessionLine.tsx`, the renderer too).
 *
 * This is the one place both call sites (`pwa/src/lib/offline.ts`,
 * `pwa/src/fleet/SessionLine.tsx`) read the field, so they cannot drift onto
 * two different fallbacks. Absence reads as measured (`[]`) — the same rule
 * `optUnmeasured` below already applies on the persisted-snapshot revival
 * path: every session a pre-Task-2 build ever sent was, by that build's own
 * registry read, either fully measured or dropped outright, so there is no
 * history here to be ignorant about.
 */
export function unmeasuredFields(s: { unmeasured?: readonly IdentityField[] }): readonly IdentityField[] {
  return s.unmeasured ?? [];
}

/**
 * Tolerant read of `FleetSession.substrate` for a value that has NOT been
 * through `reviveFleetSession` — the live `fleet` WS frame, cast on arrival
 * (`unmeasuredFields` above records the whole argument, and the TypeError it
 * cost the one time a field was read directly). The ONE place every PWA
 * surface (chip, affordance gates, banner) reads the field, so they cannot
 * drift onto different fallbacks: a missing key or a null reads as "no fault".
 *
 * A PRESENT object degrades PER-HALF, never per-object — the `stampParts`
 * discipline (`pwa/src/fleet/lifecycleWords.ts`): the object's presence is
 * itself the fault claim, and collapsing a half-valid one to null would
 * un-flag a row a supervisor flagged. A bad `at` keeps the text (`at: 0`, the
 * same "undatable" value the unreadable-marker registry arm ships, so
 * renderers already suppress the timestamp for it); a bad or empty text keeps
 * the fault with a synthesized reason — never `''`, which renders as a blank
 * chip that looks like a styling bug instead of a fault.
 */
export function substrateFault(
  s: { substrate?: { at: number; text: string } | null },
): { at: number; text: string } | null {
  const v = s.substrate ?? null;
  if (v === null || typeof v !== 'object') return null;
  const raw = v as { at?: unknown; text?: unknown };
  return {
    at: typeof raw.at === 'number' && Number.isFinite(raw.at) ? raw.at : 0,
    text: typeof raw.text === 'string' && raw.text !== '' ? raw.text : 'substrate fault (reason unreadable)',
  };
}

/**
 * Tolerant read of `FleetSession.graphQueries` for a value that has NOT been
 * through `reviveFleetSession` — the live `fleet` WS frame, cast on arrival
 * by `pwa/src/stores/fleet.ts`'s `asFleetMsg` (`unmeasuredFields` above
 * records the whole argument). The ONE place every PWA surface reads this
 * field, so the fleet card and the run board cannot drift onto two different
 * fallbacks — CLAUDE.md's wire rule, "a SINGLE reader per field".
 *
 * ABSENCE READS AS NULL, i.e. as "nothing measured" — the opposite degrade
 * from `unmeasuredFields`, and deliberately so. This field is ADDITIVE with
 * `FLEET_PROTO` held at 1 (see its docstring above), which is a promise that
 * a server predating it keeps talking to a newer client; such a server omits
 * the key, and a row from it is IGNORANT of the count, never a witness that
 * the session read nothing. Read raw, `undefined !== null` is true and the
 * chip renders `graph ` with no number under a `title` reading `undefined
 * graphify read(s) this session` — a numberless chip on the one row the
 * chip's whole `0`-versus-`null` split exists to keep apart (D-1251,
 * MEASURED on both surfaces before this reader existed).
 *
 * A present-but-unusable value (a string, `NaN`, `Infinity` — shapes the wire
 * type forbids and only a broken or hostile peer sends) degrades to `null`
 * too: unmeasured is the honest answer for a count nobody can read, and it is
 * the same rule `optNum` applies on the revival path.
 */
export function graphReadCount(s: { graphQueries?: number | null }): number | null {
  return tolerantCount(s.graphQueries);
}

/**
 * The ladder both graph counters climb, spelled once. Absent, explicitly
 * null, or present-but-unusable (a string, `NaN`, `Infinity` — shapes the
 * wire type forbids and only a broken or hostile peer sends) all read as
 * `null`, "nothing measured"; a finite number reads as itself, `0` included.
 *
 * Private, and derived from rather than replacing the two named readers
 * above and below: CLAUDE.md's wire rule is a SINGLE reader per FIELD, which
 * is about every surface agreeing on one fallback, not about the two fields
 * sharing none of their mechanics. Two hand-kept copies of one four-condition
 * ladder drift, and the one that drifts is the one nobody is reading —
 * `io.ts`'s own rule beside `readFileMeasured`. Each field keeps its own
 * exported name, its own docstring and its own key, so no call site can
 * accidentally read the other's number.
 */
function tolerantCount(raw: number | null | undefined): number | null {
  const v = raw ?? null;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Tolerant read of `FleetSession.graphGateDenials` — R5's counter, D-1613 —
 * for a value that has NOT been through `reviveFleetSession`. Every word of
 * `graphReadCount`'s argument above applies here unchanged, and for the same
 * measured reason (D-1251): the live `fleet` frame is CAST, not revived, this
 * field is ADDITIVE with `FLEET_PROTO` held at 1, and a server predating it
 * omits the key entirely. Read raw, `undefined > 0` is FALSE, so that older
 * server's rows would silently lose the suffix rather than paint a broken
 * one — the quiet direction of the same bug, and the one that makes a gate
 * nobody can see look like a gate that never fires.
 *
 * The ONE place every PWA surface reads this field, so the fleet card and any
 * later surface cannot drift onto two different fallbacks.
 */
export function graphGateCount(s: { graphGateDenials?: number | null }): number | null {
  return tolerantCount(s.graphGateDenials);
}

/**
 * Tolerant read of `FleetSession.ask` for a value that has NOT been through
 * `reviveFleetSession` — the live `fleet` WS frame, cast on arrival by
 * `pwa/src/stores/fleet.ts`'s `asFleetMsg`. This field is ADDITIVE
 * (`FLEET_PROTO` held at 1), so a server predating Task 19 omits the key
 * entirely, and a row from it reads as a session with no ask — never as a
 * session whose ask this client failed to read — the same absence-permits
 * stance every sibling tolerant reader above takes.
 *
 * A present-but-broken shape (not an object, `parentId` not a non-empty
 * string, `state` not one of `AskState`'s seven tokens) degrades to `null`
 * whole: unlike `substrateFault`'s per-half tolerance, the `(state,
 * parentId)` pair only means something TOGETHER — a state with no parent to
 * name, or a parent with a state this build cannot read, has nothing honest
 * left to display, and there is no affordance behind this field to fail
 * open or closed toward (it is informational only).
 *
 * The ONE place every PWA surface reads this field, so the fleet card and
 * any later surface cannot drift onto two different fallbacks.
 * `SessionLine.tsx` then renders content for exactly `held`/`answered` —
 * the two the design doc gives words to (`FleetSession.ask`'s own
 * docstring) — so the other five valid-but-unrendered tokens read as "no
 * chip" here too, the same fold `assembleFleet` already applies
 * server-side, now doubled client-side for a server ahead of this build.
 */
export function sessionAsk(
  s: { ask?: { state: AskState; parentId: string; answeredBy?: string | null } | null },
): { state: AskState; parentId: string; answeredBy: string | null } | null {
  const v = s.ask ?? null;
  if (v === null || typeof v !== 'object') return null;
  const raw = v as { state?: unknown; parentId?: unknown; answeredBy?: unknown };
  if (typeof raw.parentId !== 'string' || raw.parentId === '' || !isAskState(raw.state)) return null;
  // `answeredBy` (F1) degrades ON ITS OWN and never rejects the chip: a
  // server predating that field omits the key entirely, and an unattributed
  // `answered` row is a real shape (see `FleetSession.ask`'s docstring).
  // Absent, wrong-typed and blank all read as "the row names no principal";
  // the one thing a reader must never do is substitute `parentId`.
  const by = raw.answeredBy;
  return {
    state: raw.state,
    parentId: raw.parentId,
    answeredBy: typeof by === 'string' && by !== '' ? by : null,
  };
}

/** `with-coordinator-state` (D-5296): what the quiet state carries. `since` is
 *  the hold's start (the asks row's mint time, ms) and `notifyAt` the moment
 *  the operator is notified (`askNotifyAt` of that same time), both epoch ms. */
export interface WithCoordinator {
  kind: 'question' | 'approval';
  parentId: string;
  since: number;
  notifyAt: number;
}

/** D-5296: THE ONE reader of `FleetSession.withCoordinator` on a live (cast,
 *  not revived) frame and in the bucket ladder. A server predating the field
 *  omits the key: `undefined` reads as null. A present-but-malformed value
 *  (not an object, an unknown `kind`, a blank `parentId`, a non-finite
 *  `since` or `notifyAt`) also reads as null, never a throw: null is the old
 *  answer, Needs-you, which is the safe direction for a state that hides a
 *  question from the operator's list. */
export function sessionWithCoordinator(s: { withCoordinator?: unknown }): WithCoordinator | null {
  const v = s.withCoordinator;
  if (v === undefined || v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as { kind?: unknown; parentId?: unknown; since?: unknown; notifyAt?: unknown };
  if (o.kind !== 'question' && o.kind !== 'approval') return null;
  if (typeof o.parentId !== 'string' || o.parentId === '') return null;
  if (typeof o.since !== 'number' || !Number.isFinite(o.since)) return null;
  if (typeof o.notifyAt !== 'number' || !Number.isFinite(o.notifyAt)) return null;
  return { kind: o.kind, parentId: o.parentId, since: o.since, notifyAt: o.notifyAt };
}

/** D-5296, D-5390: the words of the quiet state, for the card and the header alike:
 *  `with coordinator · <parent's short name>`. The short name is the parent's
 *  id less the child's own `<project>-` prefix (a held ask's parent is in the
 *  child's project, D-5363), or the whole id when it does not carry that
 *  prefix. `title` says why the operator was not asked, and when they will be. */
export function withCoordinatorWords(wc: WithCoordinator, project: string): { text: string; short: string; title: string } {
  const prefix = `${project}-`;
  const short = project !== '' && wc.parentId.startsWith(prefix) && wc.parentId.length > prefix.length
    ? wc.parentId.slice(prefix.length)
    : wc.parentId;
  const what = wc.kind === 'approval' ? 'permission prompt' : 'question';
  return {
    text: `with coordinator · ${short}`,
    short,
    title: `${wc.parentId} holds this ${what} and may answer it first; you are notified at ${new Date(wc.notifyAt).toISOString().slice(11, 19)} UTC unless it answers or hands it over. You can still answer it yourself.`,
  };
}

/**
 * Tolerant read of `FleetSession.ctxPct` (D-2011/D-2016) for a value that has
 * NOT been through `reviveFleetSession` — the live `fleet` WS frame, cast on
 * arrival by `pwa/src/stores/fleet.ts`'s `asFleetMsg` (`unmeasuredFields`
 * above records the whole argument). Same contract, and the same
 * `tolerantCount` ladder, as `graphReadCount`/`graphGateCount` above — this
 * was the one additive field on `SessionLine.tsx`'s row still read straight
 * off the cast frame (`session.ctxPct`) rather than through a named reader,
 * which CLAUDE.md's "single tolerant reader per wire field" rule forbids
 * regardless of whether the raw read happens to render safely today. It did,
 * by luck of the comparison operator rather than by contract: an older
 * server omitting the key leaves `session.ctxPct` `undefined` at runtime,
 * and `undefined >= 80` is `false`, so the pressure chip simply does not
 * render — a coincidence this reader turns into a guarantee.
 *
 * ABSENT, EXPLICITLY NULL, OR PRESENT-BUT-UNUSABLE (a string, `NaN`,
 * `Infinity` — shapes the wire type forbids and only a broken or hostile
 * peer sends) all read as `null`, "nothing measured". A finite number reads
 * as itself, `0` included — `FleetSession.ctxPct`'s own docstring: a session
 * Claude Code reports freshly compacted at 0% is a real, distinct reading
 * from one this build never measured, and folding the two to one value is
 * the overloaded-null this project's CLAUDE.md forbids.
 */
export function ctxPressure(s: { ctxPct?: number | null }): number | null { return tolerantCount(s.ctxPct); }

/** Tolerant read of `FleetSession.paneCols` off a cast live frame — the same
 *  ladder as `ctxPressure`: absent (an older server), null, or unusable all
 *  read as `null`, "unmeasured", which no caller may treat as wide. */
export function paneWidth(s: { paneCols?: number | null }): number | null {
  return tolerantCount(s.paneCols);
}

/** The task list Claude Code keeps for a session, as the TUI's widget shows it:
 *  `subject` is the row label, `activeForm` the present-participle line the
 *  spinner wears while the task runs ("Building claude_spend_reader…"). */
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const TASK_STATUS_MAP: Record<TaskStatus, true> = { pending: true, in_progress: true, completed: true };
export const TASK_STATUSES: readonly TaskStatus[] = Object.keys(TASK_STATUS_MAP) as TaskStatus[];

export interface TaskItem {
  id: string;            // numeric string — Claude Code's own file name / task number
  subject: string;
  activeForm: string;
  description: string;
  status: TaskStatus;
}

/** Card-sized summary of the same list — what a glance needs, without the rows. */
export interface TaskProgress {
  total: number;
  done: number;
  running: number;
  active: string | null; // activeForm of the first in-progress task, else null
}

/** What a session was measured running, from its usage sidecar
 *  (`~/.cc-sessions/usage/<ccd-id>.json`, written by the statusline hook on
 *  every render — routing spec 2026-09-14 §6). `ts` is the hook's clock in
 *  epoch SECONDS; `stale` is the server's verdict against `USAGE_FRESH_S`.
 *  `class` is one of `shared/models.ts`'s `CLASSES` or null, derived from
 *  `model` by `familyClassOf` on the SERVER and never carried by the hook; it
 *  is spelled `string` here because this file imports nothing (one pinned
 *  import line) and a second copy of the class list is what
 *  `single-definition.test.ts` forbids — a consumer compares by string.
 *  Additive on the wire: an older server omits the whole field. */
export interface SessionUsage {
  readonly ts: number;
  readonly model: string | null;
  readonly class: string | null;
  readonly effort: string | null;
  readonly ctxPct: number | null;
  /** Overlord W0-18: the context's size in tokens, Claude Code's statusline field
   *  `context_window.total_input_tokens` (input plus cache read plus cache creation), the figure the renewal triggers
   *  read. Null when the sidecar has none or it is not a number above zero: never 0 for "no reading". Optional
   *  because an older sidecar omits it. Two readers, one rule (`tokenCountOf`): `parseUsageSidecar` reads the sidecar,
   *  and `reviveUsage` reads the persisted shape (a state-cache or offline snapshot) back. */
  readonly ctxTokens?: number | null;
  /** Overlord W0-18: the context window's size in tokens, `context_window.context_window_size`. Null as for
   *  `ctxTokens`, and read by the same two readers through `tokenCountOf`. Optional because an older sidecar omits it. */
  readonly ctxWindow?: number | null;
  readonly cost: number | null;
  /** D-8267: when the main conversation's cached prompt prefix leaves its TTL, in epoch SECONDS (the sidecar's unit):
   *  Claude Code's documented statusline field `prompt_cache.expires_at` (v2.1.251 and later), null when the last
   *  response reported no cache tokens or the payload had no `prompt_cache`. `predictIdleCompactAt` reads it. Optional
   *  because an older server omits it; this server always writes it. */
  readonly cacheExpiresAt?: number | null;
  readonly stale: boolean;
}

/** A token count's one rule (`SessionUsage.ctxTokens`, `.ctxWindow`; review 1927 I2, review 1937 F4): a finite number
 *  above zero, else null. A negative is no reading, never a small context; nor is a zero, which Claude Code sends before
 *  a conversation's first API response, and which as a window would make a ratio NaN or Infinity. */
export const tokenCountOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Where a workspace's pull request is, as ccrc last managed to find out.
 *
 *  `unchecked` is a FIRST-CLASS state, not a synonym for "no PR": keying the
 *  header control's visibility on `pr !== null` would make its absence an
 *  affirmative claim ("this session cannot have a PR") rendered identically to
 *  "we have not looked", and would put the retry affordance behind a control
 *  that is not on screen. */
export type PrPhase =
  | 'unchecked' | 'none' | 'no-commits' | 'open' | 'draft' | 'merged' | 'closed' | 'unknown';

/** CI rollup. `null` means NO CHECKS ARE CONFIGURED — distinct from 'pending',
 *  and rendered with different words.
 *
 *  `'unmeasured'` is the arm `null` used to swallow. Since the check rollup
 *  became its OWN gh call (it cannot ride the 100-PR window — that is answered
 *  `HTTP 504`), it can fail on its own while the rows come back perfectly: a
 *  timeout, a 5xx, or a join that would not run. Every one of those left the
 *  row with no `statusCheckRollup` key, which `checksFor` read as `null`, which
 *  this file defines as the AFFIRMATIVE claim "no checks are configured" and
 *  `PrKeycap` renders as exactly that — under a fresh `checkedAt`, on a PR
 *  whose build may be red. A read that did not happen must not wear the words
 *  of a read that did. */
export type PrChecks = 'pass' | 'fail' | 'pending' | 'unmeasured' | null;

/**
 * Why a `PrState`'s phase is `unknown`. Every member but `merge-unproven` and
 * `branch-drift` is a FAILED READ; those two are the opposite — nothing failed.
 * `merge-unproven`: GitHub answered fine and said MERGED, and a conjunct of the
 * merge predicate did not hold, so ccrc declines to call it merged. It exists
 * because `error` renders as "GitHub could not be read", which in that case is
 * simply untrue. `branch-drift`: ccrc's registry and git's worktree record name
 * different branches for one workspace, so "this workspace's branch" has two
 * candidate answers and ccd measures neither — the poller BINDS a PR to a name
 * and persists that binding, so picking a side would rewrite lineage rather
 * than report a fact. Reconcile with `ccd ws-rename`.
 *
 * Among the FAILED reads, `unavailable` and `truncated` are the two that name
 * GitHub's own fault rather than ours, and they exist because `error` — the
 * catch-all, which renders "GitHub could not be read." — was spending one
 * sentence on three unrelated worlds. Measured 2026-08-26 against a live repo
 * with several thousand PRs of history: `unavailable` is a 5xx from
 * api.github.com/graphql (500/502/503/504) — the request arrived and the far
 * side could not finish it, on 3/3 attempts, so the identical query will fail
 * identically and the remedy is to ask GitHub for less rather than to check
 * the token. `truncated` is a body that started and stopped (`unexpected end
 * of JSON input`), where a retry may simply succeed. `error` keeps everything
 * whose shape is genuinely unknown, which is the only thing it was ever an
 * honest answer for.
 *
 * `cut-short`: ccrc's own read of the PRs was ended before it answered — the runner's kill or the server's wait (not GitHub)
 *
 * `train-unproven` (D-7362) is the one reason a `closed` phase carries: GitHub says CLOSED and the PR wears the
 * deployment's landed-in-train label, but ccd could not prove the landing from the train record (the train PR it names
 * is MERGED and lists it at exactly its head). A label alone never makes a PR merged, so it stays closed and says why.
 *
 * `train-unread` (D-7378) is that same labelled CLOSED PR when its train record could not be READ at all: no budget
 * (the `--project` sweep has none and reads only kept proofs), a timeout, GitHub unreachable. It is a failed read, so
 * the phase is `unknown`: never `closed`, which would end a run on a PR that may well have landed. `ccd pr-train-prove`
 * proves it and keeps the proof, and the next sweep reads `merged`.
 *
 * Integration finding 7. This vocabulary lived in FOUR places: this union
 * (inline in `PrState.reason`), the snapshot-revival list below, `prstate.ts`'s
 * `REASONS` Set, and `PrKeycap.tsx`'s `REASON_TEXT`. Only the last of the four
 * failed when a member was added — `Record<PrReason, string>` over the union is
 * exhaustive — so a tenth reason could ship, be produced by ccd, be accepted by
 * neither validator, and arrive at the cap as `null`: a greyed control with no
 * explanation, which is the exact failure §6 forbids and the exact failure that
 * looks like nothing is wrong.
 *
 * Naming the union is half the fix; the other half is `PR_REASONS` below, which
 * is DERIVED from it rather than restated, so the runtime list gets the same
 * compile-time exhaustiveness the map already had.
 */
export type PrReason =
  | 'timeout' | 'offline' | 'unauthenticated' | 'rate-limit'
  | 'no-remote' | 'unsupported' | 'agent-down' | 'error'
  | 'merge-unproven' | 'branch-drift'
  | 'unavailable' | 'truncated' | 'cut-short'
  | 'train-unproven' | 'train-unread';

/**
 * The runtime list, derived from the type. `Record<PrReason, true>` is what
 * makes adding a member to `PrReason` FAIL LOUDLY here — TS2739, "missing the
 * following properties" — instead of silently producing a list that is one
 * short. It fails in the other direction too (TS2353 on a key the union does
 * not have), which a hand-maintained array cannot do at all: today's arrays
 * were typed `readonly string[]`, and `readonly string[]` accepts a typo.
 *
 * This is the same technique `PR_PHASES`' own comment names for the phase list,
 * applied to the value rather than only to a test.
 *
 * `Object.keys` is safe to derive an ORDER from here because the map's keys are
 * all non-numeric strings, for which insertion order is specified. Nothing
 * downstream depends on the order regardless — both consumers ask membership.
 */
const PR_REASON_MAP: Record<PrReason, true> = {
  timeout: true, offline: true, unauthenticated: true, 'rate-limit': true,
  'no-remote': true, unsupported: true, 'agent-down': true, error: true,
  'merge-unproven': true, 'branch-drift': true,
  unavailable: true, truncated: true, 'cut-short': true,
  'train-unproven': true, 'train-unread': true,
};
export const PR_REASONS: readonly PrReason[] = Object.keys(PR_REASON_MAP) as PrReason[];

/**
 * The validator that goes with the list, and the only way to narrow an
 * untrusted string to a `PrReason`. Same shape and same reasoning as
 * `isPrPhase` below: the parameter is `unknown` so nothing can be smuggled in
 * by claiming it is already a reason, and the CONSTANT is cast rather than the
 * input — `PR_REASONS.includes(raw as PrReason)` asserts the very thing the
 * check is asking.
 *
 * The `typeof` guard carries `isPrPhase`'s disclosed limitation verbatim: it
 * cannot be pinned by a test, because `Array.prototype.includes` uses
 * SameValueZero and no non-string is ever SameValueZero-equal to a string, so
 * dropping it returns the identical answer for every value in the universe. It
 * stays because the castless mutation is a type error, which means the only way
 * to remove it is to write an assertion on untrusted input.
 */
export function isPrReason(v: unknown): v is PrReason {
  return typeof v === 'string' && (PR_REASONS as readonly string[]).includes(v);
}

export interface PrState {
  phase: PrPhase;
  number: number | null;
  url: string | null;
  title: string | null;
  checks: PrChecks;
  /** Names of the FAILING checks. GitHub-sourced and attacker-controllable on
   *  any repo that accepts fork PRs, so this is inert text everywhere it is
   *  rendered: never a prompt, never an argv, never a shell word. */
  checkNames: string[] | null;
  ahead: number;                 // commits past base
  /** Why `phase` is `unknown` — see `PrReason` above, which is where the
   *  vocabulary is defined and where the next member is added. Null when the
   *  phase is not `unknown`, or when a read succeeded. */
  reason: PrReason | null;
  checkedAt: number | null;      // epoch ms of the gh read that produced this
  mergedAt: number | null;
  /** Epoch ms the sweep will next try this project, or null when nothing is
   *  scheduled. §6's rate-limit row promises the UI shows the reason AND the
   *  retry time, and `prBackoff` is the only thing that knows it — 15 minutes
   *  of a greyed cap with no explanation reads as broken rather than as
   *  waiting. Null on a ROUTE read failure, which backs nothing off and must
   *  not borrow the lane's clock. */
  retryAt: number | null;
}

/**
 * "We have not looked yet", as ONE object.
 *
 * Integration finding 6. This literal existed three times — `PrKeycap.tsx:17`,
 * `watch.ts:48` and `prstate.ts:190` (as `UNCHECKED`) — and the first of them
 * carried the docstring "Exported because `PrSheet` needs the identical object
 * and a second copy would drift." Two more copies appeared anyway, which is the
 * finding: a comment saying "do not copy this" is not a mechanism, and the two
 * copies were in a package that could not import the first one. `shared/` is
 * the only module all three sides already depend on, so this is the only place
 * the definition can live and still be reachable from the pwa, the server and
 * the agent.
 *
 * The drift is not hypothetical bookkeeping. `PrState` has eleven fields;
 * `watch.ts` spreads this as the base for a state it then marks `unknown`, and
 * `prstate.ts` spreads it inside `unknownView`. A field added to the interface
 * and to two of three copies gives the third `undefined` where the type
 * promises `null`, and `undefined !== null` is TRUE — the exact shape the
 * snapshot-revival comment below spends thirty lines on.
 *
 * FROZEN, because one shared object is exactly the situation where a caller
 * mutating it in place creates a fourth copy that no grep can find. Every
 * consumer spreads it; nothing needs to write to it.
 *
 * A FOURTH COPY IS CAUGHT, not merely discouraged:
 * `server/test/single-definition.test.ts` scans `shared/`, `server/src`,
 * `pwa/src` and `agent/src` for an object literal opening `phase: 'unchecked'`
 * and fails on any occurrence outside this file.
 */
export const UNCHECKED_PR: PrState = Object.freeze({
  phase: 'unchecked', number: null, url: null, title: null, checks: null, checkNames: null,
  ahead: 0, reason: null, checkedAt: null, mergedAt: null, retryAt: null,
});

/**
 * The eight phases as a runtime value, so a string read off disk (written by
 * ccd, possibly a version behind) can be validated rather than trusted.
 *
 * MODULE-PRIVATE (verify round 2, P3), and that is the pin. The fix for
 * integration finding 3 removed the double cast from `registry.ts` but nothing
 * stopped it coming back: the verifier reverted that line to the reported
 * defect verbatim and measured `tsc -p server` clean, the server suite
 * 1005/1005 and `typecheck-tests` 7/7 — the fix was not pinned against its own
 * reversal at the very call site the finding named.
 *
 * I tried to close that with a type first, and it does not work. MEASURED, not
 * assumed: branding the registry read (`type UntrustedField = string & {
 * readonly [B]: true }`) does NOT make `raw as PrPhase` an error, because
 * TypeScript's COMPARABLE relation permits asserting an intersection to a
 * subtype of one of its constituents. Both brand shapes I tried, and the whole
 * reverted expression built on them, compiled clean. A cast is what a cast is
 * for; no type in this language refuses one.
 *
 * What DOES refuse it is not having the constant. With `PR_PHASES` unexported,
 * `PR_PHASES.includes(prPhaseRaw as PrPhase)` cannot be written in
 * `registry.ts`, in `watch.ts`, in the PWA or anywhere else — it is TS2459
 * ("declared locally, but it is not exported") before the casts are even
 * considered. `isPrPhase` is the only door, which is what the rule three lines
 * down has been asking for in prose since it was written. Nothing outside this
 * module used the list (checked across server/src, shared, pwa/src and agent);
 * the test that needs the eight values derives them from `Record<PrPhase,true>`
 * instead, which is a stronger statement anyway.
 *
 * DISCLOSED RESIDUAL, stated rather than implied: inside THIS module the list
 * is in scope, so the shape is still writable here — see `isPrPhase`'s own
 * comment. Re-exporting the constant is also always available. What is closed
 * is the class the verifier found: a one-line reversal at a call site, in a
 * different file, that reads as ordinary and leaves every gate green.
 */
const PR_PHASES: readonly PrPhase[] =
  ['unchecked', 'none', 'no-commits', 'open', 'draft', 'merged', 'closed', 'unknown'];

/**
 * The validator that goes with the list. Use THIS, never `PR_PHASES.includes(x
 * as PrPhase)` (final review, integration finding 3).
 *
 * `PR_PHASES` is typed `readonly PrPhase[]`, so `.includes` demands a `PrPhase`
 * argument — which forces a caller holding an untrusted string to write
 * `raw as PrPhase`, asserting the very thing the check is asking, and then a
 * SECOND cast on the result. `registry.ts` did exactly that
 * (`PR_PHASES.includes(prPhaseRaw as PrPhase) ? (prPhaseRaw as PrPhase) : null`),
 * three lines under a comment in this file telling it not to. Behaviourally it
 * was fine — `null as PrPhase` is not in the array, so it fell through to
 * `null` — but the same shape one refactor later ("the raw read is now
 * `unknown`", "the phase list is now built from config") reads as validated
 * while asserting its way past the validation.
 *
 * A predicate removes both casts and narrows for real: the `unknown` parameter
 * means nothing can be smuggled in by claiming it is already a phase, and the
 * `typeof` guard means a non-string (a `null` off a half-written registry
 * entry, a number from a JSON snapshot) answers `false` rather than reaching
 * `.includes` as a `PrPhase`-shaped lie.
 *
 * The `typeof` guard is load-bearing and CANNOT be pinned by a test (verify
 * round 2, P3): dropping it and writing `.includes(v as string)` returns the
 * identical answer for every value in the universe, because
 * `Array.prototype.includes` uses SameValueZero and no non-string is ever
 * SameValueZero-equal to a string. That is a proof, not a guess — it is why the
 * seven "rejects a non-string" cases next door discriminate nothing. The guard
 * stays because the CASTLESS form of the mutation (`.includes(v)` on an
 * `unknown`) is TS2345, so the only way to remove it is to write an assertion
 * on the untrusted input, in the one function whose entire job is not doing
 * that, four lines under a comment saying so.
 */
export function isPrPhase(v: unknown): v is PrPhase {
  return typeof v === 'string' && (PR_PHASES as readonly string[]).includes(v);
}

/** What `GET /api/sessions/:id/pr` answers. `draft` is present ONLY in phase
 *  `none` — the one phase whose sheet is a composer — and `facts` is the line
 *  the composer always shows above the confirm. */
export interface PrView {
  pr: PrState;
  draft: { title: string; body: string } | null;
  /** `commits` and `dirty` are null for UNMEASURED — the branch did not resolve,
   *  or the worktree could not be corroborated and its tree read (deviation 10).
   *  Null is not 0: 0 is the claim "nothing past base" / "nothing uncommitted". */
  facts: {
    branch: string; baseShort: string; repo: string;
    commits: number | null; dirty: number | null;
  } | null;
}

/** One checkout nested under a workspace's worktree, as `_ws_child_manifest`
 *  reports it on the audit wire — a REGISTERED child (`git worktree add`
 *  ccd itself ran, found via `_ws_children`) or a filesystem `stray` it
 *  merely found sitting there. These are exactly the fields `_ws_fingerprint`
 *  hashes into `childrenDigest`, so what changes here is what invalidates a
 *  reap token.
 *
 *  `stray: true` carries `branch`, `headOid`, `dirty` and `busy` all `null` —
 *  an unregistered checkout ccd did not create earns no claim about its
 *  state, only the fact that something is there at `path`. A registered
 *  child gets the real reading: `dirty` is a count of uncommitted paths in
 *  ITS worktree (`0` is a real measurement, "clean"), `busy` is the git
 *  operation in progress there or `null`, and `headOid` is its resolved HEAD. */
export interface WsAuditChild {
  path: string;
  branch: string | null;
  headOid: string | null;
  dirty: number | null;
  busy: string | null;
  stray: boolean;
}

/** `enabled` = a `default.target.wants` symlink exists; `loaded` = the manager
 *  knows the unit but it is not boot-persistent; `absent` = `list-units` does
 *  not name it. NB `systemctl show` on an uninstantiated template reports
 *  `LoadState=loaded`, which is why ccd's probe must be `list-units`. */
export type WsAuditUnit = 'enabled' | 'loaded' | 'absent';
const WS_AUDIT_UNIT_MAP: Record<WsAuditUnit, true> = { enabled: true, loaded: true, absent: true };
export const WS_AUDIT_UNITS: readonly WsAuditUnit[] =
  Object.keys(WS_AUDIT_UNIT_MAP) as WsAuditUnit[];
export function isWsAuditUnit(v: unknown): v is WsAuditUnit {
  return typeof v === 'string' && (WS_AUDIT_UNITS as readonly string[]).includes(v);
}

/** `ccd ws-audit --session <id>`, with a server-added `sentence`. `token` is
 *  present ONLY when `verdict === 'reapable'`; the client sends it back as
 *  `expect`, and ccd re-proves the world state matches it. */
export interface WsAudit {
  id: string;
  /** THE BRANCH A REAP WOULD REMOVE — git's worktree record for this workspace
   *  when git has one, which is what `_ws_reap_eval` evaluates and what step
   *  (g) CAS-deletes. It is NOT necessarily the registry's `branch` field: an
   *  operator who switches branch inside a workspace makes the two diverge, and
   *  that is the normal end state of a workspace that was archived and reused.
   *  ccd used to refuse that state outright; it now resolves it the way
   *  `ccd ws-rm` always has (git decides, the registry witnesses), so this
   *  field and `registryBranch` are two facts rather than one. */
  branch: string;
  /** The registry's own `branch` field — reported, never acted on. `null` from
   *  an older ccd that did not emit it (absence-permits); equal to `branch`
   *  whenever the two records agree, which is the ordinary case. */
  registryBranch: string | null;
  /** The one sentence naming both branches and which one goes, built on the box
   *  where both names and the workdir are in hand. Empty string when the two
   *  records agree, `null` from an older ccd. A client MUST NOT reassemble this
   *  from the two names — that would be a second definition of the same rule. */
  drift: string | null;
  base: string; workdir: string; project: string; repo: string;
  exists: boolean;
  /** `REAP_WTHEAD === the registry's branch` — and it is FALSE for two
   *  different reasons, which is why nothing should render off it alone.
   *  Either the two records genuinely disagree (drift), or git's record was
   *  never read at all: every Phase-A refusal that returns before the worktree
   *  block leaves `REAP_WTHEAD` empty (`no-such-session`, `not-archived`,
   *  `worktree-missing`, `detached-head`, `no-worktree-record`), as does the
   *  resume-shaped path. `drift` is the field that separates them — non-empty
   *  only where a disagreement was measured — and it is what the sheet renders.
   *  It used to imply a refusal (drift was one); it no longer does, so a
   *  `reapable` verdict can carry `false` here. */
  headMatchesRegistry: boolean;
  reaping: ReapCrumb | null;   // ccd's `.reaping` breadcrumb, parsed once at the wire (`optReapCrumb`, at the foot); null when none stands
  /* ── THE SESSION BEHIND THE WORKSPACE ──────────────────────────────────────
   * Computed by ccd BEFORE `_ws_reap_eval`'s early refusal, unlike everything
   * in the `null MEANS NOBODY LOOKED` block below — a `not-archived` verdict
   * nulls those and that is exactly the shape that made F8's orphan invisible
   * to the one artifact whose job is answering "what is the state of this
   * workspace". These three are answerable on every verdict, so they are
   * answered on every verdict. */
  alive: boolean;
  started: boolean;
  /** `null` when the fleet host has no `systemctl` at all — and, by the same
   *  degrade, when the ccd that answered predates these fields. Never a fourth
   *  state; "we could not see a unit" is one fact, not two. */
  unit: WsAuditUnit | null;
  /* ── `null` MEANS NOBODY LOOKED ────────────────────────────────────────────
   *
   * The six fields below, plus `stashes` and `merge.fetchedAt`, are `null`
   * when the read that would fill them never happened — final-round tests
   * review F3, the fourteenth instance of the class deviation 10 named ("a
   * number is a measurement") and the FIRST to reach the delete-confirmation
   * surface itself.
   *
   * They were `string[]` / `number` and ccd emitted `[]` / `0` on every
   * verdict, straight out of `_ws_reap_reset`. `ReapSheet.tsx` renders these
   * rows unconditionally and the refusal paragraph comes AFTER them, so a
   * workspace refused in Phase A — before `_ws_collect_ignored`, before the
   * stash read, before the PR fetch — was described to the human as
   * "uncommitted: none / not in git: 0 entries, 0 B / stashes: none". Every
   * PWA-reachable Phase-A refusal (`registry-branch-drift`,
   * `foreign-worktree`, `no-worktree-record`, `detached-head`,
   * `incomplete-registry`) leaves the worktree ON DISK, holding whatever those
   * rows deny.
   *
   * The nullability is the enforcement, not the documentation. `worktreeBytes`
   * and `clips[].bytes` are `| null` for the same reason and the docstring
   * below says why in full: a producer that must emit a `number` has exactly
   * two options for a read that did not happen, and one of them compiles. Any
   * reader that folds these into a total or a sentence has to say which
   * branch it is on, and `ReapSheet` says "not scanned".
   *
   * `dirty` is `null` on a narrower condition than the rest, deliberately:
   * `cmd_ws_audit` reads the working tree ITSELF rather than taking the
   * eval's count, so on a refusal whose worktree is present and readable the
   * list is a real measurement and stays an array. It is `null` only when
   * there was no directory to read, or when the read failed or half-finished
   * (rc plus stderr, the rule `_ws_gc_dirty` states for the file). */
  dirty: string[] | null;
  ignored: { path: string; bytes: number; sensitive: boolean }[] | null;
  ignoredCount: number | null; ignoredBytes: number | null;
  sensitive: string[] | null;
  /** How many secret-SHAPED names the F3 refinement filtered as vendored or
   *  template noise (`credentials.d.ts`, `.env.example`, …) rather than
   *  treating as sensitive — a count, never a silent drop, so a wrong filter
   *  is something anyone can notice from the audit's own output. `null` when
   *  the scan that would have filtered them never ran: this and `sensitive`
   *  are two answers from the one scan, so they are unmeasured together. */
  sensitiveFiltered: number | null;
  /** `~/.cc-clips/<id>` — the reap `rm -rf`s it, so the sheet has to list it.
   *  It is fingerprinted too (`clipsDigest`), so a clip pasted between the
   *  sheet and the tap refuses `state-changed` rather than being deleted.
   *
   *  `bytes` is `number | null` and the `null` is the POINT (cross-lane seam
   *  round, the thirteenth measurement forgery). `_ws_clip_manifest`
   *  (ccd:8631/6917) answered a failed `du`/`stat` with `0` for as long as this
   *  field was typed `number`, and that is not a coincidence: a producer that
   *  must emit a `number` has exactly two options for an unreadable clip, and
   *  one of them compiles. Typing the absence is what stops the next person
   *  reintroducing the fabrication to satisfy the compiler — it is how this
   *  class survived twelve closures.
   *
   *  Null is NOT 0 and it is NOT "empty file": 0 is the claim that `rm -rf`
   *  will reclaim nothing here. `ReapSheet.tsx`'s `clipsSizeText` is the only
   *  reader; it never folds a null into the sum, because a partial total is
   *  banned by name alongside 0 — it states what was measured and discloses
   *  the rest ("1 MB + 1 unmeasured"). Same rule, same wording, as
   *  `worktreeBytes` below and `archivedBytes` on the archive sheet.
   *
   *  AND THE ARRAY ITSELF IS `| null` — the sixteenth instance of the class
   *  (final-round confirmation-surface review), one rung above the thirteenth.
   *  The thirteenth typed an entry's SIZE; this types the LIST. A clips
   *  directory that exists and cannot be enumerated (`chmod 000`, measured:
   *  `find` exits 1 printing nothing) used to reach the wire as `[]`, and `[]`
   *  is not a degraded answer on this surface — `ReapSheet` renders it as
   *  **clips: none**, on a sheet whose Remove button was reachable, about
   *  pastes that exist nowhere else. `clipsDigest` was taken over the same
   *  `[]` on both sides, so the fingerprint agreed with itself and step (h)
   *  destroyed what nothing had listed.
   *
   *  `null` is "nobody could open the directory", `[]` is "it was opened and
   *  is empty", and ccd now refuses `clips-unreadable` rather than issue a
   *  token beside the null — so the only documents carrying it are refusals.
   *  Typed rather than documented for the reason `bytes` is: the empty array
   *  is the answer that compiles. */
  clips: { name: string; bytes: number | null }[] | null;
  /** `null` when `du` could not read the whole worktree — even partially, even
   *  a subdirectory — never a fabricated (and possibly ten-times-too-small)
   *  number (pre-merge fix round, finding F; deviation 10's rule). This is the
   *  figure `ReapSheet.tsx`'s confirm button prints before a destructive
   *  action, so it must say "unknown" rather than a number it cannot stand
   *  behind. */
  /** `stashes` is `null` until `_ws_reap_eval` has read the stash list — 0 is
   *  the claim "nothing stashed is at stake", and the sheet renders it as the
   *  word "none". */
  /** `commitsAheadOfBase` is `null` when `$base` did not resolve, `$branch` was
   *  empty, or the `rev-list` failed — final-round destructive review F2, the
   *  last surviving `|| x=0` in ccd. 0 is the claim "this branch is level with
   *  base", which is what `_pr_state_one` (ccd:5862) already refuses to
   *  fabricate for the identical figure on the PR sheet. */
  stashes: number | null; worktreeBytes: number | null; commitsAheadOfBase: number | null;
  pr: { number: number | null; url: string; mergeCommit: string; headRefOid: string };
  /** `fetchedAt` is `null` until Phase C actually fetched. 0 is a real epoch
   *  second and the sheet printed it through a relative-date formatter, so a
   *  refusal that never reached the fetch read "merged … 20669 days ago" —
   *  beside `pr.number` and `proof`, which have said `null` for that same
   *  state since deviation 10. */
  /** `contained` is the fifth proof and the one with no PR beside it: the
   *  branch was never pushed and its tip is an ancestor of a freshly fetched
   *  origin/HEAD, so nothing unique exists to lose. `pr.number` is `null` on
   *  that verdict — the audit claims no merge it did not witness.
   *  `train` is the sixth: a PR a merge train landed and closed, proven by
   *  the train record — the train PR it names is MERGED and lists it at
   *  exactly its head sha; `pr.number` is that PR and `pr.mergeCommit` the
   *  train PR's merge commit, since GitHub named no merge commit for it. */
  merge: { proof: 'ancestor' | 'tree' | 'patch-id' | 'cherry' | 'contained' | 'train' | null; fetchedAt: number | null };
  transcript: string;
  /** The checkouts nested under this workspace's worktree — registered
   *  children ccd created plus any filesystem strays found beside them
   *  (`_ws_child_manifest`), populated INDEPENDENTLY of `verdict`: the
   *  per-child ladder in `_ws_reap_eval` stops descending at the first
   *  refusal, but this array is the audit's own walk, so a workspace refused
   *  on its very first stray still reports every child behind it.
   *
   *  Same rule as `dirty`/`ignored`/`clips` above, one rung earlier: `null`
   *  is NOBODY LOOKED — Phase A refused before the worktree HEAD was even
   *  read, which is the exact signal the walk itself gates on, so it never
   *  ran. `[]` is a MEASUREMENT — the walk ran and this workspace has no
   *  children, registered or stray. Never conflate the two: a refusal that
   *  never reached the walk is not the same claim as a childless workspace. */
  children: WsAuditChild[] | null;
  verdict: string; detail: string; token?: string;
  sentence: string;
}

/** `ccd ws-reap`. Exactly one of `reaped`, `refused` or `indeterminate` is set. */
export interface ReapResult {
  /** `bytes` is `number | null` — final-round tests review F2, the third and
   *  last of ccd's `_ws_gc_bytes "$workdir"` sites to stop fabricating a 0
   *  (`_ws_archive_manifest` and `cmd_ws_audit.worktreeBytes` were closed in
   *  earlier rounds). This one is the RECEIPT, printed after the irreversible
   *  delete, so `0` reads as "this deletion reclaimed nothing" — and on the
   *  resume path, where the worktree was already removed by the interrupted
   *  run, it was 0 every time. Nothing in the PWA renders it today; the type
   *  is what stops a future reader folding it into a total. */
  reaped?: string;
  /** On a receipt this is the branch that was DELETED — git's worktree record,
   *  which under drift is not the registry's name. */
  branch?: string;
  /** The registry's own branch, beside `branch`: the name this reap left alone.
   *  `''` when the two agreed, ABSENT on every refusal receipt (those printfs
   *  carry only `refused`/`detail`/`paths`) and from an older ccd — three
   *  distinct facts, kept distinct. Declared for the same reason `bytes` is:
   *  `parseReap` launders the object through a cast, so the type is the only
   *  thing that stops a future reader inventing a meaning for it. */
  registryBranch?: string;
  pr?: number | null; proof?: string;
  tombstone?: string; attic?: number; bytes?: number | null; resumed?: string | null;
  refused?: string; detail?: string; paths?: string[];
  indeterminate?: boolean;
  sentence: string;
}

/** `$REG/.reaped/<id>.json` — the record that OUTLIVES the workspace.
 *
 *  DECLARED HERE THOUGH NOTHING IMPORTS IT YET, which is the point and is the
 *  cross-lane seam pass's residual #1 closed: `clips[].bytes: null` reaches
 *  `_ws_tombstone` (ccd:8669) and is round-tripped by `_ws_tombstone_reclip`
 *  through `python3 json` on every resume, both JSON-transparent and both
 *  exercised — but the tombstone had NO declared type at all, so the one
 *  document that survives the delete was the only place on this branch where
 *  "bytes may be null" existed purely as ccd's behaviour. `WsAudit.clips` says
 *  it and is enforced; this said it nowhere. The first consumer written
 *  against this file (`ccd ws-attic`'s reader, a recovery tool, a support
 *  script) inherits the null instead of discovering it.
 *
 *  Written by ccd only. The field list is `_ws_tombstone`'s printf, in its
 *  order; `reflog` is a raw text dump and `attic` holds full ref names
 *  (`refs/ccrc/attic/<id>/…`), read back from git rather than passed in so the
 *  list has one producer. */
export interface WsTombstone {
  id: string; project: string; workdir: string;
  /** THE BRANCH THIS CLEANUP DELETED — git's worktree record for the workspace,
   *  the same fact as `WsAudit.branch`, and NOT the registry field this used to
   *  read. The two differ whenever the operator switched branch inside the
   *  workspace, and this document is what the RESUME path reads its branch back
   *  out of before step (g) CAS-deletes that ref — so a consumer that treated
   *  it as the registry's name would be describing a branch this cleanup went
   *  out of its way to leave alone. */
  branch: string;
  /** The registry's own `branch` field, the witness beside `branch`: reported,
   *  never acted on, still there after the reap. `''` when the two records
   *  agreed. ABSENT from a tombstone written before this field existed — where
   *  `branch` held the registry's name, which under the rung that then refused
   *  every drift was equal to git's by construction, so the two readings agree
   *  for every document that can lack it. */
  registryBranch?: string;
  base: string; tip: string;
  uuid: string; wrapper: string; mergeCommit: string; proof: string;
  pr: number | null; prUrl: string;
  /** Same shape and same producer as `WsAudit.ignored` — the manifest of what
   *  the delete destroyed, which is this document's reason to exist. */
  ignored: { path: string; bytes: number; sensitive: boolean }[];
  /** `bytes: number | null`, identical to `WsAudit.clips`, and re-measured on
   *  every resume by `_ws_tombstone_reclip` because (h) `rm -rf`s whatever is
   *  on disk at THAT instant. Null is a clip ccd could not size, never an
   *  empty file and never "nothing was reclaimed here".
   *
   *  THE WHOLE FIELD IS `| null` for the sixteenth instance of the same class,
   *  and here it is a RECORD rather than a refusal — the one consumer of
   *  `_ws_clip_manifest` that gets one. `_ws_reap_tail` writes `null` when the
   *  clips directory could not be enumerated, because this document outlives
   *  the workspace and `[]` in it is the permanent statement "this cleanup
   *  destroyed no pasted images" about a directory ccd could not open. The
   *  other two consumers refuse instead (`clips-unreadable`); refusing HERE,
   *  on the resume path, would strand a workspace half-deleted rather than
   *  finish it with a truthful record. */
  clips: { name: string; bytes: number | null }[] | null;
  transcript: string; attic: string[]; reflog: string;
  /** The children consented to at reap time (D2's per-child ladder), one RAW
   *  line per entry — `path<TAB>branch<TAB>head<TAB>dirty`, exactly the text
   *  `_ws_reap_eval` built into `REAP_CHILDLINES` and the teardown loop tears
   *  down in that same innermost-first order. `[]` is a MEASUREMENT (a
   *  workspace with no registered children), never absent or `null`: this
   *  document is written only on the fresh reap path, after Phase A/D2 has
   *  already run, so there is no unmeasured case to represent here — same
   *  discipline as `ignored`/`attic` two fields up, one rung earlier than
   *  `clips`'s own nullability. `_ws_tomb_children` (ccd) is the one reader,
   *  on a resume: it splits each line back into its four fields to rebuild
   *  the teardown loop's own consented set from disk rather than trust
   *  `REAP_CHILDLINES`, which a killed process never leaves behind. */
  children: string[];
  reapedAt: number;
}

/* ---------------------------------------------------------------------------
 * Snapshot revival — reading a FleetSession[] that an OLDER BUILD persisted.
 *
 * A `/ws/fleet` frame is NOT guaranteed to come from this build — that used
 * to be this comment's premise, and it is false: Rider E's handshake exists
 * exactly because it is false. `autoUpdate`'s 15-minute SW check leaves a
 * window where an open tab holds pre-deploy JS against a post-deploy server
 * (`FleetMsg`'s `hello` frame below, `FLEET_PROTO`/`FLEET_PROTO_MIN`, and the
 * block screen's "This app build is too old for the fleet server." all exist
 * to manage exactly that skew). The conclusion below still holds, but for a
 * narrower reason than "can't happen": the stale-client window is
 * new-writer/old-reader ONE-WAY — a newer server only ever ADDS frame fields
 * or types, and an already-deployed PWA already drops an unknown fleet frame
 * type silently (`fleet.ts`) — so the failure mode this file exists to catch
 * below (`undefined !== null` reading a whole fleet as archived) cannot arise
 * from a live `/ws/fleet` frame. It is real for the two PERSISTED snapshots,
 * because those are read back by whatever build starts NEXT — older, same,
 * or newer than the one that wrote them, unlike a stale tab on a forward
 * deploy, which can only ever be older than the server it talks to. (A
 * rollback breaks even that: deploy.sh keeps per-timestamp backups
 * precisely so the server can go back to a build older than a tab already
 * holds — the "older, same, or newer" span above is the honest one, not a
 * hedge.) The two snapshots: `ccrc.fleet-snapshot.v1` in localStorage
 * (pwa/src/lib/offline.ts) and `~/.ccrc/state-cache.json`
 * (server/src/fleetstate.ts).
 *
 * Reading them with a blind `as FleetSession[]` is not a cosmetic sin. Every
 * consumer tests `archivedAt !== null`, and `undefined !== null` is TRUE, so a
 * snapshot written before `archivedAt` existed reads as an ENTIRELY ARCHIVED
 * FLEET, offering "clean up workspace" on live ones; an absent `pr` gets
 * dereferenced for `.title`. Offline, that state never self-heals — the frame
 * that would overwrite the snapshot never arrives. `tasks` has had the same
 * hole since it was added (SessionLine renders `undefined/undefined`).
 *
 * The rule is uniform and deliberately incapable of inventing anything:
 *   - a NULLABLE field, absent            → null  (an older build lacked it)
 *   - a token from a newer build, where the type has a designated "we do not
 *     know" member                        → that member ('unchecked', null)
 *     — ONE caller-chosen exception: `spawnState` in the PWA's offline
 *     snapshot keeps the word itself (`UnnamedSpawnWord`), because the live
 *     frame it copies is cast and renders the word as itself
 *   - a NON-NULLABLE field absent, or ANY field of the wrong type
 *                                         → the whole snapshot is rejected
 *
 * Rejection collapses to `null`, which both readers already treat as "no
 * snapshot" — precisely the empty cold start that bumping the storage key would
 * have forced. So the worst a future required field can do is fall back to the
 * cheap fix; it can never fabricate state. One bad session rejects the whole
 * FILE rather than being dropped from it: a fleet quietly missing a session
 * looks exactly like a fleet, while an empty one looks empty.
 *
 * `reviveFleetSession` returns a FleetSession LITERAL, so a field added to the
 * interface and forgotten here is a compile error rather than a fourth outage.
 * ------------------------------------------------------------------------- */

/** The record fields the bucket ladder reads. A `Pick`, so `sessionBucket`
 *  accepts an assembled `FleetSession`, a revived one, or a test literal
 *  without any of them needing to be the whole shape. */
export type BucketInput = Pick<
  FleetSession,
  'status' | 'statusUpdatedAt' | 'dialogPending' | 'hookState' | 'archivedAt' | 'pr' | 'background'
> & {
  /** D-5296: optional here so a literal that predates the field still
   *  buckets; absent reads as null through `sessionWithCoordinator`. */
  withCoordinator?: FleetSession['withCoordinator'];
};

/** `background-aware-working` (D-5231) — THE DELEGATED-TASK RULE, its one home.
 *  A task listed in a Stop's `background_tasks` is DELEGATED work (it can hold
 *  Claude Code's live file `busy` after the main turn ended) unless its cleaned
 *  kind is one of these six labels — Claude Code's own type labels, after the
 *  hook's cleaning (lower-cased, spaces to `-`, anything outside `a-z_-`
 *  dropped) — whose work never holds the live file `busy`: an idle main loop
 *  over only shells or monitors writes `shell` or `idle`, and the other four are
 *  outside the live file's delegation set. The hook's `jq` in
 *  `ccd/session-hook.sh` is the documented second spelling and the rule's only
 *  executor, held equal by `session-hook-background.test.ts`, which iterates
 *  over this list and reads the jq's lists back as sets (D-6117). No TS
 *  predicate over raw tasks exists: no TS reader holds them (D-6117). */
export const NON_DELEGATING_TASK_KINDS = ['shell', 'monitor', 'mcp-task', 'dream', 'auto-mode-scan', 'memory-import'] as const;
/** D-5231: the terminal words of Claude Code's task code. A task whose status
 *  is one of them is finished, whatever its kind; `running`, `pending` and any
 *  status no build has shown count as running. The builder already leaves
 *  finished tasks out, so this is a second wall: a finished task some later
 *  build lists must not keep a wedged `busy` on `working`. */
export const TERMINAL_TASK_STATUSES = ['completed', 'failed', 'killed'] as const;
/* D-6117: the readerless `isDelegatedTask` predicate that stood here is gone;
 * the server and the PWA read the hook's computed `bgDelegated` and
 * `bgDelegatedKinds`. This note keeps the lines below where the line-anchored
 * citations into this file expect them. */
/** D-5231: the ONE reader of `FleetSession.background` for display. The live
 *  `fleet` frame is cast, not revived, so a server predating the field omits
 *  the key at runtime: `undefined` reads as null here, never as a TypeError.
 *  A count of zero is no background work. */
export function backgroundWork(s: Partial<Pick<FleetSession, 'background'>>): { count: number; kinds: string[] } | null {
  const b = s.background;
  return b != null && b.count > 0 ? b : null;
}
/** D-5231: the words `working · N in background` add, and the title naming
 *  the kinds, for the card and the header alike. */
export function backgroundWords(b: { count: number; kinds: string[] }): { text: string; title: string } {
  return {
    text: `${b.count} in background`,
    title: b.kinds.length > 0 ? `in background: ${b.kinds.join(', ')}` : 'in background',
  };
}

/**
 * One session → one bucket, plus when it entered.
 *
 * Lives in `shared/` rather than server-side because there are TWO producers of
 * the `bucket` field and they must not be able to disagree: `fleet.ts` computes
 * it for the live wire, and `reviveFleetSession` below computes it for a cached
 * snapshot written before the field existed. `shared/` cannot import from
 * `server/`, so the only alternatives were a second copy of this ladder and a
 * test to shame it, or this — one definition both sides reach. It is not an
 * invitation for the PWA to bucket sessions itself: the live fleet's `bucket`
 * arrives on the wire already computed, and the client reads it.
 *
 * Pure, and deliberately memory-free: every branch below reads a timestamp that
 * is ALREADY on the record and already means "when this began", so the function
 * survives a server restart with identical answers. A `Map<id, since>` held by
 * the watcher would reset on every deploy — and ccrc deploys several times a
 * day — training the operator to ignore the unseen badge within a week.
 *
 * Order is load-bearing. The archived rows come first because `ws-archive`
 * stops the session: every cleanup candidate is ALSO `status: 'dead'`, so a
 * dead-first ladder would leave the cleanup bucket permanently empty.
 *
 * …and that sentence is also the archived rungs' PRECONDITION, not merely
 * their justification (D-74). They are entered on `archivedAt !== null` AND
 * `status === 'dead'`, because a live pane is proof the marker has outlived
 * what it describes: `cmd_ws_archive` kills the session before it stamps,
 * but `ccd start`/`ccd ensure` once cleared `.stopped` and `.swapblocked` on
 * a deliberate revival and left `$REG/<id>.archived` standing; `cmd_ws_restore`
 * clears it through `_ws_unarchive`, and since #143 so does `_spawn_start`.
 * So a workspace archived on merge and later revived carried a marker that
 * outranked every live rung below, for ever. MEASURED 2026-08-17, BEFORE #143:
 * 5 of the 7 archive markers sat on sessions with a live tmux pane, 4 mid-turn.
 * SINCE #143 (f06abdce3, 2026-09-17) `_spawn_start` calls `_ws_unarchive` on
 * every pane ccd creates, so a live pane still carrying the marker is now a
 * pre-#143 pane that never respawned, or one made outside ccd: rarer, but
 * the same proof the marker outlived its pane, so this conjunct stays.
 *
 * The conjunct costs the cleanup bucket nothing: an ordinary archive is dead,
 * which is what every archived case in `bucket.test.ts` already fixtures. And
 * it hides nothing on the disk side — `archivedAt` is untouched on the wire,
 * so the fleet footer's `/archive` route (which reads that field, not this
 * bucket), `ws-attic` and the reap flow all still find the workspace. The
 * bucket answers "what is this session doing"; `archivedAt` answers "what is
 * staged on disk". A revived workspace is honestly both, and only the second
 * question has an archive in its answer.
 *
 * `hookUpdatedAt` is read ONLY by `bucketSince`; no branch's BUCKET depends on
 * it. That is what lets `reviveFleetSession` call this with `null` and keep the
 * bucket while discarding the timestamp.
 *
 * `hookEvent` (optional, default `null`) is read ONLY by the `done` branch
 * below, and only to tell one specific `done` apart from every other: F1
 * (build4 dogfood) made `session-hook.sh`'s `SessionStart` write `state:
 * 'done'` so the mail delivery gate's `hs.state === 'done'` conjunct is
 * satisfied for a session that has never taken a turn (a just-started
 * session IS at an idle boundary — the gate's reasoning is sound). But
 * `done` is ALSO this ladder's own bucket for "finished a turn", surfaced
 * verbatim on the wire (`fleet.ts`) and BADGED (`pwa/src/lib/seen.ts`'s
 * `BADGED` set) — and a `SessionStart` `done` proves no such thing: it is
 * "never started", not "just finished", the exact false positive this
 * ladder's own `done` docstring below warns a hookless idle→done claim would
 * be. Without this parameter a virgin worker would flash the `done` bucket
 * and get badged for ordinary spawn, training the operator to ignore the
 * badge — precisely what `seen.ts`'s own docstring says a badge must never
 * do. `reviveFleetSession` never has an `event` to pass (`FleetSession`
 * carries no such field on the wire — only `fleet.ts`'s LIVE assembly reads
 * `HookState.event` directly), so it always takes the default and keeps the
 * pre-F1 behaviour on a cached snapshot; that path is not where F1's virgin
 * session ever appears; it also self-heals independently of this parameter
 * (`HOOKSTATE_FRESH_MS`'s 30-minute freshness gate nulls a stale `hookState`,
 * so an unacknowledged bucket does not persist).
 */
export function sessionBucket(
  s: BucketInput,
  hookUpdatedAt: number | null,
  hookEvent: string | null = null,
): { bucket: SessionBucket; bucketSince: number | null } {
  // `archivedAt` is epoch SECONDS (ccd writes `$REG/<id>.archived` as an epoch);
  // every other timestamp on this record is epoch ms.
  //
  // `&& s.status === 'dead'` is D-74's conjunct — see this function's own
  // docstring for the measurement. `status === 'dead'` IS "no tmux pane" as
  // this ladder's callers compute it (`fleet.ts`'s `assembleFleet` starts every
  // row at `'dead'` and only leaves it when `tmux.hasSession` says otherwise),
  // so no new field, no wire change and no second liveness derivation.
  if (s.archivedAt !== null && s.status === 'dead') {
    const archivedMs = s.archivedAt * 1000;
    if (s.pr?.phase === 'merged') {
      // `cleanup` needs BOTH conjuncts, so it is entered at the LATER of the
      // two events — not at whichever one this branch happens to read first.
      // Plain `archivedAt` reads correct in the ordinary order: nothing
      // archives a workspace on merge, so the stamp comes from a human who
      // has already seen the PR land, and archiving IS the later event there.
      // ARCHIVING FIRST INVERTS IT, and nothing stops a human doing that.
      // Archive a workspace whose PR is still open at T0, open it at T1
      // (which acks it at T1), let the PR merge at T2: the session enters
      // `cleanup` at T2 while `archivedAt` still says T0, so `isUnseen`
      // compares T0 > T1 and the leapfrog bucket's badge never fires in the
      // exact flow it exists for. `pr.mergedAt` is already
      // on the wire (prstate.ts parses gh's own `mergedAt`), so the honest
      // stamp costs nothing. Null when the registry fallback supplied the
      // phase without a timestamp (`persistedPr`), which degrades to exactly
      // the old answer rather than to zero.
      return { bucket: 'cleanup', bucketSince: Math.max(archivedMs, s.pr.mergedAt ?? 0) };
    }
    return { bucket: 'archived', bucketSince: archivedMs };
  }
  if (s.status === 'dead') return { bucket: 'dead', bucketSince: s.statusUpdatedAt };
  if (s.dialogPending || s.hookState === 'waiting') {
    // `with-coordinator-state` (D-5296): while the session's parent holds the
    // question, the attention rung stands down and the row reads `working`,
    // dated from the hold, so it leaves Needs-you. `fleet.ts` clears the field
    // at `notifyAt` and on every hand-over, and the row returns here.
    const wc = sessionWithCoordinator(s);
    if (wc !== null) return { bucket: 'working', bucketSince: wc.since };
    // The hook's timestamp is the honest episode start ONLY when the hook is
    // why we are here; a pane-scraped dialog has no hook write behind it.
    const since = s.hookState === 'waiting' ? hookUpdatedAt ?? s.statusUpdatedAt : s.statusUpdatedAt;
    return { bucket: 'attention', bucketSince: since };
  }
  // D-75. "Is a turn in flight" has TWO independent observers — Claude Code's
  // own `sessions/<pid>.json` (which becomes `status`) and `session-hook.sh`
  // (which becomes `hookState`) — and until now only the first could reach
  // this rung. Both of them fail, in opposite directions, and neither failure
  // is rare (see the D-75 block in `bucket.test.ts` for the measurements).
  // So: whichever observation carries the LATER timestamp is the one this
  // ladder believes. One comparison, computed once, read by both rungs below.
  //
  // A null `hookUpdatedAt` means there is no rival observation to compare
  // against — `reviveFleetSession` passes null for every cached snapshot —
  // and it reads as "the hook is not newer", which leaves that whole path on
  // exactly the pre-D-75 answers. A null `statusUpdatedAt` is the opposite:
  // the live file is absent or unreadable, so a hook write of ANY age is the
  // only observation there is, and it wins outright rather than losing to a
  // `status` that was never measured (`fleet.ts` leaves it at the `'idle'`
  // fallback).
  const hookNewer = hookUpdatedAt !== null &&
    (s.statusUpdatedAt === null || hookUpdatedAt > s.statusUpdatedAt);
  // `SessionStart` is excluded for the same reason the `done` rung below
  // excludes it: F1's synthetic write proves "never started", not "just
  // finished", so it is not evidence that a turn ENDED and must not unseat a
  // live `busy` — a resuming session is legitimately working while that write
  // is the newest hook fact on disk.
  //
  // `background-aware-working` (D-5231): nor is a Stop that left DELEGATED
  // work running (`background`, set only on a `Stop`'s `done` on a build whose
  // live file covers delegation). From 2.1.277 Claude Code keeps the live file
  // `busy` through delegated work, so after such a Stop a live `busy` is that
  // work, not a wedge: the session stays `working` until the live file writes
  // `idle`. D-75's wedge recovery is kept for a Stop with no delegated work.
  const delegated = s.background !== null && s.background.count > 0;
  const finishedAfterStatus =
    hookNewer && s.hookState === 'done' && !hookEventIs(hookEvent, 'SessionStart') && !delegated;
  // NOT the hook's timestamp: the hook rewrites `updatedAt` on every
  // PostToolUse, so a busy session would report a continuously-refreshed
  // "since" — permanently new, and permanently badged. That holds for the
  // hook-raised arm too: `statusUpdatedAt` is the only stamp here that means
  // "when this episode began" rather than "when we last heard anything".
  if (s.status === 'busy' && !finishedAfterStatus) {
    return { bucket: 'working', bucketSince: s.statusUpdatedAt };
  }
  if (s.hookState === 'working' && hookNewer) {
    return { bucket: 'working', bucketSince: s.statusUpdatedAt };
  }
  // `done` requires hook EVIDENCE: a hookless busy→idle transition never proves
  // a turn finished rather than never starting. It also decays for free —
  // hookstate.ts's 30-minute freshness gate nulls `hookState`, so an
  // unacknowledged `done` falls back to `idle` instead of accumulating.
  if (s.hookState === 'done') {
    // `SessionStart` is F1's write, not a finished turn — see this
    // function's own docstring for `hookEvent`. Degrade to `idle`: exactly
    // the bucket a virgin session would report if `SessionStart` had never
    // touched `state` at all, which is the honest fact on the ground.
    if (hookEventIs(hookEvent, 'SessionStart')) return { bucket: 'idle', bucketSince: s.statusUpdatedAt };
    // D-5231: after a Stop that left delegated work running, `done` is reached
    // only once the live file writes `idle` (the rung above held `working`
    // until then), so it is dated from THAT write when it is the later one —
    // the badge fires when the work ends, not at the Stop already seen.
    const since = delegated
      ? Math.max(hookUpdatedAt ?? 0, s.statusUpdatedAt ?? 0) || null
      : hookUpdatedAt ?? s.statusUpdatedAt;
    return { bucket: 'done', bucketSince: since };
  }
  return { bucket: 'idle', bucketSince: s.statusUpdatedAt };
}

/** The fields `turnStall` reads. A `Pick`, same reasoning as `BucketInput`
 *  above: it accepts an assembled `FleetSession`, a revived one, or a bare
 *  test literal without needing the rest of the shape. */
export type TurnStallInput = Pick<FleetSession, 'status' | 'statusUpdatedAt'>;

/**
 * D-2016 — the wedge's other half, WITH NO NEW WIRE FIELD. The live file is
 * rewritten only when its word changes, so `now - statusUpdatedAt` on a `busy`
 * row is how long that word has stood: a turn's age, OR how long an idle main
 * loop has waited on background agents (or held a collapsed `shell`/`waiting`).
 *
 * Deliberately NOT a new `sessionBucket` rung, and not even a call this
 * function makes itself: "attention" means a human answer unblocks the
 * session, which is false for a turn that has simply run long, and a new
 * rung would move rows out of `working`, disturbing `pwa/src/lib/seen.ts`'s
 * unseen ledger and the pinned bucket ladder for a fact that is a QUALIFIER,
 * not a different state (M10 — see `SessionLifecycle`'s own docstring above
 * for the pattern this follows). Callers combine this with `ctxPct` instead:
 * the wedge signature is high context pressure AND busy AND no boundary for
 * a long time reading louder than either fact alone, and `turnStall` is only
 * the third leg.
 *
 * THE THRESHOLD, MEASURED, NOT GUESSED FROM THE ONE INCIDENT (its own
 * deviation text is explicit about this): `turn_duration` system events
 * streamed from every `*.jsonl` transcript under the fleet's five wrapper
 * HOMEs (`~/.claude`, `~/.claude-home`, `~/.claude-acme`,
 * `~/.claude-lab0`, `~/.claude-gpt`) on 2026-09-08, 28,519 samples:
 *
 *   p50 ~101s · p90 ~23.2m · p95 ~50.4m · p96 ~62.5m · p97 ~85.5m ·
 *   p97.5 ~102.2m · p99 ~271.1m · max ~104.8h
 *
 * Long turns really are ordinary here — over 5% of every turn this fleet has
 * ever run exceeds 50 minutes, 4.2% exceeds an hour — which is exactly the
 * noise the deviation warns a low threshold would flag. `TURN_STALL_MS`
 * (90 minutes) sits at ~p97.1 (2.9% of all turns, 832/28,519, run this long
 * or longer): comfortably past ordinary long subagent fan-outs, and only
 * modestly above the wedge incident's own measured 80.7-minute span (itself
 * ~p96.8 — independently in the top 3% of turns this fleet has ever run, the
 * sanity check that the incident WAS anomalous even against a fleet where
 * long turns are the norm).
 */
export const TURN_STALL_MS = 90 * 60_000;

export function turnStall(s: TurnStallInput, now: number): boolean {
  if (s.status !== 'busy') return false;
  if (s.statusUpdatedAt === null) return false;
  return now - s.statusUpdatedAt >= TURN_STALL_MS;
}

/* ---------------------------------------------------------------------------
 * Session lifecycle — WHY a row is not alive.
 *
 * Spec §4.3. `ccd ls` used to print `ALIVE=no` for a session that was
 * deliberately stopped, one that died, and one that never started: three
 * different facts, one word. This is the vocabulary for the difference, and the
 * single pure ladder both producers run — `fleet.ts`'s live assembly here, and
 * ccd's bash twin `_session_state` on the fleet host, pinned against this one
 * by `server/test/ccd-session-lifecycle.test.ts` from a fixture neither side
 * writes by hand.
 *
 * A NEW FIELD, NOT A NEW `SessionStatus` OR `SessionBucket` MEMBER (M10). The
 * live fleet frame is cast, not revived (`asFleetMsg`), so an unknown bucket
 * reaches `RANK[bucket]` as a NaN comparator, `WORD[bucket]` as `undefined`,
 * and `DOT[status]`, where `dot.className = DOT[status].cls` THROWS in an
 * already-deployed PWA. A dead row's KIND of dead is a qualifier on the row,
 * never a new sorting class.
 *
 * PURE, and deliberately clock-free: `nowMs` is an input, so the whole table is
 * testable with no timers and the bash twin can be driven against the identical
 * fixed clock. State — the heartbeat's freshness window aside — lives at the
 * caller.
 * ------------------------------------------------------------------------- */

export type SessionLifecycle =
  | 'running' | 'unsupervised' | 'unclaimed' | 'stopped' | 'restarting'
  | 'orphan' | 'never-started' | 'unmeasurable';

/** Derived from the type, not restated beside it — `Record<SessionLifecycle,
 *  true>` makes a member added to the union fail LOUDLY here (TS2739) instead
 *  of silently producing a list one short, and fails the other way too (TS2353)
 *  on a key the union does not have. Same technique, same reasoning, as
 *  `PR_REASONS` above. */
const SESSION_LIFECYCLE_MAP: Record<SessionLifecycle, true> = {
  running: true, unsupervised: true, unclaimed: true, stopped: true, restarting: true,
  orphan: true, 'never-started': true, unmeasurable: true,
};
export const SESSION_LIFECYCLES: readonly SessionLifecycle[] =
  Object.keys(SESSION_LIFECYCLE_MAP) as SessionLifecycle[];

/** The only way to narrow an untrusted string to a `SessionLifecycle` — the
 *  snapshot-revival path reads one out of a cache an OLDER OR NEWER build
 *  wrote. `unknown` parameter so nothing can be smuggled in by claiming it is
 *  already a lifecycle, and the CONSTANT is cast rather than the input, exactly
 *  as `isPrPhase`'s own docstring insists. */
export function isSessionLifecycle(v: unknown): v is SessionLifecycle {
  return typeof v === 'string' && (SESSION_LIFECYCLES as readonly string[]).includes(v);
}

/** ccd's `_spawn` verdict as a word — a projection of the rc table ALREADY
 *  written to `$REG/<id>.spawn` (`<epoch-seconds> <rc>`) and already parsed into
 *  `SessionRecord.spawn: { at, rc } | null`. Derived ONCE, here, in L0.
 *
 *  There is no `spawnstate` registry field and there must never be one: the
 *  timestamp in `spawn` is load-bearing (`_supervised_start` compares
 *  `at >= since` to tell THIS attempt's failure from the previous one's), and a
 *  word-only field would destroy it.
 *
 *  `unrecognised` is the designated-ignorance member: an rc this build never
 *  heard of — rc 1, a ccd `die`, included — revives as that, never a throw and
 *  never `ready`. Orthogonal to `SessionLifecycle`: this says how the LAST
 *  SPAWN ATTEMPT ended, not what the row IS. A row can be `running` today after
 *  a failed spawn yesterday, and collapsing one into the other would be an
 *  adapter narrowing a distinction it received.
 *
 *  `narrow` is rc 6: the pane was LIVE but under ccd's READER_MIN_COLS, so
 *  `_accept_first_run_prompts` stood every startup gate down before reading
 *  the pane at all. It used to reach this table as `unrecognised`, which said
 *  "ccd told us something we cannot name" about an rc ccd names in its own
 *  message. The word is ccd's ("pane is under 120 columns"), and it folds what
 *  `_pane_measurable` folds: a width it could not read also answers rc 6. */
export type SpawnVerdict =
  | 'ready' | 'login' | 'vanished' | 'expired' | 'blocked' | 'narrow' | 'unrecognised';

/** Same derived-enumeration discipline as `SESSION_LIFECYCLE_MAP` above:
 *  `Record<SpawnVerdict, true>` fails LOUDLY (TS2739) on a member added to the
 *  union with no key here, and the other way (TS2353) on a key the union does
 *  not have. */
const SPAWN_VERDICT_MAP: Record<SpawnVerdict, true> = {
  ready: true, login: true, vanished: true, expired: true,
  blocked: true, narrow: true, unrecognised: true,
};
export const SPAWN_VERDICTS: readonly SpawnVerdict[] =
  Object.keys(SPAWN_VERDICT_MAP) as SpawnVerdict[];

/** The only way to narrow an untrusted string to a `SpawnVerdict`. `unknown`
 *  parameter, and the CONSTANT is cast rather than the input — `isPrPhase`'s
 *  own rule, for its own reason. */
export function isSpawnVerdict(v: unknown): v is SpawnVerdict {
  return typeof v === 'string' && (SPAWN_VERDICTS as readonly string[]).includes(v);
}

/**
 * What a MEASUREMENT of one skill's presence in one config dir found
 * (program-leverage wave 2, F2).
 *
 *  - `present`      — the skill's `SKILL.md` was read.
 *  - `absent`       — a PROVEN ENOENT. The installer has not run on this home,
 *                     which is ordinary rather than alarming:
 *                     `install-worker-skill.sh` skips a rostered account whose
 *                     config dir does not exist on that box.
 *  - `unmeasurable` — no answer was obtained. Either there was no path to read
 *                     (the wrapper is not in this box's roster, or the session
 *                     has no registry row), or the read itself failed — EACCES,
 *                     EISDIR, an agent whitelist refusal, a remote timeout, a
 *                     dropped socket.
 *
 * `absent` and `unmeasurable` are DIFFERENT ANSWERS and this declaration is
 * where they stay different: `absent` is evidence about the fleet,
 * `unmeasurable` is an admission about the measurement. Folding them would
 * claim an installation fact nobody measured — the overloaded-null defect this
 * codebase bans by name, and the one a reader acts on wrongly in both
 * directions (going to install a skill that is already there, or trusting a
 * home nothing ever looked at).
 *
 * DELIBERATELY NOT spelled with the read-failure pair that `ReadFailure`
 * declares in `shared/agent-protocol.ts` (moved there from `server/src/
 * io.ts` by D-1438; re-exported from `io.ts` unchanged). That vocabulary
 * describes ONE read's failure; this one describes a conclusion drawn from a
 * read that may never have happened, and `unmeasurable` is the wider word on
 * purpose. `single-definition.test.ts` pins that pair to `shared/agent-
 * protocol.ts` alone — and pins it as TEXT, so even naming it in a docstring
 * here reds the build (measured, while this comment was being written). Say
 * `ReadFailure`, not its members.
 */
export type SkillState = 'present' | 'absent' | 'unmeasurable';

/** Presentational only, and keyed BY the type so the compiler keeps it total —
 *  a member added to the union with no key here is a compile error, which is
 *  what makes the derived list below trustworthy. */
export const SKILL_STATE_MAP: Record<SkillState, string> = {
  present: 'installed',
  absent: 'not installed',
  unmeasurable: 'could not be measured',
};

export const SKILL_STATES: readonly SkillState[] =
  Object.keys(SKILL_STATE_MAP) as SkillState[];

export function isSkillState(v: unknown): v is SkillState {
  return typeof v === 'string' && (SKILL_STATES as readonly string[]).includes(v);
}

/**
 * program-leverage wave 3 (F3) — the program-ready preconditions, as four
 * small closed vocabularies plus the pure folds that turn them into one word.
 *
 * Each is three-valued for the SAME reason `SkillState` is: absence of
 * evidence is not evidence of absence, and a badge that cannot tell the two
 * apart sends an operator to go fix something that may be fine. The third
 * member is never a synonym for the second.
 *
 * `SkillState` above is REUSED for both skills rather than copied — this block
 * adds no fifth word for a question wave 2 already gave a vocabulary.
 */
export type FloorState = 'seeded' | 'not-seeded' | 'unmeasurable';

/** Presentational only, and keyed BY the type so the compiler keeps it total —
 *  a member added to the union with no key here is a compile error, which is
 *  what makes the derived list below trustworthy. */
export const FLOOR_STATE_MAP: Record<FloorState, string> = {
  seeded: 'deviation floor seeded',
  'not-seeded': 'no deviation floor yet',
  unmeasurable: 'could not be measured',
};

export const FLOOR_STATES: readonly FloorState[] =
  Object.keys(FLOOR_STATE_MAP) as FloorState[];

export function isFloorState(v: unknown): v is FloorState {
  return typeof v === 'string' && (FLOOR_STATES as readonly string[]).includes(v);
}

/** `absent` is a PROVEN ENOENT on the token path; `unmeasurable` is any other
 *  read failure. The BOOT read (`coord/token.ts`) cannot produce the third
 *  member at all — it throws and the server never starts — which is why the
 *  readiness sweep re-measures the path rather than reporting the token the
 *  composition root already holds (D-1025). */
export type TokenState = 'configured' | 'absent' | 'unmeasurable';

export const TOKEN_STATE_MAP: Record<TokenState, string> = {
  configured: 'box token configured',
  absent: 'no box token on this box',
  unmeasurable: 'could not be measured',
};

export const TOKEN_STATES: readonly TokenState[] =
  Object.keys(TOKEN_STATE_MAP) as TokenState[];

export function isTokenState(v: unknown): v is TokenState {
  return typeof v === 'string' && (TOKEN_STATES as readonly string[]).includes(v);
}

/** Three conditions, three words, and NO `unmeasurable` member on purpose:
 *  every one of these is proven. `available` = a trivial read answered;
 *  `degraded` = the store is there and a read THREW (a full disk, another
 *  connection holding the write lock — the two causes the server's own swallow
 *  site names); `not-configured` = there is no store at all. The shipped
 *  process cannot reach the third (D-1024) — the boot refuses rather than
 *  opening empty — and it is carried anyway, because a build that omitted the
 *  arm could never report the day that changes. */
export type CoordDbState = 'available' | 'degraded' | 'not-configured';

export const COORD_DB_STATE_MAP: Record<CoordDbState, string> = {
  available: 'coordination database available',
  degraded: 'coordination database not answering',
  'not-configured': 'no coordination database',
};

export const COORD_DB_STATES: readonly CoordDbState[] =
  Object.keys(COORD_DB_STATE_MAP) as CoordDbState[];

export function isCoordDbState(v: unknown): v is CoordDbState {
  return typeof v === 'string' && (COORD_DB_STATES as readonly string[]).includes(v);
}

/** The aggregate. NOT a boolean, deliberately: `ready:false` would fold "we
 *  proved a precondition missing" into "we could not tell", which is the exact
 *  overloaded value this feature exists to refuse. `blocked` outranks
 *  `unknown` — a proven failure is worth reporting even while something else
 *  is unmeasurable (D-1026). */
export type ReadyVerdict = 'ready' | 'blocked' | 'unknown';

export const READY_VERDICT_MAP: Record<ReadyVerdict, string> = {
  ready: 'program-ready',
  blocked: 'not ready',
  unknown: 'readiness unknown',
};

export const READY_VERDICTS: readonly ReadyVerdict[] =
  Object.keys(READY_VERDICT_MAP) as ReadyVerdict[];

export function isReadyVerdict(v: unknown): v is ReadyVerdict {
  return typeof v === 'string' && (READY_VERDICTS as readonly string[]).includes(v);
}

/** The life of one ask — a child's live `AskUserQuestion` that its parent may
 *  pre-empt before the operator is notified.
 *
 *  `held`      the push is deferred; the parent may answer.
 *  `answering` a principal has taken the row and is pressing a key (D-2171).
 *  `answered`  a digit landed. `answeredBy` says which principal.
 *  `released`  the window lapsed. The push has fired, but the row is still
 *              answerable by either principal until one of them acts (late
 *              answer wins, D-5289): `takeAskForAnswer` and `heldAskFor` take
 *              `held` or `released`, under the same `askAt` instance guard.
 *  `declined`  the parent released the question itself (`POST
 *              /api/questions/ask-<n>/release`): it handed the question over, the push
 *              fired at once, and the parent's later answer is refused
 *              `declined` (D-5289). Terminal. An older build reads this token
 *              as `unknown` through `isAskState`.
 *  `stale`     the dialog went away unanswered — interrupted, cleared, swapped.
 *  `unknown`   a token this build does not know, read off disk after a deploy
 *              rollback. Never accepted at ingress; a writer claiming it is
 *              refused `bad-state`. */
export type AskState = 'held' | 'answering' | 'answered' | 'released' | 'declined' | 'stale' | 'unknown';

export const ASK_STATE_MAP: Record<AskState, true> = {
  held: true, answering: true, answered: true, released: true, declined: true, stale: true, unknown: true,
};

export const ASK_STATES: readonly AskState[] = Object.keys(ASK_STATE_MAP) as AskState[];

export function isAskState(v: unknown): v is AskState {
  return typeof v === 'string' && (ASK_STATES as readonly string[]).includes(v);
}

/**
 * The principal an ask row names when THE OPERATOR answered it themselves —
 * the operator's ask, the lock-screen path (`POST /api/questions/session-<id>/
 * answer`; `server.ts`'s `POST /api/sessions/:id/ask` until W7 C7p), which
 * takes the held row and settles it around its own press (Task 12, D-2171).
 * Every other value `answeredBy` can carry is a registry session id: the
 * parent's own route settles with `fromId`, guarded to equal the row's
 * `parentId`.
 *
 * L0 and spelled ONCE, because it is a value both sides act on: the server
 * writes it, and the PWA renders a different sentence for it ("answered by
 * you" — the operator IS the person reading the fleet card, so a role word
 * there would be stranger than the second person). Deliberately NOT derived
 * from `coord/rundefs.ts`'s `SYSTEM_MAIL_SENDER_MAP`, which owns the same
 * word for the MAIL lane: that map is server-side (the PWA cannot import
 * it) and its members answer "who sent this message", a different question
 * from "who pressed the key".
 */
export const ASK_OPERATOR_PRINCIPAL = 'operator';

/** `answerAsk`'s ten typed refusals, plus the seven route-level refusals the
 *  ask pre-emption routes (server/src/coord) emit as their own literals —
 *  `unknown-ask`, `not-held`, `ask-moved`, `not-parent`, `child-unmeasurable`,
 *  and D-5289's two: `declined` (the parent released this question itself and
 *  may not answer it later) and `already-answered` (a principal already
 *  answered it; late answer wins only until one of them acts).
 *  Both groups are the same refusal family (reasons an ask answer was
 *  refused), so they share this one union rather than splitting into two
 *  (D-2174, the `ReadFailure` precedent of D-1438). Map idiom: a code that
 *  leaves `AskResult` and is not removed here is a compile error.
 *
 *  `child-unmeasurable` is the whole-branch review's addition (M2), and it is
 *  a DIFFERENT CONDITION from `ask-moved`, not a nicer word for it:
 *  `freshAskAt` answers `UNMEASURED_ASK_AT` for three reads that failed (no
 *  session record, no measured identity, no readable hookstate), and folding
 *  those onto "the child repainted its question" narrowed a distinction the
 *  route had received — the highest-yield rule in this tree. It mattered
 *  because it reached a shipped contract: `wave-lifecycle.md` tells a
 *  coordinator that `ask-moved` means re-read the ask and answer the current
 *  one, and a coordinator told that when the truth is "this box could not
 *  read the child" re-reads, finds the row still `held`, and loops. */
export const ASK_REFUSE_CODE_MAP: Record<AskRefuseCode, true> = {
  'not-alive': true, 'not-waiting': true, 'stale-ask': true, 'ask-mismatch': true,
  'multi-question': true, range: true, multiselect: true, 'duplicate-index': true,
  'no-menu': true, 'menu-mismatch': true,
  'unknown-ask': true, 'not-held': true, 'ask-moved': true, 'not-parent': true,
  'child-unmeasurable': true, declined: true, 'already-answered': true,
};

export const ASK_REFUSE_CODES: readonly AskRefuseCode[] =
  Object.keys(ASK_REFUSE_CODE_MAP) as AskRefuseCode[];

export type AskRefuseCode =
  | 'not-alive' | 'not-waiting' | 'stale-ask' | 'ask-mismatch' | 'multi-question'
  | 'range' | 'multiselect' | 'duplicate-index' | 'no-menu' | 'menu-mismatch'
  | 'unknown-ask' | 'not-held' | 'ask-moved' | 'not-parent' | 'child-unmeasurable'
  | 'declined' | 'already-answered';

export function isAskRefuseCode(v: unknown): v is AskRefuseCode {
  return typeof v === 'string' && (ASK_REFUSE_CODES as readonly string[]).includes(v);
}

/** The five measured preconditions, without the derived verdict or the stamp. */
export interface ReadinessFacts {
  readonly worker: SkillState;
  readonly coordinator: SkillState;
  readonly floor: FloorState;
  readonly boxToken: TokenState;
  readonly coordDb: CoordDbState;
}

/** One project's answer, as the wire carries it. */
export interface ProjectReadiness extends ReadinessFacts {
  readonly verdict: ReadyVerdict;
  /** When the fleet-wide half was swept. */
  readonly at: number;
}

/**
 * One row of `GET /api/projects`.
 *
 * `readiness` is THREE-VALUED and each value is a different fact:
 *   - the key ABSENT: this server does not measure readiness (an older build);
 *   - `null`: it measures, and has not swept yet;
 *   - an object: measured.
 * A reader that folds the first two together has thrown away the difference
 * between "upgrade the server" and "wait two seconds".
 *
 * `pool`, `placement` and `repo` follow the same absence rule with one fewer
 * rung: the key ABSENT means an older server that does not read project pools
 * (`pool`/`placement`) or does not retain the swept repo (`repo`), and a
 * reader must render NOTHING for it — never `{state:'untagged'}` or
 * `{state:'unmeasured'}`, either of which would flag every project on the box
 * as un-tagged/unlabeled the day before the feature ships (account pools,
 * spec §5.4.5, §5.9; the repo cell, board placement wave 1).
 *
 * There is no `null` rung for any of the three, but NOT for one reason
 * (D-2923). `pool` and `placement` are measured on every request. `repo` is
 * RETAINED: it is whatever `FleetWatcher.projectRepos` last held, written by a
 * 120 s `sweepPr` and longer under backoff, so a present `repo` can be minutes
 * old and a reader must not treat it as a reading taken just now. What makes
 * the `null` rung unnecessary in both cases is the same: the states already
 * contain "we could not read it" — `unreadable`/`malformed` for `pool`,
 * `unmeasured` for `repo`, which is also the value a project that has never
 * been swept carries.
 */
export interface ProjectRow {
  name: string;
  workdir: string;
  readiness?: ProjectReadiness | null;
  pool?: ProjectPoolWire;
  placement?: ProjectPlacement;
  repo?: ProjectRepoWire;
  /** The project's Linear team key, visibility override and measured reading (D-8147); absent: an older server; it follows the absence rule above. */
  linking?: ProjectLinkingWire;
}

/**
 * What a project's REPOSITORY was measured to be — `_gh_repo_slug` of the
 * project's main checkout, carried on the project row.
 *
 * **A RENDERER MUST NEVER SPELL `absent` AS "THIS PROJECT HAS NO
 * REPOSITORY".** It means no usable origin was found AT THE PATH THE SWEEP
 * LOOKED AT, and nothing more. That is the one sentence a wave-2 renderer
 * needs from this type, so it leads (D-2923 — it was buried mid-paragraph
 * below, which is where a renderer stops reading).
 *
 * THREE states, and no reader may fold one into another. `absent` is a
 * MEASUREMENT — no usable origin at the path checked, which four projects on
 * this fleet genuinely have — while `unmeasured` says no measurement happened.
 * Folding them would paint a claim about the repository over a timeout.
 *
 * The label renders only on `named`. `absent` is deliberately NOT split into
 * "no origin" and "unrecognized remote": a renderer treats them identically and
 * `PrKeycap.tsx`'s no-remote sentence already owns that distinction.
 *
 * Why the leading sentence is bounded that way (coordinator ruling, fix round
 * 1, Important 2). The path the sweep looks at is `$PROJECTS_ROOT/$project`,
 * the argument `_gh_repo_slug` is given. `_gh_repo_slug` (`ccd/ccd`) returns its one
 * failure for `no-remote` on at least two upstream conditions this type does
 * not, and must not, distinguish: (1) the path is a git checkout with no
 * `origin` remote configured, and (2) `git -C "$1"` cannot use the path AT
 * ALL — missing, not a repository, or unreadable — which is a different fact
 * than "no repository" and reads identically here on purpose, the same way
 * "no origin" and "unrecognized remote" already do. A THIRD condition can
 * reach `absent` from this server's own side rather than `ccd`'s: `listProjects`
 * (`server/src/lifecycle.ts`) also admits projects discovered only through the
 * registry, whose `workdir` need not live under `PROJECTS_ROOT` — so the
 * sweep's fixed `$PROJECTS_ROOT/$project` guess can miss a project's REAL
 * workdir entirely and measure `absent` for a project that has a perfectly
 * good repository elsewhere. Fixing that is a `ccd`/registry-path question,
 * not a wire question, and is out of this wave's scope (agent-first would
 * change the deploy order); the sentence at the top of this docstring is what
 * stands in for the fix until then.
 */
export type ProjectRepoWire =
  | { state: 'named'; slug: string }
  | { state: 'absent' }
  | { state: 'unmeasured' };

/** What GitHub says a repository is (the linking standard, D-8147). */
export type RepoVisibility = 'public' | 'private' | 'internal';
/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const REPO_VISIBILITY_MAP: Record<RepoVisibility, true> = { public: true, private: true, internal: true };
export const REPO_VISIBILITIES: readonly RepoVisibility[] = Object.keys(REPO_VISIBILITY_MAP) as RepoVisibility[];

/** The operator's word on a project's linking, which wins over any reading. */
export type LinkingOverride = 'private' | 'public';
/** D-6048 (ARCH-12): the runtime list, derived from the type. */
const LINKING_OVERRIDE_MAP: Record<LinkingOverride, true> = { private: true, public: true };
export const LINKING_OVERRIDES: readonly LinkingOverride[] = Object.keys(LINKING_OVERRIDE_MAP) as LinkingOverride[];

/** Which rule applies: `private` carries the ticket id, `public` never does, `unknown` is nothing measured or set. */
export type LinkingMode = 'private' | 'public' | 'unknown';
/** D-6048 (ARCH-12): the runtime list, derived from the type. */
const LINKING_MODE_MAP: Record<LinkingMode, true> = { private: true, public: true, unknown: true };
export const LINKING_MODES: readonly LinkingMode[] = Object.keys(LINKING_MODE_MAP) as LinkingMode[];

/** Whether the repository has the pull request template file. */
export type TemplateState = 'present' | 'absent';
/** D-6048 (ARCH-12): the runtime list, derived from the type. */
const TEMPLATE_STATE_MAP: Record<TemplateState, true> = { present: true, absent: true };
export const TEMPLATE_STATES: readonly TemplateState[] = Object.keys(TEMPLATE_STATE_MAP) as TemplateState[];

/** One project's linking facts as the wire carries them (D-8147). */
export interface ProjectLinkingWire {
  teamKey: string | null;
  override: LinkingOverride | null;
  measured:
    | { state: 'measured'; visibility: RepoVisibility; slug: string; template: TemplateState; at: number }
    | { state: 'unmeasured' }
    | { state: 'failed'; reason: string; at: number };
  mode: LinkingMode;
  /** The per-project hierarchy settings (D-8181): whether the project's programmes get Linear initiatives, the coordinator
   *  named to own its Linear team, and whether this project's coordinator owns the team now. */
  initiatives: 'on' | 'off';
  linearOwner: string | null;
  ownsTeam: boolean;
  /** D-8405: how the team key came to be: the operator's (typed, or a candidate tapped; a key stored before D-8405 reads
   *  `manual` too, as the operator was its only writer), or the automatic pass's, with the evidence it read and the
   *  team's name. With no key: `manual` when the operator cleared it (the pass then never links it), else null. Absent:
   *  an older server. */
  teamLink?: TeamLinkWire | null;
  /** D-8405: the automatic pass's one-tap choices for a project with no key, best first; empty when it found none. The
   *  pass never links on them. Absent: an older server. */
  teamCandidates?: readonly TeamCandidateWire[];
  /** D-8808: the workspace id the team key resolves in; null: none set (the key resolves as before); absent: an older server. */
  teamWorkspace?: string | null;
}

/**
 * What a project's pool tag (`~/.cc-sessions/pools/<project>` on the fleet box)
 * was MEASURED to be.
 *
 * FOUR states, and no reader may fold one into another. `unreadable` (the file
 * is there and could not be read — EACCES, a directory planted at the path, a
 * symlink loop) and `malformed` (it was read and is not one pool name) are the
 * two ways NOBODY DECIDES: creation refuses, naming the file (wave 2a landed
 * it — `ccd/ccd`'s `cmd_ws_add` refusal names `$POOLS_DIR/$project`), the
 * auto-swapper holds (wave 2b), and the server answers 503 (wave 3).
 * Folding either into `untagged` would silently LIFT the constraint — the
 * overloaded-null defect this tree refuses at a seam, in its most expensive
 * form, because the direction of the mistake is always "run the work somewhere
 * it was not allowed to run".
 *
 * No detail string beside the state, deliberately: operator-facing diagnosis
 * and remedies already live in `ccrc doctor` (wave 2a), while the PWA's warning
 * chip will carry the full path (wave 4). A third rendering of the same fact
 * would be a third thing to keep true.
 *
 * Declared ahead of its consumers so both ends of the wire import ONE spelling
 * rather than each inventing its own.
 */
export type ProjectPoolWire =
  | { state: 'tagged'; name: string }
  | { state: 'untagged' }
  | { state: 'malformed' }
  | { state: 'unreadable' };

/**
 * Whether the fleet's `ccd` actually HONOURS project pools — the version-skew
 * channel for this feature, and three-valued for `lifecycleState`'s reason:
 * `unknown` means "this server has not measured", and a two-state answer would
 * make that look like one of the other two.
 *
 * `unavailable` is what will arm the PWA's host banner (wave 4) ("the fleet
 * host's ccd does not honour project pools yet"); `unknown` arms nothing,
 * because a banner on no evidence is a banner nobody can act on.
 */
export type PoolsEnforcement = 'enforced' | 'unavailable' | 'unknown';

/**
 * The fleet-level pool census, as one frame carries it.
 *
 * `listed: false` is not "no projects are tagged" — it is "this server could not
 * enumerate the tags": the registry root was unlistable, a regular file was
 * planted where `pools/` belongs, or the caller's deadline expired before the
 * listing completed. The distinction survives to the phone
 * because a fleet of silently untagged projects and a fleet whose tags cannot be
 * read look identical otherwise, and only one of them is a reason to stop
 * trusting the chips.
 *
 * FLEET-LEVEL, never per session: a `FleetSession` field would make
 * `reviveFleetSession` a second producer of this fact, which is the argument the
 * `divergence` frame already makes for itself.
 */
export type ProjectPoolsWire =
  | {
      listed: true; byProject: Record<string, ProjectPoolWire>; enforcement: PoolsEnforcement;
      /** Whether the fleet's `ccd` honours ACCOUNT pools — the same three-state
       *  version-skew channel as `enforcement`, sourced from `_acct_pool_state`'s
       *  presence in `ccd caps`. ABSENT on an older server, which reads `unknown`. */
      accountPools?: PoolsEnforcement; accountPoolsReason?: AccountPoolsUnavailableReason; // reason: D-8283, file foot
      /** T9-R2: the control plane's current account-pool epoch
       *  (`CoordStore.poolEpoch()`, `server/src/coord/store.ts`; the same
       *  number `GET /api/pools/epoch` answers), carried on THIS frame
       *  instead of a second poll — Task 9's staleness indicator reads it
       *  alongside `observedEpoch` below. ABSENT when this server has no
       *  coordinator wired (`deps.coord` unset, e.g. local mode) — never a
       *  fabricated `0`, though `0` is itself a legitimate epoch (the
       *  migration-seeded default) and must survive as a real value. */
      epoch?: number;
      /** What THIS connected fleet node reported it actually holds
       *  (`FleetState.observedEpoch`, `server/src/fleetstate.ts`, populated
       *  from the agent's `ready` handshake, `server/src/remote/client.ts`).
       *  THREE answers, and no reader may fold one into another: ABSENT (the
       *  key itself missing) means "this build/agent cannot tell you" — an
       *  older agent that predates the field, or no `FleetState` at all;
       *  `null` means the node has never synced; a number is the epoch it
       *  holds, INCLUDING `0`. `epoch === observedEpoch` is a staleness
       *  signal only ("the fleet has pulled since the last central change"),
       *  never a health one — a node past its lease still reports a number
       *  while `ccd` refuses every tagged placement, and since a
       *  DECLARED-only pool change moves the document without moving
       *  `epoch`, equality does not even mean the document matches. See
       *  `FleetState.observedEpoch`'s own docstring. */
      observedEpoch?: number | null;
    }
  | {
      listed: false; enforcement: PoolsEnforcement;
      /** See the `listed: true` arm's `accountPools` — same field, same fold. */
      accountPools?: PoolsEnforcement; accountPoolsReason?: AccountPoolsUnavailableReason;
      /** See the `listed: true` arm's `epoch` — same field, same fold. */
      epoch?: number;
      /** See the `listed: true` arm's `observedEpoch` — same field, same
       *  three-valued fold. */
      observedEpoch?: number | null;
    };

/** Fold one skill's answer across every rostered HOME. A proven absence
 *  anywhere dominates; a home we could not read downgrades a clean sweep to an
 *  unknown; measuring NOTHING is an unknown, never a vacuous `present`. */
export function foldSkillStates(states: readonly SkillState[]): SkillState {
  if (states.length === 0) return 'unmeasurable';
  if (states.includes('absent')) return 'absent';
  if (states.includes('unmeasurable')) return 'unmeasurable';
  return 'present';
}

/** What one precondition contributes to the aggregate. */
export type PreconditionCell = 'ok' | 'blocked' | 'unknown';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const PRECONDITION_CELL_MAP: Record<PreconditionCell, true> = { ok: true, blocked: true, unknown: true };
export const PRECONDITION_CELLS: readonly PreconditionCell[] = Object.keys(PRECONDITION_CELL_MAP) as PreconditionCell[];

/**
 * THE per-precondition predicate, once (fix round 1, minor 5).
 *
 * Keyed BY `ReadinessFacts` so the compiler keeps it total — a precondition
 * added to that interface with no entry here is a compile error. Every
 * consumer that needs to know whether a cell is ok reads THIS: `readyVerdict`
 * below folds it, and the PWA's badge derives its "what is missing" list from
 * it. Before this existed the ok-member of each vocabulary was spelled twice
 * — here and in `readinessWords.ts` — with nothing making the two agree, so
 * narrowing one of them survived a green suite.
 */
export const READINESS_CELL: {
  readonly [K in keyof ReadinessFacts]: (v: ReadinessFacts[K]) => PreconditionCell
} = {
  worker: (v) => (v === 'present' ? 'ok' : v === 'absent' ? 'blocked' : 'unknown'),
  coordinator: (v) => (v === 'present' ? 'ok' : v === 'absent' ? 'blocked' : 'unknown'),
  floor: (v) => (v === 'seeded' ? 'ok' : v === 'not-seeded' ? 'blocked' : 'unknown'),
  boxToken: (v) => (v === 'configured' ? 'ok' : v === 'absent' ? 'blocked' : 'unknown'),
  // No `unknown` arm: every member of `CoordDbState` is a proven condition.
  coordDb: (v) => (v === 'available' ? 'ok' : 'blocked'),
};

/** The preconditions in the order a reader should hear about them. Derived
 *  from the predicate table, never hand-listed beside it. */
export const READINESS_KEYS: readonly (keyof ReadinessFacts)[] =
  Object.keys(READINESS_CELL) as (keyof ReadinessFacts)[];

/** One precondition's contribution, looked up through the single table. */
export function preconditionCell<K extends keyof ReadinessFacts>(
  f: ReadinessFacts, k: K,
): PreconditionCell {
  return (READINESS_CELL[k] as (v: ReadinessFacts[K]) => PreconditionCell)(f[k]);
}

/** The ONE derivation of the aggregate verdict. L0 and pure so the PWA renders
 *  the server's answer instead of folding the five fields a second time. */
export function readyVerdict(f: ReadinessFacts): ReadyVerdict {
  const cells = READINESS_KEYS.map((k) => preconditionCell(f, k));
  if (cells.includes('blocked')) return 'blocked';
  if (cells.includes('unknown')) return 'unknown';
  return 'ready';
}

/** The word for `spawnVerdict(...) === null` wherever a verdict has to be
 *  RENDERED as text rather than carried as a value — today, `dispatch.ts`'s
 *  `spawn-adopted:<verdict>` run event.
 *
 *  DELIBERATELY NOT A `SpawnVerdict` MEMBER, and `isSpawnVerdict` answering
 *  `false` for it is pinned by a test. "No spawn fact was recorded" is a fact
 *  about the REGISTRY; every member of the union is a fact about an rc ccd
 *  actually wrote. `unrecognised` is the member that gets reached for by mistake
 *  here, and it is the narrower, opposite claim — ccd DID record an rc, and this
 *  build's table has no name for it. Reusing it for absence makes "ccd said
 *  something strange" and "ccd said nothing" the same sentence. */
export const SPAWN_NOT_RECORDED = 'not-recorded';

/** ccd's rc table, in one place. `null` in -> `null` out, and `null` means NOT
 *  RECORDED (`$REG/<id>.spawn` absent, or its rc unparseable — `registry.ts`
 *  collapses both to `spawn: null` deliberately). rc 5 is `_spawn_settle`'s
 *  hard-block verdict (`_pane_hard_blocked`); rc 6 is its reader stand-down on
 *  a pane under READER_MIN_COLS; 3 and 4 are NOT renumbered,
 *  because four ccd call sites plus `_supervised_start` branch on
 *  `[[ "$rc" -eq 3 || "$rc" -eq 4 ]]`. */
export function spawnVerdict(rc: number | null): SpawnVerdict | null {
  if (rc === null) return null;
  switch (rc) {
    case 0: return 'ready';
    case 2: return 'login';
    case 3: return 'vanished';
    case 4: return 'expired';
    case 5: return 'blocked';
    case 6: return 'narrow';
    default: return 'unrecognised';
  }
}

/**
 * A disagreement BETWEEN SOURCES — which is precisely what a per-row ladder
 * structurally cannot express, and the only reason this vocabulary exists beside
 * `SessionLifecycle` rather than inside it.
 *
 * FIVE KINDS, and the four that were proposed and rejected are named here so
 * nobody re-adds them: `dead-row` IS `lifecycle === 'orphan'` and strictly
 * broader (the shipped ladder splits that population three ways);
 * `unclaimed-session` was promoted to a `SessionLifecycle` member.
 *
 * `unsupervised` and `not-boot-persistent` die on COST, and the distinction is
 * worth stating precisely: `ccd ws-audit --session <id>` DOES report a `unit`
 * state (read from `systemctl --user list-units`) and IS already whitelisted, so
 * the server can see systemd for one row on demand. What it will not do is pay
 * one exec per session per sweep on a whole-fleet lane. Separately, the shipped
 * `unsupervised` token is a HEARTBEAT verdict, chosen deliberately over unit
 * introspection — reusing the word for a unit fact would be a second name for a
 * different thing. `EXEC_COMMANDS` stays the closed set `['tmux','ccd']`.
 *
 * `unregistered-worktree` KEEPS ITS NAME even though ccd's `_ws_gc_row` calls the
 * same thing `orphan`. That overload already exists and in the worst possible
 * form — `orphan` means "a registry row with no pane" in one half of this repo
 * and "a worktree with no registry row", the exact opposite, in the other.
 * Naming this kind explicitly defuses it.
 *
 * `provenance-mismatch` (build 9 D2). `corroboration()` is the ONE pure
 * function allowed to relate the three identity families, and a `disagrees` is
 * a fact the operator sees, never a silently picked winner. ccd cannot refuse
 * on identity — single UNIX user, attribution not authentication — and does
 * not pretend to, so the record IS the mechanism. NOT a boolean on the event
 * row: a disagreement is about the pair, and the census is where pairs are
 * weighed.
 *
 * `archived-but-live` (build 9 D9). Four rows measured on the live box are
 * stamped `merged:#N` and heartbeating. `.archived` is cleared only by
 * ws-restore and `_reg_purge`, never by start/ensure, so the one registry
 * field carrying a WHY is false on half the rows that have it — and a field
 * that is silently false reads as authoritative, which is worse than absence.
 * This kind names the contradiction with ZERO ccd semantic change. It does not
 * clear the stamp: clearing it destroys the archive record exactly as
 * `ws-restore` did until wave 3.
 */
export type DivergenceKind =
  | 'unregistered-worktree'   // git records a worktree no registry row claims
  | 'branch-drift'            // registry `.branch` != the worktree's own HEAD
  | 'claim-divergence'        // a hold with no open run, or an open run with no hold
  | 'provenance-mismatch'     // the kernel field contradicts the declared surface
  | 'archived-but-live'       // a row stamped archived that is heartbeating now
  | 'claim-orphan';           // a live path claim naming a run that is no longer open
const DIVERGENCE_KIND_MAP: Record<DivergenceKind, true> = {
  'unregistered-worktree': true, 'branch-drift': true, 'claim-divergence': true,
  'provenance-mismatch': true, 'archived-but-live': true, 'claim-orphan': true,
};
export const DIVERGENCE_KINDS: readonly DivergenceKind[] =
  Object.keys(DIVERGENCE_KIND_MAP) as DivergenceKind[];

/** The only way to narrow an untrusted string to a `DivergenceKind` — same rule,
 *  same reason, as `isSpawnVerdict` above: the CONSTANT is cast, never the
 *  input. */
export function isDivergenceKind(v: unknown): v is DivergenceKind {
  return typeof v === 'string' && (DIVERGENCE_KINDS as readonly string[]).includes(v);
}

export interface Divergence {
  readonly kind: DivergenceKind;
  /** Registry id when the kind is about a row; null for `unregistered-worktree`. */
  readonly id: string | null;
  /** Absolute worktree path when the kind is about a directory; null otherwise. */
  readonly path: string | null;
  /** One actionable line. DISPLAY-ONLY — nothing parses it back. */
  readonly detail: string;
}

/** Who asked for the stop — a DECLARATION, not an authentication (spec §4.1).
 *  `--surface pwa` means the caller said it was the PWA; a session that shells
 *  `ccd stop` from its own Bash tool passes no flag and records `cli`, which is
 *  honest — that is exactly what it looks like from the box. */
export type StopSurface = 'cli' | 'pwa' | 'agent' | 'ccd' | 'unknown';

const STOP_SURFACE_MAP: Record<StopSurface, true> = {
  cli: true, pwa: true, agent: true, ccd: true, unknown: true,
};
/** MODULE-PRIVATE, for the reason `PR_PHASES`' own docstring gives at length:
 *  with the list unexported, `STOP_SURFACES.includes(raw as StopSurface)`
 *  cannot be written in `registry.ts` at all — it is TS2459 before the casts
 *  are even considered — so `isStopSurface` is the only door. */
const STOP_SURFACES: readonly StopSurface[] = Object.keys(STOP_SURFACE_MAP) as StopSurface[];

export function isStopSurface(v: unknown): v is StopSurface {
  return typeof v === 'string' && (STOP_SURFACES as readonly string[]).includes(v);
}

/** The REGISTRY fields the ladder below reads. `alive` is deliberately not one:
 *  it comes from tmux, not from `$REG`, and arrives as a plain boolean. Naming
 *  a field here that the ladder does not read would make an unrelated degraded
 *  read (a stuck `.branch`) print `unmeasurable` over a perfectly measured row. */
export type LifecycleField = 'started' | 'stopped' | 'supervised';
const LIFECYCLE_FIELD_MAP: Record<LifecycleField, true> = {
  started: true, stopped: true, supervised: true,
};
export const LIFECYCLE_FIELDS: readonly LifecycleField[] =
  Object.keys(LIFECYCLE_FIELD_MAP) as LifecycleField[];

/** A `$REG/<id>.supervised` stamp younger than this means A SUPERVISOR IS
 *  WATCHING RIGHT NOW (spec §4.2) — strictly more useful than an enable
 *  symlink, which only promises a start at next boot. ccd re-stamps every 30
 *  seconds, so the window is four heartbeats wide: one missed tick is not an
 *  alarm, four is. The bash twin carries the same number in seconds. */
export const SUPERVISED_FRESH_MS = 120_000;

export interface LifecycleInput {
  /** A tmux pane exists for this id. */
  readonly alive: boolean;
  /** Epoch ms of the supervisor heartbeat; null = no stamp on disk. */
  readonly supervisedAt: number | null;
  /** Epoch ms of the stop stamp; null = no stamp on disk. */
  readonly stoppedAt: number | null;
  /** Who declared the stop. Carried so the input IS the stamp as read, rather
   *  than a lossy projection of it — the ladder deliberately does not branch on
   *  it (`session-lifecycle.test.ts` pins that no surface changes the answer),
   *  because "somebody stopped it" is the fact, and who is the row's copy. */
  readonly stopSurface: StopSurface | null;
  /** `$REG/<id>.started` reads `1` — this row ever had a session. */
  readonly started: boolean;
  /** Registry field names this pass could not MEASURE — listed in the registry
   *  directory but their bytes never came back. Three-valued input, collapsed
   *  to a name list: the present/absent/unreadable discrimination happens in
   *  the registry reader, which has the directory listing to do it with; this
   *  function only reads the verdict. Any member of `LIFECYCLE_FIELDS` here
   *  makes the answer `unmeasurable`; anything else is ignored. */
  readonly unmeasured: readonly string[];
  readonly nowMs: number;
}

/**
 * §4.3's table, in order. The order is the specification:
 *
 *   alive + no `started` claim         -> unclaimed      (§1.6, FIRST in the
 *                                                        alive branch — the F8
 *                                                        specimen was alive AND
 *                                                        supervised AND unclaimed)
 *   alive + fresh heartbeat            -> running
 *   alive + stale/absent heartbeat     -> unsupervised
 *   dead  + stop stamp                 -> stopped
 *   dead  + fresh heartbeat            -> restarting
 *   dead  + started                    -> orphan
 *   dead                               -> never-started
 *   any lifecycle field unreadable     -> unmeasurable   (checked FIRST)
 *
 * `unmeasurable` is checked before everything because architecture rule (b)
 * forbids a seam value that stands for more than one condition: remote
 * `readFile` collapses "missing", "forbidden" and "agent disconnected" into one
 * `null` (`remote/io.ts`), and an unreadable registry must NOT print `orphan` —
 * the one answer that says "nothing is watching this session" about a session
 * nobody managed to look at.
 *
 * The stop stamp is checked before the heartbeat in the not-alive branch so a
 * stop taken INSIDE the 120-second freshness window reads `stopped`
 * immediately, rather than spending two minutes claiming to be `restarting`.
 *
 * A stamp from the FUTURE is NOT fresh. This is a DEVIATION FROM THE BRIEF
 * (recorded in full in task-8-report.md): an earlier draft of this function
 * computed freshness as `nowMs - supervisedAt < SUPERVISED_FRESH_MS` alone,
 * on the theory that the honest reading of a skewed clock is "a supervisor
 * wrote this," never "nobody is watching." But ccd's shipped bash twin,
 * `_session_state` (ccd/ccd), computes freshness as `now - sup >= 0 &&
 * now - sup < 120`, and its own comment names exactly why the `>= 0` half is
 * there: without it, `now - sup` runs deeply negative for a future-dated
 * stamp and stays "< 120" for the life of the row, so a skewed or
 * hand-edited stamp would read fresh forever. Two implementations of one
 * rule must not diverge on a boundary neither the fixture nor ccd's own
 * enumeration test happens to probe — DISPATCH-CONTEXT §5's rule ("where a
 * brief and the shipped tree disagree, the tree wins") applies here exactly
 * as it would to a table row, so this ladder carries the identical `>= 0`
 * guard bash does.
 *
 * WHAT `orphan` CLAIMS, AND WHAT IT DOES NOT: it says nothing is watching this
 * session and nobody recorded stopping it. It does NOT claim the unit file is
 * absent — the server cannot see systemd at all (§4.2 chose a heartbeat over
 * introspection precisely so the agent's read whitelist stayed unwidened) — so
 * a unit that is enabled but `failed` and one that was never enabled both land
 * here. That conflation is deliberate and safe: the two have the same answer,
 * `ccd start <id>`.
 */
export function sessionLifecycle(input: LifecycleInput): SessionLifecycle {
  if (input.unmeasured.some((f) => (LIFECYCLE_FIELDS as readonly string[]).includes(f))) {
    return 'unmeasurable';
  }
  // A stamp from the FUTURE is NOT fresh — see this function's own docstring
  // for why the `>= 0` guard exists and why it matches ccd's shipped bash
  // rather than an earlier draft of this file.
  const supervised = input.supervisedAt !== null
    && input.nowMs - input.supervisedAt >= 0
    && input.nowMs - input.supervisedAt < SUPERVISED_FRESH_MS;
  // §1.6. THE ORDERING IS THE CONTRACT, and both implementations must agree on
  // it: `unclaimed` goes BEFORE the supervised split, because F8's specimen was
  // alive AND supervised AND unclaimed — an `unclaimed` checked after `running`
  // could never have fired on the row that motivated it. `unmeasurable` still
  // precedes everything above, so an UNREADABLE `started` (a LIFECYCLE_FIELD)
  // cannot be mistaken for an absent one.
  //
  // AND THE REPAIR IS THE OPPOSITE OF `orphan`'s: `orphan` says nothing is
  // bringing this back (the repair is a PROCESS); `unclaimed` says a process is
  // running that no registry row claims (the repair is a CLAIM — `ccd ensure`).
  if (input.alive) {
    if (!input.started) return 'unclaimed';
    return supervised ? 'running' : 'unsupervised';
  }
  if (input.stoppedAt !== null) return 'stopped';
  if (supervised) return 'restarting';
  return input.started ? 'orphan' : 'never-started';
}

/**
 * WHICH lifecycles mean "this session is not coming back on its own".
 *
 * D-1066. D-309 made a delivery whose recipient's tmux pane is gone wait FOREVER,
 * silently, on the stated ground that "the mail waits for the session to come
 * back". That is right for a swap, a restart or a reboot — and it is simply
 * false for a session somebody archived. Measured on the live fleet: a
 * delivery to an ARCHIVED workspace sat `queued` for 22.5 hours and was
 * refused 6,769 times, once per sweep, with no terminal state and no way for
 * the sender to learn. `ws-archive` unsupervises through `_ws_unsupervise`,
 * which writes the stop stamp, so an archived workspace reads `stopped` here —
 * the registry knew the whole time.
 *
 * So the distinction the ladder needs is not "is the pane gone" but "is it
 * coming back", and `sessionLifecycle` above already draws it: with
 * `alive: false`, a stop stamp gives `stopped`, a fresh supervisor heartbeat
 * gives `restarting`, and the remainder split on whether the row ever started.
 * The three words below are the ones that never resolve on their own.
 *
 * TOTAL, so a ninth `SessionLifecycle` member is a TS2739 here rather than a
 * silent `false` — the `LIFECYCLE_RUNG` shape, and for its reason.
 *
 * NOT A SECOND COPY OF `LIFECYCLE_RUNG`, though it answers about the same
 * three words: that table maps a lifecycle to a PEER's deliverability
 * (`pass`/`no`/`unknown`, where `unmeasurable` is a third answer), and this one
 * asks a narrower yes/no about the WORD itself. They must agree on which three
 * are dead, and `peers.ts`'s own test pins that they do — a red suite rather
 * than this paragraph.
 */
const LIFECYCLE_DEAD: Record<SessionLifecycle, boolean> = {
  running: false, unsupervised: false, unclaimed: false, restarting: false,
  stopped: true, orphan: true, 'never-started': true,
  // NOT dead. Doubt is not evidence — the same line `registry-unmeasurable`
  // draws one rung up, and the reason a degraded read must never park a row.
  unmeasurable: false,
};

/** Is this lifecycle one that never resolves on its own? See `LIFECYCLE_DEAD`. */
export function lifecycleIsDead(lc: SessionLifecycle): boolean {
  return LIFECYCLE_DEAD[lc];
}

/** The dead words, derived — never hand-listed a second time. Exported so a
 *  test can compare this set against `peers.ts`'s rung rather than trusting a
 *  comment that says they agree. */
export const DEAD_LIFECYCLES: readonly SessionLifecycle[] =
  (Object.keys(LIFECYCLE_DEAD) as SessionLifecycle[]).filter((k) => LIFECYCLE_DEAD[k]);

type RawObj = Record<string, unknown>;

/** Thrown internally, caught at the boundary of `reviveFleetSession`, where it
 *  becomes a null return. Carries the field name for the debugger's benefit. */
class MalformedSnapshot extends Error {}

const asObj = (v: unknown, at: string): RawObj => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new MalformedSnapshot(at);
  return v as RawObj;
};

/** Absent or explicitly null → null. Present → must be the declared type. */
const optStr = (o: RawObj, k: string): string | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new MalformedSnapshot(k);
  return v;
};
const optNum = (o: RawObj, k: string): number | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  // NaN/Infinity cannot survive JSON.stringify, but a hand-edited cache can
  // carry anything, and `NaN` typed as `number` is registry.ts's silent lie.
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new MalformedSnapshot(k);
  return v;
};
/** Absent or explicitly null → the caller's `dflt`. Present → must be a
 *  boolean. The default is a PARAMETER rather than `null`, because the fields
 *  that need this ("we could not see a session") have a meaningful degraded
 *  answer and inventing a third state for "an older peer did not say" would
 *  make every reader carry it. */
const optBool = (o: RawObj, k: string, dflt: boolean): boolean => {
  const v = o[k];
  if (v === undefined || v === null) return dflt;
  if (typeof v !== 'boolean') throw new MalformedSnapshot(k);
  return v;
};
const reqStr = (o: RawObj, k: string): string => {
  const v = o[k];
  if (typeof v !== 'string') throw new MalformedSnapshot(k);
  return v;
};
const reqNum = (o: RawObj, k: string): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new MalformedSnapshot(k);
  return v;
};
const reqBool = (o: RawObj, k: string): boolean => {
  const v = o[k];
  if (typeof v !== 'boolean') throw new MalformedSnapshot(k);
  return v;
};

// Typed `readonly string[]` on purpose: validating an untrusted string against a
// `readonly PrPhase[]` needs `raw as PrPhase` on the value being checked, which
// asserts the very thing the check is asking. Cast the CONSTANT, never the input.
const STATUSES: readonly string[] = ['busy', 'idle', 'dead'];
// DERIVED, not restated — `PR_REASONS`' idiom above, and for a reason this
// list learned the hard way. It shipped as a hand-written `['pass', 'fail',
// 'pending']` and then `PrChecks` grew `unmeasured`, which the server began
// WRITING (a rollup GitHub answered with a 504 is not a verdict) while this
// validator still refused it — and refusal here is not a degraded field, it
// throws `MalformedSnapshot` and discards the WHOLE snapshot. A state cache
// written by this build would have been rejected by this build on its next
// boot. The `Record` makes the next member a compile error at this line
// instead. Cast the CONSTANT, never the input: `Object.keys` already answers
// `string[]`, so there is no cast left to get wrong. (D-638.)
const CHECKS_MAP: Record<Exclude<PrChecks, null>, true> = {
  pass: true, fail: true, pending: true, unmeasured: true,
};
const CHECKS: readonly string[] = Object.keys(CHECKS_MAP);
// Same shape as CHECKS, not PR_PHASES: `hookState` is already nullable and
// null already has a specific meaning ("no fresh hook data"), so an
// unrecognised token has nowhere honest to degrade to — landing it on null
// would claim "nothing was recorded" about a file that in fact recorded
// something this build cannot parse. Reject the whole snapshot instead, the
// same stance `checks` takes for the identical reason.
const HOOK_STATES: readonly string[] = ['working', 'waiting', 'done'];
// `bucket` splits from every sibling above it, on purpose (final review):
// ABSENT and UNRECOGNISED are not the same claim, so they get different
// answers, both enforced at the call site below.
//
// ABSENT is DERIVED, by running `sessionBucket` over the record that was
// revived alongside it. Every snapshot on disk the moment this field ships is
// missing it — that is not a corrupt file, it is just version skew, and
// rejecting it outright would discard the only degraded-mode data at exactly
// the moment it is needed (`server.ts` serves this snapshot during a
// fleet-host outage; `offline.ts` exists specifically to avoid an empty cold
// start).
//
// It used to land flat on `idle`, and that contradicted the record it sat on
// (whole-branch review, Important 3): a snapshot with `archivedAt` set and
// `pr.phase === 'merged'` is a cleanup row by every other surface's reckoning,
// and `ArchiveScreen` keys off `archivedAt` directly — so in exactly the
// degraded mode this cache exists for, the archive screen would list rows the
// bucket called `idle`, while attention and cleanup read empty. `bucket` is
// THE authority for sections, counts and the row's state word (spec §1); an
// authority that disagrees with its own record is worse than no field.
// Deriving costs nothing: the archived / cleanup / dead / attention / working
// rungs read `archivedAt`, `pr.phase`, `status`, `dialogPending` and
// `hookState`, all of which the revived literal already holds.
//
// `bucketSince` still degrades to `null`, and that asymmetry is the honest
// one: it is the single thing the ladder needs `hookUpdatedAt` for, and a
// snapshot never carried it. A timestamp for an episode we cannot date is a
// claim; the bucket is a reading of fields we have.
//
// UNRECOGNISED — a token PRESENT but not in this list, e.g. a future build's
// retired or renamed bucket — rejects the whole snapshot instead, same stance
// `checks`/`hookState` take two lines up and for the identical reason: unlike
// an absent field, a stray-but-present token is not an admission of ignorance
// the way `'unchecked'` or a null `hookState` is. `idle` is an AFFIRMATIVE
// claim that nothing is pending, and landing an unrecognised token there
// would silently empty the attention section — the one thing this field
// exists to keep honest.
const BUCKETS: readonly string[] = ['attention', 'working', 'done', 'idle', 'cleanup', 'archived', 'dead'];
// The reason list is NOT restated here (integration finding 7). It was the
// second of four copies; it is now `isPrReason`, over `PR_REASONS`, which is
// derived from the union. The comment above about casting the constant rather
// than the input is exactly why a predicate is the right shape for it.

/** `stoppedBy.surface` splits from `lifecycle` right below it, and takes the
 *  `pr.phase` ruling rather than the `bucket` one: `StopSurface` HAS a
 *  designated "we cannot say" member (`unknown`), so a surface from a newer ccd
 *  degrades onto it instead of rejecting a whole fleet's cache.
 *
 *  `SessionLifecycle` DOES have its own designated-ignorance member —
 *  `unmeasurable`, the exact counterpart to `unknown` above — but it means "we
 *  tried to classify this row and the evidence was degraded," not "this is a
 *  token from a build we do not understand." Landing an UNRECOGNISED token
 *  (an 8th union member some future build ships) on `unmeasurable` would claim
 *  a measurement attempt that never happened, the same reason `bucket` does
 *  not launder an unrecognised token onto `idle`. So an unrecognised
 *  `lifecycle` still rejects the whole snapshot, the same stance
 *  `bucket`/`hookState`/`checks` take three constants up — `null` (absent) is
 *  the only degrade this field has, and it means "never recorded", an
 *  affirmative claim about THIS build, not "we couldn't tell." */
const reviveStoppedBy = (o: RawObj, k: string): { at: number; surface: StopSurface } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  const s = asObj(v, k);
  const surfaceRaw = optStr(s, 'surface');
  return { at: reqNum(s, 'at'), surface: isStopSurface(surfaceRaw) ? surfaceRaw : 'unknown' };
};

/** No vocabulary to degrade onto: the reason is free text ccd wrote, and it IS
 *  the display. Absent → null; present-but-malformed rejects the session. */
const reviveSwapBlocked = (o: RawObj, k: string): { at: number; reason: string } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  const s = asObj(v, k);
  return { at: reqNum(s, 'at'), reason: reqStr(s, 'reason') };
};

/** `reviveSwapBlocked`'s contract exactly, for the same reason: the text is
 *  free prose the supervisor wrote and it IS the display, so a malformed value
 *  has no vocabulary to degrade onto. Absent → null (an older snapshot
 *  predates the axis); present-but-malformed rejects the session — null would
 *  read "no fault recorded" over a row a supervisor flagged unreachable,
 *  which is the direction the affordance gates fail open. (The per-half
 *  tolerance lives in `substrateFault`, for CAST live frames only — a
 *  PERSISTED snapshot this build wrote is held to the full shape.) */
const reviveSubstrate = (o: RawObj, k: string): { at: number; text: string } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  const s = asObj(v, k);
  return { at: reqNum(s, 'at'), text: reqStr(s, 'text') };
};

/** `reviveSwapBlocked`'s contract exactly: the reason is free prose the
 *  supervisor wrote, so a malformed value has no vocabulary to degrade onto.
 *  Absent → null (an older snapshot predates the axis); present-but-malformed
 *  rejects the session. */
/** D-8123: `FleetSession.limitWait` off raw JSON. Absent or null → null (an older server); a value that is not exactly the
 *  field shape → null, never a rejected session: the record is the Waiting on you row's source and a row the build cannot
 *  draw is better absent than half-drawn. `waitingBy` (D-8173) absent → `'operator'` when waiting, null when not (an older
 *  server's only chooser); present, it must be one this build knows and agree with `waiting`. */
const reviveLimitWait = (o: RawObj, k: string): LimitWait | null => {
  const v = o[k];
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const s = v as RawObj;
  const since = s['since'], reset = s['reset'], account = s['account'], waiting = s['waiting'], by = s['waitingBy'];
  if (typeof since !== 'number' || !Number.isFinite(since)) return null;
  if (reset !== null && (typeof reset !== 'number' || !Number.isFinite(reset))) return null;
  if (typeof account !== 'string' || account === '' || typeof waiting !== 'boolean') return null;
  let waitingBy: LimitWait['waitingBy'];
  if (by === undefined) waitingBy = waiting ? 'operator' : null;
  else if (by === null || by === 'operator' || by === 'auto') waitingBy = by;
  else return null;
  if ((waitingBy !== null) !== waiting) return null;
  return { since, reset, account, waiting, waitingBy };
};

const reviveStranded = (o: RawObj, k: string): { at: number; reason: string } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  const s = asObj(v, k);
  return { at: reqNum(s, 'at'), reason: reqStr(s, 'reason') };
};

/** `FleetSession.route`'s persistence contract (routing slice 6, Task 4).
 *  Absent → null: an older snapshot predates this task entirely, same
 *  "additive, absence-permits" degrade every other slice-6 addition takes.
 *  Present-but-malformed rejects the WHOLE session — `reviveSwapBlocked`'s
 *  stance, not `reviveAsk`'s: a route reading a caller cannot parse is not
 *  the same fact as "no routing file at all", so it must not launder into
 *  that answer. `fields` keeps only `ROUTE_WRITABLE_FIELDS` members with
 *  string values (an unknown key or non-string value rejects); `degraded`
 *  is free text with no vocabulary to check; `inert` keeps only
 *  `ROUTE_WRITABLE_FIELDS` members, same restriction the live read applies.
 *
 *  `unreadable` (ruling S6-R5, fix round 2) is OPTIONAL on the wire, unlike
 *  every other member here: an older persisted frame's `route` object
 *  predates the key entirely (a `state-cache.json` a pre-fix-round-2 server
 *  wrote), and that is "the reading never told us about an unreadable
 *  field", not "the frame is malformed" — so absent degrades to `[]`,
 *  the ONE exception to this function's own "present-but-malformed rejects
 *  the whole session" stance, exactly because ABSENT is not "malformed"
 *  here. Present-but-wrong-shape (not an array, or a member outside
 *  `ROUTE_READ_FIELDS`) still rejects the whole session, same as `inert`.
 *  THE ONE READER: no other call site parses `route.unreadable` off raw
 *  JSON. */
const reviveRoute = (
  o: RawObj, k: string,
): { fields: RouteFields; degraded: string | null; inert: RouteField[]; unreadable: RouteReadField[] } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  const s = asObj(v, k);
  const fieldsRaw = asObj(s['fields'], `${k}.fields`);
  const fields: RouteFields = {};
  for (const [field, value] of Object.entries(fieldsRaw)) {
    if (!(ROUTE_WRITABLE_FIELDS as readonly string[]).includes(field)) throw new MalformedSnapshot(`${k}.fields`);
    if (typeof value !== 'string') throw new MalformedSnapshot(`${k}.fields.${field}`);
    fields[field as RouteField] = value;
  }
  const inertRaw = s['inert'];
  if (!Array.isArray(inertRaw) || (inertRaw as unknown[]).some(
    (x) => typeof x !== 'string' || !(ROUTE_WRITABLE_FIELDS as readonly string[]).includes(x),
  )) {
    throw new MalformedSnapshot(`${k}.inert`);
  }
  const unreadableRaw = s['unreadable'];
  let unreadable: RouteReadField[];
  if (unreadableRaw === undefined) {
    unreadable = [];
  } else if (!Array.isArray(unreadableRaw) || (unreadableRaw as unknown[]).some(
    (x) => typeof x !== 'string' || !(ROUTE_READ_FIELDS as readonly string[]).includes(x),
  )) {
    throw new MalformedSnapshot(`${k}.unreadable`);
  } else {
    unreadable = unreadableRaw as RouteReadField[];
  }
  return { fields, degraded: optStr(s, 'degraded'), inert: inertRaw as RouteField[], unreadable };
};

/** `FleetSession.ask`'s own persistence contract (Task 19, CORRECTED by fix
 *  round 1 / D-2311). Absent → null: an older snapshot predates the ask
 *  pre-emption lane entirely. Present but malformed — not an object, or
 *  `parentId` missing/not a non-empty string — ALSO → null, and this is a
 *  DELIBERATE departure from the `reviveSwapBlocked`/`reviveSubstrate`
 *  stance this docstring used to (wrongly) claim it followed — and from
 *  `reviveStranded` directly above, which the account-pools wave-3 merge
 *  landed as a THIRD member of that family after this paragraph was
 *  written, on `reviveSwapBlocked`'s contract exactly.
 *
 *  Those three fields reject the whole session on a malformed value because
 *  each flags a FAULT an operator must not have silently laundered into
 *  "nothing wrong" — their own docstrings' "fails open toward" language,
 *  i.e. there is a direction (flagged vs. clean) that a wrong degrade would
 *  get backwards. The ask chip has no such direction: it "gates no action"
 *  (`FleetSession.ask`'s own docstring, unchanged by this fix), so a bad
 *  chip and no chip are the SAME outcome for the operator, not two outcomes
 *  one of which is dangerous to reach silently.
 *
 *  What made the old "reject the session" choice actively wrong here, not
 *  merely a stricter option: `reviveFleetSessions` (below) returns `null`
 *  on the FIRST unrevivable row, discarding the ENTIRE array — the whole
 *  `state-cache.json` (`server/src/fleetstate.ts`) and the whole PWA
 *  offline cache (`pwa/src/lib/offline.ts`), the two surfaces an operator
 *  falls back to when things are ALREADY bad. One malformed `parentId` on
 *  one session's chip is not worth that cost for a field with nothing to
 *  protect.
 *
 *  `state` still degrades onto `AskState`'s designated-ignorance member,
 *  `unknown` (`reviveStoppedBy`'s pattern — an out-of-vocabulary token from
 *  a build ahead of this one, not a fault): an unreadable `state` on an
 *  otherwise-valid `parentId` is not a reason to drop the pair. Only a
 *  missing/malformed `parentId`, or a non-object `ask` entirely, folds the
 *  WHOLE field to `null` — the pair only means something together, the
 *  same rule `sessionAsk` (this file's live-frame twin, below) already
 *  states for identical input; the two readers now agree where before they
 *  did not (`sessionAsk({ask:{state:'held'}})` always answered `null`,
 *  while this function used to destroy the file on the same shape). */
const reviveAsk = (o: RawObj, k: string): { state: AskState; parentId: string; answeredBy: string | null } | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) return null;
  const s = v as RawObj;
  const parentId = s['parentId'];
  if (typeof parentId !== 'string' || parentId === '') return null;
  const stateRaw = s['state'];
  // `answeredBy` (F1) degrades exactly as `sessionAsk`'s does, and for the
  // same two reasons: a snapshot written before that field existed omits the
  // key, and a genuinely unattributed `answered` row is a real shape.
  const by = s['answeredBy'];
  return {
    state: isAskState(stateRaw) ? stateRaw : 'unknown',
    parentId,
    answeredBy: typeof by === 'string' && by !== '' ? by : null,
  };
};

function revivePr(raw: unknown): PrState {
  const o = asObj(raw, 'pr');

  // A phase (or reason) this build does not know is exactly what version skew
  // looks like, and both types carry a designated "we have not looked": degrade,
  // do not reject. Same stance as registry.ts reading `prphase` off disk.
  const phaseRaw = optStr(o, 'phase');
  const phase: PrPhase = isPrPhase(phaseRaw) ? phaseRaw : 'unchecked';
  const reasonRaw = optStr(o, 'reason');
  const reason: PrReason | null = isPrReason(reasonRaw) ? reasonRaw : null;

  // `checks` is the opposite case: null means NO CHECKS ARE CONFIGURED, an
  // affirmative claim, so an unrecognised token has nothing safe to land on —
  // flattening it into null would print "no checks" over a failing build.
  const checksRaw = optStr(o, 'checks');
  if (checksRaw !== null && !CHECKS.includes(checksRaw)) throw new MalformedSnapshot('pr.checks');

  const namesRaw = o['checkNames'];
  let checkNames: string[] | null = null;
  if (namesRaw !== undefined && namesRaw !== null) {
    if (!Array.isArray(namesRaw) || (namesRaw as unknown[]).some((n) => typeof n !== 'string')) {
      throw new MalformedSnapshot('pr.checkNames');
    }
    checkNames = namesRaw as string[];
  }

  return {
    phase,
    number: optNum(o, 'number'),
    url: optStr(o, 'url'),
    title: optStr(o, 'title'),
    checks: checksRaw as PrChecks,
    checkNames,
    // No honest stand-in for "how many commits past base": 0 is a claim.
    ahead: reqNum(o, 'ahead'),
    reason,
    checkedAt: optNum(o, 'checkedAt'),
    mergedAt: optNum(o, 'mergedAt'),
    retryAt: optNum(o, 'retryAt'),
  };
}

type SubagentEntry = { name: string; startedAt: number };
const reviveSubagentEntry = (raw: unknown, at: string): SubagentEntry => {
  const o = asObj(raw, at);
  return { name: reqStr(o, 'name'), startedAt: reqNum(o, 'startedAt') };
};
/** `FleetSession.subagents` — `null` is NO HOOK DATA (same reason `hookState`
 *  is null), `[]` is MEASURED NONE. Same array-of-objects discipline as
 *  `optChildArray`/`optClipArray` above. */
const optSubagents = (o: RawObj, k: string): SubagentEntry[] | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new MalformedSnapshot(k);
  return (v as unknown[]).map((item, i) => reviveSubagentEntry(item, `${k}[${i}]`));
};

/** `FleetSession.background` (D-5231) — absent or malformed → null. */
const reviveBackground = (o: RawObj, k: string): { count: number; kinds: string[] } | null => {
  const v = o[k];
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  const count = b['count'];
  const kinds = b['kinds'];
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return null;
  if (!Array.isArray(kinds) || !kinds.every((x) => typeof x === 'string')) return null;
  return { count, kinds: kinds as string[] };
};

/** D-8121: a PRESENT `FleetSession.browserMcp` off raw JSON (the caller keeps an absent key absent). Null or a word
 *  outside the three → null. */
const reviveBrowserMcp = (o: RawObj, k: string): BrowserMcpApplied | null => {
  const v = o[k];
  return typeof v === 'string' && (BROWSER_MCP_APPLIED as readonly string[]).includes(v) ? v as BrowserMcpApplied : null;
};

/** The coordinator advisor's spawn record off raw JSON: the record's own shape, `unreadable`, else null. */
const reviveAdvisorSpawn = (v: unknown): AdvisorSpawnRecord | 'unreadable' | null => {
  const r = (v ?? {}) as { kind?: unknown; model?: unknown; at?: unknown; fastDeath?: unknown };
  if (v === 'unreadable' || typeof r.at !== 'number' || !Number.isFinite(r.at)) return v === 'unreadable' ? v : null;
  if (r.kind === 'applied' && (r.model === 'fable' || r.model === 'opus')) return { kind: 'applied', model: r.model, at: r.at };
  return r.kind === 'off' && typeof r.fastDeath === 'boolean' ? { kind: 'off', at: r.at, fastDeath: r.fastDeath } : null;
};
// Complete by type (a `Record` over each union), since this file may import only types: `coordinatorAdvisor.ts`'s lists stay the vocabulary.
const ADVISOR_WORDS: Readonly<Record<AdvisorState | AdvisorApplyPath, 'state' | 'applies'>> = { off: 'state', queued: 'state',
  unmeasured: 'state', requested: 'state', live: 'state', dropped: 'state', unseen: 'state', capped: 'state', roll: 'applies', renewal: 'applies', 'next-spawn': 'applies' };
/** The coordinator advisor's readout off raw JSON, or null when absent or not of its shape. */
const reviveFleetAdvisor = (v: unknown): FleetAdvisor | null => {
  const a = (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const n = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  const word = (k: string): boolean => typeof a[k] === 'string' && (ADVISOR_WORDS as Record<string, string>)[a[k] as string] === k;
  if (!word('state') || !word('applies') || !n(a['cap']) || !n(a['overrun']) || !(a['today'] === null || n(a['today']))) return null;
  const t = (a['tokens'] ?? {}) as Record<string, unknown>;
  const tokens = n(t['input']) && n(t['output']) && n(t['cacheRead']) && n(t['cacheWrite'])
    ? { input: t['input'], output: t['output'], cacheRead: t['cacheRead'], cacheWrite: t['cacheWrite'] } : null;
  return { state: a['state'] as AdvisorState, model: a['model'] === 'fable' || a['model'] === 'opus' ? a['model'] : null,
    today: a['today'] as number | null, cap: a['cap'], overrun: a['overrun'], tokens, applies: a['applies'] as AdvisorApplyPath };
};

/** D-5237. Absent → null (an older snapshot or server predates the field);
 *  malformed → null too (`reviveBackground`'s rule: a display line, it gates
 *  nothing); an unknown cause word → `unknown`. */
const reviveLastEnd = (o: RawObj, k: string): LastEnd | null => {
  const v = o[k];
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const e = v as Record<string, unknown>;
  const at = e['at'];
  const cause = e['cause'];
  if (typeof at !== 'number' || !Number.isSafeInteger(at) || at <= 0 || typeof cause !== 'string') return null;
  return { at, cause: isRestartCause(cause) ? cause : 'unknown' };
};

const IDENTITY_FIELDS: readonly string[] = Object.keys(IDENTITY_FIELD_MAP);

/** `FleetSession.unmeasured` — split from every OTHER array field above on
 *  purpose: absent degrades to `[]`, not to `null` (`optSubagents`'s own
 *  shape), because `[]` here does not mean "no data" — it means MEASURED,
 *  the honest reading for a field this snapshot predates. Every session a
 *  pre-Task-2 build ever persisted was, by that build's own registry read,
 *  either fully measured or dropped outright (the ladder's degrade-instead-
 *  of-drop behaviour is exactly what this field exists to report), so an
 *  absent field is not an admission of ignorance the way `subagents: null`
 *  is — there is no history here to be ignorant ABOUT. Present-but-wrong-
 *  shaped (not a string array, or a string outside the identity triple)
 *  rejects the whole snapshot, same as every other array field on this
 *  record: a value this build cannot parse must never be laundered into
 *  "measured clean". */
const optUnmeasured = (o: RawObj, k: string): readonly IdentityField[] => {
  const v = o[k];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || (v as unknown[]).some((x) => typeof x !== 'string' || !IDENTITY_FIELDS.includes(x))) {
    throw new MalformedSnapshot(k);
  }
  return v as IdentityField[];
};

/** `FleetSession.child`'s persistence contract (child-reclamation wave 2) —
 *  THE ONE READER of the key off raw JSON. Absent or null → `{ kind: 'none' }`:
 *  a snapshot written before markers existed describes no children, and
 *  nothing else on an older record could say otherwise. Present → exactly one
 *  of the three `ChildMark` shapes, or the WHOLE session is rejected: the
 *  `held`/`bucket` stance, not `reviveAsk`'s, because an affirmative-looking
 *  value this build cannot parse must never be laundered into "not a child" —
 *  and a `child` whose `runId` is outside `CHILD_RUN_ID` (spec §5.1: at most
 *  ten digits, the only run ids the registry reader ever produces) is exactly
 *  that value. */
const reviveChildMark = (o: RawObj, k: string): ChildMark => {
  const v = o[k];
  if (v === undefined || v === null) return { kind: 'none' };
  const s = asObj(v, k);
  const kind = s['kind'];
  if (kind === 'none') return { kind: 'none' };
  if (kind === 'unreadable') return { kind: 'unreadable' };
  if (kind === 'child') {
    const runId = s['runId'];
    if (isPositiveDecimalSafeInteger(runId) && CHILD_RUN_ID.test(String(runId))) return { kind: 'child', runId };
  }
  throw new MalformedSnapshot(k);
};

/** `FleetSession.role`'s persistence contract (D-5301) — THE ONE READER of the
 *  key off raw JSON. Absent or null → `null`: a snapshot written before the
 *  field says nothing about the role. Present → one `SessionRole`, or the WHOLE
 *  session is rejected (`reviveChildMark`'s stance): a value this build cannot
 *  name is never laundered into either role. */
const reviveSessionRole = (o: RawObj, k: string): SessionRole | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (isSessionRole(v)) return v;
  throw new MalformedSnapshot(k);
};

/** Shape only: `class` is a string the SERVER derived (see `SessionUsage`);
 *  membership is not re-checked here because this file imports no class list. */
function reviveUsage(o: Record<string, unknown>, key: string): SessionUsage | null {
  const raw = o[key];
  if (raw === undefined || raw === null) return null;
  const u = asObj(raw, key);
  return {
    ts: reqNum(u, 'ts'), model: optStr(u, 'model'), class: optStr(u, 'class'),
    effort: optStr(u, 'effort'), ctxPct: optNum(u, 'ctxPct'), cost: optNum(u, 'cost'),
    cacheExpiresAt: optNum(u, 'cacheExpiresAt'), stale: optBool(u, 'stale', false),
    // Overlord W1a (review 1927 M2): a present non-number refuses the session like any number field; a number takes the
    // sidecar parser's above-zero rule, so a revived 0 or negative is no reading, as a parsed one is (review 1937 F4).
    ctxTokens: tokenCountOf(optNum(u, 'ctxTokens')), ctxWindow: tokenCountOf(optNum(u, 'ctxWindow')),
  };
}

/** What a revival does with a `spawnState` STRING this build cannot name.
 *  `unrecognised` is the uniform rule's designated-ignorance member, and the
 *  SERVER's choice: its state-cache is read back by whatever build is running,
 *  and after a rollback that older build's own `spawnVerdict` computes
 *  `unrecognised` for the same rc live. `keep` is the PWA's: its offline
 *  snapshot holds what a live frame carried, and `spawnWords.ts` renders a
 *  word the bundle cannot name AS ITSELF (`? <word>`, loud) — rewriting it
 *  would make the offline chip quiet where the live one is loud, borrowing a
 *  member that means "the server could not name ccd's rc". Either way the
 *  rest of the snapshot survives, and a non-string still rejects. */
export type UnnamedSpawnWord = 'unrecognised' | 'keep';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const UNNAMED_SPAWN_WORD_MAP: Record<UnnamedSpawnWord, true> = { unrecognised: true, keep: true };
export const UNNAMED_SPAWN_WORDS: readonly UnnamedSpawnWord[] =
  Object.keys(UNNAMED_SPAWN_WORD_MAP) as UnnamedSpawnWord[];

/** One persisted session in today's shape, or null if it cannot be one. */
/** A `Presence` word, read from a persisted row (`reviveFleetSession`, D-7208). */
const isPresenceWord = (v: unknown): v is Presence => typeof v === 'string' && (PRESENCES as readonly string[]).includes(v);
/** `deadSince` from a persisted row: a finite epoch, else null (a value this build cannot read is not a date). */
const reviveDeadSince = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function reviveFleetSession(raw: unknown, unnamedSpawnWord: UnnamedSpawnWord = 'unrecognised'): FleetSession | null {
  try {
    const o = asObj(raw, 'session');

    const status = reqStr(o, 'status');
    // SessionStatus has no "unknown" member, and it drives a CSS class name.
    if (!STATUSES.includes(status)) throw new MalformedSnapshot('status');

    const limitsRaw = o['limits'];
    let limits: FleetSession['limits'] = null;
    if (limitsRaw !== undefined && limitsRaw !== null) {
      const l = asObj(limitsRaw, 'limits');
      limits = { five: optNum(l, 'five'), seven: optNum(l, 'seven') };
    }

    const tasksRaw = o['tasks'];
    let tasks: TaskProgress | null = null;
    if (tasksRaw !== undefined && tasksRaw !== null) {
      const t = asObj(tasksRaw, 'tasks');
      tasks = {
        total: reqNum(t, 'total'), done: reqNum(t, 'done'), running: reqNum(t, 'running'),
        active: optStr(t, 'active'),
      };
    }

    const prRaw = o['pr'];
    const pr = prRaw === undefined || prRaw === null ? null : revivePr(prRaw);

    // Same shape as `checks` above: absent/null → null (no fresh hook data,
    // the overwhelmingly common case — most snapshots predate this field
    // entirely); a recognised token → itself; anything else rejects the
    // whole snapshot rather than launder an unparseable value into "no data".
    const hookStateRaw = optStr(o, 'hookState');
    if (hookStateRaw !== null && !HOOK_STATES.includes(hookStateRaw)) {
      throw new MalformedSnapshot('hookState');
    }

    // See `BUCKETS`' own comment for the full reasoning — absent derives from
    // the rest of this record, unrecognised rejects. Validated HERE, before the
    // record is built, so an unrecognised token still rejects without the
    // ladder ever running on it.
    const bucketRaw = optStr(o, 'bucket');
    if (bucketRaw !== null && !BUCKETS.includes(bucketRaw)) throw new MalformedSnapshot('bucket');

    // Absent → null (an older cache predates the field entirely — THE
    // compatibility contract, pinned in fleetstate.test.ts). NOT derived the
    // way `bucket` is: the ladder needs `alive` and a supervisor heartbeat no
    // snapshot ever carried, and a classification computed from fields we do
    // not have would be a claim, not a reading. `unmeasurable` (the
    // classifier's own designated-ignorance answer, `reviveStoppedBy`'s
    // docstring above has the full reasoning) is not the right degrade either:
    // it means the classifier RAN and its evidence was degraded, not that
    // revival never ran the classifier at all — a different kind of "we do not
    // know" than an absent field is.
    const lifecycleRaw = optStr(o, 'lifecycle');
    if (lifecycleRaw !== null && !isSessionLifecycle(lifecycleRaw)) {
      throw new MalformedSnapshot('lifecycle');
    }

    // `paneCols` is TYPE-checked here — `optNum` throws on a non-number, so a
    // malformed field rejects the snapshot like any other — and then revived
    // as null regardless (at the field, below).
    optNum(o, 'paneCols');

    // Absent → null ("not recorded"). A STRING this build cannot name revives
    // — by DEFAULT, the server's state-cache — as `unrecognised`: this file's
    // own uniform rule above ("a token from a newer build, where the type has a
    // designated 'we do not know' member → that member") and the fleet-robustness spec's (§ spawn verdict: "a rc
    // this build has never heard of must revive as `unrecognised`, not as a
    // throw"). It used to reject the WHOLE snapshot instead, and #174 is what
    // made that cost real: its `narrow` (rc 6) is a word every older build
    // lacks, so a rollback past it met one narrow row and discarded the
    // server's state-cache and the PWA's offline fleet whole. `unrecognised`
    // is also exactly what that older build's own `spawnVerdict(6)` computes
    // live, so the snapshot and the next live frame agree. The PWA passes
    // `keep` instead: its snapshot copies live frames, which carry the word
    // itself (`UnnamedSpawnWord`). Nothing decides on the field: the actions
    // sheet is advisory, and dispatch reads its own registry fact. A
    // non-string is still the wrong TYPE, and still rejects either way.
    const spawnWord = optStr(o, 'spawnState');
    const spawnRaw: SpawnVerdict | null =
      spawnWord === null ? null
        : isSpawnVerdict(spawnWord) ? spawnWord
        // The same cast the live frame gets (`stores/fleet.ts`'s `asFleetMsg`).
        : unnamedSpawnWord === 'keep' ? spawnWord as SpawnVerdict
        : 'unrecognised';

    const landing = reviveSessionLanding(o, 'landing');

    // Everything except `bucket`/`bucketSince`, so the ladder can read the
    // fields it needs off the SAME literal that ships — never off a second
    // reading of `o`, which is how the two could drift apart.
    const revived = {
      id: reqStr(o, 'id'),
      wrapper: reqStr(o, 'wrapper'),
      home: reqStr(o, 'home'),
      project: reqStr(o, 'project'),
      workdir: reqStr(o, 'workdir'),
      workspace: optStr(o, 'workspace'),
      name: optStr(o, 'name'),
      title: optStr(o, 'title'),
      status: status as SessionStatus,
      statusUpdatedAt: optNum(o, 'statusUpdatedAt'),
      limits,
      dialogPending: reqBool(o, 'dialogPending'),
      version: optStr(o, 'version'),
      model: optStr(o, 'model'),
      effort: optStr(o, 'effort'),
      ultracode: reqBool(o, 'ultracode'),
      branch: optStr(o, 'branch'),
      // Absent → null (an older snapshot predates the field), a measured 0 →
      // 0 (`optNum`'s own rule — never `optNum(...) || null`, which is
      // exactly the D-2011 collapse this field's own docstring warns
      // against). Present-but-not-a-finite-number throws inside `optNum`,
      // which this function's catch turns into "reject the whole session".
      ctxPct: optNum(o, 'ctxPct'),
      // ALWAYS null — "unmeasured" — whatever the snapshot holds (its TYPE is
      // still checked, above): the field is THIS tick's
      // width, and a revived row is by definition not this tick. A persisted 220 would quiet a `narrow` chip
      // over a pane nobody can see (a fleet-box outage, an offline PWA), the
      // one direction that chip must not err in.
      paneCols: null,
      tasks,
      pr,
      archivedAt: optNum(o, 'archivedAt'),
      archivedBytes: optNum(o, 'archivedBytes'),
      // Absent → null (`optStr`'s own rule) is the degrade this field wants —
      // an older snapshot predates holds entirely. Present-but-non-string
      // throws inside `optStr`, which `reviveFleetSession`'s catch turns into
      // "reject the whole session" — no custom parsing needed here, unlike
      // `bucket`'s derive-vs-reject split, because `held` has no absent-derive
      // case: nothing else on the record can tell you a workspace is claimed.
      held: optStr(o, 'held'),
      hookState: hookStateRaw as FleetSession['hookState'],
      askSummary: optStr(o, 'askSummary'),
      // Absent → null (`reviveAsk`'s own rule): an older snapshot predates
      // the ask pre-emption lane entirely, the same degrade `held` takes
      // for the same reason. Present-but-malformed ALSO degrades to null
      // inside `reviveAsk` (D-2311) — deliberately NOT the `held`/`bucket`
      // shape above, whose malformed values throw and this function's catch
      // turns into "reject the whole session": a bad ask chip and no ask
      // chip are the same outcome for the operator, so one bad chip must
      // not discard the whole snapshot. See `reviveAsk`'s own docstring for
      // the full argument.
      ask: reviveAsk(o, 'ask'),
      subagents: optSubagents(o, 'subagents'),
      // D-5231. Absent → null: an older snapshot predates the field, and null
      // is the ladder's old answer. Malformed also degrades to null
      // (`reviveAsk`'s rule): the field is a display chip and one ladder
      // conjunct, and a cached row is bucketed with no hook stamp anyway.
      background: reviveBackground(o, 'background'),
      // D-5296: ALWAYS null, whatever the snapshot carried. A cached row is
      // old by definition, and a hold it recorded may have lapsed or been
      // handed over since; null shows Needs-you, the safe direction.
      withCoordinator: null,
      // D-5237. Absent → null (an older snapshot predates the field);
      // malformed → null (`reviveLastEnd`); an unknown cause → `unknown`.
      lastEnd: reviveLastEnd(o, 'lastEnd'),
      // D-5242. Absent → null: an older snapshot or server predates the field, and a session it did not know was
      // asleep reads as the stopped row it showed then.
      hibernatedAt: optNum(o, 'hibernatedAt'),
      // D-8121: optional on the type, so `run`'s form below: an absent key stays absent (a snapshot or server from
      // before the field said nothing), and a present one this build cannot read revives as null (a display line, it
      // gates nothing).
      ...(o['browserMcp'] === undefined ? {} : { browserMcp: reviveBrowserMcp(o, 'browserMcp') }),
      // The coordinator advisor's two fields: display and a roll reason; a present value this build cannot read revives as
      // null (the spawn record) or is dropped (the readout), never a guess.
      ...(o['advisorSpawn'] === undefined ? {} : { advisorSpawn: reviveAdvisorSpawn(o['advisorSpawn']) }),
      ...((a) => (a === null ? {} : { advisor: a }))(reviveFleetAdvisor(o['advisor'])),
      // Absent → null, exactly as `optSubagents` degrades: a snapshot written
      // before this field existed is ignorant of the count, not a witness to
      // its being zero. Present-but-not-a-finite-number throws inside
      // `optNum`, which this function's catch turns into "reject the whole
      // session" — the same rule every other numeric field here follows.
      graphQueries: optNum(o, 'graphQueries'),
      // Its own key, read by its own `optNum` call — the same absent→null
      // degrade as `graphQueries` above, and deliberately NOT derived from
      // it. A snapshot written before R5 is ignorant of the denial count, not
      // a witness that the gate never fired (D-1613).
      graphGateDenials: optNum(o, 'graphGateDenials'),
      unmeasured: optUnmeasured(o, 'unmeasured'),
      statusUnmeasured: optBool(o, 'statusUnmeasured', false),
      // `lifecycleRaw` is already narrowed to `SessionLifecycle | null` by the
      // guard above — no cast.
      lifecycle: lifecycleRaw,
      stoppedBy: reviveStoppedBy(o, 'stoppedBy'),
      swapBlocked: reviveSwapBlocked(o, 'swapBlocked'),
      stranded: reviveStranded(o, 'stranded'),
      limitWait: reviveLimitWait(o, 'limitWait'),
      ...((p) => (p === null ? {} : { providerRetry: p }))(providerRetryOf(o['providerRetry'])),
      substrate: reviveSubstrate(o, 'substrate'),
      // THE DEGRADE, DOCUMENTED: absent reads TRUE, not false. Every session a
      // pre-Wave-1 build persisted had a claim, and `false` would light
      // `unstarted` on every restored row — the false-positive direction that
      // makes a surface ignorable.
      started: optBool(o, 'started', true),
      spawnState: spawnRaw,
      usage: reviveUsage(o, 'usage'),
      // Absent → null: an older server, or a snapshot from a build predating
      // this field — the two collapse deliberately (see the field's own
      // docstring above), since the single reader (`boardProject ?? project`)
      // does the identical thing with both.
      boardProject: optStr(o, 'boardProject'),
      route: reviveRoute(o, 'route'),
      child: reviveChildMark(o, 'child'),
      role: reviveSessionRole(o, 'role'),
      releasedFrom: reviveReleasedFrom(o, 'releasedFrom'),
      // Both fields are optional on the type: an absent key stays absent (a snapshot from before the field describes
      // nothing), and `sessionRunOf` reads either as null. A present value this build cannot read revives as null.
      ...(o['run'] === undefined ? {} : { run: reviveSessionRun(o, 'run') }),
      ...(o['openRun'] === undefined ? {} : { openRun: reviveSessionRun(o, 'openRun') }),
      // Wave 355: an absent key stays absent, and a value this build cannot read revives as no key (it reads `unknown`).
      ...sessionGenerationKey(o['generation']),
      // D-7208 (ARCH-48's two keys, kept by the snapshot): the same form. An absent key stays absent, so a row from a
      // snapshot written before the key reads `unknown` and `sameJson`'s live-frame takeover is unchanged; a word this
      // build does not know revives as no key (it reads `unknown`, never a guess); `deadSince` a finite number or null.
      ...(o['presence'] === undefined || !isPresenceWord(o['presence']) ? {} : { presence: o['presence'] }),
      ...(o['deadSince'] === undefined ? {} : { deadSince: reviveDeadSince(o['deadSince']) }),
      // Landing order wave 4b (D-7481): an absent key stays absent, and a malformed one revives as no key with the
      // session kept, never as `landing: null`: absence means unknown, and a cached prediction is aged by `landingOf`.
      ...(landing === undefined ? {} : { landing }),
    };

    // A recorded bucket is taken as recorded, timestamp and all — the server
    // that wrote it had `hookUpdatedAt` and we do not. An absent one is derived
    // and dated `null`: the ladder's bucket needs nothing this record lacks,
    // its `bucketSince` does.
    // D-5389 (beside D-5296): a snapshot written while the session's parent
    // held its question recorded the `working` that hold produced. That
    // bucket is derived too,
    // with the field now null, so the revived row shows Needs-you instead of
    // a stale quiet state.
    const wcRaw = o['withCoordinator'];
    const derive = bucketRaw === null || (wcRaw !== undefined && wcRaw !== null);
    return {
      ...revived,
      bucket: derive ? sessionBucket(revived, null).bucket : (bucketRaw as SessionBucket),
      bucketSince: derive ? null : optNum(o, 'bucketSince'),
    };
  } catch (err) {
    if (err instanceof MalformedSnapshot) return null;
    throw err;   // a real bug in here must not read as a corrupt snapshot
  }
}

/**
 * WHICH CARD a session's row renders on — the ONE reader of
 * `FleetSession.boardProject`, and the only place `boardProject ?? project`
 * is spelled (`server/test/single-definition.test.ts` scans for a second).
 *
 * `??`, never `=== null`: the live `fleet` frame is CAST on arrival
 * (`pwa/src/stores/fleet.ts`'s `asFleetMsg`), so a row from a server that
 * predates the field has NO KEY at runtime, and an older snapshot revives it
 * as `null`. Both, and a failed server-side read (D-2875, wave 2), fall back to
 * the session's own project — the identical thing, which is why the field's
 * docstring lets the three collapse. NO reader may branch on
 * `boardProject === null` to tell them apart; that distinction is not on the
 * wire and the fold is deliberate.
 */
export function boardHome(s: { project: string; boardProject?: string | null }): string {
  return s.boardProject ?? s.project;
}

/**
 * The repo label a renderer may show for a `ProjectRow.repo` cell — the ONE
 * place `state === 'named'` is asked of `ProjectRepoWire`, so the card row and
 * the session view cannot drift onto two different readings of the three
 * states. The slug on `named`; `null` for `absent`, `unmeasured` AND an absent
 * key (an older server). Three conditions, one render, and that fold is
 * deliberate: the label is the only affordance behind this field, and none of
 * the three is something the label can say. `absent` still means only "no
 * usable origin AT THE PATH THE SWEEP LOOKED AT" (the type's own leading
 * sentence, D-2923) — this function renders nothing for it and claims nothing.
 */
export function repoLabel(repo: ProjectRepoWire | undefined): string | null {
  return repo !== undefined && repo.state === 'named' ? repo.slug : null;
}

/** A persisted `sessions` array in today's shape, or null — one unrevivable
 *  session rejects the file, which both readers already handle as "no data". */
export function reviveFleetSessions(raw: unknown, unnamedSpawnWord: UnnamedSpawnWord = 'unrecognised'): FleetSession[] | null {
  if (!Array.isArray(raw)) return null;
  const out: FleetSession[] = [];
  for (const item of raw as unknown[]) {
    const session = reviveFleetSession(item, unnamedSpawnWord);
    if (session === null) return null;
    out.push(session);
  }
  return out;
}

/*
 * `reviveWsAudit` — same discipline as `reviveFleetSession` above, over
 * `ccd ws-audit`'s stdout rather than a persisted snapshot. The skew here is
 * not across time but across TRUST: `ccd` is a shell script a fleet host runs
 * an older or newer build of, so its JSON is exactly as untrusted as a
 * localStorage snapshot from a prior release — a field it forgot to print
 * must not read as `undefined` where the type promises `null`, and a field it
 * prints that this build's `WsAudit` no longer has must not survive a blind
 * `...(v as WsAudit)` spread (`server/src/wsaudit.ts`'s old `parseAudit` did
 * exactly that passthrough). `reviveWsAudit` returns a `WsAudit` LITERAL, so a
 * field added to the interface and forgotten here is a compile error, the
 * same guarantee `reviveFleetSession` gives `FleetSession`.
 *
 * Unlike `reviveFleetSession`, this function does NOT catch `MalformedSnapshot`
 * itself — it lets the throw travel. `parseAudit` is the one boundary that
 * turns "could not revive" into its existing null-return contract (which the
 * audit route already reads as a 502), so catching twice would just be two
 * places agreeing to do the same thing.
 */

/** `string[] | null` — absent/null → null; present must be an array of
 *  strings. Same shape as `pr.checkNames` above, used here for `WsAudit`'s
 *  `dirty` and `sensitive`: both are unmeasured-as-null, never unmeasured-as-
 *  `[]` (see `WsAudit`'s own docstring on the class). */
const optStrArray = (o: RawObj, k: string): string[] | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v) || (v as unknown[]).some((x) => typeof x !== 'string')) {
    throw new MalformedSnapshot(k);
  }
  return v as string[];
};

type IgnoredEntry = { path: string; bytes: number; sensitive: boolean };
const reviveIgnoredEntry = (raw: unknown, at: string): IgnoredEntry => {
  const o = asObj(raw, at);
  return { path: reqStr(o, 'path'), bytes: reqNum(o, 'bytes'), sensitive: reqBool(o, 'sensitive') };
};
/** `WsAudit.ignored` — `null` is unmeasured, `[]` is measured-and-empty,
 *  identical rule to `optStrArray` above, one rung richer (an array of
 *  objects rather than of strings). */
const optIgnoredArray = (o: RawObj, k: string): IgnoredEntry[] | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new MalformedSnapshot(k);
  return (v as unknown[]).map((item, i) => reviveIgnoredEntry(item, `${k}[${i}]`));
};

type ClipEntry = { name: string; bytes: number | null };
const reviveClipEntry = (raw: unknown, at: string): ClipEntry => {
  const o = asObj(raw, at);
  return { name: reqStr(o, 'name'), bytes: optNum(o, 'bytes') };
};
/** `WsAudit.clips` — the array itself is `| null` (unmeasured vs. measured
 *  empty), and each entry's `bytes` is separately `| null` (an unreadable
 *  clip within a directory that WAS enumerated). Two independent nulls,
 *  two independent reasons — see the field's own docstring on `WsAudit`. */
const optClipArray = (o: RawObj, k: string): ClipEntry[] | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new MalformedSnapshot(k);
  return (v as unknown[]).map((item, i) => reviveClipEntry(item, `${k}[${i}]`));
};

/** `WsAuditChild` — a registered child's `dirty`/`branch`/`headOid`/`busy`
 *  are all independently nullable per-field (a stray carries all four null),
 *  while `path` and `stray` are always present. */
const reviveChild = (raw: unknown, at: string): WsAuditChild => {
  const o = asObj(raw, at);
  return {
    path: reqStr(o, 'path'),
    branch: optStr(o, 'branch'),
    headOid: optStr(o, 'headOid'),
    dirty: optNum(o, 'dirty'),
    busy: optStr(o, 'busy'),
    stray: reqBool(o, 'stray'),
  };
};
/** `WsAudit.children` — `null` is Phase A refusing before the independent
 *  child walk ever ran, `[]` is the walk running and finding nothing. Same
 *  class as `optIgnoredArray`/`optClipArray` above; see the field's own
 *  docstring on `WsAudit` for why the two must never be conflated. */
const optChildArray = (o: RawObj, k: string): WsAuditChild[] | null => {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new MalformedSnapshot(k);
  return (v as unknown[]).map((item, i) => reviveChild(item, `${k}[${i}]`));
};

type AuditPr = { number: number | null; url: string; mergeCommit: string; headRefOid: string };
/** `WsAudit.pr` — unlike `PrState` (the fleet-header PR summary), this object
 *  is REQUIRED: `cmd_ws_audit` always prints it, with `url`/`mergeCommit`/
 *  `headRefOid` as empty strings when there is no bound PR, never as an
 *  absent key or a null object. */
const reviveAuditPr = (raw: unknown): AuditPr => {
  const o = asObj(raw, 'pr');
  return {
    number: optNum(o, 'number'),
    url: reqStr(o, 'url'),
    mergeCommit: reqStr(o, 'mergeCommit'),
    headRefOid: reqStr(o, 'headRefOid'),
  };
};

const PROOFS: readonly string[] = ['ancestor', 'tree', 'patch-id', 'cherry', 'contained', 'train'];
type AuditMerge = { proof: 'ancestor' | 'tree' | 'patch-id' | 'cherry' | 'contained' | 'train' | null; fetchedAt: number | null };
/** `WsAudit.merge` — `proof` is a closed vocabulary (the four ways
 *  `_pr_state_one` can corroborate a merge, plus `contained` — the reap
 *  ladder's never-pushed-nothing-unique rung — and `train`, its rung for
 *  a PR closed as landed in a merge train), validated the same way
 *  `isPrPhase`/`isPrReason` validate theirs: cast the CONSTANT, never the
 *  input. `fetchedAt` is `null` until Phase C actually fetched — the field's
 *  own docstring on `WsAudit` is why `0` cannot stand in for that. */
const reviveMerge = (raw: unknown): AuditMerge => {
  const o = asObj(raw, 'merge');
  const proofRaw = optStr(o, 'proof');
  if (proofRaw !== null && !PROOFS.includes(proofRaw)) throw new MalformedSnapshot('merge.proof');
  return { proof: proofRaw as AuditMerge['proof'], fetchedAt: optNum(o, 'fetchedAt') };
};

/** `ccd ws-audit --session <id>`'s stdout, already `JSON.parse`d, plus the
 *  server-computed `sentence` — to a `WsAudit` literal, or throws
 *  `MalformedSnapshot`. See the block comment above for why this does not
 *  catch its own throw. */
export function reviveWsAudit(v: unknown, sentence: string): WsAudit {
  const o = asObj(v, 'audit');
  const token = optStr(o, 'token');
  const unitRaw = optStr(o, 'unit');
  if (unitRaw !== null && !isWsAuditUnit(unitRaw)) throw new MalformedSnapshot('unit');

  return {
    id: reqStr(o, 'id'),
    branch: reqStr(o, 'branch'),
    // optStr, NOT reqStr, for the reason the `alive`/`started` block below
    // states in full: an older ccd on the fleet host omits both, and a required
    // read would throw away the whole sheet rather than one note.
    registryBranch: optStr(o, 'registryBranch'),
    drift: optStr(o, 'drift'),
    base: reqStr(o, 'base'),
    workdir: reqStr(o, 'workdir'),
    project: reqStr(o, 'project'),
    repo: reqStr(o, 'repo'),
    exists: reqBool(o, 'exists'),
    headMatchesRegistry: reqBool(o, 'headMatchesRegistry'),
    reaping: optReapCrumb(o, 'reaping'),
    // optBool/optStr, NOT reqBool — DELIBERATE, and decided beside the writer.
    // An older ccd on the fleet host omits all three; reqBool would throw and
    // the whole sheet would render nothing, against a rolled-back ccd or a
    // second fleet host. `false`/`null` say "we could not see a session",
    // which is what a build that cannot answer means.
    alive: optBool(o, 'alive', false),
    started: optBool(o, 'started', false),
    unit: unitRaw,
    dirty: optStrArray(o, 'dirty'),
    ignored: optIgnoredArray(o, 'ignored'),
    ignoredCount: optNum(o, 'ignoredCount'),
    ignoredBytes: optNum(o, 'ignoredBytes'),
    sensitive: optStrArray(o, 'sensitive'),
    sensitiveFiltered: optNum(o, 'sensitiveFiltered'),
    clips: optClipArray(o, 'clips'),
    stashes: optNum(o, 'stashes'),
    worktreeBytes: optNum(o, 'worktreeBytes'),
    commitsAheadOfBase: optNum(o, 'commitsAheadOfBase'),
    pr: reviveAuditPr(o['pr']),
    merge: reviveMerge(o['merge']),
    transcript: reqStr(o, 'transcript'),
    children: optChildArray(o, 'children'),
    verdict: reqStr(o, 'verdict'),
    detail: reqStr(o, 'detail'),
    ...(token !== null ? { token } : {}),
    sentence,
  };
}

/** `/api/fleet/health` — degraded-mode signal for the remote fleet host.
 *  `mode: 'local'` is always `{connected: true, downSince: null}` — there is
 *  no separate fleet host to lose. */
export interface FleetHealth {
  mode: 'local' | 'remote';
  connected: boolean;
  downSince: number | null;   // epoch ms since the agent connection dropped
  /**
   * Whether the fleet host's installed roster projection matches the one this
   * server's roster produces (`rosterAgreement`, server/src/fleetstate.ts).
   *
   * `'unknown'` is a real answer and not a null in disguise: local mode has no
   * second box, and an older agent does not report a digest. A reader must
   * render `'divergent'` and stay silent on `'unknown'` — treating the two
   * alike would warn on every deploy of an older agent, and a warning that
   * fires when nothing is wrong stops being read.
   *
   * Optional so an older SERVER's response still parses here — same
   * absence-permits rule the rest of the wire follows. Absent reads as
   * `'unknown'`.
   */
  roster?: 'agreed' | 'divergent' | 'unknown';
  /**
   * Whether the two boxes are running the same BUILD (`buildAgreement`,
   * server/src/fleetstate.ts, which re-exports the union declared just below
   * rather than restating it, so there is one vocabulary and not a wire copy).
   *
   * Same three-state rule as `roster`, for the same reason and with a different
   * remedy: `'skewed'` means deploy the lagging box, agent-first; `'unknown'`
   * means nobody could tell, and a reader must stay silent on it.
   *
   * Optional for the same absence-permits reason `roster` is — an older
   * server's response omits it, and absent reads as `'unknown'`.
   */
  build?: BuildAgreement;
  /*
   * There is no `builds` here. The `{own, fleet}` pair of stamps this field once carried beside `build` was derived
   * from the node inventory (design 2026-09-20 §14) and read by no shipped reader once the console moved onto
   * `NodeWire[]`; wave 33 retired it from the wire. `build` above stays the decision, and the inventory
   * (`GET /api/updates`) is where a reader finds which versions are involved.
   */
  /**
   * Whether the fleet host's deployed `ccd` HONOURS project pools — the verb
   * `ccd project-pool` present in its `caps` list (account pools, spec §5.11).
   * One `ccd` inode ships the verb and every reader, so the verb's presence IS
   * the evidence that placement, the auto-swapper and the manual verbs apply
   * the rule.
   *
   * Same three-state rule as `roster` and `build`, with its own remedy:
   * `'unavailable'` means tags will DISPLAY and nothing on the fleet will
   * enforce them — redeploy the agent lane; `'unknown'` means nobody could
   * tell, and a reader must stay SILENT on it (the banner arms on
   * `'unavailable'` only).
   *
   * Optional for the same absence-permits reason the two above are.
   */
  projectPools?: PoolsEnforcement;
  /**
   * The lifecycle journal mirror (build 9). Optional for the same
   * absence-permits reason `roster` and `build` are — an older server's
   * response omits it, and a reader must treat an absent block as
   * `state: 'unknown'`, never as `'ok'` and never as an empty history.
   */
  lifecycle?: LifecycleHealth;
  /**
   * The delegation broker's report-only observation health (wave 3, Task 13): the seven-day rolling UTC session-hour window of
   * spool intervals, the stage gate it decides, the breaker and the pass's verdict counts. Optional for the same absence-permits
   * reason `roster` and `lifecycle` are: an older server omits it, and a reader must treat an absent block as UNKNOWN, never as
   * healthy and never as zero. A present block can itself say `unmeasured` (`stageGate`), which is a measurement, not an absence.
   * Wave 3 adds no fleet frame and no PWA state; nothing renders it yet.
   */
  delegation?: DelegationObservationHealth;
  /**
   * The ranked total of bytes archived workspaces hold, each with the expiry lane's latest verdict (D-5943,
   * `ArchivedHeld`). Optional for the same absence-permits reason the blocks above are: absent until the lane's first
   * pass, and on a server with no watcher or no coordination database; absent reads as UNKNOWN, never as nothing held.
   * Read it through `readArchivedHeld` alone. No PWA surface renders it yet (the PWA epic's, under the UI rule).
   */
  archivedHeld?: ArchivedHeld;
  /**
   * The console's own timers (console speed S1): the tick's phases, the link's round trips, the event-loop delay and the
   * slowest routes. Optional like the blocks above: absent when the server runs no recorder, and a reader treats that as
   * unmeasured, never as fast.
   */
  perf?: PerfHealth;
}

/**
 * The two boxes' builds: same commit, different commits, or no evidence.
 *
 * DECLARED HERE, in L0, rather than beside `buildAgreement` in
 * `server/src/fleetstate.ts` where the function lives, for the one reason that
 * settles it: `FleetHealth` above is the wire shape, this file imports nothing
 * and is imported by everything, and `shared/` may not import `server/src`. The
 * alternative — the union spelled out inline on `FleetHealth.build` and again
 * as a `type` in `fleetstate.ts` — is what `roster` did, and it is two
 * declarations of one vocabulary that a third state would have to be added to
 * twice. `fleetstate.ts` re-exports this name so the decision function still
 * answers in the type its own module names (the same re-export shape
 * `server/src/buildinfo.ts` uses for `BuildInfo`).
 *
 * `'skewed'` and not `'divergent'`: `roster` already owns that word for a
 * different disagreement between the same two boxes, and a reader looking at
 * `{roster: 'divergent', build: 'divergent'}` should be able to tell which
 * sentence it is reading.
 */
export type BuildAgreement = 'agreed' | 'skewed' | 'unknown';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const BUILD_AGREEMENT_MAP: Record<BuildAgreement, true> = { agreed: true, skewed: true, unknown: true };
export const BUILD_AGREEMENTS: readonly BuildAgreement[] = Object.keys(BUILD_AGREEMENT_MAP) as BuildAgreement[];

/* ---------------------------------------------------------------------------
 * The lifecycle JOURNAL's MIRROR — build 9's provenance record, server side.
 *
 * DISAMBIGUATION, said out loud because the name is already taken twice in
 * this file: `SessionLifecycle`/`sessionLifecycle()` classify why a REGISTRY
 * ROW is not alive, and `LifecycleField`/`LifecycleInput` are that ladder's
 * inputs. NOTHING below is related to them. These types describe
 * `$REG/.lifecycle/journal-<epochNs>.ndjson` — an append-only file `_reg_purge`
 * cannot reach — and its mirror in `coord.db`.
 *
 * `LifecycleEvent`, `MirroredLifecycleEvent` and `LC_OUTCOME_UNKNOWN` already
 * live above (wave 1, Task 4) — not restated here, so there is one home for
 * each rather than a second copy under this banner.
 * ------------------------------------------------------------------------- */

/** Why the mirror could not read bytes it knows existed. RECORDED, never
 *  silently skipped (spec D6): a byte we saw and could not model is a
 *  different fact from a byte that was never there.
 *
 *  `rotated-away` — a generation stopped being listed while undrained.
 *  `shrank` — an immutably-named generation got smaller, i.e. a truncation;
 *             the cursor resets to 0 and the whole file is re-read, and `uid`
 *             dedupes what comes back. Only genuinely-lost bytes are lost.
 *  `unknown` — the we-do-not-know member. `lifecycle_gaps.reason` IS a column
 *             read back, so a token a newer build wrote lands here rather than
 *             being switched on and rendered as nothing. It is also what a
 *             name that LOOKS like a generation but cannot be ORDERED gets
 *             (`looksLikeGenerationFile` true, `parseLifecycleGeneration`
 *             null) — the mirror saw a file it could not place in the
 *             sequence, which is a hole and not an absence. */
export type LifecycleGapReason = 'rotated-away' | 'shrank' | 'unknown';
const LIFECYCLE_GAP_REASON_MAP: Record<LifecycleGapReason, true> = {
  'rotated-away': true, shrank: true, unknown: true,
};
export const LIFECYCLE_GAP_REASONS: readonly LifecycleGapReason[] =
  Object.keys(LIFECYCLE_GAP_REASON_MAP) as LifecycleGapReason[];
/** The only way to narrow an untrusted string to a `LifecycleGapReason` — the
 *  CONSTANT is cast, never the input, exactly as `isDivergenceKind` above. */
export function isLifecycleGapReason(v: unknown): v is LifecycleGapReason {
  return typeof v === 'string' && (LIFECYCLE_GAP_REASONS as readonly string[]).includes(v);
}

/** One recorded hole in the mirror. `lostFrom`/`lostTo` are BYTE offsets in
 *  the named generation and are `null` together when the range could not be
 *  bounded — never 0, which would claim a measured empty loss. */
export interface LifecycleGap {
  readonly at: number;
  readonly gen: string;
  readonly reason: LifecycleGapReason;
  /** One actionable line. DISPLAY-ONLY — nothing parses it back. */
  readonly detail: string;
  readonly lostFrom: number | null;
  readonly lostTo: number | null;
}

/**
 * Whether the journal is being mirrored, and it is FOUR states rather than a
 * boolean for the reason `roster`/`build` above are three: a second
 * disagreement between the same two boxes gets its own word.
 *
 *   `ok`          — a sweep succeeded recently.
 *   `stale`       — no sweep has succeeded inside the staleness window. A
 *                   silently-stopped mirror must be distinguishable from a
 *                   quiet fleet, which is the whole point of reporting it.
 *   `unavailable` — the fleet host's ccd advertised its caps and
 *                   `lifecycle-v1` was NOT among them. A MEASURED ABSENCE,
 *                   never an empty history.
 *   `unknown`     — nothing has been measured (no caps evidence yet, or no
 *                   sweep has run). Not `ok`, and not `unavailable` either.
 */
export type LifecycleHealthState = 'ok' | 'stale' | 'unavailable' | 'unknown';
const LIFECYCLE_HEALTH_STATE_MAP: Record<LifecycleHealthState, true> = {
  ok: true, stale: true, unavailable: true, unknown: true,
};
export const LIFECYCLE_HEALTH_STATES: readonly LifecycleHealthState[] =
  Object.keys(LIFECYCLE_HEALTH_STATE_MAP) as LifecycleHealthState[];
export function isLifecycleHealthState(v: unknown): v is LifecycleHealthState {
  return typeof v === 'string' && (LIFECYCLE_HEALTH_STATES as readonly string[]).includes(v);
}

/** The `/api/fleet/health` block. `horizon`/`newestAt` are CCD's clock (event
 *  times); `lastOk` is THE SERVER'S (when a sweep last succeeded) — two clocks,
 *  two fields, never one. `writeErrors` is `$REG/.lifecycle/errors` as last
 *  measured: `null` = never measured, `0` = measured zero. */
export interface LifecycleHealth {
  readonly state: LifecycleHealthState;
  readonly newestAt: number | null;
  /** The oldest event still mirrored — the reconstruction window's floor
   *  (spec D8: `LC_TOTAL_MAX_BYTES` is roughly one year). Beyond it the mirror
   *  holds history the file no longer does. */
  readonly horizon: number | null;
  readonly rows: number;
  readonly generations: number;
  readonly gaps: number;
  readonly writeErrors: number | null;
  readonly lastOk: number | null;
}

/** `GET /api/lifecycle` — one session's past tense, oldest-first. `gaps` rides
 *  alongside the events deliberately: a timeline with a hole in it must say so
 *  in the same answer, not in a second call nobody makes. */
export interface LifecycleQueryResult {
  readonly events: readonly MirroredLifecycleEvent[];
  readonly gaps: readonly LifecycleGap[];
}

/**
 * "An account" (the operator's word) and "a wrapper" (ccd's word) are the same
 * concept — a `CLAUDE_CONFIG_DIR`-scoped Claude Code identity a session runs
 * under. This alias is the whole of what that concept still is IN THE TYPE
 * SYSTEM, and its emptiness is the point of Stage 2a: the roster stopped being
 * source code.
 *
 * It used to be a five-member union (`'claude' | 'claude9' | 'claude-acme' |
 * 'gpt' | 'claude-lab0'`) beside an `ACCOUNTS: Record<Wrapper, AccountDef>`
 * literal in this file, from which every other enumeration was derived. That
 * literal was itself the fix for a worse defect — one concept hand-enumerated
 * in eight places across three languages, no two of them the same set. A
 * missing entry in the first of those killed chat for six of `claude-lab0`'s
 * 24 sessions, silently, for the account's entire life (`resolve()` in
 * `sessionws.ts` returned null; the client only ever saw "unknown session",
 * indistinguishable from a reaped one). A hand-written, unordered prefix list
 * in the second attributed `claude-lab0-quiet-basin` to `claude`. Deriving
 * every list from one literal closed that class of bug: N=1.
 *
 * What one literal could NOT close is that it was still a compile-time fact.
 * Adding an account meant editing TypeScript, rebuilding, and redeploying to
 * every box; a box whose real accounts differed from the build's roster had no
 * way to say so. So the roster is now DATA: `~/.ccrc/accounts.json`, parsed and
 * validated by `shared/roster.ts`'s `parseRoster` (which refuses to boot on a
 * malformed one rather than degrading into a partial fleet), carried on
 * `CcrcConfig.roster` (`server/src/config.ts`), shipped to the PWA on
 * `GET /api/accounts` as `RosterWire[]`, and generated into bash for `ccd` as
 * `~/.ccrc/accounts.sh`. One roster, three languages, read at boot. N is still
 * 1; it just is not a literal any more.
 *
 * A wrapper is therefore a `string` here — and every boundary that receives one
 * already treated it as untrusted, because it always was: a
 * `SessionRecord.wrapper` is read off disk, an `AccountUsage.wrapper` is a
 * `.cc-limits/<name>.json` filename, and a swap target is whatever the server
 * last reported. The work the union used to do is all still done, as runtime
 * lookups against the roster:
 *
 *   `configDirFor(cfg, w)`   (server/src/config.ts) — `undefined` for an id the
 *                            roster does not have; THE one place a wrapper
 *                            becomes a directory
 *   `inRoster(roster, w)`    (shared/roster.ts) — the membership test
 *                            `isWrapper` used to be; `readLimits` uses it to
 *                            stop `autocompact-disabled`, a fleet-wide kill
 *                            switch that is not an account, from becoming a
 *                            phantom row on `GET /api/accounts`
 *   `roster.byIdLengthDesc`  (shared/roster.ts) — longest id first, so
 *                            `claude-lab0-quiet-basin` resolves to
 *                            `claude-lab0` rather than to the shorter `claude`
 *                            (`idHomeWrapper`, server/src/fleet.ts)
 *   `roster.homeAble`        — the accounts ccd's `_ws_least_loaded` may land a
 *                            new workspace on (`projectHome`, limits.ts)
 *   `rank()` in `GET /api/accounts` (server/src/server.ts) — roster declaration
 *                            order, with an unknown wrapper sorting LAST rather
 *                            than disappearing
 *
 * The alias survives its own union because it is documentation at a call site:
 * a `Wrapper` says which strings are meant where a bare `string` would not. It
 * narrows NOTHING — to the compiler it is `string` — so it must never be used
 * as though it did. That is exactly why `isWrapper(v): v is Wrapper` was
 * deleted rather than re-pointed at the roster: a predicate that narrows to
 * `string` reads like a guard while enforcing nothing, which is worse than no
 * guard at all.
 */
export type Wrapper = string;

/** One account's usage, read from telemetry (cc-limits) independent of whether a
 *  session is currently on it — so the display survives restarts/respawns/swaps.
 *  `ts` is epoch seconds of the last report. Telemetry is a byproduct of a
 *  session rendering its statusline, so an idle account simply stops reporting —
 *  which is why the rolledOver flags exist. */
export interface AccountUsage {
  wrapper: Wrapper;
  five: number | null;
  seven: number | null;
  ts: number | null;
  fiveResetAt: number | null;   // epoch seconds the 5h window resets
  sevenResetAt: number | null;  // epoch seconds the 7d window resets
  fiveRolledOver: boolean;      // the 5h window ended (lapsed resetAt, or an over-age sample); the 0 above is inferred, not measured
  /** Width of the 5h window in minutes, from the producer. `0` means the plan
   *  HAS NO 5h window — a different fact from "unmeasured", though both read as
   *  `five: null`. ADDITIVE and OPTIONAL: only a producer that knows the width
   *  states it, so a row that reports its 5h window keeps exactly the shape it
   *  has today, and an older client that has never heard of the key is
   *  unaffected. Codex lanes carry it from the backend; an Anthropic lane carries
   *  it once the statusline writer has seen a whole 5h window of its readings
   *  with no 5h figure (D-8120), and the Accounts screen then says "No 5-hour
   *  limit" in place of the 5h meter. */
  fiveWindowMinutes?: number;
  sevenRolledOver: boolean;     // the 7d window ended (lapsed resetAt, or an over-age sample); the 0 above is inferred, not measured
  disabled: boolean;            // ccd's kill-switch for this lane is on
  /** The fleet host's account-health probe measured this account's credential
   *  and it did not authenticate (`~/.cc-sessions/<wrapper>-authdead`).
   *
   *  ADDITIVE, and `FLEET_PROTO` is deliberately not bumped for it, on
   *  `RosterWire.hidden`'s exact terms. A reader must test `=== true` and never
   *  truthiness: a server built before this field omits it, and ABSENCE MEANS
   *  "not condemned", so an older payload keeps rendering every account exactly
   *  as it did. REQUIRED on this interface all the same, for `hidden`'s reason:
   *  the route builds its rows field by field and the compiler is the only
   *  thing that can catch a rebuild dropping one. */
  authDead: boolean;
}

/** The account a new workspace would land on, projected server-side.
 *
 *  The routing rule lives in ccd (`_ws_least_loaded`) and the server owns the
 *  only other copy — the PWA must never compute a third, which would drift
 *  from both. `score` is the account's pressure, max(5h%, 7d%), so headroom is
 *  `100 - score`. It can exceed the swap ceiling: the rule returns the least
 *  loaded account even when every account is pinned, and saying so before the
 *  tap is the entire point of showing it.
 *
 *  On the wire (`GET /api/accounts`'s `projected` field) this is
 *  `ProjectedHome | null`: `null` iff every home-able lane carries the
 *  `<wrapper>-disabled` marker, mirroring `_ws_least_loaded`'s own empty
 *  stdout for the same case — nothing is placeable, and naming an account
 *  anyway would be a display lying about what a tap would actually do. */
export interface ProjectedHome {
  wrapper: Wrapper;
  score: number;
}

/**
 * Where a new workspace for ONE PROJECT would land, once that project's pool
 * tag is applied (`GET /api/projects`'s `placement`). `ProjectedHome` above is
 * the same forecast for an UNTAGGED project and stays exactly what it was.
 *
 * THREE MEMBERS, and `unmeasurable` is a VALUE, not a null (spec §5.6): a
 * project whose tag could not be read has no forecast, and saying `none` there
 * would claim a measurement — "nothing can take this project" — that nobody
 * made. `none` carries the pool it was looking in (`null` for an untagged
 * project) so a renderer can say WHICH pool is empty without re-deriving it.
 */
export type ProjectPlacement =
  | { kind: 'projected'; wrapper: string; score: number }
  /** `class` rides this arm only when the request that produced it named one
   *  (`GET /api/projects?class=`) — the third meaning of `projectHome`'s own
   *  `null` (D-2854): every eligible lane MEASURED UNSERVABLE for that class,
   *  told apart on the wire from the untagged-pool and empty-pool `none`s an
   *  older caller already knows. Absent, not `undefined` written out, so an
   *  older reader that has never heard of a class sees exactly the shape it
   *  always has. */
  | { kind: 'none'; pool: string | null; class?: string }
  | { kind: 'unmeasurable' };

/**
 * One roster entry as the wire carries it — the PWA's entire view of an
 * account's identity, and deliberately NOT the parsed `AccountDef`
 * (`shared/roster.ts`). `configDirSuffix` and `exec` describe how the SERVER
 * launches an account; a browser has no use for them, and `exec.secretsFile` in
 * particular is a path into `~/.cc-secrets` with no reader on the other end.
 *
 * The lane-kind fields — `provider`, `kind`, `telemetry` and `managed` — come
 * from `RosterKindWire` (`shared/roster.ts`), derived once by `rosterKindOf`
 * (D-5517, D-5751): ADDITIVE and OPTIONAL, `FLEET_PROTO` not bumped, on
 * `hidden`'s terms. A server built before them omits all four, and an
 * undeclared lane omits `provider` and `kind`, so a reader treats absence as
 * "does not say" and shows no kind chip, never a defaulted one. Each is a
 * closed union or a boolean, so none can carry free text, and no
 * secret-bearing field rides this interface.
 *
 * `hue` is a colour NAME, never a colour value: `pwa/src/styles/tokens.css`
 * owns the actual colours and resolves each hue per theme, so shipping a hex
 * here would freeze one theme's palette into the wire.
 */
export interface RosterWire extends RosterKindWire, RosterFactsWire {
  id: Wrapper;
  /** Jargon-free, for a human — the one place a wrapper name is translated
   *  (plan: "Move to another account", never "swap wrapper"). */
  label: string;
  hue: Hue;
  /** Whether ccd's least-loaded picker may land a fresh session here. */
  homeAble: boolean;
  /** True when the roster declares this entry PLUMBING rather than an account —
   *  see `AccountDef.hidden` (`shared/roster.ts`) for what that means and why
   *  no predicate over the other fields can derive it.
   *
   *  ADDITIVE, and `FLEET_PROTO` is deliberately not bumped for it. A reader
   *  must test `=== true` and never truthiness: a server built before this
   *  field omits it, and ABSENCE MEANS "an account", so an older payload must
   *  keep rendering every entry exactly as it did. `rosterWrapperIds`
   *  (`pwa/src/lib/accounts.ts`) is the single reader that applies it. */
  hidden: boolean;
  /** The operator's pool for this account, or `null` for untagged — see
   *  `AccountDef.pool` (`shared/roster.ts`) for what a pool is and why an
   *  absent key, not a written `null`, is how the roster file says "untagged".
   *
   *  ADDITIVE, and `FLEET_PROTO` is deliberately not bumped for it, on
   *  `hidden`'s exact terms. A server built before this field omits it, and the
   *  PWA's SINGLE reader (`accountPool`, `pwa/src/lib/accounts.ts`, wave 4)
   *  MUST test `typeof v === 'string'` and answer `null` for anything else —
   *  so an older payload will read as untagged, which is the permissive
   *  direction. A reader that trusted the static type here would be trusting a
   *  cast: the offline snapshot's `isRosterWireLike` does not check this field,
   *  any more than it checks `hidden`.
   *
   *  REQUIRED on this interface even though it is optional in the roster FILE,
   *  for the reason `hidden` gives above: a handler that forgot to copy it
   *  would ship a wire on which every account looks untagged — on a fleet where
   *  pools are enforced, a phone offering swaps `ccd` will refuse — and the
   *  compiler is the only thing that can catch a field-by-field rebuild
   *  dropping one. */
  pool: string | null;
  /** The RESOLVED membership — central beats declared beats untagged (design
   *  §5.6), folded in SERVER-SIDE (account-pool-membership wave 1, T7-R2, D-3076).
   *  `pool` above is the declared carrier alone; this is what `POST
   *  /api/sessions`/`POST /api/sessions/:id/swap`'s `refusePool` pre-check
   *  actually decides from — a UI that computed its own crossing warning from
   *  `pool` (the declared field) would contradict the server the moment a
   *  central `pool_edges` row exists for this account. THE SERVER HOLDS BOTH
   *  CARRIERS; A READER SHOULD HOLD ONE — `resolvedAccountPool`
   *  (`server/src/poolrule.ts`) is the one function that folds the precedence,
   *  shared with `poolVerdict`'s own central-edge branch so the two can never
   *  disagree about what a central row means.
   *
   *  ADDITIVE, `FLEET_PROTO` not bumped, on `hidden`'s exact terms: OPTIONAL
   *  so an older server's payload (this field absent) still type-checks, and
   *  a reader falls back to the declared `pool` field only when this key is
   *  absent — never when its `state` merely disagrees with `pool`, which is
   *  the live, correct case this field exists to carry. */
  resolvedPool?: AccountPoolWire;
}

/**
 * `GET /api/accounts`, named once.
 *
 * This shape was restated by hand in three places — the handler's return
 * (`server/src/server.ts`), the PWA's fetch generic (`pwa/src/lib/api.ts`) and
 * the route test's cast (`server/test/accounts-route.test.ts`) — and this task
 * added a fourth field to it. Three hand-written copies is exactly the shape of
 * change where two get the new field and the third quietly drops it, with no
 * compiler anywhere to notice: the wire just loses the value. One interface,
 * three importers.
 */
export interface AccountsResponse {
  /** One row per account telemetry knows about (`.cc-limits/*.json`), plus any
   *  lane declared off — NOT one row per rostered account. */
  accounts: AccountUsage[];
  projected: ProjectedHome | null;
  /** Every account this box knows, in roster declaration order — including accounts nothing has measured yet, which
   *  `accounts` has no row for at all. This lets the PWA label and colour an account before any telemetry for it. */
  roster: RosterWire[];
  lanes?: Record<string, LaneWire>; // keyed by lane id, session verdict only (see `LaneWire`; D-5511, D-5517)
  connect?: AccountsConnect; // session verdict only, as `lanes` (see `AccountsConnect`)
  /** The age of the watcher's measurement this answer was served from, in ms; absent when it was read fresh. */
  ageMs?: number;
}

/** Wire shape of `/ws/fleet`, the single source of truth for both ends — it
 *  used to be a private type duplicated in `fleet.ts` and server.ts literals,
 *  the exact two-copies failure this file's own revival logic elsewhere
 *  documents. `hello` is the dormant protocol handshake (see `FLEET_PROTO`
 *  below): sent synchronously as the first frame, before the async `fleet`
 *  snapshot. `notice`'s shape is `Notice` (`server/src/bus.ts`) plus the
 *  discriminant — copy the server's literal exactly if that type ever grows a
 *  field; a tidier-looking union here that the server does not actually send
 *  is worse than an ugly one that matches. */
export type FleetMsg =
  | { type: 'hello'; proto: number; min: number }
  | { type: 'fleet'; sessions: FleetSession[] }
  | { type: 'notice'; message: string }
  /** Console speed S2: the socket's heartbeat, every `BEAT_MS` from a timer of its own. ADDITIVE, so no `FLEET_PROTO` bump: an older app drops an unknown frame type. */
  | { type: 'beat'; at: number }
  /** Build 7. ADDITIVE, so no FLEET_PROTO bump: an already-deployed PWA drops
   *  an unknown frame type silently (`pwa/src/stores/fleet.ts:54-73`), which is
   *  the one-way new-writer/old-reader rule this file states at :560-566. */
  | { type: 'runs'; runs: RunSummary[]; /** D-7334: see `RunSummary.lastMoveAt`. */ stallQuietMs?: number }
  /** Build 4, spec §4.2. Additive on the same terms as `runs` above. */
  | { type: 'coord'; coord: CoordStatus }
  /** §1.6's census. Additive on the same terms as `runs`/`coord` above — an
   *  already-deployed PWA drops an unknown frame type silently, so NO
   *  `FLEET_PROTO` bump. FLEET-LEVEL, not row-level: a divergence names a
   *  disagreement BETWEEN sources, so it cannot ride on a `FleetSession` — and
   *  keeping it off `FleetSession` is what keeps `reviveFleetSession` from
   *  becoming a second producer. */
  | { type: 'divergence'; divergences: Divergence[] }
  /** Account pools, spec §5.4.5. Additive on the same terms as
   *  `runs`/`coord`/`divergence` above — an already-deployed PWA drops an
   *  unknown frame type silently, so NO `FLEET_PROTO` bump. FLEET-LEVEL, not
   *  row-level: a project's tag is a fact about a PROJECT, so it cannot ride on
   *  a `FleetSession` — and keeping it off `FleetSession` is what keeps
   *  `reviveFleetSession` from becoming a second producer of it. The PWA
   *  derives a session's project pool from this frame by `s.project`. */
  | { type: 'pools'; pools: ProjectPoolsWire }
  /** Delegation broker wave 4 (spec §5.8). Additive on the same terms as `pools`: an already-deployed PWA drops an
   *  unknown frame type silently, so NO `FLEET_PROTO` bump. FLEET-LEVEL, never a `FleetSession` field, so
   *  `reviveFleetSession` stays the rows' only reviver. Sent only once the server holds a projection; `null` withdraws it. */
  | { type: 'delegation'; delegation: DelegationProjectionWire | null }
  /** Programme ledgers (plan PL4): what waits on the operator, whole (every programme's open and checking items,
   *  the Recently cleared trail and the goals). ADDITIVE, no `FLEET_PROTO` bump: an already-deployed PWA drops an unknown
   *  frame type silently. Sent on connect and again on every change a coordinator or the operator makes; FLEET-LEVEL, never
   *  a `FleetSession` field. Its payload type, `WaitingView`, is declared in `ledgers.ts`. */
  | { type: 'waiting'; waiting: WaitingView };

/**
 * What a registry MARKER file was measured to be. One type covers both markers
 * because they are one concept read one way: a name present or absent in the
 * single `readdir` the fleet lane already performs each tick.
 *
 * `unmeasurable` is not decoration and is not a third flavour of "no". The
 * registry directory can fail to list — and when it does, `dispatchRun` treats
 * that as a pause it cannot rule out and FAILS SHUT (`coord/dispatch.ts`). If
 * the wire could only say `clear`/`set`, the phone would render "running" for a
 * state the server would refuse to dispatch in. Not knowing is not `[]`.
 */
export type MarkerState = 'clear' | 'set' | 'unmeasurable';

const MARKER_STATES: readonly MarkerState[] = ['clear', 'set', 'unmeasurable'];

/** Use THIS, never `MARKER_STATES.includes(x as MarkerState)` — `isRunState`'s
 *  own rule, for its own reason (the array's element type would force a caller
 *  to assert the very thing it is asking). */
export function isMarkerState(v: unknown): v is MarkerState {
  return typeof v === 'string' && (MARKER_STATES as readonly string[]).includes(v);
}

/** The sweep's words for a marked child it keeps for a person (child-reclamation
 *  spec §5.9): standing answers, read from records rather than a failed read, that
 *  automatic reclamation never acts on while they stand. D-6639: `minting-run-absent` and
 *  `review-report-stale` (and the hold, which is no kept word) now LAPSE: the stale arm reclaims such a child once
 *  nothing has touched it for seven days and the operator has armed it. No word is removed; their sentences say when. Spelled ONCE, as the keys
 *  of a total table, and the runtime list is derived. The SERVER's sweep answers
 *  them and composes their sentences (`server/src/childReclaimSweep.ts`, which
 *  says what ends each). The PWA renders sentences and never switches on a word. */
export type ChildReclaimKeptWord =
  | 'coordinating' | 'minting-run-absent' | 'minting-run-postdates-child'
  | 'reviewed-run-absent' | 'not-a-workspace' | 'review-report-stale';
const CHILD_RECLAIM_KEPT_WORD_TABLE: Readonly<Record<ChildReclaimKeptWord, true>> = {
  coordinating: true, 'minting-run-absent': true, 'minting-run-postdates-child': true,
  'reviewed-run-absent': true, 'not-a-workspace': true, 'review-report-stale': true,  // D-5942
};
export const CHILD_RECLAIM_KEPT_WORDS: readonly ChildReclaimKeptWord[] =
  Object.keys(CHILD_RECLAIM_KEPT_WORD_TABLE) as ChildReclaimKeptWord[];
/** Use THIS, never `.includes(x as ChildReclaimKeptWord)`: `isRunState`'s rule. */
export function isChildReclaimKeptWord(v: unknown): v is ChildReclaimKeptWord {
  return typeof v === 'string' && (CHILD_RECLAIM_KEPT_WORDS as readonly string[]).includes(v);
}
/** One child inside a collapsed kept line (`kind: 'kept-many'`). */
export interface ChildReclaimKeptMember { readonly sessionId: string; readonly runId: number }

/** One entry of the fleet-level attention list (child-reclamation spec §5.9):
 *  a child that automatic reclamation has left standing, or one whose reclaim
 *  keeps failing. A REPORT, never a tap: nothing waits on it, and ignoring it
 *  costs disk rather than correctness. The four arms below and the five this file's foot declares (stuck, kept
 *  leaves, the collector's) are told apart by `kind`, save the three that share `kept-many`, which only `word` tells apart:
 *
 *  - `terminal`: a TERMINAL reclaim refusal left the child standing.
 *  - `failing`: the child's reclaim has kept FAILING past the defer ceiling,
 *    and is still retried, backing off in between. The run of failures is made
 *    of `failed` lines, plus `refused` lines whose token is a pre-lock token
 *    (`CHILD_RECLAIM_PRE_LOCK_TOKEN`, `server/src/childReclaimSweep.ts`): those are
 *    pre-lock dies that the server retries.
 *  - `kept`: one marked child the sweep keeps on purpose, named by a
 *    `ChildReclaimKeptWord`.
 *  - `kept-many`: one collapsed line for many children kept for the same word
 *    (a lost coordination database keeps every child at once).
 *
 *  `terminal` and `failing` are DERIVED from the lifecycle mirror by EVERY sweep pass (the latest `reclaim` event
 *  of any outcome in the id's current workspace generation is that refusal, or the last of that run of failures,
 *  and the registry row still exists), so a restart does not lose them. `kept` and a kept word's `kept-many` come
 *  from the sweep's last JUDGING pass over durable state: the registry listing, coord.db and the mirror. They are
 *  kept as they are, never erased, across a pass that judged nothing. The leaf arms (`leaf-kept`, and the `kept-many`
 *  whose `word` is `'leaf-kept'`) are re-derived from the mirror on every pass that clears the fail-shut try AND
 *  whose own kept-leaf read succeeds, a paused pass included; when that read fails, the last leaf items stand.
 *
 *  A child has at most one item. A `kept` item replaces a `failing` item for
 *  the same child. A child whose last judged verdict is `held` has no `failing`
 *  item; with no verdict recorded (a restart, or a pass that judged nothing)
 *  the failing arm lists it as before. A `terminal` item stands, and that
 *  child gets no kept item.
 *
 *  `sentence` is the SERVER's — a refusal's through `wsaudit.ts`'s one lookup,
 *  a failure's from the journal's own word for it, a kept word's from the
 *  sweep — and the PWA renders it and maps no token or word itself: several of
 *  `ws-reclaim`'s tokens share names with the audit's, and the two
 *  vocabularies are held disjoint server-side. On the three journal arms (`terminal`, `failing`, `stuck`) `token`
 *  is the refusal's or the failure's (empty when ccd journaled a failure with none) and rides beside it for a
 *  maintainer's grep, never for a renderer's
 *  switch. `runId` is the run the item's own evidence names, else null: the registry marker's minting run on
 *  `terminal`, `failing`, `stuck` and `kept` (never null on `kept`), the journal line's `meas.childOf` on
 *  `leaf-kept`, and the collect audit's `collect.witness.run` on `collect`; a box-wide `collect` line has none.
 *
 *  `at` (epoch ms) is ccd's clock alone, and only `terminal`, `failing`, `stuck` and `leaf-kept` carry it: a refusal's
 *  journal line, the first failure of the run that ccd placed, a stuck line's own, or a kept leaf's line, which is
 *  always ccd's dated `at` (the leaf read selects dated lines only). On `terminal` and `failing`, a child whose
 *  latest line carried no `at` cannot be placed and is not listed; `stuck` lists that child at `at: null`. The
 *  mirror's `ingestedAt` is the server's clock and is never read as an event time (D8, `server/src/coord/schema.ts`).
 *  A `kept` or `kept-many` item carries no time: a kept word's condition is durable and nothing this read holds
 *  dates it.
 *
 *  `kind` is ADDITIVE: an older server's items carry none, and the PWA's one
 *  reader reads such an item as it always did. A `kept-many` item has no
 *  `sessionId`, so an older PWA bundle's reader drops it under its own
 *  malformed-member rule. That is the accepted cost. */
export type ChildReclaimAttention =
  | { readonly kind: 'terminal'; readonly sessionId: string; readonly runId: number | null;
      readonly token: string; readonly sentence: string; readonly at: number }
  | { readonly kind: 'failing'; readonly sessionId: string; readonly runId: number | null;
      readonly token: string; readonly sentence: string; readonly at: number }
  | { readonly kind: 'kept'; readonly sessionId: string; readonly runId: number;
      readonly word: ChildReclaimKeptWord; readonly sentence: string }
  | { readonly kind: 'kept-many'; readonly word: ChildReclaimKeptWord;
      readonly members: readonly ChildReclaimKeptMember[]; readonly sentence: string } | ChildReclaimStuckAttention | ChildReclaimLeafKeptAttention | ChildReclaimLeafKeptMany | ChildReclaimCollectAttention | ChildReclaimCollectMany;

/** One ARCHIVED WORKSPACE the expiry lane reports (workspace lifecycle spec 2026-09-24 §5.3, wave 3b): one the lane
 *  WOULD clean up while it runs shadowed (`would-expire`), one held past its seven days (`held`), one a process keeps
 *  (`in-use`, after it has stood a few passes), one ccd refused for good (`refused`), one whose cleanup keeps failing
 *  (`failing`), and one whose fleet box cannot say when it expires (`no-evidence`). A REPORT, never a tap. NEVER
 *  child reclamation's: its own list, so wave 5's run chip cannot see it. `sentence` is the SERVER's — the pid, the
 *  command and the path of an `in-use` row among them — and the PWA renders it. `archivedAt` and `expiresAt` are
 *  epoch SECONDS, ccd's (`expiresAt` is ccd's own `archivedAt + WS_EXPIRE_AFTER_S`, null when the box did not say);
 *  `at` (epoch ms, the server's clock) is since when this report stands — kept in the lane's memory, so a restart
 *  rebuilds it on the passes that follow rather than reading it back. */
export interface ExpiryAttention {
  readonly sessionId: string;
  readonly kind: 'would-expire' | 'held' | 'in-use' | 'refused' | 'failing' | 'no-evidence' | 'kept';
  readonly sentence: string;
  readonly archivedAt: number;
  readonly expiresAt: number | null;
  readonly at: number;
}

/** The RANKED TOTAL of bytes ARCHIVED WORKSPACES hold (D-5943; spec 2026-10-20 §2.7, #120 folded into #318), each with
 *  the expiry lane's latest verdict for it — a READ MODEL, never a tap: it decides nothing and nothing acts on it. Composed
 *  by the lane once per pass (`rankArchivedHeld`, L1 `server/src/archivedExpiry.ts`), shadow and armed alike, and carried
 *  by `GET /api/fleet/health` as the optional `archivedHeld` block. It covers registry rows only.
 *   - `bytes` is ws-archive's own measure AT ARCHIVE TIME (`FleetSession.archivedBytes`); `null` is UNMEASURED — never 0 —
 *     counted in `unmeasured`, left out of `totalBytes` and ranked last.
 *   - `rows` are ranked by bytes, descending, ties by `sessionId`.
 *   - `kind` is the family of the lane's latest word, `verdict` the word itself (D-6026): the standing report's
 *     (`ExpiryAttention.kind`, a refusal's token as its word), else the last act's answer (`deferred` with its reason,
 *     `refused` with its token, …), else `learned`/`expiry-known` (the audit taught the instant, nothing asked yet), else
 *     `not-yet-audited` for both. Read them as text: the vocabulary is the lane's and grows with it. */
export interface ArchivedHeldRow {
  readonly sessionId: string;
  readonly bytes: number | null;
  readonly verdict: string;
  readonly kind: string;
}
export interface ArchivedHeld {
  readonly totalBytes: number;
  readonly unmeasured: number;
  readonly rows: readonly ArchivedHeldRow[];
}

/** THE ONE READER of `FleetHealth.archivedHeld` (D-5943): the block, or `null` — absent (an older server, or a lane that
 *  has not passed yet) or malformed alike, and `null` reads as UNKNOWN, never as nothing held. */
export function readArchivedHeld(health: unknown): ArchivedHeld | null {
  if (typeof health !== 'object' || health === null) return null;
  const v = (health as Record<string, unknown>)['archivedHeld'];
  if (v === undefined || v === null) return null;
  try {
    const o = asObj(v, 'archivedHeld');
    const rowsRaw = o['rows'];
    if (!Array.isArray(rowsRaw)) return null;
    const rows = rowsRaw.map((r, i): ArchivedHeldRow => {
      const x = asObj(r, `archivedHeld.rows[${i}]`);
      return { sessionId: reqStr(x, 'sessionId'), bytes: optNum(x, 'bytes'), verdict: reqStr(x, 'verdict'), kind: reqStr(x, 'kind') };
    });
    return { totalBytes: reqNum(o, 'totalBytes'), unmeasured: reqNum(o, 'unmeasured'), rows };
  } catch (err) {
    if (err instanceof MalformedSnapshot) return null;
    throw err;
  }
}

/** One report of the DEAD-COORDINATOR lane (workspace lifecycle spec 2026-09-24 §5.4, wave 4): a claimant it WOULD end
 *  the programme of while it runs shadowed (`would-end`), one it cannot tell crashed from put down on purpose
 *  (`unmeasured`), one whose runs the abandon arm could not move (`stuck`), and the circuit breaker (`breaker`, naming
 *  every claimant it holds). A REPORT, never a tap: the doors that act are the ones that already exist — revive,
 *  reclaim, abandon. NEVER the child or expiry lane's list. `sentence` is the SERVER's; `at` (epoch ms, the server's
 *  clock) is since when it stands, kept in the lane's memory and rebuilt on the passes after a restart. */
export interface DeadCoordinatorAttention {
  readonly kind: 'would-end' | 'unmeasured' | 'stuck' | 'breaker';
  readonly claimants: readonly string[];
  readonly sentence: string;
  readonly at: number;
}

/** The words ccd's rows rung names a holding row with (cleanup un-wedge R2, spec 2026-11-04 §4.2): one per bucket of
 *  `_ws_reclaim_workdir_shared` that is another row's fault, in the spec's table order, which is also the order a row
 *  named with two words is listed under (the first). `bucket` is that bucket's name in `ccd/ccd`, for the reader of
 *  either side. The child's own buckets are not another row's fault and have no word. */
export const HELD_BY_WORD_TABLE = {
  'gone-unrecorded': { bucket: 'unres' },
  'not-plain': { bucket: 'unplaced' },
  'under-proc': { bucket: 'unproc' },
  'workdir-unreadable': { bucket: 'unread' },
  'entry-pending': { bucket: 'unpend' },
  'entry-unmeasured': { bucket: 'unfield' },
  'entry-moved': { bucket: 'unrec' },
} as const;
export type HeldByWord = keyof typeof HELD_BY_WORD_TABLE;
export const HELD_BY_WORDS = Object.keys(HELD_BY_WORD_TABLE) as HeldByWord[];

/** What a holding row's one control does when the operator taps it and confirms (R2, the operator's ruling of
 *  2026-11-06): `forget` removes a dead non-workspace row through the existing forget door, and `recheck` changes
 *  nothing and reads the line again. Decided by the server (`cleanupHeldByAct`, L1), never by the console. */
export type CleanupHeldByAct = 'forget' | 'recheck';
const CLEANUP_HELD_BY_ACT_MAP: Record<CleanupHeldByAct, true> = { forget: true, recheck: true };
export const CLEANUP_HELD_BY_ACTS = Object.keys(CLEANUP_HELD_BY_ACT_MAP) as CleanupHeldByAct[];

/** One registry row that holds the cleanup (R2): its id, ccd's word for why, the server's sentence (what to do about
 *  it), how many children, archived rows and temp roots it holds per lane, and what its control does. One item per
 *  row, however many lanes and subjects it holds. */
export interface CleanupHeldByItem {
  readonly rowId: string;
  readonly word: HeldByWord;
  readonly sentence: string;
  readonly holds: { readonly reclaim: number; readonly expire: number; readonly collect: number };
  readonly act: CleanupHeldByAct;
}

/** The three markers the coordination lane is governed by, read together
 *  because they come from one listing: `coordinator-paused` (spec §4.2 — the
 *  one file that stops a program mid-flight), `mail-disabled` (the injection
 *  kill-switch `sweepMail` already gates on) and `reclaim-paused`
 *  (child-reclamation §5.8 — the one file that stops automatic reclamation).
 *  Plus the reclaim attention list, which rides this frame because it is
 *  shown in the same banner row as the reclaim switch.
 *
 *  ADDITIVE on the wire (no `FLEET_PROTO` bump): a frame from a server that
 *  predates `reclaim`/`childReclaimAttention` omits both, a server older than
 *  wave 6 omits `childReclaimDoneAt`, and the PWA's ONE reader per field
 *  (`pwa/src/fleet/childReclaimWords.ts`) renders exactly what it rendered
 *  before. */
export interface CoordStatus {
  pause: MarkerState;
  mail: MarkerState;
  reclaim: MarkerState;
  childReclaimAttention: readonly ChildReclaimAttention[];
  /** Child-reclamation wave 6 (spec §5.9): the `at` (ccd's clock, epoch ms)
   *  of the newest `reclaim`/`done` journal row the server's mirror has
   *  COMMITTED. It is a trigger and nothing renders it: the board re-reads its
   *  archive once each time this value CHANGES while a finished row's reclaim
   *  chip is unsettled, because the vanish re-read races the journal.
   *
   *  OPTIONAL, ADDITIVE, absence permits. It is OMITTED, never null, while
   *  the server has committed none, which is always the case right after a
   *  restart because the value lives in memory and only ever rises. A server
   *  older than this field omits it too. The PWA's ONE reader is
   *  `childReclaimDoneAtOf` (`pwa/src/fleet/childReclaimWords.ts`). */
  childReclaimDoneAt?: number;
  /** The expiry lane's own list (wave 3b). OPTIONAL on the wire: an older server omits it, and the PWA's one reader
   *  (`pwa/src/fleet/expiryWords.ts`) reads absence as no items. */
  expiryAttention?: readonly ExpiryAttention[];
  /** The dead-coordinator lane's own list (wave 4). OPTIONAL on the wire: an older server omits it, and the PWA's one
   *  reader (`pwa/src/fleet/deadCoordinatorWords.ts`) reads absence as no items. */
  deadCoordinatorAttention?: readonly DeadCoordinatorAttention[];
  /** D-7902: `$REG/pane-scope-stop-live`, the switch that arms a deliberate stop's pane-scope stop, as the listing that
   *  built this frame reads it (`unmeasurable` when the registry could not be listed). OPTIONAL on the wire: an older
   *  server omits it, and the PWA's one reader (`paneScopeStopMarker`, `pwa/src/fleet/paneScopeStopWords.ts`) reads
   *  absence as a server that does not offer the switch. */
  paneScopeStop?: MarkerState;
  /** Cleanup un-wedge R2: the registry rows that hold the cleanup, one item per row (`cleanupHeldBy`, L1). OPTIONAL
   *  on the wire: an older server omits it, and the PWA's one reader (`heldByRowsOf`,
   *  `pwa/src/fleet/heldByRowsWords.ts`) reads absence as no items. */
  cleanupHeldBy?: readonly CleanupHeldByItem[];
}

/** A `/`-command the composer can autocomplete. `insert` is what gets typed
 *  (with a trailing space so arguments follow naturally). */
export interface SlashCommand {
  name: string;                 // e.g. "compact" or "superpowers:brainstorming"
  desc: string;
  kind: 'builtin' | 'skill';
}

/** D-2228 — WHO WROTE A `system` ROW. Claude Code's `--resume` writes a META
 *  user "Continue from where you left off." and pads it with a synthetic
 *  assistant "No response requested." (`message.model === '<synthetic>'`);
 *  without CLAUDE_CODE_RESUME_INTERRUPTED_TURN it submits nothing. Rendered as
 *  a user bubble and a reply, that stall read as "someone sent resume and it
 *  was ignored" (the 2026-09-09 clip). Additive, optional: an older reader
 *  ignores it, an older writer omits it.
 *  'limit' — the assistant row Claude Code appends on a 429
 *  (`isApiErrorMessage:true, error:"rate_limit"`; D-2365).
 *  'idle-compact' — Claude Code's notice after an idle compaction that
 *  started no turn (D-5371).
 *  'idle-compact-nudge' — the server's own "continue" prompt, typed once after
 *  an idle compaction left a fresh open task list (D-5373). A plain user row
 *  whose whole text is `IDLE_COMPACT_NUDGE_PROMPT`, shown as a pill so the
 *  operator sees why a turn started. */
export type SystemOrigin = 'resume-prompt' | 'no-response' | 'limit' | 'idle-compact' | 'idle-compact-nudge';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const SYSTEM_ORIGIN_MAP: Record<SystemOrigin, true> = {
  'resume-prompt': true, 'no-response': true, limit: true, 'idle-compact': true, 'idle-compact-nudge': true,
};
export const SYSTEM_ORIGINS: readonly SystemOrigin[] = Object.keys(SYSTEM_ORIGIN_MAP) as SystemOrigin[];

/** `stale-task-strip` (D-5372): a task list whose newest file is older than
 *  this is a plan left open, not running work — the strip says "N open" and
 *  "Plan · untouched <age>" rather than "N running". Claude Code rewrites a task
 *  file on every status change, so a live plan is seconds or minutes old; 6 h
 *  outlasts any one turn measured. */
export const TASKS_STALE_MS = 6 * 60 * 60 * 1000;
/** `idle-compact-marker` (D-5371): the notice Claude Code writes after its
 *  idle ("sleep") compaction — a `type:"system"`, `subtype:"informational"`
 *  row whose TOP-LEVEL `content` starts with this sentence (Claude Code
 *  2.1.302, `igs`, appended by the idle host's own compact callback, outside
 *  any turn), followed by "turn off with "idleCompaction": false in
 *  settings.json". That compaction runs on a turn that had already ended and
 *  starts none, so the row is what says the session is waiting for the
 *  operator rather than stalled (110 of 111 measured post-compaction
 *  "stalls", 2026-10-17). Deliberately NOT "Compacted after an hour idle"
 *  (`ags`): Claude Code yields that one inside the query loop when the
 *  operator returns (compact_on_return), so it lands inside a turn the
 *  operator just started and stays dropped as before. The parser matches the
 *  prefix; a reworded notice degrades to today's drop, never to a false pill. */
export const IDLE_COMPACT_NOTICE_PREFIXES = [
  'Compacted while idle',
] as const;
/** `idle-compact-nudge` (D-5373) and the resume prompt's prefix: declared once, in `INJECTED_PROMPTS`' module, the list of
 *  every fixed string ccrc types into a pane (Overlord W1, the vocabulary piece); their doc comments moved with them. */
import { IDLE_COMPACT_NUDGE_PROMPT, RESUME_PROMPT_PREFIX } from './injected-prompts.mjs';
export { IDLE_COMPACT_NUDGE_PROMPT, RESUME_PROMPT_PREFIX };
/** D-8267 (the operator's ruling of 2026-11-11): the fixed estimate of when Claude Code's idle compaction runs, kept as the fallback:
 *  about 55 minutes after the turn ended (`end_turn`, Stop fired), the D-5371 measurement (110 of 111). */
export const IDLE_COMPACT_ESTIMATE_MS = 55 * 60_000;
/** What a prediction rests on: the prompt cache's recorded expiry, or the fixed estimate. */
export type IdleCompactBasis = 'cache-expiry' | 'estimate';
/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const IDLE_COMPACT_BASIS_MAP: Record<IdleCompactBasis, true> = { 'cache-expiry': true, estimate: true };
export const IDLE_COMPACT_BASES: readonly IdleCompactBasis[] = Object.keys(IDLE_COMPACT_BASIS_MAP) as IdleCompactBasis[];
export interface IdleCompactPrediction {
  /** Epoch ms. */
  readonly at: number;
  readonly basis: IdleCompactBasis;
}
/** D-8267 (the operator's ruling of 2026-11-11): when Claude Code's idle compaction is predicted to run on this row. Idle compaction
 *  stays on (D-8173); this only says when. Pure. A row with no ended turn (`done` or `idle`) has no idle compaction
 *  coming and reads null. Otherwise the prompt cache's expiry the statusline recorded (`SessionUsage.cacheExpiresAt`)
 *  when present, however stale the reading (it is an absolute time); with none, the fixed estimate from when the row
 *  entered its bucket (`bucketSince`: the turn's end for `done`, the live file's move to idle for `idle`); with neither,
 *  null. `usage` goes through `?.` because a cast `fleet` frame from an older server can lack the field. */
export function predictIdleCompactAt(
  s: Pick<FleetSession, 'bucket' | 'bucketSince' | 'usage'>,
): IdleCompactPrediction | null {
  if (s.bucket !== 'done' && s.bucket !== 'idle') return null;
  const expiresS = s.usage?.cacheExpiresAt;
  if (typeof expiresS === 'number' && Number.isFinite(expiresS)) return { at: expiresS * 1000, basis: 'cache-expiry' };
  if (s.bucketSince === null) return null;
  return { at: s.bucketSince + IDLE_COMPACT_ESTIMATE_MS, basis: 'estimate' };
}
/** `interrupt-and-restart-causes-recorded` (D-5237, second half): how a
 *  session's previous process ended, as `ccd` records it in
 *  `$REG/<id>.lastend` (`<epoch seconds> <cause>`) and in `swap.log`
 *  (`ended <id>: <cause>`). `oom` is the pane scope's journal naming an OOM
 *  kill in the 120 s before the end; `tmux-server` the tmux server itself not
 *  answering; `exited` neither; `unknown` a journal read that failed, and the
 *  degrade for a word this build does not know. The swap words are written by
 *  `cmd_swap` once its act-time gates have passed; `swap-auto` is the
 *  automatic swap whose arm the dispatcher did not name. The value is the
 *  PWA's words for the cause. ccd spells the same words in bash (it cannot
 *  import this); `ccd-restart-cause.test.ts` loops over this list against it. */
export const RESTART_CAUSE_WORDS = {
  oom: 'out of memory',
  'tmux-server': 'tmux server gone',
  exited: 'process exited',
  'swap-auto-home': 'swapped home',
  'swap-auto-rescue': 'swapped off a blocked account',
  'swap-auto-provider': 'moved off a failing provider',
  'swap-auto': 'swapped automatically',   // D-5348: an automatic swap whose arm is not named
  'swap-manual': 'swapped by hand',
  'limit-resume': 'restarted after a limit reset',   // D-8123: the fleet watchdog's in-place restart once an awaited reset passed
  unknown: 'cause unknown',
} as const;
export type RestartCause = keyof typeof RESTART_CAUSE_WORDS;
export const RESTART_CAUSES = Object.keys(RESTART_CAUSE_WORDS) as RestartCause[];
/** `FleetSession.lastEnd`: when (epoch ms) and why the previous process ended. */
export interface LastEnd { at: number; cause: RestartCause }
/** How long the header and the card name a restart (spec §5.6: an hour). */
export const LAST_END_SHOWN_MS = 3_600_000;
const isRestartCause = (v: string): v is RestartCause => Object.prototype.hasOwnProperty.call(RESTART_CAUSE_WORDS, v);
/** `$REG/<id>.lastend`'s ONE parser: `<epoch seconds> <cause>` on one line.
 *  Null for an absent file and for any line that is not that shape (the row
 *  still parses); a well-formed line whose cause this build does not know
 *  degrades to `unknown`, never to null — an end happened. */
export function parseLastEnd(raw: string | null): LastEnd | null {
  if (raw === null) return null;
  const m = /^(\d{1,12}) ([a-z][a-z-]{0,39})$/.exec(raw.trim());
  if (m === null) return null;
  const at = Number(m[1]) * 1000;
  if (!Number.isSafeInteger(at) || at <= 0) return null;
  return { at, cause: isRestartCause(m[2]!) ? m[2]! as RestartCause : 'unknown' };
}
/** The one reader of a LIVE frame's `lastEnd`: null when absent (an older
 *  server), malformed, or older than `LAST_END_SHOWN_MS`; otherwise the end. */
export function recentLastEnd(s: Pick<FleetSession, 'lastEnd'>, now: number): LastEnd | null {
  const e = reviveLastEnd(s as unknown as RawObj, 'lastEnd');
  if (e === null || now - e.at > LAST_END_SHOWN_MS || now - e.at < -60_000) return null;
  return e;
}
export const NO_RESPONSE_TEXT = 'No response requested.';
export const SYNTHETIC_MODEL = '<synthetic>';
/** The `error` Claude Code writes on the assistant row it appends for a 429
 *  (`isApiErrorMessage:true, apiErrorStatus:429, quotaLimits:{resetsAt,…}`;
 *  measured 2026-09-10). ccd's `_transcript_limit_banner` holds the same
 *  literal in bash — it cannot import this — and `ccd-limit-banner.test.ts`
 *  reads that line from source and fails on drift (D-2362). */
export const RATE_LIMIT_ERROR = 'rate_limit';
/**
 * `truncatedBytes` — THREE DOCUMENTED STATES, and the third is why the field
 * is optional (Build 4, spec §2.2/§2.4):
 *
 * - **absent** — *this server did not report*. An old server can only ever
 *   produce this, and it renders NO CUE. Never a claim of completeness: the
 *   fragment is presented as a fragment of unknown size, which is the honest
 *   thing a reader can act on.
 * - **`0`** — not truncated. The whole payload is here.
 * - **`>0`** — this many BYTES were cut off the end.
 *
 * Computed in `server/src/transcript/parse.ts`, not here (D-285 (was D-B4-12)): L0 imports
 * nothing, "not even `node:*`", so there is no `Buffer` in this file. The caps
 * upstream are CHARACTER caps and this report is in BYTES, deliberately — a
 * byte count is what an operator can compare against a file on disk.
 *
 * NO NEW `ChatEvent` KIND was added for this, and none may be: `buildChatItems`
 * funnels every non-tool event into `MessageBubble`, so an unknown kind renders
 * as a broken bubble in older PWAs rather than degrading honestly (spec §2.2).
 * An optional field on an existing member is the additive shape old readers
 * simply ignore.
 *
 * `compaction` — on the `user` and `assistant` arms, `true` when this row is a
 * /compact recap (D-7186): Claude Code marked the record `isCompactSummary`, or
 * its text opens with the recap sentence the PWA folds by (the pattern, moved to
 * `server/src/transcript/parse.ts` unchanged). Absent otherwise, never `false`;
 * absence-permits, so an older PWA ignores the key and folds by its own copy of
 * the pattern. Set by the parser, read by no PWA yet. Each arm stays on one line
 * with no `;` before a line break inside the union: the PWA's no-new-kind guard
 * reads this declaration up to the first `;` that ends a line.
 */
export type ChatEvent =
  | { kind: 'user'; uuid: string; ts: string; text: string; compaction?: true }
  | { kind: 'assistant'; uuid: string; ts: string; text: string; compaction?: true }
  | { kind: 'tool_use'; uuid: string; ts: string; toolId: string; name: string; input: string; truncatedBytes?: number }
  | { kind: 'tool_result'; ts: string; toolId: string; text: string; isError: boolean; truncatedBytes?: number }
  | { kind: 'system'; uuid: string; ts: string; text: string; origin?: SystemOrigin;
      /** With `origin: 'limit'` only: Claude Code's `quotaLimits.resetsAt`, epoch
       *  SECONDS, copied — never converted — from the banner row (D-2365).
       *  Absent when the row carried none; absence-permits. */
      resetsAt?: number };

export interface AskOption { label: string; description?: string; preview?: string }
export interface AskQuestion {
  question: string;
  header?: string;
  multiSelect: boolean;
  options: AskOption[];
}

/** An AskQuestion as it rides a Dialog: `options` is head-anchored to the PANE's
 *  rows by POSITION — entry k is the copy for row k+1 — and carries `null`
 *  wherever that row and the transcript disagreed (as do the rows past its end,
 *  the TUI's own, by simply not being there). The alignment tolerates one such
 *  disagreement from four options up — a capture taken mid-redraw loses a row —
 *  and that row is precisely the one whose copy is known to be wrong. Its index
 *  still types the pane's option, so the sheet keeps the pane's own label,
 *  description and no preview there rather than describe an answer the tap does
 *  not send. */
export interface DialogAsk extends Omit<AskQuestion, 'options'> {
  options: (AskOption | null)[];
}

/** D-7031 (ARCH-58, server half): which of the hook envelope's questions the pane is painting, computed on the server
 *  (`server/src/pane/askPairing.ts#pairEnvelope`) from the envelope and the dialog this stream last sent. Facts of
 *  position only, never text. `live`: the question the pane's rows correspond to (the title breaks a label tie), else
 *  null; `named`: the one question the pane's title names, else null; `shown`: `live ?? named ?? 0`, a display;
 *  `placed`: `live ?? named`, where the pane IS; `screen`: `review`, `q<i>`, or null for a screen that cannot be
 *  placed; `corresponds`: per question, whether its options line up with the pane's rows by position. Rides the `ask`
 *  and `dialog` frames as an optional TOP-LEVEL field, never inside `dialog`. ADDITIVE, absence-permits: no reader
 *  before W7, which gates on the `ask-pairing-v1` cap word.
 *  D-7206, D-7211 (W7 Task C7q): the server also pairs the transcript's copy of the question (`Dialog.ask`, read by
 *  `shared/ask-menu.ts#transcriptQuestion`) when there is no usable question envelope, as the PWA's `askSource` does,
 *  and the `ask_cleared` frame carries that pairing too. */
export interface AskPairing {
  readonly live: number | null;
  readonly named: number | null;
  readonly shown: number;
  readonly placed: number | null;
  readonly screen: string | null;
  readonly corresponds: readonly boolean[];
  /** D-7206: which question was paired: `'transcript'` for the transcript's copy; ABSENT for the hook's envelope, read
   *  as `'hook'` (every pairing before C7q is one). ADDITIVE, absence-permits; no `FLEET_PROTO` bump. */
  readonly from?: 'hook' | 'transcript';
}

export interface Dialog {
  id: string;               // sha1 of the option block text
  title: string;            // nearest non-empty line above the options
  body?: string;            // the full question / preamble above the options (multi-line)
  options: { index: number; label: string; description?: string }[]; // description = the option's sub-text
  selectedIndex: number;    // option with the ❯ marker
  parsed: boolean;          // false → render raw + point to terminal drawer
  raw: string;              // full pane tail for the unparsed case
  /** The real question, when the live menu is an AskUserQuestion and the
   *  transcript could be matched to it. Absent for scraped confirms (/model,
   *  /effort, permission prompts), which render exactly as they do today. */
  ask?: DialogAsk;
  /** D-5048: a multiSelect AskUserQuestion question, read off the pane (`DialogMulti`). Present only on such a menu,
   *  which keeps `parsed: false`, so a PWA that predates this field keeps its raw view and its terminal door and never
   *  offers a box as a one-tap answer. ADDITIVE, absence-permits: an older server never sends it. */
  multi?: DialogMulti;
}

/**
 * A multiSelect AskUserQuestion question as `parseDialog` reads it off the pane (D-5048), the shape
 * the multiSelect answer (`POST /api/questions/session-<id>/answer`, `multi: true`) answers. Measured on Claude Code 2.1.300 (2.1.280 paints the same): rows
 * `k. [ ] Label`, then `n+1. [ ] Type something`, then an unnumbered `Next` row (`Submit` on the last question), a
 * rule, and `n+2. Chat about this`. A box reads `[✔]` once ticked. The dialog's id does not change as boxes are ticked
 * or the cursor moves, so it names the question, never its ticks: a reader takes the ticks from here, fresh.
 */
export interface DialogMulti {
  /** The question's own options, in screen order: the digit that toggles each (`index`), its label (box stripped), its
   *  description, and whether its box is ticked. Never the free-text row or `Chat about this`. */
  options: { index: number; label: string; description?: string; checked: boolean }[];
  /** The free-text row: its printed index, its label (`Type something` while empty, else the text it holds), and
   *  whether its box is ticked (typing ticks it). Null when the menu paints none. */
  freeText: { index: number; label: string; checked: boolean } | null;
  /** The unnumbered row that commits the question, as painted: `Next`, or `Submit` on the last question. */
  commit: string;
  /** Where the `❯` cursor rests: the printed index of a numbered row (an option, the free-text row, or
   *  `Chat about this`), `'commit'` on the commit row, or null when no cursor is on screen. */
  cursor: number | 'commit' | null;
}

/** One AskUserQuestion question, as `session-hook.sh` copies it VERBATIM from
 *  the hook payload's `tool_input.questions` — the tool call's own JSON,
 *  never inferred from terminal text the way `AskQuestion` above is. That
 *  distinction is why the two types stay separate rather than sharing one:
 *  `multiSelect` is optional here because a hook payload that omitted it must
 *  not read as `false` (the pane-scraper always knows), and there is no
 *  `preview` — nothing here was OCR'd off a rendered pane. */
export interface HookAskQuestion {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: { label: string; description?: string }[];
}

/** `~/.cc-sessions/<id>.hookstate.json`'s `ask` field: either an
 *  AskUserQuestion envelope (one or more questions awaiting an answer) or a
 *  PermissionRequest envelope (one tool call awaiting Allow/Deny) — never
 *  both, since `session-hook.sh` writes exactly one shape per waiting state. */
export type HookAsk =
  | { questions: HookAskQuestion[] }
  /** `route` (approvals plan 2026-11-18, Task 1.2): where the hook sent the prompt, or the first gate that stopped it,
   *  as `shared/approval-census.ts#parseApprovalRoute` reads it. ADDITIVE: an older hook writes none.
   *  `thread` (Task 2.1): `subagent` when the server took the envelope from the hook's per-agent list for the menu the
   *  pane paints (`server/src/coord/approvalEnvelope.ts#paintedApprovalOf`). ADDITIVE: absent on the hook's own `ask`. */
  | { approval: { tool: string; summary: string; route?: string; thread?: 'subagent' } };

export type SessionStreamMsg =
  /** `missing: true` → no transcript file at `file`; the UI shows a diagnostic
   *  banner. D4 (§5.2) added the facts that banner cannot be honest without and
   *  D-1398 added another; the bullets below are the list, and no count is
   *  written here because one was and it stopped matching them (D-1447). All are
   *  OPTIONAL, so an older PWA build ignores them and an older server that
   *  never sends them is not a protocol violation:
   *    - `foreignAccount`: the account a rung-6 answer was found under — the
   *      "stranded history, held by `claude`" banner. Null for every
   *      own-account answer, which is all of them until a pre-fix swap's
   *      residue is the only copy left.
   *    - `searchComplete`: false when a `readdir` answered null, so rungs 5/6
   *      never ran. `missing: true` with `searchComplete: false` is "can't read
   *      the fleet host right now" — NEVER "no messages yet". Remote `readdir`
   *      returns null for a missing directory, a forbidden path and a
   *      disconnected agent alike, and this build refuses to render that
   *      ambiguity as a confident empty chat.
   *    - `fileMeasured`: false when the transcript itself could not be
   *      MEASURED — a stat that failed for a reason that is not a proven
   *      ENOENT (an unreachable agent, a whitelist refusal, an EACCES or
   *      ENOTDIR on the way to it). `missing: true` with
   *      `fileMeasured: false` earns the same sentence `searchComplete:
   *      false` earns — "can't read the fleet host right now", NEVER "there
   *      is no transcript".
   *
   *      THE STAT IS NOT THE ONLY ARM, and the missing one is exactly the
   *      combination an implementer would omit: a transcript that stats FINE
   *      but whose BYTES never arrived reports `missing: FALSE` with
   *      `fileMeasured: false` and a real non-zero `offset`
   *      (`readBacklog`'s unreadable arm, D-1403). So read `fileMeasured`
   *      INDEPENDENTLY of `missing` — a client that gates the host-unreadable
   *      banner on `missing` alone renders that fourth combination as a
   *      confident empty chat, which is the defect D-1403 closed and this
   *      contract described its way back into by documenting only the stat
   *      arm (D-1447). Absent on the wire reads as TRUE, exactly like
   *      `searchComplete` and for the same reason: every older server DID
   *      stat the file, it simply could not tell you what the failure meant,
   *      and reading omission as `false` would put the host-unreadable
   *      banner on every session of every pre-field server. This field is
   *      what tells the difference the collapsed `io.stat` this frame's
   *      `missing` used to be derived from could not (D-1398).
   *  `older` (desktop polish wave 171): the opaque continuation that asks for the page of records before this backlog
   *      (`OlderPageRequest`). Present only when paging can be offered on this stream; absent from an older server. */
  | { type: 'backlog'; uuid: string; events: ChatEvent[]; offset: number; file: string; missing: boolean;
      foreignAccount?: string | null; searchComplete?: boolean; fileMeasured?: boolean; older?: string }
  | { type: 'events'; uuid: string; events: ChatEvent[]; offset: number }
  | { type: 'status'; status: SessionStatus; statusUpdatedAt: number | null }
  /** Console speed S2: the socket's heartbeat, every `BEAT_MS` from a timer of its own. ADDITIVE, so no `FLEET_PROTO` bump: an older app drops an unknown frame type. */
  | { type: 'beat'; at: number }
  | { type: 'dialog'; dialog: Dialog; pairing?: AskPairing }   // a pane menu is awaiting an answer; pairing: D-7031
  | { type: 'dialog_cleared' }
  /** The hook-sourced envelope: `~/.cc-sessions/<id>.hookstate.json`'s `ask`,
   *  reported by `session-hook.sh` rather than scraped off the pane. It
   *  streams BESIDE `dialog` above, never in place of it — the two are read
   *  by independent clocks (a pane capture vs. a hook write) and can
   *  legitimately disagree mid-transition, so the server never guesses which
   *  one is right and sends both exactly as read. The CLIENT is where the
   *  preference lives: it prefers this envelope over the scraped `dialog`
   *  when both are present. */
  | { type: 'ask'; ask: HookAsk; key: string | null; pairing?: AskPairing }   // key: answerable via POST /api/questions/session-<id>/answer {kind:'ask'}; null for approval envelopes; pairing: D-7031, never on an approval
  | { type: 'ask_cleared'; pairing?: AskPairing } // the hook's ask went null, stale, or its hookstate file is gone; pairing: D-7211, the transcript copy's
  | { type: 'tasks'; tasks: TaskItem[];          // the session's task list changed (or first read)
      /** D-5372: the newest task file `mtimeMs`, epoch ms. OPTIONAL: absent when
       *  the list has no open item, no stat answered, or the server is older;
       *  absence renders the strip as it always did. */
      touchedAt?: number }
  /** D-5560: the workflows Claude Code is running in this session, plus any
   *  that finished in the last `HELPER_FINISHED_KEEP_MS` (ten minutes since H2, D-8872; `shared/workflows.ts`).
   *  Sent on connect whenever the session has a workflow directory (an empty
   *  list included, so a reconnecting client drops rows that finished while it
   *  was away), then on change only; never for a session that has run none.
   *  `unreadable: true` — this box could not list the session's workflow
   *  directory this pass: `workflows` is then the last rows it DID read (or
   *  none), and the panel says so rather than reading an empty list as "nothing
   *  running". Absent from an older server: no frame, no panel. `HelperReportAnswer` (H2, D-8872) is the answer to the
   *  client's `helper-report` request: one finished helper's report, on demand, never on this frame. */
  | ({ type: 'workflows'; workflows: WorkflowView[]; unreadable?: true } & HelperFrameMembers) | HelperReportAnswer
  /** This session's own OUTSTANDING mail — `state` restricted server-side to
   *  `queued` or `delivered`, never `acked`/`rejected` (`sessionws.ts`'s
   *  `checkMail`). Read directly off `CoordStore.outstandingMailFor` in-process,
   *  the same way `tasks` reads `readTasks` — NOT a client of the
   *  box-token-gated `GET /api/mail?to=` (`coord/routes.ts`'s
   *  `requireMailToken`): that route authenticates the anonymous box->server
   *  ingress and a browser has no business holding that secret. Replaced
   *  wholesale, like `tasks`, because it is a statement about the present. */
  | { type: 'mail'; mail: MailSummary[] }
  | { type: 'rotated'; uuid: string }             // transcript switched (clear/compact/swap) — client refetches
  | { type: 'notice'; message: string } | OlderPageAnswer;

/** PWA → server, on the per-session socket. `visible` is the operator's own
 *  report that this session is on screen and focused; the server suppresses
 *  pushes for it while any client says so — for as long as the claim stays
 *  fresh (see the two constants below). `HelperReportRequest` (H2, D-8872) asks
 *  for one finished helper's report (`shared/workflows.ts`); `OlderPageRequest` (desktop polish wave 171) for the page
 *  of chat records before the last one it was given (`shared/olderPage.ts`). */
export type SessionClientMsg = { type: 'visible'; visible: boolean } | HelperReportRequest | OlderPageRequest;

/**
 * The presence heartbeat, defined ONCE for both halves because they are one
 * mechanism: the client re-states "this session is on screen" every
 * `VIEWER_REFRESH_MS`, and the server stops believing a claim it has not
 * heard for `VIEWER_TTL_MS`.
 *
 * A close frame is not guaranteed. A phone that loses signal in a lift or a
 * tunnel sends no FIN, the socket's 'close' never fires, and a claim held for
 * the socket's lifetime would suppress every notification for that session
 * until the OS gave up retransmitting — which, on a stream with nothing to
 * send, is never. So the claim expires instead, and expiry means NOTIFY: a
 * notification for a session someone is looking at is noise, but a suppressed
 * one for a viewer who is gone is a question nobody ever sees.
 *
 * Three refreshes of slack, the same 15 s / 2-miss shape `remote/client.ts`
 * already runs its agent heartbeat on. Two devices, one screen-lock and one
 * backgrounded tab all resolve to the same rule: keep saying it, or stop
 * counting.
 */
export const VIEWER_REFRESH_MS = 15_000;
export const VIEWER_TTL_MS = 45_000;
/**
 * The OPEN claim's lifetime (D-5242, spec §5.11's presence contract): how long the server believes a
 * `/ws/session/:id` connection is still open after its last frame, visible or hidden. Every frame re-stamps it, and
 * the client's heartbeat now beats whatever the visibility (`visible:false` while hidden, which `isVisible` reads
 * exactly as before), so a hidden but running tab keeps its session from being put to sleep.
 *
 * Why it is so much longer than `VIEWER_TTL_MS`: a browser throttles a hidden tab's timers, to about one wake-up a
 * minute at the most, so the hidden beat arrives a minute apart rather than every `VIEWER_REFRESH_MS`, and the claim
 * must outlive several of those missed beats. A page the browser froze sends nothing, and its claim lapses after this
 * long — the case the open screen's wake covers when the operator comes back.
 */
export const VIEWER_OPEN_TTL_MS = 10 * 60_000;

/** Wire protocol generation of the PWA↔server pair. Bump on a breaking
 *  wire change. FLEET_PROTO_MIN is the kill-switch: raise it above an
 *  old build's FLEET_PROTO to block that client. Dormant until then —
 *  both stay 1 and the invariant MIN <= PROTO is test-pinned. */
export const FLEET_PROTO = 1;
export const FLEET_PROTO_MIN = 1;

/** One notification the server DECIDED to raise: recorded after the presence
 *  gate ("nothing fires for a session the operator is looking at"), before any
 *  delivery is attempted, and never revised by what delivery did.
 *
 *  NOT a delivery receipt, and the difference is the point. `pushOne` records
 *  unconditionally: `deps.push` is undefined whenever VAPID is unconfigured —
 *  the gate that used to suppress recording in that case was removed
 *  deliberately, because a catch-up log is exactly what a box with no push keys
 *  needs — and even with push wired, `notify()` can fail or find no
 *  subscriptions. A catch-up client must therefore read this as "what you would
 *  have been told about while you were away", never as "what reached a device". */
export interface NotifyEvent {
  seq: number; at: number;
  /** `mail` and `run` are Build 7's. `unknown` is the CLIENT-SIDE degradation
   *  member and the server never records it: it is what a kind from a newer
   *  server becomes on an older client, via `reviveNotifyEvent`. Without it
   *  this union was closed and unvalidated — a bare `getJson<CatchUp>`
   *  (`pwa/src/lib/api.ts`) hands a browser's JSON straight to a renderer that
   *  switches on three members, so a fourth arrived typed as one of the three
   *  it is not.
   *
   *  `coord` is a change to the COORDINATION CONFIG itself — a cap raised or lowered — and it
   *  is a seventh member rather than a reuse of `run` because there is no run: `recordRunEvent`
   *  writes `fromState === toState` and `pushNewRuns` skips exactly those rows, so an
   *  attribution row would land in `run_events` and be seen by nobody (D-1163). Additive: an
   *  older client degrades it to `unknown` through `reviveNotifyEvent`, which is the
   *  degradation this union was given `unknown` for. `update` is a move the update dispatcher
   *  leased (wave 8 item A) — about no session and no run, recorded, never pushed; `queue` is the landing lane's dequeue notice; `interrupt` is an Escape or Ctrl-C the console sent, with its source and outcome (D-5237, `INTERRUPT_SOURCES`), recorded, never pushed.
   *  `nudge` is the idle-compaction nudge (D-5373): the server typed a "continue" prompt into the session, recorded,
   *  never pushed; its body names the compaction, and the record is the lane's durable "already nudged" read. */
  kind: 'ask' | 'done' | 'merged' | 'mail' | 'run' | 'coord' | 'update' | 'queue' | 'interrupt' | 'nudge' | 'unknown';
  sessionId: string; title: string; body: string;
  /**
   * WHICH RUN this notification is about, or `null` when it is about none.
   *
   * ADDITIVE (design 2026-09-08 §4); `FLEET_PROTO` is deliberately not bumped.
   * TWO tolerant readers at two different boundaries, deliberately, not one
   * reader total and not a duplicate: `reviveNotifyEvent` below is what a
   * `NotifyEvent` crosses coming IN — an older server's frame carries no
   * `runId` at all, and that absence becomes `null` there, at the wire. The
   * render boundary has its own reader, `pwa/src/lib/feed.ts`'s `eventRunId`,
   * for a store row that reached a renderer WITHOUT having crossed that wire
   * check just now — an older build's cached record, or a merge that put an
   * unrevived object back in the store — and it turns that same absence into
   * the same `null` there. Neither reaches past its own boundary: every
   * `pwa/src` render site reads `eventRunId(ev)`, never `ev.runId` directly,
   * so the wire's normalisation is never re-derived, only covered where it
   * could still be missed.
   *
   * NULL IS "ABOUT NO RUN", NOT "UNKNOWN". An `ask`, a `done`, a `merged` and a
   * `coord` are about a SESSION or about the config; they belong to no
   * programme and appear only in the unfiltered feed. A `coord` event
   * normally carries null; the attributed landing inversion notice carries the
   * actual current run's id when its entry has one (null for a genuine no-run
   * entry), so it joins `GET /api/feed?program=`. The two lanes that DO
   * know a run — the mail lane and the run-transition lane — populate it, which
   * is what makes `GET /api/feed?program=` a join rather than a guess. Nothing
   * reads a run to compute this, so there is no read that could fail and no
   * third condition to fold in here.
   */
  runId: number | null;
}

/** `resync: true` means "I cannot prove you saw everything" — the epoch moved,
 *  or the client's seq predates what is still retained. The client's answer is
 *  to drop its watermark and trust the fleet snapshot, never to fabricate
 *  badges for events it cannot enumerate. */
export interface CatchUp { epoch: string; seq: number; resync: boolean; events: NotifyEvent[] }

/** The recognised `NotifyEvent.kind` tokens. Kept private; the door in is
 *  `isNotifyKind` below, the same split `PR_PHASES`/`isPrPhase` use and for
 *  the identical reason (that function's own docstring has the argument). */
const NOTIFY_KINDS: readonly NotifyEvent['kind'][] = ['ask', 'done', 'merged', 'mail', 'run', 'coord', 'update', 'queue', 'interrupt', 'nudge', 'unknown'];

/**
 * Use THIS, never `NOTIFY_KINDS.includes(x as NotifyEvent['kind'])` — the
 * same reason `isPrPhase`/`isRunState` give: the array's element type would
 * force a caller to assert the very thing it is asking. Exported, unlike
 * `NOTIFY_KINDS` itself, because `reviveNotifyEvent` below is no longer the
 * only caller: `CoordStore.feedEvents` (`server/src/coord/store.ts`) reads
 * `feed_events.kind` through this too (review finding 2, `coord/schema.ts`).
 * That table's kind column was cast straight into `NotifyEvent['kind']` on
 * an exemption whose own justification — "written only from a value this
 * server itself already typed" — is the identical same-build-wrote-it
 * assumption `user_version` and this file's own rollback paragraph (above,
 * `:567-571`) exist to refuse: a rollback to an older server against a
 * newer store, or a later build that adds a seventh `NotifyEvent.kind`, both
 * put a token in that column this server never wrote and does not
 * recognise. Every sibling vocabulary in this file (`isRunState`,
 * `isWorkItemState`, `isProgramState`, `isMailDeliveryState`, `isPrReason`)
 * already has a predicate; `NotifyEvent.kind` was the one left out.
 */
export function isNotifyKind(v: unknown): v is NotifyEvent['kind'] {
  return typeof v === 'string' && (NOTIFY_KINDS as readonly string[]).includes(v);
}

/**
 * One catch-up event, revived into today's shape — the same discipline
 * `reviveFleetSession` states once at :838-931 and for the same reason:
 *  - a token from a newer build, where the type has a designated "we do not
 *    know" member, becomes that member;
 *  - a field of the wrong type, or a missing non-nullable one, REJECTS the
 *    whole event (null), because a half-revived notification is a badge for
 *    something that may not have happened.
 *
 * Rejection here collapses to `null` and the caller DROPS the event, which is
 * the same answer the feed already gives for a resync (`notifymark.ts`'s
 * `applyCatchUp`): nothing surfaced retroactively, ever, on doubt.
 */
export function reviveNotifyEvent(raw: unknown): NotifyEvent | null {
  try {
    const o = asObj(raw, 'notifyEvent');
    const kindRaw = reqStr(o, 'kind');
    // A kind this build does not recognise is exactly what a newer server's
    // frame looks like on an older client — degrade to `unknown`, the
    // client-side member this union carries for exactly this purpose, never
    // reject the whole event over it. Through `isNotifyKind`, never a cast.
    const kind = isNotifyKind(kindRaw) ? kindRaw : 'unknown';
    return {
      seq: reqNum(o, 'seq'),
      at: reqNum(o, 'at'),
      kind,
      sessionId: reqStr(o, 'sessionId'),
      title: reqStr(o, 'title'),
      body: reqStr(o, 'body'),
      // TOLERANT, and deliberately not `reqNum`: an older server's frame omits
      // this field entirely, and rejecting the whole event over an additive
      // field would drop a real notification for a build difference. Anything
      // that is not a number — absent, null, a string — becomes `null`, which
      // is this field's own documented "about no run". The `kind` degradation
      // eight lines up is the same policy for the same reason.
      runId: typeof (o as { runId?: unknown }).runId === 'number'
        ? (o as { runId: number }).runId : null,
    };
  } catch (err) {
    if (err instanceof MalformedSnapshot) return null;
    throw err;   // a real bug in here must not read as a corrupt snapshot
  }
}

// ── Build 7: coordination ────────────────────────────────────────────────────
// The nouns, once, in the one module all four source roots import.
// `TaskItem`/`TaskProgress`/`tasks` above are Claude Code's TodoWrite plan
// items and have NOTHING to do with programs; the unit here is a WorkItem, its
// table is `work_items`, and the wire tally is `items` — never `tasks`.
// `single-definition.test.ts` holds that line, because a comment is a request
// and a red suite is a mechanism.

/** One wave of a program in one workspace: dispatch -> work -> PRs -> handoff
 *  commit -> close.
 *
 *  `'unknown'` is the designated we-do-not-know member (spec:77) and is NEVER
 *  WRITTEN: it is what a row from a newer build reads as, exactly the way
 *  `PrPhase`'s `'unchecked'` degrades (`server/src/registry.ts:135-142`). A
 *  state this build does not know must never reach a `switch` as a raw string
 *  and render as nothing. */
export type RunState =
  | 'planned' | 'dispatched' | 'working' | 'awaiting-review'
  | 'merging' | 'closing' | 'done' | 'failed' | 'unknown';

/** The runtime list. Exported (the plan's own task-3 "Produces (shared)" list
 *  names it, even though the plan's illustrative code block left it as a
 *  module-private `const` — `CoordStore`'s tests and, later, PR J's renderer
 *  both need to walk the full state space, and a second, module-private copy
 *  is exactly the drift this file's other enums (`PR_REASONS`, `PR_PHASES`)
 *  exist to prevent). */
export const RUN_STATES: readonly RunState[] = [
  'planned', 'dispatched', 'working', 'awaiting-review',
  'merging', 'closing', 'done', 'failed', 'unknown',
];

/** Use THIS, never `RUN_STATES.includes(x as RunState)` — the same rule, for
 *  the same reason, as `isPrPhase` (see its docstring: the array's element type
 *  forces a caller to assert the very thing it is asking). */
export function isRunState(v: unknown): v is RunState {
  return typeof v === 'string' && (RUN_STATES as readonly string[]).includes(v);
}

/** What a run IS (design 2026-09-14 §5.1): `'work'` — a wave's worker, the only
 *  kind that existed before that design; `'review'` — a reviewer reading one
 *  work run's finished wave and reporting, never ruling. `'unknown'` is the
 *  designated we-do-not-know member on `RunState`'s own model (D-2795): NEVER
 *  WRITTEN, it is what a `kind` token from a newer build reads as, and
 *  `transitionsFor('unknown')` has no edges at all, so such a row can neither
 *  advance nor dispatch until a build that knows the word reads it. */
export type RunKind = 'work' | 'review' | 'unknown';
export const RUN_KINDS: readonly RunKind[] = ['work', 'review', 'unknown'];
/** Use THIS, never `RUN_KINDS.includes(x as RunKind)` — `isRunState`'s rule. */
export function isRunKind(v: unknown): v is RunKind {
  return typeof v === 'string' && (RUN_KINDS as readonly string[]).includes(v);
}

/**
 * The machine. A transition absent from this table is REFUSED, and the refusal
 * is an answer the caller reads — never a silent no-op, and never an
 * unconditional write.
 *
 * `working` is reachable from `awaiting-review` and `merging` on purpose: a
 * review that sends work back, or a merge that loses a race, is the ordinary
 * case and not a failure. `failed` is reachable from everything that is not
 * already terminal. `unknown` is not in the table at all — nothing transitions
 * to or from a state this build cannot name.
 *
 * `dispatched` and `working` both reach `closing` directly (deviation, found
 * in Task 3 review — see the plan's D-9); `merging` always has (a merge
 * succeeding closes it). Corrected (scoped-verify R3; D-9's own text no
 * longer describes this tree): D-9 also said "PR I never writes
 * `awaiting-review` or `merging`... `POST /api/runs/:id/advance` [is] PR J's
 * [route]" — true when D-9 was written, false since `/advance` landed in
 * this SAME PR (`coord/routes.ts`'s own docstring on that route records the
 * same correction). `awaiting-review` is therefore genuinely reachable by
 * ordinary flow now (`dispatch` -> `working` -> `/advance` ->
 * `awaiting-review`), and gains the identical direct `closing` edge
 * `working`/`merging` already carry: an operator abandon must be reachable
 * from every DISPATCHED, live, non-terminal state in ONE `POST .../close`
 * call, the same guarantee `working` and `merging` already give, not a
 * two-call `/advance` back to `working` first — nothing about "a review that
 * sends work back is the ordinary case, not a failure" (the paragraph above)
 * argues against closing being reachable too; that paragraph is about REVIEW
 * OUTCOMES, an orthogonal axis to an administrative abandon. `/advance`
 * itself still refuses to reach `closing` (`ADVANCE_TARGETS` in
 * `coord/routes.ts` — that stays `POST .../close`'s own job, fleet act and
 * all); only `RUN_TRANSITIONS` gates it here.
 *
 * `planned` is DELIBERATELY excluded from that "every live, non-terminal
 * state" guarantee (narrowed, scoped-verify H4 — the prior wording read
 * "every live, non-terminal state" with no carve-out, which is false of this
 * state): a `planned` run has never been dispatched, so there is no worker
 * session for the fleet act to release under the ORDINARY meaning of that
 * word, and the close route's own first precondition already refuses one
 * with no `sessionId` at all as `not-dispatched` before it ever reaches this
 * table. The one live sub-case — `sessionId` set at OPEN time by a wave N>=2
 * reclaim (`CoordStore.setSession`, D-45), but the run itself never actually
 * dispatched — the close route's own precondition names BY HAND
 * (`coord/routes.ts`, "still `planned` (sessionId set at OPEN time for a
 * wave N>=2 reclaim, but never actually dispatched) — must never reach the
 * fleet act at all") and 409s `bad-transition` rather than closing: the
 * plan's own D-48 adaptation lists this exact interleaving as one the
 * precondition exists to catch, not a gap it left open by accident. Closing
 * that gap — giving `planned` a `closing` edge so a reclaimed-but-never-
 * dispatched hold can be released through this route too — is a real,
 * separate improvement nothing in this build's spec asks for; left alone
 * here rather than folded into an unrelated correction pass.
 */
export const RUN_TRANSITIONS: Readonly<Record<RunState, readonly RunState[]>> = Object.freeze({
  planned:           ['dispatched', 'failed'],
  dispatched:        ['working', 'closing', 'failed'],
  working:           ['awaiting-review', 'closing', 'failed'],
  'awaiting-review': ['merging', 'working', 'closing', 'failed'],
  merging:           ['closing', 'working', 'failed'],
  closing:           ['done', 'failed'],
  done:              [],
  failed:            [],
  unknown:           [],
});

/**
 * THE PARTITION OF `RunState` THE DISPATCH CAP READS (design 2026-09-14 §7.1).
 * Three lists, spelled ONCE, and `run-states.test.ts` pins that every
 * `RunState` sits in exactly one of them — so a future state cannot be
 * silently UNCOUNTED, which is the dangerous direction for a cap (an
 * uncounted busy session over-dispatches the fleet without a word).
 *
 * ACTIVE = a dispatched session is doing work: `dispatched`, `working`. Both
 * kinds of run (`RunKind`) are busy in exactly these two. `unknown` is here
 * for the cap's own safe direction: a row whose state this build cannot name
 * COUNTS, wedging visibly and fixably, rather than not counting and
 * over-dispatching silently — and that is today's behaviour too, since
 * `unknown` was never among the terminal pair.
 *
 * IDLE = the coordinator's states: the session beneath them is idle by
 * contract (a worker stops pushing at `wave-done`, worker skill clause 9), so
 * it holds a workspace but not a fleet slot. `planned` has never been
 * dispatched (D-13's own narrowing, kept); `awaiting-review`, `merging` and
 * `closing` are waits on the coordinator, not on the worker — run 43 sat at
 * `merging` for hours on 2026-09-14 with its worker idle throughout.
 *
 * TERMINAL = the pair nothing leaves. `store.ts` builds its SQL fragments
 * from these by `.join`, the `TERMINAL_DELIVERY_SQL` idiom, and
 * `single-definition.test.ts` refuses a second hand-written copy of either
 * list anywhere under the four roots. `unknown` is NOT terminal: it has no
 * outgoing edge in `RUN_TRANSITIONS` because nothing may transition a state
 * this build cannot name — not because such a row is finished (D-2794).
 */
export const ACTIVE_RUN_STATES = ['dispatched', 'working', 'unknown'] as const satisfies
  readonly RunState[];
export const IDLE_RUN_STATES = ['planned', 'awaiting-review', 'merging', 'closing'] as const satisfies
  readonly RunState[];
export const TERMINAL_RUN_STATES = ['done', 'failed'] as const satisfies readonly RunState[];

/**
 * THE DRIFT KINDS (coordinator-durability tail spec §4.2, `drift-decider-pure` (D-5921)): what the drift
 * reconciler can find out of step, each mapped to the kind of subject it names, so a finding's target is a run
 * (`/runs`) or a session (`/s/<id>`). The one home of the list: `DRIFT_KINDS` is this map's keys and
 * `isDriftKind` the one narrowing of an untrusted string. The decider is `server/src/coord/drift.ts`.
 */
export const DRIFT_KIND_MAP = {
  'run-quiet': 'run',
  'claimant-gone': 'run',
  'mail-parked': 'session',
  'mail-held': 'session',
  'parent-mismatch': 'session',
  'review-waiting': 'run',
  'question-orphaned': 'session',
} as const satisfies Record<string, 'run' | 'session'>;
export type DriftKind = keyof typeof DRIFT_KIND_MAP;
export const DRIFT_KINDS: readonly DriftKind[] = Object.keys(DRIFT_KIND_MAP) as DriftKind[];
export function isDriftKind(raw: unknown): raw is DriftKind {
  return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(DRIFT_KIND_MAP, raw);
}

/** One finding (D-5921). `key` names the subject, so the same drift is the same key on every pass; `subject` is
 *  the JSON of the ids it names; `detail` one line in words; `factAt` the fact's own time where it has one, else
 *  null (its age then runs from first sight). `runId` is set on a run kind (for `claimant-gone`, the programme's
 *  newest open run) and `sessionId` on a session kind; each is null where it does not apply. */
export interface DriftFinding {
  readonly key: string;
  readonly kind: DriftKind;
  readonly subject: string;
  readonly detail: string;
  readonly factAt: number | null;
  readonly runId: number | null;
  readonly sessionId: string | null;
}

/**
 * The REVIEW run's machine (design 2026-09-14 §5.2). A review run has no
 * `awaiting-review`, `merging` or `closing`: it has nothing to review, merge
 * or release-with-ceremony, and reusing those states would make the table lie
 * about what a row is doing. `failed` is reachable from every non-terminal
 * state, as in `RUN_TRANSITIONS`. `working -> done` is direct: the close
 * route's review arm (Task 7 of the plan) skips the `closing` hop for this
 * kind (`viaClosing: false`, the same skip the abandon-of-a-planned-run
 * already takes).
 *
 * Every state is a key so the two tables have one shape and one reader; the
 * three work-only states are dead ends here, never reached. Those three dead
 * ends are unreachable by construction — `advanceInner` refuses every edge
 * into them for this kind — so a review row can never need an exit from one;
 * `run-states.test.ts` pins that every REACHABLE non-terminal review state
 * has one.
 */
export const REVIEW_RUN_TRANSITIONS: Readonly<Record<RunState, readonly RunState[]>> = Object.freeze({
  planned:           ['dispatched', 'failed'],
  dispatched:        ['working', 'failed'],
  working:           ['done', 'failed'],
  'awaiting-review': [],
  merging:           [],
  closing:           [],
  done:              [],
  failed:            [],
  unknown:           [],
});

/** No edges at all — what a run of a kind this build cannot name may do (D-2795). */
export const NO_RUN_TRANSITIONS: Readonly<Record<RunState, readonly RunState[]>> = Object.freeze({
  planned: [], dispatched: [], working: [], 'awaiting-review': [], merging: [], closing: [],
  done: [], failed: [], unknown: [],
});

/**
 * THE ONE READER of the transition tables. Every route and the store's own
 * `advanceInner` consult this by the run's kind; nothing indexes
 * `RUN_TRANSITIONS` or `REVIEW_RUN_TRANSITIONS` directly outside this file
 * (pinned by `run-states.test.ts`'s source scan).
 */
export const transitionsFor = (kind: RunKind): Readonly<Record<RunState, readonly RunState[]>> =>
  kind === 'work' ? RUN_TRANSITIONS : kind === 'review' ? REVIEW_RUN_TRANSITIONS : NO_RUN_TRANSITIONS;

/** A unit inside a run. `'unknown'` is the we-do-not-know member, as above. */
export type WorkItemState = 'pending' | 'claimed' | 'done' | 'failed' | 'abandoned' | 'unknown';
const WORK_ITEM_STATES: readonly WorkItemState[] =
  ['pending', 'claimed', 'done', 'failed', 'abandoned', 'unknown'];
export function isWorkItemState(v: unknown): v is WorkItemState {
  return typeof v === 'string' && (WORK_ITEM_STATES as readonly string[]).includes(v);
}

/** A program's own lifecycle (`programs.state`) — `docs/superpowers/programs/
 *  <slug>.md`'s machine-readable shadow. Deviation D-8: `schema.ts`'s header
 *  comment originally claimed blanket we-do-not-know coverage for every v1
 *  enum column, and this was one of the two it did not actually give one to.
 *  Closed here, on the READ side, rather than reproduced on the wire —
 *  `CoordStore.programs()` reads through `isProgramState`, never a cast. */
export type ProgramState = ProgrammeStoredState;   // spelled once, in `shared/programmeLifecycle.ts` (W1 review, A7)
export function isProgramState(v: unknown): v is ProgramState {
  return typeof v === 'string' && (PROGRAMME_STORED_STATES as readonly string[]).includes(v);
}

/** An agent-to-agent message. `artifact` carries PATHS, NEVER PAYLOADS
 *  (spec:52-53). `'unknown'` is the read-side degradation member and is never
 *  accepted at ingress — `bad-kind` is what an unrecognised kind gets there. */
export type MailKind = 'finding' | 'question' | 'answer' | 'status' | 'artifact' | 'unknown';
export const MAIL_KINDS: readonly MailKind[] =
  ['finding', 'question', 'answer', 'status', 'artifact', 'unknown'];
export function isMailKind(v: unknown): v is MailKind {
  return typeof v === 'string' && (MAIL_KINDS as readonly string[]).includes(v);
}
/** The kinds an INGRESS may name. `unknown` is deliberately excluded: a sender
 *  cannot ask for the we-do-not-know bucket. */
export function isSendableMailKind(v: unknown): v is Exclude<MailKind, 'unknown'> {
  return isMailKind(v) && v !== 'unknown';
}

/** `mail_deliveries.state` — the other of D-8's two exempt columns. The wire
 *  type it feeds (`MailSummary.state` below) gets the same guard/`'unknown'`-
 *  member shape `RunState`/`WorkItemState`/`ProgramState` already have, rather
 *  than the closed four-member union the plan's own draft carried. */
export type MailDeliveryState = 'queued' | 'delivered' | 'acked' | 'rejected' | 'unknown';
const MAIL_DELIVERY_STATES: readonly MailDeliveryState[] =
  ['queued', 'delivered', 'acked', 'rejected', 'unknown'];
export function isMailDeliveryState(v: unknown): v is MailDeliveryState {
  return typeof v === 'string' && (MAIL_DELIVERY_STATES as readonly string[]).includes(v);
}

/** The two terminal members of `MailDeliveryState`, ONCE. `TERMINAL_ITEM_STATES`
 *  (`server/src/coord/store.ts`) is the precedent and carries the argument: the
 *  SQL literal in every delivery writer's `WHERE` is BUILT from this list
 *  (`TERMINAL_DELIVERY_SQL`), so the guard and the prose that explains it cannot
 *  drift — and `single-definition.test.ts` pins that this is the only place the
 *  pair is spelled as one adjacent list under any of the four roots.
 *
 *  L0 rather than beside the guards it feeds, and that is the load-bearing
 *  choice: a copy of this pair also lived in `pwa/src/session/MailStrip.tsx`,
 *  in a DIFFERENT PACKAGE, which a constant minted in `server/src` could not
 *  have been imported by (D-1405).
 *
 *  `unknown` is deliberately NOT a member. A state this build cannot name is not
 *  a state it may declare finished; what to do with one is an open question
 *  recorded by this wave, not a decision this list makes. */
export const TERMINAL_DELIVERY_STATES = ['acked', 'rejected'] as const satisfies
  readonly MailDeliveryState[];

/** The states a delivery sits in while it is still OUTSTANDING, DERIVED as the
 *  complement of `terminal` within this vocabulary (D-5997, #532), so a member
 *  added to `TERMINAL_DELIVERY_STATES` leaves this list in the same edit and both
 *  of the store's guards move together. `unknown` is in neither list: a state this
 *  build cannot name is not outstanding either (D-1406 stays open). A function so
 *  the derivation itself can be measured against a different terminal list. */
export function outstandingDeliveryStates(terminal: readonly MailDeliveryState[]): readonly MailDeliveryState[] {
  return MAIL_DELIVERY_STATES.filter((s) => s !== 'unknown' && !terminal.includes(s));
}
export const OUTSTANDING_DELIVERY_STATES = outstandingDeliveryStates(TERMINAL_DELIVERY_STATES);

/** ≤8KB, spec:114. Measured in UTF-8 BYTES, not string length — the same
 *  char-vs-byte care `hookstate.ts:128-135` already takes with its own cap. */
export const MAIL_BODY_MAX_BYTES = 8 * 1024;

/** The PRE-DELIVERY attempt budget for one mail delivery — the `6` in
 *  "attempt 3 of 6". L0 because BOTH sides name it now: `watch.ts`'s
 *  `sweepMail` ENFORCES it, and (Task 408) `MailSummary.attempts` puts the
 *  running count on the wire, so a client that wants to show how much room is
 *  left before a park would otherwise carry a second copy of a policy number.
 *  The reasoning for the VALUE — and for everything this counter deliberately
 *  does NOT count — lives beside its enforcement, in `server/src/coord/delivery.ts`. */
export const MAIL_MAX_ATTEMPTS = 6;

/**
 * The two envelope fields `MAIL_BODY_MAX_BYTES` does NOT bound (fix-round
 * finding 8 / D-44): `subject` renders as one envelope line and `artifacts`
 * renders one line PER ENTRY (`coord/envelope.ts`'s own `renderEnvelope`),
 * and `sendPrompt` costs one agent round trip PER LINE it types
 * (`inject/send.ts:304-309`). A message whose `body` is well under 8KB can
 * still carry tens of thousands of artifact-path lines and stay under
 * Fastify's default 1 MiB request-body ceiling — `coord/envelope.ts`'s own
 * COST paragraph names "a few hundred round trips" as the worst case the
 * body cap prices in; these two caps keep `subject`/`artifacts` inside the
 * same order of magnitude rather than leaving them open to blow past it by
 * two.
 */
export const MAIL_SUBJECT_MAX_BYTES = 200;
export const MAIL_ARTIFACTS_MAX = 64;
export const MAIL_ARTIFACT_PATH_MAX_BYTES = 4096;

/** The optional idempotency key on `POST /api/mail` (Overlord wave 164, `docs/superpowers/programs/overlord/mail-idempotency-key.md`).
 *  A sender that may retry a send names one; the ingress keeps one mail per (`fromId`, `clientKey`) and answers a retry of the same
 *  mail with the original id and `already: true`. The shape is `ccd/ccrc-api`'s `SAFE_RE` (letters, digits, `_`, `-`) with a length
 *  bound, so the client's `--key` and the route accept the same words; absent or null is no key. */
export const MAIL_CLIENT_KEY_MAX = 128;
export const isMailClientKey = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 1 && value.length <= MAIL_CLIENT_KEY_MAX && /^[A-Za-z0-9_-]+$/.test(value);

/** Numeric fields rendered into a run hold use this one exact domain at every
 *  JavaScript seam. Safe integers stringify as plain decimal digits; larger
 *  integers can lose identity or switch to exponent punctuation the session hook
 *  grammar refuses. Every runtime hold-writing boundary enforces it. */
export const RUN_HOLD_NUMBER_MAX = Number.MAX_SAFE_INTEGER;
export const isPositiveDecimalSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

/** Parse the one canonical textual spelling of a positive safe integer. Route
 *  identifiers are resource names, so coercion must not make two spellings name
 *  the same row. */
export const parseCanonicalPositiveSafeInteger = (text: unknown): number | null => {
  if (typeof text !== 'string' || !/^[1-9][0-9]*$/.test(text)) return null;
  const value = Number(text);
  return isPositiveDecimalSafeInteger(value) && String(value) === text
    ? value
    : null;
};

/** W3 Q3f (D-7030; ARCH-57, server half): what a question id in the `/api/questions/:id/*` door family names. `ask` and
 *  `approval` a row of the asks or the approvals table, `session` the session whose pane shows the question the
 *  operator answers. The path picks the principal (`QuestionDoorPrincipal`), never a body field or a header. */
export type QuestionIdKind = 'ask' | 'approval' | 'session';
export const QUESTION_ID_KINDS: Readonly<Record<QuestionIdKind, true>> = { ask: true, approval: true, session: true };

/** A parsed question id: `ask-<n>` and `approval-<n>`, `<n>` in `parseCanonicalPositiveSafeInteger`'s one spelling, so
 *  `ask-01`, `ask-+1` and `ask-1.0` are refused exactly as `/api/asks/01/answer` was; and `session-<id>`, `<id>` in the
 *  registry's session id grammar (`isRegistryId`) and nothing else. */
export type QuestionId =
  | { readonly kind: 'ask'; readonly id: number }
  | { readonly kind: 'approval'; readonly id: number }
  | { readonly kind: 'session'; readonly sessionId: string };

/** The one parser of a question id (W3 Q3f, D-7030), the canonical parser of every `/api/questions/:id/*` route. `null`
 *  for any other text: an unknown prefix, an empty or non-canonical `<n>`, a session id outside the registry's grammar. */
export const parseQuestionId = (text: unknown): QuestionId | null => {
  if (typeof text !== 'string') return null;
  const dash = text.indexOf('-');
  if (dash <= 0) return null;
  const prefix = text.slice(0, dash);
  const rest = text.slice(dash + 1);
  if (prefix === 'ask' || prefix === 'approval') {
    const id = parseCanonicalPositiveSafeInteger(rest);
    return id === null ? null : { kind: prefix, id };
  }
  if (prefix === 'session') return isRegistryId(rest) ? { kind: 'session', sessionId: rest } : null;
  return null;
};

/** The one formatter of a question id: the text `parseQuestionId` reads back as `q`. */
export const formatQuestionId = (q: QuestionId): string =>
  q.kind === 'session' ? `session-${q.sessionId}` : `${q.kind}-${q.id}`;

/** What kind of question an answer door's body answers (consolidation spec K5's `OperatorQuestion` kinds): a child's
 *  AskUserQuestion (`ask`), a child's permission prompt (`approval`), or a dialog the pane shows (`dialog`). */
export type QuestionKind = 'ask' | 'approval' | 'dialog';
export const QUESTION_KINDS: Readonly<Record<QuestionKind, true>> = { ask: true, approval: true, dialog: true };

/** Who a door of the family answers for (OA-C7 (a)): the operator at the PWA (`POST /api/questions/:id/answer`,
 *  session-gated and origin-checked) or the dispatched child's claimant (`/rule` and `/release`, box token, attribution
 *  and the stored parent). */
export type QuestionDoorPrincipal = 'operator' | 'claimant';
export const QUESTION_DOOR_PRINCIPALS: Readonly<Record<QuestionDoorPrincipal, true>> = { operator: true, claimant: true };

/** The family's one word of its own: an id of the other principal's kind, or a body `kind` that disagrees with the id's.
 *  400, the caller's to fix. */
export type QuestionDoorRefusal = 'kind-mismatch';
export const QUESTION_DOOR_REFUSALS: Readonly<Record<QuestionDoorRefusal, true>> = { 'kind-mismatch': true };

/** `POST /api/questions/session-<id>/answer`'s body, the operator's: an ask by option index (replacing
 *  `/api/sessions/:id/ask`), a dialog's row (`/dialog`), a dialog's free-text row (`/dialog/text`), or a multiSelect
 *  question's set (`/dialog/multi`). A body matching none is `400 bad-request`. */
export type QuestionAnswerBody =
  | { readonly kind: 'ask'; readonly askKey: string; readonly optionIndexes: number[] }
  | { readonly kind: 'dialog'; readonly dialogId: string; readonly optionIndex: number; readonly text?: string }
  | { readonly kind: 'dialog'; readonly dialogId: string; readonly optionIndexes: number[]; readonly multi: true };

/** `POST /api/questions/<ask|approval>-<n>/rule`'s body, the claimant's: an ask by option index (replacing
 *  `/api/asks/:id/answer`, retired in K5 Q3l) or a permission ruling (replacing `/api/approvals/:id/rule`, likewise; the
 *  signing unchanged). */
export type QuestionRuleBody =
  | { readonly kind: 'ask'; readonly fromId: string; readonly fromUuid: string; readonly optionIndexes: number[]; readonly askKey?: string }
  | { readonly kind: 'approval'; readonly fromId: string; readonly fromUuid: string; readonly verdict: 'allow' | 'deny'; readonly reason: string };

/** `POST /api/questions/<ask|approval>-<n>/release`'s body, the claimant's hand-over (replacing `/api/asks/:id/release`
 *  and `/api/approvals/:id/release`, retired in K5 Q3l). `class`, `notInferable` and `reservedBy` are the ask arm's only
 *  (the ask list, collaboration spec 2026-12-01 §4.3): the class the parent releases it with, O1 to O8 (`shared/overlord.ts`),
 *  with O7's `notInferable` or O8's `reservedBy`. An N code is refused `not-an-ask`; on the approval arm any of the three is
 *  refused `bad-request` (D-9320). Optional on the wire: an older coordinator omits them. One code line: this file is at its
 *  growth cap. */
export interface QuestionReleaseBody { readonly kind: 'ask' | 'approval'; readonly fromId: string; readonly fromUuid: string; readonly class?: string; readonly notInferable?: string; readonly reservedBy?: string }

/** The dialog arms of `QuestionAnswerBody`, read off a request body: the multiSelect set when `multi` is `true`, the
 *  free-text row when `text` is given, the plain row otherwise. `null` is `400 bad-request`: a field of the wrong type, a
 *  `multi` that is not `true`, or an arm's field missing. The ask arm's reader is `readAskAnswer` (`inject/ask.ts`). */
export function readDialogAnswer(body: unknown): Extract<QuestionAnswerBody, { kind: 'dialog' }> | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.dialogId !== 'string') return null;
  if (b.multi !== undefined) {
    if (b.multi !== true || !Array.isArray(b.optionIndexes) || !b.optionIndexes.every((n) => typeof n === 'number')) return null;
    return { kind: 'dialog', dialogId: b.dialogId, optionIndexes: b.optionIndexes as number[], multi: true };
  }
  if (typeof b.optionIndex !== 'number') return null;
  if (b.text !== undefined && typeof b.text !== 'string') return null;
  return b.text === undefined
    ? { kind: 'dialog', dialogId: b.dialogId, optionIndex: b.optionIndex }
    : { kind: 'dialog', dialogId: b.dialogId, optionIndex: b.optionIndex, text: b.text };
}

/** The widest decimal the RUN ID's slot must reserve room for: SQLite's signed
 *  INTEGER maximum, nineteen digits. Deliberately WIDER than the JavaScript
 *  domain above, which every runtime seam still enforces — `runs.id` is an
 *  int64 column, so budgeting its full width means a slug the cap admits can
 *  never compose an over-long hold for any id that column can hold, not merely
 *  for the ids this process agrees to serialize.
 *
 *  A STRING, never a number, and never coerced through one: `9223372036854775807`
 *  is not representable as a JavaScript number — `Number(...)` silently yields
 *  9223372036854775808 — so the placeholder is carried as the decimal TEXT it
 *  stands for and rendered through the same serializer as every real hold. */
export const RUN_ID_MAX_DECIMAL = '9223372036854775807';

/** The complete hold text must fit the session hook's readable window. The
 *  shell keeps a literal because it cannot import TypeScript; a server test
 *  binds the values. */
export const HOLD_REASON_MAX_CHARS = 127;

/**
 * `POST /api/sessions/:id/hold`'s free-form `reason` cap (D-2546). BYTES,
 * measured as UTF-8 — deliberately a different UNIT from `HOLD_REASON_MAX_CHARS`
 * directly above, which counts CHARACTERS on purpose because it sizes the
 * session hook's readable DISPLAY window. This one bounds what crosses an HTTP
 * ingress into an argv element and a registry file, where the cost is bytes;
 * a reader "fixing" one to match the other would change what both mean.
 *
 * NOT A REPAIR OF A DEFECT. Nothing on this path truncates, crashes or
 * mis-renders at any width, and the one discriminating reader — the session
 * hook — degrades to SILENCE by design (its own shape gate, proven at 200,000+
 * characters by `server/test/session-hook.test.ts`). This is a BUDGET CHOICE
 * about how much free-form operator text a registry field should carry, ruled
 * by the operator rather than derived from a constraint.
 *
 * 512 mirrors `LC_REASON_MAX_BYTES` — the closest STRUCTURAL match in the tree:
 * a free-form `--reason` written verbatim and parsed nowhere, refuse-never-
 * truncate. SAME NUMBER, SEPARATE CONSTANT, and deliberately NOT an alias of
 * it, for `LEDGER_TITLE_MAX_BYTES`'s stated reason: tying two seams' caps
 * together lets a change to one silently rewrite the other's refusal threshold.
 * `WORK_ITEM_TITLE_MAX`/`MAIL_SUBJECT_MAX_BYTES`/`LEDGER_TITLE_MAX_BYTES` are
 * three existing precedents that are all 200 and all deliberately separate.
 *
 * REFUSE, NEVER TRUNCATE: a shortened hold reason is a silently altered
 * operator statement, recorded as if the operator had written it.
 *
 * A CONTRACT AT THE HTTP CHOKEPOINT, NOT AN OS WALL. `ccd ws-hold` stays
 * directly callable on the box, and a human with a shell can still write a
 * reason of any width — ccd's own emptiness check (`ccd/ccd`'s `cmd_ws_hold`)
 * is all that stops them, by its own stated design intent ("the reason string
 * is the display everywhere — write it verbatim, parse it nowhere"). This is
 * the same honesty `CLAUDE.md` already requires of the caps-and-pause
 * chokepoint, "a contract the coordinator skill honors, not an OS wall", and
 * it is what keeps the next reader from believing the registry field is
 * structurally bounded when it is not.
 */
export const HOLD_ROUTE_REASON_MAX_BYTES = 512;

/** One field rendered into a hold: a runtime JavaScript number, or the decimal
 *  TEXT of a width the budget reserves but no JavaScript number can hold. Both
 *  interpolate identically, which is exactly what lets the cap below be derived
 *  THROUGH this serializer instead of through a second copy of its grammar. */
export type HoldNumeral = number | string;

/** The standing hold-reason serialization, shared with the cap derivation so a
 *  grammar change automatically changes the slug budget it consumes. */
export const holdReason = (
  program: string,
  wave: HoldNumeral,
  waveOf: HoldNumeral | null,
  runId: HoldNumeral | null,
): string =>
  `program:${program} wave:${wave}${waveOf === null ? '' : `/${waveOf}`}` +
  `${runId === null ? '' : ` run:${runId}`}`;

/** Reserve room for every numeric slot at its OWN widest supported decimal —
 *  wave and denominator at the JavaScript safe maximum they are validated
 *  against, the run id at the SQLite width its column can actually assign.
 *  Derived through the real serializer, so the budget follows the grammar
 *  rather than restating it. Programme slugs are ASCII-only below, so
 *  characters and UTF-8 bytes agree. */
export const PROGRAM_SLUG_MAX_CHARS =
  HOLD_REASON_MAX_CHARS - holdReason(
    '', RUN_HOLD_NUMBER_MAX, RUN_HOLD_NUMBER_MAX, RUN_ID_MAX_DECIMAL,
  ).length;

/** A programme is a ledger filename, never a path or a display label. */
export type ProgramSlugShape =
  | { ok: true; slug: string }
  | { ok: false; detail: string };

/** Shape every HTTP programme ingress once before it can reach {@link ledgerPath}. */
export const shapeProgramSlug = (raw: string): ProgramSlugShape => {
  const slug = raw.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
    return {
      ok: false,
      detail: 'program must contain only letters, numbers, underscores, and hyphens',
    };
  }
  if (slug.length > PROGRAM_SLUG_MAX_CHARS) {
    return {
      ok: false,
      detail: `program must be at most ${PROGRAM_SLUG_MAX_CHARS} characters`,
    };
  }
  return { ok: true, slug };
};

/** The workspace slug grammar `ccd`'s `_ws_slug_valid` enforces (`ccd/ccd`), restated
 *  for the one server ingress that forwards a caller's slug to `ws-add`: the
 *  dispatch body's optional `slug`. Refused at that ingress so a bad name never
 *  reaches the fleet; `workspace-slug-grammar.test.ts` holds the two spellings equal. */
export const WORKSPACE_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

/** The path a program's ledger is expected to live at. It NAMES the path the
 *  operator is expected to have committed and asserts nothing about it: the
 *  open route parses no ledger ("PARSED BY NOTHING", `coord/routes.ts`), and
 *  neither speaker of this sentence may pretend to either.
 *
 *  L0 since wave 4 (D-1043) because it now has TWO speakers: the start-program
 *  sheet renders it for the operator before any run exists, and `coord/kickoff.ts`
 *  builds the kickoff body from it. It lived in `StartProgramSheet.tsx` while the
 *  browser was its only speaker, and a browser has no filesystem to read a ledger
 *  off of in the first place — which is still the reason naming it here is safe. */
export const ledgerPath = (slug: string): string => `docs/superpowers/programs/${slug}.md`;

/**
 * The one standing kickoff. It names three things and asserts nothing: the
 * program slug, the ledger path, and the skill to run.
 *
 * This is the coordinator's half of the pair whose worker half is
 * `dispatch.ts`'s `WORKER_KICKOFF_PREFIX` — a skill invoked BY NAME, in the
 * MAIL, never as a second thing typed at a pane beside it. Since wave 4 the
 * kickoff is queued by `coord/kickoff.ts` rather than typed by the sheet, so
 * the server composes this text and the request body carries only `{slug,
 * title}`: the route can queue a program kickoff and nothing else, which makes
 * it strictly narrower than `POST /api/sessions/:id/prompt`, and wave 5's
 * re-kickoff can compose the same sentence with no browser in the loop.
 */
export const programKickoff = (slug: string, title: string): string =>
  `You are the coordinator for program \`${slug}\` (${title}).\n` +
  `Its ledger is \`${ledgerPath(slug)}\`.\n` +
  `Run the ccrc-coordinator skill and open the run for wave 1.`;

/** The wave-N re-kickoff. Sibling of `programKickoff`, NOT a replacement: that one is
 *  right exactly once — a program being STARTED — and wrong for every revive after
 *  it, which is what `ccd/coordinator-skill/references/resume.md` §4 exists to say.
 *  Same three facts (slug, ledger, skill) plus the two sentences §4 calls its
 *  load-bearing half: an open run does not need re-opening, and re-opening is not a
 *  harmless no-op — `openRun` dedupes ONLY a retry naming the same program, wave and
 *  `claimedBy` against a row that is still `planned`, so re-opening a `working` wave
 *  writes a SECOND row and an open-run count the program never gets back to zero.
 *
 *  L0 for the reason `programKickoff` is: the runbook says this text and the server
 *  now composes it, and a template with two speakers and no home is the drift this
 *  file's own header warns about. `resume-reclaim-l0.test.ts` checks the two against
 *  each other rather than each against itself (D-1126). */
export const programResumeKickoff = (
  slug: string, title: string, runId: number, wave: number,
): string =>
  `You are the coordinator for program \`${slug}\` (${title}).\n` +
  `Its ledger is \`${ledgerPath(slug)}\`.\n` +
  `Run the ccrc-coordinator skill. Its run is ALREADY OPEN: read \`GET /api/runs\`,\n` +
  `find run ${runId} at wave ${wave}, and pick that wave up where the ledger says it\n` +
  `stands. Do not open the run for wave ${wave} again, and do not open wave 1 again.`;

export interface ProgramKickoffResume { runId: number; wave: number }
export interface ProgramKickoffResumeInput { runId: unknown; wave: unknown }

/** The complete kickoff decision shared by browser pre-create validation and
 *  the server's authoritative queue seam. Measuring the composed body is the
 *  only way to cover the slug twice, arbitrary UTF-8 in the title, and the
 *  longer resume template without giving any raw field a misleading cap.
 *
 *  The input pair stays `unknown` until this verdict validates both members.
 *  Its success arm carries the normalized pair so an HTTP adapter never has to
 *  repeat the numeric decision merely to call the authoritative queue seam. */
/** WHICH input a `bad-request` verdict is about. A field, not a sentence: all
 *  three causes share one `kind`, and a consumer that needs to tell them apart
 *  (the start sheet shows a slug refusal while the operator is still typing the
 *  title, and must not show a title refusal then) would otherwise have to
 *  compare `detail` against L0 prose — narrowing a distinction it received by
 *  string-matching copy, so rewording a sentence here would silently change
 *  which errors an operator sees with nothing red. */
export type ProgramKickoffField = 'slug' | 'title' | 'resume';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const PROGRAM_KICKOFF_FIELD_MAP: Record<ProgramKickoffField, true> = { slug: true, title: true, resume: true };
export const PROGRAM_KICKOFF_FIELDS: readonly ProgramKickoffField[] =
  Object.keys(PROGRAM_KICKOFF_FIELD_MAP) as ProgramKickoffField[];

export type ProgramKickoffVerdict =
  | { ok: true; slug: string; title: string; body: string; bytes: number;
      resume?: ProgramKickoffResume }
  | { ok: false; kind: 'bad-request'; field: ProgramKickoffField; detail: string }
  | { ok: false; kind: 'oversize'; limit: number; bytes: number; detail: string };

export const programKickoffVerdict = (
  rawSlug: string,
  rawTitle: string,
  resumeInput?: ProgramKickoffResumeInput,
): ProgramKickoffVerdict => {
  const shaped = shapeProgramSlug(rawSlug);
  if (!shaped.ok) return { ok: false, kind: 'bad-request', field: 'slug', detail: shaped.detail };
  const title = rawTitle.trim();
  if (title === '') {
    return {
      ok: false, kind: 'bad-request', field: 'title',
      detail: 'program title must not be blank',
    };
  }
  let resume: ProgramKickoffResume | undefined;
  if (resumeInput !== undefined) {
    if (!isPositiveDecimalSafeInteger(resumeInput.runId)
        || !isPositiveDecimalSafeInteger(resumeInput.wave)) {
      return {
        ok: false,
        kind: 'bad-request',
        field: 'resume',
        detail: 'resume runId and wave must be positive safe integers',
      };
    }
    resume = { runId: resumeInput.runId, wave: resumeInput.wave };
  }
  const body = resume
    ? programResumeKickoff(shaped.slug, title, resume.runId, resume.wave)
    : programKickoff(shaped.slug, title);
  const bytes = new TextEncoder().encode(body).byteLength;
  if (bytes > MAIL_BODY_MAX_BYTES) {
    return {
      ok: false,
      kind: 'oversize',
      limit: MAIL_BODY_MAX_BYTES,
      bytes,
      detail:
        `kickoff body ${bytes} bytes exceeds the ` +
        `${MAIL_BODY_MAX_BYTES} byte mail body cap`,
    };
  }
  return {
    ok: true,
    slug: shaped.slug,
    title,
    body,
    bytes,
    ...(resume === undefined ? {} : { resume }),
  };
};

/** The kickoff's mail subject. Defined HERE, beside the body it labels, rather
 *  than in `coord/kickoff.ts`: one home for the two halves of one message, and
 *  no hyphenated literal under `server/src/coord` for `mail-routes.test.ts`'s
 *  scanner to arbitrate — that scanner exists to keep REFUSAL CODES declared,
 *  and a subject is not a refusal code. */
export const PROGRAM_KICKOFF_SUBJECT = 'program-kickoff';

/**
 * Peer-mail producer bounds (Build 9b wave 0, spec D10 hole 2) —
 * `runId === null` traffic ONLY; run mail is bounded by its run's own
 * lifecycle and is deliberately untouched (the dark-behavior pin in
 * `server/test/mail-peer-quota.test.ts` holds that door shut). "Bound the
 * producer, never the record": nothing in the tree DELETEs from `mail` or
 * `mail_deliveries`, so the only sustainable cap is at the ingress. Three
 * arms, two codes: same (fromId,toId,subject) outstanding → 409
 * 'duplicate'; PEER_MAIL_MAX_OUTSTANDING outstanding per (fromId,toId)
 * pair, or PEER_MAIL_HOURLY ACCEPTED sends per sender per hour → 429
 * 'peer-quota'. "Outstanding" is `queued`/`delivered` unacked (an ack
 * frees the slot); the hourly arm counts accepted rows regardless of
 * delivery state (an ack does not refund the hour). L0 because both sides
 * name them: the route enforces, and a peer client showing remaining
 * headroom must not carry a second copy of a policy number
 * (`MAIL_MAX_ATTEMPTS`'s own argument).
 *
 * #2726: an INVITED reply is outside all three arms: a `kind: answer` whose
 * `inReplyTo` names the delivery of a mail its recipient sent to its sender,
 * one per such mail (`mail.answersMail`). It holds no slot afterwards. The
 * decision is `server/src/coord/peerBound.ts#peerMailVerdict`.
 */
export const PEER_MAIL_MAX_OUTSTANDING = 3;
export const PEER_MAIL_HOURLY = 12;
/** The hourly arm's window: `PEER_MAIL_HOURLY` accepted peer mails per sender inside any span this long. */
export const PEER_MAIL_WINDOW_MS = 3_600_000;
/** When a mail refused `429 peer-quota` can go (#2726 (c)), on the refusal's body beside `detail`, never in the
 *  recorded rejection row. `ack`: the pair arm frees when `toId` acks one of the sender's outstanding mails to it (or
 *  the lane parks one), which it does when it next reads its mail. `time`: the hourly arm frees at `at` (epoch ms),
 *  when the mail whose leaving brings the sender under `PEER_MAIL_HOURLY` leaves the window. */
export type PeerRetry =
  | { readonly on: 'ack'; readonly toId: string }
  | { readonly on: 'time'; readonly at: number };

/** The info string on the fence `renderEnvelope` emits (`coord/envelope.ts`).
 *  ONE definition, here in L0, imported by the renderer — the grammar is
 *  minted server-side and parsed from the same constant, so the round-trip
 *  test (`server/test/mail-envelope-parse.test.ts`) is a property of the
 *  system rather than of two files agreeing. */
export const MAIL_ENVELOPE_FENCE = 'ccrc-mail';

/** A delivered envelope, read back out of a transcript turn. The same ten
 *  fields `coord/envelope.ts`'s `EnvelopeInput` renders FROM — deliberately,
 *  so `parse(render(x)) === x` is an object comparison and a field one side
 *  silently drops cannot hide. */
export interface MailEnvelope {
  id: number; fromId: string; toId: string;
  runId: number | null; program: string | null; wave: number | null; waveOf: number | null;
  kind: MailKind; subject: string; artifacts: string[]; body: string;
}

/**
 * A TYPED UNION, NEVER A BARE NULL.
 *
 * `not-mail` (this text is an ordinary message) and `malformed` (this text
 * CLAIMS to be an envelope and is not) are two conditions a caller would
 * handle differently, and collapsing them would be the overloaded null
 * `architecture:99-100` bans. Today both render identically — an ordinary
 * bubble — and that is a deliberate choice, pinned by a test asserting
 * `malformed` never renders as a mail card. The seam keeps the distinction
 * the renderer does not yet need.
 *
 * `at` is the 0-based index into the trimmed text's own lines — line 0 is the
 * OPENING FENCE, so the first header line is 1. Counting from the text rather
 * than from the header means the number names a line an operator can find in
 * what they are looking at.
 */
export type MailEnvelopeParse =
  | { ok: true; envelope: MailEnvelope }
  | { ok: false; why: 'not-mail' }
  | { ok: false; why: 'malformed'; at: number };

/**
 * Parse a delivered envelope back out of a transcript turn.
 *
 * IT ASSERTS NOTHING ABOUT AUTHENTICITY. The transcript is a rank-3 source
 * and a session can type a fake envelope into itself; the authoritative mail
 * rows come from the database (`{type:'mail'}`, `GET /api/feed`). Consequence
 * of a forgery: one bubble looks like mail. Named, accepted.
 *
 * It walks the header in `renderEnvelope`'s own order and refuses at the FIRST
 * line that does not fit. Two structural rules are worth stating because they
 * are what keep a forged or half-typed turn out of the card:
 *
 * - The fence must be the WHOLE text (after trimming): opening fence on line
 *   0, the identical run of backticks on the last line, nothing outside. Prose
 *   above or below is `not-mail`, not a mail card with commentary attached.
 * - Everything after the `--` terminator is body, VERBATIM, including lines
 *   that look like headers. The header walk stops at the `--` that closes the
 *   `ack:` block, so a body containing its own `--` is not a second parse.
 *
 * Known, named limitation: an artifact path with LEADING whitespace does not
 * round-trip (the renderer indents each path by two spaces and this reads that
 * indent off again). Ingress caps paths but does not forbid such a path; the
 * cost is one card rendering a path short by its own leading spaces, which is
 * strictly less than refusing the whole envelope over it.
 */
export function parseMailEnvelope(text: string): MailEnvelopeParse {
  const trimmed = text.trim();
  // A cheap refusal BEFORE any splitting. `buildChatItems` calls this for
  // every user turn in a backlog that can run to thousands of events, and the
  // overwhelming majority are ordinary messages; splitting each one into lines
  // to discover that is work proportional to the whole transcript on every
  // rebuild. This rejects strictly less than the opener regex below — that
  // regex requires three backticks at the start of line 0, which is the start
  // of the trimmed text — so it changes no answer, only when the answer costs
  // an allocation.
  if (!trimmed.startsWith('```')) return { ok: false, why: 'not-mail' };
  const lines = trimmed.split('\n');
  const opener = /^(`{3,})(.*)$/.exec(lines[0] ?? '');
  if (!opener || opener[2] !== MAIL_ENVELOPE_FENCE) return { ok: false, why: 'not-mail' };
  const fence = opener[1];
  // The closing fence is EXACTLY the opener — that is what `fenceFor` emits.
  // A shorter one does not close the block at all (Markdown's own rule) and a
  // longer one is not this renderer's output; either way the text is not an
  // envelope this parser is looking at.
  const end = lines.length - 1;
  if (end < 1 || lines[end] !== fence) return { ok: false, why: 'not-mail' };

  const malformed = (at: number): MailEnvelopeParse => ({ ok: false, why: 'malformed', at });
  let i = 1;
  /** The current header line, or `null` once the walk has run into the closing
   *  fence — which is itself a refusal, at the fence's own index. */
  const cur = (): string | null => (i < end ? (lines[i] as string) : null);

  const idLine = /^id: (\d+)$/.exec(cur() ?? '');
  if (!idLine) return malformed(i);
  const id = Number(idLine[1]);
  i += 1;

  const fromLine = /^from: (.+)$/.exec(cur() ?? '');
  if (!fromLine) return malformed(i);
  const fromId = fromLine[1] as string;
  i += 1;

  const toLine = /^to: (.+)$/.exec(cur() ?? '');
  if (!toLine) return malformed(i);
  const toId = toLine[1] as string;
  i += 1;

  // `run:` and its parenthetical are INDEPENDENTLY optional, mirroring
  // `renderEnvelope`'s own three conditionals: no line at all when there is no
  // run; `run: N` when the program is unknown; `run: N (program:S)` with the
  // wave suffix only when there is a wave, and `/M` only when the total is
  // known. A line that STARTS `run:` and does not fit is malformed rather than
  // skipped — silently reading it as the `kind:` line would put a card on
  // screen naming the wrong run.
  let runId: number | null = null;
  let program: string | null = null;
  let wave: number | null = null;
  let waveOf: number | null = null;
  if ((cur() ?? '').startsWith('run:')) {
    const runLine = /^run: (\d+)(?: \((.+)\))?$/.exec(cur() as string);
    if (!runLine) return malformed(i);
    runId = Number(runLine[1]);
    if (runLine[2] !== undefined) {
      const inner = /^program:(.+?)(?: wave (\d+)(?:\/(\d+))?)?$/.exec(runLine[2]);
      if (!inner) return malformed(i);
      program = inner[1] as string;
      wave = inner[2] === undefined ? null : Number(inner[2]);
      waveOf = inner[3] === undefined ? null : Number(inner[3]);
    }
    i += 1;
  } else if ((cur() ?? '').startsWith('program: ')) {
    // D-8077: a run-less mail that names a programme (`renderEnvelope`'s `program:` line, the run-close warning's).
    program = (cur() as string).slice('program: '.length);
    if (program === '') return malformed(i);
    i += 1;
  }

  const kindLine = /^kind: (.+)$/.exec(cur() ?? '');
  if (!kindLine || !isMailKind(kindLine[1])) return malformed(i);
  const kind = kindLine[1];
  i += 1;

  // `(.*)`, not `(.+)`: an EMPTY subject is a legal envelope. The renderer
  // emits `subject: ` for it and refusing that would make a card impossible
  // for a message whose subject a sender simply left blank.
  const subjectLine = /^subject: (.*)$/.exec(cur() ?? '');
  if (!subjectLine) return malformed(i);
  const subject = subjectLine[1] as string;
  i += 1;

  // The `artifacts:` marker is valid ONLY when at least one indented path
  // follows it — the renderer never emits a bare marker. The refusal is
  // reported AT THE MARKER, which is the line that made the promise the text
  // does not keep.
  const artifacts: string[] = [];
  if (cur() === 'artifacts:') {
    const marker = i;
    i += 1;
    while (cur() !== null && (cur() as string).startsWith('  ')) {
      artifacts.push((cur() as string).slice(2));
      i += 1;
    }
    if (artifacts.length === 0) return malformed(marker);
  }

  // The ack block: one `ack:` line plus its indented continuation, then the
  // `--` terminator. The wording is NOT asserted here — that is
  // `coord-envelope.test.ts`'s job, and pinning the copy in two places is how
  // an edit to the instruction would start refusing real mail.
  if (!(cur() ?? '').startsWith('ack: ')) return malformed(i);
  i += 1;
  while (cur() !== null && (cur() as string).startsWith('  ')) i += 1;
  if (cur() !== '--') return malformed(i);
  i += 1;

  return {
    ok: true,
    envelope: {
      id, fromId, toId, runId, program, wave, waveOf, kind, subject, artifacts,
      body: lines.slice(i, end).join('\n'),
    },
  };
}

/**
 * The same envelope, as a FETCH returns it — the live lane (W-1 / D-296 (was D-B4-23)).
 *
 * WHY THIS EXISTS: spec §2.1's fact 2 measured a lane that typed the whole
 * envelope into the recipient's pane, where it landed in the JSONL as a `user`
 * turn. Commit 43b2737 — shipped mid-program, before this wave's own base —
 * replaced that with the one-line reference nudge, so an envelope now reaches
 * a transcript ONLY as the output of the worker's own `GET /api/mail/:id`,
 * which the transcript parser maps to `tool_result`. `parseMailEnvelope`
 * above is unchanged and stays the LEGACY user-turn parser; this is a
 * separate, wider door for the live one.
 *
 * TWO SHAPES, both measured in real transcripts on the fleet box:
 *   - the RAW FENCE — a fetch that piped the response through and printed the
 *     `envelope` field, so the output IS the envelope text;
 *   - the JSON RESPONSE `GET /api/mail/:id` actually sends,
 *     `{ok, id, toId, state, envelope}` (`coord/routes.ts`), which is what a
 *     bare curl leaves in the transcript.
 *
 * IT ASSERTS NOTHING ABOUT AUTHENTICITY, and the aperture here is WIDER than
 * the user-turn door, so the caveat is worth restating rather than inheriting:
 * a `tool_result` is command output. `cat`-ing a file whose whole content is a
 * fenced envelope renders a card, as does any command whose entire output is
 * one. That is the same rank-3 transcript this repo already refuses to treat
 * as authority — authoritative mail rows come from the database
 * (`{type:'mail'}`, `GET /api/feed`) — and the consequence is unchanged: one
 * bubble looks like mail. Named, accepted. Do NOT write, here or at any call
 * site, that a `tool_result` card is authenticated.
 *
 * `malformed` survives BOTH doors. Text that claims to be an envelope and is
 * not keeps saying so whether it arrived raw or wrapped, so the seam the
 * architecture doc's overloaded-null ban protects is not quietly lost on the
 * way in.
 */
export function parseFetchedMailEnvelope(text: string): MailEnvelopeParse {
  const direct = parseMailEnvelope(text);
  // `malformed` is returned as-is, never retried as JSON: it already means
  // "this text claims to be an envelope", which is an answer, not a miss.
  if (direct.ok || direct.why === 'malformed') return direct;

  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return direct;
  let body: unknown;
  try {
    body = JSON.parse(trimmed);
  } catch {
    return direct;
  }
  // Arrays and null are objects to `typeof`; only a plain object carries the
  // route's `envelope` field, and only a string one is an envelope.
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return direct;
  const envelope = (body as { envelope?: unknown }).envelope;
  if (typeof envelope !== 'string') return direct;
  return parseMailEnvelope(envelope);
}

/** One `<name>value</name>` member of a harness envelope, in ARRIVAL ORDER. */
export interface EnvelopeMember { name: string; value: string }

/**
 * Split a harness envelope into its `<tag>…</tag>` members, or null when the
 * text is not ENTIRELY such members — prose before, between or after any of
 * them disqualifies it, and so does an unclosed tag.
 *
 * ONE DEFINITION, TWO READERS, for the reason `parseMailEnvelope` states about
 * itself: the PWA holds no rule the server does not also hold. The transcript
 * parser reads it to decide WHAT a record is; `parseTaskNotification` below
 * reads it again to decide what the record SAYS.
 *
 * Structural, and deliberately NOT sufficient on its own — every caller must
 * also find a member it NAMES. A bare "the content is all tag blocks" rule has
 * zero false positives against every human turn measured on the fleet box and
 * is still not safe, because no human turn measured there so much as BEGINS
 * with `<`: the corpus never exercised the predicate, so it is no evidence
 * about `<p>one</p>\n<p>two</p>` or a pasted `<config>`. The named member is
 * what makes it safe; the corpus only says it is sufficient.
 *
 * Members come back IN ARRIVAL ORDER, because order is the thing the envelope
 * read exists to stop mattering and a Map would silently collapse a repeat.
 */
export function envelopeMembers(text: string): EnvelopeMember[] | null {
  const t = text.trim();
  if (!t.startsWith('<')) return null;
  const re = /<([a-z][a-z0-9-]*)>([\s\S]*?)<\/\1>/g;
  const members: EnvelopeMember[] = [];
  let outside = '';
  let last = 0;
  for (let m = re.exec(t); m !== null; m = re.exec(t)) {
    outside += t.slice(last, m.index);
    last = re.lastIndex;
    // Both groups are mandatory in the pattern, so neither can be absent on a
    // match; the defaults are here because the PWA compiles this file under
    // `noUncheckedIndexedAccess` and the server does not.
    members.push({ name: m[1] ?? '', value: m[2] ?? '' });
  }
  if (members.length === 0) return null;
  outside += t.slice(last);
  return outside.trim() === '' ? members : null;
}

/**
 * What a task notification says: the harness's own summary and status, and
 * every other member it wrote, kept by name.
 *
 * `summary` and `status` are null when the member is ABSENT — the card renders
 * no such row rather than an empty one, exactly as `runLabel` refuses to say
 * "run —" about a mail that belongs to no run. Measured over the fleet box's
 * 13 notifications, both are present in all 13 and `summary` never exceeds 209
 * bytes; `fields` is everything else, in arrival order, nothing dropped.
 */
export interface TaskNotification {
  summary: string | null;
  status: string | null;
  fields: EnvelopeMember[];
}

export type TaskNotificationParse =
  | { ok: true; notification: TaskNotification }
  | { ok: false; why: 'not-a-notification' };

/**
 * Parse the harness's background-task report out of a transcript row.
 *
 * THE SAME SHAPE AS `parseMailEnvelope`, and for the same reason: a structured
 * record the machine wrote was rendering as a wall of its own markup filed
 * under the operator's name, and the fix is to read the structure once, in
 * `shared/`, and let the delivery layer render it as what it is. A refusal
 * falls through to the ordinary row — never a half-populated card.
 *
 * IT ASSERTS NOTHING ABOUT AUTHENTICITY. The transcript is a rank-3 source and
 * a session can write this text into itself. Consequence of a forgery: one row
 * looks like a task report. Named, accepted — the same sentence
 * `parseMailEnvelope` carries, restated rather than inherited.
 *
 * The OUTER wrapper must be the whole record and must be named
 * `task-notification`; the members inside it are read one level down. Both
 * levels go through `envelopeMembers`, so a human pasting one of these plus a
 * question keeps every word: the prose outside the block disqualifies it.
 */
export function parseTaskNotification(text: string): TaskNotificationParse {
  const outer = envelopeMembers(text);
  const body = outer?.find((m) => m.name === 'task-notification');
  if (body === undefined) return { ok: false, why: 'not-a-notification' };
  const members = envelopeMembers(body.value);
  if (members === null) return { ok: false, why: 'not-a-notification' };
  const take = (name: string): string | null => {
    const m = members.find((x) => x.name === name);
    return m === undefined ? null : m.value.trim();
  };
  return {
    ok: true,
    notification: {
      summary: take('summary'),
      status: take('status'),
      fields: members
        .filter((m) => m.name !== 'summary' && m.name !== 'status')
        .map((m) => ({ name: m.name, value: m.value.trim() })),
    },
  };
}

/**
 * The declared ledger's two caps (Build 4, spec §3.1). BYTES for the title,
 * for `MAIL_SUBJECT_MAX_BYTES`'s own reason one block up: a title is one line
 * an operator reads on a phone-width board, and a character count is not what
 * bounds the width of an emoji- or CJK-bearing one. The same cap value, too —
 * a work-item title and a mail subject are the same KIND of thing (one line
 * naming one unit of work), and two different numbers for that would be a
 * distinction nothing downstream makes.
 *
 * 32 items, because a wave with more than 32 declared items is a wave that
 * should have been two — the ledger is fixed at dispatch (spec §3.1's last
 * paragraph: no route adds an item to a dispatched run), so the cap is also
 * the honest statement of how much work one wave brief can carry.
 */
export const WORK_ITEM_TITLE_MAX = 200;
export const WORK_ITEM_MAX = 32;

/**
 * Every way the coordination layer can say no, enumerated in one place.
 * PINNED IN BOTH DIRECTIONS by `mail-routes.test.ts`, WITH ONE NAMED
 * EXCEPTION (D-38): `undeliverable` is emitted by `watch.ts`'s mail-sweep
 * lane (Task 8), and `watch.ts` sits entirely outside `server/src/coord` —
 * the forward-direction scan (`mail-routes.test.ts`'s "every declared
 * INGRESS/DONE-AUTHORITY code is emitted somewhere in server/src/coord"
 * test) is scoped to that one directory and excludes `undeliverable` BY
 * NAME, with its own comment saying so, not by an oversight this docstring
 * used to paper over. Every OTHER code here is emitted somewhere in
 * `server/src/coord`, and every code emitted there is here. Orca's rule,
 * adopted: a stale `worker_done` can never settle a run, because the
 * refusal is typed and the run state is unchanged.
 *
 * Groups, and they are not interchangeable:
 *  - INGRESS (spec:145-147): the message never becomes a `mail` row.
 *  - DELIVERY: the mail row is intact; only this delivery is parked.
 *  - DONE-AUTHORITY (spec:127-132): the claim is rejected, the run is unchanged.
 *
 * `tip-unmeasurable`/`pr-unmeasurable` exist because NOT KNOWING IS NOT `[]` —
 * ccd's own three-answer ladder (`_reg_read`). A fact the server could
 * not re-measure must never read as a fact that matched. `registry-unmeasurable`
 * (D-37) is the INGRESS member of the same family: a `readRegistry` that could
 * not list its directory, or that dropped a listed row for an unreadable
 * sibling field, is not evidence the sender or recipient does not exist — see
 * `coord/routes.ts`'s checks 5/6/7 for where this is measured.
 *
 * `branch-unmeasurable` is the third member of that family and it answers a
 * question one rung earlier: not "what is this branch's tip" but "which
 * branch". A registry row that is present and whose own `.branch` reads null
 * has DECLINED to name one, and the run row's frozen `branch` column is not
 * an answer — `markDispatched` writes it once and nothing updates it, so
 * after a rename it names a ref `git branch -m` deleted.
 */
export const MAIL_REJECT_CODES = [
  // ingress
  'unauthenticated', 'unknown-sender', 'stale-uuid', 'registry-unmeasurable',
  'unknown-recipient', 'unknown-run', 'oversize', 'bad-kind',
  // ingress — peer-mail bounds (Build 9b wave 0, D10): `runId === null`
  // traffic only; run mail is deliberately untouched and pinned dark
  // (server/test/mail-peer-quota.test.ts). 'duplicate' is one word and so
  // invisible to mail-routes.test.ts's kebab-token scan BY CONSTRUCTION
  // (it matches only hyphenated tokens — same standing note that union's
  // docstring already makes for 'paused'); the both-directions membership
  // scan still covers it.
  'duplicate', 'peer-quota',
  // ingress — the idempotency key (Overlord wave 164): a `clientKey` this sender already used on a DIFFERENT mail.
  'key-conflict',
  // ingress — urgent mail (mid-turn mail, spec §3.1): the sender rule's answers, its named run and one outstanding per pair.
  'urgent-not-allowed', 'urgent-outstanding', 'urgent-unmeasured', 'urgent-wrong-run',
  // delivery
  'undeliverable',
  // done-authority
  'stale-tip', 'tip-unmeasurable', 'branch-unmeasurable', 'pr-regressed', 'pr-unmeasurable',
  'no-handoff-commit',
  // review-run verdicts (design 2026-09-14 §5.3)
  'stale-review', 'report-unreadable',
  // landing order wave 4 (D-7107): the radar has not measured the live tip yet. A verdict, not a counted refusal.
  'lineage-unmeasured',
] as const;
export type MailRejectCode = (typeof MAIL_REJECT_CODES)[number];

/**
 * The done-authority subset of `MAIL_REJECT_CODES` — the nine a wave-done claim
 * or a forward advance can be refused with, as distinct from the ingress,
 * peer-bound and delivery families above: four a work run's claim alone
 * (`stale-tip`, `pr-regressed`, `pr-unmeasurable`, `no-handoff-commit`), two
 * shared by the branch resolution both verifiers run (`tip-unmeasurable`,
 * `branch-unmeasurable`), two a review run's alone (`stale-review`,
 * `report-unreadable`) (D-2797), and one both verifiers share on a project the
 * operator opted in to the radar's lineage (`lineage-unmeasured`, landing order
 * wave 4): a verdict code, but NOT a refusal — see `DONE_REFUSAL_CODES`.
 *
 * The as-const idiom (`CLAIM_STATES`) rather than the union-first `PR_REASON_MAP`
 * one: the ARRAY is the single definition and the type follows it, because wave
 * 7's per-run health read needs the members at RUNTIME for a SQL `IN (...)` and a
 * hand-kept fourth copy is exactly what this replaces. It was spelled three times
 * — here, and as an identical `Extract<MailRejectCode, ...>` in both
 * `coord/close.ts` and `coord/fingerprint.ts` (D-1296).
 *
 * `satisfies readonly MailRejectCode[]` is the load-bearing clause: a typo, or a
 * member that leaves the parent union, is a compile error here — which a bare
 * `as const` could not catch.
 */
export const DONE_AUTHORITY_CODES = [
  'stale-tip', 'tip-unmeasurable', 'branch-unmeasurable', 'pr-regressed',
  'pr-unmeasurable', 'no-handoff-commit',
  // review-run verdicts (design 2026-09-14 §5.3)
  'stale-review', 'report-unreadable',
  // landing order wave 4 (D-7107)
  'lineage-unmeasured',
] as const satisfies readonly MailRejectCode[];
export type DoneRejectCode = (typeof DONE_AUTHORITY_CODES)[number];

/**
 * The done-authority codes that COUNT as a refusal (D-7107): every one but `lineage-unmeasured`, which is the radar's
 * timing and not a fact about the claim. Every refusal count reads this list and never `DONE_AUTHORITY_CODES`:
 * `closeRefusals`, `firstSubmission`, run health's `doneRejects` and `lastRejectCode`, and so the PWA chip. The
 * unmeasured answer is still recorded (`mail_rejections`) and mailed, so a re-sent `wave-done` still counts in
 * `waveDoneMails`. DERIVED by `.filter`, never typed out: `core-vocab.test.ts` reds on a hand-typed copy.
 */
export const DONE_REFUSAL_CODES: readonly Exclude<DoneRejectCode, 'lineage-unmeasured'>[] =
  DONE_AUTHORITY_CODES.filter((c): c is Exclude<DoneRejectCode, 'lineage-unmeasured'> => c !== 'lineage-unmeasured');

// NO `isDoneRejectCode` PREDICATE, deliberately. Every sibling vocabulary here
// exports one because something reads a raw string back through it; nothing does
// for this family — `mail_rejections.code` is read back UNTYPED on purpose
// (`CoordStore.rejections`), and the list's only consumer is a SQL `IN (...)`
// bind. A predicate with no caller is a guard that guards nothing and a second
// place for the members to be spelled. It shipped in this wave's first draft with
// zero callers and zero tests, and was deleted in review.

/** Routing spec 2026-09-14 §5.5 — the subject a worker's done-claim mail
 *  carries (`kind: 'status'`). ONE spelling: `runSignals` (`coord/store.ts`)
 *  selects on it and the skills quote it. `close.ts`'s `wave-done-rejected`
 *  is a different subject (the server's answer), deliberately not derived. */
export const WAVE_DONE_SUBJECT = 'wave-done';

/** The first-run suite word a worker reports (spec §6: "suite green on first
 *  run" is a QUALITY signal; fix rounds are counted on the spend side). */
export const SUITE_WORDS = ['green', 'red', 'unrun'] as const;
export type SuiteWord = (typeof SUITE_WORDS)[number];

/** The failure KIND a worker names when a check failed, so the coordinator can
 *  choose the escalation rung (spec §3 "Escalation"): `shallow` raises effort,
 *  `ceiling` raises class, `unclear` defaults to effort-first. */
export const FAILURE_KINDS = ['shallow', 'ceiling', 'unclear'] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];

/** ONE signal line, three answers, never two. `absent` is a worker that sent
 *  no such line (an older skill, or nothing to say); `unrecognised` is a line
 *  that WAS sent with a word outside the vocabulary — a mechanism defect to
 *  surface, which "absent" would hide. */
export type SignalLine<T extends string> =
  | { ok: true; value: T }
  | { ok: false; why: 'absent' }
  | { ok: false; why: 'unrecognised' };

export interface WaveDoneSignals {
  suite: SignalLine<SuiteWord>;
  failure: SignalLine<FailureKind>;
}

const SIGNAL_LINE = /^(suite|failure): (\S+)$/;

/**
 * Read the two signal lines off a `wave-done` body (spec §5.5): the FIRST two
 * lines only, in either order, exact grammar `key: word`. The walk stops at
 * the first line that is not a signal line, so a `suite:` inside later prose
 * or JSON is never read as a claim. The first of a repeated key wins.
 *
 * Never throws; never reads the envelope — the caller hands it `body`, which
 * `parseMailEnvelope` returns verbatim below the `--` terminator, or the
 * `mail.body` column, which is the same bytes.
 */
export function parseWaveDoneSignals(body: string): WaveDoneSignals {
  let suite: SignalLine<SuiteWord> = { ok: false, why: 'absent' };
  let failure: SignalLine<FailureKind> = { ok: false, why: 'absent' };
  for (const raw of body.split('\n', 2)) {
    const m = SIGNAL_LINE.exec(raw.replace(/\r$/, '').trimEnd());
    if (!m) break;
    const word = m[2] as string;
    if (m[1] === 'suite') {
      if (suite.ok || suite.why !== 'absent') continue;
      suite = (SUITE_WORDS as readonly string[]).includes(word)
        ? { ok: true, value: word as SuiteWord } : { ok: false, why: 'unrecognised' };
    } else {
      if (failure.ok || failure.why !== 'absent') continue;
      failure = (FAILURE_KINDS as readonly string[]).includes(word)
        ? { ok: true, value: word as FailureKind } : { ok: false, why: 'unrecognised' };
    }
  }
  return { suite, failure };
}

/**
 * The routing record's WRITABLE fields, in write order (routing spec
 * 2026-09-14 §5.3, slice 4). `ccdargv.ts`'s `routeFlags` walks this exact
 * array to build `--route field=value` pairs, so a field this array omits can
 * never reach the wire and a field it lists can never be spelled a second way
 * — ONE list, imported everywhere a caller needs the vocabulary rather than
 * retyped (`single-definition.test.ts` scans for a hand-written sibling).
 *
 * `degraded` and `inert` are ccd's OWN fields (routing spec §5.2) and are
 * deliberately absent: nothing on the wire ever sets them, so a body naming
 * either is `unknown-field`, the same refusal an unrecognised word gets.
 *
 * `browser` (D-8121) is `on`/`off`: whether the session's NEXT spawn starts the
 * browser MCP servers (absent: the box default, `CCRC_BROWSER_MCP_DEFAULT`). It
 * has no keystroke and is never applied live; `FleetSession.browserMcp` says
 * what the running pane's spawn applied.
 *
 * `profile`, `automem` and `compactwindow` (Overlord W1a, spec §3.6 H1) name the
 * launch profile a session's spawn applies: a `FLEET_ROLES` key, the memory choice
 * for `plain` (`on`/`off`), and Claude Code's own auto-compact window in tokens.
 * ccd renders them at every spawn (`_profile_spawn_compose`) from
 * `ccd/lib/launch-profiles.json`; like `browser`, none is applied live. They are
 * `ROUTE_LANE_ONLY_FIELDS`: no door's body may name them.
 *
 * `precompact` (Overlord W1a compaction, spec §3.3.4 C39) is `refuse`/`allow`: whether the session hook's PreCompact
 * refusal arm (`_hook_compact_refuse`) refuses a proactive automatic compaction, once a turn. Absent is dark. Its one
 * writer is the generations lane (the renewal hand-offs piece), so it is lane-only too.
 *
 * `poolset` and `acctorder` (the Overlord's W1, spec §3.4 C46 and C56) are the session's pool set, one token in
 * `shared/poolset.ts`'s spelling, and the Overlord's ordered account list, account ids joined by `,`. Their writers are
 * the designation's doors and the renewal lane, through `CCD_ARGV.routeSet`, so both are lane-only; ccd refuses either on
 * a `--route` at the mint (`_route_argv_check`), so only `ccd route --session` writes them, and an empty value clears them.
 * `profiledigest` (Overlord W1 sandbox, spec §3.6 H1) is the sha256 the server expects of the row `profile` names: while it
 * stands, ccd renders the row's surface whole or refuses the spawn. The launch-profile lane writes it (designation's create
 * is its one recorded second writer), and an empty value clears it.
 * `mailhold` (mid-turn mail spec 2026-11-19 §3.3) is the urgent-mail hold's lease, in `shared/mailHold.ts`'s grammar. Its
 * one writer is the mail-hold projection lane; ccd refuses it at the mint and from a session's shell, and an empty value
 * clears it.
 * `advisor` (coordinator advisor, D-8967) is `fable`/`opus`: the model a coordinator's next spawn passes as `--advisor`.
 * Its one writer is the launch-profile lane (`advisorFor`); ccd refuses it at the mint and from a session's shell, records
 * what each spawn applied in `$REG/<id>.advisorspawn`, and an empty value clears it.
 * `kit` (Kit W2, spec K8, K13; D-9193) is the kit a session is minted with: `v1:<mode>:<role>:<digest>:<name>=<version>,…`
 * (`server/src/kit/kitRoute.ts`, its one encoder and reader). Its one writer is the review dispatch's mint
 * (`ws-add --route kit=…`, behind `kit-route-v1`); ccd refuses it from `ccd route` in every form, so nothing changes it
 * after the mint, and ccd pins it at the session's first launch in `$REG/<id>.kitpin`. Lane-only by position: no door's
 * body may name it.
 */
export const ROUTE_WRITABLE_FIELDS = ['class', 'effort', 'subagent', 'workflow', 'compact', 'browser', 'profile', 'automem', 'compactwindow', 'precompact', 'poolset', 'acctorder', 'profiledigest', 'mailhold', 'advisor', 'kit'] as const;
/** The route fields only a server lane writes (Overlord W1a; "one writer per route field: the lane"): the launch-profile
 *  lane's four (`profiledigest` since the W1 sandbox), the generations lane's `precompact`, the pool set's two (W1),
 *  written by the designation's doors, the mail-hold projection's `mailhold`, and the coordinator advisor's `advisor`.
 *  `parseRouteFields`, the one door parse, refuses each as `lane-only` with a 400 naming it, at the operator's route
 *  door, the spawn and dispatch `route` bodies, and the coordinator's `POST /api/runs/:id/route`. The lane composes
 *  `CCD_ARGV.routeSet` itself and never passes a door. Derived: `ROUTE_WRITABLE_FIELDS` from `profile` on. */
export const ROUTE_LANE_ONLY_FIELDS: readonly RouteField[] = ROUTE_WRITABLE_FIELDS.slice(ROUTE_WRITABLE_FIELDS.indexOf('profile'));
export type RouteField = (typeof ROUTE_WRITABLE_FIELDS)[number];
export type RouteFields = Partial<Record<RouteField, string>>;

/**
 * Every one of the SEVEN files a session's routing record reads from
 * (routing slice 6, Task 4, ruling S6-R5): the five `ROUTE_WRITABLE_FIELDS`
 * a route WRITE may name, plus the two ccd writes for status —
 * `.degraded`/`.inert` — that a route WRITE may never name (see
 * `ROUTE_WRITABLE_FIELDS`'s own docstring). Derived from `ROUTE_WRITABLE_FIELDS`,
 * not a second hand-typed list, so `single-definition.test.ts`'s census
 * still sees one vocabulary. This is the vocabulary `FleetSession.route.unreadable`
 * names FROM — a route READ can fail on any of the seven, not only the five
 * a caller may write.
 */
export const ROUTE_READ_FIELDS = [...ROUTE_WRITABLE_FIELDS, 'degraded', 'inert'] as const;
export type RouteReadField = (typeof ROUTE_READ_FIELDS)[number];

/** `parseRouteFields`'s OWN ingress bound (this brief's, not a mirror of a
 *  ccd check): a body-level SHAPE cap, 32 bytes measured with `TextEncoder`
 *  (bytes, not `.length`, for the same reason `ccd/ccd`'s `_route_bytes`
 *  counts bytes for its refusal messages — a UTF-8 value's byte count and
 *  character count differ). Measured against the real binary: neither
 *  `_route_valid` (closed-vocabulary lookups only,
 *  no length check) nor `_route_argv_check` (which
 *  calls `_route_bytes` only to RENDER a byte count inside an already-decided
 *  refusal) enforces a byte cap on a `--route` value — so this constant has
 *  no counterpart on the box and is not "the same 32 bytes" as anything ccd
 *  does; it exists solely so a wildly oversized body is refused before the
 *  round trip. ccd's own vocabulary check is still the sole authority on
 *  whether a value is a valid `class`/`effort`/etc. */
const ROUTE_VALUE_MAX_BYTES = 32;

/** SHAPE-only guard, this brief's OWN, not a mirror of a ccd validator: a
 *  blank value or one carrying a control character is refused here before a
 *  malformed body reaches the fleet. Measured against the real binary: the
 *  only `[[:cntrl:]]` guard over a `--route` VALUE anywhere in `ccd/ccd` is
 *  `cmd_route`'s over `--actor`/`--reason` (guarding
 *  free-form log text against a forged journal line) — `_route_valid` has no
 *  control-character arm at all, since it only ever looks a value up in a
 *  closed vocabulary. */
export const ROUTE_CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

/**
 * SHAPE only — known keys, non-empty strings, no control characters, ≤ 32
 * bytes each. The VALUES themselves (is `opus` a real class? is `high` a real
 * effort rung?) are ccd's to refuse (`_route_valid` on the box), never
 * duplicated here: this function's whole job is to keep a malformed body from
 * reaching the fleet at all, not to pre-validate ccd's own vocabulary.
 *
 * `why` is `not-object` for a body that is not a plain object at all (an
 * array, a primitive, `null`); `unknown-field`/`bad-value` name the offending
 * `field` — two conditions a caller must be able to tell apart, so they never
 * collapse onto one bare `false`. `lane-only` names a `ROUTE_LANE_ONLY_FIELDS`
 * member: a real field, but one no door may write (every caller of this parse
 * is a door).
 */
export type RouteFieldsParse =
  | { ok: true; route: RouteFields }
  | { ok: false; why: 'not-object' | 'unknown-field' | 'bad-value' | 'lane-only'; field?: string };

export function parseRouteFields(v: unknown): RouteFieldsParse {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    return { ok: false, why: 'not-object' };
  }
  const route: RouteFields = {};
  for (const [field, value] of Object.entries(v as Record<string, unknown>)) {
    if (!(ROUTE_WRITABLE_FIELDS as readonly string[]).includes(field)) {
      return { ok: false, why: 'unknown-field', field };
    }
    if (ROUTE_LANE_ONLY_FIELDS.includes(field as RouteField)) return { ok: false, why: 'lane-only', field };
    if (typeof value !== 'string' || value.length === 0 || ROUTE_CONTROL_CHAR_RE.test(value)
        // `TextEncoder`, not `.length`: a web global, not `node:*` — L0 may
        // use it, and `.length` counts UTF-16 units, which would let a
        // multi-byte value slip under a cap measured in bytes everywhere else
        // in this file (`WORK_ITEM_TITLE_MAX`'s own reasoning).
        || new TextEncoder().encode(value).length > ROUTE_VALUE_MAX_BYTES) {
      return { ok: false, why: 'bad-value', field };
    }
    route[field as RouteField] = value;
  }
  return { ok: true, route };
}

/**
 * The ONE spelling of a route refusal's `detail` string (routing spec §5.3,
 * slice 4, fix round 2, finding #2 / controller ruling S4-R6). Two callers
 * refuse a malformed `route` body in two different CURRENCIES — `server.ts`'s
 * operator doors reply 400 with a `detail` field, `dispatch.ts` returns a
 * typed `DispatchOutcome` carrying one — and that divergence is deliberate
 * and stays at the call sites. The GRAMMAR of the sentence is not a
 * divergence: it was written out twice, character for character, and a
 * reworded `why` on one side would have silently produced two dialects of
 * the same refusal. It lives here, beside the parse whose fields it renders.
 *
 * The `field`-less arm is real: `not-object` names no field (there was no
 * object to have one), so appending an empty suffix is the honest rendering
 * rather than the word `undefined`.
 */
export function routeParseDetail(p: Extract<RouteFieldsParse, { ok: false }>): string {
  return `route: ${routeParseWhy(p)}`;
}

/** The refusal's words after its prefix: the `why`, then the field when there is one. The ONE spelling of that suffix, which
 *  `routeParseDetail` prefixes with `route:` and the coordinator's `POST /api/runs/:id/route` with `field/value invalid:`
 *  (`parseRouteRequest`; review 1970 N2), so neither door re-spells the field rule. */
export function routeParseWhy(p: Extract<RouteFieldsParse, { ok: false }>): string {
  return p.why + (p.field === undefined ? '' : ` ${p.field}`);
}

/**
 * The ONE spelling of "a parsed route that named no field is the same thing
 * as no route at all" (fix round 2, finding #2 / S4-R6), the second verbatim
 * duplicate between `server.ts` and `dispatch.ts`.
 *
 * `{}` PARSES FINE — it is a real, distinct value from "never asked", meaning
 * a caller handed up a route body that named nothing — but every downstream
 * consumer treats it identically to `null`: `routeFlags(null)` and
 * `routeFlags({})` both contribute zero tokens, there is no capability to
 * gate on a flag that will never be sent, and there is no omission to
 * journal. Collapsing the two HERE is therefore not an adapter narrowing a
 * distinction it received — nothing downstream can act on the difference —
 * and doing it in one place keeps both callers' `null` meaning the same word.
 */
export function routeFieldsOrNull(r: RouteFields): RouteFields | null {
  return Object.keys(r).length > 0 ? r : null;
}

/** D-8121: a route with its `browser` field kept only when the box takes it (`browser-route-v1`; the caller measures
 *  the cap). `dropped` is true when the field was there and is not sent, so the caller can journal the omission; a route
 *  left with no field is `null`, `routeFieldsOrNull`'s collapse. */
export function routeForBrowserCap(r: RouteFields | null, browserOk: boolean): { route: RouteFields | null; dropped: boolean } {
  if (r === null || r.browser === undefined || browserOk) return { route: r, dropped: false };
  const { browser: _dropped, ...rest } = r;
  return { route: routeFieldsOrNull(rest), dropped: true };
}

/**
 * Every TYPED run-refusal code declared for `POST /api/runs`,
 * `POST /api/runs/:id/dispatch`, `POST /api/runs/:id/close` and
 * `POST /api/runs/:id/advance` (`server/src/coord/routes.ts`) THAT IS NOT
 * ALREADY A `MailRejectCode` — the done-authority re-measurement codes
 * (`stale-tip`/`tip-unmeasurable`/`pr-regressed`/`pr-unmeasurable`/
 * `no-handoff-commit`) and `unknown-run`/`oversize` are shared verbatim with
 * the mail routes (`verifyDone` backs both `POST .../close` and
 * `POST .../advance`, and both re-use `MailRejectCode` for it) and are
 * DELIBERATELY not repeated here — a run refusal is either a member of this
 * union or of `MAIL_REJECT_CODES`, never both, so the two are checked
 * TOGETHER by the scanner below rather than merged into one list.
 *
 * NOT the complete set of ways those four routes can refuse a request: none
 * of `error:'unsupported'` (501, an unsupported ccd verb), `error:'bad-request'`
 * (400, a malformed body) or a bare 502 `{ok:false, stderr}` (a failed fleet
 * act) carries a code from this union, from `MailRejectCode`, or from
 * anywhere else — those are a separate, untyped refusal shape, and a caller
 * that assumes every non-2xx response here carries a `RunRefuseCode` is wrong.
 *
 * `Record<RunRefuseCode, true>` is the `PR_REASON_MAP` idiom (above), but a
 * NARROWER guarantee than that idiom's own docstring claims for itself: it
 * is a compile error HERE for this list to lose a member `RUN_REFUSE_CODE_MAP`
 * still has, or to gain one it does not. It is NOT a compile error — or any
 * error — at a call site that actually SENDS a refusal: no route in
 * `server/src` types its `refused`/`error` field as `RunRefuseCode`, every
 * one sends a bare inline string literal, so a route emitting a code this
 * union has never seen is not caught here. The one runtime check on the
 * PRODUCER side is `mail-routes.test.ts`'s kebab-token scanner, and it
 * cannot see a single-word code by construction (it matches only hyphenated
 * tokens) — `paused`, a member of this very union, is invisible to it.
 * Twenty-one codes exist below today; the next new one would be the
 * twenty-second, not the ninth.
 *
 * `hold-oversize` is the complete session-card reason refusing before a run
 * or fleet act can create a hold the hook cannot display. `hold-invalid` is
 * the separate grammar/domain refusal: the serialized slug or an included
 * wave, denominator, or run id cannot be accepted by the hook. Both differ
 * from `oversize`, which names mail bytes and is shared with mail ingress.
 *
 * `claimant-is-a-worker` (spec 2026-09-16 §12) refuses `POST /api/runs` when
 * ANY non-terminal run names `claimedBy` as its `sessionId` and is claimed by
 * somebody else — EVERY open claimant of that session is read, never only the
 * newest, because one session can be the worker of several open runs at once
 * (the coordinator protocol opens wave N+1 before closing wave N). A
 * dispatched worker may not coordinate, because the board draws ONE level of
 * bracket and a real chain would render its middle session detached (the
 * operator's own report). `by` names the newest such coordinator. A
 * self-claimed run and an ownerless open run are both admitted (D-3012); a
 * finished worker is not a worker.
 *
 * `project-mismatch` is cross-repo programmes' first guard (design
 * 2026-09-08 §3 F1). A programme's waves may run in any project, but a
 * SESSION's workspace is a git worktree in exactly one repository, and until
 * this code existed the "same `sessionId`, same workspace" idiom crossed
 * repos with nothing to stop it — the mismatch surfaced one advance later as
 * a `tip-unmeasurable` naming a branch and a project the coordinator did not
 * expect. It is emitted at TWO sites for the same fact measured two ways:
 * `POST /api/runs` reads this store's own history (`sessionProject`), and
 * `POST /api/runs/:id/dispatch`'s resume arm reads the live registry record.
 * Its body carries `by`, the project the session actually belongs to, so the
 * coordinator's report names the repo rather than the surprise.
 *
 * `home-mismatch` is its sibling and NOT a flavour of it (design §3 F2). A
 * programme has ONE home — the project whose repository holds its ledger,
 * spec and plan — and a later open naming a different one is refused rather
 * than allowed to move it. The two are separate codes because the caller acts
 * on them completely differently: `project-mismatch` says "open this wave
 * without a `sessionId` and spawn fresh in the target repo", while
 * `home-mismatch` says "you are addressing the wrong programme, or you typed
 * the wrong home" — the wave does not move, the programme does not move, and
 * `by` names the home this programme has carried since its first open.
 *
 * `hookstate-unmeasurable` is `worker-busy`'s twin at the same gate and the
 * distinction between them is the whole of D-115: `worker-busy` asserts a
 * MEASUREMENT — the session's hookstate was read and says it is mid-turn —
 * while this one asserts that no measurement happened at all, because the
 * file could not be read (`hookstate.ts`'s `HookStateRead`). They are
 * separate codes rather than one because the recovery differs: a coordinator
 * waits out a `worker-busy` and the turn ends on its own, but waiting out an
 * unreadable registry file changes nothing on the fleet. Emphatically NOT
 * `registry-unmeasurable`, whose own recovery rule ("never a blind retry — it
 * can ORPHAN a workspace `ccd ws-add` already spawned", `coordinator-skill/
 * references/wave-lifecycle.md` §2) is about a refusal that lands AFTER a
 * spawn; this one lands after a RESUME, with nothing minted and nothing to
 * strand.
 *
 * The last two are the ledger's (Build 4, spec §3.2): `unknown-item` — "an
 * item id that is not THIS RUN's", 404 — and `item-terminal` — the item
 * already settled, 409, refused rather than silently applied.
 *
 * `review-in-flight` — a second non-terminal review run named the same
 * `reviews`, or a send-back while one is open (design 2026-09-14 §5.1, §9
 * invariant 3).
 *
 * `cap-review-rounds` (D-6795) — the work run already has `REVIEW_ROUND_CAP` review runs, and the operator has
 * not lifted the cap for it; the open is refused, an ask is raised once, and `by` carries the round count.
 *
 * `workspace-spent` and `spent-unmeasured` are rule 3 of the child-reclamation
 * programme (spec 2026-09-22 §5.3-§5.4): a CHILD — a workspace the server
 * minted for a run and marked `$REG/<id>.child` at creation — carries at most
 * one PR, so once its branch has had one (open, draft, merged or closed) no
 * further run may bind it. ONE gate emits both (`coord/childBind.ts`), at TWO
 * doors: `POST /api/runs` naming a `sessionId`, before any row exists, and
 * `POST /api/runs/:id/dispatch`'s resume arm, before `ensure`. Two codes and
 * not one with a detail, because the caller acts on them in OPPOSITE
 * directions: `workspace-spent` (with `pr`) says "drop the `sessionId`; a
 * fresh child will be minted" — and at dispatch the server has already done
 * so, reporting `unbound` — while `spent-unmeasured` (with `detail`) says "the
 * evidence could not be read; retry, and do NOT drop the `sessionId` on this
 * account", because an unreadable marker or ledger is not a spent one. A
 * workspace with no marker is refused only when the registry cannot be listed.
 *
 * `self-dispatch` (D-6096) — a plain `POST /api/runs/:id/dispatch` of a run whose bound session IS its claimant: it
 * would `ensure`, hold and `/clear` the coordinator's own workspace. Refused before any read or fleet act, with a
 * `detail` naming the other door: the same route with `inPlace: true`, `by`, `byUuid` and the sibling worktree's
 * `branch`, which binds the run to its claimant with no fleet act at all.
 *
 * `status-unmeasurable` and `worker-starting` are the dispatch resume arm's
 * live gate (D-5238): the `/clear` is typed only when the fail-closed turn
 * verdict (`turnVerdictFor`, `server/src/turnverdict.ts`) reads `idle`.
 * `status-unmeasurable` — the session's live file (or its pane) could not be
 * read, so whether it is mid-turn was never measured: `hookstate-unmeasurable`'s
 * twin one read further, with the same retry-once-then-report rule.
 * `worker-starting` — the pane THIS dispatch's `ensure` just started has not
 * published its live file yet, within the server's bounded wait: nothing was
 * held, cleared or sent and the run is untouched, so the dispatch is simply
 * sent again (the only way a spawn slower than the wait completes).
 */
export type RunRefuseCode =
  | 'claimed-by-another' | 'paused' | 'mail-disabled' | 'cap-concurrency'
  | 'ambiguous-dispatch' | 'worker-busy' | 'hookstate-unmeasurable' | 'not-dispatched'
  | 'prhistory-unreadable' | 'bad-transition' | 'unknown-item' | 'item-terminal'
  | 'project-mismatch' | 'home-mismatch' | 'hold-oversize' | 'hold-invalid' | 'review-in-flight'
  | 'claimant-is-a-worker' | 'workspace-spent' | 'spent-unmeasured'
  | 'status-unmeasurable' | 'worker-starting' | 'attribution-required' | 'not-a-child'   // the last two: D-5298
  | 'cap-review-rounds'   // D-6795: a fourth review run for one work run
  | 'ejection-not-merging'   // D-7619: an ejection body on a run not at merging
  | 'intent-held'   // D-8085: another programme's run holds a landing intent this dispatch names
  // D-8181: the plan's refusals of a run (Linear hierarchy design): the wave names no planned epic, the programme has no
  // plan, the reserved programme, a ticket another run holds or that is dropped, and a plan the coordinator closed.
  | 'wave-epic-mismatch' | 'plan-missing' | 'reserved-programme' | 'ticket-unavailable' | 'plan-closed'
  // Programme work map WM1 (D-8727, spec 2026-11-16 §4.1 D10): in a plan that declares a phase, a work run with no ticket
  // into an epic with an open declared ticket no run holds must name one.
  // D-6096: `self-dispatch`, a plain dispatch of a run onto the session that claims it; bind it in place instead.
  // Programme lifecycle W1 (D-8983, D-8993): the lifecycle's open refusals, spelled in `shared/programmeLifecycle.ts`.
  | 'ticket-required' | 'self-dispatch' | ProgrammeRunRefuseCode;

const RUN_REFUSE_CODE_MAP: Record<RunRefuseCode, true> = {
  'claimed-by-another': true, paused: true, 'mail-disabled': true, 'cap-concurrency': true,
  'ambiguous-dispatch': true, 'worker-busy': true,
  'hookstate-unmeasurable': true, 'not-dispatched': true,
  'prhistory-unreadable': true, 'bad-transition': true, 'unknown-item': true, 'item-terminal': true,
  'project-mismatch': true, 'home-mismatch': true, 'hold-oversize': true, 'hold-invalid': true,
  'review-in-flight': true, 'claimant-is-a-worker': true,
  'workspace-spent': true, 'spent-unmeasured': true,
  'status-unmeasurable': true, 'worker-starting': true, 'attribution-required': true, 'not-a-child': true,
  'cap-review-rounds': true, 'ejection-not-merging': true, 'intent-held': true,
  'wave-epic-mismatch': true, 'plan-missing': true, 'reserved-programme': true, 'ticket-unavailable': true, 'plan-closed': true,
  'ticket-required': true, 'self-dispatch': true, ...PROGRAMME_RUN_REFUSAL_MAP,
};
export const RUN_REFUSE_CODES: readonly RunRefuseCode[] = Object.keys(RUN_REFUSE_CODE_MAP) as RunRefuseCode[];

/**
 * WHAT REFUSED A DELIVERY, when the refusal was ordinary.
 *
 * D-792. `sweepMail`'s ladder has ten refusal paths and two of them record
 * anything. The silence is correct as a SCHEDULING decision — those gates are
 * expected to hold indefinitely for a session that is merely busy, and
 * charging them toward `MAIL_MAX_ATTEMPTS` would park the mail of every busy
 * worker. But "must not park" was implemented as "must not be written down",
 * and those are two different requirements: a delivery sat `delivered` with
 * `attempts: 0` for ELEVEN HOURS, re-selected and refused on every
 * `MAIL_SWEEP_MS` tick — on the order of 4,000 times — while `GET /api/peers`
 * called the session `deliverable: 'yes'`, the run showed a tidy
 * `unreadMail: 1`, and nothing anywhere named the gate.
 *
 * ONE MEMBER PER CONDITION, not per `continue`. `if (!pid || !cfgDir)` folds
 * two an operator acts on completely differently — the pane is gone, versus
 * this wrapper resolves to no config dir, which is a ROSTER problem — so they
 * are `no-pane` and `no-config-dir` here and the ladder splits to match.
 *
 * NOT A SCHEDULING INPUT. Nothing reads this to decide whether, when or how
 * often to deliver; it is written after the decision has already been made and
 * exists so a human can tell "waiting" from "wedged".
 */
export type MailGate =
  | 'same-sweep' | 'in-flight' | 'cooldown'
  | 'registry-absent' | 'registry-unmeasurable'
  | 'tmux-gone' | 'session-dead' | 'tmux-unknown' | 'hibernated'   // D-5242: asleep, never parked — the mail lane wakes it
  // D-8122: asleep, and its wake waits on the node's memory gate (pressure at the gate level, or headroom under the floor)
  | 'wake-pressure'
  | 'pending-ask' | 'no-pane' | 'no-config-dir'
  | 'not-idle' | 'not-quiet' | 'turn-mark-unreadable'
  // D-5840 (D-5838): an `enter-ignored` PARK whose recipient's box still holds what it
  // held at the park — our own nudge, unsubmitted. Nothing is pressed or typed.
  | 'parked'
  // D-5912: the send's `onDraft: 'stash'` refused — a stash already held (`stash-occupied`), or the box did not
  // empty after `C-s` (`stash-failed`). Recorded after the send, beside its `lastError`.
  | 'stash-failed' | 'stash-occupied'
  // Overlord W1a, the renewal act: the recipient's generation is renewing (`draining` to `probing`), so its mail waits
  // until it is proven again (`renewalHoldsMail`); the handover ask passes while the note is asked for, and the probe notice
  // in `probing` (wave 350).
  | 'renewing';

/** Total, so a refusal path added to `sweepMail` without a member here is a
 *  TS2739 rather than a silent hole — the `RUN_REFUSE_CODE_MAP` shape, and the
 *  reason `single-definition.test.ts` forbids a second hand-written copy. */
const MAIL_GATE_MAP: Record<MailGate, true> = {
  'same-sweep': true, 'in-flight': true, cooldown: true,
  'registry-absent': true, 'registry-unmeasurable': true,
  'tmux-gone': true, 'session-dead': true, 'tmux-unknown': true, hibernated: true, 'wake-pressure': true,
  'pending-ask': true, 'no-pane': true, 'no-config-dir': true,
  'not-idle': true, 'not-quiet': true, 'turn-mark-unreadable': true, parked: true,
  'stash-failed': true, 'stash-occupied': true, renewing: true,
};
export const MAIL_GATES: readonly MailGate[] = Object.keys(MAIL_GATE_MAP) as MailGate[];

export function isMailGate(v: unknown): v is MailGate {
  return typeof v === 'string' && (MAIL_GATES as readonly string[]).includes(v);
}

/** The validator that goes with the list — `isPrReason`'s own shape and the
 *  same reason: `unknown` in, so nothing is smuggled past by claiming it is
 *  already a code, and the CONSTANT is cast rather than the input. */
export function isRunRefuseCode(v: unknown): v is RunRefuseCode {
  return typeof v === 'string' && (RUN_REFUSE_CODES as readonly string[]).includes(v);
}

/**
 * Build 9's synchronous coordination refusals — the peers/claims/ledger routes'
 * own vocabulary (`coord/routes.ts`), a FIFTH union through
 * `mail-routes.test.ts`'s kebab scanner, checked together with the other four
 * and never merged: a claim refusal is not a mail rejection (nothing is
 * recorded or replayed — the 4xx lands in the live caller's hand,
 * synchronously, which is D10's whole bargain), not a run refusal, and not a
 * gap reason. Admitted through this exported guard rather than the scanner's
 * `NOT_CODES` allowlist, for the reason the `LifecycleGapReason` entry there
 * states: a guard accepts a member added later and still rejects a typo'd one.
 *
 *   unknown-session — GET /api/peers?of= names no registry row. Absence is
 *                     measured against the directory LISTING; an unlistable
 *                     registry is `registry-unmeasurable`, never this (D-37)
 *   claim-conflict  — POST /api/claims lost the race; the 409 names EVERY
 *                     conflicting path and hands each holder's address (D12)
 *   bad-path        — a claim on '.' or '' or a path that escapes the repo;
 *                     claiming the whole repo IS the module wedge
 *   unknown-claim   — release/break: no such claim id
 *   not-owner       — release: the claim is live and not yours; heldBy names who
 *   claim-terminal  — release/break: the row already ended; state rides along.
 *                     Lapse-don't-delete (D12) is why this arm exists at all
 *   not-seeded      — the allocator refuses before sweepLedgerFloor has scanned
 *                     the project (D13: fail shut, never mint from a guess)
 *
 * Producers land across wave 7 (Tasks 18-20); `claims-envelope.test.ts` pins
 * the producer direction once all seven exist.
 */
export const CLAIM_REFUSE_CODES = [
  'unknown-session', 'claim-conflict', 'bad-path', 'unknown-claim', 'not-owner',
  'claim-terminal', 'not-seeded',
] as const;
export type ClaimRefuseCode = (typeof CLAIM_REFUSE_CODES)[number];
export function isClaimRefuseCode(v: unknown): v is ClaimRefuseCode {
  return typeof v === 'string' && (CLAIM_REFUSE_CODES as readonly string[]).includes(v);
}

/** SIXTH typed refusal union, admitted to `mail-routes.test.ts`'s kebab scanner
 *  through its own exported guard exactly as `isLifecycleGapReason`,
 *  `isClaimRefuseCode` and `isSessionLifecycle` were (`:474-493`) — a guard, never
 *  a `NOT_CODES` entry, for the reason that file already states: an allowlist
 *  accepts one spelling for ever, a guard accepts a member added later and still
 *  rejects a typo'd one.
 *
 *  NOT A `RunRefuseCode`, and the exclusion is load-bearing rather than tidy:
 *  `server/test/coordinator-skill.test.ts` loops every member of THAT union and
 *  requires each to be named somewhere in the coordinator corpus. This door's whole
 *  obligation is the opposite — the corpus must not teach a coordinator to reach for
 *  it, because it is the OPERATOR's act on a coordinator that is already dead, and a
 *  live coordinator reading about it has found a recovery for a problem it does not
 *  have. Membership here would drag the word into that corpus by force of a passing
 *  test, which is exactly backwards: the census would be satisfied and the design
 *  broken. (D-1127.)
 *
 *    claimant-alive — the run's current claimant was MEASURED and answers alive.
 *                     Refused, 409, and the answer carries `by` plus the sentence
 *                     that reached it: a live tmux pane and a gone-but-restarting
 *                     lifecycle are the same ANSWER told apart by evidence, not by
 *                     a fourth code nobody would branch on
 *    no-claimant    — the run names nobody. Distinct from `unknown-run` (there is no
 *                     such run) and from `unknown-session` (the NEW claimant has no
 *                     registry row): three different things to fix, never one code
 *    heir-is-a-worker — the NEW claimant is the worker of somebody ELSE's open
 *                     run (spec §12): a worker may not inherit a programme
 *                     any more than open one. 409, `by` names that coordinator,
 *                     the newest of them. EVERY open run naming the heir is
 *                     read, never only the newest, which is what makes the
 *                     admission exact: the reclaim goes through only when every
 *                     one of those runs is claimed by the coordinator being
 *                     REPLACED, or by the heir itself. A finished worker is not
 *                     a worker; a self-claimed run is admitted (D-3012); and at
 *                     the RECLAIM door only, so is an heir whose coordinators
 *                     are all the claimant being replaced — a programme's own
 *                     worker may inherit it (D-3028), while an heir a THIRD
 *                     coordinator's open run still binds may not */
export type ReclaimRefuseCode = 'claimant-alive' | 'no-claimant' | 'heir-is-a-worker';
const RECLAIM_REFUSE_CODE_MAP: Record<ReclaimRefuseCode, true> =
  { 'claimant-alive': true, 'no-claimant': true, 'heir-is-a-worker': true };
export const RECLAIM_REFUSE_CODES: readonly ReclaimRefuseCode[] =
  Object.keys(RECLAIM_REFUSE_CODE_MAP) as ReclaimRefuseCode[];
/** `hasOwnProperty`, not `in` and not `MAP[v]`: `'toString' in RECLAIM_REFUSE_CODE_MAP`
 *  is TRUE, and a refusal vocabulary that answers yes to half of `Object.prototype`
 *  is a 409 body naming `constructor` as a code. The four sibling guards spell
 *  `.includes(v)` over their array and are safe for the same reason by a different
 *  route; this one takes the map it already has. */
export function isReclaimRefuseCode(v: unknown): v is ReclaimRefuseCode {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(RECLAIM_REFUSE_CODE_MAP, v);
}

/** Work-item counts for one run. `items`, never `tasks` (D-7). */
export interface RunItemTally { done: number; total: number }

/** One run, as `/ws/fleet`'s `runs` frame and `GET /api/runs` carry it.
 *  Deliberately flat and deliberately small: this rides the fleet socket
 *  alongside a full session snapshot on every change. */
/**
 * Per-run health facts the `/runs` board renders as a compact warn row (F7).
 * Every wedge below was previously discoverable only by reading /mail or the
 * database by hand: a parked delivery, a replay count climbing toward the
 * 20-attempt ceiling, a repeated done-claim refusal, a dispatch whose brief was
 * never queued, and a coordinator that was never briefed at all.
 *
 * ADDITIVE; `FLEET_PROTO` is deliberately NOT bumped. An older server omits the
 * whole object and the PWA renders NOTHING — never "no wedge here", which is a
 * claim this build would be making on that server's behalf.
 *
 * EVERY MEMBER IS A COUNT, A CODE OR A STORED TIMESTAMP — never an age, and that
 * is a hard constraint rather than a preference. The WS `runs` frame is dropped
 * from the broadcast when its JSON is unchanged (`server/test/fleetws.test.ts`),
 * so a field carrying a clock would differ on every tick, defeat that dedupe and
 * turn an idle fleet into a broadcast storm — a performance regression shaped
 * exactly like a feature. The thresholds therefore live in the renderer, which is
 * the `SPAWN_STALL_MS` precedent (D-1300).
 */
export interface RunHealth {
  /** Deliveries of this run's mail still `queued` or `delivered`. */
  readonly mailOutstanding: number;
  /** Deliveries PARKED — `rejected` — for a reason that is NOT a deliberate
   *  cancel: every reason named by `store.ts`'s `DELIBERATE_CANCEL_ERRORS_SQL`
   *  is excluded (PR #75 review round 1, store-7) — a `run closed` park (the
   *  run ended), a `coordinator reclaimed` park (a chair changed hands), a
   *  `recipient rebound` park (a worker was re-bound to a new session,
   *  cross-repo §4) and a `child workspace reclaimed` park (the server
   *  reclaimed a finished child, spec 2026-09-22 §5.6) are all the machinery
   *  working as designed, and reporting any of them would announce a change
   *  that has already been handled.
   *
   *  NOT the parked STATE below: this count is the older sense of the word, a
   *  delivery the lane gave up on and rejected, and it stays exactly that. A park a
   *  later delivery revives (D-5914) is not counted: its heir carries the message
   *  now, in `mailOutstanding` until it is acked, so one message is one count. */
  readonly mailParked: number;
  /** Deliveries of this run's mail still OUTSTANDING and PARKED (D-5838,
   *  #754; a field of its own, not a second sense of `mailParked`, D-5839): the recipient is alive, its input box would not take the
   *  nudge, and the lane is waiting for the box to change (or its retry timer)
   *  to deliver it — not lost, and not yet delivered. OPTIONAL because an older
   *  server omits it; absence means "nothing to say", never zero. */
  readonly mailParkedLive?: number;
  /** MAX(`replayCount`) across this run's deliveries. Mail 120 reached 722
   *  delivery attempts and mail 129 reached 911, each arriving after the work it
   *  was meant to steer; this is the number that was climbing the whole time
   *  while nothing on any surface showed it. MAX and not SUM: one message nearing
   *  the ceiling is the signal, and quiet siblings must not dilute it. */
  readonly mailReplayMax: number;
  /** How many done-authority refusals this run has collected
   *  (`DONE_REFUSAL_CODES`: the authority codes less `lineage-unmeasured`, which is
   *  the radar's timing and no refusal); other reject families are not counted. */
  readonly doneRejects: number;
  /** The newest one's code, or null when there are none. FREE TEXT on the wire in
   *  `MailSummary.lastError`'s sense — `mail_rejections.code` is stored
   *  unvalidated and read back as a raw string, so a client may DISPLAY this and
   *  must never key a total `Record<..., ...>` off it. */
  readonly lastRejectCode: string | null;
  /** What this run's last committed dispatch DECIDED about the brief.
   *  `null` is a THIRD condition and not a flavour of `false`: no dispatch has
   *  committed, or the row predates migration 7. `false` means a dispatch ran and
   *  queued no brief — the state that previously left no trace at all (D-1298). */
  readonly briefQueued: boolean | null;
  /** The `sendPrompt` refusal code that made `briefQueued` false, or null. Free
   *  text, on `lastError`'s terms. */
  readonly clearError: string | null;
  /** When the OLDEST unacked `program-kickoff` addressed to this run's
   *  `claimedBy` was first sent, or null when there is none. A timestamp, never a
   *  verdict — the renderer owns the threshold.
   *
   *  "UNACKED" AND NOT "STILL BEING RETRIED" (D-1318). A kickoff that parked —
   *  the replay ceiling, a recipient the registry no longer lists — is still a
   *  kickoff nobody ever acked, and the first version of this field went null the
   *  moment the lane gave up, which is the one moment the wedge became permanent.
   *  Null here means acked, or no coordinator, or a park the store treats as a
   *  DECISION (a reclaim cancelling the dead chair's kickoff before mailing the
   *  new one) — three conditions a caller renders identically, and deliberately:
   *  none of them is "somebody is stuck". */
  readonly coordKickoffPendingSince: number | null;
}

/* ── child-workspace reclamation: the closed run's chip (wave 5, spec §5.9) ── */

/**
 * What became of a CHILD workspace once its run closed, in the five words spec
 * §5.9 names. THE SERVER CHOOSES THE WORD AND COMPOSES THE SENTENCE
 * (`childReclaimStatus`, `server/src/coord/childReclaim.ts`). The PWA renders
 * both and maps no ws-reclaim refusal token itself. Several of that verb's
 * tokens share names with the audit's, whose sentences are server-only, and the
 * PWA-reachable journal words (`LC_REFUSAL_WORD`) are held DISJOINT from them by
 * a red suite. So the phone can say the server's sentence only by being
 * handed it.
 *
 * Spelled ONCE, as the keys of a total table. `CHILD_RECLAIM_WORDS` is derived
 * (`single-definition`'s doctrine), so adding a word here is a compile error at
 * every total `Record<ChildReclaimWord, …>` the PWA keeps.
 */
export type ChildReclaimWord = 'reclaimed' | 'pending' | 'deferred' | 'paused' | 'refused';
const CHILD_RECLAIM_WORD_TABLE: Readonly<Record<ChildReclaimWord, true>> = {
  reclaimed: true, pending: true, deferred: true, paused: true, refused: true,
};
export const CHILD_RECLAIM_WORDS: readonly ChildReclaimWord[] =
  Object.keys(CHILD_RECLAIM_WORD_TABLE) as ChildReclaimWord[];
/** Use THIS, never `CHILD_RECLAIM_WORDS.includes(x as ChildReclaimWord)` — `isRunState`'s rule. */
export function isChildReclaimWord(v: unknown): v is ChildReclaimWord {
  return typeof v === 'string' && (CHILD_RECLAIM_WORDS as readonly string[]).includes(v);
}

/**
 * One closed run's chip. `sentence` is the server's, verbatim. It is null only
 * where the server had none to give. `at` is epoch ms, and its source depends
 * on the word:
 *   • a word read off the lifecycle mirror takes the journal event's own `at`
 *     (ccd's clock), and is null when the line carried none. A failure run
 *     past the ceiling takes the `at` of the run's first placed line instead;
 *   • a defer the sweep is holding takes the sweep's FIRST deferral of any kind
 *     (the server's clock), never the presence-only clock of the defer ceiling;
 *   • every other word has `at: null`.
 * It is NEVER `ingestedAt`, which is the mirror's own clock and never an event
 * time (D8).
 */
export interface ChildReclaimStatus {
  readonly word: ChildReclaimWord;
  readonly sentence: string | null;
  readonly at: number | null;
}

/**
 * A work run's review-round cap (D-6909, building on D-6795): how many review runs name it, the cap, and when the
 * cap's ask was raised (the refused fourth open) and lifted (the operator's `POST /api/coord/review-cap`). Both times
 * are epoch ms on the server's clock, and null until that event. Only a work run carries one.
 */
export interface ReviewCapStatus {
  rounds: number;
  /** The EFFECTIVE cap (`effectiveReviewCap(granted)`, D-8125): the base cap plus the rounds the run's coordinator has
   *  granted. An older server sends neither `granted` nor `askHandledAt` nor `coordLift`, and its `cap` is then 3. */
  cap: number;
  askedAt: number | null;
  liftedAt: number | null;
  /** D-8125: the extra rounds the run's coordinator has granted (0 when it has lifted none). */
  granted: number;
  /** D-8125: when a coordinator lift closed the ask, or null (never closed, or no ask). */
  askHandledAt: number | null;
  /** D-8125: the run's last coordinator lift, or null. */
  coordLift: CoordLiftRecord | null;
}

/** D-8125: one coordinator lift of a work run's review-round cap, as the journal holds it. `count` is how many coordinator
 *  lifts the run has had. */
export interface CoordLiftRecord { at: number; by: string; reason: string; rounds: number; capBefore: number; capAfter: number; count: number }

/** The last review's report as the store reads it from its `review-done` mail; both fields are null when no review
 *  has reported. `summary` is the mail body after its fingerprint line. Moved here from `server/src/coord/reviewcap.ts`
 *  (D-6910) so the PWA reads the same type the refusal sends. */
export interface LastReviewReport { reviewRunId: number | null; summary: string | null; report: string | null }

/** What reading the last review's report gave; four answers, never three. `read` carries the open findings (possibly
 *  none); `unnamed` is no report path on file; `absent` and `unreadable` are the two read failures `readFileMeasured`
 *  keeps apart. Those two are `ReadFailure`'s words (`shared/agent-protocol.ts`). This file cannot import that type
 *  (its type-only imports are pinned, `peers-claims-l0.test.ts`), so the states are DERIVED from this array, as
 *  `STALL_STORED_STATES` does, and `review-cap.test.ts` holds the failure pair EQUAL to `ReadFailure` at compile time. */
export const REVIEW_FINDINGS_STATES = ['read', 'unnamed', 'absent', 'unreadable'] as const;
export type ReviewFindingsState = (typeof REVIEW_FINDINGS_STATES)[number];
export type ReviewFindings =
  | { state: 'read'; lines: string[] }
  | { state: Exclude<ReviewFindingsState, 'read'> };

/** What the cap's notice and the console's lift sheet say about the last review's report when it was not read
 *  (D-6910, D-6911): spelled once, beside the type it words, and read by `reviewCapNotice`
 *  (`server/src/coord/reviewcap.ts`) and `findingsWords` (`pwa/src/fleet/reviewCapWords.ts`), so the sheet says what the
 *  notice said. Total over the states that are not `read`, so a new state is a compile error here. The notice stays
 *  silent on `unnamed` (no report path; a review may still have reported), so only the sheet says that word. */
export const REVIEW_FINDINGS_WORDS: Readonly<Record<Exclude<ReviewFindingsState, 'read'>, string>> = {
  unnamed: 'No report is on file.',
  absent: 'The report file is gone.',
  unreadable: 'The report file could not be read.',
};
/** A report that was read and lists no open findings. */
export const REVIEW_FINDINGS_NONE_OPEN = 'The report lists no open findings.';

/** The structured ask the `cap-review-rounds` refusal answers with, the notice words, and
 *  `GET /api/coord/review-cap/:id` reads back (D-6910). */
export interface ReviewCapAsk {
  run: number; rounds: number; cap: number;
  lastReview: LastReviewReport & { findings: ReviewFindings };
}

/** `GET /api/coord/review-cap/:id`'s answer (D-6910): the ask, composed by the same helper as the refusal's, and when
 *  it was raised and lifted (`ReviewCapStatus`'s two times). */
export interface ReviewCapView { ok: true; ask: ReviewCapAsk; askedAt: number | null; liftedAt: number | null }

/** `POST /api/coord/review-cap`'s answer (D-6795), typed once for the route's literal and the PWA's call. */
export interface ReviewCapLiftAnswer { ok: true; run: number; rounds: number; cap: number; lifted: true }

/** `POST /api/runs/:id/review-rounds`'s answer (D-8125): the coordinator's bounded lift, with the cap before and after
 *  and whether it closed the operator's open ask. */
export interface ReviewRoundsLiftAnswer { ok: true; run: number; rounds: number; capBefore: number; capAfter: number; closedAsk: boolean }

/** A programme's name from its slug (D-8071): hyphens read as spaces and the first letter capital, so `programme-a` is
 *  `Programme a`. The name a programme row takes when an open sends no `programmeTitle`, and the one migration 43 sets. */
export const programmeNameFromSlug = (slug: string): string => {
  const words = slug.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Who closed a run (D-8071, migration 44): the three words `run_events.causedBy` carries for a close. */
export type RunClosedBy = 'coordinator' | 'operator' | 'sweep';
export const isRunClosedBy = (v: unknown): v is RunClosedBy => v === 'coordinator' || v === 'operator' || v === 'sweep';

/** Why a run is stuck (spec 2026-11-04 §7, first match wins in this order). */
export type StuckReason = 'owner-gone' | 'start-never-landed' | 'review-of-closed' | 'overtaken' | 'never-started';
export const STUCK_REASONS: readonly StuckReason[] = ['owner-gone', 'start-never-landed', 'review-of-closed', 'overtaken', 'never-started'];
export const isStuckReason = (v: unknown): v is StuckReason => typeof v === 'string' && (STUCK_REASONS as readonly string[]).includes(v);
/** Why the reason holds (§7, A54). `name-reused` and `later-review` have no producer until their rows land. */
export type StuckCause =
  | 'coordinator-archived' | 'coordinator-forgotten' | 'coordinator-removed' | 'coordinator-stopped' | 'coordinator-gone'
  | 'worker-stopped' | 'worker-gone' | 'name-reused' | 'target-closed' | 'later-review';
export const STUCK_CAUSES: readonly StuckCause[] = [
  'coordinator-archived', 'coordinator-forgotten', 'coordinator-removed', 'coordinator-stopped', 'coordinator-gone',
  'worker-stopped', 'worker-gone', 'name-reused', 'target-closed', 'later-review',
];
export const isStuckCause = (v: unknown): v is StuckCause => typeof v === 'string' && (STUCK_CAUSES as readonly string[]).includes(v);
/** The verdict. `since` is when the reason began (epoch ms); `closes` is `{at, armed}` or null when no lane row has a clock. */
export interface RunStuck {
  reason: StuckReason;
  cause: StuckCause | null;
  since: number;
  closes: { at: number; armed: boolean } | null;
}
/** Who has the next move (§7, A29). There is no `operator` value: "waits on you" comes only from the one needs-you source (D-6170). */
export type RunWaitsOn = 'worker' | 'reviewer' | 'coordinator' | 'merge-queue' | 'nobody';
export const RUN_WAITS_ON: readonly RunWaitsOn[] = ['worker', 'reviewer', 'coordinator', 'merge-queue', 'nobody'];
export const isRunWaitsOn = (v: unknown): v is RunWaitsOn => typeof v === 'string' && (RUN_WAITS_ON as readonly string[]).includes(v);

/** `GET /api/runs/find`'s query (D-8071, spec 2026-11-04 §11.4). Every field optional on the wire. */
export interface RunFindQuery {
  q?: string;
  scope?: 'open' | 'closed' | 'all';
  closedBy?: string;
  closedSince?: number;
  program?: string;
  limit?: number;
  beforeAt?: number;
  beforeId?: number;
}

/** One slim run row of `find`: stored columns only, no hydrate, no tally, no spend (D-8071, §11.4). `claimedBy` keeps
 *  Resume reachable from a hit. The stored columns are `RunSummary`'s own fields, picked rather than restated, so the
 *  two cannot drift; the close fields and the title are REQUIRED here, where `RunSummary` carries them optional. */
export type RunHit = Pick<RunSummary,
  'id' | 'program' | 'programTitle' | 'wave' | 'waveOf' | 'kind' | 'reviews' | 'state' | 'project' | 'workspace'
  | 'branch' | 'claimedBy' | 'openedAt' | 'closedAt'> & {
  runTitle: string | null;
  closedBy: RunClosedBy | null;
  closeDetail: string | null;
};

/** `GET /api/runs/find`'s answer (D-8071, §11.4). `exact` is the run whose id is `q`, whatever the filters; `runs` is
 *  open runs (first page only) then closed runs by `closedAt` descending; `reviewsOf` is the runs that review run `q`;
 *  `next` is the cursor for the next page of closed runs, or null. */
export interface RunFindAnswer {
  ok: true;
  exact: RunHit | null;
  runs: RunHit[];
  reviewsOf: RunHit[];
  next: { beforeAt: number; beforeId: number } | null;
}

/** `GET /api/programmes` (D-8075, spec 2026-11-04 §11.6). The wave counts of one programme: each wave sits in exactly one
 *  group, read from its work run (a review nests under its wave and is never counted apart). */
export interface ProgrammeWaves {
  working: number;
  waiting: number;
  queued: number;
  done: number;
  failed: number;
}

/** One reason with a clock, over a programme's stuck runs (§11.6). `armed` false is shadow ("would close"). */
export interface ProgrammePendingClose {
  reason: StuckReason;
  count: number;
  soonestAt: number;
  armed: boolean;
}

/** How a programme with no open run ended (A26), read from its WORK runs and never from `programs.state`. `complete`:
 *  every work run is done. `ended`: a work run failed; `neverStarted` counts the ones closed as `abandon:never-started`,
 *  `closedBy` is who closed the newest of the failed ones. `waves` is the number of distinct work waves. */
export interface ProgrammeEnding {
  outcome: 'complete' | 'ended';
  waves: number;
  neverStarted: number;
  closedBy: RunClosedBy | null;
}

/** One programme of `GET /api/programmes` (D-8075, spec §11.6). `stuck` and `pendingClose` are absent before the stuck
 *  pass has run; `coordinatorGone` is absent when the server has no reading (A60). */
export interface ProgrammeRow extends ProgrammeLifecycleFields {   // programme lifecycle W2: the lifecycle fields (spec §15)
  slug: string;
  title: string;
  currentWave: number | null;
  waveOf: number | null;
  claimedBy: string | null;
  coordinatorGone?: boolean;
  waves: ProgrammeWaves;
  stuck?: number;
  lastMoveAt: number | null;
  /** Null while the programme has an open run, or has no work run. */
  ending: ProgrammeEnding | null;
  pendingClose?: ProgrammePendingClose[];
}

/** `GET /api/programmes`'s answer: the rows, and the runs closed since the operator's local midnight, by who closed them (A32). */
export interface ProgrammesAnswer extends ProgrammesLifecycleAnswer, ProgrammesWindowAnswer {
  ok: true;
  programmes: ProgrammeRow[];
  closedToday: { operator: number; sweep: number; coordinator: number };
}

/** One row of a run's trail (D-8071, spec 2026-11-04 §11.5). `by` is who caused it: a stored session id reads 'session'.
 *  `folded` marks a span of stall observations as one row: the count, and the last one's time (`at` is the first's). */
export interface RunRecordEvent {
  at: number;
  from: string;
  to: string;
  by: 'coordinator' | 'operator' | 'sweep' | 'session';
  detail: string | null;
  folded?: { count: number; untilAt: number };
}

/** `GET /api/runs/:id/record`'s answer (D-8071, §11.5). `events` are newest first, at most 200; `olderEvents` counts the
 *  rest. `reviewedBy` is the runs that review this one. */
export interface RunRecordAnswer {
  ok: true;
  run: RunSummary;
  events: RunRecordEvent[];
  reviewedBy: RunHit[];
  olderEvents: number;
  /** D-8126: every class of call that names the run, oldest first. OPTIONAL on the wire: an older server omits it. */
  calls?: CallView[];
}

export interface RunSummary {
  id: number;
  program: string;              // slug
  programTitle: string;
  /** The title this run was opened with (D-8071, migration 43), or null for a run opened before it. OPTIONAL on the
   *  wire: an older server omits it. Read it ONLY through `runRowName` (`pwa/src/fleet/runWords.ts`). ADDITIVE;
   *  `FLEET_PROTO` is not bumped. */
  runTitle?: string | null;
  /** D-6096 (migration 117): `true` for a run its coordinator took IN PLACE, as the run's own worker, in a sibling worktree
   *  (`POST /api/runs/:id/dispatch` with `inPlace: true`). Such a run starts no process, takes no concurrency slot and is
   *  never closed through its coordinator's workspace. ABSENT for every other run, and on an older server. ADDITIVE;
   *  `FLEET_PROTO` is not bumped. */
  inPlace?: boolean;
  /** Who closed the run, from `runs.closedBy` (D-8071, migration 44), or null for a run closed by a session id or before
   *  the column. OPTIONAL on the wire: an older server omits it. Read it ONLY through `closeWords`
   *  (`pwa/src/fleet/closeWords.ts`). ADDITIVE; `FLEET_PROTO` is not bumped. */
  closedBy?: RunClosedBy | null;
  /** Why it was closed, from `runs.closeDetail` (redacted), or null. OPTIONAL on the wire; read ONLY through
   *  `closeWords`. ADDITIVE. */
  closeDetail?: string | null;
  /** The stuck verdict (D-8071; spec 2026-11-04 §7, §11.2). Absent means the server's reader is empty (before its first
   *  pass, or an older server); null means no verdict; set means the run is stuck for `reason`. OPTIONAL on the wire.
   *  Read it ONLY through `runStateWord` and `stuckLine`. ADDITIVE; `FLEET_PROTO` is not bumped. */
  stuck?: RunStuck | null;
  /** Who has the next move (§7, A29). It has no `operator` value (D-6170). OPTIONAL; read ONLY through `runStateWord`
   *  and `runWaitLine`. ADDITIVE. */
  waitsOn?: RunWaitsOn;
  /** The stuck run a planned run waits behind (§7), or null. OPTIONAL; read ONLY through `runWaitLine`. ADDITIVE. */
  blockedBy?: number | null;
  /** True when the run's claimant reads gone (§7, A56), false when alive, asleep or uncertain. Absent when the server has
   *  no reading (A60). A closed run carries it only from its programme's entry (A55). OPTIONAL; read ONLY through
   *  `coordinatorGoneOf`. ADDITIVE. */
  coordinatorGone?: boolean;
  wave: number;
  waveOf: number | null;
  project: string;
  /**
   * The project whose repository holds this run's PROGRAMME — its ledger, its
   * spec and its plan — or `null` when the programme row stores none.
   *
   * `project` above is where THIS RUN works; this is where the programme
   * lives, and the two differ exactly when the run is a crossing. That is the
   * whole reason the board needs it (design §5, F4): a runs-screen row can
   * only mark a crossing by comparing them.
   *
   * ADDITIVE; `FLEET_PROTO` is deliberately not bumped. REQUIRED here because
   * `hydrateRun` returns a literal and must therefore compute it — the same
   * mechanism `health` relies on — and `null` is a first-class answer rather
   * than a missing one: it is what every programme opened before this column
   * had a writer says, and what one opened during the legacy generation says.
   * A renderer marks NOTHING while it is null; absence permits. It is never
   * derived from the registry or from the claimant — a fact the programme
   * carries forever must not depend on a live read that can degrade.
   */
  homeProject: string | null;
  sessionId: string | null;
  workspace: string | null;
  branch: string | null;
  state: RunState;
  /** `'work'` or `'review'` (design 2026-09-14 §5.1). ADDITIVE; `FLEET_PROTO`
   *  is not bumped. REQUIRED here because `hydrateRun` returns a literal and
   *  must compute it; TOLERATED ABSENT at the one PWA reader (`runKindChip`,
   *  `pwa/src/fleet/runWords.ts`) because an older server omits it — absence
   *  means `'work'`, the only kind that older server knew. */
  kind: RunKind;
  /** On a review run, the id of the work run it reviews; `null` on a work run
   *  — a first-class answer ("reviews nothing"), never a failed read. Set at
   *  open, immutable. */
  reviews: number | null;
  /** The ONE coordinator that owns this run: the tmux-derived session id of
   *  the session that opened it, stamped at `POST /api/runs`. That stamp is the
   *  mechanism behind the `claimed-by-another` refusal — a second coordinator,
   *  in a fresh workspace, naming a programme this one already claimed is
   *  refused AT OPEN TIME, and no amount of retrying the open lowers the flag.
   *
   *  THAT IS THE WHOLE OF WHAT THE REFUSAL PROMISES, and it used to promise more
   *  (D-1125). Until this build the paragraph above went on to say the column is
   *  written once and by one route, that the second coordinator is turned away
   *  permanently, and that recovery never moves a run to a different session.
   *  All three were true of the tree that shipped them and none is true now: an
   *  operator door MEASURES the current claimant and, on a dead answer, moves
   *  every run of that programme — terminal rows included, because both readers
   *  of this column select the lowest-id claimed row with no state predicate, so
   *  a wave-1 `done` row left naming a corpse answers for the whole programme —
   *  to the named session inside one transaction. A LIVE claimant is still
   *  refused. What changed is not that a claim can be taken; it is that a corpse
   *  can be succeeded. The door is left unnamed here on purpose: nothing that
   *  reads this field calls it, and a wire type that teaches a call its own
   *  readers do not make is where a doc lie starts.
   *
   *  THE PWA READS IT AS THE PROGRAMME-OWNERSHIP EDGE: this field (the
   *  parent) paired with `sessionId` (the child, the worker this run
   *  dispatched) is what lets the fleet tree nest a worker under the
   *  coordinator that asked for it, instead of scattering both through one
   *  flat list. Server-side it is older than that use — `resolveCoordinator`
   *  reads it to address `toId:'coordinator'` mail — and this field is a
   *  READ of that same column, never a second copy of the decision.
   *
   *  `null` means no owner was recorded — a row from a database written
   *  before the column had a writer, or a hand-inserted recovery row. Absence
   *  permits: a renderer brackets nothing under a `null`, which is the honest
   *  answer, where a fabricated owner would nest a run under a coordinator
   *  that never claimed it. A succession leaves these rows exactly as it found
   *  them — it moves the rows that name somebody and never the rows that name
   *  nobody — so a reconstructed row cannot acquire an owner it never had. */
  claimedBy: string | null;
  /** Deviation D-1: wave >= 2 resumes its session (no ccd verb can spawn
   *  fresh into an existing workspace) and the dispatch route then injects
   *  /clear through the send path, so the context is fresh even though the
   *  pane was resumed. clearedAt below is the proof the second step ran. */
  resumed: boolean;
  clearedAt: number | null;
  openedAt: number;
  /** When THIS run's FRESH-SPAWN dispatch began — stamped immediately before
   *  the `ws-add` that mints the workspace, which is the one moment a dispatch
   *  is in flight and `sessionId` is still null (the server learns the id by
   *  registry diff, after the call returns, so until then nothing can name the
   *  row).
   *
   *  ABSENT (`null`) MEANS NO FRESH-SPAWN DISPATCH HAS STARTED for this run,
   *  and that is TWO named conditions, not one — never a stand-in for a value
   *  that could not be read:
   *    • nobody has dispatched it at all — the ordinary state of a wave N+1
   *      opened and waiting; and
   *    • every dispatch it has had was a wave N>=2 RESUME (D-1: `ensure` into
   *      the existing workspace), which mints no workspace and stamps nothing.
   *  The scope is deliberate: a resume already knows its `sessionId` before the
   *  call, so the console has a row to point at from the first frame and needs
   *  no stamp to say a dispatch is happening. `state` — not this field — is
   *  what answers "has this run been dispatched", on every path.
   *
   *  NEVER CLEARED. `state` moving to `dispatched` is what stops a renderer
   *  saying "dispatching"; this stays, and `dispatchedAt - dispatchStartedAt`
   *  is then how long the spawn actually took — available for a fresh spawn,
   *  and NOT for a resume, which sets `dispatchedAt` over a null start. A
   *  retry overwrites it with the new attempt's start.
   *
   *  AND IT NAMES THE WEDGE: a run still `planned` carrying a
   *  `dispatchStartedAt` older than `SPAWN_STALL_MS` is a dispatch that never
   *  completed — very likely beside a workspace nothing claimed. That state
   *  previously had no name at all. */
  dispatchStartedAt: number | null;
  dispatchedAt: number | null;
  closedAt: number | null;
  handoffCommit: string | null;
  /** The run's work items as the COORDINATOR has settled them (`itemTally`): `done` counts items acked `done`, which
   *  the coordinator does only after a verified advance, so a wave in progress reads `0/N` by design however far its
   *  branch has moved (spec 2026-10-20 §3.3, D-5914). It is not a measure of branch progress or of the worker's life;
   *  the branch fingerprint the coordinator re-measures is. */
  items: RunItemTally;
  /** Unacked mail addressed to this run's session: every outstanding delivery, plus every abandoned park on the open run
   *  that no later delivery revives (`ABANDONED_PARK_SQL`, `coord/store.ts`). A revived park is counted once, as its
   *  outstanding heir, and not at all once that heir is acked (D-5914). */
  unreadMail: number;

  /**
   * F7's per-run health facts — the wedges this program spent six waves finding
   * forensically, as measured values. See `RunHealth`.
   *
   * REQUIRED here because `hydrateRun` returns a literal and must therefore
   * compute it, and OPTIONAL at every PWA reader, because an older SERVER omits
   * it. The one tolerant reader is `runWarnings()` in `pwa/src/fleet/runWords.ts`
   * — NOT `runHealth`, which is the SERVER store method that measures this
   * object; naming that one here pointed a maintainer at the wrong ring for the
   * tolerance guarantee. No JSX reads a member directly.
   */
  health: RunHealth;

  /**
   * Child-reclamation wave 5 (spec §5.9): what became of this run's CHILD
   * workspace. `null` means there is nothing to say: the run is still open, its
   * workspace is not a child, or nothing about it is known yet.
   *
   * COMPOSED BY `GET /api/runs` AND NOWHERE ELSE. The store answers `null` for
   * every row (`hydrateRun`), because the answer needs the registry's child
   * marker and the sweep's in-memory defer, and the store sees neither. Every
   * OTHER emitter of a `RunSummary` carries only runs for which the derivation's
   * own answer is `null` too (`childReclaimStatus`'s first rule: a non-terminal
   * run says nothing). Those emitters are the live `{type:'runs'}` frame and its
   * cold-start copy, both active-only by construction, and the advance route's
   * echo, which never reaches a terminal state (`ADVANCE_TARGETS`). So that
   * `null` is the same answer, not a second meaning.
   *
   * ADDITIVE; `FLEET_PROTO` is not bumped. REQUIRED here for `health`'s reason
   * (`hydrateRun` returns a literal). OPTIONAL at the PWA's one reader,
   * `childReclaimChip` (`pwa/src/fleet/runWords.ts`), because an older server
   * omits it and a `RunSummary` is cast, never revived.
   */
  childReclaim: ChildReclaimStatus | null;

  /**
   * D-6909: this run's review-round cap. A work run carries its `ReviewCapStatus`; a review run, or a run of unknown
   * kind, carries `null`. Batch-read in `hydrateRun`, so every emitter carries it: `GET /api/runs`, the live
   * `{type:'runs'}` frame and the advance echo.
   *
   * ADDITIVE; `FLEET_PROTO` is not bumped. REQUIRED here for `health`'s reason (`hydrateRun` returns a literal).
   * OPTIONAL at the PWA's one reader, `reviewCapOf` (`pwa/src/fleet/reviewCapWords.ts`), because an older server
   * omits it and a `RunSummary` is cast, never revived: absent reads as unmeasured, never as "not waiting".
   */
  reviewCap: ReviewCapStatus | null;

  /**
   * D-8068: this run held a child workspace. Its dispatch asked ccd for one and a session was bound, or a later wave was
   * bound to a session an earlier run minted. The fact outlives the child: it is what says a finished row with no chip
   * may still be waiting for one, after the child's registry row is gone and after a reload.
   *
   * `childIds` cannot answer this (it names only OPEN runs with a bound worker), and neither can `childReclaim`, whose
   * `null` is also the race's own answer. The workspace's `.child` mark names only the minting run; this names every run
   * the child served, the hand-over wave's row included.
   *
   * A ROW STORED BEFORE THE FIELD reads through migration 41's backfill, never as a flat false. The answer can be true
   * for a run with no marked child (a row older than child marks, or a recycled name's later row), and on a live row
   * for one whose failed attempt kept its mark and then bound a session that is no child. Each costs one spare archive
   * read per reclaim end and nothing else. Nothing refuses, renders or reclaims on it.
   *
   * Written and read on the server alone: the fleet box sends no new frame, so a fleet on another version is no concern
   * of this field. ADDITIVE; `FLEET_PROTO` is not bumped. REQUIRED here for `health`'s reason (`hydrateRun` returns a
   * literal). Read it ONLY through `runHadChild` (`pwa/src/fleet/runWords.ts`), because an older server omits it and a
   * `RunSummary` is cast, never revived: absent reads as false, which leaves the chip triggers and no more.
   */
  hadChild: boolean;

  /** The ids of the open runs this run's COORDINATOR (`claimedBy`) has working for it, each bound to the incarnation of
   *  the worker it was opened for: `childrenOf` (`server/src/coord/runBinding.ts`), asked once per frame. The same list
   *  rides every run of that coordinator, so a reader holding one run needs no second lookup. Read it ONLY through
   *  `childIdsOf`; see there for what absent and empty mean. */
  childIds?: readonly number[];

  /** D-7334 (programme-boxes spec §2.5): the `at` of this run's newest MOVE, or null when it has none. A move is an act row
   *  by the drift reader's rule (not a stall observation, not `causedBy = 'operator'`) or a mail naming the run whose sender
   *  is a session, never a role sender. Read once per frame for the open runs (`CoordStore.runLastMoves`, carried by
   *  `withLastMoves` in `server/src/coord/runWire.ts`). ADDITIVE and OPTIONAL; `FLEET_PROTO` is not bumped. Read it ONLY
   *  through `runLastMove` (`pwa/src/fleet/runWords.ts`): absent is an older server and reads null; null falls back to the
   *  run's dispatch or open time (D-7338).
   *
   *  Its threshold rides beside the runs on the same frame, as `stallQuietMs` (`FleetMsg`'s `runs` member): the quiet time
   *  the stall watch applies (the Settings choice, else `STALL_QUIET_MS`), so the app's stalled word and the stall watch
   *  mean one thing by quiet. ADDITIVE: absent before the server's first runs frame, and from an older server, which also
   *  sends no `lastMoveAt`, so nothing reads as stalled. Declared here, not on that member, so the frame's line in the
   *  union does not move a cited line below it. */
  lastMoveAt?: number | null;

  /** D-8285: the worker's heartbeat, the `at` of the newest main-thread event its turn marker (`$REG/<id>.turn.json`)
   *  records: a prompt, a Stop, a failure or a restart. It is read by the stall watch's own marker read, once a sweep per
   *  open run's worker (`workerSeenOf`, `server/src/coord/workerSeen.ts`), so it adds no read and no loop. A tool call
   *  inside a turn moves no marker, so during a long turn it is the turn's start: read it beside `workerLastTurn`.
   *  ADDITIVE and OPTIONAL; `FLEET_PROTO` is not bumped. Absent before the first sweep, after a restart, while the stall
   *  watch is disabled, and when the marker could not be read (absent, foreign, stale, malformed or unmeasured): absence
   *  says "not measured", never "dead". Its stale threshold is `stallQuietMs`, as for `lastMoveAt`. Read it ONLY through
   *  `workerSeenNote` (`pwa/src/fleet/runWords.ts`). */
  workerLastSeen?: number;
  /** D-8285: the worker's last turn as the same marker read records it, present exactly when `workerLastSeen` is. */
  workerLastTurn?: RunWorkerTurn;
}

/** D-8285: a run worker's last turn, from its turn marker: `working` (a turn open since `startedAt`), `done` (its last Stop
 *  at `endedAt`) or `failed` (a turn that ended on a StopFailure at `endedAt`). Either time is null when the marker has none. */
export interface RunWorkerTurn {
  readonly state: 'working' | 'done' | 'failed';
  readonly startedAt: number | null;
  readonly endedAt: number | null;
}

/** `GET /api/runs`'s paged answer: `nextBefore` asks for the next page of older terminal runs and is absent when none remain. */
export interface RunsPageAnswer { runs: RunSummary[]; nextBefore?: number }

/** Speed and quality per run (routing spec 2026-09-14 §6), READ-ONLY, from the
 *  run's own events, its refused wave-dones and the WORKER session's lifecycle
 *  rows. `wallMs` is dispatch → final state on the SERVER's clock. `holdMs` is
 *  the worker's paired hold→release time inside that window on CCD's clock
 *  (two NTP-disciplined boxes; the skew is bounded, not zero — a signal, not an
 *  invoice). `swaps` COUNTS the worker's account swaps in the window and
 *  nothing more: ccd journals a swap as one `done` row with no landing pair,
 *  so swap wall time is structurally unmeasurable from the journal today
 *  (pairing it needs a `swap intent` at `_swap_target` and a landing row — a
 *  slice-3 change, if the count proves it matters).
 *
 *  `excludedUnmeasured` IS THE DEFAULT, not the exception: it is false ONLY for
 *  a window that was actually scanned end to end with everything in it paired.
 *  True when `swaps > 0`; when a hold could not be paired (no release, a
 *  release with no open hold, or a SECOND hold arriving while one is open);
 *  when the worker session carries a hold/release/swap row ccd could not
 *  timestamp, which no window query can place in time; AND for every window
 *  nobody scanned — a run with no `sessionId` yet, a RECONSTRUCTED run (no
 *  `run_events`, so no `dispatched` transition), and every OPEN run. An open
 *  run is deliberately in that list: `holdMs: 0, swaps: 0` on a window with no
 *  end yet are initialisers, not readings, and §6's arm attribution — the
 *  consumer that must never average an unmeasured run into an arm's mean —
 *  would otherwise have to test `closedAt` as a second condition to know which
 *  zeroes it may believe. So `activeMs` (`wallMs - holdMs`) is a ceiling
 *  whenever this is true, and a total only when it is false. `closeRefusals` is the
 *  count of `mail_rejections` rows with a `DONE_REFUSAL_CODES` code (the authority
 *  codes less `lineage-unmeasured`) for this
 *  run — the rows `closeRun` writes for a refused wave-done — and
 *  `firstSubmission` is `closeRefusals === 0` once the run is done, null
 *  before.
 *
 *  `waveDoneMails` counts the `status`/`wave-done` mails the run's OWN worker
 *  (`runs.sessionId`, never `claimedBy`) has sent on this run, and `signals`
 *  is `parseWaveDoneSignals` over the LAST of them — the re-sent claim after a
 *  rejection supersedes the refused one — or null when there are none, which
 *  is a fourth condition beside the three each line carries (routing spec
 *  §5.5, slice 2). Read at signal time from the mail row; nothing is written
 *  at ingress, so the mail table stays the one record.
 *
 *  This read keys on the run's CURRENT `sessionId`, on purpose. A rebind (the
 *  open route's `session-rebound` event, reachable only for a still-`planned`
 *  run through `openRun`'s dup arm) leaves a predecessor's mail unread: that
 *  session was never dispatched the wave, so its wave-done is not a
 *  done-claim for dispatched work. A route that rebinds a DISPATCHED run
 *  would have to widen this read to the session lineage — none does today
 *  (S2-R1). */

/**
 * One `route:` run event, parsed (`parseRouteEventDetail`, routing spec
 * 2026-09-14 §6 "Arms"). `at`/`causedBy` are the event ROW's own columns —
 * never re-derived — so a `RoutingEvent` is traceable back to the exact
 * `run_events` row it came from.
 */
export interface RoutingEvent {
  readonly at: number;
  readonly mode: RouteMode;
  readonly field: string;
  readonly from: string;
  readonly to: string;
  readonly kind: FailureKind | 'manual';
  readonly causedBy: string;
  /** The session this move targeted (routing slice 6) — the sixth,
   *  ADDITIVE segment `routeEventDetail` writes. `null` on a pre-slice-6
   *  five-segment event, which named no session at all: a reader that needs
   *  to know whose trail this event belongs to falls back on the RUN's own
   *  `sessionId` for those (`CoordStore.runsTouching`'s caller does exactly
   *  that), never on this field alone. */
  readonly session: string | null;
}

export interface RunSignals {
  readonly runId: number;
  readonly dispatchedAt: number | null;
  readonly closedAt: number | null;
  readonly finalState: 'done' | 'failed' | null;
  readonly wallMs: number | null;
  readonly holdMs: number;
  readonly swaps: number;
  readonly excludedUnmeasured: boolean;
  readonly activeMs: number | null;
  readonly closeRefusals: number;
  readonly firstSubmission: boolean | null;
  readonly waveDoneMails: number;
  readonly signals: WaveDoneSignals | null;
  /** The fields the dispatcher seeded onto this run's FIRST WELL-FORMED
   *  `arm:` event (routing spec §6), parsed by `parseArmEventDetail` — `null`
   *  for an old run, a dispatch that carried no routing at all, OR a run
   *  whose `arm:` rows are all malformed (fix round 2, finding #2,
   *  controller ruling S5-R9). That last case is NOT the same fact as the
   *  first two — "no routing was seeded" and "an arm event exists but could
   *  not be parsed" are two conditions a reader handles differently — and
   *  `armUnparsed` is what tells them apart: `arm === null && armUnparsed
   *  === 0` is the former, `arm === null && armUnparsed > 0` is the latter. */
  readonly arm: RouteFields | null;
  /** The count of malformed `arm:` rows this run's trail carries BEFORE its
   *  first well-formed one (0 when there is no arm row, or the first one
   *  parses) — see `arm`'s own docstring for why this must not collapse
   *  into `arm === null`. Rows after the first well-formed `arm:` are never
   *  read at all (§6's first-wins rule), so they are never counted here
   *  either. */
  readonly armUnparsed: number;
  /** Every `route:` event this run's trail carries, in order. A malformed
   *  detail is skipped here and counted in `routingUnparsed`, never thrown —
   *  a run with a non-empty `routing` changed routing mid-flight, which is
   *  the READER's cue to report it apart from its arm's mean (§6); the wire
   *  only ever carries the facts. */
  readonly routing: RoutingEvent[];
  readonly routingUnparsed: number;
}

/**
 * `POST /api/runs/:id/route`'s wire body (routing spec 2026-09-14, slice 5,
 * Task 2) — the coordinator's door onto the escalation/demotion ladders
 * (`shared/routing-ladder.ts`). `why` becomes the verb's `--reason`
 * (1..400 bytes, no control characters). Exactly ONE of `kind` (walk
 * `escalate()`), `demote` (walk `demote()`) or `field`+`value` (the
 * coordinator's own judgement, validated by ccd, not the ladder) — a body
 * naming more or fewer than one is `bad-request`.
 */
export interface RunRouteBody {
  readonly target: 'worker' | 'coordinator';
  readonly why: string;
  readonly kind?: FailureKind;
  readonly demote?: 'class' | 'effort';
  readonly field?: RouteField;
  readonly value?: string;
}

/**
 * The run-event/response word for a `route` door call — `RungTarget.mode`'s
 * own three words (`shared/routing-ladder.ts`) plus `'manual'` for a
 * `field`+`value` write the ladder never sees (S5-R1: the door derives the
 * WORD it uses from `RungTarget.mode` at the call site, one source).
 *
 * `ROUTE_MODES` is the RUNTIME list this type derives from (S5-R6, this
 * task): before, the four words were spelled twice — this union, hand-typed,
 * and the door's own inline regex (`routes.ts:1918`) — so a fifth mode
 * added to one and not the other would compile and parse silently wrong.
 * One list now, and `parseRouteEventDetail`'s regex alternation is BUILT
 * from it.
 *
 * `RungTarget['mode']` now derives from THIS type too (fix round 2, finding
 * #5): `api.ts` is L0 and `peers-claims-l0.test.ts` pins it to its own
 * single import line, so this file cannot import `routing-ladder.ts` even
 * type-only — but the direction the other way is open, and
 * `routing-ladder.ts` already imports `type { FailureKind } from './api.js'`
 * for `escalate()`'s own `kind` parameter. `RungTarget.mode` rides the same
 * import line, spelled `Exclude<RouteMode, 'manual'>` — the ladder itself
 * never produces a manual move — so there is now exactly one place the
 * three/four words are enumerated, not two kept in sync by hand.
 */
export const ROUTE_MODES = ['escalate', 'demote', 'reverse-demotion', 'manual'] as const;
export type RouteMode = (typeof ROUTE_MODES)[number];

/**
 * A session id, as ccd mints and stamps one (`[A-Za-z0-9._-]+`) — never
 * containing `:`, which is what lets the sixth segment below sit inside a
 * `:`-delimited grammar without escaping.
 *
 * Fix round 1, finding #2: that charset is a fact about what ccd MINTS, not
 * a guarantee about what reaches this file. `run.sessionId`/`run.claimedBy`
 * (`store.ts`) come from `POST /api/runs`'s `claimedBy`/`sessionId` body
 * fields, which are shape-checked only for "non-empty string" (routes.ts) —
 * no charset guard — so an operator- or bug-supplied value carrying a `:`
 * or a space would reach `routeEventDetail` and get written into a
 * `route:` detail this regex's OWN sixth-segment group then refuses to read
 * back, silently: `parseRouteEventDetail` returns `null`, the door's walk
 * `continue`s past the record it just wrote, and `runSignals` counts it as
 * `routingUnparsed` rather than as the write the door itself made. Exported
 * so the door (`routes.ts`) can refuse a bad session SHAPE before it ever
 * calls `routeEventDetail` — see `isSessionIdShape` below.
 */
const SESSION_ID_SEGMENT = '[A-Za-z0-9._-]+';
const SESSION_ID_SHAPE_RE = new RegExp(`^${SESSION_ID_SEGMENT}$`);

/**
 * True iff `s` is a legal session-id SHAPE — the same charset
 * `ROUTE_EVENT_DETAIL_RE`'s sixth segment accepts, so a value this returns
 * `true` for is guaranteed to round-trip through `routeEventDetail`/
 * `parseRouteEventDetail` unmangled. Callers that resolve a session id from
 * a run row (`run.sessionId`/`run.claimedBy`) before writing a `route:`
 * event MUST check this first (routing slice 6, fix round 1, finding #2) —
 * the door answers `bad-session` rather than silently mis-writing a record
 * its own reader will later refuse to parse.
 */
export function isSessionIdShape(s: string): boolean {
  return SESSION_ID_SHAPE_RE.test(s);
}

/**
 * The door's own regex, built from `ROUTE_MODES` and `FAILURE_KINDS`
 * (S5-R6) rather than hand-typed a second time. Module-private: nothing
 * outside this file has any business matching a `route:` detail itself —
 * `parseRouteEventDetail` is the one reader.
 *
 * The sixth segment (routing slice 6, Task 1) — the session the move
 * targeted — is OPTIONAL: `(?::(…))?` matches a five-segment detail (every
 * event this door wrote before slice 6) exactly as before, and a
 * six-segment one besides. Additive, never a `FLEET_PROTO` bump.
 */
const ROUTE_EVENT_DETAIL_RE = new RegExp(
  `^route:(${ROUTE_MODES.join('|')}):([^:]+):([^:]+)->([^:]+):(${FAILURE_KINDS.join('|')}|manual)(?::(${SESSION_ID_SEGMENT}))?$`,
);

/**
 * Parse a `route:<mode>:<field>:<from>-><to>:<kind|manual>[:<session>]`
 * run-event detail — the door's own write (`routes.ts`, after a successful
 * `ccd route`) — back into its fields. `null` on anything that does not
 * match; the caller (`CoordStore.runRoutingEvents`, routing spec §6) counts
 * a malformed detail rather than throwing, because a record this parser
 * cannot read is still a fact worth surfacing as "unparsed", never a crash
 * that would take the whole run's signals down with it.
 *
 * `session` answers `null` on a pre-slice-6, five-segment detail — the
 * event named no session at all, a fact distinct from "this event's session
 * was measured and happens to be absent", so a caller must never treat the
 * two the same way (routing slice 6, Task 1).
 */
export function parseRouteEventDetail(detail: string): {
  mode: RouteMode; field: string; from: string; to: string; kind: FailureKind | 'manual'; session: string | null;
} | null {
  const m = ROUTE_EVENT_DETAIL_RE.exec(detail);
  if (!m) return null;
  const [, mode, field, from, to, kind, session] = m as unknown as [string, string, string, string, string, string, string | undefined];
  return { mode: mode as RouteMode, field, from, to, kind: kind as FailureKind | 'manual', session: session ?? null };
}

/**
 * Format a `route:<mode>:<field>:<from>-><to>:<kind|manual>:<session>`
 * run-event detail — `parseRouteEventDetail`'s round-trip partner (fix
 * round 2, finding #4, controller ruling S5-R8: a grammar with a parser in
 * this file gets a formatter beside it too, so a writer never hand-builds
 * the string a reader elsewhere has to parse back). The door (`routes.ts`)
 * calls this instead of its own template literal.
 *
 * `session` is REQUIRED here, never optional (routing slice 6, Task 1): the
 * one production caller is the routing door, which has already refused
 * `no-session` before it ever reaches this call, so every event this
 * function writes carries a real session — the nullable `session` on
 * `RoutingEvent`/`parseRouteEventDetail` exists for the READ side, to name
 * an event this file did not write (a pre-slice-6, five-segment one).
 */
export function routeEventDetail(e: {
  mode: RouteMode; field: string; from: string; to: string; kind: FailureKind | 'manual'; session: string;
}): string {
  return `route:${e.mode}:${e.field}:${e.from}->${e.to}:${e.kind}:${e.session}`;
}

/**
 * Parse an `arm:<field>=<value> …` run-event detail — the dispatcher's own
 * write (`dispatch.ts`, routing spec §6 "Arms": the fields it actually
 * seeded onto a wave, recorded only once the fleet act that carried them
 * succeeded) — back into `RouteFields`. One `field=value` word per field,
 * SPACE-separated, in the order the writer wrote them (`ROUTE_WRITABLE_FIELDS`
 * order) — this function does not sort, it only refuses a word outside the
 * vocabulary, a duplicate field, or an empty value. `null` on anything
 * malformed or empty, the same never-throw contract `parseRouteEventDetail`
 * keeps.
 */
export function parseArmEventDetail(detail: string): RouteFields | null {
  if (!detail.startsWith('arm:')) return null;
  const rest = detail.slice('arm:'.length);
  if (rest === '') return null;
  const fields: RouteFields = {};
  for (const word of rest.split(' ')) {
    const eq = word.indexOf('=');
    if (eq <= 0) return null;
    const field = word.slice(0, eq);
    const value = word.slice(eq + 1);
    if (!(ROUTE_WRITABLE_FIELDS as readonly string[]).includes(field) || value === ''
        || fields[field as RouteField] !== undefined) {
      return null;
    }
    fields[field as RouteField] = value;
  }
  return fields;
}

/**
 * Format an `arm:<field>=<value> …` run-event detail — `parseArmEventDetail`'s
 * round-trip partner (fix round 2, finding #4, controller ruling S5-R8).
 * `ROUTE_WRITABLE_FIELDS` order regardless of the caller's own key order —
 * the same rule `routeFlags` (`ccdargv.ts`) applies for the identical
 * reason: the wire shape must not depend on `Object.keys` insertion order.
 * The dispatcher (`dispatch.ts`) calls this instead of its own
 * `armWords` helper, whose body moved here.
 */
export function armEventDetail(fields: RouteFields): string {
  return `arm:${ROUTE_WRITABLE_FIELDS.filter((f) => fields[f] !== undefined)
    .map((f) => `${f}=${fields[f]}`).join(' ')}`;
}

/**
 * EIGHTH typed refusal union, admitted to `mail-routes.test.ts`'s kebab
 * scanner through this exported guard rather than `NOT_CODES` — the
 * standing reason every sibling union there gives: a guard accepts a member
 * added later and still rejects a typo'd one. `POST /api/runs/:id/route`'s
 * own refusals, checked together with the other seven and never merged: a
 * route refusal is a run-scoped write like `RunRefuseCode`'s four routes,
 * but that union's own docstring scopes itself to those four by name, so a
 * fifth route's vocabulary gets its own union rather than silently widening
 * one whose docstring would then be lying about its own membership.
 *
 * Fix round 2, finding #4: this union is NOT the route's complete answer
 * set — it is only the subset of NEW kebab-case tokens
 * `mail-routes.test.ts`'s scanner needed admitted (its regex matches only
 * `[a-z]+(-[a-z]+)+`, i.e. lowercase words joined by at least one hyphen).
 * Three of the route's own words are already declared in OTHER unions and
 * so never needed a home here (`unknown-run`, `run-unreadable`,
 * `bad-request`); two never match the scanner's regex at all (`unsupported`
 * has no hyphen; `fleetFailed` is camelCase, not kebab). The route's FULL
 * answer set — status code and word, for a client author who wants a
 * decoder covering everything this door can send:
 *
 *   400 bad-request         — malformed body: bad `target`/`why`/manual
 *                             field-value shape, or not exactly one of
 *                             kind/demote/field+value
 *   404 unknown-run         — no run with this id
 *   503 run-unreadable      — `coord.run(id)` could not read the row
 *   409 run-closed          — the run is not in a ROUTABLE state — every
 *                             `RunState` outside `TERMINAL_RUN_STATES`
 *                             (S5-R4; `shared/api.ts`), so `unknown` and
 *                             every IDLE state route THROUGH this gate
 *   409 no-session          — the resolved target (worker/coordinator)
 *                             carries no session id on this run
 *   409 bad-session          — the resolved target's session id (`run.sessionId`/
 *                             `run.claimedBy`) is present but not a legal
 *                             session-id SHAPE (`isSessionIdShape`, above this
 *                             union in this file) — distinct from `no-session`
 *                             (nothing there at all): a value here would
 *                             silently fail to round-trip through
 *                             `routeEventDetail`/`parseRouteEventDetail`'s `:`-delimited grammar (fix round 1, finding #2),
 *                             so this door refuses it before ever writing one
 *   409 fable-operator-only — the write names class `fable` (manual or ladder): the operator's to select
 *   501 unsupported         — the fleet does not report `route-v1`
 *   409 no-record           — the target session's registry has no `.class`
 *                             file at all (S5-R18: an absent `.effort`
 *                             alongside a present `.class` is NOT this — it
 *                             reads as `effort: 'auto'`, the record's own
 *                             vocabulary for "no override, the model's
 *                             default", never a refusal)
 *   409 unrouteable-record  — `.class`/`.effort`/`.degraded` IS present and
 *                             readable, but its content is not a legal
 *                             vocabulary member (`CLASSES`/`EFFORT_LADDER` ∪
 *                             `auto`/`ultracode`) — a DIFFERENT condition
 *                             than `no-record` (which means no file at
 *                             all): the record exists, it is only
 *                             unroutable. Fix round 1, finding #1: ccd's
 *                             `ROUTE_CLASSES` legally accepts `default`
 *                             (folded to "no override" only inside ccd
 *                             itself) and a torn/empty write trims to `''`
 *                             — neither is a rung this ladder's index
 *                             lookup may silently resolve to -1 (the floor)
 *                             for
 *   503 registry-unreadable — one of `.class`/`.effort`/`.degraded` is
 *                             listed but unreadable — transient, not a
 *                             fact about the record
 *   409 ceiling              — the ladder (or the degraded-record guard)
 *                             has nothing above the current rung to move to
 *   409 floor                — `demote()` is already at the mechanical
 *                             floor
 *   409 no-effort-rungs      — the target is at `ultracode`, which has no
 *                             effort rung of its own (the caller's job to
 *                             pick a class)
 *   502 fleetFailed          — the `route` verb itself refused (stderr in
 *                             the body); NO run event is recorded
 *   200 ok:true              — `{ applied: { session, mode, field, from,
 *                             to, kind, effortReset } }`. `effortReset` is
 *                             the COMPANION effort value a class rung wrote
 *                             in the same argv (spec §3: a class rung resets
 *                             effort to the new class's row, `auto` onto
 *                             haiku), and `null` when the call wrote one
 *                             field — an effort rung, or a manual write,
 *                             which is forwarded exactly as typed
 *
 * `run-closed` collides, in SPELLING ONLY, with `store.ts`'s unrelated
 * `releaseClaimsForRun` `endedBy` forensic value the scanner's `NOT_CODES`
 * already allowlists — two different vocabularies that happen to share one
 * English phrase; declared here too so a reader of THIS union's own
 * members never needs to lean on that unrelated entry's coincidental
 * tolerance.
 */
export const RUN_ROUTE_REFUSE_CODES = [
  'no-session', 'bad-session', 'no-record', 'unrouteable-record', 'registry-unreadable', 'run-closed',
  'ceiling', 'floor', 'no-effort-rungs', 'fable-operator-only',
] as const;
export type RunRouteRefuseCode = (typeof RUN_ROUTE_REFUSE_CODES)[number];
export function isRunRouteRefuseCode(v: unknown): v is RunRouteRefuseCode {
  return typeof v === 'string' && (RUN_ROUTE_REFUSE_CODES as readonly string[]).includes(v);
}

/** Account-pool membership (design 2026-09-18 §5.2), task 6 fix round 2 — the
 *  NINTH refusal vocabulary `mail-routes.test.ts`'s scanner checks together
 *  and never merges into `RunRefuseCode` or any sibling, on the standing rule
 *  every union above states: `CoordStore.setAccountPools` (`store.ts`) refuses
 *  synchronously to its caller — nothing is recorded, nothing replays — so its
 *  one member is neither a mail rejection nor a run refusal. Declared here,
 *  not as a bare string literal in `server/src/coord/store.ts`, for the exact
 *  reason `PROGRAM_KICKOFF_SUBJECT`'s docstring gives a few screens up: no
 *  hyphenated literal under `server/src/coord` for that scanner to arbitrate.
 *  A single-member `as const` array today because wave 1 has exactly one
 *  refusal; the array (not a bare string type) is what lets a second member
 *  join later without this becoming a second hand-written union.
 *
 *    multi-pool-not-supported — the caller asked to tag an account into more
 *                                than one pool. Refused before `PoolEdgeLog`'s
 *                                `maxEpoch()`/`append()` ever run, so a
 *                                refused write leaves no journal line and
 *                                opens no transaction. `pool_edges_one_per_
 *                                account`'s own partial unique index is the
 *                                same rule enforced a second way, in SQL,
 *                                should a caller ever reach the store some
 *                                other route than this method. */
export const SET_ACCOUNT_POOLS_REFUSE_CODES = ['multi-pool-not-supported'] as const;
export type SetAccountPoolsRefuseCode = (typeof SET_ACCOUNT_POOLS_REFUSE_CODES)[number];
export function isSetAccountPoolsRefuseCode(v: unknown): v is SetAccountPoolsRefuseCode {
  return typeof v === 'string' && (SET_ACCOUNT_POOLS_REFUSE_CODES as readonly string[]).includes(v);
}

/** How long a `planned` run may carry a `dispatchStartedAt` before the
 *  console calls the dispatch stalled. Deliberately >= the `ws-add` verb
 *  ceiling (`CCD_VERB_TIMEOUT_MS`, server-side) rather than a copy of it:
 *  that number is a TIMEOUT — what the runner enforces, and the point at
 *  which the call is killed — and this one is a RENDERING threshold, which
 *  must not fire until the timeout has certainly elapsed. Two different
 *  questions, so two different names; neither is derived from the other, and
 *  `single-definition` sees one of each. Widening the verb ceiling therefore
 *  does NOT silently move what the console calls stalled — that is a
 *  deliberate edit here, made with this paragraph's inequality in hand. */
export const SPAWN_STALL_MS = 360_000;

/** F7. A `RunHealth.mailReplayMax` at or above this is a delivery climbing toward
 *  `MAIL_REPLAY_MAX_ATTEMPTS` (20, `server/src/watch.ts`), and the board says so.
 *
 *  A RENDERING threshold on `SPAWN_STALL_MS`'s terms — nothing server-side reads
 *  it, and it is deliberately NOT derived from the ceiling it watches. Half is
 *  the point: a warning that fires only AT the ceiling arrives with the message
 *  already parked, which is precisely how mail 120 and mail 129 were discovered
 *  (722 and 911 attempts, both after the work they were meant to steer). */
export const MAIL_REPLAY_WARN_COUNT = 10;

/** F7. An unacked `program-kickoff` older than this is a coordinator that was
 *  never briefed — an open run whose chair nobody ever sat in.
 *
 *  A RENDERING threshold, same argument. Fifteen minutes is the `MAIL_GATE_HELD_MS`
 *  register rather than a copy of any lane number: it clears a full server suite
 *  (~9 min) with room, so a coordinator that is merely busy stays silent. */
export const KICKOFF_UNACKED_MS = 900_000;

/** D-792, §6. WHEN the console is allowed to name the gate holding a delivery.
 *
 *  Three conditions, all of which must hold, and they are here for the same
 *  reason `SPAWN_STALL_MS` is: a threshold the console DRAWS ON must not be a
 *  copy of a number the lane ENFORCES. Nothing in `sweepMail` reads any of
 *  these — reading one would make a gate column a scheduling input, which the
 *  design forbids by name.
 *
 *  `MAIL_GATE_HELD_MS` — how long ONE gate must have held a delivery unbroken
 *  (`now - gateSince`) before that is worth saying out loud. Deliberately far
 *  above a busy worker's ordinary turn: fifteen minutes clears a full server
 *  suite (~9 min) with room, so `not-idle` on a session doing real work stays
 *  silent. Below it the row renders exactly as it did before this field
 *  existed — a worker busy for ninety seconds is not a fault, and drawing it
 *  as one would re-introduce the very lie this design was written against.
 *
 *  `MAIL_GATE_HELD_COUNT` — how many consecutive refusals at that same gate.
 *  `gateSince` alone is not enough: a sweep that ran once, recorded a gate and
 *  then stopped leaves an ageing `gateSince` behind it, and one observation is
 *  not a pattern.
 *
 *  `MAIL_GATE_FRESH_MS` — how recently the most recent refusal was observed
 *  (`now - gateAt`). This is the whole reason `gateAt` is a separate column
 *  from `gateSince`: a sweep that has STOPPED leaves `gateSince` looking
 *  exactly like a sweep that is running and still refusing. Five minutes, not
 *  a small multiple of the sweep cadence, because `gateAt` is stamped by the
 *  SERVER's clock and compared against the VIEWER's — a phone minutes off UTC
 *  must not silence the line.
 *
 *  THE TEST IS ONE-SIDED, deliberately, and this sentence used to claim
 *  otherwise. Only a `gateAt` too far in the PAST silences the line; one in the
 *  FUTURE — which is what a viewer clock running behind the server's produces —
 *  passes, and is pinned that way. The asymmetry is the safe one: a future
 *  stamp means the refusal is at most as old as the skew, so the line is if
 *  anything under-stating the hold. A past-side miss costs a warning nobody
 *  sees; a two-sided test would cost the warning AND make a viewer's wrong
 *  clock look like a wedged sweep. */
export const MAIL_GATE_HELD_MS = 900_000;
export const MAIL_GATE_HELD_COUNT = 3;
export const MAIL_GATE_FRESH_MS = 300_000;

/** One mail row, for the feed and the session strip (both PR J). */
export interface MailSummary {
  /** The MAIL id (`mail.id`) — identifies the message, not any one
   *  recipient's copy of it. NOT the id `GET /api/mail/:id` or
   *  `POST /api/mail/:id/ack` key on — see `deliveryId` below. */
  id: number;
  /** The DELIVERY id (`mail_deliveries.id`) — a SEPARATE `AUTOINCREMENT`
   *  sequence from `id` above (`server/src/coord/schema.ts`) that only
   *  happens to walk alongside it while every mail resolves to exactly one
   *  delivery, and diverges the first time it does not (one mail fanned to
   *  several recipients). This is the id both `GET /api/mail/:id`
   *  (`deliveryEnvelope`) and `POST /api/mail/:id/ack` (`coord.delivery`)
   *  resolve against — the reference-nudge protocol (`renderMailNudge`,
   *  `coord/envelope.ts`) tells a worker to read THIS field, never `id`,
   *  for both calls (re-opened D-41, blocking review finding). */
  deliveryId: number;
  at: number;
  fromId: string;
  toId: string;
  runId: number | null;
  kind: MailKind;
  subject: string;
  artifacts: string[];
  state: MailDeliveryState;
  /** Send attempts this DELIVERY has made (`mail_deliveries.attempts`), as the
   *  lane counts them toward `MAIL_MAX_ATTEMPTS`. On the wire so a back-off is
   *  visible BEFORE the park: without it, a delivery blocked against a dirty
   *  input box for fifteen minutes is byte-identical to one merely waiting its
   *  turn, and the first thing anyone hears is `undeliverable`.
   *
   *  It counts SEND FAILURES only, matching the ceiling exactly — a gate the
   *  lane declines to charge for (`backOff(..., countsAsAttempt: false)`, an
   *  unmeasurable registry row) does not advance it here either, or the number
   *  would be a second, disagreeing story about the same row. */
  attempts: number;
  /**
   * The delivery lane's last failure, RAW (`mail_deliveries.lastError`).
   *
   * FREE TEXT, and it has to be treated as such (PR #75 review round 1,
   * store-7). `backOff` and `rejectDelivery` accept arbitrary strings, and the
   * lane currently passes typed `sendPrompt` errors, registry/lifecycle/tmux
   * diagnoses, and a whole English sentence (`MAIL_REPLAY_CEILING_ERROR`).
   * Four direct SQL writers add the deliberate-cancel sentences `'run
   * closed'`, `'coordinator reclaimed'`, `'recipient rebound'` and `'child
   * workspace reclaimed'`. Those are examples of the column's contents, not
   * a closed census or vocabulary: it is a maintainer's grep target and has
   * never been validated on the way in.
   *
   * SO THE RULE FOR EVERY CLIENT, and it is not negotiable: branch on the ONE
   * literal token you have a surface for (`=== 'draft-present'`), never key a
   * total `Record<string, …>` off it — a value a newer server writes would
   * render as `undefined` on an older client — and never display it raw to an
   * operator. `pwa/test/mail-strip.test.tsx` scans `pwa/src` for both shapes,
   * so this paragraph is a mechanism rather than a request.
   *
   * `null` means no failure is on record, which is not the same as an empty
   * one: it is the shape of a delivery that has never been attempted.
   */
  lastError: string | null;
  /**
   * D-792, and the four fields answer four different questions on purpose.
   *
   * `lastGate` — WHICH ordinary gate refused this delivery most recently, or
   * `null` for "none has", which is a fresh row or one that moved. It is a
   * CLOSED union (`MailGate`), the exact opposite of `lastError` above, so a
   * client MAY key a total `Record<MailGate, …>` off it — while still
   * rendering an unrecognised token raw rather than `undefined`, because an
   * older client can meet a newer server's member.
   *
   * `gateCount` — consecutive refusals at that same gate; `gateSince` — when
   * that gate first refused this row unbroken; `gateAt` — when the most recent
   * refusal was observed. The last two are not redundant: a sweep that has
   * STOPPED leaves `gateSince` looking exactly like one still refusing, and
   * `now - gateAt` is the only thing that separates them.
   *
   * ADDITIVE; `FLEET_PROTO` is deliberately not bumped. An older server omits
   * all four, and absence means "nothing to say about a gate" — never "no gate
   * is holding it", which is a claim this build would be making on that
   * server's behalf.
   *
   * NONE OF THEM IS A SCHEDULING INPUT. They are written after every decision
   * is made, and exist so a reader can tell a delivery that is WAITING from one
   * that is WEDGED — a distinction that previously existed nowhere, and cost
   * eleven hours of an unread nudge to notice.
   */
  lastGate: MailGate | null;
  gateCount: number;
  gateSince: number | null;
  gateAt: number | null;
  /**
   * D-5838 (#754): when this delivery was PARKED, or `null` when it is
   * not. A parked delivery is still `state: 'queued'` — outstanding, not lost:
   * its recipient is alive, its input box would not take the nudge, and the lane
   * delivers it when the box changes (or on its retry timer), rejecting it only
   * after 24 h parked. `state` deliberately does NOT gain a member for it, so
   * every reader that counts `queued` as outstanding stays right. Set only on a
   * `queued` row. ADDITIVE and OPTIONAL: an older server omits it, and absence
   * means "nothing to say about a park".
   */
  parkedAt?: number | null;
  /**
   * Mid-turn mail PR 1 (Overlord wave 171): this delivery's three stored times and its replay count, so a reader can
   * measure how long a mail waited and how long it stayed unread. `at` above is when the mail row was inserted (the
   * server's clock).
   *
   * `deliveredAt` is the time at the START of the sweep pass that last put the nudge into the recipient's pane
   * (`mailPass`'s `now`, written by `markDelivered` once the send succeeds; the server's clock), so it is earlier than
   * the moment the nudge was typed, by the pass's earlier reads and sends. A replay re-dates it: on a replayed row it is
   * the latest delivery, not the first, and `replayCount` says how many replays there were (0 for none).
   *
   * `ingestedAt` is the time of the first `UserPromptSubmit` edge of ANY kind (an operator prompt, another mail's nudge,
   * a brief, not only this mail's) that the mail sweep sampled from the recipient's hook state after a delivery, on the
   * FLEET BOX's clock (`markIngested`, from `sampleEdge`, every `MAIL_SWEEP_MS`, 10 s). It is written once and a replay
   * does not move it, so it can precede `deliveredAt`; a fast turn can overwrite the edge before a sample sees it, so it
   * can be missing or a later prompt's time.
   *
   * `ackedAt` is when an ack committed (`markAcked`, the server's clock): the recipient's, through the ack route, or, for
   * an operator-message nudge, the nudge lane's own ack at the delivery, so there it equals `deliveredAt`.
   *
   * ADDITIVE and OPTIONAL: each is absent until written, absent from an older server, and absent when the stored value is
   * not the canonical spelling of a positive whole number (zero too, except `replayCount`'s), never zero.
   */
  deliveredAt?: number;
  ingestedAt?: number;
  ackedAt?: number;
  replayCount?: number;
}

/** The enforced cap (spec:199-201). The COUNT is a query over `runs`, never
 *  stored beside it — see `CoordStore.capsUsage`.
 *
 *  ONE cap since D-7068 (operator ruling 2026-10-26): the
 *  daily dispatch brake, `maxSessionsPerDay`, is retired, and with it the
 *  rolling 24 h count `dispatchedIn24h` and the `cap-daily` refusal. Both
 *  fields are DROPPED from the wire rather than kept deprecated-optional: the
 *  only reader of this view is the PWA the same server serves, and an older
 *  cached PWA that still reads them gets `undefined` for a dial it no longer
 *  has any use for. The write side is the half the wire rule binds — an older
 *  PWA's body that still carries `maxSessionsPerDay` is accepted and the field
 *  ignored (`decideCaps`, `RETIRED_CAP_FIELDS`). */
export interface CoordCaps { maxConcurrentWorkers: number }

/** The count `CoordStore.capsUsage` DERIVES from `runs` — never stored
 *  beside the limits, for the reason that method's own docstring gives (a
 *  stored counter is a second copy of what `runs` already knows, and the copy
 *  is always the one that drifts).
 *
 *  Named here only since the operator dial shipped (D-1209): before that the
 *  shape existed solely as an inline structural type on one method, because
 *  `dispatchRun` was its only reader and never had to name it.
 *
 *  `running` counts ACTIVE runs only since design 2026-09-14 §7.1 — see
 *  `ACTIVE_RUN_STATES`. */
export interface CoordCapsUsage {
  running: number;
  /** D-8792 (waiting workers spec 2026-11-19 Part 3): how many of `running`'s runs have a worker measured waiting (awake,
   *  idle and quiet 30 minutes with nothing running) or gone (asleep, stopped, dead, archived). Reported in shadow and
   *  live alike: in shadow `running` still counts them against the cap, and only once the operator arms the
   *  `cap-counts-working` Shadow lanes row does the cap leave them out. ADDITIVE: the caps view sends it, an older server
   *  omits it, and the console reads it through one reader (`capsUsageWords`). The store's own `capsUsage()` reads no
   *  worker and omits it. */
  waiting?: number;
  /** D-8792: whether the cap leaves `waiting` out, which is true only while the operator has armed the
   *  `cap-counts-working` row. Sent beside `waiting`; absent or false, the cap counts all of `running`. */
  workingOnly?: boolean;
}

/** What `GET`/`POST /api/coord/caps` answer. The limits and the counts travel
 *  TOGETHER, in one shape and one round trip: a cap without its usage is a
 *  number an operator cannot act on, and a usage without its cap is a number
 *  they cannot read. */
export interface CoordCapsView {
  caps: CoordCaps;
  usage: CoordCapsUsage;
  /** When the caps were last written, or `null` if they never have been (D-1169).
   *
   *  ADDITIVE, and on the VIEW rather than on `CoordCaps`: the view is the
   *  read-side shape, while `CoordCaps` is the stored value that `decideCaps`
   *  merges and `setCaps` writes — a timestamp is not a cap, and widening the
   *  stored type for a display fact is what wave 6 declined to do.
   *
   *  `null` is not "the epoch": migration 1 seeds `updatedAt = 0`, and a dial
   *  that rendered 1970 for a box nobody has ever tuned would be inventing an
   *  event. An older server omits the field entirely, which reads the same way
   *  through whatever reads it.
   *
   *  NO CLIENT READS THIS YET, and saying so is the point — the sentence here used
   *  to claim absence "reads the same way through the one reader that consumes it",
   *  and there is no such reader (`CapsControl` takes a `CoordCapsView` and touches
   *  only `caps` and `usage`). A wire type that teaches a call its own readers do
   *  not make is where a doc lie starts, which `RunSummary.claimedBy` says in as
   *  many words two hundred lines up.
   *
   *  D-1169 IS closed by this field, both halves as that deviation states them —
   *  "the column already exists and only the read is missing", plus `setCaps`
   *  reading its own clock. The read is here and the clock is the caller's. The
   *  dial is a further thing D-1169 names as motivation rather than as a
   *  deliverable, and whoever builds it must treat absent (an older server) and
   *  `null` (a box nobody has tuned) alike — which is why both are spelled out
   *  here rather than discovered then. */
  updatedAt?: number | null;
  /** D-8920: THE CAP IN FORCE, and where it comes from (`shared/runCap.ts`, which holds the vocabulary and
   *  the field's one reader, `readCapNow`). ADDITIVE: an older server omits it, and then the console shows
   *  `caps.maxConcurrentWorkers` as before. It is on the VIEW, not on `CoordCaps`, for `updatedAt`'s reason: `CoordCaps`
   *  is the stored number, which since this field is the operator's override when one stands and otherwise only the
   *  number used while the host is unmeasured. */
  capNow?: CoordCapNow;
}

/** A file staged into ~/.cc-clips/<id>/, ready to be named in a prompt. The
 *  server reports no dimensions — it has no image decoder, and never will. */
export interface StagedClip { path: string; name: string; bytes: number }

/**
 * What the clip store admits, and what it still tells apart — ONE definition,
 * because it is read in five places that must not drift: the upload gate, the
 * stored-name rule, the path regex, the composer's own naming, and the
 * renderer's thumbnail-or-chip decision.
 *
 * ANY FILE is admitted (the operator's goal of 2026-11-24): the gate is the
 * SHAPE of the extension, never a list of formats. A list stopped where it did
 * because a document was staged for what `Read` could open off its path; the
 * session has a shell as well as `Read`, so which file types it can open is
 * the session's business, not the store's. The store's business is that every
 * name it writes is one this whole lane can store, find in a prompt and serve.
 *
 * The SHAPE: the file's own extension (after its last dot), letters and digits
 * only, 1 to `CLIP_EXT_MAX` characters. Stored lower-cased. A name with no
 * extension of that shape is given a neutral one by the composer before it
 * uploads (`pwa/src/session/useAttachImage.ts`), so the gate still refuses it
 * from any other client.
 *
 * The one list that remains is the PICTURES. A picture is staged for what it
 * LOOKS like, so the composer may re-encode it (downscale, JPEG) and the
 * bubble draws it as a thumbnail. Every other file is staged for what READS it
 * and arrives byte for byte; a canvas pass over a PDF produces a picture of
 * nothing. What the clip route will serve INLINE is a separate allow-list on
 * the server (`CLIP_MIME`, `server/src/clip.ts`): any other extension is
 * served as an opaque download.
 */
export const CLIP_IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'] as const;

/** The longest extension the store keeps. 12 holds every common one
 *  (`webmanifest` is 11); anything longer is treated as no extension. */
export const CLIP_EXT_MAX = 12;

/** The stored extension's pattern, for the regexes that gate clip names and
 *  paths: lower-case letters and digits, 1 to `CLIP_EXT_MAX` of them. The name
 *  is historical — it was the `png|jpg|…` alternation, and the upload gate in
 *  server.ts still imports it under that name. Derived, so the shape is
 *  stated once. */
export const CLIP_EXT_ALT = `[a-z0-9]{1,${String(CLIP_EXT_MAX)}}`;

/** The same shape for a name as an uploader wrote it, built exactly as the
 *  server's upload gate builds it: `CLIP_EXT_ALT` with the case-insensitive
 *  flag and no Unicode flag, which matches ASCII letters of either case and
 *  nothing else. Tested BEFORE lower-casing, because `toLowerCase` folds some
 *  non-ASCII letters to ASCII (the Kelvin sign becomes `k`) and the gate does
 *  not, so testing after would admit a name the server refuses. */
const CLIP_EXT_RAW_RE = new RegExp(`^(?:${CLIP_EXT_ALT})$`, 'i');

/** The extension a file would be stored under: its own, after the last dot
 *  of its last path segment, lower-cased, when it has the admitted shape; ''
 *  when it has none (a dot in a directory name above it is not one). */
export function clipExtOf(nameOrPath: string): string {
  const ext = /\.([^./]*)$/.exec(nameOrPath)?.[1] ?? '';
  return CLIP_EXT_RAW_RE.test(ext) ? ext.toLowerCase() : '';
}

/** True when a filename carries an extension the clip store admits. */
export function hasClipExt(nameOrPath: string): boolean {
  return clipExtOf(nameOrPath) !== '';
}

/**
 * True for a clip a renderer should draw as a picture rather than as a
 * document chip. Decided on the EXTENSION, never on a MIME type: the stored
 * name is all a bubble has — it is rebuilt from the prompt text, which carries
 * no types — and the extension in it is the real one `clipName` wrote.
 */
export function isImageClip(nameOrPath: string): boolean {
  return (CLIP_IMAGE_EXTS as readonly string[]).includes(clipExtOf(nameOrPath));
}

/** The limits that remain once any file is admitted: bytes per file and files
 *  per message. The server enforces both (its upload and prompt routes); the
 *  composer reads these to refuse early and to say which limit and the size. */
export const CLIP_MAX_BYTES = 12 * 1024 * 1024;
export const CLIP_MAX_PER_MESSAGE = 4;

/**
 * A clip path anywhere in a string: `…/.cc-clips/<session>/clip-<stem>.<ext>`.
 * Matched by SHAPE, never by touching the filesystem, so it works client-side.
 * The closing look-ahead is what stops a longer run of letters being read as
 * a path with half an extension: no stored name has one, so the text is not
 * a clip path.
 * Exported WITHOUT the `g` flag to avoid stateful `lastIndex` — a g-flagged
 * module-scope regex returns alternating true/false on successive `.test()` calls.
 * Internal consumers build their own `new RegExp(CLIP_PATH_RE.source, 'g')`.
 */
export const CLIP_PATH_RE =
  new RegExp(`\\/[^\\s]*\\/\\.cc-clips\\/[^/\\s]+\\/clip-[A-Za-z0-9._-]+\\.(?:${CLIP_EXT_ALT})(?![A-Za-z0-9])`);

/**
 * Attachment paths first, each on its own line, then the user's text. Paths
 * lead so the transcript reads image-above-caption.
 *
 * LEADING BLANK LINES ARE STRIPPED FROM `text`. This filter used to drop empty
 * ARRAY MEMBERS only, so a prompt beginning with a newline typed an empty
 * literal, then M-Enter, then the real text — leaving the input box's MARKER
 * ROW blank. That is not cosmetic: `submitted()` proves a send with
 * `!draftOf(pane).startsWith(needle)` and `needle` is the first NON-blank
 * line, so on a blank marker row the proof is vacuous — measured, a pane
 * byte-identical before and after Enter returns ok:true and the message is
 * silently lost. Typing one is never worth what it costs: the blank row DOES
 * land in the box — that is the bug above, not a hypothetical — it carries
 * nothing the message needed, and it takes the send proof with it.
 *
 * NOT "the box cannot hold a blank marker row", which is what this passage
 * said when it landed and which the rest of this wave then falsified: it can,
 * and two shipped guards exist because it can — `submitEnter`'s
 * `blank-first-row` and the clobber guard's `hasContentBelowMarker`
 * (`server/src/inject/send.ts`, which states the same position). What is
 * removed here is US as a producer of that shape; a human pressing Enter in
 * the box before typing still is one.
 *
 * INTERIOR and TRAILING blank lines are untouched: only the marker row is at
 * stake, and an interior blank line is the message.
 *
 * PRICE, stated rather than discovered: stripping on this side makes the
 * `splitClipPaths` round-trip LOSSY. `splitClipPaths(composePrompt(t, a))`
 * cannot return a `rest` that begins with the blank lines `t` began with. That
 * is accepted — `splitClipPaths` already trims leading blank lines off its own
 * result, so the round trip was never byte-exact at that edge anyway.
 */
export function composePrompt(text: string, attachments: readonly string[]): string {
  // `[^\S\n]` (horizontal whitespace) rather than `\s`, so a run of blank-ish
  // lines is eaten one WHOLE LINE at a time and the first content line keeps
  // its own indentation — a `\s*` strip would reflow an opening code fence or
  // a bullet's hanging indent.
  const body = text.replace(/^(?:[^\S\n]*\n)+/, '');
  return [...attachments, body].filter((part) => part !== '').join('\n');
}

/**
 * Inverse of composePrompt, for rendering. Pulls every clip path out wherever it
 * sits — own line, leading, trailing or mid-line — because `ccd clip` types the
 * path with no Enter, so the user's prose lands on either side of it. Paths come
 * back in document order and deduplicated; the prose has the holes closed up.
 *
 * Whitespace is touched on the lines a path came OUT of and nowhere else. An
 * earlier revision collapsed space runs on every line, and MessageBubble runs
 * this over every user turn into a `white-space: pre-wrap` bubble — so every
 * pasted code block, stack trace, log line and aligned table in the entire
 * history rendered flattened, attachment or not.
 */
export function splitClipPaths(text: string): { paths: string[]; rest: string } {
  const paths: string[] = [];

  const cleanedLines = text.split('\n').map((line) => {
    let hit = false;
    const stripped = line.replace(new RegExp(CLIP_PATH_RE.source, 'g'), (match) => {
      hit = true;
      if (!paths.includes(match)) paths.push(match);
      return '';
    });
    // No path left this line: hand it back byte-identical, indentation and all.
    if (!hit) return line;
    // A path DID leave a hole here — close it up. `ccd clip` types the path with
    // a trailing space, and pulling one out mid-line would leave a double space.
    const cleaned = stripped.replace(/[^\S\n]+/g, ' ').trim();
    // Non-empty before, empty now: the line held only a path. Drop it entirely
    // rather than leave a blank that merges nothing and separates nothing.
    return cleaned === '' ? null : cleaned;
  });

  const kept = cleanedLines.filter((line): line is string => line !== null);
  // Trim by LINE, not by character: a `.trim()` over the joined result would eat
  // the indentation of a message that opens on an indented line.
  while (kept.length > 0 && kept[0]!.trim() === '') kept.shift();
  while (kept.length > 0 && kept[kept.length - 1]!.trim() === '') kept.pop();

  return { paths, rest: kept.join('\n') };
}

// ─── Auth — the session gate's wire vocabulary (Stage 3a) ───────────────────
//
// Declared HERE for `AccountsResponse`'s reason, one section up: the server
// produces these shapes and the PWA consumes them, and a shape restated on each
// side is a shape that drifts. `server/test/auth-wire.test.ts` pins the runtime
// half and `pwa/test/auth-wire.test-d.ts` pins that the same declarations
// resolve under the PWA's bundler resolution — one definition, two importers.
//
// NOTHING IN THIS SECTION IS A FLEET FRAME, so `FLEET_PROTO`/`FLEET_PROTO_MIN`
// do not move; they stay 1. Adding a route family is not a protocol change, and
// the wire-discipline rule this file states at :560-566 is about a peer reading
// a frame it did not expect — an HTTP route an old client never calls cannot
// present that problem.

/**
 * Why the gate answered the way it did. SIX outcomes, a union, never a boolean —
 * and the boolean is not a hypothetical alternative, it is the shipped defect
 * this vocabulary is written against.
 *
 * `server/src/coord/token.ts` (D-39) folded `'unconfigured'` into `'ok'`: a box
 * with NO token configured returned the same answer as a box whose token
 * matched, and the mail lane ran unauthenticated. The two conditions a caller
 * handles differently had collapsed to one value — the overloaded-null defect
 * (`CLAUDE.md`), wearing an enum's clothes. Here the polarity is inverted and
 * each member names a DIFFERENT thing the operator must do:
 *
 *  - `ok`            — a live session, or the flag is off. Proceed.
 *  - `wrong`         — the passphrase (or the assertion) did not verify. Retry
 *                      is the remedy, and it is rate-limited.
 *  - `unconfigured`  — `CCRC_AUTH=on` but no `~/.ccrc/auth.scrypt` exists. NOT
 *                      "wrong": nothing the user can type will ever match, and
 *                      the login screen must say `ccrc passwd`, not "try again".
 *                      Fails SHUT — an absent secret never means "let them in".
 *  - `locked-out`    — the login rate limiter's window is closed. Distinct from
 *                      `wrong` because the answer is a clock, not a keyboard.
 *  - `expired`       — a session that WAS valid no longer is: past its TTL, or
 *                      stamped with a generation `ccrc passwd` has since bumped.
 *                      Distinct from `no-session` so the PWA can say "you were
 *                      signed out" instead of showing a cold login screen.
 *  - `no-session`    — no cookie, or one this build cannot parse. The ordinary
 *                      first visit, and the ordinary unparseable-cookie case:
 *                      both mean "present credentials", neither is an error.
 *
 * `AuthStatus['mode']` below is a DIFFERENT axis and deliberately not this type
 * — see its own note.
 */
export type AuthVerdict =
  | 'ok' | 'wrong' | 'unconfigured' | 'locked-out' | 'expired' | 'no-session';

/**
 * The runtime list, derived from the type — `PR_REASON_MAP`'s idiom (:264) and
 * its exact guarantee: `Record<AuthVerdict, true>` makes a seventh verdict a
 * TS2739 here ("missing the following properties") instead of a list that is
 * silently one short, and a key the union does not have a TS2353. A
 * hand-written `readonly AuthVerdict[]` gives neither.
 *
 * `Object.keys` is safe to derive an order from: every key is a non-numeric
 * string, for which insertion order is specified. Nothing downstream depends on
 * the order regardless — the consumers ask membership.
 */
const AUTH_VERDICT_MAP: Record<AuthVerdict, true> = {
  ok: true, wrong: true, unconfigured: true, 'locked-out': true,
  expired: true, 'no-session': true,
};
export const AUTH_VERDICTS: readonly AuthVerdict[] =
  Object.keys(AUTH_VERDICT_MAP) as AuthVerdict[];

/**
 * The only way to narrow an untrusted string to an `AuthVerdict` — same shape
 * and same reasoning as `isPrReason` (:286): the parameter is `unknown`, so
 * nothing is smuggled in by claiming it is already a verdict, and the CONSTANT
 * is cast rather than the input (`AUTH_VERDICTS.includes(raw as AuthVerdict)`
 * would assert the very thing the check is asking).
 *
 * The PWA is the caller that needs it: a 401's JSON body arrives as `unknown`
 * and has to become a verdict before the login screen can choose its sentence.
 */
export function isAuthVerdict(v: unknown): v is AuthVerdict {
  return typeof v === 'string' && (AUTH_VERDICTS as readonly string[]).includes(v);
}

/**
 * `POST /api/auth/login`'s body. The passphrase travels in the body and NOWHERE
 * else — never a query string, never a header — because both of those are
 * routinely logged by proxies and by the server's own request logging.
 *
 * There is deliberately NO `LoginResponse` type. A successful login is `204 No
 * Content` plus `Set-Cookie`: the cookie IS the response, and an empty
 * interface would be a shape the server never sends and the PWA would then be
 * tempted to parse. A REFUSAL does carry a body (`{ verdict: AuthVerdict }`
 * plus, when `locked-out`, a retry hint) — that shape belongs to the route that
 * sends it (Task 5), not here, because it is a refusal envelope shared with the
 * gate rather than a login-specific document.
 */
export interface LoginRequest {
  passphrase: string;
}

/**
 * `GET /api/auth/status` — the box's standing gate posture, which is what the
 * login screen reads BEFORE anyone types anything.
 *
 * `mode` is not an `AuthVerdict` and must not be conflated with one: a verdict
 * is THIS REQUEST's outcome, `mode` is how the box is configured. `'off'` and
 * `'passphrase'` are not verdicts at all, which is the proof they are different
 * axes; `'locked-out'` appears in both spellings on purpose, because a browser
 * arriving mid-window needs to be told to wait before it offers a field that
 * cannot succeed.
 *
 *  - `'off'`        — `CCRC_AUTH` is off; the gate is a passthrough and
 *                     `authed` is true for everyone. The shipped default.
 *  - `'passphrase'` — the gate is armed and a secret exists.
 *  - `'locked-out'` — armed, and the login rate limiter's window is closed.
 *
 * `passkeysEnrolled` is a COUNT, not a boolean, for two surfaces: the login
 * screen decides whether to offer the passkey button at all (`> 0`), and the
 * enroll screen renders the number. It is intentionally not a list of
 * credential ids — an unauthenticated caller learns how many keys exist, which
 * it must to draw the right screen, and nothing that identifies them.
 *
 * NOTE the state this shape does NOT have: "armed but no secret file"
 * (`AuthVerdict`'s `'unconfigured'`). That is a misconfigured box, and it is
 * reported by `ccrc doctor` (Task 9) rather than published on an unauthenticated
 * route, where it would advertise exactly which boxes are unenterable-but-open.
 */
export interface AuthStatus {
  authed: boolean;
  passkeysEnrolled: number;
  mode: 'off' | 'passphrase' | 'locked-out';
  /**
   * The DISTINCT `rpId` values over this box's stored passkeys, sorted — names
   * only, never a credential id, a count, or key material (Stage 3b, spec D7).
   *
   * It exists for ONE sentence: a box renamed by `ccrc expose` keeps its old
   * credentials on disk, every ceremony against them fails with the browser's
   * generic `NotAllowedError`, and the login screen used to render "cancelled"
   * for a state that is really "enrolled under the old name". With this field
   * the screen can say what is true — and the anonymous ruling is
   * `passkeysEnrolled`'s: the login screen reads it BEFORE anyone signs in, and
   * "some passkey exists for some name" is already disclosed by the passkey
   * button being drawn at all.
   *
   * ADDITIVE, `FLEET_PROTO` stays 1, and ABSENT means "unknown", never "no
   * passkeys": an older server omits the field entirely, and the producer emits
   * it only when at least one credential exists, so absence and emptiness never
   * become two spellings from one build. A reader that collapsed absent to `[]`
   * would tell every operator on an older server their keys were gone.
   */
  enrolledRpIds?: string[];
}

// ── WebAuthn (Task 8) ──
//
// EVERY `…B64url` field below is base64url — RFC 4648 §5, the `-`/`_` alphabet
// with NO `=` padding. That is what the browser's own WebAuthn JSON helpers
// emit and what `Buffer.from(s, 'base64url')` reads; standard base64 would
// round-trip through `+`/`/` and break the first time one of these rides in a
// URL or a JSON string that something re-encodes. The suffix is on the field
// NAME rather than only in a comment so a caller cannot hand `toString('base64')`
// to it without reading what it is called.
//
// These are the shapes only — no crypto lives in L0, and none can: `shared/`
// imports nothing, not even `node:*`.

/**
 * The COSE algorithm identifier for ECDSA-P256-SHA256 — the ONE algorithm this
 * box's passkeys use, and a WIRE value rather than a server implementation
 * detail, which is why it lives here.
 *
 * THREE CONSUMERS, ONE DEFINITION, and that is the whole reason it is not just
 * written `-7` where each needs it. The PWA hands it to
 * `navigator.credentials.create` as `pubKeyCredParams`; the server verifies
 * `PasskeyRegisterFinish.algorithm` against it, and re-checks it on every
 * assertion; `server/src/auth/webauthn.ts` derives its `SUPPORTED_ALGS` list
 * from it. Three hand-typed `-7`s across two packages is precisely the shape
 * `single-definition.test.ts` exists to fail the build on — and the failure
 * would be silent rather than loud: a PWA asking for one algorithm while the
 * server accepts another produces an enrolment the browser completes and the
 * server refuses, with nothing anywhere naming the mismatch.
 *
 * WHY ONLY THIS ONE — and why the server's list is a list rather than this
 * constant alone — is argued at `SUPPORTED_ALGS` in `server/src/auth/webauthn.ts`:
 * ES256 is mandatory-to-implement for WebAuthn authenticators, so one member
 * costs no device compatibility, and every other algorithm is verification
 * surface nobody needs.
 */
export const COSE_ES256 = -7;

/**
 * Server→client, `POST /api/auth/passkey/register/start`. Behind the session
 * gate: enrolling a key requires already being logged in with the passphrase.
 *
 * `rpId` is SENT, not derived by the client from its own origin, and not
 * derived by the server by stripping labels off a hostname. It is the
 * registrable domain from `CCRC_RP_ID` config, and label-stripping walks
 * straight into the public-suffix hazard (`ts.net`, `duckdns.org` are public
 * suffixes; a credential scoped to one would be offered to every other box
 * under it). It is echoed here so the client's `create()` call and the server's
 * stored binding cannot disagree — a box renamed between enroll and use fails
 * loudly ("enrolled for localhost — re-enroll") instead of silently not
 * matching.
 */
export interface PasskeyRegisterStart {
  challengeB64url: string;
  rpId: string;
  /** The `user.id` handed to `navigator.credentials.create` — an opaque
   *  per-box handle, never an email or a username. Single-operator boxes have
   *  no user identity to carry (spec §6 holds that seam for a later product decision),
   *  so this exists to satisfy the ceremony, not to name anyone. */
  userHandleB64url: string;
}

/**
 * Client→server, `POST /api/auth/passkey/register/finish`. The client sends the
 * PUBLIC KEY ALREADY EXTRACTED — `PublicKeyCredential`'s own
 * `response.getPublicKey()` returns SPKI DER — which is what lets the server
 * verify assertions with `node:crypto` alone and parse NO CBOR. That is the
 * whole no-new-dependency argument, and it lives in the shape of this
 * interface: an `attestationObject` field here would drag a COSE decoder in
 * behind it.
 */
export interface PasskeyRegisterFinish {
  credentialIdB64url: string;
  /** SubjectPublicKeyInfo DER, from `response.getPublicKey()`. */
  publicKeySpkiB64url: string;
  /** The COSE algorithm identifier, from `response.getPublicKeyAlgorithm()` — a
   *  NUMBER (ES256 is -7, RS256 is -257), never a name, so the server refuses
   *  an algorithm it cannot verify rather than guessing from a string. */
  algorithm: number;
  authenticatorDataB64url: string;
  clientDataJsonB64url: string;
}

/** Server→client, `POST /api/auth/passkey/assert/start`. Unauthenticated by
 *  necessity — this is how you log IN — and rate-limited on its own looser
 *  budget, because a free challenge is a free CPU oracle. */
export interface PasskeyAssertStart {
  challengeB64url: string;
  /** As `PasskeyRegisterStart.rpId`, and for the same public-suffix reason. */
  rpId: string;
  /** `allowCredentials`, flattened to the ids: every credential this box would
   *  accept. Empty means none are enrolled, and the client must fall back to
   *  the passphrase rather than prompting for a key that cannot exist. */
  allowCredentialIdsB64url: readonly string[];
}

/** Client→server, `POST /api/auth/passkey/assert/finish`. `signatureB64url` is
 *  DER as the authenticator produced it — `createVerify('SHA256')` reads DER
 *  natively, so nothing here unpacks it into (r, s). */
export interface PasskeyAssertFinish {
  credentialIdB64url: string;
  authenticatorDataB64url: string;
  clientDataJsonB64url: string;
  signatureB64url: string;
}

/**
 * One enrolled key, as the ENROLMENT SCREEN sees it — `GET /api/auth/passkeys`,
 * which is BEHIND the session gate.
 *
 * NOT an anonymous shape, and the difference from {@link PasskeyAssertStart}'s
 * bare id list is the point: `enrolledAt`/`lastUsedAt`/`label` are how an
 * operator tells one key from another when deciding which to revoke ("the phone
 * I lost, last used three weeks ago"), and they are exactly the fields that
 * would be a fingerprinting gift to an anonymous caller. Two routes, two
 * audiences, two shapes.
 *
 * `label` is the enrolling device's user-agent, truncated. It is attacker-
 * controlled text that a browser will render, so the PWA must treat it as text
 * and never as markup — React does that by default, which is why it is safe to
 * carry here at all.
 */
export interface PasskeySummary {
  /** base64url — the id `DELETE /api/auth/passkey/:id` takes. */
  credentialIdB64url: string;
  label: string;
  enrolledAt: number;
  lastUsedAt: number;
  /** Whether user verification was performed at enrolment. Informational: the
   *  policy is enforced on every assertion from the authenticator's own flags,
   *  never from this. */
  uvAtEnrollment: boolean;
}

/**
 * `GET /api/auth/passkeys` — the enrolment screen's whole view. Gated.
 *
 * `storeUnreadable` IS NOT A NICETY (D-132). The credential file has three
 * states, not two — absent, readable, and PRESENT-BUT-UNREADABLE — and the third
 * one used to be reported as an empty list, i.e. as "no passkey is enrolled on
 * this box". An operator who believes that enrols, and the enrolment REWRITES
 * the file from an in-memory array that is empty only because the read failed,
 * destroying the credentials that were there. So the screen is told the
 * difference, and the server refuses the enrolment besides.
 */
export interface PasskeyListResponse {
  credentials: PasskeySummary[];
  /** True iff the file EXISTS and could not be read or parsed. `credentials` is
   *  then empty for a reason that is not "there are none". */
  storeUnreadable: boolean;
}

/* ---------------------------------------------------------------------------
 * THE LIFECYCLE JOURNAL — build 9, §1 (D1-D7). The fleet's PAST TENSE.
 *
 * Every act a session or a human takes on the fleet leaves an append-only
 * NDJSON line in `$REG/.lifecycle/`, a dot-prefixed DIRECTORY that `_reg_purge`
 * (`ccd:484-582`) structurally cannot reach — its suffix filter globs
 * `$REG/<id>.*` and ids never begin with a dot. That is what makes a
 * destruction record possible at all: a new registry FIELD would be destroyed
 * by the loop the day it was added.
 *
 * NAME COLLISION, SAID OUT LOUD SO THE NEXT READER DOES NOT CONFLATE THEM.
 * `SessionLifecycle` / `sessionLifecycle()` / `LifecycleField` /
 * `LifecycleInput` (:963-1260 above) classify a registry row AS IT IS NOW —
 * WHY a session is not alive. Everything below is what was DONE, by whom, and
 * with what result. Two different lifecycles, two different questions. The
 * journal half is prefixed `LC_` / `Lifecycle{Act,Outcome,Obs,Dec,Meas,Event}`
 * and lives here, at the far end of the file, rather than beside them.
 *
 * Nothing here decides anything about the fleet. ccd cannot refuse on identity
 * — single UNIX user, attribution not authentication — and this vocabulary does
 * not pretend otherwise. The record IS the mechanism.
 * ------------------------------------------------------------------------- */

/**
 * Every act ccd can journal. ONE WORD PER OPERATOR-VISIBLE ACT, named for the
 * verb a person would say and not for the bash function that implements it:
 * `destroy`, because `ws-rm` and `ws-gc --prune` both destroy a workspace and
 * a reader asking "what destroyed this" must not have to know which ran. The
 * verb itself travels separately, in `LifecycleEvent.verb`.
 *
 * `unknown` IS THE READER'S DEGRADE, NEVER A CALL SITE'S CHOICE (D6). A line
 * naming an act this build does not model is ingested as `unknown`, with the
 * token preserved in `LifecycleEvent.badact` and the bytes in `raw`: a byte we
 * saw and could not model is a different fact from a byte that was never
 * there, and both differ from a row we dropped. So ccd's own `_LC_ACTS` holds
 * this list MINUS `unknown` — set-equal in both directions, pinned by
 * `server/test/lifecycle-vocabulary.test.ts`, which EXECUTES the bash array
 * rather than grepping for it.
 *
 * Adding an act is a two-line edit here (union member + map key) and a
 * `_LC_ACTS` entry in ccd. `Record<LifecycleAct, true>` makes forgetting the
 * map a TS2739 and an extra key a TS2353; the cross-language test makes
 * forgetting ccd a red suite. A hand-written `readonly LifecycleAct[]` gives
 * neither, which is why `LIFECYCLE_ACTS` is derived below.
 */
export type LifecycleAct =
  | 'create'        // ws-add minted a workspace
  | 'claim'         // _reg_claim wrote `started`
  | 'purge'         // _reg_purge is about to unlink the row (the D3 backstop)
  | 'supervise'     // _ws_supervise enabled the unit
  | 'unsupervise'   // _ws_unsupervise disabled it and stamped `.stopped`
  | 'destroy'       // ws-rm / ws-gc --prune removed a workspace
  | 'rename'        // ws-rename moved the branch
  | 'hold' | 'release'
  | 'archive' | 'restore'
  | 'attic-drop'    // ws-attic --drop deleted pinned refs
  | 'reap'          // ws-reap
  | 'reclaim'       // ws-reclaim (spec 2026-09-22 §5.9): a CHILD's pin-then-teardown,
                    // server-composed. DISTINCT FROM `reap`: a reap is a human's
                    // confirmed removal of an archived workspace; a reclaim is the
                    // automated end of a workspace dispatch minted for one run. One
                    // act per verb, so the journal never has to be read with a verb
                    // filter to tell the two apart.
  | 'expire'        // ws-expire (spec 2026-09-24 §5.3): an ARCHIVED workspace's pin-then-
                    // teardown, server-composed seven days after its archive. Its own act,
                    // never `reclaim`'s: the population, the token and the deciding rung
                    // differ, and stage 4's crash clause reads a deliberate removal by act.
  | 'collect'       // ws-collect (spec 2026-09-22 §5.10): a witnessed child TEMP ROOT whose
                    // workspace is already gone, moved aside and removed. Its own act, never
                    // `reclaim`'s: it removes no workspace and puts down no session (no row
                    // stands for the id when it acts), so no removal set counts it.
  | 'rehome'        // A session's HOME account moving. TWO EMITTERS, both
                    // landed (account pools, wave 2b): the 5-second tick's
                    // own re-seed (`_auto_swap_check`, §5.5.4 — grep
                    // `ccd/ccd` for its `_lc_done rehome` call) journals
                    // `meas.reason pool` when a project's retag makes a
                    // pinned `.home` disagree with it; `cmd_prefer` (`ccd
                    // prefer`, an operator's own `.home` write) journals
                    // `meas.reason prefer` at the same act — the one
                    // unconditional `.home` writer in that file, and until
                    // it landed the only account decision the journal could
                    // not show.
                    // DISTINCT FROM `swap`: `swap` moves the session it is
                    // running on, `rehome` moves the account it returns to.
                    // This vocabulary is wire-facing and additive-only, so a
                    // newer ccd emitting `rehome` at an older server is what
                    // absence-permits exists to survive.
  | 'gc'            // RESERVED, and nothing emits it — `ws-gc --prune`'s
                    // per-row removals go out as `destroy` with `verb ws-gc`
                    // (ccd:10395, ccd:10508). A run-level line would need an
                    // identity `_lc_emit` cannot express: it takes a session
                    // id, and a prune RUN sweeps many. Kept rather than
                    // removed because this vocabulary is wire-facing and
                    // additive-only — a newer ccd emitting `gc` at an older
                    // server is what absence-permits exists to survive.
  | 'spawn'         // _spawn_settle, CHANGE-ONLY (§2)
  | 'route'         // a routing field written (routing spec 2026-09-14 §5.3):
                    // `cmd_route` is the one emitter; dec.actor / dec.reason
                    // carry who and why, `detail` carries "<field>: <from> ->
                    // <to>" (no new dec key — the dec vocabulary is pinned at
                    // four). Additive on the wire, as every act is.
  | 'start' | 'ensure' | 'swap' | 'enable' | 'stop' | 'forget' | 'hibernate'   // `hibernate` (D-5242): `ccd hibernate`, a DELIBERATE stop of a long-idle session journalled before its own `unsupervise` row (surface `none`, which alone reads as a crash); its own act so the journal never needs a filter to tell a sleep from a stop; `ensure` wakes it
  | 'shed-deps'     // ws-shed-deps (D-7278): a sleeping session's git-ignored, untracked dependency
                    // directories removed, server-composed. Its own act: it removes no workspace,
                    // puts down no session and changes no git fact, so no removal set counts it.
  | 'unarchive'     // a return verb's gate (wave 3b) or `_spawn_start` cleared
                    // an archive stamp because a pane was asked for. DISTINCT
                    // FROM `restore`: that is the deliberate way back; this is
                    // a start/ensure/swap/enable on an archived row (#127).
  | 'unknown';      // the reader's degrade. NEVER written by a ccd call site.

/** Derived from the type, never restated beside it — `PR_REASON_MAP`'s idiom
 *  (:299) and its exact guarantee. Module-private: only the derived list and
 *  the guard are exported, so `LIFECYCLE_ACTS.includes(raw as LifecycleAct)`
 *  — asserting the very thing the check asks — has no shorter route than
 *  `isLifecycleAct`. */
const LIFECYCLE_ACT_MAP: Record<LifecycleAct, true> = {
  create: true, claim: true, purge: true, supervise: true, unsupervise: true,
  destroy: true, rename: true, hold: true, release: true, archive: true, restore: true,
  'attic-drop': true, reap: true, reclaim: true, expire: true, collect: true, rehome: true, gc: true, spawn: true, route: true, start: true, ensure: true,
  swap: true, enable: true, stop: true, forget: true, hibernate: true, 'shed-deps': true, unarchive: true,
  unknown: true,
};
export const LIFECYCLE_ACTS: readonly LifecycleAct[] =
  Object.keys(LIFECYCLE_ACT_MAP) as LifecycleAct[];

/** The one act ccd may never name at a call site. Exported so every filter
 *  that excludes the degrade filters by THIS, not by a literal a later edit
 *  could quietly point at the wrong member — the improvement on
 *  `SESSION_LIFECYCLES.filter((s) => s !== 'unmeasurable')`, which spells its
 *  exclusion inline in two suites. */
export const LC_ACT_UNKNOWN: LifecycleAct = 'unknown';

/** The only way to narrow an untrusted string to a `LifecycleAct`. The
 *  parameter is `unknown` so nothing can be smuggled in by claiming it is
 *  already an act, and the CONSTANT is cast rather than the input. */
export function isLifecycleAct(v: unknown): v is LifecycleAct {
  return typeof v === 'string' && (LIFECYCLE_ACTS as readonly string[]).includes(v);
}

/**
 * What happened to the act. D4: the destructive verbs (`ws-rm`, `ws-reap`,
 * `ws-gc --prune`, `forget`) write one `intent` line BEFORE the irreversible
 * act and one outcome line after, sharing a `tx`.
 *
 * THERE IS DELIBERATELY NO `orphaned` MEMBER. "An `intent` with a `failed`
 * sibling is a half-destroyed workspace; an `intent` with no sibling at all is
 * a process that died mid-destroy" is a fact about a PAIR of rows, DERIVED BY
 * THE READER and never stored — a writer cannot know it, and storing it would
 * give the reader two sources for one fact.
 *
 * `_lc_obs` gathers the `obs` block once per process and emits nothing, so it
 * contributes no outcome — there is NO `observed` member. If wave 2 finds it
 * must emit, adding one here is the same two-line edit as an act.
 */
export type LifecycleOutcome =
  | 'intent'    // said before the irreversible act
  | 'done'      // it happened
  | 'refused'   // ccd declined; `LifecycleEvent.refusal` carries the token
  | 'failed'    // it was attempted past the point of no return and did not finish
  | 'unknown';  // the reader's degrade, exactly as `LifecycleAct.unknown`

const LIFECYCLE_OUTCOME_MAP: Record<LifecycleOutcome, true> = {
  intent: true, done: true, refused: true, failed: true, unknown: true,
};
export const LIFECYCLE_OUTCOMES: readonly LifecycleOutcome[] =
  Object.keys(LIFECYCLE_OUTCOME_MAP) as LifecycleOutcome[];

/** The outcome side's degrade, named once for the same reason `LC_ACT_UNKNOWN`
 *  is: `journalparse.ts`'s `isLifecycleOutcome(raw) ? raw : LC_OUTCOME_UNKNOWN`
 *  and ccd's `_LC_OUTCOMES` (this list minus this member) must not each spell
 *  it inline. Both halves of the vocabulary have a degrade; both name it. */
export const LC_OUTCOME_UNKNOWN: LifecycleOutcome = 'unknown';

export function isLifecycleOutcome(v: unknown): v is LifecycleOutcome {
  return typeof v === 'string' && (LIFECYCLE_OUTCOMES as readonly string[]).includes(v);
}

/**
 * What the KERNEL says about the process that ran ccd, resolved from
 * `/proc/self/cgroup`'s `0::` path (D2). Unforgeable by env — the systemd unit
 * names the session id in the path, which is respawn provenance nothing on
 * this box has today.
 *
 *   `app.slice/ccrc-agent.service`           -> agent
 *   `app.slice/tmux-spawn-<uuid>.scope`      -> pane
 *   `app.slice/claude-session@<id>.service`  -> supervisor
 *   `user.slice/session-N.scope`             -> login
 *
 * TWO SPELLINGS, ONE FACT, AND THE MAPPING IS WRITTEN DOWN HERE SO NOBODY
 * "FIXES" EITHER: on the WIRE this value is `LifecycleObs.cg` (ccd writes
 * `obs.cg`, spec-mandated); as a DERIVED PAIR crossing the L1/L3 seams it is
 * `obsClass`, matching this file's `corroboration(obsClass, decSurface)`
 * parameter names and `ProvenancePair` in `server/src/coord/store.ts`. Same
 * for `LifecycleDec.surface` <-> `decSurface`. Wire names are short because a
 * million lines carry them; seam names are explicit because a reader of one
 * call site has no object to look at.
 *
 * `unknown` means the path WAS read and matched none of the four. It is not
 * the same condition as "no cgroup was read at all", which the wire spells
 * `obs.cg === null` — two conditions a caller handles differently, so two
 * values (`corroboration` answers `not-comparable` for the first and
 * `unmeasured` for the second).
 *
 * A double fork makes a caller ANONYMOUS (`ppid 1`), never someone else. The
 * raw path travels beside this in `obs.cgraw` and is never dropped, so a fifth
 * shape this build cannot name is still recoverable from the record.
 */
export type ActorClass = 'agent' | 'pane' | 'supervisor' | 'login' | 'unknown';
const ACTOR_CLASS_MAP: Record<ActorClass, true> = {
  agent: true, pane: true, supervisor: true, login: true, unknown: true,
};
export const ACTOR_CLASSES: readonly ActorClass[] =
  Object.keys(ACTOR_CLASS_MAP) as ActorClass[];

export function isActorClass(v: unknown): v is ActorClass {
  return typeof v === 'string' && (ACTOR_CLASSES as readonly string[]).includes(v);
}

/**
 * What the CALLER said (D2, wire `dec.surface`, seam `decSurface`): ccd's own
 * closed set (`ccd:2407`) plus `'none'`, which is what the journal writes when
 * no `--surface` flag was passed at all.
 *
 * `StopSurface` IS UNCHANGED (spec §2) — no fifth surface word. `'none'` is a
 * journal-only member, and it is a MEASUREMENT of absence rather than a
 * default: `cmd_stop` defaults its own `surface` to `cli` (`ccd:11474`) and
 * `_ws_unsupervise` defaults its second parameter to `ccd` (`ccd:676-689`,
 * `${2-ccd}` and not `${2:-ccd}`), and NEITHER of those internal defaults may
 * reach this field. Journaling a default as a declaration would manufacture
 * corroboration out of silence, which is the one thing this family exists to
 * prevent.
 */
export type DecSurface = StopSurface | 'none';

/** Derived from `isStopSurface` (:1146) rather than restating its list — the
 *  list is module-private there precisely so there is one door. */
export function isDecSurface(v: unknown): v is DecSurface {
  return v === 'none' || isStopSurface(v);
}

/** What `corroboration()` can answer. Four words, because there are four
 *  conditions and a reader handles each differently: only `disagrees` raises
 *  `divergence.provenance-mismatch`. */
export type Corroboration = 'agrees' | 'disagrees' | 'not-comparable' | 'unmeasured';
const CORROBORATION_MAP: Record<Corroboration, true> = {
  agrees: true, disagrees: true, 'not-comparable': true, unmeasured: true,
};
export const CORROBORATIONS: readonly Corroboration[] =
  Object.keys(CORROBORATION_MAP) as Corroboration[];

export function isCorroboration(v: unknown): v is Corroboration {
  return typeof v === 'string' && (CORROBORATIONS as readonly string[]).includes(v);
}

/**
 * Which declared surfaces the observed host CORROBORATES. Total over
 * `ActorClass` so a sixth class is a TS2739 here rather than a silent
 * `undefined.includes`.
 *
 * `supervisor` and `unknown` map to the empty list, and the two empties are
 * not the same statement: `unknown` is unreachable (rung 3 of the ladder
 * catches it first, and the ladder's own test pins that), while `supervisor`
 * is genuinely reachable and genuinely disagrees with every declaration — the
 * supervisor passes no flags, so a declaration arriving from
 * `claude-session@<id>.service` is a fact worth showing an operator.
 */
const DEC_CORROBORATES: Record<ActorClass, readonly DecSurface[]> = {
  agent: ['pwa', 'agent'],   // PWA -> server -> agent -> ccd, and the agent itself
  pane: ['cli'],             // a session shelling ccd from its own Bash tool
  login: ['cli'],            // a human at an ssh shell
  supervisor: [],
  unknown: [],
};

/**
 * The ONE function permitted to relate the `obs` and `dec` families (D2).
 * PURE, and deliberately clock-free — inputs only, no `fs`, no timers — for
 * the reasons `sessionLifecycle` states at :1242.
 *
 * THE PARAMETER NAMES ARE THE SEAM SPELLING and are load-bearing: callers hand
 * it `obsClass` / `decSurface` (`ProvenancePair`), which are the same two
 * facts the wire spells `obs.cg` / `dec.surface`. Both arguments must be
 * NARROWED, never cast: `isActorClass` and `isDecSurface` are the only doors,
 * and a value that passes neither is not a disagreement — it is a value this
 * build cannot model, which a caller drops rather than reports.
 *
 * IT REPORTS, IT NEVER DECIDES. A `disagrees` raises
 * `divergence.provenance-mismatch` for a human to read; it refuses nothing and
 * picks no winner. ccd cannot authenticate a caller on a single-uid box and
 * this does not pretend to — "a disagreement is a fact the operator sees,
 * never a silently picked winner".
 *
 * The ladder's ORDER is the design. Each rung exists because collapsing it
 * into the table below would turn "we cannot compare these" into "you lied":
 *   1. no observation at all       -> unmeasured
 *   2. no declaration at all       -> unmeasured
 *   3. a word one side cannot name -> not-comparable
 *   4. `ccd` names a LAYER, not a host (ccd re-entering itself: `cmd_swap`'s
 *      `|| cmd_ensure "$id"` fallback at `ccd:11384`, `cmd_enable`'s
 *      `cmd_start "$@"` at `ccd:12978`), so it corroborates nothing about who
 *      was at the keyboard
 *                                  -> not-comparable
 *   5. the table                   -> agrees | disagrees
 */
export function corroboration(obsClass: ActorClass | null, decSurface: DecSurface): Corroboration {
  if (obsClass === null) return 'unmeasured';
  if (decSurface === 'none') return 'unmeasured';
  if (obsClass === 'unknown' || decSurface === 'unknown') return 'not-comparable';
  if (decSurface === 'ccd') return 'not-comparable';
  return DEC_CORROBORATES[obsClass].includes(decSurface) ? 'agrees' : 'disagrees';
}

/**
 * D2 — kernel-observed. Unforgeable by env: read from `/proc`, not from
 * argv or the environment. A double fork makes a caller ANONYMOUS
 * (`ppid 1`), never someone else.
 */
export interface LifecycleObs {
  /** The `0::` path, classified. `null` = no cgroup was read at all;
   *  `'unknown'` = it was read and matched none of the four shapes. The seam
   *  spelling of this same fact is `obsClass` — see `ActorClass`'s docstring. */
  readonly cg: ActorClass | null;
  /** The `0::` path VERBATIM, and it is never dropped even when `cg` names it.
   *  A fifth cgroup shape a later build learns to classify is re-projectable
   *  from this without touching the fleet box — which is what makes the mirror
   *  a re-measurement rather than an authority (D8). */
  readonly cgraw: string | null;
  readonly pid: number | null;
  /** From `/proc/<pid>/status`'s `PPid:` line, NEVER `stat` field 4 — `comm`
   *  can contain spaces, so field-4 parsing is wrong for any process whose
   *  name has one. */
  readonly ppid: number | null;
  /** The tmux `session_name` owning an ancestor pid, from
   *  `tmux list-panes -a -F '#{session_name} #{pane_pid}'` intersected with
   *  the ppid ancestry. `null` when no pane owns this process. */
  readonly pane: string | null;
  /** ccd's own word for HOW the `pane` answer was reached, so a null `pane` is
   *  not overloaded across "no ancestor is a pane", "tmux did not answer" and
   *  "the caller double-forked itself anonymous". DISPLAY-ONLY — nothing
   *  parses it back, exactly as `Divergence.detail` (:1128). */
  readonly paneWhy: string | null;
  /** `[[ -t 0 ]]` — a human was at a terminal. */
  readonly tty: boolean | null;
  /** `$SSH_CONNECTION` verbatim, or null. Environment, so self-asserted in
   *  principle; kept in `obs` because it is read the same way and at the same
   *  moment as the rest, and `corroboration()` does not consult it. */
  readonly ssh: string | null;
}

/**
 * D2 — declared. SELF-ASSERTED, and the wire says so by keeping it in its own
 * object: `--surface pwa` means only that the caller said so
 * (`ccd:684-687`'s own words about the same field).
 */
export interface LifecycleDec {
  /** `'none'` when NO flag was passed. ccd's internal defaults — `cmd_stop`'s
   *  `cli` (`ccd:11474`), `_ws_unsupervise`'s `ccd` (`ccd:689`) — must never
   *  reach this field. Seam spelling: `decSurface`. */
  readonly surface: DecSurface;
  /** `--actor`, free text, or null. Attribution, not authentication. */
  readonly actor: string | null;
  /** `--reason`, <= `LC_REASON_MAX_BYTES` BYTES, or null — on every FLAG-
   *  CARRIED `--reason` (ws-rm/forget's own `--reason`; wave 5's on
   *  rename/release/archive/restore) ccd REFUSES a longer one rather than
   *  truncating it, because a 900-byte
   *  reason recorded as 512 reads as the operator's own words. Written
   *  verbatim, PARSED NOWHERE — `cmd_ws_hold`'s standing rule for the same
   *  kind of value (`ccd:3757`). It is free text off the wire, so it must
   *  never reach an arithmetic context, an array subscript, an `eval` or an
   *  unquoted expansion: `ccd:11633-11637` is the paid lesson.
   *
   *  THE CAP IS NOT UNIFORM ACROSS EVERY WRITER OF THIS FIELD (final review,
   *  F3, disclosed rather than fixed here): `cmd_ws_hold` journals its own
   *  mandatory hold reason into this SAME field UNCAPPED — bound at
   *  `ccd:4737`, blank-checked at `ccd:4759`, but never passed through
   *  `_lc_dec_ok` before it lands at `ccd:4798`. A hold therefore accepts and
   *  records a reason that `ws-release` would refuse verbatim as `--reason`.
   *  Unifying the two (capping the hold reason, or truncating instead of
   *  refusing) is a verb-contract change on a LIVE verb and is explicitly
   *  OUT of this fix's scope — this docstring now states what is true of
   *  every writer rather than what only the flag-carried ones guarantee. */
  readonly reason: string | null;
  /** `'1'` when a `swap`/`rehome` act was a DELIBERATE `--cross-pool`
   *  crossing the operator asked for, `null` otherwise — never absent, and
   *  never a boolean: ccd's encoder stores every `dec.`/`meas.` value as the
   *  string it was passed, with no numeric coercion (`meas.attic`/`meas.rc`
   *  are the standing precedent for what `n()` on a ccd-encoded string
   *  yields — a permanent null — which is why this is read with `s()`, not
   *  `n()`). Account pools §5.7.2/§14 O6: the field this project's plan
   *  chose `dec.`, not `meas.`, for, because it is a DECLARED operator
   *  choice rather than something the machinery measured about the subject
   *  — the same distinction `surface`/`actor`/`reason` already draw for
   *  every other declared flag. TWO EMITTERS (grep `ccd/ccd` for
   *  `dec.crosspool`, measured — not three): `cmd_swap --cross-pool`'s
   *  success tail and `cmd_prefer --cross-pool`'s marker, journaling a
   *  `swap` row and a `rehome` row respectively — never a `start` one.
   *  `_crosspool_mark`, the on-disk `.crosspool` REGISTRY marker's one
   *  setter, does have a third call site, in `cmd_start --cross-pool`'s
   *  creation path (grep `ccd/ccd` for `_crosspool_mark`) — but that call
   *  writes only the registry marker, never this journal key, so no
   *  `start` row ever carries `dec.crosspool` (D-1895: an earlier revision
   *  of this docstring enumerated the registry writer's three call sites as
   *  this journal key's emitters and named `cmd_start` as a third; it never
   *  emitted one). */
  readonly crosspool: string | null;
}

/** Derived from the interface, never restated beside it — `LIFECYCLE_MEAS_
 *  KEY_MAP`'s exact idiom below, applied to `dec` for the first time. Before
 *  this, `dec.crosspool` shipped (account pools wave 2b, Tasks 5-6) with NO
 *  scan able to see it: `ccd-lifecycle-contain.test.ts` had a meas-key scan
 *  but no dec-key equivalent, so a `dec.` word with no interface member —
 *  the exact shape `crosspool` itself briefly was — was invisible to every
 *  suite in this project's seven-suite blast radius. `Record<keyof
 *  LifecycleDec, true>` makes a member added to the interface without a map
 *  entry a TS2741/TS2739, and a stray map entry with no member a TS2353 —
 *  the same two-sided compile-time guarantee acts and meas keys already
 *  have. Module-private: only the derived array is exported. */
const LIFECYCLE_DEC_KEY_MAP: Record<keyof LifecycleDec, true> = {
  surface: true, actor: true, reason: true, crosspool: true,
};
/** The one list `server/test/ccd-lifecycle-contain.test.ts`'s dec-key scan
 *  checks ccd's emitted `dec.<key>` names against — imported, not re-typed,
 *  mirroring `LIFECYCLE_MEAS_KEYS` immediately below. */
export const LIFECYCLE_DEC_KEYS: readonly (keyof LifecycleDec)[] =
  Object.keys(LIFECYCLE_DEC_KEY_MAP) as (keyof LifecycleDec)[];

/**
 * D2 — measured about the SUBJECT, read BEFORE any destruction. Every field is
 * nullable and `null` MEANS NOT MEASURED — never zero, never empty string.
 * `attic: 0` is a pin that ran and created no refs; `attic: null` is a pin
 * that was never taken. `archivedReason: ''` is a blank reason;
 * `archivedReason: null` is a row that was never archived.
 *
 * THIS TWENTY-EIGHT IS CLOSED, AND THAT IS A RULING, NOT AN OVERSIGHT —
 * widened from the original ten in wave 2 (Task 21) because "closed ten, the
 * rest lives on in `raw`" turned out to be the wrong shape for THIS field
 * specifically: `LifecycleEvent.raw` is a per-event escape hatch, but wave
 * 4's `reviveMeas` reads `meas.*` through this interface's OWN key list, and a
 * key not on that list is not merely deferred to `raw` — it is silently
 * DROPPED from the mirror's typed shape, with nothing anywhere reporting the
 * loss. Measured at wave 2 HEAD (`awk '/export interface LifecycleMeas/,/^}/'
 * shared/api.ts` against `grep -oE "meas\.[a-zA-Z]+" ccd/ccd | sort -u`): ccd
 * emitted 22 distinct `meas.<key>` names; 13 of them — `base`, `bytes`,
 * `dropped`, `from`, `inUnit`, `mode`, `old`, `rc`, `registered`, `resumed`,
 * `state`, `tombstone`, `workdir` — were emitted but undeclared, i.e. silently
 * lost at ingest. Those 13 were named then; the union with the original ten
 * was 23. `tip` stays even though nothing currently emits it — a reader
 * tolerating a key the writer does not yet produce is fine, the reverse is
 * the defect this widening fixes.
 *
 * NAMED MEMBERS, NOT AN INDEX SIGNATURE — deliberately, and that is the other
 * half of the ruling. An index signature would let any key through and
 * destroy the closed vocabulary; this project's doctrine runs the other way
 * (`_LC_ACTS` pinned set-equal to `LIFECYCLE_ACTS`, `single-definition.test.ts`
 * failing the build on a second copy of an enumerated value). A 29th key
 * ccd starts emitting is a compile error here AND a red
 * `server/test/ccd-lifecycle-contain.test.ts`, which derives ccd's side by
 * scanning `ccd/ccd` rather than hand-maintaining a second list — that is
 * the point, not an inconvenience.
 *
 * `manifestBytes` and `atticsrc` — RESTORED, wave 3 (Task 24 fix round 1).
 * Wave 2 (Task 21) speculated on both, found neither emitted anywhere in the
 * shipped `ccd/ccd` at that HEAD, and removed them as dead members — a guard
 * (`ccd-lifecycle-contain.test.ts`'s "never invents an emit" case, now
 * inverted, see there) was pinned specifically to stop either being re-added
 * "on the brief's say-so" without the wire evidence to back it. Wave 3
 * supplied that evidence: `cmd_ws_rm`'s attic pin now emits `meas.atticsrc`
 * (`ccd:3887`) and `cmd_ws_restore`'s supersede now emits
 * `meas.manifestBytes` (`ccd:5699`), so the union returns to the plan's
 * original 25.
 *
 * `home`, `pool`, `reason` — ADDED, account pools wave 2b (Task 6 fix round
 * 1). Two `rehome` emitters (grep `ccd/ccd` for `_lc_done rehome`) shipped
 * ahead of this interface: the tick's own re-seed (`_auto_swap_check`, a
 * retag-driven move) and `cmd_prefer` (an operator's own `.home` write) both
 * write `meas.from` (already declared), `meas.home` and `meas.reason`; the
 * tick's re-seed additionally writes `meas.pool`, the project's pool name,
 * which `cmd_prefer` never sets (its own crossing intent is `dec.crosspool`
 * instead — a DECLARED choice, not a measured cause). Nobody ran
 * `ccd-lifecycle-contain.test.ts`'s meas-key scan between either emit
 * landing and the coordinator's review that found the gap — it is not in
 * the seven-suite blast radius a pool/swap change runs, so it never got the
 * chance to catch this (it reds on it immediately when run: confirmed with
 * the interface fix reverted). Any change to what `ccd` EMITS must also run
 * that suite, and — since fix round 1 — its dec twin. The union returns to
 * 28.
 */
export interface LifecycleMeas {
  readonly project: string | null;
  readonly workspace: string | null;
  readonly branch: string | null;
  readonly uuid: string | null;
  readonly wrapper: string | null;
  /** The tip commit as resolved before the act. */
  readonly tip: string | null;
  /** How many `refs/ccrc/attic/<id>/` refs `_ws_attic_pin` created. */
  readonly attic: number | null;
  /** Where the attic pin's tip came from — `worktree` (read live off
   *  `$workdir`'s HEAD), `registry` (the worktree was already gone; read off
   *  the registry's own `branch` field instead), or `none` (neither had one
   *  to pin). `cmd_ws_rm`'s attic pin (`ccd:3887`); the local starts `none`
   *  and only ever moves to `worktree` or `registry` (`ccd:3856,2954,2965`). */
  readonly atticsrc: 'worktree' | 'registry' | 'none' | null;
  /** Epoch SECONDS as `_reg_set "$id" archived "$(date +%s)"` wrote it
   *  (`ccd:5206`) — the registry's own unit, carried unconverted so the record
   *  is what the file said. */
  readonly archivedAt: number | null;
  /** `merged:#N | empty | manual` as `ccd:4967` wrote it, or null when the row
   *  carries no reason. Not proven present by any guard — absent is a
   *  legitimate state. */
  readonly archivedReason: string | null;
  /** The byte total of the `.archivemanifest` file `ws-restore` is about to
   *  remove, read fresh with `stat` right before the removal (`cmd_ws_restore`
   *  R4-2 supersede, `ccd:5699`) — null when `stat` could not measure it
   *  (missing or unreadable), never a fabricated 0. Nothing in ccd reads the
   *  manifest back; this byte count is the one thing preserved of it. */
  readonly manifestBytes: number | null;
  /** The `.hold` text, verbatim, or null. */
  readonly held: string | null;
  /** The worktree path, as `_reg_get "$id" workdir` or the just-created path
   *  read it back (`cmd_ws_create`, `cmd_ws_rename`, `ws-gc`, `ws-reap`). */
  readonly workdir: string | null;
  /** The base branch a new workspace was created from (`cmd_ws_create`). */
  readonly base: string | null;
  /** The name a rename REPLACED — `branch` carries what it became
   *  (`cmd_ws_rename`, `ccd:4195`). */
  readonly old: string | null;
  /** The prompt's exit status on a re-spawn (`cmd_ensure`, `ccd:11240`).
   *  Carried unconverted, like `archivedAt`. */
  readonly rc: number | null;
  /** The start mode `cmd_start` resolved; `ws-orphan` reuses it for its orphan class. */
  readonly mode: string | null;
  /** `${CCD_IN_UNIT:-0}` — whether `cmd_ensure` ran inside the supervising
   *  unit or as an outside request for one (`ccd:12035`). */
  readonly inUnit: number | null;
  /** The account a `swap` OR a `rehome` moved AWAY from — two acts share this
   *  field, and their destinations ride different keys. A `swap`'s
   *  destination is `wrapper` above (grep `ccd/ccd` for `_lc_done swap`). A
   *  `rehome`'s destination is `home` below and it emits no `meas.wrapper`
   *  at all (grep `ccd/ccd` for `_lc_done rehome`: both `rehome` emitters —
   *  `_auto_swap_check`'s own re-seed and `cmd_prefer` — set this and
   *  `home`, never `wrapper`). */
  readonly from: string | null;
  /** How many `refs/ccrc/attic/<id>/` refs `--drop` destroyed this call —
   *  `attic` is the pin count, this is the drop count. */
  readonly dropped: number | null;
  /** `_ws_wt_branch`'s exit status for the worktree being removed — decides
   *  whether there is a git-side record to clean up (`cmd_ws_rm`'s intent). */
  readonly registered: number | null;
  /** A `ws-gc` sweep's classification of the row it will reclaim — `dead-reg` or
   *  `orphan`; `ws-orphan` reuses the key for `rescue` or `plain`. */
  readonly state: string | null;
  /** How many bytes `ws-reap` measured before destroying the worktree, or
   *  `null` when `_ws_gc_bytes` did not return a plain integer. */
  readonly bytes: number | null;
  /** The PHASE a resumed act was interrupted at, read back from the registry's
   *  own `.reaping` marker — not a boolean, and ONE meaning for both verbs:
   *  ws-reap's `children|worktree|branch|clips`, or ws-reclaim's
   *  `children|worktree|branch|artifacts` (its `reclaim:` prefix stripped). */
  readonly resumed: string | null;
  /** The tombstone record's own path, as `_ws_tombstone` returned it. */
  readonly tombstone: string | null;
  /** The wrapper a `rehome` set `.home` TO — both `rehome` emitters carry
   *  this (grep `ccd/ccd` for `_lc_done rehome`: `_auto_swap_check`'s own
   *  re-seed and `cmd_prefer`). `wrapper` above is a `swap`'s target account;
   *  this is `rehome`'s. */
  readonly home: string | null;
  /** The project's pool name when a `rehome` was the tick's own re-seed
   *  reacting to a retag — `_auto_swap_check`'s emit only. `cmd_prefer`'s own
   *  `rehome` never sets this: its crossing intent is `dec.crosspool`
   *  instead, a DECLARED choice rather than something measured about why the
   *  move happened. */
  readonly pool: string | null;
  /** Which of the two `rehome` emitters fired — `'pool'` (the tick's own
   *  re-seed) or `'prefer'` (an operator's `ccd prefer`) — a closed
   *  classification, never free text (see `LifecycleDec.reason` for that).
   *  Both `rehome` writers set this. */
  readonly reason: string | null;
  /** The registry entries a purge could NOT unlink, on a `_lc_fail` carrying
   *  `purge-incomplete` (D-2782). Present ONLY on that condition: the purge
   *  ran, the row is destroyed, the `purge` done-fact is already journaled,
   *  and this names what is still on disk for a human to remove. `null` on
   *  every other act, including the `purge-refused` refusal, where nothing was
   *  removed and there is nothing to name — the two must not be told apart by
   *  reading a sentence. It is prose for a person and never a parsed list. */
  readonly unremoved: string | null;
  /** The run a `reclaim` act's CHILD was minted for — `ws-reclaim --child-of`,
   *  equal to the box's `.child` marker or the act never started (child
   *  reclamation, spec 2026-09-22 §5.5). The decimal string ccd wrote: every
   *  `meas.` value crosses the encoder as a string, so a reader parses it
   *  rather than trusting a `number` this seam never carried. */
  readonly childOf: string | null;
  /** The WIP commit a `reclaim` made of the child's uncommitted work, or null
   *  when the tree was clean and no commit was made (ccd passes an empty value,
   *  which the encoder omits). */
  readonly wip: string | null;
  /** The bytes `ws-reclaim`'s residue probe measured OUTSIDE the child's temp
   *  root and left in place — the decimal string ccd wrote, or the literal
   *  string `null` when the probe could not measure it (`ws-reap`'s
   *  `meas.bytes` precedent) — never a fabricated 0. A `null` VALUE here means
   *  the key was absent: an act that is not a reclaim. */
  readonly residueBytes: string | null;
  /** The per-session temp root (`$HOME/.cc-tmp/<id>`) a `reclaim` or `expire` tail did not
   *  prove gone (child reclamation wave 6, spec §5.6): `in-use` (a process of this uid still used
   *  it after the tail's bounded wait), `unmeasured` (whether one did could not be measured, or a
   *  removal failed part-way or was undone: kept means NOT PROVEN GONE, not untouched) or `refused`
   *  (the helper refused it). The act COMPLETED, so this rides the `done` row and a purge failure's;
   *  `detail` says why. Null: it went, or another act. */
  readonly tmpRootKept: string | null;
  /** The same for the session's clips directory (`$HOME/.cc-clips/<id>`):
   *  `refused` or `unmeasured` only — nothing waits on a clips directory's users. */
  readonly clipsKept: string | null;
  /** A `collect` `done`'s leaf (path-identity spec §3.4): see `COLLECT_LEAF_END_WORDS`, at the foot. */ readonly leaf: string | null;
  /** The `--child` run marker a `ws-shed-deps` line was judged against (D-7278), beside its class in `mode`: the
   *  decimal run id as ccd wrote it. Null: the session carries no marker (a coordinator, or a row with none), or another act. */
  readonly childRun: string | null;
  /** A child `create` row's start point, its `--base` (D-7827): the full commit id the worktree was checked out at, of the
   *  repository's own object format (D-7982); `base` stays the origin ref. Null: no `--base`, an older ccd, or another act. */
  readonly startpoint: string | null;
  /** A `collect` row's witness word (cleanup un-wedge, Task R4): `moved-host` when the leaf was collected by path after a
   *  box move, its witness naming a device this host does not have (`_ws_collect_moved_host`). Null: an ordinary
   *  collection, an older ccd, or another act. */
  readonly witness: string | null;
  /** A `reclaim` row's holding rows (cleanup un-wedge R2): on `ws-audit --reclaim`'s `probe-unmeasured` line, the ids of
   *  the registry rows that hold the child, comma-joined (`?` for one whose id ccd does not print). Null: no row held it,
   *  an older ccd, or another act. */
  readonly heldBy: string | null;
  /** A `reclaim` or `expire` intent's stale index locks (D-5945): the `index.lock` paths rung 6 passed as stale (a
   *  regular, empty file older than ccd's bound that no process holds), comma-joined; the tail removes them with the
   *  tree. Null: no stale lock passed, an older ccd, or another act. */
  readonly staleLock: string | null;
  /** A `swap` row's landing relation to the account it left (account organization PR C, #2909): `_org_rel`'s word,
   *  `same`, `other` or `unknown`. Null: an older ccd, or another act. */
  readonly org: string | null;
  /** A rescue's organization near miss (#2909): the lowest score of a `same` candidate that lost to a lower-scored
   *  `other` landing, as digits. Null: none, a move that was not a rescue, an older ccd, or another act. */
  readonly orgnear: string | null;
  /** A `reclaim` or `expire` row's temp root (temp-root cleanup spec 2026-12-02 §5.1): the `<inc>` of the root
   *  `~/.cc-tmp/<id>+<inc>` the tail acted on, as `$REG/<id>.tmpinc` named it; `-` when the field named no root. Null: the
   *  flat `~/.cc-tmp/<id>` of a row made before incarnations, an older ccd, or another act. `childTmpRootName` reads it. */
  readonly tmpInc: string | null;
}

/** Derived from the interface, never restated beside it — `LIFECYCLE_ACT_MAP`'s
 *  exact idiom (:3418), and the fix for the same defect it already prevents
 *  for acts: a hand-written `readonly string[]` of key names drifts silently
 *  from the interface it claims to describe (measured — FIX ROUND 1, task 21
 *  review: `ccd-lifecycle-contain.test.ts` shipped with a hand-listed
 *  `DECLARED` array that happened to agree with this interface today but
 *  nothing enforced that forward). `Record<keyof LifecycleMeas, true>` makes
 *  a member added to the interface without a map entry a TS2741/TS2739, and
 *  an extra map key with no interface member a TS2353 — the same two-sided
 *  compile-time guarantee `LIFECYCLE_ACT_MAP` gives acts. Module-private:
 *  only the derived array is exported, so a consumer reads the list, never
 *  the map. */
const LIFECYCLE_MEAS_KEY_MAP: Record<keyof LifecycleMeas, true> = {
  project: true, workspace: true, branch: true, uuid: true, wrapper: true,
  tip: true, attic: true, atticsrc: true, archivedAt: true,
  archivedReason: true, manifestBytes: true, held: true,
  workdir: true, base: true, old: true, rc: true, mode: true, inUnit: true,
  from: true, dropped: true, registered: true, state: true, bytes: true,
  resumed: true, tombstone: true, home: true, pool: true, reason: true,
  unremoved: true, childOf: true, wip: true, residueBytes: true, tmpRootKept: true, clipsKept: true, leaf: true,
  childRun: true, startpoint: true, witness: true, heldBy: true, staleLock: true, org: true, orgnear: true, tmpInc: true,
};
/** The one list `server/test/ccd-lifecycle-contain.test.ts` checks ccd's
 *  emitted keys against — imported, not re-typed, so the two sides cannot
 *  independently drift the way a second hand-written copy would let them. */
export const LIFECYCLE_MEAS_KEYS: readonly (keyof LifecycleMeas)[] =
  Object.keys(LIFECYCLE_MEAS_KEY_MAP) as (keyof LifecycleMeas)[];

/**
 * One journal line. NDJSON, UTF-8, LF-terminated, <= `LC_LINE_MAX` bytes, one
 * `printf '%s\n' "$line" >> "$f"` per event — an `O_APPEND` write to a regular
 * file on Linux is serialised under the inode lock, so concurrent writers
 * cannot interleave. The precedent is measured, not assumed: `$REG/swap.log`,
 * 13 concurrent write sites over 49 days, zero corruption.
 *
 * THE THREE IDENTITY FAMILIES ARE THREE FIELDS AND THEY NEVER MERGE (operator
 * ruling R3). There is no `who`. `corroboration(obs.cg, dec.surface)` is the
 * only sanctioned relation between two of them, and it reports rather than
 * resolves.
 *
 * THIS IS THE LINE, NOT THE ROW. `gen` and `ingestedAt` are the MIRROR's own
 * facts and live on `MirroredLifecycleEvent` below; no ccd emit carries
 * either. Two wire fields ccd writes are deliberately NOT modelled here and
 * are read by `parseJournalLine` without being carried: `v` (the envelope's
 * version — the wire is additive-only, so a version is not a fact about the
 * act) and `atNs` (the same clock read `uid`'s prefix already holds). Both
 * survive in `raw`.
 *
 * There is no `reviveLifecycleEvent` here on purpose: parsing a line is
 * `parseJournalLine` in `server/src/coord/journalparse.ts`, which D8 requires
 * to be PURE and TOTAL (no clock, no lookup, no registry, no other row) —
 * that is what makes `lifecycle_events` a re-measurement rather than an
 * authority, and what makes replay from offset 0 idempotent.
 */
export interface LifecycleEvent {
  /** `<epochNs>.<BASHPID>.<seq>` — INTRINSIC, not positional (D6). `UNIQUE`
   *  in the mirror, inserted `OR IGNORE`, so re-reading a generation from
   *  offset 0 is always no-op-or-catch-up and a truncation is recoverable
   *  rather than fatal.
   *
   *  NULL WHEN THE LINE CARRIED NONE, and that is not a widening for
   *  convenience: an unparseable line is INSERTED rather than dropped (a byte
   *  we saw and could not model is a different fact from a byte that was never
   *  there), and such a row has no uid to carry. `lifecycle_raw_uid` dedupes
   *  it on its bytes within its generation instead. */
  readonly uid: string | null;
  /** Epoch MILLISECONDS, ccd's clock. Derived from the SAME clock read as
   *  `uid`'s nanosecond prefix, so the two can never disagree about one event.
   *  Never the server's clock: `MirroredLifecycleEvent.ingestedAt` is a
   *  separate, explicitly server-owned value and is never read as an event
   *  time. NULL = the line carried no readable `at`; NEVER 0, which is a date
   *  and not an absence. */
  readonly at: number | null;
  readonly act: LifecycleAct;
  /** The act token ccd wrote when this build cannot name it; null whenever
   *  `act` is not `LC_ACT_UNKNOWN`. The two are never both set. */
  readonly badact: string | null;
  readonly outcome: LifecycleOutcome;
  /** `badact`'s twin on the outcome side; null whenever `outcome` is not
   *  `LC_OUTCOME_UNKNOWN`. Both halves of the vocabulary degrade the same way
   *  and keep the token, so neither sends a reader to `raw` for it. */
  readonly badoutcome: string | null;
  /** The SUBJECT session id, or null for an act about no single row. Spelled
   *  `id` here and on every seam; the mirror's COLUMN is `sessionId`, which is
   *  the one sanctioned rename and is `JournalRow`'s business, not this
   *  type's. */
  readonly id: string | null;
  /** Pairs an `intent` with its outcome (D4). Null for a single-shot act. An
   *  intent with no sibling at all is a process that died mid-destroy —
   *  DERIVED BY THE READER over the pair, never stored as an outcome. */
  readonly tx: string | null;
  /** The ccd verb that ran (`ws-rm`, `ws-gc`, `forget`, ...). */
  readonly verb: string | null;
  /** The refusal token when `outcome === 'refused'`.
   *
   *  SPELLED `refusal`, NEVER `refused`, AND THAT IS LOAD-BEARING (D15).
   *  `server/test/wsaudit.test.ts:57` greps ccd's raw text — comments included
   *  — with /"refused":"([a-zA-Z0-9-]+)"/ and holds the result set-equal in
   *  both directions to `wsaudit.ts`'s SENTENCES. An emitter whose format
   *  string spelled `"refused":"%s"` would inject tokens into that scan and
   *  red it; that suite must stay green WITH NO EDIT, which is itself an
   *  assertion of this program. Journal-only tokens get their word from
   *  `LC_REFUSAL_WORD` below instead. */
  readonly refusal: string | null;
  /** One line for a person. DISPLAY-ONLY — nothing parses it back. */
  readonly detail: string | null;
  /** The emitter hit `LC_LINE_MAX` and dropped fields to fit — `dec.reason`,
   *  then `obs.cgraw`, then `meas`, in that order; then it cut `detail` to its
   *  longest first part that fits, closed by ` [N bytes cut]` (N the UTF-8
   *  bytes cut); and only a line still over the cap is
   *  the joinable minimum, with no detail. FALSE when the wire says
   *  nothing, because absence-permits.
   *
   *  MODELLED RATHER THAN INFERRED, and that is the point: without it a
   *  `meas: null` from truncation and a `meas: null` from "nothing was
   *  measured" would be one value for two conditions a reader handles
   *  differently. `refusal` and `detail` are never in the drop set — a refusal
   *  whose token was dropped would be an untyped refusal. */
  readonly truncated: boolean;
  readonly obs: LifecycleObs | null;
  readonly dec: LifecycleDec | null;
  readonly meas: LifecycleMeas | null;
  /** The line VERBATIM, on EVERY path — parsed, degraded and unparseable
   *  alike. A byte we saw and could not model is a different fact from a byte
   *  that was never there; keeping all of them is what makes wave 4's replay
   *  drill byte EQUALITY rather than resemblance, and what lets an unmodelled
   *  `meas.*` key or a future wire field be re-projected without touching the
   *  fleet box. */
  readonly raw: string;
}

/**
 * A journal line AS THE MIRROR HOLDS IT.
 *
 * `gen` (which generation FILE it was read from) and `ingestedAt` (the
 * SERVER's clock, at insert) are facts about the READING, not about the act —
 * no ccd emit carries either, and neither may travel as though it did. They
 * live here so `LifecycleEvent` stays exactly what a line says, and so the
 * replay drill can exclude `ingestedAt` by name and still compare everything
 * else byte for byte.
 *
 * One-way: every `MirroredLifecycleEvent` IS a `LifecycleEvent`; the reverse
 * is a TS2739, which is the compile error that stops a reader inventing a
 * generation for a line that came off the wire.
 */
export interface MirroredLifecycleEvent extends LifecycleEvent {
  /** The generation's epoch-nanosecond digits — `parseLifecycleGeneration`'s
   *  answer for the file this line was read from. */
  readonly gen: string;
  /** Epoch milliseconds, the SERVER's clock, at insert. Never an event time. */
  readonly ingestedAt: number;
}

/**
 * Refusal tokens that live ONLY in the journal — the ones `_lc_refuse` /
 * `_lc_fail` write and no `"refused":"…"` JSON on ccd's stdout ever carries.
 *
 * DELIBERATELY DISJOINT FROM `wsaudit.ts`'s SENTENCES, and the disjointness is
 * a red suite (`server/test/lifecycle-refusal-word.test.ts`). D15's ruling:
 * `wsaudit.test.ts` holds SENTENCES set-equal IN BOTH DIRECTIONS to the tokens
 * its four regexes grep out of ccd's source, and a `_lc_refuse` call changes
 * no stdout and no exit contract — so it contributes no token to that scan. An
 * entry there for a journal-only token would red the stale-copy direction, and
 * the only fixes would be deleting copy or weakening an approved mechanism
 * (`ccd:3025-3032` records that argument being had once already).
 * `wsaudit.test.ts` must stay green WITH NO EDIT; that is itself an assertion
 * of this program. The shared rungs — `held`, `dirty-tree`, `no-such-session`,
 * `foreign-worktree`, `tree-unreadable`, `nested-checkouts-present`,
 * `in-progress` and the rest of the 54 — keep their single home over there.
 *
 * THE CONTRACT THE LIFECYCLE JOURNAL HONOURS, AND WHAT ENFORCES IT: every token
 * handed to `_lc_refuse` / `_lc_fail` is a member of this union OR already a
 * SENTENCES key. The cross-language scan over `ccd/ccd` asserts that every
 * literal token in its three journal-refusal argument positions is known and
 * that every member of this journal-only union appears in one of those literal
 * positions, with a coverage floor; `wsaudit.test.ts` separately holds the
 * SENTENCES vocabulary set-equal to its stdout producers. A new union member may
 * not precede its literal `ccd` emission in the tested tree, and adding one is a
 * coordinated edit to that emission, this union, `LC_REFUSAL_WORD`, and the
 * exhaustive test inventory. `Record<LcRefusalToken, string>` makes forgetting
 * its word a TS2739.
 */
export type LcRefusalToken =
  | 'scratch-unwritable'       // ws-rm could not make the scratch file it reads $workdir with
  | 'tip-unreadable'           // ws-rm could not resolve a tip while the worktree is STILL THERE
  | 'bad-session-id'           // ws-restore / forget: the id is not a shape ccrc mints
  | 'flock-unavailable'        // no util-linux flock — a destructive verb refuses to run unserialised
  | 'lock-unopenable'          // the reap lock could not be opened
  | 'is-a-workspace'           // forget, aimed at a workspace: use the audited path
  | 'session-live'             // forget, on a running session
  | 'session-verdict-unknown' | 'hibernated'  // tmux did not answer: fail-shut, nothing removed; `hibernated` (D-5242): forget on a sleeping row, wake or stop it first
  | 'roll-fresh-unproven'     // hibernate --roll --fresh (overlord W1a, review 1904 F1): the wake answered 0, but no spawn of the new uuid left its receipt (a concurrent wake, a lost create or an account move came first) — journaled `failed`; the old uuid is back, exit 7
  | 'workspace-unreadable'     // forget (D-8140): the row's workspace field could not be read, so whether it is a workspace is unproven; nothing removed
  | 'spawn-failed'             // _lc_fail: the undo landed, the session did not come back
  | 'purge-refused'            // D-2605: the row's compaction mutex was unavailable, so the registry row stands // @anchor purge-refusal-union
  | 'purge-incomplete'         // D-2605: the purge RAN — the row is gone, the fact is journaled — and something beside it would not unlink
  | 'purge-mechanism-absent'  // D-2605 r3: the box cannot take the lock AT ALL (flock/mktemp/link off PATH) while a generation is live
  | 'pin-failed'              // ws-reclaim (spec 2026-09-22 §5.5): ccrc could not keep the child's work — the pin phase, or one of the tail's per-deletion keeps — so the verb stopped before deleting anything further
  | 'unit-still-active'       // ws-reclaim (spec 2026-09-22 §5.6): the child's unit or its tmux pane could not be proven stopped after unsupervise and the kill, so the tail stopped before deleting anything further
  | 'branch-unmeasured'       // ws-reclaim or ws-expire (spec §5.5, §5.6): the tail's step 5 could not read whether the child's branch still exists, or a recorded tip (step 5) or a nested checkout's recorded head (step 3, phase `children`, where the child's tree may still stand) is the all-zero id (git reads that as an unconditional delete), so it stopped before the branch's compare-and-swap and removed nothing further — journaled `failed`, never `refused`
  | 'probe-unmeasured'        // ws-reclaim and `ws-audit --reclaim` (spec §5.9): a probe the ladder needs could not run or be read, before any act — journaled `failed`, its `verb` telling the two arms apart
  | 'token-malformed'         // ws-reclaim (spec §5.9): `--expect` is not 64 lowercase hex — journaled `refused` before the lock, once the session id is valid
  | 'run-id-malformed'        // ws-reclaim (spec §5.9): `--child-of` fails ccd's run-id grammar — journaled `refused` before the lock, once the session id is valid
  | 'containment-refuted'     // ws-reclaim or ws-expire (spec §5.6): the tail's removal-time re-ask PROVED the tree at the workdir is not only the child's own, so it stopped before deleting anything further — journaled `failed`, never `refused`
  | 'witness-mismatch'        // ws-audit --collect and ws-collect (spec §5.10): the temp root at the id is not the real directory its witness names by dev, ino and birth time, or the witness cannot be read or has no birth time — TERMINAL, journaled `refused`: offered to the operator, never taken
  | 'quarantine-kept'         // ws-audit --collect and ws-collect (spec §5.10): a quarantine record, its slot or its slot's leaf the collector cannot read, prove or clear, or the directory's original path taken again — TERMINAL, journaled `refused`, kept as it stands for the operator; or ws-collect kept a record a later pass can finish from — journaled `failed`
  | 'not-witnessed'           // ws-audit --collect and ws-collect (spec §5.2): no witness and no quarantine record names the id — RETRYABLE: there is nothing to collect
  | 'registered'              // ws-audit --collect and ws-collect (spec §5.10): a registry row of the id, or what one left behind, still stands (`.child`, `.uuid`, or what the slug still holds) — RETRYABLE: the temp root is treated as that workspace's
  | 'changed-recently';       // ws-audit --collect and ws-collect (spec §5.10): the newest change under the temp root is younger than the idle floor — RETRYABLE

/**
 * The word for each. DECLARED ONCE AND EXPORTED — there is no module-private
 * `…_MAP` twin, on purpose. The "total maps stay module-private" rule exists
 * for NARROWING maps, where an exported map gives a second route past the
 * guard (`LIFECYCLE_ACT_MAP[raw]`); this is a RENDERING map, the PWA types its
 * own `Record<LcRefusalToken, …>` renderer against it, and `isLcRefusalToken`
 * is still the only narrowing door. `SENTENCES` (`wsaudit.ts:17`) is the
 * precedent and is exported directly for exactly this reason. An alias
 * declared only to satisfy a guard written for the other case would be a
 * second name for one value.
 */
export const LC_REFUSAL_WORD: Record<LcRefusalToken, string> = {
  'scratch-unwritable':
    'ccrc could not make a scratch file to read this worktree, so it proved nothing about what removing it would delete. Nothing was touched.',
  'tip-unreadable':
    'ccrc could not resolve this workspace’s tip commit while its worktree is still here, so it could not pin the commits before deleting them. Nothing was touched.',
  'bad-session-id':
    'That is not a shape a ccrc session id can have, so nothing was looked up and nothing was touched.',
  'flock-unavailable':
    'This box has no flock, so ccrc refused to run a destructive verb without serialising it against a concurrent cleanup.',
  'lock-unopenable':
    'ccrc could not open the cleanup lock for this session, so it refused to act unserialised.',
  'is-a-workspace':
    'This is a workspace, and removing one is audited and confirmed. Use the workspace sheet, or ccd ws-rm.',
  'session-live':
    'This session is still running. Stop it first, then try again.',
  'session-verdict-unknown':
    'tmux did not answer, so ccrc cannot tell whether this session is still running. Nothing was removed.',
  'workspace-unreadable':
    'ccrc could not read whether this session is a workspace, so it removed nothing.',
  'spawn-failed':
    'The undo landed, but the session did not come back up. The workspace and its branch are intact.',
  // D-2605. The act itself COMPLETED — this token only ever rides a `_lc_fail`
  // from a post-action caller, or the non-fatal `_lc_refuse_return` from the
  // one caller that reaches the purge before anything irreversible — so the
  // sentence must not say "nothing happened". What it says is what is still
  // TRUE: the registry row and its generation are still on disk, and re-running
  // the verb is the whole remedy.
  'purge-refused': // @anchor lc-word-purge-refused
    'The registry row could not be removed: this session\'s compaction lock was unavailable. Whatever the verb had already done is done; the row and its generation are still there. Re-run once the compaction settles.',
  // D-2605, and the WHOLE POINT is that it is not the sentence above. A single
  // token for both conditions told an operator to wait for a compaction that
  // was not running and promised a row that no longer existed. Here the purge
  // ran to its end: re-running the verb finds nothing to do and will not clear
  // what is left, so the remedy is a hand and not a retry. The journal row's
  // `detail` names the pathname; this sentence must not pretend to know it.
  'purge-incomplete': // @anchor lc-word-purge-incomplete
    'The registry row was removed, but something beside it would not delete and is still on disk. The verb itself finished — re-running it will not clear the leftover; the journal entry names what is still there.',
  // D-2605 fix round 3, and it is the THIRD sentence for a reason the first two
  // make: `_reg_purge` answers 1 for a contended lock and 2 for a box that
  // cannot take that lock at all, and until now both wore this map's
  // `purge-refused` word — which told an operator on a flock-less box to wait
  // for a compaction that is not running, on a row nothing will ever clear.
  // MEASURED: `_compact_lock_acquire` returns 2 from `command -v` on ANY of
  // `flock`, `mktemp` or `link` before it touches the lock file, so the
  // pathname that sentence blames does not even exist there. This sentence
  // names the cause instead, and its remedy is the PATH — never a wait. The
  // journal row's `detail` carries the per-verb remedy; this one must not,
  // because one map entry serves four callers.
  'purge-mechanism-absent': // @anchor lc-word-purge-mechanism-absent
    'The registry row could not be removed: this box cannot take the session\'s compaction lock at all — flock, mktemp or link is missing from the PATH ccd ran with — and the session still has a live generation, so ccrc refused rather than race a compaction it has no way to serialise against. Whatever the verb had already done is done; the row and its generation are still there. Waiting will not help: re-run from a PATH that resolves those tools.',
  // Child reclamation, wave 3. ws-reclaim's pin phase — the WIP commit and the
  // attic pins, or the settle's re-pin once the session is stopped — failed, so
  // the verb stopped BEFORE its next deletion. Only ever rides `_lc_fail`: the
  // act started (a WIP commit may already exist, which destroys nothing), and a
  // retry pins again. The sentence claims nothing about the worktree or the
  // branch: on the vanished arm there is no worktree, and on a resumed act an
  // earlier attempt may already have removed either.
  'pin-failed':
    'ccrc could not keep this workspace’s uncommitted work or its commits, so it stopped before deleting anything further. Reclamation tries again.',
  // Child reclamation, wave 3. The tail disabled the unit and killed the pane,
  // then asked the service manager and tmux, and one did not PROVE "stopped":
  // still up, or not answering (a Restart=always unit; a claude left in its
  // pane by KillMode=process). Only ever rides `_lc_fail`; the breadcrumb stays
  // and a retry stops both again. True of every arm and cause: nothing FURTHER went.
  'unit-still-active':
    'ccrc could not prove this session’s service and its terminal pane had both stopped, so it stopped before deleting anything further. Reclamation tries again.',
  // Child reclamation, wave 6 (spec §5.5). The tail's step 5 could not read
  // whether the child's branch still exists: `git show-ref --exists` answered
  // neither present nor absent. Only ever rides `_lc_fail`, after the act
  // started. By step 5 the unit is stopped, the pane is gone and the tree was
  // removed (or never stood, on the vanished arm), so the sentence promises
  // nothing intact, only that nothing FURTHER went. The breadcrumb stays at the
  // branch, and the retry resumes there. Wave 7 (spec §5.6) adds two arms that
  // print it with the branch READ as present: the tombstone's recorded tip
  // (step 5, breadcrumb at `branch`), or a nested checkout's recorded head
  // (step 3, phase `children`, where the child's tree can still stand and the
  // breadcrumb is not at `branch`), is the all-zero id, which `update-ref -d`
  // reads as no compare at all. Both stop before the branch's compare-and-swap,
  // so the sentence names the record that cannot be compared against too.
  'branch-unmeasured':
    'ccrc could not read whether the branch still exists, or the record it keeps of the branch cannot be compared against, so it stopped before removing anything further; it tries again.',
  // Child reclamation, wave 6 (spec §5.9). A probe the reclaim ladder needs
  // could not run, or its answer could not be read. That happens at audit time
  // (`verb ws-audit`) or in ws-reclaim's locked recomputation
  // (`verb ws-reclaim`). It only ever rides `_lc_fail`, with no intent before
  // it. Two things are true of both arms: THIS attempt removed nothing (a
  // resumed arm's earlier one may have), and the server's retry starts over
  // (`parseChildReclaimResult` reads the verb's document as not-resumable).
  'probe-unmeasured':
    'ccrc could not finish measuring this workspace — a check it relies on could not run, or its answer could not be read — so this attempt started nothing and removed nothing. The next attempt measures again from the start.',
  // Child reclamation, wave 6 (spec §5.9). These are the two argv dies of
  // ws-reclaim that are tied to an id. Each is journaled through `_lc_refuse`
  // before the lock, once the session id is valid. The server composes this
  // argv itself, so either one is a ccrc defect. Both join wave 5's reader,
  // which classes them as pre-lock FAILURES (`CHILD_RECLAIM_PRE_LOCK_TOKEN`),
  // so the chip reads `deferred`, never `refused`.
  'token-malformed':
    'ccrc asked for this clean-up with a confirmation token that is not a shape ccd mints, so nothing was looked up and nothing was removed. This is a ccrc bug, not something about this workspace.',
  'run-id-malformed':
    'ccrc named the run this workspace belongs to with a run id that is not a shape ccrc mints, so nothing was looked up and nothing was removed. This is a ccrc bug, not something about this workspace.',
  // Child reclamation, wave 7 (spec §5.6). The tail's removal-time re-ask
  // (`_ws_reclaim_owned`) PROVED that what it would remove is not only the
  // child's own: another session's registry row at, inside or through the
  // worktree or a leaf, a gone row's tree moved inside it, a workdir that is the
  // main checkout or the project directory, a link or a non-directory at the
  // workdir, or a recorded workdir that is not one plain path. It only ever rides
  // `_lc_fail`, after the unit was stopped and the pane killed, from ws-reclaim
  // and ws-expire alike, because the tail is shared. The sentence says only what
  // is true under any server. It never says whether, or when, ccrc retries.
  'containment-refuted':
    'ccrc found that what it would remove is not only this workspace’s own tree — another session’s tree or registry row lies at, inside or through it, or the recorded path is not this workspace’s worktree — so it stopped. The session was stopped and nothing further was deleted. A retry finds the same thing until that other tree or row is moved or removed.',
  // The temp-root collector (spec §5.10). `witness-mismatch` is TERMINAL, journaled `refused` by `ws-audit --collect`
  // and `ws-collect`; so is `quarantine-kept` when what it names is one the collector cannot read, prove or clear, or
  // the directory's original path is taken again. `ws-collect` also journals it `failed` when it stopped partway (for
  // example a record, slot or witness it could not read back, clear or compare, or a removal or restore it could not
  // prove) and keeps what stands. Each says only what is true wherever it is printed: nothing further is removed.
  'witness-mismatch':
    'The temporary directory under this id is not the one ccrc recorded handing out — it was replaced or moved, or its record cannot be read or vouches for too little — so ccrc’s collector will not remove it. Nothing was removed; it is listed for you to look at.',
  'quarantine-kept':
    'ccrc’s collector found something it cannot finish safely — a quarantine record or slot it cannot read, prove or clear, or the directory’s original path taken again — and keeps what still stands of it and any record of it. Nothing further was removed. It is listed for you to look at, and ccrc finishes it on a later look only if it can prove it again.',
  // The temp-root collector's RETRYABLE words (spec §5.2, §5.10): printed by `ws-audit --collect`, journaled `refused`
  // by `ws-collect` at its one refusal point. Each is true wherever it is printed: neither the audit nor the verb has
  // removed anything when it answers one. The verb answers `registered` after a PROVEN restore of a leaf it had
  // moved, or on a resume whose leaf stays in its quarantine slot, untouched.
  'not-witnessed':
    'ccrc has no record of handing out a temporary directory under this id, so there is nothing for it to clean up. Nothing was removed.',
  'registered':
    'A workspace with this id, or what one left behind, still stands in the registry, so ccrc treats the temporary directory there as that workspace’s and will not clean it up. Nothing was removed; ccrc looks again once the id is free.',
  'changed-recently':
    'Something in this temporary directory changed recently, so ccrc leaves it alone for now. Nothing was removed; ccrc looks again once it has stayed unchanged long enough.',
  // D-5242: a hibernated row is asleep, not dead — `ccd ensure` (or mail, a dispatch, a Restart) wakes it (D-5423).
  'hibernated':
    'This session is asleep, not gone: it wakes when it is opened, mailed or dispatched. Wake it (ccd ensure) or stop it (ccd stop) first. Nothing was removed.',
  // Overlord W1a (review 1904 F1): `ccd hibernate --roll --fresh` proves its fresh start by the consuming spawn's receipt.
  'roll-fresh-unproven':
    'This session was put to sleep to start a fresh conversation, but the fresh start could not be proven, so the session is set back to its previous conversation. Nothing was lost, and a fresh start can be asked for again.',
};

/** Derived from the map — the `PR_REASON_MAP` idiom, so a member added to the
 *  union is a TS2739 rather than a runtime list one short. */
export const LC_REFUSAL_TOKENS: readonly LcRefusalToken[] =
  Object.keys(LC_REFUSAL_WORD) as LcRefusalToken[];

export function isLcRefusalToken(v: unknown): v is LcRefusalToken {
  return typeof v === 'string' && (LC_REFUSAL_TOKENS as readonly string[]).includes(v);
}

/**
 * The word for a journal refusal token, or `null`.
 *
 * NULL IS A POSITIVE ANSWER — "this token is not mine, ask
 * `refusalSentence()`" — and never an error. L0 imports nothing, so it cannot
 * fall through to `wsaudit.ts` itself; the caller composes
 * `lcRefusalWord(t) ?? refusalSentence(t)`. Two maps, one lookup order, no
 * token with copy in both.
 */
export function lcRefusalWord(token: string): string | null {
  return isLcRefusalToken(token) ? LC_REFUSAL_WORD[token] : null;
}

/* --- The journal's names and ceilings. -----------------------------------
 *
 * Every name here has a bash twin in ccd, and the numbers are bound to their
 * twins by `server/test/lifecycle-constants-twin.test.ts`. `LC_SWEEP_MS` is
 * deliberately NOT here: it is a server tick-gate with no bash twin and no
 * wire meaning, and its siblings (`TASK_SWEEP_MS`, `NAME_SWEEP_MS`,
 * `DIVERGENCE_SWEEP_MS`, `MAIL_SWEEP_MS`) all live in `server/src/watch.ts`.
 * One sweep interval in L0 would be a second home for one class of value.
 * ------------------------------------------------------------------------ */

/** `$REG/.lifecycle/`. A DOT-PREFIXED DIRECTORY, and that is the whole
 *  feature: `_reg_purge`'s suffix filter (`ccd:553-562`) globs `$REG/<id>.*`
 *  and ids never begin with a dot, so no id's purge glob matches it — and
 *  `rm -f` cannot take a directory regardless. Precedent already load-bearing:
 *  `$REG/.reaped/` has survived since Aug 6 with zero deleters in 9,815 lines.
 *  ccd's `$REG` inventory comment (`ccd:2420`) today says SEVEN dot-prefixed
 *  artifacts live there; wave 2 amends it to EIGHT — not nine, because
 *  `.rotate.lock` and the generations live INSIDE `.lifecycle/` and are
 *  counted with it exactly as `.reaped/`'s contents are. An inventory a future
 *  reader trusts and a future writer copies is exactly the defect
 *  `_reg_purge`'s own header records having shipped once. */
export const LC_DIR_NAME = '.lifecycle';

/** `journal-<epochNs>.ndjson`. THE GENERATION IS IN THE FILENAME (D1): a
 *  `readdir` alone tells the mirror the whole generation set with no second
 *  read; a rotation is "a new name appeared", never "the same file got
 *  smaller"; and a shrink on an immutably-named generation is unambiguously a
 *  truncation rather than an ambiguity to guess at. */
export const LC_GEN_PREFIX = 'journal-';
export const LC_GEN_SUFFIX = '.ndjson';

/** The counted write-failure file (D7), temp+rename. Surfaced as
 *  `lifecycle.writeErrors` in the fleet health payload, because a silently
 *  stopped journal must not be indistinguishable from a quiet fleet. */
export const LC_ERRORS_NAME = 'errors';

/** `_lc_rotate`'s lock. NEVER UNLINKED, not even as cleanup — "unlinking a
 *  lock file while another process holds it is exactly how two processes come
 *  to hold the lock on two different inodes" (`ccd:1746-1747`), and all four
 *  of ccd's existing lock paths already follow that rule. */
export const LC_ROTATE_LOCK_NAME = '.rotate.lock';

/** Bytes, not characters — the same char-vs-byte care `MAIL_BODY_MAX_BYTES`
 *  (:2498) and `hookstate.ts:128-135` already take. One event per line, LF
 *  terminated. Over-length lines are not truncated silently: the emitter drops
 *  named fields in a stated order and sets `LifecycleEvent.truncated`. */
export const LC_LINE_MAX = 2048;

/** `--reason`'s cap. BYTES, and the policy is REFUSE — an over-cap reason is
 *  declined at the surface that received it, never shortened to fit. A
 *  900-byte reason recorded as 512 reads as the operator's own words, which is
 *  the overloaded-value defect at the one seam whose whole job is to record
 *  what a person said. Free text off the wire: written verbatim, parsed
 *  nowhere. ccd's twin is `_LC_DEC_MAX=512` (wave 3), measured with
 *  `LC_ALL=C` so `${#s}` counts bytes; the two are held equal by
 *  `server/test/lifecycle-constants-twin.test.ts`. */
export const LC_REASON_MAX_BYTES = 512;

/** Rotation: 4 MiB per generation, 4 generations. Measured sizing — ~100 acts
 *  a day at ~350 B is ~35 KB/day, so one generation is about three months and
 *  four about a year. RETENTION IS A CEILING, NOT A SCHEDULE, which is the
 *  answer to "is the flat file really still ground truth". Rotation MINTS A
 *  GREATER NAME and never truncates: `agent/src/tail.ts:53-58` treats a shrink
 *  as a reset and hands its reader an `onReset(size)` it must model, so a
 *  truncating rotation would turn every ordinary roll into a reset. */
export const LC_GEN_MAX_BYTES = 4 * 1024 * 1024;
export const LC_GEN_KEEP = 4;

/** The hard ceiling, DERIVED — 16 MiB is not a second number to keep in step
 *  with the two above. A hand-maintained constant beside a computed pair is
 *  how the pair goes out of step, and the failure is silent. */
export const LC_TOTAL_MAX_BYTES = LC_GEN_MAX_BYTES * LC_GEN_KEEP;

/** `_spawn_settle` emits CHANGE-ONLY — a differing rc, or this long since this
 *  id's last `spawn` line. Without the rule, `Restart=always` across 18
 *  sessions is the whole disk budget. ccd's twin carries 300, in SECONDS;
 *  wave 2 names it and adds its row to the twin test. */
export const LC_SPAWN_QUIET_MS = 300_000;

/**
 * "Is this a generation file at all?" — prefix and suffix only.
 *
 * Deliberately a SEPARATE question from `parseLifecycleGeneration`, because a
 * generation whose name cannot be ordered (a `date +%N` that did not expand
 * would mint `journal-1755000000N.ndjson`) is a file FULL OF REAL EVENTS, not
 * a stray. Collapsing the two into one null would make the mirror ignore it
 * silently; kept apart, `looksLike && !parse` is a gap the reader records.
 */
export function looksLikeGenerationFile(name: string): boolean {
  return name.startsWith(LC_GEN_PREFIX) && name.endsWith(LC_GEN_SUFFIX)
    && name.length > LC_GEN_PREFIX.length + LC_GEN_SUFFIX.length;
}

/** The generation's epoch-nanosecond digits, or null when the name cannot be
 *  ordered. Bounded at 25 digits so a pathological name is refused rather than
 *  compared. */
export function parseLifecycleGeneration(name: string): string | null {
  if (!looksLikeGenerationFile(name)) return null;
  const mid = name.slice(LC_GEN_PREFIX.length, name.length - LC_GEN_SUFFIX.length);
  return /^[0-9]{1,25}$/.test(mid) ? mid : null;
}

/**
 * Orders two parsed generation strings; "greatest name is live" (D1), made a
 * single reader so nobody hand-rolls it — and so nobody reaches for a bare
 * `.sort()` on the filenames, which is the bug below in disguise.
 *
 * BY LENGTH FIRST, and that is the whole point: plain lexicographic compare
 * puts a 20-digit name BEFORE a 19-digit one, so a clock that crossed a digit
 * boundary would make the live generation read as an old one and the mirror
 * would ingest a stale file forever. Equal lengths compare lexicographically,
 * which for digit strings IS numerically — and stays exact past
 * `Number.MAX_SAFE_INTEGER`, which a 19-digit nanosecond epoch is.
 */
export function compareGenerations(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

/* ---------------------------------------------------------------------------
 * PEERS, CLAIMS AND THE DEVIATION LEDGER — build 9, §1 (D9-D14). The fleet's
 * PRESENT TENSE, beside the journal's past tense above.
 *
 * The journal answers "what happened"; this vocabulary answers "who is here,
 * who holds what, and what number is free" — synchronously, at the moment of
 * asking, not at merge (spec §0). Nothing here decides anything on its own:
 * `peerDeliverable()` (server/src/coord/peers.ts, L1) produces `PeerDeliverable`,
 * `decideClaim()` (claims.ts) produces the conflict set, `decideAllocation()`
 * (ledger.ts) produces the numbers, and the one compare-and-swap lives in
 * coord.db's synchronous `tx()` (D11). L0 owns only the words.
 * ------------------------------------------------------------------------- */

/**
 * Can mail reach this peer NOW, as decided by `peerDeliverable()` from the
 * STRUCTURAL rungs of `sweepMail`'s own ladder — registry row measured, tmux
 * verdict, pane pid, lifecycle not stopped/orphan/never-started (D9). The
 * TRANSIENT rungs (cooldown, single-flight latch, unanswered ask, quiet
 * window) stay in `sweepMail`: they are lane state, and reporting them here
 * would tell a caller a BUSY peer is unreachable — the exact lie R2 forbids.
 *
 * THREE ANSWERS, NOT TWO. `'unknown'` is a registry this pass could not
 * measure, and it is NOT `'no'` — doubt about a peer is not evidence against
 * it, the same not-knowing-is-not-death ruling `renewClaims` applies to
 * leases (D12). A `'no'` always carries its reason (`no:stopped`,
 * `no:orphan`, ...); the template type cannot refuse an EMPTY reason, so
 * `isPeerDeliverable` does — an unexplained no is the overloaded value this
 * file's own seam rule forbids, not a shorter one.
 *
 * The reason suffix is OPEN on the wire, deliberately: a newer server naming
 * a rung this build has not met still parses here (absence-permits, one
 * reader). The PRODUCER is held to the ladder by
 * `deliverability-parity.test.ts` (D9), never by this type.
 */
export type PeerDeliverable = 'yes' | 'unknown' | `no:${string}`;

export function isPeerDeliverable(v: unknown): v is PeerDeliverable {
  if (v === 'yes' || v === 'unknown') return true;
  return typeof v === 'string' && v.startsWith('no:') && v.length > 'no:'.length;
}

/**
 * One row of `GET /api/peers` (D9) — a same-project session as the route
 * measured it THIS pass. The route reports; it never filters: `archivedAt`
 * is the registry stamp VERBATIM and decides nothing, because a field that
 * is silently false (four measured rows at design time) must not be
 * laundered into a filter. `archivedStale` NAMES the contradiction —
 * stamped archived, measured live — the same lie `divergence.archived-but-live`
 * names from the supervisor heartbeat, by a different measurement; an
 * adapter may not narrow a distinction it received.
 *
 * `lifecycle` is the row's OWN present tense (etiquette rule 3: read it,
 * never the stamp) and is never null — `'unmeasurable'` is the honest word
 * when the ladder could not run, and a route that measured nothing reports
 * that word, not an absence. `intent` is the holder's most recently renewed
 * live claim's stated intent — the REPLACEMENT (D12) for the ai-title
 * signal `sweepNames` freezes on held rows: a branch name is written once,
 * an intent can be written every ten minutes. Null = no live claim; one
 * condition, not an overload.
 */
export interface PeerSummary {
  readonly id: string;
  /** From `$REG/<id>.uuid`; null = unmeasured, never "no uuid". */
  readonly uuid: string | null;
  readonly project: string | null;
  /** The worktree slug; null for a project's main checkout —
   *  `FleetSession.workspace`'s exact contract (:37). */
  readonly workspace: string | null;
  readonly branch: string | null;
  readonly wrapper: string | null;
  readonly lifecycle: SessionLifecycle;
  readonly deliverable: PeerDeliverable;
  /** Epoch SECONDS as the registry wrote it, verbatim, or null. DECIDES
   *  NOTHING (D9). No `archivedReason` rides beside it, deliberately:
   *  `readRegistry` parses no `.archivedreason`, so no producer exists, and
   *  a declared-but-never-sent field invites reading its absence as "never
   *  archived" — the overloaded null the seam rule forbids. The reason
   *  lives where it is measured: `LifecycleMeas.archivedReason`. */
  readonly archivedAt: number | null;
  /** Stamped archived AND measured live this pass. */
  readonly archivedStale: boolean;
  /** D-5242: `FleetSession.hibernatedAt`, epoch MS, or null when the peer is not asleep. ADDITIVE: an older server sends
   *  none. A sleeping peer reads `deliverable: yes` — the mail lane wakes it. */
  readonly hibernatedAt: number | null;
  /** The `.hold` text verbatim, or null — `FleetSession.held`'s contract. */
  readonly held: string | null;
  readonly intent: string | null;
}

/**
 * The five rules, one per primitive — claims, discovery, history, mail, the
 * ledger. THE PRIMARY HOME IS THE ROUTE RESPONSE (D17): a skill reaches a
 * config dir only once its installer has run there (D-107), so a session
 * that can discover peers is handed the rules in the same answer, installer
 * or no installer — and this text cannot go stale relative to the route
 * that serves it. Worker clause 11 and coordinator clause 10 SAY these
 * rules in their own words; they do not define them.
 *
 * QUOTABLE IN BOTH SKILL STYLES, AND THAT IS A GUARD, NOT A PREFERENCE
 * (D17, D-104): worker clauses are double-quoted bash literals — no `"`
 * character may appear in a rule — and coordinator clauses are
 * single-quoted — apostrophes must be curly, as `LC_REFUSAL_WORD`'s copy
 * above already writes them. `peers-claims-l0.test.ts` holds both, so a
 * rule edited into unquotability reds here before a skill wave trips on it.
 */
export const PEER_ETIQUETTE = [
  'Claim before you edit: POST /api/claims names every path you will touch, all-or-nothing, and a 409 names the holder — the 409 is the address, not a rejection to work around.',
  'Discovery is GET /api/peers?of=<your id> — the peers you cannot see from your own session list are the ones this route exists for.',
  'History is GET /api/lifecycle. Read each row’s own lifecycle, never its archive stamp — the stamp is reported verbatim and decides nothing.',
  'Peer mail is human-timescale: a busy peer reads it when it next idles, and losing a race is learned from the 409 you are already reading, never from mail.',
  'Never invent a deviation number. POST /api/ledger/deviations allocates; a server you cannot reach is a mechanical blocker to report, not a licence to guess.',
] as const;

/**
 * A claim's four states, AS A TABLE THE TYPE DERIVES FROM — the
 * `MAIL_REJECT_CODES` as-const idiom (:3012) rather than the union-first
 * `PR_REASON_MAP` one. The landed migration puts NO CHECK constraint on
 * `claims.state` (MIGRATIONS[3] declares the column bare `TEXT NOT NULL`):
 * the vocabulary is enforced by the WRITERS — every state the store writes
 * is a literal from this set — and read back through `isClaimState`, never
 * a cast, with the suites pinning both. The array stays the single
 * definition and the type follows it, so a reorder or a rename is still an
 * edit a reviewer sees in one place.
 *
 * `'live'` is the only non-terminal state. The other three are three
 * different ends a reader handles differently (no overloaded terminal):
 * `'released'` — the holder said done, or its run's close did;
 * `'lapsed'` — the lease ran out, `endedBy` says why (a holder measured
 * gone is `'session-gone'`; the 8 h hard cap is what no measurement can
 * extend); `'broken'` — the operator door, `POST /api/claims/:id/break`,
 * the one claims route the claimant is not the one to walk through (D16).
 * LAPSE, DO NOT DELETE (D12): an ended claim is a row with an end, and
 * `GET /api/claims?all=1` shows "held by X until it died". A destroyed
 * claim is destroyed history.
 */
export const CLAIM_STATES = ['live', 'released', 'lapsed', 'broken'] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];

export function isClaimState(v: unknown): v is ClaimState {
  return typeof v === 'string' && (CLAIM_STATES as readonly string[]).includes(v);
}

/**
 * One claim as coord.db holds it and `GET /api/claims` reports it.
 * ADVISORY, NEVER ENFORCING (D12) — nothing in ccd knows this row exists
 * (`claims-advisory.test.ts` holds that at zero references), and its loss
 * is FREE by construction: no flat file backs it, every lease is bounded,
 * and the pre-feature state is "no claims". Sessions lose protection,
 * never work.
 *
 * `paths` is the ALL-OR-NOTHING set as claimed: five paths, one conflict,
 * zero acquired. `expiresAt` is the lease `renewClaims` renews while the
 * holder measures RUNNING (registry unmeasurable reads as HELD — doubt is
 * not death); `hardExpiresAt` is NEVER renewed, so doubt cannot hold
 * forever (a running holder's re-take near it opens a chained row instead,
 * D-8395). `endedBy` is display/forensic — `Divergence.detail`'s contract:
 * written by the closer (`'session-gone'`, the run close, the break door),
 * parsed back by nothing.
 */
export interface ClaimSummary {
  /** coord.db's own row id — the `:id` of release and break. */
  readonly id: number;
  readonly project: string;
  readonly paths: readonly string[];
  readonly heldBy: string;
  readonly heldByUuid: string | null;
  /** <= `CLAIM_INTENT_MAX_BYTES`; re-POSTing the same paths re-writes it
   *  AND renews the lease. Rendered on `PeerSummary`, the HotFilesStrip
   *  and the session line — the signal that replaces the frozen ai-title
   *  (D12). */
  readonly intent: string;
  readonly runId: number | null;
  readonly state: ClaimState;
  /** Epoch ms, the SERVER's clock — a claim exists only in coord.db, so
   *  for once the server's clock IS the event's clock. */
  readonly createdAt: number;
  readonly renewedAt: number;
  readonly expiresAt: number;
  readonly hardExpiresAt: number;
  readonly endedAt: number | null;
  readonly endedBy: string | null;
  /** D-8395: the row this one continues, or null for a claim taken afresh. A running holder's re-take inside the last
   *  `CLAIM_LEASE_MS` before its hard cap ends the old row (`state:'released'`, `endedBy:'rechained'`) and opens this
   *  one with a fresh lease and a fresh hard cap, so `?all=1` reads the whole hold as one chain of rows. */
  readonly chainedFrom: number | null;
}

/**
 * D-8395: the one `endedBy` word a re-take writes when it carries a running holder's claim into a new window
 * (`ClaimSummary.chainedFrom`). `endedBy` stays display/forensic for every other closer; this word is the closed
 * member a reader of a chain may switch on, read through `isClaimRechainEnd`.
 */
export const CLAIM_RECHAIN_ENDS = ['rechained'] as const;
export type ClaimRechainEnd = (typeof CLAIM_RECHAIN_ENDS)[number];

export function isClaimRechainEnd(v: unknown): v is ClaimRechainEnd {
  return typeof v === 'string' && (CLAIM_RECHAIN_ENDS as readonly string[]).includes(v);
}

/** D-8395: one link `POST /api/claims` made — the ended row `from` and the row `to` that now holds its paths. */
export interface ClaimRechain {
  readonly from: number;
  readonly to: number;
}

/**
 * One entry of the 409's conflict list — `POST /api/claims` refuses
 * all-or-nothing and names EVERY conflicting path, not the first (D12).
 *
 * THE CONFLICT RESPONSE IS ITSELF AN ADDRESS: the measured conflict record
 * proves awareness alone does not prevent a collision (spec §0, class 8),
 * so the mechanism does not stop at telling you — it hands you the
 * envelope. `mailHint` is pre-addressed to the holder; it is null exactly
 * when `deliverable` answers `'no:<reason>'` — the hint degrades to
 * "escalate to the operator", never to a silent send. An `'unknown'` peer
 * keeps its envelope: doubt is not undeliverability (D9).
 *
 * `path` is what the REQUEST asked for; `claimedPath` is the standing
 * claim's path it collided with. They differ under directory containment —
 * `shared/api.ts` collides with a claim on `shared/` and vice versa, which
 * no index can express and is why the in-transaction read is the CAS
 * (D11).
 */
export interface ClaimConflict {
  readonly path: string;
  readonly claimedPath: string;
  readonly claimId: number;
  readonly heldBy: string;
  readonly heldByUuid: string | null;
  readonly intent: string;
  readonly runId: number | null;
  readonly expiresAt: number;
  readonly deliverable: PeerDeliverable;
  readonly mailHint: { readonly toId: string; readonly subject: string } | null;
}

/**
 * One of the caller's OWN claims that lapsed within the last `CLAIM_LEASE_MS` on a path it is taking again
 * (D-8392, public issue #145). `POST /api/claims`' 200 answer carries them as `lapsedSince`, present only when
 * there is one: the caller's claim had a gap, so another session may have edited those paths meanwhile, and the
 * caller re-checks before it edits. `endedAt` is when the gap BEGAN, the lapsed row's `expiresAt` (no lapse fires
 * before it), not the later moment a sweep or this very attempt wrote the lapse: re-check from it. `endedBy` is
 * `ClaimSummary.endedBy`'s display word, parsed back by nothing.
 */
export interface ClaimLapse {
  readonly id: number;
  readonly endedAt: number;
  readonly endedBy: string;
}

/**
 * `GET /api/claims`' 200 answer. `claims` is the live rows (`expiresAt > now`), or with `all=1` every row verbatim.
 * D-8392: the default answer for one project (`?project=<p>` without `all`) adds `recentlyLapsed`, the rows that
 * lapsed within the last `CLAIM_LEASE_MS`, each `state:'lapsed'` with its `endedAt` and `endedBy`, so a lapsed claim
 * no longer reads like one never taken. A row whose lease ran out before any sweep lapsed it is reported the way the
 * sweep would word it, ended at its `expiresAt`. `claims` keeps its meaning; the field is absent on the other arms.
 */
export interface ClaimsListAnswer {
  readonly ok: true;
  readonly claims: readonly ClaimSummary[];
  readonly recentlyLapsed?: readonly ClaimSummary[];
}

/** `POST /api/claims`' 200 answer. `lapsedSince` (D-8392): see `ClaimLapse`; absent when none applies. `renewed` is
 *  true when the caller already held some of these paths, a re-take that rechained included (D-8395). */
export interface ClaimTakeAnswer {
  readonly ok: true;
  readonly ids: readonly number[];
  readonly expiresAt: number;
  readonly hardExpiresAt: number;
  readonly renewed: boolean;
  readonly lapsedSince?: readonly ClaimLapse[];
  /** D-8395: the claims this take carried into a new 8 h window (`ClaimRechain`); absent when none was. */
  readonly rechained?: readonly ClaimRechain[];
}

/**
 * The deviation ledger's two STORED states. `'stale'` is deliberately not
 * here: a number allocated and never landed for `LEDGER_STALE_MS` is
 * REPORTED, never marked — D13 says "marks allocated → landed" but only
 * "reported" for stale, and D4's doctrine settles the difference: a fact
 * about a row and a clock is DERIVED BY THE READER, never stored, so it
 * cannot disagree with its own inputs, and a stale number that finally
 * lands needs no un-marking transition nothing else has.
 */
export const DEVIATION_ALLOC_STATES = ['allocated', 'landed'] as const;
export type DeviationAllocState = (typeof DEVIATION_ALLOC_STATES)[number];

export function isDeviationAllocState(v: unknown): v is DeviationAllocState {
  return typeof v === 'string' && (DEVIATION_ALLOC_STATES as readonly string[]).includes(v);
}

/**
 * One allocated deviation number, as `GET /api/ledger` reports it. The row
 * is AUTHORITATIVE with a flat-file ground truth (D8): appended to
 * `~/.ccrc/ledger-alloc.log` FIRST, committed SECOND, recovered as
 * `MAX(file, db)` — a number is skipped, never reissued. Gaps cost
 * nothing (the ledger is prose, parsed by nothing); a reissue cost 394
 * rewritten D-ref lines across 30 files under merge pressure.
 *
 * `'landed'` means the number was seen DEFINED in a plan file in the
 * working tree of the MAIN checkout at sweep time (`sweepLedgerReconcile`),
 * on whatever branch that checkout was on — NOT proof of a merge; `landedIn`
 * (below) names a path in that tree, which may exist on no ref. `stale` is
 * DERIVED at read time from `allocatedAt`, `state` and the clock, never
 * stored (see `DEVIATION_ALLOC_STATES`); it rides the wire so a phone can
 * see it without owning a clock policy.
 */
export interface DeviationAllocation {
  readonly project: string;
  /** The number itself — `PRIMARY KEY (project, n)` in the mirror, the
   *  loud backstop if a refactor ever loses the transaction (D11). */
  readonly n: number;
  readonly title: string;
  readonly allocatedTo: string;
  readonly runId: number | null;
  /** Epoch ms, the server's clock — like `ClaimSummary.createdAt`, the
   *  allocator lives only on the server, so its clock is the event's. */
  readonly allocatedAt: number;
  readonly state: DeviationAllocState;
  readonly landedAt: number | null;
  /** The plan file reconcile found the number in, repo-relative; null
   *  until landed. */
  readonly landedIn: string | null;
  readonly stale: boolean;
}

/* --- The present tense's numbers. ----------------------------------------
 *
 * All milliseconds unless the name says BYTES, and every one lives HERE and
 * nowhere else — `single-definition.test.ts`'s standing rule. Unlike the
 * journal's ceilings above, none of these has a bash twin: ccd never sees a
 * claim, a quota or the ledger (D12's advisory ruling), so there is no twin
 * test to keep in step. (The peer-mail pair, `PEER_MAIL_MAX_OUTSTANDING`
 * and `PEER_MAIL_HOURLY`, landed with wave 0 beside the mail vocabulary
 * above — same family, earlier commit.)
 * ------------------------------------------------------------------------ */

/** A claim's lease. Renewed by `renewClaims` on FleetWatcher's EXISTING
 *  tick while the holder measures RUNNING; a holder measured gone lapses at
 *  the standing expiry with `endedBy:'session-gone'`; a registry this pass
 *  could not measure reads as HELD — doubt is not death, matching ccd's
 *  four `-e` hold readers and `registry.ts`'s `HOLD_UNREADABLE` (D12).
 *  There is no session-side heartbeat, deliberately: a protocol a model
 *  must remember is a protocol that will be forgotten, and the failure is
 *  a wedged module. */
export const CLAIM_LEASE_MS = 45 * 60_000;

/** The horizon no renewal moves (D12). Doubt cannot hold forever: every
 *  claim must be periodically re-declared (re-POSTing the same paths renews
 *  AND re-states intent), and eight hours outlasts any honest wave.
 *  AMENDED by D-8395 (operator ruling 2026-11-12) for one case: a holder
 *  measured RUNNING that re-takes its paths inside the last `CLAIM_LEASE_MS`
 *  before this cap starts a new window, as a new row chained to the old one
 *  (`ClaimSummary.chainedFrom`). No renewal still moves a row's own cap, and
 *  a holder that is not running still lapses at it. */
export const CLAIM_HARD_CAP_MS = 8 * 60 * 60_000;

/** `intent`'s cap, BYTES — the same number and the same char-vs-byte care
 *  as the journal's `LC_REASON_MAX_BYTES` above, and a SEPARATE constant on
 *  purpose: that one is ccd's `--reason` contract with a bash twin, this
 *  one is a server-only route contract, and tying them would let a ccd cap
 *  change silently rewrite a route's refusal threshold. Policy is REFUSE,
 *  never truncate, for `LC_REASON_MAX_BYTES`'s own stated reason. */
export const CLAIM_INTENT_MAX_BYTES = 512;

/** `POST /api/claims`' remaining wire caps — BYTES where the name says
 *  bytes, the `MAIL_BODY_MAX_BYTES` char-vs-byte care, and the same
 *  refuse-never-truncate policy as `CLAIM_INTENT_MAX_BYTES` directly above:
 *  a trimmed path is a DIFFERENT path, and a claim on a path the caller did
 *  not name is worse than a 413. Thirty-two entries outlasts any honest
 *  wave's hot-file set; a bigger one is a claim on the module wedge by
 *  another spelling. */
export const CLAIM_PATHS_MAX = 32;
export const CLAIM_PATH_MAX_BYTES = 512;

/** `floor = max(D-<n> found in the docs scan) + this` (D13). NOT
 *  decoration: numbers allocated but not yet written into any plan are
 *  invisible to the scan, and re-issuing one IS the measured failure.
 *  Burning fifty integers costs nothing. */
export const LEDGER_SEED_GAP = 50;

/** An `'allocated'` row older than this and never landed is REPORTED stale
 *  (derived, never stored — see `DEVIATION_ALLOC_STATES`) and NEVER
 *  reclaimed (D13). */
export const LEDGER_STALE_MS = 7 * 24 * 60 * 60_000;

/** `title`'s cap, BYTES — `MAIL_SUBJECT_MAX_BYTES`'s number and its
 *  char-vs-byte care, and a SEPARATE constant for `CLAIM_INTENT_MAX_BYTES`'s
 *  stated reason: tying two seams' caps together lets a change to one
 *  silently rewrite the other's refusal threshold. What earns a one-line
 *  title its own cap is the MULTIPLIER behind it: `LedgerLog.append` writes
 *  one line PER ALLOCATED NUMBER, each carrying the full title, into an
 *  append-only file nothing ever deletes from — so an uncapped title rides
 *  out up to `LEDGER_ALLOC_MAX` times per request (`coord/ledger.ts`).
 *  Policy is REFUSE, never truncate: a trimmed title is a different sentence
 *  in the durable record. */
export const LEDGER_TITLE_MAX_BYTES = 200;

/** How far above the screen the drawer's history read starts. Stated ONCE,
 *  here, and echoed back to the client in the response — the PWA never names a
 *  number of its own, so there is nothing for the two sides to disagree about.
 *  2000 is tmux's DEFAULT `history-limit`; `ccd/tmux.conf` sets none, so that
 *  default is what the fleet runs. Asking for more is not an error — tmux
 *  returns what it has.
 *
 *  IT IS A CEILING NOTHING HAS REACHED, and raising it is deliberately not
 *  this program's move (spec §6.4). Census of 2026-09-14, 31 live panes on this
 *  box: `history_size` min 0 / median 0 / p90 5 / max 11, with 25 of the 31 at
 *  zero, every pane at `history-limit 2000`. What ends a pane's history is the
 *  program inside it — Claude Code emits `ESC[3J` on repaint, which resets
 *  `history_size` to 0 (measured, 452 -> 0). A raise would cost tmux memory and
 *  a whole-server stall on every reflow (F10: ~linear in reflowed lines, 455 ms
 *  narrow / 1230 ms widen at 19951) for a case the census says does not occur.
 *  The lever, if a later census disagrees, is one `set -g history-limit N` line
 *  in `ccd/tmux.conf` — read at tmux server start (F2), reaching no pane that
 *  already exists. */
export const PANE_HISTORY_LINES = 2000;

/**
 * THE SIZE THE DRAWER PINS A SESSION'S TMUX WINDOW TO, and the size ccd spawns
 * one at. One number, because two copies of it are two different answers to
 * "how wide is this pane" and every reader downstream believes whichever it
 * met first.
 *
 * WHY IT IS PINNED AT ALL (spec §5.1, F1/F14). tmux REFLOWS stored lines when a
 * window's width changes, and the reflow is destructive at this box's
 * `history-limit`: measured on a private socket, `resize-window -x 43` on a
 * 220-column pane holding 1853 stored lines took `history_size` to 9460, and at
 * `history-limit 2000` the next output shed ~600 lines that never came back.
 * So the drawer resizes the window to THIS before attaching and back to THIS on
 * close, and a narrow client never moves it.
 *
 * WHAT A CLIENT DOES WITH IT is the other half, and it is the PWA's: a client
 * smaller than the window is not a smaller window, it is a VIEWPORT INTO one,
 * and tmux pans that viewport to follow the cursor — so a line's beginning
 * scrolls off the left while the reader is typing. `TerminalDrawer` answers by
 * attaching at the window's own size, so there is nothing to pan, and shows the
 * grid where 220 columns fit at 11px or more and a re-wrapped view where they
 * do not.
 *
 * THE WINDOW RESTS AT THIS SIZE. The drawer attaches a client exactly this size
 * plus tmux's status row (`TMUX_STATUS_ROWS`, below), so no glass pans it (spec
 * 2026-10-14 §5.1, D-5005). A wide glass may later have the window follow it,
 * never below `READER_MIN_COLS`, under that spec's guarded sizer (§6, stage 2).
 * In the PWA the readers of this value are the drawer's attach and its view
 * chooser.
 *
 * `ccd/ccd` spawns with the same pair and cannot import this file (bash), so it
 * carries its own copy — the same shape `READER_MIN_COLS` already has. Holding
 * the two equal is a separate, AGENT-FIRST change; this file is where the
 * number is DECLARED, and `server/src/server.ts` no longer spells it.
 */
export const PINNED_WINDOW_COLS = 220;
export const PINNED_WINDOW_ROWS = 50;

/**
 * The close code the pty bridge (`/ws/pty/:id`) ends the drawer's socket with when its pty exits (D-6368): the pty's
 * own exit, the agent link's synthesized exit on a drop, and a failed open alike. The drawer re-attaches once on it
 * (`TerminalDrawer.tsx`); any other close keeps the connection-lost state and its Reconnect.
 */
export const PTY_EXIT_CLOSE = 4000;

/**
 * The rows tmux takes from every attached client for its status line. A client
 * of R rows views a window of R − TMUX_STATUS_ROWS rows exactly (spec 2026-10-14
 * W8), so a drawer that attaches at PINNED_WINDOW_ROWS + TMUX_STATUS_ROWS is the
 * window's size and tmux has nothing to pan (W6). True while `ccd/tmux.conf`
 * leaves tmux's default single status line; `drawer-status-rows.test.ts` reds
 * the day it does not.
 */
export const TMUX_STATUS_ROWS = 1;

/**
 * ONE MEASUREMENT OF A PANE, and its failures told apart.
 *
 * Read with a single `list-panes -t cc-<id> -F '#{pane_active} #{history_size}
 * #{history_limit} #{pane_width} #{pane_height} #{alternate_on}'` — all six are
 * per-pane formats (F8) under a verb the agent already grants, so this opens no
 * new door in the exec surface.
 *
 * FOUR ARMS, NOT A NULL. `list-panes -t <session>` lists EVERY pane of the
 * current window and the ACTIVE one is the pane `capture-pane -t <session>`
 * reads (F7) — PR #96 took row `[0]` and mismatched on a split window, where
 * pane 0 held 278 lines of history and pane 1 was the 24-row active one. So
 * "tmux answered, but no row said it was active" is a real and separate
 * condition from "tmux refused" and from "the session is gone", and a caller
 * that shows a different sentence for each must never receive one value for
 * all three (CLAUDE.md, no overloaded null; `io.ts`'s `readFileMeasured` is the
 * pattern).
 *
 * `alternate` is CONTEXT, neither a permit nor a refusal (spec §7.2): while the
 * alternate screen is up a resize does not reflow, but the reflow is only
 * DEFERRED to alt-exit and lands then, at a size that is exactly what the
 * numbers at attach predict — nothing scrolls into history while a full-screen
 * app holds the pane (F9, measured: 1852 -> 11359 in one step at alt-exit).
 *
 * Stage 2 of the 2026-10-14 drawer design reads `limit`, `width` and `height`
 * off THIS probe (its fit target) and adds no second reader — one reader per
 * field is the wire rule.
 */
export type PaneProbe =
  | { ok: true; history: number; limit: number; width: number; height: number; alternate: boolean }
  | { ok: false; reason: 'gone' }
  | { ok: false; reason: 'unreadable'; detail: string }
  | { ok: false; reason: 'unparseable'; detail: string };

/**
 * What `GET /api/sessions/:id/pane/history` answers.
 *
 * ADDITIVE AND ABSENCE-PERMITTING. `scrollback`, `alternate` and `width` are
 * present exactly when the pane probe was `ok` and absent exactly when it was
 * not — and absent is NOT zero. A `scrollback` of 0 is a MEASURED zero ("there
 * is nothing above this screen"); an absent one is "we could not look", and a
 * reader that finds it absent must behave exactly as it did before the field
 * existed. Nothing here bumps `FLEET_PROTO`.
 *
 * `error` keeps `unmeasured` as the single wire token for every could-not-look
 * condition, and `detail` beside it is the CAPTURE's own message — tmux's
 * stderr, by way of `CaptureHistory`, whose reasons are only `gone` and
 * `unmeasured`.
 *
 * THE PROBE'S FINER VOCABULARY IS ADAPTER-LOCAL AND DOES NOT REACH THE WIRE.
 * `PaneProbe` tells `unreadable` from `unparseable` because the adapter must not
 * narrow a distinction it received, but nothing here carries that pair: the
 * probe exists to SIZE the capture and, from stage 2 of the 2026-10-14 drawer
 * design, to feed its fit target (`PaneProbe`, above) — both server-side, where
 * all four arms are intact. So the CAPTURE alone decides
 * this reply's status, and a probe that failed while the capture succeeded is a
 * 200 with the three measured fields simply absent. Absent is the whole of what
 * the client is told, and it is enough: the drawer's behaviour on a failed probe
 * is uniform by design.
 *
 * An earlier version of this docstring said the opposite — that `unreadable` vs
 * `unparseable` "rides in `detail`, which is what the drawer renders". It never
 * did, and could not: `detail` exists only on the `ok:false` arm, which only the
 * capture produces. The sentence came from spec §5.3 by way of the plan, which
 * then overrode it in its own must-not-re-decide note; the contradiction landed
 * here. (Its deviation number is recorded in the commit that corrected this
 * paragraph, and not inline: this wave's plan is not a file in this tree, so a
 * D-ref here would name a number no plan HERE defines. That reds
 * `deviation-refs.test.ts`'s floor-seed assertion — the one comparing
 * `floorFromScan` over the tracked tree against the high-water DEFINED in this
 * tree's plans — and not an orphan-ref scan, which that suite does not have.) If a
 * later wave does want the probe's reason on the wire, that is a deliberate
 * widening of this type — not something to infer from this paragraph.
 */
export type PaneHistoryReply =
  | { ok: true; text: string; lines: number; scrollback?: number; alternate?: boolean; width?: number }
  | { ok: false; error: 'gone' | 'unmeasured' | 'bad-session-id'; detail?: string };

/**
 * The narrowest pane width at which the fleet's phrase-matching readers may be
 * trusted (spec §6.3). Below it, `ccd`'s typing sites stand down — a narrow
 * pane is UNMEASURED, not idle.
 *
 * WHAT DOES NOT YET HONOUR IT. `ccd/ccd` is the only code that GATES on it.
 * The one other code reference in server/src, pwa/src or agent/src is the
 * PWA's actions sheet, which prints it in the `narrow` spawn note — it names
 * the floor, it enforces none; every other hit in those trees is prose. The
 * server's mail lane is NOT width-aware: `server/src/inject/send.ts` runs two
 * phrase matches over the last 8 captured rows and measures no width for
 * either — `autoContinueArmed(armWindow)` (`AUTO_CONTINUE_RE`, asked for with
 * `holdIfAutoContinueArmed`) and `turnRunning(armWindow)` (`esc to interrupt`,
 * asked for with `refuseIfTurnRunning` on a `shell` delivery). Below this width
 * each phrase WRAPS off one row and its match answers false: the armed hold
 * does NOT fire and the server types into a pane whose auto-continue was armed,
 * cancelling it; the turn guard does NOT refuse, and a nudge typed into a
 * running turn is folded in at its next tool boundary — which is why that guard
 * is a drift tripwire, never a proof of idleness. An earlier version of this
 * docstring said "and the mail lane holds"; nothing shipped ever made that true.
 * Teaching the lane this floor is a deliberate later widening, not an inference.
 *
 * DERIVED, not chosen. Claude Code's TUI is Ink, which wraps its own status
 * line at the terminal width before tmux ever stores the row. This tree cannot
 * measure which wrap call Claude Code's bundled Ink major actually makes, so
 * the derivation runs `wrap-ansi@9` (the exact major matters — see below)
 * TWICE over Claude Code's known status-line carriers at every width in
 * 40–220, once as `{ hard: false }` and once as `{ trim: false, hard: true }`
 * (Ink `<Text>`'s documented default for `wrap="wrap"`), and asks at which
 * widths a phrase is still on ONE line. Measured 2026-09-14: both option sets
 * agree on every carrier, so the floor below does not depend on which one
 * Claude Code's Ink uses. The widest carrier
 * (`✳ Procrastinating… (2h 14m 52s · ↑ 128.4k tokens · esc to interrupt)`)
 * needs 69 columns under both, and the widest `· <segment>` in the sample is
 * 37 — so 120 carries room for one whole extra segment (69 + 37 = 106) and
 * still leaves a 171-column desktop client measurable while every phone is
 * below it. The major version is load-bearing: under `wrap-ansi@10` the same
 * carriers measure 68 and 55 instead of 69 and 56 (ambiguous-width handling of
 * `✳` moved), so a derivation that does not pin the major is not reproducible.
 *
 * `ccd/ccd` carries the same number as a bash global, because bash cannot
 * import this file; `server/test/reader-min-cols.test.ts` holds the two equal.
 */
export const READER_MIN_COLS = 120;

/* ---------------------------------------------------------------------------
 * CENTRALISED UPDATE MANAGEMENT — the control plane's vocabularies and wire
 * (design 2026-09-20 §6, §8, §12; W2 plan Task 1).
 *
 * AT THE END OF THE FILE, deliberately, and not beside `BuildAgreement` where
 * the topic would put it: the manual cites this file BY LINE
 * (`lcRefusalWord`'s purge refusals), and `session-hook.test.ts`'s citation
 * audit reds on any line inserted above them — measured, a ten-line insert
 * after `BuildAgreement` reds two of its cases. An append moves no cited line.
 *
 * Every vocabulary below is ONE union, ONE runtime array checked against it
 * with `as const satisfies` (a member the union lacks is a compile error), and
 * ONE guard that casts the constant, never the input — `isRunState`'s idiom.
 * `server/test/update-states.test.ts` holds each array equal to its union in
 * the other direction and each guard equal to its array. SQL that needs a set
 * builds it from the array by `.join`; `single-definition.test.ts` refuses a
 * hand-typed SQL tuple of any of these words.
 * ------------------------------------------------------------------------- */

/** A release channel (decision 2): `dev` is every merge that changes what ships, `stable` a promotion
 *  of an existing release. No we-do-not-know member, on purpose: a channel
 *  token this build cannot name reads `null` (the ClaimState stance, §6) and
 *  the resolver resolves NOTHING for that node — never the fleet default,
 *  which would be fail-open. */
export type UpdateChannel = 'stable' | 'dev';
export const UPDATE_CHANNELS = ['stable', 'dev'] as const satisfies readonly UpdateChannel[];
/** Use THIS, never `UPDATE_CHANNELS.includes(x as UpdateChannel)` — `isRunState`'s rule. */
export function isUpdateChannel(v: unknown): v is UpdateChannel {
  return typeof v === 'string' && (UPDATE_CHANNELS as readonly string[]).includes(v);
}

/** A node's LEASE state (`nodes.updateState`, §6). `unknown` is the designated
 *  we-do-not-know member: never written by a settled path, it is what a token
 *  from a newer build reads as — and it counts as BUSY below. */
export type UpdateState = 'idle' | 'pending' | 'applying' | 'reverted' | 'failed' | 'unknown';
export const UPDATE_STATES = ['idle', 'pending', 'applying', 'reverted', 'failed', 'unknown'] as const satisfies
  readonly UpdateState[];
/** Use THIS, never `UPDATE_STATES.includes(x as UpdateState)` — `isRunState`'s rule. */
export function isUpdateState(v: unknown): v is UpdateState {
  return typeof v === 'string' && (UPDATE_STATES as readonly string[]).includes(v);
}
/** BUSY = a lease is held, or might be: nothing may be dispatched to the node.
 *  `unknown` is here for the reason `RunState`'s `unknown` is ACTIVE for the
 *  cap (`ACTIVE_RUN_STATES`): a node whose state cannot be read must not be
 *  dispatched to, and §10's deadline turns a stale `unknown` into `failed`.
 *  SETTLED = the complement; a dispatch acquires only from one of these.
 *  Every `UpdateState` is in exactly one list (`update-states.test.ts`). */
export const BUSY_UPDATE_STATES = ['pending', 'applying', 'unknown'] as const satisfies readonly UpdateState[];
export const SETTLED_UPDATE_STATES = ['idle', 'reverted', 'failed'] as const satisfies readonly UpdateState[];
export type BusyUpdateState = (typeof BUSY_UPDATE_STATES)[number];
export type SettledUpdateState = (typeof SETTLED_UPDATE_STATES)[number];

/** The phase a node's own updater REPORTS in `~/.ccrc/update.json` (§8). `unknown`
 *  is what a phase token outside this list reads as — distinct from a NULL
 *  `reportedPhase`, which means there is no report file at all. */
export type UpdatePhase = 'queued' | 'resolving' | 'fetching' | 'verifying' | 'backing-up' | 'installing'
  | 'restarting' | 'checking' | 'restoring' | 'done' | 'reverted' | 'failed' | 'unknown';
export const UPDATE_PHASES = [
  'queued', 'resolving', 'fetching', 'verifying', 'backing-up', 'installing',
  'restarting', 'checking', 'restoring', 'done', 'reverted', 'failed', 'unknown',
] as const satisfies readonly UpdatePhase[];
/** Use THIS, never `UPDATE_PHASES.includes(x as UpdatePhase)` — `isRunState`'s rule. */
export function isUpdatePhase(v: unknown): v is UpdatePhase {
  return typeof v === 'string' && (UPDATE_PHASES as readonly string[]).includes(v);
}
/** §8's phase table, first row: every phase here derives `updateState =
 *  'applying'`. The other four (`done`, `reverted`, `failed`, `unknown`) each
 *  have a row of their own and are deliberately NOT a list — each is decided
 *  by name. */
export const IN_FLIGHT_UPDATE_PHASES = [
  'queued', 'resolving', 'fetching', 'verifying', 'backing-up', 'installing',
  'restarting', 'checking', 'restoring',
] as const satisfies readonly UpdatePhase[];

/** Whether the node's completed-install marker names its stamp (§8, `~/.ccrc/installed`
 *  line 1). `unknown` = the stamp could not be read, so nothing can be compared. */
export type InstallState = 'complete' | 'incomplete' | 'unknown';
export const INSTALL_STATES = ['complete', 'incomplete', 'unknown'] as const satisfies readonly InstallState[];
/** Use THIS, never `INSTALL_STATES.includes(x as InstallState)` — `isRunState`'s rule. */
export function isInstallState(v: unknown): v is InstallState {
  return typeof v === 'string' && (INSTALL_STATES as readonly string[]).includes(v);
}

/** A MEASUREMENT of the node's marker line 2 (§8), and the only word on the
 *  wire ever spelled "verified" (§13) — `ReleaseWire.bundleListed` is a claim
 *  about a filename, not this. */
export type ProvenanceState = 'verified' | 'unverified' | 'unknown';
export const PROVENANCE_STATES = ['verified', 'unverified', 'unknown'] as const satisfies
  readonly ProvenanceState[];
/** Use THIS, never `PROVENANCE_STATES.includes(x as ProvenanceState)` — `isRunState`'s rule. */
export function isProvenanceState(v: unknown): v is ProvenanceState {
  return typeof v === 'string' && (PROVENANCE_STATES as readonly string[]).includes(v);
}

/** Unattended updating, per intent scope (§6 `update_intent.auto`). No
 *  we-do-not-know member: an out-of-vocabulary token READS as `off` — the
 *  direction in which nothing moves unattended. */
export type AutoMode = 'off' | 'stable' | 'channel';
export const AUTO_MODES = ['off', 'stable', 'channel'] as const satisfies readonly AutoMode[];
/** Use THIS, never `AUTO_MODES.includes(x as AutoMode)` — `isRunState`'s rule. */
export function isAutoMode(v: unknown): v is AutoMode {
  return typeof v === 'string' && (AUTO_MODES as readonly string[]).includes(v);
}

/** Which releases the operator is told about (§6 `update_intent.notify`, read
 *  by W3). An out-of-vocabulary token READS as `channel` — the operator hears
 *  of more, never of nothing. */
export type NotifyMode = 'channel' | 'stable' | 'off';
export const NOTIFY_MODES = ['channel', 'stable', 'off'] as const satisfies readonly NotifyMode[];
/** Use THIS, never `NOTIFY_MODES.includes(x as NotifyMode)` — `isRunState`'s rule. */
export function isNotifyMode(v: unknown): v is NotifyMode {
  return typeof v === 'string' && (NOTIFY_MODES as readonly string[]).includes(v);
}

/** What an operator request asks a node to do (§6 request columns; written by
 *  W4's `requestNode`). */
export type RequestKind = 'update' | 'rollback';
export const REQUEST_KINDS = ['update', 'rollback'] as const satisfies readonly RequestKind[];
/** Use THIS, never `REQUEST_KINDS.includes(x as RequestKind)` — `isRunState`'s rule. */
export function isRequestKind(v: unknown): v is RequestKind {
  return typeof v === 'string' && (REQUEST_KINDS as readonly string[]).includes(v);
}

/** How the read of a node's `~/.ccrc/build.json` went (§6 `nodes.stampRead`,
 *  §8). `ok` with a NULL `currentVersion` is an unversioned build (a
 *  `deploy.sh` push); `unreadable` is NEVER "unversioned" (D-1396's lesson at
 *  a new seam). A token outside the list reads `unreadable`.
 *
 *  ITS TWO FAILURE WORDS ARE `ReadFailure`'s (`shared/agent-protocol.ts`),
 *  widened by `ok` and `malformed`. The union predates this file's type-only
 *  `ReadFailure` import, which carries the box settings' failure words (D-6916;
 *  it is erased, and `peers-claims-l0.test.ts` pins the import list); it stays
 *  DERIVED from the array rather than restated beside it, and
 *  `update-states.test.ts` holds `Exclude<StampRead, 'ok' | 'malformed'>`
 *  EQUAL to `ReadFailure` at compile time: a third read-failure word added
 *  there is a type error here until this list names it too. */
export const STAMP_READS = ['ok', 'absent', 'unreadable', 'malformed'] as const;
export type StampRead = (typeof STAMP_READS)[number];
/** Use THIS, never `STAMP_READS.includes(x as StampRead)` — `isRunState`'s rule. */
export function isStampRead(v: unknown): v is StampRead {
  return typeof v === 'string' && (STAMP_READS as readonly string[]).includes(v);
}

/** A node's role (§6 `nodes.role`) and its guard live in the L0 sibling
 *  node-role.ts, so server/src/config.ts imports the guard without loading this
 *  ~10k-line file at runtime. Only the TYPE comes back here (D-3021: this file
 *  imports nothing at runtime); NODE_ROLES and isNodeRole are imported from
 *  node-role.ts itself. Eight lines, like the definition they replace, so line
 *  citations into this file (the manual's, the compaction card's) still hold. */
import type { NodeRole } from './node-role.js';
export type { NodeRole } from './node-role.js';

/** A node's OS, from `~/.ccrc/ccrc-caps` line 1 (`os linux|darwin`, §8).
 *  `unknown` = no caps file, or one that failed validation. */
export type NodeOs = 'linux' | 'darwin' | 'unknown';
export const NODE_OSES = ['linux', 'darwin', 'unknown'] as const satisfies readonly NodeOs[];
/** Use THIS, never `NODE_OSES.includes(x as NodeOs)` — `isRunState`'s rule. */
export function isNodeOs(v: unknown): v is NodeOs {
  return typeof v === 'string' && (NODE_OSES as readonly string[]).includes(v);
}

/** The canonical form of a version everywhere (decision 2): the TAG, `vX.Y.Z`.
 *  No flags — a `g` would make `.test` stateful through `lastIndex`. JS `$`
 *  without `m` matches only at the end of the input, so `'v0.0.9\n'` is
 *  refused. `deploy/release-main.sh`'s `SHAPE` is the bash twin, held equal
 *  by `update-states.test.ts`. */
export const RELEASE_TAG = /^v[0-9]+\.[0-9]+\.[0-9]+$/;

/**
 * The first release tag that carries coordinator-first Task 11a (`ccrc-api`'s
 * `runs open` sends `claimedByUuid`, D-5298) — ONE home. `POST /api/runs`
 * requires attribution once the fleet's build stamp is at or past it, or
 * agrees with this server's own (`fleetCarriesRunsAttribution`,
 * `server/src/fleetstate.ts`). Measured, not chosen: the oldest tag
 * `git tag --contains` names for 11a's merge commit (#508). A LABEL read off
 * the stamp's `version` (the stamp's own docstring: never the truth about the
 * code), which is why agreement is the other reading and a tagless dev build
 * relies on it alone.
 */
export const RUNS_ATTRIBUTION_SINCE = 'v0.0.239';
/** The ONE tag-shape guard: the routes, the resolver, the inventory's
 *  validators and the agent all call this, never the regex. */
export function isReleaseTag(v: unknown): v is string {
  return typeof v === 'string' && RELEASE_TAG.test(v);
}

/** One word of `~/.ccrc/ccrc-caps` or of `AgentReady.ops` (§8, decision 13) —
 *  pool-epoch's NAME grammar. */
export const CAP_WORD = /^[a-z][a-z0-9-]{0,31}$/;
export const MAX_CAP_WORDS = 32;
/** The ONE validator for a caps or ops word list. `null` = REFUSED: an element
 *  that is not a string matching `CAP_WORD`, more than `MAX_CAP_WORDS`
 *  elements, or not an array at all. `[]` = a valid EMPTY list. The two are
 *  kept apart here so a caller can say which it saw; §8's storage rule then
 *  writes both as `''` — one bad word drops the whole file, never just that
 *  word. */
export function validCapWords(words: readonly unknown[]): string[] | null {
  if (!Array.isArray(words) || words.length > MAX_CAP_WORDS) return null;
  const out: string[] = [];
  for (const w of words) {
    if (typeof w !== 'string' || !CAP_WORD.test(w)) return null;
    out.push(w);
  }
  return out;
}

/** Why the last catalogue poll did not land (§7). `http-<status>` carries the
 *  status the listing answered with. `redirect` (fix round 1, F9): the
 *  listing fetch sends `redirect: 'error'`, so a 3xx answers a thrown
 *  `TypeError` rather than a status — named on its own, never folded into
 *  the generic `no-egress` a network failure gets, because a redirect is a
 *  server telling this box to ask somewhere else, not silence. */
export type CatalogueErrorReason =
  'no-egress' | 'rate-limited' | `http-${number}` | 'malformed' | 'no-release-source' | 'redirect';

/** One node's refusal of one release, rolled up for DISPLAY (`node_release_refusals`).
 *  `by` is the refusing node's id. Never a predicate: eligibility reads the
 *  table for THIS node (decision 16), not this roll-up. */
export interface ReleaseRefusalWire { by: string; at: number }
/** One row of the release catalogue (§6 `releases`, §12). `channel` is `null`
 *  for a token this build cannot name (the ClaimState stance, §6). */
export interface ReleaseWire {
  tag: string; version: string; channel: UpdateChannel | null; publishedAt: number; commitSha: string | null;
  bundleListed: boolean; yanked: boolean;
  refused: ReleaseRefusalWire[];
  notes: string | null;
}
/** An operator request standing on a node (§6 request columns). */
export interface NodeRequestWire { tag: string; kind: RequestKind; at: number }
/** The node's own report, validated (§8). Times are epoch ms on the wire;
 *  `~/.ccrc/update.json` carries unix SECONDS, converted once by the reader. */
export interface NodeReportWire {
  phase: UpdatePhase; target: string | null; startedAt: number | null; updatedAt: number | null;
  detail: string | null;
  /** R37 (D-8386): the supervisor sweep's record, `update.json`'s `sweep` key (`isUpdateSweepWord`). ADDITIVE and
   *  OPTIONAL: absent is NOT MEASURED (no sweep ran on this report's path, an older node wrote it, or the key was
   *  malformed), never `ok` or a count of none. */
  sweep?: string;
}
/** R37 (D-8386): the first word of the record `ccrc update`'s supervisor sweep leaves in `update.json`'s `sweep` key
 *  (wave 17, D-5314, D-5315, D-5329; the manual "One update at a time"): `ok`, `down: <n>: <ids>`, `refused: <why>`,
 *  `unverified: relist`, `died: sweep` or the watchdog's `died: abandoned`. Spelled once, as a map, so a head added to
 *  the union with no key fails loudly. */
export type UpdateSweepHead = 'ok' | 'down' | 'refused' | 'unverified' | 'died';
const UPDATE_SWEEP_HEAD_MAP: Record<UpdateSweepHead, true> = { ok: true, down: true, refused: true, unverified: true, died: true };
/** The writer's cut (`_upd_json_str`'s 200 characters), the same bound as the report's detail. */
export const UPDATE_SWEEP_MAX = 200;
/** A sweep record this build can read: printable ASCII, at most `UPDATE_SWEEP_MAX`, and either `ok` alone or a known
 *  head, `: ` and at least one more printable character. Anything else is not a measurement. */
export function isUpdateSweepWord(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > UPDATE_SWEEP_MAX || !/^[\x20-\x7e]+$/.test(v)) return false;
  if (v === 'ok') return true;
  const m = /^([a-z]+): \S/.exec(v);
  return m !== null && m[1] !== 'ok' && Object.hasOwn(UPDATE_SWEEP_HEAD_MAP, m[1]!);
}
/** The lease (§6 lease columns). `target` outlives `state` returning to `idle`. */
export interface NodeUpdateWire { state: UpdateState; target: string | null; startedAt: number | null; detail: string | null }
/** Box settings view (D-6914, D-6916, D-7861): what `ccrc settings --write` records as `~/.ccrc/box-settings.json`, and the console's
 *  reading of it. Each vocabulary is spelled ONCE here as a named union with its `Record<..., true>` map (`SESSION_ROLE_MAP`'s idiom:
 *  a member added to the union with no key fails loudly, and the list below derives from the map). `server/test/box-settings-read.test.ts`
 *  holds the state, source and reader words, and the seven keys, equal in both directions to the literals `cmd_settings` in `ccd/ccrc`
 *  emits, since bash cannot import them. */
export type BoxSettingState = 'ok' | 'refused' | 'unmeasured';
const BOX_SETTING_STATE_MAP: Record<BoxSettingState, true> = { ok: true, refused: true, unmeasured: true };
export const BOX_SETTING_STATES: readonly BoxSettingState[] = Object.keys(BOX_SETTING_STATE_MAP) as BoxSettingState[];

/** Where a setting's value came from: `_ccrc_knob`'s `KNOB_FROM` words. `sized` is `~/.ccrc/sized.env`, the derived layer below
 *  `ccrc.env` and above the default (effortless install, spec 2026-12-05 §2.6). */
export type BoxSettingSource = 'environment' | 'file' | 'sized' | 'empty' | 'default';
const BOX_SETTING_SOURCE_MAP: Record<BoxSettingSource, true> = { environment: true, file: true, sized: true, empty: true, default: true };
export const BOX_SETTING_SOURCES: readonly BoxSettingSource[] = Object.keys(BOX_SETTING_SOURCE_MAP) as BoxSettingSource[];

/** Which environment the verb read: the timer's own run, or an interactive shell's (which can disagree with the card). */
export type BoxSettingsReader = 'timer' | 'shell';
const BOX_SETTINGS_READER_MAP: Record<BoxSettingsReader, true> = { timer: true, shell: true };
export const BOX_SETTINGS_READERS: readonly BoxSettingsReader[] = Object.keys(BOX_SETTINGS_READER_MAP) as BoxSettingsReader[];

/** Every way a node's settings can fail to be shown (spec 2026-10-25 §2.4). The list is closed: the console reads any other word as
 *  unrecognised, never as one of these. The file-read pair is `ReadFailure`'s, DERIVED, never respelled (`single-definition`'s "one
 *  absent/unreadable read vocabulary"). `unmeasured` is the server holding NO read of the node since it started (D-7874: "unmeasured
 *  is not unset", D-6365); `unreadable` is only a read that was tried and failed. */
export type BoxSettingsFailure = ReadFailure | 'not-supported' | 'caps-unmeasured' | 'too-large' | 'malformed' | 'clock-ahead' | 'unmeasured';
const BOX_SETTINGS_FAILURE_MAP: Record<BoxSettingsFailure, true> = {
  'not-supported': true, 'caps-unmeasured': true, absent: true, unreadable: true, 'too-large': true, malformed: true, 'clock-ahead': true,
  unmeasured: true,
};
export const BOX_SETTINGS_FAILURES: readonly BoxSettingsFailure[] = Object.keys(BOX_SETTINGS_FAILURE_MAP) as BoxSettingsFailure[];

/** The seven settings the snapshot lists, in the order the verb writes them (D-7861: the verb's own list, the first seven of
 *  `CCRC_SETTINGS`, not a walk of it). */
export const BOX_SETTINGS_KEYS = [
  'CCRC_BACKUP_KEEP', 'CCRC_BACKUP_DATA_KEEP', 'CCRC_VERSIONS_KEEP', 'CCRC_UPDATE_HEALTH_S', 'CCRC_UPDATE_DEADLINE_MS',
  'CCRC_RELEASE_BASE_URL', 'CCRC_MODELS_ADVANCE_BUDGET_S',
] as const;
export type BoxSettingKey = typeof BOX_SETTINGS_KEYS[number];

/** The box settings view's per-setting class table (spec 2026-10-25 5.1, D12, D16, D-7909). `value` shows what the act uses, `origin`
 *  the release base's scheme and host, `is-set` (the spec's `presence`, D12; `presence` is reserved for session presence, D-7921) only that a value is set, `omit` is never shown (the test box's own keys). Each union
 *  has its `Record<..., true>` map, the list derived from it. `server/test/box-settings-table.test.ts` holds this table, the value
 *  words, the envelope and the refusal words equal, in both directions, to `BOX_SETTINGS_TABLE` and its neighbours in `ccd/ccrc`. */
export type BoxSettingClass = 'value' | 'origin' | 'is-set' | 'omit';
const BOX_SETTING_CLASS_MAP: Record<BoxSettingClass, true> = { value: true, origin: true, 'is-set': true, omit: true };
export const BOX_SETTING_CLASSES: readonly BoxSettingClass[] = Object.keys(BOX_SETTING_CLASS_MAP) as BoxSettingClass[];

/** The card's families, in the card's order (the map's insertion order: the order each first appears in the table below). */
export type BoxSettingFamily = 'updates' | 'session-slice' | 'test-runs' | 'graph' | 'testbox' | 'keepalive' | 'usage-sweep' | 'carry-copies' | 'browser-tools' | 'memory-gate' | 'limit-rescue' | 'admin-merge';
const BOX_SETTING_FAMILY_MAP: Record<BoxSettingFamily, true> = {
  updates: true, 'session-slice': true, 'test-runs': true, graph: true, keepalive: true, 'usage-sweep': true, testbox: true, 'carry-copies': true,
  'browser-tools': true, 'memory-gate': true, 'limit-rescue': true, 'admin-merge': true,
};
export const BOX_SETTING_FAMILIES: readonly BoxSettingFamily[] = Object.keys(BOX_SETTING_FAMILY_MAP) as BoxSettingFamily[];

/** When a changed value takes effect: the next run, or the next update (the installer renders it). */
export type BoxSettingApplies = 'run' | 'update';
const BOX_SETTING_APPLIES_MAP: Record<BoxSettingApplies, true> = { run: true, update: true };
export const BOX_SETTING_APPLIES: readonly BoxSettingApplies[] = Object.keys(BOX_SETTING_APPLIES_MAP) as BoxSettingApplies[];

export interface BoxSettingSpec { cls: BoxSettingClass; family: BoxSettingFamily; roles: readonly NodeRole[]; applies: BoxSettingApplies }

/** All 98 of `CCRC_SETTINGS`, in its order. `roles` is the roles a setting is used on (bash `none` is `[]`, the omitted 28). */
export const BOX_SETTING_TABLE = {
  CCRC_BACKUP_KEEP: { cls: 'value', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_BACKUP_DATA_KEEP: { cls: 'value', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_VERSIONS_KEEP: { cls: 'value', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_UPDATE_HEALTH_S: { cls: 'value', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_UPDATE_DEADLINE_MS: { cls: 'value', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_RELEASE_BASE_URL: { cls: 'origin', family: 'updates', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_MODELS_ADVANCE_BUDGET_S: { cls: 'value', family: 'updates', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_SESSION_SLICE_MEMORY_MAX: { cls: 'value', family: 'session-slice', roles: ['fleet', 'both'], applies: 'update' },
  CCRC_SESSION_SLICE_SWAP_MAX: { cls: 'value', family: 'session-slice', roles: ['fleet', 'both'], applies: 'update' },
  // Effortless install wave 2: the per-session pane scope's limits, which `ccd/ccd-cap-scopes` applies on its timer.
  CCRC_PANE_SCOPE_MEMORY_HIGH: { cls: 'value', family: 'session-slice', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_PANE_SCOPE_MEMORY_MAX: { cls: 'value', family: 'session-slice', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_PANE_SCOPE_SWAP_MAX: { cls: 'value', family: 'session-slice', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_SLICE_MEMORY_MAX: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_SLICE_SWAP_MAX: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_SLICE_CPU_WEIGHT: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_SLICE_CPU_QUOTA: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_SLICE_IO_WEIGHT: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_HEAVY_SLOTS: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_WIDE_FILES: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TEST_PRESSURE_MAX: { cls: 'value', family: 'test-runs', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_STORE: { cls: 'is-set', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_SOURCE_REF: { cls: 'is-set', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_REPOS_EXCLUDE: { cls: 'is-set', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_REFRESH_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'update' },
  CCRC_GRAPH_FETCH_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_FULL_REBUILD_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_INCREMENTAL_MAX_FILES: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_FULL_FAIL_MAX: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_FAIL_BACKOFF_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_BUDGET: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'update' },
  CCRC_GRAPH_BUILD_TIMEOUT: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'update' },
  CCRC_GRAPH_SLOT_WAIT_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'update' },
  CCRC_GRAPH_BUILD_NICE: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_MAX_WORKERS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_MAX_SHRINK_PCT: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_KEEP_BUILDS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_BUILD_GRACE_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_MIGRATE_BUDGET: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_HOOKSTATE_FRESH_SECS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_GATE_MAX_DIFF_PCT: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_GATE_MAX_DENIALS: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_CARD_DIFF_LIST_MAX: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_GRAPH_PRESSURE_MAX: { cls: 'value', family: 'graph', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_KEEPALIVE_MODEL: { cls: 'is-set', family: 'keepalive', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_KEEPALIVE_PROMPT: { cls: 'is-set', family: 'keepalive', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_KEEPALIVE_FRESH: { cls: 'value', family: 'keepalive', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_USAGE_SWEEP_DAYS: { cls: 'value', family: 'usage-sweep', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_URL: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_TOKEN_FILE: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_GIT_URL_BASE: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_GIT_KEY: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_UNTRACKED_FILE_MAX: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_SNAPSHOT_MAX: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_STATUS_DEADLINE: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_RECONNECT_DEADLINE: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_LOST_RUN: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_QUEUE_LIMIT: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_QUEUE_WAIT: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_BUDGET: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_DENY_GLOBS: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_POLL: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_FALLBACK_INSTALL: { cls: 'value', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_TIMES: { cls: 'is-set', family: 'testbox', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_TESTBOX_RUNS: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_WORKERS: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RUN_TMPDIR: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RUN_MEMORY_MAX: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RUN_SWAP_MAX: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RUN_CPU_QUOTA: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_ROOT: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_REPOS: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_FETCH_EVERY: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RETENTION: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_PRISTINE_KEEP: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_PRISTINE_RETRY: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_REPORT_MAX: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_TOOLS_DIR: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_OS_MIRROR: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_EGRESS_ALLOW: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_PUSH_USER: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_ENV_FORWARD: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_RUN_USER_PREFIX: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_REGISTRY_PROXY: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_REGISTRY_UPSTREAM: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_TMPFS: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_LOG_TAIL: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_SESSION_RUNS: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_SERVICE_USER: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_LISTEN: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_SERVICE_TOKEN_FILE: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_UNIT_MAX: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  // D-8290: the live probes' three box keys.
  CCRC_TESTBOX_PROBE_CONFIG_DIR: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_PROBE_SOCKET: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_PROBES_PER_DAY: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_TESTBOX_REGISTRY_KEEP: { cls: 'omit', family: 'testbox', roles: [], applies: 'run' },
  CCRC_CARRY_COPY_WARN_BYTES: { cls: 'value', family: 'carry-copies', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_BROWSER_MCP_DEFAULT: { cls: 'value', family: 'browser-tools', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_BROWSER_MCP_SERVERS: { cls: 'is-set', family: 'browser-tools', roles: ['fleet', 'both'], applies: 'run' },
  // D-8122: the automatic wakes' memory gate (read by the server) and the update sweep's pacing (read by the fleet box).
  CCRC_WAKE_PRESSURE_GATE: { cls: 'value', family: 'memory-gate', roles: ['fleet', 'server', 'both'], applies: 'run' },
  CCRC_WAKE_HEADROOM_MIN_GIB: { cls: 'value', family: 'memory-gate', roles: ['server', 'both'], applies: 'run' },
  CCRC_SWEEP_BATCH: { cls: 'value', family: 'memory-gate', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_SWEEP_PRESSURE_WAIT_S: { cls: 'value', family: 'memory-gate', roles: ['fleet', 'both'], applies: 'run' },
  // D-8123: a lone rescue's random wait cap, and the minutes the fleet limit watchdog lets a limit sign stand (both read by ccd on the fleet box).
  CCRC_RESCUE_SOLO_JITTER_S: { cls: 'value', family: 'limit-rescue', roles: ['fleet', 'both'], applies: 'run' },
  CCRC_LIMIT_WATCHDOG_MIN: { cls: 'value', family: 'limit-rescue', roles: ['fleet', 'both'], applies: 'run' },
  // D-8124: the admin-merge door's fleet-wide switch (read by the fleet box's `ccd pr-admin-merge` at each call).
  CCRC_ADMIN_MERGE: { cls: 'value', family: 'admin-merge', roles: ['fleet', 'both'], applies: 'run' },
} as const satisfies Record<string, BoxSettingSpec>;
export type BoxSettingName = keyof typeof BOX_SETTING_TABLE;
/** The widened view every consumer reads, so `BOX_SETTING_SPECS[k].roles.includes('server')` compiles for every key (C18). */
export const BOX_SETTING_SPECS: Readonly<Record<BoxSettingName, BoxSettingSpec>> = BOX_SETTING_TABLE;
/** Version 2's row list and order: every name the table does not omit (69). */
export const BOX_SETTINGS_SHOWN: readonly BoxSettingName[] = (Object.keys(BOX_SETTING_TABLE) as BoxSettingName[]).filter((k) => BOX_SETTING_SPECS[k].cls !== 'omit');

/** The words a refused row's `why` is one of (D22): every sentence `_set_says` prints for the shown keys, de-duplicated. A list on
 *  `CCD_REFUSAL_TOKENS`' precedent (the members are sentences). */
export const BOX_SETTING_REFUSAL_WORDS = [
  '0, or a whole number with a K, M, G or T suffix',
  'a URL such as https://testbox.invalid',
  'a comma-separated list of MCP server names (letters, digits and . _ @ : -)',
  'a list of file name patterns',
  'a nice value from 0 to 19',
  'a number of seconds (digits only, at most 18)',
  'a positive whole number of milliseconds in canonical digits (at most 15, no lead zero)',
  'a ref name such as origin/HEAD',
  'a whole number from 0 (off) to 99',
  'a whole number from 0 to 999',
  'a whole number from 0 to 9999',
  'a whole number from 1 to 10000',
  'a whole number from 1 to 99',
  'a whole number from 1 to 999',
  'a whole number from 2 to 9999',
  'a whole number of GiB from 0 to 1024',
  'a whole number of bytes from 1 to 18 digits',
  'a whole number of minutes from 0 to 1440',
  'a whole number of seconds from 0 to 120',
  'a whole number of seconds from 0 to 3600',
  'a whole number of seconds from 0 to 9223372036854775807',
  'a whole number of seconds, 0 or more',
  'a whole number of seconds, 1 or more',
  'a whole number with a K, M or G suffix',
  'a whole number with a K, M, G or T suffix, or 1% to 100%',
  'a whole number with an optional K, M, G, T, P or E suffix, at least 1G and below 8E, or a whole percentage from 1% to 100%',
  'a whole number with an optional K, M, G, T, P or E suffix, at least 1M and below 8E, or 0',
  'a whole number with an s, m, h or d suffix',
  'a whole number, 0 or more',
  'a whole number, 1 or more',
  'a whole percentage from 0 to 100',
  'a whole percentage such as 400%',
  'an absolute path',
  'an absolute path, or one starting ~/, with no . or .. part',
  'install or refuse',
  'local or fail',
  'on or off',
  'space-separated repository keys (<name>-<8 hex digits>)',
  'warn, critical or off',
  'auto or off',
] as const;
export type BoxSettingRefusalWord = typeof BOX_SETTING_REFUSAL_WORDS[number];

/** The fixed words a setting's check admits beside the value shape, a key's own and no other's (D-7914). */
export const BOX_SETTING_VALUE_WORDS: Readonly<Partial<Record<BoxSettingName, readonly string[]>>> = {
  CCRC_TESTBOX_LOST_RUN: ['local', 'fail'], CCRC_TESTBOX_FALLBACK_INSTALL: ['install', 'refuse'],
  CCRC_BROWSER_MCP_DEFAULT: ['on', 'off'],
  CCRC_WAKE_PRESSURE_GATE: ['warn', 'critical', 'off'],
  CCRC_ADMIN_MERGE: ['auto', 'off'],
};
/** `CCRC_BROWSER_MCP_SERVERS`' default (D-8121): the two browser MCP servers' names as Claude Code names them
 *  (`plugin:<plugin>:<server key>`), measured from `claude -p`'s init event (2.1.318; the plans note of 2026-11-08). The
 *  second copy of ccd/ccrc's `_browser_mcp_servers_default`; `ccd-browser-spawn.test.ts` holds the two equal. */
export const BROWSER_MCP_SERVERS_DEFAULT = 'plugin:playwright:playwright,plugin:chrome-devtools-mcp:chrome-devtools';
/** D-8121: what a spawn's record (`$REG/<id>.browsermcp`) can say, as the server reads it (`FleetSession.browserMcp`). */
export type BrowserMcpApplied = 'on' | 'off' | 'unreadable';
const BROWSER_MCP_APPLIED_MAP: Record<BrowserMcpApplied, true> = { on: true, off: true, unreadable: true };
export const BROWSER_MCP_APPLIED: readonly BrowserMcpApplied[] = Object.keys(BROWSER_MCP_APPLIED_MAP) as BrowserMcpApplied[];
/** The cut of a recorded text, and the most an `ok` value may be; a refusal's `why` is cut at the second. */
export const BOX_SETTINGS_TEXT_MAX = 480;
export const BOX_SETTINGS_WHY_MAX = 240;
/** The envelope of an `ok` value and origin (D-7909), byte-equal to `BOX_SETTING_VALUE_SHAPE` and `BOX_SETTING_ORIGIN_SHAPE` in `ccd/ccrc`,
 *  written in the subset bash's `[[ =~ ]]` and a `RegExp` without the `u` flag read alike. An origin's `custom <host>` arm requires an http or https
 *  scheme (operator item 41, D-7923), so a scheme-less word cannot show. */
export const BOX_SETTING_VALUE_SHAPE = '^[0123456789]{1,32}([KMGTPE]|[smhd]|%)?$';
export const BOX_SETTING_ORIGIN_SHAPE = '^(default|custom|custom ([Hh][Tt][Tt][Pp][Ss]?://)(\\[[0123456789ABCDEFabcdef:.]+\\]|[ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._~-]+)(:[0123456789]{1,5})?)$';

/** One version-1 setting as the server serves it (D-7911, D-7912). The box's file carries `value` on a refused row too; the server drops it
 *  and the box's `why`, so no console is sent a refused value. `why` is display text only: nothing branches on it. */
export type BoxSettingRowV1 =
  | { key: BoxSettingKey; state: 'ok'; value: string; from: BoxSettingSource }
  | { key: BoxSettingKey; state: 'refused'; from: BoxSettingSource; why: string }
  | { key: BoxSettingKey; state: 'unmeasured'; why: string };
/** What the server says in place of a version-1 refused row's own value and sentence (D-7911): this build's own words, naming no value. */
export const BOX_SETTINGS_V1_REFUSED_WHY = 'refused by its check; this box\'s build words the refusal with the value, so it is not shown here until the box is updated';
/** What the server says for a version-1 `ok` row whose value or origin is outside the envelope (D-7911, review L4). */
export const BOX_SETTINGS_V1_UNFIT_WHY = 'recorded by an older ccrc in a form this view does not show';
/** One version-2 setting (D-7913), by display class: only an `ok` row of class `value` or `origin` carries a `value`; an `is-set` row is the
 *  second arm, told apart by `'value' in row`, and the parse admits an `ok` row without `value` only for an is-set-class key, so the absence
 *  has one meaning. A refused row's `why` is one of the closed refusal words, never the value. */
export type BoxSettingRowV2 =
  | { key: BoxSettingName; state: 'ok'; value: string; from: BoxSettingSource }
  | { key: BoxSettingName; state: 'ok'; from: BoxSettingSource }
  | { key: BoxSettingName; state: 'refused'; from: BoxSettingSource; why: BoxSettingRefusalWord }
  | { key: BoxSettingName; state: 'unmeasured'; why: string };
/** What a node's document holds: the box's own version, never converted by the server. */
export type BoxSettingRow = BoxSettingRowV1 | BoxSettingRowV2;
/** The backups line and the disk line: measured, or why not. */
export type BoxSettingsBackups = { state: 'ok'; kept: number; withData: number; bytes: number } | { state: 'unmeasured'; why: string };
export type BoxSettingsDisk = { state: 'ok'; availBytes: number; sizeBytes: number } | { state: 'unmeasured'; why: string };
/** `~/.ccrc/box-settings.json`, version 1 (`cmd_settings`). Every string is printable ASCII, at most 512 characters; every number a
 *  non-negative safe integer. */
export interface BoxSettingsDocV1 {
  v: 1; at: number; reader: BoxSettingsReader; settings: BoxSettingRowV1[];
  deadline: { plainMs: number; minMs: number; maxMs: number };
  backups: BoxSettingsBackups; disk: BoxSettingsDisk;
}
/** Version 2: the 61 shown names by display class, the same top-level keys. */
export interface BoxSettingsDocV2 {
  v: 2; at: number; reader: BoxSettingsReader; settings: BoxSettingRowV2[];
  deadline: { plainMs: number; minMs: number; maxMs: number };
  backups: BoxSettingsBackups; disk: BoxSettingsDisk;
}
export type BoxSettingsDoc = BoxSettingsDocV1 | BoxSettingsDocV2;
/** `NodeWire.settings`: the document with its age at the request's clock, or the word for why none is shown. */
export type BoxSettingsRead =
  | { state: 'ok'; doc: BoxSettingsDoc; ageS: number; stale: boolean }
  | { state: BoxSettingsFailure };

/** One node of the inventory (§6 `nodes`, §12). `agentOps` NULL = no agent by
 *  construction (the server's own row); `[]` = an agent too old to say.
 *  `floorRead`/`previousRead` (fix round 2, R4): the STORED read-state
 *  (`TagFileRead`) beside `highestVersion`/`previousVersion` — additive and
 *  OPTIONAL so an older fixture or consumer that never set them still
 *  type-checks. `toNodeWire` (`server/src/update/routes.ts`) always sends
 *  both for a build that has them; a reader on an OLDER wire, or ANY reader
 *  that never checks, sees `undefined` and MUST treat that as "not reported
 *  by this build" — never as `'measured'` and never as evidence the floor
 *  was never measured either. Absence here is silence, not a value: it is
 *  the same shape `agentOps` already uses (NULL/undefined ≠ a real answer).
 *  Without this pair a `null` `highestVersion` is ambiguous on the wire
 *  between "no floor, unconstrained" (`floorRead: 'absent'`) and "floor never
 *  measured, nothing resolves" (`floorRead: 'unmeasured'`) — the same
 *  distinction D-3213 drew in the store and the resolver, now carried one
 *  seam further out. No PWA reader exists yet (W2 ships no PWA change); the
 *  first one W3 adds must read this field, never re-derive the distinction
 *  from `highestVersion` alone. No `FLEET_PROTO` bump — additive, absence
 *  permits. */
export interface NodeWire {
  nodeId: string; role: NodeRole | null; label: string; os: NodeOs;
  current: BuildInfo | null; stampRead: StampRead; installState: InstallState; provenance: ProvenanceState;
  caps: string[]; agentOps: string[] | null; highestVersion: string | null; previousVersion: string | null;
  floorRead?: TagFileRead; previousRead?: TagFileRead;
  measuredAt: number | null; reachable: boolean; unreachableSince: number | null;
  channel: UpdateChannel | null; desiredTag: string | null; resolveDetail: string | null;
  request: NodeRequestWire | null;
  report: NodeReportWire | null;
  update: NodeUpdateWire;
  /** The node's box settings as the box reported them (D-6916). ADDITIVE and OPTIONAL: an older server omits it, and so does one
   *  with no watcher; the field's one reader on the console tells that from every word of `BoxSettingsRead`. */
  settings?: BoxSettingsRead;
}
/** One intent row (§6 `update_intent`); `scope` is `FLEET_SCOPE` or a node id. */
export interface UpdateIntentWire {
  scope: string; channel: UpdateChannel | null; pinnedTag: string | null; auto: AutoMode; notify: NotifyMode;
  setAt: number; setBy: string;
}
/** The fleet-default intent scope (§6 `update_intent.scope`, the migration's
 *  seed row). Declared HERE and nowhere else: the store (`coord/store.ts`) and
 *  the L1 resolver (`update/resolve.ts`, which may import only `shared/`) both
 *  import it, so the scope the store writes and the scope the resolver falls
 *  back to cannot be two spellings. */
export const FLEET_SCOPE = '*';
/** The poller's own state (§7). `{lastOkAt: null, lastError: null}` = never
 *  checked since this process started — never "up to date". */
export interface CatalogueState { lastOkAt: number | null; lastError: { at: number; reason: string } | null }
/** The GitHub owner/repo the catalogue lists releases from (D-5549) — the pair
 *  the server's release source READ (`server/src/config.ts`), sent so the PWA
 *  can link a release note's `#NNN` to that repo's pull request from the
 *  number alone. No TS root spells the org (`single-definition.test.ts`), so
 *  this is the only way a client learns it. */
export interface ReleaseSourceWire { owner: string; repo: string }
/** `GET /api/updates` (§12). `source` is ADDITIVE (D-5549): absent from an
 *  older server and from one with no usable release source, and the PWA then
 *  shows a `#NNN` as plain text — never a guessed link. */
export interface UpdatesView {
  catalogue: CatalogueState; releases: ReleaseWire[]; nodes: NodeWire[]; intent: UpdateIntentWire[]; boxToken?: BoxTokenView;
  source?: ReleaseSourceWire;
  /** How many releases the catalogue holds, which the wire window (`releases`) may send fewer of. */
  releasesTotal?: number;
}

/** Every refusal word an update route answers with (§12). */
export type UpdateRouteError =
  | 'unauthenticated' | 'not-configured' | 'bad-tag' | 'bad-request' | 'unknown-scope' | 'unknown-node'
  | 'superseded' | 'busy' | 'auto-needs-rollback-gate' | 'rate-limited' | 'no-channel'
  | 'journal-unreadable' | 'journal-unwritable'
  | Exclude<DispatchRefusal, 'no-update-gate' | 'waiting-for-fleet'> | 'no-previous' | 'no-desired';   // wave 5: the moves' 409s (spec §12)
export interface UpdateRouteRefusal {
  ok: false; error: UpdateRouteError;
  field?: string; nodes?: string[]; detail?: string; retryAfterS?: number;
  verdict?: AuthVerdict;   // the 401 only — the gate-shaped verdict the PWA's login screen reads (`GET /api/pools/epoch`'s body)
}
export interface IntentWriteAnswer { ok: true; intent: UpdateIntentWire; epoch: number }
export interface AckAnswer { ok: true; node: NodeWire }

/** Design 2026-09-20 §6 (W2) — the TENTH refusal vocabulary
 *  `mail-routes.test.ts`'s kebab-token scanner checks together and never
 *  merges into a sibling, on the standing rule `SET_ACCOUNT_POOLS_REFUSE_CODES`
 *  states (far above — this block sits at the END of the file with the rest
 *  of the update control plane's L0, so no line the manual cites by number moves;
 *  D-3188, D-3192): the update control plane's `CoordStore` writers
 *  (`server/src/coord/store.ts`) refuse synchronously to an in-process caller
 *  — the catalogue poller, the inventory sweep, a route — and nothing is
 *  recorded or replayed. Store-local words: an update route that answers one
 *  maps it onto `UpdateRouteError` (above) before any client sees it. ONE array
 *  for the whole update store, appended to by each task that adds a writer
 *  (W2 Tasks 4, 5 and 6 — no second store vocabulary beside it), so the
 *  scanner admits a later member through the same guard and still rejects a typo.
 *
 *    bad-tag       — a tag that fails `isReleaseTag`, the one tag-shape guard.
 *    duplicate-tag — one listing named a tag twice; the whole listing is refused.
 *    bad-row       — a listed row the table cannot store: a channel outside
 *                    `UpdateChannel`, a non-integer `publishedAt`, an empty
 *                    (never `null`, D-3216) `tarballUrl`. Refused before the
 *                    transaction opens.
 *    empty-listing — `[]` while releases are known: a transient answer must
 *                    not yank the catalogue.
 *    unknown-node  — no `nodes` row carries this id.
 *    bad-node-id   — a node id that is not the lowercase uuid `_inst_node_id`
 *                    mints (`NODE_ID_RE`, store.ts); `rekeyNode` refuses it.
 *    label-key-taken — `markUnreachable` found no live row for the label and
 *                    could not write the label-keyed placeholder: a row
 *                    already holds that key.
 *    not-busy      — `releaseLease`, `noteLeaseDetail` on a settled row: there
 *                    is no lease (for the note, a report or the deadline
 *                    settled it first, and its verdict is not the
 *                    dispatcher's to overwrite).
 *    stale-report  — the identity guard refused: `releaseLease`/`settleNode`'s
 *                    row no longer holds the `updateStartedAt` the caller read
 *                    (the lease moved on), or `noteLeaseDetail`'s row holds a
 *                    newer lease than the one the caller acquired (D-3413).
 *                    Freshness is change plus the lease's tag, never a clock
 *                    (D-3405).
 *    empty-patch   — `setIntent`'s patch names none of channel/pinnedTag/
 *                    auto/notify.
 *    bad-field     — a named patch field's value is outside its vocabulary
 *                    (`pinnedTag` must be null or pass `isReleaseTag`).
 *    unknown-scope — the intent scope is neither `FLEET_SCOPE` nor a live
 *                    `nodes` row keyed by a measured node-id (`NODE_ID_RE`):
 *                    a label-keyed row is refused, because `rekeyNode` never
 *                    carries an intent row to the UUID.
 *    no-channel    — the merge base's channel reads null (a token this build
 *                    does not know) and the patch names none; the fleet
 *                    default is never substituted — fail-open.
 *    journal-unreadable — `UpdateIntentLog.maxEpoch()` threw; nothing written.
 *    journal-unwritable — `UpdateIntentLog.append()` threw; the transaction
 *                    rolled back.
 *    single-not-one — `applyReleaseListing` under `'single'` coverage was
 *                    handed a listing whose length is not exactly 1 (fix
 *                    round 1, review round 2): the coverage name is a
 *                    promise about its own argument, not just about what
 *                    happens next.
 *    withdrawn-not-empty — `applyReleaseListing` under `'withdrawn'` coverage
 *                    (fix round 1, item 5, ruling A) was handed a non-empty
 *                    listing: that coverage names ONE existing tag to yank
 *                    through `withdrawTag`, never a row to upsert.
 *    unknown-release — `markReleaseNotified` (W3): no catalogue row carries
 *                    the tag; nothing is written.
 *    already-notified — `markReleaseNotified` (W3): the tag's `notifiedAt` is
 *                    already set. The first mark stands, and the caller
 *                    sends nothing (design §13: one push per tag).
 *    bad-kind      — `requestNode`/`dispatchNode` (programme wave 5): a kind
 *                    outside `REQUEST_KINDS`; decided before any SQL.
 *    no-request    — `dispatchNode`: a rollback with no matching operator
 *                    rollback request — a move down is never automatic
 *                    (design decision 8). Nothing is written.
 *    not-idle      — `noteDispatchRefusal`: the row is not `idle`. A
 *                    `failed`/`reverted` row's detail is the verdict the halt
 *                    reads and a busy row's is its lease's; nothing is written.
 *    no-lease-to-hand — `handOffLease` (D-3412): the donor is not a BUSY row
 *                    of the heir's label retired TOWARD the heir (absent,
 *                    live, settled, retired toward another node, or another
 *                    box's row); nothing is written. */
export const UPDATE_STORE_REFUSE_CODES = [
  'bad-tag', 'duplicate-tag', 'bad-row', 'empty-listing', 'unknown-node',
  'bad-node-id', 'label-key-taken', 'not-busy', 'stale-report',
  'empty-patch', 'bad-field', 'unknown-scope', 'no-channel', 'journal-unreadable', 'journal-unwritable',
  'single-not-one', 'withdrawn-not-empty',
  'unknown-release', 'already-notified',
  'bad-kind', 'no-request', 'not-idle', 'no-lease-to-hand',
] as const;
export type UpdateStoreRefuseCode = (typeof UPDATE_STORE_REFUSE_CODES)[number];
export function isUpdateStoreRefuseCode(v: unknown): v is UpdateStoreRefuseCode {
  return typeof v === 'string' && (UPDATE_STORE_REFUSE_CODES as readonly string[]).includes(v);
}

/** C5 (final fix wave): the single declaration of "unix SECONDS stay below
 *  this until the year 5138; a 13-digit ms value never does" — was
 *  `server/src/update/resolve.ts`'s `MAX_UNIX_S` and
 *  `server/src/update/inventory.ts`'s `REPORT_TIME_MAX_S`, two copies of the
 *  same bound (the L1 resolver's own comment said it was "restated because
 *  this L1 file may not import an L3 one" — but both are free to import this
 *  L0 file). Both now import this one constant; neither declares its own. */
export const UNIX_SECONDS_MAX = 99_999_999_999;

/** How a floor/previous tag-file column's STORED value was arrived at (§8,
 *  D-3213, corrected by fix round 1's own review): `measured` = the stored
 *  tag was measured, this sweep or carried forward; `absent` = the stored
 *  NULL was measured absent or garbled, this sweep or carried — §9's "a NULL
 *  floor is unconstrained" governs it exactly as before, carried or not;
 *  `unmeasured` = NOTHING has EVER been measured for this row, so the stored
 *  value is always NULL here too. On an unreadable/too-large/deadline read
 *  the row's own previous (value, state) PAIR carries forward unchanged, and
 *  only a row with no prior measurement reads `unmeasured`, which resolves
 *  NOTHING, never the `currentVersion` an absent floor would license. A
 *  token outside the list reads `unmeasured`. */
export const TAG_FILE_READS = ['measured', 'absent', 'unmeasured'] as const;
export type TagFileRead = (typeof TAG_FILE_READS)[number];
/** Use THIS, never `TAG_FILE_READS.includes(x as TagFileRead)` — `isRunState`'s rule. */
export function isTagFileRead(v: unknown): v is TagFileRead {
  return typeof v === 'string' && (TAG_FILE_READS as readonly string[]).includes(v);
}

/** The ccrc-caps word a node must list before `auto ≠ off` may reach it (design 2026-09-20 §9; written by the
 *  node's install spine, programme wave 4). Declared HERE, in L0, since programme wave 3
 *  (D-3305): the resolver's `autoGateBlockers` (the intent route's advisory 409) and the
 *  settings screen, which disables its auto-install control before a tap (D-3297), read
 *  one word. `server/src/update/resolve.ts` re-exports it, so W2's importers keep their path. */
export const UPDATE_GATE_CAP = 'update-gate';

/**
 * `FleetSession.releasedFrom` — the run a WORKSPACE was released from (workspace lifecycle spec §5.1), which is
 * what puts its row in its card's `Released (N)` fold. The server writes it once, in `assembleFleet`'s row
 * literal, from the pure `releasedFrom` decision (`server/src/coord/released.ts`); nothing else computes it.
 *
 * Non-null only when the row is a workspace, carries no hold, is not archived, its NEWEST run as `sessionId` is
 * terminal, no non-terminal run names it as `sessionId`, and no non-terminal run names it as `claimedBy` (a former
 * worker that now coordinates is not released).
 *
 * `null` collapses THREE conditions, deliberately: not released; this server did not decide (an older peer, or a
 * snapshot from a build predating the field); and this server could not decide (its `coord.db` read failed this
 * tick, or the newest run carried no readable close time). A reader does the identical thing with all three —
 * the row renders where it always did — and none may branch on which it was: that distinction is not on the
 * wire. `boardProject` makes the same trade for the same reason.
 *
 * The wire word is not "released": `released` already names an `AskState` and a `ClaimState` with other
 * meanings, so the word appears only as the fold's label.
 *
 *   - `runId`, `program`, `claimedBy`, `closedAt` — the newest run's own columns; `closedAt` is epoch MS.
 *   - `programTitle` — `programs.title`, `null` only if the programme row could not be joined.
 *   - `child` — the registry's #166 child reading (`FleetSession.child`) is `child` or `unreadable`. An
 *     unreadable marker reads as a child, the direction that defers: "Archive all" skips children, which leave
 *     through #166's own reclamation.
 *
 * ADDITIVE; `FLEET_PROTO` is not bumped. The LIVE `fleet` frame is CAST, not revived (`pwa/src/stores/fleet.ts`'s
 * `asFleetMsg`), so a row from an older server has no key at all — read it ONLY through `releasedFromOf`.
 */
export interface ReleasedFrom {
  readonly runId: number;
  readonly program: string;
  readonly programTitle: string | null;
  readonly claimedBy: string | null;
  readonly closedAt: number;
  readonly child: boolean;
}

/** THE ONE READER of `FleetSession.releasedFrom`. `undefined` (a live frame from a server predating the field)
 *  reads exactly as `null`. */
export function releasedFromOf(s: FleetSession): ReleasedFrom | null {
  return s.releasedFrom ?? null;
}

/** `FleetSession.releasedFrom`'s persistence contract: absent or null → `null`. A present value this build cannot
 *  read ALSO revives as `null`, rather than rejecting the whole session the way `child` does — here the
 *  degrade is the safe direction, since `null` leaves the row at the top level of its card, where it rendered
 *  before this field existed. */
function reviveReleasedFrom(o: RawObj, k: string): ReleasedFrom | null {
  const v = o[k];
  if (v === undefined || v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const { runId, program, programTitle, claimedBy, closedAt, child } = v as RawObj;
  if (!isPositiveDecimalSafeInteger(runId) || typeof program !== 'string') return null;
  if ((programTitle !== null && typeof programTitle !== 'string') || (claimedBy !== null && typeof claimedBy !== 'string')) return null;
  if (!isPositiveDecimalSafeInteger(closedAt) || typeof child !== 'boolean') return null;
  return { runId, program, programTitle, claimedBy, closedAt, child };
}

/**
 * `FleetSession.run` and `FleetSession.openRun` — the newest run that names this INCARNATION of the session, in ANY state (consolidation spec §3 K10,
 * ARCH-61, GitHub #796). The server computes it once per assembly, in `assembleFleet`, through `bindingOf`
 * (`server/src/coord/runBinding.ts`); nothing else decides which run is a session's. A recycled workspace name does not
 * inherit a run opened for the occupant before it (#746, D6 of D-5920). The OPEN run is the other named query and its own
 * field, `FleetSession.openRun`: the newest bound run whose `state` is outside `TERMINAL_RUN_STATES` (a state this build
 * cannot name counts as open). It differs from `run` when a newer run has closed while an older one is still open, so a
 * reader that wants the open one reads `openRun` and never walks the runs frame to find it.
 *
 *   - `id`, `state`, `claimedBy` — the run's own columns; `claimedBy` is `null` for an ownerless run.
 *
 * `null` collapses THREE conditions, deliberately, as `releasedFrom` does: no run binds this incarnation; this server did not
 * decide (an older peer, or a snapshot from a build predating the field); and it could not decide (its `coord.db` read
 * failed this tick, which warns). A reader does the identical thing with all three, and none may branch on which.
 *
 * ADDITIVE; `FLEET_PROTO` is not bumped. The LIVE `fleet` frame is CAST, not revived, so a row from an older server has no
 * key at all: read it ONLY through `sessionRunOf`.
 */
export interface SessionRun {
  readonly id: number;
  readonly state: RunState;
  readonly claimedBy: string | null;
}

/** THE ONE READER of `FleetSession.run` and `FleetSession.openRun`. `undefined` (a live frame from a server predating the
 *  field) reads as `null`. */
export function sessionRunOf(s: { readonly run?: SessionRun | null; readonly openRun?: SessionRun | null }, which: 'newest' | 'open' = 'newest'): SessionRun | null {
  return (which === 'open' ? s.openRun : s.run) ?? null;
}

/** THE ONE READER of `RunSummary.childIds`. `undefined` (an emitter that does not compute it, or a server predating the
 *  field) reads as `[]`: absence permits, and a renderer nests nothing under a run it was not told had children. */
export function childIdsOf(run: { readonly childIds?: readonly number[] }): readonly number[] {
  return run.childIds ?? [];
}

/** `FleetSession.run`'s persistence contract: null → `null` (an absent key is not revived at all, above). A present value this build cannot read ALSO revives as
 *  `null`, as `releasedFrom` does: the degrade leaves the row where it rendered before this field existed. */
function reviveSessionRun(o: RawObj, k: string): SessionRun | null {
  const v = o[k];
  if (v === undefined || v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const { id, state, claimedBy } = v as RawObj;
  if (!isPositiveDecimalSafeInteger(id) || typeof state !== 'string' || !isRunState(state) || (claimedBy !== null && typeof claimedBy !== 'string')) return null;
  return { id, state, claimedBy };
}

/** What a `~/.ccrc/update.json` text says about a run IN FLIGHT (design
 *  2026-09-20 §10). Two callers ask it: the agent's `update` op, before it spawns
 *  (D-3371), and the server-role local spawn
 *  (programme wave 5 Task 5). The inventory NEVER asks it: `reportFrom`
 *  (`server/src/update/inventory.ts`) is that reader, and it answers a different
 *  question — the five report columns, with `unknown` for garbage. This one
 *  answers only "is a run in flight right now". So garbage is `null` here, not
 *  busy, and the node's own lock decides instead (the `--detach` parent's
 *  `_upd_lock_probe`, then the run's `_upd_lock`). `startedAtS` stays in
 *  SECONDS (ruling R1) because it is shown, never compared. */
export interface InFlightReport { phase: UpdatePhase; target: string | null; startedAtS: number | null; pid: number | null }
/** Non-null iff `text` is ONE JSON object whose `phase` is in
 *  `IN_FLIGHT_UPDATE_PHASES`. Fields are read BY NAME and every other key is
 *  ignored (ruling R2: any key this reader does not name). `target` passes
 *  through `isReleaseTag`, else `null`. `startedAt` must be a positive safe
 *  integer ≤ `UNIX_SECONDS_MAX` (W2's one declaration, above in this file), else `null`, and the report is still kept.
 *  `pid` (D-3411) is the WRITER's own pid — wave 4 stamps every in-flight write with the process that wrote it —
 *  and is a positive safe integer or `null`, never 0 or a negative number: `kill(2)` reads those as a process
 *  group, so a pid this reader admitted as such would ask about the wrong thing. A report whose pid is `null`
 *  is kept (its writer is unmeasurable, which is not dead). */
export function inFlightReport(text: string): InFlightReport | null {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const doc = parsed as Record<string, unknown>;
  const phase = doc.phase;
  if (!isUpdatePhase(phase) || !(IN_FLIGHT_UPDATE_PHASES as readonly UpdatePhase[]).includes(phase)) return null;
  const started = doc.startedAt;
  return {
    phase,
    target: isReleaseTag(doc.target) ? doc.target : null,
    startedAtS: typeof started === 'number' && Number.isSafeInteger(started) && started > 0 && started <= UNIX_SECONDS_MAX
      ? started : null,
    pid: typeof doc.pid === 'number' && Number.isSafeInteger(doc.pid) && doc.pid > 0 ? doc.pid : null,
  };
}

/* ---------------------------------------------------------------------------
 * THE DISPATCHER'S VOCABULARY AND ORDER (design 2026-09-20 §9/§10; programme
 * wave 5, Task 4). Still inside the end-of-file update block (D-3188, ruling
 * R13): appended, so no line the manual or the session-hook audit cites moves.
 * `server/src/update/dispatch.ts` (L1) decides with these; the update routes
 * answer with the words; the PWA's move planner sorts with the comparator —
 * one spelling of each, which `single-definition.test.ts` holds.
 * ------------------------------------------------------------------------- */

/** Why the dispatcher did not move a node it considered (spec §9/§10). EVERY word is NON-halting: it is noted
 *  in `updateDetail` on an `idle` row (D-3375) and a standing request stays standing
 *  (decision 7). The routes answer every word but `no-update-gate` (auto only — a route writes a request, never
 *  auto) and `waiting-for-fleet` (the order, not a refusal of this node) as a single-node `409`. */
export const DISPATCH_REFUSALS = [
  'unknown-tag', 'not-newer', 'refused-by-node', 'stamp-unread', 'floor-unread', 'no-detach-cap',
  'no-update-gate', 'no-rollback-cap', 'agent-predates-update-op', 'halted', 'waiting-for-fleet', 'no-bundle',
] as const;
export type DispatchRefusal = (typeof DISPATCH_REFUSALS)[number];
/** Use THIS, never `DISPATCH_REFUSALS.includes(x as DispatchRefusal)` — `isRunState`'s rule. */
export function isDispatchRefusal(v: unknown): v is DispatchRefusal {
  return typeof v === 'string' && (DISPATCH_REFUSALS as readonly string[]).includes(v);
}

/** THE dispatch order's one spelling (spec §10's standing order: the server reads what the fleet host's hook
 *  writes, and the agent caches `ccd caps` at boot). `fleet` 0; `server` and `both` 1 — the box the server
 *  process runs on; `null`, a role token this build cannot name, 2 — last, so an unnamed row never jumps the
 *  fleet. */
export function dispatchRank(role: NodeRole | null): 0 | 1 | 2 {
  if (role === 'fleet') return 0;
  if (role === 'server' || role === 'both') return 1;
  return 2;
}

/** `dispatchRank`, then `label`, then `nodeId`, the last two by UTF-16 code unit — never `localeCompare`, whose
 *  answer follows the box's locale. The server's `planDispatch` and the PWA's `planMove` both sort with this, so
 *  a confirm sheet names the nodes in the order the dispatcher will move them. */
export function compareDispatchOrder(a: { role: NodeRole | null; label: string; nodeId: string }, b: { role: NodeRole | null; label: string; nodeId: string }): number {
  const rank = dispatchRank(a.role) - dispatchRank(b.role);
  if (rank !== 0) return rank;
  if (a.label !== b.label) return a.label < b.label ? -1 : 1;
  if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
  return 0;
}

/** `POST /api/updates/apply` (design 2026-09-20 §12, update-management wave 5). Exactly one of `nodeId` / `all`;
 *  `tag` absent = each named node's resolved `desiredTag`. */
export type ApplyUpdateBody = ({ nodeId: string } | { all: true }) & { tag?: string };
/** `POST /api/updates/rollback` (§12). `to` absent = the node's measured `previousVersion`. */
export interface RollbackUpdateBody { nodeId: string; to?: string }
/** Why `{all: true}` wrote no request for a live node (D-3385, D-3401):
 *  the dispatcher's own per-node refusal with the fleet's halt set aside (an update move is never asked for the
 *  rollback cap, and never `no-update-gate` — that is auto's), or no tag to move it to. Every refusal word but
 *  `not-newer` is also noted in that node's `updateDetail` (§12), which is where the inventory shows it (a busy
 *  row's refusal is not noted: its detail is its lease's). A node whose OWN lease is already busy is no longer
 *  skipped `busy` (D-7678, replacing D-3406): `settleNode` keeps a request written beside a running lease for another
 *  tag, so the request is written and the node is listed in the answer's `queued`. `busy` stays in this union for
 *  an older server's answer; the single-node route still answers `409 busy` for a busy named node.
 *
 *  Two more words a row's OWN state can answer with (D-3408): a row that is ITSELF halting
 *  (`isHalting`, a `failed`/`reverted` row that is not a provenance verdict) is skipped `halted` before its move
 *  is even asked — the only door out of a halt is `ack`, which clears the request columns, so a request written
 *  beside a halting row's own verdict would be silently erased the same way a busy row's would; its detail is
 *  already the verdict, so nothing is noted either. And once any live FLEET-role row was skipped this call for
 *  its own busy lease or its own halt, every non-fleet row is skipped `waiting-for-fleet` rather than requested —
 *  a fleet-first move the operator's tap could not reach must not let the server move ahead of it, and a
 *  server-role row's own halt does not trigger this (only a fleet-role row's own busy/halted does). */
export type MoveSkipWhy = Exclude<DispatchRefusal, 'no-update-gate' | 'no-rollback-cap' | 'no-bundle'> | 'no-desired' | 'busy';
export interface MoveSkip { nodeId: string; why: MoveSkipWhy }
/** §12's `202 {requested}`, plus `skipped`. `requested` is in dispatch order (`compareDispatchOrder`); a single-node
 *  move answers `requested: [nodeId]` and `skipped: []`. A request, not a dispatch: the row shows it as
 *  `request: {tag, kind, at}` until convergence or `ack` clears it. `queued` (D-7678; present only when non-empty,
 *  so an older reader's shape is unchanged) names the requested nodes whose OWN lease was still running when the
 *  request was written: theirs waits beside that move and runs after it settles (`settleNode` keeps it). A row
 *  tapped for its running lease's own target that already holds a newer update request is listed in both too, and
 *  nothing is written: the newer request stands (D-7690). */
export interface MoveRequestAnswer { ok: true; requested: string[]; skipped: MoveSkip[]; queued?: string[] }

/** The word a `failed` node's detail begins with when the node refuses a RELEASE, not a fault of its own: a verdict
 *  on the tag, recorded beside the row (`node_release_refusals`, D-3378) and NOT a halt. Spelled ONCE: the halt rule
 *  `isHaltingUpdate` (shared/update-move.ts; `isHalting`, `rowHalts` and the PWA's `haltingNodes` ask it) reads it in
 *  JS, the store's `haltingRowSql` in SQL (D-3412), and `sweepPlanFor` (update/inventory.ts) decides the refusal. */
export const PROVENANCE_DETAIL_PREFIX = 'provenance:';

/** Wave 8 item C: a ROLLBACK the node is known to refuse, decidable from the inventory alone, or null. THE one
 *  spelling: the dispatcher's `moveRefusal` and `planDispatch`'s fleet holds (server/src/update/dispatch.ts) and the
 *  PWA's release and node rows (pwa/src/fleet/movePlan.ts, pwa/src/screens/SettingsScreen.tsx) all call it.
 *  `unknown-tag`: no catalogue row, the inventory's one proxy for `cmd_rollback`'s "not a published release" (404).
 *  `no-bundle`: the catalogue lists no provenance bundle for the tag and the node's install is VERIFIED, so its ccrc
 *  refuses to DOWNLOAD the tag without --allow-unsigned, which the one-tap never passes. A kept copy of the tag would
 *  flip with no such question, but the inventory has no kept fact, so this refuses anyway (conservative; the no-bundle
 *  sentences name `ccrc rollback --to <tag>` on that box, D-3589). Everything else is undecidable here and stays
 *  permitted: an `unverified` node passes --allow-unsigned itself, an `unknown` one reads only its own marker, a
 *  yanked release may be a kept copy. `provenance` is required on NodeWire since W6; `undefined` (a pre-W6 server)
 *  reads as not verified. */
export function rollbackTargetRefusal(
  release: { bundleListed: boolean } | undefined, provenance: ProvenanceState | undefined,
): 'unknown-tag' | 'no-bundle' | null {
  if (release === undefined) return 'unknown-tag';
  return release.bundleListed !== true && provenance === 'verified' ? 'no-bundle' : null;
}

/** Wave 8 item F4: the words a lease settles with when its node reports `done` of the tag and runs it. Spelled
 *  ONCE: the inventory sweep writes them (server/src/update/inventory.ts) and the PWA recognises them to show a
 *  finished move as one line (pwa/src/screens/SettingsScreen.tsx). */
export function settledDoneDetail(tag: string): string {
  return `done: ${tag}`;
}

/** Design 2026-09-14: the subject a reviewer's done-claim mail carries (`kind: 'status'`). It is the review run's
 *  sibling of `WAVE_DONE_SUBJECT`, and it is compared by EQUALITY, never as a prefix: `close.ts`'s review rejection
 *  subject begins with the same characters and means the opposite. ONE spelling: the stall watch
 *  (`server/src/coord/stall.ts`) reads it to hand the ball to the coordinator, and the reviewer skill quotes it
 *  (`stall-vocabulary.test.ts` pins the two together). It is appended at the end of this file, not beside
 *  `WAVE_DONE_SUBJECT`, because an insertion there would move the manual's citation anchors into this file. */
export const REVIEW_DONE_SUBJECT = 'review-done';

/**
 * The archive door's refusal codes (workspace lifecycle spec §5.2): every `error` word `POST
 * /api/sessions/:id/archive` refuses with, declared ONCE. The server sends them and the PWA branches on them and says
 * each in words; neither spells one as a bare literal (`single-definition.test.ts`). Appended at the end of this file,
 * like `REVIEW_DONE_SUBJECT` above, so no line the manual or a contract cites moves.
 *
 *   - `runOpen` — a non-terminal run names this session as its WORKER. `{force:true}` proceeds; the 409 names the runs.
 *   - `sessionBusy` — a turn MEASURED in progress: the server's fail-closed read (`stopVerdict`) or the frame's row
 *     (`archiveInterrupts`), or ccd after that read (a race). `{interrupt:true}` stops the session first; the turn is lost.
 *   - `coordinatorHasOpenRuns` — this session is the CLAIMANT of a non-terminal run. `{programme:'end'}` ends the
 *     programme first, and a claims choice (`ClaimsChoiceBody`, D-8199) releases or hands over its runs instead; the 409
 *     names the runs, or carries `runs: []` when the store could not be read (fail-shut — the archive door's only: the
 *     stop door goes through over an unreadable store, `StopAnswer.claimsUnreadable`).
 *   - `programmePartlyEnded` — `{programme:'end'}` could not end every run. Nothing was stopped or archived.
 *   - `claimsNotMoved` — D-8199: `{runs:'release'}` or `{runs:'handover', heir}` (`ClaimsChoiceBody`) could not move every
 *     claimed run; `moved` and `notMoved` name them and `refusal` says why. Nothing was stopped or archived.
 *   - `worktreeGone`, `statusUnknown`, `manifestUnbuildable` — the three refusals the operator cannot fix from the
 *     phone (`ARCHIVE_STOP_ONLY`), each ccd's own `cmd_ws_archive` refusal before it touches anything. The server
 *     issues two itself: `statusUnknown` where its fail-closed read could not measure the turn (`decideArchive`,
 *     `refusedAtStop`; a main checkout's only source), `worktreeGone` where it PROVES the worktree absent (local mode).
 *
 * A refusal or failure that arrives AFTER `{programme:'end'}` closed runs carries them as `ended` beside its `error`
 * (`archiveOutcome`, `server/src/coord/archiveDoor.ts`): what only ccd measures is measured after the end.
 */
export const ARCHIVE_REFUSALS = {
  runOpen: 'run-open',
  sessionBusy: 'session-busy',
  coordinatorHasOpenRuns: 'coordinator-has-open-runs',
  programmePartlyEnded: 'programme-partly-ended',
  worktreeGone: 'worktree-gone',
  statusUnknown: 'status-unknown',
  manifestUnbuildable: 'manifest-unbuildable',
  claimsNotMoved: 'claims-not-moved',
} as const;
export type ArchiveRefusal = (typeof ARCHIVE_REFUSALS)[keyof typeof ARCHIVE_REFUSALS];

/** Every archive refusal code, DERIVED from `ARCHIVE_REFUSALS` — never a second list. */
export const ARCHIVE_REFUSAL_CODES: readonly ArchiveRefusal[] = Object.values(ARCHIVE_REFUSALS);

export function isArchiveRefusal(v: unknown): v is ArchiveRefusal {
  return typeof v === 'string' && (ARCHIVE_REFUSAL_CODES as readonly string[]).includes(v);
}

/** The refusals after which the session actions sheet offers "Stop only" (spec §5.2): the ones the operator cannot
 *  fix from the phone, so a live session is never left without a way to put it down. Exactly these three. */
export const ARCHIVE_STOP_ONLY: readonly ArchiveRefusal[] = [
  ARCHIVE_REFUSALS.worktreeGone, ARCHIVE_REFUSALS.statusUnknown, ARCHIVE_REFUSALS.manifestUnbuildable,
];

/** `POST /api/sessions/:id/archive`'s body (spec §5.2). Each consent is a SECOND tap, sent only after the operator read
 *  the refusal it answers: `force` answers `run-open`, `interrupt` answers `session-busy` and `programme: 'end'`
 *  answers `coordinator-has-open-runs`. Absent means not given. The PWA builds it (`api.archive`) and the server reads
 *  it by these keys (`archiveFlags`), so a renamed consent is a compile error on both sides. */
export interface ArchiveBody extends ClaimsChoiceBody {
  readonly force?: true;
  readonly interrupt?: true;
  readonly programme?: 'end';
}

/**
 * D-8199: what happens to the open runs a session CLAIMS when the operator archives or stops it — the answer to
 * `coordinator-has-open-runs`. `release` leaves every run of each claimed programme unclaimed (the programme goes on,
 * held for nobody, until a coordinator opens its next run); `handover` gives them to `heir`, a live coordinator, through
 * the reclaim writer. Neither ends a run: ending a programme stays the operator's separate act. `heir` rides only beside
 * `handover`. Absent means not given, and a session that claims no open run needs neither.
 */
export const CLAIMS_CHOICES = ['release', 'handover'] as const;
export type ClaimsChoiceWord = (typeof CLAIMS_CHOICES)[number];
export interface ClaimsChoiceBody {
  readonly runs?: ClaimsChoiceWord;
  readonly heir?: string;
}

/** `POST /api/sessions/:id/stop`'s body (D-8199): the claims choice, or `restart` — the stop is half of a restart that
 *  keeps the session id (stop, then ensure), so its claims stay where they are and nothing is asked. */
export interface StopBody extends ClaimsChoiceBody {
  readonly restart?: true;
}

/** The words a refused claims move (D-8199, `claims-not-moved`) names as its `refusal.kind` of its own, beside the reclaim
 *  door's words it passes on (`unknown-session`, `heir-is-a-worker`, `registry-unmeasurable` and the rest): the heir is the
 *  session being put down; the heir's pane is not up; the chair moved to somebody else before the release. */
export const CLAIMS_MOVE_REFUSALS = {
  heirIsThisSession: 'heir-is-this-session',
  heirNotLive: 'heir-not-live',
  claimantChanged: 'claimant-changed',
} as const;
export type ClaimsMoveRefusalWord = (typeof CLAIMS_MOVE_REFUSALS)[keyof typeof CLAIMS_MOVE_REFUSALS];
const CLAIMS_MOVE_REFUSAL_WORDS: readonly string[] = Object.values(CLAIMS_MOVE_REFUSALS);
export function isClaimsMoveRefusal(v: unknown): v is ClaimsMoveRefusalWord {
  return typeof v === 'string' && CLAIMS_MOVE_REFUSAL_WORDS.includes(v);
}

/** `POST /api/sessions/:id/stop`'s 2xx answer (D-8199). `moved`: the claims a `ClaimsChoiceBody` moved before the stop.
 *  `claimsUnreadable`: the coordination store could not be read (its detail), so nothing was moved and the stop went
 *  through regardless — the stop is the escape hatch and never fails shut on the store. A plain stop with readable
 *  claims answers `{ ok: true }` as ever. */
export interface StopAnswer {
  readonly ok: true;
  readonly moved?: ClaimsMoved;
  readonly claimsUnreadable?: string;
}

/** The claims a door moved (D-8199), on its answer: `to` is the heir, or `null` for a release. */
export interface ClaimsMoved {
  readonly to: string | null;
  readonly runs: readonly { readonly id: number; readonly program: string; readonly wave: number; readonly waveOf: number | null }[];
}

/** The door's 2xx answer. `archived: true` — the session is put away: a workspace archived, a main checkout stopped
 *  (it folds into Archived and is never deleted). `archived: false` arises only when the door STOPPED the session
 *  and `ws-archive` then refused (`refusal`, or `null` for a refusal this build has no word for, with ccd's text in
 *  `detail`): the row stays at the top level, stopped, with Archive offered again. `ended` lists the runs a
 *  `{programme:'end'}` closed, `[]` when none was asked or none was open. */
export interface ArchiveAnswer {
  readonly ok: true;
  readonly archived: boolean;
  readonly stopped: boolean;
  readonly ended: readonly { readonly id: number; readonly program: string; readonly wave: number; readonly waveOf: number | null }[];
  readonly refusal?: ArchiveRefusal | null;
  readonly detail?: string;
  /** D-8199: the claims a `ClaimsChoiceBody` moved before the stop and the archive; absent when none was asked. */
  readonly moved?: ClaimsMoved;
}

/**
 * Whether ARCHIVING this row costs a turn in progress — spec §5.2's "busy (either kind)". ONE predicate: the door
 * reads it off a row it assembles on the request (`assembleFleet` over that one registry row, the fleet frame's own
 * derivation), and the PWA reads it off the row it holds to choose the confirm's words. `status` is Claude Code's own
 * live word (`waiting` already collapsed into `busy`, an unreadable live file painted `busy`, D-115); `working` and
 * `attention` are the bucket ladder's reading of the hook beside it. A dead row is none of these.
 */
export function archiveInterrupts(s: Pick<FleetSession, 'status' | 'bucket'>): boolean {
  return s.status === 'busy' || s.bucket === 'working' || s.bucket === 'attention';
}

/**
 * Whether a row belongs in its card's `Archived (N)` fold (workspace lifecycle spec §5.2) — the ONE predicate the
 * board's split and the actions sheet's Restore gate both read; neither keys on `archivedAt` or `workspace` alone.
 * An archived workspace (the `archived` BUCKET: archived and dead, never `cleanup`), or a STOPPED main checkout (no
 * workspace, no pane, and a stop stamp). A main checkout started again leaves the fold, because `cmd_start` and
 * `cmd_ensure` remove the stop stamp on the attempt; a stopped workspace that is not archived stays at the top level,
 * where Archive is offered again. `stoppedBy` is read `?? null`: the live frame is cast, not revived.
 *
 * A HIBERNATED main checkout (D-5242) is not in the fold: `ccd hibernate` leaves exactly the stopped-main-checkout
 * shape (a stop stamp, no pane), but the row is asleep, not put away — it stays at the top level, where opening it
 * wakes it. Only the second clause reads `hibernatedAt` (`?? null`, the same cast): an archived workspace stays in the
 * fold whatever a stale `.hibernated` says.
 */
export function inArchivedFold(s: Pick<FleetSession, 'bucket' | 'workspace' | 'status' | 'stoppedBy' | 'hibernatedAt'>): boolean {
  return s.bucket === 'archived'
    || (s.workspace === null && s.status === 'dead' && (s.stoppedBy ?? null) !== null && (s.hibernatedAt ?? null) === null);
}

/** When a row entered the Archived fold, the fold's sort key (newest first): `bucketSince` for an archived workspace
 *  (its archive time), the stop stamp's time for a stopped main checkout. `null` when neither is known. */
export function archivedFoldSince(s: Pick<FleetSession, 'bucket' | 'bucketSince' | 'stoppedBy'>): number | null {
  if (s.bucket === 'archived') return s.bucketSince;
  return (s.stoppedBy ?? null)?.at ?? null;
}

/** How long an UNACKED delivery waits before `sweepMail` replays it (10 min), the way `MAIL_MAX_ATTEMPTS` is L0: both sides
 *  name it. `watch.ts` ENFORCES it, and `stall.ts` (L1) estimates a replayed row's first delivery from it,
 *  `deliveredAt - replayCount * MAIL_REPLAY_MS` (`replayed-deaf-from-first-delivery-estimate` (D-3803)), where a second
 *  `600_000` would be a second copy of a policy number. What it MEANS lives in `watch.ts`'s docstring in that file's constants block.
 *  It was APPENDED where this file then ended, not beside `MAIL_MAX_ATTEMPTS`: the manual and the compaction card cite this
 *  file by line, and an insertion above those lines moves every anchor under it. Later blocks follow it. */
export const MAIL_REPLAY_MS = 600_000;

// ── Stall watch settings (design 2026-10-05, §5, §5.1, §12) ────────────────────────────────────────────────────────
// The whole block was APPENDED below `MAIL_REPLAY_MS` (later blocks follow it), for that constant's own reason: the manual
// and the compaction card cite this file by line, and an insertion above them moves every anchor under it. Every string
// the Settings page's Stall watch section shows is one of the constants below, and no other file spells one. A
// `{name}` slot is filled by the PWA's one helper, `fillStallText`. No text spells a registry marker name, a rung
// code or a wave number; the level `does` and stage `stops` and `gate` texts (`stall-settings.test.ts` pins them)
// spell no duration, and `unread` below does name one. The counts heading takes its window from the wire. The ladder's
// flag and mail-mode columns are L1's (`STALL_LADDER`, `server/src/coord/stallsettings.ts`),
// keyed by the same `StallLevel`, so a level added to one Record and not the other is a compile error.

/** The six ladder levels, in ladder order, each with its label and what it does (§5). Each includes the ones below it
 *  in what it sends. `STALL_LEVELS` is derived from this Record, and `stall-settings.test.ts` pins its order. */
export const STALL_LEVEL_TEXT = {
  off: {
    label: 'Off',
    does: "The stall watch does not run: nothing is checked, recorded or sent. The mail gate stays as the fleet box's files set it. For a stop that survives a rollback or a lost setting, use the fleet box's kill switch (the manual: Fleet coordination, The stall watch).",
  },
  log: {
    label: 'Log only',
    does: 'Every notice the watch would send is recorded, and nothing is sent.',
  },
  check: {
    label: 'Check silent workers',
    does: 'Adds a check mail to a worker that has been quiet past the quiet time. No one else is told.',
  },
  alert: {
    label: 'Alert coordinator and you',
    does: "Adds a report to the worker's coordinator after an unanswered check, then a push to you, and pushes to you about a long usage limit, a dialog left open, a coordinator that has held a run too long, and mail to a coordinator that has not reached it. Pushes arrive wherever push notifications are switched on in Settings.",
  },
  deliver: {
    label: 'Deliver mail to busy sessions',
    does: "Adds delivery to a busy session whose main turn has ended, so mail stops waiting for that session's background work.",
  },
  all: {
    label: 'Everything',
    does: "Adds the further checks: a worker that died, froze or failed, lost background work, a coordinator not reading its mail, mail stuck in the queue, and a turn record that cannot be read. A worker's quiet time then follows its turn record, backs off for a worker that keeps answering 'working', and holds while its subagents run.",
  },
} as const;
export type StallLevel = keyof typeof STALL_LEVEL_TEXT;
/** Ladder order, derived; never a hand list. */
export const STALL_LEVELS = Object.keys(STALL_LEVEL_TEXT) as StallLevel[];
/** What a write may choose: a level, or `follow`, the default, which lets the fleet box's files decide. */
export type StallLevelChoice = StallLevel | 'follow';
/** The one level guard, for the write and the read. Its body is pinned (§6.1): never `in` and never `MAP[v]`, because
 *  `'toString' in` any object literal is true, the trap `isReclaimRefuseCode` records. */
export function isStallLevelChoice(v: unknown): v is StallLevelChoice {
  return typeof v === 'string' && (v === 'follow' || (STALL_LEVELS as readonly string[]).includes(v));
}

/** The five confirm stages, in §5.1's order: each one thing the watch or the mail gate does that the operator is told
 *  about before it starts, with its name, the line a confirm shows when it stops, and the gate it waits on. `gate` is
 *  `null` for the busy gate alone, and that `null` has one meaning: it adds no delivery, so nothing waits on it. */
export const STALL_STAGE_TEXT = {
  checks: {
    name: 'Checks on quiet workers',
    stops: 'Checks on quiet workers stop.',
    gate: 'A review of the notices recorded in shadow finds the would-be checks true or harmless.',
  },
  alerts: {
    name: 'Reports to coordinators and pushes to you',
    stops: 'Reports to coordinators and pushes to you stop.',
    gate: 'Checks have run live for a while, and the reports and pushes recorded in shadow look right. A known limit: a dialog left open can be pushed to you again, at most once each quiet time.',
  },
  busyDelivery: {
    name: 'Busy delivery',
    stops: 'Busy delivery stops.',
    gate: 'The busy-gate log has been reviewed (it is in the server log, not on this page), and a pane still showing a running turn has been seen to refuse the delivery.',
  },
  busyGate: {
    name: 'The busy gate',
    stops: 'The busy gate stops.',
    gate: null,
  },
  wave2: {
    name: 'The further checks',
    stops: "The further checks stop, and a worker's quiet time goes back to the plain clock: no back-off, and no hold while its subagents run or just after a restart. Some checks, and while reports to coordinators are on some reports, can fall due at the next sweep.",
    gate: "Busy delivery is on and its log has been reviewed (in the server log, not on this page); the stuck-mail and coordinator-not-reading checks have been re-measured in shadow; and repeated pushes about sessions on no run have been counted while alerts were on. This step also moves each worker's quiet time onto its turn record, which shadow never measured.",
  },
} as const satisfies Record<string, { readonly name: string; readonly stops: string; readonly gate: string | null }>;
export type StallStage = keyof typeof STALL_STAGE_TEXT;
/** §5.1's order, derived; every list of stages on the wire (`waitsOn`, `turnsOn`, `turnsOff`) is in it. */
export const STALL_STAGES = Object.keys(STALL_STAGE_TEXT) as StallStage[];

/** The stages a resolved arming has on, derived server-side (`stallStages`), so no mail-mode word crosses the wire.
 *  `runs` is the lane running: the Now block reads it, and it is not a confirm stage. */
export interface StallWatchStages { runs: boolean; checks: boolean; alerts: boolean; busyDelivery: boolean; busyGate: boolean; wave2: boolean }
/** What the fleet box holds, as camelCase booleans, never file names. */
export interface StallHeld { watchOff: boolean; mailOff: boolean; gateStrict: boolean; wave2HeldByStrict: boolean }
/** The Next step, as three words, so "no Next step" and "the top" are never one `null`. */
export type StallNextStep =
  | { kind: 'none' }                                                 // custom, or the reading differs from the choice
  | { kind: 'top' }                                                  // at Everything
  | { kind: 'step'; level: StallLevel; waitsOn: StallStage[] };      // §5.1 order, gated stages only
export type StallWatchEffective =
  | { measured: false }                                              // unlistable registry: "unknown", never "off"
  | { measured: true; level: StallLevel | 'custom'; files: StallLevel | 'custom';
      source: 'chosen' | 'files' | 'held'; stages: StallWatchStages; held: StallHeld;
      next?: StallNextStep; filesExceed?: boolean };                 // left out only if the view's second try caught
export type StallWriteEffect =
  | { measured: false }                                              // unlistable registry: cannot be shown
  | { measured: true; turnsOn: StallStage[]; turnsOff: StallStage[]; leavesWave2: boolean;
      heldByBox: boolean;                                            // a turn-on held by the kill switch or strict gate
      quietLowered: boolean; filesExceed: boolean;                   // filesExceed: for the state after the write
      before: StallWatchStages; after: StallWatchStages;             // the resolved reading, mail off read as on
      quietMs: { before: number; after: number }; mailOff: boolean };
/** The POST's 409 body: the effect the server measured at the write, and the key a re-POST sends back as `confirm`. */
export interface StallConfirmRequired { ok: false; error: 'confirm-required'; effect: StallWriteEffect; effectKey: string }

/** The four notice-count rows, by role (§11), in this key order on the wire, zeros included. */
export const STALL_NOTICE_TEXT = {
  checks: 'Stall checks to quiet workers',
  wakes: 'Notices to a session about its own failed turn or lost background work',
  reports: 'Reports to a coordinator, or pushes to you when the run has no coordinator or coordination is paused',
  pushes: 'Pushes to you',
} as const;
export interface StallNoticeCount { row: keyof typeof STALL_NOTICE_TEXT; sent: number; shadow: number }

/** How the read of the settings row went: a row, no row, or a read that failed. Its two failure words are
 *  `ReadFailure`'s (`shared/agent-protocol.ts`), widened by `row`. This file cannot import that type (its three
 *  type-only imports are pinned, `peers-claims-l0.test.ts`), so the union is DERIVED from this array, as `STAMP_READS`
 *  does, and `stall-settings.test.ts` holds `Exclude<StallStored, 'row'>` EQUAL to `ReadFailure` at compile time. */
export const STALL_STORED_STATES = ['row', 'absent', 'unreadable'] as const;
export type StallStored = (typeof STALL_STORED_STATES)[number];

/** `GET`/`POST /api/coord/stall-watch`'s answer (§10, §12). `chosen` reports each stored field's own state, and
 *  `stored` tells an absent row from an unreadable one: no absent row is ever sent as `follow` or `'default'`. */
export interface StallWatchView {
  chosen: { level: StallLevelChoice | 'unreadable'; quietMs: number | 'default' | 'unreadable';
            updatedAt: number | null; stored: StallStored };
  effective: StallWatchEffective;
  quiet: { effectiveMs: number; builtInMs: number; minMs: number; maxMs: number; stepMs: number;
           source: 'chosen' | 'default' };
  notices: { ok: true; since: number; windowMs: number; counts: StallNoticeCount[] } | { ok: false };
  fallback: { at: number; reason: string } | null;                   // the builder's own catch, or stallFallback()
}
/** A partial write: an omitted field keeps its stored value; `'default'` returns to the built-in. No `null` crosses. */
export interface StallWatchRequest { level?: StallLevelChoice; quietMs?: number | 'default'; confirm?: string }

/** The default choice's label: the fleet box's files decide, as they did before this section existed. */
export const STALL_FOLLOW_LABEL = "Follow the fleet box's files";
/** The source line, from `effective.source`. `held`'s `{reason}` is one of `STALL_HELD_REASON`. */
export const STALL_SOURCE_TEXT = {
  files: "Following the fleet box's files",
  chosen: 'Chosen here',
  held: 'Chosen: {label}, held back by the fleet box ({reason})',
} as const;
export const STALL_HELD_REASON = {
  watchOff: 'its kill switch is on',
  gateStrict: 'its mail gate is set to strict',
} as const;
/** One line per `StallHeld` flag (§13). The wire stays booleans, never file names; since D-8339 the two terminal-only
 *  overrides, the kill switch and the strict gate, name their marker through a `{marker}` slot the PWA fills from the
 *  switchboard's constant (`shared/switches.ts`), so the name is spelled once. */
export const STALL_HELD_TEXT = {
  watchOff: 'The {marker} marker on the fleet box is a kill switch: the watch is off, whatever is chosen here.',
  mailOff: 'Mail is switched off on the fleet box: no mail is delivered, and checks and reports are held. Pushes to you still go.',
  gateStrict: 'The {marker} marker on the fleet box sets the mail gate to strict: busy delivery and the busy gate are off.',
  wave2HeldByStrict: 'The strict mail gate also holds the further checks off, because they need busy delivery.',
} as const satisfies Record<keyof StallHeld, string>;
/** D-8339: the line under a marker's held line that says what the override does, for the one whose effect reaches past
 *  the watch (the strict gate changes every session's mail). */
export const STALL_HELD_DOES = {
  gateStrict: 'While it stands, mail is delivered to idle sessions only.',
} as const satisfies Partial<Record<keyof StallHeld, string>>;
/** D-8339: how to lift a marker's hold. Both are emergency overrides with no writer in the tree, so the card offers no
 *  control: the remedy is a person at a terminal. `{marker}` is the held line's own. */
export const STALL_HELD_REMEDY = 'To lift it, remove {marker} from the registry at a terminal on the fleet box. It is an emergency override, so it has no control here.';
/** The busy gate's Now sentence: `holds` always while `stages.busyGate`, then `logs` while busy delivery is off. */
export const STALL_BUSY_GATE_TEXT = {
  holds: 'The mail gate also holds mail for a session whose main turn is running.',
  logs: 'It also logs what busy delivery would do.',
} as const;
export const STALL_BUSY_GATE_OFF_TEXT = "The busy gate is off: the fleet box's files do not turn it on.";
/** §6.4's warning, shown while alerts and the further checks are on with busy delivery off, and mail is not off. */
export const STALL_HAZARD_TEXT = 'Alerts and the further checks are on while busy delivery is off: the stuck-mail and coordinator-not-reading pushes will mistake a busy session for a deaf one.';
export const STALL_FILES_EXCEED_TEXT = "The fleet box's files arm more than this choice. If the choice stops applying (a rollback, a lost setting), they apply again, and notices recorded in shadow meanwhile go out.";
/** The five stored-choice lines (§13): exactly one shows whenever the stored row does not apply whole. `both` is both
 *  fields unreadable in a row that reads; `level` and `quiet` are one field alone. */
export const STALL_STORED_TEXT = {
  absent: "No stored choice was found: following the fleet box's files and the built-in quiet time.",
  unreadable: "The stored choice could not be read: following the fleet box's files and the built-in quiet time.",
  level: "The stored level could not be read, so neither stored choice applies: following the fleet box's files and the built-in quiet time.",
  quiet: "The stored quiet time could not be read, so neither stored choice applies: following the fleet box's files and the built-in quiet time.",
  both: "The stored level and quiet time could not be read, so neither applies: following the fleet box's files and the built-in quiet time.",
} as const;
export const STALL_FALLBACK_TEXT = "Your choice is not being applied ({reason}); the watch is following the fleet box's files and the built-in quiet time.";
export const STALL_NOT_AVAILABLE_TEXT = "Stall-watch settings are not available on this server. Any choice shown before is no longer applied; the watch follows the fleet box's files.";
export const STALL_NEXT_TEXT = { lead: 'Next step:', waitsOn: 'Waits on:', top: 'Top of the ladder.' } as const;
/** §7's note under the quiet-time control: no number and no level label in it. */
export const STALL_QUIET_NOTE = "This also sets when a dialog left open is pushed to you, how far apart repeat pushes about one open dialog can be, and, while the further checks are on, the base of the back-off for a worker that keeps answering 'working'. While they are off there is no back-off and no hold while subagents run, so a worker that keeps waiting is checked once every quiet time.";
/** The confirm sheet's lines (§13), chosen by the PWA's `stallConfirmLines` from the server's `StallWriteEffect`.
 *  Slots: `{label}` a level's label or `STALL_FOLLOW_LABEL`, `{value}` a formatted quiet time, `{name}` and `{gate}` a
 *  stage's, `{detail}` the server's detail, for a refusal or for an answer that confirms nothing. */
export const STALL_CONFIRM_TEXT = {
  title: 'Set the stall watch to {label}?',
  followTitle: '{label}?',
  quietTitle: 'Set the quiet time to {value}?',
  confirm: 'Set',
  turnsOn: '{name} turns on. Waits on: {gate}',
  turnsOnFree: '{name} turns on.',
  backOn: "{name} turns back on: the fleet box's files arm it.",
  heldByBox: 'Held by the fleet box until its kill switch or strict gate is removed; it applies then without asking again.',
  due: 'At the next sweep every notice now due is sent, including ones recorded in shadow; later rungs follow on their own clocks.',
  dueFromOff: 'Off recorded nothing. At the next sweep every worker already quiet past the quiet time is checked, and a worker whose check went out before Off gets the next notice now due.',
  dueMail: 'Mail held for a busy session whose main turn has ended is delivered at the next mail sweep.',
  dueMailOff: 'Pushes to you now due go out at the next sweep, including ones recorded in shadow; checks and reports wait until mail is back.',
  dueMailOffHeld: 'Checks and reports now due wait until mail is back.',
  dueMailBack: 'Mail held for a busy session whose main turn has ended is delivered once mail is back.',
  quietDue: 'Every worker already quiet past {value} is checked at the next sweep.',
  quietDueAll: "At the next sweep every worker whose turn record has been quiet past {value} is checked, unless it is backed off for answering 'working' or its subagents are running.",
  quietDueMailOff: 'Every worker already quiet past {value} falls due for a check at the next sweep, and is held until mail is back.',
  quietDueAllMailOff: "Every worker whose turn record has been quiet past {value} falls due for a check, unless it is backed off for answering 'working' or its subagents are running, and is held until mail is back.",
  quietRecorded: 'Every worker already quiet past {value} has a check recorded in shadow at the next sweep; nothing is sent.',
  quietOff: 'The watch is off, so nothing falls due until it runs.',
  quietRepeat: 'While the further checks are off, a worker that keeps waiting is checked every {value}, because no back-off applies.',
  quietRepeatMailOff: 'While the further checks are off, a worker that keeps waiting falls due for a check every {value}, because no back-off applies, and is held until mail is back.',
  quietDialogs: 'A dialog left open longer than {value} is pushed to you from the next sweep, and repeat pushes about one open dialog can come {value} apart.',
  unknown: "The fleet box's files could not be read, so what this choice turns on cannot be shown.",
  refused: 'Nothing was changed: {detail}',
  // No answer at all: unanswered-write-has-its-own-l0-line (D-4043). An answer with no refusal code: D-4045.
  unanswered: 'Not confirmed — the server did not answer; the screen will re-check.',
  unconfirmed: 'Not confirmed — the choice may or may not have been saved ({detail}); the screen will re-check.',
} as const;
export const STALL_RUNLESS_FOOTNOTE = 'Counts notices on runs only. Notices about a session on no run, or about a coordinator itself, sent or shadow, are not counted here; shadow ones appear only in the server log.';
/** The section's headings and small words. `counts` takes the window from the reply's `windowMs`, so no text copies
 *  it. `builtIn` and `chosenHere` follow a quiet value; `builtInOption` is the select's first option. */
export const STALL_SECTION_TEXT = {
  title: 'Stall watch',
  level: 'Level',
  quiet: 'Quiet time before a worker check',
  builtIn: '{value} (built-in)',
  builtInOption: 'Built-in ({value})',
  chosenHere: '{value} (chosen here)',
  range: '{min} to {max}',
  counts: 'Last {window}',
  sent: '{count} sent',
  shadow: '{count} shadow',
  countsFailed: 'The notice counts could not be read.',
  custom: 'Custom',
  unknown: 'Unknown — the fleet registry could not be read',
  theySay: 'they say: {level}',
  theySayUnknown: 'they say: unknown',
  stale: 'The latest read failed — this is the last answer that landed.',
  unread: 'The stall watch settings could not be read — the screen tries again every minute.',
} as const;

/* ── child-workspace reclamation: the reclaim server half (wave 8, spec §5.5, §5.9) ──────────────────────────────
 * APPENDED at the foot, never inserted above: the manual and the frozen spec and plan corpus cite this file by line, so
 * every declaration below sits under every anchor they hold. The two edits above (`ChildReclaimAttention`'s doc line
 * pair and its last arm's line) are rewritten in place, line for line. */

/** The grammar of a registry row's GENERATION, `$REG/<id>.generation` (spec §5.5): exactly 36 lowercase ASCII UUID
 *  characters and nothing else, so no newline, no byte-order mark and no padding. It is ccd's `_reg_generation_valid`
 *  grammar, and `server/test/child-reclaim-generation-shape.test.ts` holds this `.source` equal to that function's
 *  own regex text. NO FLAGS: an `m` flag would let `$` match before a trailing newline, and a `g` flag would make
 *  `.test` stateful. `NODE_ID_RE` (`server/src/coord/store.ts`) spells the same text for another concept, an update
 *  node's id, and is deliberately not this constant: two concepts never share a name because their text agrees. */
export const REG_GENERATION_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A registry row's generation as ONE read of `$REG/<id>.generation` answered (spec §5.5). Three answers, never
 *  folded:
 *  - `value`: the file holds exactly a `REG_GENERATION_SHAPE` value, and `v` is that content, byte for byte;
 *  - `absent`: a PROVEN ENOENT, and nothing else;
 *  - `unreadable`: everything else, a read that failed or content that is not the grammar.
 *  NOT the lifecycle mirror's generation (`childReclaimGeneration`, `server/src/coord/childReclaim.ts`, which slices
 *  journal rows at a `create`). This is the value ccd mints with the row and binds a reclaim token to. */
export type ChildReclaimGeneration =
  | { readonly kind: 'value'; readonly v: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable' };

/** The generation as a KEY (spec §5.5): what the sweep's entry, its hold-retired memory and every sweep request
 *  carry. `unreadable` is never a key: a read that could not say makes the row's identity unmeasured instead. */
export type ChildReclaimGenerationKey = Extract<ChildReclaimGeneration, { readonly kind: 'value' | 'absent' }>;

/** One arm of `ChildReclaimAttention` (spec §5.9): a child whose reclaim ccd PROVED cannot finish as things stand,
 *  `containment-refuted`, because a tree or a registry row the removal would reach is not the child's own. Listed at
 *  once, and retried only on the long, capped persistent tier. `token` is ccd's word, beside the sentence for a
 *  maintainer's grep. `sentence` is the server's and names what to fix. `at` is the journal line's own (ccd's
 *  clock), or null when the line carried none. `runId` is the minting run the marker names, or null when the marker
 *  no longer reads as a child. */
export interface ChildReclaimStuckAttention {
  readonly kind: 'stuck'; readonly sessionId: string; readonly runId: number | null;
  readonly token: string; readonly sentence: string; readonly at: number | null;
}

/** One arm of `ChildReclaimAttention` (spec §5.9): a leaf the reclaim tail KEPT once the act had completed, the
 *  clips directory or the temp root, which ccd's removal helper refused, could not measure, or found in use. The
 *  workspace itself is gone, so this item outlives the registry row. `at` is the journal line's own (ccd's clock),
 *  and always dated: the source read selects dated lines only, so this arm never carries the type's null. */
export interface ChildReclaimLeafKeptAttention {
  readonly kind: 'leaf-kept'; readonly sessionId: string; readonly runId: number | null;
  readonly sentence: string; readonly at: number | null;
}

/** One arm of `ChildReclaimAttention` (spec §5.9): many kept-leaf items collapsed into one line, with the sentence
 *  stating the count. It has `kept-many`'s shape and member type, so the PWA's one reader renders it unchanged, under
 *  a `word` that no `ChildReclaimKeptWord` uses, because that reader keys a collapsed line by its word. A member's
 *  `runId` is a number, as the PWA requires of a member (`pwa/src/fleet/childReclaimWords.ts`, `isKeptMember`): a
 *  kept leaf whose run is not known stays a single `leaf-kept` item, which the PWA renders with a null run. */
export interface ChildReclaimLeafKeptMany {
  readonly kind: 'kept-many'; readonly word: 'leaf-kept';
  readonly members: readonly ChildReclaimKeptMember[]; readonly sentence: string;
}

/** ccd's words for a leaf the shared reclaim and expire tail KEPT (`clipsKept`, `tmpRootKept`; spec §5.6): `refused`
 *  (its removal helper refused it), `unmeasured` (whether it went could not be measured) and `in-use` (a process
 *  still used it after the bounded wait). Spelled ONCE, as a total table's keys, and the runtime list is derived. */
export type LeafKeptWord = 'refused' | 'unmeasured' | 'in-use';
const LEAF_KEPT_WORD_TABLE: Readonly<Record<LeafKeptWord, true>> = { refused: true, unmeasured: true, 'in-use': true };
export const LEAF_KEPT_WORDS: readonly LeafKeptWord[] = Object.keys(LEAF_KEPT_WORD_TABLE) as LeafKeptWord[];

/** THE WORD HALF: the ONE classifier of a kept-leaf word (spec §5.6), shared by child reclamation and workspace
 *  lifecycle. One of ccd's three words is itself; ANY other value (a string ccd does not print, `null`, a number,
 *  `undefined`) is `unmeasured`, because ccd prints only its three words, so anything else means a leaf stood.
 *  NULL AND ABSENCE ARE NOT ITS QUESTION. Each carrier asks them BEFORE it calls this, because the two wires give
 *  them two meanings: on a stdout document a missing key is an older ccd (`unreported`) and `null` is nothing
 *  kept, while the mirror's meas has already folded a missing key into `null`, which reads "nothing kept, or not
 *  reported". */
export function leafKeptWord(v: unknown): LeafKeptWord {
  return typeof v === 'string' && (LEAF_KEPT_WORDS as readonly string[]).includes(v) ? v as LeafKeptWord : 'unmeasured';
}

/* ── child-workspace reclamation: the temp-root collector's server lane (wave 9, spec §5.9, §5.10) ───────────────
 * APPENDED at the foot for wave 8's reason above: the manual and the frozen spec and plan corpus cite this file by line.
 * The three edits above (`ChildReclaimAttention`'s doc line pair, its `runId` sentence and its last arm's line) are
 * rewritten in place, line for line. */

/** The longest registry id (spec 2026-10-12 §2.3): 255 characters, one file-name component (`$REG/<id>.uuid`); the session-id
 *  shape is ASCII, so a character is a byte.
 *  - No file system this runs on takes a component over 255 bytes. A temp root is named by the same id
 *    (`$REG/tmproots/<id>`), so the collector's cap below is this one.
 *  - ccd's own names run out sooner: `.reap-<id>.lock` past 244, and a slot's name sooner still. A tighter cap belongs
 *    where ccd mints an id (spec 2026-10-12 §2.6), not here: this cap is the longest name the registry can hold at all. */
export const REGISTRY_ID_MAX_CHARS = 255;

/** THE ONE PREDICATE of a registry id (spec 2026-10-12 §2.3): length first, then the session-id shape, then no leading `.` or `-`.
 *  - The leading `-` is a SAFETY rule (spec 2026-10-12 §2.1). A ccd older than path-identity W1b read its decision flags from any
 *    position, `--session`'s value included, and every such flag begins `--`; since W1b each identity key takes its value whole,
 *    so this rule is the server's half of the same refusal and closes the redirect on an older ccd too. The shape refuses `=`.
 *  - The leading `.` keeps `.`, `..` and a hidden name out, as ccd's own `_ws_tmproot_id_ok` does.
 *  - It is the rule for an id the server composes into an id-taking argv, whether the id came from a request, a
 *    stored run row, a registry file name or an executor's job.
 *  - It sits at this foot, beside the collector's names, and not after `isSessionIdShape`: the manual cites this file by
 *    line, and an insertion there would move every anchor it names.
 *  - A non-string is not an id. The length is asked first, so a long string never reaches the shape's regex. */
export function isRegistryId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= REGISTRY_ID_MAX_CHARS && isSessionIdShape(id)
    && !id.startsWith('.') && !id.startsWith('-');
}

/** The longest temp-root id (spec §5.10) is the longest registry id: a temp root is named by a registry id.
 *  - A derived alias, never a second literal. The coordination store's displacement parsers bound a candidate id by
 *    this name, and their move to `REGISTRY_ID_MAX_CHARS` waits for a wave that edits the store. */
export const TMPROOT_ID_MAX_CHARS = REGISTRY_ID_MAX_CHARS;

/** THE ONE PREDICATE of a temp-root id (spec 2026-09-22 §5.10) is the registry id predicate, so the dash, dot and length clauses
 *  are written once (spec 2026-10-12 §2.3).
 *  - OR AN INCARNATION OF ONE (temp-root cleanup spec 2026-12-02 §5.1): `<id>+<inc>`, `<inc>` 4 base36 characters, ccd's
 *    `_ws_tmproot_id_ok`. `+` is outside the id shape, so the name splits at its one `+`, and no id is another's incarnation.
 *  - The collector asks it of every listed name before any argv, and again of a job's id before its audit or its act.
 *  - The kept-leaf reader asks it before it names a leaf, so an id the collector never audits is not listed there
 *    either.
 *  - It stays a `function` declaration that calls `isRegistryId`, never a `const` alias of it, so the temp-root name
 *    keeps its one function definer. */
export function isTmpRootId(id: unknown): id is string {
  return typeof id === 'string' && isRegistryId(id.replace(/\+[0-9a-z]{4}$/, ''));
}

declare const collectTokenBrand: unique symbol;
/** The consent `ws-collect` spends (spec §5.10): a `ws-audit --collect` token, 64 lowercase hex characters.
 *  - The brand is PHANTOM, so it costs nothing at run time.
 *  - The shipped tree's one cast to it is the collect audit's reader (`parseCollectAudit`, `server/src/collectLane.ts`).
 *  - `CCD_ARGV.wsCollect` takes nothing else, so a token from anywhere else does not compile into that argv.
 *  - It is a `string` underneath, so it is assignable to one. It does not keep itself out of another builder's
 *    string parameter. */
export type CollectToken = string & { readonly [collectTokenBrand]: true };

declare const orphanTokenBrand: unique symbol;
/** The consent `ws-orphan` spends (fleet disk retention spec 2026-10-23 §2.3, D-6630): the `token` or the `rescueToken` of a
 *  `ws-audit --orphan-hex` answer, 64 lowercase hex characters. Phantom brand, like `CollectToken`; the lane's audit reader
 *  is the one place that casts to it, and `CCD_ARGV.wsOrphan` takes nothing else. */
export type OrphanToken = string & { readonly [orphanTokenBrand]: true };

/** One arm of `ChildReclaimAttention` (spec §5.9, §5.10): an item of the temp-root collector's.
 *  - `sessionId` is the temp-root id on a per-id item. On a box-wide line it is a `COLLECT_BOX_LABELS` label, which no
 *    session id can equal.
 *  - `word` is the collector's word for the line, beside the sentence, for a maintainer's grep and never for a
 *    renderer's switch.
 *  - `runId` is the latest collect audit's `collect.witness.run`, or null: a quarantine record's run is not on the wire,
 *    and a box-wide line has none.
 *  - It carries no `at`. The item is built from the server's memory, which holds no ccd clock. */
export interface ChildReclaimCollectAttention {
  readonly kind: 'collect'; readonly sessionId: string; readonly runId: number | null;
  readonly word: string; readonly sentence: string;
}

/** One arm of `ChildReclaimAttention` (spec §5.9): many per-id collector items collapsed into one line, whose
 *  sentence states the count.
 *  - It has `kept-many`'s shape and member type, so the PWA's one reader renders it unchanged.
 *  - Its word begins `collect:`, which no `ChildReclaimKeptWord` and not `'leaf-kept'` does. The PWA keys a collapsed
 *    line by its word.
 *  - A member needs a number `runId`. A collector item with no run never joins one. */
export interface ChildReclaimCollectMany {
  readonly kind: 'kept-many'; readonly word: `collect:${string}`;
  readonly members: readonly ChildReclaimKeptMember[]; readonly sentence: string;
}

/** The fixed `sessionId` of each BOX-WIDE collector line (spec §5.9, §5.10): one line per condition, never one per id.
 *  - Each label holds a `/`, which no file name under $REG (so no registry id) and no session id's shape can carry.
 *  - Each is distinct, because the banner keys a single line by its `sessionId`.
 *  - The labels are spelled once, in this total table, and the list of lines is derived. */
export const COLLECT_BOX_LABELS = {
  tmproots: '~/.cc-sessions/tmproots',
  tmpquarantine: '~/.cc-sessions/tmpquarantine',
  'refused-names': 'unusable names under ~/.cc-sessions',
  'loose-census': 'collector / loose temp entries',
  'box-probe': 'collector / the fleet box',
  'no-document': 'collector / audits that printed nothing',
  lock: 'collector / temp-root reap locks',
  flock: 'collector / flock on the fleet box',
  unsettled: 'collector / calls still running',
  unvouched: 'collector / temp roots coord.db cannot vouch for',
  'no-run': 'collector / temp roots with no run',
} as const;
export type CollectBoxLine = keyof typeof COLLECT_BOX_LABELS;
export const COLLECT_BOX_LINES: readonly CollectBoxLine[] = Object.keys(COLLECT_BOX_LABELS) as CollectBoxLine[];

/* ── child-workspace reclamation wave 10: the collector switch in Settings (path-identity spec 2026-10-12 §5) ──────
 * APPENDED at the foot for wave 8's and wave 9's reason above: the manual and the frozen spec and plan corpus cite this
 * file by line, and an insertion above them moves every anchor under it. Declarations only; the block imports
 * nothing. No code line here spells the fleet box's legacy switch file: its one spelling is L1's. */

/** The stored choices (path-identity spec 2026-10-12 §5.2). Only an exact `live` arms the lane through Settings. Any
 *  other stored token reads, and arms nothing. Spelled once, as a total table's keys; the runtime list is derived. */
export type CollectLaneChoice = 'off' | 'live';
const COLLECT_LANE_CHOICE_TABLE: Readonly<Record<CollectLaneChoice, true>> = { off: true, live: true };
export const COLLECT_LANE_CHOICES: readonly CollectLaneChoice[] =
  Object.keys(COLLECT_LANE_CHOICE_TABLE) as CollectLaneChoice[];
/** The one choice guard (§5.2), for the route's body and the PWA's reader. Its body is pinned. It never uses `in` or
 *  `MAP[v]`, because `'toString' in` any object literal is true. `toString`, `LIVE` and `shadowed` are not choices. */
export function isCollectLaneChoice(v: unknown): v is CollectLaneChoice {
  return typeof v === 'string' && (COLLECT_LANE_CHOICES as readonly string[]).includes(v);
}

/** What armed the lane, as the resolver measured it (§5.5, §5.7): Settings, the fleet box's legacy file, both during
 *  the hand transition, or neither. Only a live lane is armed by anything. */
export type CollectArmedBy = 'settings' | 'legacy-marker' | 'both' | 'neither';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const COLLECT_ARMED_BY_MAP: Record<CollectArmedBy, true> = {
  settings: true, 'legacy-marker': true, both: true, neither: true,
};
export const COLLECT_ARMED_BY_WORDS: readonly CollectArmedBy[] = Object.keys(COLLECT_ARMED_BY_MAP) as CollectArmedBy[];

/** `POST /api/coord/collect-lane`'s body (§5.6). `confirm`, when present, is the key of 8 lowercase hex characters
 *  that a 409 answered with. The route refuses any other key, and any other shape of `confirm`, with a 400. */
export interface CollectLaneRequest { readonly choice: CollectLaneChoice; readonly confirm?: string }

/** Every refusal word `POST /api/coord/collect-lane` answers with (§5.6), and the one guard that narrows to one.
 *  Spelled once, as a total table's keys; the runtime list is derived. */
export type CollectLaneRefusal =
  | 'bad-request' | 'not-configured' | 'sign-in-unarmed' | 'confirm-required' | 'confirm-stale'
  | 'marker-still-controls' | 'conflict' | 'state-unmeasurable' | 'write-failed';
const COLLECT_LANE_REFUSAL_TABLE: Readonly<Record<CollectLaneRefusal, true>> = {
  'bad-request': true, 'not-configured': true, 'sign-in-unarmed': true, 'confirm-required': true,
  'confirm-stale': true, 'marker-still-controls': true, conflict: true, 'state-unmeasurable': true,
  'write-failed': true,
};
export const COLLECT_LANE_REFUSALS: readonly CollectLaneRefusal[] =
  Object.keys(COLLECT_LANE_REFUSAL_TABLE) as CollectLaneRefusal[];
/** The refusal guard: the choice guard's `includes` form, never `in`, for the same reason. Its body is pinned. */
export function isCollectLaneRefusal(v: unknown): v is CollectLaneRefusal {
  return typeof v === 'string' && (COLLECT_LANE_REFUSALS as readonly string[]).includes(v);
}

/** `GET /api/coord/collect-lane`'s answer, and a 200 POST's re-read (§5.6). No field is a path.
 *  - `stored` is the singleton row as read, and `choice` is its RAW token. An absent row never reaches a view: the
 *    route answers 503 for it. A malformed row and an unreadable one are never folded into each other.
 *  - `journal` is the server-owned generation journal as read. `control` is the row and the journal together (§5.2).
 *    `mismatch` is a parseable pair, the journal ahead of or behind the row, which a fresh operator write repairs.
 *    `unmeasurable` cannot be repaired from the route. `bootstrap` means the untouched seed beside no journal.
 *  - `effective` is the resolver's answer (Figure 5). `armedBy` is `neither` unless `state` is `live`.
 *  - `marker` is the legacy file as the registry listing showed it, and its retirement latch as the row holds it.
 *  - `node` is the fleet node measured on the current connection, and how the stored node compares with it.
 *  - `attention` holds the server's own counts. Null means no population has been measured yet. The PWA counts nothing.
 *  - `remedy` is a bounded sentence or null. `notice` is null on a GET. On a 200 POST it is the sentence saying that
 *    the choice applies from the collector's next check. */
export interface CollectLaneView {
  readonly stored:
    | { readonly read: 'row'; readonly choice: string; readonly fleetNodeId: string | null;
        readonly markerRetiredAt: number | null; readonly generation: number; readonly updatedAt: number }
    | { readonly read: 'malformed' | 'unreadable' };
  readonly journal:
    | { readonly read: 'ok'; readonly max: number }
    | { readonly read: 'missing' | 'malformed' | 'unreadable' | 'not-regular' };
  readonly control:
    | { readonly state: 'coherent'; readonly bootstrap: boolean }
    | { readonly state: 'mismatch'; readonly journal: 'ahead' | 'behind' }
    | { readonly state: 'unmeasurable' };
  readonly effective: {
    readonly state: 'live' | 'shadowed' | 'paused' | 'safety-stopped' | 'not-running' | 'unknown-fleet';
    readonly armedBy: CollectArmedBy;
  };
  readonly marker: { readonly listing: 'stands' | 'absent' | 'unmeasured'; readonly latch: 'set' | 'unset' | 'unmeasured' };
  readonly node:
    | { readonly state: 'known'; readonly nodeId: string; readonly measuredAt: number;
        readonly stored: 'none' | 'this' | 'other' | 'unread' }
    | { readonly state: 'unmeasured' | 'collision'; readonly stored: 'none' | 'set' | 'unread' };
  readonly caps: { readonly collect: boolean; readonly reclaimPause: boolean };
  readonly attention: { readonly wouldCollect: number; readonly held: number; readonly boxLines: number } | null;
  readonly remedy: string | null;
  readonly notice: string | null;
}

/** The 409 confirm body (§5.6): the facts the confirm sheet names, and the key a re-POST sends back as `confirm`.
 *  `confirm-stale` carries FRESH facts and a fresh key. The key also covers the server's boot nonce and the connection
 *  epoch, which the wire never carries. `repair` names a journal that disagrees with the database, which a confirmed
 *  Live repairs. */
export interface CollectLaneConfirmRequired {
  readonly ok: false;
  readonly error: 'confirm-required' | 'confirm-stale';
  readonly confirmKey: string;
  readonly facts: {
    readonly node: { readonly nodeId: string; readonly measuredAt: number };
    readonly caps: { readonly collect: boolean; readonly reclaimPause: boolean };
    readonly paused: boolean;
    readonly marker: 'stands' | 'absent';
    readonly repair: 'journal-ahead' | 'journal-behind' | null;
    readonly attention: { readonly wouldCollect: number; readonly held: number; readonly boxLines: number } | null;
  };
}

/** The 200 answer of the three dialog answers (an option row, the own words, a multiSelect set; all on
 *  `POST /api/questions/session-<id>/answer` since W7 C7p retired `/api/sessions/:id/dialog`, `/dialog/text` and `/dialog/multi`):
 *  the screen the pane settled on after the answer's last key (decision `ask-answer-returns-next-screen`).
 *  - `next` a Dialog: the pane moved to that menu (the next question, or the review screen an ask ends on);
 *  - `next: null`: no menu is on screen any more (the ask was submitted or declined);
 *  - `next` absent: the pane had not settled on another screen within the route's budget, or the route predates this
 *    field. The caller then waits for the session stream's next `dialog` frame, as it always did.
 *  Additive: a client that ignores it keeps the old behaviour. The answering sheet applies it at once, so the next
 *  screen never waits on the stream's 2 s poll, or on a poll that captured nothing (the 2026-10-16 report). */
export interface DialogAnswered {
  readonly ok: true;
  readonly next?: Dialog | null;
}

/** Every refusal the option-row answer (`POST /api/questions/session-<id>/answer`) answers with (`answerDialog`, `server/src/inject/send.ts`), each a 409.
 *  Spelled once, as a total table's keys, and the list derived: a code that leaves the union and stays here, or joins it
 *  without a row here, is a compile error.
 *  - `not-alive`: the pane could not be captured.
 *  - `stale-dialog`: no menu is on screen, or not the one the caller was shown.
 *  - `walk-failed`: the re-captured pane does not show the cursor on the requested row, so no Enter was sent.
 *  - `free-text-row` (D-5045): the requested row is an AskUserQuestion's free-text row (`shared/ask-menu.ts`, read by
 *    `freeTextRow`). Enter on it while it is empty rejects the whole ask, so it is refused before any key, and again on
 *    the screen the walk lands on, before Enter. A row that already holds text is refused too: this route never submits
 *    typed text.
 *  - `unparsed-dialog`: the menu on screen (before the walk, or where it landed) did not parse (`parsed: false`), so
 *    nothing proves where the cursor is. A multiSelect AskUserQuestion is one: Enter there toggles or commits rather
 *    than answering, so it is refused with no key; the multiSelect answer (`POST /api/questions/session-<id>/answer`, `multi: true`) answers it (D-5048). */
export type DialogRefuseCode = 'not-alive' | 'stale-dialog' | 'walk-failed' | 'free-text-row' | 'unparsed-dialog';
const DIALOG_REFUSE_CODE_MAP: Readonly<Record<DialogRefuseCode, true>> = {
  'not-alive': true, 'stale-dialog': true, 'walk-failed': true, 'free-text-row': true, 'unparsed-dialog': true,
};
export const DIALOG_REFUSE_CODES: readonly DialogRefuseCode[] =
  Object.keys(DIALOG_REFUSE_CODE_MAP) as DialogRefuseCode[];

/** The longest own-words answer the server types (D-5047; `POST /api/questions/session-<id>/answer` with `text`, the
 *  retired `POST /api/sessions/:id/dialog/text` until W7 C7p), in UTF-16 code units (`String.length`).
 *  Measured on Claude Code 2.1.300 at 220x50: a 1000-character single-line answer, sent as one literal, arrived byte for
 *  byte, painted as 5 rows with the question still inside the 50-row capture, so its echo could be proved. Nothing
 *  longer was measured. A taller row can push the question out of the capture, and then no echo proves anything. */
export const DIALOG_TEXT_MAX = 1000;

/** A character the free-text route will not type. A control character types a KEY into the row, not text: the C0
 *  range (newline, Tab, Escape, and ctrl+g, which opens the external editor), DEL, and the C1 range, whose U+009B is an
 *  8-bit CSI. U+2028 and U+2029 are line breaks, and the answer is one line. */
const DIALOG_TEXT_CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** Will the own-words answer (`POST /api/questions/session-<id>/answer` with `text`; `/dialog/text` until W7 C7p)
 *  type `text` (D-5047)? Not blank once trimmed, one line, no control
 *  character, at most `DIALOG_TEXT_MAX`. The route answers 400 `bad-text` otherwise, before it captures the pane. */
export function isDialogText(text: string): boolean {
  return text.trim() !== '' && text.length <= DIALOG_TEXT_MAX && !DIALOG_TEXT_CONTROL_RE.test(text);
}

/** Every refusal the own-words answer (`POST /api/questions/session-<id>/answer` with `text`; `/dialog/text` until
 *  W7 C7p) answers with (`answerDialogText`, `server/src/inject/send.ts`,
 *  D-5047). `bad-text` is a 400; the rest are 409s. Spelled once, as a total table's keys, and the list derived.
 *  - `bad-text`: `isDialogText` refuses the text. Nothing was captured or pressed.
 *  - `not-alive`: the pane could not be captured.
 *  - `stale-dialog`: no menu is on screen, or not the one the caller was shown. Typing changes a dialog's id (it hashes
 *    the labels, and the row's label becomes the text), so a retry names the id the stream shows after the typing.
 *  - `not-free-text`: the requested row is not a single-select AskUserQuestion's free-text row, or it already holds
 *    text other than this text (typing would append to it). A row holding exactly this text is not refused: the route
 *    proves it and presses Enter without typing, which recovers a send that typed but never proved its echo.
 *  - `focus-failed`: after the walk, a capture did not show the same title, the cursor on the row, the row still empty
 *    (or still holding exactly this text), and the footer's edit hint. Nothing was typed.
 *  - `echo-failed`: the text was sent, but no capture showed the same title, the cursor still on the row, and the row
 *    holding exactly this text. Enter was NOT pressed, because Enter on an empty free-text row rejects the whole ask.
 *    The text may be left in the row, and a retry with the same text submits it. */
export type DialogTextRefuseCode =
  'bad-text' | 'not-alive' | 'stale-dialog' | 'not-free-text' | 'focus-failed' | 'echo-failed';
const DIALOG_TEXT_REFUSE_CODE_MAP: Readonly<Record<DialogTextRefuseCode, true>> = {
  'bad-text': true, 'not-alive': true, 'stale-dialog': true, 'not-free-text': true, 'focus-failed': true,
  'echo-failed': true,
};
export const DIALOG_TEXT_REFUSE_CODES: readonly DialogTextRefuseCode[] =
  Object.keys(DIALOG_TEXT_REFUSE_CODE_MAP) as DialogTextRefuseCode[];

/** The highest digit the multiSelect answer (`POST /api/questions/session-<id>/answer`, `multi: true`) sends (D-5048). A box is toggled by its own digit, and an
 *  AskUserQuestion question has at most four options, so 9 is never the binding limit. */
const DIALOG_MULTI_MAX_INDEX = 9;

/** Will the multiSelect answer (`POST /api/questions/session-<id>/answer`, `multi: true`) send `indexes` (D-5048)? A non-empty list of distinct whole numbers, each
 *  from 1 to 9: the printed digits of the boxes to leave ticked. Empty is refused because Tab on a question with no box
 *  ticked skips it (measured), which is not an answer. The route answers 400 `bad-indexes` otherwise, before it captures
 *  the pane. Whether each index is one of the question's own options is the pane's to say (409 `not-an-option`). */
export function isDialogMultiIndexes(indexes: readonly number[]): boolean {
  return indexes.length > 0 &&
    new Set(indexes).size === indexes.length &&
    indexes.every((i) => Number.isInteger(i) && i >= 1 && i <= DIALOG_MULTI_MAX_INDEX);
}

/** Every refusal the multiSelect answer (`POST /api/questions/session-<id>/answer`, `multi: true`) answers with (`answerDialogMulti`, `server/src/inject/send.ts`,
 *  D-5048). `bad-indexes` is a 400; the rest are 409s. Spelled once, as a total table's keys, and the list derived.
 *  - `bad-indexes`: `isDialogMultiIndexes` refuses the set. Nothing was captured or pressed.
 *  - `not-alive`: the pane could not be captured.
 *  - `stale-dialog`: no menu is on screen, or not the one the caller was shown.
 *  - `not-multiselect`: the menu is not a multiSelect question this route can read (`Dialog.multi` absent): a
 *    single-select menu, the review screen, or a multi-select painted with no `Next`/`Submit` row.
 *  - `not-an-option`: an index is not one of the question's own options: the free-text row (free text inside a
 *    multiSelect question is not answered here in v1), `Chat about this`, or a row past the menu.
 *  - `free-text-ticked`: the free-text row's box is ticked. Tab would commit it with the options, so nothing is sent.
 *  - `cursor-not-on-option`: the cursor is not on one of the question's options, or the footer shows the edit hint.
 *    Measured: with the cursor on the free-text row a digit is TYPED into it, and Tab on the `Next` row after a walk
 *    through the free-text row was swallowed. Nothing was pressed.
 *  - `ticks-failed`: digits were sent, but no capture showed the same question with exactly the wanted boxes ticked,
 *    the free-text box clear, the cursor where it was and no edit hint. Tab was NOT pressed. Boxes may be left part
 *    toggled; a retry with the same set sends only the digits still needed.
 *  - `commit-failed`: Tab was pressed after the ticks were proved, but no capture showed the screen move on. */
export type DialogMultiRefuseCode =
  | 'bad-indexes' | 'not-alive' | 'stale-dialog' | 'not-multiselect' | 'not-an-option' | 'free-text-ticked'
  | 'cursor-not-on-option' | 'ticks-failed' | 'commit-failed';
const DIALOG_MULTI_REFUSE_CODE_MAP: Readonly<Record<DialogMultiRefuseCode, true>> = {
  'bad-indexes': true, 'not-alive': true, 'stale-dialog': true, 'not-multiselect': true, 'not-an-option': true,
  'free-text-ticked': true, 'cursor-not-on-option': true, 'ticks-failed': true, 'commit-failed': true,
};
export const DIALOG_MULTI_REFUSE_CODES: readonly DialogMultiRefuseCode[] =
  Object.keys(DIALOG_MULTI_REFUSE_CODE_MAP) as DialogMultiRefuseCode[];

/** The most tabs `POST /api/sessions/:id/dialog/tab` will count to (decision `ask-dialog-tab-route`). Claude Code's
 *  AskUserQuestion takes at most four questions; this is slack for a build that takes more, not a measured limit. */
export const DIALOG_TAB_MAX = 16;

/** Where `POST /api/sessions/:id/dialog/tab` moves the pane: one tab back or on (`prev`/`next`, the arrow keys), to the
 *  review screen (`submit`, the `✔ Submit` tab), or to question tab `k` (1-based, a tab-strip chip). */
export type DialogTabTarget = 'prev' | 'next' | 'submit' | number;

/** The body of `POST /api/sessions/:id/dialog/tab`. `from` is the 1-based tab the caller believes is up, sent with a
 *  numbered target: the pane marks its active tab by colour alone, so a plain capture cannot say. The server ignores it
 *  on the review screen, which it can tell, and every step it takes is proved by a new screen either way. */
export interface DialogTabRequest {
  readonly dialogId: string;
  readonly to: DialogTabTarget;
  readonly from?: number;
}

const isTabNumber = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= DIALOG_TAB_MAX;

/** Is `body` a `DialogTabRequest` the route will act on? A numbered target needs `from`, unless the pane is on the
 *  review (the route checks that once it has captured). The route answers 400 `bad-request` otherwise. */
export function isDialogTab(body: unknown): body is DialogTabRequest {
  if (typeof body !== 'object' || body === null) return false;
  const { dialogId, to, from } = body as Record<string, unknown>;
  if (typeof dialogId !== 'string' || dialogId === '') return false;
  if (from !== undefined && !isTabNumber(from)) return false;
  return to === 'prev' || to === 'next' || to === 'submit' || isTabNumber(to);
}

/** Every refusal `POST /api/sessions/:id/dialog/tab` answers with (`moveDialogTab`, `server/src/inject/send.ts`), each a
 *  409 except `bad-request` (400). No refusal ever pressed Enter: a tab move sends arrows only.
 *  - `bad-request`: `isDialogTab` refuses the body, or a numbered target came with no `from` on a question screen, or
 *    names a tab the row does not have. Nothing was pressed.
 *  - `not-alive`: the pane could not be captured.
 *  - `stale-dialog`: no menu is on screen, or not the one the caller was shown. Nothing was pressed.
 *  - `no-tabs`: the screen paints no tab row (`parseAskTabs`): a one-question single-select ask, or no ask at all.
 *  - `unparsed-dialog`: the screen did not parse and is no multiSelect question either, so nothing proves where the
 *    cursor is. Nothing was pressed.
 *  - `walk-failed`: the cursor sat on the free-text row or below it, where Claude Code swallows ←/→ (measured on 2.1.296
 *    and 2.1.302), and a walk Up did not land it on row 1. No arrow across tabs was pressed.
 *  - `no-move`: an arrow was pressed and no capture showed another screen within the budget: an edge (← on the first
 *    question, measured as a no-op), a pane that ignored it, or two tabs that read exactly alike.
 *  - `menu-gone`: a capture after an arrow showed no menu at all. */
export type DialogTabRefuseCode =
  | 'bad-request' | 'not-alive' | 'stale-dialog' | 'no-tabs' | 'unparsed-dialog' | 'walk-failed' | 'no-move'
  | 'menu-gone';
const DIALOG_TAB_REFUSE_CODE_MAP: Readonly<Record<DialogTabRefuseCode, true>> = {
  'bad-request': true, 'not-alive': true, 'stale-dialog': true, 'no-tabs': true, 'unparsed-dialog': true,
  'walk-failed': true, 'no-move': true, 'menu-gone': true,
};
export const DIALOG_TAB_REFUSE_CODES: readonly DialogTabRefuseCode[] =
  Object.keys(DIALOG_TAB_REFUSE_CODE_MAP) as DialogTabRefuseCode[];

/** The 200 answer of `POST /api/sessions/:id/dialog/tab`: the screen the pane settled on, always a menu. */
export interface DialogTabMoved {
  readonly ok: true;
  readonly next: Dialog;
}

/** `POST /api/sessions/:id/interrupt`'s refusal codes, each a `409` with zero keys pressed (`interrupt`,
 *  `server/src/inject/send.ts`):
 *  - `not-alive`: no pane to press a key in.
 *  - `not-busy`: no turn measured — an idle live word, or one that could not be read (D-115's asymmetry: an unread
 *    word withholds the key).
 *  - `background-only` (D-5236): the main loop is idle over background work Escape would not stop — the live word
 *    `busy` after a main Stop that left delegated work running (the body carries its `count` and `kinds`), or the
 *    live word `shell` (`count: null`, no kinds). Never with a pane menu pending. */
export type InterruptRefusal = 'not-alive' | 'not-busy' | 'background-only';
const INTERRUPT_REFUSAL_MAP: Readonly<Record<InterruptRefusal, true>> = {
  'not-alive': true, 'not-busy': true, 'background-only': true,
};
export const INTERRUPT_REFUSALS: readonly InterruptRefusal[] = Object.keys(INTERRUPT_REFUSAL_MAP) as InterruptRefusal[];
/** The interrupt route's refusal body. */
export type InterruptRefusalBody =
  | { ok: false; error: 'not-alive' | 'not-busy' }
  | { ok: false; error: 'background-only'; count: number | null; kinds: string[] };
/** D-5236: the ONE reader of a `background-only` refusal body, for the PWA. Anything else — another code, an older
 *  server's body, a malformed count or kinds — is null, and the caller keeps its generic 409 words. */
export function backgroundOnlyRefusal(body: unknown): { count: number | null; kinds: string[] } | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (b['error'] !== 'background-only') return null;
  const count = b['count'];
  const kinds = b['kinds'];
  if (count !== null && !(typeof count === 'number' && Number.isInteger(count) && count > 0)) return null;
  if (!Array.isArray(kinds) || !kinds.every((k) => typeof k === 'string')) return null;
  return { count, kinds: kinds as string[] };
}

// ── The server's capability words (D-5232's mechanism; plan 2026-10-16, Task 9b; spec §6.1) ─────────────────────
// APPENDED at the very end, because the manual and the specs cite this file by line.
//
// A fleet-side change that alters what an EXISTING hookstate field means is safe only behind the server half that
// reads the new meaning (D-5232's carry, D-5239's compaction skip). No rollout form holds that order for every mover
// (the `auto` dispatcher and the one-tap move fleet nodes first, `deploy.sh` and a hand-run `ccrc update` follow no
// order, a server can be rolled back or restore itself after a failed health gate). So the server ADVERTISES what it
// reads, as words in `GET /health`'s additive `caps`; the fleet box records them in `~/.ccrc/<SERVER_CAPS_FILE>`
// (written every minute by `ccd/ccd-update-sync` on a `fleet` node, by the server process itself on a `server` or
// `both` node, `server/src/update/serverCaps.ts`); and the hook engages a gated arm only while that file is whole,
// current within `SERVER_CAPS_LEASE_S` by its own clock and lists the arm's word. Absent, stale, torn or unlisted
// reads as "not advertised", and the arm writes exactly what it writes today.
//
// A WORD IS ADDED BY THE CHANGE THAT BUILDS WHAT IT NAMES (or, for what was built before this list existed, by the
// change that creates the list), cut after everything the word promises, so a server cannot advertise a word without
// all of it. A word is never reused for a different promise: a changed promise is a new word (`-v2`).
//
// The bash spellings are documented second copies, held equal by tests that iterate over these values: the word
// grammar and the file's name in `ccd/ccd-update-sync` (`server-caps.test.ts`, `ccd-update-sync.test.ts`), and,
// from Tasks 2 and 10, the file's name, the lease and the grammar in `ccd/session-hook.sh`.

/** One capability word the server advertises. Spelled once, as the keys of `SERVER_CAP_MAP`. */
export type ServerCap = 'dispatch-live-gate-v1' | 'hook-main-state-v1' | 'ask-pairing-v1' | 'questions-v1' | 'review-rounds-v1' | 'goals-read-v1' | 'calls-v1' | 'plan-v1'
  | 'timers-v1' | 'push-outbox-v1' | 'plan-phases-v1' | 'plan-inbound-v1' | 'plan-ticket-done-v1' | 'continuity-v1' | 'overlord-v1' | 'overlord-readers-v1' | 'work-state-v1';

/** Every word, with what it promises. The value is `true`; the promise is the comment, which a word's reader may
 *  rely on and nothing weaker. `PR_REASON_MAP`'s idiom: a word added to `ServerCap` and not here is TS2741. */
const SERVER_CAP_MAP: Readonly<Record<ServerCap, true>> = {
  /** D-5238 (Task 9): the dispatch resume arm types `/clear` only when the fail-closed turn verdict
   *  (`turnVerdictFor`, `server/src/turnverdict.ts`) reads `idle`, at the gate and again immediately before the act;
   *  `busy` refuses `worker-busy`, `unmeasured` refuses `status-unmeasurable` (or `worker-starting` after an `ensure`
   *  that started the pane). So a hook `done` standing over a busy pane (D-5239's compaction skip) can never be read
   *  by this server as a session safe to `/clear`. Added by Task 9b (the change that creates this list), cut after
   *  Task 9 merged; `dispatch-live-gate.test.ts` pins the word beside the gate it names. */
  'dispatch-live-gate-v1': true,
  /** D-5232 (Task 2): this server reads a hook `done` that stands through delegated work, which is what the fleet's
   *  hook writes once it sees this word (an agent event keeps the main state and writes `aliveAt`). It promises three
   *  readers together, on this server: Task 1's `!delegated` rung (D-5231: a `done` over delegated background work
   *  shows `working · N in background`, never idle), Task 9's live dispatch gate (D-5238: such a `done` over a busy
   *  pane is never `/clear`ed), and Task 2's stall clocks (`stallHookActivityAt`, `server/src/coord/stall.ts`: the
   *  frozen arm and the `delegates` hold read `aliveAt`, so subagent activity still counts once agent events stop
   *  moving `updatedAt`). The promise holds because the change adding this word is cut after Tasks 1 and 9 merged
   *  (it edits `bucket.test.ts` on Task 1's `background` and Task 9's `dispatch-live-gate.test.ts`) and carries the
   *  stall clocks itself; `stall-verdict.test.ts` pins them beside the word. */
  'hook-main-state-v1': true,
  /** D-7031 (Task Q3g, ARCH-58's server half): this server's session stream carries `pairing` (`AskPairing`) at the top
   *  level of its `ask` and `dialog` frames, computed by `server/src/pane/askPairing.ts#pairEnvelope` from the envelope
   *  and the dialog that stream last sent, and held equal to `pwa/src/session/askLive.ts` over Q3a's corpus
   *  (`ask-pairing.test.ts`). Absent when either side is absent or the envelope is an approval; never a new frame, and
   *  never inside `dialog`. W7 gates its client on this word before it reads the field and deletes its own pairing.
   *  Added by the change that builds the field and its two senders, cut after both. */
  'ask-pairing-v1': true,
  /** D-7030 (Task Q3f, ARCH-57's server half): this server answers the `/api/questions/:id/*` door family in
   *  `coord/routes.ts`, behind its one gate: `POST /api/questions/session-<id>/answer` for the operator (an ask by option
   *  index, a dialog's row, its free-text row or a multiSelect set; session-gated, origin-checked, the session id gated
   *  by `knownId`), and `POST /api/questions/<ask|approval>-<n>/rule` and `/release` for the claimant (box token,
   *  attribution, the stored parent; the signing unchanged), each answering what the old door it replaced answered, byte
   *  for byte, with `400 kind-mismatch` for an id or body of the other principal's kind. The old doors stayed, as
   *  aliases into the same cores, until W7 C7p (D-7194) retired the operator's and K5 Q3l (D-7324) the claimant's;
   *  since Q3l `ccrc-api` refuses a server whose current cap file omits this word (`no-questions-door`, D-7328). W7 gates its client on this word before it calls a door of the family. Added by the change
   *  that builds the family, cut after its routes, cores and aliases. */
  'questions-v1': true,
  /** D-8125: this server answers `POST /api/runs/:id/review-rounds`, the coordinator's bounded lift of a work run's
   *  review-round cap, as specified (the run's claiming or programme coordinator, a reason, `REVIEW_ROUND_CAP` more
   *  rounds, journalled, the operator's ask closed). Added by the change that builds the door, cut after it. */
  'review-rounds-v1': true,
  /** D-8126 (autonomy-default wave A2): this server answers `GET /api/programmes/:slug/goals` to the box token as well as to a
   *  session (`ledgersRoutes.ts`, the same answer to both: the pin, `doneWhen` and the open items' `id, kind, title,
   *  neededBy` and nothing more). `ccrc-api goals show` refuses `unsupported`, unsent, when a current cap file omits this
   *  word. Added by the change that builds the dual-credential read, cut after it. */
  'goals-read-v1': true,
  /** D-8126 (autonomy-default wave A3): this server answers `POST /api/coord/programmes/:slug/calls` (`coordCallsRoute.ts`) with the box
   *  token, the attribution pair and ownership, and stores the call in `coordinator_calls`. `ccrc-api calls record` refuses
   *  `unsupported`, unsent, when a current cap file omits this word. Added by the change that builds the client row, cut after the route. */
  'calls-v1': true,
  /** D-8181 (Linear hierarchy wave 2): this server answers the plan verbs (`plan put`, `plan show`, `plan close` and their
   *  siblings, `server/src/coord/planRoutes.ts`) and refuses a `runs open` the plan refuses (`wave-epic-mismatch`,
   *  `plan-missing`, `reserved-programme`, `ticket-unavailable`, `plan-closed`). `ccrc-api plan` refuses `no-plan-door`,
   *  unsent, when a current cap file omits this word. Added by the change that builds the plan routes, cut after them. */
  'plan-v1': true,
  /** W1a: the timer doors, the timers lane and `ccrc-api timer` (Overlord timers piece). `ccrc-api timer` refuses
   *  `capability-missing`, unsent, when a current cap file omits this word. Added by the change that builds the client. */
  'timers-v1': true,
  /** Overlord W1, the push outbox (H18; Table 11.1d): every push sent through deps that carry the store and the time ports
   *  has a `push_outbox` row, or is logged as unwritable; an ask released by one of its three moves (the mint, the lapse,
   *  the decline), or an item shown at its raise, its toggle to blocking or the held drain, carries `reachedOperatorAt` and
   *  one row written in that move's transaction, with or without a push service. The lapse's `push-and-drop` and the
   *  hold-failure fallback send an unbound push, with no stamp. A claimed attempt is never retried. W3's hold arming reads
   *  it. Added by the change that moves every push behind the one sender, cut after every site writes rows. */
  'push-outbox-v1': true,
  /** Programme work map WM0 (D-8715): `plan put` takes and stores `phases`, `plan show` answers them (`PlanView.phases`), and
   *  this server answers `POST /api/programmes/:slug/plan/phases/refs` (`plan phase-ref`: add, remove, carry; `unknown-ref`,
   *  `bad-carry`). `ccrc-api plan phase-ref` refuses `capability-missing`, unsent, when a current cap file omits this word.
   *  Added by the change that builds the route and the client row, cut after them. */
  'plan-phases-v1': true, 'plan-inbound-v1': true,   // plan-inbound-v1 (D-8736): `plan take` and `plan triage` answer; `ccrc-api` refuses both `capability-missing` without it
  /** Programme work map WM1 (D-8727): this server stores a ticket's done time and evidence (`plan_tickets.doneAt` and
   *  `doneEvidence`), answers `POST /api/programmes/:slug/plan/tickets/done` (`plan ticket-done`; `evidence-unverified`),
   *  and refuses `ticket-required` at `runs open` in a phased plan. `ccrc-api plan ticket-done` refuses
   *  `capability-missing`, unsent, when a current cap file omits this word. Added by the change that builds the route and
   *  the client row, cut after them. */
  'plan-ticket-done-v1': true,
  /** Overlord W1 (Q33, gates B's R1; door process B1): this server runs the Overlord gate at the continuity start doors with
   *  the witness bound (`continuity/witnessPorts.ts`), so a designated Overlord's writes are fenced and witnessed, and the
   *  designation doors may designate and rebind (`DESIGNATE_SERVER_WORDS`). Added by the change that binds the witness, cut
   *  after it: without the binding, every write door and each card's last page would refuse 502 at step 7a.
   *
   *  `overlord-v1` (Overlord W1, Table 11.1d; on this line because the growth cap allows no new one): the Overlord's own
   *  doors pass step 2 of the gate (the designated session only; step 1 still refuses every other caller), `ccrc-api`'s
   *  Overlord rows send rather than refuse `capability-missing` unsent, the card door renders the Overlord's W1 card, and the
   *  console draws the Overlord. Added by the change that completes W1, cut after every other W1 piece.
   *
   *  `overlord-readers-v1` (Overlord W2r PR 1, C94; on this line for the growth cap): the Overlord's five reader doors
   *  (`coord/overlordReaderRoutes.ts`: documents, one item, a programme's story, the landing line, the feed) pass step 2 of the
   *  gate, and `ccrc-api`'s five reader rows send rather than refuse `capability-missing` unsent.
   *
   *  `work-state-v1` (collaboration section 3, D-9401; on this line because a cap word rides an existing line): this server
   *  answers the work state's two doors (`POST` and `GET /api/sessions/:id/work-state`) and the hook's `?form=hook` answer
   *  (`{ok, part:'work-state', dark:true}` while the work-state Shadow lanes row is not live), `ccrc-api`'s `work-state`
   *  rows send rather than refuse `capability-missing` unsent, and the session hook's work-state slot asks it. Listed only
   *  once the doors, the client rows and the hook's print all exist. */
  'continuity-v1': true, 'overlord-v1': true, 'overlord-readers-v1': true, 'work-state-v1': true,
};

/** The words this server advertises, in `GET /health`'s `caps`, and in the file a `server` or `both` node writes. */
export const SERVER_CAPS: readonly ServerCap[] = Object.keys(SERVER_CAP_MAP) as ServerCap[];

/** The file's name, under `~/.ccrc` (the node's ccrc directory). */
export const SERVER_CAPS_FILE = 'server-caps';

/** How old the file's `at` may be, in seconds by the READER's clock, before it reads as not advertised: three
 *  periods of the one-minute writers, so one missed write never turns an arm off. A server rolled back below a word
 *  turns its arm off within this lease on a `server` or `both` node (an older server never rewrites the file). */
export const SERVER_CAPS_LEASE_S = 180;

/** The period, in seconds, of the box settings timer: `deploy/systemd/ccrc-settings.timer`'s `OnUnitActiveSec` (D-6915), which a
 *  test reads back from the unit file. The record `ccrc settings --write` leaves in `~/.ccrc/box-settings.json` is as old as this
 *  at most while the timer runs, so a reader that judges one stale does so in multiples of it. */
export const BOX_SETTINGS_TIMER_S = 300;

/** How old a record may be, in seconds by the console's clock, before the card marks it stale: three timer periods, so one missed
 *  write never turns it amber. */
export const BOX_SETTINGS_STALE_S = 3 * BOX_SETTINGS_TIMER_S;

/** How far ahead of the console's clock a record's `at` may be before the console shows no settings (`clock-ahead`): a separate
 *  safety bound, not tied to the timer's period. */
export const BOX_SETTINGS_CLOCK_AHEAD_S = 300;

/** One word's grammar. The file is three `\n`-terminated lines: `at <1–11 digits>` (unix seconds, the writer's
 *  clock), `caps` followed by zero or more words separated by single spaces, `end`. */
const SERVER_CAP_WORD_RE = /^[a-z0-9-]{1,64}$/;
const SERVER_CAPS_AT_RE = /^at ([0-9]{1,11})$/;
const SERVER_CAPS_CAPS_RE = /^caps((?: [a-z0-9-]{1,64})*)$/;

/** Is `w` a word the file's grammar admits? */
export function isServerCapWord(w: string): boolean {
  return SERVER_CAP_WORD_RE.test(w);
}

/** The file's three lines. Pure. Throws `RangeError` on a word the grammar refuses or an `atS` that is not a whole
 *  number of 1–11 digits: a document the reader would refuse is never rendered. */
export function renderServerCaps(words: readonly string[], atS: number): string {
  if (!Number.isSafeInteger(atS) || atS < 0 || String(atS).length > 11) {
    throw new RangeError(`server-caps: at ${String(atS)} is not unix seconds of 1 to 11 digits`);
  }
  for (const w of words) {
    if (!isServerCapWord(w)) throw new RangeError(`server-caps: ${JSON.stringify(w)} is not a capability word`);
  }
  return `at ${atS}\ncaps${words.map((w) => ` ${w}`).join('')}\nend\n`;
}

/** `parseServerCaps`'s answer. Each refusal is its own reason, never folded into another:
 *  - `torn`: fewer than three whole lines, every whole line on its grammar (a write cut short, `end` missing);
 *  - `malformed`: a whole line off its grammar (a bad word, a 12-digit `at`), or anything after `end`;
 *  - `stale`: `at` more than `SERVER_CAPS_LEASE_S` before `nowS`;
 *  - `future`: `at` after `nowS`. */
export type ServerCapsParse =
  | { ok: true; at: number; words: string[] }
  | { ok: false; why: 'torn' | 'malformed' | 'stale' | 'future' };

/** The reader of the file's grammar, by `nowS` (unix seconds, the reader's own clock). Pure. */
export function parseServerCaps(text: string, nowS: number): ServerCapsParse {
  const parts = text.split('\n');
  const whole = parts.slice(0, -1);          // every line that ended in `\n`
  const rest = parts[parts.length - 1]!;     // what follows the last `\n` ('' in a whole document)
  if (whole.length > 3 || (whole.length === 3 && rest !== '')) return { ok: false, why: 'malformed' };
  const grammar = [SERVER_CAPS_AT_RE, SERVER_CAPS_CAPS_RE, /^end$/];
  for (let i = 0; i < whole.length; i++) {
    if (!grammar[i]!.test(whole[i]!)) return { ok: false, why: 'malformed' };
  }
  if (whole.length < 3) return { ok: false, why: 'torn' };
  const at = Number(SERVER_CAPS_AT_RE.exec(whole[0]!)![1]);
  const words = SERVER_CAPS_CAPS_RE.exec(whole[1]!)![1]!.split(' ').filter((w) => w !== '');
  if (at > nowS) return { ok: false, why: 'future' };
  if (nowS - at > SERVER_CAPS_LEASE_S) return { ok: false, why: 'stale' };
  return { ok: true, at, words };
}

/** Why an ask row was MINTED `released` rather than held (D-5290,
 *  coordinator-first routing spec §5.2) — the row's `releaseReason`, `null`
 *  on every row the hold minted. Rides `GET /api/asks` as an additive field.
 *
 *  D-5530 (cross-project-claimant-holds-asks, the operator's ruling of
 *  2026-10-18): an ask is held for the child's run's recorded claimant
 *  wherever that claimant sits, so no reason compares projects. Every reason
 *  below is a fail-closed release to the operator:
 *
 *  `parent-not-live`          the parent has no registry row, is archived or
 *                             stopped, or the dead-coordinator predicate
 *                             measures it dead.
 *  `parent-unmeasured`        the parent could not be measured (the claimant
 *                             ladder answered `unmeasurable`): doubt, never a
 *                             hold.
 *  `run-unclaimed`            the child's run records no claimant (a
 *                             reconstructed programme's), so nobody is held for.
 *  `run-other-programme`      the run the child's mark names is claimed by
 *                             someone other than the claimant of the newest
 *                             open run naming the child: the child belongs to
 *                             another programme's coordinator.
 *  `run-unattributed`         D-5531: the run the child's mark names records
 *                             a claimant nobody ATTRIBUTED — journaled
 *                             `unattributed` (opened with no `claimedByUuid`
 *                             before the fleet carried the client), or with no
 *                             `coordProject` stamp (opened before the
 *                             attributed binding). A recorded claimedBy alone
 *                             is not a parent.
 *  `parent-project-mismatch`  READ ONLY since D-5530: an older build wrote it
 *                             when the claimant was a session of another
 *                             project. Never written again; a row carrying it
 *                             stays refused to the parent and unlisted.
 *  `unknown`                  a token this build does not know, read off disk;
 *                             never written. */
export type AskReleaseReason =
  | 'parent-not-live' | 'parent-unmeasured' | 'run-unclaimed' | 'run-other-programme'
  | 'run-unattributed' | 'parent-project-mismatch' | 'unknown';

/** The reasons a mint may WRITE (D-5530): every `AskReleaseReason` but the
 *  read-only legacy word and the reader's degrade. */
export type AskMintReleaseReason = Exclude<AskReleaseReason, 'parent-project-mismatch' | 'unknown'>;

export const ASK_RELEASE_REASON_MAP: Record<AskReleaseReason, true> = {
  'parent-not-live': true, 'parent-unmeasured': true, 'run-unclaimed': true, 'run-other-programme': true,
  'run-unattributed': true, 'parent-project-mismatch': true, unknown: true,
};

export function isAskReleaseReason(v: unknown): v is AskReleaseReason {
  return typeof v === 'string' && (Object.keys(ASK_RELEASE_REASON_MAP) as string[]).includes(v);
}

// ── Interrupt sources (D-5237's first half; plan 2026-10-16, Task 7; spec §5.5) ────────────────────────────────────
// APPENDED at the very end, for the reason the block above gives (the manual and the specs cite this file by line).
//
// Every Escape (or Ctrl-C) the console sends is recorded as a `NotifyEvent` of kind `interrupt`, recorded and never
// pushed, whose body is `source=<InterruptSource> outcome=<InterruptOutcome>` (`interruptEventBody`, the one writer;
// `parseInterruptEventBody`, the one reader). The route's three sources are the PWA's controls; the drawer's two are
// raw pty input frames that are exactly ESC or exactly Ctrl-C (`server/src/interruptlog.ts`); `unknown` is what any
// other or absent route `source` degrades to, and what a reader makes of a token it does not know.

/** Who sent the interrupt, and through which door. The value says which door may claim it: `route` sources arrive as
 *  `POST /api/sessions/:id/interrupt`'s optional `source`, `drawer` sources are only ever minted by the pty relay,
 *  and `unknown` is the degrade. */
const INTERRUPT_SOURCE_MAP = {
  keycap: 'route', 'escape-key': 'route', deny: 'route',
  'drawer-escape': 'drawer', 'drawer-ctrl-c': 'drawer',
  unknown: 'degrade',
} as const satisfies Record<string, 'route' | 'drawer' | 'degrade'>;
export type InterruptSource = keyof typeof INTERRUPT_SOURCE_MAP;
export const INTERRUPT_SOURCES: readonly InterruptSource[] = Object.keys(INTERRUPT_SOURCE_MAP) as InterruptSource[];
/** The sources a client may name in the interrupt route's body. */
export type InterruptRouteSource = { [K in InterruptSource]: (typeof INTERRUPT_SOURCE_MAP)[K] extends 'route' ? K : never }[InterruptSource];
export function isInterruptSource(v: unknown): v is InterruptSource {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(INTERRUPT_SOURCE_MAP, v);
}
/** The route's reader of its body's `source`: a route source is kept, anything else (absent, another type, a token
 *  this build does not know, or a drawer source no client may claim) is `unknown`, never a 400. */
export function interruptRouteSource(v: unknown): InterruptSource {
  return isInterruptSource(v) && INTERRUPT_SOURCE_MAP[v] === 'route' ? v : 'unknown';
}

/** What the interrupt did: `sent` (the key was pressed), or the route's refusal code (zero keys). */
export type InterruptOutcome = 'sent' | InterruptRefusal;
export function isInterruptOutcome(v: unknown): v is InterruptOutcome {
  return v === 'sent' || (typeof v === 'string' && (INTERRUPT_REFUSALS as readonly string[]).includes(v));
}
/** The one writer of an `interrupt` event's body. */
export function interruptEventBody(source: InterruptSource, outcome: InterruptOutcome): string {
  return `source=${source} outcome=${outcome}`;
}
/** The one reader of an `interrupt` event's body: null off its grammar; a token this build does not know is
 *  `unknown` (a newer server's source or outcome on an older client). */
export function parseInterruptEventBody(body: string): { source: InterruptSource; outcome: InterruptOutcome | 'unknown' } | null {
  const m = /^source=(\S+) outcome=(\S+)$/.exec(body);
  if (m === null) return null;
  return { source: isInterruptSource(m[1]) ? m[1] : 'unknown', outcome: isInterruptOutcome(m[2]) ? m[2] : 'unknown' };
}

/**
 * The swap route's refusal codes (D-5240, working-state spec §5.9): every `error` word `POST /api/sessions/:id/swap`
 * refuses a turn with, declared ONCE in `ARCHIVE_REFUSALS`' shape, and the same two words archive uses for the same
 * two facts, so a code means one thing whichever door sent it. The server sends `SWAP_REFUSALS.<name>` and the PWA
 * branches on it; neither spells one as a bare literal. ccd's own two refusals (`ccd: session-busy:` and `ccd:
 * status-unknown:`, `cmd_swap`'s manual gate) are spelled from these too (`ccdSwapRefusal`, `server/src/swapguard.ts`).
 *
 *   - `sessionBusy` — a turn MEASURED in progress (the server's fail-closed `turnVerdictFor`, before the queue or
 *     inside it, or ccd after both). `{interrupt:true}` consents; the turn in progress and its background tasks are lost.
 *   - `statusUnknown` — nobody could read the turn. No consent covers it: stop the session first, then swap.
 *   - `hibernated` (D-5242) — the row is asleep (`ccd hibernate`'s `.hibernated` stands): there is no running session to
 *     move, and no consent covers it. Answered before any turn read, and ccd's own `ccd: hibernated:` maps to it too.
 *
 * Appended at the end of this file, like `ARCHIVE_REFUSALS`, so no line the manual or a contract cites moves.
 */
export const SWAP_REFUSALS = {
  sessionBusy: ARCHIVE_REFUSALS.sessionBusy,
  statusUnknown: ARCHIVE_REFUSALS.statusUnknown,
  hibernated: 'hibernated',
} as const;
export type SwapRefusal = (typeof SWAP_REFUSALS)[keyof typeof SWAP_REFUSALS];

/** Every swap refusal code, DERIVED from `SWAP_REFUSALS` — never a second list. */
export const SWAP_REFUSAL_CODES: readonly SwapRefusal[] = Object.values(SWAP_REFUSALS);

export function isSwapRefusal(v: unknown): v is SwapRefusal {
  return typeof v === 'string' && (SWAP_REFUSAL_CODES as readonly string[]).includes(v);
}

// ── Delegation observation: the shared event and state vocabulary (delegation broker wave 3) ──────────────────────
// Declared ONCE, here, and derived everywhere else: each closed set is an `as const` array with its type read from
// it, and `single-definition.test.ts` fails the build on a second spelling. This block imports nothing (L0).
// Names and shapes are a contract between the hook, the server's reader and the later projection; never rename a
// property or collapse a union member.

/** The seven hook events a delegation spool line may carry. A closed set: a line whose `eventKind` is not one of
 *  these is not a delegation line. */
export const DELEGATION_EVENT_KINDS = [
  'SessionStart',
  'PreToolUse',
  'PostToolUse',
  'SubagentStart',
  'SubagentStop',
  'UserPromptSubmit',
  'SessionEnd',
] as const satisfies readonly HookEvent[];
export type DelegationEventKind = (typeof DELEGATION_EVENT_KINDS)[number];

/** Where an activity (a unit of delegated work the parent started) came from. `bash-worktree` is raw Bash use of
 *  a worktree; it maps to lease provenance `raw`. */
export const DELEGATION_ACTIVITY_SOURCE_KINDS = [
  'agent',
  'workflow',
  'bash-worktree',
] as const;
export type DelegationActivitySourceKind =
  (typeof DELEGATION_ACTIVITY_SOURCE_KINDS)[number];

/** Provenance of a lease. `attached` is representable in the complete migration; wave 3 has no writer for it. */
export const DELEGATION_LEASE_SOURCE_KINDS = [
  'agent',
  'workflow',
  'raw',
  'attached',
] as const;
export type DelegationLeaseSourceKind =
  (typeof DELEGATION_LEASE_SOURCE_KINDS)[number];

/** Whether the work is running. `unknown` is a measurement state, never a default for `ended`. */
export const DELEGATION_EXECUTION_STATES = ['active', 'ended', 'unknown'] as const;
export type DelegationExecutionState = (typeof DELEGATION_EXECUTION_STATES)[number];

/** Whether an activity is tied to a parent. `unmeasured` means the evidence to decide was unreadable or missing, and
 *  is never folded into `unresolved`. */
export const DELEGATION_PARENTAGE_STATES = [
  'linked', 'unresolved', 'conflicting', 'unmeasured',
] as const;
export type DelegationParentageState = (typeof DELEGATION_PARENTAGE_STATES)[number];

export const DELEGATION_WORKSPACE_STATES = [
  'none', 'provisioning', 'present', 'absent', 'unmeasured',
] as const;
export type DelegationWorkspaceState = (typeof DELEGATION_WORKSPACE_STATES)[number];

export const DELEGATION_DISPOSITIONS = [
  'ephemeral', 'adopted', 'retained', 'promoted',
] as const;
export type DelegationDisposition = (typeof DELEGATION_DISPOSITIONS)[number];

/** Cleanup progress. Wave 3 is report-only: no state here authorises an action by itself. */
export const DELEGATION_CLEANUP_STATES = [
  'not-due', 'pending', 'running', 'refused', 'reclaimed', 'unmeasured',
] as const;
export type DelegationCleanupState = (typeof DELEGATION_CLEANUP_STATES)[number];

export const DELEGATION_CLEANUP_POPULATIONS = [
  'ephemeral-lease',
] as const;
export type DelegationCleanupPopulation =
  (typeof DELEGATION_CLEANUP_POPULATIONS)[number];

export const DELEGATION_INTENT_SOURCES = [
  'explicit', 'run-owner', 'delegation-inferred', 'retained-lineage',
] as const;
export type DelegationIntentSource = (typeof DELEGATION_INTENT_SOURCES)[number];

export const DELEGATION_ATTEMPT_VERDICTS = [
  'linked', 'unresolved', 'conflicting', 'unmeasured',
] as const;
export type DelegationAttemptVerdict = (typeof DELEGATION_ATTEMPT_VERDICTS)[number];

// ── Delegation projection: the `delegation` frame (delegation broker wave 4, spec §5.8; D-6999, D-7002) ──────────────
// Declared ONCE, here; the server decides every word (`server/src/coord/delegation-projection.ts`) and a reader renders
// it. Each closed set has a sibling `Record<X, true>` map and a list derived from it. This block imports nothing (L0).

/** What the broker RECORDED about delegated work, decided at projection time and never stored. None of these words
 *  measures the helper itself (delegation visibility, spec §1), so no reader draws one as "running" or "recent".
 *  `live`: its end is not recorded and its parent is live in the incarnation that started it; execution is NOT
 *  confirmed. `stale`: its end is not recorded, and its parent is gone, dead or in another incarnation (its stop was
 *  not seen). `asleep`: its end is not recorded and its parent is hibernated (D-6908), so nothing is gone and nothing
 *  is measured. `ended`: its terminal evidence was seen. `unmeasured`: its execution state is `unknown`, its parent's
 *  incarnation was not measured, or its parent is in doubt (restarting, tmux did not answer, or an identity field
 *  unmeasured; D-6908). ADDITIVE: an older PWA reads a word it has never heard of as `unmeasured`. */
export type DelegationLiveness = 'live' | 'stale' | 'asleep' | 'ended' | 'unmeasured';
const DELEGATION_LIVENESS_MAP: Record<DelegationLiveness, true> = { live: true, stale: true, asleep: true, ended: true, unmeasured: true };
export const DELEGATION_LIVENESS: readonly DelegationLiveness[] = Object.keys(DELEGATION_LIVENESS_MAP) as DelegationLiveness[];
export function isDelegationLiveness(v: unknown): v is DelegationLiveness {
  return typeof v === 'string' && (DELEGATION_LIVENESS as readonly string[]).includes(v);
}

/** Where a row sits: under its display parent, or in its project's "offline coordinator" group when the registry
 *  lists no session by that id (spec §5.8, "Missing parent"). */
export type DelegationRowGroup = 'parent' | 'offline-coordinator';
const DELEGATION_ROW_GROUP_MAP: Record<DelegationRowGroup, true> = { parent: true, 'offline-coordinator': true };
export const DELEGATION_ROW_GROUPS: readonly DelegationRowGroup[] = Object.keys(DELEGATION_ROW_GROUP_MAP) as DelegationRowGroup[];
export function isDelegationRowGroup(v: unknown): v is DelegationRowGroup {
  return typeof v === 'string' && (DELEGATION_ROW_GROUPS as readonly string[]).includes(v);
}

/** An activity's own row under its parent, or a chip on its parent's row when the parent is a programme worker (R9). */
export type DelegationActivityPlacement = 'row' | 'chip';
const DELEGATION_ACTIVITY_PLACEMENT_MAP: Record<DelegationActivityPlacement, true> = { row: true, chip: true };
export const DELEGATION_ACTIVITY_PLACEMENTS: readonly DelegationActivityPlacement[] =
  Object.keys(DELEGATION_ACTIVITY_PLACEMENT_MAP) as DelegationActivityPlacement[];
export function isDelegationActivityPlacement(v: unknown): v is DelegationActivityPlacement {
  return typeof v === 'string' && (DELEGATION_ACTIVITY_PLACEMENTS as readonly string[]).includes(v);
}

/** Who created a rung-4 (`raw`) lease: the Bash call whose before and after listings added its record, or
 *  `unmeasured` when the checkpoint holds no activity for the lease. */
export type DelegationCreatorKind = 'bash-call' | 'unmeasured';
const DELEGATION_CREATOR_KIND_MAP: Record<DelegationCreatorKind, true> = { 'bash-call': true, unmeasured: true };
export const DELEGATION_CREATOR_KINDS: readonly DelegationCreatorKind[] = Object.keys(DELEGATION_CREATOR_KIND_MAP) as DelegationCreatorKind[];
export function isDelegationCreatorKind(v: unknown): v is DelegationCreatorKind {
  return typeof v === 'string' && (DELEGATION_CREATOR_KINDS as readonly string[]).includes(v);
}

export type DelegationCreatorWire = { kind: 'bash-call'; toolUseId: string } | { kind: 'unmeasured' };
/** D-6999: the marker on every rung-4 lease. A rung-4 link rests on negative evidence (no other listing window was
 *  seen), so it is shown nested and labelled, and nothing acts on it by itself. */
export interface DelegationInferredWire { creator: DelegationCreatorWire }

export interface DelegationActivityWire {
  activityId: string;
  /** The session that started it. Never re-parented: a programme worker's activity is a chip on the worker's row. */
  parentId: string;
  group: DelegationRowGroup;
  placement: DelegationActivityPlacement;
  sourceKind: Exclude<DelegationActivitySourceKind, 'bash-worktree'>;
  /** The agent id, or the workflow run id. Display text only: its spelling (a workflow worker's reads
   *  `<runId>-<index>`) is no membership, run or worker-composition key, and no reader groups by it (delegation
   *  visibility, spec §2). */
  upstreamId: string;
  /** Free text from the session's own events: the server masks the frame. */
  displayName: string | null;
  /** Never `ended`: an ended activity is not a row (spec §5.8, one level deep). */
  liveness: Exclude<DelegationLiveness, 'ended'>;
  openedAt: string;
  lastEventAt: string;
}

export interface DelegationLeaseWire {
  leaseId: string;
  /** The display parent: the lease's own parent, or, for a programme worker's lease, that run's coordinator (R9). */
  parentId: string;
  /** R9: the worker the lineage belongs to when `parentId` is its coordinator; null when `parentId` is the lease's own. */
  via: string | null;
  group: DelegationRowGroup;
  project: string;
  adminRecord: string;
  canonicalPath: string;
  sourceKind: DelegationLeaseSourceKind;
  /** Never `absent`: a lease whose workspace is measured gone, with no cleanup obligation, is not a row. */
  workspace: Exclude<DelegationWorkspaceState, 'none' | 'provisioning' | 'absent'>;
  /** Its activity's; `unmeasured` when the checkpoint holds no activity for it. */
  liveness: DelegationLiveness;
  /** Non-null exactly when `sourceKind` is `raw` (D-6999). */
  inferred: DelegationInferredWire | null;
  firstObservedAt: string;
  /** Delegation wave 5 PR7: the lease's carrier state (`ephemeral`, `adopted`, `retained`, `transferring`, `promoted`). Absent from an older
   *  server. Read it through `delegationLeaseDispositionOf`. */
  disposition?: Exclude<DelegationCarrierState, 'released'>;
  /** Delegation wave 5 PR7: until when an adopted or retained tree is held back from the orphan lane (its `cleanupDueAt`), else null.
   *  Absent from an older server. Read it through `delegationLeaseExpiresAtOf`. */
  expiresAt?: string | null;
}

/** `disposition`'s one reader (PR7): absence permits and reads as null, unknown (an older server's row). */
export function delegationLeaseDispositionOf(row: Pick<DelegationLeaseWire, 'disposition'>): Exclude<DelegationCarrierState, 'released'> | null {
  const d: unknown = row.disposition;
  return isDelegationCarrierState(d) && d !== 'released' ? d : null;
}
/** `expiresAt`'s one reader (PR7): absence and null both read as null (no hold known); only a string is an expiry. */
export function delegationLeaseExpiresAtOf(row: { readonly expiresAt?: string | null }): string | null {
  return typeof row.expiresAt === 'string' ? row.expiresAt : null;
}

export interface DelegationUnownedWire {
  project: string;
  adminRecord: string;
  canonicalPath: string | null;
  verdict: Extract<DelegationAttemptVerdict, 'unresolved' | 'conflicting'>;
  /** The correlation reason; `isUnownedWorkReason` (server/src/coord/delegation-policy.ts) holds for it. */
  reason: string;
  rung: 1 | 2 | 3 | 4 | null;
  workspace: Exclude<DelegationWorkspaceState, 'none' | 'provisioning' | 'absent'>;
  attemptedAt: string;
  /** Delegation wave 5 PR8: the unreleased lease on this tree that the projection hid for a conflict, so the row offers that lease's
   *  resolve (`POST /api/leases/:lease/resolve`). Absent when no lease was hidden; an older server never sends it. */
  leaseId?: string;
}

/** The `delegation` frame's payload. ABSENCE MEANS UNAVAILABLE, never "no delegated work" (spec §5.8, §5.13).
 *  No `backlog` (D-7002). No `lineage` member: wave 4's only edges are the ones leases open, carried as each lease's
 *  display parent. `asOf` is the census instant this content was first decided from; the frame is sent only on a
 *  change, so a reader never ages it; when the lane can no longer project, the server sends `delegation: null` once
 *  (the frame is WITHDRAWN: unavailable again). */
export interface DelegationProjectionWire {
  asOf: string;
  activities: DelegationActivityWire[];
  leases: DelegationLeaseWire[];
  unowned: DelegationUnownedWire[];
}

// Delegation broker wave 5, PR1 (Task 5.1.1): the box-side carrier's closed words. A lease's carrier is written only by `ccd
// ws-lease-mark` (`ccd/lib/delegation-lease.sh`), composed by the server through `CCD_ARGV.leaseMark`. Its states are the lease's
// dispositions plus the two a carrier also records, derived from them (never a second spelling).
export const DELEGATION_CARRIER_STATES = [...DELEGATION_DISPOSITIONS, 'transferring', 'released'] as const;
export type DelegationCarrierState = (typeof DELEGATION_CARRIER_STATES)[number];
export function isDelegationCarrierState(v: unknown): v is DelegationCarrierState {
  return typeof v === 'string' && (DELEGATION_CARRIER_STATES as readonly string[]).includes(v);
}
/** Why a lease was released: its tree was removed natively, it was transferred to a promoted run, or it was ruled not delegation's. */
export const DELEGATION_LEASE_RELEASE_REASONS = ['native-removed', 'transferred', 'foreign'] as const;
export type DelegationLeaseReleaseReason = (typeof DELEGATION_LEASE_RELEASE_REASONS)[number];
export function isDelegationLeaseReleaseReason(v: unknown): v is DelegationLeaseReleaseReason {
  return typeof v === 'string' && (DELEGATION_LEASE_RELEASE_REASONS as readonly string[]).includes(v);
}
/** `ws-lease-mark`'s refusal words, the server's one reader of them. */
export const LEASE_MARK_REFUSALS = ['usage', 'unmeasured', 'busy', 'bad-carrier', 'stale-generation', 'generation-conflict',
  'not-under-projects-root', 'no-tree', 'symlink', 'main-worktree', 'locked', 'registered', 'nested', 'tree-held',
  'fingerprint-mismatch'] as const;
export type LeaseMarkRefusal = (typeof LEASE_MARK_REFUSALS)[number];
/** `ws-lease-audit`'s refusal words (delegation broker wave 5, PR2), the server's one reader of them. */
export const LEASE_AUDIT_REFUSALS = ['usage', 'unmeasured', 'no-carrier', 'bad-carrier', 'stale-generation', 'no-tree',
  'fingerprint-mismatch'] as const;
export type LeaseAuditRefusal = (typeof LEASE_AUDIT_REFUSALS)[number];
/** `ccd ws-lease-audit`'s one JSON document: the read-only measure of a leased tree (`ccd/lib/delegation-lease.sh#cmd_ws_lease_audit`).
 *  A fact that did not read is `'unmeasured'`, never `false` or 0. `dirty` counts an edit to an assume-unchanged or
 *  skip-worktree path (D-7975). `aheadOfBase` counts the creation base to the tip; `branchAheadOfBase` counts it to the
 *  branch the carrier records (D-7976): `'no-branch'` when the carrier records none, `'branch-gone'` when the recorded branch
 *  is PROVEN no longer to exist, never 0 for either. `changed` is `true` when any one fact proves a change, `'unmeasured'`
 *  when none does and one did not read (a gone branch included), `false` only when every fact is proven clean or zero; and
 *  `'unmeasured'`, with `detail`, when the tree moved while it was read (the only time `detail` is present). `holders` is
 *  present only when the audit was asked `--holders`. `token` binds every fact here, `holders` and whether it was asked
 *  included (D-7977), and whether the tree moved; it is evidence the promotion records, spent by no verb (D-7826). */
export type LeaseAuditAnswer =
  | { ok: true; lease: string; generation: number; tip: string; dirty: boolean | 'unmeasured';
      aheadOfBase: number | 'unmeasured'; branchAheadOfBase: number | 'unmeasured' | 'no-branch' | 'branch-gone';
      changed: boolean | 'unmeasured'; detail?: string; holders?: readonly number[] | 'unmeasured'; token: string }
  | { ok: false; refusal: LeaseAuditRefusal; detail: string };

/** Delegation broker wave 5, PR8 (Task 5.8.2): the lease doors' refusal words (`POST /api/leases/:lease/retain`, `operator-retain` and
 *  `resolve`), each with the ONE status it answers. The routes send them through `refuseRoute`, so each word is also a route refusal
 *  word in `shared/refusal.ts`, spread there from this table: one status per word. `registry-unmeasurable` answers 502, the status that
 *  word answers on every route (D-5971); `tree-unleased` is a `tree-<key>` with no unreleased lease, which O5-8 (c) does not resolve. */
export const LEASE_DOOR_REFUSALS = { 'lease-unknown': 404, 'lease-released': 409, 'not-lease-parent': 403,
  'wrong-disposition': 409, 'not-ready': 503, 'incarnation-changed': 409, 'registry-unmeasurable': 502,
  'not-live-parent': 409, 'tree-not-unowned': 409, 'bad-request': 400, 'lease-conflicting': 409,
  'carrier-behind': 409, 'box-unsupported': 503, 'tree-unleased': 409 } as const;
export type LeaseDoorRefusal = keyof typeof LEASE_DOOR_REFUSALS;
export function isLeaseDoorRefusal(v: unknown): v is LeaseDoorRefusal {
  return typeof v === 'string' && Object.hasOwn(LEASE_DOOR_REFUSALS, v);
}
/** A lease door's answer. `carrier: 'pending'`: the box's carrier is marked by the lane's next pass, never by the door. */
export type LeaseDoorAnswer =
  | { ok: true; lease: string; generation: number; disposition: DelegationCarrierState; expiresAt: string | null; carrier: 'pending' }
  | { ok: false; error: LeaseDoorRefusal; detail: string };

/** The keys every spool line carries. A line is evidence and never authority; the hook decides nothing about
 *  parentage. `truncated` marks a line whose optional fields were dropped to fit its size bound. */
export interface DelegationSpoolCommonV1 {
  v: 1;
  eventKind: DelegationEventKind;
  observedAt: string;
  sessionId: string;
  parentIncarnation: string;
  claudeSessionId: string;
  claudeVersion?: string;
  cwd?: string;
  transcriptPath?: string;
  agentId?: string;
  agentType?: string | null;
  truncated?: true;
}

export type DelegationPreToolUseEvidenceV1 =
  | (DelegationSpoolCommonV1 & {
      eventKind: 'PreToolUse';
      toolName: 'Agent' | 'Task' | 'Workflow';
      toolUseId: string;
      isolation: string | null;
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'PreToolUse';
      toolName: 'Bash';
      toolUseId: string;
      listing?: readonly string[];
    });

export interface DelegationAgentLaunchV1 {
  status: 'async-launched' | 'completed';
  agentId: string;
  isAsync: boolean;
}

export interface DelegationWorkflowLaunchV1 {
  status: 'async-launched' | 'completed';
  taskId: string;
  taskType: string;
  workflowName: string;
  runId: string;
  transcriptDir: string;
  scriptPath: string;
}

export type DelegationPostToolUseEvidenceV1 =
  | (DelegationSpoolCommonV1 & {
      eventKind: 'PostToolUse';
      toolName: 'Agent' | 'Task';
      toolUseId: string;
      outcome: 'completed' | 'failed' | 'async-launched' | 'unknown';
      launch: DelegationAgentLaunchV1 | null;
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'PostToolUse';
      toolName: 'Workflow';
      toolUseId: string;
      outcome: 'completed' | 'failed' | 'async-launched' | 'unknown';
      launch: DelegationWorkflowLaunchV1 | null;
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'PostToolUse';
      toolName: 'Bash';
      toolUseId: string;
      outcome: 'completed' | 'failed' | 'unknown';
      listing?: readonly string[];
    });

/** The raw spool line: a closed discriminated union, each variant accepting only its named keys. */
export type DelegationSpoolLineV1 =
  | (DelegationSpoolCommonV1 & {
      eventKind: 'SessionStart';
      source: string;
    })
  | DelegationPreToolUseEvidenceV1
  | DelegationPostToolUseEvidenceV1
  | (DelegationSpoolCommonV1 & {
      eventKind: 'SubagentStart';
      agentId: string;
      agentType: string | null;
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'SubagentStop';
      agentId: string;
      agentType: string | null;
      agentTranscriptPath: string | null;
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'UserPromptSubmit';
      notification: {
        taskId: string;
        toolUseId: string;
        status: 'completed' | 'failed' | 'cancelled' | 'unknown';
      };
    })
  | (DelegationSpoolCommonV1 & {
      eventKind: 'SessionEnd';
      reason: string;
    });

/** A spool line as the server read it: the bucket and the byte range it occupied, from which `eventId` is derived. */
export type DelegationEventEnvelopeV1 = DelegationSpoolLineV1 & {
  eventId: string;
  bucket: string;
  startOffset: number;
  endOffset: number;
};

/** The immutable identity of an activity; the activity id is minted once for it and never re-derived. */
export interface DelegationActivityNaturalKey {
  parentId: string;
  parentIncarnation: string;
  sourceKind: DelegationActivitySourceKind;
  upstreamId: string;
}

/** The report-only health the server publishes. Absence on the wire means unknown. */
export interface DelegationObservationHealth {
  mode: 'report-only';
  windowStartedAt: string | null;
  windowEndedAt: string | null;
  measuredSessionHours: number;
  unmeasuredSessionHours: number;
  unmeasuredRate: number | null;
  stageGate: 'eligible' | 'ineligible' | 'unmeasured';
  circuitBreaker: 'clear' | 'suspended' | 'unmeasured';
  unresolved: number;
  conflicting: number;
  unmeasured: number;
  lastJournalSequence: number | null;
  lastCheckpointRevision: number | null;
  lastIngestedAt: string | null;
  /**
   * The last torn journal tail this server process cut off and kept (D-4655). Absent until one has been: absence is not "healthy" or
   * "unhealthy", it says no heal happened in this process. A heal is never a failure and never makes the health unmeasured by itself.
   */
  lastTailHeal?: DelegationTailHeal;
  /**
   * MUST 1 (coordinator 5424): the tail quarantine (`delegation-events.torn/`) could not be listed at the last boot or recovery, so
   * whether a heal happened that no report of this process covers is UNKNOWN, never "no heal". Absent when it was listed.
   */
  tailQuarantineUnmeasured?: true;
  /**
   * Wave 5 (PR5b, D-7852): how many unreleased leases sit in a project the lane's last census did not reach (no live session names the
   * project, or its census answered unmeasured), so native-removed neither counted nor released them. Absent when there are none, and
   * from an older server: absence says none was counted, never that every lease was reached by an older lane.
   */
  uncensusedLeases?: number;
  /**
   * Wave 5 (PR6, D-8035): the lane's carrier step, counted, never acted on beyond its own marks. The counts are those of the last pass
   * that planned the step. Absent whenever every count is zero, and from an older server: absence says nothing was counted, never that
   * every carrier is marked. Read it through `delegationCarrierHealthOf`.
   */
  carriers?: DelegationCarrierHealth;
  /**
   * Wave 5 (PR7): the lane's adoption step, as of its last pass. Absent whenever every count is zero (D-8035's rule), and from an older
   * server: absence says nothing was counted, never that nothing waits. Read it through `delegationAdoptionHealthOf`.
   */
  adoption?: DelegationAdoptionHealth;
}

/** Wave 5 (PR6): what the lane's carrier step counted in its last pass (`server/src/coord/delegation-carrier.ts#planCarrierSteps`).
 *  `marked`: leases whose journalled `seen` equals their generation, where no read this pass contradicted it (a lease not re-read this
 *  pass is counted from the journal). `pending`: marks the per-pass bound left for a later pass. `unsupported`: leases that would get a
 *  step on a box that reports `lease-mark-v1` on a box that does not, a released lease counted from the journal (its carrier was read
 *  back at some generation; one whose carrier never was counts nothing, review 1549 F1), and leases
 *  whose mark would hold a tree on a box that does not report `lease-mark-lock-v1` (D-8037). `mismatched`: a carrier ahead of its lease
 *  or naming another sequence, state or identity, never overwritten. `unmeasured`: a carrier or listing that did not read. `unowned`: an
 *  unreleased carrier no journal lease owns. `refused`: leases whose last mark the box refused in a word that stands until their
 *  generation or tree changes, or until thirty passes have gone by (D-8039). */
export interface DelegationCarrierHealth {
  marked: number; pending: number; unsupported: number; mismatched: number; unmeasured: number; unowned: number; refused: number;
}

/** Wave 5 (PR7): what the lane's adoption step decided in its last pass (the server's L1 decider, `decideAdoption`).
 *  `mode`: `live` adopts, `shadow` (the operator's adoption marker absent) only records what it would adopt, `suspended` waits on the
 *  breaker, `unmeasured` when the marker or the breaker did not read. `adopted`: adoptions decided this pass. `wouldAdopt`: the ones
 *  shadow only recorded. `waiting` (review 1609 F10): leases waiting on rule 3's journalled `seen`, on their carrier's read-back (unread, past
 *  the read bound, behind, or not equal to the lease), on the settle or its stable passes, on a breaker that is not clear, on a kept death
 *  whose parent did not read this pass (the registry, the incarnation, or a liveness that is unmeasured: `unknown`, `asleep`, no
 *  `presence`, an identity field unmeasured, or a parent the pass does not name; review 1622 F2, F5), or on a census record that
 *  read `unreadable`. `unchanged`: an audit proved the tree unchanged, so it stays `ephemeral`. `unaudited`: audits past the per-pass bound. `conflicting`: leases waiting for the operator's
 *  resolve. `unsupported`: leases a box that cannot hold a tree leaves waiting. `uncensused`: leases whose project the census did not
 *  reach. `owed`: notices derived from durable state and not queued this pass (mail held, or the recipient unmeasured). */
export interface DelegationAdoptionHealth {
  mode: 'live' | 'shadow' | 'suspended' | 'unmeasured'; adopted: number; wouldAdopt: number; waiting: number; unchanged: number;
  unaudited: number; conflicting: number; unsupported: number; uncensused: number; owed: number;
  /**
   * Wave 5 PR8b (D-8114): the worktrees the last pass would have kept (shadow) or kept (live), bounded. Lane memory only: written by
   * the adoption step each pass, never journalled and never checkpointed. Absent when the pass kept none, and from an older server:
   * absence says no list was served, never that nothing would be kept. Read it through `delegationAdoptionKeepsOf`.
   */
  keeps?: DelegationAdoptionKeeps;
}

/** Wave 5 PR8b (D-8114): how many worktrees one pass's list names at most; the rest are counted in `more`. */
export const DELEGATION_ADOPTION_KEEPS_MAX = 50;

/** Wave 5 PR8b (D-8114): one worktree the last pass would have kept, or kept. `changes` is what the tree's audit measured when its
 *  answer carries it (a definite audit answer); absent when the pass kept it without one (unaudited, unmeasured or unsupported). */
export interface DelegationAdoptionKeep {
  project: string; worktree: string; parent: string;
  changes?: { dirty: boolean | 'unmeasured'; aheadOfBase: number | 'unmeasured';
    branchAheadOfBase: number | 'unmeasured' | 'no-branch' | 'branch-gone' };
}
/** Wave 5 PR8b (D-8114): the list, at most `DELEGATION_ADOPTION_KEEPS_MAX` items, and how many more the pass kept. */
export interface DelegationAdoptionKeeps { items: DelegationAdoptionKeep[]; more: number }

/** `keeps`' one reader: absence permits and reads as null (no list served: none kept, or an older server), and so does anything else
 *  that is not `{items, more}` with every item's `project`, `worktree` and `parent` strings, its `changes` (when present) an object
 *  whose three fields have their declared types, and `more` an integer of at least 0 (review 1665 N19). A list longer than
 *  `DELEGATION_ADOPTION_KEEPS_MAX` is read as served: the bound is the writer's (`adoptionKeepsOf`), and a reader never re-counts what
 *  a newer server chose to name. */
export function delegationAdoptionKeepsOf(health: Pick<DelegationAdoptionHealth, 'keeps'>): DelegationAdoptionKeeps | null {
  const k: unknown = health.keeps;
  if (typeof k !== 'object' || k === null) return null;
  const { items, more } = k as { items?: unknown; more?: unknown };
  if (!Array.isArray(items) || typeof more !== 'number' || !Number.isInteger(more) || more < 0) return null;
  const count = (v: unknown): boolean => v === 'unmeasured' || (typeof v === 'number' && Number.isInteger(v) && v >= 0);
  const item = (i: unknown): boolean => {
    if (typeof i !== 'object' || i === null) return false;
    const { project, worktree, parent, changes } = i as Record<string, unknown>;
    if (typeof project !== 'string' || typeof worktree !== 'string' || typeof parent !== 'string') return false;
    if (changes === undefined) return true;
    if (typeof changes !== 'object' || changes === null) return false;
    const c = changes as Record<string, unknown>;
    return (typeof c['dirty'] === 'boolean' || c['dirty'] === 'unmeasured') && count(c['aheadOfBase'])
      && (count(c['branchAheadOfBase']) || c['branchAheadOfBase'] === 'no-branch' || c['branchAheadOfBase'] === 'branch-gone');
  };
  return items.every(item) ? (k as DelegationAdoptionKeeps) : null;
}

/** `adoption`'s one reader: absence permits and reads as null (the step has not run in this process, or an older server's block).
 *  Its `keeps` is read through `keeps`' own reader (review 1659 F6): a list that reader refuses is dropped, so it reads as none served. */
export function delegationAdoptionHealthOf(health: Pick<DelegationObservationHealth, 'adoption'>): DelegationAdoptionHealth | null {
  const a = health.adoption;
  if (typeof a !== 'object' || a === null) return null;
  if (a.keeps === undefined || delegationAdoptionKeepsOf(a) !== null) return a;
  const { keeps: _unread, ...rest } = a;
  return rest;
}

/** `uncensusedLeases`' one reader (review 1498 F5): absence permits and reads as 0, none counted (a lane whose last census reached every
 *  unreleased lease's project, or an older server's block, whose 0 never says an older lane reached them all). */
export function delegationUncensusedLeasesOf(health: Pick<DelegationObservationHealth, 'uncensusedLeases'>): number {
  return typeof health.uncensusedLeases === 'number' ? health.uncensusedLeases : 0;
}

/** `carriers`' one reader (review 1546 F7): absence permits and reads as null, nothing counted (every count of the last pass that planned
 *  the step was zero, or an older server's block). */
export function delegationCarrierHealthOf(health: Pick<DelegationObservationHealth, 'carriers'>): DelegationCarrierHealth | null {
  return typeof health.carriers === 'object' && health.carriers !== null ? health.carriers : null;
}

/** A torn delegation-journal tail the server healed: a crash or a failed append left a partial last line, the server kept those bytes
 *  under `quarantinePath` and cut the journal back to its last complete record. The spool still holds what the fragment carried. */
export interface DelegationTailHeal {
  /** When the cut was made, as a canonical UTC millisecond instant: this process's clock as the truncate returned, or, for a heal found
   *  in the quarantine at boot (`foundAtBoot`), the kept file's own modification time (written just before the cut). */
  at: string;
  /** How many bytes were cut off and kept. */
  bytes: number;
  /** Where the kept bytes are, on the server box. */
  quarantinePath: string;
  /** True for a heal no report of this process made: found in the quarantine at a boot or a recovery (a process that died between its
   *  cut and its report, or an earlier boot's). Absent for a heal this process made and reported itself. */
  foundAtBoot?: true;
}

/** What the health projection is computed from; every field is a measurement the server already holds. */
export interface DelegationHealthInput {
  windowStartedAt: string | null;
  windowEndedAt: string | null;
  windowComplete: boolean;
  measuredSessionHours: number;
  unmeasuredSessionHours: number;
  capabilityState: 'present' | 'absent' | 'unmeasured';
  registryReadable: boolean;
  recoveryPhase: 'reconstructing' | 'ready';
  circuitBreaker: 'clear' | 'suspended' | 'unmeasured';
  unresolved: number;
  conflicting: number;
  unmeasured: number;
  lastJournalSequence: number | null;
  lastCheckpointRevision: number | null;
  lastIngestedAt: string | null;
}

/** The size and shape bounds of one delegation spool line (delegation broker wave 3, spec §5.3), declared ONCE. The hook's
 *  jq program and shell block spell the same numbers in `ccd/session-hook.sh` (`def idmax:`, `def maxlabel:` and `def maxpath:` in
 *  the jq text, `CCRC_ID_MAX` for the owner, `DSP_LINE_BELOW` and `DSP_LINE_SMALL`, the jq's `maxline` among their readers, and the
 *  other `DSP_` constants beside the append) because a hook cannot import this file; `delegation-spool.test.ts` reads both and fails on any drift, and the server's reader imports THIS object.
 *  Every byte count is UTF-8 bytes, never characters.
 *
 *  Each value is chosen from measurement, on the fixture corpus (`fixtures/delegation/<version>/`: 14 versions, 2.1.280 to
 *  2.1.299, 193 measured cells; its paths are sanitised and shorter than a real fleet's) and on the fleet's own transcript
 *  trees, never from a guess:
 *   - `lineBytesBelow`, and `lineBytesBelowSmall` off glibc Linux (D-5436): LESS than the cap, counting the LF. A builtin `printf`
 *     goes through bash's stdout buffer, so a line reaches the file in ONE `write(2)` only if it fits: glibc with a distro bash
 *     sizes it from st_blksize (4096 on the usual filesystems), bash's own malloc 1008 or 2016, BSD and macOS libc and musl 1024. One
 *     O_APPEND write is the only append two hooks racing on one bucket never interleave. The server's reader bounds every line at 4096.
 *   - `idBytes`: the longest id in the corpus is 36 (a Claude session UUID; agent ids 17, task ids 9, run ids 15); a real
 *     `tool_use_id` is about 30 (the corpus's are shorter placeholders). 64 is the
 *     bound the hook's own agent-id grammar already uses (`idmax`), so one number covers agent, tool-use, task, run and
 *     Claude session ids. An id outside `[A-Za-z0-9_-]{1,64}` is never recorded, and never cleaned into one that is.
 *   - `ownerIdBytes`: the ccd session id, which is also the spool directory's name. 128 is the hook's `CCRC_ID_MAX`, which the
 *     spool gate reads by name rather than restating.
 *   - `labelBytes`: display-grade strings (agent type, workflow name, task type, `source`, `reason`, `isolation`, Claude
 *     version). The longest in the corpus is 17 bytes (an agent type or a `reason`); a workflow's name is its author's choice,
 *     so the bound is generous.
 *   - `pathBytes`: the corpus's longest path is 138 bytes (an agent transcript); the longest transcript, workflow-directory,
 *     workflow-script or agent-transcript path found under the fleet's account homes is 254 bytes (measured over 11,753
 *     transcripts, 8,737 workflow directories, 7,098 scripts and 178,389 agent transcripts); 512 is twice that. A longer
 *     path is dropped, never cut, because a cut path names a different place.
 *   - `listingNames`: the busiest repository on the fleet carries 93 linked-worktree admin records; 256 is nearly three
 *     times that. A listing over this count is dropped whole, never cut, because a partial listing reads as a complete one.
 *   - `listingNameBytes`: the longest admin record name on the fleet is 37 bytes (the busiest repos' longest are 23 to 37;
 *     Claude Code's own `agent-<17 hex>` is 23, which is also the corpus's longest). A name longer than 64 bytes, or outside
 *     `[A-Za-z0-9._@+-]`, drops the listing.
 *   A listing of 93 real names is about 2.6 KiB, so the line cap (not the count) is what usually drops a listing: the 4096
 *   cap is reached at about 130 names of the usual length (the plan's ~3.9 KiB case), the small one at about 15 to 20 (D-5436).
 *
 *  When a line is over its cap its optional fields are dropped in this order until it fits, and `truncated: true`
 *  is set: `listing`, `claudeVersion`, `cwd`, `agentType` (omitted where optional, null where the variant requires the key),
 *  `transcriptPath`. The required identity fields, `agentTranscriptPath` and a launch among them, are never dropped (the
 *  required-but-nullable ones are not nulled to fit; a line they alone push over the cap is not written). With every bound
 *  above at its maximum and nothing escaped they sum to under 3.2 KiB, which only the 4096 cap holds (on 1008 a deep-path
 *  Workflow launch is not written, D-5436); a line whose required fields alone pass the cap is not written at all, because a lost
 *  line can delay a link and an over-cap line could tear one, so "a line that cannot fit is a bug" holds on the 4096 cap only. */
export const DELEGATION_SPOOL_BOUNDS = {
  lineBytesBelow: 4096,
  lineBytesBelowSmall: 1008,
  idBytes: 64,
  ownerIdBytes: 128,
  labelBytes: 128,
  pathBytes: 512,
  listingNames: 256,
  listingNameBytes: 64,
} as const;

/** The SAFETY-forbidden `ccd` verbs a dispatched child's deny file names (plan Task 15, D-5299): Task 12's
 *  `FORBIDDEN_CCD_VERBS` (`server/src/coord/approvalguard.ts`), every one of which has a stable prefix, held equal to
 *  it by `ccd-spawn-child-settings.test.ts`. One `|`-joined string, not eight quoted literals, for the reason that
 *  list gives: the verb censuses count a quoted verb as a composer of it, and this list composes nothing. */
const CHILD_DENY_CCD_VERBS: readonly string[] =
  'ws-rm|ws-reap|ws-gc --prune|ws-archive|ws-restore|ws-reclaim|ws-expire|ws-collect|ws-orphan|scratch-rescue|ws-shed-deps|keep-awake|ws-lease-mark|delegation-adopt|docs-folder|roll|claude'.split('|');

/** The `ccd` verbs a dispatched child never runs that are NOT SAFETY verbs (D-8978): a top-level session, the operator's
 *  shell and the server's own composition may run them, so they stay off `FORBIDDEN_CCD_VERBS` and the classifier. Today
 *  one: `ws-add`. A worker that makes a workspace itself makes one outside every run (no `--child`, no run row names it), so
 *  the console lists it as "Not in a programme" and its coordinator never sees it; a child that needs another tree asks its
 *  coordinator. The server's dispatch (`ws-add --no-rc --child <run>`) is an agent exec through `CcdArgv`, never a child's
 *  tool call, so no deny rule can reach it. The hook's twin is `CCD_WSADD_RE` (`ccd/session-hook.sh`), the installer's its
 *  loop's second list (`ccd/install-session-hooks.sh`). An accident guard, not a wall (D-8979). */
const CHILD_SCOPE_DENY_CCD_VERBS: readonly string[] = 'ws-add|kit-run'.split('|');   // kit-run: Kit W3 PR B, the person's hand run (`ccrc run`)

/** Whether the deny file also names each verb's path-qualified forms (`Bash(*\/ccd ws-rm:*)`,
 *  `Bash(~/.local/bin/ccd ws-rm:*)` and the like). FALSE until plan Task 13 records, on the rig, that Claude Code's
 *  deny matcher takes a leading wildcard; Task 13 decides, and turning them on is this one word here and its bash twin
 *  `CHILD_DENY_PATH_QUALIFIED` in `ccd/install-session-hooks.sh` (D-5299). Invariant 10 does not rest on it: the
 *  child's PreToolUse deny (Task 14) refuses every form whatever the matcher takes. */
export const CHILD_DENY_PATH_QUALIFIED = false as boolean;

/** The program heads a deny rule is written for: the bare name always, and the path-qualified forms only behind
 *  `CHILD_DENY_PATH_QUALIFIED`. */
const childDenyHeads = (prog: string): readonly string[] =>
  CHILD_DENY_PATH_QUALIFIED ? [prog, `*/${prog}`, `~/.local/bin/${prog}`] : [prog];

/** The deny list for a box whose roster's upstream id is `upstreamId` (D-5696, spec §7.6): the forbidden `ccd` verbs
 *  (`roll` and the operator's `claude …` switches among them), then the child-scope verbs (`ws-add`, D-8978), then `ccrc update`, `rollback`, `rollout`, `setup` (the operator's terminal finish, effortless install wave 9) and `sizing apply` (wave 3), then Claude
 *  Code's own `install` and `update` under its name and, when the roster names the upstream account otherwise, under
 *  that id too. `upstreamId` is a roster id `parseRoster` has already admitted, or `null` for no roster. The bash twin
 *  reads the id from the generated roster (`CCRC_UPSTREAM`) and is held equal to this by iteration. */
export function childDenyRules(upstreamId: string | null): readonly string[] {
  const claudes = upstreamId === null || upstreamId === 'claude' ? ['claude'] : ['claude', upstreamId];
  return [
    ...CHILD_DENY_CCD_VERBS.flatMap((v) => commandNames('ccd').flatMap(childDenyHeads).map((h) => `Bash(${h} ${v}:*)`)),
    ...CHILD_SCOPE_DENY_CCD_VERBS.flatMap((v) => commandNames('ccd').flatMap(childDenyHeads).map((h) => `Bash(${h} ${v}:*)`)),
    ...['update', 'rollback', 'rollout', 'setup', 'sizing apply'].flatMap((v) => commandNames('ccrc').flatMap(childDenyHeads).map((h) => `Bash(${h} ${v}:*)`)),
    ...claudes.flatMap((p) => ['install', 'update'].flatMap((v) => childDenyHeads(p).map((h) => `Bash(${h} ${v}:*)`))),
  ];
}

/** The `permissions.deny` list of `~/.cc-sessions/child-deny.settings.json`, the one managed file every dispatched
 *  child (a row with `.child`) spawns with through `--settings` (spec §6.6, plan Task 15, D-5299), on a box whose
 *  upstream account is named `claude` (`childDenyRules` for any other). No approval overrides a deny rule. The
 *  installer's bash copy is held equal to this list by iteration (`install-session-hooks.test.ts`), never respelled
 *  in a test. */
export const CHILD_DENY_RULES: readonly string[] = childDenyRules(null);

/** `$REG/<id>.deny-settings` (plan Task 15, D-5299): the sha256 of the deny file the child was last spawned with,
 *  written by `ccd`'s spawn of a `.child` row and only when it passed the file. Three answers, as `ChildMark`: Task
 *  16's `409 deny-not-engaged` refuses both `none` and `unreadable`, and engages only on a digest equal to the managed
 *  file's current one. */
export type DenySettingsMark =
  | { readonly kind: 'none' }                                  // no field: spawned without the deny file
  | { readonly kind: 'digest'; readonly sha256: string }       // the file's lowercase hex sha256 at that spawn
  | { readonly kind: 'unreadable' };                           // listed but unreadable, or not a sha256

/** `$REG/<id>.childshell` (plan Task 15, D-5360's requirement, D-5391): the shell `ccd`'s spawn of a `.child` row
 *  pinned the child's Bash tool to through `CLAUDE_CODE_SHELL`. Three answers again; Task 16 refuses a ruling for a
 *  child whose record does not show the bash pin. */
export type ChildShellMark =
  | { readonly kind: 'none' }                                  // no field: no pin at that spawn
  | { readonly kind: 'pinned'; readonly shell: string }        // an absolute path, as `ccd` wrote it
  | { readonly kind: 'unreadable' };                           // listed but unreadable, or not an absolute path

/** A `.deny-settings` value: 64 lowercase hex characters, as `sha256sum`/`shasum -a 256` print them. */
export const DENY_SETTINGS_DIGEST = /^[0-9a-f]{64}$/;
/** A `.childshell` value: an absolute path of plain characters. */
export const CHILD_SHELL_PATH = /^\/[A-Za-z0-9._/-]+$/;

// ── approvals, the fleet half (plan Task 14, D-5297, D-5299, D-5439, D-5440, D-5441) ──────────────────────────────

/** The ceiling on a child's PermissionRequest hook's wait for a ruling, in seconds (spec §6.3 step 4): under the managed
 *  hook timeout (`HOOK_TIMEOUT_S`, 600, `ccd/install-session-hooks.sh`). The hook waits for the request's own window,
 *  the `waitS` the server's `201` answers (D-5441), and never past this. The hook's bash copy is held equal by
 *  `session-hook-approval-wait.test.ts`. */
export const APPROVAL_HOOK_WAIT_S = 540;

// D-8289: the builds an approval trusts are data, not a list here: `claude_builds` in coord.db (seeded with the 2026-10-18
// rig record's 2.1.296 and 2.1.300 to 2.1.302, which this file listed until then), read through
// `shared/claudeBuildTrust.ts#buildTrustOf`. A passed capture's `cwd` says whether the classifier is given the request's `cwd`.

/** The pinned public key's file name under the fleet box's `~/.ccrc` (spec §6.4), and the server's private key's under
 *  the server box's: both carry `approval-signing`, the word the child's PreToolUse deny and the classifier's forbidden
 *  match refuse in any path (D-5297). */
export const APPROVAL_SIGNING_PUB_FILE = 'approval-signing.pub';
export const APPROVAL_SIGNING_KEY_FILE = 'approval-signing.key';

/** A ruling-route answer whose row is in one of these states carries no ruling and never will for this wait: the hook
 *  stops polling and prints nothing (D-5440; spec §6.3 hook step 4, amended). Task 16's `APPROVAL_STATE_MAP` holds
 *  each of them; the hook's bash copy is held equal by iteration. */
export const APPROVAL_HOOK_STOP_STATES: readonly string[] = ['declined', 'released', 'operator', 'stale'];

/** The canonical JSON of a value (spec §6.3 "The canonical form, exactly"), or `null` when it has none: no whitespace;
 *  object keys in Unicode code-point order (jq's `-S`; JavaScript's default sort is by UTF-16 code unit and differs
 *  above U+FFFF); every UTF-16 code unit outside printable ASCII, U+007F included, as a lowercase `\uXXXX`, except
 *  `\b \f \n \r \t`, `\"` and `\\`; `/` never escaped; a number only as an integer of magnitude at most 2^53 − 1, in
 *  plain decimal (`1.0` and `1E+2` are `1` and `100`; `-0` is `0`). The hook's `jq -cSa` program and the verifier's
 *  copy are held equal to it over `server/test/fixtures/approvals/digest-corpus.json` and a record corpus. */
const codePoints = (s: string): number[] => Array.from(s, (c) => c.codePointAt(0) as number);
const byCodePoint = (a: string, b: string): number => {
  const x = codePoints(a), y = codePoints(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number);
  return x.length - y.length;
};
const CANON_ESC: Readonly<Record<number, string>> = { 8: '\\b', 9: '\\t', 10: '\\n', 12: '\\f', 13: '\\r', 34: '\\"', 92: '\\\\' };
const canonString = (s: string): string => {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const e = CANON_ESC[c];
    if (e !== undefined) out += e;
    else if (c < 0x20 || c >= 0x7f) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += s[i];
  }
  return `${out}"`;
};
export function canonicalJson(v: unknown): string | null {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER ? String(v === 0 ? 0 : v) : null;
  if (typeof v === 'string') return canonString(v);
  if (Array.isArray(v)) {
    const parts: string[] = [];
    for (const x of v) { const c = canonicalJson(x); if (c === null) return null; parts.push(c); }
    return `[${parts.join(',')}]`;
  }
  if (typeof v === 'object') {
    const parts: string[] = [];
    for (const k of Object.keys(v as object).sort(byCodePoint)) {
      const c = canonicalJson((v as Record<string, unknown>)[k]);
      if (c === null) return null;
      parts.push(`${canonString(k)}:${c}`);
    }
    return `{${parts.join(',')}}`;
  }
  return null;
}

/** A request's canonical array (spec §6.3 "Keying"): `[session_id, agent_id, tool_name, cwd, tool_input]` from the
 *  PermissionRequest hook input, `agent_id` `""` on the main thread (absent, `null` or `false`, as jq's `//` reads it)
 *  and `cwd` the input's own, `null` when absent. Its sha256 is the request's input digest. `null` when the input has
 *  no canonical form: spec §6.3 spells the hook's program as the integer-only `walk` over the WHOLE input and then the
 *  array, so a non-integer number anywhere in the input (not only inside the array) leaves the request unsent. The
 *  hook's spelling is `APPROVAL_DIGEST_JQ` in `ccd/session-hook.sh`. */
export function approvalDigestBytes(hookInput: Readonly<Record<string, unknown>>): string | null {
  if (canonicalJson(hookInput) === null) return null;
  const field = (k: string): unknown => (Object.prototype.hasOwnProperty.call(hookInput, k) ? hookInput[k] : null);
  const aid = field('agent_id');
  return canonicalJson([field('session_id'), aid === null || aid === false ? '' : aid, field('tool_name'),
    field('cwd'), field('tool_input')]);
}

/** A signed ruling's record (spec §6.3 server half, step 5). `sessionId` is the child's REGISTRY id (the request
 *  body's `sessionId`), not Claude Code's `session_id`; `rowId` is the row the `201` named, and the verifier checks
 *  both (D-5488). `expiresAt` is epoch milliseconds, the request window's end (D-5441). */
export interface ApprovalRulingRecordV1 {
  readonly v: 1;
  readonly rowId: number;
  readonly sessionId: string;
  readonly agentId: string;
  readonly digest: string;
  readonly nonce: string;
  /** An `ApprovalClass` word, as `approvalClass` (server/src/coord/approvalguard.ts) answered it; spelled there once. */
  readonly class: string;
  readonly verdict: 'allow' | 'deny';
  readonly reason: string;
  readonly expiresAt: number;
}

/** Record v2 (approvals plan 2026-11-18, §3.6, PR 3): v1's ten fields and three more, `authority`, `denyCurrent` (the
 *  child's deny rules were the box's current ones when the server signed) and `family`. Signed over all thirteen. */
export interface ApprovalRulingRecordV2 extends Omit<ApprovalRulingRecordV1, 'v'> {
  readonly v: 2; readonly authority: ApprovalRulingAuthority; readonly denyCurrent: boolean; readonly family: ApprovalRulingFamily;
}
/** Either record: what the one signing site signs and the ruling read serves. The name is the union (approvals PR 3), so
 *  the signer (`approvalsign.ts`), which signs whatever record it is handed, is unchanged: the signing path stays outside
 *  this diff (`consolidation-path-guard.test.ts`'s W3 arm). */
export type ApprovalRulingRecord = ApprovalRulingRecordV1 | ApprovalRulingRecordV2;

/** The bytes the server signs and the verifier checks: a v1 record's ten fields, or a v2 record's thirteen, and only
 *  those, in canonical form. `null` for a record with no canonical form. `ccd/approval-verify.mjs` carries the documented
 *  second copy of v1's bytes, held equal by `approval-verify.test.ts` (v2's copy is PR 3v's). */
export function approvalRulingBytes(r: ApprovalRulingRecord): string | null {
  const fields: Record<string, unknown> = { v: r.v, rowId: r.rowId, sessionId: r.sessionId, agentId: r.agentId, digest: r.digest,
    nonce: r.nonce, class: r.class, verdict: r.verdict, reason: r.reason, expiresAt: r.expiresAt };
  // A v2 record's three fields, each only when present: a record that says `v: 2` without them (an older or a forged one)
  // keeps v1's bytes, which no verifier accepts as v2.
  if (r.v === 2) for (const k of ['authority', 'denyCurrent', 'family'] as const) if (r[k] !== undefined) fields[k] = r[k];
  return canonicalJson(fields);
}

/** `POST /api/approvals`'s body, as the child's hook sends it through `ccrc-api approvals request` (spec §6.3 hook
 *  step 3). `canonical` is the request's canonical array (`approvalDigestBytes`), `digest` its lowercase hex sha256,
 *  `nonce` 128 bits as 32 lowercase hex. A canonical string over `APPROVAL_REQUEST_MAX_BYTES` is not sent: the body
 *  says `truncated` instead, and such a request can never be allowed. */
export interface ApprovalRequestBody {
  readonly v: 1;
  readonly sessionId: string;
  readonly sessionUuid: string;
  readonly canonical?: string;
  readonly truncated?: true;
  readonly digest: string;
  readonly nonce: string;
}
export const APPROVAL_REQUEST_MAX_BYTES = 64 * 1024;

/** `201`'s answer to that request: the row id, the window the hook waits for (D-5441), and the park's word decided at
 *  mint (approvals PR 3; absent from an older server, which the hook reads as `shadow`). */
export interface ApprovalRequestAccepted { readonly id: number; readonly waitS: number; readonly park?: ApprovalParkWord }

/** `GET /api/approvals/:id/ruling?nonce=`'s answer: the row's state, and the signed ruling once one is taken. `sig` is
 *  the base64 Ed25519 signature over `approvalRulingBytes(record)`. */
export interface ApprovalRulingAnswer {
  readonly state: string;
  readonly ruling?: { readonly record: ApprovalRulingRecord; readonly sig: string };
}

/** `GET /api/approvals/key`'s answer: the server's public key, PEM SPKI, which the install spine pins once into the
 *  fleet box's `~/.ccrc/approval-signing.pub` (spec §6.4). */
export interface ApprovalKeyAnswer { readonly v: 1; readonly alg: 'ed25519'; readonly publicKey: string }

// ── approvals, the server half (plan Task 16, D-5298, D-5440, D-5441, D-5530, D-5531) ─────────────────────────────

/**
 * An `approvals` row's state (spec §6.3 server half, step 5), one home, read through `isApprovalState`:
 *  `held`      minted for the run's attributed claimant, inside its window (`notifyAt`); the operator's push waits.
 *  `allowed`   the held-for claimant allowed it, and the server signed the ruling (an `ordinary` row only).
 *  `denied`    the held-for claimant denied it, signed the same way.
 *  `declined`  the claimant handed it over (`POST /api/questions/approval-<n>/release`): the operator's push fires at once,
 *              and the hook stops (D-5440). Terminal.
 *  `released`  minted released (a `releaseReason`: forbidden, truncated, unparseable, or no claimant to hold it for,
 *              D-5530, D-5531), or held and lapsed at `notifyAt`. The hook has returned or stops; the operator has it.
 *  `operator`  the operator answered the dialog (the option-row answer (`POST /api/questions/session-<id>/answer`)), or the painted dialog closed with
 *              no ruling taken: every approval has an answering principal. Terminal.
 *  `stale`     the hook's ceiling passed (`askAt + APPROVAL_HOOK_WAIT_S`) with no principal, or a `parked` row's park
 *              reached its horizon or went void. Terminal.
 *  `parked`    (approvals PR 3, F8-a) the row's window ended unruled while its stored `parkWord` was `live`: the hook
 *              printed the park deny, the row is on Waiting on you, and a later ruling is recorded on its park and met by
 *              the retry. Written only by the questions owner's `parkApproval`, asked of `decideApprovalLapse`. NOT a hook
 *              stop state: the hook's own `parked` arm prints the park deny.
 *  `unknown`   a token this build does not know, read off disk; never written.
 * `declined`, `released`, `operator` and `stale` are `APPROVAL_HOOK_STOP_STATES`: the ruling route answers them with
 * no ruling, and the hook stops on that answer (D-5440).
 */
export type ApprovalState = 'held' | 'allowed' | 'denied' | 'declined' | 'released' | 'operator' | 'stale' | 'parked' | 'unknown';

export const APPROVAL_STATE_MAP: Readonly<Record<ApprovalState, true>> = {
  held: true, allowed: true, denied: true, declined: true, released: true, operator: true, stale: true, parked: true, unknown: true,
};

export const APPROVAL_STATES: readonly ApprovalState[] = Object.keys(APPROVAL_STATE_MAP) as ApprovalState[];

export function isApprovalState(v: unknown): v is ApprovalState {
  return typeof v === 'string' && (APPROVAL_STATES as readonly string[]).includes(v);
}

/** How long an approval row keeps its redacted input (spec §6.7): after this many days `pruneApprovalInputs` clears
 *  the `inputRedacted` column and keeps the row as the journal. The asks' question text follows the same retention. */
export const APPROVAL_INPUT_RETENTION_DAYS = 30;

/** Why an approval row was minted `released` (spec §6.3 server steps 1 and 2): the asks lane's fail-closed words
 *  (`AskMintReleaseReason`, D-5530, D-5531: no claimant to hold it for, or a parent this tick cannot vouch for), and
 *  the request's own three: `forbidden` (the classifier's class), `truncated` (the hook sent no canonical string, over
 *  `APPROVAL_REQUEST_MAX_BYTES`), `unparseable` (the canonical string is not a request's five-element array). The
 *  parent is never asked about any of them, and the operator's push fires at once. `unknown` is the reader's degrade. */
export type ApprovalReleaseReason = AskMintReleaseReason | 'forbidden' | 'truncated' | 'unparseable' | 'unknown';
export type ApprovalMintReleaseReason = Exclude<ApprovalReleaseReason, 'unknown'>;

export const APPROVAL_RELEASE_REASON_MAP: Readonly<Record<ApprovalReleaseReason, true>> = {
  'parent-not-live': true, 'parent-unmeasured': true, 'run-unclaimed': true, 'run-other-programme': true,
  'run-unattributed': true, forbidden: true, truncated: true, unparseable: true, unknown: true,
};

export function isApprovalReleaseReason(v: unknown): v is ApprovalReleaseReason {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(APPROVAL_RELEASE_REASON_MAP, v);
}

/**
 * The words the approval routes refuse with in `error` (plan Task 16), each answered at its one status by
 * `REFUSAL_STATUS` (`shared/refusal.ts`, D-5381), never spelled at a call site:
 *  `not-a-child`         the session's `ChildMark` is not `{kind: 'child', runId}`, its run is gone, no open run names
 *                        it, or it is its own claimant: nothing minted (spec §6.3 server step 1, amended by D-5530).
 *  `approvals-disabled`  either kill switch is on (`$REG/approvals-disabled`, `~/.ccrc/approvals-disabled`).
 *  `single-box`          this server's role is `both` and the operator has not placed `~/.ccrc/approvals-single-box`.
 *  `deny-not-engaged`    the child's `.deny-settings` is not the managed deny file's digest, nor one the installer's
 *                        digest history names (approvals PR 0), or its `.childshell`
 *                        does not show the bash pin (D-5360's requirement, Task 15's two fields).
 *  `digest-mismatch`     the digest is not sha256 over the canonical string sent, or that string does not
 *                        re-canonicalise to itself. Journaled for doctor's `approval-digest-mismatch`.
 *  `version-unverified`  the child's live Claude Code build is not trusted (`buildTrustOf`, D-8289); `trust` says why.
 *  `approval-released`   the row was minted `released` (`releaseReason` in the body): the operator has it.
 *  `unknown-approval`    no such row, or (on the ruling route) another nonce: answered alike, so a nonce is not probed.
 *  `approval-unreadable` the row could not be read back.
 *  `parent-changed`      the caller is the row's stored parent, but the child's binding no longer answers it.
 *  `guard-forbidden`, `guard-escalate`  an allow of a row the classifier did not class `ordinary`.
 *  `deny-not-current`    an allow of a row whose child runs under older deny rules than the box's (approvals PR 0).
 *  `declined`            the claimant handed this row over and may not rule it later.
 *  `hook-gone`           the row's window has passed: the hook has returned and cannot print a ruling (D-5441).
 *  `already-ruled`       a principal (the claimant or the operator) already acted on the row.
 *  `park-ruled`          (approvals PR 3, T8-4) the row's park already holds an unspent ruling from a principal.
 *  `coordinator-denied`  (approvals PR 3, F3) an allow on a key whose park records the coordinator's deny: a deny is
 *                        final for every authority.
 */
export const APPROVAL_REFUSALS = [
  'not-a-child', 'approvals-disabled', 'single-box', 'deny-not-engaged', 'digest-mismatch',
  'version-unverified', 'approval-released', 'unknown-approval', 'approval-unreadable', 'parent-changed',
  'guard-forbidden', 'guard-escalate', 'deny-not-current', 'declined', 'hook-gone', 'already-ruled',
  'park-ruled', 'coordinator-denied',
] as const;
export type ApprovalRefusal = (typeof APPROVAL_REFUSALS)[number];

export function isApprovalRefusal(v: unknown): v is ApprovalRefusal {
  return typeof v === 'string' && (APPROVAL_REFUSALS as readonly string[]).includes(v);
}

/** The approval ruling's body (the retired `POST /api/approvals/:id/rule`'s; the family's approval arm reads the same
 *  fields): the attribution pair, the verdict and a reason (at most
 *  `APPROVAL_REASON_MAX_CHARS`, one line). Nothing else: `permanent`, `updatedPermissions` and `mode` are refused
 *  `400`, because a ruling allows once only (spec §6.5 procedure rules). */
export interface ApprovalRuleBody {
  readonly fromId: string;
  readonly fromUuid: string;
  readonly verdict: 'allow' | 'deny';
  readonly reason: string;
}
export const APPROVAL_REASON_MAX_CHARS = 1000;

/** `GET /api/approvals/:id`'s row as the held-for claimant, or the operator, reads it: the redacted input only (null
 *  after the retention prune), never the digest's unredacted text, which the server holds only for the request. */
export interface ApprovalView {
  readonly id: number;
  readonly childId: string;
  readonly parentId: string;
  readonly runId: number | null;
  readonly agentId: string;
  readonly tool: string;
  readonly input: string | null;
  readonly truncated: boolean;
  readonly class: string;
  readonly state: ApprovalState;
  readonly releaseReason: ApprovalReleaseReason | null;
  readonly askAt: number;
  readonly notifyAt: number;
  readonly ruledAt: number | null;
  readonly verdict: 'allow' | 'deny' | null;
  readonly reason: string | null;
  readonly answeredBy: string | null;
  readonly toolUseId: string | null;
}

/** The managed deny file's name in the fleet box's `~/.cc-sessions` (plan Task 15): the server reads it to learn the
 *  digest a child's `.deny-settings` must equal (`409 deny-not-engaged`). `ccd/install-session-hooks.sh` writes it. */
export const CHILD_DENY_SETTINGS_FILE = 'child-deny.settings.json';

/** The shell a `.child` spawn pins its Bash tool to (D-5360's requirement, D-5391): the server mints no ruling for a
 *  child whose `.childshell` names anything else, because the classifier's grammar is bash's. */
export const APPROVAL_CHILD_SHELL = '/bin/bash';

/** The server box's journal of `409 digest-mismatch` refusals, under its `~/.ccrc` (D-5490): one line each,
 *  `<epoch ms> digest-mismatch <session id>`. Doctor's `approval-digest-mismatch` counts the last seven days. */
export const APPROVAL_REFUSALS_LOG = 'approval-refusals.log';

// ── the daily digest (coordinator-first routing plan Task 17, spec §10, D-5300) ──────────────────────────────────

/**
 * One decision a coordinator took in the operator's name, as the digest lists it (spec §10). One line per row, its
 * final coordinator decision:
 *  `answer`     a question the held-for coordinator answered (late answers included, D-5289);
 *  `allow`, `deny`  an approval the held-for coordinator ruled, signed by the server;
 *  `hand-over`  the coordinator released the question or approval itself (`declined`);
 *  `lapse`      the window passed with no ruling, so the operator was pushed (an ask or approval held for a
 *               coordinator that the coordinator never answered, whoever acted after);
 *  `big-call`   a big call the coordinator recorded and carried on from (D-8126): routine and block calls are never lines.
 *  `parked`     (approvals PR 3) an approval whose window ended unruled and was parked, with its coordinator: on Waiting on
 *               you, ruled later by its coordinator or the operator. A ruling moved onto the park keeps its allow or deny.
 * A row the operator answered while it was still held is not a line, and neither is a row minted released.
 */
export const DIGEST_LINE_KINDS = ['answer', 'allow', 'deny', 'hand-over', 'lapse', 'big-call', 'parked'] as const;
export type DigestLineKind = (typeof DIGEST_LINE_KINDS)[number];

/** Which table a digest line came from, and so which id space `id` is in. */
export type DigestRowKind = 'ask' | 'approval' | 'call';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const DIGEST_ROW_KIND_MAP: Record<DigestRowKind, true> = { ask: true, approval: true, call: true };
export const DIGEST_ROW_KINDS: readonly DigestRowKind[] = Object.keys(DIGEST_ROW_KIND_MAP) as DigestRowKind[];

/** A digest line on the wire. Every text field is redacted (`redactCommand`) when the digest is built, whatever the
 *  row stored: `text` is the question, or the command's first `DIGEST_COMMAND_CHARS` characters. */
export interface DigestLine {
  readonly rowKind: DigestRowKind;
  readonly id: number;
  readonly kind: DigestLineKind;
  readonly at: number;
  readonly coordinator: string;
  readonly childId: string;
  readonly text: string;
  /** The approval's tool and class; null on a question. */
  readonly tool: string | null;
  readonly class: string | null;
  /** The chosen option on an answered question; null otherwise. */
  readonly answer: string | null;
  /** The coordinator's reason on a ruled approval; null otherwise. */
  readonly reason: string | null;
  /** The operator has already sent a correction for this row (`POST /api/digest/correct`). */
  readonly corrected: boolean;
}

/** The digest's totals. `decisions` is the line count; `guardForbidden` counts the requests the classifier classed
 *  `forbidden` in the window, which went straight to the operator and are not lines (D-5492). */
export interface DigestTotals {
  readonly decisions: number;
  readonly answers: number;
  readonly allows: number;
  readonly denies: number;
  readonly handOvers: number;
  readonly lapses: number;
  /** The big calls coordinators made in the window (D-8126); each is a line and counts into `decisions`. */
  readonly calls: number;
  readonly guardForbidden: number;
}

/** `GET /api/digest?day=` (session-gated): the digest for `day`, a UTC date, covering the 24 hours before that day's
 *  digest hour (`fromMs` to `toMs`). `sentAt` is when the daily beat ran for that day (null: not yet, or never on this
 *  box); `pushed` whether it sent the push (a day with no decisions sends none). */
export interface DigestAnswer {
  readonly v: 1;
  readonly day: string;
  readonly hourUtc: number;
  readonly fromMs: number;
  readonly toMs: number;
  readonly totals: DigestTotals;
  readonly byCoordinator: readonly { readonly coordinator: string; readonly decisions: number }[];
  readonly lines: readonly DigestLine[];
  /** The drift reconciler's findings open at `toMs` (D-5923). Additive: an answer without it is a build before the
   *  reconciler, and a reader treats it as no drift. It is never counted into `totals.decisions`. */
  readonly drift?: { readonly totals: Readonly<Record<DriftKind, number>>; readonly lines: readonly DriftLine[] };
  /** The run-close lane's closes in the window, one line naming each row (D-8077): "ccrc closed 7 stuck runs (5 never started,
   *  2 review of finished work)". Additive: absent when the lane closed nothing, and a reader that does not know it shows none.
   *  It is never counted into `totals.decisions`. */
  readonly closes?: { readonly total: number; readonly line: string };
  readonly sentAt: number | null;
  readonly pushed: boolean;
}

/** `POST /api/digest/correct`'s body: which row, and the operator's sentence, mailed verbatim to the coordinator. */
export interface DigestCorrectBody {
  readonly rowKind: DigestRowKind;
  readonly id: number;
  readonly text: string;
}

/** Its 200: the mail queued (its delivery id, which the coordinator acks) and the row now marked corrected. */
export interface DigestCorrectAnswer {
  readonly ok: true;
  readonly mailId: number;
  readonly deliveryId: number;
}

/** The longest correction accepted, in characters. */
export const DIGEST_CORRECTION_MAX_CHARS = 2000;

/** The first characters of an approval's redacted command a digest line carries (spec §10). */
export const DIGEST_COMMAND_CHARS = 160;

/** The digest routes' own refusal words, each answered at its one status by `REFUSAL_STATUS` (`shared/refusal.ts`):
 *  `not-coordinator`    the row is not a coordinator's decision (the operator answered it while it was held, or it was
 *                       minted released): there is no coordinator to correct.
 *  `digest-unreadable`  the asks or approvals rows could not be read back.
 *  `unknown-call`       a correction on a `call` row that does not exist (D-8126). */
export const DIGEST_REFUSALS = ['not-coordinator', 'digest-unreadable', 'unknown-call', 'unknown-act', 'not-overturnable'] as const;
export type DigestRefusal = (typeof DIGEST_REFUSALS)[number];

/** The server box's override of the digest hour, under its `~/.ccrc`: one integer, 0 to 23 (UTC). */
export const DIGEST_HOUR_FILE = 'digest-hour';

/** The step-up routes' refusal words (D-5512, spec §3.2; plan Task A5), each answered at its one status by
 *  `REFUSAL_STATUS` (`shared/refusal.ts`):
 *  `step-up-required`  no step-up from the last five minutes on this session, or this attempt did not prove one
 *                      (the body then carries `verdict: 'wrong'`); the sheet shows Confirm it's you again.
 *  `step-up-locked`    this session spent its step-up budget; it stays locked until it ends or the operator
 *                      signs in again. Another session keeps its own budget.
 *  `passkey-enrolled`  the passphrase arm, refused because a passkey is enrolled: a stolen session may not step
 *                      down to the weaker factor.
 *  `auth-off`          the gate is dark, so there is no session to step up (D-5618: defined here, before the
 *                      account gate that also answers it, A7). */
export const STEP_UP_REFUSALS = ['step-up-required', 'step-up-locked', 'passkey-enrolled', 'auth-off'] as const;
export type StepUpRefusal = (typeof STEP_UP_REFUSALS)[number];

/** `POST /api/auth/step-up/start`'s 200: the passkey ceremony's challenge, bound to the requesting session,
 *  with the configured `rpId` and the enrolled credential ids (the `PasskeyAssertStart` fields). */
export interface StepUpStart {
  readonly challengeB64url: string;
  readonly rpId: string;
  readonly allowCredentialIdsB64url: readonly string[];
}

/** `POST /api/auth/step-up/finish`'s and `/passphrase`'s 200: the requesting session's stamp, as the first
 *  instant it is no longer fresh. No cookie, no new session, the same `generation` (D-5512). */
export interface StepUpAnswer {
  readonly ok: true;
  readonly stepUpFreshUntil: number;
}

// ── Accounts: the account gate, the audit and the AccountOps port (D-5511, D-5516; plan Task A7) ─────────────────

/** The `ccrc account` subs the `AccountOps` port may run (spec §13.2), and so the closed `sub` of the agent's
 *  `account` op (A8). There is deliberately NO sub that installs or replaces the OpenRouter management key and none
 *  that raises its ceiling (D-5554: CLI-only), and no `seed` (`check` runs the seed in-verb, D-5518). */
export const ACCOUNT_SUBS = [
  'add', 'auth-start', 'auth-code', 'auth-cancel', 'set', 'check', 'enable', 'disable', 'credential', 'remove',
  'roster', 'or-management-remove', 'or-management-lower',
] as const;
export type AccountSub = (typeof ACCOUNT_SUBS)[number];

/** Each sub's bound, after which the child gets SIGTERM, then SIGKILL `ACCOUNT_OP_KILL_GRACE_MS` later (spec §3.9,
 *  §13.2): `check` 90 s (its probe turn), `add` 180 s, the rest 120 s. One home for both arms (A7's local spawn,
 *  A8's agent op). */
export const ACCOUNT_SUB_TIMEOUT_MS: Readonly<Record<AccountSub, number>> = {
  'add': 180_000, 'auth-start': 120_000, 'auth-code': 120_000, 'auth-cancel': 120_000, 'set': 120_000,
  'check': 90_000, 'enable': 120_000, 'disable': 120_000, 'credential': 120_000, 'remove': 120_000,
  'roster': 120_000, 'or-management-remove': 120_000, 'or-management-lower': 120_000,
};
export const ACCOUNT_OP_KILL_GRACE_MS = 5_000;
/** The most a sub's stdout may carry before the answer is cut and refused (spec §13.2's 8 MiB cap). */
export const ACCOUNT_OP_OUTPUT_MAX_BYTES = 8 * 1024 * 1024;

import type { AccountStateAnswer, AuthMethod, AuthStatusState, LaneState } from './accounts.js';
/** One lane on `GET /api/accounts`'s `lanes` (spec §3.4, §13.1; D-5517; accounts plan Task A12), keyed by lane id and
 *  read from `~/.cc-sessions/.accounts/<id>.json`. ONLY for a reader with the session verdict (D-5511): a dark gate's
 *  reader gets today's three fields and nothing else, and an armed gate refuses a box token before the handler. Never
 *  persisted by `offline.ts` (G15). Declared here, below every line the docs cite in this file (D-6058 (6)). `state` is `stateWordFor`'s answer
 *  (`shared/accounts.ts`); every other field is the lane-state file's, held to its grammar (`laneStateOf`) and masked
 *  on the server, its times in epoch ms. Absent fields were absent or off their grammar in the file. `ready` is the
 *  file's own account of A13's three conditions (a credential recorded, a seed verified after the last run, a last
 *  check of `ok`): display only, never `enable`'s authority, which reads the file on the box (D-5518). */
export interface LaneWire {
  state: AccountStateAnswer;
  check?: { verdict: string; at: number };
  identity?: string;
  identitySource?: LaneState['identitySource'];
  keyHint?: string;
  validatedAt?: number;
  credit?: { limit: number | null; remaining: number | null };
  mintedAt?: number;
  /** When the box signed the lane out, while no credential has gone in and no check has passed since (D-7992). */
  signedOutAt?: number;
  /** Whether the lane holds a credential, measured on the box (D-7992). Absent is a box too old to say, or one that cannot
   *  (`LaneState.credential`): `oldCredentialOf` (`pwa/src/accounts/connectFlow.ts`) is what reads the difference. */
  credential?: LaneState['credential'];
  /** `add` made this lane and `enable` has never switched it on (`neverEnabled`, D-7992): a sign-out on it is the connect
   *  sheet's own, and says nothing about the lane having been in use. */
  adding?: true;
  ready: boolean;
  notReadyReason?: LaneNotReadyReason;
}

/** Why `LaneWire.ready` is false, the first that applies: the lane state is absent or unreadable, a sign-out it records
 *  (`no-credential`, D-7992), no check, a last check not `ok`, no credential the box can find (the box's word alone,
 *  D-7732), or no seed verified after the last run. */
export const LANE_NOT_READY_REASONS = ['no-lane-state', 'not-checked', 'check-failed', 'no-credential', 'seed-unverified'] as const;
export type LaneNotReadyReason = (typeof LANE_NOT_READY_REASONS)[number];

/** The cap words `ccd caps` advertises for the account subs (N4; spec §13): `account-v2` is the first wave's write
 *  subs, advertised by the box task that ships them (A16); each later wave appends its own word (`account-auth-v1`, A22's
 *  sign-in sheet, D-7849). Accounts plan Task A12 reads `account-v2` for `connect.accountOps`. */
export const ACCOUNT_CAPS = ['account-v2', 'account-auth-v1', 'account-codex-v1'] as const;
export type AccountCap = (typeof ACCOUNT_CAPS)[number];

/** `GET /api/accounts`'s `connect` (spec §12.6, §13.1; D-5511), what the screen needs to offer an act and why it cannot: whether the fleet can run the account subs
 *  (`account-v2` in its measured caps, the refusing no-evidence polarity), the gate's posture, `cfg.origin`'s class, the first instant this session's step-up is no
 *  longer fresh (absent: none), and which of `ACCOUNT_CAPS` the fleet advertises (`caps`, D-7740: absent from an older server, which reads as none). */
export interface AccountsConnect {
  accountOps: 'available' | 'unsupported';
  gate: 'armed' | 'dark';
  origin: AccountOriginClass;
  stepUpFreshUntil?: number; caps?: readonly AccountCap[];
}

/** The acts `account_events` records (D-5516; spec §3.6), closed. `step-up-locked` (D-5512), `management-remove` and
 *  `ceiling-lower` (D-5554) name no lane; every other act names the lane it touched. */
export const ACCOUNT_ACTS = [
  'add', 'auth-start', 'auth-code', 'auth-cancel', 'auth-url-untrusted', 'set', 'check', 'enable', 'disable',
  'credential', 'retire-key', 'remove', 'discard', 'reconcile', 'management-remove', 'ceiling-lower',
  'revoke-acknowledged', 'step-up-locked',
] as const;
export type AccountAct = (typeof ACCOUNT_ACTS)[number];

/** The acts that may name no lane, so their row's `laneId` is NULL (and only theirs). `reconcile` names its lane after
 *  a failed op and none after a roster disagreement (D-6057). */
export const ACCOUNT_LANELESS_ACTS: readonly AccountAct[] = ['step-up-locked', 'management-remove', 'ceiling-lower', 'reconcile'];

/** How an act ended (D-5516): `unknown` is the outcome-unknown state of D-5518, never retried on its own. */
export const ACCOUNT_OUTCOMES = ['ok', 'refused', 'failed', 'unknown'] as const;
export type AccountOutcome = (typeof ACCOUNT_OUTCOMES)[number];

/** OpenRouter's key-plane outcomes, which ride an audit row's `code` beside the route refusal words (spec §3.6). */
export const ACCOUNT_KEY_PLANE_CODES = [
  'minted-deleted', 'minted-not-installed', 'pkce-minted-deleted', 'pkce-minted-not-installed', 'provider-delete-failed',
] as const;
export type AccountKeyPlaneCode = (typeof ACCOUNT_KEY_PLANE_CODES)[number];

/** How long an `account_events` row is kept (D-5516): a row older than this is swept. */
export const ACCOUNT_AUDIT_RETENTION_DAYS = 365;

/** Every word the account gate (`server/src/accounts/gate.ts`, D-5511) answers, in the order it refuses, each at its
 *  one status in `REFUSAL_STATUS` (`shared/refusal.ts`):
 *  `auth-off`          the gate is dark (501, D-5618's definition, reused): no loopback exception, because a dark
 *                      loopback box is the default deployment.
 *  `insecure-origin`   the gate is armed and `cfg.origin` is plain HTTP on a host that is not loopback (403): the
 *                      session cookie and the bundle are open to a man in the middle. Read from `cfg.origin` only.
 *  `unauthenticated`   any verdict but `session` (401). A box token is never one.
 *  `unsupported`       the fleet does not advertise the route's cap word, or the fleet state is unmeasured (501).
 *  `step-up-required`  the route asked for a step-up and this session has none from the last five minutes (403). */
export const ACCOUNT_GATE_REFUSALS = ['auth-off', 'insecure-origin', 'unauthenticated', 'unsupported', 'step-up-required'] as const;
export type AccountGateRefusal = (typeof ACCOUNT_GATE_REFUSALS)[number];

/** The class of `cfg.origin` the gate decides on, and `GET /api/accounts`'s `connect.origin` (A12): https, plain HTTP
 *  on a loopback host, or anything else. */
export type AccountOriginClass = 'https' | 'loopback' | 'insecure';

/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
const ACCOUNT_ORIGIN_CLASS_MAP: Record<AccountOriginClass, true> = { https: true, loopback: true, insecure: true };
export const ACCOUNT_ORIGIN_CLASSES: readonly AccountOriginClass[] =
  Object.keys(ACCOUNT_ORIGIN_CLASS_MAP) as AccountOriginClass[];

/** One credential shape (D-5513, plan Task A10): a bare regular-expression source, with no flags and no boundary, so
 *  each reader adds its own (`server/src/accounts/mask.ts` for every egress of session-derived text,
 *  `server/src/coord/redact.ts` for approval rows). */
export interface CredentialMask { readonly id: string; readonly source: string }

/** THE credential shapes a lane's files can hold, whether or not ccrc wrote them (D-5513, plan Task A10): the whole
 *  Anthropic `sk-ant-<kind><nn>-` family (the OAuth access token `oat`, the refresh token `ort` a login lane's
 *  `.credentials.json` holds, and the API key `api`), OpenRouter keys, the Codex gateway key (`ccrc-codex` reads it
 *  as `sk-` and 48 lowercase hex), the generic `sk-` rule and the JWT shape (so a Codex `auth.json`'s access, id and
 *  refresh tokens are covered), and the Codex `auth.json` token fields by name. The one home: `redact.ts`'s
 *  `KNOWN_TOKEN` and `JWT` read `genericSk` and `jwt` from here. Each specific family is its own entry, so it is
 *  masked even if the generic rule were ever narrowed. */
export const CREDENTIAL_MASKS = [
  { id: 'anthropic', source: String.raw`sk-ant-[a-z]{3}[0-9]{2}-[A-Za-z0-9_-]{8,}` },
  { id: 'openrouter', source: String.raw`sk-or-v1-[A-Za-z0-9]{8,}` },
  { id: 'codexGateway', source: String.raw`sk-[0-9a-f]{48}` },
  { id: 'genericSk', source: String.raw`sk-[A-Za-z0-9_-]{8,}` },
  { id: 'jwt', source: String.raw`eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*` },
  { id: 'codexTokenField', source: String.raw`(?<="(?:access_token|id_token|refresh_token|OPENAI_API_KEY)"\s*:\s*")(?:[^"\\\n]|\\.)+` },
] as const satisfies readonly CredentialMask[];
export type CredentialMaskId = (typeof CREDENTIAL_MASKS)[number]['id'];

/** One credential shape's source, by id. */
export function credentialMaskSource(id: CredentialMaskId): string {
  return CREDENTIAL_MASKS.find((m) => m.id === id)!.source;
}

/** What a masked credential reads as, everywhere session-derived text leaves the server (D-5513), except the drawer
 *  (`DRAWER_SECRET_MASK`, D-8694). */
export const SECRET_MASK = '‹secret masked›';
/** What the rest of a text reads as once it holds more candidate runs than the exact-bytes check's hard ceiling: the
 *  check fails closed, so no run is ever passed through unchecked (D-5513). */
export const SECRET_MASK_TOO_LARGE = '‹output too large to check, masked›';

/* D-6048 (ARCH-12): the derived runtime lists. They sat at the end of the file so adding them moved no line that other
 * files cite by number; citations are anchors now (D-6928), so a derived list goes beside its type. */
/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom): a member added
 *  to the union with no key here fails to compile. `server/test/rings/wire-totality.test.ts` holds every exported
 *  literal union in `shared/` to that. */
const SESSION_STATUS_MAP: Record<SessionStatus, true> = { busy: true, idle: true, dead: true };
export const SESSION_STATUSES: readonly SessionStatus[] = Object.keys(SESSION_STATUS_MAP) as SessionStatus[];

/** D-6048 (ARCH-12): the runtime list, in the union's declaration order (not the order the buckets read in, which is
 *  `BUCKET_ORDER`, near the top of this file, D-7188). */
const SESSION_BUCKET_MAP: Record<SessionBucket, true> = {
  attention: true, working: true, done: true, idle: true, cleanup: true, archived: true, dead: true,
};
export const SESSION_BUCKETS: readonly SessionBucket[] = Object.keys(SESSION_BUCKET_MAP) as SessionBucket[];

/** D-6048 (ARCH-12): the runtime list, derived from the type, and the one way to narrow an untrusted value to a
 *  `PoolsEnforcement` (the fleet store's `pools` frame gate reads it for `enforcement` and `accountPools`). The
 *  CONSTANT is cast, never the input (`isSessionRole`'s rule). */
const POOLS_ENFORCEMENT_MAP: Record<PoolsEnforcement, true> = { enforced: true, unavailable: true, unknown: true };
export const POOLS_ENFORCEMENTS: readonly PoolsEnforcement[] =
  Object.keys(POOLS_ENFORCEMENT_MAP) as PoolsEnforcement[];
export function isPoolsEnforcement(v: unknown): v is PoolsEnforcement {
  return typeof v === 'string' && (POOLS_ENFORCEMENTS as readonly string[]).includes(v);
}

/** What a `collect` `done` journals of the leaf it acted on (path-identity spec §3.4, TR1 A): `removed` on
 *  `_ws_collect_finish`'s line (the slot's leaf proven gone after this collection removed it), `absent` on the
 *  witness-only arm's (no leaf stood at the witness's path). Spelled ONCE, as a total table's keys. Not the audit
 *  document's `collect.leaf` (`present`/`absent`), which is another wire. APPENDED at the foot, never inserted above:
 *  the manual and the frozen spec and plan corpus cite this file by line. */
export type CollectLeafEndWord = 'removed' | 'absent';
const COLLECT_LEAF_END_TABLE: Readonly<Record<CollectLeafEndWord, true>> = { removed: true, absent: true };
export const COLLECT_LEAF_END_WORDS: readonly CollectLeafEndWord[] = Object.keys(COLLECT_LEAF_END_TABLE) as CollectLeafEndWord[];
export function isCollectLeafEndWord(v: unknown): v is CollectLeafEndWord {
  return typeof v === 'string' && (COLLECT_LEAF_END_WORDS as readonly string[]).includes(v);
}

// ── Accounts: the deny guard on every fleet session (D-6202; accounts plan Task A9, spec §3.1) ─────────────────────
// APPENDED at the foot, never inserted above: the manual and the frozen spec and plan corpus cite this file by line.

/** The `ccrc account` subs that only read: no deny rule names them and the hook never refuses them. `roster` is what
 *  `_account_still_rostered`'s refusal of a swap tells its reader to run (the operator's Q8 ruling of 2026-10-19). */
export const ACCOUNT_READ_SUBS: readonly AccountSub[] = ['roster'];

/** The account verbs no agent sub reaches (CLI-only: D-5518's `seed`, D-5554's management key, the sign-in helper and
 *  its pane), each mapped to the spelling a shell runs it by. `ACCOUNT_DENY_RULES` names every one, which the sub union
 *  alone cannot hold: A8's union has no `seed` and spells the management subs `or-management-remove|lower`. */
export const ACCOUNT_CLI_ONLY_VERBS: Readonly<Record<string, string>> = Object.freeze({
  'seed': 'ccrc account seed',
  'openrouter-management install': 'ccrc account openrouter-management install',
  'openrouter-management check': 'ccrc account openrouter-management check',
  'openrouter-management remove': 'ccrc account openrouter-management remove',
  'openrouter-management ceiling': 'ccrc account openrouter-management ceiling',
  'ccd-account-auth': 'ccd-account-auth',
  'ccd account-pane': 'ccd account-pane',
});

/** The `ccrc account` words the guard refuses: every mutating sub, `seed`, and `openrouter-management` (every sub of
 *  it). The one list: the deny rules below, the approval classifier's forbidden rows (`FORBIDDEN_PATTERNS`) and, by
 *  iteration, the hook's `ACCTV` copy. One `|`-joined string, as `CHILD_DENY_CCD_VERBS` is, so a verb census never
 *  reads a quoted sub here as a composer of it. `roster` and `candidates` are reads and stay out. */
export const ACCOUNT_DENY_SUBS: readonly string[] =
  'add|auth-start|auth-code|auth-cancel|set|check|enable|disable|credential|remove|seed|openrouter-management'.split('|');

/** The account paths the guard covers (spec §3.1; the Linear slot store and legacy key, D-7675; the operator's pasted
 *  secrets, programme ledgers plan PL6; the Overlord's private store, W1; the door process's directory, which holds its launch nonce, W1 door process A1; a launch's gateway credential, Kit W4), `~`-anchored: Read (and Bash) of every one of these fifteen, writes under `ACCOUNT_WRITE_DIRS`' nine (the Kit entries are the ccrc package, a session's kit route file, pin and launch credential digest record, Kit W2 PR B and W4, and the package store). Exact, never a parent: a session confirming a move reads `~/.cc-sessions/swap.log`
 *  and `~/.cc-sessions/<id>.wrapper`; a read of `.accounts/<id>.json` (spec §3.1 lists writes only) or `~/.ccrc/linear.json` is not refused. */
export const ACCOUNT_SECRET_PATHS: readonly string[] =
  ['~/.cc-secrets/**', '~/.ccrc/auth-scratch/**', '~/.ccrc/codex/*/runtime.env', '~/.ccrc/agent.env', '~/.ccrc/linear/**', '~/.ccrc/linear.key', '~/.ccrc/operator-secrets/**',
   // Overlord W1 private store A (spec §9.4): the operator's private store, its journal, quarantine, backup copy and restore leftovers
   '~/.ccrc/operator-model.db*', '~/.ccrc/privacy-journal.log', '~/.ccrc/privacy-journal.torn/**', '~/ccrc-backups/*/operator-model.db*',
   '~/.ccrc/coordination-restore.stage/*/operator-model.db*', '~/.ccrc/coordination-restore.foreign/*/operator-model.db*', '~/.cc-sessions/.door/**', '~/.cc-sessions/kit/cred/**'];
export const ACCOUNT_WRITE_DIRS: readonly string[] = ['~/.cc-sessions/.auth/**', '~/.cc-sessions/.accounts/**', '~/.cc-sessions/.door/**', '~/.ccrc/authority-witness.json', '~/.cc-sessions/kit/**', '~/.cc-sessions/*.kit', '~/.cc-sessions/*.kitpin', '~/.cc-sessions/*.launchcred', '~/.ccrc/kit/**'];
/** The roster and its generated mirror: the files that carry an account's placement, pool and billing and continuity
 *  facts (`set-facts` writes them, behind the door's step-up). Writes only; a read stays open. Exact files, as above. */
export const ACCOUNT_ROSTER_FILES: readonly string[] = ['~/.ccrc/accounts.json', '~/.ccrc/accounts.sh'];
/** The direct runs of the verb's script (`deploy/account-op.mjs`) a bare prefix rule can name; the hook's account arm
 *  matches the script's name in any path-qualified, installed-tree or `$VAR` form, which a prefix rule cannot. */
export const ACCOUNT_OP_RUNS: readonly string[] = ['node deploy/account-op.mjs', 'node ./deploy/account-op.mjs', './deploy/account-op.mjs'];

/** The Linear MCP tools no fleet session may call (D-7674, #1444 spec §11): every Linear act goes through `ccrc-api linear`
 *  and the server's proxy, never a sign-in of a session's own. `mcp__claude_ai_Linear` is the claude.ai Linear connector's
 *  fixed prefix, which names no workspace, so the rule refuses every tool it offers. A per-account MCP server's name is the
 *  operator's and may name a workspace, so this public tree cannot list it; no server-name wildcard ships, because whether
 *  the pinned Claude Code honours one is not in CF13's rig record, and those entries stay the rollout's manual removal. */
export const LINEAR_MCP_DENY: readonly string[] = ['mcp__claude_ai_Linear'];

/** The `permissions.deny` list of `~/.cc-sessions/account-deny.settings.json` (D-6202), which `ccd` passes to EVERY
 *  fleet session's spawn in its one `--settings` (a top-level row, a routed row and a `.child` row alike), beside the
 *  children's `CHILD_DENY_RULES`. An accident guard: `bash -c` with an assembled string, another interpreter or a
 *  script file runs past it, and the session hook's account arm (`ccd/session-hook.sh`) covers the path-qualified,
 *  quoted and `$VAR` forms these bare rules cannot (CF13's rig record: no leading wildcard matched). Bare `env` and
 *  `printenv` have NO rule here: CF13's record never measured an exact (no `:*`) rule, and a prefix rule would refuse
 *  `env FOO=1 ccd swap-self …`; the hook alone refuses the bare forms. It NEVER names a swap path (the operator's Q8
 *  ruling of 2026-10-19): under either of `ccd`'s names no rule but `account-pane`, no bare `account` under either of
 *  `ccrc`'s, no parent directory. The installer's bash copy is held equal to this list by iteration (`account-deny.test.ts`). */
export const ACCOUNT_DENY_RULES: readonly string[] = [
  ...[...ACCOUNT_DENY_SUBS, 'openrouter-management ceiling'].flatMap((w) => commandNames('ccrc').map((c) => `Bash(${c} account ${w}:*)`)),   // `ceiling` named on its own
  // then the operator's terminal finish (`ccrc setup`, which signs Claude and GitHub in) and its script run directly, the hook reading any path (effortless install wave 9, D-9454)
  'Bash(ccd-account-auth:*)', ...commandNames('ccd').map((c) => `Bash(${c} account-pane:*)`), ...[...commandNames('ccrc').map((c) => `${c} setup`), 'bash ccd/ccrc-setup', 'bash ./ccd/ccrc-setup', './ccd/ccrc-setup'].map((r) => `Bash(${r}:*)`),   // one line: the file's growth cap
  ...ACCOUNT_SECRET_PATHS.map((p) => `Read(${p})`),
  ...ACCOUNT_WRITE_DIRS.map((p) => `Edit(${p})`),
  ...ACCOUNT_ROSTER_FILES.map((p) => `Edit(${p})`),
  ...ACCOUNT_OP_RUNS.map((r) => `Bash(${r}:*)`),
  ...LINEAR_MCP_DENY,
];

/** `FleetHealth`'s disk block (D-6615), declared HERE at the foot as an interface merge, with its type import beside it,
 *  so no line above moves and every line citation into this file (the manual's, the specs', the compaction card's)
 *  still holds. TypeScript merges it into `FleetHealth` above: it is one member of that interface. */
import type { DiskHealth } from './disk.js';
export interface FleetHealth {
  /**
   * The fleet's disk alarm (`DiskHealth`): the level of the worst work filesystem, each filesystem's own level,
   * the expected mounts and the pressure flag, held by the watcher's `sweepDisk` once a minute. Optional for the same
   * absence-permits reason as the blocks above: absent until the first sweep. Read it through `readDiskHealth` alone;
   * absent reads as UNKNOWN, never as a healthy disk.
   */
  disk?: DiskHealth;
}

// ── THE REAPING BREADCRUMB (ARCH-25, #531) ── at the foot, like the lane block above, so no line cited above it
// moves. The one runtime import here, and from an L0 sibling that itself imports nothing (`reapcrumb.test.ts`).
import { parseReapCrumb, type ReapCrumb } from './reapcrumb.js';
/** An absent, null or empty crumb is none; any other string goes through `parseReapCrumb`. */
const optReapCrumb = (o: RawObj, k: string): ReapCrumb | null => {
  const raw = optStr(o, k);
  return raw === null || raw === '' ? null : parseReapCrumb(raw);
};

/**
 * D-6790: the ONE predicate every box-token route write asks before it names a class (operator ruling 2026-10-24: Fable
 * runs only when the operator selects it). `true` when the fields set `class` to `fable`, spelled as ccd's vocabulary
 * spells it or with the case and padding ccd would have to fold. `POST /api/runs/:id/route` (the manual write and a
 * ladder result) and a dispatch's route (`coord/dispatchDecide.ts`) refuse on it with `409 fable-operator-only`. The
 * cookie-session routes the operator's PWA uses never ask it: a human's explicit choice of Fable stays open there.
 */
export function routeNamesFable(r: Readonly<Partial<Record<string, string>>>): boolean {
  return r.class?.trim().toLowerCase() === 'fable';
}

// D-6778's inbox wire shapes sit at the file's end so no line this file's citations name moves.
/** D-6778 (mail inbox, spec §3.3 step 4): the page budget of `GET /api/mail/inbox`, in bytes of rendered text.
 *  Twenty KiB holds two bodies at `MAIL_BODY_MAX_BYTES` with their headers; a page always holds one entry. */
export const MAIL_INBOX_PAGE_MAX_BYTES = 20 * 1024;

/** D-6778: the info string on the fence one inbox entry is printed in. Deliberately NOT `MAIL_ENVELOPE_FENCE`, so
 *  `parseFetchedMailEnvelope` answers `not-mail` on an inbox print (spec §3.4). */
export const MAIL_INBOX_FENCE_INFO = 'ccrc-inbox';

/** One printed inbox entry: the DELIVERY id (the only id shown) and the rendered, masked text. */
export interface MailInboxEntry { deliveryId: number; text: string }

/** `GET /api/mail/inbox`'s 200 body. `remaining` counts ackable deliveries the page budget left out; `abandoned`
 *  counts mailbox rows the inbox set leaves out (parks an ack refuses). */
export interface MailInboxAnswer { ok: true; deliveries: MailInboxEntry[]; remaining: number; abandoned: number }

/** D-6778: read the inbox answer off the wire, or `null` when it is not that shape. */
export function readMailInboxAnswer(x: unknown): MailInboxAnswer | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (o.ok !== true || !Array.isArray(o.deliveries)) return null;
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  if (!count(o.remaining) || !count(o.abandoned)) return null;
  const deliveries: MailInboxEntry[] = [];
  for (const d of o.deliveries) {
    if (typeof d !== 'object' || d === null) return null;
    const e = d as Record<string, unknown>;
    if (typeof e.deliveryId !== 'number' || !Number.isSafeInteger(e.deliveryId) || e.deliveryId <= 0) return null;
    if (typeof e.text !== 'string') return null;
    deliveries.push({ deliveryId: e.deliveryId, text: e.text });
  }
  return { ok: true, deliveries, remaining: o.remaining, abandoned: o.abandoned };
}

/**
 * What a run's bound sessions have spent, from the usage sweep (D-6799). A
 * MEASUREMENT, never a budget: no route refuses on it. `proxyUsd` is the sweep's
 * API-rate-card proxy over its PRICED classes (an unpriced class adds tokens and
 * no dollars), so it ranks work and is never an invoice. `measuredAt` is the
 * sweep pass's own `finishedAt`, so a reader can age the figure.
 *
 * Two answers, never one: `measured: false` says WHY nothing could be added up
 * (no session bound yet, no sweep file, an unreadable or malformed one, or a
 * sweep that has not yet seen any of the run's sessions), and is never folded
 * into `measured: true` with zero tokens.
 */
export type RunSpendUnmeasuredReason = 'no-session' | 'no-sweep' | 'unreadable' | 'malformed' | 'not-swept';
const RUN_SPEND_UNMEASURED_REASON_MAP: Record<RunSpendUnmeasuredReason, true> = {
  'no-session': true, 'no-sweep': true, unreadable: true, malformed: true, 'not-swept': true,
};
export const RUN_SPEND_UNMEASURED_REASONS: readonly RunSpendUnmeasuredReason[] =
  Object.keys(RUN_SPEND_UNMEASURED_REASON_MAP) as RunSpendUnmeasuredReason[];

/** The only way to narrow an untrusted word to a `RunSpendUnmeasuredReason`. */
export const isRunSpendUnmeasuredReason = (v: unknown): v is RunSpendUnmeasuredReason =>
  typeof v === 'string' && Object.hasOwn(RUN_SPEND_UNMEASURED_REASON_MAP, v);
export interface RunSpendTokens { input: number; cacheWrite: number; cacheRead: number; output: number }
export type RunSpend =
  | { measured: true; tokens: RunSpendTokens; proxyUsd: number; measuredAt: string }
  | { measured: false; reason: RunSpendUnmeasuredReason };

/** One drift line of the digest (D-5923, spec 4.6): a finding open at the window's end. `ageMs` runs from the fact's
 *  own time where it has one, else from first sight, to the window's end (to now, for a window not closed yet). `sessionId` is the session a session kind
 *  names and `runId` the run a run kind names (the programme's newest open run for `claimant-gone`); each is null
 *  where it does not apply, and the PWA maps them to a target through the Inbox target model. */
export interface DriftLine {
  readonly key: string;
  readonly kind: DriftKind;
  readonly subject: string;
  readonly detail: string;
  readonly ageMs: number;
  readonly sessionId: string | null;
  readonly runId: number | null;
}

/** Which death: the registry never listed the id, or one of the lifecycle words `lifecycleIsDead` names. The ONE
 *  definition (ARCH-47, #782), in L0 so `server/src/sessionReading.ts` and `server/src/deadCoordinator.ts` both import it
 *  without either importing the other: `deadCoordinator.ts`'s `ClaimantDeadCause` and `CLAIMANT_DEAD_CAUSES` are these,
 *  so a new word lands in both. `DEAD_LIFECYCLES` is its other half; it sits at the file's end rather than beside that
 *  list so no line citation into this file moves. `coord-reclaim.test.ts` holds it equal to
 *  `['absent', ...DEAD_LIFECYCLES]`. */
export const DEAD_CAUSES = ['absent', 'stopped', 'orphan', 'never-started'] as const satisfies
  readonly ('absent' | SessionLifecycle)[];
export type DeadCause = typeof DEAD_CAUSES[number];

/** The answer of a successful `POST /api/runs/:id/advance`. `checksMail` is the capability token of PR landing in ccrc
 *  (stage 1, spec §3.7): present only on an advance to `merging` whose episode was decided `live`, so a coordinator that
 *  reads it knows the server will mail the checks and may end its turn. Its one reader is the coordinator, through the
 *  answer `ccrc-api runs advance` prints.
 *
 *  `verifiedHead` (landing order wave 4, D-7102) is the live branch tip a stale claim was accepted AT, on a project the
 *  operator opted in to the radar's lineage: the episode's head and the landing's recorded head. ABSENT means the claim
 *  itself was the head (every other advance, and every project not opted in). ADDITIVE and optional (`FLEET_PROTO`
 *  untouched); its one reader is the coordinator skill's text, which binds it wherever it spells `<handoffCommit>`. */
export interface AdvanceOk {
  ok: true; run: RunSummary; checksMail?: typeof CHECKS_MAIL_TOKEN; verifiedHead?: string;
  /** Landing order wave 5e (D-7627): what the landing line recorded for this advance. `kind` is the store's
   *  `LandingWrite` word and the answer is exactly that union (`shared/landingLine.ts`): `kept` carries its `state`,
   *  `pinned` its `entry` and `created`, `ejected` its `entry`, the rest nothing. ADDITIVE and optional: an older
   *  server's answer carries none. */
  landing?: LandingWrite;
}

/** How far ahead of the reader's clock a radar file's own `at` may read and still be trusted (D-7475). */
export const FRESH_FUTURE_SKEW_S = 60;

/** A radar file's clock, read as fresh: written at most `freshS` ago and at most FRESH_FUTURE_SKEW_S ahead (D-7475). The
 *  one rule of the landing radar's files on the server: the readers of the `enabled` marker, a lineage doc and (wave 4b)
 *  the `probe` doc take it, so no server reader keeps a copy. The PWA reads `landingShown` below instead, for the reason
 *  D-7481 records. `at` is the file's own string, read as
 *  `Date.parse` reads it; a missing, non-string or unparseable one is not fresh. Pure: `nowMs` is the caller's clock. */
export function freshWithin(at: unknown, freshS: number, nowMs: number): boolean {
  if (typeof at !== 'string') return false;
  const t = Date.parse(at);
  if (Number.isNaN(t)) return false;
  const ageMs = nowMs - t;
  return ageMs <= freshS * 1000 && ageMs >= -FRESH_FUTURE_SKEW_S * 1000;
}

/** Four timer intervals of the radar (doctor's CCRC_LAND_PROBE_STALE_S); both sides age a landing by it (D-7482). */
export const RADAR_PROBE_FRESH_S = 1200;

/** The one shape of a radar stamp: the `at` the radar writes is `%Y-%m-%dT%H:%M:%SZ` (wave 3b), UTC, fixed width, so a
 *  stamp of any other shape (no zone, millis, a space for the `T`) is a doc or a frame the radar did not write, and two
 *  stamps order by plain string comparison. Shape only: a reader still asks `freshWithin` or `landingShown` for the clock. */
export const isRadarStamp = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v);

/** The DISPLAY's clock rule for a landing's `at` (D-7481): the stale bound only. Legitimately different from
 *  `freshWithin`: a phone's clock is not the fleet box's, and a device clock that runs behind must not hide every live
 *  landing, while the server has already refused a doc dated ahead. The one reader is the PWA's `landingOf`. A missing,
 *  non-string or unparseable `at` is not shown. Pure: `nowMs` is the caller's clock. */
export function landingShown(at: unknown, nowMs: number): boolean {
  if (typeof at !== 'string') return false;
  const t = Date.parse(at);
  if (Number.isNaN(t)) return false;
  return nowMs - t <= RADAR_PROBE_FRESH_S * 1000;
}

const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isPrNum = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isRawObj = (v: unknown): v is RawObj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `FleetSession.landing` read from a persisted row (or by the PWA's `landingOf`): every field checked, and anything
 *  malformed answers `undefined`, which the caller spreads as an ABSENT key, never as a throw or a null (D-7481). The
 *  session around it is kept. */
export function reviveSessionLanding(o: RawObj, k: string): SessionLanding | undefined {
  const v = o[k];
  if (!isRawObj(v)) return undefined;
  const base = v['base'];
  const cut = v['cut'];
  if (!isRadarStamp(v['at']) || !isPrNum(v['pr']) || typeof v['head'] !== 'string' || typeof v['baseRef'] !== 'string') return undefined;
  if (!isRawObj(base) || !isLandingMergeState(base['state'])) return undefined;
  if (base['paths'] !== undefined && !isStrArr(base['paths'])) return undefined;
  if (base['pathsCut'] !== undefined && typeof base['pathsCut'] !== 'boolean') return undefined;
  if (typeof v['paired'] !== 'boolean') return undefined;
  const conflicts = v['conflicts'];
  if (!Array.isArray(conflicts)) return undefined;
  const outConflicts: LandingConflict[] = [];
  for (const c of conflicts as unknown[]) {
    if (!isRawObj(c) || !isPrNum(c['pr']) || !isStrArr(c['paths']) || typeof c['pathsCut'] !== 'boolean') return undefined;
    outConflicts.push({ pr: c['pr'], paths: c['paths'], pathsCut: c['pathsCut'] });
  }
  const unm = v['unmeasuredWith'];
  if (!Array.isArray(unm) || !(unm as unknown[]).every(isPrNum)) return undefined;
  if (!isRawObj(cut) || typeof cut['heads'] !== 'boolean' || typeof cut['pairs'] !== 'boolean' || typeof cut['unbound'] !== 'boolean') return undefined;
  return {
    at: v['at'], pr: v['pr'], head: v['head'], baseRef: v['baseRef'],
    base: {
      state: base['state'],
      ...(base['paths'] === undefined ? {} : { paths: base['paths'] }),
      ...(base['pathsCut'] === undefined ? {} : { pathsCut: base['pathsCut'] }),
    },
    paired: v['paired'], conflicts: outConflicts, unmeasuredWith: unm as number[],
    cut: { heads: cut['heads'], pairs: cut['pairs'], unbound: cut['unbound'] },
  };
}

/** `FleetHealth`'s host-pressure block (#1170), at the foot as an interface merge, the disk block's rule, so no line
 *  cited above moves. */
import type { HostPressureHealth } from './pressure.js';
export interface FleetHealth {
  /**
   * The fleet host's memory and io PSI as the server's pressure lane last read it, its level, and the link's
   * classification by it (`link: 'host-pressure'` is a stalled link whose last reading showed the host stalling: the
   * agent alive, the host thrashing). Optional for the absence-permits reason: an older server omits it. Read it
   * through `readHostPressure` alone; absent reads as UNKNOWN, never as a calm host.
   */
  psi?: HostPressureHealth;
}

// ── Accounts: Check and the kill switch (accounts plan Task A14, D-7732; spec §10, §13.1) ──────────────────────────
// APPENDED at the foot, never inserted above: the manual and the frozen spec and plan corpus cite this file by line.

/** The words the lane routes (`server/src/accounts/routes.ts`) answer of their own, each with its one status in
 *  `REFUSAL_STATUS` (D-7732). The verb's own `not-ready` rides the existing `not-ready` word with its `reason`, and an
 *  id the roster does not hold answers the existing `not-found`.
 *  `lane-busy`          another account act holds the lane's lock (409): nothing ran, a retry may.
 *  `last-enabled-home`  disable would leave no lane that can take a new session (409, spec §10).
 *  `lane-act-refused`   the verb refused for a reason of its own (409); its code rides `verbCode` when it is a word,
 *                       never its sentence.
 *  `outcome-unknown`    the act outran its bound or its answer was lost (502): the box may have acted, so the server
 *                       reconciled and the screen re-reads; it is never retried on its own (D-5518). `check-unrecorded`: a check ran and the lane state doesn't hold it (502, D-8051 (17)). */
export const ACCOUNT_ROUTE_REFUSALS = ['lane-busy', 'last-enabled-home', 'lane-act-refused', 'outcome-unknown', 'check-unrecorded'] as const;
export type AccountRouteRefusal = (typeof ACCOUNT_ROUTE_REFUSALS)[number];

/** `POST /api/accounts/:id/check`'s 200 (spec §13.1): the lane as the server reads it after the check and its seed. */
export interface AccountCheckAnswer {
  readonly ok: true;
  readonly lane: LaneWire;
}

/** `POST /api/accounts/:id/enable` and `/disable`'s 200 (spec §13.1): the roster `GET /api/accounts` answers, and the
 *  lane as the server reads it after the switch. */
export interface AccountSwitchAnswer {
  readonly ok: true;
  readonly roster: RosterWire[];
  readonly lane: LaneWire;
}

// ── Accounts: the write routes (accounts plan Task A17, D-7738, D-7739; spec §3.2, §3.3, §11, §13.1) ────────────────
// APPENDED at the foot, never inserted above: the manual and the frozen spec and plan corpus cite this file by line.

/** The words the write routes (`server/src/accounts/routes.ts`) answer of their own, each with its one status in
 *  `REFUSAL_STATUS` (D-7739). The verb's own codes that the first wave's screens word cross as these words, never as the
 *  verb's sentence; any other verb code rides the lane routes' `lane-act-refused` with `verbCode`. The Linear routes'
 *  `key-rejected` (400) is reused for a token the provider refused, and `unmeasured` (502) for a session list the
 *  server could not read.
 *  `key-charset`        the secret carries a NUL, another C0 byte or DEL, is empty, or is over 8 KiB (400): refused at
 *                       the route before any op, and again by the verb (spec §3.3).
 *  `confirm-mismatch`   remove's typed confirm is not the lane's id (400, spec §11.5).
 *  `not-discardable`    discard on a lane that was ever switched on, that this box has no record of adding, that is on,
 *                       or that a session names (409, spec §11.5): checked by the route before the op, and again by the
 *                       verb.
 *  `lane-exists`        an add for an id the server's roster already holds (409): after an add whose outcome was
 *                       unknown, the reconcile may have found the lane, so the retry answers the lane, never the verb's
 *                       `duplicate-id` (spec §6.2). The answer carries the `lane`.
 *  `bad-stated`         `set`'s stated account is empty, longer than 120 characters or carries a control byte (400).
 *  `token-unverified`   the provider did not answer the token's probe: nothing was saved (503, spec §6.3).
 *  `config-dir-exists`  the lane's config directory already exists (409, G20), with `signedIn` when the box measured it.
 *  `live-sessions`      sessions run on the lane (409), their ids in `sessions`.
 *  `sleeping-sessions`  sessions sleep on the lane (409, N3), their ids in `sessions`.
 *  `upstream`           the lane is the upstream lane every generated wrapper execs (409).
 *  `last-home-able`     the change would leave no lane that can take a new session (409).
 *  `auth-in-progress`   a sign-in for the lane is in flight (409, spec §3.9).
 *  `not-a-token-lane`   a stated account for a sign-in lane, whose account `check` measures (409).
 *  `duplicate-id`       the verb found the id taken although the server's roster did not hold it (409): a race the
 *                       reconcile settles.
 *  `org-looks-like-an-id` an organization label shaped like an organization id (400, account organization A3). */
export const ACCOUNT_WRITE_REFUSALS = [
  'key-charset', 'confirm-mismatch', 'not-discardable', 'lane-exists', 'bad-stated', 'token-unverified',
  'config-dir-exists', 'live-sessions', 'sleeping-sessions', 'upstream', 'last-home-able', 'auth-in-progress',
  'not-a-token-lane', 'duplicate-id', 'org-looks-like-an-id',
] as const;
export type AccountWriteRefusal = (typeof ACCOUNT_WRITE_REFUSALS)[number];

/** `POST /api/accounts`'s body (spec §13.1, the first wave's fields). `credential` is the pasted secret: held for the
 *  request only, passed on the op's stdin, never answered. `limit`, `limitReset`, `expiresIn` and `models` are later
 *  waves' and refused here. */
export interface AccountAddBody {
  provider: string;
  id: string;
  label: string;
  hue: string;
  method?: string;
  credential?: string;
  placement?: 'overflow' | 'full';
  adopt?: true;
}

/** `POST /api/accounts`'s 200: the roster `GET /api/accounts` answers, the new lane as the server reads it, and the
 *  node it was added on. */
export interface AccountAddAnswer {
  readonly ok: true;
  readonly roster: RosterWire[];
  readonly lane: LaneWire;
  readonly fleetIdentity: string | null;
}

/** `POST /api/accounts/:id/credential`'s body in the first wave: a replacement secret by paste (spec §9). */
export interface AccountCredentialBody { credential: string }

/** `POST /api/accounts/:id/credential`'s 200: the lane as the server reads it after the swap. */
export interface AccountCredentialAnswer {
  readonly ok: true;
  readonly lane: LaneWire;
}

/** `POST /api/accounts/:id/set`'s body in the first wave: a token lane's stated account (1 to 120 printable
 *  characters, carried to the verb on stdin because it names a person) and the lane's placement. */
export interface AccountSetBody { stated?: string; placement?: 'overflow' | 'full' }

/** What a remove does with a Codex lane's sign-in folder (spec §11 step 4; D-8051 (3)): the sheet's line, on by default. */
export type AccountCodexAuthFate = 'delete' | 'keep';
const ACCOUNT_CODEX_AUTH_FATE_MAP: Record<AccountCodexAuthFate, true> = { delete: true, keep: true };
export const ACCOUNT_CODEX_AUTH_FATES: readonly AccountCodexAuthFate[] = Object.keys(ACCOUNT_CODEX_AUTH_FATE_MAP) as AccountCodexAuthFate[];

/** `POST /api/accounts/:id/remove`'s body (spec §11): `remove` with the typed id, `discard` (no typed confirm), or
 *  `check`, the pre-check, which changes nothing. */
export type AccountRemoveBody = { mode: 'remove'; confirmId: string; codexAuth?: AccountCodexAuthFate } | { mode: 'discard' } | { mode: 'check' };

/** The credential kinds the removal ledger and the revoke checklist name (spec §11.3), each with its state at the
 *  provider and the page that revokes it, as words the sheet maps to its link: the box never answers a URL. A sign-in's
 *  state is `unmeasured` until G23 runs (the OA1 record of 2026-11-01): never `ended`, never `still-valid`. */
export const AT_PROVIDER_KINDS = ['anthropic-token', 'anthropic-sign-in', 'openrouter-key', 'api-key', 'codex'] as const;
export type AtProviderKind = (typeof AT_PROVIDER_KINDS)[number];
export const AT_PROVIDER_STATES = ['still-valid', 'unmeasured'] as const;
export const AT_PROVIDER_PAGES = ['claude-code-settings', 'claude-account-settings', 'openrouter-keys', 'chatgpt-settings'] as const;
export interface AtProviderRow {
  readonly kind: AtProviderKind;
  readonly state: (typeof AT_PROVIDER_STATES)[number];
  readonly revokeAt: (typeof AT_PROVIDER_PAGES)[number] | null;
}

/** `POST /api/accounts/:id/remove`'s 200 for `remove` and `discard` (spec §11.3): the roster after the removal, and the
 *  verb's ledger as it answered it: what it removed and kept on the box, the sessions it rehomed, and what is still
 *  valid at the provider. */
export interface AccountRemoveAnswer {
  readonly ok: true;
  readonly roster: RosterWire[];
  readonly removed: readonly string[];
  readonly kept: readonly string[];
  readonly rehomed: readonly string[];
  readonly atProvider: readonly AtProviderRow[];
}

/** `POST /api/accounts/:id/remove`'s 200 for `check` (spec §11.1): the box's measurements, read just now. `live` is null
 *  when the box could not ask tmux. */
export interface AccountRemoveCheckAnswer {
  readonly ok: true;
  readonly check: {
    readonly live: number | null;
    readonly sleeping: readonly string[];
    readonly archived: number;
    readonly upstream: boolean;
    readonly otherHomeAble: number;
    readonly authInProgress: boolean;
    readonly discardable: boolean;
    readonly at: number;
  };
  readonly fleetIdentity: string | null;
}

/** `POST /api/accounts/revoke-ack`'s body (N6, D-7738): the lane (which may already be gone) and the credential kind
 *  the operator ticked "I revoked it" for. It writes one `revoke-acknowledged` audit row with no value and runs no op. */
export interface AccountRevokeAckBody { laneId: string; kind: AtProviderKind }

// ── Accounts: the sign-in routes (accounts plan Task A21, D-7792, D-7793; spec §3.7, §3.8, §6.2, §9, §13.1) ──────────
// APPENDED at the foot, never inserted above: the manual and the frozen spec and plan corpus cite this file by line.

/** The cap word the sign-in routes gate on (N4; D-7750 (10), D-7793 (1)): `account-auth-v1`, which A20's `ccd caps`
 *  advertises. Held out of {@link ACCOUNT_CAPS} until the screen that runs a sign-in shipped; A22's sheet runs Mint and
 *  Sign in, so it is `ACCOUNT_CAPS`' second word (D-7849 (1)) and `connect.caps` offers it, and the Anthropic sheet
 *  opens on Mint, the first method of the provider table it does not narrow. */
export const ACCOUNT_AUTH_CAP = 'account-auth-v1';
/** The cap word of the ChatGPT lane (accounts plan Tasks A24 and A25, D-8051 (1)): `ccd caps` answers it once the box can
 *  add a Codex lane, and it is `ACCOUNT_CAPS`' third word now the sheet that runs its sign-in has shipped. `connect.caps`
 *  still holds it back while `AUTH_URL_HOSTS['openai-login']` is empty, because the start route would refuse that sign-in
 *  (`accountsConnect`): no sheet may add a lane that it cannot then sign in. */
export const ACCOUNT_CODEX_CAP = 'account-codex-v1';

/** The words the sign-in routes (`server/src/accounts/routes.ts`) answer of their own, each with its one status in
 *  `REFUSAL_STATUS` (D-7793). The verb's own codes of the same spelling cross as these words, never as its sentence.
 *  `bad-code`              the code is off its method's shape, or its bytes off the stdin rule (400): nothing was sent,
 *                          and the attempt still waits for a code.
 *  `code-already-sent`     the attempt already has its code; a code works once (409).
 *  `no-auth-attempt`       no attempt with that id is running for the lane, here or on the box (409).
 *  `not-your-attempt`      another session started the attempt; only it may send the code (403, spec §3.7).
 *  `auth-url-untrusted`    the status file did not echo the attempt, or named a URL, host or device code off the
 *                          method's allowlist (409, N2): the attempt was ended and the answer carries no URL.
 *  `auth-unsupported-here` the fleet node cannot run a sign-in (501), with the verb's `reason` when it is one of
 *                          `AUTH_UNSUPPORTED_REASONS`.
 *  `method-unmeasured`     the method's sign-in host has not been measured on a box, so the server would refuse every
 *                          URL it showed (409, D-7792): nothing was started.
 *  `node-changed`          the fleet node answering is not the one the attempt started on (409, spec §13.2).
 *  `not-a-sign-in-lane`    the sign-out was asked of a lane that is not a ccrc-generated Anthropic lane (409, D-7749). */
export const ACCOUNT_AUTH_REFUSALS = [
  'bad-code', 'code-already-sent', 'no-auth-attempt', 'not-your-attempt', 'auth-url-untrusted', 'auth-unsupported-here',
  'method-unmeasured', 'node-changed', 'not-a-sign-in-lane',
] as const;
export type AccountAuthRefusal = (typeof ACCOUNT_AUTH_REFUSALS)[number];

/** Why `auth-unsupported-here`, as `ccrc account auth-start` measures it (D-7750 (6)). */
export const AUTH_UNSUPPORTED_REASONS = ['darwin-arm-absent', 'no-systemd-run', 'no-user-manager'] as const;

/** `LaneWire`'s in-flight sign-in (spec §6.2, §13.1), from the server's in-memory attempt: its last state the server
 *  read, the first instant it is no longer live, and whether THIS session started it (the resume banner's question).
 *  For the starting session only, also the attempt's id and method (accounts plan Task A23, D-7871 (1)): the resumed
 *  sheet sends its code (`auth/code {attemptId}`) and checks the code's shape and the URL card's words by method. The
 *  id is no capability: `auth/code` still takes the code from the starting session alone (`not-your-attempt`).
 *  Absent when the server holds no attempt for the lane. Never persisted by `offline.ts`. An interface merge at the
 *  foot, so no line cited above moves. */
export interface LaneWire {
  authAttempt?: LaneAuthAttempt;
}
/** `LaneWire.authAttempt`: what every reader with the session verdict sees, and for the starting session the id and
 *  method too (D-7871 (1)). */
export type LaneAuthAttempt = { state: AuthStatusState; expiresAt: number }
  & ({ mine: true; attemptId: string; method: AuthMethod } | { mine: false });

/** `POST /api/accounts/:id/auth/start`'s body: the method (`AUTH_METHODS`). */
export interface AccountAuthStartBody { method: string }

/** `POST /api/accounts/:id/auth/start`'s 200: the attempt the server generated, and the one deadline every countdown
 *  reads (spec §3.7). */
export interface AccountAuthStartAnswer {
  readonly ok: true;
  readonly attemptId: string;
  readonly expiresAt: number;
}

/** `GET /api/accounts/:id/auth`'s 200 (spec §6.2 step 5, §3.8): the helper's state, and for the URL states the URL and
 *  host the server parsed and accepted, and the device code when the method has one. `failure` is the helper's
 *  refusal code on `failed`, when it is a plain word: never its sentence. Times in epoch ms. */
export interface AccountAuthStatusAnswer {
  readonly ok: true;
  readonly state: AuthStatusState;
  readonly url?: string;
  readonly host?: string;
  readonly userCode?: string;
  readonly failure?: string;
  readonly updatedAt: number;
  readonly expiresAt: number;
}

/** `POST /api/accounts/:id/auth/code`'s body: the attempt, and the one code (secret-bearing, held for the request). */
export interface AccountAuthCodeBody { attemptId: string; code: string }
/** `POST /api/accounts/:id/auth/cancel`'s body. */
export interface AccountAuthCancelBody { attemptId: string }

/** `POST /api/accounts/:id/credential {signOut: true}`'s 200 (N5, D-7749): what the sign-out found on this box, and the
 *  lane as the server reads it after. Nothing is said about the provider: G23 is unmeasured (the OA1 record). */
export interface AccountSignOutAnswer {
  readonly ok: true;
  readonly signOut: 'removed' | 'absent';
  readonly lane: LaneWire;
}

/** `FleetHealth`'s backup block (D-7858), at the foot as an interface merge, the disk block's rule, so no line cited
 *  above moves. */
import type { BackupHealth } from './backup.js';
export interface FleetHealth {
  /**
   * The fleet box's backup health (`BackupHealth`): the status the decider judged from the backup state files on the
   * last read, the last success, failure, skip and warning, and the staleness. Optional for the absence-permits reason:
   * an older server, an agent without the `backup` op, or no read yet omits it. Read it through `readBackupHealth`
   * alone; absent reads as UNKNOWN, never as a healthy backup and never as an alarm.
   */
  backup?: BackupHealth;
}

/** `FleetHealth`'s reboot field (D-8382), at the foot as an interface merge, the disk block's rule, so no line cited above
 *  moves. */
export interface FleetHealth {
  /**
   * Whether the degraded-mode reboot (`POST /api/fleet/reboot`) is configured on the server box: both
   * `CCRC_HETZNER_TOKEN` and `CCRC_FLEET_SERVER_ID` set in its environment. A boolean only: neither value is ever on the
   * wire. Remote mode only (local mode has no reboot). Optional for the absence-permits reason: an older server omits it,
   * and absent reads as unknown, so the button stays as it was and the route's 501 still answers a tap.
   */
  rebootConfigured?: boolean;
}

/** D-8382: the unreachable banner's words while `rebootConfigured` is `false`: the reboot cannot run, and the remedy.
 *  The button is disabled beside them, so the operator learns it before the tap, not from a 501 mid-outage. */
export const FLEET_REBOOT_NOT_CONFIGURED_TEXT = 'Reboot is not configured on this box.';
export const FLEET_REBOOT_REMEDY_TEXT =
  "To enable it, set CCRC_HETZNER_TOKEN and CCRC_FLEET_SERVER_ID in the server's ~/.ccrc/ccrc.env, then restart the server.";

/** One subject of an `AttentionRow`: a session, and the run it belongs to where its lane knows one. */
export interface AttentionSubject {
  readonly sessionId: string;
  readonly runId: number | null;
}

/** The lane whose attention list an `AttentionRow` came from. */
export type AttentionLane = 'child-reclaim' | 'expiry' | 'dead-coordinator';
const ATTENTION_LANE_MAP: Record<AttentionLane, true> = { 'child-reclaim': true, expiry: true, 'dead-coordinator': true };
export const ATTENTION_LANES: readonly AttentionLane[] = Object.keys(ATTENTION_LANE_MAP) as AttentionLane[];

/** ONE row of the cleanup row's attention lists (consolidation spec K1, "Consumers move"; #2366), the shape the PWA's
 *  three coord-frame readers (`childReclaimAttentionOf`, `expiryAttentionOf`, `deadCoordinatorAttentionOf`) all
 *  return. A PWA reading, not a wire shape: each lane's own field (`ChildReclaimAttention`, `ExpiryAttention`,
 *  `DeadCoordinatorAttention`) stays on the frame unchanged, and its reader maps it here. Appended at the foot, so no
 *  line cited above moves.
 *
 *  `kind` is the lane's kind token the line leads with, or `null` where the line leads with no word (child
 *  reclamation's). `who` holds one entry per name the line shows: one subject each for a collapsed kept line's
 *  members, every claimant together for the circuit breaker's. `sentence` is the SERVER's. `sentenceFirst` is the
 *  collapsed kept line's order: its sentence states the count, and its members follow. */
export interface AttentionRow {
  readonly lane: AttentionLane;
  readonly key: string;
  readonly kind: string | null;
  readonly who: readonly (readonly AttentionSubject[])[];
  readonly sentence: string;
  readonly sentenceFirst: boolean;
}

/** D-8126 (coordinator-autonomy-default, §8.2): how a coordinator's recorded call weighs. `routine` is kept for the run
 *  record only; `big` is shown to the operator until Seen, overturned or aged; `block` is a thread waiting on a
 *  condition (the wake below), never a digest line. The runtime list is derived from the type (`SESSION_ROLE_MAP`'s idiom). */
export type CoordCallClass = 'routine' | 'big' | 'block';
const COORD_CALL_CLASS_MAP: Record<CoordCallClass, true> = { routine: true, big: true, block: true };
export const CALL_CLASSES: readonly CoordCallClass[] = Object.keys(COORD_CALL_CLASS_MAP) as CoordCallClass[];

/** What a `block` call waits on: a named condition, or a clock time in epoch milliseconds. */
export type CallWake = 'capacity' | 'account-room' | 'disk' | 'memory' | 'update' | `time:${number}`;
export type CallWakeCondition = Exclude<CallWake, `time:${number}`>;
const CALL_WAKE_MAP: Record<CallWakeCondition, true> = { capacity: true, 'account-room': true, disk: true, memory: true, update: true };
export const CALL_WAKES: readonly CallWakeCondition[] = Object.keys(CALL_WAKE_MAP) as CallWakeCondition[];

/** One coordinator call on the wire (the goals read, the waiting view and the run record). */
export interface CallView {
  id: number;
  program: string;
  runId: number | null;
  madeBy: string;
  class: CoordCallClass;
  question: string | null;
  options: string[] | null;
  chosen: string;
  why: string;
  reversible: boolean;
  wakeOn: CallWake | null;
  at: number;
  seenAt: number | null;
  overturnedAt: number | null;
  overturnNote: string | null;
  /** D-8126 A4: when a cleared big call left the operator's group (`callClearedAt`), on `WaitingView.callsCleared` rows only.
   *  OPTIONAL on the wire: an older server omits it, and the console falls back to its own reading. ADDITIVE. */
  clearedAt?: number;
}

/** The answer of `POST /api/coord/programmes/:slug/calls`: the call's id, its class, and when a `block` lapses on its own
 *  (null for the other two classes). */
export interface CallRecordAnswer { ok: true; id: number; class: CoordCallClass; expiresAt: number | null }

// ── the test box connect routes (test box connect spec §2.1, §2.6, §2.10; plan TC12, D-8166) ───────────────────────────
import type { TestboxAct, TestboxActOutcome, TestboxAdminCode, TestboxAdminStatus, TestboxSettingChange } from './testbox-admin.js';
import type { TeamCandidateWire, TeamLinkWire } from './linking.js';

/** The cap word `ccd caps` prints when THIS copy of ccd carries the test box connect surface (the `testbox-admin` verb's
 *  host). The two routes ask the account gate for it; a fleet that does not print it answers `unsupported`. */
export const TESTBOX_ADMIN_CAP = 'testbox-admin-v1';

/** The route words the test box routes add (D-8166). `testbox-admin-refused`: the verb refused for a reason of its own (409);
 *  its closed code rides `code` (a `TestboxAdminCode`) and, for the codes that name settings, `keys`. `parity-required`
 *  (TC13, spec §2.8, T9): `POST /api/testbox/switch` with `{on: true}` and no passing parity record that still matches the
 *  pin and the box file (409). Spelled by the card through `refusalText`; every other word the routes answer is an existing
 *  one (`unsupported`, `fleetFailed`, `outcome-unknown`, `bad-request`). */
export const TESTBOX_ADMIN_ROUTE_REFUSALS = ['testbox-admin-refused', 'parity-required'] as const;
export type TestboxAdminRouteRefusal = (typeof TESTBOX_ADMIN_ROUTE_REFUSALS)[number];
/** Whether a word is one of the test box admin routes' refusals, for the coord kebab census (derived, never re-spelled). */
export function isTestboxAdminRouteRefusal(s: string): s is TestboxAdminRouteRefusal {
  return (TESTBOX_ADMIN_ROUTE_REFUSALS as readonly string[]).includes(s);
}

/** The sentence `parity-required` carries in `detail` (it names no value): the words the card draws beside the disabled switch. */
export const TESTBOX_PARITY_REQUIRED_SENTENCE = 'Turns on after the parity check passes.';

/** One row of the test box ledger (`testbox_events`, spec §2.10) as `GET /api/testbox/admin` lists it. No address, path,
 *  secret or free text: `code` is a closed word, `fingerprint` the host key's SHA-256 form, `fleetIdentity` the node id, and
 *  `changes` (D-8399) each setting a settings act changed, its old and new value read through that setting's own shape or, for
 *  a secret-bearing setting, a path, an address or a list, presence only (`readTestboxLedgerChanges`). `changes` rides only an
 *  `ok` row of `settings-fleet` or `settings-box`, and is ABSENT from an older server and from a row with none. */
export interface TestboxEventRow {
  id: number;
  at: number;
  actor: string;
  act: TestboxAct;
  actId: string | null;
  outcome: TestboxActOutcome;
  code: string | null;
  fingerprint: string | null;
  fleetIdentity: string | null;
  changes?: TestboxSettingChange[];
}

/** What an act may add to its answer beside the re-read status: the one thing the card needs from it. `line` is the
 *  PUBLIC access line to add to the box (never the private key); `fingerprint` the host key the box presented; `checks`
 *  the preflight rows (`fixLine` the corrected access line a `from-mismatch` offers); `act` a long act's id. */
export interface TestboxAdminResult {
  line?: string;
  fingerprint?: string;
  pass?: boolean;
  checks?: { check: string; ok: boolean; code: TestboxAdminCode | null }[];
  fixLine?: string;
  act?: string;
  cancelled?: boolean;
}

/** `GET /api/testbox/admin`: the status and the ten newest ledger rows. */
export interface TestboxAdminAnswer { ok: true; status: TestboxAdminStatus; events: TestboxEventRow[] }
/** `POST /api/testbox/admin/:sub`: the status RE-READ after the act, the ten newest rows, and what the act may say. */
export interface TestboxAdminActAnswer extends TestboxAdminAnswer { result: TestboxAdminResult }

/** D-8283: why `ProjectPoolsWire.accountPools` reads `unavailable`, sent beside it and only then. `ccd-predates`: the
 *  fleet's ccd has no account side (no `account-pools` cap), and redeploying it is the remedy. `no-pool-sync`: ccd is
 *  current, but the box has no pool-sync timer, so no projection ever arrives and ccd places by the pool the roster
 *  declares. That is every single-box install (`--role both` or `--role server`) and any macOS box, since only a Linux
 *  `--role fleet` install arms the timer. ABSENT from an older server, and the reader then names no cause. APPENDED at the
 *  foot for wave 8's reason above. */
export type AccountPoolsUnavailableReason = 'ccd-predates' | 'no-pool-sync';
const ACCOUNT_POOLS_UNAVAILABLE_REASON_MAP: Record<AccountPoolsUnavailableReason, true> = {
  'ccd-predates': true, 'no-pool-sync': true,
};
export const ACCOUNT_POOLS_UNAVAILABLE_REASONS: readonly AccountPoolsUnavailableReason[] =
  Object.keys(ACCOUNT_POOLS_UNAVAILABLE_REASON_MAP) as AccountPoolsUnavailableReason[];
export function isAccountPoolsUnavailableReason(v: unknown): v is AccountPoolsUnavailableReason {
  return typeof v === 'string' && (ACCOUNT_POOLS_UNAVAILABLE_REASONS as readonly string[]).includes(v);
}

// ── The product's command names (rebrand phase 3; design 2026-11-29-overlord-rebrand-design.md §5, rule 2) ─────────
// APPENDED at the foot for wave 8's reason above.

/** The product's three commands, each by every name it answers to: the old name first, then the second name the rebrand
 *  places beside it for the same installed file (`ccd`/`ovd`, `ccrc`/`overlord`, and under the key `api`, the box client
 *  `ccrc-api`/`overlord-api`; a bare key, so no caller quotes a kebab word that reads as a refusal code). Every guard
 *  that allows or refuses a command by its NAME takes its spellings from here, so a name placed later is refused
 *  everywhere the old one is: the children's deny rules (`childDenyRules`), the account deny rules (`ACCOUNT_DENY_RULES`)
 *  and the approval classifier's rows (`server/src/coord/approvalguard.ts`). The bash and jq copies (the session hook, the
 *  deny-file installer, the mail-hold module, the test wrapper's classifier, the history library) cannot import it and are
 *  held equal to it by `rebrand-command-names.test.ts`. A FUNCTION, not a const: `CHILD_DENY_RULES` above is built at
 *  module load, before a const declared here would leave its temporal dead zone; a function declaration is hoisted whole. */
export function commandNames(command: 'ccd' | 'ccrc' | 'api'): readonly string[] { return command === 'ccd' ? ['ccd', 'ovd'] : command === 'ccrc' ? ['ccrc', 'overlord'] : ['ccrc-api', 'overlord-api']; }
