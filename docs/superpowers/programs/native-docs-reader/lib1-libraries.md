# The listed libraries, wave LIB-1 (wave 104), task note for the ledger

Run 5066, wave 104, the native Docs reader programme, ticket `x5-n3-pages-lib1-libraries`. The plan is
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, wave LIB-1, Tasks LIB.0 to LIB.6. The design is
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md`, §3. Deviation numbers issued to this wave: D-9382 and
D-9383, each used only where "Deviations found" below defines it.

## What the wave ships

- **LIB.0:** the design's task note, `w99-interactive-pages-design.md`, written byte for byte from the text the coordinator
  supplied, in a commit of its own.
- **LIB.1:** three 0.185.1, chart.js 4.6.2 and d3 7.9.2 are installed at exact versions, with no range. Mermaid 12.1.0's bytes
  come from the reader library the console already pins, `@synapsium-labs/pinax-lib` 1.2.0. `pwa/src/docs/mockup/libraries.ts`
  is the table of the eleven listed files: library, version, file, accepted spellings, kind, import-map name, size and
  digest. `listedFileOf` is the one address matcher. `pwa/src/docs/mockup/libraryAssets.ts` holds one literal lazy import for
  each row.
- **LIB.4 (build):** each listed file is a lazy chunk of its own, named with the prefix `listed-lib-`. The service worker
  does not precache those chunks, and it answers them by one cache-first rule.
- **LIB.5:** `pwa/public/licenses/listed-libraries-NOTICES.txt` holds each library's installed licence text byte for byte.

## Measured

### The table against the installed bytes

Every row's size and SHA-256 were computed from the installed package's file and match the plan's figures to the byte. Mermaid's
row does not repeat a digest: it names the reader library's own manifest entry, `mermaid/mermaid.mjs` (3 748 365 bytes). The
test reads that entry from the installed manifest and checks it against the bytes.

### The chunks a production build emits

From a scratch build of this branch's config, with the loaders reached. The sizes below are the emitted chunk's bytes; each
chunk is the file's text as one escaped string literal, so it is a little larger than the file.

| Chunk (name before the hash) | Bytes |
|---|---|
| `listed-lib-three.core.min` | 385 555 |
| `listed-lib-three.module.min` | 374 721 |
| `listed-lib-three.webgpu.min` | 668 905 |
| `listed-lib-three.tsl.min` | 23 706 |
| `listed-lib-OrbitControls` | 40 640 |
| `listed-lib-GLTFLoader` | 115 029 |
| `listed-lib-BufferGeometryUtils` | 37 682 |
| `listed-lib-SkeletonUtils` | 11 579 |
| `listed-lib-chart.umd.min` | 212 752 |
| `listed-lib-d3.min` | 280 765 |
| `listed-lib-mermaid` | 3 771 683 |

The reader library's manifest, read for Mermaid's digest, is a chunk of about 5.8 KB of its own (`assets-*.js`). The
service worker precaches it, since it carries no listed text.

### Mutants

Each mutant was made by hand with the Edit tool, run, and restored; see the departures below for why.

| Mutant | What was changed | Red |
|---|---|---|
| LIB-M1 | a digest's last hex digit | 2 cases ("digests", "loaders") |
| LIB-M2 | the version not compared in `listedFileOf` | 1 case ("addresses", on `three@0.187.0`) |

## Mermaid

**The notices.** Our notices file holds Mermaid's own licence text and names the reader library's notices file for the packages
Mermaid's build bundles. That file says it does not yet carry the licence texts of 13 of them. Those 13 texts are that
library's open item, not this wave's.

**The default layout, measured in Chrome (scratch, before LIB.2).** The build's default configuration says layout `elk`,
globally and under state diagrams, and ELK is left out of the build. So a flowchart drawn with the defaults throws "The ELK
layout is not part of this Mermaid build (elkjs is left out), so this diagram cannot be drawn." Separately, the build sets
its export's `startOnLoad` to false, so a page that relies on drawing on load gets nothing drawn and nothing thrown. The
reader's own Markdown figures never meet either cause, because the reader library's diagrams module names layout `dagre` and
calls render itself. This was mailed to the coordinator for a ruling, as the coordinator asked; the fixture page names no
layout.

## Where the build departs from the plan

1. The docs scan's two `LIBRARY_HOMES` rows (Mermaid's module build and the reader library's manifest, each read only by
   `libraryAssets.ts`) are in LIB.1's commit, not LIB.4's. LIB.1 is the commit that adds those imports, so no commit leaves
   the scan red.
2. The reader library's manifest is imported as text (`assets/assets.json?raw`) and parsed with `JSON.parse`. pwa's
   TypeScript configuration does not resolve JSON modules, and the manifest needs nothing more.
3. The mutants were not run with the coordinator's mutation runner, which runs Python only. Each was made by hand with the
   Edit tool, run red, and restored, as wave 102 did.

## Deviations found

None so far.
