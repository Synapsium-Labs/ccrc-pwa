// L4 delivery, context C12 (Kit): the review dispatch's two reads for the kit a session is minted with (Kit W2, Task 4;
// D-9193). It hands `kitRouteFor` the run's role (`kitRoleOfRun`) and two lazy readers, the `kit-launch` row and the store,
// and returns that decider's answer whole: every rule (which roles take a kit, which row states mint one, what an
// unreadable store means) is `kitRouteFor`'s, and the reads happen only when it asks (review 4421 F8). A read that throws
// answers null, which `kitRouteFor` reads as "cannot be read".
import { KIT_LAUNCH_LANE } from '../../../shared/lane-arm.js';
import type { CoordStore } from '../coord/store.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import { kitStoreView } from './kitStore.js';
import { kitRoleOfRun, kitRouteFor, type KitRouteDecision } from './kitRoute.js';

/** The kit a run's session is minted with. `coord` is the dispatch's own store; `liveArm` is the fleet box's `kit-live-v1`, read by
 *  the dispatch and handed to the decider as it is. */
export function kitRouteForDispatch(coord: Pick<CoordStore, 'db' | 'laneArmSetting'>, run: { kind: string; project: string }, liveArm: boolean): KitRouteDecision {
  return kitRouteFor({
    role: kitRoleOfRun(run.kind), project: run.project, liveArm,
    readLane: () => { try { return laneArmRowViewOf(KIT_LAUNCH_LANE, coord.laneArmSetting(KIT_LAUNCH_LANE)); } catch { return null; } },
    readStore: () => {
      let read;
      try { read = kitStoreView(coord.db); } catch { return null; }
      return read.kind === 'read' ? { layers: read.value.layers, store: read.value } : null;
    },
  });
}
