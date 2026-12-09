// Overlord wave 357, fix A's bound (the coordinator's ruling on the store count): fix A lets `resumed-long` fire on a first
// generation started by a resume, and the live fleet's count of such generations could not be read before the release. So the
// first passes are safe by construction: at most `RESUMED_LONG_FEEDS_PER_PASS` generations are newly fed by `resumed-long` in
// one lane pass, a further one waits (`resumed-long-bound`) and feeds on a later pass, and no other row is held. Each pass
// with a non-zero count logs one line: the generations judged that read resumed with the model class unread, and how many of
// them are past the resumed-long threshold. A real coord.db and the fake time ports; nothing reaches the fleet.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { GenRow } from '../src/continuity/continuityStore.js';
import { generationsPass, type GenReadings, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { RESUMED_LONG_FEEDS_PER_PASS, renewalPermit, type PermitInputs } from '../src/continuity/renewalFeed.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { RESUMED_LONG_FRACTION } from '../../shared/continuity.js';
import { fakeTime, FAKE_T0 } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const A = 'lane-a-project-a';
const B = 'lane-a-project-b';
const C = 'lane-a-project-c';
const H = 'lane-a-project-d';
const U = '11111111-1111-4111-8111-111111111111';
const WINDOW = 400_000;
/** A coordinator's hard cap at a 400k window: half of it. */
const CAP = WINDOW / 2;
const PAST_RESUMED_LONG = CAP * RESUMED_LONG_FRACTION + 20_000;
const PAST_HARD_CAP = CAP + 10_000;

const FREE: DrainRead = { held: false };
const usage = (ctxTokens: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow: WINDOW, cost: null, cacheExpiresAt: null, stale: false,
} });
const readingsOf = (ctxTokens: number): GenReadings => ({
  usage: usage(ctxTokens), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain: FREE,
});

/** A fifth session, resumed and below `resumed-long`'s threshold (wave 357 fix round 1, F8a). */
const E = 'lane-a-project-e';
const BELOW_RESUMED_LONG = CAP * RESUMED_LONG_FRACTION - 20_000;

function fixture(withBelow = false) {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-resumed-bound-'), '.ccrc', 'coord.db')));
  s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  let reports = 0;
  const ctx = new Map<string, number>();
  const sessions: Array<readonly [string, 'resume' | 'startup', number]> = [[A, 'resume', PAST_RESUMED_LONG], [B, 'resume', PAST_RESUMED_LONG],
    [C, 'resume', PAST_RESUMED_LONG], [H, 'startup', PAST_HARD_CAP], ...(withBelow ? [[E, 'resume', BELOW_RESUMED_LONG] as const] : [])];
  for (const [id, source, tokens] of sessions) {
    // Each session claims an open work run, so `roleOf` reads it as a coordinator.
    s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1)").run(id);
    reports += 1;
    const st = s.insertStart({ sessionId: id, reportId: `r-${reports}`, uuid: U, source, model: 'claude-opus-5-5', rowIncarnation: null,
      reportedAt: FAKE_T0, receivedAt: FAKE_T0 });
    if (!st.ok) throw new Error('start not recorded');
    const w = s.mintGeneration({ identity: id, sessionId: id, role: 'coordinator', term: 1, rowIncarnation: null, startId: st.id,
      startReportedAt: FAKE_T0, resumed: source === 'resume', model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'woken',
      mono: 1_000, proc: 'p1', now: FAKE_T0 }, null, false);
    if (!w.ok) throw new Error(`mint: ${w.kind}`);
    ctx.set(id, tokens);
  }
  // At rest: no walk in flight, as after a card read and its probes.
  s.db.exec("UPDATE continuity_generations SET state = 'active', shadowState = NULL, walk = NULL, deadlineAt = NULL, shadowDeadlineAt = NULL, walkClass = NULL");
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const registry: RegistryFacts[] = sessions.map(([id]) => id).map((id) => ({ id, uuid: U, lane: 'lane-a', child: { kind: 'none' } }));
  const logs: string[] = [];
  const deps: GenerationsDeps = { coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l),
    retried: new Set(), emptyTries: new Map(), gate: () => null };
  const rows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return [...r.rows]; };
  const pass = () => {
    const readings = new Map(rows().map((g) => [g.id, readingsOf(ctx.get(g.sessionId)!)]));
    const r = generationsPass(deps, { registry, readings, listedAt: t.ports.clock.wall() + 1, canRenew: true });
    t.advance(30_000);
    return r;
  };
  const stateOf = (id: string) => rows().find((g) => g.sessionId === id)!;
  return { s, logs, pass, stateOf };
}

describe('wave 357, fix A: at most one generation newly fed by resumed-long per lane pass', () => {
  it('the bound is one, and it is the permit\'s (L1): a resumed-long due waits once one was fed this pass; no other row does', () => {
    expect(RESUMED_LONG_FEEDS_PER_PASS).toBe(1);
    const base: PermitInputs = { isCoordinator: false, cls: 'hard', why: 'resumed-long', resumedLongFed: 0, canRenew: true, roleChanged: false,
      holdOff: false, overlord: 'none', soft: { start: true } };
    expect(renewalPermit(base)).toEqual({ feed: true, cls: 'hard' });
    expect(renewalPermit({ ...base, resumedLongFed: 1 })).toEqual({ feed: false, waitFor: 'resumed-long-bound' });
    expect(renewalPermit({ ...base, why: 'hard-cap', resumedLongFed: 1 })).toEqual({ feed: true, cls: 'hard' });
    // The bound is the last word: a generation the other gates hold names their wait, not the bound's.
    expect(renewalPermit({ ...base, resumedLongFed: 1, holdOff: true })).toEqual({ feed: false, waitFor: 'hold-off' });
  });

  it('three due by resumed-long in one pass: one fed, two waiting, then one fed on each next pass; a hard-cap due is not held', () => {
    const f = fixture();
    const walking = (id: string): boolean => f.stateOf(id).state !== 'active';
    const one = f.pass();
    expect(f.stateOf(H)).toMatchObject({ state: 'draining', dueWhy: 'hard-cap' });
    expect([A, B, C].filter(walking)).toEqual([A]);
    expect([B, C].map((id) => f.stateOf(id).dueWhy)).toEqual(['resumed-long', 'resumed-long']);
    expect(one.waits).toMatchObject({ 'resumed-long-bound': 2 });
    const two = f.pass();
    expect([A, B, C].filter(walking)).toEqual([A, B]);
    expect(two.waits).toMatchObject({ 'resumed-long-bound': 1 });
    const three = f.pass();
    expect([A, B, C].filter(walking)).toEqual([A, B, C]);
    expect(three.waits['resumed-long-bound']).toBeUndefined();
  });

  it('each pass with a count logs one line: resumed with the model class unread, and how many are past the threshold', () => {
    const f = fixture();
    f.pass();
    const lines = f.logs.filter((l) => l.includes('resumed with the model class unread'));
    // A, B and C are first generations from a resume: no predecessor's model, so the class reading is unread; all three past.
    expect(lines).toEqual(['ccrc-server: generations: resumed-long: 3 judged generation(s) read resumed with the model class unread, 3 past the resumed-long threshold']);
    f.pass();
    // A walks now and is not judged: the count is of the generations this pass judged.
    expect(f.logs.filter((l) => l.includes('resumed with the model class unread')).at(-1)).toContain(': 2 judged generation(s)');
    f.pass();
    f.pass();
    // Nothing left to count: no line on a pass whose count is zero.
    const before = f.logs.filter((l) => l.includes('resumed with the model class unread')).length;
    f.pass();
    expect(f.logs.filter((l) => l.includes('resumed with the model class unread')).length).toBe(before);
  });

  it('the line\'s second count is only those past the threshold: a resumed generation below it is counted judged, not past (fix round 1, F8a)', () => {
    const f = fixture(true);
    f.pass();
    expect(f.stateOf(E).state).toBe('active');
    expect(f.logs.filter((l) => l.includes('resumed with the model class unread')))
      .toEqual(['ccrc-server: generations: resumed-long: 4 judged generation(s) read resumed with the model class unread, 3 past the resumed-long threshold']);
  });
});
