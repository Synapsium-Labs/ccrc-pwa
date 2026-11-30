// The one element observer (session overview card, plan wave B, task B1; moved out of `screens/runColumn.ts`): the width of
// the element a ref points at, handed to a reader that names it. L4. The runs board names its own column by it
// (`useMeasuredColumn`) and the session screen its pane (the overview card's placement), so a layout DECIDED from an
// element's width has one observer, not one per screen. The session screen's two other observers publish a height as a
// CSS variable (`--composer-h`, `--session-head-h`) and decide nothing, so they stand apart.
import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/** What `read` makes of the element's width, read once at mount (`clientWidth`) and again on every resize through one
 *  `ResizeObserver`; null until the element is first measured (no element yet). Without a `ResizeObserver` the mount read
 *  is the only one. `read` is called on each measure, so it must be pure; its identity is not a dependency. */
export function useMeasured<T>(ref: RefObject<HTMLElement | null>, read: (width: number) => T): T | null {
  const [value, setValue] = useState<T | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    setValue(read(el.clientWidth));
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[entries.length - 1]?.contentRect.width ?? el.clientWidth;
      setValue(read(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
    // `read` is a namer, not an input: a new closure each render must not re-observe.
  }, [ref]);
  return value;
}
