// The send door and the console's list of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §5's
// Figure 1, §6, §8, §9; plan SC2.3). `POST /api/doc-comments` asks in Figure 1's order and every refusal stores nothing and
// queues no mail; an accept stores one row and one record-only notice; the same key answers the first receipt, other content is
// `key-conflict`; a moved owner is `owner-changed`, at the preview's compare and inside the transaction. `GET /api/doc-comments`
// lists every comment of this console. Over a bare Fastify whose store deps are a real coord.db; the Docs index, the pinned read,
// the registry reading and the gate are fakes the cases steer. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocCommentList, DocCommentReceipt } from '../../shared/docComments.js';
import type { DocPin, DocsIndexOk } from '../../shared/docs.js';
import type { CoordinatorRegistryReading } from '../../shared/programmeLifecycle.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { createAccountGate, type AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { openCoordDb } from '../src/coord/db.js';
import type { DocsPinnedRead, DocsPinnedReadWord } from '../src/coord/docCommentsPorts.js';
import type { DocOwnerQuery } from '../src/coord/docCommentsPolicy.js';
import { registerDocCommentsRoutes, type DocCommentsReaderDeps } from '../src/coord/docCommentsRoutes.js';
import {
  acceptComment, listOf, notifyFactsOf, notifyInTx, ownerFactsOf, programmeFactsOf, replayOf,
} from '../src/coord/docCommentsStore.js';
import { CoordStore } from '../src/coord/store.js';
import { commentsServer, exitOk, signIn } from './docCommentsServerRig.js';
import { PWA_HEADERS, showLine } from './docsRouteHelpers.js';
import { mkTmp } from './tmpHelpers.js';

const SPEC = '2026-11-30-x-design.md';
const DOC = 'intro\n\n## The binding\n\ntext\n';
const COMMIT = 'c'.repeat(40);
const committed: DocPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/remotes/origin/main', section: 'specs', path: SPEC };
const NOW = 1_800_000_000_000;

/** The world a case steers: the gate, the index, the pinned read, the registry reading. */
interface World {
  signedIn: boolean;
  dark: boolean;
  actor: string;
  index: { ok: true; answer: DocsIndexOk } | { ok: false };
  read: { ok: true; text: string } | { ok: false; word: DocsPinnedReadWord };
  reading: CoordinatorRegistryReading;
  /** Runs inside the registry reading: the test hook that moves the binding between the slow reads and the transaction. */
  duringReading?: () => void | Promise<void>;
  mailThrows: boolean;
}

const index = (): { ok: true; answer: DocsIndexOk } => ({
  ok: true,
  answer: { v: 1, verb: 'docs-index', ok: true, elapsedMs: 1, unlisted: 0, duplicates: [],
    projects: [{ project: 'project-a', state: 'ready', github: { state: 'none' }, default: { name: 'main', via: 'origin-head', commit: 'a'.repeat(40) } }] },
});
const present = (uuid: string | null): CoordinatorRegistryReading => ({ kind: 'present', uuid, archived: false, carrying: false });

interface Rig { app: FastifyInstance; coord: CoordStore; world: World; facts: DocOwnerQuery[]; pinsRead: DocPin[] }
let rigs: Rig[] = [];
afterEach(async () => {
  for (const r of rigs) { await r.app.close(); r.coord.db.close(); }
  rigs = [];
});

/** A gate that passes as `world.actor`, or refuses as the real gate does unsigned (401) or dark (501). */
function gateOf(world: World): AccountGate {
  const dark = createAccountGate({
    enabled: false, origin: 'https://console.example', sessionAuth: () => ({ allow: false, verdict: 'no-cookie' } as never),
    fleetState: () => undefined, stepUp: { requireRecentAssertion: () => () => false },
  });
  return (req, reply, ask) => {
    if (world.dark) return dark(req, reply, ask);
    if (!world.signedIn) { void reply.code(401).send({ ok: false, error: 'unauthenticated' }); return { pass: false }; }
    return { pass: true, actor: gateActorOf('device-a', world.actor.repeat(64).slice(0, 64)), sessionIdHash: world.actor.repeat(64).slice(0, 64) };
  };
}

async function rig(over: Partial<World> = {}): Promise<Rig> {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-doc-comments-send-'), '.ccrc', 'coord.db')));
  coord.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
    VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
  const world: World = { signedIn: true, dark: false, actor: 'a', index: index(), read: { ok: true, text: DOC }, reading: present('u-1'),
    mailThrows: false, ...over };
  const facts: DocOwnerQuery[] = [];
  const pinsRead: DocPin[] = [];
  const pinnedRead: DocsPinnedRead = {
    read: async (_project, pin) => {
      pinsRead.push(pin);
      if (!world.read.ok) return world.read;
      const c = pin.kind === 'committed' ? pin
        : { kind: 'committed' as const, commit: pin.head, servedRef: `refs/heads/${pin.branch}`, section: pin.section, path: pin.path };
      return { ok: true, text: world.read.text, committed: c };
    },
  };
  const mailPort = new Proxy(coord, {
    get: (t, p, r) => (p === 'insertMail' && world.mailThrows ? () => { throw new Error('fixture: the mail insert failed'); } : Reflect.get(t, p, r)),
  });
  const deps: DocCommentsReaderDeps = {
    gate: gateOf(world),
    docsIndex: async () => world.index,
    ownerFacts: (q) => { facts.push(q); return ownerFactsOf(coord.db, q); },
    coordinatorReading: async () => { await world.duringReading?.(); return world.reading; },
    pinnedRead,
    replayOf: (id) => replayOf(coord.db, id),
    accept: (a) => acceptComment(coord.db, mailPort, a),
    list: (q) => listOf(coord.db, q),
    // Notify's deps (SC3), over the same store; the send and the list reach none of them.
    notifyFacts: (id) => notifyFactsOf(coord.db, id),
    programmeFacts: (slug) => programmeFactsOf(coord.db, slug),
    renotify: (n) => notifyInTx(coord.db, coord, n),
    now: () => NOW,
  };
  const app = Fastify({ logger: false });
  registerDocCommentsRoutes(app, deps);
  await app.ready();
  const r = { app, coord, world, facts, pinsRead };
  rigs.push(r);
  return r;
}

interface Body { requestId?: unknown; project?: unknown; pin?: unknown; section?: unknown; expect?: unknown; text?: unknown; [k: string]: unknown }
const body = (over: Body = {}): Body => ({
  requestId: 'req-0000000000000001', project: 'project-a', pin: committed, section: { line: 3, lineEnd: 3, level: 2 },
  expect: { programme: 'programme-a', coordinator: 'lane-a-one' }, text: 'Please say what the binding means.', ...over,
});
const send = async (r: Rig, b: unknown) => {
  const res = await r.app.inject({ method: 'POST', url: '/api/doc-comments', payload: b as object });
  return { status: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown> };
};
const stored = (r: Rig) => ({
  rows: (r.coord.db.prepare('SELECT COUNT(*) AS n FROM doc_comments').get() as { n: number }).n,
  mails: (r.coord.db.prepare('SELECT COUNT(*) AS n FROM mail').get() as { n: number }).n,
});

describe('POST /api/doc-comments: Figure 1, in order', () => {
  it('each refusal in Figure 1 comes before every later one, stores nothing and queues no mail; then the accept', async () => {
    // Every later check is broken at the start; each rung mends the one the last answer named and asks again.
    const r = await rig({ dark: true, index: { ok: false }, read: { ok: false, word: 'version-unreadable' }, reading: { kind: 'unreadable' } });
    acceptComment(r.coord.db, r.coord, {
      requestId: 'req-conflict-000001', key: { project: 'project-a', pin: committed, section: { line: 1, lineEnd: 1, level: 1 }, actor: 'x', textDigest: 'd' },
      actor: 'x', pin: committed as never, section: { line: 1, lineEnd: 1, level: 1 }, label: 'l', text: 't',
      query: { project: 'project-a', section: 'specs', path: SPEC, branch: 'main', defaultBranch: 'main' },
      owner: { programme: 'programme-a', binding: { session: 'lane-a-one', uuid: 'u-1' } }, recipient: { session: 'lane-a-one', uuid: 'u-1' }, now: 1,
    });
    // 51 open comments would hold the programme at too-many: seeded as rows with no mail of their own.
    const seed = r.coord.db.prepare(`INSERT INTO doc_comments (requestId, actor, project, section, path, pinCommit, pinRef, line, lineEnd,
      level, label, program, sentTo, sentToUuid, notifiedAt, at) VALUES (?, 'x', 'project-a', 'specs', ?, 'c', 'r', 1, 1, 1, 'l', 'programme-a', 'lane-a-one', 'u-1', 1, 1)`);
    for (let i = 0; i < 50; i++) seed.run(`req-seed-${String(i).padStart(10, '0')}`, SPEC);
    const before = stored(r);
    const ladder: [string, () => void, Body][] = [
      ['auth-off', () => { r.world.dark = false; r.world.signedIn = false; }, body({ pin: { ...committed, path: 'x.html' }, text: '' })],
      ['unauthenticated', () => { r.world.signedIn = true; }, body({ pin: { ...committed, path: 'x.html' }, text: '' })],
      ['not-markdown', () => undefined, body({ pin: { ...committed, path: 'x.html' }, text: '' })],
      ['empty', () => undefined, body({ requestId: 'req-conflict-000001', text: ' ​ ' })],
      ['too-long', () => undefined, body({ requestId: 'req-conflict-000001', text: 'x'.repeat(2001) })],
      ['key-conflict', () => undefined, body({ requestId: 'req-conflict-000001' })],
      ['version-unreadable', () => { r.world.read = { ok: true, text: DOC }; }, body({ section: { line: 1, lineEnd: 1, level: 2 } })],
      ['section-not-found', () => undefined, body({ section: { line: 1, lineEnd: 1, level: 2 } })],
      ['owner-unmeasured', () => { r.world.index = index(); r.coord.db.exec("UPDATE programs SET specPath = NULL WHERE slug = 'programme-a'"); }, body()],
      ['document-unowned', () => { r.coord.db.exec(`UPDATE programs SET specPath = 'docs/superpowers/specs/${SPEC}' WHERE slug = 'programme-a'`); }, body()],
      ['coordinator-unmeasured', () => { r.world.reading = present('u-1'); }, body({ expect: { programme: 'programme-a', coordinator: 'lane-a-two' } })],
      ['owner-changed', () => undefined, body({ expect: { programme: 'programme-a', coordinator: 'lane-a-two' } })],
      ['too-many', () => { r.coord.db.exec("UPDATE doc_comments SET answeredAt = 2 WHERE requestId LIKE 'req-seed-%'"); }, body()],
    ];
    for (const [word, mend, b] of ladder) {
      const out = await send(r, b);
      expect(out.body, word).toEqual({ ok: false, error: word });
      expect(out.status, word).toBe(REFUSAL_STATUS[word as keyof typeof REFUSAL_STATUS]);
      expect(stored(r), word).toEqual(before);
      mend();
    }
    const ok = await send(r, body());
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ ok: true, id: 52, programme: 'programme-a', sentTo: 'lane-a-one', at: NOW, replay: false });
    expect(stored(r)).toEqual({ rows: before.rows + 1, mails: before.mails + 1 });
  });

  it('an accept writes one row and one mail from operator, kind status, subject doc-comment:<id>, whose body holds no words, path or label', async () => {
    const r = await rig();
    const ok = await send(r, body());
    expect(ok.status).toBe(200);
    const m = r.coord.db.prepare('SELECT fromId, toId, kind, subject, body, runId FROM mail').all();
    expect(m).toEqual([{ fromId: 'operator', toId: 'lane-a-one', kind: 'status', subject: 'doc-comment:1', runId: null,
      body: 'Doc comment 1 for programme-a: read it with ccrc-api comments read 1' }]);
    expect(r.coord.db.prepare('SELECT COUNT(*) AS n FROM doc_comments').get()).toEqual({ n: 1 });
  });

  it('malformed bodies are bad-request before any read', async () => {
    const r = await rig();
    const cases: [string, unknown][] = [
      ['not an object', [1, 2]], ['an unknown key', { ...body(), recipient: 'lane-a-two' }], ['a missing key', { ...body(), expect: undefined }],
      ['a short request id', body({ requestId: 'short' })], ['a request id with a dot', body({ requestId: 'req.000000000000001' })],
      ['lines not integers', body({ section: { line: 1.5, lineEnd: 2, level: 2 } })], ['level 7', body({ section: { line: 1, lineEnd: 1, level: 7 } })],
      ['an extra section key', body({ section: { line: 1, lineEnd: 1, level: 2, label: 'x' } })],
      ['a pin with a stray key', body({ pin: { ...committed, label: 'x' } })], ['a pin of the wrong kind', body({ pin: { ...committed, kind: 'draft' } })],
      ['a stat-pinned draft', body({ pin: { kind: 'draft', branch: 'ws/x', head: 'd'.repeat(40), section: 'specs', path: SPEC, fp: null } })],
      ['a parent hop', body({ pin: { ...committed, path: '../x.md' } })], ['an empty expect', body({ expect: { programme: '', coordinator: 'lane-a-one' } })],
      ['a text that is not a string', body({ text: 5 })], ['a malformed project', body({ project: '..' })],
    ];
    for (const [name, b] of cases) {
      const out = await send(r, b);
      expect(out.body, name).toEqual({ ok: false, error: 'bad-request' });
      expect(r.pinsRead, name).toEqual([]);
    }
  });

  it('a pin in the programmes section answers 400 section-no-comments before a pinned read (spec 2026-12-03 N16)', async () => {
    const r = await rig();
    const ledger = { ...committed, section: 'programs', path: 'programme-a.md' };
    expect(await send(r, body({ pin: ledger }))).toEqual({ status: 400, body: { ok: false, error: 'section-no-comments' } });
    expect(await send(r, body({ pin: { ...ledger, path: 'programme-a/note.html' } })))
      .toEqual({ status: 400, body: { ok: false, error: 'section-no-comments' } });
    // A malformed body stays bad-request, whatever its section.
    expect((await send(r, body({ pin: ledger, text: 5 }))).body).toEqual({ ok: false, error: 'bad-request' });
    expect(r.pinsRead).toEqual([]);
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('a dot segment in a pin answers 400 bad-request before a pinned read', async () => {
    const r = await rig();
    expect(await send(r, body({ pin: { ...committed, path: `notes/./${SPEC}` } })))
      .toEqual({ status: 400, body: { ok: false, error: 'bad-request' } });
    expect(r.pinsRead).toEqual([]);
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('a body with 2001 code points of text answers 400 too-long before a pinned read', async () => {
    const r = await rig();
    expect(await send(r, body({ text: '🌱'.repeat(2001) })))
      .toEqual({ status: 400, body: { ok: false, error: 'too-long' } });
    expect(r.pinsRead).toEqual([]);
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('an invented project answers 503 owner-unmeasured even if the pinned reader returns text', async () => {
    const r = await rig();
    expect(await send(r, body({ project: 'project-b' })))
      .toEqual({ status: 503, body: { ok: false, error: 'owner-unmeasured' } });
    expect(r.pinsRead).toHaveLength(1);
    expect(r.facts).toEqual([]);
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('a refusal body carries the word alone: no text, label, path or programme words', async () => {
    const r = await rig({ read: { ok: true, text: 'nothing here\n' } });
    const out = await send(r, body({ text: 'MARKER-IN-A-REFUSAL' }));
    expect(out.body).toEqual({ ok: false, error: 'section-not-found' });
  });

  it('a throw inside insertSystemMailTx answers unavailable with no row and no mail', async () => {
    const r = await rig({ mailThrows: true });
    expect(await send(r, body())).toEqual({ status: 503, body: { ok: false, error: 'unavailable' } });
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });
});

describe('the replay: the same comment answers its first receipt; other content is key-conflict', () => {
  it('a replay after a re-sign-in (another actor) answers the first receipt, with no second row or mail', async () => {
    const r = await rig();
    const first = await send(r, body());
    r.world.actor = 'b';
    const again = await send(r, body());
    expect(again).toEqual({ status: 200, body: { ...first.body, replay: true } });
    expect(stored(r)).toEqual({ rows: 1, mails: 1 });
  });

  it('two sends racing on one request ID get one 200 accept and one 200 replay of the same receipt', async () => {
    let arrived = 0;
    let release!: () => void;
    const bothAtReading = new Promise<void>((resolve) => { release = resolve; });
    const r = await rig({ duringReading: () => {
      if (++arrived === 2) release();
      return bothAtReading;
    } });
    const answers = await Promise.all([send(r, body()), send(r, body())]);
    expect(arrived).toBe(2); // Both passed the door's replay lookup before either could enter the transaction.
    const accepted = { ok: true, id: 1, programme: 'programme-a', sentTo: 'lane-a-one', at: NOW, replay: false };
    expect(answers).toEqual(expect.arrayContaining([
      { status: 200, body: accepted },
      { status: 200, body: { ...accepted, replay: true } },
    ]));
    expect(stored(r)).toEqual({ rows: 1, mails: 1 });
  });

  it('a replay after the notice was acked answers the first receipt', async () => {
    const r = await rig();
    const first = await send(r, body());
    r.coord.db.exec("UPDATE mail_deliveries SET state = 'acked'");
    expect((await send(r, body())).body).toEqual({ ...first.body, replay: true });
  });

  it('a replay of a draft-origin send is compared against the committed pin derived from it, and answers the first receipt', async () => {
    const r = await rig();
    const draft: DocPin = { kind: 'draft', branch: 'ws/x', head: 'd'.repeat(40), section: 'specs', path: SPEC, fp: 'f'.repeat(64) };
    r.coord.db.prepare("INSERT INTO runs (program, wave, project, branch, state, openedAt) VALUES ('programme-a', 1, 'project-a', 'ws/x', 'working', 1)").run();
    const first = await send(r, body({ pin: draft }));
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    r.world.read = { ok: false, word: 'version-moved' };
    expect((await send(r, body({ pin: draft }))).body).toEqual({ ...first.body, replay: true });
    expect(r.pinsRead, 'the replay read no document').toHaveLength(1);
  });

  it('a replay after the document moved answers the first receipt, reading no document', async () => {
    const r = await rig();
    const first = await send(r, body());
    r.world.read = { ok: false, word: 'version-moved' };
    expect((await send(r, body())).body).toEqual({ ...first.body, replay: true });
  });

  it('an erased comment\'s key answers its receipt without comparing admitted content', async () => {
    const r = await rig();
    const first = await send(r, body());
    r.coord.db.exec('UPDATE doc_comments SET text = NULL, textDigest = NULL, erasedAt = 9');
    expect(await send(r, body({ section: {} }))).toEqual({ status: 400, body: { ok: false, error: 'bad-request' } });
    expect(await send(r, body({ text: ' ' }))).toEqual({ status: 400, body: { ok: false, error: 'empty' } });
    expect((await send(r, body({ text: 'Something else entirely.', section: { line: 1, lineEnd: 1, level: 1 } }))).body)
      .toEqual({ ...first.body, replay: true });
  });

  it('other text (by its digest), another pin, other lines or another project answer key-conflict, storing nothing', async () => {
    const r = await rig();
    await send(r, body());
    const others: [string, Body][] = [
      ['other text', body({ text: 'Please say what the binding is.' })],
      ['the same text with other spaces, after the trim', body({ text: '  Please say what the binding means. x' })],
      ['another commit', body({ pin: { ...committed, commit: 'e'.repeat(40) } })],
      ['another served ref', body({ pin: { ...committed, servedRef: 'refs/heads/main' } })],
      ['other lines', body({ section: { line: 3, lineEnd: 3, level: 3 } })],
      ['another project', body({ project: 'project-b' })],
      ['another path', body({ pin: { ...committed, path: 'y.md' } })],
    ];
    for (const [name, b] of others) {
      expect((await send(r, b)).body, name).toEqual({ ok: false, error: 'key-conflict' });
    }
    expect(stored(r)).toEqual({ rows: 1, mails: 1 });
  });

  it('the text rule runs before the digest: the same words with stripped controls and outer spaces are the same comment', async () => {
    const r = await rig();
    const first = await send(r, body());
    expect((await send(r, body({ text: '  Please say what​ the binding means.\n ' }))).body).toEqual({ ...first.body, replay: true });
  });
});

describe('owner-changed: the preview, and the transaction', () => {
  it('a preview that named another coordinator or another programme answers owner-changed', async () => {
    const r = await rig();
    for (const expect_ of [{ programme: 'programme-a', coordinator: 'lane-a-two' }, { programme: 'programme-b', coordinator: 'lane-a-one' }]) {
      expect((await send(r, body({ expect: expect_ }))).body).toEqual({ ok: false, error: 'owner-changed' });
    }
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('a binding moved between the slow reads and the transaction (a hook inside the registry reading) answers owner-changed', async () => {
    const r = await rig({ duringReading: () => { r.coord.db.exec("UPDATE programs SET coordinatorUuid = 'u-9' WHERE slug = 'programme-a'"); } });
    expect(await send(r, body())).toEqual({ status: 409, body: { ok: false, error: 'owner-changed' } });
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('the send asks the owner with the bare branch its pin names, the branch the destination read answered for', async () => {
    const r = await rig();
    r.coord.db.prepare("INSERT INTO runs (program, wave, project, branch, state, openedAt) VALUES ('programme-a', 1, 'project-a', 'ws/x', 'working', 1)").run();
    await r.app.inject({ method: 'GET', url: `/api/doc-comments/destination?project=project-a&section=specs&path=${SPEC}&branch=ws/x` });
    const preview = r.facts.at(-1)!;
    for (const pin of [
      { ...committed, servedRef: 'refs/heads/ws/x' },
      { ...committed, servedRef: 'refs/remotes/origin/ws/x' },
      { kind: 'draft', branch: 'ws/x', head: 'd'.repeat(40), section: 'specs', path: SPEC, fp: 'f'.repeat(64) },
    ]) {
      r.facts.length = 0;
      await send(r, body({ pin, requestId: `req-branch-${String(r.pinsRead.length).padStart(8, '0')}` }));
      expect(r.facts[0], JSON.stringify(pin)).toEqual(preview);
      expect(preview.branch).toBe('ws/x');
    }
  });
});

describe('GET /api/doc-comments: the console list', () => {
  it('lists every comment of this console whatever the sign-in, newest first, with its state, words and current coordinator', async () => {
    const r = await rig();
    await send(r, body());
    r.world.actor = 'b';
    await send(r, body({ requestId: 'req-0000000000000002', text: 'A second question.' }));
    r.coord.db.exec("UPDATE doc_comments SET readAt = 5 WHERE id = 1; UPDATE programs SET coordinator = 'lane-a-two'");
    const res = await r.app.inject({ method: 'GET', url: '/api/doc-comments' });
    expect(res.statusCode).toBe(200);
    const list = res.json() as DocCommentList;
    expect(list.more).toBe(false);
    expect(list.comments.map((c) => [c.id, c.state, c.text, c.sentTo, c.coordinator, c.programmeEnded])).toEqual([
      [2, 'queued', 'A second question.', 'lane-a-one', 'lane-a-two', false],
      [1, 'read', 'Please say what the binding means.', 'lane-a-one', 'lane-a-two', false],
    ]);
    expect(list.comments[1]).toMatchObject({ project: 'project-a', pin: committed, line: 3, lineEnd: 3, level: 2, label: 'The binding', programme: 'programme-a' });
  });

  it('an erased comment lists with no words and no answer; an ended programme says so; an answered one is Answered', async () => {
    const r = await rig();
    await send(r, body());
    r.coord.db.exec("UPDATE doc_comments SET answer = 'Yes.', answeredAt = 6; UPDATE programs SET state = 'done'");
    let c = ((await r.app.inject({ method: 'GET', url: '/api/doc-comments' })).json() as DocCommentList).comments[0]!;
    expect([c.state, c.answer, c.programmeEnded]).toEqual(['answered', 'Yes.', true]);
    r.coord.db.exec('UPDATE doc_comments SET text = NULL, answer = NULL, textDigest = NULL, answerDigest = NULL, erasedAt = 7');
    c = ((await r.app.inject({ method: 'GET', url: '/api/doc-comments' })).json() as DocCommentList).comments[0]!;
    expect([c.text, c.answer, c.erasedAt, c.label]).toEqual([null, null, 7, 'The binding']);
  });

  it('pages with before and limit, filters by place, and refuses a malformed query', async () => {
    const r = await rig();
    for (let i = 1; i <= 3; i++) await send(r, body({ requestId: `req-page-${String(i).padStart(10, '0')}`, text: `q ${i}` }));
    const page = (await r.app.inject({ method: 'GET', url: '/api/doc-comments?limit=2' })).json() as DocCommentList;
    expect([page.comments.map((c) => c.id), page.more]).toEqual([[3, 2], true]);
    const next = (await r.app.inject({ method: 'GET', url: '/api/doc-comments?limit=2&before=2' })).json() as DocCommentList;
    expect([next.comments.map((c) => c.id), next.more]).toEqual([[1], false]);
    const none = (await r.app.inject({ method: 'GET', url: '/api/doc-comments?project=project-a&section=plans' })).json() as DocCommentList;
    expect(none.comments).toEqual([]);
    for (const qs of ['limit=0', 'limit=101', 'before=x', 'section=specs', 'path=x.md', 'project=project-a&path=x.md', 'who=me', 'limit=1&limit=2']) {
      expect((await r.app.inject({ method: 'GET', url: `/api/doc-comments?${qs}` })).json(), qs).toEqual({ ok: false, error: 'bad-request' });
    }
  });
});

describe('sign-in', () => {
  it('dark, both doors answer auth-off from the real account gate, reading and storing nothing', async () => {
    const r = await rig({ dark: true });
    expect(await send(r, body())).toEqual({ status: 501, body: { ok: false, error: 'auth-off' } });
    const list = await r.app.inject({ method: 'GET', url: '/api/doc-comments' });
    expect([list.statusCode, list.json()]).toEqual([501, { ok: false, error: 'auth-off' }]);
    expect(r.pinsRead).toEqual([]);
    expect(stored(r)).toEqual({ rows: 0, mails: 0 });
  });

  it('the send and the list ask the gate with no cap and no step-up', async () => {
    const r = await rig();
    const asks: unknown[] = [];
    const app = Fastify({ logger: false });
    const passing = gateOf(r.world);
    registerDocCommentsRoutes(app, {
      gate: (req, reply, ask) => { asks.push(ask); return passing(req, reply, ask); },
      docsIndex: async () => index(), ownerFacts: (q) => ownerFactsOf(r.coord.db, q), coordinatorReading: async () => present('u-1'),
      pinnedRead: { read: async () => ({ ok: false, word: 'version-unreadable' }) },
      replayOf: (id) => replayOf(r.coord.db, id), accept: (a) => acceptComment(r.coord.db, r.coord, a), list: (q) => listOf(r.coord.db, q), now: () => NOW,
      notifyFacts: (id) => notifyFactsOf(r.coord.db, id), programmeFacts: (slug) => programmeFactsOf(r.coord.db, slug),
      renotify: (n) => notifyInTx(r.coord.db, r.coord, n),
    });
    await app.ready();
    await app.inject({ method: 'POST', url: '/api/doc-comments', payload: body() as object });
    await app.inject({ method: 'GET', url: '/api/doc-comments' });
    await app.close();
    expect(asks).toEqual([{ cap: null }, { cap: null }]);
  });
});

// The F3 lesson of SC1's last review, for SC2's bindings: over the REAL `buildServer`, the send reads the document through ccd
// (`pinnedReadOver`), the owner through the open store, the coordinator through the fixture registry, and accepts through the
// store's transaction; the list reads the same store. A wrong binding in `server.ts` goes red here, where the bare-Fastify
// cases above cannot see it.
describe('over the real composition', () => {
  it('a signed-in send stores one row and one notice, and the console lists it', async () => {
    const bytes = new TextEncoder().encode(DOC);
    const rig = await commentsServer((args) => (args[0] === 'docs-show' ? exitOk(showLine(committed, bytes)) : undefined));
    try {
      rig.coord.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
        VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
      const reg = path.join(rig.home, '.cc-sessions');
      mkdirSync(reg, { recursive: true });
      writeFileSync(path.join(reg, 'lane-a-one.uuid'), 'u-1\n');
      writeFileSync(path.join(reg, 'lane-a-one.wrapper'), 'lane-a\n');
      writeFileSync(path.join(reg, 'lane-a-one.workdir'), '/work/lane-a-one\n');
      const cookie = await signIn(rig.app);
      const headers = { ...PWA_HEADERS, cookie, origin: rig.origin, 'content-type': 'application/json' };
      const res = await rig.app.inject({ method: 'POST', url: '/api/doc-comments', headers, payload: JSON.stringify(body()) });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ ok: true, id: 1, programme: 'programme-a', sentTo: 'lane-a-one', replay: false });
      expect(rig.calls.filter((c) => c[0] === 'docs-show'), 'the send did not read the document through ccd').toHaveLength(1);
      expect(rig.coord.db.prepare('SELECT subject, toId FROM mail').all()).toEqual([{ subject: 'doc-comment:1', toId: 'lane-a-one' }]);
      const list = await rig.app.inject({ method: 'GET', url: '/api/doc-comments', headers: { cookie } });
      expect(list.statusCode, list.body).toBe(200);
      expect((list.json() as DocCommentList).comments.map((c) => [c.id, c.state, c.label])).toEqual([[1, 'queued', 'The binding']]);
    } finally {
      await rig.app.close();
    }
  });
});

describe('the receipt', () => {
  it('names the id, the programme, the coordinator notified and when; never the words', async () => {
    const r = await rig();
    const out = (await send(r, body())).body as unknown as DocCommentReceipt;
    expect(Object.keys(out).sort()).toEqual(['at', 'id', 'ok', 'programme', 'replay', 'sentTo']);
  });
});
