// The CI pool's trust rule, `.github/ci/runner/pool-policy.mjs` (spec 2026-12-10 fast merge, §15.1; plan P1.1).
//
// The table is exhaustive in the direction that matters: every event name GitHub sends is asked on both sides (the
// controller's and the hook's), and only the five the table names may ever pass. For those five, every field is
// mutated one at a time away from an allowed run, and each mutation is refused.
//
// RED-FIRST, MEASURED HERE rather than remembered: each refusal the plan names is paired with the one clause of the
// module that refuses it. The test deletes that clause from a copy of the module, imports the copy, and requires the
// same question to lose its refusal. So a refusal case that would stay green with its clause deleted (a case refused
// by accident, by some other clause) is itself a red test.
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import {
  POOL_EVENTS, POOL_LABEL, POOL_RULES, QUEUE_REF, fromApiRun, fromHook, mayRun, payloadAgrees,
} from '../../.github/ci/runner/pool-policy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const POLICY = path.resolve(here, '..', '..', '.github', 'ci', 'runner', 'pool-policy.mjs');

const REPO = 'org-a/repo-a';
const REPO_ID = 1001;
const FORK_ID = 2002;
const MAIN = 'refs/heads/main';
const SHA = 'a'.repeat(40);
const QREF = `refs/heads/gh-readonly-queue/main/pr-42-${SHA}`;
const wf = (file: string, ref: string, repo = REPO): string => `${repo}/.github/workflows/${file}@${ref}`;

/** Every webhook event name GitHub documents as a workflow trigger, plus a few that are not names at all. */
const ALL_EVENTS = [
  'branch_protection_rule', 'check_run', 'check_suite', 'create', 'delete', 'deployment', 'deployment_status',
  'discussion', 'discussion_comment', 'fork', 'gollum', 'issue_comment', 'issues', 'label', 'merge_group', 'milestone',
  'page_build', 'project', 'project_card', 'project_column', 'public', 'pull_request', 'pull_request_comment',
  'pull_request_review', 'pull_request_review_comment', 'pull_request_target', 'push', 'registry_package', 'release',
  'repository_dispatch', 'schedule', 'status', 'watch', 'workflow_call', 'workflow_dispatch', 'workflow_run', 'dynamic',
  '', 'PUSH', 'push ', '__proto__', 'constructor', 'toString', 'hasOwnProperty',
];

type Input = Parameters<typeof mayRun>[0];

/** An allowed question for each table row, on each side. */
function allowed(event: string, side: 'ctl' | 'hook'): Input {
  const ref = event === 'merge_group' ? QREF : MAIN;
  const file = event === 'workflow_run' ? 'culprit.yml' : 'ci.yml';
  return {
    side,
    event,
    ref,
    workflowRef: wf(file, ref),
    repoFullName: REPO,
    repoId: REPO_ID,
    expectedRepoId: REPO_ID,
    headRepoId: REPO_ID,
    groupPrsFromThisRepo: side === 'ctl' ? true : undefined,
    payloadAgrees: side === 'hook' ? true : undefined,
    runId: 777,
    approvedRunIds: side === 'hook' ? ['5', '777'] : undefined,
    upstream: event === 'workflow_run'
      ? { event: side === 'hook' ? 'push' : null, headBranch: 'main', headRepoId: REPO_ID }
      : null,
  };
}

describe('the table', () => {
  it('names exactly the five events of spec §15.1, each with its ref and workflow files', () => {
    expect([...POOL_EVENTS]).toEqual(['merge_group', 'push', 'schedule', 'workflow_dispatch', 'workflow_run']);
    expect(POOL_RULES.merge_group.workflows).toEqual(['.github/workflows/ci.yml']);
    expect(POOL_RULES.push).toEqual({ ref: MAIN, workflows: ['.github/workflows/ci.yml'] });
    expect(POOL_RULES.schedule).toEqual({ ref: MAIN, workflows: ['.github/workflows/ci.yml', '.github/workflows/ci-pool-canary.yml'] });
    expect(POOL_RULES.workflow_dispatch).toEqual(POOL_RULES.schedule);
    expect(POOL_RULES.workflow_run).toEqual({ ref: MAIN, workflows: ['.github/workflows/culprit.yml'] });
    expect(POOL_LABEL).toBe('ccrc-ci');
    expect(Object.isFrozen(POOL_RULES)).toBe(true);
    expect(Object.getPrototypeOf(POOL_RULES)).toBeNull();
  });

  it('the queue ref is a queue entry on main, with a pull request number and a full commit id', () => {
    expect(QUEUE_REF.test(QREF)).toBe(true);
    for (const bad of [
      `refs/heads/gh-readonly-queue/other/pr-42-${SHA}`, `refs/heads/gh-readonly-queue/main/pr-42-${SHA.slice(1)}`,
      `refs/heads/gh-readonly-queue/main/pr-0-${SHA}`, `refs/heads/gh-readonly-queue/main/pr-42-${SHA}/x`,
      `refs/heads/x/gh-readonly-queue/main/pr-42-${SHA}`, `refs/heads/gh-readonly-queue/main/pr-42-${'A'.repeat(40)}`,
      MAIN, 'refs/heads/feature',
    ]) expect(QUEUE_REF.test(bad), bad).toBe(false);
  });
});

describe('every event, both sides: only the table passes', () => {
  for (const side of ['ctl', 'hook'] as const) {
    for (const event of ALL_EVENTS) {
      const inTable = POOL_EVENTS.includes(event);
      it(`${side} ${JSON.stringify(event)} -> ${inTable ? 'allowed' : 'refused'}`, () => {
        const q = { ...allowed(inTable ? event : 'push', side), event };
        const v = mayRun(q);
        expect(v.ok).toBe(inTable);
        if (!inTable) expect(v.why).toMatch(/^refused: /);
      });
    }
  }

  it('the controller journal line for a pull request reads `refused: event pull_request` (plan P2.6 greps it)', () => {
    expect(mayRun({ ...allowed('push', 'ctl'), event: 'pull_request' }).why).toBe('refused: event pull_request');
  });

  it('refuses a missing or malformed question outright', () => {
    for (const q of [null, undefined, 'push', 42, {}, { side: 'ctl' }, { ...allowed('push', 'ctl'), side: 'both' }]) {
      expect(mayRun(q as Input).ok, JSON.stringify(q)).toBe(false);
    }
  });
});

/** One field away from an allowed question, refused. `rows` are [label, event, side, patch]. */
const MUTATIONS: Array<[string, string, 'ctl' | 'hook' | 'both', Partial<Input>]> = [
  ['push to another branch', 'push', 'both', { ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') }],
  ['push of a tag', 'push', 'both', { ref: 'refs/tags/v1.0.0', workflowRef: wf('ci.yml', 'refs/tags/v1.0.0') }],
  ['workflow_dispatch on a feature ref', 'workflow_dispatch', 'both',
    { ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') }],
  ['schedule on a feature ref', 'schedule', 'both', { ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') }],
  ['merge group on another base', 'merge_group', 'both', {
    ref: `refs/heads/gh-readonly-queue/release/pr-42-${SHA}`, workflowRef: wf('ci.yml', `refs/heads/gh-readonly-queue/release/pr-42-${SHA}`),
  }],
  ['a workflow file not on the list', 'push', 'both', { workflowRef: wf('release.yml', MAIN) }],
  ['the canary on push', 'push', 'both', { workflowRef: wf('ci-pool-canary.yml', MAIN) }],
  ['the canary in the queue', 'merge_group', 'both', { workflowRef: wf('ci-pool-canary.yml', QREF) }],
  ['workflow_run of ci.yml', 'workflow_run', 'both', { workflowRef: wf('ci.yml', MAIN) }],
  ['a workflow from another repository', 'push', 'both', { workflowRef: wf('ci.yml', MAIN, 'org-b/repo-b') }],
  ['a workflow at another ref than the run', 'push', 'both', { workflowRef: wf('ci.yml', 'refs/heads/feature') }],
  ['a workflow path outside .github/workflows', 'push', 'both', { workflowRef: `${REPO}/ci.yml@${MAIN}` }],
  ['another repository id', 'push', 'both', { repoId: 3003 }],
  ['a fork as the head repository', 'push', 'both', { headRepoId: FORK_ID }],
  ['no head repository', 'push', 'both', { headRepoId: null }],
  ['no expected repository id configured', 'push', 'both', { expectedRepoId: undefined }],
  ['an expected repository id of 0', 'push', 'both', { expectedRepoId: 0 }],
  ['a repository id that is not an integer', 'push', 'both', { repoId: '1001.0' }],
  ['a malformed repository name', 'push', 'both', { repoFullName: 'repo-a' }],
  ['a merge group with a fork\'s pull request', 'merge_group', 'ctl', { groupPrsFromThisRepo: false }],
  ['a merge group whose provenance was not measured', 'merge_group', 'ctl', { groupPrsFromThisRepo: null }],
  ['a merge group run the controller did not approve', 'merge_group', 'hook', { approvedRunIds: ['5', '6'] }],
  ['a merge group with no approved runs at all', 'merge_group', 'hook', { approvedRunIds: [] }],
  ['a merge group with no run id', 'merge_group', 'hook', { runId: undefined }],
  ['a payload that disagrees with the environment', 'push', 'hook', { payloadAgrees: false }],
  ['workflow_run with no triggering run', 'workflow_run', 'both', { upstream: null }],
  ['workflow_run triggered from a branch', 'workflow_run', 'both', { upstream: { event: 'push', headBranch: 'feature', headRepoId: REPO_ID } }],
  ['workflow_run triggered from a fork', 'workflow_run', 'both', { upstream: { event: 'push', headBranch: 'main', headRepoId: FORK_ID } }],
  ['workflow_run triggered by a pull request', 'workflow_run', 'hook', { upstream: { event: 'pull_request', headBranch: 'main', headRepoId: REPO_ID } }],
];

describe('one field away from an allowed run is refused', () => {
  for (const event of POOL_EVENTS) {
    for (const side of ['ctl', 'hook'] as const) {
      it(`the base question is allowed: ${side} ${event}`, () => {
        expect(mayRun(allowed(event, side))).toEqual({ ok: true, why: expect.stringMatching(/^allowed: /) });
      });
    }
  }
  for (const [label, event, sides, patch] of MUTATIONS) {
    for (const side of sides === 'both' ? (['ctl', 'hook'] as const) : [sides]) {
      it(`${side}: ${label}`, () => {
        const v = mayRun({ ...allowed(event, side), ...patch });
        expect(v.ok).toBe(false);
        expect(v.why).toMatch(/^refused: /);
      });
    }
  }
});

/**
 * Each refusal the plan names (P1.1), with the one clause of pool-policy.mjs that makes it. Deleting that clause from a
 * copy of the module must take the refusal away, which proves the case is refused by its own clause.
 */
const CLAUSES: Array<{ label: string; q: Input; clause: string }> = [
  { label: 'pull_request', q: { ...allowed('push', 'ctl'), event: 'pull_request' },
    clause: "if (!Object.hasOwn(POOL_RULES, event)) return refuse(`event ${event}`);" },
  { label: 'pull_request_target', q: { ...allowed('push', 'hook'), event: 'pull_request_target' },
    clause: "if (!Object.hasOwn(POOL_RULES, event)) return refuse(`event ${event}`);" },
  { label: 'push to another branch', q: { ...allowed('push', 'ctl'), ref: 'refs/heads/feature', workflowRef: wf('ci.yml', 'refs/heads/feature') },
    clause: 'if (!refOk) return refuse(`ref ${ref} for ${event}`);' },
  { label: 'workflow_dispatch on a feature ref', q: { ...allowed('workflow_dispatch', 'hook'), ref: 'refs/heads/feature', workflowRef: wf('ci-pool-canary.yml', 'refs/heads/feature') },
    clause: 'if (!refOk) return refuse(`ref ${ref} for ${event}`);' },
  { label: 'a workflow file not on the list', q: { ...allowed('push', 'ctl'), workflowRef: wf('release.yml', MAIN) },
    clause: 'if (!rule.workflows.includes(wfPath)) return refuse(`workflow ${wfPath} for ${event}`);' },
  { label: 'workflow_run of a file other than culprit.yml', q: { ...allowed('workflow_run', 'hook'), workflowRef: wf('ci.yml', MAIN) },
    clause: 'if (!rule.workflows.includes(wfPath)) return refuse(`workflow ${wfPath} for ${event}`);' },
  { label: 'another repository id', q: { ...allowed('push', 'ctl'), repoId: 3003 },
    clause: 'if (repo !== expected) return refuse(`repository ${show(input.repoId)} is not ${expected}`);' },
  { label: 'a fork as the head repository', q: { ...allowed('push', 'ctl'), headRepoId: FORK_ID },
    clause: 'if (head !== expected) return refuse(`head repository ${show(input.headRepoId)} is not ${expected} (a fork)`);' },
  { label: 'a merge group with a fork\'s pull request (controller)', q: { ...allowed('merge_group', 'ctl'), groupPrsFromThisRepo: false },
    clause: 'if (input.groupPrsFromThisRepo !== true) {' },
  { label: 'a merge group the controller did not approve (hook)', q: { ...allowed('merge_group', 'hook'), approvedRunIds: ['5'] },
    clause: 'if (!Array.isArray(approved) || !approved.some((a) => id(a) === run)) {' },
  { label: 'a workflow from another repository', q: { ...allowed('push', 'hook'), workflowRef: wf('ci.yml', MAIN, 'org-b/repo-b') },
    clause: 'if (wfRepo !== repoFullName) return refuse(`workflow ${workflowRef} is not in ${repoFullName}`);' },
  { label: 'workflow_run triggered from a branch', q: { ...allowed('workflow_run', 'ctl'), upstream: { event: null, headBranch: 'feature', headRepoId: REPO_ID } },
    clause: "if (up.headBranch !== 'main') return refuse(`workflow_run triggered from branch ${show(up.headBranch)}`);" },
  { label: 'workflow_run triggered from a fork', q: { ...allowed('workflow_run', 'ctl'), upstream: { event: null, headBranch: 'main', headRepoId: FORK_ID } },
    clause: 'if (id(up.headRepoId) !== expected) return refuse(`workflow_run triggered from repository ${show(up.headRepoId)} (a fork)`);' },
  { label: 'workflow_run triggered by a pull request (hook)', q: { ...allowed('workflow_run', 'hook'), upstream: { event: 'pull_request', headBranch: 'main', headRepoId: REPO_ID } },
    clause: "if (side === 'hook' && !UPSTREAM_EVENTS.includes(" },
  { label: 'a payload that disagrees (hook)', q: { ...allowed('push', 'hook'), payloadAgrees: false },
    clause: "if (side === 'hook' && input.payloadAgrees !== true) return refuse(" },
];

describe('red-first: each named refusal is made by its own clause (the clause deleted, the refusal goes)', () => {
  const source = readFileSync(POLICY, 'utf8');
  const dir = mkTmp('ci-pool-policy-mutant-');

  /** The module with the statement that starts at `clause` removed: one line, or the block it opens. */
  function without(clause: string): string {
    const at = source.indexOf(clause);
    expect(at, `clause not found: ${clause}`).toBeGreaterThan(-1);
    expect(source.indexOf(clause, at + 1), `clause not unique: ${clause}`).toBe(-1);
    const lineStart = source.lastIndexOf('\n', at) + 1;
    const lineEnd = source.indexOf('\n', at);
    const line = source.slice(lineStart, lineEnd);
    if (!line.trimEnd().endsWith('{')) return source.slice(0, lineStart) + source.slice(lineEnd + 1);
    // A block: remove through its matching close at the same indentation.
    const indent = /^\s*/.exec(line)![0];
    const close = source.indexOf(`\n${indent}}\n`, lineEnd);
    return source.slice(0, lineStart) + source.slice(close + indent.length + 3);
  }

  let n = 0;
  for (const { label, q, clause } of CLAUSES) {
    it(label, async () => {
      const original = mayRun(q);
      expect(original.ok, `${label} must be refused by the real module`).toBe(false);
      n += 1;
      const file = path.join(dir, `mutant-${n}.mjs`);
      writeFileSync(file, without(clause));
      const mutant = await import(pathToFileURL(file).href) as { mayRun: typeof mayRun };
      let after: { ok: boolean; why: string } | 'threw';
      try { after = mutant.mayRun(q); } catch { after = 'threw'; }
      expect(after, `${label}: still refused the same way with its clause deleted`).not.toEqual(original);
      if (after !== 'threw') expect(after.why).not.toBe(original.why);
    });
  }
});

describe('the hook arm reads the runner\'s values and the payload', () => {
  const env = (over: Record<string, string | undefined> = {}): Record<string, string | undefined> => ({
    GITHUB_EVENT_NAME: 'push', GITHUB_REF: MAIN, GITHUB_WORKFLOW_REF: wf('ci.yml', MAIN),
    GITHUB_REPOSITORY: REPO, GITHUB_REPOSITORY_ID: String(REPO_ID), GITHUB_RUN_ID: '777',
    CCRC_CI_REPO_ID: String(REPO_ID), CCRC_CI_APPROVED_RUNS: '5,777', ...over,
  });
  const pushPayload = { ref: MAIN, repository: { id: REPO_ID } };

  it('allows a push to main whose payload agrees', () => {
    expect(mayRun(fromHook(env(), pushPayload)).ok).toBe(true);
  });
  it('refuses with no payload, a payload of another repository, or another ref', () => {
    expect(mayRun(fromHook(env(), null)).ok).toBe(false);
    expect(mayRun(fromHook(env(), { ref: MAIN, repository: { id: FORK_ID } })).ok).toBe(false);
    expect(mayRun(fromHook(env(), { ref: 'refs/heads/feature', repository: { id: REPO_ID } })).ok).toBe(false);
  });
  it('refuses when the expected repository id is missing from the container', () => {
    expect(mayRun(fromHook(env({ CCRC_CI_REPO_ID: undefined }), pushPayload)).why).toMatch(/no expected repository/);
  });
  it('a merge group: allowed only for a run on the approved list, with a payload naming the same group on main', () => {
    const e = env({ GITHUB_EVENT_NAME: 'merge_group', GITHUB_REF: QREF, GITHUB_WORKFLOW_REF: wf('ci.yml', QREF) });
    const p = { repository: { id: REPO_ID }, merge_group: { head_ref: QREF, base_ref: MAIN } };
    expect(mayRun(fromHook(e, p)).ok).toBe(true);
    expect(mayRun(fromHook({ ...e, CCRC_CI_APPROVED_RUNS: '5' }, p)).ok).toBe(false);
    expect(mayRun(fromHook({ ...e, CCRC_CI_APPROVED_RUNS: '' }, p)).ok).toBe(false);
    expect(mayRun(fromHook(e, { ...p, merge_group: { head_ref: QREF, base_ref: 'refs/heads/other' } })).ok).toBe(false);
    expect(mayRun(fromHook(e, { ...p, merge_group: { head_ref: 'refs/heads/x', base_ref: MAIN } })).ok).toBe(false);
  });
  it('a workflow_run: the triggering run comes from the payload', () => {
    const e = env({ GITHUB_EVENT_NAME: 'workflow_run', GITHUB_WORKFLOW_REF: wf('culprit.yml', MAIN) });
    const ok = { repository: { id: REPO_ID }, workflow_run: { event: 'push', head_branch: 'main', head_repository: { id: REPO_ID } } };
    expect(mayRun(fromHook(e, ok)).ok).toBe(true);
    expect(mayRun(fromHook(e, { ...ok, workflow_run: { ...ok.workflow_run, event: 'pull_request' } })).ok).toBe(false);
    expect(mayRun(fromHook(e, { ...ok, workflow_run: { ...ok.workflow_run, head_repository: { id: FORK_ID } } })).ok).toBe(false);
    expect(mayRun(fromHook(e, { repository: { id: REPO_ID } })).ok).toBe(false);
  });
  it('payloadAgrees: schedule carries no ref, and still needs the same repository', () => {
    expect(payloadAgrees('schedule', env(), { repository: { id: REPO_ID } })).toBe(true);
    expect(payloadAgrees('schedule', env(), { repository: { id: FORK_ID } })).toBe(false);
    expect(payloadAgrees('schedule', env(), {})).toBe(false);
  });
});

describe('the controller arm reads a run as the REST API lists it', () => {
  const run = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 777, event: 'push', head_branch: 'main', path: '.github/workflows/ci.yml',
    repository: { id: REPO_ID, full_name: REPO }, head_repository: { id: REPO_ID, full_name: REPO }, ...over,
  });
  it('allows a push to main', () => {
    expect(mayRun(fromApiRun(run(), { expectedRepoId: REPO_ID })).ok).toBe(true);
  });
  it('refuses a fork\'s pull request run, even from a branch the fork calls main', () => {
    const pr = run({ event: 'pull_request', head_repository: { id: FORK_ID, full_name: 'someone/repo-a' } });
    expect(mayRun(fromApiRun(pr, { expectedRepoId: REPO_ID })).why).toBe('refused: event pull_request');
    const disguised = run({ head_repository: { id: FORK_ID, full_name: 'someone/repo-a' } });
    expect(mayRun(fromApiRun(disguised, { expectedRepoId: REPO_ID })).ok).toBe(false);
  });
  it('a merge group needs the controller\'s own measurement of its pull requests', () => {
    const mg = run({ event: 'merge_group', head_branch: QREF.slice('refs/heads/'.length) });
    expect(mayRun(fromApiRun(mg, { expectedRepoId: REPO_ID, groupPrsFromThisRepo: true })).ok).toBe(true);
    expect(mayRun(fromApiRun(mg, { expectedRepoId: REPO_ID, groupPrsFromThisRepo: false })).ok).toBe(false);
    expect(mayRun(fromApiRun(mg, { expectedRepoId: REPO_ID })).ok).toBe(false);
  });
  it('a workflow_run of culprit.yml from main is allowed; from another branch it is not', () => {
    const wr = run({ event: 'workflow_run', path: '.github/workflows/culprit.yml' });
    expect(mayRun(fromApiRun(wr, { expectedRepoId: REPO_ID })).ok).toBe(true);
    expect(mayRun(fromApiRun({ ...wr, head_branch: 'feature' }, { expectedRepoId: REPO_ID })).ok).toBe(false);
  });
  it('a run with no branch, no path or no repository is refused', () => {
    for (const r of [run({ head_branch: null }), run({ path: undefined }), run({ repository: undefined }), null, {}]) {
      expect(mayRun(fromApiRun(r, { expectedRepoId: REPO_ID })).ok).toBe(false);
    }
  });
});
