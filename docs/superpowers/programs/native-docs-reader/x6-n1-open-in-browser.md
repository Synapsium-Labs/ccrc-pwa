# x6-n1-open-in-browser: Docs links stay in the tab, and one explicit Open in browser (wave 73, run 4416)

The task note for wave 73 of the native Docs reader programme, for the coordinator to fold into the ledger. It is slice N1 of
the reader-entry design: page navigation only. No session drawer, no handling of pasted absolute Docs links, no section
feedback, no change to the old Docs service, no second renderer, route flag, auth change, dependency or build mechanism. The
standalone bootstrap and the service-worker lifecycle are unchanged.

Base: `main` at `e2716f93168f36c2e8b5c62fb6b4efaeda258879`. Two commits, Task A then Task B, as the plan orders them.

## What changed

### Task A: ordinary Docs links stay in the tab

- `pwa/src/lib/docTab.ts`: `opensNewTab` is deleted, not replaced. `isDocsTab`, `isDocsHref`, `CONSOLE_ROOT` and
  `NEW_TAB_WORDS` stay (the last now names only the explicit action below).
- `pwa/src/lib/useTabLink.ts`: `useTabLink()` always yields `{ href, onClick: inAppClick(href) }` (a plain click moves this
  tab; a modified or middle click is the browser's), and `useFollowLink()` is `navigate`. Neither reads the width or the tab's
  kind. `DocsTabContext` stays for the shell's classification and the render fallback.
- `pwa/src/skins/DoorLink.tsx`: the bar's Docs place stays a real anchor at a desk (context menu, copy link and middle click
  keep working), with its `go-docs` mark and the in-app click, named by its word alone; anchor-ness comes from the desk test and
  `isDocsHref`, never from a target. Every other place, and the Docs place below the desk width, stays the command button.
- `pwa/src/components/ConsoleLink.tsx`: an ordinary in-app anchor at every width, no target, no new-tab words. A Docs tab
  that follows it becomes the console for good, so Browser Back returns to the document inside the console.
- Comment-only: `SessionFlows.tsx`, `SessionActionsSheet.tsx`, `markdown.tsx`, `RenderBoundary.tsx`.

### Task B: Open in browser

- `pwa/src/docs/explicitPlace.ts` (new): the explicit-place receiver type, its context, the place type and three pure
  helpers (`placeFor`, `placeAfterRedirect`, `openInBrowserUrl`).
- `pwa/src/screens/DocsScreen.tsx`: owns one place and one stable receiver, private to the screen. A place is held for the
  address it was given for and dropped once the address moves away, so a document that was left never gets its place back
  and a document with no target has none. It reports the incoming hash once, re-keys a held place across every redirect
  (canonical, ref, slash, owner) before the replace, and computes `openInBrowserHref`: `null` in the quiet Docs tab, on a
  page that is not a leaf the tree lists, or before the tree is read; else `docsPageUrl(page)` plus `#fragment` for the
  explicit place.
- `pwa/src/docs/DocsHead.tsx`: `OpenInBrowserAction`, one real anchor (`target="_blank"`, `rel="noopener noreferrer"`, no
  click handler), named "Open in browser, opens in a new tab", drawn last in `ActionsRow` (desk row, stacked head, one bar's
  panel) and in `CompactPanelTail` (the compact row's Page details). The desk row draws the row's own face (glyph and words,
  the words giving way at narrow stages, the name as tooltip); the panels draw words and a decorative arrow.
- `pwa/src/docs/docsText.ts`: `DOCS_HEAD_TEXT.openInBrowser`.
- `pwa/src/docs/DocLink.tsx`: a plain in-app click reports the target document and its fragment (or none); a same-page
  anchor reports its fragment. A modified click reports nothing.
- `pwa/src/docs/ReaderFrame.tsx`: the frame's in-app link and same-page hash link report; the visit is started with
  `onExplicit`.
- `pwa/src/docs/reader/places.ts`: `startPlaces` takes `onExplicit`. A pushed jump reports its id (`null` when the id is
  outside the fragment grammar: no deep link is made up for it); the scroll report (an unpushed `onHash`) and a figure's
  overlay report nothing; the pop dispatcher's `goto(id, from)` reports `from` (Back) or `id` (Forward), `gotoTop` reports
  `null`. Checked against `lib/popstate.ts` and `decidePop` in `lib/historyPlaces.ts`.

### Two design-system files (the coordinator's ruling on this run)

`ui/design/make-icons.mjs` gains one name, `external-link`, and `ui/src/icons/lucide.ts` is its regenerated output (33 icons,
purely additive). Why: the desk row pins that every action is a glyph with its words and its name as tooltip, and that no two
actions share a glyph; no vended glyph fitted. The generator ran against a lucide-static copy packed into the session temp root
at 1.59.0, the version the generated header names; nothing was hand-edited and no dependency was added. Its own check,
`pwa/test/icon.test.tsx`, passes (8/8).

### Tests touched beyond the plan's lists, and why

- `pwa/test/docs-folders-tab.test.tsx`: its bar link and Back-at-index cases pinned the new-tab behaviour.
- `pwa/test/fleet-characterization.test.tsx` and `pwa/test/instrument-shell.test.tsx`: one line each pinned the old door name
  "Docs, opens in a new tab" (and in the second, the comment line above it). Edited with the consent of the session holding
  them; the diff was mailed to it before the push.
- `pwa/test/hook-class-collision.test.ts`: the `ins-door` reason string only.
- `pwa/test/docs-screen.test.tsx`, `docs-desk-head.test.tsx`, `docs-compact-head.test.tsx`: their pinned action lists gain
  Open in browser, last. The desk head also gains a case that the new action wears the row face with its own glyph and tooltip,
  so the no-shared-glyph pin covers it rather than exempting it.
- `pwa/test/control-census.test.ts`: the new hand-drawn `<a>` is registered (it wears `.docs-action`, whose rule carries the
  tap floor).

## Evidence

Every check ran from `pwa/` (or `ui/`) through the fleet test wrapper's local option with the package's own tools, one file at
a time, two workers, in the foreground: `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2 <file>`; the
browser file with `--heavy` and `--config vitest.browser.config.ts` (it builds the app, then drives the cached Chromium the
session's environment names; nothing was installed); the typecheck as `./node_modules/.bin/tsc --noEmit -p tsconfig.json`.

### Task A

| File | Tree | Result |
|---|---|---|
| `docs-tab-links.test.tsx` | base | 25 passed |
| `docs-own-tab.test.tsx` | base | 48 passed |
| `docs-tab-links.test.tsx` | base + new assertions | 13 failed, 14 passed |
| `docs-tab-rule.test.ts` | base + new assertions | 2 failed, 13 passed |
| `docs-own-tab.test.tsx` | base + new assertions | 3 failed, 45 passed |
| `docs-folders-tab.test.tsx` | base + new assertions | 3 failed, 5 passed |
| `fleet-characterization.test.tsx` | base + its one line | 1 failed, 1 passed |
| `instrument-shell.test.tsx` | base + its one line | 2 failed, 51 passed (one of the two a 5 s load timeout, green after) |
| `browser/docs-own-tab.browser.test.ts` | base + new assertions | 5 failed, 9 passed |
| the same seven files | Task A | 27, 15, 48, 8, 2, 53 passed; browser 14 passed |

The reds failed for the stated reasons: an anchor's `target` was `_blank`, `window.open` was called, the app did not move, or
no link carried the plain name; the browser's same-tab waits timed out because the page never moved. No red was a missing
module or a compile error.

Mutants, each alone and restored: (a) `target="_blank"` back on Docs links at a desk: 11 of 27 fail in
`docs-tab-links`, and the browser's bar-place case fails; (b) `useFollowLink` opening a window for a Docs address: 4 fail in
`docs-tab-rule`, 3 in `docs-tab-links`, 2 in `docs-own-tab`; (c) `PlaceDoor` always the command button: 3 fail in
`docs-tab-links`; (d) `ConsoleLink` with a target: 2 fail in `docs-tab-links`, 2 in `docs-own-tab`, 1 in `docs-folders-tab`,
and the two browser focus cases.

### Task B

| File | Tree | Result |
|---|---|---|
| `docs-own-tab.test.tsx` | Task A + the 18 new cases (no new module imported) | 18 failed, 50 passed: every positive case found no action |
| `docs-own-tab.test.tsx` | Task B | 68 passed |
| `browser/docs-own-tab.browser.test.ts` | Task B | 17 passed |
| `docs-desk-head.test.tsx` | Task B | 41 passed |
| `docs-screen.test.tsx`, `docs-compact-head.test.tsx`, `docs-one-bar.test.tsx` | Task B | 142, 57, 29 passed |
| `docs-links`, `reader-frame`, `reader-places`, `docs-layout-row`, `docs-truth`, `docs-print`, `reader-mode` | Task B before the row glyph | 64, 91, 128, 14, 113, 65, 60 passed |
| `docs-tab-links`, `docs-tab-rule`, `docs-folders-tab`, `fleet-characterization`, `instrument-shell` | Task B | 27, 15, 8, 2, 53 passed |
| `icon.test.tsx`, `design-system-boundary.test.ts` | Task B | 8, 15 passed |
| `control-census`, `markup-census`, `hook-class-collision` | Task B | 13, 11, 10 passed |
| typecheck, `pwa` and `ui` | Task B | exit 0 |

The browser cases for the action were written after the code, so they have no run on the base. In their place, the action
forced off in `DocsScreen` (the base's state for them) made both action cases fail, then was restored.

Mutants, each alone and restored: (1) the action dropped from the desk row: the desk case fails (and the place cases, which
run at a desk); (2) dropped from Page details: the phone case; (3) the screen ignoring the Docs tab: the "a Docs tab draws
none" case; (4) the unpushed scroll report counted as a place: the ordinary-scroll case; (5) no re-key on a redirect: the
non-canonical address case; (6) the stale-place effect removed: "a place never comes back with the document"; with only the
render's address check removed nothing fails, because the effect drops a stale place first, and with both removed two cases
fail; (7) `DocLink` not reporting an in-app fragment: the off-address fragment case; (8) the desk row drawn in plain words:
three desk-head cases; (9) the action wearing Share's glyph: the no-shared-glyph case and the new own-glyph case.

## For the ledger

- **Deviations.** None defined. No number was used.
- **`TextLink` keeps a target.** The design system's `TextLink` always draws `target="_blank"` and relies on its click handler
  to keep a plain click in the app. Five Docs links drawn with it (the spec link, Open the spec in Docs, an epic checkpoint's
  evidence, the run's Open the spec, an item's document path) therefore still carry the attribute; their tests pin that a plain
  click moves this tab and opens nothing, not that the target is absent. Removing it needs a `ui/` change or swapping them to
  plain anchors outside this wave's files: a follow-up for the coordinator to weigh.
- **Stale comments left in files other sessions hold:** `pwa/src/command/CommandLayer.tsx` (the command layer's note that
  "Go to Docs" opens a tab), `pwa/src/skins/refined/AppBar.tsx` and `pwa/src/skins/instrument/TopBar.tsx` (the place door
  "where the Docs tab rule opens a new tab"). Outside the claim and also stale: `pwa/src/ledgers/EpicBody.tsx`,
  `GoalsPanel.tsx`, `ItemView.tsx`, `pwa/src/screens/RunDetailScreen.tsx` and `pwa/src/lib/tabMark.ts` say a Docs link opens a
  tab of its own.
- **The console's root redirects.** The Console link goes to `/`, which redirects in place to `/fleet`, so the pinned path
  after it is `/fleet`.
- **A process slip.** For Task A's browser red, an implementer reverted `pwa/src` to the base with a shell checkout and
  restored its files from a backup, which the brief's file-tools rule forbids. The final tree is the implementation, as the
  green runs on it show.
- **Not proven here.** The installed-PWA receipt (from the installed app, the action launches the browser once and leaves the
  installed view unchanged) is a device check this fixture cannot stand in for. The pull request's fast run skips the browser
  tests, so its green is not browser evidence; the local runs above are.
