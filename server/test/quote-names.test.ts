// `quoteNamesOf` (Overlord W2, request ids B, Task B3): the cases are shared with the mutant set, so a mutant and this file run
// the same cases.
import { describe, it } from 'vitest';
import { quoteNamesOf } from '../src/operatorModel/quoteNames.js';
import { quoteNamesCases } from './quoteNamesCases.js';

describe('quoteNamesOf (the fetch-time private-name check)', () => {
  for (const [name, run] of Object.entries(quoteNamesCases({ quoteNamesOf }))) it(name, run);
});
