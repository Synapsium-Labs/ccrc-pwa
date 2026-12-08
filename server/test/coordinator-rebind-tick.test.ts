// A renewed coordinator keeps its programme, B1 (D-TBD-coordinator-rebind-after-renewal): the operator's tick of the
// server-minted item of a degraded renewal rebinds the renewed session's programme to the conversation the registry reads
// now, in the tick's transaction. Real server over a fixture HOME (`buildServer`, a real `CoordStore`), neutral names; the
// coordinator's own call is the box-token items list, answered 403 `not-your-programme` until the binding follows it.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { degradedItemTitle } from '../src/continuity/renewalActs.js';
import { RENEWAL_ITEM_SOON_LABEL } from '../src/continuity/renewalFeed.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

const OLD = 'u-lane-a';
const NEW = 'u-lane-a-renewed';

interface Rig { app: FastifyInstance; coord: CoordStore; home: string }

/** prog-a is bound to lane-a under its OLD conversation (its first run opened it); the registry now reads lane-a under NEW. */
async function rig(registryUuid: string = NEW): Promise<Rig> {
  const home = mkTmp('ccrc-rebind-tick-');
  seedRow(home, 'lane-a', { uuid: registryUuid });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  coord.openRun({ program: 'prog-a', title: 'Programme A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a', claimedByUuid: OLD });
  expect(coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: OLD });
  return { app, coord, home };
}

/** The degraded renewal's item exactly as `renewalActs.ts#raiseDegraded` raises it: `ccrc`'s raise in lane-a's name. */
const raiseDegraded = (r: Rig, actor: 'ccrc' | 'coordinator' = 'ccrc'): number => r.coord.raiseItem({
  program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: degradedItemTitle('lane-a', 2, 'probes failed twice'),
  why: 'The renewal of lane-a did not complete.', how: ['Open the session and check that it is working.'], options: null,
  neededBy: 'soon', soonLabel: RENEWAL_ITEM_SOON_LABEL, secretSlot: null, operatorClass: 'O5',
}, Date.now(), actor);
const tick = (r: Rig, id: number) => r.app.inject({ method: 'POST', url: `/api/items/${id}/tick`, payload: {} });
/** The coordinator's own call under its current conversation: the box-token items list (ownership is `claimsProgramme`). */
const coordinatorItems = (r: Rig, uuid: string) => r.app.inject({ method: 'GET',
  url: `/api/programmes/prog-a/items?byId=lane-a&byUuid=${uuid}`, headers: { [MAIL_TOKEN_HEADER]: ID_GATE_TOKEN } });
const coordEvents = (r: Rig) => r.coord.db.prepare(
  "SELECT actorKind, actor, session, sessionUuid, why, detail FROM programme_events WHERE program = 'prog-a' AND edge = 'coordinator' ORDER BY id",
).all() as { actorKind: string; actor: string; session: string; sessionUuid: string | null; why: string; detail: string }[];

describe('B1: the tick of a degraded renewal\'s item rebinds the renewed coordinator\'s programme', () => {
  it('rebinds to the conversation the registry reads, in the tick, and the coordinator\'s call then passes', async () => {
    const r = await rig();
    const id = raiseDegraded(r);
    const before = await coordinatorItems(r, NEW);
    expect([before.statusCode, before.json().error]).toEqual([403, 'not-your-programme']);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ item: { id, state: 'checking' }, rebind: { outcome: 'rebound', programmes: ['prog-a'] } });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: NEW });
    const ev = coordEvents(r).at(-1)!;
    expect(ev).toMatchObject({ actorKind: 'operator', actor: 'unmeasured', session: 'lane-a', sessionUuid: NEW });
    expect(ev.why).toContain(`ticked item ${id}`);
    expect(JSON.parse(ev.detail)).toMatchObject({ item: id, fromUuid: OLD, from: 'lane-a', to: 'lane-a' });
    expect((await coordinatorItems(r, NEW)).statusCode).toBe(200);
    // The coordinator can now settle the item it could not reach: its confirm passes the same ownership check.
    expect(r.coord.claimsProgramme('lane-a', 'prog-a', NEW)).toBe(true);
  });

  it('a look-alike item a session raised (same title, kind, label and raiser; its raise is the coordinator\'s) never rebinds', async () => {
    const r = await rig();
    const id = raiseDegraded(r, 'coordinator');
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().rebind).toBeUndefined();
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
    expect(coordEvents(r).filter((e) => e.why.includes('ticked item'))).toEqual([]);
  });

  it('an unreadable registry uuid refuses the whole tick (502): the item stays open, the binding stays, and a later tick rebinds', async () => {
    const r = await rig('');
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error], res.body).toEqual([502, 'registry-unmeasurable']);
    expect(res.json().detail).toContain(`item ${id} was not ticked`);
    // Nothing was written: the item is still open (never stranded in `checking`), and the binding is where it was.
    expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
    expect(coordEvents(r)).toHaveLength(1);
    // Once the registry reads again, the operator's same tick goes through and rebinds.
    seedRow(r.home, 'lane-a', { uuid: NEW });
    const again = await tick(r, id);
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toMatchObject({ item: { state: 'checking' }, rebind: { outcome: 'rebound', programmes: ['prog-a'] } });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: NEW });
  });

  it('binds exactly the uuid the registry names, never another', async () => {
    const r = await rig('u-lane-a-third');
    const id = raiseDegraded(r);
    expect((await tick(r, id)).json()).toMatchObject({ rebind: { outcome: 'rebound' } });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-lane-a-third' });
    expect(r.coord.claimsProgramme('lane-a', 'prog-a', NEW)).toBe(false);
  });

  it('a binding already on the registry\'s conversation is left as it is (nothing to rebind)', async () => {
    const r = await rig(OLD);
    const id = raiseDegraded(r);
    expect((await tick(r, id)).json()).toMatchObject({ rebind: { outcome: 'nothing' } });
    expect(coordEvents(r)).toHaveLength(1);
  });

  it('THE LIVE STATE: an item already ticked (`checking`) is not reached by a second tick, so the binding stays; the Hand over door is the repair', async () => {
    const r = await rig(OLD);
    const id = raiseDegraded(r);
    // Ticked before the renewal's conversation reached the registry (or before this build): checking, binding on OLD.
    expect((await tick(r, id)).statusCode).toBe(200);
    seedRow(r.home, 'lane-a', { uuid: NEW });
    const again = await tick(r, id);
    expect([again.statusCode, again.json().error]).toEqual([409, 'not-open']);
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
    // The coordinator cannot confirm or return it either: every call is refused until the binding follows it.
    expect((await coordinatorItems(r, NEW)).json()).toMatchObject({ error: 'not-your-programme' });
  });
});
