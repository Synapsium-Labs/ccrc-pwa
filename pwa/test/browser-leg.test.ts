// The real-browser leg's wiring, pinned from the hermetic run (native Docs reader spec 2026-10-01 5.7; W5 part 1
// Task 12), and the two halves of the dev alias's scope (W4 review 412, residue R1).
//
// - The hermetic config (`vite.config.ts`'s `test` block) excludes `browser/**`, so `npm test` never needs a Chrome,
//   and the browser config (`vitest.browser.config.ts`) collects the browser files and nothing else. Both are read
//   twice: as the config objects, and as the file lists vitest itself prints for each config (`vitest list
//   --filesOnly --json`, in a child process with no VITEST variables), so a glob that looks right but collects the
//   wrong files is red too.
// - `package.json` carries `test:browser` and `playwright-core` at an exact version, which the lock agrees with.
// - `resolveChrome` (`browser/harness.ts`) throws when neither `CCRC_CHROME` nor its fallback is an executable file:
//   that throw is what makes a box with no Chrome a red leg rather than a skipped one.
// - `devWorkerSafeEntries` (`vite.config.ts`) applies only when serving, and never under vitest: each half has its own
//   case, measured by calling the plugin's own `apply` with VITEST unset and then set.
// - The parse gates of `browser/mockup-parse.browser.test.ts` print their medians whenever the leg runs in CI, not only on
//   request (`browser/measure.ts`; native Docs reader C2's first item, review run 2318 minor 7): the decision's arms each
//   have a case, and the browser file reads its print switch from that one function and nowhere else.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { configDefaults } from 'vitest/config';
import { loadConfigFromFile, type ConfigEnv, type Plugin, type PluginOption, type UserConfig } from 'vite';
import { DEFAULT_CHROME, resolveChrome } from '../browser/harness';
import { FILE_MS, SLOW_FIRST, SlowFirstSequencer, balancedShard, slowFirst } from '../browser/slowFirst';
import { printsGateMedians } from '../browser/measure';

const PWA = path.join(import.meta.dirname, '..');

// The two configs are loaded as vite loads them, bundled and imported natively (`loadConfigFromFile`), never through
// this run's own transform: vite's asset plugin rewrites a literal `new URL('../ui/src', import.meta.url)`, which is
// how vite.config.ts resolves main's `@` alias, into an `http://localhost` URL under the jsdom environment, and
// `fileURLToPath` then throws at import (measured: `The URL must be of scheme file`).
async function loadConfig(file: string): Promise<UserConfig> {
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, path.join(PWA, file), PWA);
  if (loaded === null) throw new Error(`no config at ${file}`);
  return loaded.config;
}
const hermetic = await loadConfig('vite.config.ts');
const browserConfig = await loadConfig('vitest.browser.config.ts');
const BROWSER_INCLUDE = 'browser/**/*.browser.test.{ts,tsx}';

/** The test files vitest itself collects under `configFile` (null = the default, `vite.config.ts`), relative to the
 *  package root, sorted. Run in a child with only PATH and HOME, so no VITEST variable of this run leaks into it. */
function listed(configFile: string | null): string[] {
  const env: Record<string, string> = { PATH: process.env['PATH'] ?? '' };
  if (process.env['HOME'] !== undefined) env['HOME'] = process.env['HOME'];
  const args = ['list', '--filesOnly', '--json', ...(configFile === null ? [] : ['--config', configFile])];
  const stdout = execFileSync(path.join(PWA, 'node_modules', '.bin', 'vitest'), args,
    { cwd: PWA, env, encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] });
  const files = JSON.parse(stdout.slice(stdout.indexOf('['))) as { file: string }[];
  return files.map((f) => path.relative(PWA, f.file).split(path.sep).join('/')).sort();
}

describe('the hermetic run never collects the browser leg; the browser config collects only it (spec 5.7)', () => {
  it("vite.config.ts's test.exclude is vitest's own defaults plus browser/**", () => {
    expect(hermetic.test?.exclude).toEqual([...configDefaults.exclude, 'browser/**']);
  });

  it('vitest lists no browser/ file under the hermetic config, and does list this file', () => {
    const files = listed(null);
    expect(files, 'the hermetic list is empty, so this case would prove nothing').toContain('test/browser-leg.test.ts');
    expect(files.filter((f) => f.startsWith('browser/'))).toEqual([]);
  }, 150_000);

  it('the browser config: its include, a jsdom environment, 60 s per test and per hook', () => {
    expect(browserConfig.test?.include).toEqual([BROWSER_INCLUDE]);
    expect(browserConfig.test?.environment).toBe('jsdom');
    expect(browserConfig.test?.testTimeout).toBe(60000);
    expect(browserConfig.test?.hookTimeout).toBe(60000);
  });

  // C12 item 11: the files that set the leg's wall time start first.
  it('the browser config starts the slowest files first, and each one it names is a browser file', () => {
    // The config is bundled when it is loaded, so its class is a copy of the module's: compared by name.
    expect(browserConfig.test?.sequence?.sequencer?.name).toBe(SlowFirstSequencer.name);
    for (const name of SLOW_FIRST) expect(existsSync(path.join(PWA, 'browser', name)), name).toBe(true);
    const files = ['browser/a.browser.test.ts', ...[...SLOW_FIRST].reverse().map((n) => `browser/${n}`), 'browser/b.browser.test.ts'];
    expect(slowFirst(files, (f) => f)).toEqual([...SLOW_FIRST.map((n) => `browser/${n}`), 'browser/a.browser.test.ts', 'browser/b.browser.test.ts']);
  });

  // D-7746: CI runs the leg as `--shard=i/n`, and the sequencer splits it by measured file time, not by path hash.
  it('every file FILE_MS names is a browser file, and the browser config\'s sequencer overrides vitest\'s shard split', () => {
    expect(Object.keys(FILE_MS).length, 'FILE_MS is empty').toBeGreaterThan(0);
    for (const name of Object.keys(FILE_MS)) expect(existsSync(path.join(PWA, 'browser', name)), name).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(SlowFirstSequencer.prototype, 'shard')).toBe(true);
  });

  it('balancedShard partitions the files: each lands in exactly one shard, an unnamed one included', () => {
    const files = [...Object.keys(FILE_MS), 'not-in-the-table.browser.test.ts'].map((n) => `browser/${n}`);
    for (const count of [1, 2, 3, 4, 5]) {
      const shards = Array.from({ length: count }, (_, i) => balancedShard(files, i + 1, count, (f) => f));
      expect(shards.flat().sort(), `count ${count}`).toEqual([...files].sort());
      for (const s of shards) expect(s.length, `count ${count}: an empty shard`).toBeGreaterThan(0);
    }
  });

  it('balancedShard packs longest first onto the least-loaded shard, and keeps the order it was given', () => {
    const times = { 'a.ts': 100, 'b.ts': 60, 'c.ts': 50, 'd.ts': 40, 'e.ts': 10 };
    const files = ['e.ts', 'd.ts', 'c.ts', 'b.ts', 'a.ts'];
    // a -> 1 (100); b -> 2 (60); c -> 2 (110); d -> 1 (140); e -> 2 (120)
    expect(balancedShard(files, 1, 2, (f) => f, times)).toEqual(['d.ts', 'a.ts']);
    expect(balancedShard(files, 2, 2, (f) => f, times)).toEqual(['e.ts', 'c.ts', 'b.ts']);
    // A file the table does not name costs its median (50).
    expect(balancedShard(['a.ts', 'new.ts', 'b.ts'], 2, 2, (f) => f, times)).toEqual(['new.ts', 'b.ts']);
  });

  // Overlord wave 349: at four shards a green queue shard took 25.2 minutes of tests and the next run's was cancelled at
  // the job's 30, its table 48 of the tree's 165 files behind. The shard count and the limit are ci.yml's (its
  // `browser-pwa` job), read here rather than restated; the table, the tree and the split are this package's. Split
  // in CI's count by the table, the heaviest shard's tests (its file time over three workers, or its longest file when
  // that is longer: a file runs in one worker), on a runner 1.7 times slow (D-9055, measured), plus its setup (about
  // 50 s measured in run 47703837972), stay inside the limit. Four shards of today's table do not (about 32 minutes).
  it('split in ci.yml\'s shard count by FILE_MS, the heaviest browser shard fits the job\'s limit on a slow runner', () => {
    const WORKERS = 3; // vitest's default on the runner's four vCPUs
    const SLOW_RUNNER = 1.7;
    const SETUP_MS = 60_000;
    const ci = readFileSync(path.join(PWA, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
    const job = /^ {2}browser-pwa:\n[\s\S]*?(?=^ {2}[a-z][\w-]*:\n)/m.exec(ci)?.[0] ?? '';
    const total = Number(/^ {8}total: \[(\d+)\]$/m.exec(job)?.[1]);
    const limitMs = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(job)?.[1]) * 60_000;
    expect(total, 'ci.yml\'s browser-pwa job names no shard total').toBeGreaterThan(0);
    expect(limitMs, 'ci.yml\'s browser-pwa job names no timeout').toBeGreaterThan(0);
    const files = readdirSync(path.join(PWA, 'browser')).filter((n) => /\.browser\.test\.tsx?$/.test(n)).map((n) => `browser/${n}`);
    const known = Object.values(FILE_MS).sort((a, b) => a - b);
    const median = known[known.length >> 1]!;
    const cost = (f: string): number => FILE_MS[path.basename(f)] ?? median;
    const shardMs = (count: number): number => Math.max(...Array.from({ length: count }, (_, i) => {
      const mine = balancedShard(files, i + 1, count, (f) => f).map(cost);
      return Math.max(mine.reduce((a, b) => a + b, 0) / WORKERS, ...mine);
    }));
    expect(shardMs(total) * SLOW_RUNNER + SETUP_MS, `${total} shards`).toBeLessThan(limitMs);
  });

  it('vitest lists at least one file under the browser config, every one under browser/ and named *.browser.test.*', () => {
    const files = listed('vitest.browser.config.ts');
    expect(files).toContain('browser/docs-headers.browser.test.ts');
    expect(files.filter((f) => !/^browser\/.+\.browser\.test\.tsx?$/.test(f))).toEqual([]);
  }, 150_000);
});

describe('package.json: the leg\'s script and its one package', () => {
  const pkg = JSON.parse(readFileSync(path.join(PWA, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>; dependencies: Record<string, string>; devDependencies: Record<string, string>;
  };
  const lock = JSON.parse(readFileSync(path.join(PWA, 'package-lock.json'), 'utf8')) as {
    packages: Record<string, { version?: string; dev?: boolean; devDependencies?: Record<string, string> }>;
  };

  it('"test:browser" runs vitest on the browser config', () => {
    expect(pkg.scripts['test:browser']).toBe('vitest run --config vitest.browser.config.ts');
  });

  it('playwright-core is an exact-version devDependency, and the lock installs that version', () => {
    const v = pkg.devDependencies['playwright-core'];
    expect(v, 'playwright-core is not a devDependency').toBeDefined();
    expect(v, 'a range, not an exact version').toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.dependencies['playwright-core'], 'playwright-core would ship in the bundle').toBeUndefined();
    expect(lock.packages['']?.devDependencies?.['playwright-core']).toBe(v);
    expect(lock.packages['node_modules/playwright-core']?.version).toBe(v);
    expect(lock.packages['node_modules/playwright-core']?.dev).toBe(true);
  });
});

describe('resolveChrome: no Chrome is a red leg, never a skipped one (spec 5.7)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ccrc-chrome-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const exe = path.join(dir, 'chrome');
  writeFileSync(exe, '#!/bin/sh\n');
  chmodSync(exe, 0o755);
  const plain = path.join(dir, 'not-executable');
  writeFileSync(plain, '#!/bin/sh\n');
  chmodSync(plain, 0o644);
  const folder = path.join(dir, 'a-directory');
  mkdirSync(folder);
  const missing = path.join(dir, 'missing');

  it('CCRC_CHROME naming an executable file wins', () => {
    expect(resolveChrome({ CCRC_CHROME: exe }, missing)).toBe(exe);
  });

  it('with CCRC_CHROME unset, empty or missing, the fallback is taken when it is an executable file', () => {
    expect(resolveChrome({}, exe)).toBe(exe);
    expect(resolveChrome({ CCRC_CHROME: '' }, exe)).toBe(exe);
    expect(resolveChrome({ CCRC_CHROME: missing }, exe)).toBe(exe);
  });

  it('CCRC_CHROME at a missing path and no fallback: it THROWS, naming both', () => {
    expect(() => resolveChrome({ CCRC_CHROME: missing }, missing)).toThrow(/no Chrome for the browser leg/);
    expect(() => resolveChrome({ CCRC_CHROME: missing }, missing)).toThrow(JSON.stringify(missing));
    expect(() => resolveChrome({}, missing)).toThrow(`CCRC_CHROME is unset, and ${missing} is not an executable file`);
  });

  it('a file that is not executable, or a directory, is not a Chrome', () => {
    expect(() => resolveChrome({ CCRC_CHROME: plain }, missing)).toThrow(/no Chrome/);
    expect(() => resolveChrome({ CCRC_CHROME: folder }, missing)).toThrow(/no Chrome/);
    expect(() => resolveChrome({}, folder)).toThrow(/no Chrome/);
  });

  it('the default fallback is /usr/bin/google-chrome (where ubuntu-latest has Chrome)', () => {
    expect(DEFAULT_CHROME).toBe('/usr/bin/google-chrome');
    if (existsSync(DEFAULT_CHROME)) expect(resolveChrome({ CCRC_CHROME: missing })).toBe(DEFAULT_CHROME);
    else expect(() => resolveChrome({ CCRC_CHROME: missing })).toThrow(`${DEFAULT_CHROME} is not an executable file`);
  });
});

/** Every plugin object in a config's (possibly nested, possibly async-free) plugin list. */
function flatPlugins(list: PluginOption[] | undefined): Plugin[] {
  const out: Plugin[] = [];
  const walk = (p: PluginOption): void => {
    if (Array.isArray(p)) p.forEach(walk);
    else if (p !== null && typeof p === 'object' && 'name' in p) out.push(p);
  };
  (list ?? []).forEach(walk);
  return out;
}

describe("the dev alias's scope: serve only, never under vitest (W4 review 412, residue R1)", () => {
  const alias = flatPlugins(hermetic.plugins).filter((p) => p.name === 'ccrc-dev-worker-safe-entries');
  const apply = (command: ConfigEnv['command']): boolean => {
    const a = alias[0]?.apply;
    expect(typeof a, 'the dev alias has no apply function').toBe('function');
    return (a as (config: UserConfig, env: ConfigEnv) => boolean)({}, { command, mode: 'development' });
  };
  /** Run `f` with VITEST unset, as `npm run dev` and `npm run build` see the environment, then restore it. */
  const outsideVitest = <T>(f: () => T): T => {
    const saved = process.env['VITEST'];
    delete process.env['VITEST'];
    try { return f(); } finally { if (saved !== undefined) process.env['VITEST'] = saved; }
  };

  it('is registered once, in the main plugin list', () => {
    expect(alias).toHaveLength(1);
  });

  it('half 1: outside vitest it applies when serving and never when building', () => {
    expect(outsideVitest(() => apply('serve'))).toBe(true);
    expect(outsideVitest(() => apply('build'))).toBe(false);
  });

  it('half 2: under vitest (VITEST set, as now) it does not apply, even when serving', () => {
    expect(process.env['VITEST'], 'this case must run under vitest').toBeDefined();
    expect(apply('serve')).toBe(false);
    expect(apply('build')).toBe(false);
  });
});

describe("the parse gates print their medians in CI, not only on request (C2's first item, review run 2318 minor 7)", () => {
  it('prints on request (CCRC_MEASURE=1) and whenever the leg runs in CI (CI=true or GITHUB_ACTIONS=true)', () => {
    expect(printsGateMedians({ CCRC_MEASURE: '1' })).toBe(true);
    expect(printsGateMedians({ CI: 'true' })).toBe(true);
    expect(printsGateMedians({ GITHUB_ACTIONS: 'true' })).toBe(true);
  });

  it('prints nothing otherwise: no variable, or a value that is not a request', () => {
    expect(printsGateMedians({})).toBe(false);
    expect(printsGateMedians({ CCRC_MEASURE: '0', CI: 'false', GITHUB_ACTIONS: '' })).toBe(false);
  });

  it('the browser file takes its print switch from printsGateMedians and reads no environment variable of its own', () => {
    const source = readFileSync(path.join(PWA, 'browser', 'mockup-parse.browser.test.ts'), 'utf8');
    expect(source).toContain("import { printsGateMedians } from './measure';");
    expect(source).toContain('const MEASURE = printsGateMedians(process.env);');
    expect(source.match(/process\.env\[/g) ?? []).toEqual([]);
    expect(source.match(/process\.env\.\w/g) ?? []).toEqual([]);
  });

  it('the switch guards what prints: the engine line, every gate\'s line and the control\'s line (review of the first item, nit 2)', () => {
    const source = readFileSync(path.join(PWA, 'browser', 'mockup-parse.browser.test.ts'), 'utf8');
    expect(source.match(/if \(MEASURE\) process\.stderr\.write\(`M5B8-MEASURE engine /g) ?? []).toHaveLength(1);
    // gate() reports every gating fixture; the E13 control reports its own reading.
    expect(source.match(/if \(MEASURE\) report\(/g) ?? []).toHaveLength(2);
  });
});
