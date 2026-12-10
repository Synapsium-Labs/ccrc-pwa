// D-8077 (spec 2026-11-04 §12.2, A19, A62; the runs rebuild, Task 27): the controls of a refused-close item, on a real server and a
// real store. The CONTROL PIN: the cells that raise an item are listed (the list is not empty, and holds §12.2's seven), every one
// names a door, and each door is run against that cell's fixture run and works. A fixture the decider routes to `inform` is checked
// as inform. Neutral names (prog-*, lane-a, worker-a).
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { abandonRefusal } from '../src/coord/close.js';
import { planStorePort } from '../src/coord/planStore.js';
import { routeRefusals, type RefusedClose } from '../src/coord/runCloseRefusals.js';
import { REFUSAL_REASONS, refusalRoute, type LaneRun, type RefusalReason } from '../src/coord/runClose.js';
import { ASK_GRACE_MS } from '../src/askwindow.js';
import { ABANDONING_DOORS, endRunAction, isCloseRefusedAction, closeRefusedAction, parseItemActBody, type ItemDoor } from '../../shared/ledgers.js';
import { hashLine } from '../src/auth/secret.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

/** The seven cells of §12.2 that raise an item. */
const RAISING: readonly [RefusalReason, 'lives' | 'gone'][] = [
  ['open-pr', 'gone'], ['unpushed-commits', 'gone'], ['busy-worker', 'gone'], ['child-marker-unreadable', 'lives'],
  ['child-marker-unreadable', 'gone'], ['absent-claimant', 'gone'], ['warning-undelivered', 'gone'],
];

/** `cookie` is the signed-in session's when the rig is ARMED (programme lifecycle W2 review: the refused close's programme end
 *  is an end, so it takes the end's step-up, spec §14); empty when sign-in is dark. */
interface Rig { app: FastifyInstance; coord: CoordStore; home: string; calls: string[][]; n: number; cookie: string }

const PASSPHRASE = 'a test passphrase for the refused-close suite';
const ORIGIN = 'http://localhost:7788';

async function rig(o: { armed?: boolean } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-close-refused-');
  // The heir exists in the registry; the dead claimant (`lane-gone`) does not, which is the shortest honest death. `lane-held` is a
  // dead claimant the registry still holds (D-8558): its session page exists.
  for (const id of ['worker-a', 'heir-a', 'lane-held']) seedRow(home, id, { project: 'project-a' });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const rec = recorder();
  const base = testDeps(home, rec.run);
  if (o.armed === true) {
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASSPHRASE, { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
  }
  const cfg = o.armed === true ? { ...base.cfg, authEnabled: true, cookieSecure: false, rpId: 'localhost', origin: ORIGIN } : base.cfg;
  app = await buildServer({ ...base, cfg, mailToken: ID_GATE_TOKEN, coord, plan: planStorePort(coord.db) }, new Bus());
  let cookie = '';
  if (o.armed === true) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE }, headers: { 'user-agent': 'a test phone', origin: ORIGIN } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    cookie = line.slice(0, line.indexOf(';'));
  }
  return { app, coord, home, calls: rec.calls as string[][], n: 0, cookie };
}

/** The step-up on an armed rig's session. */
async function stepUp(r: Rig): Promise<void> {
  const res = await post(r, '/api/auth/step-up/passphrase', { passphrase: PASSPHRASE });
  expect(res.statusCode, res.body).toBeLessThan(300);
}

/** One planned run, claimed by the gone `lane-gone`, optionally with a worker session: the next wave of the claimant's one
 *  programme (programme lifecycle W1, R11: one coordinator owns one programme). */
function fixtureRun(r: Rig, withWorker: boolean, claimant = 'lane-gone'): number {
  r.n += 1;
  const opened = r.coord.openRun({ program: `prog-${claimant}`, title: `Prog ${claimant}`, project: 'project-a', wave: r.n, waveOf: null, claimedBy: claimant });
  if (!('id' in opened)) throw new Error(`fixture openRun refused: ${JSON.stringify(opened)}`);
  if (withWorker) r.coord.markDispatched(opened.id, 'worker-a', 'worker-a', 'ws/worker-a', false);
  return opened.id;
}

const laneRunOf = (coord: CoordStore, id: number): LaneRun => coord.runCloseRuns().find((x) => x.id === id)!;

/** Raise the cell's item as the lane does, through `routeRefusals` and the real `abandonRefusal`. The clock is far enough back that a
 *  hold has run out by the time the routes read it. `held` is whether the registry holds the claimant: `lane-gone` it does not. */
function raise(r: Rig, id: number, reason: RefusalReason, who: 'lives' | 'gone', held = who === 'lives'): number {
  const claimant = (r.coord.run(id) as { run: { claimedBy: string } }).run.claimedBy;
  const refused: RefusedClose = { run: laneRunOf(r.coord, id), row: 'never-started', reason, claimant, lives: who === 'lives', held };
  const out = routeRefusals({ coord: r.coord, abandonRefusal: (i) => abandonRefusal(r.coord, i) }, [refused], Date.now() - 2 * ASK_GRACE_MS);
  expect(out.raised, `${reason}/${who} raised its item`).toHaveLength(1);
  return out.raised[0]!;
}

const post = (r: Rig, url: string, payload?: unknown) =>
  r.app.inject({ method: 'POST', url, ...(payload === undefined ? {} : { payload: payload as never }),
    ...(r.cookie === '' ? {} : { headers: { cookie: r.cookie, origin: ORIGIN } }) });
const stateOf = (r: Rig, id: number): string => (r.coord.run(id) as { run: { state: string } }).run.state;

describe('the control pin: every item names a control that works', () => {
  it('the list of cells that raise an item is not empty, and holds the seven cells of §12.2 that raise one', () => {
    const cells: string[] = [];
    for (const reason of REFUSAL_REASONS) for (const who of ['lives', 'gone'] as const) {
      const k = refusalRoute(reason, who, true).kind;
      if (k === 'item' || k === 'tell-and-hold') cells.push(`${reason}/${who}`);
    }
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.sort()).toEqual(RAISING.map(([a, b]) => `${a}/${b}`).sort());
  });

  it('every such cell names at least one door', async () => {
    const r = await rig();
    for (const [reason, who] of RAISING) {
      const id = fixtureRun(r, reason === 'busy-worker');
      const item = r.coord.itemById(raise(r, id, reason, who))!;
      expect(isCloseRefusedAction(item.action) && item.action.doors.length, `${reason}/${who}`).toBeGreaterThan(0);
    }
  });

  it('each Abandon or Abandon anyway door, run against that cell\'s fixture run on a real store, is accepted by POST /api/runs/:id/abandon and ends the run', async () => {
    const r = await rig();
    let ran = 0;
    for (const [reason, who] of RAISING) {
      const id = fixtureRun(r, false);
      const item = r.coord.itemById(raise(r, id, reason, who))!;
      if (!isCloseRefusedAction(item.action) || !item.action.doors.some((d) => ABANDONING_DOORS.includes(d))) continue;
      ran += 1;
      const res = await post(r, `/api/runs/${id}/abandon`);
      expect(res.statusCode, `${reason}/${who}: ${res.body}`).toBe(200);
      expect(['failed', 'closing']).toContain(stateOf(r, id));
    }
    // D-8558: the undelivered warning's Close this run joins the four.
    expect(ran, 'the pin ran against the abandoning cells').toBe(5);
  });

  it('each Abandon or Abandon anyway door also works from the row: POST /api/items/:id/act ends the run and closes the item', async () => {
    const r = await rig();
    for (const [reason, who] of RAISING) {
      const id = fixtureRun(r, false);
      const itemId = raise(r, id, reason, who);
      const item = r.coord.itemById(itemId)!;
      if (!isCloseRefusedAction(item.action) || !item.action.doors.some((d) => ABANDONING_DOORS.includes(d))) continue;
      const res = await post(r, `/api/items/${itemId}/act`);
      expect(res.statusCode, `${reason}/${who}: ${res.body}`).toBe(200);
      expect(stateOf(r, id)).toBe('failed');
      expect(r.coord.itemById(itemId)!.state).toBe('done');
    }
  });

  it('each Hand to a coordinator door is accepted by POST /api/runs/:id/reclaim under a gone claimant', async () => {
    let ran = 0;
    for (const [reason, who] of RAISING) {
      // A rig per cell (programme lifecycle W1, R11): the reclaim gives heir-a the programme, and one coordinator owns one.
      const r = await rig();
      const id = fixtureRun(r, false);
      const item = r.coord.itemById(raise(r, id, reason, who))!;
      if (!isCloseRefusedAction(item.action) || !item.action.doors.includes('hand-to-coordinator')) continue;
      ran += 1;
      const res = await post(r, `/api/runs/${id}/reclaim`, { claimedBy: 'heir-a' });
      expect(res.statusCode, `${reason}/${who}: ${res.body}`).toBe(200);
      expect((r.coord.run(id) as { run: { claimedBy: string } }).run.claimedBy).toBe('heir-a');
    }
    expect(ran).toBeGreaterThan(0);
  });

  it('each link door opens a page that exists for that run: its record, its worker, its coordinator', async () => {
    const r = await rig();
    const links: ItemDoor[] = [];
    // D-8558: once with a claimant the registry no longer holds (no Open the coordinator, below) and once with one it holds.
    for (const [reason, who, claimant] of [...RAISING.map(([a, b]) => [a, b, 'lane-gone'] as const), ['warning-undelivered', 'gone', 'lane-held'] as const]) {
      const id = fixtureRun(r, reason === 'busy-worker', claimant);
      const item = r.coord.itemById(raise(r, id, reason, who, claimant === 'lane-held' || who === 'lives'))!;
      if (!isCloseRefusedAction(item.action)) continue;
      const run = (r.coord.run(id) as { run: { sessionId: string | null; claimedBy: string | null } }).run;
      for (const door of item.action.doors) {
        if (door === 'open-pr' || door === 'open-worker' || door === 'open-coordinator') {
          links.push(door);
          // Every link lands on the run's page; the worker and the coordinator are the sessions the run names.
          const rec = await r.app.inject({ method: 'GET', url: `/api/runs/${id}/record` });
          expect(rec.statusCode, `${door}: ${rec.body}`).toBe(200);
          if (door === 'open-worker') expect(run.sessionId).not.toBeNull();
          if (door === 'open-coordinator') expect(run.claimedBy, 'only a coordinator the registry holds is a door').toBe('lane-held');
        }
      }
    }
    expect([...new Set(links)].sort()).toEqual(['open-coordinator', 'open-pr', 'open-worker']);
  });
});

describe('an item of a refused close', () => {
  it('Abandon anyway reuses act: the run is abandoned and the item closes done', async () => {
    const r = await rig();
    const id = fixtureRun(r, false);
    const itemId = raise(r, id, 'unpushed-commits', 'gone');
    expect((r.coord.itemById(itemId)!.action as { doors: readonly string[] } | null)!.doors).toEqual(['hand-to-coordinator', 'abandon-anyway', 'end-programme']);
    const res = await post(r, `/api/items/${itemId}/act`);
    expect(res.statusCode, res.body).toBe(200);
    expect(stateOf(r, id)).toBe('failed');
    expect(r.coord.itemById(itemId)!.state).toBe('done');
    const ev = r.coord.db.prepare('SELECT causedBy, detail FROM run_events WHERE runId = ? ORDER BY id DESC LIMIT 1').get(id) as { causedBy: string; detail: string };
    expect(ev).toEqual({ causedBy: 'operator', detail: `abandon:refused:${itemId}` });
  });

  it('decline applies to end-run alone', async () => {
    const r = await rig();
    const itemId = raise(r, fixtureRun(r, false), 'child-marker-unreadable', 'gone');
    const res = await post(r, `/api/items/${itemId}/decline`);
    expect(res.statusCode).toBe(409);
    expect(r.coord.itemById(itemId)!.state).toBe('open');
  });

  it('act refuses an item whose doors only open pages', async () => {
    const r = await rig();
    const itemId = raise(r, fixtureRun(r, false), 'open-pr', 'gone');
    const res = await post(r, `/api/items/${itemId}/act`);
    expect(res.statusCode).toBe(409);
    expect(r.coord.itemById(itemId)!.state).toBe('open');
  });

  it('a tick is refused: the item is answered with the controls on its row', async () => {
    const r = await rig();
    const itemId = raise(r, fixtureRun(r, false), 'open-pr', 'gone');
    const res = await post(r, `/api/items/${itemId}/tick`, {});
    expect(res.statusCode).toBe(409);
    expect(r.coord.itemById(itemId)!.state).toBe('open');
  });

  it('an act-time refusal of an item\'s Abandon shows in the sheet and leaves the item raised', async () => {
    const r = await rig();
    const id = fixtureRun(r, false);
    const itemId = raise(r, id, 'child-marker-unreadable', 'gone');
    // The run moved on between the lane's read and the tap: the arm cannot move it from where it is.
    r.coord.db.prepare("UPDATE runs SET state = 'closing' WHERE id = ?").run(id);
    const res = await post(r, `/api/items/${itemId}/act`);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect((res.json() as { ok: boolean; error: string }).ok).toBe(false);
    expect(r.coord.itemById(itemId)!.state, 'the item stays raised').toBe('open');
  });

  it('a held item cannot be acted on before the operator sees it', async () => {
    const r = await rig();
    const id = fixtureRun(r, false);
    const refused: RefusedClose = { run: laneRunOf(r.coord, id), row: 'never-started', reason: 'child-marker-unreadable', claimant: 'lane-gone', lives: true, held: true };
    const out = routeRefusals({ coord: r.coord, abandonRefusal: (i) => abandonRefusal(r.coord, i) }, [refused], Date.now());
    const res = await post(r, `/api/items/${out.raised[0]!}/act`);
    expect(res.statusCode).toBe(409);
    expect(stateOf(r, id)).toBe('planned');
  });

  it('settle closes the item when its run starts or closes, with the transition\'s own note', async () => {
    const r = await rig();
    const id = fixtureRun(r, false);
    const itemId = raise(r, id, 'open-pr', 'gone');
    r.coord.advance(id, 'failed', 'coordinator');
    const item = r.coord.itemById(itemId)!;
    expect(item.state).toBe('done');
    expect(r.coord.itemHistory(itemId).at(-1)).toMatchObject({ act: 'settle', actor: 'ccrc' });
  });
});

describe('a refusal the pass could not measure', () => {
  it('keeps its anchor and its item until a definite measurement, and a refusal that lasts raises once', async () => {
    const r = await rig();
    const id = fixtureRun(r, true);
    const refused: RefusedClose = { run: laneRunOf(r.coord, id), row: 'never-started', reason: 'open-pr', claimant: 'lane-gone', lives: false, held: false };
    const deps = { coord: r.coord, abandonRefusal: (i: number) => abandonRefusal(r.coord, i) };
    const t0 = Date.now() - 2 * ASK_GRACE_MS;
    expect(routeRefusals(deps, [refused], t0).raised).toHaveLength(1);
    // A pass with a measurement doubt: the refusal is absent from `current`, but the run is named unmeasured.
    const doubt = routeRefusals(deps, [], t0 + 1000, new Set([id]));
    expect(doubt.settled).toEqual([]);
    expect(r.coord.openCloseRefusedItems()).toHaveLength(1);
    // The next healthy pass finds the same refusal: it was told already, so nothing is raised again.
    const again = routeRefusals(deps, [refused], t0 + 2000);
    expect(again.raised).toEqual([]);
    expect(r.coord.openCloseRefusedItems()).toHaveLength(1);
    // A definite measurement that finds no refusal settles it.
    expect(routeRefusals(deps, [], t0 + 3000).settled).toHaveLength(1);
  });
});


// D-8558: a refused close whose coordinator the registry no longer holds. "Close this run" is the operator's abandon with a reason the
// run's close detail keeps, and on the programme's last live run the same act may end the programme.
describe('Close this run, and the programme\'s end', () => {
  const closeItem = async (o: { armed?: boolean } = {}) => {
    const r = await rig(o);
    if (o.armed === true) await stepUp(r);
    const id = fixtureRun(r, false);
    const itemId = raise(r, id, 'warning-undelivered', 'gone');
    const action = r.coord.itemById(itemId)!.action;
    expect(isCloseRefusedAction(action) && action.doors).toEqual(['close-run', 'hand-to-coordinator', 'end-programme']);
    const program = (r.coord.run(id) as { run: { program: string } }).run.program;
    const programme = () => r.coord.db.prepare('SELECT state, planEnd, planEndWhy FROM programs WHERE slug = ?').get(program) as
      { state: string; planEnd: string | null; planEndWhy: string | null };
    return { r, id, itemId, program, programme };
  };
  const detailOf = (r: Rig, id: number): string =>
    (r.coord.db.prepare('SELECT closeDetail FROM runs WHERE id = ?').get(id) as { closeDetail: string }).closeDetail;

  it('the operator\'s reason rides the act into the run\'s close detail, and the programme stays as the close leaves it', async () => {
    const { r, id, itemId, programme } = await closeItem();
    const res = await post(r, `/api/items/${itemId}/act`, { reason: 'done elsewhere' });
    expect(res.statusCode, res.body).toBe(200);
    expect(stateOf(r, id)).toBe('failed');
    expect(r.coord.itemById(itemId)!.state).toBe('done');
    expect(detailOf(r, id)).toBe(`abandon:refused:${itemId} done elsewhere`);
    // Programme lifecycle W1 (D-8983): D-51 is gone, so the close ends nothing: the programme stays live (Idle), unended.
    expect(programme(), 'the close leaves the programme live, and ends nothing').toMatchObject({ state: 'active', planEnd: null });
  });

  it('with programme done, the same act ends the programme done and closes its plan (the reason stays on the run)', async () => {
    const { r, id, itemId, programme } = await closeItem({ armed: true });
    const res = await post(r, `/api/items/${itemId}/act`, { reason: 'done elsewhere', programme: 'done' });
    expect(res.statusCode, res.body).toBe(200);
    expect(stateOf(r, id)).toBe('failed');
    expect(programme()).toEqual({ state: 'done', planEnd: 'done', planEndWhy: null });
    expect(detailOf(r, id)).toBe(`abandon:refused:${itemId} done elsewhere`);
  });

  // Programme lifecycle W2 review (spec §14; plan W2 item 4): the end is an end, so it takes the end's step-up, asked before
  // the run is abandoned. Dark, or signed in without the step-up, nothing is closed or ended; the plain close still works dark.
  it('the programme\'s end takes the step-up: dark or not stepped up, nothing is closed or ended', async () => {
    const dark = await closeItem();
    const refused = await post(dark.r, `/api/items/${dark.itemId}/act`, { reason: 'done elsewhere', programme: 'done' });
    expect(refused.json()).toMatchObject({ error: 'auth-off' });
    expect(stateOf(dark.r, dark.id)).toBe('planned');
    expect(dark.r.coord.itemById(dark.itemId)!.state).toBe('open');
    expect(dark.programme().state).toBe('active');
    await app?.close();
    const signed = await rig({ armed: true });
    const id = fixtureRun(signed, false);
    const itemId = raise(signed, id, 'warning-undelivered', 'gone');
    expect((await post(signed, `/api/items/${itemId}/act`, { reason: 'done elsewhere', programme: 'done' })).json()).toMatchObject({ error: 'step-up-required' });
    expect(stateOf(signed, id)).toBe('planned');
    await stepUp(signed);
    expect((await post(signed, `/api/items/${itemId}/act`, { reason: 'done elsewhere', programme: 'done' })).statusCode).toBe(200);
    const ended = signed.coord.db.prepare("SELECT actorKind, actor FROM programme_events WHERE edge = 'ended' ORDER BY id DESC LIMIT 1").get() as { actorKind: string; actor: string };
    expect(ended.actorKind).toBe('operator');
    expect(ended.actor, 'the stepped-up operator, never unmeasured').not.toBe('unmeasured');
  });

  it('ending the programme abandoned takes a reason, and a refused body ends nothing', async () => {
    const { r, id, itemId, programme } = await closeItem({ armed: true });
    const res = await post(r, `/api/items/${itemId}/act`, { programme: 'abandoned' });
    expect(res.statusCode).toBe(400);
    expect(stateOf(r, id)).toBe('planned');
    expect(r.coord.itemById(itemId)!.state).toBe('open');
    expect(programme().planEnd).toBeNull();
    const ok = await post(r, `/api/items/${itemId}/act`, { reason: 'replaced by other work', programme: 'abandoned' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(programme()).toMatchObject({ state: 'abandoned', planEnd: 'abandoned' });
  });

  // Programme lifecycle W1 (D-8983; task 6, W1 review S5): the refused-close lane's "Hand to a coordinator" flips with the
  // DECISION. The close of the last run ends nothing (D-51 is gone), so the programme stays live and the door stays; a
  // decided end takes it away; a `planEnd` an older build wrote alone no longer ends anything (the boot re-measure puts it
  // through the migration's rule).
  it('Hand to a coordinator flips with the decision, not with the last close or planEnd alone', async () => {
    const r = await rig();
    const first = fixtureRun(r, false);
    const program = (r.coord.run(first) as { run: { program: string } }).run.program;
    const stateOfProgramme = () => (r.coord.db.prepare('SELECT state FROM programs WHERE slug = ?').get(program) as { state: string }).state;
    expect((await post(r, `/api/runs/${first}/abandon`)).statusCode).toBe(200);
    expect(stateOfProgramme(), 'the close ends nothing (D-51 deleted)').toBe('active');
    const next = r.coord.openRun({ program, title: 'Wave 2', project: 'project-a', wave: 2, waveOf: 2, claimedBy: 'lane-gone' });
    if (!('id' in next)) throw new Error(`fixture openRun refused: ${JSON.stringify(next)}`);
    expect(r.coord.programmeLive(program)).toBe(true);
    const action = r.coord.itemById(raise(r, next.id, 'warning-undelivered', 'gone'))!.action;
    expect(isCloseRefusedAction(action) && action.doors).toEqual(['close-run', 'hand-to-coordinator', 'end-programme']);
    r.coord.db.prepare("UPDATE programs SET planEnd = 'done' WHERE slug = ?").run(program);
    expect(r.coord.programmeLive(program), 'planEnd alone is no decision').toBe(true);
    r.coord.db.prepare('UPDATE programs SET planEnd = NULL WHERE slug = ?').run(program);
    r.coord.decideProgramme({ slug: program, to: 'done', edge: 'ended', actor: { kind: 'operator', id: 'unmeasured' }, why: 'met' }, Date.now());
    expect(r.coord.programmeLive(program)).toBe(false);
    expect(r.coord.programmeLive('no-such-programme')).toBe(false);
  });

  it('two refusals of one run in one pass raise once, and later passes neither settle nor raise again', async () => {
    const r = await rig();
    const id = fixtureRun(r, false);
    const run = laneRunOf(r.coord, id);
    const both: RefusedClose[] = [
      { run, row: 'never-started', reason: 'warning-undelivered', claimant: 'lane-gone', lives: false, held: false },
      { run, row: 'never-started', reason: 'absent-claimant', claimant: 'lane-gone', lives: false, held: false },
    ];
    const deps = { coord: r.coord, abandonRefusal: (i: number) => abandonRefusal(r.coord, i) };
    const t0 = Date.now() - 2 * ASK_GRACE_MS;
    routeRefusals(deps, both, t0);
    const after = r.coord.openCloseRefusedItems().map((i) => i.id);
    for (let pass = 1; pass <= 3; pass += 1) {
      const out = routeRefusals(deps, both, t0 + pass * 60_000);
      expect(out.raised, `pass ${pass} raises nothing`).toEqual([]);
      expect(out.settled, `pass ${pass} settles nothing`).toEqual([]);
    }
    expect(r.coord.openCloseRefusedItems().map((i) => i.id)).toEqual(after);
  });

  it('ending the programme abandoned gives its plan a reason, as the plan\'s own close requires', async () => {
    const { r, itemId, programme } = await closeItem({ armed: true });
    const res = await post(r, `/api/items/${itemId}/act`, { reason: 'replaced by other work', programme: 'abandoned' });
    expect(res.statusCode, res.body).toBe(200);
    const why = programme().planEndWhy;
    expect(why).not.toBeNull();
    expect(why!.trim()).not.toBe('');
  });

  it('a run opened in the programme since the item was raised: the end is refused before anything is closed', async () => {
    const { r, id, itemId, program, programme } = await closeItem();
    const other = r.coord.openRun({ program, title: 'Wave 2', project: 'project-a', wave: 2, waveOf: 2, claimedBy: 'lane-gone' });
    expect('id' in other).toBe(true);
    const res = await post(r, `/api/items/${itemId}/act`, { reason: 'done elsewhere', programme: 'done' });
    expect(res.statusCode, res.body).toBe(409);
    expect((res.json() as { error: string }).error).toBe('plan-runs-open');
    expect(stateOf(r, id)).toBe('planned');
    expect(r.coord.itemById(itemId)!.state).toBe('open');
    expect(programme().state).toBe('active');
  });

  it('a body naming anything else, or a programme end the item does not offer, is refused', async () => {
    const { r, id, itemId } = await closeItem();
    for (const body of [{ runId: id + 1 }, { archive: true }, { reason: 'two\nlines' }, { reason: '' }, { reason: 'x'.repeat(121) }, { programme: 'paused', reason: 'x' }, [1]]) {
      const res = await post(r, `/api/items/${itemId}/act`, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(stateOf(r, id)).toBe('planned');
    const plain = fixtureRun(r, false);
    const abandonOnly = raise(r, plain, 'child-marker-unreadable', 'lives');
    const res = await post(r, `/api/items/${abandonOnly}/act`, { reason: 'done elsewhere', programme: 'done' });
    expect(res.statusCode, 'the item does not offer the programme\'s end').toBe(400);
  });
});

describe('parseItemActBody: the one reader of act\'s body (D-8558)', () => {
  const refused = closeRefusedAction(7, ['close-run', 'end-programme']);
  // The answer carries `confirm` too since overlord wave 311 (a switch item's Shadow lanes key), null on every other item.
  it('an absent body is the act as it always was, on any item', () => {
    expect(parseItemActBody(undefined, endRunAction(7, null))).toEqual({ ok: true, reason: null, programme: null, confirm: null });
    expect(parseItemActBody(null, refused)).toEqual({ ok: true, reason: null, programme: null, confirm: null });
  });
  it('a reason rides a refused close alone, trimmed, one line, at most 120 characters', () => {
    expect(parseItemActBody({ reason: ' done elsewhere ' }, refused)).toEqual({ ok: true, reason: 'done elsewhere', programme: null, confirm: null });
    expect(parseItemActBody({ reason: 'done elsewhere' }, endRunAction(7, null)).ok).toBe(false);
    expect(parseItemActBody({ reason: 'é'.repeat(120) }, refused).ok).toBe(true);
    expect(parseItemActBody({ reason: 'é'.repeat(121) }, refused).ok).toBe(false);
    expect(parseItemActBody({ reason: 'a\u2028b' }, refused).ok).toBe(false);
  });
  it('a programme end rides an item that offers it; abandoned takes a reason', () => {
    expect(parseItemActBody({ programme: 'done' }, refused)).toEqual({ ok: true, reason: null, programme: 'done', confirm: null });
    expect(parseItemActBody({ programme: 'abandoned' }, refused).ok).toBe(false);
    expect(parseItemActBody({ programme: 'done' }, closeRefusedAction(7, ['close-run'])).ok).toBe(false);
  });
});
