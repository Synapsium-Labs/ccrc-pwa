// W96 build 2 (Task 2.7): the programme list's words (design 2026-12-03 section 4.3 and section 5.3). Only the sentences
// of the read's answers and the one resolution of a server with no programme route; the rows' words and the component are
// build 3's. Each arm's sentence is pinned exactly as the design writes it.
import { describe, expect, it } from 'vitest';
import { DOCS_FAILURES } from '../../shared/docs';
import { createApi } from '../src/lib/api';
import { DOCS_FAILURE_SENTENCE } from '../src/docs/docsText';
import type { DocsNotOk } from '../src/docs/failures';
import {
  PROGRAMME_NO_RECORD_SENTENCE, PROGRAMME_NO_ROUTE_SENTENCE, programmeArmSentence, programmeWordOf, type ProgrammeWord,
} from '../src/docs/programmeList';

const LOOKUP_SENTENCE = 'Could not check whether this programme has a ledger on another branch.';
const DEFAULT_HAS = "The default branch has this programme's ledger; this branch does not.";

describe('programmeArmSentence: each arm of section 4.3 says its own sentence', () => {
  it('row 3: a stat pin names the draft Docs could not fingerprint', () => {
    expect(programmeArmSentence('programme-unmeasured', 'stat-pin', 'ref')).toBe(
      "This branch's ledger is a draft Docs could not fingerprint, so it cannot be read for a list. Open the ledger itself.");
  });

  it('row 4: a listed ledger that opens nothing gives its reason when it has one', () => {
    expect(programmeArmSentence('no-ledger', 'opens-none', 'ref', { context: { reason: 'symlink' } }))
      .toBe('This branch lists the ledger, but it cannot be opened here (symlink).');
    expect(programmeArmSentence('no-ledger', 'opens-none', 'ref'))
      .toBe('This branch lists the ledger, but it cannot be opened here.');
  });

  it('row 5: the default branch has the ledger and this branch does not', () => {
    expect(programmeArmSentence('no-ledger', 'default-has', 'ref')).toBe(DEFAULT_HAS);
  });

  it('row 6: a branch that has the ledger is named, or is the branch already in view', () => {
    expect(programmeArmSentence('no-ledger', 'branch', 'default', { context: { branch: 'ws/a' } }))
      .toBe("ws/a has this programme's ledger.");
    expect(programmeArmSentence('no-ledger', 'branch', 'ref', { context: { branch: 'ws/a' }, branchInView: true }))
      .toBe('This branch has the ledger now. Refresh to list it.');
    // A body with no branch (a malformed answer) does not print a question mark or a brace.
    expect(programmeArmSentence('no-ledger', 'branch', 'default')).toBe(DOCS_FAILURE_SENTENCE['no-ledger']);
  });

  it('row 7: the default branch carries the ledger now, said by the view that is asking', () => {
    expect(programmeArmSentence('no-ledger', 'default-carries', 'default'))
      .toBe('The default branch has this ledger now. Refresh to list it.');
    expect(programmeArmSentence('no-ledger', 'default-carries', 'ref')).toBe(DEFAULT_HAS);
  });

  it('row 8: a lookup that could not be measured says so, whichever word it ended in', () => {
    for (const why of ['cut', 'git-timeout', 'link-failed', 'unsupported']) {
      expect(programmeArmSentence('programme-unmeasured', why, 'default'), why).toBe(LOOKUP_SENTENCE);
    }
  });

  it('row 10: no ledger on the default branch and no branch has one, named by the programme', () => {
    expect(programmeArmSentence('no-ledger', 'none', 'default', { name: 'Slug a' }))
      .toBe('Slug a has no ledger on the default branch yet, and no branch has one.');
    expect(programmeArmSentence('no-ledger', 'none', 'default'))
      .toBe('This programme has no ledger on the default branch yet, and no branch has one.');
  });

  it('row 12: the store failed to read', () => {
    expect(programmeArmSentence('programme-unmeasured', 'facts', 'default'))
      .toBe('Could not check whether this programme lives in another project.');
  });

  it('rows 9 and 11 and the two refusals read the word\'s base sentence, filled from the answer', () => {
    expect(programmeArmSentence('programme-elsewhere', undefined, 'default', { context: { project: 'project-b' } }))
      .toBe('This programme lives in project-b.');
    expect(programmeArmSentence('no-such-programme', undefined, 'default', { context: { project: 'project-a' } }))
      .toBe('No programme by this name in project-a.');
    expect(programmeArmSentence('ledger-too-large', undefined, 'default', { context: { size: 3145728 } }))
      .toBe("This programme's ledger is larger than Docs reads for a list (3072 KiB). Open the ledger itself.");
    expect(programmeArmSentence('bad-programme', undefined, 'default')).toBe(DOCS_FAILURE_SENTENCE['bad-programme']);
  });

  it('row 2: the head line for a list whose programme this server has no record of', () => {
    expect(PROGRAMME_NO_RECORD_SENTENCE).toBe('This server has no record of this programme.');
  });

  it('a why the reader does not know reads the word\'s base sentence, never an arm of another word', () => {
    for (const why of [undefined, 'brand-new-why', '']) {
      expect(programmeArmSentence('no-ledger', why, 'default'), String(why)).toBe(DOCS_FAILURE_SENTENCE['no-ledger']);
      expect(programmeArmSentence('programme-unmeasured', why, 'default'), String(why))
        .toBe(DOCS_FAILURE_SENTENCE['programme-unmeasured']);
    }
    // A why that is one word's arm is not another's: `stat-pin` on no-ledger is unknown there.
    expect(programmeArmSentence('no-ledger', 'stat-pin', 'ref')).toBe(DOCS_FAILURE_SENTENCE['no-ledger']);
    expect(programmeArmSentence('programme-unmeasured', 'none', 'ref')).toBe(DOCS_FAILURE_SENTENCE['programme-unmeasured']);
  });

  it('every arm reads without a placeholder, a question mark or a brace left in it, with or without its fields', () => {
    const arms: [ProgrammeWord, string | undefined][] = [
      ['programme-unmeasured', 'stat-pin'], ['programme-unmeasured', 'facts'], ['programme-unmeasured', 'cut'],
      ['no-ledger', 'opens-none'], ['no-ledger', 'default-has'], ['no-ledger', 'branch'], ['no-ledger', 'default-carries'],
      ['no-ledger', 'none'], ['no-ledger', undefined], ['programme-elsewhere', undefined], ['no-such-programme', undefined],
      ['ledger-too-large', undefined], ['bad-programme', undefined], ['no-programme-route', undefined],
    ];
    for (const [word, why] of arms) {
      for (const view of ['default', 'ref'] as const) {
        for (const facts of [undefined, { name: 'Slug a', context: { reason: 'x', branch: 'ws/a', project: 'p', size: 9 } }]) {
          const text = programmeArmSentence(word, why, view, facts);
          expect(text, `${word}/${String(why)}/${view}`).not.toMatch(/[?{}]/);
          expect(text.length).toBeGreaterThanOrEqual(20);
        }
      }
    }
  });
});

describe('no-programme-route: a server with no programme route', () => {
  it('has its own sentence, and it is not any failure word\'s', () => {
    expect(PROGRAMME_NO_ROUTE_SENTENCE)
      .toBe("This console's server cannot list a programme's documents yet. Open the ledger itself.");
    expect(programmeArmSentence('no-programme-route', undefined, 'default')).toBe(PROGRAMME_NO_ROUTE_SENTENCE);
    expect(Object.values(DOCS_FAILURE_SENTENCE)).not.toContain(PROGRAMME_NO_ROUTE_SENTENCE);
    expect(Object.keys(DOCS_FAILURES)).not.toContain('no-programme-route');
  });

  it('a 404 not-found from a server that has no route resolves to no-programme-route, never to no-docs-route', async () => {
    const api = createApi((async () => new Response(JSON.stringify({ ok: false, error: 'not-found' }),
      { status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } })) as typeof fetch);
    const answer = await api.docs.programme('demo', 'slug-a', null);
    expect(answer.s).toBe('no-docs-route');
    if (answer.s === 'ok') return;
    const word: string = programmeWordOf(answer);
    expect(word).toBe('no-programme-route');
    expect(word).not.toBe('no-docs-route');
  });

  it('every other not-ok answer reads as the nearest word, as the where ask does', () => {
    const slots: [DocsNotOk, ProgrammeWord][] = [
      [{ s: 'failed', body: { ok: false, failure: 'no-such-programme' } }, 'no-such-programme'],
      [{ s: 'failed', body: { ok: false, failure: 'docs-busy' } }, 'docs-busy'],
      [{ s: 'auth' }, 'unauthenticated'],
      [{ s: 'unreachable' }, 'link-failed'],
      [{ s: 'unexpected-response', status: 502, contentType: 'text/html' }, 'malformed-answer'],
    ];
    for (const [slot, word] of slots) expect(programmeWordOf(slot), slot.s).toBe(word);
  });
});
