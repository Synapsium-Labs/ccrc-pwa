// Overlord W2r PR 2, Task 5 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C91): `fleetNameHits`, the
// whole-token rule over the names the server measures, run against the real module. The cases live in `researchCases.ts`.
import { describe, it } from 'vitest';
import * as names from '../src/coord/researchNames.js';
import { NAME_CASES } from './researchCases.js';

describe('fleetNameHits (C91)', () => {
  for (const c of NAME_CASES) it(c.name, () => c.run(names));
});
