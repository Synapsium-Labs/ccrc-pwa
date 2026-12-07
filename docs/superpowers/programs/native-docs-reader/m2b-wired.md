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
   `unchecked`; a 409 `no-memory-here` reads `folder-gone`. Any other 2xx that is not 200, and any other status below 500
   but 401 and 409, reads `unchecked` with the server-error reason; an earlier version whose view check fails reads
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
   says (`352c841de7`; without the guard 1 of 15 frame cases is red).
7. **The helper's length.** It is charged to the cap, whole, as before. `MEMORY_HELPER_CHARS` grew from 4 016 to **4 437**
   characters (carries 1 and 2), under its ceiling of 5 000; no bound was raised.

Other departures:

- **Sizes are binary.** `memorySize` writes the design's own units (1 KB = 1 024 bytes), so 1 048 575 bytes read "1 MB",
  never "1024 KB". The plan said "as the console's formatter writes them", but `humanBytes` writes decimal "kB".
- **The dark card's singular.** "1 page in an outside folder is listed once you sign in." (the design gives the plural only).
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
- **The card's own words.** The design gives the card no words for a list being read, a failed read, its Retry or a refused
  clear. `memoryWords.ts` settles them ("Reading what pages remember…", "What pages remember could not be read.", "Retry",
  "That could not be cleared. Try again."), so the card types none. A failed read shows Retry, never the empty line.
- **The card's age.** A row's last save is written by the console's age formatter, so the design's "4 minutes ago" reads
  "4m ago" (no formatter in the console writes "4 minutes ago" or "yesterday").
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
   console set and another device removed stays in the map while its removal here is refused, so the map is bounded by
   the keys this console has seen, not by the page's keys. Defined as **D-9487** in the plan's "Deviations found", naming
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
  same name (with Clear); the project's default branch is not on origin, or changed since (with Clear); its outside
  folder is no longer in Settings; or the check could not be made (with Reload).

**Clear** asks first: "Clear what this page remembers? It forgets 3 things on every device. This cannot be undone." with
Clear and Keep. Clear forgets that page's memory on every device, and the page reloads empty.

**Settings › Integrations › Pages that remember** lists each page that remembers something: the project (or the outside
folder's label), the branch when it is not the default, the page's place, how many things it keeps, their size and when
it last saved. Each row has Clear, and the card has Clear all, each asking first. Under the list it says how much of the
console's room is used. While sign-in is off it says that anything reaching the console can read and change what pages
remember, and pages in outside folders are listed only once you sign in. Tapping a row's name opens that page.
