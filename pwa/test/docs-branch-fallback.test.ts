// Native Docs reader wave 88, Task B5: the reader's pure decision for a page another branch has (spec 2026-12-02 section
// 2.3). Placeholders only (`project-a`, `ws/a`, `ws/b`, `branch-a`).
import { describe, expect, it } from 'vitest';
import { DOCS_WHERE_MAX_LISTED, isDocsFolderLocation, parseDocsPage, type DocsFailure, type DocsWhereCarrier, type DocsWhereOk } from '../../shared/docs';
import type { DocsSettings } from '../../shared/docsTracker';
import {
  branchFallback, docsDefaultBranchFallback, type FallbackAnswer, type FallbackInput, type TreeFacts, type WhereState,
} from '../src/docs/branchFallback';
import * as links from '../src/docs/docsLinks';
import { pageAt } from './docsFixtures';

const SHA = 'c'.repeat(40);
const SPEC = '/docs/project-a/specs/x-design.md';
const OK: TreeFacts = { s: 'ok', listsPage: false };
const GONE: TreeFacts = { s: 'failed', failure: 'unresolved-ref', resolved: false, hint: false };

function carrier(name: string, touched: number | null = 100): DocsWhereCarrier {
  return { name, served: `refs/heads/${name}`, commit: SHA, tip: 200, touched };
}
function answer(over: Partial<DocsWhereOk> = {}): DocsWhereOk {
  return {
    v: 1, verb: 'docs-where', ok: true, elapsedMs: 5, project: 'project-a', section: 'specs', path: 'x-design.md',
    default: { served: 'refs/remotes/origin/main', commit: SHA, carries: false }, carriers: [], skipped: null,
    counts: { refs: 3, checked: 3, unaddressable: 0, sides: 0, touched: 0 }, bounded: false, ...over,
  };
}
const okWhere = (over: Partial<DocsWhereOk> = {}): WhereState => ({ s: 'ok', answer: answer(over) });
const NO_DEFAULTS = { defaultBranches: {} } as unknown as DocsSettings;
const base = (over: Partial<FallbackInput> & { url?: string }): FallbackInput => ({
  page: pageAt(over.url ?? SPEC), tree: OK, reachedByFallback: false, where: { s: 'unasked' }, settings: NO_DEFAULTS, ...over,
});
const href = (name: string | null): string => `/docs/project-a/specs/x-design.md${name === null ? '' : `?ref=${name}`}`;

describe('A1: the operator case', () => {
  it('a default view lacking the spec asks, then opens ws/a once, with the case-1 note', () => {
    expect(branchFallback(base({}))).toEqual({ answer: 'ask', project: 'project-a', section: 'specs', path: 'x-design.md' });
    const out = branchFallback(base({ where: okWhere({ carriers: [carrier('ws/a')] }) }));
    expect(out).toEqual({ answer: 'open', href: href('ws/a'), note: { kind: 'not-on-default', branch: 'ws/a' }, others: [], capped: false });
  });
});

describe('ask: where the lookup is asked', () => {
  it('case 1: a path page at the default view, the tree ok and missing the page', () => {
    expect(branchFallback(base({})).answer).toBe('ask');
  });
  it('case 1 never asks when the listing has the page', () => {
    expect(branchFallback(base({ tree: { s: 'ok', listsPage: true } })).answer).toBe('none');
  });
  it('case 2: a bare ref, unresolved-ref, no resolved and no hint', () => {
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE })).answer).toBe('ask');
  });
  it.each([
    ['a version page', `${SPEC}?at=${SHA}`, OK],
    ['view=committed (ref view, tree ok)', `${SPEC}?ref=branch-a&view=committed`, OK],
    ['a directory path', '/docs/project-a/specs/sub/', OK],
    ['a version page at a gone ref', `${SPEC}?ref=branch-a&at=${SHA}`, GONE],
    ['view=committed at a gone ref', `${SPEC}?ref=branch-a&view=committed`, GONE],
    ['a project page', '/docs/project-a', OK],
    ['a section page', '/docs/project-a/specs', OK],
    ['an index', '/docs', OK],
  ] as const)('never asks: %s', (_n, url, tree) => {
    expect(branchFallback(base({ url, tree })).answer).toBe('none');
  });
  it.each([
    ['resolved', { s: 'failed', failure: 'unresolved-ref', resolved: true, hint: false }],
    ['hint', { s: 'failed', failure: 'unresolved-ref', resolved: false, hint: true }],
  ] as const)('a bare ref with %s never asks', (_n, tree) => {
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree })).answer).toBe('none');
  });
  it('case 1 never asks on a ref view', () => {
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: OK })).answer).toBe('none');
  });
  it('F5: a page path that begins with a dash is never looked up (ccd and the server refuse it): today\'s not found', () => {
    expect(branchFallback(base({ url: '/docs/project-a/specs/-x.md' })).answer).toBe('none');
    expect(branchFallback(base({ url: '/docs/project-a/specs/-x.md?ref=branch-a', tree: GONE })).answer).toBe('none');
    expect(branchFallback(base({ url: '/docs/project-a/specs/sub/-x.md' })).answer).toBe('ask');   // only the path's first character
  });
  it('a loading tree and another failure match no arm', () => {
    expect(branchFallback(base({ tree: { s: 'loading' } })).answer).toBe('none');
    expect(branchFallback(base({ tree: { s: 'failed', failure: 'git-failed', resolved: false, hint: false } })).answer).toBe('none');
  });
  it('a tree that answers not-a-git-repo never asks', () => {
    expect(branchFallback(base({ tree: { s: 'failed', failure: 'not-a-git-repo', resolved: false, hint: false } })).answer).toBe('none');
  });
  it('an outside folder page never asks', () => {
    const parsed = parseDocsPage('/docs/~notes/specs/x-design.md', '');
    if (!parsed.ok) throw new Error('fixture does not parse');
    expect(isDocsFolderLocation(parsed.loc)).toBe(true);
    expect(branchFallback({ page: parsed.loc, tree: OK, reachedByFallback: false, where: { s: 'unasked' } }).answer).toBe('none');
  });
  it('an address the current note says a fallback reached never asks, whatever its listing says', () => {
    expect(branchFallback(base({ reachedByFallback: true })).answer).toBe('none');
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, reachedByFallback: true })).answer).toBe('none');
    expect(branchFallback(base({ reachedByFallback: true, where: okWhere({ carriers: [carrier('ws/a')] }) })).answer).toBe('none');
  });
});

describe('W90: the page a fallback landed on lacks the page', () => {
  const MISSING: TreeFacts = { s: 'ok', listsPage: false };
  const LISTED: TreeFacts = { s: 'ok', listsPage: true };
  const atBranch = `${SPEC}?ref=ws/a`;
  it('a branch the lookup chose: a landed line naming it, never an ask or a move', () => {
    for (const by of [{ kind: 'not-on-default', branch: 'ws/a' }, { kind: 'gone-to-branch', gone: 'ws/old', branch: 'ws/a' }] as const) {
      const out = branchFallback(base({ url: atBranch, tree: MISSING, reachedByFallback: true, landedBy: by }));
      expect(out, by.kind).toEqual({ answer: 'line', line: 'landed', branch: 'ws/a', failure: null });
    }
  });
  it('the default view the lookup chose (a gone branch whose page is on the default): a landed line with no branch', () => {
    const out = branchFallback(base({ tree: MISSING, reachedByFallback: true, landedBy: { kind: 'gone-to-default', gone: 'ws/old' } }));
    expect(out).toEqual({ answer: 'line', line: 'landed', branch: null, failure: null });
  });
  it('R1: the configured default was gone and the Git default lacks the page: its own line, no other branch checked', () => {
    const out = branchFallback(base({ tree: MISSING, reachedByFallback: true, landedBy: { kind: 'configured-default-gone', branch: 'branch-a' } }));
    expect(out).toEqual({ answer: 'line', line: 'configured-gone', branch: 'branch-a', failure: null });
  });
  it('R1: a configured-default note on a ref view reads as today (that fallback lands on the default view only)', () => {
    const by = { kind: 'configured-default-gone', branch: 'branch-a' } as const;
    for (const url of [atBranch, `${SPEC}?ref=branch-a`]) {
      expect(branchFallback(base({ url, tree: MISSING, reachedByFallback: true, landedBy: by })).answer, url).toBe('none');
    }
  });
  it('a landing whose listing has the page, or is loading, or failed, says nothing', () => {
    const by = { kind: 'not-on-default', branch: 'ws/a' } as const;
    for (const tree of [LISTED, { s: 'loading' } as TreeFacts, GONE]) {
      expect(branchFallback(base({ url: atBranch, tree, reachedByFallback: true, landedBy: by })).answer, tree.s).toBe('none');
    }
  });
  it('a landing note for another address reads as today (a hand-edited ref after the move)', () => {
    const out = branchFallback(base({ url: `${SPEC}?ref=ws/b`, tree: MISSING, reachedByFallback: true, landedBy: { kind: 'not-on-default', branch: 'ws/a' } }));
    expect(out.answer).toBe('none');
    // A default-view note never speaks on a ref view, nor a branch note on the default view.
    expect(branchFallback(base({ url: atBranch, tree: MISSING, reachedByFallback: true, landedBy: { kind: 'gone-to-default', gone: 'ws/old' } })).answer).toBe('none');
    expect(branchFallback(base({ tree: MISSING, reachedByFallback: true, landedBy: { kind: 'not-on-default', branch: 'ws/a' } })).answer).toBe('none');
  });
  it('no landed line without the note: a ref view opened by hand, or a reload that lost the note, is today\'s view', () => {
    // A ref view whose listing lacks the page, with no fallback note: today's plain not found.
    expect(branchFallback(base({ url: atBranch, tree: MISSING })).answer).toBe('none');
    // reachedByFallback with no landedBy (an older note) reads as before.
    expect(branchFallback(base({ url: atBranch, tree: MISSING, reachedByFallback: true })).answer).toBe('none');
  });
});

describe('open', () => {
  it('case 1: the best carrier, with the others listed in order', () => {
    const out = branchFallback(base({ where: okWhere({ carriers: [carrier('ws/b'), carrier('ws/a')] }) }));
    expect(out).toEqual({
      answer: 'open', href: href('ws/b'), note: { kind: 'not-on-default', branch: 'ws/b' },
      others: [{ name: 'ws/a', href: href('ws/a') }], capped: false,
    });
  });
  it('capped is true when the answer lists the lookup cap of carriers, false for one fewer', () => {
    const many = (n: number): DocsWhereCarrier[] => Array.from({ length: n }, (_, i) => carrier(`ws/n${i}`));
    const at = (n: number): FallbackAnswer => branchFallback(base({ where: okWhere({ carriers: many(n) }) }));
    expect(at(DOCS_WHERE_MAX_LISTED)).toMatchObject({ answer: 'open', capped: true });
    expect(at(DOCS_WHERE_MAX_LISTED - 1)).toMatchObject({ answer: 'open', capped: false });
    const gone = branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where: okWhere({ carriers: many(DOCS_WHERE_MAX_LISTED) }) }));
    expect(gone).toMatchObject({ answer: 'open', capped: true });
  });
  it('case 1 with bounded and a carrier still opens it', () => {
    expect(branchFallback(base({ where: okWhere({ carriers: [carrier('ws/a')], bounded: true }) })).answer).toBe('open');
  });
  it('case 2 with default.carries opens the default view', () => {
    const where = okWhere({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where }))).toEqual({
      answer: 'open', href: href(null), note: { kind: 'gone-to-default', gone: 'branch-a' }, others: [], capped: false,
    });
  });
  it('case 2, the default lacking the path and a carrier: that carrier, with both things said', () => {
    const where = okWhere({ carriers: [carrier('ws/b'), carrier('ws/a')] });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where }))).toEqual({
      answer: 'open', href: href('ws/b'), note: { kind: 'gone-to-branch', gone: 'branch-a', branch: 'ws/b' },
      others: [{ name: 'ws/a', href: href('ws/a') }], capped: false,
    });
  });
  it('case 2 with no default branch at all still opens a carrier', () => {
    const where = okWhere({ default: null, carriers: [carrier('ws/b')] });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where })).answer).toBe('open');
  });
  it('the configured-default arm keeps its answer and precedence over the lookup', () => {
    const settings = { defaultBranches: { 'project-a': 'branch-a' } } as unknown as DocsSettings;
    const page = pageAt(`${SPEC}?ref=branch-a`);
    const old = docsDefaultBranchFallback(page, 'unresolved-ref', settings);
    expect(old).not.toBeNull();
    const out = branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, settings, where: okWhere({ carriers: [carrier('ws/a')] }) }));
    expect(out).toEqual({ answer: 'open', href: old!.href, note: { kind: 'configured-default-gone', branch: 'branch-a' }, others: [], capped: false });
  });
});

describe('none', () => {
  it('case 2 with nothing carrying', () => {
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where: okWhere({ carriers: [] }) })).answer).toBe('none');
  });
  it('case 1 with nothing carrying', () => {
    expect(branchFallback(base({ where: okWhere({ carriers: [] }) })).answer).toBe('none');
  });
  it('case 1 when the answer says the default carries', () => {
    const where = okWhere({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' });
    expect(branchFallback(base({ where })).answer).toBe('none');
  });
});

describe('line', () => {
  it('an ok answer with bounded and no carrier is a line, not none', () => {
    expect(branchFallback(base({ where: okWhere({ carriers: [], bounded: true }) })))
      .toEqual({ answer: 'line', line: 'bounded', reason: { kind: 'comparisons' }, failure: null });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where: okWhere({ carriers: [], bounded: true }) })).answer).toBe('line');
  });
  it('the bounded line names its reason: refs checked below refs found, else the comparison limit', () => {
    const counts = { refs: 5000, checked: 4000, unaddressable: 0, sides: 0, touched: 0 };
    expect(branchFallback(base({ where: okWhere({ carriers: [], bounded: true, counts }) })))
      .toEqual({ answer: 'line', line: 'bounded', reason: { kind: 'refs', checked: 4000, refs: 5000 }, failure: null });
    expect(branchFallback(base({ where: okWhere({ carriers: [], bounded: true, counts: { ...counts, checked: 5000 } }) })))
      .toMatchObject({ reason: { kind: 'comparisons' } });
  });
  describe('F2: the bounded line\'s reason, in the order refs, shallow, unmeasured, comparisons', () => {
    const counts = { refs: 3, checked: 3, unaddressable: 0, sides: 1, touched: 0 };
    const line = (over: Partial<DocsWhereOk>): FallbackAnswer =>
      branchFallback(base({ where: okWhere({ carriers: [], bounded: true, ...over }) }));
    const reason = (over: Partial<DocsWhereOk>): unknown => (line(over) as { reason?: unknown }).reason;
    it('shallow: the repository is shallow and a relation was not measured', () => {
      expect(line({ counts: { ...counts, unmeasured: 1 }, shallow: true }))
        .toEqual({ answer: 'line', line: 'bounded', reason: { kind: 'shallow' }, failure: null });
    });
    it('unmeasured: a relation was not measured and the repository is not shallow (or does not say)', () => {
      expect(reason({ counts: { ...counts, unmeasured: 2 }, shallow: false })).toEqual({ kind: 'unmeasured' });
      expect(reason({ counts: { ...counts, unmeasured: 2 } })).toEqual({ kind: 'unmeasured' });
    });
    it('a shallow repository with no relation left unmeasured is not the shallow reason', () => {
      expect(reason({ counts: { ...counts, unmeasured: 0 }, shallow: true })).toEqual({ kind: 'comparisons' });
      expect(reason({ counts, shallow: true })).toEqual({ kind: 'comparisons' });
    });
    it('an older ccd that omits both fields reads as comparisons', () => {
      expect(reason({ counts })).toEqual({ kind: 'comparisons' });
    });
    it('precedence: refs beats shallow, shallow beats unmeasured, unmeasured beats comparisons', () => {
      const both = { counts: { ...counts, unmeasured: 1 }, shallow: true };
      expect(reason({ ...both, counts: { ...both.counts, refs: 5000, checked: 4000 } })).toEqual({ kind: 'refs', checked: 4000, refs: 5000 });
      expect(reason(both)).toEqual({ kind: 'shallow' });
      expect(reason({ ...both, shallow: false })).toEqual({ kind: 'unmeasured' });
      expect(reason({ ...both, counts: { ...counts, unmeasured: 0 }, shallow: false })).toEqual({ kind: 'comparisons' });
    });
  });
  it('an unsupported box is the older-box line', () => {
    expect(branchFallback(base({ where: { s: 'failed', failure: 'unsupported' } }))).toEqual({ answer: 'line', line: 'unsupported', failure: null });
  });
  it('F4: a server with no where route is its own word, an unmeasured line, never the fleet box\'s unsupported line', () => {
    expect(branchFallback(base({ where: { s: 'failed', failure: 'no-docs-route' } })))
      .toEqual({ answer: 'line', line: 'unmeasured', failure: 'no-docs-route' });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where: { s: 'failed', failure: 'no-docs-route' } })))
      .toEqual({ answer: 'line', line: 'unmeasured', failure: 'no-docs-route' });
  });
  it.each(['git-timeout', 'git-failed', 'docs-busy', 'link-timeout', 'ccd-timeout', 'malformed-answer', 'unknown-project'] as DocsFailure[])(
    'failure %s is the unmeasured line naming it', (failure) => {
      expect(branchFallback(base({ where: { s: 'failed', failure } }))).toEqual({ answer: 'line', line: 'unmeasured', failure });
      expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where: { s: 'failed', failure } }))).toEqual({ answer: 'line', line: 'unmeasured', failure });
    });
});

describe('review fixes', () => {
  it('ok+bounded with no openable carrier is a line, not none', () => {
    const where = okWhere({ carriers: [carrier('bad name?')], bounded: true });
    expect(branchFallback(base({ where }))).toEqual({ answer: 'line', line: 'bounded', reason: { kind: 'comparisons' }, failure: null });
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree: GONE, where })).answer).toBe('line');
  });
  it.each(['git-failed', 'not-a-git-repo'] as DocsFailure[])('case 2 never asks when the tree failed %s', (failure) => {
    const tree: TreeFacts = { s: 'failed', failure, resolved: false, hint: false };
    expect(branchFallback(base({ url: `${SPEC}?ref=branch-a`, tree })).answer).toBe('none');
  });
  it('[bad, ok] carriers: opens ok, lists bad as text, the note names ok', () => {
    const where = okWhere({ carriers: [carrier('bad name?'), carrier('ws/a')] });
    expect(branchFallback(base({ where }))).toEqual({
      answer: 'open', href: href('ws/a'), note: { kind: 'not-on-default', branch: 'ws/a' }, others: [{ name: 'bad name?', href: null }],
      capped: false,
    });
  });
  it.each(['refs/remotes/origin/x', 'refs/tags/v1'])('case 2 with the non-bare ref %s never asks', (ref) => {
    expect(branchFallback(base({ url: `${SPEC}?ref=${ref}`, tree: GONE })).answer).toBe('none');
  });
  it('case 1 with default.carries is none even when carriers are non-null', () => {
    const where = okWhere({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: [carrier('ws/a')] });
    expect(branchFallback(base({ where })).answer).toBe('none');
  });
  it('case 2 with the settings unread is none, never ask; it asks once they are read', () => {
    const input = base({ url: `${SPEC}?ref=branch-a`, tree: GONE });
    expect(branchFallback({ ...input, settings: undefined }).answer).toBe('none');
    expect(branchFallback(input).answer).toBe('ask');
  });
});

describe('a carrier name the bare-ref rule refuses', () => {
  it('is listed without a link, and is never opened', () => {
    const where = okWhere({ carriers: [carrier('ws/a'), carrier('bad name?')] });
    expect(branchFallback(base({ where }))).toMatchObject({ answer: 'open', href: href('ws/a'), others: [{ name: 'bad name?', href: null }] });
  });
  it('when it is the only carrier nothing opens', () => {
    expect(branchFallback(base({ where: okWhere({ carriers: [carrier('bad name?')] }) })).answer).toBe('none');
  });
  it('a tag-shaped name is not a branch link', () => {
    const where = okWhere({ carriers: [carrier('refs/tags/v1'), carrier('ws/a')] });
    expect(branchFallback(base({ where }))).toMatchObject({ href: href('ws/a'), others: [{ name: 'refs/tags/v1', href: null }] });
  });
});

describe('the move', () => {
  it('docsLinks re-exports the same function', () => {
    expect(links.docsDefaultBranchFallback).toBe(docsDefaultBranchFallback);
  });
});
