// #4537: a renewed coordinator keeps its programme. A renewal keeps the session id and changes the uuid, and the binding
// (`programs.coordinatorUuid`) kept the old one, so the live incarnation was refused on its own programme. #4542 carried the
// binding on the recorded generations alone; D-9495 (`coord/incarnationRebindPolicy.ts` decides, `rebindIncarnationInTx`
// writes) replaced that carry with the one go-live rebind, which moves a binding only when a renewal's generation goes live
// on the continuity lane's live walk, the registry names its conversation, and the bound conversation proved itself by its
// own card read on the same registry row. This fixture runs the lane in shadow and reads no card, so nothing here is ever
// moved: the cases below that #4542 carried now pin that they are not (each says which rule), and the controls are
// unchanged. The proven path, with its run open and call door, is `coordinator-rebind-renewal.test.ts`'s.
// A real coord.db, the fake time ports and a fake registry; neutral names only.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { generationsPass, type EmptyTries, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { genExpectOf, type MintInput } from '../src/continuity/continuityStore.js';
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

interface Fixture {
  s: CoordStore; t: FakeTime; logs: string[]; registry: RegistryFacts[];
  /** The row incarnation the coordinator's next start reports (R1; null for a start recorded before the field existed). */
  row: string | null;
  pass(): ReturnType<typeof generationsPass>;
  start(source: string, uuid: string, sessionId?: string): number;
  renew(uuid: string, source?: string): void;
  open(wave: number, uuid: string, program?: string): ReturnType<CoordStore['openRun']>;
  binding(program?: string): { coordinator: string | null; coordinatorUuid: string | null };
  coordinatorEvents(program?: string): { why: string; session: string | null; sessionUuid: string | null; detail: string | null }[];
}

/** A coordinator bound to `programme-a` under U1 by its first run (a working run, so `roleOf` reads it a coordinator). */
function fixture(): Fixture {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-renewed-binding-'), '.ccrc', 'coord.db')));
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const logs: string[] = [];
  const registry: RegistryFacts[] = [
    { id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' } },
    { id: OTHER, uuid: U3, lane: 'lane-b', child: { kind: 'none' } },
  ];
  const retried = new Set<number>();
  const empties: EmptyTries = new Map();
  const refusals = new Set<string>();
  const deps = (): GenerationsDeps => ({ coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l),
    retried, emptyTries: empties, gate: () => null, renewalRefusals: refusals });
  let n = 0;
  const f: Fixture = {
    s, t, logs, registry, row: R1,
    pass: () => generationsPass(deps(), { registry, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    start: (source, uuid, sessionId = COORD) => {
      n += 1;
      const r = s.insertStart({ sessionId, reportId: `r-${n}`, uuid, source, model: 'claude-opus-5-5',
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
    open: (wave, uuid, program = PROG) => s.openRun({ program, title: `wave ${wave}`, project: 'project-a', wave, waveOf: null,
      claimedBy: COORD, claimedByUuid: uuid }),
    binding: (program = PROG) => s.db.prepare('SELECT coordinator, coordinatorUuid FROM programs WHERE slug = ?').get(program) as
      { coordinator: string | null; coordinatorUuid: string | null },
    coordinatorEvents: (program = PROG) => s.db.prepare(
      "SELECT why, session, sessionUuid, detail FROM programme_events WHERE program = ? AND edge = 'coordinator' ORDER BY id",
    ).all(program) as { why: string; session: string | null; sessionUuid: string | null; detail: string | null }[],
  };
  const first = f.open(1, U1);
  if (!('id' in first)) throw new Error(JSON.stringify(first));
  s.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(first.id);
  return f;
}

/** The coordinator's first generation, minted from its startup under U1. */
function firstGeneration(f: Fixture): void {
  f.start('startup', U1);
  expect(f.pass()).toMatchObject({ minted: 1 });
}

const accepted = (r: ReturnType<CoordStore['openRun']>): void => { expect(r).toHaveProperty('id'); };
/** Every move of the binding to another conversation of the bound session: a `coordinator` event that names `COORD` on a uuid
 *  other than U1, whichever path wrote it (#4542's carry wrote one whose why said renewal; D-9495's rebind writes its own). */
const rebinds = (f: Fixture, program = PROG): ReturnType<Fixture['coordinatorEvents']> =>
  f.coordinatorEvents(program).filter((e) => e.session === COORD && e.sessionUuid !== null && e.sessionUuid !== U1);

/** A generation written straight through the store, as the lane would have minted it, with no pass: so no carry runs. */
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

describe('(a) a start that the lane did not prove is not carried (D-9495: live walk, a renewal, an own card read)', () => {
  it('a startup while the generation is active, in shadow, with no card read: the binding stays, and the new uuid is refused', () => {
    const f = fixture();
    // Another session's compaction is recorded first and mints nothing, so no generation's id equals its start's id: a
    // read that joined a generation to the start of the same id would hand the decider the wrong uuid.
    f.start('compact', U4, OTHER);
    firstGeneration(f);
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1, id: 1, startId: 2 }] });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.renew(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(f.s.claimsProgramme(COORD, PROG, U2)).toBe(false);
    expect(f.s.claimsProgramme(COORD, PROG, U1)).toBe(true);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(b) the boot re-measure moves no binding to a renewed conversation (D-9495: it has no registry to prove it by)', () => {
  it('the generations are recorded with no pass; the boot leaves the binding, and only a live, proven generation would move it', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    const boot = f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    expect(boot).toEqual({ started: 0, states: 0, released: 0, bound: 0 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(c) a reused session id with no recorded link to the bound uuid is handed nothing', () => {
  it('the new incarnation has a live generation, the bound uuid has none: refused, the binding unchanged, by the lane and the boot', () => {
    const f = fixture();
    // No start under U1 was ever recorded: the session id is reused by an incarnation the record does not link to it.
    f.renew(U2);
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1 }] });
    // The boot pass too; the binding is the measurement (main's report has no `renewed` count, and this control runs there).
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(d) a bound uuid that is another identity\'s generation is not carried', () => {
  it('the stored uuid began an ended generation of another identity in the bound session: the binding stays, by the lane and the boot', () => {
    const f = fixture();
    firstGeneration(f);
    // The bound session once ran an Overlord generation under U3 (identity `overlord`), which ended when the next Overlord
    // generation was minted elsewhere; the binding names U3. The bound session's own identity then renews to U2.
    f.s.db.prepare('UPDATE programs SET coordinatorUuid = ? WHERE slug = ?').run(U3, PROG);
    mintDirect(f, COORD, 'overlord', U3);
    mintDirect(f, OTHER, 'overlord', U4);
    f.renew(U2);
    f.pass();
    const own = f.s.db.prepare('SELECT identity, state FROM continuity_generations WHERE sessionId = ? ORDER BY id').all(COORD);
    expect(own).toEqual([{ identity: COORD, state: 'ended' }, { identity: 'overlord', state: 'ended' }, { identity: COORD, state: expect.not.stringMatching(/^ended$/) }]);
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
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

  it('a /clear mints the next generation under the new uuid, and the binding stays (D-9495 review A1: a /clear is no renewal)', () => {
    const f = fixture();
    firstGeneration(f);
    f.renew(U2, 'clear');
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 2 }] });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(f) a resume keeps the uuid and mints a generation; an unproven start after it is not carried (D-9495)', () => {
  it('an account swap or a wake on the same row, then a startup with no card read, in shadow: the binding stays', () => {
    const f = fixture();
    firstGeneration(f);
    f.t.advance(30_000);
    f.start('resume', U1);
    expect(f.pass()).toMatchObject({ minted: 1 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.renew(U2);
    f.pass();
    const line = f.s.db.prepare('SELECT g.n, g.state, s.uuid FROM continuity_generations g JOIN continuity_starts s ON s.id = g.startId WHERE g.sessionId = ? ORDER BY g.id').all(COORD) as { n: number; state: string; uuid: string }[];
    expect(line.map((r) => [r.n, r.uuid, r.state === 'ended'])).toEqual([[1, U1, true], [2, U1, true], [3, U2, false]]);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(g) the registry row: a seat carries, a re-created row under the same session id does not (F1)', () => {
  it('a workspace removed and added again under the same id gets a new row incarnation: its renewal is not carried', () => {
    const f = fixture();
    firstGeneration(f);
    f.row = R2;
    f.renew(U2);
    f.pass();
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 2, rowIncarnation: R2 }] });
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });

  it('a crash respawn is no renewal, and a line recorded before row incarnations is no lineage: neither is carried (D-9495)', () => {
    const f = fixture();
    f.row = null;
    firstGeneration(f);
    f.row = R1;
    f.renew(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.renew(U3);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(f.open(2, U3)).toEqual({ refused: 'claimed-by-another', by: COORD });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(h) a pass that mints nothing carries nothing the lane has not proven (D-9495)', () => {
  it('the generations are already recorded; the next pass mints none, and the unproven generation moves nothing', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.pass()).toMatchObject({ minted: 0 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(rebinds(f)).toHaveLength(0);
  });
});

describe('(i) an unproven renewal whose new uuid owns another programme asks no writer and logs nothing (D-9495)', () => {
  it('the renewed incarnation started a second programme: nothing is decided over passes and a boot, and the binding stays', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    accepted(f.open(1, U2, 'programme-b'));
    expect(f.binding('programme-b')).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    const before = f.logs.length;
    f.pass();
    f.pass();
    f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    f.pass();
    expect(f.logs.slice(before).filter((l) => l.includes(PROG) || l.includes('rebound'))).toEqual([]);
    // The first programme stays bound to the old incarnation until the operator acts (Hand over).
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    expect(rebinds(f)).toHaveLength(0);
  });
});
