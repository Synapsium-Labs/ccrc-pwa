// The CI pool's job-started hook, `.github/ci/runner/job-started.sh` (spec 2026-12-10 fast merge, §15.4; plan P1.2).
//
// The shipped script names its node and its rule by absolute paths baked into the image (/opt/ccrc-ci/…), so this
// test pins those paths in the shipped text, then runs a copy whose two paths point at this checkout's node and
// pool-policy.mjs, with fixture environments and event payloads: exit 0 for each allowed row, 1 for each refused row,
// and 1 when GITHUB_EVENT_NAME is unset.
//
// RED-FIRST, measured here: the hook passes on only the values the rule reads (`env -i`). A copy without `-i` lets a
// NODE_OPTIONS in the runner's environment run code before the rule and exit 0 for a refused job; the real script
// does not.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.resolve(here, '..', '..', '.github', 'ci', 'runner');
const HOOK = path.join(RUNNER, 'job-started.sh');
const POLICY = path.join(RUNNER, 'pool-policy.mjs');

const REPO = 'org-a/repo-a';
const REPO_ID = '1001';
const MAIN = 'refs/heads/main';
const QREF = `refs/heads/gh-readonly-queue/main/pr-42-${'b'.repeat(40)}`;
const wf = (file: string, ref: string): string => `${REPO}/.github/workflows/${file}@${ref}`;

const shipped = readFileSync(HOOK, 'utf8');
const dir = mkTmp('ci-pool-hook-');

/** The shipped script with its two image paths pointed at this checkout; `mutate` edits it further. */
function hookCopy(name: string, mutate: (s: string) => string = (s) => s): string {
  const text = mutate(shipped
    .replace('/opt/ccrc-ci/node/bin/node', process.execPath)
    .replace('/opt/ccrc-ci/pool-policy.mjs', POLICY));
  const file = path.join(dir, name);
  writeFileSync(file, text);
  chmodSync(file, 0o755);
  return file;
}

function run(hook: string, env: Record<string, string>, payload: unknown): { code: number | null; out: string } {
  const p = path.join(dir, `payload-${Math.random().toString(16).slice(2)}.json`);
  writeFileSync(p, payload === undefined ? '{not json' : JSON.stringify(payload));
  const r = spawnSync('bash', [hook], {
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', GITHUB_EVENT_PATH: p, ...env },
    encoding: 'utf8',
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const base = (over: Record<string, string> = {}): Record<string, string> => ({
  GITHUB_EVENT_NAME: 'push', GITHUB_REF: MAIN, GITHUB_WORKFLOW_REF: wf('ci.yml', MAIN), GITHUB_REPOSITORY: REPO,
  GITHUB_REPOSITORY_ID: REPO_ID, GITHUB_RUN_ID: '777', CCRC_CI_REPO_ID: REPO_ID, CCRC_CI_APPROVED_RUNS: '777', ...over,
});
const repo = { repository: { id: Number(REPO_ID) } };

const ALLOWED: Array<[string, Record<string, string>, unknown]> = [
  ['merge_group', base({ GITHUB_EVENT_NAME: 'merge_group', GITHUB_REF: QREF, GITHUB_WORKFLOW_REF: wf('ci.yml', QREF) }),
    { ...repo, merge_group: { head_ref: QREF, base_ref: MAIN } }],
  ['push to main', base(), { ...repo, ref: MAIN }],
  ['schedule', base({ GITHUB_EVENT_NAME: 'schedule' }), repo],
  ['workflow_dispatch of ci.yml', base({ GITHUB_EVENT_NAME: 'workflow_dispatch' }), { ...repo, ref: MAIN }],
  ['workflow_dispatch of the canary', base({ GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_WORKFLOW_REF: wf('ci-pool-canary.yml', MAIN) }),
    { ...repo, ref: MAIN }],
  ['workflow_run of culprit.yml', base({ GITHUB_EVENT_NAME: 'workflow_run', GITHUB_WORKFLOW_REF: wf('culprit.yml', MAIN) }),
    { ...repo, workflow_run: { event: 'push', head_branch: 'main', head_repository: { id: Number(REPO_ID) } } }],
];

const REFUSED: Array<[string, Record<string, string>, unknown]> = [
  ['pull_request', base({ GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/pull/7/merge') }),
    { ...repo, pull_request: { number: 7 } }],
  ['pull_request_target', base({ GITHUB_EVENT_NAME: 'pull_request_target' }), { ...repo, ref: MAIN }],
  ['push to another branch', base({ GITHUB_REF: 'refs/heads/feature', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/feature') }),
    { ...repo, ref: 'refs/heads/feature' }],
  ['workflow_dispatch on a feature ref', base({ GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/feature', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/feature') }),
    { ...repo, ref: 'refs/heads/feature' }],
  ['a workflow file not on the list', base({ GITHUB_WORKFLOW_REF: wf('release.yml', MAIN) }), { ...repo, ref: MAIN }],
  ['another repository id', base({ GITHUB_REPOSITORY_ID: '3003' }), { repository: { id: 3003 }, ref: MAIN }],
  ['a merge group the controller did not approve',
    base({ GITHUB_EVENT_NAME: 'merge_group', GITHUB_REF: QREF, GITHUB_WORKFLOW_REF: wf('ci.yml', QREF), CCRC_CI_APPROVED_RUNS: '5' }),
    { ...repo, merge_group: { head_ref: QREF, base_ref: MAIN } }],
  ['workflow_run of ci.yml', base({ GITHUB_EVENT_NAME: 'workflow_run' }),
    { ...repo, workflow_run: { event: 'push', head_branch: 'main', head_repository: { id: Number(REPO_ID) } } }],
  ['workflow_run triggered by a pull request', base({ GITHUB_EVENT_NAME: 'workflow_run', GITHUB_WORKFLOW_REF: wf('culprit.yml', MAIN) }),
    { ...repo, workflow_run: { event: 'pull_request', head_branch: 'main', head_repository: { id: Number(REPO_ID) } } }],
  ['an unreadable payload', base(), undefined],
  ['no expected repository id in the container', base({ CCRC_CI_REPO_ID: '' }), { ...repo, ref: MAIN }],
];

describe('the shipped hook', () => {
  it('runs the image\'s own node and rule by absolute path, with a cleared environment', () => {
    expect(shipped.startsWith('#!/bin/bash\n')).toBe(true);
    expect(shipped).toMatch(/^exec \/usr\/bin\/env -i \\$/m);
    expect(shipped).toContain('/opt/ccrc-ci/node/bin/node /opt/ccrc-ci/pool-policy.mjs hook');
    // Exactly the values the rule reads pass through, and nothing that changes how node starts.
    const passed = [...shipped.matchAll(/\b([A-Z_]+)="\$\{\1-\}"/g)].map((m) => m[1]).sort();
    expect(passed).toEqual([
      'CCRC_CI_APPROVED_RUNS', 'CCRC_CI_REPO_ID', 'GITHUB_EVENT_NAME', 'GITHUB_EVENT_PATH', 'GITHUB_REF',
      'GITHUB_REPOSITORY', 'GITHUB_REPOSITORY_ID', 'GITHUB_RUN_ID', 'GITHUB_WORKFLOW_REF',
    ]);
    expect(shipped).not.toMatch(/NODE_OPTIONS|NODE_PATH|LD_PRELOAD|BASH_ENV/);
  });
});

describe('the hook decides with the rule: exit 0 allowed, exit 1 refused', () => {
  const hook = hookCopy('job-started.sh');
  for (const [label, env, payload] of ALLOWED) {
    it(`allowed: ${label}`, () => {
      const r = run(hook, env, payload);
      expect(r.out).toMatch(/ccrc-ci pool: allowed: /);
      expect(r.code).toBe(0);
    });
  }
  for (const [label, env, payload] of REFUSED) {
    it(`refused: ${label}`, () => {
      const r = run(hook, env, payload);
      expect(r.out).toMatch(/ccrc-ci pool: refused: /);
      expect(r.code).toBe(1);
    });
  }
  it('refused: GITHUB_EVENT_NAME unset', () => {
    const env = base();
    delete env.GITHUB_EVENT_NAME;
    const r = run(hook, env, { ...repo, ref: MAIN });
    expect(r.out).toMatch(/refused: no event/);
    expect(r.code).toBe(1);
  });
});

describe('red-first: the cleared environment is what keeps the runner\'s environment from the rule', () => {
  // A NODE_OPTIONS that ends node before the rule runs, with exit 0.
  const escape = { NODE_OPTIONS: '--import=data:text/javascript,process.exit(0)' };
  const [label, env, payload] = REFUSED[0];

  it(`the shipped hook still refuses ${label} with NODE_OPTIONS set`, () => {
    const r = run(hookCopy('job-started.sh'), { ...env, ...escape }, payload);
    expect(r.code).toBe(1);
  });
  it('a copy without `env -i` exits 0 for the same refused job (the mutant the pin above forbids)', () => {
    const mutant = hookCopy('job-started-no-i.sh', (s) => s.replace('/usr/bin/env -i \\', '/usr/bin/env \\'));
    expect(mutant).not.toBe('');
    const r = run(mutant, { ...env, ...escape }, payload);
    expect(r.code).toBe(0);
  });
});
