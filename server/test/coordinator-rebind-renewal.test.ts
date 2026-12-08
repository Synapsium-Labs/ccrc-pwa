// A renewed coordinator keeps its programme (D-TBD-coordinator-rebind-after-renewal). A programme is bound to its coordinator
// by session id AND conversation uuid (`programs.coordinator`, `coordinatorUuid`), and every coordinator call is refused
// `not-your-programme` once the session's conversation uuid moves on (`coordinatesProgramme`). A renewal of a coordinator
// keeps the session id and starts a new conversation. These cases walk a real coord.db through the generations lane, with
// the fake time ports and a fake registry; nothing here reaches the fleet.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { GenRow } from '../src/continuity/continuityStore.js';
import { generationsPass, type EmptyTries, type GenerationsDeps, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { fakeTime, FAKE_T0, type FakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'lane-a-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const OPERATOR = { kind: 'operator' as const, id: 'unmeasured' };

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
  start(source: string, uuid: string): void;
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
    start: (source, uuid) => {
      n += 1;
      const r = s.insertStart({ sessionId: COORD, reportId: `r-${n}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1',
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

/** A renewal of the coordinator: the registry now reads its new conversation, and the new conversation's start is reported. */
function renew(l: Lane, uuid: string): void {
  l.t.advance(30_000);
  l.registry[0] = { ...l.registry[0]!, uuid };
  l.start('clear', uuid);
}

describe('Task 0: what a PASSED renewal does to a uuid-bound coordinator\'s programme', () => {
  it('characterization: the renewed generation goes live with its probes passed, and the programme is still bound to the old conversation', () => {
    const l = lane();
    l.start('startup', U1);
    proveGeneration(l, U1);
    expect(l.s.claimsProgramme(COORD, 'prog-a', U1)).toBe(true);
    renew(l, U2);
    proveGeneration(l, U2);
    expect(l.gen()).toMatchObject({ n: 2, sessionId: COORD });
    // Nothing moved the binding: the coordinator's calls under its new conversation are refused `not-your-programme`.
    expect(l.s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: COORD, coordinatorUuid: U1 });
    expect(l.s.claimsProgramme(COORD, 'prog-a', U2)).toBe(false);
  });
});
