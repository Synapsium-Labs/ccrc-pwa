// The CI pool's units and scripts (spec 2026-12-10 fast merge, §15.5 and §15.6; plan P1.4, P1.6, P1.7).
//
// Text pins, each with a mutant that proves the check reds: the slot's `podman run` carries every isolation flag and
// nothing that loosens one; every unit runs as a pool user in the pool's slice (the two root units are named, with
// their one command); the slice carries all six limits; nothing names a session, tmux or a fleet directory except the
// one measuring function; the egress rule drops every range; and `install.sh --check` changes nothing.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.resolve(here, '..', '..', '.github', 'ci', 'runner');
const UNITS = path.join(RUNNER, 'systemd');
const read = (f: string): string => readFileSync(path.join(RUNNER, f), 'utf8');

/** The `podman ... run` invocation of slot.sh, joined across its continuation lines. */
function podmanRun(text: string): string {
  const start = text.indexOf('podman --cgroup-manager=cgroupfs --events-backend=file run');
  if (start < 0) return '';
  const lines: string[] = [];
  for (const line of text.slice(start).split('\n')) {
    lines.push(line.trim().replace(/\\$/, '').trim());
    if (!line.trimEnd().endsWith('\\')) break;
  }
  return lines.join(' ');
}

const REQUIRED_FLAGS = [
  '--rm', '--pull=never', '--init', '--user runner', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--read-only',
  '--tmpfs /tmp:rw,size=4g,mode=1777', '--cpus=2', '--memory=8g', '--memory-swap=8g', '--pids-limit=4096',
  '--network=pasta:--no-map-gw', '-v "$job:/work:rw"', '-e ACTIONS_RUNNER_INPUT_JITCONFIG',
];
const FORBIDDEN_FLAGS = [
  /--privileged/, /--cap-add/, /--userns[= ]host/, /--network[= ]host/, /--net[= ]host/, /--pid[= ]host/,
  /--ipc[= ]host/, /--uts[= ]host/, /--device/, /seccomp=unconfined/, /apparmor=unconfined/, /label=disable/,
  /--security-opt[= ]no-new-privileges=false/, /--pull=(always|missing|newer)/, /--mount/, /--volumes-from/,
  /--jitconfig/, /-e ACTIONS_RUNNER_INPUT_JITCONFIG=/,
];

/** What is wrong with a slot's `podman run`: missing flags, loosening flags, and any mount but the job's. */
function isolationFaults(text: string): string[] {
  const line = podmanRun(text);
  if (line === '') return ['no podman run'];
  const out: string[] = [];
  const tokens = ` ${line} `;
  for (const f of REQUIRED_FLAGS) if (!tokens.includes(` ${f} `)) out.push(`missing ${f}`);
  for (const f of FORBIDDEN_FLAGS) if (f.test(line)) out.push(`forbidden ${f}`);
  const mounts = [...line.matchAll(/(?:^|\s)(?:-v|--volume)[= ](\S+)/g)].map((m) => m[1]);
  if (mounts.length !== 1) out.push(`${mounts.length} mounts, not 1`);
  return out;
}

describe('the slot\'s container: every isolation flag, nothing that loosens one', () => {
  const slot = read('slot.sh');
  it('the shipped slot.sh carries every flag', () => {
    expect(isolationFaults(slot)).toEqual([]);
    expect(podmanRun(slot)).toMatch(/ "\$IMAGE" \|\| rc=\$\?$/);
    expect(slot).toContain('readonly IMAGE=localhost/ccrc-ci-runner:current');
  });
  it('red-first: each required flag removed, and each loosening flag added, is caught', () => {
    for (const f of REQUIRED_FLAGS) {
      const mutant = slot.replace(`    ${f} \\\n`, '').replace(` ${f} `, ' ');
      expect(mutant, `could not remove ${f}`).not.toBe(slot);
      expect(isolationFaults(mutant), f).toContain(`missing ${f}`);
    }
    for (const add of ['--privileged', '--cap-add=SYS_ADMIN', '--network=host', '--userns=host', '-v /home:/home:ro',
      '--security-opt seccomp=unconfined', '--device /dev/kvm', '--mount type=bind,src=/,dst=/h']) {
      const mutant = slot.replace('    --rm \\\n', `    --rm \\\n    ${add} \\\n`);
      expect(isolationFaults(mutant), add).not.toEqual([]);
    }
  });
  it('the JIT configuration travels in the environment, never a command line', () => {
    for (const f of ['slot.sh', 'entry.sh', 'Containerfile']) expect(read(f), f).not.toMatch(/--jitconfig/);
    expect(slot).toMatch(/^export ACTIONS_RUNNER_INPUT_JITCONFIG="\$jit"$/m);
    expect(slot).toMatch(/^unset jit$/m);
    expect(read('entry.sh')).toMatch(/^exec \.\/run\.sh$/m);
  });
  it('every grant value is checked against its shape before use, and an unknown line refuses', () => {
    expect(slot).toContain("NAME_RE='^ccrc-ci-[1-9][0-9]*-[0-9a-f]{8}$'");
    expect(slot).toMatch(/\[\[ "\$repo_id" =~ \^\[1-9\]\[0-9\]\{0,15\}\$ \]\]/);
    expect(slot).toMatch(/\[\[ "\$jit" =~ \^\[A-Za-z0-9\+\/=\]\+\$ \]\]/);
    expect(slot).toMatch(/\*\) echo "ccrc-ci slot \$n: refusing a grant with an unknown line" >&2; exit 1 ;;/);
  });
  it('the entrypoint refuses root and a missing configuration', () => {
    const entry = read('entry.sh');
    expect(entry).toMatch(/if \[ "\$\(id -u\)" = 0 \]; then .*exit 1; fi/);
    expect(entry).toMatch(/ACTIONS_RUNNER_INPUT_JITCONFIG-\}" \]; then .*exit 1; fi/);
  });
});

const unitFiles = readdirSync(UNITS).sort();
/** A file without its comment lines (`#` and `//`). */
const code = (t: string): string => t.split('\n').filter((l) => !/^\s*(#|\/\/|\*|\/\*\*)/.test(l)).join('\n');
const unit = (f: string): string => readFileSync(path.join(UNITS, f), 'utf8');
/** The two units that run as root, each for one command that needs it. */
const ROOT_UNITS: Record<string, RegExp> = {
  'ccrc-ci-nft.service': /^ExecStart=\/usr\/sbin\/nft -f \/opt\/ccrc-ci\/nftables\.conf$/m, // loads the egress rule
  'ccrc-ci-doctor.service': /^ExecStart=\/opt\/ccrc-ci\/doctor\.sh$/m, // measures what the pool users can read
};

describe('the units', () => {
  it('are the plan\'s set, plus the egress rule\'s loader', () => {
    expect(unitFiles).toEqual([
      'ccrc-ci-ctl.service', 'ccrc-ci-doctor.service', 'ccrc-ci-doctor.timer', 'ccrc-ci-image.service',
      'ccrc-ci-image.timer', 'ccrc-ci-nft.service', 'ccrc-ci-slot@.service', 'ccrc-ci.slice',
    ]);
  });
  for (const f of unitFiles.filter((u) => u.endsWith('.service'))) {
    it(`${f}: a pool user (or a named root unit), in the pool's slice`, () => {
      const t = unit(f);
      expect(t).toMatch(/^Slice=ccrc-ci\.slice$/m);
      if (f in ROOT_UNITS) {
        expect(t).not.toMatch(/^User=/m);
        expect(t).toMatch(ROOT_UNITS[f]);
        expect(t.match(/^ExecStart=/gm)).toHaveLength(1);
      } else {
        expect(t).toMatch(/^User=(ccrc-ci|ccrc-ci-ctl)$/m);
      }
    });
  }
  it('the slice carries all six limits', () => {
    const s = unit('ccrc-ci.slice');
    for (const l of ['CPUWeight=20', 'CPUQuota=@CPU_QUOTA@', 'MemoryHigh=30%', 'MemoryMax=35%', 'IOWeight=20', 'TasksMax=16384']) {
      expect(s, l).toMatch(new RegExp(`^${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    }
  });
  it('the controller reads the App key through LoadCredential only, sandboxed, with no home', () => {
    const c = unit('ccrc-ci-ctl.service');
    expect(c).toMatch(/^LoadCredential=app\.pem:\/etc\/ccrc-ci\/app\.pem$/m);
    for (const l of ['NoNewPrivileges=yes', 'ProtectHome=yes', 'ProtectSystem=strict', 'PrivateTmp=yes', 'Nice=10',
      'ReadWritePaths=/run/ccrc-ci', 'Requires=ccrc-ci-nft.service']) expect(c, l).toContain(`\n${l}\n`);
    expect(c.match(/^ReadWritePaths=/gm)).toHaveLength(1);
    // The controller's code never opens the key file itself.
    expect(code(read('pool-ctl.mjs'))).not.toContain('/etc/ccrc-ci/app.pem');
    expect(read('pool-ctl.mjs')).toContain("keyPath: join(credDir, 'app.pem')");
  });
  it('a slot hides every home, restarts after each job, and cannot start without the egress rule', () => {
    const s = unit('ccrc-ci-slot@.service');
    for (const l of ['ProtectHome=yes', 'Restart=always', 'Nice=10', 'Requires=ccrc-ci-nft.service',
      'PartOf=ccrc-ci-nft.service', 'ExecStart=/opt/ccrc-ci/slot.sh %i']) expect(s, l).toContain(`\n${l}\n`);
  });
});

/** Text of every pool unit and script, by name, with comment lines dropped (a comment may say what is never done). */
const corpus = (): Array<[string, string]> => [
  ...readdirSync(RUNNER).filter((f) => !f.startsWith('.') && f !== 'systemd').map((f) => [f, code(read(f))] as [string, string]),
  ...unitFiles.map((f) => [`systemd/${f}`, code(unit(f))] as [string, string]),
];

describe('nothing touches the fleet', () => {
  it('no unit or script names a session unit, tmux or /home/', () => {
    for (const [f, t] of corpus()) {
      expect(t, f).not.toMatch(/claude-session/);
      expect(t, f).not.toMatch(/\btmux\b(?! jq strace)/);
      expect(t, f).not.toMatch(/\/home\//);
    }
  });
  it('the fleet\'s state directories are named only in lib.sh#pool_fleet_paths, which measures them', () => {
    const lib = code(read('lib.sh'));
    const fn = lib.slice(lib.indexOf('pool_fleet_paths() {'), lib.indexOf('\n}\n', lib.indexOf('pool_fleet_paths() {')));
    for (const name of ['.cc-sessions', '.cc-limits', '.cc-secrets']) {
      expect(fn, name).toContain(name);
      for (const [f, t] of corpus()) {
        const elsewhere = f === 'lib.sh' ? t.replace(fn, '') : t;
        expect(elsewhere.includes(name), `${f} names ${name}`).toBe(false);
      }
    }
  });
});

describe('the egress rule (P1.6)', () => {
  const nft = read('nftables.conf');
  it('matches the pool user and drops each range, the box itself, and loopback but DNS', () => {
    expect(nft).toMatch(/^\s+meta skuid != "ccrc-ci" accept$/m);
    for (const r of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16', '0.0.0.0/8', '127.0.0.0/8']) {
      expect(nft, r).toMatch(new RegExp(`^\\s+ip daddr ${r.replace(/\./g, '\\.')} drop$`, 'm'));
    }
    for (const r of ['fc00::/7', 'fe80::/10', '::ffff:0:0/96', '::1']) expect(nft, r).toContain(`ip6 daddr ${r} drop`);
    expect(nft).toMatch(/^\s+fib daddr type \{ local, broadcast, multicast, anycast \} drop$/m);
    const accepts = nft.split('\n').filter((l) => /\baccept$/.test(l.trim()) && !/policy accept/.test(l));
    expect(accepts.map((l) => l.trim())).toEqual([
      'meta skuid != "ccrc-ci" accept',
      'ip daddr 127.0.0.0/8 udp dport 53 accept', 'ip daddr 127.0.0.0/8 tcp dport 53 accept',
      'ip6 daddr ::1 udp dport 53 accept', 'ip6 daddr ::1 tcp dport 53 accept',
    ]);
  });
});

/** A bash function's body from install.sh or lib.sh. */
function body(text: string, name: string): string {
  const at = text.indexOf(`\n${name}() {`);
  expect(at, name).toBeGreaterThan(-1);
  return text.slice(at, text.indexOf('\n}\n', at));
}
const MUTATING = /\b(useradd|usermod|userdel|groupadd|chown|chmod|mkdir|cp|mv|rm|tee|touch|install -|systemd-tmpfiles|systemd-run|sed -i)\b|systemctl (enable|disable|start|stop|restart|daemon-reload)|nft -f|>\s*[^&/]|>\s*\/(?!dev\/null)/;

describe('install.sh --check changes nothing (P1.7)', () => {
  const inst = read('install.sh');
  const lib = read('lib.sh');
  it('the measuring functions and the check arm hold no mutating command', () => {
    for (const [t, fn] of [[lib, 'pool_measure'], [lib, 'pool_measure_users'], [lib, 'pool_measure_access'],
      [lib, 'pool_fleet_paths'], [inst, 'decide'], [inst, 'cmd_check'], [inst, 'node_pinned']] as const) {
      const b = body(t, fn).split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
      expect(b.match(MUTATING), `${fn}: ${b.match(MUTATING)?.[0]}`).toBeNull();
    }
  });
  it('the check arm exits before the first change to the box', () => {
    const dispatch = inst.indexOf('if [ "$mode" = check ]; then cmd_check; exit $?; fi');
    expect(dispatch).toBeGreaterThan(-1);
    const top = inst.slice(0, dispatch).split('\n').filter((l) => !l.trim().startsWith('#'));
    // Before it, only the stop arm (which exits) and node_to_tmp's temporary directory may write.
    const stop = body(inst, 'cmd_stop');
    const tmp = body(inst, 'node_to_tmp');
    const cleanup = 'cleanup_tmp() { if [ -n "$node_tmp" ]; then rm -rf -- "$node_tmp"; fi; }';
    const rest = top.join('\n').replace(stop, '').replace(tmp, '').replace(cleanup, '');
    expect(rest.match(MUTATING)?.[0] ?? null).toBeNull();
    for (const l of tmp.split('\n').filter((x) => MUTATING.test(x))) expect(l, l).toMatch(/\$node_tmp/);
  });
  it('red-first: the scan catches a write slipped into the check arm', () => {
    const mutant = inst.replace('  decide check || rc=$?\n', '  decide check || rc=$?\n  touch /etc/ccrc-ci/x\n');
    expect(mutant).not.toBe(inst);
    expect(body(mutant, 'cmd_check').match(MUTATING)).not.toBeNull();
  });
  it('refuses to run as anyone but root, from anywhere but the root-owned clone, for a root fleet user', () => {
    expect(inst).toContain('[ "$(id -u)" = 0 ] || die "run as root (sudo)"');
    expect(inst).toContain('[ "$SRC" = "$EXPECTED_SRC" ] || die');
    expect(inst).toContain('readonly EXPECTED_SRC=/opt/ccrc-ci-src');
    expect(inst).toContain('[ "$fleet_user" != root ] || die');
    expect(inst).toMatch(/decide check \|\| die "refused before any change/);
    expect(inst).toMatch(/decide install \\\n\s+\|\| die "refused after creating the users/);
    expect(inst).toMatch(/decide install "smoke \$smoke" \|\| die/);
  });
  it('creates the pool users with no login shell, and never adds them to a group', () => {
    const adds = inst.split('\n').filter((l) => /^\s*useradd /.test(l));
    expect(adds).toHaveLength(2);
    for (const l of adds) expect(l).toMatch(/--system --user-group .*--shell \/usr\/sbin\/nologin ccrc-ci(-ctl)?$/);
    expect(inst).not.toMatch(/usermod[^\n]*(-a?G|--groups|--append)/);
    expect(inst).not.toMatch(/gpasswd|adduser/);
  });
  it('tells the operator to place the key root-owned and 0400', () => {
    expect(inst).toContain('sudo install -o root -g root -m 0400 /dev/stdin $ETC/app.pem');
    expect(inst).toContain('install -d -o root -g root -m 0700 "$ETC"');
  });
});
