// The frame's character cap (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, Task LIB.7;
// design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3 "Budget"). Ring L1: constants derived from
// other constants, no I/O, no DOM, no clock. It lives apart from `policy.ts` so it can read the terms other files derive (the
// helper's, which `memoryHelper.ts` writes with `modules.ts#scriptJson`, and `modules.ts` imports `policy.ts`) without an
// import cycle: this file imports them, and none of them imports this file.
//
// Each term is derived from the writers the build (`load.ts#buildMockupSrcdoc`) writes with, never a second formula. The "cap
// terms" case in `pwa/test/mockup-policy.test.ts` measures the helper as WRITTEN into a page (the page built with each seedless
// opening, less the page built with none) and recomputes the meta term from the two policy builders; it reads the page part as
// `policy.ts`'s own constant. It does not measure what the build CHARGES against the cap: a charge that drifted from the written
// length is caught by the too-large and exact-fit helper cases in `pwa/test/mockup-load.test.ts`.
//
// The listed files' term and a full seed's are not here. LIB-2 added both, LIB.8 measured the heaviest page they admit over
// its 2.0 s budget, and the wave took them out again (D-9485; the figures are in
// `docs/superpowers/programs/native-docs-reader/lib2-render-budget.md`). Until a later wave measures again, a listed
// library's text and a seed count against this cap like any other use, with no room reserved for them.
import { MEMORY_HELPER_CHARS } from './memoryHelper';
import { MOCKUP_CSP, MOCKUP_PAGE_SRCDOC_CHARS, metaFor, mockupCspWithThree } from './policy';

/** The tags of the helper's own script element, which the build charges beside its text (`load.ts#buildMockupSrcdoc`'s
 *  helper charge, which reads this constant). The build exports no such length, so it is named here. The "cap terms" case reds
 *  when the helper as written into a page differs from `MEMORY_HELPER_CHARS` plus this; the build's own charge (the helper's
 *  text plus this) is held to the written length by the too-large and exact-fit helper cases in `mockup-load.test.ts`. */
export const MEMORY_HELPER_TAG_CHARS = '<script></script>'.length;

/** The helper as the build charges it: its seedless text and its own script element's tags (design §4.1: from wave M2b every
 *  scripted opening carries it, so it joins the cap on every outcome; D-9377, D-9486). */
const HELPER_TERM = MEMORY_HELPER_CHARS + MEMORY_HELPER_TAG_CHARS;

/** The policy meta at its longest: a three.js page carries `mockupCspWithThree`'s, which `MOCKUP_PAGE_SRCDOC_CHARS` does not
 *  count, so the difference is added once (review 5044's F5). */
const META_TERM = metaFor(mockupCspWithThree([])).length - metaFor(MOCKUP_CSP).length;

/** The most characters a built mockup page may have. `buildMockupSrcdoc` never returns more. The page and asset part
 *  (`policy.ts#MOCKUP_PAGE_SRCDOC_CHARS`, D-8662), the helper with its element, and the longer policy meta. */
export const MOCKUP_MAX_SRCDOC_CHARS = MOCKUP_PAGE_SRCDOC_CHARS + HELPER_TERM + META_TERM;
