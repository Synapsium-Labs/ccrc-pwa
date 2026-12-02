// Whether the right-side inspector is shown (desktop polish T3e, D-6385): one derived fact.
//
// THE RAIL IS GONE (session overview card, plan wave B unplaced it, wave F deleted it): the overview card in the session
// pane holds what the rail held, and the command target slot moved to `overviewTarget.ts` with `toggle-overview`. What is
// left here is read by the frame's `data-inspector` alone until wave F's next step retires the frame's inspector slot.
//
// THE STORED CHOICE IS RETIRED (wave F). Its key, `ccrc-inspector`, is never read and never written: a value a person
// stored under it stays in their browser and is ignored.
import { useMediaQuery } from '../lib/useMediaQuery';
import { INSPECTOR_QUERY } from './useInspectorSession';

/** THE shown fact: the skin may place an inspector at this width (`INSPECTOR_QUERY`). Whether the SET has an inspector
 *  part is the caller's own check (`ShellFrame`): a skin that places none is never "shown". */
export function useInspectorShown(): boolean {
  return useMediaQuery(INSPECTOR_QUERY);
}
