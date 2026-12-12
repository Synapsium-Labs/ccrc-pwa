// Overlord W1a, the renewal act (Task 4): the generations lane, armed live, renews a coordinator through the `SessionHost`
// port and goes back, retries or degrades within each state's deadline; in shadow it records each step and sends nothing.
// A real coord.db, the fake time ports, a fake registry and a fake port; nothing here reaches the fleet.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, genViewOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import {
  generationsPass, type EmptyTries, type GenReadings, type GenerationsDeps, type PlannedAct, type RegistryFacts,
} from '../src/continuity/generationsLane.js';
import { runOverlordAttempt, runRenewalActs, type OverlordAttemptPort, type RenewalActsDeps } from '../src/continuity/renewalActs.js';
import { renewalActsOf } from '../src/continuity/renewalWiring.js';
import {
  OVERLORD_HANDOVER_BODY, OVERLORD_SPOT_PROBE_BODY, RENEWAL_HANDOVER_BODY, RENEWAL_HANDOVER_SUBJECT, SPOT_PROBE_BODY, SPOT_PROBE_SUBJECT,
  isDegradedRenewalItem, renewalItemPrefix, renewalItemStanding,
} from '../src/continuity/renewalFeed.js';
import { OVERLORD_ITEM_PROGRAMME } from '../../shared/overlord-sequence.js';
import type { DeliverResult, ReceiptRead, RenewalPrompt, RenewResult, SessionHost } from '../src/continuity/sessionHost.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { UsageRead } from '../src/usage.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import type { AttemptAction } from '../../shared/overlord-designation.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { CARDED_NUDGE_AT_MS, HOLD_OFF_MS, LEAST_AGE_MS, RENEWAL_BUDGET_S, RENEWAL_LANE_PERIOD_MS, STATE_DEADLINE_S } from '../../shared/continuity.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const PERIOD = 30_000;

const usage = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
const FREE: DrainRead = { held: false };
const HELD: DrainRead = { held: true, reason: 'live-word' };
/** A coordinator past its hard cap (260k of a 1M window), drained or not. */
const hardCap = (drain: DrainRead = FREE): GenReadings => ({
  usage: usage(260_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain,
});

const SNAPSHOT_FACTS: CardFacts = {
  sessionId: COORD, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 41, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true },
  itemsRaised: { kind: 'read', value: [{ id: 7, programme: 'prog-a', kind: 'decide', state: 'open', neededBy: 'soon', at: 1, text: 'i',
    everTicked: false, held: false }] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
};

/** The fake port: `renew` answers from a script (default `started`), and a `started` lands the fresh conversation's start
 *  report unless told not to; the receipt reads the store's starts as the adapter does. */
class FakeHost implements SessionHost {
  readonly renews: string[] = [];
  readonly delivered: string[] = [];
  answers: RenewResult[] = [];
  landStart = true;
  constructor(private readonly f: { s: CoordStore; start: (source: string, uuid: string) => number; nextUuid: () => string }) {}
  async renew(id: string, n: number): Promise<RenewResult> {
    this.renews.push(`${id} n=${n}`);
    const a = this.answers.shift() ?? { kind: 'started' };
    if (a.kind === 'started' && this.landStart) this.f.start('startup', this.f.nextUuid());
    return a;
  }
  async deliver(id: string, prompt: RenewalPrompt): Promise<DeliverResult> { this.delivered.push(`${id}: ${prompt}`); return { kind: 'sent' }; }
  async contextUsage(): Promise<never> { throw new Error('not read in W1a'); }
  async receipt(id: string, since: number): Promise<ReceiptRead> {
    const r = this.f.s.startsOf(id, 50);
    if (!r.ok) return { kind: 'unreadable', detail: r.detail };
    // As the adapter reads it: a fresh conversation's own start, under a uuid other than the one the renewal ended (F2).
    const ended = r.rows.find((s) => s.id === since)?.uuid ?? null;
    const hit = r.rows.find((s) => s.id > since && s.source === 'startup' && s.uuid !== ended);
    return hit === undefined ? { kind: 'none' } : { kind: 'started', startId: hit.id, uuid: hit.uuid };
  }
}

interface Fx {
  s: CoordStore; t: FakeTime; logs: string[]; mails: string[]; registry: RegistryFacts[]; host: FakeHost;
  pass(readings?: (g: GenRow) => GenReadings | undefined, canRenew?: boolean): ReturnType<typeof generationsPass>;
  /** One pass, then (live) its acts. */
  cycle(readings?: (g: GenRow) => GenReadings | undefined, canRenew?: boolean): Promise<ReturnType<typeof generationsPass>>;
  act(planned: readonly PlannedAct[]): ReturnType<typeof runRenewalActs>;
  /** The server restarts: the acts' memo, which is this process's alone, is lost (wave 352). */
  restart(): void;
  start(source: string, uuid: string): number;
  gen(): GenRow;
}

function fx(live = true, decide?: GenerationsDeps['decide']): Fx {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-renew-'), '.ccrc', 'coord.db')));
  s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'P', 1, 'active')");
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(COORD);
  if (live) s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const logs: string[] = []; const mails: string[] = [];
  const registry: RegistryFacts[] = [{ id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' } }];
  let n = 0;
  const uuids = [U2, U3, '44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555'];
  const start = (source: string, uuid: string): number => {
    n += 1;
    const r = s.insertStart({ sessionId: COORD, reportId: `r-${n}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1',
      reportedAt: t.ports.clock.wall(), receivedAt: t.ports.clock.wall() });
    if (!r.ok) throw new Error('start not recorded');
    registry[0] = { ...registry[0]!, uuid };
    return r.id;
  };
  const host = new FakeHost({ s, start, nextUuid: () => uuids.shift()! });
  const memo = new Set<number>(); const empties: EmptyTries = new Map();
  const deps: GenerationsDeps = { coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l), retried: memo, emptyTries: empties,
    ...(decide === undefined ? {} : { decide }) };
  const actsMemo = new Set<string>();
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass = (readings: (g: GenRow) => GenReadings | undefined = () => undefined, canRenew = true) => {
    const m = new Map<number, GenReadings>();
    for (const g of liveRows()) { const r = readings(g); if (r !== undefined) m.set(g.id, r); }
    return generationsPass(deps, { registry, readings: m, listedAt: t.ports.clock.wall() + 1, canRenew });
  };
  const act = (planned: readonly PlannedAct[]) => runRenewalActs({
    coord: s, host, now: () => t.ports.clock.wall(), log: (l) => logs.push(l), memo: actsMemo,
    mail: (toId, subject, body) => { mails.push(`${toId} ${subject}: ${body}`); return true; },
  }, planned);
  return {
    s, t, logs, mails, registry, host, pass, start, act, gen: () => liveRows()[0]!, restart: () => actsMemo.clear(),
    cycle: async (readings, canRenew) => { const r = pass(readings, canRenew); if (r.live) await act(r.planned); return r; },
  };
}

/** A live coordinator at rest and proven: its first start minted, then stepped to `active` as a proven generation. */
async function atRest(live = true, decide?: GenerationsDeps['decide']): Promise<Fx> {
  const f = fx(live, decide);
  f.start('startup', U1);
  f.pass();
  const g = f.gen();
  if (!f.s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, live, f.t.ports.clock.wall()).changed) throw new Error('not stepped');
  f.t.advance(PERIOD);
  return f;
}
const state = (f: Fx): { state: string; shadowState: string | null } => { const g = f.gen(); return { state: g.state, shadowState: g.shadowState }; };

let snaps = 0;
/** Serve the card and record a full read of it by the session's current conversation. */
function readCard(f: Fx, at = f.t.ports.clock.wall(), facts: CardFacts = SNAPSHOT_FACTS): void {
  snaps += 1;
  const id = `snap-r${snaps}`; const hash = `${'c'.repeat(60)}${String(1000 + snaps)}`;
  if (!f.s.insertSnapshot({ id, sessionId: COORD, at, facts: snapshotFactsJson(facts), hash }).ok) throw new Error('snapshot');
  if (!f.s.insertCardRead({ sessionId: COORD, uuid: f.registry[0]!.uuid!, snapshotId: id, hash, pages: 1, at }).ok) throw new Error('read');
}
/** Answer the open round with every question graded `grade`. */
function answer(f: Fx, grade: 'pass' | 'fail'): void {
  const open = f.s.openProbeRound(COORD);
  if (!open.ok || open.rows.length === 0) throw new Error('no open round');
  const w = f.s.answerRound(open.rows[0]!.roundId, COORD, open.rows.map((r) => ({ qid: r.qid, answer: 'x', grade })), 'unmeasured', f.t.ports.clock.wall());
  if (!w.ok) throw new Error(w.kind);
}

describe('the renewal act, live (Task 4)', () => {
  it('a hard trigger on an idle coordinator: draining, clearing, one renew, carded with the first prompt, probing, active', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap());
    expect(state(f)).toEqual({ state: 'draining', shadowState: null });
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.host.renews).toEqual([`${COORD} n=1`]);
    expect(f.gen()).toMatchObject({ state: 'clearing', hostEnded: true, attempts: 1 });
    f.t.advance(PERIOD);
    // The fresh conversation's start mints n=2 at carded, ending n=1 renewed, and its first prompt is delivered.
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
    expect(f.s.db.prepare("SELECT outcome FROM continuity_generations WHERE n = 1").get()).toEqual({ outcome: 'renewed' });
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
    readCard(f);
    f.t.advance(5_000);
    await f.cycle();
    expect(f.gen()).toMatchObject({ state: 'probing' });
    answer(f, 'pass');
    f.t.advance(5_000);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    expect(f.host.renews).toHaveLength(1);
    expect(f.mails).toEqual([]);   // a hard renewal asks no handover
  });

  it('a hard trigger waits while the Overlord renews (recorded overlord-first), and starts once it is active', async () => {
    const f = await atRest();
    // An Overlord generation in `draining`, as W1 will mint one.
    const st = f.s.insertStart({ sessionId: 'overlord', reportId: 'o-1', uuid: U3, source: 'startup', model: null, rowIncarnation: null,
      reportedAt: 1, receivedAt: 1 });
    if (!st.ok) throw new Error('start');
    f.s.db.prepare("INSERT INTO continuity_generations (identity, sessionId, role, term, n, state, walk, enteredAt, resumed, startId, "
      + "startReportedAt, observed, mintedObservedMs, proven) VALUES ('overlord', 'overlord', 'overlord', 1, 1, 'draining', 'live', ?, 0, ?, 1, ?, 0, 1)")
      .run(f.t.ports.clock.wall(), st.id, JSON.stringify({ ms: 0, mono: 0, proc: 'p1' }));
    const coordOnly = (g: GenRow): GenReadings | undefined => (g.identity === COORD ? hardCap() : undefined);
    const r = await f.cycle(coordOnly);
    expect(r.waits).toMatchObject({ 'overlord-first': 1 });
    expect(f.s.liveGenerations().ok && f.s.db.prepare('SELECT state FROM continuity_generations WHERE identity = ?').get(COORD)).toEqual({ state: 'active' });
    f.s.db.prepare("UPDATE continuity_generations SET state = 'active', walk = NULL, deadlineAt = NULL WHERE identity = 'overlord'").run();
    f.t.advance(PERIOD);
    await f.cycle(coordOnly);
    expect(f.s.db.prepare('SELECT state FROM continuity_generations WHERE identity = ?').get(COORD)).toEqual({ state: 'draining' });
  });

  it('the lane\'s real gather: a soft trigger of a coordinator with no operator mark starts (the hand-offs piece: no mark is no activity)', async () => {
    const f = await atRest();
    const g = f.gen();
    // Past the least age, on the observed clock.
    f.s.db.prepare('UPDATE continuity_generations SET mintedObservedMs = ? WHERE id = ?').run(-LEAST_AGE_MS, g.id);
    // A soft due, stored as THREE would store one. The gather reads the coordinator's `operator-at-programme` mark: prog-a has
    // none, a measured "no activity", which opens the break, so the unmeasured wait the renewal act left is gone.
    const soft: GenReadings = { usage: usage(10_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
      behind: { kind: 'measured', value: true }, drain: FREE };
    const r = await f.cycle(() => soft);
    expect(r.waits).toEqual({});
    expect(state(f)).toEqual({ state: 'draining', shadowState: null });
    expect(g.id).toBe(f.gen().id);
  });

  it('the lane\'s real gather: a soft trigger waits no-break while prog-a\'s operator mark is young (the hand-offs piece)', async () => {
    const f = await atRest();
    const g = f.gen();
    f.s.db.prepare('UPDATE continuity_generations SET mintedObservedMs = ? WHERE id = ?').run(-LEAST_AGE_MS, g.id);
    expect(f.s.putOperatorMark('prog-a', f.t.ports.clock.wall())).toEqual({ ok: true });
    const soft: GenReadings = { usage: usage(10_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
      behind: { kind: 'measured', value: true }, drain: FREE };
    const r = await f.cycle(() => soft);
    expect(f.gen().dueClass).toBe('soft');
    expect(r.waits).toMatchObject({ 'no-break': 1 });
    expect(state(f)).toEqual({ state: 'active', shadowState: null });
  });

  it('renew refused (exit 3): a proven generation goes back to active with a hold-off, and no retry is made', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'active' });
    expect(f.gen().holdOffUntilObservedMs).toBe(f.gen().observed.ms + HOLD_OFF_MS);
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap(HELD));
    expect(f.host.renews).toHaveLength(1);
  });

  it('a hard trigger waits out the hold-off after ccd refused: no drain loop holds its mail (review 2149 F1)', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'refused', reason: 'attached' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'active', dueClass: 'hard' });
    // The hard trigger still stands, the session drains at once, and the hold-off holds it: no pass drains it again.
    for (let i = 0; i < 6; i += 1) {
      f.t.advance(PERIOD);
      const r = await f.cycle(() => hardCap());
      expect(r.waits, `pass ${i}`).toMatchObject({ 'hold-off': 1 });
      expect(state(f), `pass ${i}`).toEqual({ state: 'active', shadowState: null });
    }
    expect(f.host.renews).toHaveLength(1);
    expect(f.logs.some((l) => /due renewals that waited this pass: 1 hold-off/.test(l))).toBe(true);
  });

  it('an unproven generation ccd refused degrades with one item and the hold-off, so its hard trigger waits too (review 2149 F1)', async () => {
    const f = await atRest();
    const g = f.gen();
    f.s.db.prepare('UPDATE continuity_generations SET proven = 0 WHERE id = ?').run(g.id);
    f.host.answers = [{ kind: 'refused', reason: 'attached' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    expect(f.gen().holdOffUntilObservedMs).toBe(f.gen().observed.ms + HOLD_OFF_MS);
    for (let i = 0; i < 4; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap()); }
    expect(f.gen().state).toBe('degraded');
    expect(f.host.renews).toHaveLength(1);
    expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toHaveLength(1);
  });

  it('a generation that went back to active renews again: its second renewal makes its own call (slug renew-calls-keyed-by-episode)', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ n: 1, state: 'active' });
    expect(f.host.renews).toHaveLength(1);
    // The hard trigger still stands: once its hold-off has run out (review 2149 F1), a second renewal of the same generation
    // drains, clears and calls again, try 1 of its own episode, and its start mints n=2.
    f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(f.gen().id);
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.host.renews).toEqual([`${COORD} n=1`, `${COORD} n=1`]);
    f.t.advance(PERIOD);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
  });

  it('renew unreachable, then the start is reported: the receipt ends the retry, so no second renew', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'unreachable', detail: 'link down' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'clearing', attempts: 2, hostEnded: true });
    // The next pass owes try 2; the session did start after all, and its report lands after that pass read the starts
    // but before its acts run: the receipt's second half ends the retry (Review Focus 1).
    f.t.advance(PERIOD);
    const owed = f.pass();
    expect(owed.planned.map((p) => p.act)).toEqual([{ kind: 'renew', try: 2 }]);
    f.start('startup', U2);
    await f.act(owed.planned);
    expect(f.host.renews).toHaveLength(1);
    f.t.advance(PERIOD);
    await f.cycle();
    expect(f.host.renews).toHaveLength(1);
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
  });

  it('wake-unrestored until the clearing deadline: retried within it, then degraded with one item', async () => {
    const f = await atRest();
    f.host.answers = Array.from({ length: 10 }, () => ({ kind: 'wake-unrestored' }) as RenewResult);
    await f.cycle(() => hardCap());
    // Until the first step into `degraded` (a hard trigger that still stands would start a new walk from there).
    for (let i = 0; i < 8 && f.gen().state !== 'degraded'; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap()); }
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    expect(f.host.renews.length).toBeGreaterThan(1);
    expect(f.host.renews.length).toBeLessThanOrEqual(Math.ceil(STATE_DEADLINE_S.clearing * 1000 / PERIOD) + 1);
    const items = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open;
    expect(items.map((i) => i.title)).toEqual([expect.stringMatching(/^Renewal of lane-a-project-a \(generation 1\) degraded: /)]);
    expect(items[0]!.why).toMatch(/no conversation running/);
    // The ask list (overlord wave 320, D-9315): an item with no action names its class; whether the session works is O5.
    expect(items[0]!.operatorClass).toBe('O5');
  });

  it('wake-failed is terminal: degraded at once with no retry, and the item says the session sleeps (review 2149 F5)', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'wake-failed' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    for (let i = 0; i < 4; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap(HELD)); }
    expect(f.host.renews).toHaveLength(1);
    const items = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open;
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toMatch(/could not wake/);
    expect(items[0]!.why).toMatch(/back to sleep/);
  });

  it('exit 6 goes back to active and raises its own item: the unit was stopped and the marker written (review 2149 F4)', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'kill-failed' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'active', proven: true });
    const items = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open;
    expect(items.map((i) => i.title)).toEqual([expect.stringMatching(/^Renewal of lane-a-project-a \(generation 1\) stopped its unit: /)]);
    expect(items[0]!.why).toMatch(/hibernated marker/);
  });

  it('exit 7 then a resume of the old conversation: never renewed; the retry is not blocked (review 2149 F2)', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'unproven' }, { kind: 'unproven' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ n: 1, state: 'clearing', hostEnded: true, attempts: 2 });
    // ccd put the old uuid back; the receipt does not read the put-back as the renewal's start.
    f.t.advance(PERIOD);
    const owed = f.pass();
    expect(owed.planned.map((p) => p.act)).toEqual([{ kind: 'renew', try: 2 }]);
    f.start('resume', U1);
    await f.act(owed.planned);
    expect(f.host.renews).toHaveLength(2);
    // The resume still mints, as every start does, but it is not the renewal's: no `renewed`. Its `carded` generation is sent to
    // its card at the mint all the same (wave 356, cause A: without it, only the re-nudge came, and it degraded).
    f.t.advance(PERIOD);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
    expect(f.s.db.prepare('SELECT outcome FROM continuity_generations WHERE n = 1').get()).not.toEqual({ outcome: 'renewed' });
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
  });

  it('a try claimed and never answered reads as after the first half at the clearing deadline: degraded, not back (review 2149 F6)', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    // The pass plans the renew; the process dies after claiming it and before the answer is written.
    const r = f.pass(() => hardCap());
    expect(r.planned.map((p) => p.act)).toEqual([{ kind: 'renew', try: 1 }]);
    const g = f.gen();
    expect(f.s.claimRenewCall({ generationId: g.id, episode: g.enteredAt, try: 1 }, f.t.ports.clock.wall())).toEqual({ ok: true, claimed: true });
    f.t.advance(g.deadlineAt! - f.t.ports.clock.wall());
    await f.cycle(() => hardCap(HELD));
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
  });

  it('a live walk whose row is switched off goes back at once and its mail is released (review 2149 F13)', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap(HELD));
    expect(f.gen()).toMatchObject({ state: 'draining', walk: 'live' });
    f.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap(HELD));
    expect(f.gen()).toMatchObject({ state: 'active', walk: null, proven: true });
    expect(f.logs.some((l) => /draining -> active on disarmed/.test(l))).toBe(true);
  });

  it('a coordinator whose programme closed is re-read at the permit and never renewed (review 2149 F12)', async () => {
    const f = await atRest();
    f.s.db.prepare("UPDATE runs SET state = 'done'").run();
    const r = await f.cycle(() => hardCap());
    expect(r.waits).toMatchObject({ 'role-changed': 1 });
    expect(state(f)).toEqual({ state: 'active', shadowState: null });
  });

  it('a degraded generation whose item raise threw raises it on a later pass, and only once (review 2149 F3)', async () => {
    const f = await atRest();
    const raise = f.s.raiseItem.bind(f.s);
    let throws = 1;
    f.s.raiseItem = ((...a: Parameters<typeof raise>) => { if (throws > 0) { throws -= 1; throw new Error('ledger busy'); } return raise(...a); }) as typeof raise;
    f.host.answers = [{ kind: 'wake-failed' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('degraded');
    expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toEqual([]);
    for (let i = 0; i < 3; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap(HELD)); }
    expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toHaveLength(1);
  });

  it('no hibernate-fresh: nothing is sent and the wait is recorded capability-missing', async () => {
    const f = await atRest();
    const r = await f.cycle(() => hardCap(), false);
    expect(r.waits).toMatchObject({ 'capability-missing': 1 });
    expect(state(f)).toEqual({ state: 'active', shadowState: null });
    expect(f.host.renews).toEqual([]);
  });

  it('a card read made before the carded deadline and first seen after it moves to probing, not degraded (m6)', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle();
    const g = f.gen();
    expect(g.state).toBe('carded');
    readCard(f, g.deadlineAt! - 1);
    f.t.advance(g.deadlineAt! + 1_000 - f.t.ports.clock.wall());
    await f.cycle();
    expect(f.gen().state).toBe('probing');
  });

  it('the deadline is set once (ruling I2): carded re-nudges once at its nudge point, probing\'s second round keeps its deadline, active within the budget', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    const checkpointedAt = f.t.ports.clock.wall();
    f.t.advance(PERIOD);
    await f.cycle();
    const carded = f.gen();
    expect(carded.state).toBe('carded');
    f.t.advance(carded.enteredAt + CARDED_NUDGE_AT_MS - f.t.ports.clock.wall());
    await f.cycle();
    expect(f.gen()).toMatchObject({ state: 'carded', renudged: true, deadlineAt: carded.deadlineAt });
    expect(f.host.delivered).toHaveLength(2);
    f.t.advance(1_000);
    await f.cycle();
    expect(f.host.delivered).toHaveLength(2);
    readCard(f);
    f.t.advance(1_000);
    await f.cycle();
    const probing = f.gen();
    expect(probing.state).toBe('probing');
    answer(f, 'fail');
    f.t.advance(1_000);
    await f.cycle();
    expect(f.gen()).toMatchObject({ state: 'probing', probeRounds: 1, deadlineAt: probing.deadlineAt });
    readCard(f);
    f.t.advance(1_000);
    await f.cycle();
    answer(f, 'pass');
    f.t.advance(1_000);
    await f.cycle();
    expect(f.gen()).toMatchObject({ state: 'active', proven: true });
    expect(f.t.ports.clock.wall() - checkpointedAt).toBeLessThanOrEqual(RENEWAL_BUDGET_S * 1000);
  });

  it('a soft renewal checkpoints: the handover is asked by mail, and the checkpoint is sealed before the renew', async () => {
    const f = await atRest();
    const g = f.gen();
    // A soft due the permit lets start: the lane's gather reads the operator mark unmeasured, so this case drives the
    // walk from `checkpointed` the way a permitted soft due reaches it.
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    expect(f.mails).toEqual([expect.stringContaining(`${COORD} ${RENEWAL_HANDOVER_SUBJECT}: `)]);
    expect(f.mails[0]).toContain('ccrc-api note handover');
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000);
    await f.cycle();
    expect(f.gen().state).toBe('clearing');
    f.t.advance(PERIOD);
    await f.cycle();
    expect(f.host.renews).toHaveLength(1);
    const cp = f.s.db.prepare('SELECT generationId FROM continuity_checkpoints').all();
    expect(cp).toEqual([{ generationId: g.id }]);
  });

  it('wave 357, fix F: a walk that failed after its note was stored does not wedge the next walk: its note replaces the old one', async () => {
    const f = await atRest();
    const NOTE = { threads: [], cautions: [], tone: 'calm' };
    const g = f.gen();
    const soft = (): void => { f.s.stepGeneration(f.gen().id, genExpectOf(f.gen()), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall()); };
    // The first walk: checkpointed, the note stored (fresh), the walk moves on, and the renew is refused: back to active.
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    soft();
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(5_000);
    expect(f.s.putHandover({ generationId: g.id, note: { ...NOTE, tone: 'first' }, dropped: 0, at: f.t.ports.clock.wall(), since: f.gen().enteredAt }))
      .toMatchObject({ ok: true, fresh: true });
    // One cycle: the note feeds `handover`, the walk clears, and its renew is refused in the same cycle's acts.
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ n: 1, state: 'active' });
    expect(f.host.renews).toHaveLength(1);
    // The hold-off runs out; the second walk reaches checkpointed and its session writes its note again.
    f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(g.id);
    f.t.advance(PERIOD);
    soft();
    await f.cycle(() => hardCap());
    const second = f.gen();
    expect(second.state).toBe('checkpointed');
    f.t.advance(5_000);
    expect(f.s.putHandover({ generationId: g.id, note: { ...NOTE, tone: 'second' }, dropped: 0, at: f.t.ports.clock.wall(), since: second.enteredAt }))
      .toMatchObject({ ok: true, fresh: true });
    // A resend within the same walk keeps the first note of this walk.
    expect(f.s.putHandover({ generationId: g.id, note: { ...NOTE, tone: 'third' }, dropped: 0, at: f.t.ports.clock.wall() + 1, since: second.enteredAt }))
      .toMatchObject({ ok: true, fresh: false });
    const held = f.s.handoverOf(g.id);
    expect(held.ok && held.handover?.note.tone).toBe('second');
    // The next pass feeds `handover`: the walk leaves checkpointed at the note, not at its deadline, and renews.
    f.host.answers = [];
    f.t.advance(1_000);
    const r = f.pass(() => hardCap());
    expect(f.gen().state).toBe('clearing');
    await f.act(r.planned);
    expect(f.host.renews).toHaveLength(2);
    // The checkpoint the renew sealed carries this walk's note.
    const cp = f.s.db.prepare('SELECT handover FROM continuity_checkpoints WHERE generationId = ?').get(g.id) as { handover: string | null } | undefined;
    expect(cp?.handover ?? '').toContain('second');
  });

  it('wave 357, fix H: a note written mid-turn waits for the turn to end; the renew is not sent into the turn the ask started', async () => {
    const f = await atRest();
    const g = f.gen();
    // ccd's roll refuses a working session (`session-busy`, exit 3): the host answers so while the drain reads held.
    f.host.answers = [{ kind: 'refused', reason: 'busy' }];
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    // The handover ask wakes the session; it writes its note within the turn the ask started, which is still running.
    f.t.advance(30_000);
    expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone: 'mid-turn' }, dropped: 0, at: f.t.ports.clock.wall(),
      since: f.gen().enteredAt })).toMatchObject({ fresh: true });
    f.t.advance(1_000);
    const working = await f.cycle(() => hardCap(HELD));
    // Not fed while the turn runs: no renew is sent into it.
    expect(f.gen().state).toBe('checkpointed');
    expect(working.planned.filter((p) => p.act.kind === 'renew')).toEqual([]);
    expect(f.host.renews).toEqual([]);
    // The turn ends: the next pass takes the note, and the renew starts.
    f.host.answers = [];
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.host.renews).toHaveLength(1);
    expect(f.gen().n).toBe(1);
    expect(f.gen().state).not.toBe('active');
  });

  it('wave 357 fix round 1, F8c: fix H end to end through the gather, which reads the drain itself: held, the note waits; free, it is taken', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const f = await atRest();
    const g = f.gen();
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(30_000);
    expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone: 'gathered' }, dropped: 0, at: f.t.ports.clock.wall(),
      since: f.gen().enteredAt })).toMatchObject({ fresh: true });
    let drain: DrainRead = HELD;
    const gathered = () => gatherGenerationReadings(f.s, {
      usage: async () => usage(10_000, 1_000_000), eventsStamp: async () => ({ ok: false, reason: 'absent' }) as never,
      journalStamp: async () => ({ ok: false, reason: 'absent' }) as never, compactions: async () => ({ kind: 'absent' }) as never,
      turnMark: async () => ({ ok: false, reason: 'absent' }) as never, release: async () => ({ kind: 'none' }) as never,
      processStartedAt: async () => null, drainOf: async () => drain,
    }, new Map(), f.t.ports.clock.wall());
    f.t.advance(1_000);
    const held = await gathered();
    await f.cycle((x) => held.get(x.id));
    expect(f.gen().state).toBe('checkpointed');
    expect(f.host.renews).toEqual([]);
    drain = FREE;
    f.t.advance(PERIOD);
    const free = await gathered();
    await f.cycle((x) => free.get(x.id));
    expect(f.host.renews).toHaveLength(1);
  });

  it('wave 357 fix round 1, F2: a note written in this walk is sealed though the session never drained and the deadline beat came late', async () => {
    const f = await atRest();
    const g = f.gen();
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    const checkpointed = f.gen();
    expect(checkpointed.state).toBe('checkpointed');
    // The note comes 10 s into the walk; the session's turn never ends, so the note is never fed.
    f.t.advance(10_000);
    expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone: 'late beat' }, dropped: 0, at: f.t.ports.clock.wall(),
      since: checkpointed.enteredAt })).toMatchObject({ fresh: true });
    f.t.advance(1_000);
    await f.cycle(() => hardCap(HELD));
    expect(f.gen().state).toBe('checkpointed');
    // The deadline beat is judged 60 s late (a lane period and a held act): clearing is entered 240 s after checkpointed.
    f.t.advance(checkpointed.enteredAt + STATE_DEADLINE_S.checkpointed * 1000 + 60_000 - f.t.ports.clock.wall());
    await f.cycle(() => hardCap(HELD));
    expect(f.host.renews).toHaveLength(1);
    const cp = f.s.db.prepare('SELECT handover FROM continuity_checkpoints WHERE generationId = ?').get(g.id) as { handover: string | null } | undefined;
    expect(cp?.handover ?? '').toContain('late beat');
  });

  it('wave 358, departure 4\'s residual closed: an earlier walk that claimed no renew call leaves no episode, and a later walk with no note seals none', async () => {
    const f = await atRest();
    const g = f.gen();
    const soft = (): void => { f.s.stepGeneration(f.gen().id, genExpectOf(f.gen()), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall()); };
    // The first walk writes its note in checkpointed, then the row is switched off: the walk is disarmed and goes back to
    // active before any renew call is claimed.
    soft();
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(5_000);
    expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone: 'unclaimed walk' }, dropped: 0, at: f.t.ports.clock.wall(),
      since: f.gen().enteredAt })).toMatchObject({ fresh: true });
    f.s.setLaneArm(CONTINUITY_LANE, 'shadow', f.t.ports.clock.wall());
    f.t.advance(1_000);
    await f.cycle(() => hardCap(HELD));
    expect(f.gen().state).toBe('active');
    expect(f.s.renewEpisodeBefore(g.id, Number.MAX_SAFE_INTEGER)).toEqual({ ok: true, episode: null });
    // Live again, the hold-off out: the second walk writes no note and leaves checkpointed at its deadline.
    f.s.setLaneArm(CONTINUITY_LANE, 'live', f.t.ports.clock.wall());
    f.t.advance(HOLD_OFF_MS);
    f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(g.id);
    soft();
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000);
    await f.cycle(() => hardCap());
    expect(f.host.renews).toHaveLength(1);
    // Wave 357 sealed the earlier walk's note here (no earlier episode); the stored entry of this walk refuses it (wave 358).
    const cp = f.s.db.prepare('SELECT handover FROM continuity_checkpoints WHERE generationId = ?').get(g.id) as { handover: string | null } | undefined;
    expect(cp).toBeDefined();
    expect(cp!.handover ?? '').not.toContain('unclaimed walk');
  });

  // Wave 358 (ticket renewal-checkpointed-entry-column): the residual's two other shapes (review 5622 F1, call 4671), pinned at
  // wave 357's answer first (T1) and closed by the stored entry (T3): the later walk with no note seals none.
  /** One soft walk into `checkpointed`, live. */
  const enterCheckpointed = async (f: Fx): Promise<void> => {
    f.s.stepGeneration(f.gen().id, genExpectOf(f.gen()), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
  };
  /** The session writes its handover note 5 s into `checkpointed`. */
  const writeNote = (f: Fx, tone: string): number => {
    f.t.advance(5_000);
    const at = f.t.ports.clock.wall();
    expect(f.s.putHandover({ generationId: f.gen().id, note: { threads: [], cautions: [], tone }, dropped: 0, at,
      since: f.gen().enteredAt })).toMatchObject({ fresh: true });
    return at;
  };
  /** The hold-off runs out, as the cases above let it. */
  const holdOffOut = (f: Fx): void => {
    f.t.advance(HOLD_OFF_MS);
    f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(f.gen().id);
  };
  /** The row is switched off in `checkpointed`: the walk is disarmed and goes back to active before any renew call is claimed. */
  const disarmUnclaimed = async (f: Fx): Promise<void> => {
    f.s.setLaneArm(CONTINUITY_LANE, 'shadow', f.t.ports.clock.wall());
    f.t.advance(1_000);
    await f.cycle(() => hardCap(HELD));
    expect(f.gen().state).toBe('active');
    f.s.setLaneArm(CONTINUITY_LANE, 'live', f.t.ports.clock.wall());
    holdOffOut(f);
  };
  /** `checkpointed`'s deadline passes with no note fed: the walk enters clearing and claims its renew call. */
  const deadlineRenews = async (f: Fx): Promise<void> => {
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000);
    await f.cycle(() => hardCap());
  };
  const sealed = (f: Fx, id: number): string => {
    const cp = f.s.db.prepare('SELECT handover FROM continuity_checkpoints WHERE generationId = ?').get(id) as { handover: string | null } | undefined;
    expect(cp).toBeDefined();
    return cp!.handover ?? '';
  };

  it('wave 358, the residual closed: an unclaimed walk after an older claimed one leaves the earlier episode older than its note, and a later walk with no note seals none', async () => {
    const f = await atRest();
    const g = f.gen();
    // Walk A claims a renew call, which is refused: an episode is written, and the generation goes back to active.
    await enterCheckpointed(f);
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    await deadlineRenews(f);
    expect(f.gen().state).toBe('active');
    expect(f.host.renews).toHaveLength(1);
    const episodeA = f.s.renewEpisodeBefore(g.id, Number.MAX_SAFE_INTEGER);
    expect(episodeA).toMatchObject({ ok: true });
    holdOffOut(f);
    // Walk B writes its note and is disarmed before it claims anything: the newest episode is still walk A's.
    await enterCheckpointed(f);
    const noteAt = writeNote(f, 'unclaimed after a claimed walk');
    await disarmUnclaimed(f);
    expect(f.s.renewEpisodeBefore(g.id, Number.MAX_SAFE_INTEGER)).toEqual(episodeA);
    expect(episodeA.ok && episodeA.episode !== null && noteAt > episodeA.episode).toBe(true);
    // Walk C writes no note and leaves checkpointed at its deadline.
    await enterCheckpointed(f);
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(2);
    expect(sealed(f, g.id)).not.toContain('unclaimed after a claimed walk');
  });

  it('wave 358, the residual closed: repeated unclaimed walks leave no episode, and walk 3 seals none of walk 1\'s note', async () => {
    const f = await atRest();
    const g = f.gen();
    // Walk 1 writes its note and claims nothing; walk 2 writes none and claims nothing.
    await enterCheckpointed(f);
    writeNote(f, 'walk one');
    await disarmUnclaimed(f);
    await enterCheckpointed(f);
    await disarmUnclaimed(f);
    expect(f.s.renewEpisodeBefore(g.id, Number.MAX_SAFE_INTEGER)).toEqual({ ok: true, episode: null });
    // Walk 3 writes no note and leaves checkpointed at its deadline.
    await enterCheckpointed(f);
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(1);
    expect(sealed(f, g.id)).not.toContain('walk one');
  });

  it('wave 358 (amendment 59256), the residual closed: a note written in a shadow walk\'s checkpointed is not sealed by a later live walk with no note', async () => {
    const f = await atRest(false);
    const g = f.gen();
    // The lane is in shadow: a shadow walk reaches checkpointed (shadowState), no handover ask is sent, and the notes door, which
    // reads the effective state, accepts a note.
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, false, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(state(f)).toEqual({ state: 'active', shadowState: 'checkpointed' });
    expect(f.mails).toEqual([]);
    writeNote(f, 'shadow walk');
    // The lane goes live: the shadow walk's residue is cleared, and no renew call is claimed.
    f.s.setLaneArm(CONTINUITY_LANE, 'live', f.t.ports.clock.wall());
    f.t.advance(PERIOD);
    await f.cycle();
    expect(state(f)).toEqual({ state: 'active', shadowState: null });
    expect(f.s.renewEpisodeBefore(g.id, Number.MAX_SAFE_INTEGER)).toEqual({ ok: true, episode: null });
    holdOffOut(f);
    // A live walk writes no note and leaves checkpointed at its deadline.
    await enterCheckpointed(f);
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(1);
    expect(sealed(f, g.id)).not.toContain('shadow walk');
  });

  it('wave 358, the stored entry\'s edge (review 5665 A1): a note written at exactly the walk\'s stored entry is sealed, and one written 1 ms before it is not', async () => {
    // One generation per note (a generation holds one handover note). The entry is read back from the store, so this pins the
    // acts' wiring of the stored entry into the seal's window, beside the decider's own edge (F25 in the decider set).
    const renewWithNoteAt = async (offset: number, tone: string): Promise<string> => {
      const f = await atRest();
      const g = f.gen();
      await enterCheckpointed(f);
      const entry = f.s.checkpointedEntryOf(g.id);
      if (!entry.ok || entry.at === null) throw new Error(`no stored entry: ${JSON.stringify(entry)}`);
      expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone }, dropped: 0, at: entry.at + offset,
        since: f.gen().enteredAt })).toMatchObject({ fresh: true });
      await deadlineRenews(f);
      expect(f.host.renews).toHaveLength(1);
      return sealed(f, g.id);
    };
    expect(await renewWithNoteAt(0, 'at the entry')).toContain('at the entry');
    expect(await renewWithNoteAt(-1, 'just before the entry')).not.toContain('just before the entry');
  });

  it('wave 358, the fallback: a walk whose entry into checkpointed was not stored (before migration 170) is sealed in wave 357\'s episode form', async () => {
    const f = await atRest();
    const g = f.gen();
    // Two walks: walk 1 writes its note and claims nothing (no episode); walk 2 writes no note, and its stored entry is set
    // back to NULL, as for a walk that entered checkpointed before the column existed.
    await enterCheckpointed(f);
    writeNote(f, 'walk one');
    await disarmUnclaimed(f);
    await enterCheckpointed(f);
    f.s.db.prepare('UPDATE continuity_generations SET checkpointedAt = NULL WHERE id = ?').run(g.id);
    expect(f.s.checkpointedEntryOf(g.id)).toEqual({ ok: true, at: null });
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(1);
    // No earlier episode: the episode form seals the earlier walk's note, as wave 357 did, and never a narrower window.
    expect(sealed(f, g.id)).toContain('walk one');
  });

  it('wave 358, the fallback keeps wave 357\'s window: an in-flight walk with no stored entry seals its own note, never one older than an earlier claimed episode', async () => {
    const f = await atRest();
    const g = f.gen();
    await enterCheckpointed(f);
    writeNote(f, 'first walk');
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    await deadlineRenews(f);
    expect(f.gen().state).toBe('active');
    holdOffOut(f);
    // Walk B has no stored entry and writes no note: walk A's note is older than walk A's episode, so it is not sealed.
    const unstored = async (): Promise<void> => {
      await enterCheckpointed(f);
      f.s.db.prepare('UPDATE continuity_generations SET checkpointedAt = NULL WHERE id = ?').run(g.id);
    };
    await unstored();
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(2);
    expect(sealed(f, g.id)).not.toContain('first walk');
    holdOffOut(f);
    // Walk C has no stored entry and writes its note: the note is newer than every earlier episode, so it is sealed.
    await unstored();
    writeNote(f, 'in-flight walk');
    await deadlineRenews(f);
    expect(f.host.renews).toHaveLength(3);
    expect(sealed(f, g.id)).toContain('in-flight walk');
  });

  it('wave 357, fix H: the gather reads the drain of a checkpointed generation', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const f = await atRest();
    const g = f.gen();
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    const asked: string[] = [];
    const got = await gatherGenerationReadings(f.s, {
      usage: async () => usage(10_000, 1_000_000), eventsStamp: async () => ({ ok: false, reason: 'absent' }) as never,
      journalStamp: async () => ({ ok: false, reason: 'absent' }) as never, compactions: async () => ({ kind: 'absent' }) as never,
      turnMark: async () => ({ ok: false, reason: 'absent' }) as never, release: async () => ({ kind: 'none' }) as never,
      processStartedAt: async () => null,
      drainOf: async (id) => { asked.push(id); return HELD; },
    }, new Map(), f.t.ports.clock.wall());
    expect(asked).toEqual([COORD]);
    expect(got.get(g.id)?.drain).toEqual(HELD);
  });

  it('wave 357, fixes F and G: a later walk that writes no note seals none; the earlier walk\'s note stays outside the window', async () => {
    const f = await atRest();
    const g = f.gen();
    const soft = (): void => { f.s.stepGeneration(f.gen().id, genExpectOf(f.gen()), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall()); };
    f.host.answers = [{ kind: 'refused', reason: 'turn' }];
    soft();
    await f.cycle(() => hardCap());
    f.t.advance(5_000);
    expect(f.s.putHandover({ generationId: g.id, note: { threads: [], cautions: [], tone: 'first walk' }, dropped: 0, at: f.t.ports.clock.wall(),
      since: f.gen().enteredAt })).toMatchObject({ fresh: true });
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ state: 'active' });
    // The hold-off runs out (as it does in observed time: at least HOLD_OFF_MS after the failure), and the second walk waits
    // out checkpointed's whole deadline with no note.
    f.t.advance(HOLD_OFF_MS);
    f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(g.id);
    soft();
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000 - 1_000);
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.host.answers = [];
    f.t.advance(1_000);
    await f.cycle(() => hardCap());
    expect(f.host.renews).toHaveLength(2);
    const cp = f.s.db.prepare('SELECT handover FROM continuity_checkpoints WHERE generationId = ?').get(g.id) as { handover: string | null } | undefined;
    expect(cp).toBeDefined();
    expect(cp!.handover ?? '').not.toContain('first walk');
  });

  it('a restarted Overlord\'s notes (keyed by its session id) reach its seal (review 2349 F2)', async () => {
    const f = await atRest();
    const g = f.gen();
    // The generation's identity is `overlord`, its session the body's session: the note door writes under the session id.
    f.s.db.prepare("UPDATE continuity_generations SET identity = 'overlord' WHERE id = ?").run(g.id);
    const note = f.s.appendNote({ identity: COORD, sessionId: COORD, generationId: g.id, key: { kind: 'run', id: 1 }, kind: 'thread',
      waitsOn: 'nothing', next: 'carry on', revises: null, closes: false, at: f.t.ports.clock.wall() });
    expect(note.ok).toBe(true);
    f.s.stepGeneration(g.id, genExpectOf(f.gen()), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000);
    await f.cycle();
    const cp = f.s.db.prepare('SELECT notes FROM continuity_checkpoints WHERE generationId = ?').get(g.id) as { notes: string } | undefined;
    expect(cp).toBeDefined();
    expect(JSON.parse(cp!.notes)).toHaveLength(1);
  });
});

/** A live coordinator degraded through a wake-failed renewal: its step raised one item for this stay, and the hold-off stands. */
async function degradedOnce(): Promise<Fx> {
  const f = await atRest();
  f.host.answers = [{ kind: 'wake-failed' }];
  await f.cycle(() => hardCap());
  f.t.advance(PERIOD);
  await f.cycle(() => hardCap());
  expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
  expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toHaveLength(1);
  return f;
}
const DEGRADED_ITEMS = "SELECT state FROM operator_items WHERE title LIKE 'Renewal of lane-a-project-a (generation 1) degraded%' ORDER BY id";
const raises = (r: { planned: readonly PlannedAct[] }): PlannedAct[] => r.planned.filter((p) => p.act.kind === 'raise-item');
/** The hold-off runs out; the hard trigger still stands, so the generation leaves `degraded`, renews, and degrades again. */
async function degradeAgain(f: Fx): Promise<void> {
  f.s.db.prepare("UPDATE continuity_generations SET holdOffUntilObservedMs = CAST(json_extract(observed, '$.ms') AS INTEGER) WHERE id = ?").run(f.gen().id);
  f.host.answers = [{ kind: 'wake-failed' }];
  f.t.advance(PERIOD);
  await f.cycle(() => hardCap());
  expect(f.gen().state).toBe('draining');
  f.t.advance(PERIOD);
  await f.cycle(() => hardCap());
  expect(f.gen()).toMatchObject({ n: 1, state: 'degraded' });
  expect(f.host.renews).toHaveLength(2);
}
/** Tick and confirm one item, as the operator and the coordinator do. */
function confirmItem(f: Fx, id: number): void {
  const now = f.t.ports.clock.wall();
  expect(f.s.moveItem(id, 'tick', 'operator', { answer: null }, now, { programmeHasOpenRun: true }).ok).toBe(true);
  expect(f.s.moveItem(id, 'confirm', 'coordinator', {}, now, { programmeHasOpenRun: true }).ok).toBe(true);
}

describe('the degraded item stands for its stay in any state (wave 352, slug degraded-item-stands-for-its-stay)', () => {
  it('(a) the operator ticks the item and the coordinator confirms it: the next pass plans no raise, and none is raised after a restart', async () => {
    const f = await degradedOnce();
    const id = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id;
    const now = f.t.ports.clock.wall();
    expect(f.s.moveItem(id, 'tick', 'operator', { answer: null }, now, { programmeHasOpenRun: true }).ok).toBe(true);
    expect(f.s.moveItem(id, 'confirm', 'coordinator', {}, now, { programmeHasOpenRun: true }).ok).toBe(true);
    f.restart();
    for (let i = 0; i < 3; i += 1) {
      f.t.advance(PERIOD);
      const r = f.pass();
      expect(raises(r), `pass ${i}`).toEqual([]);
      await f.act(r.planned);
    }
    expect(f.gen().state).toBe('degraded');
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }]);
  });

  it('(b) the operator dismisses the item: the next pass plans no raise, and none is raised after a restart', async () => {
    const f = await degradedOnce();
    const id = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id;
    expect(f.s.moveItem(id, 'dismiss', 'operator', {}, f.t.ports.clock.wall(), { programmeHasOpenRun: false }).ok).toBe(true);
    f.restart();
    for (let i = 0; i < 3; i += 1) {
      f.t.advance(PERIOD);
      const r = f.pass();
      expect(raises(r), `pass ${i}`).toEqual([]);
      await f.act(r.planned);
    }
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'dismissed' }]);
  });

  it('(b2) an item held from the operator (the hold set here by hand) stands too: no raise after a restart', async () => {
    const f = await degradedOnce();
    f.s.db.prepare('UPDATE operator_items SET heldUntil = ?').run(f.t.ports.clock.wall() + 3_600_000);
    expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toEqual([]);
    f.restart();
    f.t.advance(PERIOD);
    const r = f.pass();
    expect(raises(r)).toEqual([]);
    await f.act(r.planned);
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'open' }]);
  });

  it('(c) control: a degraded stay whose raise was lost still raises its item on a later pass (review 2149 F3)', async () => {
    const f = await degradedOnce();
    // The raise was lost: no item row stands for the stay, and the process that raised it is gone.
    f.s.db.exec('DELETE FROM operator_item_events');
    f.s.db.exec('DELETE FROM operator_items');
    // Items with the same title from another raiser, and from the same raiser on another programme, are not this stay's (F5).
    f.s.db.exec("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-b', 'Q', 1, 'active')");
    const title = 'Renewal of lane-a-project-a (generation 1) degraded: its renewal did not complete';
    const other = { runId: null, kind: 'do' as const, title, why: 'w', how: ['h'], options: null, neededBy: 'soon' as const, soonLabel: 'renewal',
      secretSlot: null, operatorClass: 'O5' as const };
    f.s.raiseItem({ ...other, program: 'prog-a', raisedBy: 'lane-b-project-a' }, f.t.ports.clock.wall(), 'ccrc');
    f.s.raiseItem({ ...other, program: 'prog-b', raisedBy: COORD }, f.t.ports.clock.wall(), 'ccrc');
    f.restart();
    f.t.advance(PERIOD);
    const r = f.pass();
    expect(raises(r).map((p) => p.act)).toEqual([{ kind: 'raise-item', why: 'its renewal did not complete' }]);
    await f.act(r.planned);
    expect(f.s.db.prepare(`${DEGRADED_ITEMS.replace(' ORDER BY id', '')} AND program = 'prog-a' AND raisedBy = ? ORDER BY id`).all(COORD))
      .toEqual([{ state: 'open' }]);
    // Raised once: the next pass finds it standing.
    f.t.advance(PERIOD);
    expect(raises(f.pass())).toEqual([]);
  });

  it('(d) control: a second degradation after a hard retry raises its own new item, the first one confirmed', async () => {
    const f = await degradedOnce();
    confirmItem(f, f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id);
    await degradeAgain(f);
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }, { state: 'open' }]);
  });

  it('(d2) control: a second stay whose raise was lost raises its item on a later pass (review 2149 F3 for every stay; F3)', async () => {
    const f = await degradedOnce();
    confirmItem(f, f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id);
    // Every raise throws while the generation degrades again. Only the step's raise reaches `raiseItem` here, so it throws once.
    const raise = f.s.raiseItem.bind(f.s);
    let lost = true;
    let thrown = 0;
    f.s.raiseItem = ((...a: Parameters<CoordStore['raiseItem']>) => {
      if (lost) { thrown += 1; throw new Error('the raise was lost'); }
      return raise(...a);
    }) as CoordStore['raiseItem'];
    await degradeAgain(f);
    expect(thrown).toBe(1);
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }]);
    lost = false;
    f.t.advance(PERIOD);
    const r = f.pass();
    expect(raises(r).map((p) => p.act)).toEqual([{ kind: 'raise-item', why: 'its renewal did not complete' }]);
    await f.act(r.planned);
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }, { state: 'open' }]);
  });

  it('(e) an earlier stay\'s item answered while the generation is degraded again covers that stay: no raise, after a restart too (F1)', async () => {
    const f = await degradedOnce();
    const first = f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id;
    // The first item is still open when the generation degrades again, so it stands and the step raises nothing.
    await degradeAgain(f);
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'open' }]);
    f.t.advance(PERIOD);
    confirmItem(f, first);
    for (let i = 0; i < 3; i += 1) {
      if (i === 1) f.restart();
      f.t.advance(PERIOD);
      const r = f.pass();
      expect(raises(r), `pass ${i}`).toEqual([]);
      await f.act(r.planned);
    }
    expect(f.gen().state).toBe('degraded');
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }]);
  });

  it('(f) the act asks the store itself: a raise planned before the stay\'s item was confirmed raises no second one after a restart (F2)', async () => {
    const f = await degradedOnce();
    // A raise planned for this stay while no item stood for it (its first raise lost), kept, then acted on.
    f.s.db.exec('DELETE FROM operator_item_events');
    f.s.db.exec('DELETE FROM operator_items');
    f.restart();
    f.t.advance(PERIOD);
    const planned = raises(f.pass());
    expect(planned).toHaveLength(1);
    await f.act(planned);
    confirmItem(f, f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open[0]!.id);
    // A restart loses the memo of that raise; the same planned raise reaches the act again, and the store's answer stops it.
    f.restart();
    const r = await f.act(planned);
    expect(r).toMatchObject({ raised: 0, skipped: 1 });
    expect(f.s.db.prepare(DEGRADED_ITEMS).all()).toEqual([{ state: 'done' }]);
  });
});

describe('the renewal act, shadow (Task 4; Review Focus 3)', () => {
  it('a soft due fed in shadow spends nothing of the live soft budget (review 2149 F14)', async () => {
    const f = await atRest(false, { softRenewalMay: () => ({ start: true }) });
    const g = f.gen();
    f.s.db.prepare('UPDATE continuity_generations SET mintedObservedMs = ? WHERE id = ?').run(-LEAST_AGE_MS, g.id);
    const soft: GenReadings = { usage: usage(10_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
      behind: { kind: 'measured', value: true }, drain: FREE };
    await f.cycle(() => soft);
    expect(state(f)).toEqual({ state: 'active', shadowState: 'draining' });
    expect(f.s.db.prepare('SELECT COUNT(*) AS n FROM continuity_soft_renewals').get()).toEqual({ n: 0 });
  });

  it('the same hard trigger in shadow: no port call, no mail, no item; state stays active, shadowState walks, the records name each act', async () => {
    const f = await atRest(false);
    const r1 = await f.cycle(() => hardCap());
    expect(r1).toMatchObject({ live: false, planned: [] });
    expect(state(f)).toEqual({ state: 'active', shadowState: 'draining' });
    f.t.advance(PERIOD);
    const r2 = await f.cycle(() => hardCap());
    expect(state(f)).toEqual({ state: 'active', shadowState: 'clearing' });
    expect([...r1.recorded, ...r2.recorded].join('\n')).toMatch(/active -> draining on due, would hold-deliveries[\s\S]*draining -> clearing on drained, would renew/);
    for (let i = 0; i < 4; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap()); }
    expect(f.host.renews).toEqual([]);
    expect(f.host.delivered).toEqual([]);
    expect(f.mails).toEqual([]);
    expect(f.s.itemsFor('prog-a', f.t.ports.clock.wall()).open).toEqual([]);
    expect(f.gen().state).toBe('active');
  });
});

describe('the renewal mails by role (Overlord W1 door process B1: RENEWAL_MAIL_OF_ROLE)', () => {
  it("an overlord's handover ask and spot round name its doors and no ccrc-api; a coordinator's keep the ccrc-api form", async () => {
    const mails: string[] = [];
    const target = (sessionId: string, role: 'overlord' | 'coordinator') =>
      ({ genId: 1, identity: sessionId, sessionId, role, n: 2, startId: 3, cls: null, episode: 0 }) as never;
    const logs: string[] = [];
    const r = await runRenewalActs({ coord: {} as never, host: {} as never, mail: (to, subject, body) => { mails.push(`${to} ${subject}: ${body}`); return true; },
      now: () => 0, log: (l) => logs.push(l) }, [
      { target: target('lane-a-overlord', 'overlord'), act: { kind: 'ask-handover' } },
      { target: target('lane-a-overlord', 'overlord'), act: { kind: 'spot-probe' } },
      { target: target(COORD, 'coordinator'), act: { kind: 'ask-handover' } },
      { target: target(COORD, 'coordinator'), act: { kind: 'spot-probe' } },
    ] as never);
    expect(logs).toEqual([]);
    expect(r.mailed).toBe(4);
    expect(mails).toEqual([
      `lane-a-overlord ${RENEWAL_HANDOVER_SUBJECT}: ${OVERLORD_HANDOVER_BODY}`, `lane-a-overlord ${SPOT_PROBE_SUBJECT}: ${OVERLORD_SPOT_PROBE_BODY}`,
      `${COORD} ${RENEWAL_HANDOVER_SUBJECT}: ${RENEWAL_HANDOVER_BODY}`, `${COORD} ${SPOT_PROBE_SUBJECT}: ${SPOT_PROBE_BODY}`,
    ]);
    expect(mails.slice(0, 2).join('\n')).not.toContain('ccrc-api');
    expect(OVERLORD_HANDOVER_BODY).toContain('note handover door');
    expect(OVERLORD_SPOT_PROBE_BODY).toContain('probe door');
  });
});

describe('the start round notice (wave 350, the start probe race)', () => {
  it('mails the role\'s probe notice once per round: a second plan for the same round is skipped, another round is mailed', async () => {
    const mails: string[] = [];
    const target = (sessionId: string, role: 'overlord' | 'coordinator') =>
      ({ genId: 1, identity: sessionId, sessionId, role, n: 2, startId: 3, cls: null, episode: 0 }) as never;
    const logs: string[] = [];
    const memo = new Set<string>();
    const deps = { coord: {} as never, host: {} as never, mail: (to: string, subject: string, body: string) => { mails.push(`${to} ${subject}: ${body}`); return true; },
      now: () => 0, log: (l: string) => logs.push(l), memo };
    const first = await runRenewalActs(deps, [
      { target: target(COORD, 'coordinator'), act: { kind: 'start-probe', roundId: 'r-1' } },
      { target: target('lane-a-overlord', 'overlord'), act: { kind: 'start-probe', roundId: 'r-2' } },
    ]);
    const again = await runRenewalActs(deps, [
      { target: target(COORD, 'coordinator'), act: { kind: 'start-probe', roundId: 'r-1' } },
      { target: target(COORD, 'coordinator'), act: { kind: 'start-probe', roundId: 'r-3' } },
    ]);
    expect(logs).toEqual([]);
    expect([first.mailed, again.mailed, again.skipped]).toEqual([2, 1, 1]);
    expect(mails).toEqual([
      `${COORD} ${SPOT_PROBE_SUBJECT}: ${SPOT_PROBE_BODY}`, `lane-a-overlord ${SPOT_PROBE_SUBJECT}: ${OVERLORD_SPOT_PROBE_BODY}`,
      `${COORD} ${SPOT_PROBE_SUBJECT}: ${SPOT_PROBE_BODY}`,
    ]);
  });

  it('a notice one is still outstanding for is not queued again, and the round is not mailed later either', async () => {
    let asked = 0;
    const memo = new Set<string>();
    const target = { genId: 1, identity: COORD, sessionId: COORD, role: 'coordinator', n: 2, startId: 3, cls: null, episode: 0 } as never;
    // `false`: the mail store holds one outstanding (the earlier notice, still undelivered), which says the same.
    const deps = { coord: {} as never, host: {} as never, mail: () => { asked += 1; return false; }, now: () => 0, log: () => undefined, memo };
    const r = await runRenewalActs(deps, [{ target, act: { kind: 'start-probe', roundId: 'r-1' } }, { target, act: { kind: 'start-probe', roundId: 'r-1' } }]);
    expect([r.mailed, r.skipped, asked]).toEqual([0, 2, 1]);
  });

  it('a notice whose mail throws is not remembered: the act is logged failed, and the next pass sends it (review 5311 F3)', async () => {
    let calls = 0;
    const mails: string[] = [];
    const logs: string[] = [];
    const memo = new Set<string>();
    const target = { genId: 1, identity: COORD, sessionId: COORD, role: 'coordinator', n: 2, startId: 3, cls: null, episode: 0 } as never;
    // Pass 1's mail write throws (another writer holds the database); pass 2's is queued.
    const deps = { coord: {} as never, host: {} as never, now: () => 0, log: (l: string) => logs.push(l), memo,
      mail: (to: string, subject: string) => { calls += 1; if (calls === 1) throw new Error('database is locked'); mails.push(`${to} ${subject}`); return true; } };
    const pass1 = await runRenewalActs(deps, [{ target, act: { kind: 'start-probe', roundId: 'r-1' } }]);
    expect([pass1.mailed, pass1.failed, pass1.skipped]).toEqual([0, 1, 0]);
    expect(logs).toEqual([`ccrc-server: renewal: start-probe for ${COORD} n=2 failed: database is locked`]);
    const pass2 = await runRenewalActs(deps, [{ target, act: { kind: 'start-probe', roundId: 'r-1' } }]);
    expect([pass2.mailed, pass2.failed, pass2.skipped]).toEqual([1, 0, 0]);
    expect(mails).toEqual([`${COORD} ${SPOT_PROBE_SUBJECT}`]);
    // Sent once, it is remembered: a third pass is skipped.
    const pass3 = await runRenewalActs(deps, [{ target, act: { kind: 'start-probe', roundId: 'r-1' } }]);
    expect([pass3.mailed, pass3.skipped, calls]).toEqual([0, 1, 2]);
  });
});

describe('the first line by role (Overlord W1 door process A2, Task 5: FIRST_PROMPT_OF_ROLE)', () => {
  it('an overlord generation\'s first prompt and re-nudge deliver overlord-first-prompt; a coordinator\'s, renewal-first-prompt', async () => {
    const delivered: string[] = [];
    const host = { deliver: async (id: string, p: RenewalPrompt): Promise<DeliverResult> => { delivered.push(`${id}: ${p}`); return { kind: 'sent' }; } } as unknown as SessionHost;
    const target = (sessionId: string, role: 'overlord' | 'coordinator') =>
      ({ genId: 1, identity: sessionId, sessionId, role, n: 2, startId: 3, cls: null, episode: 0 }) as never;
    const logs: string[] = [];
    // The first prompt re-reads its generation (wave 357, fix B): generation 1 is the live carded one here.
    const coord = { liveGenerations: () => ({ ok: true, rows: [{ id: 1, state: 'carded' }] }) } as never;
    const r = await runRenewalActs({ coord, host, mail: () => true, now: () => 0, log: (l) => logs.push(l) }, [
      { target: target('lane-a-overlord', 'overlord'), act: { kind: 'first-prompt' } },
      { target: target('lane-a-overlord', 'overlord'), act: { kind: 'renudge-card' } },
      { target: target(COORD, 'coordinator'), act: { kind: 'first-prompt' } },
      { target: target(COORD, 'coordinator'), act: { kind: 'renudge-card' } },
    ]);
    expect(logs).toEqual([]);
    expect(r.delivered).toBe(4);
    expect(delivered).toEqual(['lane-a-overlord: overlord-first-prompt', 'lane-a-overlord: overlord-first-prompt',
      `${COORD}: renewal-first-prompt`, `${COORD}: renewal-first-prompt`]);
  });
});

// ── Overlord W1 designation B (plan Tasks 7 and 10): the write-set before a renewal, and the deadline sweep's acting side ────
describe('the write-set before a renewal (designation B, Task 10: RenewalActsDeps.beforeRenew)', () => {
  const claimed = (f: Fx): number => (f.s.db.prepare('SELECT count(*) AS n FROM continuity_renew_calls').get() as { n: number }).n;
  /** The renew a hard trigger owes, planned for a generation of the role asked (the lane plans the session's own role: the
   *  target is rewritten here, since only the act reads it). */
  async function owedRenew(f: Fx, role: 'overlord' | 'coordinator'): Promise<PlannedAct[]> {
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    const r = f.pass(() => hardCap());
    const renews = r.planned.filter((p) => p.act.kind === 'renew');
    expect(renews.map((p) => p.act)).toEqual([{ kind: 'renew', try: 1 }]);
    return renews.map((p) => ({ target: { ...p.target, role }, act: p.act }));
  }
  const run = (f: Fx, planned: readonly PlannedAct[], beforeRenew?: RenewalActsDeps['beforeRenew']) => runRenewalActs({
    coord: f.s, host: f.host, now: () => f.t.ports.clock.wall(), log: (l) => f.logs.push(l), memo: new Set(),
    mail: () => true, ...(beforeRenew === undefined ? {} : { beforeRenew }),
  }, planned);

  it('an overlord target is asked once, before the claim and before host.renew, and the renewal then goes ahead', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    const seen: { sessionId: string; role: string; claims: number; renews: number }[] = [];
    const r = await run(f, planned, async (t) => { seen.push({ sessionId: t.sessionId, role: t.role, claims: claimed(f), renews: f.host.renews.length }); return { ok: true }; });
    expect(seen).toStrictEqual([{ sessionId: COORD, role: 'overlord', claims: 0, renews: 0 }]);
    expect(r).toMatchObject({ renewed: 1, failed: 0 });
    expect(f.host.renews).toEqual([`${COORD} n=1`]);
    expect(claimed(f)).toBe(1);
  });

  it('a passing refusal claims nothing, makes no renew call, counts the try failed, and is fed keyed to its try (wave 361): a proven generation goes back to active with its hold-off, owing no renew', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    const r = await run(f, planned, async () => ({ ok: false, step: 'facts', detail: 'the limits could not be read', lasting: false }));
    expect(r).toMatchObject({ renewed: 0, failed: 1 });
    expect(claimed(f)).toBe(0);
    expect(f.host.renews).toEqual([]);
    expect(f.logs.some((l) => l.includes('try 1 not made: facts refused before it (the limits could not be read)'))).toBe(true);
    // fed, not left to the clearing deadline: active, with the hold-off a ccd refusal sets
    expect(f.gen()).toMatchObject({ state: 'active', attempts: 0 });
    expect(f.gen().holdOffUntilObservedMs).not.toBeNull();
    f.t.advance(PERIOD);
    expect(f.pass(() => hardCap()).planned.filter((p) => p.act.kind === 'renew')).toEqual([]);
    expect(f.s.db.prepare('SELECT count(*) AS n FROM operator_items').get()).toEqual({ n: 0 });
  });

  it('a lasting refusal degrades the generation once, unproven, and raises one item on the Overlord\'s items programme with the refusal\'s step and detail (wave 361)', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    const r = await run(f, planned, async () => ({ ok: false, step: 'set-write', detail: 'route exited 2: pool-set refused', lasting: true }));
    expect(r).toMatchObject({ renewed: 0, failed: 1, raised: 1 });
    expect(claimed(f)).toBe(0);
    expect(f.host.renews).toEqual([]);
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    expect(f.gen().holdOffUntilObservedMs).not.toBeNull();
    const items = f.s.db.prepare('SELECT program, title, why, how, soonLabel, raisedBy FROM operator_items').all() as Record<string, unknown>[];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ program: OVERLORD_ITEM_PROGRAMME, raisedBy: COORD, soonLabel: null });
    expect(String(items[0]!.title)).toBe(`${renewalItemPrefix(COORD, 1)}: the renewal was refused before its call: the set was not written (route exited 2: pool-set refused)`);
    expect(String(items[0]!.why)).toContain('route exited 2: pool-set refused');
    expect(String(items[0]!.how)).toContain('Settings › The Overlord');
    // Review 5778 F3: the Overlord's degraded is the chat rung, and a refusal's how lines say so, and what a Renew now waits for.
    expect(String(items[0]!.why)).toContain('degraded to the chat rung: it holds nothing and takes no acts until it renews');
    expect(String(items[0]!.why)).not.toContain('keeps working');
    expect(String(items[0]!.how)).toContain(`A Renew now within ${HOLD_OFF_MS / 60_000} minutes of the refusal waits until that hold-off ends`);
    expect(String(items[0]!.how)).toContain(`tries again once every ${HOLD_OFF_MS / 60_000} minutes`);
    // not a coordinator's renewal item: its tick moves no programme binding (D-9495)
    expect(isDegradedRenewalItem({ origin: 'ccrc', kind: 'do', action: null, soonLabel: items[0]!.soonLabel as null, raisedBy: COORD })).toBe(false);
  });

  it('a late proof settles the Overlord\'s item on its items programme, as it settles a coordinator\'s (wave 361)', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    await run(f, planned, async () => ({ ok: false, step: 'designation', detail: 'the account set is empty', lasting: true }));
    const r = await run(f, [{ target: planned[0]!.target, act: { kind: 'settle-item', why: 'it proved itself' } }]);
    expect(r).toMatchObject({ settled: 1 });
    expect(f.s.db.prepare('SELECT program, state FROM operator_items').all()).toEqual([{ program: OVERLORD_ITEM_PROGRAMME, state: 'done' }]);
    // a role with no item home settles nothing and reads no programme
    const other = await run(f, [{ target: { ...planned[0]!.target, role: 'worker' }, act: { kind: 'settle-item', why: 'it proved itself' } }]);
    expect(other).toMatchObject({ settled: 0, skipped: 1 });
  });

  /** An Overlord generation at rest, past its least age: the row's role is the Overlord's, so the lane plans by the Overlord's
   *  rows and its standing check reads the Overlord's items programme (review 5778 F2). */
  async function overlordAtRest(): Promise<Fx> {
    const f = await atRest();
    f.s.db.prepare("UPDATE continuity_generations SET role = 'overlord', mintedObservedMs = ?").run(-LEAST_AGE_MS);
    return f;
  }
  /** A soft due (the install is behind) with nothing else firing, and the Overlord's soft preconditions measured as a break:
   *  no reader running, an hour since the operator's last message and since a place was visible. */
  const HOUR = { kind: 'measured', value: 3_600_000 } as const;
  const SOFT: GenReadings = { usage: usage(10_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
    behind: { kind: 'measured', value: true }, drain: FREE,
    soft: { readersRunning: { kind: 'measured', value: 0 }, operatorQuietObservedMs: HOUR, placeHiddenObservedMs: HOUR } };
  type BeforeRenew = NonNullable<RenewalActsDeps['beforeRenew']>;
  const lastingRefusal: BeforeRenew = async () => ({ ok: false, step: 'designation', detail: 'another session is bound', lasting: true });
  const items = (f: Fx): number => (f.s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n;

  it('review 5778 F2, the control: the soft due the next case feeds drains an Overlord generation at rest, so that case can go red', async () => {
    const f = await overlordAtRest();
    const r = await f.cycle(() => SOFT);
    expect(r.waits).toEqual({});
    expect(f.gen()).toMatchObject({ state: 'draining', dueClass: 'soft' });
  });

  it('review 5778 F2, the soft half: past the hold-off, a soft due leaves a lasting-degraded Overlord generation degraded, with no handover ask and no new item (wave 361)', async () => {
    const f = await overlordAtRest();
    await run(f, await owedRenew(f, 'overlord'), lastingRefusal);
    const before = f.gen();
    expect(before).toMatchObject({ state: 'degraded', proven: false });
    // Pass by pass, as the hard half walks: the observed clock caps one big step, so a single advance of HOLD_OFF_MS would
    // leave the hold-off standing on the observed clock and the permit refusing every due.
    let waits: Record<string, number> = {};
    for (let k = 1; k <= HOLD_OFF_MS / PERIOD + 4; k++) {
      f.t.advance(PERIOD);
      const p = f.pass(() => SOFT);
      waits = p.waits;
      expect(p.planned.filter((x) => x.act.kind === 'renew' || x.act.kind === 'ask-handover'), `pass ${k}`).toEqual([]);
      await run(f, p.planned, lastingRefusal);
      expect(f.gen(), `pass ${k}`).toMatchObject({ id: before.id, state: 'degraded', enteredAt: before.enteredAt });
    }
    // Past the hold-off on the observed clock: the permit no longer waits, so only the machine keeps the soft due out.
    expect(f.gen().observed.ms).toBeGreaterThan(f.gen().holdOffUntilObservedMs ?? Number.POSITIVE_INFINITY);
    expect(waits).toEqual({});
    expect(items(f)).toBe(1);
  });

  it('review 5778 F2, the hard half (F1 ruled): a hard trigger that still stands re-attempts once per hold-off, degraded to draining to a refused renew to degraded, with one item and no handover ask (wave 361)', async () => {
    const f = await overlordAtRest();
    let asked = 0;
    const counted: BeforeRenew = async (t) => { asked += 1; return lastingRefusal(t); };
    await run(f, await owedRenew(f, 'overlord'), counted);
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    const moves: string[] = [];
    let asks = 0;
    let state = f.gen().state;
    for (let k = 1; k <= 45; k++) {
      f.t.advance(PERIOD);
      const p = f.pass(() => hardCap());
      asks += p.planned.filter((x) => x.act.kind === 'ask-handover').length;
      await run(f, p.planned, counted);
      if (f.gen().state !== state) { state = f.gen().state; moves.push(`${k}:${state}`); }
    }
    // Measured: the hold-off (HOLD_OFF_MS, 20 passes) runs out, the hard due drains, the drained pass clears and the refused
    // renew degrades it again on that same pass, then the next hold-off.
    expect(moves).toEqual(['20:draining', '21:degraded', '41:draining', '42:degraded']);
    expect(asked).toBe(3);
    expect(asks).toBe(0);
    expect(items(f)).toBe(1);
  });

  it('review 5778 F4: a refusal is fed keyed to its try: a generation that moved to another try while beforeRenew ran is not fed', async () => {
    const f = await overlordAtRest();
    const planned = await owedRenew(f, 'overlord');
    const r = await run(f, planned, async (t) => {
      // Another try, in the same clearing and the same episode: only the try's number tells it apart.
      const g = f.gen();
      if (!f.s.stepGeneration(g.id, genExpectOf(g), { ...genViewOf(g, true), tries: g.attempts + 1 }, true, f.t.ports.clock.wall()).changed) throw new Error('not moved');
      return lastingRefusal(t);
    });
    expect(r).toMatchObject({ renewed: 0, failed: 1, raised: 0 });
    expect(f.gen()).toMatchObject({ state: 'clearing', attempts: 2 });
    expect(items(f)).toBe(0);
  });

  it('review 5778 F4: a refusal whose generation cannot be re-read is not fed, and the read is logged, never folded into a move', async () => {
    const f = await overlordAtRest();
    const planned = await owedRenew(f, 'overlord');
    let asked = false;
    const blindAfterAsk = Object.assign(Object.create(f.s) as CoordStore, {
      liveGenerations: () => (asked ? { ok: false as const, detail: 'disk gone' } : f.s.liveGenerations()) });
    const r = await runRenewalActs({ coord: blindAfterAsk, host: f.host, now: () => f.t.ports.clock.wall(), log: (l) => f.logs.push(l),
      memo: new Set(), mail: () => true, beforeRenew: async (t) => { asked = true; return lastingRefusal(t); } }, planned);
    expect(r).toMatchObject({ renewed: 0, raised: 0 });
    expect(f.gen()).toMatchObject({ state: 'clearing', attempts: 1 });
    expect(items(f)).toBe(0);
    expect(f.logs.some((l) => l.includes('could not be read (disk gone)'))).toBe(true);
    expect(f.logs.some((l) => l.includes('moved on'))).toBe(false);
  });

  it('the lane\'s standing check reads the Overlord\'s items programme: a degraded Overlord generation with no item (one lost, or one degraded before this wave deployed, review 5778 F3) raises one on the next pass, once, in words true of any cause (wave 361)', async () => {
    const f = await atRest();
    f.s.db.prepare("UPDATE continuity_generations SET role = 'overlord'").run();
    const g = f.gen();
    if (!f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'degraded', proven: false }, true, f.t.ports.clock.wall()).changed) throw new Error('not stepped');
    f.t.advance(PERIOD);
    const p = f.pass();
    expect(p.planned.filter((x) => x.act.kind === 'raise-item').map((x) => x.target.role)).toEqual(['overlord']);
    await run(f, p.planned);
    f.t.advance(PERIOD);
    expect(f.pass().planned.filter((x) => x.act.kind === 'raise-item')).toEqual([]);
    expect(f.s.db.prepare('SELECT program FROM operator_items').all()).toEqual([{ program: OVERLORD_ITEM_PROGRAMME }]);
    // Not a refusal's words: the standing raise does not know the cause, so its how lines name no binding or account set.
    const [item] = f.s.db.prepare('SELECT why, how FROM operator_items').all() as { why: string; how: string }[];
    expect(item!.why).toContain('degraded to the chat rung');
    expect(item!.how).not.toContain('account set');
    expect(item!.how).toContain('waits until that hold-off ends');
  });

  it('is asked once per try: a second try asks again', async () => {
    const f = await atRest();
    f.host.answers = [{ kind: 'unreachable', detail: 'link down' }];
    const planned = await owedRenew(f, 'overlord');
    let asked = 0;
    const ask = async () => { asked += 1; return { ok: true } as const; };
    await run(f, planned, ask);
    expect(asked).toBe(1);
    f.t.advance(PERIOD);
    const second = f.pass(() => hardCap()).planned.filter((p) => p.act.kind === 'renew');
    expect(second.map((p) => p.act)).toEqual([{ kind: 'renew', try: 2 }]);
    await run(f, second.map((p) => ({ target: { ...p.target, role: 'overlord' as const }, act: p.act })), ask);
    expect(asked).toBe(2);
    expect(f.host.renews).toHaveLength(2);
  });

  it('renewalActsOf hands its before-renew step on to the acts it runs: an overlord target is asked through the wiring (review 3740 F6)', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    const asked: string[] = [];
    const deps = {
      io: {}, cfg: { registryDir: '/nonexistent' }, tmux: {}, queue: { run: async <T>(_id: string, fn: () => Promise<T>) => fn() },
      time: { clock: { wall: () => f.t.ports.clock.wall() } }, fleetState: { ccdVerbs: [] },
      runCcd: async () => { throw new Error('no ccd call is made: the refused write-set holds the try'); },
    } as unknown as Parameters<typeof renewalActsOf>[0];
    const wiring = renewalActsOf(deps, f.s as never, [], {} as never, async () => ({ ok: false }), null, new Set(),
      async (t) => { asked.push(t.sessionId); return { ok: false, step: 'facts', detail: 'held for the test', lasting: false }; });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { await wiring.run(planned); } finally { warn.mockRestore(); }
    expect(asked).toEqual([COORD]);
    expect(claimed(f)).toBe(0);
  });

  it('a coordinator target never asks it, and the renewal goes ahead', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'coordinator');
    const beforeRenew = vi.fn(async () => ({ ok: false, step: 'facts', detail: 'must not be asked', lasting: true }) as const);
    const r = await run(f, planned, beforeRenew);
    expect(beforeRenew).not.toHaveBeenCalled();
    expect(r).toMatchObject({ renewed: 1, failed: 0 });
    expect(f.host.renews).toEqual([`${COORD} n=1`]);
  });

  it('with no beforeRenew, an overlord target renews as before', async () => {
    const f = await atRest();
    const planned = await owedRenew(f, 'overlord');
    const r = await run(f, planned);
    expect(r).toMatchObject({ renewed: 1, failed: 0 });
    expect(f.host.renews).toEqual([`${COORD} n=1`]);
    expect(f.logs.filter((l) => l.includes('set was not written'))).toEqual([]);
  });
});

describe('runOverlordAttempt: the deadline sweep\'s acting side (designation B, Task 7)', () => {
  const SESSION = 'overlord-quiet-otter';
  const portOf = (over: Partial<OverlordAttemptPort> = {}) => {
    const p = {
      facts: vi.fn(async () => { throw new Error('the acting side never reads facts'); }),
      resettle: vi.fn(async (_id: string, _startId: number) => ({ act: 'go-live' })),
      expire: vi.fn(async (_id: string, _outcome: 'deadline-passed' | 'authority-unrecorded') => ({ changed: true })),
      drain: vi.fn(async (ids: readonly string[]) => ({ stopped: [...ids], owed: [] as readonly string[] })),
      ...over,
    };
    return p as unknown as OverlordAttemptPort & typeof p;
  };
  const go = async (port: OverlordAttemptPort, a: AttemptAction): Promise<string[]> => {
    const lines: string[] = [];
    await runOverlordAttempt(port, a, (l) => lines.push(l));
    return lines;
  };
  const untouched = (p: ReturnType<typeof portOf>, except: 'resettle' | 'expire' | 'drain' | null): void => {
    for (const k of ['resettle', 'expire', 'drain'] as const) if (k !== except) expect(p[k], k).not.toHaveBeenCalled();
    expect(p.facts).not.toHaveBeenCalled();
  };

  it('resettle calls the port with the session and the start, and logs both and what the settle did', async () => {
    const p = portOf();
    const lines = await go(p, { kind: 'resettle', sessionId: SESSION, startId: 7 });
    expect(p.resettle).toHaveBeenCalledWith(SESSION, 7);
    expect(lines).toEqual([`ccrc-server: overlord attempt: settled ${SESSION} again from start 7: go-live`]);
    untouched(p, 'resettle');
  });

  it('expire calls the port with the outcome and logs it, and says so when the attempt was no longer pending', async () => {
    const p = portOf();
    expect(await go(p, { kind: 'expire', sessionId: SESSION, outcome: 'authority-unrecorded' }))
      .toEqual([`ccrc-server: overlord attempt: ${SESSION} failed its deadline (authority-unrecorded)`]);
    expect(p.expire).toHaveBeenCalledWith(SESSION, 'authority-unrecorded');
    untouched(p, 'expire');
    const gone = portOf({ expire: vi.fn(async () => ({ changed: false })) });
    expect(await go(gone, { kind: 'expire', sessionId: SESSION, outcome: 'deadline-passed' }))
      .toEqual([`ccrc-server: overlord attempt: ${SESSION} was no longer pending at its deadline (deadline-passed)`]);
  });

  it('drain calls the port with the ids, logs only what stays owed, and is silent when nothing does', async () => {
    const p = portOf();
    expect(await go(p, { kind: 'drain', ids: ['a-old', 'b-old'] })).toEqual([]);
    expect(p.drain).toHaveBeenCalledWith(['a-old', 'b-old']);
    untouched(p, 'drain');
    const owing = portOf({ drain: vi.fn(async () => ({ stopped: ['a-old'], owed: ['b-old', 'c-old'] })) });
    expect(await go(owing, { kind: 'drain', ids: ['a-old', 'b-old', 'c-old'] }))
      .toEqual(['ccrc-server: overlord attempt: b-old, c-old still owed a stop']);
  });

  it('none calls nothing and logs nothing', async () => {
    const p = portOf();
    expect(await go(p, { kind: 'none' })).toEqual([]);
    untouched(p, null);
  });

  it('a port that throws is logged by the arm\'s name and never thrown', async () => {
    const boom = (): never => { throw new Error('the database is locked'); };
    const arms: [AttemptAction, Partial<OverlordAttemptPort>][] = [
      [{ kind: 'resettle', sessionId: SESSION, startId: 3 }, { resettle: async () => boom() }],
      [{ kind: 'expire', sessionId: SESSION, outcome: 'deadline-passed' }, { expire: async () => boom() }],
      [{ kind: 'drain', ids: ['a-old'] }, { drain: async () => boom() }],
    ];
    for (const [a, over] of arms) {
      expect(await go(portOf(over), a), a.kind).toEqual([`ccrc-server: overlord attempt: ${a.kind} failed: the database is locked`]);
    }
    const odd = portOf({ expire: async () => { throw 'a bare string'; } });
    expect(await go(odd, { kind: 'expire', sessionId: SESSION, outcome: 'deadline-passed' }))
      .toEqual(['ccrc-server: overlord attempt: expire failed: a bare string']);
  });
});

// ---- Wave 356, the renewal degrade recurrence: one case per cause, each from its generation's recorded order, and the late
// proof's edge out of `degraded`.

/** Readings that carry the session's process start (the clearing re-measure's fact), over `hardCap`. */
/** A clearing generation's readings: its process start, and the registry's hibernated marker (measured absent unless given). */
const withProcess = (startedAt: number | null, drain: DrainRead = HELD,
  hibernatedAt: GenReadings['hibernatedAt'] = { kind: 'measured', value: null }): GenReadings => ({ ...hardCap(drain), processStartedAt: startedAt, hibernatedAt });
const ITEMS_OF = (n: number): string => `SELECT id, state FROM operator_items WHERE title LIKE 'Renewal of lane-a-project-a (generation ${n}) degraded%' ORDER BY id`;

/** A hard renewal of n=1 whose fresh conversation starts and mints n=2 at `carded`, and never reads its card before the
 *  deadline: degraded with its item (the 1048 shape, read half done but late). */
async function cardedThenDegraded(): Promise<Fx> {
  const f = await atRest();
  await f.cycle(() => hardCap());
  f.t.advance(PERIOD);
  await f.cycle(() => hardCap());
  f.t.advance(PERIOD);
  await f.cycle();
  const carded = f.gen();
  expect(carded).toMatchObject({ n: 2, state: 'carded' });
  f.t.advance(carded.deadlineAt! - f.t.ports.clock.wall());
  await f.cycle();
  expect(f.gen()).toMatchObject({ n: 2, state: 'degraded', proven: false });
  expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  return f;
}

/** The late proof: the session reads its current card in the stay, the start round opens, and the session answers it. */
async function proveLate(f: Fx, grade: 'pass' | 'fail'): Promise<void> {
  f.t.advance(PERIOD);
  readCard(f);
  f.t.advance(1_000);
  const opened = await f.cycle();
  const round = f.s.openProbeRound(COORD);
  expect(round.ok && round.rows.length > 0 && round.rows.every((q) => q.kind === 'start')).toBe(true);
  expect(opened.planned.filter((p) => p.act.kind === 'start-probe')).toEqual([]);
  answer(f, grade);
  f.t.advance(1_000);
  await f.cycle();
}

describe('wave 356, cause A: every live mint has its first prompt, not only a renewed one (1048, 1023)', () => {
  it('a start nobody renewed (a swap\'s resume of the same conversation) is sent to its card at the mint, not first at the nudge point', async () => {
    const f = await atRest();
    // The recorded order: the swap moved the session and resumed its conversation; no renewal was walking.
    f.start('resume', U1);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
    // The re-nudge still comes once, at its nudge point.
    f.t.advance(f.gen().enteredAt + CARDED_NUDGE_AT_MS - f.t.ports.clock.wall());
    await f.cycle();
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`, `${COORD}: renewal-first-prompt`]);
  });

  it('a fresh start nobody renewed is sent to its card at the mint too', async () => {
    const f = await atRest();
    f.start('startup', U2);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'carded' });
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
  });

  it('a coordinator\'s first generation (minted after its run opened) is sent to its card at the mint', async () => {
    const f = fx();
    f.s.db.exec('DELETE FROM runs');
    f.start('startup', U1);
    await f.cycle();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [] });
    f.s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1, 'work')").run(COORD);
    f.t.advance(PERIOD);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 1, state: 'carded' });
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
  });

  it('a shadow pass mints and prompts nobody', async () => {
    const f = fx(false);
    f.start('startup', U1);
    const r = await f.cycle();
    expect(r.planned.filter((p) => p.act.kind === 'first-prompt')).toEqual([]);
    expect(f.host.delivered).toEqual([]);
  });
});

describe('wave 357, fix B: the first prompt is typed once', () => {
  const firstPrompts = (planned: readonly PlannedAct[]): PlannedAct[] => planned.filter((p) => p.act.kind === 'first-prompt');

  it('two starts of one session in one batch: one first prompt is planned, for the newer generation only', async () => {
    const f = await atRest();
    f.start('startup', U2);
    f.start('startup', U3);
    const r = f.pass();
    expect(f.gen()).toMatchObject({ n: 3, state: 'carded' });
    expect(firstPrompts(r.planned).map((p) => p.target.n)).toEqual([3]);
    await f.act(r.planned);
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
  });

  it('the act re-reads: a first prompt planned for a generation a later mint ended is not typed', async () => {
    const f = await atRest();
    f.start('startup', U2);
    const first = f.pass();
    expect(firstPrompts(first.planned).map((p) => p.target.n)).toEqual([2]);
    f.t.advance(PERIOD);
    f.start('startup', U3);
    const second = f.pass();
    await f.act(firstPrompts(first.planned));
    expect(f.host.delivered).toEqual([]);
    expect(f.logs.some((l) => l.includes('n=2') && l.includes('no longer the live carded one'))).toBe(true);
    await f.act(second.planned);
    expect(f.host.delivered).toEqual([`${COORD}: renewal-first-prompt`]);
  });

  it('wave 357 fix round 1, F4: a store that cannot be read is told apart from a generation that is gone: logged as the read, counted failed', async () => {
    const f = await atRest();
    f.start('startup', U2);
    const r = f.pass();
    // The acts' store, with its live read failing: the generation is still live, only the read failed.
    const blind = Object.assign(Object.create(f.s) as CoordStore, { liveGenerations: () => ({ ok: false as const, detail: 'disk gone' }) });
    const counts = await runRenewalActs({ coord: blind, host: f.host, now: () => f.t.ports.clock.wall(), log: (l) => f.logs.push(l),
      memo: new Set(), mail: () => true }, firstPrompts(r.planned));
    expect(f.host.delivered).toEqual([]);
    expect(counts).toMatchObject({ failed: 1, skipped: 0 });
    expect(f.logs.some((l) => l.includes('could not be read') && l.includes('disk gone'))).toBe(true);
    expect(f.logs.some((l) => l.includes('no longer the live carded one'))).toBe(false);
  });

  /** The acts' store with its live read failing (F4's): the generation is still live, only the read failed. */
  const blindOf = (f: Fx): CoordStore => Object.assign(Object.create(f.s) as CoordStore, { liveGenerations: () => ({ ok: false as const, detail: 'disk gone' }) });
  const runBlind = (f: Fx, planned: readonly PlannedAct[]) => runRenewalActs({ coord: blindOf(f), host: f.host, now: () => f.t.ports.clock.wall(),
    log: (l) => f.logs.push(l), memo: new Set(), mail: () => true }, planned);

  it('wave 358 (review 5622 F2): an unreadable store at the hold-off act is logged as the read and counted failed, never as a generation gone', async () => {
    const f = await atRest();
    f.start('startup', U2);
    const target = f.pass().planned[0]!.target;
    const counts = await runBlind(f, [{ target, act: { kind: 'set-hold-off' } }]);
    expect(counts).toMatchObject({ failed: 1, skipped: 0 });
    expect(f.logs.some((l) => l.includes('the hold-off could not be set: the generation could not be read (disk gone)'))).toBe(true);
    expect(f.logs.some((l) => l.includes('no longer live'))).toBe(false);
  });

  it('wave 358 (review 5622 F2): an unreadable store at the renew answer\'s feed is logged as the read and counted failed, never folded into "moved on"', async () => {
    const f = await atRest();
    // A hard due drains the generation, and the next pass clears it: one `renew` planned, its acts not yet taken.
    f.pass(() => hardCap());
    f.t.advance(PERIOD);
    const planned = f.pass(() => hardCap()).planned.filter((p) => p.act.kind === 'renew');
    expect(planned).toHaveLength(1);
    expect(f.gen().state).toBe('clearing');
    // Blind only once the call is made (wave 360): a store unreadable at the pre-call re-read makes no call at all, which
    // `continuity-renewal-call-off-serialiser.test.ts` pins; this case pins the feed after the call.
    const blindAfterCall = Object.assign(Object.create(f.s) as CoordStore, {
      liveGenerations: () => (f.host.renews.length > 0 ? { ok: false as const, detail: 'disk gone' } : f.s.liveGenerations()) });
    const counts = await runRenewalActs({ coord: blindAfterCall, host: f.host, now: () => f.t.ports.clock.wall(),
      log: (l) => f.logs.push(l), memo: new Set(), mail: () => true }, planned);
    expect(f.host.renews).toHaveLength(1);
    expect(counts).toMatchObject({ renewed: 1, failed: 1 });
    expect(f.logs.some((l) => l.includes('try 1\'s answer was not fed: the generation could not be read (disk gone)'))).toBe(true);
    expect(f.logs.some((l) => l.includes('moved on'))).toBe(false);
  });

  it('wave 358 (review 5622 F3): a seal whose window cannot be read logs the read with its detail, never a failed write, at both callers', async () => {
    const f = await atRest();
    const run = (over: Partial<CoordStore>, planned: readonly PlannedAct[]) => runRenewalActs({
      coord: Object.assign(Object.create(f.s) as CoordStore, over), host: f.host, now: () => f.t.ports.clock.wall(),
      log: (l) => f.logs.push(l), memo: new Set(), mail: () => true }, planned);
    const columnGone = { checkpointedEntryOf: () => ({ ok: false as const, detail: 'column gone' }) };
    const episodeGone = { checkpointedEntryOf: () => ({ ok: true as const, at: null }), renewEpisodeBefore: () => ({ ok: false as const, detail: 'episode gone' }) };
    const assemble = (): PlannedAct[] => [{ target: { genId: f.gen().id, identity: COORD, sessionId: COORD, role: 'coordinator', n: f.gen().n,
      startId: f.gen().startId, cls: 'soft', episode: f.t.ports.clock.wall() }, act: { kind: 'assemble-checkpoint' } }];
    // The act at the step into checkpointed: the stored entry's read fails, then (no entry stored) the episode's.
    expect(await run(columnGone, assemble())).toMatchObject({ failed: 1 });
    expect(await run(episodeGone, assemble())).toMatchObject({ failed: 1 });
    expect(f.logs).toEqual([
      `ccrc-server: renewal: ${COORD} n=1: the checkpoint was not sealed: its window could not be read (column gone)`,
      `ccrc-server: renewal: ${COORD} n=1: the checkpoint was not sealed: its window could not be read (episode gone)`,
    ]);
    expect(f.s.db.prepare('SELECT COUNT(*) AS n FROM continuity_checkpoints').get()).toEqual({ n: 0 });
    // The renew's seal: the renewal goes on, and the line says the read failed.
    f.logs.length = 0;
    f.pass(() => hardCap());
    f.t.advance(PERIOD);
    const renew = f.pass(() => hardCap()).planned.filter((p) => p.act.kind === 'renew');
    expect(await run(columnGone, renew)).toMatchObject({ renewed: 1 });
    expect(f.logs.filter((l) => l.includes('checkpoint'))).toEqual([
      `ccrc-server: renewal: ${COORD} n=1: the checkpoint was not sealed before the renewal: its window could not be read (column gone)`,
    ]);
  });

  it('the act re-reads: a generation that left carded before the act gets no first prompt', async () => {
    const f = await atRest();
    f.start('startup', U2);
    const r = f.pass();
    const g = f.gen();
    expect(f.s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, f.t.ports.clock.wall()).changed).toBe(true);
    await f.act(r.planned);
    expect(f.host.delivered).toEqual([]);
  });

  it('the Overlord: a session the designation\'s own start already prompted is not prompted again by the mint', async () => {
    const f = await atRest();
    f.start('startup', U2);
    const r = f.pass();
    const asked: string[] = [];
    const run = (prompted: boolean) => runRenewalActs({
      coord: f.s, host: f.host, now: () => f.t.ports.clock.wall(), log: (l) => f.logs.push(l), memo: new Set(),
      mail: () => true, designationPrompted: (id) => { asked.push(id); return prompted; },
    }, firstPrompts(r.planned).map((p) => ({ ...p, target: { ...p.target, role: 'overlord' as const } })));
    await run(true);
    expect(asked).toEqual([COORD]);
    expect(f.host.delivered).toEqual([]);
    expect(f.logs.some((l) => l.includes('the designation\'s own start sent it'))).toBe(true);
    // Not prompted by the designation (a swap's resume of the Overlord): the mint's first prompt is typed.
    await run(false);
    expect(f.host.delivered).toEqual([`${COORD}: overlord-first-prompt`]);
  });

  it('wave 357 fix round 1, F3: the door\'s prompt covers the generation its start minted, never the renewal that ends it inside the window', async () => {
    const { recordFirstPrompts } = await import('../src/coord/overlordStartSteps.js');
    const f = await atRest();
    const rec = recordFirstPrompts({ deliver: async () => ({ kind: 'sent' }) }, () => f.t.ports.clock.wall());
    const run = (planned: readonly PlannedAct[]) => runRenewalActs({
      coord: f.s, host: f.host, now: () => f.t.ports.clock.wall(), log: (l) => f.logs.push(l), memo: new Set(),
      mail: () => true, designationPrompted: rec.prompted,
    }, firstPrompts(planned).map((p) => ({ ...p, target: { ...p.target, role: 'overlord' as const } })));
    // A door's Restart: its start mints the next generation, and the door types the first prompt itself.
    f.start('startup', U2);
    expect(await rec.host.deliver(COORD, 'overlord-first-prompt')).toEqual({ kind: 'sent' });
    const doorMint = f.pass();
    await run(doorMint.planned);
    expect(f.host.delivered).toEqual([]);
    // The door's generation falls due by resumed-long at once and renews 60 s later, inside the door's window: the renewal's
    // fresh conversation is a generation the door never prompted, so its first prompt is typed.
    f.t.advance(60_000);
    f.start('startup', U3);
    const renewalMint = f.pass();
    expect(firstPrompts(renewalMint.planned).map((p) => p.target.n)).toEqual([3]);
    await run(renewalMint.planned);
    expect(f.host.delivered).toEqual([`${COORD}: overlord-first-prompt`]);
  });

  it('the designation\'s record: a sent Overlord first prompt is remembered for the pending window, a refused one is not', async () => {
    const { recordFirstPrompts, PENDING_DEADLINE_MS } = await import('../src/coord/overlordStartSteps.js');
    let now = 1_000;
    let answer: DeliverResult = { kind: 'sent' };
    const typed: string[] = [];
    const rec = recordFirstPrompts({ deliver: async (id, p) => { typed.push(`${id}: ${p}`); return answer; } }, () => now);
    expect(rec.prompted('body-a', 1)).toBe(false);
    expect(await rec.host.deliver('body-a', 'overlord-first-prompt')).toEqual({ kind: 'sent' });
    expect(typed).toEqual(['body-a: overlord-first-prompt']);
    expect(rec.prompted('body-a', 1)).toBe(true);
    expect(rec.prompted('body-b', 1)).toBe(false);
    // Bound to the first generation that asked (fix round 1, F3): another generation of the session is not covered.
    expect(rec.prompted('body-a', 2)).toBe(false);
    now += PENDING_DEADLINE_MS;
    expect(rec.prompted('body-a', 1)).toBe(true);
    now += 1;
    expect(rec.prompted('body-a', 1)).toBe(false);
    answer = { kind: 'refused', reason: 'a dialog' };
    await rec.host.deliver('body-b', 'overlord-first-prompt');
    expect(rec.prompted('body-b', 1)).toBe(false);
  });
});

describe('wave 356, cause B: a lost answer re-measured at the clearing deadline (1046)', () => {
  /** The recorded order: a soft renewal, its handover not fresh (checkpointed's full deadline), then every try's answer lost. */
  async function softClearingLost(): Promise<{ f: Fx; episode: number }> {
    const f = await atRest();
    const g = f.gen();
    f.host.answers = Array.from({ length: 10 }, () => ({ kind: 'unreachable', detail: 'link down' }) as RenewResult);
    f.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, f.t.ports.clock.wall());
    await f.cycle(() => hardCap());
    expect(f.gen().state).toBe('checkpointed');
    f.t.advance(STATE_DEADLINE_S.checkpointed * 1000);
    await f.cycle(() => hardCap(HELD));
    const clearing = f.gen();
    expect(clearing.state).toBe('clearing');
    return { f, episode: clearing.enteredAt };
  }
  const toDeadline = async (f: Fx, startedAt: number | null, hibernatedAt?: GenReadings['hibernatedAt']): Promise<void> => {
    for (let i = 0; i < 8 && f.gen().state === 'clearing'; i += 1) { f.t.advance(PERIOD); await f.cycle(() => withProcess(startedAt, HELD, hibernatedAt)); }
  };

  it('fix round 1 (F1): a roll ccd stopped part-way (its hibernated marker written in the episode, the old process still running) degrades with its item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - 3_600_000, { kind: 'measured', value: episode + 10_000 });
    expect(f.gen()).toMatchObject({ n: 1, state: 'degraded', proven: false });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('fix round 1 (F1), control: a hibernated marker from before the episode is an earlier sleep: the kept process is back to active, no item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - 3_600_000, { kind: 'measured', value: episode - 3_000_000 });
    expect(f.gen()).toMatchObject({ n: 1, state: 'active', proven: true, hostEnded: false });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([]);
  });

  it('fix round 2 (F4): a hibernated marker at exactly one lane period before the episode is the margin\'s, so the roll began: degraded with its item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - 3_600_000, { kind: 'measured', value: episode - RENEWAL_LANE_PERIOD_MS });
    expect(f.gen()).toMatchObject({ n: 1, state: 'degraded', proven: false });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('fix round 1 (F1), control: a hibernated marker that could not be measured proves nothing: degraded with its item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - 3_600_000, { kind: 'unmeasured', why: 'no registry row' });
    expect(f.gen()).toMatchObject({ state: 'degraded' });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toHaveLength(1);
  });

  it('the process that ran before clearing still runs at the deadline: back to active with a hold-off, and no item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - 3_600_000);
    expect(f.gen()).toMatchObject({ n: 1, state: 'active', proven: true, hostEnded: false });
    expect(f.gen().holdOffUntilObservedMs).toBe(f.gen().observed.ms + HOLD_OFF_MS);
    expect(f.host.renews.length).toBeGreaterThan(1);
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([]);
  });

  it('control: a process started after the episode began (a fresh one) still degrades with its item', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode + 5_000);
    expect(f.gen()).toMatchObject({ n: 1, state: 'degraded', proven: false });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('control: a process start that could not be measured proves nothing: degraded with its item', async () => {
    const { f } = await softClearingLost();
    await toDeadline(f, null);
    expect(f.gen()).toMatchObject({ state: 'degraded' });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toHaveLength(1);
  });

  it('control: a process younger than one lane period at the episode\'s start is not read as the old one', async () => {
    const { f, episode } = await softClearingLost();
    await toDeadline(f, episode - PERIOD + 1);
    expect(f.gen()).toMatchObject({ state: 'degraded' });
  });

  it('a try claimed and never answered, the old process still running: back, not degraded (the unknown half re-measured)', async () => {
    const f = await atRest();
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    const r = f.pass(() => hardCap());
    expect(r.planned.map((p) => p.act)).toEqual([{ kind: 'renew', try: 1 }]);
    const g = f.gen();
    expect(f.s.claimRenewCall({ generationId: g.id, episode: g.enteredAt, try: 1 }, f.t.ports.clock.wall())).toEqual({ ok: true, claimed: true });
    f.t.advance(g.deadlineAt! - f.t.ports.clock.wall());
    await f.cycle(() => withProcess(g.enteredAt - 3_600_000));
    expect(f.gen()).toMatchObject({ state: 'active', proven: true });
  });

  /** The gather's ports for the hard-cap coordinator in `clearing`, its process started an hour before the episode; `listed` is
   *  the marker as the tick's one listing read it, `again` the one row read after the process start, `order` what was asked. */
  const clearingPorts = (episode: number, listed: GenReadings['hibernatedAt'], again: GenReadings['hibernatedAt'], order: string[]) => ({
    usage: async () => usage(260_000, 1_000_000), eventsStamp: async () => ({ ok: false, reason: 'absent' }) as never,
    journalStamp: async () => ({ ok: false, reason: 'absent' }) as never, compactions: async () => ({ kind: 'absent' }) as never,
    turnMark: async () => ({ ok: false, reason: 'absent' }) as never, release: async () => ({ kind: 'none' }) as never, drainOf: async () => HELD,
    processStartedAt: async () => { order.push('process'); return episode - 3_600_000; },
    hibernatedAt: async () => { order.push('listing'); return listed!; },
    hibernatedAtAgain: async () => { order.push('again'); return again!; },
  });

  it('wave 357, fix C: a marker ccd writes between the listing and the process read is seen at the clearing deadline: degraded, not kept', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const { f, episode } = await softClearingLost();
    const g = f.gen();
    f.t.advance(g.deadlineAt! - f.t.ports.clock.wall());
    const order: string[] = [];
    // The tick's listing was made before ccd wrote the marker; the row read after the process start finds it, from the episode.
    const ports = clearingPorts(episode, { kind: 'measured', value: null }, { kind: 'measured', value: episode + 10_000 }, order);
    const got = await gatherGenerationReadings(f.s, ports, new Map(), f.t.ports.clock.wall());
    expect(order.indexOf('again')).toBeGreaterThan(order.indexOf('process'));
    expect(got.get(g.id)?.hibernatedAt).toEqual({ kind: 'measured', value: episode + 10_000 });
    await f.cycle((x) => got.get(x.id));
    expect(f.gen()).toMatchObject({ n: 1, state: 'degraded', proven: false });
    expect(f.s.db.prepare(ITEMS_OF(1)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('wave 357, fix C, control: the second read finds no marker either: the kept process is back to active', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const { f, episode } = await softClearingLost();
    const g = f.gen();
    f.t.advance(g.deadlineAt! - f.t.ports.clock.wall());
    const got = await gatherGenerationReadings(f.s, clearingPorts(episode, { kind: 'measured', value: null }, { kind: 'measured', value: null }, []),
      new Map(), f.t.ports.clock.wall());
    await f.cycle((x) => got.get(x.id));
    expect(f.gen()).toMatchObject({ n: 1, state: 'active', proven: true });
  });

  it('wave 357, fix C: the row is read again only near the clearing deadline, never earlier in the episode', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const { f, episode } = await softClearingLost();
    const order: string[] = [];
    const got = await gatherGenerationReadings(f.s, clearingPorts(episode, { kind: 'measured', value: null }, { kind: 'measured', value: 1 }, order),
      new Map(), f.t.ports.clock.wall());
    expect(order).toEqual(['process', 'listing']);
    expect(got.get(f.gen().id)?.hibernatedAt).toEqual({ kind: 'measured', value: null });
  });

  it('the gather reads the process start and the hibernated marker of a clearing generation', async () => {
    const { gatherGenerationReadings } = await import('../src/continuity/generationsLane.js');
    const { f } = await softClearingLost();
    const asked: string[] = [];
    const ports = {
      usage: async () => usage(1, 10), eventsStamp: async () => ({ ok: false, reason: 'absent' }) as never,
      journalStamp: async () => ({ ok: false, reason: 'absent' }) as never, compactions: async () => ({ kind: 'absent' }) as never,
      turnMark: async () => ({ ok: false, reason: 'absent' }) as never,
      processStartedAt: async (id: string) => { asked.push(id); return 1234; }, release: async () => ({ kind: 'none' }) as never,
      hibernatedAt: async (id: string) => { asked.push(`sleep:${id}`); return { kind: 'measured', value: 5678 } as const; },
    };
    const got = await gatherGenerationReadings(f.s, ports, new Map());
    expect(asked).toEqual([COORD, `sleep:${COORD}`]);
    expect(got.get(f.gen().id)?.processStartedAt).toBe(1234);
    expect(got.get(f.gen().id)?.hibernatedAt).toEqual({ kind: 'measured', value: 5678 });
    // A gather with no marker port reads the marker as unmeasured, which feeds nothing.
    const bare = await gatherGenerationReadings(f.s, { ...ports, hibernatedAt: undefined }, new Map());
    expect(bare.get(f.gen().id)?.hibernatedAt).toEqual({ kind: 'unmeasured', why: 'hibernated marker not read' });
  });
});

describe('wave 356, the late proof: a degraded generation that proves itself leaves degraded and settles its open item', () => {
  it('a late card read and a late passed start round: active and proven, the item settled once with the proof in words', async () => {
    const f = await cardedThenDegraded();
    await proveLate(f, 'pass');
    expect(f.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    const items = f.s.db.prepare(ITEMS_OF(2)).all() as { id: number; state: string }[];
    expect(items).toEqual([{ id: expect.any(Number), state: 'done' }]);
    const ev = f.s.db.prepare("SELECT act, actor, note FROM operator_item_events WHERE itemId = ? AND act = 'settle'").all(items[0]!.id);
    expect(ev).toEqual([{ act: 'settle', actor: 'ccrc', note: expect.stringMatching(/proved the session itself after the renewal degraded: its conversation read its current card by .* and passed a start round at /) }]);
    expect(f.logs.some((l) => /n=2: it proved itself late, so item \d+ was settled/.test(l))).toBe(true);
    // Settled once: later passes settle and raise nothing.
    for (let i = 0; i < 3; i += 1) { f.t.advance(PERIOD); await f.cycle(); }
    expect(f.s.db.prepare("SELECT COUNT(*) AS c FROM operator_item_events WHERE act = 'settle'").get()).toEqual({ c: 1 });
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: items[0]!.id, state: 'done' }]);
  });

  it('the start round of the stay is announced a lane period after it opened, once', async () => {
    const f = await cardedThenDegraded();
    f.t.advance(PERIOD);
    readCard(f);
    f.t.advance(1_000);
    await f.cycle();
    f.t.advance(PERIOD);
    const r = await f.cycle();
    expect(r.planned.filter((p) => p.act.kind === 'start-probe')).toHaveLength(1);
    expect(f.mails.filter((m) => m.startsWith(`${COORD} ${SPOT_PROBE_SUBJECT}: `))).toHaveLength(1);
  });

  it('the same proof with the item ticked by the operator settles nothing: the item stays checking, the generation is active', async () => {
    const f = await cardedThenDegraded();
    const [{ id }] = f.s.db.prepare(ITEMS_OF(2)).all() as { id: number }[];
    expect(f.s.moveItem(id!, 'tick', 'operator', { answer: null }, f.t.ports.clock.wall(), { programmeHasOpenRun: true }).ok).toBe(true);
    await proveLate(f, 'pass');
    expect(f.gen()).toMatchObject({ state: 'active', proven: true });
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id, state: 'checking' }]);
    expect(f.s.db.prepare("SELECT COUNT(*) AS c FROM operator_item_events WHERE act = 'settle'").get()).toEqual({ c: 0 });
  });

  it('a dismissed item and a confirmed one are left as they are', async () => {
    for (const close of ['dismiss', 'confirm'] as const) {
      const f = await cardedThenDegraded();
      const [{ id }] = f.s.db.prepare(ITEMS_OF(2)).all() as { id: number }[];
      const now = f.t.ports.clock.wall();
      if (close === 'dismiss') expect(f.s.moveItem(id!, 'dismiss', 'operator', {}, now, { programmeHasOpenRun: false }).ok).toBe(true);
      else confirmItem(f, id!);
      await proveLate(f, 'pass');
      expect(f.gen().state, close).toBe('active');
      expect(f.s.db.prepare(ITEMS_OF(2)).all(), close).toEqual([{ id, state: close === 'dismiss' ? 'dismissed' : 'done' }]);
      expect(f.s.db.prepare("SELECT COUNT(*) AS c FROM operator_item_events WHERE act = 'settle'").get(), close).toEqual({ c: 0 });
      // Fix round 1 (m2): a settle that finds no open item says where it looked.
      expect(f.logs.some((l) => l.includes('it proved itself late; programme prog-a holds no open item titled "Renewal of lane-a-project-a (generation 2) degraded…", so nothing was settled')), close).toBe(true);
    }
  });

  it('exit 6\'s "stopped its unit" item is never settled', async () => {
    const f = await cardedThenDegraded();
    const unit = 'Renewal of lane-a-project-a (generation 2) stopped its unit: ccd could not end the conversation';
    f.s.raiseItem({ program: 'prog-a', runId: null, raisedBy: COORD, kind: 'do', title: unit, why: 'w', how: ['h'], options: null,
      neededBy: 'soon', soonLabel: 'renewal', secretSlot: null, operatorClass: 'O5' }, f.t.ports.clock.wall(), 'ccrc');
    await proveLate(f, 'pass');
    expect(f.gen().state).toBe('active');
    expect(f.s.db.prepare('SELECT state FROM operator_items WHERE title = ?').all(unit)).toEqual([{ state: 'open' }]);
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'done' }]);
  });

  it('a generation that never proves itself keeps its item: a failed late round leaves it degraded, and a card read alone proves nothing', async () => {
    const f = await cardedThenDegraded();
    await proveLate(f, 'fail');
    expect(f.gen()).toMatchObject({ state: 'degraded', proven: false });
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
    // No new round opens until the card is read again after the failed one was answered.
    for (let i = 0; i < 3; i += 1) { f.t.advance(PERIOD); await f.cycle(); }
    expect(f.s.openProbeRound(COORD)).toMatchObject({ ok: true, rows: [] });
    expect(f.gen().state).toBe('degraded');
    // A read again opens one more, and its pass proves it.
    await proveLate(f, 'pass');
    expect(f.gen()).toMatchObject({ state: 'active', proven: true });
  });

  it('a card read before the stay opens no round: only a read made while degraded proves it late', async () => {
    const f = await atRest();
    // The conversation read its card while it worked, then a renewal degraded it with that read still its newest.
    readCard(f);
    f.t.advance(PERIOD);
    f.host.answers = [{ kind: 'wake-failed' }];
    await f.cycle(() => hardCap());
    f.t.advance(PERIOD);
    await f.cycle(() => hardCap());
    expect(f.gen()).toMatchObject({ n: 1, state: 'degraded' });
    for (let i = 0; i < 3; i += 1) { f.t.advance(PERIOD); await f.cycle(() => hardCap(HELD)); }
    expect(f.s.openProbeRound(COORD)).toMatchObject({ ok: true, rows: [] });
    expect(f.gen().state).toBe('degraded');
  });

  // Fix round 1 (F7 b). LI: the late round's empty-compose path, fed with its proof (mutant LI, `startPassedEvent(eff.state,
  // undefined)` there, leaves the generation degraded). LJ: only a read of the CURRENT card opens the late round (mutant LJ,
  // `cardReadCurrent: true`, opens one over a superseded read).
  it('LI: a late card with nothing to ask over a measured snapshot proves the stay on the read\'s pass: active, the item settled', async () => {
    const f = await cardedThenDegraded();
    f.t.advance(PERIOD);
    readCard(f, f.t.ports.clock.wall(), { ...SNAPSHOT_FACTS, runs: { kind: 'read', value: [] }, itemsRaised: { kind: 'read', value: [] } });
    f.t.advance(1_000);
    await f.cycle();
    expect(f.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    expect(f.s.openProbeRound(COORD)).toMatchObject({ ok: true, rows: [] });
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'done' }]);
    expect(f.logs.some((l) => /n=2: it proved itself late, so item \d+ was settled/.test(l))).toBe(true);
  });

  it('LJ: a read in the stay of a card that a newer one replaced opens no round: degraded with its item', async () => {
    const f = await cardedThenDegraded();
    f.t.advance(PERIOD);
    const at = f.t.ports.clock.wall();
    const facts = snapshotFactsJson(SNAPSHOT_FACTS);
    const older = { id: 'snap-lj-older', hash: `${'d'.repeat(60)}0001` };
    const newer = { id: 'snap-lj-newer', hash: `${'d'.repeat(60)}0002` };
    expect(f.s.insertSnapshot({ id: older.id, sessionId: COORD, at, facts, hash: older.hash }).ok).toBe(true);
    expect(f.s.insertSnapshot({ id: newer.id, sessionId: COORD, at: at + 1, facts, hash: newer.hash }).ok).toBe(true);
    expect(f.s.insertCardRead({ sessionId: COORD, uuid: f.registry[0]!.uuid!, snapshotId: older.id, hash: older.hash, pages: 1, at: at + 2 }).ok).toBe(true);
    for (let i = 0; i < 3; i += 1) { f.t.advance(PERIOD); await f.cycle(); }
    expect(f.s.openProbeRound(COORD)).toMatchObject({ ok: true, rows: [] });
    expect(f.gen()).toMatchObject({ n: 2, state: 'degraded' });
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('no card read in the stay opens no round: the generation stays degraded with its item', async () => {
    const f = await cardedThenDegraded();
    for (let i = 0; i < 4; i += 1) { f.t.advance(PERIOD); await f.cycle(); }
    expect(f.s.openProbeRound(COORD)).toMatchObject({ ok: true, rows: [] });
    expect(f.gen().state).toBe('degraded');
    expect(f.s.db.prepare(ITEMS_OF(2)).all()).toEqual([{ id: expect.any(Number), state: 'open' }]);
  });

  it('a settled item still stands for its stay (renewalItemStanding, the one decider): a later pass in that stay raises nothing', async () => {
    const f = await cardedThenDegraded();
    const stay = f.gen().enteredAt;
    const g = f.gen();
    await proveLate(f, 'pass');
    const prefix = renewalItemPrefix(COORD, 2);
    expect(renewalItemStanding(f.s.itemsTitledFrom('prog-a', COORD, prefix), prefix, stay)).toBe(true);
    // A pass that still reads the stay (the generation put back into it by hand): no raise is planned for it.
    f.s.db.prepare("UPDATE continuity_generations SET state = 'degraded', enteredAt = ? WHERE id = ?").run(stay, g.id);
    f.t.advance(PERIOD);
    expect(raises(f.pass())).toEqual([]);
  });
});
