# Pages that remember, AP: the authors' page and the lab (task note for the ledger)

Run 5394, wave 112 of the native Docs reader programme (ticket `x5-n4-pages-ap-authors-page`). It writes the page that
tells an author how to write an interactive page, `docs/conventions/interactive-pages.md` (design §9), and the small lab
pages a person opens on a phone and a desktop to measure what design §10 leaves to the lab, with their protocol note and a
browser case that fills the desktop Chromium column. Before them, the eleven findings review 3 of M2b carried into this
wave, each in a commit of its own or answered here. Plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`
(wave AP, Tasks AP.1 to AP.3), design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3, §4, §5, §9
and §10. Base: `main` at `b1f3a5565c`.

## What was built

| Task | Files | What |
|---|---|---|
| AP.1 | `docs/conventions/interactive-pages.md`, `pwa/test/mockup-libraries.test.ts` | The authors' page, §9's eight parts in order. Four cases read what it says from the console's own definitions (below). |
| AP.2 | `docs/conventions/interactive-pages-lab/` (seven pages, `model.glb`, `protocol.md`), `pwa/browser/docs-lab-pages.browser.test.ts` | Seven small pages, each printing its own results table that ends in a `state`/`done` row: `walls.html` (IP-L1), `libraries.html` and `model.html` (IP-L2), `two-devices.html` (IP-L3), `busy-loop.html`, `flood-strings.html` and `flood-objects.html` (IP-L5). The protocol note names each row's act and holds one results table, its Chromium column filled from the measured run. The case opens each page in the built console with Run scripts, only under `CCRC_MEASURE=1`. |
| AP.3 | this note | |

## Where the build departs from the plan

The brief's six points, each as built:

1. **Versions.** The authors' page names the versions `pwa/src/docs/mockup/libraries.ts#LISTED_FILES` holds, never a
   figure from the plan: Chart.js is 4.6.1 (D-9383), where the plan's AP.1 text says 4.6.2. AP.1's case "the authors' page
   names the listed versions" reads the table: every listed file's jsDelivr address, in its minified spelling, is on the
   page, and every `<library>@<version>` the page writes anywhere is a listed release, so a version copied from the plan or
   the design is refused wherever it stands.
2. **The cap.** The figure is read from `pwa/src/docs/mockup/frameCap.ts#MOCKUP_MAX_SRCDOC_CHARS` (9,094,557 characters at
   this base), and the case "the cap" checks the page carries the console's over-cap sentence filled with that figure as
   the view fills it (`MockupView.tsx`'s `pageCapNote`). The page says that a page a listed library takes over the cap is
   not framed once its scripts run, and that sentence shows: `census.ts#loaderUnfit` answers `page` for a listed library
   the cut kept out, and the view draws the same page-cap sentence for it.
3. **Memory, for an author.** Part 3 is written from the helper (`memoryHelper.ts`), the wire (`memoryWire.ts#saveVerdict`)
   and the words (`memoryWords.ts`) on `main`, in the design's words: what a page may keep and its limits (§4.2); what each
   refusal word means to the page, with the console's sentence for it (the case "the memory" checks every word of
   `PAGE_MEMORY_WHY` and every sentence `refusedSentence` answers); that removing a key the page does not hold answers ok
   without the console being asked (the helper's `flush`: a removal whose expected state is already absent is not posted,
   and its promises answer ok); and what a page sees when another tab or device changed it (§5.5: nothing pushed into the
   running page; `changed-elsewhere` or `cleared-elsewhere` at its next save of that key, the focus check's line, the
   newest values at its next opening). Two meanings are the wire's, not the design table's, and the page says them: a key
   the key rule refuses, and a value nested deeper than 32 levels, are answered `not-accepted` (`saveVerdict`).
4. **Lab pages.** They are public pages of a public repository, written for it, naming nothing private. The only outside
   addresses they name are the listed libraries' jsDelivr addresses and, on the walls page alone, one public STUN host,
   `stun.l.google.com` on port 19302, by its DNS name. The plan names the class and leaves the host to the page; the
   coordinator kept it (call 4221, mail of 2026-12-08) on six conditions, each held as said under "The STUN host" below.
   `two-devices.html` starts with design §4.4's fallback line and uses `memory.read` and `memory.save` as an author would.
5. **The lab case.** `docs-lab-pages.browser.test.ts` runs its pages only under `CCRC_MEASURE=1`
   (`describe.runIf(MEASURE)`), on the full desktop Chromium build. It was run that way through the fleet test wrapper,
   and the protocol note's Chromium column is filled from that run, dated: 2026-12-08, started 08:14 UTC,
   Chrome 153 (`chromium-1243`, the full desktop build). Every page's table reached done (7 passed, 1 skipped). One row
   showed other than design §1.3 records, and is recorded as it showed and was mailed to the coordinator (2026-12-08): on
   the walls page, an import map entry naming a `data:` module was refused. It is the console's build, not the walls'
   policy: `plan.ts#derive` refuses an import map value that carries its own bytes (spec 4.8, `refused:scheme`), and
   `importMapRefusedBy` then refuses the page's map whole (D-9152), so the name is never mapped; §1.3 measured a bare frame.
   That rule is pinned by an existing case, `pwa/test/mockup-loader.test.ts`, describe "X2 P6.2 the plan's seven cases",
   "loader: an import map naming data: is refused" (the map is listed unsupported, no row names the `data:` value, and the
   built page holds no import map), run on this branch: 1 passed. The coordinator ruled the row stands as it showed, with
   no deviation number (call 4226). The protocol note says under its table that this refusal is the console's, so it is
   expected in every engine and is not an engine gap. The authors' page now says which import maps the console keeps. The peer connection behaved as §1.3 expects: a
   reflexive candidate came back in all four deliveries, so `webrtc 'block'` held in none. The console's longest main-thread
   pause: 94 ms under the busy loop, 101 ms under the strings flood and 111 ms under the objects flood (the frame is isolated
   in this build), against §1.3's 104, 103 and 102 ms.
6. **The helper's text and the cap.** No carry changed the helper: `memoryHelper.ts` and `frameCap.ts` are unchanged
   against the base, so `MEMORY_HELPER_CHARS` and the cap stand as they were and no measured bound moved.

Beside those six:

- **D-9490.** Design §3.2 says the authors' page gives the integrity values. It gives them for the ten listed files that
  carry a SHA-256 of their own, and none for Mermaid (below).
- **The integrity values were checked against the CDN.** Each value is the table's digest written as the browser checks it
  (`sha256-` and the base64 of the digest), and the case "the integrity values" derives each from the table. On
  2026-12-08 one read each of six served files (Chart.js on jsDelivr and on unpkg, D3, the three.js module and core
  builds, `GLTFLoader`) answered exactly the table's digest, so the example page carries its value with
  `crossorigin="anonymous"`.
- **AP.1 has four cases, not one.** The plan names one, "the authors' page names the listed versions". The other three
  (the integrity values, the cap, the memory) pin the rest of what the page says that the console also decides, so the
  page cannot promise more than the code does.

## Carried findings

The eleven findings of M2b's review 3 (coordinator mail of 2026-12-08), in the order they were built. Each red count is
the suite run with the mutation in, against the green total without it.

| Carry | Commit | What | Measured red |
|---|---|---|---|
| 1 | `fe5fe78b62` | A case that Reload takes the "That could not be cleared" sentence away | `setClearFailed(false)` taken out of `reloadMemory`: 1 of 177 view cases |
| 2 | `f71c40f893` | `memoryWire.ts#seenAfter`'s comment says D-9487's corrected wording only | none: a comment |
| 3 | `4d7cdbb06f` | The Clear sheet is bound to the read it was opened on: it closes when that answer stops standing, and its confirm acts only for that read | the sheet drawn whatever answer stands: 1 of 179; the read-id guard dropped from the confirm: 1 of 179 |
| 6 | `2f115a5fb4` | The port's state line goes in the same render when the opening stops being a keep opening | the clear taken out: 3 of 182 |
| 4 | `3628e099cd` | A read made under another served ref name is read again (below) | the name not compared: 1 of 41 place cases, 3 of 184 view cases |
| 5 | `c3c8ff50e4` | A new read waits for the save the last port still has on its way (`MemoryPort.settled`) | the view not waiting: 2 of 186 view cases; `settled` answering at once: 2 of 55 port cases |
| 7 | `9a1abe144c` | The browser harness's comments: four exceptions to the empty answer, and the two page-memory constants are the empty store's answer | none: comments |
| 8 | `22eda7e5e0` | Both browser files read `MOCKUP_SANDBOX_SCRIPTED`; the harness gains `holdMemoryRead`; a LIB.4 case holds the read | the chart helper taking the first frame: the new case fails (it waits for the chart in the static frame and times out), 1 failed |
| 9 | `99dfde82cf` | The authors' page: removing a key the page does not hold, and what it sees if another device set it meanwhile | point 3 above |
| 10 | `99dfde82cf` | The authors' page: a page a listed library takes over the cap is not framed with scripts run, and the over-cap sentence shows | point 2 above |
| 11 | this note | Two plan wordings, recorded and left as they are | below |

**Carry 4: the choice.** The served ref's NAME is compared for every read (`memoryPlace.ts#memoryAnswerStands`), so a
re-list that moves the default view to another ref (the project's default branch changed), or a branch view from its local
to its origin side, reads again, and the new port carries the new `servedRef`. A move of the commit alone is not
re-measured during a visit: the tree's re-list on a tab return would otherwise restart every running page whenever the
branch moved. The comment says so exactly, and so does the authors' page (part 5): the checks are made at Run scripts and
Reload; a running page keeps its opening while commits arrive; a change of the served ref's name checks again and starts
the page again.

**Carry 5: fixed within the port's bounds.** The write on its way is already bounded by the port's write deadline
(`READ_TIMEOUT_MS`), so the new read waits for it at most that long; a batch waiting to be tried again is dropped at close
and not waited for. So the authors' page need not warn of that refusal after a rebuild; it still says a page must expect
`changed-elsewhere` from another tab or device.

**Carry 11: two plan wordings, left as they are.**
- The sentence above the plan's deviation entries names the page-memory waves' numbers only (M1's, M2a's, LIB-2's), not
  every entry below it; it is not edited.
- AP.1's task text says Chart.js 4.6.2; the table holds 4.6.1 (D-9383), and the authors' page follows the table.

## The STUN host

The coordinator's six conditions (call 4221), each as held:

1. **One literal, in one place.** `walls.html` holds the host and port once, as `STUN_HOST` and `STUN_PORT` at the top
   of its script. The sentence on the page that names them, the peer connection's address and the one network `fetch`
   are each built from those two constants.
2. **The name is fixed.** Every attempt's `iceServers` entry is exactly `{ urls: 'stun:' + STUN_HOST + ':' + STUN_PORT }`,
   with no user name and no credential. Nothing the page computes, reads or keeps reaches the name or the checks. The
   table's row for that road says "not shown".
3. **No other host.** The STUN host is the only outside address the walls page names, in all four attempts, and there is
   no `turn:` address. Its network `fetch` probe asks the same host over `https`, which the walls refuse. The other lab
   pages name only listed library addresses, which the console writes in from its own copy.
4. **Only the measure-switched case contacts it.** Without `CCRC_MEASURE=1` the lab case holds one empty case: 1 passed,
   7 skipped. Its browser starts, and the lab files are read, inside the switched block, so no page opens and no peer
   connection is made. No other
   browser file names a lab page.
5. **The row is what the run showed.** A reflexive candidate came back in all four attempts. No second host was tried.
6. **The protocol note names the host.** IP-L1's act names `stun.l.google.com` on port 19302, and so does the list of
   pages.

## The walls did not move

No schema migration, no new door, nothing in the store or its policy, nothing in the sandbox attributes or the content
policy's text. Against the base, `git diff b1f3a5565c HEAD -- server shared ccd` is empty; under `pwa/src` four files
changed (`MockupView.tsx`, `mockup/memoryPlace.ts`, `mockup/memoryPort.ts`, `mockup/memoryWire.ts`, the last in a comment
only), the view, the place file and the port the carries name; `mockup/policy.ts`, `shim.ts`, `memoryHelper.ts` and
`frameCap.ts` are unchanged; and no added or removed line under `pwa/src` names `sandbox`, `allow-scripts`,
`allow-same-origin`, `MOCKUP_CSP` or a content policy. Neither the console's build configuration file nor the root
instructions file changed.

## Measured

Each file run alone through the fleet test wrapper, two workers, in the foreground, on this branch.

| File | Count |
|---|---|
| `pwa/test/mockup-libraries.test.ts` (AP.1) | 11 passed |
| `pwa/test/mockup-view.test.tsx` | 186 passed |
| `pwa/test/docs-memory-place.test.ts` | 41 passed |
| `pwa/test/docs-memory-port.test.ts` | 55 passed |
| `pwa/test/docs-memory-wire.test.ts` | 99 passed |
| `pwa/test/docs-memory-words.test.ts` | 29 passed |
| `pwa/test/docs-scans.test.ts` | 203 passed (a first run under heavy load timed out two scans, 5 s and 30 s; alone again, all passed) |
| `pwa/test/mockup-loader.test.ts`, "loader: an import map naming data: is refused" | 1 passed |
| browser: `docs-mockup.browser.test.ts` | 23 passed |
| browser: `docs-mockup-libraries.browser.test.ts` | 18 passed |
| browser: `docs-memory-port.browser.test.ts` | 23 passed; a first run failed one case (the port posting past the rate waiting 20 s for its `too-fast`), and passed alone again, the box's load at 17 |
| browser: `docs-mockup-export.browser.test.ts` | 20 passed |
| browser: `docs-mockup-worst-case.browser.test.ts` | 3 passed, 2 skipped (its measured block) |
| browser: `mockup-loader.browser.test.ts` | 6 passed |
| browser: `settings-integrations.browser.test.ts` | 5 passed |
| browser: `linear-workspaces.browser.test.ts` | 16 passed |
| browser: `project-linking-card.browser.test.ts` | 12 passed alone; a first run, the box's load near 20, timed out one case at 120 s (the keyboard walk at 1280px) |
| browser: `project-linking-card-wide.browser.test.ts` | 10 passed alone; the same first run timed out one case at 135 s (every row opened at 1470px, in both skins and both themes) |
| browser: `docs-lab-pages.browser.test.ts`, without the switch | 1 passed, 7 skipped (the measured block skips whole; its browser is launched and the lab files are read inside that block, so no page, no file under `docs/` and no peer connection is opened) |
| browser: `docs-lab-pages.browser.test.ts`, with `CCRC_MEASURE=1` | 7 passed, 1 skipped, three times: the run at 08:14 UTC the protocol's column records, a second at 10:3x UTC, and a third at 12:2x UTC on the final lab file (its files read inside the measured block). Every row of the later two reads as the first (only the blob address's random id differs); the main-thread gaps were 196, 92 and 192 ms, then 122, 291 and 189 ms, the box's load near 10 to 20 |
| `server/test/ci-ledger-guard.test.ts` (layout) | 32 passed |
| after the first run's fixes (below): `server/test/source-bytes.test.ts`, `server/test/ci-reach-census.test.ts`, `server/test/deviation-refs.test.ts`, `pwa/test/docs-screen.test.tsx`, `pwa/test/mockup-view.test.tsx`, `pwa/test/browser-dist.test.ts` | 2, 14, 35, 143, 186 and 21 passed |
| after those fixes, the browser files that mount the viewer again: `docs-mockup`, `docs-mockup-libraries`, `docs-memory-port`, `docs-mockup-export`, `docs-mockup-worst-case`, `mockup-loader`; and the compile check | 23, 18, 23, 20, 3 (2 skipped) and 6 passed; compile check passed |
| the whole-tree guards | citations 4, anchors 9, growth check 63 (3 skipped), deviation refs 35, dtbd 1, hibernate census 13, delegation census 41, consolidation census 33, ccd contexts 15; console: browser build 21, theme ids 15, theme catalogue 20, skin catalogue 17 |
| the console's compile check | passed, no errors (a first run was stopped by the test slice's memory cap, beside other heavy runs; alone it passed) |
| one production build | passed |

**The browser leg's start under load.** Several browser runs ended before any file started, with "No test files found" and
a crash in vitest's error printer (`code.charCodeAt is not a function`). The cause is the shared build: the browser global
setup builds the console once with a 170 s limit (`pwa/browser/dist.ts`), and on this box the build took 101 to 166 s in
the runs that started (a direct build took 192 s of wall time for 52 s of CPU, at a load near 20), so a slower build
passes the limit and the setup's error is lost in the crash. Each such run was repeated when the box was quieter; no count
above comes from a run that did not start. The limit is outside this wave's claim and is left as it is.

`browser-dist` was red once on this branch: the lab case served the shared build in another shape than the guard reads (1
of 21). It now does (`ebc92e76ac`): 21 passed.

**The pull request's first run was red, on five tests; four were this wave's, fixed together in one commit.** None of the
four was among the files run alone above.
- `server/test/source-bytes.test.ts`: `model.glb` is binary and the guard reads every tracked file as text unless its list of
  binary extensions names it. That list is kept by hand on purpose ("adding a binary asset is a deliberate edit here"), so
  `glb` is added to it, with the lab model named beside it.
- `server/test/deviation-refs.test.ts`: this note wrote the wave's unused number, which then stood above the ledger's high
  water and would have raised the floor's seed. The brief said an unused number is written nowhere; the note no longer
  names it.
- `server/test/ci-reach-census.test.ts`: the lab case read the lab folder when its module loaded, so the browser leg read
  `docs/` in CI even without the switch, and a docs-only change could break it while the queue skips the browser shards.
  The read now happens inside the measured block, which no CI leg switches on, so the browser leg and the pwa build read
  nothing under `docs/` in CI and the reach list stays true. The folder is joined from the repository root rather than
  written as one path leaving `pwa/browser/`, because the census counts such a path as a read the leg makes; the case's
  comment says so.
- `pwa/test/docs-screen.test.tsx`, "a view=committed change starts the viewer over": carry 5's wait put a turn between Run
  scripts and the scripted frame even when no port had ever opened, and this case reads the frame in the same turn as the
  tap. The view now waits only when a port has opened, so a first Run frames as it did on `main`. Carry 5's mutant (the
  wait taken out) still fails 2 of 186 view cases, and docs-screen passes 143.
- `pwa/test/instrument-shell.test.tsx`, "every route says where you are": a 5 s timeout, and the same case fails alone on a
  clean checkout of `main` at `d2fa8c0ad0` (1 failed, 54 passed). It is `main`'s, reported once and left as it is.

## Deviation numbers

D-9490 is defined once, in the plan's "Deviations found", after D-9487. The wave's second issued number is unused: it is
written nowhere in the tree, and the hand-off mail names it. D-9383, D-9152 and D-9487 are cited, not redefined.

## The model file

`model.glb` (1 976 bytes) is the one binary file of the wave. A generator kept outside the tree, in the session's temp root
(`write-model-glb.mjs`), wrote it once and is not committed. The generator builds a binary glTF 2.0 file from code: a
textured cube of 24 vertices (positions, normals, texture coordinates) and 36 16-bit indices, one material whose base
colour is an 8 by 8 RGBA checker PNG of 85 bytes, embedded as a buffer view, a 1 020-byte JSON chunk and a 928-byte binary
chunk. To make it again, write the same cube with any glTF writer: nothing in the console depends on its bytes, only the
model page and the lab case open it.

## What the lab case cannot tell apart

The harness's own start script writes the console's two appearance keys (`ccrc-skin`, `ccrc-theme`) into every frame's
`localStorage` (`openApp`'s first init script), a lab page's frame included, so in the measured run the two-devices page's first batch carried those two
keys beside `ticks`. That is the harness, not the page. In the console the page's `localStorage` face keeps what a script
in the frame writes, as it should.

## What a person sees

**The authors' page.** In Docs, under Conventions, "interactive-pages" tells whoever writes an HTML page what the console
lets it do once you tap Run scripts. It covers:
- what works (scripts, canvases, 3D, workers) and what never does (requests to the internet, WebAssembly, dialogs);
- that a page can still send data out by a peer connection, so nothing private belongs in one;
- the exact library addresses to copy (three.js 0.185.1, Chart.js 4.6.1, D3 7.9.2, Mermaid 12.1.0), with their integrity
  values;
- the size limits, including the sentence the console shows when a page is too long to run;
- how a page keeps ticks and notes across visits and devices, what it is told when a save is refused, what happens when it
  removes something it never kept, and what it sees when another device changed the page;
- which pages get no memory, and why;
- a short example page with a chart and a tick list.

**The lab pages.** Under Conventions, `interactive-pages-lab` holds seven small pages. Each shows a table of what the page
could do and ends with "done":
- **walls** tries each thing the walls allow or refuse, and contacts one public STUN host, which it names, to show whether
  a peer connection gets out;
- **libraries** draws a 3D scene, a chart and a flowchart;
- **model** loads a small textured cube;
- **two-devices** keeps five tick boxes, so you can tick them on a desktop and see them on a phone;
- **busy-loop** and the two **flood** pages keep a page busy, so you can see whether the console's own buttons still
  answer.

The protocol page says what to do with each on a phone and a desktop. It already holds what desktop Chromium showed.

**In the reader, from the carried fixes:**
- Reload now takes away a "That could not be cleared" sentence left under a page.
- The Clear question closes if the page under it moves on before you answer.
- The line about a waiting or refused save goes away when the page stops keeping (after Load external, say).
- A page is read again when its project's default branch changes while it is open.
- After a rebuild, a page no longer starts before the change it was saving has finished.
