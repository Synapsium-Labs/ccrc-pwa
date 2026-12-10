// The test slots' queue on the `pressure` op's reply (collaboration design section 5.2, plan Q13): `readTestQueue` is
// its ONE reader. An older agent omits the field (`agent-older`), `null` is a read that failed (`read-failed`), a value in
// no queue's shape is `read-failed` too, and a valid one is measured. An unmeasured queue never fires a signal.
import { describe, expect, it } from 'vitest';
import { readTestQueue, type TestQueueReading } from '../../shared/pressure.js';

const none = (why: 'agent-older' | 'read-failed'): TestQueueReading => ({ kind: 'unmeasured', why });
const T = 1_800_000_000_000;

describe('readTestQueue', () => {
  it('a reply that is not an object is read-failed', () => {
    for (const r of [null, undefined, 'x', 3, []]) expect(readTestQueue(r), String(r)).toEqual(none('read-failed'));
  });

  it('no testQueue key, or undefined, is an agent that predates the field', () => {
    expect(readTestQueue({})).toEqual(none('agent-older'));
    expect(readTestQueue({ testQueue: undefined })).toEqual(none('agent-older'));
    expect(readTestQueue({ memory: {}, machine: null })).toEqual(none('agent-older'));
  });

  it('null is a read that failed on the agent', () => {
    expect(readTestQueue({ testQueue: null })).toEqual(none('read-failed'));
  });

  it('a valid queue is measured, nobody waiting included', () => {
    expect(readTestQueue({ testQueue: { waiting: 0, oldestSince: null } })).toEqual({ kind: 'measured', waiting: 0, oldestSince: null });
    expect(readTestQueue({ testQueue: { waiting: 2, oldestSince: T } })).toEqual({ kind: 'measured', waiting: 2, oldestSince: T });
    expect(readTestQueue({ testQueue: { waiting: 1, oldestSince: 0 } })).toEqual({ kind: 'measured', waiting: 1, oldestSince: 0 });
  });

  it('a malformed queue is read-failed, never measured', () => {
    const bad: unknown[] = [
      'queue', 3, [],
      {},
      { waiting: -1, oldestSince: null },
      { waiting: 1.5, oldestSince: T },
      { waiting: '1', oldestSince: T },
      { waiting: Number.MAX_SAFE_INTEGER + 1, oldestSince: T },
      { waiting: 1, oldestSince: -1 },
      { waiting: 1, oldestSince: 1.5 },
      { waiting: 1, oldestSince: '5' },
      { waiting: 1 },
      { waiting: 0, oldestSince: T },
      { waiting: 2, oldestSince: null },
    ];
    for (const q of bad) expect(readTestQueue({ testQueue: q }), JSON.stringify(q)).toEqual(none('read-failed'));
  });
});
