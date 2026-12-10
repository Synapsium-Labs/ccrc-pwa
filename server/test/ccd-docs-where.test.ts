// docs-where: which branches of one project carry one docs path (spec 2026-12-02 section 2.1, plan step B2). Every
// end-to-end case runs the SHIPPED dispatcher in a fixture HOME through `runCcdDocs`, with the helper's git recorded at
// PATH level (`plantGitRecorder`). Units import the helper (`unitJson`) to lower a bound or to make one git call run
// out. Fixture commits are made by plumbing (`child`): a commit whose tree is its parent's with a few paths changed,
// at a chosen committer date, so tip order and last-touch order are set by the test and never by the wall clock.
// Fixtures use only `project-a`, `ws/a`, `ws/b` and neutral names.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { parseOneLine, plantGitRecorder, runCcdDocs, type DocsRun, type RecordedGitCall } from './ccdDocsHelpers.js';
import { docsHelperSource, pyLiteral, unitJson } from './docsHelperPy.js';
import {
  DOCS_VERBS, DOCS_WHERE_MAX_LISTED, DOCS_WHERE_MAX_REFS, DOCS_WHERE_MAX_SIDES, DOCS_WHERE_MAX_TOUCH,
} from '../../shared/docs.js';

const SPECS = 'docs/superpowers/specs';
const T0 = Math.floor(Date.now() / 1000) - 1_000_000;

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-docs-'); });
afterEach(() => { h.cleanup(); });

interface Carrier { name: string; served: string; commit: string; tip: number; touched: number | null }
interface Counts { refs: number; checked: number; unaddressable: number; sides: number; touched: number; unmeasured: number }
interface Where {
  v: 1; verb: string; ok: true; elapsedMs: number; project: string; section: string; path: string;
  default: { served: string; commit: string; carries: boolean } | null;
  carriers: Carrier[] | null; skipped: string | null; counts: Counts; bounded: boolean; shallow: boolean;
}
type Failed = { ok: false; failure: string };

// ---- fixtures: plumbing commits at chosen dates ----
const gitEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return { ...env, HOME: h.home, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 'T',
    GIT_COMMITTER_EMAIL: 't@x', ...extra };
};
const git = (dir: string, args: string[], o: { env?: NodeJS.ProcessEnv; input?: string } = {}): string =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: gitEnv(o.env), input: o.input }).trim();

interface Edit { path: string; body?: string; link?: string; remove?: true }
let seq = 0;
/** A commit on `parent` whose tree is the parent's with `edits` applied, committed at `ts` (Unix seconds). */
function child(dir: string, parent: string, edits: Edit[], ts?: number): string {
  seq += 1;
  const idx = path.join(h.home, `index-${seq}`);
  const env = { GIT_INDEX_FILE: idx };
  git(dir, ['read-tree', parent], { env });
  for (const e of edits) {
    if (e.remove === true) {
      git(dir, ['update-index', '--force-remove', '--', e.path], { env });
    } else {
      const mode = e.link !== undefined ? '120000' : '100644';
      const blob = git(dir, ['hash-object', '-w', '--stdin'], { input: e.link ?? e.body ?? `doc ${seq}\n` });
      git(dir, ['update-index', '--add', '--cacheinfo', `${mode},${blob},${e.path}`], { env });
    }
  }
  const tree = git(dir, ['write-tree'], { env });
  const dated = ts === undefined ? {} : { GIT_COMMITTER_DATE: `${ts} +0000`, GIT_AUTHOR_DATE: `${ts} +0000` };
  const c = git(dir, ['commit-tree', tree, '-p', parent, '-m', `c${seq}`], { env: dated });
  fs.rmSync(idx, { force: true });
  return c;
}
const setRefs = (dir: string, name: string, local: string | null, origin: string | null): void => {
  if (local !== null) git(dir, ['update-ref', `refs/heads/${name}`, local]);
  if (origin !== null) git(dir, ['update-ref', `refs/remotes/origin/${name}`, origin]);
};
const mainOf = (dir: string): string => git(dir, ['rev-parse', 'refs/heads/main']);
const spec = (p: string): string => `${SPECS}/${p}`;
const add = (p: string, body?: string): Edit => ({ path: spec(p), ...(body === undefined ? {} : { body }) });
const drop = (p: string): Edit => ({ path: spec(p), remove: true });

/** `project-a`, a repository with one commit and an origin, and a `project-0` before it under the same root. */
function twoProjects(): string {
  h.makeRepo('project-0');
  return h.makeRepo('project-a');
}

const asks = (p: string, project = 'project-a', section = 'specs'): string[] =>
  ['docs-where', '--project', project, '--section', section, '--path', p];
const run = (p: string, project = 'project-a'): DocsRun => runCcdDocs(h, asks(p, project));
const where = (p: string, project = 'project-a'): Where => {
  const o = parseOneLine(run(p, project));
  expect(o, JSON.stringify(o)).toMatchObject({ ok: true, verb: 'docs-where' });
  return o as unknown as Where;
};
const names = (w: Where): string[] => (w.carriers ?? []).map((c) => c.name);

/** A recorded call's subcommand and its arguments: what follows the hardened prefix's `-C <dir>`. */
const sub = (c: RecordedGitCall): string[] => c.argv.slice(c.argv.indexOf('-C') + 2);
const subs = (calls: RecordedGitCall[], verb: string): RecordedGitCall[] => calls.filter((c) => sub(c)[0] === verb);

/** The python every unit starts with: the argv `docs-where` is run with, from the fixture HOME's roots. */
const unitArgv = (p = 'x.md', project = 'project-a'): string[] => [
  'import json',
  'import os',
  "HOME = os.environ['HOME']",
  `ARGV = ['docs-where', os.path.join(HOME, 'projects'), os.path.join(HOME, 'worktrees'), os.path.join(HOME, '.cc-sessions'),`,
  `        '--project', ${JSON.stringify(project)}, '--section', 'specs', '--path', ${JSON.stringify(p)}]`,
];
const unitWhere = (pre: string[], p = 'x.md'): Where | Failed =>
  unitJson<Where | Failed>(h.home, [...unitArgv(p), ...pre, "out(json.loads(H.run(ARGV).decode('utf-8')))"].join('\n'));
const runsOut = (subcommand: string): string[] => [
  'class RunsOut(H.Sys):',
  '    def spawn(self, argv, *a, **k):',
  `        if ${JSON.stringify(subcommand)} in argv:`,
  "            return H.Spawned(rc=-15, out=b'', err=b'', timed_out=True, overflow=False)",
  '        return H.Sys.spawn(self, argv, *a, **k)',
  'H.SYS = RunsOut()',
];

/** `n` local-only branches `ws/1`..`ws/n`, each carrying `x.md`, tips `T0 + 10 i` (so `ws/n` is newest). */
function carriers(dir: string, n: number): void {
  const base = mainOf(dir);
  for (let i = 1; i <= n; i++) setRefs(dir, `ws/${i}`, child(dir, base, [add('x.md')], T0 + 10 * i), null);
}

describe('docs-where: what a branch carries (spec 2.1, acceptance A1, A2)', () => {
  it('A1: the second project, a spec on ws/a only (local == origin): one carrier, served from the ref view\'s side', () => {
    const dir = twoProjects();
    const c = child(dir, mainOf(dir), [add('x-design.md', '# X\n')], T0);
    setRefs(dir, 'ws/a', c, c);
    const w = where('x-design.md');
    expect(w).toMatchObject({ v: 1, verb: 'docs-where', ok: true, project: 'project-a', section: 'specs', path: 'x-design.md',
      skipped: null, bounded: false });
    expect(w.default).toEqual({ served: 'refs/remotes/origin/main', commit: mainOf(dir), carries: false });
    expect(w.carriers).toEqual([{ name: 'ws/a', served: 'refs/heads/ws/a', commit: c, tip: T0, touched: T0 }]);
    expect(Object.keys(w)).toEqual(['v', 'verb', 'ok', 'elapsedMs', 'project', 'section', 'path', 'default', 'carriers',
      'skipped', 'counts', 'bounded', 'shallow']);
    expect(w.counts).toEqual({ refs: 4, checked: 4, unaddressable: 0, sides: 0, touched: 1, unmeasured: 0 });
    expect(w.shallow).toBe(false);
  });

  it('A2: ws/b touched the path last, ws/a has the newer tip: ws/b first', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const a1 = child(dir, base, [add('x.md')], T0 + 10);
    const a2 = child(dir, a1, [add('other.md')], T0 + 500);
    const b1 = child(dir, base, [add('x.md')], T0 + 100);
    setRefs(dir, 'ws/a', a2, null);
    setRefs(dir, 'ws/b', b1, null);
    const w = where('x.md');
    expect(names(w)).toEqual(['ws/b', 'ws/a']);
    expect(w.carriers).toEqual([
      { name: 'ws/b', served: 'refs/heads/ws/b', commit: b1, tip: T0 + 100, touched: T0 + 100 },
      { name: 'ws/a', served: 'refs/heads/ws/a', commit: a2, tip: T0 + 500, touched: T0 + 10 },
    ]);
  });

  it('with equal last touch the newer tip goes first, then the name', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const x = child(dir, base, [add('x.md')], T0 + 10);
    setRefs(dir, 'ws/b', child(dir, x, [add('o1.md')], T0 + 20), null);
    setRefs(dir, 'ws/a', child(dir, x, [add('o2.md')], T0 + 30), null);
    setRefs(dir, 'ws/c', child(dir, x, [add('o3.md')], T0 + 20), null);
    expect(names(where('x.md'))).toEqual(['ws/a', 'ws/b', 'ws/c']);
  });
});

describe('docs-where: the served side decides (spec 2.1 step 5)', () => {
  // [shape, what each side holds, the served side or null when the row must not appear]
  type Setup = (dir: string, base: string) => { local: string | null; origin: string | null };
  const cases: [string, Setup, 'local' | 'origin' | null][] = [
    ['local-only, carrying', (d, b) => ({ local: child(d, b, [add('x.md')], T0 + 5), origin: null }), 'local'],
    ['origin-only, carrying', (d, b) => ({ local: null, origin: child(d, b, [add('x.md')], T0 + 5) }), 'origin'],
    ['equal, carrying', (d, b) => { const c = child(d, b, [add('x.md')], T0 + 5); return { local: c, origin: c }; }, 'local'],
    ['local ahead, only the local side carries', (d, b) => {
      const o = child(d, b, [], T0 + 5);
      return { local: child(d, o, [add('x.md')], T0 + 6), origin: o };
    }, 'local'],
    ['local ahead, only the origin side carries (the local tip dropped it)', (d, b) => {
      const o = child(d, b, [add('x.md')], T0 + 5);
      return { local: child(d, o, [drop('x.md')], T0 + 6), origin: o };
    }, null],
    ['local behind, only the local side carries (the origin tip dropped it)', (d, b) => {
      const l = child(d, b, [add('x.md')], T0 + 5);
      return { local: l, origin: child(d, l, [drop('x.md')], T0 + 6) };
    }, null],
    ['local behind, only the origin side carries', (d, b) => {
      const l = child(d, b, [], T0 + 5);
      return { local: l, origin: child(d, l, [add('x.md')], T0 + 6) };
    }, 'origin'],
    ['diverged, only the local side carries', (d, b) => ({
      local: child(d, b, [add('x.md')], T0 + 5), origin: child(d, b, [], T0 + 6) }), 'local'],
    ['diverged, only the origin side carries', (d, b) => ({
      local: child(d, b, [], T0 + 5), origin: child(d, b, [add('x.md')], T0 + 6) }), null],
  ];
  it.each(cases)('%s', (_label, setup, servedSide) => {
    const dir = twoProjects();
    const sides = setup(dir, mainOf(dir));
    setRefs(dir, 'branch-a', sides.local, sides.origin);
    const w = where('x.md');
    if (servedSide === null) {
      expect(w.carriers).toEqual([]);
      return;
    }
    const commit = servedSide === 'local' ? sides.local : sides.origin;
    expect(w.carriers).toHaveLength(1);
    expect(w.carriers![0]).toMatchObject({
      name: 'branch-a', commit,
      served: servedSide === 'local' ? 'refs/heads/branch-a' : 'refs/remotes/origin/branch-a',
    });
  });

  it('a local-behind name costs one ancestry check, counted, and an equal one costs none', () => {
    const dir = twoProjects();
    const l = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'branch-a', l, child(dir, l, [add('x.md')], T0 + 6));
    setRefs(dir, 'branch-b', l, l);
    const w = where('x.md');
    expect(w.counts.sides).toBe(1);
    expect(names(w).sort()).toEqual(['branch-a', 'branch-b']);
  });

  it('an unaddressable name carrying the path is not listed and is counted', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    setRefs(dir, 'ws/a', child(dir, base, [add('x.md')], T0 + 5), null);
    setRefs(dir, 'ws/_hidden', child(dir, base, [add('x.md')], T0 + 6), null);
    const w = where('x.md');
    expect(names(w)).toEqual(['ws/a']);
    expect(w.counts).toMatchObject({ refs: 3, checked: 3, unaddressable: 1 });
  });

  it('an origin/<rest> name with no local branch is served from refs/remotes/origin/<rest> (resolve_bare\'s arm)', () => {
    // Only origin/origin/foo carries: ?ref=origin/foo serves origin/foo, which does not, so it is not listed.
    const dir = twoProjects();
    const base = mainOf(dir);
    setRefs(dir, 'foo', null, child(dir, base, [], T0 + 5));
    setRefs(dir, 'origin/foo', null, child(dir, base, [add('x.md')], T0 + 6));
    expect(where('x.md').carriers).toEqual([]);
  });

  it('an origin/<rest> name whose refs/remotes/origin/<rest> carries is listed with that served ref', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const c = child(dir, base, [add('x.md')], T0 + 5);
    setRefs(dir, 'foo', null, c);
    setRefs(dir, 'origin/foo', null, child(dir, base, [], T0 + 6));
    const w = where('x.md');
    expect(w.carriers!.map((r) => [r.name, r.served, r.commit]).sort()).toEqual([
      ['foo', 'refs/remotes/origin/foo', c], ['origin/foo', 'refs/remotes/origin/foo', c]]);
  });

  it('origin/HEAD is not a ref of the count', () => {
    const dir = twoProjects();
    expect(git(dir, ['symbolic-ref', 'refs/remotes/origin/HEAD'])).toBe('refs/remotes/origin/main');
    const w = where('x.md');
    expect(w.counts).toEqual({ refs: 2, checked: 2, unaddressable: 0, sides: 0, touched: 0, unmeasured: 0 });
    expect(w.carriers).toEqual([]);
  });

  it('a symlink at the path never carries', () => {
    const dir = twoProjects();
    setRefs(dir, 'ws/a', child(dir, mainOf(dir), [{ path: spec('x.md'), link: 'real.md' }], T0 + 5), null);
    const w = where('x.md');
    expect(w.carriers).toEqual([]);
    expect(w.skipped).toBeNull();
  });

  it('a path that is a directory on a branch does not carry', () => {
    const dir = twoProjects();
    setRefs(dir, 'ws/a', child(dir, mainOf(dir), [add('x.md/inner.md')], T0 + 5), null);
    expect(where('x.md').carriers).toEqual([]);
  });
});

describe('docs-where: the default view (spec 2.1 steps 2 and 4)', () => {
  it('when the default carries: carriers null, skipped set, no ancestry and no touch read made', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const p = child(dir, base, [add('x.md')], T0 + 5);
    setRefs(dir, 'main', p, p);
    setRefs(dir, 'ws/a', child(dir, p, [add('o.md')], T0 + 6), null);
    const rec = plantGitRecorder(h.home);
    const w = where('x.md');
    expect(w.default).toEqual({ served: 'refs/remotes/origin/main', commit: p, carries: true });
    expect(w.carriers).toBeNull();
    expect(w.skipped).toBe('default-carries');
    expect(w.counts).toMatchObject({ sides: 0, touched: 0 });
    expect(w.bounded).toBe(false);
    const calls = rec.calls();
    expect(calls.length).toBeGreaterThan(0);
    // The where code itself makes no ancestry and no touch read; here the default's sides are equal, so
    // resolve_default makes none either.
    for (const verb of ['log', 'merge-base', 'rev-list']) expect(subs(calls, verb), verb).toEqual([]);
  });

  it('when the default carries and its local side is ahead of origin: no log; any ancestry read is resolve_default\'s own', () => {
    const dir = twoProjects();
    const p = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'main', child(dir, p, [add('o.md')], T0 + 6), p);
    setRefs(dir, 'ws/a', child(dir, p, [add('o2.md')], T0 + 7), null);
    const rec = plantGitRecorder(h.home);
    const w = where('x.md');
    expect(w.default).toMatchObject({ served: 'refs/remotes/origin/main', commit: p, carries: true });
    expect(w.carriers).toBeNull();
    expect(w.skipped).toBe('default-carries');
    expect(w.counts).toMatchObject({ sides: 0, touched: 0 });
    const calls = rec.calls();
    expect(subs(calls, 'log')).toEqual([]);
    rec.reset();
    expect(parseOneLine(runCcdDocs(h, ['docs-tree', '--project', 'project-a']))).toMatchObject({ ok: true });
    const tree = rec.calls();
    const shape = (cs: RecordedGitCall[], verb: string): string[][] => subs(cs, verb).map(sub);
    // docs-tree's default view may read the counterpart more than once; every read docs-where made is one of those.
    for (const verb of ['merge-base', 'rev-list']) {
      for (const s of shape(calls, verb)) expect(shape(tree, verb), verb).toContainEqual(s);
    }
    expect(subs(calls, 'merge-base').length + subs(calls, 'rev-list').length).toBeGreaterThan(0);
  });

  it('when no default branch resolves: default null, and the verb still answers ok with its carriers', () => {
    const dir = twoProjects();
    const c = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    git(dir, ['remote', 'remove', 'origin']);
    git(dir, ['branch', '-m', 'main', 'trunk']);
    setRefs(dir, 'ws/a', c, null);
    const w = where('x.md');
    expect(w.default).toBeNull();
    expect(names(w)).toEqual(['ws/a']);
    expect(w.skipped).toBeNull();
  });
});

describe('docs-where: the bounds (spec 5)', () => {
  it('the Python bounds equal shared/docs.ts, each its own literal, and the deadline row is 8 s', () => {
    const src = docsHelperSource();
    expect(pyLiteral(src, 'DOCS_WHERE_MAX_REFS')).toBe(String(DOCS_WHERE_MAX_REFS));
    expect(pyLiteral(src, 'DOCS_WHERE_MAX_SIDES')).toBe(String(DOCS_WHERE_MAX_SIDES));
    expect(pyLiteral(src, 'DOCS_WHERE_MAX_TOUCH')).toBe(String(DOCS_WHERE_MAX_TOUCH));
    expect(pyLiteral(src, 'DOCS_WHERE_MAX_LISTED')).toBe(String(DOCS_WHERE_MAX_LISTED));
    expect([DOCS_WHERE_MAX_REFS, DOCS_WHERE_MAX_SIDES, DOCS_WHERE_MAX_TOUCH, DOCS_WHERE_MAX_LISTED]).toEqual([4000, 16, 8, 12]);
    expect(DOCS_VERBS).toContain('docs-where');
    expect(unitJson<number>(h.home, "out(H.HELPER_DEADLINE_S['docs-where'])")).toBe(8);
  });

  it('refs: only the newest DOCS_WHERE_MAX_REFS tips are checked, and the answer says it was cut', () => {
    const dir = twoProjects();
    carriers(dir, 4);
    const w = unitWhere(['H.DOCS_WHERE_MAX_REFS = 4']) as Where;
    // main and origin/main (now), then ws/4, ws/3, ws/2, ws/1 by tip: the newest four are the two mains, ws/4, ws/3.
    expect(w.counts).toMatchObject({ refs: 6, checked: 4 });
    expect(w.bounded).toBe(true);
    expect(names(w)).toEqual(['ws/4', 'ws/3']);
  });

  it('refs: nothing cut, nothing bounded', () => {
    const dir = twoProjects();
    carriers(dir, 4);
    const w = where('x.md');
    expect(w.counts).toMatchObject({ refs: 6, checked: 6 });
    expect(w.bounded).toBe(false);
    expect(names(w)).toEqual(['ws/4', 'ws/3', 'ws/2', 'ws/1']);
  });

  // W90: when the refs are cut, a name's other side may fall past the cut. The ref view reads every ref of the name, so
  // the answer reads the sides past the cut too (at most one more cat-file batch, only when a side or target lies past the
  // cut, which also reads the ref an origin/<rest> name with no local side serves), never serving a side it did not look at.
  /** `n` names X1..Xn, each diverged: the origin side is new and carries x.md (checked), the local side is old and lacks
   *  it. With the cap at n + 2 the two mains and the n origin sides are checked and every local side is past the cut. */
  function oldLocalNewOrigin(dir: string, n: number): void {
    const base = mainOf(dir);
    for (let i = 1; i <= n; i++) {
      setRefs(dir, `X${i}`, child(dir, base, [], T0 + i), child(dir, base, [add('x.md')], T0 + 100 + i));
    }
  }
  const countCap = (n: number): string[] => [`H.DOCS_WHERE_MAX_REFS = ${n}`];

  it('refs cut: a name whose old local side lacks the path is not listed from its origin side (the ref view serves local)', () => {
    const dir = twoProjects();
    oldLocalNewOrigin(dir, 1);
    expect(names(where('x.md'))).toEqual([]);   // CONTROL: nothing cut, the same fixture does not list it
    const w = unitWhere(countCap(3)) as Where;
    expect(w.counts).toMatchObject({ refs: 4, checked: 3 });
    expect(w.bounded).toBe(true);
    expect(names(w)).toEqual([]);
  });

  it('refs cut: an old local side that is an ancestor of origin\'s is behind, so the origin side is served and listed', () => {
    const dir = twoProjects();
    const l = child(dir, mainOf(dir), [], T0 + 1);
    const o = child(dir, l, [add('x.md')], T0 + 100);
    setRefs(dir, 'X1', l, o);
    const w = unitWhere(countCap(3)) as Where;
    expect(w.bounded).toBe(true);
    expect(w.carriers).toEqual([{ name: 'X1', served: 'refs/remotes/origin/X1', commit: o, tip: T0 + 100, touched: T0 + 100 }]);
  });

  it('refs cut: a local branch named origin/foo past the cut serves itself, not origin\'s foo', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    setRefs(dir, 'foo', null, child(dir, base, [add('x.md')], T0 + 100));
    git(dir, ['update-ref', 'refs/remotes/origin/origin/foo', child(dir, base, [], T0 + 90)]);
    git(dir, ['update-ref', 'refs/heads/origin/foo', child(dir, base, [], T0 + 10)]);
    expect(names(where('x.md'))).toEqual(['foo']);   // CONTROL: nothing cut, the same fixture lists foo only
    const w = unitWhere(countCap(4)) as Where;
    expect(w.counts).toMatchObject({ refs: 5, checked: 4 });
    expect(w.bounded).toBe(true);
    expect(names(w)).toEqual(['foo']);
  });

  it('refs cut: a name origin/foo with no local side serves origin\'s foo past the cut', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const o = child(dir, base, [add('x.md')], T0 + 10);
    setRefs(dir, 'foo', null, o);
    git(dir, ['update-ref', 'refs/remotes/origin/origin/foo', child(dir, base, [], T0 + 90)]);
    expect(names(where('x.md')).sort()).toEqual(['foo', 'origin/foo']);   // CONTROL: nothing cut, both names open
    const w = unitWhere(countCap(3)) as Where;
    expect(w.counts).toMatchObject({ refs: 4, checked: 3 });
    expect(w.bounded).toBe(true);
    expect(w.carriers).toEqual([{ name: 'origin/foo', served: 'refs/remotes/origin/foo', commit: o, tip: T0 + 10, touched: T0 + 10 }]);
  });

  it('refs cut: one more cat-file batch, and none when nothing is cut', () => {
    const dir = twoProjects();
    oldLocalNewOrigin(dir, 2);
    const rec = plantGitRecorder(h.home);
    where('x.md');
    expect(subs(rec.calls(), 'cat-file')).toHaveLength(1);
    const rec2 = plantGitRecorder(h.home);
    expect((unitWhere(countCap(4)) as Where).counts).toMatchObject({ refs: 6, checked: 4 });
    expect(subs(rec2.calls(), 'cat-file')).toHaveLength(2);   // one batch for both names, not one per name
  });

  it('refs cut: the extra read runs out like the first: git-timeout at cat-file, no partial list', () => {
    const dir = twoProjects();
    oldLocalNewOrigin(dir, 1);
    const secondRunsOut = [
      'class SecondRunsOut(H.Sys):',
      '    n = 0',
      '    def spawn(self, argv, *a, **k):',
      "        if 'cat-file' in argv:",
      '            self.n += 1',
      '            if self.n == 2:',
      "                return H.Spawned(rc=-15, out=b'', err=b'', timed_out=True, overflow=False)",
      '        return H.Sys.spawn(self, argv, *a, **k)',
      'H.SYS = SecondRunsOut()',
    ];
    const w = unitWhere([...countCap(3), ...secondRunsOut]);
    expect(w).toMatchObject({ ok: false, failure: 'git-timeout', step: 'cat-file' });
    expect('carriers' in w).toBe(false);
    expect(unitWhere(secondRunsOut)).toMatchObject({ ok: true });   // CONTROL: nothing cut, no second batch to run out
  });

  /** `n` names whose sides diverge, the local side carrying: each costs one ancestry check. */
  function diverged(dir: string, n: number): void {
    const base = mainOf(dir);
    for (let i = 1; i <= n; i++) {
      setRefs(dir, `d${i}`, child(dir, base, [add('x.md')], T0 + 10 * i), child(dir, base, [], T0 + 10 * i - 1));
    }
  }

  it('sides: every differing two-sided name is checked under the cap, served from the local side when diverged', () => {
    const dir = twoProjects();
    diverged(dir, 4);
    const w = where('x.md');
    expect(w.counts.sides).toBe(4);
    expect(w.bounded).toBe(false);
    expect(w.carriers!.map((c) => c.served)).toEqual(['refs/heads/d4', 'refs/heads/d3', 'refs/heads/d2', 'refs/heads/d1']);
  });

  it('sides: past DOCS_WHERE_MAX_SIDES the checks stop, the rows held stay, and the answer is bounded', () => {
    const dir = twoProjects();
    diverged(dir, 4);
    const rec = plantGitRecorder(h.home);
    const w = unitWhere(['H.DOCS_WHERE_MAX_SIDES = 2']) as Where;
    expect(w.counts.sides).toBe(2);
    expect(w.bounded).toBe(true);
    expect(names(w)).toEqual(['d4', 'd3']);
    // A diverged pair is two merge-base reads (ours behind theirs, then theirs behind ours), so two checks are four.
    expect(subs(rec.calls(), 'merge-base')).toHaveLength(4);
  });

  it('sides: at the cap only a name that needs a check is skipped; a later single-sided carrier is still listed', () => {
    const dir = twoProjects();
    diverged(dir, 2);
    setRefs(dir, 'single', child(dir, mainOf(dir), [add('x.md')], T0 + 1), null);
    const w = unitWhere(['H.DOCS_WHERE_MAX_SIDES = 1']) as Where;
    expect(w.counts.sides).toBe(1);
    expect(w.bounded).toBe(true);
    expect(names(w)).toEqual(['d2', 'single']);
  });

  it('sides: a differing two-sided name where neither side carries costs no check', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    setRefs(dir, 'plain', child(dir, base, [], T0 + 5), child(dir, base, [], T0 + 6));
    const w = where('x.md');
    expect(w.counts.sides).toBe(0);
    expect(w.bounded).toBe(false);
  });

  // F2: a name whose two sides differ and whose relation was NOT measured (a shallow repository, a git call that ran out)
  // makes the answer bounded. In a shallow repository the ref view cannot compare either and serves the local side, so the
  // name is listed by that side; in any other it compares again and may serve either side, so the name is listed only when
  // both sides carry the path.
  /** A name whose sides differ: the local side lacks the path, the origin side carries it. A measured relation (origin
   *  ahead) serves origin, so the name is listed. Unmeasured it is not: a shallow repository serves the local side, which
   *  lacks it, and in any other not both sides carry it. */
  function originCarriesOnly(dir: string): void {
    const l = child(dir, mainOf(dir), [], T0 + 5);
    setRefs(dir, 'branch-a', l, child(dir, l, [add('x.md')], T0 + 6));
  }

  it('unmeasured: a measured relation is not bounded and counts none (control)', () => {
    const dir = twoProjects();
    originCarriesOnly(dir);
    const w = where('x.md');
    expect(names(w)).toEqual(['branch-a']);
    expect(w).toMatchObject({ bounded: false, shallow: false, counts: { sides: 1, unmeasured: 0 } });
  });

  it('unmeasured, not shallow: a merge-base that ran out is counted, the answer is bounded, and the name is not listed (not both sides carry)', () => {
    const dir = twoProjects();
    originCarriesOnly(dir);
    const w = unitWhere(runsOut('merge-base')) as Where;
    expect(w.ok).toBe(true);
    expect(w.carriers).toEqual([]);
    expect(w.bounded).toBe(true);
    expect(w.shallow).toBe(false);
    expect(w.counts.unmeasured).toBe(1);
  });

  // Fix round 2 F1: in a repository that is not shallow the ref view compares again under its own deadline, and may read
  // "behind" and serve origin's side. So an unmeasured name is listed only when both sides carry: either side then opens.
  it('unmeasured, not shallow: local carries, origin is a child that removes it: not listed, counted, bounded', () => {
    const dir = twoProjects();
    const l = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'branch-a', l, child(dir, l, [drop('x.md')], T0 + 6));
    const measured = where('x.md');   // CONTROL: measured, origin is ahead, the ref view serves origin, which lacks it
    expect(measured.carriers).toEqual([]);
    expect(measured.counts.unmeasured).toBe(0);
    const w = unitWhere(runsOut('merge-base')) as Where;
    expect(w.ok).toBe(true);
    expect(w.carriers).toEqual([]);
    expect(w).toMatchObject({ bounded: true, shallow: false, counts: { sides: 1, unmeasured: 1 } });
  });

  it('unmeasured, not shallow: both sides carry: still listed (either side the ref view serves opens), bounded', () => {
    const dir = twoProjects();
    const l = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'branch-a', l, child(dir, l, [add('x.md', 'changed on origin\n')], T0 + 6));
    const w = unitWhere(runsOut('merge-base')) as Where;
    expect(w.ok).toBe(true);
    expect(names(w)).toEqual(['branch-a']);
    expect(w).toMatchObject({ bounded: true, shallow: false, counts: { sides: 1, unmeasured: 1 } });
  });

  /** `project-a` as a `--depth 1` clone of a two-commit origin repository (`project-0`). */
  function shallowProject(): string {
    const origin = h.makeRepo('project-0');
    git(origin, ['commit', '-q', '--allow-empty', '-m', 'second']);
    git(origin, ['push', '-q', 'origin', 'main']);
    const dir = path.join(h.home, 'projects', 'project-a');
    git(h.home, ['clone', '-q', '--depth', '1', `file://${path.join(h.home, 'origins', 'project-0.git')}`, dir]);
    expect(git(dir, ['rev-parse', '--is-shallow-repository'])).toBe('true');   // CONTROL: the clone really is shallow
    return dir;
  }

  it('unmeasured: a shallow repository cannot compare a name\'s two sides: counted, bounded, shallow, and not listed', () => {
    const dir = shallowProject();
    originCarriesOnly(dir);
    const w = where('x.md');
    expect(w.carriers).toEqual([]);
    expect(w.bounded).toBe(true);
    expect(w.shallow).toBe(true);
    expect(w.counts.unmeasured).toBe(1);
  });

  it('unmeasured: a shallow repository with the local side carrying still lists it, and says the answer is bounded', () => {
    const dir = shallowProject();
    const l = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'branch-a', l, child(dir, mainOf(dir), [], T0 + 6));
    const w = where('x.md');
    expect(names(w)).toEqual(['branch-a']);
    expect(w).toMatchObject({ bounded: true, shallow: true, counts: { unmeasured: 1 } });
  });

  it('unmeasured: an equal pair in a shallow repository needs no comparison and is not unmeasured', () => {
    const dir = shallowProject();
    const c = child(dir, mainOf(dir), [add('x.md')], T0 + 5);
    setRefs(dir, 'branch-a', c, c);
    const w = where('x.md');
    expect(names(w)).toEqual(['branch-a']);
    expect(w).toMatchObject({ bounded: false, shallow: true, counts: { unmeasured: 0 } });
  });

  it('listed: at most DOCS_WHERE_MAX_LISTED rows, the newest tips, and the answer is bounded when a carrier remains', () => {
    const dir = twoProjects();
    carriers(dir, 4);
    const w = unitWhere(['H.DOCS_WHERE_MAX_LISTED = 2']) as Where;
    expect(names(w)).toEqual(['ws/4', 'ws/3']);
    expect(w.bounded).toBe(true);
  });

  it('listed: a full list with no carrier left unexamined is not bounded', () => {
    const dir = twoProjects();
    carriers(dir, 2);
    const w = unitWhere(['H.DOCS_WHERE_MAX_LISTED = 2']) as Where;
    expect(names(w)).toEqual(['ws/2', 'ws/1']);
    expect(w.bounded).toBe(false);
  });

  it('touch: only the newest DOCS_WHERE_MAX_TOUCH rows get a last-touch read; the rest are null and sort last', () => {
    const dir = twoProjects();
    carriers(dir, 4);
    const w = unitWhere(['H.DOCS_WHERE_MAX_TOUCH = 2']) as Where;
    expect(w.counts.touched).toBe(2);
    expect(w.bounded).toBe(true);
    expect(w.carriers!.map((c) => [c.name, c.touched])).toEqual([
      ['ws/4', T0 + 40], ['ws/3', T0 + 30], ['ws/2', null], ['ws/1', null]]);
  });

  it('touch: a read that fails leaves the row null and the answer ok and bounded', () => {
    const dir = twoProjects();
    carriers(dir, 2);
    const w = unitWhere(runsOut('log')) as Where;
    expect(w.ok).toBe(true);
    expect(w.carriers!.map((c) => c.touched)).toEqual([null, null]);
    expect(w.bounded).toBe(true);
    expect(w.counts.touched).toBeGreaterThan(0);
  });

  it('the probe: a git call that runs out is git-timeout, never an empty answer', () => {
    const dir = twoProjects();
    carriers(dir, 1);
    expect(unitWhere(runsOut('cat-file'))).toMatchObject({ ok: false, failure: 'git-timeout', step: 'cat-file' });
    expect(unitWhere(runsOut('for-each-ref'))).toMatchObject({ ok: false, failure: 'git-timeout' });
  });

  it('a batch that answers another number of lines than it was asked is git-failed', () => {
    const dir = twoProjects();
    carriers(dir, 1);
    const shortBatch = [
      'class ShortBatch(H.Sys):',
      '    def spawn(self, argv, *a, **k):',
      "        if 'cat-file' in argv:",
      "            return H.Spawned(rc=0, out=b'100644 blob\\n', err=b'', timed_out=False, overflow=False)",
      '        return H.Sys.spawn(self, argv, *a, **k)',
      'H.SYS = ShortBatch()',
    ];
    expect(unitWhere(shortBatch)).toMatchObject({ ok: false, failure: 'git-failed', step: 'cat-file' });
  });

  it('a git that fails the probe is git-failed', () => {
    const dir = twoProjects();
    carriers(dir, 1);
    plantGitRecorder(h.home, { failWhen: ['--batch-check'] });
    const o = parseOneLine(run('x.md'));
    expect(o).toMatchObject({ ok: false, failure: 'git-failed', step: 'cat-file' });
  });
});

describe('docs-where: the argv boundary (spec 2.1)', () => {
  const REFUSED: [string, string[]][] = [
    ['a seventh token', [...asks('x.md'), 'extra']],
    ['too few tokens', ['docs-where', '--project', 'project-a', '--section', 'specs']],
    ['the flags out of order', ['docs-where', '--section', 'specs', '--project', 'project-a', '--path', 'x.md']],
    ['--ref added', [...asks('x.md'), '--ref', 'main']],
    ['--commit in place of --section', ['docs-where', '--project', 'project-a', '--commit', 'a'.repeat(40), '--path', 'x.md']],
    ['--ref in place of --section', ['docs-where', '--project', 'project-a', '--ref', 'main', '--path', 'x.md']],
  ];
  it.each(REFUSED)('%s: ccd\'s usage refusal, rc != 0, an empty stdout and no git call', (_label, argv) => {
    const rec = plantGitRecorder(h.home);
    const r = runCcdDocs(h, argv);
    expect(r.code).not.toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/usage: ccd docs-where/);
    expect(rec.calls()).toEqual([]);
  });

  const BAD: [string, string[], string][] = [
    ['a flag in place of the project', ['docs-where', '--project', '--section', '--section', 'specs', '--path', 'x.md'], 'bad-project'],
    ['a flag in place of the section', ['docs-where', '--project', 'project-a', '--section', '--path', '--path', 'x.md'], 'bad-section'],
    ['a path that is a flag', asks('--path'), 'bad-path'],
    ['a path beginning with a dash', asks('-x.md'), 'bad-path'],
    ['a path beginning with a dash below a directory is fine only if it is not the first byte', asks('-'), 'bad-path'],
    ['an empty project', asks('x.md', ''), 'bad-project'],
    ['an empty section', asks('x.md', 'project-a', ''), 'bad-section'],
    ['an empty path', asks(''), 'bad-path'],
    ['a path holding a newline', asks('a\nb.md'), 'bad-path'],
    ['a section outside the six', asks('x.md', 'project-a', 'secrets'), 'bad-section'],
    ['a path with a parent segment', asks('../x.md'), 'bad-path'],
  ];
  it.each(BAD)('%s: one bad-* line and no git call', (_label, argv, word) => {
    twoProjects();
    const rec = plantGitRecorder(h.home);
    const o = parseOneLine(runCcdDocs(h, argv));
    expect(o).toMatchObject({ v: 1, verb: 'docs-where', ok: false, failure: word });
    expect(rec.calls()).toEqual([]);
  });

  it('the shape and every value are refused BEFORE discovery: a project that does not exist never reaches unknown-project', () => {
    const rec = plantGitRecorder(h.home);
    // (a) a wrong-shape argv: the usage refusal, with an empty stdout
    const seventh = runCcdDocs(h, [...asks('x.md', 'no-such'), 'extra']);
    expect(seventh.code).not.toBe(0);
    expect(seventh.stdout).toBe('');
    expect(seventh.stderr).toMatch(/usage: ccd docs-where/);
    // (a) a flag in a value slot: a bad-* word, not unknown-project
    const flagSlot = parseOneLine(runCcdDocs(h, ['docs-where', '--project', 'no-such', '--section', '--path', '--path', 'x.md']));
    expect(flagSlot).toMatchObject({ ok: false, failure: 'bad-section' });
    // (b) a path value beginning with a dash: bad-path, before discovery
    const dash = parseOneLine(runCcdDocs(h, asks('-x.md', 'no-such')));
    expect(dash).toMatchObject({ ok: false, failure: 'bad-path' });
    expect(rec.calls()).toEqual([]);
  });

  it('an unknown project is the discovery word, not a git read', () => {
    const rec = plantGitRecorder(h.home);
    expect(parseOneLine(runCcdDocs(h, asks('x.md', 'no-such')))).toMatchObject({ ok: false, failure: 'unknown-project' });
    expect(subs(rec.calls(), 'for-each-ref')).toEqual([]);
  });
});

describe('docs-where: the path reaches git only as stdin and as a literal pathspec', () => {
  it('cat-file takes the path on stdin; log takes it once, after --, under --literal-pathspecs', () => {
    const dir = twoProjects();
    setRefs(dir, 'ws/a', child(dir, mainOf(dir), [add('x.md')], T0 + 5), null);
    const rec = plantGitRecorder(h.home);
    expect(names(where('x.md'))).toEqual(['ws/a']);
    const calls = rec.calls();
    const pathspec = spec('x.md');
    const batch = subs(calls, 'cat-file');
    expect(batch).toHaveLength(1);
    expect(sub(batch[0]!)).toEqual(['cat-file', '--batch-check=%(objectmode) %(objecttype)']);
    const logs = subs(calls, 'log');
    expect(logs).toHaveLength(1);
    const lg = logs[0]!;
    expect(lg.argv).toContain('--literal-pathspecs');
    expect(lg.argv.indexOf('--literal-pathspecs')).toBeLessThan(lg.argv.indexOf('-C'));
    expect(sub(lg).slice(-2)).toEqual(['--', pathspec]);
    expect(sub(lg).slice(0, 3)).toEqual(['log', '-1', '--format=%ct']);
    for (const c of calls) {
      for (const [i, a] of c.argv.entries()) {
        if (c === lg && i === c.argv.length - 1) continue;
        expect(a.includes('x.md'), `${c.argv.join(' ')}`).toBe(false);
      }
    }
  });

  it('a path holding * matches only a file of that name: the last touch is read literally', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const star = child(dir, base, [add('a*.md')], T0 + 10);
    const both = child(dir, star, [add('ab.md')], T0 + 100);
    setRefs(dir, 'ws/a', both, null);
    setRefs(dir, 'ws/b', child(dir, base, [add('ab.md')], T0 + 50), null);
    const w = where('a*.md');
    expect(names(w)).toEqual(['ws/a']);
    expect(w.carriers![0]).toMatchObject({ tip: T0 + 100, touched: T0 + 10 });
  });

  it('a colon in the path is admitted by git_argv\'s colon exemption for the pathspec and matched literally', () => {
    const dir = twoProjects();
    const base = mainOf(dir);
    const lit = child(dir, base, [add(':(top)x.md')], T0 + 10);
    setRefs(dir, 'ws/a', child(dir, lit, [add('x.md')], T0 + 100), null);
    const w = where(':(top)x.md');
    expect(w.carriers![0]).toMatchObject({ name: 'ws/a', touched: T0 + 10 });
  });
});

describe('docs-where: the dispatcher and the capability', () => {
  it('ccd caps lists the verb and the token', () => {
    const r = runCcdDocs(h, ['caps']);
    const lines = r.stdout.split('\n');
    expect(lines).toContain('docs-where');
    expect(lines).toContain('docs-where-v1');
  });

  it('the Docs helper knows the verb', () => {
    expect(unitJson<string[]>(h.home, 'out(sorted(H.VERBS))')).toContain('docs-where');
  });
});
