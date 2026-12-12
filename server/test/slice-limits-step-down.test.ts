// The session slice's step down on update (effortless install `sizing-4`, F1), and the moved-key lines (D-9531).
//
// An opted-in box's update re-derives `~/.ccrc/sized.env`, and since wave 12 its session slice line can fall (109G to 88G on
// a 125 GiB machine) because the test runs take their share. `_inst_slice_limits` renders that lower `MemoryMax`, and the
// reload applies it to the live slice; a slice already holding more than the new cap would then be reclaimed and its panes
// OOM-killed. So a lower value from sized.env (and only from sized.env: a pin is the operator's own choice) moves only when
// the slice's current use, plus a margin of the larger of 1G and a tenth of the new cap, fits under it. Otherwise, or when
// the use cannot be read, the drop-in keeps its installed value through the keep path, with a WARN naming the key, the
// from, the to and why, and a later update moves it.
//
// Every run sources the repository's `ccd/ccrc` from a FIXED driver in a fixture HOME, with `systemctl` stubbed on PATH:
// the stub records its argv and answers what the case planted, so no case reads a real user manager.
// Tests run through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run … test/slice-limits-step-down.test.ts`).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { describeLinux } from './platformFixtures.js';
import { SIZED_KEYS, deriveSizing, sizedEnvMoves, sizedEnvText } from '../../shared/sizing.mjs';
import { fakeMachineNode } from './installTreeFixture.js';
import { fullTree, freshUpdateBox, packRelease, plantOldBox, runUpdate } from './ccrc-updateFixture.js';
import { scaled } from './timeScale.js';
import { spawnSyncGroup } from './spawnGroup.js';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const TEMPLATE = join(REPO, 'deploy', 'systemd', 'app-claude-session.slice.d', 'limits.conf');
const SLICE_DIR = 'app-claude\\x2dsession.slice.d';
const SHOW_ARGV = '--user show app-claude\\x2dsession.slice -p ActiveState -p ControlGroup';
/** The slice's cgroup as the stub names it; its memory.stat is planted under `<home>/cg` (CCRC_CGROUP_ROOT). */
const CG = '/user.slice/app.slice/session.slice';
const GiB = 2 ** 30;
const G88 = 88 * GiB;
/** The margin at a new cap of 88G: a tenth of it, above the 1G floor. */
const MARGIN_88 = Math.floor(G88 / 10);

interface Ran { code: number; stdout: string; stderr: string; dest: string }

/** The machine's memory as the fixture's `meminfo` says it (128 GiB), so no case reads the real /proc (review 5660, R4). */
const MEMINFO_128G = `MemTotal:       ${128 * 1024 * 1024} kB\nMemFree:        ${64 * 1024 * 1024} kB\n`;

/** A box HOME: an installed drop-in carrying `installed` as its MemoryMax, `sized` as sized.env's slice line when given,
 *  `pins` in ccrc.env, a `systemctl` that answers `show` with `answer` (or exits 1 when it is null; or, `slow`, records
 *  the call and then never answers), the slice's memory.stat holding `stat` when given, and `<home>/proc/meminfo`
 *  holding `meminfo` (128 GiB unless given; `render` points CCRC_PROC_ROOT at it). */
function box(o: { installed?: string; sized?: string | null; pins?: string[]; answer?: string | null; stat?: string; slow?: boolean; meminfo?: string }): string {
  const home = mkTmp('slice-step-down-');
  mkdirSync(join(home, 'proc'));
  writeFileSync(join(home, 'proc', 'meminfo'), o.meminfo ?? MEMINFO_128G);
  if (o.stat !== undefined) {
    mkdirSync(join(home, 'cg', CG), { recursive: true });
    writeFileSync(join(home, 'cg', CG, 'memory.stat'), o.stat);
  }
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  if (o.sized != null) writeFileSync(join(home, '.ccrc', 'sized.env'), `CCRC_SESSION_SLICE_MEMORY_MAX=${o.sized}\n`);
  if (o.pins !== undefined) writeFileSync(join(home, '.ccrc', 'ccrc.env'), o.pins.map((l) => `${l}\n`).join(''));
  const dir = join(home, '.config', 'systemd', 'user', SLICE_DIR);
  mkdirSync(dir, { recursive: true });
  if (o.installed !== undefined) {
    writeFileSync(join(dir, 'limits.conf'), readFileSync(TEMPLATE, 'utf8').replace(/^MemoryMax=24G$/m, `MemoryMax=${o.installed}`));
  }
  const bin = join(home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(home, 'sc-answer'), o.answer ?? '');
  writeFileSync(join(bin, 'systemctl'), [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$HOME/systemctl-calls"',
    // `slow`: the stub becomes a sleep that holds no pipe, so only the caller's own bound can end the wait.
    o.slow ? 'exec sleep 30 >/dev/null 2>&1' : o.answer === null ? 'exit 1' : 'cat "$HOME/sc-answer"',
    '',
  ].join('\n'), { mode: 0o755 });
  return home;
}

/** `_inst_slice_limits <template> <dest>` from a fixed driver, PATH fronted by the stub; `timeout` bounds the run, so a
 *  case that waits on a call cannot hang the suite. In a process group of its own (`spawnSyncGroup`, #896), so a run the
 *  bound ends takes the stub's `sleep` with it. `env` adds to the fixed environment (a pin through the environment);
 *  `body` replaces the driver's one call (a case that calls the function twice in one shell). */
function render(home: string, timeout?: number, env: Record<string, string> = {}, body = '_inst_slice_limits "$@"\n'): Ran {
  const driver = join(home, 'driver.sh');
  writeFileSync(driver, `. "$1" || exit 97\nshift\n${body}`);
  const dest = join(home, '.config', 'systemd', 'user', SLICE_DIR, 'limits.conf');
  const r = spawnSyncGroup('bash', [driver, CCRC, TEMPLATE, dest], {
    encoding: 'utf8', cwd: home, ...(timeout === undefined ? {} : { timeout }),
    env: { PATH: `${join(home, 'bin')}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, HOME: home, LC_ALL: 'C', CCRC_CGROUP_ROOT: join(home, 'cg'), CCRC_PROC_ROOT: join(home, 'proc'), ...env },
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', dest };
}
const memoryMax = (r: Ran): string | undefined =>
  readFileSync(r.dest, 'utf8').split('\n').find((l) => l.startsWith('MemoryMax='))?.slice('MemoryMax='.length);
const calls = (home: string): string[] =>
  existsSync(join(home, 'systemctl-calls')) ? readFileSync(join(home, 'systemctl-calls'), 'utf8').split('\n').filter(Boolean) : [];
/** An active slice at CG. */
const ACTIVE = `ActiveState=active\nControlGroup=${CG}\n`;
/** A memory.stat whose anon and shmem sum to `bytes` (split, so the sum is what is read), with page cache beside them. */
const stat = (bytes: number, file = 40 * GiB): string =>
  `anon ${bytes - Math.floor(bytes / 4)}\nfile ${file}\nkernel 1048576\nshmem ${Math.floor(bytes / 4)}\n`;
/** A box whose active slice uses `bytes` (anon plus shmem). */
const using = (bytes: number) => ({ answer: ACTIVE, stat: stat(bytes) });

describeLinux('the session slice steps down on update only when its use fits (F1)', () => {
  it('use above the new cap: the drop-in keeps 109G, and a WARN names the key, from, to, the use, the later update and the way out', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(95 * GiB) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('109G');
    expect(calls(home)).toEqual([SHOW_ARGV]);
    expect(r.stderr).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX/);
    expect(r.stderr).toContain('from 109G to 88G');
    expect(r.stderr).toContain(`uses ${95 * 1024}M`);
    expect(r.stderr).toMatch(/later update/);
    expect(r.stderr).toContain('to move it now, pin CCRC_SESSION_SLICE_MEMORY_MAX=88G in ~/.ccrc/ccrc.env');
  });

  it('use below the new cap by more than the margin: it moves to 88G, with no WARN', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(10 * GiB) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('page cache is not use: 100G of file pages beside 10G of anon and shmem still moves (call 4745)', () => {
    const home = box({ installed: '109G', sized: '88G', answer: ACTIVE, stat: stat(10 * GiB, 100 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('use exactly the new cap less the margin: it moves (the rule is "above")', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(G88 - MARGIN_88) });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('use within the margin: the drop-in keeps 109G, and WARNs', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(G88 - MARGIN_88 + 1) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('109G');
    expect(r.stderr).toContain('from 109G to 88G');
  });

  it('the margin is at least 1G: a new cap of 4G keeps 9G at 3G of use plus one byte, and moves at 3G', () => {
    const over = box({ installed: '9G', sized: '4G', ...using(3 * GiB + 1) });
    expect(memoryMax(render(over))).toBe('9G');
    const at = box({ installed: '9G', sized: '4G', ...using(3 * GiB) });
    expect(memoryMax(render(at))).toBe('4G');
  });

  const UNMEASURED: [string, string | null, string | undefined, RegExp][] = [
    ['the call fails', null, stat(GiB), /systemctl --user show .* did not answer/],
    ['no ActiveState line', `ControlGroup=${CG}\n`, stat(GiB), /did not say whether the slice is active/],
    ['an empty ControlGroup while active', 'ActiveState=active\nControlGroup=\n', stat(GiB), /named no cgroup for the slice while it is active/],
    ['memory.stat is missing', ACTIVE, undefined, /memory\.stat could not be read, or has no anon and shmem lines/],
    ['memory.stat has no shmem line', ACTIVE, `anon ${GiB}\nfile ${GiB}\n`, /has no anon and shmem lines/],
    ['memory.stat\'s anon is not a number', ACTIVE, 'anon lots\nshmem 0\n', /has no anon and shmem lines/],
  ];
  for (const [name, answer, st, cause] of UNMEASURED) {
    it(`unmeasured (${name}): the drop-in keeps 109G, and the WARN names the cause`, () => {
      const home = box({ installed: '109G', sized: '88G', answer, ...(st === undefined ? {} : { stat: st }) });
      const r = render(home);
      expect(r.code, r.stderr).toBe(0);
      expect(memoryMax(r)).toBe('109G');
      expect(r.stderr).toContain('from 109G to 88G');
      expect(r.stderr).toMatch(cause);
      expect(r.stderr).toMatch(/later update/);
    });
  }

  // Fix round 1, F2: the one call `_slice_use` makes is bounded at 10 s (`_plat_timeout 10`), so a user manager that does
  // not answer holds an update for 10 s, not for ever. The stub never answers; the driver runs bounded at the 10 s plus a
  // scaled 8 s, so a regression fails here instead of hanging the suite. The 10 s is ccd/ccrc's own and is not scaled.
  // Review 5666, M3: both sides of the 10 s are pinned, so a shorter bound (at least 9 s, which a load cannot make
  // shorter) and a longer one (`_plat_timeout 15`: under 10 s plus a scaled 4 s) are each red.
  it('a systemctl that never answers is cut off at 10 s: the use is unmeasured, and the drop-in keeps 109G', () => {
    const home = box({ installed: '109G', sized: '88G', slow: true, stat: stat(GiB) });
    const t0 = Date.now();
    const r = render(home, 10_000 + scaled(8_000));
    const took = Date.now() - t0;
    expect(r.code, `the driver ran ${took} ms and was ended by its bound: ${r.stderr}`).toBe(0);
    expect(took).toBeGreaterThanOrEqual(9_000);
    expect(took).toBeLessThan(10_000 + scaled(4_000));
    expect(calls(home)).toEqual([SHOW_ARGV]);
    expect(memoryMax(r)).toBe('109G');
    expect(r.stderr).toMatch(/systemctl --user show .* did not answer/);
  }, scaled(30_000));

  // Fix round 1, C1 (the coordinator's ruling): every unmeasured shape keeps, the installed value's included. An installed
  // drop-in this renderer cannot read, or whose MemoryMax it would refuse, is left as it stands, bytes and all, with a
  // WARN and no call to systemd, whichever way the sized value points (a value below the renderer's floor, `512M`, under
  // a higher sized value stays too: review 5666's A and nit A). A box with no drop-in takes no new path ("nothing
  // installed yet", below); the gate that keeps a pin out of the step-down is caught by "a lower pin in ccrc.env" and
  // "a lower pin in the environment" below, and by `slice-limits-config.test.ts`'s two cases of a ccrc.env pin over a
  // refused installed value ("an installed value this renderer would itself refuse is not kept" and "an installed drop-in
  // with two MemoryMax lines is not read"), which render the default (review 5666, M5).
  const UNPARSEABLE: [string, string][] = [
    ['infinity', 'infinity'],
    ['a lower-case unit', '109g'],
    ['two MemoryMax lines', '109G\nMemoryMax=100G'],
    ['512M, below the floor, so the sized value is higher', '512M'],
  ];
  for (const [name, installed] of UNPARSEABLE) {
    it(`an installed MemoryMax the renderer refuses (${name}), under a sized value: the drop-in is left as it stands, with a WARN`, () => {
      const home = box({ installed, sized: '88G', ...using(GiB) });
      const dest = join(home, '.config', 'systemd', 'user', SLICE_DIR, 'limits.conf');
      const before = readFileSync(dest, 'utf8');
      const r = render(home);
      expect(r.code, r.stderr).toBe(0);
      expect(readFileSync(r.dest, 'utf8')).toBe(before);
      expect(calls(home)).toEqual([]);
      expect(r.stderr).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX/);
      expect(r.stderr).toContain('left as it stands');
      expect(r.stderr).toContain('to move it now, pin CCRC_SESSION_SLICE_MEMORY_MAX=88G in ~/.ccrc/ccrc.env');
      // Review 5666, nit C: a below-floor value parses, so the WARN says it is not re-rendered, never "not compared".
      expect(r.stderr).toContain('so it is not re-rendered');
      expect(r.stderr).not.toContain('not compared');
    });
  }

  // Review 5666, F2 (the coordinator's ruling: keep the drop-in): a sized value the slice does not take (`88gb`) beside a
  // refused installed drop-in. `_slice_limit` falls back to the default, and the step-down leaves the drop-in as it stands,
  // so ONE warning says that, and none says the slice keeps the default it never renders.
  it('a malformed sized value beside a refused installed drop-in: the drop-in stands, and one WARN says so, never "keeps 24G"', () => {
    const home = box({ installed: 'infinity', sized: '88gb', ...using(GiB) });
    const dest = join(home, '.config', 'systemd', 'user', SLICE_DIR, 'limits.conf');
    const before = readFileSync(dest, 'utf8');
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(r.dest, 'utf8')).toBe(before);
    expect(calls(home)).toEqual([]);
    expect(r.stderr.split('\n').filter((l) => l.includes('WARN'))).toHaveLength(1);
    expect(r.stderr).toContain("CCRC_SESSION_SLICE_MEMORY_MAX='88gb' (from ~/.ccrc/sized.env) is not a size the session slice takes");
    expect(r.stderr).toContain('with no usable sized value, the drop-in installed at');
    expect(r.stderr).toContain('is left as it stands; fix or remove it, or pin CCRC_SESSION_SLICE_MEMORY_MAX in ~/.ccrc/ccrc.env');
    expect(r.stderr).not.toContain('MemoryMax=24G');
  });

  // Root reads a file whatever its mode, so the case means nothing there.
  it.skipIf(process.getuid?.() === 0)('an installed drop-in that cannot be read, under a sized value: it is left as it stands, with a WARN', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(GiB) });
    const dest = join(home, '.config', 'systemd', 'user', SLICE_DIR, 'limits.conf');
    const before = readFileSync(dest, 'utf8');
    chmodSync(dest, 0o000);
    const r = render(home);
    chmodSync(dest, 0o644);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(r.dest, 'utf8')).toBe(before);
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toContain('left as it stands');
  });

  it('idle (the slice is inactive): it counts as 0, so it moves, and memory.stat is never read', () => {
    const home = box({ installed: '109G', sized: '88G', answer: 'ActiveState=inactive\nControlGroup=\n' });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('a lower pin in ccrc.env moves at once: pins are not guarded, and the use is never read', () => {
    const home = box({ installed: '109G', pins: ['CCRC_SESSION_SLICE_MEMORY_MAX=88G'], ...using(100 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  // Review 5660, C3's narrower mutant: a pin through the environment is not guarded either (`KNOB_FROM` is `environment`),
  // so guarding everything but a ccrc.env pin is red here.
  it('a lower pin in the environment moves at once: it is not guarded, and the use is never read', () => {
    const home = box({ installed: '109G', sized: '109G', ...using(100 * GiB) });
    const r = render(home, undefined, { CCRC_SESSION_SLICE_MEMORY_MAX: '88G' });
    expect(memoryMax(r)).toBe('88G');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  it('no sized.env: the default renders as it always has, and the use is never read', () => {
    const home = box({ installed: '24G', ...using(100 * GiB) });
    const r = render(home);
    expect(readFileSync(r.dest, 'utf8')).toBe(readFileSync(TEMPLATE, 'utf8'));
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  it('a higher or equal value moves without reading the use; equal is compared in bytes (90112M is 88G)', () => {
    const up = box({ installed: '24G', sized: '88G', ...using(100 * GiB) });
    expect(memoryMax(render(up))).toBe('88G');
    expect(calls(up)).toEqual([]);
    const same = box({ installed: '90112M', sized: '88G', ...using(100 * GiB) });
    expect(memoryMax(render(same))).toBe('88G');
    expect(calls(same)).toEqual([]);
  });

  it('a lower value spelled in another unit is compared in bytes: 89G installed, 90111M sized is lower', () => {
    const home = box({ installed: '89G', sized: '90111M', ...using(100 * GiB) });
    expect(memoryMax(render(home))).toBe('89G');
    expect(calls(home)).toEqual([SHOW_ARGV]);
  });

  it('an installed percentage resolves against the machine\'s memory, as systemd resolves it: 100% is above 1G, and the use decides', () => {
    const home = box({ installed: '100%', sized: '1G', ...using(2 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('100%');
    expect(r.stderr).toContain(`uses ${2 * 1024}M`);
  });

  // Review 5660, R4: the percentage resolves against the fixture's MemTotal (CCRC_PROC_ROOT), never the real /proc. 50% of
  // a 4 GiB machine is 2G, below the sized 3G, so it moves without reading the use; on the real machine of any box over
  // 6 GiB 50% would be the higher one, and the use would be read.
  it('a percentage resolves against the fixture\'s MemTotal: 50% of 4 GiB is below a sized 3G, so it moves unread', () => {
    const home = box({ installed: '50%', sized: '3G', meminfo: `MemTotal:       ${4 * 1024 * 1024} kB\n`, ...using(100 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('3G');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  // The arm sizing-4 left unpinned (its note's Residuals): a meminfo with no MemTotal keeps the installed percentage.
  it('a percentage that cannot be resolved (no MemTotal): the drop-in keeps 100%, and the WARN says why, with no call', () => {
    const home = box({ installed: '100%', sized: '1G', meminfo: 'MemFree:        1024 kB\n', ...using(GiB) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('100%');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toContain('a percentage could not be resolved (/proc/meminfo did not say MemTotal)');
    expect(r.stderr).toContain('to move it now, pin CCRC_SESSION_SLICE_MEMORY_MAX=1G in ~/.ccrc/ccrc.env');
  });

  // Review 5660, R6: the equal-value short-circuit is not only a shortcut. An equal percentage on a machine whose MemTotal
  // cannot be read renders as it is, with no WARN; without the short-circuit the byte compare fails and WARNs.
  it('an equal percentage when MemTotal cannot be read: it renders unchanged, with no WARN and no call', () => {
    const home = box({ installed: '50%', sized: '50%', meminfo: 'MemFree:        1024 kB\n', ...using(GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('50%');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  // Review 5660, R7: `_inst_slice_limits` empties SLICE_KEPT on every call, so a second render in the same shell that does
  // not keep never reads as kept (the contract `ccd/ccrc-sizing`'s apply words rely on).
  it('a second render in the same shell that does not keep leaves SLICE_KEPT empty', () => {
    const home = box({ installed: '109G', sized: '88G', ...using(95 * GiB) });
    const body = '_inst_slice_limits "$@"; echo "first=$SLICE_KEPT"\n'
      + 'printf \'CCRC_SESSION_SLICE_MEMORY_MAX=200G\\n\' > "$HOME/.ccrc/sized.env"\n'
      + '_inst_slice_limits "$@"; echo "second=[$SLICE_KEPT]"\n';
    const r = render(home, undefined, {}, body);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.split('\n')).toEqual(['first=109G', 'second=[]', '']);
    expect(memoryMax(r)).toBe('200G');
  });

  it('nothing installed yet: the sized value renders, and the use is never read', () => {
    const home = box({ sized: '88G', ...using(100 * GiB) });
    expect(memoryMax(render(home))).toBe('88G');
    expect(calls(home)).toEqual([]);
  });
});

// ── the moved-key lines (F1 ruling 4) ─────────────────────────────────────────────────────────────────────────────────

const LARGE = deriveSizing({ memTotalBytes: 125 * GiB, cores: 16, swapTotalBytes: 8 * GiB, os: 'linux' });
if (LARGE.kind !== 'measured') throw new Error('the large box must measure');

describe('sizedEnvMoves: one line per sized key the rewrite changed', () => {
  it('nothing moved: no line', () => {
    expect(sizedEnvMoves(sizedEnvText(LARGE), LARGE)).toEqual([]);
  });

  it('a nine-key file of an earlier release: the slice line moves, and the two test keys come from none', () => {
    const old = sizedEnvText(LARGE).split('\n')
      .filter((l) => !/CCRC_TEST_SLICE_(MEMORY_MAX|CPU_QUOTA)/.test(l))
      .map((l) => (l === 'CCRC_SESSION_SLICE_MEMORY_MAX=88G' ? 'CCRC_SESSION_SLICE_MEMORY_MAX=109G' : l)).join('\n');
    expect(sizedEnvMoves(old, LARGE)).toEqual([
      'CCRC_SESSION_SLICE_MEMORY_MAX: from 109G to 88G',
      'CCRC_TEST_SLICE_MEMORY_MAX: from none to 21G',
      'CCRC_TEST_SLICE_CPU_QUOTA: from none to 1400%',
    ]);
  });

  it('a key the new derivation leaves out reads none on the right, in SIZED_KEYS order', () => {
    const small = deriveSizing({ memTotalBytes: 16 * GiB, cores: 4, swapTotalBytes: 0, os: 'linux' });
    if (small.kind !== 'measured') throw new Error('measured');
    const lines = sizedEnvMoves(sizedEnvText(LARGE), small);
    expect(lines).toContain('CCRC_TEST_SLICE_MEMORY_MAX: from 21G to none');
    const order = lines.map((l) => l.slice(0, l.indexOf(':')));
    expect(order).toEqual(SIZED_KEYS.filter((k) => order.includes(k)));
  });
});

describeLinux('_inst_sizing prints the moved keys on a rewrite (F1 ruling 4)', () => {
  /** `_inst_sizing` from a fixed driver on a box whose sized.env holds `old`, the op measuring the large box; `old` null is
   *  a first install (no sized.env, `INST_FRESH=1`). */
  function instSizing(old: string | null): { code: number; stdout: string; stderr: string; home: string } {
    const home = mkTmp('slice-step-down-sizing-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    if (old !== null) writeFileSync(join(home, '.ccrc', 'sized.env'), old);
    const driver = join(home, 'driver.sh');
    writeFileSync(driver, `. "$1" || exit 97\nINST_ROLE=both INST_FRESH=${old === null ? 1 : 0}\n_inst_sizing\n`);
    const r = spawnSync('bash', [driver, CCRC], {
      encoding: 'utf8', cwd: home,
      env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C', CCRC_NODE: fakeMachineNode(home) },
    });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', home };
  }

  it('with a move: one install line per moved key, from and to', () => {
    const r = instSizing('CCRC_SESSION_SLICE_MEMORY_MAX=109G\n');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/^install: sizing: rewritten /m);
    expect(r.stdout).toContain('install: sizing: CCRC_SESSION_SLICE_MEMORY_MAX: from 109G to 88G\n');
    expect(r.stdout).toContain('install: sizing: CCRC_TEST_SLICE_MEMORY_MAX: from none to 21G\n');
  });

  // Fix round 1, F3: on a first install the op reads no file before, so it prints a `from none to` line for every key;
  // only `_inst_sizing`'s `[ "$why" != rewritten ]` keeps them out, and this case is what pins that check.
  it('a first install: the written line alone, and no "from none to" line for any key', () => {
    const r = instSizing(null);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe(`install: sizing: written ${join(r.home, '.ccrc', 'sized.env')} from this machine\n`);
    expect(r.stdout).not.toContain('from none to');
  });

  it('without a move: the rewrite line alone', () => {
    const r = instSizing(sizedEnvText(LARGE));
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout.split('\n').filter((l) => l.startsWith('install: sizing:'))).toEqual([
      expect.stringMatching(/^install: sizing: rewritten /),
    ]);
  });
});

// One real update, end to end: an opted-in box of an earlier release (nine keys, a 109G slice installed) on the large box.
// The update's spine rewrites sized.env and prints what moved, then renders the drop-in; the fixture's `systemctl` does
// not answer the slice's `show`, so the use is unmeasured and the drop-in keeps 109G, saying so.
describeLinux('a real update of an opted-in box (F1)', () => {
  it('prints the moved keys, keeps the installed 109G when the use cannot be read, and WARNs', () => {
    const home = freshUpdateBox('slice-step-down-update-');
    plantOldBox(home, { version: 'v1.0.0' });
    writeFileSync(join(home, '.ccrc', 'installed'), 'oldsha0000000000000000000000000000000000\n');
    writeFileSync(join(home, '.ccrc', 'sized.env'), [
      'CCRC_SESSION_SLICE_MEMORY_MAX=109G', 'CCRC_SESSION_SLICE_SWAP_MAX=8G', 'CCRC_PANE_SCOPE_MEMORY_HIGH=8G',
      'CCRC_PANE_SCOPE_MEMORY_MAX=12G', 'CCRC_PANE_SCOPE_SWAP_MAX=2G', 'CCRC_TEST_HEAVY_SLOTS=2',
      'CCRC_GRAPH_MAX_WORKERS=4', 'CCRC_GRAPH_BUDGET=4', 'CCRC_SWEEP_BATCH=5', '',
    ].join('\n'));
    const dir = join(home, '.config', 'systemd', 'user', SLICE_DIR);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'limits.conf'), readFileSync(TEMPLATE, 'utf8').replace(/^MemoryMax=24G$/m, 'MemoryMax=109G'));
    packRelease(home, fullTree(home, { version: 'v2.0.0', sha: 'newsha0000000000000000000000000000000000' }), { tag: 'v2.0.0' });
    const r = runUpdate(home, [], { CCRC_NODE: fakeMachineNode(home) });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(r.stdout).toContain('install: sizing: CCRC_SESSION_SLICE_MEMORY_MAX: from 109G to 88G\n');
    expect(r.stdout).toContain('install: sizing: CCRC_TEST_SLICE_CPU_QUOTA: from none to 1400%\n');
    expect(readFileSync(join(home, '.ccrc', 'sized.env'), 'utf8')).toMatch(/^CCRC_SESSION_SLICE_MEMORY_MAX=88G$/m);
    expect(readFileSync(join(dir, 'limits.conf'), 'utf8')).toMatch(/^MemoryMax=109G$/m);
    expect(r.stderr).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX .*from 109G to 88G.*later update.*to move it now, pin/);
  }, scaled(120_000));
});
