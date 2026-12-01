// server/test/kit-live-argv-scenario.test.ts
//
// Kit W2 PR B, Task 7 (plan 2026-11-30-kit-w2-live-arm; review 4464 A6): the end-to-end rig scenario `kit-w2-live-arm` launches Claude
// Code with ccd's OWN composed live argv and the `--settings` file ccd ITSELF writes, not a copy of either. The scenario carries
// `kitLiveSettings: true`, so the rig runs ccd's own composition (`_account_spawn_compose`, `_fleet_spawn_compose`, `_kit_live_compose`,
// cut out of ccd/ccd) in its fixture home at setup, and the scenario's one `--settings` is the placeholder `@RIG_KIT_SETTINGS@` for the
// file that composition wrote. This test holds the scenario to ccd's real spawn. It runs ccd's live spawn in a fixture HOME exactly as
// `ccd-kit-live.test.ts` does (a reviewer with a live pin, the ccrc package and the store package pkg-a staged, a lane with an env block,
// the workdir under HOME) and asserts that
//   (a) the claude flags ccd composed equal the scenario's `launch.args` flag for flag, less the flags the rig itself adds (the
//       permission bypass and `--debug-file`) and the flags that are the session's own (`--session-id`/`--resume`, which the rig types
//       itself), the settings file's path mapped to the placeholder;
//   (b) the WHOLE settings file the rig's composition wrote equals the one ccd's full spawn wrote here, parsed, after each run's paths
//       are mapped to placeholders and each env VALUE is replaced by a fixed marker (a lane's values are secrets on the fleet, so none
//       is written here). The spawn's inputs are the rig's own where they are the installer's or the lane's (the account deny file, the
//       lane's settings.json) and this test's where ccd reads a definition (the ccrc package's launch settings), so the rig's composition
//       and ccd's real spawn must agree on every merged key: a composer `_spawn_start` runs that the rig's chain lacks, a changed pin, a
//       hook, the status line or the permissions turns it red (b2 holds that it can: four mutated spawns each compare unequal).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { execFileSync } from 'node:child_process';
import { committedDigest } from './sim/launchProfileSets.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

const RIG = path.resolve(__dirname, 'delegation-rig');
const SCENARIO = path.join(RIG, 'scenarios-overlord/kit-w2-live-arm.json');
const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
/** The one lane env name the rig allows (a name the probe hook reads by sha256; the rig refuses ANTHROPIC_* names). */
const LANE_ENV_NAME = 'CCRC_KIT_W0_LANE_ENV';
/** What an env VALUE becomes before two settings files are compared: no value, and no secret literal, is held in this file. */
const ENV_MARK = '@ENV-VALUE@';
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

type Json = Record<string, any>;   // eslint-disable-line @typescript-eslint/no-explicit-any

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-kit-argv-'); });
afterEach(() => { h.cleanup(); });

const scenario = (): { launch: { args: string[]; settings: { env: Record<string, string> }; files: { in: string; path: string; text: string }[] } } =>
  JSON.parse(fs.readFileSync(SCENARIO, 'utf8'));

/** What the rig's setup left in a run root: the files ccd's composition read and the one it wrote. */
interface RigRun { root: string; home: string; settingsFile: string; settings: Json; lane: string; accountDeny: string; stdout: string }
const rigRuns = new Map<string, RigRun>();
/** The rig's own setup of the scenario (print-launch: nothing is started) in a run root of this file's, once per scenario. HOME is a
 *  fixture home holding one executable stub build, which is all the rig reads of the real HOME. A scenario without `kitLiveSettings`
 *  (the Overlord's: the rig cannot compose a launch profile) has no composed settings file: `settings` is then `{}`. */
function rig(scenarioFile: string = SCENARIO): RigRun {
  const cached = rigRuns.get(scenarioFile);
  if (cached !== undefined) return cached;
  const fake = mkTmp('ccrc-dlg-ka-home-');
  fs.mkdirSync(path.join(fake, '.local/share/claude/versions'), { recursive: true });
  fs.writeFileSync(path.join(fake, '.local/share/claude/versions/2.1.290'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const root = path.join(mkTmp('ccrc-dlg-ka-'), 'ccrc-dlg-rig.t');
  const r = spawnSyncGroup('bash', [path.join(RIG, 'rig.sh'), 'print-launch', '2.1.290', scenarioFile, root], {
    encoding: 'utf8', env: { ...process.env, HOME: fake }, timeout: 120_000,
  });
  expect(r.status, r.stderr).toBe(0);
  const home = path.join(root, 'fixhome');
  const settingsFile = path.join(home, '.cc-sessions', 'kit', 'run', `${ID}.settings.json`);
  const run: RigRun = {
    root, home, settingsFile, settings: fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {}, stdout: r.stdout,
    lane: fs.readFileSync(path.join(home, 'cfg', 'settings.json'), 'utf8'),
    accountDeny: fs.readFileSync(path.join(home, '.cc-sessions', 'account-deny.settings.json'), 'utf8'),
  };
  rigRuns.set(scenarioFile, run);
  return run;
}

/** What a ccd spawn here may vary, each one a way ccd's real spawn can come to differ from the rig's composition. */
interface Variant {
  /** the ccrc package's launch settings the spawn reads (default: the definition's) */
  launchSettings?: object;
  /** bash run in ccd's shell before the spawn (an assignment that re-pins a composer's input) */
  snippet?: string;
  /** an extra rule for the account deny file's `permissions.deny` */
  extraDeny?: string;
  /** the role the live pin names (default: the reviewer). `overlord` stages the surfaced row: its git workspace, `profile` and `profiledigest`. */
  role?: 'reviewer' | 'worker' | 'plain' | 'overlord';
  /** the scenario whose fixture lane and account deny file the spawn reads (default: wave 5's reviewer scenario) */
  scenarioFile?: string;
}

/** One live first launch in the fixture home: a reviewer on lane-a with a live pin, the ccrc package and pkg-a staged, a workdir under
 *  HOME. The account deny file and the lane's settings.json are the rig's own bytes (the installer's output and the fixture lane). */
function liveLaunch(v: Variant = {}): { line: string; settings: Json } {
  const home = h.home;
  const r = rig(v.scenarioFile);
  const role = v.role ?? 'reviewer';
  let workdir = home;
  if (role === 'overlord') {
    // The surfaced row as ccd-kit-roles.test.ts stages it: a git workspace of its own, the door's helper stub, the profile and its digest.
    workdir = path.join(home, 'projects', 'overlord');
    fs.mkdirSync(workdir, { recursive: true });
    execFileSync('git', ['-C', workdir, 'init', '-q']);
    fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    h.sh(`_reg_set ${ID} profile overlord
          _reg_set ${ID} profiledigest ${committedDigest('overlord')}`);
  }
  const route = role === 'reviewer' ? LIVE : encodeKitRoute({ mode: 'live', role, digest: kitDigestOf([CCRC, PKG_A]), entries: [CCRC, PKG_A] })!;
  h.sh(`_reg_set ${ID} wrapper claude-a
        _reg_set ${ID} workdir '${workdir}'
        _reg_set ${ID} uuid ${UUID}
        _reg_set ${ID} kit '${route}'`);
  const cfg = path.join(home, '.claude-a');
  fs.mkdirSync(cfg, { recursive: true });
  fs.writeFileSync(path.join(cfg, 'settings.json'), r.lane);
  const ccrc = path.join(home, '.cc-sessions', 'kit', 'ccrc');
  fs.mkdirSync(path.join(ccrc, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(ccrc, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(ccrc, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(v.launchSettings ?? LAUNCH_SETTINGS));
  fs.mkdirSync(path.join(home, '.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  const deny = JSON.parse(r.accountDeny) as { permissions: { deny: string[] } };
  if (v.extraDeny !== undefined) deny.permissions.deny.push(v.extraDeny);
  fs.writeFileSync(path.join(home, '.cc-sessions', 'account-deny.settings.json'), JSON.stringify(deny));
  h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-up"');
  spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
    env: ghContainedEnv(home, { ...h.env(), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${NO_BOX_EFFORT} ${v.snippet ?? ''} _spawn_start ${ID} new` }, { systemd: true, tmux: true, net: true }),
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

/** The fixture's paths as the rig's placeholders: the ccrc package's version directory first (it lies under HOME), and the one
 *  settings file ccd owns, which the scenario names `@RIG_KIT_SETTINGS@`. */
const toPlaceholders = (s: string): string =>
  s.split(path.join(h.home, '.cc-sessions', 'kit', 'ccrc', CCRC_V)).join('@RIG_KIT_CCRC@')
    .split(path.join(h.home, '.cc-sessions', 'kit', 'run', `${ID}.settings.json`)).join('@RIG_KIT_SETTINGS@')
    .split(h.home).join('@RIG_HOME@');

/** Flags removed with their value: a flag from `drop`, and the one argument after it. */
const without = (argv: string[], drop: string[]): string[] => argv.filter((a, i) => !drop.includes(a) && !drop.includes(argv[i - 1] ?? ''));

/** A settings file as it is compared: the whole parsed JSON, each run's home mapped to one placeholder and each env value to a marker. */
function normalised(settings: Json, home: string): Json {
  const s = structuredClone(settings);
  for (const k of Object.keys(s.env ?? {})) s.env[k] = ENV_MARK;
  return JSON.parse(JSON.stringify(s).split(home).join('@HOME@'));
}

describe('the kit-w2-live-arm scenario launches ccd\'s own live argv and ccd\'s own settings file', () => {
  it('a. the flags after the mapping equal the scenario\'s launch.args, flag for flag', () => {
    const { line } = liveLaunch();
    const ccd = without(claudeArgv(line).map(toPlaceholders), SESSION_FLAGS);
    const args = scenario().launch.args;
    // The rig's own flags lead the scenario's args (as in every scenarios-overlord file); what follows is ccd's composition.
    expect(args.slice(0, 3)).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt']);
    const composed = without(args, RIG_OWN_FLAGS).filter((a) => a !== '--dangerously-skip-permissions');
    expect(composed).toEqual(ccd);
  }, 120_000);

  it('a2. the one --settings is a file path (ccd passes a path, never inline JSON), the rig launches on the file its own composition wrote, and no env value is on the line', () => {
    const { line } = liveLaunch();
    const ccd = claudeArgv(line).map(toPlaceholders);
    expect(ccd.filter((a) => a === '--settings')).toHaveLength(1);
    expect(ccd[ccd.indexOf('--settings') + 1]).toBe('@RIG_KIT_SETTINGS@');
    // The rig's launch line names the file ccd's composition wrote in the rig's fixture home, and that file is there, 0600, in a 0700 directory.
    const r = rig();
    expect(r.stdout).toContain(`--settings ${r.settingsFile} `);
    expect(r.stdout).not.toContain('@RIG_');
    expect(fs.lstatSync(r.settingsFile).isFile()).toBe(true);
    expect(fs.statSync(r.settingsFile).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(r.settingsFile)).mode & 0o777).toBe(0o700);
    // The lane's value of the one name the rig carries (the other env value, the fixture's `DISABLE_AUTOUPDATER=1`, is not a word to look for).
    expect(typeof r.settings.env[LANE_ENV_NAME]).toBe('string');
    expect(line).not.toContain(r.settings.env[LANE_ENV_NAME] as string);
  }, 120_000);

  it('b. the settings file the rig\'s composition wrote equals the one ccd\'s spawn writes, the whole parsed JSON (env values aside)', () => {
    const { settings } = liveLaunch();
    const r = rig();
    const ccd = normalised(settings, h.home);
    const rigs = normalised(r.settings, r.home);
    expect(rigs).toEqual(ccd);
    // It is a real settings file, not an empty pass: ccrc's hooks, ccd's status line, the fleet pins, the permissions and the lane env.
    expect(Object.keys(ccd).sort()).toEqual(['autoContinueAtUsageLimit', 'crossSessionInbound', 'env', 'hooks', 'idleCompaction', 'permissions',
      'skipDangerousModePermissionPrompt', 'statusLine']);
    expect(ccd.skipDangerousModePermissionPrompt).toBe(true);   // Kit W3 (R7): no bypass dialog, so no write of the home's settings
    expect(ccd.hooks).toEqual((LAUNCH_SETTINGS as { hooks: unknown }).hooks);
    expect(ccd.statusLine).toEqual((LAUNCH_SETTINGS as { statusLine: unknown }).statusLine);
    expect(ccd.permissions.deny.length).toBeGreaterThan(0);
    expect(Object.keys(ccd.env)).toContain(LANE_ENV_NAME);
    expect(Object.values(ccd.env).every((v) => v === ENV_MARK)).toBe(true);
  }, 120_000);

  // A guard ships with a test that goes red when it is mutated: each spawn below differs from the rig's composition in ONE input
  // ccd's real spawn can come to differ by, and the comparison of (b) must say so.
  describe('b2. the comparison is not vacuous: a spawn that differs in one merged key compares unequal to the rig\'s file', () => {
    const mutants: [string, Variant][] = [
      ['a fleet pin ccd\'s spawn re-pins', { snippet: `FLEET_SPAWN_PINS='{"autoContinueAtUsageLimit":false,"crossSessionInbound":"accept","idleCompaction":true}';` }],
      ['a permission rule the spawn adds', { extraDeny: 'Bash(rig-mutant:*)' }],
      ['the status line command the ccrc package carries', { launchSettings: { ...LAUNCH_SETTINGS, statusLine: { type: 'command', command: 'bash "$HOME/.claude/mutant-statusline.sh"' } } }],
      ['a hook the ccrc package carries', {
        launchSettings: (() => {
          const hooks = structuredClone((LAUNCH_SETTINGS as { hooks: Json }).hooks);
          hooks.Stop[0].hooks[0].command = 'bash "$HOME/.cc-sessions/mutant-hook.sh"';
          return { ...LAUNCH_SETTINGS, hooks };
        })(),
      }],
    ];
    for (const [name, variant] of mutants) {
      it(name, () => {
        const { settings } = liveLaunch(variant);
        expect(normalised(rig().settings, rig().home)).not.toEqual(normalised(settings, h.home));
      }, 120_000);
    }
  });

  it('c. the lane env the scenario plants in the fixture config\'s settings is the settings file\'s by value, and no secret rides the tree', () => {
    const s = scenario();
    const r = rig();
    // The lane's own settings.json (the rig's fixture config, through launch.settings) holds the value ccd copies into the file.
    expect(r.settings.env[LANE_ENV_NAME]).toBe(s.launch.settings.env[LANE_ENV_NAME]);
    expect(JSON.parse(r.lane).env[LANE_ENV_NAME]).toBe(s.launch.settings.env[LANE_ENV_NAME]);
    expect(Object.keys(s.launch.settings.env)).toEqual([LANE_ENV_NAME]);
    expect(Object.values(s.launch.settings.env).every((v) => typeof v === 'string' && v.startsWith('KIT-W2-LIVE-LANE-ENV-CANARY'))).toBe(true);
    // The settings file is every env of the lane's settings.json, by value, and nothing else of the rig's environment.
    expect(r.settings.env).toEqual(JSON.parse(r.lane).env);
  }, 120_000);

  it('d. the scenario plants no settings file of its own: no launch file lies under the kit\'s run directory, and none is a copy of the settings ccd writes', () => {
    const s = scenario();
    expect(s.launch.files.filter((f) => f.path.includes('kit/run/') || f.path.endsWith('.settings.json'))).toEqual([]);
    expect(s.launch.args).toContain('@RIG_KIT_SETTINGS@');
    expect(JSON.stringify(s)).not.toContain('session-hook.sh');
  });
});

// Kit W3 Task 6 (plan 2026-12-01-kit-w3-all-lanes): every role launches on its pinned kit through ccd's own composition, and the rig
// scenario of each launches with that composition's argv. The worker and the plain session compose as the reviewer does (the arm adds
// `--setting-sources project,local`, one `--plugin-dir` per package and the one `--settings` file), so their scenarios use
// `kitLiveSettings` and the file the rig's composition writes. The Overlord's profile row keeps its own sources, tools, strict MCP and
// agents, and the rig cannot compose a launch profile (its door process, its digest): its scenario carries ccd's argv by hand, the
// `--settings` file a hand-written one whose KEYS this test holds equal to the file ccd writes (hook events, status line key, env names).
const ROLE_SCENARIOS = { worker: 'kit-w3-live-worker', plain: 'kit-w3-live-plain', overlord: 'kit-w3-live-overlord' } as const;
const scenarioPath = (n: string): string => path.join(RIG, 'scenarios-overlord', `${n}.json`);
const scenarioOf = (n: string): { launch: { args: string[]; settings: Json; files: { in: string; path: string; text: string }[] } } & Json =>
  JSON.parse(fs.readFileSync(scenarioPath(n), 'utf8'));
const OVERLORD_SETTINGS_FILE = 'kit-w3-overlord-settings.json';

describe.each(['worker', 'plain'] as const)('Kit W3 Task 6: the %s\'s scenario launches ccd\'s own live argv and settings file', (role) => {
  const file = scenarioPath(ROLE_SCENARIOS[role]);
  it('the claude flags equal the scenario\'s launch.args and the whole settings file equals the rig\'s', () => {
    const { line, settings } = liveLaunch({ role, scenarioFile: file });
    const ccd = without(claudeArgv(line).map(toPlaceholders), SESSION_FLAGS);
    const args = scenarioOf(ROLE_SCENARIOS[role]).launch.args;
    expect(args.slice(0, 3)).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt']);
    expect(without(args, RIG_OWN_FLAGS).filter((a) => a !== '--dangerously-skip-permissions'), line).toEqual(ccd);
    const r = rig(file);
    expect(r.stdout).toContain(`--settings ${r.settingsFile} `);
    expect(normalised(r.settings, r.home)).toEqual(normalised(settings, h.home));
    expect(Object.keys(r.settings.env)).toEqual(Object.keys(JSON.parse(r.lane).env));
  }, 120_000);
});

describe('Kit W3 Task 6: the Overlord\'s scenario launches ccd\'s own argv for its surfaced profile', () => {
  const file = scenarioPath(ROLE_SCENARIOS.overlord);
  // ccd names the settings file it writes and the door's tool-server config it stages; the rig cannot compose either, so the scenario's
  // own files stand at the run root under these names (the door's is the rig's stub server).
  const mapOverlord = (s: string): string => toPlaceholders(s).split('@RIG_KIT_SETTINGS@').join(`@RIG_ROOT@/${OVERLORD_SETTINGS_FILE}`)
    .split(`@RIG_HOME@/.cc-sessions/.door/${ID}/mcp.json`).join('@RIG_ROOT@/kit-w3-door-mcp.json');

  it('the claude flags (the profile\'s own, the arm\'s settings file and plugin directories) equal the scenario\'s launch.args', () => {
    const { line } = liveLaunch({ role: 'overlord', scenarioFile: file });
    const ccd = without(claudeArgv(line).map(mapOverlord), SESSION_FLAGS);
    const args = scenarioOf(ROLE_SCENARIOS.overlord).launch.args;
    expect(args.slice(0, 3)).toEqual(['--dangerously-skip-permissions', '--debug-file', '@RIG_ROOT@/logs/claude-debug.txt']);
    expect(without(args, RIG_OWN_FLAGS).filter((a) => a !== '--dangerously-skip-permissions'), line).toEqual(ccd);
    expect(ccd.filter((a) => a === '--setting-sources')).toHaveLength(1);
    expect(ccd[ccd.indexOf('--setting-sources') + 1]).toBe('project');
  }, 120_000);

  it('the hand-written settings file has ccd\'s keys: the profile\'s hook events (one entry each, same matchers), a status line, the lane env names', () => {
    const { settings } = liveLaunch({ role: 'overlord', scenarioFile: file });
    const written = JSON.parse(scenarioOf(ROLE_SCENARIOS.overlord).launch.files.find((f) => f.path === OVERLORD_SETTINGS_FILE)!.text) as Json;
    const keys = (o: Json): string[] => Object.keys(o).filter((k) => k !== 'skipDangerousModePermissionPrompt').sort();
    expect(keys(written)).toEqual(keys(settings).filter((k) => ['env', 'hooks', 'statusLine'].includes(k)));
    expect(Object.keys(written.hooks).sort()).toEqual(Object.keys(settings.hooks).sort());
    for (const ev of Object.keys(settings.hooks)) {
      expect(written.hooks[ev], ev).toHaveLength(settings.hooks[ev].length);
      expect(written.hooks[ev][0].matcher, ev).toEqual(settings.hooks[ev][0].matcher);
      expect(written.hooks[ev][0].hooks, ev).toHaveLength(settings.hooks[ev][0].hooks.length);
    }
    expect(Object.keys(written.env)).toEqual(Object.keys(settings.env));
    expect(written.statusLine.type).toBe(settings.statusLine.type);
    expect(Object.keys(settings.hooks).length).toBeGreaterThan(10);
  }, 120_000);
});
