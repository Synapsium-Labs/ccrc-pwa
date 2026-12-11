// The CI pool's trust rule (spec 2026-12-10 fast merge, §15.1): which workflow jobs may run on the self-hosted pool.
//
// This repository is public, and nothing on GitHub's side keeps a pull request's job off a runner it can name: labels
// route jobs and grant nothing, and a pull request can edit a workflow's `runs-on`. So the rule is enforced by the pool,
// twice, by this one module:
//
//   - the controller (`pool-ctl.mjs`, on the host) asks `mayRun` with the API's fields before it mints a runner for a
//     queued job, and mints nothing for a refusal;
//   - the job-started hook (`job-started.sh`, inside the container, baked into the image from `main`) asks `mayRun`
//     again with the runner's own `GITHUB_*` values and the event payload, after GitHub assigned the job and before any
//     step runs. A non-zero exit fails the job before it starts. That covers the race the controller cannot close:
//     GitHub gives a new runner to ANY queued job whose labels match, so a pull request's job that names the pool's
//     label can take a runner minted for a trusted job.
//
// Two checks of one rule are legitimately different here: they run on opposite sides of a security boundary (the host
// and the container) and at different times (before assignment and after it). Both call this module, so the rule is
// written once.
//
// What each side can measure differs in two places, and the rule says so rather than letting a missing field pass:
//   - A merge group that holds a fork's pull request is never minted a runner (D-9580). The controller measures it (it reads
//     each pull request in the group). The hook cannot (a job has no token before its steps), so the hook instead
//     requires the merge-group run to be one the controller approved: the controller hands its approved run ids to
//     the slot, and the slot to the container. A fork's group is never on that list.
//   - A `workflow_run` job (the culprit's bisect) runs `main`'s own definition, but it is triggered by another run.
//     Both sides require that run to be on `main` of this repository; the hook also reads its event from the payload
//     and requires `push` (the controller's API listing does not carry it).
//
// REFUSED BY DEFAULT: an event, ref, workflow or repository the table does not name is refused, and so is any field
// that is missing, malformed or of the wrong type. The CLI's exit code is 1 from the moment this module loads, and
// only an allowed verdict sets 0, so a crash before the verdict is a refusal.
//
// Pure: `mayRun`, `fromHook` and `fromApiRun` make no I/O. The CLI reads the environment, the payload file and stdin.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

process.exitCode = 1;

/** The label the pool's runners carry, and the only one a job may name to reach them. */
export const POOL_LABEL = 'ccrc-ci';

const MAIN = 'refs/heads/main';
const CI = '.github/workflows/ci.yml';
const CANARY = '.github/workflows/ci-pool-canary.yml';
const CULPRIT = '.github/workflows/culprit.yml';

/** A merge-queue ref: `refs/heads/gh-readonly-queue/main/pr-<number>-<the 40-hex commit the entry was built on>`. */
export const QUEUE_REF = /^refs\/heads\/gh-readonly-queue\/main\/pr-([1-9][0-9]{0,9})-([0-9a-f]{40})$/;

/**
 * The table (spec §15.1). One row per event that may reach the pool; anything else is refused. `ref` is the exact ref
 * or a pattern; `workflows` the workflow files whose jobs may run for that event.
 * @type {Readonly<Record<string, { ref: string | RegExp, workflows: readonly string[] }>>}
 */
export const POOL_RULES = Object.freeze(Object.assign(Object.create(null), {
  merge_group: Object.freeze({ ref: QUEUE_REF, workflows: Object.freeze([CI]) }),
  push: Object.freeze({ ref: MAIN, workflows: Object.freeze([CI]) }),
  schedule: Object.freeze({ ref: MAIN, workflows: Object.freeze([CI, CANARY]) }),
  workflow_dispatch: Object.freeze({ ref: MAIN, workflows: Object.freeze([CI, CANARY]) }),
  // The culprit's bisect (D-9582): decision 3 lists the four rows above; this one runs main's own definition.
  workflow_run: Object.freeze({ ref: MAIN, workflows: Object.freeze([CULPRIT]) }),
}));

/** The events the table names, in its order. */
export const POOL_EVENTS = Object.freeze(Object.keys(POOL_RULES));

/** What may have triggered a `workflow_run` job on the pool: the post-merge verify is a push to `main`. */
export const UPSTREAM_EVENTS = Object.freeze(['push']);

const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const WORKFLOW_REF = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml)@(refs\/[^\s@]+)$/;

/** A positive safe integer from a number or a string of digits; anything else is null. */
export function id(v) {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : null;
  if (typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)) {
    const n = Number(v);
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

const refuse = (why) => ({ ok: false, why: `refused: ${why}` });
const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v));

/**
 * The rule. Returns `{ ok, why }`; `why` starts `allowed:` or `refused:`.
 *
 * @param {{
 *   side: 'ctl' | 'hook',
 *   event: unknown, ref: unknown, workflowRef: unknown, repoFullName: unknown,
 *   repoId: unknown, expectedRepoId: unknown, headRepoId: unknown,
 *   groupPrsFromThisRepo?: unknown, payloadAgrees?: unknown,
 *   runId?: unknown, approvedRunIds?: unknown,
 *   upstream?: { event?: unknown, headBranch?: unknown, headRepoId?: unknown } | null,
 * }} input
 * @returns {{ ok: boolean, why: string }}
 */
export function mayRun(input) {
  if (input === null || typeof input !== 'object') return refuse('no input');
  const { side, event, ref, workflowRef, repoFullName } = input;
  if (side !== 'ctl' && side !== 'hook') return refuse(`side ${show(side)}`);

  // The event first: the controller's journal line for a pull request's job reads `refused: event pull_request`.
  if (typeof event !== 'string' || event === '') return refuse('no event');
  if (!Object.hasOwn(POOL_RULES, event)) return refuse(`event ${event}`);
  const rule = POOL_RULES[event];
  if (side === 'hook' && input.payloadAgrees !== true) return refuse('the event payload is unreadable or disagrees with the environment');

  // The repository: this one, by id, and the code's head repository too (a fork's run carries the fork's id there).
  const expected = id(input.expectedRepoId);
  if (expected === null) return refuse('no expected repository id is configured');
  const repo = id(input.repoId);
  if (repo !== expected) return refuse(`repository ${show(input.repoId)} is not ${expected}`);
  const head = id(input.headRepoId);
  if (head !== expected) return refuse(`head repository ${show(input.headRepoId)} is not ${expected} (a fork)`);
  if (typeof repoFullName !== 'string' || !REPO_NAME.test(repoFullName)) return refuse(`repository name ${show(repoFullName)}`);

  // The ref.
  if (typeof ref !== 'string') return refuse(`no ref for ${event}`);
  const refOk = typeof rule.ref === 'string' ? ref === rule.ref : rule.ref.test(ref);
  if (!refOk) return refuse(`ref ${ref} for ${event}`);

  // The workflow file, at that same ref, in this repository.
  if (typeof workflowRef !== 'string') return refuse(`no workflow ref for ${event}`);
  const w = WORKFLOW_REF.exec(workflowRef);
  if (!w) return refuse(`workflow ref ${workflowRef}`);
  const [, wfRepo, wfPath, wfRef] = w;
  if (wfRepo !== repoFullName) return refuse(`workflow ${workflowRef} is not in ${repoFullName}`);
  if (wfRef !== ref) return refuse(`workflow ref ${wfRef} is not the run's ref ${ref}`);
  if (!rule.workflows.includes(wfPath)) return refuse(`workflow ${wfPath} for ${event}`);

  if (event === 'merge_group') {
    if (side === 'ctl') {
      // Measured by the controller from the group's pull requests: true only when every one is from this repository.
      if (input.groupPrsFromThisRepo !== true) {
        return refuse(input.groupPrsFromThisRepo === false
          ? 'merge group holds a pull request from a fork'
          : 'merge group provenance not measured');
      }
    } else {
      const run = id(input.runId);
      if (run === null) return refuse(`run id ${show(input.runId)}`);
      const approved = input.approvedRunIds;
      if (!Array.isArray(approved) || !approved.some((a) => id(a) === run)) {
        return refuse(`merge group run ${run} was not approved by the controller`);
      }
    }
  }

  if (event === 'workflow_run') {
    const up = input.upstream;
    if (up === null || typeof up !== 'object') return refuse('workflow_run with no triggering run');
    if (up.headBranch !== 'main') return refuse(`workflow_run triggered from branch ${show(up.headBranch)}`);
    if (id(up.headRepoId) !== expected) return refuse(`workflow_run triggered from repository ${show(up.headRepoId)} (a fork)`);
    // The controller's run listing carries no triggering event; the hook reads it from the payload and must see it.
    if (side === 'hook' && !UPSTREAM_EVENTS.includes(/** @type {string} */ (up.event))) {
      return refuse(`workflow_run triggered by ${show(up.event)}`);
    }
  }

  return { ok: true, why: `allowed: ${event} ${wfPath}@${ref}` };
}

/**
 * The hook's input, from the runner's environment and the event payload it wrote. GitHub sets the `GITHUB_*` values and
 * the payload from the job message, and a workflow cannot override them; `CCRC_CI_*` come from the container's
 * environment, which the slot set and the job's steps (which have not run yet) cannot reach.
 *
 * @param {Record<string, string | undefined>} env
 * @param {unknown} payload the parsed `GITHUB_EVENT_PATH` file, or null when it could not be read
 */
export function fromHook(env, payload) {
  const p = payload !== null && typeof payload === 'object' ? /** @type {Record<string, any>} */ (payload) : null;
  const event = env.GITHUB_EVENT_NAME;
  const upstream = event === 'workflow_run' && p !== null && p.workflow_run !== null && typeof p.workflow_run === 'object'
    ? { event: p.workflow_run.event, headBranch: p.workflow_run.head_branch, headRepoId: p.workflow_run.head_repository?.id }
    : null;
  const approved = typeof env.CCRC_CI_APPROVED_RUNS === 'string' && env.CCRC_CI_APPROVED_RUNS !== ''
    ? env.CCRC_CI_APPROVED_RUNS.split(',')
    : [];
  return {
    side: /** @type {const} */ ('hook'),
    event,
    ref: env.GITHUB_REF,
    workflowRef: env.GITHUB_WORKFLOW_REF,
    repoFullName: env.GITHUB_REPOSITORY,
    repoId: env.GITHUB_REPOSITORY_ID,
    expectedRepoId: env.CCRC_CI_REPO_ID,
    // The payload names the repository too; the hook reads its head repository from there, and only when the payload
    // agrees with the environment (`payloadAgrees`).
    headRepoId: p?.repository?.id,
    payloadAgrees: payloadAgrees(event, env, p),
    runId: env.GITHUB_RUN_ID,
    approvedRunIds: approved,
    upstream,
  };
}

/**
 * Whether the event payload describes the same run as the environment: the same repository, and for the events that
 * carry one, the same ref. An unreadable payload never agrees.
 * @param {unknown} event @param {Record<string, string | undefined>} env @param {Record<string, any> | null} p
 */
export function payloadAgrees(event, env, p) {
  if (p === null) return false;
  if (id(p.repository?.id) === null || id(p.repository?.id) !== id(env.GITHUB_REPOSITORY_ID)) return false;
  if (event === 'merge_group') return p.merge_group?.head_ref === env.GITHUB_REF && p.merge_group?.base_ref === MAIN;
  if (event === 'push' || event === 'workflow_dispatch') return p.ref === env.GITHUB_REF;
  return true;
}

/**
 * The controller's input, from one workflow run as the REST API lists it (`GET /repos/{repo}/actions/runs`).
 * `groupPrsFromThisRepo` is the controller's own measurement of a merge group (`pool-ctl.mjs#groupFromThisRepo`).
 *
 * @param {any} run
 * @param {{ expectedRepoId: unknown, groupPrsFromThisRepo?: boolean | null }} opts
 */
export function fromApiRun(run, opts) {
  const r = run !== null && typeof run === 'object' ? run : {};
  const branch = typeof r.head_branch === 'string' && r.head_branch !== '' ? r.head_branch : null;
  const ref = branch === null ? null : `refs/heads/${branch}`;
  const full = r.repository?.full_name;
  const path = r.path;
  return {
    side: /** @type {const} */ ('ctl'),
    event: r.event,
    ref,
    workflowRef: typeof full === 'string' && typeof path === 'string' && ref !== null ? `${full}/${path}@${ref}` : null,
    repoFullName: full,
    repoId: r.repository?.id,
    expectedRepoId: opts.expectedRepoId,
    headRepoId: r.head_repository?.id,
    groupPrsFromThisRepo: opts.groupPrsFromThisRepo ?? null,
    upstream: r.event === 'workflow_run' ? { event: null, headBranch: branch, headRepoId: r.head_repository?.id } : null,
  };
}

/** The largest payload the hook reads: GitHub caps webhook payloads at 25 MB. */
const PAYLOAD_MAX = 25 * 1024 * 1024;

function readPayload(path) {
  if (typeof path !== 'string' || path === '') return null;
  try {
    const text = readFileSync(path, 'utf8');
    if (text.length > PAYLOAD_MAX) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function main() {
  const [arm] = process.argv.slice(2);
  let verdict;
  if (arm === 'hook') {
    verdict = mayRun(fromHook(process.env, readPayload(process.env.GITHUB_EVENT_PATH)));
  } else if (arm === 'ctl') {
    // `{ run, expectedRepoId, groupPrsFromThisRepo }` as JSON on stdin: the controller's question, for the doctor and
    // for a person checking a run by hand.
    let q = null;
    try { q = JSON.parse(readFileSync(0, 'utf8')); } catch { q = null; }
    verdict = q === null || typeof q !== 'object'
      ? refuse('no question on stdin')
      : mayRun(fromApiRun(q.run, { expectedRepoId: q.expectedRepoId, groupPrsFromThisRepo: q.groupPrsFromThisRepo }));
  } else {
    console.error('usage: pool-policy.mjs hook | ctl < question.json');
    process.exitCode = 2;
    return;
  }
  (verdict.ok ? console.log : console.error)(`ccrc-ci pool: ${verdict.why}`);
  if (verdict.ok) process.exitCode = 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
