// Fast-merge plan PR 1 (spec 2026-12-10 §5): a failed test file is retried once in a merge-queue, push, schedule or
// dispatch run, never on a pull request; a cap refuses a retry when the failures look like a break; and a short
// quarantine list keeps known flakes from blocking. The deciders in `.github/ci/retry.mjs` are tested offline here,
// the reporter's per-file `state` with a real vitest run, and the CLI the shard steps call against fixture files.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import {
  MAX_RETRY_FILES, RETRY_EVENTS, activeQuarantine, mayRetry, planShard, resultsFromReport, retryPlan, retryVerdict,
} from '../../.github/ci/retry.mjs';
import type { FileResult, QuarantineEntry } from '../../.github/ci/retry.mjs';
import FileTimesReporter, { fileState } from '../../.github/ci/file-times-reporter.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const serverRoot = path.join(repoRoot, 'server');
const SCRIPT = path.join(repoRoot, '.github', 'ci', 'retry.mjs');

const TODAY = '2026-12-10';
const files = (n: number, state: FileResult['state'] = 'pass'): FileResult[] =>
  Array.from({ length: n }, (_, i) => ({ file: `server/test/f${String(i).padStart(3, '0')}.test.ts`, state }));
const entry = (file: string, over: Partial<QuarantineEntry> = {}): QuarantineEntry => ({
  file, issue: '#1', added: '2026-12-01', expires: '2026-12-15', reason: 'a timing flake', ...over,
});

describe('mayRetry: never on a pull request', () => {
  it('true for merge_group, push, schedule and workflow_dispatch; false for pull_request and anything unknown', () => {
    expect([...RETRY_EVENTS].sort()).toEqual(['merge_group', 'push', 'schedule', 'workflow_dispatch']);
    for (const e of RETRY_EVENTS) expect(mayRetry(e), e).toBe(true);
    for (const e of ['pull_request', 'pull_request_target', 'workflow_call', 'workflow_run', '', 'MERGE_GROUP']) {
      expect(mayRetry(e), e).toBe(false);
    }
  });

  it('a pull request with a failed file is red, with no retry', () => {
    const results = [...files(40), { file: 'server/test/x.test.ts', state: 'fail' as const }];
    const plan = planShard({ event: 'pull_request', exitCode: 1, results, quarantine: [], today: TODAY });
    expect(plan.verdict).toBe('red');
    expect(plan.retry).toEqual([]);
    expect(planShard({ event: 'merge_group', exitCode: 1, results, quarantine: [], today: TODAY }).retry).toEqual(['server/test/x.test.ts']);
  });
});

describe('retryPlan: the cap', () => {
  it('retries up to 10 failed files, and refuses at 11', () => {
    expect(MAX_RETRY_FILES).toBe(10);
    const at = (n: number) => retryPlan({ results: [...files(100 - n), ...files(n, 'fail').map((r) => ({ ...r, file: r.file.replace('/f', '/x') }))], quarantine: [], today: TODAY });
    const ten = at(10);
    expect(ten.refuse).toBeNull();
    expect(ten.retry).toHaveLength(10);
    const eleven = at(11);
    expect(eleven.refuse).toMatch(/a break, not a flake/);
    expect(eleven.retry).toEqual([]);
  });

  it('refuses when more than a quarter of the shard\'s files failed, and allows exactly a quarter', () => {
    const mk = (pass: number, fail: number) => [...files(pass), ...files(fail, 'fail').map((r) => ({ ...r, file: r.file.replace('/f', '/x') }))];
    expect(retryPlan({ results: mk(3, 1), quarantine: [], today: TODAY }).refuse).toBeNull();
    expect(retryPlan({ results: mk(2, 1), quarantine: [], today: TODAY }).refuse).not.toBeNull();
    expect(retryPlan({ results: mk(6, 3), quarantine: [], today: TODAY }).retry).toEqual([]);
  });

  it('a refused plan is red in any retrying event', () => {
    const results = [...files(2), { file: 'server/test/x.test.ts', state: 'fail' as const }];
    expect(planShard({ event: 'merge_group', exitCode: 1, results, quarantine: [], today: TODAY }).verdict).toBe('red');
  });
});

describe('retryPlan: the quarantine', () => {
  const flaky = 'server/test/flaky.test.ts';
  const results = [...files(20), { file: flaky, state: 'fail' as const }, { file: 'server/test/real.test.ts', state: 'fail' as const }];

  it('a quarantined failed file is reported and never retried', () => {
    const plan = retryPlan({ results, quarantine: [entry(flaky)], today: TODAY });
    expect(plan).toEqual({ retry: ['server/test/real.test.ts'], quarantined: [flaky], refuse: null });
  });

  it('an expired entry counts as not quarantined, so the file blocks (and retries) again', () => {
    const expired = entry(flaky, { added: '2026-11-20', expires: '2026-12-04' });
    expect(activeQuarantine([expired], TODAY)).toEqual([]);
    const plan = retryPlan({ results, quarantine: [expired], today: TODAY });
    expect(plan.quarantined).toEqual([]);
    expect(plan.retry).toContain(flaky);
    // through its expiry day it holds
    expect(activeQuarantine([expired], '2026-12-04')).toEqual([expired]);
    // and on a pull request an expired entry's file is red again
    expect(planShard({ event: 'pull_request', exitCode: 1, results: [...files(20), { file: flaky, state: 'fail' }], quarantine: [expired], today: TODAY }).verdict).toBe('red');
  });

  it('a shard whose only failures are quarantined is green', () => {
    const plan = planShard({ event: 'merge_group', exitCode: 1, results: [...files(20), { file: flaky, state: 'fail' }], quarantine: [entry(flaky)], today: TODAY });
    expect(plan.verdict).toBe('green');
  });
});

describe('planShard: fails closed', () => {
  it('green only when vitest exited 0 and no file failed', () => {
    expect(planShard({ event: 'pull_request', exitCode: 0, results: files(5), quarantine: [], today: TODAY }).verdict).toBe('green');
    expect(planShard({ event: 'pull_request', exitCode: 0, results: [], quarantine: [], today: TODAY }).verdict).toBe('green');
  });

  it('a non-zero exit with no failed file recorded is red, never retried (an error outside a file, a cut run)', () => {
    for (const event of ['merge_group', 'pull_request']) {
      const plan = planShard({ event, exitCode: 1, results: files(5), quarantine: [], today: TODAY });
      expect(plan.verdict, event).toBe('red');
      expect(plan.retry, event).toEqual([]);
    }
  });

  it('a failed file under a zero exit is still retried, not taken for green', () => {
    const results = [...files(10), { file: 'server/test/x.test.ts', state: 'fail' as const }];
    expect(planShard({ event: 'schedule', exitCode: 0, results, quarantine: [], today: TODAY }).verdict).toBe('retry');
  });
});

describe('retryVerdict', () => {
  const first = ['server/test/a.test.ts', 'server/test/b.test.ts'];
  it('green-with-flakes only when every retried file passed', () => {
    expect(retryVerdict({ firstFailed: first, retryResults: first.map((file) => ({ file, state: 'pass' })) })).toBe('green-with-flakes');
    expect(retryVerdict({ firstFailed: first, retryResults: [{ file: first[0]!, state: 'pass' }, { file: first[1]!, state: 'fail' }] })).toBe('red');
    expect(retryVerdict({ firstFailed: first, retryResults: [{ file: first[0]!, state: 'pass' }] }), 'a file missing from the retry').toBe('red');
    expect(retryVerdict({ firstFailed: first, retryResults: first.map((file) => ({ file, state: 'skip' })) }), 'a skip is no pass').toBe('red');
  });
});

describe('the reporter records each file\'s state (plan 1.1)', () => {
  it('maps vitest\'s module states, and reads anything unfinished or unknown as fail', () => {
    expect(fileState({ state: () => 'passed' })).toBe('pass');
    expect(fileState({ state: () => 'failed' })).toBe('fail');
    expect(fileState({ state: () => 'skipped' })).toBe('skip');
    expect(fileState({ state: () => 'pending' })).toBe('fail');
    expect(fileState({})).toBe('fail');
  });

  it('a module end carries its state into the written file', () => {
    const dir = mkTmp('ci-retry-reporter-unit-');
    const out = path.join(dir, 'times.json');
    const before = process.env.CCRC_FILE_TIMES_OUT;
    process.env.CCRC_FILE_TIMES_OUT = out;
    try {
      const reporter = new FileTimesReporter();
      const diagnostic = () => ({ environmentSetupDuration: 0, prepareDuration: 0, setupDuration: 0, collectDuration: 1, duration: 1 });
      reporter.onTestModuleEnd({ moduleId: '/w/server/test/a.test.ts', state: () => 'failed', diagnostic });
      reporter.onTestModuleEnd({ moduleId: '/w/server/test/b.test.ts', state: () => 'passed', diagnostic });
    } finally {
      if (before === undefined) delete process.env.CCRC_FILE_TIMES_OUT;
      else process.env.CCRC_FILE_TIMES_OUT = before;
    }
    const report = JSON.parse(readFileSync(out, 'utf8'));
    expect(report.testResults.map((r: { name: string; state: string }) => [r.name, r.state]))
      .toEqual([['/w/server/test/a.test.ts', 'fail'], ['/w/server/test/b.test.ts', 'pass']]);
    expect(resultsFromReport(report, '/w/server', 'server')).toEqual([
      { file: 'server/test/a.test.ts', state: 'fail' }, { file: 'server/test/b.test.ts', state: 'pass' },
    ]);
  });

  it('a real vitest run: a failing file is fail, a passing one pass, an all-skipped one skip', () => {
    const dir = mkTmp('ci-retry-reporter-');
    mkdirSync(path.join(dir, 'test'));
    writeFileSync(path.join(dir, 'test', 'red.test.ts'), "import { it, expect } from 'vitest';\nit('fails', () => { expect(1).toBe(2); });\n");
    writeFileSync(path.join(dir, 'test', 'green.test.ts'), "import { it, expect } from 'vitest';\nit('passes', () => { expect(1).toBe(1); });\n");
    writeFileSync(path.join(dir, 'test', 'idle.test.ts'), "import { it } from 'vitest';\nit.skip('skipped', () => {});\n");
    const out = path.join(dir, 'times.json');
    const r = spawnSyncGroup(process.execPath, [
      path.join(serverRoot, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', dir,
      `--reporter=${path.join(repoRoot, '.github', 'ci', 'file-times-reporter.mjs')}`,
    ], { cwd: dir, encoding: 'utf8', timeout: 60_000, env: { ...process.env, CCRC_FILE_TIMES_OUT: out } });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    const report = JSON.parse(readFileSync(out, 'utf8'));
    const state = Object.fromEntries(report.testResults.map((t: { name: string; state: string }) => [path.basename(t.name), t.state]));
    expect(state).toEqual({ 'red.test.ts': 'fail', 'green.test.ts': 'pass', 'idle.test.ts': 'skip' });
  });
});

describe('the CLI the shard steps call', () => {
  function cli(args: string[], cwd: string, env: Record<string, string> = {}) {
    const dir = mkTmp('ci-retry-cli-');
    const output = path.join(dir, 'output');
    const stepSummary = path.join(dir, 'summary');
    writeFileSync(output, '');
    const r = spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd, encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: stepSummary, ...env },
    });
    const out = Object.fromEntries(readFileSync(output, 'utf8').split('\n').filter(Boolean).map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1)];
    }));
    return { status: r.status, out, stderr: r.stderr, stdout: r.stdout };
  }

  function fixture(): { pkg: string, quarantine: string, report: (rows: Array<[string, string]>) => string } {
    const root = mkTmp('ci-retry-pkg-');
    const pkg = path.join(root, 'server');
    mkdirSync(pkg);
    const quarantine = path.join(root, 'quarantine.json');
    writeFileSync(quarantine, JSON.stringify([
      entry('server/test/flaky.test.ts'),
      entry('server/test/old.test.ts', { added: '2026-11-01', expires: '2026-11-15' }),
      entry('pwa/test/ui.test.tsx'),
    ]));
    let n = 0;
    const report = (rows: Array<[string, string]>) => {
      const f = path.join(root, `report-${n++}.json`);
      writeFileSync(f, JSON.stringify({ testResults: rows.map(([name, state]) => ({ name: path.join(pkg, name), state, wallMs: 1 })) }));
      return f;
    };
    return { pkg, quarantine, report };
  }

  it('quarantine: splits a shard\'s list into what runs and what is quarantined, expired entries running as usual', () => {
    const { pkg, quarantine } = fixture();
    const runOut = path.join(pkg, 'run.txt');
    const r = cli(['quarantine', '--package', 'server', '--files', 'test/a.test.ts test/flaky.test.ts test/old.test.ts',
      '--run-out', runOut, '--quarantine', quarantine, '--today', TODAY], pkg);
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(runOut, 'utf8')).toBe('test/a.test.ts\ntest/old.test.ts\n');
    expect(r.out).toEqual({ files: 'test/flaky.test.ts', exclude: '--exclude test/flaky.test.ts' });
    // a shard whose list holds no quarantined file runs it all and quarantines nothing
    const s = cli(['quarantine', '--package', 'server', '--files', 'test/a.test.ts', '--run-out', runOut, '--quarantine', quarantine, '--today', TODAY], pkg);
    expect(readFileSync(runOut, 'utf8')).toBe('test/a.test.ts\n');
    expect(s.out).toEqual({ files: '', exclude: '' });
    // the pwa suite takes its own package's entries, as excludes
    const p = cli(['quarantine', '--package', 'pwa', '--quarantine', quarantine, '--today', TODAY], pkg);
    expect(p.out).toEqual({ files: 'test/ui.test.tsx', exclude: '--exclude test/ui.test.tsx' });
    expect(cli(['quarantine', '--package', 'browser', '--quarantine', quarantine, '--today', TODAY], pkg).out).toEqual({ files: '', exclude: '' });
  });

  it('plan: a merge-queue run retries its failed files; a pull request is red and exits 1', () => {
    const { pkg, quarantine, report } = fixture();
    const results = report([...Array.from({ length: 20 }, (_, i) => [`test/p${i}.test.ts`, 'pass'] as [string, string]), ['test/x.test.ts', 'fail']]);
    const q = cli(['plan', '--package', 'server', '--event', 'merge_group', '--exit', '1', '--results', results, '--quarantine', quarantine, '--today', TODAY], pkg);
    expect(q.status, q.stderr).toBe(0);
    expect(q.out).toEqual({ verdict: 'retry', retry: 'test/x.test.ts' });
    const pr = cli(['plan', '--package', 'server', '--event', 'pull_request', '--exit', '1', '--results', results, '--quarantine', quarantine, '--today', TODAY], pkg);
    expect(pr.status).toBe(1);
    expect(pr.out).toEqual({ verdict: 'red', retry: '' });
  });

  it('plan: a failed run with no reporter file is red; a clean run with none is green', () => {
    const { pkg, quarantine } = fixture();
    const missing = path.join(pkg, 'none.json');
    expect(cli(['plan', '--package', 'server', '--event', 'merge_group', '--exit', '1', '--results', missing, '--quarantine', quarantine, '--today', TODAY], pkg).status).toBe(1);
    expect(cli(['plan', '--package', 'server', '--event', 'merge_group', '--exit', '0', '--results', missing, '--quarantine', quarantine, '--today', TODAY], pkg).status).toBe(0);
    expect(cli(['plan', '--package', 'server', '--event', 'merge_group', '--exit', '', '--results', missing, '--quarantine', quarantine, '--today', TODAY], pkg).status, 'an empty exit code').not.toBe(0);
  });

  it('verdict: every retried file passing is green and recorded as a flake; one failing again is red', () => {
    const { pkg, report } = fixture();
    const outDir = path.join(pkg, 'flakes');
    const env = { GITHUB_EVENT_NAME: 'merge_group', GITHUB_SHA: 'a'.repeat(40), GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '1',
      GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/ci.yml@refs/heads/gh-readonly-queue/main/pr-1' };
    const green = cli(['verdict', '--package', 'server', '--files', 'test/x.test.ts', '--results', report([['test/x.test.ts', 'pass']]),
      '--job', 'server 3/24', '--out', outDir], pkg, env);
    expect(green.status, green.stderr).toBe(0);
    expect(green.stdout).toContain('::warning title=flake::server/test/x.test.ts');
    const rows = JSON.parse(readFileSync(path.join(outDir, 'retry.json'), 'utf8'));
    expect(rows).toEqual([expect.objectContaining({
      kind: 'retried', file: 'server/test/x.test.ts', job: 'server 3/24', event: 'merge_group', sha: 'a'.repeat(40),
      workflow: '.github/workflows/ci.yml', runId: 42, attempt: 1, firstState: 'fail', retryState: 'pass',
    })]);
    const red = cli(['verdict', '--package', 'server', '--files', 'test/x.test.ts test/y.test.ts',
      '--results', report([['test/x.test.ts', 'pass'], ['test/y.test.ts', 'fail']]), '--job', 'server 3/24', '--out', outDir], pkg, env);
    expect(red.status).toBe(1);
  });

  it('quarantine-report: writes each quarantined file\'s result and exits 0 whatever it was', () => {
    const { pkg, quarantine, report } = fixture();
    const outDir = path.join(pkg, 'flakes');
    const r = cli(['quarantine-report', '--package', 'server', '--results', report([['test/flaky.test.ts', 'fail']]),
      '--job', 'server 1/24', '--out', outDir, '--quarantine', quarantine, '--today', TODAY], pkg, { GITHUB_EVENT_NAME: 'pull_request' });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(readFileSync(path.join(outDir, 'quarantine.json'), 'utf8'))).toEqual([expect.objectContaining({
      kind: 'quarantined', file: 'server/test/flaky.test.ts', issue: '#1', state: 'fail', event: 'pull_request',
    })]);
    // nothing ran: no record at all
    const none = path.join(pkg, 'none');
    cli(['quarantine-report', '--package', 'server', '--results', path.join(pkg, 'absent.json'), '--job', 'j', '--out', none, '--quarantine', quarantine], pkg);
    expect(existsSync(none)).toBe(false);
  });

  it('a usage error exits 2, and an unknown command is not green', () => {
    const { pkg } = fixture();
    expect(cli(['plan', '--package', 'nope', '--event', 'x', '--exit', '1', '--results', 'r'], pkg).status).toBe(2);
    expect(cli(['nothing'], pkg).status).toBe(2);
    expect(cli([], pkg).status).not.toBe(0);
  });
});
