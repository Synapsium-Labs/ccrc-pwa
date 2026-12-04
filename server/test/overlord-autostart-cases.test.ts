// The start lane's decider cases (`overlordAutoStartCases.ts`) against the real module: the same cases the mutation floors run
// against each textual mutant (`sim/autoStartSets.ts`), so they are green on the real code in the ordinary suite too.
import { describe, it } from 'vitest';
import * as autoStart from '../src/coord/overlordAutoStart.js';
import {
  AUTOSTART_COUNTS_CASES, AUTOSTART_DIGEST_CASES, AUTOSTART_NEXT_TRY_CASES, AUTOSTART_PROBE_CASES, AUTOSTART_RECORD_CASES,
  AUTOSTART_SIGN_IN_CASES, AUTOSTART_VERDICT_CASES,
} from './overlordAutoStartCases.js';

const LISTS = {
  autoStartVerdict: AUTOSTART_VERDICT_CASES, autoStartCounts: AUTOSTART_COUNTS_CASES, autoStartDigestOf: AUTOSTART_DIGEST_CASES,
  autoStartNextTryOf: AUTOSTART_NEXT_TRY_CASES, autoStartRecordOf: AUTOSTART_RECORD_CASES, autoStartSignInOf: AUTOSTART_SIGN_IN_CASES,
  autoStartMayAskProbe: AUTOSTART_PROBE_CASES,
} as const;

for (const [decider, cases] of Object.entries(LISTS)) {
  describe(`${decider}: the mutation floors' cases`, () => {
    for (const c of cases) it(c.name, () => c.run(autoStart));
  });
}
