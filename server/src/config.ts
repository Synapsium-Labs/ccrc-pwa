import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultCoordDbPath } from './coord/db.js';
import { defaultOperatorModelDbPath } from './operatorModel/db.js';
import { defaultSessionsPath } from './auth/paths.js';
import { defaultPasskeysPath } from './auth/credentials.js';
import { parseRoster, RosterError, type Roster } from '../../shared/roster.js';
import { isNodeRole } from '../../shared/node-role.js';
import { isReleaseSourceName } from '../../shared/release-notes.js';
import { SPAWN_STALL_MS, type NodeRole } from '../../shared/api.js';
import { DISPATCH_ABANDON_DEFAULT_MS } from '../../shared/dispatch-abandon.js';
import { backupStaleHoursOf } from '../../shared/backup.js';
import { privateTrackerKeysOf } from './linking/publicTextClasses.js';
import type { FingerprintAnswer } from './accounts/mask.js';
import { matchesShape, SHAPE_MASK } from './accounts/shapes.js';
import { artifactConfig, MASKED_VALUE, quotedForLog, type ArtifactConfig } from './artifacts/policy.js';
import { DEPS_SHED_AFTER_HOURS_DEFAULT, DEPS_SHED_PER_PASS_DEFAULT } from './depsShed.js';
import {
  WAKE_GATE_DEFAULT, WAKE_HEADROOM_MIN_GIB_DEFAULT, WAKE_HEADROOM_MIN_GIB_MAX, WAKE_PRESSURE_GATES, type WakeGateConfig, type WakePressureGate,
} from './coord/wakeBudget.js';

export type FleetMode = 'local' | 'remote';

/**
 * Where `CcrcConfig.role` came from (D-3174). The server had no
 * role before the update control plane (design 2026-09-20 §6, §9); the box's
 * recorded one is `CCRC_ROLE` in `~/.ccrc/ccrc.env`, written by `ccrc install`'s
 * first write of that file and handed to this process by `ccrc.service`'s
 * EnvironmentFile. THREE words, never two: `derived-absent` (nothing recorded
 * — every box `deploy.sh` seeded, D-3106) and `derived-invalid` (a token
 * outside `NodeRole`) have different remedies, so one never stands for the other.
 */
export type RoleSource = 'recorded' | 'derived-absent' | 'derived-invalid';

/** The GitHub owner/repo the catalogue poller lists (design 2026-09-20 §7).
 *  `alsoRepo` (overlord wave 308, the rename made safe) is the repository's
 *  other name under the same owner, present only when the tree spells one
 *  that differs from `repo`: after a rename the old name answers the API with
 *  a 301, which the poller never follows, so it asks this name instead. */
export interface ReleaseSource { owner: string; repo: string; alsoRepo?: string }

/**
 * The release source as READ (D-3175), failure included. No TS
 * root may spell the org (`single-definition.test.ts`), so the pair reaches
 * this process at runtime only: from the INSTALLED tree's `ccd/ccrc` — its two
 * release-source lines, the same pair `ccrc update` downloads from — or from
 * `CCRC_RELEASE_OWNER` + `CCRC_RELEASE_REPO` when BOTH are set. Every failure is a
 * `why`, never a throw: `loadConfig` must boot a box whose tree is elsewhere,
 * and the poller reports the failure as `no-release-source` and sends nothing.
 * `tree-absent` (ENOENT) and `tree-unreadable` (any other errno — EACCES,
 * EISDIR) are kept apart for `loadRoster`'s reason: a file that plainly exists
 * is not fixed by reinstalling. `env-malformed` (D-3196)
 * is an override the operator set and this process cannot use; it refuses
 * rather than quietly polling the tree's pair instead. The other name
 * (`alsoRepo`) comes from the tree only: the environment override names one
 * repository and carries none.
 */
export type ReleaseSourceRead =
  | { ok: true; owner: string; repo: string; alsoRepo?: string; from: 'env' | 'tree' }
  | { ok: false; why: 'tree-absent' | 'tree-unreadable' | 'tree-malformed'; path: string }
  | { ok: false; why: 'env-malformed'; path: null };

/** The releases API root (design 2026-09-20 §7) — the sibling of `ccd/ccrc`'s
 *  `CCRC_RELEASE_BASE_URL`, so a fixture server stands in for GitHub in tests. */
export const DEFAULT_RELEASE_API_URL = 'https://api.github.com';
/** The longest rejected CCRC_PORT value the boot warning quotes (X5-FU2 item 3): a port's five digits and a typo's few
 *  more; a longer value is described by its length, never quoted. */
const PORT_QUOTE_MAX = 8;
/** How much of a rejected value the other boot warnings quote. */
const REJECTED_QUOTE_MAX = 40;

/** Whether `s` has a credential's shape, by the wider of two tests on the mask's one shape list: the answer mask's shape half
 *  would alter it (`SHAPE_MASK`, escapes stripped and PEM blocks included), or its raw text, escapes kept, matches a shape
 *  (`matchesShape`). The mask leaves a token inside an escape sequence (an OSC, a CSI, an APC) as it is, and the raw test
 *  finds it there. One definition, the printer below's and the artifact tier's (`artifactConfig`'s `masks`). */
const shapeAlters = (s: string): boolean => SHAPE_MASK.maskDeep(s) !== s || matchesShape(s);

/** The one printer of a rejected value in a boot warning (wave 128, point 3). A value with a credential's shape
 *  (`shapeAlters`), judged on the whole value and on the cut that would print, is named by its key only (`MASKED_VALUE`):
 *  the mask strips an escape sequence whole, so a sequence closed past the cut hides, in the whole value, a token the cut
 *  prints in the open; a token glued to a DCS introducer (`ESC P sk-…`) hides from the raw test too, so only the cut's
 *  test withholds it (review 5703 F3, pinned in config.test.ts).
 *  Any other is quoted by `quotedForLog` (C0, DEL, C1 and direction marks escaped), cut at `max` characters; with
 *  `lengthWhenLong` a value over `max` is described by its length instead (the port: a credential no shape knows would
 *  otherwise print whole). */
function shownRejected(raw: string, max: number = REJECTED_QUOTE_MAX, lengthWhenLong = false): string {
  if (shapeAlters(raw) || shapeAlters(raw.slice(0, max))) return MASKED_VALUE;
  if (raw.length <= max) return quotedForLog(raw);
  return lengthWhenLong ? `(a value of ${raw.length} characters, not shown)` : quotedForLog(raw.slice(0, max));
}
/** How long an update may run before the server calls it failed (§10). Stored
 *  from W2; nothing reads it until W4's dispatcher. */
export const DEFAULT_UPDATE_DEADLINE_MS = 15 * 60_000;

/** `CCRC_DISPATCH_ABANDON_MS` read (D-7319): unset or empty is the default, silently; a value below `SPAWN_STALL_MS` or
 *  not a safe integer is the default too, said once, because a bound inside the `ws-add` ceiling could abandon a run
 *  whose dispatch is still running. */
export function dispatchAbandonMsOf(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DISPATCH_ABANDON_DEFAULT_MS;
  const n = Number(raw.trim());
  if (Number.isSafeInteger(n) && n >= SPAWN_STALL_MS) return n;
  console.warn(`ccrc-server: CCRC_DISPATCH_ABANDON_MS=${shownRejected(raw)} is not a whole number of `
    + `milliseconds at or above ${SPAWN_STALL_MS}; using ${DISPATCH_ABANDON_DEFAULT_MS}`);
  return DISPATCH_ABANDON_DEFAULT_MS;
}

// One owner or repo name is `isReleaseSourceName` (`shared/release-notes.ts`): GitHub's own
// character set, at most 100, never only dots (D-3196). It moved to L0 so the PWA's
// pull-request links ask the same question of the pair this server sends (D-5549).

/** D-8382: the degraded-mode reboot's target, or `null` when either key is unset or empty. The reboot route acts on the
 *  pair; `GET /api/fleet/health` reports only whether there is one (`rebootConfigured`), so the token and the id never
 *  leave the server. One function for both, so the button's state and the route's 501 cannot disagree. */
export function fleetRebootTarget(c: Pick<CcrcConfig, 'hetznerToken' | 'fleetServerId'>): { token: string; serverId: string } | null {
  return c.hetznerToken && c.fleetServerId ? { token: c.hetznerToken, serverId: c.fleetServerId } : null;
}

/**
 * This box's role: the recorded `CCRC_ROLE` when it is a `NodeRole`, else
 * DERIVED from the fleet mode — `remote` is the server box of a two-box
 * fleet, `local` is the single box that is both. A bare `CCRC_ROLE=` line is
 * absent (the house `||` rule); any other non-member is invalid, and says so.
 */
export function deriveRole(env: NodeJS.ProcessEnv, fleetMode: FleetMode): { role: NodeRole; roleSource: RoleSource } {
  const raw = env.CCRC_ROLE;
  if (isNodeRole(raw)) return { role: raw, roleSource: 'recorded' };
  const role: NodeRole = fleetMode === 'remote' ? 'server' : 'both';
  return { role, roleSource: raw === undefined || raw === '' ? 'derived-absent' : 'derived-invalid' };
}

/**
 * `roleSource`'s reader (D-3174): the one boot line that says a role
 * was DERIVED, and why. `NodeWire` carries the role and never where it came
 * from, so without this line a `deploy.sh` box that never recorded one (D-3106)
 * reads exactly like a box that did. `null` for a recorded role, which is not
 * news. `index.ts` warns it once; the words are pinned here, not by a boot.
 */
export function derivedRoleNote(c: Pick<CcrcConfig, 'role' | 'roleSource' | 'fleetMode'>): string | null {
  if (c.roleSource === 'recorded') return null;
  const why = c.roleSource === 'derived-absent' ? 'absent' : 'invalid';
  return `ccrc-server: CCRC_ROLE is ${why} in the environment — this box's role reads ${c.role} ` +
    `(derived from CCRC_FLEET=${c.fleetMode})`;
}

/**
 * The pair from a `ccd/ccrc` text: `CCRC_RELEASE_OWNER="…"` and
 * `CCRC_RELEASE_REPO="…"` at the START of a line, each EXACTLY once (a second
 * assignment is two answers, and this parser does not pick one), each value a
 * plain name. `null` on anything else. The URL lines that READ the variables
 * (`…/$CCRC_RELEASE_OWNER/…`) never match: they do not start with the name.
 * Split on `\n` and anchored per line WITHOUT the `m` flag, so `$` is the end
 * of the line: under `m`, `$` also matches before a bare `\r`, and a CRLF line
 * would parse (measured with node, 2026-09-23).
 * Overlord wave 308: `CCRC_RELEASE_ALSO_REPO="…"`, the repository's other
 * name, is read by the same rule: absent is no other name, once and a plain
 * name is `alsoRepo` (left out when it equals `repo`), anything else is `null`.
 */
export function parseReleaseSource(ccrcText: string): ReleaseSource | null {
  const lines = ccrcText.split('\n');
  const pick = (re: RegExp): RegExpExecArray[] =>
    lines.map((l) => re.exec(l)).filter((m): m is RegExpExecArray => m !== null);
  const owners = pick(/^CCRC_RELEASE_OWNER="([^"]+)"$/);
  const repos = pick(/^CCRC_RELEASE_REPO="([^"]+)"$/);
  const alsos = pick(/^CCRC_RELEASE_ALSO_REPO="([^"]+)"$/);
  if (owners.length !== 1 || repos.length !== 1 || alsos.length > 1) return null;
  const owner = owners[0]![1]!;
  const repo = repos[0]![1]!;
  const alsoRepo = alsos[0]?.[1];
  if (!isReleaseSourceName(owner) || !isReleaseSourceName(repo)) return null;
  if (alsoRepo === undefined || alsoRepo === repo) return { owner, repo };
  return isReleaseSourceName(alsoRepo) ? { owner, repo, alsoRepo } : null;
}

/**
 * Synchronous, for `loadRoster`'s reason: `index.ts` calls `loadConfig()` at
 * module top level with no `await`. BOTH env keys set → they decide, valid or
 * refused; one set without the other is ignored (a half-written override is
 * not an override) and the tree decides.
 */
export function readReleaseSource(env: NodeJS.ProcessEnv, installedCcrcPath: string): ReleaseSourceRead {
  const envOwner = env.CCRC_RELEASE_OWNER;
  const envRepo = env.CCRC_RELEASE_REPO;
  if (envOwner && envRepo) {
    return isReleaseSourceName(envOwner) && isReleaseSourceName(envRepo)
      ? { ok: true, owner: envOwner, repo: envRepo, from: 'env' }
      : { ok: false, why: 'env-malformed', path: null };
  }
  let text: string;
  try {
    text = readFileSync(installedCcrcPath, 'utf8');
  } catch (err) {
    return {
      ok: false,
      why: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'tree-absent' : 'tree-unreadable',
      path: installedCcrcPath,
    };
  }
  const src = parseReleaseSource(text);
  return src ? { ok: true, ...src, from: 'tree' } : { ok: false, why: 'tree-malformed', path: installedCcrcPath };
}

export interface CcrcConfig {
  host: string;
  port: number;
  home: string;
  registryDir: string;
  limitsDir: string;
  clipsDir: string;
  uploadsDir: string;
  ccdBin: string;
  projectsRoot: string;
  /** The parsed, validated account roster (`shared/roster.ts`) — one entry
   *  per account this box knows about, in declaration order. `configDirFor`,
   *  below, is the one place an entry's `configDirSuffix` becomes an actual
   *  directory; nothing else should index `roster.byId` for that purpose
   *  (`single-definition.test.ts` enforces it, the same way it enforced the
   *  rule for the `wrappers` map this field replaces). */
  roster: Roster;
  /** Where `roster` was read from — `~/.ccrc/accounts.json` by default,
   *  overridable via `CCRC_ACCOUNTS` (tests point this at a fixture without
   *  needing a real `$HOME`). Kept on the config so a diagnostic can name
   *  the file it came from. */
  accountsPath: string;
  /** 'remote' drives the fleet through ccrc-agent instead of local node:fs/exec — see server/src/remote/. */
  fleetMode: FleetMode;
  /** This box's role in the update control plane (design 2026-09-20 §6, §9):
   *  the role of its own `nodes` row, and whether this process writes its own
   *  `~/.ccrc/update-intent` (`server`/`both` do). `deriveRole` decides it. */
  role: NodeRole;
  /** Where `role` came from — recorded, or derived because the record was
   *  absent or invalid (D-3174). */
  roleSource: RoleSource;
  agentUrl: string | null;
  agentToken: string | null;
  hetznerToken: string | null;
  fleetServerId: string | null;
  vapidPublic: string | null;
  vapidPrivate: string | null;
  vapidSubject: string;
  /** The coordination database, on THIS box (see coord/db.ts). Overridable so
   *  a test can point at a fixture home without exporting CCRC_HOME. */
  coordDbPath: string;
  /** The Overlord's private store, `operator-model.db`, beside `coordDbPath` on THIS box (operatorModel/db.ts).
   *  Built once, from the same home. */
  operatorModelDbPath: string;
  /** Where THIS box keeps its copy of the box token (coord/token.ts). The
   *  fleet host keeps the same value at `~/.cc-secrets/ccrc-mail.token`;
   *  neither box can read the other's, which is why there are two copies of
   *  one secret and not one copy read twice. */
  mailTokenPath: string;
  /** The deploy's build stamp (deploy.sh stamp_build). Absent = dev boot. */
  buildInfoPath: string;
  /** `<home>/.ccrc` — the directory the update control plane's node files live
   *  in (`NODE_FILES`, `shared/agent-protocol.ts`). ONLY the W2 paths route
   *  through it; the older `.ccrc` paths above keep their own spellings. In
   *  remote mode the fleet node's files are read at this same absolute path
   *  over the agent, the same-path assumption `registryDir` already makes. */
  ccrcDir: string;
  /** The draft review store's directory (`<home>/.ccrc/review-shares`): shared snapshots and their index entries. One
   *  writer, `server/src/review/store.ts`; never in a backup or the update snapshot, and never restored. */
  reviewStoreDir: string;
  /** `<home>/ccrc/ccd/ccrc` — the INSTALLED tree's `ccrc`, the tree
   *  `ccrc.service`'s ExecStart runs from; `releaseSource` is read from it. */
  installedCcrcPath: string;
  /** The catalogue's owner/repo, or why there is none (`readReleaseSource`). */
  releaseSource: ReleaseSourceRead;
  /** `CCRC_RELEASE_API_URL`, trailing slashes trimmed; `DEFAULT_RELEASE_API_URL`
   *  when unset, a bare line, or nothing but slashes. */
  releaseApiUrl: string;
  /** `CCRC_UPDATE_DEADLINE_MS` as a positive safe integer, else
   *  `DEFAULT_UPDATE_DEADLINE_MS`. Read by W4; carried from W2. */
  updateDeadlineMs: number;
  /** The deps-shed arm's thresholds (D-7278), deployment config with neutral defaults: `CCRC_DEPS_SHED_AFTER_HOURS`
   *  (24), `CCRC_DEPS_SHED_PARKED_AFTER_HOURS` (unset: a parked run never sheds) and `CCRC_DEPS_SHED_PER_PASS` (1).
   *  `depsShedConfigOf` reads them. */
  depsShed: DepsShedConfig;
  /** D-8122: the automatic wakes' memory gate, box settings with neutral defaults: `CCRC_WAKE_PRESSURE_GATE`
   *  (warn|critical|off, default warn) and `CCRC_WAKE_HEADROOM_MIN_GIB` (default `CLAUDE_HEADROOM_GATE_BYTES`, 3).
   *  `wakeGateConfigOf` reads them. */
  wakeGate: WakeGateConfig;
  /** D-7319: `CCRC_DISPATCH_ABANDON_MS`, how old a `planned` run's dispatch stamp must be, with no session bound,
   *  before the server abandons it (`coord/abandonDeadDispatch.ts`). A safe integer at or above `SPAWN_STALL_MS` (the
   *  console's own stalled threshold, itself at or above the `ws-add` ceiling), else `DISPATCH_ABANDON_DEFAULT_MS`; a
   *  value set and refused says so once at load. */
  dispatchAbandonMs: number;
  /** D-7858: `CCRC_BACKUP_STALE_HOURS`, how old the fleet box's last successful backup may be before the backup block
   *  reads `stale`. A whole number from 1 to `BACKUP_STALE_HOURS_MAX`, else `BACKUP_STALE_HOURS_DEFAULT` (36), read by
   *  `backupStaleHoursOf` (shared/backup.ts), the decider's own vocabulary. */
  backupStaleHours: number;
  /** D-8181: `CCRC_PRIVATE_TRACKER_KEYS`, this installer's private tracker keys (comma-separated), whose ticket ids the
   *  public-text check refuses in a public project's plan text. Empty by default: the keys are the installer's, never the
   *  code's. Read by `privateTrackerKeysOf`; an entry outside the key shape is left out and said once at load. */
  privateTrackerKeys: readonly string[];
  /**
   * Stage 3a's session gate — is it ARMED? `false` is the shipped default and
   * the whole deploy story: with the flag off `server/src/auth/gate.ts`'s one
   * `onRequest` hook is a passthrough and this box behaves exactly as it did
   * before the slice landed, so the mechanism can ship to a live fleet before
   * anyone decides to turn it on.
   *
   * An ENUMERATED POSITIVE TEST (`fleetMode`'s idiom, :159): only the exact
   * string `'on'` arms the gate. Every other value — `'1'`, `'true'`, `'yes'`,
   * a bare `CCRC_AUTH=` line in an EnvironmentFile, an unset variable — is OFF.
   * That polarity is deliberate and it is the SAFE one for THIS key, and only
   * for this key: an operator who meant to arm the gate and typed `'1'` finds
   * an unauthenticated box and says so out loud, where the inverse mistake
   * (anything-but-off arms it) would take a box off the air on a typo in a file
   * nobody re-reads. `cookieSecure` below is the mirror image, for the mirror
   * reason.
   */
  authEnabled: boolean;
  /**
   * `Secure` on the session cookie — ON by default, and off ONLY for the
   * explicit localhost-http dev opt-out `CCRC_COOKIE_INSECURE=on`.
   *
   * DRIVEN BY CONFIG, NEVER BY THE REQUEST. Deriving it from `req.protocol`
   * (or from `X-Forwarded-Proto`) is the shape that fails silently behind a
   * TLS-terminating proxy: `tailscale serve` and Caddy alike speak https to
   * the browser and plain http to this process, so a scheme-derived flag
   * would drop `Secure` on exactly the deployment that needs it most. This
   * is a value the operator states, not one the server guesses.
   *
   * The proxy-trust decision is settled: none (spec 3b D5). Fastify is
   * constructed without `trustProxy`, and the 2026-08-21 survey measured ZERO
   * consumers of `req.ip` / `req.protocol` / `req.hostname` / `X-Forwarded-*`
   * in this package: the rate limiter is deliberately global (its own
   * docstring names spoofable `X-Forwarded-For` as the reason), and `Secure`
   * and the Origin check are config-driven by design. Turning proxy trust on
   * would buy nothing today and would create a spoof surface for whatever
   * reads `req.ip` NEXT — a consumer that arrives armed by a setting nobody
   * re-audits. The `@fastify/rate-limit` registration in `server.ts` is constant-keyed
   * and reads no `req.ip` either: one global bucket, by design. `auth-routes.test.ts` pins the settlement: the string
   * `trustProxy` appears nowhere in `server/src` outside this docstring.
   *
   * The positive test is inverted relative to `authEnabled` — anything that is
   * not exactly `'on'` leaves the cookie `Secure` — because here the fail-safe
   * direction is the strict one: a mistyped opt-out costs a developer a
   * confusing localhost session, where a mistyped opt-IN would ship a session
   * cookie over plaintext.
   */
  cookieSecure: boolean;
  /**
   * The passphrase file `server/src/auth/secret.ts` reads. The ONE TypeScript
   * spelling of this path — `ccd/ccrc`'s `cmd_passwd` (Task 9) is the only
   * other place it appears, in bash, and it is the file's sole writer.
   */
  authSecretPath: string;
  /**
   * The flat-file session store (`server/src/auth/sessions.ts`). Built through
   * `defaultSessionsPath(home)` rather than a second inline `path.join`, for
   * `coordDbPath`'s reason one field up: the same string built twice, once
   * tested and once not, is how a rename in one place silently reads a
   * different (or brand-new, empty) file in the other.
   */
  sessionsPath: string;
  /**
   * THE WEBAUTHN RELYING-PARTY ID — the registrable domain a passkey is scoped
   * to (`server/src/auth/webauthn.ts`, Task 8).
   *
   * IT IS CONFIGURED AND NEVER DERIVED, and that is the single most dangerous
   * line in this file to "simplify". The obvious derivation — take the request's
   * `Host` and strip a label — walks straight into the PUBLIC SUFFIX LIST: this
   * fleet's own hostname is a tailnet name, `<box>.<tailnet>.ts.net`, and
   * **`ts.net` is a public suffix**, as is `duckdns.org`, the other host shape
   * this project documents. Stripping one label off `<box>.<tailnet>.ts.net`
   * gives `<tailnet>.ts.net`, which is right; stripping two gives `ts.net`, which
   * would scope the credential to EVERY tailnet on the internet, and a browser
   * would (correctly) refuse it — or, on a host shape where the suffix has one
   * label fewer, quietly widen it. There is no way to know how many labels to
   * strip without a copy of the PSL, which is a dependency this repo does not
   * take. So the operator states it.
   *
   * Default `'localhost'` — the dev value, and deliberately one that CANNOT
   * silently work in production: a credential enrolled under `localhost` is
   * recorded with `localhost` in its own row (`credentials.ts`), so a box that
   * later gets a real name refuses that credential and says WHY ("enrolled for
   * localhost — re-enrol"), rather than failing an opaque signature check.
   *
   * `||`, not `??`, for the `accountsPath` reason at :185-191.
   */
  rpId: string;
  /**
   * THE FULL ORIGIN a browser must be at — scheme, host and port, serialized
   * exactly as `clientDataJSON.origin` carries it (`https://host:port`, NO
   * trailing slash, no path).
   *
   * Two consumers, and they are why this is one value rather than two:
   *  1. every passkey assertion is checked against the origin RECORDED ON THE
   *     CREDENTIAL at enrolment (`webauthn.ts`), which is this value;
   *  2. the `/ws/*` upgrade's Origin check (`gate.ts`) — the cross-site
   *     WebSocket hijack that `SameSite=Lax` does NOT stop, because `ts.net` is
   *     a public suffix and so every node on one tailnet is SAME-SITE with
   *     every other. A page on a sibling tailnet node can open a `wss://`
   *     socket to this box with the session cookie attached; only an Origin
   *     check refuses it.
   *
   * Default `http://localhost:<port>`, built from the port resolved above so
   * the two cannot drift. Same fail-loud property as {@link rpId}.
   */
  origin: string;
  /**
   * Whether `CCRC_ORIGIN` was set (non-empty), so {@link origin} is the operator's and not its localhost default. The one owner
   * of that fact (review 4749 F13): the console sign-in's callback mode reads it through the injected config, and refuses
   * `origin-unset` when it is false, rather than read the environment a second time.
   */
  originSet: boolean;
  /**
   * The artifact tier's config (native Docs HTML artifacts X5, spec §2.3), decided ONCE here by `artifactConfig` from
   * `CCRC_ARTIFACT_ORIGIN`, `CCRC_ARTIFACT_CONTENT_ORIGIN`, `CCRC_ARTIFACT_PORT` and `CCRC_EXPOSE_MODE` beside {@link origin}
   * and {@link port}. ALL OR NOTHING: all three keys present and valid is `on`; anything else is `off` with a word, never a
   * boot error (an optional feature never refuses boot). `partial` and `invalid` log one warning line; `unset` and
   * `by-address` stay silent, since nobody asked for the tier.
   */
  artifact: ArtifactConfig;
  /**
   * The flat-file passkey credential store (`server/src/auth/credentials.ts`).
   * `defaultPasskeysPath(home)`, for `sessionsPath`'s reason one field up.
   */
  passkeysPath: string;
}

/** `configDirFor` lives in `./configDir.js` (D-5896): it is a pure join, and its readers loaded this file, and with
 *  it `coord/db.ts` and `node:sqlite`, to call it. Re-exported so every other import keeps working. */
export { configDirFor } from './configDir.js';

/**
 * Reads and validates `accountsPath` — synchronously, on purpose:
 * `server/src/index.ts` calls `loadConfig()` at module top level with no
 * `await`, so this must never become async, and `readFileSync` is what keeps
 * it that way.
 *
 * In remote fleet mode this still reads the LOCAL box's copy, unconditionally
 * — the server may run on a different machine from the accounts it manages
 * (that is the production topology). It is NOT that the two boxes hold one
 * file: `ship_roster` (`deploy/deploy.sh`) seeds `~/.ccrc/accounts.json` only
 * when the box has none and never overwrites it afterwards, so each box's copy
 * is hand-owned and the two can differ — which is precisely why
 * `rosterAgreement` (`server/src/fleetstate.ts`) compares the generated
 * projections continuously and the PWA banners `divergent`. What follows from
 * that is the opposite of an argument for an agent round-trip: THIS box's
 * roster is the one this server serves, answers `GET /api/accounts` from and
 * builds argv against, so reading it locally is reading the right file, and a
 * FleetIO indirection here would silently swap in the OTHER box's answer.
 *
 * Throws `RosterError` — never returns a partial or empty roster — when the
 * file is missing, unreadable, not valid JSON, or fails `parseRoster`'s
 * validation. MISSING and UNREADABLE are deliberately distinct outcomes,
 * same discipline as the registry ladder's "not listed" vs "listed but
 * unreadable": a `chmod 000` `accounts.json` plainly EXISTS, and reporting
 * it as absent would send an operator to `ccrc install`, which overwrites
 * nothing and fixes nothing — the actual fix is a permissions change on a
 * file that was never missing.
 */
function loadRoster(accountsPath: string): Roster {
  let raw: string;
  try {
    raw = readFileSync(accountsPath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new RosterError(
        `no account roster at ${accountsPath}.`,
        `Run \`ccrc install\` (or ship deploy/accounts.default.json to ${accountsPath}).`,
      );
    }
    // EACCES (permission bits), EISDIR (accounts.json is a directory), or
    // anything else `readFileSync` can throw for a path that DOES exist —
    // none of these are "run the installer", they are "fix what's there".
    throw new RosterError(
      `${accountsPath} exists but could not be read: ${(err as Error).message}.`,
      `Check permissions on ${accountsPath} (and that it is a regular file, not a directory) — ` +
        'it must be readable by the ccrc server process.',
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new RosterError(
      `${accountsPath} is not valid JSON: ${(err as Error).message}.`,
      `Fix the JSON syntax in ${accountsPath}, or reinstall ccrc to restore the shipped default.`,
    );
  }
  return parseRoster(json);
}

/** The deps-shed arm's thresholds, in the units the arm reads (D-7278). */
export interface DepsShedConfig {
  readonly afterMs: number;
  /** Null: unset, and a run parked at review, merge or close never sheds (A4, left unset by the operator's ruling). */
  readonly parkedAfterMs: number | null;
  readonly perPass: number;
}

/** One deps-shed key: a canonical positive whole number of at most nine digits, or null. An absent or empty value is
 *  unset and silent; any other value that is not one says so once and is unset too. */
function depsShedKey(env: NodeJS.ProcessEnv, key: string): number | null {
  const raw = env[key];
  if (raw === undefined || raw === '') return null;
  if (/^[1-9][0-9]{0,8}$/.test(raw)) return Number(raw);
  console.warn(`ccrc-server: ${key}=${shownRejected(raw)} is not a positive whole number; it reads as unset (the default).`);
  return null;
}

/** The deps-shed thresholds from the environment (D-7278). Every one is deployment config with a neutral default. */
export function depsShedConfigOf(env: NodeJS.ProcessEnv): DepsShedConfig {
  const hour = 3_600_000;
  const after = depsShedKey(env, 'CCRC_DEPS_SHED_AFTER_HOURS');
  const parked = depsShedKey(env, 'CCRC_DEPS_SHED_PARKED_AFTER_HOURS');
  const perPass = depsShedKey(env, 'CCRC_DEPS_SHED_PER_PASS');
  return {
    afterMs: (after ?? DEPS_SHED_AFTER_HOURS_DEFAULT) * hour,
    parkedAfterMs: parked === null ? null : parked * hour,
    perPass: perPass ?? DEPS_SHED_PER_PASS_DEFAULT,
  };
}

/** The wake gate's two settings from the environment (D-8122). An absent or empty value is the default and silent; any
 *  other value that is not one of the setting's own says so once and reads as the default. */
export function wakeGateConfigOf(env: NodeJS.ProcessEnv): WakeGateConfig {
  const rawGate = env['CCRC_WAKE_PRESSURE_GATE'];
  let pressure: WakePressureGate = WAKE_GATE_DEFAULT.pressure;
  if (rawGate !== undefined && rawGate !== '') {
    if ((WAKE_PRESSURE_GATES as readonly string[]).includes(rawGate)) pressure = rawGate as WakePressureGate;
    else console.warn(`ccrc-server: CCRC_WAKE_PRESSURE_GATE=${shownRejected(rawGate)} is not one of ${WAKE_PRESSURE_GATES.join('|')}; it reads as ${pressure} (the default).`);
  }
  const rawMin = env['CCRC_WAKE_HEADROOM_MIN_GIB'];
  let gib = WAKE_HEADROOM_MIN_GIB_DEFAULT;
  if (rawMin !== undefined && rawMin !== '') {
    if (/^(0|[1-9][0-9]{0,3})$/.test(rawMin) && Number(rawMin) <= WAKE_HEADROOM_MIN_GIB_MAX) gib = Number(rawMin);
    else console.warn(`ccrc-server: CCRC_WAKE_HEADROOM_MIN_GIB=${shownRejected(rawMin)} is not a whole number from 0 to ${WAKE_HEADROOM_MIN_GIB_MAX}; it reads as ${gib} (the default).`);
  }
  return { pressure, headroomMinBytes: gib * 2 ** 30 };
}

/** `CCRC_PRIVATE_TRACKER_KEYS` read for the config: the keys, and one line at load naming the entries left out. */
function privateTrackerKeysRead(raw: string | undefined): readonly string[] {
  const { keys, refused } = privateTrackerKeysOf(raw);
  if (refused.length > 0) {
    console.warn(`ccrc-server: CCRC_PRIVATE_TRACKER_KEYS leaves out ${refused.length} entr${refused.length === 1 ? 'y' : 'ies'} `
      + 'that are not a tracker key (a letter, then up to 15 letters, digits or _).');
  }
  return keys;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CcrcConfig {
  const home = env.CCRC_HOME ?? os.homedir();
  // `||`, not `??`: an EnvironmentFile's bare `CCRC_ACCOUNTS=` line — which is
  // exactly how deploy/ccrc.env.example ships this key, along with every other
  // value whose default lives HERE rather than in that file (`CCRC_AGENT_URL`,
  // `CCRC_PROJECTS_ROOT`, the VAPID trio, …) — yields an empty string, which
  // `??` treats as "set" and `||` correctly treats the same as unset. The
  // alternative silently resolves to `no account roster at .`, naming a path
  // nobody wrote.
  const accountsPath = env.CCRC_ACCOUNTS || path.join(home, '.ccrc', 'accounts.json');
  const roster = loadRoster(accountsPath);
  // Hoisted out of the literal below because `origin`'s default is built FROM
  // it: `http://localhost:7788` and `port: 7788` must be the same 7788, and a
  // second `Number(env.CCRC_PORT ?? 7788)` inside a template string is exactly
  // the "same value derived twice" shape `coordDbPath` warns about.
  //
  // VALIDATED, WHICH IS THE HOUSE `||` RULE AND MORE (D-130).
  //
  // THE BUG: `port` used to be `Number(env.CCRC_PORT ?? 7788)`, and it is the
  // one auth-adjacent key that never got the empty-string treatment
  // `accountsPath` documents at :185-191. `Number('') === 0`, so a bare
  // `CCRC_PORT=` line in an EnvironmentFile — exactly how `deploy/ccrc.env.example`
  // ships a key whose default lives here — yielded `port: 0` AND a default
  // origin of `http://localhost:0`. That origin is not obviously broken to
  // anything downstream: `new URL` parses it, and `originProblem` ACCEPTS it
  // (loopback host, http scheme, serializes to itself), so the boot warning
  // stayed SILENT while every `/ws/*` upgrade and every non-exempt write was
  // refused for an origin no browser will ever send.
  //
  // ONE MECHANISM, NOT TWO. The obvious fix is `||` plus a range check, and that
  // is what this first was — but the range check already refuses `0`, so the
  // `||` became a guard whose deletion changed nothing and could not be tested
  // (measured: mutating it back to `??` left the whole config suite green).
  // A guard that cannot be measured is a defect here, not defence in depth, so
  // there is one operator: everything that is not a plausible TCP port —
  // `undefined`, `''`, `'abc'`, `'0'`, `'-1'`, `'80.5'`, `'70000'` — falls back
  // to the default. That is a SUPERSET of the `||` rule, and `config.test.ts`
  // enumerates the cases.
  //
  // Refusing `NaN` here rather than downstream is deliberate too: `new URL(
  // 'http://localhost:NaN')` throws, which `originProblem`'s `try` would turn
  // into a merely-loud "not a URL" — but a `NaN` handed to `listen()` is not
  // something to carry that far.
  //
  // AND IT SAYS SO WHEN IT REJECTS ONE. The fallback above is strictly safer
  // than the old `Number(env.CCRC_PORT ?? 7788)`, but it is also QUIETER, and
  // that regression is worth one line: `CCRC_PORT=70000` and `CCRC_PORT=abc`
  // used to reach `listen()` and crash with `ERR_SOCKET_BAD_PORT`, which is
  // ugly and unmissable. Falling back silently would turn a loud typo into a
  // box quietly listening somewhere the operator did not ask for.
  //
  // The ABSENT and EMPTY cases stay silent on purpose — 7788 is the correct
  // answer for both, and warning about a key nobody set is noise in every
  // journal on every boot.
  const portNum = Number(env.CCRC_PORT);
  const portOk = Number.isInteger(portNum) && portNum > 0 && portNum <= 65535;
  if (!portOk && env.CCRC_PORT !== undefined && env.CCRC_PORT !== '') {
    // X5-FU2 item 3: `shownRejected`, the one printer of a rejected value. A value the answer mask's shape half would alter
    // is named by its key only, in `artifactConfig`'s phrase. Any other value is quoted only up to PORT_QUOTE_MAX
    // characters: a port is five digits, and a longer value may be a credential no shape knows (a 40-character token would
    // have been printed whole), so it is described by its length.
    const shownPort = shownRejected(env.CCRC_PORT, PORT_QUOTE_MAX, true);
    console.warn(`ccrc-server: CCRC_PORT=${shownPort} is not a ` +
      'TCP port (want an integer 1-65535); falling back to 7788. Both the listening port AND the ' +
      'default CCRC_ORIGIN come from this value.');
  }
  const port = portOk ? portNum : 7788;
  // Hoisted for the `port`/`origin` reason above: `role` is derived FROM the
  // fleet mode, and one expression read twice is how the two come to disagree.
  const fleetMode: FleetMode = env.CCRC_FLEET === 'remote' ? 'remote' : 'local';
  const { role, roleSource } = deriveRole(env, fleetMode);
  const installedCcrcPath = path.join(home, 'ccrc', 'ccd', 'ccrc');
  const releaseApiUrl = (env.CCRC_RELEASE_API_URL || '').replace(/\/+$/, '');
  const deadlineNum = Number(env.CCRC_UPDATE_DEADLINE_MS);
  const dispatchAbandonMs = dispatchAbandonMsOf(env.CCRC_DISPATCH_ABANDON_MS);
  // Hoisted for the `port`/`origin` reason above: the console origin is read by `origin` and by the artifact decision.
  const consoleOrigin = env.CCRC_ORIGIN || `http://localhost:${port}`;
  // Read beside the line above, with the same `||` sense: a bare `CCRC_ORIGIN=` line is unset (review 4749 F13).
  const consoleOriginSet = Boolean(env.CCRC_ORIGIN);
  const artifact = artifactConfig(
    {
      origin: env.CCRC_ARTIFACT_ORIGIN, content: env.CCRC_ARTIFACT_CONTENT_ORIGIN,
      port: env.CCRC_ARTIFACT_PORT, exposeMode: env.CCRC_EXPOSE_MODE,
    },
    // D-9161: the shape half of the answer mask (`SHAPE_MASK`, `accounts/shapes.ts`, its one home, which the masker reads), so
    // an origin a credential shape matches turns the tier off. An exact origin holds no escape and no PEM line, which is
    // why D-9161's decision could take the raw-text test; but the same function decides what every refusal detail withholds,
    // and a rejected value may hold an escape that splits a token, or a token inside an escape, so it takes `shapeAlters`,
    // the wider test the boot warnings' printer uses (the mask's whole shape half, or the raw-text test), losing nothing
    // the raw-text test caught.
    consoleOrigin, port, shapeAlters);
  if (artifact.state === 'off' && (artifact.why === 'partial' || artifact.why === 'invalid')) {
    console.warn(`ccrc-server: artifact tier off — ${artifact.detail}`);
  }
  return {
    // `||`, not `??`: a bare `CCRC_HOST=` EnvironmentFile line yields '', and
    // `listen({host: ''})` binds ALL interfaces — the opposite of the loopback
    // confinement 3b rests on (D-130's bug class, closed for CCRC_PORT above).
    host: env.CCRC_HOST || '127.0.0.1',
    port,
    home,
    registryDir: path.join(home, '.cc-sessions'),
    limitsDir: path.join(home, '.cc-limits'),
    clipsDir: path.join(home, '.cc-clips'),
    uploadsDir: path.join(home, '.cc-clips', 'uploads'),
    ccdBin: path.join(home, '.local', 'bin', 'ccd'),
    // Spec §2's three-way reconciliation: the agent and ccd already default an
    // unconfigured box to `$HOME/projects`; `/data/projects` was this server's
    // lone holdout, a path specific to the reference fleet's own volume
    // layout rather than a portable default. The reference fleet is
    // unaffected — both its env files set `CCRC_PROJECTS_ROOT` explicitly.
    projectsRoot: env.CCRC_PROJECTS_ROOT ?? path.join(home, 'projects'),
    roster,
    accountsPath,
    fleetMode,
    role,
    roleSource,
    agentUrl: env.CCRC_AGENT_URL ?? null,
    agentToken: env.CCRC_AGENT_TOKEN ?? null,
    hetznerToken: env.CCRC_HETZNER_TOKEN ?? null,
    fleetServerId: env.CCRC_FLEET_SERVER_ID ?? null,
    vapidPublic: env.CCRC_VAPID_PUBLIC ?? null,
    vapidPrivate: env.CCRC_VAPID_PRIVATE ?? null,
    // A VAPID contact must PARSE, not resolve (RFC 8292 wants a URI, push
    // services only log it) — and the old default named the reference server
    // box. `localhost` parses everywhere and names nobody's machine (S5).
    vapidSubject: env.CCRC_VAPID_SUBJECT ?? 'mailto:ccrc@localhost',
    // `defaultCoordDbPath`, not a second inline `path.join` — the same string
    // built twice, once tested and once not, is how a rename in one place
    // silently opens a different (or brand-new, empty) database in the other.
    coordDbPath: env.CCRC_COORD_DB ?? defaultCoordDbPath(home),
    operatorModelDbPath: defaultOperatorModelDbPath(home),
    mailTokenPath: env.CCRC_MAIL_TOKEN_PATH ?? path.join(home, '.ccrc', 'mail.token'),
    buildInfoPath: path.join(home, '.ccrc', 'build.json'),
    ccrcDir: path.join(home, '.ccrc'),
    reviewStoreDir: path.join(home, '.ccrc', 'review-shares'),
    installedCcrcPath,
    releaseSource: readReleaseSource(env, installedCcrcPath),
    // `||` in effect for both knobs: '' trims to '' and falls to the default,
    // and `Number('')` is 0, which the positive test refuses.
    releaseApiUrl: releaseApiUrl || DEFAULT_RELEASE_API_URL,
    updateDeadlineMs: Number.isSafeInteger(deadlineNum) && deadlineNum > 0 ? deadlineNum : DEFAULT_UPDATE_DEADLINE_MS,
    depsShed: depsShedConfigOf(env),
    wakeGate: wakeGateConfigOf(env),
    dispatchAbandonMs,
    backupStaleHours: backupStaleHoursOf(env.CCRC_BACKUP_STALE_HOURS),
    privateTrackerKeys: privateTrackerKeysRead(env.CCRC_PRIVATE_TRACKER_KEYS),
    // The auth keys. Task 5 added ONLY the ones the gate itself consumes (the
    // plan parks config in Task 10, but there is no gating a route on a key
    // that does not exist); Task 8 adds `rpId`/`origin`/`passkeysPath`; Task 10
    // documents all of them in `deploy/ccrc.env.example` and the runbook.
    authEnabled: env.CCRC_AUTH === 'on',
    cookieSecure: env.CCRC_COOKIE_INSECURE !== 'on',
    // `||`, not `??`, for both paths — the `accountsPath` lesson at :133-140:
    // a bare `CCRC_AUTH_SECRET_PATH=` line in an EnvironmentFile yields an
    // empty string, which `??` treats as "set" and `||` correctly treats as
    // unset. With `??` the gate would look for the secret at `''` (ENOENT) and
    // fail SHUT on a box that is configured correctly — a lockout with no red
    // anywhere and a path nobody wrote.
    authSecretPath: env.CCRC_AUTH_SECRET_PATH || path.join(home, '.ccrc', 'auth.scrypt'),
    sessionsPath: env.CCRC_SESSIONS_PATH || defaultSessionsPath(home),
    // `||` for all three, same reason: a bare `CCRC_RP_ID=` line in an
    // EnvironmentFile is an empty string, and an empty rpId is not "the
    // operator chose the empty domain" — it is an unset key. With `??` the
    // enrolment ceremony would be handed `rpId: ''`, which every browser
    // refuses with an opaque `SecurityError` and no server-side trace.
    rpId: env.CCRC_RP_ID || 'localhost',
    origin: consoleOrigin,
    originSet: consoleOriginSet,
    artifact,
    passkeysPath: env.CCRC_PASSKEYS_PATH || defaultPasskeysPath(home),
  };
}

// ── roster reload (D-5518, D-5513; accounts plan Task A12) ───────────────────────────────────────────────────────────

/** What a verb's answer carries for `reloadRoster`: the roster as the box holds it now, the node it came from, and
 *  the lane-secret fingerprints (A10's table; `null` when the answer carries none). */
export interface RosterAnswer {
  readonly roster: unknown;
  readonly fleetIdentity: string | null;
  readonly fingerprints: FingerprintAnswer | null;
}

/** A verb's stdout read as a `RosterAnswer` (`{roster, fleetIdentity, fingerprints?}`, spec §3.9), or `null` for an
 *  answer that carries no roster (the subs that answer one lane, a refusal, anything that is not JSON). The
 *  fingerprints' grammar is the masker's (`fingerprintAnswerOf`), taken as a port so this file loads nothing from an
 *  outer ring (D-6058 (7); ARCH-04 stage 2, D-6045). */
export function rosterAnswerOf(
  stdout: string, fingerprintsOf: (stdout: string) => FingerprintAnswer | null,
): RosterAnswer | null {
  let o: { roster?: unknown; fleetIdentity?: unknown } | null;
  try { o = JSON.parse(stdout) as typeof o; } catch { return null; }
  if (o === null || typeof o !== 'object' || o.roster === undefined || o.roster === null || typeof o.roster !== 'object') {
    return null;
  }
  return {
    roster: o.roster,
    fleetIdentity: typeof o.fleetIdentity === 'string' ? o.fleetIdentity : null,
    fingerprints: fingerprintsOf(stdout),
  };
}

export type RosterReload = { ok: true; changed: boolean } | { ok: false; why: 'fleet-identity' | 'roster-invalid' };

export interface RosterReloadDeps {
  /** The fleet node this server drives (`knownFleetIdentity`), or `null` when it is not known: then nothing reloads. */
  fleetIdentity: () => string | null;
  /** A10's table (`SecretMasker.offer`): absent in a test that reads the roster only. */
  fingerprints?: { offer(answer: FingerprintAnswer | null, keep: ReadonlySet<string>): void };
}

/** The lanes that may hold fingerprint rows: a lane whose entry names a secret file, and a ccrc-owned Codex lane. */
const secretLanesOf = (roster: Roster): ReadonlySet<string> =>
  new Set(roster.accounts.filter((a) => a.exec.secretsFile !== undefined || a.exec.kind === 'codex').map((a) => a.id));

/**
 * THE SERVER'S ONE WAY TO TAKE A ROSTER THE BOX ANSWERED (D-5518; spec §3.9, G6). Every mutating sub's answer feeds
 * it, and so does reconcile's `roster` sub. A roster from another fleet, or from a fleet this server cannot name, is
 * refused and nothing changes; so is one `parseRoster` refuses. A good one swaps `cfg.roster` (the fleet-health
 * agreement follows it: `server.ts` derives its own fingerprint from `cfg.roster` on every read) and, in remote mode,
 * rewrites the controller's mirror 0644 atomically: a temp file renamed over it, so a reader mid-write sees the old
 * file or the new one. In local mode the file is the box's own, written by the verb, and the server never writes it.
 * Then A10's table: the answer's fingerprints are ingested with the current box-token generation, and every row of a
 * lane the roster no longer holds a secret for is deleted (D-5513). Never throws.
 */
export function reloadRoster(cfg: CcrcConfig, answer: RosterAnswer, deps: RosterReloadDeps): RosterReload {
  const ours = deps.fleetIdentity();
  if (ours === null || answer.fleetIdentity === null || answer.fleetIdentity !== ours) return { ok: false, why: 'fleet-identity' };
  let roster: Roster;
  try { roster = parseRoster(answer.roster); } catch { return { ok: false, why: 'roster-invalid' }; }
  const changed = JSON.stringify(roster) !== JSON.stringify(cfg.roster);
  if (changed) {
    if (cfg.fleetMode === 'remote') {
      const tmp = path.join(path.dirname(cfg.accountsPath), `.${path.basename(cfg.accountsPath)}.tmp.${process.pid}`);
      try {
        writeFileSync(tmp, `${JSON.stringify(answer.roster, null, 2)}\n`, { mode: 0o644 });
        chmodSync(tmp, 0o644);
        renameSync(tmp, cfg.accountsPath);
      } catch (e) {
        rmSync(tmp, { force: true });
        console.warn(`[roster] the mirror was not rewritten: ${(e as NodeJS.ErrnoException).code ?? 'error'}`);
      }
    }
    cfg.roster = roster;
  }
  deps.fingerprints?.offer(answer.fingerprints, secretLanesOf(roster));
  return { ok: true, changed };
}
