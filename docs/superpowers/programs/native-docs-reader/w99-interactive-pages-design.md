# Wave 99: interactive HTML pages, the design (task note)

Run 4968, ticket `x5-n1-interactive-pages-design`. A design wave: it writes
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` and this note, and no code, plan or ledger edit.
Base `main` `4a4a766ea8`. No deviation number was issued or used; the spec's §7.3 names the approved rows and rulings it
departs from, for a later plan to number. Revised after its first review (fix round 1), its second (fix round 2) and
its third (fix round 3: wording and exact rules only, no new mechanism); its fourth review found it ready for the
operator, who approved it on 2026-12-05, and a closing round folded the answer in. This note leaves the design's pull
request in that round (the review judge's file rule for a design pull request is one spec); the coordinator carries it
to the first build pull request.

Nothing changes for a person yet.

## What the ledger should learn

- **What the operator decided is recorded in the spec's §1.1 and "Agreed".** The operator's own words on record are the
  two of 2026-12-03 ("I'm tired of only being able to look at .md files…"; "do 1 and 2 now, we can do 3 later"). On
  2026-12-04 the operator chose an option as it was put to them; the spec quotes it in the coordinator's brief's words
  ("… the page reaches nothing else; no new address for them to run"), which are not the operator's, and the name
  "option C" comes from the coordinator's rulings. The earlier share-export decision 2 (2026-10-13) is quoted: its
  vendoring half is superseded by option C, its "`MOCKUP_CSP` is never widened" stood until the operator's answer to
  Q3 (2026-12-05), which departs from it for three.js pages only. The operator's C3 ruling of 2026-11-19 is quoted whole as the parity design records it ("C3 is ruled: the
  artifact tier runs them on its own site, and the mockup policy and budgets stay as they are."). On 2026-12-05 the
  operator answered the design's three questions, word for word: "All three as recommended: page memory goes ahead with
  the gap stated; a tap stays on every open; 3D models allowed"; none of the coordinator's four calls was overruled. The
  spec's §1.1 and "Agreed" record it, and "Waiting on you" says nothing.
- **Following from option C's "the page reaches nothing else"** (under Agreed): an opening with an outside host loaded
  gets no seed and no port, in either order.
- **The operator's three questions are answered** (2026-12-05), each as recommended and now under Agreed: Q1 memory
  goes ahead with the peer-connection way out stated; Q2 a tap stays on every open, so "always run this page" is not
  built; Q3 three.js pages get the widening for models.
- **Decided by the coordinator, not overruled** (under Agreed): branch views keep their own memory; the library list
  at the measured versions; artifact-tier memory later, on ask; and the page's budgets stay as the 2026-11-19 ruling
  left them, while the frame's internal size limit grows only to carry the listed libraries and the remembered values,
  and only if wave LIB's render check at the worst case passes; if it does not, the limit stays and such a page answers
  "too large to run here" (fix round 3, made conditional in the closing round).
- **The carrier is the walls frame.** The artifact tier stays as built; its memory is Later, on the operator's ask.
- **Four listed libraries**, exact versions: three.js 0.185.1 (MIT), Chart.js 4.6.2 (MIT), D3 7.9.2 (ISC), Mermaid
  12.1.0 (MIT; its module build is new to the console's build, from the reader library's package). Named by their public
  CDN address, substituted with shipped, hash-checked bytes inside the console. The registry is already ahead (three.js
  0.187.0, Mermaid 12.4.1), which the decided list states.
- **One policy widening, which the operator chose (Q3):** `connect-src data: blob:`, three.js pages only, by a
  builder beside `mockupCsp`, built in wave LIB; `MOCKUP_CSP` itself unchanged.
- **A way out that is on `main` today (T18):** a scripted walls page can open a WebRTC peer connection to a host it
  names, and a host name it chooses reaches the name lookup (DNS). Chromium 153 does not recognise `webrtc 'block'`, and
  the second review found no other wall, so none is designed; level 1's "no data in or out" is already untrue. The
  operator chose memory with the way out stated (Q1). The fix for `main` is the coordinator's to file.
- **The page key:** `:default` for the default view (no branch name can spell it), `refs/heads/<b>` for a branch view,
  `?ref=<default branch>` a branch view; the section slug as the route parsed it, outside folders included. The
  default view keeps memory only while it is served from the origin ref it was first kept under (`defaultRef`), and a
  local-only default keeps none. A branch view keeps memory only while its anchor (the commit a committed read served
  the page at, set by the server from the batch's `servedAt`, emptied by a clear) is in the branch's history; a draft
  never sets one, and the server refuses a branch-view write with no served commit on a row with no anchor. An
  earlier version takes its view's check as well as its own `onRef` `contains`. Stated limits: a later branch of the
  same name inherits whenever it is made from the anchor commit or a descendant of it, whatever became of the earlier
  branch, and a fresh branch with no commit of its own is anchored on a default-branch commit; any session that can
  make a branch in the project can do this, a hostile one from the anchor commit on purpose, and the tap still stands
  in front of it (T19); what the default
  view treats as reviewed is whatever this box's copy of origin's default branch points at, which a session on the box
  can move without a fetch (T3). An outside folder's scope carries its path's digest, which the server builds from its
  own folder list read; no answer carries the path or the digest.
- **Page memory** is two `coord.db` tables, `docs_page_memory_pages` and `docs_page_memory`, with one writer following
  the section comments' placement (`server/src/coord/pageMemoryStore.ts`, C5), and its doors in
  `server/src/coord/pageMemoryRoutes.ts` behind the account gate's dark-allowed form, with a hand-kept
  `PAGE_MEMORY_DOORS`. Saves are compare-and-set per key, with a clear epoch, a 128-bit batch id, one batch in flight per
  opening and the page's last 8 batch answers kept on its row, so a stale device cannot undo a clear or overwrite a newer
  value, and a retried removal is answered as it was. Every limit is defined once in `shared/pageMemory.ts`, each
  derived in the spec: the save message's room (65 536 + 400 + 512 = 66 448 UTF-16 units, summed over its string
  fields), a 1 MiB write body with batches cut to fit, each further part waiting for the next 500 ms tick so the
  console sends at most one batch per 500 ms, and `too-fast` past 4 000 messages in a sliding 500 ms window (two
  flushes of 1 000 removals and 1 000 sets). A page's 256 KiB counts its keys as well as its values. An answer the server would repeat settles a batch's saves
  `not-accepted`; an answer that can change keeps the batch waiting, with a reason in the bar, until the opening ends.
- **The channel** is one transferred port whose console end a worker of the console's own holds
  (`pwa/src/docs/mockup/memoryPortWorker.ts`, L4), with `memoryPort.ts` (L4) on the main thread and `memoryWire.ts`
  (L1) deciding. No read op; the no-window-listener rule is unchanged.
- **"Always run this page"** (Q2) is not built: the operator chose that a tap stays on every open, so today's "never
  remembered" rule (base spec §5.6.5, M5.14) stands unchanged. The spec's §6.6 is now only a record of the choice not
  taken: what was offered, what it would have cost as the question put it, and the decision. Its threat row (T21), its
  doors, its wave (M3) and its two "For the plan" items (3 and 9, kept as numbers) are gone, and no rule of a device
  mark, a count or a threshold survives anywhere.
- **Waves:** LIB libraries (renamed from L1, which read as a ring), with the three.js policy builder; M1 store, M2
  crossing (after M1); AP the authors' page (`docs/conventions/interactive-pages.md`) and lab rows IP-L1 to IP-L5. No M3.
  Server box only; the fleet box gains nothing. A "For the plan" list in §10 carries the reviews' planner items.

## What was measured (2026-12-04)

- **The pages.** The 16 HTML files in the six doc sections of every project under the projects root on the fleet box,
  read only, by text search: three.js 0.185.1 from jsDelivr in 12 references, 0.170.0 in 2, Mermaid 12.1.0 in 4;
  `OrbitControls` and `GLTFLoader` imported 5 times each; `localStorage.getItem` and `setItem` in 3 pages, and a fourth
  page naming `localStorage` another way (re-counted in fix round 1; the first version said 4); 5 import maps. In this
  repository alone, 70 tracked HTML files name one CDN library: Mermaid 12.1.0, once.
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
- **Peer connections (fix round 1).** Same setup, in the headless shell and in the full Chromium 153 build of the shared
  cache (`chromium-1243`, run headless), with a UDP listener as the named host: a page's `RTCPeerConnection` with `stun:`
  and `turn:` addresses sent 9 to 10 UDP packets with `webrtc 'block'` nowhere, in the frame's `csp` attribute only, in
  its meta only, in both, and in both with `connect-src data: blob:`; so did a `srcdoc` frame nested in a page that had
  deleted `RTCPeerConnection`. The browser logged "Unrecognized Content-Security-Policy directive 'webrtc'." each time.
  The directive does not hold in Chromium 153.
- **A flood on the port (fix round 1).** The review's two cases (10 posts of a 200 MiB string; 4 posts of a
  5-million-object array) with the console's end of the port on the main thread or held by a console worker that checks
  size first. Full Chromium 153, which isolated the frame (a 2.5 s busy loop left a 104 ms gap): main thread 3.2 s and
  23.7 s, worker-held 103 ms and 102 ms (all 14 oversize messages dropped by the worker, 20 small ones forwarded).
  Headless shell, which did not isolate the frame even with `IsolateSandboxedIframes` switched on: 6.4 s and 22.0 s, and
  6.5 s and 25.1 s worker-held, the busy loop's own class.
- **The second review's measurements (fix round 2 states them in the spec, attributed).** No other wall holds in
  Chromium 153 (`Permissions-Policy`, `Document-Policy`, `credentialless`, `frame-src 'none'`, frozen constructors, a
  frame-removing observer); the extent of the way out (the console's address, the device's network address, about 96 KB
  in 20 s, the DNS road); the flood class reproduced with other figures, `terminate` helping only where the frame is
  isolated; a flood's memory, about 2 GiB whoever holds the port, as today's `parent.postMessage` costs.
- **Unmeasured.** WebKit (did not launch with the Playwright build at hand) and Firefox (not installed): lab row IP-L1,
  which also measures `webrtc 'block'` there. The phone's isolation of the frame, and the floods there: IP-L5. Whether
  the artifact tier is set up on the live box: its files are on the server box, which was not operated, and this fleet
  box holds no Caddyfile.
- **The libraries.** Read from the public registry and CDN into scratch: sizes raw and `gzip -9` as in the spec's §1.3;
  licences from each package's metadata and licence file. Read in source: `GLTFLoader` reads textures by `fetch` of a
  `blob:` URL and buffers by `fetch`; d3-dsv's `csvParse` and `tsvParse` use `new Function`; Chart.js and three.js builds
  hold no `eval` or `new Function`.
- **The store's neighbours.** `main` holds 158 `coord.db` migration entries; the Docs settings (`docs_settings`, entry
  131) and the section comments (`doc_comments`, entry 148) are the precedent for a Docs table there, and the comments'
  writer sits in `server/src/coord/` as C5, which the docs ring pin requires.

## Checks before the push

The anchor, citation and deviation reference checks and the layout guard's test, through the fleet test wrapper, one file
at a time. The Mermaid figures were checked by eye for syntax; they are unchecked on the rendered page.
