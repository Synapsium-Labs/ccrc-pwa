// The overview card's command target (session overview card, plan wave B, task B2; the slot moved here from
// `inspectorShown.ts`, desktop polish T3e, D-6385, which wave F deleted), in the shared slot (`command/targetSlot.ts`): the command layer is
// mounted above the frame and the card inside the session screen, so the card publishes `{ placement, open, toggle }`
// while it is placed, open or folded, and the layer (`toggle-overview`, `i`) and the header's Overview button subscribe.
// One slot: one session screen, so one card, is mounted at a time.
import { useLayoutEffect, useRef } from 'react';
import type { OverviewCommandTarget } from '../command/registry';
import { createTargetSlot } from '../command/targetSlot';

/** The card's element id: what the Overview button names in `aria-controls`. */
export const OVERVIEW_ID = 'overview';

const slot = createTargetSlot<OverviewCommandTarget>();

/** The placed card's command target, or null where none is placed (`CommandLayer`'s `ctx.overview`, and the Overview
 *  button's mount condition). */
export function useOverviewCommandTarget(): OverviewCommandTarget | null {
  return slot.useValue();
}

/** Publish `next` while the calling part is mounted (null while it places no card). A change replaces the slot in place,
 *  with no empty moment between, and an unmount clears it only if it is still the one published. */
export function usePublishOverviewTarget(next: OverviewCommandTarget | null): void {
  const latest = useRef(next);
  useLayoutEffect(() => {
    latest.current = next;
    slot.publish(next);
  }, [next]);
  useLayoutEffect(() => () => slot.clear(latest.current), []);
}
