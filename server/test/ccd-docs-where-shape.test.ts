// The cross-layer case of docs-where (W88 fix round 1, F1): the answer the SHIPPED `ccd docs-where` writes for a fixture
// repository, passed through the server's own shape check (`docsAnswerShape`, the check the adapter and the route believe
// an answer by). The two halves were each pinned apart (ccd-docs-where.test.ts lists what ccd lists; docs-source-where
// builds the answers it believes by hand), and a name that ccd lists and the server refuses sat between them: the origin/
// arm of `resolve_bare`. Here every arm of a name's resolution is one branch of ONE repository, so a name ccd learns to list
// that the shape check refuses is a red case, not a 502 on a person's page.
// Fixtures use only `project-a`, `branch-*` and neutral names; commits are plumbing, at chosen dates (as ccd-docs-where).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { parseOneLine, runCcdDocs } from './ccdDocsHelpers.js';
import { docsAnswerShape } from '../src/docs/policy.js';

const SPECS = 'docs/superpowers/specs';
const T0 = Math.floor(Date.now() / 1000) - 1_000_000;

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-docs-shape-'); });
afterEach(() => { h.cleanup(); });

const gitEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return { ...env, HOME: h.home, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 'T',
    GIT_COMMITTER_EMAIL: 't@x', ...extra };
};
const git = (dir: string, args: string[], o: { env?: NodeJS.ProcessEnv; input?: string } = {}): string =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: gitEnv(o.env), input: o.input }).trim();

let seq = 0;
/** A commit on `parent` with the tree of `parent`, plus (`withPath`) or minus nothing: the path added at `ts`. */
function child(dir: string, parent: string, withPath: boolean, ts: number): string {
  seq += 1;
  const idx = path.join(h.home, `shape-index-${seq}`);
  const env = { GIT_INDEX_FILE: idx };
  git(dir, ['read-tree', parent], { env });
  if (withPath) {
    const blob = git(dir, ['hash-object', '-w', '--stdin'], { input: `doc ${seq}\n` });
    git(dir, ['update-index', '--add', '--cacheinfo', `100644,${blob},${SPECS}/x.md`], { env });
  }
  const tree = git(dir, ['write-tree'], { env });
  const c = git(dir, ['commit-tree', tree, '-p', parent, '-m', `c${seq}`],
    { env: { GIT_COMMITTER_DATE: `${ts} +0000`, GIT_AUTHOR_DATE: `${ts} +0000` } });
  fs.rmSync(idx, { force: true });
  return c;
}
const setRefs = (dir: string, name: string, local: string | null, origin: string | null): void => {
  if (local !== null) git(dir, ['update-ref', `refs/heads/${name}`, local]);
  if (origin !== null) git(dir, ['update-ref', `refs/remotes/origin/${name}`, origin]);
};

interface Carrier { name: string; served: string; commit: string }

describe('docs-where: ccd\'s own answer passes the server\'s shape check, whichever arm resolved each name', () => {
  it('local only, origin only, equal, local ahead, local behind, diverged, and the origin/<rest> arm, in one repository', () => {
    const dir = h.makeRepo('project-a');
    const base = git(dir, ['rev-parse', 'refs/heads/main']);
    const want: Record<string, { served: string; commit: string }> = {};
    const expectServed = (name: string, served: string, commit: string): void => { want[name] = { served, commit }; };
    let t = T0;
    const tick = (): number => (t += 10);

    const lo = child(dir, base, true, tick());
    setRefs(dir, 'branch-local', lo, null);
    expectServed('branch-local', 'refs/heads/branch-local', lo);

    const oo = child(dir, base, true, tick());
    setRefs(dir, 'branch-origin', null, oo);
    expectServed('branch-origin', 'refs/remotes/origin/branch-origin', oo);

    const eq = child(dir, base, true, tick());
    setRefs(dir, 'branch-equal', eq, eq);
    expectServed('branch-equal', 'refs/heads/branch-equal', eq);

    // Local ahead: the origin side is the path-less ancestor, so only the local side carries and serves.
    const aheadO = child(dir, base, false, tick());
    const aheadL = child(dir, aheadO, true, tick());
    setRefs(dir, 'branch-ahead', aheadL, aheadO);
    expectServed('branch-ahead', 'refs/heads/branch-ahead', aheadL);

    // Local behind: origin descends from local, so the ref view serves origin, the only side that carries.
    const behindL = child(dir, base, false, tick());
    const behindO = child(dir, behindL, true, tick());
    setRefs(dir, 'branch-behind', behindL, behindO);
    expectServed('branch-behind', 'refs/remotes/origin/branch-behind', behindO);

    // Diverged: the local side serves.
    const divL = child(dir, base, true, tick());
    const divO = child(dir, base, false, tick());
    setRefs(dir, 'branch-diverged', divL, divO);
    expectServed('branch-diverged', 'refs/heads/branch-diverged', divL);

    // The origin/<rest> arm: no local branch named origin/branch-rest, so `?ref=origin/branch-rest` serves
    // refs/remotes/origin/branch-rest. That branch carries the path; refs/remotes/origin/origin/branch-rest does not.
    const restC = child(dir, base, true, tick());
    setRefs(dir, 'branch-rest', null, restC);
    setRefs(dir, 'origin/branch-rest', null, child(dir, base, false, tick()));
    expectServed('branch-rest', 'refs/remotes/origin/branch-rest', restC);
    expectServed('origin/branch-rest', 'refs/remotes/origin/branch-rest', restC);

    const o = parseOneLine(runCcdDocs(h, ['docs-where', '--project', 'project-a', '--section', 'specs', '--path', 'x.md']));
    expect(o, JSON.stringify(o)).toMatchObject({ ok: true, verb: 'docs-where', skipped: null });
    // The server believes ccd's line as it stands: the shape check is the one the adapter runs.
    expect(docsAnswerShape('docs-where', o)).toStrictEqual({ ok: true });
    const carriers = (o as unknown as { carriers: Carrier[] }).carriers;
    expect(Object.fromEntries(carriers.map((c) => [c.name, { served: c.served, commit: c.commit }]))).toEqual(want);
    expect(carriers).toHaveLength(Object.keys(want).length);
  });
});
