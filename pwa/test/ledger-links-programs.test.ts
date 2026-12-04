// An item that already links a ledger, as the console draws it today (programme documents build 1's review carry F3;
// spec 2026-12-03 section 3.2 and the item-link refusal of Task 1.6). A waiting item whose text links a programme ledger by a
// code-host link is drawn as plain text, and a bare ledger path is drawn as a link to the Docs reader's `programs` page, through
// `linkRuns` as it is: this build changes neither. The case lives in the pwa package because `linkRuns` reaches `docsLinks`,
// which reads a pwa dependency a server test run does not always hold. Placeholders only.
import { describe, expect, it } from 'vitest';
import { linkRuns } from '../src/ledgers/ledgerLinks';

const HOME = 'project-a';
const BARE = 'docs/superpowers/programs/programme-a.md';
const CODE_HOST = `https://github.com/org-a/repo-a/blob/main/${BARE}`;

describe('an item that already links a ledger is drawn as the console draws it today (F3)', () => {
  it('a code-host link to a ledger in item text is plain text: one text run and no link', () => {
    expect(linkRuns(`See ${CODE_HOST} for the ledger.`, HOME)).toEqual([{ kind: 'text', text: `See ${CODE_HOST} for the ledger.` }]);
  });

  it('a bare ledger path in item text is a link to the Docs reader page of the programs section', () => {
    expect(linkRuns(`See ${BARE} for the ledger.`, HOME)).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'link', text: BARE, href: '/docs/project-a/programs/programme-a.md', external: false },
      { kind: 'text', text: ' for the ledger.' },
    ]);
  });

  it('a bare ledger path with no home project stays text, as a spec path does', () => {
    expect(linkRuns(`See ${BARE}`, null)).toEqual([{ kind: 'text', text: `See ${BARE}` }]);
  });

  it('control: a code-host link to a spec is plain text too, so the ledger link is no special case', () => {
    const spec = 'https://github.com/org-a/repo-a/blob/main/docs/superpowers/specs/2026-01-01-topic-a-design.md';
    expect(linkRuns(spec, HOME)).toEqual([{ kind: 'text', text: spec }]);
  });

  it('control: a task note under the ledger directory is a Docs reader link by its bare path', () => {
    const note = 'docs/superpowers/programs/programme-a/note.md';
    expect(linkRuns(note, HOME)).toEqual([
      { kind: 'link', text: note, href: '/docs/project-a/programs/programme-a/note.md', external: false },
    ]);
  });
});
