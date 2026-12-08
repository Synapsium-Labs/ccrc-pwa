// The coordinator doors' deciders' cases (Overlord W2 coordinator doors, Task 1; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-coordinator-doors.md §2 RD5 to RD11, §4 "The deciders", §9 Task 1 Step 1), written once as suite cases over a module:
// `request-answers.test.ts` runs them against the real `server/src/coord/requestAnswers.ts`, and `sim/requestSets.ts` runs them
// against each named mutant. Every expected answer is spelled out here from the plan and its interface, never read from the
// code the cases judge: the decider was not opened while they were written (the oracle discipline).
import { expect } from 'vitest';
import type { SuiteCase } from './sim/mutate.js';
import { PROGRAM_SLUG_MAX_CHARS } from '../../shared/api.js';

export type RequestAnswerDeciders = typeof import('../src/coord/requestAnswers.js');

type Word = 'bad-request' | 'too-large';
type Raw = Record<string, unknown>;
/** One refusal, whole. */
const no = (word: Word, detail: string) => ({ ok: false as const, word, detail });
/** A value as a label for an assertion message (`JSON.stringify` has no word for `undefined`, `NaN` or `Infinity`). */
const show = (v: unknown): string => (typeof v === 'number' || typeof v === 'undefined' ? String(v) : (JSON.stringify(v) ?? String(v)));
/** The object without one key (a field MISSING, which is not the same input as a field holding `undefined`). */
const omit = (o: Raw, key: string): Raw => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
/** Every value must give the same whole answer through `make` and `run`. */
const allGive = (values: readonly unknown[], make: (v: unknown) => unknown, run: (raw: unknown) => unknown, want: unknown): void => {
  for (const v of values) expect(run(make(v)), show(v)).toEqual(want);
};

/** Not a plain object: the shared first refusal of every body decider. */
const NOT_OBJECTS: readonly unknown[] = [null, undefined, [], [{}], 'x', '', 7, 0, true, false];
/** Not a safe integer >= 0, whatever the field. */
const BAD_REVISIONS: readonly unknown[] = [undefined, null, 1.5, -1, '3', '', NaN, Infinity, -Infinity, 2 ** 53, true, [], {}, 0.1];
/** Not a string, or a string with nothing in it. */
const NOT_TEXTS: readonly unknown[] = [undefined, null, 5, 0, true, [], ['x'], {}, '', ' ', '   ', '\t', '\n\t '];

const ED = 'é'; // é: one character, two UTF-8 bytes
const ASTRAL = '\u{1F600}'; // one code point, two UTF-16 units: `.length` is 2

// ── ackBodyOf ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const RUN_CLOSED = [{ predicate: 'run-closed' }];
const COUNTER_INNER: Raw = { proposed: RUN_CLOSED, why: 'the test is too wide' };
const accept = (o: Raw = {}): Raw => ({ revision: 3, outcome: 'On it', doneTest: 'accept', firstNewsIn: 30, ...o });
const counter = (inner: Raw = COUNTER_INNER, top: Raw = {}): Raw => ({ revision: 3, outcome: 'Too wide', doneTest: { counter: inner }, ...top });
const acceptOk = (firstNewsMs: number, o: Partial<{ revision: number; outcome: string }> = {}) =>
  ({ ok: true, body: { revision: o.revision ?? 3, outcome: o.outcome ?? 'On it', answer: { kind: 'accept', firstNewsMs } } });
const counterOk = (proposed: unknown, why = 'the test is too wide') =>
  ({ ok: true, body: { revision: 3, outcome: 'Too wide', answer: { kind: 'counter', proposed, why } } });

/** A one-entry list whose UTF-8 JSON is exactly `bytes` long; `wide` pads with a two-byte character (and one byte more if odd). */
const NOTE_BASE = Buffer.byteLength(JSON.stringify([{ predicate: 'run-closed', note: '' }]), 'utf8');
const listOfBytes = (bytes: number, wide: boolean): unknown[] => {
  const room = bytes - NOTE_BASE;
  const note = wide ? ED.repeat(Math.floor(room / 2)) + (room % 2 === 1 ? 'x' : '') : 'x'.repeat(room);
  const list = [{ predicate: 'run-closed', note }];
  expect(Buffer.byteLength(JSON.stringify(list), 'utf8')).toBe(bytes);
  return list;
};

export function ackBodyOfCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  const ack = (raw: unknown) => m.ackBodyOf(raw);
  const refusals = (list: readonly [string, Raw, Word, string][]): void => {
    for (const [label, raw, word, detail] of list) expect(ack(raw), label).toEqual(no(word, detail));
  };
  const sixRefusals: Record<string, SuiteCase> = {};
  const SIX: readonly [string, unknown][] = [
    ['not-a-list', { predicate: 'run-closed' }],
    ['empty', []],
    ['too-many', Array.from({ length: 6 }, () => ({ predicate: 'run-closed' }))],
    ['unknown-predicate', [{ predicate: 'merged' }]],
    ['duplicate', [{ predicate: 'run-closed' }, { predicate: 'run-closed' }]],
    ['no-measured-predicate', [{ predicate: 'review-passed' }]],
  ];
  for (const [why, proposed] of SIX) {
    sixRefusals[`a counter whose proposal parseDoneTest refuses as ${why} answers bad-request done-test-${why}`] = () => {
      expect(ack(counter({ ...COUNTER_INNER, proposed }))).toEqual(no('bad-request', `done-test-${why}`));
    };
  }
  return {
    'a valid accept answers the whole body, the promise in milliseconds': () => {
      expect(ack(accept())).toEqual(acceptOk(1_800_000));
    },
    'firstNewsIn counts minutes: 1, 2, 5, 30 and 10080 give 60000, 120000, 300000, 1800000 and 604800000 ms': () => {
      for (const [min, ms] of [[1, 60_000], [2, 120_000], [5, 300_000], [30, 1_800_000], [10_080, 604_800_000]] as const) {
        expect(ack(accept({ firstNewsIn: min })), String(min)).toEqual(acceptOk(ms));
      }
    },
    'firstNewsIn of 0 is bad-request first-news-in, 1 passes': () => {
      expect(ack(accept({ firstNewsIn: 0 }))).toEqual(no('bad-request', 'first-news-in'));
      expect(ack(accept({ firstNewsIn: 1 }))).toEqual(acceptOk(60_000));
    },
    'firstNewsIn of 10080 passes and 10081 is bad-request first-news-in (not too-large)': () => {
      expect(ack(accept({ firstNewsIn: 10_080 }))).toEqual(acceptOk(604_800_000));
      expect(ack(accept({ firstNewsIn: 10_081 }))).toEqual(no('bad-request', 'first-news-in'));
    },
    'firstNewsIn that is not a safe whole number in range is bad-request first-news-in': () => {
      allGive([1.5, '5', '', '30', -1, NaN, Infinity, -Infinity, true, [], [5], {}, 2 ** 53, 604_800_000],
        (v) => accept({ firstNewsIn: v }), ack, no('bad-request', 'first-news-in'));
    },
    'firstNewsIn missing, undefined or null on an accept is bad-request first-news-in': () => {
      expect(ack(omit(accept(), 'firstNewsIn'))).toEqual(no('bad-request', 'first-news-in'));
      expect(ack(accept({ firstNewsIn: undefined }))).toEqual(no('bad-request', 'first-news-in'));
      expect(ack(accept({ firstNewsIn: null }))).toEqual(no('bad-request', 'first-news-in'));
    },
    'a body that is not a plain object is bad-request body': () => {
      allGive(NOT_OBJECTS, (v) => v, ack, no('bad-request', 'body'));
    },
    'a body that is not an object answers body even where the same value would carry every other fault': () => {
      expect(ack([accept()])).toEqual(no('bad-request', 'body'));
      expect(ack(JSON.stringify(accept()))).toEqual(no('bad-request', 'body'));
    },
    'revision missing, null or not a safe integer >= 0 is bad-request revision': () => {
      allGive(BAD_REVISIONS, (v) => accept({ revision: v }), ack, no('bad-request', 'revision'));
      expect(ack(omit(accept(), 'revision'))).toEqual(no('bad-request', 'revision'));
    },
    'revision 0, 1 and the largest safe integer pass and come back unchanged': () => {
      for (const revision of [0, 1, Number.MAX_SAFE_INTEGER]) expect(ack(accept({ revision })), String(revision)).toEqual(acceptOk(1_800_000, { revision }));
    },
    'outcome missing, not a string or blank is bad-request outcome': () => {
      allGive(NOT_TEXTS, (v) => accept({ outcome: v }), ack, no('bad-request', 'outcome'));
      expect(ack(omit(accept(), 'outcome'))).toEqual(no('bad-request', 'outcome'));
    },
    'an outcome with a line feed or a carriage return is bad-request outcome, one line only': () => {
      allGive(['a\nb', 'a\rb', 'a\r\nb', '\nabc', 'abc\n', 'abc\r'], (v) => accept({ outcome: v }), ack, no('bad-request', 'outcome'));
      allGive(['a\nb', 'a\rb'], (v) => counter(COUNTER_INNER, { outcome: v }), ack, no('bad-request', 'outcome'));
    },
    'an outcome of exactly 200 characters passes and 201 is too-large outcome': () => {
      expect(ack(accept({ outcome: 'x'.repeat(200) }))).toEqual(acceptOk(1_800_000, { outcome: 'x'.repeat(200) }));
      expect(ack(accept({ outcome: 'x'.repeat(201) }))).toEqual(no('too-large', 'outcome'));
      expect(ack(accept({ outcome: 'x'.repeat(5_000) }))).toEqual(no('too-large', 'outcome'));
    },
    'an outcome is measured in characters (string length), not bytes': () => {
      expect(ack(accept({ outcome: ED.repeat(200) }))).toEqual(acceptOk(1_800_000, { outcome: ED.repeat(200) }));
      expect(ack(accept({ outcome: ED.repeat(201) }))).toEqual(no('too-large', 'outcome'));
      expect(ack(accept({ outcome: ASTRAL.repeat(100) }))).toEqual(acceptOk(1_800_000, { outcome: ASTRAL.repeat(100) }));
      expect(ack(accept({ outcome: ASTRAL.repeat(101) }))).toEqual(no('too-large', 'outcome'));
    },
    'the outcome comes back exactly as given, not trimmed': () => {
      expect(ack(accept({ outcome: '  padded  ' }))).toEqual(acceptOk(1_800_000, { outcome: '  padded  ' }));
    },
    'an outcome that is blank and over 200 characters is bad-request outcome (spec order: blank before the bound)': () => {
      expect(ack(accept({ outcome: ' '.repeat(201) }))).toEqual(no('bad-request', 'outcome'));
    },
    'an outcome that has a line feed and is over 200 characters is bad-request outcome (spec order: one line before the bound)': () => {
      expect(ack(accept({ outcome: `a\n${'x'.repeat(250)}` }))).toEqual(no('bad-request', 'outcome'));
    },
    'doneTest missing, or any string but exactly accept, is bad-request done-test': () => {
      allGive([undefined, null, 'Accept', 'ACCEPT', 'accept ', ' accept', 'counter', '', 'accepted'],
        (v) => accept({ doneTest: v }), ack, no('bad-request', 'done-test'));
      expect(ack(omit(accept(), 'doneTest'))).toEqual(no('bad-request', 'done-test'));
    },
    'doneTest that is an array, a number or a boolean is bad-request done-test': () => {
      allGive([['accept'], [], ['counter'], 7, 0, true, false], (v) => accept({ doneTest: v }), ack, no('bad-request', 'done-test'));
    },
    'doneTest as an object is refused unless counter is its only key and a plain object': () => {
      const inner = COUNTER_INNER;
      for (const doneTest of [{}, { accept: true }, { counter: inner, extra: 1 }, { counter: inner, accept: 'x' }, { Counter: inner },
        { counter: [] }, { counter: [inner] }, { counter: null }, { counter: undefined }, { counter: 'x' }, { counter: 5 }]) {
        expect(ack(accept({ doneTest })), show(doneTest)).toEqual(no('bad-request', 'done-test'));
      }
    },
    'an accept with a top-level proposed is bad-request proposed-not-allowed, whatever the value': () => {
      allGive([RUN_CLOSED, [], 'run-closed', 0, '', false, {}], (v) => accept({ proposed: v }), ack, no('bad-request', 'proposed-not-allowed'));
    },
    'an accept whose top-level proposed is null or undefined has none, so it passes': () => {
      expect(ack(accept({ proposed: null }))).toEqual(acceptOk(1_800_000));
      expect(ack(accept({ proposed: undefined }))).toEqual(acceptOk(1_800_000));
    },
    'a valid counter answers the whole body with the parsed test and the why': () => {
      expect(ack(counter())).toEqual(counterOk([{ predicate: 'run-closed' }]));
    },
    'a counter with a top-level firstNewsIn is bad-request first-news-in-not-allowed, whatever the value': () => {
      allGive([30, 1, 0, 10_081, 1.5, '5', false, [], {}], (v) => counter(COUNTER_INNER, { firstNewsIn: v }), ack,
        no('bad-request', 'first-news-in-not-allowed'));
    },
    'a counter whose top-level firstNewsIn is null or undefined has none, so it passes': () => {
      expect(ack(counter(COUNTER_INNER, { firstNewsIn: null }))).toEqual(counterOk([{ predicate: 'run-closed' }]));
      expect(ack(counter(COUNTER_INNER, { firstNewsIn: undefined }))).toEqual(counterOk([{ predicate: 'run-closed' }]));
    },
    'a counter with no why, or a blank or non-string one, is bad-request why': () => {
      allGive(NOT_TEXTS, (v) => counter({ ...COUNTER_INNER, why: v }), ack, no('bad-request', 'why'));
      expect(ack(counter(omit(COUNTER_INNER, 'why')))).toEqual(no('bad-request', 'why'));
    },
    'a counter whose why is exactly 600 characters passes and 601 is too-large why': () => {
      expect(ack(counter({ ...COUNTER_INNER, why: 'w'.repeat(600) }))).toEqual(counterOk([{ predicate: 'run-closed' }], 'w'.repeat(600)));
      expect(ack(counter({ ...COUNTER_INNER, why: 'w'.repeat(601) }))).toEqual(no('too-large', 'why'));
    },
    'a why is measured in characters, not bytes, and comes back untrimmed with its line breaks': () => {
      expect(ack(counter({ ...COUNTER_INNER, why: ED.repeat(600) }))).toEqual(counterOk([{ predicate: 'run-closed' }], ED.repeat(600)));
      expect(ack(counter({ ...COUNTER_INNER, why: ED.repeat(601) }))).toEqual(no('too-large', 'why'));
      expect(ack(counter({ ...COUNTER_INNER, why: ' line one\nline two\r\n ' })))
        .toEqual(counterOk([{ predicate: 'run-closed' }], ' line one\nline two\r\n '));
    },
    'a why that is blank and over 600 characters is bad-request why (spec order: blank before the bound)': () => {
      expect(ack(counter({ ...COUNTER_INNER, why: ' '.repeat(601) }))).toEqual(no('bad-request', 'why'));
    },
    'a counter with no proposed, or a null or undefined one, is bad-request proposed': () => {
      expect(ack(counter(omit(COUNTER_INNER, 'proposed')))).toEqual(no('bad-request', 'proposed'));
      expect(ack(counter({ ...COUNTER_INNER, proposed: null }))).toEqual(no('bad-request', 'proposed'));
      expect(ack(counter({ ...COUNTER_INNER, proposed: undefined }))).toEqual(no('bad-request', 'proposed'));
    },
    'a counter whose proposed is a falsy value that is present goes to the parse, not to proposed': () => {
      for (const proposed of [0, '', false]) {
        expect(ack(counter({ ...COUNTER_INNER, proposed })), show(proposed)).toEqual(no('bad-request', 'done-test-not-a-list'));
      }
    },
    'a proposed of exactly 2048 UTF-8 bytes passes the size check and goes to the parse': () => {
      expect(ack(counter({ ...COUNTER_INNER, proposed: listOfBytes(2_048, false) }))).toEqual(no('bad-request', 'done-test-unknown-predicate'));
    },
    'a proposed of 2049 UTF-8 bytes is too-large proposed, before the parse would refuse it': () => {
      expect(ack(counter({ ...COUNTER_INNER, proposed: listOfBytes(2_049, false) }))).toEqual(no('too-large', 'proposed'));
      expect(ack(counter({ ...COUNTER_INNER, proposed: listOfBytes(20_000, false) }))).toEqual(no('too-large', 'proposed'));
    },
    'the proposed bound counts UTF-8 bytes, not string length: 2048 bytes of two-byte characters pass, 2049 do not': () => {
      expect(ack(counter({ ...COUNTER_INNER, proposed: listOfBytes(2_048, true) }))).toEqual(no('bad-request', 'done-test-unknown-predicate'));
      expect(ack(counter({ ...COUNTER_INNER, proposed: listOfBytes(2_049, true) }))).toEqual(no('too-large', 'proposed'));
    },
    'a proposed whose JSON is under 2048 characters but over 2048 bytes is too-large proposed': () => {
      const wide = [{ predicate: 'run-closed', note: ED.repeat(2_048 - NOTE_BASE) }];
      expect(JSON.stringify(wide).length).toBe(2_048);
      expect(Buffer.byteLength(JSON.stringify(wide), 'utf8')).toBeGreaterThan(2_048);
      expect(ack(counter({ ...COUNTER_INNER, proposed: wide }))).toEqual(no('too-large', 'proposed'));
      const wider = [{ predicate: 'run-closed', note: ED.repeat(1_500) }];
      expect(JSON.stringify(wider).length).toBeLessThan(2_048);
      expect(ack(counter({ ...COUNTER_INNER, proposed: wider }))).toEqual(no('too-large', 'proposed'));
    },
    'an oversize proposed that is not even a list is too-large proposed, not done-test-not-a-list': () => {
      expect(ack(counter({ ...COUNTER_INNER, proposed: 'x'.repeat(2_047) }))).toEqual(no('too-large', 'proposed'));
      expect(ack(counter({ ...COUNTER_INNER, proposed: 'x'.repeat(2_046) }))).toEqual(no('bad-request', 'done-test-not-a-list'));
    },
    ...sixRefusals,
    'a valid proposed comes back as the PARSED test, rebuilt, never the caller\'s objects': () => {
      const input = [{ predicate: 'run-closed' }];
      const result = ack(counter({ ...COUNTER_INNER, proposed: input }));
      expect(result).toEqual(counterOk([{ predicate: 'run-closed' }]));
      if (!result.ok || result.body.answer.kind !== 'counter') throw new Error('expected a counter body');
      const out = result.body.answer.proposed as unknown[];
      expect(out).not.toBe(input);
      expect(out[0]).not.toBe(input[0]);
      expect(out).toEqual([{ predicate: 'run-closed' }]);
    },
    'a valid proposed of five distinct predicates passes in order, and a measured one beside unmeasured ones is enough': () => {
      const five = ['run-closed', 'pr-merged', 'review-passed', 'goals-modified', 'operator-confirms'].map((predicate) => ({ predicate }));
      expect(ack(counter({ ...COUNTER_INNER, proposed: five }))).toEqual(counterOk(five));
      const mixed = [{ predicate: 'review-passed' }, { predicate: 'goals-modified' }];
      expect(ack(counter({ ...COUNTER_INNER, proposed: mixed }))).toEqual(counterOk(mixed));
    },
    'unknown keys such as byId and byUuid are ignored on an accept and on a counter': () => {
      expect(ack(accept({ byId: 7, byUuid: 'u', extra: { a: 1 } }))).toEqual(acceptOk(1_800_000));
      expect(ack(counter(COUNTER_INNER, { byId: 7, byUuid: 'u', extra: [1] }))).toEqual(counterOk([{ predicate: 'run-closed' }]));
    },
    'the body is rebuilt: a returned body holds no key the caller added': () => {
      const result = ack(accept({ byId: 7, byUuid: 'u' }));
      if (!result.ok) throw new Error('expected an accept body');
      expect(Object.keys(result.body).sort()).toEqual(['answer', 'outcome', 'revision']);
      expect(Object.keys(result.body.answer).sort()).toEqual(['firstNewsMs', 'kind']);
    },
    // First match: each case holds two faults and names the one the spec's order answers first.
    'order: revision is checked before outcome': () => {
      refusals([['both bad', accept({ revision: '3', outcome: '' }), 'bad-request', 'revision']]);
    },
    'order: outcome is checked before doneTest, for a bad one and for an over-long one': () => {
      refusals([
        ['blank outcome, bad doneTest', accept({ outcome: ' ', doneTest: 'x' }), 'bad-request', 'outcome'],
        ['long outcome, bad doneTest', accept({ outcome: 'x'.repeat(201), doneTest: 'x' }), 'too-large', 'outcome'],
        ['long outcome, accept without firstNewsIn', omit(accept({ outcome: 'x'.repeat(201) }), 'firstNewsIn'), 'too-large', 'outcome'],
        ['long outcome, counter with no why', counter(omit(COUNTER_INNER, 'why'), { outcome: 'x'.repeat(201) }), 'too-large', 'outcome'],
      ]);
    },
    'order: doneTest is checked before the accept\'s and the counter\'s own fields': () => {
      refusals([
        ['bad doneTest, no firstNewsIn', omit(accept({ doneTest: 'Accept' }), 'firstNewsIn'), 'bad-request', 'done-test'],
        ['bad doneTest, a proposed', accept({ doneTest: 'Accept', proposed: RUN_CLOSED }), 'bad-request', 'done-test'],
        ['extra key in doneTest, a firstNewsIn', counter(COUNTER_INNER, { doneTest: { counter: COUNTER_INNER, extra: 1 }, firstNewsIn: 5 }),
          'bad-request', 'done-test'],
      ]);
    },
    'order on an accept: proposed-not-allowed is checked before firstNewsIn': () => {
      refusals([
        ['proposed and a firstNewsIn of 0', accept({ proposed: RUN_CLOSED, firstNewsIn: 0 }), 'bad-request', 'proposed-not-allowed'],
        ['proposed and no firstNewsIn', omit(accept({ proposed: RUN_CLOSED }), 'firstNewsIn'), 'bad-request', 'proposed-not-allowed'],
      ]);
    },
    'order on a counter: firstNewsIn-not-allowed, then why, then proposed': () => {
      refusals([
        ['firstNewsIn and no why', counter(omit(COUNTER_INNER, 'why'), { firstNewsIn: 5 }), 'bad-request', 'first-news-in-not-allowed'],
        ['firstNewsIn and no proposed', counter(omit(COUNTER_INNER, 'proposed'), { firstNewsIn: 5 }), 'bad-request',
          'first-news-in-not-allowed'],
        ['blank why and no proposed', counter({ why: '  ' }), 'bad-request', 'why'],
        ['long why and no proposed', counter({ why: 'w'.repeat(601) }), 'too-large', 'why'],
        ['no why and an oversize proposed', counter({ proposed: listOfBytes(5_000, false) }), 'bad-request', 'why'],
        ['long why and an oversize proposed', counter({ why: 'w'.repeat(601), proposed: listOfBytes(5_000, false) }), 'too-large', 'why'],
        ['long why and a proposed the parse refuses', counter({ why: 'w'.repeat(601), proposed: [] }), 'too-large', 'why'],
        ['no proposed and a firstNewsIn of null', counter({ why: 'ok' }, { firstNewsIn: null }), 'bad-request', 'proposed'],
      ]);
    },
    'order on a counter: the size bound is checked before the parse': () => {
      refusals([
        ['oversize junk', counter({ ...COUNTER_INNER, proposed: listOfBytes(3_000, false) }), 'too-large', 'proposed'],
        ['oversize and empty-list-like string', counter({ ...COUNTER_INNER, proposed: 'x'.repeat(3_000) }), 'too-large', 'proposed'],
        ['small junk', counter({ ...COUNTER_INNER, proposed: [] }), 'bad-request', 'done-test-empty'],
      ]);
    },
  };
}

// ── declineBodyOf ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const REASONS = ['outside-goals', 'goal-conflict', 'impossible', 'duplicate'] as const;
const NOT_DUPLICATES = ['outside-goals', 'goal-conflict', 'impossible'] as const;
const decline = (o: Raw = {}): Raw => ({ revision: 2, reason: 'impossible', ...o });
const declineOk = (o: Partial<{ revision: number; reason: string; duplicateOf: number | null; note: string | null }> = {}) =>
  ({ ok: true, body: { revision: 2, reason: 'impossible', duplicateOf: null, note: null, ...o } });

export function declineBodyOfCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  const dec = (raw: unknown) => m.declineBodyOf(raw);
  return {
    'a valid decline answers the whole body, with no duplicate and no note': () => {
      expect(dec(decline())).toEqual(declineOk());
    },
    'each of the four reasons passes and comes back as given': () => {
      for (const reason of REASONS) expect(dec(decline({ reason })), reason).toEqual(declineOk({ reason }));
    },
    'a body that is not a plain object is bad-request body': () => {
      allGive(NOT_OBJECTS, (v) => v, dec, no('bad-request', 'body'));
    },
    'revision missing, null or not a safe integer >= 0 is bad-request revision': () => {
      allGive(BAD_REVISIONS, (v) => decline({ revision: v }), dec, no('bad-request', 'revision'));
      expect(dec(omit(decline(), 'revision'))).toEqual(no('bad-request', 'revision'));
    },
    'revision 0, 1 and the largest safe integer pass': () => {
      for (const revision of [0, 1, Number.MAX_SAFE_INTEGER]) expect(dec(decline({ revision })), String(revision)).toEqual(declineOk({ revision }));
    },
    'a reason missing, unknown or not a string is bad-request reason': () => {
      allGive([undefined, null, '', 'dropped', 'two-counters', 'needs-start', 'Duplicate', 'IMPOSSIBLE', 'impossible ', 1, true, ['impossible'], {}],
        (v) => decline({ reason: v }), dec, no('bad-request', 'reason'));
      expect(dec(omit(decline(), 'reason'))).toEqual(no('bad-request', 'reason'));
    },
    'a duplicateOf with any reason but duplicate is bad-request duplicate-of-not-allowed': () => {
      for (const reason of NOT_DUPLICATES) {
        for (const duplicateOf of [5, 1, 0, -3, 1.5, '3', true, [], {}]) {
          expect(dec(decline({ reason, duplicateOf })), `${reason} ${show(duplicateOf)}`).toEqual(no('bad-request', 'duplicate-of-not-allowed'));
        }
      }
    },
    'a null or undefined duplicateOf is none, with any reason': () => {
      for (const reason of REASONS) {
        expect(dec(decline({ reason, duplicateOf: null })), reason).toEqual(declineOk({ reason }));
        expect(dec(decline({ reason, duplicateOf: undefined })), reason).toEqual(declineOk({ reason }));
      }
    },
    'a duplicate with a duplicateOf of 1, 7 or the largest safe integer comes back with it': () => {
      for (const duplicateOf of [1, 7, Number.MAX_SAFE_INTEGER]) {
        expect(dec(decline({ reason: 'duplicate', duplicateOf })), String(duplicateOf)).toEqual(declineOk({ reason: 'duplicate', duplicateOf }));
      }
    },
    'a duplicate without a duplicateOf passes, and the field is null': () => {
      expect(dec(decline({ reason: 'duplicate' }))).toEqual(declineOk({ reason: 'duplicate', duplicateOf: null }));
    },
    'a duplicate whose duplicateOf is below 1, fractional, a string or unsafe is bad-request duplicate-of': () => {
      allGive([0, -1, 1.5, 0.5, '3', '', true, false, NaN, Infinity, 2 ** 53, [], [3], {}],
        (v) => decline({ reason: 'duplicate', duplicateOf: v }), dec, no('bad-request', 'duplicate-of'));
    },
    'a note that is absent, null or undefined is null': () => {
      expect(dec(decline())).toEqual(declineOk({ note: null }));
      expect(dec(decline({ note: null }))).toEqual(declineOk({ note: null }));
      expect(dec(decline({ note: undefined }))).toEqual(declineOk({ note: null }));
    },
    'a note that is not a string or is blank is bad-request note': () => {
      allGive(NOT_TEXTS.filter((v) => v !== undefined && v !== null), (v) => decline({ note: v }), dec, no('bad-request', 'note'));
    },
    'a note of exactly 600 characters passes and 601 is too-large note': () => {
      expect(dec(decline({ note: 'n'.repeat(600) }))).toEqual(declineOk({ note: 'n'.repeat(600) }));
      expect(dec(decline({ note: 'n'.repeat(601) }))).toEqual(no('too-large', 'note'));
      expect(dec(decline({ note: 'n'.repeat(9_000) }))).toEqual(no('too-large', 'note'));
    },
    'a note is measured in characters, not bytes': () => {
      expect(dec(decline({ note: ED.repeat(600) }))).toEqual(declineOk({ note: ED.repeat(600) }));
      expect(dec(decline({ note: ED.repeat(601) }))).toEqual(no('too-large', 'note'));
      expect(dec(decline({ note: ASTRAL.repeat(300) }))).toEqual(declineOk({ note: ASTRAL.repeat(300) }));
      expect(dec(decline({ note: ASTRAL.repeat(301) }))).toEqual(no('too-large', 'note'));
    },
    'a note comes back exactly as given, untrimmed, and may hold line breaks': () => {
      expect(dec(decline({ note: '  not ours\nsee goal 2\r\n ' }))).toEqual(declineOk({ note: '  not ours\nsee goal 2\r\n ' }));
    },
    'a note that is blank and over 600 characters is bad-request note (spec order: blank before the bound)': () => {
      expect(dec(decline({ note: ' '.repeat(601) }))).toEqual(no('bad-request', 'note'));
    },
    'a full duplicate decline answers every field': () => {
      expect(dec({ revision: 9, reason: 'duplicate', duplicateOf: 4, note: 'same as 4' }))
        .toEqual({ ok: true, body: { revision: 9, reason: 'duplicate', duplicateOf: 4, note: 'same as 4' } });
    },
    'unknown keys such as byId and byUuid are ignored, and the body holds only its four fields': () => {
      const result = dec(decline({ byId: 7, byUuid: 'u', extra: 1 }));
      expect(result).toEqual(declineOk());
      if (!result.ok) throw new Error('expected a decline body');
      expect(Object.keys(result.body).sort()).toEqual(['duplicateOf', 'note', 'reason', 'revision']);
    },
    'order: body, then revision, then reason': () => {
      expect(dec(decline({ revision: 'x', reason: 'nope' }))).toEqual(no('bad-request', 'revision'));
      expect(dec(decline({ reason: 'nope', duplicateOf: 5, note: '' }))).toEqual(no('bad-request', 'reason'));
    },
    'order: reason, then the duplicateOf rules, then note': () => {
      expect(dec(decline({ reason: 'impossible', duplicateOf: 0, note: 5 }))).toEqual(no('bad-request', 'duplicate-of-not-allowed'));
      expect(dec(decline({ reason: 'impossible', duplicateOf: 3, note: 'n'.repeat(601) }))).toEqual(no('bad-request', 'duplicate-of-not-allowed'));
      expect(dec(decline({ reason: 'duplicate', duplicateOf: 0, note: 5 }))).toEqual(no('bad-request', 'duplicate-of'));
      expect(dec(decline({ reason: 'duplicate', duplicateOf: 1.5, note: 'n'.repeat(601) }))).toEqual(no('bad-request', 'duplicate-of'));
      expect(dec(decline({ reason: 'duplicate', duplicateOf: 3, note: 'n'.repeat(601) }))).toEqual(no('too-large', 'note'));
      expect(dec(decline({ reason: 'duplicate', duplicateOf: 3, note: '' }))).toEqual(no('bad-request', 'note'));
    },
  };
}

// ── blockedBodyOf ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const blocked = (dependsOn: unknown, o: Raw = {}): Raw => ({ dependsOn, ...o });
const DEPENDS_ON_BAD = no('bad-request', 'depends-on') as ReturnType<typeof no>;

export function blockedBodyOfCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  const blk = (raw: unknown) => m.blockedBodyOf(raw);
  return {
    'a request dependency answers kind request and its id as a number': () => {
      expect(blk(blocked('request:1'))).toEqual({ ok: true, dependsOn: { kind: 'request', id: 1 } });
      expect(blk(blocked('request:42'))).toEqual({ ok: true, dependsOn: { kind: 'request', id: 42 } });
      expect(blk(blocked('request:10'))).toEqual({ ok: true, dependsOn: { kind: 'request', id: 10 } });
    },
    'the largest safe integer is a valid request id, the next is not': () => {
      expect(blk(blocked('request:9007199254740991'))).toEqual({ ok: true, dependsOn: { kind: 'request', id: 9_007_199_254_740_991 } });
      allGive(['request:9007199254740992', 'request:99999999999999999999'], (v) => blocked(v), blk, DEPENDS_ON_BAD);
    },
    // The slug is a PROGRAMME slug (`isProgramSlug`: `shapeProgramSlug`'s grammar, untrimmed, at most PROGRAM_SLUG_MAX_CHARS),
    // never the secret-slot grammar these cases once pinned by copy (overlord wave 291): an upper-case letter, an underscore
    // and a leading hyphen are a programme's.
    'a programme dependency answers kind programme and its slug': () => {
      for (const slug of ['p', 'q', 'a-b', 'ccrc-pwa-overlord', '0', '9lives', 'a--b', 'a-', 'Bad', 'BAD', 'a_b', '-a', 'Prog_A-1']) {
        expect(blk(blocked(`programme:${slug}`)), slug).toEqual({ ok: true, dependsOn: { kind: 'programme', slug } });
      }
    },
    'a programme slug of 41 and 56 characters is valid and 57 is bad-request depends-on': () => {
      for (const slug of ['a'.repeat(41), 'a'.repeat(PROGRAM_SLUG_MAX_CHARS), `a${'-b'.repeat(20)}`]) {
        expect(blk(blocked(`programme:${slug}`)), slug).toEqual({ ok: true, dependsOn: { kind: 'programme', slug } });
      }
      expect(PROGRAM_SLUG_MAX_CHARS).toBe(56);
      expect(blk(blocked(`programme:${'a'.repeat(PROGRAM_SLUG_MAX_CHARS + 1)}`))).toEqual(DEPENDS_ON_BAD);
    },
    'a programme slug that is not a programme slug is bad-request depends-on': () => {
      allGive(['programme:', 'programme:a b', 'programme:a/b', 'programme:a.b',
        'programme:a:b', 'programme:request:1', 'programme: p', 'programme:p ', 'programme:p\n', 'programme:\np', 'programme:é',
        'programme:p\u0000'], (v) => blocked(v), blk, DEPENDS_ON_BAD);
    },
    'a request id that is not decimal digits with no leading zero, value >= 1, is bad-request depends-on': () => {
      allGive(['request:', 'request:0', 'request:00', 'request:07', 'request:01', 'request:-1', 'request:+1', 'request:1.5', 'request:1e3',
        'request:0x10', 'request:abc', 'request:1a', 'request:a1', 'request:1 ', 'request: 1', ' request:1', 'request:1\n', 'request:1:2',
        'request:١', 'request:Infinity', 'request:NaN'], (v) => blocked(v), blk, DEPENDS_ON_BAD);
    },
    'a dependsOn with any other kind word, case or shape is bad-request depends-on': () => {
      allGive(['other:x', 'Request:1', 'REQUEST:1', 'Programme:p', 'program:p', 'requests:1', 'request1', 'programmep', 'request', 'programme',
        ':1', ':p', '1', 'p', '', ' ', 'request:1,programme:p', 'request:1 programme:p'], (v) => blocked(v), blk, DEPENDS_ON_BAD);
    },
    'dependsOn missing, null or not a string is bad-request depends-on': () => {
      allGive([undefined, null, 1, 0, true, ['request:1'], [], { kind: 'request', id: 1 }, { kind: 'programme', slug: 'p' }, {}],
        (v) => blocked(v), blk, DEPENDS_ON_BAD);
      expect(blk({})).toEqual(DEPENDS_ON_BAD);
    },
    'a body that is not a plain object is bad-request body': () => {
      allGive(NOT_OBJECTS, (v) => v, blk, no('bad-request', 'body'));
      expect(blk(['request:1'])).toEqual(no('bad-request', 'body'));
      expect(blk('request:1')).toEqual(no('bad-request', 'body'));
    },
    'unknown keys such as byId, byUuid and revision are ignored, and the answer holds only the dependency': () => {
      expect(blk(blocked('request:3', { byId: 7, byUuid: 'u', revision: 'x', note: 5 }))).toEqual({ ok: true, dependsOn: { kind: 'request', id: 3 } });
      expect(blk(blocked('programme:q', { byId: 7, revision: -1 }))).toEqual({ ok: true, dependsOn: { kind: 'programme', slug: 'q' } });
    },
    'the id of a request dependency is a number, never the digits as a string': () => {
      const r = blk(blocked('request:12'));
      if (!r.ok || r.dependsOn.kind !== 'request') throw new Error('expected a request dependency');
      expect(typeof r.dependsOn.id).toBe('number');
      expect(r.dependsOn.id).toBe(12);
    },
  };
}

// ── failedBodyOf ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const failed = (note: unknown, o: Raw = {}): Raw => ({ note, ...o });

export function failedBodyOfCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  const fail = (raw: unknown) => m.failedBodyOf(raw);
  return {
    'a valid failed answers the note': () => {
      expect(fail(failed('the build broke'))).toEqual({ ok: true, note: 'the build broke' });
    },
    'a body that is not a plain object is bad-request body': () => {
      allGive(NOT_OBJECTS, (v) => v, fail, no('bad-request', 'body'));
    },
    'a note missing, null, not a string or blank is bad-request note': () => {
      allGive(NOT_TEXTS, (v) => failed(v), fail, no('bad-request', 'note'));
      expect(fail({})).toEqual(no('bad-request', 'note'));
      expect(fail({ note: null })).toEqual(no('bad-request', 'note'));
    },
    'a note of exactly 600 characters passes and 601 is too-large note': () => {
      expect(fail(failed('n'.repeat(600)))).toEqual({ ok: true, note: 'n'.repeat(600) });
      expect(fail(failed('n'.repeat(601)))).toEqual(no('too-large', 'note'));
      expect(fail(failed('n'.repeat(100_000)))).toEqual(no('too-large', 'note'));
    },
    'a note is measured in characters, not bytes': () => {
      expect(fail(failed(ED.repeat(600)))).toEqual({ ok: true, note: ED.repeat(600) });
      expect(fail(failed(ED.repeat(601)))).toEqual(no('too-large', 'note'));
      expect(fail(failed(ASTRAL.repeat(300)))).toEqual({ ok: true, note: ASTRAL.repeat(300) });
      expect(fail(failed(ASTRAL.repeat(301)))).toEqual(no('too-large', 'note'));
    },
    'a note that is blank and over 600 characters is bad-request note (spec order: blank before the bound)': () => {
      expect(fail(failed(' '.repeat(601)))).toEqual(no('bad-request', 'note'));
    },
    'a note comes back exactly as given, untrimmed, and may hold line breaks': () => {
      expect(fail(failed('  tests red\nCI timed out\r\n '))).toEqual({ ok: true, note: '  tests red\nCI timed out\r\n ' });
    },
    'unknown keys such as byId, byUuid and revision are ignored, and the answer holds only the note': () => {
      expect(fail(failed('x', { byId: 7, byUuid: 'u', revision: 'junk' }))).toEqual({ ok: true, note: 'x' });
    },
    'order: the body is checked before the note': () => {
      expect(fail([{ note: 'x' }])).toEqual(no('bad-request', 'body'));
    },
  };
}

// ── counterVerdict ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function counterVerdictCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  return {
    'no earlier counter from the owner stays': () => {
      expect(m.counterVerdict(0)).toBe('stay');
    },
    'one earlier counter from the owner moves the request to needs-you': () => {
      expect(m.counterVerdict(1)).toBe('needs-you');
    },
    'two, five and a thousand earlier counters are needs-you too': () => {
      for (const n of [2, 3, 5, 1_000]) expect(m.counterVerdict(n), String(n)).toBe('needs-you');
    },
    'a negative count is treated as none: stay': () => {
      for (const n of [-1, -5, -1_000]) expect(m.counterVerdict(n), String(n)).toBe('stay');
    },
    'a count that is not a finite number is treated as none: stay': () => {
      for (const n of [NaN, Infinity, -Infinity]) expect(m.counterVerdict(n), String(n)).toBe('stay');
    },
    'the verdict is one of the two words and never anything else': () => {
      for (const n of [-1, 0, 1, 2, 7, NaN]) expect(['stay', 'needs-you']).toContain(m.counterVerdict(n));
    },
  };
}

// ── dependencyCycle ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Edge = { from: string; to: string };
const rq = (n: number): string => `request:${n}`;
const pg = (slug: string): string => `programme:${slug}`;
const edge = (from: string, to: string): Edge => ({ from, to });
const cycle = (...path: string[]) => ({ kind: 'cycle' as const, path });
const NONE = { kind: 'none' as const };

/** mulberry32: a small seeded generator, so the property's graphs are the same on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The reference reading, written from the plan's rule (RD11): breadth-first distances from `start` over `edges`. */
function distances(edges: readonly Edge[], start: string): Map<string, number> {
  const dist = new Map<string, number>([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] as string;
    for (const e of edges) {
      if (e.from === at && !dist.has(e.to)) {
        dist.set(e.to, (dist.get(at) as number) + 1);
        queue.push(e.to);
      }
    }
  }
  return dist;
}

export function dependencyCycleCases(m: RequestAnswerDeciders): Record<string, SuiteCase> {
  const walk = (edges: readonly Edge[], from: number, owner: string, to: string) => m.dependencyCycle(edges, from, owner, to);
  return {
    'no edges, a dependency on another request is none': () => {
      expect(walk([], 1, 'p', rq(2))).toEqual(NONE);
    },
    'no edges, a dependency on another programme is none': () => {
      expect(walk([], 1, 'p', pg('q'))).toEqual(NONE);
    },
    'a self-dependency is a cycle of the request and itself': () => {
      expect(walk([], 5, 'p', rq(5))).toEqual(cycle(rq(5), rq(5)));
      expect(walk([edge(rq(6), rq(7)), edge(pg('p'), rq(8))], 5, 'p', rq(5))).toEqual(cycle(rq(5), rq(5)));
    },
    'the request\'s own programme is a cycle through the added owner edge': () => {
      expect(walk([], 5, 'p', pg('p'))).toEqual(cycle(rq(5), pg('p'), rq(5)));
      expect(walk([edge(rq(6), rq(7)), edge(pg('q'), rq(6))], 5, 'p', pg('p'))).toEqual(cycle(rq(5), pg('p'), rq(5)));
    },
    'another programme with no way back is none': () => {
      expect(walk([edge(pg('q'), rq(9)), edge(rq(9), rq(10))], 5, 'p', pg('q'))).toEqual(NONE);
    },
    'a two-request cycle: 5 blocks on 6 while 6 is blocked on 5': () => {
      expect(walk([edge(rq(6), rq(5))], 5, 'a', rq(6))).toEqual(cycle(rq(5), rq(6), rq(5)));
    },
    'a three-request cycle names every request on the way back': () => {
      expect(walk([edge(rq(6), rq(7)), edge(rq(7), rq(5))], 5, 'a', rq(6))).toEqual(cycle(rq(5), rq(6), rq(7), rq(5)));
    },
    'request to another programme to request: 5 blocks on programme q, which owns blocked request 7, blocked on 5': () => {
      expect(walk([edge(pg('q'), rq(7)), edge(rq(7), rq(5))], 5, 'p', pg('q'))).toEqual(cycle(rq(5), pg('q'), rq(7), rq(5)));
    },
    'the R1 and R2 case (RD11): R1 owned by p blocks on request 2, which is blocked on programme p and owned by q': () => {
      const edges = [edge(rq(2), pg('p')), edge(pg('q'), rq(2))];
      expect(walk(edges, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), pg('p'), rq(1)));
    },
    'the R1 and R2 case in the other edge order is the same cycle': () => {
      const edges = [edge(pg('q'), rq(2)), edge(rq(2), pg('p'))];
      expect(walk(edges, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), pg('p'), rq(1)));
    },
    'the R1 and R2 case without the owner edge would be none: the same graph owned by another programme is none': () => {
      const edges = [edge(rq(2), pg('p')), edge(pg('q'), rq(2))];
      expect(walk(edges, 1, 'q', rq(2))).toEqual(NONE);
      expect(walk(edges, 1, 'other', rq(2))).toEqual(NONE);
    },
    'a cycle that exists only through the added owner edge: 3 owned by alpha blocks on 4, which is blocked on programme alpha': () => {
      expect(walk([edge(rq(4), pg('alpha'))], 3, 'alpha', rq(4))).toEqual(cycle(rq(3), rq(4), pg('alpha'), rq(3)));
    },
    'a longer cycle only through the owner edge: 3 owned by alpha blocks on programme beta, which owns 9, blocked on programme alpha': () => {
      const edges = [edge(pg('beta'), rq(9)), edge(rq(9), pg('alpha'))];
      expect(walk(edges, 3, 'alpha', pg('beta'))).toEqual(cycle(rq(3), pg('beta'), rq(9), pg('alpha'), rq(3)));
      expect(walk(edges, 3, 'gamma', pg('beta'))).toEqual(NONE);
    },
    'only the request\'s own programme has the added edge: a wait on another programme is none': () => {
      expect(walk([edge(rq(2), pg('q'))], 1, 'p', rq(2))).toEqual(NONE);
    },
    'edges are directed: a request that only has an edge INTO the dependency is none': () => {
      expect(walk([edge(rq(3), rq(2)), edge(pg('p'), rq(2))], 1, 'p', rq(2))).toEqual(NONE);
      expect(walk([edge(rq(1), rq(2))], 1, 'p', rq(2))).toEqual(NONE);
    },
    'a programme\'s edge to its own blocked request does not make a wait on that request a cycle': () => {
      expect(walk([edge(pg('p'), rq(2))], 1, 'p', rq(2))).toEqual(NONE);
    },
    'the shortest walk wins over a longer one listed first': () => {
      const edges = [edge(rq(2), rq(3)), edge(rq(3), rq(4)), edge(rq(4), rq(1)), edge(rq(2), pg('p'))];
      expect(walk(edges, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), pg('p'), rq(1)));
    },
    'a direct edge back to the request wins over the owner route listed first': () => {
      const edges = [edge(rq(2), pg('p')), edge(rq(2), rq(1))];
      expect(walk(edges, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), rq(1)));
    },
    'an edge of the list that repeats an added edge changes nothing': () => {
      const dup = [edge(rq(1), rq(2)), edge(pg('p'), rq(1)), edge(rq(2), pg('p')), edge(rq(2), pg('p'))];
      expect(walk(dup, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), pg('p'), rq(1)));
      expect(walk([edge(pg('p'), rq(1))], 1, 'p', pg('p'))).toEqual(cycle(rq(1), pg('p'), rq(1)));
      expect(walk([edge(rq(1), rq(2))], 1, 'p', rq(2))).toEqual(NONE);
    },
    'a stale edge out of the request itself is never walked past it': () => {
      expect(walk([edge(rq(1), rq(3)), edge(rq(3), rq(1))], 1, 'p', rq(2))).toEqual(NONE);
    },
    'a long chain of 200 requests with no way back is none': () => {
      const chain = Array.from({ length: 199 }, (_, i) => edge(rq(10 + i), rq(11 + i)));
      expect(walk(chain, 1, 'p', rq(10))).toEqual(NONE);
      expect(walk([...chain].reverse(), 1, 'p', rq(10))).toEqual(NONE);
    },
    'a long chain of 200 requests that closes back on the request is a cycle of 202 nodes, in any edge order': () => {
      const chain = Array.from({ length: 199 }, (_, i) => edge(rq(10 + i), rq(11 + i)));
      const back = [...chain, edge(rq(209), rq(1))];
      const path = [rq(1), ...Array.from({ length: 200 }, (_, i) => rq(10 + i)), rq(1)];
      expect(path).toHaveLength(202);
      expect(walk(back, 1, 'p', rq(10))).toEqual(cycle(...path));
      expect(walk([...back].reverse(), 1, 'p', rq(10))).toEqual(cycle(...path));
    },
    'a diamond ladder of 20 layers (2^20 walks) that reaches the request only at its end is a cycle of 22 nodes, found at once': () => {
      // Layer k holds request:(100+2k) and request:(101+2k), k = 0..19; every node has an edge to both nodes of the next layer.
      const layer = (k: number): string[] => [rq(100 + 2 * k), rq(101 + 2 * k)];
      const edges: Edge[] = [];
      for (let k = 0; k < 19; k++) for (const a of layer(k)) for (const b of layer(k + 1)) edges.push(edge(a, b));
      for (const a of layer(19)) edges.push(edge(a, rq(1)));
      const answer = walk(edges, 1, 'p', rq(100));
      expect(answer.kind).toBe('cycle');
      if (answer.kind !== 'cycle') return;
      // The path rule: the start, then one node of each of the 20 layers (the shortest walk), then the start: 22 elements.
      expect(answer.path).toHaveLength(22);
      expect(answer.path[0]).toBe(rq(1));
      expect(answer.path[1]).toBe(rq(100));
      expect(answer.path[21]).toBe(rq(1));
      for (let k = 0; k < 20; k++) expect(layer(k), `layer ${k}`).toContain(answer.path[k + 1]);
    },
    'a planted cycle that does not pass through the request is none, and the walk ends': () => {
      expect(walk([edge(rq(8), rq(9)), edge(rq(9), rq(8))], 1, 'p', rq(8))).toEqual(NONE);
    },
    'a planted cycle behind the dependency, with a tail that never reaches the request, is none': () => {
      const edges = [edge(rq(8), rq(20)), edge(rq(20), rq(21)), edge(rq(21), rq(20)), edge(rq(21), pg('q')), edge(pg('q'), rq(22))];
      expect(walk(edges, 1, 'p', rq(8))).toEqual(NONE);
      expect(walk([...edges].reverse(), 1, 'p', rq(8))).toEqual(NONE);
    },
    'a planted programme cycle that is not the owner\'s is none': () => {
      expect(walk([edge(pg('q'), rq(8)), edge(rq(8), pg('r')), edge(pg('r'), rq(9)), edge(rq(9), pg('q'))], 1, 'p', pg('q'))).toEqual(NONE);
    },
    'a planted cycle with an exit to the request is found once, through the visited set': () => {
      const edges = [edge(rq(8), rq(9)), edge(rq(9), rq(8)), edge(rq(9), rq(1))];
      expect(walk(edges, 1, 'p', rq(8))).toEqual(cycle(rq(1), rq(8), rq(9), rq(1)));
    },
    'the walk does not change the edges it is given': () => {
      const edges = Object.freeze([Object.freeze(edge(rq(2), pg('p'))), Object.freeze(edge(pg('q'), rq(2)))]);
      expect(walk(edges, 1, 'p', rq(2))).toEqual(cycle(rq(1), rq(2), pg('p'), rq(1)));
      expect(edges).toEqual([edge(rq(2), pg('p')), edge(pg('q'), rq(2))]);
    },
    'property: 200 seeded graphs: cycle iff reachable, the path is a shortest real walk, an added edge never turns cycle to none': () => {
      const nodes = [...Array.from({ length: 8 }, (_, i) => rq(i + 1)), pg('p'), pg('q'), pg('r')];
      let cycles = 0;
      let nones = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const rnd = mulberry32(seed);
        const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
        const edges: Edge[] = Array.from({ length: 3 + Math.floor(rnd() * 12) }, () => edge(pick(nodes), pick(nodes)));
        const from = 1 + Math.floor(rnd() * 8);
        const owner = pick(['p', 'q', 'r']);
        const to = pick(nodes);
        const label = `seed ${seed}`;
        const union = [...edges, edge(rq(from), to), edge(pg(owner), rq(from))];
        const dist = distances(union, to).get(rq(from));
        const answer = walk(edges, from, owner, to);
        expect(answer.kind, label).toBe(dist === undefined ? 'none' : 'cycle');
        if (answer.kind === 'none') { nones++; continue; }
        cycles++;
        const path = answer.path;
        expect(path[0], label).toBe(rq(from));
        expect(path[1], label).toBe(to);
        expect(path[path.length - 1], label).toBe(rq(from));
        expect(path.length, label).toBe((dist as number) + 2);
        for (let i = 0; i + 1 < path.length; i++) {
          expect(union.some((e) => e.from === path[i] && e.to === path[i + 1]), `${label} step ${i}: ${path[i]} -> ${path[i + 1]}`).toBe(true);
        }
        const extra = edge(pick(nodes), pick(nodes));
        expect(walk([...edges, extra], from, owner, to).kind, `${label} appended ${extra.from} -> ${extra.to}`).toBe('cycle');
        expect(walk([extra, ...edges], from, owner, to).kind, `${label} prepended ${extra.from} -> ${extra.to}`).toBe('cycle');
      }
      expect(cycles).toBeGreaterThan(20);
      expect(nones).toBeGreaterThan(20);
    },
  };
}
