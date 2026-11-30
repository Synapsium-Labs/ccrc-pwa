// L4 delivery, context C12 (Kit): the review dispatch's read of the kit a session is minted with (Kit W2, Task 4; D-9193).
// It reads the `kit-launch` row and the store, and asks the deciders (`kitRoleOfRun`, `kitRouteFor`); it decides nothing. A
// row that cannot be read mints nothing (`kitRouteFor`'s `none`), and a store that cannot be read is the refusal
// `store-unreadable`, which the dispatch journals and launches past, as today.
import { KIT_LAUNCH_LANE } from '../../../shared/lane-arm.js';
import type { CoordStore } from '../coord/store.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import { kitStoreView } from './kitStore.js';
import { KIT_LANE_ROLES, kitRoleOfRun, kitRouteFor, type KitRouteDecision } from './kitRoute.js';

/** The kit a run's session is minted with. `coord` is the dispatch's own store. */
export function kitRouteForDispatch(coord: Pick<CoordStore, 'db' | 'laneArmSetting'>, run: { kind: string; project: string }): KitRouteDecision {
  const role = kitRoleOfRun(run.kind);
  if (!KIT_LANE_ROLES.includes(role)) return { kind: 'none' };
  let lane;
  try { lane = laneArmRowViewOf(KIT_LAUNCH_LANE, coord.laneArmSetting(KIT_LAUNCH_LANE)); } catch { return { kind: 'none' }; }
  if (lane.stored !== 'shadow' && lane.stored !== 'live') return { kind: 'none' };
  let read;
  try { read = kitStoreView(coord.db); } catch { read = null; }
  if (read === null || read.kind !== 'read') return { kind: 'refused', refusal: 'store-unreadable' };
  return kitRouteFor({ role, project: run.project, lane, layers: read.value.layers, store: read.value });
}
