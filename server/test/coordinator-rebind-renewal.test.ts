// A renewed coordinator keeps its programme (D-9495). A programme is bound to its coordinator
// by session id AND conversation uuid (`programs.coordinator`, `coordinatorUuid`), and every coordinator call is refused
// `not-your-programme` once the session's conversation uuid moves on (`coordinatesProgramme`). A renewal of a coordinator
// keeps the session id and starts a new conversation. These cases walk a real coord.db through the generations lane, with
// the fake time ports and a fake registry; nothing here reaches the fleet.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, stepGeneration, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { generationsPass, type EmptyTries, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { mintInTx } from '../src/coord/programmeLifecycleStore.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const OPERATOR = { kind: 'operator' as const, id: 'unmeasured' };
/** The registry row's incarnation every start of the fixture reports, unless a case reuses the id under another. */
const INC = 'aaaaaaaa-0000-4000-8000-000000000001';
const INC_REUSED = 'bbbbbbbb-0000-4000-8000-000000000002';

const SNAPSHOT_FACTS: CardFacts = {
  sessionId: COORD, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 1, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true },
  itemsRaised: { kind: 'read', value: [] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
};
const SNAPSHOT = snapshotFactsJson(SNAPSHOT_FACTS);

interface Lane {
  s: CoordStore; t: FakeTime; logs: string[]; registry: RegistryFacts[];
  pass(): ReturnType<typeof generationsPass>;
  /** A pass whose registry could not be listed (`registry: null`). */
  passUnlisted(): ReturnType<typeof generationsPass>;
  start(source: string, uuid: string, incarnation?: string): void;
  /** Serve the card and record its full read by conversation `uuid`. */
  readCard(uuid: string): void;
  /** Answer the coordinator's open probe round, every question graded `grade`. */
  answer(grade: 'pass' | 'fail'): void;
  gen(): GenRow;
}

/** A live continuity lane over a programme bound to `COORD` under conversation U1, which claims its open run. */
function lane(): Lane {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-rebind-'), '.ccrc', 'coord.db')));
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const started = s.startProgramme({ slug: 'prog-a', title: 'P', actor: OPERATOR, why: 'fixture', coordinator: { session: COORD, uuid: U1 } }, 1);
  if (!started.ok) throw new Error('fixture programme not started');
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1)").run(COORD);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const logs: string[] = [];
  const registry: RegistryFacts[] = [{ id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' } }];
  const retried = new Set<number>();
  const emptyTries: EmptyTries = new Map();
  const deps = (): GenerationsDeps => ({ coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l),
    retried, emptyTries, gate: () => null });
  let n = 0;
  let snaps = 0;
  const l: Lane = {
    s, t, logs, registry,
    pass: () => generationsPass(deps(), { registry, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    passUnlisted: () => generationsPass(deps(), { registry: null, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    start: (source, uuid, incarnation = INC) => {
      n += 1;
      const r = s.insertStart({ sessionId: COORD, reportId: `r-${n}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: incarnation,
        reportedAt: t.ports.clock.wall(), receivedAt: t.ports.clock.wall() });
      if (!r.ok) throw new Error('start not recorded');
    },
    readCard: (uuid) => {
      snaps += 1;
      const id = `snap-${snaps}`;
      const hash = `${'a'.repeat(60)}${String(1000 + snaps)}`;
      if (!s.insertSnapshot({ id, sessionId: COORD, at: t.ports.clock.wall(), facts: SNAPSHOT, hash }).ok) throw new Error('snapshot');
      if (!s.insertCardRead({ sessionId: COORD, uuid, snapshotId: id, hash, pages: 1, at: t.ports.clock.wall() }).ok) throw new Error('read');
    },
    answer: (grade) => {
      const open = s.openProbeRound(COORD);
      if (!open.ok || open.rows.length === 0) throw new Error('no open round');
      const w = s.answerRound(open.rows[0]!.roundId, COORD, open.rows.map((r) => ({ qid: r.qid, answer: 'x', grade })), 'unmeasured', t.ports.clock.wall());
      if (!w.ok) throw new Error(w.kind);
    },
    gen: () => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows.at(-1)!; },
  };
  return l;
}

/** Walk the live generation from its mint through its card read and a passed probe round to `active`. */
function proveGeneration(l: Lane, uuid: string): void {
  l.pass();
  l.readCard(uuid);
  l.pass();
  expect(l.gen()).toMatchObject({ state: 'probing' });
  l.answer('pass');
  l.pass();
  expect(l.gen()).toMatchObject({ state: 'active', proven: true });
}

/** A renewal of the coordinator: its live generation is `clearing` (the renewal's walk, set here directly), the registry now
 *  reads its new conversation, and the new conversation's `startup` is reported, so the mint ends the old generation
 *  `renewed` (`generationStart.ts#startOutcome`). `incarnation` is the start's registry row incarnation. */
function renew(l: Lane, uuid: string, incarnation = INC): void {
  l.t.advance(30_000);
  l.s.db.prepare("UPDATE continuity_generations SET state = 'clearing', walk = 'live', deadlineAt = NULL WHERE id = ?").run(l.gen().id);
  l.registry[0] = { ...l.registry[0]!, uuid };
  l.start('startup', uuid, incarnation);
}

/** A start that is no renewal: the live generation is `active` when a new conversation of the same row starts. */
function restart(l: Lane, uuid: string, source: 'startup' | 'clear'): void {
  l.t.advance(30_000);
  l.registry[0] = { ...l.registry[0]!, uuid };
  l.start(source, uuid);
}

const outcomeOf = (l: Lane, n: number): unknown =>
  (l.s.db.prepare('SELECT outcome FROM continuity_generations WHERE sessionId = ? AND n = ?').get(COORD, n) as { outcome: unknown }).outcome;

describe('the go-live rebind: a renewed generation that proves its conversation keeps its session\'s programme', () => {
  const coordEvents = (l: Lane) => l.s.db.prepare("SELECT actorKind, actor, session, sessionUuid, why, detail FROM programme_events WHERE program = 'prog-a' AND edge = 'coordinator' ORDER BY id")
    .all() as { actorKind: string; actor: string; session: string; sessionUuid: string; why: string; detail: string }[];

  it('a PASSED renewal moves the binding to the new conversation in the step that makes it active (Task 0\'s case, fixed)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    expect(l.s.claimsProgramme(COORD, 'prog-a', U1)).toBe(true);
    renew(l, U2);
    l.pass();
    l.readCard(U2);
    l.pass();
    // Carded and probing prove nothing: the binding has not moved yet.
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    l.answer('pass');
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    expect(outcomeOf(l, 1)).toBe('renewed');
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    expect(l.s.claimsProgramme(COORD, 'prog-a', U2)).toBe(true);
    expect(l.s.claimsProgramme(COORD, 'prog-a', U1)).toBe(false);
    const ev = coordEvents(l).at(-1)!;
    expect(ev).toMatchObject({ actorKind: 'system', actor: 'renewal', session: COORD, sessionUuid: U2 });
    expect(JSON.parse(ev.detail)).toMatchObject({ from: COORD, to: COORD, fromUuid: U1, generation: l.gen().id });
    expect(l.logs.filter((x) => x.includes(`generation ${l.gen().id} went live`)))
      .toEqual([`ccrc-server: generations: generation ${l.gen().id} went live: ${COORD}'s prog-a rebound to its new conversation`]);
  });

  it('the first generation going live says in one line that nothing moved (no renewal)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    expect(l.logs.filter((x) => x.includes('went live')))
      .toEqual([`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (not-a-renewal)`]);
  });

  it('a renewal under ANOTHER row incarnation (the id reused by a recreated workspace) moves nothing (review A1, R1)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2, INC_REUSED);
    proveGeneration(l, U2);
    // `startOutcome` answers `renewed` across the recreate (its clearing test comes before its same-row test), so the lineage's
    // same-incarnation filter is what keeps the old row's conversation out of it.
    expect(outcomeOf(l, 1)).toBe('renewed');
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U1 });
    expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (not-in-lineage)`);
    // ...and no later pass asks it into a rebind either (review A5's retry reads the same lineage).
    l.pass();
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
  });

  for (const source of ['startup', 'clear'] as const) {
    it(`a start that is no renewal (a ${source} while the generation was active) moves nothing (review A1)`, () => {
      const l = lane();
      l.start('startup', U1);
      proveGeneration(l, U1);
      restart(l, U2, source);
      proveGeneration(l, U2);
      expect(outcomeOf(l, 1)).toBe(source === 'clear' ? 'cleared' : 'crashed');
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
      expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (not-a-renewal)`);
      // ...and a later pass does not ask again into a rebind either.
      l.pass();
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    });
  }

  it('a go-live pass with the registry unlisted leaves the binding, and a later listed pass rebinds it (review A5)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    l.passUnlisted();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(l.logs.some((x) => x.includes(`generation ${l.gen().id} went live, but`) && x.includes('(registry-unmeasurable'))).toBe(true);
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} is live: ${COORD}'s prog-a rebound to its new conversation`);
    const ev = coordEvents(l).at(-1)!;
    expect(ev).toMatchObject({ actorKind: 'system', actor: 'renewal', sessionUuid: U2 });
    // Idempotent: one more pass moves nothing and says nothing.
    const lines = l.logs.length;
    const events = coordEvents(l).length;
    l.pass();
    expect(coordEvents(l)).toHaveLength(events);
    expect(l.logs.slice(lines).filter((x) => x.includes('rebound') || x.includes('is live'))).toEqual([]);
  });

  it('a degraded renewal (two failed rounds) moves nothing: only a proven conversation is rebound by the lane', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass();
    l.answer('fail'); l.pass();
    l.t.advance(5_000);
    l.readCard(U2); l.pass();
    l.answer('fail'); l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'degraded' });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
  });

  it('the registry naming another conversation than the generation that went live refuses, logged, and nothing moves', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    l.registry[0] = { ...l.registry[0]!, uuid: '33333333-3333-4333-8333-333333333333' };
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(l.logs.some((x) => x.includes('was not rebound (registry-names-another-conversation'))).toBe(true);
  });

  it('a registry row whose uuid could not be read refuses as unmeasured, never a null binding, and nothing moves', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    l.registry[0] = { ...l.registry[0]!, uuid: null };
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(l.logs.some((x) => x.includes('was not rebound (registry-unmeasurable'))).toBe(true);
  });

  it('F1: a planted start of the old row\'s conversation under the recreated row is never proven, so a later renewal moves nothing', () => {
    const U3 = '33333333-3333-4333-8333-333333333333';
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2, INC_REUSED);
    proveGeneration(l, U2);
    // The recreated row reports a startup naming the OLD row's conversation (a start report is stored as sent; the registry
    // still reads U2), so generation 3 is minted under the new row with conversation U1. It never reads its card as U1.
    l.t.advance(30_000);
    l.start('startup', U1, INC_REUSED);
    l.pass();
    expect(l.gen()).toMatchObject({ n: 3, state: 'carded' });
    renew(l, U3, INC_REUSED);
    proveGeneration(l, U3);
    l.pass();
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U1 });
    expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (not-in-lineage)`);
  });

  // Review F2: an unfiled placeholder is not a rebind candidate. A /clear's conversation that owns nothing is given one; the
  // renewal that follows moves the real programme only, and the placeholder stays where it is, never withdrawn, whatever its
  // slug sorts before or after.
  for (const slug of ['a-ph', 'z-ph']) {
    it(`F2: go-live with a real programme on U1 and the unfiled placeholder ${slug} on U2 moves the programme only`, () => {
      const U3 = '33333333-3333-4333-8333-333333333333';
      const l = lane();
      l.start('startup', U1);
      proveGeneration(l, U1);
      restart(l, U2, 'clear');
      proveGeneration(l, U2);
      l.s.db.exec('BEGIN');
      const m = mintInTx(l.s.db, { slug, title: 'ph', state: 'active', placeholder: 'unfiled', actor: OPERATOR, why: 'fixture',
        coordinator: { session: COORD, uuid: U2 } }, 2);
      l.s.db.exec('COMMIT');
      expect(m).toMatchObject({ ok: true });
      renew(l, U3);
      proveGeneration(l, U3);
      l.pass();
      l.pass();
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U3 });
      expect(l.s.db.prepare('SELECT placeholder, coordinator, coordinatorUuid FROM programs WHERE slug = ?').get(slug))
        .toEqual({ placeholder: 'unfiled', coordinator: COORD, coordinatorUuid: U2 });
      expect(l.logs.filter((x) => x.includes('not rebound'))).toEqual([]);
    });
  }

  it('a binding whose uuid is no earlier conversation of the session (a reused id the lane never saw) is never moved', () => {
    const l = lane();
    // The programme is bound to a conversation no generation of this session ever began.
    l.s.db.prepare("UPDATE programs SET coordinatorUuid = 'u-foreign' WHERE slug = 'prog-a'").run();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    proveGeneration(l, U2);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-foreign' });
  });

  it('in shadow a renewal\'s walk moves on its shadow column and nothing is rebound', () => {
    const l = lane();
    l.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    l.start('startup', U1);
    l.pass(); l.readCard(U1); l.pass(); l.answer('pass'); l.pass();
    // A renewal: the generation's own column reads `clearing` when the new conversation's startup arrives.
    l.t.advance(30_000);
    l.s.db.prepare("UPDATE continuity_generations SET state = 'clearing' WHERE id = ?").run(l.gen().id);
    l.registry[0] = { ...l.registry[0]!, uuid: U2 };
    l.start('startup', U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass'); l.pass();
    expect(l.gen()).toMatchObject({ n: 2, shadowState: 'active' });
    expect(outcomeOf(l, 1)).toBe('renewed');
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    // ...and a later shadow pass does not ask again either.
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
  });

  it('a throw inside the go-live step rolls the step back and is logged, never swallowed (review nit)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    const g = l.gen();
    expect(g).toMatchObject({ n: 2, state: 'probing' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const w = stepGeneration(l.s.db, g.id, genExpectOf(g), GEN_ACTIVE, true, l.t.ports.clock.wall(), null, () => { throw new Error('boom'); });
    expect(w).toEqual({ changed: false });
    expect(warn).toHaveBeenCalledWith(`ccrc-server: continuity: generation ${g.id}'s step to active was rolled back: boom`);
    warn.mockRestore();
    expect(l.gen()).toMatchObject({ n: 2, state: 'probing' });
  });
});
