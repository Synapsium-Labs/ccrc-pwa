// The listed libraries (interactive pages design 2026-12-04 §3.1 to §3.3; plan wave LIB-1, Task LIB.1). Ring L1: a table and
// one pure matcher over strings, no DOM, no I/O, no import. A page names a listed library by its public CDN address at the
// exact listed version, as it would on any web page; inside the console the planner writes the console's own pinned copy
// of that file in the address's place, so nothing is fetched for it. This table is the one definition of what is listed:
// each file, its size and its SHA-256, taken from the installed package's bytes and checked against them by
// `pwa/test/mockup-libraries.test.ts`; the built-file case (`pwa/test/mockup-libraries-built.test.ts`) proves the shipped
// bytes still match. Mermaid's bytes are the reader library's module build, whose digest that library's manifest already
// carries (and `pwa/test/reader-pin.test.ts` pins), so its row names the manifest entry and never restates the value.
//
// Who updates the list: a reviewed pull request, never an automatic bump (design §3.3): the new version, its hashes, its
// notice (`pwa/public/licenses/listed-libraries-NOTICES.txt`), the browser test and a line in the authors' page.

/** A listed library, by its npm name. */
export type ListedLibrary = 'three' | 'chart.js' | 'd3' | 'mermaid';

/** One listed file. */
export interface ListedFile {
  readonly library: ListedLibrary;
  /** The library's version: the one version whose addresses this row answers. */
  readonly version: string;
  /** The file's path inside its package (for Mermaid, inside the reader library's `assets/`, as its manifest names it). */
  readonly file: string;
  /** The package-relative file paths of the CDN addresses this row answers. A three.js build file, Chart.js and D3 answer
   *  their `.js` and `.min.js` spellings, both served by the `.min.js` bytes (the plan's call); an addon has its one
   *  spelling, since the package ships no minified addon; Mermaid answers its documented ES module file in both spellings. */
  readonly spellings: readonly string[];
  /** A classic script is written inline; a module is written as a `data:` module named by the frame's import map. */
  readonly kind: 'classic' | 'module';
  /** The import-map name the frame gives a module (null for a classic script). Each module's own imports name these:
   *  the relative ones are rewritten to them, the bare ones (`three`, `three/webgpu`) already are. */
  readonly mapName: string | null;
  /** The file's size in bytes, as installed. */
  readonly bytes: number;
  /** Its SHA-256 (hex), or where it is pinned: Mermaid's is the reader library manifest's entry. */
  readonly digest: { readonly sha256: string } | { readonly from: 'reader-library-manifest'; readonly path: string };
  /** A module only: how many bytes longer the build writes it than `bytes`, once its relative imports are rewritten to the
   *  map names of the files they name (a `data:` module cannot resolve a relative one). Absent: none. The frame's cap reads it
   *  (`frameCap.ts`); the "cap terms" case in `pwa/test/mockup-policy.test.ts` runs the real build over every listed module
   *  and pins each row's written length to `bytes` plus this, so a row whose text grows with no field goes red. */
  readonly rewriteGrowth?: number;
}

const THREE = '0.185.1';
const threeBuild = (name: string, mapName: string, bytes: number, sha256: string, rewriteGrowth?: number): ListedFile => ({
  library: 'three', version: THREE, file: `build/${name}.min.js`, spellings: [`build/${name}.js`, `build/${name}.min.js`],
  kind: 'module', mapName, bytes, digest: { sha256 }, ...(rewriteGrowth === undefined ? {} : { rewriteGrowth }),
});
const threeAddon = (file: string, bytes: number, sha256: string, rewriteGrowth?: number): ListedFile => ({
  library: 'three', version: THREE, file: `examples/jsm/${file}`, spellings: [`examples/jsm/${file}`],
  kind: 'module', mapName: `three/addons/${file}`, bytes, digest: { sha256 }, ...(rewriteGrowth === undefined ? {} : { rewriteGrowth }),
});

/** Mermaid's address (the plan's call): the package's documented ES module file, `dist/mermaid.esm.min.mjs`, and its
 *  `mermaid.esm.mjs` spelling. Its map name is the canonical jsDelivr address. */
const MERMAID_MAP_NAME = 'https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.min.mjs';

/** The list: design §1.3's files at §3.1's versions, in that order, except Chart.js at 4.6.1 (D-9383: 4.6.2's registry
 *  entry declares a provenance record the registry does not serve, so the install's signature check refuses it). */
export const LISTED_FILES: readonly ListedFile[] = [
  threeBuild('three.core', 'three/build/three.core.min.js', 385_386, '05b2609338c76cd65daf74f3ac515bc9a5045e1b3b33edc07d8c9bd55250fa90'),
  // Two imports of `./three.core.min.js` each, written as `three/build/three.core.min.js`: ten bytes longer apiece.
  threeBuild('three.module', 'three', 365_552, '86bcee248b64f44bcfc23c331ae74619061957d59cab040171dcb6fb5900beb6', 20),
  threeBuild('three.webgpu', 'three/webgpu', 667_861, '9deb9cc8943f215f77c27b2cc86bacb83dbd5ab92ef8a7e172437a9e2dff819c', 20),
  threeBuild('three.tsl', 'three/tsl', 23_676, '93e864a9adf5eea21fe35ac7fe69403bdd35ad7dc8e393248ee214ba3a815a65'),
  threeAddon('controls/OrbitControls.js', 40_504, 'faabb4e8dfd9235ee4a9fd7c9a3d75f90f1689dbd4944bd6fd32117dacec5f93'),
  // `../utils/BufferGeometryUtils.js` and `../utils/SkeletonUtils.js`, written as `three/addons/utils/…`: ten bytes longer each.
  threeAddon('loaders/GLTFLoader.js', 114_959, '97642d720f16cc9a0c9844934198e4d0c023bea8e89576d0f7545d03b2d103d2', 20),
  threeAddon('utils/BufferGeometryUtils.js', 37_621, '5c552223a9309883743b80538d6e9cdb45e3227f30d3ec56fb2c39b46e78d595'),
  threeAddon('utils/SkeletonUtils.js', 11_535, 'b1632a703206c3d830de9fcbe515696770d04b71a15ee6b50afa6d2c3298c86f'),
  {
    library: 'chart.js', version: '4.6.1', file: 'dist/chart.umd.min.js', spellings: ['dist/chart.umd.js', 'dist/chart.umd.min.js'],
    kind: 'classic', mapName: null, bytes: 210_082, digest: { sha256: '87364cc2b2a76a6684929e7d6b80b18a897794db38400caff1fcf1791c6925d2' },
  },
  {
    library: 'd3', version: '7.9.2', file: 'dist/d3.min.js', spellings: ['dist/d3.js', 'dist/d3.min.js'],
    kind: 'classic', mapName: null, bytes: 280_622, digest: { sha256: '912111098ea99503a6f4967361d2bbdc9dbf58cf9c678c8e27e5b02d1a07f0c1' },
  },
  {
    library: 'mermaid', version: '12.1.0', file: 'mermaid/mermaid.mjs', spellings: ['dist/mermaid.esm.min.mjs', 'dist/mermaid.esm.mjs'],
    kind: 'module', mapName: MERMAID_MAP_NAME, bytes: 3_748_365,
    digest: { from: 'reader-library-manifest', path: 'mermaid/mermaid.mjs' },
  },
];

/** The two CDN spellings a page may write (design §3.2): jsDelivr's and unpkg's, `https` only. */
const CDN_ADDRESS = /^https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(chart\.js|three|d3|mermaid)@(\d+\.\d+\.\d+)\/([A-Za-z0-9._/-]+)$/;

/** The listed file an address names, or null. Only the exact address answers: `https`, the jsDelivr or unpkg host, the
 *  listed name at the listed version (no range, no tag), and one of the row's spellings, with no query, no fragment and
 *  no dot segment. Anything else, another version or another file of the same package included, is null, and the page's
 *  reference takes today's path. */
export function listedFileOf(url: string): ListedFile | null {
  const m = CDN_ADDRESS.exec(url);
  if (m === null) return null;
  const [, name, version, file] = m;
  if (file === undefined || file.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return null;
  return LISTED_FILES.find((f) => f.library === name && f.version === version && f.spellings.includes(file)) ?? null;
}

/** A listed library at its listed version, as the census names it. */
export interface ListedRelease {
  readonly library: ListedLibrary;
  readonly version: string;
}

/** The two CDN spellings of a directory: a listed name at an exact version, then a path that ends in `/` (possibly empty). */
const CDN_DIRECTORY = /^https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(chart\.js|three|d3|mermaid)@(\d+\.\d+\.\d+)\/((?:[A-Za-z0-9._-]+\/)*)$/;

/** The listed release a directory address belongs to, or null (LIB.2's prefix form, design §3.2: `"three/addons/":
 *  "https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/"`). It answers only when some listed file's spelling lies under
 *  that directory at the listed version, with no dot segment, so an import the page makes through it may name a listed file. */
export function listedDirectoryOf(url: string): ListedRelease | null {
  const m = CDN_DIRECTORY.exec(url);
  if (m === null) return null;
  const [, name, version, dir] = m;
  if (dir === undefined || dir.split('/').some((seg) => seg === '.' || seg === '..')) return null;
  const f = LISTED_FILES.find((x) => x.library === name && x.version === version && x.spellings.some((s) => s.startsWith(dir)));
  return f === undefined ? null : { library: f.library, version: f.version };
}

/** The listed release of a CDN address that names a listed library at ANOTHER version, or null (LIB.2's "near miss": the
 *  census says the console ships that library at its listed version, after the external sentence). */
export function listedShipsOf(url: string): ListedRelease | null {
  const m = CDN_ADDRESS.exec(url) ?? CDN_DIRECTORY.exec(url);
  if (m === null) return null;
  const [, name, version] = m;
  const f = LISTED_FILES.find((x) => x.library === name);
  if (f === undefined || LISTED_FILES.some((x) => x.library === name && x.version === version)) return null;
  return { library: f.library, version: f.version };
}

/** The listed file a listed module's own import names, or null: a relative specifier resolved against the importing file's
 *  path in its package, or a bare one that is another row's `mapName` (`three`, `three/webgpu`). Both are rows of the same
 *  library and version, which `pwa/test/mockup-libraries.test.ts`'s "relative imports" proves for every import the listed
 *  texts make. */
export function listedImportOf(from: ListedFile, specifier: string): ListedFile | null {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const parts = from.file.split('/').slice(0, -1);
    for (const seg of specifier.split('/')) {
      if (seg === '..') {
        if (parts.length === 0) return null;
        parts.pop();
      } else if (seg !== '.') {
        parts.push(seg);
      }
    }
    const target = parts.join('/');
    return LISTED_FILES.find((x) => x.library === from.library && x.version === from.version && x.file === target) ?? null;
  }
  return LISTED_FILES.find((x) => x.library === from.library && x.version === from.version && x.mapName === specifier) ?? null;
}
