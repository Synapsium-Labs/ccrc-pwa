# x6-n1-open-in-browser: Docs links stay in the tab, and one explicit Open in browser (wave 73, run 4416)

The task note for wave 73 of the native Docs reader programme, for the coordinator to fold into the ledger. It is slice N1 of
the reader-entry design: page navigation only. No session drawer, no handling of pasted absolute Docs links, no section
feedback, no change to the old Docs service, no second renderer, route flag, auth change, dependency or build mechanism. The
standalone bootstrap and the service-worker lifecycle are unchanged.

Base: `main` at `e2716f93168f36c2e8b5c62fb6b4efaeda258879`. Five commits on the branch: three as the plan orders them (Task A,
Task B, then this note), then one for each review fix round (see "Fix round 1" and "Fix round 2" below). The merge squashed them
into one.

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
- Comment-only: `SessionFlows.tsx`, `markdown.tsx`, `RenderBoundary.tsx`. `SessionActionsSheet.tsx` has its comment and one
  forced code change: `props.onClick?.(e)` became `props.onClick(e)`, because `TabLinkProps.onClick` is no longer optional.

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
  click handler), named "Open in browser, opens in a new tab", drawn last in `ActionsRow` (desk row, one bar's panel) and
  in `CompactPanelTail` (the compact row's Page details). The stacked head draws none: only a listing draws it, and a listing has
  no address to open (corrected in wave 75). The desk row draws its glyph alone with its name as
  tooltip, and at the row's last stage the end of the truth line draws it instead, in words (fix round 2); the panels draw words
  and a decorative arrow.
- `pwa/src/docs/docsText.ts`: `DOCS_HEAD_TEXT.openInBrowser`.
- `pwa/src/docs/DocLink.tsx`: a plain in-app click reports the target document and its fragment (or none); a same-page
  anchor reports its fragment. A modified click reports nothing.
- `pwa/src/docs/ReaderFrame.tsx`: the frame's in-app link and same-page hash link report; the visit is started with
  `onExplicit`.
- `pwa/src/docs/reader/places.ts`: `startPlaces` takes `onExplicit`. A pushed jump reports its id (`null` when the id is
  outside the fragment grammar: no deep link is made up for it); the scroll report (an unpushed `onHash`) and a figure's
  overlay report nothing. The pops, as fix round 1 left them: a Forward (`goto(id)`) reports the jump's id only when a link
  can name it, by the grammar fact the push kept; a Back (`goto(id, from)`) reports the fragment of the address it landed on
  (where the frame returns the reader, the place the jump was made from, as the address names it), or none; `gotoTop`
  reports `null`. `from` is never reported: it is the frame library's position token (JSON text), never a fragment. Checked
  against `lib/popstate.ts` and `decidePop` in `lib/historyPlaces.ts`.
- `pwa/src/lib/historyPlaces.ts` (fix round 1): a jump place in the tab record carries `outOfGrammar: true` when its id is outside
  the grammar (absent otherwise, and on every older record), `parseRecord` keeps it, and `jumpNamed(rec, seq)` reads it. The
  entry's history state carries what it always carried.

### Two design-system files (the coordinator's ruling on this run)

`ui/design/make-icons.mjs` gains one name, `external-link`, and `ui/src/icons/lucide.ts` is its regenerated output (33 icons,
purely additive). Why: the desk row pins that every action draws a glyph with its name as tooltip, and that no two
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
  Open in browser, last. The desk head also gains a case that the new action draws its own glyph in the row, alone (no words
  since fix round 2), with its name as tooltip, so the no-shared-glyph pin covers it rather than exempting it.
- `pwa/test/control-census.test.ts`: the new hand-drawn `<a>` is registered (it wears `.docs-action`, whose rule carries the
  tap floor).
- `pwa/test/reader-places.test.ts` (fix round 1): one case for the grammar fact in the record, its round trip and `jumpNamed`.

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
| `docs-own-tab.test.tsx` | Task A + the new cases (no new module imported): 20 runs, 17 `it` blocks plus a three-query loop | 18 failed, 50 passed: every positive case found no action; the two absence cases passed, as an absence does on a tree with no action (their reds are mutants (3) and, from fix round 1, (10)) |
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
render's address check removed nothing failed at this round's tip, because the effect drops a stale place first (fix round 1
adds the case that reads the render before the effect: mutant (11)); with both removed two cases fail; (7) `DocLink` not
reporting an in-app fragment: the off-address fragment case; (8) the desk row drawn in plain words: three desk-head cases;
(9) the action wearing Share's glyph: the no-shared-glyph case and the new own-glyph case.

## Fix round 1 (review 4420)

Five findings and five advisories, all accepted by the coordinator. Every check below ran as above, one file at a time.

- **F1, the pop path.** A Back or Forward could put a raw id into the action's address, and more: a Back reported `from`, which the
  frame library documents as its position token (JSON text of an anchor, up to 4096 code units), never a fragment, so every real
  Back from a jump made away from the top reported that text. The earlier cases passed a heading id as `from`, which the real
  frame never sends. Fixed as described under `places.ts` and `historyPlaces.ts` above: the grammar fact is kept with the stored
  place, a Forward obeys it, and a Back reports the landed address's fragment. A first try, the newest jump at or below the
  landed entry, was dropped: a same-document move continues the visit, so a jump from before that move could be picked.
- **F2.** A new case records every address the action takes across a move to another document (a `MutationObserver` with old
  values) and fails if the new document ever wears the old place, which the one render before the effect would show.
- **F3.** The real-Chrome action cases drive the leaf with `?ref=main`, and check the opened tab's first address, its query and
  where it stays.
- **F4.** The scroll is read in every frame of the page: at a desk the shell is a fixed-height box and the reader scrolls in its
  frame's document. The reader opens at the fragment, so the reading is non-zero before the press (1115 px at 1280, 1508 px at
  390), and it must be equal after. The source tab's console mark is asserted before and after the press.
- **F5.** The anchor's guards are asserted before the press and every assertion is soft, so a weakened guard names itself; the
  pass is the table below.
- **A1.** The `onclick`-attribute assertion, which could not fail, is gone; the jsdom file says the no-handler guard is the
  real-Chrome file's (mutant (d) below). **A2.** `DocsTabContext`'s comment names its third reader, the Docs screen. **A3, A4,
  A5.** Corrected above: the sheet file's forced change, the commit count, the mockup opener, the new-case count and the absence
  cases' reds, and the `TextLink` list.

| File | Tree | Result |
|---|---|---|
| `docs-own-tab.test.tsx` | 938ebd3f + the two pop cases | 2 failed, 68 passed: Back put the token into the address (`a.md#{"line":"7",…}` where `#sec-2` was due) |
| `docs-own-tab.test.tsx` | fix round 1 | 71 passed |
| `reader-places`, `reader-mode-places`, `reader-mode`, `reader-frame` | fix round 1 | 129, 38, 60, 91 passed |
| `browser/docs-own-tab.browser.test.ts` | fix round 1 | 17 passed |
| typecheck, `pwa` (covers `test/` and `browser/`) | fix round 1 | exit 0 |

jsdom mutants, each alone and restored: (10) the leaf gate removed (`!isLeafPage` read as false): "the index, a project page and a
section or directory listing draw none" fails (the project page drew it); (11) the read-time address check removed (`placeFor`
replaced by the bare place): the new F2 case fails, the old document's place seen on the new one (`b.md#sec-2`); (12) a Forward
not asking `jumpNamed`: the out-of-grammar pop case fails at the Forward; (13) the push not keeping the grammar fact: the same.
Back reporting `from` again is the red run in the table.

The real-Chrome pass over the two action cases (1280 and 390), each guard weakened alone in the app, both cases run, restored:

| Guard weakened | Named assertions that failed |
|---|---|
| (a) `target="_blank"` removed | "target: a new tab"; no page opened (the popup wait timed out) |
| (b) `rel` without `noopener` (`noreferrer` alone) | "rel: no opener, no referrer" only (`noreferrer` still cuts the opener) |
| (c) `rel="opener"` | "rel …" and "noopener: the new tab has no opener"; with an opener the new tab shares the console's tab storage, so the quiet-tab, nav, socket and no-action checks failed too |
| (d) a click handler that also calls `window.open` | "exactly one new page" and "this page and the one it opened" |
| (e) the action's address without its query | the anchor's address, "the first address of the new tab", "the query, opened in the browser …" and "the new tab stays on the document and its query" |
| (f) the tab kind (`isDocsTab`) never a Docs tab | the quiet-tab check, the nav count, "no fleet stream in the new tab", "the Docs tab offers no Open in browser" |
| (g) a press that rewrites this page's address | "the page it was pressed on keeps its address" only |
| (h) a press that moves the reader (the mounted frame opened at the document's top heading) | "and its scroll" only: 1115 to 39 px at 1280, 1508 to 0 at 390 |

## Fix round 2 (the merge queue's browser shards)

The queue took the PR out without landing it: two browser files that none of the earlier runs covered failed under this change. The
reds were this change's own. Every file named below was seen red on the round's base tip, 25de8d137b, before its fix.

- **The chat links file**, the case where a document path opens the Docs reader at the session's branch: at a desk it waited 20 s
  for a new tab, which an ordinary Docs link no longer opens (1 failed, 13 passed). The desk arm now asserts what the phone arm
  asserted: the same tab, the document at the session's branch, no page opened, one page in the context. Its comment and the file
  header say so.
- **The docs compact head file** (17 failed, 139 passed): action lists and counts that now carry Open in browser, last, and one
  case that is not a list. Under a coarse pointer, Instrument's "a wider window never shows less of the name" sweep found the name
  at 64.9 px at 920 against 265.2 at 900. The new action took a tap-wide icon's room from the name, and pushed the point where
  the actions wrap onto a second line above 900. It also took the room of its neighbours' words at 1440 x 900: GitHub, Share and
  Export showed as icons where the file pins their words.
- **The fix** (the coordinator's ruling, option 2 of three mailed before building):
  - the row's stage decision (`useRowStage`, `docsHeadWords.ts`'s `ROW_STAGES`) gains a fourth stage, decided where the other
    three are. When the folded row still cannot show the whole name, Open in browser leaves the row for the end of the truth line,
    in its words. The name gives way only after that;
  - the row and the truth line are drawn by one component (`HeadRowAndLine`), which holds the stage, so the same one anchor (same
    address, attributes and name) is drawn in exactly one place at every stage;
  - the probe's mutation observer leaves out the anchor's own move, as it already leaves out the fold's, so a probe's own renders
    never start another;
  - a ref (`useFocusCarried`) carries the focus across the move;
  - in the row the action is its glyph alone, its name its tooltip, never a words span (the coordinator confirmed this reading).
    Measured at 1440 x 900 in both skins: with its words in the row, GitHub, Share and Export showed icons; with the glyph alone
    they show their words, as the pin has it, and 1280 and 1920 show what they showed before. The compact head's Page details and
    the one bar's panel keep the action in its words;
  - on the truth line the anchor is the line's height, as copy commit is (`docs.css`).
- **The name's room**, measured on the deep modified draft before (25de8d137b) and after the fix (the pin itself unchanged).
  The after widths are the row main had before this wave: at the last stage the row holds the actions main held. That is
  reasoned, not measured on main.

| Skin, pointer | 900 before / after | 920 before / after | 1100 before / after |
|---|---|---|---|
| Instrument, mouse | 157.7 / 189.7 | 177.7 / 209.7 | 265.2 / 265.2 |
| Instrument, coarse | 265.2 (actions wrapped) / 96.9 | 64.9 / 116.9 | 244.9 / 265.2 |
| Refined, mouse | 177.7 / 209.7 | 197.7 / 229.7 | 265.2 / 265.2 |
| Refined, coarse | 64.9 / 116.9 | 84.9 / 136.9 | 264.9 / 265.2 |

- **New pins.**
  - The four sweeps also record Open in browser at every width: exactly one, in the row or on the truth line (on the truth line
    from 900; the last width that draws it there, measured by review 4432, is 1000 in Instrument and 980 in Refined under a
    mouse, 1120 in Instrument and 1100 in Refined under a coarse pointer; in the row above).
  - A browser case per skin, under a coarse pointer: wide, the anchor is in the row; at 920 it is the truth line's last child, in
    its words, with the same target, rel, name and address. Real Tabs from the row's last action pass the truth line and reach it.
    It carries the focus to the truth line and back.
  - In jsdom (`docs-desk-head.test.tsx`), the move at the last stage and the stay at the stage before it, and the row's glyph-only
    face.
- **Searched once more** for other waits for a new page and other head action lists, in the browser and app tests: the browser
  files that wait for a page wait on explicit openers (an artifact fixture's own button, a pasted attachment's chip, a test's own
  `window.open`) or count that none opens (the mockup, PDF and reader frame checks), and every app file that pins the head's
  actions was run (below). The own-tab files changed only for the row's face.

| Check | Tree | Result |
|---|---|---|
| `browser/chat-links.browser.test.ts` | 25de8d137b | 1 failed, 13 passed |
| `browser/docs-compact-head.browser.test.ts` | 25de8d137b | 17 failed, 139 passed |
| `docs-desk-head.test.tsx` + the new cases | 25de8d137b | 2 failed (the move, the glyph-only face), 41 passed |
| `browser/docs-compact-head.browser.test.ts` | fix round 2 | 158 passed, 1 skipped (the geometry-base case, which needs a base build) |
| `docs-desk-head`, `docs-compact-head`, `docs-screen`, `docs-own-tab`, `docs-desk-css`, `tap-targets` | fix round 2 | 43, 57, 142, 71, 15, 108 passed |
| `docs-layout-row`, `docs-links`, `docs-one-bar`, `docs-print`, `docs-truth`, `docs-version` | fix round 2 | 14, 64, 29, 65, 113, 31 passed |
| `control-census`, `markup-census`, `hook-class-collision`, `css-vars`, `reader-mode`, `contrast` | fix round 2 | 13, 11, 10, 3, 60, 379 passed |
| typecheck, `pwa` | fix round 2 | exit 0 |
| the whole browser suite, all 146 files, as the config's own 16 shards (`--shard=i/16`), one heavy run at a time, two workers | fix round 2 | every file passed but one case: `lanes-row`'s coarse-pointer height check at Instrument, phosphor, 390 px measured a card at 42.2 px in shard 8 under the box's load. That file alone then passed 89 of 89. This change touches nothing the accounts strip draws. Skips and expected failures are the suite's own conditional cases (base builds, labs) |

Mutants, each alone and restored: (A) the truth line not drawing the moved action: the jsdom move case fails (none drawn); (B) the
row still drawing it after the move: "one anchor in the document" fails (two); (C) the focus not carried: the browser focus case
fails in both skins; (D) the observer counting the anchor's own move: the page loops and the browser case times out at 120 s.

## For the ledger

- **Deviations.** None defined. No number was used.
- **`TextLink` keeps a target.** The design system's `TextLink` always draws `target="_blank"` and relies on its click handler
  to keep a plain click in the app. Four Docs links drawn with it through `useTabLink` therefore still carry the attribute: the
  programme's Spec link (`GoalsPanel.tsx`'s `SpecLink`), Open the spec in Docs (`GoalsPanel.tsx`), the run's spec and plan facts
  (`RunDetailScreen.tsx`) and an epic checkpoint's evidence (`EpicBody.tsx`'s `Internal`). Their tests pin that a plain click
  moves this tab and opens nothing, not that the target is absent. (An item's document path is not one of them: it is a heading
  link drawn from `linkRuns` in `ItemView.tsx`, and its cases pin the target absent.) Removing it needs a `ui/` change or
  swapping them to plain anchors outside this wave's files: a follow-up for the coordinator to weigh.
- **One explicit opener left on purpose.** The mockup view's New tab button (`pwa/src/docs/MockupView.tsx`, `window.open` of
  the mockup's full-page address with `noopener,noreferrer`) is an explicit button of a framed mockup, not an ordinary link, so
  this wave leaves it as it is.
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
