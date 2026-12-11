// Which jobs may run on a spot runner (fast-merge spec §15.1, revised for AWS spot runners, D-TBD-spot-runners).
//
// This repository is public, and a label routes a job without granting anything: a pull request can name the spot
// runners' label in its own copy of a workflow. So each spot runner runs this module's `hook` arm before the first
// step of its one job (`ACTIONS_RUNNER_HOOK_JOB_STARTED`, baked into the image by provision.sh), and a non-zero exit
// fails the job before any of its code runs. The runner, and the instance under it, are then thrown away.
//
// The image bakes this file from a commit of `main`, never from the job's checkout, and the hook reads only what a
// workflow cannot set: the runner's default `GITHUB_*` variables and the repository name baked into the image. A merge
// group's pull request is read once from the public API (no token: each instance has its own address and makes one
// call), and an unreadable answer refuses, so the hook fails closed.
//
// Pure decisions are `mayRun` and `prNumberOfQueueRef`; `decideHook` gathers the inputs through an injected reader;
// the CLI at the bottom is the only part that touches the environment, a file and the network.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MAIN = 'refs/heads/main';
const QUEUE = /^refs\/heads\/gh-readonly-queue\/main\/pr-(\d+)-[0-9a-f]+$/;

/** The rows that may reach a spot runner: event, ref test, workflow files. Everything else is refused. */
export const ROWS = [
  { event: 'merge_group', ref: (r) => QUEUE.test(r), workflows: ['ci.yml'] },
  { event: 'push', ref: (r) => r === MAIN, workflows: ['ci.yml'] },
  { event: 'schedule', ref: (r) => r === MAIN, workflows: ['ci.yml', 'ci-pool-canary.yml'] },
  { event: 'workflow_dispatch', ref: (r) => r === MAIN, workflows: ['ci.yml', 'ci-pool-canary.yml'] },
  // D-9582: the culprit's bisect is a workflow_run job of culprit.yml, which runs main's own definition.
  { event: 'workflow_run', ref: (r) => r === MAIN, workflows: ['culprit.yml'] },
];

/**
 * @typedef {{ event: string, ref: string, workflowRef: string, repository: string, expectedRepository: string,
 *   groupFromFork?: boolean | null }} JobFacts
 * @typedef {{ ok: boolean, why: string }} Verdict
 */

/** The pull request number a merge-queue ref names, or null.
 *  @param {string | undefined} ref
 *  @returns {number | null} */
export function prNumberOfQueueRef(ref) {
  const m = QUEUE.exec(ref ?? '');
  return m ? Number(m[1]) : null;
}

/**
 * May this job run here? `groupFromFork` matters for `merge_group` only: false admits, true refuses, and null or
 * undefined (unmeasured) refuses. Returns `{ ok, why }`; `why` is one line for the job log.
 * @param {JobFacts} facts
 * @returns {Verdict}
 */
export function mayRun({ event, ref, workflowRef, repository, expectedRepository, groupFromFork }) {
  if (!expectedRepository) return { ok: false, why: 'refused: no expected repository in the image' };
  if (repository !== expectedRepository) return { ok: false, why: `refused: repository ${repository || '(unset)'}` };
  if (!event) return { ok: false, why: 'refused: event (unset)' };
  const row = ROWS.find((r) => r.event === event);
  if (!row) return { ok: false, why: `refused: event ${event}` };
  if (!row.ref(ref ?? '')) return { ok: false, why: `refused: ref ${ref || '(unset)'} for event ${event}` };
  // GITHUB_WORKFLOW_REF is `<owner>/<repo>/.github/workflows/<file>@<ref>`: the workflow must be this repository's
  // own file at the run's own ref, so a reusable workflow from elsewhere, or a file from another ref, is refused.
  const prefix = `${expectedRepository}/.github/workflows/`;
  const at = (workflowRef ?? '').lastIndexOf('@');
  const path = at < 0 ? '' : workflowRef.slice(0, at);
  if (!path.startsWith(prefix) || workflowRef.slice(at + 1) !== ref) {
    return { ok: false, why: `refused: workflow ref ${workflowRef || '(unset)'}` };
  }
  const file = path.slice(prefix.length);
  if (!row.workflows.includes(file)) return { ok: false, why: `refused: workflow ${file} for event ${event}` };
  if (event === 'merge_group') {
    if (groupFromFork === true) return { ok: false, why: 'refused: the merge group holds a pull request from a fork' };
    if (groupFromFork !== false) return { ok: false, why: 'refused: the merge group pull request is unmeasured' };
  }
  return { ok: true, why: `admitted: ${event} ${ref} ${file}` };
}

/**
 * Gather the inputs from the runner's environment and decide. `readPr(n)` answers `{ headRepository }` for pull
 * request n of the expected repository, or throws; it is asked only for a merge group.
 * @param {Record<string, string | undefined>} env
 * @param {string} expectedRepository
 * @param {(n: number) => Promise<{ headRepository: string }>} readPr
 * @returns {Promise<Verdict>}
 */
export async function decideHook(env, expectedRepository, readPr) {
  /** @type {JobFacts} */
  const input = {
    event: env.GITHUB_EVENT_NAME ?? '',
    ref: env.GITHUB_REF ?? '',
    workflowRef: env.GITHUB_WORKFLOW_REF ?? '',
    repository: env.GITHUB_REPOSITORY ?? '',
    expectedRepository,
    groupFromFork: null,
  };
  if (input.event === 'merge_group') {
    const n = prNumberOfQueueRef(input.ref);
    if (n !== null) {
      try {
        const { headRepository } = await readPr(n);
        if (typeof headRepository === 'string' && headRepository !== '') {
          input.groupFromFork = headRepository !== expectedRepository;
        }
      } catch {
        input.groupFromFork = null;
      }
    }
  }
  return mayRun(input);
}

async function readPrFromApi(repository, n) {
  const res = await fetch(`https://api.github.com/repos/${repository}/pulls/${n}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'ci-runners-job-policy' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  return { headRepository: body?.head?.repo?.full_name ?? '' };
}

async function main(argv) {
  if (argv[0] !== 'hook') {
    console.error('usage: job-policy.mjs hook');
    return 2;
  }
  let expected = '';
  try {
    expected = readFileSync(process.env.CCRC_POLICY_EXPECTED_FILE || '/opt/ccrc-ci/expected-repository', 'utf8').trim();
  } catch {
    expected = '';
  }
  const verdict = await decideHook(process.env, expected, (n) => readPrFromApi(expected, n));
  console.log(`ci-runners job policy: ${verdict.why}`);
  return verdict.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => {
    console.error(`ci-runners job policy: refused: ${err?.message ?? err}`);
    process.exit(1);
  });
}
