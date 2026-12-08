// Programme limits (2026-12-07 spec §2.2): review rounds soft 3, hard 5. In `on`, a round past the soft limit needs one
// coordinator extension each (`runs review-rounds`), nothing opens past the hard limit, and the operator's lift is retired.
// In `shadow`, today's cap of 3 (+3 per coordinator lift) stands and the would-refusals are recorded.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { Bus } from '../src/bus.js';
import { liftReviewCapByCoordinator } from '../src/coord/reviewCapStore.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  while (apps.length) await apps.pop()!.close();
  removeTmpFixtures();
});

const mk = (mode: 'off' | 'shadow' | 'on'): CoordStore => {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-review-limits-'), '.ccrc', 'coord.db')));
  s.setLimitsMode(mode, 1);
  return s;
};
const NOW = 1_800_000_000_000;
const REASON = 'round 3 closed two of five findings; the last two are real';

const workRun = (s: CoordStore): number =>
  (s.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
const openReview = (s: CoordStore, workId: number) =>
  s.openRun({ program: 'prog-a', title: 'R', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a', kind: 'review', reviews: workId });
/** One more review round, finished (failed) so the next is not review-in-flight. */
const round = (s: CoordStore, workId: number): ReturnType<CoordStore['openRun']> => {
  const res = openReview(s, workId);
  if ('id' in res) s.db.prepare("UPDATE runs SET state = 'failed' WHERE id = ?").run(res.id);
  return res;
};
const rounds = (s: CoordStore, workId: number, n: number): void => {
  for (let i = 0; i < n; i++) { const r = round(s, workId); if (!('id' in r)) throw new Error(`round ${i + 1} refused: ${JSON.stringify(r)}`); }
};
const extend = (s: CoordStore, workRunId: number) =>
  liftReviewCapByCoordinator(s.db, { workRunId, byId: 'lane-a', reason: REASON, now: NOW });
const would = (s: CoordStore) => s.db.prepare('SELECT door, code, subject FROM programme_limit_would ORDER BY rowid').all();

describe('mode on, the defaults (soft 3, hard 5)', () => {
  it('rounds 1 to 3 open; round 4 needs an extension', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 3);
    expect(round(s, id)).toEqual({ refused: 'review-extension-needed', by: '3' });
  });

  it('one extension opens round 4 and not 5; a second opens round 5; a third is the ceiling; round 6 is the ceiling', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 3);
    expect(extend(s, id)).toMatchObject({ ok: true, rounds: 3, capBefore: 3, capAfter: 4 });
    expect('id' in round(s, id)).toBe(true);
    expect(round(s, id)).toEqual({ refused: 'review-extension-needed', by: '4' });
    expect(extend(s, id)).toMatchObject({ ok: true, rounds: 4, capBefore: 4, capAfter: 5 });
    expect('id' in round(s, id)).toBe(true);
    expect(extend(s, id)).toMatchObject({ ok: false, refused: 'review-ceiling' });
    expect(round(s, id)).toEqual({ refused: 'review-ceiling', by: '5' });
    expect(s.db.prepare('SELECT extensions FROM review_cap WHERE workRunId = ?').get(id)).toEqual({ extensions: 2 });
  });

  it('an extension before the soft limit is reached is cap-not-reached', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 2);
    expect(extend(s, id)).toMatchObject({ ok: false, refused: 'cap-not-reached' });
  });

  it('no refusal in on is the old cap word, so the route raises no operator ask', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 3);
    const r = round(s, id);
    expect('refused' in r && r.refused).not.toBe('cap-review-rounds');
    expect(s.db.prepare('SELECT askedAt FROM review_cap WHERE workRunId = ?').get(id)).toBeUndefined();
  });

  it('a programme set to soft 2, hard 2 refuses round 3 at the ceiling', () => {
    const s = mk('on'); const id = workRun(s);
    s.setProgrammeLimits('prog-a', { reviewSoft: 2, reviewHard: 2, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 }, 'op', NOW);
    rounds(s, id, 2);
    expect(round(s, id)).toEqual({ refused: 'review-ceiling', by: '2' });
  });

  it('reviewHard lowered to 3 on a run at 4 rounds refuses the next open at the ceiling', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 3); extend(s, id); rounds(s, id, 1);
    s.setProgrammeLimits('prog-a', { reviewSoft: 3, reviewHard: 3, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 }, 'op', NOW);
    expect(round(s, id)).toEqual({ refused: 'review-ceiling', by: '4' });
  });

  it('a legacy grant of 30 does not lift the hard limit', () => {
    const s = mk('on'); const id = workRun(s);
    s.db.prepare('INSERT INTO review_cap (workRunId, askedAt, liftedAt, granted) VALUES (?, NULL, NULL, 30)').run(id);
    s.db.prepare('UPDATE review_cap SET extensions = 9 WHERE workRunId = ?').run(id);
    rounds(s, id, 5);
    expect(round(s, id)).toEqual({ refused: 'review-ceiling', by: '5' });
  });

  it('an operator-lifted run is still held to the hard limit', () => {
    const s = mk('on'); const id = workRun(s);
    s.db.prepare('INSERT INTO review_cap (workRunId, askedAt, liftedAt) VALUES (?, NULL, ?)').run(id, NOW);
    rounds(s, id, 3);
    expect(round(s, id)).toEqual({ refused: 'review-extension-needed', by: '3' });
  });

  it('a retried open of the same review run answers the dup, not a refusal', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 2);
    const third = openReview(s, id);
    expect('id' in third).toBe(true);
    s.setProgrammeLimits('prog-a', { reviewSoft: 1, reviewHard: 1, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 }, 'op', NOW);
    const again = openReview(s, id);
    expect(again).toMatchObject({ id: (third as { id: number }).id });
  });
});

describe('the cap status a run carries', () => {
  it('in on: hard and extensions are present and the cap is soft plus extensions', () => {
    const s = mk('on'); const id = workRun(s);
    rounds(s, id, 3); extend(s, id);
    const r = s.run(id);
    expect(r.ok && r.run?.reviewCap).toMatchObject({ rounds: 3, cap: 4, hard: 5, extensions: 1 });
  });
  it('in shadow: neither is present', () => {
    const s = mk('shadow'); const id = workRun(s);
    const r = s.run(id);
    expect(r.ok && r.run?.reviewCap).not.toHaveProperty('hard');
    expect(r.ok && r.run?.reviewCap).not.toHaveProperty('extensions');
  });
});

describe('mode shadow', () => {
  it('round 4 is refused cap-review-rounds exactly as today, and the would-row is recorded', () => {
    const s = mk('shadow'); const id = workRun(s);
    rounds(s, id, 3);
    expect(round(s, id)).toEqual({ refused: 'cap-review-rounds', by: '3' });
    expect(would(s)).toEqual([{ door: 'review-open', code: 'review-extension-needed', subject: String(id) }]);
  });

  it('a coordinator lift still grants three rounds, and round 6 past the hard limit is recorded as the ceiling', () => {
    const s = mk('shadow'); const id = workRun(s);
    rounds(s, id, 3);
    expect(extend(s, id)).toMatchObject({ ok: true, capBefore: 3, capAfter: 6 });
    rounds(s, id, 3);
    expect(would(s)).toContainEqual({ door: 'review-open', code: 'review-ceiling', subject: String(id) });
  });
});

describe('mode shadow: a coordinator grant counts as the extensions it would have been (final review M2)', () => {
  it('rounds 4 and 5 after a grant record nothing; round 6 records only the ceiling', () => {
    const s = mk('shadow'); const id = workRun(s);
    rounds(s, id, 3);
    expect(extend(s, id)).toMatchObject({ ok: true });
    rounds(s, id, 2);
    expect(would(s)).toEqual([]);
    rounds(s, id, 1);
    expect(would(s)).toEqual([{ door: 'review-open', code: 'review-ceiling', subject: String(id) }]);
  });
});

describe('mode off', () => {
  it('today exactly, and nothing recorded', () => {
    const s = mk('off'); const id = workRun(s);
    rounds(s, id, 3);
    expect(round(s, id)).toEqual({ refused: 'cap-review-rounds', by: '3' });
    expect(would(s)).toEqual([]);
  });
});

describe('POST /api/coord/review-cap (the operator lift)', () => {
  const setup = async (mode: 'shadow' | 'on') => {
    const home = mkTmp('ccrc-review-limits-route-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const base = testDeps(home);
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    coord.setLimitsMode(mode, 1);
    const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
    await notifyLog.load();
    const deps = { ...base, notifyLog, coord } as Deps;
    const app = Fastify();
    registerCoordRoutes(app, deps, new Bus(), () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }),
      { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
    apps.push(app);
    return { app, coord };
  };

  it('is retired while the mode reads on: 409 review-lift-retired, nothing written', async () => {
    const { app, coord } = await setup('on');
    const id = workRun(coord); rounds(coord, id, 3);
    const res = await app.inject({ method: 'POST', url: '/api/coord/review-cap', payload: { run: id } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('review-lift-retired');
    expect(coord.db.prepare('SELECT liftedAt FROM review_cap WHERE workRunId = ?').get(id)).toBeUndefined();
  });

  it('still lifts in shadow', async () => {
    const { app, coord } = await setup('shadow');
    const id = workRun(coord); rounds(coord, id, 3);
    const res = await app.inject({ method: 'POST', url: '/api/coord/review-cap', payload: { run: id } });
    expect(res.statusCode).toBe(200);
  });
});
