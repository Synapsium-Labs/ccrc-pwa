// W96 build 2 (Task 2.7): the programme list's words (design 2026-12-03 section 4.3 and section 5.3), the sentences of the
// read's answers and the one resolution of a server with no programme route; each arm's sentence is pinned exactly as the
// design writes it. W98 build 3 (Tasks 3.1 and 3.2): the page decision (`programmePageOf`, section 4.2) and the rows' words,
// marks, lines, failure views, redirects and focus (sections 4.3, 5.2, 6.1, 6.3, 6.4), each pinned as the design writes it.
import { describe, expect, it } from 'vitest';
import {
  DOCS_FAILURES, type DocsEntry, type DocsPageLocation, type DocsProgrammeEntry, type DocsProgrammeOk,
} from '../../shared/docs';
import { createApi } from '../src/lib/api';
import { DOCS_FAILURE_SENTENCE } from '../src/docs/docsText';
import { SECTION_LABEL } from '../src/docs/docsTree';
import type { DocsNotOk } from '../src/docs/failures';
import {
  PROGRAMME_FOCUS_KEY, PROGRAMME_LIST_TEXT, PROGRAMME_NO_RECORD_SENTENCE, PROGRAMME_NO_ROUTE_SENTENCE, programmeArmSentence,
  programmeFailureView, programmeGroupHeading, programmeListFocus, programmeListLines, programmePageOf, programmeRedirect,
  programmeRowView, programmeWordOf, type ProgrammeWord,
} from '../src/docs/programmeList';
import { COMMIT_A, draftOf, entry, holder, pageAt, treeOk } from './docsFixtures';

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

// ---- W98 build 3, Task 3.1: the listing decides the page (design 4.2) ----

type PathPage = DocsPageLocation & { kind: 'path' };
const P = pageAt('/docs/demo/programs/slug-a/') as PathPage;
const R = pageAt('/docs/demo/programs/slug-a/?ref=ws/a') as PathPage;

const ledgerOf = (slug: string, over: Partial<DocsEntry> = {}): DocsEntry => entry('programs', `${slug}.md`, over);
const noteOf = (slug: string, name = 'notes.md', over: Partial<DocsEntry> = {}): DocsEntry =>
  entry('programs', `${slug}/${name}`, over);

describe('programmePageOf: the four rules of section 4.2, in order', () => {
  it('rule 0: any page that is not a one-segment directory page of programs is not a folder page', () => {
    const tree = treeOk({ entries: [ledgerOf('slug-a'), noteOf('slug-a')] });
    const urls = [
      '/docs/demo/programs/slug-a.md', // a leaf page
      '/docs/demo/programs/slug-a', // no trailing slash
      '/docs/demo/programs/slug-a/notes/', // deeper
      '/docs/demo/specs/slug-a/', // another section
      '/docs/demo/programs', // a section page
      '/docs/demo', // a project page
      '/docs',
    ];
    for (const url of urls) {
      expect(programmePageOf(pageAt(url), tree), url).toEqual({ kind: 'not-programme', why: 'not-a-folder-page' });
    }
  });

  it('rule 0: an outside folder page is not a folder page of a programme either', () => {
    const folderPage = { kind: 'folder-path', label: 'x', section: 'programs', path: 'slug-a', dirSlash: true } as unknown as DocsPageLocation;
    expect(programmePageOf(folderPage, treeOk({ entries: [ledgerOf('slug-a')] })))
      .toEqual({ kind: 'not-programme', why: 'not-a-folder-page' });
  });

  it('rule 1: the template is the ordinary directory page, even with a ledger listed', () => {
    const tree = treeOk({ entries: [ledgerOf('TEMPLATE'), noteOf('TEMPLATE')] });
    expect(programmePageOf(pageAt('/docs/demo/programs/TEMPLATE/'), tree)).toEqual({ kind: 'not-programme', why: 'template' });
  });

  it('rule 1: a segment that is not a programme slug is the ordinary directory page', () => {
    const tree = treeOk({ entries: [ledgerOf('a.b'), noteOf('a.b')] });
    expect(programmePageOf(pageAt('/docs/demo/programs/a.b/'), tree)).toEqual({ kind: 'not-programme', why: 'not-a-slug' });
  });

  it('rule 2: a listed ledger makes the programme list, named from the slug', () => {
    const tree = treeOk({ entries: [ledgerOf('slug-a')] });
    expect(programmePageOf(P, tree)).toEqual({ kind: 'programme', slug: 'slug-a', name: 'Slug a' });
  });

  it('rule 2 comes before rule 3: a ledger with notes beside it is the programme list', () => {
    const tree = treeOk({ entries: [ledgerOf('slug-a'), noteOf('slug-a')] });
    expect(programmePageOf(P, tree).kind).toBe('programme');
  });

  it('rule 3: notes under the folder and no ledger is the ordinary directory page (coordinator-advisor)', () => {
    const tree = treeOk({ entries: [noteOf('coordinator-advisor', 'w1-design.md'), noteOf('coordinator-advisor', 'w2.md')] });
    expect(programmePageOf(pageAt('/docs/demo/programs/coordinator-advisor/'), tree))
      .toEqual({ kind: 'not-programme', why: 'notes-no-ledger' });
  });

  it('rule 3 reads the folder\'s own files only: another slug\'s notes, and a longer slug\'s, do not count', () => {
    const tree = treeOk({ entries: [noteOf('slug-ab'), noteOf('other')] });
    expect(programmePageOf(P, tree).kind).toBe('programme');
  });

  it('rule 4: neither a ledger nor notes is the programme list (its read answers the row)', () => {
    expect(programmePageOf(P, treeOk({ entries: [entry('specs', 'a.md')] }))).toEqual({ kind: 'programme', slug: 'slug-a', name: 'Slug a' });
  });

  it('the ledger is looked up through entryView: a withheld draft the view does not list is not a ledger', () => {
    const gone = ledgerOf('slug-a', { committed: null, draft: draftOf('deleted') });
    const tree = treeOk({ entries: [gone, noteOf('slug-a')], drafts: holder(COMMIT_A, true) });
    // The raw entries hold the ledger; the ref view does not list it (a deleted draft with no committed side).
    expect(programmePageOf(R, tree)).toEqual({ kind: 'not-programme', why: 'notes-no-ledger' });
  });

  it('under ?ref= a deleted draft of a committed ledger is still listed, so the programme list stands', () => {
    const tree = treeOk({ entries: [ledgerOf('slug-a', { draft: draftOf('deleted') }), noteOf('slug-a')], drafts: holder() });
    expect(programmePageOf(R, tree).kind).toBe('programme');
  });

  it('the mode comes from the page\'s ref: a draft-only ledger is listed under ?ref= and not in the default view', () => {
    const draftOnly = ledgerOf('slug-a', { committed: null, draft: draftOf('added') });
    const tree = treeOk({ entries: [draftOnly, noteOf('slug-a')], drafts: holder() });
    expect(programmePageOf(R, tree).kind).toBe('programme');
    expect(programmePageOf(P, tree)).toEqual({ kind: 'not-programme', why: 'notes-no-ledger' });
  });

  it('notes the view does not list do not make a notes folder', () => {
    const tree = treeOk({
      entries: [noteOf('slug-a', 'n.md', { committed: null, draft: draftOf('deleted') })], drafts: holder(),
    });
    expect(programmePageOf(R, tree).kind).toBe('programme');
  });
});

// ---- W98 build 3, Task 3.2: the rows and marks (design 5.2, 6.1, 6.3, 6.4) ----

const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: '2026-12-03-docs-programme-documents-design.md', title: null, titleFrom: 'file', key: false, keyRank: null,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
const LEDGER_ENTRY = pe({ section: 'programs', path: 'slug-a.md', where: { word: 'default' } });

function ok(over: Partial<DocsProgrammeOk> = {}): DocsProgrammeOk {
  return {
    project: 'demo', slug: 'slug-a', facts: 'recorded',
    ledger: { path: 'slug-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'used',
    groups: [
      { group: 'Specs', entries: [pe({ key: true, keyRank: 1 }), pe({ path: '2026-12-02-b.md' })] },
      { group: 'Notes', entries: [LEDGER_ENTRY, pe({ section: 'programs', path: 'slug-a/n.md' })] },
    ],
    count: 4, listed: 4, bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  };
}

const SPEC_DEFAULT = '/docs/demo/specs/2026-12-03-docs-programme-documents-design.md';

describe('programmeRowView: the title, the date and the address (section 5.2)', () => {
  it('a file-titled row reads its file name as the tree does, with the date from the name', () => {
    const v = programmeRowView(pe(), P, 'default');
    expect(v).toMatchObject({
      kind: 'link', title: 'docs programme documents design', date: '2026-12-03', detail: '2026-12-03-docs-programme-documents-design.md',
    });
  });

  it('a link-titled row reads the link\'s text, and the date still comes from the file name', () => {
    const v = programmeRowView(pe({ title: 'Docs programme documents', titleFrom: 'link' }), P, 'default');
    expect(v).toMatchObject({ kind: 'link', title: 'Docs programme documents', date: '2026-12-03' });
  });

  it('a file name with no date has none, and a path in a folder reads its leaf name', () => {
    const v = programmeRowView(pe({ path: 'sub/dir/old-idea.md' }), P, 'default');
    expect(v).toMatchObject({ title: 'old idea', date: null, detail: 'sub/dir/old-idea.md' });
  });

  it('list-ref opens at the page\'s ref', () => {
    const v = programmeRowView(pe({ where: { word: 'list-ref' } }), R, 'ref');
    expect(v).toMatchObject({ kind: 'link', href: SPEC_DEFAULT + '?ref=ws/a' });
  });

  it('default, unchecked, default-carries and unmeasured open the default address, in either view', () => {
    const wheres = [
      { word: 'default' }, { word: 'unchecked' }, { word: 'default-carries' }, { word: 'unmeasured', cause: 'cut' },
    ] as const;
    for (const where of wheres) {
      for (const [page, view] of [[P, 'default'], [R, 'ref']] as const) {
        const v = programmeRowView(pe({ where }), page, view);
        expect(v, `${where.word}/${view}`).toMatchObject({ kind: 'link', href: SPEC_DEFAULT });
      }
    }
  });

  it('branch opens at ?ref=<branch>, in either view', () => {
    for (const [page, view] of [[P, 'default'], [R, 'ref']] as const) {
      const v = programmeRowView(pe({ where: { word: 'branch', branch: 'ws/b' }, onDefault: 'no' }), page, view);
      expect(v, view).toMatchObject({ kind: 'link', href: SPEC_DEFAULT + '?ref=ws/b' });
    }
  });

  it('nowhere is a switched-off row: no address, and the design\'s note', () => {
    const v = programmeRowView(pe({ where: { word: 'nowhere' }, onDefault: 'no' }), P, 'default');
    expect(v).toEqual({
      kind: 'off', title: 'docs programme documents design', date: '2026-12-03',
      detail: '2026-12-03-docs-programme-documents-design.md', note: 'Not on any branch of this repository.',
    });
    expect('href' in v).toBe(false);
  });
});

describe('programmeRowView: the marks of section 6.1, in order', () => {
  const marks = (e: Partial<DocsProgrammeEntry>, page: PathPage = P, view: 'default' | 'ref' = 'default'): readonly string[] => {
    const v = programmeRowView(pe(e), page, view);
    if (v.kind !== 'link') throw new Error('not a link row');
    return v.marks;
  };

  it('a plain row carries none, and a key row carries "Key"', () => {
    expect(marks({})).toEqual([]);
    expect(marks({ key: true, keyRank: 1 })).toEqual(['Key']);
  });

  it('"not on the default branch" marks onDefault no in any view, a list-ref row included', () => {
    expect(marks({ onDefault: 'no' })).toEqual(['not on the default branch']);
    expect(marks({ where: { word: 'list-ref' }, onDefault: 'no' }, R, 'ref')).toEqual(['not on the default branch']);
    expect(marks({ where: { word: 'list-ref' }, onDefault: 'yes' }, R, 'ref')).toEqual([]);
  });

  it('key leads, then the branch mark, then the default-branch mark, as the design\'s sketches draw them', () => {
    expect(marks({ key: true, keyRank: 1, onDefault: 'no', where: { word: 'branch', branch: 'ws/b' } }))
      .toEqual(['Key', 'on ws/b', 'not on the default branch']);
  });

  it('a branch row carries "on {branch}"', () => {
    expect(marks({ where: { word: 'branch', branch: 'ws/b' }, onDefault: 'no' }, R, 'ref'))
      .toEqual(['on ws/b', 'not on the default branch']);
  });

  it('a branch row whose branch is the ref in view says so, in place of "on {branch}"', () => {
    expect(marks({ where: { word: 'branch', branch: 'ws/a' }, onDefault: 'no' }, R, 'ref'))
      .toEqual(['on this branch now; Refresh to list it', 'not on the default branch']);
  });

  it('default-carries: refresh in the default view, a bare statement under a branch view', () => {
    expect(marks({ where: { word: 'default-carries' } }, P, 'default')).toEqual(['on the default branch; Refresh to list it']);
    expect(marks({ where: { word: 'default-carries' } }, R, 'ref')).toEqual(['on the default branch']);
  });

  it('unchecked adds no mark of its own', () => {
    expect(marks({ where: { word: 'unchecked' }, onDefault: 'yes' })).toEqual([]);
    expect(marks({ where: { word: 'unchecked' }, onDefault: 'no' })).toEqual(['not on the default branch']);
  });

  it('unmeasured under onDefault no is "other branches could not be checked"', () => {
    expect(marks({ where: { word: 'unmeasured', cause: 'git-timeout' }, onDefault: 'no' }))
      .toEqual(['not on the default branch', 'other branches could not be checked']);
  });

  it('unmeasured under onDefault unmeasured (a failed default listing) carries no row mark', () => {
    expect(marks({ where: { word: 'unmeasured', cause: 'git-timeout' }, onDefault: 'unmeasured' }, R, 'ref')).toEqual([]);
    expect(marks({ where: { word: 'list-ref' }, onDefault: 'unmeasured' }, R, 'ref')).toEqual([]);
  });
});

describe('programmeListLines: the count and the notes under it', () => {
  it('the count says documents and the key rows sent', () => {
    expect(programmeListLines(ok()).count).toBe('4 documents · 1 key');
  });

  it('a count of one says "1 document", by the tree\'s plural idiom', () => {
    const a = ok({ count: 1, listed: 1, groups: [{ group: 'Notes', entries: [LEDGER_ENTRY] }] });
    expect(programmeListLines(a).count).toBe('1 document · 0 key');
  });

  it('"at least" leads the count when the scan stopped at its cap', () => {
    expect(programmeListLines(ok({ bounded: { references: true, entries: false, lookups: 0 } })).count)
      .toBe('at least 4 documents · 1 key');
  });

  it('"Showing {listed} of {count}" follows it when entries were cut', () => {
    expect(programmeListLines(ok({ count: 600, listed: 500, bounded: { references: false, entries: true, lookups: 0 } })).count)
      .toBe('600 documents · 1 key · Showing 500 of 600');
  });

  it('both, when the scan was capped and the entries cut', () => {
    expect(programmeListLines(ok({ count: 5000, listed: 500, bounded: { references: true, entries: true, lookups: 0 } })).count)
      .toBe('at least 5000 documents · 1 key · Showing 500 of 5000');
  });

  it('a list with nothing to say has no notes', () => {
    expect(programmeListLines(ok()).notes).toEqual([]);
  });

  it('row 2: a server with no record of the programme (unrecorded or no store)', () => {
    for (const facts of ['unrecorded', 'unavailable'] as const) {
      expect(programmeListLines(ok({ facts })).notes, facts)
        .toEqual([{ text: 'This server has no record of this programme.', retry: false }]);
    }
    for (const facts of ['recorded', 'not-asked', 'unreadable'] as const) {
      expect(programmeListLines(ok({ facts })).notes, facts).toEqual([]);
    }
  });

  it('6.1: the default branch could not be read, from the ledger\'s or any row\'s onDefault', () => {
    const line = { text: 'The default branch could not be read, so rows are not compared with it.', retry: false };
    expect(programmeListLines(ok({ ledger: { ...ok().ledger, onDefault: 'unmeasured' } })).notes).toEqual([line]);
    const a = ok({ groups: [{ group: 'Specs', entries: [pe(), pe({ onDefault: 'unmeasured' })] }] });
    expect(programmeListLines(a).notes).toEqual([line]);
  });

  it('5.6: only the first 5,000 links and paths were read', () => {
    expect(programmeListLines(ok({ bounded: { references: true, entries: false, lookups: 0 } })).notes)
      .toEqual([{ text: 'Only the first 5,000 links and paths in the ledger were read.', retry: false }]);
  });

  it('6.3: a list with only the ledger says the ledger names no documents yet', () => {
    const a = ok({ count: 1, listed: 1, groups: [{ group: 'Notes', entries: [LEDGER_ENTRY] }] });
    expect(programmeListLines(a).notes).toEqual([{ text: 'The ledger names no documents yet.', retry: false }]);
    // One row that is not the ledger, and a count above one, say nothing of the kind.
    const other = ok({ count: 1, listed: 1, groups: [{ group: 'Specs', entries: [pe()] }] });
    expect(programmeListLines(other).notes).toEqual([]);
    expect(programmeListLines(ok({ count: 2 })).notes).toEqual([]);
  });

  it('6.3: key documents that could not be read carry Retry', () => {
    expect(programmeListLines(ok({ keyFrom: 'unmeasured' })).notes)
      .toEqual([{ text: 'The key documents could not be read. Retry to check again.', retry: true }]);
    expect(programmeListLines(ok({ keyFrom: 'none' })).notes).toEqual([]);
  });

  it('6.3: a pinned spec whose path Docs does not open', () => {
    expect(programmeListLines(ok({ pin: 'refused' })).notes)
      .toEqual([{ text: "This programme's pinned spec has a path Docs does not open.", retry: false }]);
  });

  it('every note at once reads in the design\'s order', () => {
    const a = ok({
      facts: 'unavailable', keyFrom: 'unmeasured', pin: 'refused', count: 1, listed: 1,
      ledger: { ...ok().ledger, onDefault: 'unmeasured' }, bounded: { references: true, entries: false, lookups: 0 },
      groups: [{ group: 'Notes', entries: [LEDGER_ENTRY] }],
    });
    expect(programmeListLines(a).notes.map((n) => n.text)).toEqual([
      'This server has no record of this programme.',
      'The default branch could not be read, so rows are not compared with it.',
      'Only the first 5,000 links and paths in the ledger were read.',
      'The ledger names no documents yet.',
      'The key documents could not be read. Retry to check again.',
      "This programme's pinned spec has a path Docs does not open.",
    ]);
  });
});

describe('programmeGroupHeading: the group word and its count', () => {
  it('reads the group word and how many rows it holds', () => {
    expect(programmeGroupHeading({ group: 'Specs', entries: [pe(), pe(), pe()] })).toBe('Specs 3');
    expect(programmeGroupHeading({ group: 'Notes', entries: [pe()] })).toBe('Notes 1');
  });
});

describe('PROGRAMME_LIST_TEXT: every word of the list, in one table', () => {
  it('holds the design\'s words exactly', () => {
    expect(PROGRAMME_LIST_TEXT.eyebrow).toBe('Programme');
    expect(PROGRAMME_LIST_TEXT.refresh).toBe('Refresh');
    expect(PROGRAMME_LIST_TEXT.marks.key).toBe('Key');
    expect(PROGRAMME_LIST_TEXT.marks.notOnDefault).toBe('not on the default branch');
    expect(PROGRAMME_LIST_TEXT.marks.onBranch).toBe('on {branch}');
    expect(PROGRAMME_LIST_TEXT.marks.onBranchNow).toBe('on this branch now; Refresh to list it');
    expect(PROGRAMME_LIST_TEXT.marks.defaultCarriesDefaultView).toBe('on the default branch; Refresh to list it');
    expect(PROGRAMME_LIST_TEXT.marks.defaultCarriesRefView).toBe('on the default branch');
    expect(PROGRAMME_LIST_TEXT.marks.otherBranchesUnchecked).toBe('other branches could not be checked');
    expect(PROGRAMME_LIST_TEXT.offNote).toBe('Not on any branch of this repository.');
  });
});

describe('programmeFailureView: each row of section 4.3, in both views', () => {
  const LEDGER_P = '/docs/demo/programs/slug-a.md';
  const LEDGER_R = '/docs/demo/programs/slug-a.md?ref=ws/a';
  const DEFAULT_HAS_S = "The default branch has this programme's ledger; this branch does not.";
  /** The ledger link's words: the ledger's own title, as the reader draws a file name. */
  const LEDGER_T = 'slug a';
  const ARM = { draw: 'arm' } as const;

  it('row 3: a stat pin links the ledger, at the view that asked', () => {
    const sentence = programmeArmSentence('programme-unmeasured', 'stat-pin', 'ref');
    expect(programmeFailureView('programme-unmeasured', 'stat-pin', 'ref', {}, R))
      .toEqual({ sentence, action: 'ledger-link', href: LEDGER_R, linkText: LEDGER_T, ...ARM });
    expect(programmeFailureView('programme-unmeasured', 'stat-pin', 'default', {}, P))
      .toEqual({ sentence, action: 'ledger-link', href: LEDGER_P, linkText: LEDGER_T, ...ARM });
  });

  it('row 4: a listed ledger that opens nothing has a sentence and no action', () => {
    expect(programmeFailureView('no-ledger', 'opens-none', 'ref', { context: { reason: 'symlink' } }, R)).toEqual({
      sentence: 'This branch lists the ledger, but it cannot be opened here (symlink).', action: null, href: null,
      linkText: null, ...ARM,
    });
  });

  it('row 5: the default branch has the ledger: a link to the default view, worded by the programme\'s name', () => {
    expect(programmeFailureView('no-ledger', 'default-has', 'ref', {}, R)).toEqual({
      sentence: DEFAULT_HAS_S, action: 'default-link', href: '/docs/demo/programs/slug-a/', linkText: 'Slug a', ...ARM,
    });
  });

  it('row 6: a branch other than the one in view, reached by a redirect, links the same address at that branch', () => {
    expect(programmeFailureView('no-ledger', 'branch', 'default', { context: { branch: 'ws/b' } }, P)).toEqual({
      sentence: "ws/b has this programme's ledger.", action: 'branch-link', href: '/docs/demo/programs/slug-a/?ref=ws/b',
      linkText: 'ws/b', ...ARM,
    });
    expect(programmeFailureView('no-ledger', 'branch', 'ref', { context: { branch: 'ws/b' } }, R)).toEqual({
      sentence: "ws/b has this programme's ledger.", action: 'branch-link', href: '/docs/demo/programs/slug-a/?ref=ws/b',
      linkText: 'ws/b', ...ARM,
    });
  });

  it('row 6: when the branch is the ref already in view, Refresh comes first, with no link to the same page', () => {
    expect(programmeFailureView('no-ledger', 'branch', 'ref', { context: { branch: 'ws/a' } }, R)).toEqual({
      sentence: 'This branch has the ledger now. Refresh to list it.', action: 'refresh', href: null, linkText: null, ...ARM,
    });
  });

  it('row 7: the default view refreshes; a branch view links the default view and has no Refresh', () => {
    expect(programmeFailureView('no-ledger', 'default-carries', 'default', {}, P)).toEqual({
      sentence: 'The default branch has this ledger now. Refresh to list it.', action: 'refresh', href: null,
      linkText: null, ...ARM,
    });
    expect(programmeFailureView('no-ledger', 'default-carries', 'ref', {}, R)).toEqual({
      sentence: DEFAULT_HAS_S, action: 'default-link', href: '/docs/demo/programs/slug-a/', linkText: 'Slug a', ...ARM,
    });
  });

  it('rows 8 and 12: a lookup or the store that could not be measured offers Retry', () => {
    for (const why of ['cut', 'git-timeout', 'facts']) {
      expect(programmeFailureView('programme-unmeasured', why, 'default', {}, P), why).toEqual({
        sentence: programmeArmSentence('programme-unmeasured', why, 'default'), action: 'retry', href: null,
        linkText: null, ...ARM,
      });
    }
  });

  it('row 9: a programme that lives in another project links that project\'s address, with no ref', () => {
    expect(programmeFailureView('programme-elsewhere', undefined, 'ref', { context: { project: 'project-b' } }, R)).toEqual({
      sentence: 'This programme lives in project-b.', action: 'project-link', href: '/docs/project-b/programs/slug-a/',
      linkText: 'project-b', ...ARM,
    });
  });

  it('row 10: no ledger anywhere is named by the programme, with no action', () => {
    expect(programmeFailureView('no-ledger', 'none', 'default', {}, P)).toEqual({
      sentence: 'Slug a has no ledger on the default branch yet, and no branch has one.', action: null, href: null,
      linkText: null, ...ARM,
    });
  });

  it('row 11: no such programme names the page\'s own project and links its programmes section, by its label', () => {
    expect(programmeFailureView('no-such-programme', undefined, 'default', {}, P)).toEqual({
      sentence: 'No programme by this name in demo.', action: 'programmes-link', href: '/docs/demo/programs',
      linkText: SECTION_LABEL.programs, ...ARM,
    });
  });

  it('5.3 and 5.6: a server with no programme route and a ledger too large link the ledger', () => {
    expect(programmeFailureView('no-programme-route', undefined, 'default', {}, P)).toEqual({
      sentence: PROGRAMME_NO_ROUTE_SENTENCE, action: 'ledger-link', href: LEDGER_P, linkText: LEDGER_T, ...ARM,
    });
    expect(programmeFailureView('ledger-too-large', undefined, 'ref', { context: { size: 3145728 } }, R)).toEqual({
      sentence: "This programme's ledger is larger than Docs reads for a list (3072 KiB). Open the ledger itself.",
      action: 'ledger-link', href: LEDGER_R, linkText: LEDGER_T, ...ARM,
    });
  });

  it('any other word reads its base sentence with no action of its own, and the ordinary failure view draws it', () => {
    expect(programmeFailureView('bad-programme', undefined, 'default', {}, P)).toEqual({
      sentence: DOCS_FAILURE_SENTENCE['bad-programme'], action: null, href: null, linkText: null, draw: 'docs',
    });
    expect(programmeFailureView('docs-busy', undefined, 'default', {}, P)).toMatchObject({ action: null, draw: 'docs' });
    expect(programmeFailureView('link-failed', undefined, 'ref', {}, R)).toMatchObject({ action: null, draw: 'docs' });
  });

  it('a branch that cannot be a link (not a bare ref) is named and not linked, in the arm\'s own words', () => {
    expect(programmeFailureView('no-ledger', 'branch', 'default', { context: { branch: 'refs/tags/v1' } }, P)).toEqual({
      sentence: "refs/tags/v1 has this programme's ledger.", action: null, href: null, linkText: null, ...ARM,
    });
  });
});

describe('programmeRedirect: rows 6 and 9 redirect once, and a page reached by a redirect answers in place', () => {
  it('row 6: a branch other than the ref in view redirects to the same address at that branch, with wave 88\'s note', () => {
    expect(programmeRedirect('no-ledger', 'branch', { branch: 'ws/b' }, P, false))
      .toEqual({ href: '/docs/demo/programs/slug-a/?ref=ws/b', note: 'not-on-default' });
    expect(programmeRedirect('no-ledger', 'branch', { branch: 'ws/b' }, R, false))
      .toEqual({ href: '/docs/demo/programs/slug-a/?ref=ws/b', note: 'not-on-default' });
  });

  it('row 6: the branch already in view is no redirect (the Refresh arm answers)', () => {
    expect(programmeRedirect('no-ledger', 'branch', { branch: 'ws/a' }, R, false)).toBeNull();
  });

  it('row 9: another project redirects to its address with the ref dropped', () => {
    expect(programmeRedirect('programme-elsewhere', undefined, { project: 'project-b' }, R, false))
      .toEqual({ href: '/docs/project-b/programs/slug-a/', note: 'elsewhere' });
    expect(programmeRedirect('programme-elsewhere', undefined, { project: 'project-b' }, P, false))
      .toEqual({ href: '/docs/project-b/programs/slug-a/', note: 'elsewhere' });
  });

  it('a page reached by a redirect never redirects again', () => {
    expect(programmeRedirect('no-ledger', 'branch', { branch: 'ws/b' }, P, true)).toBeNull();
    expect(programmeRedirect('programme-elsewhere', undefined, { project: 'project-b' }, P, true)).toBeNull();
  });

  it('every other row is no redirect', () => {
    const rows: [ProgrammeWord, string | undefined][] = [
      ['no-ledger', 'opens-none'], ['no-ledger', 'default-has'], ['no-ledger', 'default-carries'], ['no-ledger', 'none'],
      ['programme-unmeasured', 'stat-pin'], ['programme-unmeasured', 'cut'], ['programme-unmeasured', 'facts'],
      ['no-such-programme', undefined], ['no-programme-route', undefined], ['ledger-too-large', undefined],
    ];
    for (const [word, why] of rows) {
      expect(programmeRedirect(word, why, { branch: 'ws/b', project: 'project-b' }, P, false), `${word}/${String(why)}`).toBeNull();
    }
  });

  it('a redirect the page cannot address is none: no branch, a name that is not a bare ref, the page\'s own project', () => {
    expect(programmeRedirect('no-ledger', 'branch', {}, P, false)).toBeNull();
    expect(programmeRedirect('no-ledger', 'branch', { branch: 'refs/tags/v1' }, P, false)).toBeNull();
    expect(programmeRedirect('programme-elsewhere', undefined, {}, P, false)).toBeNull();
    expect(programmeRedirect('programme-elsewhere', undefined, { project: 'demo' }, P, false)).toBeNull();
  });
});

describe('programmeListFocus: where focus goes when the list is returned to (section 6.4)', () => {
  const rows = ['/docs/demo/specs/a.md', '/docs/demo/specs/b.md'];

  it('no record is none', () => {
    for (const surface of ['page', 'drawer'] as const) {
      for (const record of [undefined, null, 3, {}, ['/docs/demo/specs/a.md']]) {
        expect(programmeListFocus(record, rows, surface), `${surface}/${String(record)}`).toEqual({ kind: 'none' });
      }
    }
  });

  it('on the page a record focuses the heading, never the row', () => {
    expect(programmeListFocus(rows[0], rows, 'page')).toEqual({ kind: 'heading' });
  });

  it('in the drawer the recorded row is focused when the list still holds it, else the heading', () => {
    expect(programmeListFocus(rows[1], rows, 'drawer')).toEqual({ kind: 'row', href: rows[1] });
    expect(programmeListFocus('/docs/demo/specs/gone.md', rows, 'drawer')).toEqual({ kind: 'heading' });
  });

  it('the record has a key of its own', () => {
    expect(PROGRAMME_FOCUS_KEY).toMatch(/^[A-Za-z]+$/);
  });
});
