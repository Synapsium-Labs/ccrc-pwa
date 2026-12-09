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
   policy and not the engine: the build leaves the map out before any engine sees the page, so the name is never mapped;
   §1.3 measured a bare frame. The coordinator ruled the row stands as it showed, with no deviation number (call 4226). The
   protocol note says under its table that this refusal is the console's, so it is expected in every engine and is not an
   engine gap. The authors' page now says which import maps the console keeps. The refusal has three layers, in this
   order (fix round 1 of review 5426, F3; this note first named the second as the cause, and the coordinator's mail had
   read it the same way):
   1. **The map reader**, `modules.ts#readImportMap`: a value that is neither a path nor an `https:` URL makes the map
      unreadable, and an unreadable map is refused whole. A `data:` value stops here.
   2. **The planner's scheme refusal**, `plan.ts#derive` (spec 4.8, `refused:scheme`): a map value that resolves to a
      scheme carrying its own bytes (`self-contained`: `data:`, `blob:`), to a fragment, or to an external address whose
      scheme is not `https` (`http:`, `mailto:`) is refused. A `data:` value never reaches it while the reader stands.
   3. **The built-page check**, `plan.ts#importMapRefusedBy` (D-9152): a map is refused whole when any of its rows is
      not `inline`, `external`, `skipped` or `listed`: a `refused` row (a scheme, a root-relative value, a climb out of
      the root or the docs sections, a backslash form), a `missing` row (a sibling absent at the commit), an
      `unsupported` row (a kind the table refuses, such as a `.json` sibling) and a `kept` one all refuse it.

   The case the first draft named, `pwa/test/mockup-loader.test.ts` "loader: an import map naming data: is refused",
   pins the outcome through all three: the map is listed unsupported, no row names the `data:` value, and the built page
   holds no import map. It stays green with either or both of the first two layers taken out (the review measured it), so
   it pins no single layer. Each layer taken out alone, with the loader suite (54 cases), the plan suite (56) and the load
   suite (73) each run alone:
   - the reader's scheme check taken out: 1 of 54 loader cases red, "readImportMap refuses an unreadable map, another
     top-level key, a non-string value and a sibling prefix";
   - the planner's scheme refusal taken out for map values only: nothing red in any of the three. No value the reader
     admits is a scheme the planner refuses, so for a map this layer is a second line no case can red alone. The review
     took the refusal out for every specifier, imports included, and then "a specifier may name only a sibling or https:
     data:, blob:, javascript:, http: and a climb out are refused" reds;
   - the built-page check taken out: 7 of 54 loader cases red, the five "an import map whose entry is …, which the
     planner refuses, is refused whole and removed" cases and two more of that round, a refused map's plan keeping its
     mark through a stylesheet's extension and Export extracting a refused map's page. None of the seven is a `data:`
     value.

   In each of those runs, and in one with nothing taken out, one load-suite case timed out at 5 s with the box's load near
   15: "a listed module both a page src and imported is charged for each write". That case is not this wave's, and this
   branch changes neither that suite nor the planner. Run alone again with nothing taken out, at a load near 6, the suite
   passed 73 of 73. The peer connection behaved as §1.3 expects: a
   reflexive candidate came back in all four deliveries, so `webrtc 'block'` held in none. The console's longest main-thread
   pause is in the protocol note's IP-L5 cells, over the worker's four runs and the review's one: 39 to 196 ms under the
   busy loop, 34 to 291 ms under the strings flood and 36 to 192 ms under the objects flood (the frame is isolated in this
   build). The worker's runs gave 91 to 196, 92 to 291 and 111 to 192 ms; the review's, at a load of 12 to 13, gave 39, 34
   and 36 ms, and per-call times about a third of the 08:14 run's. These are one box's readings and vary several-fold
   between runs, so the cells say so, and none is set beside §1.3's 104, 103 and 102 ms as a figure (fix round 1 of review
   5426, F8; fix round 2 of review 5439, F-D).
6. **The helper's text and the cap.** No carry changed the helper: `memoryHelper.ts` and `frameCap.ts` are unchanged
   against the base, so `MEMORY_HELPER_CHARS` and the cap stand as they were and no measured bound moved.

Beside those six:

- **D-9490.** Design §3.2 says the authors' page gives the integrity values. It gives them for the ten listed files that
  carry a SHA-256 of their own, and none for Mermaid (below).
- **The integrity values were checked against the CDN.** Each value is the table's digest written as the browser checks it
  (`sha256-` and the base64 of the digest), and the case "the integrity values" derives each from the table. On
  2026-12-08 one read each of six served files (Chart.js on jsDelivr and on unpkg, D3, the three.js module and core
  builds, `GLTFLoader`) answered exactly the table's digest, so the example page carries its value with
  `crossorigin="anonymous"`. In fix round 1 of review 5426 (F5) the rest were read too, at 14:32 UTC: each of the ten
  files once from jsDelivr and once from its unpkg spelling, twenty reads, every one answering exactly the table's value.
  The authors' page now says that, and no more.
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

**What the review judge read as weakened (fix round 1 of review 5426, F9).** The judge's check names the place suite and
the port suite among its words that do not block. Per file, each assertion that left and what stands in its place:

- `pwa/test/docs-memory-port.test.ts`: no assertion left. Against the base the file only gains lines (70, carry 5's
  cases).
- `pwa/test/docs-memory-place.test.ts`: two cases were rewritten when carry 4 renamed the answer's field from
  `anchorServed` (set only for an anchored read) to `served` (set for every read).
  - The old "an answer read for the target shown stands" became "an answer read for the target shown, under the ref name
    now served, stands":
    - `{ target, anchorServed: null }` → true, and `{ target, anchorServed: 'refs/heads/ws/board' }` → true, are now the
      one assertion `{ target, served }` → true. With every read carrying a name there is no unanchored form left to
      test.
    - The four false assertions (another target; the default page under `main`; another path; another project) stand,
      with the field renamed.
  - The old "an anchor read against another served ref does not" became "a read made while another ref name was served
    does not, with or without an anchor read (carry 4)":
    - `{ target, anchorServed: 'refs/heads/ws/old' }` → false stands as `{ target, served: 'refs/heads/ws/old' }` → false,
      now for every read rather than only an anchored one.
    - Three assertions are new: the default view's target is the same under `main` and under `master`; under another
      served name it → false; under the same name → true.
  - The old pair for a page with no target (`target: null` → true on an unkeyable context, false on a keyable one) stays
    in its own case, "an answer for no target stands only while none can be named", with the field renamed from
    `anchorServed: null` to `served`; that case's third assertion (`sameTarget(target, null)` → false) is unchanged.
  - One case is new, "a re-list that only moves the commit under the same name keeps the answer", with one assertion: a
    moved commit under the same name → true.

  The check only grew stricter: at the base an anchored read under another served name fell and an unanchored one
  stood; now every read under another served name falls, and a read under the same name stands as before. Carry 4's
  mutant (the name not compared) reds 1 of 41 place cases and 3 of the view's.

**Carry 11: two plan wordings, left as they are.**
- The sentence above the plan's deviation entries names the page-memory waves' numbers only (M1's, M2a's, LIB-2's), not
  every entry below it; it is not edited.
- AP.1's task text says Chart.js 4.6.2; the table holds 4.6.1 (D-9383), and the authors' page follows the table.

## Fix round 1 (review 5426)

The review read `37dbabe4b2` and said it cannot land, on F1 to F3. The coordinator's mail of 2026-12-08 named the round:
three fixes, five document fixes and one ruling. Each red count is the suite run with the mutation in, against the green
total without it.

| Finding | What | Measured red |
|---|---|---|
| F2 | Carry 3's guard after the clear's post compares the page the clear was opened on (the answer the sheet stood on, by target and served ref name, as `memoryAnswerStands` compares them), not the read id. Reload or Stop then Run on the same page moves the read id; its read can answer before the clear lands with the values being cleared, so a done clear now reads the page again whatever read is current, and a refused one shows its sentence. Four cases: a done clear after Reload, and after Stop then Run, on the same page; a refused clear after Reload; a done clear after a move to another page | carry 3's read-id guard as it stood at `37dbabe4b2`: 3 of 189 view cases (the three same-page cases); the guard taken out: 2 of 190 (both move cases, the refused one and the new done one) |
| F1 | The two-devices page and IP-L3's act say "the console's Clear under the page". The page's own button is renamed Untick all and says it removes the key `ticks`. The protocol no longer says that button "only saves an empty list": it saves `undefined`, which removes the key, a save and not a clear | none: page text |
| F3 | The note names the import map refusal's three layers in order, and which case reds for each one taken out alone (point 5 above) | the reader: 1 of 54; the planner for map values: none can red; the built-page check: 7 of 54 |
| F4 | The walls paragraph says the server folder moved by one line | none: the note |
| F5 | The authors' page says what was checked: all ten files, on both CDNs, twenty reads, every one matching | none: page text |
| F6 | The authors' page lists more ways the console refuses a map whole, read against `modules.ts#readImportMap` and `load.ts` at `53c0623026`. The review found three it still missed; fix round 2 (F-C, below) adds them | none: page text |
| F7 | Ruled: the spelling stands, and the census's blind spot is the coordinator's ticket. The case's comment and the note now say plainly that the census cannot see this read | none |
| F8 | IP-L5's main-thread cells give the range over every measured run and the box's load, not the first run's figures | none: the protocol |
| F9 | The section above on the place and port suites | none: the note |
| Condition 3 | IP-L1's act and the list of pages say the page's one fetch asks the same host over `https`; the note says the condition holds as one host with two addresses | none |

## Fix round 2 (review 5439)

The review read `53c0623026` and said it cannot land, on F6 (still open) and on one narrower road the F2 fix opened. The
coordinator's mail of 2026-12-08 named the round, the last: one line of code with its case, and document text. The
coordinator ruled F-A: the Clear's guard compares the row the Clear removes, which is the target alone.

| Finding | What | Measured red |
|---|---|---|
| F-A, F-E | The guard after the Clear's post compares the target of the answer the sheet stood on with the target of the page now shown (`sameTarget`, as the store keys a row: project, view, section, path), not the served ref name. A branch page served from origin and then from its local ref, or the default view's `main` then `master`, is the same row, so a clear done after such a move reads the page again. The served name stays compared where an answer is shown (`answered`). One case: confirm Clear on the branch page at origin, move to its local ref, the move's read answers with the values being cleared, the clear lands done; the page reads again, framed with nothing kept and no count. The comment above the guard says what is compared and why the served name is not | the round 1 guard (target and served name): 1 of 191 view cases (the new case); the guard taken out: 2 of 191 (the two move cases); the fix: 191 of 191. So the served-name half, which before this round no case could red (F-E), now has a case: comparing it reds the new one |
| F-B | The two-devices page's sentence beside Untick all says it saves `undefined`, which removes the key `ticks`: a save, not a clear | none: page text |
| F-C | The authors' page adds the three shapes it did not name: a sibling written without `./` or `../` (`"lib.js"`); a sibling that is not a script (`.js` or `.mjs`), or is not in the page's commit; an `integrity` that is not an object of strings. It also names a value that starts with `/`, holds a `\` or a space, or climbs out of the docs sections, and an address that is not `https` or a fragment. What was read, at this round's tip: every refusing return of `modules.ts#readImportMap`, the planner's refusals of a map value in `plan.ts#derive` (with `shared/docs.ts#resolveDocRef`, which it calls), and `plan.ts#importMapRefusedBy`. The page and this note no longer say "every way" | none: page text |
| F-D | The protocol's sentence above its table says the IP-L1 to IP-L4 rows read the same in every run and the IP-L5 rows do not. The IP-L5 cells give each range over the runs that recorded it, naming them (the worker's four and the review's one), and say they are one box's readings that vary several-fold. The run times say only what was recorded (08:14, the 10:30s, the 12:20s, 14:34 UTC). The note's lines above follow | the lab file with the switch: unrun this round. Four tries, alone, between 16:42 and 16:59 UTC at loads from 5 to 22, each ended before a file started ("No test files found"): the browser setup's one build has a 170 s limit, and a direct build at that time took 230 s. The ranges add the review's own run (39, 34 and 36 ms; per-call times about a third of the 08:14 run's) |
| F-F | The F9 section above describes the place suite as the file reads: the no-target pair in its own case with the field renamed, three assertions added in the carry 4 case, the re-list case new, and the base's behaviour for a read under another name | none: the note |
| F-G | Point 5's layers 2 and 3 in the code's words: layer 2 also refuses a fragment and any external value that is not `https`; layer 3 refuses any map row that is not inline, external, skipped or listed, a missing or unsupported-kind row among them | none: the note |

## The STUN host

The coordinator's six conditions (call 4221), each as held:

1. **One literal, in one place.** `walls.html` holds the host and port once, as `STUN_HOST` and `STUN_PORT` at the top
   of its script. The sentence on the page that names them, the peer connection's address and the one network `fetch`
   are each built from those two constants.
2. **The name is fixed.** Every attempt's `iceServers` entry is exactly `{ urls: 'stun:' + STUN_HOST + ':' + STUN_PORT }`,
   with no user name and no credential. Nothing the page computes, reads or keeps reaches the name or the checks. The
   table's row for that road says "not shown".
3. **No other host.** The STUN host is the only outside address the walls page names, in all four attempts, and there is
   no `turn:` address. Its network `fetch` probe asks the same host over `https`, which the walls refuse. So condition 3
   holds as one host with two addresses, `stun:` on port 19302 and `https://` on its own port, both built from the one
   constant; the coordinator read it so in fix round 1 of review 5426. The visible sentence names both, and so do the
   protocol's list of pages and IP-L1's act, which tells the person that opened outside the console their device makes
   both contacts. The other lab pages name only listed library addresses, which the console writes in from its own copy.
4. **Only the measure-switched case contacts it.** Without `CCRC_MEASURE=1` the lab case holds one empty case: 1 passed,
   7 skipped. Its browser starts, and the lab files are read, inside the switched block, so no page opens and no peer
   connection is made. No other browser file names a lab page. Condition 4 holds by that gating, not by the reach census.
   The case joins the folder from the repository root, and the census's text scan cannot see a read spelled that way:
   moved back to import time, the read would leave the census green. The coordinator ruled the spelling stands (fix
   round 1 of review 5426, F7) and tickets that gap in the census, which is older than this wave. The case's comment
   says the same.
5. **The row is what the run showed.** A reflexive candidate came back in all four attempts. No second host was tried.
6. **The protocol note names the host.** IP-L1's act names `stun.l.google.com` on port 19302, and so does the list of
   pages.

## The walls did not move

No schema migration, no new door, nothing in the store or its policy, nothing in the sandbox attributes or the content
policy's text. Against the base, `git diff b1f3a5565c HEAD -- server shared ccd` changes one line, the binary-file
guard's list of extensions (`server/test/source-bytes.test.ts` gains `glb`, with its comment; see "The pull request's first
run" below), and nothing under `shared` or `ccd`; under `pwa/src` four files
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
| `pwa/test/mockup-view.test.tsx` | 186 passed (190 after fix round 1's four cases) |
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
| browser: `docs-lab-pages.browser.test.ts`, with `CCRC_MEASURE=1` | 7 passed, 1 skipped, three times: the run started at 08:14 UTC the protocol's column records (no load recorded), a second started in the 10:30s UTC, and a third in the 12:20s UTC on the final lab file (its files read inside the measured block). The rows of IP-L1 to IP-L4 in the later two read as the first (only the blob address's random id differs); the IP-L5 rows vary: the main-thread gaps were 196, 92 and 192 ms, then 122, 291 and 189 ms, the box's load near 10 to 20 (per-call times recorded for the 08:14 run only). A fourth, in fix round 1 at 14:34 UTC on the round's lab files, the box's load 8 to 15: 7 passed, 1 skipped, the IP-L1 to IP-L4 rows as before, gaps 91, 118 and 178 ms |
| `server/test/ci-ledger-guard.test.ts` (layout) | 32 passed |
| after the first run's fixes (below): `server/test/source-bytes.test.ts`, `server/test/ci-reach-census.test.ts`, `server/test/deviation-refs.test.ts`, `pwa/test/docs-screen.test.tsx`, `pwa/test/mockup-view.test.tsx`, `pwa/test/browser-dist.test.ts` | 2, 14, 35, 143, 186 and 21 passed |
| after those fixes, the browser files that mount the viewer again: `docs-mockup`, `docs-mockup-libraries`, `docs-memory-port`, `docs-mockup-export`, `docs-mockup-worst-case`, `mockup-loader`; and the compile check | 23, 18, 23, 20, 3 (2 skipped) and 6 passed; compile check passed |
| the whole-tree guards | citations 4, anchors 9, growth check 63 (3 skipped), deviation refs 35, dtbd 1, hibernate census 13, delegation census 41, consolidation census 33, ccd contexts 15; console: browser build 21, theme ids 15, theme catalogue 20, skin catalogue 17 |
| the console's compile check | passed, no errors (a first run was stopped by the test slice's memory cap, beside other heavy runs; alone it passed) |
| fix round 1 (review 5426), each alone: `mockup-view.test.tsx`, `mockup-libraries.test.ts`, `mockup-load.test.ts`, `docs-screen.test.tsx`; browser `docs-mockup` and the lab case without the switch, then with it | 190, 11, 73, 143; 23; 1 passed and 7 skipped; 7 passed and 1 skipped |
| fix round 1, the whole-tree guards | citations 4, anchors 9, growth check 63 (3 skipped), deviation refs 35, dtbd 1, hibernate census 13, delegation census 41, consolidation census 33, ccd contexts 15, binary files 2, reach census 14, ledger guard's layout 32; console: browser build 21, theme ids 15, theme catalogue 20, skin catalogue 17; the compile check passed; the ledger guard passed by its trailer |
| one production build | passed |
| fix round 2 (review 5439), each alone: `mockup-view.test.tsx`, `mockup-libraries.test.ts`, `docs-screen.test.tsx`, `docs-memory-place.test.ts`, `docs-scans.test.ts` | 191, 11, 143, 41; docs scans 203 passed both times, but the first run's file failed on a cleanup hook (removing its temporary copies) that passed its 10 s limit at load near 20; alone again: 203 passed, the file green |
| fix round 2, the whole-tree guards | citations 4, anchors 9, deviation refs 35, dtbd 1, binary files 2, ledger guard's layout 32, reach census 14, growth check 63 (3 skipped), hibernate census 13, delegation census 41, consolidation census 33, ccd contexts 15; the compile check passed; the ledger guard passed by its trailer |
| fix round 2, the lab file with `CCRC_MEASURE=1` | unrun: four tries between 16:42 and 16:59 UTC each ended before a file started (the build's 170 s limit; a direct build took 230 s then) |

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
- which import maps the console refuses whole, among them the spelling an author writes first, `"lib": "lib.js"` (write
  `"./lib.js"`), and an entry naming a file beside the page that is not a script;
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
- **two-devices** keeps five tick boxes, so you can tick them on a desktop and see them on a phone. Its own Untick all
  button only removes its ticks; the lab's clear is the console's Clear under the page;
- **busy-loop** and the two **flood** pages keep a page busy, so you can see whether the console's own buttons still
  answer.

The protocol page says what to do with each on a phone and a desktop. It already holds what desktop Chromium showed.

**In the reader, from the carried fixes:**
- Reload now takes away a "That could not be cleared" sentence left under a page.
- The Clear question closes if the page under it moves on before you answer.
- A Clear you confirmed, followed by Reload or Stop then Run on the same page before it finished, now leaves the page empty
  as it should. Before this, the page could come back still showing what you had just cleared. The same holds when, before
  the Clear finished, the same page started being shown from another copy of its branch (the local one instead of
  origin's, say).
- The line about a waiting or refused save goes away when the page stops keeping (after Load external, say).
- A page is read again when its project's default branch changes while it is open.
- After a rebuild, a page no longer starts before the change it was saving has finished.
