// The spot runners' pre-job policy (fast-merge spec §15.1 and §15.4, revised for AWS spot runners, D-TBD-spot-runners).
//
// This repository is public, and GitHub's labels route jobs without granting anything: a pull request can name the
// spot runners' label in its own workflow. So every spot runner runs `deploy/ci-runners/ami/job-policy.mjs hook` before
// the first step of its one job (ACTIONS_RUNNER_HOOK_JOB_STARTED, baked into the image), and a non-zero exit fails the
// job before any of its code runs. This suite pins the rule, row by row: each admitted row once, each refused shape
// once, and the hook's CLI on fixture environments. Red-first: every case was red with the module absent, and each
// refusal case goes red when its clause in `mayRun` is deleted (measured when this file landed).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mayRun, decideHook, prNumberOfQueueRef } from '../../deploy/ci-runners/ami/job-policy.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POLICY = path.join(REPO, 'deploy', 'ci-runners', 'ami', 'job-policy.mjs');

const R = 'owner-a/repo-a';
const QUEUE_REF = 'refs/heads/gh-readonly-queue/main/pr-41-0123456789abcdef0123456789abcdef01234567';
const wf = (file: string, ref: string, repo = R): string => `${repo}/.github/workflows/${file}@${ref}`;

const base = { repository: R, expectedRepository: R };

describe('mayRun admits exactly the trusted rows', () => {
  it.each([
    ['merge_group', QUEUE_REF, 'ci.yml', { groupFromFork: false }],
    ['push', 'refs/heads/main', 'ci.yml', {}],
    ['schedule', 'refs/heads/main', 'ci.yml', {}],
    ['workflow_dispatch', 'refs/heads/main', 'ci.yml', {}],
    ['workflow_dispatch', 'refs/heads/main', 'ci-pool-canary.yml', {}],
    ['workflow_run', 'refs/heads/main', 'culprit.yml', {}],
  ])('%s on %s from %s', (event, ref, file, extra) => {
    expect(mayRun({ ...base, event, ref, workflowRef: wf(file, ref), ...extra })).toEqual({ ok: true, why: expect.any(String) });
  });
});

describe('mayRun refuses everything else', () => {
  const refused = (input: Parameters<typeof mayRun>[0]): string => {
    const v = mayRun(input);
    expect(v.ok).toBe(false);
    return v.why;
  };

  it('a pull request, whatever its ref', () => {
    expect(refused({ ...base, event: 'pull_request', ref: 'refs/pull/7/merge', workflowRef: wf('ci.yml', 'refs/pull/7/merge') }))
      .toMatch(/event pull_request/);
  });
  it('pull_request_target, even on main', () => {
    expect(refused({ ...base, event: 'pull_request_target', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/event pull_request_target/);
  });
  it('a push to another branch', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') }))
      .toMatch(/ref refs\/heads\/feature/);
  });
  it('a dispatch on a feature ref', () => {
    expect(refused({ ...base, event: 'workflow_dispatch', ref: 'refs/heads/x', workflowRef: wf('ci.yml', 'refs/heads/x') }))
      .toMatch(/ref/);
  });
  it('a workflow file not on the list', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('evil.yml', 'refs/heads/main') }))
      .toMatch(/workflow evil\.yml/);
  });
  it('a workflow ref whose @ref is not the run ref', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/other') }))
      .toMatch(/workflow ref/);
  });
  it('another repository', () => {
    expect(refused({ ...base, repository: 'owner-b/repo-b', event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main', 'owner-b/repo-b') }))
      .toMatch(/repository/);
  });
  it('a workflow defined in another repository (a reusable workflow called from elsewhere)', () => {
    expect(refused({ ...base, event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main', 'owner-b/repo-b') }))
      .toMatch(/workflow ref/);
  });
  it('no expected repository baked into the image', () => {
    expect(refused({ repository: R, expectedRepository: '', event: 'push', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/expected repository/);
  });
  it('a merge group holding a pull request from a fork', () => {
    expect(refused({ ...base, event: 'merge_group', ref: QUEUE_REF, workflowRef: wf('ci.yml', QUEUE_REF), groupFromFork: true }))
      .toMatch(/fork/);
  });
  it('a merge group whose pull request could not be measured', () => {
    expect(refused({ ...base, event: 'merge_group', ref: QUEUE_REF, workflowRef: wf('ci.yml', QUEUE_REF), groupFromFork: null }))
      .toMatch(/unmeasured/);
  });
  it('a merge group of another base branch', () => {
    const ref = 'refs/heads/gh-readonly-queue/release/pr-1-ab';
    expect(refused({ ...base, event: 'merge_group', ref, workflowRef: wf('ci.yml', ref), groupFromFork: false })).toMatch(/ref/);
  });
  it('workflow_run of a file other than culprit.yml', () => {
    expect(refused({ ...base, event: 'workflow_run', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') }))
      .toMatch(/workflow ci\.yml/);
  });
  it('an unset event', () => {
    expect(refused({ ...base, event: '', ref: 'refs/heads/main', workflowRef: wf('ci.yml', 'refs/heads/main') })).toMatch(/event/);
  });
});

describe('the queue ref names its pull request', () => {
  it('reads the number', () => expect(prNumberOfQueueRef(QUEUE_REF)).toBe(41));
  it('answers null for anything else', () => {
    expect(prNumberOfQueueRef('refs/heads/main')).toBeNull();
    expect(prNumberOfQueueRef('refs/heads/gh-readonly-queue/main/prx-1-ab')).toBeNull();
  });
});

describe('decideHook measures the fork question and fails closed', () => {
  const env = (event: string, ref: string, file = 'ci.yml'): Record<string, string> => ({
    GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_WORKFLOW_REF: wf(file, ref), GITHUB_REPOSITORY: R,
  });

  it('admits a group whose pull request comes from this repository', async () => {
    const v = await decideHook(env('merge_group', QUEUE_REF), R, async (n) => { expect(n).toBe(41); return { headRepository: R }; });
    expect(v.ok).toBe(true);
  });
  it('refuses a group whose pull request comes from a fork', async () => {
    const v = await decideHook(env('merge_group', QUEUE_REF), R, async () => ({ headRepository: 'someone/fork' }));
    expect(v).toEqual({ ok: false, why: expect.stringMatching(/fork/) });
  });
  it('refuses when the read fails', async () => {
    const v = await decideHook(env('merge_group', QUEUE_REF), R, async () => { throw new Error('network'); });
    expect(v).toEqual({ ok: false, why: expect.stringMatching(/unmeasured/) });
  });
  it('asks nothing for a push to main', async () => {
    const v = await decideHook(env('push', 'refs/heads/main'), R, async () => { throw new Error('must not be asked'); });
    expect(v.ok).toBe(true);
  });
});

describe('the hook CLI', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-runners-hook-'));
  const expectedFile = path.join(dir, 'expected-repository');
  writeFileSync(expectedFile, `${R}\n`);
  const run = (env: Record<string, string>): number => spawnSync(process.execPath, [POLICY, 'hook'], {
    env: { PATH: process.env.PATH ?? '', CCRC_POLICY_EXPECTED_FILE: expectedFile, ...env }, encoding: 'utf8',
  }).status ?? -1;

  it('exits 0 for a push to main', () => {
    expect(run({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R })).toBe(0);
  });
  it('exits 1 for a pull request', () => {
    expect(run({ GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/pull/7/merge'), GITHUB_REPOSITORY: R })).toBe(1);
  });
  it('exits 1 when GITHUB_EVENT_NAME is unset', () => {
    expect(run({ GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R })).toBe(1);
  });
  it('exits 1 when the expected repository file is missing', () => {
    expect(spawnSync(process.execPath, [POLICY, 'hook'], {
      env: { PATH: process.env.PATH ?? '', CCRC_POLICY_EXPECTED_FILE: path.join(dir, 'absent'),
        GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: wf('ci.yml', 'refs/heads/main'), GITHUB_REPOSITORY: R },
    }).status).toBe(1);
  });
  it('exits 2 for an unknown arm', () => {
    expect(spawnSync(process.execPath, [POLICY, 'nope']).status).toBe(2);
  });
});
