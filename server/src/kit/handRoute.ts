// L1 policy, context C12 (Kit): the kit a hand run is composed with (Kit W3 PR B; spec §8 W3, "`ccrc run` starts a hand session
// with the plain role's kit"). Pure: the project, the layers and the store arrive as arguments.
//
// A THIN CALLER OF THE OWNERS, NEVER A SECOND RULE. The kit is `decideKit`'s and the value `encodeKitRoute`'s, exactly as
// `kitRouteFor` asks them; what differs is only what a hand run is: always the `plain` role, and always composed (`live`),
// because the person asked for the kit by hand, so no Shadow lanes row and no fleet cap stand between. Nothing here names a
// row, a cap or a mode rule of its own. `kit-hand-route.test.ts` holds this answer equal to `kitRouteFor`'s, for every role
// `kitRouteFor` mints, with the row live and the arm advertised, so the two cannot drift.
import { FLEET_ROLES, type FleetRole } from '../../../shared/fleetRoles.js';
import type { KitLayer } from '../../../shared/kit.js';
import { decideKit, type KitStoreView } from './decideKit.js';
import { encodeKitRoute, type KitRouteDecision } from './kitRoute.js';

/** The role a hand run launches as (`ccrc run`): the plain role, the one a person's own session has. */
export const KIT_HAND_ROLE: FleetRole = 'plain';

export interface KitComposedInputs {
  /** The project the run starts in: its project layer's key. */
  project: string;
  layers: readonly KitLayer[];
  store: KitStoreView;
}

/** The composed (`live`) route value `role` would be minted with in `project`, through the owners; never `none`. */
export function kitComposedRouteOf(role: FleetRole, i: KitComposedInputs): KitRouteDecision {
  const layer = (scope: KitLayer['scope'], key: string): KitLayer | null => i.layers.find((l) => l.scope === scope && l.key === key) ?? null;
  const d = decideKit({ role, profile: FLEET_ROLES[role].launchProfile, roleLayer: layer('role', role),
    projectLayer: layer('project', i.project), flowPackages: [], store: i.store });
  if (d.kind === 'refused') return { kind: 'refused', refusal: d.refusal };
  const value = encodeKitRoute({ mode: 'live', role, digest: d.kit.digest, entries: d.kit.entries });
  return value === null ? { kind: 'refused', refusal: 'too-large' } : { kind: 'route', value };
}

/** The hand run's route: the plain role's composed kit in `project`. */
export function kitHandRouteOf(i: KitComposedInputs): KitRouteDecision {
  return kitComposedRouteOf(KIT_HAND_ROLE, i);
}
