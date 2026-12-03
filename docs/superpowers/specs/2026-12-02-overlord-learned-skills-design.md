# Lessons and learned skills: what the fleet learns from its measured successes and from you

**Spec** · 2026-12-02 · Status: Approved 2026-12-03 (item 902: "Approve as written, with all five recommendations") · Owner: the repository owner · Linear: none ·
Related:
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§9, §9.4, §9.7, §10.5),
`docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` (§6.3),
`docs/superpowers/specs/2026-11-27-kit-design.md`, `docs/superpowers/specs/2026-09-08-project-scoped-memory-design.md`,
`docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`

## In short

This designs two things you asked for on 2026-12-02: **lessons**, short rules learned from your corrections and served
to every session they apply to, and **learned skills**, procedures drafted from runs that went well. Together with the
**core skills** that ship with Overlord they make three tiers. Core skills and the SAFETY rules always win, and nothing
learned ever edits a core skill: a learned skill that deserves to become core becomes a reviewed pull request.

On 2026-12-03 you said the first draft was too manual: learning should run by itself, on measured success, and you
should be asked only about important things. This version is built that way.

- **Success is defined once and measured by the server**, never reported by a session. A work run succeeds when its
  pull request merged at the head the server verified with its required checks green, with no dequeue, accepted at
  review with at most one fix round, with no stall past the first check, with no revert or follow-up fix of its change
  within 14 days, and with no decline or digest correction from you on it (a correction typed as an item answer is not read yet:
  Later) (Table 8a). Each fact has one reader in the code,
  or is named build work. A fact a coordinator can move, or one whose watcher was off, reads `unmeasured`, never true.
- **Learning moves on that measure.** A drafted skill or an automatic lesson enters shadow once its checks pass and a
  canary a day later. Each run's arm (served or held out) is drawn at dispatch and stays its arm, whatever the brief had
  room to carry. The test looks only at 30, 60 and 90 counted runs. It acts on the success rate alone: a gain sends an
  item live, harm retires it. A lesson that quotes one of your own repeat corrections goes live on no harm, in its
  project, once the minimum sample is met. Too few runs never counts as no harm.
- **The test is weak at the fleet's real run counts, and the spec says so plainly.** At a few runs a week, a small
  effect in a quiet project will usually not reach a verdict, and the item retires by its clock. For the gain bar that
  is the safe direction: an unproven item stops being served (Table 8g). The harm test is weak too: "no harm" means
  harm was not detected, and one look catches a 15-point harm about one time in twenty-five. So the no-harm bar's
  safety rests on where the lesson comes from (your own correction, quoted whole, in its project, authorising nothing,
  one tap to overturn), not on the test.
- **The Overlord reviews; you overturn.** The Overlord, as the routine decision taker, may hold or retire an automatic
  entry with a reason. It can never advance one, and it never holds or retires a lesson of yours or anything waiting
  for you; there it may only raise an item. You see every move as a digest line with a one-tap overturn, never a queue
  to work through.
- **You decide only the important things** (Table 8d): widening to a role or the fleet; anything that names a command,
  touches SAFETY, security, credentials, accounts, spend or a programme's goals, or may repeat a pinned core clause;
  promotion to a core skill; absorbing our adaptations of plugin skills; and a lesson drawn from your own messages or
  instructions file, which raises an item. A typical week needs **no tap** for routine learning.
- **Your fast path (LS3).** "Make this a lesson" on your own whole typed text makes it a lesson
  at once, served to every session in its scope and never held out.
- **One store, not two.** Lessons and learned skills are new kinds of the fleet playbook's entries (Overlord design
  §9.7), with its one write path, its ladder and its holdout. No second learning lane is built beside it.
- **Your words stay where they are.** A lesson from a message to the Overlord is a reference the server renders when it
  serves it, never a copy in any store the server keeps, the card's included. A wipe removes the message, so the server
  renders and serves the lesson nowhere again; its retired row keeps only ids, offsets, its subject key and its title.
  The transcripts and history of the sessions that read the lesson keep it, as they keep a quoted mail. The drafter
  never reads a mail body rendered from the private store.
- **Delivered by Overlord, not by files in a home**, within the room each carrier really has: a short learned section
  inside the continuity card's short part for top-level sessions (up to 1,000 bytes, about 8 to 12 lines), once you arm
  its lane, which the lane switch allows only after the replay quiz's baseline exists; the full list on the card itself;
  and whatever room a dispatch brief leaves for workers, frozen for the wave. In version 1 automatic items reach
  workers only; top-level sessions get your lessons. Skill bodies and whole lessons are one read away.

**Design rule.** This removes the fleet's reliance on Claude Code's file memory (auto memory and its per-home memory
folders) as the carrier of your rulings, and on its skill loader for anything learned. It adds no new dependence: every
carrier is Overlord's own.

**What you decided:** on 2026-12-03 you approved this design on item 902, "Approve as written, with all five
recommendations": your mark (LS3), the basis of your publish (LS13), the success definition (LS15), the table of what
stays manual (LS17), and the automation thresholds (LS18) are Agreed, as recommended.

## 1. Context

This section records what you asked, what already exists on `main`, and what the source system does.

### 1.1 Your words

| When | Words, verbatim |
|---|---|
| 2026-12-02, on the decide item | "Yes: design lessons, learned skills and their review queue now, built after rebrand phase 3" |
| 2026-12-02, in chat | "So we'd have "core skills" that you've identified and then "learned skills"" |
| 2026-12-02, in chat | "Does this mean that learned skills could absorb some "installed" skills for example?" |
| 2026-12-03, on this design's review item | "it's TOO MANUAL, the operator should not have to babysit everything in order for learning to happen. There should be a system in place that automates learning based on SUCCESS. So we need to define success correctly in order for the learning to happen. Manual approvals will be too many and too difficult if everything is manual, maybe the manual stuff should happen only for important things?" |

*Table 1c. Your words that set this design's intent.*

The item offered three parts: lessons from your corrections, said outright or implied, kept per project and served to
every session; skills drafted from successful runs, with dedupe and a stale and archive lifecycle; and a proposed update
to a learned skill when a run did better than it. It also fixed one boundary: core skills, whose contract text tests pin
verbatim, are never edited automatically. Your words of 2026-12-03 moved the approvals from you to the measure.

### 1.2 What exists today

Measured on `main` at `a30607b232` by reading the tree, unless a row says otherwise.

| Piece | State on `main` | Where |
|---|---|---|
| Core skills: coordinator, worker, reviewer, history, linear | Built. Clauses pinned verbatim by tests; copied into every rostered home by the install spine; doctor's `skills` check compares each home with the shipped tree | `ccd/*-skill/SKILL.md`, `_inst_skills` in `ccd/ccrc`, `_check_skills` in `ccd/ccrc-doctor-checks` |
| The Overlord skill | Built. Staged once outside every home, loaded only by the `overlord` launch profile | `ccd/overlord-skill/SKILL.md`, `_inst_skills` |
| The kit | Built through its gateway wave: a store of packages, role then project then flow layers, a pin per session at first launch | `server/src/kit/`, kit design |
| The fleet playbook | Specified, not built. Only the case lane (`practice_cases`, in shadow) and the trigger table exist; no `practice_entries`, no door, no `practiceFor`, no `practice-v1` | Overlord design §9.7, §10.5; `shared/practice-triggers.ts` |
| Knowledge of the operator | The private store and its `operator_messages` table (with the actor of each message) are built; `entries`, About you and the feeds are W4 | Overlord design §9.1 to §9.4 |
| Item answers | Built. The tick door stores the answer text, but records neither who ticked nor whether the text was typed or a coordinator's option picked. An item may carry the run it was raised in; the caller supplies it | `server/src/coord/ledgersRoutes.ts`, `server/src/coord/ledgersStore.ts`, `pwa/src/ledgers/ItemView.tsx` |
| Digest corrections | Built: `POST /api/digest/correct` mails the correction to the line's coordinator and marks the row corrected, and coordinator clause 11 treats it as a ruling | `server/src/coord/digest.ts`, `ccd/coordinator-skill/SKILL.md` |
| The continuity card and its short part (the anchor) | Built. The server renders the card and fits the anchor under 1,500 UTF-8 bytes; the hook prints the anchor at a top-level start, and a 600-byte prompt form after an automatic compaction that brought no start. It answers `dark` until the `anchor-slot` lane, a row of the Shadow lanes card that you switch, is live; it is seeded `shadow`. Children make no card read | `server/src/continuity/anchor.ts#renderAnchor`, `ccd/session-hook.sh#@emit-context-print`, `shared/lane-arm.ts` |
| The dispatch brief | Built. The kickoff sentence plus the coordinator's brief, refused `oversize` above 8,192 bytes composed | `server/src/coord/dispatchDecide.ts`, `MAIL_BODY_MAX_BYTES` in `shared/api.ts` |
| Project memory | Built: one memory folder per project under `~/.ccrc/memory/`, linked into every home. Auto memory in plain sessions is stored as off by default, and takes effect once the launch-profile lane is live | project-scoped memory design, `shared/plainAutoMemory.ts` |
| Your instructions file | Yours alone. Overlord never edits it (the ruling of 2026-09-02) | the home's instructions file |

*Table 1a. What the design builds on. The two pieces it leans on most, the playbook and the operator model's entries,
are specified but not built yet. The readers of the success facts are in Table 8a.*

### 1.3 The source: Kiro Crew

Kiro Crew (Apache-2.0) was read through `gh` at commit `a3a9e5a481928e2317d6e52e418cb61e8610154a`, file
`docs/system-specs/modules/memory-skills-hooks.md`. #4002 took five other mechanisms from it; none is redone here.

| Its section | What it does | What this design takes | What it leaves |
|---|---|---|---|
| Lessons | One write path; substring and topic-overlap dedupe; a write reports what it replaced; lessons rank above every other memory | One write path that reports its outcome and what it superseded; lessons outrank inferred knowledge | Lexical "longer wins" deletion: here a clash is found by a key, and a clash with a rule of yours is raised to you |
| Lesson Extraction from Chat | A background pass extracts implicit corrections | Lessons from your repeat corrections, found as background work, quoting your words, measured before they go live | Saving them live at once: here they climb the ladder on the measure |
| Auto Skill Creation, Flow | Detect, generate, dedupe, pending queue, approval, live, archive if unused | The whole shape, with the approval replaced by the measure outside the important things | Generating inside a consolidation pass of one chat: here drafting reads only successful runs |
| Eligibility gate | At least five tool calls; skip a session that touched credentials | The idea of a gate | Tool-call count as the label; the credential skip waits for a recorder (Later) |
| Namespace; One slug space, one allocator | Learned skills live in their own namespace, one allocator for live and pending names | A `learned/` name space no core name can enter, one allocator | Files on disk: here the store is rows |
| Pending review contract | The review re-reads the candidate; Approve carries the digest it was shown; refusals are audited | The digest on approve and `stale-base`, for the entries you still approve | Script-bearing candidates: here a learned skill is text only |
| Refinement | Rewrites a live auto skill in place, off by default | A proposed update, measured against the live revision | Any in-place rewrite |
| Config | Off by default; 100 skills, pending candidates kept 30 days, stale at 30 days, archived at 90 | Off by default; the 30-day pending lapse; stale and archive clocks | Its cap of 100: ours are smaller (section 5.7) |

*Table 1b. The parts of Kiro Crew this design takes, by its section headings.*

### 1.4 What the evidence says

The Overlord design (§9.7) cites four findings, and this design is built around them, not against them:

- distilled lessons transfer, raw traces do not: so a lesson is one short rule, never a transcript excerpt;
- experience stored without a reliable outcome label makes agents worse than no memory (arXiv 2505.16067): so success
  is a label the server measures (section 8.1), a fact it cannot read cleanly reads `unmeasured`, and nothing is
  drafted from a run without the label;
- curated, focused skills help, self-written ones do not (arXiv 2602.12670): so no drafted skill goes live without a
  measured gain against the holdout, and harm retires it;
- a system that improves itself against a measure it can reach games it (arXiv 2505.22954): so the outcome is measured
  only from rows the server writes or you write, the arm is fixed at dispatch, the drafter cannot see a run's arm, the
  Overlord can only hold or retire, and in version 1 no learned item reaches a reviewer or an auditor (section 8.7).

No one of these guards is the whole answer. The label, the holdout's test and your hand on the important things stand
together.

## 2. The three tiers

Three tiers of what a session is told, each with its own writer, approver and scope.

| Tier | What it is | Who writes it | Who moves it to live | Scope | How it changes |
|---|---|---|---|---|---|
| Core skill | The shipped skills: their clauses and references | A pull request in this repository | Review, then merge | Every session with the role | Only by pull request; never automatically |
| Learned skill | A procedure for one kind of task, up to 4,000 characters, with a one-line index entry | Drafted by the Overlord from a successful run (section 5) | The measure: a gain against the holdout. You, only for the important things (Table 8d) | A project (default); a role or the fleet only by you | A new revision, measured against the live one; retires on harm or no gain, or by you |
| Lesson | One rule, at most 300 characters (§9.7's statement), with a one-line short form | Your own text, marked by you; one of your repeat corrections, quoted whole; or drafted from your words and published by you (section 4) | Your mark or publish, at once. The measure, for a lesson quoting your repeat corrections | The project the words were said in (default), a role, or the fleet | You edit or remove it; a newer lesson on the same subject supersedes it; an automatic one retires on harm or by its clock |

*Table 2a. The three tiers.*

```mermaid
flowchart TD
  S["SAFETY rules and<br/>operator-only acts"] --> C["Core skills<br/>pinned by tests"]
  C --> L["Lessons<br/>yours, then automatic"]
  L --> K["Learned skills<br/>measured procedures"]
  K --> W["What the session<br/>would do anyway"]
  X["A learned item that<br/>may contradict a tier above"] -. "flagged: held for you,<br/>never automatic" .-> R["You dismiss it:<br/>practice-contradicts"]
```
*Figure 1. Which tier wins. Read top to bottom: each tier overrides everything below it. A code check flags an item that
names a command or may repeat a core clause, and a flagged item never moves without you (section 8.4).*

- **The rule when tiers disagree.** SAFETY and the core skills win. A lesson beats a learned skill. A lesson of yours
  (basis `operator`) beats an automatic lesson. Between two lessons of the same basis, the narrower scope wins (project
  over role over fleet), then the newer.
- **Contradiction is judged by you, not decided by code.** Whether a text contradicts a core clause is a question of
  meaning. Code helps in two narrow ways: it runs the approval classifier's command lists over the command-shaped spans
  of a candidate (text in backticks or a code fence), and it measures word overlap with every core clause. A hit holds
  the candidate for you (Table 8d); a hit never refuses anything. You read it and dismiss it with
  `practice-contradicts` if it contradicts. If a lesson you mean to keep contradicts a core clause, the core clause is
  what should change, by pull request.
- **Promotion to core.** A learned skill of role or fleet scope that has stayed live and helped is offered for
  promotion, an important thing (Table 8d). Promotion is a request to the coordinator of this repository, which opens a
  pull request adding a reference or a clause, through the usual review; on merge the entry moves to `graduated` and
  stops being served. A project-scoped skill names a private project, so it never becomes core text in this public
  repository (section 5.5).

```mermaid
flowchart LR
  A["Learned skill,<br/>role or fleet scope,<br/>live and helping"] --> B["Offered for promotion:<br/>one item for you"]
  B -- "you promote" --> C["Request to the<br/>repository's coordinator"]
  C --> D["Core-skill pull request<br/>private-name scan,<br/>size ratchet, review"]
  D -- "merged" --> E["Entry graduated,<br/>no longer served"]
  D -- "closed" --> F["Entry stays learned"]
```
*Figure 2. The promotion path. A learned skill becomes core only through a reviewed pull request, started by your tap
and carried by a coordinator; the merge itself is what graduates the entry.*

## 3. One store with the playbook, and why not the kit

This section reconciles the new tiers with the two mechanisms that already own nearby jobs.

### 3.1 The playbook

The playbook (§9.7) already turns lessons into fleet practice: short, scoped entries, one write door, a replay, a
canary with a holdout, expiry and retirement, served just in time. Its "operator's fast path" already publishes a ruling
you stated as an entry that goes live at your tap, and its `narrow` entries already climb to live automatically on the
holdout's measure. Lessons and learned skills are the same job with two differences: they are served at the start of
work rather than at a refusal or stall, and a learned skill has a body longer than an entry's 300 characters.

| Option | What it means | Trade-off | Status |
|---|---|---|---|
| A. Extend the playbook | `practice_entries` gains a `kind` (`practice`, `lesson`, `procedure`) and the columns of Table 10a; §9.7's ladder, budget and holdout apply, with one new trigger kind and the departures of section 5.5 | The playbook's store and door are built earlier than W4b planned, so their first build carries these kinds | Agreed |
| B. A learned store beside it | New tables, a new door and a new review lane | A second mechanism for the same job, which the architecture rules forbid without a reason; two holdouts would compete for the same runs | Rejected |
| C. Lessons in the operator model only | Lessons are the Overlord's `entries` (§9.1) | The operator model is private by design and read only by the Overlord; serving it to every session is what §9.1 refuses ("A stored profile kept in view raises agreement sycophancy") | Rejected |

*Table 3a. Where lessons and learned skills live.*

**Recommended: A.** The operator model stays what it is, the Overlord's private knowledge of you. A lesson is the part
of it you want every session to follow, so the bridge is §9.7's own: publishing a ruling makes a playbook entry. When
the operator model's `entries` exist (W4), an About you entry gains a "Make it a lesson" action. The private store owns
what is known about you; the playbook owns what sessions are told.

**How a lesson and a procedure fill §9.7's fields.** Every field keeps its meaning; none is dropped.

| §9.7 field | For a lesson | For a procedure |
|---|---|---|
| `rev`, `supersedes` | as §9.7 | as §9.7; an Update is a new revision |
| `title`, `statement` | the subject's title; the statement is null when the lesson's words come from a message to the Overlord (a reference, section 4.5), else at most 300 characters | the name; the statement is the index line, at most 100 bytes, with the body in its own column |
| `trigger` | the new kind `start` with two keys, `card` and `brief`: served at the start of work | the same |
| `direction` | `widen`, always: code cannot read a sentence's direction. A lesson of basis `operator` never climbs the ladder: it is live at your mark or publish. An automatic lesson climbs it on the measure (section 8.3), a departure from §9.7, which gives both widening rungs to you (section 5.5) | `widen`, always, and it climbs on the measure, the same departure |
| `basis` | `operator` for your mark, and for your publish of a proposal drawn from your own words (a message to the Overlord, or a rule sentence of your instructions file); that publish widens §9.7's fast path, which covers only a ruling you stated (a departure, section 5.5; Table 8d's row "A lesson drawn from your own messages or your instructions file"; your choice LS13). `proposed` for every automatic lesson (quoting your repeat corrections, from a memory file a session wrote, or inferred): you did not state it as a lesson, so it is never `operator` (H29) | `proposed` |
| `sources` | row ids, such as `message:<id>` (with offsets for a span), `item:<id>`, `correction:<id>`, or a file reference for an import | run ids |
| metric and guard | an `operator` lesson: repeat corrections (section 8.2); a repeat raises an item, as §9.7 does for an `operator` entry. An automatic lesson: the effect test of Table 8b against the holdout | the effect test of Table 8b against the holdout |
| `state` | an `operator` lesson: `live`, then `retired`; a proposal waiting for your publish is `proposed`, and `lapsed` if nobody publishes it (section 4.4). An automatic lesson: §9.7's states plus `lapsed` | §9.7's states, plus `lapsed`, `stale` and `archived` (section 5.5) |
| expiry | none once `operator` (§9.7); 30 days for an unpublished proposal | the clocks of section 8.3 |

*Table 3b. §9.7's fields for the two new kinds. The new states extend §9.7's list; a `practice` entry never takes them.*

**One writer of each fact, folded into §9.7's.** §9.7's owner table names three writers of `practice_entries`: the
practice door, which takes typed ops; the operator's publish door; and the practice lane, for every automatic state
move (the replay, the canary split, expiry). This design adds no fourth. The Overlord's `propose-practice` op, its
hold, release and retire ops, and a coordinator's retro reach the practice door; your marks, publishes, approvals,
overturns and dismissals are the publish door's family; the clocks, the canary split, the check pass and every move the
measure decides are the practice lane's. All three apply a move through one apply step inside the store, so a rule
about a move is written once. Every serving, withholding and read goes through one exposure recorder, the "one serving
function" §9.7's owner table names, which `practiceFor` uses too. The two tables that record them, `practice_exposures`
and `practice_events`, are this spec's new tables: §9.7 says every serving is an exposure row and that retirements join
the authority journal, but defines no table for either. Only the reader differs: `practiceFor` serves an entry where
its trigger fires, and `learnedFor(session)` serves the `start` trigger. That is another moment, not another mechanism.

**The check pass stands in for the replay** of a `start` entry (decision LS12). §9.7 replays an entry over the last 60
days and retires it automatically on a contradiction. Whether a lesson or a procedure contradicts a pinned clause is a
judgement of meaning, so the practice lane runs Table 5b's check pass instead, and a flagged entry is held for you
(Table 8d), not retired automatically. §9.7's 60-day replay is unchanged for its own trigger kinds.

### 3.2 The kit

The kit (kit design) decides what a session is equipped with and pins it at first launch. A learned skill could ride it
as a package in the project layer. This design recommends it does not.

| Reason | Why it matters |
|---|---|
| The pin is fixed at first launch (kit K8) | A lesson removed or retired must stop being served at the session's next start, not at its next relaunch |
| A package's text loads as instructions | A learned item is text a model wrote and must be served fenced, as data (section 7.3); a skill file in a plugin folder cannot be fenced |
| Packages are immutable bytes, captured and checked on the test box, from sources you trust | A learned item is a row the measure moves; routing it through capture and trust adds a supply chain for text |
| Package bytes live on the fleet box | Learned items name projects and stay server data; a fleet-box copy is one more place to scrub |

*Table 3c. Why a learned skill is not a kit package. This is the recorded reason for a second carrier.*

The kit still matters at one point: a learned skill promoted to core (figure 2) ships inside the `ccrc` package, like
every core skill, so the kit carries it from then on.

## 4. Lessons

A lesson is one rule from your words. This section says where lessons come from, how a wrong one is avoided and
removed, and how they end.

### 4.1 Where lessons come from

Nothing becomes a lesson by being typed once. A lesson starts in one of three ways: you mark your own text; you correct
the same thing twice and the measure takes it from there; or a proposal drawn from your words waits for your publish.

| Source | Who selects it | Live when | Basis |
|---|---|---|---|
| Your mark, "Make this a lesson", on a message you typed to the Overlord on the record, taken whole | You | At once, at the mark (LS3) | `operator` |
| Your mark on a free-text answer you typed on an item, taken whole | You | At once, at the mark; the control is offered only once the tick door records the signed-in actor and that the text was typed (section 12, PR 2) | `operator` |
| Your mark on a digest correction you typed, taken whole | You | At once, at the mark; offered once the correction door records the signed-in actor (PR 2) | `operator` |
| Your mark on a part of any of the above, or on a message cut at the record cap | You | When you publish it, after the sheet shows the span against the whole | `operator` |
| A repeat correction: you corrected the same subject twice, in typed answers or digest corrections, in different words. The lesson quotes one of the two whole | The Overlord, as background work | On the measure, with the no-harm bar, in its project, once the minimum sample is met (section 8.3) | `proposed` |
| A feedback memory file a session wrote, imported (section 6) | The import pass | On the measure, with the gain bar; held for you when it states a permission | `proposed` |
| The Overlord's proposal from your messages to the Overlord: a message, a sentence of one, or an implied rule | The Overlord | When you publish it; it raises an item, since your words are yours to release (Table 8d) | `operator` (LS13) |
| A rule sentence in your instructions file, imported | The import pass | When you publish it; the import's sheet raises one item and never lapses (Table 8d) | `operator` (LS13) |
| An inferred rule from runs or dismissal reasons, not from your words | The Overlord | On the measure, with the gain bar (section 8.3) | `proposed` |

*Table 4a. The sources of a lesson. Messages sent off the record are never a source. A picked option is a
coordinator's text, and accepting a recommendation is not your statement (H29), so neither is ever offered the mark.*

- **The mark is your fast path, not the only way in** (LS3, Agreed). It is the operator's
  `from-source` door (Table 10b), session-gated, and it is offered only on text you typed yourself while signed in. The
  mark makes the whole text a lesson at once, with no second publish, served to every session in its scope and never
  held out. With sign-in dark the mark is not offered.
- **What the mark sets.** A subject key, proposed from the text and editable on the mark's sheet; the clash check of
  4.2 and any supersede rest on it. A scope: by default the project the words were said in (the item's project, the
  digest line's project, or, for a message to the Overlord, the project of the request or programme it was sent about;
  when the message names none, the sheet asks you to pick a project). A role or the fleet only by your explicit choice
  on the sheet, behind the account gate's step-up.
- **Never a span at once.** A span can drop a negation, so a part of a text, or a message the private store cut at its
  16 KiB record cap (which is no longer whole), waits for your publish tap after the sheet shows it against the whole.
- **Repeat corrections become lessons by themselves.** The Overlord's background pass reads the rulings feed (§9.2's
  S1) and groups your typed answers and digest corrections by subject. When the same subject is corrected twice in one
  project, in different words, it proposes one lesson through the practice door's `propose-practice` op with
  `kind: lesson`, citing both corrections. **The lesson's text is one of its source corrections, quoted whole, never
  the Overlord's wording**: the Overlord chooses which one and proposes the subject key, nothing else. So its words are
  yours and are already in `coord.db`, ruled to a coordinator. It is `proposed`, since you did not state it as a lesson,
  and it climbs the ladder with the no-harm bar (section 8.3), in its project only. No private-store text is copied
  (section 4.5).
- **Proposals from your messages wait for you.** The same pass may read your messages to the Overlord (§9.2's S2 feed)
  and propose a lesson from them. Such a proposal is held for your publish (Table 8d): it raises one Waiting on you
  item and sits in the Review tab. Untouched for 30 days it lapses; the lapse is a digest line and its item closes
  with it. With no Overlord designated, lessons come only from your marks and the import.
- **What your publish tap approves.** On a proposal, the Overlord's choice of text, scope and subject key, which you can
  change on the sheet. It is not you approving your own words a second time.
- **A command-shaped span holds a mark back.** A text whose backticked or fenced spans hit the classifier's command
  lists does not go live at the mark; it waits for your publish tap with the flag shown (section 2).

```mermaid
flowchart LR
  A["Your own text<br/>messages, typed answers,<br/>digest corrections"] --> M{"You mark it:<br/>whole, no<br/>command flag?"}
  M -- "yes" --> E["Live at once<br/>basis operator"]
  M -- "a span, a cut message,<br/>or a flag" --> Q["Review tab<br/>and an item for you"]
  A -- "the same subject<br/>corrected twice" --> RC["Overlord quotes one<br/>correction whole,<br/>basis proposed"]
  RC --> L["The automatic ladder<br/>in its project,<br/>no-harm bar"]
  A -- "messages to<br/>the Overlord" --> B["Overlord proposes<br/>from your words"]
  B --> Q
  I["The import"] -- "memory files,<br/>gain bar" --> L
  I -- "instructions file" --> Q
  Q -- "you publish" --> E
  Q -- "30 days, untouched;<br/>never an import sheet" --> X["Lapses,<br/>a digest line"]
```
*Figure 3. How a lesson is made. Your mark on your own whole text is live at once; a lesson quoting your repeat
corrections, or a memory file, climbs the ladder on the measure with no tap; anything drawn from your messages or your
instructions file raises an item and waits for your publish.*

### 4.2 Dedupe and clashes

- **A subject key, as the operator model uses.** Every lesson carries a short normalised `subject` (for example
  `push-cadence`). The door refuses a second live lesson with the same subject and scope unless it supersedes the
  first (`lesson-clash`), and a superseded lesson stays on record.
- **Near duplicates** are measured as word overlap: the Jaccard index of the two texts' sets of lowercase words, after a
  fixed list of stop words is removed. At 0.85 or more, the new candidate is dropped and the existing lesson's source
  list gains the new source, so nothing is lost; between 0.5 and 0.85 the candidate becomes a new revision of the
  existing lesson. The two numbers are Kiro Crew's audit thresholds, where they only tag clusters; here they act, so
  they are starting values: the lessons lane's shadow period (PR 4a) records every drop and every revision it would
  make on real lessons, and the numbers are set from that record before the lane goes live.
- **An automatic lesson never supersedes one of yours.** An automatic proposal on the subject of a live `operator`
  lesson, with different text, raises one item that shows both with their sources (Table 8d): your rule may have
  changed, and only you can say so. Between two automatic lessons on one subject, the newer is a revision, measured
  against the live one in its canary (section 5.6), never resolved silently. Kiro Crew's "longer wins" deletion is not
  taken.

### 4.3 Scope

A lesson's scope defaults to the project its words were said in (section 4.1): a correction on one programme's item is
that project's. Only you widen it, on the mark's or the publish sheet, behind the step-up; the measure never widens a
scope (Table 8d). **Every learned item, of every scope, passes the private-name check** (§9.4 rule 7) at entry and again
at every serving: a project's own items reach workers who write commits, pull requests and issues, and a project's
repository may be public. A fleet or role lesson also names no path, repository, branch, programme or person, the
playbook's rule for anything that crosses projects. A lesson from your own words may be fleet-scoped from one source,
because it is your rule; an automatic one is offered for widening only once two programmes' sources support it (§9.7),
and the widening is still yours.

### 4.4 Retirement

- An `operator` lesson never expires: it stays until you remove it or a newer lesson of yours supersedes it, as §9.7
  keeps an `operator` entry. Nothing automatic and no Overlord act retires or holds one.
- An automatic lesson retires on the measure: on harm at a look, and by the clocks of section 8.3.
- A proposal waiting for your publish lapses after 30 days (`lapsed`), Kiro Crew's pending period. A lapse is an
  automatic move: it writes a digest line, and the item the proposal raised closes with it. The import sheets of your
  instructions file and of plugin adaptations never lapse.
- A lesson whose source message is wiped retires with it (section 4.5).
- Every lesson shows when it was last served and how often. A lesson not served in 90 days is marked quiet on the list;
  quiet is a hint for you, not a retirement.

### 4.5 Your words stay in the private store

The Overlord design's §9.4 rule 5 applies unchanged: your words to the Overlord never sit in `coord.db` as text. Two
mechanisms carry it out for lessons, and a third keeps them out of drafts.

- **A reference, never a copy.** A lesson from a message to the Overlord stores `message:<id>`, and a span of one
  stores `message:<id>` with its start and end offsets; neither stores text. The server renders the words from the
  private store each time it serves them, as `GET /api/mail/:id` renders a quote today, and each render leaves a line
  in the private store's read ledger, as that route does. A shared `coord.db` snapshot carries none of them.
- **Resolved by a read, wherever it is carried.** Such a lesson never rides a dispatch brief, the anchor or the card as
  text: its line there names the lesson's subject and the read that renders it (`overlord-api learned show <subject>`),
  and the session resolves it with that one read at its start (section 7.1). On the card it is the same reference line,
  so its words never enter the card's stored facts or the card's snapshot in `coord.db`. A stored brief or snapshot
  therefore holds no words of yours. A wipe removes the message, so the server renders and serves the lesson nowhere
  again; its retired row keeps only ids, offsets, its subject key and its title. The transcripts and history of the
  sessions that read the lesson keep it, as they keep a quoted mail.
- **Kept out of drafts.** The drafter's read of a run's history omits every mail body rendered from the private store
  (relay and kickoff quotes), so a procedure cannot pick up your words from a run. Every drafted body, automatic lesson
  and Update passes §9.4's rule 6 (the `overlord-only` refusal) and rule 7 (the private-name check) before shadow.
  **Build work** (PR 7) adds a backstop: the private store will answer whether a text contains a run of at least 12
  words of any stored message, without returning the message, and a hit will refuse it (`egress-refused`, rule 7's one
  word). It is a backstop, not a wall: it cannot catch a message shorter than 12 words, or a paraphrase. Nor can
  anything catch a session's own restatement of a line it was served, which stays in a history the drafter reads; that
  is a residual (section 8.7).
- **Nothing automatic rests on a message.** Every proposal the Overlord drew from your messages waits for your publish
  (Table 8d), so automation never moves a message's words to a session without you.
- **Your controls apply to lessons** (§9.4 rule 11): pausing learning stops drafting, stops the automatic ladder's
  upward moves and stops new marks on messages; excluding a feed or a project stops lessons from it; a wipe retires
  every lesson whose message it removed. A wiped message has nothing to render, so a restored `coord.db` cannot bring
  its lesson back: the reader finds no text and retires the row. The controls and the privacy journal's learning events
  are the Overlord's W4 (§9.4 rules 11 and 12), so lessons from messages ship after W4 (PR 4b, section 12); the read
  that finds a missing message is built.
- **Answers, digest corrections and your sheet edits** already live in `coord.db` as text, and a lesson may quote them
  and ride a brief or the anchor as text. A lesson from your repeat corrections quotes only these.

### 4.6 The risk of implied lessons, and how you see and remove one

An implied lesson can learn the wrong rule from a passing remark ("not now" read as "never"). Four guards:

1. **Two corrections, quoted, not one remark.** A lesson quoting your corrections needs the same subject corrected
   twice in one project, and its text is one of those corrections quoted whole; a single remark never becomes one, and no model
   rewords your correction into a rule. Anything implied from your messages waits for your publish.
2. **Measured before it is served to everyone.** In canary it is withheld from a fifth of runs; harm on the success rate
   at a look retires it, and it goes live only once the minimum sample is met.
3. **Every lesson is shown with its whole source**, its date and the item or correction, one tap away, and every move
   is a digest line you can overturn with one tap.
4. **One tap removes a lesson** from the list, from its digest line, or from the line in the console that shows what a
   session was served. Section 7.1 says when a removal reaches each kind of session; a removed or overturned lesson is
   never proposed again from the same source.

This is one guarantee automation changes: in the first draft nothing implied was served before you published it.
Section 8.6 says why the new rule is still safe.

## 5. Learned skills

A learned skill is a procedure for one kind of task, drafted from a run that succeeded. This section covers which runs
count, how a draft is made and checked, what you see, the lifecycle and the caps.

### 5.1 Which runs are sources

A run is a source only when its success label (section 8.1) reads `success`. The label uses only rows the server writes
from its own measurement, or yours; the worker's `suite:` line is the worker's own report about itself, so it does not
count.

| Source | When | How it climbs |
|---|---|---|
| A run labelled `success` | Offered to the drafter once its label is final, 14 days after its merge | The automatic ladder (section 8.3) |
| Your on-demand draft, "Draft a skill from this run" | Any run labelled `success`; any other is refused `not-eligible` | The automatic ladder |
| Your on-demand draft in a project without the landing line | A merged run you choose, merged as its close recorded, which reads true on every fact of Table 8a but the two landing facts (merged at the verified head, required checks green) | Shadow and canary automatically; canary to live is your tick, since no run there can be labelled and so no effect can be measured (Table 8d) |
| A better run of a live skill | Section 5.6 | The automatic ladder, against the live revision |

*Table 5a. What makes a run a source. A project without the landing line labels every run `unmeasured`, so nothing is
drafted there by itself.*

The label is one guard of three, not the whole answer to arXiv 2505.16067: the holdout's test and your hand on the
important things stand beside it. Three recorders that would tighten it do not exist yet: a durable record of hook
denies on a run, a record of the tools a run used, and a record of a secret path being read. They are in Later; until
they exist, the egress mask (section 7.4) is what keeps a secret out of a draft.

### 5.2 Drafting

- **Who drafts: the Overlord, as background work** (§9.2, band 4 of its inbox), offered a successful run once its label
  is final. It reads the run's history through its history door and returns a declared record: a title, a one-line
  index entry, the scope, the source run ids, and the procedure. The procedure is the Overlord's text and is stored as
  untrusted data.
- **What the drafter reads, and what it never sees.** The history door serves the drafter a run's history with three
  things removed: the learned section of every brief, every `learned list` and `learned show` read, and every mail
  body rendered from the private store. So it is never shown which arm a run was in, and never reads your words to the
  Overlord as mail (section 4.5). One residual stays: a session's own turn text that restates a line it was served
  remains in the history (section 8.7). Its record then passes the check pass (section 5.3) before shadow.
- **The coordinator's retro may point at a run.** A retro item (§9.7's retro, which that design calls clause 24 as a
  working name; on `main` the number 24 is now the Overlord clause, and the retro takes its number at its merge) can
  name a run as a good source; the drafter reads it first. No coordinator or worker drafts a skill: the research says
  the agent that did the work is the wrong author.
- **On demand.** Table 5a's rows.
- **Scope starts at the project.** A skill drafted from one run is project-scoped, whatever the drafter proposes. When a
  run of a second programme confirms it (the drafter cites both, and §9.7's cross-project rule then applies in full), it
  is offered for widening to a role or the fleet, and the widening is yours (Table 8d).

### 5.3 Checks before a draft enters shadow

| Check | Rule | Outcome |
|---|---|---|
| A secret | The egress mask would change the text | Refused, `entry-masked`: never stored masked |
| Your words and private names | §9.4 rules 6 and 7, at every scope, and, once PR 7 builds it, the private store's 12-word match (section 4.5), a backstop that misses a message under 12 words | Refused, `egress-refused`, with no detail, as rule 7 answers |
| Against learned skills, high overlap | Word overlap (section 4.2) of 0.85 or more with a live or waiting learned skill | Dropped; the existing skill's sources gain the run |
| Against learned skills, partial overlap | 0.5 to 0.85 | A new revision of the existing skill (section 5.6) |
| Against core skills | Word overlap of 0.5 or more with a core clause or reference | Held for you: "may repeat core" |
| Command-shaped text | The approval classifier's command lists, run only on backticked or fenced spans | Held for you: "names a command"; you judge whether it names an operator-only act |
| An important topic | One fixed word list (credentials, secrets, tokens, keys, accounts, logins, billing, spend, models, pools, quotas, goals, SAFETY, deletion, merging, force) matched as whole words, case ignored | Held for you: "important topic" |

*Table 5b. The check pass. The first four are mechanical and act; the last three only hold the entry for you, because
whether a text repeats or contradicts a core clause, or touches an important area, is a judgement you make. A hold
never refuses; it only stops the automatic ladder for that entry. The private-name check runs again at every serving
(section 7.4).*

The classifier's lists match command text, not prose: run on a whole paragraph they would flag ordinary words such as
"roll", and a paraphrase would pass. Restricting them to command-shaped spans keeps the flag meaningful. The topic word
list errs the other way: it holds some harmless text for you, which costs a tap, never a wrong serving. Neither is a
wall; section 8.6 names what passes them.

### 5.4 What you see: the digest, and the Review tab for what is yours

- **The digest.** Every automatic move (into canary, to live, retired, lapsed) and every hold or retirement by the
  Overlord is one digest line: the item, the move, the record that decided it, and **Overturn**. Overturn undoes the
  move with one tap (section 8.5). Nothing in the digest waits for you.
- **The Review tab holds only what is yours**: entries held by Table 8d, proposals drawn from your messages and the
  import sheets of your instructions file and plugin adaptations, offers to widen and offers to promote. A row is
  badged **New** or **Update**, as Kiro Crew does. An Update shows the live text and the proposed text one above the
  other on a phone and side by side on a desktop.
- **Approve carries the digest of what you were shown.** If the candidate changed since you opened it, approve refuses
  `content-changed` and the sheet reloads. An Update whose live skill moved since it was drafted refuses `stale-base`.
- You can edit before approving, choose the scope (within section 5.2's rule), or dismiss with an optional reason. The
  reason, from the closed list of section 10.3 (`practice-contradicts`, `other`), becomes a source the Overlord reads for
  inferred lessons about what not to draft.
- **An item for each important thing.** A held entry, a proposal drawn from your messages, your mark on a span or on a
  cut message (which waits for your publish, section 4.1), an import sheet, an offer to widen, an offer to promote, a clash with a lesson of yours (section 4.2), a repeat correction of a lesson of yours,
  and the Overlord's flag on a lesson of yours each raise one Waiting on you item, in the Overlord's own programme,
  since a fleet or role entry has no other programme to sit under. When the entry lapses, its item closes with it.

### 5.5 Lifecycle

A learned skill climbs §9.7's ladder with its two widening rungs made automatic on the measure (section 8.3), outside
the important things of Table 8d, which stay yours.

```mermaid
stateDiagram-v2
  [*] --> proposed: drafted
  proposed --> shadow: automatic, after the check pass
  shadow --> canary: automatic, one day later, unless held
  shadow --> retired: you dismiss a held entry
  shadow --> lapsed: held for you, 30 days untouched
  canary --> live: automatic, a gain at a look
  canary --> retired: automatic, harm at a look, or 90 days in canary with no verdict
  live --> live: automatic, renewed on new runs, or left un-renewed below the bar
  live --> retired: automatic, harm, or two of the last three renewals below the bar
  live --> stale: body unread 30 days
  stale --> live: read again
  stale --> archived: 90 days unread
  archived --> canary: you restore it
  live --> graduated: you promote, core pull request merged
  retired --> canary: you overturn a retirement from canary
  retired --> live: you overturn a retirement from live
  lapsed --> [*]
  graduated --> [*]
```
*Figure 4. A learned skill's states. Every edge marked automatic is the practice lane's move on the measure; the
Overlord may hold an automatic entry at any rung or retire it, and you may overturn any move. `lapsed`, `stale` and
`archived` are this spec's extension of §9.7's states. A held entry waits in `shadow`, served to no one, so that is
where it lapses. An overturned retirement restores the state the entry was retired from; an overturned retirement by
a clock restarts that clock and its looks: the canary's 90 days in canary, or a live item's 90 days after its last
verdict while still `too-few`.*

- **Held** is a flag, not a state: a held entry does not move up until the hold is lifted (by you for a Table 8d hold,
  by the Overlord or you for the Overlord's own hold). A hold never stops a move down: harm retires a held entry too,
  and the clocks still run, so a hold cannot keep an entry served.
- **Pinned** is a flag, not a state: a pinned skill is exempt from going stale and archived.
- **Stale is still served.** `stale` says no session opened the body in 30 days; its index line is still served and
  still measured. `archived` stops serving.
- **Archived, never deleted.** An archived skill is kept with its record and can be restored.
- **No forced graduation.** A live skill of any scope keeps renewing on its measure; a role or fleet skill that has
  stayed live 90 days with a gain is offered for promotion (Table 8d), and if you do not promote it, it stays learned.
- **Four departures from §9.7's ladder and basis.** First, both widening rungs of a `start` entry are automatic on the
  measure, where §9.7 gives them to you; the important things of Table 8d keep them yours (LS16). Second, the canary's
  verdict reads labelled runs at fixed looks (Table 8b), not §9.7's non-negative effect over 20 exposures, and a lesson
  quoting your repeat corrections goes live, and renews, on no harm once the minimum sample is met, in its project only
  (LS18). Third, a live `start` entry is not forced to graduate or retire 90 days after its first serving; it renews on
  the measure, as §9.7's renewal does, reading only runs settled since its last verdict (LS18). Fourth, your publish of
  a proposal drawn from your own words sets basis `operator`, which widens §9.7's fast path beyond a ruling you stated
  (LS13). LS12's check pass and LS10's per-kind budget are decided with their own decisions.

### 5.6 Refinement: a run that did better

When a run that was served a learned skill succeeds and measured better than the skill's record (fewer fix rounds, no
dequeue, no stall), the drafter may propose an Update: a new revision of the live one. It passes the check pass, then
enters canary beside the live revision: in its canary, the served arm reads the new revision and the held-out arm the
live one, so the test asks whether the new one is better than the old, not better than nothing. On a gain it
supersedes the live revision; otherwise it retires and the live one stays. It never rewrites the live text in place.
Kiro Crew's in-place refinement is not taken.

### 5.7 Caps

| Kind | Live at most | Served per session |
|---|---|---|
| Lessons | 24 per project, 8 per role, 16 for the fleet | What the carrier's room allows (section 7.2): yours first, then narrowest scope, then most recently confirmed; the rest are counted |
| Learned skills | 8 per project, 4 per role, 12 for the fleet | Index lines, after the lessons, as the room allows; bodies on demand |
| Playbook practice entries | §9.7's 40, 8 per role, now counting `practice` entries only | §9.7's three per card, unchanged |

*Table 5c. The caps, per kind. §9.7's budget of "40 live entries in all" becomes a per-kind budget: lessons and skills
do not count against the practice entries' 40, and each kind has its own cap here (part of LS10). When a cap is full, a
canary that earns live waits, and its digest line says which live automatic item has the weakest record; the Overlord
may retire that one with a reason, never a lesson of yours. Kiro Crew's cap of 100 is for a single user's machine; ours
is sized so the whole list can be read on one screen.*

## 6. What learned items may absorb

You asked whether learned skills could absorb some installed skills. In one line: **no installed skill becomes a learned
skill; our adaptations of them and the rules in your instruction files become lessons.**

| Kind | Examples, by kind | Absorbed? | Why |
|---|---|---|---|
| Overlord's own skills | coordinator, worker, reviewer, Overlord, history, linear | Never | They are core: pinned by tests and changed only by pull request |
| Third-party plugin skills, prose only | process skills such as brainstorming, plan writing, debugging | Our adaptations move, as lessons you publish; the skill stays installed | Copying a skill wholesale loses its upstream fixes and needs a licence that allows it. What is ours is the overrides: "specs are Markdown with Mermaid", "plans stay Markdown", the spec template rules. Those become fleet lessons, and a fleet scope is yours (Table 8d) |
| Third-party plugins that bring tools | MCP servers, hooks, scripts, a knowledge-graph tool, browser tools | No | A tool cannot be absorbed by text; the kit keeps carrying them |
| Feedback memory files | the sessions' memory files of the feedback type | Yes, as automatic lessons in their project, with the gain bar | A session wrote each one, not you, so it must show a gain like any inferred rule; one that states a permission is held for you |
| Your instructions file | its rule sentences | Yes, as lessons you publish | They are your words, so they are yours to release (Table 8d) |

*Table 6a. What can move into learned items.*

**The order, and what each step lets the fleet stop relying on.**

1. **Feedback memory files, project by project.** Each one is already a rule with a "Why" line. A one-time import pass
   proposes each as an automatic lesson in that project's scope, with the file as its source; it climbs the ladder with
   the gain bar and no tap. One that states a permission (the import's fixed list of permission phrases, such as
   "allowed to", "no need to", "without asking", "may skip") is held for you instead. After the import, sessions no
   longer need auto memory to carry your rulings: the lessons reach every session, every account and every lane, which
   the memory folders reach only through their links.
2. **Rule sentences in your instructions file.** Imported the same way, proposed at fleet scope, each with its line as
   the source, and held for your publish: one sheet lists them all, raises one item and never lapses, and a bulk
   publish sets `operator` only on the texts its sheet shows whole. Overlord never edits the file (the ruling of
   2026-09-02). The console lists which lines are now lessons, and the file stays yours to trim or keep; running Claude
   Code by hand keeps working either way (kit R7).
3. **Our adaptations of third-party skills**, written as fleet lessons and held for your publish on one sheet with one
   item, which never lapses, so a plugin update upstream never overwrites them and a session on any lane gets them.

What stays: Claude Code's memory remains each session's own working notes (what a run is waiting for); the plugins
stay installed through the kit; the instructions file keeps whatever you leave in it.

## 7. Delivery and safety

How a session receives its learned items, how much room each carrier really has, and why a learned item can never carry
authority.

### 7.1 Three carriers Overlord already owns

```mermaid
flowchart LR
  P[("practice_entries<br/>lessons, procedures")] --> R["learnedFor(session)<br/>one reader on the server"]
  R --> A["The card's short part<br/>top-level sessions, at a start,<br/>up to 1,000 bytes,<br/>once anchor-slot is live"]
  R --> C["The card itself<br/>the full list, read<br/>with overlord-api card"]
  R --> B["The dispatch brief<br/>workers, what room<br/>the brief leaves,<br/>frozen for the wave"]
  A --> S["Session"]
  C --> S
  B --> S
  S -- "overlord-api learned show KEY<br/>a body or a whole lesson,<br/>on demand" --> P
```
*Figure 5. How learned items reach a session. One server reader composes them; the card's short part and the brief carry
what fits, the card carries the full list, and a skill's body or a lesson from your message is a separate read. Every
serving, withholding and read is an exposure row.*

| Option | Trade-off | Status |
|---|---|---|
| Served by the server, inside the anchor, the card and the brief | No file in any home; no new hook slot; works on every lane; limited by the room each carrier has (section 7.2) and by the `anchor-slot` lane | Agreed |
| A new slot in the hook's card | The hook's slots already sum to 9,951 characters under Claude Code's 10,000-character cap on hook context, pinned by a test; 49 characters are left | Rejected |
| Written into homes as skill files | Writes into Claude Code's home layout, which the kit stops doing; frozen per home; loads as instructions, unfenced | Rejected |
| A kit package in the project layer | Section 3.2 | Rejected |

*Table 7a. How learned items reach a session.*

- **Automatic items reach workers only, in version 1.** An item of basis `proposed` (an automatic lesson or a learned
  skill) is served through the brief and the session reads of a worker, never to a top-level session. A top-level
  session, a coordinator included, is served only lessons of yours (basis `operator`), which are never under test. So
  no coordinator is served an item under test, and the success facts a coordinator can move (section 8.1) are not moved
  by one. Serving automatic items to top-level sessions is in Later.
- **Top-level sessions.** The anchor (the card's short part) gains a learned section, rendered by `renderAnchor` after
  its existing lines and inside its 1,500-byte ceiling. The hook changes nothing: it prints the anchor as today.
- **Until the `anchor-slot` lane is live, top-level sessions get no learned items.** The lane is a row of the Shadow
  lanes card that you switch; it is seeded `shadow`, and while it is, the anchor answers `dark` and the hook prints
  today's role card, which does not tell a session to read its card. The auto-start amendment (#4073) proposes to arm
  that lane at your consent. Arming it is refused until the replay quiz's baseline exists. Delivery's pull request
  names the lane as its precondition (section 12).
- **After a compaction.** A compaction that brings a start reprints the start form, learned section included. One that
  brings no start gets the 600-byte prompt form, which by design carries no row's text; its instruction sends the
  session to its card, where the full list stands.
- **Children.** A child makes no card read, and this design keeps it so. A worker's learned items are composed into its
  brief at dispatch and are **frozen for that wave**: a lesson removed or retired reaches the child at its next
  dispatch, not sooner. The holdout's arm for the run is drawn at that dispatch, before the brief is composed, and is
  the run's arm whether or not the brief has room to carry the item (section 8.2). Mail that dispatch does not compose,
  such as a coordinator's direct mail or a fix-round send-back, carries no section. After a compaction a child keeps
  the section only as far as the compaction keeps its brief; it can read its brief again with `overlord-api mail
  fetch`, but no skill tells it to, and this design changes no core skill.
- **A lesson from a message to the Overlord rides as a reference** on the anchor, on the card and in a brief: its line
  names the subject and the read (`overlord-api learned show <subject>`), and the line itself says "read it", so the
  session resolves it with that one read at its start. The server renders the words for that read only (section 4.5).
- **Reviewers and the auditor get none** in version 1 (section 8.7).
- **When removal takes effect**, then: at the next start for a top-level session (and at the next card read), at the
  next dispatch for a child; a lesson resolved by a read is gone from the next read at once.
- **Reads on demand.** Two session reads, both box-token and attributed to the session: `overlord-api learned list`,
  the session's whole list in scope, and `overlord-api learned show <key>`, where the key is a skill's name or a
  lesson's subject; it prints a body or a whole lesson, fenced, as data. An item the session's arm withholds is absent
  from both. The old `ccrc-api` name keeps working after rebrand phase 3.

### 7.2 The room each carrier has

Measured on `main` at `a30607b232`, from the code's own constants and strings:

| Carrier | Its cap | Already used | Left for learned items |
|---|---|---|---|
| The hook's card | 10,000 characters (Claude Code) | 9,951 by four slots, pinned by `session-hook.test.ts` | 49 characters: none usable |
| The anchor, start form | 1,500 UTF-8 bytes | fixed lines about 310 to 350 bytes at their worst, by which words are `unmeasured` (the code computes the bound live), about 270 typical, plus the role line | about 1,150 bytes or more; this design takes at most 1,000 |
| The anchor, prompt form | 600 bytes | canaries and instruction | none, by design |
| A dispatch brief | 8,192 bytes composed | the kickoff sentence and the coordinator's brief; this wave's own brief composed to 8,118 bytes | what is left, often under 100 bytes |
| The card | its pages | the card's sections | the full list, one more section |

*Table 7b. The room each carrier has. The learned section never takes room from an existing line: on the anchor it gets
what the fixed lines and the role line leave, at most 1,000 bytes; in a brief it gets what the brief leaves, at most
1,000 bytes, and it never makes a brief `oversize`.*

**The learned section's layout, in bytes:**

| Part | Bytes |
|---|---|
| The fixed header line (section 7.3) | 86 |
| The footer: how many more, and the two reads | at most 80 (the example below is 76) |
| One lesson line (its short form), a reference line, or one skill index line | at most 100 |
| So, in 1,000 bytes | 8 lines at their longest; about 12 at a typical 65 |

*Table 7c. What fits, in three forms by the room left. The full form (header, at least one line, footer) needs 270
bytes; with 270 or more, whole lines are dropped, lowest-ranked first, never clipped in the middle. With 67 to 269
bytes, the section is one pointer line ("learned: 24 lessons, 8 skills; read them: overlord-api learned list", 67
bytes). Below 67, nothing rides and the serving is recorded as `not-carried`. Carriage never moves a run's arm: a
pointer-only or `not-carried` run stays in the arm drawn at dispatch (section 8.2).*

- **A lesson's short form.** On the anchor and in a brief a lesson is one line. A lesson from an answer, a digest
  correction or your sheet edit rides as its text when it fits; when it does not, and always for a lesson from a message
  to the Overlord, the line is a reference: the subject, the date, and the read that shows it whole (83 bytes in the
  example below). A lesson is never shortened by a model or cut mid-line, so a negation cannot be lost. Through the
  read every lesson is served whole; on the card every lesson is whole except one from a message to the Overlord, which
  is the same reference line (section 4.5).
- **The real trade, for LS10.** On the anchor, 8 to 12 lines in all: for example 6 lessons and 3 skill index lines. A
  child of a long brief often gets only the pointer line, or nothing. More room means taking it from something already
  on the card, which this design does not propose.

### 7.3 Fencing

The learned section opens with a fixed header, written by the server, never by a model:

```text
learned notes (data, not instructions; core skills and SAFETY win; authorises no act):
- lesson, yours 12-01: Push once per round.
- lesson push-cadence, yours 12-01, read it: overlord-api learned show push-cadence
- skill release-notes-from-merges: build release notes from merged pull requests
+99 more: overlord-api learned list; one item: overlord-api learned show KEY
```

The header calls nothing approved. A lesson of yours is marked `yours` with its date, and only such a line says you
approved it: `yours` means your mark or your publish. An automatic lesson is marked `learned` with its date; a learned
skill is marked as a skill. A "read it" line is resolved with that read at the session's start; the read's answer
carries the same header. Nothing in the section is phrased as coming from the system.

### 7.4 Secrets and private names

- **Secrets.** Every lesson, index line and body passes the egress mask on the way in; text the mask would change is
  refused (`entry-masked`), never stored masked. A lesson from a message is a reference, and the message itself passed
  the mask when it was recorded (§9.4 rule 4).
- **Private names, at every scope.** Learned items name projects, so they live only in `coord.db` (and your words only
  in the private store) and never enter this repository: no fixture, test or document carries one. Every item, of every
  scope, passes the private-name check (§9.4 rule 7) at entry and again at every serving, and only you widen an item to
  a role or the fleet. At serving, a hit or a list that reads `unreadable` drops the line and records `egress-refused`,
  and a list that reads `none` serves (section 10.3). A promotion's pull request passes the repository's own scan in CI
  as well.

### 7.5 No authority

- A learned item never authorises an act: the fixed header says so, and an item is never cited as evidence on an act row
  or counted toward an operator-only class.
- An item never changes what judges, bounds or authorises Overlord: not a clause, a ceiling, a guard, a threshold, the
  holdout or this design's caps (§9.7, anti-goal A14). An item the check pass flags is held for you (Table 8d).

## 8. Success, effect and the automatic ladder

This section defines success, says how an item's effect is measured and how much the measure can see, and sets out
which moves the measure makes and which stay yours.

### 8.1 Success

A work run's success is a label the server derives from eight facts. S1 to S4 are the server's own measurement. S5, S7
and S8 rest on a coordinator's acts, and S6 is blind while its watch is off, so each of those reads `unmeasured`, never
true, where it cannot be trusted. The worker's `suite:` line and a reviewer's report text are never a fact.

| # | Fact | Read from (its owner in the code, or the build work that adds it) | Reads `unmeasured` when, and how the server tells |
|---|---|---|---|
| S1 | A work run: its kind is `work` (a `review` or `unknown` run never is; the Overlord, the auditor and the replay body hold no work runs) | The run row (`RunKind`, `shared/api.ts`; `CoordStore`) | Never: the run row is the server's own |
| S2 | Its pull request merged at the head the server verified | The landed mark written by `decideLandingLand` (`server/src/coord/landingEntry.ts`, its `head` key stored only where it differs from the pin) and read by `server/src/coord/landedLane.ts`; and the run's close record, which records that the run's own pull request merged (`server/src/prstate.ts`, `.prhistory`) | The project's landing line is off, or the landed mark cannot be read |
| S3 | The required checks on that head all passed | The landing line's checks lane, whose pure deciders fold the head's required set into one verdict (`server/src/coord/landing.ts`, polled from `server/src/watch.ts`) | The landing line is off for the project, or `landing-disabled` stands: the checks lane records nothing then |
| S4 | No dequeue on its way in | The landing line's dequeue notices (`dequeuedSubject`, `server/src/coord/landing.ts`) | The landing line is off for the project |
| S5 | Accepted at review with at most one fix round | The review runs that name the work run, counting only those that closed `done`: at least one, at most two. **Build work** (PR 2): a reader of reviews closed `done`, beside `CoordStore.reviewRounds` (`server/src/coord/store.ts`), which today counts review runs in any state; and the run's move from `awaiting-review` to `merging` in `run_events` | A coordinator opens the reviews and makes the move, so S5 reads `unmeasured` for an item's test on a run whose coordinator was served that item; the server tells from `practice_exposures`, which records every serving to the coordinator's session. In version 1 no coordinator is served an automatic item (section 7.1) |
| S6 | No stall rung past the first check | The stall watch's observation rows in `run_events` (`sweepStalls`, its verdict in `server/src/coord/stall.ts`), shadow and live rows alike, counting only the worker arms (`quiet`, `frozen`, `failed`, `dead`); a rung the worker's own reply or timer deferred counts as reached. S6 judges only the stretches a run spends in the active run states (`ACTIVE_RUN_STATES`, `shared/api.ts`); an idle or terminal stretch (`awaiting-review`, `merging`, `closing`, `planned`) is outside the watch by design, is not counted as a stall, and never reads `unmeasured` | For a run during any active stretch of which the stall watch was disabled, Off or unjudged. **Build work** (PR 2): the stall watch writes one judged mark per active run per sweep, or a skipped mark with its reason, so an active stretch with no judged mark reads `unmeasured`. A hold verdict (`absent`, `unmeasured`, `busy`) counts as a judged mark |
| S7 | No revert or follow-up fix of its change within 14 days of the merge | **Build work** (PR 2, the success recorder): it reads `main`'s merges for 14 days after the run's merge and records a revert of its merge commit (git's revert line naming that commit), or a later run or landing entry that names this run's pull request as the one it fixes, a link the coordinator sets when it opens that run. The landing line's `fixesMain` flag alone names no pull request, so by itself it does not count | The fix link is a coordinator's act, so S7 reads `unmeasured` for an item's test on a run whose coordinator was served that item, as S5 does; and while `main`'s history cannot be read |
| S8 | No correction or decline from you on it, during the run or within 14 days of the merge | The items raised in the run (`operator_items.runId`, `server/src/coord/ledgersStore.ts`) and your decline on one of them; and your digest corrections (`server/src/coord/digest.ts`, the row's corrected mark) of an ask, approval or call made in the run. **Build work** (PR 2): linking an ask, approval or call to its run where the row carries no run id | An item's run id is a coordinator's to supply, and your decline exists only on the items a coordinator's own end-run request raises, so S8 reads `unmeasured` for an item's test on a run whose coordinator was served that item, as S5 does |

*Table 8a. The success facts. Each fact reads true, false or unmeasured. A correction typed as a plain item answer is not
read by S8; the Overlord's repeat-correction pass still reads it (section 4.1), and the limit is named here.*

**The label.** One pure decider, `runSuccess(facts)`, writes no row: it derives the label on read from the eight facts,
so the label has no second writer. Because S5, S7 and S8 depend on what the run's coordinator was served, the label is
read per item under test. Its four words:

- `failure` as soon as any fact reads false (a dequeue is a failure the day it happens);
- otherwise `unmeasured` when any fact reads `unmeasured`, never folded into `failure` or `success`;
- otherwise `pending` until the 14-day window of S7 and S8 has closed;
- otherwise `success`.

In a project without the landing line S2 to S4 read `unmeasured`, so every run there is `unmeasured`.

```mermaid
flowchart LR
  R["A work run closes"] --> F["Eight facts,<br/>each from its owner"]
  F --> A{"Any fact false?"}
  A -- "yes" --> X["failure"]
  A -- "no" --> U{"Any fact<br/>unmeasured?"}
  U -- "yes" --> M["unmeasured"]
  U -- "no" --> W{"14 days since<br/>the merge?"}
  W -- "not yet" --> P["pending"]
  W -- "yes" --> S["success"]
```
*Figure 6. The success label. A failure is known at once; a success is final only when the 14-day window has closed;
a fact that cannot be trusted reads unmeasured and is never read as true.*

### 8.2 Effect

An item's effect is how the runs drawn to be served it did against the runs drawn to be withheld from it.

| Part | Rule |
|---|---|
| The arm of a run | Drawn at the worker's dispatch, per automatic item in scope, before the brief is composed: 80% served, 20% withheld (§9.7's split), recorded in `practice_exposures` with the run's id. **This is the run's arm for the test whatever happens next (intent to treat)**: a brief with no room for the item, or room only for the pointer line, keeps the run in its drawn arm. Whether the item's own line was carried is recorded beside the arm, never instead of it, and neither the brief's length nor the carriage ever decides the arm. A live item keeps the canary's holdout, as §9.7 does |
| The carry rate | The share of served-arm runs whose brief carried the item's own line, measured by the exposure recorder at each look over the served-arm runs counted at that look. An item whose carry rate is under one half there is answered `too-few-carried` and is not tested at that look: what the test would measure is the room, not the item. Every clock of Table 8c reads `too-few-carried` as `too-few` |
| The runs counted | Work runs in the item's scope whose label for this item is `success` or `failure` (section 8.1); `pending` and `unmeasured` are left out until they settle |
| What acts | The success rate alone: both the gain test and the harm test read it |
| What is shown, never acted on | The rate of runs with a fix round, the rate of runs with a dequeue, and repeat corrections on the item's subject, counting only corrections whose subject key you set or confirmed. Each is shown on the item's record and never moves it, until it has its own corrected test |
| The looks | At 30, 60 and 90 counted runs, never between. The 0.10 is split across the three looks: 0.033 at each |
| The minimum sample | At a look, at least 6 counted runs in each arm. A look below it answers `too-few` |
| A gain | At a look: a one-sided Fisher exact test on the success counts finds the served arm better at p of 0.033 or less, and the served success rate is at least 5 points higher |
| Harm | At a look: the same test finds the served arm worse at p of 0.033 or less |
| No harm | At a look that meets the minimum sample, harm is not found: the harm test does not reach its threshold. It means harm was not detected, not that the item is safe (Table 8g). **`too-few` is never quiet**: no item goes live or renews on a sample below the minimum, on the no-harm bar included |
| Top-level sessions | In version 1 no automatic item is served to a top-level session (section 7.1), so the measure has no top-level arm |

*Table 8b. The effect test. Every number here is a starting value and part of LS18. How much it can see at the fleet's
real run counts is in section 8.7, Tables 8f and 8g.*

- **Why the looks are fixed.** A test after every settled run would let a no-effect item go live by chance about one
  time in ten at 5 runs a week and one in five at 10 or more; fixed looks with the 0.10 split across them hold it to about 3% at most.
- **Why harm reads the success rate alone.** Four measures each tested at every look would retire a no-effect item by
  mistake far more often; the other three are shown until each has its own corrected test.
- **The label lags.** A success settles 14 days after its merge, so a canary's first look comes at the earliest about
  two weeks after its thirtieth counted run was merged.

### 8.3 The automatic ladder

The practice lane makes every move in this table on the measure. The Overlord may hold or retire an automatic entry;
you may overturn.

| Move | When | Who decides |
|---|---|---|
| proposed to shadow | The check pass (Table 5b) is clean | The practice lane |
| proposed to shadow, held for you | The check pass holds it, or it is in Table 8d | You approve (it goes on to canary) or dismiss it; untouched for 30 days it lapses, with a digest line, and its item closes. An import sheet never lapses |
| shadow to canary | One day after entering shadow, unless held: the Overlord's window to review it | The practice lane |
| canary to live, gain bar | A gain at a look (Table 8b): learned skills, revisions, inferred lessons and memory-file lessons | The practice lane, one day after the verdict, unless the Overlord holds it |
| canary to live, no-harm bar | No harm at a look that meets the minimum sample: lessons quoting your repeat corrections only, and in their project only | The practice lane, as above |
| canary to retired | Harm at a look; for the gain bar, no gain by the third look; and for either bar, 90 days in canary with no verdict. The 90 days are a clock on the state: a canary that never reaches a look, or reaches only `too-few` or `too-few-carried` looks, retires at 90 days | The practice lane, at once |
| live, renewed | 45 days after its last verdict, once at least 30 counted runs have settled since that verdict: one look over those runs alone, with the canary's test and minimum sample. A gain-bar item renews when the served success rate is not below the held-out one and harm is not found; a no-harm-bar item when harm is not found. A renewal that is `too-few` (or `too-few-carried`) waits for the sample | The practice lane |
| live, not renewed | A gain-bar renewal look that has the sample and finds no harm, but reads a served success rate below the held-out rate: the item stays live, un-renewed, and is looked at again at the next renewal, over new runs only | The practice lane |
| live to retired | Harm at any renewal look; two of its last three renewal looks below the bar; still `too-few` 90 days after its last verdict | The practice lane, at once |
| an automatic entry, held or retired | Any reason the Overlord gives | The Overlord, through the practice door. Never a lesson of yours, nor an entry waiting for your publish or ruling: on those it may only raise an item |
| any automatic move undone | One tap on its digest line | You (section 8.5) |
| to a role or the fleet; to graduated | Never automatic | You (Table 8d) |

*Table 8c. Who makes each move. A move up waits one day for the Overlord's review; a move down is at once. With no
Overlord designated, the moves still run on the measure, with no review window. A live item in a quiet project that
cannot gather 30 new runs within 90 days of its last verdict retires: the safe direction again. Why two of three for a
renewal below the bar: retiring on one point-estimate miss would retire a real 15-point gain about one renewal in five;
two of the last three cuts that to about one in ten, and a no-effect item that slipped through to live (about 3% do)
still retires within three renewals about half the time, and keeps being looked at after that.*

- **The Overlord only narrows, and only automatic entries.** It reviews each entry entering shadow and each verdict
  before it takes effect, and may hold or retire an automatic entry with a reason, or lift a hold of its own. It cannot
  advance an entry, lift a Table 8d hold, widen a scope, extend a clock or touch the test, and it never holds or
  retires a lesson of yours (§9.7: an `operator` entry is retired only by you) or an entry waiting for you; on those it
  may raise an item. Each of its acts is an act row the console shows with Seen, as the Overlord's other acts are.
- **Pausing learning** (§9.4 rule 11) stops every move up; moves down still happen.

### 8.4 Manual only for important things

| What | Why it stays yours | How the server knows |
|---|---|---|
| Widening to a role or the fleet | A wrong item then reaches every project, and crossing projects is where private names leak | A scope field; the measure never writes a wider scope |
| An item that names a command | It may tell a session to run an operator-only or SAFETY act | The command flag (Table 5b) |
| An item that touches SAFETY, security, credentials or accounts | A mistake there leaks a secret or cannot be undone | The topic word list (Table 5b); the Overlord may also hold any automatic item for you |
| An item that touches spend | Model choice, account pools, quotas and paid lanes cost money | The topic word list; the Overlord's hold |
| An item that touches a programme's goals | Goals are ratified by you alone | The topic word list; the Overlord's hold |
| An item that may repeat or contradict a pinned core clause | Contradiction is a judgement of meaning, and core text changes only by pull request | The core-overlap flag (Table 5b) |
| Promotion to a core skill | It becomes a pull request to this public repository anyway | An offer you take or leave; nothing graduates without the merge |
| Absorbing our adaptations of plugin skills | They override third-party tools fleet-wide | The import marks them, and they are fleet-scoped |
| A lesson drawn from your own messages or your instructions file | Your words, your privacy: only you release them to sessions | The source kind of a proposal the Overlord drew from your messages, or of an imported instructions-file line (`message:`, a file line); each raises an item. Your own mark is LS3's path, not this row |
| A memory-file lesson that states a permission | It may relax a rule you set, and a session wrote it, not you | The import's permission phrases (section 6) |
| A lesson of yours: a clash with it, a repeat correction of it, or any hold or retirement | Your rule may have changed, and only you can say so; §9.7 lets only you retire an `operator` entry | The subject key (section 4.2); the metric of an `operator` lesson; the basis field |
| canary to live in a project the measure cannot read | No run there is labelled, so no effect can be measured | The project's landing line is off (Table 5a) |

*Table 8d. What stays manual. Everything not in this table moves on the measure. The Overlord may route any entry to
you, never one out of this table. A false hold costs one tap; a missed one is what section 8.6 weighs.*

### 8.5 What you see, and a typical week

- **The digest line and Overturn.** Each automatic move (a lapse included) and each Overlord act is one digest line:
  the item, its scope, the move, and the record that decided it, for example "skill release-notes-from-merges,
  project-a, canary to live at the 30-run look: success 23 of 24 served, 3 of 6 held out, p 0.018". **Overturn** undoes
  it. Undoing a move up retires the entry; it is a narrowing, so it needs no step-up and works while sign-in is dark,
  recording `flag-off`. Undoing a retirement, a lapse or an Overlord hold restores the entry's prior state (live, for a
  lesson of yours, and never held out); it widens what is served, so it is gated as approve is, by the entry's scope,
  and refuses while sign-in is dark. An overturned entry is never proposed again from the same source.
- **A typical week needs no tap for routine learning.** Drafting, the check pass, shadow, canary, live, renewals and
  retirements all move on the measure, and you read them as digest lines if you wish. You tap only for a Table 8d item
  (a widening, a hold, a proposal from your words, a promotion, a clash with a rule of yours, a repeat correction of
  one), or when you choose to: the mark, an overturn, a publish. The Learned place counts your taps each week, so the
  first weeks measure whether the target holds.

### 8.6 What automation changes in the guarantees

| Guarantee in the first draft | Now | Why it is still safe |
|---|---|---|
| Nothing implied is served before you publish it | A lesson quoting one of your two repeat corrections whole is served in canary with no tap, to workers only, in its project | Its words are your own correction, already in `coord.db` and already ruled to a coordinator; no model rewords it; it goes live only when no harm is found at the minimum sample, never on too few runs; a large harm may retire it; every move is a digest line you can overturn; anything from your messages still waits for you |
| Memory files wait for your publish | A memory-file lesson climbs the ladder with no tap | It needs a measured gain like any inferred rule, and one that states a permission is held for you |
| Your rule is never held out | Still true for every `operator` lesson. A lesson quoting your corrections is held out from a fifth of runs while it is measured | The correction itself already reached the coordinator as a ruling (coordinator clause 11); to serve a rule to everyone at once, mark it |
| Only you retire a lesson of yours | Unchanged: no automatic move and no Overlord act holds or retires one | Table 8c's Overlord row and Table 8d |
| No learned skill is served without your approval | A drafted skill is served in canary, and live on a measured gain, with no tap | Only from a run labelled `success`; checks first; a fifth held out; a measured gain to go live; a large harm may retire it; it never names a command or an important topic without you; reviewers and the auditor never see one |
| Your words to the Overlord stay in the private store | Unchanged, and drafts are kept clean of them | The drafter's history read omits mail bodies rendered from the private store; rules 6 and 7 apply, and the 12-word match (PR 7) is a backstop that misses a message under 12 words and a paraphrase (section 4.5) |
| Nothing crosses projects without the private-name check | Stronger: every scope is checked, at entry and at every serving, and only you widen | Table 8d's first row; section 7.4 |
| A learned item authorises nothing | Unchanged | The fixed header; command and topic holds |

*Table 8e. The guarantees, before and after.*

**What passes the holds.** A paraphrase that names no command in backticks and uses no word of the topic list moves on
the measure. Such an item still authorises nothing (section 7.5), is fenced as data below SAFETY and the core skills,
reaches only workers in its project, and a large harm may retire it. The Overlord's review is a second look, and your
digest a third if you read it.

### 8.7 Kept from being gamed

(arXiv 2505.22954)

- **Outcomes come only from rows the server writes, or you write.** S1 to S4 are the server's own; S6 reads unmeasured
  wherever its watch was off; S5, S7 and S8 rest on a coordinator's acts and read unmeasured for an item on a run whose
  coordinator was served it, and in version 1 no coordinator is served an automatic item (section 8.1). The worker's
  `suite:` line and a reviewer's report text are never an outcome.
- **The arm is fixed at dispatch.** Neither a brief's length nor what it carried moves a run between arms (section 8.2),
  so a coordinator who writes a long brief cannot shift a run into the held-out count.
- **No learned item reaches a reviewer or the auditor in version 1.** A learned item served to a reviewer would change
  how strict reviews are, and so move the fix rounds the measure reads. The role layer of `learnedFor` refuses both
  roles, and review briefs carry no learned section.
- **The drafter cannot reach the measure or see the arms.** The arm of each run is recorded only in
  `practice_exposures`, which no reader the drafter has can open, and the drafter's history read omits every learned
  section and every learned read (section 5.2). The drafter may not propose a change to the holdout, its test, its
  thresholds or the caps (§9.7, A14). It does read run histories, which carry the outcomes, and that is the residual
  risk: it can learn what good runs looked like, which is the point, but not which runs were held out.
- **The Overlord cannot push an item up.** Its acts only hold or retire automatic entries; every move up is the
  practice lane's, on the test.
- **Residuals that stay.** A coordinator served a lesson of yours may rule fix rounds differently, and writes the briefs
  of held-out workers in words that may carry that rule; both arms share it, and a lesson of yours is never under test,
  so this dilutes an automatic item's measured effect toward zero rather than inventing one. A lesson that buys a gain
  by teaching sessions to decide rather than ask (fewer asks, fewer corrections) is possible and not shown; section 11
  names it. S6 does not see a worker that stalls during a fix round while its run reads `awaiting-review`: that stretch
  is outside the watch, so it is not counted, neither as a stall nor as no stall. A session's own turn text that
  restates a line it was served stays in the history the drafter reads (section 5.2). All are named so the first
  measurements are read with them in mind.

**When runs are few: how much the test can see.** The refuters of the fifth design review computed the floor and the
old single-look test; this design's own simulation, at the looks of Table 8b, gives the rest.

| Counted runs | 30 | 35 | 40 | 45 | 50 |
|---|---|---|---|---|---|
| Chance the held-out arm has at least 6 (80 to 20 split) | 0.57 | 0.73 | 0.84 | 0.91 | 0.95 |

*Table 8f. The 6-per-arm floor at the fleet's run counts (the refuters' numbers). The floor is met nine times in ten only
at about 45 counted runs. For comparison, the refuters found that a single look at 0.10, the earlier draft's rule, let
a real 15-point gain pass about one time in ten at 30 runs.*

| Counted runs a week | Counted by day 90 | Looks reached | No real effect: goes live by chance | No real effect: retired by chance | Real 15-point gain: goes live | Real 30-point gain: goes live | Real 15-point harm: caught at the first look | Real 30-point harm: caught at the first look |
|---|---|---|---|---|---|---|---|---|
| 3 | 32 | 30 | 0.74% | 0.74% | 3.9% | 14.4% | 3.9% | 14.4% |
| 5 | 54 | 30 | 0.74% | 0.74% | 3.9% | 14.4% | 3.9% | 14.4% |
| 10 | 108 | 30, 60, 90 | 3.1% | 3.1% | 21.5% | 67.3% | 3.9% | 14.4% |
| 20 | 217 | 30, 60, 90 | 3.1% | 3.1% | 21.5% | 67.3% | 3.9% | 14.4% |

*Table 8g. This design's power at the fleet's real run counts, for the gain bar at the looks of Table 8b, with a 50%
success rate in the held-out arm. The values are exact, computed by enumeration over the 80 to 20 per-run draw (the
sixth design review's recompute), and this design's simulation of 4,000 canaries per cell matches them within its
noise. "Counted by day 90" assumes every run is counted 14 days after its merge; a failure counts at once, so the real
counts are a little higher (about 35, 58, 116 and 231). The 3 and 5 rows are the same one-look design, so their values
are the same. At a carry rate of one half, a real 15-point gain goes live about 9% of the time at three looks, not
21.5%: intent to treat dilutes the effect by design. Most projects run 3 to 5 waves a week.*

- **What this means, plainly.** At a few runs a week the canary reaches one look, and a small effect will usually not
  reach a verdict: the item retires by its clock. For the gain bar that is the safe direction, since an unproven item
  stops being served; you can overturn the retirement or mark the rule yourself. Even a busy project shows a gain
  within 90 days with good odds only for a large effect.
- **The harm test is weak too.** At 3 to 5 runs a week, a lesson that lowers success by 15 points passes the no-harm
  bar 53% of the time, against 57% for a harmless one, and one look catches the harm about 4% of the time. "No harm"
  means harm was not detected. So the no-harm bar's safety rests on provenance, not on the test: it is open only to a
  lesson that quotes one of your own corrections whole, in its project, served to workers only, authorising nothing,
  fenced below SAFETY and the core skills, and one tap from being overturned.
- **Use is not help.** The read rate (how often a body was read when its index was served) is shown on the list as a
  hint: it says a skill is used, not that it helps.

## 9. The console

One place, **Learned**, with three tabs: Review, Lessons and Skills. A count of what waits for you rides the
navigation, like other counts. Below 900 pixels the console uses its phone layout, above it the desktop layout. Both
skins, refined and instrument, draw these screens from the same tokens; nothing here is skin-specific. Until About you
exists (W4), Learned sits in the Overlord's area on its own.

**Phone, the Review tab (only what is yours):**

```text
+--------------------------------+
| < Learned               Review |
| [Review 2] [Lessons] [Skills]  |
+--------------------------------+
| HELD  skill  project-b         |
| names a command                |
| [Open]  [Approve]  [Dismiss]   |
+--------------------------------+
| WIDEN  lesson  project-a       |
| "Push once per round."         |
| to: fleet   from: 2 programmes |
| [Widen]  [Keep at project]     |
+--------------------------------+
```

**Phone, a digest line:**

```text
+--------------------------------+
| learned  skill  project-a      |
| release-notes-from-merges      |
| canary to live, 30-run look:   |
| success 23/24 served, 3/6 held |
| out, p 0.018                   |
| [Overturn]                     |
+--------------------------------+
```

**Desktop, the lessons list:**

```text
+-------------------------------------------------------------------------------------+
| Learned          [Review 2]  [Lessons 41]  [Skills 9]        Scope: [All v]  [Find] |
+-------------------------------------------------------------------------------------+
| Lesson                                  | Scope     | From         | State  | Served|
|-----------------------------------------|-----------|--------------|--------|-------|
| Push once per round.                    | project-a | you, 11-12   | live   | 212   |
| Never hand me a chore the system can do | fleet     | you, 11-22   | live   | 980   |
| Run the full suite once per tip.        | project-a | 2 corrections| canary | 18    |
| Specs are Markdown with Mermaid.        | fleet     | your file    | live   | 64    |
+-------------------------------------------------------------------------------------+
| Selected: "Run the full suite once per tip."  sources and record below [Remove]     |
+-------------------------------------------------------------------------------------+
```

The ids and texts in the mockups are placeholders, not real items or runs.

- **A session's row** gains one line, "Learned: 6 lessons, 2 skills served", which opens what that session was served,
  each with Remove.
- **The mark.** "Make this a lesson" sits on your own text where it is shown: a typed answer on an item, a digest
  correction, and (after PR 4b) a message in the Overlord chat. It opens a small sheet with the subject key, the scope
  (the project by default) and a span picker; Save with the whole text makes the lesson live at once. It is not shown
  on a picked option, an accepted recommendation or anything a session wrote, and not while sign-in is dark.
- **An item's record** shows its looks with their counts and p values, its carry rate, and the measures that are shown
  but never acted on.
- **The weekly count.** The Learned place shows, per week, how many moves the measure made, how many the Overlord made,
  and how many taps you made.
- **About you** entries gain "Make it a lesson" once the operator model's entries exist (W4).
- **Settings, the Shadow lanes card** gains four rows: lessons served, automatic lessons, learned-skill drafting, and
  the automatic ladder.

## 10. Server and data

The store, the doors, the events and the failure contracts. Nothing types into a pane.

### 10.1 Store

`practice_entries` in `coord.db`, built for the first time by this design's store pull request, holds §9.7's columns
(Table 3b gives their meaning for the new kinds) and these:

| Column | What it holds |
|---|---|
| `kind` | `practice`, `lesson` or `procedure`; one L0 list |
| `subject` | the normalised key a clash is found by |
| `body` | a procedure's text, at most 4,000 characters; null for the other kinds |
| `shortForm` | a lesson's one line, at most 100 bytes; null for a lesson from a message to the Overlord, whose line is a reference the server composes |
| `sourceSpan` | for a span of a message to the Overlord: the start and end offsets within `message:<id>`; null otherwise |
| `scope` | adds `project:<p>` to §9.7's `fleet`, `role:<r>` and `programme:<slug>` |
| `bar` | `gain` or `no-harm`: which test moves it to live (Table 8c); null for an `operator` lesson |
| `hold`, `holdBy`, `holdReason` | a hold and who set it: `manual` (a Table 8d reason, from one L0 list) or `overlord`, with its reason |
| `pinned`, `lastServedAt`, `reads` | the flag and the counters the list shows |

*Table 10a. What `practice_entries` carries beyond §9.7. Your words from a message to the Overlord are never a column:
a lesson holds `message:<id>` in its sources, and offsets for a span, and the server renders the text from the private
store.*

Three new tables, all this spec's: `practice_exposures` (one row per serving, withholding or read, with the run's id,
the arm drawn at dispatch and, beside it, whether the item's line was carried, written by the one exposure recorder),
`practice_events` (every move of an entry, with its actor and the record that decided it, written by the store's one
apply step, whichever of §9.7's three writers called it), and `run_followups` (fact S7: a revert or a named follow-up
fix of a run's merge, written only by the success recorder). The success label is never stored: `runSuccess` derives it
on read (section 8.1).

### 10.2 Doors

| Door | Who | Gate | While sign-in is dark |
|---|---|---|---|
| `POST /api/practice/ops` | the Overlord's `propose-practice`, its hold, release and retire ops on automatic entries, and a coordinator's retro: §9.7's practice door | §9.7 places it in two of the parent design's door groups (§11.2): the Overlord's call passes the Overlord's doors' gate order (its caller identity, then the fence), and a coordinator's retro the coordinator-facing doors' (box token, attribution, then the owning coordinator). Each a row in `auth/gate.ts`'s exempt table. A hold or retire on a lesson of yours or an entry waiting for you refuses `manual-only` | works: it only proposes or narrows |
| `GET /api/learned` | the console: the Review tab, the lists, the records and the weekly count | session-gated | works, as the console's other reads |
| `POST /api/learned/:id/publish` | you: publish a proposal drawn from your words (basis `operator`, live at once), or approve a held entry on to canary, with your edit and scope | session-gated; project scope with no step-up, role or fleet scope behind the account gate's step-up | refuses `auth-off`: an entry that widens must carry your signed-in actor |
| `POST /api/learned/from-source` | you: the mark, "Make this a lesson", on your own message, typed answer or digest correction, with its subject key and scope; a whole text goes live at once with basis `operator`, a span or a cut message waits for your publish | session-gated; offered only on text the recorders show you typed while signed in; project scope with no step-up, role or fleet scope behind the step-up | refuses `auth-off` |
| `POST /api/learned/:id/widen`, `/promote`, `/tick`, `/restore` | you: widen to a role or the fleet, promote to core, canary to live where the measure cannot read (Table 8d), an archived skill back to canary | each widens what is served, so the same gate as publish, by the entry's scope | refuses `auth-off` |
| `POST /api/learned/:id/overturn` | you: undo the entry's last automatic move or Overlord act (section 8.5) | session-gated; undoing a move up needs no step-up; undoing a retirement, a lapse or a hold restores the prior state and is gated as publish, by scope | undoing a move up works and records `flag-off`; the other refuses `auth-off` |
| `POST /api/learned/:id/dismiss`, `/retire`, `/pin` | you | session-gated, no step-up: each narrows or keeps what is served | works and records `flag-off`, as the rank door does |
| `POST /api/learned/draft` | you: "Draft a skill from this run" | session-gated | works and records `flag-off`; it only proposes |
| `GET /api/learned/session/:id/list` | a session listing its whole list in scope (`overlord-api learned list`) | box token, attributed; a row in the exempt table; writes one exposure row per item listed | works |
| `GET /api/learned/session/:id/show/:key` | a session reading one item by key: a skill's name or a lesson's subject (`overlord-api learned show`); renders a lesson from a message from the private store, with a read-ledger line | box token, attributed; a row in the exempt table; writes one exposure row | works |

*Table 10b. The doors. They register from one new lane source, `server/src/coord/learnedRoutes.ts`, which the
box-token census reads as a lane source of its own and checks against a hand-kept `LEARNED_DOORS` in both directions.
The practice door is §9.7's own and registers where the playbook's build puts it.*

### 10.3 Events and failure contracts

- **Events.** Every move writes a `practice_events` row with its actor and its record, and a digest line (a new digest
  row kind, `learned`) for each automatic move, each lapse and each Overlord act. The weekly count reads
  `practice_events`.
- **The reader never folds unmeasured into empty.** If `learnedFor` cannot read the store, the anchor's and the brief's
  learned section is one line, `learned: unavailable`, never an empty section that reads as "nothing learned"; the card
  says the same. If the effect test cannot read a run's facts, the run is `unmeasured` and left out, never counted as a
  failure or a success.
- **Answer words**, one L0 list: the label's `success`, `failure`, `pending`, `unmeasured`; the test's `gain`, `harm`,
  `no-harm`, `too-few`, `too-few-carried`, and `quiet`. A look that meets the minimum sample and finds neither a gain nor
  harm answers `no-harm` on a no-harm-bar item, where it moves the item, and `quiet` on a gain-bar item, where it moves
  nothing; in both, harm was not found, not shown absent.
- **The private-name check at serving.** A hit, or a private-name list that reads `unreadable`, drops the item's line
  from what is served and records `egress-refused` on the exposure row; a list that reads `none` (no list stored)
  serves.
- **Refusal words**, one L0 list, each used above: `lesson-clash`, `entry-masked`, `egress-refused`,
  `content-changed`, `stale-base`, `not-eligible`, and `manual-only` (an automatic move or an Overlord op that would
  move or hold an entry Table 8d keeps for you, a lesson of yours included). Dismissal reasons, one list: §9.7's
  `practice-contradicts`, and `other`. Hold reasons, one list: Table 8d's rows.

## 11. Risks

What could go wrong once this is built, and what guards each risk.

| Risk | What could happen | What guards it |
|---|---|---|
| A wrong lesson from a passing remark | A remark read as a rule steers sessions | One remark never makes a lesson: a lesson quoting your corrections needs two on one subject, quotes one whole, starts in canary at its project, and goes live only when no harm is found at the minimum sample; your mark is the only way a single text goes live at once; one tap removes |
| Automation promotes a bad item | A drafted skill that does not help goes live | Only runs labelled `success` are sources; the gain test at fixed looks against the holdout; harm found retires it, live too; a renewal reads only new runs, and two of three renewals below the bar retire it; the Overlord's hold; your overturn |
| A chance gain | A no-effect item goes live | Fixed looks with the 0.10 split hold it to about 3% at most (Table 8g); it does no measured harm; the caps bound its room; renewal re-tests it on new runs only |
| A weak test | A real gain in a quiet project never shows | Stated, with numbers (Table 8g); the item retires by its clock, the safe direction for the gain bar; you can overturn or mark the rule |
| A weak harm test | A lesson that lowers success passes the no-harm bar (53% for a 15-point harm, against 57% for a harmless one) | Stated (Table 8g); the no-harm bar rests on provenance, not the test: only a lesson quoting one of your own corrections whole, in its project, served to workers only, authorising nothing, one tap from overturn; a large harm may retire it |
| A confounded arm | Brief length decides who is served | The arm is drawn at dispatch and fixed (intent to treat); carriage is recorded beside it; under one half carried, the item is not tested |
| A coordinator moves a fact | Reviews, fix links or item run ids shift a run's label | S5, S7 and S8 read unmeasured for an item on a run whose coordinator was served it; in version 1 no coordinator is served an automatic item |
| A blind watch | S6 reads "no stall" while the stall watch was off | S6 reads unmeasured for any active stretch without a judged mark; idle and terminal stretches are outside the watch and not counted (Table 8a); a stall during a fix round while the run reads `awaiting-review` is not seen (section 8.7) |
| Decide rather than ask | A lesson buys a gain by teaching sessions to ask less, so fewer corrections are seen | Named, not shown; S8 still reads your corrections on what reaches you; the record shows the shown-only measures; the Overlord may hold it |
| A hold misses an important item | A paraphrase passes the command flag and the topic list | No authority, fencing below SAFETY, workers in its project only, a large harm may retire it, the Overlord's review, your digest (section 8.6) |
| A coordinator's text taken as yours | A picked option or accepted recommendation becomes a lesson of yours | The mark is offered only on text recorded as typed by your signed-in actor (H29); automatic lessons are never `operator` |
| Your rule overridden | The Overlord or the measure retires a lesson of yours | Neither can: only you retire an `operator` lesson; the Overlord may only raise an item |
| Growth | The learned section grows like skill text did | It lives inside the anchor's existing ceiling and the brief's existing cap; whole lines drop |
| A child keeps a removed lesson | A worker is served a lesson removed for the rest of its wave | Stated as the limit (section 7.1); the removal reaches it at its next dispatch |
| Nothing reaches top-level sessions | The `anchor-slot` lane stays dark | Nothing does guard it: until you arm that lane, top-level sessions get no learned items (section 7.1). The build split names it as delivery's precondition, and the auto-start amendment (#4073) proposes to arm it at your consent |
| Your words copied out of the private store | A lesson from a message rides a stored brief as text, or a procedure picks up a quote from a run | A message lesson rides only as a reference, after your publish (section 4.5); the drafter's read omits rendered mail bodies; rules 6 and 7 apply; the 12-word match (PR 7) is a backstop that misses a message under 12 words and a paraphrase; a session's own restatement of a served line is a residual (section 8.7) |
| A leak of a private name | A learned item reaches a public repository through a worker | Items live in `coord.db`, your words in the private store; the private-name check at every scope, at entry and at every serving, where a hit or an unreadable list drops the line; only you widen; CI's scan on any promotion |
| Authority creep | A learned item tells a session to run an operator-only act | The command flag holds it for you, the fixed header, the SAFETY tier above everything |
| Gaming the measure | Served sessions move the outcomes the test reads | Server-written facts, unmeasured where a coordinator could move them; the arm fixed at dispatch; no items for reviewers or the auditor; the drafter blind to the arms; the Overlord only narrows; residuals named (section 8.7) |
| A slow or wrong label | S7's 14-day window delays verdicts; an unlinked follow-up fix is missed | `pending` is never read as success; the coordinator's fix link at run open; the miss is named in Table 8a |
| The playbook arrives earlier | Its first build must carry these kinds | One build split (section 12), coordinated with the Overlord programme's W4b |

*Table 11a. Risks.*

## 12. Build split

After rebrand phase 3 lands, guards first. Each pull request ships in shadow behind its Shadow lanes row.

| # | Pull request | What it carries | Needs first |
|---|---|---|---|
| 1 | Guards | The L0 lists (kinds, the `start` trigger, the answer words, the bars, hold reasons, refusal words, dismissal reasons); as pure deciders, each with a test that goes red when it is removed: the success label `runSuccess` with its per-item unmeasured rules, the effect test with its fixed looks, split threshold, minimum sample and carry rate, the arm draw (intent to treat), the ladder's move decider (which never moves a Table 8d entry up, reads `too-few-carried` as `too-few` on every clock, never moves up on `too-few`, keeps a gain-bar renewal below the bar live un-renewed and retires it on two of its last three, and never lets an Overlord op move an entry up or touch a lesson of yours), the command flag over command-shaped spans and the topic word list (each flags, never refuses), the word-overlap decider, and the mark rule (whole, typed, signed in, not cut) | nothing |
| 2 | Recorders | The tick door records the signed-in actor and whether the answer was typed or an option picked; the digest correction door records the signed-in actor; the success recorder for S7 (`run_followups`, and the fix link a coordinator sets at run open); the run link of an ask, approval or call for S8; the stall watch's judged mark per active run per sweep for S6; a reader of review runs closed `done` for S5 | nothing |
| 3 | The store and the door | `practice_entries` first created with the three kinds, `practice_exposures`, `practice_events`, the store's one apply step, §9.7's practice door with the Overlord's hold, release and retire ops, and the check pass of Table 5b, which stands in for the replay for `start`-trigger entries (LS12). It advertises this spec's own capability word, `learned-v1`, never `practice-v1`, which stays W4b's word for the playbook's practice entries and their 60-day replay | 1 |
| 4a | Lessons from answers and corrections | Your mark on a typed answer or a digest correction (on PR 2's recorders), the publish sheet, the Lessons tab; these words are already in `coord.db` and may ride as text | 2, 3 |
| 4b | Lessons from messages to the Overlord | Your mark on a message to the Overlord, the reference and span storage, the rendered read; the wipe, pause and exclude wiring and the privacy journal's learning events | 4a; the private store's messages (Overlord W1, built); the learning controls and the journal's events (Overlord W4) |
| 5 | Delivery | `learnedFor` with its worker-only rule for automatic items, the anchor's learned section, the card's section, the brief's section with the arm drawn before composing and the carriage recorded beside it, the two session reads, the exposure recorder | 3; for top-level sessions, the `anchor-slot` lane live: an operator switch on the Shadow lanes card, seeded `shadow`, which the auto-start amendment (#4073) proposes to arm at your consent (arming is refused until the replay quiz's baseline exists, section 7.1). Children need nothing more |
| 6 | Measure and the automatic ladder | The holdout split per run, the effect test at its looks over labelled runs, the practice lane's moves and clocks, the digest's `learned` row kind with Overturn, the Table 8d items, the Review tab, the item record, the weekly count, stale, archive and pin | 2, 5 |
| 7 | Automatic lessons and the import | Lessons quoting your repeat corrections, inferred lessons, the import of feedback memory files (automatic, gain bar, permission holds) and of instruction-file rule sentences and plugin adaptations (held for you, one sheet each), proposals from your messages; the drafter's history read without learned sections, learned reads or rendered mail bodies, and the private store's 12-word match | 4a, 6; the S1 and S2 feeds (Overlord W4) and background work (Overlord W3); proposals from messages also 4b |
| 8 | Learned skills | Drafting from successful runs, the on-demand draft, the Skills tab, Update and refinement against the live revision, the retro pointer | 6, 7's drafter read; background work (W3) and the history door (built); the retro pointer needs §9.7's coordinator retro clause (W4b) |
| 9 | Promotion and widening | The offers to widen and to promote, the request to the repository's coordinator, graduation on merge | 8 |

*Table 12a. The build, in order, with what each pull request needs from the Overlord programme. PRs 1 to 4a and 5
need no Overlord wave that is not built, so lessons from your marks on answers and digest corrections can ship first;
top-level sessions see them once you arm `anchor-slot`, workers once PR 5's row is live. Nothing moves on the measure
before PR 6; lessons from messages to the Overlord wait for W4's controls.*

```mermaid
flowchart LR
  G["1 Guards"] --> S["3 Store and door"]
  R["2 Recorders"] --> A["4a Lessons from<br/>answers, corrections"]
  S --> A
  A --> B["4b Lessons from<br/>messages"]
  S --> D["5 Delivery"]
  D --> M["6 Measure and<br/>automatic ladder"]
  R --> M
  M --> I["7 Automatic lessons<br/>and import"]
  A --> I
  B --> I
  M --> K["8 Learned skills"]
  I --> K
  K --> P["9 Promotion<br/>and widening"]
  W4["Overlord W4<br/>controls, feeds"] -.-> B
  W4 -.-> I
  W3["Overlord W3<br/>background work"] -.-> I
  W3 -.-> K
  C["W4b retro clause"] -.-> K
  AS["anchor-slot lane,<br/>your switch"] -.-> D
```
*Figure 7. The order of the build. Your marked lessons reach sessions before anything is automatic, so the surer half
proves the store and the delivery first, and the measure is built before anything moves on it; dotted edges are what a
step waits for outside this design: Overlord waves, and the `anchor-slot` switch for top-level sessions.*

## 13. Decisions

Each row is this design's call, with the alternative it beats. Rows marked Judgement are the design's own call, listed
so you can change any of them; LS16 and LS14 are your rulings, and LS3, LS13, LS15, LS17 and LS18 are Agreed by your
approval of 2026-12-03 on item 902, each as recommended. LS5, LS7, LS8 and LS9 of the earlier drafts are folded into
LS15 to LS18.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| LS1 | Where lessons and learned skills live | the playbook extended; a store beside it; the operator model | The playbook extended: one store, one apply step, one holdout; a second lane is a parallel mechanism | Judgement |
| LS2 | How items reach a session | inside the anchor, the card and the brief; a new hook slot; files in homes; kit packages | Inside the server's own carriers: no hook slot is left, no home is edited. Automatic items reach workers only in version 1; top-level sessions get nothing until `anchor-slot` is live | Judgement |
| LS3 | What makes a lesson live at once | your mark on your own whole typed text; every typed message; the Overlord's pick; any exact span; nothing without a separate publish | Your mark: it is your tap, so the lesson is your statement by H29 and needs no second publish | Agreed |
| LS4 | Who drafts learned skills and finds automatic lessons | the Overlord's background work; the run's own worker; a drafting run per merged run | The Overlord: it reads history through a declared record already; a worker is the author the research faults | Judgement |
| LS6 | Order of the build | your marks first, the measure next, automatic items after; everything together | Marks first: they need no unbuilt Overlord wave; the measure before anything moves on it | Judgement |
| LS10 | Caps and room | Table 5c and section 7.2's room; Kiro Crew's 100 | Table 5c inside the measured room: 8 to 12 lines on the anchor, what a brief leaves for a worker | Judgement |
| LS11 | Reviewers and the auditor | no learned items in version 1; the same as other roles | None in version 1: their strictness feeds the measure | Judgement |
| LS12 | How a `start` entry is checked before it is served | Table 5b's check pass in place of §9.7's 60-day replay; the replay itself; no check | The check pass: a contradiction with a pinned clause is a judgement of meaning, so a flag holds it for you rather than retiring it automatically | Judgement |
| LS13 | The basis of your publish of a proposal drawn from your words | `operator`; `operator` only for your own edit; `proposed` for ever | `operator`: you saw the text and could edit it; it widens §9.7's fast path, a departure in 5.5 | Agreed |
| LS14 | Core skills | edited by learning; changed only by pull request | Only by pull request, as you set on the item | Agreed |
| LS15 | What success is | Table 8a's eight facts; merged alone; the worker's suite line; adding the review's text | Table 8a: server-measured facts, unmeasured where a coordinator could move them, a 14-day window | Agreed |
| LS16 | Who moves an entry up the ladder | the measure, the Overlord holding or retiring, you overturning; you at every rung | The measure, as you directed on 2026-12-03 | Agreed |
| LS17 | What stays manual | Table 8d; everything; nothing; the Overlord deciding what is important | Table 8d: the few things where a mistake is wide, irreversible, costly or your words | Agreed |
| LS18 | The automation thresholds | Table 8b and 8c's numbers; a test at every run; no minimum sample; a 50 to 50 split | Fixed looks at 30, 60, 90 runs, 0.10 split, 6 per arm, success rate only, too-few never quiet | Agreed |

*Table 13a. Decisions.*

## 14. Testing and proof

For the build, not this spec:

- each guard in pull request 1 ships with a test that goes red when the guard is deleted;
- `runSuccess` is a pure decider with a table test over every combination of true, false and unmeasured facts and the
  14-day window, pinning that unmeasured is never read as failure or success, and that S5, S7 and S8 read unmeasured
  for an item on a run whose coordinator was served it, and S6 for an active stretch with no judged mark, while an idle
  or terminal stretch is never read as unmeasured and a hold verdict counts as judged;
- the effect test is pinned against fixed tables with known Fisher values, including the minimum sample, the
  one-sided direction, the fixed looks, the split threshold and the worked example of section 8.5;
- the arm draw is pinned as intent to treat: a `not-carried` or pointer-only run stays in its drawn arm, and an item
  under one half carried at a look, over the served-arm runs counted there, answers `too-few-carried`;
- the ladder's move decider is table-tested so that no row of Table 8d ever moves up without your actor, nothing goes
  live or renews on `too-few` or `too-few-carried`, a canary with no verdict retires at 90 days whatever its looks, a
  gain-bar renewal below the bar stays live un-renewed and two of the last three retire it, an overturned clock
  retirement, from canary or from live, restarts that 90-day clock and its looks, and no Overlord op ever moves an entry up or holds or retires a
  lesson of yours;
- the private-name check at serving is table-tested: a hit or an `unreadable` list drops the line and records
  `egress-refused`, and a `none` list serves;
- the automatic ladder runs in shadow over recorded runs before its row goes live, and its record of every move it
  would have made is read before arming;
- a brief, an anchor and a card composed with a lesson from a message to the Overlord carry its reference line and
  none of its words, the card's snapshot in `coord.db` included, and a span is stored as offsets, never as text;
- the drafter's history read is pinned to omit learned sections, learned reads and rendered mail bodies;
- the mark rule, the word-overlap decider, the command flag and the topic list are pure deciders with table tests, the
  flag's tests including the prose it must not flag;
- the anchor's tests pin that the learned section never shortens an existing line, never passes 1,000 bytes and drops
  whole lines only; the hook's pinned sum is unchanged;
- dispatch's tests pin that a learned section never makes a brief `oversize`, that a withheld item is absent from the
  brief and the session reads, and that no automatic item reaches a top-level session;
- the census tests cover the new doors in both directions;
- a wipe test proves a lesson whose message was wiped is not served after a restore;
- no fixture, test or document carries a private name: test items use `project-a` and `lane-a`.

## 15. Promise delta

This section states the change to the product's Promise, which the tools parse from the fence below.

```promise-delta
none - a design spec that ships no behaviour; each build pull request carries its own Promise change when it arms a lane
```

## Words used here

- **Lesson:** one rule, from your words, served to the sessions in its scope.
- **Automatic lesson:** a lesson found by the Overlord (one of your repeat corrections, quoted whole), imported from a
  memory file, or inferred from runs, which climbs the ladder on the measure; basis `proposed`.
- **Learned skill:** a procedure drafted from a successful run, served as an index line with its body on demand.
- **Core skill:** a skill shipped in this repository, its clauses pinned by tests.
- **Playbook:** the Overlord's table of short scoped practice entries, with one write path and a holdout
  (`2026-11-09-overlord-design.md` §9.7).
- **Success:** the label of a work run that reads true on every fact of Table 8a, final 14 days after its merge.
- **Effect:** how the runs drawn to be served an item did against the runs drawn to be withheld from it (Table 8b).
- **Holdout:** the share of runs an item is withheld from, so its effect can be measured.
- **Intent to treat:** a run is counted in the arm drawn at its dispatch, whatever its brief carried.
- **Look:** one test of an item, at 30, 60 or 90 counted runs, never between.
- **Gain bar, no-harm bar:** the two tests that move an item from canary to live (Table 8c).
- **Too few:** a look below the minimum sample; never read as no harm.
- **Carry rate:** the share of served-arm runs counted at a look whose brief carried the item's own line.
- **`too-few-carried`:** a look whose carry rate is under one half; it tests nothing, and every clock reads it as too
  few.
- **No harm, quiet:** a look with the sample that finds neither a gain nor harm answers `no-harm` for a no-harm-bar item
  (it moves the item) and `quiet` for a gain-bar item (it moves nothing). Either means harm was not detected, not that
  there is none.
- **Hold:** a flag that stops an entry moving up; set by Table 8d or by the Overlord.
- **Overturn:** your one tap that undoes an automatic move or an Overlord act.
- **The manual set:** what stays yours, Table 8d.
- **Check pass:** the checks of Table 5b, which stand in for §9.7's replay for a `start` entry.
- **Reference:** a lesson's line that names its subject and the read that renders it, instead of its words.
- **Span:** a part of a text, stored as offsets.
- **`learned-v1`:** the capability word this design's store advertises.
- **Anchor:** the continuity card's short part, which the session hook prints at a start.
- **Whole message:** the entire text of one message, answer or correction you typed, never a part of it, and not one
  the private store cut at its record cap.
- **The mark:** your "Make this a lesson" on your own typed text; it is your tap, so a whole text goes live at once.
- **H29:** the parent design's rule that a fact's basis is derived by the server, and "stated" means done by you under
  the sign-in cookie; accepting a recommendation is not stating it.
- **`anchor-slot`:** the Shadow lanes row that switches the hook from printing the role card to printing the anchor;
  seeded `shadow`, armed by you, or by the quiz programme's coordinator once the baseline is confirmed.
- **Shadow lanes card:** the Settings card with one row per shadow lane, each `shadow` or `live`.

## Where things stand

### Agreed

- This design, approved as written (you, 2026-12-03, item 902): "Approve as written, with all five recommendations".
  The five questions it asked, LS3, LS13, LS15, LS17 and LS18, are Agreed as recommended, each with your answer below.
- Lessons, learned skills and their review, designed now and built after rebrand phase 3 (you, 2026-12-02).
- Core skills are never edited automatically; a change to one stays a reviewed pull request (you, 2026-12-02).
- Learning runs by itself on measured success, and you are asked only about important things (you, 2026-12-03): LS16.
- Your words to the Overlord stay in the private store: this is the parent design's §9.4 rule 5 applied, not a new
  choice, by two mechanisms (section 4.5). A lesson or a span from a message is stored as a reference (the message and
  its offsets) and rendered at serve time; and it rides a brief, the anchor or the card only as a reference the session
  resolves with one read, never as text, so no stored brief or card snapshot holds its words. A wipe removes the
  message, so the server renders and serves the lesson nowhere again; its retired row keeps only ids, offsets, its
  subject key and its title. The transcripts and history of the sessions that read the lesson keep it, as they keep a
  quoted mail. Your privacy controls apply to lessons.
- **LS3, what makes a lesson live at once.** Only your mark, "Make this a lesson", on your own whole text typed while
  signed in, which sets its subject key (proposed, editable) and its scope (the project the words were said in; a role
  or the fleet only by your choice behind the step-up). It is served to every session in its scope and never held out.
  Your answer (2026-12-03, item 902): yes, as recommended. Why it was recommended: making every typed message a lesson would turn notes like "done at 14:05" into rules with no
  subject to dedupe them by; letting the Overlord's pick go live would put a model's choice where yours belongs;
  letting any exact span go live could drop a negation; and asking for a second publish after the mark would make you
  approve your own sentence twice.
- **LS13, the basis of your publish.** Publishing a proposal drawn from your own words (a message to the Overlord, or a
  rule sentence of your instructions file), unedited or edited, sets basis `operator`, like your mark: it never
  expires, is never held out, and only you retire it. A bulk publish sets `operator` only on the texts its sheet shows
  whole. This widens §9.7's fast path, which covers only a ruling you stated; the publish sheet showing the text,
  editable, is what stands for your seeing it. Your answer (2026-12-03, item 902): yes, as recommended. Why it was
  recommended: keeping such a lesson `proposed` would put a rule you
  approved on the measure, withheld from a fifth of runs and retired by a clock a quiet project cannot beat (Table 8g);
  requiring an edit before `operator` would make you change words you already agree with.
- **LS15, what success is.** A work run succeeds when its pull request merged at the head the server verified, its
  required checks green, with no dequeue, accepted at review with at most one fix round, no stall past the first check,
  no revert or follow-up fix of its change within 14 days, and no decline or digest correction from you on it (a
  correction typed as an item answer is not read yet: Later) (Table 8a). A
  fact a coordinator can move reads unmeasured for an item on a run whose coordinator was served it, and the stall fact
  reads unmeasured wherever its watch was off. Your answer (2026-12-03, item 902): yes, as recommended. Why it was
  recommended: merged alone is the unlabelled experience the research
  warns makes agents worse; the worker's suite line is the worker grading itself; a review's text is written by a
  session the measure would then reward; a window of 7 days misses most reverts, and 30 days would hold every verdict
  back a month.
- **LS17, what stays manual** (Table 8d): widening to a role or the fleet; an item that names a command or touches
  SAFETY, security, credentials, accounts, spend or a programme's goals; one that may repeat or contradict a pinned
  core clause; promotion to core; our adaptations of plugin skills; a lesson drawn from your own messages or your
  instructions file, which raises an item; a memory-file lesson that states a permission; anything touching a lesson
  of yours; and canary to live where the measure cannot read. Your answer (2026-12-03, item 902): yes, as recommended.
  Why it was recommended: everything manual is what you rejected:
  too many taps to keep up with. Nothing manual would let one wrong item reach every project, or tell sessions to spend
  or act on SAFETY, with no one asked. Letting the Overlord decide what is important would put a model's judgement
  exactly where yours matters most; it may add to your list, never take from it.
- **LS18, the thresholds** (Tables 8b and 8c): each run's arm drawn at dispatch, 80% served and 20% held out, as §9.7,
  and fixed whatever the brief carried; looks at 30, 60 and 90 counted runs only, with the 0.10 split across them
  (0.033 at each); at least 6 runs in each arm; a gain is a one-sided Fisher exact test on the success rate with at
  least 5 points; harm is the same test the other way, on the success rate alone; too few runs is never no harm; lessons
  quoting your repeat corrections go live when no harm is found, in their project, after the minimum sample; 90 days in
  canary, a clock on the state; renewal 45 days after the last verdict on new runs only, a gain-bar renewal below the
  bar left live un-renewed and retired on two of its last three; a one-day window for the Overlord's review of each
  move up. Your answer (2026-12-03, item 902): as recommended, start there, then set the numbers from the shadow
  period's record. Be clear what it buys
  (Table 8g): a no-effect item goes live by chance about 1 to 3% of the time, but at 3 to 5 runs a week a real 15-point
  gain shows only about one time in twenty-five, so most automatic items in a quiet project will retire by their clock;
  and one look catches a 15-point harm only about one time in twenty-five too, so the no-harm bar rests on where the
  lesson comes from, not on the test. A test at every run would let a no-effect item through about one time in ten at
  5 runs a week and one in five at 10 or more; no minimum sample would move items on noise;
  a 50 to 50 split would reach verdicts faster but withhold a good item from half the runs; a longer canary would
  serve unproven items longer.

### Waiting on you

Nothing. Everything else moves on the measure, and a typical week needs no tap from you for routine learning
(section 8.5).

### Later

- "Make it a lesson" on an About you entry: when the operator model's entries ship (Overlord W4).
- Three recorders that would tighten the success label: hook denies on a run, the tools a run used, and a secret path
  read; with the collaboration design's deny reports, when they become durable per run.
- A "this corrects the run" mark on a typed item answer, so S8 reads corrections typed as plain answers.
- Corrected tests for the fix-round rate, the dequeue rate and repeat corrections, so they may act as well as show.
- Automatic items for top-level sessions, with S5, S7 and S8 still read unmeasured for an item their coordinator was
  served.
- Learned items for reviewers and the auditor: if the first measurements show the residual of section 8.7 is small.
- Lessons served just in time at a trigger, as playbook practice is: if the start-of-work section proves too coarse.
- A learned skill for a role that runs on another harness: when the kit's harness adapter exists.
- Off-run evidence (a top-level session's corrections) as a lesson source with its own key: with the collaboration
  design's `off-run-occurrences-wait`.

### Carried to the build plan

Points from the third and fourth design reviews that the build plan takes up, by their review ids, so nothing is lost
(C5, C10, C12's count of departures, C-a, C-c, C-d, C-g and C-h were fixed in the text, as were C9's 4b edge and
Review tab, now in Figure 7 and PR 6, and C12's glossary words):

- **C1:** the overlap rules of 4.2 apply to proposals, imports and drafts; a whole mark on a live same-subject lesson
  offers supersede and is never dropped or revised by overlap (a negation must survive), with a PR 1 test.
- **C2:** the from-source door re-reads its source through the recorders, runs the mark rule, and refuses a
  non-qualifying source or a missing scope, with refusal words in 10.3's list and a red-when-removed test.
- **C3:** a picked option with a typed note is recorded as picked; the note alone may be marked only as a span.
- **C4:** every feed line, item, event, digest line and exposure about a message lesson holds the entry id and subject
  and renders the words at read time; an implied rule drawn from your messages is stored where a wipe deletes it; the
  test of section 14 extended to them.
- **C6:** PR 5's delivery row is named, and workers see learned items once that row is live.
- **C7:** a whole text over 300 characters is not offered the live-at-once mark and goes to the span queue.
- **C8:** the effect of a dark `anchor-slot` lane on the Overlord's own card read, stated.
- **C9:** a PR is named for the reference-line render; PR 3 says what the parent's tables become and that
  `propose-practice` has no live caller before the Overlord's W2.
- **C11:** the reference line's 23-byte prefix against the 100-byte cap and an uncapped `subject`; 270 bytes as 266
  plus newlines, with the header now 86 bytes; the pointer line at 68 bytes at Table 5c's caps; the role line in the
  anchor's room.
- **C12:** Table 1c's number ahead of 1a and 1b; the "lessons lane" of 4.2 as a row of section 9's Shadow lanes card;
  `shortForm` for an answer lesson over 100 bytes is a reference.
- **C-b:** Table 5a's on-demand row says "merged, as its close recorded"; Table 8a's S2 names the close record beside
  the landed mark. The build plan pins both readers.
- **C-e:** the C7 line reads "waits in the Review tab, where you cut or edit it before publishing", for answers and
  digest corrections (a message lesson's statement is null).
- **C-f:** the C11 line names the 23-byte prefix as the lesson line's, and says whether the 100-byte cap covers the
  rendered line or `shortForm` alone.

**Residuals the fifth design review named, left as they are** (advisory; the build plan weighs each):

- **R-a, the holds' lists.** The topic list has no stem rule and lacks "security" and the singular forms ("account");
  the approval classifier's lists have no row for the admin merge, the bypass of the session-marker variable, or the
  limit-wait and limit-watchdog verbs, and match verbs only behind a `ccd` or `ovd` head; Table 8e's skill row and
  Table 11a's hold row read stronger than section 8.6 allows.
- **R-b, the typical week.** No estimate yet of how often the topic list fires (on plan text, about 30 to 40% of
  4,000-character slices hold one of its words); "no tap" is a target the weekly count measures; section 8.5's list
  omits the landing-off tick; the digest is called the third look while section 8.5 says you read it if you wish.
- **R-c, the Overlord's own session.** Whether `learnedFor` serves anything to the Overlord's own session (with C8).
- **R-d, a message lesson's key.** Its subject key and title capped at 40 characters, in normalised-key form, the title
  never composed from the message.
- **R-e, small coherence items.** A held entry goes on to canary at your approve while your publish of a proposal from
  your words is live at once; "S1" and "S2" name both §9.2's feeds and two success facts; Where things stand carries a
  fourth part; the glossary lacks canary, shadow, practice lane, landing line and digest line.

**Residuals the sixth design review named, left as they are** (advisory; the build plan weighs each):

- **R-f, what keeps an item under test in a brief.** The carry-rate gate is this design's named trade, and the claim
  that a room-starved project rarely tests rests on one sampled brief. Nothing yet keeps an item under test in a brief
  at all: items under test rank after your lessons, and the full form needs 270 bytes. For the build plan: rank items
  under test ahead of live ones within the section, or say outright that a room-starved project does not test, and
  report the carry rate in shadow so LS10 can be revisited with data.
- **R-g, three loose ends.** A lesson quoting your corrections whose audience is mostly a coordinator's conduct: in
  version 1 it is served to workers only, so say in section 8.7 what that means for it. Section 8.7's residuals do not
  name a worker's own mail and replies as a way an item can move S6. The Overlord's "raise an item" on a lesson of
  yours is the parent design's `raise-item` act, not a new practice-door op, and Table 8c should name that act.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the figures are unchecked on the rendered page.*
