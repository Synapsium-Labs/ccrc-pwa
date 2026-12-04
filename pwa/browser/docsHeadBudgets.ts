// The Docs head's pixel budgets, one copy for the browser files that assert them (native Docs reader, the phone-header and
// library 1.1 take-up plans, and the reader-mode plan's Task XR1.5, spec 2026-11-20 4.6): `docs-compact-head.browser.test.ts`
// measures the head under every state, and `reader-mode-head.browser.test.ts` measures it with Reader mode drawn. Both import
// these, so a budget changes in one place.

import type { ReaderLayout } from '../../shared/docs';

/** The one bar's title budget, per layout, the one owner of the number (D-9177): the title's top is at most this far below the page's
 *  top (the bar, the gap and the frame's own top margin). The default's 61 sits 5 px above its measured 56 (the option 2 mockup's
 *  prediction, the one bar and its gap, 48, and the frame's root trimmed to 8 px, plus 5); `review` (measured 80.5) and `guided`
 *  (measured 65.8) take the same 5 px margin over their own measure, rounded up, so a later change that pushes either title lower still
 *  reds. The console's own part (`CONSOLE_PART_MAX`, the bar, `TAP`) is unchanged in every layout: only the frame's own title block
 *  differs. */
export const ONE_BAR_TITLE_MAX_BY_LAYOUT: Readonly<Record<ReaderLayout, number>> = Object.freeze({
  default: 61, classic: 61, editorial: 61, review: 86, guided: 71,
});

/** The default layout's entry of `ONE_BAR_TITLE_MAX_BY_LAYOUT`, for the browser files that measure the default layout alone. */
export const ONE_BAR_TITLE_MAX = ONE_BAR_TITLE_MAX_BY_LAYOUT.default;

/** The console's part above the frame on a phone: the one bar and the gap under it. */
export const CONSOLE_PART_MAX = 48;

/** The floor every control on the row reaches (`--tap-min`). */
export const TAP = 44;

/** The head itself, from the top of `.docs-head` to the bottom of the truth line, under a mouse at 1280: the row (one tap),
 *  the 4 px gap and the dense line (28 px) is 76. */
export const HEAD_MAX = 80;

/** The session document drawer (native Docs reader wave 93, D-9286, D-9287): the reader frame's top, from the drawer panel's top,
 *  with Previous drawn or not. At a desk the handle (44), line one (44), the 4 px gap, line two at the dense line's 28 and the
 *  screen's gap (12) are 132; 136 keeps a 4 px margin. On a phone line two is a whole tap tall (`--docs-line-h` is the tap floor under
 *  a coarse pointer: its copy and refresh are taps), and the compact head's gap is 8: 44 + 44 + 8 + 44 + 4 is 144, and 148 keeps the
 *  same margin. Measured before wave 93: 204 at 1280 and 900 (256 with Previous), 156 at 390 (208). */
export const DRAWER_FRAME_TOP_MAX: Readonly<{ desk: number; phone: number }> = Object.freeze({ desk: 136, phone: 148 });

/** The drawer's frame top on a phone in a state with more to say (review 4866, the coordinator's ruling on F2): a CEILING for those
 *  states, not a target. Below 600 px line two wraps rather than clip when its parts do not fit, so a draft, a version page, a chip
 *  that is not fresh and an asked ref that disagrees take further lines. Measured in Chrome at 320, 360 and 390, each state read fresh
 *  but for its own fact: draft 206/188/188, version page 313/339/295, never fetched 188/188/188, failed fetch 201/188/188, an asked
 *  ref that disagrees 260/242/242. The worst, the version page at 360, is 339; 343 keeps the same 4 px margin. The plain committed
 *  state read fresh keeps `DRAWER_FRAME_TOP_MAX.phone`. */
export const DRAWER_FRAME_TOP_WORDY_MAX = 343;
