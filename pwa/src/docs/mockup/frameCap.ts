// The frame's character cap (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, Task LIB.7;
// design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3 "Budget"). Ring L1: constants derived from
// other constants, no I/O, no DOM, no clock. It lives apart from `policy.ts` so it can read the terms other files derive (the
// helper's, which `memoryHelper.ts` writes with `modules.ts#scriptJson`, and `modules.ts` imports `policy.ts`) without an
// import cycle: this file imports them, and none of them imports this file.
import { MOCKUP_PAGE_SRCDOC_CHARS } from './policy';

/** The most characters a built mockup page may have. `buildMockupSrcdoc` never returns more. Today it is the page and asset
 *  part, `policy.ts#MOCKUP_PAGE_SRCDOC_CHARS` (D-8662), unchanged. */
export const MOCKUP_MAX_SRCDOC_CHARS = MOCKUP_PAGE_SRCDOC_CHARS;
