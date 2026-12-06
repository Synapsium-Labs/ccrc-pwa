// Desktop polish wave 239: the programme screen's key documents panel, its pure half (`ledgers/programmeDocsWords.ts`): the
// project it asks in, when an answer is asked again, and what the panel draws for each read. Pure: no loader, no DOM.
// Placeholders only: projects `project-a` and `project-b`, programme `prog-a`, sessions `lane-a-*`.
//
// Mutation table (each break alone, measured red; counts in the task note):
//   P1 `keyDocsProject` skips the coordinator's project: "else the coordinator session's project"
//   P2 `askAgainIn` asks again on any failure: "only programme-elsewhere is asked again"
//   P3 `askAgainIn` asks again with no project named: "an elsewhere that names no project is not asked again"
//   P4 `askAgainIn` asks again after the second answer: "never a third read"
//   P5 `docsPanelView` draws a list for an ok answer with empty keys under `heading`: "empty keys are the empty state"
//   P6 `docsPanelView` says unmeasured in none's words: "unmeasured and none are told apart"
//   P7 `docsPanelView` draws a failed read as the empty state: "a failed read is never drawn as empty"
//   P8 `docsPanelView` orders the groups by name, not by the helper's first entry: "groups in the helper's order"
//   P9 `docsPanelView` builds See all's address itself: "See all is the supplied address exactly"
//   P10 `documentsWords` says "1 documents": "the count words, singular included"
//   P11 `keyDocsCoordinator` takes the first run, not the newest: "is the claimant of the programme's newest run"
//   P12 `docRowFact` says nothing for `nowhere`: "says where only a branch has it, and that no branch has it"
//   P13 the failure sentence looked up by plain index, not own entry (fix round 1, A1): "a failure word that is also a built-in
//       property name"
import { describe, expect, it } from 'vitest';
import type { ProgrammeKeyDoc, ProgrammeKeyDocs } from '../../shared/docs';
import {
  DOCS_PANEL_TITLE, askAgainIn, docRowFact, docsPanelView, documentsWords, keyDocsCoordinator, keyDocsProject, type KeyDocsRead,
} from '../src/ledgers/programmeDocsWords';

type Ok = Extract<ProgrammeKeyDocs, { ok: true }>;

const doc = (over: Partial<ProgrammeKeyDoc> = {}): ProgrammeKeyDoc => ({
  section: 'specs', path: '2026-12-01-prog-a-design.md', group: 'Specs', title: 'prog a design', date: '2026-12-01',
  where: { word: 'default' }, href: '/docs/project-a/specs/2026-12-01-prog-a-design.md', ...over,
});
const ok = (over: Partial<Ok> = {}): KeyDocsRead => ({
  s: 'shown', view: { ok: true, keys: [doc()], count: 7, keyFrom: 'heading', seeAll: '/docs/project-a/programs/prog-a/', ...over },
});

describe('the project the panel asks in', () => {
  const SESSIONS = [{ id: 'lane-a-coord', project: 'project-b' }, { id: 'lane-a-other', project: 'project-c' }];
  it('is the home project when the screen knows it', () => {
    expect(keyDocsProject('project-a', 'lane-a-coord', SESSIONS)).toBe('project-a');
  });
  it('else the coordinator session\'s project, from the sessions frame', () => {
    expect(keyDocsProject(null, 'lane-a-coord', SESSIONS)).toBe('project-b');
  });
  it('else none: no coordinator, or one the frame does not hold, or one with no project', () => {
    expect(keyDocsProject(null, null, SESSIONS)).toBeNull();
    expect(keyDocsProject(null, 'lane-a-gone', SESSIONS)).toBeNull();
    expect(keyDocsProject(null, 'lane-a-coord', [{ id: 'lane-a-coord', project: '' }])).toBeNull();
    expect(keyDocsProject('', 'lane-a-coord', SESSIONS)).toBe('project-b');
  });
});

describe('the programme\'s coordinator session', () => {
  const run = (id: number, program: string, claimedBy: string | null) => ({ id, program, claimedBy });
  it('is the claimant of the programme\'s newest run that names one', () => {
    expect(keyDocsCoordinator('prog-a', [run(1, 'prog-a', 'lane-a-old'), run(3, 'prog-a', null), run(2, 'prog-a', 'lane-a-new'), run(4, 'prog-b', 'lane-a-b')], 'lane-a-row'))
      .toBe('lane-a-new');
  });
  it('else the programmes row\'s claimant, else none', () => {
    expect(keyDocsCoordinator('prog-a', [run(4, 'prog-b', 'lane-a-b')], 'lane-a-row')).toBe('lane-a-row');
    expect(keyDocsCoordinator('prog-a', [], null)).toBeNull();
    expect(keyDocsCoordinator('prog-a', [], '')).toBeNull();
  });
});

describe('when an answer is asked again', () => {
  it('only programme-elsewhere is asked again, in the project it names', () => {
    expect(askAgainIn({ failure: 'programme-elsewhere', project: 'project-b' }, 1)).toBe('project-b');
    expect(askAgainIn({ failure: 'no-ledger', project: 'project-b' }, 1)).toBeNull();
    expect(askAgainIn({ failure: 'programme-unmeasured' }, 1)).toBeNull();
  });
  it('an elsewhere that names no project is not asked again', () => {
    expect(askAgainIn({ failure: 'programme-elsewhere' }, 1)).toBeNull();
    expect(askAgainIn({ failure: 'programme-elsewhere', project: '' }, 1)).toBeNull();
    expect(askAgainIn({ failure: 'programme-elsewhere', project: 42 }, 1)).toBeNull();
  });
  it('never a third read: the second answer is shown whatever it is', () => {
    expect(askAgainIn({ failure: 'programme-elsewhere', project: 'project-c' }, 2)).toBeNull();
  });
});

describe('what the panel draws', () => {
  it('reading: the title, "reading", and a sentence', () => {
    const v = docsPanelView({ s: 'reading' });
    expect(v.title).toBe(DOCS_PANEL_TITLE);
    expect(v.count).toBe('reading');
    expect(v.body).toEqual({ kind: 'note', state: 'reading', sentence: 'Reading the programme\'s documents.' });
    expect(v.seeAll).toBeNull();
  });

  it('no project: no count, and a sentence that says why', () => {
    const v = docsPanelView({ s: 'no-project' });
    expect(v.count).toBeNull();
    expect(v.body).toEqual({
      kind: 'note', state: 'no-project', sentence: 'No run names this programme\'s project yet, so its documents cannot be listed.',
    });
  });

  it('with keys: the count, the groups in the helper\'s order, each group\'s rows in the helper\'s order, and See all', () => {
    const plan = doc({ section: 'plans', path: '2026-12-02-prog-a.md', group: 'Plans', title: 'prog a plan' });
    const spec2 = doc({ path: '2026-11-01-old.md', title: 'old spec' });
    const design = doc({ section: 'product-design', path: 'look.md', group: 'Design', title: 'look', date: null });
    const v = docsPanelView(ok({ keys: [plan, doc(), design, spec2], count: 12 }));
    expect(v.count).toBe('12 documents');
    expect(v.body.kind).toBe('list');
    if (v.body.kind !== 'list') return;
    expect(v.body.groups.map((g) => g.word)).toEqual(['Plans', 'Specs', 'Design']);
    expect(v.body.groups[1]!.docs.map((d) => d.title)).toEqual(['prog a design', 'old spec']);
    expect(v.seeAll).toEqual({ href: '/docs/project-a/programs/prog-a/', label: 'See all 12 documents' });
  });

  it('empty keys are the empty state, whatever keyFrom says, heading included', () => {
    for (const keyFrom of ['heading', 'fallback', 'none'] as const) {
      const v = docsPanelView(ok({ keys: [], keyFrom }));
      expect(v.body, keyFrom).toEqual({ kind: 'note', state: 'empty', sentence: 'No document is marked as key for this programme.' });
      expect(v.count, keyFrom).toBe('7 documents');
      expect(v.seeAll?.href, keyFrom).toBe('/docs/project-a/programs/prog-a/');
    }
  });

  it('unmeasured and none are told apart in words', () => {
    const none = docsPanelView(ok({ keys: [], keyFrom: 'none' }));
    const unmeasured = docsPanelView(ok({ keys: [], keyFrom: 'unmeasured' }));
    expect(unmeasured.body).toEqual({
      kind: 'note', state: 'unmeasured', sentence: 'The key documents could not be read just now. Refresh may find them.',
    });
    expect(unmeasured.body).not.toEqual(none.body);
  });

  it('a failed read is never drawn as empty: "not read", one sentence per word, no See all', () => {
    const cases: readonly (readonly [string, string])[] = [
      ['unauthenticated', 'Sign in to read this programme\'s documents.'],
      ['link-failed', 'The server could not be reached, so the documents are not shown.'],
      ['no-programme-route', 'This server cannot list a programme\'s documents yet.'],
      ['programme-elsewhere', 'This programme\'s documents are in another project, which could not be read.'],
      ['no-such-programme', 'The Docs reader has no record of this programme.'],
      ['no-ledger', 'This programme has no ledger to list its documents from.'],
      ['malformed-answer', 'The programme\'s documents could not be read just now.'],
      ['programme-unmeasured', 'The programme\'s documents could not be read just now.'],
    ];
    for (const [word, sentence] of cases) {
      const v = docsPanelView({ s: 'failed', word });
      expect(v.count, word).toBe('not read');
      expect(v.body, word).toEqual({ kind: 'note', state: 'failed', sentence, word });
      expect(v.seeAll, word).toBeNull();
    }
  });

  it('a failure word that is also a built-in property name says the general sentence, and never throws', () => {
    for (const word of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      const v = docsPanelView({ s: 'failed', word });
      expect(v.body, word).toEqual({ kind: 'note', state: 'failed', sentence: 'The programme\'s documents could not be read just now.', word });
    }
  });

  it('See all is the supplied address exactly, encoded or not', () => {
    const odd = '/docs/project%20a/programs/prog-a/';
    expect(docsPanelView(ok({ seeAll: odd })).seeAll?.href).toBe(odd);
  });

  it('the count words, singular included', () => {
    expect(documentsWords(0)).toBe('0 documents');
    expect(documentsWords(1)).toBe('1 document');
    expect(documentsWords(2)).toBe('2 documents');
    expect(docsPanelView(ok({ count: 1 })).seeAll?.label).toBe('See all 1 document');
  });
});

describe('a row\'s one fact', () => {
  it('says where only a branch has it, and that no branch has it; nothing for the other words', () => {
    expect(docRowFact({ word: 'branch', branch: 'ws/a' })).toBe('Only on branch ws/a');
    expect(docRowFact({ word: 'nowhere' })).toBe('Not on any branch');
    for (const where of [{ word: 'default' }, { word: 'unchecked' }, { word: 'default-carries' }, { word: 'list-ref' }] as const) {
      expect(docRowFact(where), where.word).toBeNull();
    }
    expect(docRowFact({ word: 'unmeasured', cause: 'link-failed' } as ProgrammeKeyDoc['where'])).toBeNull();
  });
});
