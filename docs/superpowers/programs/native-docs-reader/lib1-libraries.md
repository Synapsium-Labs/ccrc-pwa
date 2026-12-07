# The listed libraries, wave LIB-1 (wave 104), task note for the ledger

Run 5066, wave 104, the native Docs reader programme, ticket `x5-n3-pages-lib1-libraries`. The plan is
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, wave LIB-1, Tasks LIB.0 to LIB.6. The design is
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md`, §3. The coordinator issued this wave two deviation
numbers, D-9382 and D-9383. Both are defined in the plan's "Deviations found" (departures 18 and 19).

## What the wave ships

- **LIB.0:** the design's task note, `w99-interactive-pages-design.md`, written byte for byte from the text the coordinator
  supplied, in a commit of its own.
- **LIB.1:** three 0.185.1, chart.js 4.6.1 (not the plan's 4.6.2: departure 19) and d3 7.9.2 are installed at exact versions,
  with no range. Mermaid 12.1.0's bytes
  come from the reader library the console already pins, `@synapsium-labs/pinax-lib` 1.2.0. `pwa/src/docs/mockup/libraries.ts`
  is the table of the eleven listed files: library, version, file, accepted spellings, kind, import-map name, size and
  digest. `listedFileOf` is the one address matcher. `pwa/src/docs/mockup/libraryAssets.ts` holds one literal lazy import for
  each row, of that row's own small module under `pwa/src/docs/mockup/listed/`, which reads the file as text.
- **LIB.2:** a page that names a listed file by its public address (jsDelivr or unpkg, `.js` or `.min.js`) now draws in the
  frame with Run scripts and no Load external. The address can sit in a `<script src>`, an import map entry, a static
  `import`, or a literal dynamic `import()` of the address, in the page's own script or in a classic or module script file
  beside it.
  - The planner marks such a reference `listed`.
  - The loader reads the console's copy and checks its SHA-256 before anything is written. A copy that fails the check, or
    whose chunk does not load, is `listed-failed` (`digest` or `load`) and writes nothing.
  - The build writes a classic file inline. It writes a module as a `data:` module under its import-map name, rewriting the
    module's own relative imports to the names of the files it imports.
  - Every write is charged against today's unchanged frame cap.
  - The `integrity` a page carried for a replaced address is removed: the console checks its own digest, and the page's value
    is for the CDN's file.
  - The census says `shipped with the console as {library} {version}`. A near miss on another version adds
    `the console ships {library} {version}`.
  - The export saves the page as written.
- **LIB.3:** `mockupCspWithThree(extra)` is `mockupCsp(extra)` with `; connect-src data: blob:` appended. The build chooses
  it only when its plan holds a `listed` three.js row. Every other page keeps `mockupCsp`, and `MOCKUP_CSP` is byte-identical
  to `main`'s. The comments in `policy.ts` and `shim.ts` now say which policy governs `connect-src`.
- **LIB.4:** each listed file is a lazy chunk of its own, named with the prefix `listed-lib-` by the name of the module that
  reads it. The service worker does not precache those chunks, and it answers them by one cache-first rule. Proven in the
  built output and in the real console. The config's three rows for this landed alone first (departure 18).
- **LIB.5:** `pwa/public/licenses/listed-libraries-NOTICES.txt` holds each library's installed licence text byte for byte,
  and, since fix round 1, the installed licence file of each package whose code the Chart.js and D3 files bundle
  (departure 20).

## Measured

### The table against the installed bytes

Every row's size and SHA-256 were computed from the installed package's file and match the plan's figures to the byte, except
Chart.js's: it ships 4.6.1 (departure 19), whose `dist/chart.umd.min.js` is 210 082 bytes, 2 537 fewer than 4.6.2's. Mermaid's
row does not repeat a digest: it names the reader library's own manifest entry, `mermaid/mermaid.mjs` (3 748 365 bytes). The
test reads that entry from the installed manifest and checks it against the bytes.

### The chunks a production build emits

From this branch's production build at its final tree (`npm run build`). Each chunk is the file's text as one escaped string
literal, so it is a little larger than the file. Gzip is `gzip -c`'s default level, as a guide to the transfer size.

| Chunk (name before the hash) | Bytes | Gzip |
|---|---|---|
| `listed-lib-three-core` | 385 555 | 101 451 |
| `listed-lib-three-module` | 374 721 | 87 298 |
| `listed-lib-three-webgpu` | 668 905 | 185 310 |
| `listed-lib-three-tsl` | 23 706 | 6 680 |
| `listed-lib-three-orbit-controls` | 40 640 | 8 569 |
| `listed-lib-three-gltf-loader` | 115 029 | 25 274 |
| `listed-lib-three-buffer-geometry-utils` | 37 682 | 8 735 |
| `listed-lib-three-skeleton-utils` | 11 579 | 3 277 |
| `listed-lib-chart` | 210 197 | 71 111 |
| `listed-lib-d3` | 280 765 | 92 481 |
| `listed-lib-mermaid` | 3 771 683 | 1 036 530 |

The reader library's manifest, read for Mermaid's digest, is a chunk of its own of about 5.8 KB (`assets-*.js`). The service
worker precaches it, since it carries no listed text. No chunk the shell loads, or reaches through static imports, holds a
listed file's text.

### The browser file

`pwa/browser/docs-mockup-libraries.browser.test.ts` has 17 rows, all green on the shared Chrome (16 at the first push; fix
round 1 added the classic script file's row).

- **Each listed address renders (LIB.2).** A three.js scene built in code is drawn by WebGL: the centre pixel is the box's
  red and a corner is the clear colour. Chrome runs headless with SwiftShader's WebGL (`--use-angle=swiftshader`,
  `--enable-unsafe-swiftshader`). A Chart.js bar chart paints its canvas. A D3 axis draws 11 ticks. A Mermaid flowchart loads
  by its documented module address and draws 2 nodes. The design's own example page also draws: three.js through its map, an
  addon through the `three/addons/` prefix, and Chart.js. A classic script file beside the page that takes three.js by
  `import()` of its address draws the same scene from the console's copy (fix round 1, F1). No row sends a CDN host anything. Every context routes those
  requests, counting and cutting each one, and the count is 0. A route sees only a request that would leave the box, not
  one the frame's policy refuses first. The first version listened for every request, and on one runner Chrome reported
  the unlisted-version control's refused import there too. A planted fetch from a page with no policy is counted, and
  the row goes red.
- **Mermaid's defaults in the frame (the ruling's browser proofs).**
  - The import alone draws, and the live configuration reads layout `dagre`.
  - `initialize({ startOnLoad: true })` draws.
  - With `startOnLoad: false`, nothing is drawn until the page calls `run`, then the diagram draws. The window is three
    times what the import alone took, and at least 1.5 s.
  - `theme: 'dark'` and `flowchart.curve: 'step'` are kept, with layout `dagre` beside them. The row reads Mermaid's theme
    on its own, so the browser files' theme guard does not take it for a console theme.
  - A page naming `elk` gets the build's own error, word for word: "The ELK layout is not part of this Mermaid build (elkjs is
    left out), so this diagram cannot be drawn." The frame goes on: a later task still runs.
- **LIB.3.**
  - Embedded model: under the three.js policy, a `.glb` whose base colour texture sits in its own binary chunk loads
    textured, and a `.gltf` whose buffer is a `data:` URI loads. GLTFLoader reads the first through `fetch` of a `blob:` URL
    and the second through `fetch` of the `data:` URI.
  - Control: the same built page held to the base policy loads neither. A page naming an unlisted three.js version gets no
    three.js at all.
  - Still refused: under the three.js policy, `fetch`, `sendBeacon` and a `WebSocket` to a loopback origin reach nothing. The
    control is the same calls in a frame with no policy, which reach the origin; the wait for the negative is three times the
    control's time, and at least 1.5 s.
  - The frame's policy: a three.js page's frame carries `mockupCspWithThree([])` in both its `csp` attribute and its meta. A
    Chart.js page's frame carries `MOCKUP_CSP` in both.
- **LIB.4, in the real console from the production build.**
  - The worker's cache: the console runs with its service worker, opens a Chart.js page, and runs it once online. The
    network is then cut and the console reloaded. The chart's chunk is answered by the worker (one response, from the
    worker, 200), and the chart draws.
  - A refused chunk: with the chunk's request aborted, the census says the `listed-failed` `load` sentence. With the refusal
    lifted and the console reloaded, the census says the `listed` sentence and the chart draws. The census is read once a
    sentence is drawn: on one loaded runner a read straight after the frame drew found none.

### Mutants

Each mutant was made by hand with the Edit tool, run against the case named, and restored; the tree was checked clean after
each. See the departures below for why the coordinator's runner was not used.

| Mutant | What was changed | Red |
|---|---|---|
| LIB-M1 | a digest's last hex digit | 2 cases ("digests", "loaders") |
| LIB-M2 | the version not compared in `listedFileOf` | 3 cases ("addresses", on `three@0.187.0`; "near miss" among the planner's cases; "chosen by the plan" among the load cases; the last two counted by the review) |
| LIB-M3 | the digest check skipped before writing (every text passes) | 3 cases ("wrong digest", the module whose import did not check, Mermaid's digest) |
| LIB-M4 | `mockupCspWithThree` used for every page | 1 case ("chosen by the plan") |
| LIB-M5 | `connect-src data: blob:` added to `MOCKUP_CSP` | 2 cases ("one directive") |
| LIB-M6 | `globIgnores` narrowed to the Mermaid chunk, so every other library chunk is precached | 1 case ("not precached") |
| LIB-M9 | `scopes` admitted beside `integrity` in `readImportMap` | 2 cases ("integrity key admitted", and the import map reader's older case that refuses `scopes`, counted by the review) |
| LIB-M10 | the prefix key skipped, exact keys only (`longestMapKey`) | 3 cases ("prefix form") |
| LIB-M11 | the two listed arms of `missingWhy` removed | survives: the arms cannot be reached (departure 12) |
| LIB-M12 | `mockupCspWithThree` appends `connect-src data: blob: http:` | browser "still refused" (the `fetch` was answered) |
| LIB-M13 | Chart.js's text made a static import in `libraryAssets.ts` | 4 cases, "no entry reaches a library" among them |
| LIB-M14 | the library rule's handler `NetworkFirst` | 2 cases ("cache first", "kept only as a script"; the second counted by the review) |
| LIB-M16 | `integrity` kept on a substituted module `<script src>` | 1 case ("integrity removed") |
| LIB-M17 | the first matching prefix key taken, not the longest | 1 case ("prefix form", the two keys that both match) |
| Mermaid a | the layout default removed from the front module | the pinned text, and 3 browser rows (the import alone, `false` then `run`, the theme) |
| Mermaid b | `startOnLoad` not restored | the pinned text, and 4 browser rows (the flowchart, the import alone, `initialize(true)`, the theme) |
| Mermaid c | a page key overridden (layout always `dagre`) | browser "a page naming elk" |
| Mermaid d | the module written when the build's digest fails | 1 case (Mermaid's digest: neither entry is written) |
| Mermaid e | the front module written when its build's map entry does not fit | 1 case (a build too large: neither entry is written) |
| Cache check a | the check taken out of the generated worker's library route, in the text the case reads | 1 case ("kept only as a script": the route holds no check) |
| Cache check b | the check made to keep every answer (`?s:null` read as `?s:s`), in the text the case reads | 1 case ("kept only as a script": the app page, 200, is kept) |
| FR1 F1 | a classic script file's listed `import()` rows not visited by the build | 2 of 66 load cases (the classic file's import: `listed` became `unsupported` `module-depth`; the cap's cut: the same word, not `over-budget`) |
| FR1 F2 | a page map entry's listed module charged nothing | 1 of 66 load cases (a listed module named by the page's own map entry is charged: it stayed `listed` with the cap left too small) |
| FR1 F6 | the build's Mermaid entry not written when the page's map holds that key (two forms: in the map's writing loop, and the review's, in the entry writer) | 1 of 66 load cases each ("the build's entry wins") |
| FR1 F3 | the delaunator entry removed from the notices; and, alone, one byte of d3-geo's text changed | 1 of 7 library cases each ("bundled code": "one entry names it"; "its entry holds LICENSE as installed") |
| FR2 | the branch of `keysBelow` that lists a refused classic script file's listed rows removed | 1 of 67 load cases (a classic file refused because the cut came before it: its listed import read `unsupported` `module-depth`, not `skipped` `over-budget`) |

LIB-M7, LIB-M8 and LIB-M15 change `frameCap.ts`, which this wave does not build. The cap's value is unchanged here, by the
coordinator's ruling (departure 14).

## Mermaid

**The notices.** Our notices file holds Mermaid's own licence text and names the reader library's notices file for the packages
Mermaid's build bundles. That file says it does not yet carry the licence texts of 13 of them. Those 13 texts are that
library's open item, not this wave's.

**The two causes, measured in Chrome before LIB.2.**
- The build's default configuration says layout `elk`, both globally and under state diagrams, and ELK is left out of the
  build. So a flowchart drawn with the defaults throws "The ELK layout is not part of this Mermaid build (elkjs is left out),
  so this diagram cannot be drawn."
- The build sets its export's `startOnLoad` to false. So a page that relies on drawing on load gets nothing drawn and nothing
  thrown.

The reader's own Markdown figures never meet either cause, because the reader library's diagrams module names layout `dagre`
and calls render itself.

**The front module (the coordinator's ruling of 2026-12-05).** A listed Mermaid reference is written as two import map
entries, or neither.
- The checked build sits under `#mockup/mermaid-build`.
- `MOCKUP_MERMAID_FRONT` (`pwa/src/docs/mockup/modules.ts`, beside the import map builder; one definition, pinned by a case)
  sits under each name the page uses: the address's map name, a page map entry, or the address of a dynamic import.

The front module imports the build and does three things:
1. At import, it calls `initialize` once with `layout` and `state.layout` set to `dagre`, and nothing else.
2. It sets `startOnLoad` back to `true`, Mermaid's own default.
3. It answers every later `initialize` the page makes with the page's options, every key kept, plus `dagre` only where the
   page named no layout.

The page always wins. A page that names `elk` gets the build's error. A page with `startOnLoad: false` draws only when it calls
`run`. Every other property of the default export is the build's own. It adds no theme or security level, and it rewords
no error.

The `dagre` default lives in the wrapped `initialize` only (review F7). The deprecated `init` and the API object's
`initialize` (`mermaidAPI.initialize`) are the build's own and outside it, so a page that names no layout and calls either
meets the ELK error. The coordinator carries this to the authors' page wave.

When the build's digest fails, or its entry does not fit the cap, neither entry is written. No listed address and no page
asset can take `#mockup/mermaid-build`: a page asset's module name is `#mockup/<n>`, a number, and a case runs a page with
twelve module assets to show it. A page map key equal to it is overridden by the build's entry, which is written after the
page's own. A page that imports `#mockup/mermaid-build` directly gets the same checked build, without the front module's two
defaults.

The module's length is exported as `MOCKUP_MERMAID_FRONT_CHARS`, for the cap's derivation, which a later wave builds. The
cap's value does not change in this wave (the coordinator's ruling of 2026-12-05).

## Where the build departs from the plan

1. The docs scan's two `LIBRARY_HOMES` rows (Mermaid's module build and the reader library's manifest) are in LIB.1's
   commit, not LIB.4's. LIB.1 is the commit that adds those imports, so no commit leaves the scan red. The plan names
   `libraryAssets.ts` as the home of both. The manifest's row still names it, but Mermaid's build is read in its own chunk's
   module, `listed/listed-lib-mermaid.ts` (departure 18).
2. The reader library's manifest is imported as text (`assets/assets.json?raw`) and parsed with `JSON.parse`. pwa's
   TypeScript configuration does not resolve JSON modules, and the manifest needs nothing more.
3. The mutants were not run with the coordinator's mutation runner, which runs Python only. Each was made by hand with the
   Edit tool, run red, and restored, as wave 102 did.
4. **The prefix entry is a census row, not a listed one.** An import map entry whose key ends in `/` and whose value is a
   listed directory (the design's `three/addons/`) stays an `external` row. Load external does not offer it. Its census
   sentence is the listed release's (`shipped with the console as three 0.185.1`), with state `kept`. Each import through it
   is a reference of its own, `listed` or, for an unlisted file, `external` and offered. The page's entry is written as it
   stood, so a name no listed file has still resolves to the CDN, which the policy refuses.
5. **The ships words sit inside the sentence.** For a near miss, `the console ships {library} {version}` is joined to the
   external sentence, before the vendor hint the view draws after it. `MockupView.tsx` is not this wave's file.
6. **The kind must match.** A listed address named as the other kind (a classic file as a module, or a module as a classic
   script) keeps today's path: `external`, offered by Load external.
7. **A literal dynamic `import()` of a listed address** (in an inline script too) is named in the frame's import map by the
   address itself, since its argument is not rewritten. So is one in a classic script file beside the page (fix round 1,
   review F1). The file is still written as its own bytes; the build visits its listed `import()` rows after it, and checks
   and charges each, with the files the module imports, as it does the same import in an inline script. One the cap cannot
   hold is the cap's cut, `skipped` `over-budget`; one in a file the cut kept out is skipped with it.
8. **Dependencies are written though the page does not name them.** A listed module's own imports of other listed files
   (`three.core.min.js` for `three.module.js`, `three` for each addon) are read, checked and written under their map names. A
   map name the page's own map holds is the page's to resolve.
9. **Mermaid's build is not scanned for imports.** The LIB.1 test shows it has none.
10. **The script-text census leaves listed addresses out.** An inline script's text, as the census reads it for outside
    origins, has each listed address removed first, so a listed CDN host is never offered by Load external.
11. **The front module makes one added call.** Condition 1 of the ruling says no added call. The front module's one
    `initialize` at import, holding only the two layout keys, is the only way to set the layout for a page that never calls
    `initialize`, which is the "import alone draws" proof. It runs before any page code, so no page setting exists yet to
    change.
12. **LIB-M11 has no target, and the arms were not kept.** A listed reference is always a script or a module, and the export
    never lists a script or module as missing (`omit` returns for those kinds first). So `missingWhy` never sees a listed
    verdict, and arms for it would be code no test can reach. The export case proves instead that a written-in and a failed
    listed address export the same file. That file holds the page as written, with no console copy and no front module.
    For the same reason fix round 1 removed the `listed-failed` clause from `importMapRefusedBy` (review F12): its one
    caller passes plan-time rows, and only the load gives a row that word.
13. **LIB-M6 and LIB-M13 were run as variants.**
    - LIB-M6: removing the listed pattern from `globIgnores` makes the build throw on Mermaid's 3.7 MB chunk, over
      workbox's 2 MiB precache ceiling, before any case runs. The variant precaches every library chunk but Mermaid's.
    - LIB-M13: the plan's plant, a static import of `libraryAssets.ts` in `MockupView.tsx`, changes nothing, because
      `load.ts` already imports that module statically and its library texts are dynamic imports. The variant makes one
      library text a static import.
14. **No `frameCap.ts`.** The cap's value is unchanged in this wave (ruling of 2026-12-05), so LIB-M7, LIB-M8 and LIB-M15
    have nothing to change. Listed text is charged per write against today's cap.
15. **LIB-M10's resolver is in `modules.ts`.** The plan names `plan.ts`. The longest-key resolver, `longestMapKey`, sits
    beside the import map reader, which the planner and the build both call.
16. **The three.js policy is decided from the plan the build was given.** It is chosen before any use is charged, so the
    head's length is known first. A three.js row the cap later cuts leaves the policy widened by that one directive, which
    names no origin.
17. **The embedded-model fixture holds both forms.** It parses a `.glb` from bytes the page holds, whose texture GLTFLoader
    reads through a `blob:` URL, and a `.gltf` whose buffer is a `data:` URI. It loads GLTFLoader by a literal dynamic import
    of its address. The plan's control, an unlisted version, is kept. A second control holds the same built page to the base
    policy, which shows the directive is what matters.
18. **LIB.4's config rows are not in this pull request (D-9382).** They landed alone first, in a config-only pull request:
    the `listed-lib-` prefix constant, the one `globIgnores` pattern and the one cache-first rule, each inert while no
    such chunk is built. `pwa/vite.config.ts` also holds the hermetic test settings, so the review judge reads it as a rules
    file, and a pull request that changes one may change nothing else. So the chunk names do not come from a config
    function that reads the listed-files table. Each listed file is read by a small module of its own under
    `pwa/src/docs/mockup/listed/`, whose name starts with the prefix, and Vite names the chunk after that module, as the PDF
    assets' chunk takes its name from `pdfAssets.ts`. The built cases prove that the prefix is on every listed chunk and on
    no other. LIB-M6 and LIB-M14 were run again on the config's three rows and are red.
    The config-only pull request's review added one check to the cache-first rule: it keeps an answer only when its
    status is 200 and its content type names JavaScript. The server answers an address it does not hold with the app's
    own page and status 200, so without the check that page would be kept under a chunk's address. The built case
    "kept only as a script" proves it on behaviour: it takes the route's options from the generated worker as written,
    evaluates them, and calls the check with stand-in answers. The app's HTML page with 200, a 200 answer naming no
    type and a 404 are not kept; a script with 200, under either JavaScript type, is. Two mutants of the text the case
    reads are red ("Cache check a" and "b" above). The config file in this branch is main's, so the case is measured on
    main's rule.
19. **Chart.js ships at 4.6.1, not 4.6.2 (D-9383).** The design's table and example page, and the plan's LIB.1, name 4.6.2.
    The build's install step runs npm's signature check, which asks the registry for the provenance record a version
    declares. Chart.js 4.6.2's registry entry declares one, but the registry does not serve it: it answered 404 here and a
    body that is not a record to the CI runner, so the check failed on both tries of the pull request's first run. 4.6.1's
    record is served, and the check passes on the new lock (every package's signature verified). The advisory check
    reports the same eight findings as `main`'s lock, none in Chart.js or its colour package. 4.6.1's `LICENSE.md` is
    byte-identical to 4.6.2's, copyright line included. Its file is 210 082 bytes; the table, the notices, every listed
    address the tests spell and the browser file's chart row say 4.6.1. The cap's value is unchanged in this wave
    (departure 14), so no cap term moves. The design's own rows are amended by a later wave.
20. **The notices carry the licence texts of bundled code (the review raised it as F3; the coordinator ruled it into this
    pull request).** The plan asked for each library's own licence file, and the wave met that. The gap was the plan's:
    two shipped files hold other packages' code. The notices now also carry, as installed, the licence file of every
    package whose code is inside a shipped file:
    - in Chart.js's file, its colour package, `@kurkle/color` (the file's own banner names 0.3.2, the version Chart.js was
      built with; the entry is the installed 0.3.4's file, which the lock installs);
    - in D3's file, each of the thirty d3 modules the pinned d3 depends on, and the three code packages they bring in:
      `internmap` (through d3-array), `delaunator` (through d3-delaunay) and `robust-predicates` (through delaunator).

    How the set was measured. The thirty are d3's own dependency list. Each module's module build inlines its code
    dependencies: d3-array's holds `InternMap`, and d3-delaunay's holds delaunator and robust-predicates' `orient2d`.
    The unminified `d3.js` beside the shipped file holds `class InternMap`, `class Delaunator` and `function orient2d`.
    d3-dsv's other three dependencies, `commander`, `iconv-lite` and `rw`, are imported only by its command-line scripts
    under `bin/`, and its module build names none of them, so they are not in the bundle and get no entry. Mermaid's
    bundled texts stay the reader library's open item (above).

    Twenty-two d3 modules carry d3's own text byte for byte, so it stands once, under d3's header, which names them. Each
    other text differs in holder, year or wording and is its own entry. d3-ease is BSD-3-Clause, with Robert Penner's line.
    d3-geo adds GeographicLib's MIT text and d3-scale-chromatic ColorBrewer's Apache text, each inside the package's own
    licence file, so they travel with it. The guard derives the set from the installed packages: d3's dependency list,
    then each package's dependencies in turn, less one that only its `bin/` scripts import. It goes red when a package of
    the set has no entry, or its entry's text is not the installed file's, byte for byte.

**Fix round 1, the smaller points.** The cap charge for a listed module that the page's own import map names now has a case
(review F2): with too little room left, the entry is cut and the page fits. A page whose own map names the Mermaid build's
second key does not take it; the build's entry wins (F6). The two expressions that read the generated worker in the built
case no longer backtrack exponentially (F9): their second branch excludes the backslash too, and a temporary case measured
both forms capturing the same route and options on the real build before it was removed.
The code scanner then found one more on fix round 1's head: the bundled-licence case escaped only the dots of a version
when it built the header's pattern (incomplete sanitization). The version now goes through the same full escape as the
package name, written once in that file; the case and both notices mutants measured as before.

**Fix round 2.** The branch that gives a refused classic script file's listed imports the cap's word runs only when the file
itself is refused, which no case reached. A new load case does: Chart.js's text alone fills the cap, so the cut is set
before the classic file is reached, and its three.js import reads `skipped` `over-budget`. The cut comes from a listed text,
because a file over the asset budget is cut at plan time and never reaches admission (mutant FR2).

### Open item for a later wave

A literal dynamic `import()` of a **bare** name that the page's map resolves through a prefix (`import('three/addons/…')`)
is not written in. As before this wave, a bare dynamic import is left to the page's own map at run time, and that map still
holds the CDN prefix, so the frame's policy refuses it. Pages import an addon statically, or by its address, to get the
console's copy.

The shipped D3 file holds d3-array's adapted quickselect, whose upstream comment names another holder under the ISC
licence. The minifier drops that comment and d3-array's own licence file does not carry it, so the notices do not either
(ticketed by the coordinator in fix round 2; the notices file is unchanged in this round).

## Deviations found

- **D-9382**, defined in the plan's "Deviations found": LIB.4's config rows landed alone first, and the listed chunks are
  named by their modules (departure 18).
- **D-9383**, defined in the plan's "Deviations found": Chart.js ships at 4.6.1, because 4.6.2's provenance record is not
  served and the install's signature check refuses it (departure 19).
