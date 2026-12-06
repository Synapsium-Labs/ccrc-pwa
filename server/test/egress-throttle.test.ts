// Overlord W2r PR 3, Task 4 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §14, "whichever lands
// first builds them"): the egress doors' one throttle, run against the real module. The cases live in `researchLaneCases.ts`.
import { describe, it } from 'vitest';
import * as throttle from '../src/coord/egressThrottle.js';
import { THROTTLE_CASES } from './researchLaneCases.js';

describe('egressThrottleVerdict (the egress-refused count and throttle)', () => {
  for (const c of THROTTLE_CASES) it(c.name, () => c.run(throttle));
});
