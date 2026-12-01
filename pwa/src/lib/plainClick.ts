// A plain click (the session document drawer, build wave 2, Task 2.5): moved verbatim from `docs/DocLink.tsx`, so the link seam
// (Task 2.6) and the Docs link can say the same thing. Ring L1: a pure predicate over a click's button and modifiers.
import type { MouseEvent } from 'react';

/** A primary-button click with no modifier: the one click `DocLink` handles in-app. A modifier or middle click is the
 *  browser's (a new tab onto `/docs/...`). */
export function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
