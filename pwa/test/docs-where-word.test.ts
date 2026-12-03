// W88: the one classification of a where ask that ended without a page (`docsWhereWord`, beside `docsRetryPlan`): a docs word
// is itself, and each client slot is the nearest word the decision reads.
import { describe, expect, it } from 'vitest';
import { docsWhereWord } from '../src/docs/failures';
import { bodyOf } from './docsFixtures';

describe('docsWhereWord', () => {
  it('a docs word is itself', () => {
    expect(docsWhereWord({ s: 'failed', body: bodyOf('git-timeout') })).toBe('git-timeout');
    expect(docsWhereWord({ s: 'failed', body: bodyOf('unsupported') })).toBe('unsupported');
  });
  it.each([
    [{ s: 'auth' }, 'unauthenticated'],
    [{ s: 'unreachable' }, 'link-failed'],
    // F4: a server with no where route is NOT the fleet box's `unsupported` (another remedy): it keeps a word of its own.
    [{ s: 'no-docs-route' }, 'no-docs-route'],
    [{ s: 'unexpected-response', status: 502, contentType: '' }, 'malformed-answer'],
  ] as const)('the slot %j reads as %s', (slot, word) => {
    expect(docsWhereWord(slot)).toBe(word);
  });
});
