// The one decider of which hierarchy item draws controls, and where (D-8184, D-9223, D-9492).
import { isLinearItemAction, type ItemView, type LinearActionVerb, type LinearItemAction } from '../../../shared/ledgers';
import type { MigrationState } from '../../../shared/plan';

/** Where an item's controls are drawn: a row of the Waiting list, or the item's own page. */
export type ControlsPlace = 'row' | 'item';
/** The hierarchy actions whose controls are light enough for a row (Hand and Keep, Check again, the shared-key item's settings link).
 *  The map's Approve and the report's Put back need the body on screen and Name needs the coordinator list, so those three are the
 *  item page's alone. */
const ROW_LINEAR_VERBS: ReadonlySet<LinearActionVerb> = new Set<LinearActionVerb>(['linear-drift', 'linear-initiatives', 'linear-team-workspace']);

/** The hierarchy action an open item carries at `place`, or `null` (Linear hierarchy, D-8184). */
export const linearOf = (item: ItemView, place: ControlsPlace = 'item', migrationState: MigrationState | null = null): LinearItemAction | null => {
  const action = item.action ?? null;
  if (!isLinearItemAction(action)) return null;
  // A report the lane settled with Done (D-9223) keeps Put back, on the item page, only while its migration reads `applied` or
  // `failed` (D-9492, P13; D-9518: the server's putBackVerdict admits both, and Done settles a failed cutover's report); an unread
  // read (`null`), a pending one and any other state draw none. A settled map, or any other settled item, has nothing left.
  if (item.state === 'done') return action.verb === 'linear-report' && place === 'item' && (migrationState === 'applied' || migrationState === 'failed') ? action : null;
  return item.state === 'open' && (place === 'item' || ROW_LINEAR_VERBS.has(action.verb)) ? action : null;
};
