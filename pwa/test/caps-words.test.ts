// The adaptive cap's line in the caps control (collaboration design section 5, plan Task 10): one pure sentence over
// the server's `capNow.adaptive` block, read through `readCapNow` alone. Null whenever there is nothing to say.
import { describe, it, expect } from 'vitest';
import { capAdaptiveWords } from '../src/fleet/capsWords';
import { CAP_SIGNALS, type CapAdaptiveNow, type CapSignal } from '../../shared/runCap';
import type { CoordCapsView } from '../../shared/api';

const GiB = 2 ** 30;
const DERIVED = { kind: 'measured', cap: 8, bound: 'cores', memTotalBytes: 64 * GiB, cores: 16 } as const;
const BLOCK = (over: Partial<CapAdaptiveNow> = {}): CapAdaptiveNow =>
  ({ mode: 'live', ceiling: 8, effective: 4, signals: ['memory', 'oom-end'], movedAt: 1000, ...over });
const VIEW = (adaptive?: unknown): CoordCapsView =>
  ({ caps: { maxConcurrentWorkers: 8 }, usage: { running: 2 },
    capNow: { mode: 'automatic', cap: 8, derived: DERIVED, ...(adaptive === undefined ? {} : { adaptive }) } }) as unknown as CoordCapsView;

describe('capAdaptiveWords', () => {
  it('live below the ceiling: the effective cap, the ceiling and the signals in judging order', () => {
    expect(capAdaptiveWords(VIEW(BLOCK()))).toBe('Running at 4 of 8: memory, out-of-memory end');
  });

  it('names the signals in CAP_SIGNALS order whatever order the server sent them in', () => {
    expect(capAdaptiveWords(VIEW(BLOCK({ signals: ['oom-end', 'memory'] })))).toBe('Running at 4 of 8: memory, out-of-memory end');
  });

  it('has plain words for every signal', () => {
    const words: Record<CapSignal, string> = {
      memory: 'memory', 'oom-end': 'out-of-memory end', 'stall-burst': 'stalled workers',
      'provider-overload': 'provider failures', 'test-queue': 'test queue',
    };
    for (const s of CAP_SIGNALS) expect(capAdaptiveWords(VIEW(BLOCK({ signals: [s] })))).toBe(`Running at 4 of 8: ${words[s]}`);
    expect(capAdaptiveWords(VIEW(BLOCK({ signals: [...CAP_SIGNALS] }))))
      .toBe('Running at 4 of 8: memory, out-of-memory end, stalled workers, provider failures, test queue');
  });

  it('live, below the ceiling and no signals: it is climbing back', () => {
    expect(capAdaptiveWords(VIEW(BLOCK({ effective: 6, signals: [] })))).toBe('Running at 6 of 8, climbing back');
  });

  it('shadow below the ceiling: what it would run at', () => {
    expect(capAdaptiveWords(VIEW(BLOCK({ mode: 'shadow' })))).toBe('Would run at 4 of 8 (shadow): memory, out-of-memory end');
  });

  it('shadow, no signals: would be climbing back', () => {
    expect(capAdaptiveWords(VIEW(BLOCK({ mode: 'shadow', effective: 6, signals: [] })))).toBe('Would run at 6 of 8 (shadow), climbing back');
  });

  it('at the ceiling there is nothing to say, signals or not', () => {
    expect(capAdaptiveWords(VIEW(BLOCK({ effective: 8, signals: [] })))).toBeNull();
    expect(capAdaptiveWords(VIEW(BLOCK({ effective: 8, signals: ['memory'] })))).toBeNull();
    expect(capAdaptiveWords(VIEW(BLOCK({ mode: 'shadow', effective: 8, signals: ['memory'] })))).toBeNull();
  });

  it('no block: null', () => {
    expect(capAdaptiveWords(VIEW())).toBeNull();
  });

  it('an older server (no capNow): null', () => {
    expect(capAdaptiveWords({ caps: { maxConcurrentWorkers: 3 }, usage: { running: 0 } })).toBeNull();
  });

  it('a malformed block is dropped: null, and the cap itself still reads', () => {
    expect(capAdaptiveWords(VIEW({ mode: 'sideways', ceiling: 8, effective: 4, signals: [], movedAt: null }))).toBeNull();
    expect(capAdaptiveWords(VIEW({ mode: 'live', ceiling: 8, effective: 9, signals: [], movedAt: null }))).toBeNull();
    expect(capAdaptiveWords(VIEW({ mode: 'live', ceiling: 8, effective: 4, signals: ['gremlins'], movedAt: null }))).toBeNull();
  });
});
