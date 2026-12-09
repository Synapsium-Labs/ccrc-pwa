// Flows wave 1 (spec 2026-11-19 §7, §8): the store and the operator's doors, over a real coord.db. Fixture homes only.
// Since Kit wave 15 PR A every write asks the account gate, so the doors are registered here on their own with a gate
// that always passes: what the gate refuses is `flows-doors-account-gate.test.ts`'s. The session gate's case alone goes
// through `buildServer`.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { buildServer, type Deps } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerFlowsRoutes } from '../src/flows/routes.js';
import { skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowBlock, type FlowDoc, type FlowProgrammeRow, type FlowsListAnswer } from '../../shared/flows.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

/** A gate that passes every ask, as a signed-in operator who has stepped up. */
const PASS: AccountGate = () => ({ pass: true, actor: gateActorOf('Fixture browser', 'abcdef0123456789'), sessionIdHash: 'h' });

const open = async (): Promise<{ app: FastifyInstance; coord: CoordStore }> => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-'), '.ccrc', 'coord.db')));
  const app = Fastify({ logger: false });
  registerFlowsRoutes(app, { coord, gate: PASS });
  await app.ready();
  return { app, coord };
};

/** The whole server, sign-in armed: for the session gate's case. */
const openArmed = async (): Promise<{ app: FastifyInstance }> => {
  const home = mkTmp('ccrc-flows-');
  const base = testDeps(home);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled: true }, coord };
  const app = await buildServer(deps);
  await app.ready();
  return { app };
};

const create = async (app: FastifyInstance, payload: object): Promise<number> => {
  const res = await app.inject({ method: 'POST', url: '/api/flows', payload });
  expect(res.statusCode).toBe(200);
  return (res.json() as { id: number }).id;
};
const read = async (app: FastifyInstance, id: number): Promise<FlowAnswer> =>
  (await app.inject({ method: 'GET', url: `/api/flows/${id}` })).json() as FlowAnswer;
/** Publishes the draft as the server holds it, as the editor does: since D-9306 the publish carries the draft it was shown. */
const publish = async (app: FastifyInstance, id: number) => {
  const draft = (await read(app, id)).draft;
  return app.inject({ method: 'POST', url: `/api/flows/${id}/publish`, payload: { doc: draft.ok ? draft.doc : skeletonFlowDoc('shown') } });
};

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
    const p1 = await publish(app, id);
    expect(p1.json()).toEqual({ ok: true, version: 1 });
    const p2 = await publish(app, id);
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
    const pub = await publish(app, id);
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
    const pub = await publish(app, id);
    expect(pub.statusCode).toBe(409);
    await app.close();
  });

  // D-9306 (Kit wave 15 PR A): red when the door publishes the stored draft instead of the one the body carries. A draft
  // swapped after the editor read it (a session with no step-up can save a draft) is refused, and nothing is published.
  it('publishes only the draft the operator was shown: a draft swapped since is refused superseded', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    const shown = ((await read(app, id)).draft as { ok: true; doc: FlowDoc }).doc;
    const swapped: FlowDoc = { ...shown, title: 'Swapped behind the editor' };
    expect((await app.inject({ method: 'PUT', url: `/api/flows/${id}/draft`, payload: { doc: swapped } })).statusCode).toBe(200);
    const pub = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish`, payload: { doc: shown } });
    expect(pub.statusCode, pub.body).toBe(409);
    expect(pub.json()).toEqual({ ok: false, error: 'superseded', detail: 'the draft changed since it was shown' });
    expect((await read(app, id)).versions).toEqual([]);
    // The control: the same body, once the stored draft is the shown one again, publishes.
    await app.inject({ method: 'PUT', url: `/api/flows/${id}/draft`, payload: { doc: shown } });
    expect((await app.inject({ method: 'POST', url: `/api/flows/${id}/publish`, payload: { doc: shown } })).json()).toEqual({ ok: true, version: 1 });
    await app.close();
  });

  // D-9306: red when a publish with no draft in its body falls back to the stored draft.
  it('refuses a publish that carries no draft, and publishes nothing', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    for (const payload of [undefined, {}, { doc: { schema: 1, title: 'x' } }]) {
      const pub = await app.inject({ method: 'POST', url: `/api/flows/${id}/publish`, ...(payload === undefined ? {} : { payload }) });
      expect(pub.statusCode, JSON.stringify(payload)).toBe(400);
      expect(pub.json(), JSON.stringify(payload)).toMatchObject({ ok: false, error: 'bad-request' });
    }
    expect((await read(app, id)).versions).toEqual([]);
    await app.close();
  });

  it('a published version is never rewritten by a later draft', async () => {
    const { app } = await open();
    const id = await create(app, { template: 'ccrc' });
    await publish(app, id);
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
    await publish(app, id);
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
    await publish(app, id);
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
    await publish(app, id);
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
    await publish(app, id);
    await app.inject({ method: 'PUT', url: '/api/flows/default', payload: { flowId: id } });
    const r = coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a-project-a' });
    const runId = (r as { id: number }).id;
    coord.db.prepare("UPDATE runs SET state = 'dispatched' WHERE id = ?").run(runId);
    coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, flowId, flowVersion) VALUES ('programme-b', 'Programme B', 1, 'active', ?, 1)").run(id);
    const res = await app.inject({ method: 'GET', url: `/api/flows/${id}/programmes` });
    expect(res.statusCode).toBe(200);
    const rows = (res.json() as { programmes: FlowProgrammeRow[] }).programmes;
    expect(rows.find((p) => p.slug === 'programme-a')).toMatchObject({ version: 1,
      position: { blockId: 'build', blockTitle: 'Build, test first', why: `run ${runId} is dispatched (wave 1 of 2)` } });
    expect(rows.find((p) => p.slug === 'programme-b')?.position).toEqual({ blockId: null, blockTitle: null, why: 'before the first wave' });
    // Wave 3b: the newest outcome reported against THIS flow, titled from the version it was reported against.
    expect(rows.find((p) => p.slug === 'programme-a')?.lastOutcome).toBeUndefined();
    coord.recordFlowOutcome({ program: 'programme-a', flowId: id, version: 1, blockId: 'build', outcome: 'done', nextBlock: 'verify',
      wouldSend: 'observe verify', byId: 'lane-a-project-a', at: 9, evidence: 'suite: 412 passed, 0 failed', entry: 'observe verify', clientKey: null });
    // Kit wave 15 (B6): a programme's first outcome has no prior, so the answer carries none.
    const firstRes = await app.inject({ method: 'GET', url: `/api/flows/${id}/programmes` });
    expect((firstRes.json() as { programmes: FlowProgrammeRow[] }).programmes.find((p) => p.slug === 'programme-a')?.lastOutcome)
      .toEqual({ blockId: 'build', blockTitle: 'Build, test first', outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify',
        at: 9, entered: 'observe verify' });
    coord.recordFlowOutcome({ program: 'programme-a', flowId: id, version: 1, blockId: 'brainstorm', outcome: 'done', nextBlock: 'spec-approved',
      wouldSend: 'measure approval', byId: 'lane-a-project-a', at: 5, evidence: null, entry: 'shadow', clientKey: null });
    // An outcome against another flow (the programme was on it before) never shows on this flow's page.
    coord.recordFlowOutcome({ program: 'programme-a', flowId: id + 100, version: 1, blockId: 'other', outcome: 'done', nextBlock: 'end',
      wouldSend: 'observe end', byId: 'lane-a-project-a', at: 20, evidence: null, entry: 'shadow', clientKey: null });
    const againRes = await app.inject({ method: 'GET', url: `/api/flows/${id}/programmes` });
    // Wave 4a: the read never answers an outcome's evidence; it stays in the record (the plan's Outcome).
    expect(againRes.body).not.toContain('412 passed');
    const again = (againRes.json() as { programmes: FlowProgrammeRow[] }).programmes;
    // Kit wave 15 (B6): the newest row's entry, and the step the outcome before it (same programme, same flow) led to.
    expect(again.find((p) => p.slug === 'programme-a')?.lastOutcome).toEqual({ blockId: 'build', blockTitle: 'Build, test first',
      outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify', at: 9, entered: 'observe verify',
      prior: { nextBlock: 'spec-approved' } });
    expect(again.find((p) => p.slug === 'programme-b')?.lastOutcome).toBeUndefined();
    expect((await app.inject({ method: 'GET', url: '/api/flows/99/programmes' })).statusCode).toBe(404);
    await app.close();
  });

  it('refuses the programmes read when the latest-outcome query fails, rather than omitting the outcome', async () => {
    const { app, coord } = await open();
    try {
      const id = await create(app, { template: 'ccrc' });
      await publish(app, id);
      coord.setDefaultFlow(id);
      coord.openRun({ program: 'programme-a', title: 'wave 1', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'lane-a-project-a' });
      const url = `/api/flows/${id}/programmes`;
      expect((await app.inject({ method: 'GET', url })).json()).toMatchObject({ programmes: [{ slug: 'programme-a' }] });
      coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, res.body).toBe(503);
      expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
    } finally { await app.close(); }
  });

  // Review 4528 F3 (and F1, F2): one fixture over both new SQL reads, through the real store. Each programme goes red on one
  // mutation: reading the highest wave whatever its state (a), counting a closed review run (b), dropping the work-run
  // filter (c), taking the state column on trust (d), and reading every work run as open (e, wave 9's round 2 review).
  it('the read takes the current wave from its owner, counts only open review runs, and reads a state it does not know as its own answer', async () => {
    const { app, coord } = await open();
    const id = await create(app, { template: 'ccrc' });
    await publish(app, id);
    await app.inject({ method: 'PUT', url: '/api/flows/default', payload: { flowId: id } });
    const runOf = (program: string, wave: number, state: string, extra: { kind?: 'review'; reviews?: number } = {}): number => {
      // One coordinator per programme (1:1), so each programme has its own claimant.
      const r = coord.openRun({ program, title: `wave ${wave}`, project: 'project-a', wave, waveOf: 3, claimedBy: `lane-a-${program}`, ...extra });
      const runId = (r as { id: number }).id;
      expect(runId, JSON.stringify(r)).toBeGreaterThan(0);
      coord.db.prepare('UPDATE runs SET state = ? WHERE id = ?').run(state, runId);
      return runId;
    };
    // (a) wave 1 closed, wave 2 in flight, wave 3 opened ahead: the current wave is 2.
    runOf('programme-a', 1, 'done');
    const a2 = runOf('programme-a', 2, 'merging');
    runOf('programme-a', 3, 'planned');
    // (b) wave 1 building, with a closed review run of it.
    const b1 = runOf('programme-b', 1, 'working');
    runOf('programme-b', 1, 'done', { kind: 'review', reviews: b1 });
    // (c) wave 1 building, with an open review run of it (a newer, open run of the same wave).
    const c1 = runOf('programme-c', 1, 'working');
    runOf('programme-c', 1, 'working', { kind: 'review', reviews: c1 });
    // (d) a state token from a newer build.
    const d1 = runOf('programme-d', 1, 'parked-by-a-newer-build');
    // (e) wave 1 has an open work run and a NEWER closed one: the open run stands for the wave, so the store's `open` column
    // must be read, never taken as constant (wave 9's round 2 review). Both are opened closed, then the older one reopened.
    const e1 = runOf('programme-e', 1, 'done');
    runOf('programme-e', 1, 'done');
    coord.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(e1);
    const res = await app.inject({ method: 'GET', url: `/api/flows/${id}/programmes` });
    expect(res.statusCode, res.body).toBe(200);
    const pos = (slug: string) => (res.json() as { programmes: FlowProgrammeRow[] }).programmes.find((p) => p.slug === slug)?.position;
    expect(pos('programme-a')).toEqual({ blockId: 'close-wave', blockTitle: 'Close the wave', why: `run ${a2} is merging (wave 2 of 3)` });
    expect(pos('programme-b')).toMatchObject({ blockId: 'build', why: `run ${b1} is working (wave 1 of 3)` });
    expect(pos('programme-c')).toMatchObject({ blockId: 'review', why: `run ${c1} is working (wave 1 of 3); its review run is open` });
    expect(pos('programme-d')).toEqual({ blockId: null, blockTitle: null, why: `run ${d1}'s state cannot be read: parked-by-a-newer-build (wave 1 of 3)` });
    expect(pos('programme-e')).toMatchObject({ blockId: 'build', why: `run ${e1} is working (wave 1 of 3)` });
    await app.close();
  });

  it('is session-gated when the gate is armed', async () => {
    const { app } = await openArmed();
    for (const [method, url] of [['GET', '/api/flows'], ['POST', '/api/flows'], ['PUT', '/api/flows/1/draft'], ['PUT', '/api/flows/default'], ['GET', '/api/flows/1/programmes']] as const) {
      expect((await app.inject({ method, url, payload: method === 'GET' ? undefined : {} })).statusCode).toBe(401);
    }
    await app.close();
  });
});
