// Native Docs reader wave 88, Task B0.1 (plan 2026-12-02-docs-absent-path-branch-fallback): today's two failures,
// reproduced end to end through ccd's docs verbs in a fixture HOME, before anything is built.
// 1. A spec committed on `branch-a` only: the default view's listing has no entry for it and `docs-show` at the
//    default commit answers `absent-path`, while `--ref branch-a` lists it.
// 2. After `branch-a` is merged and deleted on both sides: `--ref branch-a` answers `unresolved-ref` with both sides
//    tried absent and no `resolved`, `hint` or `suggest`, while the default view now lists the spec.
// Placeholders only (`project-a`, `branch-a`).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { commitDocs, docsRepo, parseOneLine, runCcdDocs } from './ccdDocsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-docs-absent-'); });
afterEach(() => { h.cleanup(); });

const SPEC = 'docs/superpowers/specs/x-design.md';

interface Entry { section: string; path: string; committed: { blob: string } | null }
interface Tree {
  ok: true; ref: { served: string; commit: string; requested: string | null }; entries: Entry[];
}

/** `ccd docs-tree --project project-a [--ref r]`: rc 0 and one line, parsed. */
function tree(ref: string | null): Record<string, unknown> {
  const r = runCcdDocs(h, ['docs-tree', '--project', 'project-a', ...(ref === null ? [] : ['--ref', ref])]);
  return parseOneLine(r);
}
const lists = (t: Record<string, unknown>): boolean =>
  (t as unknown as Tree).entries.some((e) => e.section === 'specs' && e.path === 'x-design.md' && e.committed !== null);

/** project-a with one spec on main, and `x-design.md` committed and pushed on `branch-a` only; the checkout back on main. */
function fixture(): string {
  const main = docsRepo(h, 'project-a', { 'docs/superpowers/specs/a.md': '# A\n' });
  h.git(main, 'checkout', '-q', '-b', 'branch-a');
  commitDocs(h, main, { [SPEC]: '# X\n' }, 'draft spec');
  h.git(main, 'push', '-q', 'origin', 'branch-a');
  h.git(main, 'checkout', '-q', 'main');
  return main;
}

describe('today: a spec that is only on a branch', () => {
  it('the default view does not list it, and docs-show at its commit answers absent-path', () => {
    fixture();
    const t = tree(null);
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
    expect(lists(t)).toBe(false);
    const { ref } = t as unknown as Tree;
    const shown = parseOneLine(runCcdDocs(h, [
      'docs-show', '--project', 'project-a', '--commit', ref.commit, '--ref', ref.served,
      '--section', 'specs', '--path', 'x-design.md', '--max-bytes', '65536',
    ]));
    expect(shown).toMatchObject({ ok: false, failure: 'absent-path' });
  });

  it('the branch view lists it', () => {
    fixture();
    const t = tree('branch-a');
    expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ref: { requested: 'branch-a' } });
    expect(lists(t)).toBe(true);
  });
});

describe('today: a link at a branch that was merged and deleted', () => {
  it('the branch view answers unresolved-ref with no way on; the default view lists the spec', () => {
    const main = fixture();
    h.git(main, 'merge', '-q', '--no-ff', '-m', 'merge branch-a', 'branch-a');
    h.git(main, 'push', '-q', 'origin', 'main');
    h.git(main, 'push', '-q', 'origin', '--delete', 'branch-a');
    h.git(main, 'branch', '-q', '-D', 'branch-a');

    const gone = tree('branch-a');
    expect(gone).toMatchObject({
      ok: false, failure: 'unresolved-ref',
      tried: [
        { ref: 'refs/heads/branch-a', result: 'absent' },
        { ref: 'refs/remotes/origin/branch-a', result: 'absent' },
      ],
    });
    expect(gone).not.toHaveProperty('resolved');
    expect(gone).not.toHaveProperty('hint');
    expect(gone).not.toHaveProperty('suggest');

    expect(lists(tree(null))).toBe(true);
  });
});
