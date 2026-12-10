import type { PrChecks, PrReason, PrState, PrView, ProjectRepoWire, TaskItem } from '../../shared/api.js';
import { isPrReason, UNCHECKED_PR } from '../../shared/api.js';
import type { CcdResult } from './coord/ports.js';
import { ccdEnding } from './lifecycle.js';
import { isHead40 } from '../../shared/landing.js';
import type { LinkingMode } from '../../shared/linking.js';
import { ticketRefOfBranch, trackerIdsIn, withoutTrackerIds } from './linking/policy.js';

/** One row of `gh pr list --json …`, as `ccd pr-state` re-emits it — plus the
 *  `ours` annotation ccd computed on the box (proof 0: the PR's head commit
 *  exists locally AND is reachable from our branch tip). */
export interface CcdPrRow {
  number?: number; state?: string; headRefName?: string; headRefOid?: string;
  baseRefName?: string; isCrossRepository?: boolean; mergedAt?: string | null;
  mergeCommit?: { oid?: string } | null; url?: string; title?: string;
  isDraft?: boolean; statusCheckRollup?: unknown; ours?: boolean;
  /** gh's own ISO-8601 creation time, passed through unchanged. Absent from
   *  every row an older ccd emits (it never asked for the field), which the
   *  one reader, `childSpent`'s incarnation placement, reads as UNDATED —
   *  never as old and never as new (child-reclamation spec §5.3). */
  createdAt?: string;
  /** gh's own labels and close time, passed through unchanged. Neither is read
   *  here: the label is read on the box, into `landedInTrain` below. */
  labels?: unknown; closedAt?: string | null;
  /** ccd's annotation, beside `ours`: a merge train PROVABLY landed this PR's
   *  work and closed it — GitHub says CLOSED, the PR carries the deployment's
   *  train label (ccd's `CCD_LANDED_LABEL`, default `landed-in-train`), AND the
   *  train record proves it: the train PR is MERGED and its train record (the
   *  `ccrc-train v1` block or the train tool's `train-members` block, D-9111)
   *  lists this PR at exactly its head sha (D-7362). The label alone is
   *  never enough. The fleet box is the one reader of the label and the record,
   *  so this side never names either. Absent on a row from an older ccd, which
   *  reads as not landed. */
  landedInTrain?: boolean;
  /** ccd's other half of the same judgement: CLOSED with the train label and NOT proven by the train record, so
   *  `closed` with reason `train-unproven`, never merged. Absent on a row from an older ccd. */
  trainUnproven?: boolean;
  /** The third answer (D-7378): CLOSED with the train label and the train record NOT READ (no budget, a timeout,
   *  GitHub unreachable), so `unknown` with reason `train-unread` — unmeasured, never closed. */
  trainUnread?: boolean;
}

export interface CcdPrLine {
  id: string; project: string; repo: string; branch: string; base: string; baseShort: string;
  /** Every one of these three is NULLABLE, and null means UNMEASURED — never
   *  zero, never "". `tip` is null when the branch the registry names no longer
   *  resolves in `$main` (a hand rename or delete, which deviation 7 calls
   *  ordinary); `ahead` is null whenever `tip` is, because there is nothing to
   *  count from; `dirty` is null when the worktree could not be corroborated as
   *  this workspace's or its tree could not be read. Deviation 10. A consumer
   *  that treats any of them as 0 is asserting a clean, level, resolvable
   *  workspace it never looked at. */
  tip: string | null; ahead: number | null; dirty: number | null;
  /** True when ccd's SECOND gh call — the check rollup, which cannot ride the
   *  100-PR row window — did not answer, so no row on this line carries a
   *  `statusCheckRollup` and their absence proves nothing. Absent on a line
   *  from an older ccd, which is the honest tolerant reading: that build
   *  fetched the rollup in-band, so a missing key really did mean "no checks".
   *  Read by `phaseFor` and nothing else. */
  checksUnmeasured?: boolean;
  /** The merge-queue word ccd's THIRD `--project` call stamps (landing-order
   *  wave 2, `_pr_queue_stamp`), and the ISO time of the last queue act beside
   *  it. RAW on purpose — `unknown`, never the union: `parsePrLines` casts a
   *  full line straight through, so the one place these become typed is
   *  `queueFor` below, their ONE reader. Absent on a `--session` line and on
   *  every line from an older ccd. */
  queue?: unknown;
  queueAt?: unknown;
  /** Present only for a project whose origin is ccd's own local bare repository (`project-add --empty`, D-8193), which has
   *  no pull request and so no rows. `landed` is ccd's proof that the origin's base holds the branch's tip and the branch
   *  has a commit of its own, its `local_landed`: the work landed, which `phaseFor` reads as merged. Absent on every other
   *  line and on a line from an older ccd, which never answered such a project a full line. */
  localOrigin?: { landed?: unknown };
  commits: { sha: string; subject: string; body: string }[];
  template: string | null; rows: CcdPrRow[];
  phase: PrState['phase']; number: number | null; checkedAt: number;
  /** ccd's own account of why its `phase` is what it is. `null` for every phase
   *  but the gh-said-MERGED-with-a-failed-conjunct one, where ccd writes
   *  `merge-unproven` — and `phaseFor` recomputes the identical token, which is
   *  what the agreement test pins. Not `null`-typed: a read that never got as
   *  far as the predicate emits one of the two FAILURE shapes below, not a
   *  full line. */
  reason: PrState['reason'];
}

/** A WHOLE-REPO failure: `_gh_repo_slug` or `_gh_pr_list` could not answer, so
 *  nothing is known about any session of that project. It carries no `id`
 *  precisely because it speaks for all of them, and that is what the sweep's
 *  per-project backoff keys off. */
export interface CcdPrFailure { phase: 'unknown'; reason: PrState['reason'] }

/** A PER-SESSION failure: this one workspace's registry is incomplete (no
 *  `branch`), while its siblings are fine. It carries an `id` so it can be
 *  attributed, and it must NEVER be mistaken for either of the other two
 *  shapes — as a whole-repo failure it would back the project off and grey
 *  seven innocent siblings; as a full line it would reach `phaseFor` with no
 *  `rows` and throw. */
export interface CcdPrSessionFailure { id: string; phase: 'unknown'; reason: PrState['reason'] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Integration finding 7: this was the third of four copies of the reason
 *  vocabulary — a `new Set([...nine string literals])` that, being a
 *  `Set<string>`, accepted a typo and stayed one short when the union grew. It
 *  is `isPrReason` now, over `PR_REASONS`, which is derived from `PrReason`
 *  itself. The `'error'` fallback is unchanged and is the right one HERE and
 *  not in the reviver: this reads ccd's own output on this box, where an
 *  unrecognised token means the two builds disagree about the vocabulary,
 *  which is a failed read; the reviver reads a snapshot an OLDER build wrote,
 *  where it means "a member that build did not have" and null is the honest
 *  answer. */
const asReason = (v: unknown): PrReason => (isPrReason(v) ? v : 'error');

/**
 * Which of the three shapes this is. The discriminator is `rows`, NOT `id`: a
 * full line always has the array, and neither failure shape ever does.
 * Discriminating on `id` was the original design and is wrong now that
 * `_pr_state_one` names the session in its failure object — `phaseFor` would
 * call `boundRow(undefined, …)` and throw inside a `void`-dispatched sweep,
 * which loses the sweep for every project after it.
 */
export const isFullLine = (
  v: CcdPrLine | CcdPrFailure | CcdPrSessionFailure,
): v is CcdPrLine => Array.isArray((v as CcdPrLine).rows);

/** D-8405: the texts of a full line the team link reads for ticket ids: the workspace's branch, each commit's subject and
 *  body, and each pull request row's title and head branch. A field of the wrong type is skipped (rows are cast through
 *  from ccd's output). Pull request bodies are not here: the sweep's rows do not carry them. */
export function ticketTexts(line: CcdPrLine): string[] {
  const out: string[] = [];
  const add = (v: unknown): void => { if (typeof v === 'string' && v !== '') out.push(v); };
  add(line.branch);
  for (const c of Array.isArray(line.commits) ? line.commits : []) { add(c?.subject); add(c?.body); }
  for (const r of line.rows) { add(r?.title); add(r?.headRefName); }
  return out;
}

/**
 * `ccd pr-state` output → one entry per line. **Every line is parsed inside
 * its own try/catch**: `FleetWatcher.tick()` is invoked as `void this.tick()`,
 * so an uncaught parse throw on truncated stdout would take the process down,
 * and a half-written line is a routine event when the far side is killed at a
 * timeout.
 */
export function parsePrLines(stdout: string): (CcdPrLine | CcdPrFailure | CcdPrSessionFailure)[] {
  const out: (CcdPrLine | CcdPrFailure | CcdPrSessionFailure)[] = [];
  for (const raw of stdout.split('\n')) {
    const text = raw.trim();
    if (text === '') continue;
    try {
      const v: unknown = JSON.parse(text);
      if (!isRecord(v)) continue;
      // `rows` first, `id` second — three shapes, and the id-carrying failure
      // is a real one, not a malformed line.
      if (Array.isArray(v.rows) && typeof v.id === 'string') out.push(v as unknown as CcdPrLine);
      else if (v.phase === 'unknown' && typeof v.id === 'string') {
        out.push({ id: v.id, phase: 'unknown', reason: asReason(v.reason) });
      } else if (v.phase === 'unknown') out.push({ phase: 'unknown', reason: asReason(v.reason) });
    } catch {
      /* a truncated or half-written line is skipped, never thrown */
    }
  }
  return out;
}

const OID_RE = /^[0-9a-f]{7,40}$/;

/**
 * The merge predicate, conjunctive. `isCrossRepository === false` because
 * `gh pr list --head` matches `headRefName` ACROSS fork owners; the base match
 * because a PR merged elsewhere says nothing about this base; and `ours`
 * because branch name alone is not a binding over a 144-slug namespace that
 * `ws-reap` recycles. `mergeCommit.oid` is required to EXIST but is never used
 * as an identity — two PRs can share one.
 */
export function isMergedRow(row: CcdPrRow, baseShort: string, registryBranch: string): boolean {
  const merged = row.state === 'MERGED' && typeof row.mergedAt === 'string'
    && typeof row.mergeCommit?.oid === 'string' && OID_RE.test(row.mergeCommit.oid);
  // A PR closed as landed in a merge train is merged for every phase reader,
  // with no merge commit behind it; ccd's `is_landed` is the same predicate.
  const landed = row.state === 'CLOSED' && row.landedInTrain === true;
  return (merged || landed)
    && row.isCrossRepository === false
    && row.baseRefName === baseShort
    && row.headRefName === registryBranch
    && row.ours === true;
}

/** The row this workspace's PR control speaks for. Highest `number` wins
 *  AFTER the binding check, never before. */
export function boundRow(rows: readonly CcdPrRow[], baseShort: string, branch: string): CcdPrRow | null {
  const cands = rows.filter((r) =>
    r.isCrossRepository === false && r.baseRefName === baseShort
    && r.headRefName === branch && r.ours === true);
  cands.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  return cands[cands.length - 1] ?? null;
}

/** What a `--session` line's bound row says of a PR GitHub reads MERGED, for the landing line's close mark (landing order
 *  wave 5h): the PR, the head GitHub merged, its base, when, and the merge commit. A row closed as landed in a train is
 *  merged for every phase reader but is NOT answered here: a `--session` line carries no train number, so the PR-keyed
 *  reader marks it. Null for every other phase, and for a row that names no head or no number. */
export interface PrMergedFacts { pr: number; head: string; base: string; mergedAt: string; mergeCommit: string }
export function mergedFactsOf(line: CcdPrLine): PrMergedFacts | null {
  const row = boundRow(line.rows, line.baseShort, line.branch);
  if (row === null || row.state !== 'MERGED' || !isMergedRow(row, line.baseShort, line.branch)) return null;
  const { number, headRefOid, baseRefName, mergedAt } = row;
  const mergeCommit = row.mergeCommit?.oid;
  if (typeof number !== 'number' || typeof headRefOid !== 'string' || !isHead40(headRefOid)) return null;
  if (typeof baseRefName !== 'string' || typeof mergedAt !== 'string' || typeof mergeCommit !== 'string') return null;
  return { pr: number, head: headRefOid, base: baseRefName, mergedAt, mergeCommit };
}

/** A run's own bound pull request as its close measured it (Overlord W2 done tests A, DT7): the bound row of the close's
 *  verified line, merged by the same predicate every phase reader uses (`isMergedRow`, a train landing included). The
 *  `.prhistory` lineage never says that a run's own PR merged, so the close records this and the done-test reader reads
 *  it. The row is the run's own only when the verified claim names its number (`claimPr`): a later wave on the same
 *  workspace that opened no PR still sees wave 1's merged row bound to the branch, and records nothing (review 2377 F1).
 *  Null then, and when no row is bound, or the bound row names no number or no 40-hex head: never a guess. */
export interface ClosePrFacts { pr: number; merged: boolean; head: string }
export function closePrFactsOf(line: CcdPrLine, claimPr: number | null): ClosePrFacts | null {
  if (claimPr === null) return null;
  const row = boundRow(line.rows, line.baseShort, line.branch);
  if (row === null || typeof row.number !== 'number' || !Number.isSafeInteger(row.number) || row.number <= 0) return null;
  if (row.number !== claimPr) return null;
  if (typeof row.headRefOid !== 'string' || !isHead40(row.headRefOid)) return null;
  return { pr: row.number, merged: isMergedRow(row, line.baseShort, line.branch), head: row.headRefOid };
}

const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
const RUNNING = new Set(['PENDING', 'IN_PROGRESS', 'QUEUED', 'WAITING', 'EXPECTED', 'REQUESTED']);
const MAX_CHECK_NAMES = 10;
const MAX_CHECK_NAME_LEN = 120;

/** CI rollup, plus the names of the FAILING checks only. Those names come from
 *  GitHub and are attacker-controllable on any repo that takes fork PRs, so
 *  they are bounded here and inert everywhere downstream: never a prompt,
 *  never an argv, never a shell word. */
export function checksFor(row: CcdPrRow): { checks: PrChecks; checkNames: string[] | null } {
  const raw = Array.isArray(row.statusCheckRollup) ? (row.statusCheckRollup as unknown[]) : null;
  if (raw === null || raw.length === 0) return { checks: null, checkNames: null };
  // `gh` writes a check run that has not finished with `conclusion: ""`, not
  // null, and `??` keeps an empty string, so the empty conclusion used to
  // shadow the run's `status` (QUEUED, IN_PROGRESS) and the entry fell through
  // to `pass`. An empty or missing field is no answer: the first NON-EMPTY of
  // conclusion, state, status speaks for the entry.
  const stateOf = (c: unknown): string => {
    if (!isRecord(c)) return '';
    for (const v of [c.conclusion, c.state, c.status]) {
      if (v !== null && v !== undefined && String(v) !== '') return String(v).toUpperCase();
    }
    return '';
  };
  const nameOf = (c: unknown): string =>
    (isRecord(c) ? String(c.name ?? c.context ?? 'check') : 'check').slice(0, MAX_CHECK_NAME_LEN);
  const failing = raw.filter((c) => FAILED.has(stateOf(c))).map(nameOf).slice(0, MAX_CHECK_NAMES);
  if (failing.length > 0) return { checks: 'fail', checkNames: failing };
  if (raw.some((c) => RUNNING.has(stateOf(c)))) return { checks: 'pending', checkNames: null };
  return { checks: 'pass', checkNames: null };
}

/** One ccd line → the wire's PrState. */
export function phaseFor(line: CcdPrLine): PrState {
  const row = boundRow(line.rows, line.baseShort, line.branch);
  const base: PrState = {
    phase: 'none', number: null, url: null, title: null, checks: null, checkNames: null,
    // `PrState.ahead` is a count the cap RENDERS, so it stays a number and an
    // unmeasured one shows as no commits to list. The PHASE below reads
    // `line.ahead`, never this, precisely so the coercion cannot become a claim.
    ahead: line.ahead ?? 0, reason: null, checkedAt: line.checkedAt, mergedAt: null,
    // A successful reading clears any scheduled retry by construction.
    retryAt: null,
  };
  // `line.ahead === 0` and NOT `(line.ahead ?? 0) === 0`: null is UNMEASURED —
  // the branch the registry names did not resolve — and `no-commits` is the
  // positive claim that this branch is level with base. Unmeasured falls through
  // to `none`, which is the same rung ccd's python walks (`None == 0` is False
  // there), and the agreement matrix pins the two equal on that row.
  // A local-origin project's landed work (ccd's `local_landed`) is merged, with no PR number and no merge date.
  if (row === null && line.localOrigin?.landed === true) return { ...base, phase: 'merged' };
  if (row === null) return { ...base, phase: line.ahead === 0 ? 'no-commits' : 'none' };

  // THE ROLLUP'S OWN FAILURE, WHICH `checksFor` CANNOT SEE. It is handed one
  // ROW, and a row whose rollup call never answered is byte-identical to a row
  // GitHub said has no checks — both simply lack the key. The difference is a
  // fact about the LINE, so it is read here, where the line is in scope.
  // `checkNames` stays null: an unmeasured rollup has no names to report, and
  // inventing them is the same defect one field over.
  const { checks, checkNames } = line.checksUnmeasured === true
    ? { checks: 'unmeasured' as const, checkNames: null }
    : checksFor(row);
  const common: PrState = {
    ...base, number: row.number ?? null, url: row.url ?? null, title: row.title ?? null,
    checks, checkNames,
  };
  if (isMergedRow(row, line.baseShort, line.branch)) {
    // A train-landed PR is dated by its close, the moment the train closed it;
    // a close time gh did not name is no date, never `NaN`.
    const at = row.state === 'MERGED' ? row.mergedAt : row.closedAt;
    const ms = typeof at === 'string' ? Date.parse(at) : Number.NaN;
    return { ...common, phase: 'merged', mergedAt: Number.isNaN(ms) ? null : ms };
  }
  // gh says MERGED but a conjunct failed: never claim merged on a partial
  // match — both the archive trigger and the cleanup offer hang off it.
  //
  // `merge-unproven`, NOT `error`. GitHub answered perfectly well here, so
  // `error` — which the cap renders as "GitHub could not be read." — is a lie
  // about the one thing that did work, and it sends the reader to check their
  // gh auth over a mergeCommit the API never named. ccd persists the same token
  // for the same row (Task 3), and Step 6's agreement test pins the two equal on
  // `reason` as well as `phase`.
  if (row.state === 'MERGED') return { ...common, phase: 'unknown', reason: 'merge-unproven' };
  // A train label whose record ccd did not READ (D-7378): unmeasured, never closed — ccd's `train-unread`.
  if (row.state === 'CLOSED' && row.trainUnread === true) return { ...common, phase: 'unknown', reason: 'train-unread' };
  // A train label ccd could not prove from the train record: closed, and why (`train-unproven`, D-7362).
  if (row.state === 'CLOSED') {
    return { ...common, phase: 'closed', reason: row.trainUnproven === true ? 'train-unproven' : null };
  }
  return { ...common, phase: row.isDraft === true ? 'draft' : 'open' };
}

/** The merge-queue vocabulary `ccd pr-state --project` answers in (spec §5.2),
 *  ENUMERATED ONCE — the word list below is derived from it, never re-typed.
 *  Since landing-order wave 3d a removal's GitHub `reason` chooses between
 *  `dequeued` and `landed` inside ccd, and never reaches the line. GitHub
 *  records that removal within a second of the merge, either side (D-6216):
 *  `landed` can name a line whose phase still reads open, for up to that
 *  second, so no reader may take `landed` to mean phase merged. */
const PR_QUEUE_MAP = {
  queued: 'the PR is open and in the merge queue now',
  dequeued: 'the PR is open, out of the queue, and its last queue act was a removal for any reason but a merge',
  landed: 'the queue merged it: its last queue act was a removal whose reason is merged, or the PR merged and its last queue act was the add',
  none: 'measured, and none of the above',
  unmeasured: 'the queue read did not answer, or the bound PR is outside its windows',
} as const;
export type PrQueue = keyof typeof PR_QUEUE_MAP;
/** The words, DERIVED — exported so `ccd-pr-queue-words.test.ts` can compare them with the words ccd's
 *  `_pr_queue_py` emits (D-3882): a word renamed on the ccd side alone reads here as `unmeasured`, and the
 *  landing lane says nothing for `unmeasured`. */
export const PR_QUEUE_WORDS: readonly string[] = Object.keys(PR_QUEUE_MAP);

/** What `queueFor` read off one line. `absent` is its OWN answer and never
 *  `unmeasured`: a line with no `queue` key comes from a ccd that predates the
 *  read, or from `--session`, which never makes it — nothing was asked, where
 *  `unmeasured` means ccd asked and GitHub did not answer. Both mean "no
 *  evidence" to the landing lane; they are kept apart so no later reader has
 *  to re-derive which one it was holding. */
export interface PrQueueRead { state: PrQueue | 'absent'; at: string | null }

const QUEUE_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** The ONE reader of `CcdPrLine.queue` and `CcdPrLine.queueAt`. A word this
 *  build does not know reads as `unmeasured` — this is ccd's own output on this
 *  box, so a stranger token means the two builds disagree, which is a failed
 *  read, the same rule `asReason` applies above. */
export function queueFor(line: CcdPrLine): PrQueueRead {
  if (line.queue === undefined) return { state: 'absent', at: null };
  const state = typeof line.queue === 'string' && PR_QUEUE_WORDS.includes(line.queue)
    ? line.queue as PrQueue : 'unmeasured';
  const at = typeof line.queueAt === 'string' && QUEUE_AT_RE.test(line.queueAt) ? line.queueAt : null;
  return { state, at };
}

/** How a failed `pr-state` call failed (landing-order wave 3c). The runner's kill (`ccdEnding` `deadline`: the
 *  deadline, or node's output cap) and this server's own wait running out (`ran: false`, `timeout`; also a link
 *  that died without a close, until the heartbeat sees it) are `cut-short`: the read was ended before it answered.
 *  Everything else keeps the old word, `agent-down`, because nothing else here was measured to be anything more. */
export function sweepFailureReason(res: CcdResult): PrReason {
  if (res.ran === false) return res.reason === 'timeout' ? 'cut-short' : 'agent-down';
  return ccdEnding(res).kind === 'deadline' ? 'cut-short' : 'agent-down';
}

/** The repo cell for one project, from what the sweep measured about it.
 *
 * `absent` has EXACTLY ONE proof — `no-remote`, which is what `_gh_repo_slug`'s
 * failure produces. Every other `PrReason` means the question was not answered,
 * not that the answer is "none". The other reasons are NOT listed here: they
 * are whatever `PR_REASON_MAP` holds that is not `no-remote`, so a reason added
 * later cannot silently start claiming a project has no repository. */
export function repoCellFor(
  m: { slug?: string; reason?: PrReason | null },
): ProjectRepoWire {
  if (m.slug !== undefined && m.slug !== '') return { state: 'named', slug: m.slug };
  return m.reason === 'no-remote' ? { state: 'absent' } : { state: 'unmeasured' };
}

/** A full line's repo cell: a project with ccd's own local origin has no GitHub repository, so it reads `absent`, as its
 *  `no-remote` answer read before ccd answered it a full line. */
export const repoCellOfLine = (line: CcdPrLine): ProjectRepoWire =>
  (line.localOrigin !== undefined ? repoCellFor({ reason: 'no-remote' }) : repoCellFor({ slug: line.repo }));

// `UNCHECKED` was the third copy of this literal (integration finding 6),
// beside `watch.ts`'s and `PrKeycap.tsx`'s. `UNCHECKED_PR` in `shared/api.ts`
// is the one definition; the local alias is gone rather than renamed, so a
// reader of this file cannot mistake it for a prstate-specific default.

/**
 * A COMPLETE `PrView` that says "we do not know, and here is why" — the one
 * way to build that answer.
 *
 * Every caller that has a reason and no reading goes through this: the failure
 * branch below, and the route's `unsupported` and `agent-down` branches (Task
 * 13 Step 5). Those two used to build the object inline, one of them returning
 * a bare `{}` with no `pr` key at all — which is precisely the silence §2
 * forbids, and which the client renders as "no control" rather than "we could
 * not look". A helper also means the shape cannot drift between the three.
 */
export function unknownView(
  reason: NonNullable<PrState['reason']>,
  prev: PrState | null = null,
): PrView {
  return { pr: { ...(prev ?? UNCHECKED_PR), phase: 'unknown', reason }, draft: null, facts: null };
}

/**
 * What a route or a sweep hands the client. On a failed read the previous
 * value is KEPT — number, title, url and the OLD `checkedAt` — and only the
 * phase greys, which is what makes "last checked 6m ago" honest instead of a
 * fresh-looking lie.
 */
export function prView(
  line: CcdPrLine | CcdPrFailure | CcdPrSessionFailure | null,
  tasks: TaskItem[] | null,
  prev: PrState | null,
  linking?: DraftLinking,
): PrView {
  if (line === null) return { pr: prev ?? UNCHECKED_PR, draft: null, facts: null };
  // Both failure shapes land here and are treated identically — whose fault it
  // was matters to the SWEEP's backoff, not to one session's view.
  if (!isFullLine(line)) return unknownView(line.reason ?? 'error', prev);
  const pr = phaseFor(line);
  // `commits` and `dirty` pass through NULLABLE. Coercing either to 0 here is
  // the whole of deviation 10 undone at the last hop: the composer would print
  // "0 commits" for a branch it never resolved and stay silent about
  // uncommitted work in a tree it never read — silence a reader takes for
  // "clean". PrSheet renders the unknown case as unknown.
  const facts = {
    branch: line.branch, baseShort: line.baseShort, repo: line.repo,
    commits: line.ahead, dirty: line.dirty,
  };
  return { pr, draft: pr.phase === 'none' ? draftPr(line, tasks, linking) : null, facts };
}

const FIXUP_RE = /^(fixup|squash|amend|wip)!?\b/i;

/** `ws/quiet-basin` → `quiet-basin`. */
const deslug = (branch: string): string => branch.slice(branch.lastIndexOf('/') + 1);

/** What `draftPr` needs of a project's linking (D-8147): the rule that applies and the team's key. */
export interface DraftLinking { mode: LinkingMode; teamKey: string | null }

/**
 * Title and body for a new PR — deterministic, no model call, testable
 * without `gh`.
 *
 * `line.commits` arrives newest-first (`git log base..branch`), so it is
 * reversed once here: "the first commit" in the rules below means the OLDEST,
 * the one that names the intent. Reading it the other way titles every
 * multi-commit PR "fix typo".
 */
export function draftPr(line: CcdPrLine, tasks: TaskItem[] | null, linking?: DraftLinking): { title: string; body: string } {
  const commits = [...line.commits].reverse();
  const real = commits.filter((c) => !FIXUP_RE.test(c.subject));
  const title =
    commits.length === 1 ? commits[0]!.subject
    : real.length > 0 ? real[0]!.subject
    : deslug(line.branch);

  const parts: string[] = [];
  // A repo with a PR template has an opinion, and automation does not override it.
  if (line.template !== null && line.template.trim() !== '') parts.push(line.template.trim());
  else if (real[0] !== undefined && real[0].body.trim() !== '') {
    parts.push(real[0].body.trim().split('\n\n')[0]!.trim());
  }
  // D-8147: a PRIVATE project's PR carries its ticket (`Refs`, never `Closes`: whether the merge meets the acceptance is
  // the operator's call in the sheet). It ends the first part, unless that part already names the ticket.
  const ref = linking?.mode === 'private' ? ticketRefOfBranch(line.branch, linking.teamKey) : null;
  if (ref !== null && !trackerIdsIn(parts[0] ?? '', linking!.teamKey).includes(ref)) {
    parts[0] = parts[0] === undefined ? `Refs ${ref}` : `${parts[0]}\n\nRefs ${ref}`;
  }
  if (tasks !== null && tasks.length > 0) {
    parts.push(['## Plan', ...tasks.map((t) => `- [${t.status === 'completed' ? 'x' : ' '}] ${t.subject}`)].join('\n'));
  }
  if (commits.length > 0) {
    parts.push(['## Commits', ...commits.map((c) => `- ${c.sha.slice(0, 7)} ${c.subject}`)].join('\n'));
  }
  // A project that is not private AND has a team key names neither the workspace id nor the branch: both can carry the
  // team's ticket (D-8147). With no key there is no id to protect and the footer is today's, byte for byte.
  const guarded = linking !== undefined && linking.mode !== 'private' && linking.teamKey !== null;
  if (guarded) parts.push(`Opened from ccrc (→ \`${line.baseShort}\`).`);
  else parts.push(`Opened from ccrc workspace \`${line.id}\` (\`${line.branch}\` → \`${line.baseShort}\`).`);
  // NEVER empty: an empty --body suppresses the repo's PR template entirely,
  // and ccd refuses one for that reason.
  const body = parts.join('\n\n') + '\n';
  // The same guard leaves the team's ids out of what the sheet shows (its body is read-only, so the POST route's
  // refusal of an id there is one the operator could never edit away): the title and every line of the body.
  if (!guarded) return { title, body };
  const bareTitle = withoutTrackerIds(title, linking.teamKey).trim();
  return { title: bareTitle === '' ? withoutTrackerIds(deslug(line.branch), linking.teamKey).trim() || 'Changes' : bareTitle,
    body: withoutTrackerIds(body, linking.teamKey) };
}

// ── `ccd pr-landing` (PR landing in ccrc, stage 1) ───────────────────────────────────────────────────────────────

/** One required context of a landing line. `checkId` is the check run's own per-attempt id and null for a commit
 *  status (which carries no attempt id); `runId` is the workflow run's id. `state` is the context's conclusion (a
 *  check run: empty while it has not completed) or state (a commit status), lowercased by the verdict, never here. */
export interface PrLandingRequired {
  name: string; appId: number | null; state: string; checkId: number | null; runId: number | null;
}

/** One session's line of `ccd pr-landing`, as the checks lane reads it. `unmeasured` carries the reasons ccd gave
 *  (an alias GitHub answered with no object, a branch-drift refusal, a call that timed out) and this reader's own
 *  `shape` for a document it could not follow. It is the type of `readPrLandingLine`'s answer, never `LandingLine`
 *  (`coord/landing.ts` exports that one, the dequeue lane's). */
export interface PrLandingLine {
  id: string;
  bound: boolean;
  number: number | null;
  /** GitHub's own state word (`OPEN`, `CLOSED`, `MERGED`), or null when the line is not bound. */
  state: string | null;
  isDraft: boolean;
  base: string | null;
  head: string | null;
  required: PrLandingRequired[];
  requiredCut: boolean;
  rulesNamed: string[];
  protectionNamed: string[];
  /** Required names the rules pin to an App. Absent from an older line, which reads as none. */
  pinnedNames: string[];
  /** ccd's `landedInTrain` (see `CcdPrRow`): CLOSED, labelled, and proven by the train record. False when the line
   *  does not say exactly `true`, including every line from an older ccd. */
  landedInTrain: boolean;
  unmeasured: string[];
}

const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const positiveSafe = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;

/** The ONE reader of `pr-landing`'s JSON, one parsed line at a time. Null only for a value with no string `id`. A
 *  field this build cannot follow adds the reason `shape` to `unmeasured`, so the line reads as unmeasured: nothing
 *  is dropped, and nothing is guessed. */
export function readPrLandingLine(x: unknown): PrLandingLine | null {
  if (!isPlainObject(x) || typeof x['id'] !== 'string' || x['id'] === '') return null;
  let shape = false;
  const strings = (v: unknown): string[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || !v.every((s) => typeof s === 'string')) { shape = true; return []; }
    return v as string[];
  };
  const unmeasured = strings(x['unmeasured']);
  const bound = x['bound'] === true;
  const required: PrLandingRequired[] = [];
  if (x['required'] !== undefined) {
    if (!Array.isArray(x['required'])) shape = true;
    else {
      for (const r of x['required'] as unknown[]) {
        if (!isPlainObject(r) || typeof r['name'] !== 'string' || typeof r['state'] !== 'string') { shape = true; continue; }
        const checkId = r['checkId'];
        const appId = r['appId'];
        const runId = r['runId'];
        if (checkId !== null && checkId !== undefined && !positiveSafe(checkId)) shape = true;
        required.push({
          name: r['name'], state: r['state'],
          checkId: positiveSafe(checkId) ? checkId : null,
          appId: positiveSafe(appId) ? appId : null,
          runId: positiveSafe(runId) ? runId : null,
        });
      }
    }
  }
  const optStr = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  const number = positiveSafe(x['number']) ? x['number'] : null;
  if (bound && number === null) shape = true;
  return {
    id: x['id'], bound, number,
    state: optStr(x['state']), isDraft: x['isDraft'] === true,
    base: optStr(x['base']), head: optStr(x['head']),
    required, requiredCut: x['requiredCut'] === true,
    rulesNamed: strings(x['rulesNamed']), protectionNamed: strings(x['protectionNamed']),
    pinnedNames: strings(x['pinnedNames']),
    landedInTrain: x['landedInTrain'] === true,
    unmeasured: shape ? [...unmeasured, 'shape'] : unmeasured,
  };
}

// ── `ccd pr-state --project <p> --pr <n>` (landing order wave 5c; spec §5.5 "Landed state is PR-keyed") ──
// One PR's state by number, with no workspace binding. The five words are defined once in the map and the list is derived
// from it. The form is behind `PR_STATE_PR_CAP` (`CCD_CAN.prStatePr`); its one caller is `coord/landedLane.ts#landedPass`.

const PR_STATE_PR_MAP = {
  open: 'GitHub reads the PR OPEN (a draft included)',
  merged: 'GitHub reads it MERGED, or it reads CLOSED with the train claim and the train record proves it landed (landedInTrain)',
  closed: 'GitHub reads it CLOSED, and it carries no train claim',
  unmeasured: 'ccd asked and got no definite answer: a timeout, a non-zero exit, an unparsable body, a missing field, or a train claim the proof refused or could not read',
  absent: 'GitHub answered definitely that the number names no pull request in the repository',
} as const;
export type PrStatePrWord = keyof typeof PR_STATE_PR_MAP;
export const PR_STATE_PR_WORDS: readonly PrStatePrWord[] = Object.keys(PR_STATE_PR_MAP) as PrStatePrWord[];

/** The reason words the PR-keyed form prints: the twelve `_pr_state_by_pr` and `_pr_py by-pr` name. Built from `PrReason`, so
 *  renaming a shared word is a compile error here. It is a subset map and legitimately different from `PR_REASON_MAP`: it
 *  is this form's CLOSED set, which holds two words the session form never prints (`unreadable`, `missing-field`) and
 *  leaves out the five it cannot (the session form's agent, merge and drift words). */
export type PrStatePrReason = Extract<PrReason, 'no-remote' | 'timeout' | 'unauthenticated' | 'rate-limit' | 'offline'
  | 'unavailable' | 'truncated' | 'error' | 'train-unproven' | 'train-unread'> | 'unreadable' | 'missing-field';
export const PR_STATE_PR_REASON_MAP: Record<PrStatePrReason, string> = {
  'no-remote': 'there is no project directory or its name is dotted, or its origin is not a GitHub repository',
  timeout: 'the gh call outran its bound',
  unauthenticated: 'gh is not signed in, or GitHub refused its credentials',
  'rate-limit': 'GitHub refused the call for rate',
  offline: 'GitHub could not be reached from this box',
  unavailable: 'GitHub answered with a server error',
  truncated: 'gh\'s answer was cut off mid-body',
  error: 'gh failed in a way with no known shape',
  unreadable: 'the view body did not parse, or it names another pull request number',
  'missing-field': 'the view body lacked a field the line needs, or a field was malformed',
  'train-unproven': 'the PR carries the train label and the train record does not back it',
  'train-unread': 'the PR carries the train label and its train record could not be read',
};
export const PR_STATE_PR_REASONS: readonly PrStatePrReason[] = Object.keys(PR_STATE_PR_REASON_MAP) as PrStatePrReason[];
const isPrStatePrReason = (v: string): v is PrStatePrReason => (PR_STATE_PR_REASONS as readonly string[]).includes(v);

export interface PrStatePrFacts {
  headRefOid: string; baseRefName: string; isCrossRepository: boolean; mergedAt: string | null; mergeCommit: string | null;
}
/** What the PR-keyed form's one line says, every distinction kept. `unmeasured` says who could not follow: `by: 'ccd'` is
 *  ccd's own answer (a fleet retry, with ccd's `reason`: a word of the closed map, `unrecognised` for any other string,
 *  `unstated` for none), `by: 'reader'` is a line this reader could not follow (build skew, a different remedy). `absent`
 *  is GitHub's definite answer and is never folded into `unmeasured`. A `merged` line the train proved carries the train's
 *  number and merge commit. */
export type PrStatePrRead =
  | { state: 'open' | 'closed'; pr: number; facts: PrStatePrFacts; train: null }
  | { state: 'merged'; pr: number; facts: PrStatePrFacts; train: { number: number; mergeCommit: string } | null }
  | { state: 'unmeasured'; pr: number; by: 'ccd'; reason: PrStatePrReason | 'unrecognised' | 'unstated'; train: 'unproven' | 'unread' | null }
  | { state: 'unmeasured'; pr: number; by: 'reader'; reason: 'line-count' | 'not-json' | 'pr-mismatch' | 'word'
    | 'train-flags' | 'fields' | 'merge-facts'; train: null }
  | { state: 'absent'; pr: number };

/** The ONE reader of the PR-keyed form's stdout, for the PR `pr` the caller asked about; the line's `number` must equal it.
 *  Pure. It stops at the first rule that fails, and every refusal is the reader's own `unmeasured`. */
export function readPrStatePrLine(stdout: string, pr: number): PrStatePrRead {
  return parsePrStatePr(stdout, pr).read;
}

/** The same line read for what a ticket needs (D-9206): the phase of a row, its title (the row's `title` when a string,
 *  else null), its branch (`headRefName` when a non-empty string, else null) and its creation time (`createdAt`, an ISO
 *  UTC time, in epoch ms; absent or unparseable is null, D-9208). `row` covers exactly the lines `readPrStatePrLine`
 *  answers `open`, `closed` or `merged` for; `unmeasured` and `absent` are exactly its own (the reader's and ccd's
 *  unmeasured both read `unmeasured` here, a caller that needs the difference reads the line). */
export type PrStatePrRow =
  | { kind: 'row'; phase: 'open' | 'merged' | 'closed'; title: string | null; branch: string | null; createdAt: number | null }
  | { kind: 'unmeasured' }
  | { kind: 'absent' };
export function readPrStatePrRow(stdout: string, pr: number): PrStatePrRow {
  const { read, title, branch, createdAt } = parsePrStatePr(stdout, pr);
  if (read.state === 'absent') return { kind: 'absent' };
  if (read.state === 'unmeasured') return { kind: 'unmeasured' };
  return { kind: 'row', phase: read.state, title, branch, createdAt };
}

/** The one parse behind both readers: the line's read, plus the row's title, branch and creation time (null unless the row parsed). */
function parsePrStatePr(stdout: string, pr: number): { read: PrStatePrRead; title: string | null; branch: string | null; createdAt: number | null } {
  const read = parseLine(stdout, pr);
  if (read.state === 'absent' || read.state === 'unmeasured') return { read, title: null, branch: null, createdAt: null };
  const row = JSON.parse(stdout.split('\n').filter((l) => l.trim() !== '')[0]!) as Record<string, unknown>;
  const { title, headRefName, createdAt } = row;
  return {
    read, title: typeof title === 'string' ? title : null, branch: typeof headRefName === 'string' && headRefName !== '' ? headRefName : null,
    createdAt: isoMs(createdAt),
  };
}

/** An ISO UTC time (`QUEUE_AT_RE`) in epoch ms; anything else, or a time `Date.parse` cannot place, is null. */
function isoMs(v: unknown): number | null {
  const at = typeof v === 'string' && QUEUE_AT_RE.test(v) ? Date.parse(v) : NaN;
  return Number.isFinite(at) ? at : null;
}

/** D-9208: the creation time of the pull request a `--project` line's workspace is bound to (`boundRow`), in epoch ms, for
 *  the fleet-ticket lane's session sights; no bound row, or a `createdAt` that is absent or not an ISO UTC time, is null. */
export function boundPrCreatedAt(line: CcdPrLine): number | null {
  return isoMs(boundRow(line.rows, line.baseShort, line.branch)?.createdAt);
}

function parseLine(stdout: string, pr: number): PrStatePrRead {
  const refuse = (reason: Extract<PrStatePrRead, { by: 'reader' }>['reason']): PrStatePrRead => ({ state: 'unmeasured', pr, by: 'reader', reason, train: null });
  const lines = stdout.split('\n').filter((l) => l.trim() !== '');
  if (lines.length !== 1) return refuse('line-count');
  let x: unknown;
  try { x = JSON.parse(lines[0]!); } catch { return refuse('not-json'); }
  if (!isPlainObject(x)) return refuse('not-json');
  if (!positiveSafe(x['number']) || x['number'] !== pr) return refuse('pr-mismatch');
  const state = x['state'];
  if (typeof state !== 'string' || !(PR_STATE_PR_WORDS as readonly string[]).includes(state)) return refuse('word');
  const word = state as PrStatePrWord;
  const landed = x['landedInTrain'] === true, unproven = x['trainUnproven'] === true, unread = x['trainUnread'] === true;
  const { train, trainMergeCommit } = x;
  const carriesTrain = (train ?? null) !== null || (trainMergeCommit ?? null) !== null;
  if (carriesTrain && !(landed && word === 'merged')) return refuse('train-flags');
  if (word === 'absent') return landed || unproven || unread ? refuse('train-flags') : { state: 'absent', pr };
  if (word === 'unmeasured') {
    if (unproven && unread) return refuse('train-flags');
    const said = x['reason'];
    const reason = typeof said !== 'string' || said === '' ? 'unstated' : isPrStatePrReason(said) ? said : 'unrecognised';
    return { state: 'unmeasured', pr, by: 'ccd', reason, train: unread ? 'unread' : unproven ? 'unproven' : null };
  }
  if (unproven || unread || (landed && word !== 'merged')) return refuse('train-flags');
  const { headRefOid, baseRefName, isCrossRepository, mergedAt, mergeCommit } = x;
  if (typeof headRefOid !== 'string' || !isHead40(headRefOid)) return refuse('fields');
  if (typeof baseRefName !== 'string' || baseRefName === '') return refuse('fields');
  if (typeof isCrossRepository !== 'boolean') return refuse('fields');
  if (mergedAt !== null && !(typeof mergedAt === 'string' && QUEUE_AT_RE.test(mergedAt))) return refuse('fields');
  if (mergeCommit !== null && !(typeof mergeCommit === 'string' && isHead40(mergeCommit))) return refuse('fields');
  const facts: PrStatePrFacts = { headRefOid, baseRefName, isCrossRepository, mergedAt, mergeCommit };
  if (word === 'merged') {
    if (landed) {
      if (!positiveSafe(train) || typeof trainMergeCommit !== 'string' || !isHead40(trainMergeCommit)) return refuse('fields');
      return { state: 'merged', pr, facts, train: { number: train, mergeCommit: trainMergeCommit } };
    }
    if (mergedAt === null || mergeCommit === null) return refuse('fields');
    return { state: 'merged', pr, facts, train: null };
  }
  if (mergedAt !== null || mergeCommit !== null) return refuse('merge-facts');
  return { state: word, pr, facts, train: null };
}
