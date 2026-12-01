// D-8166 (plan docs/superpowers/plans/2026-11-10-test-box-connect.md, Task TC1; spec 2026-11-07-test-box-connect-design.md
// §2.1, §2.6, §2.8, §2.10, §7). L0: imports only shared/ siblings (the PWA bundles this file), no `node:*`, no Buffer.
// THE ONE CONTRACT of the `ccrc testbox-admin` verb: the console's page, the server's routes, the agent's `testbox-admin`
// op and the verb itself all read their sub list, field grammars, closed codes, phases and status shape from here, so
// none can drift from another (the `account-argv.ts` precedent, D-5620).
//
// NO FREE ARGV AND NO SECRET. The caller hands typed fields; this file decides every word that reaches the verb. A field a
// sub does not name, a value off its grammar, a value that starts with `-`, a `..` path segment or any C0 byte or DEL is
// refused BEFORE any spawn. Every value rides ONE `--name=value` word, so a value can never be read as the next flag, and
// no word is a bare flag, `--force` or `--replace`. Nothing secret crosses the wire at all (spec §2.3: C1 puts no secret in
// the browser), so there is no stdin.
//
// NO ADDRESS EVER COMES BACK. The status the verb writes and the server serves says `addressSet`, never the address; the
// reader refuses any field it does not name and any value that does not fit its own grammar.
import { BOX_SETTING_REFUSAL_WORDS, isReleaseTag, type BoxSettingRow } from './api.js';
import { isClaudeVersion } from './claudeVersion.js';
import { isTestboxName, parseRepoRow, type Read, type TestboxRepoRow } from './testbox.js';
import { utf8Bytes, utf8Decode, utf8Encode } from './utf8.js';

// ---------------------------------------------------------------------------------------------------------------
// The keys: 16 on the fleet host, 32 on the box (spec M7, D-8290's three live probe keys and D-9007's registry keep time),
// each with its shape class.
// ---------------------------------------------------------------------------------------------------------------

/** The sixteen fleet-host test box keys, in `_tb_host_table`'s order (`ccd/testbox-knobs`). */
export const TESTBOX_HOST_KEYS: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_URL', 'CCRC_TESTBOX_TOKEN_FILE', 'CCRC_TESTBOX_GIT_URL_BASE', 'CCRC_TESTBOX_GIT_KEY',
  'CCRC_TESTBOX_UNTRACKED_FILE_MAX', 'CCRC_TESTBOX_SNAPSHOT_MAX', 'CCRC_TESTBOX_STATUS_DEADLINE',
  'CCRC_TESTBOX_RECONNECT_DEADLINE', 'CCRC_TESTBOX_LOST_RUN', 'CCRC_TESTBOX_QUEUE_LIMIT', 'CCRC_TESTBOX_QUEUE_WAIT',
  'CCRC_TESTBOX_BUDGET', 'CCRC_TESTBOX_DENY_GLOBS', 'CCRC_TESTBOX_POLL', 'CCRC_TESTBOX_FALLBACK_INSTALL',
  'CCRC_TESTBOX_TIMES',
]);

/** The thirty-two test box keys, in `_tb_box_table`'s order (D-8290 adds three, the live probes', and D-9007 the last). */
export const TESTBOX_BOX_KEYS: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_RUNS', 'CCRC_TESTBOX_WORKERS', 'CCRC_TESTBOX_RUN_TMPDIR', 'CCRC_TESTBOX_RUN_MEMORY_MAX',
  'CCRC_TESTBOX_RUN_SWAP_MAX', 'CCRC_TESTBOX_RUN_CPU_QUOTA', 'CCRC_TESTBOX_ROOT', 'CCRC_TESTBOX_REPOS',
  'CCRC_TESTBOX_FETCH_EVERY', 'CCRC_TESTBOX_RETENTION', 'CCRC_TESTBOX_PRISTINE_KEEP', 'CCRC_TESTBOX_PRISTINE_RETRY',
  'CCRC_TESTBOX_REPORT_MAX', 'CCRC_TESTBOX_TOOLS_DIR', 'CCRC_TESTBOX_OS_MIRROR', 'CCRC_TESTBOX_EGRESS_ALLOW',
  'CCRC_TESTBOX_PUSH_USER', 'CCRC_TESTBOX_ENV_FORWARD', 'CCRC_TESTBOX_RUN_USER_PREFIX', 'CCRC_TESTBOX_REGISTRY_PROXY',
  'CCRC_TESTBOX_REGISTRY_UPSTREAM', 'CCRC_TESTBOX_TMPFS', 'CCRC_TESTBOX_LOG_TAIL', 'CCRC_TESTBOX_SESSION_RUNS',
  'CCRC_TESTBOX_SERVICE_USER', 'CCRC_TESTBOX_LISTEN', 'CCRC_TESTBOX_SERVICE_TOKEN_FILE', 'CCRC_TESTBOX_UNIT_MAX',
  'CCRC_TESTBOX_PROBE_CONFIG_DIR', 'CCRC_TESTBOX_PROBE_SOCKET', 'CCRC_TESTBOX_PROBES_PER_DAY', 'CCRC_TESTBOX_REGISTRY_KEEP',
]);

/** The four pairing keys: written only by Connect, Replace and Disconnect (spec §2.6, M7). */
export const TESTBOX_PAIRING_KEYS: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_URL', 'CCRC_TESTBOX_TOKEN_FILE', 'CCRC_TESTBOX_GIT_URL_BASE', 'CCRC_TESTBOX_GIT_KEY',
]);

/** The twelve fleet-host keys the card may edit: the sixteen less the four pairing keys. */
export const TESTBOX_FLEET_EDITABLE: readonly string[] = Object.freeze(
  TESTBOX_HOST_KEYS.filter((k) => !TESTBOX_PAIRING_KEYS.includes(k)),
);

/** The box settings that shape how runs execute: an edit to one marks parity stale (spec §2.7, §2.8). */
export const TESTBOX_RUN_SHAPING: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_WORKERS', 'CCRC_TESTBOX_RUNS', 'CCRC_TESTBOX_RUN_MEMORY_MAX', 'CCRC_TESTBOX_RUN_SWAP_MAX',
  'CCRC_TESTBOX_RUN_CPU_QUOTA', 'CCRC_TESTBOX_RUN_TMPDIR', 'CCRC_TESTBOX_TMPFS',
]);

/** The four box settings the pairing rests on: the service's listen address, its token file and user, and the push user. Connect
 *  and Replace write them with the pairing keys; `install.sh --reapply` never moves the token or re-keys the push user, so the
 *  connected card keeps them as they were Connected and `settings-box` refuses them (only Replace changes them). */
export const TESTBOX_PAIRED_BOX_KEYS: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_LISTEN', 'CCRC_TESTBOX_SERVICE_TOKEN_FILE', 'CCRC_TESTBOX_SERVICE_USER', 'CCRC_TESTBOX_PUSH_USER',
]);

/** A key's shape class: `_tb_shape_class` in `ccd/testbox-knobs`, key for key. */
export type TestboxShapeClass =
  | 'url' | 'path' | 'size' | 'duration' | 'durations' | 'lostrun' | 'fallback' | 'onoff' | 'percent' | 'count'
  | 'hostport' | 'globs' | 'hosts' | 'envnames' | 'user' | 'socket';
export const TESTBOX_SHAPE_CLASS_MAP: Record<TestboxShapeClass, true> = {
  url: true, path: true, size: true, duration: true, durations: true, lostrun: true, fallback: true, onoff: true,
  percent: true, count: true, hostport: true, globs: true, hosts: true, envnames: true, user: true, socket: true,
};

/** Key to class, for all 47 keys. */
export const TESTBOX_SHAPE_CLASS: Readonly<Record<string, TestboxShapeClass>> = Object.freeze({
  CCRC_TESTBOX_URL: 'url', CCRC_TESTBOX_GIT_URL_BASE: 'url', CCRC_TESTBOX_OS_MIRROR: 'url', CCRC_TESTBOX_REGISTRY_UPSTREAM: 'url',
  CCRC_TESTBOX_TOKEN_FILE: 'path', CCRC_TESTBOX_GIT_KEY: 'path', CCRC_TESTBOX_TIMES: 'path', CCRC_TESTBOX_RUN_TMPDIR: 'path',
  CCRC_TESTBOX_ROOT: 'path', CCRC_TESTBOX_REPOS: 'path', CCRC_TESTBOX_TOOLS_DIR: 'path', CCRC_TESTBOX_SERVICE_TOKEN_FILE: 'path',
  CCRC_TESTBOX_PROBE_CONFIG_DIR: 'path',
  CCRC_TESTBOX_UNTRACKED_FILE_MAX: 'size', CCRC_TESTBOX_SNAPSHOT_MAX: 'size', CCRC_TESTBOX_RUN_MEMORY_MAX: 'size',
  CCRC_TESTBOX_RUN_SWAP_MAX: 'size', CCRC_TESTBOX_REPORT_MAX: 'size',
  CCRC_TESTBOX_STATUS_DEADLINE: 'duration', CCRC_TESTBOX_RECONNECT_DEADLINE: 'duration', CCRC_TESTBOX_QUEUE_WAIT: 'duration',
  CCRC_TESTBOX_BUDGET: 'duration', CCRC_TESTBOX_POLL: 'duration', CCRC_TESTBOX_FETCH_EVERY: 'duration',
  CCRC_TESTBOX_RETENTION: 'duration', CCRC_TESTBOX_PRISTINE_KEEP: 'duration', CCRC_TESTBOX_UNIT_MAX: 'duration',
  CCRC_TESTBOX_REGISTRY_KEEP: 'duration',
  CCRC_TESTBOX_PRISTINE_RETRY: 'durations',
  CCRC_TESTBOX_LOST_RUN: 'lostrun', CCRC_TESTBOX_FALLBACK_INSTALL: 'fallback', CCRC_TESTBOX_TMPFS: 'onoff',
  CCRC_TESTBOX_RUN_CPU_QUOTA: 'percent',
  CCRC_TESTBOX_QUEUE_LIMIT: 'count', CCRC_TESTBOX_RUNS: 'count', CCRC_TESTBOX_WORKERS: 'count', CCRC_TESTBOX_LOG_TAIL: 'count',
  CCRC_TESTBOX_SESSION_RUNS: 'count', CCRC_TESTBOX_PROBES_PER_DAY: 'count',
  CCRC_TESTBOX_REGISTRY_PROXY: 'hostport', CCRC_TESTBOX_LISTEN: 'hostport',
  CCRC_TESTBOX_DENY_GLOBS: 'globs', CCRC_TESTBOX_EGRESS_ALLOW: 'hosts', CCRC_TESTBOX_ENV_FORWARD: 'envnames',
  CCRC_TESTBOX_PUSH_USER: 'user', CCRC_TESTBOX_SERVICE_USER: 'user', CCRC_TESTBOX_RUN_USER_PREFIX: 'user',
  CCRC_TESTBOX_PROBE_SOCKET: 'socket',
});

/** Each class in words: `_tb_shape_says`, the sentence the shape check refuses with. */
export const TESTBOX_SHAPE_SENTENCE: Readonly<Record<TestboxShapeClass, string>> = Object.freeze({
  url: 'a URL such as https://testbox.invalid',
  path: 'an absolute path, or one starting ~/, with no . or .. part',
  size: 'a whole number with a K, M or G suffix',
  duration: 'a whole number with an s, m, h or d suffix',
  durations: 'a list of whole numbers each with an s, m, h or d suffix',
  lostrun: 'local or fail',
  fallback: 'install or refuse',
  onoff: 'on or off',
  percent: 'a whole percentage such as 200%',
  count: 'a whole number from 1 to 99',
  hostport: 'host:port, the port from 1 to 65535',
  globs: 'a list of file name patterns',
  hosts: 'a list of host names',
  envnames: 'a list of environment variable names',
  user: 'a user name (lower-case letters, digits, _ and -)',
  socket: 'a tmux socket name (lower-case letters, digits, _ and -)',
});

// The patterns are `_tb_shape`'s, spelled for JS. A class's check is the class's alone; an empty value fits none (the
// reader treats an empty value as unset before it asks the shape).
const SPACE = ' \\t\\n\\v\\f\\r';
const URL_RE = new RegExp(`^[a-z][a-z0-9+.-]*://[^${SPACE}\\x00-\\x1f\\x7f]+$`);
const PATH_RE = new RegExp(`^(/|~/)[^${SPACE}\\x00-\\x1f\\x7f]*$`);
const SIZE_RE = /^[1-9][0-9]*[KMG]$/;
const DURATION_RE = /^[1-9][0-9]*[smhd]$/;
const PERCENT_RE = /^[1-9][0-9]{0,3}%$/;
const COUNT_RE = /^[1-9][0-9]?$/;
const HOSTPORT_RE = /^(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+):([1-9][0-9]{0,4})$/;
const HOSTNAME_WORD_RE = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/;
const ENV_NAME_WORD_RE = /^[A-Z_][A-Z0-9_]*$/;
const USER_WORD_RE = /^[a-z_][a-z0-9_-]*$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const BLANK_RE = new RegExp(`^[${SPACE}]*$`);
const WORD_SPLIT_RE = new RegExp(`[${SPACE}]+`);

function everyWord(v: string, ok: (w: string) => boolean): boolean {
  if (BLANK_RE.test(v)) return false;
  return v.split(WORD_SPLIT_RE).filter((w) => w !== '').every(ok);
}

function fitsClass(cls: TestboxShapeClass, v: string): boolean {
  switch (cls) {
    case 'url': return URL_RE.test(v);
    case 'path': return PATH_RE.test(v) && !`${v}/`.includes('/./') && !`${v}/`.includes('/../');
    case 'size': return SIZE_RE.test(v);
    case 'duration': return DURATION_RE.test(v);
    case 'durations': return everyWord(v, (w) => DURATION_RE.test(w));
    case 'lostrun': return v === 'local' || v === 'fail';
    case 'fallback': return v === 'install' || v === 'refuse';
    case 'onoff': return v === 'on' || v === 'off';
    case 'percent': return PERCENT_RE.test(v);
    case 'count': return COUNT_RE.test(v);
    case 'hostport': { const m = HOSTPORT_RE.exec(v); return m !== null && Number(m[2]) <= 65535; }
    case 'globs': return !BLANK_RE.test(v) && !CONTROL_RE.test(v);
    case 'hosts': return everyWord(v, (w) => HOSTNAME_WORD_RE.test(w));
    case 'envnames': return everyWord(v, (w) => ENV_NAME_WORD_RE.test(w));
    case 'user': return USER_WORD_RE.test(v);
    case 'socket': return USER_WORD_RE.test(v);
  }
}

/** The L0 copy of `_tb_shape`: whether `value` is the shape of `key`. A key this table does not know fits nothing.
 *  `server/test/testbox-admin-contract.test.ts` runs the bash function on one corpus and holds the two equal. */
export function fitsTestboxShape(key: string, value: unknown): boolean {
  if (typeof value !== 'string' || !Object.hasOwn(TESTBOX_SHAPE_CLASS, key)) return false;
  return fitsClass(TESTBOX_SHAPE_CLASS[key]!, value);
}

// ---------------------------------------------------------------------------------------------------------------
// The grammars of the connection fields.
// ---------------------------------------------------------------------------------------------------------------

const IPV4_RE = /^(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])(?:\.(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])){3}$/;
const HOST_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const HEX_GROUP_RE = /^[0-9A-Fa-f]{1,4}$/;

function isIpv6(s: string): boolean {
  if (s.length < 2 || s.length > 39 || !/^[0-9A-Fa-f:]+$/.test(s) || s.includes(':::')) return false;
  const parts = s.split('::');
  if (parts.length > 2) return false;
  const groups = (p: string): string[] | null => {
    if (p === '') return [];
    const g = p.split(':');
    return g.every((x) => HEX_GROUP_RE.test(x)) ? g : null;
  };
  if (parts.length === 1) { const g = groups(s); return g !== null && g.length === 8; }
  const left = groups(parts[0]!); const right = groups(parts[1]!);
  return left !== null && right !== null && left.length + right.length <= 7;
}

/** An IP literal (v4 dotted quad, or v6 in hex groups) or a host name, with no port, no user and no brackets. */
export function isBoxAddress(v: unknown): v is string {
  if (typeof v !== 'string' || v.length < 1 || v.length > 253) return false;
  if (IPV4_RE.test(v) || isIpv6(v)) return true;
  const labels = v.split('.');
  if (!labels.every((l) => HOST_LABEL_RE.test(l))) return false;
  return !/^[0-9]+$/.test(labels[labels.length - 1]!);   // a dotted run of numbers that is no IPv4 is no name
}

/** Whether an IP literal is on a private network: RFC 1918, the shared address space 100.64/10 (tailnets) or IPv6 unique
 *  local addresses fc00::/7. A host name, or anything that is no IP literal, is not. The service has no TLS and its firewall
 *  matches only the listen address (spec M21, C4), so Connect refuses any other address; `_tba_is_private_ip` in
 *  `ccd/ccrc-testbox-admin` is this rule, held equal by `server/test/testbox-admin-contract.test.ts`. */
export function isPrivateNetworkAddress(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  if (IPV4_RE.test(v)) {
    const [a, b] = v.split('.').map(Number) as [number, number];
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (!isIpv6(v)) return false;
  const first = v.split(':')[0]!;
  if (!HEX_GROUP_RE.test(first)) return false;
  const n = parseInt(first, 16);
  return n >= 0xfc00 && n <= 0xfdff;
}

/** A port from 1 to 65535: a whole number, or the digits of one with no lead zero. */
export function isSshPort(v: unknown): boolean {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 1 && v <= 65535;
  return typeof v === 'string' && /^[1-9][0-9]{0,4}$/.test(v) && Number(v) <= 65535;
}

/** A POSIX portable user name, as the login user the verb connects as. */
export function isLoginUser(v: unknown): v is string {
  return typeof v === 'string' && /^[a-z_][a-z0-9_-]{0,31}$/.test(v);
}

/** An OpenSSH SHA-256 host key fingerprint: `SHA256:` and 43 base64 characters, unpadded. */
export function isHostKeyFingerprint(v: unknown): v is string {
  return typeof v === 'string' && /^SHA256:[A-Za-z0-9+/]{43}$/.test(v);
}

/** A pull request number: a whole number from 1 to 999999, or the digits of one with no lead zero. */
export function isPrNumber(v: unknown): boolean {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 1 && v <= 999_999;
  return typeof v === 'string' && /^[1-9][0-9]{0,5}$/.test(v);
}

// ---------------------------------------------------------------------------------------------------------------
// The vocabularies. Every literal union has its sibling `Record<X, true>` map (wire totality, D-6048).
// ---------------------------------------------------------------------------------------------------------------

export type TestboxAdminSub =
  | 'status' | 'read' | 'key' | 'probe' | 'pin' | 'preflight' | 'connect' | 'settings-fleet' | 'settings-box'
  | 'cancel' | 'parity' | 'repair' | 'apply-release' | 'disconnect' | 'key-rotate' | 'key-revoke' | 'tools-home' | 'build-copy';
export const TESTBOX_ADMIN_SUB_MAP: Record<TestboxAdminSub, true> = {
  status: true, read: true, key: true, probe: true, pin: true, preflight: true, connect: true, 'settings-fleet': true,
  'settings-box': true, cancel: true, parity: true, repair: true, 'apply-release': true, disconnect: true,
  'key-rotate': true, 'key-revoke': true, 'tools-home': true, 'build-copy': true,
};

/** The acts the ledger records (spec §2.10) and the cancel that ends one. */
export type TestboxAct =
  | 'connect' | 'confirm-host-key' | 'install' | 'pair' | 'settings-fleet' | 'settings-box' | 'parity' | 'switch'
  | 'repair' | 'replace' | 'disconnect' | 'apply-release' | 'cancel' | 'key-rotate' | 'key-revoke';
export const TESTBOX_ACT_MAP: Record<TestboxAct, true> = {
  connect: true, 'confirm-host-key': true, install: true, pair: true, 'settings-fleet': true, 'settings-box': true,
  parity: true, switch: true, repair: true, replace: true, disconnect: true, 'apply-release': true, cancel: true,
  'key-rotate': true, 'key-revoke': true,
};
export const TESTBOX_ACTS: readonly TestboxAct[] = Object.freeze(Object.keys(TESTBOX_ACT_MAP) as TestboxAct[]);

export type TestboxActOutcome = 'ok' | 'refused' | 'failed' | 'unknown';
export const TESTBOX_ACT_OUTCOME_MAP: Record<TestboxActOutcome, true> = { ok: true, refused: true, failed: true, unknown: true };
export const TESTBOX_ACT_OUTCOMES: readonly TestboxActOutcome[] = Object.freeze(Object.keys(TESTBOX_ACT_OUTCOME_MAP) as TestboxActOutcome[]);

/** Why the builder refused, each its own word. `bad-sub`: off `TESTBOX_ADMIN_SUBS`. `bad-field`: everything else. */
export type TestboxAdminArgvRefusal = 'bad-sub' | 'bad-field';
export const TESTBOX_ADMIN_ARGV_REFUSAL_MAP: Record<TestboxAdminArgvRefusal, true> = { 'bad-sub': true, 'bad-field': true };

export type TestboxAdminCode =
  | 'busy' | 'unsupported-os' | 'no-access-key' | 'foreign-key' | 'unreachable' | 'auth-refused' | 'host-key-unknown'
  | 'host-key-changed' | 'fingerprint-mismatch' | 'from-mismatch' | 'no-root' | 'no-sudo' | 'os-mismatch'
  | 'systemd-too-old' | 'no-nftables' | 'not-xfs-reflink' | 'address-not-ip' | 'no-egress' | 'other-release'
  | 'verify-failed' | 'copy-failed' | 'box-value-refused' | 'install-refused' | 'install-failed' | 'pair-failed'
  | 'status-not-ok' | 'pairing-keys-in-ccrc-env' | 'key-in-ccrc-env' | 'runs-in-progress' | 'idle-deadline'
  | 'cancelled' | 'gh-signed-out' | 'parity-differs' | 'not-connected' | 'box-side-skipped' | 'interrupted'
  | 'unpair-failed' | 'address-not-private' | 'box-already-set' | 'new-key-refused' | 'old-line-kept' | 'revoked-box-skipped'
  | 'revoked-unpair-failed' | 'tools-home-failed' | 'build-not-on-fleet' | 'build-not-regular' | 'build-too-large'
  | 'build-hash-mismatch' | 'build-copy-failed' | 'build-store-refused';
/** Each code in one line that names no value (no address, path, key or setting text), for the card. */
export const TESTBOX_ADMIN_CODE_SENTENCE: Record<TestboxAdminCode, string> = {
  'busy': 'Another test box act is already running; wait for it to end or cancel it.',
  'unsupported-os': 'This computer is not a system the test box can be connected from.',
  'no-access-key': 'Overlord has not made its access key yet; make it first.',
  'foreign-key': 'A key file Overlord would use (its access key, or the push key at the push key setting\'s path) was not made by Overlord, so it will not use, replace or remove it.',
  'unreachable': 'The box did not answer on that address and port in time.',
  'auth-refused': 'The box refused the access key; check that the line was added for the login user, and that its from address is the one the box sees Overlord connect from.',
  'host-key-unknown': 'The box has no pinned host key yet; check its fingerprint and confirm it.',
  'host-key-changed': 'The box presented a different host key than the pinned one; confirm the new fingerprint to go on.',
  'fingerprint-mismatch': 'The fingerprint you confirmed is not the one the box presented.',
  'from-mismatch': 'The box sees Overlord connect from a different address than the one the access line allows.',
  'no-root': 'The login user is not root and cannot become root.',
  'no-sudo': 'The login user needs working passwordless sudo and does not have it.',
  'os-mismatch': 'The box runs a different distribution release than the fleet host.',
  'systemd-too-old': 'The box has a systemd that is too old for the test service.',
  'no-nftables': 'The box has no nftables.',
  'not-xfs-reflink': 'The test box storage is not an XFS filesystem with reflink.',
  'address-not-ip': 'The address the box saw Overlord connect to is not an IP literal.',
  'no-egress': 'The box cannot reach the release host or the package registry.',
  'other-release': 'The box already has a different release installed; rebuild the box instead.',
  'verify-failed': 'The release did not verify on the fleet host, so nothing was sent to the box.',
  'copy-failed': 'The release did not arrive on the box intact.',
  'box-value-refused': 'A box setting is not the shape its key needs.',
  'install-refused': 'The installer on the box refused to run; see its reason.',
  'install-failed': 'The installer on the box started and then failed.',
  'pair-failed': 'The pairing step did not finish.',
  'status-not-ok': 'The test service did not report a healthy state after the install.',
  'pairing-keys-in-ccrc-env': 'The settings file already names the pairing keys; remove them from it first.',
  'key-in-ccrc-env': 'The settings file already names this setting, so the card cannot change it.',
  'runs-in-progress': 'Runs are in progress on the box; apply the change when idle.',
  'idle-deadline': 'The box was never idle before the deadline, so the change was not applied.',
  'cancelled': 'The act was cancelled.',
  'gh-signed-out': 'GitHub is not signed in on the fleet host, so parity cannot choose its pull requests.',
  'parity-differs': 'The test box and the fleet host gave different results.',
  'not-connected': 'No test box is connected.',
  'box-side-skipped': 'Overlord did not touch the box (it did not answer, or its host key was not trusted). If you added Overlord\'s access line to it, remove that line by hand.',
  'unpair-failed': 'The box\'s own unpair did not finish. Run its installer\'s --unpair by hand, and remove Overlord\'s access line from its authorized_keys if it is still there.',
  'address-not-private': 'The box is not on a private network, so Overlord will not connect to it. Use an address on a tailnet, a VPN or your provider\'s private network.',
  'box-already-set': 'A box is already set up here, so its address and port change only through Replace or Start over.',
  'interrupted': 'The act stopped before it finished, because the fleet host restarted, its unit was stopped or it reached its time limit; run it again.',
  // D-8337: the access key's Rotate and Revoke.
  'new-key-refused': 'The box did not take the new access key, so Overlord took it out again and kept the old one, which still works.',
  'old-line-kept': 'Overlord now uses its new access key, but the box still lets the old key in; remove the old key\'s line shown by hand.',
  'revoked-box-skipped': 'Overlord deleted its access key and forgot the box, but did not remove its lines from the box; remove them by hand as shown.',
  'revoked-unpair-failed': 'Overlord deleted its access key, but the box\'s unpair or the removal of its line did not finish; finish both by hand.',
  // testbox-sync-home: the tools unit's runtime HOME drop-in (`tools-home`).
  'tools-home-failed': 'The box did not take the tool sync\'s home setting, so a box whose tools cannot sync themselves stays as it was.',
  // The build capture's copy (`build-copy`, capture runner spec 2026-11-22 §2.2): the fleet's own copy of a Claude Code build.
  'build-not-on-fleet': 'The fleet host does not hold that Claude Code build, so nothing was copied.',
  'build-not-regular': 'The fleet host\'s copy of that Claude Code build is not a plain file, so Overlord will not copy it.',
  'build-too-large': 'The fleet host\'s copy of that Claude Code build is larger than Overlord copies, so nothing was copied.',
  'build-hash-mismatch': 'The Claude Code build did not arrive on the box intact, so Overlord removed what arrived.',
  'build-copy-failed': 'The Claude Code build could not be copied to the box.',
  'build-store-refused': 'The test box\'s folders are not set up the way its installer makes them, so Overlord copied nothing there; use Repair on the box\'s card.',
};
/** The codes whose refusal carries `line`: the PUBLIC words of an access key whose line the operator removes from the box's
 *  authorized_keys by hand (D-8337). Never a private key; the route holds it to one printable line. */
export type TestboxLineCode = Extract<TestboxAdminCode, 'old-line-kept' | 'revoked-box-skipped' | 'revoked-unpair-failed'>;
export const TESTBOX_LINE_CODES: readonly TestboxLineCode[] = Object.freeze(['old-line-kept', 'revoked-box-skipped', 'revoked-unpair-failed']);
const TESTBOX_LINE_CODE_SET: ReadonlySet<string> = new Set(TESTBOX_LINE_CODES);
/** A refusal code that carries `line` (one of `TESTBOX_LINE_CODES`). */
export function isTestboxLineCode(v: string): v is TestboxLineCode { return TESTBOX_LINE_CODE_SET.has(v); }
export const TESTBOX_ADMIN_CODE_MAP: Record<TestboxAdminCode, true> = Object.fromEntries(
  Object.keys(TESTBOX_ADMIN_CODE_SENTENCE).map((k) => [k, true]),
) as Record<TestboxAdminCode, true>;
export const TESTBOX_ADMIN_CODES: readonly TestboxAdminCode[] = Object.freeze(Object.keys(TESTBOX_ADMIN_CODE_SENTENCE) as TestboxAdminCode[]);

export type TestboxAdminPhase = 'verify' | 'copy' | 'settings' | 'install' | 'pair' | 'check' | 'wait' | 'legs' | 'record';
export const TESTBOX_ADMIN_PHASE_MAP: Record<TestboxAdminPhase, true> = {
  verify: true, copy: true, settings: true, install: true, pair: true, check: true, wait: true, legs: true, record: true,
};
/** The subs that run in phases. */
export type TestboxPhasedSub = 'connect' | 'repair' | 'apply-release' | 'settings-box' | 'parity';
export const TESTBOX_PHASED_SUB_MAP: Record<TestboxPhasedSub, true> = {
  connect: true, repair: true, 'apply-release': true, 'settings-box': true, parity: true,
};
/** A phased sub's phases, in order. */
export const TESTBOX_ADMIN_PHASES: Readonly<Record<TestboxPhasedSub, readonly TestboxAdminPhase[]>> = Object.freeze({
  'connect': Object.freeze(['verify', 'copy', 'settings', 'install', 'pair', 'check'] as const),
  'repair': Object.freeze(['verify', 'copy', 'install'] as const),
  'apply-release': Object.freeze(['verify', 'copy', 'install'] as const),
  'settings-box': Object.freeze(['wait', 'settings', 'install'] as const),
  'parity': Object.freeze(['legs', 'record'] as const),
});

// ---------------------------------------------------------------------------------------------------------------
// The deadlines (D-8899; spec 2026-11-22-test-box-managed-node-design.md §2.9).
// ---------------------------------------------------------------------------------------------------------------

/** A row of the deadline table: a long sub (its detached unit's ceiling), or a named part of one. A row that is no sub holds a
 *  `/`, which no sub does. */
export type TestboxAdminDeadlineRow =
  | TestboxPhasedSub | 'settings-box/idle' | 'parity/leg' | 'parity/kill' | 'parity/tail' | 'parity/sample' | 'parity/queue'
  | 'unit/stop';
/** THE ONE DEADLINE TABLE, in seconds; `TBA_DEADLINE_S` in `ccd/ccrc-testbox-admin` is its bash twin, held equal by
 *  `server/test/testbox-admin-verb.test.ts`. The system manager enforces a sub's row on its unit (`RuntimeMaxSec`), so an act
 *  that outlives it is stopped and its lock freed, and the next status read ends it `interrupted`.
 *   - `connect`: 58 minutes, the design's bound for a first install (release fetched, verified and copied, the box's packages
 *     and tools installed, paired and checked); the install alone is about five minutes on a real box.
 *   - `repair`, `apply-release`, `settings-box`: 30 minutes. Each ends in one re-run of the box's installer, about five
 *     minutes on a real box, after at most a fetch, a verify and a copy of the release.
 *   - `settings-box/idle`: an Apply when idle: the six-hour wait for no run in progress (`TBA_IDLE_DEADLINE_DEFAULT`), then
 *     the `settings-box` row, then two minutes for the wait's last look. One ceiling for the wait and the act together.
 *   - `parity`: 25 minutes in all, about twice the light check's expected ten minutes on a loaded fleet box, and room for one
 *     queue wait: one merged pull request per repository row, over a sample of its tests, and the three fixtures (D-8945,
 *     D-8947). It leaves two stopped steps and a queue wait inside the time before the tail. `parity/leg`: 7 minutes
 *     for one step of the parity tool (a lockfile install, the per-file times fetch, one run of the sample on one side, or a
 *     flake's re-run alone), sized as three times the CI pace of a `parity/sample` sample at two workers, plus a minute for
 *     vitest to start; enforced by the platform timeout shim (`_plat_timeout`) in `ccd/testbox-parity`; a step stopped there
 *     fails and the act goes on. `parity/kill`: 8 seconds between a stopped step's TERM and its KILL, and between the tool's
 *     own: the most the shim's grace allows (2 to 8). `parity/tail`: the last five minutes of the act, kept back from its legs
 *     (unchanged: cleaning a worktree and its installs does not shrink with the sample): the tool starts nothing after the
 *     act's start plus `parity` less this, is itself stopped half of it later, and the other half is the record's. So a run
 *     that is only slow ends with a record and a reason, and the ceiling is left for a real hang.
 *   - `parity/sample`: 240 CI-measured seconds of test-file time (the `testtimes` artifact), not a deadline: what the samples
 *     of one act may add up to, split evenly across the repository rows (at least 60 each) and passed to the tool as
 *     `--sample-budget`. It is the fact that makes a sample's leg fit `parity/leg`.
 *   - `parity/queue`: 5 minutes the local leg may wait for one of the fleet's heavy-test slots (`ccrc test`'s queue), added to
 *     that leg's bound only and passed to the tool as `--queue-wait`, so a busy queue does not eat the run's own time; a leg
 *     stopped while still queued is reported as a busy fleet box, not as a difference.
 *   - `unit/stop`: 90 seconds between the unit's TERM at its ceiling and its KILL (`TimeoutStopSec`). */
export const TESTBOX_ADMIN_DEADLINE_S: Readonly<Record<TestboxAdminDeadlineRow, number>> = Object.freeze({
  'connect': 3480, 'repair': 1800, 'apply-release': 1800, 'settings-box': 1800, 'settings-box/idle': 23520,
  'parity': 1500, 'parity/leg': 420, 'parity/kill': 8, 'parity/tail': 300, 'parity/sample': 240, 'parity/queue': 300,
  'unit/stop': 90,
});

/** The largest time, in epoch milliseconds, the verb prints and a reader takes for an act: fifteen digits, which a `Date`
 *  can still format (its own limit is 8.64e15). */
export const TESTBOX_ACT_TIME_MAX_MS = 999_999_999_999_999;
/** The act that holds the admin lock, as a `busy` answer names it: which sub, when it began and the latest time it can end
 *  (its start, its row and `unit/stop`), both in epoch milliseconds. No address, path or secret. The status says the same of
 *  its running act ({@link TestboxActState.deadlineAt}); the words are the PWA's (`busyHolderSentence`). */
export interface TestboxBusyHolder { sub: TestboxPhasedSub; startedAt: number; deadlineAt: number }
/** THE ONE READER of a `busy` answer's `holder`. null for none (an older verb, or a short act that holds the lock for under
 *  a minute and is not recorded) and for one off its shape, a time past {@link TESTBOX_ACT_TIME_MAX_MS} included. */
export function readTestboxBusyHolder(v: unknown): TestboxBusyHolder | null {
  if (!plainObject(v)) return null;
  const { sub, startedAt, deadlineAt } = v as { sub?: unknown; startedAt?: unknown; deadlineAt?: unknown };
  if (typeof sub !== 'string' || !Object.hasOwn(TESTBOX_PHASED_SUB_MAP, sub)) return null;
  if (!Number.isSafeInteger(startedAt) || !Number.isSafeInteger(deadlineAt)) return null;
  if ((startedAt as number) < 0 || (deadlineAt as number) < (startedAt as number) || (deadlineAt as number) > TESTBOX_ACT_TIME_MAX_MS) return null;
  return { sub: sub as TestboxPhasedSub, startedAt: startedAt as number, deadlineAt: deadlineAt as number };
}

// ---------------------------------------------------------------------------------------------------------------
// The sub table.
// ---------------------------------------------------------------------------------------------------------------

/** A field's grammar. `setting-fleet` and `setting-box` take a map of KEY to VALUE, written as repeated `--set=K=V`;
 *  `unset-fleet` and `unset-box` a list of the same keys, written as repeated `--unset=K` (D-8336: Reset to default takes the
 *  key out of the file ccrc wrote, so the reader answers the key's own default, an empty one included, which no `--set` word
 *  can carry). */
export type TestboxAdminGrammar =
  | 'address' | 'port' | 'user' | 'fingerprint' | 'pr' | 'setting-fleet' | 'setting-box' | 'unset-fleet' | 'unset-box'
  | 'repo' | 'true' | 'version';
export const TESTBOX_ADMIN_GRAMMAR_MAP: Record<TestboxAdminGrammar, true> = {
  address: true, port: true, user: true, fingerprint: true, pr: true, 'setting-fleet': true, 'setting-box': true,
  'unset-fleet': true, 'unset-box': true, repo: true, true: true, version: true,
};

/** What one field's value is on the wire and into the builder: a scalar (address, port, user, fingerprint, `true`), a
 *  list of scalars (`prs`), a map KEY to VALUE (`settings`) or a list of repository-row objects (`repos`). The agent
 *  frame (`TestboxAdminReq.fields`) carries exactly this type, so the frame and the builder cannot drift. */
export type TestboxAdminFieldValue =
  | string | number | boolean
  | readonly (string | number)[]
  | Readonly<Record<string, string>>
  | readonly Readonly<Record<string, unknown>>[];
export type TestboxAdminFields = Readonly<Record<string, TestboxAdminFieldValue>>;

export interface TestboxAdminField {
  readonly flag: string;
  readonly grammar: TestboxAdminGrammar;
  readonly required: boolean;
  readonly repeatable: boolean;
  /** One of the sub's `anyOf` fields must be given (D-8336: a settings call changes a value, resets one, or both). The bash
   *  table's third column says `+` for it. */
  readonly anyOf: boolean;
}
export interface TestboxAdminSubSpec {
  /** The fields it takes, by the caller's name, in the order they are written. */
  readonly fields: Readonly<Record<string, TestboxAdminField>>;
  /** Whether the act needs the passkey step-up: it puts, replaces or removes a credential or a pin (C14). */
  readonly stepUp: boolean;
  /** Whether the act detaches into a unit under the lock. `settings-box` always does: its apply (the installer's --reapply
   *  and the reads around it) outruns a short sub's bound. `whenIdle` only chooses wait or refuse `runs-in-progress`. */
  readonly long: boolean;
  /** The ledger act this sub records, or null for a read and for `build-copy`, which the build's own row records. */
  readonly act: TestboxAct | null;
}

const f = (flag: string, grammar: TestboxAdminGrammar, o: { required?: true; repeatable?: true; anyOf?: true } = {}): TestboxAdminField =>
  Object.freeze({ flag, grammar, required: o.required === true, repeatable: o.repeatable === true, anyOf: o.anyOf === true });

const address = f('--address', 'address', { required: true });
const port = f('--port', 'port');
const loginUser = f('--login', 'user');
const connection = { address, port, user: loginUser };
/** The address the box sees ccrc connect from, when it differs from the one the fleet host's route says (a NAT, a second
 *  network): the access line's `from=` takes it (spec §5.1). An IP literal; the verb refuses a host name here. */
const source = f('--source', 'address');

const spec = (
  fields: Record<string, TestboxAdminField>,
  o: { stepUp?: true; long?: true; act: TestboxAct | null },
): TestboxAdminSubSpec => Object.freeze({
  fields: Object.freeze(fields), stepUp: o.stepUp === true, long: o.long === true, act: o.act,
});

/** THE TABLE: every sub, the only fields it takes, and what the act is. Keyed by `TestboxAdminSub`, so a sub added to
 *  the union without a row is a compile error. */
export const TESTBOX_ADMIN_SUBS: Readonly<Record<TestboxAdminSub, TestboxAdminSubSpec>> = Object.freeze({
  'status': spec({}, { act: null }),
  'read': spec({}, { act: null }),
  // `key` records the connection (address, port, login) in the state file; every later sub reads it from there.
  'key': spec({ ...connection, source }, { stepUp: true, act: 'connect' }),
  'probe': spec({}, { act: null }),
  'pin': spec({ fingerprint: f('--fingerprint', 'fingerprint', { required: true }) }, { stepUp: true, act: 'confirm-host-key' }),
  'preflight': spec({}, { act: null }),
  'connect': spec({
    settings: f('--set', 'setting-box', { required: true, repeatable: true }),
    repos: f('--repo', 'repo', { required: true, repeatable: true }),
  }, { stepUp: true, long: true, act: 'connect' }),
  // A change (`settings`), a Reset to default (`unset`, D-8336) or both, in one write: at least one of the two.
  'settings-fleet': spec({
    settings: f('--set', 'setting-fleet', { repeatable: true, anyOf: true }),
    unset: f('--unset', 'unset-fleet', { repeatable: true, anyOf: true }),
  }, { act: 'settings-fleet' }),
  // No repository rows: parity runs the command head of a row on the fleet host as the fleet user, and only a step-up Connect may
  // name one. A box setting edit needs no step-up (C14), so it must not be able to put a row on the fleet host's record.
  'settings-box': spec({
    settings: f('--set', 'setting-box', { repeatable: true, anyOf: true }),
    unset: f('--unset', 'unset-box', { repeatable: true, anyOf: true }),
    whenIdle: f('--when-idle', 'true'),
  }, { long: true, act: 'settings-box' }),
  'cancel': spec({}, { act: 'cancel' }),
  'parity': spec({ prs: f('--pr', 'pr', { repeatable: true }) }, { long: true, act: 'parity' }),
  'repair': spec({}, { long: true, act: 'repair' }),
  'apply-release': spec({}, { long: true, act: 'apply-release' }),
  'disconnect': spec({ replace: f('--replace', 'true') }, { stepUp: true, act: 'disconnect' }),
  // D-8337: a new access key put on the box with the old one, and the key taken off the box and deleted. Both replace or remove a
  // credential (C14), and both read the connection, the key and the pin from the state, so they take no field.
  'key-rotate': spec({}, { stepUp: true, act: 'key-rotate' }),
  'key-revoke': spec({}, { stepUp: true, act: 'key-revoke' }),
  // stale-tree-recovery-over-admin-lane (testbox-sync-home): the tools unit gets a HOME through one runtime drop-in, for a box
  // whose installed tool sync predates `_tbt_home` and so cannot fetch the release that fixes it. Short, no field, and recorded
  // as a repair: it rewrites nothing the installer wrote. The server composes it from `POST /api/testbox/tools-sync` when the
  // box's last sync failed that way (`server/src/testbox.ts#toolsSyncNeedsHome`).
  'tools-home': spec({}, { act: 'repair' }),
  // The build capture's copy (capture runner spec 2026-11-22 §2.2, Table 2; ccd/testbox-build-copy): the fleet's own copy of
  // one Claude Code build, read-only, hashed on the fleet host, streamed over the lane into a stage on the box, hashed there,
  // and installed read-only in the capture store under the box's root. Short, and recorded in no ledger row: the server's
  // capture lane composes it after the box refused a capture `build-absent` (`shared/claudeBuildTrust.ts#captureNextAct`), and
  // the build's own row records what it came to. It puts, replaces and removes no credential or pin (C14), so no step-up.
  'build-copy': spec({ version: f('--version', 'version', { required: true }) }, { act: null }),
} satisfies Record<TestboxAdminSub, TestboxAdminSubSpec>);

/** The fleet-host settings whose change needs the passkey step-up although `settings-fleet` does not (C14 rules a plain value
 *  edit needs a signed-in session only): the one that guards secrets. `CCRC_TESTBOX_DENY_GLOBS` names the untracked files a
 *  remote run's snapshot never carries to the box (spec Goal 2, §2.11), so a session that can widen it can push a `.env` or a
 *  private key to the machine where pull-request code runs. */
export const TESTBOX_STEP_UP_SETTINGS: readonly string[] = Object.freeze(['CCRC_TESTBOX_DENY_GLOBS']);

/** Whether this call needs the step-up: its sub's row says, or it changes or resets (D-8336) a setting in
 *  {@link TESTBOX_STEP_UP_SETTINGS}: a reset can widen what the deny list lets through as surely as an edit can. `fields` is the
 *  body's own (checked or not: a body that names such a key asks for the step-up whatever else is wrong with it). */
export function testboxAdminNeedsStepUp(sub: TestboxAdminSub, fields: unknown): boolean {
  if (TESTBOX_ADMIN_SUBS[sub].stepUp) return true;
  if (sub !== 'settings-fleet' || typeof fields !== 'object' || fields === null || Array.isArray(fields)) return false;
  const settings = (fields as Record<string, unknown>)['settings'];
  const unset = (fields as Record<string, unknown>)['unset'];
  const changes = typeof settings === 'object' && settings !== null && !Array.isArray(settings)
    && TESTBOX_STEP_UP_SETTINGS.some((k) => Object.hasOwn(settings, k));
  const resets = Array.isArray(unset) && TESTBOX_STEP_UP_SETTINGS.some((k) => (unset as unknown[]).includes(k));
  return changes || resets;
}

/** Whether `v` is a sub in the union. */
export function isTestboxAdminSub(v: unknown): v is TestboxAdminSub {
  return typeof v === 'string' && Object.hasOwn(TESTBOX_ADMIN_SUB_MAP, v);
}

/** Whether this call detaches: the sub's own row says (`settings-box` always does; `whenIdle` only chooses wait or refuse).
 *  `_fields` is kept so every caller names the call it asks about. */
export function testboxAdminIsLong(sub: TestboxAdminSub, _fields?: unknown): boolean {
  return TESTBOX_ADMIN_SUBS[sub].long;
}

// ---------------------------------------------------------------------------------------------------------------
// base64url, by hand: this file is L0 and has no Buffer (its UTF-8 bytes come from shared/utf8.ts, the one home).
// ---------------------------------------------------------------------------------------------------------------

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function base64urlEncode(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64URL[(n >> 18) & 63]! + B64URL[(n >> 12) & 63]!;
    if (i + 1 < bytes.length) out += B64URL[(n >> 6) & 63]!;
    if (i + 2 < bytes.length) out += B64URL[n & 63]!;
  }
  return out;
}

/** Strict unpadded base64url to bytes, or null. */
function base64urlDecode(s: string): number[] | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const q = [0, 1, 2, 3].map((k) => (i + k < s.length ? B64URL.indexOf(s[i + k]!) : -1));
    const n = ((q[0]!) << 18) | ((q[1]!) << 12) | (Math.max(q[2]!, 0) << 6) | Math.max(q[3]!, 0);
    out.push((n >> 16) & 255);
    if (q[2]! >= 0) out.push((n >> 8) & 255);
    if (q[3]! >= 0) out.push(n & 255);
  }
  return out;
}

/** The most a repository row may be once decoded. */
export const TESTBOX_REPO_ROW_MAX_BYTES = 8 * 1024;
/** The most repository rows one call may carry. */
export const TESTBOX_REPO_ROWS_MAX = 4;
/** The most pull requests one parity call may name. */
export const TESTBOX_PARITY_PRS_MAX = 20;

/** Decode one `--repo=` word's value: base64url of the row's JSON, at most 8 KiB, a row `parseRepoRow` takes. For the
 *  verb's own reader (the shell side re-checks it again). */
export function readTestboxRepoArg(word: unknown): Read<TestboxRepoRow> {
  if (typeof word !== 'string') return { ok: false, reason: 'not a string' };
  const bytes = base64urlDecode(word);
  if (bytes === null) return { ok: false, reason: 'not base64url' };
  if (bytes.length > TESTBOX_REPO_ROW_MAX_BYTES) return { ok: false, reason: 'over 8 KiB' };
  const json = utf8Decode(bytes);
  if (json === null) return { ok: false, reason: 'not UTF-8' };
  return parseRepoRow(json);
}

// ---------------------------------------------------------------------------------------------------------------
// The builder.
// ---------------------------------------------------------------------------------------------------------------

const DOT_DOT_SEGMENT_RE = /(?:^|[/\\])\.\.(?:[/\\]|$)/;

/** The keys a settings field may name: the twelve fleet-host keys, or the box keys (less the four pairing ones the card keeps as
 *  Connected, outside Connect). */
function settingKeys(sub: TestboxAdminSub, fleet: boolean): readonly string[] {
  if (fleet) return TESTBOX_FLEET_EDITABLE;
  return sub === 'settings-box' ? TESTBOX_BOX_KEYS.filter((k) => !TESTBOX_PAIRED_BOX_KEYS.includes(k)) : TESTBOX_BOX_KEYS;
}

/** A value that rides one word: a non-empty string with no C0 byte or DEL, never `-`-led, no `..` path segment. */
function wordOk(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && !CONTROL_RE.test(v) && !v.startsWith('-') && !DOT_DOT_SEGMENT_RE.test(v);
}

export type TestboxAdminArgvBuilt =
  | { readonly ok: true; readonly argv: string[] }
  | { readonly ok: false; readonly why: TestboxAdminArgvRefusal };

const BAD: TestboxAdminArgvBuilt = { ok: false, why: 'bad-field' };

function plainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v) as unknown;
  return p === Object.prototype || p === null;
}

function scalarText(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  return null;
}

/** The words one field writes, or null when the value is off its grammar. */
function fieldWords(sub: TestboxAdminSub, fd: TestboxAdminField, value: unknown): string[] | null {
  switch (fd.grammar) {
    case 'address': return wordOk(value) && isBoxAddress(value) ? [`${fd.flag}=${value}`] : null;
    case 'user': return wordOk(value) && isLoginUser(value) ? [`${fd.flag}=${value}`] : null;
    case 'fingerprint': return wordOk(value) && isHostKeyFingerprint(value) ? [`${fd.flag}=${value}`] : null;
    case 'port': { const t = scalarText(value); return t !== null && wordOk(t) && isSshPort(t) ? [`${fd.flag}=${t}`] : null; }
    case 'true': return value === true || value === 'true' ? [`${fd.flag}=true`] : null;
    case 'version': return wordOk(value) && isClaudeVersion(value) ? [`${fd.flag}=${value}`] : null;
    case 'pr': {
      if (!Array.isArray(value) || value.length < 1 || value.length > TESTBOX_PARITY_PRS_MAX) return null;
      const out: string[] = [];
      for (const n of value as unknown[]) {
        const t = scalarText(n);
        if (t === null || !isPrNumber(t) || out.includes(`${fd.flag}=${t}`)) return null;
        out.push(`${fd.flag}=${t}`);
      }
      return out;
    }
    case 'setting-fleet':
    case 'setting-box': {
      if (!plainObject(value)) return null;
      const keys = settingKeys(sub, fd.grammar === 'setting-fleet');
      const given = Object.keys(value);
      if (given.length < 1 || given.some((k) => !keys.includes(k))) return null;
      const out: string[] = [];
      for (const k of keys) {
        if (!Object.hasOwn(value, k)) continue;
        const v = value[k];
        if (!wordOk(v) || !fitsTestboxShape(k, v)) return null;
        out.push(`${fd.flag}=${k}=${v}`);
      }
      return out;
    }
    case 'unset-fleet':
    case 'unset-box': {
      // The settings map's policing, key for key: the sub's own keys only (no pairing key), each once; a key both set and
      // unset is refused by the builder, which sees both fields.
      if (!Array.isArray(value) || value.length < 1) return null;
      const keys = settingKeys(sub, fd.grammar === 'unset-fleet');
      const given = value as unknown[];
      if (new Set(given).size !== given.length || given.some((k) => typeof k !== 'string' || !keys.includes(k))) return null;
      return keys.filter((k) => given.includes(k)).map((k) => `${fd.flag}=${k}`);
    }
    case 'repo': {
      if (!Array.isArray(value) || value.length < 1 || value.length > TESTBOX_REPO_ROWS_MAX) return null;
      const out: string[] = [];
      for (const row of value as unknown[]) {
        if (!plainObject(row)) return null;
        let json: string;
        try { json = JSON.stringify(row); } catch { return null; }
        if (utf8Bytes(json) > TESTBOX_REPO_ROW_MAX_BYTES || !parseRepoRow(json).ok) return null;
        out.push(`${fd.flag}=${base64urlEncode(utf8Encode(json))}`);
      }
      return out;
    }
  }
}

/**
 * THE BUILDER. `sub` and `fields` are untrusted (a frame off the wire, a route's body). Answers the argv AFTER the
 * launcher (`testbox-admin <sub> [--name=value…]`) or the first refusal. The agent's template appends `--from agent`
 * itself; no caller field can. Never throws.
 */
export function buildTestboxAdminArgv(sub: unknown, fields: unknown): TestboxAdminArgvBuilt {
  if (!isTestboxAdminSub(sub)) return { ok: false, why: 'bad-sub' };
  const s = TESTBOX_ADMIN_SUBS[sub];
  if (!plainObject(fields)) return BAD;
  for (const key of Object.keys(fields)) if (!Object.hasOwn(s.fields, key)) return BAD;
  const argv: string[] = ['testbox-admin', sub];
  let anyOf: boolean | null = null;
  for (const [key, fd] of Object.entries(s.fields)) {
    if (fd.anyOf) anyOf = anyOf === true || Object.hasOwn(fields, key);
    if (!Object.hasOwn(fields, key)) {
      if (fd.required) return BAD;
      continue;
    }
    const words = fieldWords(sub, fd, fields[key]);
    if (words === null) return BAD;
    argv.push(...words);
  }
  if (anyOf === false) return BAD;
  // A key both changed and reset is no one thing to do.
  const set = fields['settings'];
  const unset = fields['unset'];
  if (plainObject(set) && Array.isArray(unset) && (unset as unknown[]).some((k) => typeof k === 'string' && Object.hasOwn(set, k))) return BAD;
  return { ok: true, argv };
}

// ---------------------------------------------------------------------------------------------------------------
// The status and the parity record.
// ---------------------------------------------------------------------------------------------------------------

export interface TestboxParityRecord {
  v: 1;
  result: 'pass' | 'fail';
  prs: { repo: string; number: number; rev: string }[];
  fixtures: { name: 'git-state' | 'socket' | 'workers'; result: 'pass' | 'fail' }[];
  release: string;
  toolsKey: string;
  fingerprint: string;
  boxFileSha256: string;
  at: number;
  /** The test files compared on both sides, summed over the record's pull request legs: the light check's sample (D-8945).
   *  The reader ships first and nothing writes it yet: a server older than this field refuses a whole status whose record
   *  carries it, and the default rollout and the console's update both move the fleet box first, so the parity tool starts
   *  writing it only in a later release, once every server reads it. A record without it reads and arms as before; the
   *  reader sets it only when the record carries it. */
  files?: number;
}

/** The most test files a parity record says it compared. */
const TESTBOX_PARITY_FILES_MAX = 100_000;

export interface TestboxActState {
  id: string;
  sub: TestboxAdminSub;
  phase: TestboxAdminPhase | null;
  phases: { name: TestboxAdminPhase; ms: number }[];
  outcome: 'running' | 'ok' | 'failed';
  code: TestboxAdminCode | null;
  startedAt: number;
  endedAt: number | null;
  /** The latest time a RUNNING long act can end, in epoch milliseconds: its start, its row of {@link TESTBOX_ADMIN_DEADLINE_S}
   *  and `unit/stop`, as the verb recorded it (what a `busy` answer names as its holder's). Absent from an ended act, from a
   *  short one and from an older verb's status; the reader sets it only when the verb sent one (D-8899). */
  deadlineAt?: number;
}

export interface TestboxAdminStatus {
  v: 1;
  connected: boolean;
  addressSet: boolean;
  login: 'root' | 'sudo' | null;
  fingerprint: string | null;
  hostKey: 'pinned' | 'changed' | 'none';
  boxFileSha256: string | null;
  act: TestboxActState | null;
  boxSettings: BoxSettingRow[] | null;
  boxSettingsAt: number | null;
  /** The release tag the box's installed marker names (the tag the installer last ran with); null when unread. Tool sync
   *  switches the installed tree without rewriting it, so a running release other than this one needs **Apply release**. */
  installedTag: string | null;
  parity: TestboxParityRecord | null;
  /** The verb's `parity_stale` mark: a run-shaping box setting changed since the record was written, whatever the box file's digest
   *  reads now (an edit and its undo return the digest to the record's and leave the mark set). Absent from a hand-built status and
   *  from an older verb's (read as false); the reader sets it only when true. */
  parityStale?: boolean;
  /** The acts that ended before `act` began, oldest first, at most six. The verb's state holds one act, and the lane writes a
   *  long act's ledger row from what it reads at its own pace, so an act that began and ended between two passes (or while the
   *  server was down) is seen here and still gets its row (spec §2.10). Absent from a hand-built status (read as none). */
  endedActs?: TestboxActState[];
}

/** What the gate compares the record with: the pin, the box file and the stale mark, as the status reports them. */
export interface TestboxParityCurrent { fingerprint: string | null; boxFileSha256: string | null; stale: boolean }

/** What {@link parityArmable} compares the record with, as a status reports it: the pin, the box file's digest and the stale mark.
 *  The one place the three consumers (the switch gate, the block's admin, the card) take it from, so none can leave the mark out. */
export function parityCurrentOf(s: Pick<TestboxAdminStatus, 'fingerprint' | 'boxFileSha256' | 'parityStale'>): TestboxParityCurrent {
  return { fingerprint: s.fingerprint, boxFileSha256: s.boxFileSha256, stale: s.parityStale === true };
}

/** Whether a parity record lets the switch arm: it passed and still matches the pin and the box file, and no run-shaping
 *  edit has marked it stale (spec §2.8). */
export function parityArmable(record: TestboxParityRecord | null, current: TestboxParityCurrent): boolean {
  if (record === null || record.result !== 'pass' || current.stale) return false;
  if (current.fingerprint === null || current.fingerprint !== record.fingerprint) return false;
  if (current.boxFileSha256 === null || current.boxFileSha256 !== record.boxFileSha256) return false;
  return true;
}

// A declared field, not a parameter property: the PWA compiles this file under `erasableSyntaxOnly`.
class Refusal {
  readonly reason: string;
  constructor(reason: string) { this.reason = reason; }
}
const refuse = (at: string, why: string): never => { throw new Refusal(`${at}: ${why}`); };

type Obj = Record<string, unknown>;

function exact(v: unknown, at: string, keys: readonly string[]): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return refuse(at, 'not an object');
  const o = v as Obj;
  for (const k of Object.keys(o)) if (!keys.includes(k)) refuse(at, `extra field ${k}`);
  for (const k of keys) if (!Object.hasOwn(o, k)) refuse(at, `missing field ${k}`);
  return o;
}
function int(v: unknown, at: string, min = 0): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min) return refuse(at, 'not a whole number');
  return v;
}
function bool(v: unknown, at: string): boolean {
  return typeof v === 'boolean' ? v : refuse(at, 'not a boolean');
}
function pick<K extends string>(map: Record<K, true>, v: unknown, at: string): K {
  return typeof v === 'string' && Object.hasOwn(map, v) ? (v as K) : refuse(at, 'not a known word');
}
function orNull<T>(v: unknown, each: (x: unknown) => T): T | null { return v === null ? null : each(v); }

const RELEASE_TAG_RE = /^v(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const ACT_ID_RE = /^[0-9a-f]{32}$/;
const REV_RE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const TOOLS_KEY_RE = /^[A-Za-z0-9._:+-]{1,128}$/;
const FIXTURES = { 'git-state': true, socket: true, workers: true } as const;
const RESULTS = { pass: true, fail: true } as const;

function parityRecord(v: unknown, at: string): TestboxParityRecord {
  // `files` was added after the first record shape (D-8945): a record without one (a full-suite run) reads as before, and the
  // field is set only when the record carries it, as an act's `deadlineAt` is.
  const o = exact(plainObject(v) && !Object.hasOwn(v, 'files') ? { ...v, files: null } : v, at,
    ['v', 'result', 'prs', 'fixtures', 'release', 'toolsKey', 'fingerprint', 'boxFileSha256', 'at', 'files']);
  const files = !Object.hasOwn(v as Obj, 'files') ? null
    : int(o['files'], `${at}.files`) <= TESTBOX_PARITY_FILES_MAX ? o['files'] as number : refuse(`${at}.files`, 'more than a record counts');
  if (o['v'] !== 1) refuse(`${at}.v`, 'not 1');
  if (!Array.isArray(o['prs']) || o['prs'].length > 4096) refuse(`${at}.prs`, 'not a list');
  if (!Array.isArray(o['fixtures']) || o['fixtures'].length > 3) refuse(`${at}.fixtures`, 'not a list of at most three');
  const rel = o['release'];
  const tk = o['toolsKey'];
  const fp = o['fingerprint'];
  const sha = o['boxFileSha256'];
  return {
    v: 1,
    result: pick(RESULTS, o['result'], `${at}.result`),
    prs: (o['prs'] as unknown[]).map((p, i) => {
      const e = exact(p, `${at}.prs[${i}]`, ['repo', 'number', 'rev']);
      if (typeof e['repo'] !== 'string' || !isTestboxName(e['repo'])) refuse(`${at}.prs[${i}].repo`, 'not a repository name');
      if (!isPrNumber(e['number'])) refuse(`${at}.prs[${i}].number`, 'not a pull request number');
      if (typeof e['rev'] !== 'string' || !REV_RE.test(e['rev'])) refuse(`${at}.prs[${i}].rev`, 'not a revision');
      return { repo: e['repo'] as string, number: e['number'] as number, rev: e['rev'] as string };
    }),
    fixtures: (o['fixtures'] as unknown[]).map((p, i) => {
      const e = exact(p, `${at}.fixtures[${i}]`, ['name', 'result']);
      return { name: pick(FIXTURES, e['name'], `${at}.fixtures[${i}].name`), result: pick(RESULTS, e['result'], `${at}.fixtures[${i}].result`) };
    }),
    release: isReleaseTag(rel) && rel.length <= 64 ? rel : refuse(`${at}.release`, 'not a release tag'),
    toolsKey: typeof tk === 'string' && TOOLS_KEY_RE.test(tk) ? tk : refuse(`${at}.toolsKey`, 'not a tools key'),
    fingerprint: isHostKeyFingerprint(fp) ? fp : refuse(`${at}.fingerprint`, 'not a host key fingerprint'),
    boxFileSha256: typeof sha === 'string' && SHA256_HEX_RE.test(sha) ? sha : refuse(`${at}.boxFileSha256`, 'not a sha256'),
    at: int(o['at'], `${at}.at`),
    ...(files === null ? {} : { files }),
  };
}

function actState(v: unknown, at: string): TestboxActState {
  // `deadlineAt` was added after the first act shape (D-8899): an act without one (an older verb, an ended
  // act) reads as it always did.
  const o = exact(plainObject(v) && !Object.hasOwn(v, 'deadlineAt') ? { ...v, deadlineAt: null } : v, at,
    ['id', 'sub', 'phase', 'phases', 'outcome', 'code', 'startedAt', 'endedAt', 'deadlineAt']);
  const deadlineAt = orNull(o['deadlineAt'], (x) => (int(x, `${at}.deadlineAt`) <= TESTBOX_ACT_TIME_MAX_MS ? x as number : refuse(`${at}.deadlineAt`, 'not a time')));
  if (typeof o['id'] !== 'string' || !ACT_ID_RE.test(o['id'])) refuse(`${at}.id`, 'not 32 lowercase hex characters');
  if (!Array.isArray(o['phases']) || o['phases'].length > 16) refuse(`${at}.phases`, 'not a short list');
  return {
    id: o['id'] as string,
    sub: pick(TESTBOX_ADMIN_SUB_MAP, o['sub'], `${at}.sub`),
    phase: orNull(o['phase'], (x) => pick(TESTBOX_ADMIN_PHASE_MAP, x, `${at}.phase`)),
    phases: (o['phases'] as unknown[]).map((p, i) => {
      const e = exact(p, `${at}.phases[${i}]`, ['name', 'ms']);
      return { name: pick(TESTBOX_ADMIN_PHASE_MAP, e['name'], `${at}.phases[${i}].name`), ms: int(e['ms'], `${at}.phases[${i}].ms`) };
    }),
    outcome: pick({ running: true, ok: true, failed: true }, o['outcome'], `${at}.outcome`),
    code: orNull(o['code'], (x) => pick(TESTBOX_ADMIN_CODE_MAP, x, `${at}.code`)),
    startedAt: int(o['startedAt'], `${at}.startedAt`),
    endedAt: orNull(o['endedAt'], (x) => int(x, `${at}.endedAt`)),
    ...(deadlineAt === null ? {} : { deadlineAt }),
  };
}

/** The classes whose value shows as set or not set only: a path, an address or a list (box-settings display classes;
 *  spec §2.7). */
const IS_SET_CLASSES: ReadonlySet<TestboxShapeClass> = new Set<TestboxShapeClass>(
  ['url', 'path', 'hostport', 'globs', 'hosts', 'envnames', 'durations'],
);
const SOURCES = { environment: true, file: true, empty: true, default: true } as const;
const REFUSAL_SENTENCES: ReadonlySet<string> = new Set<string>([...Object.values(TESTBOX_SHAPE_SENTENCE), ...BOX_SETTING_REFUSAL_WORDS]);
const UNMEASURED_WHY_RE = /^[A-Za-z][A-Za-z ,.-]{0,159}$/;

function settingRow(v: unknown, at: string): BoxSettingRow {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return refuse(at, 'not an object');
  const o = v as Obj;
  const key = o['key'];
  if (typeof key !== 'string' || !TESTBOX_BOX_KEYS.includes(key)) refuse(`${at}.key`, 'not a box setting');
  const k = key as string;
  const cls = TESTBOX_SHAPE_CLASS[k]!;
  const state = o['state'];
  if (state === 'ok') {
    if (IS_SET_CLASSES.has(cls)) {
      exact(o, at, ['key', 'state', 'from']);
    } else {
      exact(o, at, ['key', 'state', 'value', 'from']);
      if (!fitsTestboxShape(k, o['value'])) refuse(`${at}.value`, 'not its key\'s shape');
    }
    pick(SOURCES, o['from'], `${at}.from`);
    return o as unknown as BoxSettingRow;
  }
  if (state === 'refused') {
    exact(o, at, ['key', 'state', 'from', 'why']);
    pick(SOURCES, o['from'], `${at}.from`);
    if (typeof o['why'] !== 'string' || !REFUSAL_SENTENCES.has(o['why'])) refuse(`${at}.why`, 'not a closed refusal sentence');
    return o as unknown as BoxSettingRow;
  }
  if (state === 'unmeasured') {
    exact(o, at, ['key', 'state', 'why']);
    if (typeof o['why'] !== 'string' || !UNMEASURED_WHY_RE.test(o['why'])) refuse(`${at}.why`, 'not a plain sentence');
    return o as unknown as BoxSettingRow;
  }
  return refuse(`${at}.state`, 'not ok, refused or unmeasured');
}

/** The one reader of the status document `ccrc testbox-admin status` prints and the server serves. It refuses a field it
 *  does not name, so no address, path or secret can ride along; the address is `addressSet` only. */
export function readTestboxAdminStatus(json: string): Read<TestboxAdminStatus> {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, reason: 'not JSON' }; }
  try {
    // `installedTag`, `endedActs` and `parityStale` were added after the first status shape: a status without one (an older verb)
    // reads as null, as none and as not stale. An act's `deadlineAt` is the fourth such field, read in `actState`.
    const o = exact(raw && typeof raw === 'object' && !Array.isArray(raw)
      ? { ...(!Object.hasOwn(raw, 'installedTag') ? { installedTag: null } : {}), ...(!Object.hasOwn(raw, 'endedActs') ? { endedActs: [] } : {}),
          ...(!Object.hasOwn(raw, 'parityStale') ? { parityStale: false } : {}), ...(raw as Obj) } : raw, 'status', [
      'v', 'connected', 'addressSet', 'login', 'fingerprint', 'hostKey', 'boxFileSha256', 'act', 'boxSettings',
      'boxSettingsAt', 'installedTag', 'parity', 'parityStale', 'endedActs',
    ]);
    if (!Array.isArray(o['endedActs']) || o['endedActs'].length > 6) refuse('endedActs', 'not a list of at most six');
    if (o['v'] !== 1) refuse('v', 'not 1');
    const login = o['login'];
    if (login !== null && login !== 'root' && login !== 'sudo') refuse('login', 'not root, sudo or null');
    let rows: BoxSettingRow[] | null = null;
    if (o['boxSettings'] !== null) {
      if (!Array.isArray(o['boxSettings']) || o['boxSettings'].length > TESTBOX_BOX_KEYS.length) refuse('boxSettings', `not a list of at most ${TESTBOX_BOX_KEYS.length}`);
      rows = (o['boxSettings'] as unknown[]).map((r, i) => settingRow(r, `boxSettings[${i}]`));
      const seen = new Set(rows.map((r) => r.key as string));
      if (seen.size !== rows.length) refuse('boxSettings', 'a key twice');
    }
    return {
      ok: true,
      value: {
        v: 1,
        connected: bool(o['connected'], 'connected'),
        addressSet: bool(o['addressSet'], 'addressSet'),
        login: login as 'root' | 'sudo' | null,
        fingerprint: orNull(o['fingerprint'], (x) => (isHostKeyFingerprint(x) ? x : refuse('fingerprint', 'not a host key fingerprint'))),
        hostKey: pick({ pinned: true, changed: true, none: true }, o['hostKey'], 'hostKey'),
        boxFileSha256: orNull(o['boxFileSha256'], (x) => (typeof x === 'string' && SHA256_HEX_RE.test(x) ? x : refuse('boxFileSha256', 'not a sha256'))),
        act: orNull(o['act'], (x) => actState(x, 'act')),
        boxSettings: rows,
        boxSettingsAt: orNull(o['boxSettingsAt'], (x) => int(x, 'boxSettingsAt')),
        installedTag: orNull(o['installedTag'], (x) => (typeof x === 'string' && RELEASE_TAG_RE.test(x) ? x : refuse('installedTag', 'not a release tag'))),
        parity: orNull(o['parity'], (x) => parityRecord(x, 'parity')),
        ...(bool(o['parityStale'], 'parityStale') ? { parityStale: true } : {}),
        endedActs: (o['endedActs'] as unknown[]).map((x, i) => actState(x, `endedActs[${i}]`)),
      },
    };
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, reason: e.reason };
    throw e;
  }
}

/** The one reader of `~/.ccrc/testbox-parity.json`. */
export function readTestboxParityRecord(json: string): Read<TestboxParityRecord> {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { ok: false, reason: 'not JSON' }; }
  try {
    return { ok: true, value: parityRecord(raw, 'parity') };
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, reason: e.reason };
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The ledger's old and new values (D-8399, which amends the test box connect plan's TC12: a settings act's row records each
// changed setting's old and new value, still no free text).
// ---------------------------------------------------------------------------------------------------------------

/** The settings that hold or name a secret: the fleet host's service token and push key files, and the box service's token
 *  file. Their row records only whether one is set, whatever reader or class says (spec §2.10; "secret-bearing
 *  settings show presence only", #2438). */
export const TESTBOX_SECRET_BEARING_KEYS: readonly string[] = Object.freeze([
  'CCRC_TESTBOX_TOKEN_FILE', 'CCRC_TESTBOX_GIT_KEY', 'CCRC_TESTBOX_SERVICE_TOKEN_FILE',
]);
/** The longest value a row records. Every value class but a run of digits is shorter; a longer value records as set. */
export const TESTBOX_LEDGER_VALUE_MAX = 24;
/** The most changes one row carries: one act edits one side, and the box has the most keys. */
export const TESTBOX_LEDGER_CHANGES_MAX = TESTBOX_BOX_KEYS.length;

/** What a row says of a setting it cannot show by value. `set` and `not-set`: a secret-bearing setting, or a path, an
 *  address or a list (the readers' is-set display classes, so nothing path-like is ever recorded); `default`: a Reset to
 *  default took the key out of the file ccrc wrote; `unknown`: the reader had no answer (unmeasured, refused, an older
 *  verb), or the value was off its shape. */
export type TestboxLedgerPresence = 'set' | 'not-set' | 'default' | 'unknown';
export const TESTBOX_LEDGER_PRESENCE_MAP: Record<TestboxLedgerPresence, true> = { set: true, 'not-set': true, default: true, unknown: true };
/** One side of a change: a value its key's shape takes, or a presence word. */
export type TestboxLedgerValue = { readonly value: string } | { readonly presence: TestboxLedgerPresence };
/** One setting a settings act changed, as its ledger row records it. */
export interface TestboxSettingChange { readonly key: string; readonly old: TestboxLedgerValue; readonly new: TestboxLedgerValue }

const LEDGER_KEYS: ReadonlySet<string> = new Set([...TESTBOX_HOST_KEYS, ...TESTBOX_BOX_KEYS]);

/** Whether a row may record this key's value: a known test box key, not secret-bearing, of a class the readers show by value. */
export function testboxLedgerShowsValue(key: string): boolean {
  if (!LEDGER_KEYS.has(key) || TESTBOX_SECRET_BEARING_KEYS.includes(key)) return false;
  return !IS_SET_CLASSES.has(TESTBOX_SHAPE_CLASS[key]!);
}

/** A value as a row records it, read through its key's own shape (`fitsTestboxShape`): never free text. Empty or absent is
 *  `not-set`; a key that shows no value is `set`; a value off its shape is `unknown`; one past the bound is `set`. */
export function testboxLedgerValueOf(key: string, value: string | null | undefined): TestboxLedgerValue {
  if (value === null || value === undefined || value === '') return { presence: 'not-set' };
  if (!testboxLedgerShowsValue(key)) return { presence: 'set' };
  if (!fitsTestboxShape(key, value)) return { presence: 'unknown' };
  return value.length <= TESTBOX_LEDGER_VALUE_MAX ? { value } : { presence: 'set' };
}

/** A box settings reader's row as a row records it: an `ok` value through {@link testboxLedgerValueOf}, an is-set row as set or
 *  not set (a default or empty source is not set), anything else `unknown`. */
export function testboxLedgerValueOfRow(key: string, row: BoxSettingRow | undefined): TestboxLedgerValue {
  if (row === undefined || row.state !== 'ok') return { presence: 'unknown' };
  if ('value' in row && typeof row.value === 'string') return testboxLedgerValueOf(key, row.value);
  return { presence: row.from === 'default' || row.from === 'empty' ? 'not-set' : 'set' };
}

function ledgerValue(key: string, v: unknown): TestboxLedgerValue | null {
  if (!plainObject(v)) return null;
  if (Object.keys(v).length !== 1) return null;
  // Destructured, not indexed by a quoted field name: the W7 census counts the quoted presence word as the wire word.
  const { presence, value } = v as { presence?: unknown; value?: unknown };
  if (presence !== undefined) {
    return typeof presence === 'string' && Object.hasOwn(TESTBOX_LEDGER_PRESENCE_MAP, presence)
      ? { presence: presence as TestboxLedgerPresence } : null;
  }
  if (typeof value !== 'string') return null;
  const read = testboxLedgerValueOf(key, value);
  return 'value' in read && read.value === value ? read : null;
}

/** The ONE reader of a row's stored changes (the writer's check, the store's read, the console's guard): a list of 1 to
 *  {@link TESTBOX_LEDGER_CHANGES_MAX} changes, each exactly `{key, old, new}`, a test box key once, each side a presence word or a
 *  value {@link testboxLedgerValueOf} gives back unchanged. Anything else is null, whole. */
export function readTestboxLedgerChanges(raw: unknown): TestboxSettingChange[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > TESTBOX_LEDGER_CHANGES_MAX) return null;
  const out: TestboxSettingChange[] = [];
  const seen = new Set<string>();
  for (const c of raw as unknown[]) {
    if (!plainObject(c)) return null;
    const fields = Object.keys(c);
    if (fields.length !== 3 || !['key', 'old', 'new'].every((f) => Object.hasOwn(c, f))) return null;
    const key = c['key'];
    if (typeof key !== 'string' || !LEDGER_KEYS.has(key) || seen.has(key)) return null;
    const old = ledgerValue(key, c['old']);
    const now = ledgerValue(key, c['new']);
    if (old === null || now === null) return null;
    seen.add(key);
    out.push({ key, old, new: now });
  }
  return out;
}
