import { configDefaults, defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { swDenylist } from './src/lib/sw-denylist.js';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compressAssets } from './build/compressAssets.js';
import { REACT_SINGLETON } from './vite.react-singleton.js';
import { PDF_ASSETS_INCLUDE } from './vite.pdf-assets.js';

// The listed libraries' chunks (interactive pages design 2026-12-04, the "Offline" row of the table in §3.3). Each listed
// library file is a lazy chunk of its own whose name starts with this prefix, because the module that reads it is named
// so, as the PDF assets' chunk takes its name from its module. The service worker's two rules below match these chunks by
// the `/assets/listed-lib-*.js` pattern, and no other built asset has such a name: they are not precached (an install does
// not grow by megabytes it may never use), and once loaded they are answered cache first under their hashed names. With
// no such chunk in the build, both rules match nothing.
const LISTED_CHUNK_PREFIX = 'listed-lib-';

// The worker bundle resolves `decode-named-character-reference` (reached through
// remark-gfm and micromark) to its plain `index.js`, never its `browser` entry,
// `index.dom.js`, which decodes through `document.createElement` at module load.
// A worker has no `document`, so that entry throws before the worker can answer,
// and every parse sent to it ends `worker-failed` (review 408, F1). Vite 8 has no
// worker-scoped `resolve.conditions` (its worker config takes `format`, `plugins`
// and `rolldownOptions`, and a worker plugin's `config` hook is overridden by the
// main resolved config), so this plugin, given only to `worker.plugins`, maps the
// one package; the main-thread bundle keeps its `browser` entry. The built chunk
// is loaded with no `document` by test/markdown-worker-built.test.ts.
function workerSafeEntries(): Plugin {
  return {
    name: 'ccrc-worker-safe-entries',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source !== 'decode-named-character-reference') return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved?.id.endsWith('/index.dom.js')) return null;
      return { ...resolved, id: resolved.id.slice(0, -'index.dom.js'.length) + 'index.js' };
    },
  };
}

// The dev server does not bundle the worker: it serves the worker's modules from
// the main graph, whose pre-bundled dependencies take the `browser` entry, so
// `vite dev` would answer every chat message over 4 KiB as plain text. Under
// `serve` only, and never under vitest (whose jsdom main thread keeps the entry a
// browser ships), the package is aliased to its plain entry for both threads.
// Node's resolution of the bare name takes its `default` export, `index.js`.
// Pinned by test/markdown-worker-dev.test.ts, which starts the dev server.
function devWorkerSafeEntries(): Plugin {
  return {
    name: 'ccrc-dev-worker-safe-entries',
    apply: (_config, env) => env.command === 'serve' && process.env['VITEST'] === undefined,
    config: () => ({
      resolve: {
        alias: [{
          find: /^decode-named-character-reference$/,
          replacement: createRequire(import.meta.url).resolve('decode-named-character-reference'),
        }],
      },
    }),
  };
}

// Brotli and gzip copies of the scripts, stylesheets and SVGs under assets/, written beside them once the bundle is on
// disk (build/compressAssets.ts); the server sends the copy a browser accepts (server/src/pwaStatic.ts). Build only.
// It runs in `writeBundle`, which ends before any `closeBundle` begins, so the service worker VitePWA generates in its
// `closeBundle` is always made with the copies on disk, and `globPatterns` below, which names no `.br` or `.gz`, is
// what keeps them out of its precache. Pinned by test/compress-assets.test.ts and test/reader-built.test.ts.
function precompressAssets(): Plugin {
  let assetsDir = '';
  let info: (message: string) => void = () => undefined;
  return {
    name: 'ccrc-precompress-assets',
    apply: 'build',
    configResolved(config) {
      assetsDir = config.build.assetsDir;
      info = (message) => config.logger.info(message);
    },
    writeBundle(output) {
      if (output.dir === undefined) throw new Error('ccrc-precompress-assets: the build has no output directory');
      const started = performance.now();
      const files = compressAssets(path.join(output.dir, assetsDir));
      const written = files.flatMap((f) => [f.br, f.gz]).filter((c) => c.kind === 'written').length;
      info(`precompress: ${files.length} files under ${assetsDir}/, ${written} copies written, `
        + `${Math.round(performance.now() - started)} ms`);
    },
  };
}

// The PWA plugin's post-order `transformIndexHtml` adds the web manifest link to every HTML entry, the review page's
// too. That page is a separate document with no service worker and a policy (`default-src 'none'`) that refuses the
// manifest fetch, and its lab mode makes no request at all (draft review X3 R2.1), so the link is taken back out of
// `review.html` only. The PWA plugin is itself `enforce: 'post'` with a `post`-order hook, so this one is too and is
// listed after it, which is what makes it run last. Pinned by test/review-built.test.ts.
function reviewPageWithoutManifest(): Plugin {
  return {
    name: 'ccrc-review-page-without-manifest',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => (path.basename(ctx.filename) === 'review.html'
        ? html.replace(/<link\b[^>]*\brel="manifest"[^>]*>\s*/g, '') : html),
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // The PDF frame's CMaps and standard fonts, inlined as base64 (vite.pdf-assets.ts says why).
  assetsInclude: [...PDF_ASSETS_INCLUDE],
  // ONE REACT, ALWAYS: the three lists live in vite.react-singleton.ts, whose header holds the rule (and
  // vitest.browser.config.ts reads the same module). Only pwa's own `@` alias is stated here.
  resolve: {
    dedupe: [...REACT_SINGLETON.dedupe],
    alias: {
      // `@/…` RESOLVES INTO `@overlord/ui`'s SOURCE, not into pwa's. shadcn's CLI
      // writes `@/lib/utils`-style imports into whatever `components.json`
      // points at, and `components.json` lives in `ui/` because that is where
      // a pasted component belongs. pwa compiles ui's source directly
      // (`exports['.']` is `src/index.ts`), so pwa's bundler has to resolve
      // the alias too or the pasted file builds nowhere.
      //
      // ONE MEANING, THREE RESOLVERS: this alias, `ui/vite.config.ts`'s, and
      // `ui/tsconfig.json`'s `paths`. `pwa/test/shadcn-alias.test.ts` pins
      // that the three agree — the same seam `shared/models`' twins taught
      // this branch, where `tsc` and the bundle read different files and the
      // type check passed on a binding that was `undefined` at runtime.
      '@': fileURLToPath(new URL('../ui/src', import.meta.url)),
      ...REACT_SINGLETON.alias,
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    devWorkerSafeEntries(),
    precompressAssets(),
    // Installable PWA. Updates apply themselves — main.tsx also drives periodic
    // update CHECKS, because a never-navigating SPA otherwise never asks.
    VitePWA({
      // autoUpdate: a new deploy's worker skip-waits + claims clients — no
      // stuck-on-old-bundle (the 'prompt' default needed a full app close to
      // swap). Right for a single-user control app that should always run the
      // latest. The page's reload onto it waits for the next move between
      // screens, never in the first 15 s back: main.tsx hands registerSW an
      // onNeedReload that only marks it pending (console speed, Task C3).
      registerType: 'autoUpdate',
      manifest: {
        // The app's name and its message (the rebrand to Overlord, design 2026-11-29 §4.1). `start_url` and `scope` never
        // change, so an installed app stays the same app; the icons stay as they are (§2.4).
        name: 'Overlord',
        short_name: 'Overlord',
        description: 'The ultimate tool for an agentic solo developer.',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        // --bg-page (dark, tokens.css) — the install splash and window chrome
        // match the app's glass. The app is dark-first; light is an in-app
        // [data-theme] override, so the manifest stays dark.
        background_color: '#0B0D0C',
        theme_color: '#0B0D0C',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precache the app shell only: JS/CSS/HTML + icons + manifest + the
        // self-hosted Geist pair (woff2, D-5095), so an installed client's offline
        // second launch renders Geist rather than the system faces behind it
        // (test/fonts-built.test.ts reads the emitted sw.js). Server
        // state must never be cached — /api and /ws are explicitly
        // network-only (and navigations to them never fall back to the shell).
        //
        // CO-TENANTS ARE A BUILD-TIME KNOB, not a built-in list. A box may put
        // a wiki at `/wiki` and a preview at `/fleet` behind the same proxy; a
        // stranger's install has neither, and baking those paths in would ship
        // one operator's reverse-proxy layout inside everybody's service worker.
        // The box that has co-tenants sets CCRC_SW_DENYLIST on the deploying
        // machine — see deploy/deploy.sh's header. An entry covering `/docs`,
        // ccrc's own Docs pages, fails the build (src/lib/sw-denylist.ts).
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff2}'],
        // The reader frame's Mermaid script is far over workbox's 2 MiB precache ceiling, which makes the build throw.
        // It is not precached: it loads on demand, only for a document the Mermaid gate lets in (A9, M8.14; the
        // precache exclusion is the W8a plan's refinement (i)).
        // The PDF frame's assets (pdf.js's viewer and parser, its standard fonts and CMaps: X2 P3) are one chunk of about
        // 4.4 MB, also over that ceiling. They load on demand, only when a PDF page opens, so they are not precached.
        // The draft review page is not precached either: an installed client would then answer `/review` from a cached
        // copy that carries none of the page's response headers (X3 R2.1; test/review-built.test.ts).
        // The listed libraries' chunks are not precached either: they load only for a page that names one, and the runtime
        // rule below keeps each once it has loaded.
        globIgnores: ['**/mermaid.frame-*.js', `**/${LISTED_CHUNK_PREFIX}*.js`, '**/pdfAssets-*.js', 'review.html'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: swDenylist(process.env['CCRC_SW_DENYLIST']),
        // Web Push handlers (push + notificationclick) live in public/push-sw.js
        // and are pulled into the generated worker.
        importScripts: ['/push-sw.js'],
        runtimeCaching: [
          { urlPattern: /\/(?:api|ws)\//, handler: 'NetworkOnly' },
          // A listed library's chunk, cache first: its name carries its content hash, so a cached copy is never stale.
          // Only a real script is kept. The server now answers a missing /assets address with a 404, which this check
          // refuses; the check stays as a guard, because cache first never asks again, so anything but a script kept under
          // a chunk's address would stay there for good.
          // The check is written into the generated worker as text, so it reads nothing outside itself.
          {
            urlPattern: new RegExp(`/assets/${LISTED_CHUNK_PREFIX}[\\w.-]+\\.js$`),
            handler: 'CacheFirst',
            options: {
              cacheName: 'listed-libraries',
              expiration: { maxEntries: 32 },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) =>
                    response.status === 200 && /javascript/i.test(response.headers.get('content-type') || '')
                      ? response
                      : null,
                },
              ],
            },
          },
        ],
      },
    }),
    reviewPageWithoutManifest(),
  ],
  // The Markdown parse worker (src/lib/markdownWorker.ts, spawned by
  // src/lib/markdownRunner.ts) is bundled as an ES module worker, with its own
  // resolution of one package (workerSafeEntries, above).
  worker: { format: 'es', plugins: () => [workerSafeEntries()] },
  // The built shell lands inside the server package: ccrc-server statically
  // serves dist-pwa/ at / with SPA fallback (server.ts findPwaRoot).
  build: {
    outDir: '../server/dist-pwa',
    emptyOutDir: true,
    // Two documents: the shell, under its own key so its entry chunk and sheet keep their `assets/index-*` names
    // (test/fonts-built.test.ts matches them), and the draft review page, a fixed page with no React that the server
    // sends from its own route under its own header policy (X3 R2.1; test/review-built.test.ts).
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        review: fileURLToPath(new URL('./review.html', import.meta.url)),
      },
    },
  },
  server: {
    // pwa has no workspace root above it, so the dev server and vitest would allow pwa/ alone, and @overlord/ui resolves
    // through its symlink to ../ui: a `?raw` read of its stylesheets (docs/export/stylesheet.ts) is refused outside
    // the allow list. Setting `allow` replaces the default, so '.' keeps pwa's own root. The production build is not
    // affected.
    fs: { allow: ['.', '../ui'] },
    // Dev proxy to a local ccrc-server (run with CCRC_HOME at a fixture tree).
    proxy: {
      '/api': { target: 'http://127.0.0.1:7788', changeOrigin: true },
      '/ws': { target: 'http://127.0.0.1:7788', changeOrigin: true, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    // Vitest otherwise turns a `.css?raw` import into an empty string, so the reader's stylesheet text (and the
    // test that hashes it against the manifest) needs the real bytes. Only the `?raw` form is let through.
    css: { include: [/\.css\?raw$/] },
    setupFiles: ['./test/setup.ts'],
    // The real-browser leg (browser/**, driven by vitest.browser.config.ts and CI's `browser (pwa)` job) needs a
    // Chrome; the hermetic run never does. vitest's default include would collect browser/*.browser.test.ts, so it
    // is excluded here, beside vitest's own defaults. Pinned by test/browser-leg.test.ts.
    exclude: [...configDefaults.exclude, 'browser/**'],
    // Type-level tests (*.test-d.tsx) run as part of `vitest run`. Props here
    // are contracts — a widening like Sheet's ReactNode eyebrow is invisible at
    // runtime, so without this the only thing that catches a revert is a
    // separate `tsc --noEmit` nobody is obliged to run.
    typecheck: { enabled: true },
    // Vitest externalises anything under node_modules and lets NODE resolve it,
    // which walks past `resolve.alias` entirely. vaul then loads
    // ui/node_modules/react and every sheet test dies on a second React
    // instance. Inlining routes both through vite's pipeline, where the alias
    // above applies. The app BUILD never needed this — it bundles everything,
    // so the alias already held there.
    server: { deps: { inline: [...REACT_SINGLETON.inline] } },
  },
});
