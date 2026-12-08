// The native Docs reader's HTTP routes (design 2026-10-01, section 3.4, section 3.6, section 6.3-6.5; W3 refinements
// (c), (i), (j), (k) and (l)): L4. `composeDocs` builds one node's reader, fetcher, lanes and caches, once per call
// (never at module scope); `registerDocsReadRoutes` registers the five reads on the docs plugin's own instance, and
// Task 7's `registerDocsRefreshRoute` the refresh. The read registration never receives a fetcher (section 2 (g)'s
// wall 1): its signature takes readers and lanes only. The history read has no cache of its own (rich-docs spec G4):
// it joins a single flight and books the read lane on every request.
//
// Ring (M7.10; the ring guard in `single-definition.test.ts`): this file may import fastify and name `reply`, and it
// DECIDES NOTHING. The query, project and pin verdicts, every key, the show plan, the known size, the shape guard,
// the show bound, the cache verdicts, the cache-hit answer, the file representation and every status are L1's
// (`policy.ts`); the lanes, flights and caches are bookkeeping (`lane.ts`, `cache.ts`). This file applies them in one
// order on every read: the cache, then single-flight, then the read lane (refinement (k)). It quotes no failure word,
// and every failure body it receives is sent as it came, never rebuilt. A log line is `console.warn('ccrc-server:
// ...')`: the server runs `Fastify({ logger: false })`, so the request logger is a silent no-op.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type {
  DocPin, DocsFailureBody, DocsFolderAddResponse, DocsIndexOk, DocsFolderRemoveResponse, DocsFolderTreeResponse, DocsFoldersLabelsResponse,
  DocsFoldersPathsResponse, DocsHistoryResponse, DocsProjectsResponse, DocsRangeFrameResponse,
  DocsRangePrepareResponse, DocsRefreshFetch, DocsRefSpec, DocsSectionsAsk, DocsTreeOk, DocsTreeResponse, DocsWhereOk,
  DocsWhereResponse, DocSectionSlug,
} from '../../../shared/docs.js';
import {
  DOCS_SETTINGS_UNAVAILABLE, docsSettingsFromStored, docsSettingsMaskRefusal, docsSettingsUnreadableBody, parseDocsSettingsPut,
  type DocsSettings, type DocsSettingsResponse, type DocsSettingsStoreWrite, type DocsSettingsStored,
} from '../../../shared/docsTracker.js';
import {
  DOCS_PROGRAMME_FACTS_UNAVAILABLE, type DocsProgrammeFactsAnswer, type DocsProgrammeOk, type DocsProgrammeResponse,
} from '../../../shared/docs.js';
import { sourceLines } from '../../../shared/docHeadingLines.js';
import { committedPinOf } from '../../../shared/docComments.js';
import type { AccountGate } from '../accounts/gate.js';
import type { DocsPinnedRead, DocsPinnedReadWord } from '../coord/docCommentsPorts.js';
import type { OverlordDocsFailure, OverlordDocsRead } from '../coord/overlordReaderPorts.js';
import type { ArtifactBytes, ArtifactPrepareAnswer, ArtifactReadAnswer, ArtifactTree } from '../artifacts/ports.js';
import {
  TREE_FAILURE_REFUSAL, artifactAvailability, artifactTreeDefect, artifactTreeRef, capabilityInput, htmlRefusal, listAnswer,
  mintAnswer, originsRefusal, ownOrigins, parseMintBody, parseScopeQuery, revokeAnswer, scopeAnswer, scopeOfTree, tierStep,
  type ArtifactConfig, type ArtifactListenWord, type ArtifactParseFailure, type ArtifactPinAsk, type ManifestScope,
} from '../artifacts/policy.js';
import type { ArtifactListenerState } from '../artifacts/routes.js';
import { expiresAt, type ArtifactStore } from '../artifacts/store.js';
import { DOCS_FOLDERS_CAP } from '../ccdargv.js';
import { refuseRoute } from '../refuse.js';
import { docsCaches, type DocsCaches } from './cache.js';
import {
  ccdDocsFetcher, ccdDocsFolderReader, ccdDocsFolderRegistry, ccdDocsReader, docsSectionsAsk, docsSectionsV3Word,
  type CcdDocsDeps, type DocsSectionsV3Word,
} from './ccdsource.js';
import { ledgerScan, type LedgerScan } from './ledgerScan.js';
import {
  programmeAnswer, programmeDocSet, programmeLedgerStep, programmeLookupFind, programmeLookups, programmeNoLedgerAnswer,
  PROGRAMME_SCAN_OPTIONS, programmeLedgerPlace, programmePin, programmeSlugGate, type ProgrammeDefaultListing, type ProgrammeLookup, type ProgrammeLookupResult,
  type ProgrammeStepView,
} from './programmeSet.js';
import { sendDocsFailure } from './hooks.js';
import {
  docsFetchLane, docsFlights, docsGenerations, docsReadLane, type DocsFetchLane, type DocsFlights, type DocsGenerations,
  type DocsLaneRun, type DocsReadLane,
} from './lane.js';
import {
  ARTIFACT_UNREADABLE, DOCS_PRIMARY_NODE, DOCS_REFRESH_SKIPPED, HISTORY_JOB, LISTING_JOB, artifactFrameLength, artifactJob, artifactListedBlob,
  artifactRangeFits, artifactRangeTarget, artifactReadWord, artifactShowJob, artifactShowPin, artifactSizeWord, docsAnswerShape, docsBusyBody, docsUnreadBody, docsCacheFill, docsCacheHitAnswer,
  docsCacheVerdict, docsFileReply, docsFolderFailureBody, docsFolderFileReply, docsFolderKey, docsFolderLabelRows,
  docsFolderListFlightKey, docsFolderPathRows, docsFolderRangeFlightKey, docsFolderRangePlan, docsFolderShowFlightKey, docsFolderTreeBody,
  docsFolderTreeFlightKey, docsIndexCacheable,
  docsIndexFlightKey, docsKnownSize, docsLogDue, docsLogFlightKey, docsNodeKey, docsProgrammeCacheable, docsProgrammeFlightKey,
  docsProjectKey, docsRangeAnswerShape, docsRangeFlightKey, docsRangePlan, docsRefreshAnswer, docsRefreshFetchHalf, docsRefreshFlightKey, docsShowBound, docsShowFlightKey,
  docsShowPlan, docsStoredShow, docsTreeEcho, docsTreeFlightKey, docsWhereCacheable, docsWhereFlightKey, fetchBranchFor, folderGateRefusal, folderReadGate,
  folderRemoveGate, parseDocsApiQuery, parseDocsFolderAddBody, parseDocsFolderLabel, parseDocsProjectParam,
  parseDocsRefreshBody, pinnedReadWordOf, pinnedRefWordOf, refreshDue, type DocsApiRequest, type DocsFileReply, type DocsFolderFileReply, type DocsJob,
  type DocsListedFile, type DocsRangeFrameAsk, type DocsRefreshHalf, type DocsRefreshRequest, type DocsSignIn,
} from './policy.js';
import type {
  DocsFetchRun, DocsFetcher, DocsFolderFrameRead, DocsFolderId, DocsFolderListRead, DocsFolderPrepareRead, DocsFolderReader,
  DocsFolderRegistry, DocsFolderShowRead, DocsFolderTreeRead, DocsIndexRead, DocsLogRead, DocsRangeFrameRead,
  DocsProgrammeFacts, DocsRangePrepareRead, DocsReader, DocsShowRead, DocsSourceId, DocsTreeRead, DocsWhereRead,
} from './ports.js';

/** One value per fleet node (section 3.12). `primary` is the node every request reads: the API carries no node key,
 *  so a route reads `byNode.get(primary)`. A second node arrives as a second entry, never as a re-key. */
export interface DocsNodes<T> { readonly primary: string; readonly byNode: ReadonlyMap<string, T> }

/** One node's link protection and caches (section 6.3-6.5). `nowMs` is the clock the routes hand the caches, which
 *  hold none. `sectionsAsk` reads the node's measured capability words for the sections a listing asks for: a request
 *  reads it ONCE, and that one value keys its flight or cache and is handed to the reader (D-9299). `sectionsV3` says,
 *  before any exec, whether the node serves the seventh section, in the docs gate's own words (W96's programme read). */
export interface DocsNodeLanes {
  read: DocsReadLane;
  fetch: DocsFetchLane;
  flights: DocsFlights;
  gens: DocsGenerations;
  caches: DocsCaches;
  nowMs: () => number;
  sectionsAsk: () => DocsSectionsAsk;
  sectionsV3: () => DocsSectionsV3Word;
}

/** What the docs plugin is registered with (section 3.4): the readers, the fetchers and the lanes, per node. */
export interface DocsComposition {
  readers: DocsNodes<DocsReader>;
  fetchers: DocsNodes<DocsFetcher>;
  lanes: DocsNodes<DocsNodeLanes>;
  /** The outside-folder reads (X2 P2.3), and, held apart as the fetchers are, the registry's two writes. */
  folderReaders: DocsNodes<DocsFolderReader>;
  folderRegistries: DocsNodes<DocsFolderRegistry>;
  /** Console-wide settings are not a fleet-node read. */
  settings: DocsSettingsPorts;
  /** The programme read's facts (W96): the coordination store's answer, or `unavailable` with no store. */
  programmeFacts: DocsProgrammeFacts;
}

/** The facts port with no coordination store wired: every slug answers `unavailable` (design 2026-12-03 section 5.5). */
const DOCS_PROGRAMME_FACTS_NONE: DocsProgrammeFacts = { read: () => DOCS_PROGRAMME_FACTS_UNAVAILABLE };

/** `nowMs`: the clock (default `Date.now`). `readLane`: builds the read lane (default `docsReadLane`); only the
 *  latency test's control passes one, a pass-through lane (refinement (s)). */
export interface DocsComposeOptions {
  nowMs?: () => number;
  readLane?: () => DocsReadLane;
  settings?: DocsSettingsPorts;
  /** The programme read's facts (W96); absent, the read answers every slug's facts `unavailable`. */
  programmeFacts?: DocsProgrammeFacts;
}

/** A single-node map under `DOCS_PRIMARY_NODE`. */
function primaryOnly<T>(value: T): DocsNodes<T> {
  return { primary: DOCS_PRIMARY_NODE, byNode: new Map([[DOCS_PRIMARY_NODE, value]]) };
}

/**
 * Compose one node's Docs (refinement (i)): a reader and a fetcher over the SAME `source` object, never a copy, so
 * a `fleetState` getter on it is read at every call (the link's state object, mutated in place or replaced); and a
 * fresh read lane, fetch lane, flight map, generation counter and cache set. Called once per `buildServer`, so two
 * servers (two tests) share nothing.
 */
export function composeDocs(source: CcdDocsDeps, opts: DocsComposeOptions = {}): DocsComposition {
  return {
    readers: primaryOnly(ccdDocsReader(source)),
    fetchers: primaryOnly(ccdDocsFetcher(source)),
    folderReaders: primaryOnly(ccdDocsFolderReader(source)),
    folderRegistries: primaryOnly(ccdDocsFolderRegistry(source)),
    settings: opts.settings ?? DOCS_SETTINGS_UNAVAILABLE,
    programmeFacts: opts.programmeFacts ?? DOCS_PROGRAMME_FACTS_NONE,
    lanes: primaryOnly<DocsNodeLanes>({
      read: (opts.readLane ?? docsReadLane)(),
      fetch: docsFetchLane(),
      flights: docsFlights(),
      gens: docsGenerations(),
      caches: docsCaches(),
      nowMs: opts.nowMs ?? Date.now,
      sectionsAsk: () => docsSectionsAsk(source.fleetState),
      sectionsV3: () => docsSectionsV3Word(source.fleetState),
    }),
  };
}

/** The value a composition holds for `node`. A composition without one is a wiring defect: registration throws,
 *  so no route is ever registered over a missing reader or lane. */
function forNode<T>(nodes: DocsNodes<T>, node: string, what: string): T {
  const value = nodes.byNode.get(node);
  if (value === undefined) throw new Error(`docs routes: no ${what} for node '${node}'`);
  return value;
}

/**
 * The signal that the client left before its answer (refinement (j)): it aborts on the RESPONSE's `close` while the
 * response has not finished, and at once when the response is already destroyed unfinished (the client went while
 * an earlier hook ran). Measured on the response, never on the request stream, whose own `close` means different
 * things on different node versions. Single-flight aborts a flight only when every joiner's signal has aborted.
 */
function clientGone(reply: FastifyReply): AbortSignal {
  const gone = new AbortController();
  const res = reply.raw;
  if (res.destroyed && !res.writableFinished) gone.abort();
  else res.once('close', () => { if (!res.writableFinished) gone.abort(); });
  return gone.signal;
}

/** Every requester of an abandoned job has gone: send nothing, take the reply from Fastify, and end the socket if
 *  it is still open. */
function abandon(reply: FastifyReply): FastifyReply {
  reply.hijack();
  if (!reply.raw.destroyed) reply.raw.destroy();
  return reply;
}

/** A lane run that produced no value: `abandoned` ends the request unanswered; `busy` sends the lane's own body. */
function notRan(reply: FastifyReply, run: Exclude<DocsLaneRun<unknown>, { kind: 'ran' }>): FastifyReply {
  return run.kind === 'abandoned' ? abandon(reply) : sendDocsFailure(reply, run.body);
}

/** A route's query as Fastify's default parser hands it over (an own key per name, an array for a repeated key);
 *  read by L1's parser alone. */
type DocsQuery = Readonly<Record<string, unknown>>;
/** The `:project` parameter, read by L1's parser alone. */
type DocsParams = Readonly<{ project?: unknown }>;
type TreeRequest = Extract<DocsApiRequest, { route: 'tree' }>;
type FileRequest = Extract<DocsApiRequest, { route: 'file' }>;
type HistoryRequest = Extract<DocsApiRequest, { route: 'history' }>;
type WhereRequest = Extract<DocsApiRequest, { route: 'where' }>;
type RangeRequest = Extract<DocsApiRequest, { route: 'range' }>;
type ProgrammeRequest = Extract<DocsApiRequest, { route: 'programme' }>;
/** A committed file's row in the listing map: its repository key and its listed size and blob. */
type DocsListedRow = { repoKey: string; file: DocsListedFile };

/** An ok index the adapter passed, believed only after `docsAnswerShape`; a believed index fills the node's
 *  micro-cache only when L1's `docsIndexCacheable` says the node's generation is still `gen`, the one its flight
 *  began at: an index begun before a refresh's fetch settled is served to the requests that joined it, never cached
 *  past that refresh (section 6.5). A failure is handed back as it came. */
function believeIndex(at: DocsNodeLanes, node: string, sections: DocsSectionsAsk, gen: number, got: DocsIndexRead):
  DocsIndexRead {
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-index', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs index answer failed its shape check');
    return shape;
  }
  if (!docsIndexCacheable(gen, at.gens.current(docsNodeKey(node)))) return got;
  at.caches.index.set(node, sections, got.answer, at.nowMs());
  return got;
}

/** An ok tree the adapter passed, believed only after `docsAnswerShape` (refinement (f)) and `docsTreeEcho` (it names
 *  the project the request named): only then does it feed the listing map and the draft size map, and only then may
 *  `refreshDue` read it. A failure is handed back as it came. */
function believeTree(at: DocsNodeLanes, src: DocsSourceId, got: DocsTreeRead): DocsTreeRead {
  const node = src.node;
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-tree', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs tree answer failed its shape check');
    return shape;
  }
  const echo = docsTreeEcho(got.answer, src.project);
  if (!echo.ok) {
    console.warn('ccrc-server: docs tree answer named another project');
    return echo;
  }
  at.caches.listing.record(node, got.answer, at.nowMs());
  at.caches.draftSizes.record(node, got.answer);
  return got;
}

/** An ok show the adapter passed, believed only after `docsAnswerShape` and `docsShowBound` (refinement (g)); a
 *  believed show fills the blob cache exactly when `docsCacheFill` says so. A failure is handed back as it came. */
function believeShow(at: DocsNodeLanes, node: string, pin: DocPin, listed: { repoKey: string; file: DocsListedFile } |
  undefined, job: DocsJob, got: DocsShowRead): DocsShowRead {
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-show', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs show answer failed its shape check');
    return shape;
  }
  const bound = docsShowBound(job, got.bytes);
  if (!bound.ok) {
    console.warn('ccrc-server: docs show answer over the bound the server asked for');
    return bound;
  }
  if (listed !== undefined && docsCacheFill(pin, listed.file)) {
    const answer = docsStoredShow(got.answer, got.bytes);
    at.caches.blobs.set(node, listed.repoKey, listed.file.blob, { answer, bytes: got.bytes });
  }
  return got;
}

/** An ok log the adapter passed, believed only after `docsAnswerShape` (rich-docs spec G4; refinement (f)). A failure is
 *  handed back as it came. Nothing is cached: a log is cheap, and its route answers `no-store` like every JSON. */
function believeLog(got: DocsLogRead): DocsLogRead {
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-log', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs log answer failed its shape check');
    return shape;
  }
  return got;
}

/** An ok range prepare the adapter passed, believed only after `docsRangeAnswerShape` (X2 P1). A failure is handed back as
 *  it came. Nothing is cached: a snapshot lives in ccd's own cache, and the route answers `no-store` like every JSON. */
function believeRangePrepare<T extends DocsRangePrepareRead | DocsFolderPrepareRead>(got: T): T | DocsFailureBody {
  if (!got.ok) return got;
  const shape = docsRangeAnswerShape('prepare', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs range prepare answer failed its shape check');
    return shape;
  }
  return got;
}

/** An ok range frame the adapter passed, believed only after `docsRangeAnswerShape`. A failure is handed back as it came. */
function believeRangeFrame<T extends DocsRangeFrameRead | DocsFolderFrameRead>(got: T): T | DocsFailureBody {
  if (!got.ok) return got;
  const shape = docsRangeAnswerShape('frame', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs range frame answer failed its shape check');
    return shape;
  }
  return got;
}

/** The two adapter calls of one range read: a project's or a folder's prepare, and its frame of an ask. */
interface RangeCalls {
  prepare: () => Promise<DocsRangePrepareRead | DocsFolderPrepareRead>;
  frame: (ask: DocsRangeFrameAsk) => Promise<DocsRangeFrameRead | DocsFolderFrameRead>;
}

/**
 * One range read (X2 P1, spec 4.3; the folder door shares it, P2.3): join the flight under `key`, book the read lane with
 * the plan's `job`, call the adapter's prepare (`frame` is null) or its frame, believe the answer only after
 * `docsRangeAnswerShape`, and send exactly the fields the PWA reads. Nothing is cached: a snapshot is ccd's own, and the
 * answer is `no-store` like every JSON. `fail` sends a refusal: a project's as it came, a folder's through L1's filter.
 */
async function serveRange(at: DocsNodeLanes, reply: FastifyReply, key: string, job: DocsJob, frame: DocsRangeFrameAsk | null,
  calls: RangeCalls, fail: (reply: FastifyReply, body: DocsFailureBody) => FastifyReply): Promise<FastifyReply> {
  if (frame === null) {
    const run = await at.flights.join(key, clientGone(reply),
      (flight) => at.read.run(job, flight, async () => believeRangePrepare(await calls.prepare())));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return fail(reply, run.value);
    const { snapshot, size, digest } = run.value.answer;
    const prepared: DocsRangePrepareResponse = { ok: true, prepared: { snapshot, size, digest } };
    return reply.send(prepared);
  }
  const run = await at.flights.join(key, clientGone(reply),
    (flight) => at.read.run(job, flight, async () => believeRangeFrame(await calls.frame(frame))));
  if (run.kind !== 'ran') return notRan(reply, run);
  if (!run.value.ok) return fail(reply, run.value);
  const { snapshot, offset, bytesB64, digest, total } = run.value.answer;
  const framed: DocsRangeFrameResponse = { ok: true, frame: { snapshot, offset, bytesB64, digest, total } };
  return reply.send(framed);
}

/**
 * One tree read (section 6.4): join the tree flight of (node, project, ref, the project's CURRENT generation), whose
 * starter books `LISTING_JOB` on the read lane; the answer is believed (and recorded) once, inside the flight, before
 * any joiner sees it. Task 7's refresh reads its tree half through this same function after bumping the generation.
 */
export function readTree(reader: DocsReader, at: DocsNodeLanes, src: DocsSourceId, ref: DocsRefSpec | null,
  signal: AbortSignal): Promise<DocsLaneRun<DocsTreeRead>> {
  const gen = at.gens.current(docsProjectKey(src.node, src.project));
  const sections = at.sectionsAsk();
  return at.flights.join(docsTreeFlightKey(src.node, src.project, ref, gen, sections), signal,
    (flight) => at.read.run(LISTING_JOB, flight, async () => believeTree(at, src, await reader.tree(src, ref, sections))));
}

/** A where read's answer: a micro-cache hit with its age, or the flight's run. */
export type DocsWhereRun = { kind: 'cached'; answer: DocsWhereOk; ageMs: number } | DocsLaneRun<DocsWhereRead>;

/**
 * One where read (W88, spec 2026-12-02 section 2.2): a micro-cache hit (keyed with the project's generation, so a Refresh
 * retires it) answers with no read; otherwise one flight per key books a listing-sized job on the read lane. The adapter
 * has already believed the answer (`docsAnswerShape` and the echo), so it is not checked again, and only an ok answer
 * fills the cache: a failure goes out as it came and is never kept, and neither is an answer that left a comparison
 * unmeasured (`docsWhereCacheable`). The where route and the programme read (W96) both read through it.
 */
export async function readWhere(reader: DocsReader, at: DocsNodeLanes, src: DocsSourceId, section: DocSectionSlug,
  path: string, signal: AbortSignal): Promise<DocsWhereRun> {
  const gen = at.gens.current(docsProjectKey(src.node, src.project));
  const key = docsWhereFlightKey(src.node, src.project, section, path, gen);
  const hit = at.caches.where.get(key, at.nowMs());
  if (hit !== undefined) return { kind: 'cached', answer: hit.answer, ageMs: hit.ageMs };
  return at.flights.join(key, signal, (flight) => at.read.run(LISTING_JOB, flight, async () => {
    const got = await reader.where(src, section, path);
    if (got.ok && docsWhereCacheable(got.answer)) at.caches.where.set(key, got.answer, at.nowMs());
    return got;
  }));
}

/** One index read: join the index flight of (node, the node's CURRENT generation, the sections it asks for), whose starter
 *  books `LISTING_JOB` on the read lane; the answer is believed (and cached under the same sections word) once, inside the
 *  flight. The projects route and `readIndex` both read through it, each with the word it read once. */
function joinIndex(reader: DocsReader, at: DocsNodeLanes, node: string, sections: DocsSectionsAsk, signal: AbortSignal):
  Promise<DocsLaneRun<DocsIndexRead>> {
  const gen = at.gens.current(docsNodeKey(node));
  return at.flights.join(docsIndexFlightKey(node, gen, sections), signal,
    (flight) => at.read.run(LISTING_JOB, flight,
      async () => believeIndex(at, node, sections, gen, await reader.index({ node }, sections))));
}

/**
 * The node's Docs index for a reader outside the plugin (comments on a document section, spec 2026-11-30 §5: the project's
 * resolved default branch is the index row's `default.name`, the server's own read, never a client's): the cached index while
 * it is fresh, else one read through the projects route's own flight, lane and belief. A lane that could not run it answers
 * as a failure, never as an empty index.
 */
export async function readIndex(reader: DocsReader, at: DocsNodeLanes, node: string, signal: AbortSignal):
  Promise<{ ok: true; answer: DocsIndexOk } | { ok: false }> {
  const sections = at.sectionsAsk();
  const hit = at.caches.index.get(node, sections, at.nowMs());
  if (hit !== undefined) return { ok: true, answer: hit.index };
  const run = await joinIndex(reader, at, node, sections, signal);
  if (run.kind !== 'ran' || !run.value.ok) return { ok: false };
  return { ok: true, answer: run.value.answer };
}

/** `readIndex` on the primary node, as the composition root hands it to the comment destination read: a primary node with no
 *  reader or no lanes answers as a failure (the owner cannot be measured), never as an empty index. */
export function readPrimaryIndex(readers: DocsNodes<DocsReader>, lanes: DocsNodes<DocsNodeLanes>, signal: AbortSignal):
  Promise<{ ok: true; answer: DocsIndexOk } | { ok: false }> {
  const reader = readers.byNode.get(readers.primary);
  const at = lanes.byNode.get(readers.primary);
  if (reader === undefined || at === undefined) return Promise.resolve({ ok: false });
  return readIndex(reader, at, readers.primary, signal);
}

/** One whole show of `pin` on the primary node for a section comment's pinned read: booked on the node's read lane at the
 *  pin's class cap (`DOCS_MAX_DOC_BYTES` for Markdown), believed as the file route believes a show, and never cached (no
 *  listing is passed). A lane that did not run it is `version-unreadable`; a failure is `pinnedReadWordOf`'s word; and a
 *  committed show is believed only when its `onRef` measured the commit contained in the ref the pin names (`pinnedRefWordOf`). */
async function pinnedShow(reader: DocsReader, at: DocsNodeLanes, src: DocsSourceId, pin: DocPin, signal: AbortSignal):
  Promise<{ ok: true; bytes: Uint8Array; sha256: string } | { ok: false; word: DocsPinnedReadWord }> {
  const plan = docsShowPlan(pin.path, undefined);
  const ask = { maxBytes: plan.maxBytes, job: plan.job, listedBlob: null };
  const run = await at.read.run(plan.job, signal,
    async () => believeShow(at, src.node, pin, undefined, plan.job, await reader.show(src, pin, ask)));
  if (run.kind !== 'ran') return { ok: false, word: 'version-unreadable' };
  if (!run.value.ok) return { ok: false, word: pinnedReadWordOf(run.value.failure) };
  if (pin.kind === 'committed') {
    const refWord = pinnedRefWordOf(run.value.answer.onRef);
    if (refWord !== null) return { ok: false, word: refWord };
  }
  return { ok: true, bytes: run.value.bytes, sha256: run.value.answer.sha256 };
}

/**
 * The committed whole read of a section comment (spec 2026-11-30 §4; the port is `coord/docCommentsPorts.ts#DocsPinnedRead`,
 * declared by the send door), over the primary node's reader and read lane. A committed pin is read once. A draft pin is read
 * at its pin, which proves its `fp`, then at its head through `committedPinOf` (served ref `refs/heads/<branch>`): only when the
 * two sha256 are equal does it answer that commit's text and the derived pin; otherwise `draft-uncommitted`, and the reader
 * keeps the text. Nothing is cached across pins; a throw, or a node with no reader or lanes, is `version-unreadable`.
 */
export function pinnedReadOver(readers: DocsNodes<DocsReader>, lanes: DocsNodes<DocsNodeLanes>): DocsPinnedRead {
  return {
    read: async (project, pin, signal) => {
      const reader = readers.byNode.get(readers.primary);
      const at = lanes.byNode.get(readers.primary);
      if (reader === undefined || at === undefined) return { ok: false, word: 'version-unreadable' };
      const src: DocsSourceId = { node: readers.primary, project };
      try {
        const opened = await pinnedShow(reader, at, src, pin, signal);
        if (!opened.ok) return opened;
        const committed = committedPinOf(pin);
        if (pin.kind === 'committed') return { ok: true, text: PINNED_TEXT.decode(opened.bytes), committed };
        const head = await pinnedShow(reader, at, src, committed, signal);
        if (!head.ok) return head;
        if (head.sha256 !== opened.sha256) return { ok: false, word: 'draft-uncommitted' };
        return { ok: true, text: PINNED_TEXT.decode(head.bytes), committed };
      } catch {
        return { ok: false, word: 'version-unreadable' };
      }
    },
  };
}

/** The pinned read's text decoder: UTF-8, an invalid sequence read as U+FFFD (the line check and the label see what the
 *  reader's render would). */
const PINNED_TEXT = new TextDecoder('utf-8');

/**
 * The Overlord's documents reader door's reads (Overlord W2r PR 1, C94; the port is `coord/overlordReaderPorts.ts#OverlordDocsRead`,
 * declared by the door), over the primary node's reader and lanes. No reader of its own: the index is `readPrimaryIndex` (the
 * projects route's flight, cache and belief), the tree is `readTree` (the tree route's flight, lane and belief, and the Docs
 * reader's own ref resolution), and the file is `pinnedReadOver`'s committed whole read. A failure is the reader's own word,
 * unchanged; a lane that did not run the tree answers its own busy body, and a requester gone before it ran answers the read
 * lane's busy body (`docsBusyBody`). A read it cannot make at all is `docsUnreadBody`'s. This file quotes no failure word (the
 * docs ring). The outside folders' readers are never handed here, so no folder is reachable through it.
 */
export function overlordDocsReadOver(readers: DocsNodes<DocsReader>, lanes: DocsNodes<DocsNodeLanes>): OverlordDocsRead {
  const pinned = pinnedReadOver(readers, lanes);
  const failureOf = (b: DocsFailureBody): OverlordDocsFailure =>
    ({ ok: false, failure: b.failure, ...(b.detail === undefined ? {} : { detail: b.detail }) });
  return {
    index: async (signal) => {
      const r = await readPrimaryIndex(readers, lanes, signal);
      return r.ok ? r : failureOf(docsUnreadBody('the Docs index could not be read'));
    },
    tree: async (project, ref, signal) => {
      const reader = readers.byNode.get(readers.primary);
      const at = lanes.byNode.get(readers.primary);
      if (reader === undefined || at === undefined) return failureOf(docsUnreadBody('no Docs reader on the primary node'));
      const run = await readTree(reader, at, { node: readers.primary, project }, ref, signal);
      if (run.kind === 'busy') return failureOf(run.body);
      if (run.kind === 'abandoned') return failureOf(docsBusyBody('read'));
      if (!run.value.ok) return failureOf(run.value);
      return { ok: true, answer: run.value.answer };
    },
    file: async (project, pin, signal) => {
      // The port takes a committed pin only. A draft pin handed in all the same is never read: the pinned read would answer a
      // draft whose bytes equal its head, and this door serves committed content only (review 4837 F2).
      if ((pin as DocPin).kind !== 'committed') return { ok: false, failure: 'draft-uncommitted' };
      const r = await pinned.read(project, pin, signal);
      return r.ok ? { ok: true, text: r.text } : { ok: false, failure: r.word };
    },
  };
}

/** A believed tree's 200 body: the tree as ccd answered it, and L1's `refreshDue` over it. */
function treeResponse(tree: DocsTreeOk): DocsTreeResponse {
  return { ok: true, tree, refreshDue: refreshDue(tree) };
}

/** Send L1's file representation: a refusal as its failure body, JSON as it is (the response policy makes it
 *  `no-store`), raster bytes with L1's MIME type and `Cache-Control`, exactly those bytes. */
function sendFile(reply: FastifyReply, out: DocsFileReply | DocsFolderFileReply): FastifyReply {
  if (out.kind === 'refuse') return sendDocsFailure(reply, out.body);
  if (out.kind === 'json') return reply.send(out.body);
  return reply.code(200).type(out.mime).header('cache-control', out.cacheControl)
    .send(Buffer.from(out.bytes.buffer, out.bytes.byteOffset, out.bytes.byteLength));
}

/**
 * The docs reads (section 3.4; the range read, X2 P1), on the docs plugin's own instance, each with `exposeHeadRoute: false`
 * (refinement (c): a HEAD would run the whole GET for a discarded body), and an `onClose` that closes every node's
 * read and fetch lane, so a closing server answers every queued job `docs-busy` instead of leaving it to its wait.
 * Each handler parses `:project` and the query with L1's parsers (a refusal is sent before any exec), probes its
 * cache, joins its flight, and books the read lane; every failure body is sent verbatim. The history read has no
 * cache to probe: it goes straight to its flight and the read lane.
 */
export function registerDocsReadRoutes(app: FastifyInstance, readers: DocsNodes<DocsReader>,
  lanes: DocsNodes<DocsNodeLanes>, programmeFacts: DocsProgrammeFacts = DOCS_PROGRAMME_FACTS_NONE): void {
  const node = readers.primary;
  const reader = forNode(readers, node, 'reader');
  const at = forNode(lanes, node, 'lanes');

  app.addHook('onClose', async () => {
    for (const each of lanes.byNode.values()) {
      each.read.close();
      each.fetch.close();
    }
  });

  app.get('/api/docs/projects', { exposeHeadRoute: false }, async (req, reply) => {
    const q = parseDocsApiQuery('projects', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const sections = at.sectionsAsk();
    const hit = at.caches.index.get(node, sections, at.nowMs());
    if (hit !== undefined) {
      const cached: DocsProjectsResponse = { ok: true, index: hit.index, cacheAgeMs: hit.ageMs };
      return reply.send(cached);
    }
    const run = await joinIndex(reader, at, node, sections, clientGone(reply));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    const fresh: DocsProjectsResponse = { ok: true, index: run.value.answer, cacheAgeMs: null };
    return reply.send(fresh);
  });

  app.get('/api/docs/:project/tree', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('tree', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const { ref } = q.req as TreeRequest;
    const run = await readTree(reader, at, { node, project: p.project }, ref, clientGone(reply));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    return reply.send(treeResponse(run.value.answer));
  });

  app.get('/api/docs/:project/history', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('history', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const { ask } = q.req as HistoryRequest;
    const src: DocsSourceId = { node, project: p.project };
    const run = await at.flights.join(docsLogFlightKey(node, src.project, ask), clientGone(reply),
      (flight) => at.read.run(HISTORY_JOB, flight, async () => believeLog(await reader.log(src, ask))));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    const body: DocsHistoryResponse = { ok: true, log: run.value.answer };
    return reply.send(body);
  });

  // W88 (spec 2026-12-02 section 2.2): which branches carry one path. The parse refuses before any read; the read is
  // `readWhere`'s (its cache, flight and lane booking), which the programme read shares.
  app.get('/api/docs/:project/where', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('where', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const { section, path } = q.req as WhereRequest;
    const src: DocsSourceId = { node, project: p.project };
    const run = await readWhere(reader, at, src, section, path, clientGone(reply));
    if (run.kind === 'cached') {
      const cached: DocsWhereResponse = { ok: true, where: run.answer, cacheAgeMs: run.ageMs };
      return reply.send(cached);
    }
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    const fresh: DocsWhereResponse = { ok: true, where: run.value.answer, cacheAgeMs: null };
    return reply.send(fresh);
  });

  // X2 P1 (spec 4.3): one file read in frames. The query parser and `docsRangePlan` refuse before any exec; a prepare and a
  // frame each join their own flight and book the read lane with the plan's job. Nothing is cached here: the snapshot is
  // ccd's own, and the answer is `no-store` like every JSON.
  app.get('/api/docs/:project/range', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('range', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const plan = docsRangePlan((q.req as RangeRequest).query);
    if (!plan.ok) return sendDocsFailure(reply, plan);
    const { target, frame, job } = plan;
    const src: DocsSourceId = { node, project: p.project };
    return serveRange(at, reply, docsRangeFlightKey(node, src.project, target, frame), job, frame, {
      prepare: () => reader.range.prepare(src, target),
      frame: (ask) => reader.range.frame(src, target, ask),
    }, sendDocsFailure);
  });

  app.get('/api/docs/:project/file', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('file', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const { pin } = q.req as FileRequest;
    const src: DocsSourceId = { node, project: p.project };
    const listed = listedOf(at, src, pin);
    if (pin.kind === 'committed' && listed !== undefined) {
      const ageMs = at.caches.listing.servedRefAgeMs(node, src.project, pin.commit, pin.servedRef, at.nowMs());
      const hit = docsCacheVerdict(listed.file, ageMs).eligible
        ? at.caches.blobs.get(node, listed.repoKey, listed.file.blob) : undefined;
      if (hit !== undefined) {
        return sendFile(reply,
          docsFileReply(pin, docsCacheHitAnswer(hit.answer, pin, listed.file.blob), hit.bytes, 'cache'));
      }
    }
    const run = await joinShow(reader, at, src, pin, listed, clientGone(reply));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    return sendFile(reply, docsFileReply(pin, run.value.answer, run.value.bytes, 'ccd'));
  });

  // W96 (spec 2026-12-03 section 5.1): one programme's documents. The parse and the slug gate refuse before any read; a box
  // that does not serve the seventh section answers its word with no exec; a micro-cache hit answers with no read; otherwise
  // one flight per key reads the listings, the ledger and the lookups, each through its own flight and lane booking, and
  // the L1 deciders of `programmeSet.ts` decide every step.
  app.get('/api/docs/:project/programme', { exposeHeadRoute: false }, async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const q = parseDocsApiQuery('programme', req.query as DocsQuery);
    if (!q.ok) return sendDocsFailure(reply, q);
    const { slug, ref } = q.req as ProgrammeRequest;
    const gate = programmeSlugGate(slug);
    if (!gate.ok) return sendDocsFailure(reply, gate);
    const served = at.sectionsV3();
    if (served !== 'supported') return sendDocsFailure(reply, { ok: false, failure: served });
    const src: DocsSourceId = { node, project: p.project };
    const key = docsProgrammeFlightKey(node, src.project, slug, ref, at.gens.current(docsProjectKey(node, src.project)));
    const hit = at.caches.programme.get(key, at.nowMs());
    if (hit !== undefined) {
      const cached: DocsProgrammeResponse = { ok: true, programme: hit.answer, cacheAgeMs: hit.ageMs };
      return reply.send(cached);
    }
    const run = await at.flights.join(key, clientGone(reply), async (flight) => {
      const got = await readProgramme(reader, at, programmeFacts, src, slug, ref, flight);
      if (got.kind === 'ran' && got.value.ok && docsProgrammeCacheable(got.value.answer)) {
        at.caches.programme.set(key, got.value.answer, at.nowMs());
      }
      return got;
    });
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendDocsFailure(reply, run.value);
    const fresh: DocsProgrammeResponse = { ok: true, programme: run.value.answer, cacheAgeMs: null };
    return reply.send(fresh);
  });
}

/** The listing map's row for a committed pin (the file route's size and blob), or nothing for a draft. */
function listedOf(at: DocsNodeLanes, src: DocsSourceId, pin: DocPin): DocsListedRow | undefined {
  return pin.kind === 'committed'
    ? at.caches.listing.lookup(src.node, src.project, pin.commit, pin.section, pin.path) : undefined;
}

/** One show (section 6.4): its plan from the known size, then one flight per (pin, cap) that books the plan's job on the read
 *  lane, the answer believed once inside it. The file route (after its blob-cache check) and the programme read's ledger
 *  show both read through it. */
function joinShow(reader: DocsReader, at: DocsNodeLanes, src: DocsSourceId, pin: DocPin,
  listed: DocsListedRow | undefined, signal: AbortSignal): Promise<DocsLaneRun<DocsShowRead>> {
  const draftSize = pin.kind === 'draft' ? at.caches.draftSizes.get(src.node, pin.fp) : undefined;
  const plan = docsShowPlan(pin.path, docsKnownSize(pin, listed?.file, draftSize));
  const ask = { maxBytes: plan.maxBytes, job: plan.job, listedBlob: listed?.file.blob ?? null };
  return at.flights.join(docsShowFlightKey(src.node, src.project, pin, plan.maxBytes), signal,
    (flight) => at.read.run(plan.job, flight,
      async () => believeShow(at, src.node, pin, listed, plan.job, await reader.show(src, pin, ask))));
}

/** The programme read's answer before the reply: its answer, or the failure body of the step that decided it. */
type DocsProgrammeRead = { ok: true; answer: DocsProgrammeOk } | DocsFailureBody;

/** A lookup's run as the deciders read it: a believed or cached where answer is L1's `programmeLookupFind`, a failure or a
 *  full lane its word. `null` is an abandoned lookup, which abandons the read. */
function lookupOf(run: DocsWhereRun): ProgrammeLookup | null {
  if (run.kind === 'abandoned') return null;
  if (run.kind === 'cached') return programmeLookupFind(run.answer);
  if (run.kind === 'busy') return { kind: 'failed', word: run.body.failure };
  return run.value.ok ? programmeLookupFind(run.value.answer) : { kind: 'failed', word: run.value.failure };
}

/**
 * One programme read (spec 2026-12-03 section 5.1), inside its flight. It decides nothing: the view's listing (and under
 * `?ref=` the default listing, read together), `programmeLedgerStep`, the ledger's show by its pin and the scan (memoised by
 * blob for a committed ledger), `programmeDocSet`, the facts and the set again when the set says `pinNeeded`, the lookups
 * through `readWhere` (issued together), and `programmeAnswer`; with no ledger, the ledger's own lookup and
 * `programmeNoLedgerAnswer`. A sub-read the lane could not take answers its busy body; one every requester left abandons.
 */
async function readProgramme(reader: DocsReader, at: DocsNodeLanes, facts: DocsProgrammeFacts, src: DocsSourceId,
  slug: string, ref: DocsRefSpec | null, signal: AbortSignal): Promise<DocsLaneRun<DocsProgrammeRead>> {
  const [viewRun, defaultRun] = await Promise.all([
    readTree(reader, at, src, ref, signal),
    ref === null ? Promise.resolve(null) : readTree(reader, at, src, null, signal),
  ]);
  if (viewRun.kind !== 'ran') return viewRun;
  if (defaultRun !== null && defaultRun.kind === 'abandoned') return defaultRun;
  const tree = viewRun.value;
  const view: ProgrammeStepView | DocsFailureBody = tree.ok
    ? { ok: true, entries: tree.answer.entries, drafts: tree.answer.drafts, mode: ref === null ? 'default' : 'ref',
      commit: tree.answer.ref.commit, served: tree.answer.ref.served }
    : tree;
  const defaultListing: ProgrammeDefaultListing = defaultRun === null
    ? (tree.ok ? tree.answer.entries : [])
    : defaultRun.kind === 'busy' ? { state: 'unmeasured', cause: defaultRun.body.failure }
      : defaultRun.value.ok ? defaultRun.value.answer.entries : { state: 'unmeasured', cause: defaultRun.value.failure };
  const step = programmeLedgerStep(slug, view, defaultListing);
  if (step.kind === 'refuse') return { kind: 'ran', value: step.body };
  if (step.kind === 'lookup') {
    const place = programmeLedgerPlace(slug);
    const lookup = lookupOf(await readWhere(reader, at, src, place.section, place.path, signal));
    if (lookup === null) return { kind: 'abandoned' };
    return { kind: 'ran', value: programmeNoLedgerAnswer(lookup, () => facts.read(slug), src.project) };
  }
  if (view.ok !== true) return { kind: 'ran', value: view };
  const scanned = await scanLedger(reader, at, src, step.pin, step.blob, signal);
  if (scanned.kind !== 'ran') return scanned;
  if (!scanned.value.ok) return { kind: 'ran', value: scanned.value };
  const listing = { entries: view.entries, drafts: view.drafts, mode: view.mode };
  const input = { slug, refs: scanned.value.scan, view: listing, defaultListing };
  let set = programmeDocSet({ ...input, pin: 'not-needed-yet' });
  let read: DocsProgrammeFactsAnswer | null = null;
  if (set.pinNeeded) {
    read = facts.read(slug);
    set = programmeDocSet({ ...input, pin: programmePin(read, src.project) });
  }
  const asks = programmeLookups(set);
  const runs = await Promise.all(asks.map((l) => readWhere(reader, at, src, l.section, l.path, signal)));
  const lookups: ProgrammeLookupResult[] = [];
  for (const [i, l] of asks.entries()) {
    const result = lookupOf(runs[i]);
    if (result === null) return { kind: 'abandoned' };
    lookups.push({ section: l.section, path: l.path, result });
  }
  const ledger = { served: view.served, commit: view.commit, draft: step.pin.kind === 'draft' };
  return { kind: 'ran', value: { ok: true, answer: programmeAnswer(set, lookups, ledger, read, src.project, slug) } };
}

/** The ledger's show and its scan. A committed ledger's scan is memoised by its blob (a blob never changes); a draft's never
 *  is. The show is believed as the file route believes it, and a failed show answers its own body. */
async function scanLedger(reader: DocsReader, at: DocsNodeLanes, src: DocsSourceId, pin: DocPin, blob: string | null,
  signal: AbortSignal): Promise<DocsLaneRun<{ ok: true; scan: LedgerScan } | DocsFailureBody>> {
  const memo = blob === null ? undefined : at.caches.ledgerScans.get(blob);
  if (memo !== undefined) return { kind: 'ran', value: { ok: true, scan: memo } };
  const run = await joinShow(reader, at, src, pin, listedOf(at, src, pin), signal);
  if (run.kind !== 'ran') return run;
  if (!run.value.ok) return { kind: 'ran', value: run.value };
  const text = Buffer.from(run.value.bytes).toString('utf8');
  const scan = ledgerScan(sourceLines(text), PROGRAMME_SCAN_OPTIONS);
  if (blob !== null) at.caches.ledgerScans.set(blob, scan);
  return { kind: 'ran', value: { ok: true, scan } };
}

// ===== Task 7: the refresh (section 3.4's refresh flow, section 6.4; refinement (m)) =====

/** What one refresh flight's fetch half came to: L1's verdict over the fetch (`refuse`, or a `half` to carry), or
 *  `abandoned`: every requester left before the fetch started, so no fetch ran and nothing settled. */
type RefreshFetchOutcome = DocsRefreshHalf | { kind: 'abandoned' };

/** An ok fetch the adapter passed, believed only after `docsAnswerShape` (refinement (f); W2's carry names the fetch
 *  answer too): one nested past the bound would throw at reply serialisation. A failure is handed back as it came. */
function believeFetch(got: DocsFetchRun): DocsFetchRun {
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-fetch', got.answer);
  if (!shape.ok) {
    console.warn('ccrc-server: docs fetch answer failed its shape check');
    return shape;
  }
  return got;
}

/** A refresh's fetch half has settled, ran, failed or skipped (refinement (m)): bump the project's generation, so
 *  the tree read that follows starts a NEW flight and never joins one begun before the fetch (section 3.4, section
 *  6.4); bump the node's generation, so no index begun before the fetch is joined or cached after it; and drop the
 *  node's index micro-cache (section 6.5). */
function fetchSettled(at: DocsNodeLanes, src: DocsSourceId): void {
  at.gens.bump(docsProjectKey(src.node, src.project));
  at.gens.bump(docsNodeKey(src.node));
  at.caches.index.drop(src.node);
}

/**
 * One refresh flight's fetch half (section 6.4: a refresh joins by (node, project, branch)): book the project's
 * fetch-lane key, believe the answer, and take L1's verdict (`docsRefreshFetchHalf`) over the answer or over the
 * lane's own `docs-busy` body. A half that settled is marked HERE, inside the flight, once per fetch and before any
 * joiner reads its tree, so every joiner of one fetch reads the same new generation. A refusal settles nothing.
 */
async function fetchHalf(fetcher: DocsFetcher, at: DocsNodeLanes, src: DocsSourceId, branch: string | null,
  flight: AbortSignal): Promise<RefreshFetchOutcome> {
  const run = await at.fetch.run(docsProjectKey(src.node, src.project), flight,
    async () => believeFetch(await fetcher.fetch(src, branch)));
  if (run.kind === 'abandoned') return run;
  const half = docsRefreshFetchHalf(run.kind === 'busy' ? run.body : run.value);
  if (half.kind === 'half') fetchSettled(at, src);
  return half;
}

/** The tree half of a refresh's 200 (section 3.5's `DocsRefreshResponse.tree`): a believed tree's response, or the
 *  failure body as it came, the read lane's own `docs-busy` included (a body here, never a status). */
function treeHalf(run: Exclude<DocsLaneRun<DocsTreeRead>, { kind: 'abandoned' }>): DocsTreeResponse | DocsFailureBody {
  if (run.kind === 'busy') return run.body;
  return run.value.ok ? treeResponse(run.value.answer) : run.value;
}

/**
 * The refresh (section 3.4's refresh flow; refinement (m)): the ONLY docs registration that receives a fetcher
 * (section 2 (g)'s wall 1). In order:
 * 1. `:project` and the body through L1's parsers (`parseDocsProjectParam`, `parseDocsRefreshBody`): a refusal is
 *    sent with its own status before any exec. A `text/plain` body reaches the handler as a string and is refused
 *    here; a body Fastify itself refuses is answered by the plugin's error handler (Task 3).
 * 2. `fetchBranchFor(ref)`: `skipped` (a local ref) settles at once with no exec; `fetch` joins the refresh flight
 *    of (node, project, branch), whose starter books the fetch lane (`fetchHalf`). A refusal before any exec (the
 *    gate's `caps-unknown` or `unsupported`, the fetch lane's `docs-busy`) is the whole answer, with its own status
 *    and `Retry-After`; `abandoned` ends the request unanswered.
 * 3. A failed half logs `ccrc-server: docs <reason> refresh of <project> failed: <word>` when `docsLogDue` says so
 *    for that word; `reason` changes nothing else.
 * 4. The tree half: `readTree` at the generation the settle bumped, so it never joins a flight begun before the
 *    fetch; the index micro-cache is dropped again once it completes.
 * 5. L1's `docsRefreshAnswer` over the two halves: a skipped fetch whose tree half was refused before any exec is
 *    the whole answer, with that word's own status and `Retry-After` (no exec ran at all); otherwise 200 `{ok: true,
 *    fetch, tree}`: each half carries its own word, and a failed fetch never replaces the listing.
 */
export function registerDocsRefreshRoute(app: FastifyInstance, readers: DocsNodes<DocsReader>,
  fetchers: DocsNodes<DocsFetcher>, lanes: DocsNodes<DocsNodeLanes>): void {
  const node = readers.primary;
  const reader = forNode(readers, node, 'reader');
  const fetcher = forNode(fetchers, node, 'fetcher');
  const at = forNode(lanes, node, 'lanes');
  const lastLogged = new Map<string, number>();

  const logFailed = (reason: DocsRefreshRequest['reason'], project: string, failure: DocsFailureBody): void => {
    const now = at.nowMs();
    if (!docsLogDue(lastLogged.get(failure.failure), now)) return;
    lastLogged.set(failure.failure, now);
    console.warn(`ccrc-server: docs ${reason} refresh of ${project} failed: ${failure.failure}`);
  };

  app.post('/api/docs/:project/refresh', async (req, reply) => {
    const p = parseDocsProjectParam((req.params as DocsParams).project);
    if (!p.ok) return sendDocsFailure(reply, p);
    const body = parseDocsRefreshBody(req.body);
    if (!body.ok) return sendDocsFailure(reply, body);
    const { ref, reason } = body.req;
    const src: DocsSourceId = { node, project: p.project };
    const gone = clientGone(reply);
    const plan = fetchBranchFor(ref);
    let fetch: DocsRefreshFetch;
    if (plan.kind === 'skipped') {
      fetchSettled(at, src);
      fetch = DOCS_REFRESH_SKIPPED;
    } else {
      const fetched = await at.flights.join(docsRefreshFlightKey(node, src.project, plan.branch), gone,
        (flight) => fetchHalf(fetcher, at, src, plan.branch, flight));
      if (fetched.kind === 'abandoned') return abandon(reply);
      if (fetched.kind === 'refuse') return sendDocsFailure(reply, fetched.body);
      fetch = fetched.fetch;
    }
    if (fetch.state === 'failed') logFailed(reason, src.project, fetch.failure);
    const tree = await readTree(reader, at, src, ref, gone);
    at.caches.index.drop(node);
    if (tree.kind === 'abandoned') return abandon(reply);
    const answer = docsRefreshAnswer(fetch, treeHalf(tree));
    if (answer.kind === 'refuse') return sendDocsFailure(reply, answer.body);
    return reply.send(answer.body);
  });
}

// ===== X2 P2.3: the outside-folder doors (spec 4.1 and 7) =====

/** What the folder READ doors need of the composition root: the sign-in state (`dark` or `armed`, read per request so a test
 *  or a re-arm is seen) and whether a request carries a session. Readers only: this file imports no coordination module and
 *  measures nothing itself. */
export interface DocsFolderReadDeps {
  signIn: () => DocsSignIn;
  hasSession: (req: FastifyRequest) => boolean;
}

/** What the registry doors (Add and Remove) need: the same two, and the account gate the Add door asks, with its step-up. */
export interface DocsFolderRegistryDeps extends DocsFolderReadDeps {
  gate: AccountGate;
}

/** A refusal as a folder door sends it: L1's `docsFolderFailureBody` over the body, so only the word and the structured
 *  fields leave, and no free text (`detail`, `stderrHead`, `cause`, ...) that could carry a path. */
function sendFolderFailure(reply: FastifyReply, body: DocsFailureBody): FastifyReply {
  return sendDocsFailure(reply, docsFolderFailureBody(body));
}

/** The `:label` parameter, read by L1's parser alone. */
type FolderParams = Readonly<{ label?: unknown }>;
type FolderFileRequest = Extract<DocsApiRequest, { route: 'folder-file' }>;
type FolderRangeRequest = Extract<DocsApiRequest, { route: 'folder-range' }>;

/** An ok folder tree is already held to its shape and its label by the adapter; nothing more is believed here. A folder show
 *  the adapter passed, believed only after `docsAnswerShape` and `docsShowBound`, as a project show is. Log lines name the
 *  label only, never a path. A failure is handed back as it came. */
function believeFolderShow(label: string, job: DocsJob, got: DocsFolderShowRead): DocsFolderShowRead {
  if (!got.ok) return got;
  const shape = docsAnswerShape('docs-folder-read', got.answer);
  if (!shape.ok) {
    console.warn(`ccrc-server: docs folder ${label} show answer failed its shape check`);
    return shape;
  }
  const bound = docsShowBound(job, got.bytes);
  if (!bound.ok) {
    console.warn(`ccrc-server: docs folder ${label} show answer over the bound the server asked for`);
    return bound;
  }
  return got;
}

/** One listing of the folder registry: through its own flight (keyed on the registry's generation) and the read lane. The
 *  Docs folder list doors and `readPrimaryFolderList` both list through it, so a request of either joins the other's flight. */
function listFolders(folders: DocsFolderReader, at: DocsNodeLanes, node: string, signal: AbortSignal): Promise<DocsLaneRun<DocsFolderListRead>> {
  const gen = at.gens.current(docsFolderKey(node, ''));
  return at.flights.join(docsFolderListFlightKey(node, gen), signal,
    (flight) => at.read.run(LISTING_JOB, flight, () => folders.list({ node })));
}

/** The folder listing on the primary node, as the composition root hands it to page memory's folder doors: the list through
 *  the Docs folder list door's own flight and the read lane. A primary node with no folder reader or no lanes, or a lane that
 *  did not run the listing (`busy`, or `abandoned`), answers null: not measured, never an empty list. A listing that ran and
 *  failed answers the reader's own failure. */
export async function readPrimaryFolderList(readers: DocsNodes<DocsFolderReader>, lanes: DocsNodes<DocsNodeLanes>, signal: AbortSignal):
  Promise<DocsFolderListRead | null> {
  const folders = readers.byNode.get(readers.primary);
  const at = lanes.byNode.get(readers.primary);
  if (folders === undefined || at === undefined) return null;
  const run = await listFolders(folders, at, readers.primary, signal);
  return run.kind === 'ran' ? run.value : null;
}

/**
 * The five outside-folder READ doors (X2 P2.3; spec 4.1 and 7), on the docs plugin's own instance, so the marker header check
 * and the response policy apply. It takes the readers and the lanes and NO registry: no read handler has a write in scope
 * (the type wall `docs-folder-routes.test.ts` pins, as row 49 pins `registerDocsReadRoutes`). Like every docs handler this
 * one decides nothing: the label and the queries and the range plan are L1's, and the sign-in verdict is L1's
 * `folderReadGate`, asked FIRST on every door (the two listings and the three folder reads), so a dark box or a request
 * without a session is refused before any exec. NO answer, error body or log line carries a folder's absolute path but
 * `GET /api/docs-folders/paths`: bodies are built from known fields (L1), refusals carry no free text, and log lines name
 * the label only.
 */
export function registerDocsFolderReadRoutes(app: FastifyInstance, readers: DocsNodes<DocsFolderReader>,
  lanes: DocsNodes<DocsNodeLanes>, deps: DocsFolderReadDeps): void {
  const node = readers.primary;
  const folders = forNode(readers, node, 'folder reader');
  const at = forNode(lanes, node, 'lanes');

  /** The folder read gate, asked first: `null` lets the door go on, otherwise the refusal is already sent. */
  const refusedRead = (req: FastifyRequest, reply: FastifyReply): FastifyReply | null => {
    const verdict = folderReadGate(deps.signIn(), deps.hasSession(req));
    if (verdict === 'allow') return null;
    return sendFolderFailure(reply, folderGateRefusal(verdict));
  };

  /** One listing of the registry, through its own flight and the read lane. */
  const listed = async (reply: FastifyReply): Promise<Exclude<DocsLaneRun<DocsFolderListRead>, { kind: 'abandoned' }> | null> => {
    const run = await listFolders(folders, at, node, clientGone(reply));
    if (run.kind === 'abandoned') {
      abandon(reply);
      return null;
    }
    return run;
  };

  app.get('/api/docs-folders', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedRead(req, reply);
    if (refused !== null) return refused;
    const q = parseDocsApiQuery('folder-list', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const run = await listed(reply);
    if (run === null) return reply;
    if (run.kind === 'busy') return sendFolderFailure(reply, run.body);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    const body: DocsFoldersLabelsResponse = { ok: true, folders: docsFolderLabelRows(run.value.answer.folders) };
    return reply.send(body);
  });

  // The ONE door whose answer carries an absolute path: Settings' Docs folders section, which names it by `docsApi`.
  app.get('/api/docs-folders/paths', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedRead(req, reply);
    if (refused !== null) return refused;
    const q = parseDocsApiQuery('folder-list', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const run = await listed(reply);
    if (run === null) return reply;
    if (run.kind === 'busy') return sendFolderFailure(reply, run.body);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    const body: DocsFoldersPathsResponse = { ok: true, folders: docsFolderPathRows(run.value.answer.folders) };
    return reply.send(body);
  });

  app.get('/api/docs-folders/:label/tree', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedRead(req, reply);
    if (refused !== null) return refused;
    const l = parseDocsFolderLabel((req.params as FolderParams).label);
    if (!l.ok) return sendFolderFailure(reply, l);
    const q = parseDocsApiQuery('folder-tree', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const id: DocsFolderId = { node, label: l.label };
    const gen = at.gens.current(docsFolderKey(node, id.label));
    const sections = at.sectionsAsk();
    const run = await at.flights.join(docsFolderTreeFlightKey(node, id.label, gen, sections), clientGone(reply),
      (flight) => at.read.run(LISTING_JOB, flight, (): Promise<DocsFolderTreeRead> => folders.tree(id, sections)));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    const body: DocsFolderTreeResponse = { ok: true, tree: docsFolderTreeBody(run.value.answer) };
    return reply.send(body);
  });

  app.get('/api/docs-folders/:label/file', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedRead(req, reply);
    if (refused !== null) return refused;
    const l = parseDocsFolderLabel((req.params as FolderParams).label);
    if (!l.ok) return sendFolderFailure(reply, l);
    const q = parseDocsApiQuery('folder-file', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const { ask } = q.req as FolderFileRequest;
    const id: DocsFolderId = { node, label: l.label };
    const plan = docsShowPlan(ask.path, undefined);
    const gen = at.gens.current(docsFolderKey(node, id.label));
    const run = await at.flights.join(docsFolderShowFlightKey(node, id.label, ask, plan.maxBytes, gen), clientGone(reply),
      (flight) => at.read.run(plan.job, flight,
        async () => believeFolderShow(id.label, plan.job, await folders.show(id, ask, { maxBytes: plan.maxBytes, job: plan.job }))));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    return sendFile(reply, docsFolderFileReply(run.value.answer, run.value.bytes));
  });

  app.get('/api/docs-folders/:label/range', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedRead(req, reply);
    if (refused !== null) return refused;
    const l = parseDocsFolderLabel((req.params as FolderParams).label);
    if (!l.ok) return sendFolderFailure(reply, l);
    const q = parseDocsApiQuery('folder-range', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const plan = docsFolderRangePlan((q.req as FolderRangeRequest).query);
    if (!plan.ok) return sendFolderFailure(reply, plan);
    const { target, frame, job } = plan;
    const id: DocsFolderId = { node, label: l.label };
    const gen = at.gens.current(docsFolderKey(node, id.label));
    return serveRange(at, reply, docsFolderRangeFlightKey(node, id.label, target, frame, gen), job, frame, {
      prepare: () => folders.range.prepare(id, target),
      frame: (ask) => folders.range.frame(id, target, ask),
    }, sendFolderFailure);
  });
}

/**
 * The folder REGISTRY doors, Add and Remove (X2 P2.3; spec 4.1 and 7), registered apart from the reads: this function holds the
 * registry and no reader, the read one holds the readers and no registry. Both run in the FETCH lane, keyed by the folder's
 * generation key (`docsFolderKey`): one write per label at a time, two at once across labels, eight waiting, the wait
 * bounded, as the refresh door's fetch is bounded (the one existing lane that bounds a ccd write; a lane of its own would be
 * a second mechanism for the same job). Each write bumps its label's generation and the registry's after it settles,
 * whatever the outcome (ok, refused, or a throw), so a read flight begun before a write is never joined by a read begun
 * after it.
 * - Add: a widening. The account gate first (dark, an insecure origin, no session, no cap, and the step-up, in its own
 *   order), then the body through L1, then the verb. A refusal body never echoes the path.
 * - Remove: a narrowing, so it works while sign-in is dark and asks no account gate; L1's `folderRemoveGate` still holds an
 *   armed box to a session. The label check applies.
 */
export function registerDocsFolderRegistryRoutes(app: FastifyInstance, registries: DocsNodes<DocsFolderRegistry>,
  lanes: DocsNodes<DocsNodeLanes>, deps: DocsFolderRegistryDeps): void {
  const node = registries.primary;
  const registry = forNode(registries, node, 'folder registry');
  const at = forNode(lanes, node, 'lanes');
  const registryKey = docsFolderKey(node, '');

  /** One write of `label`'s registry entry in the fetch lane, its generations bumped when it settles. */
  const written = <T>(reply: FastifyReply, label: string, write: () => Promise<T>): Promise<DocsLaneRun<T>> => {
    const bump = (): void => {
      at.gens.bump(docsFolderKey(node, label));
      at.gens.bump(registryKey);
    };
    // Only the bump AFTER the write matters: a read begun while it runs may share an older flight (the two are concurrent),
    // and every read begun after it settles must not.
    return at.fetch.run(docsFolderKey(node, label), clientGone(reply), async () => {
      try {
        return await write();
      } finally {
        bump();
      }
    });
  };

  app.post('/api/docs-folders', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: DOCS_FOLDERS_CAP, stepUp: true }).pass) return reply;
    const body = parseDocsFolderAddBody(req.body);
    if (!body.ok) return sendFolderFailure(reply, body);
    const { label, path } = body.req;
    const run = await written(reply, label, () => registry.add({ node }, label, path));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    const sent: DocsFolderAddResponse = { ok: true, label: run.value.answer.label };
    return reply.send(sent);
  });

  app.delete('/api/docs-folders/:label', async (req, reply) => {
    const gate = folderRemoveGate(deps.signIn(), deps.hasSession(req));
    if (gate !== 'allow') return sendFolderFailure(reply, folderGateRefusal(gate));
    const l = parseDocsFolderLabel((req.params as FolderParams).label);
    if (!l.ok) return sendFolderFailure(reply, l);
    const q = parseDocsApiQuery('folder-remove', req.query as DocsQuery);
    if (!q.ok) return sendFolderFailure(reply, q);
    const run = await written(reply, l.label, () => registry.remove({ node }, l.label));
    if (run.kind !== 'ran') return notRan(reply, run);
    if (!run.value.ok) return sendFolderFailure(reply, run.value);
    const sent: DocsFolderRemoveResponse = { ok: true, label: run.value.answer.label, removed: true };
    return reply.send(sent);
  });
}

// ===== X2 P4.3: the docs settings doors (spec 2026-11-18 sections 4.5 and 7) =====

/**
 * What the settings doors need of the composition root: the sign-in state, whether a request carries a session, and the
 * account gate the widening PUT asks (`DocsFolderRegistryDeps`); the store's two functions; and the clock. The store is
 * `CoordStore`'s reader and writer, passed as plain functions, so this file imports no coordination module (the shapes are
 * L0's, `shared/docsTracker.ts`). The synchronous `write` measures the current row, decides widening and invokes the
 * authorization callback only for widening, all in the same transaction. An unreadable row refuses the write.
 */
interface DocsSettingsPorts {
  read: () => DocsSettingsStored;
  write: (settings: DocsSettings, at: number, authorizeWidening: () => boolean) => DocsSettingsStoreWrite;
}
export interface DocsSettingsDeps extends DocsFolderRegistryDeps, DocsSettingsPorts {
  now: () => number;
  /** Would the existing egress masker change this structured value? Measured before trying to store it. */
  maskChanges: (value: unknown) => boolean;
}

/**
 * The two docs settings doors (X2 P4.3; spec 4.5 "Storage", 7), on the docs plugin's own instance, so the marker header
 * check and the response policy apply. Like every docs handler this one decides nothing: the body's shape and the rule
 * checks are L0's `parseDocsSettingsPut`, and what a stored row means is `docsSettingsFromStored`. Refusal bodies are
 * built by L0 or L1 and sent as they came.
 * - GET: settings, with no row meaning empty. The session verdict is L1's `folderRemoveGate`.
 * - PUT: the session verdict, body and egress mask check precede the synchronous store write. The store compares with
 *   its current row inside the transaction and calls the account gate only for widening; removal works dark. Later writes win.
 */
export function registerDocsSettingsRoutes(app: FastifyInstance, deps: DocsSettingsDeps): void {
  /** The session verdict: `null` lets the door go on, otherwise the refusal is already sent. */
  const refusedSession = (req: FastifyRequest, reply: FastifyReply): FastifyReply | null => {
    const verdict = folderRemoveGate(deps.signIn(), deps.hasSession(req));
    return verdict === 'allow' ? null : sendDocsFailure(reply, folderGateRefusal(verdict));
  };

  app.get('/api/docs/settings', { exposeHeadRoute: false }, async (req, reply) => {
    const refused = refusedSession(req, reply);
    if (refused !== null) return refused;
    const stored = docsSettingsFromStored(deps.read());
    if (!stored.ok) {
      console.warn('ccrc-server: docs settings store unreadable');
      return sendDocsFailure(reply, docsSettingsUnreadableBody());
    }
    const body: DocsSettingsResponse = { ok: true, settings: stored.settings };
    return reply.send(body);
  });

  app.put('/api/docs/settings', async (req, reply) => {
    const refused = refusedSession(req, reply);
    if (refused !== null) return refused;
    const put = parseDocsSettingsPut(req.body);
    if (!put.ok) return sendDocsFailure(reply, put);
    const sent: DocsSettingsResponse = { ok: true, settings: put.settings };
    // The structured egress masker walks values, not record keys. Also show it the project names as values,
    // without changing the response shape or inventing a second masking rule.
    const maskProbe = { ...sent, defaultBranchProjects: Object.keys(put.settings.defaultBranches) };
    const masked = docsSettingsMaskRefusal(put.settings, deps.maskChanges(maskProbe));
    if (masked !== null) return sendDocsFailure(reply, masked);
    const wrote = deps.write(put.settings, deps.now(), () => deps.gate(req, reply, { cap: null, stepUp: true }).pass);
    if (wrote.kind === 'denied') return reply;
    if (wrote.kind !== 'written') {
      console.warn('ccrc-server: docs settings store unreadable');
      return sendDocsFailure(reply, docsSettingsUnreadableBody());
    }
    return reply.send(sent);
  });
}

// ===== X5 A2.3: the artifact tier's console doors (spec 2026-11-19 sections 3.2 and 3.3) =====

/** What the artifact doors need of the composition root: the account gate, the sign-in state (read per request), the tier's
 *  config and listener state (the listener's is `null` when the tier is off), the capability store (`null` when it is off), the
 *  console's origin (an origin a page may confirm shares no host with it) and whether the egress mask would alter an answer. */
export interface DocsArtifactDeps {
  gate: AccountGate;
  signIn: () => DocsSignIn;
  tier: ArtifactConfig;
  listener: ArtifactListenerState | null;
  store: ArtifactStore | null;
  consoleOrigin: string;
  /** The clock the route reads for a mint's PROVISIONAL expiry, the one the mask check sees. Absent means `Date.now`, the clock
   *  the composition root builds its store over; a root that builds the store over another passes it. The store reads its own
   *  clock again when it makes the record, so the two readings can differ by the milliseconds between them; the answer sent
   *  carries the store's `expiresAt`. */
  clock?: () => number;
  maskChanges: (answer: unknown) => boolean;
}

/** The mint's tree port over the console's own tree read (`readTree`), so a mint shares the console's read lane, flight and
 *  cache. The ref is L1's (`artifactTreeRef`). It never throws: a lane that is busy or closed, a client that left, a failed
 *  read and a thrown one each answer `{ok: false}` with a docs failure body. */
function artifactTree(reader: DocsReader, at: DocsNodeLanes, node: string): ArtifactTree {
  return {
    read: async (project, pin, signal) => {
      const ref = artifactTreeRef(pin);
      if (!ref.ok) return { ok: false, detail: ref };
      try {
        const run = await readTree(reader, at, { node, project }, ref.ref, signal);
        if (run.kind === 'busy') return { ok: false, detail: run.body };
        if (run.kind === 'abandoned') return { ok: false, detail: docsBusyBody('read') };
        return run.value.ok ? { ok: true, tree: run.value.answer } : { ok: false, detail: run.value };
      } catch {
        return { ok: false, detail: artifactTreeDefect() };
      }
    },
  };
}

/** What an artifact exec that threw is called to `artifactReadWord`: no docs failure word, so it answers `unreadable`. */
const ARTIFACT_EXEC_THREW = 'exec-threw';

/** The answer of a finished read. */
const ARTIFACT_READ_DONE = Object.freeze({ ok: true } as const);

/**
 * One artifact exec booked on the node's read lane (X5 A3.3): the lane runs `exec` as a job of the caller's (an artifact job), with
 * the caller's `signal`. It answers the believed value, or the docs failure word of whatever kept it from one: the lane's own
 * `docs-busy` (a busy lane, a closed one or an abandoned job), the failure body's word, or an exec that threw. It never throws.
 */
async function artifactExec<T extends { ok: true }>(at: DocsNodeLanes, job: DocsJob, signal: AbortSignal,
  exec: () => Promise<T | DocsFailureBody>): Promise<{ ok: true; value: T } | { ok: false; failure: string }> {
  try {
    const run = await at.read.run(job, signal, exec);
    if (run.kind !== 'ran') return { ok: false, failure: docsBusyBody('read').failure };
    const got = run.value;
    return got.ok ? { ok: true, value: got } : { ok: false, failure: got.failure };
  } catch {
    return { ok: false, failure: ARTIFACT_EXEC_THREW };
  }
}

/**
 * The artifact content door's bytes port over the console's own docs reads (X5 A3.3, spec section 5; D-9136: a closure here, because
 * `ccdsource.ts` is L3 and books no lane). Every exec is a job of source `artifact` on the primary node's shared read lane, run through
 * the same reader checks the console's reads pass (`believeShow`, `believeRangePrepare` and `believeRangeFrame`), and the read always
 * names the capability's pinned version (`ArtifactReadAt`), never the tree's tip. A file at most `DOCS_LANE_LARGE_RAW` is one show,
 * read whole and cut to the range; a larger one is a prepare and then frames, each handed to the sink only after it has passed its
 * checks and its size is the manifest's, and the next frame read only once the sink has answered. Nothing is cached, and no log line
 * is written beyond the `believe*` helpers' (which name no path). It decides nothing: every pin, plan, size and word is L1's.
 */
export function artifactBytes(readers: DocsNodes<DocsReader>, lanes: DocsNodes<DocsNodeLanes>): ArtifactBytes {
  const node = readers.primary;
  const reader = forNode(readers, node, 'reader');
  const at = forNode(lanes, node, 'lanes');
  const source = (project: string): DocsSourceId => ({ node, project });

  return {
    prepare: async (where, entry, signal): Promise<ArtifactPrepareAnswer> => {
      try {
        const target = artifactRangeTarget(where, entry);
        if (target === null) return ARTIFACT_UNREADABLE;
        const plan = docsRangePlan({ target, frame: null });
        if (!plan.ok) return { ok: false, error: artifactReadWord('prepare', plan.failure) };
        const src = source(where.project);
        const run = await artifactExec(at, artifactJob(plan.job), signal,
          async () => believeRangePrepare(await reader.range.prepare(src, target)));
        if (!run.ok) return { ok: false, error: artifactReadWord('prepare', run.failure) };
        const sized = artifactSizeWord('prepare', run.value.answer.size, entry.size);
        return sized === null ? { ok: true, snapshot: run.value.answer.snapshot } : { ok: false, error: sized };
      } catch {
        return { ok: false, error: artifactReadWord('prepare', ARTIFACT_EXEC_THREW) };
      }
    },

    read: async (where, entry, range, snapshot, sink, signal): Promise<ArtifactReadAnswer> => {
      try {
        if (!artifactRangeFits(range, entry.size)) return ARTIFACT_UNREADABLE;
        const src = source(where.project);
        if (snapshot === null) {
          const pin = artifactShowPin(where, entry);
          if (pin === null) return ARTIFACT_UNREADABLE;
          const job = artifactShowJob(entry.size);
          const ask = { maxBytes: entry.size, job, listedBlob: artifactListedBlob(entry) };
          // No listing is passed: the manifest's pin, not the listing map, names this entry's blob, so the blob cache is never filled
          // from an artifact read.
          const run = await artifactExec(at, job, signal,
            async () => believeShow(at, node, pin, undefined, job, await reader.show(src, pin, ask)));
          if (!run.ok) return { ok: false, error: artifactReadWord('show', run.failure) };
          const sized = artifactSizeWord('show', run.value.bytes.length, entry.size);
          if (sized !== null) return { ok: false, error: sized };
          await sink(run.value.bytes.subarray(range.start, range.end + 1));
          return ARTIFACT_READ_DONE;
        }
        const target = artifactRangeTarget(where, entry);
        if (target === null) return ARTIFACT_UNREADABLE;
        for (let offset = range.start; offset <= range.end;) {
          const frame = { snapshot, offset, length: artifactFrameLength(offset, range.end) };
          const plan = docsRangePlan({ target, frame });
          if (!plan.ok) return { ok: false, error: artifactReadWord('frame', plan.failure) };
          const run = await artifactExec(at, artifactJob(plan.job), signal,
            async () => believeRangeFrame(await reader.range.frame(src, target, frame)));
          if (!run.ok) return { ok: false, error: artifactReadWord('frame', run.failure) };
          const sized = artifactSizeWord('frame', run.value.answer.total, entry.size);
          if (sized !== null) return { ok: false, error: sized };
          if (await sink(Buffer.from(run.value.answer.bytesB64, 'base64')) === 'stop') return ARTIFACT_READ_DONE;
          offset += frame.length;
        }
        return ARTIFACT_READ_DONE;
      } catch {
        return { ok: false, error: artifactReadWord('show', ARTIFACT_EXEC_THREW) };
      }
    },
  };
}

/** A parse failure as the doors send it: this tier's own refusal through `refuseRoute`, the docs parser's body as it came. */
function sendParseFailure(reply: FastifyReply, failure: ArtifactParseFailure): FastifyReply {
  return 'error' in failure ? refuseRoute(reply, failure.error) : sendDocsFailure(reply, failure);
}

/**
 * The five artifact doors (X5 A2.3), on the docs plugin's own instance, so the docs marker check and the response policy apply
 * (and the root gate's origin check for a write). Like every docs handler this one decides nothing: the tier step, the parse,
 * the class, the origins, the pin check, the manifest and every answer are L1's (`artifacts/policy.ts`); this file acts on
 * them. The scope read and the mint share one order, each step's refusal sent as it came:
 * 1. the account gate (`cap: null`, no step-up), which answers `auth-off`, `insecure-origin` and `unauthenticated` itself;
 * 2. the tier: off is `artifact-host-unset`, a listener not listening is `artifact-listener-down`;
 * 3. the parse, before any tree read: `project`, then the pin through the file read's own parser, and for the mint the body;
 * 4. the page's class (`not-html`), and for the mint the origins (`bad-origin`);
 * 5. one tree read through `ArtifactTree`, a failure being `unmeasured`; then L1's `scopeOfTree` over it.
 * The list read is not account-gated and answers `available` with the reason it is not. Revoke and Revoke all are not
 * account-gated either, so they answer while sign-in is dark (a narrowing, as the folder Remove is); with sign-in armed the
 * root gate holds them to a session. A mint's answer is the one place its token is written out: the store keeps a hash, a list
 * row has no URL, and the store draws again while the mask would alter the answer.
 */
export function registerDocsArtifactRoutes(app: FastifyInstance, readers: DocsNodes<DocsReader>, lanes: DocsNodes<DocsNodeLanes>,
  deps: DocsArtifactDeps): void {
  const node = readers.primary;
  const tree = artifactTree(forNode(readers, node, 'reader'), forNode(lanes, node, 'lanes'), node);
  const listenerState = (): ArtifactListenWord | null => deps.listener?.read() ?? null;

  /** Steps 1 and 2: `null` means the refusal is already sent. */
  const admitted = (req: FastifyRequest, reply: FastifyReply) => {
    const gated = deps.gate(req, reply, { cap: null });
    if (!gated.pass) return null;
    const tier = tierStep(deps.tier, listenerState(), deps.store);
    if (!tier.ok) {
      void refuseRoute(reply, tier.error);
      return null;
    }
    return { sessionIdHash: gated.sessionIdHash, cfg: tier.cfg, store: tier.store };
  };

  /** Step 5: the tree read and L1's verdict over it. `ok: false` carries the reply that already answered. */
  const scoped = async (reply: FastifyReply, ask: ArtifactPinAsk):
    Promise<{ ok: true; tree: DocsTreeOk; scope: ManifestScope; gone: AbortSignal } | { ok: false; reply: FastifyReply }> => {
    const signal = clientGone(reply);
    const read = await tree.read(ask.project, ask.pin, signal);
    if (!read.ok) return { ok: false, reply: signal.aborted ? abandon(reply) : refuseRoute(reply, TREE_FAILURE_REFUSAL) };
    const verdict = scopeOfTree(ask.pin, read.tree);
    if (!verdict.ok) return { ok: false, reply: refuseRoute(reply, verdict.error) };
    return { ok: true, tree: read.tree, scope: verdict.scope, gone: signal };
  };

  app.get('/api/docs/artifacts', { exposeHeadRoute: false }, async (_req, reply) => {
    const verdict = artifactAvailability(deps.signIn(), deps.tier, listenerState(), deps.store !== null);
    return reply.send(listAnswer(verdict, deps.store?.list() ?? null));
  });

  app.get('/api/docs/artifacts/scope', { exposeHeadRoute: false }, async (req, reply) => {
    const here = admitted(req, reply);
    if (here === null) return reply;
    const ask = parseScopeQuery(req.query as DocsQuery);
    if (!ask.ok) return sendParseFailure(reply, ask);
    const notHtml = htmlRefusal(ask.pin);
    if (notHtml !== null) return refuseRoute(reply, notHtml);
    const got = await scoped(reply, ask);
    if (!got.ok) return got.reply;
    return reply.send(scopeAnswer(got.scope, here.cfg));
  });

  app.post('/api/docs/artifacts', async (req, reply) => {
    const here = admitted(req, reply);
    if (here === null) return reply;
    const ask = parseMintBody(req.body);
    if (!ask.ok) return sendParseFailure(reply, ask);
    const notHtml = htmlRefusal(ask.pin);
    if (notHtml !== null) return refuseRoute(reply, notHtml);
    const badOrigin = originsRefusal(ask.origins, ownOrigins(deps.consoleOrigin, here.cfg));
    if (badOrigin !== null) return refuseRoute(reply, badOrigin);
    const got = await scoped(reply, ask);
    if (!got.ok) return got.reply;
    // A read that was already running resolves ok whatever the client does: a client that left during it gets no record (it
    // would hold a slot for a token nobody received) and no answer, as the failure arm of `scoped` does.
    if (got.gone.aborted) return abandon(reply);
    const input = capabilityInput(here.sessionIdHash, ask, got.tree, got.scope, ask.origins, ask.windows);
    // The store draws again while `accept` refuses: the answer the operator receives is never one the mask would alter. The
    // check runs over the answer with a PROVISIONAL expiry: this route reads its own clock (`deps.clock`) and computes the expiry
    // the record will have (minted and last used now, with the manifest's uncommitted count as its drafts), and the store reads
    // its own clock again when it makes the record, so the two can differ by the milliseconds between the reads. The answer sent
    // carries the store's `expiresAt`. The mask alters strings only, never a number, so that difference cannot change its verdict.
    const now = (deps.clock ?? Date.now)();
    const expires = expiresAt({ mintedAt: now, lastAt: now, drafts: got.scope.uncommitted });
    const minted = here.store.mint(input, (token, id) =>
      !deps.maskChanges(mintAnswer(here.cfg.artifactOrigin, token, id, expires, got.scope)));
    if (!minted.ok) return refuseRoute(reply, minted.error);
    return reply.send(mintAnswer(here.cfg.artifactOrigin, minted.token, minted.id, minted.expiresAt, got.scope));
  });

  app.post('/api/docs/artifacts/:id/revoke', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    return reply.send(revokeAnswer(deps.store?.revoke(id) ?? null));
  });

  app.post('/api/docs/artifacts/revoke-all', async (_req, reply) => {
    return reply.send(revokeAnswer(deps.store?.revokeAll() ?? null));
  });
}
