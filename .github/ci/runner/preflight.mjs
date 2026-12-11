// The CI pool's preflight decider (spec 2026-12-10 fast merge, §15.5 and §15.6): what install.sh and doctor.sh
// measured on the box, in, and the reasons to refuse, out. Pure: the scripts measure, this decides, and they act.
//
// The measurements arrive as text, one per line (`parseMeasurements`), so the bash that takes them prints and never
// builds JSON. A line this module does not know is itself a refusal, and so is a value of the wrong shape: an
// unmeasured fact is never read as a safe one.
//
// The rule the pool rests on: neither pool user can read or search the fleet's files. The fleet user's home must give
// "others" no read and no search bit, because the pool users share no group with the fleet user (both checked); and
// each fleet path the scripts list is measured as each pool user (`runuser -u <user> -- test -r / -x`), and any yes is a
// refusal.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

process.exitCode = 1;

/** The two pool users. */
export const POOL_USERS = Object.freeze(['ccrc-ci', 'ccrc-ci-ctl']);
/** Groups that are root, or a step from it, on a Linux box: a pool user in any of them is refused. */
export const PRIVILEGED_GROUPS = Object.freeze([
  'root', 'sudo', 'wheel', 'admin', 'adm', 'docker', 'lxd', 'libvirt', 'kvm', 'disk', 'shadow', 'systemd-journal',
]);
export const NOLOGIN_SHELLS = Object.freeze(['/usr/sbin/nologin', '/sbin/nologin', '/bin/false', '/usr/bin/false']);
export const CONTROLLERS = Object.freeze(['cpu', 'memory', 'pids', 'io']);
export const TOOLS = Object.freeze(['pasta', 'nft', 'newuidmap', 'newgidmap']);
export const SYSTEMD_MIN = 247; // LoadCredential=
export const PODMAN_MIN = [4, 4];
export const SUBID_MIN = 65536;
export const MAX_SLOTS = 12;

/** K (spec §15.6): min(12, ⌊0.5 × cores / 2⌋, ⌊0.35 × RAM GB / 8⌋). */
export function kMax(cores, ramGb) {
  if (!Number.isInteger(cores) || !Number.isInteger(ramGb) || cores < 1 || ramGb < 1) return 0;
  return Math.min(MAX_SLOTS, Math.floor((0.5 * cores) / 2), Math.floor((0.35 * ramGb) / 8));
}

/** The slice's CPUQuota: half the box's cores, as systemd writes it (100% is one core). */
export function cpuQuota(cores) {
  if (!Number.isInteger(cores) || cores < 1) throw new Error('cpuQuota: cores must be a positive integer');
  return `${cores * 50}%`;
}

const PATH = /^\/[^\s]*$/;
const attrs = (tokens) => {
  const out = {};
  for (const t of tokens) {
    const i = t.indexOf('=');
    if (i <= 0) return null;
    out[t.slice(0, i)] = t.slice(i + 1);
  }
  return out;
};
const int = (s) => (typeof s === 'string' && /^[0-9]{1,9}$/.test(s) ? Number(s) : null);

/**
 * The measurements, from install.sh's or doctor.sh's text. Unknown or malformed lines land in `bad`.
 * @param {string} text
 */
export function parseMeasurements(text) {
  const m = {
    os: null, systemd: null, cgroup: null, controllers: null, podman: undefined, tools: {}, userns: undefined,
    cores: null, ramGb: null, slots: null, fleet: null, fleetGroups: null, homeMode: null,
    users: {}, subuid: {}, subgid: {}, readable: [], src: null, key: undefined, smoke: null, resolver: null, bad: [],
  };
  const once = new Set();
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const [kind, ...rest] = line.split(/\s+/);
    const single = ['os', 'systemd', 'cgroup', 'controllers', 'podman', 'cores', 'ram_gb', 'slots', 'fleet_user',
      'fleet_groups', 'home_mode', 'src', 'key', 'smoke', 'userns_clone', 'resolver'];
    if (single.includes(kind)) {
      if (once.has(kind)) { m.bad.push(`duplicate measurement: ${kind}`); continue; }
      once.add(kind);
    }
    const bad = () => m.bad.push(`unrecognised measurement: ${line}`);
    switch (kind) {
      case 'os': if (rest.length === 1) m.os = rest[0]; else bad(); break;
      case 'systemd': m.systemd = rest.length === 1 ? int(rest[0]) : null; if (m.systemd === null) bad(); break;
      case 'cgroup': if (rest.length === 1) m.cgroup = rest[0]; else bad(); break;
      case 'controllers': m.controllers = rest; break;
      case 'podman':
        if (rest.length === 1 && rest[0] === 'absent') m.podman = null;
        else if (rest.length === 1 && /^[0-9]+\.[0-9]+(\.[0-9]+)?$/.test(rest[0])) m.podman = rest[0];
        else bad();
        break;
      case 'tool':
        if (rest.length === 2 && TOOLS.includes(rest[0]) && ['present', 'absent'].includes(rest[1])) m.tools[rest[0]] = rest[1];
        else bad();
        break;
      case 'userns_clone': if (rest.length === 1 && ['0', '1'].includes(rest[0])) m.userns = rest[0]; else bad(); break;
      case 'cores': m.cores = rest.length === 1 ? int(rest[0]) : null; if (m.cores === null) bad(); break;
      case 'ram_gb': m.ramGb = rest.length === 1 ? int(rest[0]) : null; if (m.ramGb === null) bad(); break;
      case 'slots': m.slots = rest.length === 1 ? int(rest[0]) : null; if (m.slots === null) bad(); break;
      case 'fleet_user': {
        const a = attrs(rest.slice(1));
        if (rest.length >= 1 && a && int(a.uid) !== null && PATH.test(a.home ?? '')) {
          m.fleet = { name: rest[0], uid: int(a.uid), home: a.home };
        } else bad();
        break;
      }
      case 'fleet_groups': m.fleetGroups = rest; break;
      case 'home_mode':
        if (rest.length === 2 && PATH.test(rest[0]) && /^[0-7]{3,4}$/.test(rest[1])) m.homeMode = { path: rest[0], mode: rest[1] };
        else bad();
        break;
      case 'user': {
        const [name, state, ...more] = rest;
        if (!POOL_USERS.includes(name)) { bad(); break; }
        if (state === 'absent' && more.length === 0) { m.users[name] = null; break; }
        const a = attrs(more);
        if (state === 'present' && a && int(a.uid) !== null && typeof a.shell === 'string' && typeof a.groups === 'string') {
          m.users[name] = { uid: int(a.uid), shell: a.shell, groups: a.groups === '' ? [] : a.groups.split(',') };
        } else bad();
        break;
      }
      case 'subuid': case 'subgid':
        if (rest.length === 2 && POOL_USERS.includes(rest[0]) && int(rest[1]) !== null) m[kind][rest[0]] = int(rest[1]);
        else bad();
        break;
      case 'readable': {
        const [user, path, ...more] = rest;
        const a = attrs(more);
        if (POOL_USERS.includes(user) && PATH.test(path ?? '') && a && ['0', '1'].includes(a.r) && ['0', '1'].includes(a.x)) {
          m.readable.push({ user, path, r: a.r === '1', x: a.x === '1' });
        } else bad();
        break;
      }
      case 'src': {
        const a = attrs(rest.slice(1));
        if (rest.length >= 1 && PATH.test(rest[0]) && a && int(a.uid) !== null && /^[0-7]{3,4}$/.test(a.mode ?? '')) {
          m.src = { path: rest[0], uid: int(a.uid), mode: a.mode };
        } else bad();
        break;
      }
      case 'key':
        if (rest.length === 2 && rest[1] === 'absent') { m.key = null; break; }
        {
          const a = attrs(rest.slice(1));
          if (rest.length >= 1 && PATH.test(rest[0]) && a && int(a.uid) !== null && /^[0-7]{3,4}$/.test(a.mode ?? '')
            && typeof a.type === 'string') {
            m.key = { path: rest[0], uid: int(a.uid), mode: a.mode, type: a.type };
          } else bad();
        }
        break;
      case 'resolver': if (rest.length === 1 && /^[0-9a-fA-F.:]+$/.test(rest[0])) m.resolver = rest[0]; else bad(); break;
      case 'smoke': if (rest.length === 1 && ['ok', 'failed'].includes(rest[0])) m.smoke = rest[0]; else bad(); break;
      default: bad();
    }
  }
  return m;
}

const otherBits = (mode) => Number(mode.slice(-1));
const groupBits = (mode) => Number(mode.slice(-2, -1));

/**
 * The reasons to refuse, in a stable order; empty means go. `phase`: `check` (before install: the pool users may not
 * exist yet), `install` (after the users are created, before anything is enabled), `doctor` (a running pool).
 * @param {ReturnType<typeof parseMeasurements>} m
 * @param {'check' | 'install' | 'doctor'} phase
 * @returns {string[]}
 */
export function refusals(m, phase) {
  const out = [...m.bad];
  if (!['check', 'install', 'doctor'].includes(phase)) return [...out, `unknown phase ${phase}`];
  const after = phase !== 'check';

  if (m.os !== 'linux') out.push(`not Linux (${m.os ?? 'unmeasured'})`);
  if (m.systemd === null || m.systemd < SYSTEMD_MIN) out.push(`systemd ${m.systemd ?? 'unmeasured'} is older than ${SYSTEMD_MIN} (LoadCredential)`);
  if (m.cgroup !== 'cgroup2fs') out.push(`cgroup v2 is required, and /sys/fs/cgroup is ${m.cgroup ?? 'unmeasured'} (cgroup v1 or hybrid)`);
  const missingCtl = CONTROLLERS.filter((c) => !(m.controllers ?? []).includes(c));
  if (missingCtl.length) out.push(`cgroup controllers missing: ${missingCtl.join(' ')}`);
  if (m.podman === undefined) out.push('podman unmeasured');
  else if (m.podman === null) out.push('podman is not installed (rootless podman 4.4 or newer is required)');
  else {
    const [maj, min] = m.podman.split('.').map(Number);
    if (maj < PODMAN_MIN[0] || (maj === PODMAN_MIN[0] && min < PODMAN_MIN[1])) out.push(`podman ${m.podman} is older than ${PODMAN_MIN.join('.')}`);
  }
  for (const t of TOOLS) if (m.tools[t] !== 'present') out.push(`${t} is ${m.tools[t] ?? 'unmeasured'}`);
  // The egress rule leaves DNS open to loopback only, so the box's resolver must be a loopback stub (systemd-resolved's).
  if (m.resolver === null) out.push('the box\'s resolver is unmeasured');
  else if (!/^127\./.test(m.resolver) && m.resolver !== '::1') {
    out.push(`the box's resolver ${m.resolver} is not on loopback, and the egress rule would block DNS to it`);
  }
  if (m.userns === '0') out.push('unprivileged user namespaces are off (kernel.unprivileged_userns_clone=0)');

  const k = kMax(m.cores ?? 0, m.ramGb ?? 0);
  if (k < 1) out.push(`the box is too small for one slot (cores ${m.cores ?? '?'}, RAM ${m.ramGb ?? '?'} GB)`);
  if (phase === 'install') {
    if (m.slots === null || m.slots < 1 || m.slots > k) out.push(`--slots ${m.slots ?? '?'} is outside 1 to ${k} for this box`);
  }

  if (m.fleet === null) out.push('the fleet user is unmeasured');
  else if (m.fleet.uid === 0) out.push('the fleet user is root');
  if (m.homeMode === null) out.push('the fleet home\'s mode is unmeasured');
  else if (otherBits(m.homeMode.mode) & 0o5) {
    out.push(`${m.homeMode.path} is ${m.homeMode.mode}: others can read or search it (chmod o-rwx it)`);
  }
  if (m.fleetGroups === null) out.push('the fleet user\'s groups are unmeasured');

  for (const name of POOL_USERS) {
    const u = m.users[name];
    if (u === undefined) { out.push(`user ${name} unmeasured`); continue; }
    if (u === null) { if (after) out.push(`user ${name} does not exist`); continue; }
    if (u.uid === 0) out.push(`user ${name} is uid 0`);
    if (!NOLOGIN_SHELLS.includes(u.shell)) out.push(`user ${name} has a login shell (${u.shell})`);
    const priv = u.groups.filter((g) => PRIVILEGED_GROUPS.includes(g));
    if (priv.length) out.push(`user ${name} is in privileged group(s) ${priv.join(',')}`);
    const shared = u.groups.filter((g) => (m.fleetGroups ?? []).includes(g));
    if (shared.length) out.push(`user ${name} shares group(s) ${shared.join(',')} with the fleet user`);
  }
  if (m.users['ccrc-ci'] !== null && m.users['ccrc-ci'] !== undefined) {
    for (const kind of ['subuid', 'subgid']) {
      const n = m[kind]['ccrc-ci'];
      if (n === undefined || n < SUBID_MIN) out.push(`ccrc-ci has ${n ?? 'no'} ${kind} range (${SUBID_MIN} ids are required)`);
    }
  }

  for (const r of m.readable) {
    if (r.r || r.x) out.push(`${r.user} can ${[r.r && 'read', r.x && 'search'].filter(Boolean).join(' and ')} ${r.path}`);
  }
  if (after && m.fleet !== null) {
    for (const name of POOL_USERS) {
      if (!m.readable.some((r) => r.user === name && r.path === m.fleet.home)) {
        out.push(`${name}'s access to ${m.fleet.home} is unmeasured`);
      }
    }
  }

  if (phase !== 'doctor') {
    if (m.src === null) out.push('the source clone is unmeasured');
    else if (m.src.uid !== 0 || (groupBits(m.src.mode) & 0o2) || (otherBits(m.src.mode) & 0o2)) {
      out.push(`${m.src.path} must be root's and writable by root alone (uid ${m.src.uid}, mode ${m.src.mode})`);
    }
  }
  if (m.key) {
    if (m.key.type !== 'file') out.push(`${m.key.path} is a ${m.key.type}, not a regular file`);
    if (m.key.uid !== 0) out.push(`${m.key.path} is owned by uid ${m.key.uid}, not root`);
    if (!['400', '600', '0400', '0600'].includes(m.key.mode)) out.push(`${m.key.path} is mode ${m.key.mode}, not 0400`);
  } else if (m.key === undefined && phase === 'doctor') out.push('the App key file is unmeasured');
  if (m.smoke === 'failed') out.push('a container with the slot\'s isolation flags did not start');
  return out;
}

/**
 * Whether a running pool must stop: a pool user can reach a fleet path, the fleet home is open to others, or a pool
 * user shares a group with the fleet user or holds a privileged one. The doctor stops the slots and the controller on
 * it; every other refusal is reported and left to the operator.
 * @param {ReturnType<typeof parseMeasurements>} m
 */
export function mustStop(m) {
  if (m.readable.some((r) => r.r || r.x)) return true;
  if (m.homeMode !== null && (otherBits(m.homeMode.mode) & 0o5)) return true;
  return POOL_USERS.some((name) => {
    const u = m.users[name];
    if (!u) return false;
    return u.uid === 0 || u.groups.some((g) => PRIVILEGED_GROUPS.includes(g) || (m.fleetGroups ?? []).includes(g));
  });
}

function main() {
  const [arm, a, b] = process.argv.slice(2);
  if (arm === 'decide') {
    const m = parseMeasurements(readFileSync(0, 'utf8'));
    const found = refusals(m, /** @type {any} */ (a));
    for (const r of found) console.log(`refuse: ${r}`);
    if (a === 'doctor' && mustStop(m)) console.log('stop: a pool user can reach the fleet; the slots and the controller stop');
    if (found.length === 0) { console.log('ok'); process.exitCode = 0; }
    return;
  }
  if (arm === 'limits') {
    const cores = Number(a);
    const ram = Number(b);
    const k = kMax(cores, ram);
    if (k < 1) { console.error('preflight limits: the box is too small for one slot'); return; }
    console.log(`K_MAX=${k}`);
    console.log(`CPU_QUOTA=${cpuQuota(cores)}`);
    process.exitCode = 0;
    return;
  }
  console.error('usage: preflight.mjs decide check|install|doctor < measurements | limits <cores> <ram_gb>');
  process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
