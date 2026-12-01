// L1 policy, context C12 (Kit): what a session is minted with on the kit lane, and how its pin reads beside that (Kit W2,
// Task 3; spec K8, K13; D-9193). Pure: the role and the project arrive as arguments, the `kit-launch` row's view and the store
// as readers it asks only when its rules need them (`kitRouteFor`), so the dispatch keeps no copy of those rules.
//
// ONE ROW PER ROLE (Kit W3; wave 5 minted the reviewer alone): a reviewer, a worker, a plain session and the Overlord are each
// minted with a kit through their own Shadow lanes row (`KIT_ROLE_LANES`); every role but the reviewer also waits for the fleet
// box's `kit-roles-v1` (`rolesArm`). The mode is `live` only while the role's row is live (its gate open) AND the fleet box's ccd
// advertises `kit-live-v1` (`liveArm`, read by the caller), else `shadow`: a live kit is never minted for a box that cannot launch it.
// A row that cannot be read mints nothing, so the dispatch launches as today. The kit is `decideKit`'s, whole: the role
// layer, the project layer, the built-in `ccrc`, and the policy after the union; a refused kit is the dispatch's to log.
import { FLEET_ROLES, isFleetRole, type FleetRole } from '../../../shared/fleetRoles.js';
import { KIT_ROLE_LANES, type KitLaunchRole, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import type { ReadFailure } from '../../../shared/agent-protocol.js';
import {
  KIT_CCRC_PACKAGE, KIT_LANE_WORDS, KIT_LAUNCH_WORDS, KIT_ROUTE_MAX_BYTES, KIT_ROUTE_MODES, KIT_ROUTE_NAME_RE, KIT_ROUTE_VERSION_RE,
  type KitEntry, type KitLaunchView, type KitLayer, type KitPin, type KitPinCheck, type KitPinView, type KitRefusal, type KitRouteMode,
  type KitRouteValue, type KitTornPinRoute,
} from '../../../shared/kit.js';
import { decideKit, kitDigestOf, type KitStoreView } from './decideKit.js';

const DIGEST_RE = /^[0-9a-f]{64}$/;

/** `kitPinComposeOf`'s answer: no pin or a shadow pin (no claim), or the launch view a drift row carries for a live one. */
export type KitPinCompose = { state: 'none' } | { state: 'shadow' } | KitLaunchView;
const byEntryName = (a: KitEntry, b: KitEntry): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** The route value's one encoder: `v1:<mode>:<role>:<digest>:<name>=<version>,…`, the entries in name order; null when a name or a
 *  version is outside its class, or the whole passes `KIT_ROUTE_MAX_BYTES`. The `builtin` flag is not carried: the `ccrc` entry
 *  at version `builtin` is the built-in. */
export function encodeKitRoute(v: KitRouteValue): string | null {
  const entries = [...v.entries].sort(byEntryName);
  if (entries.some((e) => !KIT_ROUTE_NAME_RE.test(e.name) || !KIT_ROUTE_VERSION_RE.test(e.version))) return null;
  const s = `v1:${v.mode}:${v.role}:${v.digest}:${entries.map((e) => `${e.name}=${e.version}`).join(',')}`;
  return s.length > KIT_ROUTE_MAX_BYTES ? null : s;
}

/** The route value's one reader: the decoded value, or null for anything not exactly the grammar (a wrong tag or mode, a role
 *  FLEET_ROLES lacks, a digest that is not 64 hex, an entry outside its classes, a duplicate or unsorted name, no
 *  `ccrc=builtin` entry, or more than `KIT_ROUTE_MAX_BYTES`). */
export function parseKitRoute(s: string): KitRouteValue | null {
  if (s.length > KIT_ROUTE_MAX_BYTES) return null;
  const parts = s.split(':');
  if (parts.length !== 5) return null;
  const [tag, mode, role, digest, list] = parts as [string, string, string, string, string];
  if (tag !== 'v1' || !(KIT_ROUTE_MODES as readonly string[]).includes(mode) || !isFleetRole(role) || !DIGEST_RE.test(digest)) return null;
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
  // Every kit holds the built-in (K12): a value without it is no decided kit.
  if (!entries.some((e) => e.builtin)) return null;
  return { mode: mode as KitRouteMode, role, digest, entries };
}

/** The pin line's one reader (ccd writes it, `_kit_spawn_compose`): `v=1 mode=<m> role=<r> digest=<64hex>
 *  entries=<name=version,…> ccrc=<version|-> at=<epoch> record=<ok|word[:name]>`, every key once in that order; null for
 *  anything else. The entries obey the route value's grammar. */
export function parseKitPinLine(line: string): KitPin | null {
  const m = /^v=1 mode=(\S+) role=(\S+) digest=(\S+) entries=(\S+) ccrc=(\S+) at=([0-9]{1,13}) record=(\S+)$/.exec(line.trim());
  if (m === null) return null;
  const [, mode, role, digest, list, ccrc, at, record] = m as unknown as [string, string, string, string, string, string, string, string];
  const route = parseKitRoute(`v1:${mode}:${role}:${digest}:${list}`);
  if (route === null) return null;
  if (ccrc !== '-' && !/^[0-9a-f]{12}$/.test(ccrc)) return null;
  const colon = record.indexOf(':');
  const word = colon < 0 ? record : record.slice(0, colon);
  const detail = colon < 0 ? null : record.slice(colon + 1);
  if (word !== 'ok' && !(KIT_LAUNCH_WORDS as readonly string[]).includes(word)) return null;
  // `package-absent` names its package; `home-instructions-dropped` may say why (`workdir-outside-home`); no other word has a detail.
  if ((word === 'package-absent') && detail === null) return null;
  if (detail !== null && word !== 'package-absent' && word !== 'home-instructions-dropped') return null;
  if (detail !== null && !KIT_ROUTE_NAME_RE.test(detail)) return null;
  return { mode: route.mode, role: route.role, digest: route.digest, entries: route.entries, ccrcVersion: ccrc === '-' ? null : ccrc,
    at: Number(at), record: word as KitPin['record'], recordDetail: detail };
}

/** The role's row, or null for a role minted with no kit (a coordinator is minted plain, K12; the auditor and replay are no
 *  kit sessions). The table is `KIT_ROLE_LANES` (L0), the one the card's rows come from. */
export function kitLaneOfRole(role: FleetRole): LaneArmLane | null {
  return Object.prototype.hasOwnProperty.call(KIT_ROLE_LANES, role) ? KIT_ROLE_LANES[role as KitLaunchRole] : null;
}

/** The role a dispatched run's session launches as, for its kit: a review run's is a reviewer, any other run's a worker (the
 *  launch profile's reading of a child, `roleOf`'s, for the one fact the dispatch holds before the session exists). */
export function kitRoleOfRun(kind: string): FleetRole {
  return kind === 'review' ? 'reviewer' : 'worker';
}

export interface KitRouteInputs {
  role: FleetRole;
  /** The project the session is minted in: its project layer's key. */
  project: string;
  /** The role's row as the server reads it, asked only for a role that has one; null when it cannot be read. */
  readLane: (lane: LaneArmLane) => Pick<LaneArmRowView, 'stored' | 'live'> | null;
  /** The store, asked only once the role and the row admit a kit: its layers and view, or null when it cannot be read. */
  readStore: () => { layers: readonly KitLayer[]; store: KitStoreView } | null;
  /** The fleet box's ccd advertises `kit-live-v1` (`KIT_LIVE_CAP`): it composes a live kit's launch. The dispatch reads the cap
   *  and hands the fact here; a box without it is minted `shadow` whatever the row says. */
  liveArm: boolean;
  /** The fleet box's ccd advertises `kit-roles-v1` (`KIT_ROLES_CAP`, Kit W3): it takes `kit` at `start`/`enable` and composes the
   *  Overlord's launch. Without it only the reviewer is minted (wave 5's lane), in either mode: an older ccd refuses `kit` on a
   *  `start` for the whole create, and would refuse an Overlord's live launch. */
  rolesArm: boolean;
}

/** The fleet box's two cap facts the decider reads (`kit-live-v1`, `kit-roles-v1`), as a caller hands them over. */
export type KitMintCaps = Pick<KitRouteInputs, 'liveArm' | 'rolesArm'>;

export type KitRouteDecision =
  | { kind: 'none' }
  | { kind: 'route'; value: string }
  | { kind: 'refused'; refusal: KitRefusal | 'too-large' };

export function kitRouteFor(i: KitRouteInputs): KitRouteDecision {
  const laneName = kitLaneOfRole(i.role);
  if (laneName === null || (i.role !== 'reviewer' && !i.rolesArm)) return { kind: 'none' };
  const lane = i.readLane(laneName);
  if (lane === null || (lane.stored !== 'shadow' && lane.stored !== 'live')) return { kind: 'none' };
  const s = i.readStore();
  if (s === null) return { kind: 'refused', refusal: 'store-unreadable' };
  const layer = (scope: KitLayer['scope'], key: string): KitLayer | null => s.layers.find((l) => l.scope === scope && l.key === key) ?? null;
  const d = decideKit({ role: i.role, profile: FLEET_ROLES[i.role].launchProfile, roleLayer: layer('role', i.role),
    projectLayer: layer('project', i.project), flowPackages: [], store: s.store });
  if (d.kind === 'refused') return { kind: 'refused', refusal: d.refusal };
  const value = encodeKitRoute({ mode: lane.live && i.liveArm ? 'live' : 'shadow', role: i.role, digest: d.kit.digest, entries: d.kit.entries });
  return value === null ? { kind: 'refused', refusal: 'too-large' } : { kind: 'route', value };
}

/** Whether a create sends the decided kit (Kit W3): the ONE rule every minting path asks. The field rides only to a box that
 *  advertises `kit-route-v1` and parses `--route` at all (an older ccd refuses an unknown field for the WHOLE create). `omitted`
 *  is the word a caller journals, never a refusal of the create: in shadow a kit changes no launch, and a missing kit launches
 *  as today. */
export function kitRouteFieldOf(d: KitRouteDecision, caps: { kitRoute: boolean; routeArgv: boolean }): { kit: string | null; omitted: string | null } {
  if (d.kind === 'none') return { kit: null, omitted: null };
  if (d.kind === 'refused') return { kit: null, omitted: d.refusal };
  return caps.kitRoute && caps.routeArgv ? { kit: d.value, omitted: null } : { kit: null, omitted: 'no-kit-route-cap' };
}

/** One session's pin facts as the registry read them this tick (`registry.ts#kitPinOf`), with the route's `kit` beside them:
 *  `route` is the field's value, `routeUnreadable` true when its read failed. */
export interface KitPinFacts {
  pin: KitPin | 'unreadable' | 'malformed';
  route: string | undefined;
  routeUnreadable: boolean;
}

/** A session's pin as the drift row carries it (the server's re-measure, K13): none, the pin with its check against the
 *  route's `kit`, or why the pin could not be read: the file's read failed, or it is not of its grammar. */
export function kitPinViewOf(pin: KitPin | 'unreadable' | 'malformed' | undefined, routeField: string | undefined, routeUnreadable: boolean): KitPinView {
  if (pin === undefined) return { state: 'none' };
  const route = routeField === '' ? undefined : routeField; // ccd reads an empty field as no route (`[[ -n "$route" ]]`)
  if (pin === 'unreadable') return { state: 'unreadable', detail: 'the pin on the fleet box could not be read', route: tornPinRouteOf(route, routeUnreadable) };
  if (pin === 'malformed') return { state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar', route: tornPinRouteOf(route, routeUnreadable) };
  const against = route === undefined ? (routeUnreadable ? 'unreadable' : 'absent') : parseKitRoute(route) ?? 'malformed';
  return { state: 'pinned', pin, check: kitPinCheckOf(pin, against) };
}

/** What ccd asks of the route for a pin it cannot read (`_kit_pin_read`): only a valid shadow route lets the session launch as today. */
function tornPinRouteOf(route: string | undefined, routeUnreadable: boolean): KitTornPinRoute {
  if (route === undefined) return routeUnreadable ? 'unmeasured' : 'other';
  return parseKitRoute(route)?.mode === 'shadow' ? 'shadow' : 'other';
}

/** One session's pin view out of a tick's pins (the drift route's port, `KitRouteDeps.kitPins`): when the pins were not
 *  measured, it says so rather than showing none; an id with no entry has no pin; else `kitPinViewOf` over its facts. */
export function kitPinViewIn(pins: ReadonlyMap<string, KitPinFacts> | null, id: string): KitPinView {
  if (pins === null) return { state: 'unreadable', detail: 'the pins of this listing were not measured' };
  const f = pins.get(id);
  return f === undefined ? { state: 'none' } : kitPinViewOf(f.pin, f.route, f.routeUnreadable);
}

/** A pin beside the route it was minted from: `digest-differs` when its entries no longer hash to its digest (it was edited),
 *  `route-differs` when the route's value is not the pin's (one of them changed after the mint, or a route was read that is not
 *  of the grammar: `malformed`, which ccd also reads as a mismatch), `route-absent` when no route stands (ccd: no mismatch, the
 *  pin decides), `route-unmeasured` when the route's `kit` could not be read, else `holds`. The digest is checked first: an
 *  edited pin is the stronger news. */
export function kitPinCheckOf(pin: KitPin, route: KitRouteValue | ReadFailure | 'malformed'): KitPinCheck {
  if (kitDigestOf(pin.entries) !== pin.digest) return 'digest-differs';
  if (route === 'absent') return 'route-absent';
  if (route === 'unreadable') return 'route-unmeasured';
  if (route === 'malformed') return 'route-differs';
  const same = route.mode === pin.mode && route.role === pin.role && route.digest === pin.digest
    && route.entries.length === pin.entries.length
    && route.entries.every((e, k) => e.name === pin.entries[k]!.name && e.version === pin.entries[k]!.version);
  return same ? 'holds' : 'route-differs';
}

/** What a session's pin makes of its launch: the one answer the drift row carries (Kit W2 fix round 1, review 4464 F2), held
 *  against ccd's own `_kit_pin_read` by `kit-pin-compose-parity.test.ts`. `none` and `shadow` claim nothing (the launch is as
 *  the profile reads); the three others are for a LIVE pin, which decides every spawn:
 *   - `refused` with ccd's word when its digest or route differs (`kit-pin-mismatch`), or the first launch recorded a word
 *     (`package-absent:<name>`), unless that record is a bare lane word (`KIT_LANE_WORDS`: a fact of the lane, re-checked at every
 *     spawn, so the pin `composes`); a pin too torn to read refuses `kit-pin-unreadable` unless a valid shadow route stands;
 *   - `unmeasured` when its route could not be read, so ccd's mismatch test cannot be run here (the word, too, depends on it);
 *   - `composes` otherwise, an absent route included (ccd: no route is no mismatch, the pin decides).
 *  Whether the packages are present on the lane's box is ccd's own check at launch and is not said here. */
export function kitPinComposeOf(view: KitPinView): KitPinCompose {
  if (view.state === 'none') return { state: 'none' };
  if (view.state === 'unreadable') {
    if (view.route === 'shadow') return { state: 'shadow' };
    if (view.route === 'other') return { state: 'refused', word: 'kit-pin-unreadable' };
    // `unmeasured`: the route's read failed. No `route` at all: the pins of the listing were not measured, or an older server
    // sent none, so no claim is made about this session (the pin line already says why).
    return view.route === 'unmeasured' ? { state: 'unmeasured' } : { state: 'none' };
  }
  if (view.pin.mode === 'shadow') return { state: 'shadow' };
  if (view.check === 'digest-differs' || view.check === 'route-differs') return { state: 'refused', word: 'kit-pin-mismatch' };
  if (view.check === 'route-unmeasured') return { state: 'unmeasured' };
  const { record, recordDetail } = view.pin;
  // A lane word (`KIT_LANE_WORDS`) is a fact of the lane the first launch sat on, not of the pin: ccd's spawn re-checks the current lane.
  // Only the bare word: a record with a detail (`home-instructions-dropped:workdir-outside-home`) is the box's and the workdir's, the
  // same on every lane, so it keeps refusing (review 4574 F6), as ccd's whole-record test reads it.
  const lane = recordDetail === null && (KIT_LANE_WORDS as readonly string[]).includes(record);
  return record === 'ok' || lane ? { state: 'composes' } : { state: 'refused', word: recordDetail === null ? record : `${record}:${recordDetail}` };
}
