// The composer the page mounts, as the shortcut sheet learns it (desktop polish wave 210, review 4385 F4).
//
// The sheet (`CommandLayer`) lists the message box's own keys, Send (Enter) and New line (Shift+Enter), and the stop key
// (Esc) as rows of its own. Enter sends and Shift+Enter adds a newline in every `Composer` under a fine pointer, the
// Overlord chat's as well as the session screen's; Escape stops a turn only where the page binds the interrupt
// (`useEscapeInterrupt`), which the page tells its composer through `escapeInterrupt`. So the mounted composer is the one
// source of both facts: it publishes them in the shared target slot (`command/targetSlot.ts`) while it is mounted, as
// `SessionFlows` publishes the session and the inspector rail its target, and the layer, mounted above the frame,
// subscribes. One slot: the detail ladder renders one route at a time, so one composer is mounted at a time, and a
// composer clears the slot on unmount only if its value is still the one published.
import { useLayoutEffect, useMemo, useRef } from 'react';
import { createTargetSlot } from '../command/targetSlot';

/** What the mounted composer tells the sheet: that it is there, and whether its page binds the Escape interrupt. */
export interface ComposerKeys {
  readonly escapeInterrupt: boolean;
}

const slot = createTargetSlot<ComposerKeys>();

/** The mounted composer's keys, or null where no composer is mounted. */
export function useComposerKeys(): ComposerKeys | null {
  return slot.useValue();
}

/** Publish this composer's keys while it is mounted. A change replaces the slot in place, with no empty moment between,
 *  and an unmount clears it only if it is still the one published. Each composer publishes a value of its own, so a
 *  clear never empties another composer's. */
export function usePublishComposerKeys(escapeInterrupt: boolean): void {
  const mine = useMemo<ComposerKeys>(() => ({ escapeInterrupt }), [escapeInterrupt]);
  const latest = useRef(mine);
  useLayoutEffect(() => {
    latest.current = mine;
    slot.publish(mine);
  }, [mine]);
  useLayoutEffect(() => () => slot.clear(latest.current), []);
}
