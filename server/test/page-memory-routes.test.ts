// The eight doors of pages that remember (Docs interactive pages design 2026-12-04 §5.1, §6.2, §6.3; plan M1.4), over the REAL
// `buildServer`: the docs plugin's scope is what gives the doors the docs wall, and a bare Fastify app has none. A real coord.db
// in a fixture HOME, sign-in armed over a fixture passphrase (or dark), a handshaken fleet state carrying the docs caps, and a
// runner that answers `docs-folder --list` as each case scripts it and records every ccd call. Fixtures: `project-a`,
// `project-b` and the folder label `docs-a` only; the folders' paths are fixture strings that name no real directory.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from '../../shared/api.js';
import { DOCS_REQUEST_HEADER, DOCS_REQUEST_HEADER_VALUE, type DocsFolderListRow } from '../../shared/docs.js';
import { FOLDER_VIEW, PAGE_MEMORY_MAX_BODY_BYTES, PAGE_MEMORY_MAX_PAGES, folderScope } from '../../shared/pageMemory.js';
import { SecretMasker, fingerprintGeneration, fingerprintRow } from '../src/accounts/mask.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { DOCS_CAP, DOCS_FOLDERS_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { REUSED_ID_DETAIL, verdictOfBatch } from '../src/coord/pageMemoryPolicy.js';
import { PAGE_MEMORY_READ_ROUTES, registerPageMemoryRoutes, type PageMemoryDeps } from '../src/coord/pageMemoryRoutes.js';
import { applyBatch, clearPages, listPages, pageCount, readPage, readRevision, readStored, readValues, roomLeft } from '../src/coord/pageMemoryStore.js';
import { CoordStore } from '../src/coord/store.js';
import type { ExecResult, Runner } from '../src/exec.js';
import type { FleetState } from '../src/fleetstate.js';
import { ITEM_MASKED_GET_ROUTES, MASKED_GET_ROUTES, buildServer, type Deps } from '../src/server.js';
import { line, until } from './docsRouteHelpers.js';
import { sourceOfSymbol } from './scan/symbols.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PASSPHRASE = 'correct horse battery staple';
const FAST_PARAMS: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const exitOk = (stdout: string): ExecResult => ({ ran: true, code: 0, stdout, stderr: '', killed: false, signal: null });
const exitFail = (): ExecResult => ({ ran: true, code: 1, stdout: '', stderr: 'boom', killed: false, signal: null });

/** The folder fixtures: two paths for one label, and the first 16 hex characters of the SHA-256 of each (the scope's digest). */
const PATH_ONE = '/fixture/outside/docs-a-one';
const PATH_TWO = '/fixture/outside/docs-a-two';
const digest16 = (p: string): string => createHash('sha256').update(p).digest('hex').slice(0, 16);
const DIGEST_ONE = digest16(PATH_ONE);
const DIGEST_TWO = digest16(PATH_TWO);
const held = (p: string, label = 'docs-a'): DocsFolderListRow => ({ label, path: p, state: 'ok' });

/** What the PWA's `fetch()` sends of the docs wall: the marker, and no `Sec-Fetch-*` header unless a case is about them. */
const MARK: Readonly<Record<string, string>> = { [DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE };

type Rec = Record<string, unknown>;
type Folders = DocsFolderListRow[] | 'fail';

interface Rig {
  app: FastifyInstance;
  coord: CoordStore;
  /** Every ccd argv the runner was asked, in order. */
  calls: string[][];
  origin: string;
  /** The session cookie when sign-in is armed; null while dark. */
  cookie: string | null;
  /** What `docs-folder --list` answers now: rows, or a failure. A case changes it between calls. */
  folders: { now: Folders };
  /** When `on`, the NEXT `docs-folder` call waits in `waiting` until a case releases it; later calls answer at once. */
  hold: { on: boolean; waiting: (() => void)[] };
}

/** The real server over a fresh fixture HOME, sign-in armed (and signed in) or dark; `masker`, when given, is built over the
 *  rig's coord.db and is the one the answer hook and the write's probe use. */
async function pageServer(opts: { dark?: boolean; folders?: Folders; masker?: (db: CoordStore['db']) => SecretMasker } = {}): Promise<Rig> {
  const calls: string[][] = [];
  const folders: { now: Folders } = { now: opts.folders ?? [] };
  const hold: Rig['hold'] = { on: false, waiting: [] };
  const run: Runner = async (_cmd, args) => {
    calls.push([...args]);
    if (args[0] === 'docs-folder') {
      if (hold.on) {
        hold.on = false;
        await new Promise<void>((resolve) => hold.waiting.push(resolve));
      }
      return folders.now === 'fail' ? exitFail() : exitOk(line({ v: 1, verb: 'docs-folder', ok: true, elapsedMs: 1, folders: folders.now }));
    }
    return exitFail();
  };
  const home = mkTmp('ccrc-page-memory-rig-');
  const base = testDeps(home, run);
  writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASSPHRASE, FAST_PARAMS, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const state: FleetState = { connected: true, downSince: null, ccdVerbs: ['caps', DOCS_CAP, DOCS_FOLDERS_CAP], rosterFp: null, build: null };
  const deps: Deps = {
    ...base, cfg: { ...base.cfg, authEnabled: opts.dark !== true, cookieSecure: false }, fleetState: state, coord,
    ...(opts.masker === undefined ? {} : { masker: opts.masker(coord.db) }),
  };
  const app = await buildServer(deps);
  await app.ready();
  let cookie: string | null = null;
  if (opts.dark !== true) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const first = Array.isArray(set) ? set[0]! : String(set);
    cookie = first.slice(0, first.indexOf(';'));
  }
  return { app, coord, calls, origin: base.cfg.origin, cookie, folders, hold };
}

/** One request with the marker (and, armed, the session cookie and the origin a write needs). `payload` is sent as JSON text. */
async function go(r: Rig, method: 'GET' | 'PUT' | 'POST', url: string, o: { payload?: unknown; raw?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...MARK, ...(r.cookie === null ? {} : { cookie: r.cookie, origin: r.origin }), ...(o.headers ?? {}) };
  const payload = o.raw ?? (o.payload === undefined ? undefined : JSON.stringify(o.payload));
  if (payload !== undefined) headers['content-type'] = 'application/json';
  const res = await r.app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
  return { status: res.statusCode, text: res.body, json: (res.body === '' ? {} : JSON.parse(res.body)) as Rec };
}

const BID = (n: number): string => n.toString(16).padStart(32, '0');
const DEFAULT_PLACE = { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-head' } as const;
const BRANCH_PLACE = { kind: 'branch', servedAt: 'b'.repeat(40) } as const;
const FOLDER_PLACE = { kind: 'folder' } as const;
const qs = (o: Record<string, string>): string => new URLSearchParams(o).toString();
const PQ = (o: Record<string, string> = {}): string => qs({ project: 'project-a', view: ':default', section: 'specs', path: 'board.html', ...o });
const FQ = (o: Record<string, string> = {}): string => qs({ label: 'docs-a', section: 'specs', path: 'board.html', ...o });
const PM = '/api/docs-page-memory';
const set = (key: string, v: unknown, seenRev = 0): Rec => ({ key, value: JSON.stringify(v), seenRev });
const batch = (n: number, place: Rec, changes: Rec[], epoch = 0): Rec => ({ id: BID(n), epoch, place, changes });

/** The eight doors, each with a request that names a page (the write doors with an empty body: a wall test needs no batch). */
const DOORS: readonly { method: 'GET' | 'PUT' | 'POST'; url: string }[] = [
  { method: 'GET', url: `${PM}?${PQ()}` }, { method: 'GET', url: `${PM}/folder?${FQ()}` },
  { method: 'PUT', url: `${PM}?${PQ()}` }, { method: 'PUT', url: `${PM}/folder?${FQ()}` },
  { method: 'GET', url: `${PM}/revision?${PQ()}` }, { method: 'GET', url: `${PM}/folder/revision?${FQ()}` },
  { method: 'GET', url: `${PM}/list` }, { method: 'POST', url: `${PM}/clear` },
];

const countOf = (r: Rig, table: 'docs_page_memory' | 'docs_page_memory_pages'): number =>
  (r.coord.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const pageRows = (r: Rig): Rec[] =>
  r.coord.db.prepare('SELECT scope, view, section, path, handle, revision, epoch, anchor, defaultRef, recentBatches, bytes, keys, savedAt FROM docs_page_memory_pages ORDER BY scope, view, section, path')
    .all() as unknown as Rec[];
const listCalls = (r: Rig): number => r.calls.filter((c) => c[0] === 'docs-folder').length;

/** Put a folder page in the store directly (a dark server cannot write one): one value kept, through the policy and the store. */
function seedFolderPage(r: Rig, label: string, p: string, key: string, value: unknown): void {
  const pageKey = { scope: folderScope(label, digest16(p)), view: FOLDER_VIEW, section: 'specs', path: 'board.html' };
  const b = { id: BID(900), epoch: 0, place: FOLDER_PLACE, changes: [{ key, value: JSON.stringify(value), seenRev: 0 }] };
  const room = { project: 4_000_000, box: 60_000_000, pages: 0 };
  const verdict = verdictOfBatch(FOLDER_VIEW, null, new Map(), b, room, () => false);
  if (verdict.kind === 'reused') throw new Error('a reused id');
  applyBatch(r.coord.db, pageKey, b, verdict, 'seed', 1000);
}

/** Put `rows` project pages of `project-a` in the store directly (`p<n>.html` under `specs`), one value each, through the policy
 *  and the store, as the write door would make them. 4 096 of them take a few seconds. */
function seedProjectPages(db: CoordStore['db'], rows: number): void {
  const room = { project: 4_000_000, box: 60_000_000, pages: 0 };
  for (let n = 1; n <= rows; n += 1) {
    const pageKey = { scope: 'project-a', view: ':default', section: 'specs', path: `p${n}.html` };
    const b = { id: BID(100_000 + n), epoch: 0, place: DEFAULT_PLACE, changes: [{ key: 'k', value: '1', seenRev: 0 }] };
    const verdict = verdictOfBatch(':default', null, new Map(), b, room, () => false);
    if (verdict.kind === 'reused') throw new Error('a reused id');
    applyBatch(db, pageKey, b, verdict, 'seed', 1000);
  }
}

describe('page memory doors over the real composition', () => {
  it('the docs wall, by behaviour', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const before = rig.calls.length;
      const refusals: [string, Record<string, string>][] = [
        ['navigation', { ...MARK, 'sec-fetch-mode': 'navigate' }],
        ['cross-site', { ...MARK, 'sec-fetch-site': 'cross-site' }],
        ['no marker', {}],
      ];
      for (const d of DOORS) {
        for (const [what, headers] of refusals) {
          const res = await rig.app.inject({
            method: d.method, url: d.url, headers: { ...headers, 'content-type': 'application/json' }, ...(d.method === 'GET' ? {} : { payload: '{}' }),
          });
          const b = JSON.parse(res.body) as Rec;
          expect({ door: `${d.method} ${d.url}`, what, status: res.statusCode, failure: b.failure }).toEqual({ door: `${d.method} ${d.url}`, what, status: 403, failure: 'foreign-request' });
        }
      }
      expect(rig.calls.length, 'a refused request reached ccd').toBe(before);
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
      for (const d of DOORS) {
        const res = await rig.app.inject({
          method: d.method, url: d.url, headers: { ...MARK, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, ...(d.method === 'GET' ? {} : { payload: '{}' }),
        });
        const b = JSON.parse(res.body) as Rec;
        expect(b.failure, `${d.method} ${d.url} was refused by the wall`).not.toBe('foreign-request');
        expect(res.statusCode, `${d.method} ${d.url} did not reach its handler`).not.toBe(404);
      }
    } finally { await rig.app.close(); }
  });

  // The folder twins list folders on the Docs read lane, through the folder list door's own flight (review of wave 119): a
  // door request and a page memory folder read asked while the first listing is in flight cost one `docs-folder` call.
  it('a page memory folder read asked while the Docs folder list is in flight joins it: one ccd call for both', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      rig.hold.on = true;
      const door = go(rig, 'GET', '/api/docs-folders');
      await until(() => rig.hold.waiting.length === 1, 'the folder list door reached the runner');
      const memory = go(rig, 'GET', `${PM}/folder?${FQ()}`);
      for (let turn = 0; turn < 20; turn++) await new Promise<void>((resolve) => setImmediate(resolve));
      for (const release of rig.hold.waiting.splice(0)) release();
      const [listed, read] = await Promise.all([door, memory]);
      expect(listed.status).toBe(200);
      expect(read.json).toMatchObject({ ok: true, held: false });
      expect(listCalls(rig), 'the page memory read started a ccd listing of its own beside the door').toBe(1);
    } finally { await rig.app.close(); }
  });

  it('two sections, two keys', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      const w = (section: string, v: number) => go(rig, 'PUT', `${PM}/folder?${FQ({ section, path: 'board.html' })}`, { payload: batch(v, FOLDER_PLACE, [set('k', v)]) });
      expect((await w('specs', 1)).json.results).toEqual([{ key: 'k', ok: true, rev: 1 }]);
      expect((await w('plans', 2)).json.results).toEqual([{ key: 'k', ok: true, rev: 1 }]);
      const specs = await go(rig, 'GET', `${PM}/folder?${FQ({ section: 'specs' })}`);
      const plans = await go(rig, 'GET', `${PM}/folder?${FQ({ section: 'plans' })}`);
      expect(specs.json.values).toEqual([{ key: 'k', value: '1', rev: 1 }]);
      expect(plans.json.values).toEqual([{ key: 'k', value: '2', rev: 1 }]);
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(2);
    } finally { await rig.app.close(); }
  });

  it('no path, no digest', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      const texts: string[] = [];
      const note = (r: { text: string }): void => { texts.push(r.text); };
      note(await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(1, FOLDER_PLACE, [set('k', 1)]) }));
      note(await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: batch(2, DEFAULT_PLACE, [set('k', 1)]) }));
      note(await go(rig, 'GET', `${PM}/folder?${FQ()}`));
      note(await go(rig, 'GET', `${PM}/folder/revision?${FQ()}`));
      note(await go(rig, 'GET', `${PM}?${PQ()}`));
      note(await go(rig, 'GET', `${PM}/revision?${PQ()}`));
      const list = await go(rig, 'GET', `${PM}/list`);
      note(list);
      expect((list.json.rows as unknown[]).length).toBe(2);
      // The folder list's other answers: a label not held and a list that cannot be read.
      rig.folders.now = [];
      note(await go(rig, 'GET', `${PM}/folder?${FQ()}`));
      rig.folders.now = 'fail';
      note(await go(rig, 'GET', `${PM}/folder?${FQ()}`));
      note(await go(rig, 'GET', `${PM}/list`));
      note(await go(rig, 'POST', `${PM}/clear`, { payload: { handles: [BID(5)] } }));
      for (const t of texts) {
        expect(t).not.toContain(PATH_ONE);
        expect(t).not.toContain('/fixture');
        expect(t).not.toContain(DIGEST_ONE);
      }
      expect(texts.length).toBe(11);
    } finally { await rig.app.close(); }
  });

  it('list carries no key or value', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('project-key-text', 'project-value-text')]) });
      await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(2, FOLDER_PLACE, [set('folder-key-text', 'folder-value-text')]) });
      const armed = await go(rig, 'GET', `${PM}/list`);
      for (const t of ['project-key-text', 'project-value-text', 'folder-key-text', 'folder-value-text', 'scope']) expect(armed.text).not.toContain(t);
      const rows = armed.json.rows as Rec[];
      expect(rows.map((r) => Object.keys(r).sort())).toEqual([
        ['bytes', 'handle', 'keys', 'label', 'path', 'savedAt', 'section', 'view'],
        ['bytes', 'handle', 'keys', 'path', 'project', 'savedAt', 'section', 'view'],
      ]);
      expect(rows.map((r) => r.label ?? r.project)).toEqual(['docs-a', 'project-a']);
      expect(armed.json.folderPages).toBeUndefined();
    } finally { await rig.app.close(); }
    // While dark: the folder page is hidden, counted, and named by no label and no path.
    const dark = await pageServer({ dark: true });
    try {
      seedFolderPage(dark, 'docs-a', PATH_ONE, 'folder-key-text', 'folder-value-text');
      await go(dark, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('project-key-text', 'project-value-text')]) });
      const l = await go(dark, 'GET', `${PM}/list`);
      expect(l.status).toBe(200);
      expect((l.json.rows as Rec[]).map((r) => r.project)).toEqual(['project-a']);
      expect(l.json.folderPages).toBe(1);
      for (const t of ['docs-a', '/fixture', DIGEST_ONE, 'folder-key-text', 'project-key-text', 'project-value-text']) expect(l.text).not.toContain(t);
      expect(listCalls(dark), 'a dark list read the folder list').toBe(0);
    } finally { await dark.app.close(); }
  });

  it('dark records flag-off', async () => {
    const dark = await pageServer({ dark: true });
    try {
      const w = await go(dark, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('k', 1)]) });
      expect(w.json.results).toEqual([{ key: 'k', ok: true, rev: 1 }]);
      expect(dark.coord.db.prepare('SELECT savedBy FROM docs_page_memory').all()).toEqual([{ savedBy: 'flag-off' }]);
    } finally { await dark.app.close(); }
    const armed = await pageServer();
    try {
      await go(armed, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('k', 1)]) });
      const by = (armed.coord.db.prepare('SELECT savedBy FROM docs_page_memory').get() as { savedBy: string }).savedBy;
      expect(by.length).toBeGreaterThan(0);
      expect(by).not.toBe('flag-off');
    } finally { await armed.app.close(); }
  });

  it('folder twins refuse dark', async () => {
    const rig = await pageServer({ dark: true, folders: [held(PATH_ONE)] });
    try {
      const before = rig.calls.length;
      for (const d of DOORS.filter((x) => x.url.includes('/folder'))) {
        const r = await go(rig, d.method, d.url, d.method === 'PUT' ? { payload: batch(1, FOLDER_PLACE, [set('k', 1)]) } : {});
        expect({ url: d.url, status: r.status, error: r.json.error }).toEqual({ url: d.url, status: 501, error: 'auth-off' });
      }
      expect(DOORS.filter((x) => x.url.includes('/folder'))).toHaveLength(3);
      expect(rig.calls.length, 'a dark folder twin read the folder list').toBe(before);
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
    } finally { await rig.app.close(); }
  });

  it('body over the limit', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const over = `"${'a'.repeat(PAGE_MEMORY_MAX_BODY_BYTES - 1)}"`;
      expect(Buffer.byteLength(over)).toBe(PAGE_MEMORY_MAX_BODY_BYTES + 1);
      const r = await go(rig, 'PUT', `${PM}?${PQ()}`, { raw: over });
      expect({ status: r.status, body: r.json }).toEqual({ status: 400, body: { ok: false, failure: 'bad-query', why: 'body' } });
      // A body at the limit passes the framework (and is no batch).
      const at = await go(rig, 'PUT', `${PM}?${PQ()}`, { raw: `"${'a'.repeat(PAGE_MEMORY_MAX_BODY_BYTES - 2)}"` });
      expect({ status: at.status, error: at.json.error }).toEqual({ status: 400, error: 'bad-batch' });
    } finally { await rig.app.close(); }
  });

  it('malformed batch', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const ok = batch(1, DEFAULT_PLACE, [set('SENTINEL-KEY', 'SENTINEL-VALUE')]);
      const bad: Rec[] = [
        { ...ok, id: 'SENTINEL-ID' }, { ...ok, extra: 'SENTINEL-EXTRA' }, { ...ok, epoch: -1 }, { ...ok, place: { kind: 'SENTINEL-KIND' } },
        { ...ok, changes: [] }, { ...ok, changes: [{ key: 'SENTINEL-KEY', value: 'not json SENTINEL', seenRev: 0 }] },
        { ...ok, changes: [set('SENTINEL-KEY', 1), set('SENTINEL-KEY', 2)] },
      ];
      for (const body of bad) {
        const r = await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: body });
        expect({ status: r.status, error: r.json.error }).toEqual({ status: 400, error: 'bad-batch' });
        expect(typeof r.json.detail).toBe('string');
        expect(r.text, 'a malformed batch answer quoted the request').not.toContain('SENTINEL');
      }
      const none = await go(rig, 'PUT', `${PM}?${PQ()}`);
      expect({ status: none.status, error: none.json.error }).toEqual({ status: 400, error: 'bad-batch' });
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
    } finally { await rig.app.close(); }
  });

  it('body limit from shared', () => {
    // Read through the symbol scan (the literal-source-pin ratchet's rule): the registrar holds both PUT doors, the clear (review
    // 5086's N9) and their options.
    const text = sourceOfSymbol('server/src/coord/pageMemoryRoutes.ts', 'registerPageMemoryRoutes');
    const puts = [...text.matchAll(/app\.(?:put|post)\('[^']+',\s*(\w+)/g)].map((m) => m[1]!);
    expect(puts).toHaveLength(3);
    for (const opts of puts) {
      const def = new RegExp(`const ${opts}\\b[^;]*;`).exec(text);
      expect(def, `${opts} is declared as a const`).not.toBeNull();
      expect(def![0]).toContain('bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES');
    }
    expect(text).not.toMatch(/1_?048_?576/);
  });

  it('the query is exactly the page, each part checked', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const bad = [
        `${PQ()}&project=project-b`, PQ({ project: 'Not A Project' }), PQ({ view: 'refs/heads/..' }), PQ({ view: 'main' }), PQ({ section: 'nope' }),
        PQ({ path: '../x' }), `${PQ()}&extra=1`, qs({ project: 'project-a', section: 'specs', path: 'board.html' }),
      ];
      for (const q of bad) {
        const r = await go(rig, 'GET', `${PM}?${q}`);
        expect({ q, status: r.status, error: r.json.error }).toEqual({ q, status: 400, error: 'bad-request' });
      }
      const branch = await go(rig, 'GET', `${PM}?${PQ({ view: 'refs/heads/ws/feature' })}`);
      expect(branch.status).toBe(200);
    } finally { await rig.app.close(); }
  });

  it('folder list unmeasured', async () => {
    const rig = await pageServer({ folders: 'fail' });
    try {
      const twins = (): Promise<{ status: number; text: string; json: Rec }>[] => [
        go(rig, 'GET', `${PM}/folder?${FQ()}`), go(rig, 'GET', `${PM}/folder/revision?${FQ()}`),
        go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(1, FOLDER_PLACE, [set('k', 1)]) }),
      ];
      for (const r of await Promise.all(twins())) {
        expect({ status: r.status, error: r.json.error }).toEqual({ status: 503, error: 'folder-unmeasured' });
        expect(r.text).not.toContain(PATH_ONE);
      }
      // A list that answers, with the label's row unreadable and pathless: still unmeasured, never "not held".
      rig.folders.now = [{ label: 'docs-a', path: null, state: 'unreadable' }];
      for (const r of await Promise.all(twins())) {
        expect({ status: r.status, error: r.json.error }).toEqual({ status: 503, error: 'folder-unmeasured' });
      }
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
      // A label the list does not hold: the read refuses `no-memory-here`; a write answers each key and stores nothing.
      rig.folders.now = [held(PATH_ONE, 'docs-b')];
      const read = await go(rig, 'GET', `${PM}/folder?${FQ()}`);
      expect({ status: read.status, error: read.json.error }).toEqual({ status: 409, error: 'no-memory-here' });
      const rev = await go(rig, 'GET', `${PM}/folder/revision?${FQ()}`);
      expect({ status: rev.status, error: rev.json.error }).toEqual({ status: 409, error: 'no-memory-here' });
      const secret = 'sk-a1b2c3d4e5f6a7b8c9d0e1f2';
      const w = await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(2, FOLDER_PLACE, [set('k', 1), set(secret, 2)]) });
      expect({ status: w.status, body: w.json }).toEqual({
        status: 200, body: { ok: true, revision: 0, prev: 0, results: [{ key: 'k', ok: false, why: 'no-memory-here' }, { ok: false, why: 'looks-secret' }] },
      });
      expect(w.text).not.toContain(secret);
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
      // The list says so when it cannot tell whether a folder page's label still names its folder.
      rig.folders.now = [held(PATH_ONE)];
      await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(3, FOLDER_PLACE, [set('k', 1)]) });
      rig.folders.now = 'fail';
      const list = await go(rig, 'GET', `${PM}/list`);
      expect(list.status).toBe(200);
      expect(list.json.foldersUnchecked).toBe(true);
      expect((list.json.rows as Rec[]).map((r) => [r.label, r.earlierFolder])).toEqual([['docs-a', undefined]]);
    } finally { await rig.app.close(); }
  });

  // The coordinator's ruling of 2026-12-05 (condition b): a folder twin's read and its revision keep three answers apart, a
  // label the list does not hold (409 `no-memory-here`), a list or a row that cannot be read (503 `folder-unmeasured`) and a
  // held label whose page has no row (200, the not-held arm). Mutant M1-M30 (a label not held answered as a page with no row).
  for (const [door, noRow] of [
    ['folder', { ok: true, held: false, room: { page: 262_144, project: 4_194_304, box: 67_108_864 } }],
    ['folder/revision', { ok: true, revision: 0, epoch: 0 }],
  ] as const) {
    it(`a folder ${door === 'folder' ? 'read' : 'revision'}: label not held, list unmeasured and no row are three answers`, async () => {
      const rig = await pageServer({ folders: [held(PATH_ONE, 'docs-b')] });
      try {
        const ask = (): Promise<{ status: number; text: string; json: Rec }> => go(rig, 'GET', `${PM}/${door}?${FQ()}`);
        const notHeld = await ask();
        expect({ status: notHeld.status, error: notHeld.json.error }).toEqual({ status: 409, error: 'no-memory-here' });
        expect('held' in notHeld.json, 'a label not held was answered as a page').toBe(false);
        rig.folders.now = 'fail';
        const unmeasured = await ask();
        expect({ status: unmeasured.status, error: unmeasured.json.error }).toEqual({ status: 503, error: 'folder-unmeasured' });
        rig.folders.now = [{ label: 'docs-a', path: null, state: 'unreadable' }];
        const rowUnreadable = await ask();
        expect({ status: rowUnreadable.status, error: rowUnreadable.json.error }).toEqual({ status: 503, error: 'folder-unmeasured' });
        rig.folders.now = [held(PATH_ONE)];
        const none = await ask();
        expect({ status: none.status, body: none.json }).toStrictEqual({ status: 200, body: noRow });
        expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
      } finally { await rig.app.close(); }
    });
  }

  // The coordinator's ruling of 2026-12-05 (conditions c and d): `foldersUnchecked` is `true` only when the list is armed, holds a
  // folder page, and the folder list cannot be read; it is ABSENT, never false, when the list was read or no folder row needed
  // it, and the dark answer is unchanged (no label, no folder read, no flag). Mutant M1-M31 (the flag dropped while unreadable).
  it('the list\'s foldersUnchecked: true while unreadable, absent when read or not needed, and never while dark', async () => {
    const onlyProject = await pageServer({ folders: 'fail' });
    try {
      await go(onlyProject, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('k', 1)]) });
      const l = await go(onlyProject, 'GET', `${PM}/list`);
      expect(l.status).toBe(200);
      expect('foldersUnchecked' in l.json, 'no folder row needed the list, so the flag is absent').toBe(false);
      expect(listCalls(onlyProject), 'a list with no folder row read the folder list').toBe(0);
    } finally { await onlyProject.app.close(); }
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(1, FOLDER_PLACE, [set('k', 1)]) });
      const read = await go(rig, 'GET', `${PM}/list`);
      expect('foldersUnchecked' in read.json, 'the folder list was read, so the flag is absent').toBe(false);
      rig.folders.now = 'fail';
      const unread = await go(rig, 'GET', `${PM}/list`);
      expect(unread.json.foldersUnchecked).toBe(true);
      expect((unread.json.rows as Rec[]).map((r) => r.label)).toEqual(['docs-a']);
    } finally { await rig.app.close(); }
    const dark = await pageServer({ dark: true, folders: 'fail' });
    try {
      seedFolderPage(dark, 'docs-a', PATH_ONE, 'k', 1);
      const l = await go(dark, 'GET', `${PM}/list`);
      expect(l.json).toStrictEqual({ ok: true, rows: [], folderPages: 1 });
      expect(listCalls(dark), 'a dark list read the folder list').toBe(0);
    } finally { await dark.app.close(); }
  });

  it('a read of a page with no row', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const room = { page: 262_144, project: 4_194_304, box: 67_108_864 };
      const r = await go(rig, 'GET', `${PM}?${PQ()}`);
      expect(r.json).toStrictEqual({ ok: true, held: false, room });
      const rev = await go(rig, 'GET', `${PM}/revision?${PQ()}`);
      expect(rev.json).toStrictEqual({ ok: true, revision: 0, epoch: 0 });
      // A write that lands nothing leaves it with no row, and the read still answers the same.
      await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('k', 1, 3)]) });
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(0);
      expect((await go(rig, 'GET', `${PM}?${PQ()}`)).json).toStrictEqual({ ok: true, held: false, room });
    } finally { await rig.app.close(); }
  });

  it('never another page\'s values', async () => {
    const rig = await pageServer({ dark: true });
    try {
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html' })}`, { payload: batch(1, DEFAULT_PLACE, [set('ka', 'va')]) });
      // Another page of the same scope, view and section has no row yet: it is read as a page with none, and its first write
      // is the first of its own page (revision 1, and none of the other page's recorded batches).
      expect((await go(rig, 'GET', `${PM}?${PQ({ path: 'b.html' })}`)).json).toMatchObject({ held: false });
      const wb = await go(rig, 'PUT', `${PM}?${PQ({ path: 'b.html' })}`, { payload: batch(2, DEFAULT_PLACE, [set('kb', 'vb')]) });
      expect(wb.json).toEqual({ ok: true, revision: 1, prev: 0, results: [{ key: 'kb', ok: true, rev: 1 }] });
      const handles = pageRows(rig).map((r) => r.handle);
      expect(new Set(handles).size).toBe(2);
      expect(pageRows(rig).find((r) => r.path === 'b.html')!.recentBatches).not.toContain(BID(1));
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html', section: 'plans' })}`, { payload: batch(3, DEFAULT_PLACE, [set('kc', 'vc')]) });
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html', project: 'project-b' })}`, { payload: batch(4, DEFAULT_PLACE, [set('kd', 'vd')]) });
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html', view: 'refs/heads/feature' })}`, { payload: batch(5, BRANCH_PLACE, [set('ke', 've')]) });
      const a = await go(rig, 'GET', `${PM}?${PQ({ path: 'a.html' })}`);
      expect(a.json.values).toEqual([{ key: 'ka', value: '"va"', rev: 1 }]);
      const b = await go(rig, 'GET', `${PM}?${PQ({ path: 'b.html' })}`);
      expect((b.json.values as Rec[]).map((v) => v.key)).toEqual(['kb']);
      const branch = await go(rig, 'GET', `${PM}?${PQ({ path: 'a.html', view: 'refs/heads/feature' })}`);
      expect((branch.json.values as Rec[]).map((v) => v.key)).toEqual(['ke']);
      expect(branch.json.anchor).toBe('b'.repeat(40));
    } finally { await rig.app.close(); }
  });

  it('clear', async () => {
    const rig = await pageServer({ dark: true });
    try {
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html' })}`, { payload: batch(1, DEFAULT_PLACE, [set('k1', 1)]) });
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'b.html', view: 'refs/heads/feature' })}`, { payload: batch(2, BRANCH_PLACE, [set('k2', 2)]) });
      await go(rig, 'PUT', `${PM}?${PQ({ path: 'c.html', project: 'project-b' })}`, { payload: batch(3, DEFAULT_PLACE, [set('k3', 3)]) });
      const a = (await go(rig, 'GET', `${PM}?${PQ({ path: 'a.html' })}`)).json;
      const b = (await go(rig, 'GET', `${PM}?${PQ({ path: 'b.html', view: 'refs/heads/feature' })}`)).json;
      expect(a.defaultRef).toBe('refs/remotes/origin/main');
      expect(b.anchor).toBe('b'.repeat(40));
      const snapshot = JSON.stringify(pageRows(rig));
      // An unknown handle, and a well-formed random one, clear nothing.
      const none = await go(rig, 'POST', `${PM}/clear`, { payload: { handles: [BID(0xabc), 'f'.repeat(32)] } });
      expect(none.json).toEqual({ ok: true, cleared: 0 });
      expect((await go(rig, 'POST', `${PM}/clear`, { payload: { handles: [] } })).json).toEqual({ ok: true, cleared: 0 });
      expect(JSON.stringify(pageRows(rig))).toBe(snapshot);
      // One page by its handle: its epoch and revision rise, and its anchor, default ref and recorded batches empty.
      const one = await go(rig, 'POST', `${PM}/clear`, { payload: { handles: [a.handle] } });
      expect(one.json).toEqual({ ok: true, cleared: 1 });
      const row = pageRows(rig).find((r) => r.handle === a.handle)!;
      expect(row).toMatchObject({ epoch: 1, revision: 2, anchor: null, defaultRef: null, recentBatches: '[]', bytes: 0, keys: 0, savedAt: null });
      expect(pageRows(rig).filter((r) => r.epoch !== 0)).toHaveLength(1);
      const after = (await go(rig, 'GET', `${PM}?${PQ({ path: 'a.html' })}`)).json;
      expect(after).toMatchObject({ held: true, values: [], epoch: 1, anchor: null, defaultRef: null, handle: a.handle });
      // A device that saw the earlier epoch is refused whole.
      const stale = await go(rig, 'PUT', `${PM}?${PQ({ path: 'a.html' })}`, { payload: batch(4, DEFAULT_PLACE, [set('k1', 9)], 0) });
      expect(stale.json.results).toEqual([{ key: 'k1', ok: false, why: 'cleared-elsewhere' }]);
      // A project: every page of it, the cleared one included (its row is kept); the other project's is untouched.
      const proj = await go(rig, 'POST', `${PM}/clear`, { payload: { project: 'project-a' } });
      expect(proj.json).toEqual({ ok: true, cleared: 2 });
      expect(pageRows(rig).find((r) => r.handle === b.handle)).toMatchObject({ epoch: 1, anchor: null, defaultRef: null, recentBatches: '[]' });
      expect(pageRows(rig).filter((r) => r.scope === 'project-b')).toMatchObject([{ epoch: 0, keys: 1 }]);
      // All of them.
      expect((await go(rig, 'POST', `${PM}/clear`, { payload: { all: true } })).json).toEqual({ ok: true, cleared: 3 });
      expect(countOf(rig, 'docs_page_memory')).toBe(0);
      // A body that is not exactly one form is refused.
      for (const body of [{}, { all: false }, { all: true, project: 'project-a' }, { handles: ['ABC'] }, { handles: 'x' }, { project: 'Not A Project' }, { other: 1 }]) {
        const r = await go(rig, 'POST', `${PM}/clear`, { payload: body });
        expect({ body, status: r.status, error: r.json.error }).toEqual({ body, status: 400, error: 'bad-request' });
      }
    } finally { await rig.app.close(); }
  });

  it('earlier folder', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      const w = await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(1, FOLDER_PLACE, [set('k', 1)]) });
      expect(w.json.results).toEqual([{ key: 'k', ok: true, rev: 1 }]);
      const handle = (await go(rig, 'GET', `${PM}/folder?${FQ()}`)).json.handle as string;
      expect(pageRows(rig).map((r) => r.scope)).toEqual([folderScope('docs-a', DIGEST_ONE)]);
      const rows = async (): Promise<Rec[]> => (await go(rig, 'GET', `${PM}/list`)).json.rows as Rec[];
      expect((await rows()).map((r) => [r.label, r.earlierFolder])).toEqual([['docs-a', undefined]]);
      // The label now names another folder: the page is the earlier folder's, listed so, and the new folder has none.
      rig.folders.now = [held(PATH_TWO)];
      expect((await rows()).map((r) => [r.handle, r.label, r.earlierFolder])).toEqual([[handle, 'docs-a', true]]);
      expect((await go(rig, 'GET', `${PM}/folder?${FQ()}`)).json).toMatchObject({ ok: true, held: false });
      await go(rig, 'PUT', `${PM}/folder?${FQ()}`, { payload: batch(2, FOLDER_PLACE, [set('k', 2)]) });
      const both = await rows();
      expect(both.map((r) => [r.label, r.earlierFolder === true])).toEqual(expect.arrayContaining([['docs-a', true], ['docs-a', false]]));
      expect(both).toHaveLength(2);
      expect(pageRows(rig).map((r) => r.scope).sort()).toEqual([folderScope('docs-a', DIGEST_ONE), folderScope('docs-a', DIGEST_TWO)].sort());
      // A label the list no longer holds is not marked.
      rig.folders.now = [];
      expect((await rows()).map((r) => r.earlierFolder)).toEqual([undefined, undefined]);
      // Its handle clears it.
      rig.folders.now = [held(PATH_TWO)];
      expect((await go(rig, 'POST', `${PM}/clear`, { payload: { handles: [handle] } })).json).toEqual({ ok: true, cleared: 1 });
      expect(pageRows(rig).find((r) => r.handle === handle)).toMatchObject({ epoch: 1, keys: 0 });
    } finally { await rig.app.close(); }
  });

  it('a store that cannot be read answers unavailable, with no text of its error', async () => {
    const rig = await pageServer({ dark: true });
    try {
      await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: batch(1, DEFAULT_PLACE, [set('SENTINEL-KEY', 1)]) });
      rig.coord.db.close();
      for (const d of DOORS.filter((x) => !x.url.includes('/folder'))) {
        const r = await go(rig, d.method, d.url, d.method === 'GET' ? {} : { payload: d.url.endsWith('/clear') ? { all: true } : batch(2, DEFAULT_PLACE, [set('k', 1)]) });
        expect({ door: `${d.method} ${d.url}`, status: r.status, body: r.json }).toEqual({ door: `${d.method} ${d.url}`, status: 503, body: { ok: false, error: 'unavailable' } });
      }
    } finally { await rig.app.close(); }
  });

  it('looks-secret', async () => {
    const rig = await pageServer();
    try {
      const secretKey = 'sk-a1b2c3d4e5f6a7b8c9d0e1f2';
      const secretValue = 'sk-0a9b8c7d6e5f4a3b2c1d0e9f';
      const url = `${PM}?${PQ()}`;
      const first = await go(rig, 'PUT', url, {
        payload: batch(1, DEFAULT_PLACE, [set('plain', secretValue), set(secretKey, 'plain value'), set('stored-key', 'stored value')]),
      });
      expect({ status: first.status, body: first.json }).toStrictEqual({
        status: 200,
        body: {
          ok: true, revision: 1, prev: 0,
          results: [{ key: 'plain', ok: false, why: 'looks-secret' }, { ok: false, why: 'looks-secret' }, { key: 'stored-key', ok: true, rev: 1 }],
        },
      });
      expect(first.text).not.toContain(secretKey);
      expect(first.text).not.toContain(secretValue);
      // A removal of a key that looks secret is the same keyless row, and lands nothing.
      const rm = await go(rig, 'PUT', url, { payload: batch(2, DEFAULT_PLACE, [{ key: secretKey, seenRev: 0 }, { key: 'stored-key', seenRev: 1, value: JSON.stringify('next') }]) });
      expect(rm.json.results).toStrictEqual([{ ok: false, why: 'looks-secret' }, { key: 'stored-key', ok: true, rev: 2 }]);
      // The read and the write answers that follow carry every stored key unaltered.
      const read = await go(rig, 'GET', url);
      expect(read.json.values).toEqual([{ key: 'stored-key', value: '"next"', rev: 2 }]);
      const again = await go(rig, 'PUT', url, { payload: batch(3, DEFAULT_PLACE, [set('stored-key', 'again', 2), set('other', 1)]) });
      expect(again.json.results).toStrictEqual([{ key: 'stored-key', ok: true, rev: 3 }, { key: 'other', ok: true, rev: 3 }]);
      // Nothing of the key is stored: not in the values, and not in the answers the row remembers.
      const stored = JSON.stringify([
        rig.coord.db.prepare('SELECT * FROM docs_page_memory').all(), rig.coord.db.prepare('SELECT * FROM docs_page_memory_pages').all(),
      ]);
      expect(stored).not.toContain(secretKey);
      expect(stored).not.toContain(secretValue);
      expect(stored).not.toContain('sk-');
    } finally { await rig.app.close(); }
  });

  // Review 5086's I3: the probe's notice half. A notice matches no secret shape, so only the notice check refuses it; without
  // it a notice that came back from a masked read would be stored over the value it replaced. A key holding a notice is the
  // keyless row; a plain key whose value holds one keeps its key (design §6.3: the key is what the mask would not alter).
  it('a key or a value holding either mask notice is refused looks-secret', async () => {
    const rig = await pageServer();
    try {
      const url = `${PM}?${PQ()}`;
      let n = 0;
      for (const notice of [SECRET_MASK, SECRET_MASK_TOO_LARGE]) {
        n += 1;
        const k = await go(rig, 'PUT', url, { payload: batch(n, DEFAULT_PLACE, [set(`note ${notice} here`, 1), set(`plain-${n}`, 1)]) });
        expect({ status: k.status, results: k.json.results }).toStrictEqual({
          status: 200, results: [{ ok: false, why: 'looks-secret' }, { key: `plain-${n}`, ok: true, rev: n }],
        });
        const v = await go(rig, 'PUT', url, { payload: batch(100 + n, DEFAULT_PLACE, [set('note', `was ${notice}`, 0)]) });
        expect({ status: v.status, results: v.json.results }).toStrictEqual({ status: 200, results: [{ key: 'note', ok: false, why: 'looks-secret' }] });
      }
      const stored = JSON.stringify(rig.coord.db.prepare('SELECT * FROM docs_page_memory').all());
      expect(stored).not.toContain(SECRET_MASK);
      expect(stored).not.toContain(SECRET_MASK_TOO_LARGE);
    } finally { await rig.app.close(); }
  });

  // Review 5086's N6, the coordinator's ruling 4 (D-9433): a kept id sent again with the same body is answered as it was, and
  // with another body is the client's fault, 400 `bad-batch`, nothing written and no log line, never 503.
  it('a reused batch id', async () => {
    const rig = await pageServer({ dark: true });
    const warn = vi.spyOn(console, 'warn');
    try {
      const url = `${PM}?${PQ()}`;
      const body = batch(1, DEFAULT_PLACE, [set('a', 1), set('b', 2)]);
      const first = await go(rig, 'PUT', url, { payload: body });
      expect(first.status).toBe(200);
      const before = pageRows(rig);
      const again = await go(rig, 'PUT', url, { payload: body });
      expect({ status: again.status, body: again.json }).toStrictEqual({ status: 200, body: first.json });
      warn.mockClear();
      for (const other of [
        batch(1, DEFAULT_PLACE, [set('a', 9), set('b', 2)]), // the same number of changes
        batch(1, DEFAULT_PLACE, [set('a', 1)]), // fewer
        batch(1, DEFAULT_PLACE, [set('a', 1), set('b', 2), set('c', 3)]), // more
      ]) {
        const r = await go(rig, 'PUT', url, { payload: other });
        expect({ status: r.status, error: r.json.error, detail: r.json.detail }).toStrictEqual({ status: 400, error: 'bad-batch', detail: REUSED_ID_DETAIL });
      }
      expect(pageRows(rig)).toStrictEqual(before);
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); await rig.app.close(); }
  });

  // Review 5086's N9: the clear's body limit is shared's too, one byte over is refused by the framework.
  it('the clear\'s body over the limit', async () => {
    const rig = await pageServer({ dark: true });
    try {
      const over = `"${'a'.repeat(PAGE_MEMORY_MAX_BODY_BYTES - 1)}"`;
      const r = await go(rig, 'POST', `${PM}/clear`, { raw: over });
      expect({ status: r.status, body: r.json }).toEqual({ status: 400, body: { ok: false, failure: 'bad-query', why: 'body' } });
      const at = await go(rig, 'POST', `${PM}/clear`, { raw: `"${'a'.repeat(PAGE_MEMORY_MAX_BODY_BYTES - 2)}"` });
      expect({ status: at.status, error: at.json.error }).toEqual({ status: 400, error: 'bad-request' });
    } finally { await rig.app.close(); }
  });

  // Review 5086's N10: a folder twin's label is held to the folder label grammar before any read.
  it('a bad folder label is bad-request before the folder list is read', async () => {
    const rig = await pageServer({ folders: [held(PATH_ONE)] });
    try {
      for (const label of ['Docs-A', '-docs', 'docs a', 'a'.repeat(33), '']) {
        for (const [method, door] of [['GET', ''], ['GET', '/revision'], ['PUT', '']] as const) {
          const r = await go(rig, method, `${PM}/folder${door}?${FQ({ label })}`, method === 'PUT' ? { payload: batch(1, FOLDER_PLACE, [set('a', 1)]) } : {});
          expect({ label, door, status: r.status, error: r.json.error, detail: r.json.detail })
            .toStrictEqual({ label, door, status: 400, error: 'bad-request', detail: 'label is not a folder label' });
        }
      }
      expect(listCalls(rig)).toBe(0);
    } finally { await rig.app.close(); }
  });

  // Review 5086's I2 (D-9434), the coordinator's ruling 3, with the review's measured setup: a real masker holding two 20-byte
  // secrets, four values of about 64 KB, each with 2 800 runs of a held secret's length. Each value passes the write's probe
  // alone, so all four are stored; the read masks each item under its own budget, so all four read back equal. Masked as one
  // frame, the read cut two of them and ended them in the too-large notice. It holds while the masker has one or two live key
  // generations (review 5105's F5, design §4.2's amendment of 2026-12-06); this masker has one.
  it('what the write let in, the read returns unaltered', async () => {
    const BOX = 'box-token-for-the-page-memory-read-case';
    const SECRETS = ['q'.repeat(18) + 'Hd', 'z'.repeat(18) + 'Kx'];
    let masker: SecretMasker | null = null;
    const rig = await pageServer({
      folders: [held(PATH_ONE)],
      masker: (db) => {
        masker = new SecretMasker({ db, token: () => BOX, log: () => {} });
        masker.ingest({ gen: fingerprintGeneration(BOX), rows: SECRETS.map((s, i) => fingerprintRow(BOX, `lane-${i}`, s)) });
        return masker;
      },
    });
    try {
      // CONTROL (review 5105's F4): the masker is armed. A value holding the first held secret is refused with the secret word,
      // so the case below cannot pass on a masker that alters nothing. (A save's answer carries keys and words, never a value,
      // so no line here reads it for the secret: one did, and stayed green with the write's probe switched off.)
      const armed = await go(rig, 'PUT', `${PM}?${PQ()}`, { payload: batch(9, DEFAULT_PLACE, [set('control', `before ${SECRETS[0]} after`)]) });
      expect({ status: armed.status, results: armed.json.results }).toStrictEqual({
        status: 200, results: [{ key: 'control', ok: false, why: 'looks-secret' }],
      });
      // 2 800 runs of 20 bytes, none a held secret, each followed by a space: 58 800 bytes of text, about 64 KB of JSON.
      const runs = (seed: number): string => Array.from({ length: 2_800 }, (_, i) => (seed * 10_000 + i).toString(36).padStart(20, 'm')).join(' ');
      const values = [1, 2, 3, 4].map(runs);
      for (const v of values) expect(JSON.stringify(v).length).toBeLessThan(65_536);
      for (const [url, place] of [[`${PM}?${PQ()}`, DEFAULT_PLACE], [`${PM}/folder?${FQ()}`, FOLDER_PLACE]] as const) {
        const w = await go(rig, 'PUT', url, { payload: batch(1, place, values.map((v, i) => set(`commits-${i}`, v))) });
        expect(w.json.results).toStrictEqual(values.map((_, i) => ({ key: `commits-${i}`, ok: true, rev: 1 })));
        // About 11 200 candidate runs in one read, past one frame's 8 192: measured 41 to 51 ms (the wave's note).
        const r = await go(rig, 'GET', url);
        expect(r.status).toBe(200);
        expect((r.json.values as Rec[]).map((x) => x.value)).toStrictEqual(values.map((v) => JSON.stringify(v)));
        expect(r.text).not.toContain(SECRET_MASK_TOO_LARGE);
      }
    } finally { (masker as SecretMasker | null)?.close(); await rig.app.close(); }
  });

  // D-9434: the five GET doors are the routes file's every GET registration, and the one answer hook masks exactly those item
  // by item, each also masked by the hook at all. Dropping a door from the item path reds this case; dropping the hook's item
  // branch reds the case above.
  it('the five reads are the item-masked routes', () => {
    const text = sourceOfSymbol('server/src/coord/pageMemoryRoutes.ts', 'registerPageMemoryRoutes');
    const gets = [...text.matchAll(/app\.get\('([^']+)'/g)].map((m) => m[1]!);
    expect([...PAGE_MEMORY_READ_ROUTES].sort()).toStrictEqual([...gets].sort());
    expect(gets).toHaveLength(5);
    expect([...ITEM_MASKED_GET_ROUTES].sort()).toStrictEqual([...PAGE_MEMORY_READ_ROUTES].sort());
    for (const p of ITEM_MASKED_GET_ROUTES) expect(MASKED_GET_ROUTES.has(p), p).toBe(true);
  });
});

// Review 5086's N11: the eight doors' no-identity branch. The real composition always mints the console's answer, so this one
// case binds the registrar to a bare app whose actor answers null, as an answer that is not the identity port's would. Every
// door refuses `internal` before it reads anything; a store or folder read would throw here.
describe('the no-identity branch of every door (review 5086\'s N11)', () => {
  it('answers internal on all eight doors, before any read', async () => {
    const app = Fastify({ logger: false });
    const boom = (): never => { throw new Error('read before the identity check'); };
    const deps: PageMemoryDeps = {
      actor: () => null, signIn: () => 'armed', hasSession: () => true, folderList: boom, looksSecret: () => false, now: () => 1,
      readPage: boom, readValues: boom, readStored: boom, readRevision: boom, roomLeft: boom, pageCount: boom, applyBatch: boom, listPages: boom, clearPages: boom,
    };
    registerPageMemoryRoutes(app, deps);
    await app.ready();
    try {
      const doors: [string, string, unknown][] = [
        ['GET', `${PM}?${PQ()}`, undefined], ['GET', `${PM}/folder?${FQ()}`, undefined],
        ['PUT', `${PM}?${PQ()}`, batch(1, DEFAULT_PLACE, [set('a', 1)])], ['PUT', `${PM}/folder?${FQ()}`, batch(1, FOLDER_PLACE, [set('a', 1)])],
        ['GET', `${PM}/revision?${PQ()}`, undefined], ['GET', `${PM}/folder/revision?${FQ()}`, undefined],
        ['GET', `${PM}/list`, undefined], ['POST', `${PM}/clear`, { all: true }],
      ];
      expect(doors).toHaveLength(DOORS.length);
      for (const [method, url, payload] of doors) {
        const res = await app.inject({ method: method as 'GET', url, ...(payload === undefined ? {} : { payload: payload as object }) });
        expect({ url, method, status: res.statusCode, error: (JSON.parse(res.body) as Rec).error }).toStrictEqual({ url, method, status: 500, error: 'internal' });
      }
    } finally { await app.close(); }
  });
});

// The box-wide page row cap's two wiring links (review 5540's F4): the write door hands the policy `deps.pageCount()`, and the
// composition binds `pageCount` to the store's own count. The policy's step and the store's count are pinned in their own files;
// these cases go red when either link is replaced by a constant.
describe('the box-wide page row cap reaches the write door', () => {
  it('through the door\'s deps: with the count at the cap a set on a new page is refused whole and lands nothing; a page that has a row lands', async () => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-page-memory-cap-'), 'coord.db')));
    const db = coord.db;
    const known = { scope: 'project-a', view: ':default', section: 'specs', path: 'p1.html' };
    seedProjectPages(db, 1);
    const applied = vi.fn((k: Parameters<PageMemoryDeps['applyBatch']>[0], b: Parameters<PageMemoryDeps['applyBatch']>[1], v: Parameters<PageMemoryDeps['applyBatch']>[2], by: string, now: number) =>
      applyBatch(db, k, b, v, by, now));
    const app = Fastify({ logger: false });
    const boom = (): never => { throw new Error('not read by a project write'); };
    const deps: PageMemoryDeps = {
      actor: () => 'flag-off', signIn: () => 'dark', hasSession: () => false, folderList: boom, looksSecret: () => false, now: () => 2000,
      readPage: (k) => readPage(db, k), readValues: (k) => readValues(db, k), readStored: (k) => readStored(db, k),
      readRevision: (k) => readRevision(db, k), roomLeft: (k) => roomLeft(db, k), pageCount: () => PAGE_MEMORY_MAX_PAGES,
      applyBatch: applied, listPages: () => listPages(db), clearPages: (f) => clearPages(db, f),
    };
    registerPageMemoryRoutes(app, deps);
    await app.ready();
    try {
      const fresh = await app.inject({ method: 'PUT', url: `${PM}?${PQ({ path: 'new.html' })}`, payload: batch(1, DEFAULT_PLACE, [set('a', 1), set('b', 2)]) });
      expect({ status: fresh.statusCode, results: (JSON.parse(fresh.body) as Rec).results }).toStrictEqual({
        status: 200, results: [{ key: 'a', ok: false, why: 'not-accepted' }, { key: 'b', ok: false, why: 'not-accepted' }],
      });
      // The door hands every verdict to the store; a refused one lands nothing, and the store makes no row for it.
      expect(applied).toHaveBeenCalledTimes(1);
      expect(applied.mock.calls[0]![2]).toMatchObject({ kind: 'apply', landed: false });
      expect(readPage(db, { ...known, path: 'new.html' })).toBeNull();
      expect(pageCount(db)).toBe(1);
      const kept = await app.inject({ method: 'PUT', url: `${PM}?${PQ({ path: 'p1.html' })}`, payload: batch(2, DEFAULT_PLACE, [set('more', 1)]) });
      expect({ status: kept.statusCode, results: (JSON.parse(kept.body) as Rec).results }).toStrictEqual({ status: 200, results: [{ key: 'more', ok: true, rev: 2 }] });
      expect(applied).toHaveBeenCalledTimes(2);
      expect(applied.mock.calls[1]![2]).toMatchObject({ kind: 'apply', landed: true });
      expect(readStored(db, known).has('more')).toBe(true);
    } finally { await app.close(); }
  });

  it('through the real composition: a box holding 4 096 page rows refuses a set on a new page whole, and a page that has a row lands', async () => {
    const rig = await pageServer({ dark: true });
    try {
      seedProjectPages(rig.coord.db, PAGE_MEMORY_MAX_PAGES);
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(PAGE_MEMORY_MAX_PAGES);
      const fresh = await go(rig, 'PUT', `${PM}?${PQ({ path: 'new.html' })}`, { payload: batch(1, DEFAULT_PLACE, [set('a', 1)]) });
      expect({ status: fresh.status, results: fresh.json.results }).toStrictEqual({ status: 200, results: [{ key: 'a', ok: false, why: 'not-accepted' }] });
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(PAGE_MEMORY_MAX_PAGES);
      const kept = await go(rig, 'PUT', `${PM}?${PQ({ path: 'p1.html' })}`, { payload: batch(2, DEFAULT_PLACE, [set('more', 1)]) });
      expect({ status: kept.status, results: kept.json.results }).toStrictEqual({ status: 200, results: [{ key: 'more', ok: true, rev: 2 }] });
      expect(countOf(rig, 'docs_page_memory_pages')).toBe(PAGE_MEMORY_MAX_PAGES);
    } finally { await rig.app.close(); }
  }, 120_000);
});
