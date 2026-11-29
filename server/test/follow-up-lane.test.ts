// Overlord W2, the follow-up (plan `w2-follow-up.md` Task 5, FU1 to FU10, F3, F6, F7, F13): the lane's pass and its boot pass, on a
// fixture coord.db and fixed `now` values (the lane reads no clock), and the watcher's wiring of it. Fixture homes in temp dirs only,
// neutral names. Each case is one request's story in `now` steps: the due time is `D1`, an hour past the route.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Rung } from '../../shared/overlord-ladder.js';
import type { Presence } from '../../shared/api.js';
import { FOLLOW_UP_BOOT_GRACE_MS, FOLLOW_UP_BOOT_STEP_MS, FOLLOW_UP_RUNG_HOLD_PASSES, REQUEST_NEWS_EVERY_MS } from '../../shared/overlordRequests.js';
import { followUpLanePortOf, followUpRunner, runFollowUpBootPass, runFollowUpPass, type FollowUpLanePort } from '../src/coord/followUpLane.js';
import type { FollowUpRead } from '../src/coord/followUp.js';
import type { LiveWordPort } from '../src/coord/followUpFacts.js';
import { movesOf, stampRequestNewsInTx } from '../src/coord/overlordRequestStore.js';
import { tx } from '../src/coord/tx.js';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { loadConfig } from '../src/config.js';
import { seedRoster, testDeps, withFakeClock } from './helpers.js';
import { fakeTime } from './fakeTime.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { parsedFile } from './scan/symbols.js';
import { nameWrites } from './scan/parse.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import {
  AT, HOUR, closeFixtures, insertRequest, makeTemplate, moveRequest, openFixture, openRunFor, requestRow, routedRequest, runEvent, stallEvent,
  type Fixture,
} from './followUpHarness.js';

let template = '';
beforeAll(() => { template = makeTemplate('ccrc-follow-up-lane-template-'); });
afterEach(closeFixtures);
afterAll(() => removeTmpFixtures());

const DAY = REQUEST_NEWS_EVERY_MS;
const MIN = 60_000;
/** The first due time of a request routed at `AT`: the route is at `AT + 10`, its clock an hour on. */
const D1 = AT + 10 + HOUR;

interface Rig { readonly f: Fixture; rung: FollowUpRead<Rung>; live: LiveWordPort; readonly port: FollowUpLanePort; readonly lines: string[] }
const rig = (): Rig => {
  const f = openFixture(template);
  const r: Rig = {
    f, rung: { kind: 'measured', value: 'full' }, live: () => ({ kind: 'measured', presence: 'alive' }), lines: [],
    port: { ...followUpLanePortOf({ coord: f.coord, ladder: () => ({ kind: 'unmeasured', why: 'unused' }) }), rung: () => r.rung },
  };
  return r;
};
const pass = (r: Rig, now: number): void => runFollowUpPass({ port: r.port, live: r.live, laneCadenceMs: MIN, now, warn: (l) => r.lines.push(l) });
const count = (r: Rig, table: string): number => Number((r.f.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n);
const row = (r: Rig, id: number) => requestRow(r.f.db, id);
const lastMove = (r: Rig, id: number) => movesOf(r.f.db, id).at(-1)!;
const snapshot = (r: Rig): string => JSON.stringify(['overlord_requests', 'overlord_request_moves', 'overlord_sequence']
  .map((t) => r.f.db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()));

describe('the pass: a routed request that nobody answers (FU3, FU8)', () => {
  it('a routed request an hour old gets no-ack, nudges 1, its clock an hour on and followedUpAt now; nothing before it is due', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    pass(r, D1 - 1);
    expect(row(r, id)).toMatchObject({ nudges: 0, followedUpAt: null, followUpAt: D1 });
    pass(r, D1);
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 1, followedUpAt: D1, followUpReason: 'no-ack', followUpAt: D1 + HOUR, movedAt: AT + 10, revision: 1 });
  });

  it('a second due gives nudges 2, and the third moves it to needs-you with two-silent-nudges: no item raised, no mail queued', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    pass(r, D1);
    const items = count(r, 'operator_items');
    const mail = count(r, 'mail');
    const acts = count(r, 'overlord_acts');
    pass(r, D1 + HOUR);
    expect(row(r, id)).toMatchObject({ nudges: 2, followedUpAt: D1 + HOUR, followUpAt: D1 + 2 * HOUR, state: 'routed' });
    pass(r, D1 + 2 * HOUR);
    expect(row(r, id)).toMatchObject({ state: 'needs-you', followUpAt: null, nudges: 2, followedUpAt: D1 + HOUR, followUpReason: 'no-ack', revision: 2 });
    expect(lastMove(r, id)).toMatchObject({ move: 'needs-you', reason: 'two-silent-nudges', actor: 'server', actorKind: 'server', actId: null,
      fromState: 'routed', toState: 'needs-you', at: D1 + 2 * HOUR });
    expect([count(r, 'operator_items'), count(r, 'mail'), count(r, 'overlord_acts')]).toEqual([items, mail, acts]);
    expect(r.lines).toEqual([]);
  });

  it('a pass run twice at one now writes once', () => {
    const r = rig();
    routedRequest(r.f.db);
    pass(r, D1);
    const once = snapshot(r);
    pass(r, D1);
    expect(snapshot(r)).toBe(once);
    pass(r, D1 + HOUR);
    pass(r, D1 + 2 * HOUR);
    const moved = snapshot(r);
    pass(r, D1 + 2 * HOUR);
    expect(snapshot(r)).toBe(moved);
    expect(r.lines).toEqual([]);
  });

  it('a request the operator took gets nothing', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    moveRequest(r.f.db, id, 'take', { reason: 'operator-took-it', at: AT + 20 });
    const before = snapshot(r);
    pass(r, AT + 30 * DAY);
    expect(snapshot(r)).toBe(before);
  });
});

describe('movement and the streak (FU6, F6, F7)', () => {
  it('a linked run\'s act between the follow-ups resets the streak, and the third due is a follow-up again; followedUpAt stays set', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    const run = openRunFor(r.f, id, AT + 100);
    pass(r, D1);
    runEvent(r.f.db, run, D1 + 30 * MIN, 'coordinator');
    pass(r, D1 + HOUR);
    expect(row(r, id)).toMatchObject({ nudges: 0, movedAt: D1 + 30 * MIN, followUpAt: D1 + 90 * MIN, followedUpAt: D1, state: 'routed' });
    pass(r, D1 + 90 * MIN);
    expect(row(r, id)).toMatchObject({ nudges: 1, state: 'routed', followedUpAt: D1 + 90 * MIN, followUpReason: 'no-ack' });
  });

  it('a stall rung between them does not: stall-repeated is the second follow-up and the third moves it to needs-you (F7)', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    const run = openRunFor(r.f, id, AT + 100);
    pass(r, D1);
    stallEvent(r.f.db, run, D1 + 10 * MIN, 1);
    stallEvent(r.f.db, run, D1 + 20 * MIN, 2);
    pass(r, D1 + HOUR);
    expect(row(r, id)).toMatchObject({ nudges: 2, followUpReason: 'stall-repeated', movedAt: AT + 10 });
    pass(r, D1 + 2 * HOUR);
    expect(row(r, id)).toMatchObject({ state: 'needs-you' });
    expect(lastMove(r, id).reason).toBe('two-silent-nudges');
  });

  it('three news without movement: the first two push the clock, the third does not (an in-progress request, a day apart)', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    moveRequest(r.f.db, id, 'acknowledge', { at: AT + 20 });
    const news = (at: number): void => { tx(r.f.db, () => stampRequestNewsInTx(r.f.db, id, 'a line of news', at)); };
    pass(r, AT + 500);
    expect(row(r, id)).toMatchObject({ followUpAt: AT + 20 + DAY, movedAt: AT + 20, newsResets: 0 });
    news(AT + 1000);
    pass(r, AT + 1500);
    expect(row(r, id)).toMatchObject({ followUpAt: AT + 1000 + DAY, newsSeenAt: AT + 1000, newsResets: 1 });
    news(AT + 2000);
    pass(r, AT + 2500);
    expect(row(r, id)).toMatchObject({ followUpAt: AT + 2000 + DAY, newsSeenAt: AT + 2000, newsResets: 2 });
    news(AT + 3000);
    pass(r, AT + 3500);
    expect(row(r, id)).toMatchObject({ followUpAt: AT + 2000 + DAY, newsSeenAt: AT + 3000, newsResets: 2, nudges: 0, followedUpAt: null });
  });

  it('a received request has no owner: not-routed twice, then needs-you', () => {
    const r = rig();
    const id = insertRequest(r.f.db);
    pass(r, AT + HOUR);
    expect(row(r, id)).toMatchObject({ state: 'received', nudges: 1, followUpReason: 'not-routed', followUpAt: AT + 2 * HOUR });
    pass(r, AT + 2 * HOUR);
    expect(row(r, id)).toMatchObject({ state: 'received', nudges: 2, followUpReason: 'not-routed' });
    pass(r, AT + 3 * HOUR);
    expect(row(r, id)).toMatchObject({ state: 'needs-you', followUpAt: null });
    expect(lastMove(r, id)).toMatchObject({ reason: 'two-silent-nudges', fromState: 'received' });
  });

  it('F6: a request routed after two not-routed follow-ups starts at nudges 0 and gets a no-ack follow-up before any needs-you', () => {
    const r = rig();
    const id = insertRequest(r.f.db);
    pass(r, AT + HOUR);
    pass(r, AT + 2 * HOUR);
    expect(row(r, id).nudges).toBe(2);
    const routedAt = AT + 2 * HOUR + 10 * MIN;
    moveRequest(r.f.db, id, 'route', { at: routedAt });
    pass(r, routedAt + HOUR);
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 1, followUpReason: 'no-ack', movedAt: routedAt });
  });

  it('F6: a request the operator answered from needs-you and the Overlord routed elsewhere starts a new streak', () => {
    const r = rig();
    const id = insertRequest(r.f.db);
    pass(r, AT + HOUR);
    pass(r, AT + 2 * HOUR);
    const at = AT + 2 * HOUR + 10 * MIN;
    moveRequest(r.f.db, id, 'escalate', { reason: 'needs-start', at });
    moveRequest(r.f.db, id, 'answer-recorded', { at: at + 1000 });
    moveRequest(r.f.db, id, 'route-elsewhere', { at: at + 2000 });
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 2 });
    pass(r, at + 2000 + HOUR);
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 1, followUpReason: 'no-ack' });
  });

  it('F6: a request the operator handed back starts a new streak', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    pass(r, D1);
    pass(r, D1 + HOUR);
    expect(row(r, id).nudges).toBe(2);
    const at = D1 + HOUR + 10 * MIN;
    moveRequest(r.f.db, id, 'take', { reason: 'operator-took-it', at });
    moveRequest(r.f.db, id, 'hand-back-routed', { at: at + 1000 });
    pass(r, at + 1000 + HOUR);
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 1, followUpReason: 'no-ack', followedUpAt: at + 1000 + HOUR });
  });
});

describe('the rung (FU7, F13)', () => {
  it.each(['chat', 'off'] as const)('at %s a due request moves to needs-you with due-unarmed, and no follow-up is recorded', (value) => {
    const r = rig();
    r.rung = { kind: 'measured', value };
    const id = routedRequest(r.f.db);
    pass(r, D1);
    expect(row(r, id)).toMatchObject({ state: 'needs-you', followUpAt: null, nudges: 0, followedUpAt: null });
    expect(lastMove(r, id).reason).toBe('due-unarmed');
  });

  it('at advise a due request gets its follow-up', () => {
    const r = rig();
    r.rung = { kind: 'measured', value: 'advise' };
    const id = routedRequest(r.f.db);
    pass(r, D1);
    expect(row(r, id)).toMatchObject({ state: 'routed', nudges: 1 });
  });

  it('an unreadable ladder holds the request with its clock kept and its stamp set, and never moves it before 30 passes', () => {
    const r = rig();
    r.rung = { kind: 'unmeasured', why: 'locked' };
    const id = routedRequest(r.f.db);
    const before = row(r, id);
    for (let k = 0; k < FOLLOW_UP_RUNG_HOLD_PASSES; k++) pass(r, D1 + k * MIN);
    expect(row(r, id)).toMatchObject({ state: 'routed', followUpAt: D1, rungUnmeasuredSince: D1, nudges: 0, followedUpAt: null, revision: before.revision });
    pass(r, D1 + FOLLOW_UP_RUNG_HOLD_PASSES * MIN);
    expect(row(r, id)).toMatchObject({ state: 'needs-you', followUpAt: null, rungUnmeasuredSince: D1 });
    expect(lastMove(r, id).reason).toBe('due-unarmed');
  });

  it('a measured pass clears the stamp: a follow-up that is due clears it as it writes', () => {
    const r = rig();
    r.rung = { kind: 'unmeasured', why: 'locked' };
    const id = routedRequest(r.f.db);
    pass(r, D1);
    expect(row(r, id).rungUnmeasuredSince).toBe(D1);
    r.rung = { kind: 'measured', value: 'full' };
    pass(r, D1 + MIN);
    expect(row(r, id)).toMatchObject({ rungUnmeasuredSince: null, nudges: 1, state: 'routed' });
  });

  it('a measured pass clears the stamp when nothing is due either', () => {
    const r = rig();
    r.rung = { kind: 'unmeasured', why: 'locked' };
    const id = routedRequest(r.f.db);
    const run = openRunFor(r.f, id, AT + 100);
    pass(r, D1);
    expect(row(r, id).rungUnmeasuredSince).toBe(D1);
    runEvent(r.f.db, run, D1 + MIN / 2, 'coordinator');
    r.rung = { kind: 'measured', value: 'full' };
    pass(r, D1 + MIN);
    expect(row(r, id)).toMatchObject({ rungUnmeasuredSince: null, nudges: 0, followUpAt: D1 + MIN / 2 + HOUR });
  });

  it('F4: parked on an unreadable ladder, moved back out: the movement clears the stamp, and a new hold counts from its own pass', () => {
    const r = rig();
    r.rung = { kind: 'unmeasured', why: 'locked' };
    const id = routedRequest(r.f.db);
    for (let k = 0; k <= FOLLOW_UP_RUNG_HOLD_PASSES; k++) pass(r, D1 + k * MIN);
    expect(row(r, id)).toMatchObject({ state: 'needs-you', rungUnmeasuredSince: D1 });   // parked: the stamp stays while it sits
    const out = D1 + FOLLOW_UP_RUNG_HOLD_PASSES * MIN + 10 * MIN;
    moveRequest(r.f.db, id, 'answer-recorded', { at: out });
    moveRequest(r.f.db, id, 'route-elsewhere', { at: out + 1000 });
    expect(row(r, id)).toMatchObject({ state: 'routed', rungUnmeasuredSince: D1 });
    pass(r, out + 1000 + MIN);                       // the ladder is still unreadable; nothing is due; the movement is seen
    expect(row(r, id)).toMatchObject({ state: 'routed', rungUnmeasuredSince: null, movedAt: out + 1000 });
    const due = out + 1000 + HOUR;
    pass(r, due);                                    // due again on an unreadable ladder: held, stamped now, not parked at once
    expect(row(r, id)).toMatchObject({ state: 'routed', rungUnmeasuredSince: due, nudges: 0 });
  });
});

describe('a refused or stale write is that request\'s alone', () => {
  it('a row a door moved between the read and the write is left for the next pass, and the next request is still served', () => {
    const r = rig();
    const first = routedRequest(r.f.db);
    const second = routedRequest(r.f.db, AT + 5);
    const real = r.port.read.openRequests;
    r.port.read.openRequests = () => {
      const rows = real();
      r.f.db.prepare('UPDATE overlord_requests SET revision = revision + 1 WHERE id = ?').run(first);
      return rows;
    };
    pass(r, D1 + 5);
    expect(row(r, first)).toMatchObject({ nudges: 0, followedUpAt: null });
    expect(row(r, second)).toMatchObject({ nudges: 1, followUpReason: 'no-ack' });
    expect(r.lines).toEqual([`ccrc-server: follow-up of request ${first} not recorded (moved)`]);
    r.port.read.openRequests = real;
    pass(r, D1 + 6);
    expect(row(r, first).nudges).toBe(1);
  });

  it('a needs-you move on a stale revision is refused with its word, and a thrown row is logged and does not stop the pass', () => {
    const r = rig();
    r.rung = { kind: 'measured', value: 'chat' };
    const first = routedRequest(r.f.db);
    const second = routedRequest(r.f.db, AT + 5);
    const real = r.port.read.openRequests;
    r.port.read.openRequests = () => {
      const rows = real();
      r.f.db.prepare('UPDATE overlord_requests SET revision = revision + 1 WHERE id = ?').run(first);
      return rows;
    };
    pass(r, D1 + 5);
    expect(row(r, first).state).toBe('routed');
    expect(row(r, second).state).toBe('needs-you');
    expect(r.lines).toEqual([`ccrc-server: follow-up of request ${first} not moved (stale-revision)`]);
    const lines: string[] = [];
    const third = routedRequest(r.f.db, AT + 9);
    r.port.read.openRequests = () => real().filter((x) => x.id === third || x.id === first);
    runFollowUpPass({ port: { ...r.port, db: new Proxy(r.f.db, { get: (t, k) => { if (k === 'prepare') throw new Error('boom'); const v = Reflect.get(t, k) as unknown; return typeof v === 'function' ? v.bind(t) : v; } }) },
      live: r.live, laneCadenceMs: MIN, now: D1 + 20, warn: (l) => lines.push(l) });
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => /^ccrc-server: follow-up of request \d+ failed and was left for the next pass$/.test(l))).toBe(true);
  });
});

describe('the boot pass (FU9)', () => {
  it('re-times only the rows due at the boot, ordered by time then id and spread by the step, and leaves nudges alone', () => {
    const r = rig();
    const a = routedRequest(r.f.db);
    const b = routedRequest(r.f.db, AT + 100);
    const later = routedRequest(r.f.db, AT + 10 * HOUR);
    r.f.db.prepare('UPDATE overlord_requests SET nudges = 1 WHERE id = ?').run(a);
    const bootAt = AT + 2 * HOUR;
    const laterClock = row(r, later).followUpAt;
    runFollowUpBootPass({ port: r.port, bootAt, warn: (l) => r.lines.push(l) });
    expect(row(r, a)).toMatchObject({ followUpAt: bootAt + FOLLOW_UP_BOOT_GRACE_MS, nudges: 1, followedUpAt: null, revision: 1 });
    expect(row(r, b)).toMatchObject({ followUpAt: bootAt + FOLLOW_UP_BOOT_GRACE_MS + FOLLOW_UP_BOOT_STEP_MS, nudges: 0 });
    expect(row(r, later).followUpAt).toBe(laterClock);
    expect(r.lines).toEqual([]);
  });

  it('a second boot pass at the same time finds each row re-timed past the boot and writes nothing', () => {
    const r = rig();
    routedRequest(r.f.db);
    runFollowUpBootPass({ port: r.port, bootAt: AT + 2 * HOUR, warn: (l) => r.lines.push(l) });
    const once = snapshot(r);
    runFollowUpBootPass({ port: r.port, bootAt: AT + 2 * HOUR, warn: (l) => r.lines.push(l) });
    expect(snapshot(r)).toBe(once);
  });

  it('F5: the runner marks the boot done only after its pass returns: a boot read that throws once is run again on the next tick', () => {
    const r = rig();
    const id = routedRequest(r.f.db);
    const now = D1 + 2 * HOUR;                       // the row is long overdue
    let fail = 1;
    const read = { ...r.port.read, openRequests: () => { if (fail-- > 0) throw new Error('the read failed'); return r.port.read.openRequests(); } };
    const port: FollowUpLanePort = { ...r.port, read };
    const run = followUpRunner();
    const input = { port, live: r.live, laneCadenceMs: MIN, now, warn: (l: string) => r.lines.push(l) };
    expect(() => run(input)).toThrow('the read failed');
    expect(row(r, id)).toMatchObject({ followUpAt: D1, nudges: 0 });   // nothing ran: no pass before the boot
    run(input);
    // The boot spread ran on the next tick, so the overdue row got its grace instead of a follow-up at once.
    expect(row(r, id)).toMatchObject({ followUpAt: now + FOLLOW_UP_BOOT_GRACE_MS, nudges: 0, followedUpAt: null });
    run({ ...input, now: now + MIN });               // the boot is not run twice: a pass only, the row not yet due
    expect(row(r, id)).toMatchObject({ followUpAt: now + FOLLOW_UP_BOOT_GRACE_MS, nudges: 0 });
  });
});

describe('the watcher\'s wiring (the quiz lane\'s model)', () => {
  const NOW = D1 + 5 * MIN;
  const watcher = (deps: Record<string, unknown>): FleetWatcher =>
    quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(mkTmp('ccrc-follow-up-w-')), ...deps, time: fakeTime({ wallMs: NOW }).ports }) as never, new Bus(), 2000));

  /** A watcher over one routed request whose programme has an open run, so its coordinator (`lane-a`, the run's claimant) is asked
   *  of the live port. The watcher's CURRENT listing says `current`; the fleet it keeps from an older tick says `alive`, so a
   *  wiring that read the kept fleet, no listing or a constant would answer otherwise (review 4334 F2). */
  const listedWatcher = (current: Presence): { r: Rig; id: number; w: FleetWatcher } => {
    const r = rig();
    const id = routedRequest(r.f.db);
    openRunFor(r.f, id, AT + 100);
    r.f.db.prepare('UPDATE overlord_requests SET followUpAt = ? WHERE id = ?').run(NOW - 1, id);
    const w = watcher({ coord: r.f.coord, followUps: r.port });
    const session = (presence: Presence) => ({ id: 'lane-a', presence, lifecycle: null, unmeasured: [] }) as never;
    (w as unknown as { lastFleet: unknown[] }).lastFleet = [session('alive')];
    vi.spyOn(w, 'currentFleetListing').mockReturnValue({ sessions: [session(current)], listedAt: NOW });
    return { r, id, w };
  };
  const dueAgain = async ({ r, id, w }: { r: Rig; id: number; w: FleetWatcher }): Promise<void> => {
    r.f.db.prepare('UPDATE overlord_requests SET followUpAt = ? WHERE id = ?').run(NOW - 1, id);
    w.kick('followUps');   // the row's cadence is a minute on the monotonic clock, and the fake one stands still
    await w.sweepFollowUps();
  };

  it('sweepFollowUps runs the boot pass once, then the pass, on the wall clock read once; with no port it does nothing', async () => {
    const x = listedWatcher('dead');
    const { r, id, w } = x;
    await w.sweepFollowUps();
    // The boot pass re-timed the due row past the boot, and the pass that followed found it not yet due.
    expect(row(r, id)).toMatchObject({ followUpAt: NOW + FOLLOW_UP_BOOT_GRACE_MS, nudges: 0 });
    await dueAgain(x);
    // No second boot pass: the row, due again, got its follow-up. Its coordinator is dead in the current listing the watcher
    // holds, so the reason is coordinator-dead: no listing, the kept fleet (alive) or an alive constant would read no-ack.
    expect(row(r, id)).toMatchObject({ nudges: 1, followedUpAt: NOW, followUpReason: 'coordinator-dead' });
    const none = rig();
    const other = routedRequest(none.f.db);
    none.f.db.prepare('UPDATE overlord_requests SET followUpAt = ? WHERE id = ?').run(NOW - 1, other);
    await watcher({ coord: none.f.coord }).sweepFollowUps();
    expect(row(none, other)).toMatchObject({ followUpAt: NOW - 1, nudges: 0 });
  });

  it('the lane reads the coordinator from the current listing the watcher holds: alive there reads no-ack, never a constant dead', async () => {
    const x = listedWatcher('alive');
    await x.w.sweepFollowUps();
    await dueAgain(x);
    expect(row(x.r, x.id)).toMatchObject({ nudges: 1, followedUpAt: NOW, followUpReason: 'no-ack' });
  });

  it('tick() dispatches the follow-up lane', async () => {
    const r = rig();
    const home = mkTmp('ccrc-follow-up-tick-');
    seedRoster(home);
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
    const w = quietAtTestEnd(new FleetWatcher({ ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord: r.f.coord, followUps: r.port } as never, new Bus(), 10_000));
    const spy = vi.spyOn(w, 'sweepFollowUps').mockResolvedValue(undefined);
    await w.tick();
    await w.tick();
    expect(spy).toHaveBeenCalled();
  });

  it('the composition root builds deps.followUps through followUpLanePortOf', () => {
    const writes = nameWrites(parsedFile('server/src/index.ts')).filter((w) => w.name === 'deps' && w.member === 'followUps');
    expect(writes).toHaveLength(1);
    expect(writes[0]!.value.startsWith('followUpLanePortOf({ coord, ladder:')).toBe(true);
  });
});
