// #4537: a renewed coordinator keeps its programme. A renewal (or a `/clear`) keeps the session id and changes the uuid, and
// the binding (`programs.coordinatorUuid`) kept the old one, so the live incarnation was refused on its own programme:
// `claimed-by-another` naming itself on a run open, `not-your-programme` on items, calls and returns. The binding now moves
// to the live incarnation when the continuity record proves it continues the bound one (`coord/renewedBinding.ts` decides,
// `carryRenewedBindingsInTx` writes): from the generations lane's pass, and from the boot re-measure for a binding already
// stuck. A name match alone moves nothing. A real coord.db, the fake time ports and a fake registry; neutral names only.
// This file imports nothing the fix adds, so it runs against `main` too: (a), (b) and the `/clear` case are red there, and
// (c), (d) and the compaction case are the controls, green on both. Review 5445's fix round adds (f) a resume before the
// renewal, (g) the registry row (a re-created row is not carried, a respawn on the same row is), (h) a pass that mints
// nothing and (i) a refused carry logged once. The decider's own cases are in `renewed-binding-decider.test.ts`.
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
/** The carry's events: a `coordinator` event whose why says it is a renewal (`RENEWAL_CARRY_WHY`, spelled here so the file
 *  loads on `main`). */
const RENEWAL_WHY = 'renewed: the continuity record shows this incarnation continues the bound one';
const renewals = (f: Fixture): ReturnType<Fixture['coordinatorEvents']> => f.coordinatorEvents().filter((e) => e.why === RENEWAL_WHY);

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

describe('(a) a renewal is carried by the generations lane, with no restart', () => {
  it('the renewed incarnation opens a run and passes the call door; one coordinator event says renewal', () => {
    const f = fixture();
    // Another session's compaction is recorded first and mints nothing, so no generation's id equals its start's id: a
    // read that joined a generation to the start of the same id would hand the decider the wrong uuid.
    f.start('compact', U4, OTHER);
    firstGeneration(f);
    expect(f.s.liveGenerations()).toMatchObject({ ok: true, rows: [{ identity: COORD, n: 1, id: 1, startId: 2 }] });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
    f.renew(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    expect(f.s.claimsProgramme(COORD, PROG, U2)).toBe(true);
    f.s.insertCall(PROG, COORD, { class: 'routine', runId: null, question: null, options: null, chosen: 'review wave 1', why: 'w',
      reversible: true, wakeOn: null }, null, f.t.ports.clock.wall());
    const carried = renewals(f);
    expect(carried).toHaveLength(1);
    expect(carried[0]).toMatchObject({ session: COORD, sessionUuid: U2 });
    expect(JSON.parse(carried[0]!.detail!)).toMatchObject({ from: COORD, to: COORD, renewal: { fromUuid: U1, toUuid: U2, fromN: 1, toN: 2 } });
    // The old incarnation owns nothing now, and a second pass writes nothing.
    expect(f.s.claimsProgramme(COORD, PROG, U1)).toBe(false);
    f.pass();
    expect(renewals(f)).toHaveLength(1);
  });
});

describe('(b) a binding already stuck is carried by the boot re-measure', () => {
  it('the generations are recorded with no carry; the boot pass rebinds, and a second boot writes nothing', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.open(2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    const boot = f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall());
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    expect(boot).toMatchObject({ renewed: 1 });
    accepted(f.open(2, U2));
    expect(renewals(f)).toHaveLength(1);
    expect(f.s.remeasureProgrammesAtBoot(f.t.ports.clock.wall())).toMatchObject({ renewed: 0 });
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
    expect(renewals(f)).toHaveLength(0);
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
    expect(renewals(f)).toHaveLength(0);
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
    expect(renewals(f)).toHaveLength(0);
  });

  it('a /clear mints the next generation under the new uuid, and the binding follows it', () => {
    const f = fixture();
    firstGeneration(f);
    f.renew(U2, 'clear');
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    expect(renewals(f)).toHaveLength(1);
  });
});

describe('(f) a resume keeps the uuid and mints a generation; the next renewal is still carried (F2)', () => {
  it('an account swap or a wake on the same row, then a renewal: the binding follows, and the renewed incarnation opens a run', () => {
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
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    accepted(f.open(2, U2));
    const carried = renewals(f);
    expect(carried).toHaveLength(1);
    expect(JSON.parse(carried[0]!.detail!)).toMatchObject({ renewal: { fromUuid: U1, toUuid: U2, fromN: 2, toN: 3 } });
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
    expect(renewals(f)).toHaveLength(0);
  });

  it('a crash respawn on the same row starts under a new uuid and is carried; so is a line recorded before row incarnations', () => {
    const f = fixture();
    f.row = null;
    firstGeneration(f);
    f.row = R1;
    f.renew(U2);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    f.renew(U3);
    f.pass();
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U3 });
    accepted(f.open(2, U3));
    expect(renewals(f)).toHaveLength(2);
  });
});

describe('(h) a pass that mints nothing still carries (F6)', () => {
  it('the generations are already recorded; the next pass mints none and moves the binding', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    expect(f.binding().coordinatorUuid).toBe(U1);
    expect(f.pass()).toMatchObject({ minted: 0 });
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U2 });
    expect(renewals(f)).toHaveLength(1);
  });
});

describe('(i) a carry the binding\'s writer refuses is logged once per programme and target uuid (F5)', () => {
  it('the renewed incarnation started a second programme before the carry: refused, one line over passes', () => {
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
    const lines = f.logs.slice(before).filter((l) => l.includes('renewal carry'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(PROG);
    expect(lines[0]).toContain(U2);
    // The first programme stays bound to the old incarnation until the operator acts.
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
  });

  it('a refusal that stops standing and stands again logs again; a new target uuid logs its own line (R2-F2)', () => {
    const f = fixture();
    firstGeneration(f);
    mintDirect(f, COORD, COORD, U2);
    accepted(f.open(1, U2, 'programme-b'));
    const linesSince = (mark: number): string[] => f.logs.slice(mark).filter((l) => l.includes('renewal carry'));
    const progLines = (ls: string[]): string[] => ls.filter((l) => l.includes(`${PROG} stays bound`));
    // The binding as an operator's hand-over would leave it (a plain write, so the file runs on main too).
    const bindTo = (session: string, uuid: string): void => {
      f.s.db.prepare('UPDATE programs SET coordinator = ?, coordinatorUuid = ? WHERE slug = ?').run(session, uuid, PROG);
    };
    let mark = f.logs.length;
    f.pass();
    expect(progLines(linesSince(mark))).toHaveLength(1);
    // Handed to another session, the programme is not the bound session's to carry: the refusal no longer stands.
    bindTo(OTHER, U3);
    mark = f.logs.length;
    f.pass();
    expect(linesSince(mark)).toEqual([]);
    // Handed back, the same refusal stands again, and is logged again, once.
    bindTo(COORD, U1);
    mark = f.logs.length;
    f.pass();
    f.pass();
    const again = progLines(linesSince(mark));
    expect(again).toHaveLength(1);
    expect(again[0]).toContain(U2);
    // The bound session renews again, and that incarnation owns a third programme before any pass: the refusal now targets
    // the new uuid, which is its own line, though the programme is the same.
    mintDirect(f, COORD, COORD, U4);
    accepted(f.open(1, U4, 'programme-c'));
    mark = f.logs.length;
    f.pass();
    f.pass();
    const next = progLines(linesSince(mark));
    expect(next).toHaveLength(1);
    expect(next[0]).toContain(U4);
    expect(f.binding()).toEqual({ coordinator: COORD, coordinatorUuid: U1 });
  });
});
