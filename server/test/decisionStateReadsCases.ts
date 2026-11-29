// Overlord W2, the decision model's state reads for a message and a mail: the cases over the adapter
// (`server/src/operatorModel/decisionStateReads.ts#privateStateReadsOf`), over doubles of the private store's by-id read and the
// coordination store's one-row mail read. `decision-state-reads.test.ts` runs them against the real module and
// `sim/decisionModelSets.ts#DECISION_STATE_READS_SET` against each mutant (review 4252 F9), so one list is both the suite and the
// mutation floor's judge. No real store, HOME or network.
import { expect } from 'vitest';
import type { DecisionRowId } from '../../shared/decisionModel.js';
import type { DecisionStateReads } from '../src/coord/decisionModelPort.js';
import type * as StateReads from '../src/operatorModel/decisionStateReads.js';
import type { StateReadMail, StateReadMessages } from '../src/operatorModel/decisionStateReads.js';

export type StateReadsModule = Pick<typeof StateReads, 'privateStateReadsOf'>;
export interface StateReadsCase { name: string; run: (m: StateReadsModule) => void }

export const MESSAGE_MARKER = 'marker-7f3a-the-operator-words';
export const MAIL_MARKER = 'marker-91c2-the-readback-body';
export const OFF_RECORD_MARKER = 'marker-d40b-off-the-record-words';

type Refs = Record<string, string | readonly string[]>;

/** A message store double: 1 holds MESSAGE_MARKER, 2 holds other words, 5 holds OFF_RECORD_MARKER sent off the record; 6 and 7
 *  hold OFF_RECORD_MARKER with an off-the-record fact that is not a boolean (missing, and the number 2: a store this adapter
 *  cannot name); an id in `faults` answers unmeasured, with the marker in its reason; any other id is absent. `calls` lists every
 *  id read. */
export function messages(o: { faults?: number[]; throws?: boolean } = {}): StateReadMessages & { calls: number[] } {
  const calls: number[] = [];
  return {
    calls,
    messageById: (id) => {
      calls.push(id);
      if (o.throws) throw new Error(`store fault reading ${MESSAGE_MARKER}`);
      if (o.faults?.includes(id)) return { kind: 'unmeasured', why: `a fault near ${MESSAGE_MARKER}` };
      if (id === 1) return { kind: 'measured', value: { text: MESSAGE_MARKER, offRecord: false } };
      if (id === 2) return { kind: 'measured', value: { text: 'second words', offRecord: false } };
      if (id === 5) return { kind: 'measured', value: { text: OFF_RECORD_MARKER, offRecord: true } };
      if (id === 6) return { kind: 'measured', value: { text: OFF_RECORD_MARKER } as unknown as { text: string; offRecord: boolean } };
      if (id === 7) return { kind: 'measured', value: { text: OFF_RECORD_MARKER, offRecord: 2 } as unknown as { text: string; offRecord: boolean } };
      return { kind: 'measured', value: 'absent' };
    },
  };
}
/** A mail store double: mail 10 holds MAIL_MARKER; any other id is absent. `calls` lists every id read. */
export function mail(o: { throws?: boolean } = {}): StateReadMail & { calls: number[] } {
  const calls: number[] = [];
  return {
    calls,
    mailOrigin: (id) => {
      calls.push(id);
      if (o.throws) throw new Error(`mail fault reading ${MAIL_MARKER}`);
      return id === 10 ? { body: MAIL_MARKER } : null;
    },
  };
}
/** The inner reader the adapter hands every other case to: it answers its inputs merged, as the inline reader does, and records each
 *  call. */
export function inner(): DecisionStateReads & { calls: { row: DecisionRowId; refs: Refs; inline: Record<string, string> | null }[] } {
  const calls: { row: DecisionRowId; refs: Refs; inline: Record<string, string> | null }[] = [];
  return { calls, fieldsOf: (row, refs, inline) => { calls.push({ row, refs, inline }); return { ...refs, ...inline }; } };
}

const READBACK: Refs = { request: '1', readback: '10' };

export const STATE_READS_CASES: StateReadsCase[] = [
  { name: 'both refs present: the fields carry the message text and the mail body, and the inner reader is not asked', run: (m) => {
    const ms = messages();
    const ml = mail();
    const i = inner();
    const reads = m.privateStateReadsOf(ms, ml, i);
    for (const row of ['readback.omits', 'readback.adds'] as const) {
      expect(reads.fieldsOf(row, READBACK, null)).toEqual({ request: MESSAGE_MARKER, readback: MAIL_MARKER });
    }
    expect(ms.calls).toEqual([1, 1]);
    expect(ml.calls).toEqual([10, 10]);
    expect(i.calls).toEqual([]);
  } },
  { name: 'a message proven absent is unresolvable; a mail proven absent is unresolvable', run: (m) => {
    const reads = m.privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', { request: '3', readback: '10' }, null)).toBe('unresolvable');
    expect(reads.fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
  } },
  { name: 'a read that could not be made is unmeasured, never absent: no private store, a store fault, a throw, no mail store, a mail read that throws', run: (m) => {
    expect(m.privateStateReadsOf(undefined, mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(m.privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(m.privateStateReadsOf(messages({ throws: true }), mail(), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(m.privateStateReadsOf(messages(), undefined, inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
    expect(m.privateStateReadsOf(messages(), mail({ throws: true }), inner()).fieldsOf('readback.omits', READBACK, null)).toBe('unmeasured');
  } },
  { name: 'a ref proven absent outranks one unread: the case is unresolvable whatever the other read said', run: (m) => {
    expect(m.privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
    expect(m.privateStateReadsOf(undefined, mail(), inner()).fieldsOf('readback.omits', { request: '1', readback: '11' }, null)).toBe('unresolvable');
  } },
  { name: 'an off-the-record message alone is off-record, and no text of it comes back (review 4252 F6)', run: (m) => {
    const a = m.privateStateReadsOf(messages(), mail(), inner()).fieldsOf('readback.omits', { request: '5', readback: '10' }, null);
    expect(a).toBe('off-record');
  } },
  { name: 'fails closed: an off-the-record fact that is missing or not a boolean is off-record, and no text of it comes back', run: (m) => {
    const reads = m.privateStateReadsOf(messages(), mail(), inner());
    for (const request of ['6', '7']) {
      const a = reads.fieldsOf('readback.omits', { request, readback: '10' }, null);
      expect(a, request).toBe('off-record');
      expect(JSON.stringify(a)).not.toContain('marker');
    }
  } },
  { name: 'an off-the-record message beside a readable one leaves the case out whole: off-record, no partial fields', run: (m) => {
    const reads = m.privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', { request: ['1', '5'], readback: '10' }, null)).toBe('off-record');
    expect(reads.fieldsOf('readback.omits', { request: ['5', '1'], readback: '10' }, null)).toBe('off-record');
  } },
  { name: 'precedence: absent outranks off-record, and off-record outranks unread', run: (m) => {
    expect(m.privateStateReadsOf(messages(), mail(), inner()).fieldsOf('readback.omits', { request: '5', readback: '11' }, null)).toBe('unresolvable');
    expect(m.privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', { request: ['1', '5'], readback: '10' }, null)).toBe('off-record');
    expect(m.privateStateReadsOf(messages(), mail({ throws: true }), inner()).fieldsOf('readback.omits', { request: '5', readback: '10' }, null)).toBe('off-record');
  } },
  { name: 'an id that is not one, or a name the row does not cite, is unresolvable, and nothing is read', run: (m) => {
    const ms = messages();
    const ml = mail();
    const reads = m.privateStateReadsOf(ms, ml, inner());
    const cases: Refs[] = [{ request: '01', readback: '10' }, { request: 'x', readback: '10' }, { request: '1', readback: '10', other: '2' }];
    for (const refs of cases) expect(reads.fieldsOf('readback.omits', refs, null), JSON.stringify(refs)).toBe('unresolvable');
    expect(ms.calls).toEqual([]);
    expect(ml.calls).toEqual([]);
  } },
  { name: 'a list ref reads each id, in order, and keeps a list; a single ref stays a single text', run: (m) => {
    const reads = m.privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', { request: ['1', '2'], readback: '10' }, null))
      .toEqual({ request: [MESSAGE_MARKER, 'second words'], readback: MAIL_MARKER });
  } },
  { name: 'a non-private inline field rides beside the read texts, as the inline reader merges it', run: (m) => {
    const reads = m.privateStateReadsOf(messages(), mail(), inner());
    expect(reads.fieldsOf('readback.omits', READBACK, { doneTest: 'tests pass' })).toEqual({ request: MESSAGE_MARKER, readback: MAIL_MARKER, doneTest: 'tests pass' });
  } },
  { name: 'no answer but the fields carries any text it read: a store\'s reason, a thrown message and an off-the-record text are dropped', run: (m) => {
    const answers = [
      m.privateStateReadsOf(messages({ faults: [1] }), mail(), inner()).fieldsOf('readback.omits', READBACK, null),
      m.privateStateReadsOf(messages({ throws: true }), mail({ throws: true }), inner()).fieldsOf('readback.omits', READBACK, null),
      m.privateStateReadsOf(messages(), mail(), inner()).fieldsOf('readback.omits', { request: '5', readback: '10' }, null),
    ];
    for (const a of answers) {
      expect(typeof a).toBe('string');
      expect(String(a)).not.toContain('marker');
    }
  } },
  { name: 'a goals-version ref beside a message (scope.widens) answers unresolvable, as today, and reads no message', run: (m) => {
    const ms = messages();
    expect(m.privateStateReadsOf(ms, mail(), inner()).fieldsOf('scope.widens', { cited: '1', goals: 'v1' }, null)).toBe('unresolvable');
    expect(ms.calls).toEqual([]);
  } },
  { name: 'refs that cite no message or mail (programme refs, inline only, a goals version alone) go to the inner reader unchanged', run: (m) => {
    const i = inner();
    const ms = messages();
    const ml = mail();
    const reads = m.privateStateReadsOf(ms, ml, i);
    expect(reads.fieldsOf('programme.any', { candidates: ['programme-a'] }, { request: 'add a door' })).toEqual({ candidates: ['programme-a'], request: 'add a door' });
    expect(reads.fieldsOf('relay.method', {}, { part: 'use a map' })).toEqual({ part: 'use a map' });
    reads.fieldsOf('scope.widens', { goals: 'v1' }, null);
    expect(i.calls.map((c) => c.row)).toEqual(['programme.any', 'relay.method', 'scope.widens']);
    expect(i.calls[2]).toEqual({ row: 'scope.widens', refs: { goals: 'v1' }, inline: null });
    expect(ms.calls).toEqual([]);
    expect(ml.calls).toEqual([]);
  } },
];
