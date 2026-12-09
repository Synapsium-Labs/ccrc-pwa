# One overview card for a session

**Spec** · 2026-11-29 · Status: Approved 2026-11-30 · Owner: the Desktop polish coordinator · Linear: none · Related: `pwa/src/session/SessionHeader.tsx`, `pwa/src/skins/refined/InspectorRail.tsx`, `pwa/src/inspector/`

## In short

A session's facts live in two places today: two lines of chips and facts in the header, and the Inspector, a column that only Refined draws and only at 1600 px and wider. This design puts every session fact in one **overview card**. The card is open as a column beside the chat wherever the session pane is 1280 px or wider, floats over the chat's right edge on a narrower desk, and opens as a sheet from a handle on a phone, in both skins. The header keeps the title, the status, a few doors and an Overview button. The operator chose this direction (approach A) on 2026-11-29, after seeing a similar card in another agent app, and approved this note on 2026-11-30 with two changes now in it: the card always open where there is room, and the phone's sheet. **Check:** the header that remains (section 2.1), the sections and their order (2.3), and the calls marked "my call" in section 3.

## 1. Context

What a session's screen shows today, measured by reading `main` at 40168e4b68 on 2026-11-29.

| Where | What it holds | When it shows |
|---|---|---|
| Header, title row | project crumb, session title, doors (Terminal, ⋯ More, Open PR), the Inspector toggle | always |
| Header, chip rail | status and clock, who it works for, account, repo, model, effort, branch, Goals door | always, wrapping at a desk |
| Header, facts line | running on / pinned to, graph, gated, Claude Code version, limit | always at a desk |
| ⋯ More menu | change model, change effort, browser tools, history, docs, terminal, the PR, move account, renew, restore, archive | on a tap |
| Inspector (Refined only) | Tasks, Mail, Helpers, PR, Routing, Lane, History | 1600 px and wider, toggled with `i` |
| Task and mail strips | the same tasks and mail as the Inspector, in the chat column | whenever the Inspector is not shown |

So the model, effort, account, PR and history each appear in two or three places. Below 1600 px, and in Instrument at any width, the Inspector does not exist at all. That is why it is hard to find (the operator could not find it on 2026-11-29).

## 2. Design

### 2.1 The header that remains

One line: the crumb and title, the status word and clock, then the doors: **Terminal**, **Open PR** (when the session has one), **⋯ More** and **Overview**. The chip rail and the facts line leave the header; their content moves into the card (2.3). A fault that needs attention now (limit reached, dead pane, a waiting question) still shows beside the status, so it is never hidden behind a closed card.

```
ccrc-pwa › Desktop Polish Wave   ● working 00:35  ⚠ limit 92%      [>_ Terminal] [Open PR] [⋯] [▤ Overview]
```

### 2.2 The card

- **Open whenever there is room (the operator, 2026-11-30).** Where the session pane is at least 1040 px wide (a 1440 px window gives that in both skins), the card is open as a column beside the chat, every time a session opens: no pin, nothing to remember. The Overview button and the `i` key fold it to a narrow rail for the rest of that visit, if the operator wants the width for a moment; the next session opens it again. *The fold, and that it does not persist, are my calls.*
- **Narrower desks** (a pane of 900 to 1039 px): the card floats over the chat's right edge, 320 px wide, top-aligned under the header, scrolling itself, opened by the Overview button or `i`. It closes on Escape, on the button, and on a click in the chat. The chat does not reflow. Hover never opens it, so a mouse crossing the header never covers the chat. *My call.*
- **The phone (the operator, 2026-11-30):** a handle at the foot of the session screen, above the composer. A tap on it, or a pull up, opens the card as a sheet with the same sections; a pull down or a tap on the handle closes it. It uses the sheet the phone already uses (modal, as today's sheets are), so the composer is one pull down away. *My call.*
- **Both skins**, at every width.

```mermaid
flowchart LR
  A["Session screen"] --> W{"Pane width"}
  W -- "pane 1040 px and wider" --> E["Card open as a column beside the chat (fold to a rail for this visit)"]
  W -- "pane 900 to 1039 px" --> F["Card floats over the chat's right edge, on the button or i"]
  W -- "phone" --> G["Handle above the composer: tap or pull up for the sheet"]
```
*Figure 1. Where the card stands, from one fact: the session pane's width.*

### 2.3 The sections, in order

Each section shows a count beside its name and a few rows, then "show N more". A section with nothing in it is not drawn, as the Inspector's sections already behave. *Amended 2026-12-02 (section 2.7): every section but Overview folds from its heading, the doors are rows, and a list shows four rows then "See all".*

| # | Section | Holds | Comes from |
|---|---|---|---|
| 1 | Overview | doors: Docs, History, Browser tools (Terminal stays in the header only) | today's ⋯ menu entries |
| 2 | Session | account and its limit, model, effort, branch, repo, Claude Code version, where it runs, context used | today's chip rail and facts line |
| 3 | Programme | who it works for, the Goals door, its run | today's coordination chip and Goals door |
| 3b | Work state | the session's goal, phase and its reason, the approaches it set aside, its artifacts and its next step; drawn only while the session keeps one | today's Work state strip in the chat (added 2026-12-08, section 2.9) |
| 4 | ~~Pull requests~~ | removed 2026-12-04 (2.8): the Landing section shows where the session's PR stands; the PR sheet stays in the command palette | — |
| 4b | Landing | the session's project's landing line: its status, its entries, where this session's PR stands in it, the pause control | today's `LandingLine` on the project card (the operator, 2026-11-29: "landing line could move over there too") |
| 5 | Tasks | the session's tasks | today's Tasks section and strip |
| 5b | Timers | the reminders the session set itself, with Cancel; drawn only while one is pending | today's Timers strip in the chat (added 2026-12-08, section 2.9) |
| 6 | Mail | its mail | today's Mail section and strip |
| 7 | Helpers | its subagents and background shells | today's Helpers section |
| 8 | ~~Routing and lane~~ | removed 2026-12-03 (2.8): the lane's meter moves into Session | — |

The card is built from the Inspector's shared sections (`pwa/src/inspector/`), which already read the open session and render nothing when empty, and from the header's own view (`sessionHeaderView`, `sessionFacts`) for the Session and Programme sections, so no fact gains a second reader and no new data is fetched. The ⋯ menu keeps every entry it has today.

### 2.5 Settled for the builder

These came out of a builder's read of the first draft; each is my call.

- **The task and mail strips** leave the chat column at desk widths only (900 px and wider), where the card holds them. Below 900 they stay as today. *The Timers and Work state strips leave it at every width (section 2.9).*
- **The fault beside the status** is the one attention marker the fleet row already chooses (`sessionFacts`' card facts: the limit at its existing threshold, a dead pane, a waiting question and the rest of that list). No new derivation, and the header and the row never disagree.
- **A click in the chat** closes a floating card and still does what it does (selects, presses, focuses): no scrim, nothing swallowed.
- **No stored choice.** The column is open wherever there is room, so nothing is kept per device; the old Inspector key is retired. `i` works in both skins.
- **Width** is the session pane's own width, re-measured live as the window or the left panel changes, not the window's.
- **Instrument's column.** The plan measures whether Instrument's frame can host a side column. If it cannot without a layout change, the card floats there open at a pane of 1040 px and wider, and the column waits for its own wave.
- **First load:** open at a pane of 1040 px and wider; closed below.

### 2.7 How the card reads: folding sections and rows (the operator, 2026-12-02)

The operator compared the shipped card with a reference overview panel and said it "still doesn't quite match", above all in its folding and unfolding. The reference is a panel whose sections fold from their headings: a folded section is one line holding its name and a count, an open one lists its rows, and each row is an icon and a one-line label. This section replaces 2.3's "a few rows, then show N more" and wave 219's single dividing line.

```
┌ Overview ────────────────────────────┐
│ ▤  Docs                              │   doors: one row each, icon and label
│ ⟲  History                           │
│ ⌗  Browser tools                     │
├──────────────────────────────────────┤
│ Session                           ⌄  │   chevron shows on hover or focus
│ ● lane-a   claude-opus   high        │
├──────────────────────────────────────┤
│ Pull requests (3)                    │
│ ⑂  #123  fix the header's wrap…      │   one line, cut with …, full text on hover
│ ⑂  #124  …                           │
│ See all                              │   past four rows
├──────────────────────────────────────┤
│ Helpers (28)                         │   folded: the heading line only
├──────────────────────────────────────┤
│ Routing                              │   folded
└──────────────────────────────────────┘
```
*Figure 2. The card at a desk after this amendment (fixture names).*

- **Every section but Overview folds from its heading.** The heading is one button, holding the name, the count in a small pill and a chevron. Click, Enter or Space folds or opens it, and the button reports open or folded to a screen reader. Folded, the section draws its heading line only. The chevron points down while open and right while folded. With a mouse it shows while the pointer is over the heading or the heading has keyboard focus; on a touch screen it always shows. *My call.*
- **The fold is remembered.** Each section's open or folded state is kept in this browser, the same for every session, until the operator changes it. The default is open for Session, Programme, Pull requests, Landing and Tasks, and folded for Mail, Helpers, Routing and Lane: those four are long or rarely needed, and a folded heading still shows its count. This is the sections' fold only: the card itself still keeps no stored choice (2.5). *My call.*
- **The Overview section's doors are rows.** Docs, History and Browser tools each take one row with an icon and a label, the height of a list row, instead of underlined links on one line. The section has no fold and no count.
- **List rows.** In Pull requests, Tasks, Mail and Helpers, each row is one line: an icon for its kind or state, then the label, cut with an ellipsis when it is too long. The full text is shown on hover and is in the row's accessible name. A row that opens something takes a rounded highlight under the pointer and on keyboard focus.
- **Four rows, then "See all".** A list shows four rows. "See all" opens the rest in place, and "Show fewer" folds them back. This replaces "show N more" and "show fewer".
- **A hairline between every section.** It replaces wave 219's single line after the doors.
- **At a desk the card is a panel:** rounded corners and a subtle edge, inset from the pane's edges by the spacing scale, on the column and on the floating card alike. On a phone the sheet is the panel.
- **Unchanged:** where the card stands (2.2), its sections and their order (2.3), the tokens, themes, fonts and the contrast gate. No new motion: a section opens and folds without an animation.

### 2.8 Fewer sections, goals and a visual history (the operator, 2026-12-03)

The operator went through the card section by section. This amends 2.3 row 8 and 2.7's fold defaults.

- **Routing is removed.** Its model and effort are the Session section's own chips. Its only extras, the words for a model or effort asked and not read back yet and two notes, are carried by the Session chips' pending mark; nothing is lost that the chips cannot show.
- **Lane is removed as a section.** The lane's meter (its binding window's percentage and reset) is drawn in the Session section, under the lane chip, through the same meter row.
- **Programme lists its goals** (approved, item 897). Unfolded, the Programme section shows the coordination line and then one row per plan epic of the session's programme: the epic's title, its done and total tickets as a small bar and a percentage ("Readable session chats 77%", the counts on hover and in the accessible name). The Goals door goes. A row opens the programme's pinned spec in the Docs drawer at that goal: the link is the spec's path with the epic's key as its fragment, and the spec marks the goal with `<!-- id:<epic key> -->` on its own line directly under the goal's heading, which the renderer turns into an anchor, so no new plan field is needed. The goal row is an ordinary in-app link (`useTabLink`, the address from `docsPageUrl` plus `#<epic key>`): under the session screen it opens in the Docs drawer, elsewhere it moves the tab to the Docs page. The link names the spec on the default branch, where a pinned spec lives. A spec without the anchor opens at its top, quietly. The drawer already scrolls to the anchor; the Docs reader adds a brief highlight of the heading on arrival (its wave, reduced motion respected). A programme with no plan shows the coordination line only. *My calls: the data source, the anchor convention, the bar.* Caveat shown honestly: an epic whose follow-up tickets keep growing reads low.
- **History becomes a timeline** (approved, item 897). A vertical line with one dot per event, its colour by kind from the existing tones, a short relative time and one plain sentence each, grouped by day; a gap in the journal is a dashed stretch of the line with its span. A tap opens the event, where what was observed and what was decided stay side by side, a disagreement in its own colour (ruling R3, unchanged). Oldest first stays the order, scrolled to the newest on open.
- **Docs becomes a section of the programme's documents** (the operator, 2026-12-03: "docs should also be a collapsable that captures all the docs relevant to this programme, splitting the specs and plans up is probably wise, what we want to show in docs is the critical docs, on unravel, and a SEE ALL button to open drawer with all docs browsable"). The Overview section's Docs door goes; a Docs section folds from its heading like the others, its pill the count of the programme's documents. Unfolded, it shows the critical documents under two small labels, Specs and Plans, one row each (an icon and the title, cut with an ellipsis), each an in-app link that opens in the Docs drawer. "See all" opens the drawer on a list of every document of the programme, grouped Specs, Plans and Notes, each opening in place. *My calls, recorded as a design call the operator may overturn:* the programme's documents are the ones its ledger links to under `docs/superpowers/` plus its own task notes (`docs/superpowers/programs/<slug>/`); the critical ones are those its ledger lists under a `## Key documents` heading, and with no such heading, the pinned spec and the newest plan the ledger links; the coordinator keeps that heading current. A session in no programme keeps today's single Docs door to its project's docs. The drawer's list view is the Docs reader's part.
- **Browser tools is a switch, not a door** (the operator, 2026-12-03: "Browser tools is just a switch, doesn't need a popup"). In the Overview section it is one row with a switch, On or Off, writing the session's browser routing field as the sheet's two rows do today; under it, small, the sheet's own line only when it says something (a change waiting for the next start, the box default it follows, a box that cannot take the field, disabled with the reason). The Browser tools sheet goes.
- **Worktrees fold too** (the operator, 2026-12-03, with a picture of the Session section's worktree list: "can worktrees also get the foldable treatment please?"). The worktree list leaves the Session section for a section of its own, Worktrees, right after Session, folding from its heading like the others, its pill the count, folded by default. Each worktree is one row, like a list row: an icon, its short name (the last part of its path, cut with an ellipsis), the full path on hover and in the row's accessible name; its two acts (Keep worktree, and the delegation state) sit at the row's end as small controls, not full-width buttons, same commands and gates. Four rows, then See all. *My calls: the section's place, folded by default, the row's form.*
- **Tasks follow the work** (the operator, same day: in a list of 50 tasks while task 25 runs, show 25 as running, 24, 23 and 22 before it ticked, 26, 27 after it, then an ellipsis, with a counter of the total). Folded to its window, the Tasks section shows the three tasks before the running one, the running one, and the two after it, in the terminal's order, with a "…" row where tasks are left out at either end; with no running task, the first unfinished one stands in its place; with everything done, the last six. The heading's pill reads the running task's place and the total ("25 / 50"). "See all" still opens the whole list. *My calls: the window's sizes and the pill's form; the counter counts this session's task list.*
- **The header (same day):** the PR door is removed from the header and the ⋯ menu (the card's Pull requests section stays). The ⋯ menu is removed at every width (approved, item 897): its three acts no door or row repeats, Move to another account, Renew now (a coordinator's) and Archive or Restore, become rows at the end of the card's Overview section, Archive in the danger tone behind its existing confirmation, each with the same gate and refusal words. On a phone the header's glyph doors keep their accessible names. See the visual polish design, section 3.1.
- **The Pull requests section is removed** (the operator, 2026-12-04, with a picture of the section reading "Pull request: ccrc could not finish reading the PRs in time. Retrying now." beside its Retry: "This PR function is useless compared to the Landing section, get rid of it."). This amends 2.3 row 4 and the line above. The card draws no PR section at any width; the Landing section (row 4b) is where a session's PR shows its place on the project's landing line. The PR sheet itself stays, reachable from the command palette's "Open the pull request", which the session screen already answers; the card adds no door for it. *My call: the sheet stays, since it costs the card nothing and its checks and retry have no other home.*

### 2.9 Timers and Work state move into the card (the operator, 2026-12-08)

The operator, 2026-12-08: "Can work state and timers pull into the side card? On mobile they can take up entire usable screen area." Until now both sat in the chat's strips, above the composer, at every width: the card never held them, even at a desk. On a phone the strips stack, and Work state alone can list a goal, a phase and its reason, the approaches set aside, the artifacts and a next step, which fills the screen above the composer. This amends 2.3 (rows 3b and 5b) and 2.5.

- **Both leave the chat strips at every width.** At a desk they are sections of the card; on a phone they are sections of the sheet the handle opens. Nothing of either is drawn above the composer any more.
- **Where they sit.** Work state follows Programme (row 3b): it is what this session is doing inside its programme's goal. Timers follows Tasks (row 5b): both are what is pending. Each folds from its heading like the others and is drawn only when it has something to show, as the strips are now: Work state when the session keeps one, Timers while a timer is pending. A failed read still says so, in the section, never as an empty one.
- **Work state's pill** reads the phase; **Timers' pill** reads the count of pending timers. Work state starts folded, since its body is long; Timers starts open, since a pending timer is short and has a Cancel.
- **A pending timer is never hidden on a phone.** While the sheet is closed, the handle above the composer says how many timers are pending beside its name ("Overview · 2 timers"), in its accessible name too, and nothing when none is. That count and the section come from one read of the session's timers, never two.
- **Nor at a desk (the operator, 2026-12-08, item 1042: "Put the count on the desk button inside wave 241 before it lands").** While the card is not showing (a floating card closed, or the column folded to its rail), the header's Overview button carries the same count beside its name, in its accessible name too ("Overview · 2 timers"), and nothing when none is pending or while the card is open, where the Timers section already shows it. It is the same one read as the handle's count and the section, never a third. It lands in wave 241, before that wave's pull request merges.
- **Mail, Helpers and Tasks keep their placement** (in the card at a desk, in the strips on a phone, as 2.5 says). Moving them off the phone's chat too was not asked for.
- The run page keeps its own Work state section as it is.

*My calls, recorded as one design call the operator may overturn: the two sections' places and fold defaults, the pills, and the handle's count. The desk button's count is the operator's; that it hides while the card is open is my call.*

### 2.6 The left panel, next

With the session's details in the card, the left panel can hold only what a person needs without entering a session.

**What the operator decides from it (their answer, 2026-11-30):**

1. Which coordinators need my attention.
2. Which programmes are stalled.
3. How close a programme is to completion.
4. How much work a programme has done so far.

And: programmes over repositories (the operator, confirmed 2026-11-30). The panel's grouping by repository is not the right shape: a repository is a data source, and one programme may read, use and push to several. So the panel leads with programmes, and a repository becomes something a programme touches, not the thing everything sits under.

**A first sketch (the direction is agreed; the rows' exact contents are my proposal, nothing built):**

```
NEEDS YOU (2)
  ● Desktop polish        waiting on you · a question, 4 min        wave 211 of ~
  ● Kit                   stalled 2 h · worker silent               ▓▓▓▓▓░░░ 5 of 8 waves
PROGRAMMES
  ● Lossless context      working · wave 6                          ▓▓▓▓▓▓░░
  ● Native Docs reader    working · wave 73                         ▓▓▓▓▓▓▓░
  ○ Overlord              idle since 09:12                          ▓▓▓░░░░░ 41 merged
SESSIONS WITH NO PROGRAMME (3)  ▸
```

- Each row answers the four questions at a glance: a waiting or stalled word (1, 2), a bar of done against planned from the programme's plan (3), and a count of what has landed (4).
- The repositories a programme touches show inside its row or its card, not as headings.
- Sessions outside any programme keep a quiet group, closed by default, like the empty projects today.

The data exists already: runs and their states, the stall watch, open asks and items, and each programme's plan (epics, tickets, checkpoints). Which of it the bar and the count read is for the plan, after the operator approves the direction.

### 2.4 What goes away

- The header's chip rail and facts line (their content is in the card).
- The Refined-only Inspector column and its 1600 px rule (the card's column replaces it).
- The task and mail strips in the chat column at desk widths (the card holds both); a new question still shows its own row in the chat, as today.
- The landing line itself on the project card in the left panel (the card's Landing section holds it); the project card keeps a one-line marker, "N in the landing line", that opens the same view, so a line with no open session stays reachable. *My call.*

## 3. Decisions

Ruled by the operator where marked; the rest are my calls, which the operator may overturn.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | One home for session facts | A one card for header facts and Inspector; B a title card beside the Inspector; C card below 1600 only | A: one place at every width removes the overlap | Agreed |
| D2 | How it opens | always where there is room; click and `i`; hover | Always open as a column where the pane is 1040 px or wider (the operator, 2026-11-30); below that click and `i`, never hover | Agreed |
| D3 | Column threshold | a pane of 1040 or 1280 | 1040: measured on the pane, a 1440 px laptop window gets the column (1280 would need a window of about 1700); below that the card floats | Proposed |
| D4 | Faults in the header | in the card only; beside the status | Beside the status: a fault must be seen without opening anything | Proposed |
| D5 | Phone | change now; later | Now: a handle above the composer opens the card as a sheet by tap or pull (the operator, 2026-11-30) | Agreed |
| D6 | Account strip across the top | fold in; leave | Leave: it is about every account, not this session | Proposed |
| D7 | The landing line | project card; the session card | The session card's Landing section (the operator, 2026-11-29) | Agreed |
| D8 | How sections fold | "show N more" under an always-open section; the heading folds the whole section | The heading folds the section, as the reference panel does (the operator, 2026-12-02); four rows, then "See all" | Agreed |
| D9 | Whether a fold is remembered | for this visit only; kept in this browser | Kept in this browser, per section, for every session: a folded Helpers stays folded on the next session | Proposed |
| D10 | Which sections start folded | all open; long or rarely needed ones folded | Mail, Helpers, Routing and Lane start folded; the rest open | Proposed |

## 5. Testing and proof

- Each section's content, counts and "show N more" in the shared inspector suite, red first.
- The header in both skins: a case per remaining door and the fault beside the status; the chip rail and facts line absent.
- Browser files at 900, 1280, 1440 and 1920 px in both skins, light and dark: the card is an open column wherever the pane is 1040 px or wider, on every session open, floats below that, never covers the composer, and the chat does not reflow when it floats. On a phone width: the handle opens and closes the sheet by tap and by pull, and the composer stays reachable. Before and after screenshots of the header.
- Keyboard: `i` opens and closes; Escape closes a floating card and returns focus to the Overview button.
- The pending-timer count (section 2.9): on the phone's handle while the sheet is closed, and on the desk's Overview button while the card is closed or folded to its rail, absent while it is open and when no timer is pending, from one read of the timers.
- The contrast suite over the card in every theme.

## Where things stand

### Agreed

- Approach A, one overview card replacing the header's fact lines and the Inspector (the operator, 2026-11-29).
- The landing line moves into the card (the operator, 2026-11-29).
- The card is open as a column wherever there is room (a pane of 1040 px or wider), and opens on a phone from a handle by tap or pull (the operator, 2026-11-30; section 2.2).
- The note as a whole (the operator, 2026-11-30: "Overall good").
- The card matches the reference panel's folding: sections fold from their headings, the doors and list rows are one-line rows with icons (the operator, 2026-12-02; section 2.7).
- The left panel leads with programmes, repositories inside them, and answers four questions at a glance: which coordinators need the operator, which programmes are stalled, how close each is to done, how much it has done (the operator, 2026-11-30; section 2.6).
- Timers and Work state leave the chat strips for the card at every width (the operator, 2026-12-08; section 2.9), and a pending timer's count shows on the desk's Overview button too (the operator, 2026-12-08, item 1042).

### Waiting on you

- Nothing blocks the plan. The calls D3, D4, D6, D9, D10 and sections 2.5 and 2.7 are mine: overturn any of them.

### Later

- New sections such as the session's documents and files, once the card exists.
- Whether Mail, Helpers and Tasks also leave the chat strips on a phone (not asked for; section 2.9).

---

*Written by Claude for the operator. Diagrams are Mermaid text.*
