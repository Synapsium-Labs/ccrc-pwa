// Overlord W2r PR 2, Task 2 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C93, "The traps, a named
// subset"): the research fetcher refuses the tailnet, dynamic DNS and tunnel suffixes of `PUBLIC_SUFFIX_TRAPS`, a subset named
// beside the list, and not its user-content hosts such as `github.io`, where much public documentation lives. That each list
// is defined once is held by `single-definition/research-callers.test.ts`. The cases live in `researchCases.ts`.
import { describe, it } from 'vitest';
import * as traps from '../../shared/suffixTraps.js';
import { SUFFIX_CASES } from './researchCases.js';

describe('the suffix traps and the fetcher\'s refused subset (C93)', () => {
  for (const c of SUFFIX_CASES) it(c.name, () => c.run(traps));
});
