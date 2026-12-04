// The programme read's set decision and its first-match order (programme documents design 2026-12-03 sections 1.3, 4.3,
// 5.1, 5.2, 5.4 and 5.6; plan Task 2.4). Every case is a value in and a value out: no I/O, no clock, no ccd. The listings
// are real `DocsTreeOk` answers (`treeOk`), so the draft rule under test is `entryView`'s own, and the scanner's output type
// is assigned to the decision's input to hold the two together.
import { describe, it, expect } from 'vitest';
import {
  DOCS_PROGRAMME_LEDGER_MAX_BYTES, DOCS_PROGRAMME_MAX_ENTRIES, DOCS_PROGRAMME_MAX_KEY, DOCS_PROGRAMME_MAX_LOOKUPS,
  DOCS_PROGRAMME_WHERE_WORDS, DOC_SECTIONS, DOC_SECTION_WORDS,
  type DocSectionSlug, type DocsEntry, type DocsFailure, type DocsProgrammeFactsAnswer, type DocsWhereOk, type DraftsFacts,
  type EntryMode,
} from '../../shared/docs.js';
import { PROGRAMME_TEMPLATE_SLUG } from '../../shared/ledgers.js';
import type { LedgerScan } from '../src/docs/ledgerScan.js';
import {
  ledgerReference, programmeAnswer, programmeDocSet, programmeLedgerStep, programmeLookupFind, programmeLookups,
  PROGRAMME_SCAN_OPTIONS, programmeLedgerPlace, programmeNeedsFacts, programmeNoLedgerAnswer, programmePin,
  programmeSlugGate, programmeSlugOk,
  type LedgerRefInput, type ProgrammeDefaultListing, type ProgrammeLookup, type ProgrammeScanInput, type ProgrammeSetInput,
  type ProgrammeStepView,
} from '../src/docs/programmeSet.js';
import { FIXTURE_COMMIT, FIXTURE_SERVED, treeOk } from './docsRouteHelpers.js';

const SLUG = 'slug-a';
const LEDGER = `${SLUG}.md`;
const BLOB = 'b'.repeat(40);
const FP = 'c'.repeat(64);

// ---- Fixtures: listings, drafts, references ----

const row = (section: DocSectionSlug, path: string, size: number | null = 100,
  kind: 'file' | 'exec' | 'symlink' | 'submodule' = 'file'): DocsEntry =>
  ({ section, path, committed: { kind, blob: BLOB, size }, draft: null });

const draftRow = (section: DocSectionSlug, path: string, committed: boolean, draft: Partial<NonNullable<DocsEntry['draft']>>): DocsEntry => ({
  section, path,
  committed: committed ? { kind: 'file', blob: BLOB, size: 100 } : null,
  draft: { state: 'modified', kind: 'file', size: 50, fp: FP, trust: 'hash', ...draft },
});

const NO_DRAFTS: DraftsFacts = treeOk().drafts;
const HOLDER: DraftsFacts = {
  state: 'holder', branch: 'ws/branch-a', worktree: { path: '/tmp/example', head: FIXTURE_COMMIT, class: 'workspace' },
  baseEqual: true, base: null, caveats: [], opaque: [],
};

/** A listing as the real tree answer carries it, read the way the route reads it. */
const viewOf = (entries: DocsEntry[], mode: EntryMode = 'default', drafts: DraftsFacts = NO_DRAFTS) => {
  const tree = treeOk({ entries, drafts });
  return { entries: tree.entries, drafts: tree.drafts, mode };
};
const stepViewOf = (entries: DocsEntry[], mode: EntryMode = 'default', drafts: DraftsFacts = NO_DRAFTS): ProgrammeStepView =>
  ({ ok: true, ...viewOf(entries, mode, drafts), commit: FIXTURE_COMMIT, served: FIXTURE_SERVED });

const spec = (n: string) => `docs/superpowers/specs/${n}`;
const plan = (n: string) => `docs/superpowers/plans/${n}`;
const refLink = (target: string, text = '', key = false): ProgrammeScanInput['refs'][number] => ({ form: 'link', target, text, key });
const refSpan = (repoPath: string, key = false): ProgrammeScanInput['refs'][number] =>
  ({ form: 'span', target: `../../../${repoPath}`, key });
const scanOf = (refs: ProgrammeScanInput['refs'], over: Partial<ProgrammeScanInput> = {}): ProgrammeScanInput =>
  ({ refs, keyHeading: false, capped: false, ...over });

const LEDGER_ROW = row('programs', LEDGER);
/** The default view's listing: the ledger, two task notes, one non-document, another programme's ledger and a prefix trap. */
const BASE_ENTRIES: DocsEntry[] = [
  LEDGER_ROW, row('programs', `${SLUG}/n2.html`), row('programs', `${SLUG}/n1.md`), row('programs', `${SLUG}/shot.png`),
  row('programs', 'slug-b.md'), row('programs', `${SLUG}-more/x.md`),
];

const input = (over: Partial<ProgrammeSetInput> = {}): ProgrammeSetInput => {
  const view = over.view ?? viewOf(BASE_ENTRIES);
  return {
    slug: SLUG, refs: scanOf([]), view, defaultListing: view.mode === 'default' ? view.entries : [], pin: 'none', ...over,
  };
};

const keyOf = (e: { section: string; path: string }): string => `${e.section}/${e.path}`;
const find = (set: ReturnType<typeof programmeDocSet>, section: string, path: string) =>
  set.entries.find((e) => e.section === section && e.path === path);

// ---- ledgerReference: §5.4's span test and the one resolver ----

describe('ledgerReference: the one reference function (design 5.4, N15, N20)', () => {
  it('a span that is a whole path resolves, with no text', () => {
    expect(ledgerReference(SLUG, refSpan(spec('a.md')))).toEqual({ ok: true, section: 'specs', path: 'a.md', text: null });
  });
  it('a link resolves from the ledger\'s own folder and carries its text', () => {
    expect(ledgerReference(SLUG, refLink('../specs/a.md', 'The spec'))).toEqual({ ok: true, section: 'specs', path: 'a.md', text: 'The spec' });
  });
  it('a link with an empty text has no text of its own', () => {
    expect(ledgerReference(SLUG, refLink('../specs/a.md', ''))).toEqual({ ok: true, section: 'specs', path: 'a.md', text: null });
  });
  it('the fragment is dropped', () => {
    expect(ledgerReference(SLUG, refLink('../specs/a.md#section', 't'))).toEqual({ ok: true, section: 'specs', path: 'a.md', text: 't' });
  });
  it('N15: a link into the programmes folder is not counted and not dropped, whatever it names', () => {
    expect(ledgerReference(SLUG, refLink('slug-b.md', 'another programme'))).toBeNull();
    expect(ledgerReference(SLUG, refLink(`${SLUG}/n1.md`, 'a note'))).toBeNull();
    expect(ledgerReference(SLUG, refSpan('docs/superpowers/programs/slug-b.md'))).toBeNull();
  });
  it('a path inside the repository and outside the six sections is not counted', () => {
    expect(ledgerReference(SLUG, refLink('../../../README.md', 'root'))).toBeNull();
    expect(ledgerReference(SLUG, refSpan('src/docs/a.md'))).toBeNull();
  });
  it('an external link, a fragment-only link and a mail link are not counted', () => {
    expect(ledgerReference(SLUG, refLink('https://example.com/a.md', 'x'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('#top', 'x'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('mailto:a@example.com', 'x'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('//example.com/a.md', 'x'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('/docs/a.md', 'x'))).toBeNull();
  });
  it('a document is Markdown or HTML in any case: x.MD and y.htm count, as a link and as a span', () => {
    expect(ledgerReference(SLUG, refLink('../specs/x.MD', 't'))).toMatchObject({ ok: true, path: 'x.MD' });
    expect(ledgerReference(SLUG, refLink('../specs/y.htm', 't'))).toMatchObject({ ok: true, path: 'y.htm' });
    expect(ledgerReference(SLUG, refSpan(spec('x.MD')))).toMatchObject({ ok: true, path: 'x.MD' });
    expect(ledgerReference(SLUG, refSpan(spec('y.htm')))).toMatchObject({ ok: true, path: 'y.htm' });
  });
  it('a file that is not a document is not counted', () => {
    expect(ledgerReference(SLUG, refLink('../specs/a.png', 't'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('../specs/a', 't'))).toBeNull();
    expect(ledgerReference(SLUG, refSpan(spec('a.txt')))).toBeNull();
  });
  it('a `%20` in a span names a file called `a%20b.md` (the scanner encodes its percent sign)', () => {
    expect(ledgerReference(SLUG, refSpan('docs/superpowers/specs/a%2520b.md')))
      .toEqual({ ok: true, section: 'specs', path: 'a%20b.md', text: null });
  });
  it('a `..` that climbs above the root is not counted, and one that stays inside resolves', () => {
    expect(ledgerReference(SLUG, refLink('../../../../x.md', 't'))).toBeNull();
    expect(ledgerReference(SLUG, refLink('../plans/../specs/a.md', 't'))).toMatchObject({ ok: true, section: 'specs', path: 'a.md' });
  });
  it('a leading `-` in a name resolves and is dropped with its word', () => {
    expect(ledgerReference(SLUG, refLink('../specs/-a.md', 't'))).toEqual({ ok: false, dropped: 'bad-path' });
    expect(ledgerReference(SLUG, refSpan(spec('-a.md')))).toEqual({ ok: false, dropped: 'bad-path' });
  });
  it('a dash after the first segment is no refusal (the gate asks the path\'s first character)', () => {
    expect(ledgerReference(SLUG, refLink('../specs/d/-a.md', 't'))).toMatchObject({ ok: true, path: 'd/-a.md' });
  });
  it('a hostile slug never throws: it answers null or a dropped word', () => {
    for (const slug of ['-x', '', 'a/b', '..', '.', 'a b', '\u0000', '-', 'x'.repeat(5000)]) {
      expect(() => ledgerReference(slug, refLink('../specs/a.md', 't'))).not.toThrow();
      expect(() => ledgerReference(slug, refSpan(spec('a.md')))).not.toThrow();
    }
    expect(ledgerReference('a/b', refLink('../specs/a.md', 't'))).toBeNull();
  });
  it('the template\'s name never throws and resolves as any slug does', () => {
    expect(ledgerReference(PROGRAMME_TEMPLATE_SLUG, refLink('../specs/a.md', 't'))).toMatchObject({ ok: true, path: 'a.md' });
  });
  it('the scanner\'s own output type is the decision\'s input type', () => {
    const scan: LedgerScan = { refs: [{ form: 'link', target: '../specs/a.md', text: 't', key: false }], keyHeading: false, capped: false, steps: 1 };
    const as: ProgrammeScanInput = scan;
    const one: LedgerRefInput | undefined = scan.refs[0];
    expect(ledgerReference(SLUG, one!)).toMatchObject({ ok: true });
    expect(as.refs).toHaveLength(1);
  });
});

// ---- programmeDocSet: the rules of §1.3 ----

describe('programmeDocSet: the set (design 1.3, 5.4)', () => {
  it('the ledger and every document under its folder are the notes, the ledger first; non-documents and other programmes are not', () => {
    const set = programmeDocSet(input());
    const notes = set.entries.filter((e) => e.section === 'programs').map((e) => e.path);
    expect(notes).toEqual([LEDGER, `${SLUG}/n1.md`, `${SLUG}/n2.html`]);
    expect(set.count).toBe(3);
  });
  it('a note has the file-name title, and is not a key entry', () => {
    const set = programmeDocSet(input());
    expect(find(set, 'programs', LEDGER)).toMatchObject({ title: null, titleFrom: 'file', key: false, keyRank: null });
    expect(find(set, 'programs', `${SLUG}/n1.md`)).toMatchObject({ title: null, titleFrom: 'file', key: false, keyRank: null });
  });
  it('every link and every whole-path span to a document of the six sections is in the set', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/a.md', 'Spec A'), refSpan(plan('p.md')), refLink('../../product-design/d.html', 'D')]) }));
    expect(set.entries.map(keyOf).filter((k) => !k.startsWith('programs/'))).toEqual(['specs/a.md', 'plans/p.md', 'product-design/d.html']);
    expect(find(set, 'specs', 'a.md')).toMatchObject({ title: 'Spec A', titleFrom: 'link' });
    expect(find(set, 'plans', 'p.md')).toMatchObject({ title: null, titleFrom: 'file' });
  });
  it('N15: a link into the programmes folder adds nothing, and is not counted in dropped', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('slug-b.md', 'other'), refLink(`${SLUG}-more/x.md`, 'trap'), refSpan('docs/superpowers/programs/slug-b.md')]) }));
    expect(set.count).toBe(3);
    expect(set.dropped).toEqual({});
  });
  it('an external link, a repo path and a non-document are neither listed nor counted', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('https://example.com/a.md', 'x'), refLink('../../../README.md', 'r'), refLink('../specs/a.png', 'i')]) }));
    expect(set.count).toBe(3);
    expect(set.dropped).toEqual({});
  });
  it('duplicates collapse by section and path; the first link\'s text wins; a span in between adds no text', () => {
    const set = programmeDocSet(input({
      refs: scanOf([refSpan(spec('a.md')), refLink('../specs/a.md', 'First'), refLink('../specs/a.md#frag', 'Second')]),
    }));
    expect(set.entries.filter((e) => e.section === 'specs')).toHaveLength(1);
    expect(find(set, 'specs', 'a.md')).toMatchObject({ title: 'First', titleFrom: 'link' });
  });
  it('a link with no text of its own gives way to a later link that has one', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/a.md', ''), refLink('../specs/a.md', 'Later')]) }));
    expect(find(set, 'specs', 'a.md')).toMatchObject({ title: 'Later', titleFrom: 'link' });
  });
  it('a span alone has no text: the title is the file name\'s (`titleFrom` file, `title` null)', () => {
    const set = programmeDocSet(input({ refs: scanOf([refSpan(spec('a.md'))]) }));
    expect(find(set, 'specs', 'a.md')).toMatchObject({ title: null, titleFrom: 'file' });
  });
  it('a reference the path gate refuses is left out and counted under its word, once per reference', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/-a.md', 'x'), refSpan(spec('-b.md')), refLink('../specs/ok.md', 'ok')]) }));
    expect(set.dropped).toEqual({ 'bad-path': 2 });
    expect(set.entries.map((e) => e.path)).not.toContain('-a.md');
    expect(find(set, 'specs', 'ok.md')).toBeDefined();
    expect(set.count).toBe(4);
  });
  it('a listed task note that the path gate refuses is left out and counted too', () => {
    const set = programmeDocSet(input({ slug: '-x', view: viewOf([row('programs', '-x.md'), row('programs', '-x/n.md')]) }));
    expect(set.entries).toEqual([]);
    expect(set.dropped).toEqual({ 'bad-path': 2 });
  });
  it('the template\'s name and a hostile slug never throw', () => {
    for (const slug of [PROGRAMME_TEMPLATE_SLUG, '-x', '', 'a/b', '..']) {
      expect(() => programmeDocSet(input({ slug, view: viewOf([row('programs', `${slug}.md`)]), refs: scanOf([refLink('../specs/a.md', 't')]) }))).not.toThrow();
    }
    const set = programmeDocSet(input({ slug: PROGRAMME_TEMPLATE_SLUG, view: viewOf([row('programs', 'TEMPLATE.md')]) }));
    expect(set.entries.map((e) => e.path)).toEqual(['TEMPLATE.md']);
  });
  it('the reference cap rides through: bounded.references is the scan\'s capped', () => {
    expect(programmeDocSet(input({ refs: scanOf([], { capped: true }) })).bounded.references).toBe(true);
    expect(programmeDocSet(input()).bounded.references).toBe(false);
  });
});

describe('programmeDocSet: the key documents (design 1.3, 5.2, 5.6)', () => {
  const heading = (refs: ProgrammeScanInput['refs']): ProgrammeScanInput => scanOf(refs, { keyHeading: true });

  it('with the heading, its references are the key entries in order, ranked from 1; keyFrom is heading and the pin is not needed', () => {
    const set = programmeDocSet(input({
      refs: heading([refLink('../specs/z.md', 'Z', true), refLink('../specs/a.md', 'A'), refSpan(plan('p.md'), true)]),
    }));
    expect(set.keyFrom).toBe('heading');
    expect(set.pin).toBe('not-needed');
    expect(set.pinNeeded).toBe(false);
    expect(find(set, 'specs', 'z.md')).toMatchObject({ key: true, keyRank: 1 });
    expect(find(set, 'plans', 'p.md')).toMatchObject({ key: true, keyRank: 2 });
    expect(find(set, 'specs', 'a.md')).toMatchObject({ key: false, keyRank: null });
  });
  it('a key entry is in the set even when nothing else links to it, and it is not in either listing', () => {
    const set = programmeDocSet(input({ refs: heading([refLink('../specs/only-key.md', 'K', true)]) }));
    expect(find(set, 'specs', 'only-key.md')).toMatchObject({ key: true, where: { word: 'absent' } });
  });
  it('a path linked outside the heading first and inside it later is a key entry with the first link\'s text', () => {
    const set = programmeDocSet(input({ refs: heading([refLink('../specs/a.md', 'Early'), refLink('../specs/b.md', 'B', true), refLink('../specs/a.md', 'Late', true)]) }));
    expect(find(set, 'specs', 'a.md')).toMatchObject({ key: true, keyRank: 2, title: 'Early' });
    expect(find(set, 'specs', 'b.md')).toMatchObject({ key: true, keyRank: 1 });
  });
  it('the first 50 key entries are marked 1 to 50 and the rest are listed unmarked', () => {
    const refs = Array.from({ length: DOCS_PROGRAMME_MAX_KEY + 3 }, (_, i) => refLink(`../specs/k${String(i).padStart(3, '0')}.md`, `K${i}`, true));
    const set = programmeDocSet(input({ refs: heading(refs) }));
    const marked = set.entries.filter((e) => e.key);
    expect(marked).toHaveLength(DOCS_PROGRAMME_MAX_KEY);
    expect(marked.map((e) => e.keyRank).sort((a, b) => a! - b!)).toEqual(Array.from({ length: DOCS_PROGRAMME_MAX_KEY }, (_, i) => i + 1));
    expect(find(set, 'specs', 'k000.md')).toMatchObject({ key: true, keyRank: 1 });
    expect(find(set, 'specs', `k${String(DOCS_PROGRAMME_MAX_KEY - 1).padStart(3, '0')}.md`)).toMatchObject({ key: true, keyRank: DOCS_PROGRAMME_MAX_KEY });
    expect(find(set, 'specs', `k${String(DOCS_PROGRAMME_MAX_KEY).padStart(3, '0')}.md`)).toMatchObject({ key: false, keyRank: null });
    expect(set.entries.filter((e) => e.section === 'specs')).toHaveLength(DOCS_PROGRAMME_MAX_KEY + 3);
  });
  it('the heading found makes a pin given to the decision unused', () => {
    const set = programmeDocSet(input({ refs: heading([refLink('../specs/a.md', 'A', true)]), pin: { specPath: spec('pinned.md') } }));
    expect(set.pin).toBe('not-needed');
    expect(find(set, 'specs', 'pinned.md')).toBeUndefined();
  });
  it('without the heading and with no pin given yet, the decision says the pin is needed', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/a.md', 'A')]), pin: 'not-needed-yet' }));
    expect(set.pinNeeded).toBe(true);
    expect(set.entries.filter((e) => e.key)).toEqual([]);
  });
  it('the pinned spec and the newest referenced plan are the key entries, spec first (keyFrom fallback, pin used)', () => {
    const set = programmeDocSet(input({
      refs: scanOf([refLink('../plans/2026-01-01-old.md', 'Old'), refLink('../plans/2026-03-05-new.md', 'New'), refSpan(plan('2026-02-02-mid.md'))]),
      pin: { specPath: spec('2026-01-01-pinned-design.md') },
    }));
    expect(set.pinNeeded).toBe(false);
    expect(set.keyFrom).toBe('fallback');
    expect(set.pin).toBe('used');
    expect(find(set, 'specs', '2026-01-01-pinned-design.md')).toMatchObject({ key: true, keyRank: 1, titleFrom: 'file', title: null });
    expect(find(set, 'plans', '2026-03-05-new.md')).toMatchObject({ key: true, keyRank: 2, title: 'New' });
    expect(find(set, 'plans', '2026-02-02-mid.md')).toMatchObject({ key: false });
    expect(set.entries.filter((e) => e.key)).toHaveLength(2);
  });
  it('a pinned spec that the ledger also links keeps the link\'s text and is one entry', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/s.md', 'The spec')]), pin: { specPath: spec('s.md') } }));
    expect(set.entries.filter((e) => e.section === 'specs')).toHaveLength(1);
    expect(find(set, 'specs', 's.md')).toMatchObject({ key: true, keyRank: 1, title: 'The spec' });
  });
  it('the newest plan is by the date in its file name; an undated plan is never the newest, and a tie goes to the later name', () => {
    const set = programmeDocSet(input({
      refs: scanOf([refLink('../plans/zzz-undated.md', 'U'), refLink('../plans/2026-05-01-a.md', 'A'), refLink('../plans/2026-05-01-b.md', 'B')]),
      pin: 'none',
    }));
    expect(set.entries.filter((e) => e.key).map((e) => e.path)).toEqual(['2026-05-01-b.md']);
    const undatedOnly = programmeDocSet(input({ refs: scanOf([refLink('../plans/undated.md', 'U')]), pin: 'none' }));
    expect(undatedOnly.keyFrom).toBe('none');
  });
  it('a plan that is not referenced is not the newest plan, even when the listing holds it', () => {
    const view = viewOf([...BASE_ENTRIES, row('plans', '2026-09-09-unreferenced.md')]);
    const set = programmeDocSet(input({ view, refs: scanOf([refLink('../plans/2026-01-01-a.md', 'A')]), pin: 'none' }));
    expect(set.entries.filter((e) => e.key).map((e) => e.path)).toEqual(['2026-01-01-a.md']);
  });
  it('a pin that is no specs path, or that the gate refuses, is refused, and the plan still marks', () => {
    for (const specPath of [plan('x.md'), spec('-x.md'), 'docs/superpowers/specs/', spec('a/../b.md'), spec('x.png'), '']) {
      const set = programmeDocSet(input({ refs: scanOf([refLink('../plans/2026-01-01-a.md', 'A')]), pin: { specPath } }));
      expect(set.pin).toBe('refused');
      expect(set.keyFrom).toBe('fallback');
      expect(set.entries.filter((e) => e.key).map((e) => e.path)).toEqual(['2026-01-01-a.md']);
      expect(set.dropped).toEqual({});
    }
  });
  it('a refused pin with no plan is keyFrom none', () => {
    const set = programmeDocSet(input({ pin: { specPath: spec('-x.md') } }));
    expect(set.pin).toBe('refused');
    expect(set.keyFrom).toBe('none');
  });
  it('no pin and no plan: keyFrom none, pin none, no key mark', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/a.md', 'A')]), pin: 'none' }));
    expect(set.keyFrom).toBe('none');
    expect(set.pin).toBe('none');
    expect(set.entries.filter((e) => e.key)).toEqual([]);
  });
  it('a pin that could not be measured: keyFrom unmeasured, no key mark, even with a referenced plan', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../plans/2026-01-01-a.md', 'A')]), pin: 'unmeasured' }));
    expect(set.keyFrom).toBe('unmeasured');
    expect(set.pin).toBe('unmeasured');
    expect(set.pinNeeded).toBe(false);
    expect(set.entries.filter((e) => e.key)).toEqual([]);
  });
});

// ---- Groups, order and cut ----

describe('programmeDocSet: order and the cut (design 1.3, 5.2, 5.6)', () => {
  it('the entries run in the table\'s group rank; key rows lead their group in key order, then the section\'s own order', () => {
    const refs = [
      refLink('../specs/2026-01-01-a.md', 'a'), refLink('../specs/2026-03-01-c.md', 'c'), refLink('../specs/2026-02-01-b.md', 'b', true),
      refLink('../../conventions/z.md', 'z'), refLink('../../conventions/a.md', 'a'), refLink('../../vision/v.md', 'v'),
      refLink('../plans/2026-01-01-p.md', 'p'), refLink('../../product-design/d.md', 'd'), refLink('../../promise/p.md', 'p'),
    ];
    const set = programmeDocSet(input({ refs: scanOf(refs, { keyHeading: true }) }));
    expect(set.entries.map(keyOf)).toEqual([
      'specs/2026-02-01-b.md', 'specs/2026-03-01-c.md', 'specs/2026-01-01-a.md',
      'plans/2026-01-01-p.md',
      `programs/${LEDGER}`, `programs/${SLUG}/n1.md`, `programs/${SLUG}/n2.html`,
      'product-design/d.md', 'conventions/a.md', 'conventions/z.md', 'vision/v.md', 'promise/p.md',
    ]);
  });
  it('the group rank is the table\'s: Notes sit between Plans and Design', () => {
    const rank = (s: DocSectionSlug) => DOC_SECTION_WORDS[s].groupRank;
    expect(rank('specs')).toBeLessThan(rank('plans'));
    expect(rank('plans')).toBeLessThan(rank('programs'));
    expect(rank('programs')).toBeLessThan(rank('product-design'));
  });
  it('past the entry cap, the key entries are sent first and the rest are cut in display order; count stays whole', () => {
    const extra = DOCS_PROGRAMME_MAX_ENTRIES + 20;
    const refs = Array.from({ length: extra }, (_, i) => refLink(`../specs/s${String(i).padStart(4, '0')}.md`, `S${i}`, false));
    // two key entries that would sit past the cut in display order: plans come after specs
    refs.push(refLink('../plans/2026-01-01-key-a.md', 'KA', true), refLink('../plans/2026-01-02-key-b.md', 'KB', true));
    const set = programmeDocSet(input({ refs: scanOf(refs, { keyHeading: true }) }));
    expect(set.count).toBe(extra + 2 + 3);
    expect(set.entries).toHaveLength(DOCS_PROGRAMME_MAX_ENTRIES);
    expect(set.bounded.entries).toBe(true);
    expect(find(set, 'plans', '2026-01-01-key-a.md')).toMatchObject({ key: true, keyRank: 1 });
    expect(find(set, 'plans', '2026-01-02-key-b.md')).toMatchObject({ key: true, keyRank: 2 });
    // the kept entries still run in display order: the two key rows are in their own group, after the specs
    const specsKept = set.entries.filter((e) => e.section === 'specs');
    expect(specsKept).toHaveLength(DOCS_PROGRAMME_MAX_ENTRIES - 2);
    expect(set.entries.slice(0, specsKept.length).every((e) => e.section === 'specs')).toBe(true);
    // newest first: the highest names survive
    expect(specsKept[0]!.path).toBe(`s${String(extra - 1).padStart(4, '0')}.md`);
  });
  it('under the cap nothing is cut', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/a.md', 'a')]) }));
    expect(set.bounded.entries).toBe(false);
    expect(set.count).toBe(set.entries.length);
  });
});

// ---- Views, `where` and `onDefault` ----

describe('programmeDocSet: both views through entryView (design 5.1, N19)', () => {
  const DRAFT_LEDGER_MODIFIED = draftRow('programs', LEDGER, true, { state: 'modified' });

  it('the default view lists committed entries only, and never overlays a draft', () => {
    const view = viewOf([draftRow('programs', LEDGER, false, { state: 'untracked' }), row('programs', `${SLUG}/n1.md`)], 'default', HOLDER);
    const set = programmeDocSet(input({ view }));
    expect(set.entries.map((e) => e.path)).toEqual([`${SLUG}/n1.md`]);
  });
  it('a ref view lists a new draft task note and a new draft ledger', () => {
    const view = viewOf([draftRow('programs', LEDGER, false, { state: 'untracked' }), draftRow('programs', `${SLUG}/n1.md`, false, { state: 'added' })], 'ref', HOLDER);
    const set = programmeDocSet(input({ view, defaultListing: [] }));
    expect(set.entries.map((e) => e.path)).toEqual([LEDGER, `${SLUG}/n1.md`]);
  });
  it('a draft that does not overlay (no holder) leaves a ref view with the committed side only', () => {
    const view = viewOf([draftRow('programs', LEDGER, false, { state: 'untracked' })], 'ref', NO_DRAFTS);
    expect(programmeDocSet(input({ view, defaultListing: [] })).entries).toEqual([]);
  });
  it('a deleted draft of a committed ledger is still listed (it opens its committed side); a deleted, never committed one is not', () => {
    const del = draftRow('programs', LEDGER, true, { state: 'deleted', kind: 'absent', size: null, fp: null });
    const listed = programmeDocSet(input({ view: viewOf([del], 'ref', HOLDER), defaultListing: [] }));
    expect(listed.entries.map((e) => e.path)).toEqual([LEDGER]);
    const gone = draftRow('programs', LEDGER, false, { state: 'deleted', kind: 'absent', size: null, fp: null });
    expect(programmeDocSet(input({ view: viewOf([gone], 'ref', HOLDER), defaultListing: [] })).entries).toEqual([]);
  });
  it('a draft ledger the listing could not fingerprint is listed (its stat pin opens it)', () => {
    const stat = draftRow('programs', LEDGER, true, { fp: null, size: 4000, mtimeNs: '1700000000000000000' });
    const set = programmeDocSet(input({ view: viewOf([stat], 'ref', HOLDER), defaultListing: [] }));
    expect(set.entries.map((e) => e.path)).toEqual([LEDGER]);
  });
  it('an unopenable draft (a special file) that is new is listed; one that is committed too is listed through its committed side', () => {
    const special = draftRow('programs', LEDGER, false, { state: 'untracked', kind: 'special', fp: null, size: null });
    expect(programmeDocSet(input({ view: viewOf([special], 'ref', HOLDER), defaultListing: [] })).entries.map((e) => e.path)).toEqual([LEDGER]);
    const committedToo = draftRow('programs', LEDGER, true, { kind: 'special', fp: null, size: null });
    expect(programmeDocSet(input({ view: viewOf([committedToo], 'ref', HOLDER), defaultListing: [] })).entries.map((e) => e.path)).toEqual([LEDGER]);
    void DRAFT_LEDGER_MODIFIED;
  });
});

describe('programmeDocSet: where and onDefault (design 5.2)', () => {
  const absentSpec = refLink('../specs/missing.md', 'M');

  it('the default view: an entry the view lists is `default` and on the default branch; one it lacks is absent and not', () => {
    const view = viewOf([...BASE_ENTRIES, row('specs', 'here.md')]);
    const set = programmeDocSet(input({ view, refs: scanOf([refLink('../specs/here.md', 'H'), absentSpec]) }));
    expect(find(set, 'specs', 'here.md')).toMatchObject({ where: { word: 'default' }, onDefault: 'yes' });
    expect(find(set, 'specs', 'missing.md')).toMatchObject({ where: { word: 'absent' }, onDefault: 'no' });
    expect(find(set, 'programs', LEDGER)).toMatchObject({ where: { word: 'default' }, onDefault: 'yes' });
    expect(set.ledgerOnDefault).toBe('yes');
  });
  it('a ref view: an entry the view lists is `list-ref`, and its mark comes from the default listing (yes or no)', () => {
    const view = viewOf([LEDGER_ROW, row('specs', 'both.md'), row('specs', 'ref-only.md')], 'ref');
    const defaults = [LEDGER_ROW, row('specs', 'both.md')];
    const set = programmeDocSet(input({ view, defaultListing: defaults, refs: scanOf([refLink('../specs/both.md', 'B'), refLink('../specs/ref-only.md', 'R')]) }));
    expect(find(set, 'specs', 'both.md')).toMatchObject({ where: { word: 'list-ref' }, onDefault: 'yes' });
    expect(find(set, 'specs', 'ref-only.md')).toMatchObject({ where: { word: 'list-ref' }, onDefault: 'no' });
    expect(set.ledgerOnDefault).toBe('yes');
  });
  it('a ref view: an entry the view lacks and the default listing has is `default`, on the default branch', () => {
    const view = viewOf([LEDGER_ROW], 'ref');
    const set = programmeDocSet(input({ view, defaultListing: [LEDGER_ROW, row('specs', 'on-default.md')], refs: scanOf([refLink('../specs/on-default.md', 'D')]) }));
    expect(find(set, 'specs', 'on-default.md')).toMatchObject({ where: { word: 'default' }, onDefault: 'yes' });
  });
  it('a ref view: an entry neither listing has is absent, and not on the default branch', () => {
    const view = viewOf([LEDGER_ROW], 'ref');
    const set = programmeDocSet(input({ view, defaultListing: [LEDGER_ROW], refs: scanOf([absentSpec]) }));
    expect(find(set, 'specs', 'missing.md')).toMatchObject({ where: { word: 'absent' }, onDefault: 'no' });
  });
  it('a ref view with a ledger the default branch lacks: the ledger is not on the default branch', () => {
    const set = programmeDocSet(input({ view: viewOf([LEDGER_ROW], 'ref'), defaultListing: [] }));
    expect(set.ledgerOnDefault).toBe('no');
    expect(find(set, 'programs', LEDGER)).toMatchObject({ where: { word: 'list-ref' }, onDefault: 'no' });
  });
  it('a ref view with the default listing failed: every onDefault is unmeasured; an entry the view lacks is unmeasured with that word and is no lookup', () => {
    const view = viewOf([LEDGER_ROW, row('specs', 'in-view.md')], 'ref');
    const defaultListing: ProgrammeDefaultListing = { state: 'unmeasured', cause: 'git-timeout' };
    const set = programmeDocSet(input({ view, defaultListing, refs: scanOf([refLink('../specs/in-view.md', 'V'), absentSpec]) }));
    expect(find(set, 'specs', 'in-view.md')).toMatchObject({ where: { word: 'list-ref' }, onDefault: 'unmeasured' });
    expect(find(set, 'specs', 'missing.md')).toMatchObject({ where: { word: 'unmeasured', cause: 'git-timeout' }, onDefault: 'unmeasured' });
    expect(set.ledgerOnDefault).toBe('unmeasured');
    expect(programmeLookups(set)).toEqual([]);
  });
  it('the failure word of the failed default listing is any failure word, whatever it is', () => {
    const view = viewOf([LEDGER_ROW], 'ref');
    for (const cause of ['docs-busy', 'git-failed', 'unsupported'] as DocsFailure[]) {
      const set = programmeDocSet(input({ view, defaultListing: { state: 'unmeasured', cause }, refs: scanOf([absentSpec]) }));
      expect(find(set, 'specs', 'missing.md')!.where).toEqual({ word: 'unmeasured', cause });
    }
  });
  it('in the default view the view\'s listing is the default listing, whatever the second argument says', () => {
    const set = programmeDocSet(input({ defaultListing: { state: 'unmeasured', cause: 'git-failed' }, refs: scanOf([absentSpec]) }));
    expect(find(set, 'specs', 'missing.md')).toMatchObject({ where: { word: 'absent' }, onDefault: 'no' });
    expect(set.ledgerOnDefault).toBe('yes');
  });
  it('the where words the decision itself gives are a subset of the wire\'s, in the wire\'s order', () => {
    const decided = ['list-ref', 'default', 'unmeasured'];
    const order = DOCS_PROGRAMME_WHERE_WORDS.filter((w) => decided.includes(w));
    expect(order).toEqual(['list-ref', 'default', 'unmeasured']);
  });
});

// ---- The ledger's own step: rows 1 to 5 and the size check ----

describe('programmeLedgerStep: rows 1 to 5 of §4.3, first match from the top', () => {
  const FAILED = { ok: false, failure: 'unknown-project', detail: 'no such project' } as const;

  it('row 1: the view\'s listing failed: the failure body is passed through unchanged (the same object)', () => {
    const body = { ...FAILED };
    const answer = programmeLedgerStep(SLUG, body, []);
    expect(answer).toEqual({ kind: 'refuse', body: FAILED });
    expect(answer.kind === 'refuse' && answer.body).toBe(body);
  });
  it('row 1 comes before everything: a failed view with a default listing that has the ledger is still the failure', () => {
    expect(programmeLedgerStep(SLUG, FAILED, [LEDGER_ROW])).toMatchObject({ kind: 'refuse', body: FAILED });
  });
  it('row 1 is the view\'s: a failed default listing under a ref is not this row', () => {
    const view = stepViewOf([], 'ref');
    expect(programmeLedgerStep(SLUG, view, { state: 'unmeasured', cause: 'git-failed' })).toEqual({ kind: 'lookup' });
  });
  it('row 2: the view lists the ledger and it opens by a show pin: a committed pin at the served commit, and its blob', () => {
    const answer = programmeLedgerStep(SLUG, stepViewOf([LEDGER_ROW]), [LEDGER_ROW]);
    expect(answer).toEqual({
      kind: 'show', blob: BLOB,
      pin: { kind: 'committed', commit: FIXTURE_COMMIT, servedRef: FIXTURE_SERVED, section: 'programs', path: LEDGER },
    });
  });
  it('row 2: a draft ledger with a fingerprint is shown by its draft pin, with no blob to memoise by', () => {
    const draft = draftRow('programs', LEDGER, true, { fp: FP });
    expect(programmeLedgerStep(SLUG, stepViewOf([draft], 'ref', HOLDER), [])).toEqual({
      kind: 'show', blob: null,
      pin: { kind: 'draft', branch: 'ws/branch-a', head: FIXTURE_COMMIT, section: 'programs', path: LEDGER, fp: FP },
    });
  });
  it('row 2: a deleted draft of a committed ledger is shown by its committed pin', () => {
    const del = draftRow('programs', LEDGER, true, { state: 'deleted', kind: 'absent', size: null, fp: null });
    expect(programmeLedgerStep(SLUG, stepViewOf([del], 'ref', HOLDER), [])).toMatchObject({ kind: 'show', blob: BLOB, pin: { kind: 'committed' } });
  });
  it('row 3: the view lists the ledger and it opens only by a stat pin: programme-unmeasured, why stat-pin', () => {
    const stat = draftRow('programs', LEDGER, true, { fp: null, size: 4000, mtimeNs: '1700000000000000000' });
    expect(programmeLedgerStep(SLUG, stepViewOf([stat], 'ref', HOLDER), [])).toEqual({
      kind: 'refuse', body: { ok: false, failure: 'programme-unmeasured', why: 'stat-pin' },
    });
  });
  it('row 3 is not the size check: a stat-pinned ledger over the cap is still stat-pin', () => {
    const stat = draftRow('programs', LEDGER, true, { fp: null, size: DOCS_PROGRAMME_LEDGER_MAX_BYTES + 1, mtimeNs: '1700000000000000000' });
    expect(programmeLedgerStep(SLUG, stepViewOf([stat], 'ref', HOLDER), [])).toMatchObject({ body: { failure: 'programme-unmeasured', why: 'stat-pin' } });
  });
  it('row 4: the view lists the ledger and it opens nothing (a symlink): no-ledger, why opens-none', () => {
    const link = row('programs', LEDGER, null, 'symlink');
    expect(programmeLedgerStep(SLUG, stepViewOf([link]), [link])).toEqual({
      kind: 'refuse', body: { ok: false, failure: 'no-ledger', why: 'opens-none' },
    });
  });
  it('row 4: a withheld new draft ledger (a special file) opens nothing', () => {
    const special = draftRow('programs', LEDGER, false, { state: 'untracked', kind: 'special', fp: null, size: null });
    expect(programmeLedgerStep(SLUG, stepViewOf([special], 'ref', HOLDER), [])).toMatchObject({ body: { failure: 'no-ledger', why: 'opens-none' } });
  });
  it('row 5: under a ref, the view lacks the ledger and the default listing has it: no-ledger, why default-has', () => {
    expect(programmeLedgerStep(SLUG, stepViewOf([], 'ref'), [LEDGER_ROW])).toEqual({
      kind: 'refuse', body: { ok: false, failure: 'no-ledger', why: 'default-has' },
    });
  });
  it('row 5 needs the default listing to have it: a default listing that lacks it goes to the ledger\'s own lookup', () => {
    expect(programmeLedgerStep(SLUG, stepViewOf([], 'ref'), [row('specs', 'a.md')])).toEqual({ kind: 'lookup' });
  });
  it('a default listing\'s draft-only ledger is not "has it": the default listing is read committed', () => {
    const draftOnly = draftRow('programs', LEDGER, false, { state: 'untracked' });
    expect(programmeLedgerStep(SLUG, stepViewOf([], 'ref'), [draftOnly])).toEqual({ kind: 'lookup' });
  });
  it('the default view lacking the ledger goes to the ledger\'s own lookup', () => {
    expect(programmeLedgerStep(SLUG, stepViewOf([row('specs', 'a.md')]), [])).toEqual({ kind: 'lookup' });
  });
  it('a listed ledger wins over row 5: the view that lists it is row 2 even when the default lacks it', () => {
    expect(programmeLedgerStep(SLUG, stepViewOf([LEDGER_ROW], 'ref'), [])).toMatchObject({ kind: 'show' });
  });
  it('the size check: a ledger over the cap is ledger-too-large with its size and the cap, before any show', () => {
    const big = row('programs', LEDGER, DOCS_PROGRAMME_LEDGER_MAX_BYTES + 1);
    expect(programmeLedgerStep(SLUG, stepViewOf([big]), [big])).toEqual({
      kind: 'refuse',
      body: { ok: false, failure: 'ledger-too-large', size: DOCS_PROGRAMME_LEDGER_MAX_BYTES + 1, cap: DOCS_PROGRAMME_LEDGER_MAX_BYTES },
    });
  });
  it('the size check: a ledger at the cap is read, and one listed with no size falls to the show\'s own refusal', () => {
    const exact = row('programs', LEDGER, DOCS_PROGRAMME_LEDGER_MAX_BYTES);
    expect(programmeLedgerStep(SLUG, stepViewOf([exact]), [exact])).toMatchObject({ kind: 'show' });
    const noSize = row('programs', LEDGER, null);
    expect(programmeLedgerStep(SLUG, stepViewOf([noSize]), [noSize])).toMatchObject({ kind: 'show' });
  });
  it('the size check reads the side that opens: a draft\'s size, not the committed one', () => {
    const draft = draftRow('programs', LEDGER, true, { fp: FP, size: DOCS_PROGRAMME_LEDGER_MAX_BYTES + 5 });
    expect(programmeLedgerStep(SLUG, stepViewOf([draft], 'ref', HOLDER), [])).toMatchObject({
      body: { failure: 'ledger-too-large', size: DOCS_PROGRAMME_LEDGER_MAX_BYTES + 5 },
    });
  });
  it('a slug the read never asks a path for (a leading dash, the template, a slash) answers bad-programme and never throws', () => {
    for (const slug of ['-x', PROGRAMME_TEMPLATE_SLUG, 'a/b', '', '..']) {
      expect(programmeLedgerStep(slug, stepViewOf([row('programs', `${slug}.md`)]), [])).toEqual({
        kind: 'refuse', body: { ok: false, failure: 'bad-programme' },
      });
    }
  });
  it('programmeSlugOk is the route\'s gate: a programme slug passes; a leading dash, the template, a slash, empty and dots do not', () => {
    for (const slug of ['p', 'native-docs-reader', 'a_b', 'A1']) expect(programmeSlugOk(slug), slug).toBe(true);
    for (const slug of ['-x', PROGRAMME_TEMPLATE_SLUG, 'a/b', '', '..', 'a b', 'x'.repeat(500)]) {
      expect(programmeSlugOk(slug), slug).toBe(false);
    }
    expect(programmeSlugGate('p')).toEqual({ ok: true });
    expect(programmeSlugGate('-x')).toEqual({ ok: false, failure: 'bad-programme' });
  });
  it('the ledger\'s own place, and the scan options: every section folder but the programmes folder, the caps from L0', () => {
    expect(programmeLedgerPlace('p')).toEqual({ section: 'programs', path: 'p.md' });
    expect(PROGRAMME_SCAN_OPTIONS.folders).not.toContain(DOC_SECTIONS.programs);
    expect(PROGRAMME_SCAN_OPTIONS.folders).toHaveLength(Object.keys(DOC_SECTIONS).length - 1);
    expect(PROGRAMME_SCAN_OPTIONS.maxRefs).toBe(5000);
    expect(PROGRAMME_SCAN_OPTIONS.titleMax).toBe(200);
  });
});

// ---- The lookup: its find, its bound and its order ----

const where = (over: Partial<DocsWhereOk> = {}): DocsWhereOk => ({
  v: 1, verb: 'docs-where', ok: true, elapsedMs: 3, project: 'demo', section: 'specs', path: 'a.md',
  default: { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, carries: false },
  carriers: [], skipped: null,
  counts: { refs: 1, checked: 1, unaddressable: 0, sides: 0, touched: 0 }, bounded: false, ...over,
});
const carrier = (name: string) => ({ name, served: `refs/heads/${name}`, commit: FIXTURE_COMMIT, tip: 1, touched: null });

describe('programmeLookupFind: what one where answer found (design 5.2, 4.3)', () => {
  it('the default branch carries it (default.carries): default-carries', () => {
    expect(programmeLookupFind(where({ default: { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, carries: true } }))).toEqual({ kind: 'default-carries' });
  });
  it('skipped says the default carries it (no carriers were computed): default-carries', () => {
    expect(programmeLookupFind(where({ carriers: null, skipped: 'default-carries' }))).toEqual({ kind: 'default-carries' });
  });
  it('the default carrying it wins over a branch that carries it too', () => {
    expect(programmeLookupFind(where({ default: { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, carries: true }, carriers: [carrier('ws/x')] })))
      .toEqual({ kind: 'default-carries' });
  });
  it('the first carrier with an address wins; one the grammar cannot carry as a link is passed over', () => {
    expect(programmeLookupFind(where({ carriers: [carrier('HEAD'), carrier('refs/tags/v1'), carrier('ws/first'), carrier('ws/second')] })))
      .toEqual({ kind: 'branch', branch: 'ws/first' });
  });
  it('a find over a cut is a find: a bounded answer with a carrier is the branch', () => {
    expect(programmeLookupFind(where({ carriers: [carrier('ws/x')], bounded: true }))).toEqual({ kind: 'branch', branch: 'ws/x' });
  });
  it('no carrier and not bounded: none (measured, uncut)', () => {
    expect(programmeLookupFind(where())).toEqual({ kind: 'none' });
  });
  it('no carrier and bounded: cut', () => {
    expect(programmeLookupFind(where({ bounded: true }))).toEqual({ kind: 'cut' });
  });
  it('carriers none of which has an address, bounded: cut; not bounded: none', () => {
    expect(programmeLookupFind(where({ carriers: [carrier('HEAD')], bounded: true }))).toEqual({ kind: 'cut' });
    expect(programmeLookupFind(where({ carriers: [carrier('HEAD')] }))).toEqual({ kind: 'none' });
  });
  it('no default branch resolves and no carrier: none', () => {
    expect(programmeLookupFind(where({ default: null }))).toEqual({ kind: 'none' });
  });
  it('carriers null with no skip (an odd answer) reads as no carriers, never throws', () => {
    expect(programmeLookupFind(where({ carriers: null }))).toEqual({ kind: 'none' });
  });
});

describe('programmeLookups: the absent entries to look up (design 5.1, 5.6)', () => {
  const absentRefs = (n: number, keyIdx: number[] = []) =>
    Array.from({ length: n }, (_, i) => refLink(`../specs/a${i}.md`, `A${i}`, keyIdx.includes(i)));

  it('only absent entries are looked up, as the section and the path', () => {
    const set = programmeDocSet(input({ view: viewOf([...BASE_ENTRIES, row('specs', 'here.md')]), refs: scanOf([refLink('../specs/here.md', 'H'), refLink('../plans/gone.md', 'G')]) }));
    expect(programmeLookups(set)).toEqual([{ section: 'plans', path: 'gone.md' }]);
  });
  it('the bound: nine absent entries, two key: the two key ones and six others are looked up, one is left', () => {
    const refs = absentRefs(9, [5, 7]);
    const set = programmeDocSet(input({ refs: scanOf(refs, { keyHeading: true }) }));
    const lookups = programmeLookups(set);
    expect(lookups).toHaveLength(DOCS_PROGRAMME_MAX_LOOKUPS);
    expect(lookups.slice(0, 2)).toEqual([{ section: 'specs', path: 'a5.md' }, { section: 'specs', path: 'a7.md' }]);
    const left = set.entries.filter((e) => e.where.word === 'absent' && !lookups.some((l) => l.path === e.path));
    expect(left).toHaveLength(1);
    expect(left[0]!.key).toBe(false);
  });
  it('key entries come first even when they sit last in display order', () => {
    const refs = [...absentRefs(9), refLink('../plans/2026-01-01-key.md', 'K', true)];
    const set = programmeDocSet(input({ refs: scanOf(refs, { keyHeading: true }) }));
    expect(programmeLookups(set)[0]).toEqual({ section: 'plans', path: '2026-01-01-key.md' });
  });
  it('key entries are looked up in their key order', () => {
    const set = programmeDocSet(input({ refs: scanOf([refLink('../specs/z.md', 'Z', true), refLink('../specs/a.md', 'A', true)], { keyHeading: true }) }));
    expect(programmeLookups(set)).toEqual([{ section: 'specs', path: 'z.md' }, { section: 'specs', path: 'a.md' }]);
  });
  it('more than eight key entries: the first eight by key rank, the rest unchecked', () => {
    const set = programmeDocSet(input({ refs: scanOf(absentRefs(12, Array.from({ length: 12 }, (_, i) => i)), { keyHeading: true }) }));
    expect(programmeLookups(set).map((l) => l.path)).toEqual(Array.from({ length: 8 }, (_, i) => `a${i}.md`));
  });
  it('no absent entry, no lookup', () => {
    expect(programmeLookups(programmeDocSet(input()))).toEqual([]);
  });
});

// ---- The ledger's own lookup: rows 6 to 12 ----

describe('programmeNoLedgerAnswer: rows 6 to 12 of §4.3, in order', () => {
  const facts = (a: DocsProgrammeFactsAnswer) => () => a;
  const RECORDED_HERE: DocsProgrammeFactsAnswer = { state: 'recorded', homeProject: 'project-a', specPath: null };

  it('row 6: a lookup that names a branch: no-ledger, why branch, with the branch', () => {
    expect(programmeNoLedgerAnswer({ kind: 'branch', branch: 'ws/x' }, facts(RECORDED_HERE), 'project-a'))
      .toEqual({ ok: false, failure: 'no-ledger', why: 'branch', branch: 'ws/x' });
  });
  it('row 6 names the branch even when it is the ref already in view: no answer redirects, the reader decides the words', () => {
    // The decision never sees the ref in view; the same answer is given whatever the view holds.
    expect(programmeNoLedgerAnswer({ kind: 'branch', branch: 'ws/in-view' }, facts({ state: 'unavailable' }), 'project-a'))
      .toMatchObject({ failure: 'no-ledger', why: 'branch', branch: 'ws/in-view' });
  });
  it('row 7: the default branch carries it: no-ledger, why default-carries', () => {
    expect(programmeNoLedgerAnswer({ kind: 'default-carries' }, facts(RECORDED_HERE), 'project-a'))
      .toEqual({ ok: false, failure: 'no-ledger', why: 'default-carries' });
  });
  it('row 8: a lookup cut with no find: programme-unmeasured, why cut', () => {
    expect(programmeNoLedgerAnswer({ kind: 'cut' }, facts(RECORDED_HERE), 'project-a'))
      .toEqual({ ok: false, failure: 'programme-unmeasured', why: 'cut' });
  });
  it('row 8: a lookup that failed: programme-unmeasured, why its word', () => {
    for (const word of ['docs-busy', 'git-timeout', 'unsupported', 'caps-unknown'] as DocsFailure[]) {
      expect(programmeNoLedgerAnswer({ kind: 'failed', word }, facts(RECORDED_HERE), 'project-a'))
        .toEqual({ ok: false, failure: 'programme-unmeasured', why: word });
    }
  });
  it('row 9: measured, uncut, none; the facts name a home in another project: programme-elsewhere, with that project', () => {
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts({ state: 'recorded', homeProject: 'project-b', specPath: null }), 'project-a'))
      .toEqual({ ok: false, failure: 'programme-elsewhere', project: 'project-b' });
  });
  it('row 10: none; a row whose home is null or this project: no-ledger, why none', () => {
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts({ state: 'recorded', homeProject: null, specPath: null }), 'project-a'))
      .toEqual({ ok: false, failure: 'no-ledger', why: 'none' });
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts(RECORDED_HERE), 'project-a'))
      .toEqual({ ok: false, failure: 'no-ledger', why: 'none' });
  });
  it('row 11: none; no row, or no coordination store: no-such-programme', () => {
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts({ state: 'unrecorded' }), 'project-a')).toEqual({ ok: false, failure: 'no-such-programme' });
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts({ state: 'unavailable' }), 'project-a')).toEqual({ ok: false, failure: 'no-such-programme' });
  });
  it('row 12: none; the store failed to read: programme-unmeasured, why facts', () => {
    expect(programmeNoLedgerAnswer({ kind: 'none' }, facts({ state: 'unreadable' }), 'project-a'))
      .toEqual({ ok: false, failure: 'programme-unmeasured', why: 'facts' });
  });
  it('a branch found wins over a home in another project (row 6 before row 9, by construction)', () => {
    expect(programmeNoLedgerAnswer({ kind: 'branch', branch: 'ws/x' }, facts({ state: 'recorded', homeProject: 'project-b', specPath: null }), 'project-a'))
      .toMatchObject({ failure: 'no-ledger', why: 'branch' });
  });
  it('the facts are asked only after a lookup measured none: every other lookup leaves them unread', () => {
    const lookups: ProgrammeLookup[] = [
      { kind: 'branch', branch: 'ws/x' }, { kind: 'default-carries' }, { kind: 'cut' }, { kind: 'failed', word: 'git-failed' },
    ];
    for (const lookup of lookups) {
      let asked = 0;
      programmeNoLedgerAnswer(lookup, () => { asked += 1; return { state: 'recorded', homeProject: 'project-b', specPath: null }; }, 'project-a');
      expect(asked).toBe(0);
      expect(programmeNeedsFacts(lookup)).toBe(false);
    }
    let asked = 0;
    programmeNoLedgerAnswer({ kind: 'none' }, () => { asked += 1; return { state: 'unrecorded' }; }, 'project-a');
    expect(asked).toBe(1);
    expect(programmeNeedsFacts({ kind: 'none' })).toBe(true);
  });
  it('a cut lookup with a recorded home elsewhere is unmeasured, never elsewhere', () => {
    expect(programmeNoLedgerAnswer({ kind: 'cut' }, facts({ state: 'recorded', homeProject: 'project-b', specPath: null }), 'project-a'))
      .toMatchObject({ failure: 'programme-unmeasured', why: 'cut' });
  });
});

// ---- The pin from the facts ----

describe('programmePin: the pin the facts give (design 5.5, N4)', () => {
  const spec1 = spec('pinned.md');
  it('a recorded row whose home is null or the asked project lends its pin', () => {
    expect(programmePin({ state: 'recorded', homeProject: null, specPath: spec1 }, 'project-a')).toEqual({ specPath: spec1 });
    expect(programmePin({ state: 'recorded', homeProject: 'project-a', specPath: spec1 }, 'project-a')).toEqual({ specPath: spec1 });
  });
  it('a recorded row whose home is another project never lends its pin', () => {
    expect(programmePin({ state: 'recorded', homeProject: 'project-b', specPath: spec1 }, 'project-a')).toBe('none');
  });
  it('a recorded row with no pinned spec has none', () => {
    expect(programmePin({ state: 'recorded', homeProject: null, specPath: null }, 'project-a')).toBe('none');
  });
  it('no row and no store have none; an unreadable store is unmeasured', () => {
    expect(programmePin({ state: 'unrecorded' }, 'project-a')).toBe('none');
    expect(programmePin({ state: 'unavailable' }, 'project-a')).toBe('none');
    expect(programmePin({ state: 'unreadable' }, 'project-a')).toBe('unmeasured');
  });
});

// ---- The answer ----

describe('programmeAnswer: the DocsProgrammeOk (design 5.2)', () => {
  const LEDGER_INFO = { served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, draft: false };
  const RECORDED: DocsProgrammeFactsAnswer = { state: 'recorded', homeProject: null, specPath: null };
  const mk = (over: Partial<ProgrammeSetInput> = {}) => programmeDocSet(input(over));
  const answer = (set: ReturnType<typeof mk>, lookups: Parameters<typeof programmeAnswer>[1] = [],
    facts: DocsProgrammeFactsAnswer | null = RECORDED) =>
    programmeAnswer(set, lookups, LEDGER_INFO, facts, 'project-a', SLUG);
  const entryOf = (a: ReturnType<typeof answer>, section: string, path: string) =>
    a.groups.flatMap((g) => g.entries).find((e) => e.section === section && e.path === path);

  it('echoes the ask, carries the ledger, and groups the entries by the table\'s group words in rank order', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A'), refLink('../plans/p.md', 'P'), refLink('../../vision/v.md', 'V')]) });
    const a = answer(set);
    expect(a.project).toBe('project-a');
    expect(a.slug).toBe(SLUG);
    expect(a.ledger).toEqual({ path: LEDGER, served: FIXTURE_SERVED, commit: FIXTURE_COMMIT, draft: false, onDefault: 'yes' });
    expect(a.groups.map((g) => g.group)).toEqual([DOC_SECTION_WORDS.specs.listGroup, DOC_SECTION_WORDS.plans.listGroup, DOC_SECTION_WORDS.programs.listGroup, DOC_SECTION_WORDS.vision.listGroup]);
    expect(a.groups.find((g) => g.group === 'Notes')!.entries.map((e) => e.path)).toEqual([LEDGER, `${SLUG}/n1.md`, `${SLUG}/n2.html`]);
    expect(a.count).toBe(set.count);
    expect(a.listed).toBe(set.entries.length);
    // three absent entries (the spec, the plan, the vision doc) and no lookup passed: all three are unchecked
    expect(a.bounded).toEqual({ references: false, entries: false, lookups: 3 });
    expect(a.dropped).toEqual({});
  });
  it('an empty group is left out', () => {
    const a = answer(mk());
    expect(a.groups.map((g) => g.group)).toEqual(['Notes']);
  });
  it('the draft flag and the commit are the ledger read\'s', () => {
    const a = programmeAnswer(mk(), [], { served: 'refs/heads/ws/x', commit: 'd'.repeat(40), draft: true }, RECORDED, 'project-a', SLUG);
    expect(a.ledger).toMatchObject({ served: 'refs/heads/ws/x', commit: 'd'.repeat(40), draft: true });
  });
  it('the facts word: not-asked when the heading made the pin unneeded, else the port\'s own state', () => {
    expect(answer(mk({ refs: scanOf([], { keyHeading: true }) }), [], RECORDED).facts).toBe('not-asked');
    expect(answer(mk({ pin: 'none' }), [], RECORDED).facts).toBe('recorded');
    expect(answer(mk({ pin: 'none' }), [], { state: 'unrecorded' }).facts).toBe('unrecorded');
    expect(answer(mk({ pin: 'unmeasured' }), [], { state: 'unreadable' }).facts).toBe('unreadable');
    expect(answer(mk({ pin: 'none' }), [], { state: 'unavailable' }).facts).toBe('unavailable');
    expect(answer(mk({ pin: 'none' }), [], null).facts).toBe('not-asked');
  });
  it('keyFrom, pin, count, listed and the bounds are the decision\'s', () => {
    const set = mk({ refs: scanOf([refLink('../plans/2026-01-01-a.md', 'A')], { capped: true }), pin: { specPath: spec('s.md') } });
    const a = answer(set);
    expect(a.keyFrom).toBe('fallback');
    expect(a.pin).toBe('used');
    expect(a.bounded.references).toBe(true);
  });
  it('a refused pin and a dropped reference ride through', () => {
    const a = answer(mk({ refs: scanOf([refLink('../specs/-a.md', 'x')]), pin: { specPath: spec('-p.md') } }));
    expect(a.pin).toBe('refused');
    expect(a.dropped).toEqual({ 'bad-path': 1 });
  });
  it('each absent entry takes its lookup\'s word: branch', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, [{ section: 'specs', path: 'a.md', result: { kind: 'branch', branch: 'ws/x' } }]);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'branch', branch: 'ws/x' }, onDefault: 'no' });
  });
  it('carried item: a default-carries lookup is where default-carries and onDefault yes', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, [{ section: 'specs', path: 'a.md', result: { kind: 'default-carries' } }]);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'default-carries' }, onDefault: 'yes' });
  });
  it('a measured, uncut none is nowhere, and onDefault stays no', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, [{ section: 'specs', path: 'a.md', result: { kind: 'none' } }]);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'nowhere' }, onDefault: 'no' });
  });
  it('a cut lookup with no find is unmeasured with the word cut, never nowhere', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, [{ section: 'specs', path: 'a.md', result: { kind: 'cut' } }]);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'unmeasured', cause: 'cut' }, onDefault: 'no' });
  });
  it('a failed lookup is unmeasured with its failure word', () => {
    const set = mk({ refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, [{ section: 'specs', path: 'a.md', result: { kind: 'failed', word: 'git-timeout' } }]);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'unmeasured', cause: 'git-timeout' } });
  });
  it('an absent entry with no lookup is unchecked, and bounded.lookups counts them', () => {
    const refs = Array.from({ length: 11 }, (_, i) => refLink(`../specs/a${String(i).padStart(2, '0')}.md`, `A${i}`));
    const set = mk({ refs: scanOf(refs) });
    const looked = programmeLookups(set).map((l) => ({ ...l, result: { kind: 'none' } as ProgrammeLookup }));
    const a = answer(set, looked);
    const words = a.groups.flatMap((g) => g.entries).filter((e) => e.section === 'specs').map((e) => e.where.word);
    expect(words.filter((w) => w === 'unchecked')).toHaveLength(3);
    expect(words.filter((w) => w === 'nowhere')).toHaveLength(8);
    expect(a.bounded.lookups).toBe(3);
  });
  it('the entries the view or the default listing has keep their decided word, whatever the lookups say', () => {
    const view = viewOf([...BASE_ENTRIES, row('specs', 'here.md')]);
    const set = mk({ view, refs: scanOf([refLink('../specs/here.md', 'H')]) });
    const a = answer(set, [{ section: 'specs', path: 'here.md', result: { kind: 'none' } }]);
    expect(entryOf(a, 'specs', 'here.md')).toMatchObject({ where: { word: 'default' }, onDefault: 'yes' });
  });
  it('carried item: under a ref with the default listing failed, the answer carries the listing\'s word and no entry is unchecked', () => {
    const view = viewOf([LEDGER_ROW], 'ref');
    const set = mk({ view, defaultListing: { state: 'unmeasured', cause: 'git-failed' }, refs: scanOf([refLink('../specs/a.md', 'A')]) });
    const a = answer(set, []);
    expect(entryOf(a, 'specs', 'a.md')).toMatchObject({ where: { word: 'unmeasured', cause: 'git-failed' }, onDefault: 'unmeasured' });
    expect(a.ledger.onDefault).toBe('unmeasured');
    expect(a.bounded.lookups).toBe(0);
  });
  it('the answer is the type\'s: every entry has all eight fields and a keyRank exactly when it is key', () => {
    const a = answer(mk({ refs: scanOf([refLink('../specs/a.md', 'A', true)], { keyHeading: true }) }));
    for (const e of a.groups.flatMap((g) => g.entries)) {
      expect(Object.keys(e).sort()).toEqual(['key', 'keyRank', 'onDefault', 'path', 'section', 'title', 'titleFrom', 'where']);
      expect(e.keyRank !== null).toBe(e.key);
    }
  });
  it('the section list is the table\'s: every section the entries use has a group word', () => {
    for (const s of Object.keys(DOC_SECTIONS) as DocSectionSlug[]) expect(DOC_SECTION_WORDS[s].listGroup).not.toBe('');
  });
});
