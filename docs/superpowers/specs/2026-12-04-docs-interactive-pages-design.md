# Interactive HTML pages in the Docs reader: approved libraries and page memory

**Spec** · 2026-12-04 · Status: Approved by the operator on 2026-12-05, after its first, second, third and fourth reviews · Owner: native Docs reader programme, wave 99 ·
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
  or another page's memory. The requests the frame's policy governs (`fetch`, XHR, sockets, workers and the like) cannot
  reach the internet, and images, scripts, styles and fonts reach only a host you confirm with Load external, as today.
  The libraries ship with the console.
- **A way out that is there today, stated.** Measured: a page whose scripts run can open a **peer connection**
  (WebRTC) to a host it names and send data that way, and a host name it chooses reaches the network's name lookup. The
  frame's policy does not govern either, and no browser setting measured closes them. That is true of every scripted
  page on the console today, so "no data in or out" is already untrue of level 1. Memory adds what the page remembers to
  what such a page could send. On 2026-12-05 you chose that memory goes ahead with that stated (Q1).
- **Where you control it.** A page that remembers says so under its view, with Clear. A "Pages that remember" card in
  Settings › Integrations, beside the Docs cards, lists every page that remembers something, with its size and when it
  last saved, and clears one page or all of them. A page you loaded an outside host on gets no memory on that opening.
- **How it works, in one breath.** The four libraries (three.js, Chart.js, D3, Mermaid) are pinned files in the
  console's build, loaded only when a page names one by its public address. The page's memory is two tables in the
  server's database with one writer. The page receives its values inside the frame when it opens, and sends changes
  over one checked port that a worker of the console's own holds. Where the browser runs the page in a process of its
  own, as desktop Chromium does, a flood of messages then does not stall the console (measured); where it does not, a
  flood costs what a page stuck in a loop already costs, and your phone is unmeasured. The console, never the page,
  decides which page a value belongs to.
- **What you decided.** On 2026-12-05 you answered the three questions as recommended: "All three as recommended:
  page memory goes ahead with the gap stated; a tap stays on every open; 3D models allowed". So memory goes ahead with
  the peer-connection way out stated (Q1); a page's scripts still start only when you tap, and "always run this page"
  is not built (Q2); and three.js pages may load models, through one narrow widening of the frame's policy that a
  decision of 2026-10-13 said never (Q3). Four more choices were technical, and the coordinator decided them; you
  overruled none. All of it is under Agreed in "Where things stand", and nothing waits on you.

## 1. Context

This section states what you decided and how it is on record, what exists today, what was measured for this design,
and the boundaries that do not move.

### 1.1 What you decided

Your own words on record are the two sentences of 2026-12-03. Your answer of 2026-12-05 to this design's three
questions is the option you picked, in the option's own words, not words you wrote (amended 2026-12-05; plan wave 100,
review 5's C1). On 2026-12-04 you chose an option as it was put to you;
the wording below is quoted from the programme coordinator's brief for this wave, which records it, and is not your
words. The brief does not name the option; "option C" is the name the coordinator's rulings on this design give it,
and this design uses that name.

| Date | What is on record | Where it is recorded | What it settles here |
|---|---|---|---|
| 2026-10-13 | Share and export, decision 2: "Vendoring a diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened." | The share and export design's decision 2 | Its first half is superseded by your choice of 2026-12-04 (option C's "approved libraries"). Its second half is departed from by your answer of 2026-12-05 to Q3, for three.js pages only (§3.5) |
| 2026-11-19 | Your ruling on parity conflict C3 (ask 598), as the parity design records it: "C3 is ruled: the artifact tier runs them on its own site, and the mockup policy and budgets stay as they are." | The parity design, §4.8 and its conflicts table | The page's own budgets stay exactly as they are. The frame's internal size limit grows only to carry the listed libraries and the remembered values, and only if wave LIB's render check at the worst case passes; if it does not, the limit stays (§3.3, §7.3); the coordinator decided that, under Agreed. The policy half is Q3 |
| 2026-12-03 | Your words: "I'm tired of only being able to look at .md files, I'd rather be able to look at html files with all the bells and whistles and be able to interact with them." Of three levels offered: "do 1 and 2 now, we can do 3 later" | Quoted word for word in the coordinator's brief | Level 1, richer display: scripts and an approved list of well-known libraries, offered as "no data in or out" (already untrue today, §1.3). Level 2, memory: the page remembers what you did in it, kept per page. Level 3, a read-only view of fleet or programme state, is Later |
| 2026-12-04 | You chose option C. The brief's words for it: "the page stays walled off, gets the approved libraries and one small built-in helper, "save this value" and "read this value", stored by the console against that one page, so it follows them between phone and desktop; the page reaches nothing else; no new address for them to run" | The coordinator's brief for this wave, which paraphrases the option; the name "option C" comes from the coordinator's rulings; the programme ledger holds no entry for it | The carrier (§2), the helper (§4), the store (§6), the channel (§7); and, from the option's "the page reaches nothing else", the outside-host rule (§5.4) |
| 2026-12-05 | Your answer to this design's three questions: "All three as recommended: page memory goes ahead with the gap stated; a tap stays on every open; 3D models allowed" | Your answer to the coordinator's item that put the three questions to you; quoted word for word in the coordinator's ruling on this design | Q1: memory goes ahead, with the peer-connection way out stated (§1.3, T18). Q2: a tap stays on every open, so "always run this page" is not built (§6.6). Q3: three.js pages gain `connect-src data: blob:` (§3.5). None of the coordinator's four decisions under Agreed was overruled |

### 1.2 What exists

| Piece | Today | Source |
|---|---|---|
| The walls frame | An HTML leaf renders in a `srcdoc` frame, sandbox `""` until you tap Run scripts and then exactly `allow-scripts`, under `MOCKUP_CSP`, with the page's sibling files inlined (64 assets, 5 MiB) and a fetch shim for relative `fetch`; Load external adds a confirmed origin to four directives. The Run scripts choice is never remembered | `pwa/src/docs/MockupFrame.tsx`, `pwa/src/docs/mockup/policy.ts#MOCKUP_CSP`, `mockup/shim.ts`, parity spec §4.8, base spec §5.6.5 |
| The artifact tier | A page opened as an artifact runs on two names of its own, outside the console's site, with a capability URL. It needs `ccrc expose artifacts` and two more public names | HTML artifacts spec §2, §3; `server/src/docs/routes.ts#registerDocsArtifactRoutes` |
| The reader frame's store | The Markdown reader frame writes reading state over its port (`store.set`) into the console's localStorage, per device, and the value only ever returns as seed data | rich-docs spec §4.4 `store.set` row, G7 |
| Channels | No message crosses between the walls frame and the console, either way, and the console holds no window `message` listener (§7.1 counts where this is said) | base spec §5.6.1; rich-docs §4.4, A1, A2b |
| Docs data in `coord.db` | One console-wide Docs settings row (`docs_settings`) and the section comments (`doc_comments`); the comments' one writer is `server/src/coord/docCommentsStore.ts`, context C5 | `server/src/coord/schema.ts` entries 131 and 148 |
| Which commit a read is on | Every committed read of a page answers the commit it read the page at and `onRef`: whether that commit is contained in the ref it was served from (`contains`, `not-contained` or `unmeasured`, never a guess). A draft read answers no commit | `on_ref` in `ccd/ccd`; `shared/docs.ts` (`DocsShowOk`) |
| Which ref a view is served from | The tree read answers the full name of the ref it served, its side (local or origin) and how it got there: for the default view `default:origin-head`, `default:origin-main`, `default:origin-master`, `default:local-main` or `default:local-master`, the last two a default with no origin behind it | `shared/docs.ts` (`DocsTreeOk`'s `ref`) |
| Where an outside folder is | Only the folder list read (`docs-folder --list`) answers a folder's registered path, and only one door passes it on, Settings' `GET /api/docs-folders/paths`; every other answer is scanned for absolute paths | `server/src/ccdargv.ts`, `server/src/docs/routes.ts`, parity spec |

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

*Dated clause, 2026-12-08 (closeout, on the import map row above).* The row is what a bare frame did: an import map entry
naming a `data:` module worked there, and the measurement stands. In the console the page never gets that far. A map with an
entry that names a `data:` address is refused whole, before any engine sees it: first by the map reader
(`pwa/src/docs/mockup/modules.ts#readImportMap`, which admits a value only as a path or an `https:` URL), then, for a path
value, by the planner's refusal of the map (`plan.ts#importMapRefusedBy`), and the loader's built page then carries no such
map and no such address (pinned by "loader: an import map naming data: is refused" in `pwa/test/mockup-loader.test.ts`). So
the walls page's row shows refused in every engine here, and a refusal on it is the console's, not the engine's; opened
outside the console the same row works. The lab protocol's row "Whose refusal the import map row is"
(`docs/conventions/interactive-pages-lab/protocol.md`) says the same for the lab.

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

The design's second review measured the rest independently, in both builds, and found no wall either: the directive
as a real response header as well; `Permissions-Policy` denying all 75 features the engine lists, in every delivery;
`Document-Policy`; the `credentialless` attribute; `frame-src 'none'; child-src 'none'` with the constructors frozen
before page script (a nested `srcdoc` still sent); and a frame-removing observer, which a declarative shadow root
defeated. Frozen constructors alone stop direct use only. It also measured how much leaves:

| Leaves by this road | How much |
|---|---|
| Today, with no memory: the page's own text and what you do in it; the console's address (`location.ancestorOrigins`, even with no referrer); your device's network address (the packets' source) | 232 page-chosen characters per connection check's user name and 447 per relay user name; 500 connections from one page delivered 128 000 characters (about 96 KB) in about 20 s |
| With memory, added: the seed, which holds every value kept for that page on every device, and under every version that shares its key (earlier versions on `contains`, later merged ones) | A full page's 256 KiB in about a minute, extrapolated from the rate above |
| By name lookup (DNS): a host name the page chooses for `stun:` reaches the resolver, so data written into a name leaves even where packets to the host would be blocked | Seen in 2 of 2 runs, with every name mapped to "not found" so nothing left the test box; a refused `fetch`, a refused image, `dns-prefetch` and `preconnect` left no resolver line |
| A data channel to the host, which could also bring data in | Unmeasured |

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

The second review reproduced the class with other figures: isolated, 4.7 s and 12.1 s on the main thread against 84 ms
and 95 ms worker-held, and ending the worker freed the main thread at once; not isolated, 3.6 s and 18.3 s worker-held,
and a 4.0 s gap came after the worker was ended, because there the frame's own posting runs on the shared thread. It
also measured memory: the console's process peaked at about 2.1 GiB under a flood whether the worker or the main thread
held the port, against 119 MiB with the port closed, and today's `parent.postMessage`, with no port and no listener,
costs about 1.9 GiB too. So the port moves time, not memory, and the memory cost of a flood is already on `main`.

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
| `MOCKUP_CSP` | Unchanged. The one widening you chose (Q3, 2026-12-05) is a separate builder, for three.js pages only | the decision of 2026-10-13; `mockup/policy.ts` |
| Run scripts is never remembered | Kept: you chose on 2026-12-05 that a tap stays on every open (Q2) | base spec §5.6.5, M5.14 |
| The reader frame | Unchanged: its port, ops, CSP and store | rich-docs §4 |
| The artifact tier | Unchanged | HTML artifacts spec |
| The fleet box | No ccd verb, no grant, no fleet-side file. The fleet reads this design uses all exist today: the tree and committed reads the reader already makes, and, on an outside folder's page only, the folder list read, which the server makes for the memory doors as it does for its folder doors (§5.1) | §5.1; §10 (every wave runs on the server box) |
| Absolute paths | Only Settings' paths door answers a folder's path. The memory doors answer none, and never the digest of one | parity spec; `server/src/docs/routes.ts` |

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
| Anchor | The commit a branch view's page was read at when it first kept something there. Memory is used on that branch only while the anchor is still in the branch's history |
| Default ref | The ref the default view was served from when its page first kept something. Memory is used in the default view only while the default view is served from that same ref, from origin |
| Way out | A route by which a scripted page sends data off the device that the frame's policy does not govern: today a peer connection, and the name lookup it makes |

## 2. The carrier

This section decides where interactive pages run: in the walls frame, in the artifact tier, or both. Option C, which you
chose on 2026-12-04, has no new address, and the artifact tier needs two more public names at setup, so the walls frame
must carry the outcome on a box without them.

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
reaches the console's routes or another page, and the requests its policy governs cannot reach the network; a peer
connection, which the policy does not govern, can (§8, T18).*

| Option | What it costs | What it leaves | Chosen |
|---|---|---|---|
| (a) The walls frame carries both levels | One port into a frame that had none (§7), two tables, and the one widening of the frame policy for three.js that you chose (§3.5, Q3) | Pages that need WebAssembly, dialogs, windows or more than the walls' budgets still need the artifact tier | **Chosen** |
| (b) The artifact tier carries both | Two more public names and `ccrc expose artifacts` before anything works; a page opens in a new tab | Option C, which you chose: no new address. A box without the tier gets nothing | Rejected |
| (c) Both now | (a) plus a write door reachable from another site, keyed by a capability, beside a listener that today has four read-only routes | A second channel and a second identity rule for one feature | Rejected for now |

**Memory for the artifact tier: later, on your ask** (decided by the coordinator; under Agreed). A page opened as an artifact already runs on a real origin, so the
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

The list at these versions was decided by the coordinator (under Agreed); you may overrule it.

| Library | Version | Licence | Raw / gzip | Why it earns its place |
|---|---|---|---|---|
| three.js, with `OrbitControls`, `GLTFLoader` and the two utilities it imports | 0.185.1 | MIT | 1 647 094 / 424 317 | 3D: 12 of the references measured; models and orbit views are what the 3D pages do. Both the WebGL build (`three.module`) and the WebGPU build (`three.webgpu`, `three.tsl`) ship, because the pages import both; WebGPU falls back to WebGL2 where no adapter is found |
| Chart.js | 4.6.2 | MIT | 212 619 / 71 904 | Charts: line, bar, pie, scatter and their kin in one file, drawn on a canvas, no `eval` |
| D3 | 7.9.2 | ISC | 280 622 / 92 102 | Everything Chart.js does not draw: custom diagrams, graphs, trees, scales and axes in SVG. Its CSV and TSV object parsers do not work inside the walls (they need `new Function`); `csvParseRows` and JSON do (§9) |
| Mermaid | 12.1.0 | MIT | 3 748 365 / 1 034 531 | Diagrams from text: 4 references measured, at exactly this version. The bytes come from the reader library's package, which the console already depends on at this version, but its module build (`mermaid.mjs`) is **new to the console's build**: today the build imports only `mermaid.frame.js`, for the reader frame |

All four licences are permissive and compatible with this repository's AGPL-3.0, and none is in doubt. The console ships
no third-party notice for any of them today, Mermaid included: wave LIB adds one notices file to the build carrying each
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
then loads an outside host has no memory on that opening (§5.4).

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
| Budget | Library text does not count against the page's 64-asset, 5 MiB budget, and that budget and the 2 MiB page limit stay exactly as the ruling of 2026-11-19 left them (§1.1). The frame's character cap, `MOCKUP_MAX_SRCDOC_CHARS`, is today derived from the page and asset limits only; wave LIB adds two terms to its derivation, never a second literal: the listed files' text, derived from the table, and the seed at its worst case (a full page's 256 KiB, keys counted (§4.2), with the JSON around each of its at most 1 000 entries, which `scriptJson`'s escapes can grow to at most six characters per byte). A three.js page with Mermaid and a full seed at the walls' worst case comes to about 17.5 M characters of frame text, above the 11.2 M the rich-docs lab measured; wave LIB measures render time at that worst case, and if it is over budget the cap stays and such a page answers "too large to run here", with Open as artifact where the box has it. Then listed-library text, now written into the frame, counts against the unchanged cap, so a page near the cap that runs today with the library loaded from outside could answer that too. The size limit grows only if the render check passes (the coordinator's decision under Agreed). Amended 2026-12-05 (plan wave 100, the coordinator's ruling on review 5050's N14): the seedless helper's own length joins the cap on every outcome, D-9377 in the plan's deviations |
| Offline | Not precached, so an install does not grow by megabytes it may never use. Today's service worker precaches every `.js` chunk its `globIgnores` does not exclude and has no runtime cache for hashed chunks (`pwa/vite.config.ts`), so wave LIB makes two changes there: the library chunks join `globIgnores`, beside `mermaid.frame-*.js`, and one runtime cache rule answers them cache first under their hashed names. A page opened once online then opens offline. Opened offline before that, the census says "This page needs three.js, which this device has not loaded yet. Open it once while online." Narrowed (amended 2026-12-05; plan wave 100, the coordinator's ruling on review 5050's G9, recorded for the operator): the library's files are kept on the device after the first load, so a later opening does not fetch them again; the page itself is read from the console's server, as every Docs page is, so it does not open offline, and no cache of Docs reads joins this build. The census sentence is the one true of its only trigger, the page read and then the library could not be loaded: it says so, and that running the scripts again with a connection fixes it. Withdrawn (amended 2026-12-05; plan wave 100, the coordinator's ruling on review 5052's F2): the two sentences "A page opened once online then opens offline" and "Opened offline before that, the census says …", and the remedy the clause before this one names, running the scripts again. The one statement that stands: the library's files are kept on the device after the first load, a page is not opened offline, and when the page was read but a library could not be loaded the census says "{library} could not be loaded, so this page was shown without it. Reload the console once this device has a connection, then open this page again." Running the scripts again re-reads nothing |
| Who updates the list | A reviewed pull request, never an automatic bump: new version, new hashes, licence notice, the browser test, and a line in the authors' page (§9). The registry is already ahead of the list (three.js 0.187.0, Mermaid 12.4.1), so a page written today against the newest release names an unlisted version: it meets today's Load external offer for the CDN, and if it is loaded, no memory on that opening (§5.4). The authors' page leads with the listed versions for that reason |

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
| `fetch` of `data:` and `blob:` URLs | three.js's `GLTFLoader` (embedded buffers and textures) | Refused | **You chose it (Q3, 2026-12-05):** `connect-src data: blob:`, only in a frame whose page loads three.js |
| `eval`, `new Function` | D3's CSV object parsers only | Refused | None: left refused, and the authors' page says so |
| WebAssembly | No listed library | Refused | None |

**The one widening, which you chose (Q3).** The decision of 2026-10-13 says `MOCKUP_CSP` "is never widened". Leaving
the constant alone and widening through a second builder would honour the words and not the decision, so this design
did not decide it and put it to you; on 2026-12-05 you answered "3D models allowed". What was measured, by this design
and again by its second review:

| `connect-src data: blob:` opens | It does not open (0 hits at the listener under both policies, measured) |
|---|---|
| `fetch` and XHR of a `data:` URL, and of a `blob:` URL the frame made itself: bytes the page already holds in memory | `fetch` to any host, `no-cors` included, and XHR; `sendBeacon`, `EventSource`, WebSocket, WebTransport; `import()` and workers from `blob:`; prefetch, preload and `ping`; a network image or font; service worker registration; `window.open`; a form post; navigation and meta refresh; a `blob:` URL the console made, or a sibling frame's |

It does not touch the peer-connection way out either way: that road is outside the policy (§1.3). Without it, three.js scenes built in code work, and a
model whose buffers or textures are embedded (a `.glb`, or a `.gltf` with `data:` buffers) does not load inside the
walls. With it, as you chose, it is added by a builder of its own beside `mockupCsp`, only when the planner wrote three.js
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
| `pageMemory.save(key, value)` | Returns a promise; the page may ignore it. `read` sees the new value at once | `{ok: true}` once the console has stored it; `{ok: false, why}` if it was refused, and then `read` returns the last confirmed value again. While the server's answer could still change (no answer, an expired sign-in, a server error) the promise waits: the change is tried again while the page is open, and the page is told only how it ends, never "refused" and then "landed after all". An answer that would be the same on every retry settles it `not-accepted` (§6.3). A page should never wait on a save before it goes on |

`save` with `undefined` removes the key. There is no list or clear call: a page that needs a list keeps it under one
key. That keeps the helper to the two calls option C names.

The helper exists only while the page's scripts run, after you tap Run scripts. The console reads the page's values for the seed only then, so a page shown with scripts off
costs no read. An opening that has no memory (§5.3, §5.4) still gets the helper: `read` answers `undefined` and `save`
answers `{ok: false, why: 'no-memory-here'}`, so a page written for memory still runs.

### 4.2 Values and limits

Every limit below is defined once, in `shared/pageMemory.ts`, and the frame's helper, the port worker, the console and
the server all read that one definition. A size is the UTF-8 byte count of the JSON text; a string's length in UTF-16
units is never more than its UTF-8 byte count, so a cheap length check can stand in for the byte check as an upper
bound.

| Rule | Value |
|---|---|
| Key | A string of 1 to 200 Unicode code points with no control characters, well formed: a lone surrogate is refused, because it does not survive UTF-8. So at most 400 UTF-16 units and 800 UTF-8 bytes |
| Value | What JSON can carry: a string, a finite number, `true`, `false`, `null`, an array or a plain object of those, at most 32 levels deep. Stored as its JSON text |
| One value | At most 64 KiB (65 536 bytes) as JSON, the reader store's per-value limit |
| One `save` message | Measured as the sum of the lengths, in UTF-16 units, of the message's string fields. Room for the largest admitted value's JSON text (65 536, since its UTF-16 length is never more than its UTF-8 bytes), the longest key (400) and the rest of the envelope (512): 65 536 + 400 + 512 = 66 448 units. A value the helper admits always fits, so no save the helper sends is ever dropped for size; it is answered |
| One write request | The doors' body limit is 1 MiB (1 048 576 bytes), set from this module, not left to the server framework's default of the same size. The console cuts what it has coalesced into requests in order, removals first as §6.3's step 5 applies them, each request a batch of its own with its own id, before the next change would take the body past the limit; one batch in flight still holds. Each part after the first waits for the next 500 ms tick as well as for the answer to the part before it, so the console sends at most one batch per 500 ms whether or not a set was cut; saves made meanwhile gather behind the parts still waiting, as §6.3's next batch does. The largest single change fits alone: its key at most 800 bytes, its value's JSON text at most 65 536 bytes and at most doubled (131 072) when escaped as a JSON string field, plus its seen `rev` and field names, under 133 000 bytes. So a change the helper admits always fits, and no request is refused for size |
| One page | At most 256 KiB and 1 000 keys. The 256 KiB counts keys: a page's size is the UTF-8 bytes of its keys and of its values' JSON texts together |
| One project | At most 4 MiB, outside folders counted together as one |
| The whole box | At most 64 MiB, and at most 4 096 pages (`PAGE_MEMORY_MAX_PAGES`). A batch that would make a page row past the 4 096th, a set on a page the box keeps no row for, is refused whole `not-accepted`, never `box-full`, and no row is made; a page that has a row goes on saving, and a batch of removals only is answered as before. The catch: a Clear empties a page's row but keeps it, so it frees bytes, not a page's place, and nothing frees a place yet (amended 2026-12-08; plan wave 119, the coordinator's ruling, call 4379; D-9504) |
| One batch's changes | At most 2 000 (`PAGE_MEMORY_MAX_CHANGES`, twice a page's 1 000 keys, so a page can be emptied and filled again in one batch); a batch with more is refused 400 `bad-batch`, as a malformed one is. The rate limit's count is twice this. A key the key rule refuses, or a value nested deeper than 32 levels, refuses the whole batch `bad-batch` too, rather than one key (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I1 and N2) |
| One page's kept answers | `recentBatches` holds at most 8 answers, each its id, a 16-hex digest, two revisions and one letter per change, so the column is at most `PAGE_MEMORY_MAX_KEPT_BYTES` (about 17 KB), defined in `pageMemoryPolicy.ts` beside its inputs. No key text is kept there (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I1) |
| The reads' mask | The five reads are masked item by item: every key and value through the masker's single-string pass, each under its own budget, rather than the whole answer under one frame's budget. So a value the write's probe let in is read back byte for byte however many values the page holds; a read's masking cost is bounded by the page's size (256 KiB), not by one frame's budget. The two writes on the project and folder paths are answered the same way, since the mask is chosen by the route's path and their answers' strings are keys the probe passed. Every other route keeps the frame budget (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I2). "Read back byte for byte" holds while the masker has one or two live key generations: one item's budget is shared among the live generations, so with three or more, a value made of very many runs of a held secret's length (about 2 700 or more 20-byte runs at three) can read back as the mask's too-large notice. It fails closed: no secret text leaks, and the console treats a notice in a seed as a failed read (amended 2026-12-06; plan wave 108, the coordinator's ruling on review 5105's F5). Such a value reads back as the notice only if the write's probe let it in while fewer generations were live: the probe masks under the generations live at the write, so at three it cuts such a value and the write refuses it `looks-secret`. The cost bound above is for one live generation: every candidate run is checked under each live generation, so a read's hashing is bounded by the page's size times the number of live generations, and each item's own budget still caps it at 8 192 checks (amended 2026-12-07; plan wave 111, a finding carried into wave M2b) |
| Rate | Saves are coalesced before anything counts them. The frame's helper, and the `localStorage` face through it, keeps the latest state of each key and posts what changed at most once every 500 ms (a flush), one message per changed key, a removal counting as one just as a new value does. So one flush carries at most 2 000 messages: removals of the at most 1 000 keys the page holds, and at most 1 000 keys set, since a set past the page's 1 000 keys is refused `page-full` in the frame and never posted. The port worker counts messages over a sliding 500 ms window and refuses `too-fast` past 4 000: room for two whole flushes inside one window, because flushes posted 500 ms apart arrived as little as 432 ms apart (measured by the third review); 2 × (1 000 + 1 000) = 4 000. A page using the helper meets it only if three of its flushes arrive within one window, that is, only when delivery of its posts is held back by more than a window; a page that posts on the port itself can meet it at will. `memoryWire.ts` owns that verdict. The console then coalesces again and sends at most one batch per 500 ms, a part of a cut set counting as one (the "One write request" row; amended 2026-12-05, plan wave 100, review 5's C5) |
| A value that looks like a password or key | Refused `looks-secret`, as the Docs settings door refuses one: the console's answer mask would alter it on the way back, and a page has no business keeping one. A key is put to the same probe and refused the same way, key by key: it comes back in the read's values and the write's results, so the mask would alter it too, and no answer is exempted from the mask (amended 2026-12-05; plan wave 100, the coordinator's ruling on review 5050's G4). The probe is the reads' own item mask, and a key or value that already carries the mask's notice text is refused the same way, since it would read back as if masked (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I2 and I3) |

**What the page is told at a limit.** `why` is one of a closed set, each with the sentence the console shows under the
page when it happens:

| `why` | Sentence under the page |
|---|---|
| `value-too-large` | "This page tried to keep a value larger than 64 KB. It was not kept." |
| `page-full` | "This page has used all of its room (256 KB). Clear it to keep more." |
| `project-full` | "Pages in this project have used all of their room (4 MB). Clear some under Settings › Integrations › Pages that remember." |
| `box-full` | "Pages on this console have used all of their room. Clear some under Settings › Integrations › Pages that remember." |
| `too-fast` | "This page sent changes faster than the console takes them. Its last changes were not kept." |
| `looks-secret` | "This page tried to keep something that looks like a password or key. It was not kept." |
| `changed-elsewhere` | "This page changed in another tab or on another device. Reload to see it; this change was not kept." with Reload |
| `cleared-elsewhere` | "What this page remembered was cleared. Reload to start again; this change was not kept." with Reload |
| `not-kept-here` | "Changes are not kept on an earlier version of a page." |
| `no-memory-here` | The sentence of §5.3's table that says why this opening has no memory |
| `not-accepted` | "The console could not accept this page's last changes. They were not kept." Sent for an answer to the whole batch that would be the same on every retry (§6.3) |

One state is not a refusal and is never sent to the page: while a batch waits to be tried again, the bar says "This
page's last change is not saved yet: {reason}. It is tried again while the page is open.", the reason being "the
server did not answer", "your sign-in has expired; sign in again", "sign-in is off, and pages in outside folders keep
nothing while it is off" or "the server had an error", and leaving the page then says "Changes on this page were not
saved."

The page-side limits (`value-too-large`, `page-full`) are checked in the frame too, so the promise answers at once; the
console checks them again, because the frame is not trusted.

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
and `length` read and write the same values as the helper, as strings, through the helper's coalescing; `setItem`
throws `QuotaExceededError` at once only for a value or page over its size limit, as browsers do, and never for how
often it is called, so a page that writes on every keystroke works as it does on the web. If the port worker does
refuse `too-fast` (§4.2), `getItem` returns the last confirmed value again and `too-fast`'s sentence shows under the
page, since the face's own call has already returned. `sessionStorage` is answered by a copy that lives for the visit and is never saved.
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
  B -- "outside folder" --> F["scope: label and path digest,<br/>the path read by the server<br/>view: -"]
  B -- "project" --> C{"Which view?"}
  C -- "default view" --> D{"Served from origin,<br/>from the row's default ref?"}
  D -- "served from origin, and the row's ref<br/>or nothing kept yet" --> DK["view: :default"]
  D -- "no: a local default,<br/>a changed one, or unmeasured" --> Z
  C -- "?ref=b, the default branch's own name included" --> E{"A draft, and nothing<br/>kept on b yet?"}
  E -- "yes" --> Z
  E -- "no" --> AN{"The row's anchor<br/>still in b's history?"}
  AN -- "yes, or nothing kept yet" --> BK["view: refs/heads/b"]
  AN -- "no, or unmeasured" --> Z
  C -- "an earlier version, served from view V" --> G{"onRef contains on V,<br/>and V's own check passes?"}
  G -- "yes" --> H["V's values, read only"]
  G -- "no, or unmeasured" --> Z
  DK --> K["Page key: scope, view, section, path"]
  BK --> K
  F --> K
  H --> K
```
*Figure 3. How the console names a page, and when an opening gets no memory. The key is built from the route and the
reads, so a page cannot claim another page's name. No branch name can spell the default view's key; the default view
uses memory only while it is served from the same origin ref; a branch view only while its anchor is in the branch's
history; and an earlier version takes its view's own check as well as its own `onRef`.*

### 5.1 The page key

| Part | Spelling | Why |
|---|---|---|
| Scope | The project's directory name; for an outside folder `folder:<label>@<digest>`, the digest the first 16 hex characters of the SHA-256 of the folder's registered absolute path | A label removed and added again for another folder is another scope; the same folder added again under the same label finds its memory, and one folder under two labels has two memories |
| View, default | `:default` | The bare-branch grammar (`DOCS_BARE_REF_RE_BODY`) never admits `:`, so no branch name can spell it. A branch called `default` is `refs/heads/default` |
| View, branch | `refs/heads/<b>`, built from the branch the read resolved, whether it served the local branch or the origin one; never `origin/<b>` or the name as typed | One spelling per branch view. `?ref=<the default branch's own name>` is a branch view like any other (`refs/heads/main`, say), with memory separate from `:default`: a ref view can show uncommitted drafts, so it is not the reviewed page |
| View, outside folder | `-` | An outside folder has no views |
| Section, path | The doc section slug and the path inside it, exactly as the route parsed them, for a project page and an outside folder's page alike | An outside folder has the same six sections (`folder-path` routes carry one), so `<folder>/specs/board.html` and `<folder>/plans/board.html` are two pages with two keys |

**Where the folder's digest comes from: the server.** The console never holds a folder's path or its digest: only
Settings' paths door answers a path, and every other answer is scanned for one. The memory doors' folder twins take the
label from the route and make the folder list read themselves (`docs-folder --list`, the read the folder doors already
make through the agent), take that label's registered path, and build the scope from it inside the server; no answer
carries the path or the digest. That is one fleet read per folder-page call: a seed read at opening, and a write at most
twice a second while the page saves. A label the list no longer holds is answered `no-memory-here` with §5.3's "no
longer in Settings" sentence; a list that cannot be read is answered with its "could not be checked" sentence instead,
since the folder may still be registered.

### 5.2 The cases

| Case | Decision | Why |
|---|---|---|
| A branch view (`?ref=<branch>`) | Its own memory, separate from the default view's (decided by the coordinator; under Agreed) | A branch's copy of a page is text a session wrote and nobody reviewed. If it shared the default view's memory, a branch could read and overwrite what you kept in the reviewed page |
| An earlier version (`at=<commit>`, or a `?ref=` naming a tag or a commit, which the reader rewrites to one) | Seeded, read only, with the values of the view it was served from only when two checks pass: that read's own `onRef` answered `contains`, and the view's own check of §5.3 passes (a branch view's anchor still in the branch's history; the default view served from the row's default ref, from origin). Saves refused `not-kept-here`. Anything else: no memory | A commit on no branch, or on a hostile branch, is code nobody reviewed; it must not read what the reviewed page keeps. `?ref=ws/x&at=<a commit on a re-made ws/x>` takes the same anchor check as `?ref=ws/x` itself, so the earlier-version road is never wider than the view's |
| A branch name reused | The branch view's anchor (§5.3): memory is used only while the anchor is in the branch's history. A branch deleted and made again from a commit that does not contain the anchor, or rewritten past the anchor, gets no memory, and the bar says why; Clear starts it afresh | A later workspace that takes an old branch name must not read what was kept on the earlier one. The check proves ancestry, not identity: a later branch of the same name inherits whenever it is made from the anchor commit or a descendant of it, whatever became of the earlier branch (a squash, rebase or fast-forward merge, or no merge at all). A fresh branch with no commit of its own is anchored on a default-branch commit, so any later branch of that name made from the default branch inherits. Any session that can make a branch in the project can do this, a hostile one from the anchor commit on purpose; the tap still stands in front of it (§5.3, §8 T19) |
| The default branch changed or local | The default view's default ref (§5.3): memory is used only while the default view is served from the same origin ref it was first kept under. A default with no origin behind it keeps nothing | The default view is the reviewed record only where origin's default branch is what it serves |
| A folder label reused | Covered by the scope's digest (§5.1) | As above |
| A file deleted and made again at the same path | Same key. On the default view both copies were reviewed and merged; on a branch view the anchor rule applies | Stated as a residual (§8, T19): a page made again reads what the earlier page kept until you clear it |
| An uncommitted draft | Shows only in a branch view. It uses that branch's memory once the page has an anchor, set from a committed opening; a draft read answers no commit, so a draft on a page with no anchor yet keeps nothing | An anchor must name a commit at which the page exists |
| A renamed or moved file | Its memory stays under the old path; the Settings card still lists it, to clear by hand | Git does not record a rename on the console's read path, and guessing one would move your values to a page nobody asked about |
| A page in an outside folder | Keyed by the folder's scope; no view. The folder's own rule applies: never while sign-in is dark (parity spec §4.1) | The label is how the console names that folder |
| A folder removed from Settings | Its pages' memory stays, listed, to clear by hand | Removing a folder does not say what you want done with your notes |

### 5.3 When an opening gets memory: the default ref and the anchor

The reader's default view is served from origin's default branch when the project has an origin, and otherwise from a
local `main` or `master`; a local `git remote set-head` or a renamed default branch changes which ref that is, with no
ccd verb. A branch name can be deleted and made again. So the page row records where its memory was first kept, and an
opening uses that memory only while the same place still holds.

| | The default view | A branch view |
|---|---|---|
| What the row records | `defaultRef`: the full name of the ref the default view was served from (the tree read's `ref.served`, such as `refs/remotes/origin/main`) | `anchor`: the commit the page was read at (the committed read's `commit`) |
| Who sets it, and from what | The server, when the first value lands on the row, or the first after a clear, from the batch's `servedRef` and `servedVia`, which the console copies from its tree read. Only an origin `via` (`default:origin-head`, `default:origin-main`, `default:origin-master`) may set it | The server, when the first value lands on the row, or the first after a clear, from the batch's `servedAt`, which the console copies from its committed read of the page. A draft read answers no commit, so it can never set one, and an anchor always names a commit at which the page exists |
| On the wire | The read answers `defaultRef`; every write carries `servedRef` and `servedVia`, and the server refuses `no-memory-here` a write whose served ref is not the row's or whose `via` is local | The read answers `anchor`; every write carries `servedAt`, which the server records only on a row with no anchor and otherwise ignores. A write with no `servedAt` on a row with no anchor is refused `no-memory-here` |
| Checked, before the console seeds | Its own tree read: an origin `via`, and `ref.served` equal to `defaultRef` | One committed read of the page at the anchor through the same branch view (`?ref=<b>&at=<anchor>`), which resolves the branch as the view does (the newer of the local and the origin branch, `ref.side` saying which) and answers `onRef` against that same served ref: seed only on `contains`. The server does not re-check it; the console does not open the port unless it passed |
| Clear | Deletes the values and keeps the row with its revision and epoch raised, and empties both `defaultRef` and `anchor`; the next value kept sets them afresh from that opening | The same |

Reads it costs: the default view's check is the tree read the view already made; a branch view's is one committed read
more, on the read lane the reader already uses, only when the page has kept something on that branch; an earlier
version adds its view's check to its own read.

**What remains.** For the default view: what is treated as reviewed is whatever this box's copy of origin's default
branch points at, as the default view already treats it, and a session on the box can move that copy without a fetch
(`git update-ref` on the remote-tracking ref, or pointing the remote elsewhere and fetching); the ref's name and its
`via` stay the same, so the check passes (T3). For a branch view: the anchor proves ancestry, not identity, so a later
branch of the same name inherits what the earlier branch kept whenever it is made from the anchor commit or a
descendant of it, whatever became of the earlier branch (a squash, rebase or fast-forward merge, or no merge). A fresh
branch with no commit of its own is anchored on a default-branch commit, so any later branch of that name made from the
default branch inherits. Any session that can make a branch in the project can do this, and a hostile one can make the
branch from the anchor commit on purpose, since it stays in the object store. The tap still stands in front of it: the
page's scripts, and its memory with them, run only when you tap Run scripts (T19).

**Why an opening has no memory, and what the bar says.** The page still runs, with the helper answering `undefined` and
`no-memory-here` (§4.1).

| Why | Sentence under the page |
|---|---|
| An outside host is loaded | §5.4's sentence |
| An earlier version whose commit is not on its view, or whose view's check fails | "This version of the page is not on {view}, so it does not use what the page remembers." |
| A branch view whose anchor is no longer in the branch's history, or whose anchor commit can no longer be read (pruned) | "This page kept things on an earlier branch of this name. They are not used here." with Clear |
| A draft on a branch where the page has kept nothing yet | "This page is not committed on this branch yet, so it does not keep what it remembers." |
| The default view, served from a local branch with no origin | "This project's default branch is not on origin, so pages in this view do not keep what they remember." |
| The default view, served from another ref than the one its memory was kept under | "This project's default branch changed since this page kept things. They are not used here." with Clear |
| A check could not be measured | "Whether this page may use what it remembers could not be checked. Reload to try again." |
| An outside folder no longer registered | "This folder is no longer in Settings, so this page does not use what it remembers." |

### 5.4 An outside host and memory

Option C, which you chose on 2026-12-04, says "the page reaches nothing else" (the brief's words, §1.1). Load external is the one
door today by which a page reaches a host you confirmed, and once a host is loaded, whatever the page holds can go to it
as part of an address. So:

| Order | What happens | Sentence under the page |
|---|---|---|
| A page opens with an outside host already loaded on this opening (you confirmed Load external before Run scripts) | It gets no seed and no port. Its scripts run; `read` answers `undefined` and `save` answers `no-memory-here` | "This page loaded an outside host, so it does not use what it remembers on this opening." |
| A page holding its seed asks for an outside host, and you confirm it | The frame is reloaded without the seed and without the port, then the host is loaded | The same sentence |

This follows from the option you chose, so it is under Agreed; the alternative (a sheet at Load external that says what
the page remembers may go to the host, and lets both run) is under Later. It closes the confirmed-host route only: the
peer connection of §1.3 reaches a host the page names, not one you confirm, so a page with memory does reach something
else by that road (§8, T18; Q1).

### 5.5 Two devices at once

Saves are compare-and-set per key, so a stale device cannot overwrite a newer value or undo a clear (§6.3 has the
rules). The other device learns at its next open of the page, and sooner when you return to it: when the console's
window regains focus with a page that remembers open, it asks the store for that page's revision and epoch, and if
either moved by a hand other than its own, it shows "This page changed in another tab or on another device." with
Reload. No value is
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
| The doors | `server/src/coord/pageMemoryRoutes.ts`, L4, registered from `server.ts` inside the docs plugin's scope, so the docs request and response policies apply to all eight (amended 2026-12-05: registered inside the docs plugin's scope rather than beside the comment reader doors; plan wave 100, the coordinator's ruling on review 5044's F1). The folder twins depend on the docs plugin's folder reader, the read its folder doors make (§5.1) | Delivery only; the docs plugin's provenance and response policy, which every `/api/docs` route carries |
| The vocabulary | `shared/pageMemory.ts`, L0: wire types, refusal words, limits, shared by the server, the console and the frame's helper | One definition of each limit |

**The tables** (one migration takes the next free slot, measured at build time; `main` holds 159 entries on 2026-12-05,
amended from 158; plan wave 100, review 5044). Two new
tables, so an older build that opens a newer file takes the migration rule's read-as-is path and never names them.

`docs_page_memory_pages`, one row per page that has ever kept something:

| Column | Type | Meaning |
|---|---|---|
| `scope`, `view`, `section`, `path` | TEXT | The page key (§5.1); primary key |
| `handle` | TEXT | An opaque random id, unique, that the Settings list answers for the row and the clear door takes (§10 item 8), so a folder row the console cannot name by its digest can still be cleared (amended 2026-12-05: the table lagged the migration, which adds it; plan wave 107, the coordinator's ruling on review 5086's N12) |
| `anchor` | TEXT | A branch view's anchor commit (§5.3), or empty: none yet, or the default view, or an outside folder |
| `defaultRef` | TEXT | The default view's served ref (§5.3), or empty |
| `revision` | INTEGER | One more for every batch that lands and every clear |
| `epoch` | INTEGER | One more for every clear |
| `recentBatches` | TEXT | JSON: the ids of the last 8 batches answered for this page, each with the answer it was given, so a retry of any of them is answered the same, removals included. Each is kept as the batch's id, a 16-hex digest of what it carried, the revisions before and after, and one letter per change for its verdict, with no key text, so the column is bounded (§4.2) (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I1 and N6). A batch refused for its epoch (§6.3 step 1) is answered and not kept here (amended 2026-12-07; plan wave 111, a finding carried into wave M2b) |
| `bytes`, `keys` | INTEGER | Totals, for the limits and the list |
| `savedAt` | INTEGER | When a value last landed |

`docs_page_memory`, one row per kept value:

| Column | Type | Meaning |
|---|---|---|
| `scope`, `view`, `section`, `path`, `key` | TEXT | Primary key |
| `value` | TEXT | The value's JSON text |
| `bytes` | INTEGER | Its size: its key's UTF-8 bytes and its value's JSON text together (§4.2) |
| `rev` | INTEGER | The page's revision when this value landed |
| `savedAt` | INTEGER | When it landed |
| `savedBy` | TEXT | The signed-in session's id hash, as the account gate hands it to a door, or `flag-off` while sign-in is dark |

A clear deletes a page's values and keeps its page row, with its revision and epoch raised, its `anchor`, `defaultRef`
and `recentBatches` emptied, so a stale device still meets the raised epoch and the next value kept starts the page
afresh (§5.3). An index on `scope` serves the project limit.

### 6.2 The routes

| Door | Kind | Gate | Answers |
|---|---|---|---|
| `GET /api/docs-page-memory?project&view&section&path`; folder twin `GET /api/docs-page-memory/folder?label&section&path` | Read: one page's values with each value's `rev`, the page's revision, epoch, `anchor` and `defaultRef`, and its room left | Account gate, dark-allowed form (as the rank door) | `{ok, values, revision, epoch, anchor, defaultRef, room}`; never another page's values |
| `PUT /api/docs-page-memory`; folder twin `PUT /api/docs-page-memory/folder` | Write: one batch for one page (a coalesced set, or one part of a set cut at the body limit, §4.2), carrying its batch id, its epoch, each key's last seen `rev`, and the place it was served from (`servedRef` and `servedVia` in the default view, `servedAt` in a branch view, §5.3) | Account gate, dark-allowed form; records `flag-off` dark | `{ok, revision, prev, results}`, one verdict per key (§6.3) |
| `GET /api/docs-page-memory/revision`; folder twin `GET /api/docs-page-memory/folder/revision` | Read: one page's revision and epoch, for the focus check | Account gate, dark-allowed form | `{ok, revision, epoch}` |
| `GET /api/docs-page-memory/list` | Read: the list for Settings | Account gate, dark-allowed form. While dark it answers project pages only, with a count of outside-folder pages and no label or path, as the folder reads refuse dark | Per page: project or folder label, view, section, path, number of values, bytes, last saved; a folder page whose label now names another folder is marked "an earlier folder of this name". Never a key, a value, a folder's path or its digest |
| `POST /api/docs-page-memory/clear` | Write: clear one page, one project, or everything | Account gate, dark-allowed form: a narrowing | The number of pages cleared |

The outside-folder twins take the folder doors' own rule: never while sign-in is dark. None of the doors consults the box
token. The census reads `pageMemoryRoutes.ts` as a lane source of its own and keeps the doors' names in a hand-kept `PAGE_MEMORY_DOORS`, checked against that file in both
directions, as `DOC_COMMENT_READER_DOORS` is; they join the GET
masking inventory, and neither `SESSION_ONLY` nor the lane totals.

**The docs wall** (amended 2026-12-05; plan wave 100, the coordinator's ruling on review 5044's F1). The eight doors are
registered inside the docs plugin's scope, so the plugin's request policy and response policy apply to them as to every
`/api/docs` route: a navigation, a request from another site (`Sec-Fetch-Site` other than `same-origin`) and a request
without the docs marker header are refused `foreign-request` before a door's own logic runs, armed or dark, and a body
the server refuses, one over the body limit included, is answered as the plugin answers it (`bad-query`). The
`/api/docs` census case admits `pageMemoryRoutes.ts` for these doors' path prefix only, and a test proves the wall on
every door by its behaviour.

**Who can reach them.** Armed, only the signed-in console: the session cookie, the docs plugin's provenance check (no
navigation, no other site, the marker), and, for a write, the gate's origin check.
**While sign-in is dark**, the console is open to whoever reaches it, and these doors are too: any process that can
reach the server and sends the marker, a session on the server box included, can read every project page's values and
write any page's key, the default view's included, and what it writes then sits in that page's seed. The provenance
check still refuses a browser page on another site and a navigation, so a dark console's doors are not reachable from
another site's page; it does not stop a process that sets the headers itself (amended 2026-12-05; plan wave 100, review
5044's F1). That is no wider than a dark console already is (session reads and prompts are open the same way), and
arming sign-in closes it. Settings says it on the card while dark (§6.5).

### 6.3 How a batch is answered

The port owner coalesces the frame's saves for 500 ms into one set: per key, the latest value, in the order of each
key's first save. A set is one batch, or, past the body limit, several, sent one per 500 ms tick (§4.2's write-request
row). A batch carries:

- **its id**: 128 random bits from the browser's cryptographic source, written as 32 lowercase hex characters, made by
  `memoryPort.ts` once per batch and never reused; a retry sends the same id. The server refuses a batch whose id is not
  that shape, and `pageMemoryPolicy.ts` owns the check;
- the epoch the frame was seeded with;
- per key, the `rev` the console last saw for it (from the seed or from its own landed batches; `0` for "absent");
- the place it was served from (§5.3).

**One batch in flight per opening.** While a batch waits for its answer, or to be tried again, new saves gather into
the next batch, which is sent only once the earlier one is answered, with its seen `rev`s taken from that answer. So an
opening's own two batches never refuse each other. `pageMemoryPolicy.ts` decides each batch:

| Step | Rule |
|---|---|
| 1. Epoch | A batch whose epoch is not the page's: every key refused `cleared-elsewhere`. This refusal is not recorded at step 7: the page's kept answers are left as they are, so the same stale batch sent again is refused the same way and changes nothing about the page, and its id never makes the same changes sent at the page's epoch read as a retry (amended 2026-12-06; plan wave 108, the coordinator's ruling on review 5105's F2). "Changes nothing about the page" is the verdict: no value, revision, epoch, anchor, default ref or kept answer changes. On a page that has a row the store still runs its one update with that verdict, writing back the same revision, the totals counted again from the values and the kept answers serialised again, so a kept answer of the first build is written back in this build's shape, without its keys; on a page with no row nothing is written (amended 2026-12-07; plan wave 111, a finding carried into wave M2b) |
| 2. Retried | A batch whose id is in the page's `recentBatches`: answered with the answer stored there, and nothing applied. This holds for removals too, since the answer is kept on the page row, not on the value's. The kept answer holds one verdict letter per change and no key, and the answer is rebuilt with the retry's own keys. A batch whose id is kept but whose digest of its place and changes differs is not a retry: it is refused 400 `bad-batch`, "the id was sent before with another batch", and nothing is applied (amended 2026-12-05; plan wave 107, the coordinator's ruling on review 5086's I1 and N6). A kept answer of the first build has no digest: a retry against it is decided by its number of changes, the same number being the same batch. The first build's kept shape is read with its keys dropped, as one letter per result, and one holding more results than a batch may hold is left out, since no retry of it can pass the batch cap (amended 2026-12-06; plan wave 108, the coordinator's ruling on review 5105's F1 and F3) |
| 3. Place | A batch whose served place fails the page row's check (§5.3): every key refused `no-memory-here` |
| 4. Seen | A key whose stored `rev` (or absence) differs from the one the batch saw: refused `changed-elsewhere` |
| 5. Removals | Removals land first, freeing room |
| 6. Values | The rest in order, each alone: `looks-secret`, `value-too-large`, `page-full`, `project-full`, `box-full` against the room left after the keys before it |
| 7. Record | In the same transaction: if anything landed, the page's revision goes up by one; the batch's id and answer join `recentBatches` (the oldest of more than 8 dropped), except a batch refused at step 1; the answer carries the revision before (`prev`) and after (amended 2026-12-06; plan wave 108, review 5105's F2) |

**Back to the page.** Every `save` call `n` whose key went in the batch gets that key's verdict: a superseded earlier
value of the same key is answered as its key was. (Amended 2026-12-05; plan wave 100, the coordinator's ruling on
review 5052's F1: the answer's verdicts are matched to the batch's changes by their order, not by key, because a key
refused as secret-looking comes back, and is kept in `recentBatches`, with no key text.) On a refusal, `read` falls back to the last value the console
confirmed for that key. If `prev` is not the revision the console last knew, another device changed the page in between,
and the bar says so.

**When the answer is not a verdict per key.** `memoryWire.ts` sorts every other answer into one of two kinds. An
answer the server would give again for the same batch, a malformed batch (400, a batch id not of the shape above among
them) or a body over the limit (413, which §4.2's cut leaves only to a fault; answered 400 `bad-query` since the doors
sit inside the docs plugin's scope, amended 2026-12-05, plan wave 100, review 5050's A4), settles every waiting promise of that
batch at once with `not-accepted`; `read` falls back to the last confirmed values, the bar shows `not-accepted`'s
sentence, and the next batch goes. An answer that can change, no answer at all, an expired sign-in (401), sign-in
turned off under an outside folder's twin (`auth-off`) or a server error (5xx), keeps the batch while the page is open:
it is sent again unchanged, with its id, epoch, seen revisions and place, at growing intervals (1 s doubling, with a
ceiling of 30 s between tries), and the bar says it is not saved yet and why (§4.2). Those promises wait: they are
answered once, when the batch is answered, so the page is never told "refused" for a save that then lands. A retry after
a clear or after a newer save elsewhere is refused by step 1 or 4, never applied; a retry of a batch that did land,
removals included, is answered as it was by step 2. An offline device replaying a batch meets the same rules. The wait
ends with the opening: when the page closes with a batch unsent, it is dropped, its promises are never answered, and
the bar has said so. So a page should never wait on a save before it goes on (§9).

### 6.4 Backup and restore

The tables are in `coord.db`, so every update's backup and `overlord backup` snapshot carry them, and a restore puts them
back as they were at the snapshot. Changes after the snapshot are lost with it, as everything in `coord.db` is. **A clear
is permanent** but a restore of an older snapshot brings cleared values back; Settings says so beside Clear all. Nothing
is journalled outside the database.

### 6.5 Your control

Two places, each with its words.

**Under the page**, in the walls view's bar: the first line once the page has kept at least one value, the second
whenever a memory port is open, a page that has kept nothing yet included:

```text
This page remembers 12 things (3 KB), kept by the console for every device.   [Clear]
Its scripts can send what this page shows and remembers to a host they name.
```

The second line is there whenever the page's scripts run with its memory (a seed or a port, and so on every opening
whose port is open), so the way out of §1.3 is
said where you use the page, not only in the authors' page; M2 tests both lines' words. Run scripts itself has no
confirmation today, and this design adds none. From wave TW, a shorter form of the second line, "Its scripts can send
what this page shows to a host they name.", shows in the same place on every opening whose scripts run and that has
neither a seed nor a memory port; where there is a seed or a port, the second line above stands in its place, never
beside it. Both show only inline, where scripts can run, and only while a frame is drawn (amended 2026-12-05; plan wave
100, the coordinator's ruling on wave TW, corrected the same day on review 5044's F3 and F10 to key the swap as the
second line itself is keyed, on a seed or a port).

Clear asks: "Clear what this page remembers? It forgets 12 things on every device. This cannot be undone." with
**Clear** and **Keep**. After it the page reloads empty; the page's epoch is raised, so a copy still open in another tab
or on another device cannot write those things back (§6.3), and the next value kept sets the page's anchor or default
ref afresh (§5.3). On an earlier version: "This is an earlier version. It shows what the page remembers but keeps no
changes." An opening with no memory: its sentence from §5.3's table.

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

With nothing kept: "No page remembers anything yet." A row's page name opens the page. An outside folder's page is shown
by its label and section, never its folder's path. Clear all asks: "Clear what every
page remembers? Every page forgets everything, on every device. This cannot be undone." While sign-in is dark the card
adds: "Sign-in is off, so anything that reaches this console can read and change what pages remember." and, when there
are any, "3 pages in outside folders are listed once you sign in." When the list answer carries `foldersUnchecked` (§6.2: armed,
the list holds an outside folder's page, and the folder list could not be read), the card adds under its list: "The
outside folders could not be checked, so a page from a folder whose label now names another folder is not marked as
earlier." Its absence means checked or not needed, and then nothing shows (amended 2026-12-07; plan wave 111, the
coordinator's ruling on the wave's question). While its list is being read the card shows "Reading what pages
remember…". A list read that fails, or answers anything but the list, shows "What pages remember could not be read."
with **Retry**, which reads it again. A Clear or Clear all that the clear door does not answer as done shows "That could
not be cleared. Try again." and the list stays as it was. The bar's Clear under a page is a second place for that
sentence: a clear that is refused, or that cannot be sent because no kept page could be named, shows it under the page,
and the page is not reloaded as if it had been cleared. While sign-in is dark and there is exactly one page in an outside
folder, the count reads "1 page in an outside folder is listed once you sign in." Sizes on the card and on the bar are
written in binary units, rounded up, as §4.2's limits are: 1 KB is 1 024 bytes, so "3 KB" while under 1 024 KB and
"MB" from there. A row's time is written by the console's age formatter, the one the fleet's own lists use: "just now"
under two minutes, then "4m ago", "5h ago", "2d ago", so the example rows' "last saved 4 minutes ago" and "last saved
yesterday" read "last saved 4m ago" and "last saved 1d ago" (amended 2026-12-07; plan wave 111, the coordinator's
ruling on review 5332's F5). The card never shows a key or a value: what a page
keeps is its own, and showing it would draw page-written text in the console.

### 6.6 "Always run this page": offered, not built (Q2)

This records a choice you did not take. Nothing in it is built, and none of it is a rule of the console.

- **What was offered.** Today a page's scripts start only when you tap Run scripts, and the choice is never remembered
  (base spec §5.6.5, quoted under Q2 in "Where things stand"). The alternative put to you was a page you mark, by an
  explicit act on that one page in the default view, whose scripts would then start without a tap on every device you
  use; bound to exactly what runs, so a changed page asked again; listed in Settings with Stop; and with a mark on the
  device meant to make the next opening ask after a start that froze.
- **What it would have cost, as the question put it to you.** A page you marked would run with its memory present on
  every opening, Q1's road included. The device's mark would not catch every page that freezes, so such a page could
  freeze every opening on a device until you stopped it in Settings or from another device. And it needed a table,
  three doors, a wave of its own and a departure from the base rule. The recommendation was no: the tap is the one
  moment you agree to a page's scripts running with its memory present.
- **The decision.** On 2026-12-05 you answered "a tap stays on every open". The base rule and its acceptance row M5.14
  stand unchanged, and no table, door, Settings list, device mark or wave for it is built.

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
| Spec | parity spec §1.3, §4.4 (the PDF frame), §4.8 | No extra channel, no window listener; §4.8 also keeps the mockup's "no channel" |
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
  S-->>V: values with their revs, revision, epoch, anchor or default ref, room
  V->>V: check the anchor or default ref before seeding
  V->>F: srcdoc with the seed and a fresh nonce
  F->>F: helper defines pageMemory and localStorage
  V->>W: start, with one end of a new channel
  V->>F: on first load only, hello and the other end
  F->>W: ready with the nonce
  F->>W: save n key value
  W->>W: size and shape first, then the parser
  W->>V: checked saves only
  V->>V: coalesce 500 ms, at most one batch per tick, one in flight
  V->>S: PUT the batch with its id, epoch, seen revs and served place
  S-->>V: revision and a verdict per key
  V->>W: answers per n
  W->>F: saved n, or refused n why
```
*Figure 4. One opening and one save. Values reach the frame only inside its document. The frame's messages land on the
console's own worker, never on the console's main thread; the only one that has an effect is a save, and the page it
lands on is the one the view opened, never one the message names.*

| Part | Decision |
|---|---|
| Files and rings | `pwa/src/docs/mockup/memoryWire.ts`, L1: the grammar, the size and shape checks against §4.2's one definition, the `too-fast` verdict, the drop count's verdict, the coalescing merge, the cut of a batch at the body limit, the sorting of an answer that is not a verdict (§6.3) and the mapping of a batch's verdicts back to each `n`, over the vocabulary in `shared/pageMemory.ts`. `pwa/src/docs/mockup/memoryPortWorker.ts`, L4 by a header declaration (it holds no scheduler, so nothing else makes it outer): the worker entry, which holds the console's end of the port and only applies `memoryWire`'s verdicts. `pwa/src/docs/mockup/memoryPort.ts`, L4: on the main thread, builds the channel, starts and ends the worker, owns the 500 ms coalescing timer, the one batch in flight and the retry, makes each batch's id, and sends batches through `lib/api.ts` (L3). These two L4 files are the only files in `pwa/src/docs` that name `MessageChannel`, `postMessage` or `.onmessage` |
| The worker | The console's end of the port is transferred to a module worker of the console's own, started per scripted mount, as `lib/markdownRunner.ts` starts the Markdown worker. Structured-clone copying of a page's message happens on the worker, before any check; the worker forwards to the main thread only a message the parser admitted, never one above §4.2's message limit. The main thread ends the worker (`terminate`) when the frame unmounts, on a second `load`, and when the port closes after 16 drops. Measured (§1.3): with the frame isolated, a flood that stalled the main thread for 3.2 s and 23.7 s left it at 103 ms and 102 ms, and ending the worker freed it at once; where the frame is not isolated, ending the worker does not help, because the frame's own posting runs on the shared thread |
| The handshake | The reader frame's, reused as a pattern: a new `MessageChannel` per mount; on the frame's first `load` only, one `contentWindow.postMessage({t:'hello', v:1}, '*', [port])`; a fresh 128-bit nonce only in the seed, echoed in `ready`; every op before a correct `ready` is dropped; a second `load` closes the port and ends the worker (the frame is unmounted, as today). The nonce is a cheap check against a stray first message, not a wall (§8, T9) |
| Direction | Frame to console: `ready`, `save`. Console to frame: `saved`, `refused`. Nothing else, either way. No read op: values travel only in the seed |
| `ready` | `{t:'ready', v:1, nonce}`: 32 hex characters |
| `save` | `{t:'save', n, key, value}`: `n` a whole number below 2^31 the frame counts up; `key` per §4.2; `value` the JSON text, or absent to remove. Within §4.2's message limit; a `value` over 64 KiB that fits that limit is answered `value-too-large`, never dropped |
| `saved` | `{t:'saved', n, revision}` |
| `refused` | `{t:'refused', n, why}`, `why` from §4.2's closed set |
| What the parser refuses | Anything not a plain object of exactly those keys; unknown ops; extra keys; `__proto__`; a wrong version; a message carrying ports; a `messageerror`; an oversize field |
| A message that fails | Dropped with no answer. After 16 dropped messages in one mount the port closes and the worker is ended, and the page's bar says "This page sent messages the console could not read. It no longer saves." |
| A save whose batch gets no verdict | An answer the server would repeat (a malformed batch, a body over the limit): each `n` of the batch is answered `refused` with `not-accepted`. An answer that can change (none, an expired sign-in, sign-in off under a folder twin, a server error): nothing is sent to the frame, the batch is kept while the page is open and sent again unchanged, the save's promise waits for the batch's one answer, and the bar says the change is not saved yet and why (§6.3). Leaving the page with changes still unsent shows "Changes on this page were not saved." |
| Where the page's name comes from | The walls view, from the route it parsed and the read it made (§5). No message carries a project, a path or a key of another page |
| What a value is to the console | Data. Never evaluated, never drawn as markup, never used as a selector, an address or a path; it is sent to the server as a JSON text field and stored as one, bound as an SQL parameter, and returned only in the seed of the page that stored it |

**The helper is not a wall.** The helper runs in the page's own realm, first in its head, as the fetch shim does
(`mockup/shim.ts`), so a page can reach the port or speak on it directly. Nothing rests on it: the port's powers are
the helper's powers, and the worker's checks, the parser, the limits and the console-chosen page key are the wall.

### 7.3 Departures from approved designs and rulings

Each row is a sentence of an approved design or a ruling this departs from, and what is done instead. The plan
(`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`) numbers them D-9366 to D-9375 in the table's order, and
each row says its number in a dated clause (amended 2026-12-05; plan wave 100).

| Approved row | It said | Instead |
|---|---|---|
| The decision of 2026-10-13, share-export decision 2 | "Vendoring a diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened." | The vendoring half is superseded by your choice of option C on 2026-12-04, with its "approved libraries". The widening half is departed from as you chose on 2026-12-05 (Q3): `connect-src data: blob:` on three.js pages only, by its own builder, `MOCKUP_CSP` itself unchanged. Numbered D-9366 (2026-12-05, plan wave 100) |
| Base spec §5.6.1 | "No message channel in either direction. The parent never calls `postMessage` and never listens for `message`." | One port, owned by two files, carrying only `ready` and `save` in, `saved` and `refused` out; the parent calls `postMessage` once per mount, the `hello` (§7.2). Still no window listener. Numbered D-9367 (2026-12-05, plan wave 100) |
| Base spec §5.6.4, and the comments in `mockup/policy.ts` and `mockup/shim.ts` | `connect-src` falls back to `'none'` | Still true of `MOCKUP_CSP`. It stops being true on three.js pages, as you chose (Q3), and those comments are corrected in the same wave. Numbered D-9368 (2026-12-05, plan wave 100) |
| Rich-docs A1 | The base rule "stays for `MockupFrame`" | It stays for every frame except a scripted walls frame, which receives the memory port. Numbered D-9369 (2026-12-05, plan wave 100) |
| Rich-docs A2b and M8.10 | No `postMessage(`, `MessageChannel` or `.onmessage` in `pwa/src/docs` | Allowed in `docs/mockup/memoryPort.ts` and `docs/mockup/memoryPortWorker.ts` only, with a planted control elsewhere still red. The window-listener half is unchanged. Numbered D-9370 (2026-12-05, plan wave 100) |
| Completion design spec, Figure 2's caption, W6 paragraph and Frame row | "mockups have no parent message channel"; "no MessageChannel or window-message listener" | The memory port in a scripted walls frame; still no window listener, and still not the reader's channel. Numbered D-9371 (2026-12-05, plan wave 100) |
| Completion plan, Global Constraints | "Mockups: … no MessageChannel/message listener"; no second "protocol parser" | The memory port and its parser; still no window listener. Numbered D-9372 (2026-12-05, plan wave 100) |
| HTML artifacts spec §1.3 | "Frame and console: No message channel" and "`MOCKUP_CSP` unchanged" | The walls frame gains the memory port; `MOCKUP_CSP` is unchanged. Numbered D-9373 (2026-12-05, plan wave 100) |
| Parity spec §4.8, recording your ruling of 2026-11-19 on C3 | "C3 is ruled: the artifact tier runs them on its own site, and the mockup policy and budgets stay as they are." | The page's own budgets stay exactly as that ruling left them: 64 assets, 5 MiB, a 2 MiB page. The frame's internal size limit, `MOCKUP_MAX_SRCDOC_CHARS`, grows only to carry the listed libraries and the remembered values, with their own terms in its derivation, and only if wave LIB's render check at the worst case passes; if it does not, the limit stays (§3.3). The 2026-12-03 request needs it; the coordinator decided that, under Agreed. The policy changes for three.js pages only, as you chose (Q3). Numbered D-9374 (2026-12-05, plan wave 100) |
| Browser test "no parent messages" | `parent.postMessage` changes nothing | Still true and still tested; a new case proves a save on the port lands, and one sent with `parent.postMessage` does not. Numbered D-9375 (2026-12-05, plan wave 100) |

## 8. Threat model

This section takes the page as hostile: a session wrote it, and the repository's text is not trusted. Each row is
judgement unless it names a measurement.

| # | Threat | How | What closes it | Residual |
|---|---|---|---|---|
| T1 | The page reads another page's values | Asks for them | There is no read op; the seed holds only the values of the page the console opened | None known |
| T2 | The page writes into another page's memory | Names another page in a save | No message carries a page name; the owner writes only to the view's own page key | None known |
| T3 | Unreviewed code reads or changes what you kept in the reviewed page | A branch copy; an earlier version on a hostile branch; a `?ref=` tag or commit; a branch named `default`; `?ref=` naming the default branch; a project with no origin, whose sessions commit to local `main`; a renamed default branch; a local `git remote set-head origin <branch>` | `:default` is a key no branch name can spell; `?ref=<default branch>` is a branch view; the default view keeps memory only while it is served from the origin ref it was first kept under, and a local-only default keeps none; an earlier version is seeded only on `contains` and its view's own check (§5.2, §5.3) | What is treated as reviewed is whatever this box's copy of origin's default branch points at, as the default view already treats it, and a session on the box can move that copy without a fetch. Closed: a local `git remote set-head`, which changes the served ref's name. Open, its siblings, which keep the name and the `via`, so the check passes: `git update-ref` of the remote-tracking ref to a commit of the session's own, and pointing the remote elsewhere (`git remote set-url`) and then fetching. The page then seeded is unreviewed, and what it is seeded with can leave by T18. If branch memory were ever shared with the default view (decided against, under Agreed), a branch copy could read and change it |
| T4 | The page floods the store | Saves in a loop | Per value, page, project and box limits; coalescing in the frame and again in the console, at most one batch per 500 ms; `too-fast` past 4 000 messages in a sliding 500 ms window on the port, removals counted (§4.2); a refusal is cheap | A page can fill its own 256 KB and its project's share until you clear it |
| T5 | A value lands in the console as markup or code | A value shaped as HTML or script | Values are never drawn: the Settings card shows counts and sizes, never keys or values; values go back only into the same page's seed, written by `scriptJson`, which no byte can end | None known |
| T6 | A value used as a path, selector or address | A value shaped as one | The console reads no value; the server binds it as an SQL parameter | None known |
| T7 | The page keeps a secret to send it out later | Stores a password typed into it | Values that look like a password or key are refused (`looks-secret`); the walls' policy refuses the HTTP requests it governs | A secret the mask does not recognise can be kept, and a scripted page can send it out by a peer connection or a name lookup (T18) or to a host you confirmed (T13) |
| T8 | The page posts to the console's window | `parent.postMessage` | No window listener in `pwa/src` (unchanged), and a browser test proves it | None known |
| T9 | Another document receives the port | The frame navigates before its first `load`, or the page carries the seed into a document it makes | Shell `frame-src 'none'`; hello on the first load only; a second load closes the port; and the page key is the console's, so a port in any hands writes only the opening page's own memory. The nonce proves nothing against the page's own scripts, which can read it | As the reader frame's (rich-docs §5.1), less its nonce argument |
| T10 | Messages cost the console before any check | Huge or many messages | The console's end of the port is held by its own worker, which copies, checks and drops off the main thread, and is ended on unmount or after 16 drops. Measured: with the frame isolated, floods of 3.2 s and 23.7 s on the main thread fell to 103 ms and 102 ms | Where the browser does not isolate the frame (measured in the headless shell; unmeasured on the phone, IP-L5), the frame's own work is the console's thread's work, as a busy loop's is today, and ending the worker does not help. Memory: a flood's copies took the console's process to about 2.1 GiB whoever held the port, as today's `parent.postMessage` with no listener does (about 1.9 GiB, §1.3); the port moves time, not memory, and adds no memory cost `main` does not already carry |
| T11 | The page reaches the console's session, cookies or routes | Any request | Opaque origin; cookies and storage throw (measured); `connect-src` names no host (measured); the doors need the signed-in session when armed | None known |
| T12 | The page fills the device | Storage | Values are kept on the server; the device holds the seed in memory and the library chunks in its cache, about 6 MB at most | None known |
| T13 | The page sends its values to a host you confirmed | Load external, then an address carrying a value | An opening with an outside host gets no seed and no port; confirming one on a page that holds its seed reloads it without (§5.4) | Load external's existing reach: what the page shows can go to a host you confirmed, as today |
| T14 | A listed library is tampered with | A compromised release | Exact versions, a pinned SHA-256 per file checked at build and before writing into the frame, a reviewed update pull request, and the walls around it all | A tampered release the pull request's reviewer misses runs inside the walls with the page's powers, no more |
| T15 | The widening for three.js, which you chose, reads something it should not | `fetch` of a `data:` or `blob:` URL | Both schemes read memory the frame already holds; measured, every request the policy governs stays refused (§3.5) and a `blob:` URL the console made stays unreadable | None known beyond T18, which it does not change |
| T16 | A stale device overwrites a newer value, or undoes a clear | Saves from two devices; a tab left open; an offline replay; a retry after a lost reply | Compare-and-set per key on its seen `rev`; the epoch refuses anything seeded before a clear; one batch in flight per opening; a batch id of 128 random bits, and a retry answered from the page's last 8 batches, removals included (§6.3) | A retry whose reply was lost while more than 8 other batches landed on that page is answered `changed-elsewhere` though it had landed; the bar offers Reload, which shows the stored value |
| T17 | A restore brings back what you cleared | An older snapshot is restored | Settings says so beside Clear all | As stated |
| T18 | The page sends data out by a way the frame's policy does not govern | `RTCPeerConnection` to a `stun:` or `turn:` host the page names, with data in the request: in the connection checks' user names, or in the host name itself, which reaches the name lookup (DNS) even where packets to the host would be blocked | Nothing in this design. Measured: Chromium 153 does not recognise `webrtc 'block'` in any delivery; `Permissions-Policy`, `Document-Policy`, `credentialless`, `frame-src 'none'`, frozen constructors and a frame-removing observer each fail somewhere; a nested frame defeats a deletion in the page's realm (§1.3). True of every scripted page on `main` today | Today: what the page shows and what you do in it, the console's address, and your device's network address. With memory, added: every value kept for that page on every device and under every version that shares its key. Rate: about 96 KB in 20 s from one page, so a full page's 256 KiB in about a minute. A data channel's receive direction is unmeasured. You chose on 2026-12-05 that memory goes ahead with this stated (Q1). WebKit and Firefox, both roads: unmeasured (IP-L1) |
| T19 | A reused name reads what was kept for another page | A branch name, a folder label, or a file path used again | A branch view's anchor must still be in the branch's history (§5.3); a folder's scope carries its path's digest (§5.1) | The anchor proves ancestry, not identity: a later branch of the same name reads what the earlier branch kept, until you clear it, whenever it is made from the anchor commit or a descendant of it, whatever became of the earlier branch (a squash, rebase or fast-forward merge, or no merge). A fresh branch with no commit of its own is anchored on a default-branch commit, so any later branch of that name made from the default branch inherits. Any session that can make a branch in the project can do this, a hostile one from the anchor commit on purpose; the tap still stands in front of it. The server records the anchor without re-checking it, so an opening of the earlier branch left open across a delete and remake, with the same epoch, can still write into the re-made branch's row. A file made again at the same path in the default view reads what the earlier file kept, until you clear it; both copies were reviewed |
| T20 | Something other than your console writes a page's memory | Any process that reaches the server while sign-in is dark | Arming sign-in: the doors then need your session | While dark, it can read and write every project page's memory, the reviewed default view's included, as it can read sessions and send prompts; the Settings card says so (§6.2, §6.5) |

**The console's own policies.** The shell CSP, the reader frame, the walls sandbox and `MOCKUP_CSP` are not widened. As
you chose (Q3), the walls frame's policy on three.js pages gains `connect-src data: blob:` (T15), argued here. The
console gains one port, held by one worker (T1, T2, T8 to T10).

**What a listed library adds.** Code you did not review runs in the walls with the page's powers: drawing, saving its own
values, and T18's peer connection, nothing else (T14). three.js brings the one widening, which you chose (T15). D3's
CSV object parsers fail rather than widen.

**What level 3 would add.** A read of fleet or programme state into the frame, over the same port as a new op, would put
data the page did not have before beside its memory, and within reach of T18. So it would need: a read op whose answer
the console chooses and the page cannot steer; no outside host on such a page (§5.4's rule, already here); a wall against
T18 or your acceptance of it for that data; and its own rows here. Nothing in this design is built for it beyond keeping
the port's grammar closed and versioned.

## 9. For the authors

Sessions write these pages, so the rules for writing one belong where a session looks first: a conventions page in this
repository, `docs/conventions/interactive-pages.md`, which the Docs reader already serves as the `conventions` section.
It lands in wave AP, after the libraries (§10). Its outline:

1. **What a page can do in the console.** Scripts, canvas, WebGL, modules, workers from `data:`; no HTTP requests to the
   network (`fetch`, XHR, sockets), no WebAssembly, no `eval`, no dialogs, no windows. The artifact tier for the rest.
   The frame's policy does not govern peer connections or the name lookups they make, so do not write a page as if
   nothing could leave it (item 4).
2. **The listed libraries.** The table of §3.1 with the exact addresses to copy, first, because the newest release is
   usually not the listed one; an import map for three.js; the files of three.js that are listed; and which models load
   (Q3).
3. **Saving what the reader does.** The helper's two calls, the fallback line of §4.4, the limits and refusal words, and
   that `localStorage` works too, writes on every keystroke included, because saves are coalesced before any limit counts
   them. Never wait on a save before going on: a save that has not reached the server keeps its promise waiting for as
   long as the page is open (§6.3).
4. **What not to keep.** Passwords, keys, anything private: refused when recognised, and never needed. A scripted page
   can send what it holds out by a peer connection or a name lookup, so nothing private belongs in one. Name keys
   plainly: a key that looks like a password or key is refused too (amended 2026-12-05; plan wave 100, review 5050's G4).
5. **Outside hosts, and when a page has no memory.** A page that loads anything not listed has no memory on that
   opening; nor does a draft not yet committed on its branch, or a page in a project whose default branch is not on
   origin (§5.3).
6. **Known gaps.** D3's `csvParse` and `tsvParse` (use `csvParseRows` or JSON); three.js's compressed-model decoders;
   pages over the walls' budgets.
7. **Checking a page.** Open it in the console with Run scripts; open the same file outside the console; both work.
8. **A short example page** that draws a Chart.js chart and keeps a tick list.

## 10. Delivery

This section orders the waves. Everything runs on the server box, which serves both the server and the console; the
fleet box gains nothing, so no box order between them is needed and an older fleet box is unaffected.

```mermaid
flowchart LR
  LIB["LIB libraries<br/>console only"] --> D["AP authors' page<br/>and acceptance"]
  M1["M1 store and routes<br/>server, ships dark"] --> M2["M2 worker, port, helper,<br/>controls<br/>console"]
  M2 --> D
```
*Figure 5. The waves. LIB and M1 can start side by side; M2 needs M1's routes; the authors' page and the acceptance
rows (wave AP) close both levels. Memory goes ahead, as you chose (Q1), and "always run this page" has no wave (§6.6).*

| Wave | What it builds | What it proves | Boxes |
|---|---|---|---|
| LIB, the libraries | The list's table and hashes (Mermaid's by reference to its existing pin), the lazy chunks, the planner's substitution, the import map names, the integrity check, the character cap's two new terms, the census lines of §3.2 and §3.3, the `globIgnores` entries and the runtime cache rule, the notices file; and the separate policy builder for three.js pages (Q3) | A page naming each listed address renders with no Load external; a wrong digest is "not loaded"; a near miss (another version) takes today's path; no entry chunk reaches a library; no library chunk is precached; render time at the worst case is within the budget the plan states, or the cap holds; the three.js policy differs from `MOCKUP_CSP` by exactly the one directive (browser suite) | Server box, release only |
| M1, the store | `shared/pageMemory.ts` (every limit once, §4.2), the migration, `server/src/coord/pageMemoryStore.ts` (one writer), `pageMemoryPolicy.ts`, `pageMemoryRoutes.ts` with the folder twins' own reads of the folder list and the body limit from `shared/pageMemory.ts`, the census's `PAGE_MEMORY_DOORS`, and the doors' entries in the GET masking inventory | Limits at, below and above each bound, a key of lone surrogates refused; every step of §6.3: a stale epoch and a stale seen `rev` refused, a malformed batch id refused, a body over the limit refused, a branch-view write with no `servedAt` on a row with no anchor refused, a retried batch answered as before, a retried removal included, and a ninth batch pushing out the first; the default ref and the anchor set only on a row that has none, a local `via` refused, a served ref other than the row's refused, both emptied by a clear; an outside folder's two sections two keys, and no answer carrying a folder's path or digest; the list never carries a key or a value, and while dark carries no outside-folder label or path; `looks-secret`; dark records `flag-off`; the outside-folder twins refuse while dark; a backup of `coord.db` carries the tables; an older build opens the newer file | Server box; nothing calls it yet |
| M2, the crossing | `memoryWire.ts`, `memoryPortWorker.ts`, `memoryPort.ts`, the helper and the `localStorage` face in the frame's head with their coalescing, the seed, the page key with its view spelling, the `onRef`, default-ref and anchor checks, the outside-host rule, the bar's two lines, §4.2's refusal and not-saved sentences, §5.3's sentences and §7.2's drop sentence, the Settings card, the focus check, the one batch in flight, its cut at the body limit, the sorting of answers that are not a verdict and the retry, the scan's one allowance with its planted control | Every grammar refusal; a save lands for the view's page and only it; a branch named `default` and `?ref=<default branch>` never reach `:default`; a project with only a local default, and a changed default ref, get no seed; an earlier version gets no seed when its commit is off its view's ref or when its view's own check fails, `?ref=<re-made branch>&at=<commit>` included; a branch made again from a commit that does not contain the anchor gets no seed, and one made again from the anchor commit or a descendant of it gets the seed, the stated limit (T19), both for an anchor on a commit of the branch's own and for a fresh branch's anchor on a default-branch commit, the latter re-made from the default branch after a squash merge; a draft with no anchor keeps nothing; a value at the limit is answered, never dropped; a page writing on every keystroke through `localStorage` never throws; the re-key case (`localStorage.clear()` then 1 000 `setItem`s, 2 000 messages in one flush) and the many-key case (1 000 keys changed on every input event) meet no `too-fast`, and a page posting on the port itself past 4 000 in a sliding window does, with its sentence; a batch past the body limit is cut and every part lands, no part sooner than the next tick after the one before it; a save not yet saved is answered once, when it ends; a malformed batch or an over-limit body settles every waiting save `not-accepted`, and an expired sign-in, sign-in off under a folder twin, a server error and no answer each keep the batch waiting, with the bar's reason, until the opening ends; an outside host means no seed and no port, in both orders; the bar's words, both lines, while scripts run with memory; `parent.postMessage` still changes nothing; the flood cases of §1.3 leave the main thread free in the full browser; 16 refusals close the port and end the worker; a navigated frame never acts; fixture pages written for this repository in the shapes measured (`getItem` and `setItem` inside `try`, a write on every input event, `localStorage` named through `window`), never another project's pages | Server box |
| AP, the authors' page and acceptance | `docs/conventions/interactive-pages.md`; the lab rows below on the phone and desktop | The rows below | None |

| Lab row | Measures | Decides |
|---|---|---|
| IP-L1 | §1.3's walls table in WebKit (your phone) and Firefox, with the peer-connection rows, `webrtc 'block'` in every delivery, and the name-lookup (DNS) road | Any difference becomes a gap recorded for that engine, never a pass. A directive that holds there narrows T18 for that engine only, by a later design that builds it |
| IP-L2 | A three.js scene page, a Chart.js page and a Mermaid page on the phone, online and then offline; a model page (Q3) | §3.3's cache rule |
| IP-L3 | A page saves on the desktop, then opens on the phone; a clear on one while the other is open | §5.5 and §6.3 |
| IP-L4 | The worst-case page's render time on the phone | §3.3's cap |
| IP-L5 | On the phone: a busy-loop page and §1.3's two flood pages, with the port worker | T10's residual there |

**For the plan.** Carries a plan lifts as they stand:

1. `memoryWire.ts` (L1) owns the `too-fast` verdict; the worker applies it. Measured by the second review: thousands of
   admitted 64 KiB saves in 3 s left the main thread at 57 to 161 ms where the frame is isolated, so there a rate past
   the worker is no stall; where the frame is not isolated, it costs what a busy loop costs (T10).
2. `memoryPortWorker.ts` passes the W8a scan by aliasing the worker global, as the two Markdown workers do
   (`worker.onmessage`), with no new `MESSAGE_ASSIGN_HOMES` entry, and declares L4 in its header.
3. None: it was the always-run doors, which are not built (§6.6). The number is kept so the items after it keep theirs.
4. Every folder twin is named in §6.2, the revision door's included.
5. LIB's plan states the render-time budget for the worst-case page, taking the rich-docs lab's 11.2 M-character
   measurement as its base, before LIB measures against it.
6. The comments in `mockup/policy.ts` and `mockup/shim.ts` that say `connect-src` falls back to `'none'` change in LIB,
   since the answer to Q3 is "3D models allowed" (amended 2026-12-05; plan wave 100, review 5's C2).
7. §7.1's rows are the list of places M2 edits for the walls frame's "no channel"; §7.3's rows are numbered by the plan.
8. The Settings list answers each row an opaque handle that the clear door takes, so a folder row marked "an earlier
   folder of this name", which the console cannot name by its digest, can still be cleared (M1).
9. None: it was the always-run option's storage on the device, which is not built (§6.6). M5.14 stays as it is.
10. The frame's helper and its `localStorage` face are built as script text, as `mockup/shim.ts` is, so the storage
    census does not count them as a storage owner. The plan names their file and ring beside the shim's; they hold the
    frame's `message` listener for the `hello`, the port's `postMessage` and `onmessage`, and read §4.2's limits from
    `shared/pageMemory.ts` (M2).

**Left out:** memory for the artifact tier (§2); level 3 (§8); KaTeX and any library not in §3.1; IndexedDB and cookies
inside the walls; carrying a branch view's memory to the default view on merge; a reader frame (Markdown) change; a wall
against T18, which no engine measured here offers; detecting whether a device isolates the frame; "always run this
page", which you chose not to have (§6.6).

## 11. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - design of an extension of the native Docs reader's HTML pages (approved libraries and page memory); it ships no behaviour, and the build pull requests carry any Promise change
```

## Where things stand

**Waiting on you**

Nothing. You answered this design's three questions on 2026-12-05; your answers are under Agreed.

**Agreed**
- Your words of 2026-12-03: "I'm tired of only being able to look at .md files, I'd rather be able to look at html files
  with all the bells and whistles and be able to interact with them." Of the three levels offered: "do 1 and 2 now, we
  can do 3 later".
- On 2026-12-04 you chose option C as it was put to you. The coordinator's brief records it in these words (not
  yours; the name "option C" is the coordinator's rulings'): "the page stays walled off, gets the approved libraries and
  one small built-in helper, "save this value" and "read this value", stored by the console against that one page, so
  it follows them between phone and desktop; the page reaches nothing else; no new address for them to run".
- Following from option C's "the page reaches nothing else": an opening that has loaded an outside host gets no memory,
  and confirming one on a page that holds its memory reloads it without (§5.4).
- Following from option C's "approved libraries": the decision of 2026-10-13's "Vendoring a diagram library is rejected"
  is superseded for the listed libraries. Its "`MOCKUP_CSP` is never widened" stood until your answer to Q3 below,
  which departs from it for three.js pages only.
- On 2026-12-05 you answered this design's three questions by picking the option worded "All three as recommended: page
  memory goes ahead with the gap stated; a tap stays on every open; 3D models allowed" (the option's words, not yours;
  amended 2026-12-05, plan wave 100, review 5's C1). Each answer is the one recommended:
  - **Q1. Page memory goes ahead, with the way out stated.** A page whose scripts you run can open a peer connection
    (WebRTC) to a computer it names and send data in it, and the name it looks up can carry data too. The frame's rules
    do not cover either, and no browser setting measured closes them (§1.3, T18). This was true before memory of every
    page whose scripts run, so level 1's "no data in or out" is untrue whatever memory does. Measured, what can leave:
    the page's own text and what you do in it, the console's address and your device's network address, at about 96 KB
    in 20 s. This was measured in desktop Chromium; your phone's browser is unmeasured (IP-L1). With memory, what a page
    remembers can leave by the same road too: every value kept for that page on every device and under every version
    that shares its place, a full page's 256 KB in about a minute. Values that look like passwords or keys are refused,
    but one the check misses is kept and can leave too. Going ahead accepts that a page with memory does reach a
    computer it names, which bends the wording of option C ("the page reaches nothing else"). The bar under every such
    page says so while its scripts run (§6.5), and so does the authors' page. Waves M1 and M2 build it. Why it was
    recommended: a page runs its scripts only when you tap, which your answer to Q2 keeps, and memory adds only what you
    put into that same page. The pages are written by the fleet's own sessions, but §8 still treats every page as
    hostile, because a session can be led to write one; so the recommendation rested on the tap and on what memory
    adds, not on who wrote the page.
  - **Q2. A tap stays on every open.** The base design's rule stands: "Never remembered. The choice is not stored and
    has no URL key. A reload never re-runs hostile script, and a busy loop needs a tap to start." Its acceptance row
    M5.14 still lists "persist the choice" among the changes that must turn its test red. It costs one tap per opening.
    The alternative, "always run this page", is not built; §6.6 records what it was and what it would have cost.
  - **Q3. three.js pages may load 3D models.** Models whose buffers or textures are embedded (`.glb`, or `.gltf` with
    `data:` buffers) load in three.js pages. It costs a departure from the decision of 2026-10-13, which says: "If
    Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never widened." The departure is
    `connect-src data: blob:`, by its own builder, on three.js pages only, `MOCKUP_CSP` itself unchanged. Measured, it
    opens only reading bytes the page already holds in memory; every request the rules govern stays refused, and Q1's
    road is the same either way (§3.5). Wave LIB builds it.

*Decided by the coordinator, as this programme's technical calls; you could overrule any of them, and on 2026-12-05
overruled none.*
- **Branch views keep their own memory**, separate from the default view's (§5). A branch's copy of a page is text a
  session wrote and nobody reviewed. What remains (T3, T19): the default view treats as reviewed whatever this box's
  copy of origin's default branch points at, and a session on the box can move that copy without a fetch; it keeps
  memory only while it is served from the same origin ref, and a project with no origin keeps none in its default view.
  A later branch of the same name inherits what the earlier one kept whenever it is made from the anchor commit or a
  descendant of it, whatever became of the earlier branch (squash, rebase, fast-forward, no merge), and a fresh branch
  with no commit of its own is anchored on a default-branch commit. Any session that can make a branch can do this;
  the tap still stands in front of it. The alternative was one memory per page whatever the branch, which lets a branch
  copy read and change your notes.
- **The library list at the versions measured**: three.js 0.185.1, Chart.js 4.6.2, D3 7.9.2 and Mermaid 12.1.0 (§3.1),
  the versions the pages use. The public registry is already ahead (three.js 0.187.0, Mermaid 12.4.1): a page written
  against a newer release meets today's Load external offer for the CDN, and if you load it, that opening has no memory.
  Updates come by reviewed pull request (§3.4).
- **Memory for pages opened as artifacts: later, when you ask**, as its own design (§2). Designing it now would add a
  write door outside the console's sign-in.
- **The page's budgets stay; the frame's size limit grows if wave LIB's render check passes.** Your ruling of
  2026-11-19, as the parity design records it: "C3 is ruled: the artifact tier runs them on its own site, and the
  mockup policy and budgets stay as they are." The page's own budgets (64 assets, 5 MiB, a 2 MiB page) stay exactly as
  that ruling left them. The frame's internal size limit grows only to carry the listed libraries and the remembered
  values, which your request of 2026-12-03 needs, and only if wave LIB measures render time at the worst case within
  budget. If it does not, the limit stays, and a page whose text with its libraries and seed passes it answers "too
  large to run here", with Open as artifact where the box has it; a page near the limit that runs today with the
  library loaded from outside could then answer that too (§3.3). The policy half of that ruling is your answer to Q3.

**Later**
- Level 3, a narrow read-only view of fleet or programme state, over the same port as a new op (§8 says what it adds).
  Brought back by your ask.
- Page memory for the artifact tier (decided by the coordinator, under Agreed). Brought back by your ask.
- An outside host beside memory: a sheet at Load external that says what the page remembers may go to the host, and
  lets both run. Brought back by your ask.
- Carrying a branch view's memory to the default view when the branch merges. Brought back if branch memory proves
  tiresome.
- A wall against peer connections and their name lookups, when an engine you use offers one that a lab row measures to
  hold.
- More libraries, by §3.4's rule; KaTeX first if a page needs mathematics.

---

*Written by Claude for the operator. Diagrams are Mermaid text; Copy Mermaid on a figure card copies the source. The
figures were checked by eye for syntax only; they are unchecked on the rendered page.*
