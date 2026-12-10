// Overlord W2r PR 2, Task 8 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C92): the record's shape,
// the value grammars, the spans checked against the pages the fetcher served, the words code computes, and the instruction
// check, run against the real module. The cases live in `researchCases.ts`, which the mutant set runs too.
import { describe, it } from 'vitest';
import * as record from '../src/coord/researchRecord.js';
import { RECORD_CASES } from './researchCases.js';

describe('researchRecordVerdict (C92)', () => {
  for (const c of RECORD_CASES) it(c.name, () => c.run(record));
});
