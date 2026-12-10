// The test box, Part A, TB0 (D-7402; plan #1874): today's `ccrc test`, pinned before any remote code lands.
//
// THE SWITCH OFF IS TODAY. Every later Part A task keeps these rows green with no switch marker and no test box url
// set: for each pinned command, `ccrc test`'s stdout, stderr, exit status and the processes it forks equal the
// literals below. A task that changes one of them changes what the fleet host does with the switch off, and that is
// the one thing Part A may not do.
//
// Four blocks:
// - wrapperToday(): five calls of ccd/ccrc-test in a fixture HOME, each recorded as a literal.
// - exitContract(): the wrapper never exits 75, and its EXIT paragraph names exit codes 1 and 2 only.
// - testboxReaders(): the tracked files outside docs/ that name a test box setting or the remote-live marker.
// - exit75Heads(): no package script spells `exit 75`.
//
// The fixture is ccrc-test-wrapper.test.ts's (that file exports nothing, so its stubs are copied here, unchanged in
// what they log): `systemctl` logs its argv and answers `show` from fixture files, `systemd-run` logs its argv and
// execs the command after `--`. The pinned commands are stubs too (`./node_modules/.bin/vitest`, `.../tsc` in the
// fixture cwd, `npm` on the fixture PATH), each logging its own argv, so no real test runs. `CCRC_PROC_ROOT` names a
// fixture /proc whose cgroup is outside ccrctests.slice, so the pins hold when this file itself runs under
// `ccrc test` (ALREADY INSIDE, ccd/ccrc-test#_tinside, would otherwise exec the command directly).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { platformContrast } from './platformFixtures.js';
import { MANUAL_PATH } from './manualText.js';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRAPPER = path.join(REPO, 'ccd', 'ccrc-test');
const SELF = 'server/test/testbox-pins.test.ts';
const HAS_FLOCK = spawnSync('sh', ['-c', 'command -v flock'], { encoding: 'utf8' }).status === 0;
/** macOS: a heavy run's queue needs `flock`, which macOS does not ship; without one the wrapper says so, a line these
 *  literals do not hold. Linux (CI and the fleet host) always has it. */

const SYSTEMCTL = `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/systemctl.log"
if [ "$1" = --user ] && [ "$2" = show ]; then
  if [ "$4" = -p ] && [ "$5" = LoadState ] && [ "$6" = --value ]; then
    if [ -f "$HOME/fixture-loadstate" ]; then cat "$HOME/fixture-loadstate"; else echo loaded; fi; exit 0
  fi
  if [ "$4" = -p ] && [ "$5" = ControlGroup ] && [ "$6" = --value ]; then
    [ -f "$HOME/fixture-cg" ] && cat "$HOME/fixture-cg"; exit 0
  fi
  [ -f "$HOME/fixture-slice-show" ] && cat "$HOME/fixture-slice-show"; exit 0
fi
if [ "$1" = --user ] && [ "$2" = stop ]; then
  u="\${3%.scope}"; [ -f "$HOME/$u.pids" ] && while read -r p; do kill -KILL "$p" 2>/dev/null; done < "$HOME/$u.pids"; exit 0
fi
if [ "$1" = --user ] && [ "$2" = set-property ]; then
  [ -f "$HOME/fixture-setprop-rc" ] && exit "$(cat "$HOME/fixture-setprop-rc")"; exit 0
fi
exit 0
`;
const SYSTEMD_RUN = `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/systemd-run.log"
for a in "$@"; do case "$a" in --unit=*) echo $$ >> "$HOME/\${a#--unit=}.pids" ;; --) break ;; esac; done
while [ $# -gt 0 ] && [ "$1" != -- ]; do shift; done
shift
exec "$@"
`;
/** A pinned command's stand-in: it logs its own name and argv, says it ran, and exits with a code of its own. */
const commandStub = (name: string, rc: number): string => `#!/bin/sh
printf '%s %s\\n' '${name}' "$*" >> "$HOME/commands.log"
echo '${name} stub ran'
exit ${rc}
`;

const SLICE_SHOW = 'LoadState=loaded\nMemoryCurrent=1610612736\nMemoryMax=6442450944\nMemorySwapMax=1073741824\nCPUWeight=20\nCPUQuotaPerSecUSec=4s\nIOWeight=20\n';

interface Box { home: string; env: NodeJS.ProcessEnv }
function box(): Box {
  const home = mkTmp('testbox-pins-');
  const bin = path.join(home, 'bin');
  const nm = path.join(home, 'node_modules', '.bin');
  const proc = path.join(home, 'proc', 'self');
  for (const d of [bin, nm, proc]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(bin, 'systemctl'), SYSTEMCTL, { mode: 0o755 });
  writeFileSync(path.join(bin, 'systemd-run'), SYSTEMD_RUN, { mode: 0o755 });
  writeFileSync(path.join(bin, 'npm'), commandStub('npm', 0), { mode: 0o755 });
  writeFileSync(path.join(nm, 'vitest'), commandStub('vitest', 0), { mode: 0o755 });
  writeFileSync(path.join(nm, 'tsc'), commandStub('tsc', 1), { mode: 0o755 });
  writeFileSync(path.join(proc, 'cgroup'), '0::/user.slice/user-1000.slice/session-1.scope\n');
  writeFileSync(path.join(home, 'fixture-slice-show'), SLICE_SHOW);
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('CCRC_')) env[k] = v;
  Object.assign(env, {
    HOME: home, PATH: `${bin}:${process.env['PATH'] ?? ''}`, CCRC_TEST_POLL_S: '0.1', CCRC_PROC_ROOT: path.join(home, 'proc'),
  });
  return { home, env };
}

/** One call, as the pins read it: the fixture HOME is spelled `$HOME` and the wrapper's pid (in its scope's unit name)
 *  `<pid>`, so a literal holds from run to run. */
interface Pin { stdout: string; stderr: string; status: number | null; systemctl: string[]; systemdRun: string[]; commands: string[] }
function today(args: string[]): Pin {
  const b = box();
  const r = spawnSync('bash', [WRAPPER, ...args], { env: b.env, encoding: 'utf8', cwd: b.home, timeout: 60000 });
  const norm = (s: string): string => s.split(b.home).join('$HOME').replace(/ccrc-test-\d+/g, 'ccrc-test-<pid>');
  const lines = (name: string): string[] => {
    const f = path.join(b.home, name);
    return existsSync(f) ? norm(readFileSync(f, 'utf8')).split('\n').filter((l) => l !== '') : [];
  };
  return {
    stdout: norm(r.stdout), stderr: norm(r.stderr), status: r.status,
    systemctl: lines('systemctl.log'), systemdRun: lines('systemd-run.log'), commands: lines('commands.log'),
  };
}

const VITEST = ['--', './node_modules/.bin/vitest', 'run', 'test/a.test.ts'];
const TSC = ['--heavy', '--', './node_modules/.bin/tsc', '--noEmit'];
const NPM_TEST = ['--', 'npm', 'test'];
const STATUS = ['--status'];
const USAGE = ['--bogus'];

const SET_PROPERTY = '--user set-property --runtime ccrctests.slice MemoryMax=6G MemorySwapMax=1G CPUWeight=20 CPUQuota=400% IOWeight=20';
const RUN_PREFIX = '--user --scope --quiet --collect --slice=ccrctests.slice --unit=ccrc-test-<pid>';
/** A contained run, in order: the slice is loaded, its five limits applied, the OOM count read, the command run, its
 *  scope stopped, the OOM count read again. */
const RUN_SYSTEMCTL = [
  '--user show ccrctests.slice -p LoadState --value',
  SET_PROPERTY,
  '--user show ccrctests.slice -p ControlGroup --value',
  '--user stop ccrc-test-<pid>.scope',
  '--user show ccrctests.slice -p ControlGroup --value',
];
const USAGE_PIN: Pin = {
  stdout: '',
  stderr: 'ccrc test: unknown argument: --bogus\n'
    + "usage: ccrc test [--heavy|--light] [--] <command> [<arg>...] | --classify [--] <command>... | --classify-shell [--] '<line>' | --status\n",
  status: 2, systemctl: [], systemdRun: [], commands: [],
};

describe('wrapperToday(): the switch off is today (D-7402)', () => {
  // Each pinned command is one claim with two arms. Linux (CI and the fleet host) runs it in the slice; macOS has no
  // user manager, so the run is not contained and says so, and the queue still applies.
  const DARWIN_SAYS = 'ccrc test: this box has no systemd user manager (macOS), so the run is not contained; the queue still applies\n';
  platformContrast('a light vitest run', {
    darwin: ['uncontained, says so, its own exit', () => {
      expect(today(VITEST)).toEqual({
        stdout: 'vitest stub ran\n', stderr: DARWIN_SAYS, status: 0, systemctl: [], systemdRun: [], commands: ['vitest run test/a.test.ts'],
      });
    }],
    linux: ['in the slice, at once, its own exit', () => {
      expect(today(VITEST)).toEqual({
        stdout: 'vitest stub ran\n', stderr: '', status: 0,
        systemctl: RUN_SYSTEMCTL,
        systemdRun: [`${RUN_PREFIX} --description=ccrc test: ./node_modules/.bin/vitest run test/a.test.ts -- ./node_modules/.bin/vitest run test/a.test.ts`],
        commands: ['vitest run test/a.test.ts'],
      });
    }],
  });
  // The heavy rows' darwin arm needs `flock` for the queue (see HAS_FLOCK); a Mac without one has nothing to pin here,
  // the same early return ccrc-test-wrapper.test.ts's queue contrast takes.
  platformContrast('a --heavy tsc run', {
    darwin: ['uncontained, says so, its own exit', () => {
      if (!HAS_FLOCK) return;
      expect(today(TSC)).toEqual({
        stdout: 'tsc stub ran\n', stderr: DARWIN_SAYS, status: 1, systemctl: [], systemdRun: [], commands: ['tsc --noEmit'],
      });
    }],
    linux: ['queued for a slot, in the slice, its own exit', () => {
      expect(today(TSC)).toEqual({
        stdout: 'tsc stub ran\n', stderr: '', status: 1,
        systemctl: RUN_SYSTEMCTL,
        systemdRun: [`${RUN_PREFIX} --description=ccrc test: ./node_modules/.bin/tsc --noEmit -- ./node_modules/.bin/tsc --noEmit`],
        commands: ['tsc --noEmit'],
      });
    }],
  });
  platformContrast('npm test reads heavy', {
    darwin: ['uncontained, says so, its own exit', () => {
      if (!HAS_FLOCK) return;
      expect(today(NPM_TEST)).toEqual({
        stdout: 'npm stub ran\n', stderr: DARWIN_SAYS, status: 0, systemctl: [], systemdRun: [], commands: ['npm test'],
      });
    }],
    linux: ['queued for a slot, in the slice, its own exit', () => {
      expect(today(NPM_TEST)).toEqual({
        stdout: 'npm stub ran\n', stderr: '', status: 0,
        systemctl: RUN_SYSTEMCTL,
        systemdRun: [`${RUN_PREFIX} --description=ccrc test: npm test -- npm test`],
        commands: ['npm test'],
      });
    }],
  });
  platformContrast('--status', {
    darwin: ['says runs are not contained', () => {
      expect(today(STATUS)).toEqual({
        stdout: 'no user manager here, so runs are not contained; heavy slots 0 of 2 held, 0 waiting\n',
        stderr: '', status: 0, systemctl: [], systemdRun: [], commands: [],
      });
    }],
    linux: ['one line, the slice and the queue', () => {
      expect(today(STATUS)).toEqual({
        stdout: 'ccrctests.slice holds 1.5G of its 6.0G memory cap, swap cap 1.0G, CPU weight 20, CPU quota 4s per second, IO weight 20; heavy slots 0 of 2 held, 0 waiting\n',
        stderr: '', status: 0,
        systemctl: ['--user show ccrctests.slice -p LoadState -p MemoryCurrent -p MemoryMax -p MemorySwapMax -p CPUWeight -p CPUQuotaPerSecUSec -p IOWeight'],
        systemdRun: [], commands: [],
      });
    }],
  });
  it('a usage error: exit 2, one line and the usage, nothing forked', () => {
    expect(today(USAGE)).toEqual(USAGE_PIN);
  });
});

/** The wrapper's EXIT paragraph: from the `# EXIT.` comment line to the end of that comment block. */
function exitParagraph(src: string): string {
  const lines = src.split('\n');
  const start = lines.findIndex((l) => l.startsWith('# EXIT.'));
  expect(start, 'ccd/ccrc-test has an EXIT paragraph').toBeGreaterThanOrEqual(0);
  const out: string[] = [];
  for (const l of lines.slice(start)) { if (!l.startsWith('#')) break; out.push(l); }
  return out.join('\n');
}
/** The lines of a shell file outside comments that spell `exit 75`. */
const exit75Lines = (src: string): string[] =>
  src.split('\n').filter((l) => !/^\s*#/.test(l) && /\bexit 75\b/.test(l));

describe('exitContract(): ccrc test refuses a usage error, a ccrc it cannot load, and the three refusals of exit 75 (D-7402; TB8, D-7410, D-7417)', () => {
  const src = readFileSync(WRAPPER, 'utf8');
  // TB8 (D-7410): 75 is reserved for "refused, nothing ran". One line exits 75, the refusal every one of the three
  // goes through: an explicit --remote over the budget, a fallback install refused, and a lost run under `fail`
  // before any output (the client's verdict carries the first and the last; the fallback carries the second).
  it('the one line of ccd/ccrc-test outside comments that exits 75 is the refusal the three go through', () => {
    expect(exit75Lines(src)).toEqual([
      '_tb_refused() { _tb_runs_log refused "$1" 75; exit 75; }   # <TestboxFallbackId>: one of the three refusals (EXIT); nothing ran',
    ]);
  });
  it('the EXIT paragraph names exit codes 1, 2 and 75 only', () => {
    const codes = [...exitParagraph(src).matchAll(/\bexit (\d+)\b/g)].map((m) => m[1]);
    expect([...new Set(codes)].sort()).toEqual(['1', '2', '75']);
  });
});

/** git with none of the variables that would point it at another repository (a hook's GIT_DIR, a worktree's index). */
function git(args: string[]): { status: number | null; stdout: string } {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  const r = spawnSync('git', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout };
}

describe('testboxReaders(): nothing outside docs/ reads a test box setting or the remote-live marker yet (D-7402)', () => {
  // This file names both in its own pattern, so it is left out by path. Each later TB task raises the list to its own
  // literal list of readers.
  // TB2 (D-7404) adds the switch row: its definer and the two tests that pin it name the marker; none of them reads it
  // (single-definition's switch pin holds that no shell line and no TypeScript writer names it until TB8 and TB9).
  const TB2_HOLDERS = ['server/test/single-definition/switches-history.test.ts', 'server/test/switches.test.ts', 'shared/switches.ts'];
  // TB3 (D-7405) adds the transport: ccd/testbox-snap and the forced command name the settings their caller passes
  // in (neither reads one), and the transport test names them in its fixtures.
  const TB3_HOLDERS = ['ccd/testbox-snap', 'deploy/testbox/git/push-command', 'server/test/testbox-transport.test.ts'];
  // TB4 (D-7406) adds the test service: its settings reader (config.ts) and the files that read the settings it parsed
  // or name a key in a comment, and its tests. The unit scripts under deploy/testbox/bin/ name none (they read only
  // specs/<k>). In `git grep -l` order, which is path order.
  const TB4_HOLDERS = [
    'agent/src/testbox/config.ts', 'agent/src/testbox/exec.ts', 'agent/src/testbox/main.ts', 'agent/src/testbox/queue.ts',
    'agent/src/testbox/runs.ts', 'agent/src/testbox/service.ts', 'agent/src/testbox/spec.ts', 'agent/src/testbox/systemd.ts',
    'agent/test/testbox-live.test.ts', 'agent/test/testbox-service.test.ts',
  ];
  // TB1 (D-7403) adds the settings: their one list in ccd/ccrc and its generated copy, the table and its reader, the two
  // example files, the settings census that documents the box keys from the box's example, the graph settings' count
  // that leaves them out of GR2's number, and TB1's own test.
  const TB1_HOLDERS = [
    'ccd/ccrc', 'ccd/lib/ccrc-settings.sh', 'ccd/testbox-knobs', 'deploy/ccrc.env.example', 'deploy/testbox/ccrc.env.example',
    'server/test/ccrc-settings-census.test.ts', 'server/test/graph-knobs.test.ts', 'server/test/testbox-knobs.test.ts',
  ];
  // TB5 (D-7407, D-7543) adds the pristine store and the registry proxy, which read their four keys from the lines
  // config.ts parsed, and their test. The install unit's scripts under deploy/testbox/bin/ name none (specs/install).
  const TB5_HOLDERS = ['agent/src/testbox/pristine.ts', 'agent/src/testbox/registry.ts', 'agent/test/testbox-pristine.test.ts'];
  // TB6 (D-7408) adds the tool sync: its decider, which reads its three keys from the lines config.ts parsed, its
  // driver, which names the two directories it writes and reads in comments, and their test. The tools unit's script,
  // deploy/testbox/bin/tools-sync, names none (it reads only specs/tools and, for the release base, the box file).
  const TB6_HOLDERS = ['agent/src/testbox/tools.ts', 'agent/src/testbox/toolsync.ts', 'agent/test/testbox-tools.test.ts'];
  // TB8 (D-7410) adds the wrapper's remote arm (the marker's one shell read and the settings it reads), the client and
  // the budget that read the settings the printer gave, the parity harness, and their test.
  const TB8_HOLDERS = [
    'agent/src/testbox/budget.ts', 'agent/src/testbox/client.ts', 'ccd/ccrc-test', 'ccd/testbox-parity', 'server/test/testbox-wrapper.test.ts',
  ];
  // TB9 (D-7411) adds the agent op, which reads the fleet host's settings through the printer (testboxOp.ts), its wire
  // types and their doc, the server's decider and poll, the switch's ccd verb with its grant and its builder (each
  // naming the marker it writes), and their tests.
  const TB9_HOLDERS = [
    'agent/CLAUDE.md', 'agent/src/testboxOp.ts', 'agent/src/whitelist.ts', 'agent/test/testbox-op.test.ts', 'ccd/ccd',
    'server/src/ccdargv.ts', 'server/src/testbox.ts', 'server/src/testboxLane.ts', 'server/test/testbox-routes.test.ts',
    'shared/agent-protocol.ts',
  ];
  // TB7 (D-7409) adds the box package: the installer, which reads the box keys through `_tb_load box` and renders the
  // units' drop-ins from them, the firewall file, which names the listen key it is rendered from in a comment, and the
  // two tests and their shared fixture. The units, the rule and the prepare and egress scripts name none.
  const TB7_HOLDERS = [
    'deploy/testbox/install.sh', 'deploy/testbox/nft/ccrc-testbox.nft', 'server/test/testbox-box-package.test.ts',
    'server/test/testbox-config-file.test.ts', 'server/test/testboxBoxFixture.ts',
  ];
  // TB10 (D-7412) adds the Test box card: its read hook names the server poll's setting in the comment on the cadence
  // it mirrors; it reads no setting and no marker (the card reads only the server's status route).
  const TB10_HOLDERS = ['pwa/src/fleet/useTestboxView.ts'];
  // TB11 (D-7413) adds the doctor line (which reads the URL through ccrc's reader), the durations timer and its
  // service, the lifecycle rows that name the settings their files sit at, the README's test box section and settings
  // sentence, and their tests. ccd/ccrc's update-lane call reads the URL there, already a TB1 holder. The README's text
  // has moved to the manual, under docs/, which the scan below leaves out (spec 2026-12-09-readme-rewrite-design.md
  // §2.1), so the case after this list holds the manual to the same pattern on its own.
  const TB11_HOLDERS = [
    'ccd/ccd-testbox-times', 'ccd/ccrc-doctor-checks', 'deploy/systemd/ccd-testbox-times.service',
    'server/test/ccrc-doctor-testbox.test.ts', 'server/test/ccrc-update-testbox-signal.test.ts', 'server/test/lifecycle.test.ts',
    'server/test/testbox-times.test.ts', 'shared/lifecycle.ts',
  ];
  it('TB11: the manual still holds the test box section and settings sentence the README held', () => {
    const r = git(['grep', '-l', '-E', 'CCRC_TESTBOX_|testbox-remote-live', '--', MANUAL_PATH]);
    expect(r.status === 0 || r.status === 1, 'git grep ran (1 is no match)').toBe(true);
    expect(r.stdout.split('\n').filter((l) => l !== '')).toEqual([MANUAL_PATH]);
  });
  // W2 of the box settings view (D11, D12, D-7909, D-7914) shows the test box's host settings and classes the rest as omitted:
  // L0's table and value words spell the keys, as do the table's own suite and the differential corpus the server reads too.
  // Every later task of the wave that adds a holder appends it here, in its own commit.
  // Task 4: the server's read test, whose version-2 rows name the test-box keys, and the nine version-2 fixtures (each holds the 16 test-box rows).
  const BOX_SETTINGS_V2_FIXTURES = [
    'ok--v2-synthetic-base', 'ok--v2-synthetic-every-word', 'ok--v2-synthetic-largest', 'malformed--v2-presence-with-value',
    'malformed--v2-refused-with-value', 'malformed--v2-why-outside-set', 'malformed--v2-omit-row', 'malformed--v2-origin-outside',
    'malformed--version-3',
  ].map((n) => `server/test/fixtures/box-settings/${n}.json`);
  // The verb's own corpus: the nine `ok--<name>.json` documents the version-2 verb wrote, each now holding the 16 test box rows.
  const BOX_SETTINGS_VERB_CORPUS = [
    'ok--backups-and-disk-unmeasured', 'ok--custom-base-url', 'ok--defaults', 'ok--long-sentence', 'ok--refused', 'ok--sources', 'ok--timer-reader',
    'ok--unmeasured-nul', 'ok--with-backups',
  ].map((n) => `server/test/fixtures/box-settings/${n}.json`);
  const BOX_SETTINGS_W2_HOLDERS = [
    'server/test/box-settings-table.test.ts', 'server/test/boxSettingsEnvelope.ts', 'shared/api.ts', 'server/test/box-settings-read.test.ts',
    'server/test/ccrc-settings-verb.test.ts', 'server/test/ccrc-doctor-codex-direct.test.ts', 'pwa/test/box-settings-card.test.tsx', ...BOX_SETTINGS_VERB_CORPUS,
    ...BOX_SETTINGS_V2_FIXTURES,
  ];
  // The test box connect plan (D-8166) adds readers by task: TC1 the contract and its test, TC2 the overlay's generator and
  // test, TC3 the verb and its test, TC7 and TC8 the connect and acts tests, TC11 the agent op test (it plants the token-file env), TC12 the admin routes test, TC15 the card's words, flow and their tests. Every later task of the plan that adds a holder appends it here, in its own commit.
  const TC_HOLDERS = [
    'shared/testbox-admin.ts', 'server/test/testbox-admin-contract.test.ts',
    'deploy/gen-settings-lib.mjs', 'server/test/testbox-overlay.test.ts',
    'ccd/ccrc-testbox-admin', 'server/test/testbox-admin-verb.test.ts', 'server/test/testbox-admin-access.test.ts',
    'server/test/testbox-admin-connect.test.ts', 'server/test/testbox-admin-connect-retry.test.ts', 'server/test/testbox-admin-acts.test.ts',
    'server/test/testbox-parity.test.ts', 'server/test/testbox-remote-gate.test.ts',
    'agent/test/testbox-admin-op.test.ts', 'server/test/testbox-admin-routes.test.ts',
    'pwa/src/fleet/testboxAdminWords.ts', 'pwa/src/fleet/TestBoxConnect.tsx', 'pwa/src/fleet/TestBoxConnect.test.tsx', 'pwa/test/testbox-admin-words.test.ts',
    'pwa/src/fleet/TestBoxManage.test.tsx', 'pwa/browser/testbox-manage.browser.test.ts',
  ];
  // The live probes (D-8290) add the three probe keys' reader, the refusal sentences that name two of them, and their test.
  const PROBE_HOLDERS = ['agent/src/testbox/probes.ts', 'agent/test/testbox-probes.test.ts', 'shared/testbox.ts'];
  // The ledger's old and new values (D-8399) add their own test and the lane's, whose staged changes name a box key.
  const LEDGER_VALUES_HOLDERS = ['server/test/testbox-ledger-values.test.ts', 'server/test/testbox-admin-lane.test.ts'];
  // The build capture runner (spec 2026-11-22) adds the capture's paths and its desk, which name the box root in comments,
  // and the capture op's two tests, which plant the fleet host's settings. The box frames recipe (Desktop polish wave 187) adds
  // the frames op's test, which plants them the same way, and its transport test, whose local-arm case plants them in a
  // fixture HOME (review 4069's F5).
  const CAPTURE_HOLDERS = ['agent/src/testbox/capture.ts', 'agent/src/testbox/captureDesk.ts', 'agent/test/testbox-capture-op.test.ts', 'agent/test/testbox-capture-op-delivery.test.ts', 'agent/test/testbox-capture-op-frames.test.ts', 'server/test/frames-transport.test.ts'];
  // The managed node's box updater (D-8903, spec 2026-11-22 §9 PR 2) adds the installer's steps as a file of their own,
  // which reads the box keys the installer read (they moved with the code), the updater, which reads the registry
  // proxy, the upstream and the token file through the same table, the installer's characterization and its record,
  // which name box keys in a box file edit and in a refusal's sentence, and the updater's test.
  const MANAGED_NODE_HOLDERS = [
    'deploy/testbox/bin/box-update', 'deploy/testbox/box-steps', 'server/test/fixtures/testbox-installer-golden.json',
    'server/test/testbox-box-update.test.ts', 'server/test/testbox-installer-characterization.test.ts',
  ];
  // Effortless install's settings-defaults census (defaults-1, landed in wave 6) classes every `$REG` name a reader reads,
  // the remote-live marker among them; it reads no setting and no marker itself.
  const DEFAULTS_CENSUS_HOLDERS = ['server/test/settings-defaults-census.test.ts'];
  const HOLDERS = [
    ...TB1_HOLDERS, ...TB5_HOLDERS, ...TB6_HOLDERS, ...TB4_HOLDERS, ...TB3_HOLDERS, ...TB2_HOLDERS, ...TB7_HOLDERS, ...TB8_HOLDERS,
    ...TB9_HOLDERS, ...TB10_HOLDERS, ...TB11_HOLDERS, ...BOX_SETTINGS_W2_HOLDERS, ...TC_HOLDERS, ...PROBE_HOLDERS, ...LEDGER_VALUES_HOLDERS,
    ...CAPTURE_HOLDERS, ...MANAGED_NODE_HOLDERS, ...DEFAULTS_CENSUS_HOLDERS,
  ].sort();
  it('the tracked readers are exactly the literal list (TB1: the settings; TB2: the switch row and its two pins; TB3: the transport; TB4: the test service; TB5: the pristine store and the proxy; TB6: the tool sync; TB7: the box package; TB8: the remote arm; TB9: the agent op, the decider and the switch verb; TB10: the Test box card\'s read hook; TB11: the doctor line, the durations timer, lifecycle and README; W2: the box settings view\'s table, value words and tests)', () => {
    const r = git(['grep', '-l', '-E', 'CCRC_TESTBOX_|testbox-remote-live', '--', '.', ':!docs/', `:!${SELF}`]);
    expect(r.status === 0 || r.status === 1, 'git grep ran (1 is no match)').toBe(true);
    expect(r.stdout.split('\n').filter((l) => l !== '')).toEqual(HOLDERS);
  });
  it('the pattern reaches: without the exclusion, it finds this file', () => {
    const r = git(['grep', '-l', '-E', 'CCRC_TESTBOX_|testbox-remote-live', '--', '.', ':!docs/']);
    expect(r.stdout.split('\n').filter((l) => l !== '')).toEqual([...HOLDERS, SELF].sort());
  });
});

describe('exit75Heads(): no package script exits 75 (D-7402)', () => {
  it.each(['server', 'pwa', 'agent', 'ui'])('%s/package.json: no scripts entry contains exit 75', (pkg) => {
    const manifest = JSON.parse(readFileSync(path.join(REPO, pkg, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
    const scripts = Object.entries(manifest.scripts ?? {});
    expect(scripts.length, `${pkg} has scripts to read`).toBeGreaterThan(0);
    expect(scripts.filter(([, v]) => /\bexit 75\b/.test(v)).map(([k]) => k)).toEqual([]);
  });
});
