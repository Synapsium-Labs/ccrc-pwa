// W101 build 4 (Task 4.1): what the programme card receives (design 2026-12-03 section 7), and the two rules of one entry that the
// reader's list and the card's helper both ask (`programmeEntryOpensAt`, `programmeEntryTitle`, moved to `shared/docs.ts` from
// `pwa/src/docs/programmeList.ts`, whose own cases pin the list's use of them unedited). Pure: no loader, no DOM. Placeholders
// only: project `project-a`, programme `programme-a`, branches `ws/a`.
//
// Mutation table (each break, alone; the counts are recorded in the build's note):
//   W101-M3 `programmeEntryOpensAt` opens a `nowhere` entry at the default address: "nowhere opens nothing" and the helper's
//           "a nowhere entry has no address"
//   W101-M4 `programmeEntryOpensAt` takes any branch as a link, addressable or not: "a branch name that cannot be a link"
//   W101-M5 `programmeEntryTitle` reads the file-name title whatever `titleFrom` says: "a link's text"
//   W101-M6 `programmeKeyDocs` keeps the groups' order and skips the sort by `keyRank`: "every key entry, in keyRank order"
//   W101-M7 `programmeKeyDocs` takes every entry, key or not: "a ledger or a task note is never key" and the keyFrom cases
//   W101-M8 `programmeKeyDocs` makes an empty success of a failure: "a failure word comes back whole"
//   W101-M9 `programmeKeyDocs` writes See all with no trailing slash: "See all is the programme's folder page"
//   W126-M3 `programmeEntryOpensAt` opens a branch that cannot be a link at the view's ref: "under ?ref=, a branch opens at its own
//           branch" (the only red over this file and the list's two)
import { describe, expect, it } from 'vitest';
import {
  DOC_SECTION_SLUGS, DOC_SECTION_WORDS, parseDocsPage, programmeEntryOpensAt, programmeEntryTitle, programmeKeyDocs,
  type DocSectionSlug, type DocsFailureBody, type DocsProgrammeEntry, type DocsProgrammeOk, type DocsProgrammeResponse,
  type DocsProgrammeWhere,
} from '../../shared/docs';

const COMMIT = 'a'.repeat(40);

const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: '2026-12-03-programme-a-design.md', title: null, titleFrom: 'file', key: false, keyRank: null,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
const key = (rank: number, over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => pe({ key: true, keyRank: rank, ...over });
const LEDGER = pe({ section: 'programs', path: 'programme-a.md' });
const NOTE = pe({ section: 'programs', path: 'programme-a/w1-build-1.md' });

/** The groups of `entries`, each under its section's list group word, in the table's group rank, empty groups left out. */
function grouped(entries: readonly DocsProgrammeEntry[]): DocsProgrammeOk['groups'] {
  return [...DOC_SECTION_SLUGS]
    .sort((a, b) => DOC_SECTION_WORDS[a].groupRank - DOC_SECTION_WORDS[b].groupRank)
    .map((s) => ({ group: DOC_SECTION_WORDS[s].listGroup, entries: entries.filter((e) => e.section === s) }))
    .filter((g) => g.entries.length > 0);
}

function answer(entries: readonly DocsProgrammeEntry[], over: Partial<DocsProgrammeOk> = {}): DocsProgrammeResponse {
  const programme: DocsProgrammeOk = {
    project: 'project-a', slug: 'programme-a', facts: 'not-asked',
    ledger: { path: 'programme-a.md', served: 'refs/remotes/origin/main', commit: COMMIT, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'not-needed', groups: grouped(entries), count: entries.length, listed: entries.length,
    bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  };
  return { ok: true, programme, cacheAgeMs: null };
}

/** The helper's ok arm, or a failed case. */
function okOf(a: DocsProgrammeResponse | DocsFailureBody) {
  const got = programmeKeyDocs(a);
  if (!got.ok) throw new Error('expected the ok arm');
  return got;
}

describe('programmeEntryOpensAt: where an entry opens, by its where word', () => {
  const VIEW = { kind: 'bare', name: 'ws/a' } as const;
  const opens = (where: DocsProgrammeWhere, view: typeof VIEW | null) => programmeEntryOpensAt(where, view);

  it('list-ref opens at the view\'s own ref, and the default view\'s is the default address', () => {
    expect(opens({ word: 'list-ref' }, VIEW)).toEqual({ opens: true, ref: VIEW });
    expect(opens({ word: 'list-ref' }, null)).toEqual({ opens: true, ref: null });
  });

  it('default, unchecked, default-carries and unmeasured open the default address in either view', () => {
    const words: DocsProgrammeWhere[] = [
      { word: 'default' }, { word: 'unchecked' }, { word: 'default-carries' }, { word: 'unmeasured', cause: 'cut' },
    ];
    for (const w of words) {
      expect(opens(w, VIEW)).toEqual({ opens: true, ref: null });
      expect(opens(w, null)).toEqual({ opens: true, ref: null });
    }
  });

  it('a branch opens at that branch', () => {
    expect(opens({ word: 'branch', branch: 'ws/b' }, null)).toEqual({ opens: true, ref: { kind: 'bare', name: 'ws/b' } });
  });

  it('a branch name that cannot be a link opens the default address, where the fallback decides at open', () => {
    expect(opens({ word: 'branch', branch: 'refs/heads/ws/b' }, null)).toEqual({ opens: true, ref: null });
  });

  // Wave 126 (review 5051 F6): the branch word in both views. Under `?ref=` an addressable branch opens at its own branch, never at
  // the view's ref, and one that cannot be a link opens the default address, never the view's ref either.
  it('under ?ref=, a branch opens at its own branch, and one that cannot be a link at the default address', () => {
    expect(opens({ word: 'branch', branch: 'ws/b' }, VIEW)).toEqual({ opens: true, ref: { kind: 'bare', name: 'ws/b' } });
    expect(opens({ word: 'branch', branch: 'refs/heads/ws/b' }, VIEW)).toEqual({ opens: true, ref: null });
  });

  it('nowhere opens nothing, an arm of its own, never the default address', () => {
    expect(opens({ word: 'nowhere' }, null)).toEqual({ opens: false });
    expect(opens({ word: 'nowhere' }, VIEW)).toEqual({ opens: false });
  });
});

describe('programmeEntryTitle: the words an entry reads as', () => {
  it('a link\'s text, with the file name\'s date label beside it', () => {
    expect(programmeEntryTitle(pe({ title: 'The design', titleFrom: 'link' }))).toEqual({ title: 'The design', date: '2026-12-03' });
  });

  it('with no link text, the file-name title of the leaf name, even below a folder', () => {
    expect(programmeEntryTitle(pe({ section: 'programs', path: 'programme-a/w1-build-1.md' })))
      .toEqual({ title: 'w1 build 1', date: null });
    expect(programmeEntryTitle(pe())).toEqual({ title: 'programme a design', date: '2026-12-03' });
  });

  it('a link-titled entry the read sent no text for reads the file-name title', () => {
    expect(programmeEntryTitle(pe({ titleFrom: 'link', title: null }))).toEqual({ title: 'programme a design', date: '2026-12-03' });
  });
});

describe('programmeKeyDocs: what the card receives (design 7)', () => {
  it('every key entry, in keyRank order across the groups, none left out and no count taken', () => {
    const entries = [
      key(3, { path: '2026-12-01-c.md' }), key(1, { section: 'plans', path: '2026-12-02-a.md' }),
      ...Array.from({ length: 12 }, (_, i) => key(10 + i, { section: 'vision', path: `v${String(i).padStart(2, '0')}.md` })),
      key(2, { section: 'product-design', path: 'b.md' }), pe({ path: '2026-11-01-not-key.md' }),
    ];
    const got = okOf(answer(entries));
    expect(got.keys.map((k) => k.path)).toEqual([
      '2026-12-02-a.md', 'b.md', '2026-12-01-c.md', ...Array.from({ length: 12 }, (_, i) => `v${String(i).padStart(2, '0')}.md`),
    ]);
  });

  it('a ledger or a task note is never key: the read marks neither, and the helper takes only what it marked', () => {
    const got = okOf(answer([key(1), LEDGER, NOTE]));
    expect(got.keys.map((k) => [k.section, k.path])).toEqual([['specs', '2026-12-03-programme-a-design.md']]);
    expect(got.keys.some((k) => k.group === DOC_SECTION_WORDS.programs.listGroup)).toBe(false);
  });

  it('each key entry carries its section\'s group word, from the one table, for each of the six', () => {
    const six = DOC_SECTION_SLUGS.filter((s): s is Exclude<DocSectionSlug, 'programs'> => s !== 'programs');
    const got = okOf(answer(six.map((s, i) => key(i + 1, { section: s, path: `doc-${s}.md` }))));
    expect(got.keys.map((k) => [k.section, k.group])).toEqual(six.map((s) => [s, DOC_SECTION_WORDS[s].listGroup]));
    expect(new Set(got.keys.map((k) => k.group))).toEqual(new Set(['Specs', 'Plans', 'Design', 'Conventions', 'Vision', 'Promise']));
  });

  it('each key entry carries its title, its date, its where word as the read sent it, and its address by the one builder', () => {
    const branch = { word: 'branch', branch: 'ws/a' } as const;
    const got = okOf(answer([
      key(1, { title: 'The design', titleFrom: 'link' }),
      key(2, { section: 'plans', path: '2026-12-04-programme-a.md', where: branch, onDefault: 'no' }),
    ]));
    const [design, plan] = got.keys;
    expect(design).toEqual({
      section: 'specs', path: '2026-12-03-programme-a-design.md', group: 'Specs', title: 'The design', date: '2026-12-03',
      where: { word: 'default' }, href: '/docs/project-a/specs/2026-12-03-programme-a-design.md',
    });
    expect(plan!.where).toBe(branch);
    expect(plan).toMatchObject({ title: 'programme a', date: '2026-12-04', href: '/docs/project-a/plans/2026-12-04-programme-a.md?ref=ws/a' });
  });

  it('a nowhere entry has no address, and keeps its place among the keys', () => {
    const got = okOf(answer([key(1, { where: { word: 'nowhere' }, onDefault: 'no' }), key(2, { path: 'x.md' })]));
    expect(got.keys.map((k) => [k.path, k.href])).toEqual([
      ['2026-12-03-programme-a-design.md', null], ['x.md', '/docs/project-a/specs/x.md'],
    ]);
  });

  it('the answer\'s count and keyFrom ride beside the keys, as the read sent them', () => {
    const got = okOf(answer([key(1), LEDGER], { count: 314, listed: 2, keyFrom: 'fallback' }));
    expect([got.count, got.keyFrom]).toEqual([314, 'fallback']);
  });

  it('keyFrom none: no key, and the word kept, so the card draws its own empty state', () => {
    const got = okOf(answer([pe(), LEDGER], { keyFrom: 'none' }));
    expect([got.keys, got.keyFrom, got.count]).toEqual([[], 'none', 2]);
  });

  // Wave 126 (review 5051 F2): a key heading that names no document the list keeps answers ok with no key under `heading`, so the
  // card's empty state reads the empty keys, never the word.
  it('keyFrom heading with no key: an ok arm with empty keys, the word kept', () => {
    const got = okOf(answer([pe(), LEDGER], { keyFrom: 'heading' }));
    expect([got.keys, got.keyFrom, got.count]).toEqual([[], 'heading', 2]);
  });

  it('keyFrom unmeasured: no key, and the word kept apart from none', () => {
    const got = okOf(answer([pe(), LEDGER], { keyFrom: 'unmeasured', facts: 'unreadable', pin: 'unmeasured' }));
    expect([got.keys, got.keyFrom]).toEqual([[], 'unmeasured']);
  });

  it('a failure word comes back whole as its own arm, never as an empty success', () => {
    const elsewhere: DocsFailureBody = { ok: false, failure: 'programme-elsewhere', project: 'project-b' };
    const got = programmeKeyDocs(elsewhere);
    expect(got).toEqual({ ok: false, failure: elsewhere });
    if (got.ok) throw new Error('a failure read as a success');
    expect(got.failure).toBe(elsewhere);
    expect('keys' in got).toBe(false);
    const busy: DocsFailureBody = { ok: false, failure: 'docs-busy', retryAfterMs: 500 };
    expect(programmeKeyDocs(busy)).toEqual({ ok: false, failure: busy });
  });

  it('See all is the programme\'s folder page at the default view, built by the one builder', () => {
    const got = okOf(answer([key(1)]));
    expect(got.seeAll).toBe('/docs/project-a/programs/programme-a/');
    const parsed = parseDocsPage(got.seeAll, '');
    expect(parsed.ok && parsed.loc).toMatchObject({ kind: 'path', section: 'programs', path: 'programme-a', dirSlash: true, ref: null });
  });

  it('See all and every address encode a project and a slug that need it', () => {
    const got = okOf(answer([key(1, { path: 'a b#1.md' })], { project: 'project a#1', slug: 'programme a?' }));
    expect(got.seeAll).toBe('/docs/project%20a%231/programs/programme%20a%3F/');
    expect(got.keys[0]!.href).toBe('/docs/project%20a%231/specs/a%20b%231.md');
  });
});
