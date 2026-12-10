// D-8181: the per-project hierarchy settings' routes (`coord/hierarchyRoutes.ts`), on a bare Fastify with the real plan store.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import path from 'node:path';
import { rmSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { planStorePort } from '../src/coord/planStore.js';
import { registerHierarchyRoutes } from '../src/coord/hierarchyRoutes.js';
import type { CoordinatorPresence } from '../../shared/ledgers.js';
import type { DatabaseSync } from 'node:sqlite';
import { readLinearStore } from '../src/linear/store.js';
import { seedLegacyProgramme } from './helpers/plan.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { mkTmp } from './tmpHelpers.js';

let home: string;
let db: DatabaseSync;
let app: FastifyInstance;
let presence: Record<string, CoordinatorPresence>;

const claim = (slug: string, home_: string, by: string, at: number): void => {
  seedLegacyProgramme(db, slug, home_);
  db.prepare('UPDATE programs SET createdAt = ?, planBy = ? WHERE slug = ?').run(at, by, slug);
};

beforeEach(async () => {
  home = mkTmp('ccrc-hierarchy-routes-');
  db = openCoordDb(path.join(home, 'coord.db'));
  planStorePort(db).seedAutoTicketSetting(1);
  presence = {};
  app = Fastify();
  const ccrcDir = path.join(home, '.ccrc');
  await seedSlot(ccrcDir, 'a');
  registerHierarchyRoutes(app, {
    plan: planStorePort(db), serial: (fn) => fn(), presenceOf: (id) => presence[id] ?? 'unmeasured', by: () => 'device-a', now: () => 7,
    readLinearStore: () => readLinearStore(ccrcDir),
  });
  await app.ready();
});
afterEach(async () => { await app.close(); db.close(); rmSync(home, { recursive: true, force: true }); });

const setProject = (project: string, body: unknown) =>
  app.inject({ method: 'POST', url: `/api/projects/${project}/hierarchy`, payload: body as never });
const get = () => app.inject({ method: 'GET', url: '/api/hierarchy' });

describe('hierarchy routes', () => {
  it('setting ownsTeam on project-b clears it on project-a with the same key', async () => {
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA'), ('project-b', 'AAA')").run();
    expect((await setProject('project-a', { initiatives: 'on', linearOwner: null, ownsTeam: true })).statusCode).toBe(200);
    const res = await setProject('project-b', { initiatives: 'off', linearOwner: null, ownsTeam: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().settings).toEqual({ initiatives: 'off', linearOwner: null, ownsTeam: true, autoTickets: 'default', ticketDone: 'close' });
    const a = (await get()).json().projects.find((p: { project: string }) => p.project === 'project-a');
    expect(a.ownsTeam).toBe(false);
  });

  it("owner for all writes every project's linearOwner", async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    db.prepare("INSERT INTO project_linking (project, teamKey, initiatives) VALUES ('project-b', 'BBB', 'off')").run();
    const res = await app.inject({ method: 'POST', url: '/api/hierarchy/owner', payload: { linearOwner: 'sess-1' } });
    expect([res.statusCode, res.json().projects]).toEqual([200, 2]);
    const rows = (await get()).json().projects as { project: string; linearOwner: string; initiatives: string }[];
    expect(rows.map((r) => [r.project, r.linearOwner, r.initiatives])).toEqual([['project-a', 'sess-1', 'on'], ['project-b', 'sess-1', 'off']]);
  });

  it('GET answers the default owner and whether it is live', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    claim('prog-b', 'project-a', 'sess-2', 2);
    presence['sess-2'] = 'alive';
    presence['sess-1'] = 'dead';
    const body = (await get()).json();
    expect(body.projects).toEqual([{
      project: 'project-a', teamKey: null, initiatives: 'on', linearOwner: null, ownsTeam: false,
      ownerNow: { id: 'sess-2', source: 'default', live: true, project: 'project-a', ifUnnamed: { id: 'sess-2', live: true } }, state: 'not-migrated', stateAt: null, itemId: null, inboundWaiting: 0,
      autoTickets: 'default', autoTicketsNow: 'off', ticketDone: 'close',
    }]);
    expect(body.coordinators).toEqual([{ id: 'sess-1', live: false }, { id: 'sess-2', live: true }]);
  });

  it("a shared team key answers the owning project's named owner, over the sharer's own", async () => {
    claim('prog-b', 'project-b', 'sess-1', 1);
    claim('prog-a', 'project-a', 'sess-2', 2);
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA'), ('project-b', 'AAA')").run();
    await setProject('project-a', { initiatives: 'on', linearOwner: 'sess-2', ownsTeam: true });
    await setProject('project-b', { initiatives: 'on', linearOwner: 'sess-1', ownsTeam: false });
    const rows = (await get()).json().projects as { project: string; ownerNow: { id: string; source: string } }[];
    expect(rows.map((r) => [r.project, r.ownerNow.id, r.ownerNow.source])).toEqual([['project-a', 'sess-2', 'named'], ['project-b', 'sess-2', 'named']]);
    // `project` is the project the owner was decided for: the sibling's is the owning project (decided by `ownsTeam`), the owner's its own.
    expect(rows.map((r) => [r.project, (r as unknown as { ownerNow: { project: string } }).ownerNow.project])).toEqual([['project-a', 'project-a'], ['project-b', 'project-a']]);
  });

  it('with no project marked ownsTeam, the first project that set the key owns it', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    claim('prog-b', 'project-b', 'sess-2', 2);
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-b', 'AAA'), ('project-a', 'AAA')").run();
    const rows = (await get()).json().projects as { project: string; ownerNow: { id: string } }[];
    expect(rows.map((r) => [r.project, r.ownerNow.id])).toEqual([['project-a', 'sess-2'], ['project-b', 'sess-2']]);
    // No row is marked, so the lowest order (project-b set the key first) decides: both rows name project-b.
    expect(rows.map((r) => (r as unknown as { ownerNow: { project: string } }).ownerNow.project)).toEqual(['project-b', 'project-b']);
  });

  it('the pinned row displays the lower-order unpinned owner when the key routes uniquely to its workspace', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    claim('prog-b', 'project-b', 'sess-2', 2);
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
    db.prepare("INSERT INTO project_linking (project, teamKey, teamWorkspace) VALUES ('project-b', 'AAA', ?)").run(WS.a.id);
    presence['sess-1'] = 'alive';
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json().projects.find((r: { project: string }) => r.project === 'project-b').ownerNow).toEqual({
      id: 'sess-1', source: 'default', live: true, project: 'project-a', ifUnnamed: { id: 'sess-2', live: false },
    });
  });

  it('round 2: owner display does not substitute a pinned owner on an unreadable slot record', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    claim('prog-b', 'project-b', 'sess-2', 2);
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
    db.prepare("INSERT INTO project_linking (project, teamKey, teamWorkspace) VALUES ('project-b', 'AAA', ?)").run(WS.a.id);
    const prior = app;
    app = Fastify();
    await prior.close();
    registerHierarchyRoutes(app, {
      plan: planStorePort(db), serial: (fn) => fn(), by: () => 'device-a', presenceOf: () => 'alive',
      readLinearStore: async () => {
        const store = await readLinearStore(path.join(home, '.ccrc'));
        if (store.kind !== 'listed') throw new Error('fixture store not listed');
        return { ...store, slots: store.slots.map((slot) => ({ ...slot, record: { kind: 'unreadable', code: 'EIO' } })) };
      },
    });
    const result = await get();
    expect(result.statusCode).toBe(200);
    expect(result.json().projects.map((row: { ownerNow: unknown }) => row.ownerNow)).toEqual([
      expect.objectContaining({ id: null, source: 'none', live: false, unmeasured: true }),
      expect.objectContaining({ id: null, source: 'none', live: false, unmeasured: true }),
    ]);
  });

  it('ifUnnamed is the coordinator the default rule gives with no named owner: for a named row not the named one, for none null, for a shared-key sibling its own default', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    claim('prog-b', 'project-b', 'sess-2', 2);
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA'), ('project-b', 'AAA'), ('project-c', NULL)").run();
    presence['sess-1'] = 'alive';
    presence['sess-2'] = 'dead';
    await setProject('project-a', { initiatives: 'on', linearOwner: 'sess-2', ownsTeam: true });
    const rows = (await get()).json().projects as { project: string; ownerNow: { id: string | null; source: string; live: boolean; ifUnnamed: { id: string | null; live: boolean } } }[];
    const by = (p: string) => rows.find((r) => r.project === p)!.ownerNow;
    // named: the owner now is the named sess-2 (not live), but clearing it gives project-a's latest programme's coordinator, sess-1 (live).
    expect([by('project-a').id, by('project-a').source, by('project-a').ifUnnamed]).toEqual(['sess-2', 'named', { id: 'sess-1', live: true }]);
    // shared-key sibling: its owner now is project-a's named sess-2, its own default is project-b's coordinator, sess-2 (not live).
    expect([by('project-b').id, by('project-b').ifUnnamed]).toEqual(['sess-2', { id: 'sess-2', live: false }]);
    // none: no programme home, no named owner.
    expect([by('project-c').source, by('project-c').ifUnnamed]).toEqual(['none', { id: null, live: false }]);
  });

  it('a hibernated owner reads live', async () => {
    // `coordinatorPresenceIn` answers `alive` for an asleep session, so the route's `live` follows it.
    claim('prog-a', 'project-a', 'sess-1', 1);
    presence['sess-1'] = 'alive';
    expect((await get()).json().projects[0].ownerNow).toEqual({ id: 'sess-1', source: 'default', live: true, project: 'project-a', ifUnnamed: { id: 'sess-1', live: true } });
  });

  it('an unmeasured owner is neither live nor gone: it reads not live', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    expect((await get()).json().projects[0].ownerNow.live).toBe(false);
  });

  it('an unknown owner id is bad-request', async () => {
    claim('prog-a', 'project-a', 'sess-1', 1);
    const one = await setProject('project-a', { initiatives: 'on', linearOwner: 'nobody', ownsTeam: false });
    expect([one.statusCode, one.json().error]).toEqual([400, 'bad-request']);
    const all = await app.inject({ method: 'POST', url: '/api/hierarchy/owner', payload: { linearOwner: 'nobody' } });
    expect([all.statusCode, all.json().error]).toEqual([400, 'bad-request']);
    expect((await setProject('project-a', { initiatives: 'maybe', linearOwner: null, ownsTeam: false })).statusCode).toBe(400);
  });

  describe('automatic tickets (D-9205)', () => {
    const post = (payload: unknown) => app.inject({ method: 'POST', url: '/api/hierarchy/auto-tickets', payload: payload as never });
    const rowOf = async (p: string) => (await get()).json().projects.find((r: { project: string }) => r.project === p);

    it('the global off shows in the answer and in a linked row; an override on beats it; no team key reads off', async () => {
      db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA'), ('project-b', 'BBB'), ('project-c', NULL)").run();
      const res = await post({ value: 'off' });
      expect([res.statusCode, res.json()]).toEqual([200, { ok: true, autoTickets: { value: 'off', updatedAt: 7 } }]);
      expect((await get()).json().autoTickets).toEqual({ value: 'off', updatedAt: 7 });
      expect((await rowOf('project-a')).autoTicketsNow).toBe('off');
      const one = await setProject('project-b', { initiatives: 'on', linearOwner: null, ownsTeam: false, autoTickets: 'on' });
      expect(one.json().settings.autoTickets).toBe('on');
      expect(await rowOf('project-b')).toMatchObject({ autoTickets: 'on', autoTicketsNow: 'on' });
      await post({ value: 'on' });
      expect((await rowOf('project-c')).autoTicketsNow).toBe('off');
      expect((await rowOf('project-a')).autoTicketsNow).toBe('on');
    });

    it('a closed body: another word or another key is bad-request', async () => {
      for (const bad of [{ value: 'maybe' }, { value: 'on', extra: 1 }, {}, { extra: 1 }]) {
        const res = await post(bad);
        expect([res.statusCode, res.json().error, res.json().detail]).toEqual([400, 'bad-request', 'body']);
      }
    });

    it('an old-shape project POST keeps the stored override; an unknown override word is bad-request', async () => {
      db.prepare("INSERT INTO project_linking (project, teamKey, autoTickets) VALUES ('project-a', 'AAA', 'off')").run();
      await setProject('project-a', { initiatives: 'off', linearOwner: null, ownsTeam: false });
      expect((await rowOf('project-a')).autoTickets).toBe('off');
      expect((await setProject('project-a', { initiatives: 'on', linearOwner: null, ownsTeam: false, autoTickets: 'maybe' })).statusCode).toBe(400);
    });

    it("D-9537: the project's done-ticket word is set by the door, kept by an old-shape POST, and an unknown word is bad-request", async () => {
      db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
      expect((await rowOf('project-a')).ticketDone).toBe('close');
      const set = await setProject('project-a', { initiatives: 'on', linearOwner: null, ownsTeam: false, ticketDone: 'leave' });
      expect(set.json().settings.ticketDone).toBe('leave');
      await setProject('project-a', { initiatives: 'off', linearOwner: null, ownsTeam: false });
      expect((await rowOf('project-a')).ticketDone).toBe('leave');
      expect((await setProject('project-a', { initiatives: 'on', linearOwner: null, ownsTeam: false, ticketDone: 'done' })).statusCode).toBe(400);
      expect((await rowOf('project-a')).ticketDone).toBe('leave');
    });

    it('an unreadable setting omits the answer word and every row word', async () => {
      db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
      db.prepare('DELETE FROM linear_auto_ticket_settings').run();
      const body = (await get()).json();
      expect('autoTickets' in body).toBe(false);
      expect('autoTicketsNow' in body.projects[0]).toBe(false);
      expect(body.projects[0].autoTickets).toBe('default');
    });

    it('naming one owner for every project leaves each stored override', async () => {
      claim('prog-a', 'project-a', 'sess-1', 1);
      db.prepare("INSERT INTO project_linking (project, teamKey, autoTickets) VALUES ('project-a', 'AAA', 'off')").run();
      expect((await app.inject({ method: 'POST', url: '/api/hierarchy/owner', payload: { linearOwner: 'sess-1' } })).statusCode).toBe(200);
      expect((await rowOf('project-a')).autoTickets).toBe('off');
    });

    it('the Linear-owner item act leaves the stored override', async () => {
      claim('prog-a', 'project-a', 'sess-1', 1);
      // An unknown stored word reads `default`; a spread would write that back as NULL, so the raw column pins the untouched write.
      db.prepare("INSERT INTO project_linking (project, teamKey, autoTickets) VALUES ('project-a', 'AAA', 'legacy-word')").run();
      const app2 = Fastify();
      registerHierarchyRoutes(app2, {
        plan: planStorePort(db), serial: (fn) => fn(), presenceOf: () => 'alive', by: () => 'device-a', now: () => 7,
        itemOf: () => ({ action: { verb: 'linear-owner', project: 'project-a' } as never }),
      });
      await app2.ready();
      const res = await app2.inject({ method: 'POST', url: '/api/items/1/linear', payload: { act: 'name', owner: 'sess-1' } });
      await app2.close();
      expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
      expect(db.prepare("SELECT linearOwner, autoTickets FROM project_linking WHERE project = 'project-a'").get()).toMatchObject({ linearOwner: 'sess-1', autoTickets: 'legacy-word' });
    });
  });

  describe('the rollout switch (D-9223)', () => {
    const post = (payload: unknown) => app.inject({ method: 'POST', url: '/api/hierarchy/rollout', payload: payload as never });
    const STATUS = { word: 'idle' };
    const withStatus = async (status: unknown) => {
      const app2 = Fastify();
      registerHierarchyRoutes(app2, {
        plan: planStorePort(db), serial: (fn) => fn(), presenceOf: () => 'unmeasured', by: () => 'device-a', now: () => 7,
        migration: { stateOfProject: async () => ({ state: 'not-migrated', at: null, itemId: null }), rolloutStatus: () => status } as never,
      });
      await app2.ready();
      const res = await app2.inject({ method: 'GET', url: '/api/hierarchy' });
      await app2.close();
      return res.json();
    };

    it('a body that is not exactly { value } is refused', async () => {
      for (const bad of [{ value: 'maybe' }, { value: 'on', extra: 1 }, {}, { extra: 1 }, { value: 1 }]) {
        const res = await post(bad);
        expect([res.statusCode, res.json().error, res.json().detail]).toEqual([400, 'bad-request', 'body']);
      }
      expect(db.prepare('SELECT COUNT(*) AS n FROM linear_rollout').get()).toEqual({ n: 0 });
    });

    it('on and off persist and are answered', async () => {
      for (const value of ['off', 'on'] as const) {
        const res = await post({ value });
        expect([res.statusCode, res.json()]).toEqual([200, { ok: true, rollout: { value, updatedAt: 7 } }]);
        expect(db.prepare('SELECT choice, choiceBy FROM linear_rollout WHERE id = 1').get()).toMatchObject({ choice: value, choiceBy: 'device-a' });
      }
    });

    it('GET carries rollout.status', async () => {
      await post({ value: 'off' });
      expect((await withStatus(STATUS)).rollout).toEqual({ value: 'off', updatedAt: 7, status: STATUS });
    });

    it('no status leaves rollout out', async () => {
      expect(await withStatus(null)).not.toHaveProperty('rollout');
      expect((await get()).json()).not.toHaveProperty('rollout');
    });

    it('an unreadable setting leaves rollout out', async () => {
      db.prepare("INSERT INTO linear_rollout (id, choice) VALUES (1, 'weird')").run();
      expect(await withStatus(STATUS)).not.toHaveProperty('rollout');
    });

    it('an unreadable read-back is write-failed', async () => {
      const app2 = Fastify();
      const plan = planStorePort(db);
      registerHierarchyRoutes(app2, {
        plan: { ...plan, rolloutSetting: () => ({ unreadable: true as const }) } as never, serial: (fn) => fn(), presenceOf: () => 'unmeasured', by: () => 'device-a', now: () => 7,
      });
      await app2.ready();
      const res = await app2.inject({ method: 'POST', url: '/api/hierarchy/rollout', payload: { value: 'on' } });
      await app2.close();
      expect([res.statusCode, res.json().error]).toEqual([503, 'write-failed']);
    });
  });

  it("Reshape reads its workspace inside the serial, never before it (P5, D-9222)", async () => {
    const order: string[] = [];
    const app2 = Fastify();
    const migration = {
      workspaceOfProject: async () => { order.push('where'); return { ok: true as const, workspaceId: 'ws-a' }; },
      start: () => { order.push('start'); return { ok: true as const, migrationId: 7 }; },
    };
    registerHierarchyRoutes(app2, {
      plan: planStorePort(db), presenceOf: () => 'unmeasured', by: () => 'device-a', now: () => 7,
      serial: async (fn) => { order.push('serial-in'); try { return await fn(); } finally { order.push('serial-out'); } },
      migration: migration as never,
    });
    await app2.ready();
    const res = await app2.inject({ method: 'POST', url: '/api/projects/project-a/hierarchy/migrate' });
    await app2.close();
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true, migrationId: 7 }]);
    expect(order).toEqual(['serial-in', 'where', 'start', 'serial-out']);
  });

  it('inboundWaiting reads 0 before wave 4', async () => {
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
    expect((await get()).json().projects[0].inboundWaiting).toBe(0);
  });
});
