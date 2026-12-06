# Programme screen: a work map, runs and claims, in the console's own look

**Spec** · 2026-12-03 · Status: Approved 2026-12-04 · Related: [Session overview card](2026-11-29-session-overview-card-design.md), [Overlord console visual polish](2026-12-01-overlord-console-visual-polish-design.md)

## In short

The operator showed a work map from another tool of theirs (a programme's goals and definition of done with two progress bars, then a phase, epic, checkpoint and ticket tree) and its runs and claims tab, and said: "This work map is brilliant in particular. If we did just one thing, I'd take that", "the runs and claims tab design is much better than what we have", and "you can improve the design I've showed you for programmes as well". This rebuilds the programme screen (`/programmes/:slug`) around three tabs, **Work map**, **Runs & claims** and **Waiting on you**, in the console's own themes and fonts, using the data the console already receives. The work map comes first and can ship alone. The Doctor section in Settings is a separate design.

## 1. What changes

Today the programme screen stacks cards: goals, a work card, waiting items, stored secrets and the runs list. Everything the reference shows is already in the console's data (`GoalsView`, `PlanView` and its `WorkMapView`, the runs frame and `GET /api/claims`); what is missing is the arrangement. This design keeps every fact and every action the screen has, and changes how they are drawn and reached.

```mermaid
flowchart TB
  H[Programme header: name, picker, counters, Pause] --> T{Tabs}
  T --> W[Work map]
  T --> R[Runs & claims]
  T --> Y[Waiting on you]
  W --> G[Goals and definition of done]
  W --> P[Phase, epic, checkpoint, ticket tree]
  R --> RT[Runs table]
  R --> CT[Claims table]
  R --> MF[Mail feed]
```
*Figure 1. The programme screen after this change.*

## 2. The header

- **Name and picker.** The programme's title, its slug in mono, and a picker listing every programme (title, slug, state), so the operator moves between programmes without going back to the fleet. *New.*
- **Counters,** each a small pill that opens its tab filtered: Active runs (n of the cap), Open runs, Stalled (danger tone when above zero), Waiting on you (warning tone, danger when an item blocks). They read the same facts the fleet summary and the stuck band read today; no second derivation.
- **Actions:** Refresh, and Pause or Resume for the programme (the existing pause door). The reference's "Stop-Guard" has no console equivalent and is not added.
- **Tabs:** Work map (default), Runs & claims (count of open runs), Waiting on you (count, danger when blocking). Stored secrets and the run history move into Runs & claims; nothing is dropped.

## 3. Work map

### 3.1 Goals and definition of done

One panel: the title, the pinned spec as an in-app link (it opens in the Docs drawer), the programme's state, its home project and the number of projects; the "in short" paragraph; then two progress bars side by side, **Tickets** and **Checkpoints met**, each "n/m (p%)", dropped items excluded, the bar in the theme's accent and in its success tone at 100%. Then the definition of done as a numbered list. **Improvement on the reference:** each item shows whether it is proved (the plan already carries `doneWhen[].proved`), as a tick in the success tone, and the list's heading reads "Definition of done, 4 of 6 proved".

### 3.2 The tree

Phases, then their epics, then each epic's checkpoints with their tickets, then the epic's tickets with no checkpoint under "Other tickets"; epics in no phase under "Not in a phase". Each level folds from its row.

- **Phase row:** its number and title, its state, "carried" when it carried work on, and on the right "n epics".
- **Epic row:** key in mono, title, state, project, the waves it ran in, "carried from" when it moved, and on the right **a small bar and "d/n done"** (an improvement: the reference shows the count only).
- **Checkpoint:** key, title, state (met in the success tone), its kind, and "met 4d ago" with the exact time on hover; a met checkpoint's evidence opens on click.
- **Ticket row:** key, title, state, project; its Linear identifier as a link when it has one; and one pill per run that worked on it, "W225 #4753 done", coloured by the run's state and opening the run.

**Improvements on the reference:**
- **It opens where the work is.** Done and dropped phases and epics start folded; the phase and epic holding a started ticket start open, scrolled into view, and the started ticket is marked as running. The operator's own folds are remembered per programme in this browser.
- **A filter row** above the tree: All, Open, Started, Waiting on you, Failed, and a text filter over keys and titles. A filter opens every level that holds a match.
- **Sync shown honestly:** an epic or ticket whose Linear sync failed or is pending shows that word, as the plan's `syncWord` already says it.

## 4. Runs & claims

Three panels, as in the reference, with the improvements marked.

- **Runs.** A table, newest first: run (number, kind, wave, ticket, project), state (and "stalled", and what it waits for), branch tip (short, copyable) and branch, suite, review rounds used of the cap, items done of total, last activity. **Improvement:** a review run sits indented under the work run it reviews instead of as a separate row, and closed runs fold into "Finished" below, so the table leads with what is live. Each row opens the run's own page, which keeps its actions (abandon, reclaim, keep).
- **Claims.** Active and recently lapsed claims: number and state, the path (bold) and its project, the run it belongs to (a link), the holder and intent, the lease ("expires in 12m"), and for an active claim a **Break** action, the existing operator-only door (`POST /api/claims/:id/break`), behind a confirmation that names the holder. *New in the console.*
- **Mail.** The programme's newest 40 mails: kind, subject, state and time; from, to and run; the body folded to two lines, opened on click; artifacts as chips.

## 5. Look

The console's themes, fonts and tokens, both skins: the reference's structure, not its palette. Panels with a header strip, pills for states (one tone table for every state word, so a state looks the same on every tab), hairlines between rows, tabular figures for counts. No new colour token, font or package; the contrast gate rules on the result.

## 6. Order of delivery

| Wave | What | Why first |
|---|---|---|
| 1 | The header and tabs, and the Work map tab (3.1 and 3.2) | The operator's "if we did just one thing" |
| 2 | Runs & claims (section 4), with the claims Break action | The operator's second pick |
| 3 | Waiting on you as a tab, the counters' filters, the picker's polish | Completes the screen |

Each wave keeps every fact and action the screen has today, proves it with before/after fixture pictures at 390, 768 and 1280 in both skins, and runs the existing contrast and layout checks.

## Where things stand

### Agreed

- The operator asked for the work map first, then runs and claims, and said the reference may be improved on.
- The console's own look stays (my call, the operator having not chosen between the options offered; it keeps the Overlord brand and every theme).
- The operator approved this design as written on 2026-12-04.

### Waiting on you

- Nothing.

### Later

- The Doctor section in Settings (its own design: a server route, both boxes, an auto-run and auto-fix setting).
- The reference's Decisions tab (the programme's calls) and transcript History, if wanted.
