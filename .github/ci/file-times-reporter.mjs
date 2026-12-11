// A vitest reporter that records each test file's WHOLE time for the shard planner (`shards.mjs times`).
//
// The stock JSON reporter's `endTime - startTime` spans only the first test's start to the last test's end, so
// a file whose cost sits in `beforeAll`, in collection (imports, fixture builds) or in environment setup is
// recorded as nearly free: two route files that take 345-404 s were recorded at 0.5 s each, and the planner
// packed them as if they cost nothing. This reporter records, per file, the time it held a worker:
// environment setup + test-harness setup + setup files + collection + tests and hooks (vitest's module
// diagnostic, which counts hooks in `duration`).
//
// The output has the JSON reporter's `testResults[]` shape (`name` absolute, `startTime`, `endTime`) plus
// `wallMs`, so it flows through the same artifact and merge; `durationsFromVitestJson` prefers `wallMs`.
// Where it writes: `CCRC_FILE_TIMES_OUT` (a file path). Unset, it writes nothing (a developer's run).
//
// It rewrites the file after every finished file, not only at the run's end (D-9360): a macOS shard that runs past
// its step timeout is killed before vitest's run end, and the times of every file that finished must survive that
// cut. Each write goes to a sibling temporary file and is renamed over the output, so a kill mid-write leaves the
// previous whole file, never a torn one.
//
// Each entry also carries the file's `state`, `pass`, `fail` or `skip` (fast-merge plan PR 1, spec 2026-12-10 §5), from
// vitest's `testModule.state()`, so one reporter writes both the times and what `retry.mjs` retries. A state vitest
// names otherwise (`pending`, `queued`), or a module with no `state()`, reads as `fail`: a file that did not finish is
// never taken for a pass. Older readers ignore the field; `durationsFromVitestJson` reads only the times.

import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** @param {{ state?: () => string }} testModule @returns {'pass' | 'fail' | 'skip'} */
export function fileState(testModule) {
  const s = typeof testModule.state === 'function' ? testModule.state() : '';
  return s === 'passed' ? 'pass' : s === 'skipped' ? 'skip' : 'fail';
}

export default class FileTimesReporter {
  constructor() {
    /** @type {Array<{ name: string, startTime: number, endTime: number, wallMs: number, state: 'pass' | 'fail' | 'skip' }>} */
    this.results = [];
  }

  /** @param {{ moduleId: string, state?: () => string, diagnostic: () => { environmentSetupDuration: number, prepareDuration: number, setupDuration: number, collectDuration: number, duration: number } }} testModule */
  onTestModuleEnd(testModule) {
    const d = testModule.diagnostic();
    const wallMs = d.environmentSetupDuration + d.prepareDuration + d.setupDuration + d.collectDuration + d.duration;
    const endTime = Date.now();
    this.results.push({ name: testModule.moduleId, startTime: endTime - wallMs, endTime, wallMs, state: fileState(testModule) });
    this.write();
  }

  onTestRunEnd() {
    this.write();
  }

  write() {
    const out = process.env.CCRC_FILE_TIMES_OUT;
    if (!out) return;
    mkdirSync(path.dirname(out), { recursive: true });
    this.results.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const partial = `${out}.${process.pid}.partial`;
    writeFileSync(partial, JSON.stringify({ testResults: this.results }, null, 2) + '\n');
    renameSync(partial, out);
  }
}
