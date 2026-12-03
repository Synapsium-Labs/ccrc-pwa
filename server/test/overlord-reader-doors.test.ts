// Overlord W2r PR 1 (plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`; spec C94, Table 3.9d): the five reader doors
// (`POST /api/overlord/docs`, `GET /api/overlord/items/:id`, `.../programmes/:slug/story`, `.../landing`, `.../feed`) through the
// REAL gate runner over a fixture `coord.db`, the REAL read runner and a real `OperatorModelStore` on a fixture file, with readers
// built from fakes that count their calls (so a refusal case can say "nothing was read"). The last describe runs `readerPortsOf`
// over a REAL `CoordStore`. Modelled on `overlord-board-door.test.ts`. Fixture names only; temp databases only.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { SecretMasker } from '../src/accounts/mask.js';
import { issueActKey } from '../src/continuity/actKeyStore.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { overlordGateRun, type OverlordGateDeps } from '../src/coord/overlordGateRun.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from '../src/coord/overlordGateStore.js';
import { OVERLORD_DOCS_BODY_LIMIT_BYTES, readerPortsOf, registerOverlordReaderRoutes, type OverlordReaderPorts } from '../src/coord/overlordReaderRoutes.js';
import type { OverlordDocsRead } from '../src/coord/overlordReaderPorts.js';
import { runOverlordRead } from '../src/coord/overlordRead.js';
import { landingLineRead } from '../src/coord/landingRead.js';
import { writeOperatorSecret } from '../src/coord/ledgersSecrets.js';
import { CoordStore } from '../src/coord/store.js';
import { parseDocsApiQuery } from '../src/docs/policy.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import type { DocsIndexOk, DocsTreeOk, DocsRefSpec } from '../../shared/docs.js';
import type { LandingEntry } from '../../shared/landingLine.js';
import type { ItemView } from '../../shared/ledgers.js';
import { itemMarkable } from '../src/coord/answerMarks.js';
import type { ReadDoor } from '../../shared/operatorMessages.js';
import { READ_CEILINGS } from '../../shared/overlordInbox.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import type { NotifyEvent } from '../../shared/api.js';
import { CONTROL_HEAD_SHA, CONTROL_NOW, controlRead, landingStoreOver } from './landingFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const TOKEN = 'a'.repeat(64);
const BODY = 'lane-a-overlord';            // the Overlord's session id
const OTHER = 'lane-b-project-a';          // any other session
const INC = 'inc-1';
const COMMIT = 'c'.repeat(40);
const DESIGNATED: DesignationRead = {
  kind: 'designated', sessionId: BODY, term: 1,
  row: { bound: { sessionId: BODY, generation: INC }, pending: null, term: 1, designatedTerm: 1 },
} as unknown as DesignationRead;
const issuer = (): PrivacyIssuer => {
  let last = 0;
  return { kind: 'ready', issue: (high) => { last = Math.max(high ?? 0, last) + 1; return { ok: true, id: last }; } };
};

let s: CoordStore;
let seq = 0;
beforeAll(() => { s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-reader-doors-'), '.ccrc', 'coord.db'))); });
afterAll(removeTmpFixtures);
const apps: FastifyInstance[] = [];
const dbs: DatabaseSync[] = [];
afterEach(async () => {
  for (const db of dbs.splice(0)) if (db.isOpen) db.close();
  await Promise.all(apps.splice(0).map((a) => a.close()));
  s.db.exec('DELETE FROM overlord_fence_refusals');
});

/** Mint the Overlord identity's next generation, active, with an act key (the board door suite's own fixture). */
function fresh(): GenRow {
  seq += 1;
  const r0 = s.insertStart({ sessionId: BODY, reportId: `rr-${seq}`, uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW + seq, receivedAt: NOW + seq, doorNonceSha256: null });
  if (!r0.ok) throw new Error('start not recorded');
  const live = s.liveGenerations();
  if (!live.ok) throw new Error(live.detail);
  const old = live.rows.find((g) => g.identity === 'overlord');
  const mint: MintInput = { identity: 'overlord', sessionId: BODY, role: 'coordinator', term: 1, rowIncarnation: null, startId: r0.id,
    startReportedAt: NOW + seq, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000 + seq,
    proc: `p${seq}`, now: NOW };
  const m = s.mintGeneration(mint, old === undefined ? null : genExpectOf(old), true);
  if (!m.ok) throw new Error('not minted');
  s.db.prepare("UPDATE continuity_generations SET state = 'active', deadlineAt = NULL WHERE id = ?").run(m.id);
  const after = s.liveGenerations();
  if (!after.ok) throw new Error(after.detail);
  const gen = after.rows.find((g) => g.id === m.id)!;
  const issued = issueActKey(s.db, { generationId: gen.id, nonceSha256: createHash('sha256').update(`n-${seq}`).digest('hex'),
    keySha256: createHash('sha256').update(`key-${seq}`, 'utf8').digest('hex'), issuedAt: NOW });
  if (!issued.ok) throw new Error('key not issued');
  return gen;
}

// ── the readers' fakes ──────────────────────────────────────────────────────────────────────────────────────────────
const DEFAULT_REF = { requested: null, served: 'refs/heads/main', name: 'main', side: 'local', commit: COMMIT };
const treeOf = (): DocsTreeOk => ({
  ref: DEFAULT_REF,
  entries: [
    { section: 'specs', path: 'a.md', committed: { kind: 'file', blob: 'b1', size: 10 }, draft: null },
    // a draft-only file, and one untracked: not committed, so never listed
    { section: 'specs', path: 'draft-only.md', committed: null, draft: { state: 'untracked' } },
    { section: 'specs', path: 'b.md', committed: { kind: 'file', blob: 'b2', size: 20 }, draft: { state: 'modified' } },
    { section: 'plans', path: 'link.md', committed: { kind: 'symlink', blob: 'b3', size: null }, draft: null },
  ],
}) as unknown as DocsTreeOk;
const indexOf = (): DocsIndexOk => ({
  projects: [
    { project: 'project-a', state: 'ready', github: { state: 'none' }, default: { name: 'main', via: 'x', commit: COMMIT }, sections: { specs: 2 } },
    { project: 'project-b', state: 'not-a-git-repo', github: { state: 'none' } },
  ],
}) as unknown as DocsIndexOk;
const itemOf = (id: number): ItemView => ({ id, program: 'prog-a', title: 'Decide the naming', state: 'open', secretSet: null }) as unknown as ItemView;
const eventOf = (seq: number, title: string): NotifyEvent => ({ seq, at: NOW, kind: 'done', sessionId: OTHER, title, body: 'b', runId: null });
const landingEntries = [{ id: 1, project: 'project-a', pr: 7 }, { id: 2, project: 'project-a', pr: 12 }];
const landingViewOf = (project: string) => ({ project, operatorPaused: false, mainRedHold: false, entries: landingEntries,
  order: { paused: false, order: [], head: null }, entriesScope: 'open', binding: { mode: 'held', reason: 'opt-in-unknown', entryId: 1 },
  recovery: { subjects: [], hold: null } });

interface Fakes {
  index?: Awaited<ReturnType<OverlordDocsRead['index']>>;
  tree?: Awaited<ReturnType<OverlordDocsRead['tree']>>;
  file?: Awaited<ReturnType<OverlordDocsRead['file']>>;
  landing?: ReturnType<NonNullable<OverlordReaderPorts['landing']>>;
}
interface Fake { ports: OverlordReaderPorts; touched: () => number; calls: Record<string, unknown[][]> }
function fakeReaders(f: Fakes = {}): Fake {
  const calls: Record<string, unknown[][]> = { index: [], tree: [], file: [], item: [], story: [], landing: [], feed: [] };
  const hit = (k: string, ...a: unknown[]): void => { calls[k]!.push(a); };
  const docs: OverlordDocsRead = {
    index: async () => { hit('index'); return f.index ?? { ok: true, answer: indexOf() }; },
    tree: async (project, ref) => { hit('tree', project, ref); return f.tree ?? { ok: true, answer: treeOf() }; },
    file: async (project, pin) => { hit('file', project, pin); return f.file ?? { ok: true, text: 'hello' }; },
  };
  const ports: OverlordReaderPorts = {
    docs,
    item: (id) => { hit('item', id); return id === 999 ? null : itemOf(id); },
    story: (slug) => { hit('story', slug); return slug === 'prog-a' ? ([{ at: NOW, kind: 'started' }, { at: NOW + 1, kind: 'paused' }] as never) : null; },
    landing: (project, pr) => { hit('landing', project, pr); return f.landing ?? ({ ok: true, view: landingViewOf(project) } as never); },
    feed: (program, limit) => { hit('feed', program, limit); return [eventOf(1, 'one'), eventOf(2, 'two'), eventOf(3, 'three')]; },
    now: () => NOW,
  };
  return { ports, touched: () => Object.values(calls).reduce((n, c) => n + c.length, 0), calls };
}

// ── the rig ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Rig {
  app: FastifyInstance; gen: GenRow; store: OperatorModelStore; fake: Fake;
  lines: () => Record<string, unknown>[];
}
interface RigOpts {
  words?: readonly string[];
  fakes?: Fakes;
  /** Readers to register instead of the fakes (the `readerPortsOf` rows). */
  readers?: OverlordReaderPorts;
  ledgerFails?: boolean;
}
async function rig(o: RigOpts = {}): Promise<Rig> {
  const gen = fresh();
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-reader-doors-store-')));
  dbs.push(db);
  const store = new OperatorModelStore(db, issuer());
  const gateDeps: OverlordGateDeps = {
    identity: {
      session: async (sessionId, uuid) => ({ ok: true, sessionId, uuid, actor: { kind: 'session', subject: sessionId } as never }),
      incarnation: async () => ({ kind: 'measured', incarnation: INC }) as never,
    },
    designation: () => DESIGNATED,
    authority: () => ({ kind: 'coherent' }),
    ladder: () => ({ kind: 'read', rung: { rung: 'full', operatorRung: 'full', binding: [], readBy: [] } }),
    generations: () => s.liveGenerations(),
    continuityLive: () => true,
    cardRead: () => ({ ok: true, read: { current: true } as never }),
    actKey: (g, k) => actKeyFact(s.db, g, k),
    counter: (g, c) => advanceCounterGuarded(s.db, g, c),
    witness: () => ({ kind: 'witnessed', witnessId: 7 }),
    recordWitness: () => true,
    recordFenceRefusal: (r) => { recordFenceRefusal(s.db, r); },
    serverWords: () => o.words ?? ['overlord-v1', 'overlord-readers-v1'],
    now: () => NOW,
  };
  const ledger = o.ledgerFails === true
    ? { servedReadsSince: (d: ReadDoor, t: number, c: 'operator' | 'overlord') => store.servedReadsSince(d, t, c), recordRead: () => ({ ok: false as const, error: 'write-failed' as const, detail: 'a fixture write failure' }) }
    : store;
  const fake = fakeReaders(o.fakes);
  const app = Fastify({ logger: false });
  apps.push(app);
  registerOverlordReaderRoutes(app, {
    mailToken: () => TOKEN, gate: overlordGateRun(gateDeps),
    readRunner: runOverlordRead({ ledger, turn: async () => 'done', now: () => NOW }),
    readers: o.readers ?? fake.ports,
  });
  await app.ready();
  return { app, gen, store, fake, lines: () => db.prepare('SELECT door, caller, scope, count, outcome FROM read_ledger ORDER BY id').all() as never };
}

const HEADERS = { 'x-ccrc-mail-token': TOKEN };
const json = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;
const q = (who: string): string => `byId=${who}&byUuid=u-1`;
const post = (r: Rig, body: unknown, headers: Record<string, string> = HEADERS): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'POST', url: '/api/overlord/docs', headers, payload: body as never });
const get = (r: Rig, url: string, headers: Record<string, string> = HEADERS): Promise<LightMyRequestResponse> =>
  r.app.inject({ method: 'GET', url, headers });
const docsBody = (who: string, extra: Record<string, unknown> = { view: 'projects' }) => ({ byId: who, byUuid: 'u-1', ...extra });
/** A refusal left nothing behind: nothing was read and no ledger line was written. */
const untouched = (r: Rig): void => { expect([r.fake.touched(), r.lines()]).toEqual([0, []]); };

interface DoorCase {
  door: ReadDoor;
  /** The door's served call (a plain one), and with a caller of choice, headers of choice, and with no pair at all. */
  call: (r: Rig, who?: string, headers?: Record<string, string>) => Promise<LightMyRequestResponse>;
  noPair: (r: Rig) => Promise<LightMyRequestResponse>;
  scope: string; count: number;
  shape: (b: Record<string, unknown>) => void;
}
const DOORS: DoorCase[] = [
  { door: 'docs', scope: 'projects', count: 2,
    call: (r, who = BODY, h = HEADERS) => post(r, docsBody(who), h),
    noPair: (r) => post(r, { view: 'projects' }),
    shape: (b) => { expect(b).toMatchObject({ ok: true, view: 'projects', at: NOW }); expect((b['projects'] as { project: string }[]).map((p) => p.project)).toEqual(['project-a', 'project-b']); } },
  { door: 'item', scope: 'item:7', count: 1,
    call: (r, who = BODY, h = HEADERS) => get(r, `/api/overlord/items/7?${q(who)}`, h),
    noPair: (r) => get(r, '/api/overlord/items/7'),
    shape: (b) => { expect(b).toMatchObject({ ok: true, at: NOW, item: { id: 7, title: 'Decide the naming' } }); } },
  { door: 'programme-story', scope: 'prog-a', count: 2,
    call: (r, who = BODY, h = HEADERS) => get(r, `/api/overlord/programmes/prog-a/story?${q(who)}`, h),
    noPair: (r) => get(r, '/api/overlord/programmes/prog-a/story'),
    shape: (b) => { expect(b).toMatchObject({ ok: true, at: NOW, slug: 'prog-a' }); expect(b['history']).toHaveLength(2); } },
  { door: 'landing', scope: 'project-a', count: 2,
    call: (r, who = BODY, h = HEADERS) => get(r, `/api/overlord/landing?project=project-a&${q(who)}`, h),
    noPair: (r) => get(r, '/api/overlord/landing?project=project-a'),
    shape: (b) => { expect(b).toMatchObject({ ok: true, at: NOW, project: 'project-a', entriesScope: 'open' }); expect(b['entries']).toHaveLength(2); } },
  { door: 'feed', scope: 'all', count: 3,
    call: (r, who = BODY, h = HEADERS) => get(r, `/api/overlord/feed?${q(who)}`, h),
    noPair: (r) => get(r, '/api/overlord/feed'),
    shape: (b) => { expect(b).toMatchObject({ ok: true, at: NOW, program: null }); expect((b['events'] as { title: string }[]).map((e) => e.title)).toEqual(['one', 'two', 'three']); } },
];

describe.each(DOORS)('the $door reader door: the gate first, nothing read before every refusal has had its turn', (d) => {
  it('no box token, or a wrong one, is 401 unauthenticated; a missing pair is 400 bad-request: nothing read, no line', async () => {
    const r = await rig();
    const none = await d.call(r, BODY, {});
    expect(none.statusCode).toBe(REFUSAL_STATUS.unauthenticated);
    expect(json(none)).toMatchObject({ ok: false, error: 'unauthenticated' });
    expect((await d.call(r, BODY, { 'x-ccrc-mail-token': 'b'.repeat(64) })).statusCode).toBe(REFUSAL_STATUS.unauthenticated);
    const bare = await d.noPair(r);
    expect(bare.statusCode).toBe(400);
    expect(json(bare)).toMatchObject({ ok: false, error: 'bad-request' });
    untouched(r);
  });

  it('a session that is not the designated one is refused not-the-overlord: nothing read, no line', async () => {
    const r = await rig();
    const res = await d.call(r, OTHER);
    expect(res.statusCode).toBe(REFUSAL_STATUS['not-the-overlord']);
    expect(json(res)).toMatchObject({ ok: false, error: 'not-the-overlord' });
    untouched(r);
  });

  it('without overlord-readers-v1 in the gate\'s server words: capability-missing, nothing read, no line', async () => {
    const r = await rig({ words: ['overlord-v1'] });
    const res = await d.call(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['capability-missing']);
    expect(json(res)).toMatchObject({ error: 'capability-missing' });
    untouched(r);
  });

  it('a served read answers 200 in the door\'s shape and writes exactly one line with its scope and count', async () => {
    const r = await rig();
    const res = await d.call(r);
    expect(res.statusCode, res.body).toBe(200);
    d.shape(json(res));
    expect(r.lines()).toEqual([{ door: d.door, caller: 'overlord', scope: d.scope, count: d.count, outcome: 'rows' }]);
  });

  it('with the ceiling\'s worth of served lines of this door in the window the next read is read-ceiling with retryAfterS; lines of other doors do not count', async () => {
    const r = await rig();
    const line = (door: ReadDoor): void => {
      const w = r.store.recordRead({ at: NOW - 60_000, door, caller: 'overlord', scope: 'all', count: 1, outcome: 'rows', generation: null, generationRead: 'unmeasured', turnState: 'done' });
      if (!w.ok) throw new Error(`fixture line refused: ${w.detail}`);
    };
    const others = (['history', 'board', 'docs', 'item', 'programme-story', 'landing', 'feed'] as ReadDoor[]).filter((x) => x !== d.door);
    for (const o of others) for (let i = 0; i < 3; i += 1) line(o);   // other doors' lines, far under their own ceilings
    for (let i = 0; i < READ_CEILINGS[d.door].perHour - 1; i += 1) line(d.door);
    expect((await d.call(r)).statusCode).toBe(200);                      // the ceiling's last read: other doors' lines did not count
    const before = r.fake.touched();
    const res = await d.call(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(json(res)).toMatchObject({ ok: false, error: 'read-ceiling', retryAfterS: expect.any(Number) });
    expect(r.fake.touched()).toBe(before);
  });

  it('a ledger whose write fails answers 503 write-failed and sends no answer content', async () => {
    const r = await rig({ ledgerFails: true });
    const res = await d.call(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['write-failed']);
    expect(json(res)).toMatchObject({ ok: false, error: 'write-failed' });
    for (const text of ['Decide the naming', 'project-b', 'prog-a', 'three', '"events"', '"projects"', '"history"', '"entries"']) expect(res.body, text).not.toContain(text);
  });
});

describe('POST /api/overlord/docs: the three views over the Docs reader\'s own reads', () => {
  it('the tree view lists committed files only: a draft-only or untracked file, a symlink and every draft field are absent', async () => {
    const r = await rig();
    const res = await post(r, docsBody(BODY, { view: 'tree', project: 'project-a' }));
    expect(res.statusCode, res.body).toBe(200);
    const b = json(res);
    expect(b).toMatchObject({ ok: true, view: 'tree', project: 'project-a', ref: { requested: null, name: 'main', served: 'refs/heads/main', side: 'local', commit: COMMIT } });
    expect(b['files']).toEqual([{ section: 'specs', path: 'a.md', size: 10 }, { section: 'specs', path: 'b.md', size: 20 }]);
    expect(res.body).not.toContain('draft-only');
    expect(res.body).not.toContain('untracked');
    expect(res.body).not.toContain('"draft"');
    expect(r.fake.calls['tree']).toEqual([['project-a', null]]);
    expect(r.lines()).toEqual([{ door: 'docs', caller: 'overlord', scope: 'project-a@default', count: 2, outcome: 'rows' }]);
  });

  it('the file view reads the committed pin at the tree\'s commit and served ref, and answers the text', async () => {
    const r = await rig();
    const res = await post(r, docsBody(BODY, { view: 'file', project: 'project-a', section: 'specs', path: 'a.md' }));
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toMatchObject({ ok: true, view: 'file', project: 'project-a', section: 'specs', path: 'a.md', text: 'hello', ref: { commit: COMMIT } });
    expect(r.fake.calls['file']).toEqual([['project-a', { kind: 'committed', commit: COMMIT, servedRef: 'refs/heads/main', section: 'specs', path: 'a.md' }]]);
    expect(r.lines()).toEqual([{ door: 'docs', caller: 'overlord', scope: 'project-a/specs/a.md@default', count: 1, outcome: 'rows' }]);
  });

  it('a path the tree does not list is 200 { ok:false, failure: absent-path } with no file read; a draft-only path is absent too; a symlink is not-a-file', async () => {
    const r = await rig();
    for (const [section, p, word] of [['specs', 'nope.md', 'absent-path'], ['specs', 'draft-only.md', 'absent-path'], ['plans', 'link.md', 'not-a-file']] as const) {
      const res = await post(r, docsBody(BODY, { view: 'file', project: 'project-a', section, path: p }));
      expect([res.statusCode, json(res)], p).toEqual([200, { ok: false, view: 'file', failure: word }]);
    }
    expect(r.fake.calls['file']).toEqual([]);
    expect(r.lines().map((l) => [l['outcome'], l['count']])).toEqual([['absent-path', 0], ['absent-path', 0], ['not-a-file', 0]]);
  });

  it('the Docs reader\'s own file failure (version-moved) is a 200 failure answer carrying no text, and a non-served line', async () => {
    const r = await rig({ fakes: { file: { ok: false, failure: 'version-moved' } } });
    const res = await post(r, docsBody(BODY, { view: 'file', project: 'project-a', section: 'specs', path: 'a.md' }));
    expect([res.statusCode, json(res)]).toEqual([200, { ok: false, view: 'file', failure: 'version-moved' }]);
    expect(r.lines()).toEqual([{ door: 'docs', caller: 'overlord', scope: 'project-a/specs/a.md@default', count: 0, outcome: 'version-moved' }]);
  });

  it('a keyed view takes only its own keys: label, folder and draft are 400 bad-request unknown-key, nothing read', async () => {
    const r = await rig();
    for (const extra of [
      { view: 'projects', label: 'x' }, { view: 'tree', project: 'project-a', label: 'x' }, { view: 'tree', project: 'project-a', folder: 'x' },
      { view: 'file', project: 'project-a', section: 'specs', path: 'a.md', draft: 'x' }, { view: 'tree', project: 'project-a', section: 'specs' },
    ]) {
      const res = await post(r, docsBody(BODY, extra));
      expect([res.statusCode, json(res)], JSON.stringify(extra)).toMatchObject([400, { ok: false, error: 'bad-request', refusal: 'unknown-key' }]);
    }
    untouched(r);
  });

  it('a raster path is 400 not-a-text-document, nothing read', async () => {
    const r = await rig();
    const res = await post(r, docsBody(BODY, { view: 'file', project: 'project-a', section: 'specs', path: 'a.png' }));
    expect([res.statusCode, json(res)]).toMatchObject([400, { error: 'bad-request', refusal: 'not-a-text-document' }]);
    untouched(r);
  });

  it('a body over the 8 KiB bound is refused oversize, nothing read', async () => {
    const r = await rig();
    const res = await post(r, docsBody(BODY, { view: 'file', project: 'project-a', section: 'specs', path: 'a'.repeat(OVERLORD_DOCS_BODY_LIMIT_BYTES + 100) }));
    expect(res.statusCode).toBe(REFUSAL_STATUS.oversize);
    expect(json(res)).toMatchObject({ ok: false, error: 'oversize' });
    untouched(r);
  });

  it('a missing key, a bad view and a non-object body are 400 bad-request with the shape reader\'s own word', async () => {
    const r = await rig();
    expect((await post(r, docsBody(BODY, { view: 'tree' }))).body).toContain('missing-key');
    expect((await post(r, docsBody(BODY, { view: 'dir' }))).body).toContain('bad-view');
    expect((await post(r, docsBody(BODY, { view: 'tree', project: 5 }))).body).toContain('not-text');
    untouched(r);
  });
});

describe('POST /api/overlord/docs: a ref the Docs reader refuses is refused here too', () => {
  const REFS = ['main', 'feature-x', 'team/feature-x', 'origin/main', 'v1.0', 'abc1234', '..', '-x', 'a b', 'refs/heads/main', 'a..b', 'x~1', 'a'.repeat(300)];

  it('for each ref: the door refuses with the tree parser\'s own failure word exactly when it refuses, else asks the tree reader for its parsed ref', async () => {
    let refused = 0;
    let accepted = 0;
    for (const ref of REFS) {
      const parsed = parseDocsApiQuery('tree', { ref });
      const r = await rig();
      const res = await post(r, docsBody(BODY, { view: 'tree', project: 'project-a', ref }));
      const label = `ref ${ref.slice(0, 40)}`;
      if (!parsed.ok) {
        refused += 1;
        expect([res.statusCode, json(res)['refusal'], r.fake.touched(), r.lines()], label).toEqual([400, parsed.failure, 0, []]);
      } else {
        accepted += 1;
        expect(res.statusCode, `${label}: ${res.body}`).toBe(200);
        expect(r.fake.calls['tree'], label).toEqual([['project-a', (parsed.req as { ref: DocsRefSpec | null }).ref]]);
      }
    }
    // the table is not vacuous: it holds refs on both sides of the parser
    expect(refused).toBeGreaterThan(2);
    expect(accepted).toBeGreaterThan(2);
  });

  it('a bad project name is refused with the Docs reader\'s own word, nothing read', async () => {
    const r = await rig();
    const res = await post(r, docsBody(BODY, { view: 'tree', project: '../etc' }));
    expect([res.statusCode, json(res)]).toMatchObject([400, { error: 'bad-request', refusal: 'bad-project' }]);
    untouched(r);
  });

  it('a tree read that answers unresolved-ref is a 200 { ok:false, view: tree, failure } whose one line has outcome unresolved-ref', async () => {
    const r = await rig({ fakes: { tree: { ok: false, failure: 'unresolved-ref' } } });
    const res = await post(r, docsBody(BODY, { view: 'tree', project: 'project-a', ref: 'feature-x' }));
    expect([res.statusCode, json(res)]).toEqual([200, { ok: false, view: 'tree', failure: 'unresolved-ref' }]);
    expect(r.lines()).toEqual([{ door: 'docs', caller: 'overlord', scope: 'project-a@feature-x', count: 0, outcome: 'unresolved-ref' }]);
  });
});

describe('GET /api/overlord/items/:id', () => {
  it('an unknown id is refused unknown-item and its line has outcome unknown-item', async () => {
    const r = await rig();
    const res = await get(r, `/api/overlord/items/999?${q(BODY)}`);
    expect(res.statusCode).toBe(REFUSAL_STATUS['unknown-item']);
    expect(json(res)).toMatchObject({ ok: false, error: 'unknown-item' });
    expect(r.lines()).toEqual([{ door: 'item', caller: 'overlord', scope: 'item:999', count: 0, outcome: 'unknown-item' }]);
  });

  it.each(['0', 'abc', '1e3', '-4', '007'])('the id %s is 400 bad-request, nothing read, no line', async (id) => {
    const r = await rig();
    const res = await get(r, `/api/overlord/items/${id}?${q(BODY)}`);
    expect([res.statusCode, json(res)['error']]).toEqual([400, 'bad-request']);
    untouched(r);
  });
});

describe('GET /api/overlord/programmes/:slug/story', () => {
  it('an unknown slug is refused unknown-programme with a line of that outcome', async () => {
    const r = await rig();
    const res = await get(r, `/api/overlord/programmes/prog-zz/story?${q(BODY)}`);
    expect(res.statusCode).toBe(REFUSAL_STATUS['unknown-programme']);
    expect(json(res)).toMatchObject({ ok: false, error: 'unknown-programme' });
    expect(r.lines()).toEqual([{ door: 'programme-story', caller: 'overlord', scope: 'prog-zz', count: 0, outcome: 'unknown-programme' }]);
  });
});

describe('GET /api/overlord/landing', () => {
  it('the landing read\'s own refusal (landing-fenced) is refused at its own status with its recovery word, and its line carries that outcome', async () => {
    const r = await rig({ fakes: { landing: { ok: false, error: 'landing-fenced', recovery: 'replay' } as never } });
    const res = await get(r, `/api/overlord/landing?project=project-a&${q(BODY)}`);
    expect(res.statusCode).toBe(REFUSAL_STATUS['landing-fenced']);
    expect(json(res)).toMatchObject({ ok: false, error: 'landing-fenced', recovery: 'replay' });
    expect(r.lines()).toEqual([{ door: 'landing', caller: 'overlord', scope: 'project-a', count: 0, outcome: 'landing-fenced' }]);
  });

  it('a missing project, and a bad pr, are 400 bad-request, nothing read, no line', async () => {
    const r = await rig();
    for (const url of [`/api/overlord/landing?${q(BODY)}`, `/api/overlord/landing?project=project-a&pr=0&${q(BODY)}`, `/api/overlord/landing?project=project-a&pr=x&${q(BODY)}`]) {
      const res = await get(r, url);
      expect([res.statusCode, json(res)['error']], url).toEqual([400, 'bad-request']);
    }
    untouched(r);
  });

  it('pr is passed to the reader as a number, project as asked', async () => {
    const r = await rig();
    expect((await get(r, `/api/overlord/landing?project=project-a&pr=12&${q(BODY)}`)).statusCode).toBe(200);
    expect(r.fake.calls['landing']).toEqual([['project-a', 12]]);
  });
});

describe('GET /api/overlord/feed', () => {
  const feedCall = async (query: string): Promise<{ res: LightMyRequestResponse; r: Rig }> => {
    const r = await rig();
    return { res: await get(r, `/api/overlord/feed?${query}&${q(BODY)}`), r };
  };

  it('limit absent reads 50, the program is null, and 500 is capped to 200', async () => {
    const a = await feedCall('');
    expect(a.res.statusCode).toBe(200);
    expect(a.r.fake.calls['feed']).toEqual([[null, 50]]);
    const b = await feedCall('limit=500');
    expect(b.r.fake.calls['feed']).toEqual([[null, 200]]);
    const c = await feedCall('limit=7');
    expect(c.r.fake.calls['feed']).toEqual([[null, 7]]);
  });

  it.each(['0', 'x', '-1', '1.5', '01', '1e2'])('limit=%s is 400 bad-request, nothing read, no line', async (v) => {
    const { res, r } = await feedCall(`limit=${v}`);
    expect([res.statusCode, json(res)['error']]).toEqual([400, 'bad-request']);
    untouched(r);
  });

  it('program is passed through (and scoped), a blank program reads every event', async () => {
    const a = await feedCall('program=prog-a');
    expect(a.r.fake.calls['feed']).toEqual([['prog-a', 50]]);
    expect(json(a.res)).toMatchObject({ program: 'prog-a' });
    expect(a.r.lines()).toEqual([{ door: 'feed', caller: 'overlord', scope: 'prog-a', count: 3, outcome: 'rows' }]);
    const b = await feedCall('program=%20%20');
    expect(b.r.fake.calls['feed']).toEqual([[null, 50]]);
    expect(json(b.res)).toMatchObject({ program: null });
  });
});

// ── readerPortsOf over a REAL CoordStore: nothing the existing reader withholds ─────────────────────────────────────
describe('readerPortsOf over a real CoordStore: never returns text the existing reader withholds', () => {
  const SENTINEL = 'SENTINEL-SECRET-VALUE-9f3ac1d2e7b4';
  const home = (): { ccrcDir: string; dbPath: string } => {
    const dir = mkTmp('ccrc-reader-doors-real-');
    return { ccrcDir: path.join(dir, '.ccrc'), dbPath: path.join(dir, '.ccrc', 'coord.db') };
  };
  const wiring = (coord: CoordStore, ccrcDir: string, masker: { maskDeep<T>(v: T): T } = { maskDeep: (v) => v }) =>
    ({ coord, docs: undefined, ccrcDir, presenceOf: () => 'alive' as const, landingControl: () => undefined, masker, now: () => NOW });

  it('item: a stored secret value never rides the answer, which says the slot is set; the console\'s own metadata only', async () => {
    const { ccrcDir, dbPath } = home();
    const db = openCoordDb(dbPath); dbs.push(db);
    const coord = new CoordStore(db);
    const id = coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a-coordinator', kind: 'secret', title: 'Give the key', why: 'w', how: [],
      options: null, neededBy: 'soon', soonLabel: null, secretSlot: 'slot-a' }, NOW - 1_000);
    await writeOperatorSecret(ccrcDir, 'prog-a', 'slot-a', SENTINEL, NOW - 500, () => 'masked', id);
    const r = await rig({ readers: readerPortsOf(wiring(coord, ccrcDir)) });
    const res = await get(r, `/api/overlord/items/${id}?${q(BODY)}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain(SENTINEL);
    expect(res.body).not.toContain(SENTINEL.slice(0, -4));
    expect(json(res)).toMatchObject({ ok: true, item: { id, kind: 'secret', secretSlot: 'slot-a', secretSet: { at: NOW - 500, masked: true } } });
    expect(r.lines()).toEqual([{ door: 'item', caller: 'overlord', scope: `item:${id}`, count: 1, outcome: 'rows' }]);
    // the control: the slot does hold the value, so its absence from the answer is the reader's and not an empty slot
    expect(JSON.stringify(coord.itemById(id))).not.toContain(SENTINEL);
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(path.join(ccrcDir, 'operator-secrets', 'prog-a', 'slot-a.secret'), 'utf8')).toContain(SENTINEL);
  });

  it('item: a held item (one the console\'s own list hides) is served, and an unknown id is unknown-item', async () => {
    const { ccrcDir, dbPath } = home();
    const db = openCoordDb(dbPath); dbs.push(db);
    const coord = new CoordStore(db);
    const input = { program: 'prog-a', runId: null, raisedBy: 'lane-a-coordinator', kind: 'do' as const, title: 'Held item', why: 'w', how: [],
      options: null, neededBy: 'soon' as const, soonLabel: null, secretSlot: null };
    const held = coord.raiseItem({ ...input, heldUntil: NOW + 3_600_000 }, NOW - 1_000);
    const r = await rig({ readers: readerPortsOf(wiring(coord, ccrcDir)) });
    const res = await get(r, `/api/overlord/items/${held}?${q(BODY)}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toMatchObject({ ok: true, item: { id: held, title: 'Held item' } });
    expect((await get(r, `/api/overlord/items/${held + 100}?${q(BODY)}`)).statusCode).toBe(REFUSAL_STATUS['unknown-item']);
  });

  it('item: the operator\'s answer marks never ride the answer, as the coordinator\'s box-token items read carries none (spec §9.2.1)', async () => {
    const { ccrcDir, dbPath } = home();
    const db = openCoordDb(dbPath); dbs.push(db);
    const coord = new CoordStore(db);
    const id = coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a-coordinator', kind: 'do', title: 'Marked item', why: 'w',
      how: [], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, NOW - 1_000);
    expect(coord.recordAnswerMark({ kind: 'item', id, mark: 'could-answer', value: true }, 'op-a', NOW - 500).changed).toBe(true);
    // the controls: the store holds the mark, and the item is one the operator's views would carry it on (shown, open, a box)
    const held = coord.answerMarksOf('item', [id]);
    expect(held.ok && held.newest.get(id)?.couldAnswer?.value).toBe(1);
    expect(itemMarkable(coord.itemById(id)!, NOW, 'could-answer')).toEqual({ markable: true });
    const r = await rig({ readers: readerPortsOf(wiring(coord, ccrcDir)) });
    const res = await get(r, `/api/overlord/items/${id}?${q(BODY)}`);
    expect(res.statusCode, res.body).toBe(200);
    const item = (json(res) as { item: Record<string, unknown> }).item;
    expect(item.id).toBe(id);
    expect(Object.keys(item)).not.toContain('answerMarks');
  });

  it('feed: a secret the masker knows is masked in the door\'s answer, whole feed and one programme\'s; the unmasked event holds it', async () => {
    const SECRET = 'Zq7'.repeat(12);
    const { ccrcDir, dbPath } = home();
    const db = openCoordDb(dbPath); dbs.push(db);
    const coord = new CoordStore(db);
    const mdb = openCoordDb(path.join(mkTmp('ccrc-reader-doors-mask-'), '.ccrc', 'coord.db')); dbs.push(mdb);
    const masker = new SecretMasker({ db: mdb, token: () => TOKEN, log: () => {} });
    expect(masker.ingestSecret('lane-a', SECRET)).toBe('masked');
    const run = (coord.openRun({ program: 'prog-a', title: 'P', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a' }) as { id: number }).id;
    coord.recordFeedEvent('epoch-a', { seq: 1, at: NOW, kind: 'done', sessionId: OTHER, title: `finished ${SECRET}`, body: 'b', runId: null });
    coord.recordFeedEvent('epoch-a', { seq: 2, at: NOW, kind: 'run', sessionId: OTHER, title: `run moved ${SECRET}`, body: 'b', runId: run });
    expect(JSON.stringify(coord.feedEvents(10))).toContain(SECRET);                      // the control
    expect(JSON.stringify(coord.feedEventsForProgram('prog-a', 10))).toContain(SECRET);
    const r = await rig({ readers: readerPortsOf(wiring(coord, ccrcDir, masker)) });
    const all = await get(r, `/api/overlord/feed?${q(BODY)}`);
    expect(all.statusCode, all.body).toBe(200);
    expect(all.body).not.toContain(SECRET);
    expect(json(all)['events']).toHaveLength(2);
    const one = await get(r, `/api/overlord/feed?program=prog-a&${q(BODY)}`);
    expect(one.body).not.toContain(SECRET);
    expect(json(one)['events']).toHaveLength(1);
  });

  it('landing: the port deep-equals landingLineRead over the same store, control and clock, for a fixture line; the door serves it', async () => {
    const { ccrcDir, dbPath } = home();
    const db = openCoordDb(dbPath); dbs.push(db);
    const coord = landingStoreOver(db, dbPath);
    const openRun = (wave: number): number => (coord.openRun({ program: 'landing', title: 't', project: 'project-a', wave, waveOf: 2, claimedBy: 'coord-a' }) as { id: number }).id;
    const seed = (e: LandingEntry): void => {
      db.prepare(`INSERT INTO landing_entries (id, project, pr, pinnedSha, handoffCommit, runId, state, baseSha, ejectionKind, ejections, afterIds, fixesMain, setBy, pinnedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(e.id, e.project, e.pr, e.pinnedSha, e.handoffCommit, e.runId, e.state, e.baseSha, e.ejectionKind,
        e.ejections, JSON.stringify(e.afterIds), e.fixesMain ? 1 : 0, e.setBy, e.pinnedAt);
    };
    const H: LandingEntry = { id: 1, project: 'project-a', pr: 7, pinnedSha: CONTROL_HEAD_SHA, handoffCommit: 'd'.repeat(40), runId: openRun(1),
      state: 'pinned', baseSha: null, ejectionKind: null, ejections: 0, afterIds: [], fixesMain: false, setBy: 'lane-a-project-a', pinnedAt: 1_000 };
    seed(H); seed({ ...H, id: 2, pr: 12, pinnedSha: 'e'.repeat(40), runId: openRun(2), pinnedAt: 2_000, afterIds: [1] });
    const control = controlRead();
    const ports = readerPortsOf({ ...wiring(coord, ccrcDir), landingControl: (p) => (p === 'project-a' ? control : undefined) });
    for (const pr of [null, 12]) {
      const want = landingLineRead(coord, control, 'project-a', pr, CONTROL_NOW);
      expect(want.ok).toBe(true);
      expect(ports.landing!('project-a', pr, CONTROL_NOW)).toEqual(want);
    }
    expect(ports.landing!('project-b', null, CONTROL_NOW)).toEqual(landingLineRead(coord, undefined, 'project-b', null, CONTROL_NOW));
    const r = await rig({ readers: ports });
    const res = await get(r, `/api/overlord/landing?project=project-a&${q(BODY)}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)).toMatchObject({ ok: true, project: 'project-a', entriesScope: 'open', entries: [{ pr: 7 }, { pr: 12 }] });
    expect(r.lines()).toEqual([{ door: 'landing', caller: 'overlord', scope: 'project-a', count: 2, outcome: 'rows' }]);
  });

  it('no coordination store: each of the four store doors answers not-configured, nothing recorded', async () => {
    const { ccrcDir } = home();
    const ports = readerPortsOf({ ...wiring(undefined as never, ccrcDir), coord: undefined });
    const r = await rig({ readers: ports });
    for (const url of [`/api/overlord/items/1?${q(BODY)}`, `/api/overlord/programmes/prog-a/story?${q(BODY)}`,
      `/api/overlord/landing?project=project-a&${q(BODY)}`, `/api/overlord/feed?${q(BODY)}`]) {
      const res = await get(r, url);
      expect([res.statusCode, json(res)['error']], url).toEqual([REFUSAL_STATUS['not-configured'], 'not-configured']);
    }
    expect(r.lines()).toEqual([]);
  });
});
