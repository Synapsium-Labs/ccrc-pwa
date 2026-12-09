// The Overlord's reader doors (Overlord W2r PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`; spec
// 2026-11-09 §3.9 C94, Table 3.9d, C47's reads bullet, H10). Ring L4, context C5: five box-token machine lanes behind the
// Overlord gate, each a view over a reader the console already reads, written in the board door's form
// (`overlordBoardRoutes.ts`), the history door's for the one `POST`:
//
//   POST /api/overlord/docs                     the Docs reader's index, a tree or one committed file   (`overlordDocsReadOver`)
//   GET  /api/overlord/items/:id                one item, whatever its state, held items included       (`itemById`, `viewOfItem`)
//   GET  /api/overlord/programmes/:slug/story   a programme's story                                     (`programmeHistory`)
//   GET  /api/overlord/landing                  a project's landing line                                (`landingLineRead`)
//   GET  /api/overlord/feed                     the feed of run events                                  (`feedEvents`, `maskDeep`)
//
// THE FORM (`overlord-gate-census.test.ts`): `onRequest` checks the box token and nothing else; the handler parses the caller's
// pair, asks the ONE gate with its own row's key and returns on `refused`; a request is parsed only after the gate, so a caller
// that is not the Overlord learns nothing of its grammar, and a refused request answers `bad-request` with no read and no line.
// Then the one read runner counts the door's ceiling, composes, records one line (its door, its scope, its count) and answers.
//
// NONE IS FENCED, AND NONE ACTS (C94, slug history-and-board-reads-attributed-not-proven): each row is a view with `write:
// false`, so a reader reads it through the door process's read tool, the runner is told `unfenced`, and its ceiling counts every
// attributed served read. The one-item and story reads serve a forger more than the console's own reads would (held items; any
// programme's story): that residual is accepted in Table 3.8a's "Identity abuse" row, bounded by the ledger and the ceilings.
//
// WHAT EACH WITHHOLDS, AS ITS READER DOES. Documents: committed content only, at the default branch or a named branch, the newer
// of the local and the origin branch by the Docs reader's own ref rule (ruled by call 3110; review 4837 A2), never a draft, never
// an outside folder, nothing past the reader's cap or past what the door process's buffer holds as the answer is written,
// escaped and masked (A1; review 4855 F4), and text documents only. An item: a secret item's metadata (whether it is set and when, and a masked tail), never a value
// (`viewOfItem`'s own). The feed: masked as `GET /api/feed` masks it. Every answer is masked again by the one answer hook (the
// `GET`s are in `MASKED_GET_ROUTES`; the `POST` is a write).
//
// WHAT EACH MARKS (spec C94; review 4837 F1). Every text a session, the operator or a document wrote reaches the main thread as
// the board's `UntrustedText`, through the markers of `overlordReaders.ts`, never a bare string; a tree's paths too (review 4855
// F1), whose text the file view takes as its path.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import type {
  OverlordDocsAnswer, OverlordDocsRequest, OverlordFeedAnswer, OverlordItemAnswer, OverlordLandingAnswer, OverlordStoryAnswer,
} from '../../../shared/overlordReaders.js';
import { OVERLORD_DOCS_NOT_TEXT, OVERLORD_DOCS_TOO_LARGE, readOverlordDocsRequest } from '../../../shared/overlordReaders.js';
import type { DocSectionSlug, DocsRefSpec } from '../../../shared/docs.js';
import type { ItemView } from '../../../shared/ledgers.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';
import type { overlordGateRun } from './overlordGateRun.js';
import { TOKEN_DETAIL, callerOf, overlordRow } from './overlordInboxRoutes.js';
import type { ReadComposed, runOverlordRead } from './overlordRead.js';
import type { OverlordDocsRead } from './overlordReaderPorts.js';
import {
  boundedScope, docsFileWord, docsProjectsOf, docsRefOf, docsScope, docsAnswerFits, docsTreeFiles, feedQueryOf, isTextDocument,
  markedDocText, markedFeed, markedItem, markedLanding, markedStory,
} from './overlordReaders.js';
import { parseDocsApiQuery, parseDocsProjectParam } from '../docs/policy.js';
import { landingLineRead, type LandingLineRead } from './landingRead.js';
import { parseLandingReadQuery } from './landingWrites.js';
import type { CoordStore } from './store.js';
import type { LandingControlRead } from './radar.js';
import type { NotifyEvent } from '../../../shared/api.js';
import type { ProgrammeHistoryEntry } from '../../../shared/programmeLifecycle.js';
import { viewOfItem, type SecretMetaOf } from './ledgersRoutes.js';
import type { CoordinatorPresence } from '../../../shared/ledgers.js';
import { readOperatorSecretMeta } from './ledgersSecrets.js';

/** The readers the five doors read, each the one the console's own route calls. A reader that is undefined is a server
 *  without it (no coordination store, no Docs reader): its door answers `not-configured`. */
export interface OverlordReaderPorts {
  readonly docs: OverlordDocsRead | undefined;
  /** One item as the console's item read builds it, or null for an id no item has. */
  readonly item: ((id: number, now: number) => ItemView | null) | undefined;
  /** A programme's story, or null for a slug no programme has. */
  readonly story: ((slug: string) => ProgrammeHistoryEntry[] | null) | undefined;
  readonly landing: ((project: string, pr: number | null, now: number) => LandingLineRead) | undefined;
  /** The feed's newest `limit` events, oldest first, already masked; `program` null for every event. */
  readonly feed: ((program: string | null, limit: number) => NotifyEvent[]) | undefined;
  /** The answer hook's own masking (`server.ts`'s `preSerialization` hook masks every write answer with this same masker), so
   *  the documents door measures its answer as it will be written (review 4855 F4): masking can lengthen text. */
  readonly masked: (answer: unknown) => unknown;
  readonly now: () => number;
}

export interface OverlordReaderRoutesDeps {
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** The Overlord gate's runner (`overlordGateRun`, built once in `server.ts`). */
  readonly gate: ReturnType<typeof overlordGateRun>;
  /** The one read runner (`runOverlordRead`, built once in `server.ts`). */
  readonly readRunner: ReturnType<typeof runOverlordRead>;
  readonly readers: OverlordReaderPorts;
}

/** The documents door's byte bound: its largest request (four values at the door's bound) with room for the pair. */
export const OVERLORD_DOCS_BODY_LIMIT_BYTES = 8 * 1024;

const NOT_CONFIGURED = (what: string) => ({ detail: `this server has no ${what}` });

/** The request, as the shape reader is handed it: the body less the caller's pair. */
function requestOf(body: unknown): unknown {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return body;
  const { byId: _id, byUuid: _uuid, ...request } = body as Record<string, unknown>;
  return request;
}

/** The Docs reader's own parsers over a typed request: the project's grammar, the ref's grammar (`parseDocsApiQuery('tree')`,
 *  the tree route's own), and a file's section and path (`parseDocsApiQuery('where')`, the where route's place grammar, which
 *  also refuses a path that starts with `-`). The refusal is the reader's own word. */
type JudgedDocs =
  | { ok: true; view: 'projects' }
  | { ok: true; view: 'tree'; project: string; ref: DocsRefSpec | null }
  | { ok: true; view: 'file'; project: string; ref: DocsRefSpec | null; section: DocSectionSlug; path: string }
  | { ok: false; refusal: string };
function judgeDocs(r: OverlordDocsRequest): JudgedDocs {
  if (r.view === 'projects') return { ok: true, view: 'projects' };
  const p = parseDocsProjectParam(r.project);
  if (!p.ok) return { ok: false, refusal: p.failure };
  const t = parseDocsApiQuery('tree', r.ref === null ? {} : { ref: r.ref });
  if (!t.ok) return { ok: false, refusal: t.failure };
  const ref = (t.req as { ref: DocsRefSpec | null }).ref;
  if (r.view === 'tree') return { ok: true, view: 'tree', project: p.project, ref };
  const w = parseDocsApiQuery('where', { section: r.section, path: r.path });
  if (!w.ok) return { ok: false, refusal: w.failure };
  const place = w.req as { section: DocSectionSlug; path: string };
  if (!isTextDocument(place.path)) return { ok: false, refusal: OVERLORD_DOCS_NOT_TEXT };
  return { ok: true, view: 'file', project: p.project, ref, section: place.section, path: place.path };
}

export function registerOverlordReaderRoutes(app: FastifyInstance, deps: OverlordReaderRoutesDeps): void {
  const r = deps.readers;
  // Each door's `onRequest` calls the box-token check itself, in its own registration, so the box-token census credits it as a
  // lane (`routeRegistrations.ts#lanesIn` reads a registration's own text); this only answers the verdict.
  const tokenRefusal = (reply: FastifyReply, verdict: ReturnType<typeof checkMailToken>) =>
    (verdict === 'ok' ? undefined : refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] }));
  const token = (req: FastifyRequest) => req.headers[MAIL_TOKEN_HEADER];

  /** `POST /api/overlord/docs { byId, byUuid, view, project?, ref?, section?, path? }`: the token, the pair, THE GATE, the
   *  request through its shape reader and the Docs reader's own parsers, then the read runner. */
  app.post('/api/overlord/docs', {
    bodyLimit: OVERLORD_DOCS_BODY_LIMIT_BYTES,
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    errorHandler: (err, _req, reply) => {
      if ((err as { statusCode?: number }).statusCode === 413) return refuseRoute(reply, 'oversize');
      return reply.send(err);
    },
    onRequest: async (req, reply) => tokenRefusal(reply, checkMailToken(deps.mailToken(), token(req), 'POST /api/overlord/docs')),
  }, async (req, reply) => {
    const ac = new AbortController();
    reply.raw.once('close', () => { if (!reply.raw.writableFinished) ac.abort(); });
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'docs', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const shaped = readOverlordDocsRequest(requestOf(req.body));
    if (!shaped.ok) return refuseRoute(reply, 'bad-request', { refusal: shaped.refusal });
    const judged = judgeDocs(shaped.request);
    if (!judged.ok) return refuseRoute(reply, 'bad-request', { refusal: judged.refusal });
    const docs = r.docs;
    if (docs === undefined) return refuseRoute(reply, 'not-configured', NOT_CONFIGURED('Docs reader'));
    const scope = docsScope(shaped.request.view === 'projects' ? { view: 'projects' } : shaped.request);
    return deps.readRunner(req, reply, {
      door: 'docs', pass: g, row: overlordRow('docs'), unfenced: true,
      compose: async (): Promise<ReadComposed> => {
        const at = r.now();
        const failed = (failure: string, detail?: string): ReadComposed => {
          const body: OverlordDocsAnswer = { ok: false, view: judged.view, failure, ...(detail === undefined ? {} : { detail }) };
          return { kind: 'answer', body, scope, outcome: failure };
        };
        if (judged.view === 'projects') {
          const index = await docs.index(ac.signal);
          if (!index.ok) return failed(index.failure, index.detail);
          const projects = docsProjectsOf(index.answer);
          const body: OverlordDocsAnswer = { ok: true, view: 'projects', at, projects };
          return { kind: 'rows', body, scope, count: projects.length };
        }
        const tree = await docs.tree(judged.project, judged.ref, ac.signal);
        if (!tree.ok) return failed(tree.failure, tree.detail);
        const ref = docsRefOf(tree.answer);
        if (judged.view === 'tree') {
          const files = docsTreeFiles(tree.answer);
          const body: OverlordDocsAnswer = { ok: true, view: 'tree', at, project: judged.project, ref, files };
          return { kind: 'rows', body, scope, count: files.length };
        }
        const word = docsFileWord(tree.answer, judged.section, judged.path);
        if (word !== null) return failed(word);
        const file = await docs.file(judged.project, { kind: 'committed', commit: ref.commit, servedRef: ref.served,
          section: judged.section, path: judged.path }, ac.signal);
        if (!file.ok) return failed(file.failure);
        const body: OverlordDocsAnswer = { ok: true, view: 'file', at, project: judged.project, ref, section: judged.section,
          path: judged.path, text: markedDocText(file.text) };
        // A document under the reader's cap can still overflow the door process's buffer once escaped as JSON and masked (the
        // masker can lengthen text), so the answer is measured as it will be written, masked by the answer hook's own masker:
        // past the cap it is too large, with no text (review 4837 A1, review 4855 F4).
        if (!docsAnswerFits(r.masked(body))) return failed(OVERLORD_DOCS_TOO_LARGE);
        return { kind: 'rows', body, scope, count: 1 };
      },
    });
  });

  /** `GET /api/overlord/items/:id?byId&byUuid`: one item by its id, whatever its state, held items included (C94). */
  app.get('/api/overlord/items/:id', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req, reply) => tokenRefusal(reply, checkMailToken(deps.mailToken(), token(req), 'GET /api/overlord/items/:id')),
  }, async (req, reply) => {
    const c = callerOf(req.query);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'item', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const raw = (req.params as { id: string }).id;
    if (!/^[1-9][0-9]{0,15}$/.test(raw) || !Number.isSafeInteger(Number(raw))) return refuseRoute(reply, 'bad-request', { detail: 'the item id is a positive integer' });
    const id = Number(raw);
    const item = r.item;
    if (item === undefined) return refuseRoute(reply, 'not-configured', NOT_CONFIGURED('coordination store'));
    const scope = `item:${id}`;
    return deps.readRunner(req, reply, {
      door: 'item', pass: g, row: overlordRow('item'), unfenced: true,
      compose: (): ReadComposed => {
        const at = r.now();
        const view = item(id, at);
        if (view === null) return { kind: 'refuse', word: 'unknown-item', detail: `no item ${id}`, scope, outcome: 'unknown-item' };
        const body: OverlordItemAnswer = { ok: true, at, item: markedItem(view) };
        return { kind: 'rows', body, scope, count: 1 };
      },
    });
  });

  /** `GET /api/overlord/programmes/:slug/story?byId&byUuid`: the programme's story, oldest first, any programme's. */
  app.get('/api/overlord/programmes/:slug/story', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req, reply) => tokenRefusal(reply, checkMailToken(deps.mailToken(), token(req), 'GET /api/overlord/programmes/:slug/story')),
  }, async (req, reply) => {
    const c = callerOf(req.query);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'programme-story', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const slug = (req.params as { slug: string }).slug;
    const story = r.story;
    if (story === undefined) return refuseRoute(reply, 'not-configured', NOT_CONFIGURED('coordination store'));
    const scope = boundedScope(slug);
    return deps.readRunner(req, reply, {
      door: 'programme-story', pass: g, row: overlordRow('programme-story'), unfenced: true,
      compose: (): ReadComposed => {
        const history = story(slug);
        if (history === null) return { kind: 'refuse', word: 'unknown-programme', detail: `no programme ${slug}`, scope, outcome: 'unknown-programme' };
        const body: OverlordStoryAnswer = { ok: true, at: r.now(), slug, history: markedStory(history) };
        return { kind: 'rows', body, scope, count: history.length };
      },
    });
  });

  /** `GET /api/overlord/landing?project[&pr]&byId&byUuid`: one project's landing line, as `GET /api/landing` answers it. */
  app.get('/api/overlord/landing', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req, reply) => tokenRefusal(reply, checkMailToken(deps.mailToken(), token(req), 'GET /api/overlord/landing')),
  }, async (req, reply) => {
    const c = callerOf(req.query);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'landing', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const q = parseLandingReadQuery(req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const landing = r.landing;
    if (landing === undefined) return refuseRoute(reply, 'not-configured', NOT_CONFIGURED('coordination store'));
    const scope = boundedScope(q.project);
    return deps.readRunner(req, reply, {
      door: 'landing', pass: g, row: overlordRow('landing'), unfenced: true,
      compose: (): ReadComposed => {
        const at = r.now();
        const read = landing(q.project, q.pr, at);
        // The landing read's own refusal word and remedy, as `GET /api/landing` answers them (its status is the word's own).
        if (!read.ok) return { kind: 'refuse', word: read.error, extra: { recovery: read.recovery }, scope, outcome: read.error };
        const body: OverlordLandingAnswer = { ok: true, at, ...markedLanding(read.view) };
        return { kind: 'rows', body, scope, count: read.view.entries.length };
      },
    });
  });

  /** `GET /api/overlord/feed?[limit][&program]&byId&byUuid`: the newest events, oldest first, masked as the feed route masks. */
  app.get('/api/overlord/feed', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req, reply) => tokenRefusal(reply, checkMailToken(deps.mailToken(), token(req), 'GET /api/overlord/feed')),
  }, async (req, reply) => {
    const c = callerOf(req.query);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'feed', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const q = feedQueryOf(req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const feed = r.feed;
    if (feed === undefined) return refuseRoute(reply, 'not-configured', NOT_CONFIGURED('coordination store'));
    const scope = boundedScope(q.program ?? 'all');
    return deps.readRunner(req, reply, {
      door: 'feed', pass: g, row: overlordRow('feed'), unfenced: true,
      compose: (): ReadComposed => {
        const events = feed(q.program, q.limit);
        const body: OverlordFeedAnswer = { ok: true, at: r.now(), program: q.program, events: markedFeed(events) };
        return { kind: 'rows', body, scope, count: events.length };
      },
    });
  });
}

/** What the composition root holds that the five doors read, as it holds it. */
export interface ReaderWiring {
  readonly coord: CoordStore | undefined;
  readonly docs: OverlordDocsRead | undefined;
  readonly ccrcDir: string;
  readonly presenceOf: (sessionId: string) => CoordinatorPresence;
  /** The watcher's latest landing control snapshot for a project, as `GET /api/landing` reads it. */
  readonly landingControl: (project: string, now: number) => LandingControlRead | undefined;
  readonly masker: { maskDeep<T>(value: T): T };
  readonly now: () => number;
}

/** The doors' readers over the composition root's, each the one the console's own route calls: the item read's builder with the
 *  same presence and secret metadata the console's item read passes (`ledgersRoutes.ts`'s `operatorView`), less its
 *  `operatorWasShown` filter (C94), and no answer marks: a box-token read carries none, as the coordinator's items read
 *  (`GET /api/programmes/:slug/items`) does not, because marks ride the operator's session-gated reads alone (spec §9.2.1,
 *  "Who sees them"; `single-definition/writers-map.test.ts` holds the callers of `answerMarksOf`); the story's store read; the
 *  landing line's one read; the feed's two store reads, masked as
 *  `GET /api/feed` masks them. Built here so `server.ts` hands over what it holds. */
export function readerPortsOf(w: ReaderWiring): OverlordReaderPorts {
  const coord = w.coord;
  const secretOf: SecretMetaOf = (program, slot) => readOperatorSecretMeta(w.ccrcDir, program, slot);
  return {
    docs: w.docs, now: w.now, masked: (answer) => w.masker.maskDeep(answer),
    item: coord === undefined ? undefined : (id, now) => {
      const row = coord.itemById(id);
      return row === null ? null : viewOfItem(coord, row, now, w.presenceOf, secretOf, 'none');
    },
    story: coord === undefined ? undefined : (slug) => coord.programmeHistory(slug),
    landing: coord === undefined ? undefined : (project, pr, now) => landingLineRead(coord, w.landingControl(project, now), project, pr, now),
    feed: coord === undefined ? undefined : (program, limit) =>
      w.masker.maskDeep(program === null ? coord.feedEvents(limit) : coord.feedEventsForProgram(program, limit)),
  };
}
