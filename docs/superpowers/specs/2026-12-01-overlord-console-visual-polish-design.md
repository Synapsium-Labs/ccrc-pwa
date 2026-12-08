# Overlord console visual polish

**Spec** · 2026-12-01 · Status: Draft · Related: [Overlord rebrand](2026-11-29-overlord-rebrand-design.md), [session overview card](2026-11-29-session-overview-card-design.md)

## In short

Make Overlord easier to scan and nicer to work in for a full day. Start where the operator pointed: in a session, the conversation should read as the work, the header should identify it, and the overview should explain its state. Keep the approved brand and the two existing skins. Prove the visual direction on that one slice before applying it to the rest of the console.

## 1. What needs to change

In the supplied screenshot, the breadcrumb, session metadata, warnings, worktree paths, and large bordered controls occupy the same header region before the transcript begins. The problem is not simply that it is dark or dense: too many things look equally important. The overview work already addresses the structure, so compare against the merged overview layout, not against the screenshot alone. Do not spend a visual-polish change on moving controls already being moved.

| Approach | What it buys | Decision |
|---|---|---|
| Polish the existing hierarchy and shared primitives | More distinction between reading, navigation, and action without a new setting or layout | Proposed |
| Recolor the shell to match the logo | A visible change, but does not fix crowded hierarchy or inconsistent controls | Rejected |
| Introduce a new skin or rebuild the layout | A larger visual break, but duplicates maintenance and conflicts with approved navigation work | Rejected |

## 2. Visual direction

Treat the console as a working instrument, not a landing page. Spend the personality on the approved lockup and character; do not turn every panel into a terminal or every selected element green.

| Role | Phosphor baseline | Light baseline | Use |
|---|---|---|---|
| Canvas | `#0B0D0C` | `#F4F6F3` | The quiet reading plane |
| Surface | `#141715` | `#FFFFFF` | Attached chrome and grouped controls |
| Raised | `#1C201D` | `#EAEEEA` | Controls and overlays that need separation |
| Primary ink | `#ECF0EC` | `#1A201B` | Titles, prose, actions |
| Secondary ink | `#ADB6AE` | `#4E5850` | Supporting labels, never a substitute for disabled state |
| Accent | `#45D67E` | `#0E7B3F` | Focus, meaningful selection and the primary action, not decoration |

These are existing token values, not a new theme. Other themes keep their own semantic values. Use Geist for reading text and ordinary labels in Refined; keep Instrument's established typography while distinguishing metadata from actions by weight and spacing. Use Geist Mono where the product speaks in code, paths, commands or identifiers. Left-align the reading edge and section labels. Use a 4/8 px spacing rhythm where it improves alignment; preserve the existing density and target contracts. Prefer open grouping and one useful dividing line over boxed subsections. A normal idle state should read quietly; an actionable fault must still be legible without color.

## 3. Where the polish goes

The proposal changes visual hierarchy, not control ownership or order. The approved brand defines the application lockup, character, icons, and motion; the overview work defines the session doors, placement, ordering, and focus contracts.

Use main containing the shipped in-app brand (#3859), UI package alias (#3946), and wording (#3945). Keep the brand primitive, character and Refined bar compaction out of the pilot. If a later shared-chrome change touches those paths, send the rebrand coordinator the exact change before editing and verify the current claims. The upcoming UI import rename and console copy changes keep their existing owner; measure overlap before claiming any affected files.

```mermaid
flowchart LR
  B[Approved brand] --> S[Existing shell]
  O[Merged overview layout] --> A[Session pilot]
  S --> A
  A --> G{Desktop and phone proof}
  G -->|Pass| P[Programme navigation, Settings and other shared surfaces]
  G -->|Needs work| A
```
*Figure 1. Prove a single session slice before widening the work.*

```text
Desktop, when the pane fits an overview column
┌───────────────────────────────────────────────────────────┐
│ Existing app bar and approved brand lockup                │
├──────────────┬───────────────────────────┬────────────────┤
│ Programmes   │ Session title     Actions │ Overview       │
│ and sessions │                           │ Session facts  │
│              │ Conversation              │ Programme      │
│              │                           │ Landing        │
│              │ Composer                  │                │
└──────────────┴───────────────────────────┴────────────────┘

Phone: compact header → conversation → overview handle → composer
       the handle opens the existing sheet, not a second view of chat
```

| Surface | Proposed treatment |
|---|---|
| Header and overview | One coherent action family, visibly different from metadata. Align comparable controls and reading edges; avoid a row of equally loud outlined boxes. Keep existing labels, visibility gates, and hit areas. The 900 px wrap remains valid. |
| Transcript and composer | Give prose a stable reading edge and comfortable line length where the pane allows it. Keep code, diffs and terminal output independently scrollable. Keep Send and pending decisions unmistakable. Do not change the virtual list, anchoring, draft or keys. |
| Programme navigation | Carry the same typography and selection treatment into the approved programme-first layout. Do not add a competing reorg or repeat status facts for decoration. |
| Settings, queue and overlays | Apply the same control and spacing rules through the existing primitives. Preserve the Debug separation, existing empty/loading/error meanings, and nested overlay focus. |

### 3.1 Pilot round 2: fix what is visibly wrong (approved 2026-12-03)

The operator found too little visible improvement in the first round, which only quietened the header doors, the
metadata size and the card's headings. Round 2 stays on the session screen and fixes what a person can see is wrong or
wasted in the round 1 pictures. It may change layout and density; it still changes no colour token, font, brand
primitive or motion. Three parallel waves, each with its own before/after fixture pictures:

| Wave | Surface | Change |
|---|---|---|
| R2-A | Sidebar | A session row's status line ("working · ctx 95% · stalled 3h") stays on one line, cut with an ellipsis, never wrapping under or over its neighbours. The dispatch mode chooser drawn as a raw browser select becomes the design system's own control. The rail's top (session count, runs, New project, the mode chooser, the working and idle counts) sits on one or two lines instead of five. |
| R2-B | Conversation | Prose gets a reading edge: about 72 to 80 characters a line, centred or left-aligned consistently with the header; code blocks, diffs, tables and tool output keep the full pane width. A stretch of tool activity with one call draws one row, not three nested levels; a stretch with several calls keeps its header and one row per call, with no middle level for a group of one. The one-disclosure-per-stretch rule, the fold, the stable keys and the scroll anchoring stay. |
| R2-C | Header | The session title is one line, cut with an ellipsis, the whole title on hover and to a screen reader. The PR door is removed from the header and the ⋯ menu completely (operator, 2026-12-03: nobody opens a PR by hand); the card's PR section still shows the PR's state. The ⋯ menu's removal waits on the operator (item 897). |

> **R2-B desktop amendment (2026-12-05, D-9445):** On desktop, restore the chat-reading design's wider assistant prose caps: 90ch in Refined and 100ch in Instrument, bounded by the available pane. The narrower reading edge remains on smaller layouts. The alignment, tool disclosure, user bubbles and attachment limits do not change. This amends only the prose width above.

The overview card's own steer of the same day (remove Routing, fold the Lane meter into Session, goals with completion,
History as a timeline) is in section 2.8 of the session overview card's design and runs as that card's waves.

## 4. Acceptance

UI UX Pro Max's [quick reference](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/references/quick-reference.md) supplies the order: accessibility, interaction, layout stability, and consistency before decorative choices. Use the existing React design system. No new fonts, styles framework, runtime package, or external request for design data.

- Compare neutral fixture before/after views at 320, 390, 768 and 1280 px in both skins, light and dark. Also check around the actual overview placement boundaries and at enlarged text; no horizontal page overflow, overlapped controls or focus hidden by sticky chrome. Report explicitly if a fixture or a view was not measured.
- Keep normal text at 4.5:1 or better, meaningful non-text control and focus cues at 3:1 or better, and the existing 44 px phone control affordances. Run the existing contrast checks for every affected theme, not just the two review palettes. Preserve visible labels or accessible names, keyboard order, focus return, and reduced motion.
- Use a long title, long path, actionable fault, expanded tool output and a busy composer in fixtures. Prove that the transcript's first view gains clarity without losing reachable actions, status or reading space. Record header height and fit, not just subjective impressions.
- Preserve the rebrand's motion exactly. Add no ambient animation. Keep existing browser interaction and layout checks, plus exact-head review and landing requirements. Share only synthetic fixture comparisons through approved surfaces. Live capture is not part of this proposal.

## Where things stand

### Agreed

- The operator requested overall UI polish alongside the Overlord rebrand, using UI UX Pro Max.
- The approved brand and the existing overview and programme-navigation rulings remain the sources of truth.
- Round 1 (the session-screen pilot) merged; the operator found its change too small to see (2026-12-03).
- Round 2, section 3.1, approved (item 896, 2026-12-03), to take the same day's chat steers into account.

### Waiting on you

- This is a draft visual direction, not approval of implementation. The session pilot should make the hierarchy tangible before the same treatment reaches other surfaces.

### Later

- Expand beyond the session pilot only after reviewing its desktop and phone proof. Do not reopen brand identity or platform behavior in this work.
