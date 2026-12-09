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
import { degradedItemTitle } from '../src/continuity/renewalActs.js';
import { RENEWAL_ITEM_SOON_LABEL, STRANDED_ITEM_SOON_LABEL, UNCHECKED_ITEM_SOON_LABEL, uncheckedItemTitle, strandedItemStands, strandedItemTitle } from '../src/continuity/renewalFeed.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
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
  start(source: string, uuid: string, incarnation?: string | null): void;
  /** Serve the card and record its full read by conversation `uuid`. */
  readCard(uuid: string): void;
  /** Answer the coordinator's open probe round, every question graded `grade`. */
  answer(grade: 'pass' | 'fail'): void;
  gen(): GenRow;
}

/** A live continuity lane over a programme bound to `COORD` under conversation U1, which claims its open run. `memo` is the
 *  watcher's retry-line throttle (`GenerationsDeps.renewalRefusals`); absent, every pass logs every retry line. */
function lane(memo?: Set<string>): Lane {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-rebind-'), '.ccrc', 'coord.db')));
  const t = fakeTime({ wallMs: FAKE_T0, monoMs: 1_000 });
  const started = s.startProgramme({ slug: 'prog-a', title: 'P', actor: OPERATOR, why: 'fixture', coordinator: { session: COORD, uuid: U1 } }, 1);
  if (!started.ok) throw new Error('fixture programme not started');
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES ('prog-a', 1, 2, 'project-a', 'working', ?, 1)").run(COORD);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);
  const logs: string[] = [];
  const registry: RegistryFacts[] = [{ id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' }, incarnation: { kind: 'measured', incarnation: INC } }];
  const retried = new Set<number>();
  const emptyTries: EmptyTries = new Map();
  const deps = (): GenerationsDeps => ({ coord: s, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: (l) => logs.push(l),
    retried, emptyTries, gate: () => null, ...(memo === undefined ? {} : { renewalRefusals: memo }) });
  let n = 0;
  let snaps = 0;
  const l: Lane = {
    s, t, logs, registry,
    pass: () => generationsPass(deps(), { registry, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    passUnlisted: () => generationsPass(deps(), { registry: null, readings: new Map(), listedAt: t.ports.clock.wall() + 1 }),
    start: (source, uuid, incarnation: string | null = INC) => {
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

/** Open wave `wave` of `prog-a` as `COORD` under conversation `uuid`, as a coordinator's run open does. */
const openWave = (l: Lane, wave: number, uuid: string): ReturnType<CoordStore['openRun']> =>
  l.s.openRun({ program: 'prog-a', title: `wave ${wave}`, project: 'project-a', wave, waveOf: null, claimedBy: COORD, claimedByUuid: uuid });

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
function renew(l: Lane, uuid: string, incarnation: string | null = INC): void {
  l.t.advance(30_000);
  l.s.db.prepare("UPDATE continuity_generations SET state = 'clearing', walk = 'live', deadlineAt = NULL WHERE id = ?").run(l.gen().id);
  l.registry[0] = { ...l.registry[0]!, uuid };
  l.start('startup', uuid, incarnation);
}

/** A start while the live generation is `active` (a crash respawn, or a /clear): a new conversation of the same row starts. */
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
    // Carded and probing prove nothing: the binding has not moved yet, and the renewed conversation is refused its programme.
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(openWave(l, 2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
    l.answer('pass');
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    expect(outcomeOf(l, 1)).toBe('renewed');
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    expect(l.s.claimsProgramme(COORD, 'prog-a', U2)).toBe(true);
    expect(l.s.claimsProgramme(COORD, 'prog-a', U1)).toBe(false);
    // #4542's case (a), on the proven path: the renewed conversation opens a run and passes the call door, and one coordinator
    // event records the move; a later pass writes nothing.
    expect(openWave(l, 2, U2)).toHaveProperty('id');
    l.s.insertCall('prog-a', COORD, { class: 'routine', runId: null, question: null, options: null, chosen: 'review wave 1', why: 'w',
      reversible: true, wakeOn: null }, null, l.t.ports.clock.wall());
    expect(coordEvents(l).filter((e) => e.sessionUuid === U2)).toHaveLength(1);
    l.pass();
    expect(coordEvents(l).filter((e) => e.sessionUuid === U2)).toHaveLength(1);
    const ev = coordEvents(l).at(-1)!;
    expect(ev).toMatchObject({ actorKind: 'system', actor: 'renewal', session: COORD, sessionUuid: U2 });
    expect(JSON.parse(ev.detail)).toMatchObject({ from: COORD, to: COORD, fromUuid: U1, generation: l.gen().id });
    expect(l.logs.filter((x) => x.includes(`generation ${l.gen().id} went live`)))
      .toEqual([`ccrc-server: generations: generation ${l.gen().id} went live: ${COORD}'s prog-a rebound to its new conversation`]);
  });

  it('a retry line that stands is logged once while it stands, and again when it stands again (#4542\'s F5 throttle, kept)', () => {
    const memo = new Set<string>();
    const l = lane(memo);
    l.start('startup', U1);
    proveGeneration(l, U1);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    const retryLines = (since: number): string[] => l.logs.slice(since).filter((x) => x.includes(' is live, but '));
    const mark = l.logs.length;
    l.registry[0] = { ...l.registry[0]!, uuid: U3 };
    l.pass(); l.pass(); l.pass();
    expect(retryLines(mark)).toHaveLength(1);
    expect(retryLines(mark)[0]).toContain('registry-names-another-conversation');
    // The registry row cannot be read: another refusal stands, and the first one stops standing.
    l.registry[0] = { ...l.registry[0]!, uuid: null };
    l.pass(); l.pass();
    expect(retryLines(mark)).toHaveLength(2);
    expect(retryLines(mark)[1]).toContain('registry-unmeasurable');
    // The first refusal stands again, and is logged again, once.
    l.registry[0] = { ...l.registry[0]!, uuid: U3 };
    l.pass(); l.pass();
    expect(retryLines(mark)).toHaveLength(3);
    expect(retryLines(mark)[2]).toBe(retryLines(mark)[0]);
    // A pass with the registry unlisted forgets nothing: the standing line is not logged again after it.
    l.passUnlisted(); l.pass();
    expect(retryLines(mark)).toHaveLength(3);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
  });

  it('the first generation going live says in one line that nothing moved (its binding is current)', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    expect(l.logs.filter((x) => x.includes('went live')))
      .toEqual([`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (current)`]);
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

  // The start's class is not asked. A /clear, and a crash respawn (a startup while the generation was active), on the same
  // row move the binding by the same proof as a renewal: #4537's own cases, which #4542 carried.
  for (const source of ['startup', 'clear'] as const) {
    it(`a ${source === 'clear' ? '/clear' : 'crash respawn'} on the same row moves the binding once its conversation reads its card and goes live`, () => {
      const l = lane();
      l.start('startup', U1);
      proveGeneration(l, U1);
      restart(l, U2, source);
      l.pass();
      // Before its card is read the new conversation is refused its programme, and nothing is left behind yet.
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
      expect(openWave(l, 2, U2)).toEqual({ refused: 'claimed-by-another', by: COORD });
      l.readCard(U2); l.pass(); l.answer('pass'); l.pass();
      expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
      expect(outcomeOf(l, 1)).toBe(source === 'clear' ? 'cleared' : 'crashed');
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
      expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} went live: ${COORD}'s prog-a rebound to its new conversation`);
      expect(openWave(l, 2, U2)).toHaveProperty('id');
      expect(l.s.db.prepare('SELECT COUNT(*) AS n FROM operator_items').get()).toEqual({ n: 0 });
    });
  }

  it('an active generation whose own conversation read no card moves nothing, though its earlier one is proven and the registry names it; its item is raised, and its later read moves it', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    // The new conversation's generation is minted in shadow; the row then goes live, which clears the shadow walk to `active`
    // with no card read (`clearShadowWalk`): `active`, and its conversation proven by nothing.
    l.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    restart(l, U2, 'clear');
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', shadowState: 'carded' });
    l.s.setLaneArm(CONTINUITY_LANE, 'live', 3);
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', shadowState: null });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    const items = l.s.db.prepare('SELECT title, why FROM operator_items WHERE soonLabel = ?').all(STRANDED_ITEM_SOON_LABEL) as { title: string; why: string }[];
    expect(items.map((i) => i.title)).toEqual([strandedItemTitle('prog-a', COORD, U1)]);
    expect(items[0]!.why).toContain('its current conversation has not read its card');
    // Its own read proves it, and the next pass moves the binding.
    l.readCard(U2);
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
  });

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

  for (const readAfter of [false, true]) {
    it(`F1: a planted start of the old row's conversation under the recreated row never counts${readAfter ? ', though a card read by it is recorded after the planted start' : ''}, so a later renewal moves nothing`, () => {
          const l = lane();
      l.start('startup', U1);
      proveGeneration(l, U1);
      renew(l, U2, INC_REUSED);
      proveGeneration(l, U2);
      // The recreated row reports a startup naming the OLD row's conversation (a start report is stored as sent; the registry
      // still reads U2), so generation 3 is minted under the new row with conversation U1.
      l.t.advance(30_000);
      l.start('startup', U1, INC_REUSED);
      l.pass();
      expect(l.gen()).toMatchObject({ n: 3, state: 'carded' });
      // Other-row wins (round 4's security ruling): a read by U1 after the planted start does not make U1 the new row's.
      if (readAfter) l.readCard(U1);
      renew(l, U3, INC_REUSED);
      proveGeneration(l, U3);
      l.pass();
      l.pass();
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U1 });
      expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} went live: nothing of ${COORD}'s programmes moved (not-in-lineage)`);
      // ...and U1 is the old row's, so it is not left behind either: no item.
      expect(l.s.db.prepare("SELECT COUNT(*) AS n FROM operator_items WHERE program = 'prog-a'").get()).toEqual({ n: 0 });
    });
  }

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
      // The /clear's own go-live moved the programme to U2 (the start's class is not asked); stand it back on U1, so both U1 and U2 are proven and stale
      // at the renewal, with the placeholder on U2.
      l.s.db.prepare("UPDATE programs SET coordinatorUuid = ? WHERE slug = 'prog-a'").run(U1);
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

  // The card door records a read whatever the continuity row's mode, so the proof is the same in shadow; no walk goes live
  // there, and the pass's ask (`retryGoLiveRebind`) is the one that moves it.
  it('in shadow, a renewal whose conversations read their cards moves on the next pass by that proof alone, with no walk live', () => {
    const l = lane();
    l.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    l.start('startup', U1);
    l.pass(); l.readCard(U1); l.pass();
    // A renewal: the generation's own column reads `clearing` when the new conversation's startup arrives.
    l.t.advance(30_000);
    l.s.db.prepare("UPDATE continuity_generations SET state = 'clearing' WHERE id = ?").run(l.gen().id);
    l.registry[0] = { ...l.registry[0]!, uuid: U2 };
    l.start('startup', U2);
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', shadowState: 'carded' });
    expect(outcomeOf(l, 1)).toBe('renewed');
    // Not read yet: nothing moves, and its shadow walk is in flight, so nothing is raised.
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    l.readCard(U2);
    l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    expect(l.logs).toContain(`ccrc-server: generations: generation ${l.gen().id} is live: ${COORD}'s prog-a rebound to its new conversation`);
    expect(openWave(l, 2, U2)).toHaveProperty('id');
    expect(l.s.db.prepare('SELECT COUNT(*) AS n FROM operator_items').get()).toEqual({ n: 0 });
  });

  it('in shadow, a read by the new conversation\'s uuid before its own start proves nothing; one after it does', () => {
    const l = lane();
    l.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    l.start('startup', U1);
    l.pass(); l.readCard(U1); l.pass();
    // A read under U2 is recorded first, then U2's start is reported (a start report is stored as sent).
    l.readCard(U2);
    restart(l, U2, 'clear');
    l.pass(); l.pass();
    expect(l.gen()).toMatchObject({ n: 2 });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    l.readCard(U2);
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
  });

  it('in shadow, a new conversation that reads no card raises the item once its shadow walk ends, not before, and a later read still moves it', () => {
    const l = lane();
    l.s.setLaneArm(CONTINUITY_LANE, 'shadow', 2);
    l.start('startup', U1);
    l.pass(); l.readCard(U1); l.pass();
    restart(l, U2, 'clear');
    l.pass(); l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', shadowState: 'carded' });
    const stranded = () => l.s.db.prepare('SELECT title, why FROM operator_items WHERE soonLabel = ?').all(STRANDED_ITEM_SOON_LABEL) as { title: string; why: string }[];
    expect(stranded()).toEqual([]);
    // `carded`'s deadline passes unread: the shadow walk ends `degraded`, and the next pass raises the item, once.
    l.t.advance(60_000); l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', shadowState: 'degraded' });
    l.pass(); l.pass();
    expect(stranded().map((i) => i.title)).toEqual([strandedItemTitle('prog-a', COORD, U1)]);
    expect(stranded()[0]!.why).toContain('its current conversation has not read its card');
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    // A read after it still proves the conversation: the binding moves, and the item stands for the operator to dismiss.
    l.readCard(U2);
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    expect(stranded()).toHaveLength(1);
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

// Review G1 (round 4's probe, ported): the lineage counts a conversation by its own card read, never by the generation's
// `proven` flag, which a degrade clears; and a binding a confirmed renewal leaves behind raises the operator ONE item.
describe('G1: a renewed coordinator\'s lineage survives degraded renewals, and a binding left behind is never silent', () => {
  const U3 = '33333333-3333-4333-8333-333333333333';
  const U4 = '44444444-4444-4444-8444-444444444444';
  /** The degraded renewal's item exactly as `renewalActs.ts#raiseDegraded` raises it. */
  const raise = (l: Lane, n: number): number => l.s.raiseItem({ program: 'prog-a', runId: null, raisedBy: COORD, kind: 'do',
    title: degradedItemTitle(COORD, n, 'probes failed twice'), why: 'w', how: ['h'], options: null, neededBy: 'soon',
    soonLabel: RENEWAL_ITEM_SOON_LABEL, secretSlot: null, operatorClass: 'O5' }, l.t.ports.clock.wall(), 'ccrc');
  /** The operator's tick, with the registry read the tick door gives (`registryRowOf`). */
  const tickAs = (l: Lane, id: number, uuid: string) => l.s.tickWithMail(id, null, l.t.ports.clock.wall(), () => 1,
    { registry: { kind: 'measured', uuid }, registryIncarnation: { kind: 'measured', incarnation: INC }, actor: OPERATOR });
  /** Two failed probe rounds after the renewal's card read: the generation ends `degraded`. */
  const degradeTwice = (l: Lane, u: string): void => {
    l.pass(); l.readCard(u); l.pass(); l.answer('fail'); l.pass();
    l.t.advance(5_000);
    l.readCard(u); l.pass(); l.answer('fail'); l.pass();
    expect(l.gen()).toMatchObject({ state: 'degraded' });
  };
  /** A renewal that degrades before its conversation reads its card (its walk never reached probing). */
  const degradeUnread = (l: Lane): void => {
    l.pass();
    l.s.db.prepare("UPDATE continuity_generations SET state = 'degraded', walk = NULL, deadlineAt = NULL WHERE id = ?").run(l.gen().id);
  };
  const uncheckedItems = (l: Lane) => l.s.db.prepare(
    "SELECT id, title, why, how FROM operator_items WHERE soonLabel = ? ORDER BY id",
  ).all(UNCHECKED_ITEM_SOON_LABEL) as { id: number; title: string; why: string; how: string }[];
  const strandedItems = (l: Lane) => l.s.db.prepare(
    "SELECT id, program, raisedBy, kind, title, why, how, soonLabel, state FROM operator_items WHERE soonLabel = ? ORDER BY id",
  ).all(STRANDED_ITEM_SOON_LABEL) as { id: number; program: string; raisedBy: string; kind: string; title: string; why: string; soonLabel: string; state: string }[];

  // On the live walk the later-pass ask never reaches a generation that ended `degraded`; a coordinator's degraded walk, of any
  // start class, plans its degraded item instead, and that item's tick moves the item's programme: never a silent lockout.
  for (const source of ['clear', 'startup'] as const) {
    it(`a ${source === 'clear' ? '/clear' : 'crash respawn'} on the live walk that never reads its card ends degraded: its item is planned, and its tick moves the binding`, () => {
      const l = lane();
      l.start('startup', U1); proveGeneration(l, U1);
      restart(l, U2, source);
      l.pass();
      expect(l.gen()).toMatchObject({ n: 2, state: 'carded' });
      l.t.advance(60_000);
      l.pass();
      expect(l.gen()).toMatchObject({ n: 2, state: 'degraded' });
      const r = l.pass();
      expect(r.planned.filter((p) => p.act.kind === 'raise-item').map((p) => p.target.n)).toEqual([2]);
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
      expect(strandedItems(l)).toEqual([]);
      expect(tickAs(l, raise(l, 2), U2)).toMatchObject({ ok: true });
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    });
  }

  // #4573's late proof: a degraded generation whose conversation reads its current card in the stay and passes a start round
  // opened on that read goes back to `active`, and the go-live rebind moves the binding in that same step (`provesConversation`'s
  // `degraded` to `active`), inside that step's transaction; the settle of its renewal item is a planned act outside it. The
  // lineage's card reads are still the proof.
  it('a degraded renewal that proves itself late moves the binding in the step that leaves degraded, once', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2);
    degradeTwice(l, U2);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    l.t.advance(5_000);
    l.readCard(U2); l.pass();
    l.answer('pass');
    const r = l.pass();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    expect(r.planned.filter((p) => p.act.kind === 'settle-item').map((p) => p.target.n)).toEqual([2]);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
    expect(l.s.claimsProgramme(COORD, 'prog-a', U2)).toBe(true);
    const moves = () => (l.s.db.prepare("SELECT COUNT(*) AS n FROM programme_events WHERE program = 'prog-a' AND edge = 'coordinator' AND sessionUuid = ?").get(U2) as { n: number }).n;
    expect(moves()).toBe(1);
    l.pass();
    expect(moves()).toBe(1);
    expect(strandedItems(l)).toEqual([]);
  });

  it('case 1: a degraded renewal ticked to U2, then a later PASSED renewal to U3 moves the programme to U3', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); degradeTwice(l, U2);
    expect(tickAs(l, raise(l, 2), U2)).toMatchObject({ ok: true });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    renew(l, U3); proveGeneration(l, U3);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U3 });
    expect(strandedItems(l)).toEqual([]);
  });

  it('case 2: a tick, a second degraded renewal, and its tick: each tick moves the programme', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); degradeTwice(l, U2);
    expect(tickAs(l, raise(l, 2), U2)).toMatchObject({ ok: true });
    renew(l, U3); degradeTwice(l, U3);
    expect(tickAs(l, raise(l, 3), U3)).toMatchObject({ ok: true });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U3 });
  });

  it('case 3: the old generation degraded after its host ended (its proven flag cleared); the tick of its item still moves the programme', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    // What `degrade({ ...g, hostEnded: true })` writes from clearing: degraded, proven 0.
    l.s.db.prepare("UPDATE continuity_generations SET state = 'degraded', proven = 0, walk = NULL WHERE id = ?").run(l.gen().id);
    l.registry[0] = { ...l.registry[0]!, uuid: U2 };
    expect(tickAs(l, raise(l, 1), U2)).toMatchObject({ ok: true });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U2 });
  });

  it('a forged start (its conversation never read its card after it) still counts for nothing, at either proven flag', () => {
    for (const proven of [0, 1]) {
      const l = lane();
      l.start('startup', U1); l.pass();
      // Generation 1's walk is cleared to active without any card read by U1 (a shadow walk's clearing marks it proven).
      l.s.db.prepare("UPDATE continuity_generations SET state = 'active', proven = ?, walk = NULL WHERE id = ?").run(proven, l.gen().id);
      renew(l, U2); degradeTwice(l, U2);
      const res = tickAs(l, raise(l, 2), U2);
      expect(res).toMatchObject({ ok: false, why: 'rebind-refused', verdict: { why: 'not-in-lineage' } });
      expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    }
  });

  it('case 4: a binding on a same-row conversation that never read its card is not moved, and ONE item asks the operator to hand it over', () => {
    const l = lane();
    l.start('startup', U1); l.pass();
    l.s.db.prepare("UPDATE continuity_generations SET state = 'active', proven = 1, walk = NULL WHERE id = ?").run(l.gen().id);
    renew(l, U2); proveGeneration(l, U2);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    const items = strandedItems(l);
    expect(items).toEqual([expect.objectContaining({ program: 'prog-a', raisedBy: COORD, kind: 'do', state: 'open',
      title: `Programme prog-a is still bound to an earlier conversation of ${COORD} (${U1})` })]);
    expect(items[0]!.why).toContain('never read its card');
    expect(JSON.parse(String((items[0] as unknown as { how: string }).how)).join(' ')).toContain('Hand over');
    expect(l.s.raiseOriginOf(items[0]!.id)).toBe('ccrc');
    expect(l.logs).toContain(`ccrc-server: generations: prog-a is still bound to an earlier conversation of ${COORD} (unproven): an item asks the operator to hand it over`);
    // Later passes, and a later lane instance (the dedupe is the store's), raise no second item.
    l.pass(); l.pass(); l.t.advance(60_000); l.pass();
    expect(strandedItems(l)).toHaveLength(1);
    // ...nor after the operator dismissed it.
    l.s.db.prepare("UPDATE operator_items SET state = 'dismissed' WHERE id = ?").run(items[0]!.id);
    l.pass();
    expect(strandedItems(l)).toHaveLength(1);
  });

  it('its tick is a plain tick: it is no degraded renewal\'s item, so it moves nothing and refuses nothing', () => {
    const l = lane();
    l.start('startup', U1); l.pass();
    l.s.db.prepare("UPDATE continuity_generations SET state = 'active', proven = 1, walk = NULL WHERE id = ?").run(l.gen().id);
    renew(l, U2); proveGeneration(l, U2);
    const [item] = strandedItems(l);
    const res = tickAs(l, item!.id, U2);
    expect(res).toMatchObject({ ok: true });
    expect('rebound' in res).toBe(false);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
  });

  it('a renewal that degraded before its card was read, ticked to U2: the next passed renewal leaves U2 behind and raises its item', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); degradeUnread(l);
    expect(tickAs(l, raise(l, 2), U2)).toMatchObject({ ok: true });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    renew(l, U3); proveGeneration(l, U3);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    expect(strandedItems(l).map((i) => i.title)).toEqual([`Programme prog-a is still bound to an earlier conversation of ${COORD} (${U2})`]);
  });

  it('a go-live with the registry unlisted raises nothing; the first listed pass raises the item, once', () => {
    const l = lane();
    l.start('startup', U1); l.pass();
    l.s.db.prepare("UPDATE continuity_generations SET state = 'active', proven = 1, walk = NULL WHERE id = ?").run(l.gen().id);
    renew(l, U2);
    l.pass(); l.readCard(U2); l.pass(); l.answer('pass');
    l.passUnlisted();
    expect(l.gen()).toMatchObject({ n: 2, state: 'active' });
    expect(strandedItems(l)).toEqual([]);
    l.pass();
    expect(strandedItems(l)).toHaveLength(1);
    l.pass();
    expect(strandedItems(l)).toHaveLength(1);
  });

  it('a binding no generation of the session records is left behind visibly too (unrecorded)', () => {
    const l = lane();
    l.s.db.prepare("UPDATE programs SET coordinatorUuid = 'u-foreign' WHERE slug = 'prog-a'").run();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); proveGeneration(l, U2);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-foreign' });
    // Not shown to be this workspace's: the neutral item, never the Hand over one (the security review's ruling).
    expect(strandedItems(l)).toEqual([]);
    const items = uncheckedItems(l);
    expect(items.map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, 'u-foreign')]);
    expect(items[0]!.why).toContain('no generation of its workspace records');
  });

  it('a start recorded with no row incarnation is no lineage on the live walk: nothing moves, and either way its item is raised (#4542 carried both)', () => {
    // The bound conversation's generation recorded no row incarnation (a start reported before the field existed): proven by
    // its own card read, but in no row's lineage, so the renewal leaves the binding and its item asks for a Hand over.
    const before = lane();
    before.start('startup', U1, null); proveGeneration(before, U1);
    renew(before, U2); proveGeneration(before, U2);
    expect(outcomeOf(before, 1)).toBe('renewed');
    expect(before.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(strandedItems(before)).toEqual([]);
    expect(uncheckedItems(before).map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, U1)]);
    // The renewed generation itself recorded none: it has no lineage at all, and the go-live says so.
    const after = lane();
    after.start('startup', U1); proveGeneration(after, U1);
    renew(after, U2, null); proveGeneration(after, U2);
    expect(outcomeOf(after, 1)).toBe('renewed');
    expect(after.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(after.logs.some((x) => x.includes(`generation ${after.gen().id} went live`) && x.includes('no-lineage'))).toBe(true);
    // Never a silent lockout, and never a Hand over the server cannot vouch for: the neutral item asks the operator to check.
    expect(strandedItems(after)).toEqual([]);
    const items = uncheckedItems(after);
    expect(items.map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, U1)]);
    expect(items[0]!.why).toContain('recorded no workspace incarnation');
    expect(items[0]!.why).toContain('could not check which workspace');
  });

  it('a start with no row incarnation never raises an item for a conversation another row recorded, read by the registry row\'s current incarnation', () => {
    // The bound conversation U1 was recorded under the workspace's old row; the row was removed and added again under the same
    // id (the registry now reads INC), and the new conversation's start recorded no incarnation. Without the registry's
    // incarnation, U1 could not be told from this row's: it would be put to the operator, who could hand the programme on.
    const OLD = 'aaaaaaaa-0000-4000-8000-0000000000ff';
    const l = lane();
    l.start('startup', U1, OLD); proveGeneration(l, U1);
    renew(l, U2, null); proveGeneration(l, U2);
    for (let i = 0; i < 3; i += 1) l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(strandedItems(l)).toEqual([]);
    expect(uncheckedItems(l)).toEqual([]);
    // The control: the same conversation recorded under the row the registry holds now raises the neutral item.
    const ctl = lane();
    ctl.start('startup', U1, INC); proveGeneration(ctl, U1);
    renew(ctl, U2, null); proveGeneration(ctl, U2);
    expect(uncheckedItems(ctl).map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, U1)]);
  });

  it('nothing is raised while the registry row\'s incarnation was not read; the first pass that reads it raises the item', () => {
    const l = lane();
    l.registry[0] = { id: COORD, uuid: U1, lane: 'lane-a', child: { kind: 'none' } };
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); l.pass(); proveGeneration(l, U2);
    l.s.db.prepare("UPDATE programs SET coordinatorUuid = 'u-foreign' WHERE slug = 'prog-a'").run();
    for (let i = 0; i < 3; i += 1) l.pass();
    expect(uncheckedItems(l)).toEqual([]);
    l.registry[0] = { ...l.registry[0]!, incarnation: { kind: 'measured', incarnation: INC } };
    l.pass();
    expect(uncheckedItems(l).map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, 'u-foreign')]);
  });

  it('a lineage that cannot be read moves nothing, and a binding off the registry\'s conversation raises its item', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); proveGeneration(l, U2);
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    // The binding is stood back on U1, and the live generation's start can no longer be read (its uuid is empty).
    l.s.db.prepare("UPDATE programs SET coordinatorUuid = ? WHERE slug = 'prog-a'").run(U1);
    l.s.db.prepare("UPDATE continuity_starts SET uuid = '' WHERE id = (SELECT startId FROM continuity_generations WHERE id = ?)").run(l.gen().id);
    l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(l.logs.some((x) => x.includes('was not rebound (lineage-unreadable'))).toBe(true);
    expect(strandedItems(l)).toEqual([]);
    const items = uncheckedItems(l);
    expect(items.map((i) => i.title)).toEqual([uncheckedItemTitle('prog-a', COORD, U1)]);
    expect(items[0]!.why).toContain('could not be read');
  });

  it('an unreadable lineage never raises an item for a conversation another row recorded', () => {
    const OLD = 'aaaaaaaa-0000-4000-8000-0000000000ff';
    const l = lane();
    l.start('startup', U1, OLD); proveGeneration(l, U1);
    renew(l, U2); proveGeneration(l, U2);
    l.s.db.prepare("UPDATE continuity_starts SET uuid = '' WHERE id = (SELECT startId FROM continuity_generations WHERE id = ?)").run(l.gen().id);
    for (let i = 0; i < 3; i += 1) l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(l.logs.some((x) => x.includes('was not rebound (lineage-unreadable'))).toBe(true);
    expect(strandedItems(l)).toEqual([]);
    expect(uncheckedItems(l)).toEqual([]);
  });

  it('a healthy renewed coordinator, and a binding of another row, raise no item over many passes', () => {
    const healthy = lane();
    healthy.start('startup', U1); proveGeneration(healthy, U1);
    renew(healthy, U2); proveGeneration(healthy, U2);
    renew(healthy, U3); proveGeneration(healthy, U3);
    for (let i = 0; i < 4; i += 1) healthy.pass();
    expect(healthy.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U3 });
    expect(strandedItems(healthy)).toEqual([]);
    const reused = lane();
    reused.start('startup', U1); proveGeneration(reused, U1);
    renew(reused, U4, INC_REUSED); proveGeneration(reused, U4);
    for (let i = 0; i < 3; i += 1) reused.pass();
    expect(reused.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U1 });
    expect(strandedItems(reused)).toEqual([]);
  });
});

// Review round 5 (H1, H2).
describe('H1, H2: a lagging generation is quiet, and only the server\'s own item stands for a binding left behind', () => {
  const U3 = '33333333-3333-4333-8333-333333333333';
  const itemsTitled = (l: Lane, title: string) => l.s.db.prepare('SELECT id FROM operator_items WHERE title = ? ORDER BY id').all(title) as { id: number }[];

  it('H1 (round 4\'s probe case 5): a binding already on the registry\'s conversation, ahead of the active generation, logs nothing and raises nothing', () => {
    const l = lane();
    l.start('startup', U1); proveGeneration(l, U1);
    renew(l, U2); proveGeneration(l, U2); l.pass();
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U2 });
    // A new conversation U3 whose start report never arrived; the operator handed the programme to the same id's current one.
    l.registry[0] = { ...l.registry[0]!, uuid: U3 };
    l.s.db.prepare("UPDATE programs SET coordinatorUuid = ? WHERE slug = 'prog-a'").run(U3);
    const before = l.logs.length;
    for (let i = 0; i < 5; i += 1) { l.t.advance(60_000); l.pass(); }
    expect(l.logs.slice(before).filter((x) => /rebound|went live|is live|still bound/.test(x))).toEqual([]);
    expect(l.s.db.prepare('SELECT COUNT(*) AS n FROM operator_items').get()).toEqual({ n: 0 });
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: U3 });
  });

  it('H2: a look-alike the coordinator raised first never stands for the server\'s item, which is raised once', () => {
    const l = lane();
    l.start('startup', U1); l.pass();
    l.s.db.prepare("UPDATE continuity_generations SET state = 'active', proven = 1, walk = NULL WHERE id = ?").run(l.gen().id);
    const title = strandedItemTitle('prog-a', COORD, U1);
    l.s.raiseItem({ program: 'prog-a', runId: null, raisedBy: COORD, kind: 'do', title, why: 'w', how: ['h'], options: null,
      neededBy: 'soon', soonLabel: STRANDED_ITEM_SOON_LABEL, secretSlot: null, operatorClass: 'O5' }, l.t.ports.clock.wall(), 'coordinator');
    renew(l, U2); proveGeneration(l, U2);
    l.pass(); l.pass();
    const items = itemsTitled(l, title);
    expect(items).toHaveLength(2);
    expect(items.map((i) => l.s.raiseOriginOf(i.id))).toEqual(['coordinator', 'ccrc']);
  });

  it('H2: strandedItemStands is the server\'s item with the exact title, in any state', () => {
    const t = 'Programme prog-a is still bound to an earlier conversation of lane-a (u-1)';
    expect(strandedItemStands([{ title: t, origin: 'ccrc' }], t)).toBe(true);
    expect(strandedItemStands([{ title: t, origin: 'coordinator' }, { title: t, origin: null }], t)).toBe(false);
    expect(strandedItemStands([{ title: `${t} more`, origin: 'ccrc' }], t)).toBe(false);
  });
});
