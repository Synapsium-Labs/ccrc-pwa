// server/test/ccd-launch-credential.test.ts
//
// Kit W4 PR B, Task 8 (plan 2026-12-02-kit-w4-gateway.md, open choices 1 to 3): ccd mints one launch credential per LIVE kit
// launch (`_kit_cred_mint`, a step of `_kit_spawn_compose` and of `ccd kit-run`): its value in `$REG/kit/cred/<id>` (directory
// 0700, file 0600), its sha256 in `$REG/<id>.launchcred` (`v=1 digest=<64 hex> at=<epoch>`) for a fleet launch, and in
// `$REG/kit/run/<hid>.launchcred` with the route's `entries=` for a hand run, whose pair goes when the launcher ends. A shadow
// launch, a launch with no kit and a refused launch write neither; a failed write refuses `launch-credential-unwritten`.
// Fixture HOMEs only (`makeCcdHarness`); the spawn substrate is `ccd-kit-live.test.ts`'s (tmux stubbed, the launch line
// captured), the hand run's is `ccd-kit-run.test.ts`'s (a launcher stub). No value or digest is ever printed: each is compared
// as a boolean. R7: no lane config directory is written, which the tree hash measures.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;
const LAUNCH_SETTINGS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/kit-ccrc.json'), 'utf8')) as { settings: object }).settings;
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const PKG_B: KitEntry = { name: 'pkg-b', version: '2.0.0', builtin: false };
const routeOf = (mode: 'live' | 'shadow', role: string, entries: KitEntry[]): string =>
  encodeKitRoute({ mode, role: role as never, digest: kitDigestOf(entries), entries })!;
const LIVE = routeOf('live', 'reviewer', [CCRC, PKG_A]);
const SHADOW = routeOf('shadow', 'reviewer', [CCRC, PKG_A]);
const PLAIN = routeOf('live', 'plain', [CCRC, PKG_A]);
const PLAIN_LIST = PLAIN.split(':')[4]!;

const VALUE_RE = /^[A-Za-z0-9_-]{43}$/;
const FLEET_RECORD_RE = /^v=1 digest=([0-9a-f]{64}) at=([0-9]{1,12})$/;
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
const hashTree = (roots: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isSymbolicLink()) out[p] = `link:${fs.readlinkSync(p)}`;
      else out[p] = sha(fs.readFileSync(p));
    }
  };
  roots.forEach(walk);
  return out;
};

let h: CcdHarness;
let lanesBefore: Record<string, string>;
const dir = (...p: string[]): string => path.join(h.home, ...p);
const reg = (f: string): string => dir('.cc-sessions', f);
const lanes = (): Record<string, string> => hashTree(['.claude', '.claude-a', '.claude-b'].map((d) => dir(d)));
const credDir = (): string => reg('kit/cred');
const credFile = (id = ID): string => path.join(credDir(), id);
const recordFile = (): string => reg(`${ID}.launchcred`);
const swapLog = (): string => (fs.existsSync(reg('swap.log')) ? fs.readFileSync(reg('swap.log'), 'utf8') : '');
const pin = (): string => fs.readFileSync(reg(`${ID}.kitpin`), 'utf8').trim();

beforeEach(() => {
  h = makeCcdHarness('ccrc-ccd-launch-credential-');
  // The lanes' config directories, the staged ccrc package and the store packages: the fixture both arms share.
  for (const [w, lane] of [['claude-a', 'lane-a'], ['claude-b', 'lane-b']] as const) {
    fs.mkdirSync(dir(`.${w}`), { recursive: true });
    fs.writeFileSync(dir(`.${w}`, 'settings.json'), JSON.stringify({ env: { LANE: lane }, theme: 'dark' }));
  }
  const pkg = dir('.cc-sessions', 'kit', 'ccrc');
  fs.mkdirSync(path.join(pkg, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(pkg, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
  fs.mkdirSync(dir('.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  lanesBefore = lanes();
});
// R7, for every case: no lane config directory was written by anything ccd did.
afterEach(() => {
  try { expect(lanes(), 'no home is written (R7)').toStrictEqual(lanesBefore); } finally { h.cleanup(); }
});

// ─── The fleet launch ───────────────────────────────────────────────────────────────────────────────────────────────

const stage = (route: string | null = LIVE): void => {
  h.sh(`_reg_set ${ID} wrapper claude-a
        _reg_set ${ID} workdir '${h.home}'
        _reg_set ${ID} uuid ${UUID}`);
  fs.writeFileSync(reg('account-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(account-sentinel:*)'] } }));
  fs.writeFileSync(reg('child-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(child-sentinel:*)'] } }));
  if (route !== null) h.sh(`_reg_set ${ID} kit '${route}'`);
};
/** One `_spawn_start`, tmux stubbed; the panes it started. `pre` runs after ccd is sourced. */
const spawnOnce = (pre = ''): string[] => {
  h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-up"');
  spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
    env: ghContainedEnv(h.home, { ...h.env(), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${pre} _spawn_start ${ID} new` }, { systemd: true, tmux: true, net: true }),
    cwd: h.home, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL',
  });
  return h.calls().filter((c) => c.startsWith('tmux new-session'));
};
const refusals = (): string[] => swapLog().split('\n').filter((l) => l.includes(`kit-live-refused ${ID}:`)).map((l) => l.replace(/^\S+ \S+ /, ''));
/** The pair as it stands: the record's digest matches the value file's sha256, both of their shape. Booleans only. */
const pairHolds = (): { digest: string } => {
  const value = fs.readFileSync(credFile());
  expect(VALUE_RE.test(value.toString('utf8')), 'the value is 43 characters of base64url').toBe(true);
  const m = FLEET_RECORD_RE.exec(fs.readFileSync(recordFile(), 'utf8'));
  expect(m !== null, 'the record line is `v=1 digest=<64 hex> at=<epoch>`, nothing else').toBe(true);
  expect(m![1] === sha(value), 'the record names the sha256 of the value file\'s bytes').toBe(true);
  expect(Math.abs(Number(m![2]) - Date.now() / 1000) < 600, 'at is now, in epoch seconds').toBe(true);
  return { digest: m![1]! };
};
const noPair = (why: string): void => {
  expect(fs.existsSync(credFile()), `${why}: no value file`).toBe(false);
  expect(fs.existsSync(recordFile()), `${why}: no record`).toBe(false);
};

describe('a live fleet launch mints a launch credential', () => {
  it('a first live launch writes the value (0600, directory 0700) and its digest record, then starts the pane', () => {
    stage();
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    pairHolds();
    expect(fs.statSync(credDir()).mode & 0o777).toBe(0o700);
    expect(fs.statSync(credFile()).mode & 0o777).toBe(0o600);
    expect(pin()).toMatch(/ record=ok$/);
    expect(fs.readdirSync(credDir()), 'no temp file is left beside it').toEqual([ID]);
    for (const f of [swapLog(), pin()]) expect(f.includes(fs.readFileSync(credFile(), 'utf8')), 'the value is in no journal or pin').toBe(false);
  });

  it('the directory is 0700 even when it stood wider before', () => {
    stage();
    fs.mkdirSync(credDir(), { recursive: true, mode: 0o755 });
    fs.chmodSync(credDir(), 0o755);
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    expect(fs.statSync(credDir()).mode & 0o777).toBe(0o700);
  });

  it('a relaunch (a later spawn of the live pin) replaces both whole: the old digest is gone', () => {
    stage();
    spawnOnce();
    const first = pairHolds();
    const firstValue = fs.readFileSync(credFile());
    fs.writeFileSync(reg(`${ID}.started`), '');
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    const second = pairHolds();
    expect(second.digest === first.digest, 'a new digest').toBe(false);
    expect(fs.readFileSync(credFile()).equals(firstValue), 'a new value').toBe(false);
    expect(fs.readFileSync(recordFile(), 'utf8').includes(first.digest), 'the old digest is nowhere in the record').toBe(false);
    // a swap to lane-b goes through the same spawn, and mints again
    h.sh(`_reg_set ${ID} wrapper claude-b`);
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    expect(pairHolds().digest === second.digest).toBe(false);
  });

  it('a value file that cannot be written refuses the first launch launch-credential-unwritten: no pane, no pair, the pin records the word', () => {
    stage();
    fs.mkdirSync(reg('kit'), { recursive: true });
    fs.writeFileSync(credDir(), 'in the way');
    expect(spawnOnce()).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: launch-credential-unwritten`]);
    expect(fs.existsSync(recordFile())).toBe(false);
    expect(pin()).toMatch(/ record=launch-credential-unwritten$/);
    // a fact of the box at that moment, not of the pin (a lane word): the next spawn mints again and launches
    fs.rmSync(credDir());
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    pairHolds();
  });

  it('a record that cannot be written refuses a later spawn, and leaves no pair standing (the old one included)', () => {
    stage();
    spawnOnce();
    pairHolds();
    fs.writeFileSync(reg(`${ID}.started`), '');
    fs.rmSync(recordFile());
    fs.mkdirSync(recordFile());   // a directory where the record goes: the rename cannot land
    fs.writeFileSync(path.join(recordFile(), 'x'), '');
    expect(spawnOnce()).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: launch-credential-unwritten`]);
    expect(fs.existsSync(credFile()), 'the fresh value is taken back').toBe(false);
    expect(fs.readdirSync(credDir()), 'no temp file is left').toEqual([]);
  });

  it('a value file that cannot be written at a later spawn takes the old record away too (fail closed)', () => {
    stage();
    spawnOnce();
    pairHolds();
    fs.writeFileSync(reg(`${ID}.started`), '');
    fs.rmSync(credDir(), { recursive: true });
    fs.writeFileSync(credDir(), 'in the way');
    expect(spawnOnce()).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: launch-credential-unwritten`]);
    expect(fs.existsSync(recordFile()), 'the old record does not outlive a refused relaunch').toBe(false);
    expect(pin()).toMatch(/ record=ok$/);
  });

  it('a pin that cannot be written after the mint takes the fresh pair back (kit-pin-unreadable, no pane)', () => {
    stage();
    const pre = `eval "$(declare -f _reg_set | sed '1s/_reg_set/_reg_set_real/')"
      _reg_set() { [[ "$2" != kitpin ]] || return 1; _reg_set_real "$@"; };`;
    expect(spawnOnce(pre)).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: kit-pin-unreadable`]);
    noPair('a refused first launch');
  });

  it('_reg_purge removes the value and the record with the row', () => {
    stage();
    spawnOnce();
    pairHolds();
    h.sh(`_reg_purge ${ID}`);
    noPair('after the purge');
    expect(fs.existsSync(credDir()), 'the directory stays').toBe(true);
  });

  it.each([
    ['a shadow route', SHADOW],
    ['no kit at all', null],
  ] as const)('%s launches and writes no credential and no record', (_w, route) => {
    stage(route);
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    noPair('a launch that composes no kit');
    expect(fs.existsSync(credDir()), 'not even the directory').toBe(false);
    fs.writeFileSync(reg(`${ID}.started`), '');
    expect(spawnOnce(), swapLog()).toHaveLength(1);
    noPair('a later spawn');
  });

  it('a refused live launch (a package not in the store) writes no credential, first launch and later spawn alike', () => {
    stage(routeOf('live', 'reviewer', [CCRC, PKG_A, PKG_B]));
    expect(spawnOnce()).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: package-absent:pkg-b`]);
    noPair('a refused first launch');
    expect(spawnOnce()).toEqual([]);
    noPair('a refused later spawn');
  });

  it('a relaunch refused before the mint (a package gone from the store) leaves the last launch\'s pair standing nowhere', () => {
    stage();
    spawnOnce();
    pairHolds();
    fs.writeFileSync(reg(`${ID}.started`), '');
    fs.rmSync(dir('.ccrc', 'kit', 'pkg-a'), { recursive: true });
    expect(spawnOnce()).toEqual([]);
    expect(refusals()).toEqual([`kit-live-refused ${ID}: package-absent:pkg-a`]);
    noPair('the last launch\'s credential ends with a refused relaunch');
  });
});

// ─── The hand run ───────────────────────────────────────────────────────────────────────────────────────────────────

const runDir = (): string => reg('kit/run');
const WORK = (): string => dir('projects', 'project-a');
/** The launcher stub: what it saw while it ran (its launch id, whether the pair stood, its record, its stdin, its group), then `tail`. */
const launcher = (tail = 'exit 0'): void => {
  fs.writeFileSync(dir('.local', 'bin', 'claude-a'), `#!/bin/bash
printf '%s' "\${CCRC_LAUNCH_ID-}" > "$HOME/seen-id"
if [ -f "$HOME/.cc-sessions/kit/cred/\${CCRC_LAUNCH_ID-x}" ]; then echo present; else echo absent; fi > "$HOME/seen-value"
cat "$HOME/.cc-sessions/kit/run/\${CCRC_LAUNCH_ID-x}.launchcred" > "$HOME/seen-record" 2>/dev/null
grep '^SigIgn' /proc/self/status > "$HOME/seen-sigign" 2>/dev/null
read -r own < /proc/self/stat; read -r parent < /proc/$PPID/stat
own=\${own##*) }; parent=\${parent##*) }; set -- $own; o=$3; set -- $parent; echo "$o $3" > "$HOME/seen-pgid"
cat > "$HOME/seen-stdin"
${tail}
`, { mode: 0o755 });
};
/** The three ways bash may run kit-run's wait loop: its default mode, `bash --posix`, and POSIXLY_CORRECT in the environment
 *  (review 4683 B2: POSIX mode forgets a status once a `wait` gave it out). */
interface BashMode { name: string; flags: string[]; env: Record<string, string> }
const MODES: BashMode[] = [
  { name: 'default', flags: [], env: {} },
  { name: '--posix', flags: ['--posix'], env: {} },
  { name: 'POSIXLY_CORRECT', flags: [], env: { POSIXLY_CORRECT: '1' } },
];
const DEFAULT_MODE = MODES[0]!;
const KIT_RUN_ARGS = (m: BashMode = DEFAULT_MODE): string[] => [...m.flags, CCD, 'kit-run', '--kit', PLAIN, '--wrapper', 'claude-a', '--workdir', WORK()];
const kitRunEnv = (m: BashMode = DEFAULT_MODE): NodeJS.ProcessEnv => ({ ...ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true }), ...m.env });
const kitRun = (input = '', extraEnv: Record<string, string> = {}, m: BashMode = DEFAULT_MODE): { code: number; stderr: string } => {
  const r = spawnSyncGroup('bash', KIT_RUN_ARGS(m), {
    env: { ...kitRunEnv(m), ...extraEnv }, cwd: h.home, encoding: 'utf8', timeout: 60_000, input,
  });
  return { code: r.status ?? -1, stderr: r.stderr ?? '' };
};
const seen = (f: string): string => fs.readFileSync(dir(`seen-${f}`), 'utf8');
const handPairs = (): string[] => [
  ...(fs.existsSync(credDir()) ? fs.readdirSync(credDir()) : []),
  ...(fs.existsSync(runDir()) ? fs.readdirSync(runDir()).filter((f) => f.endsWith('.launchcred')) : []),
];

describe('a hand run (ccd kit-run) mints its own credential, and it ends with the run', () => {
  beforeEach(() => { fs.mkdirSync(WORK(), { recursive: true }); });

  it('the launcher sees CCRC_LAUNCH_ID, its value file and its record with entries=; both go when it exits', () => {
    launcher();
    const r = kitRun();
    expect(r.code, r.stderr).toBe(0);
    const hid = seen('id');
    expect(hid).toMatch(/^hand-[0-9a-f]{12}$/);
    expect(seen('value').trim()).toBe('present');
    const rec = /^v=1 digest=([0-9a-f]{64}) at=([0-9]{1,12}) entries=(\S+)$/.exec(seen('record'));
    expect(rec !== null, 'the hand record line, with the route\'s entries').toBe(true);
    expect(rec![3]).toBe(PLAIN_LIST);
    expect(handPairs(), 'the exit trap removed the value and the record').toEqual([]);
    expect(fs.existsSync(path.join(runDir(), `${hid}.settings.json`)), 'the settings file stays (the sweep\'s)').toBe(true);
  });

  it('the record\'s digest is the sha256 of the value the launcher could read', () => {
    launcher(`cp "$HOME/.cc-sessions/kit/cred/$CCRC_LAUNCH_ID" "$HOME/seen-copy"`);
    expect(kitRun().code).toBe(0);
    const value = fs.readFileSync(dir('seen-copy'));
    expect(VALUE_RE.test(value.toString('utf8'))).toBe(true);
    expect(/digest=([0-9a-f]{64})/.exec(seen('record'))![1] === sha(value), 'digest matches').toBe(true);
  });

  it.each(MODES)('the launcher\'s exit status is kit-run\'s own (7 gives 7, 127 gives 127), and the pair still goes ($name)', (m) => {
    launcher('exit 7');
    expect(kitRun('', {}, m).code).toBe(7);
    expect(handPairs()).toEqual([]);
    launcher('exit 127');
    expect(kitRun('', {}, m).code).toBe(127);
    expect(handPairs()).toEqual([]);
  });

  it('a launcher that dies by SIGKILL: the exit trap still removes the pair (status 137)', () => {
    launcher('kill -KILL $$');
    expect(kitRun().code).toBe(137);
    expect(seen('value').trim()).toBe('present');
    expect(handPairs()).toEqual([]);
  });

  it.skipIf(process.platform !== 'linux')('the launcher stays in kit-run\'s process group, reads the person\'s stdin, and does not ignore SIGINT', () => {
    launcher();
    expect(kitRun('typed by the person\n').code).toBe(0);
    const [own, parent] = seen('pgid').trim().split(' ');
    expect(own, 'never moved to a group of its own').toBe(parent);
    expect(seen('stdin'), 'its stdin is kit-run\'s, never /dev/null').toBe('typed by the person\n');
    const mask = BigInt(`0x${seen('sigign').trim().split(/\s+/)[1]}`);
    expect(mask & 0b110n, 'SIGINT and SIGQUIT are not ignored, as an exec would leave them').toBe(0n);
  });

  it.each(MODES)('a SIGTERM sent to the kit-run process alone reaches the launcher; the status is the launcher\'s; the pair goes ($name)', async (m) => {
    launcher(`trap 'echo term > "$HOME/got-term"; exit 0' TERM
echo $PPID > "$HOME/kit-run-pid"
while :; do sleep 0.1; done`);
    const child = spawn('bash', KIT_RUN_ARGS(m), {
      env: { ...ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true }), ...m.env }, cwd: h.home, stdio: ['ignore', 'ignore', 'pipe'], detached: true,
    });
    const done = new Promise<number | null>((res) => child.on('exit', (code) => res(code)));
    try {
      const pidFile = dir('kit-run-pid');
      for (let i = 0; i < 600 && !fs.existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
      expect(Number(fs.readFileSync(pidFile, 'utf8').trim()), 'the launcher\'s parent is kit-run itself').toBe(child.pid);
      process.kill(child.pid!, 'SIGTERM');   // the process alone, never its group
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      expect(code).toBe(0);
      expect(fs.existsSync(dir('got-term')), 'the launcher saw the SIGTERM').toBe(true);
      expect(handPairs()).toEqual([]);
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 40_000);

  /** Starts kit-run in a process group of its own (as a terminal's foreground job), waits until the launcher has written
   *  kit-run's pid, and hands back the child and its exit. */
  const startKitRun = async (m: BashMode = DEFAULT_MODE): Promise<{ child: ReturnType<typeof spawn>; done: Promise<number | null> }> => {
    const child = spawn('bash', KIT_RUN_ARGS(m), {
      env: { ...ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true }), ...m.env }, cwd: h.home, stdio: ['ignore', 'ignore', 'pipe'], detached: true,
    });
    const done = new Promise<number | null>((res) => child.on('exit', (code) => res(code)));
    const pidFile = dir('kit-run-pid');
    for (let i = 0; i < 600 && !fs.existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
    expect(Number(fs.readFileSync(pidFile, 'utf8').trim()), 'the launcher\'s parent is kit-run itself').toBe(child.pid);
    return { child, done };
  };
  const waitFor = async (f: string): Promise<boolean> => {
    for (let i = 0; i < 400 && !fs.existsSync(f); i++) await new Promise((r) => setTimeout(r, 50));
    return fs.existsSync(f);
  };

  it.each(MODES)('review 4677 F1: a Ctrl-C (SIGINT to the whole foreground group) leaves kit-run and the launcher running, and the pair standing ($name)', async (m) => {
    launcher(`trap 'echo int > "$HOME/got-int"' INT
echo $PPID > "$HOME/kit-run-pid"
while [ ! -e "$HOME/release" ]; do sleep 0.1; done
exit 5`);
    const { child, done } = await startKitRun(m);
    try {
      process.kill(-child.pid!, 'SIGINT');   // the group, as the terminal sends it
      expect(await waitFor(dir('got-int')), 'the launcher saw the SIGINT').toBe(true);
      await new Promise((r) => setTimeout(r, 300));
      expect(child.exitCode, 'kit-run is still running after the SIGINT').toBeNull();
      expect(child.signalCode, 'kit-run was not ended by a signal either (review 4683 A2)').toBeNull();
      expect(() => process.kill(child.pid!, 0), 'kit-run\'s process still exists').not.toThrow();
      expect(handPairs().length, 'the value and the record still stand while the launcher runs').toBe(2);
      fs.writeFileSync(dir('release'), '');
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      expect(code, 'the status is the launcher\'s own').toBe(5);
      expect(handPairs(), 'the pair goes when the launcher ends').toEqual([]);
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 40_000);

  it.each(MODES)('review 4677 F4: a launcher that exits 0 at once on the forwarded SIGTERM gives kit-run status 0, never 143 ($name)', async (m) => {
    launcher(`trap 'exit 0' TERM
echo $PPID > "$HOME/kit-run-pid"
while :; do :; done`);
    const { child, done } = await startKitRun(m);
    try {
      process.kill(child.pid!, 'SIGTERM');   // kit-run alone; it forwards the signal
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      expect(code).toBe(0);
      expect(handPairs()).toEqual([]);
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 40_000);

  it('review 4683 B2: under POSIX mode (POSIXLY_CORRECT set) the status is still the launcher\'s own (7), never 127', () => {
    launcher('exit 7');
    const r = kitRun('', { POSIXLY_CORRECT: '1' });
    expect(r.code, r.stderr).toBe(7);
    expect(r.stderr, 'no "not a child" line from a second wait').not.toMatch(/not a child/);
    expect(handPairs()).toEqual([]);
  });

  it.each(MODES)('review 4683: a SIGHUP sent to kit-run alone reaches the launcher; the pair stands while it lives; the status is its own ($name)', async (m) => {
    launcher(`trap 'echo hup > "$HOME/got-hup"' HUP
echo $PPID > "$HOME/kit-run-pid"
while [ ! -e "$HOME/release" ]; do sleep 0.1; done
exit 6`);
    const { child, done } = await startKitRun(m);
    try {
      process.kill(child.pid!, 'SIGHUP');   // the process alone, never its group
      expect(await waitFor(dir('got-hup')), 'the launcher saw the SIGHUP').toBe(true);
      await new Promise((r) => setTimeout(r, 300));
      expect(child.exitCode, 'kit-run is still running after the SIGHUP').toBeNull();
      expect(child.signalCode, 'kit-run was not ended by the SIGHUP').toBeNull();
      expect(() => process.kill(child.pid!, 0), 'kit-run\'s process still exists (review 4690 W3)').not.toThrow();
      expect(handPairs().length, 'the value and the record still stand while the launcher runs').toBe(2);
      fs.writeFileSync(dir('release'), '');
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      expect(code, 'the status is the launcher\'s own').toBe(6);
      expect(handPairs(), 'the pair goes when the launcher ends').toEqual([]);
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 40_000);

  it.each(MODES)('review 4690 A2: a launcher that exits 127 after an earlier forwarded SIGTERM gives 127, never the signal\'s 143 ($name)', async (m) => {
    launcher(`trap 'echo term > "$HOME/got-term"' TERM
echo $PPID > "$HOME/kit-run-pid"
while [ ! -e "$HOME/release" ]; do sleep 0.1; done
exit 127`);
    const { child, done } = await startKitRun(m);
    try {
      process.kill(child.pid!, 'SIGTERM');   // kit-run alone; it forwards the signal, which the launcher survives
      expect(await waitFor(dir('got-term')), 'the launcher saw the SIGTERM').toBe(true);
      fs.writeFileSync(dir('release'), '');
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      expect(code, 'the status is the launcher\'s own 127').toBe(127);
      expect(handPairs()).toEqual([]);
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 40_000);

  // Review 4690 A1: two trapped signals that come together. A trapped signal that arrives just after a `wait` returned leaves
  // bash's wait-interrupt flag set, and the NEXT `wait` returns 128+n at once while the launcher still runs; a loop that took
  // that as the launcher's status ended kit-run early, its pair removed under a live launcher. Each run here sends kit-run
  // alone two signals back to back (two `process.kill` calls) while a launcher that ignores both sleeps a second and exits 4.
  // The window is a few tens of microseconds wide and moves with the box: measured on bash 5.3.9 against the loop before the
  // fix, two calls with no gap at all met it in 0 to 1 run of 25, a busy-wait of 10 to 30 µs between them in 2 to 19 of 25 on
  // one box, and 30 to 50 µs on another. So the runs cycle through gaps of 0, 15, 30, 50 and 75 µs. Every run must find
  // kit-run alive with its pair standing just after the signals, then exit 4 with the pair gone.
  const TWO_SIGNAL_RUNS = 25;
  const TWO_SIGNAL_GAPS_US = [0, 15, 30, 50, 75];
  const TWO_SIGNAL_BATCH = TWO_SIGNAL_GAPS_US.length;
  const twoSignalsOnce = async (m: BashMode, s1: NodeJS.Signals, s2: NodeJS.Signals, gapUs: number): Promise<string> => {
    const child = spawn('bash', KIT_RUN_ARGS(m), {
      env: { ...ghContainedEnv(h.home, h.env(), { systemd: true, tmux: true, net: true }), ...m.env }, cwd: h.home, stdio: ['ignore', 'ignore', 'ignore'], detached: true,
    });
    const done = new Promise<number | null>((res) => child.on('exit', (code) => res(code)));
    try {
      // The launcher names its run by kit-run's pid (its parent), so runs in one fixture HOME never read each other's file.
      const idFile = dir('pids', String(child.pid));
      for (let i = 0; i < 1500 && !fs.existsSync(idFile); i++) await new Promise((r) => setTimeout(r, 20));
      if (!fs.existsSync(idFile)) return 'the launcher never started';
      const hid = fs.readFileSync(idFile, 'utf8').trim();
      const pairOf = (): number => [credFile(hid), path.join(runDir(), `${hid}.launchcred`)].filter((f) => fs.existsSync(f)).length;
      process.kill(child.pid!, s1);
      const t0 = process.hrtime.bigint();
      while (process.hrtime.bigint() - t0 < BigInt(gapUs * 1000)) { /* the gap, as a busy-wait: a timer is far coarser */ }
      process.kill(child.pid!, s2);
      await new Promise((r) => setTimeout(r, 150));
      const alive = child.exitCode === null && child.signalCode === null;
      const standing = pairOf();
      const code = await Promise.race([done, new Promise<'hung'>((r) => setTimeout(() => r('hung'), 20_000))]);
      return `gap=${gapUs}us alive=${alive} pair=${standing} code=${code} after=${pairOf()}`;
    } finally { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  };
  const TWO_SIGNAL_CASES = MODES.flatMap((m) => ([['SIGTERM', 'SIGHUP'], ['SIGTERM', 'SIGTERM']] as const).map(([s1, s2]) => ({ m, s1, s2, name: `${s1} then ${s2}, ${m.name}` })));
  it.each(TWO_SIGNAL_CASES)(`review 4690 A1: two signals back to back to kit-run alone, ${TWO_SIGNAL_RUNS} runs: the status is the launcher's own 4 and the pair stands until it ends ($name)`, async ({ m, s1, s2 }) => {
    launcher(`trap '' TERM HUP
mkdir -p "$HOME/pids"; printf '%s' "$CCRC_LAUNCH_ID" > "$HOME/pids/$PPID.tmp"; mv "$HOME/pids/$PPID.tmp" "$HOME/pids/$PPID"
sleep 1
exit 4`);
    const results: string[] = [];
    for (let i = 0; i < TWO_SIGNAL_RUNS; i += TWO_SIGNAL_BATCH) {
      results.push(...await Promise.all(TWO_SIGNAL_GAPS_US.slice(0, TWO_SIGNAL_RUNS - i).map((g) => twoSignalsOnce(m, s1, s2, g))));
    }
    const want = 'alive=true pair=2 code=4 after=0';
    expect(results.length).toBe(TWO_SIGNAL_RUNS);
    expect(results.filter((r) => !r.endsWith(` ${want}`)), `of ${TWO_SIGNAL_RUNS} runs, these were not "${want}"`).toEqual([]);
  }, 180_000);

  it('_kit_run_bash_ok answers 0 for bash 5.2 or later and 1 below (kit-run\'s `wait -p` floor)', () => {
    // 5.1 refuses: its `wait -p VAR pid` never sets VAR, so the loop would never end (review 4816 F1). Both sides of the
    // boundary are pinned, so moving the floor back to 5.1 (or up past 5.2) reds this case.
    const rc = (maj: number, min: number): string => h.sh(`_kit_run_bash_ok ${maj} ${min}; printf %s $?`);
    expect([[4, 4], [5, 0], [5, 1]].map(([a, b]) => rc(a!, b!)), 'below 5.2').toEqual(['1', '1', '1']);
    expect([[5, 2], [5, 3], [6, 0]].map(([a, b]) => rc(a!, b!)), '5.2 or later').toEqual(['0', '0', '0']);
  });

  it('below the floor kit-run refuses kit-run-bash-too-old before it writes anything (the real verb, its version check stubbed to fail)', () => {
    // BASH_VERSINFO is read-only, so the honest stand-in for an old bash is the real cmd_kit_run, sourced, with only its
    // version check answering 1. A sweepable old record planted beforehand must survive: the refusal comes before the sweep.
    launcher();
    fs.mkdirSync(runDir(), { recursive: true });
    const old = path.join(runDir(), 'hand-000000000001.launchcred');
    fs.writeFileSync(old, 'x');
    const t = new Date(Date.now() - 30 * 86_400_000);
    fs.utimesSync(old, t, t);
    const before = fs.readdirSync(runDir());
    const args = KIT_RUN_ARGS().slice(2).map((a) => `'${a}'`).join(' ');
    const r = spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
      env: ghContainedEnv(h.home, { ...h.env(), A_SRC: CCD, A_SNIP: `_kit_run_bash_ok() { return 1; }; cmd_kit_run ${args}` }, { systemd: true, tmux: true, net: true }),
      cwd: h.home, encoding: 'utf8', timeout: 60_000,
    });
    expect(r.status, r.stderr).not.toBe(0);
    expect(r.stderr).toContain('kit-run-bash-too-old');
    expect(r.stderr).toMatch(/run it under bash 5\.2 or later/);
    expect(fs.readdirSync(runDir()), 'nothing written or swept under kit/run').toEqual(before);
    expect(fs.existsSync(credDir()), 'no kit/cred').toBe(false);
    expect(fs.existsSync(dir('seen-id')), 'no launcher ran').toBe(false);
  });

  it('a refused hand run (a package not in the store) writes no credential', () => {
    launcher();
    fs.rmSync(dir('.ccrc', 'kit', 'pkg-a'), { recursive: true });
    const r = kitRun();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('package-absent:pkg-a');
    expect(handPairs()).toEqual([]);
    expect(fs.existsSync(dir('seen-id'))).toBe(false);
  });

  it('a value that cannot be written refuses launch-credential-unwritten and launches nothing', () => {
    launcher();
    fs.writeFileSync(credDir(), 'in the way');
    const r = kitRun();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('launch-credential-unwritten');
    expect(fs.existsSync(dir('seen-id'))).toBe(false);
    expect(fs.existsSync(runDir()) ? fs.readdirSync(runDir()).filter((f) => f.endsWith('.launchcred')) : []).toEqual([]);
  });

  it('the sweep takes a killed run\'s value and record older than 7 days, and keeps a younger one, a link and another name', () => {
    launcher();
    fs.mkdirSync(runDir(), { recursive: true });
    fs.mkdirSync(credDir(), { recursive: true });
    const at = (f: string, days: number): string => {
      fs.writeFileSync(f, 'x');
      const t = new Date(Date.now() - days * 86_400_000);
      fs.utimesSync(f, t, t);
      return f;
    };
    const oldRec = at(path.join(runDir(), 'hand-000000000001.launchcred'), 8);
    const oldVal = at(path.join(credDir(), 'hand-000000000001'), 8);
    const youngRec = at(path.join(runDir(), 'hand-000000000002.launchcred'), 3);
    const youngVal = at(path.join(credDir(), 'hand-000000000002'), 3);
    const rowVal = at(path.join(credDir(), ID), 30);
    const other = at(path.join(credDir(), 'hand-x'), 30);
    const target = at(dir('target'), 30);
    const link = path.join(credDir(), 'hand-000000000003');
    fs.symlinkSync(target, link);
    const t = new Date(Date.now() - 30 * 86_400_000);
    fs.lutimesSync(link, t, t);
    expect(kitRun().code).toBe(0);
    for (const gone of [oldRec, oldVal]) expect(fs.existsSync(gone), gone).toBe(false);
    for (const kept of [youngRec, youngVal, rowVal, other, target]) expect(fs.existsSync(kept), kept).toBe(true);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  });

  it('the sweep follows no link standing at $REG/kit/cred', () => {
    launcher('exit 0');
    const elsewhere = dir('elsewhere');
    fs.mkdirSync(elsewhere);
    const f = path.join(elsewhere, 'hand-000000000001');
    fs.writeFileSync(f, 'x');
    const t = new Date(Date.now() - 30 * 86_400_000);
    fs.utimesSync(f, t, t);
    fs.mkdirSync(reg('kit'), { recursive: true });
    fs.symlinkSync(elsewhere, credDir());
    kitRun();
    expect(fs.existsSync(f), 'a file behind a linked directory is not swept').toBe(true);
  });
});
