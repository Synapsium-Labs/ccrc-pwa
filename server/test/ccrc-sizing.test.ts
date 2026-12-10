// Effortless install wave 3 (`sizing-2`, spec 2026-12-05 §2.6): `ccrc sizing` shows what sizing would set on a box, and
// `ccrc sizing apply` adopts it; a box that was never sized is unchanged by an update until its operator applies.
//
// Every run is in a fixture HOME. `sizing apply` is the operator's (`_ccrc_operator_only`), so every run that should get
// past its guards runs on a pty (node-pty), and the refusals run with a pipe or with CLAUDECODE set. The derived values
// are the decider's answer on the machine the suite runs on (`deploy/sizing-op.mjs derive --json`), read once below, so
// the cases hold on any machine the op can measure.
// Tests run through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run … test/ccrc-sizing.test.ts`).
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as pty from 'node-pty';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { scaled } from './timeScale.js';
import { describeLinux } from './platformFixtures.js';
import {
  BASH, REPO, ccrcEnv, ccrcIn, dotCcrc, freshBox, installBudgetMs, itInstalls, preexisting, read, runInstall,
  systemctlCalls, treeRoot,
} from './ccrc-installFixture.js';
import { fullTree, freshUpdateBox, packRelease, plantOldBox, runUpdate, updateEnv } from './ccrc-updateFixture.js';

removeTmpFixturesEachTest();

interface Derived { kind: string; values: Record<string, { value: string | null; term: string }> }
/** The decider's answer on this machine, as `ccrc sizing` asks it. */
const DERIVED: Derived = JSON.parse(spawnSync(process.execPath, [join(REPO, 'deploy', 'sizing-op.mjs'), 'derive', '--json'],
  { encoding: 'utf8' }).stdout) as Derived;
const BUILT_IN: Record<string, string> = {
  CCRC_SESSION_SLICE_MEMORY_MAX: '24G', CCRC_SESSION_SLICE_SWAP_MAX: '6G', CCRC_PANE_SCOPE_MEMORY_HIGH: '8G',
  CCRC_PANE_SCOPE_MEMORY_MAX: '12G', CCRC_PANE_SCOPE_SWAP_MAX: '2G', CCRC_TEST_HEAVY_SLOTS: '2',
  CCRC_TEST_SLICE_MEMORY_MAX: '6G', CCRC_TEST_SLICE_CPU_QUOTA: '400%', CCRC_GRAPH_MAX_WORKERS: '4',
  CCRC_GRAPH_BUDGET: '4', CCRC_SWEEP_BATCH: '5',
};
/** What a key reads once the box is sized: the derived value, or the built-in where the decider writes none. */
const sizedValue = (k: string): string => DERIVED.values[k]?.value ?? BUILT_IN[k] ?? '';

interface Row { key: string; value: string; from: string; derived: string | null; term: string }
interface Shown { role: string; state: string; unmeasured: string | null; machine: string | null; rows: Row[] }
interface Result { code: number; out: string }

/** The environment `ccrc` runs with in these cases: the install fixture's, with no session, no tmux pane. */
function envOf(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const e = ccrcEnv(home) as Record<string, string>;
  for (const k of ['CLAUDECODE', 'TMUX', 'TMUX_PANE', 'CCRC_NODE']) delete e[k];
  return { ...e, ...extra };
}
const CCRC = (home: string): string => ccrcIn(treeRoot(home));
/** `ccrc sizing …` with stdin a pipe: the shape a session's tool has. */
function runPiped(home: string, args: string[], extra: Record<string, string> = {}): Result {
  const r = spawnSync(BASH, [CCRC(home), 'sizing', ...args], { env: envOf(home, extra), encoding: 'utf8', input: '' });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
/** `ccrc sizing …` on a real terminal (node-pty): the output until the process exits, and its exit code. */
function runTty(home: string, args: string[], extra: Record<string, string> = {}): Promise<Result> {
  const p = pty.spawn(BASH, [CCRC(home), 'sizing', ...args], { name: 'xterm-color', cols: 400, rows: 60, cwd: home, env: envOf(home, extra) });
  return new Promise<Result>((resolve) => {
    let out = '';
    const t = setTimeout(() => { p.kill(); resolve({ code: -1, out }); }, 60_000);
    p.onData((d) => { out += d; });
    p.onExit(({ exitCode }) => { clearTimeout(t); resolve({ code: exitCode, out: out.replace(/\r/g, '') }); });
  });
}
function shown(home: string): Shown {
  const r = runPiped(home, ['--json']);
  expect(r.code, r.out).toBe(0);
  return JSON.parse(r.out) as Shown;
}
const rowOf = (s: Shown, key: string): Row | undefined => s.rows.find((r) => r.key === key);
/** The installed slice drop-in's one `<directive>=` value. */
const sliceValue = (home: string, directive: string): string | undefined =>
  read(join(home, '.config', 'systemd', 'user', 'app-claude\\x2dsession.slice.d', 'limits.conf'))
    .split('\n').find((l) => l.startsWith(`${directive}=`))?.slice(directive.length + 1);
/** A box an earlier release installed: the units are in place and no sized.env was ever written. */
function installedNeverSized(prefix: string): string {
  const home = freshBox(prefix);
  preexisting(home, 'installed', 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef\n');
  const r = runInstall(home);
  expect(r.code, r.stderr).toBe(0);
  expect(existsSync(dotCcrc(home, 'sized.env')), 'the fixture box was sized by its install').toBe(false);
  return home;
}

/** A `node` that measures a machine of 125 GiB, 16 cores and 8 GiB of swap for the sizing op alone (every other call goes to
 *  the `node` on PATH, which the update fixture fronts for its verifier seam), so a case sees the two test-slice keys derived on a runner too small to derive them. The op reads
 *  `totalmem`, `cpus`, `availableParallelism` and /proc/meminfo; the preload replaces them and re-syncs the ESM exports. */
function fakeMachineNode(home: string): string {
  const preload = join(home, 'fake-machine.mjs');
  writeFileSync(preload, [
    "import os from 'node:os';",
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'os.totalmem = () => 125 * 2 ** 30;',
    'os.cpus = () => Array.from({ length: 16 }, () => ({}));',
    'os.availableParallelism = () => 16;',
    'const real = fs.readFileSync;',
    "fs.readFileSync = (p, ...a) => (p === '/proc/meminfo' ? 'SwapTotal:       8388608 kB\\n' : real(p, ...a));",
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  const node = join(home, 'fake-node');
  writeFileSync(node, `#!/usr/bin/env bash\ncase "\${1:-}" in */deploy/sizing-op.mjs) exec '${process.execPath}' --import '${pathToFileURL(preload).href}' "$@" ;; esac\nexec node "$@"\n`, { mode: 0o755 });
  const r = spawnSync(node, [join(REPO, 'deploy', 'sizing-op.mjs'), 'derive', '--json'], { encoding: 'utf8' });
  const d = JSON.parse(r.stdout) as Derived;
  expect(d.values['CCRC_TEST_SLICE_MEMORY_MAX']?.value, `the faked machine derives the test cap: ${r.stderr}`).toBe('21G');
  return node;
}
/** `_test_knobs` of the checkout's ccrc in a bash with the box's HOME: key -> [value, from]. */
function testKnobs(home: string): Record<string, [string, string]> {
  const r = spawnSync(BASH, ['-c', '. "$1"; _test_knobs', 'knobs', join(REPO, 'ccd', 'ccrc')], { env: updateEnv(home), encoding: 'utf8', input: '' });
  expect(r.status, r.stderr).toBe(0);
  const out: Record<string, [string, string]> = {};
  for (const l of r.stdout.split('\n')) { const f = l.split('\x1f'); if (f.length === 4) out[f[0]!] = [f[2]!, f[3]!]; }
  return out;
}

describe('the decider answers on this machine', () => {
  it('measured, with every key: the cases below compare against it', () => {
    expect(DERIVED.kind).toBe('measured');
    expect(Object.keys(DERIVED.values).sort()).toEqual(Object.keys(BUILT_IN).sort());
  });
});

// Step 1 (a characterization case, not red-first; the plan's last review): a box an earlier release installed, with no
// sized.env, takes a real `ccrc update` to a release that carries the sizing (the FULL flavour: the staged tree's own
// spine runs). The `settings` array of `ccrc settings --json`, read by the same tree's `ccrc` before and after, is
// identical, and no sized.env appears (D8, D12; review 5152 M14 asked for this through a real update).
describeLinux('an installed box is unchanged by an update until its operator applies', () => {
  it('a real update over a never-sized box leaves its settings byte-identical and writes no sized.env', () => {
    const home = freshUpdateBox('ccrc-sizing-update-');
    plantOldBox(home, { version: 'v1.0.0' });
    writeFileSync(join(home, '.ccrc', 'installed'), 'oldsha0000000000000000000000000000000000\n');
    packRelease(home, fullTree(home, { version: 'v2.0.0', sha: 'newsha0000000000000000000000000000000000' }), { tag: 'v2.0.0' });
    const settings = (): unknown => {
      const r = spawnSync(BASH, [join(REPO, 'ccd', 'ccrc'), 'settings', '--json'], { env: updateEnv(home), encoding: 'utf8', input: '' });
      expect(r.status, r.stderr).toBe(0);
      return (JSON.parse(r.stdout) as { settings: unknown }).settings;
    };
    const before = JSON.stringify(settings());
    const r = runUpdate(home);
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(r.stdout).toMatch(/^install: sizing: not sized/m);
    expect(existsSync(join(home, '.ccrc', 'sized.env')), 'the update sized a box its operator never sized').toBe(false);
    expect(JSON.stringify(settings())).toBe(before);
  }, scaled(120_000));

  /** A box an earlier release installed, one real update away from a release that carries the sizing; `CCRC_NODE` is the
   *  faked machine, so sizing WOULD derive the test slice's two keys if the update ran it on this box. */
  function updatable(prefix: string, ccrcEnv?: string, sizedEnv?: string): { home: string; node: string } {
    const home = freshUpdateBox(prefix);
    plantOldBox(home, { version: 'v1.0.0' });
    writeFileSync(join(home, '.ccrc', 'installed'), 'oldsha0000000000000000000000000000000000\n');
    if (ccrcEnv !== undefined) appendFileSync(join(home, '.ccrc', 'ccrc.env'), ccrcEnv);
    if (sizedEnv !== undefined) writeFileSync(join(home, '.ccrc', 'sized.env'), sizedEnv);
    packRelease(home, fullTree(home, { version: 'v2.0.0', sha: 'newsha0000000000000000000000000000000000' }), { tag: 'v2.0.0' });
    return { home, node: fakeMachineNode(home) };
  }

  it('a never-sized box keeps 6G and 400% after an update, both from the default, on a machine that would derive more', () => {
    const { home, node } = updatable('ccrc-sizing-update-testslice-');
    const r = runUpdate(home, [], { CCRC_NODE: node });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'sized.env'))).toBe(false);
    const k = testKnobs(home);
    expect(k['CCRC_TEST_SLICE_MEMORY_MAX']).toEqual(['6G', 'default']);
    expect(k['CCRC_TEST_SLICE_CPU_QUOTA']).toEqual(['400%', 'default']);
  }, scaled(120_000));

  it('pins in ccrc.env survive an update on a never-sized box, read from file, and no sized.env appears', () => {
    const { home, node } = updatable('ccrc-sizing-update-testslice-pinned-', 'CCRC_TEST_SLICE_MEMORY_MAX=12G\nCCRC_TEST_SLICE_CPU_QUOTA=800%\n');
    const r = runUpdate(home, [], { CCRC_NODE: node });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'sized.env'))).toBe(false);
    const k = testKnobs(home);
    expect(k['CCRC_TEST_SLICE_MEMORY_MAX']).toEqual(['12G', 'file']);
    expect(k['CCRC_TEST_SLICE_CPU_QUOTA']).toEqual(['800%', 'file']);
  }, scaled(120_000));

  it('a box sized by an earlier release (nine keys) gains the two test keys on its next update, and the session slice gives up their share', () => {
    const old = [
      '# Generated by Overlord\'s sizing (an earlier release).',
      'CCRC_SESSION_SLICE_MEMORY_MAX=109G', 'CCRC_SESSION_SLICE_SWAP_MAX=8G', 'CCRC_PANE_SCOPE_MEMORY_HIGH=8G',
      'CCRC_PANE_SCOPE_MEMORY_MAX=12G', 'CCRC_PANE_SCOPE_SWAP_MAX=2G', 'CCRC_TEST_HEAVY_SLOTS=2',
      'CCRC_GRAPH_MAX_WORKERS=4', 'CCRC_GRAPH_BUDGET=4', 'CCRC_SWEEP_BATCH=5', '',
    ].join('\n');
    const { home, node } = updatable('ccrc-sizing-update-testslice-sized-', undefined, old);
    const r = runUpdate(home, [], { CCRC_NODE: node });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    const sized = readFileSync(join(home, '.ccrc', 'sized.env'), 'utf8');
    expect(sized).toMatch(/^CCRC_TEST_SLICE_MEMORY_MAX=21G$/m);
    expect(sized).toMatch(/^CCRC_TEST_SLICE_CPU_QUOTA=1400%$/m);
    expect(sized).toMatch(/^CCRC_SESSION_SLICE_MEMORY_MAX=88G$/m);
    const k = testKnobs(home);
    expect(k['CCRC_TEST_SLICE_MEMORY_MAX']).toEqual(['21G', 'sized']);
    expect(k['CCRC_TEST_SLICE_CPU_QUOTA']).toEqual(['1400%', 'sized']);
    // The update's install spine places the session slice's drop-in in this fixture, rendered from the re-sized value.
    expect(sliceValue(home, 'MemoryMax')).toBe('88G');
  }, scaled(120_000));
});

describeLinux('ccrc sizing: the rows', () => {
  itInstalls(1)('a never-sized box: one row per key, its value now, its source, the derived value and the term', () => {
    const home = installedNeverSized('ccrc-sizing-show-');
    const s = shown(home);
    expect(s.state).toBe('not-sized');
    expect(s.role).toBe('both');
    expect(s.unmeasured).toBeNull();
    expect(s.rows.map((r) => r.key)).toEqual(Object.keys(BUILT_IN));
    for (const row of s.rows) {
      expect(row.value, row.key).toBe(BUILT_IN[row.key]);
      expect(row.from, row.key).toBe('default');
      expect(row.derived, row.key).toBe(DERIVED.values[row.key]?.value ?? null);
      expect(row.term, row.key).toBe(DERIVED.values[row.key]?.term);
    }
    const plain = runPiped(home, []);
    expect(plain.code, plain.out).toBe(0);
    expect(plain.out).toMatch(/^sizing: not sized: this box uses the built-in limits; '(ccrc|overlord) sizing apply' adopts the derived values$/m);
    expect(plain.out).toMatch(/^CCRC_SWEEP_BATCH +5 +default +\S+ +\S/m);
    // The figures the op measured (wave 2's container note): the cores are the op's own count.
    expect(s.machine).toMatch(/^mem=\d+GiB cores=\d+ swap=\d+GiB os=linux$/);
    expect(plain.out).toContain(`sizing: measured ${s.machine} (inside a container these are the host's figures`);
    // Read-only: neither form writes the file.
    expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(false);
  });

  itInstalls(1)('a derive that cannot run is said, and the rows still print', () => {
    const home = installedNeverSized('ccrc-sizing-show-unmeasured-');
    const stub = join(home, 'measureless-node');
    writeFileSync(stub, '#!/usr/bin/env bash\nexit 3\n', { mode: 0o755 });
    const s = JSON.parse(runPiped(home, ['--json'], { CCRC_NODE: stub }).out) as Shown;
    expect(s.unmeasured).toBe("the machine's memory, cores or swap could not be read");
    expect(s.rows.every((r) => r.derived === null)).toBe(true);
    const plain = runPiped(home, [], { CCRC_NODE: stub });
    expect(plain.code).toBe(0);
    expect(plain.out).toMatch(/^sizing: what sizing would set could not be measured: the machine's memory, cores or swap could not be read$/m);
  });

  itInstalls(1)('an unknown argument is a usage error', () => {
    const home = installedNeverSized('ccrc-sizing-usage-');
    const r = runPiped(home, ['--yes']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/unknown argument: --yes/);
  });
});

describeLinux('ccrc sizing apply', () => {
  it('on a never-sized box: sized.env written, every value from sized, the drop-in re-rendered, one daemon-reload and no restart', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-');
    rmSync(join(home, 'systemctl-calls'), { force: true });
    const r = await runTty(home, ['apply']);
    expect(r.code, r.out).toBe(0);
    expect(read(dotCcrc(home, 'sized.env')).split('\n')[0]).toMatch(/^# Generated by Overlord's sizing /);
    const s = shown(home);
    expect(s.state).toBe('sized');
    for (const row of s.rows) {
      expect(row.value, row.key).toBe(sizedValue(row.key));
      expect(row.from, row.key).toBe(DERIVED.values[row.key]?.value === null ? 'default' : 'sized.env');
    }
    // Each key that moved is printed with its from, its to and why.
    for (const [k, v] of Object.entries(DERIVED.values)) {
      if (v.value === null) continue;
      expect(r.out).toContain(`sizing: ${k}: from ${BUILT_IN[k]} (default) to ${v.value} (sized.env): ${v.term}`);
    }
    expect(sliceValue(home, 'MemoryMax')).toBe(sizedValue('CCRC_SESSION_SLICE_MEMORY_MAX'));
    expect(sliceValue(home, 'MemorySwapMax')).toBe(sizedValue('CCRC_SESSION_SLICE_SWAP_MAX'));
    expect(r.out).toMatch(/^sizing: re-rendered the session slice's drop-in$/m);
    const calls = systemctlCalls(home).map((c) => c.argv);
    expect(calls.filter((a) => a === '--user daemon-reload')).toHaveLength(1);
    expect(calls.filter((a) => /\b(try-)?restart\b/.test(a))).toEqual([]);
    // ccrc.env is the operator's: sizing never writes it (defaults-1: its template names both, commented, setting nothing).
    expect(read(dotCcrc(home, 'ccrc.env'))).not.toMatch(/^\s*(CCRC_TEST_HEAVY_SLOTS|CCRC_SESSION_SLICE)/m);
  }, installBudgetMs(1) + scaled(30_000));

  it('a key pinned in ccrc.env keeps its value and its source', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-pinned-');
    appendFileSync(dotCcrc(home, 'ccrc.env'), 'CCRC_TEST_HEAVY_SLOTS=7\n');
    const r = await runTty(home, ['apply']);
    expect(r.code, r.out).toBe(0);
    const row = rowOf(shown(home), 'CCRC_TEST_HEAVY_SLOTS');
    expect(row).toMatchObject({ value: '7', from: 'ccrc.env' });
    expect(r.out).not.toMatch(/sizing: CCRC_TEST_HEAVY_SLOTS:/);
    expect(read(dotCcrc(home, 'ccrc.env'))).toMatch(/^CCRC_TEST_HEAVY_SLOTS=7$/m);
  }, installBudgetMs(1) + scaled(30_000));

  // The test slice's two keys, derived on a faked machine (a CI runner is too small to derive them): shown, adopted, and the
  // session slice gives up what the test cap takes.
  it('the test slice\'s two keys: shown with the decider\'s term, adopted by apply, and the session slice drop-in moves to 88G', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-testslice-');
    const CCRC_NODE = fakeMachineNode(home);
    const derived = JSON.parse(spawnSync(CCRC_NODE, [join(REPO, 'deploy', 'sizing-op.mjs'), 'derive', '--json'], { encoding: 'utf8' }).stdout) as Derived;
    const two = [['CCRC_TEST_SLICE_MEMORY_MAX', '21G'], ['CCRC_TEST_SLICE_CPU_QUOTA', '1400%']] as const;
    const before = JSON.parse(runPiped(home, ['--json'], { CCRC_NODE }).out) as Shown;
    for (const [k, v] of two) {
      expect(rowOf(before, k), k).toMatchObject({ value: BUILT_IN[k], from: 'default', derived: v, term: derived.values[k]?.term });
      expect(derived.values[k]?.term, k).toBeTruthy();
    }
    const r = await runTty(home, ['apply'], { CCRC_NODE });
    expect(r.code, r.out).toBe(0);
    for (const [k, v] of two) {
      expect(r.out).toContain(`sizing: ${k}: from ${BUILT_IN[k]} (default) to ${v} (sized.env): ${derived.values[k]?.term}`);
    }
    const after = JSON.parse(runPiped(home, ['--json'], { CCRC_NODE }).out) as Shown;
    for (const [k, v] of two) expect(rowOf(after, k), k).toMatchObject({ value: v, from: 'sized.env' });
    expect(rowOf(after, 'CCRC_SESSION_SLICE_MEMORY_MAX')).toMatchObject({ value: '88G', from: 'sized.env' });
    expect(sliceValue(home, 'MemoryMax')).toBe('88G');
  }, installBudgetMs(1) + scaled(60_000));

  // sizing-4 F1 (call 4745): apply renders the drop-in through `_inst_slice_limits`, so the step-down guard holds there too, and
  // apply's closing words name the kept value rather than saying the new cap took effect.
  it('a lower slice cap over an active slice whose use does not fit: the drop-in keeps 109G, and apply says so', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-kept-');
    const CCRC_NODE = fakeMachineNode(home);
    const dropIn = join(home, '.config', 'systemd', 'user', 'app-claude\\x2dsession.slice.d', 'limits.conf');
    writeFileSync(dropIn, read(dropIn).replace(/^MemoryMax=.*$/m, 'MemoryMax=109G'));
    const cg = '/user.slice/app.slice/session.slice';
    writeFileSync(join(home, 'fixture-slice-show'), `ActiveState=active\nControlGroup=${cg}\n`);
    mkdirSync(join(home, 'cg', cg), { recursive: true });
    writeFileSync(join(home, 'cg', cg, 'memory.stat'), `anon ${95 * 2 ** 30}\nfile ${2 ** 30}\nshmem 0\n`);
    const r = await runTty(home, ['apply'], { CCRC_NODE, CCRC_CGROUP_ROOT: join(home, 'cg') });
    expect(r.code, r.out).toBe(0);
    expect(rowOf(shown(home), 'CCRC_SESSION_SLICE_MEMORY_MAX')).toMatchObject({ value: '88G', from: 'sized.env' });
    expect(sliceValue(home, 'MemoryMax')).toBe('109G');
    expect(r.out).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX .*from 109G to 88G.*to move it now, pin CCRC_SESSION_SLICE_MEMORY_MAX=88G/);
    expect(r.out).toMatch(/^sizing: re-rendered the session slice's drop-in, which keeps MemoryMax=109G \(the warning above says why\); a later update or '\S+ sizing apply' moves it$/m);
    expect(r.out).toMatch(/^sizing: nothing was restarted: the session slice kept MemoryMax=109G at the reload and took its other limit;/m);
    expect(r.out).not.toMatch(/the session slice took its limits at the reload/);
  }, installBudgetMs(1) + scaled(60_000));

  // Fix round 1, C1: a drop-in whose MemoryMax the renderer refuses is left as it stands, so apply says it was not
  // re-rendered, and never that the slice took a new limit.
  it('an installed MemoryMax of infinity: the drop-in is left as it stands, and apply says so', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-stands-');
    const CCRC_NODE = fakeMachineNode(home);
    const dropIn = join(home, '.config', 'systemd', 'user', 'app-claude\\x2dsession.slice.d', 'limits.conf');
    writeFileSync(dropIn, read(dropIn).replace(/^MemoryMax=.*$/m, 'MemoryMax=infinity'));
    const before = read(dropIn);
    const r = await runTty(home, ['apply'], { CCRC_NODE });
    expect(r.code, r.out).toBe(0);
    expect(rowOf(shown(home), 'CCRC_SESSION_SLICE_MEMORY_MAX')).toMatchObject({ value: '88G', from: 'sized.env' });
    expect(read(dropIn)).toBe(before);
    expect(r.out).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX .*left as it stands.*to move it now, pin CCRC_SESSION_SLICE_MEMORY_MAX=88G/);
    expect(r.out).toMatch(/^sizing: left the session slice's drop-in as it stands \(the warning above says why\);/m);
    expect(r.out).toMatch(/^sizing: nothing was restarted: the session slice kept the limits its drop-in had;/m);
    expect(r.out).not.toMatch(/re-rendered the session slice's drop-in/);
    expect(r.out).not.toMatch(/the session slice took its limits at the reload/);
  }, installBudgetMs(1) + scaled(60_000));

  it('refuses inside a Claude Code session, and without a terminal; nothing is written', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-refused-');
    rmSync(join(home, 'systemctl-calls'), { force: true });
    const inSession = await runTty(home, ['apply'], { CLAUDECODE: '1' });
    expect(inSession.code).not.toBe(0);
    // The refusal names the verb as the operator types it (review 5206 M-l): this installed box has `overlord` placed beside
    // `ccrc`, so the name is the new one.
    expect(inSession.out).toMatch(/'overlord sizing apply' is the operator's.*CLAUDECODE is set/);
    const piped = runPiped(home, ['apply']);
    expect(piped.code).not.toBe(0);
    expect(piped.out).toMatch(/'overlord sizing apply' is the operator's.*stdin here is not a terminal/);
    expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(false);
    expect(systemctlCalls(home)).toEqual([]);
  }, installBudgetMs(1) + scaled(30_000));

  it('an op that exits 0 and writes nothing over an existing sized.env refuses, and says the box keeps its limits (review 5179 M1)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-silent-');
    preexisting(home, 'sized.env', '# an earlier derivation\nCCRC_TEST_HEAVY_SLOTS=3\n');
    const stub = join(home, 'silent-node');
    writeFileSync(stub, '#!/usr/bin/env bash\n[ "$2" = write ] && exit 0\nexec node "$@"\n', { mode: 0o755 });
    rmSync(join(home, 'systemctl-calls'), { force: true });
    const r = await runTty(home, ['apply'], { CCRC_NODE: stub });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/could not write .*sized\.env \(the op exited 0 and wrote nothing\) — this box keeps the limits it had/);
    expect(r.out).not.toMatch(/^sizing: wrote /m);
    expect(read(dotCcrc(home, 'sized.env'))).toBe('# an earlier derivation\nCCRC_TEST_HEAVY_SLOTS=3\n');
    expect(systemctlCalls(home)).toEqual([]);
  }, installBudgetMs(1) + scaled(30_000));

  // Review 5152 T2, the bash side: the op's exit 3 (the machine could not be measured) is named, and nothing is written.
  it('an op that cannot measure the machine (exit 3) refuses with that reason and writes nothing', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-unmeasured-');
    const stub = join(home, 'measureless-node');
    writeFileSync(stub, '#!/usr/bin/env bash\nexit 3\n', { mode: 0o755 });
    const r = await runTty(home, ['apply'], { CCRC_NODE: stub });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/could not write .*sized\.env \(exit 3: the machine could not be measured\) — this box keeps the limits it had/);
    expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(false);
  }, installBudgetMs(1) + scaled(30_000));

  it('on a server box it writes nothing', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-server-');
    appendFileSync(dotCcrc(home, 'ccrc.env'), 'CCRC_ROLE=server\n');
    const r = await runTty(home, ['apply']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^sizing: this is a server box \(CCRC_ROLE=server\), which reads none of the sized settings; nothing was written$/m);
    expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(false);
  }, installBudgetMs(1) + scaled(30_000));
});

// Review 5152 T4: a fresh install renders the slice drop-in and the graph unit from the values it has just sized.
describeLinux('a fresh install renders from what it sized', () => {
  itInstalls(1)('the drop-in carries the sized slice limits and the graph unit the sized budget', () => {
    const home = freshBox('ccrc-sizing-fresh-render-');
    const r = runInstall(home);
    expect(r.code, r.stderr).toBe(0);
    const sized = read(dotCcrc(home, 'sized.env'));
    const val = (k: string): string => sized.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] ?? BUILT_IN[k] ?? '';
    expect(sliceValue(home, 'MemoryMax')).toBe(val('CCRC_SESSION_SLICE_MEMORY_MAX'));
    expect(sliceValue(home, 'MemorySwapMax')).toBe(val('CCRC_SESSION_SLICE_SWAP_MAX'));
    // TimeoutStartSec = BUDGET x (SLOT_WAIT_SECS + BUILD_TIMEOUT) + 600, both of those 600 by default (ccrc.env.example).
    const unit = readFileSync(join(home, '.config', 'systemd', 'user', 'ccd-graph-sweep.service'), 'utf8');
    expect(unit).toMatch(new RegExp(`^TimeoutStartSec=${Number(val('CCRC_GRAPH_BUDGET')) * 1200 + 600}$`, 'm'));
  });
});

// Wave 6: the minors of review 5206 (M-c to M-l; M-c is in sizing-layer.test.ts, M-f in the slice-limit pins, M-k in the
// shellcheck baseline).
const unitFile = (home: string, name: string): string => join(home, '.config', 'systemd', 'user', name);
/** A directory of links to every command on `home`'s PATH except `jq`: a box that has no jq. */
function pathWithoutJq(home: string): string {
  const dir = join(home, 'nojq-bin');
  mkdirSync(dir);
  const seen = new Set<string>();
  for (const d of (envOf(home).PATH ?? '').split(':')) {
    let names: string[] = [];
    try { names = readdirSync(d); } catch { continue; }
    for (const n of names) {
      if (n === 'jq' || seen.has(n)) continue;
      seen.add(n);
      try { symlinkSync(join(d, n), join(dir, n)); } catch { /* a name another link took */ }
    }
  }
  return dir;
}

describeLinux('ccrc sizing: review 5206 minors, the rows', () => {
  // M-d: both views redact a ccrc.env value the same way.
  itInstalls(1)('--json redacts a ccrc.env value exactly as the text view does (M-d)', () => {
    const home = installedNeverSized('ccrc-sizing-redact-');
    appendFileSync(dotCcrc(home, 'ccrc.env'), 'CCRC_SWEEP_BATCH=https://user:hunter2secret@example.com/x\n');
    const row = rowOf(shown(home), 'CCRC_SWEEP_BATCH');
    const text = /^CCRC_SWEEP_BATCH +(\S+)/m.exec(runPiped(home, []).out)?.[1];
    expect(text).toBeDefined();
    expect(text).not.toContain('hunter2secret');
    expect(row?.value).toBe(text);
  });

  // M-j: no jq is a refusal that names jq, in both views.
  itInstalls(1)('a box with no jq refuses by name in the text view and in --json, never a silent empty (M-j)', () => {
    const home = installedNeverSized('ccrc-sizing-nojq-');
    const PATH = pathWithoutJq(home);
    for (const args of [[], ['--json']]) {
      const r = runPiped(home, args, { PATH });
      expect(r.code, r.out).toBe(1);
      expect(r.out).toMatch(/^sizing: jq is not installed/m);
      expect(r.out).not.toMatch(/answered in a shape this verb does not read/);
    }
  });
});

describeLinux('ccrc sizing apply: review 5206 minors', () => {
  // M-e: the graph sweep's unit is re-rendered by apply.
  it('apply re-renders the graph sweep\'s unit from the sized budget (M-e)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-graph-');
    const unit = unitFile(home, 'ccd-graph-sweep.service');
    writeFileSync(unit, read(unit).replace(/^TimeoutStartSec=.*$/m, 'TimeoutStartSec=1'));
    const r = await runTty(home, ['apply']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^sizing: re-rendered the graph sweep's unit$/m);
    expect(read(unit)).toMatch(new RegExp(`^TimeoutStartSec=${Number(sizedValue('CCRC_GRAPH_BUDGET')) * 1200 + 600}$`, 'm'));
  }, installBudgetMs(1) + scaled(30_000));

  // M-g: the report says what the renderer renders.
  it('a limit exported in the operator\'s shell is named as the source, and is what the drop-in carries (M-g)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-env-');
    const r = await runTty(home, ['apply'], { CCRC_SESSION_SLICE_MEMORY_MAX: '17G' });
    expect(r.code, r.out).toBe(0);
    expect(sliceValue(home, 'MemoryMax')).toBe('17G');
    const line = r.out.split('\n').find((l) => l.startsWith('sizing: CCRC_SESSION_SLICE_MEMORY_MAX:'));
    expect(line, r.out).toBeDefined();
    expect(line).toMatch(/17G \(environment\)/);
    expect(line).not.toMatch(/\(sized\.env\)/);
  }, installBudgetMs(1) + scaled(30_000));

  // M-h: the units come from the installed tree, not the tree the script runs from.
  it('renders from the installed tree, not from the checkout it runs in (M-h)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-tree-');
    const tpl = join(treeRoot(home), 'deploy', 'systemd', 'app-claude-session.slice.d', 'limits.conf');
    appendFileSync(tpl, '# only-in-the-checkout\n');
    const r = await runTty(home, ['apply']);
    expect(r.code, r.out).toBe(0);
    expect(read(join(unitFile(home, 'app-claude\\x2dsession.slice.d'), 'limits.conf'))).not.toContain('only-in-the-checkout');
  }, installBudgetMs(1) + scaled(30_000));

  // M-i: the update lock.
  it('refuses by name while an update holds ~/.ccrc/update.lock, and writes nothing (M-i)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-lock-');
    const holder = spawn(BASH, ['-c', 'exec 9>>"$1"; flock -n 9 || exit 7; echo held; sleep 120', 'holder', dotCcrc(home, 'update.lock')],
      { env: envOf(home), stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      await new Promise<void>((res, rej) => {
        holder.stdout.once('data', () => res());
        holder.once('exit', (c) => rej(new Error(`the lock holder exited ${c}`)));
      });
      const r = await runTty(home, ['apply']);
      expect(r.code, r.out).not.toBe(0);
      expect(r.out).toMatch(/sizing apply: an update or rollback holds ~\/\.ccrc\/update\.lock/);
      expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(false);
    } finally { holder.kill(); }
  }, installBudgetMs(1) + scaled(30_000));

  it('a failure after the write says sized.env was written and the units were not all rendered, with the remedy (M-i)', async () => {
    const home = installedNeverSized('ccrc-sizing-apply-reload-');
    const bin = join(home, 'failing-systemctl');
    mkdirSync(bin);
    writeFileSync(join(bin, 'systemctl'), '#!/usr/bin/env bash\nexit 1\n', { mode: 0o755 });
    const r = await runTty(home, ['apply'], { PATH: `${bin}:${envOf(home).PATH ?? ''}` });
    expect(r.code, r.out).not.toBe(0);
    expect(existsSync(dotCcrc(home, 'sized.env'))).toBe(true);
    expect(r.out).toMatch(/sized\.env was written, but this run stopped before every unit was rendered.*run '(ccrc|overlord) sizing apply' again/);
  }, installBudgetMs(1) + scaled(30_000));
});

// M-l: a refusal names the verb as typed, under the second name once it is proved on the box.
describeLinux('the operator-only refusals name the verb as typed (M-l)', () => {
  it('under overlord, sizing apply, setup and auth are refused under that name', () => {
    const home = installedNeverSized('ccrc-sizing-names-');
    const bin = join(home, '.local', 'bin');
    mkdirSync(bin, { recursive: true });
    for (const n of ['ccrc', 'overlord']) { try { rmSync(join(bin, n), { force: true }); } catch { /* absent */ } }
    symlinkSync(ccrcIn(treeRoot(home)), join(bin, 'ccrc'));
    symlinkSync('ccrc', join(bin, 'overlord'));
    for (const [args, words] of [[['sizing', 'apply'], 'sizing apply'], [['setup'], 'setup'], [['auth', 'on'], 'auth on']] as const) {
      const r = spawnSync(BASH, [CCRC(home), ...args], { env: envOf(home, { CLAUDECODE: '1' }), encoding: 'utf8', input: '' });
      const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
      expect(r.status, out).not.toBe(0);
      expect(out, words).toContain(`'overlord ${words}' is the operator's`);
      expect(out, words).not.toContain(`'ccrc ${words}'`);
    }
  }, installBudgetMs(1) + scaled(30_000));
});
