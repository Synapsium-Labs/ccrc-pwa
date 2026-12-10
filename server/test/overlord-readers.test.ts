// The Overlord's reader doors, the pure parts (Overlord W2r PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`):
// the documents request's one shape reader (`shared/overlordReaders.ts`) and the narrowing functions of
// `coord/overlordReaders.ts`. Fixtures only; no store, no clock, no I/O.
import { describe, expect, it } from 'vitest';
import {
  OVERLORD_DOCS_REQUEST_REFUSALS, OVERLORD_DOCS_VALUE_MAX_CHARS, OVERLORD_DOCS_VIEWS, OVERLORD_FEED_DEFAULT_LIMIT,
  OVERLORD_FEED_MAX_LIMIT, readOverlordDocsRequest,
} from '../../shared/overlordReaders.js';
import { READ_SCOPE_MAX_CHARS } from '../../shared/operatorMessages.js';
import type { DocsEntry, DocsIndexOk, DocsTreeOk } from '../../shared/docs.js';
import {
  boundedScope, docsFileWord, docsProjectsOf, docsRefOf, docsScope, docsTreeFiles, feedQueryOf, isTextDocument,
} from '../src/coord/overlordReaders.js';

const refusal = (raw: unknown): string | null => {
  const r = readOverlordDocsRequest(raw);
  return r.ok ? null : r.refusal;
};

describe('readOverlordDocsRequest', () => {
  it('the views are exactly projects, tree and file', () => {
    expect(OVERLORD_DOCS_VIEWS).toEqual(['projects', 'tree', 'file']);
  });

  it('refuses what is not a JSON object as not-object', () => {
    for (const raw of [null, undefined, [], [{ view: 'projects' }], 'projects', 7, true]) expect(refusal(raw), String(raw)).toBe('not-object');
  });

  it('refuses a missing, non-string or unknown view as bad-view', () => {
    for (const raw of [{}, { view: 7 }, { view: null }, { view: 'other' }, { view: 'toString' }, { view: '__proto__' }, { view: '' }]) {
      expect(refusal(raw), JSON.stringify(raw)).toBe('bad-view');
    }
  });

  it('refuses a key outside the view\'s list as unknown-key', () => {
    for (const raw of [
      { view: 'projects', project: 'project-a' }, { view: 'projects', ref: 'main' },
      { view: 'tree', project: 'project-a', label: 'x' }, { view: 'tree', project: 'project-a', section: 'specs' },
      { view: 'file', project: 'project-a', section: 'specs', path: 'a.md', label: 'x' },
      { view: 'file', project: 'project-a', section: 'specs', path: 'a.md', draft: 'fp' },
    ]) expect(refusal(raw), JSON.stringify(raw)).toBe('unknown-key');
  });

  it('refuses a request lacking a required key as missing-key', () => {
    for (const raw of [
      { view: 'tree' }, { view: 'tree', ref: 'main' },
      { view: 'file' }, { view: 'file', project: 'project-a', section: 'specs' }, { view: 'file', project: 'project-a', path: 'a.md' },
      { view: 'file', section: 'specs', path: 'a.md' },
    ]) expect(refusal(raw), JSON.stringify(raw)).toBe('missing-key');
  });

  it('refuses a value that is not text, is empty, or is over the bound as not-text', () => {
    const over = 'x'.repeat(OVERLORD_DOCS_VALUE_MAX_CHARS + 1);
    for (const raw of [
      { view: 'tree', project: 7 }, { view: 'tree', project: null }, { view: 'tree', project: ['project-a'] }, { view: 'tree', project: '' },
      { view: 'tree', project: over }, { view: 'tree', project: 'project-a', ref: '' }, { view: 'tree', project: 'project-a', ref: null },
      { view: 'tree', project: 'project-a', ref: over },
      { view: 'file', project: 'project-a', section: 'specs', path: over },
    ]) expect(refusal(raw), JSON.stringify(raw).slice(0, 80)).toBe('not-text');
    // the bound itself is allowed
    expect(refusal({ view: 'tree', project: 'x'.repeat(OVERLORD_DOCS_VALUE_MAX_CHARS) })).toBeNull();
  });

  it('types each view\'s request, with an absent ref as null', () => {
    expect(readOverlordDocsRequest({ view: 'projects' })).toEqual({ ok: true, request: { view: 'projects' } });
    expect(readOverlordDocsRequest({ view: 'tree', project: 'project-a' }))
      .toEqual({ ok: true, request: { view: 'tree', project: 'project-a', ref: null } });
    expect(readOverlordDocsRequest({ view: 'tree', project: 'project-a', ref: 'branch-a' }))
      .toEqual({ ok: true, request: { view: 'tree', project: 'project-a', ref: 'branch-a' } });
    expect(readOverlordDocsRequest({ view: 'file', project: 'project-a', section: 'specs', path: 'a.md' }))
      .toEqual({ ok: true, request: { view: 'file', project: 'project-a', ref: null, section: 'specs', path: 'a.md' } });
    expect(readOverlordDocsRequest({ view: 'file', project: 'project-a', ref: 'branch-a', section: 'plans', path: 'd/b.md' }))
      .toEqual({ ok: true, request: { view: 'file', project: 'project-a', ref: 'branch-a', section: 'plans', path: 'd/b.md' } });
  });

  it('drops nothing it did not name and carries no extra key into the typed request', () => {
    const r = readOverlordDocsRequest({ view: 'projects' });
    expect(r.ok && Object.keys(r.request)).toEqual(['view']);
  });

  it('every refusal word the reader lists but one is reachable from some input', () => {
    const table: [unknown, string][] = [
      [null, 'not-object'], [{ view: 'x' }, 'bad-view'], [{ view: 'projects', ref: 'a' }, 'unknown-key'],
      [{ view: 'tree' }, 'missing-key'], [{ view: 'tree', project: '' }, 'not-text'],
    ];
    const reached = new Set<string>();
    for (const [input, word] of table) { expect(refusal(input)).toBe(word); reached.add(word); }
    const unreached = OVERLORD_DOCS_REQUEST_REFUSALS.filter((w) => !reached.has(w));
    // `not-a-text-document` is judged by the route (`isTextDocument` on the path), never by this shape reader.
    expect(unreached).toEqual(['not-a-text-document']);
    expect(refusal({ view: 'file', project: 'project-a', section: 'specs', path: 'a.png' })).toBeNull();
  });
});

describe('isTextDocument', () => {
  it('is true for Markdown, HTML and text sources', () => {
    for (const p of ['a.md', 'dir/a.markdown', 'a.html', 'a.HTM', 'a.txt', 'x/y.json', 'run.sh', 'A.MD']) expect(isTextDocument(p), p).toBe(true);
  });
  it('is false for rasters, SVG, PDF and anything unlisted or without a usable extension', () => {
    for (const p of ['a.png', 'a.jpg', 'a.svg', 'a.pdf', 'a.woff2', 'a.bin', 'noext', '.md', 'dir/.png', 'a.mdx']) expect(isTextDocument(p), p).toBe(false);
  });
});

const sha = 'a'.repeat(40);
const entry = (path: string, committed: DocsEntry['committed'], draft: DocsEntry['draft'] = null, section: DocsEntry['section'] = 'specs'): DocsEntry =>
  ({ section, path, committed, draft });
const file = (size: number | null = 10): NonNullable<DocsEntry['committed']> => ({ kind: 'file', blob: sha, size });
const tree = (entries: DocsEntry[]): DocsTreeOk => ({
  ref: { requested: 'branch-a', served: 'refs/heads/branch-a', name: 'branch-a', side: 'local', commit: sha, via: 'local', tried: [], relation: 'equal', counterpart: null },
  mainCheckout: { path: '/fixture/not-carried', branch: 'main', head: sha },
  entries,
} as unknown as DocsTreeOk);

describe('docsRefOf', () => {
  it('keeps the five fields of the ref and nothing else', () => {
    expect(docsRefOf(tree([]))).toEqual({ requested: 'branch-a', name: 'branch-a', served: 'refs/heads/branch-a', side: 'local', commit: sha });
    const dflt = tree([]);
    dflt.ref.requested = null;
    expect(docsRefOf(dflt).requested).toBeNull();
  });
});

describe('docsTreeFiles', () => {
  it('lists committed regular files only, in the listing\'s order, with section, path and size', () => {
    const t = tree([
      entry('a.md', file(5)),
      entry('draft-only.md', null, { state: 'untracked' } as DocsEntry['draft']),
      entry('b.md', file(null), { state: 'modified' } as DocsEntry['draft']),
      entry('exec.sh', { kind: 'exec', blob: sha, size: 3 }),
      entry('link.md', { kind: 'symlink', blob: sha, size: 3 }),
      entry('sub', { kind: 'submodule', blob: sha, size: null }),
      entry('c.md', file(7), null, 'plans'),
    ]);
    // each path in the board's mark (review 4855 F1)
    const p = (text: string) => ({ trust: 'untrusted', source: 'document-path', text });
    expect(docsTreeFiles(t)).toEqual([
      { section: 'specs', path: p('a.md'), size: 5 },
      { section: 'specs', path: p('b.md'), size: null },
      { section: 'plans', path: p('c.md'), size: 7 },
    ]);
  });
  it('carries no draft or checkout key', () => {
    const out = docsTreeFiles(tree([entry('a.md', file(1), { state: 'modified' } as DocsEntry['draft'])]));
    expect(Object.keys(out[0]!).sort()).toEqual(['path', 'section', 'size']);
  });
  it('is empty for an empty tree', () => { expect(docsTreeFiles(tree([]))).toEqual([]); });
});

describe('docsFileWord', () => {
  const t = tree([
    entry('a.md', file()), entry('d.md', null, { state: 'untracked' } as DocsEntry['draft']),
    entry('l.md', { kind: 'symlink', blob: sha, size: 1 }), entry('x.sh', { kind: 'exec', blob: sha, size: 1 }),
    entry('p.md', file(), null, 'plans'),
  ]);
  it('is null for a committed file', () => { expect(docsFileWord(t, 'specs', 'a.md')).toBeNull(); expect(docsFileWord(t, 'plans', 'p.md')).toBeNull(); });
  it('is absent-path for a place not in the tree, a draft-only entry, or a path under another section', () => {
    expect(docsFileWord(t, 'specs', 'nope.md')).toBe('absent-path');
    expect(docsFileWord(t, 'specs', 'd.md')).toBe('absent-path');
    expect(docsFileWord(t, 'plans', 'a.md')).toBe('absent-path');
  });
  it('is not-a-file for a committed symlink or executable', () => {
    expect(docsFileWord(t, 'specs', 'l.md')).toBe('not-a-file');
    expect(docsFileWord(t, 'specs', 'x.sh')).toBe('not-a-file');
  });
});

describe('docsProjectsOf', () => {
  it('narrows each row to name, state, origin, default branch and section counts', () => {
    const index = {
      projects: [
        { project: 'project-a', state: 'ready', github: { state: 'named', slug: 'org-a/repo-a' }, repoKey: 'k', owner: 'someone', branch: 'main',
          default: { name: 'main', via: 'origin-head', commit: sha }, sections: { specs: 2, plans: null }, newest: { specs: ['x.md'] } },
        { project: 'project-b', state: 'not-a-git-repo', github: { state: 'none' } },
      ],
    } as unknown as DocsIndexOk;
    expect(docsProjectsOf(index)).toEqual([
      { project: 'project-a', state: 'ready', github: { state: 'named', slug: 'org-a/repo-a' }, default: { name: 'main', commit: sha }, sections: { specs: 2, plans: null } },
      { project: 'project-b', state: 'not-a-git-repo', github: { state: 'none' }, default: null, sections: null },
    ]);
  });
});

describe('boundedScope and docsScope', () => {
  it('leaves a text of the bound or fewer characters unchanged', () => {
    expect(READ_SCOPE_MAX_CHARS).toBe(200);
    expect(boundedScope('short')).toBe('short');
    expect(boundedScope('x'.repeat(200))).toBe('x'.repeat(200));
  });
  it('cuts a longer text to the bound, the last character a ~ that marks the cut', () => {
    const out = boundedScope('x'.repeat(201));
    expect(out).toHaveLength(200);
    expect(out).toBe(`${'x'.repeat(199)}~`);
    expect(boundedScope('y'.repeat(5000))).toHaveLength(200);
  });
  it('names the scope of each documents view, the ref as asked and default for none', () => {
    expect(docsScope({ view: 'projects' })).toBe('projects');
    expect(docsScope({ view: 'tree', project: 'project-a', ref: null })).toBe('project-a@default');
    expect(docsScope({ view: 'tree', project: 'project-a', ref: 'branch-a' })).toBe('project-a@branch-a');
    expect(docsScope({ view: 'file', project: 'project-a', ref: null, section: 'specs', path: 'a.md' })).toBe('project-a/specs/a.md@default');
    expect(docsScope({ view: 'file', project: 'project-a', ref: 'branch-a', section: 'plans', path: 'd/b.md' })).toBe('project-a/plans/d/b.md@branch-a');
  });
  it('bounds a long file scope', () => {
    const s = docsScope({ view: 'file', project: 'project-a', ref: null, section: 'specs', path: 'p'.repeat(500) });
    expect(s).toHaveLength(200);
    expect(s.endsWith('~')).toBe(true);
  });
});

describe('feedQueryOf', () => {
  it('reads an absent limit as the default page and no program as null', () => {
    expect(feedQueryOf({})).toEqual({ ok: true, limit: OVERLORD_FEED_DEFAULT_LIMIT, program: null });
    expect(OVERLORD_FEED_DEFAULT_LIMIT).toBe(50);
    expect(feedQueryOf(undefined)).toEqual({ ok: true, limit: 50, program: null });
    expect(feedQueryOf(null)).toEqual({ ok: true, limit: 50, program: null });
  });
  it('reads a plain positive whole number, at most the maximum', () => {
    expect(feedQueryOf({ limit: '1' })).toMatchObject({ ok: true, limit: 1 });
    expect(feedQueryOf({ limit: '75' })).toMatchObject({ ok: true, limit: 75 });
    expect(feedQueryOf({ limit: '200' })).toMatchObject({ ok: true, limit: 200 });
    expect(feedQueryOf({ limit: '500' })).toMatchObject({ ok: true, limit: OVERLORD_FEED_MAX_LIMIT });
    expect(feedQueryOf({ limit: '999999' })).toMatchObject({ ok: true, limit: 200 });
  });
  it('refuses 0, a negative, a fraction, a word, a leading zero, a sign, a space and an array', () => {
    for (const limit of ['0', '-1', '1.5', 'x', '01', '+5', ' 5', '5 ', '1e2', '', ['5'], 5, null]) {
      expect(feedQueryOf({ limit }), JSON.stringify(limit)).toMatchObject({ ok: false });
    }
  });
  it('trims program, and reads a blank one as null', () => {
    expect(feedQueryOf({ program: '  prog-a ' })).toMatchObject({ ok: true, program: 'prog-a' });
    expect(feedQueryOf({ program: '   ' })).toMatchObject({ ok: true, program: null });
    expect(feedQueryOf({ program: '' })).toMatchObject({ ok: true, program: null });
  });
  it('refuses a program that is not one string (a repeated query key arrives as an array)', () => {
    expect(feedQueryOf({ program: ['prog-a', 'prog-b'] })).toMatchObject({ ok: false });
    expect(feedQueryOf({ program: 7 })).toMatchObject({ ok: false });
  });
  it('refuses with a detail and reads both keys together', () => {
    const bad = feedQueryOf({ limit: 'x' });
    expect(bad.ok === false && bad.detail.length > 0).toBe(true);
    expect(feedQueryOf({ limit: '10', program: 'prog-a' })).toEqual({ ok: true, limit: 10, program: 'prog-a' });
  });
});
