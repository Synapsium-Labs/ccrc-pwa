/**
 * L3 adapter (declared): re-measures a done claim, reads and decides nothing about the world beyond that. It reads the
 * registry, the branch's ref files and, since landing order wave 4, the radar's `enabled` and `<id>.lineage` files,
 * all through the `FleetIO` port, and asks `ccd pr-state` through `RunCcd`. It imports no `node:*` module, so its
 * import block alone would not mark it as an adapter, but the I/O it makes is real. It also takes a runtime import of
 * `lineageRead.ts`, the reader of the radar's files, which is itself a declared L3 reader, and a file that depends on
 * an adapter is one.
 * The lineage DECISION is `lineage.ts`'s (pure, L1); this file reads, asks it, and re-reads the tip once after an accept.
 */
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import { boundRow, isFullLine, parsePrLines, phaseFor, type CcdPrLine } from '../prstate.js';
import { measuredIdentity, readRegistryMeasured, type SessionRecord } from '../registry.js';
import { readBranchTip } from './gitref.js';
import { decideLineage, lineageQualifies } from './lineage.js';
import { readLandingFacts } from './lineageRead.js';
import type { CcrcConfig } from '../config.js';
import type { FleetState } from '../fleetstate.js';
import type { FleetIO } from '../io.js';
import type { RunCcd } from './ports.js';
import { isPrPhase, isRegistryId, type DoneRejectCode, type PrPhase } from '../../../shared/api.js';

const SHA = /^[0-9a-f]{40}$/;

/** `measured.via` of a verdict that accepted a stale claim because the live tip is the claim plus clean merges of the
 *  base (landing order wave 4, `lineage.ts`'s `accept`). Spelled once: the advance reads it to answer `verifiedHead`. */
export const BASE_ONLY_MERGE = 'base-only-merge';

/** What a `worker_done` claims (mail kind `status`, subject `wave-done` —
 *  spec:127-129). Every field is UNTRUSTED input off an HTTP body, and the
 *  `PrPhase` annotation on `prPhase` is a TYPE, not a runtime guarantee: the
 *  route that builds this from JSON has no parse step named anywhere in the
 *  plan, so a body that omits the field, or spells it in a vocabulary an
 *  older/newer build used, arrives here as `undefined` or a bare string
 *  wearing this annotation. `verifyDone` validates both `prPhase` and
 *  `prNumber` itself, the same way it already validates `branchTip` and
 *  `handoffCommit` — `isPrPhase` is the only door (`shared/api.ts:396`). */
export interface DoneClaim {
  branchTip: string;
  prNumber: number | null;
  prPhase: PrPhase;
  handoffCommit: string;
}

export type DoneVerdict =
  | { ok: true; measured: { branchTip: string; prNumber: number | null; prPhase: PrPhase;
                            /** Present ONLY when the claim was accepted through the radar's lineage (landing order
                             *  wave 4): `branchTip` is then the LIVE tip, which is no longer the claim. */
                            via?: typeof BASE_ONLY_MERGE };
      /** The `pr-state` line this verdict measured — SERVER-INTERNAL, never
       *  serialised onto the wire (neither close route ever spreads `verdict`
       *  into a reply; both read `.code`/`.detail` off the `ok:false` arm
       *  only). Spec 2026-09-22 §5.7: the close reuses this line for
       *  its own child-spent redate instead of asking `pr-state` a second
       *  time inside the same mutex section — the same `CCD_ARGV.prStateSession`
       *  call and the same `parsePrLines`, so a second call would measure
       *  nothing this one has not already. */
      line: CcdPrLine }
  | { ok: false; code: DoneRejectCode; detail: string };

/** `verifyDone`'s two object parameters, named rather than inlined: the
 *  verb-gate scanner (`verb-gate.test.ts`) recognises an enclosing function by
 *  matching the WHOLE signature on the single line that carries the opening
 *  `{` (deliberately — see that file's own docstring on what the scan does
 *  and does not cover), and an inline multi-line object-type parameter pushes
 *  the `{` onto its own line, which the scanner then cannot resolve to this
 *  function at all — the call site would report `gated: false` regardless of
 *  the `ccdCan(` call two lines below it. Naming the types keeps the
 *  signature, params and return type on one line. */
export interface VerifyDoneDeps {
  io: FleetIO; cfg: CcrcConfig; runCcd: RunCcd; fleetState?: FleetState;
  /** The clock the lineage step ages the radar's files against; `Date.now` when absent. */
  now?: () => number;
}
/** `branch` here is a FALLBACK, not the measurement, and after Wave 3 §3.2 it
 *  is reached by EXACTLY ONE state: the live registry has no row for this
 *  session at all (retired, purged, or a narrowed drop `readRegistry` itself
 *  logs). The other three states this comment used to list are now refused
 *  above it rather than silently falling through — a failed directory listing
 *  and an unmeasurable identity were already refused `tip-unmeasurable`, and a
 *  found row whose own `.branch` is null is refused `branch-unmeasurable`.
 *  `DoneRun` reads field-for-field like the `runs` row it is usually built
 *  from (`RunRow`, `store.ts:40`) — but `runs.branch` is written exactly once,
 *  by `markDispatched` at dispatch time, and `FleetWatcher.sweepNames`
 *  (`watch.ts`) renames the registry's branch autonomously on the ordinary
 *  path (Wave 3 §3.1 stops it doing so DURING a claim, which is a narrowing,
 *  not a guarantee this column is fresh). Do not read this type as "the run's
 *  branch"; it is "the run's branch, if the live registry has nothing to say
 *  about this session at all" — and because `markDispatched` writes the column
 *  once and nothing updates it, every refusal produced from it says so in its
 *  own detail. */
export interface DoneRun {
  sessionId: string; project: string; branch: string;
  /** D-6096: the run was taken IN PLACE by its coordinator (`runs.inPlace`), so `branch` is the sibling worktree's branch,
   *  recorded at the bind, and the registry's branch for `sessionId` is the COORDINATOR's workspace, which this run did
   *  not touch. `resolveDoneBranch` then answers `branch` itself, never the registry's. Absent for every other run. */
  inPlace?: boolean;
}

/** A run row's `DoneRun`, the one place a caller builds it: the run's session, project and recorded branch, and the in-place
 *  flag only where it is set (so every other run's value is byte-identical to the literal each caller used to write). */
export const doneRunOf = (
  run: { sessionId: string; project: string; branch: string | null; inPlace?: boolean },
): DoneRun => ({ sessionId: run.sessionId, project: run.project, branch: run.branch ?? '',
  ...(run.inPlace === true ? { inPlace: true } : {}) });

/**
 * A PR phase that has gone BACKWARDS since the worker looked. Forward motion is
 * not a mismatch: a PR that merged after the worker reported it open is the run
 * succeeding, not a stale claim.
 *
 * `unchecked`/`unknown` are neither — they are FAILED READS (`shared/api.ts`'s
 * `PrReason` docstring makes that split explicit) and get their own code, so a
 * GitHub outage can never read as "the PR regressed" or, worse, as agreement.
 */
function prVerdict(claimed: PrPhase, measured: PrPhase): 'ok' | 'regressed' | 'unmeasurable' {
  if (measured === 'unknown' || measured === 'unchecked') return 'unmeasurable';
  if (measured === 'closed' && claimed !== 'closed') return 'regressed';
  if (claimed === 'merged' && measured !== 'merged') return 'regressed';
  if ((claimed === 'open' || claimed === 'draft') &&
      (measured === 'none' || measured === 'no-commits')) return 'regressed';
  return 'ok';
}

/** Appended to a refusal that names an in-place run's branch (the `provenance` slot), so the coordinator reads where the name
 *  came from: the bind, not a registry row. */
const IN_PLACE_PROVENANCE = ' — the in-place run\'s recorded branch';

/** `resolveDoneBranch`'s answer. `project` is the registry record's own `.project`, or `null` when the branch came from
 *  the run row (the registry has no row at all), which the lineage step does not trust. A record with no `.project`
 *  file reads as its id (`SessionRecord.project`), so it names no project of this run and does not qualify either. */
interface ResolvedBranch { ok: true; branch: string; provenance: string; project: string | null }

/** Which branch a run's done-claim is about — the registry's answer first, the
 *  frozen run-row column only when the registry has no row at all. EXTRACTED
 *  from `verifyDone` so `verifyReviewDone` re-measures through the identical
 *  read (design 2026-09-14 §5.3 — "the same gitref.ts read the work path
 *  uses"; D-2796). Every comment that was inline here moved with the code. */
export async function resolveDoneBranch(
  deps: VerifyDoneDeps, run: DoneRun,
): Promise<ResolvedBranch | { ok: false; code: DoneRejectCode; detail: string }> {
  // FIRST, and pure, so it stands before the read (spec §2.3). A session id
  // that is not a registry id is refused by `readRegistryMeasured`: listed,
  // never read, absent from `records`. Without this check `record` below would
  // be `undefined` and the frozen `run.branch` fallback would answer for it — a
  // done-claim settled on a ref nobody measured, and `verifyDone`'s `pr-state`
  // composed with an id ccd could read as a flag. Held, never a fact:
  // `tip-unmeasurable`. `verifyReviewDone` reaches here with the WORK run's id,
  // which the review run's own close gate never checks, so on that path this is
  // the only check.
  if (!isRegistryId(run.sessionId)) {
    return { ok: false, code: 'tip-unmeasurable',
      detail: 'the run\'s session id is not a registry id: it is refused, never read' };
  }
  // D-6096: an in-place run's work is on the sibling worktree's branch, recorded at the bind (`CoordStore.bindInPlace`) and
  // never renamed (`sweepNames` renames registry workspaces, and this branch belongs to none). The registry's row for the
  // session is the COORDINATOR's own workspace and says nothing about it, so the registry is not read at all.
  if (run.inPlace === true) {
    if (run.branch === '') {
      return { ok: false, code: 'branch-unmeasurable',
        detail: 'this in-place run records no branch, so there is nothing to re-measure' };
    }
    return { ok: true, branch: run.branch, provenance: IN_PLACE_PROVENANCE, project: null };
  }
  // [registry-refused:holds] the check at the top of this function holds a refused id before this read.
  const registryRead = await readRegistryMeasured(deps.io, deps.cfg);
  return doneBranchFrom(run, { listed: registryRead.listed, records: registryRead.listed ? registryRead.records : [] });
}

/** The pure part of `resolveDoneBranch` (collaboration 6.1 A, C11): the branch a run's done-claim is about, from the
 *  registry rows ALREADY read, so a caller that holds this tick's rows (the produced lane) makes no read of its own. It
 *  answers what `resolveDoneBranch` answers after its read; the in-place answer stays there, ahead of any read, and a
 *  run with a worker subject is never in place. A session id that is not a registry id is refused here too, first,
 *  for a caller that did not pass through `resolveDoneBranch`'s own check. Every comment that was inline there moved
 *  with the code. */
export function doneBranchFrom(
  run: DoneRun, read: { listed: boolean; records: readonly SessionRecord[] },
): ResolvedBranch | { ok: false; code: DoneRejectCode; detail: string } {
  if (!isRegistryId(run.sessionId)) {
    return { ok: false, code: 'tip-unmeasurable',
      detail: 'the run\'s session id is not a registry id: it is refused, never read' };
  }
  // The registry's branch, not `run.branch` — see `DoneRun`'s docstring for
  // why the DB column cannot be trusted here. `record` is undefined on ONE
  // state after Wave 3 §3.2: the registry genuinely no longer carries a row
  // for this session (retired, purged; also a NARROWED drop, `registry.ts`'s
  // own `buildRecord` docstring — a triple member neither readable nor
  // listed, or measured-empty; both permanent, both logged there). The state
  // this comment used to list beside it — the row IS found and its own
  // `.branch` reads null — no longer reaches the fallback at all; the `??`
  // that let it through is now the explicit split below, and it REFUSES.
  // The other two gaps an earlier version confessed to — the whole-registry
  // listing failing outright (`io.readdir` -> null), and this session's row
  // being LISTED but its identity unmeasurable — were closed before this wave
  // and are refused `tip-unmeasurable` immediately below. A `worker_done`
  // this refuses is replayed and re-verified on the next sweep the same as
  // any other refusal (spec:174-177, D-10).
  if (!read.listed) {
    return { ok: false, code: 'tip-unmeasurable',
      detail: 'the registry directory could not be listed — transient, not a fact about this run' };
  }
  const record = read.records.find((r) => r.id === run.sessionId);
  if (record !== undefined && measuredIdentity(record) === null) {
    return { ok: false, code: 'tip-unmeasurable',
      detail: `registry row for ${run.sessionId} is listed but its identity could not be measured — ` +
        'transient, not a fact about this run\'s branch' };
  }
  // WAVE 3 §3.2. The `??` this replaces collapsed two states the caller and
  // the coordinator handle differently — no overloaded null at a seam:
  //
  //  1. NO RECORD AT ALL (retired, purged, or a narrowed drop). `run.branch`
  //     is the only name left and it is worth using — but it is a column
  //     `markDispatched` wrote once at dispatch time and NOTHING ever
  //     updates, so any refusal it produces must say where it came from.
  //     Otherwise a coordinator reads "no readable ref for ws/quiet-mesa" and
  //     goes looking for a branch that was renamed hours ago.
  //  2. RECORD PRESENT, its own `.branch` null. The record DECLINED to name a
  //     branch; guessing with the frozen column is exactly the move that
  //     turns a transient registry read failure into a permanent
  //     `tip-unmeasurable` on a ref that will never exist. Refuse instead,
  //     and let the ordinary replay re-measure (spec:174-177, D-10).
  //
  // `branchEvidence` (registry.ts) is what lets case 2's detail be TRUE rather
  // than merely typed: a listed-but-unreadable `.branch` is transient, a
  // genuinely absent one is not, an EMPTY one is a half-written field, and one
  // sentence covering all three would be a lie about two of them.
  //
  // The empty rung arrived a wave later than the other two (review finding).
  // `listedField` trims, so a zero-byte `.branch` used to read as `branch: ''`,
  // sail past the null check below, and be handed to `readBranchTip` as a
  // branch NAME — the refusal a coordinator then read was `tip-unmeasurable`
  // with an empty name in it ("no readable ref for  under demo"), which points
  // at the wrong half of the system. `registry.ts` now normalises it to null
  // at the read, so it arrives here as case 2 and refuses with its own reason.
  let branch: string;
  let branchFromRunRow = false;
  if (record === undefined) {
    branch = run.branch;
    branchFromRunRow = true;
  } else if (record.branch === null) {
    // Frozen-column caveat repeated in the two PERMANENT sentences and not in
    // the transient one: for `unreadable` the answer is "come back and ask
    // again", and telling a coordinator about the run row there would invite a
    // repair it does not need.
    const frozen = 'there is nothing to re-measure, and the run row\'s own branch column was ' +
      'frozen at dispatch time';
    return { ok: false, code: 'branch-unmeasurable',
      detail: record.branchEvidence === 'unreadable'
        ? `the registry lists ${run.sessionId}.branch but its bytes did not come back — ` +
          'transient, not a fact about this run'
        : record.branchEvidence === 'empty'
          ? `the registry's ${run.sessionId}.branch file is empty — a truncated or zero-byte ` +
            `write, not a branch name, so re-reading it will not help: ${frozen}`
          : `the registry row for ${run.sessionId} names no branch at all — ${frozen}` };
  } else {
    branch = record.branch;
  }
  /** Appended to every refusal the CALLER makes that NAMES `branch` — the word
   *  was "below" while this block lived inside `verifyDone`, and the refusals
   *  it describes are now one function away — and only when the name came from
   *  the frozen run row. Empty on the ordinary path, so the coordinator is
   *  never told its measurement is stale when it is not. */
  const provenance = branchFromRunRow ? ' — from the run row, which predates any rename' : '';
  return { ok: true, branch, provenance, project: record === undefined ? null : record.project };
}

/** What the lineage step answered for a claim whose branch is no longer where it said. */
type StaleSettled =
  /** Today's refusal, in the caller's own words, its detail extended by ` (<detail>)` when one is given. */
  | { kind: 'today'; detail?: string }
  | { kind: 'unmeasured'; detail: string }
  /** The live tip read again, after an accept, is another sha. */
  | { kind: 'moved' }
  /** The live tip read again, after an accept, could not be read. Today's `tip-unmeasurable`, never folded into `moved`. */
  | { kind: 'noref' }
  | { kind: 'accept' };

/** The detail of a `moved` answer, for both verifiers. */
const MOVED_DETAIL = 'the tip moved between reads';

/**
 * THE LINEAGE STEP (landing order wave 4, spec §5.4), shared by both verifiers at the one place each answers
 * `stale-tip` / `stale-review` today. `liveTip` is the branch's tip as `readBranchTip` read it; `claimTip` the one the
 * worker (or the reviewer) named. In a project the operator opted in, a claim that the radar's lineage proves is the
 * live tip minus clean merges of the base is ACCEPTED, and then the tip is read ONCE MORE by the same reader (a full
 * ref name, loose file then `packed-refs`, never git's name lookup, so a tag named like a branch cannot answer):
 * the lineage file and the first read are evidence about one moment, and the second read is what binds the accepted tip
 * to the moment of the verdict. The decision is `lineage.ts`'s (pure); this function reads and re-reads.
 *
 * `lineageQualifies` (`lineage.ts`) is the probe's own predicate (D-7105): a registry record naming this run's project,
 * on a `ws/` branch. A row the radar never measures gets today's refusal, never a wait for a file that cannot come. Nothing
 * here reads before `resolveDoneBranch`'s `isRegistryId` check has passed, and `readBranchTip` has already guarded the
 * project and the branch as path segments; the id is checked once more because it names a file below.
 */
async function settleStaleTip(
  deps: VerifyDoneDeps, work: DoneRun, resolved: ResolvedBranch, claimTip: string, liveTip: string,
): Promise<StaleSettled> {
  const { branch, project } = resolved;
  if (!isRegistryId(work.sessionId)) return { kind: 'today' };
  const facts = await readLandingFacts(
    deps.io, deps.cfg.registryDir, work.project, work.sessionId, branch, (deps.now ?? Date.now)());
  const decision = decideLineage({
    claim: claimTip, live: liveTip, ...facts,
    qualifies: lineageQualifies(project, work.project, branch),
  });
  if (decision.answer === 'today') return decision.detail === undefined ? { kind: 'today' } : { kind: 'today', detail: decision.detail };
  if (decision.answer === 'unmeasured') return { kind: 'unmeasured', detail: decision.detail };
  const again = await readBranchTip(deps.io, deps.cfg.projectsRoot, work.project, branch);
  if (again === null) return { kind: 'noref' };
  return again === liveTip ? { kind: 'accept' } : { kind: 'moved' };
}

/** A refusal's detail with the lineage step's own word appended, when it gave one. */
const withLineageDetail = (today: string, s: Extract<StaleSettled, { kind: 'today' }>): string =>
  s.detail === undefined ? today : `${today} (${s.detail})`;

type PrLineRead = { ok: true; line: CcdPrLine } | { ok: false; code: DoneRejectCode; detail: string };

/**
 * D-6096 (review 2993 F1): a `pr-state --project` line rebound to an in-place run's sibling branch, on the sibling TIP
 * just read, never on ccd's `ours`. ccd sets `ours` per line by reachability from THAT line's registered session tip, and
 * the sibling branch is no session's workspace, so on real output every line reads it false. Here a row is bound when it
 * is the repo's own (not cross-repository), on the line's base, its head the recorded branch and its head commit the tip
 * that was measured; every other row is unbound. `phaseFor`, `closePrFactsOf` and `mergedFactsOf` then read the line as
 * they read any other, so an open, draft or merged sibling PR binds, a closed one regresses an open claim, and the close
 * records the PR for `landOnClose`. `ahead` is unmeasured: no registry row counts that branch. Pure.
 */
export function siblingPrLine(line: CcdPrLine, branch: string, tip: string): CcdPrLine {
  const rows = line.rows.map((r) => ({ ...r, ours: r.isCrossRepository === false && r.baseRefName === line.baseShort
    && r.headRefName === branch && r.headRefOid === tip }));
  return { ...line, rows, branch, tip, ahead: null };
}

/** The PR read of an in-place run (D-6096): the project form carries the repo's PR rows on every line, and each line is
 *  rebound to the sibling branch on its measured tip (`siblingPrLine`). The line taken is the first that binds a row,
 *  else the first full line, which then reads `none`. */
async function inPlacePrLine(deps: VerifyDoneDeps, project: string, branch: string, tip: string): Promise<PrLineRead> {
  const argv = CCD_ARGV.prStateProject(project);
  if (!ccdCan(deps.fleetState, 'prStateProject')) {
    return { ok: false, code: 'pr-unmeasurable', detail: 'the fleet host cannot answer pr-state' };
  }
  const res = await deps.runCcd(argv);
  if (!res.ok) return { ok: false, code: 'pr-unmeasurable', detail: res.stderr.trim() };
  const lines = parsePrLines(res.stdout).filter(isFullLine).map((l) => siblingPrLine(l, branch, tip));
  const bound = lines.find((l) => boundRow(l.rows, l.baseShort, branch) !== null) ?? lines[0];
  if (!bound) return { ok: false, code: 'pr-unmeasurable', detail: 'pr-state answered no full line for the project' };
  return { ok: true, line: bound };
}

/**
 * Re-measure a done claim. THE RUN IS NOT TOUCHED HERE — this answers, and the
 * route decides; a verifier that also advanced would be a verifier nobody can
 * call twice.
 *
 * WHAT IS RE-MEASURED, AND WHAT IS NOT (deviation D-2, stated here because this
 * is where a future reader will look for the guarantee):
 *  - `branchTip` — measured, from git's own ref files (`gitref.ts`), against
 *    the branch the LIVE REGISTRY names for this session, not `run.branch`
 *    (see `DoneRun`'s own docstring — `run.branch` is a stale DB column on the
 *    ordinary path, once `sweepNames` has renamed the workspace). A claim that
 *    is not the live tip is `stale-tip` — except in a project the operator
 *    opted in to the radar's lineage, where `settleStaleTip` may ACCEPT it
 *    (the live tip is the claim plus clean merges of the base alone) or answer
 *    `lineage-unmeasured` (the radar has not measured the live tip yet). On an
 *    accept `measured.branchTip` is the LIVE tip, the head every later step
 *    binds, and `measured.via` says how.
 *  - `prNumber`/`prPhase` — measured, through `ccd pr-state --session`, the
 *    same verb and the same parser the PR lane already uses. Never `gh`: there
 *    is no `gh` key in the agent's whitelist and there must not be one
 *    (`agent/src/whitelist.ts:309-316`).
 *  - `handoffCommit` — CORRESPONDENCE ONLY. The server cannot read a commit
 *    object (no git, and `FleetIO` reads bytes), so it cannot tell whether the
 *    commit edits `docs/superpowers/programs/<slug>.md`. What it CAN prove is
 *    that the worker's own two facts agree and that the tip is real. Whether
 *    the commit is a real handoff is the coordinator's ordinary review of the
 *    diff — spec:246-252, "briefs are written prose reviewed like code". Do
 *    not let a later reader mistake this token for the stronger claim.
 *
 * The `ok:true` verdict also carries the measured `pr-state` `line` itself
 * (spec §5.7) — not a new measurement, the SAME `CCD_ARGV.prStateSession`
 * row this function already read to answer `prNumber`/`prPhase`. It exists so
 * the close's own child-spent redate can reuse it instead of asking
 * `pr-state` again inside the same mutex section; it is never put on the wire.
 *
 * The claim is UNTRUSTED (`DoneClaim`'s own docstring): `branchTip` and
 * `handoffCommit` are validated below by the same `SHA` regex; `prPhase` and
 * `prNumber` are validated the same way, through `isPrPhase` and a `typeof`
 * check, before either fact is re-measured — never trusted off the wire on
 * the strength of a TypeScript annotation the route's JSON parse cannot
 * enforce.
 */
export async function verifyDone(deps: VerifyDoneDeps, run: DoneRun, claim: DoneClaim): Promise<DoneVerdict> {
  // Cheapest first, and it is also the one that needs no I/O: a claim whose own
  // two facts disagree is rejected before the fleet is touched at all.
  if (!SHA.test(claim.handoffCommit) || !SHA.test(claim.branchTip) ||
      claim.handoffCommit !== claim.branchTip) {
    return { ok: false, code: 'no-handoff-commit',
      detail: 'handoffCommit must be the 40-hex sha this same claim reports as branchTip' };
  }
  // Still cheap, still no I/O: `prPhase`/`prNumber` are typed but never
  // parsed anywhere between the HTTP body and here (no route exists yet in
  // this PR, and Task 9's plan never names a parse step) — an omitted or
  // out-of-vocabulary `prPhase`, or a non-number `prNumber`, must be refused
  // here rather than fall through `prVerdict` unmatched and read as `ok`.
  if (!isPrPhase(claim.prPhase) || (claim.prNumber !== null && typeof claim.prNumber !== 'number')) {
    return { ok: false, code: 'pr-unmeasurable',
      detail: 'prPhase must be a recognised PrPhase and prNumber must be a number or null' };
  }

  const resolved = await resolveDoneBranch(deps, run);
  if (!resolved.ok) return resolved;
  const { branch, provenance } = resolved;

  const tip = await readBranchTip(deps.io, deps.cfg.projectsRoot, run.project, branch);
  if (tip === null) {
    return { ok: false, code: 'tip-unmeasurable',
      detail: `no readable ref for ${branch} under ${run.project}${provenance}` };
  }
  let via: typeof BASE_ONLY_MERGE | undefined;
  if (tip !== claim.branchTip) {
    const settled = await settleStaleTip(deps, run, resolved, claim.branchTip, tip);
    if (settled.kind === 'accept') {
      via = BASE_ONLY_MERGE;
    } else if (settled.kind === 'unmeasured') {
      return { ok: false, code: 'lineage-unmeasured', detail: settled.detail };
    } else if (settled.kind === 'moved') {
      return { ok: false, code: 'stale-tip', detail: MOVED_DETAIL };
    } else if (settled.kind === 'noref') {
      return { ok: false, code: 'tip-unmeasurable', detail: `no readable ref for ${branch} under ${run.project}${provenance}` };
    } else {
      // F5 (build4 dogfood): a stale-tip that NEVER MOVES no matter how many
      // times the same claim is resubmitted is the signature of a brief that
      // told the worker to commit on a separate feature branch instead of this
      // workspace's own — the fingerprint re-measures `branch` (this run's
      // WORKSPACE branch), never a branch the brief merely mentioned, so real,
      // reviewed work sitting on the wrong branch reads exactly like a stale
      // claim forever. Naming that here (not a behaviour change — the code and
      // the refusal are unchanged) is one line a future coordinator can read
      // without having lived through the dogfood that found it.
      return { ok: false, code: 'stale-tip',
        detail: withLineageDetail(`${branch}${provenance} is at ${tip}, the claim says ${claim.branchTip} — if the worker committed ` +
          'on a DIFFERENT branch than this workspace\'s own, that is the almost-certain cause: the brief ' +
          'must instruct the worker to commit on its workspace branch, never a separate feature branch', settled) };
    }
  }

  // D-6096: an in-place run's PR is the sibling branch's, never the claimant coordinator's own workspace PR, which
  // `pr-state --session` would read. The project form answers the repo's PR rows, and the recorded branch is bound to one.
  let line: CcdPrLine;
  if (run.inPlace === true) {
    const read = await inPlacePrLine(deps, run.project, branch, tip);
    if (!read.ok) return read;
    line = read.line;
  } else {
    const argv = CCD_ARGV.prStateSession(run.sessionId);
    if (!ccdCan(deps.fleetState, 'prStateSession')) {
      return { ok: false, code: 'pr-unmeasurable', detail: 'the fleet host cannot answer pr-state' };
    }
    const res = await deps.runCcd(argv);
    if (!res.ok) return { ok: false, code: 'pr-unmeasurable', detail: res.stderr.trim() };
    const full = parsePrLines(res.stdout).find(isFullLine);
    if (!full) return { ok: false, code: 'pr-unmeasurable', detail: 'pr-state answered no full line' };
    line = full;
  }
  const measured = phaseFor(line);

  const verdict = prVerdict(claim.prPhase, measured.phase);
  if (verdict === 'unmeasurable') {
    return { ok: false, code: 'pr-unmeasurable', detail: `pr-state answered ${measured.phase}` };
  }
  if (verdict === 'regressed') {
    return { ok: false, code: 'pr-regressed',
      detail: `the claim says ${claim.prPhase}, the PR is ${measured.phase}` };
  }
  if (claim.prNumber !== null && measured.number !== null && claim.prNumber !== measured.number) {
    return { ok: false, code: 'pr-regressed',
      detail: `the claim names PR #${claim.prNumber}, the branch is bound to #${measured.number}` };
  }
  return { ok: true, measured: { branchTip: tip, prNumber: measured.number, prPhase: measured.phase,
    ...(via === undefined ? {} : { via }) }, line };
}

/** A review run's done-claim (design 2026-09-14 §5.3): the tip the reviewer
 *  READ, and where it wrote what it found. Shape-checked by `closeReviewRun`
 *  before this module sees it; re-validated here all the same. */
export interface ReviewClaim { reviewedTip: string; report: string }

export type ReviewVerdict =
  | { ok: true; measured: { tip: string; via?: typeof BASE_ONLY_MERGE } }
  | { ok: false; code: DoneRejectCode; detail: string };

/**
 * The parent's "never believe a done claim" (D-6) applied to a new kind of
 * claim: the reviewer says "I read T", and the server confirms T is still
 * what there is to read, and that the report it names can be opened. No PR
 * check, no `.prhistory` — a review run has neither. `work` is the REVIEWED
 * run (its session, project and frozen branch), never the review run's own.
 *
 * `statMeasured`, never `stat`: the convenience read folds absent and
 * unreadable into one `null` (`io.ts`), and those are two conditions a
 * reviewer handles differently — a path it typo'd versus a mode bit or a
 * mount that went away. The detail names which, so the refusal is actionable
 * rather than merely negative.
 */
export async function verifyReviewDone(
  deps: VerifyDoneDeps, work: DoneRun, claim: ReviewClaim,
): Promise<ReviewVerdict> {
  // Defence only: closeReviewRun refuses a malformed reviewedTip as bad-request before this runs.
  if (!SHA.test(claim.reviewedTip)) {
    return { ok: false, code: 'stale-review', detail: 'reviewedTip must be a 40-hex sha' };
  }
  const resolved = await resolveDoneBranch(deps, work);
  if (!resolved.ok) return resolved;
  const { branch, provenance } = resolved;
  const tip = await readBranchTip(deps.io, deps.cfg.projectsRoot, work.project, branch);
  const noRef = (): ReviewVerdict => ({ ok: false, code: 'tip-unmeasurable',
    detail: `no readable ref for ${branch} under ${work.project}${provenance} — the reviewed run may have been abandoned` });
  if (tip === null) return noRef();
  let via: typeof BASE_ONLY_MERGE | undefined;
  if (tip !== claim.reviewedTip) {
    // A review of any commit of an accepted chain stands (D-7108): each step after it is a proven clean base merge.
    const settled = await settleStaleTip(deps, work, resolved, claim.reviewedTip, tip);
    if (settled.kind === 'accept') {
      via = BASE_ONLY_MERGE;
    } else if (settled.kind === 'unmeasured') {
      return { ok: false, code: 'lineage-unmeasured', detail: settled.detail };
    } else if (settled.kind === 'moved') {
      return { ok: false, code: 'stale-review', detail: MOVED_DETAIL };
    } else if (settled.kind === 'noref') {
      return noRef();
    } else {
      return { ok: false, code: 'stale-review',
        detail: withLineageDetail(`${branch}${provenance} is at ${tip}, the report describes ${claim.reviewedTip} — the worker ` +
          'pushed after wave-done, or the report is about an older tip; open a fresh review run against the live tip', settled) };
    }
  }
  const st = await deps.io.statMeasured(claim.report);
  if (!st.ok) {
    return { ok: false, code: 'report-unreadable',
      detail: `${claim.report}: ${st.reason === 'absent' ? 'no such file' : `could not be read (${st.reason})`}` };
  }
  return { ok: true, measured: via === undefined ? { tip } : { tip, via } };
}
