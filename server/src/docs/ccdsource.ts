// The native Docs reader's L3 ccd adapter (design 2026-10-01: section 1's ccdsource row, section 2 (a) The gate,
// section 2 (b) Server classification). It implements the two consumer-declared ports of `ports.ts` over the one ccd
// capability the server already holds, `CcdRunner` (`lifecycle.ts`). It answers words; `policy.ts` (L1) decides what
// each word means over HTTP, and W3's routes apply that verdict.
//
// Ring, checked by imports (M7.10): it may import `../ccdargv.js`, `../lifecycle.js`, `../exec.js`,
// `../fleetstate.js` (type), `node:crypto`, `./policy.js`, `./ports.js` (type) and `../../../shared/docs.js`. No
// fastify, no reply, no timer.
//
// The rules it keeps:
// - THE GATE comes first, inside each of the two functions that build a docs argv (`readDocs`, `fetchDocs`), and both
//   of its answers are decided before any exec. `verb-gate.test.ts` reads the nearest enclosing function of every
//   `CCD_ARGV.docs*(` call for a `ccdCan(` naming that call's own row (D-5866), which is why one shared gate helper
//   would read as ungated (refinement (c)), and why each function head stays on one line with a named return type.
// - IT NEVER NARROWS a distinction it received. The checks run in section 2 (b)'s order and the first match wins.
//   ccd's words and every context key ride through verbatim: absent stays absent and `null` stays `null` (D-4157's
//   `unwalked`, D-4158's `lockAgeMs`, contract F4's `branch`). A word outside ccd's set is `unknown-failure {word}`,
//   never mapped onto a known word.
// - `killed` and `signal` are read through `ccdEnding` (`lifecycle.ts`) alone: one reader for the two halves.
// - A server-made string carrying ccd's untrusted text (`cause`, `stderrHead`, check 7's `word`) is redacted BEFORE it
//   is cut to 512 bytes, so a cut cannot split a secret past the redactor and no such string rides in unbounded.
// - A show answer is held to the bytes it encodes and to the pin it was asked for (check 8), and every answer that
//   reaches check 9 is held to its job's declared wire bound.
// - ONE EXIT: every failure body leaves through `settle`, which runs the redactor a second time over each of its string
//   leaves but `failure`, at any depth (refinement (k)). An ok answer is never rewritten.
// Inherited from W1's ledger, carried and not fixed here: MT-2 (ccd cuts its own stderr before it redacts, so nothing
// here can recover a secret that cut split) and SEC-3 (an externally killed helper orphans git's process group; this
// wave's lever is the runner budget invariant that `docs-budget.test.ts` holds, so the agent never kills ccd first).
import { createHash } from 'node:crypto';
import { CCD_ARGV, DOCS_SECTIONS_CAP, DOCS_SECTIONS_V3_CAP, capSupported, ccdCan, type DocsFolderRead } from '../ccdargv.js';
import { ccdEnding, type CcdResult, type CcdRunner } from '../lifecycle.js';
import type { FleetState } from '../fleetstate.js';
import {
  DOCS_CCD_FAILURES, docsFailureBlob, docsRefText, isDocsMtimeNs, redactDocsText,
  type DocFilePin, type DocPin, type DocsFailure, type DocsFailureBody, type DocsFetchOk, type DocsIndexOk, type DocsLogAsk, type DocsLogOk, type DocSectionSlug, type DocsWhereOk,
  type DocsRefSpec, type DocsSectionsAsk,
  type DocsShowOk, type DocsTreeOk, type DocsVerb,
  DOCS_RANGE_MAX_BYTES, docsRangePinText, type DocsRangeFrame, type DocsRangeFrameOk, type DocsRangePin, type DocsRangePrepared,
  type DocsRangePreparedOk,
  type DocsFolderAddOk, type DocsFolderFrameOk, type DocsFolderListOk, type DocsFolderPreparedOk, type DocsFolderRemoveOk,
  type DocsFolderShowOk, type DocsFolderTreeOk,
} from '../../../shared/docs.js';
import {
  DOCS_SECTION_GATED, HISTORY_JOB, LISTING_JOB, RANGE_PREPARE_JOB, docsAnswerShape, docsFolderAnswerShape, docsRangeAnswerShape, rangeFrameJob,
  type DocsFolderFileAsk, type DocsFolderRangeTarget, type DocsJob, type DocsSectionGate,
  type DocsRangeFrameAsk,
  type DocsRangeTarget,
} from './policy.js';
import type {
  DocsFetchRun, DocsFetcher, DocsFolderAddRun, DocsFolderFrameRead, DocsFolderId, DocsFolderListRead, DocsFolderPrepareRead,
  DocsFolderReader, DocsFolderRegistry, DocsFolderRemoveRun, DocsFolderShowRead, DocsFolderTreeRead, DocsLogRead, DocsWhereRead,
  DocsRangeFrameRead, DocsRangePrepareRead, DocsReader, DocsShowAsk, DocsShowRead,
} from './ports.js';

/** What both adapters are built from. `fleetState` is the server's live fleet state, read at each call (the server
 *  refreshes `ccdVerbs` from `ccd caps`); `undefined` means only "this server holds no fleet state object", which
 *  the gate answers exactly as it answers a `null` list: `caps-unknown`. */
export interface CcdDocsDeps { runCcd: CcdRunner; fleetState: Pick<FleetState, 'ccdVerbs'> | undefined }

/** The agent's refusal of an argv its exec whitelist does not grant (`agent/src/server.ts`'s `fail(req.id, ...)` on
 *  the `isExecAllowed(` line), relayed by the client as the rejection's message and by the runner's catch as stderr.
 *  Module-private, never shared across packages (R14): `docs-source.test.ts` extracts the agent's literal from source
 *  and drives this adapter with it, so a renamed word on either side reds that test. */
const AGENT_EXEC_REFUSAL = 'forbidden';

/** The client's own wait expiring (`server/src/remote/client.ts`'s timer: `reject(new Error(...))`). Module-private
 *  for `AGENT_EXEC_REFUSAL`'s reason, and extracted from source by the same test. */
const LINK_WAIT_EXPIRED = 'timeout';

/** The most bytes of redacted untrusted text a server-made body carries (`ccd-fault`'s `stderrHead`, `link-failed`'s
 *  `cause`, `unknown-failure`'s `word`), cut at a UTF-8 boundary. */
const STDERR_HEAD_BYTES = 512;

/** ccd's words, as a set for a membership test on an untrusted string (check 7). Derived from L0, never listed. */
const CCD_WORDS: ReadonlySet<string> = new Set(DOCS_CCD_FAILURES);

/** The three envelope keys a ccd failure line carries and a failure body does not (refinement (j)). */
const ENVELOPE_ONLY_KEYS: ReadonlySet<string> = new Set(['v', 'verb', 'elapsedMs']);

/** The three words a committed show answer's `onRef` may carry (section 3.5), keyed by the L0 type, so a word added
 *  there is a compile error here until it is listed. An answer without one, or with any other, is `{why:'schema'}`. */
const ON_REF_WORDS: Readonly<Record<NonNullable<DocsShowOk['onRef']>, true>> =
  { contains: true, 'not-contained': true, unmeasured: true };

/** A read call, one arm per argv shape `readDocs` builds. `ref: null` is the default view (no `--ref`). */
type DocsReadCall =
  | { verb: 'docs-index'; sections: DocsSectionsAsk }
  | { verb: 'docs-tree'; project: string; ref: DocsRefSpec | null; sections: DocsSectionsAsk }
  | { verb: 'docs-show'; project: string; pin: DocFilePin; ask: DocsShowAsk }
  | { verb: 'docs-log'; project: string; log: DocsLogAsk }
  | { verb: 'docs-where'; project: string; section: DocSectionSlug; path: string }
  | { verb: 'docs-show-range'; project: string; target: DocsRangeTarget; frame: DocsRangeFrameAsk | null };

/** What a gated executor hands back: the run's raw result, or the gate's own failure body. */
type DocsRan = { ok: true; res: CcdResult } | DocsFailureBody;

/** A line that passed checks 6 and 7, as parsed: ccd's ok line (its shape is the verb's ok type; only the envelope
 *  was checked) or ccd's failure line carrying a word of ccd's set, told apart by the line's own `ok`. Or the
 *  failure body an earlier check made. */
type DocsLine = { ok: true; line: Readonly<Record<string, unknown>> } | DocsFailureBody;

/** What one port operation checks of ccd's ok line beyond the envelope, and what it answers: check 8 and the decoded
 *  bytes for a show (`checkShow`), the line as the verb's ok type for the others. */
type DocsAccept<T extends { ok: true }> = (line: Readonly<Record<string, unknown>>) => T | DocsFailureBody;

/** A failure body the adapter makes itself, with that word's context. */
function fail(failure: DocsFailure, context: Omit<DocsFailureBody, 'ok' | 'failure'> = {}): DocsFailureBody {
  return { ok: false, failure, ...context };
}

/** The first `maxBytes` bytes of `s`'s UTF-8, cut back to the start of the character the cut would split. */
function utf8Head(s: string, maxBytes: number): string {
  const bytes = Buffer.from(s, 'utf8');
  if (bytes.length <= maxBytes) return s;
  let end = maxBytes;
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString('utf8');
}

/** ccd's untrusted text as a server-made body carries it: redacted first, then cut (`STDERR_HEAD_BYTES`). */
function stderrHeadOf(s: string): string {
  return utf8Head(redactDocsText(s), STDERR_HEAD_BYTES);
}

/** The capability word each gate tag of `DOCS_SECTION_GATED` stands for: L1 spells no capability word, so the adapter
 *  holds the one map from a tag to its `ccd caps` token (rich-docs spec G1, W5b; spec 2026-12-03 section 3.2). */
const SECTION_GATE_CAP: Readonly<Record<Exclude<DocsSectionGate, null>, string>> = {
  'sections-v2': DOCS_SECTIONS_CAP,
  'sections-v3': DOCS_SECTIONS_V3_CAP,
};

/** Whether this box's ccd serves `section`: a section with no gate tag always, any other only when the measured list
 *  carries its tag's word (`capSupported`, refusing on no evidence). Module-level on purpose: a `capSupported(` inside
 *  `readDocs` or `readFolder` would read to `verb-gate.test.ts` as a gate for every docs argv there, and hide a lost
 *  `ccdCan(` row gate. */
function docsSectionsServed(state: CcdDocsDeps['fleetState'], section: DocSectionSlug): boolean {
  const gate = DOCS_SECTION_GATED[section];
  return gate === null || capSupported(state, SECTION_GATE_CAP[gate]);
}

/** The sections word this box's listings are read with (spec 2026-12-03 section 3.2, N13; D-9299): `v3` when the measured
 *  caps list `DOCS_SECTIONS_V3_CAP`, else `base`. A read of the measured capability words and nothing else: no default
 *  of its own, no memo and no retry; a list that measured nothing answers `base`, and the read itself then fails on the
 *  docs gate's own word. The composition hands it to the routes, which key the listing's flight (or the index cache) with
 *  it and pass the same value to the reader, so a key and the argv it stands for cannot disagree. */
export function docsSectionsAsk(state: CcdDocsDeps['fleetState']): DocsSectionsAsk {
  return capSupported(state, DOCS_SECTIONS_V3_CAP) ? 'v3' : 'base';
}

/** Whether this box serves the seventh section, in the docs gate's own words, before any exec (W96's programme read, spec
 *  2026-12-03 section 5.1): a list that measured nothing is `caps-unknown`, as `readDocs`'s first gate line answers; a
 *  measured list without `DOCS_SECTIONS_V3_CAP` is `unsupported`. Unlike `docsSectionsAsk`, which folds both into `base`
 *  because the base listing still answers there, this keeps the two apart: the programme read has nothing to answer on
 *  either, and the two have two remedies. */
export type DocsSectionsV3Word = 'supported' | Extract<DocsFailure, 'unsupported' | 'caps-unknown'>;
export function docsSectionsV3Word(state: CcdDocsDeps['fleetState']): DocsSectionsV3Word {
  const verbs = state?.ccdVerbs ?? null;
  if (verbs === null || !verbs.includes('caps')) return 'caps-unknown';
  return capSupported(state, DOCS_SECTIONS_V3_CAP) ? 'supported' : 'unsupported';
}

/**
 * The gated read executor: the gate, then ONE `switch` that builds and runs each read argv (refinement (c)). The two
 * gate lines are section 2 (a)'s, literally, and both answers are decided before any exec:
 * - no list, or a list without the token `caps`, measured nothing (an agent whose boot read of `ccd caps` failed
 *   seeds `[]`): `caps-unknown` (C1);
 * - a measured list without `docs-v1`: `unsupported`. Asked as `ccdCan` of the call's own row (D-5866), whose token is
 *   `docs-v1` and which refuses on no evidence: a box can echo the four verb names without the token, and
 *   `verbSupported` would permit it.
 * - a section whose gate tag's word is not on the measured list: `unsupported` too (rich-docs spec G1; spec 2026-12-03
 *   section 3.2), asked through `docsSectionsServed`.
 */
async function readDocs(deps: CcdDocsDeps, call: DocsReadCall): Promise<DocsRan> {
  const verbs = deps.fleetState?.ccdVerbs ?? null;
  if (verbs === null || !verbs.includes('caps')) return fail('caps-unknown');
  const can = ccdCan(deps.fleetState, call.verb === 'docs-index' ? 'docsIndex'
    : call.verb === 'docs-tree' ? 'docsTree'
      : call.verb === 'docs-log' ? 'docsLog'
        : call.verb === 'docs-where' ? 'docsWhere'
          : call.verb === 'docs-show-range' ? 'docsShowRange'
            : call.pin.kind === 'committed' ? 'docsShowCommitted' : 'docsShowDraft');
  if (!can) return fail('unsupported');
  // The rich-docs spec's G1 (W5b) and spec 2026-12-03 section 3.2: a section that came with a word is named to ccd only on
  // a box that lists that word, so a new server only ever under-calls an old fleet. `null`: this call names no section.
  // Decided before any exec, like the two answers above.
  const section = call.verb === 'docs-show' ? call.pin.section : call.verb === 'docs-log' ? call.log.section
    : call.verb === 'docs-where' ? call.section : call.verb === 'docs-show-range' ? call.target.section : null;
  if (section !== null && !docsSectionsServed(deps.fleetState, section)) {
    return fail('unsupported');
  }
  switch (call.verb) {
    case 'docs-index':
      return { ok: true, res: await deps.runCcd(CCD_ARGV.docsIndex(call.sections)) };
    case 'docs-tree':
      return {
        ok: true,
        res: await deps.runCcd(CCD_ARGV.docsTree(call.project, call.ref === null ? null : docsRefText(call.ref), call.sections)),
      };
    case 'docs-show':
      return {
        ok: true,
        res: await deps.runCcd(call.pin.kind === 'committed'
          ? CCD_ARGV.docsShowCommitted(call.project, call.pin.commit, call.pin.servedRef, call.pin.section, call.pin.path,
            call.ask.maxBytes)
          : CCD_ARGV.docsShowDraft(call.project, call.pin.branch, call.pin.head, call.pin.section, call.pin.path,
            call.pin.fp, call.ask.maxBytes)),
      };
    case 'docs-log':
      return {
        ok: true,
        res: await deps.runCcd(CCD_ARGV.docsLog(call.project, call.log.commit, call.log.section, call.log.path)),
      };
    case 'docs-where':
      return { ok: true, res: await deps.runCcd(CCD_ARGV.docsWhere(call.project, call.section, call.path)) };
    case 'docs-show-range':
      return {
        ok: true,
        res: await deps.runCcd(CCD_ARGV.docsShowRange(call.project, call.target.where, call.target.section,
          call.target.path, docsRangePinText(call.target.pin), call.frame ?? 'prepare')),
      };
  }
}

/** The gated fetch executor: the same two gate lines, then the ONE `CCD_ARGV.docsFetch(` in `server/src`. */
async function fetchDocs(deps: CcdDocsDeps, project: string, branch: string | null): Promise<DocsRan> {
  const verbs = deps.fleetState?.ccdVerbs ?? null;
  if (verbs === null || !verbs.includes('caps')) return fail('caps-unknown');
  if (!ccdCan(deps.fleetState, 'docsFetch')) return fail('unsupported');
  return { ok: true, res: await deps.runCcd(CCD_ARGV.docsFetch(project, branch)) };
}

/**
 * Checks 1-7 of section 2 (b), in order; the first match wins.
 * 1. The runner's `ran: false` arm with both halves unmeasured (the transport catch): the agent's refusal is `not-granted`, the
 *    client's own wait `link-timeout`, anything else `link-failed {cause}`. An answer that ran, whose halves are
 *    unmeasured (an agent older than both fields), is NOT this: it goes on to parsing.
 * 2. The runner's deadline fired: `ccd-timeout`.
 * 3. A measured signal ended ccd: `ccd-killed {signal}`.
 * 4. Not ok with stdout: a cut answer (maxBuffer), which the exit contract makes detectable: `answer-overflow`.
 * 5. Not ok, empty stdout: `ccd-fault {stderrHead}` (a `die`, an old ccd's usage line, ENOENT). No `code`: the
 *    `CcdResult` carries none, and absent means unmeasured (refinement (f)).
 * 6-7. `parseLine`.
 * 8. An ok line goes through `accept` (for a show, `checkShow`); a failure there wins over check 9.
 * 9. Every answer that reached here, an ok line that passed check 8 or a ccd failure line, is held to `job.wire`
 *    (`checkBound`). A body that checks 1-7 made never reaches it: the first match wins.
 */
function classify<T extends { ok: true }>(verb: DocsVerb, res: CcdResult, job: DocsJob, accept: DocsAccept<T>):
  T | DocsFailureBody {
  const ending = ccdEnding(res);
  // D-6840: the runner says a call never ran (or may not have), typed, so the link's three faces are read
  // off its `ran` arm and not inferred from a matching stderr string. Only the arm whose kill halves are unmeasured is
  // the link: a local spawn error (ccd absent) measured both halves, and stays the `ccd-fault` it always was.
  if (res.ran === false && ending.kind === 'unmeasured') {
    if (res.reason === 'spawn' && res.detail === AGENT_EXEC_REFUSAL) return fail('not-granted');
    if (res.reason === 'timeout' && res.detail === LINK_WAIT_EXPIRED) return fail('link-timeout');
    return fail('link-failed', { cause: stderrHeadOf(res.detail) });
  }
  if (ending.kind === 'deadline') return fail('ccd-timeout');
  if (ending.kind === 'signal') return fail('ccd-killed', { signal: ending.signal });
  if (!res.ok && res.stdout !== '') return fail('answer-overflow');
  if (!res.ok) return fail('ccd-fault', { stderrHead: stderrHeadOf(res.stderr) });
  const read = parseLine(verb, res.stdout);
  if (!read.ok) return read;
  if (read.line.ok !== true) return checkBound(ccdFailureBody(read.line), res.stdout, job);
  const accepted = accept(read.line);
  return accepted.ok ? checkBound(accepted, res.stdout, job) : accepted;
}

/** Check 9 (section 6.2): a stdout over the job's declared wire bound is `malformed-answer {why:'oversize'}`, logged
 *  once. The framed bound is ccd's own contract, pinned by ccd's tests; this is the server's backstop for a ccd that
 *  broke it. `>`, never `>=`: an answer of exactly `job.wire` bytes is within its bound. */
function checkBound<A>(answer: A, stdout: string, job: DocsJob): A | DocsFailureBody {
  if (Buffer.byteLength(stdout) > job.wire) {
    console.warn('ccrc-server: docs answer over its declared bound');
    return fail('malformed-answer', { why: 'oversize' });
  }
  return answer;
}

/**
 * Checks 6 and 7.
 * 6. stdout is exactly one JSON text and exactly one `\n`, its last character (an empty stdout reaches `JSON.parse`
 *    as `''` and fails there): otherwise `malformed-answer {why:'parse'}`. The text is an object, `v` is 1, `verb` is
 *    the verb asked, `ok` is a boolean, and a failure line's `failure` is a string: otherwise `{why:'schema'}`.
 * 7. A word outside ccd's set (a server-only word included) is `unknown-failure {word}`, the word via `stderrHeadOf`;
 *    a line carrying a ccd word is handed back as parsed, for check 9 and then `ccdFailureBody` (`classify`).
 */
function parseLine(verb: DocsVerb, stdout: string): DocsLine {
  if (stdout.indexOf('\n') !== stdout.length - 1) return fail('malformed-answer', { why: 'parse' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.slice(0, -1));
  } catch {
    return fail('malformed-answer', { why: 'parse' });
  }
  if (typeof parsed !== 'object' || parsed === null) return fail('malformed-answer', { why: 'schema' });
  const line = parsed as Readonly<Record<string, unknown>>;
  if (line.v !== 1 || line.verb !== verb || typeof line.ok !== 'boolean') return fail('malformed-answer', { why: 'schema' });
  if (line.ok) return { ok: true, line };
  if (typeof line.failure !== 'string') return fail('malformed-answer', { why: 'schema' });
  if (!CCD_WORDS.has(line.failure)) return fail('unknown-failure', { word: stderrHeadOf(line.failure) });
  return { ok: true, line };
}

/** A ccd failure line as a failure body (refinement (j)): exactly `v`, `verb` and `elapsedMs` dropped, every other key
 *  carried as ccd wrote it. No hand-kept list of context keys, so no context key can be dropped or defaulted.
 *  `Object.fromEntries` defines each key as an own property, so a `__proto__` key in the line stays a plain key. */
function ccdFailureBody(line: Readonly<Record<string, unknown>>): DocsFailureBody {
  const carried = Object.fromEntries(Object.entries(line).filter(([key]) => !ENVELOPE_ONLY_KEYS.has(key)));
  // The one context key held to a grammar: a `blob` that is no full sha is dropped, never passed on (X2 P1, review Q4),
  // because the PWA pins a range read by it.
  if ('blob' in carried && docsFailureBlob(carried) === null) delete carried['blob'];
  return { ...carried, ok: false } as unknown as DocsFailureBody;
}

/** The content bytes a show answer encodes, decoded once: `text` as UTF-8, or `b64` as base64. An answer whose
 *  encoding names no field it carries is `malformed-answer {why:'schema'}`. */
function decodeShowBytes(ans: Pick<DocsShowOk, 'encoding' | 'text' | 'b64'>): { ok: true; bytes: Uint8Array } | DocsFailureBody {
  if (ans.encoding === 'utf8' && typeof ans.text === 'string') return { ok: true, bytes: Buffer.from(ans.text, 'utf8') };
  if (ans.encoding === 'base64' && typeof ans.b64 === 'string') return { ok: true, bytes: Buffer.from(ans.b64, 'base64') };
  return fail('malformed-answer', { why: 'schema' });
}

/** Check 8's word: `malformed-answer` with the named `why`. */
function showFault(why: 'integrity' | 'pin' | 'schema'): DocsFailureBody {
  return fail('malformed-answer', { why });
}

/**
 * The integrity half of check 8, shared by a project's show and a folder's (one reader, never two copies): the bytes
 * decoded once (`decodeShowBytes`: an encoding naming no field it carries is `{why:'schema'}`), then `{why:'integrity'}`
 * for a base64 answer that is not canonical (its bytes re-encode to exactly `b64`), bytes that are not `size` long, or
 * bytes whose sha256 is not `sha256`.
 */
function verifiedShowBytes(ans: Pick<DocsShowOk, 'encoding' | 'text' | 'b64' | 'size' | 'sha256'>):
  { ok: true; bytes: Uint8Array } | DocsFailureBody {
  const decoded = decodeShowBytes(ans);
  if (!decoded.ok) return decoded;
  const bytes = decoded.bytes;
  if (ans.encoding === 'base64' && Buffer.from(bytes).toString('base64') !== ans.b64) return showFault('integrity');
  if (bytes.length !== ans.size) return showFault('integrity');
  if (createHash('sha256').update(bytes).digest('hex') !== ans.sha256) return showFault('integrity');
  return { ok: true, bytes };
}

/**
 * Check 8 (show only), over an ok answer that passed checks 1-7, in this order; the first match wins.
 * - The bytes, decoded once (`decodeShowBytes`): an encoding naming no field it carries is `{why:'schema'}`.
 * - Integrity, `{why:'integrity'}`: a base64 answer is canonical (its bytes re-encode to exactly `b64`, so no missing
 *   padding, stray character or stray bits ride along), the bytes are `size` long, and their sha256 is `sha256`.
 * - Pins, `{why:'pin'}`: `source` is the request's mode, and the answer echoes `section` and `path`; for a draft pin
 *   `branch`, `head` and `fp`, with `fp` equal to `sha256`; for a committed pin `commit`, and `blob` equal to the
 *   listing's when the server holds one (`ask.listedBlob`, whose `null` means only that it holds none).
 * - A committed answer's `onRef` is one of `ON_REF_WORDS`: absent or any other value is `{why:'schema'}`.
 */
function checkShow(ans: DocsShowOk, pin: DocPin, ask: DocsShowAsk): { ok: true; bytes: Uint8Array } | DocsFailureBody {
  const verified = verifiedShowBytes(ans);
  if (!verified.ok) return verified;
  const bytes = verified.bytes;
  if (ans.source !== pin.kind || ans.section !== pin.section || ans.path !== pin.path) return showFault('pin');
  if (pin.kind === 'draft') {
    if (ans.branch !== pin.branch || ans.head !== pin.head || ans.fp !== pin.fp) return showFault('pin');
    return ans.fp === ans.sha256 ? { ok: true, bytes } : showFault('pin');
  }
  if (ans.commit !== pin.commit) return showFault('pin');
  if (ask.listedBlob !== null && ans.blob !== ask.listedBlob) return showFault('pin');
  if (!(typeof ans.onRef === 'string' && Object.hasOwn(ON_REF_WORDS, ans.onRef))) return showFault('schema');
  return { ok: true, bytes };
}

/**
 * The shape check both range checks run first (`docsRangeAnswerShape`, L1), so a field of the wrong type answers its own
 * word (`schema`) and never `pin` or `integrity` for a comparison it should not have reached. A shape fault is NOT
 * answered here: it is handed on as it is, and the route, which believes an answer only after the same check, answers
 * and logs it, as it does for the tree and the log. `null` is "shape holds", so the checks after it read typed fields.
 */
function rangeShapeFault(step: 'prepare' | 'frame', ans: unknown): DocsFailureBody | null {
  const shape = docsRangeAnswerShape(step, ans);
  return shape.ok ? null : shape;
}

/**
 * A range frame held to its ask (the range analogue of check 8), after its shape (`rangeShapeFault`), in this order,
 * the first fault winning, each `malformed-answer`: the frame echoes the snapshot and offset it was asked for
 * (`{why:'pin'}`); its `bytesB64` is canonical base64 (it re-encodes to exactly itself, so no stray character, padding
 * or bits ride along) holding EXACTLY the asked length (ccd's contract is exact, so a short frame is a broken ccd, not a
 * short file), its sha256 is `digest`, and `total` is at most `DOCS_RANGE_MAX_BYTES` and at least the end of the asked
 * range (`{why:'integrity'}`). The browser checks the same digest again on its side; this is the server's own, so a
 * broken ccd is named here and not by every client.
 */
function checkRangeFrame<T extends DocsRangeFrame>(ans: T, ask: DocsRangeFrameAsk): T | DocsFailureBody {
  if (rangeShapeFault('frame', ans) !== null) return ans;
  if (ans.snapshot !== ask.snapshot || ans.offset !== ask.offset) return showFault('pin');
  const bytes = Buffer.from(ans.bytesB64, 'base64');
  if (bytes.toString('base64') !== ans.bytesB64 || bytes.length !== ask.length) return showFault('integrity');
  if (createHash('sha256').update(bytes).digest('hex') !== ans.digest) return showFault('integrity');
  if (ans.total > DOCS_RANGE_MAX_BYTES || ans.total < ask.offset + ask.length) return showFault('integrity');
  return ans;
}

/**
 * A range prepare held to the pin it was sent (after its shape, `rangeShapeFault`): an `fp` pin names the file's sha256,
 * so the answer's `digest` is that fingerprint; a `stat` pin names its size, so the answer's `size` is that size; a
 * `blob` pin names neither (a git blob id is not the file's sha256, and the size is not in it). Any other answer is
 * `malformed-answer {why:'pin'}`, the word a show answer that is not the pin it was asked for gets.
 */
function checkRangePrepared<T extends DocsRangePrepared>(ans: T, pin: DocsRangePin): T | DocsFailureBody {
  if (rangeShapeFault('prepare', ans) !== null) return ans;
  if (pin.kind === 'fp' && ans.digest !== pin.sha) return showFault('pin');
  if (pin.kind === 'stat' && ans.size !== pin.size) return showFault('pin');
  return ans;
}

/** The deepest level the second redaction pass walks, counting a failure body's own values as level 1 (a leaf counts
 *  too). The deepest legitimate context is `tried[i].ref`, level 3; a body nested past this is not ccd's contract, and
 *  an unbounded walk lets a line nested tens of thousands deep (well inside the listing bound) overflow the stack. */
const REDACT_MAX_DEPTH = 8;

/**
 * The second redaction pass (section 2 (b) "One redactor", refinement (k)): a new body whose every string leaf but
 * `failure` has been through `redactDocsText`, at any depth up to `REDACT_MAX_DEPTH` (`candidates`, `tried`),
 * server-made bodies included. Arrays and plain objects are rebuilt (`Object.fromEntries` defines each key as an own
 * property); numbers, booleans and `null` are kept as they are. ccd ran the same rules over what it derived from
 * stderr; this pass covers whatever it missed or did not derive from stderr, and changes nothing already redacted
 * (the redactor is idempotent). Absent stays absent, `null` stays `null`. A body with a value past the bound is not
 * carried: the answer is `malformed-answer {why:'schema'}` (no nested content, so nothing left to redact), and the walk
 * never descends past the bound, so it never throws.
 */
function redactBody(body: DocsFailureBody): DocsFailureBody {
  let tooDeep = false;
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > REDACT_MAX_DEPTH) {
      tooDeep = true;
      return null;
    }
    if (typeof v === 'string') return redactDocsText(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (typeof v === 'object' && v !== null) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, depth + 1)]));
    }
    return v;
  };
  const out = Object.fromEntries(Object.entries(body).map(([key, v]) => [key, key === 'failure' ? v : walk(v, 1)]));
  return tooDeep ? fail('malformed-answer', { why: 'schema' }) : (out as unknown as DocsFailureBody);
}

/**
 * THE ONE EXIT of every port operation: the gate's body, or checks 1-9 over the run (`classify`), with any failure
 * body, whatever made it, through `redactBody`. An ok answer is returned exactly as checked, never rewritten.
 */
function settle<T extends { ok: true }>(ran: DocsRan, verb: DocsVerb, job: DocsJob, accept: DocsAccept<T>):
  T | DocsFailureBody {
  const out = ran.ok ? classify(verb, ran.res, job, accept) : ran;
  return out.ok ? out : redactBody(out);
}

/** The read port over ccd. Bound to the node whose `CcdRunner` it holds; `index`'s `at` names that node. A listing
 *  answer is held to `LISTING_JOB`, a show answer to its own `ask.job` (check 9). */
export function ccdDocsReader(deps: CcdDocsDeps): DocsReader {
  return {
    index: async (_at, sections) => settle(await readDocs(deps, { verb: 'docs-index', sections }), 'docs-index', LISTING_JOB,
      (line) => ({ ok: true, answer: line as unknown as DocsIndexOk })),
    tree: async (src, ref, sections) => settle(await readDocs(deps, { verb: 'docs-tree', project: src.project, ref, sections }),
      'docs-tree', LISTING_JOB, (line) => ({ ok: true, answer: line as unknown as DocsTreeOk })),
    show: async (src, pin, ask): Promise<DocsShowRead> => settle(
      await readDocs(deps, { verb: 'docs-show', project: src.project, pin, ask }), 'docs-show', ask.job, (line) => {
        const answer = line as unknown as DocsShowOk;
        const shown = checkShow(answer, pin, ask);
        return shown.ok ? { ok: true, answer, bytes: shown.bytes } : shown;
      }),
    // Rich-docs spec G4: the answer must echo the ask, as check 8 holds a show to its pin; L1's `docsAnswerShape` checks
    // the entries where the route believes it.
    log: async (src, ask): Promise<DocsLogRead> => settle(
      await readDocs(deps, { verb: 'docs-log', project: src.project, log: ask }), 'docs-log', HISTORY_JOB, (line) => {
        const answer = line as unknown as DocsLogOk;
        return answer.commit === ask.commit && answer.section === ask.section && answer.path === ask.path
          ? { ok: true, answer } : fail('malformed-answer', { why: 'pin' });
      }),
    // W88: the answer must echo the ask (project, section, path), as the log arm's pin check; `docsAnswerShape` holds the
    // rest (names to the bare grammar, `served` to one of the ref view's three arms for the name, the cap, the counts, and
    // an unmeasured count only on a bounded answer), here and where the route believes it.
    where: async (src, section, path): Promise<DocsWhereRead> => settle(
      await readDocs(deps, { verb: 'docs-where', project: src.project, section, path }), 'docs-where', LISTING_JOB, (line) => {
        const shape = docsAnswerShape('docs-where', line);
        if (!shape.ok) return shape;
        const answer = line as unknown as DocsWhereOk;
        return answer.project === src.project && answer.section === section && answer.path === path
          ? { ok: true, answer } : fail('malformed-answer', { why: 'pin' });
      }),
    // X2 P1: both calls name the same verb through `readDocs`' one gate, so each runs the `docsShowRange` row's check (no
    // `docs-range-v1`, no exec). A prepare is held to `RANGE_PREPARE_JOB`'s wire bound, a frame to its own length's.
    range: {
      prepare: async (src, target): Promise<DocsRangePrepareRead> => settle(
        await readDocs(deps, { verb: 'docs-show-range', project: src.project, target, frame: null }), 'docs-show-range',
        RANGE_PREPARE_JOB, (line) => {
          const checked = checkRangePrepared(line as unknown as DocsRangePreparedOk, target.pin);
          return checked.ok ? { ok: true, answer: checked } : checked;
        }),
      frame: async (src, target, frame): Promise<DocsRangeFrameRead> => settle(
        await readDocs(deps, { verb: 'docs-show-range', project: src.project, target, frame }), 'docs-show-range',
        rangeFrameJob(frame.length), (line) => {
          const checked = checkRangeFrame(line as unknown as DocsRangeFrameOk, frame);
          return checked.ok ? { ok: true, answer: checked } : checked;
        }),
    },
  };
}

/** The fetch port over ccd: the one docs operation that writes, built apart from the reader (section 2 (g)'s wall 1).
 *  Its answer is under 1 KiB, held to `LISTING_JOB` (refinement (e): the spec names no fetch job). */
export function ccdDocsFetcher(deps: CcdDocsDeps): DocsFetcher {
  return {
    fetch: async (src, branch): Promise<DocsFetchRun> => settle(await fetchDocs(deps, src.project, branch), 'docs-fetch',
      LISTING_JOB, (line) => ({ ok: true, answer: line as unknown as DocsFetchOk })),
  };
}

// ===== Outside folders (X2 P2.3; spec 4.1 and 7) =====
// The same classification (`settle`: checks 1-9, then the one redactor) over the folder verbs. THE GATE comes first in each of
// the two functions that build a folder argv, and `ccdCan` names the call's own row: a fleet without `DOCS_FOLDERS_CAP`, or one
// that measured nothing, refuses before any exec, `unsupported` or `caps-unknown`. The server never sends a folder's path to
// read (`docsFolderRead` takes a label), and no ok answer but `--list`'s carries one.

/** A folder read call, one arm per argv shape `readFolder` builds. */
type DocsFolderReadCall =
  | { verb: 'docs-folder' }
  | { verb: 'docs-folder-read'; label: string; read: DocsFolderRead };

/** A folder registry write call: Add names the label and the path, Remove the label alone. */
type DocsFolderWriteCall = { mode: 'add'; label: string; path: string } | { mode: 'remove'; label: string };

/** The gated folder read executor: the gate (three answers, each decided before any exec), then the argv. The third is the
 *  project reads' own section gate (spec 2026-12-03 section 3.2): a show, prepare or range of a section whose word the box
 *  does not list answers `unsupported`, never a bad-section word from an older ccd. */
async function readFolder(deps: CcdDocsDeps, call: DocsFolderReadCall): Promise<DocsRan> {
  const verbs = deps.fleetState?.ccdVerbs ?? null;
  if (verbs === null || !verbs.includes('caps')) return fail('caps-unknown');
  if (!ccdCan(deps.fleetState, call.verb === 'docs-folder' ? 'docsFolderList' : 'docsFolderRead')) return fail('unsupported');
  if (call.verb === 'docs-folder-read' && call.read.op !== 'tree' && !docsSectionsServed(deps.fleetState, call.read.section)) {
    return fail('unsupported');
  }
  return {
    ok: true,
    res: await deps.runCcd(call.verb === 'docs-folder' ? CCD_ARGV.docsFolderList() : CCD_ARGV.docsFolderRead(call.label, call.read)),
  };
}

/** The gated folder registry executor: the same two gate lines, then the argv of the write. */
async function writeFolder(deps: CcdDocsDeps, call: DocsFolderWriteCall): Promise<DocsRan> {
  const verbs = deps.fleetState?.ccdVerbs ?? null;
  if (verbs === null || !verbs.includes('caps')) return fail('caps-unknown');
  if (!ccdCan(deps.fleetState, call.mode === 'add' ? 'docsFolderAdd' : 'docsFolderRemove')) return fail('unsupported');
  return {
    ok: true,
    res: await deps.runCcd(call.mode === 'add' ? CCD_ARGV.docsFolderAdd(call.label, call.path) : CCD_ARGV.docsFolderRemove(call.label)),
  };
}

/** A folder answer that echoes another label than the one asked is not the answer to the ask: `malformed-answer
 *  {why:'pin'}`, the word a show answer that is not the pin it was asked for gets. */
function folderEcho(answer: { label: string }, asked: string): DocsFailureBody | null {
  return answer.label === asked ? null : showFault('pin');
}

/**
 * A folder show held to its ask (the folder analogue of check 8), in this order, the first fault winning:
 * - the bytes and their integrity, `verifiedShowBytes`'s (the one reader a project's show shares);
 * - a modified time outside `isDocsMtimeNs` is `{why:'schema'}`;
 * - pins, `{why:'pin'}`: `source` is `folder`, the answer echoes the label, section and path asked, and `fp` equals `sha256`
 *   and the fingerprint asked (a folder show reads a leaf only while its bytes hash to it).
 */
function checkFolderShow(ans: DocsFolderShowOk, id: DocsFolderId, ask: DocsFolderFileAsk):
  { ok: true; bytes: Uint8Array } | DocsFailureBody {
  const verified = verifiedShowBytes(ans);
  if (!verified.ok) return verified;
  if (typeof ans.mtimeNs !== 'string' || !isDocsMtimeNs(ans.mtimeNs)) return showFault('schema');
  const bytes = verified.bytes;
  if (ans.source !== 'folder' || ans.label !== id.label || ans.section !== ask.section || ans.path !== ask.path) return showFault('pin');
  return ans.fp === ans.sha256 && ans.fp === ask.fp ? { ok: true, bytes } : showFault('pin');
}

/** The outside-folder reads over ccd. Bound to the node whose `CcdRunner` it holds. A listing answer is held to
 *  `LISTING_JOB`, a show answer to its own `plan.job`, a prepare to `RANGE_PREPARE_JOB` and a frame to its length's. Each ok
 *  answer is held to its shape (L1's `docsFolderAnswerShape`) or its ask before it leaves. */
export function ccdDocsFolderReader(deps: CcdDocsDeps): DocsFolderReader {
  return {
    list: async (): Promise<DocsFolderListRead> => settle(await readFolder(deps, { verb: 'docs-folder' }), 'docs-folder',
      LISTING_JOB, (line) => {
        const shape = docsFolderAnswerShape('list', line);
        return shape.ok ? { ok: true, answer: line as unknown as DocsFolderListOk } : shape;
      }),
    tree: async (src, sections): Promise<DocsFolderTreeRead> => settle(
      await readFolder(deps, { verb: 'docs-folder-read', label: src.label, read: { op: 'tree', sections } }), 'docs-folder-read',
      LISTING_JOB, (line) => {
        const shape = docsFolderAnswerShape('tree', line);
        if (!shape.ok) return shape;
        const answer = line as unknown as DocsFolderTreeOk;
        return folderEcho(answer, src.label) ?? { ok: true, answer };
      }),
    show: async (src, ask, plan): Promise<DocsFolderShowRead> => settle(
      await readFolder(deps, {
        verb: 'docs-folder-read', label: src.label,
        read: { op: 'show', section: ask.section, path: ask.path, fingerprint: ask.fp, maxBytes: plan.maxBytes },
      }), 'docs-folder-read', plan.job, (line) => {
        const answer = line as unknown as DocsFolderShowOk;
        const shown = checkFolderShow(answer, src, ask);
        return shown.ok ? { ok: true, answer, bytes: shown.bytes } : shown;
      }),
    // Both calls name the same verb through `readFolder`'s one gate, so each runs the `docsFolderRead` row's check.
    range: {
      prepare: async (src, target): Promise<DocsFolderPrepareRead> => settle(
        await readFolder(deps, {
          verb: 'docs-folder-read', label: src.label,
          read: { op: 'prepare', section: target.section, path: target.path, pin: docsRangePinText(target.pin) },
        }), 'docs-folder-read', RANGE_PREPARE_JOB, (line) => {
          const checked = checkRangePrepared(line as unknown as DocsFolderPreparedOk, target.pin);
          return checked.ok ? { ok: true, answer: checked } : checked;
        }),
      frame: async (src, target: DocsFolderRangeTarget, frame): Promise<DocsFolderFrameRead> => settle(
        await readFolder(deps, {
          verb: 'docs-folder-read', label: src.label,
          read: {
            op: 'range', section: target.section, path: target.path, pin: docsRangePinText(target.pin),
            snapshot: frame.snapshot, offset: frame.offset, length: frame.length,
          },
        }), 'docs-folder-read', rangeFrameJob(frame.length), (line) => {
          const checked = checkRangeFrame(line as unknown as DocsFolderFrameOk, frame);
          return checked.ok ? { ok: true, answer: checked } : checked;
        }),
    },
  };
}

/** The outside-folder registry over ccd: the two writes, built apart from the reads (as the fetcher is). Each answer is a
 *  few hundred bytes, held to `LISTING_JOB`, and must echo the label asked. Neither carries a path. */
export function ccdDocsFolderRegistry(deps: CcdDocsDeps): DocsFolderRegistry {
  return {
    add: async (_at, label, path): Promise<DocsFolderAddRun> => settle(await writeFolder(deps, { mode: 'add', label, path }),
      'docs-folder', LISTING_JOB, (line) => {
        const shape = docsFolderAnswerShape('add', line);
        if (!shape.ok) return shape;
        const answer = line as unknown as DocsFolderAddOk;
        return folderEcho(answer, label) ?? { ok: true, answer };
      }),
    remove: async (_at, label): Promise<DocsFolderRemoveRun> => settle(await writeFolder(deps, { mode: 'remove', label }),
      'docs-folder', LISTING_JOB, (line) => {
        const shape = docsFolderAnswerShape('remove', line);
        if (!shape.ok) return shape;
        const answer = line as unknown as DocsFolderRemoveOk;
        return folderEcho(answer, label) ?? { ok: true, answer };
      }),
  };
}
