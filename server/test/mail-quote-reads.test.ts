// Overlord W2, request ids B (review 4319 F1 and F3): the quote's builders over their reads, against the real module. The cases
// (`quoteReadsCases.ts`) are also the judge of the mutant set `QUOTE_READS_SET` (`sim/requestSets.ts`). Stub reads only: no store,
// HOME or network.
import { describe, it } from 'vitest';
import * as MailFetch from '../src/coord/mailFetch.js';
import { quoteReadsCases } from './quoteReadsCases.js';

describe('the quote\'s builders: the seam that feeds the deciders, and the inbox page that quotes only its own rows', () => {
  for (const [name, run] of Object.entries(quoteReadsCases(MailFetch))) it(name, run);
});
