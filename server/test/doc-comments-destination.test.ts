// The destination read of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §5, §8, §10;
// plan SC1.4): `GET /api/doc-comments/destination?project&section&path&branch` answers the programme and the coordinator a
// comment would reach, or why there is none, before anything is typed. Session-gated behind the account gate, no box token.
// Its refusals come in Figure 1's order up to the coordinator; the path check runs before any read; no recipient is taken
// from the query; dark answers `auth-off`. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { DocsIndexOk } from '../../shared/docs.js';
import type { CoordinatorRegistryReading } from '../../shared/programmeLifecycle.js';
import { DOC_COMMENT_REFUSALS, REFUSAL_STATUS } from '../../shared/refusal.js';
import { createAccountGate, type AccountGate } from '../src/accounts/gate.js';
import type { DocOwnerFacts, DocOwnerQuery } from '../src/coord/docCommentsPolicy.js';
import { registerDocCommentsRoutes, type DocCommentsReaderDeps } from '../src/coord/docCommentsRoutes.js';
import { openCoordDb } from '../src/coord/db.js';
import { ownerFactsOf } from '../src/coord/docCommentsStore.js';
import { commentsServer, signIn } from './docCommentsServerRig.js';
import { mkTmp } from './tmpHelpers.js';

const URL = '/api/doc-comments/destination';
const SPEC_Q = 'project=project-a&section=specs&path=2026-11-30-x-design.md&branch=ws/x';

const passGate: AccountGate = () => ({ pass: true, actor: 'device-a', sessionIdHash: 'h'.repeat(64) } as never);
const index = (name: string | null): { ok: true; answer: DocsIndexOk } => ({
  ok: true,
  answer: {
    v: 1, verb: 'docs-index', ok: true, elapsedMs: 1, unlisted: 0, duplicates: [],
    projects: [{ project: 'project-a', state: 'ready', github: null as never,
      ...(name === null ? {} : { default: { name, via: 'origin-head', commit: 'a'.repeat(40) } }) }],
  },
});
const facts = (over: Partial<Extract<DocOwnerFacts, { ok: true }>> = {}): DocOwnerFacts => ({
  ok: true, runTie: [], specTie: ['programme-a'],
  programmes: [{ slug: 'programme-a', state: 'active', placeholder: null, runs: { open: 1, dispatched: true },
    binding: { session: 'lane-a-one', uuid: 'u-1' } }],
  ...over,
});
const present = (uuid: string | null): CoordinatorRegistryReading => ({ kind: 'present', uuid, archived: false, carrying: false });

interface Calls { index: number; facts: DocOwnerQuery[]; readings: string[] }
let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

async function serve(over: Partial<DocCommentsReaderDeps> = {}): Promise<{ app: FastifyInstance; calls: Calls }> {
  const calls: Calls = { index: 0, facts: [], readings: [] };
  const a = Fastify({ logger: false });
  registerDocCommentsRoutes(a, {
    gate: passGate,
    docsIndex: async () => { calls.index++; return index('main'); },
    ownerFacts: (q) => { calls.facts.push(q); return facts(); },
    coordinatorReading: async (s) => { calls.readings.push(s); return present('u-1'); },
    // The send's and the list's deps (SC2): the destination read reaches none of them.
    pinnedRead: { read: async () => { throw new Error('the destination read reads no document'); } },
    replayOf: () => { throw new Error('the destination read reads no comment'); },
    accept: () => { throw new Error('the destination read stores nothing'); },
    list: () => { throw new Error('the destination read lists nothing'); },
    // Notify's deps (SC3): the destination read reaches none of them either.
    notifyFacts: () => { throw new Error('the destination read reads no comment'); },
    programmeFacts: () => { throw new Error('the destination read asks no programme'); },
    renotify: () => { throw new Error('the destination read notifies nobody'); },
    now: () => 0,
    ...over,
  });
  await a.ready();
  app = a;
  return { app: a, calls };
}
const get = async (a: FastifyInstance, qs: string) => {
  const r = await a.inject({ method: 'GET', url: `${URL}?${qs}` });
  return { status: r.statusCode, body: JSON.parse(r.body) as Record<string, unknown> };
};

describe('GET /api/doc-comments/destination', () => {
  it('names the programme and its coordinator when the owner and the coordinator are proven', async () => {
    const { app: a, calls } = await serve();
    expect(await get(a, SPEC_Q)).toEqual({ status: 200, body: { ok: true, programme: 'programme-a', coordinator: 'lane-a-one' } });
    expect(calls.facts).toEqual([{ project: 'project-a', section: 'specs', path: '2026-11-30-x-design.md', branch: 'ws/x', defaultBranch: 'main' }]);
    expect(calls.readings).toEqual(['lane-a-one']);
  });

  it('a view of the default branch asks no run tie, end to end over the store (review 4506: the skip at route level)', async () => {
    // A real coord.db: programme-a pins the spec; programme-b holds an open dispatched run on `main`, the index's default.
    // Viewing `main` must skip the run tie, so the spec tie decides: programme-a. Without the skip programme-b's run wins.
    const d = openCoordDb(path.join(mkTmp('ccrc-doc-dest-'), '.ccrc', 'coord.db'));
    const prog = d.prepare('INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid) VALUES (?, ?, 1, ?, ?, ?, ?, ?)');
    prog.run('programme-a', 'programme-a', 'active', 'docs/superpowers/specs/2026-11-30-x-design.md', 'project-a', 'lane-a-one', 'u-1');
    prog.run('programme-b', 'programme-b', 'active', null, 'project-a', 'lane-a-two', 'u-2');
    const runId = Number(d.prepare("INSERT INTO runs (program, wave, project, branch, state, openedAt) VALUES ('programme-b', 1, 'project-a', 'main', 'working', 1)")
      .run().lastInsertRowid);
    d.prepare("INSERT INTO run_events (runId, at, fromState, toState, causedBy) VALUES (?, 1, 'planned', 'dispatched', 'coordinator')").run(runId);
    const { app: a } = await serve({ ownerFacts: (qy) => ownerFactsOf(d, qy) });
    expect(await get(a, 'project=project-a&section=specs&path=2026-11-30-x-design.md&branch=main'))
      .toEqual({ status: 200, body: { ok: true, programme: 'programme-a', coordinator: 'lane-a-one' } });
    expect((await get(a, 'project=project-a&section=specs&path=2026-11-30-x-design.md&branch=ws/other')).body,
      'a non-default branch with no run on it still answers the spec tie').toMatchObject({ ok: true, programme: 'programme-a' });
    d.close();
  });

  it('passes the server\'s own default branch, read from the Docs index, and no branch when none is asked', async () => {
    const { app: a, calls } = await serve({ docsIndex: async () => index('trunk') });
    await get(a, 'project=project-a&section=plans&path=p.md');
    expect(calls.facts).toEqual([{ project: 'project-a', section: 'plans', path: 'p.md', branch: null, defaultBranch: 'trunk' }]);
  });

  describe('the path check runs before any read', () => {
    const cases: [string, string, string][] = [
      ['a path not ending in .md', 'project=project-a&section=specs&path=x.html&branch=ws/x', 'not-markdown'],
      ['a path with no extension', 'project=project-a&section=specs&path=README', 'not-markdown'],
      // Spec 2026-12-03 N16: a programme ledger or task note takes no section comments, whatever its extension.
      ['a programme ledger', 'project=project-a&section=programs&path=programme-a.md', 'section-no-comments'],
      ['a task note on a branch', 'project=project-a&section=programs&path=programme-a/note.md&branch=ws/x', 'section-no-comments'],
      ['a ledger path not ending in .md', 'project=project-a&section=programs&path=programme-a.html', 'section-no-comments'],
      ['a malformed project in the programmes section', 'project=..&section=programs&path=x.md', 'bad-request'],
      ['an unknown section', 'project=project-a&section=other&path=x.md', 'bad-request'],
      ['a malformed project', 'project=..&section=specs&path=x.md', 'bad-request'],
      ['a parent hop in the path', 'project=project-a&section=specs&path=../x.md', 'bad-request'],
      ['a repeated key', 'project=project-a&project=project-a&section=specs&path=x.md', 'bad-request'],
      ['a missing path', 'project=project-a&section=specs', 'bad-request'],
      ['a qualified branch', 'project=project-a&section=specs&path=x.md&branch=refs/heads/x', 'bad-request'],
      ['a recipient in the query', `${SPEC_Q}&coordinator=lane-a-two`, 'bad-request'],
      ['a programme in the query', `${SPEC_Q}&programme=programme-b`, 'bad-request'],
    ];
    for (const [name, qs, word] of cases) {
      it(`${name}: ${word}, with nothing read`, async () => {
        const { app: a, calls } = await serve();
        const r = await get(a, qs);
        expect(r.status, name).toBe(REFUSAL_STATUS[word as keyof typeof REFUSAL_STATUS]);
        expect(r.body).toMatchObject({ ok: false, error: word });
        expect(calls).toEqual({ index: 0, facts: [], readings: [] });
      });
    }
  });

  it('a Docs index the server could not read, or with no default, answers owner-unmeasured before the store is read', async () => {
    for (const docsIndex of [async () => ({ ok: false as const }), async () => index(null)]) {
      const { app: a, calls } = await serve({ docsIndex });
      const r = await get(a, SPEC_Q);
      expect(r).toEqual({ status: DOC_COMMENT_REFUSALS['owner-unmeasured'], body: { ok: false, error: 'owner-unmeasured' } });
      expect(calls.facts).toEqual([]);
      await a.close(); app = undefined;
    }
  });

  it('the owner refusals, each with its status and nothing read from the registry', async () => {
    const cases: [DocOwnerFacts, Record<string, unknown>][] = [
      [facts({ specTie: [], programmes: [] }), { ok: false, error: 'document-unowned' }],
      [{ ok: false }, { ok: false, error: 'owner-unmeasured' }],
      [facts({ programmes: [{ slug: 'programme-a', state: 'done', placeholder: null, runs: { open: 0, dispatched: true }, binding: { session: null, uuid: null } }] }),
        { ok: false, error: 'programme-ended' }],
      [facts({ programmes: [{ slug: 'programme-a', state: 'unknown', placeholder: null, runs: { open: 0, dispatched: false }, binding: { session: null, uuid: null } }] }),
        { ok: false, error: 'programme-unknown' }],
      [facts({ programmes: [{ slug: 'programme-a', state: 'active', placeholder: 'unfiled', runs: { open: 0, dispatched: false }, binding: { session: null, uuid: null } }] }),
        { ok: false, error: 'programme-provisional' }],
      [facts({ specTie: ['programme-a', 'programme-b'], programmes: [
        { slug: 'programme-a', state: 'active', placeholder: null, runs: { open: 0, dispatched: false }, binding: { session: 'lane-a-one', uuid: null } },
        { slug: 'programme-b', state: 'paused', placeholder: null, runs: { open: 0, dispatched: false }, binding: { session: 'lane-a-two', uuid: null } },
      ] }), { ok: false, error: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] }],
    ];
    for (const [f, body] of cases) {
      const { app: a, calls } = await serve({ ownerFacts: () => f });
      const r = await get(a, SPEC_Q);
      expect(r.body, String(body.error)).toEqual(body);
      expect(r.status, String(body.error)).toBe(REFUSAL_STATUS[body.error as keyof typeof REFUSAL_STATUS]);
      expect(calls.readings).toEqual([]);
      await a.close(); app = undefined;
    }
  });

  it('the coordinator refusals: no-coordinator and coordinator-unmeasured, never folded', async () => {
    const cases: [CoordinatorRegistryReading, string][] = [
      [{ kind: 'absent' }, 'no-coordinator'], [present('u-2'), 'no-coordinator'],
      [{ kind: 'unreadable' }, 'coordinator-unmeasured'], [present(null), 'coordinator-unmeasured'],
    ];
    for (const [reading, word] of cases) {
      const { app: a } = await serve({ coordinatorReading: async () => reading });
      expect(await get(a, SPEC_Q), word).toEqual({ status: REFUSAL_STATUS[word as keyof typeof REFUSAL_STATUS], body: { ok: false, error: word } });
      await a.close(); app = undefined;
    }
  });

  it('a programme with no bound session answers no-coordinator with no registry read', async () => {
    const { app: a, calls } = await serve({ ownerFacts: () => facts({ programmes: [{ slug: 'programme-a', state: 'active', placeholder: null,
      runs: { open: 1, dispatched: true }, binding: { session: null, uuid: null } }] }) });
    expect(await get(a, SPEC_Q)).toEqual({ status: 409, body: { ok: false, error: 'no-coordinator' } });
    expect(calls.readings).toEqual([]);
  });

  it('a gate that refuses ends the request before any read', async () => {
    const refusing: AccountGate = (_req, reply) => { void reply.code(401).send({ ok: false, error: 'unauthenticated' }); return { pass: false }; };
    const { app: a, calls } = await serve({ gate: refusing });
    expect(await get(a, SPEC_Q)).toEqual({ status: 401, body: { ok: false, error: 'unauthenticated' } });
    expect(calls).toEqual({ index: 0, facts: [], readings: [] });
  });

  it('dark (sign-in off) answers auth-off from the real account gate, before any read', async () => {
    const dark = createAccountGate({
      enabled: false, origin: 'https://console.example', sessionAuth: () => ({ allow: false, verdict: 'no-cookie' } as never),
      fleetState: () => undefined, stepUp: { requireRecentAssertion: () => () => false },
    });
    const { app: a, calls } = await serve({ gate: dark });
    expect(await get(a, SPEC_Q)).toEqual({ status: 501, body: { ok: false, error: 'auth-off' } });
    expect(calls).toEqual({ index: 0, facts: [], readings: [] });
  });

  // SC1's last review, F3: over the REAL composition, the door's index binding is the one `server.ts` hands it (the server's
  // own read of the Docs index on the primary node, through ccd). With the index read and the store open, a document with no
  // tie answers `document-unowned` (409); a binding that read nothing, or read it with a dead signal, answers
  // `owner-unmeasured` (503) instead, so it goes red here.
  it('over the real composition, the door reads the Docs index through ccd and decides on it', async () => {
    const rig = await commentsServer();
    try {
      const cookie = await signIn(rig.app);
      const r = await rig.app.inject({ method: 'GET', url: `${URL}?project=project-a&section=plans&path=p.md&branch=ws/x`, headers: { cookie } });
      expect({ status: r.statusCode, body: JSON.parse(r.body) as unknown }).toEqual({ status: 409, body: { ok: false, error: 'document-unowned' } });
      expect(rig.calls.filter((c) => c[0] === 'docs-index'), 'the destination read did not reach the Docs index through ccd').toHaveLength(1);
    } finally {
      await rig.app.close();
    }
  });

  it('asks the gate with no cap and no step-up', async () => {
    const asks: unknown[] = [];
    const { app: a } = await serve({ gate: (req, reply, ask) => { asks.push(ask); return passGate(req, reply, ask); } });
    await get(a, SPEC_Q);
    expect(asks).toEqual([{ cap: null }]);
  });
});
