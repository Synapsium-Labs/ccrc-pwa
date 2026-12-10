// A renewed coordinator keeps its programme, B1 (D-9495): the operator's tick of the
// server-minted item of a degraded renewal rebinds the renewed session's programme to the conversation the registry reads
// now, in the tick's transaction. Real server over a fixture HOME (`buildServer`, a real `CoordStore`), neutral names; the
// coordinator's own call is the box-token items list, answered 403 `not-your-programme` until the binding follows it.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { degradedItemTitle } from '../src/continuity/renewalActs.js';
import { RENEWAL_ITEM_SOON_LABEL } from '../src/continuity/renewalFeed.js';
import { genExpectOf, generationLineageOf, incarnationLineageOf } from '../src/continuity/continuityStore.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import type { GenerationOutcome } from '../../shared/continuity.js';
import type { MeasuredRead } from '../src/io.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

const OLD = 'u-lane-a';
const NEW = 'u-lane-a-renewed';
/** lane-a's registry row incarnation (`$REG/lane-a.generation`), and another one: the id reused by a recreated workspace. */
const INC = 'aaaaaaaa-0000-4000-8000-000000000001';
const INC_REUSED = 'bbbbbbbb-0000-4000-8000-000000000002';

interface Rig {
  app: FastifyInstance; coord: CoordStore; home: string; cookie: string | null;
  /** Contents the next reads of `$REG/lane-a.generation` answer, in order, before the file is read again (review F3). */
  incarnationReads: string[];
}
const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };

/** One generation of lane-a as the fixture mints it: its conversation, the outcome the mint records on the one before it, its
 *  row incarnation, and whether it was marked proven (`proven`) and its own conversation read its card after its start (`read`),
 *  as a walk through probing leaves it. The lineage counts a conversation by its read alone (reviews F1, G1). */
interface GenSeed { readonly uuid: string; readonly outcome: GenerationOutcome; readonly inc: string | null; readonly proven: boolean; readonly read: boolean }

const SNAPSHOT_FACTS: CardFacts = {
  sessionId: 'lane-a', role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [] }, ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true },
  itemsRaised: { kind: 'read', value: [] }, mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] },
  checkpoint: { kind: 'read', value: null }, history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } },
  timers: { kind: 'read', value: [] },
};

/** lane-a's generations, in order (by default 1, conversation OLD, proven; and 2, the degraded renewal, conversation NEW, not
 *  proven): the item the tests raise is about the last one. Proven marks and card reads are written after every mint. */
function seedGenerations(coord: CoordStore, gens: readonly GenSeed[]): void {
  let n = 0;
  for (const { uuid, outcome, inc } of gens) {
    n += 1;
    const st = coord.insertStart({ sessionId: 'lane-a', reportId: `r-${n}`, uuid, source: 'startup', model: 'claude-opus-5-5',
      rowIncarnation: inc, reportedAt: n, receivedAt: n });
    if (!st.ok) throw new Error('start not recorded');
    const live = coord.liveGenerations();
    if (!live.ok) throw new Error(live.detail);
    const old = live.rows.find((g) => g.identity === 'lane-a');
    const m = coord.mintGeneration({ identity: 'lane-a', sessionId: 'lane-a', role: 'coordinator', term: 1, rowIncarnation: inc,
      startId: st.id, startReportedAt: n, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome,
      mono: 1_000, proc: 'p1', now: n }, old === undefined ? null : genExpectOf(old), true);
    if (!m.ok) throw new Error('not minted');
  }
  gens.forEach((g, i) => {
    const n = i + 1;
    const start = coord.db.prepare("SELECT s.receivedAt AS at FROM continuity_generations g JOIN continuity_starts s ON s.id = g.startId "
      + "WHERE g.sessionId = 'lane-a' AND g.n = ?").get(n) as { at: number };
    if (g.proven) coord.db.prepare("UPDATE continuity_generations SET proven = 1 WHERE sessionId = 'lane-a' AND n = ?").run(n);
    if (g.read) {
      const id = `snap-${n}`;
      const hash = `${'a'.repeat(60)}${String(1000 + n)}`;
      if (!coord.insertSnapshot({ id, sessionId: 'lane-a', at: start.at, facts: snapshotFactsJson(SNAPSHOT_FACTS), hash }).ok) throw new Error('snapshot');
      if (!coord.insertCardRead({ sessionId: 'lane-a', uuid: g.uuid, snapshotId: id, hash, pages: 1, at: start.at }).ok) throw new Error('read');
    }
  });
}
const PROVEN = { proven: true, read: true } as const;
const UNPROVEN = { proven: false, read: false } as const;

/** prog-a is bound to lane-a under its OLD conversation (its first run opened it); the registry now reads lane-a under NEW,
 *  as row incarnation `regInc` (null: no `.generation` file); lane-a's generations recorded `genInc`. */
async function rig(registryUuid: string = NEW,
  o: { regInc?: string | null; genInc?: string | null; gen1Inc?: string | null; gens?: readonly GenSeed[]; armed?: boolean } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-rebind-tick-');
  const regInc = o.regInc === undefined ? INC : o.regInc;
  seedRow(home, 'lane-a', { uuid: registryUuid, ...(regInc === null ? {} : { generation: regInc }) });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const armed = o.armed ?? false;
  if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const genInc = o.genInc === undefined ? INC : o.genInc;
  seedGenerations(coord, o.gens ?? [{ uuid: OLD, outcome: 'woken', inc: o.gen1Inc === undefined ? genInc : o.gen1Inc, ...PROVEN },
    { uuid: NEW, outcome: 'renewed', inc: genInc, ...UNPROVEN }]);
  const base = testDeps(home, recorder().run);
  const incarnationReads: string[] = [];
  const io = Object.create(base.io) as typeof base.io;
  io.readFileMeasured = (p: string, ...rest: [number?, AbortSignal?]): Promise<MeasuredRead> => {
    const next = p.endsWith(`${path.sep}lane-a.generation`) ? incarnationReads.shift() : undefined;
    return next === undefined ? base.io.readFileMeasured(p, ...rest) : Promise.resolve({ ok: true, content: next } as MeasuredRead);
  };
  app = await buildServer({ ...base, io, cfg: { ...base.cfg, authEnabled: armed }, mailToken: ID_GATE_TOKEN, coord }, new Bus());
  let cookie: string | null = null;
  if (armed) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    cookie = line.slice(0, line.indexOf(';'));
  }
  coord.openRun({ program: 'prog-a', title: 'Programme A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a', claimedByUuid: OLD });
  expect(coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: OLD });
  return { app, coord, home, cookie, incarnationReads };
}

/** The degraded renewal's item exactly as `renewalActs.ts#raiseDegraded` raises it: `ccrc`'s raise in lane-a's name. */
const raiseDegraded = (r: Rig, actor: 'ccrc' | 'coordinator' = 'ccrc', program = 'prog-a', n = 2): number => r.coord.raiseItem({
  program, runId: null, raisedBy: 'lane-a', kind: 'do', title: degradedItemTitle('lane-a', n, 'probes failed twice'),
  why: 'The renewal of lane-a did not complete.', how: ['Open the session and check that it is working.'], options: null,
  neededBy: 'soon', soonLabel: RENEWAL_ITEM_SOON_LABEL, secretSlot: null, operatorClass: 'O5',
}, Date.now(), actor);
const tick = (r: Rig, id: number) => r.app.inject({ method: 'POST', url: `/api/items/${id}/tick`, payload: {},
  ...(r.cookie === null ? {} : { headers: { cookie: r.cookie } }) });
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

  it('A6: signed in, the move records the operator\'s device, not `unmeasured`', async () => {
    const r = await rig(NEW, { armed: true });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(coordEvents(r).at(-1)).toMatchObject({ actorKind: 'operator', actor: 'device:lightMyRequest', sessionUuid: NEW });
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

  it('an unreadable registry uuid refuses the whole tick (409 rebind-refused): the item stays open, the binding stays, and a later tick rebinds', async () => {
    const r = await rig('');
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'registry-unmeasurable']);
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
    expect((await tick(r, id)).json()).toMatchObject({ rebind: { outcome: 'nothing', detail: 'the programme is already bound to its current conversation' } });
    expect(coordEvents(r)).toHaveLength(1);
  });

  it('A2: only the item\'s own programme moves; another stale binding of the same session is left (and refuses nothing)', async () => {
    const r = await rig();
    // lane-a also holds prog-0, bound under an older, dead conversation of the same id: the item is about prog-a only.
    r.coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, coordinator, coordinatorUuid) VALUES ('prog-0', 'Programme 0', 1, 'active', 'lane-a', 'u-lane-a-dead')").run();
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ rebind: { outcome: 'rebound', programmes: ['prog-a'] } });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: NEW });
    expect(r.coord.programmeLifecycleRow('prog-0')).toMatchObject({ coordinatorUuid: 'u-lane-a-dead' });
  });

  it('A2: an item whose programme is not bound to the session stands, and says so (nothing to move)', async () => {
    const r = await rig();
    r.coord.db.prepare("UPDATE programs SET coordinator = 'lane-z', coordinatorUuid = 'u-lane-z' WHERE slug = 'prog-a'").run();
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ rebind: { outcome: 'nothing', detail: 'the programme is not bound to this session, so there was no binding to move' } });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-z' });
  });

  it('A3: an item ticked after the id was reused by another registry row refuses the tick; nothing moves, the item stays open', async () => {
    const r = await rig(NEW, { regInc: INC_REUSED });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'incarnation-changed']);
    expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
  });

  it('R1: the item is about the FIRST generation of a recreated row, so both incarnations agree, but the binding is the old row\'s: the tick refuses not-in-lineage', async () => {
    // Generation 1 (row INC, conversation OLD) and generation 2 (row INC_REUSED, conversation NEW, its predecessor ended
    // `renewed`); the registry reads INC_REUSED under NEW; prog-a is bound to OLD, a conversation of the old row.
    const r = await rig(NEW, { regInc: INC_REUSED, genInc: INC_REUSED, gen1Inc: INC });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ error: 'rebind-refused', why: 'not-in-lineage' });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: OLD });
    expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
    expect(coordEvents(r)).toHaveLength(1);
  });

  it('F2: an item whose programme is an unfiled placeholder bound to the session refuses the tick in its own words; nothing moves', async () => {
    const r = await rig();
    r.coord.db.prepare("UPDATE programs SET placeholder = 'unfiled' WHERE slug = 'prog-a'").run();
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-placeholder', 'programme-placeholder']);
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: OLD });
    expect(r.coord.db.prepare("SELECT placeholder FROM programs WHERE slug = 'prog-a'").get()).toMatchObject({ placeholder: 'unfiled' });
    expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
  });

  // Review F1: a start report is stored as sent, so the recreated row can mint a generation under the OLD row's conversation.
  // Generation 1 (row INC, OLD, proven); 2 (row INC_REUSED, U2, proven); 3 (row INC_REUSED, OLD again: the planted start); 4 (row
  // INC_REUSED, NEW, the degraded renewal the item is about). prog-a is bound to OLD. OLD never counts in the new row's lineage:
  // another row recorded it, and other-row wins (the security ruling of round 4), even with a card read by OLD after the
  // planted start and whatever the proven flag says.
  const U2 = 'u-lane-a-second';
  const plantedGens = (planted: { proven: boolean; read: boolean }): GenSeed[] => [
    { uuid: OLD, outcome: 'woken', inc: INC, ...PROVEN }, { uuid: U2, outcome: 'renewed', inc: INC_REUSED, ...PROVEN },
    { uuid: OLD, outcome: 'woken', inc: INC_REUSED, ...planted }, { uuid: NEW, outcome: 'renewed', inc: INC_REUSED, ...UNPROVEN },
  ];
  for (const [name, planted] of [
    ['a card read by OLD recorded after the planted start, never proven', { proven: false, read: true }],
    ['a card read by OLD recorded after the planted start, and proven', PROVEN],
    ['proven (as a shadow walk\'s clearing marks it) with no card read by OLD after its start', { proven: true, read: false }],
    ['neither proven nor read', UNPROVEN],
  ] as const) {
    it(`F1: a planted start of the old row's conversation under the new row (${name}) never puts it in the lineage: the tick refuses`, async () => {
      const r = await rig(NEW, { regInc: INC_REUSED, gens: plantedGens(planted) });
      const id = raiseDegraded(r, 'ccrc', 'prog-a', 4);
      const res = await tick(r, id);
      expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'not-in-lineage']);
      // G1 (c): OLD is the old row's (generation 1 read its card there), and the words say so.
      expect(res.json().detail).toContain('prog-a is bound to a conversation of another registry row than lane-a\'s now: the session id was reused');
      expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: OLD });
      expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
    });
  }

  it('G1: a conversation that read its card after its start counts though its generation\'s proven flag is clear (a degrade clears it)', async () => {
    const r = await rig(NEW, { gens: [{ uuid: OLD, outcome: 'woken', inc: INC, proven: false, read: true }, { uuid: NEW, outcome: 'renewed', inc: INC, ...UNPROVEN }] });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: NEW });
  });

  it('G1 (c): a binding on a same-row conversation that never read its card refuses in words that name the same row, never another', async () => {
    const r = await rig(NEW, { gens: [{ uuid: OLD, outcome: 'woken', inc: INC, proven: true, read: false }, { uuid: NEW, outcome: 'renewed', inc: INC, ...UNPROVEN }] });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'not-in-lineage']);
    expect(res.json().detail).toContain('prog-a is bound to an earlier conversation of lane-a\'s own registry row that never read its card, so it is not proven to be the same coordinator: Hand over on the programme moves it');
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
  });

  it('the proving read is tied to the generation\'s own start: a card read by its uuid BEFORE that start proves nothing', async () => {
    const r = await rig(NEW, { gens: [{ uuid: OLD, outcome: 'woken', inc: INC, proven: true, read: false }, { uuid: NEW, outcome: 'renewed', inc: INC, ...UNPROVEN }] });
    // Generation 1's start was received at 1; a read by OLD at 0 is no read of that start.
    const hash = `${'b'.repeat(60)}0999`;
    expect(r.coord.insertSnapshot({ id: 'snap-early', sessionId: 'lane-a', at: 0, facts: snapshotFactsJson(SNAPSHOT_FACTS), hash }).ok).toBe(true);
    expect(r.coord.insertCardRead({ sessionId: 'lane-a', uuid: OLD, snapshotId: 'snap-early', hash, pages: 1, at: 0 }).ok).toBe(true);
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'not-in-lineage']);
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
  });

  it('F1: the live case still rebinds: the binding is the previous generation\'s, proven by its own card read before the renewal degraded', async () => {
    const r = await rig(NEW, { gens: [{ uuid: OLD, outcome: 'woken', inc: INC, ...PROVEN }, { uuid: NEW, outcome: 'renewed', inc: INC, ...UNPROVEN }] });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: NEW });
  });

  it('F3: a row recreated between the reads of its incarnation and its uuid is unmeasured, never one row\'s incarnation with another\'s uuid', async () => {
    const r = await rig();
    // The first read of the incarnation is the item's row (INC); by the second, the row was recreated (INC_REUSED).
    r.incarnationReads.push(INC, INC_REUSED);
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'incarnation-unmeasurable']);
    expect(res.json().detail).toContain('changed while it was read');
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
  });

  it('A2/A4: a programme already handed to another session stands on the tick, though the id was since reused', async () => {
    const r = await rig(NEW, { regInc: INC_REUSED });
    r.coord.db.prepare("UPDATE programs SET coordinator = 'lane-z', coordinatorUuid = 'u-lane-z' WHERE slug = 'prog-a'").run();
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ item: { state: 'checking' }, rebind: { outcome: 'nothing' } });
  });

  it('A4: a binding already on the registry\'s conversation stands on the tick, though the renewal recorded no incarnation', async () => {
    const r = await rig(OLD, { genInc: null });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ item: { state: 'checking' }, rebind: { outcome: 'nothing', detail: 'the programme is already bound to its current conversation' } });
  });

  for (const [name, o] of [
    ['the registry row records no incarnation', { regInc: null }],
    ['the renewal the item is about recorded none', { genInc: null }],
  ] as const) {
    it(`A3: ${name}: the tick is refused (incarnation-unmeasurable), never a guess`, async () => {
      const r = await rig(NEW, o);
      const id = raiseDegraded(r);
      const res = await tick(r, id);
      expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'incarnation-unmeasurable']);
      expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
      expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
    });
  }

  it('A4: a rebind the writer refuses (the new conversation owns another programme) refuses the whole tick; the item stays open', async () => {
    const r = await rig();
    // Another live programme is already bound to (lane-a, NEW): one coordinator owns one programme.
    r.coord.openRun({ program: 'prog-c', title: 'Programme C', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a', claimedByUuid: NEW });
    const id = raiseDegraded(r);
    const res = await tick(r, id);
    expect([res.statusCode, res.json().error, res.json().why], res.body).toEqual([409, 'rebind-refused', 'owns-another-programme']);
    expect(res.json().detail).toContain('prog-a was not rebound (owns-another-programme prog-c)');
    expect(r.coord.itemById(id)).toMatchObject({ state: 'open' });
    expect(r.coord.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: OLD });
    // No mail rode the refused tick.
    expect(r.coord.db.prepare("SELECT COUNT(*) AS n FROM mail WHERE fromId = 'operator'").get()).toMatchObject({ n: 0 });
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

describe('the store\'s sorting of a session\'s conversations by row (reviews F1, G1 and the round 4 security ruling)', () => {
  const store = (gens: readonly GenSeed[]): CoordStore => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-rebind-rows-'), '.ccrc', 'coord.db')));
    seedGenerations(coord, gens);
    return coord;
  };
  const genId = (coord: CoordStore, n: number): number =>
    (coord.db.prepare("SELECT id FROM continuity_generations WHERE sessionId = 'lane-a' AND n = ?").get(n) as { id: number }).id;
  it('a conversation another row records is that row\'s, even when the other row\'s generation was minted after the one asked', () => {
    // Generation 2 is asked; generation 3, of another row, records OLD after it.
    const coord = store([{ uuid: OLD, outcome: 'woken', inc: INC, ...PROVEN }, { uuid: NEW, outcome: 'renewed', inc: INC, ...UNPROVEN },
      { uuid: OLD, outcome: 'woken', inc: INC_REUSED, ...UNPROVEN }]);
    expect(generationLineageOf(coord.db, genId(coord, 2)).lineage)
      .toMatchObject({ kind: 'read', conversation: NEW, earlier: [], unproven: [], otherRows: [OLD] });
  });
  it('the tick\'s read sorts a planted, unread record of another row\'s conversation as the other row\'s only', () => {
    const coord = store([{ uuid: OLD, outcome: 'woken', inc: INC, ...PROVEN }, { uuid: 'u-2', outcome: 'renewed', inc: INC_REUSED, ...PROVEN },
      { uuid: OLD, outcome: 'woken', inc: INC_REUSED, ...UNPROVEN }, { uuid: NEW, outcome: 'renewed', inc: INC_REUSED, ...UNPROVEN }]);
    expect(incarnationLineageOf(coord.db, 'lane-a', 4))
      .toEqual({ kind: 'measured', incarnation: INC_REUSED, conversations: ['u-2'], unproven: [NEW], otherRows: [OLD] });
  });
});
