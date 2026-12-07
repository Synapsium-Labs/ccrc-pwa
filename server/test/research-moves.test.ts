// Overlord W2r PR 3, Task 1 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C95): the research
// question's states and its one table of moves, run against the real module. The cases live in `researchLaneCases.ts`.
import { describe, it } from 'vitest';
import * as ask from '../src/coord/researchAsk.js';
import { MOVE_CASES } from './researchLaneCases.js';

describe('RESEARCH_MOVES and researchMoveVerdict (C95)', () => {
  for (const c of MOVE_CASES) it(c.name, () => c.run(ask));
});
