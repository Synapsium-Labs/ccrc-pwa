// Overlord W2r PR 2, Task 6 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C93): the address rule,
// `fetchUrlVerdict` over a URL alone and `fetchTargetVerdict` over a URL and its resolved addresses, run against the real
// module. One case per refusal reason, then the accept path. The cases live in `researchCases.ts`.
import { describe, it } from 'vitest';
import * as fetchTarget from '../src/coord/researchFetchTarget.js';
import { FETCH_TARGET_CASES, FETCH_URL_CASES } from './researchCases.js';

describe('fetchUrlVerdict (C93, before anything resolves)', () => {
  for (const c of FETCH_URL_CASES) it(c.name, () => c.run(fetchTarget));
});

describe('fetchTargetVerdict (C93, at every hop)', () => {
  for (const c of FETCH_TARGET_CASES) it(c.name, () => c.run(fetchTarget));
});
