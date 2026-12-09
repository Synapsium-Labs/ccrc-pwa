# Native Docs reader: the session document drawer

**Spec** · 2026-11-30 · Status: Accepted by the coordinator with the design's last review's edits carried; those edits are made here by build wave 2 (2026-12-01) · Owner: the operator · Linear: none · Related: docs/superpowers/plans/2026-11-30-docs-session-drawer.md, docs/superpowers/programs/native-docs-reader/x6-n1-open-in-browser.md, docs/superpowers/specs/2026-11-20-native-docs-reader-mode-design.md, docs/superpowers/programs/native-docs-reader.md

## In short

- **What this is.** Your request: a document link inside a session opens the document in a drawer that you pull up and down over the session, instead of leaving the session. Its first slice is on `main` (#3877): Docs links stay in the tab, and the reader's head has one explicit **Open in browser**. This spec designs the second slice, the drawer, and changes no code.
- **What the drawer is.** A plain click (or Enter) on a Docs link in a session opens the same Docs reader you use today, in a bottom drawer over the session. It opens at about two thirds of the height (expanded on a short window). You resize it with Expand and Collapse, or by dragging its handle, and close it with Close, Escape, a drag down, a tap on the dimmed session, or the browser's Back. Focus goes back to the link you came from. The drawer moves nothing in the session behind it: its address, its scroll, what you were typing and its mounted screen stay as they were. A link inside the drawer's document moves the drawer, never the session. **Open in browser** in the drawer's head opens the drawer's current document and place in a new tab.
- **What is decided.** One reader, hosted twice (§4). The Docs screen gets one host seam, a port at the browser's edge: the page keeps a browser adapter that does what the reader does today, and the drawer gets an adapter that keeps the drawer's own addresses in memory. Opening the drawer adds exactly one browser history entry, so Back closes it, on a phone too; nothing inside the drawer adds another (§6.4). The drawer offers no reader mode. It is one new opt-in arm of the design system's Sheet, a bottom panel at every width; no other Sheet changes (§5).
- **What changes, in three build waves (§11).** Wave 1 pins today's history and anchor behaviour with characterization tests and moves every Docs call to the browser behind the host seam, with no change in behaviour and no edit to a held file. Wave 2 brings the drawer, its adapter, its history entry and the link seam for document references and written root-relative links. Wave 3 brings pasted absolute links to this console, the session menu's Docs item and the palette's "Open this session's docs".
- **What you must check.** Four product choices under "Waiting on you", each with the build's default: Back closes the drawer (the coordinator's amendment), a drawer-local Previous control, what Ctrl or Cmd+K does while the drawer is open, and whether the drawer has a third, low stop.

## 1. Context

This section says what the drawer builds on and which decisions it takes as given. This revision re-read every cited path at `origin/main` `fd0d3866de` (2026-11-30; the first draft read `eb2014739d`). Each claim about code is cited as `path#symbol`. Where a claim was not read in code it says so.

### 1.1 What exists

| Footing | What | Where | Fact |
|---|---|---|---|
| Sourced | The Docs screen | `pwa/src/screens/DocsScreen.tsx#DocsScreen` | Takes `path` and `search` as props, parses them (`parseDocsPage`), fixes a non-canonical address by replace, and owns the explicit place behind **Open in browser**. The app mounts it unkeyed, so one mount is one visit. |
| Sourced | The reader frame | `pwa/src/docs/ReaderFrame.tsx#ReaderFrame` | Hosts the library's sandboxed iframe (`sandbox="allow-scripts"`). The frame scrolls inside its own window; the host pane does not scroll. |
| Sourced | Place history | `pwa/src/docs/reader/places.ts#startPlaces`, `pwa/src/lib/historyPlaces.ts`, `pwa/src/lib/popstate.ts` | A reader body starts a visit, stamps the entry it stands on, pushes one browser history entry per figure overlay and per pushed jump, and registers the mounted frame in the dispatcher's one host slot (`setPlaceHost`). The page's one `popstate` listener is the dispatcher's; screens subscribe through `onPop`. |
| Sourced | The explicit place | `pwa/src/docs/explicitPlace.ts` | Where the reader was taken (a link followed, a pushed jump, a Back or Forward to one), as opposed to where it scrolled. **Open in browser** reads it. |
| Sourced | Open in browser | `pwa/src/docs/DocsHead.tsx#OpenInBrowserAction` | One real anchor, `target="_blank"`, `rel="noopener noreferrer"`, drawn in the head in every head layout. At the row's last stage it moves to the end of the truth line (`useRowStage`). |
| Sourced | In-app links | `pwa/src/lib/useTabLink.ts#useTabLink`, `#useFollowLink`, `pwa/src/fleet/settingsText.ts#inAppClick` | A plain click moves this tab (`navigate`); a modified or middle click, the context menu and copy link are the browser's. |
| Sourced | The Sheet | `ui/src/primitives/sheet.tsx#Sheet` | vaul 1.1.2 over a Radix modal dialog. A bottom sheet below 900 px, a centred dialog with no drag from 900 px. Drags by its handle only in the `full` arm (the terminal drawer). |
| Sourced | The terminal drawer | `pwa/src/session/TerminalDrawer.tsx` | The session screen's precedent for a full-height layer over the session: a `full` Sheet, mounted as a sibling of the transcript, portalled. |

### 1.2 Already decided (the coordinator's, recorded)

Stated here, not reopened. A2 and A6 carry the coordinator's fix-round-1 amendment; Back is also put to you, with the amendment as default (Waiting on you, item 1).

| # | Decision |
|---|---|
| A1 | One reader. No iframe of the drawer's own (the reader's existing sandboxed frame is the reader, not an addition), no second renderer, no second route parser, no new router, no new dependency. |
| A2 | The drawer hosts the same reader through a local host. Opening it adds exactly one browser history entry, and browser Back (a phone's Back included) closes it, leaving the session mounted with its input and scroll. Closing by the control, Escape, a drag or the scrim steps off that entry; Forward does not reopen. Jumps, figures and documents followed inside the drawer add nothing; the drawer's own Previous is in-memory. It registers no pop host of its own: it hears pops only as a subscriber of the existing single listener. |
| A3 | One drawer, reused; no stacked readers. |
| A4 | Only plain activations of Docs links in a session open it. Modified clicks, middle click, the context menu and copy link stay the anchor's. |
| A5 | A fleet action with no live session keeps today's in-place reader. |
| A6 | The drawer moves nothing in the session: its address, input, scroll and mounted instance are the same when the drawer closes as when it opened (measured on a quiet session, one not streaming a turn). |
| A7 | The drawer opens at about two thirds of the height, resizes by its handle only, has focusable Expand, Collapse and Close controls, closes on Escape, and returns focus to the link that opened it. |
| A8 | **Open in browser** in the drawer's head opens the drawer's current document and place. |
| A9 | No other Sheet's defaults change. |

### 1.3 Words used here

| Word | Meaning |
|---|---|
| Session screen | The console's screen for one Claude Code session (`pwa/src/screens/SessionScreen.tsx#SessionScreen`): its header, the transcript, the strips and the composer. The app mounts it keyed by the session id, so another session is another mount. |
| Docs link | A link whose address is any Docs reader route, as `pwa/src/lib/docTab.ts#isDocsHref` answers it: a document (`/docs/<project>/<section>/<path>`), and also a listing, a project page or the index. The drawer opens for all of them; a document is the usual case. |
| Plain activation | A primary-button click with no Ctrl, Cmd, Shift or Alt, or Enter on a focused link (which the browser delivers as such a click). |
| Host | What the Docs screen and its reader use to read their address and to move: follow a link, replace an address, write a fragment, keep places. |
| Browser host | The host the page uses: the browser's address bar and history, exactly as today. |
| Drawer host | The host the drawer uses: a small list of addresses kept in memory, private to one opening of the drawer. |
| Drawer entry | The one browser history entry an opening of the drawer adds (§6.4). |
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
│                      │     │ ░ transcript…        │     │ X design  Collapse ✕ │
│ …assistant: see      │     ├━━━━━━━ handle ━━━━━━━┤     │ ‹ specs › x-design   │
│ [docs/…/x-design.md] │     │ X design  Expand   ✕ │     │ Page details  ⋯      │
│ …                    │     │ ‹ specs › x-design   │     │                      │
│                      │     │ Page details  ⋯      │     │ # X design           │
│                      │     │                      │     │ In short…            │
│ ┌──────────────────┐ │     │ # X design           │     │ (the reader, its     │
│ │ Message…         │ │     │ In short… (to the    │     │  own scroll)         │
│ └──────────────────┘ │     │  document's end)     │     │                      │
└──────────────────────┘     └──────────────────────┘     └──────────────────────┘
```
*Figure 1. The drawer on a phone. Closed, the session is as it is today. At rest the drawer covers the lower two thirds; the session shows above it, dimmed. The panel is sized to the stop, so the document scrolls to its end at rest. Expanded, the drawer reaches the top safe area; the session is still dimmed behind the gap. The bar names the document, then Expand or Collapse, then Close. Below it is the reader's compact head at this width, without its Layout row (§4.3).*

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
│ X design                                              Expand   Close ✕   │
│ ‹ specs › x-design · draft · main     GitHub  Share  Export  Print  ↗    │
│              # X design                                                  │
│              In short… (the reader's text column, its own width)         │
└──────────────────────────────────────────────────────────────────────────┘

Expanded
┌━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ handle ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┐
│ X design                                            Collapse   Close ✕   │
│ ‹ specs › x-design · draft · main     GitHub  Share  Export  Print  ↗    │
│              # X design                                                  │
│              In short…                                                   │
│              (the reader, its own scroll, over the window's height       │
│               less the top safe area and a small gap)                    │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```
*Figure 2. The drawer at a desk. It spans the window's width, as the terminal drawer does, so the reader's width rules (which read the window's width) answer as they do on the Docs page. The head's row is the Docs page's desk row, Open in browser (↗) last.*

### 2.3 Stops and closing

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Rest: plain activation of a Docs link
  Closed --> Expanded: the same, when the rest stop would be too short
  Rest --> Expanded: Expand, a tap on the handle, or the handle dragged up
  Expanded --> Rest: Collapse, a tap on the handle, or the handle dragged down
  Rest --> Closed: Close, Escape, Back, a tap on the scrim, or the handle dragged down past the rest stop
  Expanded --> Closed: Close, Escape, Back or a tap on the scrim
  Closed --> [*]
```
*Figure 3. The drawer's stops. Two stops and closed. Expand and Collapse are the keyboard and screen-reader way to do what the handle does; a tap on the handle moves between the two stops and never closes. When the rest stop would be under 320 px tall (a landscape phone, a short window), the drawer opens expanded with no Collapse; a handle tap then does nothing and a drag only closes. A third, low stop is a choice for you (Waiting on you, item 4).*

## 3. Where a session renders a Docs link, and the one seam

This section lists every place a session draws a link that leads to a Docs page, says what a plain activation does there today, and names the seam where the drawer catches it.

### 3.1 The inventory

| # | Where | How its address is built | Plain activation today | Opens the drawer | Wave |
|---|---|---|---|---|---|
| L1 | A document reference in an assistant message: a `docs/….md` mark drawn as a chip (`pwa/src/lib/markdown.tsx#ChatRef`, then `#ChatLink`) | `pwa/src/lib/chatRefs.ts#refHref` through `pwa/src/docs/docsLinks.ts#docHref` at the session's branch (`#sessionBranchRef`) | `useTabLink`, so `navigate` in this tab | Yes, at the branch already resolved | 2 |
| L2 | The same mark in a user message (`pwa/src/session/MessageBubble.tsx#linkify`, then `ChatLink`) | As L1 | As L1 | Yes | 2 |
| L3 | A written Markdown link with a root-relative address, `[x](/docs/…)` (`pwa/src/lib/markdown.tsx#CHAT_COMPONENTS`, its `a` arm) | `pwa/src/lib/routes.ts#routedHref` | `ChatLink`'s in-app arm: `navigate` | Yes, at the explicit destination it names (ref, `at`, fragment) | 2 |
| L4 | A pasted absolute link to this console's own Docs, `https://<this origin>/docs/…`, written as a Markdown link or bare | `routedHref` refuses it (its pattern needs a leading `/`), so it is an external link | `pwa/src/lib/markdown.tsx#openExternal`: a new tab, even on a plain click; it has no modifier guard | Yes, once it is recognised as this origin's Docs address. Recognised, it behaves as a root-relative Docs link on every surface: the drawer where a session offers one, the same tab elsewhere (a chat with no drawer included), as Docs links have done since the first wave of this feature | 3 |
| L5 | The session menu's Docs item (`pwa/src/session/SessionFlows.tsx#DocsMenuItem`) | `pwa/src/docs/docsLinks.ts#sessionDocsHref`: the project's Docs page at the session's branch | Runs the `session-docs` command, which calls `useFollowLink`, so `navigate` | Yes, at that page | 3 |
| L6 | The palette's "Open this session's docs" (`pwa/src/command/commands.ts`, the `session-docs` row), run through the session's flows (`pwa/src/session/SessionFlows.tsx#SessionFlows`) | As L5 | `useFollowLink`, so `navigate` | Yes, while a session screen is shown | 3 |
| L6b | The overview card's Docs door (`pwa/src/inspector/OverviewDoorsSection.tsx#OverviewDoorsSection`, on `main` since `7b6874aa34`, not yet mounted by any screen there) | `commandDoor('session-docs')`: the same command as L6, run by the command layer through the session's flows | As L6 | Yes, through the same path as L6, once it is mounted | 3 |
| L7 | A link inside the drawer's own document, crumbs, listings, version moves and failure pages | The reader's own builders (`docsPageUrl`, `docsLocation`) | Today, on the Docs page, `navigate` | Moves the drawer (the drawer host's follow) | 2 |
| L8 | The fleet's session action sheet's Docs row (`pwa/src/fleet/SessionActionsSheet.tsx#DocsRow`) | `sessionDocsHref` | `useTabLink`, so `inAppClick` and `navigate` | No: it is a fleet action. The fleet's flows mount it beside the shell (`pwa/src/fleet/FleetFlows.tsx`), outside the session screen, so it never sees the session's opener (A5) | none |

Modified clicks, middle click, the context menu and copy link on L1 to L6 stay the anchor's (A4). L5's menu item is an anchor and keeps its modified forms; L6 and L6b are commands and have none.

Image links (`ImageLink`), the pasted-text chip and links to other console screens (runs, items) are out of scope and keep today's behaviour. The session screen also moves the tab directly with `navigate` in a few places (`SessionHeader.tsx`, `SessionDetails.tsx` and `SessionScreen.tsx` itself, for example the archive and the fleet return); none of them targets a Docs page, so none of them is a way into the drawer.

**A Docs link inside another open sheet.** Some session sheets draw chat Markdown (an ask, a pull request's body). A plain activation of a Docs link there opens the drawer above that sheet, which stays open beneath: the drawer is the topmost layer, Escape and Back close the drawer first, and focus returns to the link inside the sheet. The session menu is the exception that already exists: its Docs item closes the menu before it moves (L5).

### 3.2 The seam

Every in-app anchor the session draws, chat's included, gets its props from `pwa/src/lib/useTabLink.ts#useTabLink`, and every in-app move by a session command goes through `#useFollowLink`. Those two hooks are the seam. The session screen provides one context, the drawer opener, around everything it renders (the transcript, the strips, `SessionFlows` and its sheets); the two hooks consult it, and nothing else changes in the links themselves.

```mermaid
flowchart TD
  A["A link or command in the session screen"] --> H{"A Docs host above it?<br/>(inside the drawer)"}
  H -- "yes" --> HF["Follow in the drawer<br/>(an anchor keeps its modifier guard)"]
  H -- "no" --> B{"A drawer opener above it?"}
  B -- "no (fleet, runs, Docs page)" --> N["Today's behaviour: navigate this tab"]
  B -- "yes" --> C{"Is the address a Docs page?"}
  C -- "no" --> N
  C -- "yes" --> D{"Plain activation?"}
  D -- "no: modifier, middle click,<br/>context menu, copy link" --> E["The browser's own handling"]
  D -- "yes" --> F["The drawer opens at that address,<br/>remembering the link for focus"]
```
*Figure 4. The seam. React context passes through portals, so the drawer's own Docs screen also sits below the session's opener; a Docs host above a link therefore wins, then the opener, then today's `navigate`. A fleet action, a run screen and the Docs page see neither and behave as today.*

Which hook carries which arm, and when:

| Hook | Wave 1 | Wave 2 | Wave 3 |
|---|---|---|---|
| `useFollowLink` | Consults the Docs host (the head's Up action, the one link hook under the Docs directory today, `DocsHead.tsx`) | Unchanged | Also consults the opener, after the host (L5, L6, L6b) |
| `useTabLink` | Unchanged | Consults the Docs host first, keeping `inAppClick`'s modifier, middle-click and button guard on that arm, then the opener (L1 to L3) | Unchanged |

The reader's own links (`pwa/src/docs/DocLink.tsx#DocLink`, the tree rows, the index, image buttons) use neither hook: wave 1 moves them onto the host directly (§4). While a Docs host stands above a link or command, the opener is never consulted. `useTabLink`'s host arm protects any anchor a Docs page might draw with that hook later, proved by a test anchor under a Docs host; `useFollowLink`'s host-first order is proved in wave 3 by the head's Up action inside a drawer under the session's opener.

Why this seam and not another:

| Option | Verdict | Why |
|---|---|---|
| A context consulted by `useTabLink` and `useFollowLink` | Chosen | Both hooks already carry every in-app link and command move the session draws toward Docs (L1 to L3, L5 to L6b). One check, in one file, and the session screen decides by providing it. |
| A click handler on the transcript's DOM, catching anchors by delegation | Rejected | It would see only the transcript, not the menu or the palette, and it would read the anchor's attributes instead of the address the code built. |
| A change in `navigate` | Rejected | `navigate` serves every move in the app and cannot tell a session's link from anything else. |
| A change in `inAppClick` | Rejected | It is a plain function with no React context, and another programme holds its file this week (§11.2). |

The opener carries the address and the element that was activated. A mouse click does not focus a link in every engine (Safari does not), so focus cannot be read back from `document.activeElement` at close; the seam hands the element over (§6.3). The plain-activation test is the reader's existing one, `isPlainClick` in `DocLink.tsx`, moved to a shared module and used by both (wave 2), not a third copy. `inAppClick` keeps its own inline check for now because its file is held; folding it onto the shared test is a follow-up for when the file is free.

L4 needs one more step before the seam: a pure function that recognises an absolute address on this origin whose path is a Docs page and answers its root-relative form. It applies to Docs addresses only; every other absolute link keeps `openExternal` (§9, row 6).

## 4. The host seam

This section reads how the reader takes its place and writes history today, then defines the smallest seam that lets the page keep that and gives the drawer a local version.

### 4.1 Every place the reader reads the address or writes history

| Call site | What it does today | In the drawer |
|---|---|---|
| `DocsScreen` props `path`, `search` | The address the screen shows | The drawer host's current address |
| `DocsScreen`, the mount effect reading `location.hash` | The incoming fragment, honoured once and taken as the first explicit place. Since wave 84 the drawer's Previous honours it again, by the same function, for the entry it stepped back to, so that entry's fragment is taken as an explicit place even when it is a scroll report's (the host writes every unpushed scroll-report hash into the entry; 2026-12-08, review 4643 m1) | The fragment the drawer was opened with |
| `DocsScreen`, the redirect effect | Every redirect (canonical, ref, slash, owner) is `navigate(target + location.hash, { replace: true, from: here })`, checked against `location.pathname + location.search` | A replace in the drawer host, checked against its address |
| `DocsScreen`, reader mode (`useReaderMode`, `setReaderModeHandle`) | Registers the reader place host and the outside door | None: the drawer offers no reader mode (§4.3) |
| `pwa/src/docs/DocLink.tsx#DocLink`, the `in-app` arm | Reports the explicit place, hands over the fragment, `navigate(href)` | The drawer host's follow |
| `DocLink`, the `fragment` arm | Reports `location.pathname + location.search`, draws `href="#<fragment>"`, then `scrollIntoView` inside the `<article>` | The drawer's address; the anchor's `href` names the drawer's document (§5.4) |
| `pwa/src/docs/DocsLeaf.tsx#useFragmentScroll` | `scrollIntoView` of the fragment's element in the plain view | Unchanged; measured (§5.4) |
| `ReaderFrame`, `onLink` | `in-app`: report and `navigate`; `hash`: report, `replaceFragment`, and a re-open's `location` reads | Follow, and a fragment write, in the drawer host |
| `ReaderFrame`, the visit (`startPlaces`, `docNow`, `places.host`, `places.end`) | Stamps the entry, pushes an entry per figure and pushed jump, registers the frame in the pop host slot | A local visit: nothing pushed, nothing registered (§4.4) |
| `pwa/src/docs/readerHistory.ts#startReaderHistory`, `openVersion` | `navigate` to the version's address | Follow in the drawer host |
| `pwa/src/docs/readerHistory.ts#useReaderOnly` | The day filter lives in the history entry's state (`READER_ONLY_STATE_KEY`), read with `history.state` on every pop (`onPop`) | The drawer entry's own state |
| `pwa/src/docs/reader/layoutPref.ts#chooseReaderLayout` | Records the address a layout choice was made at, from `window.location` | No Layout row in the drawer (§4.3); the slot records the host's address |
| `pwa/src/docs/MockupView.tsx` | Reads and marks the entry's state (`FROM_KEY`), then `history.back()` or `navigate` to return to the leaf | The drawer entry's state and the drawer's own back |
| `pwa/src/docs/DocsTreeView.tsx#DocsPageLink`, `#RowButton`, `pwa/src/docs/DocsIndexView.tsx`, `pwa/src/docs/DocImage.tsx` | `navigate(href)` | Follow in the drawer host |
| `pwa/src/docs/DocsHead.tsx`, the Up action | `useFollowLink`, so `navigate` | Follow in the drawer host, through `useFollowLink` (§3.2) |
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
  P --> D["Drawer adapter<br/>entries in memory, one per opening"]
  B --> W["The browser's address bar<br/>and history"]
```
*Figure 5. One reader, two hosts. Every address read and history write in §4.1 goes through one port. The page's adapter forwards to the functions the reader calls today, so the page's behaviour does not move. The drawer's adapter keeps its addresses in memory and never reaches the browser's history.*

The port, declared by its consumer in `pwa/src/docs/docsHost.ts`, is the browser's Location and History and nothing else:

| Member | Used by | Browser adapter | Drawer adapter |
|---|---|---|---|
| `here()` | `DocLink`'s fragment report, the redirect check, the visit's doc key (`docNow` today), `ReaderFrame`'s link reports, `readerHistory`, `layoutPref` | `location.pathname + location.search` | The current entry's address |
| `incomingFragment()` | The screen's mount effect, the redirect's fragment carry | `location.hash` less its `#` | The fragment the drawer was opened or followed with |
| `follow(href, { replace?, from? })` | Every `navigate` in §4.1 | `navigate` | Push or replace an entry, with the same `from` guard |
| `back()` | `MockupView`'s return to its leaf | `history.back()` | Step to the previous entry |
| `writeFragment(id)` | `onLink`'s `hash`, the visit's scroll report | `replaceFragment` | Set the current entry's fragment |
| `entryState()`, `setEntryState(patch)` | The day filter, the mockup's mark | `history.state` and `history.replaceState` | The current entry's own record |
| `onMove(listener)` | `useReaderOnly` | `onPop` | The drawer's own move notifications |
| `openVisit(input)` | `ReaderFrame`'s visit | `startPlaces` | A local visit (§4.4) |

`DocsScreen` reads the context (none above it means the browser adapter) and provides the resolved host to everything below it, so a reader part never chooses an adapter. A provided host keeps one identity for the life of its screen: the screen's effects list the host among their dependencies, so a new object on every render would re-run them (the redirect, the visit, the day filter's subscription). `useFollowLink` reads the same context, which is why the head's Up action needs no edit. A reader part rendered with no Docs screen above it sees no context and keeps the browser adapter.

**The layout choice.** `chooseReaderLayout(layout)` keeps its one argument: its callers are `DocsHead.tsx` and `commands.ts`, both held by other programmes this week (§11.2), and wave 1 edits neither. Instead `layoutPref.ts` gets the host's address the way `pwa/src/docs/readerLayoutHandle.ts` gets its handle: a module slot (`setReaderLayoutAddress`), set by the mounted Docs screen to its host's `here` and cleared on unmount only if still its own. Empty, it falls back to the inline `window.location` read the function has today, so `layoutPref.ts` imports no adapter. On the page the two agree. In the drawer no control makes a layout choice in this delivery; the slot keeps a palette Layout command opened over it (Waiting on you, item 3, if answered "the palette") from recording the session's address.

### 4.3 What is not on the port

The first draft put three presentation members on the port (`reveal`, `readerMode`, `sheetPortal`). None of them is the browser's Location or History, so they are off it:

- **Reader mode and the sheet portal** are a property of where the screen is drawn. `DocsScreen` takes one new prop, `surface: 'page' | 'drawer'` (default `'page'`). On `'drawer'` it sets no outside door (`setReaderModeHandle`), registers no reader place host (it hands `useReaderMode` the existing `NO_READER_PLACES` port), provides no reader-mode context, and tells `DocsReading` to provide no sheet portal (§5.3). With no reader-mode context the head draws no Layout row: the drawer has no Layout choice in this delivery (the coordinator's ruling), and the stored layout still applies, because `ReaderFrame` reads it. The page passes nothing and nothing changes.
- **`reveal`** is dropped. A portalled drawer is a child of `body`, so the transcript's scroller is not its ancestor and `scrollIntoView` cannot move it; the only ancestors left are the root and `body`. Build wave 2 measures that a fragment reveal in the plain view inside the drawer moves neither the window nor the transcript (§5.4). If either moves, the build stops and mails the coordinator, and a scoped reveal comes back as a port member.

**One implementation for one wave.** The repository refuses an interface with one implementation unless it is a port at an edge (repository instructions, Architecture). This port is at an edge: the browser's Location and History, every member of it. Build wave 1 brings the port and the browser adapter, with no change in behaviour, so the move can be proved on its own; build wave 2 brings the drawer adapter in the same pull request as the drawer that uses it. For one wave the port has one implementation; the plan records that in its Global Constraints. A flag inside `places.ts` was rejected: it would put a second decision in a module whose decisions `historyPlaces.ts` owns.

### 4.4 The drawer's visit

The drawer adapter's `openVisit` answers the same `Places` shape (`pwa/src/docs/reader/places.ts#Places`):

- `onPlace('overlay')` records that a figure is open and pushes nothing; `onPlace('overlay-closed')` records that it closed.
- `onHash(id, { push: true })` reports the explicit place (a jump the reader chose) and sets the entry's fragment; an unpushed `onHash` sets the fragment only, as the scroll report does today.
- `host(mount)` keeps the mount, so that Escape outside the frame can close an open figure (§6.1). It registers nothing with the dispatcher.
- `end()` forgets the mount.
- **The figure flag is cleared** at `host(null)`, at `end()` and whenever a new mount is kept, so a figure that was open in a frame that has gone never makes the next Escape do nothing.

The frame is still mounted with `onPlace`, so its figure and jump reports, and reader mode's figure flag in `ReaderFrame`, keep their meaning.

### 4.5 The drawer's own addresses

The drawer adapter's state is a list of entries (`{address, fragment, state}`) and an index, decided by a pure L1 module (`pwa/src/docs/docsDrawerHistory.ts`): follow pushes and drops any entries after the index, a replace rewrites the current entry, back steps down one. It holds at most 50 entries, dropping the oldest. These are memory, never browser history.

At close the drawer discards its Docs screen and its host; the next opening starts a new list at the link's address.

A follow to an address that is not a Docs page (defensive: the reader's in-app targets are Docs pages only, `pwa/src/docs/docLinkTarget.ts`) is handed to the session screen, which closes the drawer and moves the tab with `navigate(href, { replace: true })`, replacing the drawer entry (§6.4) so that Back from the new page returns to the session. That `navigate` is the session screen's, not under the Docs directory.

## 5. The drawer layer

This section says what the existing Sheet gives, what the drawer needs beyond it, and how the reader is sized and kept from scrolling the session.

### 5.1 What the Sheet gives

| The Sheet gives | Fact | The drawer |
|---|---|---|
| A modal | A Radix dialog: `role="dialog"`, focus trapped, the rest of the page hidden from assistive technology and its pointer events off while open (`useHidingFollowsOpen`), a scrim that closes on a click | Keeps it. The session behind is dimmed and inert while the drawer is open |
| Focus | `useSheetFocus`: the panel is focused on open; at close, focus returns to the element active at open | Keeps the open half; at close it returns to the element the seam handed over (§6.3) |
| A name | The dialog is named by the Sheet's `title` (`Sheet` when none is passed) | The drawer passes the document's name as `title` (§6.3) |
| A portal | `Drawer.Portal` into `SheetPortalContext`, by default `document.body` | Keeps it: the drawer is portalled to the body, outside `.app-shell` (§5.3) |
| Drag | vaul's drag, whole panel below 900 px; handle only in the `full` arm; none at a desk | Handle only, at every width |
| Width | Full width below 900 px; a centred dialog from 900 px (`size`) | A bottom panel at every width |
| Height | Content-sized below the top, or `full`'s full height | Two stops, sized by height (§5.2) |
| Escape | Radix closes the topmost dialog; `onEscapeKeyDown` can keep it open | Uses `onEscapeKeyDown` for the figure (§6.1) |
| Motion | The `--dur-*` tokens, 1 ms under reduced motion | Unchanged |

### 5.2 The arm

The drawer is a new, opt-in arm of `ui/src/primitives/sheet.tsx#SheetProps`, beside `full`, named `stops`. It takes the current stop and a setter, the names of its Expand, Collapse and Close controls, and a function that answers the element to return focus to. Only a caller that passes it gets it: `handleOnly = full || desk`, `repositionInputs`, the layers, the desk centring and every other default stay as they are for every other Sheet (A9).

The `full` arm is not widened instead, because it is the terminal's chrome (the dark well, the `z-drawer` layer, no side padding, no controls), and changing any of that would change the terminal (A9).

The arm:

- **Draws a bottom panel at every width.** Its one drag target is a real `Drawer.Handle`, at least 44 px tall, with `touch-action: none`. The handle is not a Tab stop and stays hidden from assistive technology, as vaul draws it (`aria-hidden`, no `tabindex`); Expand, Collapse and Close are its keyboard and screen-reader equivalents. A tap on the handle moves between the two stops and never closes; with no rest stop allowed it does nothing. A click that follows a movement past a small threshold is a drag's end, not a tap.
- **Draws its controls.** The document's name first, then Expand (at rest) or Collapse (expanded), then Close, as buttons in its bar, in that focus order, before the body. *Amended by wave 93 (D-9286):* the arm also takes `bar: 'caller'`, which the drawer passes. With it the arm draws no visible bar: the document's name stays the dialog's name for assistive technology only, the padding around the handle goes (its 44 px hit area and third of the width stay), and the caller draws Expand or Collapse and Close itself, at the end of the head's first row (§7.1), wired to the same stop and close. A `stops` sheet without the option draws its bar as above, unchanged.
- **Is sized by height.** The panel's height is the stop's height. Rest is 66 % of the visible height, rounded; expanded is the visible height less `--safe-top` and `--sp-6`, the top the `full` arm uses. Because the panel is never taller than what shows, the document scrolls to its end at either stop. vaul's snap points move a full-height panel down instead of resizing it (they write only a transform), hiding the reader's lower third at rest, so they are not used.
- **Reads the handle itself, and leaves vaul the close at rest.** Without snap points vaul 1.1.2, as its code reads (build wave 2, Task 2.0), does nothing on a handle tap; never starts an upward drag on an untranslated panel, and calls neither of its root callbacks (`onDrag`, `onRelease`) for one; closes on a downward release whose average speed is over 0.4 px/ms or which covers a quarter of the height, calling `onOpenChange(false)` before its root `onRelease`, so a close cannot be turned into a move to rest without leaving the panel shifted and the page's pointer events on; refuses every drag in the first 500 ms after opening; and takes pointer capture on press, so a mouse drag that ends on the handle is followed by a click. The arm therefore reads the handle itself. Capture-phase pointer handlers on vaul's `Drawer.Handle` measure every gesture, and the handle's click, guarded by the movement measured, is the tap (the arm's `onClick` replaces vaul's, which does nothing here). At rest, and at a short window's single stop, the arm passes no press or move handler, so vaul keeps its own: an upward drag is the arm's alone and goes to expanded, and a downward one is vaul's close. At expanded the arm passes its own press and move handlers, which replace vaul's (the handle spreads a caller's props after its own), so vaul never presses there and cannot close; a downward release goes to rest. The height transition is carried so that vaul's inline `transition`, written from the first drag on, does not replace it.
- **Opens expanded when rest is too short.** When 66 % of the visible height is under 320 px (a landscape phone, a short window), the drawer opens expanded and offers no Collapse.
- **Dims the session at both stops.** The scrim stays at its opacity whatever the stop.
- **Sits on the sheets' layer.** Its scrim and panel are on `z-sheet` (40), never `z-drawer` (50). A sheet opened from inside the drawer is also on `z-sheet` and is portalled to the body after the drawer, so it draws above the drawer by order. The Sheet's own comment records that mixing the two layer classes broke stacking once; the arm does not mix them.
- **Follows the keyboard itself.** `repositionInputs` is off, and the panel follows the visual viewport (§8.2).

Build wave 2's first step read this in vaul's code; its task note records each answer with the function it is in. vaul keeps the modal, the portal and the close drag at rest; the arm's own pointer reading moves between the stops. The arm's contract above is what the tests pin.

### 5.3 The sizing chain and the sheets inside the drawer

A portalled panel is a child of `body`, so none of the shell's rules reach it: `.app-shell:has(.docs-reader)` (which gives the shell `100dvh`), `.shell-detail > .docs-screen:has(.docs-reader)` (the flex column that gives `.docs-reader` its height) and the phone bar's `--safe-bottom`. That is wanted for the first: were the reader mounted inside `.app-shell`, that rule would match and resize the session's shell. The drawer therefore gives the reader its height itself, in a new stylesheet `pwa/src/docs/docsDrawer.css`: the panel's body is a flex column with `min-block-size: 0`, the drawer's `.docs-screen` is `flex: 1 1 0` in it, and the same descendant rules the page uses for `.docs-reading > .docs-leaf` and `.docs-reader` are applied under `.docs-drawer`. `docs.css` is not edited (it is held, §11.2).

Which sheets take the reading container's portal: `DocsReading` (`pwa/src/docs/DocsReading.tsx#DocsReading`) provides `div.docs-reading-portal` as `SheetPortalContext` only to its children, the body. The head is drawn outside it (`DocsScreen` renders `DocsHead` before `DocsReading`), so Share and Export already portal to the body; Print draws no sheet. The sheets that do take the reading portal are the reader frame's three (`pwa/src/docs/ReaderSheets.tsx`: the external-link, copy and copy-failed sheets), the mockup's sheet (`MockupView.tsx`) and the artifact launch sheet (`pwa/src/docs/artifact/LaunchSheet.tsx`).

Inside the drawer that portal would sit inside vaul's content, which carries a CSS transform while it is placed or dragged, and a transformed ancestor becomes the containing block of every `position: fixed` descendant, so those sheets would be laid out inside the drawer (inferred from CSS, not measured). The drawer has no reader mode, which is the portal's only reason, so on `surface: 'drawer'` `DocsReading` provides no portal and those sheets portal to the body, above the drawer (§5.2). Build wave 2 proves it with the external-link sheet, opened from a link to another site in a document in the drawer, at a phone and a desk width: its panel must be laid out over the viewport.

### 5.4 Scroll containment

The rule: nothing done inside the drawer may scroll the session behind it.

- **The frame.** The reader scrolls inside its sandboxed frame's own window; its jumps are the frame's own scrolls. Whether a sandboxed frame's scroll can carry into the console is measured in build wave 2, not argued here: after a jump and a figure's open and close, the session's transcript scroller (`chat-scroller`) and the window must not have moved.
- **Touch scrolling of the frame.** A touch scroll over the document scrolls the frame and leaves the stop and the session as they were. Build wave 2 measures it as far as a browser file can, with Chrome's synthesized touch scroll gesture over the frame; a real phone is a device receipt (§11.1).
- **The plain view.** Without a worker, after the frame fell back, or with the head's plain view on, the document is drawn in the console and a fragment is revealed with `scrollIntoView`. The drawer is portalled to the body, so the transcript is not an ancestor; build wave 2 measures that the window and the transcript do not move (§4.3).
- **The fragment link's address in the plain view.** Today the `fragment` arm of `DocLink` draws `href="#<fragment>"`, which a middle click or copy link resolves against the page's address. In the drawer that would be the session's address. From build wave 2 the arm draws the host's address plus the fragment; on the page that resolves to the same absolute address as today.
- **Overscroll.** The drawer's body and handle carry `overscroll-behavior: contain`; the page's base rule (`overscroll-behavior: none`) already stops the window.

## 6. Keys, focus and Back

This section settles what each key does while the drawer is open, in what order Escape closes things, where focus goes, and what the browser's Back does.

### 6.1 Escape

Keys pressed while focus is inside the reader's sandboxed frame never reach the console. The frame handles its own Escape (its figure, its quick jump, its menus) and reports none of them except in reader mode (`pwa/src/docs/reader/bridge.ts#ReaderMountInput`, `onReader`). So the drawer closes on Escape when focus is on the drawer's own bar, its head or a field of the Docs screen; inside the document, Escape stays the reader's. To close from inside the document, Shift+Tab reaches the drawer's controls, or Back closes it. This is an interim: a library report of an Escape the frame did not use is listed under Later.

Outside the frame, Escape closes the topmost layer first:

```mermaid
flowchart TD
  K["Escape, focus outside the frame"] --> A{"A sheet over the drawer?<br/>(the external-link, copy, mockup,<br/>artifact launch, Share or Export sheet)"}
  A -- "yes" --> A1["That sheet closes (Radix, topmost first)"]
  A -- "no" --> B{"A figure open in the frame?"}
  B -- "yes" --> B1["The figure closes<br/>(the kept mount's closeOverlay)"]
  B -- "no" --> C["The drawer closes;<br/>focus returns to the link"]
```
*Figure 6. Escape's order outside the frame. Each Escape closes one layer. The session's own Escape (`pwa/src/session/useEscapeInterrupt.ts#useEscapeInterrupt`, which interrupts a running turn) stands down while any dialog is open, so an Escape meant for the drawer can never interrupt the session's turn. Build wave 2 pins that.*

The browser's print dialog is the browser's own and modal; it closes before any of these.

### 6.2 The console's keys and the session's keyboard handling

| Key | Today | While the drawer is open |
|---|---|---|
| Ctrl or Cmd+K | `pwa/src/command/useShortcuts.ts#useShortcuts` opens the palette before its dialog check, so it opens over any sheet | Inside the document, the reader's own quick jump (the frame binds Mod+K). Outside it, by default nothing (Waiting on you, item 3) |
| `[`, `]`, `?`, `g` chords, `i` | Refused while any dialog is open (`keysOwnedBySurface`) | Refused, unchanged |
| `r` (reader mode) | Refused under a dialog, and offered only with no dialog mounted (`pwa/src/docs/reader/readerMode.ts#readerModeOffered`) | No reader mode in the drawer (§4.3); the head draws no reader-mode action |
| Plain typing | Goes to the focused field | Unchanged: a field in the drawer (the frame's search, a sheet's input) keeps its keys; the console's single keys are refused under the dialog |

Expand gives the room reader mode would, without entering it.

The session screen's keyboard handling runs today whatever is open: `useKeyboardInsets` in `SessionScreen.tsx` calls `pwa/src/lib/keyboard.ts#useKeyboardInset`, which listens to the visual viewport and scrolls the window to the top when the keyboard rises. A field inside the drawer would set it off. While the drawer is open the session screen switches it off (`active: false`) and reads the inset as zero, not its last value, so the keyboard rising for the drawer moves nothing in the session (A6).

### 6.3 Focus and names

- **The dialog's name.** The Sheet names its dialog by its `title`. The drawer passes the name of the page it shows: a document's file name, or a listing's section or project, derived from the drawer's current address by a pure helper in `pwa/src/docs/docsDrawerWords.ts` over the screen's own parser (`parseDocsPage`). It changes as the drawer follows a link.
- **Open.** Focus goes to the panel, so a screen reader hears that name.
- **Inside.** Tab order: the drawer's bar (its controls; the handle is not a stop), then Previous when it is shown (directly under the bar, D-9236), then the Docs head, then the document. The trap holds focus in the drawer.
- **Close.** Focus returns to the element the seam handed over, if it is still in the document. A command (L5, L6, L6b) hands over no element: for it, and for a link whose element has gone (its transcript row left the virtual list), focus goes to the element that was focused when the drawer opened, if it is still in the document, else to the session screen's root region. That region is made focusable for this (`tabIndex={-1}`), with `role="region"` and an accessible name from the session's display name. The session's header is not used because another programme holds it this week (§11.2).
- **Phone keyboard.** Returning focus never focuses the composer, so closing never opens the keyboard.

### 6.4 Back: the drawer entry

Opening the drawer adds exactly one browser history entry, the drawer entry, so that Back (a phone's Back gesture included) closes the drawer instead of leaving the session and losing an unsent message (A2, the coordinator's amendment; Waiting on you, item 1). Nothing inside the drawer adds another entry.

**What it is.** An entry at the session's own address, whose state is the session entry's state less its history number (`docsIdx`) and place (`docsPlace`), plus one key, `docsDrawer`, holding a token minted for this opening. It is pushed by one new function beside `navigate` in `pwa/src/lib/router.ts`, the entry's one writer: `history.pushState`, then the same synthetic `popstate` `navigate` dispatches through the one listener, so the dispatcher numbers the entry exactly as it numbers any routed push. It runs no view transition and no release reload, because the address does not change. It carries no `docsPlace`, so the decider (`pwa/src/lib/historyPlaces.ts#decidePop`) answers every pop onto or off it as the router's.

**How the drawer hears a pop.** The session screen subscribes through `onPop`, as `useLocation` and the day filter do: no new `popstate` listener, no pop host. The screen writes each opening's token to a ref before it pushes, and the subscriber reads the ref, never React state, because the push's own synthetic pop runs before React commits the open. A suspended drawer (§7.4) keeps its token, so it counts as open. After each router pop the subscriber asks a pure decider (`pwa/src/session/drawerEntry.ts`) what the entry now shown means:

| The entry shown | The drawer | Answer | What the session screen does |
|---|---|---|---|
| Any, when the pop is the push's own (heard while the opening's push runs) | Open | Stay | Nothing: a push that returned without writing an entry shows the session's own entry, and the drawer still opens (build wave 3) |
| Carries this opening's token | Open | Stay | Nothing (a Forward that returned to it while open; the push's own synthetic pop is the row above, which answers first) |
| Carries no drawer token | Open | Close | Closes the drawer without a history call: Back already left the entry |
| Carries a token | Closed, or another token | Step off | One `history.back()`: a dead drawer entry, reached by Forward after a close or by a reload |
| Carries no drawer token | Closed | Nothing | Nothing |

**One close, latched.** The session screen has one close function, which clears the token ref on its first call, so two calls in one tick step back once. Closes that step off the entry with one `history.back()`: the control, Escape, a drag and the scrim. Closes that never do: a pop (Back already left it), a leave to a non-Docs page (which replaces it, §4.5), a suspension (§7.4) and an unmount. The entry stays as a dead forward entry; **Forward does not reopen**: Forward onto it is stepped off. **A reload** with the drawer entry on top loads the session at its address; the session screen, finding a token and no open drawer on mount, steps off it once, latched so a development double mount steps back once.

**The router's duplicate entries.** `navigate` pushes even when the address does not change, so the session can stand on several entries with the same address. The decider never reads the address; it reads only the tokens and whether the pop is the push's own (the table's first row), so Back from the drawer entry closes the drawer whatever lies beneath.

**A Close racing a Back.** The latch sees calls, not traversals. If a Back is still in flight when Close calls `history.back()`, both steps run and the session's own entry is passed over: the reader lands on the page before the session, and an unsent message is lost. It takes two acts inside one traversal, in a real browser only; no test can pin it reliably, so it is listed under Later.

```mermaid
sequenceDiagram
  participant U as You
  participant S as Session screen
  participant H as Browser history
  participant D as Pop dispatcher
  U->>S: plain click on a Docs link
  S->>H: push at the same address, state plus token
  S->>D: synthetic popstate, which numbers the entry
  D->>S: router pop, the entry has this token, so stay
  U->>H: Back
  H->>D: popstate
  D->>S: router pop, the entry has no token, so close
  S->>S: drawer closes, focus to the link
```
*Figure 7. The drawer entry. One push at open, numbered by the one dispatcher; Back is heard as an ordinary router pop and read from the entry's token, with whether the pop is the push's own (never from the address). Closing by Close, Escape, a drag or the scrim ends with one latched `history.back()` instead.*

Build wave 2 proves it in real Chrome: open, then Back; open, Close, then Back; open, follow a link inside the drawer, then Back; the scrim, Escape and a drag each; a double close in one tick; Back while suspended; a reload with the drawer entry on top. After each, the session's entry position (`docsIdx`) and address equal their values before the open, the forward entry still carries the dead token, and Forward from there is stepped off; the session is still mounted, except after "open, Close, then Back", whose Back leaves the session as it would without a drawer. `history.length` is never asserted after a close: an entry stepped off stays.

## 7. The head, Open in browser, sign-in and failures

This section says how the Docs head behaves at the drawer's widths and what the drawer shows when sign-in is lost or a read fails.

### 7.1 The head's row

*Amended by wave 93 (D-9286, D-9287, D-9288): the drawer's chrome on one or two lines. Where Figures 1 and 2's bar row and §6.3's tab order differ from this section, this section holds.*

The head decides its layout as it does on the page: the compact head below the Docs compact width (`pwa/src/docs/DocsHead.tsx#DOCS_COMPACT_QUERY`, a media query on the window), and at a desk the row's stages (`useRowStage`, `pwa/src/docs/docsHeadWords.ts#ROW_STAGES`), which measure the row itself. The drawer spans the window's width at every size, so the window query and the row's own width agree with the page's.

The drawer has no bar of its own above the head. The Sheet's `stops` arm takes `bar: 'caller'`: it draws no visible bar, keeps the document's name as the dialog's name for assistive technology only, and drops the padding around the handle, whose 44 px hit area and third of the width stay. The head's first row is the drawer's **line one**, and it draws the page's name once. For a document:

| Width | Line one | Line two |
|---|---|---|
| 600 px and wider | Previous (when there is one), back, the crumbs, the page's actions, Page details, Expand or Collapse, Close | the branch, the short commit with its copy, the fresh chip, and the marks below |
| Below 600 px | Previous as an icon, back, the label, the page's icons that fit, Page details, Expand or Collapse as an icon, Close | the same facts, copy as its icon, and a fresh read's chip as its refresh icon; further lines when they do not fit |

*Table 7.1. The drawer's two lines. Below 600 px Previous (a step back through the drawer's documents, a curved arrow unlike back's chevron) and Expand or Collapse draw an icon, each with its word as its name and title; the label drops the served ref, which line two names.*

- **The bar's three.** The drawer provides them through a context (`pwa/src/docs/drawerBar.tsx`), which is the one way a head learns it is in the drawer; the Docs page provides none and draws what it always drew. Every head form draws Previous first and Close last in its first row. An address the reader refuses draws no head, so the drawer draws that row itself (`pwa/src/docs/docsDrawerPolicy.ts#drawerBarHome`). There is one Close and one Expand or Collapse in every state, and the three never fold: when the row is short its existing stages give way (the action words, then the middle crumbs, then Open in browser).
- **Previous and the place** (built in wave 84, D-9236; 2026-12-08, review 4643 m8). Previous runs the drawer's `goBack` and
  raises an `arrival` count, which the drawer hands to the Docs screen as its optional `arrival` prop. At each rise the
  screen honours the fragment the entry it stepped back to carries (`DocsScreen.tsx#honourIncoming`: the visit's
  `setFragment` and `receivePlace`), as it honours a direct load's once.
- **Only line one stays on screen.** Whenever the drawer body scrolls, line one sticks to its top on the sheet's own ground, including with a drawn reader and with Page details shut or open. The rest of the head stays in flow: line two and, on a listing, the crumbs and actions scroll behind the pinned row. The body's scroll padding clears the row for fragment and keyboard-focus targets when they can fit below it. A drawn reader normally scrolls in its frame. Its minimum is the smaller of 20rem and the body viewport height minus the pinned row and trailing padding, but never below 8rem. The frame top clears the pin at the end of body scrolling when at least 8rem fits below the row and padding. Below that, the pin can cover the frame top: with a 44 px pin, 8 px of padding and a 16 px root font, this is a body shorter than 180 px (for example, 172 px at 844×240 expanded). Only the open Page details panel is capped using the rest stop's height. The Docs page outside the drawer does not stick.
- **The phone's give-way.** Below 600 px line one cannot always hold every control at a whole tap beside the title or label. Copy draws its icon on line two, its word as its name and title. When the one bar's title or the phone row's label would fall below a whole tap, the row's own icons (the reader's tools and Reader mode, or Share, Export and Reader mode) move into Page details, last first, and are drawn at its top in the row's order (`pwa/src/docs/docsDrawerPolicy.ts#drawerFold`). Back, the title or label, Page details and the drawer's three never move.
- **Line two** (`pwa/src/docs/docsDrawerPolicy.ts#drawerLineTwo`) always draws the served branch, the short commit with its copy and the fresh chip, and whenever true: a draft's or a version's mark, a committed view the page asked for, the via sentence when it says something (a default other than origin/HEAD, local or origin when they disagree), every relation but agreement, the dangling-HEAD notice, a draft's entry mark and Open in browser at the row's last stage. It leaves out what says nothing new beside them (the default branch at origin/HEAD, exactly the ref asked for, local and origin agreeing, a plain committed source) and the details (the size, the time a range was read). Below 600 px a successful fetch younger than `DOCS_STALE_MS` shows only the refresh icon, with the age in its name and title. At the threshold or older, a successful fetch keeps the age in words. A stale lock is a failure, not an old successful fetch, and it also keeps its words. In the drawer, Page details draws the whole truth line, the age in words included, so each of those is one tap away: at a desk it is the first thing Page details draws; on a phone Page details opens with the icons the row moved (when any), then the whole path, then the whole truth line. The branch-fallback notice and "Updated to" stay directly under the head.
- **Heights, by form.** The reader frame's top, from the panel's top, was 204 px at 1280 and 900 (256 with Previous) and 156 px at 390 (208). At 600 px and wider it is at most 136 px, Previous drawn or not. Below 600 px the plain committed state read fresh is at most 148 px, Previous drawn or not, at 320, 360 and 390 (`pwa/browser/docsHeadBudgets.ts#DRAWER_FRAME_TOP_MAX`). On a phone a state with more to say (a draft, a version page, a wordy chip including an old successful fetch, an asked ref that disagrees) takes further lines rather than clip a word or pan sideways, and the served branch keeps at least 12ch when the line is that wide; for those states 343 px is a ceiling, not a target (`pwa/browser/docsHeadBudgets.ts#DRAWER_FRAME_TOP_WORDY_MAX`).
- **Tab order.** Line one from Previous to Close, then line two, then the document. Expand and Collapse are one button whose word changes, so a keyboard that pressed it keeps the focus.

### 7.2 Open in browser

`DocsScreen` computes the action's address from the address it shows and the explicit place for it (`openInBrowserHref`). In the drawer that address is the drawer host's, so the action opens the drawer's current document, its query (ref, `at` pin, variant) and its explicit place, and nothing of the session's address. The action is drawn only in the console's tab and only on a document the tree lists, as today. The browser proof clicks it in the drawer at a phone width and a desk width, after a link followed inside the drawer and after a jump, and reads the new tab's first address.

### 7.3 Print

While the Docs screen is mounted its print listeners are on the window. With the drawer open, the head's Print and the browser's own print both print the drawer's document, and the print sheet hides everything else in the body, the session included (`pwa/src/docs/print/printMount.ts`). With the drawer closed, nothing changes.

### 7.4 Sign-in and failures

- **Sign-in lost.** The app draws its sign-in cover (`pwa/src/components/LoginScreen.tsx#LoginScreen`) beside the shell. It is not a Radix layer, so under any open modal sheet it shows but cannot be reached: the modal has turned the page's pointer events off and holds focus. With the drawer open, a signed-out phone could not sign in. So when sign-in is lost (`pwa/src/lib/auth.ts#useAuthLost`), the drawer renders **no Sheet at all**: the Sheet unmounts at once, with no exit animation, and the drawer keeps its address, stop and drawer entry (the drawer component stays mounted and holds its host; the session screen holds the rest). When sign-in comes back the Sheet mounts again there and the Docs screen reads again.

  Closing the Sheet instead would not keep focus on the sign-in field. Sign-in is lost on any request answered 401, usually while focus is inside the drawer. The app mounts the cover, whose field takes focus as it mounts, in the same commit that closes the Sheet; the dialog's focus trap is still listening until that commit's passive cleanup, so it pulls focus back to the last element focused inside the drawer, and the exit animation keeps the content mounted while focus then falls to the page's body. Unmounting removes the trap before the cover's field can lose focus to it. The Sheet's own give-back (focus to the element active at open) runs when it unmounts too, so the arm reads `returnFocus` through a ref, never from the render that opened it, and gives focus back to nothing when it answers `'nothing'`, on an unmount as on a close.

  Build wave 2 proves it in real Chrome and in jsdom, and each case first moves focus into the drawer (presses Expand, or clicks into the frame), then loses sign-in, waits for the Sheet to be gone, and only then reads that the sign-in field has focus. A case that opens and loses sign-in at once passes whatever the code does, because the trap has nothing to pull focus back to. The same trap exists today for every modal sheet; fixing it for the others is not this programme's work, and the plan files it as a follow-up.
- **A read that fails.** The drawer shows the Docs screen's failure view (`pwa/src/docs/DocsFailureView.tsx`) with its Retry and its links, and those links follow inside the drawer. A document that is not found, a ref that does not resolve and a project that is owned elsewhere behave as on the page, through the drawer host.

## 8. Phone

This section covers what a phone adds: the handle against scrolling and selecting, the keyboard, safe areas and reduced motion.

### 8.1 The handle against the document

The handle (§5.2) is the only drag target (A7), above the drawer's bar, outside the frame, as wide as the panel's middle third. Touches in the document are the frame's: they scroll it and select its text, never reach the console, and so cannot resize the drawer. A drag on the bar or the head does nothing.

### 8.2 The keyboard

A field inside the drawer can open the keyboard: the frame's search, a sheet's field. vaul's `repositionInputs` watches focus in the console's DOM and cannot see focus inside the frame, so the arm turns it off and reads `pwa/src/lib/keyboard.ts#useKeyboardInset` instead, as the terminal drawer does. While the keyboard is up, the panel's bottom sits on the keyboard's top and its height shrinks with the visible viewport, at the same stop; the reader stays mounted (whether it keeps its place is measured in wave 2). The session's own keyboard handling is off meanwhile (§6.2).

### 8.3 Safe areas and motion

- The expanded stop's top is `--safe-top` plus `--sp-6` below the top. The panel's bottom padding is the device's own `--safe-bottom`: portalled outside the shell, it does not get the phone bar's height, which the scrim covers anyway.
- `viewport-fit=cover` is already set; nothing changes there.
- Motion runs on the `--dur-*` tokens, so under reduced motion a stop change and the open and close are instant (1 ms).

## 9. Where the coordinator's draft and the code disagree

The coordinator's private draft was written before #3877. Where it and the code disagree, the code wins.

| # | The draft | The code | What this spec does |
|---|---|---|---|
| 1 | Remove the automatic tab decision (`opensNewTab`) | Done by #3877; `opensNewTab` no longer exists | Nothing; the drawer starts from #3877's in-tab links |
| 2 | `startPlaces` "can register the global pop host on mount" | It registers the mounted frame in the dispatcher's one host slot (`setPlaceHost`) once the mount lands; the one `popstate` listener belongs to `popstate.ts` and is installed by the first `onPop` subscriber | The drawer's visit never calls `setPlaceHost`; the drawer entry is heard through `onPop` (§4.4, §6.4) |
| 3 | Escape closes the drawer | Keys inside the sandboxed frame never reach the console; the frame reports Escape only in reader mode | Escape closes the drawer from outside the frame; inside, it is the reader's, as an interim (§6.1) |
| 4 | "The current desktop Sheet is not draggable" | Confirmed, and more: from 900 px every Sheet but `full` is a centred dialog | The arm is a bottom panel at every width (§5.2) |
| 5 | A Previous control steps through traversed drawer documents | The coordinator's recorded decisions do not include it | A product choice for you (Waiting on you, item 2) |
| 6 | The generic `routedHref` "only recognizes" root-relative links | Confirmed; and a pasted absolute link to this origin's Docs opens a new tab on a plain click today, through `openExternal`, which has no modifier guard | Build wave 3 recognises it for Docs addresses only |
| 7 | Intercept at the keyed `SessionScreen`, "not the fleet action sheet" | The action sheet is mounted by the fleet's flows beside the shell, never by the session screen | The action sheet keeps today's in-place reader (L8) |
| 8 | Closing restores focus to "the session heading" when the link is gone | The heading lives in a file another programme holds | The session screen's root region (§6.3) |
| 9 | vaul repositions for the keyboard | It watches focus in the console's DOM only, never inside the frame | The arm follows the visual viewport (§8.2) |

## 10. Decisions

The coordinator agreed D1 to D12 on the design's second review round, each with the conditions written into the sections cited, and accepted the design after its last review with that review's edits carried. D13 to D16 are yours.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Where a plain activation is caught | A context in `useTabLink`/`useFollowLink`; transcript delegation; `navigate`; `inAppClick` | The context, host first; an anchor's host arm keeps the modifier guard (§3.2) | Agreed |
| D2 | What reaches the drawer | Transcript links only; every Docs link and command in the session screen | L1 to L6b; a link in another open sheet opens the drawer above it; the action sheet keeps its move (§3.1) | Agreed |
| D3 | The host seam | Flags inside each module; one port with two adapters | One port, Location and History only, the browser adapter in wave 1, the drawer adapter in wave 2 (§4) | Agreed |
| D4 | The drawer's own addresses | Browser entries; entries in memory | In memory, at most 50, private to one opening (§4.5) | Agreed |
| D5 | The drawer's layer | A new component; the `full` arm widened; a new Sheet arm | A new opt-in arm, `stops`, on `z-sheet`; `full` is the terminal's chrome (§5.2) | Agreed |
| D6 | Its width | The session pane; the window | The window, so the head's window query answers as on the page (§7.1) | Agreed |
| D7 | The reader sheets' portal | The reading container's; the body | The body: `surface: 'drawer'` provides no reading portal (§5.3) | Agreed |
| D8 | Escape inside the frame | Forward it (a library change); leave it the reader's | The reader's, as an interim; the figure flag cleared at every close and mount (§6.1, §4.4) | Agreed |
| D9 | Reader mode in the drawer | Offer it; leave it out | Out; Expand gives the room (§6.2) | Agreed |
| D10 | Focus when the link is gone | The session header; the session root; the composer | The element focused at open, else the session root as a named region; never the composer (§6.3) | Agreed |
| D11 | Print while open | Refuse; print the drawer's document | Print the drawer's document (§7.3) | Agreed |
| D12 | A follow to a non-Docs address | Ignore; close and move the tab | The session screen closes it and replaces the drawer entry (§4.5) | Agreed |
| D13 | Back | Leaves the session; closes the drawer | Waiting on you, item 1; the build takes: closes the drawer (§6.4) | Waiting |
| D14 | A drawer-local Previous | None; a Previous control | Waiting on you, item 2; the build takes Yes | Waiting |
| D15 | Ctrl or Cmd+K outside the frame | The console palette; nothing | Waiting on you, item 3; the build takes nothing | Waiting |
| D16 | A third, low stop | Two stops; three | Waiting on you, item 4; the build takes two, opening expanded on a short window | Waiting |

## 11. Build waves and proof

This section summarises the three build waves; the plan holds the tasks. Each wave fits one context, lands green alone, and runs the whole browser suite locally before hand-off, because a pull request's fast run skips the browser tests and the merge queue does not.

```mermaid
flowchart LR
  B1["Build wave 1<br/>characterize, then the host port<br/>and the browser adapter<br/>(no behaviour change)"] --> B2["Build wave 2<br/>the Sheet arm, the drawer,<br/>its adapter and entry,<br/>the link seam for L1 to L3"]
  B2 --> B3["Build wave 3<br/>L4 absolute links, L5 menu,<br/>L6 and L6b commands,<br/>Previous (if you say yes)"]
```
*Figure 8. The three build waves, in order. Wave 2 is not split further: a drawer without its arm would break A7 (no handle-only stops, no Expand and Collapse), and the browser tests drive the built app, so the drawer has to be reachable from a real link in the wave that builds it.*

### 11.1 What each wave proves

| Wave | Proof |
|---|---|
| 1 | Characterization tests, green on `main` before any move: every call site in §4.1, through the page, including the complete history state (length, each entry's state with visit ids normalised, each address) across a reader mount, a jump, Back and Forward, a figure's open and close, a redirect, a layout choice and the day filter. The same tests green after the move. A source guard that goes red when a Docs file under the seam makes one of the moved calls directly, and green once every one is behind the port. |
| 2 | In real Chrome at 390 and 1280 px: a document reference and a written link open the drawer at the right branch and fragment; the session's address, its scroll, the composer's text and its mounted screen are the same before opening and after closing; mounting, jumps, figures and links followed inside the drawer add no history entry; the drawer entry's Back and close cases as §6.4 lists them, by position and address, never by `history.length` after a close; the stops, sized by height, at a normal and a short window; Escape's order; focus back on the link; Open in browser's new tab address; the handle against the document's scroll and selection, and a touch scroll of the frame; the external-link sheet over the drawer; sign-in lost with focus inside the drawer, and regained; a modified click and a middle click still the browser's. |
| 3 | A pasted absolute link to this origin's Docs, a root-relative one and an absolute one to another origin, each plainly and modified; the session menu's item and the palette's command; the head's Up action inside the drawer staying in it; Previous if you said yes. |

A phone gesture is not proved by jsdom or by an emulated touch. The device receipts (a real phone's handle drag against the document's scroll, the keyboard up in the frame's search, the safe areas) are one item the coordinator raises after build wave 2.

### 11.2 Files another programme holds

A snapshot of the live claims, read on 2026-11-30 after the design's last review; it drifts, and the plan's table is the one a build reads. The coordinator re-measures it before each dispatch and asks the holders first.

| File | Needed by | Held for |
|---|---|---|
| `pwa/src/screens/SessionScreen.tsx`, `pwa/src/command/useShortcuts.ts` | Wave 2 edits both (the opener, the drawer, the drawer entry, Ctrl or Cmd+K), from its Task 2.6; Tasks 2.0 to 2.5 touch neither and may start | The overview card's wave B |
| `pwa/src/command/CommandLayer.tsx`, `pwa/src/inspector/OverviewDoorsSection.tsx` | Not edited (L6 and L6b run through `SessionFlows`) | The overview card's wave B |
| `pwa/src/session/SessionHeader.tsx` | Not edited (§6.3) | The overview card's wave B |
| `pwa/test/command-layer.test.tsx`, `pwa/test/docs-layout-row.test.tsx` | Run unchanged (wave 1: `docs-layout-row`; waves 2 and 3: `command-layer`) | The overview card's wave B |
| `pwa/src/fleet/settingsText.ts` (`inAppClick`) | Not edited; the seam sits beside it | The rebrand |
| `pwa/src/command/commands.ts` | Not edited (the layout choice keeps one argument, §4.2; the palette row's words do not change) | The rebrand |
| `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css` | Not edited: the Up action goes through `useFollowLink`, the drawer's rules live in `docsDrawer.css` | The focus-carry fix of wave 75 |
| `pwa/test/docs-desk-head.test.tsx`, `pwa/browser/docs-compact-head.browser.test.ts` | Run unchanged in every wave | The focus-carry fix |
| `pwa/test/docs-own-tab.test.tsx`, `pwa/browser/docs-own-tab.browser.test.ts`, `pwa/test/docs-tab-rule.test.ts` | Run unchanged in every wave | The rebrand |
| `pwa/test/fleet-characterization.test.tsx`, `pwa/test/instrument-shell.test.tsx` | Run unchanged in every wave | The rebrand |
| `pwa/src/lib/routes.ts` | Not edited: absolute recognition goes in a new file | The Flows wave |
| `ui/src/index.ts`, `pwa/src/styles/shell.css` | Not edited unless the Sheet arm needs a new exported type (then ask first) | The rebrand |

## 12. Promise delta

This design changes no Promise. It designs a way of opening the native Docs reader from a session; the build pull requests that ship it carry any Promise change.

```promise-delta
none - design of a reading surface of the native Docs reader programme; it ships no behaviour, and the three build pull requests carry any Promise change
```

## Where things stand

### Agreed

- The coordinator's recorded decisions A1 to A9 (§1.2), with A2 and A6 as amended in fix round 1.
- D1 to D12 (§10), agreed by the coordinator on the design's second review round with the conditions written into their sections.
- The design, accepted after its last review with that review's edits carried: lost sign-in unmounts the Sheet (§7.4), what vaul really reports about a handle drag (§5.2), the proof lists (§6.4, §11.1), a Close racing a Back (§6.4) and the smaller words; build wave 2 made them.
- Three build waves (§11), the first with no change in behaviour and no edit to a held file.

### Waiting on you

1. **Back closes the drawer.** The coordinator amended its own decision: opening the drawer adds one history entry, so Back, and a phone's Back gesture, close the drawer and leave the session as it was, with its unsent message. Closing it any other way steps off the entry, and Forward does not reopen it. The alternative is a drawer with no history at all, where Back leaves the session. Recommended default, which the build takes if you do not answer: **Back closes the drawer**.
2. **A Previous control in the drawer.** Following a link inside the drawer moves the drawer to another document. Should the drawer have its own Previous, which steps back through the documents opened in it and never touches the browser's history? Recommended default: **yes**, drawn directly under the drawer's bar (D-9236), hidden when there is nothing to go back to.
3. **Ctrl or Cmd+K while the drawer is open.** Inside the document it is the reader's own quick jump either way. With focus on the drawer's bar or head, should it open the console's palette (whose session commands would act on the session behind the drawer), or do nothing? Recommended default: **nothing**, so the palette never opens over the drawer.
4. **A third, low stop.** Should the drawer also rest low (about a third of the height), so that you can read the session and keep the document open? Recommended default: **no**, two stops (rest and expanded, opening expanded on a short window); a drag down past rest closes.

### Later

- A library report of an Escape the frame did not use, so that Escape inside the document can close the drawer (a library landing, then a small ccrc change).
- Every modal sheet hides the sign-in cover the same way the drawer would (§7.4): a follow-up outside this programme.
- `inAppClick` onto the shared plain-activation test, once its file is free (§3.2).
- A Forward over a dead drawer entry cannot reach an entry above it (§6.4); that page is reached again the way it was first reached.
- A Close made while a Back is still in flight steps back twice and leaves the session (§6.4); the latch cannot see a traversal in flight.
- Device receipts on a real phone: the handle against the document's scroll, the keyboard up in the frame's search, the safe areas (raised by the coordinator after build wave 2).
- Section comments in the drawer: designed by a separate wave, on the host this one builds.
- The installed app's receipt that **Open in browser** in the drawer launches the browser once (the same device check #3877 left open).
