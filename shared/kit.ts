// Context C12 Kit, L0 vocabulary (Kit W1, Task A1). A kit is the set of packages (plugins) ccrc composes for one session
// at launch: a role layer and a project layer, only ever added together (K2), plus the built-in `ccrc` package (K12).
// This file holds pure vocabulary (types and literals), one pure rule both sides call (`roleLayersHeldOf`) and, since Kit W2,
// one wire reader (`reviveKitPinView`, a drift row's `pin`, with its shape guards) and, since Kit W4, the entry list's one reader
// (`parseKitEntries`, which the route reader and the launch record's reader call). It imports nothing at runtime: its two
// imports are type-only (the read-failure words, declared once in `agent-protocol.ts`, and the role vocabulary,
// `FleetRole`). The PWA bundles it, and the deciders, the store, the census reader and the doors all declare their shapes
// here, once.

import type { ReadFailure } from './agent-protocol.js';
import type { FleetRole } from './fleetRoles.js';

// ─── Packages and sources ──────────────────────────────────────────────────────────────────────────────────────────

/** What a package is. One kind today: a Claude Code plugin. */
export type KitPackageKind = 'claude-code-plugin';
/** The runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom): a member added with no key here fails to compile. */
const KIT_PACKAGE_KIND_MAP: Record<KitPackageKind, true> = { 'claude-code-plugin': true };
export const KIT_PACKAGE_KINDS: readonly KitPackageKind[] = Object.keys(KIT_PACKAGE_KIND_MAP) as KitPackageKind[];

/** What a package carries, by name only: never a command, an argument, an environment or a URL. */
export interface KitPackageParts {
  skills: readonly string[];
  agents: readonly string[];
  mcpServers: readonly string[];
  hookEvents: readonly string[];
}

/** One package in the store. */
export interface KitPackage {
  name: string;
  version: string;
  /** The name of the `KitSource` it comes from. */
  source: string;
  kind: KitPackageKind;
  /** `'unmeasured'`: a sighting at the selected version had unreadable parts. It is never empty parts: unmeasured parts
   *  may conceal a hook (spec §10 fails closed, `mayCarryHook`). */
  parts: KitPackageParts | 'unmeasured';
}

/** Where a source's packages come from. */
export type KitSourceKind = 'github' | 'git' | 'url' | 'directory' | 'other';
const KIT_SOURCE_KIND_MAP: Record<KitSourceKind, true> = { github: true, git: true, url: true, directory: true, other: true };
export const KIT_SOURCE_KINDS: readonly KitSourceKind[] = Object.keys(KIT_SOURCE_KIND_MAP) as KitSourceKind[];

/** One marketplace the operator has registered. */
export interface KitSource {
  name: string;
  kind: KitSourceKind;
  location: string;
  trusted: boolean;
}

// ─── Layers and the kit ────────────────────────────────────────────────────────────────────────────────────────────

/** The two layers a kit is the union of. A deny is a policy applied after the union, never a layer (K2). */
export type KitLayerScope = 'role' | 'project';
const KIT_LAYER_SCOPE_MAP: Record<KitLayerScope, true> = { role: true, project: true };
export const KIT_LAYER_SCOPES: readonly KitLayerScope[] = Object.keys(KIT_LAYER_SCOPE_MAP) as KitLayerScope[];

/** One layer: the package NAMES a role or a project adds, sorted and unique. */
export interface KitLayer {
  scope: KitLayerScope;
  key: string;
  packages: readonly string[];
}

/** The role keys of the stored role layers, sorted: what the seed would otherwise sit beside (`applySeed` refuses
 *  `role-layers-exist` over any of them; a project layer never blocks it). The one owner of the rule: the server's preview and the
 *  console's stored-layers reading both call it. */
export function roleLayersHeldOf(layers: readonly KitLayer[]): string[] {
  return layers.filter((l) => l.scope === 'role').map((l) => l.key).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The built-in every kit holds (K12). Its definition is `ccd/lib/kit-ccrc.json`, staged per content version on the fleet box
 *  by the install spine (Kit W2); the kit names it at version `builtin`, which the pin resolves to the staged version. */
export const KIT_CCRC_PACKAGE = 'ccrc';

export interface KitEntry {
  name: string;
  version: string;
  builtin: boolean;
}

/** A composed kit: entries sorted by name, and the digest over them. */
export interface Kit {
  entries: readonly KitEntry[];
  digest: string;
}

/** Why a kit is not composed: each word has its own remedy, and none folds into another. */
export type KitRefusal = 'unknown-package' | 'untrusted-source' | 'overlord-hook' | 'role-unmeasured' | 'store-unreadable';
const KIT_REFUSAL_MAP: Record<KitRefusal, true> = {
  'unknown-package': true, 'untrusted-source': true, 'overlord-hook': true, 'role-unmeasured': true, 'store-unreadable': true,
};
export const KIT_REFUSALS: readonly KitRefusal[] = Object.keys(KIT_REFUSAL_MAP) as KitRefusal[];

export type KitDecision =
  | { kind: 'kit'; kit: Kit }
  | { kind: 'refused'; refusal: KitRefusal; packages: readonly string[] };

// ─── The census wire (Task A6 prints it; Task A7 parses it) ────────────────────────────────────────────────────────

/** How one part of a home was measured. Unmeasured is never empty: `unreadable` and `malformed` are answers. */
export type CensusPartState = 'read' | 'malformed' | ReadFailure;

/** One hook of a home: its event and the first 12 hex of the sha256 of its command string. The census never decides
 *  whether a hook is ccrc's own (`OWN_HOOK_FINGERPRINT`, `server/src/kit/driftOf.ts`, is the one comparison). */
export interface CensusHook {
  event: string;
  fingerprint: string;
}

export interface CensusPlugin {
  key: string;
  version: string;
  parts: KitPackageParts | 'unreadable';
}

export type CensusPart = 'settings' | 'settingsLocal' | 'installedPlugins' | 'marketplaces' | 'skills' | 'agents' | 'userConfig';
const CENSUS_PART_MAP: Record<CensusPart, true> = {
  settings: true, settingsLocal: true, installedPlugins: true, marketplaces: true, skills: true, agents: true, userConfig: true,
};
export const CENSUS_PARTS: readonly CensusPart[] = Object.keys(CENSUS_PART_MAP) as CensusPart[];

export interface CensusHome {
  account: string;
  state: 'read' | 'unreadable';
  detail: string | null;
  parts: Readonly<Record<CensusPart, CensusPartState>>;
  enabledPlugins: Readonly<Record<string, boolean>>;
  installedPlugins: readonly CensusPlugin[];
  marketplaces: readonly { name: string; kind: KitSourceKind; location: string }[];
  skills: readonly string[];
  /** Which of `skills` are ccrc's own (the ccrc package's, K12): the names the installed ccrc package holds (Kit W2; wave 3's
   *  staged-tree rule before it). Optional: an older ccd does not send it, and absent reads as none (the skills stay
   *  home-only, never unmeasured). */
  ccrcSkills?: readonly string[];
  agents: readonly string[];
  mcpServers: readonly string[];
  hooks: readonly CensusHook[];
  /** The remote MCP hosts this home holds a sign-in for (Kit W5): hosts only, never a token. Optional: an older ccd does not
   *  send it, and absent reads as `unmeasured` (`mcpSignInsOf`), never as "none signed in". */
  mcpSignIns?: { state: CensusPartState; hosts: readonly string[] };
}

/** One home's sign-in part as a reader sees it: the part's own state, or `unmeasured` when the home carries none (an older ccd). */
export interface McpSignInsRead {
  state: CensusPartState | 'unmeasured';
  hosts: readonly string[];
}
/** The one reader of a home's `mcpSignIns`: absent is `unmeasured` with no hosts, present is as it stands. */
export function mcpSignInsOf(home: Pick<CensusHome, 'mcpSignIns'>): McpSignInsRead {
  return home.mcpSignIns === undefined ? { state: 'unmeasured', hosts: [] } : { state: home.mcpSignIns.state, hosts: home.mcpSignIns.hosts };
}

/** The Kit page's fallback line for one remote host (Kit W5, `SignInService.homes`): of the `m` homes the census read, `n` whose
 *  part was read and names the host, and `unmeasured` whose part was not read (absent from an older ccd, unreadable, malformed
 *  or absent on disk), so an unread home is never counted as "not signed in". */
export function signInHomesOf(homes: readonly Pick<CensusHome, 'mcpSignIns'>[], host: string): { n: number; m: number; unmeasured: number } {
  let n = 0;
  let unmeasured = 0;
  for (const h of homes) {
    const part = mcpSignInsOf(h);
    if (part.state !== 'read') unmeasured++;
    else if (part.hosts.includes(host)) n++;
  }
  return { n, m: homes.length, unmeasured };
}

// ─── The console sign-in view (Kit W5; `GET /api/kit/services`) ────────────────────────────────────────────────────

/** One remote service's sign-in, as the Kit page reads it: where it stands, when it began and ends, how many tools the gateway
 *  offers for it (null when not measured) and how many it dropped, and how many homes hold their own sign-in to its host
 *  (`n` of `m` homes read, `unmeasured` not read at all; null when no home census was read). */
export interface SignInService {
  service: string;
  host: string;
  adapter: string | null;
  state: 'signed-in' | 'expired' | 'signed-out' | 'unmeasured';
  detail?: string;
  signedInAt: number | null;
  expiresAt: number | null;
  tools: number | null;
  dropped: number;
  homes: { n: number; m: number; unmeasured: number } | null;
}

/** The answer of `GET /api/kit/services`. */
export interface KitServicesAnswer {
  v: 1;
  services: SignInService[];
}

/** The ccrc package the fleet box's install spine staged (Kit W2, K7): its content version and the skills it holds, or why
 *  none is read. Unmeasured is never empty: `unreadable` is its own answer, never `absent`. */
export type CcrcPackageState =
  | { state: 'read'; version: string; skills: readonly string[] }
  | { state: 'absent' }
  | { state: 'unreadable' };

export interface CensusLine {
  v: 1;
  verb: 'kit-homes';
  ok: true;
  homes: readonly CensusHome[];
  /** Optional: a ccd from before Kit W2 sends none. */
  ccrcPackage?: CcrcPackageState;
}

/** The state of one launch's own settings file, as `ccd kit-launches --all` read it (Kit W3 PR B): a census part's words. */
export type LaunchSettingsState = CensusPartState;

/** One live kit launch as `ccd kit-launches --all` prints it (Kit W3 PR B): its id, its pinned entries, the word its launch refuses
 *  with (null when none), and its own settings file's state, hooks (event and fingerprint, as a home's), status line presence and
 *  env key count. Names and counts only: never a command, an env key or value, or a path. A part not `read` carries no hooks. */
export interface LaunchCensusEntry {
  id: string;
  entries: readonly { name: string; version: string }[];
  record: string | null;
  settings: { state: LaunchSettingsState; hooks: readonly CensusHook[]; statusLine: boolean; envKeys: number };
}
/** `ccd kit-launches --all`'s one JSON line; `server/src/kit/launchCensus.ts` is its one reader. */
export interface LaunchCensusLine {
  v: 1;
  verb: 'kit-launches';
  ok: true;
  launches: readonly LaunchCensusEntry[];
}

// ─── The route value and the pin (Kit W2, Task 3; spec K8, K13; D-9193) ───────────────────────────────────────────

/** The two modes a kit is minted in. Only `shadow` is minted while the `kit-launch` row's gate stands (Kit W2 PR A). */
export const KIT_ROUTE_MODES = ['shadow', 'live'] as const;
export type KitRouteMode = (typeof KIT_ROUTE_MODES)[number];

/** The route field `kit`'s value, decoded: the mode, the role whose layer it was decided from, the digest over the entries
 *  (`kitDigestOf`), and the entries sorted by name. */
export interface KitRouteValue {
  mode: KitRouteMode;
  role: FleetRole;
  digest: string;
  entries: readonly KitEntry[];
}

/** At most this many bytes in the route value: ccd refuses a longer one at the mint. */
export const KIT_ROUTE_MAX_BYTES = 1024;
/** A package name and a version as the route value carries them (ccd's check holds the same two classes). The grammar,
 *  `v1:<mode>:<role>:<digest>:<name>=<version>,…`, has one encoder and one reader, `server/src/kit/kitRoute.ts`, whose entry
 *  list is read by `parseKitEntries` below, the one reader of the list for the pin and the launch record alike. Neither is
 *  `.` or `..`: ccd builds a plugin directory `<store>/<name>/<version>` from them, and either would step out of it. */
export const KIT_ROUTE_NAME_RE = /^(?!\.{1,2}$)[a-z0-9._@-]{1,96}$/;
export const KIT_ROUTE_VERSION_RE = /^(?!\.{1,2}$)[A-Za-z0-9._+-]{1,64}$/;

/** A kit's entry list as the route value, the pin and a hand run's launch record all carry it, `name=version,…`: its one reader
 *  (Kit W4 fix round 1, review 4650 A2), which `server/src/kit/kitRoute.ts#parseKitRoute` and `shared/gateway.ts`'s launch-record
 *  reader both call. Each entry within its class, names strictly ascending, `ccrc=builtin` among them; null for anything else.
 *  The length bound is the caller's: the route value bounds the whole value, the launch record the list. */
export function parseKitEntries(list: string): KitEntry[] | null {
  const entries: KitEntry[] = [];
  for (const item of list.split(',')) {
    const eq = item.indexOf('=');
    const name = eq < 0 ? '' : item.slice(0, eq);
    const version = eq < 0 ? '' : item.slice(eq + 1);
    if (!KIT_ROUTE_NAME_RE.test(name) || !KIT_ROUTE_VERSION_RE.test(version)) return null;
    const prev = entries[entries.length - 1];
    if (prev !== undefined && !(prev.name < name)) return null;
    entries.push({ name, version, builtin: name === KIT_CCRC_PACKAGE && version === 'builtin' });
  }
  // Every kit holds the built-in (K12): a list without it is no decided kit.
  return entries.some((e) => e.builtin) ? entries : null;
}

/** What ccd records or journals when it cannot compose the kit: each word its own remedy (spec §4: unmeasured is never empty).
 *  Shadow journals them and launches as today; the live arm refuses the spawn on them (`kit-live-refused`), and a pin keeps the
 *  word its first launch decided (`package-absent:<name>`, `home-instructions-dropped[:<why>]` carry a detail). */
export const KIT_LAUNCH_WORDS = ['package-absent', 'ccrc-package-absent', 'lane-env-unreadable', 'route-kit-malformed', 'kit-pin-mismatch',
  'kit-pin-unreadable', 'kit-pin-missing', 'kit-vocab-unavailable', 'kit-settings-unmergeable', 'kit-flags-conflict', 'home-instructions-dropped',
  'home-instructions-unreadable', 'launch-credential-unwritten'] as const;
export type KitLaunchWord = (typeof KIT_LAUNCH_WORDS)[number];

/** The launch words that are facts of the LANE a session sits on, not of its pin (Kit W3, review 4464 A1): a live pin whose first
 *  launch recorded one is read as `ok` by ccd's `_kit_pin_read` and by `kitPinComposeOf`, and the spawn's own `_kit_live_compose`
 *  re-checks the CURRENT lane at every spawn, so a fixed lane or a swap to a readable one launches. The pin keeps the word as history.
 *  Every other word is a fact of the pin and keeps refusing. Each is in `KIT_LAUNCH_WORDS`; ccd's `KIT_LANE_WORDS=` line is held equal.
 *  Only a BARE record is a lane word: `home-instructions-dropped:workdir-outside-home` keeps refusing (review 4574 F6).
 *  `launch-credential-unwritten` (Kit W4) is a fact of the box at that moment, a credential that could not be written, so it is
 *  re-tried at the next spawn as a lane word is. */
export const KIT_LANE_WORDS = ['lane-env-unreadable', 'home-instructions-dropped', 'home-instructions-unreadable', 'kit-settings-unmergeable',
  'launch-credential-unwritten'] as const;

/** `$REG/<id>.kitpin`, as its one reader (`registry.ts#kitPinOf`) decodes ccd's line: what the session's first launch was
 *  minted with, the ccrc package version it resolved (null when none was staged), when, and what ccd recorded. */
export interface KitPin {
  mode: KitRouteMode;
  role: FleetRole;
  digest: string;
  entries: readonly KitEntry[];
  ccrcVersion: string | null;
  at: number;
  record: 'ok' | KitLaunchWord;
  /** The package a `package-absent` record names; null otherwise. */
  recordDetail: string | null;
}

/** How the server's re-measure reads a pin beside the route it was minted from (`kitPinCheckOf`). */
export type KitPinCheck = 'holds' | 'digest-differs' | 'route-differs' | 'route-absent' | 'route-unmeasured';
const KIT_PIN_CHECK_MAP: Record<KitPinCheck, true> = { holds: true, 'digest-differs': true, 'route-differs': true, 'route-absent': true, 'route-unmeasured': true };
const KIT_PIN_CHECKS: readonly KitPinCheck[] = Object.keys(KIT_PIN_CHECK_MAP) as KitPinCheck[];

/** What the route's `kit` is to a pin too torn to read, as ccd asks it (`_kit_pin_read`): `shadow` is a valid shadow route (the
 *  session launches as today), `other` is any other route or none (a live launch refuses), `unmeasured` is a route the server
 *  could not read. */
export const KIT_TORN_PIN_ROUTES = ['shadow', 'other', 'unmeasured'] as const;
export type KitTornPinRoute = (typeof KIT_TORN_PIN_ROUTES)[number];

/** A session's pin, as a drift row carries it: none, the pin and its check, or why it could not be read. `route` is optional on
 *  the wire (an older server and a listing whose pins were not measured say none, and then no launch claim is made). */
export type KitPinView =
  | { state: 'none' }
  | { state: 'pinned'; pin: KitPin; check: KitPinCheck }
  | { state: 'unreadable'; detail: string; route?: KitTornPinRoute };

/** What a session's pin makes of its launch, the one answer both sides give (`kitPinComposeOf`, `server/src/kit/kitRoute.ts`): `composes`
 *  (a live pin the launch is composed from), `refused` (ccd refuses the spawn, with its word), `unmeasured` (the server cannot
 *  tell). A drift row carries it for a live pin only; a shadow pin and none leave the launch as the profile reads. */
export const KIT_LAUNCH_STATES = ['composes', 'refused', 'unmeasured'] as const;
export type KitLaunchView = { state: 'composes' } | { state: 'unmeasured' } | { state: 'refused'; word: string };

/** The one reviver of a wire `KitLaunchView`: the view when it is exactly its shape (a `word` only on `refused`), else null. */
export function reviveKitLaunchView(v: unknown): KitLaunchView | null {
  if (!isObj(v) || !(KIT_LAUNCH_STATES as readonly unknown[]).includes(v.state)) return null;
  if (v.state === 'refused') return typeof v.word === 'string' && v.word.length > 0 ? { state: 'refused', word: v.word } : null;
  return v.word === undefined ? { state: v.state as 'composes' | 'unmeasured' } : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isEntry = (e: unknown): e is KitEntry => isObj(e) && typeof e.name === 'string' && typeof e.version === 'string' && typeof e.builtin === 'boolean';
/** The one reviver of a wire `KitPinView` (a drift row's `pin`, `GET /api/kit/drift`): the view when it is exactly one of its
 *  three shapes, else null, and the caller drops the field (display only: it gates nothing). The role is read by shape: this file
 *  imports no value, and a cached role FLEET_ROLES no longer holds only shows. */
export function reviveKitPinView(v: unknown): KitPinView | null {
  if (!isObj(v)) return null;
  if (v.state === 'none') return { state: 'none' };
  if (v.state === 'unreadable') {
    if (typeof v.detail !== 'string') return null;
    // The route word is optional and checked on its own: one this reader does not list is dropped, and the view stays readable.
    return (KIT_TORN_PIN_ROUTES as readonly unknown[]).includes(v.route) ? { state: 'unreadable', detail: v.detail, route: v.route as KitTornPinRoute }
      : { state: 'unreadable', detail: v.detail };
  }
  if (v.state !== 'pinned' || !isObj(v.pin) || !(KIT_PIN_CHECKS as readonly unknown[]).includes(v.check)) return null;
  const p = v.pin;
  const ok = (KIT_ROUTE_MODES as readonly unknown[]).includes(p.mode) && typeof p.role === 'string' && /^[a-z]{1,16}$/.test(p.role)
    && typeof p.digest === 'string' && /^[0-9a-f]{64}$/.test(p.digest) && Array.isArray(p.entries) && p.entries.every(isEntry)
    && (p.ccrcVersion === null || (typeof p.ccrcVersion === 'string' && /^[0-9a-f]{12}$/.test(p.ccrcVersion)))
    && typeof p.at === 'number' && Number.isFinite(p.at)
    && (p.record === 'ok' || (KIT_LAUNCH_WORDS as readonly unknown[]).includes(p.record))
    && (p.recordDetail === null || typeof p.recordDetail === 'string');
  if (!ok) return null;
  return { state: 'pinned', check: v.check as KitPinCheck, pin: { mode: p.mode as KitRouteMode, role: p.role as FleetRole,
    digest: p.digest as string, entries: (p.entries as KitEntry[]).map((e) => ({ name: e.name, version: e.version, builtin: e.builtin })),
    ccrcVersion: p.ccrcVersion as string | null, at: p.at as number, record: p.record as KitPin['record'], recordDetail: p.recordDetail as string | null } };
}

// ─── The drift wire (Task A4 decides it; Task A8 serves it) ────────────────────────────────────────────────────────

export type DriftUnmeasured =
  | 'role-unmeasured' | 'account-unmeasured' | 'home-unread' | 'account-not-in-census' | 'not-seeded' | `kit-refused:${KitRefusal}`;

/** What a drift row says of the fleet box's ccrc package (review 4421 F4): the census's three states, and `unmeasured` for a ccd
 *  that sent none. Anything but `read` means ccrc's own skills cannot be told apart from the home's, so the row lists none as home-only. */
export const CCRC_PACKAGE_STATES = ['read', 'absent', 'unreadable', 'unmeasured'] as const;
export type DriftCcrcPackage = (typeof CCRC_PACKAGE_STATES)[number];

export interface DriftRow {
  sessionId: string;
  /** null when the registry could not read the session's wrapper (`why: 'account-unmeasured'`): never `''`, never a guessed account. */
  account: string | null;
  project: string;
  role: string;
  state: 'same' | 'differs' | 'unmeasured';
  why: DriftUnmeasured | null;
  kit: readonly KitEntry[];
  loadsNow: readonly string[];
  missing: readonly string[];
  extra: readonly string[];
  homeOnly: { skills: readonly string[]; agents: readonly string[]; mcpServers: readonly string[]; foreignHooks: number };
  userSourceLoads: boolean;
  /** The kit ccd pinned at the session's first launch, as the server re-measured it (Kit W2). Optional: an older server sends
   *  none, which the console reads as no pin. */
  pin?: KitPinView;
  /** What a live pin makes of the session's launch (Kit W2 fix round 1, review 4464 F2; `kitPinComposeOf`). Optional: an older
   *  server sends none, and a shadow pin, no pin and a pin that was not measured carry none. */
  launch?: KitLaunchView;
  /** The ccrc package's state as the census measured it. Optional on the wire (an older server sends none, which the console's
   *  one reader, `driftRowOf`, reads as `unmeasured`); the server always sets it. */
  ccrcPackage?: DriftCcrcPackage;
  /** What a live pin's launch settings file loads beside its kit (Kit W3 PR B, the launch census): its state, or `unmeasured`
   *  when the census could not be read or does not list the session, and how many of its hooks are not ccrc's. A hook not
   *  ccrc's makes the row `differs`. Optional: only a live pin that composes carries it, and only while the fleet box's ccd
   *  advertises the census. */
  launchSettings?: { state: LaunchSettingsState | 'unmeasured'; foreignHooks: number };
}

// ─── The seed and the doors' read answers (Task B1: the console reads them, so the PWA imports no server file) ────────

/** The seed's proposal, decided from one census by `seedOf` (`server/src/kit/seedOf.ts`) and served by `GET /api/kit/seed`. */
export interface SeedPlan {
  homesRead: number;
  /** The accounts whose home the seed could not measure (unreadable, or a plugin part that did not read), sorted. */
  homesUnread: readonly string[];
  packages: readonly KitPackage[];
  sources: readonly KitSource[];
  roleLayers: readonly KitLayer[];
  /** The package names the role layers carry: enabled and installed in strictly more than half of the read homes, and whose
   *  source is trusted by the seed (a package of an untrusted source is in `leftOut` instead). */
  majority: readonly string[];
  /** The packages the majority rule would have put in a layer but whose source is untrusted (no read home lists its marketplace,
   *  or its key has no `@`), sorted by name. They stay in `packages`; no seeded layer names them, since `decideKit` would
   *  refuse every kit that did (`untrusted-source`). */
  leftOut: readonly { name: string; reason: 'untrusted-source' }[];
}

/** Preview identity: counts plus a digest of the seed's proposed store rows, not census or display metadata. */
export interface SeedExpectation { homesRead: number; homesUnread: number; digest: string }

/** `GET /api/kit`: the store, as the console reads it. The answer also lists the newest events, which the console never shows,
 *  so it neither reads nor types them. */
export interface KitStoreAnswer {
  ok: true;
  seeded: boolean;
  seededAt: number | null;
  packages: readonly KitPackage[];
  sources: readonly KitSource[];
  layers: readonly KitLayer[];
  /** The credential gateway's shadow record (Kit W4, open choice 6). Absent from a server older than the gateway, which the
   *  console reads as "no record", never as an empty one. */
  gateway?: GatewayRecordView;
  /** The passthrough services' record (Kit W5): the `kit-gateway-oauth` row's line, kept apart from `gateway` (the `kit-gateway`
   *  row's) so a flip of one row never mixes into the other's counts. Absent from a server older than Kit W5. Its outcomes are a
   *  call's (`pass`, `tool-error` when the tool answered its own error, or the refusal word) and, with an empty `tool`, a failed
   *  catalog fetch's, kept as `catalog:<word>` so it never counts as a call's outcome. */
  gatewayOAuth?: GatewayRecordView;
}

/** One verdict of the credential gateway, as its in-memory record keeps it (Kit W4): when, which launch, the service and tool the
 *  call named, the lane it was decided in, and the outcome. In live, `pass` only once the service answered ok, and otherwise the
 *  service's own refusal word; in shadow, `pass` is a call that would have gone on to the service, which shadow never asks and
 *  whose budget it never checks; elsewhere the word it was refused, or would be refused, with. Never the credential, its digest
 *  or the call's input. */
export interface GatewayRecordRow {
  at: number;
  launch: { kind: 'fleet' | 'hand'; id: string };
  service: string;
  tool: string;
  lane: 'live' | 'shadow';
  outcome: string;
}

/** The gateway's record as `GET /api/kit` answers it: each lane's count of each outcome, kept apart so a flip never mixes shadow's
 *  would-pass with live's passed (review 4650 m2), since the record began (`since`: its first call or its first read, not the
 *  server's start), and the newest verdicts of both lanes, newest first. A restart empties it. In the passthrough services'
 *  record (`gatewayOAuth`, Kit W5) an outcome starting `catalog:` is a failed catalog fetch of the tools door, not a call, and
 *  `tool-error` is a call the service answered with the tool's own error. */
export interface GatewayRecordView {
  counts: Record<'live' | 'shadow', Record<string, number>>;
  last: readonly GatewayRecordRow[];
  since: number;
  /** The passthrough services' record only (`gatewayOAuth`, review 4749 F9b, I1): per service, the word of its LAST catalog
   *  fetch when that fetch failed (the tools door's live fetch, Check again, or the fetch after a sign-in; the word alone, without
   *  the `catalog:` prefix the rows carry) and when the fetch ended (epoch ms). The sign-in composition keeps it, not the record:
   *  a later fetch that succeeds, and a sign-out, remove the service. Absent when no service's last fetch failed, and from a
   *  server older than this field: absence permits, read as "no failure known". A restart empties it. */
  catalogFailed?: Readonly<Record<string, { word: string; at: number }>>;
}

/** The record's outcome for a passthrough tool that answered with its own error (`isError: true`, Kit W5): the gateway passed the
 *  call and the service answered, but the tool did not do what was asked. A record word, never a refusal: the Kit page counts it
 *  as answered. Written by the gateway's call door, read by the Kit page's line. */
export const TOOL_ERROR_OUTCOME = 'tool-error';
/** The prefix the record puts before a failed catalog fetch's word (the tools door, in live), so the counts never mix a fetch's
 *  failure with a call's outcome: `catalog:service-refused`. The Kit page leaves these out of its call count. */
export const CATALOG_OUTCOME_PREFIX = 'catalog:';

/** `GET /api/kit/drift`: every live session against the kit it would get, and the drift's own count of homes. */
export interface KitDriftAnswer {
  ok: true;
  rows: readonly DriftRow[];
  census: { homesRead: number; homesUnread: number };
  rolesAt: number | null;
}

/** `GET /api/kit/seed`: seeded already, or the preview (which writes nothing) with the roles whose stored layers make Apply refuse. */
export type KitSeedAnswer =
  | { ok: true; seeded: true }
  | { ok: true; seeded: false; plan: SeedPlan; expect: SeedExpectation; roleLayersHeld: readonly string[] };
