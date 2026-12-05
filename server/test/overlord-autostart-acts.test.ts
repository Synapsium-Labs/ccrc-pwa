// The start lane's acts (Overlord spec §3.2.1, C83 to C87; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md`
// Task 4): the three act deciders' cases (`overlordAutoStartCases.ts`) against the real module, the same cases the mutation floors
// run against each textual mutant (`sim/autoStartSets.ts`). D-9340 decide twice, D-9341 the intent before the act, D-9344 the item.
import { describe, it } from 'vitest';
import * as autoStart from '../src/coord/overlordAutoStart.js';
import { AUTOSTART_ACT_CASES, AUTOSTART_INTENT_CASES, AUTOSTART_ITEM_CASES } from './overlordAutoStartCases.js';

const LISTS = { autoStartActOf: AUTOSTART_ACT_CASES, autoStartIntentOf: AUTOSTART_INTENT_CASES, autoStartItemOf: AUTOSTART_ITEM_CASES } as const;

for (const [decider, cases] of Object.entries(LISTS)) {
  describe(`${decider}: the mutation floors' cases`, () => {
    for (const c of cases) it(c.name, () => c.run(autoStart));
  });
}
