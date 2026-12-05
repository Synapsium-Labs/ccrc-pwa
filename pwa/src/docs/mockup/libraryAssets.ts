// The listed libraries' bytes, as inert strings (interactive pages plan, wave LIB-1, Task LIB.1; design 2026-12-04 §3.3).
// Ring L3 adapter: it reads texts and runs nothing. Each listed file is written once, as the literal argument of its own
// `import()` with Vite's `?raw`, as `pwa/src/docs/reader/assets.ts` does, so each is its own lazily loaded chunk and only
// the files a page names are loaded; no entry chunk reaches one (`pwa/test/mockup-libraries-built.test.ts`), and the service
// worker does not precache them (`pwa/vite.config.ts`'s `globIgnores`; one cache-first rule keeps them once loaded).
//
// three.js, Chart.js and D3 do not export these build files through their packages' `exports`, so each is named by its
// path under the project root's `node_modules` (the form `pwa/src/docs/pdf/pdfAssets.ts` uses for pdf.js's fonts). Mermaid's
// module build and the reader library's manifest come through that library's `./assets/*` export, in this file only
// (`pwa/test/docs-scans.test.ts`'s `LIBRARY_HOMES`).
import type { ListedFile } from './libraries';

type RawText = Promise<{ readonly default: string }>;

/** One literal `import()` per listed file, keyed by the row's `file`. */
const LOADERS: Readonly<Record<string, () => RawText>> = {
  'build/three.core.min.js': () => import('/node_modules/three/build/three.core.min.js?raw'),
  'build/three.module.min.js': () => import('/node_modules/three/build/three.module.min.js?raw'),
  'build/three.webgpu.min.js': () => import('/node_modules/three/build/three.webgpu.min.js?raw'),
  'build/three.tsl.min.js': () => import('/node_modules/three/build/three.tsl.min.js?raw'),
  'examples/jsm/controls/OrbitControls.js': () => import('/node_modules/three/examples/jsm/controls/OrbitControls.js?raw'),
  'examples/jsm/loaders/GLTFLoader.js': () => import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js?raw'),
  'examples/jsm/utils/BufferGeometryUtils.js': () => import('/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js?raw'),
  'examples/jsm/utils/SkeletonUtils.js': () => import('/node_modules/three/examples/jsm/utils/SkeletonUtils.js?raw'),
  'dist/chart.umd.min.js': () => import('/node_modules/chart.js/dist/chart.umd.min.js?raw'),
  'dist/d3.min.js': () => import('/node_modules/d3/dist/d3.min.js?raw'),
  'mermaid/mermaid.mjs': () => import('@synapsium-labs/pinax-lib/assets/mermaid/mermaid.mjs?raw'),
};

/** A listed file's text. Rejects when its chunk does not load (offline before it was ever cached, say), and for a row this
 *  file has no loader for, so a table row added without its loader fails its first page rather than writing nothing. */
export async function loadListedFile(f: ListedFile): Promise<string> {
  const load = LOADERS[f.file];
  if (load === undefined) throw new Error(`libraryAssets: no loader for ${f.library} ${f.file}`);
  return (await load()).default;
}

/** The SHA-256 (hex) a listed file's text must have: the row's own, or for Mermaid the reader library manifest's entry for the
 *  path the row names (design §3.3: the table names Mermaid's digest, never restates it). Rejects when the manifest does
 *  not load or names no such entry, so an unpinned text is never written in. */
export async function listedDigest(f: ListedFile): Promise<string> {
  if ('sha256' in f.digest) return f.digest.sha256;
  const { path } = f.digest;
  const manifest = JSON.parse((await import('@synapsium-labs/pinax-lib/assets/assets.json?raw')).default) as unknown;
  const files = (manifest as { files?: unknown }).files;
  const entry = Array.isArray(files)
    ? (files as unknown[]).find((e): e is { path: string; sha256: string } =>
      typeof e === 'object' && e !== null && (e as { path?: unknown }).path === path
      && typeof (e as { sha256?: unknown }).sha256 === 'string')
    : undefined;
  if (entry === undefined) throw new Error(`libraryAssets: the reader library's manifest names no ${path}`);
  return entry.sha256;
}
