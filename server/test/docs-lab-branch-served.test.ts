// The lab branch is served (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, Task LIB.8,
// "The lab branch is served"; the coordinator's ruling of 2026-12-05 on review 5050's N22 and N23). AP-R opens the worst-case
// page from a local-only branch with no slash in its name, through the Docs reader's branch view. This case proves that view
// serves such a branch, end to end through the docs routes over the REAL `ccd`, in a fixture HOME (`makeCcdHarness`) with a
// fixture repository that has no remote: never the live home, never the project's own repository.
//
// The page and its assets are written by `pwa/browser/write-worst-case-page.mjs`, run as its own process exactly as AP-R runs
// it, and committed by plumbing (a temporary index and `git commit-tree`) on the local branch
// `lab-interactive-pages-worst-case`, so the fixture's checkout never leaves `main`. The committed read at
// `?ref=lab-interactive-pages-worst-case` then answers the page and one asset with the written bytes, the 2 MiB page included.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { runCcdDocs } from './ccdDocsHelpers.js';
import { PWA_HEADERS, docsApp } from './docsRouteHelpers.js';
import type { CcdResult, CcdRunner } from '../src/lifecycle.js';
import { DOCS_MAX_DOC_BYTES, docsApi, type DocPin, type DocsFileResponse, type DocsTreeResponse } from '../../shared/docs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const WRITER = path.resolve(here, '..', '..', 'pwa', 'browser', 'write-worst-case-page.mjs');

/** The plan's branch: local only, no slash in its name. */
const LAB = 'lab-interactive-pages-worst-case';
/** Where AP-R commits the generator's output (plan Task AP-R.1), and its path inside the `conventions` section. */
const LAB_DIR = 'docs/conventions/interactive-pages-lab/worst-case';
const IN_SECTION = 'interactive-pages-lab/worst-case';
const PAGE = 'worst-case.html';
const ASSET = 'worst-case-00.png';

let h: CcdHarness;
const apps: FastifyInstance[] = [];
beforeEach(() => { h = makeCcdHarness('docs-lab-branch-'); });
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  h.cleanup();
});

/** A `CcdRunner` over the real dispatcher in the fixture HOME (`runCcdDocs`: contained, `gh`, systemd and tmux poisoned). */
const realCcd = (harness: CcdHarness): CcdRunner => async (argv) => {
  const r = runCcdDocs(harness, [...argv]);
  const answer: CcdResult = { ran: true, ok: r.code === 0, stdout: r.stdout, stderr: r.stderr, killed: false, signal: null };
  return answer;
};

/** `demo` under the fixture's projects root, one commit on `main`, and NO remote. */
function noRemoteRepo(): string {
  const main = path.join(h.home, 'projects', 'demo');
  fs.mkdirSync(main, { recursive: true });
  h.git(main, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(main, 'README.md'), 'demo\n');
  h.git(main, 'add', 'README.md');
  h.git(main, 'commit', '-q', '-m', 'init');
  expect(h.git(main, 'remote')).toBe('');
  return main;
}

/** Runs the writer into a fresh directory of the fixture HOME and answers that directory and the names it wrote. */
function writePages(): { dir: string; names: string[] } {
  const dir = path.join(h.home, 'lab-out');
  fs.mkdirSync(dir);
  const r = spawnSync(process.execPath, [WRITER, dir], { encoding: 'utf8', timeout: 60_000 });
  expect(r.status, r.stderr).toBe(0);
  const names = r.stdout.split('\n').filter((n) => n !== '');
  return { dir, names };
}

/** One commit of every written file under `LAB_DIR`, parented on `main`, by a temporary index and `commit-tree`, set as the
 *  local branch `LAB`. The checkout's own index, working tree and HEAD do not move. */
function plumbingCommit(main: string, dir: string, names: readonly string[]): string {
  const index = path.join(h.home, 'lab.index');
  const env = { ...h.env(), GIT_INDEX_FILE: index,
    GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@x' };
  const git = (...args: string[]): string =>
    execFileSync('git', ['-C', main, ...args], { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 }).trim();
  git('read-tree', 'main');
  for (const name of names) {
    const blob = git('hash-object', '-w', path.join(dir, name));
    git('update-index', '--add', '--cacheinfo', `100644,${blob},${LAB_DIR}/${name}`);
  }
  const tree = git('write-tree');
  const commit = git('commit-tree', tree, '-p', 'main', '-m', 'the worst-case page (fixture)');
  git('update-ref', `refs/heads/${LAB}`, commit);
  return commit;
}

describe('the lab branch is served (LIB.8)', () => {
  it('a local-only branch with no remote answers the 2 MiB page and one asset with the written bytes', async () => {
    const main = noRemoteRepo();
    const headBefore = h.git(main, 'rev-parse', 'HEAD');
    const { dir, names } = writePages();
    expect(names).toContain(PAGE);
    expect(names).toContain(ASSET);
    const commit = plumbingCommit(main, dir, names);
    // The checkout stayed on `main`, at the commit it had, with nothing staged.
    expect(h.git(main, 'symbolic-ref', '--short', 'HEAD')).toBe('main');
    expect(h.git(main, 'rev-parse', 'HEAD')).toBe(headBefore);
    expect(h.git(main, 'status', '--porcelain')).toBe('');

    const page = fs.readFileSync(path.join(dir, PAGE));
    const asset = fs.readFileSync(path.join(dir, ASSET));
    expect(page.length).toBe(DOCS_MAX_DOC_BYTES);

    const made = await docsApp({ run: realCcd(h) });
    apps.push(made.app);
    const treeRes = await made.app.inject({ url: docsApi.tree('demo', { kind: 'bare', name: LAB }), headers: PWA_HEADERS });
    expect(treeRes.statusCode, treeRes.body.slice(0, 600)).toBe(200);
    const tree = (JSON.parse(treeRes.body) as DocsTreeResponse).tree;
    expect(tree.ref).toMatchObject({ requested: LAB, served: `refs/heads/${LAB}`, side: 'local', commit });
    const listed = tree.entries.filter((e) => e.section === 'conventions').map((e) => e.path);
    expect(listed).toContain(`${IN_SECTION}/${PAGE}`);
    expect(listed).toContain(`${IN_SECTION}/${ASSET}`);

    const pin = (p: string): DocPin =>
      ({ kind: 'committed', commit: tree.ref.commit, servedRef: tree.ref.served, section: 'conventions', path: `${IN_SECTION}/${p}` });

    const pageRes = await made.app.inject({ url: docsApi.file('demo', pin(PAGE)), headers: PWA_HEADERS });
    expect(pageRes.statusCode, pageRes.body.slice(0, 600)).toBe(200);
    const shown = JSON.parse(pageRes.body) as DocsFileResponse;
    expect(shown).toMatchObject({ ok: true, contentClass: 'html', from: 'ccd' });
    const text = shown.show.encoding === 'utf8' ? Buffer.from(String(shown.show.text), 'utf8')
      : Buffer.from(String(shown.show.b64), 'base64');
    expect(text.length).toBe(page.length);
    expect(text.equals(page)).toBe(true);

    const assetRes = await made.app.inject({ url: docsApi.file('demo', pin(ASSET)), headers: PWA_HEADERS });
    expect(assetRes.statusCode, assetRes.body.slice(0, 600)).toBe(200);
    expect(assetRes.headers['content-type']).toBe('image/png');
    expect(Buffer.from(assetRes.rawPayload).equals(asset)).toBe(true);
  }, 180_000);
});
