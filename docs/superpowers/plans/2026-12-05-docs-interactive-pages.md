# Interactive HTML pages in the Docs reader: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An HTML page in the Docs reader can use four listed libraries (three.js, Chart.js, D3, Mermaid), shipped with
the console and never fetched from outside, and it can remember what the reader did in it, kept by the console against
that one page and shared between devices. The page still runs in today's walls frame, and the words the console and
the specs show about what a scripted page can send out become true.

**Architecture:** Five waves, eight pull requests (§ "Waves, order and boxes").
- **LIB, the libraries,** in two parts. LIB-1 ships the list, its pinned digests, the lazy chunks, the planner's
  substitution, the three.js policy builder, the notices file and the service worker's rules. LIB-2, after M2a, adds
  the seedless helper's own length to the frame's character cap on every outcome, and two more terms only on a measured
  pass, each derived from what it bounds (the listed files from LIB-1's table; the seed from the writer M2a ships), and
  measures render time at the worst case against the budget this plan states.
- **M1, the store:** the L0 vocabulary `shared/pageMemory.ts`, one migration with two tables, the one writer
  `server/src/coord/pageMemoryStore.ts`, the decider `pageMemoryPolicy.ts` and eight doors in `pageMemoryRoutes.ts`,
  registered inside the docs plugin's scope so the docs request and response policies apply to them. It ships dark:
  nothing calls it.
- **TW, true words:** the specs and the console say what the design measured, that a running page can open a peer
  connection to a host it names. It changes no mechanism.
- **M2, the crossing,** in two parts. M2a builds the wire decider, the port worker, the port owner and the frame's
  helper with its `localStorage` face and the seed writer, mounted only by tests. M2b wires them into the walls view:
  the helper on every scripted opening, the page key and its checks, the seed, the outside-host rule, the bar under the
  page, the Settings card and the focus check.
- **AP, the authors' page and acceptance:** `docs/conventions/interactive-pages.md`, the lab pages and the rows a
  session can run; then AP-R, a later small run, records the lab rows IP-L1 to IP-L5 on the operator's devices.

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
  | L0 | `shared/pageMemory.ts`: limits, refusal words, wire types, the seed's type, view and scope spellings; imports only `shared/refusal.ts` (for `isPageMemoryWord`), as `shared/docComments.ts` does: L0 may import L0 | M1 |
  | L1 | `server/src/coord/pageMemoryPolicy.ts`: key and value grammar, the batch verdict, the place check; no I/O, no clock | M1 |
  | L3 | `server/src/coord/pageMemoryStore.ts`: the one writer of both tables; functions over `DatabaseSync` by argument | M1 |
  | L4 | `server/src/coord/pageMemoryRoutes.ts`: the eight doors; registered from `server/src/server.ts#buildServer` inside the docs plugin's scope (the `app.register` block that calls `installDocsRequestPolicy` and `installDocsResponsePolicy`) | M1 |
  | L1 | `pwa/src/docs/mockup/libraries.ts`: the list as a table (library, version, file, kind, import-map name, bytes, SHA-256) and the address matcher | LIB-1 |
  | L3 | `pwa/src/docs/mockup/libraryAssets.ts`: one literal `import('…?raw')` per listed file, as `pwa/src/docs/reader/assets.ts` does, and the read of Mermaid's digest from the reader library's manifest; declares L3 in its header | LIB-1 |
  | L1 | `pwa/src/docs/mockup/frameCap.ts`: `MOCKUP_MAX_SRCDOC_CHARS`, moved here from `policy.ts` so it can import the helper's term without an import cycle (LIB.7) | LIB-2 |
  | L1 | `pwa/src/docs/mockup/memoryWire.ts`: grammar, size and shape checks, `too-fast`, the drop count, coalescing, the body-limit cut, answer sorting, verdicts back to each `n`; the types `MemoryOpening`, `PageMemoryTarget`, `FrameOp`, `RateWindow` | M2a |
  | L4 | `pwa/src/docs/mockup/memoryPortWorker.ts`: the worker entry; declares L4 in its header (design §10 item 2) | M2a |
  | L4 | `pwa/src/docs/mockup/memoryPort.ts`: the channel, the worker's life, the 500 ms timer, one batch in flight, the retry, batch ids | M2a |
  | L1 | `pwa/src/docs/mockup/memoryHelper.ts`: the frame's helper and `localStorage` face as script text, built as `pwa/src/docs/mockup/shim.ts` is (design §10 item 10), the seed writer, and the two frame-text terms they add (`MEMORY_HELPER_CHARS`, the seedless helper; `MEMORY_SEED_MAX_CHARS`, the seed) | M2a |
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
- **Refusals** a door's handler makes answer through `server/src/refuse.ts#refuseRoute`, with their words declared once
  in `shared/refusal.ts` (`PAGE_MEMORY_REFUSALS`, statuses beside them) and the per-key words in
  `shared/pageMemory.ts#PAGE_MEMORY_WHY`. What the docs plugin's scope answers before a handler runs keeps the plugin's
  own words: a request that fails `server/src/docs/policy.ts#docsProvenance` is `foreign-request` (403), and a body the
  framework refuses, one over the limit included, is `bad-query` with `why: 'body'` (400), through the plugin's error
  handler (`server/src/docs/hooks.ts#installDocsRequestPolicy`). No second word is declared for either.
- **Growth.** `server/src/server.ts`, `server/src/coord/schema.ts` and `pwa/src/lib/api.ts` carry a ceiling of 40 net
  code lines per change (`growth-check`). A wave that would pass it asks the coordinator for a deviation number before
  it does.
- **Tests.** Each guard ships with a test measured red with the guard mutated (§ "Mutation rows"), using the coordinator
  skill's `references/mutation-run.py` (the path `../ccrc-coordinator/references/mutation-run.py` is relative to the
  worker skill's own directory, not to this tree). Every test and typecheck runs through `ccrc test -- <command>`, one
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
- Dispatch a full CI run more than once per accepted tip (D-8266), merge with `--admin` or by any other route than the
  queue, or run `ccrc update`, `rollback` or `rollout` (or their `overlord` names). A release reaches the server box by
  the operator's rollout, never a worker's.
- Push a branch other than its own workspace branch. There is no exception: AP-R's heavy page is one commit on a
  local-only branch of the project's repository, `lab-interactive-pages-worst-case`, made by git plumbing and never
  pushed, and AP-R's worker removes it by deleting that local branch by its literal name (§ "AP-R").

## Review Focus

The five inputs most likely to bite a person, each with its test in the owning task.

| Input | Expected | Owning test |
|---|---|---|
| A page written for the web that calls `localStorage.setItem` on every keystroke, and `localStorage.clear()` then 1 000 `setItem`s | Never throws for rate; no `too-fast`; every key lands | M2a.3, `pwa/browser/docs-memory-port.browser.test.ts` "keystroke writer" and "re-key" |
| A clear on the phone while the desktop tab still holds an older seed and saves | The desktop's save answers `cleared-elsewhere`, its bar offers Reload; the clear is never undone | M1.3, `server/test/page-memory-batch.test.ts` "stale epoch"; M2b.4 "clear elsewhere" |
| `?ref=main` (the default branch's own name), a branch named `default`, and a branch deleted and made again from a commit without the anchor | None reads or writes the default view's memory; the re-made branch gets no seed and the bar's sentence with Clear | M2b.1, `pwa/test/docs-memory-place.test.ts` |
| A save made while offline or after the sign-in expired | Its promise waits; the bar says "not saved yet" with the reason; on leaving, "Changes on this page were not saved."; never "refused" then "landed" | M2a.2, `pwa/test/docs-memory-port.test.ts` "retry"; M2a.4's browser case "a save not yet saved is answered once" |
| Load external confirmed on a page that already holds its seed | The frame reloads with no seed and no port before the host loads; the bar says §5.4's sentence | M2b.3, `pwa/test/mockup-view.test.tsx` "outside host after seed" |

---

## Waves, order and boxes

```mermaid
flowchart LR
  TW["TW true words<br/>specs and console"] -.->|"docsText.ts, once TW merged"| LIB1["LIB-1 libraries<br/>console"]
  TW --> M2a["M2a the crossing<br/>test-mounted"]
  LIB1 --> M2a
  M1["M1 store and doors<br/>server, dark"] --> M2a
  M2a --> LIB2["LIB-2 cap terms<br/>and render budget"]
  LIB2 --> M2b["M2b wired<br/>view, bar, card"]
  M2b --> AP["AP authors' page<br/>and lab pages"]
  AP -.->|"the release holding M2b<br/>on the server box"| APR["AP-R the lab rows<br/>on the operator's devices"]
```
*Figure 1. The order. TW, M1 and LIB-1 start side by side; LIB-1 takes its claim on `docsText.ts` only once TW has
merged (the dotted edge). M2a starts after all three. LIB-2 follows M2a, because its helper and seed terms are derived
from the helper and seed writer M2a ships. M2b follows LIB-2 (review 5's C3: the seed M2 writes into a shipped page must
fit the frame's size limit LIB has grown), and AP closes both levels. AP-R is a later small run the coordinator opens
once the release holding M2b is on the server box (the second dotted edge).*

| Wave | Tasks | Claims | Starts after | Box |
|---|---|---|---|---|
| TW | TW.1-TW.2 | the Files list under its heading | nothing | Server box only (console words) |
| M1 | M1.1-M1.6 | the Files list under its heading | nothing | Server box only; nothing calls it |
| LIB-1 | LIB.0-LIB.6 | the Files list under its heading; `pwa/src/docs/docsText.ts` only after TW merges | nothing; LIB.2 and LIB.3 after TW merges | Server box only (the console ships from it) |
| M2a | M2a.1-M2a.5 | the Files list under its heading | LIB-1, M1, TW merged | Server box only |
| LIB-2 | LIB.7-LIB.8 | the Files list under its heading | M2a merged | Server box only |
| M2b | M2b.1-M2b.6 | the Files list under its heading | LIB-2 merged | Server box only |
| AP | AP.1-AP.3 | the Files list under its heading | M2b merged | None: documents |
| AP-R | AP-R.1-AP-R.3 | the Files list under its heading; a local-only branch, never pushed | AP merged, and the release holding M2b on the server box (the coordinator opens it) | None: documents, one local branch of the project's repository, and the operator's devices |

Each wave's Files list, under its heading, is the claim its worker takes, all or nothing (worker clause 11).

**No two waves that run side by side name the same file.** TW, M1 and LIB-1 share none but `docsText.ts`, which TW
claims first: LIB-1 builds LIB.0, LIB.1, LIB.4 and LIB.5 meanwhile, then claims `docsText.ts` once TW's pull request
has merged and its claims are released, and only then builds LIB.2 and LIB.3. LIB.2 waits because widening
`MockupRefVerdict` makes `pwa/src/docs/docsText.ts#mockupVerdictSentence`, an exhaustive switch with no default arm
under `strict`, a type error (TS2366) until its two new arms exist, so the union change and the arms are one commit
(LIB.2 Step 3b); LIB.3 waits because its "chosen by the plan" case needs LIB.2's `listed` verdict. Its branch need not hold
TW's change: the two waves edit different exports of the file, and if the merge probe of clause 16 reports a conflict,
that probe licenses the one absorption. Every later wave starts after the waves it shares a file with have merged.

**Where the cuts are, and why.**
- **LIB is cut into LIB-1 and LIB-2 (plan's call), for a dependency, not for size.** The cap's seed term is bounded by
  the seed and the helper as M2a writes them, so it is derived from M2a's own writer, never from a guess at it (the
  coordinator's bound on review 5044's F5), and the helper's own length, which joins the cap on every outcome, is
  measured from it. LIB-2 is dispatched on a fresh branch once M2a has landed, and builds its
  worst case through the real builder. LIB-1 alone lands green: listed library text then counts against today's
  unchanged cap.
- **M2 is cut into M2a and M2b (the brief's candidate; ruled here).** M2 touches about fifteen files and carries more
  than forty proofs; one worker would hold the port protocol, the identity rules, the view and the card at once. The cut
  follows the design's own seam, the crossing against its use. M2a lands green and invisible: `buildMockupSrcdoc` writes
  the helper only when it is given an opening, and `MockupFrame` takes an optional `memory` prop, both given only by
  tests. M2b is the one PR that makes memory visible: it gives every scripted opening the helper (design §4.1), so the
  helper, the bar, the card and the dark sentence arrive together.
- **AP is cut into AP and AP-R (the coordinator's ruling of 2026-12-05 on review 5050's G10).** AP lands what a session
  can do and closes at MERGED like any wave; AP-R records what only the operator's devices can show, once the release
  holding M2b is on the server box, and lands a documents-only pull request.
- TW and M1 are one PR each.

**Boxes.** Every wave runs on the server box, which serves both the server and the console. Nothing found in the reads
for this plan is on the fleet box: the folder twins' list read goes through the agent's existing `docs-folder --list`,
a read that exists today. No box order is needed and an older fleet box is unaffected.

---

## Wave LIB-1 — the libraries

**Files (the wave's claim):**
- `pwa/package.json`, `pwa/package-lock.json` (three 0.185.1, chart.js 4.6.2, d3 7.9.2, exact)
- new `pwa/src/docs/mockup/libraries.ts`, `pwa/src/docs/mockup/libraryAssets.ts`
- `pwa/src/docs/mockup/plan.ts`, `load.ts`, `census.ts`, `modules.ts`, `ports.ts`, `exportMockup.ts`, `policy.ts`,
  `shim.ts`; `pwa/vite.config.ts`
- `pwa/src/docs/docsText.ts`, claimed only once TW has merged
- new `pwa/public/licenses/listed-libraries-NOTICES.txt`
- tests: `pwa/test/docs-scans.test.ts`, `mockup-plan.test.ts`, `mockup-load.test.ts`, `mockup-census.test.ts`,
  `mockup-loader.test.ts`, `mockup-policy.test.ts`, `mockup-export.test.ts`; new `pwa/test/mockup-libraries.test.ts`,
  `pwa/test/mockup-libraries-built.test.ts`, `pwa/browser/docs-mockup-libraries.browser.test.ts`
- the notes `docs/superpowers/programs/native-docs-reader/w99-interactive-pages-design.md` and `lib1-libraries.md`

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
    readonly bytes: number;
    readonly digest: { readonly sha256: string } | { readonly from: 'reader-library-manifest'; readonly path: string };
  }
  export const LISTED_FILES: readonly ListedFile[];
  export function listedFileOf(url: string): ListedFile | null;  // exact jsDelivr or unpkg address at the listed version
  ```
  `libraryAssets.ts`: `loadListedFile(f: ListedFile): Promise<string>`, one literal `import('…?raw')` per file, and
  `listedDigest(f: ListedFile): Promise<string>`, which answers a row's own `sha256`, or for Mermaid the `sha256` of the
  entry `mermaid/mermaid.mjs` in the reader library's manifest, `@synapsium-labs/pinax-lib/assets/assets.json`, the
  same manifest the reader's mount verifies its frame texts against and `pwa/test/reader-pin.test.ts` pins (design §3.3:
  the table names Mermaid's digest, never restates it).
- Consumes: the reader library's installed package (`mermaid/mermaid.mjs` and `assets/assets.json`, pinned at `1.2.0`).

The listed files are design §1.3's table: three.js `build/three.core.min.js`, `three.module.min.js`,
`three.webgpu.min.js`, `three.tsl.min.js`, and the addons `controls/OrbitControls.js`, `loaders/GLTFLoader.js`,
`utils/BufferGeometryUtils.js`, `utils/SkeletonUtils.js`; Chart.js `dist/chart.umd.min.js`; D3 `dist/d3.min.js`;
Mermaid `mermaid.mjs`. **(plan's call)** A `.js` spelling of a three.js build file is served by its `.min.js` file; an
addon has one spelling (`examples/jsm/…js`), as the package ships no minified addon.

**Mermaid's address (plan's call).** The design names the bytes (`mermaid.mjs` in the reader library's package) but not
the address a page writes. A page loads Mermaid 12.1.0 as an ES module by its package's documented module file:
`https://cdn.jsdelivr.net/npm/mermaid@12.1.0/dist/mermaid.esm.min.mjs`, its `mermaid.esm.mjs` spelling, and the two
unpkg spellings; each is served by the reader library's `mermaid.mjs`, as a `data:` module whose `mapName` is that
address. No classic (`mermaid.min.js`) spelling is listed, because the shipped bytes are a module. Before building on it,
the worker checks that `mermaid.mjs`'s default export carries the calls a page makes (`initialize` and `run`); if it does
not, it stops and mails the coordinator, since the design's sentence could not be built as written.

**Mermaid's digest.** Its row records `bytes` and names the manifest entry; it holds no digest of its own. A
`/assets/assets.json` import of the reader library is admitted in `libraryAssets.ts` only (LIB.4's `LIBRARY_HOMES` row).
If the package's `exports` does not admit that path, the worker mails the coordinator, and never copies the value.

- [ ] **Step 1: Write the failing tests** in `pwa/test/mockup-libraries.test.ts`:
  - "digests": for each three.js, Chart.js and D3 row, SHA-256 of the installed file under `pwa/node_modules` equals
    its `sha256`, and its size equals `bytes`; Mermaid's row has no `sha256` of its own, names
    `mermaid/mermaid.mjs`, its `bytes` equals the installed file's size, and the manifest's entry equals the installed
    file's SHA-256.
  - "addresses": `listedFileOf` answers the row for `https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js`,
    its `.min.js`, the unpkg spelling, `https://cdn.jsdelivr.net/npm/chart.js@4.6.2/dist/chart.umd.min.js`, and each of
    Mermaid's four spellings; it answers `null` for `three@0.187.0`, `mermaid@12.4.1`,
    `three@0.185.1/build/three.cjs`, `http://cdn.jsdelivr.net/…`, a query or fragment appended, and
    `cdn.jsdelivr.net.example.org`.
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
  `pwa/src/docs/mockup/census.ts` (`censusOf`, `loaderUnfit`), `pwa/src/docs/mockup/modules.ts` (`readImportMap`),
  `pwa/src/docs/mockup/ports.ts` (`MockupRefVerdict`), `pwa/src/docs/mockup/exportMockup.ts` (`missingWhy`), and
  `pwa/src/docs/docsText.ts` (`mockupVerdictSentence`, which gains the two arms, and the `MOCKUP_VERDICT_SENTENCE` table)
- When: the whole task starts once TW has merged and LIB-1 holds its claim on `docsText.ts` (§ "Waves, order and
  boxes")
- Test: `pwa/test/mockup-plan.test.ts`, `pwa/test/mockup-load.test.ts`, `pwa/test/mockup-census.test.ts`,
  `pwa/test/mockup-loader.test.ts` (the import map cases), `pwa/test/mockup-export.test.ts`,
  `pwa/browser/docs-mockup-libraries.browser.test.ts` (new)

**Interfaces:**
- Consumes: `listedFileOf`, `loadListedFile`, `listedDigest`, `LISTED_FILES`.
- Produces: `MockupRefVerdict` gains `{v: 'listed', file: ListedFile}` (written in, counted apart from the 64-asset,
  5 MiB budget, and charged against the frame's cap as a use under `buildMockupSrcdoc`'s existing cut, each write
  counted, so a module written twice is charged twice; a listed row the cut keeps out is `skipped: 'over-budget'`, and
  `census.ts#loaderUnfit` reads that as a cut, as it does for an `inline` row; review 5052's F3) and `{v: 'listed-failed', file: ListedFile, why: 'digest' | 'load'}` (not written in).
  `exportMockup.ts#missingWhy` answers both explicitly, never through its `default` arm: a saved file keeps a listed
  address as written, where it loads from the CDN, so both answer `'external'`.
  `readImportMap` answers `{ok: true, entries, integrity}`, `integrity` the map's `integrity` object's entries.

Rules (design §3.2, §3.3): a reference in `<script src>`, an import map entry or an `import` that `listedFileOf`
recognises is replaced by the shipped bytes; a classic script as inline text; a module as a `data:` module named by the
frame's import map at its `mapName`; each module's own relative imports rewritten to `mapName`s. The text is checked
against `listedDigest` before it is written; a mismatch is `listed-failed`. Only the files the page names are loaded.

The import map, as the design's own example writes it:
- **`integrity` is admitted.** `modules.ts#readImportMap` today refuses any top-level key but `imports`, `integrity`
  included, so a page following design §3.2's advice has its whole map refused. It now admits a top-level `integrity`
  object whose values are strings, beside `imports`; `scopes` and every other key still refuse the map whole. The built
  map removes the `integrity` entries for the addresses it replaced, and only those; an `integrity` attribute on a
  replaced `<script src>` is removed the same way. Its doc comment says so.
- **A prefix entry naming a listed directory.** `"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.185.1/examples/jsm/"`
  is read today (a URL value under a key ending in `/` is admitted; a path value is not). An import the page makes
  through it is resolved as the browser resolves it, by the longest matching key. That resolver is new code,
  `modules.ts#longestMapKey(keys, name)`, beside `modules.ts#mapNames`, which only answers whether some key maps a name;
  the "prefix form" case below holds it to two keys that both match. The
  resolved address is matched by `listedFileOf`. A listed file is written in at its `mapName`; the built map keeps the
  prefix entry for anything the page imports through it that is not listed, which stays an external address, offered by
  Load external as today.

Census words, added to `MOCKUP_VERDICT_SENTENCE` **(plan's call: the design's Figure 2 gives only the words "this
library could not be loaded"; the rest are written here)**:
- `listed`: "shipped with the console as {library} {version}"
- `listed-failed` with `why: 'digest'`: "{library} could not be loaded", the design's own words
- `listed-failed` with `why: 'load'`, the page read and then the library's chunk could not be loaded (offline before
  the chunk was ever cached is the case a person meets): "{library} could not be loaded, so this page was shown without
  it. Reload the console once this device has a connection, then open this page again." (the coordinator's rulings of
  2026-12-05 on review 5050's G9 and review 5052's F2: the sentence says what happened and names an act that always
  re-reads; Run scripts re-reads nothing, since it rebuilds the frame from the result the view already holds, and no
  new mechanism joins it). Whether opening the page again without a reload would be enough is unmeasured.
- An unlisted version of a listed name, after the external sentence: "the console ships {library} {version}"

- [ ] **Step 1: Write the failing tests.**
  - `mockup-plan.test.ts` "listed address": a page naming each listed address plans it `listed`, offers no Load
    external for it, and leaves the asset budget's counts unchanged.
  - "near miss": `three@0.187.0` plans `external` with the "ships three 0.185.1" line; a sibling file keeps today's
    in-walls loader.
  - `mockup-load.test.ts` "wrong digest": a loader stub returning text whose digest differs answers `listed-failed`
    and writes nothing; "integrity removed": the built page holds no `integrity` attribute on a substituted reference,
    and its map no `integrity` entry for a replaced address while one for an unreplaced address stays;
    "relative imports": `three.module.min.js`'s `./three.core.min.js` resolves through the frame's import map;
    "listed text is charged": a page that fits the cap alone, naming Chart.js, with the cap left too small for it,
    builds with the listed row `skipped: 'over-budget'` and `loaderUnfit` answering `page`, and a listed module both a
    page `src` and imported is charged for each write.
  - `mockup-loader.test.ts` "integrity key admitted": a map with `imports` and `integrity` is read, with both; one with
    `scopes` is still refused whole, and one with `integrity` whose value is not an object of strings is refused.
  - `mockup-plan.test.ts` "prefix form": the design's §3.2 example map, with a module script importing
    `three/addons/controls/OrbitControls.js`, plans three.js and the addon `listed` and offers no Load external; an import
    of an unlisted addon through the same prefix plans `external`; with a second, shorter key that also matches
    (`"three/": …`), the import resolves through the longer key (`longestMapKey`).
  - `mockup-census.test.ts` "every verdict has a sentence": `mockupVerdictSentence` answers a non-empty sentence for
    both new verdicts (each `why` of `listed-failed` included), so the switch stays exhaustive.
  - `mockup-export.test.ts` "listed is external in the export": a page with a `listed` and a `listed-failed` reference
    saves each as written and lists it `external`, never `refused`.
  - `mockup-census.test.ts` "listed words": each sentence above, verbatim.
  - `docs-mockup-libraries.browser.test.ts` "each listed address renders": a fixture page per library (a three.js scene
    built in code, a Chart.js bar chart, a D3 SVG axis, a Mermaid flowchart loaded by its documented module address)
    runs with Run scripts and no Load external, and draws (canvas pixels non-blank; SVG has its nodes); and the design's
    own example page, its addon imported through the prefix, draws with no Load external.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement**: Step 3b's commit first, then the planner, the import map, `longestMapKey` and the export.
- [ ] **Step 3b:** in one commit, the union change in `ports.ts` and `mockupVerdictSentence`'s two arms with the census
  sentences (LIB-1 holds its claim on `pwa/src/docs/docsText.ts`, TW having merged); run `mockup-census.test.ts` red,
  then green, and pwa's `tsc --noEmit`.
- [ ] **Step 4: Run** them and `pwa/test/mockup-policy.test.ts`, `pwa/test/mockup-view.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): a listed library address is written in from the console's own bytes (LIB.2)`.

### Task LIB.3: The three.js policy builder (Q3)

**Files:**
- Modify: `pwa/src/docs/mockup/policy.ts` (a new builder beside `mockupCsp`), `pwa/src/docs/mockup/load.ts`
  (`buildMockupSrcdoc` builds the page's policy meta, `metaFor(mockupCsp(extra))` on `main`: it chooses
  `mockupCspWithThree(extra)` when its plan holds a `listed` three.js row), `pwa/src/docs/mockup/policy.ts`'s and
  `pwa/src/docs/mockup/shim.ts`'s header comments that say `connect-src` falls back to `'none'` (design §10 item 6).
  `MockupView.tsx` is not edited: `MockupFrame` reads the policy back from the page's meta (`cspOfPage`), so its `csp`
  attribute follows the meta.
- Test: `pwa/test/mockup-policy.test.ts`, `pwa/test/mockup-load.test.ts`, `pwa/browser/docs-mockup-libraries.browser.test.ts`

**Interfaces:** Produces `mockupCspWithThree(extra: readonly HttpsOrigin[]): string`: `mockupCsp(extra)` with
`connect-src data: blob:` appended, exactly. **(plan's call)** The directive is appended at the end, after
`form-action 'none'`, so the two policies differ by one `; connect-src data: blob:` suffix.

The corrected comments say: `MOCKUP_CSP` has no `connect-src`, so it falls back to `default-src 'none'`; a frame whose
page loads three.js runs under `mockupCspWithThree`, whose `connect-src data: blob:` lets `fetch` read bytes the page
already holds; neither governs a peer connection (design §1.3, T18).

- [ ] **Step 1: Write the failing tests.**
  - `mockup-policy.test.ts` "one directive": `mockupCspWithThree(x)` equals `mockupCsp(x) + "; connect-src data: blob:"`
    for `x` empty and for two origins; `MOCKUP_CSP` equals its literal of `main` byte for byte.
  - `mockup-load.test.ts` "chosen by the plan": the built page's first bytes are `metaFor(mockupCspWithThree(extra))`
    only when a `listed` three.js row is in the plan, and `metaFor(mockupCsp(extra))` otherwise (a Chart.js page, a
    page with an unlisted three.js version).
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
- Modify: `pwa/test/docs-scans.test.ts`: `LIBRARY_HOMES` gains two rows, each for `src/docs/mockup/libraryAssets.ts`
  only and each before the general `?raw` rule: the Mermaid module asset (`/assets/mermaid/mermaid.mjs?raw`) and the
  reader library's manifest (`/assets/assets.json`); a planted control puts each import in `src/docs/MockupView.tsx`
  and expects one `library:/assets` hit each
- Test: new `pwa/test/mockup-libraries-built.test.ts` (reads the built `dist/`, as `pwa/test/reader-built.test.ts` does)

`pwa/vite.config.ts` sets no `build.manifest`, and this task does not turn one on: the test finds chunks as
`reader-built.test.ts` does, from the built `index.html`'s module scripts and the files under `dist/assets/`, following
each chunk's own static `import` statements in its text.

- [ ] **Step 1: Write the failing tests.**
  - "no entry reaches a library": no chunk the built `index.html` loads, nor any chunk reached from one through static
    `import` statements, holds a listed file's text (found by content, as `reader-built.test.ts` finds the Mermaid chunk).
  - "not precached": `sw.js`'s `precacheAndRoute` list holds no library chunk; the highlight and parse worker chunks
    are still precached (the existing `pwa/test/markdown-worker-built.test.ts` stays green).
  - "cache first": `sw.js` holds one `CacheFirst` route whose pattern matches every library chunk name and no other
    asset.
  - Browser, in `pwa/browser/docs-mockup-libraries.browser.test.ts`, "a library chunk from the cache with the network
    cut" (the coordinator's ruling of 2026-12-05 on review 5050's G9): the console opened with its service worker allowed
    (`pwa/browser/app.ts`'s `serviceWorkers: 'allow'`), a Chart.js page run once online, then the context's network cut
    (`setOffline(true)`), and the same chunk asked again: it is answered from the cache and the chart draws. "The
    census after a failed chunk" (review 5052's F2): a library chunk's own request refused (the context's route aborts
    that chunk's address) while the page read succeeds, and the census says the `listed-failed` `load` sentence; then
    the refusal is lifted, the console's document reloaded, the page opened, and the chart draws. Neither
    proves a page opens offline: the page itself is read from the console's server, so a page is not opened offline
    (design §3.3's Offline row, as amended in this plan's pull request).
- [ ] **Step 2-4:** Run red, implement, run green with `pwa/test/reader-built.test.ts`, `pwa/test/fonts-built.test.ts`.
- [ ] **Step 5: Commit** `build(pwa): listed libraries are lazy chunks, cached on first use, never precached (LIB.4)`.

### Task LIB.5: The notices

**Files:** Create the design's one notices file (§3.1) as `pwa/public/licenses/listed-libraries-NOTICES.txt`, under the
existing home of the licence texts the build ships verbatim (pinned by `pwa/test/pdf-dependency.test.ts`, and kept out
of the service worker's app shell by `pwa/src/lib/sw-denylist.ts`, D-5095; at the site's root the shell would answer it
once the worker is installed): for each listed library, its name, its version, and its installed package's licence
file byte for byte, copyright line included (three.js MIT, Chart.js MIT, D3 ISC, Mermaid MIT). Mermaid's comes from the
package that ships its bytes, the reader library's; if that package carries no Mermaid licence text, the worker mails
the coordinator and never writes one from memory. No file outside `licenses/`, so the service worker's denylist needs no
change. Test: in `pwa/test/mockup-libraries.test.ts`, "notices": the file names every `ListedLibrary` at its version,
and holds each installed licence file's text exactly.

- [ ] **Steps:** red, write, green. **Commit** `docs(pwa): the listed libraries' notices, under licenses/ (LIB.5)`.

### Task LIB.6: Hand-off

- [ ] Run the pwa suite files above, `pwa/test/docs-scans.test.ts`, pwa's typecheck and `npm run build`. Write the
  wave's note `docs/superpowers/programs/native-docs-reader/lib1-libraries.md` (sizes measured, chunk names). Push once.

## Wave LIB-2 — the cap's terms and the render budget

**Files (the wave's claim):**
- new `pwa/src/docs/mockup/frameCap.ts`; `pwa/src/docs/mockup/policy.ts`, `load.ts`, `pwa/src/docs/MockupView.tsx`
  (the cap's import only)
- tests: `pwa/test/mockup-policy.test.ts`, `pwa/test/mockup-loader.test.ts`; new `pwa/browser/worst-case-page.mjs`,
  `pwa/browser/write-worst-case-page.mjs`, `pwa/browser/docs-mockup-worst-case.browser.test.ts`,
  `server/test/docs-lab-branch-served.test.ts`
- the note `docs/superpowers/programs/native-docs-reader/lib2-render-budget.md`

### Task LIB.7: The terms

**Files:** Create `pwa/src/docs/mockup/frameCap.ts`; modify `pwa/src/docs/mockup/policy.ts`, `pwa/src/docs/mockup/load.ts`,
`pwa/src/docs/MockupView.tsx` (each reader's import of the cap); test `pwa/test/mockup-policy.test.ts`,
`pwa/test/mockup-loader.test.ts`.

**Where the cap lives (plan's call).** The helper and seed terms come from `memoryHelper.ts`, which writes its seed with
`pwa/src/docs/mockup/modules.ts#scriptJson`; `modules.ts` imports `policy.ts`. So `policy.ts` cannot import the terms
without an import cycle, whose order of evaluation would decide whether they exist when the cap is computed. The
cap moves to a new L1 file, `frameCap.ts`, which imports `policy.ts`, `libraries.ts` and `memoryHelper.ts`, and which
none of them imports. `policy.ts` keeps today's derivation under the name `MOCKUP_PAGE_SRCDOC_CHARS` (the page and asset
part), and `frameCap.ts#MOCKUP_MAX_SRCDOC_CHARS` is that plus the terms below. The move is its own commit first, with no
term added (`frameCap.ts` answers `MOCKUP_PAGE_SRCDOC_CHARS` as it is, every reader's import moved, and the D-8662 cases
in `mockup-policy.test.ts` green before and after, only their imports changed); the terms are the next commit.

**Interfaces:** Consumes `LISTED_FILES` (LIB.1) and, from M2a's `memoryHelper.ts`, `MEMORY_HELPER_CHARS` (the
seedless helper's own exact length) and `MEMORY_SEED_MAX_CHARS` (the most characters a seed adds beyond it), each
derived there from the real helper text and the real seed writer (M2a.3) and pinned there by its own case. Produces
`frameCap.ts#MOCKUP_MAX_SRCDOC_CHARS`, `frameCap.ts#LISTED_FILES_CHARS`.

The derivation gains these terms and no literal:
- the seedless helper, `MEMORY_HELPER_CHARS`, on every outcome (the coordinator's ruling of 2026-12-05 on review 5050's
  N14: from M2b every scripted opening carries the helper, so a page at today's cap must still open whatever LIB.8
  finds; D-9377);
- the listed files, `LISTED_FILES_CHARS`, only on a measured pass: for a module,
  `` `data:text/javascript;base64,`.length + 4 * ceil(bytes / 3) `` plus its import map entry as `scriptJson` writes it;
  for a classic script, its text and its `<script>` tags; summed over `LISTED_FILES`;
- the seed, `MEMORY_SEED_MAX_CHARS`, as M2a derived it, only on a measured pass;
- and the policy meta at its longest, on every outcome: today's derivation counts `metaFor(MOCKUP_CSP)`, but a three.js page carries
  `metaFor(mockupCspWithThree([]))`, 25 characters more, so the meta term becomes the longer of the two (review 5044's
  F5).

**(plan's call)** The listed-files and seed terms stay in the derivation only if LIB.8 measures the worst case within
budget. On a miss, and on an end that stays unmeasured after three runs, they are reverted before the push (LIB.8 Step
3; the coordinator's ruling of 2026-12-05 on review 5050's G3): the derivation is then `main`'s plus the helper's
length and the meta's correction, and listed text and the seed count against that cap; the `overPageCap` sentence
already answers such a page, with Open as artifact where the box has it.

**The old bound, commit by commit** (review 5050's G2). The D-8662 case "is the worst case the spec states, built from
the existing constants, and at most E4's measured render ceiling" holds two lines that move:
- its exact `toBe`, today `MOCKUP_MAX_SRCDOC_CHARS` equal to `DOCS_MAX_DOC_BYTES + 4 * Math.ceil(MOCKUP_MAX_ASSET_BYTES / 3)
  + MOCKUP_MAX_ASSETS * longestPrefix + metaFor(MOCKUP_CSP).length + MOCKUP_CLICK_GUARD.length + '<!doctype html>'.length`;
- its `toBeLessThanOrEqual(11_200_000)`.

The move commit (Step 1) changes only their import. The terms commit (Step 3) makes both lines name
`MOCKUP_PAGE_SRCDOC_CHARS` with that same right-hand side, unchanged, and still at most 11 200 000; the new case "cap
terms" (Step 2) takes the grown cap's exact `toBe`. The bound on the grown cap is written by LIB.8's commit, never
before it: on a pass, `MOCKUP_MAX_SRCDOC_CHARS` at most the length of the page LIB.8 measured rendering within budget,
a literal figure with its date and LIB.8's note named beside it (D-9376); on a miss or an unmeasured end, after the
revert, `MOCKUP_MAX_SRCDOC_CHARS` at most 11 200 000 again, which the cap with the helper's length still meets, and
LIB-2's note says D-9376 departs from nothing.

**Two existing cap cases go red at the grown cap** (review 5052's F4), and the terms commit keeps each bounding:
- `mockup-policy.test.ts` "a double-quote-heavy attribute page whose serialization alone passes the cap is refused"
  (about 11.4 M characters). On a pass the page-alone refusal is unreachable: a page of `DOCS_MAX_DOC_BYTES`, every
  byte serialized as six characters, with the prefix, stays below the grown cap. The case then asserts that bound
  against `MOCKUP_MAX_SRCDOC_CHARS`, and its page's serialization over `MOCKUP_PAGE_SRCDOC_CHARS`, the page's own
  constant; after a revert it holds as written.
- `mockup-loader.test.ts` A1, "a page within the budget whose modules pass the page cap is told why" (about 11.2 M). It
  is rebuilt sized from the grown cap, naming listed files where the asset budget alone cannot pass it, and still
  asserts `loaderUnfit` answers `page`.
Every other commit leaves both green.

- [ ] **Step 1:** the move commit, as above: run `mockup-policy.test.ts` and `mockup-loader.test.ts` green before and
  after, and the pwa typecheck. Commit `refactor(docs): the frame's cap in its own file, unchanged (LIB.7)`.
- [ ] **Step 2: Write the failing test** "cap terms": `MOCKUP_MAX_SRCDOC_CHARS` toBe `MOCKUP_PAGE_SRCDOC_CHARS +
  MEMORY_HELPER_CHARS + LISTED_FILES_CHARS + MEMORY_SEED_MAX_CHARS + (metaFor(mockupCspWithThree([])).length -
  metaFor(MOCKUP_CSP).length)`, each term recomputed in the test from the table, M2a's writer and the two policy
  builders, and the meta's correction counted once, as the difference; the two cases above are kept as stated there,
  in the same commit.
- [ ] **Steps 3-5:** red, implement (with the two D-8662 lines moved to `MOCKUP_PAGE_SRCDOC_CHARS` as above), green,
  commit `feat(docs): the frame's cap carries the helper, the listed libraries and a full seed (LIB.7)`.

### Task LIB.8: The render budget (design §10 item 5)

**The budget, stated before anything is measured: 2.0 s (plan's call).** It is how long a person will wait for the
heaviest page the walls admit to appear, not a prediction of the measurement: the median of five opens of the
worst-case page, from setting `srcdoc` to the frame's `load` event, in the desktop Chromium full build the browser leg
uses. The outcome is open. The base spec's E4 measured pages up to 11.2 M characters in 0.18 to 1.35 s, but it timed
`data:` images, not megabytes of library script, so it does not predict this page. A miss is a real outcome, with the
design's consequence: the cap stays (gaining only the helper's own length, LIB.7), and such a page answers "too large
to run here". On the phone (IP-L4) the budget
is 4.0 s (plan's call; its follow-up is under Later).

**The base, timed in the same run.** The box this runs on is shared, so the same run first times today's worst case,
the page D-8662's derivation bounds (a 2 MiB page and 64 assets totalling 5 MiB, no listed file, no seed), five opens.
If that base's median is over E4's recorded worst, 1.35 s, the box is too loaded to judge: the verdict is
**unmeasured**, never a miss, and the run is repeated later; the note records each attempt.

**The worst-case page,** built by one generator, `pwa/browser/worst-case-page.mjs`: a pure function `worstCasePage()`
(no Node import, so the browser case imports it) answering a 2 MiB page naming every listed file (all eight three.js
files, Chart.js, D3, Mermaid) by its listed address, and 64 sibling assets totalling 5 MiB; and
`pwa/browser/write-worst-case-page.mjs`, which writes them into a directory it is given (AP-R's lab branch uses it).
A second form, `worstCasePage({listed: false, seed: false})`, names no listed file and fills no memory; the writer writes
both, and the case asserts the second form, built with a `none` opening, fits the reverted cap (`MOCKUP_PAGE_SRCDOC_CHARS`
plus the helper's length and the meta's correction), for IP-L4 after a miss (review 5052's F5).
The page's own script shows `performance.now()` at its `load`; and, for IP-L4, when its seed holds less than a full
page it fills its memory with `pageMemory.save` to the worst case below and says "memory full, reload", so the next
opening carries a full seed. The
case reads them through the real planner and the real builder, `buildMockupSrcdoc`, with a stubbed reader, and gives
the builder M2a's `{mode: 'keep'}` opening with a seed of 1 000 keys whose keys and values total 256 KiB, each value a
string of characters `scriptJson` writes as six, so the helper and the seed are the ones M2a ships.

**Padded to the cap** (review 5050's G2). The cap is a loose upper bound (six characters per seed byte, numbers at
`Number.MAX_SAFE_INTEGER`, the longest MIME prefix on every asset), so the real builder's page falls short of it, and
a page shorter than the cap proves nothing about the largest page admitted. Before padding, the case asserts that the
build answered ok with no row `skipped` or `listed-failed`, so the padding cannot hide a cut (review 5052's F3). The case
therefore appends one inert HTML
comment of ASCII filler at the end of the built page's body until its length equals `MOCKUP_MAX_SRCDOC_CHARS` exactly,
asserts that equality, and times that page; the note records the filler's length. The bound LIB.7 writes on a pass is
then "the cap is at most the length rendered within budget", and the length is the cap's own.

**Files:** Create the two generator files and `pwa/browser/docs-mockup-worst-case.browser.test.ts`, which runs only
under `CCRC_MEASURE=1`, the browser leg's one measuring switch (`pwa/browser/measurement.ts#MEASURE`, used as
`describe.runIf(MEASURE)` in `pwa/browser/docs-print.browser.test.ts`), so CI never times it; the note
`docs/superpowers/programs/native-docs-reader/lib2-render-budget.md` records the base's five times and median, the
worst case's five times and median, the page's own clock beside each (below), the box's load, the built length, the
filler's length, and the verdict.

**The browser.** The case needs the desktop Chromium full build (the frame is isolated only there). On a box whose
shared browser cache holds no full build, the verdict is **unmeasured**: the worker reports it and installs nothing
(§ "What no build worker does").

**The lab branch is served** (the coordinator's ruling of 2026-12-05 on review 5050's N22 and N23). AP-R opens the
heavy page from a local-only branch with no slash in its name, through the Docs reader's branch view, so this wave
proves that view serves it: `server/test/docs-lab-branch-served.test.ts`, through `makeCcdHarness` on a fixture HOME and
a fixture git repository with no remote (never the live home), writes the generator's output with
`write-worst-case-page.mjs`, commits it by plumbing on a local branch `lab-interactive-pages-worst-case`, and asks the
committed read at `?ref=lab-interactive-pages-worst-case` for the page and one asset: each answers ok with the written
bytes, the 2 MiB page included. If that read cannot be built on a fixture, the note says the branch view is
unmeasured, and AP-R checks it on the project before the coordinator raises the item.

**The page's own clock (for IP-L4).** No page can see the console set `srcdoc`, so the phone reads the page's clock: the
worst-case page records `performance.now()` at its own `load` event, which counts from its document's time origin, the
start of the frame's navigation. The case records that figure beside the harness's for each open. **(plan's call)** They
agree when the page's median is within 15 % of the harness's median or within 150 ms of it, whichever is larger; if they
agree, IP-L4 reads the page's figure; if they do not, the worker mails the coordinator and IP-L4 waits.

- [ ] **Step 1:** Write the measuring case "worst case within budget": times the base, then builds the worst-case page,
  asserts no row was skipped or failed, pads it to the cap and asserts its length equals `MOCKUP_MAX_SRCDOC_CHARS`, opens it five times, records both
  clocks, and asserts the median is at most 2 000 ms, unless the base answered unmeasured. Write the served-branch case.
- [ ] **Step 2:** Run it with `CCRC_MEASURE=1` through `ccrc test --`. Record the result in the note.
- [ ] **Step 3:** Unmeasured (a loaded base, or no full browser build): repeat later, at most three runs. Still
  unmeasured after the third, or over budget: revert LIB.7's listed-files and seed terms before the push (one commit;
  the move, the helper's length and the meta's correction stay), set the old bound back to 11 200 000 as LIB.7 says, and
  say so in the note and the wave-done; a later small wave may measure again (the coordinator's ruling of 2026-12-05 on
  review 5050's G3). Within: keep, and write the bound as LIB.7 says.
- [ ] **Step 4: Commit** `test(docs): the worst-case page's render time against its budget (LIB.8)`. Push once.

---

## Wave M1 — the store and its doors

**Files (the wave's claim):**
- new `shared/pageMemory.ts`, `server/src/coord/pageMemoryPolicy.ts`, `pageMemoryStore.ts`, `pageMemoryRoutes.ts`
- `server/src/coord/schema.ts`, `server/src/server.ts`, `shared/refusal.ts`, `CLAUDE.md` (the box-token bullet)
- tests: new `server/test/page-memory-vocab.test.ts`, `page-memory-store.test.ts`, `page-memory-batch.test.ts`,
  `page-memory-routes.test.ts`, `server/test/single-definition/page-memory.test.ts`; `server/test/coord-db.test.ts`,
  `server/test/single-definition/core-vocab.test.ts`, the five rewinding suites of M1.2, and M1.5's census, gate, mask,
  ring and refusal tests
- the note `docs/superpowers/programs/native-docs-reader/m1-store.md`

`server/src/auth/gate.ts` is not in the claim: no door takes an `EXEMPT` row, and the only prose of it that
`server/test/auth-gate.test.ts` reads, "THE NINE REASONS, and there are only nine:", does not move (review 5050's N17).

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
// The seed M2a writes into the frame (design §7.2): each value as the JSON text the store keeps and the wire carries,
// so the helper parses it on every read and hands the page a fresh copy (design §4.1). Whether the opening may save is
// not in the seed: the helper writer reads it from the opening's mode (M2a.3), its one home (review 5050's N25). Its
// size bound is derived by M2a from the real writer.
export interface PageMemorySeed {
  readonly nonce: string; readonly epoch: number; readonly revision: number;
  readonly values: readonly (readonly [key: string, valueJson: string, rev: number])[];
}
export const PAGE_MEMORY_WHY = ['value-too-large','page-full','project-full','box-full','too-fast','looks-secret',
  'changed-elsewhere','cleared-elsewhere','not-kept-here','no-memory-here','not-accepted'] as const;
export type PageMemoryWhy = typeof PAGE_MEMORY_WHY[number];
export const DEFAULT_VIEW = ':default'; export const FOLDER_VIEW = '-';
export function branchView(branch: string): string;            // 'refs/heads/' + branch
export function folderScope(label: string, digest16: string): string;  // 'folder:<label>@<digest16>'
export function isPageMemoryWord(tok: string): boolean;        // for the kebab census: PAGE_MEMORY_WHY and PAGE_MEMORY_REFUSALS
// Wire: PageMemoryRead, one arm per fact (review 5050's N25):
//   {ok: true, held: true, values: {key, value, rev}[], revision, epoch, anchor, defaultRef, room, handle}, a page with a row;
//   {ok: true, held: false, room}, a page with no row yet: no values, no anchor, no default ref and no handle; the console
//   seeds it as revision 0, epoch 0 with no values, the numbers M1.2 creates a row with on its first landing batch.
// PageMemoryBatch {id, epoch, place, changes: {key, value?: string, seenRev}[]}, the PUT's whole body (the page itself
//   rides the query string, as on the read; review 5050's A7),
// PageMemoryPlace = {kind:'default', servedRef, servedVia} | {kind:'branch', servedAt?} | {kind:'folder'},
// PageMemoryAnswer {ok, revision, prev, results: ({key, ok: true, rev} | {key, ok: false, why} | {ok: false, why:
//   'looks-secret'})[]}, one row per change in the batch's order; a key refused as secret-looking has the keyless row
//   (review 5052's F1),
// PageMemoryRevision {ok, revision, epoch}, PageMemoryListRow, PageMemoryList, PageMemoryClear, PageMemorySeed.
```
The key rule (1 to 200 code points, no control character, no lone surrogate) and the value rule (JSON types, finite
numbers, plain objects, depth 32) are functions here too, `admitPageMemoryKey` and `admitPageMemoryValue`, so the
frame's helper, the worker, the console and the server share one definition.

**The read's `handle` (plan's call).** Design §6.2's read row lists no handle; the read answers the page's handle in its
`held: true` arm because the bar's Clear (M2b.3) clears one page by `{handles: [handle]}`, the clear door's only
one-page form. A page with no row has nothing to clear, so its arm carries none; once a save has made its row, the bar
reads the page again for the handle before it clears.

- [ ] **Step 1: Write the failing tests** "limits at, below and above each bound": a key of 200 code points admitted, 201
  refused; a key of 200 astral code points (400 UTF-16 units, 800 bytes) admitted; a key holding a lone surrogate
  (`'\uD800'`) refused, and one of lone surrogates only refused; a control character refused; a value of exactly 65 536
  bytes of JSON admitted and 65 537 refused; depth 32 admitted, 33 refused; `NaN`, `Infinity`, a `Date`, a class instance
  refused; `PAGE_MEMORY_MAX_MESSAGE_UNITS` equals 66 448 and `PAGE_MEMORY_RATE_MAX` equals 4 000, recomputed.
- [ ] **Steps 2-5:** red, implement, green (and `shared/pageMemory.ts` imports only `shared/refusal.ts`: the ring
  pins), commit
  `feat(shared): page memory's vocabulary and every limit, once (M1.1)`.

### Task M1.2: The migration and the one writer

**Files:** Modify `server/src/coord/schema.ts` (the next free slot, measured at build time: `main` holds 159 entries on
2026-12-05, so the slot is 160 unless another lands first; its banner line; both tables and an index on `scope`, as
design §6.1). Create `server/src/coord/pageMemoryStore.ts`. Tests: `server/test/coord-db.test.ts`,
`server/test/page-memory-store.test.ts`, new `server/test/single-definition/page-memory.test.ts`,
`server/test/single-definition/core-vocab.test.ts` (`HANDLE_HOLDERS`), and the five suites that rewind the schema:
`server/test/adaptive-cap-store.test.ts`, `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
`overlord-consent-store.test.ts` and `run-close-switch.test.ts`.

**Build order.** M1.3 is built before this task's `applyBatch` step, which consumes M1.3's `BatchVerdict` (review 5050's
A7); the migration and the reads come first.

**Interfaces:** Produces, in `pageMemoryStore.ts`:
```ts
export interface PageKey { readonly scope: string; readonly view: string; readonly section: string; readonly path: string }
export interface PageRow {
  readonly handle: string; readonly revision: number; readonly epoch: number; readonly anchor: string | null;
  readonly defaultRef: string | null; readonly servedAt: string | null; readonly recentBatches: readonly string[];
}
```
and `readPage(db, key: PageKey)`, `readRevision(db, key)`, `applyBatch(db, key, batch, verdict: BatchVerdict, savedBy, now)`,
`listPages(db, {dark})`, `clearPages(db, form)`, each synchronous over `DatabaseSync` by argument. A page's row is created
by the first batch that lands on it, at revision 0 and epoch 0, before the batch raises its revision. The list answers each
row an opaque `handle` (design §10 item 8). **(plan's call, ruled by the coordinator on 2026-12-05)** The handle is
random: 128 bits from the server's cryptographic source (`crypto.randomBytes(16)`, 32 lowercase hex), minted when the
page row is created and kept in its own column, `handle TEXT NOT NULL UNIQUE`, beside design §6.1's columns. It is
never reused, survives a clear (a clear keeps the row), names no path or digest, and cannot be guessed, so a caller
cannot clear a page it cannot list (while dark the list hides outside-folder pages, and with them their handles). The
row's key is the declared primary key of design §6.1, `(scope, view, section, path)`, never an implicit row number, so
a `VACUUM INTO` backup and its restore cannot renumber what a handle names.

- [ ] **Step 1: Write the failing tests.**
  - `coord-db.test.ts`: the file pins the version in two cases, each with its own comment list of `MIGRATIONS` entries:
    one pins `COORD_SCHEMA_VERSION` and `MIGRATIONS.length`, the other `COORD_SCHEMA_VERSION` alone; every pin moves by
    one and each list gains the new entry's line;
    the banner case holds; a new case in the migration's own `describe`, "an older build opens the newer file": set
    `user_version` to `COORD_SCHEMA_VERSION + 3`, reopen, the database reads as-is and the older tables answer.
  - The five rewinding suites: each drops every later migration's tables and reopens at an older `user_version`; each
    also drops the new slot's two tables and its index, or the reopen replays the migration over tables that exist and
    `openCoordDb` refuses. Run each file alone, red before and green after.
  - `page-memory-store.test.ts` "handles": two pages get two distinct 32-hex handles; a clear keeps a page's handle;
    a page created after a clear of another never takes its handle; the table declares its primary key.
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
PageMemoryBatch, room: {project, box}, looksSecret: (text: string) => boolean): BatchVerdict` (design §6.3's seven
steps, in order); `placeVerdict(page, place): 'ok' | 'no-memory-here'` (§5.3's server half); `batchIdOk(id)`; and
```ts
export type BatchVerdict =
  | { readonly kind: 'answered-before'; readonly answer: PageMemoryAnswer }   // a retried batch (step 2)
  | { readonly kind: 'apply'; readonly results: PageMemoryAnswer['results'];  // one per key, in the batch's order
      readonly removals: readonly string[]; readonly sets: readonly { key: string; value: string }[]; readonly servedAt: string | null;
      readonly defaultRef: string | null };
```

**A key that looks secret (the coordinator's ruling of 2026-12-05 on review 5050's G4).** `looksSecret` is asked of each
change's key as well as of its value, by the same probe and with the same per-key refusal, `looks-secret`: the design's
reason, that the console's answer mask would alter it on the way back, holds for a key, which comes back in the read's
`values[].key` and the write's `results[].key`. No answer is exempted from the mask. A key refused this way leaves no key text
anywhere: its result row is `{ok: false, why: 'looks-secret'}` with no `key`, matched to its save by its place in the
batch, and the answer kept in `recentBatches` is stored the same way, so nothing of the key reaches `coord.db`, a backup
or the answer mask (the coordinator's ruling of 2026-12-05 on review 5052's F1).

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
  - "a key that looks secret": a change whose key the masker would change, with a plain value, is refused
    `looks-secret` and nothing of it is stored: not in the values table, and not in `recentBatches`, whose stored
    answer holds its row at its place with no `key`; the batch's other keys are answered as they would be without it.
  - "record": a batch that lands raises the revision by one and answers `prev`; a batch where nothing lands keeps it.
  - "malformed id": an id not 32 lowercase hex refused by `batchIdOk`.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(coord): a page memory batch's verdict, key by key (M1.3)`.

### Task M1.4: The doors

**Files:** Create `server/src/coord/pageMemoryRoutes.ts`; modify `server/src/server.ts` (call its registrar inside the
docs plugin's scope, the `app.register` block in `buildServer` that calls `installDocsRequestPolicy` and
`installDocsResponsePolicy`, after the docs registrars already there; compose `looksSecret` from the masker exactly as
`shared/docsTracker.ts#docsSettingsMaskRefusal`'s caller does, and pass the folder reader and the node it reads on);
`shared/refusal.ts` (`PAGE_MEMORY_REFUSALS`: `bad-batch` 400 and `folder-unmeasured` 503, statuses beside them; the
folder twins' `auth-off` and `unauthenticated` through the existing words). Test: `server/test/page-memory-routes.test.ts`.

**The docs wall (ruled by the coordinator on 2026-12-05, review 5044's F1).** The file, its owner (C5) and its paths
stay as the design has them, and the doors gain the docs plugin's policies by being registered inside its scope:
- the request policy, `server/src/docs/policy.ts#docsProvenance`, refuses a navigation (`Sec-Fetch-Mode: navigate`), a
  request from another site (`Sec-Fetch-Site` other than `same-origin`) and a request without the marker header
  (`shared/docs.ts#DOCS_REQUEST_HEADER`, `x-ccrc-docs: 1`), answering 403 `foreign-request`, on every door and while
  sign-in is dark too, before the account gate's door logic runs;
- the plugin's error handler answers a body the framework refuses, one over `PAGE_MEMORY_MAX_BODY_BYTES` included, 400
  `bad-query` with `why: 'body'`. So no door declares a 413 word: an over-limit body is `bad-query`;
- the response policy (`installDocsResponsePolicy`) applies to every answer, as to every docs answer.

The console's calls (M2a.2, M2b) send the marker, as `pwa/src/lib/api.ts`'s docs calls already do.

**Interfaces (Produces),** design §6.2:
- `GET /api/docs-page-memory?project&view&section&path` and `GET /api/docs-page-memory/folder?label&section&path` →
  `PageMemoryRead`, its `held: true` arm for a page with a row and its `held: false` arm for a page with none (M1.1).
- `PUT /api/docs-page-memory?project&view&section&path` and `PUT /api/docs-page-memory/folder?label&section&path`, body
  exactly `PageMemoryBatch`, its `place` nested as the type has it, limit `PAGE_MEMORY_MAX_BODY_BYTES` set on the route →
  `{ok, revision, prev, results}`.
- `GET /api/docs-page-memory/revision` and `GET /api/docs-page-memory/folder/revision` → `{ok, revision, epoch}`.
- `GET /api/docs-page-memory/list` → rows `{handle, project | label, earlierFolder?, view, section, path, keys, bytes,
  savedAt}`, and while dark `{rows (project pages only), folderPages: n}`.
- `POST /api/docs-page-memory/clear`, body exactly one of `{handles: string[]}`, `{project}`, `{all: true}` → `{ok, cleared}`.

The gate is the dark-allowed form the rank door uses: the actor is
`server/src/auth/attributionIdentity.ts#consoleSubject`'s answer, `flag-off` while sign-in is dark, recorded as
`savedBy`. The folder twins refuse `auth-off` while dark, before any read. A folder twin reads the folder list through
`server/src/docs/ports.ts#DocsFolderReader`'s `list(at: DocsNodeId)`, on the same node the docs plugin's folder read
doors pass it (read it from `registerDocsFolderReadRoutes`' call in `server.ts`), takes the label's registered path,
and builds the scope with `folderScope(label, sha256hex(path).slice(0, 16))`; a label the list does not hold answers
every key `no-memory-here`. A row for the label whose `state` is not `ok` (`unreadable`, with no path) is answered as a
list that cannot be read, `folder-unmeasured`, never as a label not held (review 5050's N24): the folder may still be
registered. **(plan's call)** A list that cannot be read is refused by the twin, read, revision or
write alike, with `folder-unmeasured` (503) through `refuseRoute`: the read's caller shows §5.3's "could not be checked"
sentence, and the write's sorts it `retry`, since it can change (M2a.1). No answer carries a folder's path or digest.

- [ ] **Step 1: Write the failing tests** in `page-memory-routes.test.ts`, on `app.inject` against the server
  `buildServer` composes (never a bare Fastify app, which has no docs scope), each request sending the marker and no
  `Sec-Fetch-*` header unless the case is about them:
  - "the docs wall, by behaviour": with sign-in dark, each of the eight doors answers 403 `foreign-request` three times:
    to `Sec-Fetch-Mode: navigate`, to `Sec-Fetch-Site: cross-site`, and to a request without the marker; the store and
    the folder reader stub record no call. The same eight with the marker and `Sec-Fetch-Site: same-origin` reach their
    handlers.
  - "two sections, two keys": an outside folder's `specs/board.html` and `plans/board.html` keep separate values.
  - "no path, no digest": no answer of any door, the list included, holds the folder's path or any 16-hex run of its
    digest.
  - "list carries no key or value": the list holds no stored key or value text; while dark it holds no folder label or
    path and answers `folderPages`.
  - "dark records flag-off": a write while dark stores `savedBy = 'flag-off'`.
  - "folder twins refuse dark": all three twins answer `auth-off` while dark and read nothing (the folder reader stub
    counts 0 calls).
  - "body over the limit": a PUT of 1 048 577 bytes, sent with the marker, answers 400 with the body
    `{ok: false, failure: 'bad-query', why: 'body'}`, status and words both asserted; "malformed batch" answers 400
    `bad-batch`; "body limit from shared": both PUT routes set `bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES` (a scan of the
    file, since Fastify's default is the same size).
  - "folder list unmeasured": with the folder reader stub answering unreadable, each folder twin answers 503
    `folder-unmeasured`, and no answer holds the label's path; the same when the list answers but the label's row has
    `state: 'unreadable'` and `path: null`, never `no-memory-here`.
  - "a read of a page with no row": answers the `held: false` arm, with no handle, anchor or default ref.
  - "never another page's values": a read of page A after writes to A and B holds only A's.
  - "clear": `{handles}` clears one page, raises its epoch and empties `anchor`, `defaultRef` and `recentBatches`;
    `{project}` and `{all: true}` clear theirs; the answer counts pages; an unknown handle, and a well-formed random one,
    clear nothing.
  - "earlier folder": a folder page whose label now names another folder is listed with `earlierFolder: true`, and its
    handle clears it.
  - "looks-secret": a value the masker would change is refused `looks-secret`, and so is a key the masker would
    change; the refusing answer itself carries that key's row at its place in the batch with no key text, and the read
    and the write answers that follow carry every stored key unaltered.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(coord): page memory's eight doors (M1.4)`.

### Task M1.5: The censuses and pins

**Files and what each must say** (each found by reading the test, never guessed):
- `server/test/box-token-census.test.ts`: a new `describe` beside the comment reader doors', with a hand-kept
  `PAGE_MEMORY_DOORS` of the eight door names, checked against `registrationsIn(read('server/src/coord/pageMemoryRoutes.ts'))`
  in both directions; no `GATE_PATTERNS` match, `lanesIn(...)` empty, and the paths in no `EXEMPT` row of
  `server/src/auth/gate.ts`, `SESSION_ONLY_ALL` or `ALL_LANES`; a planted control adding `requireMailToken(req, reply);`
  that `lanesIn` sees; and a bullet case that the root instructions file's box-token bullet names exactly these eight
  doors.
- The same file's case "every /api/docs route lives in docs/routes.ts, and no file in server/src registers a /docs
  route" reds on these doors as written: `/api/docs-page-memory` starts with `/api/docs`. It stops being a file-name proxy
  for them: it admits exactly `server/src/coord/pageMemoryRoutes.ts`, and only for paths starting
  `/api/docs-page-memory/` or equal to `/api/docs-page-memory`; any other `/api/docs` path in that file, and any such
  path in any other file, still reds. Its comment names M1.4's "the docs wall, by behaviour" as what now proves these
  doors carry the plugin's policies, since the scan cannot see a scope. A planted control registers
  `/api/docs-other` in `pageMemoryRoutes.ts`' text and expects one hit, and one registers `/api/docs-page-memory` in
  another file's text and expects one hit.
- `CLAUDE.md` (root), in the box-token bullet, after the comment reader doors' sentence. The sentence, verbatim:
  "Pages that remember (Docs interactive pages, M1, spec 2026-12-04 §6.2) have eight doors, `GET /api/docs-page-memory`,
  `GET /api/docs-page-memory/folder`, `PUT /api/docs-page-memory`, `PUT /api/docs-page-memory/folder`,
  `GET /api/docs-page-memory/revision`, `GET /api/docs-page-memory/folder/revision`, `GET /api/docs-page-memory/list` and
  `POST /api/docs-page-memory/clear`. They are session-gated by the dark-allowed form the rank door uses and consult no
  box token: while sign-in is dark the five project doors answer, and a save records `flag-off`, and the three folder twins refuse
  `auth-off`. They register inside the docs plugin's scope, so the docs request and response policies apply to all eight,
  dark included: a navigation, a request from another site and a request without the docs marker are refused
  `foreign-request`. They register from `server/src/coord/pageMemoryRoutes.ts`, whose names the census keeps in a
  hand-kept `PAGE_MEMORY_DOORS`, checked against that file in both directions; the docs-route case admits that file for
  that path prefix only; and they join neither `SESSION_ONLY` nor the lane totals. A page's values never reach a log
  line, a feed row, a notice or a push."
- `server/test/auth-gate.test.ts`: `...scanRoutes('coord/pageMemoryRoutes.ts')`, the file count and the exact route
  count each moved by what the file adds (eight), with their comment lines. All eight doors stay out of `FLAG_AWARE`,
  and its pin of sixty entries is untouched (review 5050's G1): inside the docs scope, a request with no marker header,
  which the sweep sends, is answered 403 `foreign-request` before any handler, dark and armed alike, so "dark → 501"
  cannot hold for them. The comment beside the new spread says so, in the words of the comment by
  `scanRoutes('docs/routes.ts')`: "not FLAG_AWARE: with no marker header they answer 403 `foreign-request` dark and
  armed-with-a-session alike". `server/src/auth/gate.ts` is not edited (§ the wave's Files).
- `server/src/server.ts#MASKED_GET_ROUTES`: the five GET paths, read by `server/test/secret-mask.test.ts`'s case
  "every GET route and websocket is masked by the hook, masked inline, or exempt with a reason".
- `server/test/rings/fastify-l4.data.ts`: `FASTIFY_L4_ALLOWLIST` gains `'server/src/coord/pageMemoryRoutes.ts'` with
  its reason and `since`.
- `server/test/mail-routes.test.ts`: the kebab census admits `isPageMemoryWord` beside `isDocCommentWord`.
- `server/test/refusal-status.test.ts`: `PAGE_MEMORY_REFUSALS`' statuses (`bad-batch` 400, `folder-unmeasured` 503).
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

**Files (the wave's claim):** `pwa/src/docs/docsText.ts`, `pwa/src/docs/MockupView.tsx`; the specs
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md` and
`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`; tests `pwa/test/mockup-view.test.tsx`,
`pwa/test/mockup-words.test.ts`.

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
  shows on every inline opening whose scripts run with neither a seed nor a memory port; with a seed or a port, the
  approved second line stands in its place (the coordinator's correction of 2026-12-05, review 5044's F10, keying the
  swap as the approved line is keyed). It widens where an approved sentence is said and departs from no approved row, so
  it takes no number.
- The appearance-continuity spec's "no way to send them anywhere" is about the reader frame, which runs no page script,
  so it stays.

### Task TW.1: The specs

**Files:** Modify `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md` (§5.6.4's base-policy bullet, and
its five lab rows: lab 3, E3, E9, M5.B1 and M5.B7) and
`docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md` (the threat row). Each change is a
dated amendment. Each of the five lab rows keeps its measured record, 0 of 27 channels, unchanged, and gains the
clause that says what it was silent on (the coordinator's ruling of 2026-12-05 on TW, item 1, as review 5044's F4 reads
it).

The words, verbatim:
- Base spec §5.6.4, appended to the base-policy bullet: "This holds for every channel the policy governs. It does not
  hold for a peer connection: a page whose scripts run can open one (`RTCPeerConnection`) to a `stun:` or `turn:` host
  it names and send data in the connection checks, and the host's name reaches the name lookup (DNS). A peer connection
  and the name lookup it makes were not among the channels measured. Measured since in Chromium 153; no CSP directive or
  other browser setting measured closes it, and WebKit and Firefox are unmeasured (amended 2026-12-05; interactive pages
  design §1.3, T18; wave TW)."
- Each of the five lab rows (lab 3, E3, E9, M5.B1, M5.B7), appended to its result cell: "A peer connection and the name
  lookup it makes were not among the channels measured; a scripted page can send by both (amended 2026-12-05;
  interactive pages design §1.3, T18; wave TW)."
- Rich-docs threat row "Frame CSP `default-src 'none'`", the "closes" cell becomes: "Every exfiltration channel the
  policy governs; not a peer connection or its name lookup, which were not among the channels measured and which no
  policy measured since governs (amended 2026-12-05; interactive pages design T18; wave TW)".

- [ ] **Step 1:** Make the seven amendments, finding each lab row by its id in the base spec. **Step 2:** Run
  `server/test/citations.test.ts`, `server/test/anchors.test.ts` and `server/test/ci-ledger-guard.test.ts`. **Step 3:
  Commit** `docs(spec): the walls govern no peer connection, stated (TW.1)`.

### Task TW.2: The console's one sentence (ruled by the coordinator on 2026-12-05)

**Files:** Modify `pwa/src/docs/docsText.ts` (`MOCKUP_TEXT.scriptsCanSend`), `pwa/src/docs/MockupView.tsx`. Test:
`pwa/test/mockup-view.test.tsx`, `pwa/test/mockup-words.test.ts`.

The sentence, verbatim: "Its scripts can send what this page shows to a host they name."

It shows on every opening whose scripts run, and never while they do not. The walls view has no line for it today:
its toolbar holds only actions, and its badge row holds short tags for the static state ("scripts off", "{n} not
loaded"). **Where it sits (plan's call):** a `docs-note` paragraph directly under the frame, because that is where the
design puts its bar (§6.5, "Under the page, in the walls view's bar"), so M2b's bar takes over the same place and the
sentence never moves. No confirmation step is added, and `SECURITY.md` is not changed (the coordinator's ruling: it
claims nothing about Docs pages, and the authors' page carries the warning for authors).

**When it shows (the coordinator's ruling of 2026-12-05 on review 5044's F3):** only inline, only while `scripted` is
true, and only while a frame is drawn. Full screen cannot run scripts (its view renders no Run scripts, `scripted`
starts false, the view is keyed by mode, and `pwa/test/mockup-view.test.tsx` pins that `frame=full` has no Run scripts),
and it gains none. While `scripted` is true but no frame is drawn, the sentence is absent: the over-budget note
(`MOCKUP_TEXT.overBudget`), the page-cap note (`MOCKUP_TEXT.overPageCap`) and the navigated-away note
(`MOCKUP_TEXT.navigatedAway`). M2b's bar follows the same rule.

M2b changes its condition and words: on an opening with a seed or a memory port, the design's second bar line, "Its
scripts can send what this page shows and remembers to a host they name.", stands in its place, never beside it.

- [ ] **Step 1: Write the failing tests.** `mockup-view.test.tsx` "scripts can send": absent with scripts off; present
  under the frame after Run scripts, inline; absent in full screen (`frame=full`); absent under the over-budget note,
  under the page-cap note and under the navigated-away note, each with `scripted` true; absent again after Stop scripts.
  `mockup-words.test.ts` pins its text.
- [ ] **Steps 2-5:** red, implement, green with `pwa/test/docs-scans.test.ts`, commit
  `feat(docs): say what a running page can send (TW.2)`. Push once.

---

## Wave M2a — the crossing, test-mounted

**Files (the wave's claim):**
- new `pwa/src/docs/mockup/memoryWire.ts`, `memoryPortWorker.ts`, `memoryPort.ts`, `memoryHelper.ts`
- `pwa/src/docs/MockupFrame.tsx` (an optional `memory` prop, unused by the view), `pwa/src/docs/mockup/load.ts`
  (`buildMockupSrcdoc` writes the helper, and the seed, when given an opening), `pwa/src/lib/api.ts` (the read and
  write calls); the §7.1 comment edits in `pwa/src/docs/mockup/policy.ts` and `shim.ts`
- tests: `pwa/test/docs-scans.test.ts`, `pwa/test/mockup-load.test.ts`, `pwa/browser/docs-mockup.browser.test.ts`;
  new `pwa/test/docs-memory-wire.test.ts`, `docs-memory-port.test.ts`, `docs-memory-helper.test.ts`,
  `pwa/browser/docs-memory-port.browser.test.ts`
- the note `docs/superpowers/programs/native-docs-reader/m2a-crossing.md`

### Task M2a.1: The wire decider (design §10 item 1)

**Files:** Create `pwa/src/docs/mockup/memoryWire.ts`. Test: `pwa/test/docs-memory-wire.test.ts`.

**Interfaces (Produces):**
```ts
// Which page an opening's memory belongs to: chosen by the view from its route and reads, never by a message.
export type PageMemoryTarget =
  | { readonly kind: 'project'; readonly project: string; readonly view: string; readonly section: string; readonly path: string }
  | { readonly kind: 'folder'; readonly label: string; readonly section: string; readonly path: string };
// What a scripted opening gets (design §4.1, §5.2, §5.3, §5.4). Every scripted opening gets one (M2b), so every one has
// the helper. 'keep': a seed and a port. 'read-only': an earlier version, a seed and no port; the helper answers each
// save not-kept-here, and nothing can write. 'none': no seed and no port; read answers undefined, save no-memory-here.
export type MemoryOpening =
  | { readonly mode: 'keep'; readonly target: PageMemoryTarget; readonly place: PageMemoryPlace; readonly seed: PageMemorySeed }
  | { readonly mode: 'read-only'; readonly seed: PageMemorySeed }
  | { readonly mode: 'none' };
export type FrameOp =
  | { readonly t: 'ready'; readonly nonce: string }
  | { readonly t: 'save'; readonly n: number; readonly key: string; readonly value: string | undefined };
export interface RateWindow { readonly arrivals: readonly number[] }   // arrival times inside the last 500 ms, oldest first
export interface PendingSave { readonly key: string; readonly value: string | undefined; readonly ns: readonly number[] }
export function parseFrameMessage(data: unknown, nonce: string, ready: boolean): FrameOp | null;  // null: drop
export function rateVerdict(window: RateWindow, now: number): { window: RateWindow; verdict: 'ok' | 'too-fast' };
export function dropVerdict(count: number): 'keep' | 'close';
export function coalesce(pending: ReadonlyMap<string, PendingSave>, op: Extract<FrameOp, { t: 'save' }>): Map<string, PendingSave>;
export function cutAtBodyLimit(set: readonly PendingSave[], seen: ReadonlyMap<string, number>): PageMemoryBatch['changes'][];
export function sortAnswer(status: number | null, body: unknown): 'verdict' | 'not-accepted' | 'retry';
export function answersByN(pending: readonly PendingSave[], answer: PageMemoryAnswer): ReadonlyMap<number, { ok: true; revision: number } | { ok: false; why: PageMemoryWhy }>;
export function retryDelay(attempt: number): number;
```
It owns the `too-fast` verdict; the worker only applies it. `answersByN` matches the answer's `results` to the batch's
changes by their order, never by key: a key refused `looks-secret` comes back with no key (M1.3; review 5052's F1).
`sortAnswer` sorts by the answer's word first and its
status second: `bad-batch`, the docs plugin's `bad-query` (a body over the limit) and `foreign-request` sort
`not-accepted` (each would be the same on every retry); `unauthenticated`, `auth-off`, `folder-unmeasured`, any 5xx
and no answer sort `retry`; a 200 carrying `results` is a `verdict`; any other 4xx sorts `not-accepted`.

- [ ] **Step 1: Write the failing tests:**
  - "every grammar refusal": not a plain object; an unknown op; an extra key; a `__proto__` key; `v` not 1; a message
    carrying ports; an oversize field (one unit past `PAGE_MEMORY_MAX_MESSAGE_UNITS`); a `ready` with a wrong nonce; any
    op before a correct `ready`: each answers `null`. A `messageerror` (design §7.2: a message the port could not
    deserialize) is counted as one drop by the worker, and its case lives in M2a.2.
  - "value at the limit answered": a `save` whose value is 65 537 bytes of JSON inside the message limit parses and is
    answered `value-too-large`, never dropped.
  - "sliding window": 4 000 messages inside 500 ms are `ok`, the 4 001st `too-fast`; 4 000 spread so that no 500 ms
    window holds more than 4 000 stay `ok`; two flushes of 2 000 arriving 432 ms apart stay `ok`.
  - "sixteen drops close": `dropVerdict(15)` keeps, `dropVerdict(16)` closes.
  - "cut at the body limit": a coalesced set whose JSON passes 1 048 576 bytes is cut, removals first, each part under
    the limit; the largest single change (800-byte key, 65 536-byte value escaped to 131 072) fits alone.
  - "answer sorting": 400 `bad-batch`, 400 `bad-query` with `why: 'body'`, 403 `foreign-request` and an unknown 4xx sort
    `not-accepted`; 401 `unauthenticated`, `auth-off`, 503 `folder-unmeasured`, any 5xx and `null` (no answer) sort
    `retry`; a 200 with `results` sorts `verdict`.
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
write calls, each sending the docs marker header as the file's docs calls do.

**Interfaces (Produces):**
```ts
// pwa/src/lib/api.ts (L3), M2a:
// Each answers the status (null: no answer) and the parsed body; the deciders in memoryWire.ts and memoryPlace.ts read it.
readPageMemory(target: PageMemoryTarget): Promise<{ status: number | null; body: unknown }>;
writePageMemory(target: PageMemoryTarget, batch: PageMemoryBatch): Promise<{ status: number | null; body: unknown }>;
// M2b adds readPageMemoryRevision(target), listPageMemory() and clearPageMemory(form: PageMemoryClear).
// pwa/src/docs/mockup/memoryPort.ts (L4):
export interface MemoryPortDeps {
  readonly write: typeof writePageMemory; readonly now: () => number;
  readonly random: (bytes: Uint8Array) => Uint8Array; readonly spawn: () => Worker;
}
export interface MemoryPort { close(): void; onBar(cb: (bar: MemoryBarState) => void): () => void }
export type MemoryBarState =
  | { readonly kind: 'saved' } | { readonly kind: 'refused'; readonly why: PageMemoryWhy }
  | { readonly kind: 'waiting'; readonly reason: 'no-answer' | 'expired' | 'folder-dark' | 'folder-unchecked' | 'server-error' }
  | { readonly kind: 'unsaved-on-leave' } | { readonly kind: 'closed-after-drops' };
export function openMemoryPort(frame: HTMLIFrameElement, opening: Extract<MemoryOpening, { mode: 'keep' }>, deps: MemoryPortDeps): MemoryPort;
```
Batch ids come from `deps.random` (16 bytes as 32 lowercase hex), one per batch, reused on retry. A `read-only` or
`none` opening opens no port (M2a.3).

**Who decides "first load" (review 5050's A6).** `openMemoryPort` alone: it is called once, when the frame element is
mounted, listens to the frame's `load` events itself, sends the `hello` on the first and closes on any later one.
`MockupFrame` only calls it on mount and closes it on unmount; it reads no `load` event for the port.

**A 503 `folder-unmeasured` (review 5050's N24).** It sorts `retry` (M2a.1), and its bar reason is `folder-unchecked`,
"the outside folder could not be checked" **(plan's call: design §4.2 names four reasons and none fits; the words follow
§5.1's "could not be checked")**, never "the server had an error".

- [ ] **Step 1: Write the failing tests:**
  - `docs-scans.test.ts` "the two port files": both files pass; planted controls, each in the scan's copy of the tree
    as the file's other planted cases are, put a `new MessageChannel()`, a `postMessage(` call and an `x.onmessage =`
    in three places, each answering one hit per arm: `src/docs/MockupFrame.tsx`; `src/docs/mockup/load.ts`; and a
    planted sibling `src/docs/mockup/memoryPortSibling.ts`, beside the two port files. The two inside
    `src/docs/mockup/` are the ones that catch an allowance widened to the folder (review 5050's G7).
    `MESSAGE_ASSIGN_HOMES` is unchanged.
  - `pwa/test/docs-memory-port.test.ts` (worker stubbed): "hello once": on the frame's first `load` one
    `postMessage({t:'hello', v:1}, '*', [port])`; a frame that loads twice gets no second `hello`, and its second
    `load` closes the port and ends the worker; "one batch in
    flight": saves made while a batch waits go in the next, sent only after the answer, with seen revs from it;
    "no sooner than the next tick": a cut set's parts each land, and none is sent before the next 500 ms tick after the
    one before it; "retry": each of a 401, an `auth-off` from a folder twin, a 503 `folder-unmeasured`, another 5xx and
    no answer keeps the batch, resends it unchanged (same id, epoch, seen revs, place) at the delays above, sets the bar
    state `{kind: 'waiting'}` with the reason `expired`, `folder-dark`, `folder-unchecked`, `server-error` and
    `no-answer` in that order, and answers its promises once, when the batch is answered; closing the page with it
    unsent drops it unanswered and sets `{kind: 'unsaved-on-leave'}`. M2a asserts kinds and reasons only; the sentences
    are M2b.2's, and its words test pins them (review 5050's A5); "not-accepted": a 400 `bad-batch` and a 400
    `bad-query` (a body over the limit) each settle every waiting save of the batch `not-accepted` and the next batch
    goes; "drops close": 16 dropped
    messages close the port and end the worker; "messageerror counts": 15 dropped messages and one `messageerror` close
    it.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): the memory port, held by the console's own worker (M2a.2)`.

### Task M2a.3: The frame's helper and its `localStorage` face (design §10 item 10)

**Files:** Create `pwa/src/docs/mockup/memoryHelper.ts` (script text, as `shim.ts`; reads the limits from
`shared/pageMemory.ts` and writes them into the text). Modify `pwa/src/docs/mockup/load.ts#buildMockupSrcdoc`: it takes
an optional `memory: MemoryOpening`; given one on a scripted build, it writes the helper, with the seed for `keep` and
`read-only`. **Where (review 5050's N11):** the prefix `metaFor(…) + MOCKUP_CLICK_GUARD + '<!doctype html>'` stays as
on `main`, so the click guard still runs first and the case "starts with metaFor(csp) then MOCKUP_CLICK_GUARD then the
doctype" stays green; the helper is the first element of the page's own `<head>`, prepended after the fetch shim and the
import map are, so it runs second, before the shim and every page script. **Its charge (review 5052's F3):** the helper
and its seed are charged in the build's base, beside the head and the body, before any use; a page whose base with them
passes the cap answers `too-large` whole, and a seed is never cut. Modify `pwa/src/docs/MockupFrame.tsx`: an
optional prop `memory?: Extract<MemoryOpening, { mode: 'keep' }>`, with which the frame calls `openMemoryPort` on mount
(M2a.2 says who decides the first load); the view passes none until M2b. M2a's view gives the builder no opening, so
nothing shipped changes.

**Interfaces (Produces):** `memoryHelperScript(opening: MemoryOpening): string`, the one writer of the helper and its
seed, which writes whether saves may be posted from `opening.mode` (`keep` only), never from the seed; and two terms,
each derived from the writer itself, never a literal (the coordinator's ruling of 2026-12-05 on review 5050's N14):
- `MEMORY_HELPER_CHARS`, the seedless helper's own exact length: the longest of the writer's texts for a `none`
  opening and for `keep` and `read-only` openings with an empty seed at the largest numbers (`epoch`, `revision` at
  `Number.MAX_SAFE_INTEGER`). It is pinned by a ceiling: M2a measures it when the helper is written, states the
  figure in its note, and the case "the helper's ceiling" asserts `MEMORY_HELPER_CHARS` is at most that figure
  rounded up to the next 1 000, so the helper's growth is a reviewed change. LIB-2 adds it to the cap on every outcome.
- `MEMORY_SEED_MAX_CHARS`, the most characters a seed adds beyond that: `PAGE_MEMORY_MAX_KEYS` times one entry's own
  characters at `rev` `Number.MAX_SAFE_INTEGER` (the writer's text with two empty entries less its text with one, so the
  comma is counted), plus six characters for each byte of `PAGE_MEMORY_MAX_PAGE_BYTES` (design §3.3: `scriptJson` grows
  a byte to at most six characters; a value's JSON text written as a string grows `"` and `\` to two, which six
  covers). LIB-2 adds it to the cap only on a measured pass (LIB.7).

**The seed (plan's call).** `PageMemorySeed` (M1.1), written by `pwa/src/docs/mockup/modules.ts#scriptJson` as the
helper's argument, every value as the JSON text the store keeps, which the helper parses on every `read` so the page
gets a fresh copy (design §4.1). Seed text is never written by any other function (design T5: "written by scriptJson,
which no byte can end").

The helper defines `window.pageMemory` (`read`, `save`), replaces `window.localStorage` by `Object.defineProperty`
(`getItem`, `setItem`, `removeItem`, `clear`, `key`, `length`, strings, through the helper's coalescing; `setItem`
throws `QuotaExceededError` only for a value or page over its size limit), and answers `sessionStorage` with a copy that
lives for the visit. It holds the frame's one `message` listener for the `hello`. By opening (design §4.1, §5.2):
- `keep`: the seed's values, and saves posted on the port once `hello` has come;
- `read-only` (an earlier version): the seed's values; every `save` answers `{ok: false, why: 'not-kept-here'}` at once,
  and nothing is posted, since no port is opened **(plan's call: the design says such saves are refused
  `not-kept-here` and leaves who refuses open; with no port, nothing a page does can write)**;
- `none`: `read` answers `undefined` and `save` `{ok: false, why: 'no-memory-here'}`, so a page written for memory
  still runs (design §4.1: "An opening that has no memory still gets the helper").

**The `localStorage` face within one visit (the coordinator's ruling of 2026-12-05 on review 5050's N18).** In every
opening, `getItem` after `setItem` answers what the visit wrote, and `removeItem` and `clear` take effect at once, for
as long as the frame lives: a page written for the web reads back its own writes. Where memory is not kept
(`read-only` and `none`), nothing outlives the visit: the face holds the visit's writes over the seed's values (or over
nothing), nothing is posted, and the next opening starts from the seed again. `pageMemory.read` is not widened by
this: in a `read-only` opening it answers the seed's value, since a refused save is never confirmed (design §4.1).

- [ ] **Step 1: Write the failing tests:**
  - `pwa/test/docs-memory-helper.test.ts` (the text run in a jsdom realm): "read sees a save at once"; "a refusal falls
    back" to the last confirmed value; "page-full in the frame": the 1 001st key answers at once and is never posted;
    "flush": many saves inside 500 ms post one message per changed key; "no memory": a `none` opening's `read` answers
    `undefined` and `save` `no-memory-here`, and `localStorage.setItem` does not throw; "read only": a `read-only`
    opening's `read` answers the seed's value and `save` answers `not-kept-here`, posting nothing; "fresh copy": mutating
    what `read` answered does not change the next `read`; "the face reads back the visit": for each of the three
    openings, `setItem('a', '1')` then `getItem('a')` answers `'1'`, `removeItem` and `clear` take effect, and for
    `read-only` and `none` nothing is posted and a second realm run from the same text answers the seed's value (or
    `null`) for `a`.
  - `docs-memory-helper.test.ts` "the helper's ceiling": `MEMORY_HELPER_CHARS` equals the longest seedless text the
    writer returns for the three openings, and is at most the ceiling M2a stated.
  - `pwa/test/mockup-load.test.ts` "helper on every given opening": a scripted build given each of the three openings
    writes the helper as the head's first element, after the unchanged prefix and before the fetch shim (the `none` one
    with no seed); a build given none writes no helper, as
    on `main`; a static (not scripted) build given one writes none.
  - `mockup-load.test.ts` "the helper and seed are charged" (review 5052's F3): a page that builds without an opening,
    within the cap by less than its seeded helper's length, answers `too-large` whole when given a `keep` opening with
    that seed, its `chars` counting the helper and the seed, and no seed entry is dropped to make it fit.
  - `mockup-load.test.ts` "a seed no byte can end" (design T5): a seed whose keys and values hold `</script>`, `<!--`,
    `<script`, `-->` and U+2028 builds a page whose parsed head holds exactly the scripts it held without the seed plus
    one, the helper, and whose helper text, run, reads every value back exactly.
  - `pwa/test/docs-memory-helper.test.ts` "the frame term holds": a worst-case seed (1 000 keys, keys and values
    totalling 256 KiB, every value made of characters `scriptJson` writes as six, every number at
    `Number.MAX_SAFE_INTEGER`) gives `memoryHelperScript` a text no longer than `MEMORY_HELPER_CHARS +
    MEMORY_SEED_MAX_CHARS`. No stored page
    is larger than that seed, because the server refuses past the page's limits (M1.3, "room").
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
  the build. Write `docs/superpowers/programs/native-docs-reader/m2a-crossing.md` (with `MEMORY_HELPER_CHARS` as
  measured and its stated ceiling, which LIB-2 reads). Push once.

---

## Wave M2b — memory in the walls view

**Files (the wave's claim):**
- new `pwa/src/docs/mockup/memoryPlace.ts`, `pwa/src/docs/mockup/memoryWords.ts`,
  `pwa/src/screens/settings/PagesThatRememberSection.tsx`
- `pwa/src/docs/MockupView.tsx`, `pwa/src/screens/settings/IntegrationsSection.tsx`, `pwa/src/lib/api.ts`
- the §7.1 spec amendments of M2b.6
- tests: new `pwa/test/docs-memory-place.test.ts`, `docs-memory-words.test.ts`,
  `settings-pages-that-remember.test.tsx`, `server/test/docs-page-memory-anchor.test.ts`; `pwa/test/mockup-view.test.tsx`,
  `pwa/test/settings-integrations.test.tsx`, `pwa/browser/docs-memory-port.browser.test.ts`
- the note `docs/superpowers/programs/native-docs-reader/m2b-wired.md`

### Task M2b.1: The page key and its checks

**Files:** Create `pwa/src/docs/mockup/memoryPlace.ts`. Test: `pwa/test/docs-memory-place.test.ts`.

**Interfaces (Produces):**
```ts
export type NoMemoryWhy = 'outside-host' | 'earlier-off-view' | 'earlier-branch' | 'draft' | 'local-default'
  | 'default-changed' | 'unmeasured' | 'folder-gone';   // one per row of design §5.3's table, in its order
export type MemoryPlaceVerdict =
  | { readonly kind: 'keep'; readonly target: PageMemoryTarget; readonly place: PageMemoryPlace }
  | { readonly kind: 'read-only'; readonly target: PageMemoryTarget }
  | { readonly kind: 'none'; readonly why: NoMemoryWhy };
// The memory read's outcome, typed, one arm per outcome (review 5050's G5): never a null that means both "no row yet"
// and "the read failed".
export type MemoryReadOutcome =
  | { readonly kind: 'held'; readonly read: Extract<PageMemoryRead, { held: true }> }
  | { readonly kind: 'no-row'; readonly read: Extract<PageMemoryRead, { held: false }> }
  | { readonly kind: 'unchecked'; readonly why: 'expired' | 'folder-dark' | 'folder-unmeasured' | 'server-error' | 'no-answer' };
export function memoryPlaceOf(page: DocsPageLocation & { kind: 'path' }, context: MockupContext,
  reads: { show: DocsShowOk | null; anchorRead: DocsShowOk | 'unmeasured' | null }, memory: MemoryReadOutcome,
  outsideHostLoaded: boolean): MemoryPlaceVerdict;   // design §5, Figure 3
```
`page` and `context` are the walls view's own props (`MockupView.tsx`'s `Leaf`, which is
`DocsPageLocation & { kind: 'path' }`, and `MockupContext`, whose `tree` is the tree read); no `DocsRoute` type exists
there (review 5050's N16). The anchor read is the view's existing file read, `file(project, pin)` in
`pwa/src/lib/api.ts`, given a committed pin whose `commit` is the row's anchor and whose `servedRef` is the branch; its
show answer's `onRef` is the check. Each `unchecked` arm answers `none` with `unmeasured` ("could not be checked"),
whatever the view; `no-row` takes the anchor and default-ref checks as a row with none; `held` takes them against the
read's `anchor` and `defaultRef`. M2b.3 turns the verdict and the seed into M2a's `MemoryOpening`: `keep` and
`read-only` with the seed built from the read (an empty one at revision 0, epoch 0 for `no-row`), `none` with none.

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
  - "a failed memory read is not an empty page": each `unchecked` arm (an expired sign-in, a folder twin's `auth-off`,
    its 503 `folder-unmeasured`, another 5xx, no answer) answers `none` with `unmeasured`, never `keep`; the same view
    with a `no-row` outcome answers `keep` with an empty seed.
  - "outside host": answers §5.4's sentence whatever the view.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): which page a value belongs to (M2b.1)`.

### Task M2b.2: The words

**Files:** Create `pwa/src/docs/mockup/memoryWords.ts`. Test: `pwa/test/docs-memory-words.test.ts`.

Every sentence is the design's, verbatim, from: §4.2's `why` table (eleven) and its not-saved sentence with its four
reasons, and the fifth reason M2a.2 adds for `folder-unchecked`, "the outside folder could not be checked" (the plan's
call there), and the leaving sentence; §5.3's eight; §5.4's one; §6.5's two bar lines (the second replaces TW's sentence, which stays in `MOCKUP_TEXT`), the Clear sheet, the earlier-version
line, and the card's title, intro, empty line, Clear all sheet, footer and two dark sentences; §7.2's drop sentence. The
test pins each against the design's text **(plan's call: the test holds the sentences as literals copied from the
design, so a design edit and a words edit must move together)**.

The words the design leaves open, settled here **(plan's call)**:
- Count words: "1 thing", "{n} things", written by one function, `thingsCount(n)`, wherever the design writes "{n}
  things" (the bar's first line, both sheets, a card row); sizes as the console's existing size formatter writes them
  ("3 KB").
- An outside folder's card row: "{label} · {section}/{path}", and for an earlier folder "{label} (an earlier folder of
  this name) · {section}/{path}".
- The card's Clear on one row asks the bar's sheet: "Clear what this page remembers? It forgets {count} on every
  device. This cannot be undone." with **Clear** and **Keep**, `{count}` being `thingsCount(n)`, so one page's sheet
  reads "It forgets 1 thing". The words test pins both "1 thing" and "12 things" in the sheet.

- [ ] **Steps:** red, implement, green, commit `feat(docs): the words of pages that remember (M2b.2)`.

### Task M2b.3: The view opens the port

**Files:** Modify `pwa/src/docs/MockupView.tsx` (read the page's memory only after Run scripts; check the place; draw
no scripted frame until the memory read and the checks have answered, a failure or no answer included, and meanwhile
show the static view as before Run scripts with Run scripts pressed (review 5050's G5); build the seed; give every
scripted build an opening, `keep`, `read-only` or `none`, so every scripted opening has the
helper (design §4.1, review 5044's F9); mount with the `memory` prop for a `keep` opening; on a confirmed Load external
with a seed held, re-mount without seed and port before the host loads; the bar's two lines, its Clear, and every
sentence of M2b.2; the TW sentence replaced by line 2 when the opening has a seed or a port). Modify `pwa/src/lib/api.ts`.
Test: `pwa/test/mockup-view.test.tsx`.

**Interfaces:** Consumes TW's `MOCKUP_TEXT.scriptsCanSend` and its place under the frame, and changes its condition and
words: shown on an inline scripted opening with a drawn frame and neither a seed nor a port (a `none` opening), as TW
left it; replaced, in the same place, by §6.5's second line on an opening with a seed or a port (`keep`, and
`read-only`, whose seed's values can leave by T18 too; the coordinator's ruling of 2026-12-05 on review 5044's F10, and
design §6.5 as amended in this plan's pull request). The bar follows TW's rule: inline only, and absent wherever no
frame is drawn. The case "both lines while scripts run with memory" pins both forms. Consumes M2a's `MemoryOpening`,
`memoryHelperScript` through `buildMockupSrcdoc`, `openMemoryPort` and `MockupFrame`'s `memory` prop, and M1's doors
through `pwa/src/lib/api.ts`. Consumes LIB's grown cap, `frameCap.ts#MOCKUP_MAX_SRCDOC_CHARS` (LIB-2), which carries the
helper's length always and the seed's term on a measured pass: M2b is the first wave to write the helper and a seed
into a shipped page, so it starts after LIB-2 as well as M1 (review 5's C3; if LIB.8 reverted the seed's term, the
seed counts against a cap that holds only the helper's length beyond `main`'s, so a page at today's cap still opens
with a `none` opening, and a page whose seed takes it over the cap answers `overPageCap`).

- [ ] **Step 1: Write the failing tests:** "no read with scripts off" (the read is never called before Run scripts);
  "no frame before the read answers": with the read held pending after Run scripts, no scripted frame element exists;
  once it answers, or fails, one is drawn with the opening its outcome gives;
  "helper on every scripted opening": an outside-host, a draft, a local-default, an unmeasured, an earlier-off-view and a
  no-longer-registered-folder opening each build a page whose head carries the helper (asserted on the built page; a
  jsdom srcdoc frame runs no script, so the page running to its end is the browser case below, review 5050's N15);
  "outside host before Run scripts": no seed, no
  port, §5.4's sentence; "outside host after seed": the frame re-mounts without seed and port before the host loads;
  "both lines while scripts run with memory": line 1 once a value is kept, line 2 whenever the opening has a seed or a
  port, TW's sentence then absent; "the short form only with neither": a `none` opening shows TW's sentence and not
  line 2; "earlier version": the read-only line, line 2, no port, and saves answered `not-kept-here` by the helper;
  "bar inline only": with memory, nothing of the bar in full screen, under the over-budget, page-cap or navigated-away
  notes, or after Stop scripts; "too fast": a `refused` `too-fast` shows §4.2's sentence under the page; "Clear": the
  sheet's words, the clear posted as `{handles: [the read's handle]}`, then the page reloads empty; a page whose read
  answered `no-row` offers Clear only once a save has landed, and reads the page again for its handle before posting.
  - Browser, in `pwa/browser/docs-memory-port.browser.test.ts`, "every opening runs to its end": the walls view mounted
    with each opening the jsdom case lists, a fixture page calling `pageMemory.save` and `localStorage.setItem` and
    then writing "done" into its body; the frame shows "done" in each.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): a page remembers, under its view (M2b.3)`.

### Task M2b.4: Two devices and the focus check

**Files:** `pwa/src/docs/MockupView.tsx`, `pwa/src/lib/api.ts` (`readPageMemoryRevision(target)`, with the marker)
(on window focus with a remembering page open, read the revision door; a moved
revision or epoch not of this opening's own batches shows "This page changed in another tab or on another device." with
Reload). Test: `pwa/test/mockup-view.test.tsx`, `pwa/browser/docs-memory-port.browser.test.ts`.

- [ ] **Step 1: Write the failing tests:** "focus check": a revision moved by another hand shows the sentence; one moved
  by this opening's own batch does not; "clear elsewhere": a save after a clear on another tab answers
  `cleared-elsewhere` and the bar offers Reload; no value is pushed into a running frame.
- [ ] **Steps 2-5:** red, implement, green, commit `feat(docs): a page tells you it changed elsewhere (M2b.4)`.

### Task M2b.5: The Settings card

**Files:** Create `pwa/src/screens/settings/PagesThatRememberSection.tsx`; modify
`pwa/src/screens/settings/IntegrationsSection.tsx` (after `DocsSettingsSection`) and `pwa/src/lib/api.ts`
(`listPageMemory()` and `clearPageMemory(form: PageMemoryClear)`, with the marker). Test: new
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

The coordinator's ruling of 2026-12-05 on review 5050's G10 cuts the wave in two. AP lands what a session can do and
has an ordinary hand-in: one push, a wave-done, and its run closes at MERGED. AP-R (below) is a later small run the
coordinator opens once the release holding M2b is on the server box.

**Files (AP's claim):**
- new `docs/conventions/interactive-pages.md`; new lab pages under `docs/conventions/interactive-pages-lab/` (AP.2),
  with its protocol note `docs/conventions/interactive-pages-lab/protocol.md`
- tests: `pwa/test/mockup-libraries.test.ts` (AP.1's case), new `pwa/browser/docs-lab-pages.browser.test.ts`
- the note `docs/superpowers/programs/native-docs-reader/ap-authors-page.md`

### Task AP.1: The authors' page

**Files:** Create `docs/conventions/interactive-pages.md`, design §9's eight parts in order, the listed addresses first
(three.js 0.185.1, Chart.js 4.6.2, D3 7.9.2, Mermaid 12.1.0), §4.4's fallback line verbatim, and the example page of
part 8 as a fenced block. Test: `server/test/ci-ledger-guard.test.ts` (layout), and a new case in
`pwa/test/mockup-libraries.test.ts`, "the authors' page names the listed versions": every `ListedFile`'s address
appears in the page.

### Task AP.2: The lab pages, the protocol note, and the rows a session can run

The lab rows are the checklist, each as design §10 approved it: the plan cuts or narrows none (the coordinator's
rulings of 2026-12-05 on review 5044's F13 and review 5050's G9, which narrows IP-L2 with the design's Offline row).
A difference becomes a recorded gap for that engine, never a pass.

**The lab pages (the coordinator's ruling of 2026-12-05).** Small pages, committed beside the authors' page under
`docs/conventions/interactive-pages-lab/`, so the Docs reader serves them: `walls.html` (IP-L1), `libraries.html` and
`model.html` with its small `.glb` (IP-L2), `two-devices.html` (IP-L3), and `busy-loop.html`, `flood-strings.html`
and `flood-objects.html` (IP-L5). Each prints its own results table, and each is written for this repository. The heavy
worst-case page (IP-L4) is not among them: AP-R makes it.

**The protocol note,** `docs/conventions/interactive-pages-lab/protocol.md`: each row below with its act, and one
results table with a column per engine (desktop Chromium, WebKit on the phone, Firefox on a desktop), every cell empty
but the ones AP fills.

**The rows a session can run.** A session has the browser leg's desktop Chromium and nothing else (it installs no
browser). `pwa/browser/docs-lab-pages.browser.test.ts` opens each small lab page through the walls view with Run
scripts and checks that its table reaches "done"; AP writes what each table showed into the protocol note's Chromium
column, dated. The case runs only under `CCRC_MEASURE=1` (`describe.runIf(MEASURE)`, as LIB.8's) on the full browser
build, and AP fills the Chromium column from that run: `walls.html` contacts a public STUN host by its DNS name, and the
two flood pages are the design's floods, so nothing in the merge queue's browser shards contacts a public host or runs
them (the coordinator's ruling of 2026-12-05 on review 5052's F6). The WebKit, Firefox and phone cells, and every phone act, are AP-R's.

### Task AP.3: Hand-off

- [ ] Run the files above and `server/test/ci-ledger-guard.test.ts`. Write the note
  `docs/superpowers/programs/native-docs-reader/ap-authors-page.md`. Push once, then a wave-done; AP's run closes at
  MERGED.

## AP-R — the lab rows on the operator's devices

**Opened by the coordinator** once AP has merged and the release holding M2b is on the server box (a merge makes a
prerelease; the rollout is the operator's). A small run, documents only.

**Files (AP-R's claim):** `docs/conventions/interactive-pages-lab/protocol.md` (the results table); the note
`docs/superpowers/programs/native-docs-reader/ap-r-lab-rows.md`; and, outside the pull request, the local-only branch
`lab-interactive-pages-worst-case`.

### Task AP-R.1: The heavy page, on a local-only branch

The heavy worst-case page (IP-L4), about 7 MiB with its assets, never goes to the public origin and is never committed
to `main` (the coordinator's ruling of 2026-12-05 on review 5050's N22 and N23). AP-R's worker runs
`pwa/browser/write-worst-case-page.mjs` (LIB.8's generator) into its session's temp root, and makes one commit of its
output under `docs/conventions/interactive-pages-lab/worst-case/` by git plumbing (a temporary index,
`git commit-tree`), never by switching its workspace's branch, on the local branch `lab-interactive-pages-worst-case`
of the project's repository, a name with no slash, which is never pushed, never merged and never has a pull request.
The Docs reader's branch view serves a branch that exists only locally, and LIB.8 proved it serves this one, or said
that was unmeasured; then the worker says so to the coordinator, whose item asks the operator to open the link first,
and IP-L4 records what it showed. The row opens it at `?ref=lab-interactive-pages-worst-case`. After a LIB.8 miss the
commit holds the generator's second form instead, the page IP-L4 then times (review 5052's F5).

### Task AP-R.2: The rows

The coordinator raises the operator's item with the acts below, and AP-R's worker records each answer in the protocol
note's table, with the device, browser and version.

### Task AP-R.3: Removing the branch, and hand-off

- [ ] Once every row is recorded, delete the local branch by its literal name, `git branch -D
  lab-interactive-pages-worst-case`, and nothing else. Write the note. Push once, a documents-only pull request, then a
  wave-done.

**How each page shows its own result, and the rows (for AP.2's protocol note and AP-R.2).**
- **IP-L1's network rows.** The page opens a peer connection to a public STUN host it names by a DNS name, never an IP
  literal (the page says which), and shows whether a server-reflexive candidate comes back. One that comes back shows
  that a packet left the frame, reached the host the page named and was answered, and so that the name was looked up
  (review 5050's N19). It does not show that page-chosen data rode in the connection checks or in the name looked up,
  which the design measured in Chromium (§1.3); the row records that as not shown. The page makes that attempt in
  each way a page can carry `webrtc 'block'` (design §1.3's table): with none; under its own meta in the frame's
  document, beside the console's; from a nested frame carrying the directive in its `csp` attribute; and both. The
  walls table's other rows show each channel's refusal as the page sees it (a rejected call or a
  `securitypolicyviolation` event). If the coordinator or a reviewer finds the arrival proof unsound, the worker mails
  the coordinator and does not reword the row around it.
- **IP-L4's time.** The page shows the figure LIB.8 compared with the harness: `performance.now()` at its own `load`,
  counted from its document's time origin. The row reads it only if LIB.8 found the two clocks agreeing within its
  stated margin. That agreement was measured in desktop Chromium only; in WebKit the time origin of a `srcdoc` frame is
  unmeasured, so the phone's figure is recorded as the page's own clock, uncalibrated, and the row says so (review
  5050's N20).
- **IP-L4 after a LIB.8 miss.** If LIB.8 reverted the listed-files and seed terms, the generator's full page answers
  "too large to run here"; IP-L4 then times the largest page the cap admits, the worst-case page without the listed
  files and without a full seed (the generator's second form, LIB.8), and the row names which page it timed. Its act is
  then: "On your phone, open the worst-case page on the lab branch (the item gives the link), tap Run scripts, and send
  the time it shows." (review 5052's F5)

| Row | What it measures (design §10) | Needs the operator's phone | The act, for the item the coordinator raises |
|---|---|---|---|
| IP-L1 | Design §1.3's walls table in WebKit and Firefox, the peer-connection rows, `webrtc 'block'` in every delivery, and the name lookup (shown by a reflexive candidate from a STUN host named by its DNS name; page-chosen data in the checks or the name is not shown) | Yes (WebKit); Firefox on a desktop | "On your phone, open the walls lab page in the console (Docs, Conventions, interactive-pages-lab, walls), tap Run scripts, wait until its table says done (the page contacts the public STUN host it names), and send a screenshot of the table. Then do the same in Firefox on a desktop." |
| IP-L2 | A three.js scene page, a Chart.js page and a Mermaid page on the phone, online and then with the page still open offline; a model page. Narrowed with the design's Offline row (the coordinator's ruling of 2026-12-05 on review 5050's G9): a page is read from the console's server, so it is never opened offline; the cache rule itself is proved by LIB.4's browser case. Stop then Run scripts redraws from the page already held, with no new page read (measured on `main` at 467f9204d1: the view's load effect does not depend on `scripted`, and Run and Stop only rebuild and remount the frame) | Yes | "On your phone, open the libraries page and the model page while online and tap Run scripts on each, and say which of the three drawings and the model appeared. Then, with each page still open, turn on flight mode, tap Stop scripts, tap Run scripts, and say what appears." |
| IP-L3 | A save on the desktop, then the phone; a clear on one while the other is open | Yes, with a desktop | "On your desktop, open the two-devices lab page, tap Run scripts and tick two boxes. Open it on your phone, tap Run scripts, and say whether they are ticked. Then press Clear on the phone, tick one box on the desktop, and say what the desktop's bar says." |
| IP-L4 | The worst-case page's render time on the phone, by the page's own clock, uncalibrated in WebKit; after a LIB.8 miss, the largest page the cap admits | Yes | "On your phone, open the worst-case page on the lab branch (the item gives the link, `?ref=lab-interactive-pages-worst-case`), tap Run scripts, and wait until it says its memory is full; tap Reload, tap Run scripts again, and send the time it shows. Then press Clear under the page." |
| IP-L5 | On the phone: a busy-loop page and §1.3's two flood pages, with the port worker | Yes | "On your phone, open each of the three lab pages busy-loop, flood-strings and flood-objects, tap Run scripts, and say whether the console's own buttons still answered while each ran." |

---

## Mutation rows

Each row is measured red and restored from a saved copy, with the failing count in the wave's note.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| LIB-M1 | `libraries.ts` | a digest's last hex digit changed | `mockup-libraries` "digests" |
| LIB-M2 | `libraries.ts#listedFileOf` | the version not compared | `mockup-libraries` "addresses" (`three@0.187.0`) |
| LIB-M3 | `load.ts` | the digest check skipped before writing a listed file | `mockup-load` "wrong digest" |
| LIB-M4 | `load.ts` | `mockupCspWithThree` used for every scripted page | `mockup-load` "chosen by the plan" |
| LIB-M5 | `policy.ts` | `connect-src data: blob:` added to `MOCKUP_CSP` | `mockup-policy` "one directive" |
| LIB-M6 | `vite.config.ts` | a library chunk out of `globIgnores` | `mockup-libraries-built` "not precached" |
| LIB-M7 | `frameCap.ts` | the seed term dropped from the cap | `mockup-policy` "cap terms" |
| LIB-M8 | `frameCap.ts` | the meta term counted from `MOCKUP_CSP` only | `mockup-policy` "cap terms" |
| LIB-M9 | `modules.ts#readImportMap` | `scopes` admitted beside `integrity` | `mockup-loader` "integrity key admitted" |
| LIB-M10 | `plan.ts` | an import resolved by exact keys only, the prefix entry skipped | `mockup-plan` "prefix form" |
| LIB-M11 | `exportMockup.ts#missingWhy` | the two listed arms removed, so they fall to `default` | `mockup-export` "listed is external in the export" |
| LIB-M12 | `policy.ts` | `mockupCspWithThree` appends `connect-src data: blob: http:` | browser "still refused" |
| LIB-M13 | `MockupView.tsx` (a planted static import of `libraryAssets.ts`) | a library reachable from the entry | `mockup-libraries-built` "no entry reaches a library" |
| LIB-M14 | `vite.config.ts` | the library rule's handler `NetworkFirst` | `mockup-libraries-built` "cache first" |
| LIB-M15 | `frameCap.ts` | the helper's term dropped from the cap | `mockup-policy` "cap terms" |
| LIB-M16 | `load.ts` | the `integrity` attribute kept on a substituted `<script src>` | `mockup-load` "integrity removed" |
| LIB-M17 | `modules.ts#longestMapKey` | the first matching key taken, not the longest | `mockup-plan` "prefix form" (the two keys that both match) |
| M1-M1 | `pageMemoryPolicy.ts` | step 1 (epoch) removed | `page-memory-batch` "stale epoch" |
| M1-M2 | `pageMemoryPolicy.ts` | step 2 compares only the last batch | `page-memory-batch` "retried batch" |
| M1-M3 | `pageMemoryPolicy.ts` | a local `via` admitted | `page-memory-batch` "place" |
| M1-M4 | `pageMemoryPolicy.ts` | removals applied after values | `page-memory-batch` "removals first" |
| M1-M5 | `pageMemoryPolicy.ts` | keys not counted in the page's bytes | `page-memory-batch` "room" |
| M1-M6 | `shared/pageMemory.ts` | the lone-surrogate check removed | `page-memory-vocab` |
| M1-M7 | `pageMemoryRoutes.ts` | the folder twins' dark refusal removed | `page-memory-routes` "folder twins refuse dark" |
| M1-M8 | `pageMemoryRoutes.ts` | the list answers the folder label while dark | `page-memory-routes` "list carries no key or value" |
| M1-M9 | `pageMemoryRoutes.ts` | the route's `bodyLimit` written as the literal `1048576` (Fastify's default equals it, so no behaviour shows it) | `page-memory-routes` "body limit from shared": a scan of the file that the PUT routes' `bodyLimit` is `PAGE_MEMORY_MAX_BODY_BYTES` |
| M1-M10 | `server.ts` | the page memory registrar moved out of the docs plugin's scope, after it | `page-memory-routes` "the docs wall, by behaviour" |
| M1-M11 | `box-token-census.test.ts` | the docs-route case admits `pageMemoryRoutes.ts` for every path | its planted `/api/docs-other` control |
| M1-M12 | `pageMemoryRoutes.ts` | the list's rows carry the folder scope (label and digest) | `page-memory-routes` "no path, no digest" |
| M1-M13 | `shared/pageMemory.ts#folderScope` | the digest left out (`folder:<label>`) | `page-memory-routes` "earlier folder" |
| M1-M14 | `pageMemoryRoutes.ts` | the section left out of a folder page's key | `page-memory-routes` "two sections, two keys" |
| M1-M15 | `pageMemoryPolicy.ts` | the `looks-secret` step removed | `page-memory-batch` "room" and `page-memory-routes` "looks-secret" |
| M1-M16 | `pageMemoryStore.ts` | a clear that does not raise the epoch | `page-memory-routes` "clear" |
| M1-M17 | `pageMemoryStore.ts` | a clear that keeps `anchor` and `defaultRef` | `page-memory-routes` "clear" |
| M1-M18 | `pageMemoryPolicy.ts` | a default-view write whose `servedRef` differs from the row's admitted | `page-memory-batch` "place" |
| M1-M19 | `pageMemoryPolicy.ts` | a branch write with no `servedAt` on a row with no anchor admitted | `page-memory-batch` "place" |
| M1-M20 | `pageMemoryStore.ts` | the handle minted as the row count | `page-memory-store` "handles" |
| M1-M21 | `pageMemoryStore.ts` | `readPage` reads by scope only, every page of it | `page-memory-routes` "never another page's values" |
| M1-M22 | `pageMemoryPolicy.ts` | a key's seen `rev` not compared with the stored one | `page-memory-batch` "stale seen rev" |
| M1-M23 | `pageMemoryRoutes.ts` | a list that cannot be read, or a label's `unreadable` row, answered as a label not held (`no-memory-here`) | `page-memory-routes` "folder list unmeasured" |
| M1-M24 | `pageMemoryPolicy.ts` | every batch id kept, not the last 8 | `page-memory-batch` "ninth batch" |
| M1-M25 | `pageMemoryPolicy.ts#batchIdOk` | uppercase hex admitted | `page-memory-batch` "malformed id" |
| M1-M26 | `pageMemoryPolicy.ts` | `looksSecret` asked of the value only | `page-memory-batch` "a key that looks secret" |
| M1-M27 | `pageMemoryRoutes.ts` | a page with no row answered in the `held: true` arm, empty, with a handle | `page-memory-routes` "a read of a page with no row" |
| M1-M28 | `pageMemoryPolicy.ts` | the refused secret-looking key kept in its result row, so in the answer stored in `recentBatches` | `page-memory-batch` "a key that looks secret" (reads `recentBatches`) |
| M2-M1 | `memoryWire.ts` | the window not sliding (a fixed bucket) | `docs-memory-wire` "sliding window" |
| M2-M2 | `memoryWire.ts` | the ports check removed | `docs-memory-wire` "every grammar refusal" |
| M2-M3 | `memoryWire.ts` | `bad-query` sorted `retry` | `docs-memory-wire` "answer sorting" |
| M2-M4 | `memoryPort.ts` | a second batch sent while one is in flight | `docs-memory-port` "one batch in flight" |
| M2-M5 | `memoryPort.ts` | a fresh id on retry | `docs-memory-port` "retry" |
| M2-M6 | `memoryHelper.ts` | `setItem` throws for rate | browser "keystroke writer" |
| M2-M7 | `docs-scans.test.ts` | the allowance widened to `src/docs/mockup/**` | the planted controls in `src/docs/mockup/load.ts` and `src/docs/mockup/memoryPortSibling.ts` |
| M2-M8 | `memoryPlace.ts` | `?ref=default` keyed `:default` | `docs-memory-place` "a branch named default" |
| M2-M9 | `memoryPlace.ts` | the anchor check skipped | `docs-memory-place` "anchor" |
| M2-M10 | `MockupView.tsx` | the seed kept after a confirmed Load external | `mockup-view` "outside host after seed" |
| M2-M11 | `PagesThatRememberSection.tsx` | a row's key list rendered | `settings-pages-that-remember` |
| M2-M12 | `MockupView.tsx` | the page's memory read on mount, before Run scripts | `mockup-view` "no read with scripts off" |
| M2-M13 | `MockupView.tsx` | a `keep` opening given while an outside host is already loaded | `mockup-view` "outside host before Run scripts" |
| M2-M14 | `memoryWire.ts` and `memoryPort.ts` | the parser admits a `page` field on `save`, and the port's PUT names that page | browser "a save lands for the mounted page and only it" |
| M2-M15 | `memoryWire.ts` | the `ready` nonce not compared | `docs-memory-wire` "every grammar refusal" (wrong nonce) |
| M2-M16 | `memoryPort.ts` | a second `load` leaves the port open | `docs-memory-port` "hello once" |
| M2-M17 | `memoryPort.ts` | the `hello` sent on every `load`, not only the first | `docs-memory-port` "hello once" (the frame that loads twice) |
| M2-M18 | `memoryHelper.ts` | the seed written by `JSON.stringify`, not `scriptJson` | `mockup-load` "a seed no byte can end" |
| M2-M19 | `load.ts` | no helper written for a `none` opening | `mockup-load` "helper on every given opening" |
| M2-M20 | `MockupView.tsx` | no opening given to an outside-host scripted build | `mockup-view` "helper on every scripted opening" |
| M2-M21 | `MockupView.tsx` | line 2 keyed on the port alone | `mockup-view` "earlier version" (a seed and no port shows line 2) |
| M2-M22 | `MockupView.tsx` | the bar drawn in full screen | `mockup-view` "bar inline only" |
| M2-M23 | `memoryPortWorker.ts` | a `messageerror` not counted as a drop | `docs-memory-port` "messageerror counts" |
| M2-M24 | `memoryHelper.ts#MEMORY_SEED_MAX_CHARS` | one character per byte instead of six | `docs-memory-helper` "the frame term holds" |
| M2-M25 | `MockupView.tsx` | a `too-fast` refusal shows no sentence | `mockup-view` "too fast" |
| M2-M26 | `ccd/ccd`'s `on_ref`, the committed read's ancestry check (Python inside `ccd/ccd`) | answering `contains` always | `docs-page-memory-anchor` (the re-made branch's `not-contained`) |
| M2-M27 | `memoryWire.ts#cutAtBodyLimit` | removals placed after sets | `docs-memory-wire` "cut at the body limit" |
| M2-M28 | `memoryPlace.ts` | an anchor read that could not be measured gives memory | `docs-memory-place` "unmeasured" |
| M2-M29 | `memoryPlace.ts` | `default:local-main` admitted as a default ref | `docs-memory-place` "local default" |
| M2-M30 | `memoryPlace.ts` | a draft with no anchor given memory | `docs-memory-place` "draft" |
| M2-M31 | `MockupView.tsx` | the focus check's revision read skipped | `mockup-view` "focus check" |
| M2-M32 | `memoryPlace.ts` | an `unchecked` read outcome treated as `no-row` | `docs-memory-place` "a failed memory read is not an empty page" |
| M2-M33 | `MockupView.tsx` | the scripted frame drawn before the memory read answers | `mockup-view` "no frame before the read answers" |
| M2-M34 | `MockupView.tsx` | the earlier-version opening given a port | `mockup-view` "earlier version" (no port) |
| M2-M35 | `memoryHelper.ts#MEMORY_HELPER_CHARS` | computed from the `none` opening's text only | `docs-memory-helper` "the helper's ceiling" (equals the longest seedless text) |
| M2-M36 | `memoryHelper.ts` | a `none` opening's `setItem` kept nowhere, so `getItem` answers `null` | `docs-memory-helper` "the face reads back the visit" |
| M2-M37 | `memoryPort.ts` | a 503 `folder-unmeasured` given the reason `server-error` | `docs-memory-port` "retry" |
| TW-M1 | `MockupView.tsx` | the sentence shown with scripts off | `mockup-view` "scripts can send" |
| TW-M2 | `MockupView.tsx` | the sentence shown in full screen | `mockup-view` "scripts can send" (`frame=full`) |
| TW-M3 | `MockupView.tsx` | the sentence shown whenever `scripted` is true, a frame drawn or not | `mockup-view` "scripts can send" (over-budget, page-cap and navigated-away notes) |
| TW-M4 | `MockupView.tsx` | the sentence kept after Stop scripts | `mockup-view` "scripts can send" (after Stop scripts) |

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
- **(plan's call)** The phone's budget, 4.0 s, and its rollback. If IP-L4 measures the worst-case page over 4.0 s on the
  phone, the coordinator opens a ticket that takes LIB.7's listed-files and seed terms out again (the helper's length
  stays), built as its own small wave (the coordinator's ruling of 2026-12-05, review 5044's N2). Until IP-L4 is recorded, the grown cap stands on the desktop's
  measurement alone.

## Deviations found

The ten rows of design §7.3, numbered in the table's order (D-9366 to D-9375), one departure this plan found in its
first review round (D-9376) and one in its second (D-9377). Every number of the block issued to this wave is now
defined. Each build wave defines the numbers issued for it: M1's carries (wave 107) define D-9433 to D-9436, and their
review's carries (wave 108) D-9456 and D-9457, and M2a (wave 109) D-9462 to D-9464 and, in its first review round,
D-9466, and LIB-2 (wave 110) D-9485 and D-9486.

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
  `MOCKUP_MAX_SRCDOC_CHARS` (moved to `frameCap.ts`) gains two derived terms, the listed files and the seed with its
  helper, only if LIB.8's worst case renders within 2.0 s; the policy changes for three.js pages only (Q3).
- **D-9375** (row 10; M2a) — the browser test "no parent messages", `parent.postMessage` changes nothing. Instead: still
  true and still tested; a new case proves a save on the port lands and the same save by `parent.postMessage` does not.
- **D-9376** (LIB-2; found by review 5044's F6, the coordinator's ruling of 2026-12-05) — D-8662's record (the
  completion plan, 2026-11-16): `MOCKUP_MAX_SRCDOC_CHARS` is "the Budgets worst case (about 9.1 M, inside E4's 11.2 M)",
  pinned by `pwa/test/mockup-policy.test.ts` as at most 11 200 000, E4's measured render ceiling. Instead, only if
  LIB.8's listed-files and seed terms land: the cap passes 11.2 M, and the case's bound on `MOCKUP_MAX_SRCDOC_CHARS`
  becomes "the cap is at most the length rendered within budget": the length of the worst-case page LIB.8 padded to the
  cap's own length and measured rendering within 2.0 s, a literal figure recorded there with its date and LIB.8's note,
  written by LIB.8's commit; the 11 200 000 line then bounds `MOCKUP_PAGE_SRCDOC_CHARS`, unchanged (amended 2026-12-05,
  review 5050's G2). If those terms do not land, the bound on the cap stays at 11 200 000, which the cap with the
  helper's length meets, nothing departs, and LIB-2's note says so.
- **D-9377** (LIB-2; found by review 5050's N14, the coordinator's ruling of 2026-12-05) — D-9374 as design §7.3 row 9
  records it: `MOCKUP_MAX_SRCDOC_CHARS` gains its terms "only if" LIB.8's worst case renders within 2.0 s. Instead: the
  seedless helper's own exact length, `MEMORY_HELPER_CHARS`, derived from the helper's text and pinned under a ceiling
  M2a measures and states, joins the cap on every outcome, because from M2b every scripted opening carries the helper
  and a page at today's cap must still open; only the listed-files and seed terms wait on the measurement.
- **D-9380** (M1; the coordinator's ruling of 2026-12-05 on the review judge's `rules-mixed`) — M1.5 puts the root
  instructions' page memory sentence, and the census case that pins it in both directions, in M1's pull request beside
  the code. Instead: neither is in M1. A pull request that changes a rules file may change nothing else, so the sentence
  lands alone in a rules-only change after M1 merges, copied from the fenced block in M1's task note
  (`docs/superpowers/programs/native-docs-reader/m1-store.md`), and the census case rides a later server wave. The rest
  of M1.5's census stays in M1. The comment doors went the same way.
- **D-9382** (LIB-1; found by the first checks of LIB-1's pull request, the coordinator's ruling of 2026-12-05) — Task
  LIB.4's Files: `pwa/vite.config.ts` gains the listed chunks' `globIgnores` entry and their cache-first rule in LIB-1's
  own pull request, beside the code. Instead: that file also holds the hermetic test settings, so the review judge reads
  it as a rules file, and a pull request that changes one may change nothing else. The config's three rows (the
  `listed-lib-` prefix constant, the one `globIgnores` pattern and the one cache-first rule, each inert while no such
  chunk is built) landed alone first, in a config-only pull request. Each listed file's chunk takes that prefix from the
  name of the small module that reads the file (`pwa/src/docs/mockup/listed/listed-lib-*.ts`), as the PDF assets' chunk
  takes its name from `pdfAssets.ts`, so the config reads nothing from the listed-files table and names no chunk by
  function.
- **D-9383** (LIB-1; found by the first checks of LIB-1's pull request, the coordinator's ruling of 2026-12-05) — Task
  LIB.1's Files: `chart.js` `4.6.2`, exact, as design §1.3's measurements, §3.1's list and §3.2's example name it.
  Instead: Chart.js 4.6.2's registry entry declares a provenance record that the registry does not serve, so the build's
  `npm audit signatures` step refuses the install. The build ships Chart.js 4.6.1, exact, whose record is served and
  passes that check. Its `dist/chart.umd.min.js` is 210 082 bytes, and its licence file is byte-identical to 4.6.2's. The
  listed-files table, the notices and every listed address the tests spell say 4.6.1; the design's own rows are amended
  by a later wave.
- **D-9433** (M1's carries, wave 107; found by review 5086's I1 and N6, the coordinator's ruling of 2026-12-05) — M1.3's
  "retried batch": "an id in `recentBatches` is answered with its stored answer", the stored answer being the whole
  answer, and a batch with no bound on its changes. Instead: a batch holds at most `PAGE_MEMORY_MAX_CHANGES` (2 000,
  twice a page's keys) changes and one with more is refused `bad-batch`; the rate limit is derived from it. A kept answer
  is the batch's id, a 16-hex digest of its place and changes, its revisions before and after, and one letter per change
  for its verdict, with no key text, so `recentBatches` is bounded by `PAGE_MEMORY_MAX_KEPT_BYTES`; a retry's answer is
  rebuilt with the retry's own keys, and a kept answer of the old shape is read as it was stored, digest unknown. An id
  kept with another digest is refused `bad-batch` ("the id was sent before with another batch") and nothing is applied.
  Design §4.2, §6.1 and §6.3 amended to match.
- **D-9434** (M1's carries, wave 107; found by review 5086's I2, the coordinator's ruling of 2026-12-05) — M1.4's
  "looks-secret": "the read and the write answers that follow carry every stored key unaltered", with the reads masked
  as every answer is, by the frame-budget mask (`maskDeep`, one budget per answer). Instead: the five page memory reads
  are masked item by item (`maskEachItem`, each string under its own single-string budget), named once in
  `PAGE_MEMORY_READ_ROUTES` and read by the answer hook; the write's probe is that same item mask. So a page full of
  values each under the probe's budget reads back unaltered, which the frame budget could not promise. Every other route
  keeps the frame budget. Design §4.2 amended to match.
- **D-9435** (M1's carries, wave 107; found by review 5086's N2, the coordinator's ruling of 2026-12-05) — M1.3's
  "malformed id": the plan names only a malformed id as a whole-batch `bad-batch`, a refused key or value being answered
  key by key. Instead: a key the key rule refuses, or a value nested deeper than `PAGE_MEMORY_MAX_DEPTH`, refuses the
  whole batch `bad-batch` in `parseBatch`, as a body the console's helper would never send. M1's comments called this
  "decision F" of a note that carries no lettered decisions; they now cite this entry.
- **D-9436** (M1's carries, wave 107; found by review 5086's N3, the coordinator's ruling of 2026-12-05) — M1.1:
  "`shared/pageMemory.ts` ... imports only `shared/refusal.ts`". Instead: it also imports `shared/utf8.ts`, the shared
  UTF-8 byte counter, an L0 file with no imports, rather than a second byte counter beside it; the ring holds, and the
  vocabulary test's ring pin names both.
- **D-9456** (M1's second carries, wave 108; found by review 5105's F1 and F3, the coordinator's ruling of 2026-12-06) —
  D-9433: a kept answer of the old shape "is read as it was stored, digest unknown", which says neither how a retry against
  it is decided nor what becomes of its keys. Instead: a retry against a kept answer of the first build, which has no
  digest, is decided by its number of changes, the same number being the same batch; the first build's shape is read with
  its keys dropped, as one letter per result; and one holding more results than `PAGE_MEMORY_MAX_CHANGES` is left out of
  the list, since a retry of it has more changes than `parseBatch` admits and never reaches step 2 (the first build had no
  batch cap, and read as letters such an answer was written back over the column's bound, after which the page no longer
  read). D-9433 itself is unchanged. Design §6.3 step 2 amended to match.
- **D-9457** (M1's second carries, wave 108; found by review 5105's F2, the coordinator's ruling of 2026-12-06) — design
  §6.3 step 7, every batch's "id and answer join `recentBatches`", which M1.3 built for a batch refused at step 1 too.
  Instead: a batch refused for its epoch is not recorded, and the page's kept answers are left as they are, so the same
  stale batch sent again is refused the same way and changes nothing about the page, and its id never makes the same
  changes sent at the page's epoch read as a retry. A batch refused for its place (step 3) is still recorded. Design §6.3
  steps 1 and 7 amended to match.
- **D-9462** (M2a, wave 109; the brief's corrections 1, 3 and 4) — Task M2a.1's interfaces: `cutAtBodyLimit(set, seen)`
  answering `PageMemoryBatch['changes'][]`, `sortAnswer` answering one of three words, `answersByN` matched against "the
  batch's changes", and `parseFrameMessage(data, nonce, ready)`. Instead: `cutAtBodyLimit(set, seen, frame)` answers the
  parts as `PendingSave[]`, measured as the whole body the server reads (the envelope with the batch's epoch and place,
  each change and its comma), and `changesOf(part, seen)` writes a part's changes, so `answersByN(part, answer)` matches
  an answer's rows to the changes of the part that was SENT, in that part's order, never against the coalesced set, and
  answers `'mismatch'` for rows of another length; `sortAnswer` answers `{kind: 'verdict', answer}`, `{kind:
  'not-accepted'}` or `{kind: 'retry', reason}`, so the bar's reason is decided once, in the wire; `parseFrameMessage`
  takes the count of ports a message carried; and the wire gains `saveVerdict` (the console's own per-key answer to a
  key the key rule refuses, a value that is not JSON or is too deep, `not-accepted`, and one over the value limit,
  `value-too-large`, never batched; the coordinator's ruling of 2026-12-06), `seenAfter`, `tickStep`, `firstNote`,
  `batchIdOf`, `KeepOpening` and `ConsoleOp`. Every limit of the design is read from `shared/pageMemory.ts`; the wire
  defines bounds of its own, which no design limit names: `SAVE_NUMBER_LIMIT`, the parse's bound on a save's number
  (2^31, so a number stays a small integer), and the hold's three bounds of D-9466, each derived from the shared
  constants.
- **D-9463** (M2a, wave 109) — Task M2a.2's `MemoryPortDeps`, `{write: typeof writePageMemory, now, random, spawn: () =>
  Worker}`. Instead: `{write, random, spawn: () => MemoryPortWorker}`, with no `now`: nothing on the main thread reads a
  clock (the worker keeps its own for the rate span, and the timers are the platform's), and `MemoryPortWorker` is the
  part of a `Worker` the owner uses, so a test stands a fake in. `memoryPortDeps()` answers the real ones, and
  `MockupFrame` calls it.
- **D-9464** (M2a, wave 109; measured in the real browser, the coordinator's ruling of 2026-12-06) — Task M2a.4's row "a
  navigated frame never acts": "a frame that navigates before its first `load` receives no port, and its saves land
  nowhere". Instead: a frame that reloads itself before its first `load` fires one `load`, for the rebuilt copy, so the
  `hello` reaches that copy and its save lands, for the mounted page only; the port owner cannot tell the two copies
  apart from outside the frame, and no source change is made. The authority is design §8's row T9, "another document
  receives the port", whose walls are the shell's policy (no outside document in the frame), the `hello` on the first
  load only with a second load closing the port, and the page key being the console's, so a port in any hands writes only
  the opening page's own memory; the nonce is a cheap check against a stray first message, never a wall, as the page's
  own scripts can read it. The browser row is replaced by T9's rows: the reload, a self-built document with a wrong nonce
  (nothing lands), one carrying the page's own nonce (whatever lands names the mounted page only), an outside address
  (no outside document holds the port) and `about:blank` (nothing lands).
- **D-9466** (M2a, wave 109, its first review round; review run 5141's F1, the coordinator's ruling of 2026-12-06) — the
  plan and the design name no bound on what the console holds of the saves its worker admitted: the worker's rate limit
  bounds messages per window, not what the port owner keeps, so a page posting on the port itself, with fresh keys and
  large values, while a batch keeps retrying (the server down, the sign-in expired) grew the pending set without limit.
  Instead: what the port owner holds outside the one batch in flight, the pending set and the queued parts together, is
  bounded by three running tallies, each defined once in `memoryWire.ts` and derived from `shared/pageMemory.ts`:
  What the hold counts: one entry, with its key's bytes, for each name saved or removed since the pending set was last
  cut, and one more for each name standing in a queued part; a set adds its value's JSON text. A key standing in a queued
  part that is saved or removed again is two entries. A key the pending set holds, saved again or removed, adds no entry:
  that is true of the pending set only. The verdict sees the pending set's entry for the key and no other.
  - held entries, at most `MEMORY_HOLD_MAX_CHANGES = 2 * PAGE_MEMORY_MAX_CHANGES` (4 000), twice the batch cap;
  - content bytes (each held entry's key and, for a set, its value's JSON text, in UTF-8), at most `MEMORY_HOLD_MAX_BYTES
    = 4 * PAGE_MEMORY_MAX_PAGE_BYTES` (1 MiB), four page limits. Its edge is a removal of any key the pending set does not
    hold, an old name standing in a queued part included: the removal keeps that key's bytes in the hold;
  - save-number bytes (each held save number counted as the bytes of its decimal text), at most
    `MEMORY_HOLD_MAX_NUMBER_BYTES`, the same figure as the content bound and kept apart. The reason for the third: a page
    posting on the port itself can save one held key again at the rate the worker admits while the write stalls; its
    entry and its content stay flat, and only the numbers it piles up (each answered when the key settles) say how much
    the hold stands for. Counting the numbers against the entries bound was refused (the coordinator's ruling of
    2026-12-06): a page that changes the same 1 000 keys a flush, with a write slow for a few ticks, would meet
    `too-fast`. Its horizon, for a page that changes 1 000 keys a flush while a write does not answer, counted in flushes
    from the one whose batch that write carries (from a fresh mount, the page's first flush): from a fresh mount the first
    `too-fast` comes at flush 194, 97 s in. The helper's save number counts up through a mount and is weighed by its
    digits, so a write that stalls later in a mount meets it sooner, counted the same way: at its 184th flush after 50
    flushes have landed, at flush 151 (75 s) with 7-digit numbers (about 8 minutes into a mount), 133 with 8 digits and
    106 (53 s) with 10 (measured on the port in the fourth fix round; the fourth review's figures for a fresh mount and
    for a stall after 50 flushes are the same). Repeated one-digit
    numbers hold about 1.05 million list cells at the bound (the second review measured about 39 MB and 57 to 78 ms).
  What a page meets. A page that only changes the values of keys it holds: the pending set holds at most its 1 000 keys
  and one page limit of content, and the queued parts, being the rest of one cut (a tick sends every queued part before it
  cuts the pending set again), at most the same, so the hold stays at or under half of each bound however long a write is
  out. Within the page limit no part is queued for such a page at all: a content byte is at most two bytes of the body, so
  one page is at most about 570 000 bytes of body, under the body limit, and it holds at most a quarter of each bound. A
  page that removes keys and makes others, with fresh names or with names that come round again from a pool, adds
  an entry and the key text of every name it passes through until those land: it is taken until 4 000 entries or four
  page limits of key and value text are held, whichever comes first (with long names the content bound comes first), then
  each save that would add an entry is refused `too-fast` by its own number until the hold drains, while the saves
  already held still land. The heaviest page the helper allows with short names (each flush removes its 1 000 keys and
  sets 1 000 new names) meets the entries bound within a few flushes of one slow write: the second review's simulations
  put the first refusal 2.5 s into a write of 2 s or more and 3.5 s into one of 0.6 to 1 s, never for a write of half a
  second or less. The third review's page holds 50 keys of 800 bytes from a pool of 1 000 names, with values that fill
  the page, and swaps all 50 each flush: through a first write unanswered for 20 flushes and a slow second one, the
  content bound refuses it from about 18 s in (flush 37 counted from the page's first flush; the review counted 36), when
  the hold stands at 920 entries and 1 046 940 bytes of content, rising to 1 023 entries (the pool's 1 000 names and the
  23 queued); the entries bound is never near. Any fixed figure refuses rotation at some moment; a larger one only moves
  the moment and lets a misbehaving page hold more, so the figures stay (the coordinator's rulings on the second and third
  reviews), and the coordinator tickets the double count of a key standing in a queued part.
  None of the three figures is derived from what one flush can send: the helper can post more than the batch cap in one
  flush (a removal of a key the visit does not hold, and names made and removed inside one flush), which the coordinator
  tickets on the helper's side.
  The verdict is the wire's `holdVerdict`, pure, over the three tallies: a save onto a held key replaces its value and adds
  its number, taken when its content and its number fit; a save onto a new key also needs its entry to fit; a refused save
  changes no tally and is answered `too-fast` by its own number, the saves already held untouched and still landing, and a
  part that goes into flight takes its entries, content and numbers out of the hold. A save costs the console's thread the
  same however many numbers are held: the owner keeps one map and sets one entry a save, an entry's numbers are a list that
  shares its tail, and the tallies run (each entry carries its own counts), so nothing is copied or walked per save; a
  settle is one message to the worker, which tells each number on its own thread. The port owner acts on the verdict and
  decides nothing; the bar hears `too-fast` once a mount, whichever side refuses first. The revision map the console keeps
  of each key it has seen forgets a key when its removal lands, so it holds the keys this visit saw land and has not
  itself removed: for a console that is the page's only writer, no more than the keys the server keeps for the page (at
  most a page's 1 000); a second writer that removes keys this console set leaves them in it (the coordinator tickets that
  bound). It is copied once a settle.
- **D-9485** (LIB-2, wave 110; measured through the real builder, the coordinator's rulings of 2026-12-06) — Task LIB.7's
  listed-files term: for a module, `` `data:text/javascript;base64,`.length + 4 * ceil(bytes / 3) `` plus its import map
  entry as `scriptJson` writes it; for a classic script, its text and its `<script>` tags; summed over `LISTED_FILES`.
  Instead: the term is what the builder charges for each listed file named once, by a static import (a module) or a
  `<script src>` (a classic script). A module's entry holds its text as written: the builder rewrites a relative import of
  another listed file to that file's map name, so three.module, three.webgpu and GLTFLoader are each written 20 bytes
  longer than installed, which a new optional field of the list's row, `rewriteGrowth`, records (absent: none) and the
  "cap terms" case pins against the real builder for every module. Mermaid is two entries, the console's front module under
  its map name and the checked build under `#mockup/mermaid-build`. The map name written at each import's site and the
  import map element, once, are charged too. A classic script is charged its text, with no tags, for which its bytes are an
  upper bound (D3's text is 3 characters shorter than its bytes). The builder's term is 7 686 219 characters against the
  formula's 7 685 271: 948 more (the rewrite 80, the three.js map names at the sites 203, Mermaid's front module, map
  name at its site and second entry 651, the map element 48, less the classic tags 34; per file in LIB-2's note,
  `docs/superpowers/programs/native-docs-reader/lib2-render-budget.md`). None of this is on `main`: LIB.8 measured the
  heaviest page this term admits over its budget (a median of 4 831 ms against 2 000), so LIB-2 took the listed-files
  term, the seed's term and the `rewriteGrowth` field out again in its revert commit, and the cap went back to its page
  part, the helper with its element (D-9486) and the meta's correction. The terms commit keeps them in the branch's
  history for the wave that measures again; the note names both commits.
- **D-9486** (LIB-2, wave 110; measured through the real builder, the coordinator's ruling of 2026-12-06) — Task LIB.7's
  helper term, `MEMORY_HELPER_CHARS`, and the "cap terms" formula that adds it. Instead: the builder charges the helper's
  text and its own script element's tags (`'<script></script>'.length`, 17), so the term is `MEMORY_HELPER_CHARS` plus
  `frameCap.ts#MEMORY_HELPER_TAG_CHARS`, and the case measures the builder's charge for the helper (a page built with each
  seedless opening less the page built with none) against that sum.
- **D-9487** (M2b, wave 111; a finding carried into the wave, naming D-9466) — D-9466 bounds what the port owner holds of
  pending saves, and `memoryWire.ts#seenAfter` said its seen-revisions map holds no more than the keys the server holds
  for a console that is the page's only writer. With a second writer that is not so: another device's removal of a key
  this console set leaves its entry, so the map grows past the server's keys. Instead: the map is left unbounded and its
  comment says what it holds. From its start the map holds the seed's keys and the keys this visit's landed sets named,
  less any key this visit's own landed removal forgot, so it is bounded by the seed's keys and the distinct keys this
  visit's landed sets named (corrected in place in fix round 1, review 5332's F9). Dropping entries would bound it, but the
  console cannot tell which keys another writer removed, and a dropped entry for a key the server still holds would send
  its next save with seen revision 0 and have it refused `changed-elsewhere`. D-9466 and its wave's note are not edited.
- **D-9490** (AP, wave 112; Task AP.1) — design §3.2 says the authors' page gives the integrity values a page may carry for
  the CDN fetch outside the console. Instead: the page gives them for the ten listed files that carry a SHA-256 of their
  own (three.js's eight, Chart.js and D3), each the table's digest as the browser checks it, for the minified address the
  page gives, and none for Mermaid. The console's Mermaid copy is the reader library's module build, whose digest the
  table names through that library's manifest, not the CDN's `dist/mermaid.esm.min.mjs`, so no value the console pins
  belongs to that address. AP.1's case "the integrity values" derives each value from the table.
- **D-9491** (AP, wave 112; issued for this plan and defined at the closeout) — the wave table ("Waves, order and boxes")
  classes wave AP as documents only, in its Box column ("None: documents"). Wave AP also carried product code: of the eleven
  findings of review 3 of wave M2b that it carried, four changed the reader's view and its memory modules (carries 3 to 6:
  the Clear confirmation bound to the read it was opened on, a read made under another served ref name read again, a new
  read waiting for the save still on its way, and the port's state line), and the first fix round rewrote that Clear
  confirmation's guard (review 5426's F2) and the second fix round changed one line of it (review 5439's F-A). The other
  carries were tests, comments, the authors' page and the note. Instead: the table's row stands as it was approved, and
  this entry records that wave AP also carried that product code; the wave's note, `ap-authors-page.md`, has the list, each
  finding with its commit and its measured red count.
- **D-9496** (wave 115, the libraries and planner carries; the coordinator's rulings of 2026-12-08 on review 1 of LIB-1,
  its F5, call 4372, on review 5527, call 4452, and on review 5546, call 4477) — LIB.2's interface says a `listed-failed`
  reference is not written in, and its "wrong digest" case that the build writes nothing for it, so the reference stood as
  the page wrote it. A reader who confirmed the CDN's host through Load external, for an unlisted file the page names
  beside it, then let the browser fetch the failed listed address, not checked by the console. Instead: once a listed file
  has failed on a page (its digest or its load), whatever hosts the reader confirmed, the built page holds (a) no `script`
  element, HTML or SVG, and no `link` element of any `rel`, that names that file, and (b) for module imports, a null entry
  for every specifier the planner read for that address and for every bare name the page's prefix keys resolve to it. A
  `link`'s `href` and an SVG `script`'s `href` or `xlink:href` are resolved as a browser resolves them, the `#fragment`
  dropped (`load.ts#resolvedFileOf`); an HTML `script`'s `src`, an import specifier and a map value are matched by their
  exact text. A census row reads `listed-failed` exactly when the block removed or nulled its reference; a row whose
  element stays reads `external`, and Export answers for it as before. In detail:
  - An element naming its address by `src`, classic or module, is written with no `src`, `integrity` or `crossorigin` and
    no text.
  - Each specifier the planner read whose exact text is the address, or is the bare name the page's prefix key takes to
    it (`MockupRef.bare`), is mapped to null in the frame's import map, which the browser answers as an error and fetches
    nothing for; so is every bare spelling a prefix key of the page's map resolves to one of the file's spellings, whether
    or not the planner read an import of it. The page's prefix entry itself stands.
  - A page map's own entry for the address is dropped, as before.
  - An SVG `script`'s `href` or `xlink:href` naming the address is removed, and so is every `link` naming it, whatever its
    `rel` holds. That holds too for a listed file that failed as another listed file's import, which no reference row
    names (`MockupAssetResult.failedListed`). A stylesheet link's row (`MockupRef.link`) reads `listed-failed`.
  - A script or module reference that names the address as the other kind (a classic file imported as a module, or the
    reverse), which stays an external reference while nothing failed, becomes `listed-failed` with the file and is blocked
    the same way, so Load external does not offer it. Any other kind stays `external`.
  - The cap: each null entry is charged against the frame's cap as any entry of the build's is; a block the cap cannot
    hold is the cut's (`skipped: 'over-budget'`), and `census.ts#loaderUnfit` reads it as a cut, so that page is not
    framed with scripts run.
  - The limits, each outside the rule: a reference that cannot run or preload the file (an image, an SVG image, a font,
    CSS that is not a `link`, a fetch) keeps its element, and a confirmed host gets that request; an import in a script the
    planner does not read (the HTML comment marker, the scan limit) is left as written, like a computed form; a `script`
    `src`, an import specifier or a map value is matched by its exact text, so another spelling of the address is an
    ordinary external reference; what a page's own script builds at run time (a script element it creates, a `data:`
    worker, a computed `import()` address) is not a reference the planner reads, and a host the reader confirmed is open
    to it, as design T13 says. Every file on the list is a script, a confirmed host serves any other file anyway, and the
    design matches the exact address.
  - A known effect: a page whose own map sends the listed address to its own copy loses that import while the file has
    failed, where before it ran that copy.
  - A known gap: the null written for a bare name through the page's prefix is written even when the page's own map holds
    an exact key for that name, or a longer prefix key sends it elsewhere, so that import of the page's own file fails
    while the listed file has failed (follow-up `x5-fu-pages-libs-prefix-null-over-own-key`).
  - Unchanged: the `listed-failed` sentences, the content policy and the sandbox; Load external still offers hosts, never
    files. The wave's note, `closeout-pages-libraries-carries.md`, gives the cases and their measured red counts.
- **D-9504** (wave 119, the server-side carries; the coordinator's ruling of 2026-12-08, call 4379) — design §4.2 bounds
  the whole box by bytes alone (64 MiB), and nothing bounded how many page rows it keeps: every page a console has saved
  keeps a row, and a Clear empties a row's values but keeps the row. Instead: the box keeps at most 4 096 page rows
  (`shared/pageMemory.ts#PAGE_MEMORY_MAX_PAGES`). A batch that sets a key on a page the box keeps no row for, while it
  already keeps 4 096, is refused whole `not-accepted` through the existing whole-batch answer (step 3b of
  `pageMemoryPolicy.ts#verdictOfBatch`), and no row is made; a page that has a row goes on saving, and a batch of removals
  only is answered as before, since it makes no row. The word is `not-accepted`, never `box-full`: `box-full`'s sentence
  says to clear some, and a Clear frees bytes, not a page's place, so nothing frees a place yet; the freeing is ledger item
  `x5-later-pages-free-cleared-rows`. The console's words module is unchanged. The design's "The whole box" row carries a
  dated clause, the authors' page (`docs/conventions/interactive-pages.md`) names the cap in two cells, and the wave's note,
  `closeout-server-side-carries.md`, gives the cases and their measured red counts.
