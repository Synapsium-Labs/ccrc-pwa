// #4537: a renewed coordinator keeps its programme. A renewal, a `/clear`, a crash respawn, a swap and a wake keep the session
// id, and all but the last two change the uuid; the binding (`programs.coordinatorUuid`) kept the old one, so the live
// incarnation was refused on its own programme. #4542 carried the binding on the recorded generations alone; D-9495
// (`coord/incarnationRebindPolicy.ts` decides, `rebindIncarnationInTx` writes) replaced that carry with one rebind, which
// moves a binding whatever start began the generation, when: the generation recorded a row incarnation; its own conversation
// read its card at or after its own start; the registry names that conversation; and the bound conversation proved itself
// the same way on the same registry row (a conversation another row recorded never counts). The card door records a read
// whatever the continuity row's mode, so the rule is the same in shadow, where this fixture runs: the lane's pass asks it.
// A binding left unmoved for want of proof raises one item once the generation's shadow walk ends. So #4542's cases are kept
// with the reads its rule never asked for, and each case without them pins that nothing moves. The live walk's cases are
// `coordinator-rebind-renewal.test.ts`'s. A real coord.db, the fake time ports and a fake registry; neutral names only.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { generationsPass, type EmptyTries, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { genExpectOf, type MintInput } from '../src/continuity/continuityStore.js';
import { STRANDED_ITEM_SOON_LABEL, UNCHECKED_ITEM_SOON_LABEL, uncheckedItemTitle } from '../src/continuity/renewalFeed.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const OTHER = 'lane-b-project-b';
const PROG = 'programme-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const U4 = '44444444-4444-4444-8444-444444444444';
/** The bound session's registry row incarnation (`CCRC_SESSION_GENERATION`), and the one a re-created row gets. */
const R1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const R2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SNAPSHOT = snapshotFactsJson({
  sessionId: COORD, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 1, programme: PROG, wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true },
  itemsRaised: { kind: 'read', value: [] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
} satisfies CardFacts);

interface Fixture {
  s: CoordStore; t: FakeTime; logs: string[]; registry: RegistryFacts[];
  /** The row incarnation the coordinator's next start reports (R1; null for a start recorded before the field existed). */
  row: string | null;
  pass(): ReturnType<typeof generationsPass>;
  /** The titles of the server's neutral items (`UNCHECKED_ITEM_SOON_LABEL`), oldest first. */
  unchecked(): string[];
  /** A pass whose registry could not be listed (`registry: null`). */
  passUnlisted(): ReturnType<typeof generationsPass>;
  start(source: string, uuid: string, sessionId?: string): number;
  renew(uuid: string, source?: string): void;
  /** The coordinator's full card read by conversation `uuid`, now (`continuity_card_reads`, as the card door records it). */
  read(uuid: string): void;
  /** The server restarts: the database is opened again under a new store, the boot re-measure runs, and the watcher's memos
   *  start empty. */
  restart(): ReturnType<CoordStore['remeasureProgrammesAtBoot']>;
  open(wave: number, uuid: string, program?: string): ReturnType<CoordStore['openRun']>;
  binding(program?: string): { coordinator: string | null; coordinatorUuid: string | null };
  coordinatorEvents(program?: string): { why: string; session: string | null; sessionUuid: string | null; detail: string | null }[];
  /** The titles of the server's items for a binding left behind. */
  stranded(): string[];
}

/** A coordinator bound to `programme-a` under U1 by its first run (a working run, so `roleOf` reads it a coordinator). */
function fixture(): Fixture {
  const dbPath = path.join(mkTmp('ccrc-renewed-binding-'), '.ccrc', 'coord.db');
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const logs: string[] = [];
  const registry: RegistryFacts[] = [
    { id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' }, incarnation: { kind: 'measured', incarnation: R1 } },
    { id: OTHER, uuid: U3, lane: 'lane-b', child: { kind: 'none' } },
  ];
  let retried = new Set<number>();
  let empties: EmptyTries = new Map();
  let refusals = new Set<string>();
  const deps = (): GenerationsDeps => ({ coord: f.s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l),
    retried, emptyTries: empties, gate: () => null, renewalRefusals: refusals });
  let n = 0;
  let snaps = 0;
  const f: Fixture = {
    s: new CoordStore(openCoordDb(dbPath)), t, logs, registry, row: R1,
    pass: () => generationsPass(deps(), { registry, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    passUnlisted: () => generationsPass(deps(), { registry: null, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    start: (source, uuid, sessionId = COORD) => {
      n += 1;
      const r = f.s.insertStart({ sessionId, reportId: `r-${n}`, uuid, source, model: 'claude-opus-5-5',
        rowIncarnation: sessionId === COORD ? f.row : null,
        reportedAt: t.ports.clock.wall(), receivedAt: t.ports.clock.wall() });
      if (!r.ok) throw new Error('start not recorded');
      return r.id;
    },
    renew: (uuid, source = 'startup') => {
      t.advance(30_000);
      registry[0] = { ...registry[0]!, uuid };
      f.start(source, uuid);
    },
    read: (uuid) => {
      snaps += 1;
      const id = `snap-${snaps}`;
      const hash = `${'b'.repeat(60)}${String(1000 + snaps)}`;
      if (!f.s.insertSnapshot({ id, sessionId: COORD, at: t.ports.clock.wall(), facts: SNAPSHOT, hash }).ok) throw new Error('snapshot');
      if (!f.s.insertCardRead({ sessionId: COORD, uuid, snapshotId: id, hash, pages: 1, at: t.ports.clock.wall() }).ok) throw new Error('read');
    },
    restart: () => {
      f.s.db.close();
      f.s = new CoordStore(openCoordDb(dbPath));
      retried = new Set(); empties = new Map(); refusals = new Set();
      return f.s.remeasureProgrammesAtBoot(t.ports.clock.wall());
    },
    open: (wave, uuid, program = PROG) => f.s.openRun({ program, title: `wave ${wave}`, project: 'project-a', wave, waveOf: null,
      claimedBy: COORD, claimedByUuid: uuid }),
    binding: (program = PROG) => f.s.db.prepare('SELECT coordinator, coordinatorUuid FROM programs WHERE slug = ?').get(program) as
      { coordinator: string | null; coordinatorUuid: string | null },
    coordinatorEvents: (program = PROG) => f.s.db.prepare(
      "SELECT why, session, sessionUuid, detail FROM programme_events WHERE program = ? AND edge = 'coordinator' ORDER BY id",
    ).all(program) as { why: string; session: string | null; sessionUuid: string | null; detail: string | null }[],
    stranded: () => (f.s.db.prepare('SELECT title FROM operator_items WHERE soonLabel = ? ORDER BY id').all(STRANDED_ITEM_SOON_LABEL) as
      { title: string }[]).map((i) => i.title),
    unchecked: () => (f.s.db.prepare('SELECT title FROM operator_items WHERE soonLabel = ? ORDER BY id').all(UNCHECKED_ITEM_SOON_LABEL) as
      { title: string }[]).map((i) => i.title),
  };
  const first = f.open(1, U1);
  if (!('id' in first)) throw new Error(JSON.stringify(first));
  f.s.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(first.id);
  return f;
}

/** The coordinator's first generation, minted from its startup under U1, and its card read by U1 (its proof). */
function firstGeneration(f: Fixture, read = true): void {
  f.start('startup', U1);
  expect(f.pass()).toMatchObject({ minted: 1 });
  if (read) f.read(U1);
}

/** The live generation's shadow walk ends: `carded`'s deadline passes (or, after a card read, `probing`'s, its probes
 *  unanswered), and two more passes ask again. */
function walkEnds(f: Fixture): void {
  f.t.advance(60_000); f.pass();
  f.t.advance(200_000); f.pass(); f.pass(); f.pass();
  const g = f.s.liveGenerations();
  expect(g.ok && g.rows.find((r) => r.identity === COORD)?.shadowState).toBe('degraded');
}

const accepted = (r: ReturnType<CoordStore['openRun']>): void => { expect(r).toHaveProperty('id'); };
/** Every move of the binding to another conversation of the bound session: a `coordinator` event that names `COORD` on a uuid
 *  other than U1, whichever path wrote it (#4542's carry wrote one whose why said renewal; D-9495's rebind writes its own). */
const rebinds = (f: Fixture, program = PROG): ReturnType<Fixture['coordinatorEvents']> =>
  f.coordinatorEvents(program).filter((e) => e.session === COORD && e.sessionUuid !== null && e.sessionUuid !== U1);

/** A generation written straight through the store, as the lane would have minted it, with no pass. */
function mintDirect(f: Fixture, sessionId: string, identity: string, uuid: string): void {
  f.t.advance(30_000);
  const startId = f.start('startup', uuid, sessionId);
  const liveRows = f.s.liveGenerations();
  if (!liveRows.ok) throw new Error(liveRows.detail);
  const prior = liveRows.rows.find((g) => g.identity === identity) ?? null;
  const m: MintInput = { identity, sessionId, role: 'coordinator', term: 1, rowIncarnation: sessionId === COORD ? f.row : null, startId, startReportedAt: f.t.ports.clock.wall(),
    resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'renewed', mono: f.t.ports.clock.mono(), proc: 'p1',
    now: f.t.ports.clock.wall() };
  const w = f.s.mintGeneration(m, prior === null ? null : genExpectOf(prior), false);
  if (!w.ok) throw new Error(`mint: ${w.kind}`);
}

describe('(a) a renewal is moved by the generations lane, with no restart, once both conversations read their cards', () => {
  it('the renewed incarnation reads its card: the binding follows, it opens a run and passes the call door; one coordinator event', () => {
    const f = fixture();
    // Another session's compaction is recorded first and mints nothing, so no generation's id equals its start's id: a
    // read that joined a generation to the start of the same id would hand the rebind the wrong uuid.
    f.start('compact', U4, OTHER);
    firstGeneration(f);
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1, id: 1, startId: 2 }] });
    f.renew(U2);
    f.pass();
    // Not read yet: refused, and its shadow walk is in flight, so nothing is raised either.
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(f.stranded()).toEqual([]);
    f.read(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    expect(f.s.claimsProgramme(COORD, PROG, U2)).toBe(true);
    expect(f.s.claimsProgramme(COORD, PROG, U1)).toBe(false);
    accepted(f.open(2, U2));
    f.s.insertCall(PROG, COORD, { class: 'routine', runId: null, question: null, options: null, chosen: 'review wave 1', why: 'w',
      reversible: true, wakeOn: null }, null, f.t.ports.clock.wall());
    f.pass();
    expect(rebinds(f)).toHaveLength(1);
    expect(JSON.parse(rebinds(f)[0]!.detail!)).toMatchObject({ from: COORD, to: COORD, fromUuid: U1 });
  });

  it('the renewed incarnation never reads its card: the binding stays, and once its walk ends one item asks for a Hand over', () => {
    const f = fixture();
    firstGeneration(f);
    f.renew(U2);
    f.pass();
    walkEnds(f);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
    expect(f.stranded()).toEqual([`Programme ${PROG} is still bound to an earlier conversation of ${COORD} (${U1})`]);
  });
});

describe('(b) a binding already stuck is moved on the first pass after a restart that lists the registry', () => {
  it('the boot re-measure moves nothing; the first listed pass rebinds, and a second restart writes nothing', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    f.registry[0] = { ...f.registry[0]!, uuid: U2 };
    f.read(U2);
    // Stuck: the only pass since asked with the registry unlisted.
    f.passUnlisted();
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    // The server restarts. The boot has no registry to prove the conversation by, and moves nothing.
    expect(f.restart()).toEqual({ started: 0, states: 0, released: 0, bound: 0 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    // A first pass with the registry unlisted moves nothing either; the first listed pass rebinds.
    f.passUnlisted();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    expect(rebinds(f)).toHaveLength(1);
    f.restart();
    f.pass();
    expect(rebinds(f)).toHaveLength(1);
  });

  it('a stuck binding the record cannot prove (no card read by the bound conversation) is not moved by a restart: its item is raised', () => {
    const f = fixture();
    firstGeneration(f, false);
    mintDirect(f, COORD, COORD, U2);
    f.registry[0] = { ...f.registry[0]!, uuid: U2 };
    f.read(U2);
    f.restart();
    f.pass();
    walkEnds(f);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.stranded()).toEqual([`Programme ${PROG} is still bound to an earlier conversation of ${COORD} (${U1})`]);
  });
});

describe('(c) a reused session id with no recorded link to the bound uuid is handed nothing', () => {
  it('the new incarnation has a live generation and reads its card, the bound uuid has none: refused, the binding unchanged, by the lane and the boot', () => {
    const f = fixture();
    // No start under U1 was ever recorded: the session id is reused by an incarnation the record does not link to it.
    f.renew(U2);
    f.pass();
    f.read(U2);
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1 }] });
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(d) a bound uuid that is another identity\'s generation is not moved', () => {
  it('the stored uuid began an ended generation of another identity in the bound session: the binding stays, by the lane and the boot', () => {
    const f = fixture();
    firstGeneration(f);
    // The bound session once ran an Overlord generation under U3 (identity `overlord`), which ended when the next Overlord
    // generation was minted elsewhere; the binding names U3. The bound session's own identity then renews to U2, which reads
    // its card.
    f.s.db.prepare('UPDATE programs SET coordinatorUuid = ? WHERE slug = ?').run(U3, PROG);
    mintDirect(f, COORD, 'overlord', U3);
    f.read(U3);
    mintDirect(f, OTHER, 'overlord', U4);
    f.renew(U2);
    f.pass();
    f.read(U2);
    f.pass();
    const own = f.s.db.prepare('SELECT identity, state FROM continuity_generations WHERE sessionId = ? ORDER BY id').all(COORD);
    expect(own).toEqual([{ identity: COORD, state: 'ended' }, { identity: 'overlord', state: 'ended' }, { identity: COORD, state: expect.not.stringMatching(/^ended$/) }]);
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U3 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(e) a compaction keeps the uuid; a /clear rotates it', () => {
  it('a compaction mints no generation and moves nothing: the bound incarnation goes on opening runs', () => {
    const f = fixture();
    firstGeneration(f);
    f.t.advance(30_000);
    f.start('compact', U1);
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1 }] });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    accepted(f.open(2, U1));
    expect(rebinds(f)).toHaveLength(0);
  });

  it('a /clear mints the next generation under the new uuid, and once it reads its card the binding follows it', () => {
    const f = fixture();
    firstGeneration(f);
    f.renew(U2, 'clear');
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 2 }] });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.read(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    expect(rebinds(f)).toHaveLength(1);
  });
});

describe('(f) a resume keeps the uuid and mints a generation; the next renewal still moves the binding (F2)', () => {
  it('an account swap or a wake on the same row, then a renewal that reads its card: the binding follows, and it opens a run', () => {
    const f = fixture();
    firstGeneration(f);
    f.t.advance(30_000);
    f.start('resume', U1);
    expect(f.pass()).toMatchObject({ minted: 1 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.renew(U2);
    f.pass();
    f.read(U2);
    f.pass();
    const line = f.s.db.prepare('SELECT g.n, g.state, s.uuid FROM continuity_generations g JOIN continuity_starts s ON s.id = g.startId WHERE g.sessionId = ? ORDER BY g.id').all(COORD) as { n: number; state: string; uuid: string }[];
    expect(line.map((r) => [r.n, r.uuid, r.state === 'ended'])).toEqual([[1, U1, true], [2, U1, true], [3, U2, false]]);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    expect(rebinds(f)).toHaveLength(1);
  });
});

describe('(g) the registry row: a seat moves, a re-created row under the same session id does not (F1)', () => {
  it('a workspace removed and added again under the same id gets a new row incarnation: its renewal is not moved, and raises nothing', () => {
    const f = fixture();
    firstGeneration(f);
    f.row = R2;
    f.registry[0] = { ...f.registry[0]!, incarnation: { kind: 'measured', incarnation: R2 } };
    f.renew(U2);
    f.pass();
    f.read(U2);
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 2, rowIncarnation: R2 }] });
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    walkEnds(f);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
    expect(f.stranded()).toEqual([]);
    expect(f.unchecked()).toEqual([]);
  });

  it('a crash respawn on the same row starts under a new uuid and, once it reads its card, the binding follows', () => {
    const f = fixture();
    firstGeneration(f);
    // A startup while the generation is live and no renewal was asked of it.
    f.renew(U2);
    f.pass();
    expect(f.s.db.prepare('SELECT outcome FROM continuity_generations WHERE n = 1').get()).not.toEqual({ outcome: 'renewed' });
    f.read(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
  });

  for (const which of ['the bound conversation\'s', 'the new conversation\'s'] as const) {
    it(`a start recorded with no row incarnation (${which}) is no lineage: the binding stays, and once the walk ends the neutral item asks the operator to check`, () => {
      const f = fixture();
      if (which === 'the bound conversation\'s') f.row = null;
      firstGeneration(f);
      f.row = which === 'the bound conversation\'s' ? R1 : null;
      f.renew(U2);
      f.pass();
      f.read(U2);
      walkEnds(f);
      expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
      expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
      expect(rebinds(f)).toHaveLength(0);
      // The server cannot show the bound conversation is this workspace's: the item recommends no Hand over.
      expect(f.stranded()).toEqual([]);
      expect(f.unchecked()).toEqual([uncheckedItemTitle(PROG, COORD, U1)]);
    });
  }
});

describe('(h) a pass that mints nothing still moves the binding (F6)', () => {
  it('the generations are already recorded and read; the next pass mints none and moves the binding', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    f.registry[0] = { ...f.registry[0]!, uuid: U2 };
    f.read(U2);
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.pass()).toMatchObject({ minted: 0 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    expect(rebinds(f)).toHaveLength(1);
  });
});

describe('(i) a move the binding\'s writer refuses is logged once per line while it stands (F5)', () => {
  it('the renewed incarnation started a second programme before the move: refused, one line over passes and a boot', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    f.registry[0] = { ...f.registry[0]!, uuid: U2 };
    f.read(U2);
    accepted(f.open(1, U2, 'programme-b'));
    expect(f.binding('programme-b')).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    const before = f.logs.length;
    f.pass();
    f.pass();
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    f.pass();
    const lines = f.logs.slice(before).filter((l) => l.includes(`${PROG} not rebound`));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('owns-another-programme programme-b');
    // The first programme stays bound to the old incarnation until the operator acts (Hand over).
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(rebinds(f)).toHaveLength(0);
  });

  it('a refusal that stops standing and stands again logs again; a new target uuid logs its own line (R2-F2), in shadow', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    f.registry[0] = { ...f.registry[0]!, uuid: U2 };
    f.read(U2);
    accepted(f.open(1, U2, 'programme-b'));
    const progLines = (mark: number): string[] => f.logs.slice(mark).filter((l) => l.includes(`${PROG} not rebound`));
    // The binding as an operator's hand-over would leave it (a plain write).
    const bindTo = (session: string, uuid: string): void => {
      f.s.db.prepare('UPDATE programs SET coordinator = ?, coordinatorUuid = ? WHERE slug = ?').run(session, uuid, PROG);
    };
    let mark = f.logs.length;
    f.pass();
    expect(progLines(mark)).toHaveLength(1);
    // Handed to another session, the programme is not the bound session's to move: the refusal no longer stands.
    bindTo(OTHER, U3);
    mark = f.logs.length;
    f.pass();
    expect(progLines(mark)).toEqual([]);
    // Handed back, the same refusal stands again, and is logged again, once.
    bindTo(COORD, U1);
    mark = f.logs.length;
    f.pass();
    f.pass();
    expect(progLines(mark)).toHaveLength(1);
    // The bound session renews again, and that incarnation owns a third programme before any pass: the refusal is now another
    // generation's, which is its own line, though the programme is the same.
    mintDirect(f, COORD, COORD, U4);
    f.registry[0] = { ...f.registry[0]!, uuid: U4 };
    f.read(U4);
    accepted(f.open(1, U4, 'programme-c'));
    mark = f.logs.length;
    f.pass();
    f.pass();
    const next = progLines(mark);
    expect(next).toHaveLength(1);
    expect(next[0]).toContain('programme-c');
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
  });
});
