// Overlord W2r PR 2, Task 7 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C91): the question's body
// shape and its four checks, then the seeds' address rule, run against the real module. The cases live in `researchCases.ts`;
// one of them pins the refusal word to the shared refusal table's `egress-refused` (Task 9).
import { describe, it } from 'vitest';
import * as question from '../src/coord/researchQuestion.js';
import { QUESTION_CASES } from './researchCases.js';

describe('researchQuestionVerdict (C91)', () => {
  for (const c of QUESTION_CASES) it(c.name, () => c.run(question));
});
