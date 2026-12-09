# Native Docs reader: the session document drawer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plain activation of a Docs link inside a session opens the Docs reader in a drawer over the session. The
drawer opens at about two thirds of the height (expanded on a short window) and resizes by Expand, Collapse and its
handle. It closes with Close, Escape, a drag down, a tap on the scrim or Back, and gives focus back to the link. It moves nothing in the
session behind it. Opening adds one history entry; nothing inside the drawer adds another.

**Architecture:** One reader, two hosts. Every place the Docs screen and its reader read the address or write history
goes behind one port at the browser's edge, `DocsHost` (`pwa/src/docs/docsHost.ts`): a browser adapter that forwards to
today's functions (wave 1), and a drawer adapter whose addresses live in memory (wave 2). Wave 2 also adds a `surface`
prop on the Docs screen, an opt-in Sheet arm `stops`, the drawer, its one history entry (heard through `onPop`, read by
a pure decider) and the opener context the link hooks consult after the Docs host. The waves are in the table below.

**Tech Stack:** TypeScript and React (pwa, ui), vaul 1.1.2 through `@ccrc/ui`'s Sheet, vitest (jsdom), the pwa browser
suite (real Chrome over the production build).

**Spec:** `docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`. §1.2 (A1 to A9, with A2 and A6 as amended
in fix round 1) binds every wave. §4 binds build wave 1; §3, §5 to §8 build wave 2; §3.1's L4 to L6b build wave 3. §10
lists every decision. An operator's answer against a default amends the brief of the wave it touches.

## Build waves

| Wave | Outcome | Lands green alone because |
|---|---|---|
| 1 | Characterization tests, then `DocsHost` and its browser adapter, every Docs call site moved behind it | Nothing visible changes; the characterization tests are green before and after the move |
| 2 | The Sheet arm, the drawer adapter and entry, the drawer, the opener context; document references and written root-relative links open the drawer | The drawer is reachable from a real link, so its browser proof runs on the built app |
| 3 | Absolute links to this origin's Docs, the session menu's item, the session-docs command, Previous (if kept) | Each is one more entry into the drawer wave 2 proved |

Each wave is one worker run, one context, one pull request, started after the previous one merged.

## Global Constraints

- **File text goes through the Edit and Write tools only**, for the worker and every implementer: no heredoc, no
  redirect, no script or shell copy that writes or moves source.
- **A1 to A9 of the spec hold in every wave.** Inside the drawer nothing calls `navigate`, `replaceFragment`,
  `history.*`, `startPlaces`, `setPlaceHost`, `setReaderPlaceHost` or `setReaderModeHandle`.
- **The drawer's one history entry** is written only by `pwa/src/lib/router.ts#pushHereWith` (wave 2) and stepped off
  only by the session screen, as spec §6.4 says. It is heard only through `onPop`; no new `popstate` listener anywhere.
- **One implementation for one wave.** `DocsHost` lands in wave 1 with the browser adapter only. It is a port at an edge
  (every member is the browser's Location or History), and its second adapter lands in wave 2 (spec §4.3). Say so in
  wave 1's PR body.
- **Ring rules.** `docsDrawerHistory.ts`, `drawerEntry.ts` and `sameOriginDocs.ts` are L1: pure, no React, no DOM, no
  `location`, no `history`. `docsHost.ts` is L4 (a type and a React context, as `explicitPlace.ts` is) and imports no
  adapter. The adapters are L4. Nothing in `shared/` changes.
- **Every word the drawer shows** goes through `pwa/src/docs/docsDrawerWords.ts`.
- **Tests run through the fleet test wrapper**, from `pwa/`, one file at a time, in the foreground:
  `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/<file>`. A browser file adds `--heavy` and
  `--config vitest.browser.config.ts` and drives the cached Chromium the session's environment names; nothing is
  installed. The typecheck is `ccrc test --local -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json`.
- **The whole browser suite runs locally before every hand-off**, in shards (`--shard=i/n`, a count the box can carry),
  one heavy run at a time, two workers: a pull request's fast run skips the browser tests. A red case is re-run alone
  before it is called a load flake, and both runs go in the task note.
- **Held files** (the table below) are edited only after the coordinator has asked the holder.
- **Task notes** go in a new file, `docs/superpowers/programs/native-docs-reader/<task>.md`, never in the ledger.
- **Public repository.** Fixtures use `project-a`, `lane-a` and `session-a`; no host, path or account name.

## Review Focus

1. **Wave 1 moves behaviour.** The browser adapter must forward exactly. The characterization tests compare the complete
   history state (length, each entry's state with visit ids normalised, each address) across every case, before and
   after the move.
2. **History.** One entry per opening and none inside the drawer; after any close the position (the entry's `docsIdx`)
   and address are as before the open, the forward entry keeps the dead token, Forward is stepped off, and the decider
   reads the tokens alone, and whether the pop is the push's own (spec §6.4; that input since build wave 3). `history.length` is never asserted after a close: an entry stepped off stays.
3. **The close.** One latched close: the open token is a ref written before the push, so the push's own pop finds the
   drawer open, and two closes in one tick step back once.
4. **The order of the two contexts.** A Docs host above a link or command wins over the drawer opener (spec §3.2); each
   order has a mutant that goes red in the wave that adds the arm.
5. **Other Sheets** (A9): every existing Sheet test runs unchanged in wave 2.
6. **The session behind** (A6), **Escape** (§6.1) and **sign-in lost** (§7.4), as Task 2.7 measures them.
7. **Absolute links (wave 3).** Recognition is for this origin's Docs pages only.

## Files another programme holds

A snapshot of the live claims, read on 2026-11-30 after the design's last review. It drifts: the coordinator re-measures it
before each wave and asks the holders first. Re-measured for wave 2 on 2026-12-01: the rebrand's second phase held
`pwa/src/lib/router.ts`, `pwa/src/docs/DocsReading.tsx`, `pwa/browser/chat-links.browser.test.ts`, `shell.css` and
`ui/src/index.ts` (it renames the design system's import name and keeps the old one working), and a later overview-card
wave held `pwa/src/screens/SessionScreen.tsx`; `pwa/src/command/useShortcuts.ts` was free.

| File | Holder at the snapshot | Wave that needs it | What to do |
|---|---|---|---|
| `pwa/src/screens/SessionScreen.tsx`, `pwa/src/command/useShortcuts.ts` | the overview card's wave B | 2 edits both, from Task 2.6 | Tasks 2.0 to 2.5 touch no held file and may start; the coordinator asks the holder before Task 2.6 |
| `pwa/src/command/CommandLayer.tsx`, `pwa/src/inspector/OverviewDoorsSection.tsx`, `pwa/src/session/SessionHeader.tsx` | the overview card's wave B | none edits them | nothing |
| `pwa/test/command-layer.test.tsx`, `pwa/test/docs-layout-row.test.tsx` | the overview card's wave B | run unchanged (1: `docs-layout-row`; 2, 3: `command-layer`) | ask if one must change |
| `pwa/src/fleet/settingsText.ts` | the rebrand | none (`inAppClick` is not edited) | nothing |
| `pwa/src/command/commands.ts` | the rebrand | none (the layout choice keeps one argument) | nothing |
| `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css` | the focus-carry fix (wave 75) | none | nothing |
| `pwa/test/docs-desk-head.test.tsx`, `pwa/browser/docs-compact-head.browser.test.ts` | the focus-carry fix | every wave runs them unchanged | ask if one must change |
| `pwa/test/docs-own-tab.test.tsx`, `pwa/browser/docs-own-tab.browser.test.ts`, `pwa/test/docs-tab-rule.test.ts` | the rebrand | every wave runs them unchanged | ask if one must change |
| `pwa/test/fleet-characterization.test.tsx`, `pwa/test/instrument-shell.test.tsx` | the rebrand | every wave runs them unchanged | ask if one must change |
| `pwa/src/lib/routes.ts` | the Flows wave | none: absolute recognition goes in a new file | nothing |
| `pwa/src/styles/shell.css`, `ui/src/index.ts` | the rebrand | 2 only if the Sheet arm needs a new exported type | ask first |

---

## Build wave 1: characterize, then the host seam

**Files to claim:** `pwa/src/docs/docsHost.ts` (new), `pwa/src/docs/browserDocsHost.ts` (new),
`pwa/src/screens/DocsScreen.tsx`, `pwa/src/docs/ReaderFrame.tsx`, `pwa/src/docs/DocLink.tsx`,
`pwa/src/docs/DocsTreeView.tsx`, `pwa/src/docs/DocsIndexView.tsx`, `pwa/src/docs/DocImage.tsx`,
`pwa/src/docs/readerHistory.ts`, `pwa/src/docs/reader/layoutPref.ts`, `pwa/src/docs/MockupView.tsx`,
`pwa/src/lib/useTabLink.ts`, `pwa/test/docs-host-characterization.test.tsx` (new), `pwa/test/docs-host-boundary.test.ts`
(new), `pwa/test/browser-docs-host.test.ts` (new), `pwa/browser/docs-host-characterization.browser.test.ts` (new), and
the task note `docs/superpowers/programs/native-docs-reader/x6-n2-host-seam.md` (new). None is held at the snapshot.

**Browser files:** adds `pwa/browser/docs-host-characterization.browser.test.ts`; changes none.

### Task 1.1: Characterize today's address reads and history writes (jsdom)

**Files:**
- Create: `pwa/test/docs-host-characterization.test.tsx`

**Interfaces:** None produced. Consumes `DocsScreen` with fixture loaders and a fake reader mount, as
`pwa/test/docs-own-tab.test.tsx` and `pwa/test/reader-frame.test.tsx` already do. Read both for the fixture shape; do not
edit them. Fix visit ids with a module mock of `reader/places` (`vi.mock` over the actual module, as existing tests
mock modules) whose `startPlaces` passes a `newVisitId` drawn from a per-case counter (`visit-1`, `visit-2`, ...), reset
before every case. Not one fixed id: a visit writes its id into the tab's record and a pop compares the entry's visit with
it, so a case with two visits sharing one id could pin a state a real browser never produces.

- [ ] **Step 1: Write one case per row of spec §4.1**, each asserting the observable effect on `location` and `history`
  (spy on `history.pushState`, `history.replaceState`, `history.back`, and record `history.state` after each act):
  - the incoming `#fragment`, honoured once;
  - each redirect kind (canonical, ref, slash, owner), replaced with the hash carried and its `from` guard;
  - a `DocLink` in-app plain click (one push, explicit place), a modified click (nothing), and a fragment click (no
    entry, explicit place, `href` as drawn today);
  - `ReaderFrame`'s `onLink` `in-app` and `hash`;
  - a version move (`openVersion`);
  - the day filter written to the entry's state and read back after a pop;
  - a layout choice recording the address;
  - the mockup's return (`FROM_KEY`, then `back()` or a push);
  - the tree, index and image buttons, and the head's Up action;
  - the reader-mode handle set and cleared with the screen;
  - `usePrint`'s window listeners added and removed.
- [ ] **Step 2: Run it on `main`'s code.**
  Run: `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/docs-host-characterization.test.tsx`
  Expected: PASS. These are characterization tests: they pin today and must be green before any move. A red case is a
  wrong expectation, never a bug to fix in this wave; correct the expectation and say so in the task note.
- [ ] **Step 3: Commit** (`test(docs): characterize the reader's address reads and history writes`).

### Task 1.2: Characterize the complete history state in real Chrome

**Files:**
- Create: `pwa/browser/docs-host-characterization.browser.test.ts`

**Interfaces:** Consumes `browser/app.ts`'s `openApp`, `serveDist`, `sharedDist` and the reader fixtures that
`pwa/browser/reader-places.browser.test.ts` uses (read it; do not edit it).

- [ ] **Step 1: Write the recorder.** It records `history.length`, `history.state` with every visit id normalised to
  `"<visit>"` and the reader library's position token (`docsPlace.from`) normalised to `"<token>"`, and
  `location.pathname + location.search + location.hash`, never the origin. Why: a visit id is random per visit
  (`places.ts`, `randomVisitId`); the position token is made by the library from an anchor's float offset and the scroll
  position, which differ across machines, fonts and widths (a jump's token can be absent only if no block is in the
  reading band at the top of the viewport, under the bar: a necessary condition, not a sufficient one), while the committed
  literal must pass in the merge queue on another machine at both widths; and `serveDist`
  listens on port 0, so the origin's port changes every run. Normalising, rather than `toMatchObject`, keeps every other key
  in the assertion.
- [ ] **Step 2: Write the sequence test.** At 390 and 1280 px, on a Docs page with a document that has headings and a
  figure, record after each of these acts:
  - load with a fragment, then the reader ready;
  - a pushed jump, then Back, then Forward;
  - a figure opened, closed by the frame; another opened, closed by Back;
  - a link to another document, then Back;
  - a redirect (a non-canonical address);
  - a layout choice.

  Assert the whole recorded list against a literal written from the first run on `main`, and say in a comment which
  run.
- [ ] **Step 3: Run it on `main`'s code, twice.**
  Run: `ccrc test --local --heavy -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/docs-host-characterization.browser.test.ts`
  Expected: PASS both times.
- [ ] **Step 4: Commit.**

### Task 1.3: The source guard (red first)

**Files:**
- Create: `pwa/test/docs-host-boundary.test.ts`

**Interfaces:** None.

- [ ] **Step 1: Write the guard.** It reads every `.ts` and `.tsx` file under `pwa/src/docs/` and
  `pwa/src/screens/DocsScreen.tsx` as text and removes comments and string literals. It then fails on a **bare** use of
  any pattern below: not preceded by `.` or an identifier character, except that a `window.` or `globalThis.` prefix
  counts as bare, and not a declaration (`function name(`, an interface or object member's name, an import or export
  specifier). The patterns are `navigate(`, `replaceFragment(`,
  `startPlaces(`, `onPop(`, `docNow(`, `setPlaceHost(`, `setReaderPlaceHost(`, `setReaderModeHandle(`,
  `history.pushState`, `history.replaceState`, `history.back`, `history.go`, `history.forward`, `history.state`,
  `location.pathname`, `location.search` and `location.hash`. The port's own members (`host.follow`, `host.openVisit`
  and the rest) are member calls and never match. `scrollIntoView` is not a pattern: it stays where it is, because the
  drawer drops `reveal` (spec §4.3).

  Allowances, per pattern and per exact path, each with its reason written in the test:

  | Path | Patterns allowed | Reason |
  |---|---|---|
  | `pwa/src/docs/browserDocsHost.ts` | all | the browser adapter |
  | `pwa/src/docs/reader/places.ts` | the `history.*` and `location.*` patterns, `replaceFragment`, `setPlaceHost`, `docNow` | the browser adapter's visit (not edited in wave 1) |
  | `pwa/src/docs/reader/layoutPref.ts` | `location.pathname`, `location.search` | the slot's empty default, today's inline read |
  | `pwa/src/screens/DocsScreen.tsx` | `setReaderModeHandle` | the outside door, set only on the page (wave 2 gates it on `surface`) |

- [ ] **Step 2: Run it.** Expected: FAIL. Re-derive the list below from the guard's own output on `main` at
  `fd0d3866de` (or the base the wave starts from) and paste that output into the task note; read from the code, it is:
  - `DocImage.tsx`: the two image buttons' `navigate`.
  - `DocLink.tsx`: the in-app arm's `navigate`; the fragment arm's `location.pathname` and `location.search` read.
  - `DocsIndexView.tsx`: the home row's `navigate`.
  - `DocsTreeView.tsx`: `DocsPageLink`'s and `RowButton`'s `navigate`.
  - `MockupView.tsx`: the pending mark's `location` read, its `history.replaceState` and `history.state` read; the
    return's `history.state` read, `history.back` and `navigate`; the full-page `navigate`.
  - `ReaderFrame.tsx`: the visit's `startPlaces` and its two `docNow`; `onLink`'s `navigate`, `replaceFragment` and its
    `location` reads (the hash arm and the re-open).
  - `readerHistory.ts`: `hereUrl`'s `location` read; `entryOnly`'s `history.replaceState` and `history.state` read;
    `useReaderOnly`'s `onPop`; `openVersion`'s `navigate`.
  - `DocsScreen.tsx`: the mount effect's `location.hash` reads; the redirect effect's `location` check, its
    `location.hash` carry and its `navigate`.
- [ ] **Step 3: Commit** the guard with the failing run noted (the next task makes it green; do not push between them).

### Task 1.4: `DocsHost` and the browser adapter; move every call site

**Files:**
- Create: `pwa/src/docs/docsHost.ts`, `pwa/src/docs/browserDocsHost.ts`, `pwa/test/browser-docs-host.test.ts`
- Modify: `pwa/src/screens/DocsScreen.tsx`, `pwa/src/docs/ReaderFrame.tsx`, `pwa/src/docs/DocLink.tsx`,
  `pwa/src/docs/DocsTreeView.tsx`, `pwa/src/docs/DocsIndexView.tsx`, `pwa/src/docs/DocImage.tsx`,
  `pwa/src/docs/readerHistory.ts`, `pwa/src/docs/reader/layoutPref.ts`, `pwa/src/docs/MockupView.tsx`,
  `pwa/src/lib/useTabLink.ts`

**Interfaces:** Produces, in `pwa/src/docs/docsHost.ts`:

```ts
export interface DocsHost {
  here(): string;                                   // path + search, no fragment
  incomingFragment(): string | null;                // as it would follow '#', or null
  follow(href: string, o?: { readonly replace?: boolean; readonly from?: string }): void;
  back(): void;
  writeFragment(id: string): void;
  entryState(): Readonly<Record<string, unknown>>;
  setEntryState(patch: Readonly<Record<string, unknown>>): void;
  onMove(listener: () => void): () => void;
  openVisit(o: Parameters<typeof startPlaces>[0]): Places;   // derived: `places.ts` is not edited
}
export const DocsHostContext: React.Context<DocsHost | null>;   // default null
```

The two names `docsHost.ts` takes from `reader/places.ts`, `Places` and `startPlaces`, are a type-only import
(`import type`): `verbatimModuleSyntax` is on, so a plain import would be kept at run time.

In `pwa/src/docs/browserDocsHost.ts` it produces `BROWSER_DOCS_HOST: DocsHost` and `useDocsHost(): DocsHost` (the
context's value, or `BROWSER_DOCS_HOST` when none). In `pwa/src/docs/reader/layoutPref.ts` it produces
`setReaderLayoutAddress(read: (() => string) | null): void` and its getter `readerLayoutAddress(): (() => string) | null`, a
module slot of the same shape as `readerLayoutHandle.ts`'s (the getter is what the screen's clear-if-own rule reads).
`chooseReaderLayout(layout)` keeps its one argument and records the slot's answer, or, when
the slot is empty, today's inline `window.location` read: `layoutPref.ts` imports no adapter, so no ring rule bends.
`DocsHead.tsx` and `commands.ts`, its callers, are not edited.

- [ ] **Step 1: Write `browser-docs-host.test.ts` first.** Each member of `BROWSER_DOCS_HOST` forwards to today's
  function with today's arguments:
  - `follow` to `navigate`, with `replace` and `from`;
  - `back` to `history.back`;
  - `writeFragment` to `replaceFragment`;
  - `entryState` and `setEntryState` to `history.state` and `history.replaceState`, keeping the other keys;
  - `onMove` to `onPop`;
  - `openVisit` to `startPlaces`.

  It also checks that `setReaderLayoutAddress` overrides the recorded address and that clearing it restores
  `location`'s. Run it. Expected: FAIL, module not found.
- [ ] **Step 2: Write the two modules and the slot.** Run the test. Expected: PASS.
- [ ] **Step 3: Move each call site** of Task 1.3's list to `useDocsHost()`, or to the host the caller already holds:
  `ReaderFrame`'s effect reads it from its live ref, and `startReaderHistory` takes it as an optional input (`host?`,
  default `BROWSER_DOCS_HOST`), so the typed call sites in test files outside this wave's claim that build the input
  without a host need no edit. Then:
  - `DocsScreen` provides the resolved host with `DocsHostContext` around everything it renders.
  - `DocsScreen` sets `setReaderLayoutAddress(() => host.here())` while it is mounted, and clears it only if it is still its
    own (`readerLayoutAddress()` is still that function).
  - `useFollowLink` returns `host.follow` when a `DocsHostContext` is above it, else `navigate`.
- [ ] **Step 4: Run the guard.**
  Run: `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/docs-host-boundary.test.ts`
  Expected: PASS. Then five mutants, each alone and restored, each expected to FAIL naming its file:
  - `navigate(t.href)` back in `DocLink.tsx`, and separately its fragment report as `window.location.pathname`;
  - `history.state` read back in `MockupView.tsx`;
  - `docNow()` back in `ReaderFrame.tsx`;
  - `onPop(sync)` back in `readerHistory.ts`.
- [ ] **Step 5: Run the characterization files** (Tasks 1.1 and 1.2), unchanged. Expected: PASS, the browser one twice.
- [ ] **Step 6: Run the existing Docs files**, one at a time, then the typecheck. Expected: PASS and exit 0. The files:
  `docs-screen`, `docs-own-tab`, `docs-links`, `reader-frame`, `reader-places`, `reader-mode-places`, `reader-mode`,
  `reader-history`, `reader-history-adapter`, `reader-layouts`, `docs-layout-row`, `docs-print`, `docs-tab-links`,
  `docs-tab-rule`, `docs-folders-tab`, `docs-desk-head`, `docs-compact-head`, `docs-one-bar`, `router-location`.
- [ ] **Step 7: Commit** (`refactor(docs): the reader reads and moves through one host`).

### Task 1.5: Whole suites and the hand-off

- [ ] **Step 1:** The pwa jsdom suite, then the whole browser suite in shards. Expected: PASS (a load flake re-run
  alone, both runs noted).
- [ ] **Step 2:** Write the task note: the guard's red list, each characterization case, the five mutants, the suite
  runs, and the one-implementation statement. Commit, push once, open the PR as a draft, wait for its fast run, send
  wave-done.

---

## Build wave 2: the drawer, its host, its entry and the link seam

**Files to claim:**
- New source: `pwa/src/docs/docsDrawerHistory.ts`, `pwa/src/docs/drawerDocsHost.ts`, `pwa/src/docs/DocsDrawer.tsx`,
  `pwa/src/docs/docsDrawerWords.ts`, `pwa/src/docs/docsDrawer.css`, `pwa/src/session/docsDrawerOpener.ts`,
  `pwa/src/session/drawerEntry.ts`, `pwa/src/lib/plainClick.ts`.
- Changed source: `ui/src/primitives/sheet.tsx`, `pwa/src/lib/router.ts`, `pwa/src/lib/useTabLink.ts`,
  `pwa/src/docs/DocLink.tsx`, `pwa/src/screens/DocsScreen.tsx`, `pwa/src/docs/DocsReading.tsx`, and the two held files
  `pwa/src/screens/SessionScreen.tsx` and `pwa/src/command/useShortcuts.ts`.
- New tests: `pwa/test/docs-drawer-history.test.ts`, `pwa/test/drawer-docs-host.test.ts`, `pwa/test/drawer-entry.test.ts`,
  `pwa/test/router-push-here.test.ts`, `pwa/test/sheet-stops.test.tsx`, `pwa/test/docs-drawer.test.tsx`,
  `pwa/test/docs-drawer-seam.test.tsx`, `pwa/test/docs-host-sites.test.tsx`, `pwa/browser/docs-drawer.browser.test.ts`.
- Changed tests: `pwa/test/docs-links.test.tsx`, `pwa/browser/chat-links.browser.test.ts`.
- The task note `x6-n2-drawer.md` (new).

**The operator's open choices.** Wave 2 builds each default and keeps each one switch away from the other answer: Back
closes the drawer (the drawer entry, Task 2.3, is the one push; without it the opener opens with no entry); Ctrl or Cmd+K
on the drawer's chrome does nothing (one guard in `useShortcuts`, Task 2.6); no third, low stop (the arm's `stop` union,
Task 2.4). Previous is wave 3's.

**What wave 1 leaves to this wave.** Three facts the review of wave 1 measured, carried here:
- *A provided host must reach every call site.* Wave 1 proved it for the screen's own reads, a followed link, the Up action,
  the visit's opening and a version move (`docs-host-provided.test.tsx`). About twenty other call sites take the host and
  no case would go red if one of them used the browser adapter by name instead; the source guard sees only a bare browser
  call. Task 2.2 Step 3 adds the table that closes that.
- *A drawer subtree with no provider gets the browser adapter silently* (`useDocsHost`'s default). Task 2.5 proves the
  drawer's subtree resolves the drawer's host.
- *Three reads stay off the port, and are safe with a drawer.* `ReaderFrame`'s `routeReaderLink(…, location.hostname)` reads
  the window's host name to tell this console's links from another site's: the drawer is drawn in the same window, on the
  same origin, so the name is the one the page would read, and it is not an address. `readerHistory.ts`'s `pending` (the day
  filter `openVersion` asked for) and `MockupView.tsx`'s `pendingFullFrom` (where a full-frame view came from) are module
  state, each set just before a follow and spent by the next screen that mounts at exactly that address, read through its
  own host's `here()`. With a drawer the follow and the mount are both in the drawer host, so the drawer's own next screen
  spends it. Two Docs screens could race for one only if a page screen and a drawer were mounted together, and they never
  are: the app's screen switch (`pwa/src/app.tsx`) draws `SessionScreen` and the page's `DocsScreen` in exclusive arms, and
  the drawer lives inside `SessionScreen`; Task 2.6 adds no arm. What can remain is a mark left by a drawer closed before
  its next screen mounted; it matches only that same address and carries the filter or origin the reader asked for, as a
  Back before the mount leaves one on the page today. None of the three is changed.

**Browser files:** adds `pwa/browser/docs-drawer.browser.test.ts`. Changes `pwa/browser/chat-links.browser.test.ts`: in
the app, a plain activation of a document reference in a session now opens the drawer, not a move of the tab. Runs
unchanged: every `sheet-*.browser.test.tsx`, `sheet-stack-hide.browser.test.ts`, `reader-places`, `reader-mode`,
`docs-own-tab`, `docs-compact-head`, and wave 1's `docs-host-characterization`. `pwa/test/chat-links.test.tsx` renders
`MessageBubble` with no session screen above it, so no opener reaches it, and it runs unchanged.

### Task 2.0: Read vaul (no code)

- [ ] **Step 1:** Read vaul 1.1.2's source in `ui/node_modules/vaul` and confirm, naming the functions read, what spec
  §5.2 states from it: with no `snapPoints`, a handle tap does nothing; an upward drag on an untranslated panel never
  starts and reaches neither root callback (`onDrag`, `onRelease`); a downward release closes on speed or a quarter of the
  height, with `onOpenChange(false)` before the root `onRelease`, so a veto leaves the panel shifted; drags in the first
  500 ms after opening are refused; the handle takes pointer capture, so a mouse drag that ends on it is followed by a
  click; `handleOnly` starts a drag only on `Drawer.Handle`, which stays `aria-hidden` with no `tabindex` and spreads a
  caller's props after its own handlers; snap points move a full-height panel; the scrim stays at its opacity without snap
  points; the modal holds with `repositionInputs={false}`; and whether anything in vaul fights a height set by style.
- [ ] **Step 2:** Answer in Task 2.7 at the latest: does the reader keep its place when its frame's height changes?
- [ ] **Step 3:** The arm sizes the panel by height itself and reads the handle itself (spec §5.2): capture-phase pointer
  handlers on vaul's handle measure every gesture, and the handle's click, guarded by the movement measured, is the tap.
  At rest (and at a short window's single stop) it passes no `onPointerDown` or `onPointerMove`, so vaul keeps its close
  drag and an upward drag is the arm's alone; at expanded it passes its own, which replace vaul's, so vaul cannot close
  from there and a downward release goes to rest. If Step 1 contradicts anything beyond this, mail the coordinator before
  Task 2.4.

### Task 2.1: The drawer's addresses (L1)

**Files:**
- Create: `pwa/src/docs/docsDrawerHistory.ts`, `pwa/test/docs-drawer-history.test.ts`

**Interfaces:** Produces:

```ts
export interface DrawerEntry { readonly address: string; readonly fragment: string | null;
  readonly state: Readonly<Record<string, unknown>> }
export interface DrawerHistory { readonly entries: readonly DrawerEntry[]; readonly index: number }
export const DRAWER_ENTRIES_MAX = 50;
export function drawerOpen(address: string, fragment: string | null): DrawerHistory;
export function drawerFollow(h: DrawerHistory, address: string, fragment: string | null,
  o?: { readonly replace?: boolean; readonly from?: string }): DrawerHistory;   // `from` mismatch: unchanged
export function drawerBack(h: DrawerHistory): DrawerHistory | null;               // null: nothing to go back to
export function drawerSetFragment(h: DrawerHistory, fragment: string | null): DrawerHistory;
export function drawerSetState(h: DrawerHistory, patch: Readonly<Record<string, unknown>>): DrawerHistory;
export const drawerHere: (h: DrawerHistory) => DrawerEntry;
```

- [ ] **Step 1: Write the tests.** Cover:
  - open;
  - follow pushes and drops the entries after the index;
  - replace rewrites the current entry;
  - the `from` guard;
  - back to the first entry, then `null`;
  - the 51st entry drops the oldest;
  - the fragment and state writes touch the current entry only;
  - inputs are never mutated.

  Run. Expected: FAIL, module not found.
- [ ] **Step 2: Implement.** Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 2.2: The drawer adapter

**Files:**
- Create: `pwa/src/docs/drawerDocsHost.ts`, `pwa/test/drawer-docs-host.test.ts`

**Interfaces:** Produces:

```ts
useDrawerDocsHost(o: {
  open: { address: string; fragment: string | null };
  onLeave(href: string): void;
}): {
  host: DocsHost;
  address: { path: string; search: string };
  canGoBack: boolean;
  goBack(): void;
  figureOpen(): boolean;
  closeFigure(): void;
}
```

Its `openVisit` follows spec §4.4, including the figure flag cleared at `host(null)`, `end()` and every new mount. A
`follow` to an address that is not a Docs page calls `onLeave` and changes nothing else.

**A provided host keeps one identity for the life of its screen** (spec §4.2): the returned `host` is the same object on
every render of the drawer, while its entries change (the screen's redirect, visit and day-filter effects list the host as a
dependency, so a new object per render would re-run them). `incomingFragment()` answers the current entry's fragment, so it
reads what a `writeFragment` wrote.

- [ ] **Step 1: Write the tests**, with spies on every `history` method, `navigate`, `setPlaceHost`, `setReaderPlaceHost`
  and `onPop`. Assert that none is called by any member, in any case:
  - follow, and replace with `from`;
  - back;
  - fragment and state writes; a `writeFragment` made before `incomingFragment()` is read, which then answers it;
  - `onMove` notifications;
  - a visit's overlay, pushed jump, unpushed hash, host and end;
  - the figure flag cleared at a close and at a new mount;
  - a non-Docs follow (`onLeave`);
  - the host is the same object across a re-render, and after a follow.

  Run. Expected: FAIL.
- [ ] **Step 2: Implement** on `docsDrawerHistory.ts`. Run. Expected: PASS.
- [ ] **Step 3: The call sites wave 1 left unproven** (`pwa/test/docs-host-sites.test.tsx`, new, table-driven). One row per
  call site below; each row renders the real `DocsScreen` (or the part, where the screen cannot reach it in jsdom) under a
  fake `DocsHost` of spies provided through `DocsHostContext`, acts, and asserts that the act reached the fake and wrote no
  browser history. For each row, break the site alone by making it call `BROWSER_DOCS_HOST` by name instead of its host,
  run the file, record the row that goes red, and restore. The sites:
  - `DocLink.tsx`, the fragment arm's `here()` (a same-page fragment link's explicit place);
  - `DocsTreeView.tsx`, `DocsPageLink`'s and `RowButton`'s `follow`;
  - `DocsIndexView.tsx`, the home row's `follow`;
  - `DocImage.tsx`, the two image buttons' `follow`;
  - `MockupView.tsx`, the full view's mark (`here`, `setEntryState`) and Close and Full screen (`entryState`, `back`,
    `follow`);
  - `ReaderFrame.tsx`, `onExplicit`'s `here()`, an in-app reader link's `follow`, the hash arm's `here()` and
    `writeFragment`, and the re-open's `here()`;
  - `readerHistory.ts`, `entryOnly`'s `here`, `setEntryState` and `entryState`, and `useReaderOnly`'s host and `onMove`.

  A site the screen and the part cannot both reach in jsdom is said in the note with the reason, never left silent.
  Expected: PASS at every row; each break red in its own row.
- [ ] **Step 4: Commit.**

### Task 2.3: The drawer entry: the decider and the push

**Files:**
- Create: `pwa/src/session/drawerEntry.ts`, `pwa/test/drawer-entry.test.ts`, `pwa/test/router-push-here.test.ts`
- Modify: `pwa/src/lib/router.ts`

**Interfaces:** In `drawerEntry.ts` (L1) it produces:
- `DRAWER_ENTRY_KEY = 'docsDrawer'`;
- `drawerTokenOf(state: unknown): string | null`;
- `drawerEntryOnPop(o: { shown: string | null; open: string | null }): 'stay' | 'close' | 'step-off' | 'nothing'`, the
  table in spec §6.4. As built in build wave 3 (Task 0): a third input, `own?: boolean`, the push's own pop, answers `stay`
  whatever is shown (the table's first row).

In `router.ts` it produces `pushHereWith(key: string, value: string): void`. That is one `history.pushState` at the
current address, whose state is the current state less `docsIdx` and `docsPlace`, plus `key: value`, followed by the
same `flushSync` synthetic `popstate` `navigate` dispatches. It runs no view transition and no `reloadOnMove`, because
the address does not change.

- [ ] **Step 1: Write the tests.**
  - The decider: all four rows of the table (five since build wave 3: the push's own pop); a token read from a state that
    is not an object; the address is never an input.
  - The push: one entry forward; the address unchanged; the state carries the key, keeps other keys, has no `docsIdx`
    or `docsPlace` from the session's entry, and is numbered by the synthetic pop; router subscribers run once.

  Run. Expected: FAIL.
- [ ] **Step 2: Implement.** Run. Expected: PASS. Then run `router-location` and `reader-places` unchanged.
- [ ] **Step 3: Commit.**

### Task 2.4: The Sheet's `stops` arm

**Files:**
- Modify: `ui/src/primitives/sheet.tsx`
- Create: `pwa/test/sheet-stops.test.tsx`

**Interfaces:** Produces a third arm of `SheetProps`:

```ts
stops: {
  readonly stop: 'rest' | 'expanded';
  readonly onStop: (stop: 'rest' | 'expanded') => void;
  readonly restAllowed: boolean;                  // false: open expanded, no Collapse (rest under 320 px)
  readonly labels: { readonly expand: string; readonly collapse: string; readonly close: string };
  readonly returnFocus: () => HTMLElement | 'nothing' | null;   // null: the Sheet's default; 'nothing': give none back
                                                  // read through a ref at close or unmount, never the open render's
  readonly keyboardInset: number;                 // px the keyboard covers; the caller reads the app's keyboard hook
};
// with `full`, `footer` and `size` typed `never` in this arm, and `stops` `never` in the other two
```

`keyboardInset` is the arm's one input beyond the spec's list: the design system cannot import the app's keyboard hook
(`pwa/src/lib/keyboard.ts#useKeyboardInset`), so the drawer reads it and passes it, as the terminal drawer applies its own
(spec §8.2). No type is exported from `ui/src/index.ts`; a caller names `SheetProps['stops']`.

As built: `Sheet` hands a `stops` caller to a render of its own (`StopsSheet`) and every other caller to the unchanged body
(`PlainSheet`), so no other Sheet's code path or class moves (A9). Rest is `Math.round(0.66 × (innerHeight − inset))` px;
expanded is `calc(100dvh − --safe-top − --sp-6 − inset)`; the panel's `bottom` is the inset. A gesture that moved at most
10 px is a tap; a release 40 px past its press, up from rest or down from expanded, moves the stop. With `restAllowed`
false the stop is `expanded` whatever is asked. The height transition is an important `transition-property` listing
`transform` and `height`, so vaul's inline transform transition survives; duration and curve stay the motion tokens'.
While a handle gesture is live the body leaves the hit test (`pointer-events: none`, set on the element, never through
state, so no render falls mid-gesture; a release, a cancel or a lost capture ends it): a sandboxed frame in the body
swallows the pointer once it crosses into it, so a drag from expanded that ended over the document lost its release
(measured in Chrome, Task 2.7).

- [ ] **Step 1: Write the tests.** With `stops`:
  - a bottom panel at 390 and 1280 px (no centred desk arm);
  - the panel and the scrim on `z-sheet`, never `z-drawer`;
  - the scrim at its opacity at both stops;
  - exactly one drag target, the `Drawer.Handle`, `aria-hidden` and not in the tab order;
  - a tap on the handle calls `onStop` with the other stop and never `onClose`; a click after a pointer movement past the
    tap threshold is not a tap;
  - the arm's own gesture reading, driven by pointer events on the handle: at rest an upward drag calls
    `onStop('expanded')`; at expanded a downward drag calls `onStop('rest')` and never `onClose` (vaul's close drag at
    rest is vaul's, measured in Task 2.7, since jsdom computes no transform);
  - the title, then Expand at rest or Collapse expanded, then Close, in that focus order, each calling `onStop` or
    `onClose`;
  - with `restAllowed: false`, no Collapse, a handle tap does nothing and an upward drag does nothing;
  - the panel's height style for each stop, no transform used for sizing;
  - `repositionInputs` off;
  - at close, focus to `returnFocus()` when it is connected, the Sheet's default on `null`, none on `'nothing'`;
  - the same three on an unmount of an open Sheet (no close first), and `returnFocus` read at that moment: a function that
    answered an element at open and `'nothing'` by the unmount gives none back.

  Run. Expected: FAIL.
- [ ] **Step 2: Implement**, per Task 2.0's answers. Run. Expected: PASS.
- [ ] **Step 3: Run every existing Sheet file unchanged.** Expected: PASS. The files: `sheet-focus`, `sheet-footer`,
  `sheet-full-chrome`, `sheet-handle-only`, `sheet-keyboard-once`, `sheet-motion`, `sheet-ring-room`,
  `sheet-trap-hide`, `sheet-desktop-arm`, `sheet.test-d.tsx` (the typecheck), and `ui`'s own `npm test`
  (`tsc --noEmit`).
- [ ] **Step 4: Commit.**

### Task 2.5: The drawer

**Files:**
- Create: `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/src/docs/docsDrawer.css`,
  `pwa/test/docs-drawer.test.tsx`
- Modify: `pwa/src/screens/DocsScreen.tsx` (the `surface` prop), `pwa/src/docs/DocsReading.tsx` (provides its portal only
  when told to), `pwa/src/docs/DocLink.tsx` (the fragment arm's `href`; `isPlainClick` moved to `pwa/src/lib/plainClick.ts`),
  `pwa/test/docs-links.test.tsx` (the fragment `href` it pins)

**Interfaces:** Produces:

```ts
DocsDrawer(p: {
  open: { href: string; opener: HTMLElement | null } | null;
  suspended: boolean;                             // sign-in lost: no Sheet is rendered (unmounted, no exit animation),
                                                  // the drawer and its host stay mounted, so the state stays
  onClose(): void;
  onLeave(href: string): void;
  fallbackFocus: () => HTMLElement | null;
})
```

It renders the `stops` Sheet, marked `data-docs-drawer`, with the page's name as its title (`docsDrawerWords.ts`'s
`drawerTitle(address)`, over `parseDocsPage`). Inside, it holds one `DocsScreen` with `surface="drawer"`, under
`DocsHostContext` with the drawer adapter. It starts at `rest`, or `expanded` when rest would be under 320 px. Escape
(`onEscapeKeyDown`) closes an open figure first (spec §6.1). At close it discards the Docs screen and the host. While
`suspended` it renders no Sheet, and its `returnFocus` answers `'nothing'` (spec §7.4); otherwise it answers the opener when
it is still in the document, else the element that was focused when the opening mounted, when that is still in the document
(spec §6.3), else `fallbackFocus()`.

`DocsScreen`'s `surface: 'page' | 'drawer'` (default `'page'`): on `'drawer'` it sets no `setReaderModeHandle`, hands
`useReaderMode` `NO_READER_PLACES`, provides no `ReaderModeContext`, and tells `DocsReading` to provide no portal.

As built: `open` also carries the opening's `token` (`{ token, href, opener }`), and an inner part keyed by it holds the
drawer host and the stop, so a new opening starts fresh while a suspension keeps both (the drawer component stays mounted and
renders no Sheet). The drawer, not the session screen, holds the stop. On `'drawer'` the screen provides `ReaderModeContext`
with `null` (the context's own default, which also masks any provider above); `DocsReading` takes `portal={false}` and then
draws no portal element. An optional `testSeam` prop passes the screen's test loaders through; the app never sets it.
A later opening under the same token (spec A3, the drawer reused) is a new `open` object, which the inner part follows in
place, as a link inside the drawer would be (the review of wave 2, F4). The too-short test reads the design system's one
rest share, `SHEET_REST_SHARE` (exported from `@overlord/ui`), of the window's height less the keyboard's inset, as the arm
sizes rest (F11).

`pwa/src/lib/plainClick.ts` exports `isPlainClick`, moved from `DocLink.tsx`, which imports it back.

- [ ] **Step 1: Write the tests.** Cover:
  - it opens at the given address and fragment, named by the page's name;
  - a `DocLink` inside it follows in the drawer, and the session's `location` is unchanged;
  - the drawer's subtree resolves the drawer's host, never the browser adapter by default: a link followed inside it writes
    no browser history (spies on `history.pushState` and `history.replaceState`, none called). Mutant: drop the
    `DocsHostContext` provider in `DocsDrawer.tsx`; expected FAIL on this case; restore;
  - the title follows the address;
  - the fragment arm's `href` is the drawer's address plus the fragment;
  - Open in browser's address is the drawer's document, query and explicit place;
  - no reader-mode action in its head, and `readerModeHandle()` stays `null`;
  - the external-link sheet (`ReaderSheets.tsx`), opened from a link to another site in its document, portals to the
    body, not inside the drawer;
  - Escape with a figure reported open closes the figure, and the next Escape closes the drawer;
  - close calls `onClose` and focus goes to the opener, or to `fallbackFocus()` when the opener is gone;
  - a failure page and its Retry;
  - `suspended`, with focus first moved into the drawer (press Expand): the Sheet is gone, a field outside that takes focus
    as `suspended` is set (a stand-in for the sign-in field, `autoFocus`) still has it after the Sheet is gone, and the
    address stays; clearing it renders the Sheet again at the same address and stop. Without the first step the case
    passes whatever the code does (spec §7.4);
  - no Layout row in its head (the stored layout still applies);
  - a non-Docs follow calls `onLeave`.

  In `docs-links.test.tsx`, the fragment `href` it pins becomes the page's address plus the fragment; on the page that
  resolves to the same absolute address. Run. Expected: FAIL on the new cases.

  As built: this step did not run first. `docs-drawer.test.tsx` was written after the code, so its cases have no red of
  their own; its mutation rows (the provider dropped, the reading portal left on, the give-back ignoring `suspended`), each
  measured alone in the task note and reproduced by the review of wave 2, are the recorded proof that each case bites. The
  coordinator records it as a departure from the plan's order, with no number.
- [ ] **Step 2: Implement.** `docsDrawer.css` sizes the reader under `.docs-drawer` (spec §5.3) and is imported by
  `DocsDrawer.tsx`. Run. Expected: PASS. Then run `docs-screen`, `docs-own-tab`, `reader-mode`, `reader-frame` and
  wave 1's characterization file unchanged.
- [ ] **Step 3: Commit.**

### Task 2.6: The opener, the session screen and the link seam

**Files:**
- Create: `pwa/src/session/docsDrawerOpener.ts`, `pwa/src/session/useSessionDocsDrawer.ts`, `pwa/test/docs-drawer-seam.test.tsx`
- Modify: `pwa/src/lib/useTabLink.ts`, `pwa/src/screens/SessionScreen.tsx`, `pwa/src/command/useShortcuts.ts` (both held
  at the snapshot: ask first)

**Interfaces:** Produces
`DocsDrawerOpenerContext: React.Context<((href: string, opener: HTMLElement | null) => void) | null>`.

`useTabLink`'s click:
1. Under a `DocsHostContext`: `host.follow`, behind `isPlainClick` (a modified, middle or other-button click is the
   browser's).
2. Else, under an opener with `isDocsHref(href)`: a plain click opens the drawer with `e.currentTarget`.
3. Else: `inAppClick`, as today.

`SessionScreen` (spec §6.4), through one hook of a file of its own, `pwa/src/session/useSessionDocsDrawer.ts` (so the held
screen takes seven hunks: three imports, the keyboard flag, one hook call, the opener's provider, the region attributes and
the drawer's mount; as built, 21 lines in and 4 out: the keyboard flag's hunk rewrites three of `main`'s lines, the tail
of `useKeyboardInsets`' doc comment, its signature and its body, and the hook call's hunk rewrites the fourth,
`const kbInset = useKeyboardInsets();`, which becomes three lines; the five other hunks only add):
- holds the drawer's opening (address, opener, suspended; the stop is the drawer's own) and its token in a ref, written before
  `pushHereWith(DRAWER_ENTRY_KEY, token)`; its `onPop` subscriber reads the ref, never state, and acts on
  `drawerEntryOnPop`; a suspended drawer keeps the token;
- has one close, latched: the first call clears the ref; the control, Escape, a drag and the scrim step back once when the
  drawer's own entry is on top; a pop, `onLeave` (`navigate`, replacing the drawer's entry when it is on top, else pushing),
  a suspension and an unmount never do. As built (the review of wave 2, F1): a browser may refuse the push, and the drawer
  then opens with no entry of its own, so the close and the leave ask the decider (`drawerEntryOnClose`,
  `drawerEntryOnLeave`) whether the entry shown is the open drawer's, read from its token after the push and never from the
  push call returning. With none on top a close makes no history call and a leave pushes. As built in wave 3 (Task 0): a
  push may also return without writing an entry, and the router's own pop after it then shows the session's entry; the hook
  marks its push while it runs, and the decider answers `stay` for the push's own pop, so the drawer still opens;
- a second opening while the drawer stands keeps the token and the first opening's give-back (an element, or none for a
  command), and the drawer shows its document, the first one kept behind it (F4; wave 3's Task 0);
- steps off a dead drawer entry on mount, latched by a ref so a development double mount steps back once, by asking
  `drawerEntryOnPop` (F10);
- provides the opener around everything it renders, `SessionFlows` included, and mounts `DocsDrawer` beside
  `TerminalDrawer`;
- follows `useAuthLost()` into `DocsDrawer`'s `suspended` (the drawer's `returnFocus` then answers `'nothing'`, Task 2.5);
- passes `active: !drawerOpen` to `useKeyboardInsets` and reads its inset as 0 while open;
- makes its `.chat` root focusable (`tabIndex={-1}`, `role="region"`, named by the session's display name) as the
  fallback focus.

`useShortcuts` does nothing on Ctrl or Cmd+K while an open `[data-docs-drawer]` dialog stands (the default of Waiting
on you item 3; if the operator chose the palette, this edit is dropped).

- [ ] **Step 1: Write the tests.** Cover:
  - in a session screen, a document reference, its user-message form and a written root-relative link each open the
    drawer on a plain click and on Enter;
  - a Ctrl, Cmd, Shift, Alt and middle click each do nothing of ours and are not prevented;
  - a link to a run page moves the tab as today;
  - outside a session (a fleet screen, the Docs page) the same link moves the tab as today;
  - a `useTabLink` test anchor whose address is a Docs address, rendered under a `DocsHostContext`, with an opener above
    too, follows through the host on a plain click and is the browser's on a modified click (the address must be a Docs
    one, or the opener arm, gated on `isDocsHref`, could not fire and the mutant below could not go red);
  - a Docs link inside another open session sheet opens the drawer above it, and Escape closes the drawer first;
  - opening pushes one entry, and after awaiting the push's own pop the drawer is still open;
  - Back closes the drawer with no history call; Close, Escape and the scrim each step back once; two closes in one tick
    step back once (a drag cannot be driven through vaul in jsdom, which computes no transform; it is Task 2.7's);
  - Ctrl+K with the drawer open opens no palette, and with it closed opens the palette;
  - Escape with the drawer open never interrupts the session's turn;
  - the keyboard inset reads 0 while the drawer is open, with `window.visualViewport` stubbed with the keyboard up before
    the drawer opens (as `header.test.tsx` stubs it), so the case is not vacuous;
  - sign-in lost, with focus first moved into the drawer, unmounts the drawer's Sheet and the sign-in field has focus
    once it is gone; Back while suspended closes it; regained reopens it.

  Run. Expected: FAIL on every new case.

  As built: this step did not run first. `docs-drawer-seam.test.tsx` was written after the code, so its first 40 cases have
  no red of their own; its mutation rows (eight breaks, each alone, in the task note, reproduced by the review of wave 2) are
  the recorded proof that each case bites. The coordinator records it as a departure from the plan's order, with no number.
  The cases the review's fix round added (a refused push, a second opening) did run red first, except two controls (the
  throw after the entry was written, and the leave with the drawer's entry on top), which passed before and after.
- [ ] **Step 2: Implement.** Run. Expected: PASS. Then the mutant: put the opener before the host in `useTabLink`;
  expected FAIL on the test anchor's case; restore.
- [ ] **Step 3: Run unchanged:** `chat-links`, `session-flows`, `session-actions-sheet`, `docs-tab-links`,
  `docs-own-tab`, `command-layer`, `ask-shortcuts`, `fleet-characterization`, `instrument-shell`, and the typecheck.
  Expected: PASS.
- [ ] **Step 4: Commit.**

### Task 2.7: The browser proof

**Files:**
- Create: `pwa/browser/docs-drawer.browser.test.ts`
- Modify: `pwa/browser/chat-links.browser.test.ts`

- [ ] **Step 1: Write the cases**, at 390 and 1280 px, both skins, on a quiet session (no turn streaming):
  - **Opening.** A document reference opens the drawer at the session's branch and the link's fragment; a written
    root-relative link at its explicit ref and fragment.
  - **The session behind.** Before opening and after closing, these are equal: `location.href`, the `chat-scroller`'s
    `scrollTop`, `window.scrollY`, the composer's text and the session screen's node.
  - **No other entries.** While open, `history.length` is one more than before. Mounting, a jump, a figure opened and
    closed, and a link followed inside the drawer add nothing, and move neither scroll.
  - **Back and the closes.** After each, the session's entry index (`docsIdx`) and address equal their values before the
    open and the session is still mounted (except after "open, Close, then Back", whose Back leaves the session by
    design); the forward entry still carries the dead token, and Forward from there is stepped off. The cases: open then Back; open, Close, then Back (Back then leaves the session as without a drawer);
    open, follow inside, then Back; the scrim, Escape and a drag each; a double close in one tick (the case that settles
    what reading could not); Back while suspended; a reload with the drawer entry on top.
  - **Stops.** The panel's height at rest is 66 % of the viewport (±2 px), and expanded reaches `--safe-top` plus
    `--sp-6`. The document scrolls to its end at rest. At a 390 × 400 window it opens expanded with no Collapse. The
    session is dimmed at both stops.
  - **Controls and the handle.** Expand, Collapse and Close by keyboard; Tab never lands on the handle. Past vaul's 500 ms
    after opening, a mouse drag on the handle moves between stops: up from rest to expanded; down from expanded to rest,
    never closing, a quick one included; down from rest past a quarter of the height closes. A drag on the bar or head
    does not move it; a tap on the handle moves between stops and never closes, and the click that ends a drag is not a
    tap. A touch drag (`touchscreen`) on the handle.
  - **The document.** A text selection leaves the stop unchanged. A synthesized touch scroll over the frame scrolls it
    and leaves the stop and the session unchanged. In the plain view (the head's action), a fragment link moves neither
    the window nor the transcript.
  - **Escape and focus.** Escape's order: the external-link sheet first, then the drawer. Focus returns to the link.
    A sheet a message of the reader frame opens gives the focus back to that frame when it closes, whichever the browser
    reports first, the frame's focus or its message (wave 89, D-9277).
  - **Open in browser.** It opens one page whose first address is the drawer's document and place.
  - **The external-link sheet** is laid out over the viewport, not inside the drawer.
  - **Sign-in.** Open, then move focus into the drawer (press Expand, or click into the frame), then lose sign-in; wait
    for the drawer's Sheet to be gone; then the cover can be used and its field is the active element. Regained, the
    drawer is back at the same address and stop. (Without moving focus in first the case passes whatever the code does,
    spec §7.4.)
  - **The browser's own clicks.** A Ctrl click and a middle click on the reference are still the browser's.

  In `chat-links.browser.test.ts`, the case that pinned "the same tab, the document at the session's branch" now pins
  the drawer and an unmoved address.
- [ ] **Step 2: Run it.** Expected: PASS. Mutate: make the drawer adapter's `follow` call `navigate`; expected FAIL on
  the no-other-entries assertions; restore. Mutate: make the pop decider read the address instead of the token, with a
  duplicate entry below; expected FAIL on the Back case; restore.
- [ ] **Step 3: Commit.**

### Task 2.8: Whole suites and the hand-off

- [ ] **Step 1:** The pwa jsdom suite, `ui`'s `npm test`, then the whole browser suite in shards. Expected: PASS.
- [ ] **Step 2:** The task note. It records:
  - Task 2.0's answers;
  - every red and every mutant, with Task 2.2 Step 3's table of call sites and the row each break turned red;
  - the suite runs;
  - the device items for the coordinator to raise;
  - the follow-ups: `inAppClick` onto `plainClick.ts`, and every modal sheet versus the sign-in cover.

  Commit, push once, open the PR as a draft, wait for its fast run, send wave-done.

---

## Build wave 3: the remaining ways in

**Files to claim:** `pwa/src/lib/sameOriginDocs.ts` (new), `pwa/test/same-origin-docs.test.ts` (new),
`pwa/src/lib/markdown.tsx`, `pwa/src/session/MessageBubble.tsx`, `pwa/src/lib/useTabLink.ts`,
`pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/test/chat-links.test.tsx`,
`pwa/test/session-flows.test.tsx`, `pwa/test/docs-drawer.test.tsx`, `pwa/test/docs-drawer-seam.test.tsx`,
`pwa/browser/docs-drawer.browser.test.ts`, and the task note `x6-n2-entries.md` (new).

**Browser files:** changes `pwa/browser/docs-drawer.browser.test.ts` (wave 2's). Runs `chat-links.browser.test.ts`
unchanged.

**As built.** Before Task 3.1 the wave paid what wave 2's last two reviews carried (its Task 0, in the task note): jsdom pins
of each guard of the sheet focus hook's window-blur refocus in a new file beside the owner's stacked-sheet focus file
(`pwa/test/sheet-blur-refocus.test.tsx`), and the hook's doc comment in the owner's wording (`ui/src/primitives/sheet.tsx`,
comment only); the drawer's browser file's focus controls; a push that returns without writing an entry, which now opens the
drawer (the decider's row for the push's own pop); the first opening's give-back kept by a second; the opening stop read
with the keyboard's inset (`keyboardInsetNow`, `pwa/src/lib/keyboard.ts`); the rest share registered as no skin class
(`pwa/test/design-system-boundary.test.ts`); words and counts in wave 2's note and this plan. So the files claimed beyond
the list above were those, `pwa/src/session/useSessionDocsDrawer.ts`, `pwa/src/session/drawerEntry.ts`,
`pwa/test/drawer-entry.test.ts`, `pwa/src/docs/docsDrawer.css` (Previous's row), `pwa/src/session/docsDrawerOpener.ts` and
`pwa/src/session/SessionFlows.tsx` (comments), the spec and wave 2's note. Task 3.2's cases went in
`docs-drawer-seam.test.tsx`, which mounts the drawer with fixture loaders; `session-flows.test.tsx` runs unchanged.

### Task 3.1: Absolute links to this origin's Docs (L4)

**Files:**
- Create: `pwa/src/lib/sameOriginDocs.ts`, `pwa/test/same-origin-docs.test.ts`
- Modify: `pwa/src/lib/markdown.tsx` (`CHAT_COMPONENTS`'s `a` arm), `pwa/src/session/MessageBubble.tsx` (`linkify`),
  `pwa/test/chat-links.test.tsx`, `pwa/test/docs-drawer-seam.test.tsx`

**Interfaces:** Produces `sameOriginDocsHref(text: string, origin: string): string | null`. It answers the root-relative
address (path, query, fragment) when `text` parses as an absolute `http:` or `https:` URL whose origin equals `origin`
and whose path `isDocsHref` accepts, and `null` otherwise. No user info, no other port, no other scheme.

- [ ] **Step 1: Write the tests.** For the function:
  - this origin's Docs page with a query and a fragment answers its root-relative form;
  - `null` for this origin's non-Docs page, another origin's Docs-shaped path, a different port, scheme or user info,
    and a protocol-relative form.

  In `chat-links.test.tsx`:
  - such a link, written as Markdown and bare, moves the tab in-app (no opener above it there);
  - a modified click on it is the browser's;
  - another origin's link still opens through `openExternal`.

  In `docs-drawer-seam.test.tsx`: the same link opens the drawer in a session. Run. Expected: FAIL.
- [ ] **Step 2: Implement.** Call `sameOriginDocsHref(href, location.origin)` before `routedHref`'s external fallback,
  in both places. Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 3.2: The session menu's item and the session-docs command (L5, L6, L6b)

**Files:**
- Modify: `pwa/src/lib/useTabLink.ts` (`useFollowLink` consults the opener after the host),
  `pwa/test/session-flows.test.tsx`, `pwa/test/docs-drawer-seam.test.tsx`

- [ ] **Step 1: Write the tests.** Cover:
  - in a session, these open the drawer at `sessionDocsHref`'s address and leave the tab:
    - the menu's Docs item (a plain click);
    - the palette's "Open this session's docs";
    - the session-docs command run as a door (`commandDoor('session-docs')`, the overview card's path);
  - a modified click on the menu item is the browser's;
  - the fleet's action sheet's Docs row still moves the tab;
  - under the session's opener (a spy), the head's Up action inside an open drawer: the spy is not called, the entry
    index is unchanged and the drawer's address moved;
  - focus at close goes to the element focused at open (the menu's button), as spec §6.3 says for a command.

  Run. Expected: FAIL.
- [ ] **Step 2: Implement.** Run. Expected: PASS. Then the mutant: put the opener before the host in `useFollowLink`;
  expected FAIL on the Up action case; restore. Run `command-layer` and `session-actions-sheet` unchanged.

  As built: `DocsDrawer` reads the element focused at its opening in its mount effect, not its first render. The menu closes
  in the same commit and gives the focus back to its button in its own effect's cleanup, which runs first, so a close of a
  drawer the menu opened returns the focus to the menu's button (its case was red until then: the focus went to the chat
  region, because the render had read the menu item, which then left).
- [ ] **Step 3: Commit.**

### Task 3.3: Previous (only if the operator kept the default)

**Files:**
- Modify: `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/test/docs-drawer.test.tsx`

- [ ] **Step 1: Write the tests**: no Previous on open; after a link followed inside the drawer, Previous returns to the
  first document and its place, and disappears; it never changes `history.length`. Run. Expected: FAIL.
- [ ] **Step 2: Implement** with the adapter's `canGoBack` and `goBack`. Run. Expected: PASS. Commit.

  As built: Previous is the body's first row, directly under the bar (D-9236), its word `DRAWER_WORDS.previous`, its name the
  plain word (the adapter exposes no address before the current one, so naming its target would widen the adapter). No row
  is drawn when there is nothing to go back to. When it leaves while it holds the focus, the dialog's own focus scope moves
  the focus to the drawer's panel (measured; no code of the drawer's), and a case pins it in jsdom and in real Chrome.
  Also as built (2026-12-08, review 4643 m8): Previous's place runs through a new optional `arrival` prop on the Docs screen,
  which `DocsDrawer.tsx` raises at each Previous and which makes `DocsScreen.tsx#honourIncoming` honour the fragment of the
  entry stepped back to. `DocsScreen.tsx` is a file the task's list above does not name.

### Task 3.4: The browser proof and the hand-off

- [ ] **Step 1:** Add to `docs-drawer.browser.test.ts`:
  - a pasted absolute link and a root-relative one, each plain and Ctrl-clicked;
  - another origin's link opens one new page;
  - the menu item and the palette command;
  - the Up action staying in the drawer;
  - Previous (if built).

  Run. Expected: PASS.
- [ ] **Step 2:** The pwa jsdom suite, then the whole browser suite in shards. Expected: PASS.
- [ ] **Step 3:** The task note. Commit, push once, open the PR as a draft, wait for its fast run, send wave-done.

## Deviations found

- **D-9236** (build wave 3, Task 3.3) — the spec drew Previous in the drawer's bar (Waiting on you, item 2; D14). That bar is
  drawn by the shared sheet's `stops` arm, which has no place for a control of the caller's, so the drawer draws Previous
  itself as the first row of its body, directly under the bar and above the Docs head, and draws no row at all when there is
  nothing to go back to. Moving it into the bar needs a slot in the shared sheet, which is its owner's to add. The spec now
  says "directly under the drawer's bar" (Waiting on you, item 2; and §6.3's tab order and §7.1 name the row).
- **D-9277** (wave 89) — the external-link sheet over the drawer sometimes gave the focus back to the drawer's panel, not the
  reader frame whose link opened it. The shared sheet records its opener as the element active at its open, and a click in
  the cross-process frame reaches the page as two reports in either order: the frame's focus and its link message. When the
  message came first the opener was the panel. Measured: a case that fires the frame's link with no focus is red 20 of 20 at
  390 and at 1280. Fixed in the reader, not the shared sheet: a frame message that opens a sheet at once (the link sheet, the
  copy sheet) first gives the frame the page's focus, without scrolling, unless it holds it or a sheet is open
  (`ReaderFrame`'s `askFromFrame`, the bridge's `focusIfAway`). Task note `programs/native-docs-reader/w89-drawer-sheet-focus.md`.
- **D-9278** (wave 89) — measured, not changed: after the sheet of a link opened with the keyboard is cancelled, the frame
  holds the page's focus but its own active element is its body, not the link. Chrome takes the frame's focus off the link
  when the sheet opens (a focusout with no related target inside the frame), before any give-back. Today's behaviour,
  measured with and without D-9277's change. Putting the link back is the reader library's to do, a follow-up of its own.
- **D-9286** (wave 93) — the drawer's chrome took four rows above the document (the handle, the sheet's bar with the file name,
  Expand and Close, the Docs head's row ending in the same name, the truth line) and a fifth for Previous: the frame stood 204 px
  below the panel's top at 1280 and 900 (256 with Previous) and 156 px at 390 (208). The sheet's `stops` arm takes an additive
  `bar: 'caller'`: it draws no visible bar, keeps the title as the dialog's name (visually hidden) and drops the padding around the
  handle, whose 44 px hit area and third of the width stay; a stops sheet without the option is unchanged (pinned). The drawer
  provides its bar (Previous, Expand or Collapse, Close) through `DrawerBarContext`, the one way a head learns it is in the drawer,
  and each head form draws Previous first and Expand or Collapse and Close last in its first row; an address the reader refuses
  draws no head, so the drawer draws that row itself (`drawerBarHome`). This closes D-9236's residual: Previous is in the bar.
  Only the first row sticks to the Sheet body's top on the sheet's ground, including when a reader is drawn and whether
  Page details is shut or open (fix rounds 3 and 4, reviews 4885 and 4989). The listing's name moves from the crumbs to line one.
  The rest of the head stays in flow and scrolls under the pin. The measured first row sets the Sheet body's scroll padding,
  so native focus and fragment scrolling can reveal a target below it; no focus handler is needed. Round 5 keeps the pin
  and lets the reader's minimum give way: at most 20rem, no taller than the body viewport less the pin and trailing padding
  when at least 8rem fits. In that band the frame top clears the pin at the end of body scrolling.
  Residuals: below 8rem of room, the frame keeps its 8rem floor and the pin can cover its top at the end. With a 44 px pin,
  8 px of padding and a 16 px root font, that means a body shorter than 180 px (172 px at 844×240 expanded). Separately,
  only the open Page details panel is capped. The cap is a second derivation of the Sheet's rest body: it takes the Sheet's share of the dynamic viewport,
  less the tap and safe-bottom, but does not take the keyboard inset the Sheet subtracts. It stays for now so details
  remain reachable on short windows without widening the shared Sheet's API in this wave; the coordinator ticketed a
  Sheet-provided value. Figures 1 and 2 still draw the sheet's bar row (§7.1's amendment holds where they differ).
- **D-9287** (wave 93) — the drawer drew the head's whole truth line under its row, most of it saying nothing new beside the
  branch and the commit. In the drawer only, line two draws the served branch, the short commit with its copy, the fresh chip, and
  whenever true: a draft's or a version's mark (with Back to latest), `committed (view=committed)`, "nothing opened", the via
  sentence when it says something (a default other than origin/HEAD, and `local` or `origin` when they do not agree), every
  relation but "local and origin agree", the dangling-HEAD notice, a draft's entry mark and Open in browser at the row's last
  stage. It leaves out "default branch (origin/HEAD)", "exactly the ref you asked for", `local`/`origin` when they agree, "local
  and origin agree", a plain "committed", the size and the time a range was read. The whole line is one tap away in Page details:
  first at a desk, after any moved icons and the path on a phone. `docsDrawerPolicy.ts`'s `drawerLineTwo` decides what to keep.
  The branch-fallback notice and "Updated to" stay directly under the head. The Docs page is unchanged. The two lines' budgets
  (`docsHeadBudgets.ts#DRAWER_FRAME_TOP_MAX`, two new numbers, none moved), the panel's top to the reader frame's top, Previous
  drawn or not: at a desk the handle (44), line one (44), the 4 px gap, line two at the dense line's 28 and the screen's gap (12)
  sum to 132, measured 132 at 900 and 1280, budget 136; on a phone line two is a whole tap tall (`--docs-line-h` is the tap floor
  under a coarse pointer, its copy and refresh being taps) and the compact head's gap is 8, so 44 + 44 + 8 + 44 + 4 sum to 144,
  measured 144 at 320, 360 and 390, budget 148. Fix round 2 (review 4866 F2, the coordinator's ruling) states the budgets by
  form: 136 at a desk, and 148 on a phone for the plain committed state read fresh, measured 144 at 320, 360 and 390 again.
  That first phone measure held one row only because line two cut the branch to nothing. Below 600 px line two now wraps
  when its parts do not fit: a sentence part wraps between its words, the commit and copy stay whole, and the branch gives way
  to an ellipsis no narrower than 12ch. The chip on line two is icon-only after a successful fetch younger than `DOCS_STALE_MS`,
  named and titled by its words, with the visible age in Page details. At the threshold or older, a successful fetch shows its
  age on line two (fix round 3); this is distinct from a stale lock, which stays a failure. A state with more to say takes further
  lines under the same 343 px ceiling (`DRAWER_FRAME_TOP_WORDY_MAX`), the worst measured state plus 4. Residuals: wordy states
  are taller than their equivalents on `main`; the note gives the measured heights. The coordinator's design-first follow-up
  covers shorter marks for line two. With Page
  details open, Copy commit and the fresh chip are each drawn twice, once on line two (the summary) and once in Page details'
  whole line (the whole statement), and the second copy of each is a second Tab stop (review 4866 F6, accepted); the Docs page
  outside the drawer keeps its whole truth line, though line two's rule would save words there too, a follow-up the
  coordinator files if wanted.
- **D-9288** (wave 93) — below 600 px the drawer's line one cannot hold Previous and Expand or Collapse in words beside the page's
  label (measured at 390: the label kept 53 px). There they draw an icon, each with its word as its accessible name and its title;
  at 600 px and wider the words stay. Three glyphs were vendored beside the set by its own script: `undo-2` for Previous (a step
  back through the drawer's documents, never the head's back chevron, which goes up a level), `maximize-2` and `minimize-2`.
  At the narrowest widths (the coordinator's 320 px ruling) two lines cannot hold everything at a whole tap: at 320 with Previous
  the one bar's title kept 8 px (back, Previous, two tools, Expand and Close are six taps of a 296 px row), and line two needed 311
  px of 272 (its fresh chip ran past the panel). So, in the drawer only: copy draws its icon below 600 px (`copy`, the fourth glyph
  vendored), its word as its name and title, and its word is back at 600 and wider; and when the one bar's title or the phone row's
  label would fall below its floor, the row's own icons (the reader's tools and Reader mode, or Share, Export and Reader mode) move
  into Page details, last first, drawn at its top in the row's order. Back, the title or label, Page details and the drawer's three
  never move. The order is `docsDrawerPolicy.ts`'s `drawerFold`; the head measures how many move, as the desk row measures its
  stages. The floor is a whole tap (`--tap-min`): the budgets file states no floor of its own for a name on a phone form, and the
  page's own one-bar check holds the title to "the title's tap width at least 44 px". The page's phone head is unchanged. The
  title's measured widths at 320, 360 and 390 are in the wave's note. `useDrawerGiveWay` and `useRowStage` share one late-font
  watch (fix round 3). The drawer probe stays separate: its predicate is the title's or label's width against a whole tap and
  its state a count of icons moved, where the desk row's predicate is the row's overflow
  and its state a place in the stage list, so one hook for both must first take the predicate and the state as parameters.
  Residuals: that second probe, whose merge is a follow-up the coordinator files; at 320 with Previous an icon (Contents)
  lives in Page details, one tap further than on the page; Previous pressed with the focus on it keeps the focus while it is
  still drawn (fix round 2, review 4866 F5), and when it leaves, the focus rests on the panel, as D-9236 measured.
  Amended 2026-12-08 (native Docs reader wave 116, review 4866 F8; the comments plan's D-9499): the first residual is closed.
  One hook, `DocsHead.tsx#useWidthProbe`, runs both probes; each passes its own predicate and state as its probe, and its own
  watch (the give-way's: the row's children). Cases pinning the give-way's watch were green before the move and after it. Review
  5530 F6 dropped the watch's filter of the give-way's own icons: the hook takes a probe's own records back, so those moves start
  nothing, and an icon replaced outside a probe starts one probe and settles (a case of its own, red with the filter).
- **D-9506** (native Docs reader wave 122, review 5055's out-of-scope note and ticket `x6-fu-drawer-previous-refocus-resize`)
  — D-9288's residual says Previous pressed with the focus on it keeps the focus while it is still drawn; the drawer kept that
  ask for as long as the step's arrival count stood, so any later Previous drawn for the same step took the focus again.
  Measured in Chrome on `main` with two steps of history: after Previous by Enter and a link followed inside the frame, the
  focus was on the new page's Previous at 390 px and on the panel at 1280 px; after Previous by Enter and the focus moved to
  Close, a resize from 1280 to 390 pulled it back to Previous (from 390 to 800 and back it stayed on Close). The rule stands;
  the ask now lapses at the first follow to another address and at the first focusin on the page that lands anywhere but
  Previous or the panel (`DocsDrawer.tsx`, the coordinator's call 4547). A click into the reader frame gives the page no
  focusin, and a click on ordinary text of the panel focuses the panel, so neither lapses the ask: after Previous by Enter at
  1280 and a click into the document, a resize to 390 still moves the focus onto Previous, as on `main` (measured on both,
  review 5595 F1). A click on a heading or note the drawer makes focusable by script (`tabIndex` -1) focuses that element and
  lapses the ask (read from the code, review 5615 F1; not measured). After the change a follow made from inside the frame,
  with the page's focus on the frame, leaves the focus on the panel at both widths: at 1280 by the dialog's own focus scope
  once the frame is gone, as on `main`, and at 390 because the lapse keeps the phone head's new Previous from taking it. A
  follow that reaches the page while its focus is still on Previous (a script's click in the frame; a person's click and a
  keyboard follow do not make that order) leaves it on Previous at 1280, where Previous is not drawn again, as on `main`, and
  on the panel at 390, where `main` put it on the new Previous (measured on both, wave 122 fix round 2, the coordinator's call
  4659). The resize with the focus on Close leaves it where it lands with no Previous at all: on Close from 390, and on the
  panel from 1280, where the head is drawn in its phone form and Close is a new element (measured the same on `main` with no
  Previous pressed). One landing is a loss against `main`: after Previous by Enter at 1280, Tab away and Shift+Tab back to
  Previous, a resize to 390 leaves the focus on the panel, where `main` kept it on Previous, because the Tab away lapsed the
  ask and nothing raises it again (measured on both, review 5595 F2; accepted for this wave by the coordinator's call 4614).
  The click into the document's landing, the Tab away's loss and the follow's Previous at 1280 are pinned as today's, not as
  the wanted end, and with the click on a script-focusable heading or note and the address arm's lapse at the Docs screen's
  own redirect (review 5595 F3; read from the code, not measured) they are the ticket `close-fu-drawer-previous-focus-ask-gaps`.
- **D-9507** (native Docs reader wave 122, ticket `x6-fu-drawer-details-cap-rest-height`) — closes D-9286's residual about the
  open Page details cap, a second derivation of the Sheet's rest body that left out the keyboard inset. The stops arm now
  provides that height once, with the caller's bar only: `--sheet-rest-body` on the panel, the rest height it computes
  (keyboard inset included) less the handle's tap height and the safe bottom, at both stops. The drawer's stylesheet reads it,
  and `--docs-drawer-rest-share` and `--docs-drawer-details-cap` are gone. The change is additive on the Sheet: under its own
  bar nothing is provided, and no other screen uses the stops arm. Real-browser cases pinned the cap at the rest body's height
  at 390x844 and 320x568, at rest and expanded, green before the move and after it; with the keyboard up the cap now shrinks
  with the rest stop, as the Sheet does.

One departure from the plan's order is recorded where it happened, with no number, by the coordinator's ruling on the review
of wave 2: Tasks 2.5 and 2.6 wrote their test files after the code, so those cases have no red of their own, and their mutation
rows stand as the proof (Task 2.5 Step 1, Task 2.6 Step 1).
