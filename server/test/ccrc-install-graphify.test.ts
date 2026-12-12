// `ccrc install` — the graphify engine step (`_inst_graphify_engine`). This
// file mirrors `ccrc-installFixture.ts`'s fixture idiom (freshBox / ccrcEnv /
// runInstall / healthyDoctorBox) rather than importing it: that file's
// helpers are not exported, and importing a sibling `.test.ts` module for its
// side-effecting `describe()` blocks would register that whole suite a second
// time. The copy is deliberate, not drift — see that file's own header
// comment for the full reasoning behind each piece copied below.
//
// The fixture TREE itself (`TREE_FILES` / `TREE_STUBS` / `installFixtureTree`)
// is the one piece that is NOT copied: both this file and `ccrc-install-*.test.ts`
// import it from `installTreeFixture.ts`, a plain module with no `describe()`
// in it, so importing it registers no suite twice. See that module's header
// for why the two-copy shape it replaces was a real cost, not a style
// preference.
//
// The BOUND of a case that installs twice is not copied either: this file's
// runner reports each install to `countInstallerRun` and those cases open
// through `itInstalls(2)`, both from `ccrc-installFixture.ts`, which exports
// them and registers no suite. One install in this fixture is about 9.8 s on
// the test box (its closing doctor about 5.2 s of it), so a two-install case
// sat at 19 to 20 s on the 20 s default and timed out under load; the family's
// one formula gives it 45 s and fails it if its install count changes.
//
// HOME is a throwaway `mkTmp` directory in every test, exactly as in
// `ccrc-install-*.test.ts`: this verb writes `~/.ccrc/*` and, as of this task,
// `~/.ccrc/graphify-venv/` and `~/.ccrc/graphify.pin`. Nothing here may ever
// run against a real $HOME.
import { describe, it, expect } from 'vitest';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync, statSync,
  chmodSync, readdirSync, rmSync, renameSync, symlinkSync, lstatSync, realpathSync, readlinkSync,
} from 'node:fs';
import path, { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { FIXTURE_DF_INODES_LINES } from './fixtureDfInodes.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { PKG_DESCRIPTION, installedSkillMd, skillMd } from './graphifySkillFixture.js';
import { installFixtureTree, rsyncRecorder } from './installTreeFixture.js';
import { countInstallerRun, itInstalls } from './ccrc-installFixture.js';
import { itLinux } from './platformFixtures.js';
import { scaled } from './timeScale.js';
import { MANUAL_PATH } from './manualText.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');

/** `command -v <name>` under THIS process's real PATH. */
function realPath(name: string): string {
  const p = spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
  if (p === '') throw new Error(`this box has no ${name} — the fixture needs it`);
  return p;
}

const BASH = realPath('bash');
const RSYNC = realPath('rsync');
// D-1360: the remover's refusal arms are only reachable when a step INSIDE
// `> "$tmp"` fails, and the only such step is `sed`. A shim needs the real one
// to delegate to — resolved once here, beside the other two, so the shim can
// `exec` an absolute path and never re-enter itself through `<home>/.local/bin`.
const SED = realPath('sed');

const treeRoot = (home: string): string => join(home, 'checkout');
const ccrcIn = (root: string): string => join(root, 'ccd', 'ccrc');

/** `ccrc-installFixture.ts`'s `healthyDoctorBox`, copied: the stub shapes a
 *  fresh box needs so the install's closing `ccrc doctor` passes. Graphify's
 *  own fixture (`plantFakeVenv`, below) is planted separately by each test —
 *  this function stays scoped to what doctor measures, exactly as its
 *  original does. */
function healthyDoctorBox(home: string): void {
  const d = join(home, 'doctor-stubs');
  mkdirSync(d, { recursive: true });
  const stub = (name: string, body: string): void =>
    writeFileSync(join(d, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });

  stub('tmux', [
    'if [ "$1" = "-V" ]; then echo "tmux 9.9"; exit 0; fi',
    'if [ "$1" = "display-message" ]; then echo "9.9"; exit 0; fi',
    'echo "fixture tmux: unexpected argv: $*" >&2; exit 90',
  ].join('\n'));

  stub('gh', [
    'printf \'%s\\n\' "$*" >> "$HOME/gh-calls"',
    'if [ "$1" = "auth" ] && [ "$2" = "status" ]; then',
    '  echo "github.com" >&2',
    '  echo "  - Logged in to github.com account fixture-bot (keyring)" >&2',
    '  echo "  - Token: gho_************************************" >&2',
    '  echo "  - Token scopes: \'gist\', \'read:org\', \'repo\', \'workflow\'" >&2',
    '  exit 0',
    'fi',
    'echo "fixture gh: unexpected argv: $*" >&2; exit 90',
  ].join('\n'));

  stub('curl', [
    'printf \'%s\\n\' "$*" >> "$HOME/curl-calls"',
    'url=; for a in "$@"; do url="$a"; done',
    'case "$url" in',
    '  */api/fleet/health*) ;;',
    '  */health*)',
    '    sha=',
    '    [ -f "$HOME/.ccrc/build.json" ] && sha="$(jq -r .sha "$HOME/.ccrc/build.json" 2>/dev/null)"',
    '    printf \'{"ok":true,"build":{"sha":"%s","ref":"fixture","builtAt":"fixture","dirty":false}}\\n200\' "$sha"',
    '    exit 0 ;;',
    'esac',
    'body=\'{"mode":"local","connected":true,"downSince":null,"build":"agreed","roster":"agreed"}\'',
    '[ -f "$HOME/fixture-health-body" ] && IFS= read -r body < "$HOME/fixture-health-body"',
    'code=200',
    '[ -f "$HOME/fixture-health-code" ] && IFS= read -r code < "$HOME/fixture-health-code"',
    'printf \'%s\\n%s\' "$body" "$code"',
  ].join('\n'));

  stub('df', [
    'printf \'%s\\n\' "$*" >> "$HOME/df-calls"',
    ...FIXTURE_DF_INODES_LINES,
    '[ "$1" = "-Pk" ] && [ -n "$2" ] || { echo "fixture df: unexpected argv: $*" >&2; exit 90; }',
    'echo "Filesystem     1024-blocks      Used Available Capacity Mounted on"',
    'echo "/dev/fixture0    104857600  20971520 42991616      21% /"',
  ].join('\n'));

  writeFileSync(join(home, '.gitconfig'),
    '[user]\n\tname = ccrc fixture\n\temail = fixture@example.invalid\n');

  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'claude'),
    '\x7fELF\x02\x01\x01\x00not-a-real-binary-just-a-fixture-marker', { mode: 0o755 });
}

/** A box with a shipped tree and nothing else — `ccrc-installFixture.ts`'s
 *  `freshBox`, copied. */
function freshBox(prefix: string): string {
  const home = mkTmp(prefix);
  installFixtureTree(home);
  healthyDoctorBox(home);
  return home;
}

interface Result { code: number; stdout: string; stderr: string }

/** `ccrc-installFixture.ts`'s `ccrcEnv`, copied unchanged — and, since wave 9 R10d (D-3818), starting from the same
 *  `ccrcContainedEnv(…, { managers: true, curl: 'poison' })`: this copy has no `adoptPlantedSystemd` and no
 *  systemd-run front, so it takes the manager poisons — its own systemctl below replaces that one. */
function ccrcEnv(home: string, omit: string[] = []): NodeJS.ProcessEnv {
  const env = ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' });
  const plant = (name: string, body: string): void => {
    if (omit.includes(name)) { rmSync(join(home, '.local', 'bin', name), { force: true }); return; }
    writeFileSync(join(home, '.local', 'bin', name), body, { mode: 0o755 });
  };
  const poison = (name: string, says: string): void =>
    plant(name,
      `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-poison"\n`
      + `echo "${says}" >&2\nexit 97\n`);
  poison('curl', 'ccrc tests must never reach a real server');
  poison('journalctl', 'ccrc tests must never read this box\'s real journal');
  plant('systemctl', [
    '#!/bin/sh',
    'have=',
    'for f in "$HOME/.config/systemd/user"/* "$HOME/.config/systemd/user"/*/*; do',
    '  [ -e "$f" ] || continue',
    '  have="$have${have:+,}${f##*/.config/systemd/user/}"',
    'done',
    'printf \'%s\\t%s\\n\' "$*" "$have" >> "$HOME/systemctl-calls"',
    '[ "$1" = "--user" ] || { echo "fixture systemctl: unexpected argv: $*" >&2; exit 90; }',
    'shift',
    'case "$1" in',
    '  daemon-reload) exit 0 ;;',
    '  enable)',
    '    [ "$2" = "--now" ] && [ -n "$3" ] || { echo "fixture systemctl: unexpected argv: $*" >&2; exit 90; }',
    '    if [ -f "$HOME/fixture-enable-fail" ]; then',
    '      IFS= read -r bad < "$HOME/fixture-enable-fail"',
    '      [ "$3" = "$bad" ] && { echo "Failed to enable unit $3: fixture" >&2; exit 1; }',
    '    fi',
    '    exit 0 ;;',
    // Plan 3a Task 6: the usage converge (`_inst_enable`) may withdraw a ccrc
    // usage timer; recorded and answered here, never a real manager.
    '  disable) [ "$2" = "--now" ] && [ -n "$3" ] || { echo "fixture systemctl: unexpected argv: $*" >&2; exit 90; }; exit 0 ;;',
    '  restart)',
    '    [ -n "$2" ] || { echo "fixture systemctl: unexpected argv: $*" >&2; exit 90; }',
    '    if [ -f "$HOME/fixture-restart-fail" ]; then',
    '      echo "Job for $2 failed: fixture" >&2; exit 1',
    '    fi',
    '    exit 0 ;;',
    '  is-active)',
    '    f="$HOME/fixture-unit-$2"',
    '    if [ -f "$f" ]; then IFS= read -r v < "$f"; echo "$v"; [ "$v" = active ] && exit 0; exit 3; fi',
    '    echo active; exit 0 ;;',
    '  show)',
    '    [ "$2" = "-p" ] && [ "$3" = "MainPID" ] && [ "$4" = "--value" ] \\',
    '      || { echo "fixture systemctl: unexpected argv: $*" >&2; exit 90; }',
    '    p=4242',
    '    if [ -f "$HOME/fixture-mainpid-drift" ]; then',
    '      n=0; [ -f "$HOME/fixture-mainpid-seen" ] && IFS= read -r n < "$HOME/fixture-mainpid-seen"',
    '      n=$((n + 1)); printf \'%s\\n\' "$n" > "$HOME/fixture-mainpid-seen"; p="42$n"',
    '    fi',
    '    echo "$p"; exit 0 ;;',
    '  status) echo "fixture systemctl status: $*"; exit 0 ;;',
    'esac',
    'echo "fixture systemctl: unexpected argv: $*" >&2; exit 90',
  ].join('\n'));
  // Darwin stubs, copied verbatim from ccrc-installFixture.ts's ccrcEnv (the
  // macos lane landed on main after this suite forked the helper; without
  // these the install dies at _inst_enable_darwin's launchctl bootstrap
  // BEFORE the graphify steps this suite exists to test — measured on the
  // macos CI leg, 7 failures all downstream of that one death).
  // ── systemctl and loginctl: RECORDERS, not poisons (Task 8) ─────────────
  // Both were plain refusals until this task, and both had to change on the
  // same day for the same reason: `ccrc install` now DRIVES them
  // (`_inst_enable` reloads and enables two units, `_inst_linger` enables
  // linger), so a stub that can only exit 97 makes every install fail at step
  // 9 and no assertion below could ever measure the units.
  //
  // The containment is unchanged and is the point: neither stub ever execs the
  // real binary, so this box's systemd and logind are as unreachable as they
  // were behind the refusal. What changed is that they now ANSWER the shapes
  // ccrc asks — and, per `ccrc-doctorFixture.ts`'s stub discipline, exit 90 on
  // any argv they do not recognise, so a step that started mutating a unit
  // nobody authorised is a loud failure rather than a silent success.
  //
  // Every call is recorded with WHAT WAS ON DISK when it arrived: the argv,
  // then a tab, then every file under `~/.config/systemd/user`. That second
  // field is what makes "the enables run after every unit file landed" a
  // measurement instead of a hope — the assertion reads the daemon-reload
  // line's own snapshot rather than inferring order from a later `ls`.
  // ── THE LAUNCHD FIXTURE, systemctl's counterpart ────────────────────────
  // Same discipline, same containment: every argv recorded, every shape ccrc
  // asks answered, exit 90 on anything else so a step that started driving a
  // job nobody authorised is loud rather than silently green.
  //
  // IT MATTERS MORE HERE THAN IT DOES FOR systemctl. `$HOME` isolates every
  // other path this suite touches; launchctl ignores it. Without this stub on
  // PATH the platform layer's own guard refuses the call (correctly — that is
  // what stops a test run from registering jobs in the developer's real
  // session), and `_inst_enable`'s Darwin arm then dies by design.
  plant('launchctl', [
    '#!/bin/sh',
    'have=',
    'for f in "$HOME/Library/LaunchAgents"/*; do',
    '  [ -e "$f" ] || continue',
    '  have="$have${have:+,}${f##*/LaunchAgents/}"',
    'done',
    'printf \'%s\\t%s\\n\' "$*" "$have" >> "$HOME/launchctl-calls"',
    'case "$1" in',
    // bootstrap takes a DOMAIN and a plist path; the file must exist, which is
    // the fixture's stand-in for launchd parsing it.
    '  bootstrap)',
    '    [ -n "$2" ] && [ -f "$3" ] || { echo "fixture launchctl: bootstrap: no such job file: $3" >&2; exit 1; }',
    '    if [ -f "$HOME/fixture-bootstrap-fail" ]; then',
    '      echo "Bootstrap failed: fixture" >&2; exit 1',
    '    fi',
    '    printf \'%s\\n\' "${3##*/LaunchAgents/}" >> "$HOME/launchctl-loaded"',
    '    exit 0 ;;',
    '  bootout)',
    '    [ -n "$2" ] || { echo "fixture launchctl: unexpected argv: $*" >&2; exit 90; }',
    '    exit 0 ;;',
    '  enable|disable)',
    '    [ -n "$2" ] || { echo "fixture launchctl: unexpected argv: $*" >&2; exit 90; }',
    '    exit 0 ;;',
    '  kickstart)',
    '    exit 0 ;;',
    // `print` is how `_svc_is_active` and `_svc_is_loaded` read a job. A test
    // with an opinion writes it to fixture-unit-<label>; the default is a job
    // that was bootstrapped and is running, which is what a working box
    // answers right after `_inst_enable`.
    '  print)',
    '    lbl="${2##*/}"',
    '    f="$HOME/fixture-unit-$lbl"',
    '    if [ -f "$f" ]; then IFS= read -r v < "$f"; [ "$v" = active ] || exit 113; fi',
    '    if [ -f "$HOME/launchctl-loaded" ] && grep -q "^$lbl.plist$" "$HOME/launchctl-loaded"; then',
    '      echo "	state = running"',
    // The stay-up gate (`_ccrc_job_stayed_up`) samples `pid = ` twice: the
    // default is one stable pid (a job that stayed up); `fixture-pid-churn`
    // makes every print answer a fresh one — a crash loop as launchd shows
    // it. $((…)) strips wc's BSD padding so the pid is always bare digits.
    '      if [ -f "$HOME/fixture-pid-churn" ]; then',
    '        echo "	pid = $(($(wc -l < "$HOME/launchctl-calls") + 4000))"',
    '      else',
    '        echo "	pid = 4242"',
    '      fi',
    '      exit 0',
    '    fi',
    '    exit 113 ;;',
    '  *) echo "fixture launchctl: unexpected argv: $*" >&2; exit 90 ;;',
    'esac',
  ].join('\n') + '\n');

  // `plutil -lint` guards the generated plist before it is installed. The
  // fixture answers valid so the install proceeds; a test that wants the
  // refusal plants its own.
  plant('plutil', [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$HOME/plutil-calls"',
    'exit 0',
  ].join('\n') + '\n');
  plant('loginctl', [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$HOME/loginctl-calls"',
    'case "$1" in',
    '  enable-linger)',
    '    [ -n "$2" ] || { echo "fixture loginctl: enable-linger with no uid" >&2; exit 90; }',
    '    if [ -f "$HOME/fixture-linger-refuse" ]; then',
    '      echo "Failed to enable linger: Interactive authentication required." >&2; exit 1',
    '    fi',
    '    printf \'yes\\n\' > "$HOME/fixture-linger"; exit 0 ;;',
    '  show-user)',
    '    if [ -f "$HOME/fixture-linger" ]; then',
    '      IFS= read -r v < "$HOME/fixture-linger"; echo "Linger=$v"; exit 0',
    '    fi',
    '    echo "Failed to get user: User ID is not logged in or lingering" >&2; exit 1 ;;',
    'esac',
    'echo "fixture loginctl: unexpected argv: $*" >&2; exit 90',
  ].join('\n'));
  plant('npm',
    '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$HOME/npm-argv"\n'
    + 'printf \'%s\\n\' "$PWD" >> "$HOME/npm-cwd"\nmkdir -p node_modules\nexit 0\n');
  plant('rsync', rsyncRecorder(RSYNC));
  for (const k of ['CCRC_ADDR', 'CCRC_HEALTH_TIMEOUT', 'CCRC_DOCTOR_GH_TIMEOUT']) delete env[k];
  env['CCRC_VERIFY_SETTLE'] = '0';
  env['CCRC_VERIFY_WINDOW'] = '0';
  // graphify Task 3: skips `install-graphify-skill.sh`'s venv-python PKG
  // resolution, exactly as `ccrc-installFixture.ts`'s own `ccrcEnv` now does.
  // `plantFakeVenv` below builds `bin/python` as a fake that logs argv and
  // prints nothing, so the installer's `"$VENV/bin/python" -c 'import
  // graphify…'` would read PKG="" and refuse — a fixture reason, not
  // anything this file's three tests are about.
  const gfxPkg = join(home, 'fixture-graphify-pkg');
  mkdirSync(join(gfxPkg, 'skills', 'claude', 'references'), { recursive: true });
  writeFileSync(join(gfxPkg, 'skill.md'), skillMd(PKG_DESCRIPTION));  // the shipped description, not a stub (D-1366)
  writeFileSync(join(gfxPkg, 'skills', 'claude', 'references', 'fixture-ref.md'), 'fixture ref\n');
  env['CCRC_GRAPHIFY_PKG'] = gfxPkg;
  return env;
}

/** `ccrc-installFixture.ts`'s `replantDoctorStubs`, copied unchanged. */
function replantDoctorStubs(home: string): void {
  const d = join(home, 'doctor-stubs');
  if (!existsSync(d)) return;
  for (const f of readdirSync(d)) {
    copyFileSync(join(d, f), join(home, '.local', 'bin', f));
    chmodSync(join(home, '.local', 'bin', f), 0o755);
  }
}

/** `ccrc-installFixture.ts`'s `runInstall`, copied unchanged (minus the
 *  `umask`/`from` options this file's tests never reach for). */
function runInstall(home: string, args: string[] = ['install'],
  extraEnv: NodeJS.ProcessEnv = {},
  opts: { omit?: string[]; stubs?: Record<string, string>; manager?: boolean } = {}): Result {
  const env = { ...ccrcEnv(home, opts.omit ?? []), ...extraEnv };
  replantDoctorStubs(home);
  if (opts.manager === true) {
    // Wave 6: a box WITH a user manager. `_svc_have_user_manager` asks `systemctl --user show-environment`, which the base
    // stub above refuses (exit 90); this front answers it and hands every other argv to the base stub.
    const bin = join(home, '.local', 'bin');
    renameSync(join(bin, 'systemctl'), join(bin, '.systemctl-base'));
    writeFileSync(join(bin, 'systemctl'),
      '#!/bin/sh\n[ "$1" = --user ] && [ "$2" = show-environment ] && { echo "HOME=$HOME"; exit 0; }\n'
      + `exec "${bin}/.systemctl-base" "$@"\n`, { mode: 0o755 });
  }
  for (const [name, body] of Object.entries(opts.stubs ?? {})) {
    writeFileSync(join(home, '.local', 'bin', name), body, { mode: 0o755 });
  }
  // Wave 9 R10d: on the FINAL env, as `ccrc-install-*.test.ts`'s runner does.
  assertNoRealTool(env, home);
  const ccrc = ccrcIn(treeRoot(home));
  countInstallerRun(args);
  const r = spawnSync(BASH, [ccrc, ...args], { env, encoding: 'utf8' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** A PRE-EXISTING `~/.ccrc/graphify-venv/bin/{python,graphify}` — the venv
 *  seam `_inst_graphify_engine` skips `python3 -m venv` for. `python` is a
 *  fake that logs its argv (standing in for `pip install`, since the real
 *  step always execs `$venv/bin/python -m pip install …`) and `graphify` is a
 *  fake that answers `--version` with whatever version this test wants the
 *  venv to already be converged to. */
// D-1243: the always-on block the read rule is assembled FROM. It is read out
// of the pinned venv's package rather than vendored (the rule
// `install-graphify-skill.sh`'s header states for the skill), so the fixture
// has to carry a package for the resolver to find — and the fixture's `python`
// has to answer the one probe that resolves it.
const ALWAYS_ON_FIXTURE = [
  '## graphify',
  '',
  'This project has a knowledge graph at graphify-out/.',
  '',
  'Rules:',
  '- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists.',
  '- After modifying code, run `graphify update .` to keep the graph current.',
  '',
].join('\n');

// THE SAME DIRECTORY `ccrcEnv` points `CCRC_GRAPHIFY_PKG` at. D-1244: this
// helper first planted a package under the venv, which the env override then
// shadowed — so the block a test wrote was never the block the step read, and
// every D-1244 case failed for a fixture reason. One package dir, one override,
// one place a test can rewrite the shipped block.
function fakePkgDir(home: string): string {
  return path.join(home, 'fixture-graphify-pkg');
}

function plantFakeVenv(home: string, version = '0.9.9'): string {
  const bin = path.join(home, '.ccrc', 'graphify-venv', 'bin');
  mkdirSync(bin, { recursive: true });
  const pkg = fakePkgDir(home);
  mkdirSync(path.join(pkg, 'always_on'), { recursive: true });
  writeFileSync(path.join(pkg, 'always_on', 'claude-md.md'), ALWAYS_ON_FIXTURE);
  writeFileSync(path.join(bin, 'python'),
    `#!/bin/sh\necho "$@" >> "$HOME/venv-python-calls"\n`
    + `case "$*" in *"import graphify"*) echo "${pkg}" ;; esac\nexit 0\n`, { mode: 0o755 });
  // the env override names this same dir, so the probe and the override agree
  writeFileSync(path.join(bin, 'graphify'),
    `#!/bin/sh\n[ "$1" = --version ] && { echo "graphify ${version}"; exit 0; }\nexit 0\n`,
    { mode: 0o755 });
  return bin;
}

describe('ccrcEnv: containment (wave 9 R10d)', () => {
  it('ccrcEnv hands out no env under which a real ssh, scp, systemctl, systemd-run, launchctl, tmux, gh or curl can run, and no real user bus (wave 9 R10d)', () => {
    const home = mkTmp('ccrc-graphify-contained-');
    expect(() => assertNoRealTool(ccrcEnv(home), home)).not.toThrow();
  });
});

/** Wave 6: the `systemd-run` of a box with a user manager — records every argv, starts nothing, answers 0. */
const RUN_RECORDER = '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$HOME/gfx-run-calls"\nexit 0\n';
const runCalls = (home: string): string[] => {
  const f = path.join(home, 'gfx-run-calls');
  return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
};
const MARKER = (home: string): string => path.join(home, '.ccrc', 'graphify-venv.building');
const VALUES = (home: string): string => path.join(home, '.ccrc', 'graphify-venv.env');
/** Fix round 2 (F1'): the `systemd-run` of a systemd 249 box (Ubuntu 22.04, on the install's floor). It refuses the name-only
 *  `--setenv=NAME`, which only 250 and later understand, and reads the `-p EnvironmentFile=` it is given as the manager
 *  would: it keeps a copy of the file and its mode. */
const RUN_249 = [
  '#!/bin/sh',
  'printf \'%s\\n\' "$*" >> "$HOME/gfx-run-calls"',
  'prev=',
  'for a in "$@"; do',
  '  case "$a" in --setenv=*=*) ;; --setenv=*) echo "Failed to parse environment assignment: $a" >&2; exit 1 ;; esac',
  '  if [ "$prev" = -p ]; then case "$a" in EnvironmentFile=*) f="${a#EnvironmentFile=}"',
  '    cp "$f" "$HOME/gfx-envfile" || exit 1; stat -c %a "$f" > "$HOME/gfx-envfile-mode" || exit 1 ;; esac; fi',
  '  prev="$a"',
  'done',
  'exit 0',
].join('\n') + '\n';
/** How systemd reads an EnvironmentFile= (src/basic/env-file.c, `parse_env_file_internal`): a key, `=`, then single-quoted
 *  (literal), double-quoted (`\` unescapes `"`, `\`, `` ` `` and `$`) and bare runs; a closing quote returns to the
 *  pre-value state, so adjacent quoted runs join, and a bare run loses its trailing blanks. */
const readEnvFile = (text: string): Record<string, string> => {
  const out: Record<string, string> = {};
  let s = 'preKey', key = '', val = '';
  const push = (): void => { if (key !== '') out[key] = val; key = ''; val = ''; s = 'preKey'; };
  for (const c of text + '\n') {
    if (s === 'preKey') { if (c === '#' || c === ';') s = 'comment'; else if (!/\s/.test(c)) { key = c; s = 'key'; } }
    else if (s === 'key') { if (c === '=') s = 'preValue'; else if (c === '\n') { key = ''; s = 'preKey'; } else key += c; }
    else if (s === 'preValue') {
      if (c === '\n') push(); else if (c === '\'') s = 'sq'; else if (c === '"') s = 'dq'; else if (c === '\\') s = 'valueEsc';
      else if (!/[ \t]/.test(c)) { val += c; s = 'value'; }
    } else if (s === 'value') { if (c === '\n') { val = val.replace(/[ \t]+$/, ''); push(); } else if (c === '\\') s = 'valueEsc'; else val += c; }
    else if (s === 'valueEsc') { if (c !== '\n') val += c; s = 'value'; }
    else if (s === 'sq') { if (c === '\'') s = 'preValue'; else val += c; }
    else if (s === 'dq') { if (c === '"') s = 'preValue'; else if (c === '\\') s = 'dqEsc'; else val += c; }
    else if (s === 'dqEsc') { if ('"\\`$'.includes(c)) val += c; else if (c !== '\n') val += `\\${c}`; s = 'dq'; }
    else if (c === '\n') s = 'preKey';   // comment
  }
  return out;
};
/** Every name `_ge_job_env` lists, plus every `PIP_*` the runner itself exports, unset: a case sets only its own. */
const NET_NAMES = ['http_proxy', 'https_proxy', 'no_proxy', 'all_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'ALL_PROXY',
  'REQUESTS_CA_BUNDLE', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'CURL_CA_BUNDLE'];
const noNetEnv = (): NodeJS.ProcessEnv => Object.fromEntries(
  [...NET_NAMES, ...Object.keys(process.env).filter((k) => k.startsWith('PIP_'))].map((k) => [k, undefined]));

describe('ccrc install: graphify engine step', () => {
  it('a ready engine (the venv answers the pin, no marker) is stamped and starts no job, no pip', () => {
    const home = freshBox('ccrc-inst-gfx-');
    plantFakeVenv(home);
    runInstall(home, ['install'], {}, { manager: true, stubs: { 'systemd-run': RUN_RECORDER } });
    const py = path.join(home, 'venv-python-calls');   // the fake python logs every argv, the skill's package probe included
    expect(existsSync(py) ? readFileSync(py, 'utf8') : '', 'a ready venv was pip-installed into again').not.toContain('pip install');
    expect(existsSync(path.join(home, 'gfx-run-calls')), 'a ready venv started a build job').toBe(false);
    expect(readFileSync(path.join(home, '.ccrc', 'graphify.pin'), 'utf8')).toBe('0.9.9\n');
  });

  it('a venv whose engine is not the pin starts a build job instead of dying the install (wave 6)', () => {
    const home = freshBox('ccrc-inst-gfx-bad-');
    plantFakeVenv(home, '0.9.50');
    writeFileSync(path.join(home, '.ccrc', 'graphify.pin'), '0.9.50\n');
    const r = runInstall(home, ['install'], {}, { manager: true, stubs: { 'systemd-run': RUN_RECORDER } });
    expect(r.stderr).not.toContain('did not converge');
    expect(runCalls(home), 'one build job for a venv at the wrong version').toHaveLength(1);
    expect(existsSync(path.join(home, '.ccrc', 'graphify.pin')), 'the old pin stamp stands over a venv about to change').toBe(false);
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-server-');
    plantFakeVenv(home);
    runInstall(home, ['install', '--role', 'server']);
    expect(existsSync(path.join(home, '.ccrc', 'graphify.pin'))).toBe(false);
  });
});

// Effortless install wave 6 (task 3): the engine's venv is built by a background job, never on the install path. The
// job is `ccd/graphify-engine-build.sh`, started by `_inst_graphify_bg` (`ccd/lib/ccrc-graphify-engine.sh`), which owns the
// marker `~/.ccrc/graphify-venv.building`. A box here HAS a user manager (`manager: true`) and a `systemd-run` that records.
describe('ccrc install: the engine builds in the background (wave 6)', { timeout: scaled(120_000) }, () => {
  const install = (home: string, extra: { stubs?: Record<string, string> } = {}): Result =>
    runInstall(home, ['install'], {}, { manager: true, stubs: { 'systemd-run': RUN_RECORDER, ...(extra.stubs ?? {}) } });
  const unitOf = (home: string): string => /^unit=(.*)$/m.exec(readFileSync(MARKER(home), 'utf8'))![1]!;

  itInstalls(1)('install returns before the venv exists, with one marker and one transient unit started', () => {
    const home = freshBox('ccrc-inst-gfx-bg-');
    const r = install(home);
    expect(r.stdout).toMatch(/install: graphify: the engine build started in the background \(ccrc-graphify-engine-/);
    expect(existsSync(path.join(home, '.ccrc', 'graphify-venv')), 'the venv was built on the install path').toBe(false);
    expect(existsSync(path.join(home, '.ccrc', 'graphify.pin')), 'a pin was stamped for an engine that is not built').toBe(false);
    const marker = readFileSync(MARKER(home), 'utf8');
    expect(marker).toMatch(/^unit=ccrc-graphify-engine-\d{8}T\d{6}Z$/m);
    expect(marker).toContain(`log=${path.join(home, '.ccrc', 'graphify-venv.log')}`);
    const calls = runCalls(home);
    expect(calls, 'exactly one transient unit').toHaveLength(1);
    expect(calls[0]).toMatch(/--user --unit ccrc-graphify-engine-\d{8}T\d{6}Z --collect /);
    expect(calls[0]).toMatch(/ bash \S+\/ccd\/graphify-engine-build\.sh \S+\/\.ccrc\/graphify-venv 0\.9\.9 \S+\/graphify-venv\.building \S+\/graphify-venv\.log graphifyy==0\.9\.9$/);
    // the PATH link half still ran: a link to the path the venv will have, not degraded
    const link = path.join(home, '.local', 'bin', 'graphify');
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe(path.join(home, '.ccrc', 'graphify-venv', 'bin', 'graphify'));
  });

  itInstalls(2)('a second install while the build runs starts no second job and leaves the link converged', () => {
    const home = freshBox('ccrc-inst-gfx-bg2-');
    install(home);
    const r2 = install(home);   // the base systemctl stub answers `is-active` active for a unit nobody marked otherwise
    expect(runCalls(home), 'a second job was started over a live one').toHaveLength(1);
    expect(r2.stdout).toMatch(/install: graphify: the engine is building in the background \(ccrc-graphify-engine-/);
    expect(r2.stdout).toContain('install: graphify: graphify on $PATH already points at the pinned venv');   // not degraded to "points nowhere"
    expect(r2.stderr).not.toMatch(/symlink whose target this box cannot reach/);
  });

  itInstalls(2)('a marker whose job is gone makes the next install remove the venv and start again', () => {
    const home = freshBox('ccrc-inst-gfx-bgdead-');
    install(home);
    const venv = path.join(home, '.ccrc', 'graphify-venv');
    mkdirSync(path.join(venv, 'bin'), { recursive: true });
    writeFileSync(path.join(venv, 'bin', 'half-built'), 'x');
    writeFileSync(path.join(home, `fixture-unit-${unitOf(home)}`), 'inactive\n');   // the base stub's is-active reads this
    const r2 = install(home);
    expect(r2.stdout).toMatch(/the engine build's job is gone/);
    expect(existsSync(path.join(venv, 'bin', 'half-built')), 'the half-built venv survived').toBe(false);
    expect(runCalls(home), 'a fresh job after the dead one').toHaveLength(2);
    expect(existsSync(MARKER(home))).toBe(true);
  });

  itInstalls(1)('the unit reads the caller\'s proxy, pip and CA variables from a 0600 values file, byte for byte, on systemd 249, and nothing else of its environment', () => {
    const home = freshBox('ccrc-inst-gfx-bgenv-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(VALUES(home), 'STALE_FROM_A_DEAD_START=1\n', { mode: 0o644 });   // a dead start's file: replaced, not reused
    const proxy = 'http://user:p%a#s"s\\w o\'rd@proxy.example.invalid:3128/';   // %, #, ", \, a space and a '
    const index = 'https://index.example.invalid/simple';
    const ca = '/etc/ssl/example.invalid/ca bundle.pem';
    const r = runInstall(home, ['install'], {
      ...noNetEnv(), https_proxy: proxy, PIP_INDEX_URL: index, SSL_CERT_FILE: ca, CCRC_TEST_UNRELATED_SECRET: 'x',
    }, { manager: true, stubs: { 'systemd-run': RUN_249 } });
    expect(r.stdout, r.stderr).toMatch(/install: graphify: the engine build started in the background \(ccrc-graphify-engine-/);
    const call = runCalls(home)[0]!;
    expect(call).toContain(`-p EnvironmentFile=${VALUES(home)} bash `);
    expect(call.match(/--setenv=[A-Za-z_]+/g), 'only PATH rides argv').toEqual(['--setenv=PATH']);
    for (const v of ['proxy.example.invalid', 'index.example.invalid', 'ca bundle', 'CCRC_TEST_UNRELATED_SECRET']) {
      expect(call, `${v} reached the argv`).not.toContain(v);
    }
    expect(readFileSync(path.join(home, 'gfx-envfile-mode'), 'utf8').trim(), 'the values file is not 0600').toBe('600');
    expect(readEnvFile(readFileSync(path.join(home, 'gfx-envfile'), 'utf8')), 'the unit\'s environment, as systemd reads it')
      .toEqual({ https_proxy: proxy, PIP_INDEX_URL: index, SSL_CERT_FILE: ca });
    expect(readFileSync(MARKER(home), 'utf8')).toContain(`env=${VALUES(home)}\n`);   // the job removes the file it names
  });

  itInstalls(1)('a refused systemd-run leaves neither the marker nor the values file', () => {
    const home = freshBox('ccrc-inst-gfx-bgenvno-');
    const r = runInstall(home, ['install'], { ...noNetEnv(), https_proxy: 'http://proxy.example.invalid:3128/' },
      { manager: true, stubs: { 'systemd-run': '#!/bin/sh\nexit 1\n' } });
    expect(r.stderr).toContain('install: graphify: could not start the engine build');
    expect(existsSync(MARKER(home)), 'the marker outlived a refused start').toBe(false);
    expect(existsSync(VALUES(home)), 'the values file outlived a refused start').toBe(false);
  });

  itInstalls(2)('a marker whose pid is a live unrelated process is a dead job: the next install starts again', () => {
    const home = freshBox('ccrc-inst-gfx-bgpid-');
    install(home);
    const other = spawnSync(BASH, ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' });
    const pid = other.stdout.trim();
    try {
      writeFileSync(MARKER(home), `pid=${pid}\nlog=x\n`);
      const r2 = install(home);
      expect(r2.stdout).toMatch(/the engine build's job is gone/);
      expect(runCalls(home), 'a fresh job after the unrelated pid').toHaveLength(2);
    } finally {
      try { process.kill(Number(pid)); } catch { /* already gone */ }
    }
  });

  itInstalls(1)('the graphify skill step waits for the engine instead of dying, and still places the installer the job runs', () => {
    const home = freshBox('ccrc-inst-gfx-bgskill-');
    const r = install(home);
    expect(r.stderr).not.toMatch(/install-graphify-skill\.sh refused/);
    expect(r.stdout).toContain('install: graphify: skill waits for the engine build; the build installs it when it finishes');
    expect(existsSync(path.join(home, '.cc-sessions', 'install-graphify-skill.sh'))).toBe(true);
  });

  itInstalls(2)('the kit step leaves the graphify skill out while the engine builds, and the next install adds it', () => {
    const home = freshBox('ccrc-inst-gfx-bgkit-');
    const r = install(home);
    expect(r.stderr).not.toMatch(/the ccrc package names/);
    expect(r.stdout).toContain('install: kit: the graphify skill is left out of the ccrc package while the engine is not ready');
    const root = path.join(home, '.cc-sessions', 'kit', 'ccrc');
    const v1 = readFileSync(path.join(root, 'current'), 'utf8').trim();
    expect(existsSync(path.join(root, v1, 'skills', 'ccrc-worker'))).toBe(true);
    expect(existsSync(path.join(root, v1, 'skills', 'graphify'))).toBe(false);
    mkdirSync(path.join(home, '.cc-sessions', 'graphify-skill'), { recursive: true });   // what the finished build places
    writeFileSync(path.join(home, '.cc-sessions', 'graphify-skill', 'SKILL.md'), 'x\n');
    install(home);
    const v2 = readFileSync(path.join(root, 'current'), 'utf8').trim();
    expect(v2).not.toBe(v1);
    expect(existsSync(path.join(root, v2, 'skills', 'graphify', 'SKILL.md'))).toBe(true);
  });

  describe('the job itself (ccd/graphify-engine-build.sh, run in the foreground)', () => {
    const SCRIPT = path.join(REPO, 'ccd', 'graphify-engine-build.sh');
    const PY = realPath('python3');
    const haveVenv = spawnSync(PY, ['-c', 'import ensurepip, venv'], { encoding: 'utf8' }).status === 0;
    /** A local wheel of a `graphifyy` whose console script `graphify` answers `--version` with `graphify <pin>`. */
    const writeWheel = (dir: string, pin: string): void => {
      mkdirSync(dir, { recursive: true });
      const prog = [
        'import sys, zipfile',
        'd, v = sys.argv[1], sys.argv[2]',
        'di = "graphifyy-%s.dist-info" % v',
        'files = {',
        '  "graphifyy_stub/__init__.py": "import sys\\ndef main():\\n    if \\"--version\\" in sys.argv: print(\\"graphify %s\\")\\n" % v,',
        '  di + "/METADATA": "Metadata-Version: 2.1\\nName: graphifyy\\nVersion: %s\\n" % v,',
        '  di + "/WHEEL": "Wheel-Version: 1.0\\nGenerator: t\\nRoot-Is-Purelib: true\\nTag: py3-none-any\\n",',
        '  di + "/entry_points.txt": "[console_scripts]\\ngraphify = graphifyy_stub:main\\n",',
        '}',
        'files[di + "/RECORD"] = "".join(n + ",,\\n" for n in files) + di + "/RECORD,,\\n"',
        'with zipfile.ZipFile("%s/graphifyy-%s-py3-none-any.whl" % (d, v), "w") as z:',
        '  for n, c in files.items(): z.writestr(n, c)',
      ].join('\n');
      execFileSync(PY, ['-I', '-c', prog, dir, pin]);
    };
    const runJob = (home: string, links: string, pin = '0.9.9', spec = `graphifyy==${pin}`): Result => {
      const r = spawnSync(BASH, [SCRIPT, path.join(home, '.ccrc', 'graphify-venv'), pin, MARKER(home), path.join(home, '.ccrc', 'graphify-venv.log'), spec], {
        env: { PATH: process.env['PATH'] ?? '', HOME: home, PIP_NO_INDEX: '1', PIP_FIND_LINKS: links, PIP_DISABLE_PIP_VERSION_CHECK: '1' },
        encoding: 'utf8',
      });
      return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
    };
    const jobHome = (prefix: string): string => {
      const home = mkTmp(prefix);
      mkdirSync(path.join(home, '.ccrc'), { recursive: true });
      writeFileSync(MARKER(home), 'unit=ccrc-graphify-engine-x\nlog=x\n');
      return home;
    };

    it('the job removes the values file its marker names before any step can fail', () => {
      const home = mkTmp('ccrc-gfx-jobenv-');
      mkdirSync(path.join(home, '.ccrc'), { recursive: true });
      writeFileSync(VALUES(home), 'https_proxy=\'x\'\n', { mode: 0o600 });
      writeFileSync(MARKER(home), `unit=ccrc-graphify-engine-x\nlog=x\nenv=${VALUES(home)}\n`);
      const bin = path.join(home, 'bin');
      mkdirSync(bin);
      writeFileSync(path.join(bin, 'python3'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });   // the venv step fails at once
      const r = spawnSync(BASH, [SCRIPT, path.join(home, '.ccrc', 'graphify-venv'), '0.9.9', MARKER(home),
        path.join(home, '.ccrc', 'graphify-venv.log'), 'graphifyy==0.9.9'],
      { env: { PATH: `${bin}:${process.env['PATH'] ?? ''}`, HOME: home }, encoding: 'utf8' });
      expect(r.status).toBe(1);
      expect(existsSync(VALUES(home)), 'the values file outlived the job').toBe(false);
      expect(existsSync(MARKER(home)), 'a failed build removed its marker').toBe(true);
    });

    // Both cases need a python3 that can build a venv with pip (ensurepip); a box without it skips them.
    it.skipIf(!haveVenv)('the built venv runs: graphify --version reports the pin, pyvenv.cfg names the final path, the marker is gone', () => {
      const home = jobHome('ccrc-gfx-job-');
      const links = path.join(home, 'wheels');
      writeWheel(links, '0.9.9');
      const r = runJob(home, links);
      const log = readFileSync(path.join(home, '.ccrc', 'graphify-venv.log'), 'utf8');
      expect(r.code, log).toBe(0);
      const venv = path.join(home, '.ccrc', 'graphify-venv');
      const v = spawnSync(path.join(venv, 'bin', 'graphify'), ['--version'], { encoding: 'utf8' });
      expect(v.status).toBe(0);
      expect(v.stdout).toContain('0.9.9');
      expect(readFileSync(path.join(venv, 'pyvenv.cfg'), 'utf8')).toContain(venv);
      expect(existsSync(MARKER(home)), 'the marker outlived a finished build').toBe(false);
      expect(readFileSync(path.join(home, '.ccrc', 'graphify.pin'), 'utf8')).toBe('0.9.9\n');
    });

    it.skipIf(!haveVenv)('an engine that answers another version than the pin fails the build, leaves the marker and stamps no pin', () => {
      const home = jobHome('ccrc-gfx-jobwrongver-');
      const links = path.join(home, 'wheels');
      writeWheel(links, '0.9.8');
      const r = runJob(home, links, '0.9.9', 'graphifyy==0.9.8');
      expect(r.code).toBe(1);
      expect(readFileSync(path.join(home, '.ccrc', 'graphify-venv.log'), 'utf8')).toMatch(/FAILED: graphify --version reports '0\.9\.8' but the pin is 0\.9\.9/);
      expect(existsSync(MARKER(home)), 'a wrong-version build removed its marker').toBe(true);
      expect(existsSync(path.join(home, '.ccrc', 'graphify.pin'))).toBe(false);
    });

    it.skipIf(!haveVenv)('a failed build names the failure in its log, exits 1 and LEAVES the marker', () => {
      const home = jobHome('ccrc-gfx-jobfail-');
      const empty = path.join(home, 'no-wheels');
      mkdirSync(empty, { recursive: true });
      const r = runJob(home, empty);
      expect(r.code).toBe(1);
      expect(readFileSync(path.join(home, '.ccrc', 'graphify-venv.log'), 'utf8')).toMatch(/graphify-engine-build: .* FAILED: pip install graphifyy==0\.9\.9 failed/);
      expect(existsSync(MARKER(home)), 'a failed build removed its marker').toBe(true);
      expect(existsSync(path.join(home, '.ccrc', 'graphify.pin'))).toBe(false);
    });
  });
});

// Bundles-3 task 2: the engine library sourced alone (`ccd/lib/ccrc-graphify-engine.sh`), `_ge_job_env` and `_ge_start`'s unit arm.
// `_svc_have_user_manager` lives in ccd/ccrc, so each snippet defines its own stub.
describe('the engine library, sourced (bundles-3)', () => {
  const LIB = path.join(REPO, 'ccd', 'lib', 'ccrc-graphify-engine.sh');
  const GREP = realPath('grep');
  const START = 'CCD_OS=linux; _svc_have_user_manager() { return 0; }\n'
    + '_ge_start "$HOME/v" 0.9.9 "$HOME/.ccrc/graphify-venv.building" "$HOME/log" /x/script graphifyy==0.9.9; exit $?\n';
  const box = (prefix: string): { home: string; bin: string } => {
    const home = mkTmp(prefix);
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const bin = path.join(home, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'systemd-run'), RUN_RECORDER, { mode: 0o755 });
    writeFileSync(path.join(bin, 'systemctl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    return { home, bin };
  };
  const sh = (b: { home: string; bin: string }, snippet: string, env: Record<string, string> = {}, flags: string[] = []) => {
    const r = spawnSync(BASH, [...flags, '-c', `. "${LIB}"\n${snippet}`], {
      env: { PATH: `${b.bin}:${process.env['PATH'] ?? ''}`, HOME: b.home, ...env }, encoding: 'buffer',
    });
    return { code: r.status ?? -1, out: r.stdout ?? Buffer.alloc(0), err: (r.stderr ?? Buffer.alloc(0)).toString('latin1') };
  };

  // Linux only (review 5659, F6): macOS has no /dev/full, so there the redirection fails before the function runs and the
  // case would pass without `|| return 1`.
  itLinux('_ge_job_env returns non-zero when a write fails', () => {
    const b = box('ccrc-gfx-lib-full-');
    const r = sh(b, '_ge_job_env > /dev/full; exit $?', { https_proxy: 'http://p.example.invalid:3128/' });
    expect(r.code, r.err).not.toBe(0);
  });

  it('a values file that cannot be written leaves no file, no marker and starts no unit', () => {
    const b = box('ccrc-gfx-lib-envfail-');
    const r = sh(b, '_ge_job_env() { echo "https_proxy=\'x\'"; return 1; }\n' + START);
    expect(r.code, r.err).toBe(1);
    expect(existsSync(VALUES(b.home)), 'the values file was left').toBe(false);
    expect(existsSync(MARKER(b.home)), 'a marker was written').toBe(false);
    expect(runCalls(b.home), 'a unit was started').toEqual([]);
  });

  it('a failed marker write leaves no values file and no marker, and starts no unit', () => {
    const b = box('ccrc-gfx-lib-markfail-');
    mkdirSync(path.join(b.home, '.ccrc', 'graphify-venv.building.tmp'));   // the write of the marker's tmp file fails
    const r = sh(b, START, { https_proxy: 'http://p.example.invalid:3128/' });
    expect(r.code, r.err).toBe(1);
    expect(existsSync(VALUES(b.home)), 'the values file was left').toBe(false);
    expect(existsSync(MARKER(b.home)), 'a marker was written').toBe(false);
    expect(runCalls(b.home), 'a unit was started').toEqual([]);
  });

  it('a trace (bash -x) of the start never shows a value', () => {
    const b = box('ccrc-gfx-lib-trace-');
    const secret = 'http://user:TRACE-SECRET-4711@proxy.example.invalid:3128/';
    const r = sh(b, START, { https_proxy: secret }, ['-x']);
    expect(r.code, r.err).toBe(0);
    expect(r.err, 'the proxy value reached the trace').not.toContain('TRACE-SECRET-4711');
    expect(readFileSync(VALUES(b.home), 'utf8')).toContain('TRACE-SECRET-4711');   // and the file does hold it
  });

  it('a value that is not UTF-8 is written unchanged (the residual: systemd refuses such a file)', () => {
    const b = box('ccrc-gfx-lib-bytes-');
    const r = sh(b, 'https_proxy=$\'a\\xffb\'; export https_proxy; _ge_job_env');
    expect(r.code, r.err).toBe(0);
    expect(r.out.equals(Buffer.concat([Buffer.from('https_proxy=\'a'), Buffer.from([0xff]), Buffer.from('b\'\n')]))).toBe(true);
  });

  itLinux('the values file is 0600 and empty at the moment it is created, before any value is written', () => {
    const b = box('ccrc-gfx-lib-mode-');
    writeFileSync(path.join(b.bin, 'grep'), [
      '#!/bin/sh',
      'f="$HOME/.ccrc/graphify-venv.env"',
      'if [ -e "$f" ] && [ ! -e "$HOME/grep-seen" ]; then printf \'%s %s\\n\' "$(stat -c %a "$f")" "$(stat -c %s "$f")" > "$HOME/grep-seen"; fi',
      `exec ${GREP} "$@"`,
    ].join('\n') + '\n', { mode: 0o755 });
    const r = sh(b, `umask 022\n${START}`, { https_proxy: 'http://p.example.invalid:3128/' });
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(path.join(b.home, 'grep-seen'), 'utf8').trim(), 'mode and size when the file was created').toBe('600 0');
  });

  it('_ge_job_alive reads a pid marker\'s live build script as alive under a narrow COLUMNS', () => {
    const b = box('ccrc-gfx-lib-cols-');
    const dir = path.join(b.home, 'a-long-directory-name-to-pass-ten-columns');
    mkdirSync(dir);
    const script = path.join(dir, 'graphify-engine-build.sh');
    writeFileSync(script, 'sleep 30\ntrue\n');
    const child = spawn(BASH, [script], { detached: true, stdio: 'ignore' });
    try {
      writeFileSync(MARKER(b.home), `pid=${child.pid}\nlog=x\n`);
      const r = sh(b, `_ge_job_alive "${MARKER(b.home)}"; exit $?`, { COLUMNS: '10' });
      expect(r.code, r.err).toBe(0);
    } finally {
      try { process.kill(-child.pid!); } catch { /* already gone */ }
    }
  });
});

// D-996/D' (graphify Task 4): the install-side half of the exclude writer.
// `makeFixtureRepo` is exported — Task 10 uses it too, for the doctor check
// this same writer is a precondition for.
/** A real, minimal git repo with one commit — real enough for
 *  `_inst_graph_excludes` to walk (it calls `git -C "$d" rev-parse
 *  --is-inside-work-tree` and `--git-common-dir`) and for a worktree to be
 *  added off it. */
export function makeFixtureRepo(home: string, rel: string): string {
  const d = join(home, rel);
  mkdirSync(d, { recursive: true });
  execFileSync('git', ['init', '-q', d]);
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  writeFileSync(join(d, 'a.py'), 'x = 1\n');
  execFileSync('git', ['-C', d, 'add', '.'], { env });
  execFileSync('git', ['-C', d, 'commit', '-qm', 'init'], { env });
  return d;
}

describe('ccrc install: the default noise list (_inst_graph_noise, D-1160)', () => {
  it('converges ccrc\'s own footprint into ~/.ccrc/graph-noise/_default.list', () => {
    // ccrc's tooling writes `.remember/`, `.superpowers/`, `.claude/` and a
    // `CLAUDE.local.md` into every repo a session touches. The sweep's corpus
    // guard then held those untracked files against the repo and refused its
    // build for ever — 186 of the reference fleet's 304 breach paths, and five
    // repos blocked by nothing but ccrc's own mess. This list is how ccrc stops
    // poisoning corpora it does not own.
    const home = freshBox('ccrc-inst-gfx-noise-');
    plantFakeVenv(home);
    // The default role, like every other test in this file: `--role fleet`
    // additionally prompts for the agent token and refuses on a non-tty, which
    // is a different refusal from the one under test. `both` runs the step.
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    const listed = readFileSync(join(home, '.ccrc', 'graph-noise', '_default.list'), 'utf8');
    for (const name of ['.claude/', '.remember/', '.superpowers/', 'CLAUDE.local.md']) {
      expect(listed, `${name} must be in the shipped default`).toContain(name);
    }
    // A '!' anywhere in this file refuses every build on the box (spec 3.6), so
    // the shipped list must never carry one — asserted here rather than trusted.
    expect(listed.split('\n').filter((l) => /^\s*!/.test(l)),
      "a '!' in the default would refuse every build on this box").toEqual([]);
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-noise-server-');
    plantFakeVenv(home);
    runInstall(home, ['install', '--role', 'server']);
    expect(existsSync(join(home, '.ccrc', 'graph-noise', '_default.list')),
      'a server box runs no sweep, so it is owed no noise list').toBe(false);
  });

  it('lands ATOMICALLY at 644, replacing a symlink rather than writing through it (D-1161)', () => {
    // The first draft used a bare `cp` after an unchecked `mkdir -p` and printed
    // "converged" whatever happened — the one install-time converger in this
    // file that bypassed `_inst_atomic`, while its own sibling on the deploy
    // lane used `install_atomic`. Two measurable differences, and both matter
    // here: the sweep timer reads this file every 15 minutes, so a non-atomic
    // write has a live reader; and `cp` writes THROUGH a symlink at the
    // destination instead of replacing it, which turns a planted link into a
    // write to wherever it points.
    const home = freshBox('ccrc-inst-gfx-noise-atomic-');
    plantFakeVenv(home);
    const dir = join(home, '.ccrc', 'graph-noise');
    mkdirSync(dir, { recursive: true });
    const decoy = join(home, 'decoy.list');
    writeFileSync(decoy, 'ORIGINAL\n');
    symlinkSync(decoy, join(dir, '_default.list'));
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(lstatSync(join(dir, '_default.list')).isSymbolicLink(),
      'the symlink was written through, not replaced').toBe(false);
    expect(readFileSync(decoy, 'utf8'), 'the write followed the link off-target').toBe('ORIGINAL\n');
    expect(statSync(join(dir, '_default.list')).mode & 0o777).toBe(0o644);
  });
});

describe('README: the graphify step enumeration is DERIVED, not remembered (D-1243)', () => {
  // The README calls itself the canonical system overview, and its graphify
  // paragraph said "four role-gated steps" for TWO deviations after the count
  // became five and then six — D-1160 added the noise list and D-1243 the
  // always-on rule, and neither updated the sentence. A previous review caught
  // the same class of staleness in the paragraph immediately below it. A prose
  // count that nothing checks is a comment, so this checks it.
  const ccrc = readFileSync(path.resolve(here, '../../ccd/ccrc'), 'utf8');
  const readme = readFileSync(path.resolve(here, '../..', MANUAL_PATH), 'utf8');
  const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

  const steps = (): string[] => {
    // D-3241 (W4 Task 4): `cmd_install`'s body no longer lists
    // the steps — it iterates `CCRC_INST_SPINE` through `_inst_step` — so the
    // scan reads the array, one step per line.
    const m = /^CCRC_INST_SPINE=\(([\s\S]*?)\n\)/m.exec(ccrc);
    if (m === null) throw new Error('ccd/ccrc has no CCRC_INST_SPINE array — re-derive this scan');
    return [...m[1]!.matchAll(/^\s*(_inst_graph(?:ify)?_\w+)\s*$/gm)].map((x) => x[1]!);
  };

  it('every graphify step in cmd_install is role-gated, and there are more than a couple', () => {
    const found = steps();
    expect(found.length, 'the cmd_install scan went vacuous').toBeGreaterThan(3);
    for (const fn of found) {
      const at = ccrc.indexOf(`\n${fn}() {`);
      expect(at, `${fn} is called by cmd_install but never defined`).toBeGreaterThan(-1);
      expect(ccrc.slice(at, at + 400),
        `${fn} is not gated off a server box, unlike every other graphify step`)
        .toMatch(/\[ "\$INST_ROLE" = server \] && return 0/);
    }
  });

  it("the README's count matches the number of steps that actually run", () => {
    const n = steps().length;
    // WHITESPACE-INSENSITIVE. The first draft embedded the paragraph's exact
    // line wrap, so re-flowing identical prose reddened the build — a guard
    // that punishes an editor for touching the file it exists to keep correct
    // trains people to delete it. Collapse whitespace, then match.
    const flat = readme.replace(/\s+/g, ' ');
    const m = flat.match(/provision it in (\w+) role-gated steps \(a server box has no rostered wrapper homes to graph, so all (\w+) skip there\)/);
    expect(m, "the README's graphify enumeration sentence moved or was reworded — re-derive this guard")
      .not.toBeNull();
    expect(m![1], `cmd_install runs ${n} graphify steps; the README says "${m![1]}"`).toBe(WORDS[n]);
    expect(m![2], 'the two counts in the same sentence disagree with each other').toBe(WORDS[n]);
  });

  it('the README documents the read side as it now is — hook, skill, PATH, counter, gate', () => {
    // The whole point of this plan, and the thing the canonical overview would
    // otherwise still describe as a block in somebody else's CLAUDE.md.
    //
    // THE TOKEN THAT WAS NOT ONE (D-1355). This test's ancestor asserted
    // `toMatch(/_inst_graph_always_on/)` — and after Task 4 the README's only
    // occurrence of that string sits INSIDE the name of the remover,
    // `_inst_graph_always_on_off`, so the assertion passed as a prefix of the
    // very word that proves the writer is gone. A README describing nothing
    // but the retired write side satisfied it, which is exactly the mutated
    // state spec §4's last row ("README describes the read side as a
    // `CLAUDE.md` block") exists to redden. Each token below is therefore
    // matched WHOLE via `toContain`, and each names a mechanism that only
    // exists on the read side: a substring of one of them cannot be a
    // survivor of the block this plan retired.
    expect(readme, 'the canonical overview never mentions querying the graph')
      .toMatch(/graphify query/);
    for (const token of [
      '_inst_graph_always_on_off',   // R0, the remover
      'SessionStart',                // R1, the card
      // …and the key the card actually writes, for the same measured reason
      // `graphReadCount` is below: `SessionStart` alone does NOT bind R1's
      // bullet — the README names that event twice outside this section (the
      // D-1245 history sentence and the presence hook), so the card could be
      // deleted whole with this loop still green. `additionalContext` is the
      // one field the card emits and nothing else in the file mentions.
      'additionalContext',
      'clause 12',                   // R2, the worker skill
      'graphify-path',               // R3, the doctor check
      'graphQueries',                // R4, the counter
      // AND its single tolerant reader, because `graphQueries` alone does NOT
      // bind R4's bullet: the R5 decline below it names the counter too ("a
      // `graphQueries` of 0"), legitimately, so deleting the bullet outright
      // left that token still present and this test still green — MEASURED,
      // which is why the sixth token is here. `graphReadCount` is named
      // nowhere else in the file, and it is the mechanism D-1251 shipped: one
      // reader for both chips, so an older server's omitted field cannot paint
      // an ignorant row as one that reported.
      'graphReadCount',
      // R5's two, for the same reason (D-1613). `graphGateDenials` is the
      // counter the gate keeps beside `graphQueries` — named nowhere else in
      // the file — and `graph-gate-off` is the operator's kill-switch file,
      // the one thing in the whole mechanism that has no writer in this tree
      // and therefore nothing but prose to tell an operator it exists. A
      // README that describes the gate without naming the file that turns it
      // off documents a switch nobody can find.
      'graphGateDenials',
      'graph-gate-off',
      // R6's two (D-1745). NOT `GRAPH_NUDGE_READ_RE`: that identifier is the
      // hook's own spelling of graphify's extension list, harvested from the
      // hook by `session-hook.test.ts` and pinned there — requiring it here
      // would make the README quote a shell variable name to stay green, and
      // the token would then be satisfied by a README that never says what
      // the nudge DOES. What the overview owes a reader is the mechanism's
      // name and its verb: `Read nudge` is what the paragraph is called, and
      // `nudged` is the word the card's own armed sentence uses for what
      // happens to a source read. A nudge the canonical overview does not
      // mention is a mechanism nobody can find — every session on the fleet
      // meets it, and the only place it is written down is the hook.
      //
      // WHAT THIS PAIR ACTUALLY BINDS, measured rather than assumed (the
      // D-1355 lesson two comments up): deleting the R6 paragraph whole
      // leaves BOTH tokens standing, because the hook bullet's stdout
      // sentence names the nudge too — so the pair binds the two mentions
      // together, not the paragraph. The paragraph itself is bound by the
      // anchored assertion below, which is the row that went red for that
      // deletion (1 failed / 56 passed).
      'Read nudge',
      'nudged',
    ]) {
      expect(readme, `the README never mentions ${token}`).toContain(token);
    }
    // R5 IS A DECISION THAT WAS TAKEN TWICE, and both halves have to survive an
    // edit. The spec asked for the DECLINE in writing ("Recorded so it is not
    // re-derived", §2 R5) for the reason the ledger exists: a decline nobody
    // wrote down is re-proposed by the next reader of the same design. The
    // operator then REVERSED it on R4's own reading (D-1613, 2026-09-05), and a
    // ruling nobody wrote down is re-litigated exactly as readily — the three
    // grounds are still good arguments, and the next reader who meets them with
    // no record of what answered them will make them again. So this pins BOTH,
    // in the same 240-character window the decline was pinned within: the
    // README records that the gate was BUILT, and it still carries the decline
    // as the history the ruling reversed.
    const flatReadme = readme.replace(/\s+/g, ' ');
    expect(flatReadme,
      'the README still records the PreToolUse speed bump only as declined — the ruling that ' +
      'built it is not written down, and an unrecorded reversal is re-litigated')
      .toMatch(/PreToolUse[\s\S]{0,240}?(built|ruling)/i);
    // ANCHORED on the same window, not the whole file: the bare word is
    // satisfied 470 lines away by an unrelated paragraph ("declined, not
    // forgotten", the unread bucket), so a whole-file /declined/ stayed green
    // with the R5 history deleted — measured, D-1691. The sliced guard in the
    // describe below caught it; this one now catches it on its own too.
    expect(flatReadme,
      'the README no longer says the gate was declined first — without that history the three ' +
      'grounds get re-derived as if nothing had ever answered them')
      .toMatch(/PreToolUse[\s\S]{0,240}?declined/i);
    // R6 IS THE OTHER HALF OF THE SAME RULING, and the half a reader gets
    // wrong by default. The gate denies; the nudge sitting beside it in the
    // same `PreToolUse` arm does NOT, and a README that documents "a Read
    // nudge" without saying so leaves every reader — and every operator
    // reading a complaint about a blocked session — to assume the gate's own
    // shape. The distinction is the ruling itself (`Edit` requires a prior
    // `Read`), so it has to survive an edit of the paragraph that carries it.
    // ANCHORED on the paragraph's own opener, in the same window idiom as the
    // two above, so the phrase cannot be satisfied from somewhere else in a
    // 2000-line file.
    expect(flatReadme,
      'the README describes the Read nudge without saying it is not a deny — the one thing ' +
      "that distinguishes it from the gate it sits beside, and the ruling's own reason")
      .toMatch(/Read nudge[\s\S]{0,600}?nudge, not a deny/i);
  });

  it('never again describes the read side as something ccrc writes into a CLAUDE.md (D-1245)', () => {
    // THE RULE THIS GUARD ENFORCES, in one sentence, so the next editor of
    // README.md does not trip it by accident: the README may say what D-1243
    // DID — past tense, and that history is the whole point of the paragraph
    // above — and may say that `_inst_graph_always_on_off` TAKES a block back;
    // what it may never say again is that ccrc, in the PRESENT tense, puts one
    // into a `CLAUDE.md`. Both patterns therefore hinge on a present-tense
    // verb, and neither fires on `converged`/`wrote`/`appended`/`planted`.
    //
    // DERIVED, not a spelling test. The second pattern was once written as a
    // bare `always_on/claude-md\.md` preceded by `into` — no verb at all — and
    // it matched the honest history sentence in the paragraph above, forcing a
    // choice between the guard and the record. A guard that forbids the truth
    // is a guard nobody can keep.
    const flat = readme.replace(/\s+/g, ' ');
    const NOW = /\b(converges|writes|installs|plants|puts)\b/.source;
    expect(flat, 'the README describes ccrc writing a read rule into a CLAUDE.md again')
      .not.toMatch(new RegExp(`${NOW}[^.]{0,140}\\b(block|read rule)\\b[^.]{0,140}CLAUDE\\.md`, 'i'));
    expect(flat, "the README says ccrc installs graphify's packaged block again")
      .not.toMatch(new RegExp(`${NOW}[^.]{0,140}always_on/claude-md\\.md`, 'i'));
  });
});

describe("R5's decline deferred to a reading nobody was told to take — it was taken (D-1365, D-1613)", () => {
  // THE GAP THIS CLOSES. §2 R5 declines the `PreToolUse` speed bump on three
  // grounds, and the third is CONDITIONAL ON A MEASUREMENT: "R4 makes adoption
  // measurable. Gate **after** the number says the card and the clause did not
  // move it — not before there is a number… Revisit with one week of R4 data."
  // The decline itself was recorded and pinned (the `PreToolUse …declined`
  // assertion above). The DATA it defers to had no retention mechanism at all:
  // `graphQueries` exists in `~/.cc-sessions/<id>.hookstate.json`, which the
  // hook rewrites on every event, and on the live `FleetSession` /
  // `~/.ccrc/state-cache.json` snapshot — nothing writes it to `coord.db`, to a
  // run row, to the ledger or to any series — and the hook resets it on every
  // `SessionStart` that is not a `resume` (D-1248), which for a dispatched
  // worker means per-wave, since dispatch `/clear`s the worker from wave 2 on.
  // "One week of R4 data" was therefore obtainable only by somebody sampling
  // chips before each reset, and no surface scheduled or recorded that act: a
  // criterion nobody can evaluate is the same shape as the state the spec
  // criticises three sections earlier ("5/5 homes converged was shape; this is
  // effect"). Both R5 texts now say how the figure is actually taken.
  //
  // AND THEN SOMEBODY TOOK IT (D-1613, 2026-09-05). The act this guard forced
  // both texts to state was performed two days after the read side deployed —
  // 4 graph queries fleet-wide, 10 of 18 live sessions still at `graphQueries`
  // 0 — recorded in the ledger each text names, and the operator ruled on that
  // reading: the gate is built. So the criterion is no longer the live half of
  // this pin; the RECORD is. A text that still defers to a reading nobody has
  // taken describes a decision this tree has already reversed, which is the
  // same staleness one step on, so each text must now name the entry the
  // reading was recorded under and that entry must be IN the ledger it names.
  // Everything else here is unchanged and still load-bearing: the premise is
  // still measured off the tree (nothing persists either counter, so the next
  // reading — the gate's own effect — is another sample), the destination is
  // still extracted and checked on disk, and the reset word is still
  // harvested from the hook.
  //
  // DERIVED THREE WAYS, so this is not a spelling test:
  //  1. THE PREMISE is measured off the tree. If somebody later persists the
  //     counter (the alternative the spec names — stamping a worker's
  //     `graphQueries` into its run row at wave close), the census case below
  //     reddens first and both R5 texts get re-derived against a series that
  //     then exists, instead of a sample.
  //  2. THE DESTINATION is EXTRACTED from each text and checked on disk,
  //     ledger heading and all — naming no file, a file that does not exist, or
  //     one with no `## Deviations found` to record the reading in, is red.
  //  3. THE RESET WORD is HARVESTED from the hook's own reset condition (the
  //     D-1363 idiom), so the day the hook exempts a different `SessionStart`
  //     source, a text still explaining the sample by `resume` goes red.
  //
  // SLICED, not whole-file. Both files name `graphQueries` and the plans
  // directory elsewhere, so a whole-file assertion would stay green with the
  // revisit criterion deleted — the hole D-1355 measured twice already.
  const readme = readFileSync(path.resolve(REPO, MANUAL_PATH), 'utf8');
  const spec = readFileSync(path.resolve(
    REPO, 'docs/superpowers/specs/2026-09-02-graphify-read-side-ccrc-level-design.md'), 'utf8');
  const hook = readFileSync(path.resolve(REPO, 'ccd/session-hook.sh'), 'utf8');

  /** Every doc carrying the R5 decline, with the bounds of the decline itself.
   *  Both `end` patterns are newline-anchored rather than `^…`/m so neither can
   *  match at offset 0 — on a slice that starts at its own heading, `/^## /m`
   *  matches the heading it was meant to stop at. */
  const R5: { label: string; text: string; start: RegExp; end: RegExp }[] = [
    {
      label: MANUAL_PATH, text: readme,
      start: /The `PreToolUse` speed bump/, end: /\n\*\*The sweep\.\*\*/,
    },
    {
      label: 'spec §2 R5', text: spec,
      start: /^### R5 —/m, end: /\n## /,
    },
  ];

  const sliceOf = (c: (typeof R5)[number]): string => {
    const at = c.text.search(c.start);
    expect(at, `${c.label} no longer carries the R5 decline where this guard looks — re-derive it`)
      .toBeGreaterThan(-1);
    const rest = c.text.slice(at);
    const end = rest.search(c.end);
    const body = end === -1 ? rest : rest.slice(0, end);
    expect(body.length, `${c.label}'s R5 section sliced to nothing — re-derive this guard`)
      .toBeGreaterThan(200);
    return body;
  };

  // BOTH counters, since D-1613: the gate's denials are the next reading, and
  // they are kept exactly the way the queries are — live state on the hookstate
  // the hook rewrites, carried onto `FleetSession`, and nowhere else. If either
  // one grows a third server-side site that PERSISTS it, the reading stops
  // being a sample and both R5 texts have to be re-derived against the series
  // that then exists.
  for (const field of ['graphQueries', 'graphGateDenials']) {
    it(`${field} lives only in the two live-state sites — the premise both texts state`, () => {
      const root = path.resolve(REPO, 'server/src');
      const hits = readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .filter((f) => readFileSync(path.join(root, f), 'utf8').includes(field))
        .map((f) => f.split(path.sep).join('/'))
        .sort();
      expect(hits,
        `a third server-side site now names ${field} — if it PERSISTS the count (a run row, ` +
        "coord.db, a log), R5's readings are a series rather than a sample and both R5 texts " +
        'must be re-derived against it')
        .toEqual(['fleet.ts', 'hookstate.ts']);
    });
  }

  for (const c of R5) {
    it(`${c.label}: the revisit criterion names an act, and the ledger it is recorded in exists`, () => {
      const body = sliceOf(c);
      const flat = body.replace(/\s+/g, ' ');
      expect(flat, `${c.label} no longer records the decline at all — re-derive this guard`)
        .toMatch(/declined/i);
      // WHAT is read: R4's own chip, the only rendered surface the count has.
      expect(flat,
        `${c.label} defers the gate to a number and names nothing to read it off — the ` +
        'act has no object')
        .toMatch(/`graph N` chips?/);
      // WHERE the reading is recorded, extracted and checked on disk.
      const dest = body.match(/docs\/superpowers\/plans\/[A-Za-z0-9._-]+\.md/);
      expect(dest,
        `${c.label} defers to "one week of R4 data" and names no file the reading is written ` +
        'into — the criterion states no act anybody performs, which is the gap D-1365 closed')
        .not.toBeNull();
      const destPath = path.resolve(REPO, dest![0]);
      expect(existsSync(destPath),
        `${c.label} says the reading is recorded in ${dest![0]}, which does not exist`).toBe(true);
      expect(readFileSync(destPath, 'utf8'),
        `${dest![0]} carries no "## Deviations found" ledger for the reading to land in`)
        .toContain('## Deviations found');
      // D-1613 — AND THE READING LANDED THERE. The act is done, so a text that
      // describes it in the future tense is describing a decision that has
      // already been reversed. Each text names the entry, and the entry is
      // read back out of the ledger the text itself pointed at: naming a
      // number that is not in that file is the same defect as naming a file
      // that does not exist, one turn later.
      expect(flat,
        `${c.label} says the reading is recorded in ${dest![0]} but never names the entry — the ` +
        'reader is sent to a ledger of some 200 deviations with nothing to look up')
        .toContain('D-1613');
      expect(readFileSync(destPath, 'utf8'),
        `${dest![0]} carries no D-1613 entry, so the reading ${c.label} points at is not there`)
        .toMatch(/\*\*D-1613\*\*/);
    });
  }

  it('the spec records the RULING as a section of its own, not a footnote to the decline', () => {
    // The decline stays (this guard's whole first half depends on it), so the
    // ruling cannot be a rewrite of it — it is a second section, and the slice
    // above deliberately spans both. Delete the heading and the built design
    // reads as an appendix to the argument against it: the next reader meets
    // the three grounds first and the answer to them as commentary.
    expect(spec, "the spec's `### R5 — built` section is gone — the decline is left standing as " +
      'the design of a gate this tree ships')
      .toMatch(/^### R5 — built\b/m);
    expect(spec, 'the spec no longer carries the decline the ruling reversed')
      .toMatch(/^### R5 — declined\b/m);
  });

  it('both R5 texts explain the sampling by the source the hook actually exempts (harvested)', () => {
    const m = hook.match(
      // D-1613 put the gate's denial counter on this same line (`gq=0; gd=0;`),
      // so what is pinned is the reset and the source it exempts, not how many
      // counters ride it.
      /if \[\[ "\$event" == SessionStart && "\$src" != ([a-z]+) \]\]; then gq=0;[^\n]*fi/);
    expect(m, "the hook's graphQueries reset moved or was rewritten — re-derive this guard")
      .not.toBeNull();
    for (const c of R5) {
      expect(sliceOf(c).replace(/\s+/g, ' '),
        `${c.label} explains why the number has to be sampled without naming \`${m![1]}\`, the ` +
        'one SessionStart source the hook does NOT reset the counter on')
        .toContain(m![1]!);
    }
  });
});

describe("README R1's freshness vocabulary is HARVESTED from the hook, not remembered (D-1363)", () => {
  // THE GAP THIS CLOSES. D-1340/D-1342 established the binding idiom for the
  // read side: a doc that quotes the card's words is harvested against
  // `ccd/session-hook.sh`'s own `fresh="…"` assignments, so a word the hook
  // stops printing reddens the doc that branches on it. That idiom was applied
  // to exactly two docs — `wave-lifecycle.md`'s graph-card paragraph
  // (`coordinator-skill.test.ts`) and worker clause 12
  // (`worker-skill.test.ts`) — and NOT to README.md, which CLAUDE.md
  // designates the canonical system overview and which quotes all four states
  // in its R1 bullet.
  //
  // MEASURED before it was written: replacing the README's `not an ancestor of
  // HEAD` with `built off a commit HEAD cannot reach`, and `freshness
  // unmeasured` with `freshness unknowable` — two cards the hook never prints
  // — left all five graphify-adjacent suites green (197/197). The README-side
  // guard above is a TOKEN census (`SessionStart`, `additionalContext`,
  // `clause 12`, …) and says nothing about card words, so the canonical
  // overview could describe a card that does not exist in the one direction
  // this branch had already fixed twice elsewhere.
  const hook = readFileSync(path.resolve(REPO, 'ccd/session-hook.sh'), 'utf8');
  const readme = readFileSync(path.resolve(REPO, MANUAL_PATH), 'utf8');

  /** Every freshness word the card can carry, harvested from the hook's own
   *  assignments and normalised over the count (`$behind commits behind HEAD`
   *  / `1 commit behind HEAD` → `behind HEAD`) — the twin of the harvests in
   *  `coordinator-skill.test.ts` and `worker-skill.test.ts`, deliberately
   *  copied rather than shared: those files pin their own docs and neither
   *  exports it, and a helper module extracted for three call sites would put
   *  the vocabulary one indirection away from the file that WRITES it. */
  const FRESHNESS = ((): string[] => {
    // D-1613 moved these assignments out of `_hook_graph_card` and into
    // `_hook_graph_measure`, which the card and the R5 search gate both read,
    // and the locals became `GM_*` globals with them. The harvest follows the
    // spelling — it threw the error below on the rename, which is the mechanism
    // working: a doc pinned to words the hook no longer prints is the failure.
    const vals = [...hook.matchAll(/\bGM_FRESH="([^"]+)"/g)].map((m) => m[1]!);
    if (vals.length < 4) throw new Error('ccd/session-hook.sh assigns fewer than the four ' +
      'freshness words this pin was written against — the card was rewritten, or this harvest is ' +
      'looking at the wrong file');
    return [...new Set(vals.map((v) => v.replace(/^(?:\$behind|\d+) commits? /, '')))];
  })();

  /** Every QUALIFIER the card can APPEND to a freshness word, harvested from
   *  the hook's own `fresh+=` sites. D-1369 — THE HARVEST ABOVE COULD NOT SEE
   *  D-1368 LAND. That change made a squash-merged graph read
   *  `fresh — same content as HEAD`, which is precisely the case the README
   *  went on promising would read `not an ancestor of HEAD`; the guard stayed
   *  green over the drifted bullet (measured: Tests 364 passed | 10 skipped)
   *  twice over — the new `fresh="fresh"` assignment left the vocabulary SET
   *  identical after the de-dupe, and the qualifier is APPENDED, so
   *  `/\bfresh="([^"]+)"/` never matched it at all. A qualifier is deliberately
   *  not a state (nothing branches on it, so neither skill doc harvests it),
   *  but it IS card text the canonical overview has to name, for the same
   *  reason the states are. Leading punctuation is stripped so the pin is on
   *  the words, not on the em dash that joins them. */
  const QUALIFIERS = ((): string[] => {
    // The qualifier's spelling followed the same D-1613 rename as the words
    // above: one measurement, `_hook_graph_measure`, read by the card and the gate.
    const vals = [...hook.matchAll(/\bGM_FRESH\+="([^"]+)"/g)]
      .map((m) => m[1]!.replace(/^[^A-Za-z0-9]+/, '').trim());
    if (vals.length < 1) throw new Error('ccd/session-hook.sh appends no freshness qualifier at ' +
      'all — the card was rewritten, and the README bullet that names one has to be re-derived ' +
      'against it rather than left standing');
    return [...new Set(vals)];
  })();

  /** Word-BOUNDARY match, never a raw substring (D-1342). `fresh` is a
   *  substring of `freshness unmeasured`, so a `toContain` arm for the one
   *  state that licenses trusting the graph passes on the longer word alone
   *  and can never fail. */
  const wordRe = (w: string): RegExp =>
    new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);

  /** The R1 bullet alone, by its own opener, ending at the next list item —
   *  scoping matters: `fresh` and `behind HEAD` appear elsewhere in a 1900-line
   *  README, and a whole-file match would go green on a bullet that had lost
   *  the words entirely. Whitespace is collapsed because the bullet wraps
   *  `freshness\n  unmeasured` across two lines, and re-flowing identical prose
   *  must not redden a guard that exists to keep that prose correct. */
  const card = (): string => {
    const start = readme.indexOf('**The graph card (R1).**');
    expect(start, 'README.md carries no `**The graph card (R1).**` bullet at all — the read-side ' +
      'section moved or was reworded, and this guard must be re-derived against it')
      .toBeGreaterThanOrEqual(0);
    const rest = readme.slice(start);
    const end = rest.search(/\n- \*\*/);
    return rest.slice(0, end === -1 ? undefined : end).replace(/\s+/g, ' ');
  };

  it('names every freshness state the hook can print, in the R1 bullet itself', () => {
    for (const word of FRESHNESS) {
      expect(card(), `the canonical overview's graph-card bullet never names the \`${word}\` ` +
        'state the hook prints').toMatch(wordRe(word));
    }
  });

  it('states the ancestry rule, not a distance-only reading of the pair (D-1353)', () => {
    // The vocabulary alone is not the claim. `ahead > 0` is checked BEFORE
    // `behind === 0` (`ccd/session-hook.sh`), so a graph built on a commit HEAD
    // cannot reach is `not an ancestor of HEAD` even at zero distance — the
    // README saying the four words while describing freshness as a distance
    // would be right in its nouns and wrong in its rule.
    //
    // DERIVED FROM ORDER, not from a spelling: the arms are listed in the order
    // the `if/elif` chain decides them, and the claim is only that the `ahead`
    // arm is first. `-gt 0` could become `-ge 1` without changing the rule, and
    // a guard that reddens on that teaches the next editor to delete it.
    const arms = [...hook.matchAll(/\[ "\$(ahead|behind)"\s+-\w+\s+\d+ \]; then GM_FRESH=/g)]
      .map((m) => m[1]!);
    expect(arms.length, 'ccd/session-hook.sh no longer decides freshness on an `ahead`/`behind` ' +
      'chain — this pin is looking at the wrong file').toBeGreaterThan(1);
    expect(arms[0], 'ccd/session-hook.sh decides `behind` before `ahead`, so a graph at zero ' +
      'distance on an unreachable commit now reads `fresh` — D-1353 was reversed').toBe('ahead');
    expect(card(), 'the R1 bullet quotes the card words but not the ancestry rule that picks them')
      .toMatch(/ancestry, not distance/);
  });

  it('states that CONTENT is asked first, and names the qualifier it appends (D-1369)', () => {
    // DERIVED FROM ORDER, exactly as the ancestry arm above is. The card asks
    // a CONTENT predicate (`_hook_same_tree`, a `^{tree}` equality) before it
    // asks ancestry at all, so a graph whose bytes are HEAD's reads `fresh`
    // and never reaches the `not an ancestor of HEAD` arm — which is what the
    // README promised for that very case until D-1369. Nothing here pins a
    // spelling of either predicate, only which one decides first.
    const content = hook.indexOf('_hook_same_tree "$cwd"');
    const ancestry = hook.indexOf('rev-list --left-right --count "$GM_BUILT...HEAD"');
    expect(content, "ccd/session-hook.sh's card asks no content predicate at all — this pin is " +
      'looking at the wrong file').toBeGreaterThanOrEqual(0);
    expect(ancestry, 'ccd/session-hook.sh no longer asks the two-sided ancestry count — this pin ' +
      'is looking at the wrong file').toBeGreaterThanOrEqual(0);
    expect(content, 'ccd/session-hook.sh decides ancestry before content, so a graph whose tree ' +
      'IS HEAD\'s reads `not an ancestor of HEAD` again — D-1368 was reversed')
      .toBeLessThan(ancestry);
    expect(card(), 'the R1 bullet describes freshness as ancestry alone — the card asks content ' +
      'FIRST, and a squash-merged graph reads `fresh` where this bullet promises otherwise')
      .toMatch(/content first, then ancestry/);
    for (const q of QUALIFIERS) {
      expect(card(), `the canonical overview's graph-card bullet never names the \`${q}\` ` +
        'qualifier the hook appends to a freshness word').toMatch(wordRe(q));
    }
  });
});

describe("the retirement's evidence sentence names the window its numbers came from (D-1357, D-1362)", () => {
  // THE DEFECT THIS EXISTS FOR. The justification for retiring D-1243 is one
  // measurement, and the design spec that measured it reports TWO windows over
  // the same query log:
  //
  //   | last 7 days                        | 265 | 11 | 0 |
  //   | since D-1243 deployed (2026-09-01) | 109 |  4 | 0 |
  //
  // The block shipped 2026-09-01 and was measured 2026-09-02, so 109/4 is a
  // ONE-DAY figure. The README (and both copies in the plan) paired the
  // week-shaped window WORD with the other row's NUMBERS: "Measured over the
  // week it was deployed: 109 … across 4 corpora". The conclusion survives
  // either row — ccrc-pwa measures zero in both — but this repo's own doctrine
  // is that a measurement is stated with its window, and this is the single
  // sentence carrying the evidence for the whole retirement.
  //
  // THE CORPUS IS WHY THIS REDDENED TWICE (D-1362). D-1357 fixed the README
  // and bound the README — `readFileSync(… 'README.md')`, one file — while the
  // SHIPPED copy of the same sentence, `_inst_graph_always_on_off`'s header
  // comment in `ccd/ccrc`, still read "over the week after D-1243 deployed
  // showed 109 … across 4 corpora" and cost nothing: 43/43 green on the
  // unmutated tree. This repo reads a source comment as authoritative history,
  // so the copy that mattered most was the unguarded one. Both files are the
  // corpus now, and the loop is written so a third is one row.
  //
  // DERIVED, not a spelling test. Nothing here hard-codes 109, 4 or "one day":
  // the spec's §0 table is parsed, each file's figures are looked up IN it, and
  // the sentence is then held to the row it actually quotes. Re-measure the
  // block over a different window, update the files, and this stays green;
  // quote one row's numbers under another row's window word and it goes red
  // whichever pair you swap, in whichever file you swap it.
  const spec = readFileSync(path.resolve(
    REPO, 'docs/superpowers/specs/2026-09-02-graphify-read-side-ccrc-level-design.md'), 'utf8');
  const readme = readFileSync(path.resolve(REPO, MANUAL_PATH), 'utf8');
  const ccrcSrc = readFileSync(path.resolve(REPO, 'ccd/ccrc'), 'utf8');

  /** Every file that restates the retirement's evidence. `comment: true` means
   *  its copy lives in `#` comments, whose leaders would otherwise land
   *  mid-sentence the moment whitespace collapses. */
  const CORPORA: { label: string; text: string; comment: boolean }[] = [
    { label: MANUAL_PATH, text: readme, comment: false },
    { label: 'ccd/ccrc', text: ccrcSrc, comment: true },
  ];
  const flatten = (c: { text: string; comment: boolean }): string =>
    (c.comment ? c.text.replace(/^[ \t]*#[ \t]?/gm, '') : c.text).replace(/\s+/g, ' ');

  /** Rows of §0's measured-effect table: `| window | queries | corpora | ccrc-pwa |`. */
  const specRows = (): { window: string; queries: number; corpora: number }[] => {
    const at = spec.indexOf('**Measured effect of the block**');
    expect(at, "the spec's measured-effect table moved or was retitled — re-derive this guard")
      .toBeGreaterThan(-1);
    const end = spec.indexOf('\n## ', at);
    const section = spec.slice(at, end === -1 ? spec.length : end);
    return [...section.matchAll(/^\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*\d+\s*\|\s*$/gm)]
      .map((m) => ({ window: m[1]!, queries: Number(m[2]), corpora: Number(m[3]) }));
  };

  // The figures, and the figures WITH a window phrase in front of them. Both
  // spellings of the call list are accepted, because the README backticks each
  // verb and a shell comment does not. The two counts must agree: a copy that
  // states the numbers and names no window is the defect one step earlier.
  const FIGS = '(\\d+) `?query`?/`?path`?/`?explain`? calls across (\\d+) corpora';
  const FIGURES = new RegExp(FIGS, 'g');
  const WINDOWED = new RegExp('\\bover ([^.:]{1,160}?)[:\\s]+(?:showed )?' + FIGS, 'g');
  const WEEKISH = /\bweeks?\b|\b7\s*days\b|\bseven\s*days\b/i;

  it('the spec still reports more than one window, which is what makes this confusable', () => {
    const rows = specRows();
    expect(rows.length, "the spec's table went vacuous — this guard would pass on anything")
      .toBeGreaterThan(1);
    expect(rows.some((r) => WEEKISH.test(r.window)),
      'no week-shaped row left in the spec — re-derive this guard').toBe(true);
  });

  for (const corpus of CORPORA) {
    it(`${corpus.label}: its figures are one spec row's, and its window word is THAT row's`, () => {
      const flat = flatten(corpus);
      const bare = [...flat.matchAll(FIGURES)];
      const windowed = [...flat.matchAll(WINDOWED)];
      expect(bare.length,
        `${corpus.label} no longer states the retirement's evidence figures at all — ` +
        're-derive this guard or drop the file from CORPORA')
        .toBeGreaterThan(0);
      expect(windowed.length,
        `${corpus.label} states the evidence figures ${bare.length}× but names a window only ` +
        `${windowed.length}× — a measurement without its window is the defect this guard exists for`)
        .toBe(bare.length);
      const rows = specRows();
      for (const m of windowed) {
        const claim = { window: m[1]!, queries: Number(m[2]), corpora: Number(m[3]) };
        const hit = rows.filter((r) => r.queries === claim.queries && r.corpora === claim.corpora);
        expect(hit.length,
          `${corpus.label} quotes ${claim.queries} calls across ${claim.corpora} corpora, which ` +
          `matches no single row of the spec's table (${rows.map((r) => `${r.window}=${r.queries}/${r.corpora}`).join('; ')})`)
          .toBe(1);
        const row = hit[0]!;
        expect(WEEKISH.test(claim.window),
          `${corpus.label} states the window as "${claim.window}" but quotes the "${row.window}" ` +
          "row's figures — one row's numbers under another row's window")
          .toBe(WEEKISH.test(row.window));
        // A row whose window is anchored to a date must be quoted with that
        // date: "since it was deployed" is only a window once the reader knows
        // when.
        const day = row.window.match(/\d{4}-\d{2}-\d{2}/);
        if (day) {
          expect(claim.window,
            `the "${row.window}" row is anchored to ${day[0]}; ${corpus.label}'s window phrase ` +
            `("${claim.window}") does not say when, so the reader cannot size it`)
            .toContain(day[0]);
        }
      }
    });
  }

  it("the shipped census names every artifact that replaced the block (D-1362)", () => {
    // THE SECOND HALF OF THE SAME DEFECT. `_inst_graph_always_on_off`'s header
    // closes by saying where the read side went, and it listed THREE artifacts
    // — the card, worker clause 12, the PATH converge — while §1 of the spec
    // and the permanent D-1245 ledger entry both name FOUR: the `graphQueries`
    // counter (R4) is the one that makes adoption measurable, and it was the
    // one missing. A census that silently drops its last item reads as
    // complete, which is precisely how it survived.
    //
    // DERIVED: the R-numbers come from the README's own replacement bullets,
    // so adding an R5 mechanism to the README and not to the shipped comment
    // reddens this, and neither list is hard-coded here.
    const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const wanted = [...readme.matchAll(/^- \*\*[^\n*]*\(R(\d)\)\.\*\*/gm)].map((m) => m[1]!);
    expect(wanted.length, "the README's replacement bullets lost their R-tags — re-derive this guard")
      .toBeGreaterThan(1);
    const said = readme.replace(/\s+/g, ' ').match(/What replaced it: (\w+) mechanisms/);
    expect(said, "the README's replacement heading moved or was reworded — re-derive this guard")
      .not.toBeNull();
    expect(said![1],
      `the README lists ${wanted.length} replacement bullets and calls them "${said![1]}"`)
      .toBe(WORDS[wanted.length]);

    const flat = flatten({ text: ccrcSrc, comment: true });
    const at = flat.indexOf('The read side now lives');
    expect(at, "`ccd/ccrc` no longer says where the read side went — re-derive this guard")
      .toBeGreaterThan(-1);
    const sentence = flat.slice(at, at + 400).split(/\.\s/)[0]!;
    const got = [...sentence.matchAll(/\(R(\d)\)/g)].map((m) => m[1]!);
    expect(got.sort(),
      `_inst_graph_always_on_off's census names R[${got.join(',')}] but the README's replacement ` +
      `bullets are R[${wanted.join(',')}] — the shipped comment is missing one`)
      .toEqual([...wanted].sort());
  });
});


// ── R0: the block ccrc should never have written, removed ─────────────────
// D-1243 put a PROJECT-scoped instruction ("This project has a knowledge graph
// at graphify-out/") into an ACCOUNT-WIDE file — every rostered home's
// `~/.claude*/CLAUDE.md`, which Claude Code loads for every session under that
// account in every project, including the trees the sweep refuses. And that
// file is the OPERATOR's, not ccrc's: every one of D-1244's six data-loss
// classes existed only because ccrc was rewriting a file it does not own.
//
// The remover is D-1244's own hardened census doing its last job — same
// whole-line marker census, same exactly-one-ordered-pair rule, same symlink
// resolution, same mode preservation, same "left in place; remove by hand"
// for anything that is not provably wholly ccrc's — deleting lines ls..le
// instead of splicing a block in. `_inst_graph_hooks_off` is the idiom: ccrc
// already has a step whose whole job is removing what an earlier layer
// planted.
describe('ccrc install: the always-on block is REMOVED (_inst_graph_always_on_off, D-1245)', () => {
  const START = '<!-- ccrc:graphify-always-on:start -->';
  const END = '<!-- ccrc:graphify-always-on:end -->';
  const BLOCK = `${START}\n## graphify\n\n- first run \`graphify query\`\n${END}`;
  const claudeMd = (home: string) => join(home, '.claude', 'CLAUDE.md');
  const seed = (home: string, text: string, mode = 0o644): string => {
    mkdirSync(join(home, '.claude'), { recursive: true });
    writeFileSync(claudeMd(home), text, { mode });
    return claudeMd(home);
  };
  const backupDirs = (home: string): string[] => {
    const d = join(home, 'ccrc-backups');
    return existsSync(d) ? readdirSync(d) : [];
  };

  it('removes a well-formed block from mid-file, byte-identically around it', () => {
    const home = freshBox('ccrc-inst-gfx-off-mid-');
    plantFakeVenv(home);
    const f = seed(home, `# head\n\n- operator line\n\n${BLOCK}\n\n## OPERATOR TAIL\n- keep me\n`);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    // The block AND the one separating blank line the append path wrote.
    expect(readFileSync(f, 'utf8')).toBe('# head\n\n- operator line\n\n## OPERATOR TAIL\n- keep me\n');
    expect(r.stdout).toMatch(/always-on read rule — 1 home\(s\) cleared/);
  });

  it('removes a block that sits at LINE 1 without eating the line after it', () => {
    // `sed -n "1,0p"` does NOT print nothing — an addr2 at or below addr1 makes
    // sed match the ONE line at addr1 — and line 1 is exactly where the append
    // path put the block for a home that had no CLAUDE.md at all.
    //
    // NO BLANK LINE AFTER THE BLOCK, and that is the fixture being faithful
    // rather than convenient.
    //
    // SAID AS HISTORY, BECAUSE THE WRITER IS IN NO FILE (D-2023). The append
    // path was `_inst_graph_always_on`; it arrived in `551a6cb6` (D-1243) and
    // `6a26a9a3` (D-1245) took it back out when the read side moved to the ccrc
    // level. This sentence used to carry a line number for it, and there is no
    // line to carry: `grep -n 'graphify-always-on' ccd/ccrc` returns the
    // REMOVER's two marker strings (:6311-6312) and nothing else. The number it
    // had was already naming other code on `origin/main` — `:5321-5326` there is
    // `_inst_graph_always_on_off`'s own banner, the function that removes the
    // block cited as the one that wrote it — and each sweep since has moved it
    // onto a fresh piece of unrelated prose. Repointing it and shifting it are
    // both wrong when the referent is gone, so it is named by function and by
    // commit and read out of history: `git show 551a6cb6:ccd/ccrc`.
    //
    // WHAT IT WROTE, AND WHY THAT IS STILL THE FIXTURE. Its append arm was
    // `{ [ -n "$cur" ] && printf '%s\n\n' "$cur"; printf '%s\n' "$want"; }` —
    // so a home that already had a CLAUDE.md got its text, ONE blank line, then
    // the block; a home that had none got the block at line 1. In both the block
    // was LAST and nothing followed it, which is why no case in this describe
    // seeds a trailing blank.
    //
    // AND THE HALF THAT IS A FACT ABOUT A FILE THAT EXISTS is the remover's,
    // here in this tree: `lb` (ccd/ccrc:6356-6357) starts at the start marker
    // and steps back exactly one line, and only when that line is empty — so
    // the one blank it can absorb is the one BEFORE a block, and nothing in the
    // function looks past the end marker at all. At line 1 there is no line to
    // step back to. The remover must not learn to eat a trailing blank, because
    // that whitespace would be the operator's, not ccrc's — the mid-file case
    // above keeps exactly one blank line for that reason.
    const home = freshBox('ccrc-inst-gfx-off-line1-');
    plantFakeVenv(home);
    const f = seed(home, `${BLOCK}\n## OPERATOR\n- keep me\n`);
    expect(runInstall(home, ['install']).code).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('## OPERATOR\n- keep me\n');
  });

  it('removes a block that ends the file, leaving the operator text intact', () => {
    const home = freshBox('ccrc-inst-gfx-off-eof-');
    plantFakeVenv(home);
    const f = seed(home, `# head\n\n- keep me\n\n${BLOCK}\n`);
    expect(runInstall(home, ['install']).code).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('# head\n\n- keep me\n');
  });

  it('leaves a HALF block in place, reports it, and degrades the install', () => {
    const home = freshBox('ccrc-inst-gfx-off-half-');
    plantFakeVenv(home);
    const text = `# head\n\n${START}\nstale\n\n## OPERATOR TAIL\n- keep me\n`;
    const f = seed(home, text);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8'), 'a half block was deleted instead of reported').toBe(text);
    // SEMICOLON, not an em dash: the tree's own idiom for this refusal is
    // `— left in place; remove by hand`, said in `_inst_graph_hooks_off`'s
    // chained-content refusal — the one other place the tree says it. Cited by
    // NAME, not by line (D-1343): the plan prescribed `ccd/ccrc:9029 and :5249`
    // verbatim, and :5249 was the converge's unmarked-`## graphify` refusal,
    // which R0's own commit deletes. The spec quotes the phrase with a second
    // em dash; the tree is what ships, and D-1247 records the divergence rather
    // than making this file the odd one out.
    expect(r.stderr).toMatch(/left in place; remove by hand/);
    expect(r.stdout).not.toMatch(/^install: done — every step above converged$/m);
    expect(r.stdout).toMatch(/degraded step/);
  });

  it('leaves TWO blocks in place rather than guessing which one is ccrc\'s', () => {
    const home = freshBox('ccrc-inst-gfx-off-two-');
    plantFakeVenv(home);
    const text = `# head\n\n${BLOCK}\n\n${BLOCK}\n\n# tail\n`;
    const f = seed(home, text);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe(text);
    expect(r.stderr).toMatch(/2 start and 2 end markers/);
  });

  it('leaves a CHAINED file — end marker before start — in place', () => {
    const home = freshBox('ccrc-inst-gfx-off-chained-');
    plantFakeVenv(home);
    const text = `# head\n${END}\nsomething\n${START}\n# tail\n`;
    const f = seed(home, text);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe(text);
    expect(r.stderr).toMatch(/end marker before its start marker/);
  });

  it('treats markers QUOTED in the operator\'s prose as prose, not as markers', () => {
    const home = freshBox('ccrc-inst-gfx-off-quoted-');
    plantFakeVenv(home);
    const text = `# head\n\nccrc wrote between ${START} and ${END} in this file.\n\n- keep\n`;
    const f = seed(home, text);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8'), 'a sentence mentioning the markers was cut').toBe(text);
    // THE POSITIVE HALF, and the census mutation's only red. Byte-identity
    // alone is satisfied by a substring census too: with `grep -cF` the prose
    // line makes ns=1/ne=1, `grep -nxF` then finds no line, `ls`/`le` come back
    // EMPTY, every `[` on them errors non-zero (this file runs `set -uo
    // pipefail`, never `-e`), the splice fails and the `if !` arm leaves the
    // file untouched — the same bytes, arrived at by accident. What that path
    // cannot fake is the count: it takes the refusal branch, so `kept` is 1.
    expect(r.stdout, 'the census matched a marker QUOTED in prose')
      .toMatch(/always-on read rule — 0 home\(s\) cleared, 0 left in place/);
  });

  it('SKIPS a symlink this box cannot resolve — never writes through one', () => {
    const home = freshBox('ccrc-inst-gfx-off-badlink-');
    plantFakeVenv(home);
    mkdirSync(join(home, '.claude'), { recursive: true });
    symlinkSync(join(home, 'not-cloned-yet', 'CLAUDE.md'), claudeMd(home));
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(lstatSync(claudeMd(home)).isSymbolicLink(), 'the unresolvable link was replaced').toBe(true);
    expect(existsSync(claudeMd(home)), 'a file was created at the link target').toBe(false);
    expect(r.stderr).toMatch(/symlink this box cannot resolve/);
  });

  it('writes through a RESOLVABLE symlink to the TARGET, and the link stays a link', () => {
    const home = freshBox('ccrc-inst-gfx-off-link-');
    plantFakeVenv(home);
    const target = join(home, 'dotfiles', 'CLAUDE.md');
    mkdirSync(join(home, 'dotfiles'), { recursive: true });
    writeFileSync(target, `# shared\n\n${BLOCK}\n`);
    mkdirSync(join(home, '.claude'), { recursive: true });
    symlinkSync(target, claudeMd(home));
    expect(runInstall(home, ['install']).code).toBe(0);
    expect(lstatSync(claudeMd(home)).isSymbolicLink(), 'the link was replaced by a file').toBe(true);
    expect(readFileSync(target, 'utf8')).toBe('# shared\n');
  });

  it('preserves the file\'s own mode instead of widening it to 644', () => {
    const home = freshBox('ccrc-inst-gfx-off-mode-');
    plantFakeVenv(home);
    const f = seed(home, `# private\n\n${BLOCK}\n`, 0o600);
    expect(runInstall(home, ['install']).code).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('# private\n');
    expect(statSync(f).mode & 0o777, 'a 0600 CLAUDE.md was silently widened').toBe(0o600);
  });

  it('leaves no CLAUDE.md.tmp.<pid> behind on the WRITE path', () => {
    // THE SUCCESS ARM ONLY, and the title now says so (D-1360). On this path
    // the tmp is consumed by `mv -f "$tmp" "$f"`, never by either `rm -f
    // "$tmp"`, so both cleanup lines can be deleted with this row green
    // (measured). The refusal arm's own tmp is bound by the row below.
    const home = freshBox('ccrc-inst-gfx-off-notmp-');
    plantFakeVenv(home);
    seed(home, `# head\n\n${BLOCK}\n`);
    runInstall(home, ['install']);
    expect(readdirSync(join(home, '.claude')).filter((n) => n.includes('CLAUDE.md.tmp')),
      'a temp file was left in the operator\'s config directory').toEqual([]);
  });

  it('leaves no CLAUDE.md.tmp.<pid> behind when the SPLICE fails after the tmp exists (D-1360)', () => {
    // THE REFUSAL ARM THE ROW ABOVE CANNOT REACH. `> "$tmp"` is set up before
    // the group runs, so the temp file EXISTS the moment the redirection is
    // opened; if a piece of the splice then fails, the only thing that takes
    // it back off the operator's disk is `rm -f "$tmp"`. Every other refusal
    // fixture in this describe (the marker census, the chained file, the
    // unresolvable symlink, the failed backup) `continue`s BEFORE
    // `tmp="$f.tmp.$$"` is ever assigned, so none of them can leak a tmp and
    // none of them binds that line — deleting BOTH `rm -f "$tmp"` lines left
    // this file green before this row existed (measured).
    //
    // A `sed` SHIM IS THE FIXTURE, planted through `runInstall`'s existing
    // `opts.stubs` door into the same `<home>/.local/bin` every other stub in
    // this file uses, because a splice failure is environmental — a write that
    // fails mid-read — and this is the honest, reachable shape of it: the
    // fleet host's home filesystem filling between the redirection and the
    // last byte of the block's tail. It delegates to the real `sed` for
    // everything else, so no other step of the install changes behaviour: the
    // ONE call it refuses is the two-address read of this fixture's own
    // `CLAUDE.md`, and `ccd/ccrc` has exactly one two-address `sed` in the
    // whole file (`grep -n 'sed -n "[^"]*,'` → the two splice lines).
    //
    // NOT the `chmod`/`mv` arm: `$tmp` sits in the directory the process just
    // created it in, so chmod-on-our-own-file and a same-directory rename do
    // not fail without something exotic (an immutable directory). That arm's
    // `rm -f` stays unbound deliberately rather than bound by a contrivance —
    // recorded in D-1360 rather than left for the next reviewer to re-derive.
    const home = freshBox('ccrc-inst-gfx-off-notmp-refuse-');
    plantFakeVenv(home);
    const text = `# head\n\n- operator line\n\n${BLOCK}\n\n## OPERATOR TAIL\n- keep me\n`;
    const f = seed(home, text);
    const sedShim = [
      '#!/bin/sh',
      'last=; for a in "$@"; do last="$a"; done',
      `if [ "$last" = ${JSON.stringify(f)} ]; then`,
      // `-n` + `1,4p` / `5,$p`: the comma is what separates the splice reads
      // from the single-address `sed -n "Np"` the blank-line probe runs on
      // this same file, which must keep working for `lb` to be computed.
      '  case "$1$2" in *,*) echo "fixture sed: refusing the splice read" >&2; exit 4 ;; esac',
      'fi',
      `exec ${SED} "$@"`,
    ].join('\n') + '\n';
    const r = runInstall(home, ['install'], {}, { stubs: { sed: sedShim } });
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8'), 'a failed splice was moved over the operator\'s file')
      .toBe(text);
    expect(r.stderr).toMatch(/could not rewrite .*CLAUDE\.md — left in place/);
    expect(r.stdout).toMatch(/always-on read rule — 0 home\(s\) cleared, 1 left in place/);
    expect(r.stdout).toMatch(/degraded step/);
    expect(readdirSync(join(home, '.claude')).filter((n) => n.includes('CLAUDE.md.tmp')),
      'a half-written temp file was left in the operator\'s config directory').toEqual([]);
  });

  it('REFUSES to rewrite a file it could not back up, and degrades the install', () => {
    // THE BACKUP IS THE ONLY COPY of the operator's CLAUDE.md that exists
    // before a destructive delete, so the guard that refuses the rewrite when
    // the backup fails needs a fixture in which it CAN fail — without one, the
    // whole `if ! { mkdir -p && cp -a; }` chain can be replaced by an
    // unconditional `mkdir -p; cp -a … || true` and every other row here stays
    // green (measured). `~/ccrc-backups` planted as a REGULAR FILE makes
    // `mkdir -p "$HOME/ccrc-backups/<ts>"` fail, and that fixture is safe in
    // this suite because the only other install step that writes there
    // (`_inst_graph_hooks_off`) backs up solely what it finds pre-existing,
    // which a `freshBox` has none of.
    const home = freshBox('ccrc-inst-gfx-off-nobackup-');
    plantFakeVenv(home);
    const text = `# head\n\n- operator line\n\n${BLOCK}\n\n## OPERATOR TAIL\n- keep me\n`;
    const f = seed(home, text);
    writeFileSync(join(home, 'ccrc-backups'), 'not a directory\n');
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(f, 'utf8'), 'the block was deleted with no backup of the file taken')
      .toBe(text);
    expect(r.stderr).toMatch(/left in place rather than rewritten unbacked/);
    expect(r.stdout).toMatch(/always-on read rule — 0 home\(s\) cleared, 1 left in place/);
    expect(r.stdout).toMatch(/degraded step/);
  });

  itInstalls(2)('is idempotent: the second run removes nothing and cuts no backup', () => {
    const home = freshBox('ccrc-inst-gfx-off-idem-');
    plantFakeVenv(home);
    const PRE = `# head\n\n${BLOCK}\n`;
    const f = seed(home, PRE);
    const first = runInstall(home, ['install']);
    expect(first.code, first.stderr).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('# head\n');
    // SCOPED TO THE FILE THIS STEP BACKS UP, not a bare directory count —
    // `_inst_graph_hooks_off`'s own backup assertion (below) refuses a global
    // count for the same reason: some other install step may back something up
    // under `~/ccrc-backups/<ts>/` on this same fresh box, and a count of
    // timestamp directories says nothing about WHICH file was copied. The
    // backup name is the absolute path with `/` → `_`, so it ends `_CLAUDE.md`.
    //
    // AND ITS BYTES, NOT ITS NAME (D-1358). This was once
    // `dirs.some(d => readdirSync(...).some(b => b.endsWith('_CLAUDE.md')))` — a
    // predicate over FILENAMES, which a zero-byte file satisfies. MEASURED:
    // replacing the copy at `ccd/ccrc`'s remover with `: > "$backups/$(echo "$f"
    // | tr / _)"` — same name, same success status, the whole `if !` refusal
    // chain intact — left this file's 39 rows green while the operator's
    // CLAUDE.md was still rewritten and its only surviving copy was empty. The
    // row above ('REFUSES to rewrite a file it could not back up') binds the
    // NEGATIVE arm only: it proves the refusal fires when `mkdir -p` fails, not
    // that the copy holds anything. The backup is the sole recovery path for a
    // splice bug — the class D-1244 found six of — so what it must hold is the
    // PRE-REMOVAL FILE.
    //
    // EXACTLY ONE, not `some`: two copies of this file under one run would mean
    // the remover visited the same physical path twice (the symlink case), and
    // a `some` predicate would hide it.
    const backupsRoot = join(home, 'ccrc-backups');
    const dirs = backupDirs(home);
    const copies = dirs.flatMap((d) =>
      readdirSync(join(backupsRoot, d))
        .filter((b) => b.endsWith('_CLAUDE.md'))
        .map((b) => join(backupsRoot, d, b)));
    expect(copies.length, 'no backup dir holds a copy of the CLAUDE.md the first run rewrote')
      .toBe(1);
    expect(readFileSync(copies[0]!, 'utf8'),
      'the backup does not hold the pre-removal bytes — the only copy of the operator\'s file '
      + 'that exists before the delete is not the file')
      .toBe(PRE);
    const after = dirs.length;
    const second = runInstall(home, ['install']);
    expect(second.code, second.stderr).toBe(0);
    expect(readFileSync(f, 'utf8')).toBe('# head\n');
    expect(second.stdout).toMatch(/always-on read rule — 0 home\(s\) cleared/);
    expect(backupDirs(home).length, 'a second run cut a backup of a file it did not touch')
      .toBe(after);
  });

  it('splices with line-addressed sed and no awk at all — the BSD -v hazard is retired, not guarded', () => {
    // D-1244. The previous guard scanned for `awk[^\n]*-v ... "$want"`, which
    // is anchored to ONE physical line: writing the same defect with a `\`
    // continuation — the spelling ccd/ccrc uses everywhere — stayed GREEN
    // (measured). A source scan that only catches one spelling of a defect it
    // is the sole defence against is worse than no scan, because it reads as
    // cover. The function now uses `sed` with LINE ADDRESSES computed from a
    // marker census, so there is no awk to get wrong and nothing multi-line is
    // passed to any tool. This asserts that structural fact instead.
    //
    // D-1245 carried it over from the retired converge's describe: the remover
    // reuses the very same `sed -n "1,$((…-1))p"` construction, and this is the
    // tree's ONLY defence against awk returning to it — `macos-platform.test.ts`
    // does not ban awk at all.
    const src = readFileSync(path.resolve(here, '../../ccd/ccrc'), 'utf8');
    const at = src.indexOf('_inst_graph_always_on_off() {');
    expect(at, 'the function scan went vacuous').toBeGreaterThan(-1);
    const body = src.slice(at, src.indexOf('\n}\n', at));
    expect(body, 'the sed splice went missing').toMatch(/sed -n "1,\$\(\(lb-1\)\)p"/);
    // EXECUTABLE LINES ONLY — the rule `ccrc-api-ship.test.ts` states for
    // deploy.sh: this function's comments discuss awk by name at length, and a
    // scrape that counted prose would redden on its own explanation. And
    // continuations are joined first, so a backslash-wrapped invocation cannot
    // hide from this scan the way it hid from the one it replaced.
    const code = body.split('\n').map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#')).join('\n')
      .replace(/\\\n\s*/g, ' ');
    expect(code, 'the executable-line scan went vacuous').toMatch(/sed -n/);
    expect(code, 'awk is back in this function; the BSD -v newline hazard returns with it')
      .not.toMatch(/(^|[^a-z])awk\s/m);
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-off-server-');
    plantFakeVenv(home);
    const f = seed(home, `# head\n\n${BLOCK}\n`);
    runInstall(home, ['install', '--role', 'server']);
    expect(readFileSync(f, 'utf8'), 'a server box has no rostered homes to clear')
      .toContain(START);
  });
});

// ── TWO ROSTERED HOMES, and what "every home" could not mean until now ────
// D-1456. `deploy/accounts.default.json` declares ONE account, so every
// fixture above seeds a one-home box: each "every rostered home" step in this
// file is measured against a single directory, and the suite cannot tell
// "every" from "at least one". The shared-file case the symlink resolution
// cites as its own motivation — two homes pointing at ONE physical CLAUDE.md,
// the live fleet's ordinary shape — was exercised only through a dotfiles
// target OUTSIDE the homes, which puts the write on the `mv` path but leaves
// the COUNTERS unbound. D-1244's plan wrote that gap down rather than closing
// it ("Known, and deliberately not fixed here": "the `$n`/`$same` counters
// double-counting one physical file is unmeasured. A two-account fixture would
// close all three and is the next thing to do here."). This is that fixture.
//
// THE ROSTER IS PLANTED, NOT PATCHED. `_inst_roster` seeds the shipped
// single-account default ONLY when `$HOME/.ccrc/accounts.json` is absent — an
// existing roster is user-owned and never overwritten (`ccd/ccrc`,
// `_inst_roster`) — so writing the file before the run is the supported door,
// and `_inst_accounts_sh` then GENERATES the `accounts.sh` every step below
// reads through `_ccrc_cfg_dir`. Nothing here hand-writes that projection: a
// roster this suite generated the same way the box does is the only kind whose
// `CCRC_ACCOUNTS` order, config dirs and hues are the real ones.
//
// `exec.kind: external` ON THE SECOND ACCOUNT, for a fixture reason with
// teeth. Exactly one account may be `upstream` (`shared/roster-json.mjs`:
// "the roster has N upstream accounts: exactly one account must have exec.kind
// upstream"), so the second cannot be that; `generated` would put
// `_inst_wrappers` to work writing a launcher this describe is not about,
// while `external` is the one kind ccrc never writes at all ("upstream and
// external are never written"). The account is still fully rostered — it gets
// a config dir from `_inst_dirs` and a `_ccrc_cfg_dir` arm like any other —
// which is all any step measured below asks of it.
const SECOND_SUFFIX = '.claude-second';

/** Plant a TWO-account roster and answer both homes' config dirs, in the
 *  order `CCRC_ACCOUNTS` will carry them (declaration order — `shared/generate.mjs`
 *  emits `_ccrc_cfg_dir`'s arms length-descending but the ARRAY in roster order). */
function seedTwoAccountRoster(home: string): [string, string] {
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'accounts.json'), `${JSON.stringify({
    version: 1,
    accounts: [
      { id: 'claude', label: 'claude', configDirSuffix: '.claude',
        exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' },
      { id: 'second', label: 'second', configDirSuffix: SECOND_SUFFIX,
        exec: { kind: 'external' }, homeAble: true, hue: 'magenta', telemetry: 'anthropic' },
    ],
  }, null, 2)}\n`);
  // THE EXTERNAL ACCOUNT'S LAUNCHER IS THE OPERATOR'S, and doctor measures that
  // it exists: `FAIL wrappers: second has no executable at $HOME/.local/bin/second`
  // is what a run without this line ends on, and `install` exits with doctor's
  // code. ccrc never writes this file for an `external` account — that is the
  // whole meaning of the kind — so the fixture writes it, exactly as the
  // operator who declared the account would have.
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'second'),
    '#!/bin/sh\n# fixture: an external account\'s hand-written launcher\nexit 0\n', { mode: 0o755 });
  return [join(home, '.claude'), join(home, SECOND_SUFFIX)];
}

describe('ccrc install: EVERY rostered home, measured against two of them (D-1456)', () => {
  const START = '<!-- ccrc:graphify-always-on:start -->';
  const END = '<!-- ccrc:graphify-always-on:end -->';
  const BLOCK = `${START}\n## graphify\n\n- first run \`graphify query\`\n${END}`;

  /** The roster really did reach the box: a run that seeded the shipped
   *  single-account default instead would make every row below a statement
   *  about one home wearing two names. Asserted from the GENERATED projection,
   *  not from the JSON this fixture wrote. */
  const rosteredAccounts = (home: string): string => {
    const sh = readFileSync(join(home, '.ccrc', 'accounts.sh'), 'utf8');
    return /^CCRC_ACCOUNTS=(.*)$/m.exec(sh)?.[1] ?? '';
  };

  it('clears the always-on block from BOTH homes, and its count line says 2', () => {
    const home = freshBox('ccrc-inst-gfx-two-off-');
    plantFakeVenv(home);
    const [a, b] = seedTwoAccountRoster(home);
    for (const d of [a, b]) {
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'CLAUDE.md'), `# head\n\n- operator line\n\n${BLOCK}\n\n## TAIL\n- keep me\n`);
    }
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(rosteredAccounts(home), 'the two-account roster never reached the box')
      .toMatch(/claude.*second/);
    // BOTH files, byte-identically around the block. A remover that stops after
    // the first home leaves the second one's stale instruction in place — the
    // exact failure "every rostered home" was never able to distinguish.
    for (const d of [a, b]) {
      expect(readFileSync(join(d, 'CLAUDE.md'), 'utf8'), `${d} still carries the block`)
        .toBe('# head\n\n- operator line\n\n## TAIL\n- keep me\n');
    }
    // AND THE COUNT, because the files alone do not bind it: the step reports
    // what it did, and a report that says 1 while clearing 2 is the same class
    // of untrue sentence D-1454 found in doctor.
    expect(r.stdout).toMatch(/always-on read rule — 2 home\(s\) cleared, 0 left in place/);
    expect(r.stdout).toMatch(/^install: done — every step above converged$/m);
  });

  it('converges the worker skill and the graphify skill into BOTH homes', () => {
    // `_inst_skills` and `_inst_graphify_skill` both enumerate homes out of
    // `accounts.sh` (`install-worker-skill.sh`, `install-graphify-skill.sh`:
    // `for _a in "${CCRC_ACCOUNTS[@]}"; do homes+=("$(_ccrc_cfg_dir "$_a")")`),
    // and until this fixture existed that loop ran exactly once on every box
    // this suite built — so "each account's skills directory", the sentence
    // both steps print, was a claim no row could contradict.
    const home = freshBox('ccrc-inst-gfx-two-skills-');
    plantFakeVenv(home);
    const [a, b] = seedTwoAccountRoster(home);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(rosteredAccounts(home), 'the two-account roster never reached the box')
      .toMatch(/claude.*second/);
    for (const d of [a, b]) {
      expect(existsSync(join(d, 'skills', 'ccrc-worker', 'SKILL.md')),
        `${d} has no ccrc-worker skill`).toBe(true);
      // The graphify skill's body is the PACKAGE's, copied verbatim — so this
      // asserts the assembled bytes, not merely a file at a path.
      expect(readFileSync(join(d, 'skills', 'graphify', 'SKILL.md'), 'utf8'),
        `${d}'s graphify SKILL.md is not the package's body plus the ccrc clause`).toBe(installedSkillMd(PKG_DESCRIPTION));
      expect(readFileSync(join(d, 'skills', 'graphify', '.graphify_version'), 'utf8').trim(),
        `${d} carries no version stamp`).toBe('0.9.9');
    }
  });

  it('counts ONE physical file once when two homes share it through a symlink', () => {
    // THE CASE D-1244 NAMED AND COULD NOT REACH. Two rostered homes, one
    // physical CLAUDE.md: the second home's path is a symlink to the first's
    // file, which is the live fleet's own shape ("Two homes on this fleet ARE
    // symlinks to a third's file, so this is the ordinary case, not the exotic
    // one" — `_inst_graph_always_on_off`). The step resolves the link, finds
    // the block already gone, and must count the physical file ONCE: the
    // remover cleared one file, not two, and it says so.
    const home = freshBox('ccrc-inst-gfx-two-shared-');
    plantFakeVenv(home);
    const [a, b] = seedTwoAccountRoster(home);
    for (const d of [a, b]) mkdirSync(d, { recursive: true });
    const real = join(a, 'CLAUDE.md');
    const PRE = `# shared\n\n${BLOCK}\n`;
    writeFileSync(real, PRE);
    symlinkSync(real, join(b, 'CLAUDE.md'));
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    // THE PREMISE, ASSERTED BEFORE THE EFFECT (D-1457) — this row is the one that cannot
    // see its own fixture degrade. Every assertion below is satisfied by a
    // ONE-home run: with only `.claude` rostered the remover clears the real
    // file, leaves `b/CLAUDE.md` an untouched symlink, prints the same
    // `1 home(s) cleared, 0 left in place`, and cuts the same single backup.
    // Rows 1 and 2 are bound by effect (two files, two skill trees); this one
    // is bound only by this line.
    expect(rosteredAccounts(home), 'the two-account roster never reached the box')
      .toMatch(/claude.*second/);
    expect(readFileSync(real, 'utf8')).toBe('# shared\n');
    expect(lstatSync(join(b, 'CLAUDE.md')).isSymbolicLink(), 'the alias was replaced by a file')
      .toBe(true);
    // ONE, not two. The alias is the same inode; a counter that adds a home
    // rather than a file reports a second clearance that never happened.
    expect(r.stdout).toMatch(/always-on read rule — 1 home\(s\) cleared, 0 left in place/);
    // …and the DEGRADED accounting agrees: nothing was left in place, so the
    // landing line names no `graphify-read-rule` at all.
    expect(r.stdout).toMatch(/^install: done — every step above converged$/m);
    expect(r.stdout).not.toMatch(/graphify-read-rule/);
    // EXACTLY ONE BACKUP of that physical file, for the reason the idempotence
    // row above states: two copies under one run would mean the remover visited
    // the same physical path twice.
    const backupsRoot = join(home, 'ccrc-backups');
    const copies = (existsSync(backupsRoot) ? readdirSync(backupsRoot) : []).flatMap((d) =>
      readdirSync(join(backupsRoot, d)).filter((f) => f.endsWith('_CLAUDE.md')));
    expect(copies.length, 'the shared physical file was backed up once per home, not once')
      .toBe(1);
  });
});

// AN EXPLICIT BOUND on these two blocks, whose cases each run the real installer: 8.7 s to 16.1 s alone, and past the
// 20 s default in a loaded shard (the exclude case twice, the hook-removal second run once).
describe('ccrc install: graphify exclude writer (_inst_graph_excludes)', { timeout: scaled(60_000) }, () => {
  it('converges the common-dir exclude for a project AND its worktree, ignored from the worktree', () => {
    const home = freshBox('ccrc-inst-gfx-excl-');
    plantFakeVenv(home);
    const repoA = makeFixtureRepo(home, 'projects/repoA');
    mkdirSync(join(home, 'worktrees', 'repoA'), { recursive: true });
    const ws1 = join(home, 'worktrees', 'repoA', 'ws1');
    execFileSync('git', ['-C', repoA, 'worktree', 'add', ws1, '-b', 'ws1']);

    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(
      /^install: graphify: exclude lines converged \(graphify-out\/, graphify-out, \.graphifyignore; \d+ new\)$/m);

    const excludeFile = join(repoA, '.git', 'info', 'exclude');
    const excl = readFileSync(excludeFile, 'utf8');
    expect(excl).toContain('graphify-out/');
    expect(excl).toContain('.graphifyignore');

    // `graphify-out/` is a directory-only pattern: `check-ignore` (no
    // trailing slash on the query) lstats the path, so the directory has to
    // exist — exactly the state graphify itself leaves a workspace in the
    // first time it runs there. This is the sweep's own precondition gate.
    mkdirSync(join(ws1, 'graphify-out'));
    expect(() => execFileSync('git', ['-C', ws1, 'check-ignore', '-q', 'graphify-out']))
      .not.toThrow();
    rmSync(join(ws1, 'graphify-out'), { recursive: true });

    // Graph revision 2 (D-7350, spec §6.1): the no-slash line beside the slash one, through ccrc's one writer of the
    // three (`_graph_exclude_common`), so a graphify-out LINK in a worktree is ignored too.
    expect(excl.split('\n').filter((l) => ['graphify-out/', 'graphify-out', '.graphifyignore'].includes(l)))
      .toEqual(['graphify-out/', 'graphify-out', '.graphifyignore']);
    symlinkSync(join(home, 'graph-store-current'), join(ws1, 'graphify-out'));
    expect(() => execFileSync('git', ['-C', ws1, 'check-ignore', '-q', 'graphify-out'])).not.toThrow();
    rmSync(join(ws1, 'graphify-out'));

    // A second run converges the same lines, not a second copy of them.
    const first = readFileSync(excludeFile, 'utf8');
    const r2 = runInstall(home, ['install']);
    expect(r2.code, r2.stderr).toBe(0);
    expect(readFileSync(excludeFile, 'utf8')).toBe(first);

    // N1 (spec §6.1, D-7354): a worktree holding the link is removed WITHOUT --force, and the link's target, the
    // store's shared build, is left intact.
    const target = join(home, 'graph-store-build');
    mkdirSync(target);
    writeFileSync(join(target, 'graph.json'), '{}\n');
    symlinkSync(target, join(ws1, 'graphify-out'));
    expect(execFileSync('git', ['-C', ws1, 'status', '--porcelain'], { encoding: 'utf8' }), 'the link is not untracked').toBe('');
    execFileSync('git', ['-C', repoA, 'worktree', 'remove', ws1]);
    expect(existsSync(ws1)).toBe(false);
    expect(readFileSync(join(target, 'graph.json'), 'utf8')).toBe('{}\n');
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-excl-server-');
    plantFakeVenv(home);
    const repoA = makeFixtureRepo(home, 'projects/repoA');
    const r = runInstall(home, ['install', '--role', 'server']);
    expect(r.code, r.stderr).toBe(0);
    const excludeFile = join(repoA, '.git', 'info', 'exclude');
    expect(existsSync(excludeFile) && readFileSync(excludeFile, 'utf8').includes('graphify-out/'))
      .toBe(false);
  });
});

// O6(b) (graphify Task 10): the legacy git hooks graphify's own installer
// left behind, before ccrc owned any of this. Task 0 step 4 measured all 9
// hooked repos' post-commit AND post-checkout as byte-identical and WHOLLY
// graphify's own output: line 1 the shebang, line 2 the opening marker
// (`# graphify-hook-start` for post-commit, `# graphify-checkout-hook-start`
// for post-checkout), a body, and the matching closing marker as the file's
// LAST NON-EMPTY line, nothing after it. The fixtures below use that real
// shape — not the plan's original placeholder text — because it is what
// `_inst_graph_hooks_off`'s own marker-based detection (see its header in
// `ccd/ccrc`) is actually measured against.
describe('ccrc install: legacy graphify hook removal (_inst_graph_hooks_off, O6b)', { timeout: scaled(60_000) }, () => {
  const HOOK_COMMIT_WHOLLY = '#!/bin/sh\n# graphify-hook-start\n'
    + "_PINNED='/usr/bin/python3'\n"
    + '"$_PINNED" -m graphify.hooks.post_commit "$@" || true\n'
    + '# graphify-hook-end\n';
  // Chained: the operator's own line sits BEFORE graphify's block, so line 2
  // is not the opening marker — the shape an operator who appended graphify's
  // hook below something they already had leaves behind.
  const HOOK_CHECKOUT_CHAINED = '#!/bin/sh\necho mine\n# graphify-checkout-hook-start\n'
    + "_PINNED='/usr/bin/python3'\n"
    + '"$_PINNED" -m graphify.hooks.post_checkout "$@" || true\n'
    + '# graphify-checkout-hook-end\n';

  it('O6(b): removes a wholly-graphify post-commit hook, refuses a chained one', () => {
    const home = freshBox('ccrc-inst-gfx-hooks-');
    plantFakeVenv(home);
    const repo = makeFixtureRepo(home, 'projects/hooked');
    const hooks = join(repo, '.git', 'hooks');
    mkdirSync(hooks, { recursive: true });
    writeFileSync(join(hooks, 'post-commit'), HOOK_COMMIT_WHOLLY, { mode: 0o755 });
    writeFileSync(join(hooks, 'post-checkout'), HOOK_CHECKOUT_CHAINED, { mode: 0o755 });
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(join(hooks, 'post-commit'))).toBe(false);        // wholly ours: removed
    expect(existsSync(join(hooks, 'post-checkout'))).toBe(true);       // chained: kept
    expect(r.stdout + r.stderr).toContain('post-checkout');            // ...and reported

    // Backed up: at least one ~/ccrc-backups/<ts>/ dir holds a copy of the
    // removed post-commit hook. Task 10 adjustment: NOT a global
    // `readdirSync(ccrc-backups).length === 1` count — this same fresh
    // install may also back up a skill directory under ~/ccrc-backups if a
    // skill installer finds something pre-existing to overwrite (it does not
    // on THIS fixture, but the assertion should not depend on that staying
    // true), so it is scoped to what this step backs up rather than to the
    // directory's total child count.
    //
    // AND ITS BYTES, NOT ITS NAME (D-1358), for the reason the remover's own
    // idempotence row states at length: this step's copy
    // (`cp -a "$h" "$backups/…" && rm -f "$h"`) is the ONLY copy of a hook it
    // then deletes, and a `.some(f => f.endsWith('_post-commit'))` predicate is
    // satisfied by an empty file. Same shape, same one-line mutation, same
    // silence — so the same assertion.
    const backupsRoot = join(home, 'ccrc-backups');
    const backupDirs = readdirSync(backupsRoot);
    expect(backupDirs.length).toBeGreaterThanOrEqual(1);
    const hookCopies = backupDirs.flatMap((d) =>
      readdirSync(join(backupsRoot, d))
        .filter((f) => f.endsWith('_post-commit'))
        .map((f) => join(backupsRoot, d, f)));
    expect(hookCopies.length, 'no backup dir holds the removed post-commit hook').toBe(1);
    expect(readFileSync(hookCopies[0]!, 'utf8'),
      'the backup does not hold the removed hook\'s bytes — the copy taken before `rm -f` is empty')
      .toBe(HOOK_COMMIT_WHOLLY);
  });

  it('is idempotent: a second run finds nothing left to remove', () => {
    const home = freshBox('ccrc-inst-gfx-hooks-idem-');
    plantFakeVenv(home);
    const repo = makeFixtureRepo(home, 'projects/hooked');
    const hooks = join(repo, '.git', 'hooks');
    mkdirSync(hooks, { recursive: true });
    writeFileSync(join(hooks, 'post-commit'), HOOK_COMMIT_WHOLLY, { mode: 0o755 });
    const first = runInstall(home, ['install']);
    expect(first.code, first.stderr).toBe(0);
    expect(existsSync(join(hooks, 'post-commit'))).toBe(false);
    const second = runInstall(home, ['install']);
    expect(second.code, second.stderr).toBe(0);
    expect(second.stdout).toMatch(
      /^install: graphify: legacy git hooks — 0 removed \(backed up\), 0 chained ones reported$/m);
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-hooks-server-');
    plantFakeVenv(home);
    const repo = makeFixtureRepo(home, 'projects/hooked');
    const hooks = join(repo, '.git', 'hooks');
    mkdirSync(hooks, { recursive: true });
    writeFileSync(join(hooks, 'post-commit'), HOOK_COMMIT_WHOLLY, { mode: 0o755 });
    const r = runInstall(home, ['install', '--role', 'server']);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(join(hooks, 'post-commit'))).toBe(true);
  });
});

// ── R3: what a session runs when it types `graphify` ──────────────────────
// MEASURED on the reference fleet: `command -v graphify` resolved to
// `~/.local/bin/graphify`, a pip console-script shim importing a July copy of
// the package with no dist-info and no `__version__`, while the venv the sweep
// builds every graph with is pinned at 0.9.9. The WRITE side resolves the
// engine by absolute path everywhere; the READ side was never given a path at
// all, so it ran whatever was on PATH.
describe('ccrc install: ~/.local/bin/graphify converges onto the pinned venv (R3)', () => {
  const link = (home: string) => join(home, '.local', 'bin', 'graphify');
  const venv = (home: string) => join(home, '.ccrc', 'graphify-venv', 'bin', 'graphify');
  const SHIM = '#!/usr/bin/python3\n# -*- coding: utf-8 -*-\nimport sys\n'
    + 'from graphify.__main__ import main\nsys.exit(main())\n';

  it('WRITES the link when nothing is there', () => {
    const home = freshBox('ccrc-inst-gfx-path-new-');
    plantFakeVenv(home);
    rmSync(link(home), { force: true });
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(lstatSync(link(home)).isSymbolicLink()).toBe(true);
    expect(realpathSync(link(home))).toBe(realpathSync(venv(home)));
  });

  it('REPLACES a pip console-script shim — detected by content, not assumed', () => {
    const home = freshBox('ccrc-inst-gfx-path-shim-');
    plantFakeVenv(home);
    writeFileSync(link(home), SHIM, { mode: 0o755 });
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(lstatSync(link(home)).isSymbolicLink(), 'the stale pip shim survived').toBe(true);
    expect(realpathSync(link(home))).toBe(realpathSync(venv(home)));
    // …AND THE SHIM IT DESTROYED IS STILL ON DISK (D-1349). The step's own
    // comment claims `cmd_wrappers`' discipline, and that discipline is a
    // `cp -p` copy aside BEFORE the overwrite — this arm had none, so a file
    // ccrc did not write was unlinked with nothing kept. `cmd_wrappers`' name
    // shape exactly: `<name>.pre-ccrc-<UTC>`, the "." keeping it out of every
    // wrapper scan.
    const bin = readdirSync(join(home, '.local', 'bin'));
    const backups = bin.filter((f) => f.startsWith('graphify.pre-ccrc-'));
    expect(backups.length, "the operator's pip shim was replaced with no copy kept").toBe(1);
    expect(readFileSync(join(home, '.local', 'bin', backups[0]!), 'utf8')).toBe(SHIM);
    expect(r.stdout).toMatch(/the shim it replaced is at /);
    // The swap staged a temp name and renamed it; nothing of it survives.
    expect(bin.filter((f) => f.startsWith('.graphify.tmp')), 'a staged temp link leaked').toEqual([]);
  });

  it('is a NO-OP on a link that already points into the venv, and cuts no backup', () => {
    const home = freshBox('ccrc-inst-gfx-path-noop-');
    plantFakeVenv(home);
    rmSync(link(home), { force: true });
    symlinkSync(venv(home), link(home));
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/graphify on \$PATH already points at the pinned venv/);
    expect(readdirSync(join(home, '.local', 'bin')).filter((f) => f.startsWith('graphify.pre-ccrc-')),
      'a converged link was backed up as if it had been replaced').toEqual([]);
  });

  it('REPLACES a shim reached THROUGH a symlink, and orphans nothing (D-1351)', () => {
    // THE COMMONEST REAL STATE, and the one no fixture reached: a box that ran
    // `pipx install graphify` has a LINK on PATH pointing into a pipx venv,
    // and the file at the end of it is a console-script shim. "Symlink" is not
    // a verdict — this one resolves fine and is not the pinned venv, so the
    // content probes answer it, following the link exactly as `[ -f ]` does.
    // The arm that runs is REPLACE-with-backup, deliberately: content proves
    // what the thing is, and being reached through a link does not make it the
    // operator's hand-written launcher. Two consequences are pinned here
    // because they are surprising and were previously unspecified — `cp -p`
    // DEREFERENCES, so the keep-aside is a regular-file copy of the shim
    // rather than a copy of the link, and the pipx-owned file the link pointed
    // at is left untouched where it lies.
    const home = freshBox('ccrc-inst-gfx-path-linkshim-');
    plantFakeVenv(home);
    const pipx = join(home, '.local', 'pipx', 'venvs', 'graphify', 'bin');
    mkdirSync(pipx, { recursive: true });
    writeFileSync(join(pipx, 'graphify'), SHIM, { mode: 0o755 });
    rmSync(link(home), { force: true });
    symlinkSync(join(pipx, 'graphify'), link(home));
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/was a pip console-script shim -> repointed at the pinned venv/);
    expect(realpathSync(link(home)), 'a shim behind a link was not repointed')
      .toBe(realpathSync(venv(home)));
    const backups = readdirSync(join(home, '.local', 'bin'))
      .filter((f) => f.startsWith('graphify.pre-ccrc-'));
    expect(backups.length, 'the shim behind the link was replaced with no copy kept').toBe(1);
    const bak = join(home, '.local', 'bin', backups[0]!);
    expect(lstatSync(bak).isSymbolicLink(), 'the keep-aside is documented as a dereferenced COPY')
      .toBe(false);
    expect(readFileSync(bak, 'utf8')).toBe(SHIM);
    // The pipx install itself is somebody else's tree: ccrc unlinked its own
    // `$HOME/.local/bin` entry and touched nothing at the far end.
    expect(readFileSync(join(pipx, 'graphify'), 'utf8'), "a file outside ccrc's own bin was altered")
      .toBe(SHIM);
  });

  it('REFUSES a symlink at a NON-SHIM engine — the state the no-op arm used to swallow', () => {
    // A moved venv, an older layout's link, anything whose target is a real
    // engine that is NOT a console-script shim: the file is a SYMLINK, so the
    // arm that judges links is the one that answers, and what it points at is
    // an engine that is not the pinned one. (A link whose target IS a shim
    // takes the replace arm instead — the case above; the fixture here plants
    // a `#!/bin/sh` launcher precisely so the content probes say no.) Before
    // D-1348 no fixture in this suite ever planted this state — the four it
    // planted were absent, a pip shim, a link INTO the venv, and a
    // hand-written launcher — so the resolution comparison, the whole
    // mechanism of that arm, could be deleted with every test still green.
    const home = freshBox('ccrc-inst-gfx-path-stale-');
    plantFakeVenv(home);
    const stale = join(home, '.ccrc', 'graphify-venv.old', 'bin');
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, 'graphify'),
      '#!/bin/sh\necho "graphify 0.9.1"\nexit 0\n', { mode: 0o755 });
    rmSync(link(home), { force: true });
    symlinkSync(join(stale, 'graphify'), link(home));
    const r = runInstall(home, ['install']);
    // EXIT 1, and that is the CORRECT answer, not a fixture wart: the install
    // ran to completion (its `done — converged with N degraded step(s)` line
    // is asserted below) and its closing `ccrc doctor` then FAILed
    // `graphify-path`, because this box really does answer `graphify` with an
    // engine ccrc does not pin. Same shape as the hand-written-launcher case
    // below, which has never asserted a zero either. 3 is the install's word for it (every step done, doctor failed).
    expect(r.code, r.stderr).toBe(3);
    expect(r.stdout, 'a link at a different engine was called converged')
      .not.toMatch(/already points at the pinned venv/);
    expect(realpathSync(link(home)), 'the link ccrc refused was repointed anyway')
      .toBe(realpathSync(join(stale, 'graphify')));
    expect(r.stderr).toMatch(/ccrc did not write it/);
    expect(r.stdout).toMatch(/degraded step/);
  });

  it('LEAVES a link this box cannot resolve in place, degraded — empty is not "equal"', () => {
    // macOS below 12.3 has no `readlink -f` (`macos-platform.test.ts`: a floor
    // this repo accepts rather than shims). Both resolutions come back EMPTY
    // there, and an inline `[ "$(readlink -f a)" = "$(readlink -f b)" ]`
    // answers TRUE for every link on the box. The stub is that userland: one
    // hop still works, `-f` does not.
    const home = freshBox('ccrc-inst-gfx-path-noresolve-');
    plantFakeVenv(home);
    const stale = join(home, '.ccrc', 'graphify-venv.old', 'bin');
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, 'graphify'),
      '#!/bin/sh\necho "graphify 0.9.1"\nexit 0\n', { mode: 0o755 });
    rmSync(link(home), { force: true });
    symlinkSync(join(stale, 'graphify'), link(home));
    const r = runInstall(home, ['install'], {}, { stubs: {
      readlink: '#!/bin/sh\ncase "$1" in\n  -f) echo "readlink: illegal option -- f" >&2; exit 1 ;;\nesac\n'
        + `exec ${realPath('readlink')} "$@"\n`,
    } });
    // Exit 3 for the reason the case above states: the closing doctor resolves
    // with the REAL `realpath` (this stub only breaks `readlink -f`), sees the
    // stale engine, and FAILs `graphify-path`. The install step's own answer —
    // left in place, said out loud, counted degraded — is what is asserted.
    expect(r.code, r.stderr).toBe(3);
    expect(r.stdout, 'an unresolved comparison was reported as converged')
      .not.toMatch(/already points at the pinned venv/);
    expect(r.stderr).toMatch(/is a symlink this box cannot resolve/);
    expect(r.stdout).toMatch(/degraded step/);
    expect(realpathSync(link(home))).toBe(realpathSync(join(stale, 'graphify')));
  });

  itInstalls(2)('names a BROKEN link for what it measured — not for a cause it guessed (D-1352)', () => {
    // EMPTY FROM `readlink -f` IS ITSELF OVERLOADED. Measured with GNU
    // coreutils 9.4 on the box this was written on: `ln -s
    // /gone/deeper/bin/graphify x; readlink -f x` exits 1 printing nothing,
    // because `-f` requires every component but the last to exist. So a
    // perfectly capable userland reaches the empty that the "cannot resolve"
    // arm answers — and that arm's first cut told the operator their readlink
    // had no `-f`. The real trigger is ordinary: `pipx uninstall graphify`
    // leaves exactly this link behind. Both shapes are planted, because they
    // take different routes to the same arm and only the arm makes them agree:
    // parents GONE (`readlink -f` empty, would otherwise hit "cannot resolve")
    // and parents PRESENT (`readlink -f` answers a path, so the comparison is
    // unequal and it would otherwise fall through to the not-a-shim refusal).
    for (const [tag, mkdirParent] of [['gone', false], ['present', true]] as const) {
      const home = freshBox(`ccrc-inst-gfx-path-dangling-${tag}-`);
      plantFakeVenv(home);
      const target = join(home, '.local', 'pipx', 'venvs', 'graphify', 'bin', 'graphify');
      if (mkdirParent) mkdirSync(dirname(target), { recursive: true });
      rmSync(link(home), { force: true });
      symlinkSync(target, link(home));
      const r = runInstall(home, ['install']);
      expect(r.stderr, `${tag}: a broken link was not named as one`)
        .toMatch(/is a symlink whose target this box cannot reach/);
      expect(r.stderr, `${tag}: the target it read is not in the message`).toContain(target);
      expect(r.stderr, `${tag}: a cause nothing measured was asserted`)
        .not.toMatch(/readlink has no/);
      expect(r.stdout).toMatch(/degraded step/);
      expect(lstatSync(link(home)).isSymbolicLink(), `${tag}: the link was not left in place`)
        .toBe(true);
      expect(readlinkSync(link(home)), `${tag}: the link was repointed`).toBe(target);
    }
  });

  it('REFUSES a hand-written launcher with a remedy, and does not fail the install', () => {
    // A launcher ccrc did not write is the operator's, and this verb has no
    // --force: the `cmd_wrappers` rule, which refuses rather than destroying
    // something on the strength of a judgement it never made.
    const home = freshBox('ccrc-inst-gfx-path-hand-');
    plantFakeVenv(home);
    const hand = '#!/bin/bash\n# my own launcher\nexec /opt/graphify/bin/graphify "$@"\n';
    writeFileSync(link(home), hand, { mode: 0o755 });
    const r = runInstall(home, ['install']);
    expect(readFileSync(link(home), 'utf8'), 'a hand-written launcher was overwritten').toBe(hand);
    expect(r.stderr).toMatch(/ccrc did not write it/);
    expect(r.stderr).toMatch(/move it aside/);
    expect(r.stdout).toMatch(/degraded step/);
  });

  it('never touches /usr/local/bin/graphify', () => {
    // THE SLICE STARTS AT THE SIGNATURE, so the function's HEADER comment —
    // which does name that path, and should, since it is the reason the write
    // side resolves the engine absolutely — is outside it. Everything from
    // `_inst_graphify_engine() {` to the closing brace is in, comments
    // included, so no sentence inside the body may spell the path either.
    // `ccd/ccrc` carries three other mentions of `_inst_graphify_engine`
    // (the pin's single-definition comment, `cmd_install`'s sequence, and the
    // hooks-off header), none of them followed by `() {`, so the anchor is
    // unambiguous.
    const home = freshBox('ccrc-inst-gfx-path-root-');
    plantFakeVenv(home);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    const src = readFileSync(join(treeRoot(home), 'ccd', 'ccrc'), 'utf8');
    const at = src.indexOf('_inst_graphify_engine() {');
    expect(at, 'the function scan went vacuous').toBeGreaterThan(-1);
    const body = src.slice(at, src.indexOf('\n}\n', at));
    expect(body, 'the converge names a path outside $HOME').not.toMatch(/\/usr\/local\/bin/);
  });

  it('is skipped entirely on a server-role box', () => {
    const home = freshBox('ccrc-inst-gfx-path-server-');
    plantFakeVenv(home);
    rmSync(link(home), { force: true });
    runInstall(home, ['install', '--role', 'server']);
    expect(existsSync(link(home)), 'a server box runs no graphify').toBe(false);
  });
});

// R20a's opt-in (tmpHelpers' `removeTmpFixturesEachTest`), for the same reason as `ccrc-update-*.test.ts`: every
// `mkTmp` in this file is inside a test, no test reads another's home and none registers an `onTestFinished`, so
// each test's homes can go when it ends. Its one `afterAll` was otherwise left 41 homes, 584 MB and about 15,900
// entries, measured at 6.4 s on a loaded dev box and at 0.65 s on a re-run at load ~50: an end-of-file removal's
// cost swings tenfold with load and how cold the metadata has gone, not with the bytes alone. At the END of the
// file so no line above moves.
removeTmpFixturesEachTest();

// ── graph revision 2 GR8 (D-7354; spec §5.2, §6.1, §9.2): the sweep's units are RENDERED from the settings ──────────
// `deploy/systemd/ccd-graph-sweep.{timer,service}` are templates whose `OnUnitInactiveSec=` (`OnUnitActiveSec=` before
// D-7876) and `TimeoutStartSec=` are the defaults. `ccrc install`/`update` (`_inst_units`) and `deploy.sh agent`
// (`_graph_units`) render them through `_inst_graph_timer` and `_inst_graph_service` in ccd/ccrc, from the graph
// settings `_gr_knobs` validates: the period is CCRC_GRAPH_REFRESH_SECS, the start timeout BUDGET x (SLOT_WAIT_SECS +
// BUILD_TIMEOUT) + 600. Unset, both render the template's bytes. Every bash run below is a FIXED driver: paths and values arrive as arguments or environment.
const GRAPH_TIMER_T = join(REPO, 'deploy', 'systemd', 'ccd-graph-sweep.timer');
const GRAPH_SERVICE_T = join(REPO, 'deploy', 'systemd', 'ccd-graph-sweep.service');

/** A clean environment for the renderer: no graph setting leaks in from the developer's shell. */
function graphEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C' };
  return { ...env, ...extra };
}

/** Source ccd/ccrc (its dispatch is guarded), then call `<fn> <template> <dest>`. `envFile` lines go to the fixture
 *  box's ~/.ccrc/ccrc.env. */
function renderGraphUnit(fn: '_inst_graph_timer' | '_inst_graph_service', template: string,
  extra: Record<string, string> = {}, envFile?: string[]): Result & { dest: string } {
  const home = mkTmp('ccrc-graph-unit-');
  if (envFile !== undefined) {
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'ccrc.env'), envFile.map((l) => `${l}\n`).join(''));
  }
  const driver = join(home, 'driver.sh');
  writeFileSync(driver, '. "$1" || exit 97\nshift\nf="$1"\nshift\n"$f" "$@"\n');
  const dest = join(home, 'unit.out');
  const r = spawnSync(BASH, [driver, ccrcIn(REPO), fn, template, dest], { encoding: 'utf8', env: graphEnv(home, extra) });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', dest };
}

/** The template with one directive's value replaced; every other byte unchanged. */
function withValue(template: string, directive: string, value: string): string {
  const t = readFileSync(template, 'utf8');
  const re = new RegExp(`^${directive}=.*$`, 'm');
  if (!re.test(t)) throw new Error(`${template} carries no ${directive}= line`);
  return t.replace(re, `${directive}=${value}`);
}

describe('N14: the sweep\'s timer and service are rendered from the graph settings (D-7354, spec §5.2)', () => {
  it('characterization: the templates carry today\'s values, the defaults the formula gives (15min; 4 x (600 + 600) + 600)', () => {
    expect(readFileSync(GRAPH_TIMER_T, 'utf8').split('\n').filter((l) => l.startsWith('OnUnitInactiveSec='))).toEqual(['OnUnitInactiveSec=15min']);
    expect(readFileSync(GRAPH_SERVICE_T, 'utf8').split('\n').filter((l) => l.startsWith('TimeoutStartSec='))).toEqual(['TimeoutStartSec=5400']);
  });

  // D-7876: the period counts from the END of the previous pass (OnUnitInactiveSec=), so no pass starts in the second
  // the last one finished, as 27 of one day's passes did under OnUnitActiveSec= while each ran longer than the period.
  // The mutant row: the template's key reverted to OnUnitActiveSec= is refused by the renderer, so a revert reds here.
  it('the timer counts from the previous pass\'s end: one OnUnitInactiveSec= line, no OnUnitActiveSec= line (D-7876)', () => {
    const lines = readFileSync(GRAPH_TIMER_T, 'utf8').split('\n');
    expect(lines.filter((l) => /^OnUnit(Active|Inactive)Sec=/.test(l))).toEqual(['OnUnitInactiveSec=15min']);
    const home = mkTmp('ccrc-graph-unit-revert-');
    const reverted = join(home, 'reverted.timer');
    writeFileSync(reverted, readFileSync(GRAPH_TIMER_T, 'utf8').replace(/^OnUnitInactiveSec=/m, 'OnUnitActiveSec='));
    const r = renderGraphUnit('_inst_graph_timer', reverted);
    expect(r.code, 'a template whose key reverted is refused').not.toBe(0);
    expect(r.stderr).toMatch(/exactly one OnUnitInactiveSec= line/);
    expect(existsSync(r.dest)).toBe(false);
  });

  // D-7876: the sweep's own unit gets a finite swap cap (it was MemorySwapMax=infinity under MemoryMax=6G); the builds
  // are capped by ccrctests.slice, so this caps the sweep's own git, jq and bookkeeping. The renderer touches only
  // TimeoutStartSec=, so the installed unit carries the template's MemorySwapMax= byte for byte.
  it('the service carries one finite MemorySwapMax= (512M), and the rendered unit keeps it byte for byte (D-7876)', () => {
    const t = readFileSync(GRAPH_SERVICE_T, 'utf8');
    expect(t.split('\n').filter((l) => l.startsWith('MemorySwapMax='))).toEqual(['MemorySwapMax=512M']);
    expect(t.split('\n').filter((l) => l.startsWith('MemoryMax='))).toEqual(['MemoryMax=6G']);
    const r = renderGraphUnit('_inst_graph_service', GRAPH_SERVICE_T, {}, ['CCRC_GRAPH_BUDGET=2']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(r.dest, 'utf8').split('\n').filter((l) => l.startsWith('MemorySwapMax='))).toEqual(['MemorySwapMax=512M']);
  });

  it('unset: both render the template byte for byte, at 644, with nothing on stderr', () => {
    for (const [fn, t] of [['_inst_graph_timer', GRAPH_TIMER_T], ['_inst_graph_service', GRAPH_SERVICE_T]] as const) {
      const r = renderGraphUnit(fn, t);
      expect(r.code, r.stderr).toBe(0);
      expect(readFileSync(r.dest)).toEqual(readFileSync(t));
      expect(statSync(r.dest).mode & 0o777).toBe(0o644);
      expect(readdirSync(dirname(r.dest)).filter((n) => n.startsWith('unit.out.')), 'no staging file is left').toEqual([]);
      expect(r.stderr).toBe('');
    }
  });

  it('CCRC_GRAPH_REFRESH_SECS sets the period: whole minutes as min, anything else as seconds', () => {
    for (const [secs, want] of [['1800', '30min'], ['90', '90s'], ['900', '15min']] as const) {
      const r = renderGraphUnit('_inst_graph_timer', GRAPH_TIMER_T, { CCRC_GRAPH_REFRESH_SECS: secs });
      expect(r.code, r.stderr).toBe(0);
      expect(readFileSync(r.dest, 'utf8'), secs).toBe(withValue(GRAPH_TIMER_T, 'OnUnitInactiveSec', want));
    }
  });

  it('the start timeout is BUDGET x (SLOT_WAIT_SECS + BUILD_TIMEOUT) + 600, read from the box\'s ccrc.env', () => {
    const r = renderGraphUnit('_inst_graph_service', GRAPH_SERVICE_T, {},
      ['CCRC_GRAPH_BUDGET=2', 'CCRC_GRAPH_SLOT_WAIT_SECS=300', 'CCRC_GRAPH_BUILD_TIMEOUT=900']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(r.dest, 'utf8')).toBe(withValue(GRAPH_SERVICE_T, 'TimeoutStartSec', String(2 * (300 + 900) + 600)));
  });

  it('a value that is not its shape keeps the default and warns with the key, the value and where it came from', () => {
    const r = renderGraphUnit('_inst_graph_timer', GRAPH_TIMER_T, { CCRC_GRAPH_REFRESH_SECS: 'soon' });
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(r.dest)).toEqual(readFileSync(GRAPH_TIMER_T));
    expect(r.stderr).toMatch(/WARN.*CCRC_GRAPH_REFRESH_SECS: 'soon' from the environment/);
  });

  it('a template without exactly one such line is refused, and nothing at the destination is replaced', () => {
    const home = mkTmp('ccrc-graph-unit-bad-');
    const bad = join(home, 'bad.timer');
    writeFileSync(bad, '[Timer]\nOnBootSec=5min\n');
    const r = renderGraphUnit('_inst_graph_timer', bad);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toMatch(/exactly one OnUnitInactiveSec= line/);
    expect(existsSync(r.dest)).toBe(false);
  });

  it('_inst_units renders both through the two functions; no verbatim _inst_atomic copy of either remains', () => {
    const src = readFileSync(ccrcIn(REPO), 'utf8');
    const body = /\n_inst_units\(\) \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
    const code = body.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(code).not.toMatch(/_inst_atomic "\$tree\/deploy\/systemd\/ccd-graph-sweep\./);
    expect(code.match(/_inst_graph_service "\$tree\/deploy\/systemd\/ccd-graph-sweep\.service" "\$dir\/ccd-graph-sweep\.service"/g) ?? []).toHaveLength(1);
    expect(code.match(/_inst_graph_timer "\$tree\/deploy\/systemd\/ccd-graph-sweep\.timer" "\$dir\/ccd-graph-sweep\.timer"/g) ?? []).toHaveLength(1);
  });

  itLinux('install renders the box\'s period, and a later install (update\'s spine) re-renders when the setting changes', () => {
    const home = freshBox('ccrc-inst-gfx-units-');
    plantFakeVenv(home);
    const unit = (n: string): string => join(home, '.config', 'systemd', 'user', n);
    // A first install writes sized.env from this machine (effortless install wave 2), which sizes CCRC_GRAPH_BUDGET; the
    // environment beats it, so the budget is pinned at its built-in 4 and the service renders as the template.
    const r = runInstall(home, ['install'], { CCRC_GRAPH_BUDGET: '4' });
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(unit('ccd-graph-sweep.timer'))).toEqual(readFileSync(GRAPH_TIMER_T));
    expect(readFileSync(unit('ccd-graph-sweep.service'))).toEqual(readFileSync(GRAPH_SERVICE_T));
    const r2 = runInstall(home, ['install'], { CCRC_GRAPH_REFRESH_SECS: '1800', CCRC_GRAPH_BUDGET: '2' });
    expect(r2.code, r2.stderr).toBe(0);
    expect(readFileSync(unit('ccd-graph-sweep.timer'), 'utf8')).toBe(withValue(GRAPH_TIMER_T, 'OnUnitInactiveSec', '30min'));
    expect(readFileSync(unit('ccd-graph-sweep.service'), 'utf8')).toBe(withValue(GRAPH_SERVICE_T, 'TimeoutStartSec', '3000'));
    // AN EXPLICIT BOUND, as ccrc-install-role.test.ts's two-spine cases carry: two whole install spines.
    // 7.0 s to 10.7 s in green PR and queue shards; 20.1 s in a 2-worker PR shard whose change touched no part of
    // the install, the single-spine cases beside it at their usual 5.2 s — past the 20 s Linux default though
    // nothing here was wrong.
  }, scaled(60_000));
});

/** deploy.sh's AGENT_BUILD_CMD, split the way slice-limits-config.test.ts splits it. */
function agentBuildLinks(): { defs: string; links: string[] } {
  const deploy = readFileSync(join(REPO, 'deploy', 'deploy.sh'), 'utf8');
  const m = /AGENT_BUILD_CMD='([\s\S]*?)'/.exec(deploy);
  if (!m) throw new Error('deploy.sh has no single-quoted AGENT_BUILD_CMD');
  const body = m[1]!;
  const cut = body.indexOf('\ncd ~/ccrc/agent');
  if (cut < 0) throw new Error('AGENT_BUILD_CMD no longer starts its chain with `cd ~/ccrc/agent`');
  return { defs: body.slice(0, cut), links: body.slice(cut + 1).split('&&').map((s) => s.replace(/\\\s*$/, '').trim()) };
}

describe('deploy.sh agent renders the sweep\'s units through the same functions (D-7354)', () => {
  const { defs, links } = agentBuildLinks();
  const placing = links.filter((l) => l.includes('ccd-graph-sweep.'));

  it('two _graph_units links, of _slice_limits_unit\'s shape, and no _unit_atomic copy of either unit', () => {
    expect(placing.filter((l) => l.startsWith('_unit_atomic'))).toEqual([]);
    expect(placing).toEqual([
      '_graph_units service ~/ccrc/deploy/systemd/ccd-graph-sweep.service ~/.config/systemd/user/ccd-graph-sweep.service',
      '_graph_units timer ~/ccrc/deploy/systemd/ccd-graph-sweep.timer ~/.config/systemd/user/ccd-graph-sweep.timer',
    ]);
    expect(defs.split('\n')).toContain(
      '_graph_units() { bash -c ". \\"\\$1\\" || exit 1; _inst_graph_\\$2 \\"\\$3\\" \\"\\$4\\"" graph-units ~/ccrc/ccd/ccrc "$1" "$2" "$3"; }');
  });

  it('the timer-enable lines are unchanged: deploy.sh enables and starts the sweep timer once, ccrc through _inst_enable_timer', () => {
    const deploy = readFileSync(join(REPO, 'deploy', 'deploy.sh'), 'utf8');
    expect(deploy.split('\n').filter((l) => l.includes('systemctl --user enable --now ccd-graph-sweep.timer'))).toHaveLength(1);
    expect(readFileSync(ccrcIn(REPO), 'utf8').split('\n').filter((l) => l.includes('_inst_enable_timer graphify ccd-graph-sweep.timer')))
      .toEqual(['  [ "$INST_ROLE" = server ] || _inst_enable_timer graphify ccd-graph-sweep.timer']);
  });

  for (const [label, envFile, timer, service] of [
    ['no ccrc.env: the templates\' bytes', undefined, null, null],
    ['the box\'s ccrc.env: its values', ['CCRC_GRAPH_REFRESH_SECS=600', 'CCRC_GRAPH_BUDGET=1'], '10min', '1800'],
  ] as const) {
    it(`the box-side half renders from the box's config (${label})`, () => {
      const home = mkTmp('ccrc-graph-deploy-');
      symlinkSync(REPO, join(home, 'ccrc'));
      if (envFile !== undefined) {
        mkdirSync(join(home, '.ccrc'), { recursive: true });
        writeFileSync(join(home, '.ccrc', 'ccrc.env'), envFile.map((l) => `${l}\n`).join(''));
      }
      const mkdirs = links.filter((l) => l.startsWith('mkdir -p ~/.config/systemd/user'));
      const driver = join(home, 'deploy-lane.sh');
      writeFileSync(driver, `${defs}\n${[...mkdirs, ...placing].join(' \\\n  && ')}\n`);
      const r = spawnSync(BASH, [driver], { encoding: 'utf8', cwd: home, env: graphEnv(home) });
      expect(r.status, r.stderr).toBe(0);
      const unit = (n: string): string => join(home, '.config', 'systemd', 'user', n);
      expect(readFileSync(unit('ccd-graph-sweep.timer'), 'utf8'))
        .toBe(timer === null ? readFileSync(GRAPH_TIMER_T, 'utf8') : withValue(GRAPH_TIMER_T, 'OnUnitInactiveSec', timer));
      expect(readFileSync(unit('ccd-graph-sweep.service'), 'utf8'))
        .toBe(service === null ? readFileSync(GRAPH_SERVICE_T, 'utf8') : withValue(GRAPH_SERVICE_T, 'TimeoutStartSec', service));
    });
  }
});

describe('install and update: the graph store and the sweep\'s hold (D-7360, D-7365)', () => {
  itInstalls(2)('install creates the store root with its .ccrc-graph-store marker, and a second run keeps it', () => {
    const home = freshBox('ccrc-inst-gfx-store-');
    plantFakeVenv(home);
    const r = runInstall(home, ['install']);
    expect(r.code, r.stderr).toBe(0);
    const marker = join(home, '.ccrc', 'graphs', '.ccrc-graph-store');
    expect(existsSync(marker)).toBe(true);
    const before = readFileSync(marker);
    expect(runInstall(home, ['install']).code).toBe(0);
    expect(readFileSync(marker)).toEqual(before);
  });

  // The store step warns and goes on to the end of the verb; the verb's exit is then its closing doctor's
  // (`_inst_doctor_tail`), and the doctor FAILs a store root that is missing or carries no marker (spec section 8,
  // D-7353). So the exit is 1 and the reason is the doctor's graphify line, never the store step dying. The doctor
  // reads the graph settings from ccrc.env alone (D-7348): a root set only in install's environment leaves the
  // doctor on the default root, which install never created; a root set in ccrc.env is the one both read.
  it.each([
    ['install\'s environment', 'env', /^FAIL graphify: .*the graph store \S+\/\.ccrc\/graphs does not exist/],
    ['the box\'s ccrc.env', 'file', /^FAIL graphify: .*not-a-store carries no store marker/],
  ] as const)('a configured store root (set in %s) that holds someone else\'s files is not adopted: install warns, goes on, and its doctor FAILs the store', (_label, where, doctorFail) => {
    const home = freshBox('ccrc-inst-gfx-store-foreign-');
    plantFakeVenv(home);
    const foreign = join(home, 'not-a-store');
    mkdirSync(foreign);
    writeFileSync(join(foreign, 'keep.txt'), 'mine\n');
    if (where === 'file') {
      mkdirSync(join(home, '.ccrc'), { recursive: true });
      writeFileSync(join(home, '.ccrc', 'ccrc.env'), `CCRC_GRAPH_STORE=${foreign}\n`);
    }
    const r = runInstall(home, ['install'], where === 'env' ? { CCRC_GRAPH_STORE: foreign } : {});
    expect(r.stderr).toMatch(/graphify: WARN: .*no \.ccrc-graph-store marker; refusing to adopt it/);
    expect(existsSync(join(foreign, '.ccrc-graph-store'))).toBe(false);
    expect(readFileSync(join(foreign, 'keep.txt'), 'utf8')).toBe('mine\n');
    const doctorLine = r.stdout.split('\n').find((l) => /^(PASS|WARN|FAIL) graphify:/.test(l)) ?? '';
    expect(doctorLine, r.stdout).toMatch(doctorFail);
    expect(r.code, r.stdout + r.stderr).toBe(3);
  });

  itInstalls(2, itLinux)('install (and so update, whose spine it is) leaves ~/.ccrc/graph-sweep-paused in place while it enables the timer', () => {
    const home = freshBox('ccrc-inst-gfx-paused-');
    plantFakeVenv(home);
    const paused = join(home, '.ccrc', 'graph-sweep-paused');
    mkdirSync(dirname(paused), { recursive: true });
    writeFileSync(paused, 'held by the operator\n');
    for (const extra of [{}, { CCRC_GRAPH_REFRESH_SECS: '1800' }]) {
      const r = runInstall(home, ['install'], extra);
      expect(r.code, r.stderr).toBe(0);
      expect(readFileSync(paused, 'utf8')).toBe('held by the operator\n');
    }
    const calls = readFileSync(join(home, 'systemctl-calls'), 'utf8').split('\n').map((l) => l.split('\t')[0]);
    expect(calls.filter((c) => c === '--user enable --now ccd-graph-sweep.timer')).toHaveLength(2);
  });
});

describe('N20: ccrc uninstall removes a marked store and its links, and nothing else (D-7354, spec §9.2)', () => {
  it('a marked store goes, read-only builds included, with every in-tree link into it; a link elsewhere stays', () => {
    const home = freshBox('ccrc-uninst-gfx-store-');
    plantFakeVenv(home);
    const repoA = makeFixtureRepo(home, 'projects/repoA');
    mkdirSync(join(home, 'worktrees', 'repoA'), { recursive: true });
    const ws1 = join(home, 'worktrees', 'repoA', 'ws1');
    execFileSync('git', ['-C', repoA, 'worktree', 'add', '-q', ws1, '-b', 'ws1']);
    expect(runInstall(home, ['install']).code).toBe(0);
    const store = realpathSync(join(home, '.ccrc', 'graphs'));
    const build = join(store, 'repoA-0123abcd', 'builds', 'b1');
    mkdirSync(build, { recursive: true });
    writeFileSync(join(build, 'graph.json'), '{}\n');
    chmodSync(join(build, 'graph.json'), 0o444);
    chmodSync(build, 0o555);
    symlinkSync(build, join(store, 'repoA-0123abcd', 'current'));
    for (const t of [repoA, ws1]) symlinkSync(join(store, 'repoA-0123abcd', 'current'), join(t, 'graphify-out'));
    const elsewhere = join(home, 'elsewhere');
    mkdirSync(elsewhere);
    const repoB = makeFixtureRepo(home, 'projects/repoB');
    symlinkSync(elsewhere, join(repoB, 'graphify-out'));

    const r = runInstall(home, ['uninstall', '--force']);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(store)).toBe(false);
    for (const t of [repoA, ws1]) expect(() => lstatSync(join(t, 'graphify-out')), t).toThrow();
    expect(readlinkSync(join(repoB, 'graphify-out'))).toBe(elsewhere);
    expect(r.stdout).toMatch(/^uninstall: graphify: the graph store .* removed, and 2 link\(s\) into it$/m);
  });

  it('a store root without the .ccrc-graph-store marker is refused: it and every file in it stay', () => {
    const home = freshBox('ccrc-uninst-gfx-nomark-');
    plantFakeVenv(home);
    expect(runInstall(home, ['install']).code).toBe(0);
    const foreign = join(home, 'not-a-store');
    mkdirSync(foreign);
    writeFileSync(join(foreign, 'keep.txt'), 'mine\n');
    const r = runInstall(home, ['uninstall', '--force'], { CCRC_GRAPH_STORE: foreign });
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(join(foreign, 'keep.txt'), 'utf8')).toBe('mine\n');
    expect(r.stdout).toMatch(/^uninstall: graphify: .*not-a-store has no graph-store marker — left in place$/m);
    expect(existsSync(join(home, '.ccrc', 'graphs', '.ccrc-graph-store')), 'the default store is not the configured one: untouched').toBe(true);
  });
});

// Kit W2, Task 2: the installer also converges the assembled tree at `CCRC_GRAPHIFY_STAGED` (default
// `~/.cc-sessions/graphify-skill`), where the ccrc package step copies it from. Run straight, in a fixture HOME.
describe('install-graphify-skill.sh: the staged copy (Kit W2)', () => {
  const treeBytes = (dir: string): string[] => {
    const out: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) { out.push(`d ${p.slice(dir.length)}`); walk(p); }
        else out.push(`f ${p.slice(dir.length)} ${readFileSync(p).toString('base64')}`);
      }
    };
    walk(dir);
    return out.sort();
  };
  const runScript = (home: string, staged: string, pkg: string, homeDir: string) =>
    spawnSync(BASH, [join(REPO, 'ccd', 'install-graphify-skill.sh'), '--homes', homeDir], {
      env: { PATH: process.env['PATH'] ?? '', HOME: home, CCRC_GRAPHIFY_PKG: pkg, CCRC_GRAPHIFY_PIN: '0.9.9', CCRC_GRAPHIFY_STAGED: staged },
      encoding: 'utf8',
    });

  it('converges byte for byte with what a home gets, and a second run leaves it untouched', () => {
    const home = mkTmp('ccrc-gfx-staged-');
    const pkg = join(home, 'pkg');
    mkdirSync(join(pkg, 'skills', 'claude', 'references'), { recursive: true });
    writeFileSync(join(pkg, 'skill.md'), skillMd(PKG_DESCRIPTION));
    writeFileSync(join(pkg, 'skills', 'claude', 'references', 'update.md'), 'ref\n');
    const acct = join(home, '.claude-lane-a');
    mkdirSync(acct, { recursive: true });
    const staged = join(home, 'staging', 'graphify-skill');
    const r = runScript(home, staged, pkg, acct);
    expect(r.status, r.stderr).toBe(0);
    const homeCopy = join(acct, 'skills', 'graphify');
    expect(treeBytes(staged)).toEqual(treeBytes(homeCopy));
    expect(readFileSync(join(staged, 'SKILL.md'), 'utf8')).toBe(installedSkillMd(PKG_DESCRIPTION));
    expect(readFileSync(join(staged, '.graphify_version'), 'utf8')).toBe('0.9.9');
    expect(existsSync(join(home, '.cc-sessions', 'graphify-skill')), 'the override is the only place it staged').toBe(false);
    const st = statSync(join(staged, 'SKILL.md'));
    const dst = statSync(staged);
    const r2 = runScript(home, staged, pkg, acct);
    expect(r2.status, r2.stderr).toBe(0);
    expect(statSync(join(staged, 'SKILL.md')).ino).toBe(st.ino);
    expect(statSync(join(staged, 'SKILL.md')).mtimeMs).toBe(st.mtimeMs);
    expect(statSync(staged).ino).toBe(dst.ino);
    expect(statSync(staged).mtimeMs).toBe(dst.mtimeMs);
    // A drifted staged copy converges back.
    writeFileSync(join(staged, 'SKILL.md'), 'drift\n');
    expect(runScript(home, staged, pkg, acct).status).toBe(0);
    expect(treeBytes(staged)).toEqual(treeBytes(homeCopy));
  });
});
