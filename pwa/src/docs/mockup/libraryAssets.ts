// The listed libraries' bytes, as inert strings (interactive pages plan, wave LIB-1, Task LIB.1; design 2026-12-04 §3.3).
// Ring L3 adapter: it reads texts and runs nothing. Each listed file is read through its own small module under `./listed/`,
// named in the literal argument of one `import()`, so each is its own lazily loaded chunk and only the files a page names
// are loaded; no entry chunk reaches one (`pwa/test/mockup-libraries-built.test.ts`). The module's file name gives the chunk
// its name, and every one starts with the one prefix `pwa/vite.config.ts` names (`listed-lib-`), as `pdfAssets.ts` names the
// PDF assets' chunk: the service worker does not precache those chunks (its `globIgnores`), and one cache-first rule keeps
// each once it has loaded. The config reads nothing from here, so it stands on its own.
//
// three.js, Chart.js and D3 do not export these build files through their packages' `exports`, so each module names its file
// by its path under the project root's `node_modules` (the form `pwa/src/docs/pdf/pdfAssets.ts` uses for pdf.js's fonts).
// Mermaid's module build comes through the reader library's `./assets/*` export in `./listed/listed-lib-mermaid.ts`, and the
// library's manifest in this file (`pwa/test/docs-scans.test.ts`'s `LIBRARY_HOMES`).
import type { ListedFile } from './libraries';

type RawText = Promise<{ readonly default: string }>;

/** One literal `import()` per listed file, keyed by the row's `file`. */
const LOADERS: Readonly<Record<string, () => RawText>> = {
  'build/three.core.min.js': () => import('./listed/listed-lib-three-core'),
  'build/three.module.min.js': () => import('./listed/listed-lib-three-module'),
  'build/three.webgpu.min.js': () => import('./listed/listed-lib-three-webgpu'),
  'build/three.tsl.min.js': () => import('./listed/listed-lib-three-tsl'),
  'examples/jsm/controls/OrbitControls.js': () => import('./listed/listed-lib-three-orbit-controls'),
  'examples/jsm/loaders/GLTFLoader.js': () => import('./listed/listed-lib-three-gltf-loader'),
  'examples/jsm/utils/BufferGeometryUtils.js': () => import('./listed/listed-lib-three-buffer-geometry-utils'),
  'examples/jsm/utils/SkeletonUtils.js': () => import('./listed/listed-lib-three-skeleton-utils'),
  'dist/chart.umd.min.js': () => import('./listed/listed-lib-chart'),
  'dist/d3.min.js': () => import('./listed/listed-lib-d3'),
  'mermaid/mermaid.mjs': () => import('./listed/listed-lib-mermaid'),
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
