// The frame's character cap (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, Task LIB.7;
// design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3 "Budget"). Ring L1: constants derived from
// other constants, no I/O, no DOM, no clock. It lives apart from `policy.ts` so it can read the terms other files derive (the
// helper's, which `memoryHelper.ts` writes with `modules.ts#scriptJson`, and `modules.ts` imports `policy.ts`) without an
// import cycle: this file imports them, and none of them imports this file.
//
// Each term is what the build (`load.ts#buildMockupSrcdoc`) charges, derived from the tables and writers it charges with, never
// a second formula: the "cap terms" case in `pwa/test/mockup-policy.test.ts` recomputes each one from the real builder's output.
import { LISTED_FILES, type ListedFile } from './libraries';
import { MEMORY_HELPER_CHARS, MEMORY_SEED_MAX_CHARS } from './memoryHelper';
import { MOCKUP_MERMAID_BUILD_KEY, MOCKUP_MERMAID_FRONT_CHARS, scriptJson } from './modules';
import { MOCKUP_CSP, MOCKUP_PAGE_SRCDOC_CHARS, metaFor, mockupCspWithThree } from './policy';

/** The tags of the helper's own script element, which the build charges beside its text (`load.ts#buildMockupSrcdoc`'s
 *  helper charge). The build exports no such length, so it is named here, and the "cap terms" case reds when the build's
 *  charge for the helper differs from the helper's length plus this. */
export const MEMORY_HELPER_TAG_CHARS = '<script></script>'.length;

/** The helper as the build charges it: its seedless text and its own script element's tags (design §4.1: from wave M2b every
 *  scripted opening carries it, so it joins the cap on every outcome; D-9377, D-9486). */
const HELPER_TERM = MEMORY_HELPER_CHARS + MEMORY_HELPER_TAG_CHARS;

/** The policy meta at its longest: a three.js page carries `mockupCspWithThree`'s, which `MOCKUP_PAGE_SRCDOC_CHARS` does not
 *  count, so the difference is added once (review 5044's F5). */
const META_TERM = metaFor(mockupCspWithThree([])).length - metaFor(MOCKUP_CSP).length;

/** A `data:` module's URL length for `bytes` bytes of text, as the build writes it. */
const moduleUrlChars = (bytes: number): number => 'data:text/javascript;base64,'.length + 4 * Math.ceil(bytes / 3);
/** One import map entry as the build charges it: the key and the URL, each as `scriptJson` writes it, with a colon and a comma.
 *  A URL is ASCII that `scriptJson` does not escape, so its JSON form is its length and two quotes. */
const entryChars = (key: string, urlChars: number): number => scriptJson(key).length + 1 + (urlChars + 2) + 1;

/** What the build charges for one listed file named once by a static import (a module) or by a `<script src>` (a classic
 *  script; D-9485). A module: its import map entry at its map name, with its text as written (its bytes and the list's
 *  `rewriteGrowth`), and its map name at the import's site; for Mermaid, the console's front module there and the checked
 *  build once more under `MOCKUP_MERMAID_BUILD_KEY`. A classic script: its text, for which its bytes are an upper bound (a
 *  character is never more than its bytes), with no tags (the element keeps its own). A module another listed module imports
 *  is written once, so each file is counted once. A page that names one file in more forms is charged for each, and the cap
 *  cuts it as any other use. */
export function listedFileChars(f: ListedFile): number {
  if (f.kind === 'classic' || f.mapName === null) return f.bytes;
  if (f.library === 'mermaid') {
    return entryChars(f.mapName, moduleUrlChars(MOCKUP_MERMAID_FRONT_CHARS)) + f.mapName.length
      + entryChars(MOCKUP_MERMAID_BUILD_KEY, moduleUrlChars(f.bytes));
  }
  return entryChars(f.mapName, moduleUrlChars(f.bytes + (f.rewriteGrowth ?? 0))) + f.mapName.length;
}

/** The listed files' term (design §3.3): every listed file once, as `listedFileChars` counts it, and the import map element
 *  the build adds once to a page that has none. */
export const LISTED_FILES_CHARS = `<script type="importmap">${scriptJson({ imports: {} })}</script>`.length
  + LISTED_FILES.reduce((sum, f) => sum + listedFileChars(f), 0);

/** The most characters a built mockup page may have. `buildMockupSrcdoc` never returns more. The page and asset part
 *  (`policy.ts#MOCKUP_PAGE_SRCDOC_CHARS`, D-8662), the helper with its element, the listed files, a full seed
 *  (`memoryHelper.ts#MEMORY_SEED_MAX_CHARS`), and the longer policy meta. */
export const MOCKUP_MAX_SRCDOC_CHARS = MOCKUP_PAGE_SRCDOC_CHARS + HELPER_TERM + LISTED_FILES_CHARS + MEMORY_SEED_MAX_CHARS + META_TERM;
