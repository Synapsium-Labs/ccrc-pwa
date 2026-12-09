// Adaptive dispatch cap, the wire (collaboration design section 5, plan Q13): `CoordCapNow.adaptive` is ADDITIVE, and
// `readCapNow` is its one reader. A valid block is kept, an absent one stays absent, and a malformed one is dropped
// while the rest of the answer stands: a bad adaptive block never costs the console the cap it already shows.
import { describe, expect, it } from 'vitest';
import { CAP_SIGNALS, CAP_ADAPTIVE_MOVES, isCapSignal, readCapNow, type CapAdaptiveNow } from '../../shared/runCap.js';

const BASE = { mode: 'automatic', cap: 6, derived: { kind: 'unmeasured', why: 'no-reading' } };
const block = (over: Record<string, unknown> = {}): unknown => ({
  mode: 'live', ceiling: 6, effective: 3, signals: ['memory', 'oom-end'], movedAt: 1_800_000_000_000, ...over,
});
const read = (adaptive?: unknown) => readCapNow({ capNow: adaptive === undefined ? BASE : { ...BASE, adaptive } });

describe('CapSignal vocabulary', () => {
  it('is derived from the type, in judging order, and guarded', () => {
    expect(CAP_SIGNALS).toEqual(['memory', 'oom-end', 'stall-burst', 'provider-overload', 'test-queue']);
    expect(CAP_ADAPTIVE_MOVES).toEqual(['lower', 'raise', 'idle-raise', 'ceiling']);
    expect(isCapSignal('memory')).toBe(true);
    expect(isCapSignal('disk')).toBe(false);
    expect(isCapSignal(3)).toBe(false);
  });
});

describe('readCapNow reads the adaptive block (plan Q13)', () => {
  it('keeps a valid block, in either mode', () => {
    const want: CapAdaptiveNow = { mode: 'live', ceiling: 6, effective: 3, signals: ['memory', 'oom-end'], movedAt: 1_800_000_000_000 };
    expect(read(block())?.adaptive).toEqual(want);
    expect(read(block({ mode: 'shadow', signals: [], movedAt: null }))?.adaptive)
      .toEqual({ mode: 'shadow', ceiling: 6, effective: 3, signals: [], movedAt: null });
    expect(read(block({ effective: 6 }))?.adaptive?.effective, 'effective may equal the ceiling').toBe(6);
  });

  it('an absent block stays absent, and the answer is unchanged', () => {
    const r = read();
    expect(r).toEqual({ mode: 'automatic', cap: 6, derived: { kind: 'unmeasured', why: 'no-reading' } });
    expect(r).not.toHaveProperty('adaptive');
  });

  it('a malformed block is dropped and the rest of the answer stands', () => {
    const bad: [string, unknown][] = [
      ['not an object', 'live'],
      ['null', null],
      ['an array', []],
      ['unknown mode', block({ mode: 'on' })],
      ['no mode', block({ mode: undefined })],
      ['ceiling zero', block({ ceiling: 0 })],
      ['ceiling fractional', block({ ceiling: 2.5 })],
      ['ceiling a string', block({ ceiling: '6' })],
      ['effective zero', block({ effective: 0 })],
      ['effective above the ceiling', block({ effective: 7 })],
      ['effective unsafe', block({ effective: Number.MAX_SAFE_INTEGER + 1 })],
      ['signals not an array', block({ signals: 'memory' })],
      ['an unknown signal', block({ signals: ['memory', 'disk'] })],
      ['a non-string signal', block({ signals: [1] })],
      ['a duplicate signal', block({ signals: ['memory', 'memory'] })],
      ['movedAt negative', block({ movedAt: -1 })],
      ['movedAt fractional', block({ movedAt: 1.5 })],
      ['movedAt absent', block({ movedAt: undefined })],
    ];
    for (const [why, b] of bad) {
      const r = read(b);
      expect(r, why).toEqual({ mode: 'automatic', cap: 6, derived: { kind: 'unmeasured', why: 'no-reading' } });
      expect(r, why).not.toHaveProperty('adaptive');
    }
  });

  it('carries the block beside a measured derived cap too', () => {
    const view = { capNow: { mode: 'automatic', cap: 4, derived: { kind: 'measured', cap: 4, bound: 'memory', memTotalBytes: 64, cores: 8 }, adaptive: block({ ceiling: 4, effective: 2 }) } };
    expect(readCapNow(view)).toMatchObject({ cap: 4, derived: { kind: 'measured' }, adaptive: { effective: 2, ceiling: 4 } });
  });
});
