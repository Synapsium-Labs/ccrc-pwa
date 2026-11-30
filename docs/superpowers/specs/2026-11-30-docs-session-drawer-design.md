# Native Docs reader: the session document drawer

**Spec** · 2026-11-30 · Status: Draft, for review (native Docs reader wave 76, run 4461) · Owner: the operator · Linear: none · Related: docs/superpowers/plans/2026-11-30-docs-session-drawer.md, docs/superpowers/programs/native-docs-reader/x6-n1-open-in-browser.md, docs/superpowers/specs/2026-11-20-native-docs-reader-mode-design.md, docs/superpowers/programs/native-docs-reader.md

## In short

- **What this is.** Your request: a document link inside a session opens the document in a drawer that you pull up and down over the session, instead of leaving the session. Its first slice is on `main` (#3877): Docs links stay in the tab, and the reader's head has one explicit **Open in browser**. This spec designs the second slice, the drawer. It changes no code; the plan beside it cuts the build into three waves.
- **What the drawer is.** A plain click (or Enter) on a document link in a session opens the same Docs reader you use today, in a bottom drawer over the session. It opens at about two thirds of the height. You resize it by its handle, or with Expand and Collapse, and close it with Close, Escape or a drag down. Focus goes back to the link you came from. The session behind it keeps its address, its scroll, what you were typing and its mounted screen. A link inside the drawer's document moves the drawer, never the session. **Open in browser** in the drawer's head opens the drawer's current document and place in a new tab.
- **What is decided.** One reader, hosted twice (§4). The Docs screen gets one host seam, a port at the browser's edge. The page keeps a browser adapter that does what the reader does today, and the drawer gets a local adapter that keeps the drawer's own addresses in memory. The drawer never writes the browser's history, never registers a pop host and never offers reader mode. The drawer is one new opt-in arm of the design system's Sheet, a bottom panel at every width that drags by its handle only; no other Sheet changes (§5).
- **What changes, in order.** Build wave 1 pins today's history and anchor behaviour with characterization tests and moves every Docs call to the browser behind the host seam, with no change in behaviour. Build wave 2 brings the drawer, its local host and the one link seam, for document references and written root-relative links in the transcript. Build wave 3 brings the remaining ways in: pasted absolute links to this console, the session menu's Docs item and the palette's "Open this session's docs" (§11).
- **What you must check.** Three product choices under "Waiting on you", each with the default the build takes if you do not answer: a drawer-local Previous control, what Ctrl or Cmd+K does while the drawer is open, and whether the drawer has a third, low stop. One consequence of a decision already recorded: the drawer never touches the browser's history, so on a phone the system Back gesture leaves the session (closing the drawer with it), rather than closing only the drawer (§6.4).

## 1. Context

This section says what the drawer builds on and which decisions it takes as given. Every claim about code was read on `main` at `eb2014739d` on 2026-11-30 and is cited as `path#symbol`. Where a claim was not read in code it says so.

### 1.1 What exists

| What | Where | Fact |
|---|---|---|
| The Docs screen | `pwa/src/screens/DocsScreen.tsx#DocsScreen` | Takes `path` and `search` as props, parses them (`parseDocsPage`), fixes a non-canonical address by replace, and owns the explicit place behind **Open in browser**. The app mounts it unkeyed, so one mount is one visit. Sourced |
| The reader frame | `pwa/src/docs/ReaderFrame.tsx#ReaderFrame` | Hosts the library's sandboxed iframe (`sandbox="allow-scripts"`). The frame scrolls inside its own window; the host pane does not scroll. Sourced |
| Place history | `pwa/src/docs/reader/places.ts#startPlaces`, `pwa/src/lib/historyPlaces.ts`, `pwa/src/lib/popstate.ts` | A reader body starts a visit, stamps the entry it stands on, pushes one browser history entry per figure overlay and per pushed jump, and registers the mounted frame in the dispatcher's one host slot (`setPlaceHost`). The page's one `popstate` listener is the dispatcher's. Sourced |
| The explicit place | `pwa/src/docs/explicitPlace.ts` | Where the reader was taken (a link followed, a pushed jump, a Back or Forward to one), as opposed to where it scrolled. **Open in browser** reads it. Sourced |
| Open in browser | `pwa/src/docs/DocsHead.tsx#OpenInBrowserAction` | One real anchor, `target="_blank"`, `rel="noopener noreferrer"`, drawn in the head in every head layout. At the row's last stage it moves to the end of the truth line (`useRowStage`). Sourced |
| In-app links | `pwa/src/lib/useTabLink.ts#useTabLink`, `#useFollowLink`, `pwa/src/fleet/settingsText.ts#inAppClick` | A plain click moves this tab (`navigate`); a modified or middle click, the context menu and copy link are the browser's. Sourced |
| The Sheet | `ui/src/primitives/sheet.tsx#Sheet` | vaul 1.1.2 over a Radix modal dialog. Bottom sheet below 900 px, a centred dialog with no drag from 900 px. Drags by its handle only in the `full` arm (the terminal drawer). Sourced |
| The terminal drawer | `pwa/src/session/TerminalDrawer.tsx` | The session screen's precedent for a full-height layer over the session: a `full` Sheet, mounted as a sibling of the transcript, portalled. Sourced |

### 1.2 Already decided (the coordinator's, recorded)

These are stated here and not reopened.

| # | Decision |
|---|---|
| A1 | One reader. No iframe of the drawer's own (the reader's existing sandboxed frame is the reader, not an addition), no second renderer, no second route parser, no new router, no new dependency. |
| A2 | The drawer hosts the same reader through a local host. Mounting it, jumping inside it and opening a figure never touch the browser's history, and it registers no global pop handler. |
| A3 | One drawer, reused; no stacked readers. |
| A4 | Only plain activations of document links in a session open it. Modified clicks, middle click, the context menu and copy link stay the anchor's. |
| A5 | A fleet action with no live session keeps today's in-place reader. |
| A6 | The session keeps its address, input, scroll and mounted instance while the drawer is open. |
| A7 | The drawer opens at about two thirds of the height, resizes by its handle only, has focusable Expand, Collapse and Close controls, closes on Escape, and returns focus to the link that opened it. |
| A8 | **Open in browser** in the drawer's head opens the drawer's current document and place. |
| A9 | No other Sheet's defaults change. |

### 1.3 Words used here

| Word | Meaning |
|---|---|
| Session screen | The console's screen for one Claude Code session (`pwa/src/screens/SessionScreen.tsx#SessionScreen`): its header, the transcript, the strips and the composer. The app mounts it keyed by the session id, so another session is another mount. |
| Document link | A link whose address is a Docs reader page (`/docs/<project>/<section>/<path>`, any query), as `pwa/src/lib/docTab.ts#isDocsHref` answers it. |
| Plain activation | A primary-button click with no Ctrl, Cmd, Shift or Alt, or Enter on a focused link. |
| Host | What the Docs screen and its reader use to read their address and to move: follow a link, replace an address, write a fragment, keep places. |
| Browser host | The host the page uses: the browser's address bar and history, exactly as today. |
| Drawer host | The host the drawer uses: a small list of addresses kept in memory, private to one drawer. |
| Stop | A height the drawer rests at. |
| Rest stop | The height the drawer opens at, about two thirds of the visible height. |
| Expanded stop | The top stop: the full visible height less the top safe area and a small gap, the same top the terminal drawer has. |

## 2. What you see

This section shows the drawer at a phone width and a desk width, closed, at rest and expanded, then its stops. The sketches are text; the build's browser proof measures the real thing.

### 2.1 Phone (390 px)

```text
Closed                       At rest (opened)             Expanded
┌──────────────────────┐     ┌──────────────────────┐     ┌──────────────────────┐
│ ‹ session-a      ⋯   │     │ ░ session-a (dimmed) │     │━━━━━━━━ handle ━━━━━━│
│                      │     │ ░ transcript…        │     │ Expand  Collapse   ✕ │
│ …assistant: see      │     ├━━━━━━━ handle ━━━━━━━┤     │ ‹ specs › x-design   │
│ [docs/…/x-design.md] │     │ Expand Collapse    ✕ │     │ Page details  ⋯      │
│ …                    │     │ ‹ specs › x-design   │     │                      │
│                      │     │ Page details  ⋯      │     │ # X design           │
│                      │     │                      │     │ In short…            │
│ ┌──────────────────┐ │     │ # X design           │     │ (the reader, its     │
│ │ Message…         │ │     │ In short…            │     │  own scroll)         │
│ └──────────────────┘ │     │ (the reader)         │     │                      │
└──────────────────────┘     └──────────────────────┘     └──────────────────────┘
```
*Figure 1. The drawer on a phone. Closed, the session is as it is today. At rest the drawer covers the lower two thirds and the session shows, dimmed, above it. Expanded, the drawer reaches the top safe area. The head is the reader's compact head, as on the Docs page at this width.*

### 2.2 Desk (1280 px)

```text
Closed
┌─────────────┬────────────────────────────────────────────────────────────┐
│ Fleet       │ session-a                                          ⋯       │
│ ▸ session-a │ …assistant: see [docs/…/x-design.md]                       │
│ ▸ session-b │ …                                        [ Message…      ] │
└─────────────┴────────────────────────────────────────────────────────────┘

At rest (opened)
┌─────────────┬────────────────────────────────────────────────────────────┐
│ ░ Fleet     │ ░ session-a (dimmed)                                       │
├━━━━━━━━━━━━━┷━━━━━━━━━━━━━━━━━━━━━━━━ handle ━━━━━━━━━━━━━━━━━━━━━━━━━━━━┤
│ X design                                    Expand   Collapse   Close ✕  │
│ ‹ specs › x-design · draft · main     GitHub  Share  Export  Print  ↗    │
│              # X design                                                  │
│              In short… (the reader's text column, its own width)         │
└──────────────────────────────────────────────────────────────────────────┘

Expanded: the same panel, its top edge at the top safe area.
```
*Figure 2. The drawer at a desk. It spans the window's width, as the terminal drawer does, so the reader's width rules (which read the window's width) answer as they do on the Docs page. The head's row is the Docs page's desk row, Open in browser (↗) last.*

### 2.3 Stops and closing

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Rest: plain activation of a document link
  Rest --> Expanded: Expand, or the handle dragged up
  Expanded --> Rest: Collapse, or the handle dragged down
  Rest --> Closed: Close, Escape, or the handle dragged down past the rest stop
  Expanded --> Closed: Close or Escape
  Closed --> [*]
```
*Figure 3. The drawer's stops. Two stops and closed. Expand and Collapse are the keyboard and screen-reader way to do what the handle does. A drag down past the rest stop closes, as a sheet's drag does today. A third, low stop is a choice for you (Waiting on you, item 3).*

## 3. Where a session renders a document link, and the one seam

This section lists every place a session draws a link that leads to a Docs page, says what a plain activation does there today, and names the one seam where the drawer catches it.

### 3.1 The inventory

| # | Where | How its address is built | Plain activation today | Opens the drawer | Wave |
|---|---|---|---|---|---|
| L1 | A document reference in an assistant message: a `docs/….md` mark drawn as a chip (`pwa/src/lib/markdown.tsx#ChatRef`, then `#ChatLink`) | `pwa/src/lib/chatRefs.ts#refHref` through `pwa/src/docs/docsLinks.ts#docHref` at the session's branch (`#sessionBranchRef`) | `useTabLink`, so `navigate` in this tab | Yes, at the branch already resolved | 2 |
| L2 | The same mark in a user message (`pwa/src/session/MessageBubble.tsx#linkify`, then `ChatLink`) | As L1 | As L1 | Yes | 2 |
| L3 | A written Markdown link with a root-relative address, `[x](/docs/…)` (`pwa/src/lib/markdown.tsx#CHAT_COMPONENTS`, its `a` arm) | `pwa/src/lib/routes.ts#routedHref` | `ChatLink`'s in-app arm: `navigate` | Yes, at the explicit destination it names (ref, `at`, fragment) | 2 |
| L4 | A pasted absolute link to this console's own Docs, `https://<this origin>/docs/…`, written as a Markdown link or bare | `routedHref` refuses it (its pattern needs a leading `/`), so it is an external link | `pwa/src/lib/markdown.tsx#openExternal`: a new tab, even on a plain click; it has no modifier guard | Yes, once it is recognised as this origin's Docs address | 3 |
| L5 | The session menu's Docs item (`pwa/src/session/SessionFlows.tsx#DocsMenuItem`) | `pwa/src/docs/docsLinks.ts#sessionDocsHref`: the project's Docs page at the session's branch | Runs the `session-docs` command, which calls `useFollowLink`, so `navigate` | Yes, at that page | 3 |
| L6 | The palette's "Open this session's docs" (`pwa/src/command/commands.ts`, the `session-docs` row), run through the session's flows (`pwa/src/session/SessionFlows.tsx#SessionFlows`) | As L5 | `useFollowLink`, so `navigate` | Yes, while a session screen is shown | 3 |
| L7 | A link inside the drawer's own document, crumbs, listings, version moves and failure pages | The reader's own builders (`docsPageUrl`, `docsLocation`) | Today, on the Docs page, `navigate` | Moves the drawer (the drawer host's follow) | 2 |
| L8 | The fleet's session action sheet's Docs row (`pwa/src/fleet/SessionActionsSheet.tsx#DocsRow`) | `sessionDocsHref` | `inAppClick`, so `navigate` | No: it is a fleet action, mounted by the fleet's flows beside the shell, not by the session screen (A5) | none |

Modified clicks, middle click, the context menu and copy link on L1 to L6 stay the anchor's (A4). L5 and L6 are commands, not anchors, so they have no modified form; L5's menu item is an anchor and keeps its modified forms.

Image links in the transcript (`ImageLink`) and the pasted-text chip open saved files, not Docs pages, and are out of scope. So are links to other console screens (runs, items): they keep moving the tab.

### 3.2 The one seam

Every in-app anchor the session draws, chat's included, gets its props from `pwa/src/lib/useTabLink.ts#useTabLink`, and every in-app move that is not an anchor goes through `#useFollowLink`. Those two hooks are the seam. The session screen provides one context, the drawer opener; the two hooks consult it, and nothing else changes in the links themselves.

```mermaid
flowchart TD
  A["A link or command in the session screen"] --> B{"useTabLink or useFollowLink:<br/>is a drawer opener above?"}
  B -- "no (fleet, runs, Docs page)" --> N["Today's behaviour: navigate this tab"]
  B -- "yes" --> C{"Is the address a Docs page?"}
  C -- "no" --> N
  C -- "yes" --> D{"Plain activation?"}
  D -- "no: modifier, middle click,<br/>context menu, copy link" --> E["The browser's own handling"]
  D -- "yes" --> F["The drawer opens at that address,<br/>remembering the link for focus"]
```
*Figure 4. The one seam. The drawer opener is a React context the session screen provides, so only links drawn inside a session screen can reach the drawer. A fleet action, a run screen and the Docs page see no opener and behave as today.*

Why this seam and not another:

| Option | Verdict | Why |
|---|---|---|
| A context consulted by `useTabLink` and `useFollowLink` | Chosen | Both hooks already carry every in-app link and move the session draws (L1 to L3, L5, L6). One check, in one file, and the session screen decides by providing it. |
| A click handler on the transcript's DOM, catching anchors by delegation | Rejected | It would see only the transcript, not the menu or the palette, and it would read the anchor's attributes instead of the address the code built. |
| A change in `navigate` | Rejected | `navigate` serves every move in the app and cannot tell a session's link from anything else. |
| A change in `inAppClick` | Rejected | It is a plain function with no React context, and it is held by another programme this week (§11.3). |

React context passes through portals, so the drawer's own Docs screen also sits below the session's opener. The order is therefore fixed: a Docs host above a link wins (a link inside the drawer follows in the drawer), then the drawer opener, then today's `navigate`. Build wave 2 has `useTabLink` consult the opener (L1 to L3); build wave 3 has `useFollowLink` consult it too (L5, L6).

The opener carries the address and the element that was activated. A mouse click does not focus a link in every engine (Safari does not), so focus cannot be read back from `document.activeElement` at close; the seam hands the element over (§6.3).

L4 needs one more step before the seam: a pure function that recognises an absolute address on this origin whose path is a Docs page and answers its root-relative form. It applies to Docs addresses only; every other absolute link keeps `openExternal` (§9, row 6).

## 4. The host seam

This section reads how the reader takes its place and writes history today, then defines the smallest seam that lets the page keep that and gives the drawer a local version.

### 4.1 Every place the reader reads the address or writes history

| Call site | What it does today | In the drawer |
|---|---|---|
| `DocsScreen` props `path`, `search` | The address the screen shows | The drawer host's current address |
| `DocsScreen`, the mount effect reading `location.hash` | The incoming fragment, honoured once and taken as the first explicit place | The fragment the drawer was opened with |
| `DocsScreen`, the redirect effect | Every redirect (canonical, ref, slash, owner) is `navigate(target + location.hash, { replace: true, from: here })`, checked against `location.pathname + location.search` | A replace in the drawer host, checked against its address |
| `pwa/src/docs/DocLink.tsx#DocLink`, the `in-app` arm | Reports the explicit place, hands over the fragment, `navigate(href)` | The drawer host's follow |
| `DocLink`, the `fragment` arm | Reports `location.pathname + location.search`, then `scrollIntoView` inside the `<article>` | The drawer's address; the reveal stays inside the drawer (§5.4) |
| `pwa/src/docs/DocsLeaf.tsx#useFragmentScroll` | `scrollIntoView` of the fragment's element in the plain view | Inside the drawer only (§5.4) |
| `ReaderFrame`, `onLink` | `in-app`: report and `navigate`; `hash`: report and `replaceFragment` | Follow, and a fragment write, in the drawer host |
| `ReaderFrame`, the visit (`startPlaces`, `places.host`, `places.end`, `docNow`) | Stamps the entry, pushes an entry per figure and pushed jump, registers the frame in the pop host slot | A local visit: nothing pushed, nothing registered (§4.4) |
| `pwa/src/docs/readerHistory.ts#startReaderHistory`, `openVersion` | `navigate` to the version's address | Follow in the drawer host |
| `pwa/src/docs/readerHistory.ts#useReaderOnly` | The day filter lives in the history entry's state (`READER_ONLY_STATE_KEY`), read on every pop (`onPop`) | The drawer entry's own state |
| `pwa/src/docs/reader/layoutPref.ts#chooseReaderLayout` | Records the address a layout choice was made at, from `window.location` | The drawer's address (today it would record the session's, a bug the seam prevents) |
| `pwa/src/docs/MockupView.tsx` | Marks the entry's state (`FROM_KEY`), then `history.back()` or `navigate` to return to the leaf | The drawer entry's state and the drawer's own back |
| `pwa/src/docs/DocsTreeView.tsx#DocsPageLink`, `#RowButton`, `pwa/src/docs/DocsIndexView.tsx`, `pwa/src/docs/DocImage.tsx` | `navigate(href)` | Follow in the drawer host |
| `pwa/src/docs/DocsHead.tsx`, the Up action | `useFollowLink`, so `navigate` | Follow in the drawer host, through `useFollowLink` (§4.3) |
| `DocsScreen`, reader mode (`useReaderMode`, `setReaderModeHandle`) | Registers the reader place host and the outside door | None: the drawer offers no reader mode (§6.2) |
| `pwa/src/docs/print/usePrint.ts#usePrint` | `beforeprint` and `afterprint` listeners on the window while the screen is mounted; reads `location.origin` | Unchanged: while the drawer is open, printing prints its document (§7.3) |

### 4.2 The seam

```mermaid
flowchart LR
  subgraph Reader["The Docs screen and its reader (one copy)"]
    S["DocsScreen"]
    L["DocLink, DocsPageLink,<br/>DocImage, MockupView"]
    F["ReaderFrame and its visit"]
    H["readerHistory, layoutPref"]
  end
  S --> P["DocsHost port<br/>(docs/docsHost.ts)"]
  L --> P
  F --> P
  H --> P
  P --> B["Browser adapter<br/>navigate, replaceFragment,<br/>startPlaces, onPop, history.state"]
  P --> D["Drawer adapter<br/>entries in memory, one per drawer"]
  B --> W["The browser's address bar<br/>and history"]
```
*Figure 5. One reader, two hosts. Every call in §4.1 goes through one port. The page's adapter forwards to the functions the reader calls today, so the page's behaviour does not move. The drawer's adapter keeps its addresses in memory and never reaches the browser's history.*

The port, declared by its consumer in `pwa/src/docs/docsHost.ts`:

| Member | Used by | Browser adapter | Drawer adapter |
|---|---|---|---|
| `here()` | `DocLink`'s fragment report, the redirect check, `docNow`, `readerHistory`, `layoutPref` | `location.pathname + location.search` | The current entry's address |
| `incomingFragment()` | The screen's mount effect, the redirect's fragment carry | `location.hash` less its `#` | The fragment the drawer was opened or followed with |
| `follow(href, { replace?, from? })` | Every `navigate` in §4.1 | `navigate` | Push or replace an entry, with the same `from` guard |
| `back()` | `MockupView`'s return to its leaf | `history.back()` | Step to the previous entry |
| `writeFragment(id)` | `onLink`'s `hash`, the visit's scroll report | `replaceFragment` | Set the current entry's fragment |
| `entryState()`, `setEntryState(patch)` | The day filter, the mockup's mark | `history.state` and `history.replaceState` | The current entry's own record |
| `onMove(listener)` | `useReaderOnly` | `onPop` | The drawer's own move notifications |
| `startPlaces(input)` | `ReaderFrame`'s visit | `startPlaces` | A local visit (§4.4) |
| `reveal(element)` | `DocLink`'s fragment arm, `useFragmentScroll` | `element.scrollIntoView()` | A scroll of the drawer's own scroller only (§5.4) |
| `readerMode` | `DocsScreen` | `true` | `false` |
| `sheetPortal` | `DocsReading` | `reading`: the reading container's portal, as today | `inherit`: the drawer's own portal (§5.3) |

`DocsScreen` reads the context (none above it means the browser adapter) and provides the resolved host to everything below it, so a reader part never chooses an adapter. `useFollowLink` reads the same context, which is why the head's Up action needs no edit. A reader part rendered with no Docs screen above it sees no context and keeps the browser adapter.

### 4.3 One implementation for one wave

The repository refuses an interface with one implementation unless it is a port at an edge (repository instructions, Architecture). This port is at an edge: the browser's Location and History. Build wave 1 brings the port and the browser adapter, with no change in behaviour, so the move can be proved on its own. Build wave 2 brings the drawer adapter in the same pull request as the drawer that uses it. For one wave the port has one implementation; the plan records that in its Global Constraints, as the rules ask. Folding both adapters into wave 1 would land an adapter that nothing uses, which is worse.

The port is wide (twelve members), but each member is one call site's need, and every member exists today as a direct call. A narrower seam that hid `startPlaces` behind a flag inside `places.ts` was considered and rejected: it would put a second decision ("am I in a drawer?") inside the L4 module that the decider `historyPlaces.ts` already owns.

### 4.4 The drawer's visit

The drawer adapter's `startPlaces` answers the same `Places` shape (`pwa/src/docs/reader/places.ts#Places`):

- `onPlace('overlay')` records that a figure is open and pushes nothing; `onPlace('overlay-closed')` records that it closed.
- `onHash(id, { push: true })` reports the explicit place (a jump the reader chose) and sets the entry's fragment; an unpushed `onHash` sets the fragment only, as the scroll report does today.
- `host(mount)` keeps the mount so that Escape outside the frame can close an open figure (§6.1); it registers nothing with the dispatcher.
- `end()` forgets the mount.

The frame is still mounted with `onPlace`, so its figure and jump reports, and reader mode's figure flag in `ReaderFrame`, keep their meaning.

### 4.5 The drawer's own addresses

The drawer adapter's state is a list of entries (`{address, fragment, state}`) and an index, decided by a pure L1 module (`pwa/src/docs/docsDrawerHistory.ts`): follow pushes and drops any entries after the index, a replace rewrites the current entry, back steps down one. It holds at most 50 entries, dropping the oldest. A follow to an address that is not a Docs page (defensive: the reader's in-app targets are Docs pages only) closes the drawer and moves the tab with `navigate`.

## 5. The drawer layer

This section says what the existing Sheet gives, what the drawer needs beyond it, and how the reader is sized and kept from scrolling the session.

### 5.1 What the Sheet gives

| The Sheet gives | Fact | The drawer |
|---|---|---|
| A modal | A Radix dialog: `role="dialog"`, focus trapped, the rest of the page hidden from assistive technology while open (`useHidingFollowsOpen`), a scrim that closes on a click | Keeps it. The session behind is dimmed and inert while the drawer is open |
| Focus | `useSheetFocus`: the panel is focused on open; at close, focus returns to the element active at open | Keeps the open half; at close it returns to the element the seam handed over (§6.3) |
| A portal | `Drawer.Portal` into `SheetPortalContext`, by default `document.body` | Keeps it: the drawer is portalled to the body, outside `.app-shell` (§5.2) |
| Drag | vaul's drag, whole panel below 900 px; handle only in the `full` arm; none at a desk | Handle only, at every width |
| Width | Full width below 900 px; a centred dialog from 900 px (`size`) | A bottom panel at every width |
| Height | Content-sized below the top, or `full`'s full height | Two stops (§2.3) |
| Escape | Radix closes the topmost dialog; `onEscapeKeyDown` can keep it open | Uses `onEscapeKeyDown` for the figure (§6.1) |
| Motion | The `--dur-*` tokens, 1 ms under reduced motion | Unchanged |

### 5.2 The arm

The drawer is a new, opt-in arm of `ui/src/primitives/sheet.tsx#SheetProps`, beside `full`, named `stops`. It takes the current stop and a setter, the names of its Expand, Collapse and Close controls, and the element to return focus to. Only a caller that passes it gets it: `handleOnly = full || desk`, `repositionInputs`, the `z-sheet` layer, the desk centring and every other default stay as they are for every other Sheet (A9). The arm:

- draws a bottom panel at every width, with a real `Drawer.Handle` as its one drag target, at least 44 px tall, `touch-action: none`;
- draws Expand (at rest) or Collapse (expanded), then Close, as buttons in its bar, in that focus order, before the body;
- sizes the panel at the stop's height: rest is 66 % of the visible height, rounded; expanded is the visible height less `--safe-top` and `--sp-6`, the top the `full` arm uses;
- turns `repositionInputs` off and follows the visual viewport itself (§8.2).

Whether vaul 1.1.2's snap points do this (a controlled stop, handle-only drag, a drag past the lowest stop that closes) is read in its code at build wave 2's first step, not here. If they do, the arm uses them; if not, the arm sizes the panel from the handle's pointer events and keeps vaul for the modal, the portal and the close drag only. Either way the arm's contract above is what the tests pin. The coordinator's call.

### 5.3 The sizing chain

A portalled panel is a child of `body`, so none of the shell's rules reach it: `.app-shell:has(.docs-reader)` (which gives the shell `100dvh`), `.shell-detail > .docs-screen:has(.docs-reader)` (the flex column that gives `.docs-reader` its height) and the phone bar's `--safe-bottom`. That is wanted for the first: were the reader mounted inside `.app-shell`, that rule would match and resize the session's shell. The drawer therefore gives the reader its height itself, in a new stylesheet `pwa/src/docs/docsDrawer.css`: the panel's body is a flex column with `min-block-size: 0`, the drawer's `.docs-screen` is `flex: 1 1 0` in it, and the same descendant rules the page uses for `.docs-reading > .docs-leaf` and `.docs-reader` are applied under `.docs-drawer`. `docs.css` is not edited (it is held, §11.3).

The Docs screen's own sheets (Share, Export, Print, the version list, the mockup's) portal into the reading container's `div.docs-reading-portal` (`pwa/src/docs/DocsReading.tsx#DocsReading`), so that they stay inside the element that goes full screen in reader mode. Inside the drawer that container sits inside vaul's content, which carries a CSS transform while it is placed or dragged. A transformed ancestor becomes the containing block of every `position: fixed` descendant, so those sheets would be laid out inside the drawer rather than over the viewport (inferred from CSS, not measured). The drawer has no reader mode, so its host answers `sheetPortal: inherit`, and `DocsReading` then provides no portal of its own: those sheets portal to the body, above the drawer, as every other sheet does. Build wave 2 measures a Share sheet opened from the drawer at a phone and a desk width.

### 5.4 Scroll containment

The rule: no jump inside the drawer may scroll the session behind it.

- **The frame.** The reader scrolls inside its sandboxed frame's own window. Its jumps are the frame's own scrolls. Whether a sandboxed frame's scroll can carry into the console is measured in build wave 2, not argued here: after a jump, a Back inside the frame and a figure's open and close, the session's transcript scroller (`chat-scroller`) and the window must not have moved.
- **The plain view.** Without a worker, or after the frame fell back, the document is drawn in the console and a fragment is revealed with `scrollIntoView`, which scrolls every scrollable ancestor. In the drawer the host's `reveal` scrolls only the drawer's own scroller, to the element's offset. The browser adapter keeps `scrollIntoView`.
- **Overscroll.** The drawer's scroller and handle carry `overscroll-behavior: contain`; the page's base rule (`overscroll-behavior: none`) already stops the window.

## 6. Keys and focus

This section settles what each key does while the drawer is open, in what order Escape closes things, and where focus goes.

### 6.1 Escape

Keys pressed while focus is inside the reader's sandboxed frame never reach the console. The frame handles its own Escape (its figure, its quick jump, its menus) and reports none of them except in reader mode (`pwa/src/docs/reader/bridge.ts#ReaderMountInput`, `onReader`). So the drawer closes on Escape when focus is on the drawer's own controls, its head or a field of the Docs screen; inside the document, Escape stays the reader's. To close from inside the document, Shift+Tab reaches the drawer's controls. A library report of an unhandled Escape is listed under Later.

Outside the frame, Escape closes the topmost layer first:

```mermaid
flowchart TD
  K["Escape, focus outside the frame"] --> A{"A sheet over the drawer?<br/>(Share, Export, Print, versions)"}
  A -- "yes" --> A1["That sheet closes (Radix, topmost first)"]
  A -- "no" --> B{"A figure open in the frame?"}
  B -- "yes" --> B1["The figure closes<br/>(the kept mount's closeOverlay)"]
  B -- "no" --> C["The drawer closes;<br/>focus returns to the link"]
```
*Figure 6. Escape's order outside the frame. Each Escape closes one layer. The session's own Escape (`pwa/src/session/useEscapeInterrupt.ts#useEscapeInterrupt`, which interrupts a running turn) stands down while any dialog is open, so an Escape meant for the drawer can never interrupt the session's turn. Build wave 2 pins that.*

The browser's print dialog is the browser's own and modal; it closes before any of these.

### 6.2 The console's keys and reader mode

| Key | Today | While the drawer is open |
|---|---|---|
| Ctrl or Cmd+K | `pwa/src/command/useShortcuts.ts#useShortcuts` opens the palette before its dialog check, so it opens over any sheet | Inside the document, the reader's own quick jump (the frame binds Mod+K). Outside it, by default nothing (Waiting on you, item 2) |
| `[`, `]`, `?`, `g` chords, `i` | Refused while any dialog is open (`keysOwnedBySurface`) | Refused, unchanged |
| `r` (reader mode) | Refused under a dialog, and offered only with no dialog mounted (`pwa/src/docs/reader/readerMode.ts#readerModeOffered`) | No reader mode in the drawer: its host answers `readerMode: false`, so the screen sets no outside door (`setReaderModeHandle`), registers no reader place host and provides no reader-mode context, and the head draws no reader-mode action |
| Plain typing | Goes to the focused field | Unchanged: a field in the drawer (the frame's search, a sheet's input) keeps its keys; the console's single keys are refused under the dialog |

Expand gives the room reader mode would, without entering it, so the app-level hiding of the console stays out of the drawer and reader mode's own dialog guard stays as it is.

### 6.3 Focus

- **Open.** Focus goes to the panel, so a screen reader hears its name (the document's title, as the Docs head names it).
- **Inside.** Tab order: the handle, Expand or Collapse, Close, then the Docs head, then the document. The trap holds focus in the drawer.
- **Close.** Focus returns to the element the seam handed over, if it is still in the document. A command (L5, L6) hands over no element, so for it focus returns to what was focused when the drawer opened, the Sheet's own rule (the session menu's button, once the menu has closed). If it is not (the transcript row left the virtual list), it goes to the session screen's root region, made focusable for this (`tabIndex={-1}`, named by the session's title). The session's header is not used for this because another programme holds it this week (§11.3). The coordinator's call.
- **Phone keyboard.** Returning focus never focuses the composer, so closing never opens the keyboard.

### 6.4 The browser's Back

The drawer writes no history (A2), so Back is the session's: it moves the tab as it does today, and if that leaves the session screen, the drawer closes with the screen that holds it. On a phone this means the system Back gesture leaves the session rather than closing only the drawer. Closing the drawer is Close, Escape or a drag down. This is a consequence of A2, stated so that nobody is surprised by it; a drawer that Back closes would need a history entry, which A2 excludes.

## 7. The head, Open in browser, sign-in and failures

This section says how the Docs head behaves at the drawer's widths and what the drawer shows when a read fails.

### 7.1 The head's row

The head decides its layout as it does on the page: the compact head below the Docs compact width (`pwa/src/docs/DocsHead.tsx#DOCS_COMPACT_QUERY`, a media query on the window), and at a desk the row's stages (`useRowStage`, `pwa/src/docs/docsHeadWords.ts#ROW_STAGES`), which measure the row itself. The drawer spans the window's width at every size, so the window query and the row's own width agree with the page's and nothing in the head is told it is in a drawer. A drawer as wide as the session pane alone would leave the window query answering for a width the head does not have; that is why the drawer spans the window. The coordinator's call.

The drawer's own bar (handle, Expand or Collapse, Close) sits above the Docs head and takes no room from its row.

### 7.2 Open in browser

`DocsScreen` computes the action's address from the address it shows and the explicit place for it (`openInBrowserHref`). In the drawer that address is the drawer host's, so the action opens the drawer's current document, its query (ref, `at` pin, variant) and its explicit place, and nothing of the session's address. The action is drawn only in the console's tab and only on a document the tree lists, as today. The browser proof clicks it in the drawer at a phone width and a desk width, after a link followed inside the drawer and after a jump, and reads the new tab's first address.

### 7.3 Print

While the Docs screen is mounted its print listeners are on the window. With the drawer open, the head's Print and the browser's own print both print the drawer's document, and the print sheet hides everything else in the body, the session included (`pwa/src/docs/print/printMount.ts`). With the drawer closed, nothing changes. The coordinator's call.

### 7.4 Sign-in and failures

- **Sign-in lost.** The app draws its sign-in cover (`pwa/src/components/LoginScreen.tsx#LoginScreen`) over everything, beside the shell, without unmounting the session or the drawer. After sign-in, the Docs screen re-reads what answered `auth` (`onAuthRegained`), so the drawer comes back on its document. Nothing new is built for this; build wave 2's browser proof covers it.
- **A read that fails.** The drawer shows the Docs screen's failure view (`pwa/src/docs/DocsFailureView.tsx`) with its Retry and its links, and those links follow inside the drawer. A document that is not found, a ref that does not resolve and a project that is owned elsewhere behave as on the page, through the drawer host.

## 8. Phone

This section covers what a phone adds: the handle against scrolling and selecting, the keyboard, safe areas and reduced motion.

### 8.1 The handle against the document

The handle is the only drag target (A7). Touches in the document are the frame's: they scroll it and select its text, and they never reach the console, so they cannot resize the drawer. The handle sits above the head, outside the frame, at least 44 px tall and as wide as the panel's middle third. A drag on the head (outside the handle) does nothing; a tap on the head's controls works as on the page.

### 8.2 The keyboard

A field inside the drawer can open the keyboard: the frame's search, a sheet's field. vaul's `repositionInputs` watches focus in the console's DOM and cannot see focus inside the frame, so the arm turns it off and reads `pwa/src/lib/keyboard.ts#useKeyboardInset` instead, as the terminal drawer does. While the keyboard is up, the panel's bottom sits on the keyboard's top and its height shrinks with the visible viewport, at the same stop; the reader stays mounted, so its place is kept. The composer behind cannot hold focus while the drawer is open, so the session's own keyboard handling does not run.

### 8.3 Safe areas and motion

- The expanded stop's top is `--safe-top` plus `--sp-6` below the top. The panel's bottom padding is the device's own `--safe-bottom`: portalled outside the shell, it does not get the phone bar's height, which the scrim covers anyway.
- `viewport-fit=cover` is already set; nothing changes there.
- Motion runs on the `--dur-*` tokens, so under reduced motion a stop change and the open and close are instant (1 ms).

## 9. Where the coordinator's draft and the code disagree

The coordinator's private draft was written before #3877. Where it and the code disagree, the code wins.

| # | The draft | The code | What this spec does |
|---|---|---|---|
| 1 | Remove the automatic tab decision (`opensNewTab`) | Done by #3877; `opensNewTab` no longer exists | Nothing; the drawer starts from #3877's in-tab links |
| 2 | `startPlaces` "can register the global pop host on mount" | It registers the mounted frame in the dispatcher's one host slot (`setPlaceHost`) once the mount lands; the one `popstate` listener belongs to `popstate.ts` and is installed by the first `onPop` subscriber | The drawer's visit never calls `setPlaceHost` and never subscribes to `onPop` (§4.4) |
| 3 | Escape closes the drawer | Keys inside the sandboxed frame never reach the console; the frame reports Escape only in reader mode | Escape closes the drawer from outside the frame; inside, it is the reader's (§6.1) |
| 4 | "The current desktop Sheet is not draggable" | Confirmed, and more: from 900 px every Sheet is a centred dialog | The arm is a bottom panel at every width (§5.2) |
| 5 | A Previous control steps through traversed drawer documents | The coordinator's recorded decisions do not include it | A product choice for you (Waiting on you, item 1) |
| 6 | The generic `routedHref` "only recognizes" root-relative links | Confirmed; and a pasted absolute link to this origin's Docs opens a new tab on a plain click today, through `openExternal`, which has no modifier guard | Build wave 3 recognises it for Docs addresses only |
| 7 | Intercept at the keyed `SessionScreen`, "not the fleet action sheet" | The action sheet is mounted by the fleet's flows beside the shell (`pwa/src/fleet/FleetFlows.tsx`), never by the session screen | The action sheet keeps today's in-place reader (L8) |
| 8 | Closing restores focus to "the session heading" when the link is gone | The heading lives in a file another programme holds | The session screen's root region (§6.3) |
| 9 | vaul repositions for the keyboard | It watches focus in the console's DOM only, never inside the frame | The arm follows the visual viewport (§8.2) |

## 10. Decisions

Each decision below is the coordinator's call unless it says Waiting. The status words are the ruling state.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Where a plain activation is caught | A context in `useTabLink`/`useFollowLink`; transcript delegation; `navigate`; `inAppClick` | The context: it covers every session link and command, in one file (§3.2) | Proposed |
| D2 | What reaches the drawer | Transcript links only; every Docs link and command in the session screen | Every one in the session screen (L1 to L6); the fleet's action sheet keeps its in-place move | Proposed |
| D3 | The host seam | Flags inside each module; one port with two adapters | One port at the browser's edge, the browser adapter in wave 1, the drawer adapter in wave 2 (§4.3) | Proposed |
| D4 | The drawer's history | Browser entries; entries in memory | In memory, at most 50, private to one drawer (A2, §4.5) | Agreed |
| D5 | The drawer's layer | A new component; a Sheet arm | A new opt-in Sheet arm, `stops`; every other Sheet unchanged (A9, §5.2) | Proposed |
| D6 | Its width | The session pane; the window | The window, so the head's window query answers as on the page (§7.1) | Proposed |
| D7 | Nested sheets' portal | The reading container's; the body | The body: the host answers `sheetPortal: inherit` (§5.3) | Proposed |
| D8 | Escape inside the frame | Forward it (a library change); leave it the reader's | The reader's; a library report is Later (§6.1) | Proposed |
| D9 | Reader mode in the drawer | Offer it; leave it out | Out; Expand gives the room (§6.2) | Agreed |
| D10 | Focus when the link is gone | The session header; the session root; the composer | The session root, focusable for this; never the composer (§6.3) | Proposed |
| D11 | Print while open | Refuse; print the drawer's document | Print the drawer's document (§7.3) | Proposed |
| D12 | A follow to a non-Docs address | Ignore; close and move the tab | Close and move the tab (§4.5) | Proposed |
| D13 | A drawer-local Previous | None; a Previous control | Waiting on you, item 1; the build takes Yes | Waiting |
| D14 | Ctrl or Cmd+K outside the frame | The console palette; nothing | Waiting on you, item 2; the build takes nothing | Waiting |
| D15 | A third, low stop | Two stops; three | Waiting on you, item 3; the build takes two | Waiting |

## 11. Build waves and proof

This section summarises the three build waves; the plan holds the tasks. Each wave fits one context, lands green alone, and runs the whole browser suite locally before hand-off, because a pull request's fast run skips the browser tests and the merge queue does not.

```mermaid
flowchart LR
  B1["Build wave 1<br/>characterize, then the host port<br/>and the browser adapter<br/>(no behaviour change)"] --> B2["Build wave 2<br/>the Sheet arm, the drawer,<br/>the drawer adapter, the link seam<br/>for L1 to L3"]
  B2 --> B3["Build wave 3<br/>L4 absolute links, L5 menu,<br/>L6 palette, Previous<br/>(if you say yes)"]
```
*Figure 7. The three build waves, in order. Wave 2 cannot be split further: the browser tests drive the built app, so the drawer has to be reachable from a real link in the same wave that builds it.*

### 11.1 What each wave proves

| Wave | Proof |
|---|---|
| 1 | Characterization tests, green on `main` before any move: every call site in §4.1, through the page, including the complete history state (length, each entry's state, each address) across a reader mount, a jump, a Back, a figure's open and close, a redirect, a layout choice and the day filter. The same tests green after the move. A source guard that goes red if a Docs file under the seam calls `navigate`, `history`, `location` or `replaceFragment` directly. |
| 2 | In real Chrome at 390 and 1280 px: a document reference and a written link open the drawer at the right branch and fragment; the session's address, its complete history state, its transcript scroll and the composer's text are the same before opening and after closing; mounting, jumps, Back inside the frame and figures add no history entry; Escape's order; focus back on the link; Open in browser's new tab address; the handle against the document's scroll and selection; a Share sheet over the drawer; sign-in lost and regained; a modified click and a middle click still the browser's. |
| 3 | A pasted absolute link to this origin's Docs, a root-relative one and an absolute one to another origin, each plainly and modified; the session menu's item and the palette's command; Previous if you said yes. |

A phone gesture is not proved by jsdom or by an emulated touch. The device receipts (a real phone's handle drag against the document's scroll, the keyboard up in the frame's search, the safe areas) are one item the coordinator raises after build wave 2.

### 11.2 The checks this design wave ran

The repository's docs-tree guards, one file at a time, through the fleet test wrapper: the anchor and citation guards, the deviation-reference guard and the ledger layout guard. The Mermaid figures were checked for syntax by reading; they are unchecked on the rendered page.

### 11.3 Files another programme holds this week

Measured from the live claims on 2026-11-30. The coordinator asks before a wave that needs one.

| File | Needed by | Held for |
|---|---|---|
| `pwa/src/fleet/settingsText.ts` (`inAppClick`) | Not edited by this design; named because the seam sits beside it | The rebrand |
| `pwa/src/command/commands.ts` | Wave 3 only if the palette row's words change (they should not) | The rebrand |
| `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css` | Not edited: the Up action goes through `useFollowLink`, the drawer's rules live in `docsDrawer.css` | The focus-carry fix of wave 75 |
| `pwa/test/docs-own-tab.test.tsx`, `pwa/browser/docs-own-tab.browser.test.ts`, `pwa/test/docs-tab-rule.test.ts` | Wave 1 runs them unchanged as part of its characterization | The rebrand |
| `pwa/test/fleet-characterization.test.tsx`, `pwa/test/instrument-shell.test.tsx` | Run unchanged in every wave | The rebrand |
| `pwa/src/session/SessionHeader.tsx` | Not edited (§6.3) | The overview card wave |
| `pwa/src/lib/routes.ts` | Wave 3 only if absolute recognition is put there; the plan puts it in a new file instead | The Flows wave |
| `ui/src/index.ts` | Wave 2 only if a new type must be exported for the arm | The rebrand |
| `pwa/src/styles/shell.css` | Not edited | The rebrand |
| `pwa/browser/docs-compact-head.browser.test.ts` | Run unchanged in waves 2 and 3 | The focus-carry fix |

## 12. Promise delta

This design changes no Promise. It designs a way of opening the native Docs reader from a session; the build pull requests that ship it carry any Promise change.

```promise-delta
none - design of a reading surface of the native Docs reader programme; it ships no behaviour, and the three build pull requests carry any Promise change
```

## Where things stand

### Agreed

- The coordinator's recorded decisions A1 to A9 (§1.2), and what follows from them: the drawer keeps no browser history, so phone Back leaves the session (§6.4); no reader mode in the drawer (§6.2).
- The coordinator's calls recorded as Proposed in §10 (D1 to D3, D5 to D8, D10 to D12), for the coordinator's ruling on this spec's review.
- Three build waves (§11), the first with no change in behaviour.

### Waiting on you

1. **A Previous control in the drawer.** Following a link inside the drawer moves the drawer to another document. Should the drawer have its own Previous, which steps back through the documents opened in it and never touches the session's history? Recommended default, which the build takes if you do not answer: **yes**, drawn in the drawer's bar beside Expand, hidden when there is nothing to go back to.
2. **Ctrl or Cmd+K while the drawer is open.** Inside the document it is the reader's own quick jump either way. With focus on the drawer's controls or head, should it open the console's palette (whose session commands would act on the session behind the drawer), or do nothing? Recommended default: **nothing**, so the palette never opens over the drawer.
3. **A third, low stop.** Should the drawer also rest low (about a third of the height), so that you can read the session and keep the document open? Recommended default: **no**, two stops (rest and expanded); a drag down past rest closes.

### Later

- A library report of an Escape the frame did not use, so that Escape inside the document can close the drawer (a library landing, then a small ccrc change).
- Device receipts on a real phone: the handle against the document's scroll, the keyboard up in the frame's search, the safe areas (raised by the coordinator after build wave 2).
- Section comments in the drawer: designed by a separate wave, on the host this one builds.
- The installed app's receipt that **Open in browser** in the drawer launches the browser once (the same device check #3877 left open).
