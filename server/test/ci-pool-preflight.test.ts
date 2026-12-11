// The CI pool's preflight decider, `.github/ci/runner/preflight.mjs`, and the two readers of `lib.sh` (spec 2026-12-10
// fast merge, §15.5 and §15.6; plan P1.7 and P1.8).
//
// A box that passes, as install.sh and doctor.sh print it, and then one fact at a time made wrong. The plan's three
// red-first cases (a readable fleet path, cgroup v1, no subuid range) are the first three rows: each refuses, and the
// same measurement with that one line put right passes, so each case is refused by its own fact and nothing else.
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import {
  cpuQuota, kMax, mustStop, parseMeasurements, refusals,
} from '../../.github/ci/runner/preflight.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const RUNNER = path.join(REPO, '.github', 'ci', 'runner');
const PREFLIGHT = path.join(RUNNER, 'preflight.mjs');
const HOME = '/srv/fleet-a';

const GOOD = [
  'os linux',
  'systemd 255',
  'cgroup cgroup2fs',
  'controllers cpuset cpu io memory hugetlb pids rdma misc',
  'podman 4.9.3',
  'tool pasta present', 'tool nft present', 'tool newuidmap present', 'tool newgidmap present',
  'resolver 127.0.0.53',
  'cores 32',
  'ram_gb 128',
  'slots 5',
  `fleet_user fleet-a uid=1000 home=${HOME}`,
  'fleet_groups fleet-a',
  `home_mode ${HOME} 750`,
  'user ccrc-ci present uid=998 shell=/usr/sbin/nologin groups=ccrc-ci',
  'subuid ccrc-ci 65536', 'subgid ccrc-ci 65536',
  'user ccrc-ci-ctl present uid=997 shell=/usr/sbin/nologin groups=ccrc-ci-ctl',
  'subuid ccrc-ci-ctl 0', 'subgid ccrc-ci-ctl 0',
  `readable ccrc-ci ${HOME} r=0 x=0`, `readable ccrc-ci ${HOME}/.cc-sessions r=0 x=0`,
  `readable ccrc-ci-ctl ${HOME} r=0 x=0`, `readable ccrc-ci-ctl ${HOME}/.cc-sessions r=0 x=0`,
  'readable ccrc-ci /etc/ccrc-ci r=0 x=0',
  'src /opt/ccrc-ci-src uid=0 mode=755',
  'key /etc/ccrc-ci/app.pem uid=0 mode=400 type=file',
];
const text = (lines: string[]): string => `${lines.join('\n')}\n`;
const swap = (from: string | RegExp, to: string | null): string[] => {
  const i = GOOD.findIndex((l) => (typeof from === 'string' ? l === from : from.test(l)));
  if (i < 0) throw new Error(`no line ${from}`);
  return to === null ? GOOD.filter((_, j) => j !== i) : GOOD.map((l, j) => (j === i ? to : l));
};
const decide = (lines: string[], phase: 'check' | 'install' | 'doctor' = 'install'): string[] =>
  refusals(parseMeasurements(text(lines)), phase);

describe('a box that passes', () => {
  for (const phase of ['check', 'install', 'doctor'] as const) {
    it(`passes ${phase}`, () => expect(decide(GOOD, phase)).toEqual([]));
  }
  it('check passes before the pool users exist; install and doctor refuse it', () => {
    const before = GOOD.filter((l) => !/^(user|subuid|subgid|readable) ccrc-ci/.test(l))
      .concat(['user ccrc-ci absent', 'user ccrc-ci-ctl absent']);
    expect(decide(before, 'check')).toEqual([]);
    expect(decide(before, 'install')).toEqual(expect.arrayContaining(['user ccrc-ci does not exist']));
  });
});

describe('red-first: the plan\'s three cases (P1.7)', () => {
  it('a readable fleet path refuses', () => {
    const bad = swap(`readable ccrc-ci ${HOME}/.cc-sessions r=0 x=0`, `readable ccrc-ci ${HOME}/.cc-sessions r=1 x=0`);
    expect(decide(bad)).toEqual([`ccrc-ci can read ${HOME}/.cc-sessions`]);
  });
  it('a searchable fleet home refuses', () => {
    const bad = swap(`readable ccrc-ci-ctl ${HOME} r=0 x=0`, `readable ccrc-ci-ctl ${HOME} r=0 x=1`);
    expect(decide(bad)).toEqual([`ccrc-ci-ctl can search ${HOME}`]);
  });
  it('cgroup v1 refuses', () => {
    expect(decide(swap('cgroup cgroup2fs', 'cgroup tmpfs'))).toEqual([
      'cgroup v2 is required, and /sys/fs/cgroup is tmpfs (cgroup v1 or hybrid)',
    ]);
  });
  it('no subuid range refuses, and neither does a short one pass', () => {
    expect(decide(swap('subuid ccrc-ci 65536', 'subuid ccrc-ci 0'))).toEqual([
      'ccrc-ci has 0 subuid range (65536 ids are required)',
    ]);
    expect(decide(swap('subgid ccrc-ci 65536', 'subgid ccrc-ci 1000'))).toHaveLength(1);
    expect(decide(swap('subuid ccrc-ci 65536', null))).toHaveLength(1);
  });
});

/** One line changed, one refusal. */
const ROWS: Array<[string, string | RegExp, string | null, 'check' | 'install' | 'doctor', RegExp]> = [
  ['the fleet home open to others (search)', `home_mode ${HOME} 750`, `home_mode ${HOME} 751`, 'check', /others can read or search/],
  ['the fleet home open to others (read)', `home_mode ${HOME} 750`, `home_mode ${HOME} 754`, 'check', /others can read or search/],
  ['a pool user in the docker group', /^user ccrc-ci present/, 'user ccrc-ci present uid=998 shell=/usr/sbin/nologin groups=ccrc-ci,docker', 'install', /privileged group/],
  ['a pool user in sudo', /^user ccrc-ci-ctl present/, 'user ccrc-ci-ctl present uid=997 shell=/usr/sbin/nologin groups=ccrc-ci-ctl,sudo', 'check', /privileged group/],
  ['a pool user sharing a group with the fleet user', /^user ccrc-ci present/, 'user ccrc-ci present uid=998 shell=/usr/sbin/nologin groups=ccrc-ci,fleet-a', 'install', /shares group/],
  ['a pool user with a login shell', /^user ccrc-ci present/, 'user ccrc-ci present uid=998 shell=/bin/bash groups=ccrc-ci', 'install', /login shell/],
  ['a pool user that is root', /^user ccrc-ci-ctl present/, 'user ccrc-ci-ctl present uid=0 shell=/usr/sbin/nologin groups=ccrc-ci-ctl', 'install', /uid 0/],
  ['no podman', 'podman 4.9.3', 'podman absent', 'check', /podman is not installed/],
  ['an old podman', 'podman 4.9.3', 'podman 4.3.1', 'check', /older than 4\.4/],
  ['an old systemd', 'systemd 255', 'systemd 246', 'check', /LoadCredential/],
  ['a missing cgroup controller', /^controllers /, 'controllers cpu memory pids', 'check', /controllers missing: io/],
  ['no pasta', 'tool pasta present', 'tool pasta absent', 'check', /pasta is absent/],
  ['no nft', 'tool nft present', null, 'check', /nft is unmeasured/],
  ['user namespaces off', 'os linux', 'os linux\nuserns_clone 0', 'check', /user namespaces are off/],
  ['a resolver off loopback', 'resolver 127.0.0.53', 'resolver 10.0.0.2', 'check', /resolver 10\.0\.0\.2 is not on loopback/],
  ['not Linux', 'os linux', 'os darwin', 'check', /not Linux/],
  ['more slots than the box takes', 'slots 5', 'slots 6', 'install', /--slots 6 is outside 1 to 5/],
  ['a box too small for one slot', 'cores 32', 'cores 3', 'check', /too small/],
  ['a source clone another user owns', /^src /, 'src /opt/ccrc-ci-src uid=1000 mode=755', 'install', /must be root's/],
  ['a source clone the group can write', /^src /, 'src /opt/ccrc-ci-src uid=0 mode=775', 'install', /must be root's/],
  ['a key another user owns', /^key /, 'key /etc/ccrc-ci/app.pem uid=997 mode=400 type=file', 'doctor', /owned by uid 997/],
  ['a key others can read', /^key /, 'key /etc/ccrc-ci/app.pem uid=0 mode=644 type=file', 'doctor', /mode 644, not 0400/],
  ['a key that is a symlink', /^key /, 'key /etc/ccrc-ci/app.pem uid=0 mode=777 type=symbolic-link', 'doctor', /not a regular file/],
  ['no key measurement in the doctor', /^key /, null, 'doctor', /key file is unmeasured/],
  ['the fleet home\'s access unmeasured for a pool user', `readable ccrc-ci-ctl ${HOME} r=0 x=0`, null, 'install', /ccrc-ci-ctl's access to .* is unmeasured/],
  ['a container that did not start', 'os linux', 'os linux\nsmoke failed', 'install', /did not start/],
  ['an unknown measurement', 'os linux', 'os linux\nwhatever 1', 'check', /unrecognised measurement: whatever 1/],
  ['a malformed measurement', /^readable ccrc-ci \/etc/, 'readable ccrc-ci /etc/ccrc-ci r=yes x=0', 'check', /unrecognised measurement/],
  ['a measurement twice', 'cores 32', 'cores 32\ncores 64', 'check', /duplicate measurement: cores/],
  ['no fleet user', /^fleet_user /, null, 'check', /fleet user is unmeasured/],
  ['the fleet user is root', /^fleet_user /, `fleet_user root uid=0 home=${HOME}`, 'check', /fleet user is root/],
];

describe('one fact wrong, refused', () => {
  for (const [label, from, to, phase, why] of ROWS) {
    it(label, () => {
      const lines = to === null ? swap(from, null) : swap(from, to).flatMap((l) => l.split('\n'));
      const found = decide(lines, phase);
      expect(found.some((f) => why.test(f)), `${label}: ${JSON.stringify(found)}`).toBe(true);
    });
  }
});

describe('the doctor stops a pool that can reach the fleet', () => {
  it('stops on a readable path, an open home, or a shared or privileged group; not on an old podman', () => {
    expect(mustStop(parseMeasurements(text(GOOD)))).toBe(false);
    expect(mustStop(parseMeasurements(text(swap(`readable ccrc-ci ${HOME} r=0 x=0`, `readable ccrc-ci ${HOME} r=0 x=1`))))).toBe(true);
    expect(mustStop(parseMeasurements(text(swap(`home_mode ${HOME} 750`, `home_mode ${HOME} 755`))))).toBe(true);
    expect(mustStop(parseMeasurements(text(swap(/^user ccrc-ci present/, 'user ccrc-ci present uid=998 shell=/usr/sbin/nologin groups=ccrc-ci,fleet-a'))))).toBe(true);
    expect(mustStop(parseMeasurements(text(swap('podman 4.9.3', 'podman 4.0.0'))))).toBe(false);
  });
});

describe('K and the slice (spec §15.6)', () => {
  it('K = min(12, ⌊0.5 × cores / 2⌋, ⌊0.35 × RAM / 8⌋): the spec\'s two examples, and the edges', () => {
    expect(kMax(64, 288)).toBe(12);
    expect(kMax(32, 128)).toBe(5);
    expect(kMax(256, 2048)).toBe(12);
    expect(kMax(4, 64)).toBe(1);
    expect(kMax(3, 64)).toBe(0);
    expect(kMax(64, 22)).toBe(0);
    expect(kMax(0, 0)).toBe(0);
  });
  it('the slice\'s CPUQuota is half the box\'s cores', () => {
    expect(cpuQuota(64)).toBe('3200%');
    expect(cpuQuota(32)).toBe('1600%');
    expect(() => cpuQuota(0)).toThrow();
  });
});

describe('the CLI the scripts call', () => {
  const dir = mkTmp('ci-pool-preflight-');
  const cli = (args: string[], input: string) => spawnSync(process.execPath, [PREFLIGHT, ...args], { input, encoding: 'utf8' });
  it('decide: `ok` and exit 0 for a good box; one `refuse:` line each and exit 1 otherwise', () => {
    const ok = cli(['decide', 'install'], text(GOOD));
    expect(ok.stdout).toBe('ok\n');
    expect(ok.status).toBe(0);
    const bad = cli(['decide', 'install'], text(swap('cgroup cgroup2fs', 'cgroup tmpfs')));
    expect(bad.stdout).toMatch(/^refuse: cgroup v2 is required/);
    expect(bad.status).toBe(1);
  });
  it('decide doctor prints `stop:` when a pool user can reach the fleet', () => {
    const r = cli(['decide', 'doctor'], text(swap(`readable ccrc-ci ${HOME} r=0 x=0`, `readable ccrc-ci ${HOME} r=1 x=1`)));
    expect(r.stdout).toMatch(/^stop: /m);
    expect(r.status).toBe(1);
  });
  it('an unknown phase, or nothing on stdin, refuses', () => {
    expect(cli(['decide', 'later'], text(GOOD)).status).toBe(1);
    expect(cli(['decide', 'install'], '').status).toBe(1);
  });
  it('limits prints K_MAX and CPU_QUOTA, and refuses a box too small', () => {
    const r = cli(['limits', '32', '128'], '');
    expect(r.stdout).toBe('K_MAX=5\nCPU_QUOTA=1600%\n');
    expect(cli(['limits', '2', '8'], '').status).toBe(1);
  });

  // lib.sh's two strict readers, run in bash.
  const lib = (fn: string, ...args: string[]) =>
    spawnSync('bash', ['-c', `. "$1"; shift; ${fn} "$@"`, '_', path.join(RUNNER, 'lib.sh'), ...args], { encoding: 'utf8' });
  it('pool_apt_packages reads the one apt line of the server-deps action', () => {
    const r = lib('pool_apt_packages', path.join(REPO, '.github', 'actions', 'server-deps', 'action.yml'));
    expect(r.status).toBe(0);
    expect(r.stdout.trim().split(' ')).toEqual(expect.arrayContaining(['tmux', 'jq', 'strace', 'python3']));
    const two = path.join(dir, 'two.yml');
    writeFileSync(two, "x: 'apt-get install -y a'\ny: 'apt-get install -y b'\n");
    expect(lib('pool_apt_packages', two).status).toBe(1);
    const none = path.join(dir, 'none.yml');
    writeFileSync(none, 'x: 1\n');
    expect(lib('pool_apt_packages', none).status).toBe(1);
  });
  it('pool_pin reads a key once, and refuses a missing, doubled or malformed one', () => {
    const f = path.join(dir, 'pins.env');
    writeFileSync(f, '# c\nA_B=1.2.3\nDUP=x\nDUP=y\nBAD=a b\nEVIL=$(id)\n');
    expect(lib('pool_pin', 'A_B', f).stdout).toBe('1.2.3\n');
    for (const k of ['MISSING', 'DUP', 'BAD', 'EVIL', 'lower']) expect(lib('pool_pin', k, f).status, k).toBe(1);
  });
});
