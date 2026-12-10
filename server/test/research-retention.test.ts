// Overlord W2r PR 3, Task 3 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §9.4 rule 10, Table
// 3.9c): the research rows' retention cutoffs, run against the real module. The cases live in `researchLaneCases.ts`.
import { describe, it } from 'vitest';
import * as retention from '../src/coord/researchRetention.js';
import { RETENTION_CASES } from './researchLaneCases.js';

describe('researchRetentionCutoffs (§9.4 rule 10)', () => {
  for (const c of RETENTION_CASES) it(c.name, () => c.run(retention));
});
