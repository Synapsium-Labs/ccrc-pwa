# Pages that remember, M2a: the crossing, test-mounted (task note for the ledger)

Run 5127, wave 109 of the native Docs reader programme (ticket `x5-n3-pages-m2a-crossing`). It builds the one way a
sandboxed page's saves reach the console: a single message port per mount, whose console end is held by a worker of the
console's own, with every message checked there. Plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`
(wave M2a, Tasks M2a.1 to M2a.5), design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3, §4,
§5.2 to §5.4, §6.3, §7 and §10. Base: `main` at `c0cce4da43`.

**Nothing is visible to a person.** Only tests mount the port: `MockupFrame` takes an optional `memory` opening, and the
reader's view (`MockupView.tsx`) passes none, so no shipped page gets a helper, a port or a write. M2b gives the view its
opening.

## What was built

| Task | Files | What |
|---|---|---|
| M2a.1 | `pwa/src/docs/mockup/memoryWire.ts` | Ring L1. Every decision the port makes, pure: the frame's message grammar, the console's per-key answer to a save, the sliding rate span, the drop count, coalescing, the cut of a pending set into parts at the body limit and the change cap, how an answer sorts, which save each row settles, the revisions seen after an answer, the retry delay, the batch id's spelling, and one tick's step. No clock, no random, no network (a case scans the source). |
| M2a.2 | `memoryPortWorker.ts`, `memoryPort.ts`, `pwa/src/lib/api.ts` | The worker stands on the far side of the page's port and applies the wire's verdicts: it drops what the grammar refuses (16 drops, a `messageerror` counted, close the port), answers `too-fast` and the console's own refusals on the port at once, tells the main thread each refusal word once, and forwards admitted saves. The owner (ring L4) makes the channel, starts the worker, sends the one `hello` on the frame's first `load` and ends everything on a second, coalesces, sends one batch per tick with one in flight, retries the same batch object, and settles each save from its part's answer. `api.ts` gains `readPageMemory` and `writePageMemory`, through `request` (so a 401 raises the one sign-in screen), never rejecting, the write with a time limit because a retry is safe. |
| M2a.3 | `memoryHelper.ts`, `load.ts`, `MockupFrame.tsx` | The helper text (one writer, its seed written only by `scriptJson`): `window.pageMemory` (`read`, `save`), the flush, the `hello` listener, and `localStorage` and `sessionStorage` faces over the visit. `buildMockupSrcdoc` writes it as the head's first element on a scripted build given an opening, charged in the build's base with its seed, whole. `MockupFrame` opens the port in a layout effect on mount and closes it on unmount. |
| M2a.4 | `pwa/browser/docs-memory-port.browser.test.ts` | The crossing in a real Chromium: the real modules bundled once for the file, the frame mounted live by React, the console's built shell policy over the host page. |
| M2a.5 | `policy.ts`, `shim.ts` (comments) | Each now says the walls frame has one port in a scripted opening that keeps memory, owned by the two port files. `PdfFrame.tsx` and `review/main.ts` were checked and not edited: neither has a channel. |

The carry `x6-n2-fu-programme-list-page-answer-race` is in too: both programme-list page-answer assertions in
`pwa/test/docs-programme-list-view.test.tsx` now wait for the newest answer.

## The helper's size

- `MEMORY_HELPER_CHARS` measured **4 016** characters (the `keep` and `read-only` texts with an empty seed at the largest
  numbers; the `none` text is shorter). **Ceiling: 5 000**, pinned by the case "the helper's ceiling". LIB-2 reads it.
- `MEMORY_SEED_MAX_CHARS` is **1 597 864**: 1 000 keys times one entry's 25 characters, plus six characters for each of
  the page limit's 262 144 bytes. The case "the frame term holds" builds the worst seed and stays within the two.

## Where the build departs from the plan

1. **Correction 1 (answers by the part sent).** An answer's rows are matched to the changes of the part that was sent, in
   that part's order, never by key and never against the whole coalesced set; rows of another length settle nothing and
   refuse the part `not-accepted`. The wire's cut answers the parts themselves so the owner keeps the part it sent beside
   its batch. D-9462.
2. **Correction 2 (a late refusal reverts).** In a `keep` opening the visit reads back its own writes, through
   `pageMemory.read` and the `localStorage` face alike, until the console refuses a save; then that key takes its last
   confirmed value (the seed's, or the last `saved`). A refusal of an earlier save does not revert a key whose later save
   still waits or is in flight.
3. **Correction 3 (the batch cap).** A part never holds more than `PAGE_MEMORY_MAX_CHANGES` changes, read from
   `shared/pageMemory.ts`: cases at the cap and one past it, in the wire and through the port.
4. **Correction 4 (one bad save never sinks a batch).** The console answers a save itself, key by key, before anything is
   batched: a key the shared key rule refuses, a value that is not JSON and a value nested past the depth limit are
   answered **`not-accepted`**, and a value past the value limit `value-too-large`, from the shared key rule and value check
   (no second rule). The helper in the frame keeps no key rule. No word was added to the vocabulary. This is **the
   coordinator's ruling of 2026-12-06** (delivery 52802). Three port cases, one per refusal, each prove the other saves of
   the same flush land in one batch.
5. **Interfaces.** The wire's signatures differ from M2a.1's block (the cut, the answer sort, `answersByN`'s mismatch, the
   parse's port count, and the added deciders). Every limit of the design is read from `shared/pageMemory.ts`; the wire
   defines bounds of its own, which no design limit names: `SAVE_NUMBER_LIMIT` (the parse's bound on a save's number) and
   the hold's three bounds, derived from the shared constants (D-9466, below). D-9462.
6. **No `now` on the main thread.** `MemoryPortDeps` is `{write, random, spawn}`; the worker reads its own clock for the
   rate span. D-9463.
7. **Every message carries `v: 1`**, both ways (`hello`, `ready`, `save`, `saved`, `refused`); a message with another
   version is a drop.
8. **The plan's new "parent.postMessage" pair lives in the new browser file**, not in `docs-mockup.browser.test.ts`: only
   the new file mounts a frame with a port, since the viewer passes no opening yet. `docs-mockup.browser.test.ts` is
   unchanged, and its "no parent messages" row stays green.
9. **A frame test grew.** `pwa/test/mockup-frame.test.tsx` (added to the claim) gained three cases for the `memory` prop:
   one open on mount with the element, the opening and the real dependencies, one close on unmount, none without the prop.
10. **The first load, measured: the plan's navigated-frame row is replaced by design T9's rows.** In the real browser, a
    page that reloads its own frame before its first `load` makes the frame fire ONE `load`, for the rebuilt copy, so the
    port owner sends the `hello` there and that copy's save lands, for the mounted page only. The owner cannot tell the
    two copies apart from outside the frame. I stopped on it and mailed the coordinator (delivery 52856); the
    coordinator's ruling of 2026-12-06 (delivery 52861): no source change. The plan's row "a frame that navigates before
    its first `load` receives no port, and its saves land nowhere" overstates what the design promises. Its authority is
    design §8's row T9, "another document receives the port", whose walls are the shell's policy (no outside document in
    the frame), the `hello` on the first load only with a second load closing the port, and the page key being the
    console's, so a port in any hands writes only the opening page's own memory. The nonce is a cheap check against a
    stray first message, not a wall: the page's own scripts can read it. The browser file's describe "another document
    receives the port (design T9)" replaces the plan's row with T9's rows, as measured in the full Chromium:

    | Row | What the browser did | Writes |
    |---|---|---|
    | `about:blank` before the first `load` | the frame stands on `about:blank`, one `load`, `onNavigated` never called | 0 |
    | a reload before the first `load` | one `load`, for the rebuilt copy; it got the `hello`, read the seed back, and its save landed for the mounted page only | 1 |
    | a self-built `blob:` document with a wrong nonce | the navigation is refused by the shell's policy (an error page); no `hello` reaches it | 0 |
    | a self-built `blob:` document carrying the page's own nonce | refused the same way | 0 |
    | an outside address on another origin | refused; the outside origin got no request, and no outside document holds the port | 0 |

    The second load closing the port and ending the worker is the unit row "hello once" (M2-M17, M2-M16). D-9464.

## The walls did not move

The sandbox attributes and the content policy are unchanged. Against the base, `git diff c0cce4da43 HEAD --
pwa/src/docs/mockup/policy.ts` changes comment lines only (the `MOCKUP_SANDBOX_SCRIPTED` doc comment), and no line of
`MockupFrame.tsx`'s diff names `sandbox` or a policy: `MOCKUP_CSP`, `MOCKUP_SANDBOX_SCRIPTED`, `MOCKUP_SANDBOX_STATIC` and
the frame's attributes are as on `main`. The page reaches the console only through the one port; the `parent.postMessage`
row proves a save sent that way lands nowhere.

## Growth

`pwa/src/lib/api.ts`: **+20 net code lines** by the growth check's own counter (`netGrowth`, comments and blanks
excluded; +29 and -1 raw), under its ceiling of 40.

## Mutation rows

Measured by editing the guard, running the named file, and restoring it.

Baselines: wire 73, port 27, helper 36, load 72, scans 201 cases, all green.

| Row | Mutation | Failing |
|---|---|---|
| M2-M1 | the rate span a fixed bucket | wire 2 of 73 |
| M2-M2 | the ports check removed | wire 1 of 73 |
| M2-M3 | `bad-query` sorted retry | wire 2 of 73, port 1 of 27 |
| M2-M4 | a second batch sent while one is in flight | port 2 of 27 |
| M2-M5 | a fresh id on retry | port 5 of 27 |
| M2-M7 | the scan's allowance widened to `src/docs/mockup/` | scans 1 of 201 |
| M2-M15 | the `ready` nonce not compared | wire 1 of 73 |
| M2-M16 | a second `load` leaves the port open | port 1 of 27 |
| M2-M17 | the `hello` sent on every `load` | port 1 of 27 |
| M2-M18 | the seed written by `JSON.stringify` | load 1 of 72, helper 2 of 36 |
| M2-M19 | no helper for a `none` opening | load 4 of 72 |
| M2-M23 | a `messageerror` not counted as a drop | port 1 of 27 |
| M2-M24 | one character a byte in `MEMORY_SEED_MAX_CHARS` | helper 1 of 36 |
| M2-M27 | removals placed after sets | wire 1 of 73 |
| M2-M35 | `MEMORY_HELPER_CHARS` from the `none` text only | helper 1 of 36 |
| M2-M36 | a `none` opening's `setItem` kept nowhere | helper 3 of 36 |
| M2-M37 | a 503 `folder-unmeasured` given `server-error` (mutated in `memoryWire.ts#sortAnswer`, where the reason is decided) | wire 1 of 73, port 1 of 27 |
| Correction 1 | rows matched by key | wire 1 of 73 |
| Correction 1 | the port settles against the part and the queued parts | port 1 of 27 |
| Correction 2 | a refusal no longer reverts the key | helper 3 of 36 |
| Correction 3 | a part may hold one change past the cap | wire 2 of 73, port 1 of 27 |
| Correction 4 | the key rule skipped | wire 2 of 73, port 2 of 27 |
| Correction 4 | a value that is not JSON passed into the batch | wire 1 of 73, port 1 of 27 |
| Correction 4 | a value too deep passed into the batch | wire 1 of 73, port 2 of 27 |
| M2-M6 | `setItem` throws while a flush is pending | browser 3 of 14 (keystroke writer, re-key, many keys) |
| M2-M14 | the parse admits a `page` field, the worker forwards it, the port's write names that page | browser 1 of 14 ("a save lands for the mounted page and only it") |

## Measured in the browser

The browser file builds one small bundle of `MockupFrame` per run (a production `vite build` with `configFile: false` and
the react singleton's lists, into the session's temp root), mounts it live under the console's built shell policy, and
stubs only the server, through the browser context's request interception (the harness's origins read no request body).
No build or service worker configuration changed: the new worker chunk is precached by the existing `**/*.js` pattern, as
the markdown worker is.

Full Chromium (the shared build on the box): the file **14 of 14**; `docs-mockup.browser.test.ts` **23 of 23**, unchanged.
Headless shell: **13 of 14, the flood row skipped** with its reason, because the frame is not isolated there (the 1 s busy
loop gave a 1 007 ms parent gap).

| Row | Measured (last run; the run before in brackets) |
|---|---|
| keystroke writer | 2 000 keystrokes: 8 writes of 8 changes (6), no throw, no `too-fast` |
| re-key | one write carrying 2 000 changes, 2 000 `saved`, no refusal |
| many keys | 6 000 changes over 6 writes (5 000 over 5), no refusal |
| posting on the port itself | 6 000 saves in one span: 2 000 answered `too-fast`; parent timer's longest gap 62 ms (52); headless shell 203 ms |
| `parent.postMessage` | the port's save landed in 415 ms (403); the negative waited 1 500 ms, nothing landed |
| isolation probe | a 1 s busy loop in the frame: longest parent gap 42 ms (32) |
| flood, 10 posts of a 200 MiB string | longest gap 74 ms (70; 42 earlier), under the 250 ms bound |
| flood, 4 posts of a 5-million-object array | longest gap 96 ms (76; 62 earlier) |
| a save answered once | 503 three times then 200: one resolution, `{ok: true}`, the same batch id four times |

Unit and jsdom files at the tip: wire 73, port 27, helper 36, load 72, frame 14, scans 201, storage keys 26, policy 155,
view 92, all green. Under load, `mockup-policy.test.ts` failed 2 of 155 once while the browser file ran beside it, and was
155 of 155 alone (its change here is a comment).

## Fix round 1 (review run 5141, the coordinator's rulings of 2026-12-06)

The review found the walls sound and asked for two things before landing, both done here, and a list of smaller ones.

### The console's hold, bounded (F1, D-9466)

What the port owner holds outside the one batch in flight, the pending set and the queued parts together, was unbounded: a
page posting on the port itself could send up to the rate limit of saves each window, each with a fresh key and a large
value, and while a batch kept retrying the hold grew. It is now bounded by three running tallies, each defined once in
`memoryWire.ts` and derived from `shared/pageMemory.ts` (the wire's no-literal case lets a derived expression stand, so
the shared file did not change):

| Tally | Counts | Bound | Derivation |
|---|---|---|---|
| entries | one per held key; a key saved again or removed adds none | `MEMORY_HOLD_MAX_CHANGES = 2 * PAGE_MEMORY_MAX_CHANGES` (4 000) | a page inside the helper sends one message per changed key per flush, at most `PAGE_MEMORY_MAX_CHANGES` a flush; the hold is two flushes |
| content bytes | each held entry's key and, for a set, its value's JSON text, in UTF-8 | `MEMORY_HOLD_MAX_BYTES = 4 * PAGE_MEMORY_MAX_PAGE_BYTES` (1 MiB) | one flush is at most the removals of what the page holds plus what it sets, each at most one page limit; two flushes |
| save-number bytes | each held save number as the bytes of its decimal text | `MEMORY_HOLD_MAX_NUMBER_BYTES`, the same figure as content, kept apart | so two whole flushes of content still fit to the byte |

Why the third tally: my first build counted entries and content only, and a save onto a held key was taken whenever the
bytes fit. A page posting on the port itself could then save ONE held key again at the admitted rate while the write
stalled: one entry, flat content, every save taken, and each save adding its number to the key's list, which the merge
copied whole on every save, so the console's memory and its thread cost grew without limit. I stopped and mailed the
coordinator; counting the numbers against the entries bound was refused, because a page inside its limits that changes
1 000 keys a flush, with a write slow for a few ticks, would meet `too-fast`. The ruling is the third tally above.

The verdict is one pure decider, `memoryWire.ts#holdVerdict`, over the three tallies: a save onto a held key is taken when
its content and its number fit, a save onto a new key when its entry, content and number fit; a refused save changes no
tally and is answered `too-fast` by its own number; the saves already held still land; a part that goes into flight takes
its entries, content and numbers out of the hold (`holdAfterSend`). The bar hears `too-fast` once a mount, as it hears the
worker's own. The port owner decides nothing.

**What one save costs.** The ruling made it a requirement that taking one save costs the console's thread no more as the
numbers held grow. The shape: the port owner keeps ONE mutable map and sets one entry a save (`coalesceEntry` answers the
entry), an entry's numbers are a list that shares its tail (`SaveNumbers`, newest first, so a save adds one cell and copies
nothing), and each entry carries its own running counts, so the tallies run and nothing walks the hold per save. The settle
is ONE message to the worker carrying a part's answers (`AnswerRow`s), and the worker tells each number on its own thread.
Measured at the bound, in the full Chromium (the parent's 20 ms timer, longest gap):

| Row | During the stall | During the settle | Also measured |
|---|---|---|---|
| large values, fresh keys, write stalled | 21 ms (171 samples) | 31 ms | 1 600 posted, 34 taken, 1 566 refused `too-fast`; 1 020 161 of 1 048 576 content bytes held at the first refusal |
| 4 000 held entries, then replaces on held keys | 20 ms (165 samples) | 22 ms | 18 000 replaces all taken; a fresh key past the entries bound refused; 22 001 numbers told in 966 ms |
| one held key saved again | 26 ms (1 158 samples) | 20 ms | 104 857 taken, 9 143 refused `too-fast` by number; 1 048 570 of 1 048 576 number bytes held; 104 858 numbers told in 857 ms, each once |
| the same, with the pending map copied per save (the old merge put back) | **494 ms** | | the copy matters at the bound, so it is gone |
| the same, with one worker message per number at the settle | | **374 ms** (one key), 91 ms (entries) | so the settle is one message |

The numbers bound stays at the content figure: the settle holds the gap at it, so the ruling's fallback (one page byte
limit) was not taken. No page inside the helper and its limits, with the server answering, met any of the three bounds:
the many-key port case (1 000 keys changed on each of 20 flushes, the write unanswered throughout) meets no `too-fast`, and
all 20 001 saves are told when it answers.

### The sent order (F2)

The cut sends every removal ahead of every set, so a flush that sets `a` then removes `b` goes out as `b, a`. A port case
answers the removal refused and the set saved and asserts each save's own verdict; a wire case runs the same part through
`answersByEntry` with its numbers descending. The reviewer's mutant (the part sorted by save number before matching) is red
in both.

### The smaller items

- `saveVerdict`'s second size check, before the parse, is **deleted**: it was stricter than the server for a value padded
  with white space, and what is parsed is already bounded by `parseFrameMessage`'s cap on a message's string fields. A case
  admits a padded value whose canonical text fits; the check put back reds it.
- The guard that answers no part for an empty set stays, with a case (removing it answers one empty part).
- The value-too-large port case now asserts the other saves of the flush land.
- A helper case: a save through the storage face refused late reads back, through `getItem`, the last confirmed value.
- The two decisions the port owner made itself are the wire's now: the bar's word after an answer (`barAfter`) and whether
  anything is unsaved on leave (`unsavedOnLeave`), each with a case.
- The batch id's length is pinned: a stand-in random that fills exactly what it is asked for, and the id sent matches the
  shared pattern and the hex of those 16 bytes.
- The two self-built `blob:` rows assert the document received the `hello` 0 times (measured 0 in both); the first row's
  title and comment say the shell's policy refuses that document before any nonce is compared.
- The docs scan of who may post or listen gains five arms, each allowed only in the two port files by exact path: an
  `onmessageerror` member, a `messageerror` listener, `BroadcastChannel`, `MessagePort`, and `new Worker` or `new
  SharedWorker`. No existing file hits them (`docs/pdf/pdfBoot.ts`'s `new Worker` is inside its frame-side script text, a
  string, which the syntax-tree arm does not read as code).

### Mutation rows of fix round 1

Measured by editing the guard, running the named file, and restoring it. Baselines at the end of the round: wire 95, port
34, helper 37, scans 203, browser 17.

| Mutation | Failing |
|---|---|
| the entries bound removed | wire 2, port 1, browser 1 (the fresh key past the bound taken) |
| the entries bound off by one | wire 1, port 1 (measured on the two-tally build) |
| the content bound removed for a new key | wire 3, port 1, browser 1 (48 010 093 bytes held) |
| the content bound off by one | wire 3 (port 0: the exact-byte case is the wire's; measured on the two-tally build) |
| the numbers bound removed | wire 2, port 1, browser 1 (no refusal where 12 143 were expected) |
| the numbers bound off by one | wire 1, port 1 (the browser row's 10-digit numbers never land exactly on the bound) |
| the numbers counted against the entries bound (the refused first way) | wire 7, port 2, the many-key case among them |
| the per-save copy of a key's number list put back | wire 1 (the sharing case), port 1, browser 1 (7 852 refused where 12 143 were expected) |
| the per-save copy of the pending map put back | browser 1 (stall gap 494 ms) |
| one worker message per number at the settle | browser 1 (settle gap 374 ms) |
| the part sorted by save number before matching (F2) | wire 1, port 1 |
| the batch id drawn from 15 bytes, and from 17 | port 1 each |
| the pre-parse size check put back | wire 1 |
| the empty-set guard removed | wire 1 |
| `barAfter` always `saved` | wire 1, port 1 |
| `unsavedOnLeave` ignoring the pending set | wire 1, port 1 |
| the revert line removed (the storage-face case) | helper 4 of 37 |
| each new scan arm turned off (`onmessageerror`, the `messageerror` listener, `BroadcastChannel`, `MessagePort`, `Worker`, `SharedWorker`) | scans 2, 2, 1, 1, 2, 2 of the clause's 45 |

## Deviation numbers

Issued for this wave: D-9462, D-9463 and D-9464, each defined once in the plan's "Deviations found", and D-9466 for its
first review round, defined there too. None is unused.
