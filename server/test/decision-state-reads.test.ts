// Overlord W2, the decision model's state reads for a message and a mail (ticket `decision-model-state-reads-for-message-and-mail`;
// plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-decision-model.md, question 7 and Task 9; the label queue's known limit,
// docs/superpowers/programs/overlord/w2-label-queue-a.md). The adapter (`server/src/operatorModel/decisionStateReads.ts`) over
// doubles of the private store's by-id read and the coordination store's one-row mail read, and the pin that the label store's
// own use of that mail read keeps no text (`labelQueueStore.ts#labelRefFactsOf`). No real store, HOME or network.
import { describe, expect, it, vi } from 'vitest';
import type { DecisionRowId } from '../../shared/decisionModel.js';
import type { DecisionStateReads } from '../src/coord/decisionModelPort.js';
import { labelRefFactsOf } from '../src/coord/labelQueueStore.js';
import { privateStateReadsOf, type StateReadMail, type StateReadMessages } from '../src/operatorModel/decisionStateReads.js';

const MARKER = 'marker-7f3a-the-operator-words';
const MAIL_MARKER = 'marker-91c2-the-readback-body';

/** A message store double: id 1 holds MARKER; an id in `faults` answers unmeasured; any other id is absent. */
function messages(o: { faults?: number[]; throws?: boolean } = {}): StateReadMessages & { byId: ReturnType<typeof vi.fn> } {
  const byId = vi.fn((id: number) => {
    if (o.throws) throw new Error(`store fault reading ${MARKER}`);
    if (o.faults?.includes(id)) return { kind: 'unmeasured' as const, why: `a fault near ${MARKER}` };
    return { kind: 'measured' as const, value: id === 1 ? { text: MARKER } : id === 2 ? { text: 'second words' } : ('absent' as const) };
  });
  return { messageById: byId, byId };
}
/** A mail store double: mail 10 holds MAIL_MARKER; any other id is absent. */
function mail(o: { throws?: boolean } = {}): StateReadMail & { origin: ReturnType<typeof vi.fn> } {
  const origin = vi.fn((id: number) => {
    if (o.throws) throw new Error(`mail fault reading ${MAIL_MARKER}`);
    return id === 10 ? { fromId: 'lane-a', toId: 'coordinator', runId: null, subject: 'readback', body: MAIL_MARKER } : null;
  });
  return { mailOrigin: origin, origin };
}
/** The inner reader the adapter hands every other case to: a spy that answers its inputs merged, as the inline reader does. */
const inner = (): DecisionStateReads & { fieldsOf: ReturnType<typeof vi.fn> } =>
  ({ fieldsOf: vi.fn((_row: DecisionRowId, refs: Record<string, string | readonly string[]>, inline: Record<string, string> | null) => ({ ...refs, ...inline })) });

const READBACK = { request: '1', readback: '10' };

describe('a readback case rebuilt from its message and its mail', () => {
  it('both refs present: the fields carry the message text and the mail body, and the inner reader is not asked', () => {
    const m = messages();
    const ml = mail();
    const i = inner();
    const reads = privateStateReadsOf(m, ml, i);
    for (const row of ['readback.omits', 'readback.adds'] as const) {
      expect(reads.fieldsOf(row, READBACK, null)).toEqual({ request: MARKER, readback: MAIL_MARKER });
    }
    expect(m.byId).toHaveBeenCalledWith(1);
    expect(ml.origin).toHaveBeenCalledWith(10);
    expect(i.fieldsOf).not.toHaveBeenCalled();
  });

  it('a message proven absent is unresolvable; a mail proven absent is unresolvable', () => {
    const reads = privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', { request: '3', readback: '10' }, null)).toBe('unresolvable');
    expect(reads.fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
  });

  it('a read that could not be made is unmeasured, never gone: no private store, a store fault, a throw, no mail store, a mail read that throws', () => {
    expect(privateStateReadsOf(undefined, mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(privateStateReadsOf(messages({ throws: true }), mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(privateStateReadsOf(messages(), undefined, inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(privateStateReadsOf(messages(), mail({ throws: true }), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
  });

  it('a ref proven absent outranks one unread: the case is gone whatever the other read said', () => {
    expect(privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
    expect(privateStateReadsOf(undefined, mail(), inner()).fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
  });

  it('an id that is not one, or a name the row does not cite, is unresolvable, and nothing is read', () => {
    const m = messages();
    const ml = mail();
    const reads = privateStateReadsOf(m, ml, inner());
    const cases: Record<string, string>[] = [{ request: '01', readback: '10' }, { request: 'x', readback: '10' }, { request: '1', readback: '10', other: '2' }];
    for (const refs of cases) {
      expect(reads.fieldsOf('readback.omits', refs, null), JSON.stringify(refs)).toBe('unresolvable');
    }
    expect(m.byId).not.toHaveBeenCalled();
    expect(ml.origin).not.toHaveBeenCalled();
  });

  it('a list ref reads each id, in order, and keeps a list; a single ref stays a single text', () => {
    const reads = privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', { request: ['1', '2'], readback: '10' }, null))
      .toEqual({ request: [MARKER, 'second words'], readback: MAIL_MARKER });
  });

  it('a non-private inline field rides beside the read texts, as the inline reader merges it', () => {
    const reads = privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', READBACK, { doneTest: 'tests pass' })).toEqual({ request: MARKER, readback: MAIL_MARKER, doneTest: 'tests pass' });
  });

  it('no answer but the fields carries any text it read (the store\'s reason and a thrown message are dropped)', () => {
    const answers = [
      privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', READBACK, null),
      privateStateReadsOf(messages({ throws: true }), mail({ throws: true }), inner()).fieldsOf('readback.omits', READBACK, null),
    ];
    for (const a of answers) {
      expect(typeof a).toBe('string');
      expect(String(a)).not.toContain('marker');
    }
  });
});

describe('every other case is the inner reader\'s, and a goals version still has no reader', () => {
  it('a goals-version ref beside a message (scope.widens) answers unresolvable, as today, and reads no message', () => {
    const m = messages();
    const reads = privateStateReadsOf(m, mail(), inner());
    expect(reads.fieldsOf('scope.widens', { cited: '1', goals: 'v1' }, null)).toBe('unresolvable');
    expect(m.byId).not.toHaveBeenCalled();
  });

  it('refs that cite no message or mail (programme refs, inline only, a goals version alone) go to the inner reader unchanged', () => {
    const i = inner();
    const m = messages();
    const ml = mail();
    const reads = privateStateReadsOf(m, ml, i);
    expect(reads.fieldsOf('programme.any', { candidates: ['programme-a'] }, { request: 'add a door' })).toEqual({ candidates: ['programme-a'], request: 'add a door' });
    expect(reads.fieldsOf('relay.method', {}, { part: 'use a map' })).toEqual({ part: 'use a map' });
    reads.fieldsOf('scope.widens', { goals: 'v1' }, null);
    expect(i.fieldsOf).toHaveBeenCalledTimes(3);
    expect(i.fieldsOf).toHaveBeenLastCalledWith('scope.widens', { goals: 'v1' }, null);
    expect(m.byId).not.toHaveBeenCalled();
    expect(ml.origin).not.toHaveBeenCalled();
  });
});

describe('the label store\'s own use of the mail read keeps no text (pin, W2 state reads)', () => {
  it('labelRefFactsOf answers a mail ref with one word: the body the read returned is not in its answer', () => {
    const ml = mail();
    const facts = labelRefFactsOf(undefined, ml);
    expect(facts.found('mail', 10)).toBe('present');
    expect(facts.found('mail', 11)).toBe('absent');
    expect(ml.origin).toHaveBeenCalledWith(10);
    expect(JSON.stringify([facts.found('mail', 10), facts.found('mail', 11)])).not.toContain('marker');
  });

  it('a mail read that throws, with the body in its message, answers unmeasured and the message goes nowhere', () => {
    expect(labelRefFactsOf(undefined, mail({ throws: true })).found('mail', 10)).toBe('unmeasured');
  });
});
