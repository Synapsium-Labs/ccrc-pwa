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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { describeLinux } from './platformFixtures.js';
import { SIZED_KEYS, deriveSizing, sizedEnvMoves, sizedEnvText } from '../../shared/sizing.mjs';
import { fakeMachineNode } from './installTreeFixture.js';
import { fullTree, freshUpdateBox, packRelease, plantOldBox, runUpdate } from './ccrc-updateFixture.js';
import { scaled } from './timeScale.js';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCRC = join(REPO, 'ccd', 'ccrc');
const TEMPLATE = join(REPO, 'deploy', 'systemd', 'app-claude-session.slice.d', 'limits.conf');
const SLICE_DIR = 'app-claude\\x2dsession.slice.d';
const SHOW_ARGV = '--user show app-claude\\x2dsession.slice -p ActiveState -p MemoryCurrent';
const GiB = 2 ** 30;
const G88 = 88 * GiB;
/** The margin at a new cap of 88G: a tenth of it, above the 1G floor. */
const MARGIN_88 = Math.floor(G88 / 10);

interface Ran { code: number; stdout: string; stderr: string; dest: string }

/** A box HOME: an installed drop-in carrying `installed` as its MemoryMax, `sized` as sized.env's slice line when given,
 *  `pins` in ccrc.env, and a `systemctl` that answers `show` with `answer` (or exits 1 when it is null). */
function box(o: { installed?: string; sized?: string | null; pins?: string[]; answer?: string | null }): string {
  const home = mkTmp('slice-step-down-');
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
    o.answer === null ? 'exit 1' : 'cat "$HOME/sc-answer"',
    '',
  ].join('\n'), { mode: 0o755 });
  return home;
}

/** `_inst_slice_limits <template> <dest>` from a fixed driver, PATH fronted by the stub. */
function render(home: string): Ran {
  const driver = join(home, 'driver.sh');
  writeFileSync(driver, '. "$1" || exit 97\nshift\n_inst_slice_limits "$@"\n');
  const dest = join(home, '.config', 'systemd', 'user', SLICE_DIR, 'limits.conf');
  const r = spawnSync('bash', [driver, CCRC, TEMPLATE, dest], {
    encoding: 'utf8', cwd: home,
    env: { PATH: `${join(home, 'bin')}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, HOME: home, LC_ALL: 'C' },
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', dest };
}
const memoryMax = (r: Ran): string | undefined =>
  readFileSync(r.dest, 'utf8').split('\n').find((l) => l.startsWith('MemoryMax='))?.slice('MemoryMax='.length);
const calls = (home: string): string[] =>
  existsSync(join(home, 'systemctl-calls')) ? readFileSync(join(home, 'systemctl-calls'), 'utf8').split('\n').filter(Boolean) : [];
const active = (bytes: number): string => `ActiveState=active\nMemoryCurrent=${bytes}\n`;

describeLinux('the session slice steps down on update only when its use fits (F1)', () => {
  it('use above the new cap: the drop-in keeps 109G, and a WARN names the key, from, to, the use and the later update', () => {
    const home = box({ installed: '109G', sized: '88G', answer: active(95 * GiB) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('109G');
    expect(calls(home)).toEqual([SHOW_ARGV]);
    expect(r.stderr).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX/);
    expect(r.stderr).toContain('from 109G to 88G');
    expect(r.stderr).toContain(`uses ${95 * 1024}M`);
    expect(r.stderr).toMatch(/later update/);
  });

  it('use below the new cap by more than the margin: it moves to 88G, with no WARN', () => {
    const home = box({ installed: '109G', sized: '88G', answer: active(10 * GiB) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('use exactly the new cap less the margin: it moves (the rule is "above")', () => {
    const home = box({ installed: '109G', sized: '88G', answer: active(G88 - MARGIN_88) });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('use within the margin: the drop-in keeps 109G, and WARNs', () => {
    const home = box({ installed: '109G', sized: '88G', answer: active(G88 - MARGIN_88 + 1) });
    const r = render(home);
    expect(r.code, r.stderr).toBe(0);
    expect(memoryMax(r)).toBe('109G');
    expect(r.stderr).toContain('from 109G to 88G');
  });

  it('the margin is at least 1G: a new cap of 4G keeps 9G at 3G of use plus one byte, and moves at 3G', () => {
    const over = box({ installed: '9G', sized: '4G', answer: active(3 * GiB + 1) });
    expect(memoryMax(render(over))).toBe('9G');
    const at = box({ installed: '9G', sized: '4G', answer: active(3 * GiB) });
    expect(memoryMax(render(at))).toBe('4G');
  });

  const UNMEASURED: [string, string | null, RegExp][] = [
    ['the call fails', null, /systemctl --user show .* did not answer/],
    ['MemoryCurrent is [not set] while the slice is active', 'ActiveState=active\nMemoryCurrent=[not set]\n', /MemoryCurrent='\[not set\]' while the slice is active/],
    ['MemoryCurrent is not a number', 'ActiveState=active\nMemoryCurrent=lots\n', /MemoryCurrent='lots' while the slice is active/],
    ['no ActiveState line', 'MemoryCurrent=1024\n', /did not say whether the slice is active/],
  ];
  for (const [name, answer, cause] of UNMEASURED) {
    it(`unmeasured (${name}): the drop-in keeps 109G, and the WARN names the cause`, () => {
      const home = box({ installed: '109G', sized: '88G', answer });
      const r = render(home);
      expect(r.code, r.stderr).toBe(0);
      expect(memoryMax(r)).toBe('109G');
      expect(r.stderr).toContain('from 109G to 88G');
      expect(r.stderr).toMatch(cause);
      expect(r.stderr).toMatch(/later update/);
    });
  }

  it('idle (the slice is inactive): it counts as 0, so it moves', () => {
    const home = box({ installed: '109G', sized: '88G', answer: 'ActiveState=inactive\nMemoryCurrent=[not set]\n' });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(r.stderr).toBe('');
  });

  it('a lower pin in ccrc.env moves at once: pins are not guarded, and the use is never read', () => {
    const home = box({ installed: '109G', pins: ['CCRC_SESSION_SLICE_MEMORY_MAX=88G'], answer: active(100 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('88G');
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  it('no sized.env: the default renders as it always has, and the use is never read', () => {
    const home = box({ installed: '24G', answer: active(100 * GiB) });
    const r = render(home);
    expect(readFileSync(r.dest, 'utf8')).toBe(readFileSync(TEMPLATE, 'utf8'));
    expect(calls(home)).toEqual([]);
    expect(r.stderr).toBe('');
  });

  it('a higher or equal value moves without reading the use; equal is compared in bytes (90112M is 88G)', () => {
    const up = box({ installed: '24G', sized: '88G', answer: active(100 * GiB) });
    expect(memoryMax(render(up))).toBe('88G');
    expect(calls(up)).toEqual([]);
    const same = box({ installed: '90112M', sized: '88G', answer: active(100 * GiB) });
    expect(memoryMax(render(same))).toBe('88G');
    expect(calls(same)).toEqual([]);
  });

  it('a lower value spelled in another unit is compared in bytes: 89G installed, 90111M sized is lower', () => {
    const home = box({ installed: '89G', sized: '90111M', answer: active(100 * GiB) });
    expect(memoryMax(render(home))).toBe('89G');
    expect(calls(home)).toEqual([SHOW_ARGV]);
  });

  it('an installed percentage resolves against the machine\'s memory, as systemd resolves it: 100% is above 1G, and the use decides', () => {
    const home = box({ installed: '100%', sized: '1G', answer: active(2 * GiB) });
    const r = render(home);
    expect(memoryMax(r)).toBe('100%');
    expect(r.stderr).toContain(`uses ${2 * 1024}M`);
  });

  it('nothing installed yet: the sized value renders, and the use is never read', () => {
    const home = box({ sized: '88G', answer: active(100 * GiB) });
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
  /** `_inst_sizing` from a fixed driver on a box whose sized.env holds `old`, the op measuring the large box. */
  function instSizing(old: string): { code: number; stdout: string; stderr: string } {
    const home = mkTmp('slice-step-down-sizing-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'sized.env'), old);
    const driver = join(home, 'driver.sh');
    writeFileSync(driver, '. "$1" || exit 97\nINST_ROLE=both INST_FRESH=0\n_inst_sizing\n');
    const r = spawnSync('bash', [driver, CCRC], {
      encoding: 'utf8', cwd: home,
      env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C', CCRC_NODE: fakeMachineNode(home) },
    });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  }

  it('with a move: one install line per moved key, from and to', () => {
    const r = instSizing('CCRC_SESSION_SLICE_MEMORY_MAX=109G\n');
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/^install: sizing: rewritten /m);
    expect(r.stdout).toContain('install: sizing: CCRC_SESSION_SLICE_MEMORY_MAX: from 109G to 88G\n');
    expect(r.stdout).toContain('install: sizing: CCRC_TEST_SLICE_MEMORY_MAX: from none to 21G\n');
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
    expect(r.stderr).toMatch(/WARN: CCRC_SESSION_SLICE_MEMORY_MAX .*from 109G to 88G.*later update/);
  }, scaled(120_000));
});
