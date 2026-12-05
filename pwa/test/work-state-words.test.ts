// Collaboration section 3, Task 10: the words of the console's work-state card. The reader is the one reader of the GET's
// answer; an answer that does not narrow is failed, never an empty state.
import { describe, expect, it } from 'vitest';
import { WORK_STATE_PHASES } from '../../shared/work-state';
import {
  WORK_STATE_WORDS as W, phaseLine, phaseMeaning, readWorkState, unreadableLine, workStateIsEmpty,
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
  it('gives every phase its line and meaning', () => {
    for (const p of WORK_STATE_PHASES) {
      const line = phaseLine(state({ phase: p, reason: 'why' }) as never, new Date(Date.UTC(2026, 11, 5, 15)));
      expect(line).toContain(`Phase: ${p}`);
      expect(line).toContain('— why');
      expect(phaseMeaning(p).length).toBeGreaterThan(0);
    }
  });

  it('says nothing without a phase and counts unreadable entries', () => {
    expect(phaseLine(state({ phase: null }) as never)).toBeNull();
    expect(unreadableLine(2)).toBe('2 entries could not be read');
    expect(unreadableLine(1)).toBe('1 entry could not be read');
  });
});
