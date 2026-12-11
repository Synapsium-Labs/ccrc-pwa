// Flakes: one retry of the failed files, and a quarantine list (fast-merge spec 2026-12-10 §5, plan PR 1).
//
// A shard's Test step records each file's state (`file-times-reporter.mjs` writes `state: 'pass'|'fail'|'skip'`
// beside its times) and the vitest exit code, and fails nothing itself. This module decides what that run means:
//
//   - `mayRetry(event)`: a failed file is retried once only in a `merge_group`, `push`, `schedule` or
//     `workflow_dispatch` run, never on a pull request, where the author should see the flake (`RETRY_EVENTS`, the
//     one spelling; ci.yml's retry steps carry it as `contains(fromJSON('[…]'), github.event_name)`, and
//     ci-pipeline.test.ts holds the two equal).
//   - `retryPlan({ results, quarantine, today })`: which failed files to retry. More than `MAX_RETRY_FILES` failed
//     files, or more than a quarter of the shard's files, is a break, not a flake: `refuse`, and no retry. A file on
//     the active quarantine list never blocks and is never retried; an entry past its `expires` day is ignored, so the
//     file blocks again.
//   - `retryVerdict({ firstFailed, retryResults })`: `green-with-flakes` when every retried file passed, else `red`.
//   - `checkQuarantine(entries, { exists })`: the list's own rules (at most 10 entries, an issue `#n` each, at most
//     14 days from `added` to `expires`, a file that exists, no entry twice), which ci-quarantine.test.ts runs on the
//     committed list. Nothing here turns red on a calendar date: an expired entry is only ignored.
//
// Paths: `results` and the quarantine list name files repo-relative (`server/test/a.test.ts`); the CLI reads the
// reporter's absolute names and hands vitest package-relative ones. A quarantine entry's optional `test` names the
// case that flakes, for the reader; the whole file is quarantined (it runs in the shard's non-blocking step).
//
// The CLI (run from the package directory, as the shard's steps are):
//
//   node ../.github/ci/retry.mjs quarantine --package server|pwa|browser [--files "<list>" --run-out <file>]
//     $GITHUB_OUTPUT: files=<this shard's quarantined files>, exclude=<--exclude <file> …>; with --files, the list
//     less the quarantined files goes to --run-out, one per line (empty when nothing is left to run).
//   node ../.github/ci/retry.mjs plan --package P --event E --exit N --results <reporter json>
//     $GITHUB_OUTPUT: verdict=green|retry|red, retry=<files>. Exits 1 on red.
//   node ../.github/ci/retry.mjs verdict --package P --files "<retried>" --results <retry reporter json>
//     --job <check name> --out <flakes dir>. Writes <dir>/retry.json, an annotation and a summary; exits 1 on red.
//   node ../.github/ci/retry.mjs quarantine-report --package P --results <reporter json> --job <check name>
//     --out <flakes dir>. Writes <dir>/quarantine.json and a summary line; always exits 0.
//
// `--today YYYY-MM-DD` (UTC today by default) and `--quarantine <file>` (this directory's quarantine.json) are for
// tests. FAILS CLOSED: the exit code is 1 from the moment this module loads, and only a command that finished
// without a red verdict sets 0, as verdict.mjs does — a plan step that stopped early must not read as green, because
// the Test step before it no longer fails on its own.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.exitCode = 1;

/** The events whose runs may retry a failed file once. Never `pull_request`. */
export const RETRY_EVENTS = Object.freeze(['merge_group', 'push', 'schedule', 'workflow_dispatch']);
/** More failed files than this is a break, not a flake. */
export const MAX_RETRY_FILES = 10;
/** The quarantine list's bounds. */
export const MAX_QUARANTINE_ENTRIES = 10;
export const MAX_QUARANTINE_DAYS = 14;

/** Which repo-relative files each shard kind runs: its package directory, and the prefix a quarantined file must have
 *  (the browser leg's files live under pwa/browser/, which the pwa suite excludes). */
export const PACKAGES = Object.freeze({
  server: { dir: 'server', has: (/** @type {string} */ f) => f.startsWith('server/') },
  pwa: { dir: 'pwa', has: (/** @type {string} */ f) => f.startsWith('pwa/') && !f.startsWith('pwa/browser/') },
  browser: { dir: 'pwa', has: (/** @type {string} */ f) => f.startsWith('pwa/browser/') },
});

/**
 * @typedef {{ file: string, test?: string, issue: string, added: string, expires: string, reason: string }} QuarantineEntry
 * @typedef {{ file: string, state: 'pass' | 'fail' | 'skip' }} FileResult
 * @typedef {{ retry: string[], quarantined: string[], refuse: string | null }} RetryPlan
 * @typedef {{ verdict: 'green' | 'retry' | 'red', retry: string[], quarantined: string[], reason: string }} ShardPlan
 */

/** @param {string} event */
export function mayRetry(event) {
  return RETRY_EVENTS.includes(event);
}

/** The entries in force on `today`: an entry holds through its `expires` day, and is ignored after it.
 *  @param {QuarantineEntry[]} quarantine @param {string} today */
export function activeQuarantine(quarantine, today) {
  return quarantine.filter((e) => today <= e.expires);
}

/**
 * @param {{ results: FileResult[], quarantine: QuarantineEntry[], today: string }} o
 * @returns {RetryPlan}
 */
export function retryPlan({ results, quarantine, today }) {
  const held = new Set(activeQuarantine(quarantine, today).map((e) => e.file));
  const failed = results.filter((r) => r.state === 'fail').map((r) => r.file);
  const quarantined = failed.filter((f) => held.has(f));
  const blocking = failed.filter((f) => !held.has(f));
  if (blocking.length > MAX_RETRY_FILES || blocking.length * 4 > results.length) {
    return {
      retry: [], quarantined,
      refuse: `${blocking.length} of ${results.length} files failed (more than ${MAX_RETRY_FILES}, or more than a quarter of the shard): a break, not a flake`,
    };
  }
  return { retry: blocking, quarantined, refuse: null };
}

/**
 * What a shard's first run means: green, a retry of some files, or red.
 * @param {{ event: string, exitCode: number, results: FileResult[], quarantine: QuarantineEntry[], today: string }} o
 * @returns {ShardPlan}
 */
export function planShard({ event, exitCode, results, quarantine, today }) {
  const failed = results.filter((r) => r.state === 'fail');
  if (exitCode === 0 && failed.length === 0) return { verdict: 'green', retry: [], quarantined: [], reason: 'every file passed' };
  if (failed.length === 0) {
    return { verdict: 'red', retry: [], quarantined: [], reason: `vitest exited ${exitCode} and no file was recorded as failed (an error outside a test file, or a run cut short)` };
  }
  const plan = retryPlan({ results, quarantine, today });
  if (!mayRetry(event)) {
    return { verdict: 'red', retry: [], quarantined: plan.quarantined, reason: `a ${event || 'unknown'} run never retries (${RETRY_EVENTS.join(', ')} only)` };
  }
  if (plan.refuse !== null) return { verdict: 'red', retry: [], quarantined: plan.quarantined, reason: plan.refuse };
  if (plan.retry.length === 0) {
    return { verdict: 'green', retry: [], quarantined: plan.quarantined, reason: 'every failed file is quarantined' };
  }
  return { verdict: 'retry', retry: plan.retry, quarantined: plan.quarantined, reason: `${plan.retry.length} failed file(s) retried once` };
}

/**
 * @param {{ firstFailed: string[], retryResults: FileResult[] }} o
 * @returns {'green-with-flakes' | 'red'}
 */
export function retryVerdict({ firstFailed, retryResults }) {
  const state = new Map(retryResults.map((r) => [r.file, r.state]));
  return firstFailed.every((f) => state.get(f) === 'pass') ? 'green-with-flakes' : 'red';
}

const DAY = /^\d{4}-\d\d-\d\d$/;
/** @param {string} s */
const dayMs = (s) => (DAY.test(s) ? Date.parse(`${s}T00:00:00Z`) : Number.NaN);

/**
 * Every rule the list breaks, as one line each; empty when it holds.
 * @param {unknown} entries @param {{ exists: (file: string) => boolean }} io @returns {string[]}
 */
export function checkQuarantine(entries, { exists }) {
  if (!Array.isArray(entries)) return ['the quarantine list is not a JSON array'];
  /** @type {string[]} */
  const problems = [];
  if (entries.length > MAX_QUARANTINE_ENTRIES) problems.push(`${entries.length} entries: at most ${MAX_QUARANTINE_ENTRIES}`);
  const seen = new Set();
  entries.forEach((e, i) => {
    const at = `entry ${i + 1}`;
    if (typeof e !== 'object' || e === null) { problems.push(`${at}: not an object`); return; }
    const { file, test, issue, added, expires, reason } = /** @type {Record<string, unknown>} */ (e);
    if (typeof file !== 'string' || file === '') problems.push(`${at}: no file`);
    else if (!Object.values(PACKAGES).some((p) => p.has(file))) problems.push(`${at}: ${file} is in no shard's package`);
    else if (!exists(file)) problems.push(`${at}: ${file} does not exist`);
    if (test !== undefined && (typeof test !== 'string' || test === '')) problems.push(`${at}: test, when given, is a non-empty string`);
    if (typeof issue !== 'string' || !/^#\d+$/.test(issue)) problems.push(`${at}: issue must be "#<digits>", got ${JSON.stringify(issue)}`);
    if (typeof reason !== 'string' || reason.trim() === '') problems.push(`${at}: no reason`);
    const a = dayMs(String(added));
    const x = dayMs(String(expires));
    if (Number.isNaN(a)) problems.push(`${at}: added must be YYYY-MM-DD, got ${JSON.stringify(added)}`);
    if (Number.isNaN(x)) problems.push(`${at}: expires must be YYYY-MM-DD, got ${JSON.stringify(expires)}`);
    if (!Number.isNaN(a) && !Number.isNaN(x)) {
      const days = (x - a) / 86_400_000;
      if (days < 0) problems.push(`${at}: expires ${expires} is before added ${added}`);
      if (days > MAX_QUARANTINE_DAYS) problems.push(`${at}: ${days} days from added to expires: at most ${MAX_QUARANTINE_DAYS}`);
    }
    const key = `${String(file)}\0${String(test ?? '')}`;
    if (seen.has(key)) problems.push(`${at}: ${String(file)}${test ? ` (${String(test)})` : ''} is listed twice`);
    seen.add(key);
  });
  return problems;
}

/**
 * The reporter's `{ testResults: [{ name, state }] }` as repo-relative results. `name` is absolute; `pkgDir` is the
 * absolute package directory it is relative to. A missing `state` (an older reporter) reads as `fail`.
 * @param {{ testResults?: Array<{ name: string, state?: string }> }} report @param {string} pkgDir @param {string} pkg
 * @returns {FileResult[]}
 */
export function resultsFromReport(report, pkgDir, pkg) {
  return (report.testResults ?? []).map((r) => ({
    file: `${pkg}/${path.relative(pkgDir, r.name).split(path.sep).join('/')}`,
    state: r.state === 'pass' || r.state === 'skip' ? r.state : 'fail',
  }));
}

// ── the CLI ──────────────────────────────────────────────────────────────────

class UsageError extends Error {}

/** @param {string[]} argv */
function parse(argv) {
  /** @type {Record<string, string>} */
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i] ?? '';
    const v = argv[i + 1];
    if (!k.startsWith('--') || v === undefined) throw new UsageError(`bad argument ${JSON.stringify(k)}`);
    o[k.slice(2)] = v;
  }
  return o;
}

/** @param {Record<string, string>} o @param {string} k */
function need(o, k) {
  const v = o[k];
  if (v === undefined) throw new UsageError(`--${k} is required`);
  return v;
}

/** @param {Record<string, string>} o */
function pkgOf(o) {
  const name = need(o, 'package');
  const p = /** @type {Record<string, { dir: string, has: (f: string) => boolean }>} */ (PACKAGES)[name];
  if (!p) throw new UsageError(`--package must be one of ${Object.keys(PACKAGES).join(', ')}`);
  return { name, ...p };
}

/** @param {Record<string, string>} o @returns {QuarantineEntry[]} */
function loadQuarantine(o) {
  const file = o.quarantine ?? fileURLToPath(new URL('./quarantine.json', import.meta.url));
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** @param {Record<string, string>} o */
const todayOf = (o) => o.today ?? new Date().toISOString().slice(0, 10);

/** @param {string} file @returns {{ testResults?: Array<{ name: string, state?: string }> }} */
function readReport(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (/** @type {{ code?: string }} */ (e)?.code === 'ENOENT') return { testResults: [] };
    throw e;
  }
}

/** @param {string} pkgDir @param {string} f */
const rel = (pkgDir, f) => f.slice(pkgDir.length + 1);
/** @param {string} s */
const words = (s) => s.split(/\s+/).filter(Boolean);

/** @param {Record<string, string>} out */
function output(out) {
  const text = Object.entries(out).map(([k, v]) => `${k}=${v}\n`).join('');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
  else process.stdout.write(text);
}

/** @param {string} md */
function summary(md) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  process.stderr.write(md);
}

/** The run's coordinates for a flake record. */
function where() {
  const e = process.env;
  return {
    event: e.GITHUB_EVENT_NAME ?? '', sha: e.GITHUB_SHA ?? '', workflow: (e.GITHUB_WORKFLOW_REF ?? '').replace(/^[^/]+\/[^/]+\/|@.*$/g, ''),
    runId: Number(e.GITHUB_RUN_ID ?? 0), attempt: Number(e.GITHUB_RUN_ATTEMPT ?? 1), at: new Date().toISOString(),
  };
}

/** @param {string} dir @param {string} name @param {unknown[]} rows */
function writeRecord(dir, name, rows) {
  if (rows.length === 0) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), `${JSON.stringify(rows, null, 2)}\n`);
}

/** @param {string} cmd @param {Record<string, string>} o @returns {number} */
function run(cmd, o) {
  const cwd = process.cwd();
  if (cmd === 'quarantine') {
    const p = pkgOf(o);
    const held = activeQuarantine(loadQuarantine(o), todayOf(o)).map((e) => e.file).filter(p.has);
    let files = held;
    if (o.files !== undefined) {
      const list = words(o.files);
      const heldRel = new Set(held.map((f) => rel(p.dir, f)));
      files = held.filter((f) => list.includes(rel(p.dir, f)));
      writeFileSync(need(o, 'run-out'), list.filter((f) => !heldRel.has(f)).map((f) => `${f}\n`).join(''));
    }
    const relFiles = [...new Set(files.map((f) => rel(p.dir, f)))];
    output({ files: relFiles.join(' '), exclude: relFiles.map((f) => `--exclude ${f}`).join(' ') });
    return 0;
  }
  if (cmd === 'plan') {
    const p = pkgOf(o);
    // An empty or odd exit code (a Test step that never wrote one) is a usage error, never a 0.
    if (!/^\d+$/.test(need(o, 'exit'))) throw new UsageError(`--exit must be a whole number, got ${JSON.stringify(o.exit)}`);
    const exitCode = Number(o.exit);
    const results = resultsFromReport(readReport(need(o, 'results')), cwd, p.dir);
    const plan = planShard({ event: need(o, 'event'), exitCode, results, quarantine: loadQuarantine(o), today: todayOf(o) });
    output({ verdict: plan.verdict, retry: plan.retry.map((f) => rel(p.dir, f)).join(' ') });
    const lines = [`**Retry plan (${p.name}):** ${plan.verdict}: ${plan.reason}\n`];
    for (const f of plan.retry) lines.push(`- retry once: \`${f}\`\n`);
    for (const f of plan.quarantined) lines.push(`- quarantined, not blocking: \`${f}\`\n`);
    summary(lines.join(''));
    return plan.verdict === 'red' ? 1 : 0;
  }
  if (cmd === 'verdict') {
    const p = pkgOf(o);
    const firstFailed = words(need(o, 'files')).map((f) => `${p.dir}/${f}`);
    const retryResults = resultsFromReport(readReport(need(o, 'results')), cwd, p.dir);
    const verdict = retryVerdict({ firstFailed, retryResults });
    const state = new Map(retryResults.map((r) => [r.file, r.state]));
    const w = where();
    const job = need(o, 'job');
    writeRecord(need(o, 'out'), 'retry.json', firstFailed.map((file) => ({
      kind: 'retried', file, job, ...w, firstState: 'fail', retryState: state.get(file) ?? 'missing',
    })));
    for (const f of firstFailed) {
      if (state.get(f) === 'pass') process.stdout.write(`::warning title=flake::${f} failed, then passed on its one retry (${job})\n`);
    }
    summary(`**Retry verdict (${p.name}):** ${verdict}\n${firstFailed.map((f) => `- \`${f}\`: ${state.get(f) ?? 'missing'} on retry\n`).join('')}`);
    return verdict === 'red' ? 1 : 0;
  }
  if (cmd === 'quarantine-report') {
    const p = pkgOf(o);
    const results = resultsFromReport(readReport(need(o, 'results')), cwd, p.dir);
    const byFile = new Map(activeQuarantine(loadQuarantine(o), todayOf(o)).map((e) => [e.file, e]));
    const w = where();
    const job = need(o, 'job');
    writeRecord(need(o, 'out'), 'quarantine.json', results.map((r) => ({
      kind: 'quarantined', file: r.file, issue: byFile.get(r.file)?.issue ?? '', job, ...w, state: r.state,
    })));
    summary(`**Quarantined (${p.name}, not blocking):**\n${results.map((r) => `- \`${r.file}\` (${byFile.get(r.file)?.issue ?? 'no entry'}): ${r.state}\n`).join('') || '- nothing ran\n'}`);
    return 0;
  }
  throw new UsageError(`unknown command ${JSON.stringify(cmd)} (quarantine, plan, verdict, quarantine-report)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [cmd = '', ...rest] = process.argv.slice(2);
    process.exitCode = run(cmd, parse(rest));
  } catch (e) {
    process.stderr.write(`retry: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = e instanceof UsageError ? 2 : 1;
  }
}

