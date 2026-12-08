import type { CcrcConfig } from '../config.js';
import type { SessionVerdict } from '../exec.js';
import { lifecycleInputFor } from '../fleet.js';
import type { FleetIO } from '../io.js';
import { fieldMeasured, readSessionRecord } from '../registry.js';
import type { CoordStore, OpenSibling, ReclaimMoveOpts } from './store.js';
import type { WatcherCoordPort } from './ports.js';
import { CLAIMS_MOVE_REFUSALS, isRegistryId, sessionLifecycle, type SessionLifecycle } from '../../../shared/api.js';
import { readSession, type SessionFacts } from '../sessionReading.js';
import type { ClaimantDeadCause } from '../deadCoordinator.js';
import { decideOtherLane, type OtherLaneReads } from './otherLanes.js';
import { OPERATOR_UNMEASURED, type ProgrammeActor } from './programmeLifecycleStore.js';

/**
 * L1 decision function (architecture doc increment 4 — "deciding split from
 * acting"): everything `POST /api/runs/:id/reclaim` decides, as a named function
 * with narrowed deps in and a typed union out. Same model as `dispatch.ts`'s
 * `dispatchRun` and `close.ts`'s `closeRun` — no `reply` anywhere below, and the
 * route reduced to a union->status map.
 *
 * WHY IT IS A MODULE OF ITS OWN rather than a few lines in the route, which is
 * the argument `kickoff.ts:12-20` already makes for its own existence: the ladder
 * below is the only thing between an operator's tap and the overwrite of the one
 * column that says who owns a program. Inside a Fastify closure it could only
 * ever be tested through HTTP — at the granularity of the ANSWER, never of the
 * RUNG — and the rungs are the guard.
 *
 * HOLDS NO HANDLE. `single-definition.test.ts:403-438` licenses five files in
 * this directory to touch the coordination database; this is not one of them, so
 * the whole reclaim commit lives in `CoordStore.reclaimProgram` as one
 * transaction and this file only decides whether to call it.
 *
 * ONE IMPORT IS WORTH A SENTENCE: `lifecycleInputFor` is value-imported from
 * `../fleet.js`, which itself value-imports `configDirFor` from `../config.js`,
 * which imports `./db.js` — the transitive edge `dispatch.ts:60-73` declared a
 * port to avoid. It is taken deliberately here: the alternative is a fifth dep
 * for a pure function whose whole content is a x1000 and a field rename, and an
 * optional port a caller forgot to wire is the fail-quiet `DispatchRunDeps.configDir`
 * refuses to allow. The coord-ring scanner still holds — nothing below imports
 * `./db.js` or `node:sqlite`, and no database handle is named on a store receiver.
 */
export interface ReclaimDeps {
  coord: CoordStore;
  io: FleetIO;
  cfg: CcrcConfig;
  /**
   * The tmux port, narrowed to ONE method by the consumer — and narrowed to
   * `sessionVerdict` SPECIFICALLY. `Tmux` also carries `hasSession`, whose own
   * docstring forbids it here in as many words (exec.ts:117-120): "A caller that
   * handles `gone` differently from `unknown` must use `sessionVerdict` instead."
   * This caller is exactly that caller — `gone` continues to the lifecycle rung,
   * `unknown` refuses outright — and `hasSession` answers `false` to both, so a
   * ladder built on it reports a tmux server that never answered as proof the
   * coordinator died. A port that cannot EXPRESS the boolean is a port a later
   * edit cannot regress into it.
   */
  tmux: { sessionVerdict(id: string): Promise<SessionVerdict> };
}

/** What a hand-over needs beyond the ladder's reads (Overlord W1 other lanes, C48): the other lanes' reads, declared by
 *  `otherLanes.ts` and handed in by the route and the archive door, so this L1 decider makes no I/O of its own. */
export type ReclaimRunDeps = ReclaimDeps & { readonly otherLaneReads: OtherLaneReads };

/** THREE answers, never two. `why` is the sentence the route sends as `detail`, so the evidence
 *  survives the collapse to a code — `alive` is reached from a live tmux pane AND from a
 *  gone-but-restarting lifecycle, and those two are the same ANSWER (do not reclaim) told apart by
 *  this string, not by a fourth arm nobody would branch on.
 *
 *  THE CENSUS, because the guard IS which input lands where (corrected by D-1144 — the `dead` arm
 *  used to be written as "a registry that LISTED and carried no row", which is what `SingleRead`
 *  SAYS and not what it MEANS):
 *    `dead`         — a registry that listed and did not name `<id>.uuid` AT ALL; or a listed row whose pane tmux calls gone and whose lifecycle
 *                     is one of the three words `lifecycleIsDead` names (`stopped`, `orphan`,
 *                     `never-started`).
 *    `alive`        — tmux says the pane is live; or the pane is gone and the lifecycle reads
 *                     `running`, `unsupervised`, `unclaimed`, `restarting` or `unmeasurable`.
 *                     `restarting` is the arm this file exists to keep.
 *    `unmeasurable` — the registry directory did not list at all; or it listed `<id>.uuid` while the
 *                     row behind it could not be ASSEMBLED (D-1144, the arm below); or tmux did
 *                     not answer; or the id is not a registry id (`bad-id`, answered before any listing).
 *                     Doubt is not evidence, in either direction: the identical line
 *                     `LIFECYCLE_DEAD` draws for its own `unmeasurable` key (shared/api.ts:2108-2110),
 *                     drawn again for the whole ladder. */
export type ClaimantVerdict =
  // `cause` (spec 2026-09-24 §5.4, "widened, not re-derived", D-1145): which death, set by `readSession` and read by the
  // dead-coordinator lane (`orphan`, `never-started`, `absent`; never `stopped`). The reclaim door and the stall watch read
  // `state` alone.
  | { state: 'dead'; cause: ClaimantDeadCause; why: string }
  | { state: 'alive'; why: string }
  | { state: 'unmeasurable'; why: string };

/**
 * Is the session that owns this program still there?
 *
 * THE LADDER IS `watch.ts`'s MAIL SWEEP, rung for rung, deliberately: that loop
 * (`sweepMail`, watch.ts:2373+) already answers this exact question about a mail
 * recipient, it was corrected twice on live evidence (D-309 for the tmux
 * collapse, D-1066 for the lifecycle rung), and a second, subtly different ladder
 * deciding a strictly MORE destructive act is the drift this repo files as a
 * defect. Its own words, at watch.ts:2646-2651: "`gone` — tmux itself said the
 * recipient's pane does not exist — stays the ordinary silent gate … `unknown` —
 * tmux DID NOT ANSWER — must not wear the same bare `continue`". And at
 * watch.ts:2671-2677: "The question is NOT 'is the pane gone' … but 'is it
 * coming back'".
 *
 * WHY `readSessionRecord` AND NOT `readRegistry`. `readRegistry`
 * (in `registry.ts`) is two lines over `readRegistryMeasured` ending
 * `r.listed ? r.records : []` — an unlistable directory arrives wearing the exact
 * shape "nobody is in the registry" wears. Fed to this ladder it reports a
 * fleet-wide outage as proof the coordinator is gone: the fail-open `dispatchRun`
 * already had to close on its own post-spawn registry read (`dispatch.ts`, blocking
 * review finding 7). `readSessionRecord` answers `unlistable`, `absent` and
 * `bad-id` separately (`SingleRead`, one `kind` each), and nothing below
 * re-collapses them. `unmeasurable` is the listed-but-unassembled row (D-1144):
 * a live coordinator mid-write, which `SingleRead` names itself since ARCH-47
 * paid D-1145, so this door never re-splits `absent` by hand.
 *
 * `nowMs` IS MILLISECONDS, and the parameter name is the guard (fleet.ts:288-298).
 * Every registry stamp is epoch seconds, `lifecycleInputFor` owns the one x1000,
 * and a caller that hands it seconds places every stamp ~55 years in the future —
 * which `sessionLifecycle`'s `>= 0` freshness guard reads as NOT fresh. The
 * failure is silent AND it points the wrong way: `restarting` collapses to
 * `orphan`, `orphan` is dead, and the reclaim proceeds against a session a
 * supervisor is in the middle of bringing back.
 */
export async function measureClaimant(
  deps: Omit<ReclaimDeps, 'coord'> & { coord: WatcherCoordPort }, id: string, nowMs: number,
): Promise<ClaimantVerdict> {
  // The ladder is `readSession`'s (ARCH-47); this door keeps only its FAIL-SHUT POLICY over a fresh one-row read at the
  // act (D-1144): `dead` proceeds, so doubt is never `dead`, and a hibernated claimant is alive as any live one (D-5242).
  const { facts, sv } = await claimantFacts(deps, id, nowMs);
  return verdictOfFacts(id, facts, sv);
}

/** `measureClaimant` for the crash row (the dead-coordinator lane and its act-time re-measure): a dead reading over a standing
 *  `.substrate` stamp (the supervisor's "I could not reach tmux", D-7370) is doubt, never crashed, so the crash row is held as the
 *  stuck verdict and the claimant-gone rows are by `claimantGone` (A56). Same one registry read as `measureClaimant`. */
export async function measureClaimantHeld(
  deps: Omit<ReclaimDeps, 'coord'> & { coord: WatcherCoordPort }, id: string, nowMs: number,
): Promise<ClaimantVerdict> {
  const { facts, sv, record } = await claimantFacts(deps, id, nowMs);
  const verdict = verdictOfFacts(id, facts, sv);
  if (verdict.state === 'dead' && record?.substrate != null) {
    return { state: 'unmeasurable', why: 'a substrate stamp stands over the gone pane, so it is doubt and not a crash (A56)' };
  }
  return verdict;
}

/** The ladder's fail-shut policy over one reading's facts: `measureClaimant`'s body, split out so the stuck verdict's pass
 *  (`runStuckPass.ts`) reads the registry row ONCE and takes both the verdict and the row's stamps from it (D-8071). */
export function verdictOfFacts(id: string, facts: SessionFacts, sv: SessionVerdict | null): ClaimantVerdict {
  const lc = facts.lifecycle;
  const r = readSession(facts);
  switch (r.why) {
    // D-1144: a row the listing NAMED and `buildRecord` could not assemble is a live coordinator caught between two
    // `_reg_set` writes, so it is doubt, never a death.
    case 'rowUnassembled':
      return { state: 'unmeasurable',
        why: `the registry lists ${id}.uuid but the row behind it could not be assembled — a session `
          + 'mid-write or mid-teardown, transient, not a fact about the claimant' };
    case 'rowAbsent':
      return { state: 'dead', cause: 'absent', why: 'no registry row in a directory that listed cleanly' };
    case 'rowUnlistable':
      return { state: 'unmeasurable',
        why: 'the registry directory could not be listed — transient, not a fact about the claimant' };
    // Path identity (spec §2.3): UNMEASURABLE, never dead (`bad-id` is answered before any listing).
    case 'badId':
      return { state: 'unmeasurable',
        why: 'the claimant id is not a registry id, so it is never measured or composed' };
    case 'paneLive': return { state: 'alive', why: 'tmux reports the pane live' };
    // The message IS the diagnosis, carried verbatim rather than summarised (`exec.ts`'s `SessionVerdict` rule).
    case 'paneUnknown': return { state: 'unmeasurable', why: sv !== null && sv.verdict === 'unknown' ? sv.detail : 'tmux was not asked' };
    case 'hibernated':
      return { state: 'alive', why: 'the pane is gone but the session is hibernated (asleep, woken by mail or ensure)' };
    case 'lifecycleDead':
      if (r.deadCause === null) throw new Error('readSession: a dead reading carries its cause');
      return { state: 'dead', cause: r.deadCause, why: `the pane is gone and the lifecycle reads ${lc}` };
    // D-1140: the `otherwise` is total and its name narrower than its contents: `running`/`unsupervised`/`unclaimed`,
    // `restarting` (the arm this whole file exists to keep) and `unmeasurable` (a doubt answered alive on purpose, since
    // fail-shut is the only safe direction for a destructive re-pointing). `why` names which of them produced it.
    case 'lifecycleAlive': case 'lifecycleDoubt':
      return { state: 'alive', why: `the pane is gone but the lifecycle reads ${lc}` };
    default: {
      const _x: never = r.why;
      return _x;
    }
  }
}

/** The door's adapter: the facts `measureClaimant` hands `readSession`, from a fresh one-row read at the act. tmux is
 *  asked only for a row that is present, never for one the registry itself is still writing. Exported so the truth
 *  table derives each row's facts from this read, not from a hand-typed copy. */
export async function claimantFacts(
  deps: Pick<ReclaimDeps, 'io' | 'cfg' | 'tmux'>, id: string, nowMs: number,
): Promise<{ facts: SessionFacts; sv: SessionVerdict | null; record: ClaimantRecordStamps | null }> {
  const read = await readSessionRecord(deps.io, deps.cfg, id);
  let sv: SessionVerdict | null = null;
  let lc: SessionLifecycle | null = null;
  if (read.kind === 'found') {
    sv = await deps.tmux.sessionVerdict(id);
    lc = sessionLifecycle(lifecycleInputFor(read.record, false, nowMs));
  }
  return {
    facts: {
      row: read.kind === 'found' ? 'present' : read.kind,
      pane: sv === null ? null : sv.verdict,
      lifecycle: lc,
      hibernatedAt: read.kind === 'found' ? read.record.hibernatedAt : null,
      turn: null,
    },
    sv,
    // D-8071: the stamps the stuck verdict's causes and ages read (registry-native epoch SECONDS), from the same row.
    record: read.kind === 'found'
      ? { substrate: read.record.substrate, archivedAt: read.record.archivedAt, stoppedAt: read.record.stopped?.at ?? null,
          supervisedAt: read.record.supervisedAt }
      : null,
  };
}

/** The stamps of a registry row the stuck verdict reads beside the ladder's answer (D-8071; spec §7, A54, A56, A63). The
 *  three times are epoch SECONDS, as the registry stores them; `substrate` is the supervisor's "I could not reach tmux". */
export interface ClaimantRecordStamps {
  readonly substrate: { readonly at: number; readonly text: string } | null;
  readonly archivedAt: number | null;
  readonly stoppedAt: number | null;
  readonly supervisedAt: number | null;
}

/** THE DEAD PREDICATE, one function (D-5290): the dead-coordinator sweep's
 *  "which claimants are dead" (`sweepDeadCoordinators`) and the ask hold's
 *  "is this parent live" (`tryHold`, coordinator-first routing spec §5.2) read
 *  it, so the hold never calls live a parent the sweep would end. Only a
 *  `dead` verdict is dead: `unmeasurable` is doubt, not evidence, here as in
 *  the ladder above. */
export function claimantMeasuredDead(v: ClaimantVerdict): boolean {
  return v.state === 'dead';
}

/**
 * `registry-unmeasurable` has TWO producers and they are the same answer to the
 * caller: the incoming coordinator's read would not list, or the ladder could not
 * measure the outgoing one. `detail` is what tells them apart, which is why the
 * arm carries one and `unknown-session` does not — there is nothing to say about
 * a directory that listed cleanly and had no such row.
 *
 * `unknown-session` is NOT `unknown-run`: one is a session id nothing in the
 * registry knows, the other a run id nothing in the coordination database knows,
 * and a caller that cannot tell them apart cannot tell the operator which of the
 * two things they typed was wrong.
 *
 * D-1127 — WHY THE TWO WORDS THIS DOOR OWNS ARE A UNION OF THEIR OWN.
 * `claimant-alive` and `no-claimant` are new hyphenated literals under
 * `server/src/coord/`, and the obvious home — `RunRefuseCode` — is closed to
 * them: `coordinator-skill.test.ts` requires EVERY declared `RunRefuseCode` to be
 * named somewhere in the coordinator corpus, so joining that union would drag
 * this door's vocabulary into the very corpus that same file forbids naming the
 * door in. An allowlist entry is wrong the other way: these two ride the wire to
 * the PWA, and the allowlist is for spellings no wire carries. Hence the sixth
 * typed union and its exported guard in L0. The other three spellings below are
 * borrowed rather than minted — `unknown-run` and `registry-unmeasurable` are
 * already `MAIL_REJECT_CODES` members and `unknown-session` is already a
 * `ClaimRefuseCode` — and reusing a declared word costs nothing.
 */
export type ReclaimOutcome =
  | { ok: true; program: string; runIds: number[]; from: string; to: string }
  | { ok: false; kind: 'unknown-run' }
  /** D-2545. The run row exists and its integers are unrepresentable — NOT
   *  `unknown-run`, whose whole meaning is that the row is not there, and not
   *  `registry-unmeasurable`, which names the registry rather than this
   *  store. A reclaim is the operator's act on a program whose coordinator is
   *  dead; telling them the run does not exist would send them looking for a
   *  program instead of for a database. */
  | { ok: false; kind: 'run-unreadable'; detail: string }
  | { ok: false; kind: 'no-claimant' }
  | { ok: false; kind: 'unknown-session' }              // the NEW claimant has no registry row
  | { ok: false; kind: 'registry-unmeasurable'; detail: string }
  | { ok: false; kind: 'claimant-alive'; detail: string; by: string }
  // the NEW claimant is a live worker of another run (spec §12)
  | { ok: false; kind: 'heir-is-a-worker'; by: string }
  // Programme lifecycle W1 (R11 rule 4, D-8993): the heir owns another live real programme (or claims an open run in
  // one it does not own), measured inside `reclaimProgram`'s transaction; `by` names it.
  | { ok: false; kind: 'owns-another-programme'; by: string }
  // Overlord W1 other lanes (C48): the heir is the Overlord's body, or the designation could not be read and the heir's
  // launch profile could not rule that out. `error` words through `refuseRoute`, not `ReclaimRefuseCode`s.
  | { ok: false; kind: 'overlord-not-a-coordinator' | 'unmeasured'; detail: string }
  /** spec §2.3. `which` names the side that is not a registry id. `heir` is this
   *  request's `claimedBy`, refused by `readSessionRecord`'s `bad-id` before any
   *  listing; the route answers 400. `claimant` is the run's STORED `claimedBy`,
   *  a row no retry heals; the route answers 409, and `detail` names the abandon
   *  door, the one way to end such a programme. */
  | { ok: false; kind: 'bad-session'; which: 'heir' | 'claimant'; detail: string }
  // D-5298, D-5523: the NEW claimant's registry row records no project (`by`
  // absent, `detail` says so). Since D-5523 an heir of any project is admitted,
  // so the arm answers only the row that cannot be stamped.
  | { ok: false; kind: 'project-mismatch'; by?: string; detail?: string };

/** `reclaimRun`'s options (D-8199). `displacing`: the claimant the operator is archiving or stopping and handing over
 *  from — rung 4 (the claimant is dead) is not asked of that one id. Absent on the reclaim door, which asks it always. */
export interface ReclaimOptions {
  readonly displacing?: string;
  /** Who is moving the programme, recorded on its `coordinator` event (programme lifecycle W1 review, S8). Absent: the
   *  reclaim door, whose caller is unattributed (`system`/`reclaim-door`). */
  readonly actor?: ProgrammeActor;
  /** The `coordinator` event's why; absent, the reclaim door's own sentence. */
  readonly why?: string;
  /** Programme lifecycle W2 review: run inside the move's transaction (`ReclaimMoveOpts.onMoved`), for the hand-over door's mail. */
  readonly onMoved?: ReclaimMoveOpts['onMoved'];
  /** Programme lifecycle W3 (spec §13): `ReclaimMoveOpts.party`, set by the hand-over door alone. */
  readonly party?: boolean;
  /** `ReclaimMoveOpts.rebindIncarnation`, set by the operator's hand-over door alone (D-TBD-coordinator-rebind-after-renewal):
   *  handed to the same session id, the binding takes the heir's measured uuid. The ungated reclaim door never sets it. */
  readonly rebindIncarnation?: boolean;
}

/** The reclaim door's own actor: an ungated door (D-282) whose caller carries no attribution, so the event says `unmeasured`
 *  and its why names the door. */
const RECLAIM_DOOR_ACTOR: ProgrammeActor = { kind: 'system', id: 'unmeasured' };
const reclaimDoorWhy = (from: string): string => `reclaimed through the reclaim door from ${from}, measured gone`;

/**
 * Hand a program's coordination to `to`, after PROVING the session holding it is
 * gone.
 *
 * THE ORDER IS THE GUARD, cheapest and most certain first:
 *   1. the run exists                    — else `unknown-run`;
 *   2. it names a claimant at all        — else `no-claimant`. `reconstruct` binds
 *      `claimedBy` to NULL because it cannot know who will resume, and `openRun`'s
 *      D-12 clause skips exactly those rows (store.ts:373-383); adopting one here
 *      would invent an owner for a row that never had one;
 *    • the CLAIMANT'S SHAPE (spec §2.3), deliberately UNNUMBERED like the heir rung
 *      below, so the cited numbers hold: a stored `claimedBy` that is not a registry
 *      id — else `bad-session` with `which: 'claimant'`. It runs before any read,
 *      because such an id is never measured and never composed. A row stored before
 *      `POST /api/runs` asked the predicate is the only way to reach it, and nothing
 *      is re-pointed;
 *   3. `to` is a session this box can SEE — else `unknown-session`, or
 *      `registry-unmeasurable` when the directory would not list, or
 *      `bad-session` (`which: 'heir'`) for an id `isRegistryId` refuses, which
 *      `readSessionRecord` answers before any listing (spec §2.3). Ahead of the
 *      ladder on purpose: handing a program to an id that does not exist strands
 *      it exactly as thoroughly as leaving it on a corpse, and one listing rules
 *      it out;
 *    • the HEIR PROJECT RUNG (D-5298, coordinator-first spec §6.4), unnumbered
 *      for the same reason, right after the heir rung below and inside the
 *      same `to !== from` branch: the heir's OWN registry project is measured
 *      and stamped. Since D-5523 (the operator's ruling of 2026-10-18) it is
 *      no longer compared with the run's project or the home: a coordinator
 *      may sit in any project. It still fails closed (a row recording no
 *      project is `project-mismatch`; an unreadable field is
 *      `registry-unmeasurable`) and costs one field read, before the tmux
 *      measurement. A cross-project heir is then held the programme's
 *      EXISTING children's next asks like any other claimant (D-5530:
 *      watch.ts `tryHold` compares no project; `parentOfSession` follows the
 *      move);
 *    • the HEIR RUNG, deliberately UNNUMBERED so rungs 4 and 5 keep the
 *      numbers this file's comments and its suite already cite: `to` is not
 *      the worker of somebody ELSE's open run — else `heir-is-a-worker`
 *      carrying `by`. It sits HERE and only inside `to !== from` (D-3011):
 *      after the existence read it would otherwise repeat, before the tmux
 *      measurement because it is synchronous and cheaper. Its three
 *      admissions are argued at the guard itself;
 *   4. the CURRENT claimant is dead      — else `claimant-alive` carrying the
 *      evidence sentence, or `registry-unmeasurable`;
 *   5. the commit, as ONE transaction the store owns.
 *
 * D-1136 — `to === from` SHORT-CIRCUITS PAST THE HEIR RUNG AND 4, BUT NOT PAST
 * 3, and where it sits is the decision rather than the arm itself. It must not be a refusal: an
 * operator re-typing the id the board already shows is asking for nothing, and a
 * refusal there teaches them the door is broken. Run at the ALIVENESS rung, as
 * here, it still pays for the destination's own registry read — so a typo that
 * happened to match the current claimant is still proved to exist — while no
 * longer refusing `claimant-alive` about the very session the operator named as
 * the winner. At the top of the ladder it would skip that read and answer `ok`
 * for an id nothing knows; below rung 4 it would refuse a living session for
 * holding its own program.
 *
 * The empty `runIds` that identity case returns is not synthesised here either —
 * `reclaimProgram`'s own `claimedBy != ?` selection answers it, so a program
 * whose sibling rows somehow name a DIFFERENT id still gets them rewritten and
 * reported. `runIds` is the rows that MOVED, never the program's rows, and a
 * caller reading its emptiness as failure is reading the wrong fact.
 *
 * ONE `now` FOR THE WHOLE CALL. `recordRunEvent`'s `at` became the caller's in
 * this same wave for exactly this: the commit writes one attribution row per
 * rewritten run for ONE operator act, and N `Date.now()` calls would put N moments
 * in the trail. The ladder reads the same clock, so the lifecycle freshness window
 * and the recorded moment cannot disagree by a scheduling gap.
 *
 * `causedBy` is not a parameter and never reaches this function: the store
 * hardcodes it at its own call site. This door is ungated (the D-282 family), so a
 * body-supplied attribution would be a self-declared one.
 */
export async function reclaimRun(
  deps: ReclaimRunDeps, runId: number, to: string, opts: ReclaimOptions = {},
): Promise<ReclaimOutcome> {
  const now = Date.now();
  const read = deps.coord.run(runId);
  if (!read.ok) return { ok: false, kind: 'run-unreadable', detail: read.detail };
  const run = read.run;
  if (run === null) return { ok: false, kind: 'unknown-run' };
  const from = run.claimedBy;
  if (from === null) return { ok: false, kind: 'no-claimant' };
  const ladder = await heirLadder(deps, from, to, opts, now);
  if (!ladder.ok) return ladder.refusal;
  const committed = deps.coord.reclaimProgram(runId, to, now, ladder.coordProject,
    { toUuid: ladder.toUuid, actor: opts.actor ?? RECLAIM_DOOR_ACTOR, why: opts.why ?? reclaimDoorWhy(from) });
  // Re-measured INSIDE the transaction, so these are not the answers rungs 1-2
  // already gave — they are what is still true at commit time, after the awaited
  // registry reads above have given the event loop somewhere to run.
  if (!committed.ok) return committed;
  return { ok: true, program: committed.program, runIds: committed.runIds,
    from: committed.from, to };
}

/**
 * Programme lifecycle W1 (spec §3's ladder keyed on the programme; W1 review): the same ladder for a programme `from` is
 * bound to and claims no run of, its binding the only thing to move (an archive or stop of an Open programme's
 * coordinator, before its first run). Rung 1 answers `unknown-programme`; rung 2 is the store's: `from` must still be the
 * bound coordinator (`no-claimant` otherwise). The hand-over door (W2) and the picks and filings (W4) call it too.
 */
export async function reclaimProgrammeTo(
  deps: ReclaimRunDeps, slug: string, from: string | null, to: string, opts: ReclaimOptions = {},
): Promise<ReclaimOutcome | { ok: false; kind: 'unknown-programme' }> {
  const now = Date.now();
  const ladder = await heirLadder(deps, from, to, opts, now);
  if (!ladder.ok) return ladder.refusal;
  const committed = deps.coord.reclaimProgramme(slug, from, to, now, ladder.coordProject,
    { toUuid: ladder.toUuid, actor: opts.actor ?? RECLAIM_DOOR_ACTOR, why: opts.why ?? reclaimDoorWhy(from ?? 'no coordinator'),
      ...(opts.onMoved === undefined ? {} : { onMoved: opts.onMoved }), ...(opts.party === true ? { party: true } : {}),
      ...(opts.rebindIncarnation === true ? { rebindIncarnation: true } : {}) });
  if (!committed.ok) return committed;
  return { ok: true, program: committed.program, runIds: committed.runIds, from: committed.from, to };
}

/** Programme lifecycle W2: the heir's rungs alone (its registry row, the Overlord-body rung, `heir-is-a-worker`, its measured
 *  project and uuid), for the start door naming a coordinator, where there is no claimant to measure. */
export async function measureHeir(deps: ReclaimRunDeps, to: string):
  Promise<{ ok: true; toUuid: string } | { ok: false; refusal: Extract<ReclaimOutcome, { ok: false }> }> {
  const r = await heirLadder(deps, null, to, {}, Date.now());
  return r.ok ? { ok: true, toUuid: r.toUuid } : r;
}

/** The ladder from the claimant's shape to rung 4, and the heir's two measurements the commit stamps: its project
 *  (`coordProject`) and its uuid, the incarnation the binding names (programme lifecycle W1 review, S3). */
async function heirLadder(
  deps: ReclaimRunDeps, from: string | null, to: string, opts: ReclaimOptions, now: number,
): Promise<{ ok: true; coordProject: string | null; toUuid: string } | { ok: false; refusal: Extract<ReclaimOutcome, { ok: false }> }> {
  const refused = (r: Extract<ReclaimOutcome, { ok: false }>) => ({ ok: false as const, refusal: r });
  // spec §2.3: the STORED claimant is asked the one predicate before any read.
  // The heir's own check is `readSessionRecord`'s `bad-id` below, inside the
  // incoming read, and the route head carries no copy that would mask it.
  // Answering this through `measureClaimant` instead would be a 502
  // `registry-unmeasurable` that no retry ever clears.
  if (from !== null && !isRegistryId(from)) {
    return refused({ ok: false, kind: 'bad-session', which: 'claimant',
      detail: 'the run\'s stored claimedBy is not a registry id, so it is never measured or composed: '
        + 'end the programme by abandoning each of its open runs through POST /api/runs/:id/abandon' });
  }
  const incoming = await readSessionRecord(deps.io, deps.cfg, to);
  switch (incoming.kind) {
    case 'found': break;
    case 'unlistable':
      return refused({ ok: false, kind: 'registry-unmeasurable',
        detail: 'the registry directory could not be listed, so the incoming coordinator could not be checked' });
    case 'absent': case 'unmeasurable': return refused({ ok: false, kind: 'unknown-session' });
    // Path identity (spec §2.3): the heir is gated HERE, by the read's own
    // `bad-id`, before any listing. The route head has no copy that would
    // mask this one. Nothing is re-pointed.
    case 'bad-id':
      return refused({ ok: false, kind: 'bad-session', which: 'heir', detail: 'claimedBy is not a registry id' });
    default: {
      const _x: never = incoming;
      return _x;
    }
  }
  // Overlord W1 other lanes (C48): the Overlord's body is never an heir. Right after rung 3 (the heir's row and shape)
  // and before the heir's worker rung, the project read and rung 4's measurement, so a refusal measures no pane.
  const heirLane = await decideOtherLane('runReclaim', to, deps.otherLaneReads);
  if (heirLane.kind === 'refuse') return refused({ ok: false, kind: heirLane.word, detail: heirLane.detail });
  let heirProject: string | null | undefined;
  if (to !== from) {
    // §12 / D-3011: a worker of SOMEBODY ELSE's open run may not inherit a
    // programme. INSIDE this branch, so an operator re-typing the id the board
    // already shows stays the no-op D-1136 made it; AFTER rung 3 (the heir's
    // row exists) and BEFORE rung 4 (the tmux measurement it would otherwise
    // pay for). Same read as `POST /api/runs`' rung (Task 9).
    //
    // THE ADMISSION, SAID AS THE PREDICATE SAYS IT: this reclaim goes through
    // only when EVERY open run that names the heir as worker is claimed by the
    // coordinator being replaced — or by the heir itself. One run claimed by a
    // THIRD coordinator refuses, whichever run is newest.
    //
    // That is what makes "no chain can form out of it" TRUE rather than
    // likely, and it is why the read is `openClaimantsOf` and not
    // `parentOfSession` (second fix round, D-3054). `parentOfSession` is `LIMIT 1`: it
    // answers about the heir's NEWEST open run and says nothing about the
    // others, so an heir that is X's live worker on run 100 and the dying
    // coordinator's on run 105 was ADMITTED — still bound to X, which is
    // exactly the chain §12 exists to prevent. `runs_by_session` is non-unique
    // and the coordinator protocol opens wave N+1 before closing wave N, so
    // "several open runs on one session" is protocol, not corruption.
    //
    // THREE admissions, not two, and the third is this door's own (D-3028).
    // `[]` — a session no open run names, a finished worker — is not a worker
    // at all and never reaches the refusal. `to` itself is a self-claimed run,
    // which the open door admits for the same reason (D-3012). And `from` is
    // the claimant being replaced: refusing that heir would refuse the most
    // likely successor in the one scenario this door exists for — the
    // programme's own live worker, sitting in the pane beside the corpse. What
    // that admission produces is a SELF-CLAIMED run, which `nestFleet` never
    // brackets (`r.claimedBy !== r.sessionId`, nestFleet.ts:132), so §12's
    // one-level rationale is untouched. An ownerless open run (`claimedBy`
    // NULL) is not in the list at all — D-3012's admission, made by the read.
    // Rung 4 below still refuses a `from` that measures alive, so none of this
    // can be used to take a programme off a living coordinator.
    //
    // `by` is the FIRST offender, and the list is newest-first, so the operator
    // is sent to the most recent binding rather than the oldest.
    const heirWorkerOf = deps.coord.bindingsOf(to).claimants().find((c) => c !== to && c !== from);
    if (heirWorkerOf !== undefined) {
      return refused({ ok: false, kind: 'heir-is-a-worker', by: heirWorkerOf });
    }
    // D-5298: the heir project rung (the ladder above), the project rule only —
    // this is an ungated operator door with no uuid to attribute (D-5388). Not
    // on the identity path: re-typing the current claimant changes no binding.
    // D-5523 (the operator's ruling of 2026-10-18, #601): a coordinator may sit
    // in ANY project, so the heir's project is MEASURED for the stamp and no
    // longer compared with the runs' or the home — which supersedes D-5388's
    // check against every open run of the programme. It still FAILS CLOSED:
    // an unreadable field is the transient 502 and a row recording no project
    // is refused, because the stamp below must be a measurement.
    const heir = await fieldMeasured(deps.io, deps.cfg.registryDir, to, 'project');
    if (!heir.ok && heir.reason === 'unreadable') {
      return refused({ ok: false, kind: 'registry-unmeasurable',
        detail: "the incoming coordinator's registry project could not be read — transient, not a fact about it" });
    }
    if (!heir.ok || heir.content === '') {
      return refused({ ok: false, kind: 'project-mismatch',
        detail: "the incoming coordinator's registry row records no project, so its project cannot be stamped" });
    }
    heirProject = heir.content;
    // D-8199: rung 4 is skipped for exactly the claimant the operator is putting down (`displacing`): the archive and
    // stop doors hand its programme over BEFORE they stop it, so it measures alive by construction, and the operator's
    // own choice of heir is the consent this rung otherwise demands a death for. Every other rung still runs.
    // Programme lifecycle W2: no claimant (`from` null, a programme with no binding) is a binding-only move, nothing to measure.
    const claimant = from === null || opts.displacing === from ? null : await measureClaimant(deps, from, now);
    if (claimant?.state === 'unmeasurable') {
      return refused({ ok: false, kind: 'registry-unmeasurable', detail: claimant.why });
    }
    if (claimant?.state === 'alive') {
      return refused({ ok: false, kind: 'claimant-alive', detail: claimant.why, by: from ?? '' });
    }
  }
  // D-2922. The heir's project, MEASURED — never `incoming.record.project`,
  // whose `project ?? id` collapsing default (`registry.ts`'s `buildRecord`)
  // would reach the stamp as if it were a measurement, and never
  // `sessionProject(to)`, which reads the runs table and so answers only for a
  // session that has been a WORKER. Exactly the read `POST /api/runs` makes for
  // the open-time stamp, at the other moment a coordinator is decided.
  //
  // An unreadable field, an absent field and a present but EMPTY field all
  // leave the stamp NULL: absence permits, a guess never heals, and a null
  // stamp places the row at home rather than on a card nobody proved.
  // ONE measurement: the heir rung's own read when it ran (a crossing of two
  // reads could disagree), else — the identity no-op — read here.
  if (heirProject === undefined) {
    const m = await fieldMeasured(deps.io, deps.cfg.registryDir, to, 'project');
    heirProject = m.ok && m.content !== '' ? m.content : null;
  }
  // The heir's uuid, MEASURED (W1 review, S3): the binding names an incarnation, so a uuid the read could not bring back is
  // doubt, refused as the transient it is, never a null binding. On the identity path the store keeps the binding's own.
  if (incoming.record.unmeasured.includes('uuid') || incoming.record.uuid === '') {
    return refused({ ok: false, kind: 'registry-unmeasurable',
      detail: "the incoming coordinator's registry uuid could not be read — transient, not a fact about it" });
  }
  return { ok: true, coordProject: heirProject, toUuid: incoming.record.uuid };
}

/** D-8199: what the operator chose for the open runs a session claims, when they archive or stop it. `release` leaves the
 *  chair to nobody; `handover` gives it to `heir`, a live coordinator. Read off the body by `claimsChoiceOf`
 *  (`archiveDoor.ts`). */
export type ClaimsChoice = { readonly kind: 'release' } | { readonly kind: 'handover'; readonly heir: string };

/** Why a move stopped, in words a sheet can show: a `ReclaimOutcome` refusal's kind with its evidence, or this door's own
 *  `heir-is-this-session`, `heir-not-live`, `claimant-changed` and `threw`. */
export interface ClaimsMoveRefusal { readonly kind: string; readonly detail?: string; readonly by?: string }

export type ClaimsMoveOutcome =
  | { readonly ok: true; readonly moved: readonly OpenSibling[];
      /** Programme lifecycle W1 (W1 review): the programme `from` was bound to with no open run of it claimed (an Open or
       *  Idle programme), whose binding and finished claims moved too; absent when there was none. */
      readonly bound?: string }
  | { readonly ok: false; readonly moved: readonly OpenSibling[]; readonly notMoved: readonly OpenSibling[];
      readonly refusal: ClaimsMoveRefusal };

const refusalOfReclaim = (r: Extract<ReclaimOutcome, { ok: false }> | { ok: false; kind: 'unknown-programme' }): ClaimsMoveRefusal => ({
  kind: r.kind,
  ...('detail' in r && r.detail !== undefined ? { detail: r.detail } : {}),
  ...('by' in r && r.by !== undefined ? { by: r.by } : {}),
});

/**
 * D-8199: is the named heir a LIVE coordinator? `null` when it is; else why not. The opposite direction from
 * `measureClaimant`'s: that ladder fails shut toward alive because it guards a displacement, while an heir must be
 * PROVED live — its pane up, or hibernated (asleep, woken by mail or ensure) — so a gone pane whose lifecycle reads
 * restarting or unsupervised is `heir-not-live`, and doubt (an unlisted registry, a row mid-write, tmux unasked) is
 * `registry-unmeasurable`. One registry read and one tmux ask, through `claimantFacts` and `readSession`.
 */
async function heirLiveness(
  deps: Pick<ReclaimDeps, 'io' | 'cfg' | 'tmux'>, heir: string, nowMs: number,
): Promise<ClaimsMoveRefusal | null> {
  const { facts, sv } = await claimantFacts(deps, heir, nowMs);
  const r = readSession(facts);
  switch (r.why) {
    case 'paneLive': case 'hibernated': return null;
    case 'rowAbsent': return { kind: 'unknown-session', detail: 'no registry row names that session' };
    case 'badId': return { kind: 'bad-session', detail: 'the heir is not a registry id' };
    case 'rowUnlistable': case 'rowUnassembled': case 'paneUnknown':
      return { kind: 'registry-unmeasurable',
        detail: r.why === 'paneUnknown' && sv !== null && sv.verdict === 'unknown' ? sv.detail : verdictOfFacts(heir, facts, sv).why };
    case 'lifecycleDead': case 'lifecycleAlive': case 'lifecycleDoubt':
      return { kind: CLAIMS_MOVE_REFUSALS.heirNotLive, detail: `its pane is gone (the lifecycle reads ${facts.lifecycle ?? 'nothing'})` };
    default: {
      const _x: never = r.why;
      return _x;
    }
  }
}

/**
 * D-8199: move the claims `from` holds on `claimed` (its open runs as claimant, read by the caller inside the coordination
 * serialiser, where this runs too) as the operator chose, one programme at a time and in the order the runs came, through
 * the one writer of the column, `CoordStore.reclaimProgram`, which journals a run event per row it rewrites. A RELEASE is
 * that writer with no heir (`release:<from>`). A HAND-OVER is `reclaimRun`'s whole ladder with rung 4 lifted for `from`
 * alone (`displacing`): the operator is putting `from` down, so it is alive by construction.
 *
 * The heir is proved before the first programme moves: never `from` itself, and live by `heirLiveness` (its pane up or
 * hibernated). A refusal at a later programme answers what already moved, so the caller can say so; nothing here ends a
 * run or stops a session.
 */
export async function moveClaims(
  deps: ReclaimRunDeps, from: string, choice: ClaimsChoice, claimed: readonly OpenSibling[],
): Promise<ClaimsMoveOutcome> {
  const refuse = (moved: readonly OpenSibling[], refusal: ClaimsMoveRefusal): ClaimsMoveOutcome =>
    ({ ok: false, moved, notMoved: claimed.filter((c) => !moved.includes(c)), refusal });
  const now = Date.now();
  // One move per programme: the writer rewrites a programme's every claimed row at once.
  const programmes = new Map<string, OpenSibling[]>();
  for (const run of claimed) programmes.set(run.program, [...(programmes.get(run.program) ?? []), run]);
  // Programme lifecycle W1 (D-8985; W1 review): the programme `from` is bound to moves with the choice even when it claims
  // no open run there (an Open or Idle programme), so an archived or stopped coordinator never keeps owning a programme
  // the operator chose to release or hand over.
  const own = deps.coord.programmeOf(from, null);
  const bound = own !== null && own.placeholder === null && !programmes.has(own.slug) ? own.slug : null;
  // The archive and stop doors are the operator's (session-gated when armed); the signed-in device is not carried here.
  const actor: ProgrammeActor = OPERATOR_UNMEASURED;
  if (choice.kind === 'handover') {
    if (choice.heir === from) return refuse([], { kind: CLAIMS_MOVE_REFUSALS.heirIsThisSession });
    // R11 rule 4 (W1 review, C6 and A4), asked BEFORE the first move so a hand-over never stops half way: one heir is given
    // at most one programme, and never while it owns another. A session holding runs in several programmes (a migration
    // conflict's party) is released, or each programme is handed over on its own.
    const all = [...programmes.keys(), ...(bound === null ? [] : [bound])];
    if (all.length > 1) {
      return refuse([], { kind: 'owns-another-programme', by: all[1]!,
        detail: `${from} holds the programmes ${all.join(', ')}, and one coordinator owns one programme: release them, or hand each over on its own` });
    }
    const heirOwns = deps.coord.programmeOf(choice.heir, null);
    if (heirOwns !== null && heirOwns.placeholder === null && heirOwns.slug !== all[0]) {
      return refuse([], { kind: 'owns-another-programme', by: heirOwns.slug });
    }
    const heir = await heirLiveness(deps, choice.heir, now);
    if (heir !== null) return refuse([], heir);
  }
  const moved: OpenSibling[] = [];
  const why = choice.kind === 'release' ? `released when the operator archived or stopped ${from}`
    : `handed over when the operator archived or stopped ${from}`;
  for (const runs of programmes.values()) {
    const first = runs[0]!;
    try {
      if (choice.kind === 'release') {
        // The serialiser holds every claim writer, so this read and the write below see one claimant — asked anyway, so
        // a release never leaves a chair somebody else holds.
        const read = deps.coord.run(first.id);
        const holder = read.ok ? read.run?.claimedBy ?? null : null;
        if (holder !== from) {
          return refuse(moved, read.ok ? { kind: CLAIMS_MOVE_REFUSALS.claimantChanged, ...(holder !== null ? { by: holder } : {}) }
            : { kind: 'run-unreadable', detail: read.detail });
        }
        const r = deps.coord.reclaimProgram(first.id, null, now, null, { actor, why });
        if (!r.ok) return refuse(moved, { kind: r.kind });
      } else {
        const r = await reclaimRun(deps, first.id, choice.heir, { displacing: from, actor, why });
        if (!r.ok) return refuse(moved, refusalOfReclaim(r));
      }
    } catch (e) {
      return refuse(moved, { kind: 'threw', detail: e instanceof Error ? e.message : String(e) });
    }
    moved.push(...runs);
  }
  if (bound !== null) {
    try {
      const r = choice.kind === 'release'
        ? deps.coord.reclaimProgramme(bound, from, null, now, null, { actor, why })
        : await reclaimProgrammeTo(deps, bound, from, choice.heir, { displacing: from, actor, why });
      if (!r.ok) return refuse(moved, refusalOfReclaim(r));
    } catch (e) {
      return refuse(moved, { kind: 'threw', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  return { ok: true, moved, ...(bound === null ? {} : { bound }) };
}
