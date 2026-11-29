// `mailFetchVerdict`, `isRecipientOnlyMail` and `citedReadOf` (Overlord W2, request ids B, Task B3; plan w2-request-ids.md RI12):
// the cases are shared with the mutant set, so a mutant and this file run the same cases.
import { describe, it } from 'vitest';
import { citedReadOf } from '../src/coord/mailFetch.js';
import { MAIL_FETCH_DETAIL, isRecipientOnlyMail, mailFetchVerdict } from '../src/coord/requestMail.js';
import { citedReadCases, mailFetchVerdictCases } from './mailFetchCases.js';

describe('mailFetchVerdict and isRecipientOnlyMail (RI12)', () => {
  for (const [name, run] of Object.entries(mailFetchVerdictCases({ mailFetchVerdict, isRecipientOnlyMail, MAIL_FETCH_DETAIL }))) it(name, run);
});

describe('citedReadOf (a private-store answer as the quote decider reads it)', () => {
  for (const [name, run] of Object.entries(citedReadCases({ citedReadOf }))) it(name, run);
});
