/**
 * The seventh Docs section, `programs`, and the word that gates it (W95 build 1, Task 1.5 and Task 1.6; spec 2026-12-03
 * section 3.2): the server asks ccd for the section only on a box whose `ccd caps` lists `docs-sections-v3`.
 *
 * - the argv: the three listing builders append `--sections v3` last for `v3` and nothing for `base`;
 * - `docsSectionsAsk`: `v3` only on a measured list carrying the word, else `base`;
 * - new server over an old fleet box: no `--sections` on a listing, and a `programs` read of any kind answers
 *   `unsupported` with zero execs (a project's show, log, where and range; a folder's show, prepare and range, never
 *   `bad-section`), while a `specs` read in the same setting does exec;
 * - new over new: the listings end `--sections v3` and a `programs` read is built and run;
 * - the routes: the word reaches the argv of the projects, tree and folder tree doors;
 * - an item that links a ledger is refused through the one decider the console's link splitter uses;
 * - the sentence the page shows for a `programs` read on a box without the word (F3), read from the reader's own table;
 * - a symlinked programs folder under the real ccd in a fixture home (F11): an outside folder's listing fails whole with
 *   `--sections v3` and lists the six without it, and a project's listing does not fail.
 *
 * A recording `CcdRunner` double keeps every argv it was handed; the sections numbered 1 to 7 run no `ccd`, and section 8
 * drives the real one in a fixture home. The item-text link cases of the same review carry are in
 * `pwa/test/ledger-links-programs.test.ts`. Placeholders only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { docsRepo, parseOneLine, runCcdDocs, runCcdDocsEntry } from './ccdDocsHelpers.js';
import {
  CCD_ARGV, DOCS_CAP, DOCS_FOLDERS_CAP, DOCS_LOG_CAP, DOCS_RANGE_CAP, DOCS_SECTIONS_CAP, DOCS_SECTIONS_V3_CAP, DOCS_WHERE_CAP,
  type CcdArgv,
} from '../src/ccdargv.js';
import type { CcdResult, CcdRunner } from '../src/lifecycle.js';
import { ccdDocsFolderReader, ccdDocsReader, docsSectionsAsk } from '../src/docs/ccdsource.js';
import { docsShowPlan } from '../src/docs/policy.js';
import type { DocsFolderShowAsk, DocsShowAsk } from '../src/docs/ports.js';
import { docsApi, type DocFilePin } from '../../shared/docs.js';
import { linksDocumentOutside } from '../../shared/ledgers.js';
import { FOLDER_FIXTURE_PATH, PWA_HEADERS, docsApp, folderHeaders, indexOk, line, okRes, scripted, treeOk } from './docsRouteHelpers.js';

const SHA = 'a'.repeat(40);
const BLOB = 'b'.repeat(40);
const SRC = { node: 'n', project: 'demo' };
const FOLDER = { node: 'n', label: 'notes' };
const PLAN = docsShowPlan('a.md', undefined);
const ASK: DocsShowAsk = { maxBytes: PLAN.maxBytes, job: PLAN.job, listedBlob: null };
const FOLDER_ASK: DocsFolderShowAsk = { maxBytes: PLAN.maxBytes, job: PLAN.job };

/** A recording runner: every argv it is handed, and one scripted answer for all of them. */
function recorder(answer: CcdResult): { run: CcdRunner; calls: string[][] } {
  const calls: string[][] = [];
  return { calls, run: async (argv: CcdArgv) => { calls.push([...argv]); return answer; } };
}
/** A failing exec answer: the cases look at what was sent (or not sent), not at how an answer classifies. */
const USAGE: CcdResult = { ran: true, ok: false, stdout: line({ v: 1, ok: false }), stderr: 'usage', killed: false, signal: null };
const state = (ccdVerbs: string[] | null): { ccdVerbs: string[] | null } => ({ ccdVerbs });

/** An old fleet box: it has every read verb and the v2 sections word, and not `docs-sections-v3`. Every verb's own word is
 *  listed, so only the section gate can be what refuses a `programs` read below. */
const OLD_WORDS = [DOCS_CAP, DOCS_LOG_CAP, DOCS_WHERE_CAP, DOCS_RANGE_CAP, DOCS_FOLDERS_CAP, DOCS_SECTIONS_CAP];
const OLD_BOX = state(['caps', ...OLD_WORDS]);
/** The same box after its ccd learned `docs-sections-v3`. */
const NEW_BOX = state(['caps', ...OLD_WORDS, DOCS_SECTIONS_V3_CAP]);

const committed = (section: 'specs' | 'programs'): DocFilePin =>
  ({ kind: 'committed', commit: SHA, servedRef: 'refs/remotes/origin/main', section, path: 'a.md' });
const draft = (section: 'specs' | 'programs'): DocFilePin =>
  ({ kind: 'draft', branch: 'ws/a', head: SHA, section, path: 'a.md', fp: 'c'.repeat(64) });
const UNSUPPORTED = { ok: false, failure: 'unsupported' };

// ===== 1. The argv =====================================================================================================

describe('the listing argv carries the sections word last, or nothing', () => {
  it('docs-index for base is exactly docs-index --all', () => {
    expect([...CCD_ARGV.docsIndex('base')]).toEqual(['docs-index', '--all']);
  });

  it('docs-index for v3 adds --sections v3 last', () => {
    expect([...CCD_ARGV.docsIndex('v3')]).toEqual(['docs-index', '--all', '--sections', 'v3']);
  });

  it('docs-tree without a ref: nothing for base, --sections v3 last for v3', () => {
    expect([...CCD_ARGV.docsTree('demo', null, 'base')]).toEqual(['docs-tree', '--project', 'demo']);
    expect([...CCD_ARGV.docsTree('demo', null, 'v3')]).toEqual(['docs-tree', '--project', 'demo', '--sections', 'v3']);
  });

  it('docs-tree with a ref: --ref comes before --sections, and base adds nothing', () => {
    expect([...CCD_ARGV.docsTree('demo', 'main', 'base')]).toEqual(['docs-tree', '--project', 'demo', '--ref', 'main']);
    expect([...CCD_ARGV.docsTree('demo', 'main', 'v3')])
      .toEqual(['docs-tree', '--project', 'demo', '--ref', 'main', '--sections', 'v3']);
  });

  it('the folder tree read: nothing for base, --sections v3 last for v3', () => {
    expect([...CCD_ARGV.docsFolderRead('notes', { op: 'tree', sections: 'base' })])
      .toEqual(['docs-folder-read', '--label', 'notes', '--op', 'tree']);
    expect([...CCD_ARGV.docsFolderRead('notes', { op: 'tree', sections: 'v3' })])
      .toEqual(['docs-folder-read', '--label', 'notes', '--op', 'tree', '--sections', 'v3']);
  });

  it('the other folder ops never carry the sections word', () => {
    const show = CCD_ARGV.docsFolderRead('notes', { op: 'show', section: 'programs', path: 'a.md', fingerprint: 'c'.repeat(64), maxBytes: 9 });
    expect([...show]).not.toContain('--sections');
    expect([...show]).toContain('programs');
  });
});

// ===== 2. docsSectionsAsk ===============================================================================================

describe('docsSectionsAsk reads the measured capability words and nothing else', () => {
  it('caps without docs-sections-v3 ask base, even with docs-sections-v2', () => {
    expect(docsSectionsAsk(state(['caps', DOCS_CAP]))).toBe('base');
    expect(docsSectionsAsk(OLD_BOX)).toBe('base');
  });

  it('caps with docs-sections-v3 ask v3', () => {
    expect(docsSectionsAsk(NEW_BOX)).toBe('v3');
    expect(docsSectionsAsk(state(['caps', DOCS_SECTIONS_V3_CAP]))).toBe('v3');
  });

  it('no evidence asks base: an unmeasured list, an empty one and no fleet state', () => {
    expect(docsSectionsAsk(state(null))).toBe('base');
    expect(docsSectionsAsk(state([]))).toBe('base');
    expect(docsSectionsAsk(undefined)).toBe('base');
  });
});

// ===== 3. A new server over an old fleet box ============================================================================

describe('a new server over an old fleet box asks nothing it cannot be answered', () => {
  it('the index, tree and folder tree argv carry no --sections', async () => {
    const rec = recorder(USAGE);
    await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).index({ node: 'n' }, docsSectionsAsk(OLD_BOX));
    await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).tree(SRC, null, docsSectionsAsk(OLD_BOX));
    await ccdDocsFolderReader({ runCcd: rec.run, fleetState: OLD_BOX }).tree(FOLDER, docsSectionsAsk(OLD_BOX));
    expect(rec.calls).toEqual([
      ['docs-index', '--all'],
      ['docs-tree', '--project', 'demo'],
      ['docs-folder-read', '--label', 'notes', '--op', 'tree'],
    ]);
    for (const argv of rec.calls) expect(argv).not.toContain('--sections');
  });

  it('a programs show by a committed pin is unsupported with zero execs', async () => {
    const rec = recorder(USAGE);
    expect(await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).show(SRC, committed('programs'), ASK)).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('a programs show by a draft pin is unsupported with zero execs', async () => {
    const rec = recorder(USAGE);
    expect(await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).show(SRC, draft('programs'), ASK)).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('a programs log is unsupported with zero execs', async () => {
    const rec = recorder(USAGE);
    expect(await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).log(SRC, { commit: SHA, section: 'programs', path: 'a.md' }))
      .toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('a programs where is unsupported with zero execs', async () => {
    const rec = recorder(USAGE);
    expect(await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).where(SRC, 'programs', 'a.md')).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('a programs range prepare and frame are unsupported with zero execs', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX });
    const target = { where: { commit: SHA }, section: 'programs', path: 'a.md', pin: { kind: 'blob', sha: BLOB } } as const;
    expect(await reader.range.prepare(SRC, target)).toEqual(UNSUPPORTED);
    expect(await reader.range.frame(SRC, target, { snapshot: 'e'.repeat(32), offset: 0, length: 16 })).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('control: a specs show, log, where and range prepare on the same box do exec', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX });
    await reader.show(SRC, committed('specs'), ASK);
    await reader.log(SRC, { commit: SHA, section: 'specs', path: 'a.md' });
    await reader.where(SRC, 'specs', 'a.md');
    await reader.range.prepare(SRC, { where: { commit: SHA }, section: 'specs', path: 'a.md', pin: { kind: 'blob', sha: BLOB } });
    expect(rec.calls.map((argv) => argv[0])).toEqual(['docs-show', 'docs-log', 'docs-where', 'docs-show-range']);
  });

  it('a folder programs show is unsupported with zero execs, never bad-section', async () => {
    const rec = recorder(USAGE);
    const out = await ccdDocsFolderReader({ runCcd: rec.run, fleetState: OLD_BOX })
      .show(FOLDER, { section: 'programs', path: 'a.md', fp: 'c'.repeat(64) }, FOLDER_ASK);
    expect(out).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('a folder programs range prepare and frame are unsupported with zero execs, never bad-section', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsFolderReader({ runCcd: rec.run, fleetState: OLD_BOX });
    const target = { section: 'programs', path: 'a.md', pin: { kind: 'fp', sha: 'c'.repeat(64) } } as const;
    expect(await reader.range.prepare(FOLDER, target)).toEqual(UNSUPPORTED);
    expect(await reader.range.frame(FOLDER, target, { snapshot: 'e'.repeat(32), offset: 0, length: 16 })).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
  });

  it('control: a folder specs show, prepare and range frame on the same box do exec', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsFolderReader({ runCcd: rec.run, fleetState: OLD_BOX });
    const target = { section: 'specs', path: 'a.md', pin: { kind: 'fp', sha: 'c'.repeat(64) } } as const;
    await reader.show(FOLDER, { section: 'specs', path: 'a.md', fp: 'c'.repeat(64) }, FOLDER_ASK);
    await reader.range.prepare(FOLDER, target);
    await reader.range.frame(FOLDER, target, { snapshot: 'e'.repeat(32), offset: 0, length: 16 });
    expect(rec.calls.map((argv) => argv.slice(0, 5).join(' '))).toEqual([
      'docs-folder-read --label notes --op show',
      'docs-folder-read --label notes --op prepare',
      'docs-folder-read --label notes --op range',
    ]);
  });

  it('a folder tree on the old box still execs, once, and names no section', async () => {
    const rec = recorder(USAGE);
    await ccdDocsFolderReader({ runCcd: rec.run, fleetState: OLD_BOX }).tree(FOLDER, 'base');
    expect(rec.calls).toHaveLength(1);
  });

  it('caps-unknown and unsupported still answer before the section gate', async () => {
    const rec = recorder(USAGE);
    expect(await ccdDocsReader({ runCcd: rec.run, fleetState: state([]) }).show(SRC, committed('programs'), ASK))
      .toEqual({ ok: false, failure: 'caps-unknown' });
    expect(await ccdDocsFolderReader({ runCcd: rec.run, fleetState: state([]) })
      .show(FOLDER, { section: 'programs', path: 'a.md', fp: 'c'.repeat(64) }, FOLDER_ASK))
      .toEqual({ ok: false, failure: 'caps-unknown' });
    expect(rec.calls).toEqual([]);
  });
});

// ===== 4. New over new ==================================================================================================

describe('a new server over a new fleet box asks for the seventh section', () => {
  it('the index, tree and folder tree argv end --sections v3', async () => {
    const rec = recorder(USAGE);
    const ask = docsSectionsAsk(NEW_BOX);
    expect(ask).toBe('v3');
    await ccdDocsReader({ runCcd: rec.run, fleetState: NEW_BOX }).index({ node: 'n' }, ask);
    await ccdDocsReader({ runCcd: rec.run, fleetState: NEW_BOX }).tree(SRC, null, ask);
    await ccdDocsFolderReader({ runCcd: rec.run, fleetState: NEW_BOX }).tree(FOLDER, ask);
    expect(rec.calls).toEqual([
      ['docs-index', '--all', '--sections', 'v3'],
      ['docs-tree', '--project', 'demo', '--sections', 'v3'],
      ['docs-folder-read', '--label', 'notes', '--op', 'tree', '--sections', 'v3'],
    ]);
    for (const argv of rec.calls) expect(argv.slice(-2)).toEqual(['--sections', 'v3']);
  });

  it('a programs committed show is built and run once, naming the section', async () => {
    const rec = recorder(USAGE);
    await ccdDocsReader({ runCcd: rec.run, fleetState: NEW_BOX }).show(SRC, committed('programs'), ASK);
    expect(rec.calls).toHaveLength(1);
    expect(rec.calls[0]).toEqual(['docs-show', '--project', 'demo', '--commit', SHA, '--ref', 'refs/remotes/origin/main',
      '--section', 'programs', '--path', 'a.md', '--max-bytes', String(PLAN.maxBytes)]);
  });

  it('a programs draft show, log and where are each run once, naming the section', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsReader({ runCcd: rec.run, fleetState: NEW_BOX });
    await reader.show(SRC, draft('programs'), ASK);
    await reader.log(SRC, { commit: SHA, section: 'programs', path: 'a.md' });
    await reader.where(SRC, 'programs', 'a.md');
    expect(rec.calls.map((argv) => argv[0])).toEqual(['docs-show', 'docs-log', 'docs-where']);
    for (const argv of rec.calls) expect(argv).toContain('programs');
  });

  it('a programs range prepare is run once', async () => {
    const rec = recorder(USAGE);
    await ccdDocsReader({ runCcd: rec.run, fleetState: NEW_BOX })
      .range.prepare(SRC, { where: { commit: SHA }, section: 'programs', path: 'a.md', pin: { kind: 'blob', sha: BLOB } });
    expect(rec.calls).toHaveLength(1);
    expect(rec.calls[0]).toContain('programs');
  });

  it('a folder programs show, prepare and range frame are each run once, naming the section', async () => {
    const rec = recorder(USAGE);
    const reader = ccdDocsFolderReader({ runCcd: rec.run, fleetState: NEW_BOX });
    const target = { section: 'programs', path: 'a.md', pin: { kind: 'fp', sha: 'c'.repeat(64) } } as const;
    await reader.show(FOLDER, { section: 'programs', path: 'a.md', fp: 'c'.repeat(64) }, FOLDER_ASK);
    await reader.range.prepare(FOLDER, target);
    await reader.range.frame(FOLDER, target, { snapshot: 'e'.repeat(32), offset: 0, length: 16 });
    expect(rec.calls.map((argv) => argv.slice(0, 5).join(' '))).toEqual([
      'docs-folder-read --label notes --op show',
      'docs-folder-read --label notes --op prepare',
      'docs-folder-read --label notes --op range',
    ]);
    for (const argv of rec.calls) expect(argv).toContain('programs');
  });
});

// ===== 5. The routes ====================================================================================================

describe('the routes hand the word to the listing argv', () => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    for (const app of apps.splice(0)) await app.close();
  });

  /** A docs app over a runner that answers an index, a tree and (for the folder door) a failure. */
  async function open(verbs: string[], folders = false) {
    const rec = scripted((argv) => (argv[0] === 'docs-index' ? okRes(line(indexOk()))
      : argv[0] === 'docs-tree' ? okRes(line(treeOk()))
        : okRes(line({ v: 1, verb: argv[0], ok: false, elapsedMs: 1, failure: 'unknown-folder' }))));
    const made = await docsApp({ run: rec.run, verbs, ...(folders ? { folders: { signIn: 'armed' as const } } : {}) });
    apps.push(made.app);
    return { ...made, calls: rec.calls };
  }

  it('with the word, the projects and tree doors run their ccd argv with --sections v3 last', async () => {
    const t = await open(['caps', DOCS_CAP, DOCS_SECTIONS_CAP, DOCS_SECTIONS_V3_CAP]);
    await t.app.inject({ url: docsApi.projects(), headers: PWA_HEADERS });
    await t.app.inject({ url: '/api/docs/demo/tree', headers: PWA_HEADERS });
    expect(t.calls).toEqual([
      ['docs-index', '--all', '--sections', 'v3'],
      ['docs-tree', '--project', 'demo', '--sections', 'v3'],
    ]);
  });

  it('without the word, the projects and tree doors run their ccd argv with no --sections', async () => {
    const t = await open(['caps', DOCS_CAP, DOCS_SECTIONS_CAP]);
    await t.app.inject({ url: docsApi.projects(), headers: PWA_HEADERS });
    await t.app.inject({ url: '/api/docs/demo/tree', headers: PWA_HEADERS });
    expect(t.calls).toEqual([['docs-index', '--all'], ['docs-tree', '--project', 'demo']]);
  });

  it('a tree door with a ref keeps --ref before --sections v3', async () => {
    const t = await open(['caps', DOCS_CAP, DOCS_SECTIONS_V3_CAP]);
    await t.app.inject({ url: '/api/docs/demo/tree?ref=main', headers: PWA_HEADERS });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.slice(-4)).toEqual(['--ref', 'main', '--sections', 'v3']);
  });

  it('the folder tree door asks --sections v3 only with the word', async () => {
    const withWord = await open(['caps', DOCS_CAP, DOCS_FOLDERS_CAP, DOCS_SECTIONS_V3_CAP], true);
    await withWord.app.inject({ url: docsApi.folderTree('notes'), headers: folderHeaders({ session: true }) });
    expect(withWord.calls).toEqual([['docs-folder-read', '--label', 'notes', '--op', 'tree', '--sections', 'v3']]);
    const without = await open(['caps', DOCS_CAP, DOCS_FOLDERS_CAP], true);
    await without.app.inject({ url: docsApi.folderTree('notes'), headers: folderHeaders({ session: true }) });
    expect(without.calls).toEqual([['docs-folder-read', '--label', 'notes', '--op', 'tree']]);
    // The fixture path is the registry's own; the routes never put it on an argv.
    expect(JSON.stringify([...withWord.calls, ...without.calls])).not.toContain(FOLDER_FIXTURE_PATH);
  });

  it('the word is read at each request: the index asked again after the box learns it is a v3 read, not a base hit', async () => {
    const t = await open(['caps', DOCS_CAP, DOCS_SECTIONS_CAP]);
    await t.app.inject({ url: docsApi.projects(), headers: PWA_HEADERS });
    t.state.ccdVerbs = ['caps', DOCS_CAP, DOCS_SECTIONS_CAP, DOCS_SECTIONS_V3_CAP];
    await t.app.inject({ url: docsApi.projects(), headers: PWA_HEADERS });
    expect(t.calls).toEqual([['docs-index', '--all'], ['docs-index', '--all', '--sections', 'v3']]);
  });
});

// ===== 6. An item may not link a ledger =================================================================================

describe('an item link to a ledger is a document link outside the Docs reader (Task 1.6)', () => {
  // The routes refuse an item whose text carries such a link `outside-doc-link`, through this one decider (`outsideDocLink`).
  it('a code-host link to a ledger is a document link', () => {
    expect(linksDocumentOutside('https://github.com/org-a/repo-a/blob/main/docs/superpowers/programs/programme-a.md')).toBe(true);
  });

  it('a code-host link to a task note under a ledger directory is a document link', () => {
    expect(linksDocumentOutside('https://github.com/org-a/repo-a/blob/main/docs/superpowers/programs/programme-a/note.md')).toBe(true);
  });

  it('a document server page of the programs section is a document link', () => {
    expect(linksDocumentOutside('https://b.example/docs/project-a/programs/programme-a.md')).toBe(true);
  });

  it('control: a code-host link to a spec is still a document link', () => {
    expect(linksDocumentOutside('https://github.com/org-a/repo-a/blob/main/docs/superpowers/specs/2026-01-01-topic-a-design.md')).toBe(true);
  });

  it('control: an ordinary page is not a document link', () => {
    expect(linksDocumentOutside('https://b.example/about')).toBe(false);
  });
});

// ===== 7. An existing item that links a ledger, as the console draws it (F3, review 4834) ===============================

/** The Docs reader's failure sentences, read by path from the pwa package and never edited: `docsText.ts` is a pure module
 *  with no dependency of its own, so it runs under this vitest as it is (several server tests read pwa source by path the
 *  same way, `ask-pairing-skew.test.ts` and `ask-pairing-transcript.test.ts`). The item-text links of this review carry
 *  are in `pwa/test/ledger-links-programs.test.ts` instead, because `linkRuns` reaches a pwa dependency a server test run
 *  does not always hold. */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
interface DocsText {
  DOCS_FAILURE_SENTENCE: Record<string, string>;
  failureSentence(body: { ok: false; failure: string }): string;
}
const docsText = async (): Promise<DocsText> => await import(path.join(REPO_ROOT, 'pwa/src/docs/docsText.ts')) as DocsText;

describe('on a box without docs-sections-v3 a programs page answers unsupported, in the reader\'s own sentence (F3)', () => {
  it('what the page says on a box without docs-sections-v3: the unsupported sentence, for a programs read', async () => {
    const t = await docsText();
    const rec = recorder(USAGE);
    const answer = await ccdDocsReader({ runCcd: rec.run, fleetState: OLD_BOX }).show(SRC, committed('programs'), ASK);
    expect(answer).toEqual(UNSUPPORTED);
    expect(rec.calls).toEqual([]);
    // The reader draws the failure word through `failureSentence`, the table's own sentence for it.
    expect(t.failureSentence({ ok: false, failure: 'unsupported' })).toBe(t.DOCS_FAILURE_SENTENCE['unsupported']);
    expect(t.DOCS_FAILURE_SENTENCE['unsupported']).toBe("The fleet box's ccd predates Docs; roll out a newer release.");
  });
});

// ===== 8. A symlinked programmes folder fails the whole seven-section listing (F11, review 4834) ========================

describe('ccd: a symlinked programs folder (F11)', () => {
  let h: CcdHarness;
  beforeEach(() => { h = makeCcdHarness('ccd-docs-sections-'); });
  afterEach(() => { h.cleanup(); });

  const SIX = ['specs', 'plans', 'product-design', 'conventions', 'vision', 'promise'];
  const SECTION_DIRS = [
    'docs/superpowers/specs', 'docs/superpowers/plans', 'docs/product-design', 'docs/conventions', 'docs/vision', 'docs/promise',
  ];
  const keys = (t: Record<string, unknown>): string[] =>
    (t['entries'] as { section: string; path: string }[]).map((e) => `${e.section}:${e.path}`);

  describe('in an outside folder: the walk refuses the whole listing, as it does for a symlinked older section', () => {
    /** A registered folder `alpha` holding the six section directories and one spec, its `programs` a symlink to a
     *  directory inside the fixture that holds a ledger. The symlink is made after the registration, as the folder
     *  walk's other symlink cases do, so only the walk can be what refuses it. */
    function symlinkedPrograms(): string {
      const root = path.join(h.home, 'zqfix', 'zqprog');
      for (const dir of SECTION_DIRS) mkdirSync(path.join(root, dir), { recursive: true });
      writeFileSync(path.join(root, 'docs/superpowers/specs/a.md'), 'A\n');
      const add = parseOneLine(runCcdDocsEntry(h, ['docs-folder', '--add', 'alpha', '--path', root]));
      expect(add, JSON.stringify(add)).toMatchObject({ ok: true });
      const elsewhere = path.join(h.home, 'zqfix', 'zqelsewhere');
      mkdirSync(elsewhere, { recursive: true });
      writeFileSync(path.join(elsewhere, 'programme-a.md'), '# Programme A\n');
      symlinkSync(elsewhere, path.join(root, 'docs/superpowers/programs'));
      return root;
    }
    const folderTree = (rest: string[]): ReturnType<typeof runCcdDocs> =>
      runCcdDocs(h, ['docs-folder-read', '--label', 'alpha', '--op', 'tree', ...rest]);

    it('without --sections the six older sections list as before and the symlink is never looked at', () => {
      symlinkedPrograms();
      const t = parseOneLine(folderTree([]));
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect(keys(t)).toEqual(['specs:a.md']);
      for (const e of t['entries'] as { section: string }[]) expect(SIX).toContain(e.section);
    });

    it('with --sections v3 the whole listing fails symlink-in-path, the specs entry with it, and names no path', () => {
      symlinkedPrograms();
      const r = folderTree(['--sections', 'v3']);
      expect(parseOneLine(r), r.stdout).toMatchObject({ ok: false, failure: 'symlink-in-path' });
      expect(r.stdout).not.toContain('programme-a');
      expect(r.stdout).not.toContain('zqelsewhere');
      expect(r.stdout).not.toContain('specs:a.md');
    });
  });

  describe('in a project: the listing does not fail, and the spec sentence must not say it does', () => {
    /** `demo`, one committed spec, and `docs/superpowers/programs` COMMITTED as a symlink to a sibling directory. */
    function committedSymlink(): string {
      const main = docsRepo(h, 'demo', { 'docs/superpowers/specs/a.md': '# A\n' });
      mkdirSync(path.join(main, 'elsewhere'), { recursive: true });
      writeFileSync(path.join(main, 'elsewhere', 'programme-a.md'), '# Programme A\n');
      symlinkSync(path.join(main, 'elsewhere'), path.join(main, 'docs', 'superpowers', 'programs'));
      h.git(main, 'add', 'elsewhere', 'docs/superpowers/programs');
      h.git(main, 'commit', '-m', 'a symlinked programs folder');
      h.git(main, 'push', '-q', 'origin', 'main');
      return main;
    }
    const tree = (rest: string[]): Record<string, unknown> =>
      parseOneLine(runCcdDocs(h, ['docs-tree', '--project', 'demo', ...rest]));

    it('a committed symlink is a section that is not a directory: the seven list, the programs one empty, the specs entry kept', () => {
      committedSymlink();
      const t = tree(['--sections', 'v3']);
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect((t['sections'] as { slug: string; state: string; count: number }[]).filter((s) => s.slug === 'programs'))
        .toEqual([{ slug: 'programs', path: 'docs/superpowers/programs', state: 'not-a-directory', count: 0 }]);
      expect(keys(t)).toEqual(['specs:a.md']);
    });

    it('without --sections the six list as before and no programs word appears', () => {
      committedSymlink();
      const t = tree([]);
      expect(t, JSON.stringify(t)).toMatchObject({ ok: true });
      expect((t['sections'] as { slug: string }[]).map((s) => s.slug)).toEqual(SIX);
      expect(keys(t)).toEqual(['specs:a.md']);
    });
  });
});
