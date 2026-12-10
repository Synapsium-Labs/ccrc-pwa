// L4 delivery, context Coordination (C5): the eight doors of pages that remember (Docs interactive pages design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §5.1, §6.2, §6.3; plan M1.4). The five project doors
// and the three outside-folder twins:
//
//   GET  /api/docs-page-memory?project&view&section&path          one page's values, revision, epoch, anchor, default ref, room
//   PUT  /api/docs-page-memory?project&view&section&path          one batch for the page, answered key by key (§6.3)
//   GET  /api/docs-page-memory/revision?project&view&section&path the cheap read of the revision and epoch (the focus check)
//   GET  /api/docs-page-memory/list                               Settings' list: no key, no value, no folder path or digest
//   POST /api/docs-page-memory/clear {handles} | {project} | {all: true}
//   GET  /api/docs-page-memory/folder?label&section&path          the three folder twins of the read, the write and the
//   PUT  /api/docs-page-memory/folder?label&section&path          revision: the label's registered path is read here, from
//   GET  /api/docs-page-memory/folder/revision?label&section&path the folder list, and never leaves the server
//
// THE DOCS WALL. The plugin that registers these doors (`server.ts#buildServer`, the docs plugin's own scope) installs
// `installDocsRequestPolicy` and `installDocsResponsePolicy` on them as on every `/api/docs` route: a navigation, a request
// from another site and a request without the docs marker header answer 403 `foreign-request` before a handler runs, dark
// included, and a body the framework refuses (one past `PAGE_MEMORY_MAX_BODY_BYTES` included) answers the plugin's `bad-query`.
// So this file declares no 413 word and no provenance check of its own; "the docs wall, by behaviour" in
// `page-memory-routes.test.ts` proves the wall on each door, which the census's file scan cannot see.
//
// THE GATE is the dark-allowed form the rank door uses: `actor(req)` is the identity port's console answer, the device's actor
// armed and `flag-off` while sign-in is dark, recorded as a value's `savedBy`; no account gate, no step-up, no box token. The
// three folder twins refuse while sign-in is dark (`auth-off`) and without a session (`unauthenticated`), asked FIRST, before
// any read, by the Docs reader's own `folderReadGate`.
//
// DECIDE IN L1, ACT IN L4. The query, the batch, the clear body, the page key and the clear a project means, a folder door's
// page key or its refusal (ruling b, `folderPageKey`), the folder write's step, the batch's verdict and the list's shape are
// `pageMemoryPolicy.ts`'s; this file reads, translates a policy answer to a reply, and acts. The SQL is `pageMemoryStore.ts`'s,
// bound to the open store in `server.ts` so this file never names the database handle. A write reads, decides and applies in
// one synchronous run with no await between the folder list's read and the store (the store's own transaction is the whole
// guard). A store function that throws answers `unavailable` with no text of the error, which may hold a key.
//
// THE READS ARE MASKED ITEM BY ITEM. The five GET doors are `PAGE_MEMORY_READ_ROUTES`: the one answer hook (`server.ts`) masks
// their answers with each string under its own budget, the very pass the write's probe asks, so a value the probe let in is
// read back byte for byte (review 5086's I2; design §4.2, amended 2026-12-05; D-9434).
//
// NOTHING A PAGE WRITES REACHES A LOG LINE, A REFUSAL BODY, A FEED ROW, A NOTICE OR A PUSH: a refusal's `detail` is a fixed phrase
// from L1 that never quotes the request, the one log line below is a fixed sentence, and no answer carries a folder's path or
// its digest (the list names a folder by label, and a re-registered label by `earlierFolder`).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DocsFolderListRead } from '../docs/ports.js';
import { folderReadGate } from '../docs/policy.js';
import { refuseRoute } from '../refuse.js';
import type { DocsFolderListRow } from '../../../shared/docs.js';
import {
  PAGE_MEMORY_MAX_BODY_BYTES,
  type PageMemoryBatch, type PageMemoryCleared, type PageMemoryRead, type PageMemoryRevision, type PageMemoryRoom,
} from '../../../shared/pageMemory.js';
import {
  asksFolders, clearFormOf, folderPageKey, folderWriteStep, listAnswer, parseBatch, parseClearBody, parsePageQuery, projectPageKey,
  verdictOfBatch, type AppliedVerdict, type ListFolders, type PageRow,
} from './pageMemoryPolicy.js';
import type { ClearForm, PageKey, PageListRow, StoredValue } from './pageMemoryStore.js';

/** The five GET doors, whose answers the one answer hook masks item by item (`server.ts`, review 5086's I2; D-9434). Each is
 *  also in `MASKED_GET_ROUTES`, so the secret-mask census counts it masked. */
export const PAGE_MEMORY_READ_ROUTES = [
  '/api/docs-page-memory', '/api/docs-page-memory/folder', '/api/docs-page-memory/revision', '/api/docs-page-memory/folder/revision',
  '/api/docs-page-memory/list',
] as const;

/** What the doors read and write, declared here by their consumer and bound in `server.ts#buildServer`. */
export interface PageMemoryDeps {
  /** The console's actor text (`attributionIdentity.ts#consoleSubject`): the device armed, `flag-off` dark; null when the
   *  answer was not the identity port's, which refuses `internal`. */
  actor(req: FastifyRequest): string | null;
  /** Whether sign-in is armed on this box. */
  signIn(): 'armed' | 'dark';
  /** Whether the request carries a session (the folder twins' gate). */
  hasSession(req: FastifyRequest): boolean;
  /** The Docs plugin's folder list on its primary node, read on the Docs read lane through the folder list door's own flight:
   *  every registered folder. Null is "the read lane did not run it" (or no reader or lanes): not measured, never an empty
   *  list. Never throws a path into an answer. */
  folderList(): Promise<DocsFolderListRead | null>;
  /** The masker's probe: would egress change this text? Asked of each key and of each value's JSON text. */
  looksSecret(text: string): boolean;
  /** The wall clock, ms. */
  now(): number;
  // The store file's functions, each bound to the open store's handle in `server.ts` (this file never holds it). Each throws
  // when the store cannot be read or written.
  readPage(key: PageKey): PageRow | null;
  readValues(key: PageKey): { key: string; value: string; rev: number; bytes: number }[];
  readStored(key: PageKey): Map<string, StoredValue>;
  readRevision(key: PageKey): { revision: number; epoch: number } | null;
  roomLeft(key: PageKey): PageMemoryRoom;
  /** The page rows the box holds now (the store's own count), for the box-wide row cap. */
  pageCount(): number;
  applyBatch(key: PageKey, batch: PageMemoryBatch, verdict: AppliedVerdict, savedBy: string, now: number): void;
  listPages(): PageListRow[];
  clearPages(form: ClearForm): number;
}

export function registerPageMemoryRoutes(app: FastifyInstance, deps: PageMemoryDeps): void {
  /** The console answer that was not the identity port's (the rank door's refusal, word for word). */
  const noIdentity = (reply: FastifyReply): FastifyReply =>
    refuseRoute(reply, 'internal', { detail: 'the console answer was not the identity port\'s' });

  const unavailable = (reply: FastifyReply): FastifyReply => {
    console.warn('ccrc-server: a page memory door could not reach its store');
    return refuseRoute(reply, 'unavailable');
  };

  /** The folder twins' gate, asked first: `null` lets the door go on, otherwise the refusal is already sent. */
  const folderRefused = (req: FastifyRequest, reply: FastifyReply): FastifyReply | null => {
    const verdict = folderReadGate(deps.signIn(), deps.hasSession(req));
    return verdict === 'allow' ? null : refuseRoute(reply, verdict);
  };

  /** One read of the folder list: its rows, or null when it could not be read (a throw, a lane that did not run it, or a
   *  failure answer alike). */
  const folderRows = async (): Promise<readonly DocsFolderListRow[] | null> => {
    let read: DocsFolderListRead | null;
    try { read = await deps.folderList(); } catch { return null; }
    return read !== null && read.ok ? read.answer.folders : null;
  };

  /** One page's read, in one synchronous run: its row, its values (this page's alone) and its room. */
  const readOf = (key: PageKey): PageMemoryRead => {
    const page = deps.readPage(key);
    const room = deps.roomLeft(key);
    if (page === null) return { ok: true, held: false, room };
    const values = deps.readValues(key).map((v) => ({ key: v.key, value: v.value, rev: v.rev }));
    return { ok: true, held: true, values, revision: page.revision, epoch: page.epoch, anchor: page.anchor, defaultRef: page.defaultRef, room, handle: page.handle };
  };

  const revisionOf = (key: PageKey): PageMemoryRevision => {
    const r = deps.readRevision(key);
    return { ok: true, revision: r?.revision ?? 0, epoch: r?.epoch ?? 0 };
  };

  const reads = { exposeHeadRoute: false } as const;
  /** The two PUTs and the clear: each body limit set from `shared/pageMemory.ts`, never the framework's default (design §4.2,
   *  "One write request"; review 5086's N9). */
  const writes = { exposeHeadRoute: false, bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES } as const;

  // ---- The read and the revision: one project door and one folder twin each ----

  app.get('/api/docs-page-memory', reads, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('project', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    try { return reply.code(200).send(readOf(projectPageKey(q))); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/folder', reads, async (req, reply) => {
    const refused = folderRefused(req, reply);
    if (refused !== null) return refused;
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('folder', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const at = folderPageKey(await folderRows(), q);
    if (!at.ok) return refuseRoute(reply, at.refusal);
    try { return reply.code(200).send(readOf(at.key)); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/revision', reads, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('project', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    try { return reply.code(200).send(revisionOf(projectPageKey(q))); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/folder/revision', reads, async (req, reply) => {
    const refused = folderRefused(req, reply);
    if (refused !== null) return refused;
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('folder', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const at = folderPageKey(await folderRows(), q);
    if (!at.ok) return refuseRoute(reply, at.refusal);
    try { return reply.code(200).send(revisionOf(at.key)); } catch { return unavailable(reply); }
  });

  // ---- The write: one batch for one page (design §6.3) ----

  /** Read, decide and apply one batch, with no await between the three: the verdict is the policy's, and what lands is the
   *  store's one transaction. The answer is the verdict's, never rebuilt. A `reused` verdict (an id sent before with another
   *  body) is the client's fault: 400 `bad-batch` with the policy's fixed detail, nothing written and no log line. */
  const writeOf = (reply: FastifyReply, key: PageKey, actor: string, batch: PageMemoryBatch): FastifyReply => {
    try {
      const page = deps.readPage(key);
      const stored = deps.readStored(key);
      const room = deps.roomLeft(key);
      const verdict = verdictOfBatch(key.view, page, stored, batch, { project: room.project, box: room.box, pages: deps.pageCount() }, deps.looksSecret);
      if (verdict.kind === 'reused') return refuseRoute(reply, 'bad-batch', { detail: verdict.detail });
      deps.applyBatch(key, batch, verdict, actor, deps.now());
      return reply.code(200).send(verdict.answer);
    } catch { return unavailable(reply); }
  };

  app.put('/api/docs-page-memory', writes, (req, reply) => {
    const actor = deps.actor(req);
    if (actor === null) return noIdentity(reply);
    const q = parsePageQuery('project', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const b = parseBatch(req.body);
    if (!b.ok) return refuseRoute(reply, 'bad-batch', { detail: b.detail });
    return writeOf(reply, projectPageKey(q), actor, b.batch);
  });

  app.put('/api/docs-page-memory/folder', writes, async (req, reply) => {
    const refused = folderRefused(req, reply);
    if (refused !== null) return refused;
    const actor = deps.actor(req);
    if (actor === null) return noIdentity(reply);
    const q = parsePageQuery('folder', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const b = parseBatch(req.body);
    if (!b.ok) return refuseRoute(reply, 'bad-batch', { detail: b.detail });
    const step = folderWriteStep(await folderRows(), q, b.batch, deps.looksSecret);
    if (step.kind === 'refuse') return refuseRoute(reply, step.refusal);
    if (step.kind === 'answer') return reply.code(200).send(step.answer);
    return writeOf(reply, step.key, actor, b.batch);
  });

  // ---- The list and the clear ----

  app.get('/api/docs-page-memory/list', reads, async (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const dark = deps.signIn() === 'dark';
    let rows: PageListRow[];
    try { rows = deps.listPages(); } catch { return unavailable(reply); }
    let folders: ListFolders = { kind: 'not-asked' };
    if (asksFolders(rows, dark)) {
      const listed = await folderRows();
      folders = listed === null ? { kind: 'unmeasured' } : { kind: 'read', rows: listed };
    }
    return reply.code(200).send(listAnswer(rows, dark, folders));
  });

  app.post('/api/docs-page-memory/clear', writes, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const c = parseClearBody(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: c.detail });
    try {
      const body: PageMemoryCleared = { ok: true, cleared: deps.clearPages(clearFormOf(c.form)) };
      return reply.code(200).send(body);
    } catch { return unavailable(reply); }
  });
}
