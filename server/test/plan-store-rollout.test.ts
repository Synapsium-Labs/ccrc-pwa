// D-9221: the automatic rollout's stored facts: `linear_rollout` (the one switch row), `linear_rollout_shares` and
// `linear_migrations.startedBy`, over a real coord.db, through the plan store port.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { openCoordDb, tx } from '../src/coord/db.js';
import { planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { mkTmp } from './tmpHelpers.js';

let db: DatabaseSync;
let port: PlanStorePort;
beforeEach(() => {
  db = openCoordDb(path.join(mkTmp('ccrc-plan-rollout-'), 'coord.db'));
  port = planStorePort(db);
});
afterEach(() => { db.close(); });

const PILOT = { workspaceId: 'ws-a', teamKey: 'TEAM-A', project: 'project-a' };
const share = (word: 'measured' | 'too-many' | 'deferred' | 'unmeasured', at: number, over: Record<string, unknown> = {}) => ({
  workspaceId: 'ws-a', teamKey: 'TEAM-A', open: null, unmarked: null, word, attempts: 0, retryAt: null, at, ...over,
});

describe('the rollout switch row', () => {
  it('a missing row reads on', () => {
    expect(port.rolloutSetting()).toEqual({ value: 'on', updatedAt: null, pilot: null, summaryItemId: null, completedAt: null });
  });

  it('a chosen value reads back with its time', () => {
    port.setRolloutChoice('off', 'operator', 50);
    expect(port.rolloutSetting()).toMatchObject({ value: 'off', updatedAt: 50 });
    port.setRolloutChoice('on', 'operator', 60);
    expect(port.rolloutSetting()).toMatchObject({ value: 'on', updatedAt: 60 });
  });

  it('a null choice reads on', () => {
    db.prepare('INSERT INTO linear_rollout (id, pilotWorkspaceId, pilotTeamKey, pilotProject, pilotAdoptedAt) VALUES (1, ?, ?, ?, 5)').run('ws-a', 'TEAM-A', 'project-a');
    expect(port.rolloutSetting()).toMatchObject({ value: 'on', pilot: PILOT });
  });

  it('a bad choice is unreadable', () => {
    db.prepare("INSERT INTO linear_rollout (id, choice) VALUES (1, 'sideways')").run();
    expect(port.rolloutSetting()).toEqual({ unreadable: true });
  });

  it('the pilot is adopted once: the second call throws, and the first stays', () => {
    port.adoptRolloutPilot(PILOT, 10);
    expect(() => port.adoptRolloutPilot({ workspaceId: 'ws-b', teamKey: 'TEAM-B', project: 'project-b' }, 11)).toThrow();
    expect(port.rolloutSetting()).toMatchObject({ pilot: PILOT });
  });

  it('adopting the pilot keeps a chosen value', () => {
    port.setRolloutChoice('off', 'operator', 5);
    port.adoptRolloutPilot(PILOT, 10);
    expect(port.rolloutSetting()).toMatchObject({ value: 'off', updatedAt: 5, pilot: PILOT });
  });

  it('the summary and completion are recorded once', () => {
    tx(db, () => { port.recordRolloutSummaryInTx(41, 20); });
    expect(() => tx(db, () => { port.recordRolloutSummaryInTx(42, 21); })).toThrow();
    expect(port.rolloutSetting()).toMatchObject({ summaryItemId: 41 });
    tx(db, () => { port.recordRolloutCompleteInTx(30); });
    expect(() => tx(db, () => { port.recordRolloutCompleteInTx(31); })).toThrow();
    expect(port.rolloutSetting()).toMatchObject({ summaryItemId: 41, completedAt: 30 });
  });
});

describe('the team shares', () => {
  it('a share is stored and read back', () => {
    expect(port.writeTeamShare(share('measured', 5, { open: 7, unmarked: 3 }))).toEqual({ written: true });
    expect(port.teamSharesOf()).toEqual([share('measured', 5, { open: 7, unmarked: 3 })]);
  });

  it('a final share is never replaced; a deferred share becomes final unmeasured', () => {
    expect(port.writeTeamShare(share('deferred', 1, { attempts: 1, retryAt: 9 })).written).toBe(true);
    expect(port.writeTeamShare(share('deferred', 2, { attempts: 2, retryAt: 19 })).written).toBe(true);
    expect(port.writeTeamShare(share('unmeasured', 3, { attempts: 4 })).written).toBe(true);
    expect(port.teamSharesOf()).toEqual([share('unmeasured', 3, { attempts: 4 })]);
    for (const w of ['measured', 'too-many', 'deferred', 'unmeasured'] as const) {
      expect(port.writeTeamShare(share(w, 99, { open: 1 })).written).toBe(false);
    }
    expect(port.teamSharesOf()).toEqual([share('unmeasured', 3, { attempts: 4 })]);
    port.writeTeamShare({ ...share('measured', 4, { open: 2 }), teamKey: 'TEAM-B' });
    expect(port.writeTeamShare({ ...share('too-many', 6), teamKey: 'TEAM-B' }).written).toBe(false);
  });
});

describe('startedBy', () => {
  it('round-trips, and is null by default', () => {
    const a = port.insertMigration({ workspaceId: 'ws-a', teamKey: 'TEAM-A', project: 'project-a', now: 1, startedBy: 'rollout' });
    const b = port.insertMigration({ workspaceId: 'ws-a', teamKey: 'TEAM-B', project: 'project-a', now: 2 });
    expect(port.migrationById(a)?.startedBy).toBe('rollout');
    expect(port.migrationById(b)?.startedBy).toBeNull();
    expect(port.migrationsOf().map((m) => [m.id, m.startedBy])).toEqual([[b, null], [a, 'rollout']]);
  });

  it('the report carries the failure facts through setMigration', () => {
    const id = port.insertMigration({ workspaceId: 'ws-a', teamKey: 'TEAM-A', project: 'project-a', now: 1 });
    const report = {
      skipped: [], waiting: [], movedSince: [], milestonesLeft: [], failed: [{ identifier: 'TEAM-A-1', word: 'refused', at: 3 }],
      failure: { word: 'refused', object: 'epic:1', at: 4 }, cutoverProbes: { 2: { object: 'epic:1', bindingId: 2, word: 'malformed', requeuedAt: 5 } },
      rateLimited: true, reread: { 'TEAM-A-1': 'closed' as const }, rereadTries: { 'TEAM-A-1': 2 },
      putBackFailed: [{ identifier: 'TEAM-A-2', word: 'refused', at: 7 }],
    };
    expect(port.setMigration(id, ['proposing'], { report }, 6)).toBe(true);
    expect(port.migrationById(id)?.report).toEqual(report);
  });
});
