# Native Docs reader: the session document drawer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plain activation of a document link inside a session opens the Docs reader in a drawer over the session. The
drawer opens at about two thirds of the height and resizes by its handle, Expand and Collapse. It closes with Close,
Escape or a drag down, and gives focus back to the link. The session behind keeps its address, its history, its scroll,
the composer's text and its mounted screen. Nothing the drawer does touches the browser's history.

**Architecture:** One reader, two hosts. Build wave 1 puts every place the Docs screen and its reader read the address or
write history behind one port at the browser's edge, `DocsHost` (`pwa/src/docs/docsHost.ts`). The page keeps a browser
adapter that forwards to the functions called today, so behaviour does not move, and characterization tests pin that
first. Build wave 2 adds the drawer adapter (addresses in memory, decided by a pure L1 module) and a new opt-in Sheet arm,
`stops` (a bottom panel at every width, handle-only drag, two stops). It also adds the drawer component the session screen
mounts, and the one link seam: a drawer-opener context that `useTabLink` consults. Build wave 3 adds the remaining ways
in: pasted absolute links to this origin's Docs, the session menu's Docs item and the palette's command, through
`useFollowLink`. It also adds the drawer-local Previous, if the operator keeps that default.

**Tech Stack:** TypeScript and React (pwa, ui), vaul 1.1.2 through `@ccrc/ui`'s Sheet, vitest (jsdom), the pwa browser
suite (real Chrome through playwright-core, over the production build).

**Spec:** `docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`. §1.2 (the coordinator's decisions A1 to A9)
binds every wave. §4 binds build wave 1, §3, §5 to §8 build wave 2, and §3.1's L4 to L6 build wave 3. §10 lists every
decision and its status.

## Build waves

| Wave | Outcome | Lands green alone because |
|---|---|---|
| 1 | Characterization tests, then `DocsHost` and its browser adapter, every Docs call site moved behind it | Nothing visible changes; the characterization tests are green before and after the move |
| 2 | The Sheet arm, the drawer adapter, the drawer, the opener context; document references and written root-relative links open the drawer | The drawer is reachable from a real link, so its browser proof runs on the built app |
| 3 | Absolute links to this origin's Docs, the session menu's item, the palette's command, Previous (if kept) | Each is one more entry into the drawer wave 2 proved |

Each wave is one worker run, one context, one pull request. A wave may not start before the previous one has merged.

## Global Constraints

- **File text goes through the Edit and Write tools only**, for the worker and every implementer: no heredoc, no
  redirect, no script or shell copy that writes or moves source.
- **A1 to A9 of the spec hold in every wave.** In particular: no iframe of the drawer's own, no second renderer, route
  parser or router, no new dependency; the drawer never calls `history.*`, `navigate`, `replaceFragment`, `startPlaces`,
  `setPlaceHost`, `setReaderPlaceHost`, `setReaderModeHandle` or `onPop`; no other Sheet's defaults change.
- **One implementation for one wave.** `DocsHost` lands in wave 1 with the browser adapter only. It is a port at an edge
  (the browser's Location and History), and its second adapter lands in wave 2 (spec §4.3). Say so in wave 1's PR body.
- **Ring rules.** `docsDrawerHistory.ts` and `sameOriginDocs.ts` are L1: pure, no React, no DOM, no `location`.
  `docsHost.ts` is L4 (a type and a React context, as `explicitPlace.ts` is) and imports no adapter. The adapters are L4.
  Nothing in `shared/` changes.
- **Every word the drawer shows** goes through `pwa/src/docs/docsDrawerWords.ts`.
- **Tests run through the fleet test wrapper**, from `pwa/`, one file at a time, in the foreground:
  `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/<file>`. A browser file adds `--heavy` and
  `--config vitest.browser.config.ts` and drives the cached Chromium the session's environment names; nothing is
  installed. The typecheck is `ccrc test --local -- ./node_modules/.bin/tsc --noEmit -p tsconfig.json`.
- **The whole browser suite runs locally before every hand-off**, as the config's own 16 shards (`--shard=i/16`), one
  heavy run at a time, two workers. A pull request's fast run skips the browser tests; the merge queue runs them.
  A red case is re-run alone before it is called a load flake, and both runs go in the task note.
- **Held files.** The files in "Files another programme holds" below are edited only after the coordinator has asked the
  holder. A wave that finds it needs one stops and mails the coordinator.
- **Task notes** go in a new file, `docs/superpowers/programs/native-docs-reader/<task>.md`, never in the ledger.
- **Public repository.** Fixtures use `project-a`, `lane-a` and `session-a`; no host, path or account name.

## Review Focus

1. **Wave 1 moves behaviour.** The browser adapter must forward exactly. The characterization tests compare the complete
   history state (length, each entry's `state`, each address) across every case, before and after the move.
2. **The drawer writes browser history.** Every drawer case in wave 2's browser file reads `history.length`,
   `history.state` and `location.href` before opening, after each act and after closing, and asserts them unchanged.
3. **The order of the two contexts.** A link inside the drawer must follow in the drawer, not reopen it or move the tab:
   the Docs host above a link wins over the drawer opener (spec §3.2).
4. **Other Sheets.** Every existing Sheet test, jsdom and browser, runs unchanged in wave 2.
5. **The session behind.** Its transcript scroll, the window's scroll and the composer's text are the same before
   opening and after closing; a jump, a Back in the frame and a figure inside the drawer move neither scroll.
6. **Escape.** One layer per press, and never the session's turn interrupt (spec §6.1).
7. **Absolute links (wave 3).** Recognition is for this origin's Docs pages only; every other absolute link keeps
   `openExternal`.

## Files another programme holds (measured 2026-11-30)

| File | Holder this week | Wave that may need it | What to do |
|---|---|---|---|
| `pwa/src/fleet/settingsText.ts` | the rebrand | none (`inAppClick` is not edited) | nothing |
| `pwa/src/command/commands.ts` | the rebrand | none expected in wave 3 | ask only if a row's words must change |
| `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css` | the focus-carry fix (wave 75) | none: the Up action goes through `useFollowLink`; the drawer's rules live in `docsDrawer.css` | nothing |
| `pwa/test/docs-own-tab.test.tsx`, `pwa/browser/docs-own-tab.browser.test.ts`, `pwa/test/docs-tab-rule.test.ts` | the rebrand | 1, 2, 3 run them unchanged | ask if one must change |
| `pwa/test/fleet-characterization.test.tsx`, `pwa/test/instrument-shell.test.tsx` | the rebrand | every wave runs them unchanged | ask if one must change |
| `pwa/browser/docs-compact-head.browser.test.ts`, `pwa/test/docs-desk-head.test.tsx` | the focus-carry fix | 2, 3 run them unchanged | ask if one must change |
| `pwa/src/session/SessionHeader.tsx` | the overview card wave | none (focus falls back to the session root, spec §6.3) | nothing |
| `pwa/src/lib/routes.ts` | the Flows wave | none: absolute recognition goes in a new file | nothing |
| `pwa/src/styles/shell.css`, `ui/src/index.ts` | the rebrand | 2 only if the Sheet arm needs a new exported type | ask first |

The coordinator re-measures this table (`GET /api/claims?project=ccrc-pwa`) before dispatching each wave.

---

## Build wave 1: characterize, then the host seam

**Files to claim:** `pwa/src/docs/docsHost.ts` (new), `pwa/src/docs/browserDocsHost.ts` (new),
`pwa/src/screens/DocsScreen.tsx`, `pwa/src/docs/ReaderFrame.tsx`, `pwa/src/docs/DocLink.tsx`, `pwa/src/docs/DocsLeaf.tsx`,
`pwa/src/docs/DocsTreeView.tsx`, `pwa/src/docs/DocsIndexView.tsx`, `pwa/src/docs/DocImage.tsx`,
`pwa/src/docs/readerHistory.ts`, `pwa/src/docs/reader/layoutPref.ts`, `pwa/src/docs/MockupView.tsx`,
`pwa/src/docs/DocsReading.tsx`, `pwa/src/lib/useTabLink.ts`, `pwa/test/docs-host-characterization.test.tsx` (new),
`pwa/test/docs-host-boundary.test.ts` (new), `pwa/test/browser-docs-host.test.ts` (new),
`pwa/browser/docs-host-characterization.browser.test.ts` (new), and the task note
`docs/superpowers/programs/native-docs-reader/x6-n2-host-seam.md` (new).

**Browser files:** adds `pwa/browser/docs-host-characterization.browser.test.ts`; changes none.

### Task 1.1: Characterize today's address reads and history writes (jsdom)

**Files:**
- Create: `pwa/test/docs-host-characterization.test.tsx`

**Interfaces:** None produced. Consumes `DocsScreen` with fixture loaders and a fake reader mount, as
`pwa/test/docs-own-tab.test.tsx` and `pwa/test/reader-frame.test.tsx` already do. Read both for the fixture shape; do not
edit them.

- [ ] **Step 1: Write one case per row of spec §4.1**, each asserting the observable effect on `location` and `history`
  (spy on `history.pushState`, `history.replaceState`, `history.back`, and record `history.state` after each act):
  the incoming `#fragment` honoured once; each redirect kind (canonical, ref, slash, owner) replaced with the hash
  carried and its `from` guard; a `DocLink` in-app plain click (one push, explicit place), modified click (nothing) and
  fragment click (no entry, explicit place); `ReaderFrame`'s `onLink` `in-app` and `hash`; a version move
  (`openVersion`); the day filter written to the entry's state and read back after a pop; a layout choice recording the
  address; the mockup's return (`FROM_KEY`, then `back()` or a push); the tree, index and image buttons; the head's Up
  action; the reader-mode handle set and cleared with the screen; `usePrint`'s window listeners added and removed.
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

- [ ] **Step 1: Write the sequence test.** At 390 and 1280 px, on a Docs page with a document that has headings and a
  figure, record `{ length: history.length, state: history.state, href: location.href }` after each of: load with a
  fragment, the reader ready, a pushed jump, Back, Forward, a figure opened, the figure closed by the frame, a figure
  closed by Back, a link to another document, Back, a redirect (a non-canonical address), a layout choice. Assert the
  whole recorded list against a literal written from the first run on `main`, and say in a comment which run.
- [ ] **Step 2: Run it on `main`'s code.**
  Run: `ccrc test --local --heavy -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/docs-host-characterization.browser.test.ts`
  Expected: PASS, twice in a row (the literal is stable).
- [ ] **Step 3: Commit.**

### Task 1.3: The source guard (red first)

**Files:**
- Create: `pwa/test/docs-host-boundary.test.ts`

**Interfaces:** None.

- [ ] **Step 1: Write the guard.** It reads every `.ts` and `.tsx` file under `pwa/src/docs/` and
  `pwa/src/screens/DocsScreen.tsx` as text, removes comments, and fails on a call of `navigate(`, `replaceFragment(`,
  `history.pushState`, `history.replaceState`, `history.back`, `history.go`, `startPlaces(`, `onPop(`, or a read of
  `location.pathname`, `location.search` or `location.hash`. Allowed holders, by exact path, each with its reason in
  the test: `pwa/src/docs/browserDocsHost.ts` (the adapter) and `pwa/src/docs/reader/places.ts` (the browser adapter's
  visit). Reads of `location.origin` and `location.hostname` (print, the artifact sheet, the mockup) are not the
  reader's address and are not matched.
- [ ] **Step 2: Run it.** Expected: FAIL, naming every call site of spec §4.1. Paste the list into the task note.
- [ ] **Step 3: Commit** the guard with the failing run noted (the next task makes it green; do not push between them).

### Task 1.4: `DocsHost` and the browser adapter; move every call site

**Files:**
- Create: `pwa/src/docs/docsHost.ts`, `pwa/src/docs/browserDocsHost.ts`, `pwa/test/browser-docs-host.test.ts`
- Modify: `pwa/src/screens/DocsScreen.tsx`, `pwa/src/docs/ReaderFrame.tsx`, `pwa/src/docs/DocLink.tsx`,
  `pwa/src/docs/DocsLeaf.tsx`, `pwa/src/docs/DocsTreeView.tsx`, `pwa/src/docs/DocsIndexView.tsx`,
  `pwa/src/docs/DocImage.tsx`, `pwa/src/docs/readerHistory.ts`, `pwa/src/docs/reader/layoutPref.ts`,
  `pwa/src/docs/MockupView.tsx`, `pwa/src/docs/DocsReading.tsx`, `pwa/src/lib/useTabLink.ts`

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
  startPlaces(o: Parameters<typeof import('./reader/places').startPlaces>[0]): import('./reader/places').Places;
  reveal(el: Element): void;
  readonly readerMode: boolean;
  readonly sheetPortal: 'reading' | 'inherit';
}
export const DocsHostContext: React.Context<DocsHost | null>;   // default null
```

and, in `pwa/src/docs/browserDocsHost.ts`, `BROWSER_DOCS_HOST: DocsHost` and `useDocsHost(): DocsHost` (the context's
value, or `BROWSER_DOCS_HOST` when none). `layoutPref.chooseReaderLayout(layout, at)` takes the address from its caller.

- [ ] **Step 1: Write `browser-docs-host.test.ts` first**: each member of `BROWSER_DOCS_HOST` forwards to today's function
  with today's arguments (`follow` to `navigate` with `replace` and `from`, `writeFragment` to `replaceFragment`,
  `entryState` and `setEntryState` to `history.state` and `history.replaceState` keeping other keys, `onMove` to `onPop`,
  `reveal` to `scrollIntoView`, `readerMode: true`, `sheetPortal: 'reading'`). Run it. Expected: FAIL, module not found.
- [ ] **Step 2: Write the two modules.** Run the test. Expected: PASS.
- [ ] **Step 3: Move each call site** of the guard's list to `useDocsHost()` (or to the host the caller already holds:
  `ReaderFrame`'s effect reads it from its live ref; `startReaderHistory` takes it as an input). `DocsScreen` provides
  the resolved host with `DocsHostContext` around everything it renders, and gates `setReaderModeHandle` and the
  reader place port on `host.readerMode` (always true here). `DocsReading` provides its portal only when
  `sheetPortal === 'reading'` (always, here). `useFollowLink` returns `host.follow` when a `DocsHostContext` is above it,
  else `navigate`.
- [ ] **Step 4: Run the guard.**
  Run: `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 test/docs-host-boundary.test.ts`
  Expected: PASS. Then mutate: put one `navigate(` back into `DocLink.tsx`; expected FAIL naming it; restore.
- [ ] **Step 5: Run the characterization files** (Tasks 1.1 and 1.2), unchanged. Expected: PASS, the browser one twice.
- [ ] **Step 6: Run the existing Docs files** one at a time: `docs-screen`, `docs-own-tab`, `docs-links`, `reader-frame`,
  `reader-places`, `reader-mode-places`, `reader-mode`, `reader-history`, `reader-history-adapter`, `docs-print`,
  `docs-tab-links`, `docs-tab-rule`, `docs-folders-tab`, `docs-desk-head`, `docs-compact-head`, `docs-one-bar`,
  `router-location`, and the typecheck. Expected: PASS, exit 0.
- [ ] **Step 7: Commit** (`refactor(docs): the reader reads and moves through one host`).

### Task 1.5: Whole suites and the hand-off

- [ ] **Step 1:** The pwa jsdom suite, then the whole browser suite as 16 shards. Expected: PASS (a load flake re-run
  alone, both runs noted).
- [ ] **Step 2:** Write the task note: the guard's red list, each characterization case, the mutant, the suite runs, and
  the one-implementation statement. Commit, push once, open the PR as a draft, wait for its fast run, send wave-done.

---

## Build wave 2: the drawer, its host and the link seam

**Files to claim:** `ui/src/primitives/sheet.tsx`, `pwa/src/docs/docsDrawerHistory.ts` (new),
`pwa/src/docs/drawerDocsHost.ts` (new), `pwa/src/docs/DocsDrawer.tsx` (new), `pwa/src/docs/docsDrawerWords.ts` (new),
`pwa/src/docs/docsDrawer.css` (new), `pwa/src/session/docsDrawerOpener.ts` (new), `pwa/src/lib/plainActivation.ts`
(new), `pwa/src/lib/useTabLink.ts`, `pwa/src/screens/SessionScreen.tsx`, `pwa/src/command/useShortcuts.ts`,
`pwa/test/docs-drawer-history.test.ts` (new), `pwa/test/drawer-docs-host.test.ts` (new),
`pwa/test/sheet-stops.test.tsx` (new), `pwa/test/docs-drawer.test.tsx` (new), `pwa/test/docs-drawer-seam.test.tsx`
(new), `pwa/test/chat-links.test.tsx`, `pwa/browser/docs-drawer.browser.test.ts` (new),
`pwa/browser/chat-links.browser.test.ts`, and the task note `x6-n2-drawer.md` (new).

**Browser files:** adds `pwa/browser/docs-drawer.browser.test.ts`; changes `pwa/browser/chat-links.browser.test.ts` (a
plain activation of a document reference in a session now opens the drawer, not a move of the tab). Runs unchanged every
`sheet-*.browser.test.tsx`, `reader-places`, `reader-mode`, `docs-own-tab`, `docs-compact-head`.

### Task 2.0: Read vaul's snap points (no code)

- [ ] **Step 1:** Read vaul 1.1.2's source in `ui/node_modules/vaul` for `snapPoints`, `activeSnapPoint`,
  `setActiveSnapPoint`, `handleOnly`, `dismissible` and `repositionInputs`. Answer in the task note, with the functions
  read: can the stop be controlled, does a drag start only on `Drawer.Handle` with `handleOnly`, does a drag past the
  lowest snap point close, and does it hold with `repositionInputs={false}`?
- [ ] **Step 2:** If any answer is no, the arm sizes the panel from the handle's pointer events itself (spec §5.2) and
  keeps vaul for the modal, portal and close drag. Mail the coordinator the choice before Task 2.3.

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

- [ ] **Step 1: Write the tests**: open; follow pushes and drops entries after the index; replace rewrites the current
  entry and keeps its state's other keys only when asked; the `from` guard; back to the first entry, then `null`; the
  51st entry drops the oldest; the fragment and state writes touch the current entry only; inputs are never mutated.
  Run. Expected: FAIL, module not found.
- [ ] **Step 2: Implement.** Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 2.2: The drawer adapter

**Files:**
- Create: `pwa/src/docs/drawerDocsHost.ts`, `pwa/test/drawer-docs-host.test.ts`

**Interfaces:** Produces `useDrawerDocsHost(o: { open: { address: string; fragment: string | null };
scroller: () => HTMLElement | null; onLeave(href: string): void }): { host: DocsHost; address: { path: string;
search: string }; canGoBack: boolean; goBack(): void; figureOpen(): boolean; closeFigure(): void }`. `readerMode` is
`false`, `sheetPortal` is `'inherit'`. Its `startPlaces` follows spec §4.4. Its `reveal` scrolls only `scroller()`. A
`follow` to an address that is not a Docs page calls `onLeave`.

- [ ] **Step 1: Write the tests**, with spies on every `history` method, `navigate`, `setPlaceHost`, `setReaderPlaceHost`
  and `onPop` that assert none is called by any member, in any case: follow, replace with `from`, back, fragment and
  state writes, `onMove` notifications, a visit's overlay, pushed jump, unpushed hash, host and end, `reveal` (the
  scroller's `scrollTop` moves, `scrollIntoView` is never called), a non-Docs follow (`onLeave`). Run. Expected: FAIL.
- [ ] **Step 2: Implement** on `docsDrawerHistory.ts`. Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 2.3: The Sheet's `stops` arm

**Files:**
- Modify: `ui/src/primitives/sheet.tsx`
- Create: `pwa/test/sheet-stops.test.tsx`

**Interfaces:** Produces a third arm of `SheetProps`:

```ts
stops: {
  readonly stop: 'rest' | 'expanded';
  readonly onStop: (stop: 'rest' | 'expanded') => void;
  readonly labels: { readonly expand: string; readonly collapse: string; readonly close: string; readonly handle: string };
  readonly returnFocus: () => HTMLElement | null;
};
// with `full`, `footer` and `size` typed `never` in this arm
```

- [ ] **Step 1: Write the tests**: with `stops`, a bottom panel at 390 and 1280 px (no centred desk arm); exactly one
  drag target, the `Drawer.Handle`, with its name; Expand at rest, Collapse expanded, then Close, in that focus order;
  `onStop` from each; the panel's height style for each stop; `repositionInputs` off; at close, focus to `returnFocus()`
  when it is connected, else the Sheet's default. Run. Expected: FAIL.
- [ ] **Step 2: Implement**, per Task 2.0's answer. Run. Expected: PASS.
- [ ] **Step 3: Run every existing Sheet file unchanged**: `sheet-focus`, `sheet-footer`, `sheet-full-chrome`,
  `sheet-handle-only`, `sheet-keyboard-once`, `sheet-motion`, `sheet-ring-room`, `sheet-trap-hide`, `sheet-desktop-arm`,
  `sheet.test-d.tsx` (the typecheck), and `ui`'s own `npm test` (`tsc --noEmit`). Expected: PASS.
- [ ] **Step 4: Commit.**

### Task 2.4: The drawer

**Files:**
- Create: `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/src/docs/docsDrawer.css`,
  `pwa/test/docs-drawer.test.tsx`

**Interfaces:** Produces `DocsDrawer(p: { open: { href: string; opener: HTMLElement | null } | null; onClose(): void;
fallbackFocus: () => HTMLElement | null })`. It renders the `stops` Sheet, marked `data-docs-drawer`, holding one
`DocsScreen` (unkeyed for the drawer's life) under `DocsHostContext` with the drawer adapter. The stop starts at `rest`
on every open. Escape (`onEscapeKeyDown`) closes an open figure first (spec §6.1).

- [ ] **Step 1: Write the tests**: opens at the given address and fragment; a `DocLink` inside it follows in the drawer
  (the session's `location` unchanged); Open in browser's address is the drawer's document, query and explicit place;
  no reader-mode action in its head and `readerModeHandle()` stays `null`; a Share sheet opened from its head portals to
  the body, not inside the drawer; Escape with a figure reported open closes the figure, the next closes the drawer;
  close calls `onClose` and focus goes to the opener, or to `fallbackFocus()` when the opener is gone; a failure page and
  its Retry; an `auth` answer, then a regained sign-in, re-reads. Run. Expected: FAIL.
- [ ] **Step 2: Implement.** `docsDrawer.css` sizes the reader under `.docs-drawer` (spec §5.3) and is imported by
  `DocsDrawer.tsx`. Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 2.5: The opener and the link seam

**Files:**
- Create: `pwa/src/session/docsDrawerOpener.ts`, `pwa/src/lib/plainActivation.ts`, `pwa/test/docs-drawer-seam.test.tsx`
- Modify: `pwa/src/lib/useTabLink.ts`, `pwa/src/screens/SessionScreen.tsx`, `pwa/src/command/useShortcuts.ts`,
  `pwa/test/chat-links.test.tsx`

**Interfaces:** Produces `DocsDrawerOpenerContext: React.Context<((href: string, opener: HTMLElement | null) => void) |
null>` and `isPlainActivation(e: MouseEvent): boolean` (button 0, no modifier). `useTabLink`'s click: under a
`DocsHostContext`, `host.follow`; else under an opener with `isDocsHref(href)`, a plain activation opens the drawer with
`e.currentTarget`; else `inAppClick` as today. `SessionScreen` holds the drawer state, provides the opener, mounts
`DocsDrawer` beside `TerminalDrawer`, and makes its `.chat` root focusable (`tabIndex={-1}`, named by the session's
title) as the fallback focus. `useShortcuts` does nothing on Ctrl or Cmd+K while an open `[data-docs-drawer]` dialog
stands (the default of Waiting on you item 2; if the operator chose the palette, this edit is dropped).

- [ ] **Step 1: Write the tests**: in a session screen, a document reference, its user-message form and a written
  root-relative link each open the drawer on a plain click and on Enter; a Ctrl, Cmd, Shift, Alt and middle click each
  do nothing of ours and are not prevented; a link to a run page moves the tab as today; outside a session (a fleet
  screen, the Docs page) the same link moves the tab as today; inside the drawer a document link follows in the drawer;
  Ctrl+K with the drawer open opens no palette, and with it closed opens the palette; Escape with the drawer open never
  interrupts the session's turn. Update `chat-links.test.tsx`'s cases that pinned a plain click's `navigate` in a
  session. Run. Expected: FAIL on every new case.
- [ ] **Step 2: Implement.** Run. Expected: PASS. Mutate: drop the host-first order in `useTabLink` (the opener first);
  expected FAIL on "inside the drawer a document link follows in the drawer"; restore.
- [ ] **Step 3: Run unchanged**: `session-flows`, `session-actions-sheet`, `docs-tab-links`, `docs-own-tab`,
  `command-layer`, `ask-shortcuts`, `fleet-characterization`, `instrument-shell`, and the typecheck. Expected: PASS.
- [ ] **Step 4: Commit.**

### Task 2.6: The browser proof

**Files:**
- Create: `pwa/browser/docs-drawer.browser.test.ts`
- Modify: `pwa/browser/chat-links.browser.test.ts`

- [ ] **Step 1: Write the cases**, at 390 and 1280 px, both skins: a document reference opens the drawer at the session's
  branch and the link's fragment; a written root-relative link at its explicit ref and fragment; before opening and after
  closing, `location.href`, `history.length` and `history.state` are equal, and so are the `chat-scroller`'s
  `scrollTop`, `window.scrollY` and the composer's text; mounting, a jump, a Back inside the frame, a figure opened and
  closed and a link followed inside the drawer add no history entry and move neither scroll; the panel's height at rest
  is 66 % of the viewport (±2 px) and expanded reaches `--safe-top` plus `--sp-6`; Expand, Collapse and Close by
  keyboard; a mouse drag on the handle moves between stops and a drag on the head does not; a touch drag (`touchscreen`)
  on the handle; a scroll and a text selection in the document leave the stop unchanged; Escape's order (a Share sheet,
  then the drawer); focus back on the link; Open in browser opens one page whose first address is the drawer's document
  and place; a Share sheet's panel is laid out over the viewport, not inside the drawer; a Ctrl click and a middle click
  on the reference are still the browser's. In `chat-links.browser.test.ts`, the case that pinned "the same tab, the
  document at the session's branch" now pins the drawer and an unmoved tab.
- [ ] **Step 2: Run it.** Expected: PASS. Mutate: make the drawer adapter's `follow` call `navigate`; expected FAIL on the
  history-unchanged assertions; restore.
- [ ] **Step 3: Commit.**

### Task 2.7: Whole suites and the hand-off

- [ ] **Step 1:** The pwa jsdom suite, `ui`'s `npm test`, then the whole browser suite as 16 shards. Expected: PASS.
- [ ] **Step 2:** The task note (Task 2.0's reading, every red, every mutant, the suite runs, the device items for the
  coordinator to raise). Commit, push once, open the PR as a draft, wait for its fast run, send wave-done.

---

## Build wave 3: the remaining ways in

**Files to claim:** `pwa/src/lib/sameOriginDocs.ts` (new), `pwa/test/same-origin-docs.test.ts` (new),
`pwa/src/lib/markdown.tsx`, `pwa/src/session/MessageBubble.tsx`, `pwa/src/lib/useTabLink.ts`,
`pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/test/chat-links.test.tsx`,
`pwa/test/session-flows.test.tsx`, `pwa/test/docs-drawer.test.tsx`, `pwa/browser/docs-drawer.browser.test.ts`, and the
task note `x6-n2-entries.md` (new).

**Browser files:** changes `pwa/browser/docs-drawer.browser.test.ts` (wave 2's). Runs `chat-links.browser.test.ts`
unchanged.

### Task 3.1: Absolute links to this origin's Docs (L4)

**Files:**
- Create: `pwa/src/lib/sameOriginDocs.ts`, `pwa/test/same-origin-docs.test.ts`
- Modify: `pwa/src/lib/markdown.tsx` (`CHAT_COMPONENTS`'s `a` arm), `pwa/src/session/MessageBubble.tsx` (`linkify`),
  `pwa/test/chat-links.test.tsx`

**Interfaces:** Produces `sameOriginDocsHref(text: string, origin: string): string | null`: the root-relative address
(path, query, fragment) when `text` parses as an absolute `http:` or `https:` URL whose origin equals `origin` and whose
path `isDocsHref` accepts; else `null`. No user info, no other port, no other scheme.

- [ ] **Step 1: Write the tests**: this origin's Docs page with a query and a fragment; this origin's non-Docs page
  (`null`); another origin's Docs-shaped path (`null`); a different port, scheme or user info (`null`); a protocol-relative
  form (`null`). In `chat-links.test.tsx`: such a link, written as Markdown and bare, opens the drawer on a plain click in
  a session and moves the tab outside one; a modified click is the browser's; another origin's link still opens through
  `openExternal`. Run. Expected: FAIL.
- [ ] **Step 2: Implement**, calling `sameOriginDocsHref(href, location.origin)` before `routedHref`'s external fallback
  in both places. Run. Expected: PASS.
- [ ] **Step 3: Commit.**

### Task 3.2: The session menu's item and the palette's command (L5, L6)

**Files:**
- Modify: `pwa/src/lib/useTabLink.ts` (`useFollowLink` consults the opener after the host), `pwa/test/session-flows.test.tsx`

- [ ] **Step 1: Write the tests**: in a session, the menu's Docs item (a plain click) and the palette's "Open this
  session's docs" open the drawer at `sessionDocsHref`'s address and leave the tab; a modified click on the menu item is
  the browser's; the fleet's action sheet's Docs row still moves the tab. Run. Expected: FAIL.
- [ ] **Step 2: Implement.** Run. Expected: PASS. Run `command-layer`, `session-actions-sheet` unchanged.
- [ ] **Step 3: Commit.**

### Task 3.3: Previous (only if the operator kept the default)

**Files:**
- Modify: `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/docsDrawerWords.ts`, `pwa/test/docs-drawer.test.tsx`

- [ ] **Step 1: Write the tests**: no Previous on open; after a link followed inside the drawer, Previous returns to the
  first document and its place, and disappears; it never changes `history.length`. Run. Expected: FAIL.
- [ ] **Step 2: Implement** with the adapter's `canGoBack` and `goBack`. Run. Expected: PASS. Commit.

### Task 3.4: The browser proof and the hand-off

- [ ] **Step 1:** Add to `docs-drawer.browser.test.ts`: a pasted absolute link and a root-relative one, each plain and
  Ctrl-clicked; another origin's link opens one new page; the menu item and the palette command; Previous (if built).
  Run. Expected: PASS.
- [ ] **Step 2:** The pwa jsdom suite, then the whole browser suite as 16 shards. Expected: PASS.
- [ ] **Step 3:** The task note. Commit, push once, open the PR as a draft, wait for its fast run, send wave-done.

## Deviations found

None. No number was issued for this plan, and none is used.
