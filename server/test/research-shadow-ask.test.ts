// Overlord W2r PR 3, Task 6 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C95): the shadow ask's
// verdict, what to record and what to answer, run against the real module. The cases live in `researchLaneCases.ts`.
import { describe, it } from 'vitest';
import * as ask from '../src/coord/researchAsk.js';
import { SHADOW_ASK_CASES } from './researchLaneCases.js';

describe('researchShadowAskVerdict (C95, in shadow)', () => {
  for (const c of SHADOW_ASK_CASES) it(c.name, () => c.run(ask));
});
