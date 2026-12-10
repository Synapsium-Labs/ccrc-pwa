# Documents In Their Own Browser Tab

**Spec** · 2026-11-24 · Status: Approved (short design) · Related: [Desktop Polish Completion](../plans/2026-11-23-desktop-polish-completion.md)

## In short

At desk width, opening a document from the console no longer replaces the session being read. The document opens in a new browser tab, and that tab shows the Docs reader alone: no session list, no account strip, no console top bar. Each click opens its own tab, so several documents can be open at once while the session stays where it was. Phone widths are unchanged in this wave.

## 1. What changes

Today a Docs page is one of the console's screens. It is drawn in the detail pane beside the session list, so opening a spec from a session swaps the session out, and answering in that session, or in any other, means leaving the document.

```mermaid
flowchart LR
  subgraph Console tab
    S[Session being read] -->|click a document link| L{Desk width?}
  end
  L -- yes --> T[New browser tab: the reader alone]
  L -- no, a phone --> P[The Docs screen in the app, as today]
  T -->|link to another document| T
  T -->|link back to the console| C[Console, in its own tab]
```
*Figure 1. A document link leaves the session in place and opens the reader in a tab of its own.*

| Concern | Decision |
|---|---|
| Which links | Every link to a document from the console at desk width: a reference in chat, a programme's Spec link, ledger and epic links, the Docs item in the top bar, the command palette. |
| How many tabs | One new tab per click. No shared, reused tab: a reader keeps their place in each document. |
| What the tab shows | The reader only. Its own header (breadcrumb, ref line, Share, Export) stays as it is, plus one link back to the console. |
| A pasted or bookmarked Docs address | The same reader-only page. A Docs address never draws the session list at desk width. |
| A Docs tab made narrow | Stays the reader alone. A tab whose first page was a Docs address is a Docs tab at every width until it leaves Docs, so a half-width window beside a session does not turn into the phone console. (Changed 2026-11-24 after the first review; it was width-only.) |
| Links inside a document | To another document: the same tab, with the browser's own modified click for a new one. To a console page: never drawn inside the Docs tab. |
| Attention | A Docs tab raises no second copy of the console's toasts, sounds, badge or sheets, and holds no fleet stream it does not need. |
| Sign-in | A Docs tab that loses its sign-in shows the sign-in screen, as any page does. |
| Phone widths and the installed phone app | In-app navigation to a document is unchanged in this wave: a phone has no session list beside the document, and a second window there is disruptive. A console window narrower than the desk width behaves the same way, a known limit. |
| Reader Mode | Owned by the Docs reader programme. This change does not touch the reader's frame, its library bridge, export, share or the server's Docs routes. |

## 2. Approaches

| Approach | Decision | Reason |
|---|---|---|
| Open document links in a new tab, and draw a Docs route without the console around it | Chosen | The operator's ask as stated: read and answer side by side, many documents open at once. |
| Keep one tab and add a split view: document beside the session | Rejected | Does not give many documents at once, and halves the width of both. |
| A new tab that still draws the whole console around the document | Rejected | The session list and account strip are the noise the operator asked to lose, and a second full console doubles its notifications. |
| One named tab reused by every document link | Rejected | A second link would throw away the place in the first document. |

## Where things stand

### Agreed

- A document opens in its own browser tab as a reader-only page, without the left panel, so that many can be open at a time and the session stays put. (Operator, 2026-11-24.)
- Desktop polish builds it; the reader's head, frame, bridge, export, share and server routes stay the Docs reader programme's. (Docs reader coordinator, 2026-11-24.)
- One new tab per click; phone widths unchanged. (Coordinator's call, which the operator may overturn.)

### Waiting on you

- Nothing.

### Later

- The same for phone widths, if wanted.
- Reader Mode's Exit and Back on a Docs page that is the first entry of a new tab: the Docs reader programme adds that case to its own wave.
