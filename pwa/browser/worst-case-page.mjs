// The worst-case page of the frame's cap (interactive pages plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`,
// Task LIB.8; design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §10 item 5). One generator, pure, with
// no import at all, so the browser case (`docs-mockup-worst-case.browser.test.ts`), the writer (`write-worst-case-page.mjs`) and
// the served-branch case on the server side all read the same bytes.
//
// `worstCasePage()` answers a page of exactly 2 MiB (the Docs source limit) that names every listed file by its listed address
// (the eight three.js files and Mermaid by one module script's static imports, Chart.js and D3 by `<script src>`), and 64 sibling
// images totalling exactly 5 MiB (the mockup asset budget's count and bytes), each named once by an `<img>`. The page's own
// script records `performance.now()` at its `load` event (`window.__worstCaseLoadAt`, and in the page's text), and, when its
// memory holds less than the worst-case seed below, fills it with `pageMemory.save` and says "memory full, reload", so the next
// opening carries a full seed. `worstCasePage({listed: false, seed: false})` names no listed file and fills no memory: the page
// the reverted cap must still hold (review 5052's F5). The figures here are this file's own; the browser case asserts each
// against the constant it stands for (`DOCS_MAX_DOC_BYTES`, `MOCKUP_MAX_ASSETS`, `MOCKUP_MAX_ASSET_BYTES`,
// `PAGE_MEMORY_MAX_KEYS`, `PAGE_MEMORY_MAX_PAGE_BYTES`), so a change to one reds it.

/** The page's own size in bytes (ASCII, so its length): the Docs source limit, 2 MiB. */
export const WORST_CASE_PAGE_BYTES = 2 * 1024 * 1024;
/** The sibling assets: the asset budget's count, and its bytes split evenly among them. */
export const WORST_CASE_ASSETS = 64;
export const WORST_CASE_ASSET_TOTAL_BYTES = 5 * 1024 * 1024;
/** The page's own file name, and each sibling's. */
export const WORST_CASE_PAGE_NAME = 'worst-case.html';
export const WORST_CASE_PLAIN_NAME = 'worst-case-plain.html';
export const worstCaseAssetName = (i) => `worst-case-${String(i).padStart(2, '0')}.png`;

const JSD = 'https://cdn.jsdelivr.net/npm';
/** Every listed file by its listed address (design §1.3's table at §3.1's versions, Chart.js at 4.6.1 by D-9383). */
export const WORST_CASE_MODULE_ADDRESSES = [
  `${JSD}/three@0.185.1/build/three.core.min.js`,
  `${JSD}/three@0.185.1/build/three.module.min.js`,
  `${JSD}/three@0.185.1/build/three.webgpu.min.js`,
  `${JSD}/three@0.185.1/build/three.tsl.min.js`,
  `${JSD}/three@0.185.1/examples/jsm/controls/OrbitControls.js`,
  `${JSD}/three@0.185.1/examples/jsm/loaders/GLTFLoader.js`,
  `${JSD}/three@0.185.1/examples/jsm/utils/BufferGeometryUtils.js`,
  `${JSD}/three@0.185.1/examples/jsm/utils/SkeletonUtils.js`,
  `${JSD}/mermaid@12.1.0/dist/mermaid.esm.min.mjs`,
];
export const WORST_CASE_CLASSIC_ADDRESSES = [
  `${JSD}/chart.js@4.6.1/dist/chart.umd.min.js`,
  `${JSD}/d3@7.9.2/dist/d3.min.js`,
];

/** The worst-case seed: 1 000 keys whose keys and values' JSON texts total exactly 256 KiB, each value a string of `<`, which
 *  `scriptJson` writes as six characters (the escape `\u003c`). Key `k000` to `k999` (4 bytes each); the first 144 values are 257
 *  characters (JSON 259 bytes) and the rest 256 (JSON 258), so 4 000 + 144 x 259 + 856 x 258 = 262 144. */
export const WORST_CASE_SEED_KEYS = 1000;
const LONG_VALUES = 144;
export const worstCaseKey = (i) => `k${String(i).padStart(3, '0')}`;
export const worstCaseValue = (i) => '<'.repeat(i < LONG_VALUES ? 257 : 256);
/** The seed's entries as `[key, value]`, the value as the page saves it (a string). */
export function worstCaseSeedEntries() {
  return Array.from({ length: WORST_CASE_SEED_KEYS }, (_, i) => [worstCaseKey(i), worstCaseValue(i)]);
}

/** A 1x1 PNG, then zero bytes: decoders stop at IEND, so each asset is a real image at its full size. */
const PNG_1PX = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0xf0, 0x1f, 0x00, 0x05, 0x00, 0x01, 0xff, 0x89, 0x99, 0x3d, 0x1d, 0x00, 0x00,
  0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];

/** The sibling assets by file name, each `WORST_CASE_ASSET_TOTAL_BYTES / WORST_CASE_ASSETS` bytes. */
export function worstCaseAssets() {
  const size = WORST_CASE_ASSET_TOTAL_BYTES / WORST_CASE_ASSETS;
  const out = {};
  for (let i = 0; i < WORST_CASE_ASSETS; i += 1) {
    const bytes = new Uint8Array(size);
    bytes.set(PNG_1PX);
    bytes[size - 1] = i; // each file its own bytes
    out[worstCaseAssetName(i)] = bytes;
  }
  return out;
}

/** The page's own script: its clock, and the memory fill. Plain ES2017, no `<` (the values are built by `repeat`). */
function pageScript(seed) {
  return `(function () {
  var KEYS = ${WORST_CASE_SEED_KEYS}, LONG = ${LONG_VALUES};
  function key(i) { return 'k' + String(i).padStart(3, '0'); }
  function value(i) { return String.fromCharCode(60).repeat(i >= LONG ? 256 : 257); }
  addEventListener('load', function () {
    var at = performance.now();
    window.__worstCaseLoadAt = at;
    document.getElementById('clock').textContent = 'Loaded ' + Math.round(at) + ' ms after this frame started.';
    var says = document.getElementById('memory');
    if (${seed ? 'false' : 'true'} || !window.pageMemory) { says.textContent = 'This page keeps no memory.'; return; }
    var held = 0;
    for (var i = 0; i !== KEYS; i += 1) if (window.pageMemory.read(key(i)) === value(i)) held += 1;
    if (held === KEYS) { says.textContent = 'Memory holds the full seed.'; return; }
    var saves = [];
    for (var j = 0; j !== KEYS; j += 1) saves.push(window.pageMemory.save(key(j), value(j)));
    Promise.all(saves).then(function (answers) {
      var refused = answers.filter(function (a) { return !a.ok; });
      says.textContent = refused.length === 0 ? 'memory full, reload' : 'Memory refused ' + refused.length + ' saves: ' + refused[0].why;
    });
  });
})();`;
}

/** The page: exactly `WORST_CASE_PAGE_BYTES` ASCII bytes. With `listed` (the default) it names every listed file; with `seed`
 *  (the default) its script fills the memory to the worst-case seed. */
export function worstCasePage(opts = {}) {
  const listed = opts.listed !== false;
  const seed = opts.seed !== false;
  const head = '<!doctype html><html><head><meta charset="utf-8"><title>The frame\'s worst case</title>'
    + (listed ? WORST_CASE_CLASSIC_ADDRESSES.map((a) => `<script src="${a}"></script>`).join('') : '')
    + (listed ? `<script type="module">${WORST_CASE_MODULE_ADDRESSES.map((a) => `import '${a}';`).join('')}</script>` : '')
    + `<script>${pageScript(seed)}</script>`
    + '</head><body><h1>The frame\'s worst case</h1><p id="clock">Not loaded yet.</p><p id="memory"></p>'
    + Array.from({ length: WORST_CASE_ASSETS }, (_, i) => `<img src="${worstCaseAssetName(i)}" alt="">`).join('');
  const tail = '</body></html>';
  let room = WORST_CASE_PAGE_BYTES - head.length - tail.length;
  const words = 'The heaviest page the walls admit, written out as plain text so the frame lays it out. ';
  const paras = [];
  const PARA = 1000;
  while (room > 0) {
    const n = Math.min(PARA, room);
    // A paragraph of `n` bytes: its tags and its text; the last one may be shorter (at least its tags).
    const text = n > 7 ? words.repeat(Math.ceil((n - 7) / words.length)).slice(0, n - 7) : '';
    paras.push(n >= 7 ? `<p>${text}</p>` : ' '.repeat(n));
    room -= n;
  }
  return head + paras.join('') + tail;
}
