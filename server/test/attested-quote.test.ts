// `attestedQuoteOf` (Overlord W2 request ids, plan w2-request-ids.md Task B2, Table 5): the cases are shared with the mutant set
// in `sim/requestSets.ts`, so a mutant and this file run the same cases.
import { describe, it } from 'vitest';
import { attestedQuoteOf } from '../src/operatorModel/attestedQuote.js';
import { attestedQuoteCases } from './attestedQuoteCases.js';

describe('attestedQuoteOf (Table 5)', () => {
  for (const [name, run] of Object.entries(attestedQuoteCases({ attestedQuoteOf }))) it(name, run);
});
