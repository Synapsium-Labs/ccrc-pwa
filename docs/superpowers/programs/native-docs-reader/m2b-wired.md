# Pages that remember, M2b: memory in the walls view (task note for the ledger)

Run 5274, wave 111 of the native Docs reader programme (ticket `x5-n3-pages-m2b-memory-in-view`). It gives the reader's
walls view its memory opening: after Run scripts the view reads what the page remembers, decides which opening Figure 3
gives it, opens the port for a page that keeps, and says under the page what it keeps, with Clear. Settings gains the
"Pages that remember" card. Plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` (wave M2b, Tasks M2b.1 to
M2b.6, and its mutation rows), design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4, §5, §6.5
and §7. Base: `main` at `4a436664f4`. The fourteen findings earlier reviews carried into this wave are in too, each in a
commit of its own or answered below.

## What was built

| Task | Files | What |
|---|---|---|
| M2b.1 | `pwa/src/docs/mockup/memoryPlace.ts`, `server/test/docs-page-memory-anchor.test.ts` | Ring L1. Which page a value belongs to (`memoryTargetOf`: the page key, `:default` or `refs/heads/<branch>`), what a read answered (`memoryReadOutcomeOf`, the one mapper), the anchor read it needs (`anchorReadOf`), Figure 3's checks (`memoryPlaceOf`), the opening they give (`memoryOpeningOf`), the bar's count (`keptOf`), and the focus check's two deciders (`knownAfterAnswer`, `focusVerdictOf`). The anchor case runs the real `docs-show` read on a fixture home and a fixture repository: a branch deleted and made again from a commit without the anchor reads not-contained. |
| M2b.2 | `pwa/src/docs/mockup/memoryWords.ts` | Ring L1. Every sentence of §4.2, §5.3, §5.4, §6.5 and §7.2, byte for byte, with the limits written from the shared constants; which sentences carry Reload or Clear. Its suite pins each literal and reads the design from disk. |
| M2b.3 | `pwa/src/docs/MockupView.tsx`, `MockupFrame.tsx` | The view reads memory only after Run scripts, holds the scripted frame until the read answers, builds every scripted page with an opening (so every scripted page carries the helper), gives `MockupFrame` its `memory` for a `keep` opening only, and draws the bar: line one with Clear once something is kept, line two (or the plain sentence for a read-only or none opening, with its button), and the port's state line. Clear asks first, clears the page's handle and reads again. The frame reports its port to the view (`onPort`). |
| M2b.4 | `memoryPort.ts`, `MockupView.tsx`, `memoryWords.ts` | The port reports each answer of verdicts (`onAnswered`, with `prev` and `revision`). The view knows the page's revision and epoch from the seed, follows only the console's own answers, and on an answer from another hand, or a window focus whose revision read finds either number moved, says "This page changed in another tab or on another device." with Reload. |
| M2b.5 | `pwa/src/screens/settings/PagesThatRememberSection.tsx`, `IntegrationsSection.tsx`, `memoryPlace.ts`, `memoryWords.ts` | The card after the two Docs cards: one row a page with its name (a link to the page), its count, size and last save, Clear on a row and Clear all (each asking first, then reading the list again), the footer, the dark sentences, and the unchecked-folders sentence. The list's shape (`pageMemoryListOf`), a row's address (`cardRowHref`) and the clear's answer (`pageMemoryClearedOf`) are decided in `memoryPlace.ts`; the card draws and calls. |
| M2b.6 | seven specs | The walls frame's "no channel" sentences gain the memory port, one dated sentence each, at every place design §7.1 names (below). |

`pwa/src/lib/api.ts` gains the revision read, the list and the clear (`readPageMemoryRevision`, `listPageMemory`,
`clearPageMemory`), each through `request` and answering `{status, body}`, never rejecting.

## Where the build departs from the plan

The brief's seven points, each as built:

1. **One mapper.** `memoryReadOutcomeOf` is the one place a read's answer is sorted. A 403 and a body of a bad shape read
   `unchecked`; only the `no-memory-here` word reads `folder-gone`, and a 409 with any other body reads `unchecked`
   (fix round 1, review 5332's F4). Any other 2xx that is not 200, and any other status below 500
   but 401, reads `unchecked` with the server-error reason; an earlier version whose view check fails reads
   `earlier-off-view`, except an unmeasured anchor or a bad `via`, which read `unmeasured`.
2. **A masked read.** A read whose value comes back as the mask's notice (`shared/docsTracker.ts#hasSecretMaskNotice`)
   is a failed read, never a seed.
3. **Where the calls land.** The plan has M2b.3 produce `clearPageMemory` and M2b.5 add the list. The three calls landed
   in one `api.ts` commit (`a2cfa6e8cd`), with that file's holder's yes, because the file was held by another wave and one
   packet cost the holder less than three.
4. **A seed over the cap.** A scripted page that its seed and the helper take over the frame cap builds `too-large`, and
   the view shows its page-cap sentence and offers Stop scripts. Pinned by a load case and a view case.
5. **RULED (the coordinator, 2026-12-07).** The card's sentence for outside folders that could not be checked stands: "The
   outside folders could not be checked, so a page from a folder whose label now names another folder is not marked as
   earlier." It shows only when the list's answer carries `foldersUnchecked`, and design §6.5 has the dated clause
   (`5ce3c1f0c5`). Measured by reading: the list door asks for the folder list only when the rows hold an outside-folder
   row and sign-in is armed (`asksFolders`), which the doors case "the list's foldersUnchecked: true while unreadable,
   absent when read or not needed" pins (no folder read with project rows only), so the mark never arrives without a
   folder row; the card's row guard stays as a guard. A case pins that the mark absent shows nothing.
6. **The frame refuses a port without scripts.** `MockupFrame` opens no port unless `scripted` is true, whatever `memory`
   says (`352c841de7`). Without the guard 2 of the frame suite's 16 cases are red (the guard's own case and the `onPort`
   case, which also renders a static frame with `memory`), and the view and port suites stay green. That was measured again
   at the fix round's tree (review 5332's F10); the first count, 1 of 15, was taken at `352c841de7`. Its row is in the
   mutation table.
7. **The helper's length.** It is charged to the cap, whole, as before. `MEMORY_HELPER_CHARS` grew from 4 016 to **4 437**
   characters (carries 1 and 2), under its ceiling of 5 000; no bound was raised.

Other departures:

- **Sizes are binary.** `memorySize` writes the design's own units (1 KB = 1 024 bytes), so 1 048 575 bytes read "1 MB",
  never "1024 KB". The plan said "as the console's formatter writes them", but `humanBytes` writes decimal "kB". RULED in
  fix round 1 (review 5332's F5): design §6.5 carries it (amended 2026-12-07).
- **The dark card's singular.** "1 page in an outside folder is listed once you sign in." The design gave the plural only;
  RULED in fix round 1 (F5), design §6.5 now carries the singular.
- **"Not saved on leave"** is the one bar line that outlives the frame: it stands after Stop scripts until the next Run
  scripts, because the port tells it as the frame is torn down.
- **The focus check's line** shows on a `keep` opening only, and stands aside for a refusal that already carries Reload
  (its first sentence is the same, and one Reload is enough). A second focus after the line is shown reads again. A focus
  read that was out while one of the console's own batches was answered is ignored. **Residual:** if the store answers a
  focus read after the console's own batch committed, and that answer reaches the view before the batch's own answer, the
  line shows though no other hand wrote. The port does not say a batch is in flight, so the view cannot tell; Reload then
  shows the same page.
- **Two tests outside the wave's files**, each claimed first: the screen's Full screen case waits for the scripted frame,
  which now opens after the memory read answers; the settings census lists the new card.
- **The card's own words.** The design gave the card no words for a list being read, a failed read, its Retry or a refused
  clear. `memoryWords.ts` holds them ("Reading what pages remember…", "What pages remember could not be read.", "Retry",
  "That could not be cleared. Try again."), so the card types none. A failed read shows Retry, never the empty line.
  These were owed to the coordinator as a mail under the brief's stop-and-ask (a state the design had no sentence for)
  and were not sent; review 5332 found them (F5). RULED in fix round 1: they stand, and design §6.5 has one dated clause
  carrying each sentence, when it shows, the binary sizes and the age form, and naming the bar's Clear as a second place
  for the refused-clear sentence. The words suite pins each against the design file.
- **The card's age.** A row's last save is written by the console's age formatter, so the design's "4 minutes ago" reads
  "4m ago" (no formatter in the console writes "4 minutes ago" or "yesterday"). RULED in fix round 1 (F5), in the same
  clause.
- **The card's footer while sign-in is dark** sums the rows it lists, so the outside-folder pages it cannot list are not in
  the figure; the list answer carries no total, and this wave adds no field to a door.
- **The card's links.** A project row opens its page in its view (a branch as `?ref=`); an outside folder's row opens it by
  its label; a row of an earlier folder has no link, because its label now names another folder. The sheet's question is
  its title, with no body under it, and the footer shows on an empty list too ("0 KB of 64 MB used…").
- **M2b.6's citations.** The plan's sentence names "D-<its row's number>" of §7.3. Where a place has a §7.3 row it cites
  that number; where none does, it cites "§7.1, §7.2" (below).

## The specs' "no channel" (M2b.6)

Eighteen places in seven specs, one dated sentence each (`71522d3c0b`), citing the §7.3 row's number where the place has one:

| Spec | Places | Cites |
|---|---|---|
| Base spec | §5.6.1 | D-9367 |
| Rich docs | A1 | D-9369 |
| Rich docs | A2b, M8.10, M8.B5 | D-9370 |
| Rich docs | §4.4, §4.7, §5.1 | §7.1, §7.2 (no §7.3 row) |
| Completion design | Figure 2's caption, the W6 paragraph, the Frame row | D-9371 |
| HTML artifacts | §1.3, §4.5, A11 | D-9373 |
| Parity | §1.3, §4.8 | §7.1, §7.2 (D-9374 is the budgets ruling, not the channel) |
| Reader lab, reader mode | where each says the walls frame has no channel | §7.1, §7.2 |

§7.1 names two rows for rich docs §5.1; the second reads as the reader's own port bound to the srcdoc, which says nothing
of the walls frame, so it is not amended. The draft review spec has no sentence about the walls frame's channel (searched
for message, listener, channel and port) and is not edited. As the plan says, the completion plan's Global Constraints
line and the programme ledger's X5 brief are not edited: D-9372 and the ledger fold carry them.

## The walls did not move

No schema migration, no new door, nothing in the store or its policy beyond the carried wording, and nothing in the sandbox
attributes or the content policy. Against the base, `git diff 4a436664f4 HEAD -- server/src` touches one file,
`server/src/coord/pageMemoryPolicy.ts`, in comment lines only (carries 5 and 7); `pwa/src/docs/mockup/policy.ts`,
`shim.ts`, `server/src/coord/schema.ts` and `pageMemoryRoutes.ts` are unchanged; and no added or removed line under
`pwa/src` names `sandbox`, `allow-scripts`, `allow-same-origin`, `MOCKUP_CSP` or a content policy. The page still reaches
the console only through the one port, and only on a `keep` opening of a scripted frame.

## Growth

By the growth check's own counter (`netGrowth`, comments and blanks excluded), against the base: `pwa/src/lib/api.ts`
**+5**, under its limit of 40; `MockupView.tsx` +285, `memoryPort.ts` +10, `memoryHelper.ts` +4 and `MockupFrame.tsx` +2 (none of them a listed
file); the new files `memoryPlace.ts` 200, `memoryWords.ts` 123 and `PagesThatRememberSection.tsx` 116 code lines;
`load.ts`, `memoryWire.ts` and `pageMemoryPolicy.ts` 0 (comments only).

## Carried findings

1. **One flush carried more than the design's figure.** The helper now sends neither: its flush skips a removal of a key
   whose expected state is absent (the last value it sent for that key, else the confirmed one), so a removal of a key the
   page does not hold, and a name made and removed inside one flush, send nothing. A removal behind a removal still out
   is chained onto that one's answer rather than answered at once. `57d70737db`. Red before: the helper case whose flush
   carried 3 000 messages with 1 000 removals of absent keys.
2. **An earlier number landing after a refusal.** When an answer lands and the key is not changed since, the page's visible
   value is set to the expected state, so the page reads the landed value. Same commit, a helper case and the browser row
   "carried finding 2 of wave M2b" (a real port owner whose hold refuses the next number while the first is in flight).
   Mutants: every removal posted, 5 red; the old last-only rule, 1 red; a removal behind an outstanding removal answered
   ok at once, 2 red.
3. **A key counted twice in the hold.** Kept: two tallies. D-9466 already says a key saved again while its part is queued
   is two entries, so the bound still means what D-9466 says.
4. **The seen-revisions map with a second writer.** The comment on `memoryWire.ts#seenAfter` says what it holds: a key this
   console set and another device removed stays in the map while its removal here is refused. From its start the map
   holds the seed's keys and the keys this visit's landed sets named, less any key this visit's own landed removal
   forgot, so it is bounded by the seed's keys and the distinct keys this visit's landed sets named, not by the page's
   keys (one wording in the plan, the comment and here since fix round 1, review 5332's F9). Defined as **D-9487** in the plan's "Deviations found", naming
   D-9466 (`c2e3b08c7c`).
5. **A row from before D-9457.** The policy's digest comment says a row written before that fix can keep an answer of
   another epoch until eight newer batches or a clear (`5930fe4ed2`). D-9457 is not edited; this clause is its carry: a
   same id with the same changes at the row's epoch is then answered as kept (`cleared-elsewhere`, secret keys keyless).
6. **The kept batches row.** Design §6.1 has a dated clause: a batch refused for its epoch is answered and not kept
   (`65576543b3`).
7. **"Changes nothing about the page."** True of the verdict. For an existing row the store still runs its one update (the
   same revision, the totals counted again, the kept answers written again, a first-build shape rewritten without keys);
   with no row nothing is written. The policy comment, the store case's comment and a dated clause in design §6.3 step 1
   say so (`507d31be6a`).
8. **The secret-key table's titles.** The other-epoch row reads "no answer is stored and its retry is refused again with
   the keyless row" (`5003b784ea`).
9. **The reads' mask row.** Design §4.2 has a dated clause: the notice comes back only for a value that passed the write's
   probe while fewer mask generations were live (at three the probe cuts it, `looks-secret`), and the cost bound is per
   generation (runs times live generations; the item budget caps it at 8 192 checks) (`b12a0d2ae5`).
10. **A control line that could not fail.** Removed (`b5c90fe97a`). Measured with a mutant that lets every value through the
    secret probe: the case's results line goes red and the removed line stays green.
11. **The second carries wave's red count.** At its base the store suite had **3** red cases, not 2 ("batch 3, store 3").
    That wave's note is not edited.
12. **Where the cap's terms were measured.** This note cites none of the cap library's terms. They live in commit
    `fd50a35840` of #4485's branch.
13. **Nothing reserves the helper's room.** Decided: not reserved. A build with no opening may use the whole cap; a page
    within the helper's charge of the cap builds `too-large` once it is scripted with an opening, and the view says the
    page-cap sentence (point 4). A reservation was built and measured first: it turned 8 policy cases red, which pin the
    library's static cap, so it was taken out. The merged LIB-2 note's sentence that the helper's characters are reserved
    is not true of the code; what holds is the above, pinned by the load case "a page that fits alone, by less than its
    helper..." and a new seed case (`bddafd9652`).
14. **The tag length.** The builder reads `MEMORY_HELPER_TAG_CHARS` from the cap's file (`b34c9a5337`). With the constant
    off by one: 1 case red before, 4 after (the cap terms, two load cases, one policy cap case).

## Mutation rows

Each mutant was made, run and undone; the count is the failing cases.

| Row | Mutant | Failing |
|---|---|---|
| M2-M8 | `?ref=default` keyed `:default` | 1 |
| M2-M9 | the anchor check skipped | 4 |
| M2-M28 | an anchor read that could not be measured gives memory | 2 |
| M2-M29 | `default:local-main` admitted as a default ref | 2 |
| M2-M30 | a draft with no anchor given memory | 1 |
| M2-M32 | an `unchecked` read outcome treated as `no-row` | 1 |
| own | a masked read taken as a seed | 1 |
| own (M2b.2) | `value-too-large`'s sentence written from the page limit | 3 |
| M2-M26 | `on_ref` answering `contains` always (in `ccd/ccd`, undone, never committed) | 3, the three not-contained cases (the read's own suite 93/93 with the case) |
| M2-M12 | the page's memory read on mount, before Run scripts | 12 |
| M2-M33 | the scripted frame drawn before the memory read answers | 1 |
| M2-M13 | a `keep` opening given while an outside host is already loaded | 3 |
| M2-M10 | the seed kept after a confirmed Load external | 1 |
| M2-M20 | no opening given to an outside-host scripted build | 3 |
| M2-M21 | line 2 keyed on the port alone | 1 |
| M2-M22 | the bar drawn in full screen | 0, an equivalent mutant: the full screen frame is static (Run scripts is not offered there), so the bar's scripted clause already keeps it out. Dropping the "framed and not navigated away" clause instead: 8 |
| M2-M25 | a `too-fast` refusal shows no sentence | 1 |
| M2-M34 | the earlier-version opening given a port | 2 |
| own | `onPort` never called | 9 |
| M2-M31 | the focus check's revision read skipped | 15 of the 20 focus cases (the other 5 are cases where nothing shows) |
| own | the focus race guard removed | 1 |
| own | `known` not moved by the console's own answers | 3 |
| own | `known` not seeded at a new opening | 6 |
| own | the line not standing aside for a refusal with Reload | 2 |
| own | the port never reports an answer | 4 of 51 port cases |
| M2-M11 | a row's whole record rendered (`JSON.stringify(row)`) | 1 of 22 card cases ("never shows a key, a value or a path"); the first form of that case survived, because the list reader carries no field beyond the list's, so it now also refuses the handle and braces |
| own | the card's unchecked-folders sentence dropped | 1 of 22 |
| own (point 6, F10) | the frame opens a port without scripts (`!p.scripted` dropped) | 2 of 16 frame cases; the view suite (174) and the port suite (51) stay green |
| F1 | an answer used without `memoryAnswerStands` | 7 of 174 view cases: the six moves (page, ref, context, each before and after the answer) and the anchor-pin case |
| F1 | the anchor pin taken from `latest.current` after the read's await | 1 (the anchor-pin case) |
| F1 | no new read when the answer no longer stands | 7, the same seven |
| F2 | the one-answer-one-frame rule removed | 2 (the movement re-list, the re-list whose build differs) |
| F3 | a pruned anchor read as unmeasured (`viewCheck`) | 2: the place case and the view's pruned case |
| F3 | `anchorAnswerOf` answering unmeasured for `unknown-commit` | 2: the place case and the view's pruned case |
| F3 | the view mapping every non-ok anchor answer to unmeasured (the pre-fix lines) | 1 (the view's pruned case) |
| F4 | the mapper's `\|\| status === 409` restored | 1 of 40 place cases |
| F4 | a default-view target given the could-not-be-checked sentence | 5: two place cases, three view cases |
| F4 | a folder target given the could-not-be-checked sentence | 1 of 40 place cases |
| F4 | `PortState` showing the folder sentence for `no-memory-here` (the pre-fix line) | 3 view cases |
| F7 | the builder writes one more node into a scripted page (a comment in the head) | 1, "Run scripts remounts the frame scripted"; the loosened form it replaces passed it |
| F8 | `answered = answer` (no `answer.id === readId`) | 6, among them F8 (a), Run answered, Stop, Run with the second read out |
| F8 | the read effect's `if (!live) return` dropped | 1, F8 (b), Run, Stop, Run with the first read still out |
| F8 | line 1's re-read guard (`latest.current.readId !== id`) dropped | 1, F8 (c), Clear while a re-read after a save is out |
| F11 | the bar's Clear always reloading after the post (the pre-fix line) | 6 (every F11 case) |
| F12 | only a `held` re-read moving line 1 (the pre-fix line) | 1 |
| N1 (M16) | `stateCarriesReload`'s arm for a port's `no-memory-here` taken out (only `REFUSAL_ACTION`) | 1 of 176 view cases, the branch view's: the changed line stood beside the sentence |
| N1 | that arm answering Reload for every target | 1 of 176, the default view's: the changed line stood aside though the sentence carries Clear |
| R2 | the browser harness answering the memory read `{}` (the pre-fix answer) | 2 of 23 in the mockup browser file, "second-load teardown" and "no parent messages", measured at `47bc5c14dd` |
| R3 | LIB.4's `runChart` reading the first frame, with the memory read held 3 s (a temporary route, removed) | 1 of 17 in the libraries browser file, the census after a failed chunk |

## Measured in the browser

`pwa/browser/docs-memory-port.browser.test.ts`, in the shared test browser (none installed), at the wave's head: **23 of 23
green**. This wave's three rows:

- "carried finding 2 of wave M2b": a real port owner whose hold refuses the next number while the first is still in
  flight; once the first lands, the page reads the landed value.
- "every opening runs to its end" (four cases): `MockupFrame` over the built page, with each opening the view gives a
  scripted page (`keep` over a seeded row, `keep` over no row, `read-only`, `none`); a fixture page calls
  `pageMemory.save` and `localStorage.setItem` and then writes "done" into its body, and each frame shows "done", its save
  answered as the opening says (ok, ok, `not-kept-here`, `no-memory-here`).
- "the port reports each answer": the real port opened by the real frame; a 503 is retried and reports nothing, then the
  stub's two answers arrive as `{prev: 0, revision: 1}` and `{prev: 1, revision: 2}`.

## Under load

The hand-off ran on a box at a load average of 11 to 31. Every red in it was a time bound, and each file was run again:
the census scans (control, markup) passed alone with a longer time limit; the server's whole-tree scanners (anchors,
growth check, the single-definition suites), 18 files, passed alone, 1 054 cases; the mockup load and linear-planning
files passed alone. `mockup-policy.test.ts` stays red on its time bounds (P4's 2 s, a 250 ms linear scan, 5 s case
limits) under that load, and the base does the same: run side by side at the same moment, the base `4a436664f4` failed 8
of 156 (P4 4 818 ms) and this wave's head 9 of 156 (P4 4 986 ms). This wave changes nothing the builder runs for a page
with no opening. `mockup-libraries-built.test.ts` builds the console in its setup within 170 s and timed out there under
load; the console's own build passed at the head.

## What the first checks caught

The checks on the first pushed tip (`4f7ab39836`) were red on two cases, both this wave's, fixed in one commit:

- **The Integrations card headings.** The Docs folders suite pins the Integrations page's level-3 headings in order; the
  new card made them six. The settings census was updated for the card and this second list was missed. It now ends
  with "Pages that remember".
- **The record guard.** The ring guard that keeps the wire's guard kit (`isRecord`, `isObject`, `isNum`, `isCount`,
  `isOneOf`) in `pwa/src/lib/wire.ts` alone found a copy of `isRecord` in `memoryPlace.ts` (M2b.1). The module now
  imports the wire's own, which has the same meaning (a plain object: not null, not an array), and drops its copy.
  Measured over every `pwa/src` file this wave changes: no other copy of any of the five. `memoryPlace.ts` keeps one
  local `isStr`, which is not in the kit and has no wire counterpart.

## Fix round 1 (review 5332)

Review 5332 found that the walls view tied a memory read to no page. The fixes, by the review's numbers:

- **F1, a read bound to its target.** The view outlives a ref change (the leaf keys it by blob, section and path), so an
  answer now carries the target it was read for, and the served ref its anchor pin was built from.
  `memoryPlace.ts#memoryAnswerStands` says whether it still answers for the page shown. An answer that does not stand is
  never used, and the view reads again the way Reload does: the static frame is held until that read answers, and no
  line 1, Clear or focus check stands for the old read. The read takes the page, context, loaders and calls once, before its
  first await, so the anchor pin is the pin of the page the target was read for.
- **F2, one answer seeds one frame element.** A re-list that drops the frame, or a re-list whose build differs, would have
  mounted a new scripted frame from the read taken at Run scripts. The view now remembers which answer seeded the last
  scripted element. A rebuilt frame over that same answer is not drawn: the memory is read again and the static frame is
  held until it answers. A re-list whose build is byte-identical keeps the element and reads nothing.
- **F3, a pruned anchor.** `memoryPlace.ts#anchorAnswerOf` reads the loader's `unknown-commit` answer as `pruned`, which
  is the earlier-branch row with Clear. A read that failed in any other way, or brought no answer, is the
  could-not-be-checked row with Reload.
- **F4, ruled.** `memoryPlace.ts#noMemoryHereWhy` takes a `no-memory-here` answer's sentence from the target's kind. A
  default-view target shows the default-branch-changed sentence with Clear, any other target the walls view builds shows
  the could-not-be-checked sentence with Reload, and only a folder target shows the folder sentence. The port's refusal and
  the read both go through it. A port refusal whose sentence carries Reload also makes the focus line stand aside, so a
  branch page never shows two Reloads. The read's mapper takes the gone folder only from the refusal word; a 409 with any
  other body is unchecked.
- **F5, ruled.** The card's words stand. Design §6.5 has one dated clause carrying each of them, when each shows, the
  binary sizes and the age form, and naming the bar as a second place for the refused-clear sentence. The words suite pins
  each against the design file, and `memoryWords.ts`'s header no longer says every sentence was the design's.
- **F6, ruled: the helper answers a removal it never saw ok at once.** This is what follows when another device set that
  key after this page's seed. It was measured on the real store decider (`verdictOfBatch`) with the console's own
  `changesOf`, `focusVerdictOf` and `knownAfterAnswer`, from a seed at revision 3 without the key, after another device
  set it (page revision 4). The focus check right after that set reads `moved`, so the changed line shows at the next
  focus. If the page then removes the key, it is told ok and nothing is posted. Its next save of that key carries seen
  revision 0, and the store refuses it `changed-elsewhere` (revision 4, prev 4). The bar then shows that refusal with
  Reload, the answer check sees prev 4 against a known 3 (elsewhere, so the changed line stands aside for the refusal's
  Reload), and a focus after that answer reads `same`. So the other device's value is never silently overwritten. Until
  the page's next save or the window's next focus, the page believes the key is gone.
- **F7.** The view case "Run scripts changes nothing else" is exact again. The one helper element, the
  `<script>…</script>` the builder writes, is taken out, and the scripted page must equal the static page byte for byte.
- **F8.** Three cases red without the two stale-answer guards and the read effect's `live` flag (rows above).
- **F9.** D-9487, the `seenAfter` comment and this note have one wording. From its start the map holds the seed's keys and
  the keys this visit's landed sets named, less any key this visit's own landed removal forgot. D-9487 was corrected in place.
- **F10.** The frame guard was measured again at this round's tree, and has its own row.
- **F11.** The bar's Clear reads the door's answer through `pageMemoryClearedOf`. A refused, rejected or unsent clear shows
  "That could not be cleared. Try again." under the page, and does not reload it as if cleared.
- **F12.** After a save, a re-read that answers no-row takes line 1 away.
- **F13.** `memoryWords.ts` takes the branch-view prefix from the shared `branchView('')`, as `memoryPlace.ts` does.

## Fix round 2 (the full run on `47bc5c14dd`)

The pull request's fast run skips the browser tests, so three browser files of this wave first ran in the full run, and
were red there. Each was made red again locally at `47bc5c14dd` before anything changed.

- **R1, the Integrations page.** The case pinned five cards. It now pins six, ending with "Pages that remember", and its
  title says six. The fixture answers the card's list with one page kept on a branch, the card's longest row name, and the
  case measures that card the way it measures the GitHub card: its row, Clear and Clear all, its lines wrapping inside it,
  nothing cut short or wider than its box, nothing past the viewport.
- **R2, the mockup viewer: (a), the harness.** The browser harness answers any route a fixture does not name with `{}`
  and status 200. The memory read reads that body as one it cannot read, which is the could-not-be-checked sentence with
  Reload, in a `.docs-mockup-away` line, under every scripted page. The view did right. The harness now answers the read
  and the focus check's revision read as the server does for a page that has never kept anything (no row and the whole
  room left; revision 0, epoch 0), and the two cases stand as written.
- **R3, the libraries file: neither (a) nor (b).** The case was green locally at the tip and red when the memory read was
  held 3 s ("timed out waiting for the chart in the viewer"). Its helper took the first `.docs-mockup-frame` right after
  Run scripts. Since M2b the scripted frame opens only once the memory read answers, so that first frame can be the static
  one, which the scripted frame then replaces; on CI the element went between the handle and its frame ("the viewer has no
  frame"). The helper now waits for the frame with `allow-scripts`. With the read held 3 s the file is green (17 of 17),
  and the hold was taken out again.
- **N1 (review 5350).** Two view cases hold `stateCarriesReload`'s arm for a port's `no-memory-here`: a branch view, whose
  sentence carries Reload, shows one sentence and one Reload and no changed line after a revision moved elsewhere; a default
  view, whose sentence carries Clear, still shows the changed line with its Reload. The reviewer's M16 and its opposite
  each red one (rows above). N2 to N7 stay carried on their own ticket.

## Deviation numbers

D-9487 is defined once, in the plan's "Deviations found" (carry 4). The wave's other issued numbers are unused; the
hand-off mail names them. D-9371 and D-9373, defined before this wave, are cited by the M2b.6 amendments.

## What a person sees

A page with scripts opens as before, still and safe. When you tap Run scripts, the console first looks up what that
page has kept, then starts it. What shows under the page depends on which kind of opening the page gets:

- **A page that remembers** (the page at the tip of its view, or a branch's page whose memory belongs to that branch). The
  page starts with what it kept last time, on any device. Under it: "Its scripts can send what this page shows and
  remembers to a host they name." Once it has kept something, a line above that says, for example, "This page remembers
  3 things (2 KB), kept by the console for every device.", with a Clear button. If a change could not be kept, a line
  says why (too large, the page or project is full, sent too fast, it looked like a password, and so on). If the console
  could not reach the server, it says the change is waiting and will be tried again. If you come back to the window and
  the page was changed in another tab or on another device, it says "This page changed in another tab or on another
  device." with Reload. Nothing changes inside the running page until you tap Reload.
- **An earlier version of a page.** The page starts with what the page remembers, but keeps nothing new: "This is an
  earlier version. It shows what the page remembers but keeps no changes."
- **A page that keeps nothing here.** The page starts empty, and one sentence says why: it loaded an outside host; it is
  not committed on this branch yet; it is an earlier version not on this view; it kept things on an earlier branch of the
  same name, or on a commit this box no longer has (with Clear); the project's default branch is not on origin, or
  changed since (with Clear); or the check could not be made (with Reload). If the console refuses a page's change
  because the place it was kept no longer matches, the same sentences say why: the default branch changed (with Clear)
  on the default view, the check could not be made (with Reload) on a branch.

**Clear** asks first: "Clear what this page remembers? It forgets 3 things on every device. This cannot be undone." with
Clear and Keep. When the console clears it, that page's memory is forgotten on every device and the page reloads empty.
When the console refuses the clear, or there is nothing it could name to clear, "That could not be cleared. Try again."
shows under the page, and the page is left as it was.

**Settings › Integrations › Pages that remember** lists each page that remembers something: the project (or the outside
folder's label), the branch when it is not the default, the page's place, how many things it keeps, their size and when
it last saved. Each row has Clear, and the card has Clear all, each asking first. Under the list it says how much of the
console's room is used. While sign-in is off it says that anything reaching the console can read and change what pages
remember, and pages in outside folders are listed only once you sign in. Tapping a row's name opens that page.
