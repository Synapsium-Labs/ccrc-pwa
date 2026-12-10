import path from 'node:path';
import type { AdvisorSpawnRecord } from '../../shared/coordinatorAdvisor.js';
import type { KitPin } from '../../shared/kit.js';
import type { TmpIncRead } from './childReclaimSweep.js';
import { parseKitPinLine } from './kit/kitRoute.js';
import type { CcrcConfig } from './config.js';
import type { FleetIO, MeasuredRead, ReadFailure } from './io.js';
import { readHookState, type HookState } from './hookstate.js';
import { mapBounded } from './bounded.js';
import type { RegistryRowCache } from './registryRowCache.js';
import { planRowReads, type RowKey } from './rowTemperature.js';
import type { SessionVerdict } from './exec.js';
import {
  CHILD_RUN_ID, CHILD_SHELL_PATH, DENY_SETTINGS_DIGEST, isPrPhase, isRegistryId, isStopSurface, parseLastEnd,
  ROUTE_WRITABLE_FIELDS,
  type BrowserMcpApplied, type ChildMark, type ChildShellMark, type DenySettingsMark, type IdentityField, type LastEnd, type LifecycleField,
  type PrPhase, type RouteField, type RouteFields, type RouteReadField, type StopSurface,
} from '../../shared/api.js';

// Fix round 2, finding 3: the five writable-field reads used to bind
// `ROUTE_FIELD_CLASS`/`_EFFORT`/`_SUBAGENT`/`_WORKFLOW`/`_COMPACT` to
// `ROUTE_WRITABLE_FIELDS` BY POSITION (`const [a, b, c, d, e] = LIST`), an
// identity that held only as long as nobody reordered the L0 list — and
// `routeRawByField` below re-enumerated the same five names a second time,
// kept honest only by its `Record<RouteField, …>` annotation, not by any
// mechanism. Both are gone: `buildRecord`'s own Promise.all now maps
// `ROUTE_WRITABLE_FIELDS` directly (`ROUTE_WRITABLE_FIELDS.map((f) =>
// fieldMeasured(...))`), and the result is zipped back onto field names by
// the SAME iteration — `ROUTE_WRITABLE_FIELDS.forEach((f, i) => …reads[i])`
// — below, so no ordering assumption and no second list survive a reorder
// of the L0 vocabulary. `single-definition.test.ts`'s ROUTE_WRITABLE_FIELDS
// census (routing spec §5.3, slice 4) still scans every `[...]` literal
// under the four roots for two or more of these five words QUOTED together;
// nothing here quotes more than one at a time.

// `IdentityField` moved to shared/api.ts (Task 2): `FleetSession.unmeasured`
// carries the SAME evidence onto the wire, and a second, server-only
// definition here is exactly the drift `shared/api.ts`'s `UNCHECKED_PR`
// docstring spends thirty lines warning about. Re-exported (never imported
// from here today, but every OTHER type this file exports is) so a future
// consumer that wants "the type `SessionRecord.unmeasured` holds" finds it
// one hop from the field itself, rather than having to know it lives in
// `shared/` instead.
export type { IdentityField };

/** Why `SessionRecord.branch` reads the way it does — see the field's own
 *  docstring for what each member means and what a consumer owes it.
 *  Derives the two read-failure members from `io.ts`'s `ReadFailure` rather
 *  than restating that pair a second time — `single-definition.test.ts`'s
 *  "one absent/unreadable read vocabulary" pins it. */
export type BranchEvidence = 'named' | ReadFailure | 'empty';

/** How `.project` read: `measured` (the record's `project` is the file's trimmed content), `absent` (no `.project`
 *  in the listing, or a raced removal) or `unreadable` (listed, and the read failed). `project` stays `id` unless
 *  this is `measured` — a display default; nothing may decide on it (4b F5). */
export type ProjectEvidence = 'measured' | ReadFailure;

export interface SessionRecord {
  id: string; wrapper: string; project: string; workdir: string; uuid: string;
  /** How `project` above read (4b F5): the one field a decision on `.project` may read, through `radar.ts`'s
   *  `radarRowsOf`. Server-side only; it reaches no wire field. */
  projectEvidence: ProjectEvidence;
  started: boolean; home: string | null; pool: string[] | null; lastswap: number | null;
  workspace: string | null; branch: string | null;
  /** WHY `branch` above reads the way it does — one field, four conditions,
   *  and `branch === null` exactly when this is not `'named'`.
   *
   *  It was `branchUnmeasured: boolean` for three commits of Wave 3 and that
   *  was one condition short (review finding): `listedField` returns
   *  `content.trim()`, so a zero-byte or whitespace-only `.branch` comes back
   *  as `''`,
   *  which is neither of a boolean's two answers. It read as `branch: ''` with
   *  the flag false — a MEASURED BRANCH NAMED NOTHING — and `''` then went on
   *  to be used as a branch name by three consumers (see `buildRecord`).
   *
   *    `'named'`      — `branch` is a string. Nothing to say.
   *    `'absent'`     — no `<id>.branch` file at all. The ORDINARY state of a
   *                     project's main checkout, not an error.
   *    `'unreadable'` — the file is LISTED in the registry directory this read
   *                     opened with, and its bytes did not come back.
   *                     TRANSIENT — one dropped agent-WS round trip among the
   *                     4 [registry-read-census:fields] unconditional reads and
   *                     one read per other listed field a session's read fires — so
   *                     it asks to be retried.
   *                     `listedField` cannot see this on its own (`io.readFile`
   *                     maps a failed read and a missing file to the same
   *                     null); the directory listing is the evidence, the same
   *                     rule the identity triple and `held` already use.
   *    `'empty'`      — the file is there, its bytes came back, and there are
   *                     none (or only whitespace). NOT transient: re-reading
   *                     returns the same nothing. NOT absent either: something
   *                     wrote, or half-wrote, this field. THE TORN WRITE IS NO
   *                     LONGER ONE OF THE WAYS IN: as of the
   *                     registry-durability wave `ccd`'s `_reg_set` writes a
   *                     hidden tmp in `$REG` and `mv -fT`s it onto the
   *                     destination, so no reader can land inside a
   *                     truncate-then-write window. THREE PRODUCERS REMAIN,
   *                     and they are why this rung stays: (1) a registry file
   *                     written by a build BEFORE that change and still on
   *                     disk; (2) a hand-edited or `touch`ed file, which
   *                     nothing prevents; (3) crash durability — `_reg_set`
   *                     orders its bytes but does not `fsync` the tmp before
   *                     the rename or the directory after, so a power loss can
   *                     still expose a zero-length destination. Atomicity is a
   *                     concurrency property, not a durability one. This is
   *                     the long form; the other `'empty'`-aware comments in
   *                     this file point back here rather than restate it.
   *                     Its own value, not folded into a neighbour, for the
   *                     reason `HOLD_NO_REASON` above exists: the refusal
   *                     sentence a coordinator reads has to be true, and one
   *                     sentence covering a crashed write and a main checkout
   *                     would be a lie about one of them.
   *
   *  Deliberately NOT a `LifecycleField` and deliberately NOT a member of
   *  `unmeasured`. `LifecycleField` feeds `sessionLifecycle`'s `unmeasurable`
   *  rung, and a branch nobody could read says nothing about whether a
   *  session is running; `unmeasured` is `IdentityField[]`, rides the wire
   *  verbatim, and is validated against the identity triple by
   *  `reviveFleetSession` — widening it would reject every persisted
   *  snapshot. This field is server-side only and reaches no wire field. */
  branchEvidence: BranchEvidence;
  /** `origin/main` — what ws-add recorded as this branch's base (ccd:3414).
   *  Never re-derived: a proof against a base the workspace was not cut from
   *  is a proof about a different question. */
  base: string | null;
  /** Written by `ccd pr-state`, read here. The server cannot write the
   *  registry — the agent's write whitelist is `.cc-clips` only — so the box
   *  that reads GitHub is the box that persists the answer. Persisted at all
   *  so a server restart degrades to HONEST STALE, never to silence. */
  prPhase: PrPhase | null;
  prNumber: number | null;
  prCheckedAt: number | null;    // epoch ms
  archivedAt: number | null;     // epoch seconds
  /** The worktree size ws-archive measured AT ARCHIVE TIME. Null when the
   *  manifest is absent or half-written — never 0, which would argue
   *  against a cleanup that would free gigabytes. */
  archivedBytes: number | null;
  /** The workspace's program claim — `$REG/<id>.hold`, reason string verbatim,
   *  null when absent. Absence IS release (the verb unlinks), so ONLY absence
   *  reads as unheld.
   *
   *  Fail-shut here too, and this layer can be (review finding 2). A
   *  MEASURED read (`io.readFileMeasured`, Task 5) tells a proven ENOENT
   *  apart from everything else: a measured `absent` `.hold` reads `null`
   *  DIRECTLY — D-112 — because absence proven at the read IS the strongest
   *  form of "the verb unlinked this", strictly better evidence than a
   *  listing that did not come back. A measured `unreadable` (or an older
   *  agent's read, which cannot tell the two apart at all) falls back to
   *  today's rung: `readRegistry` reads the registry DIRECTORY first, and
   *  that listing names `<id>.hold` whether or not its bytes can be
   *  fetched. A present-but-unread file therefore reads as held, carrying
   *  `HOLD_UNREADABLE` as its reason — after a second listing has confirmed
   *  the file is still there, so an ordinary `ws-release` landing in the gap
   *  between the two reads is not reported as corruption.
   *
   *  A readable but EMPTY file is held too (an empty string is not null), and
   *  it carries `HOLD_NO_REASON` rather than the empty string: the reason IS
   *  the display, and `held: ''` renders as nothing on every surface while
   *  every consumer still enforces it — a hold visible nowhere is exactly what
   *  the no-expiry design cannot afford. `ccd ws-hold` refuses to write one
   *  (whitespace included, since `listedField` trims), so reaching it takes
   *  `touch $REG/<id>.hold` or one of the other residual empty-field routes
   *  `branchEvidence`'s `'empty'` rung sets out — an older build's leftover
   *  file, a power loss with no fsync. A torn write is no longer among them:
   *  `_reg_set` renames rather than truncates. */
  held: string | null;
  /**
   * `$REG/<id>.named` — a human chose this workspace's name (`ccd ws-add --title`, `ccd ws-title`), so the name is a
   * CHOICE and not a placeholder (D-6163). Written ONLY with a title: coordinator dispatch passes a slug too, and
   * keying on the slug would exempt every dispatched worker from the sweep for life. An auto-named workspace has no
   * file at all.
   *
   * The one consumer is `sweepNames`, which must not rename over it, and that is why the ladder leans this way:
   * DOUBT READS AS NAMED, the `held` ruling above, and the two mistakes are genuinely asymmetric. Reading a named
   * workspace as unnamed lets the ai-title sweep rewrite its branch, `sessionLabel` reads `branch` before
   * `workspace`, and the operator's name disappears from every surface with nothing to put it back. Reading an
   * unnamed one as named leaves it on `ws/<slug>`, where it already was — the sweep is a courtesy.
   *
   * PRESENCE IS THE SIGNAL, as `.hold`'s is: a readable file reads `true` whatever it holds, the EMPTY file included
   * (`--clear` REMOVES the file, so an empty one is not a clear). A LISTED-but-unreadable file reads `true`. Only two
   * things read `false`: the file is not in the listing (the field is not even read, D-5347), or a MEASURED `absent`
   * on a listed one — a proven ENOENT, the marker cleared between the listing and its own read.
   */
  namedByOperator: boolean;
  /**
   * `$REG/<id>.title` — the sentence the operator gave (`ws-add --title`, `ws-title`), null when absent, unreadable or
   * blank. Collapsing those is deliberate and costs only a plainer label: unlike `named` this field has no
   * fail-shut direction to argue about, so it is a plain `listedField` read and not a measured one. S6 carries it to the
   * wire; until then it has no consumer.
   */
  title: string | null;
  /** `$REG/<id>.substrate` — a supervisor's own "I could not reach tmux"
   *  record (D-310 (was D-B8-14), spec §2): `<epoch-seconds> <verbatim reason>`, written
   *  by `_substrate_mark` on every unknown probe tick, removed by
   *  `_substrate_clear` on the first live one. Epoch SECONDS, registry-native
   *  like `stopped`/`supervisedAt` — `fleet.ts` is the one place it becomes
   *  ms. Null ONLY on absence: the `.hold` listed-vs-readable ladder above
   *  applies verbatim, because "no fault recorded" re-enables every
   *  destructive affordance downstream while "the marker would not read" must
   *  not — opposite answers a caller handles differently, never collapsed.
   *  D-113: a MEASURED absent read (a proven ENOENT, `io.readFileMeasured`)
   *  is null directly, with no second-listing reconfirm of its own — closing
   *  a live false alarm `.hold`'s second listing exists to catch for that
   *  field but `.substrate` never had one for: `_substrate_clear` removes
   *  the marker on the first live probe, a routine event, so a marker listed
   *  at the top of a read and cleared before its own field read used to
   *  report `SUBSTRATE_UNREADABLE` on an ordinary recovery. An
   *  unreadable-but-listed marker carries `SUBSTRATE_UNREADABLE`; a readable
   *  but empty one (never ccd's own writing — `_substrate_mark` synthesizes a
   *  reason rather than write nothing — so it arrived by one of the residual
   *  routes `branchEvidence`'s `'empty'` rung sets out) carries
   *  `SUBSTRATE_NO_REASON`; a stampless text keeps
   *  its whole content as `text`. All three degraded shapes sit at `at: 0`,
   *  which downstream renders text-only rather than as 1970. `text` is never
   *  `''`. */
  substrate: { at: number; text: string } | null;
  /** Which of `uuid`/`wrapper`/`workdir` — the identity triple — could not be
   *  MEASURED this read: LISTED in the registry directory (so provably not
   *  absent — `names.has(id + '.uuid')` (the listing's Set) is true by construction for
   *  every id `readRegistry`/`readSessionRecord` ever hands to `buildRecord`,
   *  the same "PRESENCE independently of whether the read succeeded"
   *  evidence `held`'s own ladder above already trusts) but the file's own
   *  bytes did not come back — one dropped agent-WS round trip, the ordinary
   *  shape in remote mode. Empty when every triple member read clean.
   *
   *  A degraded member's OWN field on this record (`.uuid`/`.wrapper`/
   *  `.workdir`) reads `''` — never `null`, so the type stays `string`
   *  everywhere this tree already assumes that — and `''` is a value NO REAL
   *  uuid/wrapper/workdir can ever equal, so a stray `rec.uuid === x`
   *  comparison can never be fooled by it. It is still a MEASUREMENT ERROR,
   *  not a fact about identity, which is exactly why this array — not the
   *  empty string — is the thing a caller must check: see `measuredIdentity`. */
  unmeasured: readonly IdentityField[];
  /** SERVER-SIDE ONLY, never on a wire type: set when a plain field (`.archived`, `.prphase`, `.workspace` and the like,
   *  read through `listedField`) came back `unreadable` and folded to null. Absent on every clean record. The row cache
   *  reads it through `isCleanRecord`, so such a record is never stored. */
  plainFieldUnreadable?: true;
  /** `$REG/<id>.stopped` — `<epoch> <surface>`, written by `_ws_unsupervise`
   *  (the single choke point every deliberate unsupervise reaches systemd
   *  through: `cmd_stop`, `ws-rm`, `ws-archive`, `ws-reap`, `forget`) and
   *  cleared by `_ws_supervise` and any successful spawn. Epoch SECONDS, as
   *  ccd writes it (`date +%s`, exactly like `archivedAt`); `fleet.ts` is the
   *  one place it becomes ms. A surface outside the closed set — a newer ccd,
   *  a hand-edited file — normalizes to `unknown` here, never leaks. */
  stopped: { at: number; surface: StopSurface } | null;
  /** `$REG/<id>.supervised` — epoch SECONDS, re-stamped by `cmd_supervise`
   *  every 30s and by `cmd_swap` while it carries files. Younger than
   *  `SUPERVISED_FRESH_MS` means a supervisor is watching RIGHT NOW, which is
   *  strictly more than an enable symlink promises (§4.2). The server cannot
   *  ask systemd anything — the agent's read whitelist covers `~/.cc-sessions`
   *  and not `~/.config/systemd` — so the supervisor publishes instead. */
  supervisedAt: number | null;
  /** `$REG/<id>.swapblocked` — `<epoch> <reason>`, the durable half of §2.4's
   *  refusal (M9: a notify banner with no socket open is gone). */
  swapBlocked: { at: number; reason: string } | null;

  /**
   * `$REG/<id>.stranded` — the supervisor's record that this session is
   * hard-blocked and NO account in its pool can take it (spec §5.8, ruling 6).
   * `<epoch-seconds> <reason>`, the `swapblocked` shape, written by
   * `_strand_mark` and removed by `_strand_clear`.
   *
   * AN AXIS, NOT A STATE: the row keeps whatever `status`/`bucket` said; this
   * says the swapper has nowhere to move it to. Distinct from `swapBlocked`,
   * which records a REFUSAL of a swap that was attempted — a strand is the
   * absence of any candidate to attempt.
   *
   * FAIL-SHUT, and read through `fieldMeasured` for it: `at: 0` with
   * {@link STRANDED_UNREADABLE} when the marker is LISTED and its bytes did
   * not come back. "Not stranded" over a flagged row is the destructive
   * direction — this cell is the loud one ruling 6 exists to produce.
   */
  stranded: { at: number; reason: string } | null;
  /** `$REG/<id>.spawn` — `<epoch> <rc>`, written by `_spawn` ALWAYS, before
   *  returning (§3.1). Read here so the verdict a supervisor raised in its own
   *  process is a fact this side of the seam can see; no wire field carries it
   *  yet, which is what makes the PWA task purely additive. */
  spawn: { at: number; rc: number } | null;
  /** `$REG/<id>.lastend` — `<epoch> <cause>`, written by `ccd` at every
   *  process end it sees (D-5237: the supervise loop's `gone` exit and
   *  `cmd_swap`). Read ONLY when the listing names it, so a row that never
   *  ended costs no read; parsed by `parseLastEnd` (absent or malformed →
   *  null, the row still parses; an unknown cause → `unknown`). */
  lastEnd: LastEnd | null;
  /** `$REG/<id>.hibernated` — `<epoch> <idle-hours>`, written by `ccd hibernate` (D-5242) and removed by the
   *  wake (`ensure`/`start`), `stop` and `ws-archive`. Its epoch in MS. Read ONLY when the listing names it, so a
   *  row that never slept costs no read; parsed by `parseHibernated`. A listed marker that gives no time (malformed, or
   *  its read failed) borrows the stop stamp's time, and is null with no readable stop stamp (`hibernatedAtOf`, D-8067):
   *  this time can be a borrowed one, so it says WHEN only as nearly as the stop does. */
  hibernatedAt: number | null;
  /** Which of `started`/`stopped`/`supervised` were LISTED but unreadable this
   *  pass — the same evidence rule `unmeasured` uses for the identity triple,
   *  over the three fields §4.3's classifier reads. Kept SEPARATE from
   *  `unmeasured` on purpose: that array is typed `IdentityField[]`, is carried
   *  onto the wire verbatim, and is validated against the identity triple by
   *  `reviveFleetSession` — widening it would reject every snapshot. The
   *  visible consequence of this one is `lifecycle: 'unmeasurable'`, which is
   *  the honest thing to show and the only thing a viewer can act on.
   *
   *  `.stopped` gets a WIDER net than `started`/`supervised`: it is pushed here
   *  not only when unreadable-but-listed (the shared evidence rule) but also
   *  when its bytes come back LISTED, READABLE and still fail to parse an
   *  epoch (`packedStamp` returns null). That second case is real: ccd's own
   *  `.stopped` write is `_reg_set "$id" stopped "$(date +%s) $surface"`
   *  (`_ws_unsupervise`) — atomic since the registry-durability wave, so an
   *  interrupted write no longer produces this, but the residual routes
   *  `branchEvidence`'s `'empty'` rung sets out still do — and ccd's OWN
   *  reader (`_session_state`)
   *  tests only `[[ -e "$REG/$id.stopped" ]]`, never content, so bash answers
   *  `stopped` for exactly that on-disk state. `.supervised`'s bash reader
   *  already guards content with `^[0-9]+$`, matching what
   *  `numOrNull` does below, so no such widening applies there. Collapsing a
   *  present-but-unparseable `.stopped` to `stopped: null` would let
   *  `sessionLifecycle`'s `dead + started -> orphan` rung fire about a row
   *  bash confidently calls stopped — rule (b)'s exact prohibition.
   *
   *  Task 5: a MEASURED `absent` read never pushes a field here — it is the
   *  ordinary "no stamp was ever written" answer, a positive result rather
   *  than a fault — including for `.stopped`, whose wide net only fires on
   *  proven, unparseable CONTENT; there is nothing to fail to parse when the
   *  file is proven not to exist. Only a measured `unreadable` still falls
   *  back to the listed-vs-not rung above. */
  lifecycleUnmeasured: readonly LifecycleField[];
  /**
   * The routing record ccd owns for this session — the SEVEN files
   * `$REG/<id>.{class,effort,subagent,workflow,compact,degraded,inert}`
   * (routing slice 6, Task 4), read alongside every other field on the same
   * `Promise.all` so a routing read never costs a second round trip.
   *
   * MEASURED per controller ruling S6-R5 (fix round 2): every one of the
   * seven reads through `fieldMeasured`, never the collapsing `listedField`, so
   * a transient agent-link failure on one or all seven is told apart from
   * the file genuinely never having been written. `null` ONLY when all
   * seven measure ABSENT — the ordinary state of a session ccd has never
   * routed. A read that measures UNREADABLE on ANY of the seven also makes
   * `route` non-null: that field is reported by name in `unreadable`, never
   * silently folded into `route: null` ("never routed", a claim this read
   * cannot support when the agent link merely dropped) or into an absent
   * `fields`/`null` `degraded`/`[]` `inert` (which would assert "ccd never
   * set this", equally unsupported). Otherwise:
   *   - `fields` — the WRITABLE fields (`ROUTE_WRITABLE_FIELDS`) that
   *     measured READABLE, values trimmed and otherwise UNCHECKED — this is
   *     a raw registry read, not `parseRouteFields`'s ingress guard, so an
   *     unparseable-by-ccd value still rides the wire rather than being
   *     silently dropped. A field that measured unreadable is named in
   *     `unreadable` instead of appearing here — never both.
   *   - `degraded` — `.degraded`'s word when it measured readable; `null`
   *     when it measured absent OR unreadable (the latter is ALSO named in
   *     `unreadable`).
   *   - `inert` — `.inert`'s comma-separated list, split and restricted to
   *     `ROUTE_WRITABLE_FIELDS` members (a stray word ccd never writes is
   *     dropped rather than laundered onto the wire as a routable field),
   *     when `.inert` measured readable; `[]` when it measured absent or
   *     unreadable (the latter is ALSO named in `unreadable`).
   *   - `unreadable` — every one of the seven fields (`RouteReadField`)
   *     whose read measured UNREADABLE this pass AND whose file the
   *     directory listing this record was built from NAMES; `[]` when none
   *     did. A read that failed on a file the listing does not carry is
   *     measured ABSENT instead — the listing rung every other measured
   *     field here already applies (`branchEvidence`, `held`, `stopped`,
   *     `substrate`, `stranded`), and the reason an agent older than the
   *     `absent` wire marker still answers `route: null` for a session ccd
   *     has never routed.
   */
  route: {
    fields: RouteFields; degraded: string | null; inert: RouteField[]; unreadable: RouteReadField[];
  } | null;
  /**
   * `$REG/<id>.child` — the run id `ccd ws-add --child <runId>` was told
   * minted this workspace (child-reclamation spec §5.1). THREE answers, never
   * a boolean (`ChildMark`, `shared/api.ts`), because the two callers that
   * decide on it act in OPPOSITE directions on the third: the bind gate
   * (`coord/childBind.ts`) REFUSES an unreadable marker, and wave 3's reclaim
   * will DEFER on one. Collapsing `unreadable` into either neighbour is a
   * fail-open in one of those two directions.
   *
   *   `none`       — no marker: either a proven ENOENT (a MEASURED absence),
   *                  or a failed (`unreadable`) read — either way, of a file
   *                  the directory listing this record was built from does
   *                  NOT name. The listing rung `held`, `substrate` and
   *                  `stranded` already apply. An agent older than the wire's
   *                  `absent` marker answers "unreadable" for every missing
   *                  file; without this rung every workspace on such a box
   *                  would read as an unreadable child.
   *   `child`      — the marker read back as a run id in ccd's own grammar
   *                  (`CHILD_RUN_ID`, `shared/api.ts`: at most ten ASCII
   *                  digits, no leading zero — spec §5.1), over the bytes
   *                  ccd's `$(_reg_get …)` sees: NUL bytes dropped, trailing
   *                  newlines stripped, nothing else trimmed. So the server
   *                  and the box call exactly the same markers children —
   *                  EXCEPT a symlinked or non-regular marker (F5): ccd's
   *                  `_reg_get` (`ccd/ccd`, `[[ -f … && ! -L … ]]`) refuses
   *                  any symlink outright and answers `""` (not a child),
   *                  while this read follows a LIVE link through to its
   *                  target — a symlink to a file holding `17` reads
   *                  `{kind:'child', runId:17}` here. The server is the
   *                  STRICTER side of that one divergence: it sees a child
   *                  ccd does not, and refuses MORE. A DANGLING link is a
   *                  different rung entirely — `unreadable`, below.
   *   `unreadable` — the listing names the marker and its bytes did not come
   *                  back — including a listed marker whose read comes back
   *                  ABSENT (F4/D-3348: a dangling symlink, or a file removed
   *                  between the listing and this read) — OR they came back
   *                  as anything outside that grammar (empty, `0`, `017`,
   *                  eleven digits, ` 17`, text). Something wrote the file; a
   *                  malformed marker is not "no marker".
   *
   * NO second-listing reconfirm AT THIS LAYER, unlike `held`: nothing but
   * `_reg_purge` removes a marker, and a purge removes `<id>.uuid` with it,
   * which the identity reconfirm in `readRegistryMeasured` already retires
   * the row for. A listed marker that reads back absent — the exact race
   * this paragraph is about — now answers `unreadable` (F4/D-3348), not
   * `none`, WHEN the rest of the record still resolves: `readSessionRecord`
   * returns `kind:'found'` with `child:unreadable`, and the caller (the bind
   * gate) refuses, retryably. That is NOT the outcome for every ordering: if
   * the same purge also carries off `<id>.uuid` — a full teardown, not
   * merely the marker — the identity triple's own drop retires the WHOLE row
   * first (`readSessionRecord` answers `kind:'unmeasurable'` while `<id>.uuid`
   * is still listed, `kind:'absent'` once it is not, without ever reaching
   * this function), and `childBindGate`'s OWN second
   * listing decides from there: once that later listing no longer names
   * `<id>.child` either, the bind is permitted — correctly, because there is
   * no longer a workspace here to protect.
   *
   * ATTRIBUTION, NOT AUTHENTICATION. Any process on the fleet box can write
   * this file (CLAUDE.md, "Identity on the fleet"). It is the box's half of
   * spec §5.1's two authorities and nothing may treat it as a credential.
   */
  child: ChildMark;
  /**
   * `$REG/<id>.deny-settings` and `$REG/<id>.childshell` — what `ccd`'s last spawn of a `.child` row passed: the
   * deny file's sha256 and the shell its Bash tool was pinned to (plan Task 15, D-5299, D-5391), for Task 16's
   * `409 deny-not-engaged`. Optional and additive: absent reads as `none`. Attribution, like `child`: any process of
   * the uid can write them.
   */
  denySettings?: DenySettingsMark;
  childShell?: ChildShellMark;
  /**
   * `$REG/<id>.browsermcp` — what ccd's last spawn of this row applied for the browser MCP servers (D-8121): `on`, `off`,
   * or `unreadable` (listed, but not one of the two). Absent: no record (a spawn before that ccd). Read only when listed.
   */
  browserMcp?: BrowserMcpApplied;
  /**
   * `$REG/<id>.advisorspawn` — what ccd's last spawn applied for the coordinator advisor (D-8967, `_advisor_spawn_compose`):
   * the model and the spawn's epoch, `off`, or `off fastdeath` (D-8968); `unreadable` when listed but not of that grammar.
   * Absent: no record (the advisor never touched this row). Read only when listed.
   */
  advisorSpawn?: AdvisorSpawnRecord | 'unreadable';
  /**
   * `$REG/<id>.kitpin` — the kit ccd pinned at this session's first launch (Kit W2, D-9193, `_kit_spawn_compose`);
   * `unreadable` when listed but the read failed, `malformed` when read but not of its grammar. Absent: no pin (a session not
   * minted with a kit). Read only when listed. Not on the fleet wire: the Kit place's drift rows read it through the watcher.
   */
  kitPin?: KitPin | 'unreadable' | 'malformed';
  /**
   * `$REG/<id>.tmpinc` — the incarnation of the child's temp root, `~/.cc-tmp/<id>+<inc>`, that `ccd ws-add --child` minted
   * (temp-root cleanup spec 2026-12-02 §5.1, `tmpIncOf`). Absent: no field, a row made before incarnations, whose temp
   * root is the flat `~/.cc-tmp/<id>`. Read only when listed; `childTmpRootName` judges the text.
   */
  tmpInc?: TmpIncRead;
  /**
   * `$REG/<id>.limitwait` — the limit watchdog's "no account has measured room" record (D-8123), the Waiting on you item's
   * source: `state=open since=<epoch> reset=<epoch|-> account=<w> sign=<sign>[ choice=wait at=<epoch>[ by=auto]]`, epoch SECONDS here
   * (the frame converts to ms, as for `stranded`). Read only when listed, THREE-VALUED like `.stranded`: an item, `null`
   * (listed and measured: closed, empty or malformed, so no item), or `'unreadable'` (listed, its bytes did not come back:
   * not an item, because `since`, `reset` and `account` are unknown, and not clean, so the row cache cannot stretch one
   * glitch to its bound). Absent: the file is not listed.
   */
  limitWait?: LimitWaitMark | 'unreadable' | null;
}

/** The OPEN limitwait record, as the registry reads it (epoch seconds). `waiting`: a "Wait until reset" choice stands.
 *  `waitingBy` says whose (null when none stands): `'operator'`, the operator's own tap, a pin that nothing moves before the
 *  reset; `'auto'` (` by=auto`), ccd's own choice where no account had room (D-8173 ruling (a)), which is not a pin: the
 *  watchdog still moves the session if an account gets room, and the operator's tap turns it into `'operator'`. */
export interface LimitWaitMark { since: number; reset: number | null; account: string; waiting: boolean; waitingBy: 'operator' | 'auto' | null }

/**
 * The accessor an identity-sensitive consumer must go through to read
 * `uuid`/`wrapper`/`workdir` off a `SessionRecord` (orchestrator amendment to
 * the architecture doc's increment 1). Used at every REFUSE/SKIP-gated call
 * site this ladder added: `POST /api/mail`'s ingress and ack routes, dispatch
 * (both the identity-by-subtraction after-read and the wave N>=2 resume),
 * `verifyDone`, the stop route, and `sessionws.ts`'s per-connection resolve.
 *
 * NO SCANNER enforces this repo-wide, by deliberate choice, recorded as a
 * deviation from the "or a mechanically-scanned choke point" half of the
 * amendment: `uuid`/`wrapper`/`workdir` are common property names this repo
 * ALSO uses for unrelated shapes at the same identifiers a text scan cannot
 * tell apart from this one — a parsed transcript envelope's own `.uuid`
 * (`transcript/parse.ts`), a per-connection `Resolved`/similar local struct's
 * own `.uuid` (`sessionws.ts`), and raw HTTP request bodies' `.wrapper`/
 * `.workdir` (`server.ts`'s `POST /api/sessions`, `/swap`). A blind
 * `\.wrapper\b`-style scan false-positives on all of them; an allowlist wide
 * enough to silence those false positives would have to cover most of
 * `server/src` and stop meaning anything. `single-definition.test.ts`'s own
 * docstring names exactly this limitation ("catches the copy that looks like
 * the original... not unforgeable") — here the copy-that-looks-like-the-
 * original problem runs the other way, into false POSITIVES on unrelated
 * code, which is the failure mode that erodes trust in a scanner rather than
 * the one it exists to catch. The remaining `SessionRecord`-typed direct
 * reads of these three fields (`fleet.ts`'s display assembly, `watch.ts`'s
 * hookstate/task display lanes, `lifecycle.ts`'s project listing,
 * `commands.ts`'s skill listing, `server.ts`'s PR-task listing) are all
 * DISPLAY/connectivity, degrade-and-heal by THE PRINCIPLE, and reviewed by
 * hand as part of this change rather than mechanically pinned.
 *
 * `null` the instant ANY of the three is unmeasured: a consumer that DOES
 * call this cannot reach a degraded field piecemeal (there is no OTHER path
 * through this function) and cannot forget to check, because the function
 * itself has no other way to answer.
 */
export function measuredIdentity(rec: SessionRecord): { uuid: string; wrapper: string; workdir: string } | null {
  return rec.unmeasured.length === 0 ? { uuid: rec.uuid, wrapper: rec.wrapper, workdir: rec.workdir } : null;
}

/**
 * The reason a held workspace carries when its `.hold` file is listed in the
 * registry directory but its contents could not be read — one failed op over
 * the agent WS is enough (`readRegistry` fires 4
 * [registry-read-census:fields] unconditional reads, and one more per other listed
 * field, per session under one request timeout). Held with an unreadable
 * reason, never unheld: the consumer
 * that makes the polarity load-bearing is `coord/dispatch.ts`'s adoption gate,
 * which binds a candidate workspace only on `cutShort(res) === true &&
 * winner.held === null` — on the stated ground that a workspace a cut-short
 * `ws-add` just created never carries a hold while a live coordinated worker
 * always does — so a misread that read as released is what lets a slow
 * dispatch adopt a LIVE worker's workspace as its own. `watch.ts`'s naming
 * sweep and its merged push read the same field, and both would speak as if
 * nothing were in the way.
 *
 * A human-readable sentence rather than a marker value because the reason
 * string IS the display — this text is what the PWA chip and the merged push
 * show, and it has to explain itself there with no parsing anywhere.
 */
export const HOLD_UNREADABLE = '<hold file unreadable — treated as held>';

/**
 * The reason a held workspace carries when its `.hold` file reads back EMPTY.
 * `ccd ws-hold` refuses to write one, but `touch $REG/<id>.hold` still does,
 * and so does every residual empty-field route `BranchEvidence`'s `'empty'`
 * rung sets out (an older build's file, a hand-edit, a power loss — no longer
 * a torn write, which `_reg_set`'s rename closed), and `''` is not null — so
 * every consumer
 * enforces the hold while every surface renders the reason as nothing at all:
 * a `Held — ` with a blank after it, a fleet chip with an empty tooltip, a
 * push reading `PR #591 merged — ; nothing archived.` The spec's stated price
 * for having no expiry is that an orphan hold is visible everywhere with a
 * reason saying why; this is the one hold that was visible nowhere, so it gets
 * a sentence of its own instead of an empty one.
 */
export const HOLD_NO_REASON = '<hold file is empty — no program named>';

/**
 * The reason a swap refusal carries when `$REG/<id>.swapblocked` records an
 * epoch and nothing after it. Same ruling as `HOLD_NO_REASON` and for the same
 * reason: §2.4's refusal is durable precisely so somebody who was not watching
 * finds out WHY, and `reason: ''` renders as a marker with an empty
 * explanation on every surface — visible enough to alarm, empty enough to
 * ignore.
 */
export const SWAP_BLOCKED_NO_REASON = '<swap refusal recorded no reason>';

/**
 * The reason a strand carries when `$REG/<id>.stranded` records an epoch and
 * nothing after it. Same ruling as `SWAP_BLOCKED_NO_REASON`: `_strand_mark`
 * always writes a reason (`_strand_why` synthesizes one), so the only ways in
 * are the residual empty-field routes `BranchEvidence`'s `'empty'` rung sets
 * out. Carry a sentence instead of empty text so the wire preserves an
 * actionable reason for wave 4's renderer.
 */
export const STRANDED_NO_REASON = '<strand recorded no reason>';

/**
 * The reason a strand carries when the marker is LISTED in the registry
 * directory but its bytes could not be read. `SUBSTRATE_UNREADABLE`'s ruling
 * applied to ruling 6's marker: presence comes from the LISTING, never from a
 * non-null read, because collapsing an unreadable marker to null would make the
 * wire assert "no strand recorded" over a supervisor-flagged row.
 */
export const STRANDED_UNREADABLE = '<strand marker unreadable>';

/**
 * The reason a substrate fault carries when `$REG/<id>.substrate` is listed in
 * the registry directory but its bytes could not be read — `HOLD_UNREADABLE`'s
 * ruling applied to the marker, with the same polarity stakes: the consumers
 * are the PWA's destructive-affordance gates, and a misread that read as "no
 * fault recorded" would re-enable Restart/Reap against a session nobody can
 * see (D-310, spec §2). Fail-shut, never null.
 */
export const SUBSTRATE_UNREADABLE = '<substrate marker unreadable>';

/**
 * The reason a substrate fault carries when the marker reads back EMPTY.
 * `_substrate_mark` refuses to write one — an empty `PROBE_DETAIL` gets a
 * synthesized text — so the only ways in are the residual empty-field routes
 * `BranchEvidence`'s `'empty'` rung sets out (an older build's file, a
 * hand-edit, a power loss); the torn write that used to head that list is gone,
 * `_reg_set` having stopped truncating. Same ruling as
 * `HOLD_NO_REASON` and for the same reason: the reason string IS the display,
 * and a fault chip with nothing in its tooltip is visible enough to alarm and
 * empty enough to ignore.
 */
export const SUBSTRATE_NO_REASON = '<substrate marker empty — reason lost>';

/**
 * The registry's field reader (Task 5): reads through `io.readFileMeasured`,
 * so a caller gets `absent`/`unreadable` apart rather than collapsed to one
 * `null`. The fields that have not migrated to the measured ladder (`home`/
 * `pool`/`lastswap`/`workspace`/`base`/`prphase`/`prnumber`/`prcheckedat`/
 * `archived`/`archivemanifest`/`swapblocked`/`spawn`/`lastend`/`title`) still fold a failure
 * to null, in `buildRecord`'s `listedField`, which also marks the record
 * (`plainFieldUnreadable`) when the read was `unreadable`.
 *
 * Trims INSIDE the `ok` arm, deliberately, so `r.content` on a hit is
 * ALREADY what `listedField`'s callers receive: this trim is load-bearing for `branchEvidence`'s `'empty'` rung (a
 * zero-byte or whitespace-only `.branch` must read as `''`) and for
 * `HOLD_NO_REASON`/`SUBSTRATE_NO_REASON` (an all-whitespace `.hold`/
 * `.substrate` must collapse to the same empty-content branch a zero-byte
 * one does). Trimming here, once, is also the one-parser reason `listedField`
 * does not trim again: none of the ladder's ~9 call sites has to remember to. A `reason` (`absent`/`unreadable`) carries no content
 * to trim and passes through unchanged.
 *
 * EXPORTED for exactly one out-of-file caller: `coord/dispatch.ts`'s
 * `project-mismatch` rung, which decides on `.project` and therefore must
 * read it MEASURED rather than through `SessionRecord.project`'s `?? id`
 * default — a display default that would otherwise reach a decision as if it
 * were a measurement (cross-repo programmes wave 1, D-2342). Every other
 * caller stays in this file.
 *
 * `as: 'shell'` (child-reclamation wave 2) is for a field ccd DECIDES on and
 * the server must decide on identically: it yields exactly what bash's
 * `$(cat …)` yields — NUL bytes dropped, trailing newlines stripped, and
 * nothing else trimmed — so a value with a leading space or a trailing `\r`
 * reads the same on both sides of the wire. Its one caller is `.child`
 * (spec §5.1); the default keeps every other caller's `.trim()` byte for byte.
 * That equivalence is over CONTENT, once ccd's own guard lets the file be
 * read at all (F5): a symlinked marker never reaches `$(cat …)` on ccd's
 * side at all — `_reg_get`'s `[[ ! -L … ]]` refuses it outright — while this
 * read follows the link through to its target, so the two sides can decide
 * differently on that one shape (see `SessionRecord.child`'s `child` bullet).
 */
export async function fieldMeasured(
  io: FleetIO, dir: string, id: string, name: string, as: 'trimmed' | 'shell' = 'trimmed',
): Promise<MeasuredRead> {
  const r = await io.readFileMeasured(path.join(dir, `${id}.${name}`));
  if (!r.ok) return r;
  return { ok: true, content: as === 'trimmed' ? r.content.trim() : r.content.replace(/\0/g, '').replace(/\n+$/, '') };
}

/** A registry field as a finite number, or null. `parseInt` alone yields NaN
 *  for an empty or garbage field, and NaN on the wire renders as `null` in JSON while
 *  typing as `number` — a silent lie. */
function numOrNull(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : null;
}

/** `$REG/<id>.child`'s ONE parser — see `SessionRecord.child` for the three
 *  answers and why none of them may collapse into another. `read` is the
 *  `'shell'` read, so `CHILD_RUN_ID` judges the bytes ccd judges. `listed` is
 *  whether the directory listing `buildRecord` opened with names the file. */
function childMarkOf(read: MeasuredRead, listed: boolean): ChildMark {
  if (read.ok) {
    return CHILD_RUN_ID.test(read.content)
      ? { kind: 'child', runId: Number(read.content) }
      : { kind: 'unreadable' };
  }
  // F4 (D-3348): a `listed`-but-`absent` read — a dangling symlink, or a file
  // gone between the listing and this read — used to fall through to `none`,
  // permitting a bind on evidence that could not be read. Both failure
  // reasons now share the same listing rung: `listed` refuses (`unreadable`,
  // retryable), and an UNLISTED read answers `none` whichever failure reason
  // came back — a failed (`unreadable`) read of a file the listing never
  // named at all is `none` too (`child-reclaim-mark.test.ts`'s own kept
  // case), same as a proven absence of one.
  return listed ? { kind: 'unreadable' } : { kind: 'none' };
}

/** `SessionRecord.hibernatedAt` from the marker's read and the row's stop stamp (D-8067, operator ruling 2026-11-06).
 *  `read` is null when the listing does not name the marker: no marker, whatever the stop says. A read that proves the
 *  file gone is a wake or a stop that raced this read (each removes the marker), so a stamp beside it is no sleeper. A
 *  listed marker that gives no time, by a failed read or a body `parseHibernated` refuses, still means asleep: ccd reads
 *  the file's presence, and removes it on every stop and wake, so the pair stands for a sleeper. A wrong `asleep` costs
 *  one budgeted wake; a wrong `dead` can cost a reclaimed run. The time is the stop stamp's, in SECONDS on disk, under
 *  `parseHibernated`'s bounds. With no such stamp the row reads as it would with no marker. This is here and not in the
 *  parser, which never names a time its body did not give. */
function hibernatedAtOf(read: MeasuredRead | null, stop: { at: number } | null): number | null {
  if (read === null || (!read.ok && read.reason === 'absent')) return null;
  const own = read.ok ? parseHibernated(read.content) : null;
  if (own !== null || stop === null) return own;
  const borrowed = stop.at * 1000;
  return Number.isSafeInteger(borrowed) && borrowed > 0 ? borrowed : null;
}

/** `$REG/<id>.deny-settings`'s ONE reader (plan Task 15, D-5299): `null` is an unlisted field (`none`); a listed
 *  field reads as a digest only when it is exactly one sha256, else `unreadable`. */
export function denySettingsOf(read: MeasuredRead | null): DenySettingsMark {
  if (read === null) return { kind: 'none' };
  return read.ok && DENY_SETTINGS_DIGEST.test(read.content) ? { kind: 'digest', sha256: read.content } : { kind: 'unreadable' };
}

/** `$REG/<id>.browsermcp`'s ONE reader (D-8121): `null` is an unlisted field (no record); a listed field is its word when
 *  it is exactly `on` or `off`, else `unreadable`. */
export function browserMcpOf(read: MeasuredRead | null): BrowserMcpApplied | null {
  if (read === null) return null;
  return read.ok && (read.content === 'on' || read.content === 'off') ? read.content : 'unreadable';
}

/** `$REG/<id>.advisorspawn`'s ONE reader (coordinator advisor, D-8967): `null` for an unlisted field; the record when it
 *  is exactly ccd's grammar (`<fable|opus> <epoch>`, `off <epoch>`, `off fastdeath <epoch>`), else `unreadable`. */
const ADVISOR_SPAWN_LINE = /^(?:(fable|opus)|off( fastdeath)?) ([0-9]{1,12})$/;
export function advisorSpawnOf(read: MeasuredRead | null): AdvisorSpawnRecord | 'unreadable' | null {
  if (read === null) return null;
  if (!read.ok) return read.reason === 'absent' ? null : 'unreadable';
  const m = ADVISOR_SPAWN_LINE.exec(read.content);
  if (m === null) return 'unreadable';
  const at = Number(m[3]);
  return m[1] === 'fable' || m[1] === 'opus' ? { kind: 'applied', model: m[1], at } : { kind: 'off', at, fastDeath: m[2] !== undefined };
}

/** `$REG/<id>.kitpin`'s ONE reader (Kit W2, D-9193): `null` for an unlisted field or one that vanished before the read; the pin
 *  when the line is exactly ccd's grammar (`kitRoute.ts#parseKitPinLine`); `unreadable` when the read failed, `malformed` when
 *  the line is not of the grammar (torn or hand-edited). Three answers, each its own, and none of them is no pin. */
export function kitPinOf(read: MeasuredRead | null): KitPin | 'unreadable' | 'malformed' | null {
  if (read === null) return null;
  if (!read.ok) return read.reason === 'absent' ? null : 'unreadable';
  return parseKitPinLine(read.content) ?? 'malformed';
}

/** `$REG/<id>.tmpinc`'s ONE reader (temp-root cleanup spec 2026-12-02 §5.1): `null` for an unlisted field or one gone
 *  before the read, `unreadable` for a read that failed, else the text, which this reader never judges. */
export function tmpIncOf(read: MeasuredRead | null): TmpIncRead | null {
  if (read === null) return null;
  if (!read.ok) return read.reason === 'absent' ? null : { kind: 'unreadable' };
  return { kind: 'read', text: read.content };
}

/** `$REG/<id>.limitwait`'s ONE reader (D-8123): `null` for an unlisted field, one that vanished between the listing and the read, a closed record, an empty one or one that does
 *  not match the whole line grammar ccd writes (a torn or hand-edited record is matched, never evaluated); `'unreadable'` for a
 *  listed field whose bytes did not come back. The grammar is `_limitwait_open`'s and `_limitwait_choose`'s (` by=auto`: ccd chose the wait
 *  itself, D-8173 ruling (a); it reads `waiting` with `waitingBy: 'auto'`, and a choice without it is the operator's). */
const LIMIT_WAIT_LINE = /^state=open since=([0-9]{1,12}) reset=([0-9]{1,12}|-) account=([A-Za-z0-9._-]+) sign=(?:pane|banner|menu|transcript|account)( choice=wait at=[0-9]{1,12}( by=auto)?)?$/;
export function limitWaitOf(read: MeasuredRead | null): LimitWaitMark | null | 'unreadable' {
  if (read === null) return null;
  if (!read.ok) return read.reason === 'absent' ? null : 'unreadable';   // listed, then gone before the read: no record
  const m = LIMIT_WAIT_LINE.exec(read.content.replace(/\n$/, ''));
  if (m === null) return null;
  const waitingBy = m[4] === undefined ? null : m[5] === undefined ? 'operator' : 'auto';
  return { since: Number(m[1]), reset: m[2] === '-' ? null : Number(m[2]), account: m[3]!, waiting: waitingBy !== null, waitingBy };
}

/** `$REG/<id>.childshell`'s ONE reader (plan Task 15, D-5391), the same three readings. */
export function childShellOf(read: MeasuredRead | null): ChildShellMark {
  if (read === null) return { kind: 'none' };
  return read.ok && CHILD_SHELL_PATH.test(read.content) ? { kind: 'pinned', shell: read.content } : { kind: 'unreadable' };
}

/** `<epoch> <rest>` — the packed two-token stamp shape every D3 field uses.
 *  Epoch and payload share ONE registry file on purpose (§4.1): the registry is
 *  read per-field per-session on a 2s tick, and packing is what keeps `stopped`
 *  one read instead of two. A stamp whose epoch does not parse is NOT a stamp —
 *  an empty field trims to `''` and `Number('')` is 0, which would date a live
 *  session's stop to 1970. (`_reg_set` no longer tears mid-write; the routes
 *  that still reach an empty field are `BranchEvidence`'s `'empty'` rung.) */
function packedStamp(raw: string | null): { at: number; rest: string } | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  const sp = trimmed.indexOf(' ');
  const at = numOrNull(sp === -1 ? trimmed : trimmed.slice(0, sp));
  if (at === null) return null;
  return { at, rest: sp === -1 ? '' : trimmed.slice(sp + 1).trim() };
}

/** `$REG/<id>.spawn`'s ONE parser (D-8126 wave A7, review 2807 F2): `<epoch> <rc>`, exactly the grammar ccd's own
 *  readers hold (`_ws_lane_cannot_spawn`: two unsigned integers, whitespace around them). `_spawn` writes the record
 *  ALWAYS, before returning, so any other shape (an empty or torn write, a hand edit, a sign, an exponent, a fraction)
 *  is no record: never a verdict, and never `rc: NaN`, which renders `null` on the wire while typing as `number`. */
const SPAWN_RECORD_RE = /^\s*(\d+)\s+(\d+)\s*$/;
export function spawnRecordOf(raw: string | null): { at: number; rc: number } | null {
  const m = raw === null ? null : SPAWN_RECORD_RE.exec(raw);
  if (m === null) return null;
  const at = Number(m[1]); const rc = Number(m[2]);
  return Number.isSafeInteger(at) && Number.isSafeInteger(rc) ? { at, rc } : null;
}

function manifestBytes(raw: string | null): number | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    const n = typeof v === 'object' && v !== null ? (v as { worktreeBytes?: unknown }).worktreeBytes : null;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

// ── Observability (spec's OBSERVABILITY section) ───────────────────────────
//
// A degraded field must be LOUD without being a flood: a read-storm sweep
// (4 [registry-read-census:fields] unconditional reads per session, plus one per
// other listed field — a 24-session fleet's floor is 97 agent-WS operations
// [registry-read-census:fleet] PER `readRegistry` call, before the other listed
// fields and the conditional reconfirmation listing)
// would otherwise log the same stuck field dozens of times a minute.
// `warnOnce` is keyed `id#field`,
// not just `field`, so one wrapper's degraded read never silences a
// DIFFERENT session's — and it is pruned per id no longer listed, so a
// reaped session's history does not live forever.

/** The escalation ceiling: 15 minutes, the fleet's existing "stuck" number
 *  (`watch.ts`'s `PR_SWEEP_STUCK_MS`/`MAIL_BACKOFF_MAX_MS`, both `900_000`) —
 *  not a new one. */
export const REGISTRY_UNMEASURED_STUCK_MS = 900_000;

/** How often the SAME `id#field` may re-log at `warn` while it stays
 *  degraded. Independent of the escalation ceiling above: this bounds noise,
 *  that bounds how long "transient" is allowed to mean before it is a lie. */
const WARN_COOLDOWN_MS = 60_000;

interface WarnState { firstAt: number; lastAt: number; escalated: boolean }

/** `id#field#{degraded|dropped}` -> state. Module-level: this is process-wide
 *  observability, the same reason `FleetWatcher`'s `mailInFlight`/
 *  `mailCooldown` live on the watcher instance rather than being threaded
 *  through every call — there is no per-request scope a registry read could
 *  hang this off instead. */
const warnState = new Map<string, WarnState>();

/** Drops every entry whose id is no longer in the CURRENT listing — a session
 *  that is genuinely gone must not keep its degraded history (and its
 *  cooldown/escalation clock) alive in this map forever. Called once per
 *  whole-fleet read, keyed off the SAME listing the read itself just took. */
function pruneWarnState(listedIds: ReadonlySet<string>): void {
  for (const key of warnState.keys()) {
    const id = key.slice(0, key.indexOf('#'));
    if (!listedIds.has(id)) warnState.delete(key);
  }
}

/** One line at first sight, silence for `WARN_COOLDOWN_MS`, then a repeat —
 *  and, for `escalates` keys only, exactly one `console.error` once the SAME
 *  key has stood degraded for `REGISTRY_UNMEASURED_STUCK_MS`. A drop
 *  (`escalates: false`) never escalates: it is not an ongoing condition to
 *  get MORE alarming about, it is a permanent fault already logged once. */
function noteIssue(key: string, now: number, message: string, escalates: boolean): void {
  const prior = warnState.get(key);
  if (prior === undefined) {
    warnState.set(key, { firstAt: now, lastAt: now, escalated: false });
    console.warn(`ccrc-server: ${message}`);
    return;
  }
  if (escalates && !prior.escalated && now - prior.firstAt >= REGISTRY_UNMEASURED_STUCK_MS) {
    prior.escalated = true;
    prior.lastAt = now;
    console.error(`ccrc-server: ${message} — stuck unmeasured for over ` +
      `${Math.floor(REGISTRY_UNMEASURED_STUCK_MS / 60_000)} minutes`);
    return;
  }
  if (now - prior.lastAt >= WARN_COOLDOWN_MS) {
    prior.lastAt = now;
    console.warn(`ccrc-server: ${message}`);
  }
}

/** The whole-fleet collapse (`io.readdir` -> null): logged on ENTRY and EXIT
 *  of the episode, never per tick — a box that stays unlistable for an hour
 *  gets two log lines, not eighteen hundred. Module-level for the same reason
 *  `warnState` is: every caller (`readRegistryMeasured`, `readSessionRecord`)
 *  shares the one registry directory, so whichever caller happens to notice
 *  the transition first is the one that logs it. */
let wholeFleetUnlistableSince: number | null = null;

function noteWholeFleetListing(listable: boolean, now: number): void {
  if (!listable) {
    if (wholeFleetUnlistableSince === null) {
      wholeFleetUnlistableSince = now;
      console.error('ccrc-server: registry directory could not be listed — every session read ' +
        'degrades to unmeasured until this clears');
    }
    return;
  }
  if (wholeFleetUnlistableSince !== null) {
    console.warn(`ccrc-server: registry directory listable again after ${now - wholeFleetUnlistableSince}ms unlistable`);
    wholeFleetUnlistableSince = null;
  }
}

/**
 * One session's read — 4 [registry-read-census:fields] unconditional reads plus one
 * per other listed field — and the `SessionRecord` it builds — the ONE
 * parser, shared by `readRegistry`'s whole-fleet sweep and
 * `readSessionRecord`'s single-id read below (C0.3), so there is no second
 * copy of this shape to drift out of sync with the first. `names` is the
 * caller's directory listing, passed in rather than re-read here, for the
 * same "PRESENCE independently of whether the read succeeded" reason the
 * `held` field below already relies on.
 *
 * 23 -> 30 (routing slice 6, Task 4): seven routing fields — `.class`,
 * `.effort`, `.subagent`, `.workflow`, `.compact` (`ROUTE_WRITABLE_FIELDS`)
 * plus ccd's own `.degraded`/`.inert` — ride the wire as `SessionRecord.route`
 * beside the live read-back the pane statusline already carries, so the
 * routing UI can show the INTENDED value even before it has painted. Cost
 * (measure-the-loop-not-the-function, not just this function): +7 reads ×
 * the session count per sweep — a 24-session fleet's whole-registry sweep
 * rises from 553 to 721 agent-WS operations per `readRegistry` call, before
 * the conditional reconfirmation listing.
 *
 * 30 -> 31 (child-reclamation wave 2): `.child`, the marker that makes a
 * workspace a CHILD, read MEASURED into `SessionRecord.child` — +1 read x the
 * session count per sweep, so a 24-session fleet's whole-registry sweep rises
 * from 721 to 745 agent-WS operations per `readRegistry` call.
 *
 * Plus two LISTED-ONLY reads: `.lastend` (D-5237) and `.hibernated` (D-5242),
 * each read only when the listing names it, so a row that has never recorded a
 * process end, or never slept, pays nothing and one that has pays one read
 * more. The census counts the reads every row pays (D-5347).
 *
 * 31 -> 4 (desktop polish C1, D-6388): the ruling D-5237 and D-5242 applied to
 * two fields now applies to every field but four. A field the listing does not
 * name is not read at all (`listedField` and `listedMeasured`, above the reads):
 * a measured read answers a synthesized `absent` and a plain read `null`, with
 * presence as of the listing, so a field created between the listing and its
 * read is seen on the next read, a few seconds later. The four reads that stay
 * unconditional are the identity triple (`wrapper`, `workdir`, `uuid`) and
 * `hold`, ruled unconditional by the plan (C1); the other fields' one-listing window is accepted (presence as of the
 * listing). The census therefore counts those four, and a row pays one read more for each other field it lists, so a
 * single-id read costs the listing, plus those four, plus one per other listed field: with 80 rows and 780 files
 * present the read fell from 2512 requests to about 850, and from 81 serial rounds to about 11 (the rows are read
 * with bounded concurrency, `REGISTRY_ROW_CONCURRENCY`).
 *
 * Returns null for a DROPPED registry entry — narrowed (architecture doc,
 * increment 1's second half) from the old "missing wrapper/workdir/uuid"
 * blanket rule to exactly two evidenced cases, both now LOGGED rather than
 * silent: a triple member that is neither readable NOR listed at all (the
 * file genuinely does not exist — a session mid-write or mid-teardown), or
 * one that reads back MEASURED-EMPTY (an empty field, by one of the routes
 * `BranchEvidence`'s `'empty'` rung sets out — a permanent fault,
 * not a read failure). A triple member that is null but LISTED degrades the
 * row instead of dropping it — see `SessionRecord.unmeasured`.
 */
async function buildRecord(
  io: FleetIO, cfg: CcrcConfig, names: ReadonlySet<string>, id: string, now: number,
): Promise<SessionRecord | null> {
  // D-6388: a field the listing does not name is not read. The listing this function opened with is the evidence of
  // PRESENCE (every consumer below already resolves a failed read against it), so an unlisted field is settled from
  // the listing alone and costs no agent request: a measured read answers `absent` (a synthesized absence, presence
  // as of the listing), a plain read answers `null`. A LISTED field is read exactly as before, so a listed read that
  // fails stays `unreadable` (never folded to `absent`), and a listed read that answers `absent` is a raced removal.
  // A failed plain-field read still answers null (as on main, and as `listedField` does), but it is remembered: the record
  // then carries `plainFieldUnreadable` and is not cacheable (`isCleanRecord`), so the row cache cannot stretch a
  // one-tick read glitch to its 30 s bound. Measured and plain reads are one request each, so the count is unchanged.
  let plainUnreadable = false;
  const listedField = async (f: string): Promise<string | null> => {
    if (!names.has(`${id}.${f}`)) return null;
    const r = await fieldMeasured(io, cfg.registryDir, id, f);
    if (r.ok) return r.content;
    if (r.reason === 'unreadable') plainUnreadable = true;
    return null;
  };
  const listedMeasured = (f: string, as?: 'trimmed' | 'shell'): Promise<MeasuredRead> =>
    names.has(`${id}.${f}`)
      ? fieldMeasured(io, cfg.registryDir, id, f, as)
      : Promise.resolve<MeasuredRead>({ ok: false, reason: 'absent' });
  // The six fields that were listed-only before this change (D-5237, D-5242, D-5299, D-5391, D-6163) keep their own
  // answer for an unlisted field: `null`, which their consumers read as "none", not a synthesized `absent`. D-8121's
  // `browsermcp` takes the same shape.
  const listedOnlyMeasured = (f: string, as?: 'trimmed' | 'shell'): Promise<MeasuredRead | null> =>
    names.has(`${id}.${f}`) ? fieldMeasured(io, cfg.registryDir, id, f, as) : Promise.resolve(null);
  const [wrapperRead, projectRead, workdirRead, uuidRead, startedRead, home, pool, lastswap, workspace, branchRead,
    base, prPhaseRaw, prNumberRaw, prCheckedAtRaw, archivedRaw, manifestRaw, holdRead,
    stoppedRead, supervisedRead, swapBlockedRaw, spawnRaw, substrateRead, strandedRead,
    routeFieldReads, degradedRead, inertRead, childRead, lastEndRaw, denyRead, shellRead, hibernatedRead,
    namedRead, titleRaw, browserRead, limitWaitRead, advisorSpawnRead, kitPinRead, tmpIncRead] = await Promise.all([
    // The identity triple (`wrapper`, `workdir`, `uuid`) and `hold` are read whatever the listing says (D-6388): the
    // plan (C1) rules them unconditional. Every other field's one-listing window is accepted: its presence is as of
    // the listing, and a file created after it is seen on the next read.
    fieldMeasured(io, cfg.registryDir, id, 'wrapper'), listedMeasured('project'),
    fieldMeasured(io, cfg.registryDir, id, 'workdir'), fieldMeasured(io, cfg.registryDir, id, 'uuid'),
    listedMeasured('started'), listedField('home'),
    listedField('pool'), listedField('lastswap'),
    listedField('workspace'), listedMeasured('branch'),
    listedField('base'), listedField('prphase'),
    listedField('prnumber'), listedField('prcheckedat'),
    listedField('archived'), listedField('archivemanifest'),
    fieldMeasured(io, cfg.registryDir, id, 'hold'),
    listedMeasured('stopped'), listedMeasured('supervised'),
    listedField('swapblocked'), listedField('spawn'),
    listedMeasured('substrate'),
    listedMeasured('stranded'),
    // Routing slice 6, Task 4 (MEASURED per ruling S6-R5, fix round 2): the
    // seven routing files, read through `fieldMeasured` rather than the
    // collapsing plain reader — a transient agent-link failure is told apart
    // from the file genuinely never having been written (fix round 2,
    // finding 1). The five writable fields are read in ONE PASS over
    // `ROUTE_WRITABLE_FIELDS` (fix round 2, finding 3) rather than five
    // hand-typed calls bound back to field names by position; the result is
    // zipped against `ROUTE_WRITABLE_FIELDS` by the SAME iteration below, so
    // no ordering assumption and no second hand-written field-name list
    // survive a reorder of the L0 vocabulary.
    Promise.all(ROUTE_WRITABLE_FIELDS.map((f) => listedMeasured(f))),
    listedMeasured('degraded'), listedMeasured('inert'),
    // child-reclamation wave 2: the marker ws-add writes for a dispatched
    // child. MEASURED — an unreadable marker must never read as "not a
    // child" — and read as ccd reads it, untrimmed (see `SessionRecord.child`).
    listedMeasured('child', 'shell'),
    // D-5237: the last process end's cause, read only when listed — a row
    // that has never ended (or predates the field) costs nothing.
    listedField('lastend'),
    // Plan Task 15 (D-5299, D-5391): the child's spawn record, read only when listed, so a row ccd never spawned
    // as a child costs nothing and a listed field that will not read is `unreadable`, never `none`.
    listedOnlyMeasured('deny-settings'),
    listedOnlyMeasured('childshell'),
    // D-5242: the hibernation marker, read only when listed — a row that never slept costs nothing. MEASURED (D-8067):
    // a listed marker that will not read is told from one a wake removed (see `hibernatedAtOf`).
    listedOnlyMeasured('hibernated'),
    // Named workspaces S2 (D-6163): the operator's name marker and title, each read only when listed, the D-5347 shape
    // `deny-settings` and `childshell` use — a row ccd never named costs no read, so the census does not move. `named`
    // is MEASURED: a listed marker that will not read is told from one that is gone (see `namedByOperator`).
    listedOnlyMeasured('named'),
    listedField('title'),
    // D-8121: the spawn's browser MCP record, read only when listed — a row spawned before it costs no read.
    listedOnlyMeasured('browsermcp'),
    // D-8123: the limit watchdog's no-room record, read only when listed — a row that never had one costs no read.
    listedOnlyMeasured('limitwait'),
    // The coordinator advisor's spawn record (D-8967), read only when listed — a row the advisor never touched costs no read.
    listedOnlyMeasured('advisorspawn'),
    // The kit's pin (Kit W2, D-9193), written by ccd at a kit session's first launch, read only when listed.
    listedOnlyMeasured('kitpin'),
    // The child's temp-root incarnation (temp-root cleanup spec 2026-12-02 §5.1), read only when listed and as ccd reads it.
    listedOnlyMeasured('tmpinc', 'shell'),
  ]);

  // The identity-triple ladder. `uuid` first: `names.has(id + '.uuid')`
  // is TRUE BY CONSTRUCTION for every id this function is ever called with —
  // both callers below derive/confirm `id` from that exact listing — so a
  // MEASURED-UNREADABLE `uuid` read can only mean "listed but unreadable",
  // never "absent" (the `unreadable` arm below still relies on this: for
  // `uuid` specifically, `names.has(...)` is always true, so it always
  // takes the `unmeasured` branch, never the final drop). A MEASURED-ABSENT
  // `uuid` read is the one case that guarantee does NOT cover — the race
  // window between the listing this function opened with and this field's
  // own read (a reap landing in that gap) — and Task 5 lets that be proven
  // directly instead of merely inferred: see below. `wrapper`/`workdir`
  // carry no by-construction guarantee at all: either can genuinely be
  // absent from the listing (a half-written or half-torn-down entry).
  //
  // THE GOVERNING RULE: a measured `absent` drops the row IMMEDIATELY —
  // the same end state `readRegistryMeasured`'s second-listing reconfirm
  // reaches for the OLD collapsed-evidence case (raced-absent used to read
  // as `unmeasured` first, then get retired once the second listing also
  // failed to find it), just proven at THIS read instead of inferred two
  // listings later. That equivalence holds only when the second listing both
  // SUCCEEDS and AGREES (no longer names `<id>.uuid`): a second `readdir`
  // that FAILS, or one that still names it, is exactly where the OLD code
  // KEPT the row degraded rather than dropping it — this code drops it on
  // the proven read alone regardless, in strictly more cases than the old
  // ladder retired. The direction is fail-safe (a proven ENOENT outranks an
  // unconfirmed or failed listing) and is not what this comment changes;
  // only the "same end state" claim above is corrected to say so. A
  // measured `unreadable` falls back to exactly today's `names.has(...)`
  // rung.
  const unmeasured: IdentityField[] = [];
  const measured: { uuid: string; wrapper: string; workdir: string } = { uuid: '', wrapper: '', workdir: '' };
  for (const [f, read] of [
    ['uuid', uuidRead], ['wrapper', wrapperRead], ['workdir', workdirRead],
  ] as const) {
    if (read.ok) {
      if (read.content !== '') { measured[f] = read.content; continue; }
      noteIssue(`${id}#${f}#dropped`, now,
        `registry entry ${id} dropped — ${f} read back empty`, false);
      return null;   // narrowed drop, logged — see this function's own docstring
    }
    if (read.reason === 'unreadable' && names.has(`${id}.${f}`)) {
      unmeasured.push(f);
      noteIssue(`${id}#${f}#degraded`, now,
        `registry ${id}.${f} is listed but unreadable — ${f} is unmeasured, not absent`, true);
      continue;
    }
    // Two conditions used to share one sentence ("is not present in the
    // registry directory"), which is only true for the second: a measured
    // `absent` field that WAS in this function's own listing means the
    // ENOENT came from the read racing a removal, not from the listing never
    // having named it — an operator grepping this line for a half-written
    // entry deserves the true one.
    if (read.reason === 'absent' && names.has(`${id}.${f}`)) {
      noteIssue(`${id}#${f}#dropped`, now,
        `registry entry ${id} dropped — ${f} was listed but is gone by the time it was read (raced a removal)`, false);
      return null;   // narrowed drop, logged — see this function's own docstring
    }
    noteIssue(`${id}#${f}#dropped`, now,
      `registry entry ${id} dropped — ${f} is not present in the registry directory`, false);
    return null;   // narrowed drop, logged — see this function's own docstring
  }

  const holdListed = names.has(`${id}.hold`);
  const substrateListed = names.has(`${id}.substrate`);
  const strandedListed = names.has(`${id}.stranded`);
  const childListed = names.has(`${id}.child`);

  // §4.3's three-valued read, over the three fields the lifecycle classifier
  // consumes. Same evidence as the identity ladder above: `names` is the
  // listing this function opened with, so it proves PRESENCE independently of
  // whether the bytes came back — the one thing `listedField` alone cannot tell
  // you. Without it a stop that WAS recorded but could not be read looks like
  // no stop at all, and the classifier prints `orphan` about a session nobody
  // managed to look at. That is rule (b)'s exact prohibition, and it is why the
  // discrimination lives here rather than in the pure function.
  //
  // Task 5, THE GOVERNING RULE: a measured `absent` `started`/`supervised`/
  // `stopped` is the ORDINARY case — no stamp was ever written — and is
  // simply not pushed, same as today's answer for a genuinely-absent field.
  // A measured `unreadable` falls back to exactly today's `names.has`
  // rung. (One narrow difference from the OLD collapsed-evidence ladder: a
  // field listed at this function's own listing but genuinely gone by its
  // own read — the same race the identity triple can now prove too — used
  // to be inferred as `unreadable`-and-listed and pushed; a measured read
  // now proves it `absent` and does not push it. Same reasoning as the
  // identity triple's drop, applied here to "not a fault" instead of "row
  // gone".)
  const stopStamp = stoppedRead.ok ? packedStamp(stoppedRead.content) : null;
  // `listedField`'s own remembering, for the one plain field read measured: a failed read is never cached.
  if (hibernatedRead !== null && !hibernatedRead.ok && hibernatedRead.reason === 'unreadable') plainUnreadable = true;
  const swapStamp = packedStamp(swapBlockedRaw);

  const lifecycleUnmeasured: LifecycleField[] = [];
  for (const [f, read] of [
    ['started', startedRead], ['supervised', supervisedRead],
  ] as const) {
    if (!read.ok && read.reason === 'unreadable' && names.has(`${id}.${f}`)) lifecycleUnmeasured.push(f);
  }
  // `.stopped` gets the wider net `SessionRecord.lifecycleUnmeasured`'s own
  // docstring explains: unreadable-but-listed (the shared rule above) OR
  // listed-and-readable-but-unparseable (`stopStamp === null` while the read
  // itself succeeded) — the proven bash/TS divergence a zero-byte or garbage
  // `.stopped` produces. A measured `absent` does NOT trip the wide net —
  // there is no content to fail to parse when there is proven to be no file.
  if (stoppedRead.ok) {
    if (stopStamp === null) lifecycleUnmeasured.push('stopped');
  } else if (stoppedRead.reason === 'unreadable' && names.has(`${id}.stopped`)) {
    lifecycleUnmeasured.push('stopped');
  }

  // `names` is the listing this function opened with — PRESENCE, independently
  // of whether the bytes came back. See `SessionRecord.branchEvidence` for why
  // this is its own field rather than a member of either array above, and for
  // what each rung means.
  //
  // THE `'empty'` RUNG WAS THE ONE MISSING (review finding, Wave 3), and it is
  // also where `branch` gets normalised. `listedField` returns `content.trim()`, so
  // a zero-byte or whitespace-only `.branch` arrives here as `''` — not null
  // — and the
  // boolean this replaced could not see it: the record carried a MEASURED
  // branch that named nothing, and `''` was then used AS A BRANCH NAME by
  // three consumers.
  //   - `verifyDone` (coord/fingerprint.ts) asked `readBranchTip` for a ref
  //     path ending in a slash and refused `tip-unmeasurable` naming no branch
  //     at all ("no readable ref for  under demo").
  //   - `divergence.ts`'s rule 2 skips on `r.branch === null`, so `''` went
  //     through and reported drift as "the registry says , the worktree's own
  //     HEAD says ws/quiet-basin" — a divergence against nothing.
  //   - `assembleFleet`'s `sl?.branch ?? r.branch` put `''` on the wire, where
  //     it renders as an empty branch chip.
  // Normalised at THIS one place — the only place that reads the file — rather
  // than defended against three times downstream. `.stopped` above already
  // refuses to trust the same shape, for the same reason.
  //
  // Task 5, THE GOVERNING RULE: `branchRead.ok` is today's content branch,
  // unchanged. `reason === 'absent'` is a POSITIVE answer that short-circuits
  // to `'absent'` directly — the case that was impossible to express before
  // `readFileMeasured` existed (a LISTED `.branch` a race genuinely removed
  // before its own bytes were read). `reason === 'unreadable'` falls back to
  // EXACTLY today's `names.has(...)` rung, so an older agent (every read
  // `unreadable`) reproduces today's answer verbatim.
  const branchEvidence: BranchEvidence =
    branchRead.ok ? (branchRead.content === '' ? 'empty' : 'named')
      : branchRead.reason === 'absent' ? 'absent'
        : (names.has(`${id}.branch`) ? 'unreadable' : 'absent');
  // The invariant every consumer may rely on, stated once: `branch` is a
  // string exactly when the evidence is `'named'`.
  const branchName = branchEvidence === 'named' && branchRead.ok ? branchRead.content : null;

  // Routing slice 6, Task 4 (MEASURED per ruling S6-R5, fix round 2): `route`
  // is `null` ONLY when all seven reads measure ABSENT — a session ccd has
  // never routed. A read that measures UNREADABLE on ANY of the seven also
  // makes `route` non-null: that field's name goes into `unreadable` and is
  // left OUT of `fields` (or, for `.degraded`/`.inert`, left at their
  // absent-equivalent default) rather than laundering "the agent link
  // dropped" into either "never routed" (`route: null`) or "never set"
  // (absent from `fields`) — the two positive claims this read cannot make
  // about an unreadable field. `allAbsent` starts true and only an `ok`
  // (present) or `unreadable` (failed, not absent) read on ANY of the seven
  // clears it — an `absent` read leaves it untouched, so it survives to
  // `true` exactly when every one of the seven agreed.
  //
  // THE LISTING RUNG (whole-branch review, finding #1) — `routeReallyUnreadable`
  // below. `unreadable` is the READ's answer, not this ladder's: every other
  // MEASURED field in this function resolves it against `names` first
  // (`branchEvidence`'s `names.has(`${id}.branch`) ? 'unreadable' :
  // 'absent'` rung, and the same one for `held`, `stopped`, `substrate` and
  // `stranded`), because the listing this function opened with proves
  // PRESENCE independently of whether the bytes came back. A file the
  // listing does not name AND the read could not open is measured ABSENT —
  // "never written", evidenced by the listing — never unmeasured. That is
  // also what makes the compatibility argument stated at `branchEvidence`
  // above hold for these seven: an agent older than the `absent` marker
  // (`server/src/remote/io.ts`'s `absent: true`, the ONLY proof of absence
  // on that wire) answers `unreadable` for every missing file, and without
  // this rung all seven names landed in `route.unreadable` and `route` went
  // non-null for a session ccd has NEVER routed — where the PWA reads a
  // named-unreadable field as UNKNOWN and lights no picker row and no badge
  // at all (`pwa/src/lib/models.ts`'s `RoutingOverride.unreadable`). Fully
  // compatible with ruling S6-R5: a LISTED file whose read failed is still
  // named in `unreadable`, and still makes `route` non-null.
  const routeReallyUnreadable = (f: RouteReadField, r: MeasuredRead): boolean =>
    !r.ok && r.reason === 'unreadable' && names.has(`${id}.${f}`);
  const routeFields: RouteFields = {};
  const unreadable: RouteReadField[] = [];
  let allAbsent = true;
  ROUTE_WRITABLE_FIELDS.forEach((f, i) => {
    const r = routeFieldReads[i]!;
    if (r.ok) { routeFields[f] = r.content; allAbsent = false; }
    else if (routeReallyUnreadable(f, r)) { unreadable.push(f); allAbsent = false; }
    // Otherwise the field is measured absent — a proven ENOENT, or a read
    // that failed on a file the listing does not carry: ordinary "never
    // written", which leaves both untouched.
  });
  let degraded: string | null = null;
  if (degradedRead.ok) { degraded = degradedRead.content; allAbsent = false; }
  else if (routeReallyUnreadable('degraded', degradedRead)) { unreadable.push('degraded'); allAbsent = false; }
  let inert: RouteField[] = [];
  if (inertRead.ok) {
    const inertList = inertRead.content.split(',').map((s) => s.trim()).filter(Boolean);
    inert = inertList.filter((f): f is RouteField => (ROUTE_WRITABLE_FIELDS as readonly string[]).includes(f));
    allAbsent = false;
  } else if (routeReallyUnreadable('inert', inertRead)) { unreadable.push('inert'); allAbsent = false; }
  const route: SessionRecord['route'] = allAbsent ? null : { fields: routeFields, degraded, inert, unreadable };

  return {
    ...(plainUnreadable ? { plainFieldUnreadable: true as const } : {}),
    id, wrapper: measured.wrapper, project: projectRead.ok ? projectRead.content : id,
    projectEvidence: projectRead.ok ? 'measured' : projectRead.reason, workdir: measured.workdir, uuid: measured.uuid,
    started: startedRead.ok && startedRead.content === '1',
    home, pool: pool ? pool.split(/\s+/).filter(Boolean) : null,
    lastswap: lastswap ? parseInt(lastswap, 10) : null,
    workspace, branch: branchName,
    branchEvidence,
    base,
    // A phase this build does not know degrades to null (= unchecked), never
    // to a raw string the PWA would switch on and render as nothing.
    // `isPrPhase`, not `PR_PHASES.includes(x as PrPhase)`: the old form cast
    // the untrusted value twice, asserting the very thing the check asks
    // (final review, integration 3). The predicate also rejects a non-string
    // outright, so a half-written registry entry cannot reach `.includes`
    // wearing a `PrPhase` annotation.
    prPhase: isPrPhase(prPhaseRaw) ? prPhaseRaw : null,
    prNumber: numOrNull(prNumberRaw),
    prCheckedAt: numOrNull(prCheckedAtRaw),
    archivedAt: numOrNull(archivedRaw),
    /** The worktree size ws-archive measured AT ARCHIVE TIME. Null when the
     *  manifest is absent or half-written — never 0, which would argue
     *  against a cleanup that would free gigabytes. */
    archivedBytes: manifestBytes(manifestRaw),
    // Task 5 / D-112: a measured `absent` `.hold` reads null DIRECTLY — a
    // proven ENOENT is the strongest form of "absence IS release" there is,
    // strictly better evidence than a listing that did not come back, so it
    // short-circuits without waiting for `readRegistryMeasured`'s second
    // listing at all. A measured `unreadable` falls back to EXACTLY today's
    // rung: `names` is the directory listing this function opened with, so
    // it proves PRESENCE independently of whether the read succeeded — the
    // one piece of evidence `listedField` alone does not have. See
    // `HOLD_UNREADABLE`. An empty read is a hold with nothing to show, which
    // is not the same fact as an unreadable one — see `HOLD_NO_REASON`.
    held: holdRead.ok
      ? (holdRead.content === '' ? HOLD_NO_REASON : holdRead.content)
      : (holdRead.reason === 'absent' ? null : (holdListed ? HOLD_UNREADABLE : null)),
    // `namedByOperator`'s ladder. `namedRead` is null exactly when the listing does not name the file, and the file
    // is read ONLY when it does — so a non-null failed read is a LISTED one: `unreadable` is named (doubt), a measured
    // `absent` is a proven ENOENT. An empty file is named: presence is the signal, `.hold`'s ruling.
    namedByOperator: namedRead === null ? false : (namedRead.ok || namedRead.reason === 'unreadable'),
    title: titleRaw === null || titleRaw === '' ? null : titleRaw,
    // The `.hold` ladder, applied to the supervisor's fault record (D-310,
    // spec §2): presence from the LISTING, never from a non-null read — "no
    // fault recorded" re-enables every destructive affordance downstream, so
    // it must never be the misreading of "the marker would not read". Content
    // degrades LOUDLY: an empty marker gets a sentence (`_substrate_mark` never
    // writes one — it synthesizes a reason rather than write nothing — so an
    // empty marker came by one of the residual routes `branchEvidence`'s
    // `'empty'` rung sets out), and a stampless one keeps its whole text at
    // `at: 0` rather
    // than losing the one sentence a maintainer could act on.
    //
    // D-113: a measured `absent` reads null DIRECTLY, same reasoning as
    // `held`/D-112 — and it closes a live false alarm here specifically,
    // since `.substrate` has no second listing of its own to demote a
    // false HOLD_UNREADABLE-shaped answer the way `held` does: `_substrate_
    // clear` removes the marker on the first live probe (a routine event),
    // so a marker listed at the top of a read and cleared before its own
    // field read used to report `SUBSTRATE_UNREADABLE` — "the registry is
    // broken" — on an ordinary recovery. A measured `unreadable` still falls
    // back to exactly today's `substrateListed` rung.
    substrate: substrateRead.ok
      ? (substrateRead.content === ''
          ? { at: 0, text: SUBSTRATE_NO_REASON }
          : (() => {
              const p = packedStamp(substrateRead.content);
              return p === null ? { at: 0, text: substrateRead.content } : { at: p.at, text: p.rest || substrateRead.content };
            })())
      : (substrateRead.reason === 'absent' ? null : (substrateListed ? { at: 0, text: SUBSTRATE_UNREADABLE } : null)),
    // The surface is validated on READ as well as on write. The write-side
    // check is `_ws_unsupervise`'s own `case "$surface" in cli|pwa|agent|ccd)
    // ;; *) surface=unknown ;;` — NOT `cmd_stop`, which this comment used to
    // name (final review, Minor #6): `cmd_stop` only parses the flag
    // (`surface="$2"`) and hands the word on unchecked, so every other caller
    // of `_ws_unsupervise` is covered by the same single check rather than by
    // the verb. Both sides, not either: this box runs a ccd
    // that is routinely a deploy ahead of or behind the server, so a word from
    // a vocabulary this build does not have is the ordinary case, not the
    // exotic one. `unknown` is a real member, so there is somewhere honest to
    // put it — and the epoch, which is the part the ladder reads, survives.
    stopped: stopStamp === null
      ? null
      : { at: stopStamp.at, surface: isStopSurface(stopStamp.rest) ? stopStamp.rest : 'unknown' },
    supervisedAt: numOrNull(supervisedRead.ok ? supervisedRead.content : null),
    swapBlocked: swapStamp === null
      ? null
      : { at: swapStamp.at, reason: swapStamp.rest === '' ? SWAP_BLOCKED_NO_REASON : swapStamp.rest },
    // `.substrate`'s ladder, with `swapBlocked`'s empty-reason ruling: presence
    // from the LISTING (a strand blanked by a dropped read re-enables nothing,
    // but it does hide the one cell ruling 6 exists to show), a measured
    // `absent` reads null DIRECTLY — `_strand_clear` removes this marker on
    // every healthy tick, so a marker listed at the top of a read and cleared
    // before its own field read is the ORDINARY recovery, not a fault (D-113's
    // argument, applied to a marker that moves far more often than
    // `.substrate`) — and a stampless file keeps its whole text at `at: 0`
    // rather than losing the one sentence a maintainer could act on.
    stranded: strandedRead.ok
      ? (strandedRead.content === ''
          ? { at: 0, reason: STRANDED_NO_REASON }
          : (() => {
              const p = packedStamp(strandedRead.content);
              return p === null
                ? { at: 0, reason: strandedRead.content }
                : { at: p.at, reason: p.rest === '' ? STRANDED_NO_REASON : p.rest };
            })())
      : (strandedRead.reason === 'absent' ? null : (strandedListed ? { at: 0, reason: STRANDED_UNREADABLE } : null)),
    // A record that does not parse is not a verdict (`spawnRecordOf`, the one parser).
    spawn: spawnRecordOf(spawnRaw),
    lastEnd: parseLastEnd(lastEndRaw),
    hibernatedAt: hibernatedAtOf(hibernatedRead, stopStamp),
    lifecycleUnmeasured,
    unmeasured,
    route,
    child: childMarkOf(childRead, childListed),
    // Only when listed: a row with neither field keeps today's record shape exactly (absent reads as `none`).
    ...(denyRead === null ? {} : { denySettings: denySettingsOf(denyRead) }),
    ...(shellRead === null ? {} : { childShell: childShellOf(shellRead) }),
    ...(browserRead === null ? {} : { browserMcp: browserMcpOf(browserRead)! }),
    ...(limitWaitRead === null ? {} : { limitWait: limitWaitOf(limitWaitRead) }),
    // Listed, then gone before the read: no record, the `limitwait` rule.
    ...((a) => (a === null ? {} : { advisorSpawn: a }))(advisorSpawnOf(advisorSpawnRead)),
    // Listed, then gone before the read: no pin, the `advisorspawn` rule.
    ...((p) => (p === null ? {} : { kitPin: p }))(kitPinOf(kitPinRead)),
    ...((t) => (t === null ? {} : { tmpInc: t }))(tmpIncOf(tmpIncRead)),
  };
}

/** Path identity (spec §2.3): the refused ids already logged. A refused id is a
 *  listed `.uuid` basename, minus `.uuid`, that is not a registry id. This set is
 *  SEPARATE from `warnState` on purpose. `pruneWarnState` gets an id back as
 *  everything before a key's first `#`, and a refused name is an arbitrary file
 *  name that may hold one. Keyed there, `a#b` would be pruned as `a` on every
 *  listing and logged again on every tick. */
const refusedLogged = new Set<string>();

/** One `console.warn` per refused id while it stays listed. The set is pruned to
 *  the current refused set first, so a name that leaves the listing and comes
 *  back is logged again. The name is quoted by `JSON.stringify`, so a newline or
 *  a control byte in a file name cannot forge a second log line. */
function noteRefused(refused: ReadonlySet<string>): void {
  for (const id of refusedLogged) if (!refused.has(id)) refusedLogged.delete(id);
  for (const id of refused) {
    if (refusedLogged.has(id)) continue;
    refusedLogged.add(id);
    console.warn(`ccrc-server: registry lists ${JSON.stringify(`${id}.uuid`)}, which is not a registry id — it is never read and never composed`);
  }
}

/** The whole-fleet read, typed (architecture doc, increment 1's second half):
 *  `listed: false` is the `io.readdir` collapse itself — the LARGER cousin of
 *  a single unmeasured field, and now distinguishable from "the registry
 *  genuinely lists nobody" the same way a degraded row is now distinguishable
 *  from an absent one. `readRegistry` below is the old, narrower signature
 *  ([] on unlistable) kept for pure-display call sites that have no refusal
 *  to make either way.
 *
 *  `names` (Build 4, D-283 (was D-B4-10)) is the RAW listing this read derived its records
 *  from, carried rather than re-read. It exists for the one caller that needs a
 *  NON-session fact out of the same directory — `watch.ts`'s `emitCoord`, which
 *  reports `$REG/coordinator-paused` and `$REG/mail-disabled` to the wire. A
 *  second `readdir` for that would be a second clock for one fact, and the two
 *  would disagree on exactly the ticks that matter. It is the FIRST listing,
 *  deliberately: the re-listing below exists to resolve a per-row reap race,
 *  runs on some calls only, and hanging the markers' cadence on it would make
 *  the banner's clock depend on whether an unrelated session was mid-reap.
 *
 *  `refused` (path identity, spec §2.3) holds the IDS, each `.uuid` basename
 *  minus `.uuid`, of the listed rows that are not registry ids (`isRegistryId`,
 *  shared/api.ts). For every listed id `x`, `refused.has(x)` holds exactly when
 *  `!isRegistryId(x)`, so it is a pure function of the listing. A refused row is
 *  never read, never built and never in `records`, so no caller can compose it.
 *  Its raw name stays in `names`, which is the listing, not a list of sessions.
 *  Each caller classifies what a refused row means to it; the census in
 *  `registry-refused-census.test.ts` pins every call.
 *
 *  `listedIds` (review 1338 F2) holds every `.uuid` basename of the FIRST listing minus `.uuid`: a built row, a row
 *  `buildRecord` could not assemble and a refused id alike. It is derived here once, from `names`, so no caller
 *  re-parses the listing for it (the watcher's presence ids read it). `refused` is a subset of it. */
export type RegistryRead =
  | { listed: true; records: SessionRecord[]; names: readonly string[]; refused: ReadonlySet<string>; listedIds: ReadonlySet<string>;
      /** Ids whose record came from the row cache (cold rows, and hot rows whose key is unchanged); empty without a cache. */
      reused: ReadonlySet<string>;
      /** The cold subset of `reused`: stopped or archived, tmux-gone, clean, unchanged and read under 30 s ago, or aged
       *  and not yet due for its re-read (`planRowReads`, #4408). */
      cold: ReadonlySet<string> }
  | { listed: false };

/**
 * How many rows `readRegistryMeasured` reads at once (desktop polish C1, D-6388). It used to walk the rows one at a
 * time, each row's field reads going out together but the next row waiting for the last of them, so a read of a
 * fleet was one agent round trip per row: 92 serial rounds on the fleet box at a live round of 55 to 85 ms (measured:
 * `peers list` took 4.9 to 8.4 s). Step 0 measured it again: 102 listed rows, a whole-registry read route at 5.9 to
 * 9.9 s, median 7.0 s (about 69 ms per row); on the 80-row counting fixture 81 gated rounds became 11 and 2512
 * requests became 849. At 8 rows in flight the same 102 rows are 14 rounds (the listing, then
 * ceil(102 / 8) = 13 row rounds), about 1.0 s at the measured median of about 69 ms a round: derived, not
 * measured, and it assumes a round of 8 rows costs what one serial row's round did. 8 is the plan's figure, not a
 * tuned one. The agent link is one WebSocket and a row puts only its listed fields on it together, so the requests
 * in flight are bounded by 8 rows x the 37 fields a row can read (296 at the very most, typically about a hundred),
 * not by 8. The row count is the lever: it cuts the rounds by a factor of 8,
 * while one row's field reads stay together in one round.
 *
 * Only ROWS are under this bound; a row's own field reads are NOT. Every `mapBounded` call builds its own limiter, so
 * a `mapBounded` nested inside a row cannot deadlock against this bound, but it would multiply the in-flight count
 * (8 rows x its own limit); sharing ONE `limiter` across nested levels is what could deadlock (`bounded.ts`).
 */
export const REGISTRY_ROW_CONCURRENCY = 8;

/** The optional row cache of `readRegistryMeasured` (console speed S1). Absent = today's read, request for request. */
export type RegistryReadOpts = {
  cache?: RegistryRowCache;
  /** This tick's tmux verdict for a row, or null when there is no (clean) listing: doubt reads hot. May be a Promise:
   *  it is awaited after the registry's own listing, so the caller's tmux listing and this listing run together. */
  verdicts?: ((id: string) => SessionVerdict | null) | Promise<(id: string) => SessionVerdict | null>;
  nowMs?: number;
};

/** Each valid id's cache key from the one listing: the sorted names starting `<id>.` (an id that prefixes another
 *  dotted id gets a superset, which only makes its row hotter), and their mtimes when every one is known. */
function rowKeys(names: readonly string[], ids: readonly string[], times?: ReadonlyMap<string, number>): Map<string, RowKey> {
  const byPrefix = new Map<string, string[]>();
  for (const n of names) {
    for (let i = n.indexOf('.'); i > 0; i = n.indexOf('.', i + 1)) {
      const p = n.slice(0, i);
      const l = byPrefix.get(p);
      if (l === undefined) byPrefix.set(p, [n]); else l.push(n);
    }
  }
  const out = new Map<string, RowKey>();
  for (const id of ids) {
    const mine = (byPrefix.get(id) ?? []).slice().sort();
    const t = times === undefined ? null : mine.map((n) => times.get(n));
    out.set(id, { names: mine, times: t !== null && t.every((x): x is number => x !== undefined) ? t : null });
  }
  return out;
}

export async function readRegistryMeasured(io: FleetIO, cfg: CcrcConfig, opts?: RegistryReadOpts): Promise<RegistryRead> {
  const now = Date.now();
  // The cache arm lists with modification times when the io can (console speed S1): a non-ok answer is the same
  // `listed: false` a null listing is. The no-opts path keeps its one plain `readdir`, request for request.
  let times: ReadonlyMap<string, number> | undefined;
  let names: string[] | null;
  if (opts?.cache !== undefined && io.readdirWithTimesMeasured !== undefined) {
    const l = await io.readdirWithTimesMeasured(cfg.registryDir);
    names = l.ok ? [...l.entries] : null;
    if (l.ok && l.times !== undefined) times = l.times;
  } else names = await io.readdir(cfg.registryDir);
  noteWholeFleetListing(names !== null, now);
  if (names === null) return { listed: false };
  // Membership only, for every row's `buildRecord` (about 40 tests a row): ONE Set per listing, so a read is not
  // quadratic in the fleet. `names` itself stays the first listing `RegistryRead` carries (D-283).
  const listing: ReadonlySet<string> = new Set(names);
  // Path identity (spec §2.3): a listed id that is not a registry id is
  // REFUSED here, before the loop. It is never handed to `buildRecord`, so
  // none of its fields is read and none of its `noteIssue` keys is minted. It
  // is never in `records`, so no caller can compose it. `pruneWarnState` sees
  // the valid ids only; `noteRefused` logs each refused id once.
  const listedIds = names.filter((n) => n.endsWith('.uuid')).map((n) => n.slice(0, -'.uuid'.length)).sort();
  const ids = listedIds.filter((x) => isRegistryId(x));
  const refused: ReadonlySet<string> = new Set(listedIds.filter((x) => !isRegistryId(x)));
  const listedIdSet: ReadonlySet<string> = new Set(listedIds);
  pruneWarnState(new Set(ids));
  noteRefused(refused);
  /** Ids whose `.hold` was in `names` but whose bytes came back null. Resolved
   *  after the loop by ONE second listing — see below. */
  const holdUnconfirmed = new Set<string>();
  /** Ids with an unmeasured identity-triple member. Resolved by the SAME
   *  second listing: proof the row was reaped mid-read (architecture doc,
   *  "twice-observed absence… retires a row within the same call"), not a
   *  second, independent probe. */
  const identityUnconfirmed = new Set<string>();
  // D-6388: the rows are read with bounded concurrency, not one after another. `mapBounded` answers in INPUT order
  // (`ids` is sorted), so `out` is the sorted order it always was; a dropped row (`null`) is left out after, and the
  // reconfirm sets are filled from the answers in that same order, so they hold what the serial loop left in them.
  const cache = opts?.cache;
  const reused = new Set<string>();
  const cold = new Set<string>();
  const nowMs = opts?.nowMs ?? now;
  const keys = cache === undefined ? null : rowKeys(names, ids, times);
  if (cache !== undefined) cache.prune(new Set(ids));
  // The tick's verdicts may still be in flight (its tmux listing runs beside this read): wait after the readdir.
  const verdictOf = await opts?.verdicts;
  // One plan for the whole read (#4408): the age bound re-reads a bounded share of the rows per read, oldest first.
  const prevs = new Map(cache === undefined ? [] : ids.map((id) => [id, cache.get(id)] as const));
  const plan = keys === null ? null
    : planRowReads(ids.map((id) => ({ id, prev: prevs.get(id), verdict: verdictOf?.(id) ?? null, key: keys.get(id)! })), nowMs);
  const built = await mapBounded(ids, REGISTRY_ROW_CONCURRENCY, async (id) => {
    if (cache === undefined || keys === null || plan === null) return buildRecord(io, cfg, listing, id, now);
    const key = keys.get(id)!;
    const p = plan.get(id);
    if (p !== 'read') {
      reused.add(id); if (p === 'cold') cold.add(id);
      return prevs.get(id)!.record;
    }
    const rec = await buildRecord(io, cfg, listing, id, now);
    // A built row is stored with this read's time (an unclean one evicts); a dropped row (null) leaves no entry.
    if (rec !== null) cache.put(id, rec, key, nowMs); else cache.delete(id);
    return rec;
  });
  const out: SessionRecord[] = [];
  for (const rec of built) {
    if (rec === null) continue;
    if (rec.held === HOLD_UNREADABLE) holdUnconfirmed.add(rec.id);
    if (rec.unmeasured.length > 0) identityUnconfirmed.add(rec.id);
    out.push(rec);
  }
  // ONE SECOND LISTING, and only when something needs it. Before Task 5, a
  // `ccd ws-release` landing anywhere inside the 30-field-read window left
  // the name in the listing and no bytes behind it, indistinguishable at
  // `listedField` alone from a read that failed — a perfectly ordinary release
  // was reported as `HOLD_UNREADABLE`, the registry-is-broken sentence, and
  // `sweepMerged` fired a held-merged push announcing corruption seconds
  // after the operator tapped Release.
  //
  // `.hold`'s ordinary race is resolved WITHOUT a second listing now: a
  // measured-absent read short-circuits straight to `held: null` in
  // `buildRecord` (D-112), and a measured-absent identity-triple member
  // drops the row immediately in the loop above — neither ever reaches
  // `holdUnconfirmed`/`identityUnconfirmed` at all. What still lands here is
  // exactly a read that came back `reason: 'unreadable'`: a genuine fault
  // (EACCES/EISDIR/a dropped agent-WS round trip), or — until the fleet
  // host's agent is redeployed — the fail-shut collapse that cannot tell a
  // race from a fault at all (THE GOVERNING RULE). Re-listing still
  // distinguishes those two, because a directory read is exactly the
  // evidence `listedField` lacks: gone from the second listing = deleted on
  // purpose (absence IS release, and — for a degraded row — it is now
  // TWICE-observed absence, not an absent read: the row is RETIRED, dropped
  // from `out`, rather than kept degraded forever). Still listed = genuinely
  // unreadable (or genuinely still held), and it keeps its degraded/held
  // shape. A second listing that FAILS proves nothing and changes nothing:
  // fail-shut stands — the BOUND on masking a real reap is evidence, not
  // time, and a failed listing is not evidence.
  if (holdUnconfirmed.size > 0 || identityUnconfirmed.size > 0) {
    const again = await io.readdir(cfg.registryDir);
    if (again !== null) {
      const retired = new Set<string>();
      for (const rec of out) {
        if (holdUnconfirmed.has(rec.id) && !again.includes(`${rec.id}.hold`)) rec.held = null;
        if (identityUnconfirmed.has(rec.id) && !again.includes(`${rec.id}.uuid`)) retired.add(rec.id);
      }
      // `names`, not `again`: the FIRST listing is the one every caller shares
      // (D-283). `again` answers a different question, on some calls only.
      if (retired.size > 0) return { listed: true, records: out.filter((r) => !retired.has(r.id)), names, refused, listedIds: listedIdSet, reused, cold };
    }
  }
  return { listed: true, records: out, names, refused, listedIds: listedIdSet, reused, cold };
}

export async function readRegistry(io: FleetIO, cfg: CcrcConfig): Promise<SessionRecord[]> {
  // [registry-refused:wrapper] answers records only, so a refused row reads as absent to every caller of this wrapper.
  const r = await readRegistryMeasured(io, cfg);
  return r.listed ? r.records : [];
}

/** `readSessionRecord`'s widened result (architecture doc, increment 1's
 *  second half): the three-way split `RegistryRead` draws for the whole
 *  fleet, narrowed to one id, plus a fourth answer about the id itself
 *  (path identity, spec §2.3). There is a `kind` per answer and no boolean,
 *  so every caller places each answer in an exhaustive switch, rather than
 *  letting a new answer fall into whatever its `else` already did.
 *   - `found` may still carry a `record.unmeasured`: a caller that needs
 *     identity, not just presence, reaches it through `measuredIdentity`,
 *     never through this shape alone.
 *   - `absent` is a proven absence: no `.uuid` in the listing, or a
 *     twice-observed retirement.
 *   - `unmeasurable` is the row the listing NAMED and `buildRecord` dropped
 *     (D-1145 paid, ARCH-47): a session mid-write, never a death.
 *   - `unlistable` is the whole-directory collapse, never a proven absence.
 *   - `bad-id` is an id `isRegistryId` refuses, answered before any listing.
 *     It says nothing about the registry, so a caller that acts on absence
 *     reads it as unmeasured, never as absent. */
export type SingleRead =
  | { kind: 'found'; record: SessionRecord }
  | { kind: 'absent' }        // no `.uuid` listed, or a twice-observed retirement: a PROVEN absence
  // `<id>.uuid` IS listed and the row behind it could not be assembled (`buildRecord` dropped it): a session mid-write
  // or mid-teardown, a live coordinator between two `_reg_set` writes. Doubt, never an absence (D-1144, D-1145; ARCH-47).
  | { kind: 'unmeasurable' }
  | { kind: 'unlistable' }
  | { kind: 'bad-id' };       // isRegistryId(id) is false; answered before any readdir

/**
 * `readRegistry`, narrowed to ONE session (C0.3). Its baseline is one
 * `readdir` plus that id's 4 [registry-read-census:fields] unconditional reads —
 * 5 agent-WS operations [registry-read-census:single] in remote mode, plus one
 * per other listed field, instead of `readRegistry`'s whole-fleet floor of 97
 * operations [registry-read-census:fleet] on a 24-session fleet. The
 * conditional reconfirmation listing described below is excluded from both
 * floors. This serves every caller that only asked "what does
 * the registry say about THIS session" and never needed uniqueness or a
 * subtraction over the rest of the fleet. Built from the SAME `buildRecord`
 * loop body `readRegistry` uses, so there remains exactly one parser.
 *
 * `readRegistry`'s two ways to answer `undefined` for one id are TWO kinds
 * here (ARCH-47, D-1145): `kind: 'absent'` is no `.uuid` in the listing at
 * all, a proven absence; `kind: 'unmeasurable'` is a listed `.uuid` whose
 * entry `buildRecord` dropped (narrowed, see its own docstring), a doubt.
 * `kind: 'unlistable'` is the SEPARATE whole-directory collapse, never
 * conflated with a proven absence.
 *
 * Carries the SAME hold-reconfirm discipline as `readRegistry` (see
 * `readRegistryMeasured`'s "ONE SECOND LISTING" comment): a hold that reads
 * `HOLD_UNREADABLE`, OR a record with an unmeasured identity field, gets ONE
 * follow-up listing. Both are narrowed to genuine `reason: 'unreadable'`
 * reads now (D-112): an ordinary `ws-release`/full-reap race resolves at
 * `buildRecord` on a measured-absent read without ever reaching here, so
 * what lands in this reconfirm is a real fault, or — until the fleet host's
 * agent is redeployed — the fail-shut collapse that still cannot tell a
 * race from a fault, exactly as for the whole-fleet sweep. Twice-observed
 * absence there retires the record to `{kind:'absent'}`, never a silent
 * degrade-forever.
 *
 * `kind: 'bad-id'` (path identity, spec §2.3) is answered FIRST, from the id
 * string alone: no clock, no listing, no `noteWholeFleetListing`, no field
 * read. An id `isRegistryId` refuses is one ccd could read as a flag. It is
 * never listed for, never built and never composed. It proves nothing about
 * the registry, so every caller that acts on absence reads it as unmeasured,
 * never as absent.
 */
export async function readSessionRecord(io: FleetIO, cfg: CcrcConfig, id: string): Promise<SingleRead> {
  if (!isRegistryId(id)) return { kind: 'bad-id' };
  const now = Date.now();
  const names = await io.readdir(cfg.registryDir);
  noteWholeFleetListing(names !== null, now);
  if (names === null) return { kind: 'unlistable' };
  const listing: ReadonlySet<string> = new Set(names);
  if (!listing.has(`${id}.uuid`)) return { kind: 'absent' };   // no field reads worth making
  const rec = await buildRecord(io, cfg, listing, id, now);
  if (rec === null) return { kind: 'unmeasurable' };
  if (rec.held === HOLD_UNREADABLE || rec.unmeasured.length > 0) {
    const again = await io.readdir(cfg.registryDir);
    if (again !== null) {
      if (rec.held === HOLD_UNREADABLE && !again.includes(`${id}.hold`)) rec.held = null;
      if (rec.unmeasured.length > 0 && !again.includes(`${id}.uuid`)) return { kind: 'absent' };
    }
  }
  return { kind: 'found', record: rec };
}

/** `freshAskAt`'s "I could not measure this child" answer, spelled ONCE
 *  (whole-branch review M2) so the route that must distinguish it from a
 *  real `updatedAt` compares against a name rather than a bare `-1` in two
 *  files. Negative by construction: `insertAsk` only ever stores a real
 *  hookstate `updatedAt`, so no stored `askAt` can collide with it and the
 *  CAS below still fails shut for any caller that does NOT check. */
export const UNMEASURED_ASK_AT = -1;

/**
 * The ask pre-emption lane's shared fail-shut re-measurement (D-2170, D-2171
 * fix round 1 finding 2): the child's live hookstate, re-read NOW rather than
 * trusted from an ask row's own stored `askAt` — `askKey` hashes CONTENT, so
 * a child looping over N structurally identical questions regenerates the
 * same key for instance 2 that it did for instance 1, and the grace window
 * is exactly the gap in which one becomes the other. `updatedAt` is what
 * actually moves between them, and `takeAskForAnswer`'s CAS refuses
 * `ask-moved` unless this still matches the row's own `askAt`.
 *
 * THAT ARGUMENT IS SOUND ABOUT SUBSTITUTION AND SILENT ABOUT EVERYTHING ELSE
 * (D-2403). `updatedAt` moving is NECESSARY for a substitution and nowhere
 * near sufficient for one: `ccd/session-hook.sh` stamps it on every write
 * except a carried main-thread wait (D-4041, below) and, behind the server's
 * word `hook-main-state-v1`, any agent event's carry (D-5232, below),
 * and its `SubagentStart`/`SubagentStop` arm re-reads `.ask` straight back
 * off the file, so a subagent event on a session blocked at a dialog rewrites
 * the identical envelope under a fresh number. (That sentence no longer holds
 * for a MAIN-thread wait since D-4041: the hook keeps that wait's `updatedAt`
 * and `event` and adds `aliveAt`, so such a subagent event moves nothing this
 * function compares. It still holds for a wait a SUBAGENT raised, stored as
 * `waitBy:"subagent"`, which is not carried and is rewritten under a fresh
 * stamp, and for any other bump. Since D-5232, behind `hook-main-state-v1`,
 * `aliveAt` is no longer only a carried wait's: every agent event keeps the
 * main state's stamp and writes `aliveAt`, a SubagentStart or SubagentStop
 * over a subagent's own wait keeps that wait's stamp too, and the wait's
 * end restores the `waitPrev` it stored.) Read alone, this function
 * therefore refused parents over bumps nobody made — permanently, because
 * nothing re-stamped the row. It is now half of a pair: `CoordStore.restampAsk`
 * advances `askAt` on the ticks where `detectDialogs` has just re-scraped the
 * SAME menu carrying the SAME `askKey`, so the equality this returns is
 * measured against a row the watcher has been keeping current. Do not read
 * the strictness here as the whole guard.
 *
 * `UNMEASURED_ASK_AT` on anything unmeasurable — no session record, no
 * measured identity, no readable hookstate — because that value can never
 * equal a stored `askAt` (`insertAsk` always takes it from a REAL
 * hookstate's `updatedAt`, and `Date.now()` values are never negative), so
 * an unmeasurable read refuses rather than proceeds. The same "an
 * unmeasurable answer is not a permissive one" posture the reclaim guard
 * takes: a spurious refusal costs the caller one retry, a false pass presses
 * a digit into a question nobody actually re-read.
 *
 * IT IS THE CALLER'S JOB TO TELL THE TWO REFUSALS APART (whole-branch review
 * M2). A caller that hands this value straight to `takeAskForAnswer` gets
 * `ask-moved` back, which is a TRUE statement about the CAS and a FALSE one
 * about the world: nothing moved, a read failed. `POST /api/questions/ask-<n>/rule`
 * therefore compares against `UNMEASURED_ASK_AT` first and answers
 * `child-unmeasurable`. `server.ts`'s operator route does not need to: a
 * lost CAS never refuses the operator there, so the distinction changes
 * nothing it does.
 *
 * ONE definition for both callers of this guard — `coord/routes.ts`'s
 * `POST /api/questions/ask-<n>/rule` (the parent's answer) and the operator's ask (`server.ts`'s `POST
 * /api/sessions/:id/ask` until W7 C7p, `POST /api/questions/session-<id>/
 * answer` since, both through `coord/questions.ts`) — deliberately: both already close over the SAME
 * `Deps` object (`registerCoordRoutes(app, deps, ...)` passes `buildServer`'s
 * own `deps` straight through, unmodified), so a security-relevant fail-shut
 * guard duplicated across the two files could drift silently. It lives here
 * rather than in either route file because both already import
 * `readSessionRecord`/`measuredIdentity` from this module, and putting it in
 * either route file would make the other import a fastify-adjacent module
 * for a six-line pure-registry+hookstate read.
 */
export async function freshAskAt(io: FleetIO, cfg: CcrcConfig, childId: string): Promise<number> {
  const hs = await freshHookState(io, cfg, childId);
  return hs === null ? UNMEASURED_ASK_AT : hs.updatedAt;
}

/** The child's hook state read fresh from its registry row and file, the ladder `freshAskAt` answers from: null when the
 *  row, its identity or the file cannot be measured. The operator's press asks it too (approvals PR 3c, review 3022 F1):
 *  whether hook state still names the prompt a held entry was held for, at the press, not as the last tick cached it. */
export async function freshHookState(io: FleetIO, cfg: CcrcConfig, childId: string): Promise<HookState | null> {
  const read = await readSessionRecord(io, cfg, childId);
  switch (read.kind) {
    case 'found': break;
    case 'absent': case 'unmeasurable': case 'unlistable': return null;
    // An id `isRegistryId` refuses (spec §2.3) is a child this box did not
    // measure, exactly as the two above: it answers as they do, by design.
    // Its pins are `readSessionRecord`'s zero-listing case and, end to end,
    // `POST /api/questions/ask-<n>/rule`'s `child-unmeasurable` for a stored
    // non-registry `childId`.
    case 'bad-id': return null;
    default: {
      const _x: never = read;
      return _x;
    }
  }
  const identity = measuredIdentity(read.record);
  if (identity === null) return null;
  return readHookState(io, cfg.registryDir, childId, identity.uuid, Date.now());
}

/** `$REG/<id>.hibernated`'s body (D-5242): `<epoch-seconds>` and, after one space, the idle hours `ccd hibernate`
 *  measured (an integer or a decimal). The epoch is what is read, in MS; the hours are the log's, not the wire's.
 *  Anything else — an empty body, a non-integer or zero epoch, a third word — is null: a marker this build cannot
 *  read never names a time it did not measure, and the row still parses. What a null means for the row is
 *  `hibernatedAtOf`'s (D-8067). */
export function parseHibernated(raw: string | null): number | null {
  if (raw === null) return null;
  const m = /^([1-9][0-9]{0,15})(?: ([0-9]+(?:\.[0-9]+)?))?$/.exec(raw.trim());
  if (m === null) return null;
  const at = Number(m[1]);
  return Number.isSafeInteger(at * 1000) ? at * 1000 : null;
}

/** A record NO field of which is unmeasured or unreadable (spec §2.1: "no unmeasured or unreadable field"): nothing
 *  unmeasured, no lifecycle field unmeasured, a project and a branch that did not read as `unreadable` (a MEASURED
 *  absence, a main checkout's ordinary state, is clean), no plain field (`listedField`) that failed to read, no unreadable route field, a readable hold,
 *  substrate and strand marker, and no `unreadable` child, deny-settings, child-shell, browser MCP, limit-wait, kit-pin or temp-root incarnation mark. The one predicate for "may be reused or cached" (the row cache uses this too).
 *  `namedByOperator` is a boolean that is true for a readable AND an unreadable operator-name read, so the record
 *  cannot tell them apart and no clause can be written for it. */
export function isCleanRecord(rec: SessionRecord): boolean {
  return rec.plainFieldUnreadable !== true
    && rec.unmeasured.length === 0
    && rec.lifecycleUnmeasured.length === 0
    && rec.projectEvidence !== 'unreadable'
    && rec.branchEvidence !== 'unreadable'
    && rec.held !== HOLD_UNREADABLE
    && rec.substrate?.text !== SUBSTRATE_UNREADABLE
    && rec.stranded?.reason !== STRANDED_UNREADABLE
    && (rec.route === null || rec.route.unreadable.length === 0)
    && rec.child.kind !== 'unreadable'
    && rec.denySettings?.kind !== 'unreadable'
    && rec.childShell?.kind !== 'unreadable'
    && rec.browserMcp !== 'unreadable'
    && rec.limitWait !== 'unreadable'
    && rec.advisorSpawn !== 'unreadable'
    // Kit W2 (review 4421 F5): a pin whose read failed. `malformed` is a read that succeeded, so it stays clean.
    && rec.kitPin !== 'unreadable'
    && rec.tmpInc?.kind !== 'unreadable';
}

/** The project a registry read names, or null when it names none: the record was not found, or `.project` did not read as
 *  measured (absent, unreadable, or empty). The one place a consumer outside the radar decides on `projectEvidence`
 *  (the linking standard's reads, D-8147). */
export function measuredProjectOf(read: SingleRead): string | null {
  if (read.kind !== 'found' || read.record.projectEvidence !== 'measured' || read.record.project === '') return null;
  return read.record.project;
}
