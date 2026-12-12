// deploy/release-stable.sh — design 2026-09-20 §4, decision 3. On the stable
// branch's HEAD: the vX.Y.Z tag at HEAD names the release to promote (none →
// exit 2: a merge commit has no release, and "promote a tree nobody built"
// is unexpressible); read the release's flags; flip prerelease off; make it
// latest (two calls — drafts and prereleases cannot be set latest in one
// PATCH); read latest back. NEVER builds: a rebuild of the same tree is a
// different build.json, a different digest, bytes nobody ran.
//
// Fixture: a real one-commit repo (the `--points-at HEAD` question is git's;
// the script is COPIED into its deploy/ so `${BASH_SOURCE[0]}` resolves
// there), a stub gh that answers `release view` and `api …/releases/latest`
// from fixture files and RECORDS every argv, npm/curl/node poisons. Never the
// network.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { pathsIgnore } from './workflowTrigger.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const SCRIPT = join(REPO, 'deploy', 'release-stable.sh');
const WORKFLOW = join(REPO, '.github', 'workflows', 'release-main.yml');

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'ccrc fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'ccrc fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};
function git(root: string, ...args: string[]): string {
  const r = spawnSync('git', ['-C', root, ...args], { env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

/** `<home>/repo`, one commit, optionally a tag at HEAD. */
function fixture(home: string, opts: { tagHead?: string } = {}): string {
  const root = join(home, 'repo');
  mkdirSync(join(root, 'deploy'), { recursive: true });
  writeFileSync(join(root, 'README.md'), '# fixture\n');
  copyFileSync(SCRIPT, join(root, 'deploy', 'release-stable.sh'));
  chmodSync(join(root, 'deploy', 'release-stable.sh'), 0o755);
  // The branch name here is documentary only: the script reads the tag at
  // HEAD, never the branch — the `stable`-must-be-fast-forward constraint
  // is the ruleset's job, not this script's.
  git(root, 'init', '-q', '-b', 'stable');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'released from main');
  if (opts.tagHead !== undefined) git(root, 'tag', opts.tagHead);
  return root;
}

interface GhOpts { view?: string; viewExit?: number; editExit?: number; latest?: string; latestAfterEdit?: string; uploadExit?: number }

/** The gh stub: `release view` prints `$HOME/gh-view` (the --jq output the
 *  script asked for: "<isPrerelease>\t<isDraft>") unless `$HOME/gh-view-exit`
 *  says otherwise; `release edit` exits `$HOME/gh-edit-exit` or 0, touching
 *  `$HOME/gh-edited` on that success path; the latest read-back prints
 *  `$HOME/gh-latest` until an edit has landed, then `$HOME/gh-latest-after-edit`
 *  when one was planted (D-3128: the already-stable path can read latest,
 *  edit, then read again, and the two reads must be allowed to differ);
 *  `release upload <tag> <file> …` copies the file to `$HOME/gh-uploaded`
 *  (the body the release would receive) and exits `$HOME/gh-upload-exit` when
 *  one was planted, else 0.
 *  Every argv is recorded. */
function plantBin(home: string, opts: GhOpts): string {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(home, 'gh-view'), `${opts.view ?? 'true\tfalse'}\n`);
  if (opts.viewExit !== undefined) writeFileSync(join(home, 'gh-view-exit'), `${opts.viewExit}\n`);
  if (opts.editExit !== undefined) writeFileSync(join(home, 'gh-edit-exit'), `${opts.editExit}\n`);
  if (opts.uploadExit !== undefined) writeFileSync(join(home, 'gh-upload-exit'), `${opts.uploadExit}\n`);
  writeFileSync(join(home, 'gh-latest'), `${opts.latest ?? 'v1.2.3'}\n`);
  if (opts.latestAfterEdit !== undefined) writeFileSync(join(home, 'gh-latest-after-edit'), `${opts.latestAfterEdit}\n`);
  writeFileSync(join(bin, 'gh'), [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$HOME/gh-argv"',
    'case "$1 $2" in',
    '  "release view") if [ -f "$HOME/gh-view-exit" ]; then read -r c < "$HOME/gh-view-exit"; exit "$c"; fi; cat "$HOME/gh-view"; exit 0 ;;',
    '  "release edit") if [ -f "$HOME/gh-edit-exit" ]; then read -r c < "$HOME/gh-edit-exit"; exit "$c"; fi; touch "$HOME/gh-edited"; exit 0 ;;',
    '  "release upload") cp "$4" "$HOME/gh-uploaded"; if [ -f "$HOME/gh-upload-exit" ]; then read -r c < "$HOME/gh-upload-exit"; exit "$c"; fi; exit 0 ;;',
    '  "api repos/{owner}/{repo}/releases/latest") if [ -f "$HOME/gh-latest-after-edit" ] && [ -f "$HOME/gh-edited" ]; then cat "$HOME/gh-latest-after-edit"; else cat "$HOME/gh-latest"; fi; exit 0 ;;',
    'esac',
    'echo "fixture gh: unexpected argv: $*" >&2; exit 90',
  ].join('\n') + '\n', { mode: 0o755 });
  for (const p of ['npm', 'curl', 'node']) {
    writeFileSync(join(bin, p), `#!/bin/sh\necho "release-stable tests never build or reach the network (${p})" >&2\nexit 97\n`, { mode: 0o755 });
  }
  return bin;
}

interface Result { code: number; stdout: string; stderr: string }
function run(root: string, home: string, args: string[] = [], opts: GhOpts = {}): Result {
  const bin = plantBin(home, opts);
  const r = spawnSync('bash', [join(root, 'deploy', 'release-stable.sh'), ...args],
    { env: { ...process.env, ...GIT_ENV, HOME: home, PATH: `${bin}:${process.env.PATH ?? ''}` }, cwd: root, encoding: 'utf8' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const ghArgv = (home: string): string[] => (existsSync(join(home, 'gh-argv'))
  ? readFileSync(join(home, 'gh-argv'), 'utf8').split('\n').filter((l) => l !== '') : []);

describe('release-stable.sh: what it refuses', () => {
  it('an untagged HEAD is exit 2 — a merge commit has no release to promote; gh never runs (§18 row 2)', () => {
    const home = mkTmp('ccrc-relstable-untagged-');
    const root = fixture(home);
    const r = run(root, home);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/stable must fast-forward to a commit released from main; a merge commit has no release to promote/);
    expect(ghArgv(home)).toEqual([]);
  });

  it('an unknown argument is exit 2', () => {
    const home = mkTmp('ccrc-relstable-usage-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, ['--bogus']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/unknown argument: --bogus/);
    expect(ghArgv(home)).toEqual([]);
  });

  it('HEAD carrying two release tags is exit 2 — a promotion names one release, not the lexicographically-first one (D-3129)', () => {
    const home = mkTmp('ccrc-relstable-doubletag-');
    const root = fixture(home, { tagHead: 'v0.0.9' });
    git(root, 'tag', 'v0.1.0');
    const r = run(root, home);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/HEAD carries more than one release tag/);
    expect(r.stderr).toMatch(/v0\.0\.9/);
    expect(r.stderr).toMatch(/v0\.1\.0/);
    expect(ghArgv(home)).toEqual([]);
  });

  it('a malformed view answer (DRAFT field missing) never promotes an unmeasured draft: exit 1, no edit', () => {
    const home = mkTmp('ccrc-relstable-malformed-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { view: 'true' });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/unexpected answer from gh release view for v1\.2\.3/);
    expect(ghArgv(home).filter((l) => l.startsWith('release edit'))).toEqual([]);
  });

  it('no release behind the tag: exit 1, says release-main\'s trap should have prevented it, no edit', () => {
    const home = mkTmp('ccrc-relstable-norelease-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { viewExit: 1 });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/no GitHub release at v1\.2\.3/);
    expect(ghArgv(home).filter((l) => l.startsWith('release edit'))).toEqual([]);
  });

  it('a draft release: exit 1, no edit', () => {
    const home = mkTmp('ccrc-relstable-draft-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { view: 'true\ttrue' });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/v1\.2\.3 is a DRAFT release/);
    expect(ghArgv(home).filter((l) => l.startsWith('release edit'))).toEqual([]);
  });

  it('a failed first edit: exit 1, says the tag is still a prerelease, no --latest call', () => {
    const home = mkTmp('ccrc-relstable-editfail-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { editExit: 1 });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/gh release edit v1\.2\.3 --prerelease=false failed — v1\.2\.3 is still a prerelease/);
    expect(ghArgv(home).filter((l) => l.includes('--latest'))).toEqual([]);
  });

  it('a read-back naming another tag: exit 1 naming both (D-3121)', () => {
    const home = mkTmp('ccrc-relstable-readback-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { latest: 'v1.2.4' });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/promoted v1\.2\.3 to stable, but GitHub's latest is v1\.2\.4/);
  });
});

/** Commit the given files (path -> text) on top of the fixture's HEAD. */
function commitFiles(root: string, files: Record<string, string>, msg = 'a merge'): void {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', msg);
}

const REFUSAL_HEAD = 'release-stable.sh: stable must fast-forward to a commit released from main; a merge commit has no release to promote (HEAD ';

describe('release-stable.sh: the refusal of a HEAD with no release tag says what is true (W25, D-6398)', () => {
  /** The refusal is the whole answer: exit 2, nothing on stdout, no gh call,
   *  and ONE line on stderr. The fixture's PATH poisons node, npm and curl. */
  function refused(home: string, r: Result): string {
    expect(r.code, r.stderr).toBe(2);
    expect(r.stdout).toBe('');
    expect(ghArgv(home)).toEqual([]);
    expect(r.stderr.split('\n').filter((l) => l !== '')).toHaveLength(1);
    expect(r.stderr.endsWith('\n')).toBe(true);
    return r.stderr;
  }
  const docsOnly = { 'README.md': '# fixture, edited\n', 'docs/a.md': 'a\n' };
  const shipped = { 'server/src/x.ts': 'export const x = 1;\n' };
  const pointerTail = (full: string): string =>
    `A main merge whose build came out unchanged cuts no release either: the release-main run for ${full} printed "built unchanged" or what differed, or was cancelled before it started because a later merge's run replaced it, and then that later run's line covers this merge`;
  const DOCS_WHY = "HEAD's merge changed only docs/ or the root's Markdown, so no release-main run started for it.";

  it('W25-T1: a HEAD whose merge changed a shipped path is refused in one line naming the release, the full sha and "built unchanged"', () => {
    const home = mkTmp('ccrc-relstable-t1-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    commitFiles(root, shipped);
    const short = git(root, 'rev-parse', '--short', 'HEAD');
    const full = git(root, 'rev-parse', 'HEAD');
    const err = refused(home, run(root, home));
    expect(err).toBe(
      `${REFUSAL_HEAD}${short} carries no vX.Y.Z tag; the newest release it contains is v1.2.3). ${pointerTail(full)}. stable now sits past v1.2.3 and cannot move back (fast-forward only); the next release cut from a descendant of ${short} is the next commit it can promote. Nothing was changed\n`);
    expect(err).toContain('v1.2.3');
    expect(err).toContain(full);
    expect(err).toContain('built unchanged');
  });

  it('W25-T1b: a HEAD whose merge changed only docs/ and the root Markdown says no release-main run started, and names the release', () => {
    const home = mkTmp('ccrc-relstable-t1b-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    commitFiles(root, { 'docs/x.md': 'x\n', 'README.md': '# fixture, edited\n' });
    const short = git(root, 'rev-parse', '--short', 'HEAD');
    const full = git(root, 'rev-parse', 'HEAD');
    const err = refused(home, run(root, home));
    expect(err).toBe(
      `${REFUSAL_HEAD}${short} carries no vX.Y.Z tag; the newest release it contains is v1.2.3). ${DOCS_WHY} stable now sits past v1.2.3 and cannot move back (fast-forward only); the next release cut from a descendant of ${short} is the next commit it can promote. Nothing was changed\n`);
    expect(err).not.toContain(full);
    expect(err).not.toContain('built unchanged');
  });

  it('W25-T1c: the docs rule is root-anchored and ends at the directory; a Markdown file below the root, a docs directory below the root, one non-docs path among docs paths, a docs- prefix or a root file named docs all point at the run', () => {
    const cases: Array<[string, Record<string, string>]> = [
      ['skill', { 'ccd/x/SKILL.md': 'x\n' }],
      ['nested', { 'pwa/src/docs/a.ts': 'x\n' }],
      ['mixed', { 'docs/a.md': 'a\n', 'server/src/x.ts': 'x\n' }],
      ['root-non-md', { 'LICENSE': 'x\n' }],
      ['docs-prefix', { 'docs-site/a.ts': 'x\n' }],
      ['root-docs-file', { 'docs': 'x\n' }],
    ];
    for (const [name, files] of cases) {
      const home = mkTmp(`ccrc-relstable-t1c-${name}-`);
      const root = fixture(home, { tagHead: 'v1.2.3' });
      commitFiles(root, files);
      const full = git(root, 'rev-parse', 'HEAD');
      const err = refused(home, run(root, home));
      expect(err, name).toContain(`${pointerTail(full)}. stable now sits past`);
      expect(err, name).not.toContain('no release-main run started');
    }
  });

  it('W25-T1d: an empty HEAD commit (no changed path) points at the run; "only docs" needs at least one path', () => {
    const home = mkTmp('ccrc-relstable-t1d-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    git(root, 'commit', '-q', '--allow-empty', '-m', 'an empty merge');
    const full = git(root, 'rev-parse', 'HEAD');
    const err = refused(home, run(root, home));
    expect(err).toContain(`${pointerTail(full)}. stable now sits past`);
    expect(err).not.toContain('no release-main run started');
  });

  it('W25-T9: a shipped file renamed under docs/ points at the run — a rename is listed by both its names (--no-renames)', () => {
    const home = mkTmp('ccrc-relstable-t9-');
    const root = fixture(home);
    commitFiles(root, { 'deploy/x.sh': 'echo shipped\n' }, 'a shipped script');
    git(root, 'tag', 'v1.2.3');
    mkdirSync(join(root, 'docs'));
    git(root, 'mv', 'deploy/x.sh', 'docs/x.sh');
    git(root, 'commit', '-q', '-m', 'move it to docs');
    expect(git(root, 'diff', '--name-status', 'HEAD^', 'HEAD'), 'git itself sees a rename').toMatch(/^R100\tdeploy\/x\.sh\tdocs\/x\.sh$/);
    const full = git(root, 'rev-parse', 'HEAD');
    const err = refused(home, run(root, home));
    expect(err).toContain(`${pointerTail(full)}. stable now sits past v1.2.3`);
    expect(err).not.toContain('no release-main run started');
  });

  // The script's case arms are a second copy of release-main.yml's
  // paths-ignore list (D-6512). This row reads that list from the workflow and
  // asks the script to classify sample paths for each pattern: inside and
  // outside, at the root and at depth. A pattern with no samples here, or a
  // sampled pattern the workflow no longer has, is red, so the two copies
  // change together. "Outside" samples are outside every pattern.
  const TRIGGER_SAMPLES: Record<string, { inside: string[]; outside: string[] }> = {
    'docs/**': {
      inside: ['docs/a.md', 'docs/sub/deep/b.ts'],
      outside: ['docs.txt', 'docs-site/a.ts', 'pwa/src/docs/a.ts', 'server/docs/sub/c.json'],
    },
    '*.md': {
      inside: ['README.md', 'NOTES.md'],
      outside: ['LICENSE', 'ccd/x/SKILL.md', 'server/README.md'],
    },
  };
  it('W25-T8: every paths-ignore pattern in release-main.yml has an arm here, and the arms classify its samples as the trigger does', () => {
    const patterns = pathsIgnore(readFileSync(WORKFLOW, 'utf8'));
    expect(patterns.length, 'the trigger has patterns').toBeGreaterThan(0);
    let n = 0;
    for (const pattern of patterns) {
      const samples = TRIGGER_SAMPLES[pattern];
      if (samples === undefined) throw new Error(`release-stable.sh has no arm for ${pattern}`);
      for (const [where, list] of [['inside', samples.inside], ['outside', samples.outside]] as const) {
        for (const p of list) {
          const home = mkTmp('ccrc-relstable-t8-');
          const root = fixture(home, { tagHead: 'v1.2.3' });
          commitFiles(root, { [p]: 'x\n' });
          const full = git(root, 'rev-parse', 'HEAD');
          const err = refused(home, run(root, home));
          const label = `${pattern} ${where}: ${p}`;
          if (where === 'inside') expect(err, label).toContain(` ${DOCS_WHY} stable now sits past`);
          else expect(err, label).toContain(`${pointerTail(full)}. stable now sits past`);
          n++;
        }
      }
    }
    expect(Object.keys(TRIGGER_SAMPLES).sort(), 'a sampled pattern is no longer in the trigger').toEqual([...patterns].sort());
    expect(n).toBeGreaterThan(0);
  });

  it('W25-T3: only a release HEAD contains is named; a tag on a side branch is not', () => {
    const home = mkTmp('ccrc-relstable-t3-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    git(root, 'checkout', '-q', '-b', 'side', 'v1.2.3');
    commitFiles(root, { 'side.txt': 'side\n' }, 'a side commit');
    git(root, 'tag', 'v9.9.9');
    git(root, 'checkout', '-q', 'stable');
    commitFiles(root, docsOnly);
    const err = refused(home, run(root, home));
    expect(err).toContain('the newest release it contains is v1.2.3)');
    expect(err).not.toContain('v9.9.9');
  });

  it('W25-T4: the newest contained release is the highest version, not the last in lexical order', () => {
    const home = mkTmp('ccrc-relstable-t4-');
    const root = fixture(home);
    git(root, 'commit', '-q', '--allow-empty', '-m', 'one');
    git(root, 'tag', 'v1.9.9');
    git(root, 'commit', '-q', '--allow-empty', '-m', 'two');
    git(root, 'tag', 'v1.9.10');
    commitFiles(root, docsOnly);
    const err = refused(home, run(root, home));
    expect(err).toContain('the newest release it contains is v1.9.10)');
    expect(err).toContain('stable now sits past v1.9.10 and');
  });

  it('W25-T5: a one-commit HEAD with no release anywhere says HEAD contains none, points at the run, and says its changed paths could not be read', () => {
    const home = mkTmp('ccrc-relstable-t5-');
    const root = fixture(home);
    const short = git(root, 'rev-parse', '--short', 'HEAD');
    const full = git(root, 'rev-parse', 'HEAD');
    const err = refused(home, run(root, home));
    expect(err).toBe(
      `${REFUSAL_HEAD}${short} carries no vX.Y.Z tag, and it contains no release tag). ${pointerTail(full)} (HEAD's changed paths could not be read). stable now points at ${short} and cannot move back (fast-forward only); the first release cut from a descendant of ${short} is the next commit it can promote. Nothing was changed\n`);
  });

  it('W25-T7: no push, force, reset or tag^{commit} command in the refusal, with or without a contained release', () => {
    for (const [name, tagHead, files] of [['t7a', 'v1.2.3', docsOnly], ['t7b', undefined, docsOnly], ['t7c', 'v1.2.3', shipped]] as const) {
      const home = mkTmp(`ccrc-relstable-${name}-`);
      const root = fixture(home, tagHead === undefined ? {} : { tagHead });
      commitFiles(root, files);
      const err = refused(home, run(root, home));
      expect(err).not.toMatch(/git push|--force|push -f|\+refs|git reset|\^\{commit\}|<tag>/);
    }
  });

  it('pin: the code (comments aside) calls neither release-main.sh nor node, and measures nothing', () => {
    const code = readFileSync(SCRIPT, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(code).not.toMatch(/deploy\/release-main\.sh|\bnode\b|\bmeasure\b/);
  });
});

describe('release-stable.sh: the promotion', () => {
  it('prerelease → two edits in order (--prerelease=false, then --latest), then the read-back; exit 0 (§18 row 5)', () => {
    const home = mkTmp('ccrc-relstable-promote-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home);
    expect(r.code, r.stderr).toBe(0);
    expect(ghArgv(home)).toEqual([
      'release view v1.2.3 --json isPrerelease,isDraft --jq [.isPrerelease, .isDraft] | @tsv',
      'release edit v1.2.3 --prerelease=false',
      'release edit v1.2.3 --latest',
      'api repos/{owner}/{repo}/releases/latest --jq .tag_name',
    ]);
    expect(r.stdout.trim()).toBe('release-stable.sh: promoted v1.2.3 to stable (latest: v1.2.3)');
  });

  it('already stable and latest already matches → exit 0, no edit, but still reads latest back (idempotent means converged, not a bare early return; §18 row 3, D-3128)', () => {
    const home = mkTmp('ccrc-relstable-idem-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { view: 'false\tfalse' });
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('release-stable.sh: already stable v1.2.3 (latest: v1.2.3)');
    expect(ghArgv(home).filter((l) => l.startsWith('release edit'))).toEqual([]);
    expect(ghArgv(home)).toContain('api repos/{owner}/{repo}/releases/latest --jq .tag_name');
  });

  it('already stable but latest names another tag → finishes the promotion: one release edit --latest, then the read-back, exit 0 (D-3128)', () => {
    const home = mkTmp('ccrc-relstable-idem-catchup-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { view: 'false\tfalse', latest: 'v1.2.4', latestAfterEdit: 'v1.2.3' });
    expect(r.code, r.stderr).toBe(0);
    expect(ghArgv(home).filter((l) => l.startsWith('release edit'))).toEqual(['release edit v1.2.3 --latest']);
    expect(ghArgv(home).slice(-1)).toEqual(['api repos/{owner}/{repo}/releases/latest --jq .tag_name']);
    expect(r.stdout).toMatch(/promoted v1\.2\.3 to stable \(latest: v1\.2\.3\)/);
  });

  it('already stable, latest names another tag, and the edit fails → exit 1, says stable but latest may still serve another tag (D-3128)', () => {
    const home = mkTmp('ccrc-relstable-idem-editfail-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, [], { view: 'false\tfalse', latest: 'v1.2.4', editExit: 1 });
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/v1\.2\.3 is stable, but latest\/download may still serve another tag; re-run/);
  });
});

// Effortless install wave 11: the install proof's measured times ride up to the release they promote. The upload is a
// record, never a gate: it comes after the read-back on every success path, it names its own failure and absence, and
// it never changes the exit code. The stub's `release upload` arm copies the uploaded file to `$HOME/gh-uploaded`.
describe('release-stable.sh: --install-times uploads the gate run\'s measured times', () => {
  const TIMES = '[{"platform":"ubuntu-24.04","seconds":212,"shaped":false,"bytes":123456}]\n';
  const plantTimes = (home: string, text = TIMES): string => {
    mkdirSync(join(home, 'times'), { recursive: true });
    const f = join(home, 'times', 'install-times.json');
    writeFileSync(f, text);
    return f;
  };
  const uploads = (home: string): string[] => ghArgv(home).filter((l) => l.startsWith('release upload'));
  const READ_BACK = 'api repos/{owner}/{repo}/releases/latest --jq .tag_name';

  it('a promotion with the flag and a file: exit 0, the upload is the last gh call, after the read-back, names install-times.json and --clobber, and sends the file\'s bytes', () => {
    const home = mkTmp('ccrc-relstable-up-promote-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f]);
    expect(r.code, r.stderr).toBe(0);
    const argv = ghArgv(home);
    expect(argv.slice(0, 4)).toEqual([
      'release view v1.2.3 --json isPrerelease,isDraft --jq [.isPrerelease, .isDraft] | @tsv',
      'release edit v1.2.3 --prerelease=false',
      'release edit v1.2.3 --latest',
      READ_BACK,
    ]);
    expect(argv).toHaveLength(5);
    expect(argv[4]).toMatch(/^release upload v1\.2\.3 \S*\/install-times\.json --clobber$/);
    expect(readFileSync(join(home, 'gh-uploaded'), 'utf8')).toBe(TIMES);
    const lines = r.stdout.trim().split('\n');
    expect(lines).toEqual([
      'release-stable.sh: promoted v1.2.3 to stable (latest: v1.2.3)',
      'release-stable.sh: uploaded install-times.json to v1.2.3',
    ]);
  });

  it('the uploaded file is named install-times.json whatever the source file is called', () => {
    const home = mkTmp('ccrc-relstable-up-rename-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    mkdirSync(join(home, 'times'), { recursive: true });
    const f = join(home, 'times', 'whatever.json');
    writeFileSync(f, TIMES);
    const r = run(root, home, ['--install-times', f]);
    expect(r.code, r.stderr).toBe(0);
    expect(uploads(home)).toHaveLength(1);
    expect(uploads(home)[0]).toMatch(/^release upload v1\.2\.3 \S*\/install-times\.json --clobber$/);
    expect(readFileSync(join(home, 'gh-uploaded'), 'utf8')).toBe(TIMES);
  });

  it('already stable and latest matches: the upload still happens, after the read-back', () => {
    const home = mkTmp('ccrc-relstable-up-idem-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f], { view: 'false\tfalse' });
    expect(r.code, r.stderr).toBe(0);
    const argv = ghArgv(home);
    expect(argv.filter((l) => l.startsWith('release edit'))).toEqual([]);
    expect(argv.at(-1)).toMatch(/^release upload v1\.2\.3 \S*\/install-times\.json --clobber$/);
    expect(argv.at(-2)).toBe(READ_BACK);
    expect(readFileSync(join(home, 'gh-uploaded'), 'utf8')).toBe(TIMES);
    expect(r.stdout).toContain('release-stable.sh: already stable v1.2.3 (latest: v1.2.3)');
    expect(r.stdout).toContain('release-stable.sh: uploaded install-times.json to v1.2.3');
  });

  it('already stable, latest named another tag, the promotion finished: the upload follows the final read-back', () => {
    const home = mkTmp('ccrc-relstable-up-catchup-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f], { view: 'false\tfalse', latest: 'v1.2.4', latestAfterEdit: 'v1.2.3' });
    expect(r.code, r.stderr).toBe(0);
    const argv = ghArgv(home);
    expect(argv.at(-1)).toMatch(/^release upload v1\.2\.3 \S*\/install-times\.json --clobber$/);
    expect(argv.at(-2)).toBe(READ_BACK);
    expect(argv.filter((l) => l.startsWith('release edit'))).toEqual(['release edit v1.2.3 --latest']);
    expect(r.stdout).toContain('release-stable.sh: uploaded install-times.json to v1.2.3');
  });

  it('the flag with a missing file: exit 0, no upload call, stdout names the absence and that the install-e2e job gated', () => {
    const home = mkTmp('ccrc-relstable-up-missing-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = join(home, 'times', 'install-times.json');
    const r = run(root, home, ['--install-times', f]);
    expect(r.code, r.stderr).toBe(0);
    expect(uploads(home)).toEqual([]);
    expect(r.stdout).toContain(`release-stable.sh: no install-times.json from the gate run (${f}) — v1.2.3 is promoted without its install times; the install-e2e job's own result is what gated`);
    expect(r.stdout).toContain('promoted v1.2.3 to stable');
  });

  it('the flag with an empty file reads as absent', () => {
    const home = mkTmp('ccrc-relstable-up-empty-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home, '');
    const r = run(root, home, ['--install-times', f]);
    expect(r.code, r.stderr).toBe(0);
    expect(uploads(home)).toEqual([]);
    expect(r.stdout).toContain(`release-stable.sh: no install-times.json from the gate run (${f}) — v1.2.3 is promoted without its install times; the install-e2e job's own result is what gated`);
  });

  it('a failed upload warns and the promotion stands: exit 0', () => {
    const home = mkTmp('ccrc-relstable-up-fail-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f], { uploadExit: 1 });
    expect(r.code, r.stderr).toBe(0);
    expect(uploads(home)).toHaveLength(1);
    expect(r.stdout + r.stderr).toContain('release-stable.sh: WARN: uploading install-times.json to v1.2.3 failed — the promotion stands; re-run the promote job to retry the upload (--clobber replaces it)');
    expect(r.stdout + r.stderr).not.toContain('uploaded install-times.json');
    expect(r.stdout).toContain('promoted v1.2.3 to stable');
  });

  it('a refused HEAD with the flag never uploads', () => {
    const home = mkTmp('ccrc-relstable-up-refused-');
    const root = fixture(home);
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f]);
    expect(r.code).toBe(2);
    expect(ghArgv(home)).toEqual([]);
  });

  it('a draft or a failed edit with the flag never uploads', () => {
    const home = mkTmp('ccrc-relstable-up-draft-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const f = plantTimes(home);
    const r = run(root, home, ['--install-times', f], { view: 'true\ttrue' });
    expect(r.code).toBe(1);
    expect(uploads(home)).toEqual([]);
    const home2 = mkTmp('ccrc-relstable-up-editfail-');
    const root2 = fixture(home2, { tagHead: 'v1.2.3' });
    const f2 = plantTimes(home2);
    const r2 = run(root2, home2, ['--install-times', f2], { editExit: 1 });
    expect(r2.code).toBe(1);
    expect(uploads(home2)).toEqual([]);
  });

  it('without the flag nothing uploads and nothing else is said', () => {
    const home = mkTmp('ccrc-relstable-up-noflag-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    plantTimes(home);
    const r = run(root, home);
    expect(r.code, r.stderr).toBe(0);
    expect(uploads(home)).toEqual([]);
    expect(r.stdout.trim()).toBe('release-stable.sh: promoted v1.2.3 to stable (latest: v1.2.3)');
  });

  it('--install-times with no value is exit 2 with the usage, and gh never runs', () => {
    const home = mkTmp('ccrc-relstable-up-novalue-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, ['--install-times']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--install-times needs a value/);
    expect(r.stderr).toMatch(/usage: bash deploy\/release-stable\.sh/);
    expect(ghArgv(home)).toEqual([]);
  });

  it('--install-times with an empty value is exit 2 with the usage too, and gh never runs', () => {
    const home = mkTmp('ccrc-relstable-up-emptyvalue-');
    const root = fixture(home, { tagHead: 'v1.2.3' });
    const r = run(root, home, ['--install-times', '']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--install-times needs a value/);
    expect(r.stderr).toMatch(/usage: bash deploy\/release-stable\.sh/);
    expect(ghArgv(home)).toEqual([]);
  });
});

// The workflow's half: the gate hands the deciding run's id to `promote`, which downloads that run's `install-times`
// artifact (the gate run's times) and passes the file on. Read as text, line-anchored like build-release.test.ts's pins.
describe('release-stable.yml: the install times reach the promotion', () => {
  const WF = readFileSync(join(REPO, '.github', 'workflows', 'release-stable.yml'), 'utf8');
  const job = (id: string): string => {
    const m = new RegExp(`^  ${id}:\\n((?:(?:    .*)?\\n)*)`, 'm').exec(WF);
    if (!m) throw new Error(`no job ${id}`);
    return m[0];
  };

  it('the gate\'s look step passes --run-out to the CLI, into the runner temp, and the job outputs run_id', () => {
    const gate = job('gate');
    expect(gate).toMatch(/^ {10}node \.github\/ci\/main-artifact\.mjs green-full-suite --repo "\$REPO" --repo-id "\$REPO_ID" --sha "\$SHA" --run-out "\$RUNNER_TEMP\/evidence-run" >> "\$GITHUB_OUTPUT"$/m);
    expect(gate).toMatch(/^ {6}run_id: \$\{\{ steps\.look\.outputs\.run_id \}\}$/m);
    expect(gate).toMatch(/^ {4}outputs:\n {6}found: \$\{\{ steps\.look\.outputs\.found \}\}$/m);
  });

  it('the look step appends run_id only after the case on found, and only when found=true with a non-empty file', () => {
    const gate = job('gate');
    const caseEnd = gate.indexOf('esac');
    const append = gate.search(/run_id=/);
    expect(caseEnd, 'the case is there').toBeGreaterThan(-1);
    expect(append, 'the run_id append is there').toBeGreaterThan(caseEnd);
    expect(gate).toMatch(/^ {10}if \[ "\$\(cat "\$GITHUB_OUTPUT"\)" = found=true \] && \[ -s "\$RUNNER_TEMP\/evidence-run" \]; then$/m);
    expect(gate).toMatch(/^ {12}echo "run_id=\$\(cat "\$RUNNER_TEMP\/evidence-run"\)" >> "\$GITHUB_OUTPUT"$/m);
  });

  const stepsOf = (j: string): string[] => j.split(/^(?= {6}- )/m).filter((s) => /^ {6}- /.test(s));
  const JOB_IF = /^ {4}if: (always\(\) && .*)$/m;

  // The release job boundary (D-6647): the write job `promote` downloads nothing from another run and holds no token
  // for it. A read-only job, `install-times`, fetches the gate run's artifact and hands it over as one of THIS run's own.
  it('install-times is a read-only job between full and promote: the gate run\'s times are fetched where no write token is held', () => {
    const t = job('install-times');
    expect(t).toMatch(/^ {4}needs: \[gate, full\]$/m);
    expect(t.match(JOB_IF)?.[1], 'the same job if as promote').toBe(job('promote').match(JOB_IF)?.[1]);
    expect(t).toMatch(/^ {4}runs-on: ubuntu-24\.04$/m);
    expect(t).toMatch(/^ {4}timeout-minutes: 5$/m);
    // `actions: read` only (final fix wave, m-C): the cross-run download needs it, and the job runs no checkout, so it
    // has no use for the repository and asks for no `contents` at all.
    expect(t).toMatch(/^ {4}permissions:\n {6}actions: read(?!\n {6}[a-z-]+:)$/m);
    expect(t).not.toMatch(/^ {6}contents:/m);
    expect(t, 'no checkout, so no use for the repository').not.toContain('actions/checkout');
    expect(t).not.toMatch(/: write$/m);
    expect(WF.indexOf('\n  install-times:')).toBeGreaterThan(WF.indexOf('\n  full:'));
    expect(WF.indexOf('\n  install-times:')).toBeLessThan(WF.indexOf('\n  promote:'));
  });

  it('install-times downloads the gate run\'s artifact tolerating its absence, hands it over, and uploads the handover for GitHub\'s whole 30-day re-run window', () => {
    const steps = stepsOf(job('install-times'));
    expect(steps).toHaveLength(3);
    const [dl, hand, up] = steps as [string, string, string];
    expect(dl).toMatch(/^ {6}- uses: actions\/download-artifact@v8$/m);
    expect(dl).toMatch(/^ {8}continue-on-error: true$/m);
    expect(dl).toMatch(/^ {10}name: install-times$/m);
    expect(dl).toMatch(/^ {10}path: \$\{\{ runner\.temp \}\}\/gate-times$/m);
    expect(dl).toMatch(/^ {10}run-id: \$\{\{ needs\.gate\.outputs\.run_id \|\| github\.run_id \}\}$/m);
    expect(dl).toMatch(/^ {10}github-token: \$\{\{ github\.token \}\}$/m);
    expect(hand).toMatch(/^ {8}run: \|$/m);
    expect(up).toMatch(/^ {6}- uses: actions\/upload-artifact@v7$/m);
    expect(up).toMatch(/^ {10}name: install-times-handover$/m);
    expect(up).toMatch(/^ {10}path: \$\{\{ runner\.temp \}\}\/handover$/m);
    expect(up).toMatch(/^ {10}if-no-files-found: error$/m);
    // 30 days, GitHub's re-run window: a re-run of promote that long after must still find the handover, because the
    // download step may not tolerate a failure (the release job boundary) and a record must never block a promotion.
    expect(up).toMatch(/^ {10}retention-days: 30$/m);
  });

  // Pinned by EXECUTION: the handover step's own script is extracted and run on fixture directories.
  it('the handover step copies a non-empty install-times.json, else writes absent.txt, and never both', () => {
    const hand = stepsOf(job('install-times'))[1] as string;
    const lines = hand.split('\n');
    const at = lines.findIndex((l) => /^ {8}run: \|$/.test(l));
    const body: string[] = [];
    for (const l of lines.slice(at + 1)) {
      if (l !== '' && !l.startsWith(' '.repeat(10))) break;
      body.push(l.slice(10));
    }
    const script = body.join('\n').trimEnd() + '\n';
    const runWith = (planted: string | null): { status: number | null, files: string[], json: string } => {
      const temp = mkTmp('ccrc-relstable-handover-');
      if (planted !== null) {
        mkdirSync(join(temp, 'gate-times'), { recursive: true });
        writeFileSync(join(temp, 'gate-times', 'install-times.json'), planted);
      }
      const f = join(temp, 'handover.sh');
      writeFileSync(f, script);
      const r = spawnSync('bash', ['--noprofile', '--norc', '-e', f], { env: { PATH: process.env.PATH ?? '', RUNNER_TEMP: temp }, encoding: 'utf8' });
      const out = join(temp, 'handover');
      const files = existsSync(out) ? readdirSync(out).sort() : [];
      return { status: r.status, files, json: files.includes('install-times.json') ? readFileSync(join(out, 'install-times.json'), 'utf8') : '' };
    };
    const present = runWith('[{"platform":"x","seconds":1,"shaped":false,"bytes":2}]\n');
    expect(present.status).toBe(0);
    expect(present.files).toEqual(['install-times.json']);
    expect(present.json).toBe('[{"platform":"x","seconds":1,"shaped":false,"bytes":2}]\n');
    for (const planted of [null, '']) {
      const absent = runWith(planted);
      expect(absent.status, String(planted)).toBe(0);
      expect(absent.files, String(planted)).toEqual(['absent.txt']);
    }
  });

  it('promote holds exactly contents: write, and its needs name install-times while its job if does not', () => {
    const p = job('promote');
    expect(p).toMatch(/^ {4}permissions:\n {6}contents: write(?!\n {6}[a-z-]+:)$/m);
    expect(p).toMatch(/^ {4}needs: \[gate, full, install-times\]$/m);
    expect(p.match(JOB_IF)?.[1], 'a failed handover never blocks a promotion').not.toMatch(/install-times/);
  });

  it('promote downloads the handover artifact with a name and a path only, behind a step if, and passes the file to the script', () => {
    const p = job('promote');
    const steps = stepsOf(p);
    const dl = steps.find((s) => /uses: actions\/download-artifact@v8$/m.test(s));
    expect(dl, 'a download-artifact@v8 step').toBeDefined();
    expect(dl).toMatch(/^ {8}if: needs\.install-times\.result == 'success'$/m);
    expect(dl).toMatch(/^ {8}with:\n {10}name: install-times-handover\n {10}path: \$\{\{ runner\.temp \}\}\/release-in$/m);
    expect(dl, 'no token, run id or continue-on-error').not.toMatch(/github-token|run-id|continue-on-error/);
    expect(steps.indexOf(dl as string), 'after the checkout').toBeGreaterThan(0);
    expect(p).toMatch(/^ {8}run: bash deploy\/release-stable\.sh --install-times "\$RUNNER_TEMP\/release-in\/install-times\.json"$/m);
    expect(p, 'promote reads nothing of the gate run').not.toMatch(/gate\.outputs\.run_id|github-token/);
  });
});

describe('release-stable.sh: source pins', () => {
  const src = (): string => readFileSync(SCRIPT, 'utf8');
  it('runs under set -euo pipefail', () => { expect(src()).toMatch(/^set -euo pipefail$/m); });
  it('never builds and never creates a release (§18 row 4)', () => {
    expect(src()).not.toMatch(/build-release\.sh|npm |gh release create/);
  });
  it('the two edits are two calls, not one PATCH carrying both flags', () => {
    expect(src()).toContain('gh release edit "$TAG" --prerelease=false');
    expect(src()).toContain('gh release edit "$TAG" --latest');
    expect(src()).not.toMatch(/--prerelease=false --latest|--latest --prerelease=false/);
  });
});
