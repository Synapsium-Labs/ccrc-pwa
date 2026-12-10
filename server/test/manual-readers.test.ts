// Every test that names the README is sorted (spec 2026-12-09-readme-rewrite-design.md §2.1). The README's full text
// moved, unchanged, to the manual (`MANUAL_PATH`, `./manualText.ts`), and the root README.md became the front page. A
// test that read the root file for manual content would, after the move, read the front page instead: a positive pin
// goes red, but a `not.toContain` pin passes against nothing, silently. So every code file under the three test roots
// that names `README.md`, or builds the name from `README` and `.md`, is in exactly one of three groups:
//
// - it imports `manualText` (it follows the manual);
// - it is in FRONT_PAGE_READERS (it pins the front page itself: its heading, its licence line, a badge);
// - it is in NOT_A_READER, with the reason it names the file without reading this repository's README (a fixture
//   repository's README, a path in a CI change set, a link fixture, another package's README, a comment).
//
// A new file that names the README fails here until its author picks one. When unsure, it follows the manual.
//
// The third group is D-9519: two groups left every test that writes a fixture repository's README.md (64 files when
// the README moved) with no place but a false one, so the guard sorts them by reason instead. It also reads the test
// roots' helpers, not only their `*.test.ts(x)` files, since a helper can read the README for the tests that use it.
//
// KNOWN WIDTH: a file outside the three test roots, a name built some other way (from a variable holding `README`,
// say), and a file that imports `manualText` and ALSO reads the root README by name are not caught; the sort read each
// file once, and a test that reads the front page for manual content goes red on a positive pin.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_PATH } from './manualText.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = 'server/test/manual-readers.test.ts';
const TEST_ROOTS = ['server/test', 'pwa/test', 'agent/test'] as const;
const CODE = /\.(?:ts|tsx|mts|cts|mjs|cjs|js)$/;
/** The three helpers themselves: each defines the manual's path, and none names the README by its old path. */
const HELPERS = new Set(TEST_ROOTS.map((r) => `${r}/manualText.ts`));

/** The tests allowed to read the root README: they pin the front page itself. A file here may also import `manualText`
 *  when it pins the front page and reads the manual too. The rewrite adds its own front-page pins here. */
const FRONT_PAGE_READERS: readonly string[] = [
  // The front page's title is the full product name and no other front-page line names it or its abbreviation, and the
  // front page names no old command; the same file reads the manual for the commands it moved.
  'server/test/single-definition/docs-command-names.test.ts',
  // It pins the front page: its title, its clone address and licence, the claims it must not make, and its links.
  'server/test/readme-front-page.test.ts',
];

/** Why a file names the README without reading this repository's. */
const FIXTURE_REPO = 'a fixture repository\'s README.md, written and read in a temp directory';
const CHANGE_SET = 'a path in a CI rule\'s change set, not a read';
const LINK_FIXTURE = 'a relative link or a path a docs grammar or reader is given, not a read';
const PATH_DATA = 'a path in data the code under test is given (a command, a conflict, a listing), not a read';
const OTHER_README = 'another directory\'s README.md (a fixture set\'s own, or ui/README.md), not this repository\'s';
const COMMENT_ONLY = 'named only in a comment or a test title';

/** The files under the test roots that name README.md and read no README of this repository. */
const NOT_A_READER: Readonly<Record<string, string>> = {
  'agent/test/fileops.test.ts': FIXTURE_REPO,
  'pwa/test/docs-export.test.tsx': LINK_FIXTURE,
  'pwa/test/docs-links.test.tsx': LINK_FIXTURE,
  'pwa/test/docs-titles.test.tsx': LINK_FIXTURE,
  'pwa/test/docs-version.test.tsx': LINK_FIXTURE,
  'pwa/test/ledger-links.test.ts': LINK_FIXTURE,
  'pwa/test/mockup-census.test.ts': LINK_FIXTURE,
  'pwa/test/mockup-words.test.ts': LINK_FIXTURE,
  'pwa/test/reader-policy.test.ts': LINK_FIXTURE,
  'pwa/test/ui-package-boundary.test.ts': OTHER_README,
  'server/test/approval-census-read.test.ts': PATH_DATA,
  'server/test/artifacts-mint.test.ts': PATH_DATA,
  'server/test/build-release.test.ts': FIXTURE_REPO,
  'server/test/ccd-archive.test.ts': FIXTURE_REPO,
  'server/test/ccd-child-reclaim-ladder.test.ts': FIXTURE_REPO,
  'server/test/ccd-child-reclaim-pin.test.ts': FIXTURE_REPO,
  'server/test/ccd-child-reclaim-recovery.test.ts': FIXTURE_REPO,
  'server/test/ccd-child-reclaim-verb-reflogs.test.ts': FIXTURE_REPO,
  'server/test/ccd-collect-race-admin.test.ts': FIXTURE_REPO,
  'server/test/ccd-docs-fetch.test.ts': FIXTURE_REPO,
  'server/test/ccd-docs-folder-read.test.ts': FIXTURE_REPO,
  'server/test/ccd-docs-index.test.ts': FIXTURE_REPO,
  'server/test/ccd-docs-show.test.ts': FIXTURE_REPO,
  'server/test/ccd-docs-tree.test.ts': FIXTURE_REPO,
  'server/test/ccd-land-probe.test.ts': FIXTURE_REPO,
  'server/test/ccd-project-add.test.ts': FIXTURE_REPO,
  'server/test/ccd-reclaim-moved-identity.test.ts': FIXTURE_REPO,
  'server/test/ccd-workspaces.test.ts': FIXTURE_REPO,
  'server/test/ccd-worktree-identity-fence.test.ts': FIXTURE_REPO,
  'server/test/ccd-ws-add-base.test.ts': FIXTURE_REPO,
  'server/test/ccd-ws-gc.test.ts': FIXTURE_REPO,
  'server/test/ccd-ws-lease-audit.test.ts': FIXTURE_REPO,
  'server/test/ccd-ws-reap.test.ts': FIXTURE_REPO,
  'server/test/ccdLandProbeFixture.ts': FIXTURE_REPO,
  'server/test/ccdWsHelpers.ts': FIXTURE_REPO,
  'server/test/ccrc-doctor-core-state.test.ts': PATH_DATA,
  'server/test/ccrc-install-tree.test.ts': FIXTURE_REPO,
  'server/test/ccrc-test-wrapper.test.ts': PATH_DATA,
  'server/test/childReclaimFixture.ts': FIXTURE_REPO,
  'server/test/ci-docs-followup.test.ts': CHANGE_SET,
  'server/test/ci-pipeline.test.ts': CHANGE_SET,
  'server/test/ci-reach.test.ts': CHANGE_SET,
  'server/test/ci-replay.test.ts': CHANGE_SET,
  'server/test/ci-select-cli.test.ts': CHANGE_SET,
  'server/test/consolidation-path-guard.test.ts': FIXTURE_REPO,
  'server/test/coord-radar.test.ts': PATH_DATA,
  'server/test/delegation-rig.test.ts': FIXTURE_REPO,
  'server/test/docs-grammar.test.ts': LINK_FIXTURE,
  'server/test/docs-lab-branch-served.test.ts': FIXTURE_REPO,
  'server/test/docs-parity.test.ts': COMMENT_ONLY,
  'server/test/docs-programme-set.test.ts': LINK_FIXTURE,
  'server/test/docs-shared.test.ts': LINK_FIXTURE,
  'server/test/fleetstate.test.ts': PATH_DATA,
  'server/test/growth-check.test.ts': FIXTURE_REPO,
  'server/test/history-parser.test.ts': PATH_DATA,
  'server/test/linear-fixtures.test.ts': OTHER_README,
  'server/test/linear-ops.test.ts': OTHER_README,
  'server/test/linear.test.ts': OTHER_README,
  'server/test/manual-pointers.test.ts': COMMENT_ONLY,
  'server/test/readmeSizeClaim.ts': COMMENT_ONLY,
  'server/test/release-main.test.ts': FIXTURE_REPO,
  'server/test/release-stable.test.ts': FIXTURE_REPO,
  // It leaves the root README.md out of a `git grep` of prose; the manual is under docs/, which the same grep leaves out.
  'server/test/single-definition/late-census.test.ts': PATH_DATA,
  'server/test/testbox-transport.test.ts': FIXTURE_REPO,
  // It checks that its tree walk listed the root README.md (still tracked, as the front page), and names README.md
  // otherwise only in its header comments; it reads no README's text.
  'server/test/topology-clean.test.ts': PATH_DATA,
  'server/test/workflow-control-census.test.ts': COMMENT_ONLY,
};

/** True when the text names the README by its file name, or builds that name from `README` and `.md`. */
function namesReadme(text: string): boolean {
  return /README\.md/.test(text) || /README['"`]\s*\+\s*['"`]\.md/.test(text) || /README\$\{/.test(text);
}

/** True when the text imports this package's manual helper. */
function importsManualText(text: string): boolean {
  return /\bfrom\s+['"](?:\.\.?\/)+manualText(?:\.js)?['"]/.test(text);
}

/** Every file named the README that is in none of the three groups, as its repository path. */
function offendersOf(files: ReadonlyMap<string, string>): string[] {
  const front = new Set(FRONT_PAGE_READERS);
  return [...files].filter(([f, text]) => namesReadme(text) && !importsManualText(text) && !front.has(f)
    && !Object.hasOwn(NOT_A_READER, f)).map(([f]) => f).sort();
}

const listed: readonly string[] = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard',
  '--', ...TEST_ROOTS], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\0').filter((f) => f !== '' && f !== SELF && !HELPERS.has(f) && CODE.test(f));

const FILES: ReadonlyMap<string, string> = new Map(listed.flatMap((f) => {
  try { return [[f, readFileSync(path.join(ROOT, f), 'utf8')] as const]; } catch { return []; } // deleted, not yet staged
}));

describe('every test that names the README follows the manual, pins the front page, or is not a reader', () => {
  it('the scan walked the three test roots, and the manual has readers', () => {
    expect(FILES.size, 'git ls-files listed the test roots').toBeGreaterThan(1000);
    for (const root of TEST_ROOTS) expect([...FILES.keys()].some((f) => f.startsWith(`${root}/`)), root).toBe(true);
    expect([...FILES.values()].filter(importsManualText).length, 'no test reads the manual').toBeGreaterThan(30);
    expect(MANUAL_PATH).toBe('docs/manual/README.md');
  });

  it('no file names the README outside the three groups', () => {
    expect(offendersOf(FILES)).toEqual([]);
  });

  it('every listed file exists, still names the README, and sits in one group, and a file that is not a reader reads no manual', () => {
    const listedTwice = FRONT_PAGE_READERS.filter((f) => Object.hasOwn(NOT_A_READER, f));
    expect(listedTwice, 'a file in both lists').toEqual([]);
    const stale = [...FRONT_PAGE_READERS, ...Object.keys(NOT_A_READER)].filter((f) => {
      const text = FILES.get(f);
      return text === undefined || !namesReadme(text) || (Object.hasOwn(NOT_A_READER, f) && importsManualText(text));
    });
    expect(stale, 'a list entry that is gone, no longer names the README, or (not a reader) now imports manualText')
      .toEqual([]);
  });

  it('the matchers catch each shape and pass the rest (the guard on the guard)', () => {
    expect(namesReadme("read('README.md')")).toBe(true);
    expect(namesReadme("path.join(root, 'README' + '.md')")).toBe(true);
    expect(namesReadme('join(root, `README${ext}`)')).toBe(true);
    expect(namesReadme("read('CLAUDE.md') // the README says so")).toBe(false);
    expect(importsManualText("import { readManual } from './manualText.js';")).toBe(true);
    expect(importsManualText("import { MANUAL_PATH } from '../manualText.js';")).toBe(true);
    expect(importsManualText("import { x } from './manualTextual.js';")).toBe(false);
    const files = new Map([
      ['server/test/a.test.ts', "const r = read('README.md');"],
      ['server/test/b.test.ts', "import { readManual } from './manualText.js';\nconst r = readManual();"],
      ['server/test/ccd-archive.test.ts', "fs.writeFileSync(path.join(wt, 'README.md'), 'x');"],
    ]);
    expect(offendersOf(files)).toEqual(['server/test/a.test.ts']);
  });
});
