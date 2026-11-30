// server/test/kit-live-argv-scenario.test.ts
//
// Kit W2 PR B, Task 7 (plan 2026-11-30-kit-w2-live-arm): the end-to-end rig scenario `kit-w2-live-arm` launches Claude Code with
// ccd's OWN composed live argv, not a copy of it. This test holds that. It runs ccd's live spawn in a fixture HOME exactly as
// `ccd-kit-live.test.ts` does (a reviewer with a live pin, the ccrc package and the store package pkg-a staged, a lane with an env
// block, the workdir under HOME), takes the claude argv ccd composed and the settings FILE it wrote, maps the fixture's paths to
// the rig's placeholders, and asserts that
//   (a) the flags equal the scenario's `launch.args` flag for flag, less the flags the rig itself adds (the permission bypass and
//       `--debug-file`, which the scenario's launch.args carry too, named below) and the flags that are the session's own
//       (`--session-id`/`--resume`, which the rig types itself), and
//   (b) the keys of the settings file ccd wrote equal the keys of the settings file the scenario plants for `--settings`, down to
//       the hook events and the env names. The env VALUES are not compared and not written here: a lane's values are secrets on
//       the fleet, so the scenario carries a canary of its own.
// A ccd change that alters the live flags or the settings it merges turns this test red, and the scenario with it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

const SCENARIO = path.resolve(__dirname, 'delegation-rig/scenarios-overlord/kit-w2-live-arm.json');
const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
/** The one lane env name the rig allows (a name the probe hook reads by sha256; the rig refuses ANTHROPIC_* names). */
const LANE_ENV_NAME = 'CCRC_KIT_W0_LANE_ENV';
const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;
/** The box's default effort (`SPAWN_EFFORT`, D-8149) rides every spawn's argv as `--effort high`. It is not the kit's: the live arm
 *  composes `--settings`, `--setting-sources` and `--plugin-dir` only, and the rig's flag list carries no `--effort`, so this fixture
 *  box sets no default effort ("" disables it) and the line holds the kit's flags alone. */
const NO_BOX_EFFORT = 'SPAWN_EFFORT="";';
/** The ccrc package's launch settings as the install spine stages them (the definition's `settings`). */
const LAUNCH_SETTINGS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/kit-ccrc.json'), 'utf8')) as { settings: object }).settings;
/** The flags the RIG adds to every launch it makes (the scenario's launch.args carries them too, first), so ccd's composition does not. */
const RIG_OWN_FLAGS = ['--dangerously-skip-permissions', '--debug-file'];
/** The flags that are the session's own, which the rig's relaunch and first launch type for themselves. */
const SESSION_FLAGS = ['--session-id', '--resume'];

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const LIVE = encodeKitRoute({ mode: 'live', role: 'reviewer', digest: kitDigestOf([CCRC, PKG_A]), entries: [CCRC, PKG_A] })!;

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-kit-argv-'); });
afterEach(() => { h.cleanup(); });

const scenario = (): { launch: { args: string[]; settings: { env: Record<string, string> }; files: { in: string; path: string; text: string }[] } } =>
  JSON.parse(fs.readFileSync(SCENARIO, 'utf8'));

/** One live first launch in the fixture home: a reviewer on lane-a with a live pin, the ccrc package and pkg-a staged, a workdir under HOME. */
function liveLaunch(): { line: string; settings: Record<string, any> } {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const home = h.home;
  h.sh(`_reg_set ${ID} wrapper claude-a
        _reg_set ${ID} workdir '${home}'
        _reg_set ${ID} uuid ${UUID}
        _reg_set ${ID} kit '${LIVE}'`);
  const cfg = path.join(home, '.claude-a');
  fs.mkdirSync(cfg, { recursive: true });
  // The lane's env: the one name the rig carries, under a value of this test's own (never compared).
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ env: { [LANE_ENV_NAME]: 'lane-value-a' }, theme: 'dark' }));
  const ccrc = path.join(home, '.cc-sessions', 'kit', 'ccrc');
  fs.mkdirSync(path.join(ccrc, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(ccrc, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(ccrc, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
  fs.mkdirSync(path.join(home, '.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', 'account-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(account-sentinel:*)'] } }));
  fs.writeFileSync(path.join(home, '.cc-sessions', 'child-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(child-sentinel:*)'] } }));
  h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-up"');
  spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
    env: ghContainedEnv(home, { ...h.env(), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${NO_BOX_EFFORT} _spawn_start ${ID} new` }, { systemd: true, tmux: true, net: true }),
    cwd: home, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL',
  });
  const line = h.calls().find((c) => c.startsWith('tmux new-session'));
  expect(line, 'ccd composed a launch line').toBeDefined();
  const file = path.join(home, '.cc-sessions', 'kit', 'run', `${ID}.settings.json`);
  expect(fs.existsSync(file), 'ccd wrote the one settings file').toBe(true);
  return { line: line!, settings: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

/** The claude flags after the wrapper, up to the permission bypass ccd ends the line with, split as the pane's shell would. The
 *  wrapper is the argument after `ccd-session-path` (the PATH shim the pane runs it through). */
function claudeArgv(line: string): string[] {
  const all: string[] = [];
  const re = /'([^']*)'|"((?:[^"\\]|\\.)*)"|(\S+)/g;
  for (let t = re.exec(line); t !== null; t = re.exec(line)) all.push(t[1] ?? t[2] ?? t[3]!);
  const at = all.indexOf('ccd-session-path');
  expect(at, line).toBeGreaterThan(-1);
  expect(all[all.length - 1], 'the line ends with the permission bypass').toBe('--dangerously-skip-permissions');
  expect(all[at + 1], 'the wrapper follows the shim').toMatch(/\/\.local\/bin\/[\w-]+$/);
  return all.slice(at + 2, -1);
}

/** The fixture's paths as the rig's placeholders: the ccrc package's version directory first (it lies under HOME). */
const toPlaceholders = (s: string): string =>
  s.split(path.join(h.home, '.cc-sessions', 'kit', 'ccrc', CCRC_V)).join('@RIG_KIT_CCRC@').split(h.home).join('@RIG_HOME@');

/** Flags removed with their value: a flag from `drop`, and the one argument after it. */
const without = (argv: string[], drop: string[]): string[] => argv.filter((a, i) => !drop.includes(a) && !drop.includes(argv[i - 1] ?? ''));

/** The settings file the scenario plants for its `--settings` flag: the launch file whose path is the flag's value less the placeholder. */
function plantedSettings(args: string[]): Record<string, any> {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = scenario();
  const value = args[args.indexOf('--settings') + 1]!;
  // `@RIG_HOME@` is the run root's `fixhome`, so the file the flag names is the `in: root` launch file at `fixhome/<rest>`.
  expect(value.startsWith('@RIG_HOME@/'), `the one --settings is a file path under the fixture home: ${value}`).toBe(true);
  const files = s.launch.files.filter((f) => f.in === 'root' && f.path === `fixhome/${value.slice('@RIG_HOME@/'.length)}`);
  expect(files, `the scenario plants ${value} once`).toHaveLength(1);
  return JSON.parse(files[0]!.text);
}

describe('the kit-w2-live-arm scenario launches ccd\'s own live argv', () => {
  it('a. the flags after the mapping equal the scenario\'s launch.args, flag for flag', () => {
    const { line } = liveLaunch();
    const ccd = without(claudeArgv(line).map(toPlaceholders), SESSION_FLAGS);
    const args = scenario().launch.args;
    // The rig's own flags lead the scenario's args (as in every scenarios-overlord file); what follows is ccd's composition.
    expect(args.slice(0, 3)).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt']);
    const composed = without(args, RIG_OWN_FLAGS).filter((a) => a !== '--dangerously-skip-permissions');
    expect(composed).toEqual(ccd);
  });

  it('a2. the one --settings is a file path (ccd passes a path, never inline JSON), and no env value is on the line', () => {
    const { line } = liveLaunch();
    const ccd = claudeArgv(line).map(toPlaceholders);
    expect(ccd.filter((a) => a === '--settings')).toHaveLength(1);
    expect(ccd[ccd.indexOf('--settings') + 1]).toBe(`@RIG_HOME@/.cc-sessions/kit/run/${ID}.settings.json`);
    expect(line).not.toContain('lane-value-a');
  });

  it('b. the settings file\'s keys equal the scenario\'s: hook events, status line and env names (values are not compared)', () => {
    const { settings } = liveLaunch();
    const planted = plantedSettings(scenario().launch.args);
    const shape = (s: Record<string, any>): unknown => ({   // eslint-disable-line @typescript-eslint/no-explicit-any
      top: Object.keys(s).sort(),
      hookEvents: Object.keys(s.hooks ?? {}).sort(),
      hasStatusLine: s.statusLine !== undefined,
      envNames: Object.keys(s.env ?? {}).sort(),
    });
    // `permissions` is carried by key only: its rules are the fleet's account and child denials, which `ccd-kit-live.test.ts` holds, and
    // the scenario's one rule is a sentinel that denies nothing the run uses.
    expect(shape(planted)).toEqual(shape(settings));
    expect(Object.keys(planted.env)).toEqual([LANE_ENV_NAME]);
    // Each ccrc hook event names ccrc's session hook, as the package's definition does.
    expect(planted.hooks).toEqual((LAUNCH_SETTINGS as { hooks: unknown }).hooks);
  });

  it('c. the lane env the scenario plants in the fixture config\'s settings is the settings file\'s by value, and no secret rides the tree', () => {
    const s = scenario();
    const planted = plantedSettings(s.launch.args);
    // The lane's own settings.json (the rig's fixture config, through launch.settings) holds the value ccd would copy into the file.
    expect(s.launch.settings.env).toEqual(planted.env);
    expect(Object.keys(s.launch.settings.env)).toEqual([LANE_ENV_NAME]);
    expect(Object.values(planted.env).every((v) => typeof v === 'string' && v.startsWith('KIT-W2-LIVE-LANE-ENV-CANARY'))).toBe(true);
  });
});
