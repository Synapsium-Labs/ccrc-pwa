// The work state's table, its one writer and its one reader (collaboration section 3; plan
// `2026-12-05-overlord-collab-work-state.md`, Task 2). Keyed on session, incarnation and run; a field that does not narrow
// reads null and counts in `unreadable`; a failed read is never "no phase".
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { appendWorkStateEntry, phaseOf, workStateEntriesOf, type WorkStateEntryRow } from '../src/continuity/workStateStore.js';
import { workStateOf } from '../src/continuity/workState.js';
import { mkTmp } from './tmpHelpers.js';
import { ALL, rel } from './single-definition/helpers.js';
import { sqlWrites } from './single-definition/sqlStatements.js';

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-work-state-store-'), '.ccrc', 'coord.db')));
const row = (over: Partial<WorkStateEntryRow> = {}): WorkStateEntryRow => ({
  sessionId: 'sess-a', incarnation: 'inc-1', runId: 7, at: 1_000, goal: null, phase: null, reason: null, tried: null, artifacts: null, ...over,
});

describe('work_state_entries: the writer and the reader', () => {
  it('writes one row with exactly the columns, and reads it back whole', () => {
    const { db } = store();
    const r = row({ goal: 'g', phase: 'building', reason: 'plan agreed', tried: [{ what: 'a', why: 'b' }], artifacts: [{ label: 'pr', ref: '#1' }] });
    const w = appendWorkStateEntry(db, r);
    expect(w).toEqual({ ok: true, id: expect.any(Number) });
    expect(db.prepare('SELECT count(*) AS n FROM work_state_entries').get()).toEqual({ n: 1 });
    const got = workStateEntriesOf(db, 'sess-a', 'inc-1', 7);
    expect(got).toEqual({ ok: true, unreadable: 0, entries: [{ ...r, id: (w as { id: number }).id }] });
  });

  it('reads oldest first', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ goal: 'one', at: 5 }));
    appendWorkStateEntry(db, row({ goal: 'two', at: 1 }));
    const got = workStateEntriesOf(db, 'sess-a', 'inc-1', 7);
    expect(got.ok && got.entries.map((e) => e.goal)).toEqual(['one', 'two']);
  });

  it('keys on all three parts: another incarnation, another run, another session, or NULL against a number, is not read', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ goal: 'mine' }));
    appendWorkStateEntry(db, row({ incarnation: 'inc-2', goal: 'reused id' }));
    appendWorkStateEntry(db, row({ runId: 8, goal: 'other run' }));
    appendWorkStateEntry(db, row({ runId: null, goal: 'no run' }));
    appendWorkStateEntry(db, row({ sessionId: 'sess-b', goal: 'other session' }));
    const got = workStateEntriesOf(db, 'sess-a', 'inc-1', 7);
    expect(got.ok && got.entries.map((e) => e.goal)).toEqual(['mine']);
  });

  it('a NULL run matches NULL only', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ runId: null, goal: 'no run' }));
    appendWorkStateEntry(db, row({ runId: 7, goal: 'run' }));
    const got = workStateEntriesOf(db, 'sess-a', 'inc-1', null);
    expect(got.ok && got.entries.map((e) => e.goal)).toEqual(['no run']);
  });

  it('a malformed tried row and an unknown phase each read null and count in unreadable, never dropped', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ goal: 'ok' }));
    db.exec("INSERT INTO work_state_entries (sessionId, incarnation, runId, at, goal, tried) VALUES ('sess-a', 'inc-1', 7, 2, 'g2', '[{\"what\":1}]')");
    db.exec("INSERT INTO work_state_entries (sessionId, incarnation, runId, at, goal, phase) VALUES ('sess-a', 'inc-1', 7, 3, 'g3', 'napping')");
    db.exec("INSERT INTO work_state_entries (sessionId, incarnation, runId, at, artifacts) VALUES ('sess-a', 'inc-1', 7, 4, 'not json')");
    const got = workStateEntriesOf(db, 'sess-a', 'inc-1', 7);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.entries).toHaveLength(4);
    expect(got.unreadable).toBe(3);
    expect(got.entries[1]!.tried).toBeNull();
    expect(got.entries[2]!.phase).toBeNull();
    expect(got.entries[2]!.goal).toBe('g3');
    expect(got.entries[3]!.artifacts).toBeNull();
  });

  it('a failed read or write is a detail, never a throw', () => {
    const { db } = store();
    db.exec('DROP TABLE work_state_entries');
    expect(workStateEntriesOf(db, 's', 'i', null)).toEqual({ ok: false, detail: expect.stringMatching(/work_state_entries/) });
    expect(appendWorkStateEntry(db, row())).toEqual({ ok: false, detail: expect.stringMatching(/work_state_entries/) });
  });
});

describe('phaseOf', () => {
  it('answers null with no entry', () => {
    expect(phaseOf(store().db, 'sess-a', 7)).toEqual({ ok: true, phase: null });
  });

  it('answers the newest readable phase of the newest incarnation that wrote for the run', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ incarnation: 'inc-1', phase: 'waiting', reason: 'r' }));
    appendWorkStateEntry(db, row({ incarnation: 'inc-2', phase: 'reading', reason: 'r' }));
    appendWorkStateEntry(db, row({ incarnation: 'inc-2', phase: 'checking', reason: 'r' }));
    appendWorkStateEntry(db, row({ incarnation: 'inc-2', goal: 'only a goal' }));
    appendWorkStateEntry(db, row({ runId: 8, phase: 'done', reason: 'r' }));
    expect(phaseOf(db, 'sess-a', 7)).toEqual({ ok: true, phase: 'checking' });
  });

  it('skips an unknown phase word to the newest one that reads', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ phase: 'building', reason: 'r' }));
    db.exec("INSERT INTO work_state_entries (sessionId, incarnation, runId, at, phase) VALUES ('sess-a', 'inc-1', 7, 2, 'napping')");
    expect(phaseOf(db, 'sess-a', 7)).toEqual({ ok: true, phase: 'building' });
  });

  it('agrees with the fold after a backward clock step: both take the newest entry by id (fix round 1, F5)', () => {
    const { db } = store();
    appendWorkStateEntry(db, row({ at: 2_000, phase: 'building', reason: 'first' }));
    appendWorkStateEntry(db, row({ at: 1_000, phase: 'checking', reason: 'second, after the clock stepped back' }));
    const read = workStateEntriesOf(db, 'sess-a', 'inc-1', 7);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(phaseOf(db, 'sess-a', 7)).toEqual({ ok: true, phase: 'checking' });
    expect(workStateOf(read.entries, read.unreadable)).toMatchObject({ phase: 'checking', reason: 'second, after the clock stepped back' });
  });

  it('answers { ok: false } when the read fails, never "no phase"', () => {
    const { db } = store();
    db.exec('DROP TABLE work_state_entries');
    expect(phaseOf(db, 'sess-a', 7)).toEqual({ ok: false });
  });
});

describe('the migration and the census', () => {
  it('the entry is found by its table name, creates the table and its key index, and seeds work-state shadow', () => {
    const entry = MIGRATIONS.find((m) => m.includes('CREATE TABLE work_state_entries'))!;
    expect(entry).toMatch(/CREATE INDEX work_state_entries_key ON work_state_entries \(sessionId, incarnation, runId, id\);/);
    expect(entry).toMatch(/INSERT OR IGNORE INTO lane_arm_settings \(lane, choice, updatedAt\) VALUES \('work-state', 'shadow', 0\);/);
    const s = store();
    expect(s.laneArmSetting('work-state')).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
  });

  it('ONE WRITER: every SQL write of work_state_entries is appendWorkStateEntry', () => {
    const writers = [...new Set(sqlWrites(ALL.filter((f) => !rel(f).startsWith('pwa/')), ['work_state_entries']).map((w) => w.writer))];
    expect(writers).toEqual(['server/src/continuity/workStateStore.ts#appendWorkStateEntry']);
  });
});
