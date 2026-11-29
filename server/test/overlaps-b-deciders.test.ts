// Overlord W2, overlaps PR B: the deciders, judged against the plan's tables (Tasks 6 and 7, questions 1, 12, 13),
// written as an oracle: the expected answers come from the rules, not from the implementation. The cases live in
// `overlapsBCases.ts` (the mutant sets judge by the same lists).
import { describe, it } from 'vitest';
import * as overlaps from '../src/coord/overlaps.js';
import { ASK_CASES, RULING_CASES, ORDER_CASES, RATE_CASES, ANSWER_CASES } from './overlapsBCases.js';

describe('goalsConflictAsks', () => {
  for (const c of ASK_CASES) it(c.name, () => c.run(overlaps));
});
describe('pairRulingVerdict', () => {
  for (const c of RULING_CASES) it(c.name, () => c.run(overlaps));
});
describe('pairsForOperator', () => {
  for (const c of ORDER_CASES) it(c.name, () => c.run(overlaps));
});
describe('pairRateOf', () => {
  for (const c of RATE_CASES) it(c.name, () => c.run(overlaps));
});
describe('pairOperatorAnswer', () => {
  for (const c of ANSWER_CASES) it(c.name, () => c.run(overlaps));
});
