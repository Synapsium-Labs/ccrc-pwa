// The name pool's ask lane (delegated rulings design 2026-12-02 sections 4.2 and 6.3; plan `2026-12-04-dr-name-pool.md`
// Task 6): it reads the facts, asks `namePoolAskVerdict` per character and writes what the decider answers, over the real
// tables (through the store module's functions) in a fixture home. Its log lines are written once a change.
import { describe, it, expect, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import {
  namePoolLastAnswer, namePoolOpenAsks, namePoolUnused, writeNamePool,
} from '../src/coord/namePoolStore.js';
import { createNamePoolAskLane, type NamePoolAskPorts } from '../src/face/namePoolAskLane.js';
import type { PoolListRead } from '../src/face/namePool.js';
import { NAME_POOL_ASK_BOUND_MS, NAME_POOL_FLOOR, NAME_POOL_HOUR_MS } from '../../shared/namePool.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import type { Rung } from '../../shared/overlord-ladder.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const T0 = 1_800_000_000_000;
const DESIGNATED = { kind: 'designated', sessionId: 'lane-a-overlord', term: 1, row: null } as unknown as DesignationRead;
const NOT_DESIGNATED: DesignationRead = { kind: 'not-designated', row: null };

interface Rig {
  db: DatabaseSync; lines: string[]; ports: NamePoolAskPorts;
  set: (over: { designation?: DesignationRead | 'throw'; rung?: Rung | 'unmeasured'; list?: PoolListRead; openThrows?: boolean; writeThrows?: boolean }) => void;
}
function rig(): Rig {
  const db = openCoordDb(path.join(mkTmp('ccrc-name-pool-lane-'), '.ccrc', 'coord.db'));
  const lines: string[] = [];
  let designation: DesignationRead | 'throw' = DESIGNATED;
  let rung: Rung | 'unmeasured' = 'full';
  let list: PoolListRead = { state: 'none' };
  let openThrows = false;
  let writeThrows = false;
  const ports: NamePoolAskPorts = {
    coord: {
      designationRead: () => { if (designation === 'throw') throw new Error('designation read failed'); return designation; },
      namePoolOpenAsks: () => { if (openThrows) throw new Error('asks read failed'); return namePoolOpenAsks(db); },
      namePoolLastAnswer: (c) => namePoolLastAnswer(db, c),
      namePoolUnused: (c) => namePoolUnused(db, c),
      writeNamePool: (op) => { if (writeThrows) throw new Error('disk full'); return writeNamePool(db, op); },
    },
    rung: () => (rung === 'unmeasured' ? { kind: 'unmeasured', why: 'no ladder' } : { kind: 'measured', value: rung }),
    list: () => list,
    log: (line) => { lines.push(line); },
  };
  return {
    db, lines, ports,
    set: (o) => {
      if (o.designation !== undefined) designation = o.designation;
      if (o.rung !== undefined) rung = o.rung;
      if (o.list !== undefined) list = o.list;
      if (o.openThrows !== undefined) openThrows = o.openThrows;
      if (o.writeThrows !== undefined) writeThrows = o.writeThrows;
    },
  };
}
const asksOf = (db: DatabaseSync) => namePoolOpenAsks(db).map((a) => [a.character, a.askedAt]);
const fill = (db: DatabaseSync, character: 'orb' | 'dark-lord', n: number, generation: number, at: number): void => {
  const r = writeNamePool(db, { op: 'open-ask', character, at });
  if (!r.ok || r.askId === undefined) throw new Error('no ask');
  const rows = Array.from({ length: n }, (_, i) => {
    const name = `Name${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`;
    const joined = `${name} the Calm`;
    return { name, title: 'the Calm', joined, folded: joined.toLowerCase() };
  });
  writeNamePool(db, { op: 'store-batch', askId: r.askId, character, generation, rows, dropped: 0, why: null, at });
};

describe('the name pool ask lane', () => {
  it('opens one ask for each character whose pool is below the floor, and the next pass holds ask-open', () => {
    const r = rig();
    const lane = createNamePoolAskLane(r.ports);
    lane.pass(T0);
    expect(asksOf(r.db)).toEqual([['orb', T0], ['dark-lord', T0]]);
    expect(r.lines).toEqual([]);
    lane.pass(T0 + 1000);
    expect(asksOf(r.db)).toEqual([['orb', T0], ['dark-lord', T0]]);
    expect(r.lines).toEqual(['ccrc-server: the name pool ask holds for orb: ask-open', 'ccrc-server: the name pool ask holds for dark-lord: ask-open']);
  });

  it('writes a hold line once a change, never once a pass', () => {
    const r = rig();
    r.set({ rung: 'off' });
    const lane = createNamePoolAskLane(r.ports);
    lane.pass(T0);
    lane.pass(T0 + 1);
    lane.pass(T0 + 2);
    expect(r.lines).toEqual(['ccrc-server: the name pool ask holds for orb: rung-off', 'ccrc-server: the name pool ask holds for dark-lord: rung-off']);
    r.set({ designation: NOT_DESIGNATED });
    lane.pass(T0 + 3);
    expect(r.lines.slice(2)).toEqual(['ccrc-server: the name pool ask holds for orb: not-designated', 'ccrc-server: the name pool ask holds for dark-lord: not-designated']);
    expect(asksOf(r.db)).toEqual([]);
  });

  it('ends an ask left unanswered past its bound, and asks again on a later pass', () => {
    const r = rig();
    const lane = createNamePoolAskLane(r.ports);
    lane.pass(T0);
    lane.pass(T0 + NAME_POOL_ASK_BOUND_MS);
    expect(asksOf(r.db)).toEqual([]);
    expect(r.lines.filter((l) => l.includes('ended unanswered'))).toHaveLength(2);
    expect(namePoolLastAnswer(r.db, 'orb'), 'an expired ask spends no hour').toBeNull();
    lane.pass(T0 + NAME_POOL_ASK_BOUND_MS + 1);
    expect(asksOf(r.db)).toEqual([['orb', T0 + NAME_POOL_ASK_BOUND_MS + 1], ['dark-lord', T0 + NAME_POOL_ASK_BOUND_MS + 1]]);
  });

  // Review 4898 F2: a write that succeeds clears the character's last word, so the same hold after it is a change and is
  // logged again. Here the word before the writes is the hold itself (ask-open), so only the clear can log it a second time.
  it('a write that succeeds clears the last word: the same hold after an expiry and a new ask is logged again', () => {
    const r = rig();
    const lane = createNamePoolAskLane(r.ports);
    const held = 'ccrc-server: the name pool ask holds for orb: ask-open';
    lane.pass(T0);
    lane.pass(T0 + 1_000);
    expect(r.lines.filter((l) => l === held)).toHaveLength(1);
    lane.pass(T0 + NAME_POOL_ASK_BOUND_MS);
    lane.pass(T0 + NAME_POOL_ASK_BOUND_MS + 1);
    lane.pass(T0 + NAME_POOL_ASK_BOUND_MS + 2);
    expect(r.lines.filter((l) => l === held)).toHaveLength(2);
  });

  it('counts only the names the die can roll: rows checked under the list in force', () => {
    const r = rig();
    fill(r.db, 'orb', NAME_POOL_FLOOR, 2, T0 - 2 * NAME_POOL_HOUR_MS);
    r.set({ list: { state: 'list', list: { key: 'k', entries: [] } as never, generation: 2 } });
    const lane = createNamePoolAskLane(r.ports);
    lane.pass(T0);
    expect(asksOf(r.db), 'the orb is at the floor').toEqual([['dark-lord', T0]]);
    expect(r.lines).toEqual(['ccrc-server: the name pool ask holds for orb: at-floor']);
    // A new upload (generation 3): the orb's twenty rows are no longer servable, so its pool is empty.
    r.set({ list: { state: 'list', list: { key: 'k', entries: [] } as never, generation: 3 } });
    lane.pass(T0 + 1);
    expect(asksOf(r.db)).toEqual([['dark-lord', T0], ['orb', T0 + 1]]);
  });

  it('holds within the hour of the last answered batch', () => {
    const r = rig();
    fill(r.db, 'orb', 1, 0, T0 - NAME_POOL_HOUR_MS + 5);
    const lane = createNamePoolAskLane(r.ports);
    lane.pass(T0);
    expect(asksOf(r.db)).toEqual([['dark-lord', T0]]);
    expect(r.lines).toEqual(['ccrc-server: the name pool ask holds for orb: hour-spent']);
  });

  it('holds, unmeasured, on a list it cannot read, an open-asks read that fails, or a designation that throws', () => {
    for (const set of [{ list: { state: 'unreadable' } as PoolListRead }, { openThrows: true }, { designation: 'throw' as const }]) {
      const r = rig();
      r.set(set);
      createNamePoolAskLane(r.ports).pass(T0);
      expect(r.db.prepare('SELECT COUNT(*) AS n FROM face_name_pool_asks').get(), JSON.stringify(set)).toEqual({ n: 0 });
      expect(r.lines, JSON.stringify(set)).toEqual(['ccrc-server: the name pool ask holds for orb: unmeasured', 'ccrc-server: the name pool ask holds for dark-lord: unmeasured']);
    }
    const r = rig();
    r.set({ rung: 'unmeasured' });
    createNamePoolAskLane(r.ports).pass(T0);
    expect(asksOf(r.db)).toEqual([]);
    expect(r.lines[0]).toBe('ccrc-server: the name pool ask holds for orb: rung-unmeasured');
  });

  it('asks at chat, the rung a Pause lowers to', () => {
    const r = rig();
    r.set({ rung: 'chat' });
    createNamePoolAskLane(r.ports).pass(T0);
    expect(asksOf(r.db)).toHaveLength(2);
  });

  it('a write that throws is logged, and the other character still runs', () => {
    const r = rig();
    r.set({ writeThrows: true });
    createNamePoolAskLane(r.ports).pass(T0);
    expect(r.lines).toEqual([
      "ccrc-server: the name pool ask lane's write for orb failed: disk full",
      "ccrc-server: the name pool ask lane's write for dark-lord failed: disk full",
    ]);
  });

  it('a write that keeps failing is logged once, not every pass, and its mark stays until a write succeeds (review 4890 F6)', () => {
    const r = rig();
    r.set({ writeThrows: true });
    const lane = createNamePoolAskLane(r.ports);
    for (const at of [T0, T0 + 2_000, T0 + 4_000]) lane.pass(at);
    expect(r.lines).toEqual([
      "ccrc-server: the name pool ask lane's write for orb failed: disk full",
      "ccrc-server: the name pool ask lane's write for dark-lord failed: disk full",
    ]);
    r.set({ writeThrows: false });
    lane.pass(T0 + 6_000);
    expect(asksOf(r.db)).toEqual([['orb', T0 + 6_000], ['dark-lord', T0 + 6_000]]);
    expect(r.lines).toHaveLength(2);
    lane.pass(T0 + 8_000);
    lane.pass(T0 + 10_000);
    expect(r.lines.slice(2)).toEqual(['ccrc-server: the name pool ask holds for orb: ask-open', 'ccrc-server: the name pool ask holds for dark-lord: ask-open']);
  });

  it('a writer that keeps refusing is logged once too', () => {
    const r = rig();
    const lane = createNamePoolAskLane({ ...r.ports, coord: { ...r.ports.coord, writeNamePool: () => ({ ok: false, error: 'ask-open' }) } });
    for (const at of [T0, T0 + 2_000, T0 + 4_000]) lane.pass(at);
    expect(r.lines).toEqual([
      'ccrc-server: the name pool ask for orb could not open: ask-open',
      'ccrc-server: the name pool ask for dark-lord could not open: ask-open',
    ]);
  });
});
