// Flows wave 1 (spec 2026-11-19 §7, §8): the store and the operator's doors, end to end through `buildServer`. Fixture
// homes only.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer, type Deps } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowBlock, type FlowDoc, type FlowProgrammeRow, type FlowsListAnswer } from '../../shared/flows.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const open = async (authEnabled = false): Promise<{ app: FastifyInstance; coord: CoordStore }> => {
  const home = mkTmp('ccrc-flows-');
  const base = testDeps(home);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled }, coord };
  const app = await buildServer(deps);
  await app.ready();
  return { app, coord };
};

const create = async (app: FastifyInstance, payload: object): Promise<number> => {
  const res = await app.inject({ method: 'POST', url: '/api/flows', payload });
  expect(res.statusCode).toBe(200);
  return (res.json() as { id: number }).id;
};
const read = async (app: FastifyInstance, id: number): Promise<FlowAnswer> =>
  (await app.inject({ method: 'GET', url: `/api/flows/${id}` })).json() as FlowAnswer;

describe('the Flows doors', () => {
  it('lists the shipped templates and no flow on a new database', async () => {
    const { app } = await open();
    const res = await app.inject({ method: 'GET', url: '/api/flows' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as FlowsListAnswer;
    expect(body.flows).toEqual([]);
    expect(body.templates.map((t) => `${t.id}@${t.version}`)).toContain('ccrc@1');
    await app.close();
  });

  it('copies a template, and the fresh copy publishes as version 1, then 2', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    const got = await read(app, id);
    expect(got.flow.source).toEqual({ template: 'ccrc', version: 1 });
    expect(got.flow.title).toBe('ccrc (my copy)');
    expect(got.draft.ok).toBe(true);
    expect(got.problems).toEqual([]);
    const p1 = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    expect(p1.json()).toEqual({ ok: true, version: 1 });
    const p2 = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    expect(p2.json()).toEqual({ ok: true, version: 2 });
    expect((await read(app, id)).versions.map((v) => v.version)).toEqual([1, 2]);
    const v1 = await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` });
    expect((v1.json() as { doc: { ok: boolean } }).doc.ok).toBe(true);
    await app.close();
  });

  it('saves a draft that breaks the rules, answers its problems, and refuses to publish it', async () => {
    const { app } = await open();
    const id = await create(app, { title: 'Mine' });
    const doc = (await read(app, id)).draft as { ok: true; doc: FlowDoc };
    const broken: FlowDoc = { ...doc.doc, edges: doc.doc.edges.slice(1) };
    const put = await app.inject({ method: 'PUT', url: `/api/flows/${id}/draft`, payload: { doc: broken } });
    expect(put.statusCode).toBe(200);
    expect((put.json() as { problems: unknown[] }).problems.length).toBeGreaterThan(0);
    const pub = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    expect(pub.statusCode).toBe(409);
    expect(pub.json()).toMatchObject({ ok: false, error: 'conflict' });
    expect((pub.json() as { problems: unknown[] }).problems.length).toBeGreaterThan(0);
    expect((await read(app, id)).versions).toEqual([]);
    await app.close();
  });

  it('refuses a draft of the wrong shape and keeps the old one', async () => {
    const { app } = await open();
    const id = await create(app, {});
    const before = await read(app, id);
    const put = await app.inject({ method: 'PUT', url: `/api/flows/${id}/draft`, payload: { doc: { schema: 1, title: 'x' } } });
    expect(put.statusCode).toBe(400);
    expect((await read(app, id)).draft).toEqual(before.draft);
    await app.close();
  });

  it('answers a stored draft it cannot read as unreadable, never as absent', async () => {
    const { app, coord } = await open();
    const id = await create(app, {});
    coord.db.prepare('UPDATE flows SET draft = ? WHERE id = ?').run('{"schema": 9}', id);
    const got = await read(app, id);
    expect(got.draft).toEqual({ ok: false, reason: 'unknown schema 9' });
    expect(got.problems).toEqual([]);
    const pub = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    expect(pub.statusCode).toBe(409);
    await app.close();
  });

  it('a published version is never rewritten by a later draft', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    const before = (await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` })).json();
    const draft = ((await read(app, id)).draft as { ok: true; doc: FlowDoc }).doc;
    await app.inject({ method: 'PUT', url: `/api/flows/${id}/draft`, payload: { doc: { ...draft, title: 'Renamed' } } });
    expect((await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` })).json()).toEqual(before);
    expect((await read(app, id)).flow.title).toBe('Renamed');
    await app.close();
  });

  it('refuses what it does not know', async () => {
    const { app } = await open();
    expect((await app.inject({ method: 'GET', url: '/api/flows/99' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/flows/abc' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/flows', payload: { template: 'nope' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/flows', payload: { title: '' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: '/api/flows/99' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/flows/99/publish' })).statusCode).toBe(404);
    await app.close();
  });

  it('deletes a flow with its versions', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    expect((await app.inject({ method: 'DELETE', url: `/api/flows/${id}` })).json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` })).statusCode).toBe(404);
    await app.close();
  });

  it('imports a file into a new flow\'s draft, never a version, and refuses one that breaks the rules', async () => {
    const { app } = await open();
    const doc = skeletonFlowDoc('Shared');
    const id = await create(app, { import: { ...doc, exportedFrom: { title: 'Shared', version: 2 } } });
    const got = await read(app, id);
    expect(got.draft).toEqual({ ok: true, doc });
    expect(got.versions).toEqual([]);
    expect(got.flow.source).toBeNull();
    const broken = { ...doc, edges: doc.edges.filter((e) => e.from !== 'verify') };
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: broken } });
    expect(res.statusCode).toBe(409);
    expect((res.json() as { problems: unknown[] }).problems.length).toBeGreaterThan(0);
    const bad = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: { ...doc, schema: 9 } } });
    expect(bad.statusCode).toBe(400);
    const both = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: doc, template: 'ccrc' } });
    expect(both.statusCode).toBe(400);
    await app.close();
  });

  it('refuses an import with a block off the canvas, with rule 7\'s message, and makes no flow (D-9210)', async () => {
    const { app } = await open();
    const doc = skeletonFlowDoc('Shared');
    const far: FlowDoc = { ...doc, blocks: doc.blocks.map((b) => (b.id === 'review' ? { ...b, at: { x: 1e12, y: 0 } } : b)) };
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: far } });
    expect(res.statusCode).toBe(409);
    expect((res.json() as { problems: { rule: number; message: string }[] }).problems)
      .toEqual([expect.objectContaining({ rule: 7, message: '"Review run" sits off the canvas (0 to 10000 each way)' })]);
    expect(((await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer).flows).toEqual([]);
    await app.close();
  });

  // Wave 7's review, carried to wave 2: rule 5 at the import door, a case each, the whole answer that one problem.
  it('refuses an import with the operator off an approval gate, or a prompt on a gate, with rule 5\'s message, and makes no flow', async () => {
    const { app } = await open();
    const doc = skeletonFlowDoc('Shared');
    /** The skeleton with one block between the dispatch and the wave-done. */
    const withStep = (b: FlowBlock): FlowDoc => ({
      ...doc, blocks: [...doc.blocks, b],
      edges: [...doc.edges.map((e) => (e.from === 'dispatch' ? { ...e, to: b.id } : e)), { from: b.id, outcome: 'done', to: 'verify' }],
    });
    const step: FlowBlock = { id: 'build', kind: 'instruction', title: 'Build', role: 'worker', prompt: 'Build it.', outcomes: ['done'], at: { x: 100, y: 300 } };
    const gate: FlowBlock = { id: 'build', kind: 'gate', title: 'Approve', role: 'operator', gate: { kind: 'approval' }, outcomes: ['done'], at: { x: 100, y: 300 } };
    // The control: each block as published is accepted by the rules.
    expect(validateFlow(withStep(step))).toEqual([]);
    expect(validateFlow(withStep(gate))).toEqual([]);
    const cases: [FlowBlock, string][] = [
      [{ ...step, role: 'operator' }, '"Build" is the operator\'s, but only an approval gate is'],
      [{ ...gate, prompt: 'Look first.' }, 'the gate "Approve" carries a prompt; only an instruction or a skill does'],
    ];
    for (const [block, message] of cases) {
      const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: withStep(block) } });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ ok: false, error: 'conflict', detail: 'the file breaks the flow rules' });
      expect((res.json() as { problems: unknown[] }).problems).toEqual([expect.objectContaining({ rule: 5, message, block: 'build' })]);
    }
    expect(((await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer).flows).toEqual([]);
    await app.close();
  });

  it('names the default flow new programmes pin, and refuses one that cannot be (wave 2)', async () => {
    const { app } = await open();
    const draftOnly = await create(app, {});
    const id = await create(app, { template: 'ccrc' });
    await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    const put = (flowId: unknown) => app.inject({ method: 'PUT', url: '/api/flows/default', payload: { flowId } });
    expect((await put('x')).statusCode).toBe(400);
    expect((await put(99)).statusCode).toBe(404);
    expect((await put(draftOnly)).statusCode).toBe(409);
    expect((await put(id)).json()).toEqual({ ok: true, defaultFlowId: id });
    const list = (await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer;
    expect(list.defaultFlowId).toBe(id);
    expect(list.flows.find((f) => f.id === id)?.pinnedBy).toBe(0);
    expect((await read(app, id)).isDefault).toBe(true);
    expect((await read(app, draftOnly)).isDefault).toBe(false);
    expect((await put(null)).json()).toEqual({ ok: true, defaultFlowId: null });
    await app.close();
  });

  it('refuses to delete a flow a programme pins (wave 2)', async () => {
    const { app, coord } = await open();
    const id = await create(app, { template: 'ccrc' });
    await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    await app.inject({ method: 'PUT', url: '/api/flows/default', payload: { flowId: id } });
    coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'lane-a-project-a' });
    const del = await app.inject({ method: 'DELETE', url: `/api/flows/${id}` });
    expect(del.statusCode).toBe(409);
    expect(del.json()).toEqual({ ok: false, error: 'flow-pinned', detail: 'pinned by 1 programme' });
    // Nothing was deleted: the flow and its version still read.
    expect((await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` })).statusCode).toBe(200);
    expect(((await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer).flows[0].pinnedBy).toBe(1);
    await app.close();
  });

  it('lists the programmes on a flow, each where the run machine places it (wave 3a)', async () => {
    const { app, coord } = await open();
    const id = await create(app, { template: 'ccrc' });
    await app.inject({ method: 'POST', url: `/api/flows/${id}/publish` });
    await app.inject({ method: 'PUT', url: '/api/flows/default', payload: { flowId: id } });
    const r = coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a-project-a' });
    const runId = (r as { id: number }).id;
    coord.db.prepare("UPDATE runs SET state = 'dispatched' WHERE id = ?").run(runId);
    coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, flowId, flowVersion) VALUES ('programme-b', 'Programme B', 1, 'active', ?, 1)").run(id);
    const res = await app.inject({ method: 'GET', url: `/api/flows/${id}/programmes` });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as { programmes: FlowProgrammeRow[] }).programmes;
    expect(rows.find((p) => p.slug === 'programme-a')).toMatchObject({ version: 1, position: { blockId: 'build', why: `run ${runId} is dispatched (wave 1 of 2)` } });
    expect(rows.find((p) => p.slug === 'programme-b')?.position).toEqual({ blockId: null, why: 'before the first wave' });
    expect((await app.inject({ method: 'GET', url: '/api/flows/99/programmes' })).statusCode).toBe(404);
    await app.close();
  });

  it('is session-gated when the gate is armed', async () => {
    const { app } = await open(true);
    for (const [method, url] of [['GET', '/api/flows'], ['POST', '/api/flows'], ['PUT', '/api/flows/1/draft'], ['PUT', '/api/flows/default'], ['GET', '/api/flows/1/programmes']] as const) {
      expect((await app.inject({ method, url, payload: method === 'GET' ? undefined : {} })).statusCode).toBe(401);
    }
    await app.close();
  });
});
