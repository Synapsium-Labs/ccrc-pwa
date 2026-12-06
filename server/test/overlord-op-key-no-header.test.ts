// Overlord W2, act rows A, part two (the operation key; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md`
// Tasks A4 and A5): THE NO-HEADER WALK. Every Overlord door row of `OVERLORD_DOORS`, called through the real gate runner with no
// operation-key header, in five situations each, answers exactly what `main` answered before the key existed. Pinned by
// measurement on `main` at ec0c856580 (the brief's rule 2: no answer changes for a caller that sends no key, on any door that
// exists today); the commits that add the key change only this file's imports.
//
// The runner is real, and so are the stores behind the fence (the act key, the counter, the fence refusals) and the witness
// (`continuity/witnessPorts.ts` over real hook reports and witness checks), so a retry of a passing write meets a used witness
// for real and the unwitnessed count is the store's own. The designation, the ladder, the card read and the server's words are
// fixed fakes that let every step pass.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { issueActKey } from '../src/continuity/actKeyStore.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { OVERLORD_DOORS } from '../src/coord/overlordDoors.js';
import { overlordGateRun, type OverlordGateDeps } from '../src/coord/overlordGateRun.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from '../src/coord/overlordGateStore.js';
import { insertHookReport, unwitnessedSince } from '../src/continuity/hookReportStore.js';
import { witnessPorts } from '../src/continuity/witnessPorts.js';
import { DOOR_WITNESS_CAP } from '../src/ccdargv.js';
import { NO_LADDER_AUTHORITY } from '../src/coord/overlordAuthorityJournal.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, WITNESS_KEY_HEADER } from '../../shared/continuity-door.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const BODY = 'lane-a-overlord';
const COORDINATOR = 'lane-a-project-a';
const INC = 'inc-1';
const DESIGNATED = {
  kind: 'designated', sessionId: BODY, term: 1,
  row: { bound: { sessionId: BODY, generation: INC }, pending: null, term: 1, designatedTerm: 1 },
} as unknown as DesignationRead;
const WORDS = ['continuity-v1', 'timers-v1', 'overlord-v1', 'overlord-readers-v1'];

let s: CoordStore;
let seq = 0;
beforeAll(() => { s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-opkey-noheader-'), '.ccrc', 'coord.db'))); });
afterAll(removeTmpFixtures);
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const t of ['overlord_fence_refusals', 'continuity_witness_checks', 'continuity_hook_reports']) s.db.exec(`DELETE FROM ${t}`);
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

const hex = (t: string): string => createHash('sha256').update(t).digest('hex');
/** The overlord identity's next generation with its own act key, its start received at `NOW + seq`. */
function fresh(): { gen: GenRow; key: string; startAt: number } {
  seq += 1;
  const key = hex(`key-${seq}`);
  const startAt = NOW + seq;
  const r0 = s.insertStart({ sessionId: BODY, reportId: `rr-${seq}`, uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: startAt, receivedAt: startAt, doorNonceSha256: null });
  if (!r0.ok) throw new Error('start not recorded');
  const live = s.liveGenerations();
  if (!live.ok) throw new Error(live.detail);
  const old = live.rows.find((g) => g.identity === 'overlord');
  const mint: MintInput = { identity: 'overlord', sessionId: BODY, role: 'coordinator', term: 1, rowIncarnation: null, startId: r0.id,
    startReportedAt: startAt, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000 + seq,
    proc: `p${seq}`, now: NOW };
  const m = s.mintGeneration(mint, old === undefined ? null : genExpectOf(old), true);
  if (!m.ok) throw new Error('not minted');
  // A fixture's walk done: the generation serves, so a door past step 9 reaches the fence and the witness.
  s.db.prepare("UPDATE continuity_generations SET state = 'active' WHERE id = ?").run(m.id);
  const after = s.liveGenerations();
  if (!after.ok) throw new Error(after.detail);
  const gen = after.rows.find((g) => g.id === m.id)!;
  const issued = issueActKey(s.db, { generationId: gen.id, nonceSha256: hex(`n-${seq}`), keySha256: hex(key), issuedAt: NOW });
  if (!issued.ok) throw new Error('key not issued');
  return { gen, key, startAt };
}

async function rig(): Promise<FastifyInstance> {
  let n = 0;
  const witness = witnessPorts({
    coord: s, fleetState: () => ({ ccdVerbs: [DOOR_WITNESS_CAP] }), journal: NO_LADDER_AUTHORITY,
    clock: { wall: () => NOW + 900 }, entropy: { hex: () => { n += 1; return String(n).padStart(32, '0'); } }, push: () => {},
  });
  const deps: OverlordGateDeps = {
    identity: {
      session: async (sessionId, uuid) => ({ ok: true, sessionId, uuid, actor: { kind: 'session', subject: sessionId } as never }),
      incarnation: async () => ({ kind: 'measured', incarnation: INC }) as never,
    },
    designation: () => DESIGNATED,
    authority: () => ({ kind: 'coherent' }),
    ladder: () => ({ kind: 'read', rung: { rung: 'full', operatorRung: 'full', binding: [], readBy: [] } }),
    generations: () => s.liveGenerations(),
    continuityLive: () => true,
    cardRead: () => ({ ok: true, read: { current: true } as never }),
    actKey: (g, k) => actKeyFact(s.db, g, k),
    counter: (g, c) => advanceCounterGuarded(s.db, g, c),
    ...witness,
    recordFenceRefusal: (r) => { recordFenceRefusal(s.db, r); },
    serverWords: () => WORDS,
    now: () => NOW + 900,
  };
  const run = overlordGateRun(deps);
  const app = Fastify({ logger: false });
  apps.push(app);
  app.post('/gate/:door/:id', async (req, reply) => {
    const q = req.query as { s?: string };
    const g = await run(req, reply, (req.params as { door: string }).door, { sessionId: q.s ?? BODY, uuid: 'u-1', uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    return { ok: true, gate: g.kind };
  });
  await app.ready();
  return app;
}

/** What one call left behind: its answer, and the witness checks and fence refusals the stores hold after it. */
interface Seen { status: number; answer: string; checks: string[]; fence: string[]; unwitnessed: number }
async function callOnce(app: FastifyInstance, door: string, h: Record<string, string>, who = BODY): Promise<Seen> {
  const res = await app.inject({ method: 'POST', url: `/gate/${door}/7?s=${who}`, headers: h, payload: { byId: who, byUuid: 'u-1', note: 'x' } });
  const j = JSON.parse(res.body) as { ok: boolean; gate?: string; error?: string; step?: string };
  const answer = j.ok ? `pass:${j.gate}` : `${j.error}@${j.step ?? '-'}`;
  const checks = (s.db.prepare('SELECT outcome, why FROM continuity_witness_checks ORDER BY id').all() as { outcome: string; why: string | null }[])
    .map((c) => `${c.outcome}:${c.why ?? '-'}`);
  const fence = (s.db.prepare('SELECT why FROM overlord_fence_refusals ORDER BY id').all() as { why: string }[]).map((f) => f.why);
  const u = unwitnessedSince(s.db, BODY, 0);
  return { status: res.statusCode, answer, checks, fence, unwitnessed: u.ok ? u.value : -1 };
}
const fenceHeaders = (gen: GenRow, key: string, counter: number, wk: string): Record<string, string> =>
  ({ [ACT_KEY_HEADER]: key, [ACT_GENERATION_HEADER]: String(gen.n), [ACT_COUNTER_HEADER]: String(counter), [WITNESS_KEY_HEADER]: wk });

/** The five situations, each on a fresh generation and a fresh witness. */
async function walk(door: string): Promise<Record<string, Seen | Seen[]>> {
  const app = await rig();
  const out: Record<string, Seen | Seen[]> = {};
  const witnessed = (): { h: (c: number) => Record<string, string> } => {
    const { gen, key, startAt } = fresh();
    const wk = hex(`wk-${door}-${seq}`);
    const r = insertHookReport(s.db, BODY, { kind: 'witness', key: wk, tool: `mcp__door__${door}`, agentId: null, at: startAt }, startAt);
    if (!r.ok) throw new Error('witness not stored');
    return { h: (c) => fenceHeaders(gen, key, c, wk) };
  };
  const reset = (): void => { for (const t of ['overlord_fence_refusals', 'continuity_witness_checks']) s.db.exec(`DELETE FROM ${t}`); };
  // 1. Every step passes.
  reset(); { const w = witnessed(); out.pass = await callOnce(app, door, w.h(1)); }
  // 2. The same call sent again with the counter one above: the witness it spent is used.
  reset(); { const w = witnessed(); out.retry = [await callOnce(app, door, w.h(1)), await callOnce(app, door, w.h(2)), await callOnce(app, door, w.h(3))]; }
  // 3. The same counter twice: a fork.
  reset(); { const w = witnessed(); out.fork = [await callOnce(app, door, w.h(1)), await callOnce(app, door, w.h(1))]; }
  // 4. No witness header at all.
  reset(); { const { gen, key } = fresh(); out.noWitness = await callOnce(app, door, { [ACT_KEY_HEADER]: key, [ACT_GENERATION_HEADER]: String(gen.n), [ACT_COUNTER_HEADER]: '1' }); }
  // 5. Another session.
  reset(); { const w = witnessed(); out.other = await callOnce(app, door, w.h(1), COORDINATOR); }
  return out;
}

/** What `main` answered at ec0c856580, door by door (measured, then written down). */
const P = (answer: string, checks: string[] = [], unwitnessed = 0, fence: string[] = []): Seen => ({ status: answer.startsWith('pass:') ? 200 : STATUS[answer.split('@')[0]!]!, answer, checks, fence, unwitnessed });
const STATUS: Record<string, number> = { unwitnessed: 409, 'stale-generation': 409, 'not-the-overlord': 403 };
const READ = { pass: P('pass:pass'), retry: [P('pass:pass'), P('pass:pass'), P('pass:pass')], fork: [P('pass:pass'), P('pass:pass')], noWitness: P('pass:pass') };
const WRITE = {
  pass: P('pass:pass', ['used:-']),
  retry: [P('pass:pass', ['used:-']), P('unwitnessed@7a', ['used:-', 'unwitnessed:used'], 1), P('unwitnessed@7a', ['used:-', 'unwitnessed:used', 'unwitnessed:used'], 2)],
  fork: [P('pass:pass', ['used:-']), P('stale-generation@7', ['used:-'], 0, ['fork'])],
  noWitness: P('unwitnessed@7a', ['unwitnessed:none'], 1),
};
const HOOK = P('pass:hook');
const REFUSED = P('not-the-overlord@1');
const EXPECTED: Record<string, Record<string, Seen | Seen[]>> = {
  card: { ...READ, other: HOOK },
  'card-record': { ...WRITE, other: HOOK },
  'notes-write': { ...WRITE, other: HOOK },
  'notes-read': { ...READ, other: HOOK },
  handover: { ...WRITE, other: HOOK },
  'probe-read': { ...READ, other: HOOK },
  'probe-answer': { ...WRITE, other: HOOK },
  'link-team': { ...WRITE, other: REFUSED },
  inbox: { ...WRITE, other: REFUSED },
  messages: { ...WRITE, other: REFUSED },
  acknowledge: { ...WRITE, other: REFUSED },
  history: { ...READ, other: REFUSED },
  sequence: { ...READ, other: REFUSED },
  board: { ...READ, other: REFUSED },
  // The reader doors (W2r PR 1, C94): unfenced views, as the board.
  docs: { ...READ, other: REFUSED },
  item: { ...READ, other: REFUSED },
  'programme-story': { ...READ, other: REFUSED },
  landing: { ...READ, other: REFUSED },
  feed: { ...READ, other: REFUSED },
  // The name pool's two (delegated rulings PR 13): fenced, as the inbox's reads.
  'name-pool-read': { ...WRITE, other: REFUSED },
  'name-pool': { ...WRITE, other: REFUSED },
  research: { ...WRITE, other: REFUSED }, // The shadow ask still consumes a fence and refuses other callers.
  'timer-set': { ...WRITE, other: HOOK },
  'timer-list': { ...READ, other: HOOK },
  'timer-cancel': { ...WRITE, other: HOOK },
};

describe('the no-header walk: every Overlord door, through the runner, answers as main did', () => {
  const doors = Object.entries(OVERLORD_DOORS).filter(([, r]) => r.group === 'overlord').map(([k]) => k);
  it('the walk covers every Overlord door row, and no more', () => {
    expect(doors.length).toBeGreaterThan(0);
    expect([...doors].sort()).toEqual(Object.keys(EXPECTED).sort());
  });
  for (const door of Object.keys(EXPECTED)) {
    it(`${door}: the five situations`, async () => {
      expect(await walk(door)).toEqual(EXPECTED[door]);
    });
  }
});
