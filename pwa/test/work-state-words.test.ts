// Collaboration section 3, Task 10: the words of the console's work-state card. The reader is the one reader of the GET's
// answer; an answer that does not narrow is failed, never an empty state.
import { describe, expect, it } from 'vitest';
import { WORK_STATE_PHASES } from '../../shared/work-state';
import {
  WORK_STATE_WORDS as W, otherRunLine, phaseLine, phaseMeaning, readWorkState, unreadableLine, workStateIsEmpty, workStatePill,
} from '../src/session/workStateWords';

const state = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  goal: 'ship the card', phase: 'building', reason: 'tests first', phaseAt: Date.UTC(2026, 11, 5, 14, 2), tried: [], artifacts: [],
  updatedAt: 1, unreadable: 0, ...over,
});
const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  sessionId: 's1', run: { id: 7, program: 'p', wave: 2 }, state: state(), thread: { kind: 'none' }, printable: true, ...over,
});

describe('readWorkState', () => {
  it('reads a whole answer', () => {
    const r = readWorkState(body({ thread: { kind: 'note', next: 'push', waitsOn: '' } }));
    expect(r.kind).toBe('read');
    if (r.kind === 'read') {
      expect(r.view.state.goal).toBe('ship the card');
      expect(r.view.thread).toEqual({ kind: 'note', next: 'push', waitsOn: '' });
      expect(r.view.run).toEqual({ id: 7, program: 'p', wave: 2 });
    }
  });

  it('reads a malformed answer as failed, never as an empty state', () => {
    const bad: unknown[] = [
      null, undefined, 'x', [], {}, body({ state: null }), body({ state: state({ phase: 'dancing' }) }), body({ state: state({ tried: 'none' }) }),
      body({ state: state({ tried: [{ what: 1 }] }) }), body({ state: state({ unreadable: -1 }) }), body({ thread: { kind: 'other' } }),
      body({ printable: 'yes' }), body({ run: { id: 'x' } }), body({ state: state({ goal: 5 }) }),
      // Fix round 1, F9: each check of a row, the thread note, the times and the run has a body that only it refuses.
      body({ state: state({ artifacts: [{ label: 'l', ref: 'r' }] }) }), body({ state: state({ artifacts: [{ label: 1, ref: 'r', at: 1 }] }) }),
      body({ state: state({ artifacts: [{ label: 'l', ref: 2, at: 1 }] }) }), body({ state: state({ tried: [{ what: 'w', why: 'y' }] }) }),
      body({ thread: { kind: 'note', next: 'push' } }), body({ thread: { kind: 'note', waitsOn: '' } }),
      body({ state: state({ reason: 5 }) }), body({ state: state({ phaseAt: 'noon' }) }), body({ state: state({ updatedAt: 'x' }) }),
      body({ run: { id: 7, wave: 2 } }), body({ run: { id: 7, program: 'p' } }), body({ run: { id: 7, program: 'p', wave: -1 } }),
      body({ sessionId: 7 }),
    ];
    for (const b of bad) {
      const r = readWorkState(b);
      expect(r.kind).toBe('failed');
      expect(r).not.toHaveProperty('view');
    }
  });

  it('keeps an empty state empty and a failed read apart in words', () => {
    const empty = readWorkState(body({ state: state({ goal: null, phase: null, reason: null, phaseAt: null, updatedAt: null }) }));
    expect(empty.kind === 'read' && workStateIsEmpty(empty.view.state)).toBe(true);
    expect(W.failed).not.toMatch(/no work state/i);
    expect(W.empty).not.toBe(W.failed);
  });
});

describe('the lines', () => {
  it('gives every phase its line and meaning; the line holds the server\'s facts only, never the session\'s reason (F14)', () => {
    for (const p of WORK_STATE_PHASES) {
      const line = phaseLine(state({ phase: p, reason: 'why' }) as never, new Date(Date.UTC(2026, 11, 5, 15)));
      expect(line).toContain(`Phase: ${p}`);
      expect(line).not.toContain('why');
      expect(phaseMeaning(p).length).toBeGreaterThan(0);
    }
  });

  it('says when the session\'s state is another run\'s, and nothing when it is this run\'s (F3)', () => {
    expect(otherRunLine({ id: 7, program: 'p', wave: 2 }, 7)).toBeNull();
    expect(otherRunLine({ id: 7, program: 'p', wave: 2, closed: true }, 7)).toBeNull();
    expect(otherRunLine({ id: 8, program: 'p', wave: 3, closed: false }, 7)).toBe('This session now works run 8 (p, wave 3), so its work state is not shown for run 7.');
    expect(otherRunLine(null, 7)).toBe('This session works no run now, so its work state is not shown for run 7.');
  });

  it('never says a session "now works" a run that has closed (review 5147 F4); an older server\'s answer names the latest run', () => {
    expect(otherRunLine({ id: 8, program: 'p', wave: 3, closed: true }, 7)).toBe('This session\'s latest run, run 8 (p, wave 3), has closed, so its work state is not shown for run 7.');
    expect(otherRunLine({ id: 8, program: 'p', wave: 3 }, 7)).toBe('This session\'s latest run is run 8 (p, wave 3), so its work state is not shown for run 7.');
  });

  it('reads the run\'s closed flag when it is a boolean, leaves it out when the server sent none, and refuses any other value', () => {
    for (const closed of [true, false]) {
      const r = readWorkState(body({ run: { id: 7, program: 'p', wave: 2, closed } }));
      expect(r.kind === 'read' && r.view.run).toEqual({ id: 7, program: 'p', wave: 2, closed });
    }
    const older = readWorkState(body({ run: { id: 7, program: 'p', wave: 2 } }));
    expect(older.kind === 'read' && older.view.run).toEqual({ id: 7, program: 'p', wave: 2 });
    expect(readWorkState(body({ run: { id: 7, program: 'p', wave: 2, closed: 'yes' } })).kind).toBe('failed');
  });

  it('says nothing without a phase and counts unreadable entries', () => {
    expect(phaseLine(state({ phase: null }) as never)).toBeNull();
    expect(unreadableLine(2)).toBe('2 entries could not be read');
    expect(unreadableLine(1)).toBe('1 entry could not be read');
  });

  it('gives the bare phase word as the pill, and none without a phase', () => {
    for (const p of WORK_STATE_PHASES) expect(workStatePill(state({ phase: p }) as never)).toBe(p);
    expect(workStatePill(state({ phase: null }) as never)).toBeUndefined();
  });
});
