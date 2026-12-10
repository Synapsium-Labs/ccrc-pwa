// The mockup viewer's limits and tables (native Docs reader, completion plan Tasks 5-7; base spec 2026-10-01 section 5.6.2's
// pre-scan, 5.6.3's Budgets and asset MIME). Ring L1: constants and one pure lookup, no I/O, no DOM, no timer; it imports
// only L0 tables from `shared/docs.ts`, so the pre-scan, the planner and the loader all read the same values and nothing
// restates them.
import { DOCS_MAX_DOC_BYTES, DOCS_RASTER_EXT, DOCS_RASTER_TYPES } from '../../../../shared/docs';
import { isExactHttpsHost, isExactHttpsOrigin } from '../../../../shared/httpsOrigin';
import type { HttpsOrigin } from './ports';

/** The most bytes of HTML the viewer renders on open, inclusive (base 5.6.2 step 3): half of `DOCS_MAX_DOC_BYTES`, so
 *  1 MiB. A page over it waits for a tap ("Render mockup") before anything is parsed, and a page over
 *  `DOCS_MAX_DOC_BYTES` is download-only. The viewer's gate and nothing else reads it. */
export const MOCKUP_AUTO_RENDER_BYTES = DOCS_MAX_DOC_BYTES / 2;

/** The deepest stack of open elements the pre-scan admits (base 5.6.2, lowered from 256 by D-8695). The merge queue's hosted
 *  runner read the text-heavy gate (`<b>`, the deepest stack, then text and comment runs to 2 MiB) at a 1 052 ms median
 *  at 256. Alone on the fleet box that shape read 240 ms at 128 and 132 ms at 64, with a floor near 130 ms from the
 *  2 MiB size (local readings). The committed HTML docs peak at depth 17, so 64 keeps 3.8x headroom. The measurement
 *  never raises it. */
export const MOCKUP_MAX_DEPTH = 64;

/** The most start and end tags the pre-scan admits (base 5.6.2). Re-derived by measurement after
 *  `MOCKUP_MAX_OPEN_FORMATTING` was fixed (base 5.6.2, decision 9; completion plan Task 5, C1): at the old 20 000 the
 *  worst admitted shape, misnested formatting (`<b><div></b>` repeated), parsed in a median 430 ms in Chromium 156 on a
 *  loaded box, so the limit is lowered for headroom against the 1 000 ms budget. This repository's committed HTML docs
 *  peak at 5 394 tags (`browser/mockup-parse.browser.test.ts` gates every worst shape). */
export const MOCKUP_MAX_TAGS = 15_000;

/** The most formatting elements the pre-scan admits open at once (base 5.6.2, amended 2026-10-13: a multiset that only
 *  each element's own end tag decrements). Fixed by measurement at 32 (completion plan Task 5, C1: the reconstruction
 *  shape at 32 open and 20 000 tags parsed in a median 119 to 234 ms, 16 in 37 to 78 ms), then lowered to 16 by D-8695
 *  after the merge queue's hosted runner read reconstruction at 32 open with 64 attributes each at a 1 410 ms median.
 *  The committed HTML docs peak at 2 open, so 16 keeps 8x headroom. */
export const MOCKUP_MAX_OPEN_FORMATTING = 16;

/** The most attributes any one start tag may carry, inclusive (D-8671; the exact attribute tokenizer counts every attribute
 *  TOKEN, a repeated name included, though the parser keeps the first of a duplicated name). The parser copies every attribute of
 *  a formatting element into each clone it makes (reconstruction, adoption agency), so the cost is attributes x clones: a tag with
 *  150 000 attributes and 4 000 paragraphs took 19.1 s in Chromium 156. The most attributes on any start tag in this
 *  repository's committed HTML docs (measured with the exact tokenizer): `design/overlord/reference.html` 7,
 *  `2026-10-07-box-token-lifecycle-design.html` 2, `2026-10-11-design-system-audit.html` 3, `2026-11-04-runs-screen-rebuild-frames.html` 6
 *  (over the 2 MiB cap, so only a download), `2026-11-06-chat-reading-mockup.html` 4 and `2026-11-06-desk-nav-mockup.html` 5. Fixed at
 *  64 (32 open formatting elements each carrying 64 and the tag limit's paragraphs parsed in a median 358 ms, local), then
 *  lowered to 32 with D-8695's depth and formatting limits: at 16 open elements each carrying 32 the reconstruction shape
 *  read a 108 ms median alone on the fleet box (local). 32 keeps 4.6x headroom over the docs' 7. */
export const MOCKUP_MAX_ATTRIBUTES = 32;

/** The characters of a reference the census and the links list show before their ellipsis (base 5.6.7): 120 code units,
 *  so an author's text cannot run a row long. `censusRefText` (`census.ts`) is its one reader. */
export const MOCKUP_CENSUS_REF_UNITS = 120;

/** The most rows each capped list draws (base 5.6.7, D-8712): 500. That is each on-screen fold of the viewer, the census and
 *  the links list alike, and the Export's list of the assets left out, on the sheet and in the saved file. A page may name
 *  thousands of references; past this the list shows the first 500 and one closed line says how many more are not listed.
 *  The fold summaries still count every reference, and the saved file's links list is not cut by it (the file's own byte
 *  cap bounds it). `capRows` (`census.ts`) is its one reader. */
export const MOCKUP_CENSUS_ROW_CAP = 500;

/** The formatting elements an HTML parser reconstructs (base 5.6.2's list). */
export const MOCKUP_FORMATTING_ELEMENTS: ReadonlySet<string> = new Set([
  'a', 'b', 'big', 'code', 'em', 'font', 'i', 'nobr', 's', 'small', 'strike', 'strong', 'tt', 'u',
]);

/** The void elements: a start tag of one pushes nothing (base 5.6.2). */
export const MOCKUP_VOID_ELEMENTS: ReadonlySet<string> = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

/** The most distinct assets one attempt admits, inclusive (base 5.6.3). */
export const MOCKUP_MAX_ASSETS = 64;

/** The most bytes one attempt reserves for its admitted assets, inclusive (base 5.6.3: 5 MiB in total). */
export const MOCKUP_MAX_ASSET_BYTES = 5 * 1024 * 1024;

/** The deepest a reference found in linked CSS may sit (base 5.6.3): a page-level reference is depth 0, one found in a
 *  stylesheet at depth d is d + 1, and a reference past this is `unsupported:'css-depth'`. */
export const MOCKUP_MAX_CSS_DEPTH = 3;

/** What a mockup reference loads as: the element or rule it was found in decides it (base 5.6.3's table). `fetch` (X2 P6.2,
 *  spec 4.8) is a sibling a page's script names as a string literal: the fetch shim answers it from the set, and it is never
 *  written into the page as a `data:` URL. */
export type MockupAssetKind = 'image' | 'css' | 'script' | 'module' | 'font' | 'fetch';

/** The most bytes of one script the in-walls loader scans for its imports and fetch names (X2 P6.2, spec 4.8), inclusive:
 *  the class cap, so every script the reader can read is scanned whole. A longer text is not scanned, and what it names is
 *  "not loaded". `scanScript` is its one reader. */
export const MOCKUP_SCRIPT_SCAN_BYTES = DOCS_MAX_DOC_BYTES;

/** The most references one script's scan yields, inclusive (X2 P6.2): its static imports, the dynamic imports it cannot
 *  follow, its bare names and its fetch names together. Past it the first one left out is one `scan-limit` row and the rest
 *  are dropped, so a script cannot grow the census without bound. Equal to the asset limit's 64 times four. */
export const MOCKUP_SCRIPT_MAX_REFS = 256;

/** The deepest a module may be imported, inclusive (X2 P6.2): a page's module script is depth 0, a module it imports is 1.
 *  A reference past it is `unsupported:'module-depth'`. Fetch names found in a module share it. */
export const MOCKUP_MODULE_MAX_DEPTH = 8;

/** The most entries one import map may hold, inclusive (X2 P6.2): a map over it is refused whole. */
export const MOCKUP_IMPORT_MAP_MAX_ENTRIES = 256;

/** What a fetched sibling is answered as, by lowered extension (X2 P6.2, spec 4.8): a JSON file, a glTF model and its binary
 *  buffer; the type is always this table's, never a response's. Kept apart from `MOCKUP_ASSET_MIME`, so the prefixes
 *  `MOCKUP_PAGE_SRCDOC_CHARS`'s derivation counts stay as they were: a fetched file is never a `data:` URL. Its bytes are
 *  written into the page all the same, as base64 in the fetch shim's table, and each addition is charged against the cap as
 *  it is made. The derivation counts the budget's bytes once and not the shim's own text (or a module written both as a
 *  page `src` and as a map entry), so a page within the budget can still pass the cap; with scripts run it is then told so,
 *  and does not run (`census.ts#loaderUnfit`; corrected in fix round 1 of review 4066, A1). */
export const MOCKUP_FETCH_MIME: Readonly<Record<string, string>> = {
  json: 'application/json',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  bin: 'application/octet-stream',
};

/** One row of the asset MIME table: the kinds an extension may serve, and the `data:` MIME it is inlined with. */
export interface MockupMimeRow {
  readonly kinds: readonly MockupAssetKind[];
  readonly mime: string;
}

const IMAGE: readonly MockupAssetKind[] = ['image'];
const SCRIPT: readonly MockupAssetKind[] = ['script', 'module'];
const FONT: readonly MockupAssetKind[] = ['font'];

/** `MOCKUP_ASSET_MIME` (base 5.6.3), by lowered extension: the raster types from `DOCS_RASTER_TYPES` (never a copy of
 *  that table), `svg`, `css`, `js`/`mjs` and the four font types. The `data:` MIME always comes from here, never from a
 *  response. An extension outside this table, or one whose row does not list the reference's kind, is
 *  `unsupported:'kind'`. */
export const MOCKUP_ASSET_MIME: Readonly<Record<string, MockupMimeRow>> = {
  ...Object.fromEntries(Object.entries(DOCS_RASTER_EXT).map(([ext, type]) => [ext, { kinds: IMAGE, mime: DOCS_RASTER_TYPES[type].mime }])),
  svg: { kinds: IMAGE, mime: 'image/svg+xml' },
  css: { kinds: ['css'], mime: 'text/css' },
  js: { kinds: SCRIPT, mime: 'text/javascript' },
  mjs: { kinds: SCRIPT, mime: 'text/javascript' },
  woff2: { kinds: FONT, mime: 'font/woff2' },
  woff: { kinds: FONT, mime: 'font/woff' },
  ttf: { kinds: FONT, mime: 'font/ttf' },
  otf: { kinds: FONT, mime: 'font/otf' },
};

/** `path`'s final extension (the text after its last `.`, lowered `A-Z` only), or null: no extension, or a dotfile. */
function extOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  let ext = '';
  for (const ch of name.slice(dot + 1)) {
    const c = ch.charCodeAt(0);
    ext += c >= 0x41 && c <= 0x5a ? String.fromCharCode(c + 0x20) : ch;
  }
  return ext;
}

/** The MIME table's row for `path`'s final extension (the text after its last `.`, lowered `A-Z` only), or null: no
 *  extension, a dotfile, or an extension outside the table. */
export function mockupMimeRow(path: string): MockupMimeRow | null {
  const ext = extOf(path);
  return ext !== null && Object.prototype.hasOwnProperty.call(MOCKUP_ASSET_MIME, ext) ? MOCKUP_ASSET_MIME[ext]! : null;
}

/** The fetch table's type for `path`'s final extension, or null (X2 P6.2). */
export function mockupFetchMime(path: string): string | null {
  const ext = extOf(path);
  return ext !== null && Object.prototype.hasOwnProperty.call(MOCKUP_FETCH_MIME, ext) ? MOCKUP_FETCH_MIME[ext]! : null;
}

/** The frame's `sandbox` attribute in the static mode: present and empty (base 5.6.5). */
export const MOCKUP_SANDBOX_STATIC = '';

/** The frame's `sandbox` attribute with scripts run: exactly this one token and no other (base 5.6.5). The sandbox carries
 *  the mode; the build's bytes depend on it in one way only, the memory helper a scripted opening is given (`load.ts`,
 *  interactive pages M2a.3). The walls frame has one message port in a scripted opening that keeps memory, and no other
 *  channel: `memoryPort.ts` opens it and `memoryPortWorker.ts` holds the console's end (D-9367, D-9369). Neither this token
 *  nor `MOCKUP_CSP` moved for it. */
export const MOCKUP_SANDBOX_SCRIPTED = 'allow-scripts';

/** The base policy a mockup's frame is held to (base 5.6.4), verbatim. `MOCKUP_CSP` has no `connect-src`, so it falls back
 *  to `default-src 'none'`; a frame whose page loads three.js runs under `mockupCspWithThree`, whose `connect-src data: blob:`
 *  lets `fetch` read bytes the page already holds; neither governs a peer connection (design 2026-12-04 §1.3, T18).
 *  `object-src` and `manifest-src` fall back to `default-src 'none'` too, and `frame-src` reaches it through `child-src`.
 *  `worker-src` does not: under CSP3 it falls back through `child-src` to `script-src`, which allows `data:`, so this policy
 *  does not refuse a `data:` worker by that directive (corrected in fix round 1 of review 4066, A2; a comment only, the policy is unchanged). `'self'` never appears,
 *  because from a srcdoc it would mean the console's own origin. */
export const MOCKUP_CSP = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'";

/** The four directives a confirmed origin is appended to, and no other (base 5.6.4; ruling U2). */
const MOCKUP_ORIGIN_DIRECTIVES: ReadonlySet<string> = new Set(['script-src', 'style-src', 'img-src', 'font-src']);

/** The one host grammar (base 5.6.4, hardened in review): lower-case LDH labels, each 1 to 63 characters and neither
 *  starting nor ending with `-`, at least two labels, at most 253 characters in all. A trailing dot is refused: `new URL`
 *  keeps it (`https://a.example.` is its own origin), but a CSP host-source has no such form, so it would break the
 *  directive. `parseMockupOrigin` (the validator) and `mockupCsp` (the policy builder) both ask this ONE function, so an
 *  origin the first accepts can never make the second throw. */
export const isMockupHost = isExactHttpsHost;

/** Whether `raw` is exactly `https://<host>` or `https://<host>:<port>` with a host `isMockupHost` accepts and a port of
 *  1 to 5 digits. The shape of an origin as a CSP source: nothing here can end or widen a directive. */
export const isMockupOrigin = isExactHttpsOrigin;

/** The policy with each confirmed origin appended to `script-src`, `style-src`, `img-src` and `font-src` only, never to
 *  `connect-src`, `default-src`, `worker-src` or `frame-src`, an origin given twice once. With none it is `MOCKUP_CSP`.
 *  It does not depend on the sandbox mode (base 5.6.4). THROWS on a value `isMockupOrigin` refuses. */
export function mockupCsp(extra: readonly HttpsOrigin[]): string {
  const origins: string[] = [];
  for (const o of extra) {
    if (!isMockupOrigin(o)) throw new RangeError(`mockupCsp: '${o}' is not an exact https origin`);
    if (!origins.includes(o)) origins.push(o);
  }
  if (origins.length === 0) return MOCKUP_CSP;
  return MOCKUP_CSP.split('; ').map((directive) => {
    const name = directive.slice(0, directive.indexOf(' '));
    return MOCKUP_ORIGIN_DIRECTIVES.has(name) ? `${directive} ${origins.join(' ')}` : directive;
  }).join('; ');
}

/** The policy of a frame whose page loads three.js (interactive pages plan, Task LIB.3; design 2026-12-04 §3.2, Q3):
 *  `mockupCsp(extra)` with `connect-src data: blob:` appended, exactly, after `form-action 'none'`, so the two differ by one
 *  suffix. three.js's loaders read a model's embedded buffers with `fetch` of a `data:` or `blob:` URL, which the base
 *  policy's fallback to `default-src 'none'` refuses; this lets a page read bytes it already holds, and nothing else: no
 *  origin is named, so no request leaves the frame. A separate builder, chosen by the build only when its plan holds a
 *  listed three.js row, so every other page keeps `mockupCsp` byte for byte. THROWS where `mockupCsp` does. */
export function mockupCspWithThree(extra: readonly HttpsOrigin[]): string {
  return `${mockupCsp(extra)}; connect-src data: blob:`;
}

/** The click guard injected right after the CSP meta (base 5.6.6, E5), verbatim. In scripted mode it keeps the frame
 *  alive and makes fragment links scroll; it is UX, never the wall (the parent's `frame-src 'none'` is). */
export const MOCKUP_CLICK_GUARD = "<script>document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href],area[href]');if(!a)return;e.preventDefault();var h=a.getAttribute('href')||'';if(h.charAt(0)==='#'&&h.length>1){var id=decodeURIComponent(h.slice(1));var t=document.getElementById(id)||document.getElementsByName(id)[0];if(t)t.scrollIntoView();}},true);</script>";

/** The meta tag that carries `csp`, its content attribute escaped (`&`, `"`, `<`, `>`). The build puts it first in the
 *  byte stream, before the author's doctype, so the policy applies before any author byte (base 5.6.2 step 6). */
export function metaFor(csp: string): string {
  const content = csp.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<meta http-equiv="Content-Security-Policy" content="${content}">`;
}

/** The page and asset part of the frame's cap (D-8662): the spec's worst case (base 5.6.3's Budgets), which E4 measured
 *  to render at 11.2 M characters and above: a page at its 2 MiB source limit, the 5 MiB asset budget base64-encoded, one
 *  `data:<mime>;base64,` prefix per admitted asset at the longest the MIME table has, the CSP meta, the click guard and the
 *  doctype. Derived from those constants, never a second literal. The cap itself, this and the terms other files derive, is
 *  `frameCap.ts#MOCKUP_MAX_SRCDOC_CHARS` (interactive pages plan, LIB.7). */
export const MOCKUP_PAGE_SRCDOC_CHARS =
  DOCS_MAX_DOC_BYTES
  + 4 * Math.ceil(MOCKUP_MAX_ASSET_BYTES / 3)
  + MOCKUP_MAX_ASSETS * Math.max(...Object.values(MOCKUP_ASSET_MIME).map((r) => `data:${r.mime};base64,`.length))
  + metaFor(MOCKUP_CSP).length
  + MOCKUP_CLICK_GUARD.length
  + '<!doctype html>'.length;
