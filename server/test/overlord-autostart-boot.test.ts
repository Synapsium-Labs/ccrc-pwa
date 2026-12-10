// The start lane's boot verdict (Overlord spec §3.2.1, C84; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Task 9). One case per arm, each a named sequence of `response_boots` rows: L = a boot of a build with the lane (it records its
// epoch), F = a boot of a build without it (only its own row).
import { describe, expect, it } from 'vitest';
import { autoStartBootVerdict, type AutoStartBootFacts } from '../src/coord/overlordAutoStart.js';

const ON = 'op-on';
/** The facts at the last boot of `seq`: each boot is one epoch (1, 2, …); the lane recorded the last earlier L. */
function factsOf(seq: string, onOpKey: string | null = ON): AutoStartBootFacts {
  const boots = [...seq];
  const thisEpoch = boots.length;
  if (boots[thisEpoch - 1] !== 'L') throw new Error('the last boot is the lane\'s');
  let last: number | null = null;
  boots.slice(0, -1).forEach((b, i) => { if (b === 'L') last = i + 1; });
  return { thisEpoch, lastBootEpoch: last, epochs: { ok: true, epochs: boots.map((_, i) => i + 1) }, onOpKey };
}

describe('autoStartBootVerdict (C84)', () => {
  it.each([
    ['the console\'s rollback to a build without the lane, then forward', 'LFL'],
    ['the shell\'s rollback, then forward', 'LFL'],
    ['the watchdog\'s rollback, then forward', 'LFL'],
    ['the fallback deploy script\'s push of an older tree, then the release', 'LFL'],
    ['the lane build, a failed gate, a restored older boot, then the lane build', 'LLFL'],
    ['two foreign boots in a row', 'LFFL'],
  ])('a foreign boot between two lane boots holds the on record: %s', (_why, seq) => {
    const v = autoStartBootVerdict(factsOf(seq));
    expect(v.hold).toBe(ON);
    expect(v.record).toBe(seq.length);
    expect(v.lines).toHaveLength(1);
  });

  it('two consecutive lane boots hold nothing', () => {
    expect(autoStartBootVerdict(factsOf('LL'))).toEqual({ record: 2, hold: null, lines: [] });
    expect(autoStartBootVerdict(factsOf('FLL'))).toEqual({ record: 3, hold: null, lines: [] });
  });

  it('a first lane boot with no recorded boot holds nothing, whatever came before', () => {
    expect(autoStartBootVerdict(factsOf('L'))).toEqual({ record: 1, hold: null, lines: [] });
    expect(autoStartBootVerdict(factsOf('FFL'))).toEqual({ record: 3, hold: null, lines: [] });
  });

  it('with no on record nothing is held, whatever the rows', () => {
    for (const seq of ['LFL', 'LL', 'L']) expect(autoStartBootVerdict(factsOf(seq, null)).hold).toBeNull();
    expect(autoStartBootVerdict({ ...factsOf('LL', null), thisEpoch: 'unwritten' })).toEqual({ record: null, hold: null, lines: [] });
  });

  it('this process\'s row unwritten, or the rows unreadable, holds and logs (the safe direction)', () => {
    const unwritten = autoStartBootVerdict({ ...factsOf('LL'), thisEpoch: 'unwritten' });
    expect(unwritten).toMatchObject({ record: null, hold: ON });
    expect(unwritten.lines).toHaveLength(1);
    const unreadable = autoStartBootVerdict({ ...factsOf('LL'), epochs: { ok: false, detail: 'disk' } });
    expect(unreadable).toMatchObject({ record: 2, hold: ON });
    expect(unreadable.lines[0]).toMatch(/disk/);
  });

  it('a recorded boot not before this one holds (a restored store, an epoch reused)', () => {
    expect(autoStartBootVerdict({ thisEpoch: 4, lastBootEpoch: 4, epochs: { ok: true, epochs: [4] }, onOpKey: ON })).toMatchObject({ hold: ON });
    expect(autoStartBootVerdict({ thisEpoch: 4, lastBootEpoch: 7, epochs: { ok: true, epochs: [4] }, onOpKey: ON })).toMatchObject({ hold: ON });
  });

  it('only rows between the two boots count: an older foreign row before the last lane boot does not', () => {
    expect(autoStartBootVerdict(factsOf('FLFLL')).hold).toBeNull();
  });
});
