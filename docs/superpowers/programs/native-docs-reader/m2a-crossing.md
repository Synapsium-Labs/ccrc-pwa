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
- `MEMORY_SEED_MAX_CHARS` is **1 597 864**: 1 000 keys times one entry's 26 characters, plus six characters for each of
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
   `shared/pageMemory.ts`, as every limit is: cases at the cap and one past it, in the wire and through the port.
4. **Correction 4 (one bad save never sinks a batch).** The console answers a save itself, key by key, before anything is
   batched: a key the shared key rule refuses, a value that is not JSON and a value nested past the depth limit are
   answered **`not-accepted`**, and a value past the value limit `value-too-large`, from the shared key rule and value check
   (no second rule). The helper in the frame keeps no key rule. No word was added to the vocabulary. This is **the
   coordinator's ruling of 2026-12-06** (delivery 52802). Three port cases, one per refusal, each prove the other saves of
   the same flush land in one batch.
5. **Interfaces.** The wire's signatures differ from M2a.1's block (the cut, the answer sort, `answersByN`'s mismatch, the
   parse's port count, and the added deciders). D-9462.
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

## Deviation numbers

Issued for this wave: D-9462, D-9463 and D-9464, each defined once in the plan's "Deviations found". None is unused.
