// GET /api/landing, pinned whole before its composition moves into one function both it and the Overlord's landing reader
// door call (Overlord W2r PR 1, plan 2026-12-03-overlord-reader-doors.md, Task T0, open choice 6). Each case pins the route's
// entire answer for one fixture, so a move that changes any byte of it is red. Green on main before the move; the move
// commit changes no line here.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance } from 'fastify';
import type { LandingEntry } from '../../shared/landingLine.js';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import type { CoordStore } from '../src/coord/store.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { CONTROL_HEAD_SHA, CONTROL_NOW, controlRead, landingStoreOver } from './landingFixture.js';
import type { FleetWatcher } from '../src/watch.js';
import type { LandingControlRead } from '../src/coord/radar.js';

const TOKEN = 'f'.repeat(64);

const seedEntry = (db: DatabaseSync, e: LandingEntry): void => {
  db.prepare(
    `INSERT INTO landing_entries (id, project, pr, pinnedSha, handoffCommit, runId, state, baseSha, ejectionKind,
       ejections, afterIds, fixesMain, setBy, pinnedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(e.id, e.project, e.pr, e.pinnedSha, e.handoffCommit, e.runId, e.state, e.baseSha, e.ejectionKind,
    e.ejections, JSON.stringify(e.afterIds), e.fixesMain ? 1 : 0, e.setBy, e.pinnedAt);
};

describe('GET /api/landing, its whole answer (characterization before the move)', () => {
  let app: FastifyInstance | undefined;
  let db: DatabaseSync;
  let coord: CoordStore;
  let snapshot: LandingControlRead | undefined;
  let H: LandingEntry;
  let NEXT: LandingEntry;
  const stubWatcher = { stop: () => undefined, serverCapsSettled: async () => {},
    currentLandingControl: (project: string) => (project === 'project-a' ? snapshot : undefined) } as unknown as FleetWatcher;
  const body = async (qs: string) => {
    const res = await app!.inject({ method: 'GET', url: `/api/landing${qs}`, headers: { 'x-ccrc-mail-token': TOKEN } });
    return { status: res.statusCode, json: res.json() as unknown };
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(CONTROL_NOW);
    snapshot = controlRead();
    const home = mkTmp('ccrc-landing-char-');
    const dbPath = path.join(home, '.ccrc', 'coord.db');
    db = openCoordDb(dbPath);
    coord = landingStoreOver(db, dbPath);
    app = await buildServer({ ...testDeps(home), mailToken: TOKEN, coord }, undefined, stubWatcher);
    const run = (wave: number): number => {
      const opened = coord.openRun({ program: 'landing', title: 't', project: 'project-a', wave, waveOf: 2, claimedBy: 'coord-a' });
      if (!('id' in opened)) throw new Error('fixture openRun refused');
      return opened.id;
    };
    H = { id: 1, project: 'project-a', pr: 7, pinnedSha: CONTROL_HEAD_SHA, handoffCommit: 'd'.repeat(40), runId: run(1),
      state: 'pinned', baseSha: null, ejectionKind: null, ejections: 0, afterIds: [], fixesMain: false, setBy: 'lane-a-project-a', pinnedAt: 1_000 };
    NEXT = { ...H, id: 2, pr: 12, pinnedSha: 'c'.repeat(40), runId: run(2), pinnedAt: 2_000, afterIds: [1] };
    seedEntry(db, H); seedEntry(db, NEXT);
  });
  afterEach(async () => { vi.useRealTimers(); if (app) await app.close(); app = undefined; });

  const READY = { mode: 'ready', entryId: 1, pr: 7, pinnedSha: CONTROL_HEAD_SHA, baseSha: 'a'.repeat(40),
    landerAt: '2026-11-14T11:59:58Z', probeAt: '2026-11-14T11:59:59Z', healthAt: '2026-11-14T12:00:00Z', fixesMain: false };
  const FLAGS = { operatorPaused: false, mainRedHold: false };
  const NO_RECOVERY = { subjects: [], hold: null };

  it('a ready line: every open entry, the order with its head, the ready binding', async () => {
    expect(await body('?project=project-a')).toEqual({ status: 200, json: { ok: true, project: 'project-a', ...FLAGS,
      entries: [H, NEXT], order: { paused: false, order: [H, NEXT], head: H }, entriesScope: 'open', binding: READY,
      recovery: NO_RECOVERY } });
  });

  it('?pr= narrows the entries to that PR and keeps the whole order', async () => {
    expect(await body('?project=project-a&pr=12')).toEqual({ status: 200, json: { ok: true, project: 'project-a', ...FLAGS,
      entries: [NEXT], order: { paused: false, order: [H, NEXT], head: H }, entriesScope: 'pr', binding: READY,
      recovery: NO_RECOVERY } });
  });

  it('no control snapshot holds the binding, opt-in unknown, naming the head', async () => {
    snapshot = undefined;
    expect(await body('?project=project-a')).toEqual({ status: 200, json: { ok: true, project: 'project-a', ...FLAGS,
      entries: [H, NEXT], order: { paused: false, order: [H, NEXT], head: H }, entriesScope: 'open',
      binding: { mode: 'held', reason: 'opt-in-unknown', entryId: 1 }, recovery: NO_RECOVERY } });
  });

  it('a project with no line answers the empty line', async () => {
    expect(await body('?project=project-b')).toEqual({ status: 200, json: { ok: true, project: 'project-b', ...FLAGS,
      entries: [], order: { paused: false, order: [], head: null }, entriesScope: 'open',
      binding: { mode: 'held', reason: 'opt-in-unknown', entryId: null }, recovery: NO_RECOVERY } });
  });
});
