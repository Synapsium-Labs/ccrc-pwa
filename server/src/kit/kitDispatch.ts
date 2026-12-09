// L4 delivery, context C12 (Kit): the reads for the kit a session is minted with (Kit W2, Task 4; D-9193; Kit W3: every role).
// It hands `kitRouteFor` the session's role, the fleet box's two cap facts and two lazy readers, the role's row and the store,
// and returns that decider's answer whole: every rule (which roles take a kit, which row states mint one, what an unreadable
// store means) is `kitRouteFor`'s, and the reads happen only when it asks (review 4421 F8). A read that throws answers null,
// which `kitRouteFor` reads as "cannot be read". `routeWithKit` is the creates' one act on that answer: it asks
// `kitRouteFieldOf` whether the field rides, adds it, and logs an omission, so no create spells the rule again.
import type { RouteFields } from '../../../shared/api.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import { KIT_LIVE_CAP, KIT_ROLES_CAP, KIT_ROUTE_CAP, ROUTE_ARGV_CAP, capSupported } from '../ccdargv.js';
import type { FleetState } from '../fleetstate.js';
import type { CoordStore } from '../coord/store.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import { kitStoreView } from './kitStore.js';
import { kitRoleOfRun, kitRouteFieldOf, kitRouteFor, type KitMintCaps, type KitRouteDecision } from './kitRoute.js';

type KitCoord = Pick<CoordStore, 'db' | 'laneArmSetting'>;

/** The kit a session of `role` in `project` is minted with. */
export function kitRouteForSession(coord: KitCoord, s: { role: FleetRole; project: string }, caps: KitMintCaps): KitRouteDecision {
  return kitRouteFor({
    role: s.role, project: s.project, liveArm: caps.liveArm, rolesArm: caps.rolesArm,
    readLane: (lane) => { try { return laneArmRowViewOf(lane, coord.laneArmSetting(lane)); } catch { return null; } },
    readStore: () => {
      let read;
      try { read = kitStoreView(coord.db); } catch { return null; }
      return read.kind === 'read' ? { layers: read.value.layers, store: read.value } : null;
    },
  });
}

/** The kit a run's session is minted with: a review run's is a reviewer, any other run's a worker. */
export function kitRouteForDispatch(coord: KitCoord, run: { kind: string; project: string }, caps: KitMintCaps): KitRouteDecision {
  return kitRouteForSession(coord, { role: kitRoleOfRun(run.kind), project: run.project }, caps);
}

/** A create's route with the decided kit added, as `kitRouteFieldOf` rules (a create the server makes knows its role: the
 *  console's creates are `plain`, the designation's `overlord`). No store (`coord` absent) mints nothing. An omission is one
 *  server log line, never a refusal of the create. `route` is returned as it came when no kit rides. */
export function routeWithKit(coord: KitCoord | undefined, fleet: Pick<FleetState, 'ccdVerbs'> | undefined, role: FleetRole, project: string,
  route: RouteFields | null): RouteFields | null {
  if (coord === undefined) return route;
  const d = kitRouteForSession(coord, { role, project }, { liveArm: capSupported(fleet, KIT_LIVE_CAP), rolesArm: capSupported(fleet, KIT_ROLES_CAP) });
  const f = kitRouteFieldOf(d, { kitRoute: capSupported(fleet, KIT_ROUTE_CAP), routeArgv: capSupported(fleet, ROUTE_ARGV_CAP) });
  // The dispatch's run event's word, `kit-omitted:<word>`, so a create with no run (the console's, the Overlord's) logs the same one (review 4574 F10).
  if (f.omitted !== null) console.warn(`ccrc-server: kit-omitted:${f.omitted} (a ${role} session in ${project} minted without a kit)`);
  return f.kit === null ? route : { ...(route ?? {}), kit: f.kit };
}
