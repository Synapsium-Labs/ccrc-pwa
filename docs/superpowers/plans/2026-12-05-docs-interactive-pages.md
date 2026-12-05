# Interactive HTML pages in the Docs reader: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An HTML page in the Docs reader can use four listed libraries (three.js, Chart.js, D3, Mermaid), shipped with
the console and never fetched from outside, and it can remember what the reader did in it, kept by the console against
that one page and shared between devices. The page still runs in today's walls frame, and the words the console and
the specs show about what a scripted page can send out become true.

**Architecture:** Five waves, seven pull requests (§ "Waves, order and boxes").
- **LIB, the libraries,** in two parts. LIB-1 ships the list, its pinned digests, the lazy chunks, the planner's
  substitution, the three.js policy builder, the notices file and the service worker's rules. LIB-2 adds the two new
  terms to the frame's character cap and measures render time at the worst case against the budget this plan states.
- **M1, the store:** the L0 vocabulary `shared/pageMemory.ts`, one migration with two tables, the one writer
  `server/src/coord/pageMemoryStore.ts`, the decider `pageMemoryPolicy.ts` and eight doors in `pageMemoryRoutes.ts`.
  It ships dark: nothing calls it.
- **TW, true words:** the specs and the console say what the design measured, that a running page can open a peer
  connection to a host it names. It changes no mechanism.
- **M2, the crossing,** in two parts. M2a builds the wire decider, the port worker, the port owner and the frame's
  helper with its `localStorage` face, mounted only by tests. M2b wires them into the walls view: the page key and its
  checks, the seed, the outside-host rule, the bar under the page, the Settings card and the focus check.
- **AP, the authors' page and acceptance:** `docs/conventions/interactive-pages.md` and the lab rows IP-L1 to IP-L5.

**Tech Stack:** TypeScript; React 19; Vite and vite-plugin-pwa (workbox); Fastify; `node:sqlite` `coord.db`; vitest,
and the browser leg under `pwa/browser/*.browser.test.ts`.

**Spec:** `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md`, approved by the operator on 2026-12-05.
Read it whole first. Its three answers (Q1 memory goes ahead with the way out stated, Q2 a tap stays on every open, Q3
three.js pages may load models) and the coordinator's four decisions under Agreed are not reopened. It is the one home
of each fact this plan builds:
- the libraries, their addresses, bytes, budget and cache: §3;
- the helper's calls, values, limits and refusal words: §4;
- the page key, the default ref, the anchor and the outside-host rule: §5;
- the tables, doors, batch answer and controls: §6;
- the crossing and the departures: §7;
- the threats: §8; the authors' page: §9; the waves, proofs, lab rows and the ten "For the plan" items: §10.

A design sentence that leaves a builder two readings is settled here, each marked **(plan's call)**. Every other
decision is the design's.

## Global Constraints

- **Rings and contexts** (architecture spec 2026-08-10, "Deciding a file's ring and context"; read a file's ring from
  its imports, not its path). Every new server file is under `server/src/coord/`, so context C5 by the `coord/**` row;
  every new PWA file under `pwa/src/docs/` is C9 by the `docs/**` row; the Settings card is under
  `pwa/src/screens/settings/`, C9 by its file row if the map lists Docs cards there, else the context that row names
  (read the map's block between `ring-context-map:start` and `ring-context-map:end`; add a file row only if
  `server/test/rings/totality.test.ts` asks for one).

  | Ring | New file | Wave |
  |---|---|---|
  | L0 | `shared/pageMemory.ts`: limits, refusal words, wire types, view and scope spellings; imports nothing | M1 |
  | L1 | `server/src/coord/pageMemoryPolicy.ts`: key and value grammar, the batch verdict, the place check; no I/O, no clock | M1 |
  | L3 | `server/src/coord/pageMemoryStore.ts`: the one writer of both tables; functions over `DatabaseSync` by argument | M1 |
  | L4 | `server/src/coord/pageMemoryRoutes.ts`: the eight doors; registered from `server/src/server.ts#buildServer` | M1 |
  | L1 | `pwa/src/docs/mockup/libraries.ts`: the list as a table (library, version, file, kind, import-map name, bytes, SHA-256) and the address matcher | LIB-1 |
  | L3 | `pwa/src/docs/mockup/libraryAssets.ts`: one literal `import('…?raw')` per listed file, as `pwa/src/docs/reader/assets.ts` does; declares L3 in its header | LIB-1 |
  | L1 | `pwa/src/docs/mockup/memoryWire.ts`: grammar, size and shape checks, `too-fast`, the drop count, coalescing, the body-limit cut, answer sorting, verdicts back to each `n` | M2a |
  | L4 | `pwa/src/docs/mockup/memoryPortWorker.ts`: the worker entry; declares L4 in its header (design §10 item 2) | M2a |
  | L4 | `pwa/src/docs/mockup/memoryPort.ts`: the channel, the worker's life, the 500 ms timer, one batch in flight, the retry, batch ids | M2a |
  | L1 | `pwa/src/docs/mockup/memoryHelper.ts`: the frame's helper and `localStorage` face as script text, built as `pwa/src/docs/mockup/shim.ts` is (design §10 item 10) | M2a |
  | L1 | `pwa/src/docs/mockup/memoryPlace.ts`: the page key and whether an opening gets memory, from the route and the reads (design §5) | M2b |
  | L1 | `pwa/src/docs/mockup/memoryWords.ts`: every sentence of the crossing and the card | M2b |
  | L4 | `pwa/src/screens/settings/PagesThatRememberSection.tsx`: the Settings card | M2b |

- **The fleet box gains nothing.** No ccd verb, no grant, no fleet-side file. The only fleet read is the folder list
  (`docs-folder --list`) the folder doors already make, through `server/src/docs/ports.ts#DocsFolderReader`.
- **No window `message` listener in `pwa/src`, ever.** The memory port is a transferred `MessagePort`. `MOCKUP_CSP`
  (`pwa/src/docs/mockup/policy.ts#MOCKUP_CSP`) stays byte-identical; the three.js widening is a builder of its own.
- **Run scripts is never remembered** (base spec §5.6.5, M5.14; the operator's Q2). No wave stores the choice.
- **Every limit is defined once,** in `shared/pageMemory.ts`, and derived where the design derives it (§4.2): the
  message limit from the value, key and envelope limits; the rate ceiling from the key limit. No second literal anywhere.
- **Refusals** answer through `server/src/refuse.ts#refuseRoute`, with their words declared once in `shared/refusal.ts`
  (`PAGE_MEMORY_REFUSALS`, statuses beside them) and the per-key words in `shared/pageMemory.ts#PAGE_MEMORY_WHY`.
- **Growth.** `server/src/server.ts`, `server/src/coord/schema.ts` and `pwa/src/lib/api.ts` carry a ceiling of 40 net
  code lines per change (`growth-check`). A wave that would pass it asks the coordinator for a deviation number before
  it does.
- **Tests.** Each guard ships with a test measured red with the guard mutated (§ "Mutation rows"), using
  `../ccrc-coordinator/references/mutation-run.py`. Every test and typecheck runs through `ccrc test -- <command>`, one
  file at a time, in the foreground, timeout at least 600000 ms. Fixture HOMEs only.
- **Public repository.** Fixtures use `project-a`, `lane-a` and pages written for this repository. Scan every changed
  file for private names before each commit and before the push. Push once per round (D-8397).
- **Notes, not ledgers.** A wave's findings go in a new note under `docs/superpowers/programs/native-docs-reader/`; no
  wave edits an existing plan or the programme ledger (the coordinator folds notes in).
- **Promise.** The design's delta is none. M2b ships the first visible memory and LIB-1 the first visible libraries;
  each writes a Promise line in its PR if the review judge asks.

## What no build worker does

- Operate the legacy Docs service: never start, stop, repoint or retire the standalone docserver, its forward or its
  proxy.
- Install a browser or its driver. No `npx playwright install` in any form (it prunes the shared browser cache). The
  browser leg runs on the browser already in the shared cache, or is left to CI.
- Put another project's page, file or name in a fixture. Fixture pages are written for this repository in the shapes
  the design measured (design §1.3).
- Run `ccd` against the live home, or any SAFETY verb.

## Review Focus

The five inputs most likely to bite a person, each with its test in the owning task.

| Input | Expected | Owning test |
|---|---|---|
| A page written for the web that calls `localStorage.setItem` on every keystroke, and `localStorage.clear()` then 1 000 `setItem`s | Never throws for rate; no `too-fast`; every key lands | M2a.3, `pwa/browser/docs-memory-port.browser.test.ts` "keystroke writer" and "re-key" |
| A clear on the phone while the desktop tab still holds an older seed and saves | The desktop's save answers `cleared-elsewhere`, its bar offers Reload; the clear is never undone | M1.3, `server/test/page-memory-batch.test.ts` "stale epoch"; M2b.4 "clear elsewhere" |
| `?ref=main` (the default branch's own name), a branch named `default`, and a branch deleted and made again from a commit without the anchor | None reads or writes the default view's memory; the re-made branch gets no seed and the bar's sentence with Clear | M2b.1, `pwa/test/docs-memory-place.test.ts` |
| A save made while offline or after the sign-in expired | Its promise waits; the bar says "not saved yet" with the reason; on leaving, "Changes on this page were not saved."; never "refused" then "landed" | M2a.4, `pwa/test/docs-memory-port.test.ts` "retry" |
| Load external confirmed on a page that already holds its seed | The frame reloads with no seed and no port before the host loads; the bar says §5.4's sentence | M2b.3, `pwa/test/mockup-view.test.tsx` "outside host after seed" |

---

## Waves, order and boxes

```mermaid
flowchart LR
  LIB1["LIB-1 libraries<br/>console"] --> LIB2["LIB-2 cap terms<br/>and render budget"]
  M1["M1 store and doors<br/>server, dark"] --> LIB2
  TW["TW true words<br/>specs and console"] --> M2a
  LIB2 --> M2a["M2a the crossing<br/>test-mounted"]
  M1 --> M2a
  M2a --> M2b["M2b wired<br/>view, bar, card"]
  M2b --> AP["AP authors' page<br/>and lab rows"]
  LIB1 --> AP
```
*Figure 1. The order. LIB-1, M1 and TW start side by side. LIB-2 needs M1's limits (the seed's term) and LIB-1's
table (the listed files' term). M2a starts after LIB-2 and M1 (review 5's C3: LIB adds the seed's term to the frame's
size limit, which the seed M2 writes must fit) and after TW (the true sentence M2b extends). AP closes both levels.*

| Wave | Tasks | Claims (create or modify) | Starts after | Box |
|---|---|---|---|---|
| LIB-1 | LIB.0-LIB.6 | `pwa/package.json`, `pwa/package-lock.json` (three 0.185.1, chart.js 4.6.2, d3 7.9.2, exact); new `pwa/src/docs/mockup/libraries.ts`, `libraryAssets.ts`; `pwa/src/docs/mockup/plan.ts`, `load.ts`, `census.ts`, `policy.ts`, `shim.ts`; `pwa/src/docs/MockupView.tsx`, `pwa/src/docs/docsText.ts`; `pwa/vite.config.ts`; new `pwa/public/third-party-notices.txt`; `pwa/test/docs-scans.test.ts` (`LIBRARY_HOMES`); new tests below; the note | nothing | Server box only (the console ships from it) |
| LIB-2 | LIB.7-LIB.8 | `pwa/src/docs/mockup/policy.ts` (`MOCKUP_MAX_SRCDOC_CHARS`), `pwa/test/mockup-policy.test.ts`; new `pwa/browser/docs-mockup-worst-case.browser.test.ts`; a note | LIB-1 and M1 merged | Server box only |
| M1 | M1.1-M1.6 | new `shared/pageMemory.ts`, `server/src/coord/pageMemory{Policy,Store,Routes}.ts`; `server/src/coord/schema.ts`; `server/src/server.ts`; `shared/refusal.ts`; `CLAUDE.md` (the box-token bullet); the census, gate, mask, ring and migration tests named in M1.6 | nothing | Server box only; nothing calls it |
| TW | TW.1-TW.2 | `pwa/src/docs/docsText.ts`, `pwa/src/docs/MockupView.tsx`; specs `2026-10-01-native-docs-reader-design.md`, `2026-10-12-rich-docs-reader-and-shared-renderer-design.md`; `pwa/test/mockup-view.test.tsx`, `pwa/test/mockup-words.test.ts` | nothing; lands before M2a starts | Server box only (console words) |
| M2a | M2a.1-M2a.5 | new `pwa/src/docs/mockup/memory{Wire,PortWorker,Port,Helper}.ts`; `pwa/src/docs/MockupFrame.tsx` (an optional `memory` prop, unused by the view); `pwa/src/docs/mockup/load.ts` (`buildMockupSrcdoc` writes the helper and seed when given); `pwa/src/lib/api.ts` (the write and read calls); `pwa/test/docs-scans.test.ts`; new tests; the §7.1 comment edits | LIB-2, M1, TW merged | Server box only |
| M2b | M2b.1-M2b.6 | new `pwa/src/docs/mockup/memoryPlace.ts`, `memoryWords.ts`, `pwa/src/screens/settings/PagesThatRememberSection.tsx`; `pwa/src/docs/MockupView.tsx`, `pwa/src/screens/settings/IntegrationsSection.tsx`, `pwa/src/lib/api.ts`; the §7.1 spec amendments; new tests, `server/test/docs-page-memory-anchor.test.ts` among them | M2a merged | Server box only |
| AP | AP.1-AP.2 | new `docs/conventions/interactive-pages.md`; a note recording the lab rows | M2b and LIB-1 merged | None: a document and the operator's lab |

**Where the cuts are, and why.**
- **LIB is cut into LIB-1 and LIB-2 (plan's call), for a dependency, not for size.** The cap's seed term derives from
  the page limits, which M1 defines in `shared/pageMemory.ts`. A worker absorbs `origin/main` only on clause 16's
  triggers, so LIB-1's branch cannot pick M1's file up; LIB-2 is dispatched on a fresh branch once both have landed.
  LIB-1 alone lands green: listed library text then counts against today's unchanged cap.
- **M2 is cut into M2a and M2b (the brief's candidate; ruled here).** M2 touches about fifteen files and carries more
  than forty proofs; one worker would hold the port protocol, the identity rules, the view and the card at once. The cut
  follows the design's own seam, the crossing against its use. M2a lands green and invisible: `MockupFrame` takes an
  optional `memory` prop that only tests pass. M2b is the one PR that makes memory visible, so the bar, the card and the
  dark sentence arrive together.
- TW, M1 and AP are one PR each.

**Boxes.** Every wave runs on the server box, which serves both the server and the console. Nothing found in the reads
for this plan is on the fleet box: the folder twins' list read goes through the agent's existing `docs-folder --list`,
a read that exists today. No box order is needed and an older fleet box is unaffected.

---

## Wave LIB-1 — the libraries

### Task LIB.0: The design's task note (review 5's C4)

**Files:** Create `docs/superpowers/programs/native-docs-reader/w99-interactive-pages-design.md`, with the text the
coordinator supplies at LIB-1's dispatch. Nothing else in this task.

- [ ] **Step 1:** Write the note as supplied. Commit `docs(programs): the interactive pages design's task note (LIB.0)`.

### Task LIB.1: The list and its digests

**Files:**
- Modify: `pwa/package.json`, `pwa/package-lock.json`: `three` `0.185.1`, `chart.js` `4.6.2`, `d3` `7.9.2`, exact
  (no range). Mermaid's bytes come from `@synapsium-labs/pinax-lib`, already pinned at `1.2.0` by
  `pwa/test/reader-pin.test.ts`.
- Create: `pwa/src/docs/mockup/libraries.ts`, `pwa/src/docs/mockup/libraryAssets.ts`
- Test: `pwa/test/mockup-libraries.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ListedLibrary = 'three' | 'chart.js' | 'd3' | 'mermaid';
  export interface ListedFile {
    readonly library: ListedLibrary; readonly version: string;
    readonly file: string;              // package-relative, e.g. 'build/three.module.min.js'
    readonly spellings: readonly string[]; // the CDN file paths it answers: '.js' and '.min.js'
    readonly kind: 'classic' | 'module';
    readonly mapName: string | null;    // the import-map name the frame gives a module: 'three', 'three/addons/controls/OrbitControls.js', …
    readonly bytes: number; readonly sha256: string;  // hex; Mermaid's names reader-pin's value, never restates it
  }
  export const LISTED_FILES: readonly ListedFile[];
  export function listedFileOf(url: string): ListedFile | null;  // exact jsDelivr or unpkg address at the listed version
  ```
  `libraryAssets.ts`: `loadListedFile(f: ListedFile): Promise<string>`, one literal `import('…?raw')` per file.
- Consumes: `pwa/test/reader-pin.test.ts`'s Mermaid digests (by name).

The listed files are design §1.3's table: three.js `build/three.core.min.js`, `three.module.min.js`,
`three.webgpu.min.js`, `three.tsl.min.js`, and the addons `controls/OrbitControls.js`, `loaders/GLTFLoader.js`,
`utils/BufferGeometryUtils.js`, `utils/SkeletonUtils.js`; Chart.js `dist/chart.umd.min.js`; D3 `dist/d3.min.js`;
Mermaid `mermaid.mjs`. **(plan's call)** A `.js` spelling of a three.js build file is served by its `.min.js` file; an
addon has one spelling (`examples/jsm/…js`), as the package ships no minified addon.

- [ ] **Step 1: Write the failing tests** in `pwa/test/mockup-libraries.test.ts`:
  - "digests": for each three.js, Chart.js and D3 row, SHA-256 of the installed file under `pwa/node_modules` equals
    `sha256`, and its size equals `bytes`; Mermaid's row's digest is the one `reader-pin.test.ts` pins for
    `mermaid/mermaid.mjs`.
  - "addresses": `listedFileOf` answers the row for `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js`,
    its `.min.js`, the unpkg spelling, and `https://cdn.jsdelivr.net/npm/chart.js@4.6.2/dist/chart.umd.min.js`; it
    answers `null` for `three@0.187.0`, `three@0.185.1/build/three.cjs`, `http://cdn.jsdelivr.net/…`, a query or fragment
    appended, and `cdn.jsdelivr.net.example.org`.
  - "classic texts": Chart.js's and D3's text holds no `</script` and no `<!--`, case-insensitive (they are written
    inline, design §3.3).
  - "relative imports": every relative import inside a module row's text names a `mapName` the table holds (so LIB.2's
    rewrite is total).
- [ ] **Step 2: Run** it. Expected: FAIL (no module).
- [ ] **Step 3: Implement** the table and the matcher.
- [ ] **Step 4: Run** it, `pwa/test/reader-pin.test.ts`, and pwa's `tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the listed libraries and their pinned digests (LIB.1)`.

### Task LIB.2: The planner substitutes a listed address

**Files:**
- Modify: `pwa/src/docs/mockup/plan.ts` (`planMockupAssets`), `pwa/src/docs/mockup/load.ts` (`buildMockupSrcdoc`),
  `pwa/src/docs/mockup/census.ts` (`censusOf`), `pwa/src/docs/docsText.ts` (`MOCKUP_VERDICT_SENTENCE`)
- Test: `pwa/test/mockup-plan.test.ts`, `pwa/test/mockup-load.test.ts`, `pwa/test/mockup-census.test.ts`,
  `pwa/browser/docs-mockup-libraries.browser.test.ts` (new)

**Interfaces:**
- Consumes: `listedFileOf`, `loadListedFile`, `LISTED_FILES`.
- Produces: a new asset verdict `listed` (written in, counted apart from the 64-asset, 5 MiB budget) and `listed-failed`
  (digest mismatch or load failure: not written in).

Rules (design §3.2, §3.3): a reference in `<script src>`, an import map entry or an `import` that `listedFileOf`
recognises is replaced by the shipped bytes; a classic script as inline text; a module as a `data:` module named by the
frame's import map at its `mapName`; each module's own relative imports rewritten to `mapName`s; the `integrity` it
replaced removed. The text is checked against `sha256` before it is written; a mismatch is `listed-failed`. Only the
files the page names are loaded.

Census words, added to `MOCKUP_VERDICT_SENTENCE`:
- `listed`: "shipped with the console as {library} {version}"
- `listed-failed`: "{library} could not be loaded"
- Offline, the chunk not yet cached: "This page needs {library}, which this device has not loaded yet. Open it once while online."
- An unlisted version of a listed name, after the external sentence: "the console ships {library} {version}"

- [ ] **Step 1: Write the failing tests.**
  - `mockup-plan.test.ts` "listed address": a page naming each listed address plans it `listed`, offers no Load
    external for it, and leaves the asset budget's counts unchanged.
  - "near miss": `three@0.187.0` plans `external` with the "ships three 0.185.1" line; a sibling file keeps today's
    in-walls loader.
  - `mockup-load.test.ts` "wrong digest": a loader stub returning text whose digest differs answers `listed-failed`
    and writes nothing; "integrity removed": the built page holds no `integrity` on a substituted reference;
    "relative imports": `three.module.min.js`'s `./three.core.min.js` resolves through the frame's import map.
  - `mockup-census.test.ts` "listed words": each sentence above, verbatim.
  - `docs-mockup-libraries.browser.test.ts` "each listed address renders": a fixture page per library (a three.js scene
    built in code, a Chart.js bar chart, a D3 SVG axis, a Mermaid flowchart) runs with Run scripts and no Load external,
    and draws (canvas pixels non-blank; SVG has its nodes).
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** them and `pwa/test/mockup-policy.test.ts`, `pwa/test/mockup-view.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): a listed library address is written in from the console's own bytes (LIB.2)`.

### Task LIB.3: The three.js policy builder (Q3)

**Files:**
- Modify: `pwa/src/docs/mockup/policy.ts` (a new builder beside `mockupCsp`), `pwa/src/docs/MockupView.tsx`
  (choose the builder when the planner wrote three.js in), `pwa/src/docs/mockup/policy.ts`'s and
  `pwa/src/docs/mockup/shim.ts`'s header comments that say `connect-src` falls back to `'none'` (design §10 item 6)
- Test: `pwa/test/mockup-policy.test.ts`, `pwa/browser/docs-mockup-libraries.browser.test.ts`

**Interfaces:** Produces `mockupCspWithThree(extra: readonly HttpsOrigin[]): string`: `mockupCsp(extra)` with
`connect-src data: blob:` appended, exactly. **(plan's call)** The directive is appended at the end, after
`form-action 'none'`, so the two policies differ by one `; connect-src data: blob:` suffix.

The corrected comments say: `MOCKUP_CSP` has no `connect-src`, so it falls back to `default-src 'none'`; a frame whose
page loads three.js runs under `mockupCspWithThree`, whose `connect-src data: blob:` lets `fetch` read bytes the page
already holds; neither governs a peer connection (design §1.3, T18).

- [ ] **Step 1: Write the failing tests.**
  - `mockup-policy.test.ts` "one directive": `mockupCspWithThree(x)` equals `mockupCsp(x) + "; connect-src data: blob:"`
    for `x` empty and for two origins; `MOCKUP_CSP` equals its literal of `main` byte for byte.
  - "chosen by the plan": the view's builder is `mockupCspWithThree` only when a `listed` three.js row is in the plan.
  - Browser "embedded model": a three.js page loading a `.glb` fixture with embedded buffers through `GLTFLoader` loads
    it; the same page with three.js's address changed to an unlisted version (so no widening) does not.
  - Browser "still refused": under `mockupCspWithThree`, `fetch` to a loopback origin, `sendBeacon` and `new WebSocket`
    reach nothing (the harness's listener counts 0).
  - Browser "the frame's policy": a three.js page's frame carries `mockupCspWithThree` in both its `csp` attribute and
    its meta; a Chart.js page's carries `mockupCsp`, byte-identical to today's (design §10, LIB's last proof).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): three.js pages read embedded models, by their own policy builder (LIB.3)`.

### Task LIB.4: Lazy chunks, no first-paint cost, and the service worker

**Files:**
- Modify: `pwa/vite.config.ts`: each listed file's chunk joins `globIgnores` beside `'**/mermaid.frame-*.js'`, and one
  `runtimeCaching` rule answers them cache first under their hashed names (design §3.3 "Offline")
- Modify: `pwa/test/docs-scans.test.ts`: `LIBRARY_HOMES` gains the Mermaid module asset (`/assets/mermaid/mermaid.mjs?raw`)
  in `src/docs/mockup/libraryAssets.ts` only, before the general `?raw` rule; a planted control puts the same import in
  `src/docs/MockupView.tsx` and expects one `library:/assets` hit
- Test: new `pwa/test/mockup-libraries-built.test.ts` (reads the built `dist/`, as `pwa/test/reader-built.test.ts` does)

- [ ] **Step 1: Write the failing tests.**
  - "no entry reaches a library": no entry chunk of the build's manifest reaches a library chunk through static imports.
  - "not precached": `sw.js`'s `precacheAndRoute` list holds no library chunk; the highlight and parse worker chunks
    are still precached (the existing `pwa/test/markdown-worker-built.test.ts` stays green).
  - "cache first": `sw.js` holds one `CacheFirst` route whose pattern matches every library chunk name and no other
    asset.
- [ ] **Step 2-4:** Run red, implement, run green with `pwa/test/reader-built.test.ts`, `pwa/test/fonts-built.test.ts`.
- [ ] **Step 5: Commit** `build(pwa): listed libraries are lazy chunks, cached on first use, never precached (LIB.4)`.

### Task LIB.5: The notices file

**Files:** Create `pwa/public/third-party-notices.txt`: each listed library's name, version, copyright line and full
licence text (three.js MIT, Chart.js MIT, D3 ISC, Mermaid MIT), read from the installed packages' licence files.
Test: in `pwa/test/mockup-libraries.test.ts`, "notices": the file names every `ListedLibrary` at its version, and each
licence text equals the installed package's licence file.

- [ ] **Steps:** red, write, green. **Commit** `docs(pwa): third-party notices for the listed libraries (LIB.5)`.

### Task LIB.6: Hand-off

- [ ] Run the pwa suite files above, `pwa/test/docs-scans.test.ts`, pwa's typecheck and `npm run build`. Write the
  wave's note `docs/superpowers/programs/native-docs-reader/lib1-libraries.md` (sizes measured, chunk names). Push once.

## Wave LIB-2 — the cap's two terms and the render budget

### Task LIB.7: The two terms

**Files:** Modify `pwa/src/docs/mockup/policy.ts` (`MOCKUP_MAX_SRCDOC_CHARS`), test `pwa/test/mockup-policy.test.ts`.

**Interfaces:** Consumes `LISTED_FILES` (LIB.1), from which this task derives `LISTED_FILES_CHARS` in `policy.ts`,
and, from M1's `shared/pageMemory.ts`,
`PAGE_MEMORY_MAX_PAGE_BYTES`, `PAGE_MEMORY_MAX_KEYS`, and the seed's per-entry overhead `PAGE_MEMORY_SEED_ENTRY_CHARS`
(M2a writes the seed; this term is its bound).

The derivation gains two terms and no literal:
- the listed files: for a module, `` `data:text/javascript;base64,`.length + 4 * ceil(bytes / 3) `` plus its import map
  entry; for a classic script, its text and its `<script>` tags; summed over `LISTED_FILES`;
- the seed: `6 * PAGE_MEMORY_MAX_PAGE_BYTES + PAGE_MEMORY_MAX_KEYS * PAGE_MEMORY_SEED_ENTRY_CHARS` plus the helper's
  script text (`scriptJson`'s escapes grow a byte to at most six characters, design §3.3).

**(plan's call)** The two terms are written into the derivation only if LIB.8 measures the worst case within budget.
If it does not, the derivation stays as on `main`, and listed text and the seed count against the unchanged cap; the
`overPageCap` sentence already answers such a page, with Open as artifact where the box has it.

- [ ] **Step 1: Write the failing test** "cap terms": `MOCKUP_MAX_SRCDOC_CHARS` equals today's derivation plus the two
  terms, each recomputed in the test from the table and the limits; the existing D-8662 edge cases still hold at the
  new cap.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): the frame's cap carries the listed libraries and a full seed (LIB.7)`.

### Task LIB.8: The render budget (design §10 item 5)

**The budget, stated before anything is measured.** The base is the rich-docs lab's E4: srcdocs up to 11.2 M characters
rendered in 0.18 to 1.35 s on desktop Chromium (base spec E4). At E4's worst rate, 1.35 s for 11.2 M characters, the
worst-case page of about 17.5 M characters comes to about 2.1 s. **The budget is 2.0 s (plan's call):** the median of
five opens of the worst-case page, from setting `srcdoc` to the frame's `load` event, in the desktop Chromium full build
the browser leg uses, with no other suite running. On the phone (IP-L4) the budget is 4.0 s (plan's call); over it, AP
files a follow-up that takes the two terms out again.

The worst-case page: a 2 MiB page; 64 sibling assets totalling 5 MiB; every listed file (all eight three.js files,
Chart.js, D3, Mermaid); a seed of 1 000 keys whose keys and values total 256 KiB, each value a string of characters
`scriptJson` writes as six.

**Files:** Create `pwa/browser/docs-mockup-worst-case.browser.test.ts`, skipped unless `CCRC_MEASURE_RENDER=1`, so CI
never times it; the note `docs/superpowers/programs/native-docs-reader/lib2-render-budget.md` records the five times,
the median, the box's load, and the verdict.

- [ ] **Step 1:** Write the measuring case "worst case within budget": builds the page, asserts its srcdoc length is at
  most the new cap, opens it five times, and asserts the median is at most 2 000 ms.
- [ ] **Step 2:** Run it with `CCRC_MEASURE_RENDER=1` through `ccrc test --`. Record the result in the note.
- [ ] **Step 3:** Over budget: revert LIB.7's terms (one commit) and say so in the note and the wave-done. Within: keep.
- [ ] **Step 4: Commit** `test(docs): the worst-case page's render time against its budget (LIB.8)`. Push once.

---

## Wave M1 — the store and its doors

### Task M1.1: The vocabulary

**Files:** Create `shared/pageMemory.ts`. Test: `server/test/page-memory-vocab.test.ts`.

**Interfaces (Produces):**
```ts
export const PAGE_MEMORY_MAX_KEY_CODE_POINTS = 200;
export const PAGE_MEMORY_MAX_DEPTH = 32;
export const PAGE_MEMORY_MAX_VALUE_BYTES = 65_536;
export const PAGE_MEMORY_ENVELOPE_UNITS = 512;
export const PAGE_MEMORY_MAX_MESSAGE_UNITS = PAGE_MEMORY_MAX_VALUE_BYTES + 2 * PAGE_MEMORY_MAX_KEY_CODE_POINTS + PAGE_MEMORY_ENVELOPE_UNITS; // 66 448
export const PAGE_MEMORY_MAX_BODY_BYTES = 1_048_576;
export const PAGE_MEMORY_MAX_PAGE_BYTES = 262_144;
export const PAGE_MEMORY_MAX_KEYS = 1_000;
export const PAGE_MEMORY_MAX_PROJECT_BYTES = 4 * 1_048_576;
export const PAGE_MEMORY_MAX_BOX_BYTES = 64 * 1_048_576;
export const PAGE_MEMORY_FLUSH_MS = 500;
export const PAGE_MEMORY_RATE_WINDOW_MS = 500;
export const PAGE_MEMORY_RATE_MAX = 2 * (2 * PAGE_MEMORY_MAX_KEYS);   // 4 000
export const PAGE_MEMORY_RECENT_BATCHES = 8;
export const PAGE_MEMORY_DROP_LIMIT = 16;
export const PAGE_MEMORY_RETRY_FIRST_MS = 1_000;
export const PAGE_MEMORY_RETRY_CEILING_MS = 30_000;
export const PAGE_MEMORY_BATCH_ID_RE = /^[0-9a-f]{32}$/;
// The seed M2a writes: {nonce, epoch, revision, values: [key, value, rev][]}. One entry's characters around its key and
// value: the JSON of ["",,<Number.MAX_SAFE_INTEGER>] and its comma, all ASCII that scriptJson leaves as written.
export const PAGE_MEMORY_SEED_ENTRY_CHARS: number;   // derived, never a literal
export const PAGE_MEMORY_WHY = ['value-too-large','page-full','project-full','box-full','too-fast','looks-secret',
  'changed-elsewhere','cleared-elsewhere','not-kept-here','no-memory-here','not-accepted'] as const;
export type PageMemoryWhy = typeof PAGE_MEMORY_WHY[number];
export const DEFAULT_VIEW = ':default'; export const FOLDER_VIEW = '-';
export function branchView(branch: string): string;            // 'refs/heads/' + branch
export function folderScope(label: string, digest16: string): string;  // 'folder:<label>@<digest16>'
export function isPageMemoryWord(tok: string): boolean;        // for the kebab census
// Wire: PageMemoryRead, PageMemoryBatch {id, epoch, place, changes: {key, value?: string, seenRev}[]},
// PageMemoryPlace = {kind:'default', servedRef, servedVia} | {kind:'branch', servedAt?} | {kind:'folder'},
// PageMemoryAnswer {ok, revision, prev, results: {key, ok: true, rev} | {key, ok: false, why}}[], PageMemoryListRow, PageMemoryClear.
```
The key rule (1 to 200 code points, no control character, no lone surrogate) and the value rule (JSON types, finite
numbers, plain objects, depth 32) are functions here too, `admitPageMemoryKey` and `admitPageMemoryValue`, so the
frame's helper, the worker, the console and the server share one definition.

- [ ] **Step 1: Write the failing tests** "limits at, below and above each bound": a key of 200 code points admitted, 201
  refused; a key of 200 astral code points (400 UTF-16 units, 800 bytes) admitted; a key holding a lone surrogate
  (`'\uD800'`) refused, and one of lone surrogates only refused; a control character refused; a value of exactly 65 536
  bytes of JSON admitted and 65 537 refused; depth 32 admitted, 33 refused; `NaN`, `Infinity`, a `Date`, a class instance
  refused; `PAGE_MEMORY_MAX_MESSAGE_UNITS` equals 66 448 and `PAGE_MEMORY_RATE_MAX` equals 4 000, recomputed.
- [ ] **Steps 2-5:** red, implement, green (and `shared` imports nothing: the ring pins), commit
  `feat(shared): page memory's vocabulary and every limit, once (M1.1)`.

### Task M1.2: The migration and the one writer

**Files:** Modify `server/src/coord/schema.ts` (the next free slot, measured at build time: `main` holds 159 entries on
2026-12-05, so the slot is 160 unless another lands first; its banner line; both tables and an index on `scope`, as
design §6.1). Create `server/src/coord/pageMemoryStore.ts`. Tests: `server/test/coord-db.test.ts`,
`server/test/page-memory-store.test.ts`, new `server/test/single-definition/page-memory.test.ts`,
`server/test/single-definition/core-vocab.test.ts` (`HANDLE_HOLDERS`).

**Interfaces:** Produces `readPage(db, key)`, `readRevision(db, key)`, `applyBatch(db, key, batch, verdict, savedBy, now)`,
`listPages(db, {dark})`, `clearPages(db, form)`, each synchronous over `DatabaseSync` by argument. The list answers each
row an opaque `handle` (design §10 item 8): **(plan's call)** the page row's SQLite `rowid` as a decimal string, which
names no path or digest and survives a clear, since a clear keeps the row.

- [ ] **Step 1: Write the failing tests.**
  - `coord-db.test.ts`: `COORD_SCHEMA_VERSION` and `MIGRATIONS.length` both one more, with the comment line naming the
    new entry; the banner case holds; a new case in the migration's own `describe`, "an older build opens the newer
    file": set `user_version` to `COORD_SCHEMA_VERSION + 3`, reopen, the database reads as-is and the older tables answer.
  - `page-memory-store.test.ts` "backup carries the tables": a snapshot of `coord.db` taken as the update's backup takes
    it holds both tables' rows.
  - `single-definition/page-memory.test.ts`, modelled on `single-definition/doc-comments.test.ts`: the only file under
    `server/src` that writes `docs_page_memory` or `docs_page_memory_pages` is `pageMemoryStore.ts` (`schema.ts`
    exempt).
  - `core-vocab.test.ts`: `HANDLE_HOLDERS` gains `'pageMemoryStore.ts'` with its comment line.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(coord): page memory's tables and their one writer (M1.2)`.

### Task M1.3: The batch verdict

**Files:** Create `server/src/coord/pageMemoryPolicy.ts`. Test: `server/test/page-memory-batch.test.ts`.

**Interfaces:** Produces `verdictOfBatch(page: PageRow | null, stored: ReadonlyMap<string, {rev, bytes}>, batch:
PageMemoryBatch, room: {project, box}, looksSecret: (json: string) => boolean): BatchVerdict` (design §6.3's seven
steps, in order); `placeVerdict(page, place): 'ok' | 'no-memory-here'` (§5.3's server half); `batchIdOk(id)`.

- [ ] **Step 1: Write the failing tests**, one per row of design §6.3 and §5.3's "On the wire":
  - "stale epoch": every key `cleared-elsewhere`, nothing applied.
  - "retried batch": an id in `recentBatches` is answered with its stored answer, nothing applied; "retried removal" the
    same for a batch that only removed; "ninth batch": after nine batches the first's retry is answered as a new batch
    (and refused `changed-elsewhere` if a key moved).
  - "place": a default-view write whose `servedRef` is not the row's, or whose `servedVia` is `default:local-main` or
    `default:local-master`, refused `no-memory-here`; a branch write with no `servedAt` on a row with no anchor refused
    `no-memory-here`; `servedAt` recorded only on a row with no anchor and ignored otherwise; `defaultRef` set only on a
    row with none and only from `default:origin-head`, `default:origin-main` or `default:origin-master`.
  - "stale seen rev": a key whose stored rev differs from the batch's refused `changed-elsewhere`, the others applied.
  - "removals first": a batch that removes 10 keys and sets 10 fits a page that is full before it.
  - "room": `looks-secret`, `value-too-large`, `page-full` (256 KiB counting keys; 1 000 keys), `project-full`
    (4 MiB, outside folders counted as one), `box-full` (64 MiB), each against the room left after the keys before it.
  - "record": a batch that lands raises the revision by one and answers `prev`; a batch where nothing lands keeps it.
  - "malformed id": an id not 32 lowercase hex refused by `batchIdOk`.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(coord): a page memory batch's verdict, key by key (M1.3)`.

### Task M1.4: The doors

**Files:** Create `server/src/coord/pageMemoryRoutes.ts`; modify `server/src/server.ts` (register it beside the comment
reader doors; compose `looksSecret` from the masker exactly as `shared/docsTracker.ts#docsSettingsMaskRefusal`'s caller
does, and pass the folder reader); `shared/refusal.ts` (`PAGE_MEMORY_REFUSALS`: `bad-batch` 400; the body limit's 413
`body-too-large`; the folder twins' `auth-off` and `unauthenticated` through the existing words). Test:
`server/test/page-memory-routes.test.ts`.

**Interfaces (Produces),** design §6.2:
- `GET /api/docs-page-memory?project&view&section&path` and `GET /api/docs-page-memory/folder?label&section&path` →
  `{ok, values: {key, value, rev}[], revision, epoch, anchor, defaultRef, room, handle}`.
- `PUT /api/docs-page-memory` and `PUT /api/docs-page-memory/folder`, body `PageMemoryBatch` plus the page's place
  fields, limit `PAGE_MEMORY_MAX_BODY_BYTES` set on the route → `{ok, revision, prev, results}`.
- `GET /api/docs-page-memory/revision` and `GET /api/docs-page-memory/folder/revision` → `{ok, revision, epoch}`.
- `GET /api/docs-page-memory/list` → rows `{handle, project | label, earlierFolder?, view, section, path, keys, bytes,
  savedAt}`, and while dark `{rows (project pages only), folderPages: n}`.
- `POST /api/docs-page-memory/clear`, body exactly one of `{handles: string[]}`, `{project}`, `{all: true}` → `{ok, cleared}`.

The gate is the dark-allowed form the rank door uses: the actor is
`server/src/auth/attributionIdentity.ts#consoleSubject`'s answer, `flag-off` while sign-in is dark, recorded as
`savedBy`. The folder twins refuse `auth-off` while dark, before any read. A folder twin reads the folder list through
`DocsFolderReader.list`, takes the label's registered path, and builds the scope with `folderScope(label,
sha256hex(path).slice(0, 16))`; a label the list does not hold answers every key `no-memory-here`, and a list that
cannot be read answers the read with `{ok: false, why: 'unmeasured'}` **(plan's call: the console shows §5.3's
"could not be checked" sentence for it)**. No answer carries a folder's path or digest.

- [ ] **Step 1: Write the failing tests** in `page-memory-routes.test.ts`, on `app.inject`:
  - "two sections, two keys": an outside folder's `specs/board.html` and `plans/board.html` keep separate values.
  - "no path, no digest": no answer of any door, the list included, holds the folder's path or any 16-hex run of its
    digest.
  - "list carries no key or value": the list holds no stored key or value text; while dark it holds no folder label or
    path and answers `folderPages`.
  - "dark records flag-off": a write while dark stores `savedBy = 'flag-off'`.
  - "folder twins refuse dark": all three twins answer `auth-off` while dark and read nothing (the folder reader stub
    counts 0 calls).
  - "body over the limit": a PUT of 1 048 577 bytes answers 413; "malformed batch" answers 400 `bad-batch`; "body limit
    from shared": both PUT routes set `bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES` (a scan of the file, since Fastify's
    default is the same size).
  - "never another page's values": a read of page A after writes to A and B holds only A's.
  - "clear": `{handles}` clears one page, raises its epoch and empties `anchor`, `defaultRef` and `recentBatches`;
    `{project}` and `{all: true}` clear theirs; the answer counts pages; an unknown handle clears nothing.
  - "earlier folder": a folder page whose label now names another folder is listed with `earlierFolder: true`, and its
    handle clears it.
  - "looks-secret": a value the masker would change is refused `looks-secret`.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(coord): page memory's eight doors (M1.4)`.

### Task M1.5: The censuses and pins

**Files and what each must say** (each found by reading the test, never guessed):
- `server/test/box-token-census.test.ts`: a new `describe` beside the comment reader doors', with a hand-kept
  `PAGE_MEMORY_DOORS` of the eight door names, checked against `registrationsIn(read('server/src/coord/pageMemoryRoutes.ts'))`
  in both directions; no `GATE_PATTERNS` match, `lanesIn(...)` empty, and the paths in no `EXEMPT` row of
  `server/src/auth/gate.ts`, `SESSION_ONLY_ALL` or `ALL_LANES`; a planted control adding `requireMailToken(req, reply);`
  that `lanesIn` sees; and a bullet case that the root instructions file's box-token bullet names exactly these eight
  doors.
- `CLAUDE.md` (root), in the box-token bullet, after the comment reader doors' sentence. The sentence, verbatim:
  "Pages that remember (Docs interactive pages, M1, spec 2026-12-04 §6.2) have eight doors, `GET /api/docs-page-memory`,
  `GET /api/docs-page-memory/folder`, `PUT /api/docs-page-memory`, `PUT /api/docs-page-memory/folder`,
  `GET /api/docs-page-memory/revision`, `GET /api/docs-page-memory/folder/revision`, `GET /api/docs-page-memory/list` and
  `POST /api/docs-page-memory/clear`. They are session-gated by the dark-allowed form the rank door uses and consult no
  box token: while sign-in is dark the five project doors answer and record `flag-off`, and the three folder twins refuse
  `auth-off`. They register from `server/src/coord/pageMemoryRoutes.ts`, whose names the census keeps in a hand-kept
  `PAGE_MEMORY_DOORS`, checked against that file in both directions, and they join neither `SESSION_ONLY` nor the lane
  totals. A page's values never reach a log line, a feed row, a notice or a push."
- `server/test/auth-gate.test.ts`: `...scanRoutes('coord/pageMemoryRoutes.ts')`, the file count and the exact route
  count each moved by what the file adds (eight), with their comment lines; the folder twins in `FLAG_AWARE`; and
  whatever count prose in `server/src/auth/gate.ts` the test reads.
- `server/src/server.ts#MASKED_GET_ROUTES`: the five GET paths, read by `server/test/secret-mask.test.ts`'s case
  "every GET route and websocket is masked by the hook, masked inline, or exempt with a reason".
- `server/test/rings/fastify-l4.data.ts`: `FASTIFY_L4_ALLOWLIST` gains `'server/src/coord/pageMemoryRoutes.ts'` with
  its reason and `since`.
- `server/test/mail-routes.test.ts`: the kebab census admits `isPageMemoryWord` beside `isDocCommentWord`.
- `server/test/refusal-status.test.ts`: `PAGE_MEMORY_REFUSALS`' statuses.
- The ring pins (`server/test/rings/`): `pageMemoryPolicy.ts` measures L1, `pageMemoryStore.ts` L3,
  `pageMemoryRoutes.ts` L4; `server/test/rings/totality.test.ts` finds each file one context (C5).

- [ ] **Steps:** add each entry red-first where the test allows (a planted control for each new set), run each file
  alone, commit `test(coord): page memory's doors in every census (M1.5)`.

### Task M1.6: Hand-off

- [ ] Run every server file named in M1, `server/test/growth-check` if `server.ts` or `schema.ts` grew, the server
  typecheck, and the shared ring pins. Write the note `docs/superpowers/programs/native-docs-reader/m1-store.md` (the
  migration's slot, the door count). Push once.

---

## Wave TW — the words become true

The design measured (§1.3, T18) that a page whose scripts run can open a peer connection to a host it names, and that
the name reaches the network's name lookup; the frame's policy governs neither. TW corrects the sentences that say
otherwise and gives the console one true sentence where a person runs scripts. It changes no mechanism.

**What was read for this list** (design §7.1's places, and the console's words files `pwa/src/docs/docsText.ts`,
`pwa/src/docs/artifact/artifactWords.ts`, `pwa/src/screens/settings/SecuritySection.tsx`, and `SECURITY.md`, on `main`
at 48de1c8dc1):
- The base spec §5.6.4's base-policy bullet says the base policy measured 0/27 and that `connect-src` falls back to
  `'none'`; its lab 3, E3, E9, M5.B1 and M5.B7 rows record 27 channels, which held, and say nothing of a peer connection.
- The rich-docs spec's threat row "Frame CSP `default-src 'none'`" says it closes "Every exfiltration channel".
- **The console says nothing false today:** Run scripts has no confirmation (the base spec's contingency
  `mockup-scripts-confirm` never landed, and the design §6.5 adds none); `MOCKUP_TEXT`'s Load external note, "Those sites
  will see that you opened this.", is true. `SECURITY.md` and Settings' Security section say nothing about Docs pages.
  The brief named a security page and a Run scripts confirmation; neither exists, so TW has none to correct. Raised to
  the coordinator, who ruled on 2026-12-05: the specs are amended, and the console gains the one sentence of TW.2.
- The design §6.5 gains a dated clause in this plan's pull request: from wave TW, the shorter form of its second line
  shows on every scripted opening without a memory port. It widens where an approved sentence is said and departs from
  no approved row, so it takes no number.
- The appearance-continuity spec's "no way to send them anywhere" is about the reader frame, which runs no page script,
  so it stays.

### Task TW.1: The specs

**Files:** Modify `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md` (§5.6.4) and
`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md` (the threat row). Each change is a
dated amendment; the measurement rows stay as recorded.

The words, verbatim:
- Base spec §5.6.4, appended to the base-policy bullet: "This holds for every channel the policy governs. It does not
  hold for a peer connection: a page whose scripts run can open one (`RTCPeerConnection`) to a `stun:` or `turn:` host
  it names and send data in the connection checks, and the host's name reaches the name lookup (DNS). Measured in
  Chromium 153; no CSP directive or other browser setting measured closes it, and WebKit and Firefox are unmeasured
  (amended 2026-12-05; interactive pages design §1.3, T18; wave TW)."
- Rich-docs threat row "Frame CSP `default-src 'none'`", the "closes" cell becomes: "Every exfiltration channel the
  policy governs; not a peer connection or its name lookup, which no policy measured governs (amended 2026-12-05;
  interactive pages design T18; wave TW)".

- [ ] **Step 1:** Make both amendments. **Step 2:** Run `server/test/citations.test.ts`, `server/test/anchors.test.ts`
  and `server/test/ci-ledger-guard.test.ts`. **Step 3: Commit** `docs(spec): the walls govern no peer connection, stated (TW.1)`.

### Task TW.2: The console's one sentence (ruled by the coordinator on 2026-12-05)

**Files:** Modify `pwa/src/docs/docsText.ts` (`MOCKUP_TEXT.scriptsCanSend`), `pwa/src/docs/MockupView.tsx`. Test:
`pwa/test/mockup-view.test.tsx`, `pwa/test/mockup-words.test.ts`.

The sentence, verbatim: "Its scripts can send what this page shows to a host they name."

It shows on every opening whose scripts run, and never while they do not. The walls view has no line for it today:
its toolbar holds only actions, and its badge row holds short tags for the static state ("scripts off", "{n} not
loaded"). **Where it sits (plan's call):** a `docs-note` paragraph directly under the frame, in the inline and the
full-screen view alike, because that is where the design puts its bar (§6.5, "Under the page, in the walls view's
bar"), so M2b's bar takes over the same place and the sentence never moves. No confirmation step is added, and
`SECURITY.md` is not changed (the coordinator's ruling: it claims nothing about Docs pages, and the authors' page
carries the warning for authors).

M2b changes its condition and words: on an opening whose memory port is open, the design's second bar line, "Its
scripts can send what this page shows and remembers to a host they name.", stands in its place, never beside it.

- [ ] **Step 1: Write the failing tests.** `mockup-view.test.tsx` "scripts can send": absent with scripts off, present
  under the frame after Run scripts, inline and full screen, absent again after Stop scripts. `mockup-words.test.ts`
  pins its text.
- [ ] **Steps 2-5:** red, implement, green with `pwa/test/docs-scans.test.ts`, commit
  `feat(docs): say what a running page can send (TW.2)`. Push once.

---

## Wave M2a — the crossing, test-mounted

### Task M2a.1: The wire decider (design §10 item 1)

**Files:** Create `pwa/src/docs/mockup/memoryWire.ts`. Test: `pwa/test/docs-memory-wire.test.ts`.

**Interfaces (Produces):** `parseFrameMessage(data: unknown, nonce: string): FrameOp | null` (`ready`, `save`, or null
to drop); `rateVerdict(window: RateWindow, now: number): {window, verdict: 'ok' | 'too-fast'}`;
`dropVerdict(count: number): 'keep' | 'close'`; `coalesce(pending, op)`; `cutAtBodyLimit(set): Batch[]`;
`sortAnswer(status: number | null, body: unknown): 'verdict' | 'not-accepted' | 'retry'`; `answersByN(batch, answer)`;
`retryDelay(attempt: number): number`. It owns the `too-fast` verdict; the worker only applies it.

- [ ] **Step 1: Write the failing tests:**
  - "every grammar refusal": not a plain object; an unknown op; an extra key; a `__proto__` key; `v` not 1; a message
    carrying ports; an oversize field (one unit past `PAGE_MEMORY_MAX_MESSAGE_UNITS`); a `ready` with a wrong nonce; any
    op before a correct `ready`: each answers `null`.
  - "value at the limit answered": a `save` whose value is 65 537 bytes of JSON inside the message limit parses and is
    answered `value-too-large`, never dropped.
  - "sliding window": 4 000 messages inside 500 ms are `ok`, the 4 001st `too-fast`; 4 000 spread so that no 500 ms
    window holds more than 4 000 stay `ok`; two flushes of 2 000 arriving 432 ms apart stay `ok`.
  - "sixteen drops close": `dropVerdict(15)` keeps, `dropVerdict(16)` closes.
  - "cut at the body limit": a coalesced set whose JSON passes 1 048 576 bytes is cut, removals first, each part under
    the limit; the largest single change (800-byte key, 65 536-byte value escaped to 131 072) fits alone.
  - "answer sorting": 400 and 413 sort `not-accepted`; 401, `auth-off`, 5xx and `null` (no answer) sort `retry`.
  - "retry delays": 1 000, 2 000, 4 000 … ms, never above 30 000.
  - "superseded save": two saves of one key in one batch both get the key's verdict.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): the memory port's wire, decided in one place (M2a.1)`.

### Task M2a.2: The worker and the port owner (design §10 item 2)

**Files:** Create `pwa/src/docs/mockup/memoryPortWorker.ts` (header: "Ring L4 delivery"; it aliases its global as
`pwa/src/lib/markdownWorker.ts` does, `const worker = self as unknown as {…}`, so `message:onmessage` does not fire and
`MESSAGE_ASSIGN_HOMES` gains nothing) and `pwa/src/docs/mockup/memoryPort.ts` (started as
`pwa/src/lib/markdownRunner.ts#defaultSpawn` starts its worker, `new Worker(new URL('./memoryPortWorker.ts',
import.meta.url), { type: 'module' })`). Modify `pwa/test/docs-scans.test.ts`: the `docs:postMessage`,
`docs:MessageChannel` and `docs:onmessage` arms allow exactly these two paths. Modify `pwa/src/lib/api.ts`: the read and
write calls.

**Interfaces (Produces):** `openMemoryPort(frame: HTMLIFrameElement, page: PageMemoryTarget, seed: Seed, deps:
{api, now, random, spawn}): MemoryPort` with `close()` and `onBar(cb)`; batch ids from
`crypto.getRandomValues` (16 bytes as 32 lowercase hex), one per batch, reused on retry.

- [ ] **Step 1: Write the failing tests:**
  - `docs-scans.test.ts` "the two port files": both files pass; planted controls in `src/docs/MockupFrame.tsx` (a
    `new MessageChannel()`, a `postMessage(` call and an `x.onmessage =`) each answer one hit; `MESSAGE_ASSIGN_HOMES` is
    unchanged.
  - `pwa/test/docs-memory-port.test.ts` (worker stubbed): "hello once": on the frame's first `load` one
    `postMessage({t:'hello', v:1}, '*', [port])`; a second `load` closes the port and ends the worker; "one batch in
    flight": saves made while a batch waits go in the next, sent only after the answer, with seen revs from it;
    "no sooner than the next tick": a cut set's parts each land, and none is sent before the next 500 ms tick after the
    one before it; "retry": each of a 401, an `auth-off` from a folder twin, a 503 and no answer keeps the batch, resends
    it unchanged (same id, epoch, seen revs, place) at the delays above, sets the bar's reason ("the server did not
    answer", "your sign-in has expired; sign in again", "sign-in is off, and pages in outside folders keep nothing while
    it is off", "the server had an error") and answers its promises once, when the batch is answered; closing the page
    with it unsent drops it unanswered and sets "Changes on this page were not saved."; "not-accepted": a 400 and a 413
    each settle every waiting save of the batch `not-accepted` and the next batch goes; "drops close": 16 dropped
    messages close the port and end the worker.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): the memory port, held by the console's own worker (M2a.2)`.

### Task M2a.3: The frame's helper and its `localStorage` face (design §10 item 10)

**Files:** Create `pwa/src/docs/mockup/memoryHelper.ts` (script text, as `shim.ts`; reads the limits from
`shared/pageMemory.ts` and writes them into the text). Modify `pwa/src/docs/mockup/load.ts#buildMockupSrcdoc`: given a
seed, it writes the helper and the seed (by `pwa/src/docs/mockup/modules.ts#scriptJson`) as the first script of the
head, before the fetch shim. Modify `pwa/src/docs/MockupFrame.tsx`: an optional `memory` prop; the view passes none
until M2b.

The helper defines `window.pageMemory` (`read`, `save`), replaces `window.localStorage` by `Object.defineProperty`
(`getItem`, `setItem`, `removeItem`, `clear`, `key`, `length`, strings, through the helper's coalescing; `setItem`
throws `QuotaExceededError` only for a value or page over its size limit), and answers `sessionStorage` with a copy that
lives for the visit. It holds the frame's one `message` listener for the `hello`. Without a seed or port, `read` answers
`undefined` and `save` `{ok: false, why: 'no-memory-here'}`.

- [ ] **Step 1: Write the failing tests:**
  - `pwa/test/docs-memory-helper.test.ts` (the text run in a jsdom realm): "read sees a save at once"; "a refusal falls
    back" to the last confirmed value; "page-full in the frame": the 1 001st key answers at once and is never posted;
    "flush": many saves inside 500 ms post one message per changed key; "no memory": `undefined` and `no-memory-here`.
  - `pwa/test/w7-storage-keys.test.ts`: unchanged, and green (the helper is text, never an owner of the console's
    storage).
  - `pwa/browser/docs-memory-port.browser.test.ts` (the frame mounted by the test with a `memory` prop and a stubbed
    server): "keystroke writer": a fixture page calling `localStorage.setItem` on every `input` event (in a `try`, as
    measured pages do), typed 2 000 times, never throws and meets no `too-fast`; "re-key": `localStorage.clear()` then
    1 000 `setItem`s, 2 000 messages in one flush, no `too-fast`; "many keys": 1 000 keys changed on every input event,
    no `too-fast`; "posting on the port itself": a page posting past 4 000 messages in one window meets `too-fast`;
    "`window.localStorage` spelling" works as the bare name.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): the frame's pageMemory helper and localStorage face (M2a.3)`.

### Task M2a.4: The crossing in a real browser

**Files:** `pwa/browser/docs-memory-port.browser.test.ts` (continued), `pwa/browser/docs-mockup.browser.test.ts`.

- [ ] **Step 1: Write the failing cases:**
  - "a save lands for the mounted page and only it": the stub server records one PUT naming the page the test mounted,
    whatever key or page name the frame puts in its message.
  - "parent.postMessage still changes nothing": the existing case "no parent messages: parent.postMessage from the
    scripted frame changes nothing in the console" stays green, and a new case proves a save sent on the port lands
    while the same save sent by `parent.postMessage` does not.
  - "floods leave the main thread free": the design's two flood pages (10 posts of a 200 MiB string; 4 posts of a
    5-million-object array) with the port worker; the longest gap of a 20 ms main-thread timer is under 250 ms
    **(plan's call: the design measured 102 to 103 ms isolated)**. Runs only where the frame is isolated (the full
    Chromium build); in the headless shell it is skipped with the reason.
  - "a navigated frame never acts": a frame that navigates before its first `load` receives no port, and its saves land
    nowhere.
  - "a save not yet saved is answered once": with the stub answering 503 three times then 200, the promise resolves once
    with `{ok: true}`.
- [ ] **Steps 2-5:** red, implement, green, commit `test(docs): the memory port's walls in a real browser (M2a.4)`.

### Task M2a.5: The "no channel" comments, and hand-off (design §10 item 7)

**Files:** the comments in `pwa/src/docs/MockupFrame.tsx`, `pwa/src/docs/pdf/PdfFrame.tsx` (unchanged: the PDF frame
still has none; checked, not edited), `pwa/src/review/main.ts` (likewise), and `pwa/src/docs/mockup/policy.ts`'s and
`shim.ts`'s channel lines, each saying the walls frame has one port in a scripted opening, owned by the two files.

- [ ] Run every file above, `pwa/test/docs-scans.test.ts`, `pwa/test/reader-lab-scans.test.ts`, the pwa typecheck and
  the build. Write `docs/superpowers/programs/native-docs-reader/m2a-crossing.md`. Push once.

---

## Wave M2b — memory in the walls view

### Task M2b.1: The page key and its checks

**Files:** Create `pwa/src/docs/mockup/memoryPlace.ts`. Test: `pwa/test/docs-memory-place.test.ts`.

**Interfaces (Produces):** `memoryPlaceOf(route: <the route the view parsed>, reads: {tree: DocsTreeOk, show: DocsShowOk | null,
anchorRead: DocsShowOk | 'unmeasured' | null}, row: {anchor, defaultRef} | null, outsideHostLoaded: boolean):
{kind: 'memory', key, place, readOnly: boolean} | {kind: 'none', why: NoMemoryWhy}` (design §5, Figure 3).
`NoMemoryWhy` names one sentence of design §5.3's table.

- [ ] **Step 1: Write the failing tests**, one per box of Figure 3 and row of §5.2:
  - "a branch named default": `?ref=default` keys `refs/heads/default`, never `:default`.
  - "?ref= the default branch": `?ref=main` keys `refs/heads/main`, apart from `:default`.
  - "local default": a tree read served `default:local-main` answers `none` with the "not on origin" sentence; a
    `defaultRef` other than the row's answers "changed".
  - "earlier version": `at=<c>` seeded read-only only when the read answered `contains` and the view's own check passes;
    `?ref=<re-made branch>&at=<commit>` takes the anchor check too.
  - "anchor": an anchor read answering `not-contained` gives "earlier branch of this name"; `contains` gives memory.
  - `server/test/docs-page-memory-anchor.test.ts` (new, through `makeCcdHarness` on a fixture HOME and a fixture git
    repository; never the live home): the committed read `?ref=<b>&at=<anchor>` answers `onRef` `not-contained` for a
    branch deleted and made again from a commit that does not contain the anchor, and `contains` for one made again from
    the anchor commit or a descendant (the stated limit, T19), both for an anchor on a commit of the branch's own and for
    a fresh branch's anchor on a default-branch commit, the latter re-made from the default branch after a squash merge.
  - "draft": a draft with no anchor answers "not committed on this branch yet".
  - "unmeasured": an anchor read that could not be measured answers "could not be checked".
  - "outside host": answers §5.4's sentence whatever the view.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): which page a value belongs to (M2b.1)`.

### Task M2b.2: The words

**Files:** Create `pwa/src/docs/mockup/memoryWords.ts`. Test: `pwa/test/docs-memory-words.test.ts`.

Every sentence is the design's, verbatim, from: §4.2's `why` table (eleven) and its not-saved sentence with its four
reasons and the leaving sentence; §5.3's eight; §5.4's one; §6.5's two bar lines (the second replaces TW's sentence, which stays in `MOCKUP_TEXT`), the Clear sheet, the earlier-version
line, and the card's title, intro, empty line, Clear all sheet, footer and two dark sentences; §7.2's drop sentence. The
test pins each against the design's text **(plan's call: the test holds the sentences as literals copied from the
design, so a design edit and a words edit must move together)**.

The words the design leaves open, settled here **(plan's call)**:
- Count words: "1 thing", "{n} things"; sizes as the console's existing size formatter writes them ("3 KB").
- An outside folder's card row: "{label} · {section}/{path}", and for an earlier folder "{label} (an earlier folder of
  this name) · {section}/{path}".
- The card's Clear on one row asks the bar's sheet: "Clear what this page remembers? It forgets {n} things on every
  device. This cannot be undone." with **Clear** and **Keep**.

- [ ] **Steps:** red, implement, green, commit `feat(docs): the words of pages that remember (M2b.2)`.

### Task M2b.3: The view opens the port

**Files:** Modify `pwa/src/docs/MockupView.tsx` (read the page's memory only after Run scripts; check the place; build
the seed; mount with the `memory` prop; on a confirmed Load external with a seed held, re-mount without seed and port
before the host loads; the bar's two lines, its Clear, and every sentence of M2b.2; the TW sentence replaced by line 2
when the port is open). Modify `pwa/src/lib/api.ts`. Test: `pwa/test/mockup-view.test.tsx`.

**Interfaces:** Consumes TW's `MOCKUP_TEXT.scriptsCanSend` and its place under the frame, and changes its condition and
words: shown on a scripted opening with no memory port, as TW left it; replaced, in the same place, by §6.5's second
line on an opening whose port is open. The case "both lines while scripts run with memory" pins both forms. Consumes
M2a's `openMemoryPort` and `MockupFrame`'s `memory` prop, and M1's doors through `pwa/src/lib/api.ts`.

- [ ] **Step 1: Write the failing tests:** "no read with scripts off" (the read is never called before Run scripts);
  "outside host before Run scripts": no seed, no port, §5.4's sentence; "outside host after seed": the frame re-mounts
  without seed and port before the host loads; "both lines while scripts run with memory": line 1 once a value is kept,
  line 2 whenever the port is open, TW's sentence then absent; "earlier version": the read-only line and no port write
  (saves answered `not-kept-here`); "Clear": the sheet's words, then the page reloads empty.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): a page remembers, under its view (M2b.3)`.

### Task M2b.4: Two devices and the focus check

**Files:** `pwa/src/docs/MockupView.tsx` (on window focus with a remembering page open, read the revision door; a moved
revision or epoch not of this opening's own batches shows "This page changed in another tab or on another device." with
Reload). Test: `pwa/test/mockup-view.test.tsx`, `pwa/browser/docs-memory-port.browser.test.ts`.

- [ ] **Step 1: Write the failing tests:** "focus check": a revision moved by another hand shows the sentence; one moved
  by this opening's own batch does not; "clear elsewhere": a save after a clear on another tab answers
  `cleared-elsewhere` and the bar offers Reload; no value is pushed into a running frame.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): a page tells you it changed elsewhere (M2b.4)`.

### Task M2b.5: The Settings card

**Files:** Create `pwa/src/screens/settings/PagesThatRememberSection.tsx`; modify
`pwa/src/screens/settings/IntegrationsSection.tsx` (after `DocsSettingsSection`). Test: new
`pwa/test/settings-pages-that-remember.test.tsx`, `pwa/test/settings-integrations.test.tsx`.

- [ ] **Step 1: Write the failing tests:** the card follows the two Docs cards; it lists rows with their counts, size
  and age, never a key or a value (a fixture value holding `<b>x</b>` appears nowhere in the DOM); a folder row shows
  its label, never its path; Clear and Clear all ask their sheets and post `{handles}` and `{all: true}`; dark it adds
  both sentences and lists no folder row; the empty line; the footer's total and the restore sentence.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(settings): pages that remember (M2b.5)`.

### Task M2b.6: The specs' "no channel", and hand-off (design §10 item 7)

**Files:** dated amendments, one sentence each, at the design §7.1 rows that are specs: base spec §5.6.1; rich-docs
§4.4, §4.7, §5.1, A1, A2b, M8.10, M8.B5; the completion design spec's Figure 2 caption, W6 paragraph and Frame row; the
parity spec §1.3 and §4.8; the HTML artifacts spec §1.3, §4.5, A11; and the reader lab, reader mode and draft review
specs where they say the walls frame has no channel. Each says: "Except the memory port of a scripted walls frame
(interactive pages design §7.2, D-<its row's number>): one transferred port, still no window listener (amended <date>;
wave M2b)." **(plan's call)** The completion plan's Global Constraints line and the programme ledger's X5 brief are not
edited (a build PR edits no plan or ledger); D-9372 and the coordinator's ledger fold carry them.

- [ ] Run every M2b file, the scans, the pwa typecheck and the build. Write
  `docs/superpowers/programs/native-docs-reader/m2b-wired.md`. Push once.

---

## Wave AP — the authors' page and acceptance

### Task AP.1: The authors' page

**Files:** Create `docs/conventions/interactive-pages.md`, design §9's eight parts in order, the listed addresses first
(three.js 0.185.1, Chart.js 4.6.2, D3 7.9.2, Mermaid 12.1.0), §4.4's fallback line verbatim, and the example page of
part 8 as a fenced block. Test: `server/test/ci-ledger-guard.test.ts` (layout), and a new case in
`pwa/test/mockup-libraries.test.ts`, "the authors' page names the listed versions": every `ListedFile`'s address
appears in the page.

### Task AP.2: The lab rows

The lab rows are AP's checklist. Each is recorded in `docs/superpowers/programs/native-docs-reader/ap-lab.md` with the
device, browser and version, and a difference becomes a recorded gap for that engine, never a pass.

| Row | What it measures | Needs the operator's phone | The act, for the item the coordinator raises |
|---|---|---|---|
| IP-L1 | Design §1.3's walls table in WebKit and Firefox, the peer-connection rows, `webrtc 'block'` in every delivery, and the name lookup | Yes (WebKit); Firefox on a desktop | "On your phone, open the walls lab page in the console, tap Run scripts, and send the screenshot of its results table." |
| IP-L2 | A three.js page, a Chart.js page and a Mermaid page, online then offline; a model page | Yes | "On your phone, open the three example pages once online, then turn on flight mode and open them again; say which drew." |
| IP-L3 | A save on the desktop, then the phone; a clear on one while the other is open | Yes, with a desktop | "Tick two boxes on the example page on your desktop, open it on your phone and say whether they are ticked; then press Clear on the phone and tick one on the desktop." |
| IP-L4 | The worst-case page's render time on the phone, against 4.0 s | Yes | "On your phone, open the worst-case page, tap Run scripts, and send the time it shows." |
| IP-L5 | A busy-loop page and the two flood pages, with the port worker | Yes | "On your phone, open each of the three flood pages, tap Run scripts, and say whether the console stayed responsive while it ran." |

**(plan's call)** AP builds the lab pages as committed fixtures under `docs/conventions/` beside the authors' page, so
the Docs reader serves them; each prints its own results table.

---

## Mutation rows

Each row is measured red and restored from a saved copy, with the failing count in the wave's note.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| LIB-M1 | `libraries.ts` | a digest's last hex digit changed | `mockup-libraries` "digests" |
| LIB-M2 | `libraries.ts#listedFileOf` | the version not compared | `mockup-libraries` "addresses" (`three@0.187.0`) |
| LIB-M3 | `load.ts` | the digest check skipped before writing a listed file | `mockup-load` "wrong digest" |
| LIB-M4 | `policy.ts` | `mockupCspWithThree` used for every scripted page | `mockup-policy` "chosen by the plan" |
| LIB-M5 | `policy.ts` | `connect-src data: blob:` added to `MOCKUP_CSP` | `mockup-policy` "one directive" |
| LIB-M6 | `vite.config.ts` | a library chunk out of `globIgnores` | `mockup-libraries-built` "not precached" |
| LIB-M7 | `policy.ts` | the seed term dropped from the cap | `mockup-policy` "cap terms" |
| M1-M1 | `pageMemoryPolicy.ts` | step 1 (epoch) removed | `page-memory-batch` "stale epoch" |
| M1-M2 | `pageMemoryPolicy.ts` | step 2 compares only the last batch | `page-memory-batch` "retried batch" |
| M1-M3 | `pageMemoryPolicy.ts` | a local `via` admitted | `page-memory-batch` "place" |
| M1-M4 | `pageMemoryPolicy.ts` | removals applied after values | `page-memory-batch` "removals first" |
| M1-M5 | `pageMemoryPolicy.ts` | keys not counted in the page's bytes | `page-memory-batch` "room" |
| M1-M6 | `shared/pageMemory.ts` | the lone-surrogate check removed | `page-memory-vocab` |
| M1-M7 | `pageMemoryRoutes.ts` | the folder twins' dark refusal removed | `page-memory-routes` "folder twins refuse dark" |
| M1-M8 | `pageMemoryRoutes.ts` | the list answers the folder label while dark | `page-memory-routes` "list carries no key or value" |
| M1-M9 | `pageMemoryRoutes.ts` | the route's `bodyLimit` written as the literal `1048576` (Fastify's default equals it, so no behaviour shows it) | `page-memory-routes` "body limit from shared": a scan of the file that the PUT routes' `bodyLimit` is `PAGE_MEMORY_MAX_BODY_BYTES` |
| M2-M1 | `memoryWire.ts` | the window not sliding (a fixed bucket) | `docs-memory-wire` "sliding window" |
| M2-M2 | `memoryWire.ts` | the ports check removed | `docs-memory-wire` "every grammar refusal" |
| M2-M3 | `memoryWire.ts` | 413 sorted `retry` | `docs-memory-wire` "answer sorting" |
| M2-M4 | `memoryPort.ts` | a second batch sent while one is in flight | `docs-memory-port` "one batch in flight" |
| M2-M5 | `memoryPort.ts` | a fresh id on retry | `docs-memory-port` "retry" |
| M2-M6 | `memoryHelper.ts` | `setItem` throws for rate | browser "keystroke writer" |
| M2-M7 | `docs-scans.test.ts` | the allowance widened to `src/docs/mockup/**` | the planted control in `MockupFrame.tsx` |
| M2-M8 | `memoryPlace.ts` | `?ref=default` keyed `:default` | `docs-memory-place` "a branch named default" |
| M2-M9 | `memoryPlace.ts` | the anchor check skipped | `docs-memory-place` "anchor" |
| M2-M10 | `MockupView.tsx` | the seed kept after a confirmed Load external | `mockup-view` "outside host after seed" |
| M2-M11 | `PagesThatRememberSection.tsx` | a row's key list rendered | `settings-pages-that-remember` |
| TW-M1 | `MockupView.tsx` | the sentence shown with scripts off | `mockup-view` "scripts can send" |

## The ten "For the plan" items of design §10, by owner

| Item | Owner |
|---|---|
| 1. `memoryWire.ts` owns `too-fast` | M2a.1 |
| 2. The worker aliases its global, declares L4, no `MESSAGE_ASSIGN_HOMES` entry | M2a.2 |
| 3. None (kept for numbering) | — |
| 4. Every folder twin named, the revision door's included | M1.4, M1.5 |
| 5. LIB's render budget, stated before it is measured | LIB.8 |
| 6. The `connect-src` comments in `policy.ts` and `shim.ts` | LIB.3 |
| 7. §7.1's places edited by M2; §7.3 numbered here | M2a.5, M2b.6; § "Deviations found" |
| 8. The list's opaque handle | M1.2, M1.4 |
| 9. None (kept for numbering) | — |
| 10. The helper as script text, its file and ring | M2a.3 |

## Later

- Everything under the design's "Later" and "Left out", unchanged.
- **(plan's call)** A follow-up, if IP-L4 measures the phone over 4.0 s: take LIB.7's two terms out again.

## Deviations found

The ten rows of design §7.3, numbered in the table's order (D-9366 to D-9375). The last two numbers of the block issued
to this wave, 9376 and 9377, are unused (written here without their prefix, so the ledger's floor scan does not read an
undefined number as a reference). Each build wave defines the numbers issued for it.

- **D-9366** (design §7.3 row 1; LIB-1) — the decision of 2026-10-13, share-export decision 2. It said: "Vendoring a
  diagram library is rejected. If Mermaid cannot draw under `mockupCsp`, diagrams stay as source and `MOCKUP_CSP` is never
  widened." Instead: four listed libraries are shipped with the console (option C's "approved libraries", 2026-12-04),
  and a three.js page runs under `mockupCspWithThree`, `MOCKUP_CSP` plus `connect-src data: blob:` (the operator's Q3,
  2026-12-05), `MOCKUP_CSP` itself unchanged.
- **D-9367** (row 2; M2a) — base spec §5.6.1, "No message channel in either direction. The parent never calls
  `postMessage` and never listens for `message`." Instead: one port, owned by `memoryPort.ts` and `memoryPortWorker.ts`,
  carrying `ready` and `save` in and `saved` and `refused` out; the parent calls `postMessage` once per mount, the
  `hello`. Still no window listener.
- **D-9368** (row 3; LIB-1) — base spec §5.6.4 and the comments in `mockup/policy.ts` and `mockup/shim.ts`, "`connect-src`
  falls back to `'none'`". Instead: still true of `MOCKUP_CSP`; untrue on three.js pages, and the comments say so (LIB.3).
- **D-9369** (row 4; M2a) — rich-docs A1, the base rule "stays for `MockupFrame`". Instead: it stays for every frame
  except a scripted walls frame, which receives the memory port.
- **D-9370** (row 5; M2a) — rich-docs A2b and M8.10, no `postMessage(`, `MessageChannel` or `.onmessage` in
  `pwa/src/docs`. Instead: allowed in `docs/mockup/memoryPort.ts` and `docs/mockup/memoryPortWorker.ts` only, with a
  planted control elsewhere still red; the window-listener half unchanged.
- **D-9371** (row 6; M2b) — the completion design spec's Figure 2 caption, W6 paragraph and Frame row, "mockups have no
  parent message channel" and "no MessageChannel or window-message listener". Instead: the memory port in a scripted
  walls frame; still no window listener, and not the reader's channel.
- **D-9372** (row 7; M2a) — the completion plan's Global Constraints, "Mockups: … no MessageChannel/message listener" and
  no second "protocol parser". Instead: the memory port and its parser (`memoryWire.ts`); still no window listener. The
  plan file is not edited; this entry records the departure.
- **D-9373** (row 8; M2b) — the HTML artifacts spec §1.3, "Frame and console: No message channel" and "`MOCKUP_CSP`
  unchanged". Instead: the walls frame gains the memory port; `MOCKUP_CSP` is unchanged.
- **D-9374** (row 9; LIB-2) — the parity spec §4.8, recording the operator's ruling of 2026-11-19 on C3, "the mockup
  policy and budgets stay as they are". Instead: the page's budgets stay (64 assets, 5 MiB, a 2 MiB page);
  `MOCKUP_MAX_SRCDOC_CHARS` gains two derived terms, the listed files and the seed, only if LIB.8's worst case renders
  within 2.0 s; the policy changes for three.js pages only (Q3).
- **D-9375** (row 10; M2a) — the browser test "no parent messages", `parent.postMessage` changes nothing. Instead: still
  true and still tested; a new case proves a save on the port lands and the same save by `parent.postMessage` does not.
