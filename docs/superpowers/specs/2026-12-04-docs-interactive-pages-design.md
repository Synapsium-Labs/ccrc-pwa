# Interactive HTML pages in the Docs reader: approved libraries and page memory

**Spec** · 2026-12-04 · Status: Proposed, revised after its first review · Owner: native Docs reader programme, wave 99 ·
Linear: none · Related:
`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`,
`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md`,
`docs/superpowers/specs/2026-11-19-native-docs-html-artifacts-design.md`,
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`,
`docs/superpowers/specs/2026-11-07-native-docs-reader-completion-design.md`,
`docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`,
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`

## In short

- **What you get.** An HTML page in the Docs reader can draw charts, diagrams and 3D scenes with a short list of
  well-known libraries, and it can remember what you did in it: ticks, settings, notes. What it remembers is kept by
  the console against that one page, so it is there when you open the same page on your phone or on your desktop. The
  page opens in place, as today, at the same address. Nothing new is set up on the box.
- **What stays walled.** The page still runs in the frame it runs in today. It cannot reach the console, your sessions
  or another page's memory. Its requests cannot reach the internet: `fetch`, images, sockets and the like are refused
  unless you confirm Load external for a host, as today, and the libraries ship with the console.
- **A gap that is there today, stated.** Measured for this revision: a page whose scripts run can open a **peer
  connection** (WebRTC) to a host it names and send data that way. That is true of every scripted page on the console
  today. The browser's policy directive meant to block it is not recognised by the test browser, so nothing in this
  design closes it. Memory adds what the page remembers to what such a page could send. Whether memory goes ahead with
  that stated, or waits, is your choice (Q6).
- **Where you control it.** A page that remembers says so under its view, with Clear. A "Pages that remember" card in
  Settings › Integrations, beside the Docs cards, lists every page that remembers something, with its size and when it
  last saved, and clears one page or all of them. A page you loaded an outside host on gets no memory on that opening.
- **How it works, in one breath.** The four libraries (three.js, Chart.js, D3, Mermaid) are pinned files in the
  console's build, loaded only when a page names one by its public address. The page's memory is two tables in the
  server's database with one writer. The page receives its values inside the frame when it opens, and sends changes
  over one checked port that a worker of the console's own holds, so a flood of messages never stalls the console. The
  console, never the page, decides which page a value belongs to.
- **What waits on you.** Six choices in "Where things stand", each with a recommendation: branch views keep their own
  memory; a page runs its scripts only when you tap, as today; the library list as proposed; memory for the artifact
  tier later; one narrow policy widening for three.js models, which an earlier ruling of yours said never; and memory
  with the peer-connection gap stated, or held until a wall exists.

## 1. Context

This section states your rulings, what exists today, what was measured for this design, and the boundaries that do not
move.

### 1.1 Your rulings

| Date | Ruling, in your words | What it settles here |
|---|---|---|
| 2026-10-13 | Share and export, decision 2: "Vendoring a diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened." | Its first half is superseded by the ruling of 2026-12-04 ("the approved libraries"). Its second half stands until you rule on Q5: this design widens nothing unless you say so |
| 2026-12-03 | "I'm tired of only being able to look at .md files, I'd rather be able to look at html files with all the bells and whistles and be able to interact with them." Of three levels offered: "do 1 and 2 now, we can do 3 later" | Level 1, richer display: scripts and an approved list of well-known libraries, no data in or out. Level 2, memory: the page remembers what you did in it, kept per page. Level 3, a read-only view of fleet or programme state, is Later |
| 2026-12-04 | The page stays walled off, gets the approved libraries and one small built-in helper, "save this value" and "read this value", stored by the console against that one page, so it follows you between phone and desktop; the page reaches nothing else; no new address for you to run | The carrier (§2), the helper (§4), the store (§6), the channel (§7); and, from "the page reaches nothing else", the outside-host rule (§5.3) |

### 1.2 What exists

| Piece | Today | Source |
|---|---|---|
| The walls frame | An HTML leaf renders in a `srcdoc` frame, sandbox `""` until you tap Run scripts and then exactly `allow-scripts`, under `MOCKUP_CSP`, with the page's sibling files inlined (64 assets, 5 MiB) and a fetch shim for relative `fetch`; Load external adds a confirmed origin to four directives. The Run scripts choice is never remembered | `pwa/src/docs/MockupFrame.tsx`, `pwa/src/docs/mockup/policy.ts#MOCKUP_CSP`, `mockup/shim.ts`, parity spec §4.8, base spec §5.6.5 |
| The artifact tier | A page opened as an artifact runs on two names of its own, outside the console's site, with a capability URL. It needs `ccrc expose artifacts` and two more public names | HTML artifacts spec §2, §3; `server/src/docs/routes.ts#registerDocsArtifactRoutes` |
| The reader frame's store | The Markdown reader frame writes reading state over its port (`store.set`) into the console's localStorage, per device, and the value only ever returns as seed data | rich-docs spec §4.4 `store.set` row, G7 |
| Channels | No message crosses between the walls frame and the console, either way, and the console holds no window `message` listener (§7.1 counts where this is said) | base spec §5.6.1; rich-docs §4.4, A1, A2b |
| Docs data in `coord.db` | One console-wide Docs settings row (`docs_settings`) and the section comments (`doc_comments`); the comments' one writer is `server/src/coord/docCommentsStore.ts`, context C5 | `server/src/coord/schema.ts` entries 131 and 148 |
| Which commit a read is on | Every committed read of a page answers `onRef`: whether its commit is contained in the ref it was served from (`contains`, `not-contained` or `unmeasured`, never a guess) | `on_ref` in `ccd/ccd`; `shared/docs.ts` (`onRef`) |

### 1.3 What was measured for this design (2026-12-04)

**The pages.** Every HTML file in the six doc sections of every project under the projects root on the fleet box, read
only: 16 pages. Counted by text search of each page.

| What the pages use | Pages or references |
|---|---|
| three.js 0.185.1 from jsDelivr (`build/three.webgpu.js`, `build/three.tsl.js`, `examples/jsm/` addons) | 12 references |
| three.js 0.170.0 from jsDelivr | 2 references |
| Mermaid 12.1.0 from jsDelivr | 4 references |
| three.js addons imported: `controls/OrbitControls.js`, `loaders/GLTFLoader.js` | 5 each |
| `localStorage.getItem` and `setItem` | 3 pages; a fourth names `localStorage` another way |
| Import maps; module scripts | 5; 15 |
| `getContext('2d')`; `WebGLRenderer` | 3; 2 |

**The walls, in a browser.** A scratch page outside the tree, run in the installed test browser (Chromium 153: the
headless shell and the full build already in the shared browser cache, used through an existing Playwright install;
nothing installed). The parent page carried the shell's `frame-src 'none'`; the frame was a `srcdoc` with sandbox
exactly `allow-scripts`, the `csp` attribute and the meta both `MOCKUP_CSP`. WebKit did not launch with the Playwright
build at hand and Firefox is not installed, so both are **unmeasured** and become lab rows (§10).

| Probe | Under today's `MOCKUP_CSP` | With `connect-src data: blob:` added |
|---|---|---|
| 2D canvas draw and read back; `toDataURL` | Works | Works |
| WebGL, WebGL2, `OffscreenCanvas`; `navigator.gpu` present | Works | Works |
| Inline `<script type="module">`; import map entry to a `data:` module; `import()` of `data:` | Works | Works |
| Worker from a `data:` URL, classic and module | Works (`worker-src` falls back to `script-src`, which has `data:`) | Works |
| Worker or `import()` from a `blob:` URL | Refused | Refused |
| `eval`, `new Function` | Refused | Refused |
| WebAssembly compile | Refused | Refused |
| `fetch` of a `data:` or `blob:` URL | Refused | **Works** |
| `fetch` to the network | Refused | Refused |
| `fetch` or `<img>` of a `blob:` URL the console made | Refused | Refused |
| `localStorage`, `sessionStorage`, `document.cookie` | Throw `SecurityError` (opaque origin) | Same |
| `Object.defineProperty(window, 'localStorage', …)` then bare `localStorage.setItem` | Works: the replacement answers both the bare name and `window.localStorage` | Same |
| A peer connection (`RTCPeerConnection`) to a `stun:` and a `turn:` address the page names | **Works**: UDP packets reach the named host | Same |

Two side findings: adding `worker-src blob:` would break today's `data:` workers, because `worker-src` then stops falling
back to `script-src`; and a page's console-side storage quota on this browser read 10 GiB, so device storage is not the
constraint for anything here.

**Peer connections, and the directive meant to block them.** Measured for this revision, in both Chromium 153 builds,
with a UDP listener standing in for the named host. CSP Level 3 defines `webrtc 'block'`; it was added to the frame's
policy in each way the walls deliver a policy.

| Where `webrtc 'block'` was put | A peer connection made by the page | Made from a `srcdoc` frame nested inside the page, after the page deleted `RTCPeerConnection` from its own window |
|---|---|---|
| Nowhere (today) | 9 to 10 UDP packets reached the host | 10 packets |
| The frame's `csp` attribute only | 10 packets | 10 packets |
| The frame's meta only | 10 packets | 10 packets |
| Both | 10 packets | 10 packets |
| Both, with `connect-src data: blob:` | 9 to 10 packets | 10 packets |

In every case the browser logged "Unrecognized Content-Security-Policy directive 'webrtc'." The directive does not hold
in this engine. The nested frame shows that deleting the constructor in the page's own realm is not a wall either. HTTP
egress stayed refused throughout. The approved artifacts design already names this ("Major browsers do not put WebRTC's
network traffic under CSP, so a STUN request to a host the page names can carry data"); this design did not, and now
does (§8, T18).

**A flood on the port.** A walls page posting very large messages, as the review measured, with the console's end of
the port held on the console's main thread or by a worker of the console's own that checks size before forwarding
anything. "Longest gap" is the longest pause of a 20 ms timer on the console's main thread.

| Engine | A page that busy-loops 2.5 s | 10 posts of a 200 MiB string, port on the main thread | Same, port held by the worker | 4 posts of a 5-million-object array, main thread | Same, worker |
|---|---|---|---|---|---|
| Chromium 153, full build (the sandboxed frame runs in its own process) | 104 ms | 3.2 s | **103 ms** | 23.7 s | **102 ms** |
| Chromium 153, headless shell (the frame shares the console's thread, even with the isolation feature switched on) | 2.5 s | 6.4 s | 6.5 s | 22.0 s | 25.1 s |

Where the browser isolates the frame, as desktop Chromium does (base spec E10, a gap of 52 ms at most), the worker
keeps the console's main thread free: the work lands on the worker, which drops all 14 oversize messages and forwards
20 small ones. Where it does not, the frame's own thread is the console's thread, and a flood costs what a busy loop
already costs. The phone is unmeasured (§10, IP-L5).

**The libraries.** Files read from the public registry and CDN into scratch, sizes in bytes as served and after
`gzip -9`.

| Library | Version | Licence | Files | Raw | Gzip |
|---|---|---|---|---|---|
| three.js | 0.185.1 | MIT | `build/three.core.min.js` 385 386, `three.module.min.js` 365 552, `three.webgpu.min.js` 667 861, `three.tsl.min.js` 23 676; addons `OrbitControls.js` 40 504, `GLTFLoader.js` 114 959, `BufferGeometryUtils.js` 37 621, `SkeletonUtils.js` 11 535 | 1 647 094 | 424 317 |
| Chart.js | 4.6.2 | MIT | `dist/chart.umd.min.js` | 212 619 | 71 904 |
| D3 | 7.9.2 | ISC | `dist/d3.min.js` | 280 622 | 92 102 |
| Mermaid | 12.1.0 | MIT | `mermaid.mjs`, the module build in the reader library's package. The console build today imports only that package's `mermaid.frame.js`, for the reader frame | 3 748 365 | 1 034 531 |

Read in the sources: three.js's `GLTFLoader` reads embedded textures with `fetch` of a `blob:` URL (`ImageBitmapLoader`)
and buffers with `fetch` (`FileLoader`); D3's `csvParse` and `tsvParse` build a row converter with `new Function`
(d3-dsv), while `csvParseRows` does not. Chart.js and three.js use no `eval` or `new Function`. The public registry is
already ahead of the list: three.js 0.187.0 and Mermaid 12.4.1 are published.

**The artifact tier on the live box: unmeasured.** Its setup lives on the server box (the exposure file and the
Caddyfile), which this design does not operate, and this fleet box holds no Caddyfile. The safe reads that would answer
it are the console's own: whether "Open as artifact" is enabled beside an HTML page, or the availability answer of
`GET /api/docs/artifacts`, which needs your signed-in session.

### 1.4 Boundaries that do not move

| Boundary | Value | Where it is pinned |
|---|---|---|
| The console's origin runs no page code | The page runs in an opaque-origin frame | base spec §5.6; HTML artifacts spec §1.3 |
| Walls sandbox | `""` static, exactly `allow-scripts` scripted | `mockup/policy.ts#MOCKUP_SANDBOX_SCRIPTED` |
| Shell CSP | `frame-src 'none'` | `pwa/index.html` |
| No window `message` listener in `pwa/src` | Kept: the new channel is a transferred port, never a window listener | rich-docs §4.4; `pwa/test/docs-scans.test.ts` |
| `MOCKUP_CSP` | Unchanged. Any widening is a separate builder, and only if you choose it (Q5) | your ruling of 2026-10-13; `mockup/policy.ts` |
| Run scripts is never remembered | Kept, unless you choose otherwise (Q2) | base spec §5.6.5, M5.14 |
| The reader frame | Unchanged: its port, ops, CSP and store | rich-docs §4 |
| The artifact tier | Unchanged | HTML artifacts spec |
| The fleet box | No ccd verb, no grant, no fleet-side file. The one fleet read this design uses is the committed read that exists today | this brief |

### 1.5 Words used here

| Word | Meaning |
|---|---|
| Page | One HTML document in the Docs reader, at one place (§5) |
| View | Which copy of a project the reader shows: the default view (committed, at the default branch) or a branch view (`?ref=<branch>`) |
| Walls frame | The `srcdoc` frame an HTML leaf renders in today |
| Listed library | One of the four libraries of §3, shipped with the console |
| Page memory | The values one page saved, kept by the console |
| Helper | `pageMemory`, the object the walls frame gives a page: `save` and `read` |
| Seed | The values written into the frame's document when it opens |
| Memory port | The one `MessagePort` between the walls frame and the console |
| Port worker | The console's own worker that holds the console's end of the memory port |
| Revision | A page's change counter: one more for every batch that lands and every clear |
| Epoch | A page's clear counter: one more for every clear. A save made before a clear carries the old epoch and is refused |

## 2. The carrier

This section decides where interactive pages run: in the walls frame, in the artifact tier, or both. Your ruling of
2026-12-04 asks for no new address, and the artifact tier needs two more public names at setup, so the walls frame must
carry the outcome on a box without them.

```mermaid
flowchart LR
  OP["You, in the console"] --> LEAF["HTML leaf in the Docs reader"]
  LEAF --> SCAN["Pre-scan and planner<br/>finds listed libraries"]
  SCAN --> LIB[("Listed libraries<br/>shipped with the console")]
  LEAF --> SEED["Seed: the page's values"]
  SEED --> FRAME["Walls frame<br/>opaque origin, allow-scripts"]
  LIB --> FRAME
  FRAME -- "memory port: save only" --> WK["Port worker<br/>size first, then parse"]
  WK --> PORT["Memory port owner<br/>coalesce, send"]
  PORT --> API["Page memory doors"]
  API --> DB[("coord.db<br/>page memory tables")]
  DB -.->|"read at the next open"| SEED
```
*Figure 1. The whole design. Libraries and values both reach the frame as part of the document it opens with. The
only thing that leaves the frame on the port is a save, to one owner that names the page itself. Nothing in the frame
reaches the console's routes or another page, and its requests cannot reach the network; a peer connection can (§8,
T18).*

| Option | What it costs | What it leaves | Chosen |
|---|---|---|---|
| (a) The walls frame carries both levels | One port into a frame that had none (§7), two tables, and, if you choose it, one widening of the frame policy for three.js (§3.5, Q5) | Pages that need WebAssembly, dialogs, windows or more than the walls' budgets still need the artifact tier | **Chosen** |
| (b) The artifact tier carries both | Two more public names and `ccrc expose artifacts` before anything works; a page opens in a new tab | Your ruling: no new address. A box without the tier gets nothing | Rejected |
| (c) Both now | (a) plus a write door reachable from another site, keyed by a capability, beside a listener that today has four read-only routes | A second channel and a second identity rule for one feature | Rejected for now |

**Memory for the artifact tier: later, on your ask.** A page opened as an artifact already runs on a real origin, so the
browser's own storage works there per device, shared by every artifact on the content host (HTML artifacts spec §7,
A13). Giving it the console's store would add a write door the artifact listener answers outside the console's sign-in,
bound to the capability, and a second identity rule. That is its own design. Nothing here blocks it: the store's
identity (§5) already has room for it.

**Where the walls end.** A page that needs WebAssembly, `eval`, dialogs, windows, downloads, assets above 5 MiB or a page
above 2 MiB keeps today's path: the walls show what fits, and "Open as artifact" where the box has that tier.

## 3. The libraries

This section names the short list, how a page asks for a library, how its bytes arrive with nothing fetched from outside,
and what the frame's policy must allow for them.

### 3.1 The list

| Library | Version | Licence | Raw / gzip | Why it earns its place |
|---|---|---|---|---|
| three.js, with `OrbitControls`, `GLTFLoader` and the two utilities it imports | 0.185.1 | MIT | 1 647 094 / 424 317 | 3D: 12 of the references measured; models and orbit views are what the 3D pages do. Both the WebGL build (`three.module`) and the WebGPU build (`three.webgpu`, `three.tsl`) ship, because the pages import both; WebGPU falls back to WebGL2 where no adapter is found |
| Chart.js | 4.6.2 | MIT | 212 619 / 71 904 | Charts: line, bar, pie, scatter and their kin in one file, drawn on a canvas, no `eval` |
| D3 | 7.9.2 | ISC | 280 622 / 92 102 | Everything Chart.js does not draw: custom diagrams, graphs, trees, scales and axes in SVG. Its CSV and TSV object parsers do not work inside the walls (they need `new Function`); `csvParseRows` and JSON do (§9) |
| Mermaid | 12.1.0 | MIT | 3 748 365 / 1 034 531 | Diagrams from text: 4 references measured, at exactly this version. The bytes come from the reader library's package, which the console already depends on at this version, but its module build (`mermaid.mjs`) is **new to the console's build**: today the build imports only `mermaid.frame.js`, for the reader frame |

All four licences are permissive and compatible with this repository's AGPL-3.0, and none is in doubt. The console ships
no third-party notice for any of them today, Mermaid included: wave L1 adds one notices file to the build carrying each
listed library's copyright and licence text, Mermaid's among them.

**Left out, and why.**

| Library | Why not |
|---|---|
| Apache ECharts | Overlaps Chart.js at about four times the size |
| Plotly | Several megabytes for what Chart.js and D3 cover |
| Vega and Vega-Lite | Their expression language needs `eval`, or a separate interpreter package |
| Leaflet and other map libraries | Map tiles come from the network, which the walls refuse |
| three.js's Draco, KTX2 and Basis decoders | They need WebAssembly, which the walls refuse |
| KaTeX | No page measured uses it; a later addition by the update rule (§3.4) |

### 3.2 How a page names one

A page names a listed library by its **public CDN address at the exact listed version**, as it would on any web page:
in a `<script src>`, in an import map, or in an `import`. jsDelivr (`https://cdn.jsdelivr.net/npm/<name>@<version>/<file>`)
and unpkg (`https://unpkg.com/<name>@<version>/<file>`) spellings are both recognised, each file in its `.js` and
`.min.js` spellings.

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/"
} }
</script>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.6.2/dist/chart.umd.min.js"></script>
```

So **the same page works outside the console**: opened from disk or any web server, the browser fetches the same
library from the CDN. Inside the console, the pre-scan recognises the exact address and the planner writes the shipped
bytes in its place. A listed address needs no Load external tap, because nothing leaves the frame for it. Any other
address (another version, another host, a file not in the list) is treated as today: it is an external origin that
Load external offers, and the census says which listed version the console ships when the name matches. A page that
then loads an outside host has no memory on that opening (§5.3).

A page may carry an `integrity` attribute, or an import map's `integrity` entry, for the CDN fetch outside the console;
the authors' page gives the values. Inside, the planner checks the shipped file against its own pinned digest and
removes the `integrity` it replaced, because a `.js` spelling is served by the `.min.js` build, whose digest differs.

```mermaid
flowchart TD
  R["A reference in the page<br/>script src, import map, import"] --> Q{"Exact listed address?<br/>library, version, file"}
  Q -- "yes" --> H{"Shipped bytes load<br/>and match their SHA-256?"}
  H -- "yes" --> I["Written into the frame<br/>as an inline script or a data: module"]
  H -- "no" --> N["Not loaded, with the census line<br/>this library could not be loaded"]
  Q -- "no, a sibling file" --> S["Today's in-walls loader"]
  Q -- "no, another address" --> E["Today's Load external offer<br/>and no memory if it is loaded"]
```
*Figure 2. What the planner does with a reference. Only an exact listed address is substituted, and only with bytes
whose digest matches its pin. Everything else takes today's path, and an outside host loaded on an opening turns that
opening's memory off.*

### 3.3 How the bytes arrive

| Rule | Value |
|---|---|
| Source | The npm packages, at the exact versions above, as dependencies of the PWA (Mermaid: the reader library's package, already a dependency). Never a CDN at build or run time |
| In the build | Each library is its own lazily imported chunk (the reader's Mermaid pattern, `?raw`); for Mermaid that is a second chunk beside `mermaid.frame.js`, from the same package. The build rewrites each library's internal relative imports (three.js's `./three.core.min.js`, the addons' `three` and `../utils/…`) to the names the frame's import map gives them. No library is in the first paint's bundle: a scan pins that no entry chunk reaches a library chunk |
| When it loads | Only when the pre-scan of the page being opened finds a listed address, and only the files that page names |
| Into the frame | A classic script (Chart.js, D3) as inline script text; a module (three.js, Mermaid) as a `data:` module named by the frame's import map. Both are allowed by today's `script-src 'unsafe-inline' data:` |
| Integrity | One definition per file. three.js, Chart.js and D3: a committed table of each file's SHA-256, checked by a test against the installed package bytes. Mermaid: the digests `reader-pin.test.ts` already pins for the reader library's package, which the table names rather than restates. The planner checks the loaded text against the pinned digest before writing it into the frame, as the reader's `mermaid` op checks its build |
| Budget | Library text does not count against the page's 64-asset, 5 MiB budget. The frame's character cap, `MOCKUP_MAX_SRCDOC_CHARS`, is today derived from the page and asset limits only; wave L1 adds two terms to its derivation, never a second literal: the listed files' text, derived from the table, and the seed at its worst case (256 KiB of JSON, which `scriptJson`'s escapes can grow to at most six characters per byte). A three.js page with Mermaid and a full seed at the walls' worst case comes to about 17.5 M characters of frame text, above the 11.2 M the rich-docs lab measured; wave L1 measures render time at that worst case, and if it is over budget the cap stays and such a page answers "too large to run here", with Open as artifact where the box has it |
| Offline | Not precached, so an install does not grow by megabytes it may never use. Today's service worker precaches every `.js` chunk its `globIgnores` does not exclude and has no runtime cache for hashed chunks (`pwa/vite.config.ts`), so wave L1 makes two changes there: the library chunks join `globIgnores`, beside `mermaid.frame-*.js`, and one runtime cache rule answers them cache first under their hashed names. A page opened once online then opens offline. Opened offline before that, the census says "This page needs three.js, which this device has not loaded yet. Open it once while online." |
| Who updates the list | A reviewed pull request, never an automatic bump: new version, new hashes, licence notice, the browser test, and a line in the authors' page (§9). The registry is already ahead of the list (three.js 0.187.0, Mermaid 12.4.1), so a page written today against the newest release names an unlisted version: it meets today's Load external offer for the CDN, and if it is loaded, no memory on that opening (§5.3). The authors' page leads with the listed versions for that reason |

### 3.4 Adding or replacing a library

A library joins the list when a page needs it and it meets every rule: a permissive licence compatible with AGPL-3.0;
it runs under the walls' policy with no further widening, or its widening is argued in §8 the same way and put to you;
it fetches nothing from the network to work; its size is stated. The same pull request adds its row here, its hashes,
its notice and its authors' line.

### 3.5 What the frame's policy must allow

Measured in §1.3. Each row is a capability a listed library uses.

| Capability | Used by | Today | Change |
|---|---|---|---|
| 2D canvas | Chart.js, D3 (canvas mode), three.js textures | Allowed | None |
| WebGL and WebGL2 | three.js | Allowed | None |
| Workers | None of the four needs one; pages may | `data:` workers allowed | None. `worker-src blob:` is not added: measured, it would break `data:` workers |
| Inline module and import map | three.js, Mermaid | Allowed | None |
| `fetch` of `data:` and `blob:` URLs | three.js's `GLTFLoader` (embedded buffers and textures) | Refused | **Only if you choose it (Q5):** `connect-src data: blob:`, only in a frame whose page loads three.js |
| `eval`, `new Function` | D3's CSV object parsers only | Refused | None: left refused, and the authors' page says so |
| WebAssembly | No listed library | Refused | None |

**The one widening, put to you (Q5).** Your ruling of 2026-10-13 says `MOCKUP_CSP` "is never widened". Leaving the
constant alone and widening through a second builder would honour the words and not the ruling, so this design does not
decide it. What was measured:

| `connect-src data: blob:` opens | It does not open (0 network hits, measured) |
|---|---|
| `fetch` and XHR of a `data:` URL, and of a `blob:` URL the frame made itself: bytes the page already holds in memory | `fetch` to any host; `sendBeacon`, `EventSource`, WebSocket; prefetch, preload and `ping`; a network image; service worker registration; `window.open`; a form post; navigation and meta refresh; a `blob:` URL the console made, or a sibling frame's |

It does not touch the peer-connection gap either way (§1.3). Without it, three.js scenes built in code work, and a
model whose buffers or textures are embedded (a `.glb`, or a `.gltf` with `data:` buffers) does not load inside the
walls. If you choose it, it is added by a builder of its own beside `mockupCsp`, only when the planner wrote three.js
into the page, and a test pins both: with three.js the directive is present, without it the policy is byte-identical to
today's. §8 carries its threat row (T15).

## 4. The memory helper, as a page author sees it

This section is the helper's contract: its name, its two calls, what a value may be, the limits, and what a page gets
outside the console.

### 4.1 The calls

```js
// Inside the console's walls frame, pageMemory is defined before the page's first script runs.
const memory = window.pageMemory;

memory.read('checked');                 // the stored value, or undefined. Synchronous.
await memory.save('checked', [1, 4]);   // { ok: true } or { ok: false, why: 'page-full' }
await memory.save('checked', undefined);// removes the key
```

| Call | Waits? | Answers |
|---|---|---|
| `pageMemory.read(key)` | No. The values are already in the frame when the page starts (the seed) | A fresh copy of the newest value: the page's own unanswered save if there is one, else the last value the console confirmed; or `undefined` |
| `pageMemory.save(key, value)` | Returns a promise; the page may ignore it. `read` sees the new value at once | `{ok: true}` once the console has stored it; `{ok: false, why}` if it was refused, and then `read` returns the last confirmed value again |

`save` with `undefined` removes the key. There is no list or clear call: a page that needs a list keeps it under one
key. That keeps the helper to the two calls you asked for.

The helper exists only while the page's scripts run, after you tap Run scripts (or, if you choose Q2's "yes", on a page
you chose to always run). The console reads the page's values for the seed only then, so a page shown with scripts off
costs no read. An opening that has no memory (§5.3) still gets the helper: `read` answers `undefined` and `save`
answers `{ok: false, why: 'no-memory-here'}`, so a page written for memory still runs.

### 4.2 Values and limits

| Rule | Value |
|---|---|
| Key | A string of 1 to 200 characters with no control characters |
| Value | What JSON can carry: a string, a finite number, `true`, `false`, `null`, an array or a plain object of those, at most 32 levels deep. Stored as its JSON text |
| One value | At most 64 KiB as JSON, the reader store's per-value limit |
| One page | At most 256 KiB and 1 000 keys |
| One project | At most 4 MiB, outside folders counted together as one |
| The whole box | At most 64 MiB |
| Rate | The console coalesces a page's saves: the latest value of each key within 500 ms goes in one batch. At most 10 saves a second reach the port; more are refused `too-fast` |
| A value that looks like a password or key | Refused `looks-secret`, as the Docs settings door refuses one: the console's answer mask would alter it on the way back, and a page has no business keeping one |

**What the page is told at a limit.** `why` is one of a closed set, each with the sentence the console shows under the
page when it happens:

| `why` | Sentence under the page |
|---|---|
| `value-too-large` | "This page tried to keep a value larger than 64 KB. It was not kept." |
| `page-full` | "This page has used all of its room (256 KB). Clear it to keep more." |
| `project-full` | "Pages in this project have used all of their room (4 MB). Clear some under Settings › Integrations › Pages that remember." |
| `box-full` | "Pages on this console have used all of their room. Clear some under Settings › Integrations › Pages that remember." |
| `too-fast` | (No sentence; the page is told.) |
| `looks-secret` | "This page tried to keep something that looks like a password or key. It was not kept." |
| `changed-elsewhere` | "This page changed on another device. Reload to see it; this change was not kept." with Reload |
| `cleared-elsewhere` | "What this page remembered was cleared. Reload to start again; this change was not kept." with Reload |
| `not-kept-here` | "Changes are not kept on an earlier version of a page." |
| `no-memory-here` | The sentence of §5.3 that says why this opening has no memory |
| `not-saved` | "This page's last change was not saved. It will be tried again while the page is open." |

The page-side limits (`value-too-large`, `page-full`, `too-fast`) are checked in the frame too, so the promise answers at
once; the console checks them again, because the frame is not trusted.

### 4.3 Existing pages, unchanged

Three of the sixteen pages measured already call `localStorage.getItem` and `setItem`, which throw inside the walls
today, and a fourth names `localStorage` another way. Two shapes were weighed:

| Option | For | Against | Chosen |
|---|---|---|---|
| (a) The helper only | One small contract | Every existing page must be rewritten; a page written for the web does not work | Rejected alone |
| (b) Answer `localStorage` from the preloaded copy | Existing pages work unchanged; the page is still a normal web page outside | `localStorage` is synchronous and holds strings only, so a refusal arrives after the call returned | Rejected alone |
| (c) The helper is the one mechanism, and `localStorage` is answered by it | Both of the above; one store, one set of limits | The `localStorage` face reports a late refusal only under the page, never to the page's own call | **Chosen** |

Measured: replacing `window.localStorage` with `Object.defineProperty` inside the frame works, and a page's bare
`localStorage` then reaches the replacement (§1.3). The replacement's `getItem`, `setItem`, `removeItem`, `clear`, `key`
and `length` read and write the same values as the helper, as strings; `setItem` throws `QuotaExceededError` at once for
a frame-side limit, as browsers do. `sessionStorage` is answered by a copy that lives for the visit and is never saved.
IndexedDB and cookies are not answered; they fail as today.

### 4.4 Outside the console

Outside the console `window.pageMemory` does not exist and `localStorage` is the browser's own. A page that uses
`localStorage` needs nothing more. A page that uses the helper starts with one line from the authors' page (§9):

```js
const memory = window.pageMemory ?? {
  read: (k) => { const t = localStorage.getItem(k); return t === null ? undefined : JSON.parse(t); },
  save: async (k, v) => { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return { ok: true }; },
};
```

## 5. Which page a value belongs to

This section decides the page's identity: what makes two openings the same page, when an opening gets memory at all,
and what happens when a name is reused. The console decides it from the address it already parsed and the read it
already made, never from anything the page says.

```mermaid
flowchart TD
  A["The console opens an HTML leaf<br/>with scripts running"] --> X{"An outside host loaded<br/>on this opening?"}
  X -- "yes" --> Z["No seed and no port"]
  X -- "no" --> B{"Project or<br/>outside folder?"}
  B -- "outside folder" --> F["scope: folder label and path digest<br/>view: -"]
  B -- "project" --> C{"Which view?"}
  C -- "default view" --> D["view: :default"]
  C -- "?ref=b, the default branch's own name included" --> E["view: refs/heads/b"]
  C -- "an earlier version, a tag or a commit" --> G{"The read's onRef<br/>for the view it was served from"}
  G -- "contains" --> H["that view's values<br/>read only"]
  G -- "not-contained or unmeasured" --> Z
  E --> AN{"The view's anchor commit<br/>still on the branch?"}
  AN -- "yes, or nothing kept yet" --> K["Page key: scope, view, section, path"]
  AN -- "no, or unmeasured" --> Z
  D --> K
  F --> K
  H --> K
```
*Figure 3. How the console names a page, and when an opening gets no memory. The key is built from the route and the
read, so a page cannot claim another page's name. No branch name can spell the default view's key, and an earlier
version is seeded only when its commit is measured on that view's ref.*

### 5.1 The page key

| Part | Spelling | Why |
|---|---|---|
| Scope | The project's directory name; for an outside folder `folder:<label>@<digest>`, the digest the first 16 hex characters of the SHA-256 of the folder's registered absolute path | A label removed and added again for another folder is another scope; the same folder added again finds its memory |
| View, default | `:default` | The bare-branch grammar (`DOCS_BARE_REF_RE_BODY`) never admits `:`, so no branch name can spell it. A branch called `default` is `refs/heads/default` |
| View, branch | `refs/heads/<b>`, built from the branch the read resolved, whether it served the local branch or the origin one; never `origin/<b>` or the name as typed | One spelling per branch view. `?ref=<the default branch's own name>` is a branch view like any other (`refs/heads/main`, say), with memory separate from `:default`: a ref view can show uncommitted drafts, so it is not the reviewed page |
| View, outside folder | `-` | An outside folder has no views |
| Section, path | The doc section slug and the path inside it, as the route parsed them (`-` for an outside folder's section) | A page's place is the one thing every opening agrees on |

### 5.2 The cases

| Case | Decision | Why |
|---|---|---|
| A branch view (`?ref=<branch>`) | Its own memory, separate from the default view's (open choice Q1) | A branch's copy of a page is text a session wrote and nobody reviewed. If it shared the default view's memory, a branch could read and overwrite what you kept in the reviewed page |
| An earlier version (`at=<commit>`, or a `?ref=` naming a tag or a commit, which the reader rewrites to one) | Seeded with the values of the view it was served from only when that read's own `onRef` answered `contains`; saves refused `not-kept-here`. `not-contained` or `unmeasured`: no memory (§5.3) | A commit on no branch, or on a hostile branch, is code nobody reviewed; it must not read what the reviewed page keeps. The read already measures this, so no new fleet call is made |
| A branch name reused | Each branch view's memory records an **anchor**: the commit the branch view was served at when its first value was kept. At a later opening the console asks the committed read it already has for that page at the anchor commit on the branch's ref, and seeds only on `contains`. A branch deleted and made again from elsewhere, or rewritten past the anchor, gets no memory, and the bar says why; Clear starts it afresh | A later workspace that takes an old branch name must not read what was kept on the earlier one |
| A folder label reused | Covered by the scope's digest (§5.1) | As above |
| A file deleted and made again at the same path | Same key. On the default view both copies were reviewed and merged; on a branch view the anchor rule above applies | Stated as a residual (§8, T19): a page made again reads what the earlier page kept until you clear it |
| An uncommitted draft | Shows only in a branch view, so it uses that branch's memory and anchor | Follows the view rule |
| A renamed or moved file | Its memory stays under the old path; the Settings card still lists it, to clear by hand | Git does not record a rename on the console's read path, and guessing one would move your values to a page nobody asked about |
| A page in an outside folder | Keyed by the folder's scope; no view. The folder's own rule applies: never while sign-in is dark (parity spec §4.1) | The label is how the console names that folder |
| A folder removed from Settings | Its pages' memory stays, listed, to clear by hand | Removing a folder does not say what you want done with your notes |

The default view's seed needs no anchor read: the reader serves it committed at the default branch, the reviewed record.
A branch view's seed costs one committed read more, on the read lane the reader already uses, only when the page has
kept something on that branch.

### 5.3 An outside host and memory

Your ruling says "the page reaches nothing else". Load external is the one door today by which a page reaches a host
you confirmed, and once a host is loaded, whatever the page holds can go to it as part of an address. So:

| Order | What happens | Sentence under the page |
|---|---|---|
| A page opens with an outside host already loaded on this opening (you confirmed Load external before Run scripts) | It gets no seed and no port. Its scripts run; `read` answers `undefined` and `save` answers `no-memory-here` | "This page loaded an outside host, so it does not use what it remembers on this opening." |
| A page holding its seed asks for an outside host, and you confirm it | The frame is reloaded without the seed and without the port, then the host is loaded | The same sentence |

This follows from your ruling, so it is under Agreed; the alternative (a sheet at Load external that says what the page
remembers may go to the host, and lets both run) is under Later. It closes the confirmed-host route only: the peer
connection of §1.3 is not a host you confirm (§8, T18).

### 5.4 Two devices at once

Saves are compare-and-set per key, so a stale device cannot overwrite a newer value or undo a clear (§6.3 has the
rules). The other device learns at its next open of the page, and sooner when you return to it: when the console's
window regains focus with a page that remembers open, it asks the store for that page's revision and epoch, and if
either moved by a hand other than its own, it shows "This page changed on another device." with Reload. No value is
pushed into a running frame.

## 6. The store

This section names the store's owner, its one writer, its tables, its routes and their gate, how a batch is answered,
what backup and restore do with it, and your control over it, with every word a person reads.

### 6.1 Owner and shape

| Question | Decision | Why |
|---|---|---|
| Owner context | Coordination (C5), as the section comments are: the fact is a `coord.db` record the Docs reader reads and writes | The comments precedent (`server/src/coord/docCommentsStore.ts`, C5) placed `coord.db`'s writer in `coord/`, and the docs ring pin admits no `coord.db` import into `server/src/docs` (`docs-ring.test.ts`, `L3_IMPORTS`). Following it leaves that pin unchanged |
| Where it lives | Two tables in `coord.db`, `docs_page_memory_pages` and `docs_page_memory` | `coord.db` is already where the Docs settings and the section comments live, with migrations that refuse to start rather than open empty, and with the backup every update takes. A separate database file would need its own migrations, backup and restore |
| The one writer | `server/src/coord/pageMemoryStore.ts`, L3: functions taking the store's `DatabaseSync` by argument, synchronous, as `docCommentsStore.ts` is. No route or lane holds the handle | One writer per fact (architecture spec) |
| The decisions | `server/src/coord/pageMemoryPolicy.ts`, L1: the key and value grammar, the limits, and a batch's verdict key by key (§6.3) | Decide in L1, act in L4 |
| The doors | `server/src/coord/pageMemoryRoutes.ts`, L4, registered from `server.ts` as the comment reader doors are | Delivery only |
| The vocabulary | `shared/pageMemory.ts`, L0: wire types, refusal words, limits, shared by the server, the console and the frame's helper | One definition of each limit |

**The tables** (one migration takes the next free slot, measured at build time; today `main` holds 158 entries). Two new
tables, so an older build that opens a newer file takes the migration rule's read-as-is path and never names them.

`docs_page_memory_pages`, one row per page that has ever kept something:

| Column | Type | Meaning |
|---|---|---|
| `scope`, `view`, `section`, `path` | TEXT | The page key (§5.1); primary key |
| `anchor` | TEXT | A branch view's anchor commit (§5.2), or `-` |
| `revision` | INTEGER | One more for every batch that lands and every clear |
| `epoch` | INTEGER | One more for every clear |
| `bytes`, `keys` | INTEGER | Totals, for the limits and the list |
| `savedAt` | INTEGER | When a value last landed |

`docs_page_memory`, one row per kept value:

| Column | Type | Meaning |
|---|---|---|
| `scope`, `view`, `section`, `path`, `key` | TEXT | Primary key |
| `value` | TEXT | The value's JSON text |
| `bytes` | INTEGER | Its size |
| `rev` | INTEGER | The page's revision when this value landed |
| `batch` | TEXT | The batch that wrote it, so a retried batch is answered as landed, not as changed elsewhere |
| `savedAt` | INTEGER | When it landed |
| `savedBy` | TEXT | The signed-in session's id hash, as the account gate hands it to a door, or `flag-off` while sign-in is dark |

A clear deletes a page's values and keeps its page row, with its revision and epoch raised, so a stale device still
meets the raised epoch. An index on `scope` serves the project limit.

### 6.2 The routes

| Door | Kind | Gate | Answers |
|---|---|---|---|
| `GET /api/docs-page-memory?project&view&section&path`, and its outside-folder twin | Read: one page's values with each value's `rev`, the page's revision and epoch, and its room left | Account gate, dark-allowed form (as the rank door) | `{ok, values, revision, epoch, room}`; never another page's values |
| `PUT /api/docs-page-memory`, and its outside-folder twin | Write: one coalesced batch for one page, carrying its epoch and each key's last seen `rev` | Account gate, dark-allowed form; records `flag-off` dark | `{ok, revision, prev, results}`, one verdict per key (§6.3) |
| `GET /api/docs-page-memory/revision` | Read: one page's revision and epoch, for the focus check | Account gate, dark-allowed form | `{ok, revision, epoch}` |
| `GET /api/docs-page-memory/list` | Read: the list for Settings | Account gate, dark-allowed form. While dark it answers project pages only, with a count of outside-folder pages and no label or path, as the folder reads refuse dark | Per page: scope, view, section, path, number of values, bytes, last saved. Never a key or a value |
| `POST /api/docs-page-memory/clear` | Write: clear one page, one project, or everything | Account gate, dark-allowed form: a narrowing | The number of pages cleared |

The outside-folder twins take the folder doors' own rule: never while sign-in is dark. None of the doors consults the box
token. The census reads `pageMemoryRoutes.ts` as a lane source of its own and keeps the doors' names in a hand-kept
`PAGE_MEMORY_DOORS`, checked against that file in both directions, as `DOC_COMMENT_READER_DOORS` is; they join the GET
masking inventory, and neither `SESSION_ONLY` nor the lane totals.

**Who can reach them.** Armed, only the signed-in console: the session cookie and, for a write, the gate's origin check.
**While sign-in is dark**, the console is open to whoever reaches it, and these doors are too: any process that can
reach the server, a session on the server box included, can read every project page's values and write any page's key,
the default view's included, and what it writes then sits in that page's seed. That is no wider than a dark console
already is (session reads and prompts are open the same way), and arming sign-in closes it. Settings says it on the
card while dark (§6.5).

### 6.3 How a batch is answered

The port owner coalesces the frame's saves for 500 ms into one batch: per key, the latest value, in the order of each
key's first save. The batch carries the epoch the frame was seeded with and, per key, the `rev` the console last saw for
it (from the seed or from its own landed saves; `0` for "absent"). `pageMemoryPolicy.ts` decides it:

| Step | Rule |
|---|---|
| 1. Epoch | A batch whose epoch is not the page's: every key refused `cleared-elsewhere` |
| 2. Retried | A key whose stored row carries this batch's id: landed, answered as before |
| 3. Seen | A key whose stored `rev` (or absence) differs from the one the batch saw: refused `changed-elsewhere` |
| 4. Removals | Removals land first, freeing room |
| 5. Values | The rest in order, each alone: `looks-secret`, `value-too-large`, `page-full`, `project-full`, `box-full` against the room left after the keys before it |
| 6. Revision | If anything landed, the page's revision goes up by one, in the same transaction; the answer carries the revision before (`prev`) and after |

**Back to the page.** Every `save` call `n` whose key went in the batch gets that key's verdict: a superseded earlier
value of the same key is answered as its key was. On a refusal, `read` falls back to the last value the console
confirmed for that key. If `prev` is not the revision the console last knew, another device changed the page in between,
and the bar says so. A `not-saved` batch (the server was not reached) is kept while the page is open and sent again
unchanged, with its id, epoch and seen revisions, so a retry after a clear or a newer save elsewhere is refused, never
applied. An offline device replaying a batch meets the same rules.

### 6.4 Backup and restore

The tables are in `coord.db`, so every update's backup and `overlord backup` snapshot carry them, and a restore puts them
back as they were at the snapshot. Changes after the snapshot are lost with it, as everything in `coord.db` is. **A clear
is permanent** but a restore of an older snapshot brings cleared values back; Settings says so beside Clear all. Nothing
is journalled outside the database.

### 6.5 Your control

Two places, each with its words.

**Under the page**, in the walls view's bar, once the page has kept at least one value:

```text
This page remembers 12 things (3 KB), kept by the console for every device.   [Clear]
```

Clear asks: "Clear what this page remembers? It forgets 12 things on every device. This cannot be undone." with
**Clear** and **Keep**. After it the page reloads empty; the page's epoch is raised, so a copy still open in another tab
or on another device cannot write those things back (§6.3). On an earlier version: "This is an earlier version. It shows
what the page remembers but keeps no changes." On a branch whose anchor is gone: "This page kept things on an earlier
branch of this name. They are not used here." with Clear. With an outside host: §5.3's sentence.

**Settings › Integrations**, a card "Pages that remember" after the two Docs cards:

```text
Pages that remember                                                     Clear all
Pages keep ticks, settings and notes here, for every device you use.
--------------------------------------------------------------------------------
project-a  ·  specs/2026-12-01-launch-board.html                  [Clear]
  12 things · 3 KB · last saved 4 minutes ago
project-a  ·  on branch ws/board-v2  ·  specs/2026-12-01-launch-board.html  [Clear]
  2 things · 1 KB · last saved yesterday
--------------------------------------------------------------------------------
3 MB of 64 MB used. A backup restored later brings cleared pages back.
```

With nothing kept: "No page remembers anything yet." A row's page name opens the page. Clear all asks: "Clear what every
page remembers? Every page forgets everything, on every device. This cannot be undone." While sign-in is dark the card
adds: "Sign-in is off, so anything that reaches this console can read and change what pages remember." and, when there
are any, "3 pages in outside folders are listed once you sign in." The card never shows a key or a value: what a page
keeps is its own, and showing it would draw page-written text in the console.

### 6.6 If you choose "always run this page" (Q2)

Built only if you choose Q2's "yes"; the recommendation is "no" (Q2, under Where things stand). The base rule this departs from is
quoted in §7.3.

| Part | Decision |
|---|---|
| The act | After you tap Run scripts on a page in the default view, the bar offers **Always run this page**. It is a separate act, with a sheet, never a memory of the tap: "Always run this page? Its scripts will start when you open it, on every device you use, until the page changes. A page's scripts can send what it shows and remembers to a host it names. You can stop this in Settings › Integrations." with **Always run** and **Not now** |
| Bound to the content | The choice stores a digest of exactly what runs: SHA-256 over the page's blob id, each inlined sibling file's path and blob id, and each listed library file's digest, in the planner's order. At an opening the planner computes the same digest; on a match the page starts scripted, on any difference it opens static with "This page changed since you chose to always run it. Run scripts to run it now." |
| Where it applies | The default view of a project only. Never a branch view, an earlier version, an outside folder, or an opening with an outside host |
| Where you stop it | The Settings card gains a second list, "Pages that run by themselves", each row with **Stop**, cleared without opening the page, so a page that freezes the console can be switched off from Settings or from another device |
| The phone | Isolation of the sandboxed frame on the phone is unmeasured (base spec E10; contingency `mockup-scripts-confirm`). On a device where that contingency is armed, an always-run page asks before it starts, as Run scripts would |
| Store and door | A table `docs_page_autorun` (scope, section, path, digest, setAt, setBy), written by the same `pageMemoryStore.ts`; `PUT /api/docs-page-autorun` behind the account gate, refused while sign-in is dark (it widens what runs); Stop through the clear door, which works dark (a narrowing). The page never sees or reaches either |
| Wave | M3, after M2 (§10) |

## 7. The channel

This section designs the one crossing between the walls frame and the console. Today there is none, and many places say
so; it counts them, designs the narrowest crossing, and names the approved rows it departs from.

### 7.1 Where "no channel" is said today

Counted by reading each, on `main` at `4a4a766ea8`.

| Kind | Place | What it says |
|---|---|---|
| Spec | base spec §5.6.1 | "No message channel in either direction. The parent never calls `postMessage` and never listens for `message`." |
| Spec | base spec §5.6.4 | `connect-src` falls back to `'none'` under the base policy (and the shipped comments in `mockup/policy.ts` and `mockup/shim.ts` say the same) |
| Spec | rich-docs §4.4, §4.7, §5.1 (two rows) | No window `message` listener in `pwa/src` |
| Spec | rich-docs A1 | The base rule "stays for `MockupFrame`" |
| Spec | rich-docs A2b, M8.10, M8.B5 | In `pwa/src/docs`: no `postMessage(`, `MessageChannel` or `.onmessage`; nowhere a window listener |
| Spec | completion design spec, Figure 2's caption, its W6 paragraph and its Frame row | "mockups have no parent message channel"; W6 "does not reuse the reader's message channel"; the Frame row: "no MessageChannel or window-message listener" |
| Spec | parity spec §1.3, §4.4 (the PDF frame) | No extra channel, no window listener |
| Spec | HTML artifacts spec §1.3, §4.5, A11 | "Frame and console: no message channel" |
| Spec | reader lab, reader mode, draft review specs | No port, no listener, no new channel |
| Plan | completion plan, Global Constraints | "Mockups: … no MessageChannel/message listener"; "no … protocol parser or parent window-message listener" |
| Ledger | the programme ledger's brief for the artifact tier (X5) | "No channel to the console, and never a secret posted to it" |
| Scan | `pwa/test/docs-scans.test.ts`, clause W8a | `docs:postMessage`, `docs:MessageChannel`, `docs:onmessage` anywhere in `pwa/src/docs`; `message:addEventListener` and `message:onmessage` anywhere in `pwa/src` |
| Scan | `pwa/test/reader-lab-scans.test.ts` | No channel in the lab |
| Browser test | `pwa/browser/docs-mockup.browser.test.ts`, "no parent messages" | `parent.postMessage` from a scripted frame changes nothing |
| Comment | `MockupFrame.tsx`, `docs/pdf/PdfFrame.tsx`, `review/main.ts` | No channel here |

`SECURITY.md` says nothing about mockup channels (read). The window-listener rule stays whole: the new crossing is a
transferred port, as the reader frame's is. What changes is the walls frame's own "no channel", in the places this
table names for it.

### 7.2 The crossing

```mermaid
sequenceDiagram
  participant V as Walls view
  participant W as Port worker
  participant F as Walls frame
  participant S as Page memory doors
  V->>S: GET page memory for this page
  S-->>V: values with their revs, revision, epoch, room
  V->>F: srcdoc with the seed and a fresh nonce
  F->>F: helper defines pageMemory and localStorage
  V->>W: start, with one end of a new channel
  V->>F: on first load only, hello and the other end
  F->>W: ready with the nonce
  F->>W: save n key value
  W->>W: size and shape first, then the parser
  W->>V: checked saves only
  V->>V: coalesce 500 ms into one batch
  V->>S: PUT the batch with epoch and seen revs
  S-->>V: revision and a verdict per key
  V->>W: answers per n
  W->>F: saved n, or refused n why
```
*Figure 4. One opening and one save. Values reach the frame only inside its document. The frame's messages land on the
console's own worker, never on the console's main thread; the only one that has an effect is a save, and the page it
lands on is the one the view opened, never one the message names.*

| Part | Decision |
|---|---|
| Files and rings | `pwa/src/docs/mockup/memoryWire.ts`, L1: the grammar, the size and shape checks, the drop count's verdict, the coalescing merge and the mapping of a batch's verdicts back to each `n`, over the vocabulary in `shared/pageMemory.ts`. `pwa/src/docs/mockup/memoryPortWorker.ts`, L4: the worker entry, which holds the console's end of the port and only applies `memoryWire`'s verdicts. `pwa/src/docs/mockup/memoryPort.ts`, L4: on the main thread, builds the channel, starts and ends the worker, owns the 500 ms coalescing timer and the retry, and sends batches through `lib/api.ts` (L3). These two L4 files are the only files in `pwa/src/docs` that name `MessageChannel`, `postMessage` or `.onmessage` |
| The worker | The console's end of the port is transferred to a module worker of the console's own, started per scripted mount, as `lib/markdownRunner.ts` starts the Markdown worker. Structured-clone copying of a page's message happens on the worker, before any check; the worker forwards to the main thread only a message the parser admitted, never one above 64 KiB of text. The main thread ends the worker (`terminate`) when the frame unmounts, on a second `load`, and when the port closes after 16 drops. Measured (§1.3): with the frame isolated, a flood that stalled the main thread for 3.2 s and 23.7 s left it at 103 ms and 102 ms |
| The handshake | The reader frame's, reused as a pattern: a new `MessageChannel` per mount; on the frame's first `load` only, one `contentWindow.postMessage({t:'hello', v:1}, '*', [port])`; a fresh 128-bit nonce only in the seed, echoed in `ready`; every op before a correct `ready` is dropped; a second `load` closes the port and ends the worker (the frame is unmounted, as today). The nonce is a cheap check against a stray first message, not a wall (§8, T9) |
| Direction | Frame to console: `ready`, `save`. Console to frame: `saved`, `refused`. Nothing else, either way. No read op: values travel only in the seed |
| `ready` | `{t:'ready', v:1, nonce}`: 32 hex characters |
| `save` | `{t:'save', n, key, value}`: `n` a whole number below 2^31 the frame counts up; `key` per §4.2; `value` the JSON text, or absent to remove. At most 64 KiB of text in all |
| `saved` | `{t:'saved', n, revision}` |
| `refused` | `{t:'refused', n, why}`, `why` from §4.2's closed set |
| What the parser refuses | Anything not a plain object of exactly those keys; unknown ops; extra keys; `__proto__`; a wrong version; a message carrying ports; a `messageerror`; an oversize field |
| A message that fails | Dropped with no answer. After 16 dropped messages in one mount the port closes and the worker is ended, and the page's bar says "This page sent messages the console could not read. It no longer saves." |
| A save that fails at the server | `refused` with `not-saved`; the batch is kept while the page is open and sent again unchanged (§6.3). Leaving the page with changes still unsent shows "Changes on this page were not saved." |
| Where the page's name comes from | The walls view, from the route it parsed and the read it made (§5). No message carries a project, a path or a key of another page |
| What a value is to the console | Data. Never evaluated, never drawn as markup, never used as a selector, an address or a path; it is sent to the server as a JSON text field and stored as one, bound as an SQL parameter, and returned only in the seed of the page that stored it |

**The helper is not a wall.** The helper runs in the page's own realm, first in its head, as the fetch shim does
(`mockup/shim.ts`), so a page can reach the port or speak on it directly. Nothing rests on it: the port's powers are
the helper's powers, and the worker's checks, the parser, the limits and the console-chosen page key are the wall.

### 7.3 Departures from approved designs and rulings

Each row is a sentence of an approved design or a ruling this departs from, and what is done instead. A later plan
numbers them.

| Approved row | It said | Instead |
|---|---|---|
| Your ruling of 2026-10-13, share-export decision 2 | "Vendoring a diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened." | The vendoring half is superseded by your ruling of 2026-12-04 ("the approved libraries"). The widening half stands: `connect-src data: blob:` is built only if you choose it (Q5) |
| Base spec §5.6.1 | "No message channel in either direction. The parent never calls `postMessage` and never listens for `message`." | One port, owned by two files, carrying only `ready` and `save` in, `saved` and `refused` out; the parent calls `postMessage` once per mount, the `hello` (§7.2). Still no window listener |
| Base spec §5.6.4, and the comments in `mockup/policy.ts` and `mockup/shim.ts` | `connect-src` falls back to `'none'` | Still true of `MOCKUP_CSP`. If you choose Q5, it stops being true on three.js pages, and those comments are corrected in the same wave |
| Base spec §5.6.5 and acceptance row M5.14 | "Never remembered. The choice is not stored and has no URL key. A reload never re-runs hostile script, and a busy loop needs a tap to start." M5.14's mutations that must go red: "start scripted; persist the choice" | Kept, unless you choose Q2's "yes"; then the bounded "always run this page" of §6.6, and M5.14 gains its own rows for the digest, the default-view-only rule and Stop |
| Rich-docs A1 | The base rule "stays for `MockupFrame`" | It stays for every frame except a scripted walls frame, which receives the memory port |
| Rich-docs A2b and M8.10 | No `postMessage(`, `MessageChannel` or `.onmessage` in `pwa/src/docs` | Allowed in `docs/mockup/memoryPort.ts` and `docs/mockup/memoryPortWorker.ts` only, with a planted control elsewhere still red. The window-listener half is unchanged |
| Completion design spec, Figure 2's caption, W6 paragraph and Frame row | "mockups have no parent message channel"; "no MessageChannel or window-message listener" | The memory port in a scripted walls frame; still no window listener, and still not the reader's channel |
| Completion plan, Global Constraints | "Mockups: … no MessageChannel/message listener"; no second "protocol parser" | The memory port and its parser; still no window listener |
| HTML artifacts spec §1.3 | "Frame and console: No message channel" and "`MOCKUP_CSP` unchanged" | The walls frame gains the memory port; `MOCKUP_CSP` is unchanged |
| Parity spec §4.8 | "the mockup policy and budgets stay as they are" | The page's asset budget stays; listed-library text and the seed have their own terms in the cap's derivation (§3.3); the policy changes only if you choose Q5 |
| Browser test "no parent messages" | `parent.postMessage` changes nothing | Still true and still tested; a new case proves a save on the port lands, and one sent with `parent.postMessage` does not |

## 8. Threat model

This section takes the page as hostile: a session wrote it, and the repository's text is not trusted. Each row is
judgement unless it names a measurement.

| # | Threat | How | What closes it | Residual |
|---|---|---|---|---|
| T1 | The page reads another page's values | Asks for them | There is no read op; the seed holds only the values of the page the console opened | None known |
| T2 | The page writes into another page's memory | Names another page in a save | No message carries a page name; the owner writes only to the view's own page key | None known |
| T3 | Unreviewed code reads or changes what you kept in the reviewed page | A branch copy; an earlier version on a hostile branch; a `?ref=` tag or commit; a branch named `default`; `?ref=` naming the default branch | `:default` is a key no branch name can spell; `?ref=<default branch>` is a branch view; an earlier version is seeded only when the read measured its commit `contains` on its view's ref, else nothing (§5) | If you choose shared memory for branch views (Q1), a branch copy can read and change it |
| T4 | The page floods the store | Saves in a loop | Per value, page, project and box limits; 10 saves a second; coalescing; a refusal is cheap | A page can fill its own 256 KB and its project's share until you clear it |
| T5 | A value lands in the console as markup or code | A value shaped as HTML or script | Values are never drawn: the Settings card shows counts and sizes, never keys or values; values go back only into the same page's seed, written by `scriptJson`, which no byte can end | None known |
| T6 | A value used as a path, selector or address | A value shaped as one | The console reads no value; the server binds it as an SQL parameter | None known |
| T7 | The page keeps a secret to send it out later | Stores a password typed into it | Values that look like a password or key are refused (`looks-secret`); the walls refuse network requests | A secret the mask does not recognise can be kept, and a scripted page can send it out by a peer connection (T18) or to a host you confirmed (T13) |
| T8 | The page posts to the console's window | `parent.postMessage` | No window listener in `pwa/src` (unchanged), and a browser test proves it | None known |
| T9 | Another document receives the port | The frame navigates before its first `load`, or the page carries the seed into a document it makes | Shell `frame-src 'none'`; hello on the first load only; a second load closes the port; and the page key is the console's, so a port in any hands writes only the opening page's own memory. The nonce proves nothing against the page's own scripts, which can read it | As the reader frame's (rich-docs §5.1), less its nonce argument |
| T10 | Messages cost the console before any check | Huge or many messages | The console's end of the port is held by its own worker, which copies, checks and drops off the main thread, and is ended on unmount or after 16 drops. Measured: with the frame isolated, floods of 3.2 s and 23.7 s on the main thread fell to 103 ms and 102 ms | Where the browser does not isolate the frame (measured in the headless shell; unmeasured on the phone, IP-L5), the frame's own work is the console's thread's work, as a busy loop's is today |
| T11 | The page reaches the console's session, cookies or routes | Any request | Opaque origin; cookies and storage throw (measured); `connect-src` names no host (measured); the doors need the signed-in session when armed | None known |
| T12 | The page fills the device | Storage | Values are kept on the server; the device holds the seed in memory and the library chunks in its cache, about 6 MB at most | None known |
| T13 | The page sends its values to a host you confirmed | Load external, then an address carrying a value | An opening with an outside host gets no seed and no port; confirming one on a page that holds its seed reloads it without (§5.3) | Load external's existing reach: what the page shows can go to a host you confirmed, as today |
| T14 | A listed library is tampered with | A compromised release | Exact versions, a pinned SHA-256 per file checked at build and before writing into the frame, a reviewed update pull request, and the walls around it all | A tampered release the pull request's reviewer misses runs inside the walls with the page's powers, no more |
| T15 | The widening for three.js, if you choose it, reads something it should not | `fetch` of a `data:` or `blob:` URL | Both schemes read memory the frame already holds; measured, every network route stays refused (§3.5) and a `blob:` URL the console made stays unreadable | None known beyond T18, which it does not change |
| T16 | A stale device overwrites a newer value, or undoes a clear | Saves from two devices; a tab left open; an offline replay | Compare-and-set per key on its seen `rev`; the epoch refuses anything seeded before a clear; a retried batch is matched by its id (§6.3) | None known |
| T17 | A restore brings back what you cleared | An older snapshot is restored | Settings says so beside Clear all | As stated |
| T18 | The page sends data out by a peer connection | `RTCPeerConnection` to a `stun:` or `turn:` host the page names, with data in the request | Nothing in this design. Measured: Chromium 153 does not recognise `webrtc 'block'`, delivered by the frame's attribute, its meta or both, and a nested frame defeats a deletion in the page's realm (§1.3). True of every scripted page on `main` today | What a scripted page shows, and with memory what it remembers, can leave the device by this route. Whether memory goes ahead with this stated is Q6. WebKit and Firefox: unmeasured (IP-L1) |
| T19 | A reused name reads what was kept for another page | A branch name, a folder label, or a file path used again | A branch view's anchor must be contained in the branch now (§5.2); a folder's scope carries its path's digest (§5.1) | A file made again at the same path in the default view reads what the earlier file kept, until you clear it; both copies were reviewed |
| T20 | Something other than your console writes a page's memory | Any process that reaches the server while sign-in is dark | Arming sign-in: the doors then need your session | While dark, it can read and write every project page's memory, the reviewed default view's included, as it can read sessions and send prompts; the Settings card says so (§6.2, §6.5) |
| T21 | A page runs scripts with no tap, if you choose Q2's "yes" | Opening a page you chose to always run | Your explicit act on that page; the digest of exactly what runs; default view only; Stop from Settings without opening the page (§6.6) | A page you chose runs on every device with its memory present, T18 included; on a phone that does not isolate the frame, a busy loop freezes the console when you open it |

**The console's own policies.** The shell CSP, the reader frame, the walls sandbox and `MOCKUP_CSP` are not widened. If
you choose Q5, the walls frame's policy on three.js pages gains `connect-src data: blob:` (T15), argued here. The
console gains one port, held by one worker (T1, T2, T8 to T10).

**What a listed library adds.** Code you did not review runs in the walls with the page's powers: drawing, saving its own
values, and T18's peer connection, nothing else (T14). three.js brings the one widening, if you choose it (T15). D3's
CSV object parsers fail rather than widen.

**What level 3 would add.** A read of fleet or programme state into the frame, over the same port as a new op, would put
data the page did not have before beside its memory, and within reach of T18. So it would need: a read op whose answer
the console chooses and the page cannot steer; no outside host on such a page (§5.3's rule, already here); a wall against
T18 or your acceptance of it for that data; and its own rows here. Nothing in this design is built for it beyond keeping
the port's grammar closed and versioned.

## 9. For the authors

Sessions write these pages, so the rules for writing one belong where a session looks first: a conventions page in this
repository, `docs/conventions/interactive-pages.md`, which the Docs reader already serves as the `conventions` section.
It lands in the libraries wave (§10). Its outline:

1. **What a page can do in the console.** Scripts, canvas, WebGL, modules, workers from `data:`; no network requests, no
   WebAssembly, no `eval`, no dialogs, no windows. The artifact tier for the rest.
2. **The listed libraries.** The table of §3.1 with the exact addresses to copy, first, because the newest release is
   usually not the listed one; an import map for three.js; the files of three.js that are listed; and, if you choose
   Q5, which models load.
3. **Saving what the reader does.** The helper's two calls, the fallback line of §4.4, the limits and refusal words, and
   that `localStorage` works too.
4. **What not to keep.** Passwords, keys, anything private: refused when recognised, and never needed. A scripted page
   can send what it holds out by a peer connection, so nothing private belongs in one.
5. **Outside hosts.** A page that loads anything not listed has no memory on that opening.
6. **Known gaps.** D3's `csvParse` and `tsvParse` (use `csvParseRows` or JSON); three.js's compressed-model decoders;
   pages over the walls' budgets.
7. **Checking a page.** Open it in the console with Run scripts; open the same file outside the console; both work.
8. **A short example page** that draws a Chart.js chart and keeps a tick list.

## 10. Delivery

This section orders the waves. Everything runs on the server box, which serves both the server and the console; the
fleet box gains nothing, so no box order between them is needed and an older fleet box is unaffected.

```mermaid
flowchart LR
  L1["L1 libraries<br/>console only"] --> D["L3 authors' page<br/>and acceptance"]
  Q6{"Q6: memory now,<br/>or held?"} -- "now" --> M1["M1 store and routes<br/>server, ships dark"]
  M1 --> M2["M2 worker, port, helper,<br/>controls<br/>console"]
  M2 --> M3["M3 always run<br/>only if Q2 is yes"]
  M2 --> D
  M3 --> D
```
*Figure 5. The waves. L1 runs whatever Q6 answers; M1 starts only if you choose memory now, and M2 needs M1's routes;
M3 exists only if you choose Q2's "yes"; the authors' page and the acceptance rows close both levels.*

| Wave | What it builds | What it proves | Boxes |
|---|---|---|---|
| L1, the libraries | The list's table and hashes (Mermaid's by reference to its existing pin), the lazy chunks, the planner's substitution, the import map names, the integrity check, the character cap's two new terms, the `globIgnores` entries and the runtime cache rule, the notices file; and, only if you choose Q5, the separate policy builder for three.js pages | A page naming each listed address renders with no Load external; a wrong digest is "not loaded"; a near miss (another version) takes today's path; no entry chunk reaches a library; no library chunk is precached; render time at the worst case is within budget, or the cap holds; if Q5, the three.js policy differs from `MOCKUP_CSP` by exactly the one directive (browser suite) | Server box, release only |
| M1, the store | `shared/pageMemory.ts`, the migration, `server/src/coord/pageMemoryStore.ts` (one writer), `pageMemoryPolicy.ts`, `pageMemoryRoutes.ts` and the census's `PAGE_MEMORY_DOORS` | Limits at, below and above each bound; every step of §6.3, a stale epoch and a stale seen `rev` refused, a retried batch answered as landed; the list never carries a key or a value, and while dark carries no outside-folder label or path; `looks-secret`; dark records `flag-off`; the outside-folder twins refuse while dark; a backup of `coord.db` carries the tables; an older build opens the newer file | Server box; nothing calls it yet |
| M2, the crossing | `memoryWire.ts`, `memoryPortWorker.ts`, `memoryPort.ts`, the helper and the `localStorage` face in the frame's head, the seed, the page key with its view spelling, the `onRef` and anchor rules, the outside-host rule, the bar line, the Settings card, the focus check, the scan's one allowance with its planted control | Every grammar refusal; a save lands for the view's page and only it; a branch named `default` and `?ref=<default branch>` never reach `:default`; an earlier version off its view's ref gets no seed; a re-made branch gets no seed; an outside host means no seed and no port, in both orders; `parent.postMessage` still changes nothing; the flood cases of §1.3 leave the main thread free in the full browser; 16 refusals close the port and end the worker; a navigated frame never acts; the three measured `localStorage` pages work unchanged | Server box |
| M3, always run (only if Q2 is "yes") | The digest, the act and its sheet, `docs_page_autorun`, its door, the Settings list with Stop, the contingency's ask | Default view only; a changed sibling file asks again; Stop works dark and from another device; M5.14's new rows | Server box |
| L3, the authors' page and acceptance | `docs/conventions/interactive-pages.md`; the lab rows below on the phone and desktop | The rows below | None |

**If you choose to hold memory (Q6),** L1 and the authors' page (less its memory sections) go ahead, and M1 to M3 wait
for a wall against T18 that a lab row measures to hold, or for your word.

| Lab row | Measures | Decides |
|---|---|---|
| IP-L1 | §1.3's walls table in WebKit (your phone) and Firefox, with the peer-connection rows and `webrtc 'block'` in both delivery ways | Any difference becomes a gap recorded for that engine, never a pass. A directive that holds there narrows T18 for that engine only |
| IP-L2 | A three.js scene page, a Chart.js page and a Mermaid page on the phone, online and then offline; a model page if Q5 | §3.3's cache rule |
| IP-L3 | A page saves on the desktop, then opens on the phone; a clear on one while the other is open | §5.4 and §6.3 |
| IP-L4 | The worst-case page's render time on the phone | §3.3's cap |
| IP-L5 | On the phone: a busy-loop page and §1.3's two flood pages, with the port worker | T10's residual there, and §6.6's contingency |

**Left out:** memory for the artifact tier (§2); level 3 (§8); KaTeX and any library not in §3.1; IndexedDB and cookies
inside the walls; carrying a branch view's memory to the default view on merge; a reader frame (Markdown) change; a wall
against T18, which no engine measured here offers.

## 11. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - design of an extension of the native Docs reader's HTML pages (approved libraries and page memory); it ships no behaviour, and the build pull requests carry any Promise change
```

## Where things stand

**Agreed**
- Your ruling of 2026-12-03: "I'm tired of only being able to look at .md files, I'd rather be able to look at html files
  with all the bells and whistles and be able to interact with them." Of the three levels offered: "do 1 and 2 now, we
  can do 3 later".
- Your ruling of 2026-12-04: the page stays walled off, gets the approved libraries and one small built-in helper, "save
  this value" and "read this value", stored by the console against that one page, so it follows you between phone and
  desktop; the page reaches nothing else; no new address for you to run.
- Following from "the page reaches nothing else": an opening that has loaded an outside host gets no memory, and
  confirming one on a page that holds its memory reloads it without (§5.3).
- Following from the ruling of 2026-12-04 ("the approved libraries"): your ruling of 2026-10-13's "Vendoring a diagram
  library is rejected" is superseded for the listed libraries. Its "`MOCKUP_CSP` is never widened" stands, and is Q5.

**Waiting on you**
- **Q1. Should a page on a branch view share what it remembers with the same page on the default view?** Recommended:
  no, each branch view keeps its own (§5, T3). A branch's copy is text a session wrote and nobody reviewed. The
  alternative: one memory per page whatever the branch, which follows you onto a branch but lets a branch copy read and
  change your notes.
- **Q2. Should you be able to mark a page "always run", so its scripts start without a tap?** Today's rule, from the base
  design, is: "Never remembered. The choice is not stored and has no URL key. A reload never re-runs hostile script, and
  a busy loop needs a tap to start." Its acceptance row M5.14 lists "persist the choice" among the changes that must
  turn its test red.
  Recommended: **no, keep a tap on every open.** The tap is the one moment you agree to a page's scripts running with its
  memory present; a scripted page can send what it shows and remembers out by a peer connection (Q6); and whether the
  phone keeps a looping page from freezing the console is unmeasured. It costs one tap per opening. The alternative,
  "yes", designed in §6.6: your explicit act on one page ("Always run this page"), never a memory of a tap; bound to
  exactly what runs, so a changed page or sibling file asks again; default view only, never a branch view or an earlier
  version; listed in Settings with Stop, which works without opening the page; and on a phone where the frame is not
  isolated, it still asks. It adds a table, a door and a wave (M3), and departs from the rule quoted above.
- **Q3. Is the library list right: three.js 0.185.1, Chart.js 4.6.2, D3 7.9.2 and Mermaid 12.1.0?** Recommended: yes, as
  proposed (§3.1): they are the versions the pages measured use. Note that the public registry is already ahead (three.js
  0.187.0, Mermaid 12.4.1): a page written against a newer release meets today's Load external offer for the CDN, and if
  you load it, that opening has no memory. Updates come by reviewed pull request. The alternative: another version or
  another library, which joins by §3.4's rule.
- **Q4. Should pages opened as artifacts get page memory too?** Recommended: later, when you ask, as its own design
  (§2). The alternative: design it now, which adds a write door outside the console's sign-in.
- **Q5. May the walls frame's policy gain `connect-src data: blob:`, on three.js pages only, so models load?** Your
  ruling of 2026-10-13 says: "If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never
  widened." Measured: it opens `fetch` and XHR of bytes the page already holds (`data:`, and `blob:` URLs the frame made),
  and nothing else: every network route stays refused, a `blob:` URL the console made stays unreadable, and the
  peer-connection gap is the same either way (§3.5). Recommended: **yes**, by its own builder, on three.js pages only,
  with `MOCKUP_CSP` itself unchanged: it reaches nothing outside the frame's own memory. The alternative: no widening;
  three.js scenes built in code work, and models with embedded buffers or textures (`.glb`, or `.gltf` with `data:`
  buffers) do not load inside the walls.
- **Q6. A scripted page can send data out by a peer connection (WebRTC) today, and nothing available closes it. Should
  page memory go ahead with that stated, or wait for a wall?** Measured: the policy directive meant to block it is not
  recognised by Chromium 153, in the frame's attribute, its meta or both, and a nested frame gets round any blocking
  inside the page (§1.3, T18). It is true of every scripted page on the console today; memory adds what the page
  remembers to what it could send. Recommended: **memory with the gap stated**: it is not made by memory, a page runs
  scripts only when you tap (Q2), what it keeps is what you entered into that page, passwords and keys are refused, and
  the authors' page and the bar say it. The alternative: hold memory (M1 to M3) until a lab row measures a wall that
  holds in the engines you use; the libraries (L1) go ahead either way.

**Later**
- Level 3, a narrow read-only view of fleet or programme state, over the same port as a new op (§8 says what it adds).
  Brought back by your ask.
- Page memory for the artifact tier (Q4).
- An outside host beside memory: a sheet at Load external that says what the page remembers may go to the host, and
  lets both run. Brought back by your ask.
- Carrying a branch view's memory to the default view when the branch merges. Brought back if branch memory proves
  tiresome.
- A wall against peer connections, when an engine you use offers one that a lab row measures to hold.
- More libraries, by §3.4's rule; KaTeX first if a page needs mathematics.

---

*Written by Claude for the operator. Diagrams are Mermaid text; Copy Mermaid on a figure card copies the source. The
figures were checked by eye for syntax only; they are unchecked on the rendered page.*
