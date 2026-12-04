# Wave 99: interactive HTML pages, the design (task note)

Run 4968, ticket `x5-n1-interactive-pages-design`. A design wave: it writes
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` and this note, and no code, plan or ledger edit.
Base `main` `4a4a766ea8`. No deviation number was issued or used; the spec's §7.3 names the approved rows it departs from,
for a later plan to number.

Nothing changes for a person yet.

## What the ledger should learn

- **The operator's two rulings are recorded in the spec's "Agreed"**, in their words: levels 1 (richer display) and 2
  (memory) now, level 3 later (2026-12-03); the walls frame, approved libraries and a two-call helper stored by the console
  per page, no new address (2026-12-04).
- **The carrier is the walls frame.** The artifact tier stays as built; its memory is Later, on the operator's ask (open
  choice Q4).
- **Four listed libraries**, exact versions: three.js 0.185.1 (MIT), Chart.js 4.6.2 (MIT), D3 7.9.2 (ISC), Mermaid
  12.1.0 (MIT, the reader library's existing build). Named by their public CDN address, substituted with shipped,
  hash-checked bytes inside the console.
- **One policy widening, argued:** `connect-src data: blob:`, only on a page that loads three.js, by a builder beside
  `mockupCsp`; `MOCKUP_CSP` itself unchanged.
- **Page memory** is a `coord.db` table, `docs_page_memory`, with one writer in the Docs context
  (`server/src/docs/pageMemoryStore.ts`), four doors in the docs plugin (session-gated when armed, working while dark
  with `flag-off`; the outside-folder twins never dark), and limits of 64 KiB a value, 256 KiB and 1 000 keys a page,
  4 MiB a project, 64 MiB a box.
- **The channel** is one transferred port into a scripted walls frame, owned by one file
  (`pwa/src/docs/mockup/memoryPort.ts`), with `ready` and `save` in, `saved` and `refused` out, and no read op: values
  reach the frame only in its seed. The no-window-listener rule is unchanged.
- **Waves proposed:** L1 libraries and M1 store side by side, then M2 the crossing, then L3 the authors' page
  (`docs/conventions/interactive-pages.md`) and lab rows IP-L1 to IP-L4. Server box only; the fleet box gains nothing.
- **Open choices for the operator:** Q1 branch views keep their own memory (recommended); Q2 a page you ran once runs
  again (recommended); Q3 the library list as proposed (recommended); Q4 artifact-tier memory later (recommended).

## What was measured (2026-12-04)

- **The pages.** The 16 HTML files in the six doc sections of every project under the projects root on the fleet box,
  read only, by text search: three.js 0.185.1 from jsDelivr in 12 references, 0.170.0 in 2, Mermaid 12.1.0 in 4;
  `OrbitControls` and `GLTFLoader` imported 5 times each; `localStorage.getItem` and `setItem` in 4 pages; 5 import maps.
  In this repository alone, 70 tracked HTML files name one CDN library: Mermaid 12.1.0, once.
- **The walls, in a browser.** A scratch page outside the tree, run through the fleet test wrapper with the installed
  Chromium 153 headless build (the shared cache's `chromium_headless_shell-1243`, given by path to an existing
  Playwright install; nothing installed). Parent with `frame-src 'none'`; `srcdoc` frame, sandbox `allow-scripts`, the
  `csp` attribute and the meta both `MOCKUP_CSP`. Under today's policy: canvas, WebGL and WebGL2, inline modules, import
  maps to `data:` modules, `data:` workers (classic and module) all work; `localStorage`, `sessionStorage` and
  `document.cookie` throw `SecurityError`; `eval`, `new Function`, WebAssembly, `blob:` workers and imports, and `fetch` of
  `data:`, `blob:` or the network are refused. `Object.defineProperty(window, 'localStorage', …)` replaces it for the bare
  name too. Adding `connect-src data: blob:` makes `fetch` of `data:` and `blob:` work, while the network and a `blob:`
  URL the parent made stay refused. Adding `worker-src blob:` breaks `data:` workers. The parent's storage quota read
  10 GiB.
- **Unmeasured.** WebKit (did not launch with the Playwright build at hand) and Firefox (not installed): lab row IP-L1.
  Whether the artifact tier is set up on the live box: its files are on the server box, which was not operated, and this
  fleet box holds no Caddyfile.
- **The libraries.** Read from the public registry and CDN into scratch: sizes raw and `gzip -9` as in the spec's §1.3;
  licences from each package's metadata and licence file. Read in source: `GLTFLoader` reads textures by `fetch` of a
  `blob:` URL and buffers by `fetch`; d3-dsv's `csvParse` and `tsvParse` use `new Function`; Chart.js and three.js builds
  hold no `eval` or `new Function`.
- **The store's neighbours.** `main` holds 158 `coord.db` migration entries; the Docs settings (`docs_settings`, entry
  131) and the section comments (`doc_comments`, entry 148) are the precedent for a Docs table there.

## Checks before the push

The anchor, citation and deviation reference checks and the layout guard's test, through the fleet test wrapper, one file
at a time. The Mermaid figures were checked by eye for syntax; they are unchecked on the rendered page.
