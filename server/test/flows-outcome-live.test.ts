// Kit wave 15 PR B, task B3 (plan 2026-12-03-kit-flows-engine-live.md, Decisions 1 to 3): the outcome door enters the next
// step when the `flows-engine` row is Live. A real server over a fixture HOME and the outcome route's rig (neutral names:
// prog-a, lane-a the coordinator, lane-w the worker, lane-r and lane-q reviewers). Each case names the guard it holds.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { FLOW_SCHEMA, FLOW_STEP_SUBJECT, type FlowDoc } from '../../shared/flows.js';
import { FLOWS_ENGINE_LANE } from '../../shared/lane-arm.js';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { REVIEWER_KICKOFF_PREFIX, WORKER_KICKOFF_PREFIX } from '../src/coord/dispatch.js';
import * as flowsStore from '../src/flows/flowsStore.js';
import { decideOutcome } from '../src/flows/outcome.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const HEADERS = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
const AS = { byId: 'lane-a', byUuid: 'u-lane-a' };
const URL_A = '/api/coord/programmes/prog-a/flow-outcome';

/** One coordinator step (`report`) whose outcomes lead to a step of each role, a step naming a value the door lacks, a
 *  protocol step and a gate. Every target answers `done` into the protocol `end`. */
const block = (id: string, over: Partial<FlowDoc['blocks'][number]>): FlowDoc['blocks'][number] =>
  ({ id, kind: 'instruction', title: id, role: 'coordinator', outcomes: ['done'], at: { x: 0, y: 0 }, ...over });
const DOC: FlowDoc = {
  schema: FLOW_SCHEMA, title: 'live chain', start: 'report',
  blocks: [
    block('report', { prompt: 'Report on {{programme.slug}}.', outcomes: ['coord', 'work', 'review', 'plan', 'step', 'gate'] }),
    block('next-coord', { prompt: 'Plan the next wave of {{programme.slug}}.' }),
    block('next-work', { role: 'worker', prompt: 'Build run {{run.id}} of {{programme.slug}}.' }),
    block('next-review', { kind: 'skill', role: 'reviewer', skill: 'lens-check', prompt: 'Read run {{run.id}}.' }),
    block('next-plan', { role: 'worker', prompt: 'Follow {{plan.path}}.' }),
    block('verify', { kind: 'protocol', step: 'verify', outcomes: ['verified'] }),
    block('gate-a', { kind: 'gate', role: 'operator', gate: { kind: 'approval' }, outcomes: ['approved'] }),
    block('end', { kind: 'protocol', step: 'end', outcomes: [] }),
  ],
  edges: [
    { from: 'report', outcome: 'coord', to: 'next-coord' },
    { from: 'report', outcome: 'work', to: 'next-work' },
    { from: 'report', outcome: 'review', to: 'next-review' },
    { from: 'report', outcome: 'plan', to: 'next-plan' },
    { from: 'report', outcome: 'step', to: 'verify' },
    { from: 'report', outcome: 'gate', to: 'gate-a' },
    ...['next-coord', 'next-work', 'next-review', 'next-plan'].map((from) => ({ from, outcome: 'done', to: 'end' })),
  ],
};

let app: FastifyInstance | null = null;
let store: CoordStore | null = null;
afterEach(async () => {
  await app?.close(); app = null;
  try { if (store?.db.isOpen) store.db.close(); } catch { /* closed already */ }
  store = null;
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; dbPath: string; home: string; work: number; flowId: number }

async function serve(home: string, dbPath: string): Promise<{ app: FastifyInstance; coord: CoordStore }> {
  const coord = new CoordStore(openCoordDb(dbPath));
  store = coord;
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  return { app, coord };
}

/** prog-a pins DOC and is claimed by lane-a; its wave-1 work run is `working` in lane-w unless `work` says otherwise. */
async function rig(opts: { live?: boolean; work?: { state: string; sessionId: string | null } } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-flow-live-');
  for (const id of ['lane-a', 'lane-w', 'lane-r', 'lane-q']) seedRow(home, id);
  const dbPath = path.join(home, '.ccrc', 'coord.db');
  const { app: a, coord } = await serve(home, dbPath);
  const flowId = coord.createFlow(DOC, null, 1);
  coord.publishFlow(flowId, DOC, 2);
  coord.setDefaultFlow(flowId);
  const opened = coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
  const work = (opened as { id: number }).id;
  const w = opts.work ?? { state: 'working', sessionId: 'lane-w' };
  coord.db.prepare('UPDATE runs SET state = ?, sessionId = ? WHERE id = ?').run(w.state, w.sessionId, work);
  coord.setDefaultFlow(null);
  if (opts.live === true) coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 3);
  return { app: a, coord, dbPath, home, work, flowId };
}

/** A review run of prog-a's work run, in `state`, in `sessionId`. */
function review(r: Rig, sessionId: string | null, state = 'working'): number {
  return Number(r.coord.db.prepare(`INSERT INTO runs (program, wave, waveOf, project, sessionId, state, claimedBy, openedAt, kind)
    VALUES ('prog-a', 1, 2, 'project-a', ?, ?, 'lane-a', 1, 'review')`).run(sessionId, state).lastInsertRowid);
}

const post = (a: FastifyInstance, payload: Record<string, unknown>) =>
  a.inject({ method: 'POST', url: URL_A, headers: HEADERS, payload: { ...AS, block: 'report', ...payload } as never });
const n = (c: CoordStore, table: string): number => (c.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const outcomes = (c: CoordStore) => c.db.prepare('SELECT id, blockId, outcome, nextBlock, entry, clientKey FROM flow_outcomes ORDER BY id').all();
const flowMail = (c: CoordStore) =>
  c.db.prepare('SELECT id, fromId, toId, runId, kind, subject, body FROM mail WHERE subject = ? ORDER BY id').all(FLOW_STEP_SUBJECT) as
    { id: number; fromId: string; toId: string; runId: number | null; kind: string; subject: string; body: string }[];
const deliveriesOf = (c: CoordStore, mailId: number) =>
  c.db.prepare('SELECT toId, state FROM mail_deliveries WHERE mailId = ?').all(mailId) as { toId: string; state: string }[];

describe('decideOutcome: the report key (Decision 3)', () => {
  const doc = { ok: true as const, doc: DOC };
  it('absent is null; a key in the grammar is kept; anything else is a bad request naming the grammar', () => {
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord' }, {})).toMatchObject({ ok: true, key: null });
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key: 'w1:report.coord_A-9' }, {}))
      .toMatchObject({ ok: true, key: 'w1:report.coord_A-9' });
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key: 'k'.repeat(80) }, {})).toMatchObject({ ok: true });
    for (const key of ['', 'k'.repeat(81), 'has space', 'slash/no', 'café', null, 7, ['k']]) {
      expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key }, {}), String(key))
        .toEqual({ ok: false, refusal: 'bad-request', detail: 'key is 1 to 80 characters of A-Z a-z 0-9 . _ : -' });
    }
  });
});

describe('POST flow-outcome with the flows engine (Kit wave 15, B3)', () => {
  // Guard: the door reads the row's state. Red when the door treats every row as Live.
  it('Shadow: a report into an instruction step records `shadow` and sends nothing', async () => {
    const r = await rig();
    const res = await post(r.app, { outcome: 'work', key: 'k-shadow' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, next: 'next-work', entered: 'shadow' });
    // The verdict's vars are the door's (`programme.slug` only), so it names `run.id` as missing; the entry fills it.
    expect(res.json().wouldSend).toMatch(/^send worker next-work bytes=\d+ missing=run\.id$/);
    expect(outcomes(r.coord)).toEqual([expect.objectContaining({ nextBlock: 'next-work', entry: 'shadow', clientKey: 'k-shadow' })]);
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
  });

  // Review 4899 F5: doubt never arms the lane AT THE DOOR. Each rig starts Live, then the row is taken away, set to a word
  // that is not a state, or made unreadable; a report into a worker step then records `shadow` and the mail table stays empty.
  it('an absent, an unknown-word or an unreadable flows-engine row reads Shadow at the door: no mail is sent', async () => {
    const cases: [string, (c: CoordStore) => void, (c: CoordStore) => void][] = [
      ['absent', (c) => { c.db.prepare('DELETE FROM lane_arm_settings WHERE lane = ?').run(FLOWS_ENGINE_LANE); }, () => {}],
      ['unknown word', (c) => { c.db.prepare("UPDATE lane_arm_settings SET choice = 'livee' WHERE lane = ?").run(FLOWS_ENGINE_LANE); }, () => {}],
      ['unreadable', (c) => { c.db.exec('ALTER TABLE lane_arm_settings RENAME TO lane_arm_settings_gone'); },
        (c) => { c.db.exec('ALTER TABLE lane_arm_settings_gone RENAME TO lane_arm_settings'); }],
    ];
    for (const [name, spoil, mend] of cases) {
      const r = await rig({ live: true });
      spoil(r.coord);
      const res = await post(r.app, { outcome: 'work', key: `k-${name.replace(' ', '-')}` });
      mend(r.coord);
      expect(res.statusCode, `${name}: ${res.body}`).toBe(200);
      expect(res.json(), name).toMatchObject({ ok: true, next: 'next-work', entered: 'shadow' });
      expect(n(r.coord, 'mail'), name).toBe(0);
      expect(n(r.coord, 'mail_deliveries'), name).toBe(0);
      await r.app.close(); app = null; r.coord.db.close();
    }
  });

  // Guard: a live entry sends exactly one mail, prefix first, to the worker of the current work run, and the row names it.
  it('Live: a keyed report into a worker step writes one row naming one flow-step mail, delivered to the run\'s session', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'work', key: 'k-work' });
    expect(res.statusCode, res.body).toBe(200);
    const mails = flowMail(r.coord);
    expect(mails).toHaveLength(1);
    const m = mails[0]!;
    expect(m).toMatchObject({ fromId: 'coordinator', toId: 'lane-w', runId: r.work, kind: 'status', subject: 'flow-step' });
    expect(m.body.startsWith(WORKER_KICKOFF_PREFIX)).toBe(true);
    expect(m.body).toContain(`Build run ${r.work} of prog-a.`);
    expect(m.body).toContain(`(flow ${r.flowId} version 1, step next-work)`);
    expect(deliveriesOf(r.coord, m.id)).toEqual([{ toId: 'lane-w', state: 'queued' }]);
    expect(n(r.coord, 'mail')).toBe(1);
    const entered = `sent worker lane-w mail ${m.id}`;
    expect(res.json()).toMatchObject({ ok: true, next: 'next-work', entered });
    expect(res.json().repeat).toBeUndefined();
    expect(outcomes(r.coord)).toEqual([expect.objectContaining({ id: res.json().id, entry: entered, clientKey: 'k-work' })]);
  });

  // Guard: the coordinator role targets the reporter, with no kickoff prefix.
  it('Live: a coordinator step is mailed to the reporting session, with no prefix', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'coord', key: 'k-coord' });
    expect(res.statusCode, res.body).toBe(200);
    const [m] = flowMail(r.coord);
    expect(m).toMatchObject({ toId: 'lane-a', runId: r.work });
    expect(m!.body.startsWith('Plan the next wave of prog-a.')).toBe(true);
    expect(res.json().entered).toBe(`sent coordinator lane-a mail ${m!.id}`);
  });

  // Guard: the reviewer role targets the ONE open review run; two are ambiguous; none (or only closed ones) hold.
  it('Live: a reviewer step goes to the one open review run, and holds on two or on none', async () => {
    const r = await rig({ live: true });
    review(r, 'lane-q', 'done');   // a closed review run is no target
    const none = await post(r.app, { outcome: 'review', key: 'k-rev-0' });
    expect(none.json()).toMatchObject({ ok: true, entered: 'held no-session reviewer' });
    const rid = review(r, 'lane-r');
    const one = await post(r.app, { outcome: 'review', key: 'k-rev-1' });
    expect(one.statusCode, one.body).toBe(200);
    const mails = flowMail(r.coord);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toId: 'lane-r', runId: rid });
    expect(mails[0]!.body.startsWith(`${REVIEWER_KICKOFF_PREFIX}Run the lens-check skill.`)).toBe(true);
    expect(mails[0]!.body).toContain(`Read run ${rid}.`);
    expect(one.json().entered).toBe(`sent reviewer lane-r mail ${mails[0]!.id}`);
    review(r, 'lane-q');
    const two = await post(r.app, { outcome: 'review', key: 'k-rev-2' });
    expect(two.json()).toMatchObject({ ok: true, entered: 'held ambiguous reviewer' });
    expect(flowMail(r.coord)).toHaveLength(1);
  });

  // Guard: the key's row is looked up first, inside the transaction. Red when the key check is removed.
  it('Repeat: the same keyed report answers the first row with repeat: true and sends nothing again', async () => {
    const r = await rig({ live: true });
    const first = await post(r.app, { outcome: 'work', key: 'k-rep' });
    expect(first.statusCode, first.body).toBe(200);
    const again = await post(r.app, { outcome: 'work', key: 'k-rep' });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toEqual({ ok: true, id: first.json().id, next: first.json().next, wouldSend: first.json().wouldSend,
      entered: first.json().entered, repeat: true });
    expect(flowMail(r.coord)).toHaveLength(1);
    expect(n(r.coord, 'mail_deliveries')).toBe(1);
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
  });

  it('Repeat: the same key on another block or outcome is refused 409 and writes nothing', async () => {
    const r = await rig({ live: true });
    expect((await post(r.app, { outcome: 'work', key: 'k-same' })).statusCode).toBe(200);
    const other = await post(r.app, { outcome: 'coord', key: 'k-same' });
    expect(other.statusCode, other.body).toBe(409);
    expect(other.json()).toMatchObject({ ok: false, error: 'conflict', detail: 'the key names another report' });
    const otherBlock = await post(r.app, { block: 'next-work', outcome: 'done', key: 'k-same' });
    expect(otherBlock.statusCode, otherBlock.body).toBe(409);
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
    expect(flowMail(r.coord)).toHaveLength(1);
  });

  // Guard: the key's identity is durable (the row and its key in coord.db), so a restart has nothing to resend.
  it('Restart: the store closed and opened again on the same file still answers the repeat, with one mail and one row', async () => {
    const r = await rig({ live: true });
    const first = await post(r.app, { outcome: 'work', key: 'k-restart' });
    expect(first.statusCode, first.body).toBe(200);
    await r.app.close(); app = null;
    r.coord.db.close();
    const again = await serve(r.home, r.dbPath);
    const res = await post(again.app, { outcome: 'work', key: 'k-restart' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: first.json().id, entered: first.json().entered, repeat: true });
    expect(flowMail(again.coord)).toHaveLength(1);
    expect(n(again.coord, 'flow_outcomes')).toBe(1);
  });

  // Review 4899, lens 2: the two terms of the key lookup no other case reaches. Each is red when its term is deleted.
  it('Repeat: the same key with other evidence is a conflict, not a repeat (the evidence comparison)', async () => {
    const r = await rig();
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'gate-a', outcome: 'approved',
      nextBlock: 'end', wouldSend: 'observe end', byId: 'lane-a', at: 5, evidence: 'seen by lane-a', clientKey: 'k-ev' };
    const rec: flowsStore.FlowEntryWriteInput = { kind: 'record', entered: 'observe end' };
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec)).toMatchObject({ kind: 'written' });
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec)).toMatchObject({ kind: 'repeat' });
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, evidence: 'seen by someone else' }, rec))
      .toEqual({ kind: 'conflict', detail: 'the key names another report' });
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
  });

  it('a key is the programme\'s own: prog-a\'s key never answers for prog-b (the lookup\'s programme scope)', async () => {
    const r = await rig();
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'coord',
      nextBlock: 'next-coord', wouldSend: 'send coordinator next-coord bytes=1 missing=none', byId: 'lane-a', at: 5, evidence: null,
      clientKey: 'k-shared' };
    const rec: flowsStore.FlowEntryWriteInput = { kind: 'record', entered: 'shadow' };
    const a = flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec);
    expect(a).toMatchObject({ kind: 'written' });
    const b = flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, program: 'prog-b' }, rec);
    expect(b).toMatchObject({ kind: 'written' });
    expect((b as { id: number }).id).not.toBe((a as { id: number }).id);
    expect(flowsStore.flowOutcomeByKey(r.coord.db, 'prog-b', 'k-shared')).toMatchObject({ program: 'prog-b' });
    expect(n(r.coord, 'flow_outcomes')).toBe(2);
  });

  // Guard: one transaction around the mail and the row. Red when `recordFlowEntry` loses its `tx`.
  it('Atomicity: a delivery insert that throws leaves neither the row nor the mail', async () => {
    const r = await rig({ live: true });
    const port = {
      insertMail: (m: Parameters<CoordStore['insertMail']>[0]) => r.coord.insertMail(m),
      queueDelivery: () => { throw new Error('the delivery insert failed'); },
      setDeliveryEnvelope: (id: number, env: string) => r.coord.setDeliveryEnvelope(id, env),
    } as unknown as flowsStore.FlowEntryMailPort;
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'work',
      nextBlock: 'next-work', wouldSend: 'send worker next-work bytes=1 missing=none', byId: 'lane-a', at: 5, evidence: null,
      clientKey: 'k-atomic' };
    const send: flowsStore.FlowEntryWriteInput = { kind: 'send', role: 'worker', toId: 'lane-w', runId: r.work,
      run: { program: 'prog-a', wave: 1, waveOf: 2 }, subject: FLOW_STEP_SUBJECT, body: 'b' };
    expect(() => flowsStore.recordFlowEntry(r.coord.db, port, row, send)).toThrow('the delivery insert failed');
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    // The other order of failure: the mail is written, then the row's insert throws; the mail goes with it.
    r.coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
    expect(() => flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, clientKey: null }, send)).toThrow();
    r.coord.db.exec('ALTER TABLE flow_outcomes_gone RENAME TO flow_outcomes');
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });

  // Guard: a live send requires the key (D-9304). Red when the door passes `hasKey: true` or ignores the refusal.
  it('Key required: Live, a would-send report with no key is refused 400 and writes nothing', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'work' });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request', detail: expect.stringContaining('needs a key') });
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  it('Key required only for a send: a held, an observed or a shadow report with no key is accepted', async () => {
    const held = await rig({ live: true, work: { state: 'planned', sessionId: null } });
    expect((await post(held.app, { outcome: 'work' })).json()).toMatchObject({ ok: true, entered: 'held no-session worker' });
    expect((await post(held.app, { outcome: 'step' })).json()).toMatchObject({ ok: true, entered: 'observe verify' });
    await held.app.close(); app = null; held.coord.db.close();
    const shadow = await rig();
    expect((await post(shadow.app, { outcome: 'work' })).json()).toMatchObject({ ok: true, entered: 'shadow' });
    expect(n(shadow.coord, 'mail')).toBe(0);
  });

  // Guard: a worker step needs an ACTIVE work run with a session; a prompt naming a value the door lacks is never sent.
  it('Held: no active work run holds `no-session worker`; a prompt naming {{plan.path}} holds `missing plan.path`', async () => {
    const r = await rig({ live: true, work: { state: 'awaiting-review', sessionId: 'lane-w' } });
    const res = await post(r.app, { outcome: 'work', key: 'k-held' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, entered: 'held no-session worker' });
    r.coord.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(r.work);
    const plan = await post(r.app, { outcome: 'plan', key: 'k-plan' });
    expect(plan.json()).toMatchObject({ ok: true, next: 'next-plan', entered: 'held missing plan.path' });
    expect(outcomes(r.coord)).toEqual([
      expect.objectContaining({ entry: 'held no-session worker', clientKey: 'k-held' }),
      expect.objectContaining({ entry: 'held missing plan.path', clientKey: 'k-plan' }),
    ]);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  // Guard: a protocol step or a gate stays an observation even while Live (Decision 2), and no run is touched.
  it('Protocol and gate next: `observe <step>` and `measure <kind>` while Live, no mail and no run change', async () => {
    const r = await rig({ live: true });
    const runs = r.coord.db.prepare('SELECT * FROM runs ORDER BY id').all();
    const step = await post(r.app, { outcome: 'step', key: 'k-step' });
    expect(step.json()).toMatchObject({ ok: true, next: 'verify', wouldSend: 'observe verify', entered: 'observe verify' });
    const gate = await post(r.app, { outcome: 'gate', key: 'k-gate' });
    expect(gate.json()).toMatchObject({ ok: true, next: 'gate-a', wouldSend: 'measure approval', entered: 'measure approval' });
    expect(outcomes(r.coord).map((o) => (o as { entry: string }).entry)).toEqual(['observe verify', 'measure approval']);
    expect(n(r.coord, 'mail')).toBe(0);
    expect(r.coord.db.prepare('SELECT * FROM runs ORDER BY id').all()).toEqual(runs);
  });

  // Guard: the floor's read counts the shadow rows whose verdict would send, and nothing else.
  it('countShadowSends counts the shadow rows that would send, not live, observed or held ones', async () => {
    const r = await rig();
    await post(r.app, { outcome: 'work', key: 's1' });
    await post(r.app, { outcome: 'coord', key: 's2' });
    await post(r.app, { outcome: 'step', key: 's3' });
    expect(r.coord.flowShadowSends()).toEqual({ ok: true, value: 2 });
    r.coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 4);
    await post(r.app, { outcome: 'work', key: 's4' });
    expect(r.coord.flowShadowSends()).toEqual({ ok: true, value: 2 });
    r.coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
    expect(r.coord.flowShadowSends()).toMatchObject({ ok: false });
  });
});
