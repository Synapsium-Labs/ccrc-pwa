# Interactive HTML pages in the Docs reader: approved libraries and page memory

**Spec** · 2026-12-04 · Status: Proposed · Owner: native Docs reader programme, wave 99 · Linear: none · Related:
`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`,
`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md`,
`docs/superpowers/specs/2026-11-19-native-docs-html-artifacts-design.md`,
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`,
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`

## In short

- **What you get.** An HTML page in the Docs reader can draw charts, diagrams and 3D scenes with a short list of
  well-known libraries, and it can remember what you did in it: ticks, settings, notes. What it remembers is kept by
  the console against that one page, so it is there when you open the same page on your phone or on your desktop. The
  page opens in place, as today, at the same address. Nothing new is set up on the box.
- **What stays walled.** The page still runs in the frame it runs in today. It cannot reach the console, your sessions,
  another page's memory or the internet. It can save values for itself and read them back, and nothing else. Nothing
  is fetched from outside: the libraries ship with the console.
- **Where you control it.** A page that remembers says so under its view, with Clear. A "Pages that remember" card in
  Settings › Integrations, beside the Docs cards, lists every page that remembers something, with its size and when it
  last saved, and clears one page or all of them.
- **How it works, in one breath.** The four libraries (three.js, Chart.js, D3, Mermaid) are pinned files in the
  console's build, loaded only when a page names one by its public address. The page's memory is a table in the
  server's database with one writer. The page receives its values inside the frame when it opens, and sends changes to
  the console over one checked port. The console, never the page, decides which page a value belongs to.
- **Measured.** Today's frame already runs canvas, WebGL, inline modules, import maps and workers. One narrow
  widening is needed, for three.js models, and it reaches nothing outside the frame's own memory (§3.5).
- **What waits on you.** Four choices in "Where things stand", each with a recommendation: branch views keep their own
  memory; a page you ran once runs again when opened; the library list as proposed; memory for the artifact tier
  later.

## 1. Context

This section states your two rulings, what exists today, what was measured for this design, and the boundaries that do
not move.

### 1.1 Your rulings

| Date | Ruling, in your words | What it settles here |
|---|---|---|
| 2026-12-03 | "I'm tired of only being able to look at .md files, I'd rather be able to look at html files with all the bells and whistles and be able to interact with them." Of three levels offered: "do 1 and 2 now, we can do 3 later" | Level 1, richer display: scripts and an approved list of well-known libraries, no data in or out. Level 2, memory: the page remembers what you did in it, kept per page. Level 3, a read-only view of fleet or programme state, is Later |
| 2026-12-04 | The page stays walled off, gets the approved libraries and one small built-in helper, "save this value" and "read this value", stored by the console against that one page, so it follows you between phone and desktop; the page reaches nothing else; no new address for you to run | The carrier (§2), the helper (§4), the store (§6), the channel (§7) |

### 1.2 What exists

| Piece | Today | Source |
|---|---|---|
| The walls frame | An HTML leaf renders in a `srcdoc` frame, sandbox `""` until you tap Run scripts and then exactly `allow-scripts`, under `MOCKUP_CSP`, with the page's sibling files inlined (64 assets, 5 MiB) and a fetch shim for relative `fetch`; Load external adds a confirmed origin to four directives | `pwa/src/docs/MockupFrame.tsx`, `pwa/src/docs/mockup/policy.ts#MOCKUP_CSP`, `mockup/shim.ts`, parity spec §4.8 |
| The artifact tier | A page opened as an artifact runs on two names of its own, outside the console's site, with a capability URL. It needs `ccrc expose artifacts` and two more public names | HTML artifacts spec §2, §3; `server/src/docs/routes.ts#registerDocsArtifactRoutes` |
| The reader frame's store | The Markdown reader frame writes reading state over its port (`store.set`) into the console's localStorage, per device, and the value only ever returns as seed data | rich-docs spec §4.4 `store.set` row, G7 |
| Channels | No message crosses between the walls frame and the console, either way, and the console holds no window `message` listener (§7.1 counts where this is said) | base spec §5.6.1; rich-docs §4.4, A1, A2b |
| Docs data in `coord.db` | One console-wide Docs settings row (`docs_settings`) and the section comments (`doc_comments`), each with one writer | `server/src/coord/schema.ts` entries 131 and 148 |

### 1.3 What was measured for this design (2026-12-04)

**The pages.** Every HTML file in the six doc sections of every project under the projects root on the fleet box, read
only: 16 pages. Counted by text search of each page.

| What the pages use | Pages or references |
|---|---|
| three.js 0.185.1 from jsDelivr (`build/three.webgpu.js`, `build/three.tsl.js`, `examples/jsm/` addons) | 12 references |
| three.js 0.170.0 from jsDelivr | 2 references |
| Mermaid 12.1.0 from jsDelivr | 4 references |
| three.js addons imported: `controls/OrbitControls.js`, `loaders/GLTFLoader.js` | 5 each |
| `localStorage.getItem` / `setItem` | 4 pages (3 calls of each) |
| Import maps; module scripts | 5; 15 |
| `getContext('2d')`; `WebGLRenderer` | 3; 2 |

**The walls, in a browser.** A scratch page outside the tree, run in the installed test browser (Chromium 153, the
headless build already in the shared browser cache, used through an existing Playwright install; nothing installed). The
parent page carried the shell's `frame-src 'none'`; the frame was a `srcdoc` with sandbox exactly `allow-scripts`, the
`csp` attribute and the meta both `MOCKUP_CSP`. WebKit did not launch with the Playwright build at hand and Firefox is
not installed, so both are **unmeasured** and become lab rows (§10).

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

Two side findings: adding `worker-src blob:` would break today's `data:` workers, because `worker-src` then stops falling
back to `script-src`; and a page's console-side storage quota on this browser read 10 GiB, so device storage is not the
constraint for anything here.

**The libraries.** Files read from the public registry and CDN into scratch, sizes in bytes as served and after
`gzip -9`.

| Library | Version | Licence | Files | Raw | Gzip |
|---|---|---|---|---|---|
| three.js | 0.185.1 | MIT | `build/three.core.min.js` 385 386, `three.module.min.js` 365 552, `three.webgpu.min.js` 667 861, `three.tsl.min.js` 23 676; addons `OrbitControls.js` 40 504, `GLTFLoader.js` 114 959, `BufferGeometryUtils.js` 37 621, `SkeletonUtils.js` 11 535 | 1 647 094 | 424 317 |
| Chart.js | 4.6.2 | MIT | `dist/chart.umd.min.js` | 212 619 | 71 904 |
| D3 | 7.9.2 | ISC | `dist/d3.min.js` | 280 622 | 92 102 |
| Mermaid | 12.1.0 | MIT | The builds the reader library already ships (`assets/mermaid/mermaid.mjs`, and `mermaid.frame.js` for a classic script) | 3 748 365 | 1 034 531 |

Read in the sources: three.js's `GLTFLoader` reads embedded textures with `fetch` of a `blob:` URL (`ImageBitmapLoader`)
and buffers with `fetch` (`FileLoader`); D3's `csvParse` and `tsvParse` build a row converter with `new Function`
(d3-dsv), while `csvParseRows` does not. Chart.js and three.js use no `eval` or `new Function`.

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
| The reader frame | Unchanged: its port, ops, CSP and store | rich-docs §4 |
| The artifact tier | Unchanged | HTML artifacts spec |
| The fleet box | No ccd verb, no grant, no fleet-side file | this brief |

### 1.5 Words used here

| Word | Meaning |
|---|---|
| Page | One HTML document in the Docs reader, at one place (§5) |
| Walls frame | The `srcdoc` frame an HTML leaf renders in today |
| Listed library | One of the four libraries of §3, shipped with the console |
| Page memory | The values one page saved, kept by the console |
| Helper | `pageMemory`, the object the walls frame gives a page: `save` and `read` |
| Seed | The values written into the frame's document when it opens |
| Memory port | The one `MessagePort` between the walls frame and the console |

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
  FRAME -- "memory port: save only" --> PORT["Memory port owner<br/>one file, one parser"]
  PORT --> API["Docs routes<br/>page memory doors"]
  API --> DB[("coord.db<br/>docs_page_memory")]
  DB -.->|"read at the next open"| SEED
```
*Figure 1. The whole design. Libraries and values both reach the frame as part of the document it opens with. The
only thing that leaves the frame is a save, over one port, to one owner that names the page itself. Nothing in the frame
reaches the network, the console's routes or another page.*

| Option | What it costs | What it leaves | Chosen |
|---|---|---|---|
| (a) The walls frame carries both levels | One port into a frame that had none (§7), one table, one widening of the frame policy for three.js (§3.5) | Pages that need WebAssembly, dialogs, windows or more than the walls' budgets still need the artifact tier | **Chosen** |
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
| Mermaid | 12.1.0 | MIT | 3 748 365 / 1 034 531 | Diagrams from text: 4 references measured, at exactly this version. **No new bytes**: the reader library already ships this build, and the walls frame reuses that asset |

All four licences are permissive and compatible with this repository's AGPL-3.0: the build carries each library's
copyright and licence text in its third-party notices, as it does for the reader library's Mermaid today. None is in
doubt.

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
Load external offers, and the census says which listed version the console ships when the name matches.

A page may carry an `integrity` attribute, or an import map's `integrity` entry, for the CDN fetch outside the console;
the authors' page gives the values. Inside, the planner checks the shipped file against its own table and removes the
`integrity` it replaced, because a `.js` spelling is served by the `.min.js` build, whose digest differs.

```mermaid
flowchart TD
  R["A reference in the page<br/>script src, import map, import"] --> Q{"Exact listed address?<br/>library, version, file"}
  Q -- "yes" --> H{"Shipped bytes load<br/>and match their SHA-256?"}
  H -- "yes" --> I["Written into the frame<br/>as an inline script or a data: module"]
  H -- "no" --> N["Not loaded, with the census line<br/>this library could not be loaded"]
  Q -- "no, a sibling file" --> S["Today's in-walls loader"]
  Q -- "no, another address" --> E["Today's Load external offer"]
```
*Figure 2. What the planner does with a reference. Only an exact listed address is substituted, and only with bytes
whose digest matches the list. Everything else takes today's path unchanged.*

### 3.3 How the bytes arrive

| Rule | Value |
|---|---|
| Source | The npm packages, at the exact versions above, as dependencies of the PWA (Mermaid: the reader library's existing asset). Never a CDN at build or run time |
| In the build | Each library is its own lazily imported chunk (the reader's Mermaid pattern, `?raw`). The build rewrites each library's internal relative imports (three.js's `./three.core.min.js`, the addons' `three` and `../utils/…`) to the names the frame's import map gives them. No library is in the first paint's bundle: a scan pins that no entry chunk reaches a library chunk |
| When it loads | Only when the pre-scan of the page being opened finds a listed address, and only the files that page names |
| Into the frame | A classic script (Chart.js, D3) as inline script text; a module (three.js, Mermaid) as a `data:` module named by the frame's import map. Both are allowed by today's `script-src 'unsafe-inline' data:` |
| Integrity | A committed table of each file's SHA-256, the list's one definition. A test checks it against the installed package bytes; the planner checks the loaded text against it before writing it into the frame, as the reader's `mermaid` op checks its build |
| Budget | Library text does not count against the page's 64-asset, 5 MiB budget. The frame's character cap grows by the listed files' text, derived from the table, never restated. A three.js page with Mermaid at the walls' worst case comes to about 16 M characters of frame text, above the 11.2 M the rich-docs lab measured; wave L1 measures render time at that worst case, and if it is over budget the cap stays and such a page answers "too large to run here", with Open as artifact where the box has it |
| Offline | Not precached, so an install does not grow by megabytes it may never use. Each library chunk is cached on first use under its hashed name (cache first), so a page opened once online opens offline afterwards. Opened offline before that, the census says "This page needs three.js, which this device has not loaded yet. Open it once while online." |
| Who updates the list | A reviewed pull request, never an automatic bump: new version, new hashes, licence notice, the browser test, and a line in the authors' page (§9). A page pinned to the old version then falls back to Load external, so bumps are rare and say so |

### 3.4 Adding or replacing a library

A library joins the list when a page needs it and it meets every rule: a permissive licence compatible with AGPL-3.0;
it runs under the walls' policy with no further widening, or its widening is argued in §8 the same way; it fetches
nothing from the network to work; its size is stated. The same pull request adds its row here, its hashes, its notice
and its authors' line.

### 3.5 What the frame's policy must allow

Measured in §1.3. Each row is a capability a listed library uses.

| Capability | Used by | Today | Change |
|---|---|---|---|
| 2D canvas | Chart.js, D3 (canvas mode), three.js textures | Allowed | None |
| WebGL and WebGL2 | three.js | Allowed | None |
| Workers | None of the four needs one; pages may | `data:` workers allowed | None. `worker-src blob:` is not added: measured, it would break `data:` workers |
| Inline module and import map | three.js, Mermaid | Allowed | None |
| `fetch` of `data:` and `blob:` URLs | three.js's `GLTFLoader` (embedded buffers and textures) | Refused | **`connect-src data: blob:`**, only in a frame whose page loads three.js |
| `eval`, `new Function` | D3's CSV object parsers only | Refused | None: left refused, and the authors' page says so |
| WebAssembly | No listed library | Refused | None |

**The one widening.** `connect-src data: blob:` lets the page read bytes it already holds in memory. It names no host,
so no request can leave the device: measured, a network `fetch` stays refused, and a `blob:` URL the console itself made
stays unreadable from the frame, because a `blob:` URL is bound to the origin that made it and the frame's origin is
opaque. It is added by a builder of its own beside `mockupCsp` (`MOCKUP_CSP` itself does not change), only when the
planner wrote three.js into the page, and a test pins both: with three.js the directive is present, without it the policy
is byte-identical to today's. §8 carries its threat row.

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
| `pageMemory.read(key)` | No. The values are already in the frame when the page starts (the seed) | A fresh copy of the stored value, or `undefined` |
| `pageMemory.save(key, value)` | Returns a promise; the page may ignore it. `read` sees the new value at once | `{ok: true}` once the console has stored it; `{ok: false, why}` if it was refused, and then `read` returns the previous value again |

`save` with `undefined` removes the key. There is no list or clear call: a page that needs a list keeps it under one
key. That keeps the helper to the two calls you asked for.

The helper exists only while the page's scripts run (Run scripts, or Q2's remembered choice). The console reads the
page's values for the seed only then, so a page shown with scripts off costs no read.

### 4.2 Values and limits

| Rule | Value |
|---|---|
| Key | A string of 1 to 200 characters with no control characters |
| Value | What JSON can carry: a string, a finite number, `true`, `false`, `null`, an array or a plain object of those, at most 32 levels deep. Stored as its JSON text |
| One value | At most 64 KiB as JSON, the reader store's per-value limit |
| One page | At most 256 KiB and 1 000 keys |
| One project | At most 4 MiB, outside folders counted together as one |
| The whole box | At most 64 MiB |
| Rate | The console coalesces a page's saves: the latest value of each key within 500 ms goes in one write. At most 10 saves a second reach the port; more are refused `too-fast` |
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
| `not-kept-here` | "Changes are not kept on an earlier version of a page." |
| `not-saved` | "This page's last change was not saved. It will be tried again while the page is open." |

The page-side limits (`value-too-large`, `page-full`, `too-fast`) are checked in the frame too, so the promise answers at
once; the console checks them again, because the frame is not trusted.

### 4.3 Existing pages, unchanged

Four of the sixteen pages measured already call `localStorage.getItem` and `setItem`, which throw inside the walls
today. Two shapes were weighed:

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

This section decides the page's identity: what makes two openings the same page. The console decides it from the
address it already parsed, never from anything the page says.

```mermaid
flowchart TD
  A["The console opens an HTML leaf"] --> B{"Project or<br/>outside folder?"}
  B -- "project" --> C{"Which view?"}
  B -- "outside folder" --> F["scope: folder label<br/>view: none"]
  C -- "default view" --> D["view: default"]
  C -- "branch view ?ref=b" --> E["view: branch b"]
  C -- "earlier version at=sha" --> G["the same view's values,<br/>read only"]
  D --> K["Page key: scope, view, section, path"]
  E --> K
  F --> K
  G --> K
```
*Figure 3. How the console names a page. The key is built from the route, so a page cannot claim another page's name.
An earlier version reads the values of the view it belongs to and keeps no change.*

| Case | Decision | Why |
|---|---|---|
| The project and path | The page key is the scope (the project's directory name), the view, the section and the path inside it | A page's place is the one thing every opening agrees on |
| A branch view (`?ref=<branch>`) | Its own memory, separate from the default view's (open choice Q1) | A branch's copy of a page is text a session wrote and nobody reviewed. If it shared the default view's memory, a branch could read and overwrite what you kept in the reviewed page |
| An earlier version (`at=<commit>`) | Reads the values of the view it belongs to; saves refused `not-kept-here` | An old copy of the code should not rewrite what the current page keeps |
| An uncommitted draft | Shows only in a branch view, so it uses that branch's memory | Follows the view rule |
| A renamed or moved file | Its memory stays under the old path; the Settings card still lists it, to clear by hand | Git does not record a rename on the console's read path, and guessing one would move your values to a page nobody asked about |
| A page in an outside folder | Keyed by the folder's label instead of a project; no view. The folder's own rule applies: never without a signed-in session (parity spec §4.1) | The label is how the console names that folder |
| A folder removed from Settings | Its pages' memory stays, listed, to clear by hand | Removing a folder does not say what you want done with your notes |

**Two devices at once.** Each key is written last-writer-wins, in the order the server receives the saves; a save names
only the keys it changes, so two devices changing different keys never lose each other's work. The other device learns
at its next open of the page, and sooner when you return to it: when the console's window regains focus with a page
that remembers open, it asks the store for that page's revision, and if it moved it shows "This page changed on another
device." with Reload. No value is pushed into a running frame.

## 6. The store

This section names the store's owner, its one writer, its table, its routes and their gate, its limits, and what
backup and restore do with it. It ends with your control over it, with every word a person reads.

### 6.1 Owner and shape

| Question | Decision | Why |
|---|---|---|
| Owner context | Docs (C9) | A page's memory is a fact about a document, read and written only through the Docs reader |
| Where it lives | One table in `coord.db`, `docs_page_memory` | `coord.db` is already where the Docs settings and the section comments live, with migrations that refuse to start rather than open empty, and with the backup every update takes. A separate database file would need its own migrations, backup and restore |
| The one writer | `server/src/docs/pageMemoryStore.ts`, L3: functions taking the store's `DatabaseSync` by argument, synchronous, as `coord/docCommentsStore.ts` is. No route or lane holds the handle | One writer per fact (architecture spec) |
| The decisions | `server/src/docs/pageMemoryPolicy.ts`, L1: the key and value grammar, the limits, the coalesced write's verdict | Decide in L1, act in L4 |
| The vocabulary | `shared/pageMemory.ts`, L0: wire types, refusal words, limits, shared by the server, the console and the frame's helper | One definition of each limit |

**The table** (the migration takes the next free slot, measured at build time; today `main` holds 158 entries). One new
table, so an older build that opens a newer file takes the migration rule's read-as-is path and never names it.

| Column | Type | Meaning |
|---|---|---|
| `scope` | TEXT | The project's directory name, or `folder:<label>` |
| `view` | TEXT | `default`, a branch name, or `-` for an outside folder |
| `section` | TEXT | The doc section slug, or `-` for an outside folder |
| `path` | TEXT | The path inside the section or folder |
| `key` | TEXT | The page's key |
| `value` | TEXT | The value's JSON text |
| `bytes` | INTEGER | Its size, for the limits |
| `savedAt` | INTEGER | When it was last saved |
| `savedBy` | TEXT | The signed-in session's id hash, as the account gate hands it to a door, or `flag-off` while sign-in is dark |

Primary key: `(scope, view, section, path, key)`. A second index on `scope` serves the project limit. The page's
revision is the largest `savedAt` of its rows.

### 6.2 The routes

| Door | Kind | Gate | Answers |
|---|---|---|---|
| `GET /api/docs/:project/page-memory?section&path&ref` and its outside-folder twin | Read: one page's values and its room left | Session when armed; works while dark | `{ok, values, revision, room}`; never another page's values |
| `PUT /api/docs/:project/page-memory` and its outside-folder twin | Write: one coalesced batch of keys for one page | Session when armed; works while dark, recorded `flag-off` | `{ok, revision}` or a refusal word per key from §4.2's set |
| `GET /api/docs/page-memory` | Read: the list for Settings | Session when armed | Per page: scope, view, section, path, number of values, bytes, last saved. Never a key or a value |
| `POST /api/docs/page-memory/clear` | Write: clear one page, one project, or everything | Session when armed; works while dark, a narrowing | The number of pages cleared |

All four live in the docs plugin, so the docs marker check (`x-ccrc-docs: 1`, same origin, no navigation) and the gate's
origin check for writes apply. None consults the box token, so no session or coordinator writes a page's memory: it is
the console's own act, under your signed-in session. They join `DOCS_DOORS`, the auth gate's docs count and the GET
masking inventory. The outside-folder twins take the folder doors' own rule: never while sign-in is dark.

**While sign-in is dark** the console is open to whoever reaches it, and a page's memory adds nothing to that: so reads
and saves work, and a save records `flag-off` as the rank door does. Arming sign-in changes nothing stored.

### 6.3 Backup and restore

The table is in `coord.db`, so every update's backup and `overlord backup` snapshot carry it, and a restore puts it back
as it was at the snapshot. Changes after the snapshot are lost with it, as everything in `coord.db` is. **A clear is
permanent** but a restore of an older snapshot brings cleared values back; Settings says so beside Clear all. Nothing is
journalled outside the database.

### 6.4 Your control

Two places, each with its words.

**Under the page**, in the walls view's bar, once the page has kept at least one value:

```text
This page remembers 12 things (3 KB), kept by the console for every device.   [Clear]
```

Clear asks: "Clear what this page remembers? It forgets 12 things on every device. This cannot be undone." with
**Clear** and **Keep**. After it the page reloads empty. On an earlier version: "This is an earlier version. It shows
what the page remembers but keeps no changes."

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
page remembers? Every page forgets everything, on every device. This cannot be undone." The card never shows a key or a
value: what a page keeps is its own, and showing it would draw page-written text in the console.

## 7. The channel

This section designs the one crossing between the walls frame and the console. Today there is none, and many places say
so; it counts them, designs the narrowest crossing, and names the approved rows it departs from.

### 7.1 Where "no channel" is said today

Counted by reading each, on `main` at `4a4a766ea8`.

| Kind | Place | What it says |
|---|---|---|
| Spec | base spec §5.6.1 | "No message channel in either direction" for the walls frame |
| Spec | rich-docs §4.4, §4.7, §5.1 (two rows) | No window `message` listener in `pwa/src` |
| Spec | rich-docs A1 | The base rule "stays for `MockupFrame`" |
| Spec | rich-docs A2b, M8.10, M8.B5 | In `pwa/src/docs`: no `postMessage(`, `MessageChannel` or `.onmessage`; nowhere a window listener |
| Spec | parity spec §1.3, §4.4 (the PDF frame) | No extra channel, no window listener |
| Spec | HTML artifacts spec §1.3, §4.5, A11 | "Frame and console: no message channel" |
| Spec | reader lab, reader mode, draft review specs | No port, no listener, no new channel |
| Plan | completion plan, Global Constraints | "Mockups: … no MessageChannel/message listener"; "no … protocol parser or parent window-message listener" |
| Ledger | the programme ledger's brief for the artifact tier (X5) | "No channel to the console, and never a secret posted to it" |
| Scan | `pwa/test/docs-scans.test.ts`, clause W8a | `docs:postMessage`, `docs:MessageChannel`, `docs:onmessage` anywhere in `pwa/src/docs`; `message:addEventListener` and `message:onmessage` anywhere in `pwa/src` |
| Scan | `pwa/test/reader-lab-scans.test.ts` | No channel in the lab |
| Browser test | `pwa/browser/docs-mockup.browser.test.ts`, "no parent messages" | `parent.postMessage` from a scripted frame changes nothing |
| Comment | `MockupFrame.tsx`, `docs/pdf/PdfFrame.tsx`, `review/main.ts` | No channel here |

The window-listener rule stays whole: the new crossing is a transferred port, as the reader frame's is. What changes is
the walls frame's own "no channel", in the places this table names for it.

### 7.2 The crossing

```mermaid
sequenceDiagram
  participant V as Walls view
  participant O as Memory port owner
  participant F as Walls frame
  participant S as Docs routes
  V->>S: GET page memory for this page
  S-->>V: values, revision, room
  V->>F: srcdoc with the seed and a fresh nonce
  F->>F: helper defines pageMemory and localStorage
  O->>F: on first load only, hello and one port
  F->>O: ready with the nonce
  F->>O: save key value n
  O->>O: parse, limits, coalesce 500 ms
  O->>S: PUT the batch for the page the view names
  S-->>O: revision, or a refusal per key
  O->>F: saved n, or refused n why
```
*Figure 4. One opening and one save. Values reach the frame only inside its document. The frame's only message that has
an effect is a save, and the page it lands on is the one the view opened, never one the message names.*

| Part | Decision |
|---|---|
| One owner | One new file, `pwa/src/docs/mockup/memoryPort.ts` (L3), is the only file in `pwa/src/docs` that names `MessageChannel`, `postMessage` or `.onmessage`. It is built by the walls view with the page key, the seed's nonce and the routes; it decides nothing |
| The grammar | `pwa/src/docs/mockup/memoryWire.ts` (L1), one pure parser, over the vocabulary in `shared/pageMemory.ts` |
| The handshake | The reader frame's, reused as a pattern: a new `MessageChannel` per mount; on the frame's first `load` only, one `contentWindow.postMessage({t:'hello', v:1}, '*', [port])`; a fresh 128-bit nonce only in the seed, echoed in `ready`; every op before a correct `ready` is dropped; a second `load` closes the port (the frame is unmounted, as today) |
| Direction | Frame to console: `ready`, `save`. Console to frame: `saved`, `refused`. Nothing else, either way. No read op: values travel only in the seed |
| `ready` | `{t:'ready', v:1, nonce}`: 32 hex characters |
| `save` | `{t:'save', n, key, value}`: `n` a whole number below 2^31 the frame counts up; `key` per §4.2; `value` the JSON text, or absent to remove. At most 64 KiB of text in all |
| `saved` | `{t:'saved', n, revision}` |
| `refused` | `{t:'refused', n, why}`, `why` from §4.2's closed set |
| What the parser refuses | Anything not a plain object of exactly those keys; unknown ops; extra keys; `__proto__`; a wrong version; a message carrying ports; a `messageerror`; an oversize field |
| A message that fails | Dropped with no answer. After 16 dropped messages in one mount the owner closes the port, and the page's bar says "This page sent messages the console could not read. It no longer saves." |
| A save that fails at the server | `refused` with `not-saved`; the owner keeps the batch while the page is open and tries again when the connection returns. Leaving the page with changes still unsent shows "Changes on this page were not saved." |
| Where the page's name comes from | The walls view, from the route it parsed (§5). No message carries a project, a path or a key of another page |
| What a value is to the console | Data. Never evaluated, never drawn as markup, never used as a selector, an address or a path; it is sent to the server as a JSON text field and stored as one, bound as an SQL parameter, and returned only in the seed of the page that stored it |

**The helper is not a wall.** The helper runs in the page's own realm, first in its head, as the fetch shim does
(`mockup/shim.ts`), so a page can reach the port or speak on it directly. Nothing rests on it: the port's powers are
the helper's powers, and the parser, the limits and the console-chosen page key are the wall.

### 7.3 Departures from approved designs

Each row is a sentence of an approved design this departs from, and what is done instead. A later plan numbers them.

| Approved row | It said | Instead |
|---|---|---|
| Base spec §5.6.1 | "No message channel in either direction" for the walls frame | One port, owned by one file, carrying only `ready` and `save` in, `saved` and `refused` out (§7.2) |
| Rich-docs A1 | The base rule "stays for `MockupFrame`" | It stays for every frame except a scripted walls frame, which receives the memory port |
| Rich-docs A2b and M8.10 | No `postMessage(`, `MessageChannel` or `.onmessage` in `pwa/src/docs` | Allowed in `docs/mockup/memoryPort.ts` only, with a planted control elsewhere still red. The window-listener half is unchanged |
| Completion plan, Global Constraints | "Mockups: … no MessageChannel/message listener"; no second "protocol parser" | The memory port and its parser; still no window listener |
| HTML artifacts spec §1.3 | "Frame and console: No message channel" and "`MOCKUP_CSP` unchanged" | The walls frame gains the memory port; `MOCKUP_CSP` is unchanged, and a separate builder adds `connect-src data: blob:` for a three.js page |
| Parity spec §4.8 | "the mockup policy and budgets stay as they are" | The page's asset budget stays; listed-library text has its own allowance (§3.3), and the policy gains the one directive of §3.5 for three.js pages |
| Browser test "no parent messages" | `parent.postMessage` changes nothing | Still true and still tested; a new case proves a save on the port lands, and one sent with `parent.postMessage` does not |

## 8. Threat model

This section takes the page as hostile: a session wrote it, and the repository's text is not trusted. Each row is
judgement unless it names a measurement.

| # | Threat | How | What closes it | Residual |
|---|---|---|---|---|
| T1 | The page reads another page's values | Asks for them | There is no read op; the seed holds only the values of the page the console opened | None known |
| T2 | The page writes into another page's memory | Names another page in a save | No message carries a page name; the owner writes only to the view's own page key | None known |
| T3 | A branch copy reads what you kept in the reviewed page | A session edits the page on a branch | Each branch view has its own memory (§5, Q1) | If you choose shared memory for branch views (Q1), a branch copy can read and change it |
| T4 | The page floods the store | Saves in a loop | Per value, page, project and box limits; 10 saves a second; coalescing; a refusal is cheap | A page can fill its own 256 KB and its project's share until you clear it |
| T5 | A value lands in the console as markup or code | A value shaped as HTML or script | Values are never drawn: the Settings card shows counts and sizes, never keys or values; values go back only into the same page's seed, written by `scriptJson`, which no byte can end | None known |
| T6 | A value used as a path, selector or address | A value shaped as one | The console reads no value; the server binds it as an SQL parameter | None known |
| T7 | The page keeps a secret to send it out later | Stores a password typed into it | Values that look like a password or key are refused (`looks-secret`); the walls have no network | A secret the mask does not recognise can be kept. It cannot leave by the network, but see T13 |
| T8 | The page posts to the console's window | `parent.postMessage` | No window listener in `pwa/src` (unchanged), and a browser test proves it | None known |
| T9 | A navigated document receives the port | The frame navigates before its first `load` | Shell `frame-src 'none'`; hello on first load only; the nonce lives only in the seed and must come back in `ready`; a second load closes the port | As the reader frame's (rich-docs §5.1) |
| T10 | Messages cost the console before the parser sees them | Huge or many messages | Rate and size caps bound effects; 16 refusals close the port | The browser copies a message before any check, so a page can make the console tab do work. A looping page already freezes the console's tab today, because the frame shares its process, so this adds no new class |
| T11 | The page reaches the console's session, cookies or routes | Any request | Opaque origin; cookies and storage throw (measured); `connect-src` names no host (measured); the routes need the docs marker and the same origin | None known |
| T12 | The page fills the device | Storage | Values are kept on the server; the device holds the seed in memory and the library chunks in its cache, about 6 MB at most | None known |
| T13 | The page sends its values to a host you confirmed | Load external, then an image URL carrying a value | Nothing new closes it: Load external already lets a confirmed host receive what the page shows | What the page remembers joins what it can show. Load external's sentence gains "and what it remembers" |
| T14 | A listed library is tampered with | A compromised release | Exact versions, a committed SHA-256 per file checked at build and before writing into the frame, a reviewed update pull request, and the walls around it all | A tampered release the pull request's reviewer misses runs inside the walls with the page's powers, no more |
| T15 | The widening for three.js reads something it should not | `fetch` of a `data:` or `blob:` URL | Both schemes read memory the frame already holds; measured, the network stays refused and a `blob:` URL the console made stays unreadable | None known |
| T16 | Two devices fight over a key | Saves from both | Last writer wins per key; only that page's own keys are touched; the other device is told at focus | A stale device can overwrite a newer value of the same key |
| T17 | A restore brings back what you cleared | An older snapshot is restored | Settings says so beside Clear all | As stated |

**The console's own policies.** The shell CSP, the reader frame and the walls sandbox are not widened. The walls frame's
policy gains `connect-src data: blob:` on three.js pages (T15), and the console gains one port owner (T1, T2, T8 to T10).

**What a listed library adds.** Code you did not review runs in the walls with the page's powers: drawing, saving its own
values, nothing else (T14). three.js brings the one widening (T15). D3's CSV object parsers fail rather than widen.

**What level 3 would add.** A read of fleet or programme state into the frame, over the same port as a new op, would put
data the page did not have before beside its memory and its Load external hosts. So it would need: a read op whose answer
the console chooses and the page cannot steer; no Load external host on such a page, or a sheet that says so; and its own
rows here. Nothing in this design is built for it beyond keeping the port's grammar closed and versioned.

## 9. For the authors

Sessions write these pages, so the rules for writing one belong where a session looks first: a conventions page in this
repository, `docs/conventions/interactive-pages.md`, which the Docs reader already serves as the `conventions` section.
It lands in the libraries wave (§10). Its outline:

1. **What a page can do in the console.** Scripts, canvas, WebGL, modules, workers from `data:`; no network, no
   WebAssembly, no `eval`, no dialogs, no windows. The artifact tier for the rest.
2. **The listed libraries.** The table of §3.1 with the exact addresses to copy, an import map for three.js, and the
   files of three.js that are listed.
3. **Saving what the reader does.** The helper's two calls, the fallback line of §4.4, the limits and refusal words, and
   that `localStorage` works too.
4. **What not to keep.** Passwords, keys, anything private: refused when recognised, and never needed.
5. **Known gaps.** D3's `csvParse` and `tsvParse` (use `csvParseRows` or JSON); three.js's compressed-model decoders;
   pages over the walls' budgets.
6. **Checking a page.** Open it in the console with Run scripts; open the same file outside the console; both work.
7. **A short example page** that draws a Chart.js chart and keeps a tick list.

## 10. Delivery

This section orders the waves. Everything runs on the server box, which serves both the server and the console; the
fleet box gains nothing, so no box order between them is needed and an older fleet box is unaffected.

```mermaid
flowchart LR
  L1["L1 libraries<br/>console only"] --> D["L3 authors' page<br/>and acceptance"]
  M1["M1 store and routes<br/>server, ships dark"] --> M2["M2 port, helper,<br/>controls<br/>console"]
  M2 --> D
```
*Figure 5. The waves. L1 and M1 run side by side; M2 needs M1's routes; the authors' page and the acceptance rows close
both levels.*

| Wave | What it builds | What it proves | Boxes |
|---|---|---|---|
| L1, the libraries | The list's table and hashes, the lazy chunks, the planner's substitution, the import map names, the integrity check, the separate policy builder for three.js pages, the character cap, the cache rule, the third-party notices | A page naming each listed address renders with no Load external; a wrong digest is "not loaded"; a near miss (another version) takes today's path; no entry chunk reaches a library; the three.js policy differs from `MOCKUP_CSP` by exactly the one directive; render time at the worst case is within budget, or the cap holds (browser suite) | Server box, release only |
| M1, the store | `shared/pageMemory.ts`, the migration, `pageMemoryStore.ts` (one writer), `pageMemoryPolicy.ts`, the four doors and their twins, census rows | Limits at, below and above each bound; per-key last-writer-wins; the list never carries a key or a value; `looks-secret`; dark records `flag-off`; the outside-folder twins refuse while dark; a backup of `coord.db` carries the table; an older build opens the newer file | Server box; nothing calls it yet |
| M2, the crossing | `memoryWire.ts`, `memoryPort.ts`, the helper and the `localStorage` face in the frame's head, the seed, the bar line, the Settings card, the focus check, the scan's one allowance with its planted control | Every grammar refusal; a save lands for the view's page and only it; `parent.postMessage` still changes nothing; 16 refusals close the port; a navigated frame never acts; the four measured `localStorage` pages work unchanged | Server box |
| L3, the authors' page and acceptance | `docs/conventions/interactive-pages.md`; the lab rows below on the phone and desktop | The rows below | None |

| Lab row | Measures | Decides |
|---|---|---|
| IP-L1 | §1.3's walls table in WebKit (your phone) and Firefox | Any difference becomes a gap recorded for that engine, never a pass |
| IP-L2 | A three.js model page, a Chart.js page and a Mermaid page on the phone, online and then offline | §3.3's cache rule |
| IP-L3 | A page saves on the desktop, then opens on the phone | §5's two-device rule |
| IP-L4 | The worst-case page's render time on the phone | §3.3's cap |

**Left out:** memory for the artifact tier (§2); level 3 (§8); KaTeX and any library not in §3.1; IndexedDB and cookies
inside the walls; carrying a branch view's memory to the default view on merge; a reader frame (Markdown) change.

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

**Waiting on you**
- **Q1. Should a page on a branch view share what it remembers with the same page on the default view?** Recommended:
  no, each branch view keeps its own (§5, T3). The alternative: one memory per page whatever the branch, which follows
  you onto a branch but lets a branch copy a session wrote read and change your notes.
- **Q2. Once you run a page's scripts, should it run them again when you next open it, on every device?** Recommended:
  yes, kept by the console per page for every device, beside the page's memory but never inside it (the page cannot
  read or change it), with Stop scripts turning it off. The alternative: tap Run scripts on every
  open, as today; a page that remembers then shows its seed only after the tap.
- **Q3. Is the library list right: three.js 0.185.1, Chart.js 4.6.2, D3 7.9.2 and Mermaid 12.1.0?** Recommended: yes, as
  proposed (§3.1). The alternative: name another library, which joins by §3.4's rule.
- **Q4. Should pages opened as artifacts get page memory too?** Recommended: later, when you ask, as its own design
  (§2). The alternative: design it now, which adds a write door outside the console's sign-in.

**Later**
- Level 3, a narrow read-only view of fleet or programme state, over the same port as a new op (§8 says what it adds).
  Brought back by your ask.
- Page memory for the artifact tier (Q4).
- Carrying a branch view's memory to the default view when the branch merges. Brought back if branch memory proves
  tiresome.
- More libraries, by §3.4's rule; KaTeX first if a page needs mathematics.

---

*Written by Claude for the operator. Diagrams are Mermaid text; Copy Mermaid on a figure card copies the source. The
figures were checked by eye for syntax only; they are unchecked on the rendered page.*
