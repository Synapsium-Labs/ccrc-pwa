// Task 6 (contract) — the shard planner, `.github/ci/shards.mjs` (spec §7).
//
// `durationsFromVitestJson` is tested against BOTH a static fixture captured
// verbatim from a real run (`./node_modules/.bin/vitest run test/bus.test.ts
// --reporter=json --outputFile.json=<tmp>`, run by hand while drafting this
// plan — the shape below is that report's `testResults[0]` with only the
// numbers changed) and a report this file generates itself by spawning a
// real vitest subprocess, so the field names (`name`/`startTime`/`endTime`)
// are pinned against the real reporter, not an assumption about it.
import { describe, it, expect } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import {
  durationsFromVitestJson,
  macosDurations,
  planMacosShards,
  planShards,
  toMatrix,
  PROFILES,
  serverProfile,
} from '../../.github/ci/shards.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const serverRoot = path.resolve(here, '..');
const VITEST = path.join(serverRoot, 'node_modules', '.bin', 'vitest');

/** A nested `vitest run`, in a process group of its own (D-6112). The nested run carries the suite's leak check
 *  (`proc-leak.globalsetup.mjs`), which watches its OWN group: in the suite's group that is the parent shard's,
 *  so it named what other tests of the shard started while it ran. Detached, it sees only what the nested run
 *  started, and `spawnSyncGroup` ends that group on a timeout and throws on anything left in it. Throws on a
 *  non-zero exit, with the output, as `execFileSync` did; returns stdout and stderr. */
function nestedVitest(args: readonly string[], cwd: string): string {
  const r = spawnSyncGroup(process.execPath, [VITEST, ...args], { cwd, encoding: 'utf8', timeout: 60_000 });
  if (r.error || r.status !== 0) {
    throw new Error(`nested vitest ${args.join(' ')} failed (status ${r.status}`
      + `${r.error ? `, ${r.error.message}` : ''}):\n${r.stdout}${r.stderr}`);
  }
  return `${r.stdout}${r.stderr}`;
}

describe('durationsFromVitestJson', () => {
  it('converts an absolute testResults name to a repo-relative key and adds 500ms', () => {
    // Captured shape (field names, nesting) from a real
    // `--reporter=json` run against test/bus.test.ts; only startTime/endTime
    // are changed here to a round number for a legible assertion.
    const report = {
      testResults: [
        {
          name: path.join(repoRoot, 'server', 'test', 'bus.test.ts'),
          startTime: 1_000_000,
          endTime: 1_000_042.75,
        },
      ],
    };
    const out = durationsFromVitestJson(report, repoRoot);
    expect(out).toEqual({ 'server/test/bus.test.ts': 542.75 });
  });

  it('handles multiple files, each independently', () => {
    const report = {
      testResults: [
        { name: path.join(repoRoot, 'server', 'test', 'a.test.ts'), startTime: 0, endTime: 100 },
        { name: path.join(repoRoot, 'server', 'test', 'b.test.ts'), startTime: 50, endTime: 60 },
      ],
    };
    const out = durationsFromVitestJson(report, repoRoot);
    expect(out).toEqual({
      'server/test/a.test.ts': 600,
      'server/test/b.test.ts': 510,
    });
  });

  it('against a REAL vitest JSON report (spawned live)', () => {
    const dir = mkTmp('ci-shards-realreport-');
    const outFile = path.join(dir, 'report.json');
    nestedVitest(['run', 'test/bus.test.ts', '--reporter=json', `--outputFile.json=${outFile}`], serverRoot);
    const report = JSON.parse(readFileSync(outFile, 'utf8'));
    const out = durationsFromVitestJson(report, repoRoot);
    expect(Object.keys(out)).toEqual(['server/test/bus.test.ts']);
    // The real wall-clock delta is small and >0; +500 for collection makes
    // it >= 500 always, and comfortably under a minute for a one-file run.
    expect(out['server/test/bus.test.ts']).toBeGreaterThanOrEqual(500);
    expect(out['server/test/bus.test.ts']).toBeLessThan(60_000);
  });
});

describe('PROFILES', () => {
  it('matches the contract exactly', () => {
    expect(PROFILES).toEqual({
      linux: { targetMs: 240_000, min: 1, max: 12, workers: 2, defaultMs: 5000 },
      linuxFast: { targetMs: 120_000, min: 1, max: 12, workers: 2, defaultMs: 5000 },
      macosSelected: { targetMs: 900_000, min: 1, max: 2, workers: 2, defaultMs: 5000, scale: 1.6 },
      macosFull: { targetMs: 900_000, min: 1, max: 20, workers: 2, defaultMs: 5000, scale: 1.6 },
      trace: { targetMs: 900_000, min: 1, max: 8, workers: 2, defaultMs: 5000, scale: 6, budgetMs: 2_700_000 },
      traceRebuild: { targetMs: 2_400_000, min: 1, max: 24, workers: 2, defaultMs: 5000, scale: 6 },
    });
  });
});

describe('macosFull: the daily full suite fits the macOS job timeout (D-8265, D-9360)', () => {
  // D-8265 set 8 shards at a measured scale of 1.20, for a suite of 368 Linux minutes. macos.yml run 47343601094
  // (2026-12-04) measured the macOS time of the 1,452 files that finished at 1.61 times their Linux time, and 1.69
  // over the 30 heaviest, with the suite at 531 Linux minutes: 8 shards ran past the 55-minute timeout and five of
  // them were cancelled. With no macOS times yet, the plan packs by Linux time times the scale.
  const TIMEOUT_MS = 55 * 60_000;
  const SETUP_MS = 10 * 60_000; // checkout, Homebrew, npm ci, and the spread of a variable runner
  const WORST_RATIO = 1.69;
  // About the suite of 2026-12-04: 1,500 files and 531 minutes of Linux file time.
  const files = Array.from({ length: 1500 }, (_, i) => `server/test/m${String(i).padStart(4, '0')}.test.ts`);
  const durations = Object.fromEntries(files.map((f) => [f, 21_240]));

  it('plans 20 shards, each inside the timeout at the worst measured macOS ratio', () => {
    const plan = planMacosShards(files, durations, null, PROFILES.macosFull);
    expect(plan).toHaveLength(20);
    const longest = Math.max(...plan.map((s) => s.files.reduce((sum, f) => sum + durations[f], 0) / s.workers));
    expect(longest * WORST_RATIO + SETUP_MS).toBeLessThan(TIMEOUT_MS);
    expect(plan.flatMap((s) => s.files).sort()).toEqual([...files].sort());
  });

  // macos.yml run 47581060500 (2026-12-05), the first plan packed by the Mac's own times: its 12 Test steps ran 37.0,
  // 31.7, 38.8, 36.2, 45.2 (cut at the step's 45), 36.1, 21.1, 40.9, 37.8, 34.6, 38.3 and 34.7 minutes, 432.4 in all, and
  // the longest step ran 1.254 times the mean; both are derived below from the twelve. Packed by those times, every
  // shard's mean share at that spread must stay inside the step's 45 minutes: at 12 it does not (the measured cut, by
  // 0.44 percent), and at the profile's cap it does: about 27.1 minutes at 20 (Overlord wave 349), as it did at wave
  // 343's 16 (about 33.9).
  it('the measured macOS suite, packed by its own times, keeps every shard inside the Test step at the measured spread', () => {
    const STEP_MS = 45 * 60_000;
    const STEPS_MIN = [37.0, 31.7, 38.8, 36.2, 45.2, 36.1, 21.1, 40.9, 37.8, 34.6, 38.3, 34.7];
    const TOTAL_MIN = STEPS_MIN.reduce((a, b) => a + b, 0);
    const SPREAD = Math.max(...STEPS_MIN) / (TOTAL_MIN / STEPS_MIN.length);
    expect(TOTAL_MIN).toBeCloseTo(432.4, 6);
    expect(SPREAD).toBeCloseTo(1.254, 3);
    const macFiles = Array.from({ length: 1500 }, (_, i) => `server/test/n${String(i).padStart(4, '0')}.test.ts`);
    const macos = Object.fromEntries(macFiles.map((f) => [f, (TOTAL_MIN * 60_000 * 2) / 1500]));   // the wall minutes at 2 workers
    const plan = planMacosShards(macFiles, null, macos, PROFILES.macosFull);
    const longest = Math.max(...plan.map((s) => s.files.reduce((sum, f) => sum + macos[f]!, 0) / s.workers));
    expect(longest * SPREAD).toBeLessThan(STEP_MS);
    const at12 = planMacosShards(macFiles, null, macos, { ...PROFILES.macosFull, max: 12 });
    expect(Math.max(...at12.map((s) => s.files.reduce((sum, f) => sum + macos[f]!, 0) / s.workers)) * SPREAD)
      .toBeGreaterThan(STEP_MS);
  });

  // Overlord wave 349: the stable gate's run 47711271722 (attempt 1, 2026-12-06) cut its fourth macOS shard at the Test
  // step's 45 minutes. Three measured ratios: by the times it was packed with (a cancelled daily run's) that shard held
  // 28.6 minutes, and by the next published times 34.9 (STALE, 1.220); its runner ran the files both runs finished in
  // 5,248 s against the 3,990 s of macos.yml run 47699688962's same shard (RUNNER, 1.315); and that green shard's Test
  // step took 2,102.3 s for 4,023 s of file time over two workers (TAIL, 1.045). The suite, by the newest times (the
  // daily run 47741976767, 2026-12-07): 888.6 macOS minutes of file time. At all three ratios a 16-shard plan of it
  // passes the step's 45, and the cap's 20 keep it inside.
  it('today\'s macOS suite, at the stale table, slow runner and packing tail measured together, fits the step at 20 and not at 16', () => {
    const STEP_MS = 45 * 60_000;
    const STALE = 34.9 / 28.6;
    const RUNNER = 5248 / 3990;
    const TAIL = 2102.3 / (4023 / 2);
    const TOTAL_MIN = 888.6;
    const macFiles = Array.from({ length: 1500 }, (_, i) => `server/test/t${String(i).padStart(4, '0')}.test.ts`);
    const macos = Object.fromEntries(macFiles.map((f) => [f, (TOTAL_MIN * 60_000) / 1500]));
    const longest = (max: number): number => {
      const plan = planMacosShards(macFiles, null, macos, { ...PROFILES.macosFull, max });
      return Math.max(...plan.map((s) => s.files.reduce((sum, f) => sum + macos[f]!, 0) / s.workers)) * STALE * RUNNER * TAIL;
    };
    expect(longest(PROFILES.macosFull.max), `${PROFILES.macosFull.max} shards`).toBeLessThan(STEP_MS);
    expect(longest(16), '16 shards').toBeGreaterThan(STEP_MS);
  });
});

describe('the macOS plan packs by macOS durations where they are known (D-9360)', () => {
  it('a file with a macOS time takes that time; a file without one takes its Linux time times the scale', () => {
    expect(macosDurations(
      { 'server/test/a.test.ts': 1000, 'server/test/b.test.ts': 1000 },
      { 'server/test/a.test.ts': 1500, 'server/test/c.test.ts': 700 },
      1.6,
    )).toEqual({ 'server/test/a.test.ts': 1500, 'server/test/b.test.ts': 1600, 'server/test/c.test.ts': 700 });
  });

  it('with no Linux times, the macOS times alone', () => {
    expect(macosDurations(null, { 'server/test/a.test.ts': 1500 }, 1.6)).toEqual({ 'server/test/a.test.ts': 1500 });
  });

  it('orders and packs by those durations: a file whose macOS time is short goes after one planned at Linux times scale', () => {
    const profile = { targetMs: 1000, min: 1, max: 10, workers: 1, defaultMs: 5000, scale: 2 };
    const files = ['server/test/a.test.ts', 'server/test/b.test.ts'];
    const linux = { 'server/test/a.test.ts': 1000, 'server/test/b.test.ts': 1000 };
    // a: 1000 measured on the Mac; b: 1000 x 2. Without macOS times both are 2000, and the tie goes to a by path.
    expect(planMacosShards(files, linux, { 'server/test/a.test.ts': 1000 }, profile).map((s) => s.files))
      .toEqual([['server/test/b.test.ts'], ['server/test/a.test.ts']]);
    expect(planMacosShards(files, linux, null, profile).map((s) => s.files))
      .toEqual([['server/test/a.test.ts'], ['server/test/b.test.ts']]);
  });

  it('a macOS time is packed at scale 1: it is already the Mac\'s time', () => {
    const profile = { ...PROFILES.macosFull, max: 100 };
    const files = Array.from({ length: 30 }, (_, i) => `server/test/m${i}.test.ts`);
    const macos = Object.fromEntries(files.map((f) => [f, 900_000]));
    // 30 x 900 s over 2 workers at a 900 s target: 15 shards at scale 1; scaled again by 1.6, 24.
    expect(planMacosShards(files, {}, macos, profile)).toHaveLength(15);
  });

  it('without macOS times the plan is exactly today\'s', () => {
    const files = Array.from({ length: 40 }, (_, i) => `server/test/m${i}.test.ts`);
    const linux = Object.fromEntries(files.map((f, i) => [f, 60_000 + i * 7_000]));
    for (const profile of [PROFILES.macosFull, PROFILES.macosSelected]) {
      expect(planMacosShards(files, linux, null, profile)).toEqual(planShards(files, linux, profile));
      expect(planMacosShards(files, null, null, profile)).toEqual(planShards(files, null, profile));
    }
  });
});

describe("serverProfile: a dispatch's workers input, and only a dispatch's", () => {
  it('a workflow_dispatch that asks for 4 workers plans the server shards at 4 under half the cap: the same 24 worker slots on half the runners', () => {
    expect(serverProfile('workflow_dispatch', '4')).toEqual({ ...PROFILES.linux, workers: 4, max: 6 });
    expect(serverProfile('workflow_dispatch', '2')).toEqual(PROFILES.linux);
  });

  it('when the suite outgrows the cap at both counts (the case today), 4 workers still plan half the shards, each with the same load', () => {
    // 384 files of 45 s: 17,280,000 ms. Uncapped that is 36 shards at 2 workers and 18 at 4; the caps make it 12 and 6.
    const files = Array.from({ length: 384 }, (_, i) => `server/test/g${String(i).padStart(3, '0')}.test.ts`);
    const durations = Object.fromEntries(files.map((f) => [f, 45_000]));
    const two = planShards(files, durations, serverProfile('workflow_dispatch', '2'));
    const four = planShards(files, durations, serverProfile('workflow_dispatch', '4'));
    expect(two).toHaveLength(12);
    expect(four).toHaveLength(6);
    const perWorker = (plan: typeof two) => Math.max(...plan.map((s) => s.files.length * 45_000 / s.workers));
    expect(perWorker(four)).toBe(perWorker(two));
    expect(four.flatMap((s) => s.files).sort()).toEqual([...files].sort());
  });

  it('a dispatch with no workers input keeps the profile', () => {
    for (const workers of [undefined, '']) expect(serverProfile('workflow_dispatch', workers)).toBe(PROFILES.linux);
  });

  it('a pull request, a queue run, a push, a schedule or a call keeps the profile\'s workers whatever is passed', () => {
    for (const event of ['pull_request', 'merge_group', 'push', 'schedule', 'workflow_call', '']) {
      expect(serverProfile(event, '4'), event).toBe(PROFILES.linux);
    }
  });

  it('a dispatch asking for a count the input does not offer is refused, never planned', () => {
    for (const workers of ['3', '8', '0', 'four']) {
      expect(() => serverProfile('workflow_dispatch', workers), workers).toThrow(/2 or 4/);
    }
  });

  it('at 4 workers the same durations plan about half the shards they plan at 2', () => {
    // 96 files of 20 s: 1,920,000 ms. At 2 workers ceil(1,920,000 / 2 / 240,000) = 4 shards; at 4, 2.
    const files = Array.from({ length: 96 }, (_, i) => `server/test/f${String(i).padStart(2, '0')}.test.ts`);
    const durations = Object.fromEntries(files.map((f) => [f, 20_000]));
    const two = planShards(files, durations, serverProfile('workflow_dispatch', '2'));
    const four = planShards(files, durations, serverProfile('workflow_dispatch', '4'));
    expect(two).toHaveLength(4);
    expect(four).toHaveLength(2);
    expect(four.every((s) => s.workers === 4)).toBe(true);
    // The same files run either way: none dropped, none doubled.
    expect(four.flatMap((s) => s.files).sort()).toEqual(two.flatMap((s) => s.files).sort());
    expect(four.flatMap((s) => s.files).sort()).toEqual([...files].sort());
  });
});

describe('planShards — durations known (LPT)', () => {
  it('empty file list -> []', () => {
    expect(planShards([], {}, PROFILES.linux)).toEqual([]);
    expect(planShards([], null, PROFILES.linux)).toEqual([]);
  });

  it('a single file far longer than the target gets a shard of its own', () => {
    // total = 1,200,000 + 3*5,000 = 1,215,000ms; workers 2, targetMs 240,000
    // -> raw = ceil(1,215,000/2/240,000) = ceil(2.53) = 3, clamped [1,5] -> 3.
    const files = ['server/test/huge.test.ts', 'server/test/s1.test.ts', 'server/test/s2.test.ts', 'server/test/s3.test.ts'];
    const durations = {
      'server/test/huge.test.ts': 1_200_000,
      'server/test/s1.test.ts': 5_000,
      'server/test/s2.test.ts': 5_000,
      'server/test/s3.test.ts': 5_000,
    };
    const plan = planShards(files, durations, PROFILES.linux);
    expect(plan).toHaveLength(3);
    expect(plan.every((s) => s.workers === PROFILES.linux.workers)).toBe(true);
    const withHuge = plan.find((s) => s.files.includes('server/test/huge.test.ts'));
    expect(withHuge!.files).toEqual(['server/test/huge.test.ts']);
    expect(withHuge!.vitestShard).toBeNull();
    // the other two shards split the three 5s files between them (LPT:
    // longest-first onto least-loaded — after the 1.2M-file starts its own
    // shard as the least-loaded target, the three 5000ms files go one to
    // the second shard, two to the third, or similarly balanced).
    const rest = plan.filter((s) => s !== withHuge);
    const restFiles = rest.flatMap((s) => s.files).sort();
    expect(restFiles).toEqual(['server/test/s1.test.ts', 'server/test/s2.test.ts', 'server/test/s3.test.ts']);
    // no file duplicated or dropped
    expect(plan.flatMap((s) => s.files).sort()).toEqual([...files].sort());
  });

  it('never produces more shards than files, even when the budget asks for more', () => {
    // Two files, each far bigger than target -> raw count would clamp to 5
    // (max), but there are only 2 files to shard.
    const files = ['server/test/a.test.ts', 'server/test/b.test.ts'];
    const durations = { 'server/test/a.test.ts': 5_000_000, 'server/test/b.test.ts': 5_000_000 };
    const plan = planShards(files, durations, PROFILES.linux);
    expect(plan).toHaveLength(2);
    expect(plan.map((s) => s.total)).toEqual([2, 2]);
  });

  it('clamps the shard count to [min, max] regardless of total', () => {
    // 20 tiny files, well under one target-worth of work -> raw = ceil(small
    // number) likely 1, but min forces at least profile.min. Use a profile
    // with min=3 to prove the clamp floor is honoured.
    const files = Array.from({ length: 20 }, (_, i) => `server/test/f${i}.test.ts`);
    const durations = Object.fromEntries(files.map((f) => [f, 100]));
    const profile = { targetMs: 240_000, min: 3, max: 5, workers: 2, defaultMs: 5000 };
    const plan = planShards(files, durations, profile);
    expect(plan).toHaveLength(3);

    // And the ceiling: durations huge enough that raw would exceed max.
    const bigDurations = Object.fromEntries(files.map((f) => [f, 10_000_000]));
    const capped = planShards(files, bigDurations, { ...profile, max: 4 });
    expect(capped).toHaveLength(4);
  });

  it('a file missing from a NON-empty table is given the MEDIAN of the known durations (spec §7.1)', () => {
    // median of 1000, 2000, 9000 is 2000: total 14000 → 2 shards, d packed as 2000 (after b by path).
    // At defaultMs (5000) the total would be 17000 → 3 shards.
    const plan = planShards(['a', 'b', 'c', 'd'], { a: 1000, b: 2000, c: 9000 },
      { targetMs: 7000, min: 1, max: 5, workers: 1, defaultMs: 5000 });
    expect(plan.map((s) => s.files)).toEqual([['c'], ['b', 'd', 'a']]);
    // An even count takes the mean of the middle two: 1000, 3000 → 2000, so three unknown files make the total
    // 10000 → 4 shards (the lower middle would give 7000 → 3, the upper 13000 → 5, defaultMs 31000 → 5).
    const even = planShards(['a', 'b', 'x', 'y', 'z'], { a: 1000, b: 3000 }, { targetMs: 3000, min: 1, max: 5, workers: 1, defaultMs: 9000 });
    expect(even.length).toBe(4);
  });

  it('a file missing from durations is still planned (one shard holds both)', () => {
    const files = ['server/test/known.test.ts', 'server/test/unknown.test.ts'];
    const durations = { 'server/test/known.test.ts': 1000 };
    const profile = { targetMs: 240_000, min: 1, max: 1, workers: 2, defaultMs: 5000 };
    const plan = planShards(files, durations, profile);
    expect(plan).toHaveLength(1);
    expect(plan[0].files.sort()).toEqual(files.sort());
  });

  it('ties in duration are broken by path, deterministically', () => {
    const files = ['server/test/z.test.ts', 'server/test/a.test.ts', 'server/test/m.test.ts'];
    const durations = Object.fromEntries(files.map((f) => [f, 1000]));
    // 3 equal-duration files onto 3 shards, one each; order of assignment
    // by path ascending means a.test.ts -> shard1, m -> shard2, z -> shard3.
    const profile = { targetMs: 1, min: 3, max: 3, workers: 1, defaultMs: 1000 };
    const plan = planShards(files, durations, profile);
    expect(plan.map((s) => s.files[0])).toEqual([
      'server/test/a.test.ts', 'server/test/m.test.ts', 'server/test/z.test.ts',
    ]);
  });
});

describe('planShards — an EMPTY durations object is "durations present"', () => {
  it('packs by LPT at defaultMs, every file exactly once, and never hands out a vitest --shard', () => {
    // select.mjs plans the TRACE matrix with `times ?? {}`: trace-run.mjs takes
    // an exact list and has no --shard, so the trace plan must never be the
    // every-shard-gets-everything fallback, even before any durations exist.
    const files = Array.from({ length: 12 }, (_, i) => `server/test/f${String(i).padStart(2, '0')}.test.ts`);
    const plan = planShards(files, {}, { ...PROFILES.trace, targetMs: 30_000 });
    expect(plan.length).toBeGreaterThan(1);
    expect(plan.every((s) => s.vitestShard === null)).toBe(true);
    expect(plan.flatMap((s) => s.files).sort()).toEqual(files);
  });
});

describe('planShards — durations === null (vitest hash-shard fallback)', () => {
  it('every shard gets ALL files, with a vitestShard "i/n" string', () => {
    const files = ['server/test/a.test.ts', 'server/test/b.test.ts', 'server/test/c.test.ts'];
    // Force count = 3 via a tiny target relative to defaultMs*files*workers.
    const profile = { targetMs: 1, min: 1, max: 5, workers: 1, defaultMs: 100_000 };
    const plan = planShards(files, null, profile);
    expect(plan).toHaveLength(3);
    for (const [i, shard] of plan.entries()) {
      expect(shard.index).toBe(i + 1);
      expect(shard.total).toBe(3);
      expect(shard.files).toEqual(files);
      expect(shard.vitestShard).toBe(`${i + 1}/3`);
      expect(shard.workers).toBe(profile.workers);
    }
  });

  it('with a single computed shard, vitestShard is "1/1"', () => {
    const files = ['server/test/a.test.ts'];
    const plan = planShards(files, null, PROFILES.linux);
    expect(plan).toEqual([
      { index: 1, total: 1, files: ['server/test/a.test.ts'], vitestShard: '1/1', workers: 2 },
    ]);
  });
});

describe('toMatrix', () => {
  it('converts repo-relative paths to server-relative, space-joined', () => {
    const plan = [
      { index: 1, total: 2, files: ['server/test/a.test.ts', 'server/test/b.test.ts'], vitestShard: null, workers: 2 },
      { index: 2, total: 2, files: ['server/test/c.test.ts'], vitestShard: '2/2', workers: 7 },
    ];
    expect(toMatrix(plan)).toEqual({
      include: [
        { shard: 1, total: 2, files: 'test/a.test.ts test/b.test.ts', vitest_shard: '', workers: 2 },
        { shard: 2, total: 2, files: 'test/c.test.ts', vitest_shard: '2/2', workers: 7 },
      ],
    });
  });

  it('empty plan -> empty include', () => {
    expect(toMatrix([])).toEqual({ include: [] });
  });
});

describe('the `times` CLI', () => {
  it('merges vitest JSON reports from repo root into one durations file', () => {
    const dir = mkTmp('ci-shards-times-cli-');
    const reportFile = path.join(dir, 'report.json');
    nestedVitest(['run', 'test/bus.test.ts', 'test/dtbd.test.ts', '--reporter=json',
      `--outputFile.json=${reportFile}`], serverRoot);
    const outFile = path.join(dir, 'times.json');
    execFileSync(process.argv0, [
      path.join(repoRoot, '.github', 'ci', 'shards.mjs'),
      'times', '--out', outFile, reportFile,
    ], { cwd: repoRoot });
    const merged = JSON.parse(readFileSync(outFile, 'utf8'));
    expect(Object.keys(merged).sort()).toEqual(['server/test/bus.test.ts', 'server/test/dtbd.test.ts']);
    for (const v of Object.values(merged)) {
      expect(typeof v).toBe('number');
      expect(v).toBeGreaterThanOrEqual(500);
    }
  });

  it('merges TWO separate report files (as two shards would each produce)', () => {
    const dir = mkTmp('ci-shards-times-cli-multi-');
    const r1 = path.join(dir, 'r1.json');
    const r2 = path.join(dir, 'r2.json');
    nestedVitest(['run', 'test/bus.test.ts', '--reporter=json', `--outputFile.json=${r1}`], serverRoot);
    nestedVitest(['run', 'test/dtbd.test.ts', '--reporter=json', `--outputFile.json=${r2}`], serverRoot);
    const outFile = path.join(dir, 'times.json');
    execFileSync(process.argv0, [
      path.join(repoRoot, '.github', 'ci', 'shards.mjs'), 'times', '--out', outFile, r1, r2,
    ], { cwd: repoRoot });
    const merged = JSON.parse(readFileSync(outFile, 'utf8'));
    expect(Object.keys(merged).sort()).toEqual(['server/test/bus.test.ts', 'server/test/dtbd.test.ts']);
  });

  // vitest's JSON names each file by its ABSOLUTE path; the CLI makes them
  // relative to the directory it runs in, so it must run from the repository
  // root (ci.yml's times-build step sets no working-directory —
  // ci-pipeline.test.ts pins that). Run from anywhere else, it refuses rather
  // than write keys no file will ever match.
  function syntheticReport(root: string): string {
    const file = path.join(mkTmp('ci-shards-times-synth-'), 'report.json');
    writeFileSync(file, JSON.stringify({
      testResults: [{ name: path.join(root, 'server', 'test', 'x.test.ts'), startTime: 0, endTime: 1000 }],
    }));
    return file;
  }

  it('run from the repository root: the keys are repo-relative', () => {
    const root = mkTmp('ci-shards-times-root-');
    const outFile = path.join(root, 'times.json');
    execFileSync(process.argv0, [path.join(repoRoot, '.github', 'ci', 'shards.mjs'), 'times', '--out', outFile, syntheticReport(root)], { cwd: root });
    expect(JSON.parse(readFileSync(outFile, 'utf8'))).toEqual({ 'server/test/x.test.ts': 1500 });
  });

  it('run from anywhere else (server/): refuses, and writes nothing', () => {
    const root = mkTmp('ci-shards-times-root-');
    mkdirSync(path.join(root, 'server'));
    const outFile = path.join(root, 'times.json');
    let stderr = '';
    expect(() => {
      try {
        execFileSync(process.argv0, [path.join(repoRoot, '.github', 'ci', 'shards.mjs'), 'times', '--out', outFile, syntheticReport(root)],
          { cwd: path.join(root, 'server'), stdio: 'pipe' });
      } catch (e) {
        stderr = String((e as { stderr: Buffer }).stderr);
        throw e;
      }
    }).toThrow();
    expect(stderr).toContain('run it from the repository root');
    expect(() => readFileSync(outFile)).toThrow();
  });

  it('with no report files, exits non-zero and writes nothing', () => {
    const dir = mkTmp('ci-shards-times-cli-empty-');
    const outFile = path.join(dir, 'times.json');
    expect(() => execFileSync(process.argv0, [
      path.join(repoRoot, '.github', 'ci', 'shards.mjs'), 'times', '--out', outFile,
    ], { cwd: repoRoot, stdio: 'pipe' })).toThrow();
  });
});

// D-6112: a nested `vitest run` carries the suite's leak check (`proc-leak.globalsetup.mjs`), which watches its
// OWN process group. Spawned in the suite's group, that is the parent shard's group, so the nested check named
// processes other tests of the shard started while it ran (PR #985's red: ccrc-codex-life supervisors named by
// the `times` CLI case). The sibling here is that shape made deterministic: it waits until the nested run's test
// is running (so after the nested check recorded its baseline), then forks an orphan in the suite's group that
// lives until this case says stop. The nested run must not name it.
describe('a nested vitest run checks only what it started (D-6112)', () => {
  it('a process another test forks in the suite\'s group during the nested run is not the nested run\'s leak', () => {
    const fx = mkTmp('ci-shards-nested-leak-');
    const at = (f: string): string => path.join(fx, f);
    const config = { test: { globals: true, include: ['*.fx.test.mjs'], testTimeout: 30_000,
      globalSetup: [path.join(here, 'proc-leak.globalsetup.mjs')] } };
    writeFileSync(at('vitest.config.mjs'), `export default ${JSON.stringify(config)};\n`);
    writeFileSync(at('sibling.fx.test.mjs'), [
      "import { existsSync, writeFileSync } from 'node:fs';",
      `const started = ${JSON.stringify(at('started'))};`,
      `const forked = ${JSON.stringify(at('forked'))};`,
      "it('runs while a sibling forks', () => {",
      "  writeFileSync(started, '');",
      '  const until = Date.now() + 20_000;',
      '  while (!existsSync(forked) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);',
      "  if (!existsSync(forked)) throw new Error('the sibling never forked');",
      '});',
      '',
    ].join('\n'));
    // Bounded at every step: 30 s for the nested test to start, 30 s for the orphan to be told to stop.
    const script = 'i=0; while [ ! -e "$FX/started" ] && [ $i -lt 600 ]; do sleep 0.05; i=$((i+1)); done; '
      + '( touch "$FX/forked"; j=0; while [ ! -e "$FX/stop" ] && [ $j -lt 300 ]; do sleep 0.1; j=$((j+1)); done; '
      + 'touch "$FX/gone" ) >/dev/null 2>&1 &';
    spawn('sh', ['-c', script], { stdio: 'ignore', env: { ...process.env, FX: fx } });
    try {
      const out = nestedVitest(['run', '--root', fx], fx);
      expect(existsSync(at('forked')), 'the sibling never forked: the case proved nothing').toBe(true);
      expect(out).not.toMatch(/outlived the run/);
    } finally {
      // The orphan is ended by the condition it watches, never by a PID (D-3533).
      writeFileSync(at('stop'), '');
      const until = Date.now() + 5_000;
      while (existsSync(at('forked')) && !existsSync(at('gone')) && Date.now() < until) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
  }, 60_000);
});
