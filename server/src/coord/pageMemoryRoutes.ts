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
// DECIDE IN L1, ACT IN L4. The query, the batch, the clear body, a label's place in the folder list, the batch's verdict and the
// list's shape are `pageMemoryPolicy.ts`'s; the SQL is `pageMemoryStore.ts`'s, bound to the open store in `server.ts` so this
// file never names the database handle. A write reads, decides and applies in one synchronous run with no await between the
// folder list's read and the store (the store's own transaction is the whole guard). A store function that throws answers
// `unavailable` with no text of the error, which may hold a key.
//
// NOTHING A PAGE WRITES REACHES A LOG LINE, A REFUSAL BODY, A FEED ROW, A NOTICE OR A PUSH: a refusal's `detail` is a fixed phrase
// from L1 that never quotes the request, the one log line below is a fixed sentence, and no answer carries a folder's path or
// its digest (the list names a folder by label, and a re-registered label by `earlierFolder`).
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DocsFolderListRead } from '../docs/ports.js';
import { folderReadGate } from '../docs/policy.js';
import { refuseRoute } from '../refuse.js';
import {
  PAGE_MEMORY_MAX_BODY_BYTES, folderScope,
  type PageMemoryBatch, type PageMemoryCleared, type PageMemoryRead, type PageMemoryRevision, type PageMemoryRoom,
} from '../../../shared/pageMemory.js';
import {
  asksFolders, folderPlaceOf, listAnswer, parseBatch, parseClearBody, parsePageQuery, verdictOfBatch, wholeBatchAnswer,
  type BatchVerdict, type ListFolders, type PageRow,
} from './pageMemoryPolicy.js';
import type { ClearForm, PageKey, PageListRow, StoredValue } from './pageMemoryStore.js';

/** What the doors read and write, declared here by their consumer and bound in `server.ts#buildServer`. */
export interface PageMemoryDeps {
  /** The console's actor text (`attributionIdentity.ts#consoleSubject`): the device armed, `flag-off` dark; null when the
   *  answer was not the identity port's, which refuses `internal`. */
  actor(req: FastifyRequest): string | null;
  /** Whether sign-in is armed on this box. */
  signIn(): 'armed' | 'dark';
  /** Whether the request carries a session (the folder twins' gate). */
  hasSession(req: FastifyRequest): boolean;
  /** The Docs plugin's folder reader on its primary node: every registered folder. Never throws a path into an answer. */
  folderList(): Promise<DocsFolderListRead>;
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
  applyBatch(key: PageKey, batch: PageMemoryBatch, verdict: BatchVerdict, savedBy: string, now: number): void;
  listPages(): PageListRow[];
  clearPages(form: ClearForm): number;
}

/** The first 16 hex characters of the SHA-256 of a folder's registered path (design §5.1): the scope's digest. It stays in
 *  this file and the store's scope text; no answer carries it. */
const digest16 = (path: string): string => createHash('sha256').update(path).digest('hex').slice(0, 16);

type FolderScope = { readonly kind: 'scope'; readonly scope: string } | { readonly kind: 'not-held' } | { readonly kind: 'unmeasured' };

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

  /** The label's scope, from one read of the folder list: held (its scope), not in the list, or not measured (a list that
   *  could not be read, or a row for the label that is unreadable or has no path: the folder may still be registered). */
  const folderScopeOf = async (label: string): Promise<FolderScope> => {
    let read: DocsFolderListRead;
    try { read = await deps.folderList(); } catch { return { kind: 'unmeasured' }; }
    if (!read.ok) return { kind: 'unmeasured' };
    const place = folderPlaceOf(read.answer.folders, label);
    return place.kind === 'held' ? { kind: 'scope', scope: folderScope(label, digest16(place.path)) } : place;
  };

  /** The list's view of the folder list: each held label's current digest, or that it could not be read. */
  const listFolders = async (): Promise<ListFolders> => {
    let read: DocsFolderListRead;
    try { read = await deps.folderList(); } catch { return { kind: 'unmeasured' }; }
    if (!read.ok) return { kind: 'unmeasured' };
    const digestOf = new Map<string, string>();
    for (const f of read.answer.folders) if (f.state === 'ok' && f.path !== null) digestOf.set(f.label, digest16(f.path));
    return { kind: 'read', digestOf };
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
  const writes = { exposeHeadRoute: false, bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES } as const;

  // ---- The read and the revision: one project door and one folder twin each ----

  app.get('/api/docs-page-memory', reads, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('project', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    try { return reply.code(200).send(readOf({ scope: q.project, view: q.view, section: q.section, path: q.path })); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/folder', reads, async (req, reply) => {
    const refused = folderRefused(req, reply);
    if (refused !== null) return refused;
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('folder', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const at = await folderScopeOf(q.label);
    if (at.kind !== 'scope') return refuseRoute(reply, at.kind === 'not-held' ? 'no-memory-here' : 'folder-unmeasured');
    try { return reply.code(200).send(readOf({ scope: at.scope, view: q.view, section: q.section, path: q.path })); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/revision', reads, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('project', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    try { return reply.code(200).send(revisionOf({ scope: q.project, view: q.view, section: q.section, path: q.path })); } catch { return unavailable(reply); }
  });

  app.get('/api/docs-page-memory/folder/revision', reads, async (req, reply) => {
    const refused = folderRefused(req, reply);
    if (refused !== null) return refused;
    if (deps.actor(req) === null) return noIdentity(reply);
    const q = parsePageQuery('folder', req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const at = await folderScopeOf(q.label);
    if (at.kind !== 'scope') return refuseRoute(reply, at.kind === 'not-held' ? 'no-memory-here' : 'folder-unmeasured');
    try { return reply.code(200).send(revisionOf({ scope: at.scope, view: q.view, section: q.section, path: q.path })); } catch { return unavailable(reply); }
  });

  // ---- The write: one batch for one page (design §6.3) ----

  /** Read, decide and apply one batch, with no await between the three: the verdict is the policy's, and what lands is the
   *  store's one transaction. The answer is the verdict's, never rebuilt. */
  const writeOf = (reply: FastifyReply, key: PageKey, actor: string, batch: PageMemoryBatch): FastifyReply => {
    try {
      const page = deps.readPage(key);
      const stored = deps.readStored(key);
      const room = deps.roomLeft(key);
      const verdict = verdictOfBatch(key.view, page, stored, batch, { project: room.project, box: room.box }, deps.looksSecret);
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
    return writeOf(reply, { scope: q.project, view: q.view, section: q.section, path: q.path }, actor, b.batch);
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
    const at = await folderScopeOf(q.label);
    if (at.kind === 'unmeasured') return refuseRoute(reply, 'folder-unmeasured');
    // A label the list no longer holds has no page to record on: every key is answered `no-memory-here`, and nothing is stored.
    if (at.kind === 'not-held') return reply.code(200).send(wholeBatchAnswer(b.batch, 'no-memory-here', deps.looksSecret));
    return writeOf(reply, { scope: at.scope, view: q.view, section: q.section, path: q.path }, actor, b.batch);
  });

  // ---- The list and the clear ----

  app.get('/api/docs-page-memory/list', reads, async (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const dark = deps.signIn() === 'dark';
    let rows: PageListRow[];
    try { rows = deps.listPages(); } catch { return unavailable(reply); }
    const folders: ListFolders = asksFolders(rows, dark) ? await listFolders() : { kind: 'not-asked' };
    return reply.code(200).send(listAnswer(rows, dark, folders));
  });

  app.post('/api/docs-page-memory/clear', reads, (req, reply) => {
    if (deps.actor(req) === null) return noIdentity(reply);
    const c = parseClearBody(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: c.detail });
    const form: ClearForm = 'project' in c.form ? { scope: c.form.project } : c.form;
    try {
      const body: PageMemoryCleared = { ok: true, cleared: deps.clearPages(form) };
      return reply.code(200).send(body);
    } catch { return unavailable(reply); }
  });
}
