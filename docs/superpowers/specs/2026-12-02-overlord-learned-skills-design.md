# Lessons and learned skills: what the fleet learns from you and from its own good runs

**Spec** · 2026-12-02 · Status: Draft, fix round 4 · Owner: the repository owner · Linear: none · Related:
`docs/superpowers/specs/2026-11-09-overlord-design.md` (§9, §9.4, §9.7, §10.5),
`docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` (§6.3),
`docs/superpowers/specs/2026-11-27-kit-design.md`, `docs/superpowers/specs/2026-09-08-project-scoped-memory-design.md`,
`docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`

## In short

This designs two things you asked for on 2026-12-02: **lessons**, short rules learned from your corrections and served
to every session they apply to, and **learned skills**, procedures drafted from runs that went well, which you approve
in a review queue before any session sees them. Together with the **core skills** that ship with Overlord they make
three tiers. Core skills and the SAFETY rules always win, and nothing learned ever edits a core skill: a learned skill
that deserves to become core becomes a reviewed pull request.

What the design settles:

- **One store, not two.** Lessons and learned skills are new kinds of the fleet playbook's entries (Overlord design
  §9.7), with its one write path, its ladder and its holdout. No second learning lane is built beside it.
- **A lesson goes live when you mark it.** "Make this a lesson" on your own free-text message, answer or digest
  correction makes that whole text a lesson at once, with the subject and scope the mark sets. The Overlord may only
  propose; a proposal, a part of a message, and every learned skill wait for your tap. A picked option or an accepted
  recommendation is never your words.
- **Your words stay where they are.** A lesson from a message to the Overlord is a reference the server renders when it
  serves it, never a copy in any store the server keeps, the card's included. A wipe removes the message, so the server
  renders and serves the lesson nowhere again; its retired row keeps only ids, offsets, its subject key and its title.
  The transcripts and history of the sessions that read the lesson keep it, as they keep a quoted mail.
- **Learned skills come only from work runs the server measured as good**: merged at the verified head with its
  required checks green, no dequeue, at most one fix round, no stall past the first check. That label is one guard of
  three; your approval and the holdout are the other two. The one exception: in a project without the landing line, a
  skill comes only from your on-demand draft of a merged run you choose, which must meet every row but the two landing
  rows (merged at the verified head, required checks green).
- **Delivered by Overlord, not by files in a home**, within the room each carrier really has: a short learned section
  inside the continuity card's short part for top-level sessions (up to 1,000 bytes, about 8 to 12 lines), once you
  arm its lane, which the lane switch allows only after the replay quiz's baseline exists; the full list on the card itself; and whatever room a dispatch brief leaves for workers, frozen for the
  wave. Skill bodies and whole lessons are one read away.
- **Instruction files and memory files are lessons in all but name**, and can move into the store in stages. Third-party
  plugin skills stay installed; only our adaptations of them move. No installed skill becomes a learned skill.

**Design rule.** This removes the fleet's reliance on Claude Code's file memory (auto memory and its per-home memory
folders) as the carrier of your rulings, and on its skill loader for anything learned. It adds no new dependence: every
carrier is Overlord's own.

**What you must check:** the thirteen choices in "Where things stand", Waiting on you. Each carries a recommendation and
why it beats each alternative.

## 1. Context

This section records what you asked, what already exists on `main`, and what the source system does.

### 1.1 Your words

| When | Words, verbatim |
|---|---|
| 2026-12-02, on the decide item | "Yes: design lessons, learned skills and their review queue now, built after rebrand phase 3" |
| 2026-12-02, in chat | "So we'd have "core skills" that you've identified and then "learned skills"" |
| 2026-12-02, in chat | "Does this mean that learned skills could absorb some "installed" skills for example?" |

*Table 1c. Your words that set this design's intent.*

The item offered three parts: lessons from your corrections, said outright or implied, kept per project and served to
every session; skills drafted from successful runs into a review queue you approve, with dedupe and a stale and archive
lifecycle; and a proposed update to a learned skill when a run did better than it. It also fixed one boundary: core
skills, whose contract text tests pin verbatim, are never edited automatically.

### 1.2 What exists today

Measured on `main` at `a30607b232` by reading the tree, unless a row says otherwise.

| Piece | State on `main` | Where |
|---|---|---|
| Core skills: coordinator, worker, reviewer, history, linear | Built. Clauses pinned verbatim by tests; copied into every rostered home by the install spine; doctor's `skills` check compares each home with the shipped tree | `ccd/*-skill/SKILL.md`, `_inst_skills` in `ccd/ccrc`, `_check_skills` in `ccd/ccrc-doctor-checks` |
| The Overlord skill | Built. Staged once outside every home, loaded only by the `overlord` launch profile | `ccd/overlord-skill/SKILL.md`, `_inst_skills` |
| The kit | Built through its gateway wave: a store of packages, role then project then flow layers, a pin per session at first launch | `server/src/kit/`, kit design |
| The fleet playbook | Specified, not built. Only the case lane (`practice_cases`, in shadow) and the trigger table exist; no `practice_entries`, no door, no `practiceFor`, no `practice-v1` | Overlord design §9.7, §10.5; `shared/practice-triggers.ts` |
| Knowledge of the operator | The private store and its `operator_messages` table (with the actor of each message) are built; `entries`, About you and the feeds are W4 | Overlord design §9.1 to §9.4 |
| Item answers | Built. The tick door stores the answer text, but records neither who ticked nor whether the text was typed or a coordinator's option picked | `server/src/coord/ledgersRoutes.ts`, `pwa/src/ledgers/ItemView.tsx` |
| Digest corrections | Built: `POST /api/digest/correct` mails the correction to the line's coordinator, and coordinator clause 11 treats it as a ruling | `server/src/server.ts`, `ccd/coordinator-skill/SKILL.md` |
| The continuity card and its short part (the anchor) | Built. The server renders the card and fits the anchor under 1,500 UTF-8 bytes; the hook prints the anchor at a top-level start, and a 600-byte prompt form after an automatic compaction that brought no start. It answers `dark` until the `anchor-slot` lane, a row of the Shadow lanes card that you switch, is live; it is seeded `shadow`. Children make no card read | `server/src/continuity/anchor.ts#renderAnchor`, `ccd/session-hook.sh#@emit-context-print`, `shared/lane-arm.ts` |
| The dispatch brief | Built. The kickoff sentence plus the coordinator's brief, refused `oversize` above 8,192 bytes composed | `server/src/coord/dispatchDecide.ts`, `MAIL_BODY_MAX_BYTES` in `shared/api.ts` |
| Project memory | Built: one memory folder per project under `~/.ccrc/memory/`, linked into every home. Auto memory in plain sessions is stored as off by default, and takes effect once the launch-profile lane is live | project-scoped memory design, `shared/plainAutoMemory.ts` |
| Your instructions file | Yours alone. Overlord never edits it (the ruling of 2026-09-02) | the home's instructions file |

*Table 1a. What the design builds on. The two pieces it leans on most, the playbook and the operator model's entries,
are specified but not built yet.*

### 1.3 The source: Kiro Crew

Kiro Crew (Apache-2.0) was read through `gh` at commit `a3a9e5a481928e2317d6e52e418cb61e8610154a`, file
`docs/system-specs/modules/memory-skills-hooks.md`. #4002 took five other mechanisms from it; none is redone here.

| Its section | What it does | What this design takes | What it leaves |
|---|---|---|---|
| Lessons | One write path; substring and topic-overlap dedupe; a write reports what it replaced; lessons rank above every other memory | One write path that reports its outcome and what it superseded; lessons outrank inferred knowledge | Lexical "longer wins" deletion: here a clash is found by a key and raised to you, never resolved silently |
| Lesson Extraction from Chat | A background pass extracts implicit corrections | Implied lessons from your words, drafted as background work | Saving them live: here an implied lesson waits for your tap |
| Auto Skill Creation, Flow | Detect, generate, dedupe, pending queue, approval, live, archive if unused | The whole shape | Generating inside a consolidation pass of one chat: here drafting reads only eligible runs |
| Eligibility gate | At least five tool calls; skip a session that touched credentials | The idea of a gate | Tool-call count as the label; the credential skip waits for a recorder (Later) |
| Namespace; One slug space, one allocator | Learned skills live in their own namespace, one allocator for live and pending names | A `learned/` name space no core name can enter, one allocator | Files on disk: here the store is rows |
| Pending review contract | The review re-reads the candidate; Approve carries the digest it was shown; refusals are audited | The digest on approve, `stale-base` on an update whose base moved | Script-bearing candidates: here a learned skill is text only |
| Refinement | Rewrites a live auto skill in place, off by default | A proposed update, queued like a new one | Any in-place rewrite |
| Config | Off by default; 100 skills, pending candidates kept 30 days, stale at 30 days, archived at 90 | Off by default; the 30-day pending lapse; stale and archive clocks | Its cap of 100: ours are smaller (section 5.7) |

*Table 1b. The parts of Kiro Crew this design takes, by its section headings.*

### 1.4 What the evidence says

The Overlord design (§9.7) cites four findings, and this design is built around them, not against them:

- distilled lessons transfer, raw traces do not: so a lesson is one short rule, never a transcript excerpt;
- experience stored without a reliable outcome label makes agents worse than no memory (arXiv 2505.16067): so a
  learned skill is drafted only from a run whose outcome the server measured;
- curated, focused skills help, self-written ones do not (arXiv 2602.12670): so no learned skill is served without your
  approval, and none is served in canary past 90 days without your renewal, or live past its clock without a measured,
  non-negative effect;
- a system that improves itself against a measure it can reach games it (arXiv 2505.22954): so the outcome is measured
  only from rows no served session writes, and in version 1 no learned item reaches a reviewer or an auditor (section 8).

No one of these guards is the whole answer. The label, your approval and the holdout stand together.

## 2. The three tiers

Three tiers of what a session is told, each with its own writer, approver and scope.

| Tier | What it is | Who writes it | Who approves it | Scope | How it changes |
|---|---|---|---|---|---|
| Core skill | The shipped skills: their clauses and references | A pull request in this repository | Review, then merge | Every session with the role | Only by pull request; never automatically |
| Learned skill | A procedure for one kind of task, up to 4,000 characters, with a one-line index entry | Drafted by the Overlord from an eligible run (section 5) | You, at each rung of §9.7's ladder | A project (default); a role or the fleet only once a second programme's run confirms it | A proposed update you approve; retires by measure, by its clock or by you |
| Lesson | One rule, at most 300 characters (§9.7's statement), with a one-line short form | Your own text, marked by you; or drafted from your words (section 4) | You, by the mark or the publish tap | The project the words were said in (default), a role, or the fleet | You edit or remove it; a newer lesson on the same subject supersedes it |

*Table 2a. The three tiers.*

```mermaid
flowchart TD
  S["SAFETY rules and<br/>operator-only acts"] --> C["Core skills<br/>pinned by tests"]
  C --> L["Lessons<br/>your words"]
  L --> K["Learned skills<br/>approved procedures"]
  K --> W["What the session<br/>would do anyway"]
  X["A learned item that<br/>contradicts a tier above"] -. "you dismiss it at review:<br/>practice-contradicts" .-> R["Never served"]
```
*Figure 1. Which tier wins. Read top to bottom: each tier overrides everything below it. You judge a contradiction with
a tier above when you review a candidate, helped by a code check that flags command-shaped text (section 5.3).*

- **The rule when tiers disagree.** SAFETY and the core skills win. A lesson beats a learned skill, because a lesson is
  your word and a learned skill is the Overlord's. Between two lessons, the narrower scope wins (project over role over
  fleet), then the newer.
- **Contradiction is judged by you, not decided by code.** Whether a text contradicts a core clause is a question of
  meaning. Code helps in one narrow way: it runs the approval classifier's command lists over the command-shaped spans
  of a candidate (text in backticks or a code fence), and a hit flags the candidate in the queue. A flag never refuses
  anything; you read the candidate and dismiss it with `practice-contradicts` if it contradicts. If a lesson you mean to
  keep contradicts a core clause, the core clause is what should change, by pull request.
- **Promotion to core.** A learned skill of role or fleet scope that has stayed live and helped is offered for
  promotion. Promotion is a request to the coordinator of this repository, which opens a pull request adding a
  reference or a clause, through the usual review; on merge the entry moves to `graduated` and stops being served. A
  project-scoped skill names a private project, so it never becomes core text in this public repository (section 5.5).

```mermaid
flowchart LR
  A["Learned skill,<br/>role or fleet scope,<br/>live and helping"] --> B["Offered for promotion<br/>in the review queue"]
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
you stated as an entry that goes live at your tap. Lessons and learned skills are the same job with two differences:
they are served at the start of work rather than at a refusal or stall, and a learned skill has a body longer than an
entry's 300 characters.

| Option | What it means | Trade-off | Status |
|---|---|---|---|
| A. Extend the playbook | `practice_entries` gains a `kind` (`practice`, `lesson`, `procedure`) and the columns of Table 10a; §9.7's ladder, budget and holdout apply, with one new trigger kind | The playbook's store and door are built earlier than W4b planned, so their first build carries these kinds | Proposed |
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
| `direction` | `widen`, always: code cannot read a sentence's direction. A lesson still never climbs the ladder: it goes live only at your mark or publish tap, §9.7's row for an `operator` entry | `widen`, always, for the same reason, so both of the ladder's widening rungs are yours |
| `basis` | `proposed` while it waits; `operator` once you mark or publish it. Publishing an unedited Overlord-worded rule or an import (a memory file a session wrote, or a rule sentence of your instructions file) also sets `operator`: this widens §9.7's fast path, which covers only a ruling you stated (a departure, section 5.5, and your choice LS13); the publish sheet showing the text, editable, is what stands for your seeing it | `proposed` |
| `sources` | row ids, such as `message:<id>` (with offsets for a span), `item:<id>`, `correction:<id>`, or a file reference for an import | run ids |
| metric and guard | metric: repeat corrections (section 8); guard: a repeat raises an item, as §9.7 does for an `operator` entry | metric: fix rounds and send-backs against the holdout; guard: a stall rung or a dequeue above the holdout's rate |
| `state` | `proposed`, then `live` at your mark or publish, then `retired`; plus `lapsed` for a proposal nobody published (section 4.4). Never `shadow` or `canary`: your rule is never held out | §9.7's states, plus `lapsed`, `stale` and `archived` (section 5.5) |
| expiry | none once `operator` (§9.7); 30 days for an unpublished proposal | the clocks of section 5.5, which restart at go-live for every scope (LS7) |

*Table 3b. §9.7's fields for the two new kinds. The new states extend §9.7's list; a `practice` entry never takes them.*

**One writer of each fact, folded into §9.7's.** §9.7's owner table names three writers of `practice_entries`: the
practice door, which takes typed ops; the operator's publish door; and the practice lane, for every automatic state
move (the replay, the canary split, expiry). This design adds no fourth. The Overlord's `propose-practice` op and a
coordinator's retro reach the practice door; your marks, publishes, ticks and dismissals are the publish door's family;
the clocks, the canary split and the check pass are the practice lane's. All three apply a move through one apply step
inside the store, so a rule about a move is written once. Every serving, withholding and read goes through one
exposure recorder, the "one serving function" §9.7's owner table names, which `practiceFor` uses too. The two tables
that record them, `practice_exposures` and `practice_events`, are this spec's new tables: §9.7 says every serving is an
exposure row and that retirements join the authority journal, but defines no table for either. Only the reader
differs: `practiceFor` serves an entry where its trigger fires, and `learnedFor(session)` serves the `start` trigger.
That is another moment, not another mechanism.

**The check pass stands in for the replay** of a `start` entry (decision LS12). §9.7 replays an entry over the last 60
days and retires it automatically on a contradiction. Whether a lesson or a procedure contradicts a pinned clause is a
judgement of meaning, so the practice lane runs Table 5b's check pass instead, and a contradiction is your dismissal at review, not an automatic
retirement. §9.7's 60-day replay is unchanged for its own trigger kinds.

### 3.2 The kit

The kit (kit design) decides what a session is equipped with and pins it at first launch. A learned skill could ride it
as a package in the project layer. This design recommends it does not.

| Reason | Why it matters |
|---|---|
| The pin is fixed at first launch (kit K8) | A lesson you remove must stop being served at the session's next start, not at its next relaunch |
| A package's text loads as instructions | A learned item is text a model wrote and must be served fenced, as data (section 7.3); a skill file in a plugin folder cannot be fenced |
| Packages are immutable bytes, captured and checked on the test box, from sources you trust | A learned item is a row you approve in the console; routing it through capture and trust adds a supply chain for text |
| Package bytes live on the fleet box | Learned items name projects and stay server data; a fleet-box copy is one more place to scrub |

*Table 3c. Why a learned skill is not a kit package. This is the recorded reason for a second carrier.*

The kit still matters at one point: a learned skill promoted to core (figure 2) ships inside the `ccrc` package, like
every core skill, so the kit carries it from then on.

## 4. Lessons

A lesson is one rule from your words. This section says where lessons come from, how a wrong one is avoided and
removed, and how they end.

### 4.1 Where lessons come from

Nothing becomes a lesson by being typed. A lesson starts in one of two ways: you mark your own text, or a proposal
waits for your tap.

| Source | Who selects it | Live when | Basis once live |
|---|---|---|---|
| Your mark, "Make this a lesson", on a message you typed to the Overlord on the record, taken whole | You | At once, at the mark | `operator` |
| Your mark on a free-text answer you typed on an item, taken whole | You | At once, at the mark; the control is offered only once the tick door records the signed-in actor and that the text was typed (section 12, PR 2) | `operator` |
| Your mark on a digest correction you typed, taken whole | You | At once, at the mark; offered once the correction door records the signed-in actor (PR 2) | `operator` |
| Your mark on a part of any of the above, or on a message cut at the record cap | You | When you publish it, after the sheet shows the span against the whole | `operator` |
| The Overlord's proposal: a message, a sentence of one, or an implied rule (the same correction made twice in different words, a reason inside an answer) | The Overlord | When you publish it | `operator` |
| An import: a memory file of the feedback type, or a rule sentence in your instructions file | The import pass | When you publish it | `operator` |

*Table 4a. The sources of a lesson. Messages sent off the record are never a source. A picked option is a
coordinator's text, and accepting a recommendation is not your statement (H29), so neither is ever offered the mark.*

- **The mark is your tap.** It is the operator's `from-source` door (Table 10b), session-gated, and it is offered only
  on text you typed yourself while signed in. The mark makes the whole text a lesson at once, with no second publish.
  With sign-in dark the mark is not offered, and nothing goes live from your words until it is armed.
- **What the mark sets.** A subject key, proposed from the text and editable on the mark's sheet; the clash check of
  4.2 and any supersede rest on it. A scope: by default the project the words were said in (the item's project, the
  digest line's project, or, for a message to the Overlord, the project of the request or programme it was sent about;
  when the message names none, the sheet asks you to pick a project). A role or the fleet only by your explicit choice
  on the sheet, behind the account gate's step-up.
- **Never a span at once.** A span can drop a negation, so a part of a text, or a message the private store cut at its
  16 KiB record cap (which is no longer whole), waits for your publish tap after the sheet shows it against the whole.
- **What the Overlord does.** It drafts as background work, reading the rulings feed and your messages (§9.2's S1 and
  S2 feeds), and proposes through the practice door's `propose-practice` op with `kind: lesson`. It may propose a whole
  message as a candidate; a proposal waits for your tap like any other. With no Overlord designated, lessons come only
  from your marks and the import.
- **What your publish tap approves.** On a proposal, the Overlord's choice of text, scope and subject key, which you can
  change on the sheet. It is not you approving your own words a second time.
- **A command-shaped span holds a mark back.** A text whose backticked or fenced spans hit the classifier's command
  lists does not go live at the mark; it waits for your publish tap with the flag shown (section 2).

```mermaid
flowchart LR
  A["Your own text<br/>messages, typed answers,<br/>digest corrections"] --> M{"You mark it:<br/>whole, no<br/>command flag?"}
  M -- "yes" --> E["Live at once<br/>subject and scope<br/>from the mark"]
  M -- "a span, a cut message,<br/>or a flag" --> Q["Review queue<br/>waits for your publish"]
  A --> B["The Overlord proposes<br/>propose-practice,<br/>kind lesson"]
  I["The import<br/>memory and<br/>instruction files"] --> Q
  B --> Q
  Q -- "you publish,<br/>with your edit" --> E
  Q -- "30 days, untouched" --> X["Lapses"]
```
*Figure 3. How a lesson is made. Only your mark on your own whole text makes a lesson live at once; every proposal, span
and import waits for your publish tap, and an unpublished proposal lapses after 30 days.*

### 4.2 Dedupe and clashes

- **A subject key, as the operator model uses.** Every lesson carries a short normalised `subject` (for example
  `push-cadence`). The door refuses a second live lesson with the same subject and scope unless it supersedes the
  first (`lesson-clash`), and a superseded lesson stays on record.
- **Near duplicates** are measured as word overlap: the Jaccard index of the two texts' sets of lowercase words, after a
  fixed list of stop words is removed. At 0.85 or more, the new candidate is dropped and the existing lesson's source
  list gains the new source, so nothing is lost; between 0.5 and 0.85 the candidate is queued as an update of the
  existing lesson. The two numbers are Kiro Crew's audit thresholds, where they only tag clusters; here they act, so
  they are starting values: the lessons lane's shadow period (PR 4a) records every drop and every queued update it
  would make on real lessons, and the numbers are set from that record before the lane goes live.
- **A contradiction is never resolved silently.** A proposed lesson on the same subject as a live one, with different
  text, raises an item that shows both, with their sources. Kiro Crew's "longer wins" deletion is not taken.

### 4.3 Scope

A lesson's scope defaults to the project its words were said in (section 4.1): a correction on one programme's item is
that project's. You widen it on the mark's or the publish sheet, behind the step-up. A fleet or role lesson must pass the private-name check (§9.4) and name no path,
repository, branch, programme or person, the playbook's rule for anything that crosses projects. A lesson from your own
words may be fleet-scoped from one source, because it is your rule; a drafted one needs two programmes' sources before
it may cross projects (§9.7).

### 4.4 Retirement

- An `operator` lesson never expires: it stays until you remove it or a newer lesson supersedes it, as §9.7 keeps an
  `operator` entry.
- A proposed lesson nobody published lapses after 30 days (`lapsed`), Kiro Crew's pending period.
- A lesson whose source message is wiped retires with it (section 4.5).
- Every lesson shows when it was last served and how often. A lesson not served in 90 days is marked quiet on the list;
  quiet is a hint for you, not a retirement.

### 4.5 Your words stay in the private store

The Overlord design's §9.4 rule 5 applies unchanged: your words to the Overlord never sit in `coord.db` as text. Two
mechanisms carry it out for lessons.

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
- **Your controls apply to lessons** (§9.4 rule 11): pausing learning stops drafting and stops new marks on messages;
  excluding a feed or a project stops lessons from it; a wipe retires every lesson whose message it removed. A wiped
  message has nothing to render, so a restored `coord.db` cannot bring its lesson back: the reader finds no text and
  retires the row. The controls and the privacy journal's learning events are the Overlord's W4 (§9.4 rules 11 and
  12), so lessons from messages ship after W4 (PR 4b, section 12); the read that finds a missing message is built.
- **Answers, digest corrections and your sheet edits** already live in `coord.db` as text, and a lesson may quote them
  and ride a brief or the anchor as text.

### 4.6 The risk of implied lessons, and how you see and remove one

An implied lesson can learn the wrong rule from a passing remark ("not now" read as "never"). Three guards:

1. **Nothing implied is served before you publish it.** The queue is the only path.
2. **Every lesson is shown with its whole source**, its date and the item or message, one tap away.
3. **One tap removes a lesson** from the list, from its notice, or from the line in the console that shows what a
   session was served. Section 7.1 says when a removal reaches each kind of session; a removed lesson is never proposed
   again from the same source.

## 5. Learned skills

A learned skill is a procedure for one kind of task, drafted from a run that went well. This section covers which runs
count, how a draft is made and checked, the queue, the lifecycle and the caps.

### 5.1 Which runs are eligible

The outcome label uses only rows the server writes from its own measurement. The worker's `suite:` line is the worker's
own report about itself, so it does not count.

| Condition | Read from |
|---|---|
| A work run: `RunKind` is `work` (a `review` or `unknown` run never is; the Overlord, the auditor and the replay body hold no work runs) | the run row |
| The run's pull request merged at the head the server verified | the landing line and `.prhistory` |
| The required checks on that head all passed | the landing checks lane, which folds the pull request head's required checks |
| No dequeue of the pull request on its way in | the dequeue lane's notices |
| At most one fix round and no other send-back | the run's `run_events` |
| No stall rung past the first check | the run's `run_events` |

*Table 5a. The eligibility gate. A run that misses any condition is never a source. The landing rows read only in a
project whose landing line is on; a project without it yields no eligible run, and its skills come only from your
on-demand draft of a merged run you choose, which must meet every row but the two landing rows (merged at the
verified head, required checks green; section 5.2).*

This label is one guard of three, not the whole answer to arXiv 2505.16067: your approval at each rung and the holdout
stand beside it. Three recorders that would tighten it do not exist yet: a durable record of hook denies on a run, a
record of the tools a run used, and a record of a secret path being read. They are in Later; until they exist, the
egress mask (section 7.4) is what keeps a secret out of a draft.

### 5.2 Drafting

- **Who drafts: the Overlord, as background work** (§9.2, band 4 of its inbox), offered an eligible run once it closes.
  It reads the run's history through its history door and returns a declared record: a title, a one-line index entry,
  the scope, the source run ids, and the procedure. The procedure is the Overlord's text and is stored as untrusted data.
- **The coordinator's retro may point at a run.** A retro item (§9.7's retro, which that design calls clause 24 as a
  working name; on `main` the number 24 is now the Overlord clause, and the retro takes its number at its merge) can
  name a run as a good source; the drafter reads it first. No coordinator or worker drafts a skill: the research says the agent that did the
  work is the wrong author.
- **On demand.** On any merged run in the console you can tap "Draft a skill from this run"; a run that misses the gate
  is refused `not-eligible`. In a project without the landing line this is the only source of skills, and the run must
  meet every row of Table 5a but the two landing rows (merged at the verified head, required checks green); it must
  still be merged by `.prhistory`.
- **Scope starts at the project.** A skill drafted from one run is project-scoped, whatever the drafter proposes. It may
  widen to a role or the fleet only when a run of a second programme confirms it (the drafter cites both, and §9.7's
  cross-project rule then applies in full).

### 5.3 Checks before a draft reaches the queue

| Check | Rule | Outcome |
|---|---|---|
| A secret | The egress mask would change the text | Refused, `entry-masked`: never stored masked |
| Against learned skills, high overlap | Word overlap (section 4.2) of 0.85 or more with a live or queued learned skill | Dropped; the existing skill's sources gain the run |
| Against learned skills, partial overlap | 0.5 to 0.85 | Queued as an Update of the existing skill |
| Against core skills | Word overlap of 0.5 or more with a core clause or reference | Flagged in the queue: "may repeat core" |
| Command-shaped text | The approval classifier's command lists, run only on backticked or fenced spans | Flagged in the queue: "names a command"; you judge whether it names an operator-only act |

*Table 5b. The checks a draft passes. The first three are mechanical and act; the last two only flag, because whether a
text repeats or contradicts a core clause is a judgement you make at review.*

The classifier's lists match command text, not prose: run on a whole paragraph they would flag ordinary words such as
"roll", and a paraphrase would pass. Restricting them to command-shaped spans keeps the flag meaningful; it is an aid to
your review, not a guard.

### 5.4 The review queue

- A queue row is badged **New** or **Update**, as Kiro Crew does. An Update shows the live text and the proposed text
  one above the other on a phone and side by side on a desktop.
- **Approve carries the digest of what you were shown.** If the candidate changed since you opened it, approve refuses
  `content-changed` and the sheet reloads. An Update whose live skill moved since it was drafted refuses `stale-base`.
- You can edit before approving, choose the scope (within section 5.2's rule), or dismiss with an optional reason. A
  reason becomes a source for implied lessons about what not to draft.
- **No queue row is a Waiting on you item.** One feed line a week says how many wait, after the collaboration design's
  notice; there is no push.

### 5.5 Lifecycle

A learned skill climbs §9.7's ladder unchanged. Because its direction is always `widen`, the two rungs §9.7 gives the
operator for a widening entry are both yours: your approval in the queue is the tick from shadow to canary, and the tick
from canary to live comes once the holdout has a record to show you.

```mermaid
stateDiagram-v2
  [*] --> proposed: drafted
  proposed --> shadow: automatic, after the check pass
  shadow --> canary: your approval in the queue
  shadow --> retired: you dismiss it
  shadow --> lapsed: 30 days in the queue untouched
  canary --> canary: your one-tap renewal, 90 more days
  canary --> live: your tick, record shown, go-live clock starts
  canary --> retired: harm, guard breach, or 90 days not renewed
  live --> live: renewed at 45 days on a measured effect
  live --> stale: not read in 30 days
  stale --> live: read again
  stale --> archived: 90 days unread
  archived --> canary: you restore it
  live --> graduated: promoted, core pull request merged
  live --> retired: harm, guard breach, not renewed, or 90 days after go-live (role, fleet)
  stale --> retired: you retire it
  archived --> retired: you retire it
  lapsed --> [*]
  retired --> [*]
  graduated --> [*]
```
*Figure 4. A learned skill's states. §9.7's ladder with both widening rungs yours; `lapsed`, `stale` and `archived` are
this spec's extension of §9.7's states. A queued skill waits in `shadow`, served to no one, so that is where it lapses.
A restored skill goes back to canary, so it is measured again before it is live. A pinned skill never goes stale.*

- **Pinned** is a flag, not a state: a pinned skill is exempt from going stale and archived.
- **Archived, never deleted.** An archived skill is kept with its record and can be restored.
- **The canary clock.** A canary skill is served for at most 90 days from its first serving unless you renew it with
  one tap (the record shown beside the button), which grants 90 more days. With few runs the holdout may never reach a
  verdict, and this is what keeps such a skill from being served with no clock.
- **The go-live clock, for every scope.** Your tick to live starts a new clock; the canary's days do not count against
  it. Every live skill renews at 45 days only on a measured non-negative effect. A role or fleet skill then graduates or
  retires 90 days after going live. A project-scoped skill can never become core text (it names a private project), so
  it keeps renewing on its measured effect and is not forced to graduate.
- **Four departures from §9.7.** Three are your choice LS7: the canary's one-tap renewal; the count of 90 days from
  go-live for every scope, since §9.7 counts from the first serving, which for a skill that spent its canary waiting on
  your renewal would retire it the moment it went live; and project skills not forced to graduate. The fourth is your
  choice LS13: publishing an unedited Overlord-worded lesson or an imported one sets basis `operator` (Table 3b), which
  widens §9.7's fast path beyond a ruling you stated.

### 5.6 Refinement: a run that did better

When a run that read a learned skill passes the gate and measured better than the skill's record (fewer fix rounds,
fewer send-backs, no stall), the drafter may propose an Update: a new revision that supersedes the live one. It is
queued like any Update, starts at canary again once you approve it, and never rewrites the live text in place. Kiro
Crew's in-place refinement is not taken.

### 5.7 Caps

| Kind | Live at most | Served per session |
|---|---|---|
| Lessons | 24 per project, 8 per role, 16 for the fleet | What the carrier's room allows (section 7.2): narrowest scope first, then most recently confirmed; the rest are counted |
| Learned skills | 8 per project, 4 per role, 12 for the fleet | Index lines, after the lessons, as the room allows; bodies on demand |
| Playbook practice entries | §9.7's 40, 8 per role, now counting `practice` entries only | §9.7's three per card, unchanged |

*Table 5c. The caps, per kind. §9.7's budget of "40 live entries in all" becomes a per-kind budget: lessons and skills
do not count against the practice entries' 40, and each kind has its own cap here (part of LS10). When a cap is full, a
new candidate waits in the queue, and its row says which live item it would have to replace. Kiro Crew's cap of 100 is
for a single user's machine; ours is sized so the whole list can be read on one screen.*

## 6. What learned items may absorb

You asked whether learned skills could absorb some installed skills. In one line: **no installed skill becomes a learned
skill; our adaptations of them and the rules in your instruction files become lessons.**

| Kind | Examples, by kind | Absorbed? | Why |
|---|---|---|---|
| Overlord's own skills | coordinator, worker, reviewer, Overlord, history, linear | Never | They are core: pinned by tests and changed only by pull request |
| Third-party plugin skills, prose only | process skills such as brainstorming, plan writing, debugging | Our adaptations move; the skill stays installed | Copying a skill wholesale loses its upstream fixes and needs a licence that allows it. What is ours is the overrides: "specs are Markdown with Mermaid", "plans stay Markdown", the spec template rules. Those become fleet lessons |
| Third-party plugins that bring tools | MCP servers, hooks, scripts, a knowledge-graph tool, browser tools | No | A tool cannot be absorbed by text; the kit keeps carrying them |
| Instruction files | your global instructions file; the sessions' memory files of the feedback type | Yes, as proposed lessons you publish | They are lessons in all but name: rules with a reason, written down because a session got something wrong |

*Table 6a. What can move into learned items.*

**The order, and what each step lets the fleet stop relying on.**

1. **Feedback memory files, project by project.** Each one is already a rule with a "Why" line. A one-time import pass
   proposes each as a lesson in that project's scope, with the file as its source; you publish them in bulk or one by
   one. After it, sessions no longer need auto memory to carry your rulings: the lessons reach every session, every
   account and every lane, which the memory folders reach only through their links.
2. **Rule sentences in your instructions file.** Imported the same way, fleet scope, each with its line as the source.
   Overlord never edits the file (the ruling of 2026-09-02). The console lists which lines are now lessons, and the file
   stays yours to trim or keep; running Claude Code by hand keeps working either way (kit R7).
3. **Our adaptations of third-party skills**, written as fleet lessons, so a plugin update upstream never overwrites
   them and a session on any lane gets them.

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
serving and every read is an exposure row.*

| Option | Trade-off | Status |
|---|---|---|
| Served by the server, inside the anchor, the card and the brief | No file in any home; no new hook slot; works on every lane; limited by the room each carrier has (section 7.2) and by the `anchor-slot` lane | Proposed |
| A new slot in the hook's card | The hook's slots already sum to 9,951 characters under Claude Code's 10,000-character cap on hook context, pinned by a test; 49 characters are left | Rejected |
| Written into homes as skill files | Writes into Claude Code's home layout, which the kit stops doing; frozen per home; loads as instructions, unfenced | Rejected |
| A kit package in the project layer | Section 3.2 | Rejected |

*Table 7a. How learned items reach a session.*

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
  brief at dispatch and are **frozen for that wave**: a lesson you remove reaches the child at its next dispatch, not
  sooner. Mail that dispatch does not compose, such as a coordinator's direct mail or a fix-round send-back, carries no
  section. After a compaction a child keeps the section only as far as the compaction keeps its brief; it can read its
  brief again with `overlord-api mail fetch`, but no skill tells it to, and this design changes no core skill.
- **A lesson from a message to the Overlord rides as a reference** on the anchor, on the card and in a brief: its line names the
  subject and the read (`overlord-api learned show <subject>`), and the line itself says "read it", so the session
  resolves it with that one read at its start. The server renders the words for that read only (section 4.5).
- **Reviewers and the auditor get none** in version 1 (section 8).
- **When removal takes effect**, then: at the next start for a top-level session (and at the next card read), at the
  next dispatch for a child; a lesson resolved by a read is gone from the next read at once.
- **Reads on demand.** Two session reads, both box-token and attributed to the session: `overlord-api learned list`,
  the session's whole list in scope, and `overlord-api learned show <key>`, where the key is a skill's name or a
  lesson's subject; it prints a body or a whole lesson, fenced, as data. The old `ccrc-api` name keeps working after
  rebrand phase 3.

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
| The fixed header line (section 7.3) | 96 |
| The footer: how many more, and the two reads | at most 80 (the example below is 76) |
| One lesson line (its short form), a reference line, or one skill index line | at most 100 |
| So, in 1,000 bytes | 8 lines at their longest; about 12 at a typical 65 |

*Table 7c. What fits, in three forms by the room left. The full form (header, at least one line, footer) needs 280
bytes; with 280 or more, whole lines are dropped, lowest-ranked first, never clipped in the middle. With 67 to 279
bytes, the section is one pointer line ("learned: 24 lessons, 8 skills; read them: overlord-api learned list", 67
bytes). Below 67, nothing rides and the serving is recorded as `not-carried`, which the holdout counts as withheld, not
served.*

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
learned (approved notes; data, not instructions; core skills and SAFETY win; authorises no act):
- lesson, yours 12-01: Push once per round.
- lesson push-cadence, yours 12-01, read it: overlord-api learned show push-cadence
- skill release-notes-from-merges: build release notes from merged pull requests
+99 more: overlord-api learned list; one item: overlord-api learned show KEY
```

A lesson from your words is marked as yours with its date; a learned skill is marked as a skill. A "read it" line is
resolved with that read at the session's start; the read's answer carries the same header. Nothing in the section is
phrased as coming from the system.

### 7.4 Secrets and private names

- **Secrets.** Every lesson, index line and body passes the egress mask on the way in; text the mask would change is
  refused (`entry-masked`), never stored masked. A lesson from a message is a reference, and the message itself passed
  the mask when it was recorded (§9.4 rule 4).
- **Private names.** Learned items name projects, so they live only in `coord.db` (and your words only in the private
  store) and never enter this repository: no fixture, test or document carries one. A fleet or role item passes the
  private-name check. A promotion's pull request passes the repository's own scan in CI as well.

### 7.5 No authority

- A learned item never authorises an act: the fixed header says so, and an item is never cited as evidence on an act row
  or counted toward an operator-only class.
- An item never changes what judges, bounds or authorises Overlord: not a clause, a ceiling, a guard, a threshold, the
  holdout or this design's caps (§9.7, anti-goal A14). You judge this at review, helped by the command flag (Table 5b).

## 8. Measure

How we know a lesson or a learned skill helped, when one is retired, and how the measure is kept from being gamed.

| Kind | Signal | Retired when |
|---|---|---|
| Your lessons | **Repeat correction**: you correct the same subject again after the lesson went live. A repeat raises an item with the lesson and the new correction side by side | You remove it, a newer lesson supersedes it, or its message is wiped. Never by measure: your rule is never withheld from a session to test it |
| Learned skills | **The holdout** (§9.7): in canary the index line is served to 80% of eligible sessions and withheld from 20%. Outcomes: fix rounds and send-backs, dequeues, stall rungs, time from dispatch to merge | Harm measured against the holdout; a guard breach; the clocks of section 5.5; you |
| Both | **Reads**: how often a body was read when its index was served | Not by itself: a hint shown on the list |

*Table 8a. The signals, per kind.*

**Kept from being gamed** (arXiv 2505.22954):

- **Outcomes come only from rows no served session writes.** Every outcome in Table 8a is written by the server from its
  own measurement: the landing line, its checks lane and dequeue notices, `run_events`, the stall watch. The worker's `suite:`
  line and a reviewer's report text are never an outcome.
- **No learned item reaches a reviewer or the auditor in version 1.** A learned item served to a reviewer would change
  how strict reviews are, and so move the fix rounds the holdout reads. The role layer of `learnedFor` refuses both
  roles, and review briefs carry no learned section.
- **The drafter cannot reach the measure.** The holdout's assignment is made by the server at each serving and recorded
  only in `practice_exposures`, which no reader the drafter has can open; the drafter may not propose a change to the
  holdout, its metrics or the caps (§9.7, A14). It does read run histories, which carry the outcomes, and that is the
  residual risk: it can learn what good runs looked like, which is the point, but not which sessions were held out.
- **A residual stays.** A coordinator served a lesson may rule fix rounds differently. Its rulings are rows the server
  writes, but the coordinator caused them. The holdout's random split spreads that across both arms; it is named here so
  the first measurements are read with it in mind.

**When runs are few.** Most projects run a handful of waves a week, so a project skill may never reach the 20 exposures
the canary needs. It then stays in canary, served to 80%, with its record shown, until its 90-day clock asks you to
renew it or let it retire (section 5.5). The read rate is the cheaper signal in that case; it says a skill is used, not
that it helps, and the list says so.

## 9. The console

One place, **Learned**, with three tabs: Review, Lessons and Skills. A count of waiting candidates rides the
navigation, like other counts. Below 900 pixels the console uses its phone layout, above it the desktop layout. Both
skins, refined and instrument, draw these screens from the same tokens; nothing here is skin-specific. Until About you
exists (W4), Learned sits in the Overlord's area on its own.

**Phone, the review queue:**

```text
+--------------------------------+
| < Learned               Review |
| [Review 3] [Lessons] [Skills]  |
+--------------------------------+
| NEW  lesson  project-a         |
| "Push once per round."         |
| from: your answer, item 0000   |
| [Publish]  [Edit]  [Dismiss]   |
+--------------------------------+
| UPDATE  skill  project-a       |
| release-notes-from-merges      |
| from: run 0000, merged, green  |
| [Compare]  [Approve] [Dismiss] |
+--------------------------------+
| NEW  skill  project-b          |
| flags: names a command         |
| [Open]                         |
+--------------------------------+
```

**Desktop, the lessons list:**

```text
+-------------------------------------------------------------------------------------+
| Learned          [Review 3]  [Lessons 41]  [Skills 9]        Scope: [All v]  [Find] |
+-------------------------------------------------------------------------------------+
| Lesson                                  | Scope     | From         | Served | Last  |
|-----------------------------------------|-----------|--------------|--------|-------|
| Push once per round.                    | project-a | you, 11-12   | 212    | today |
| Never hand me a chore the system can do | fleet     | you, 11-22   | 980    | today |
| Specs are Markdown with Mermaid.        | fleet     | imported     | 64     | 12-01 |
|   repeat correction on 12-01 [see]      |           |              |        |       |
+-------------------------------------------------------------------------------------+
| Selected: "Push once per round."  whole source shown below        [Edit] [Remove]   |
+-------------------------------------------------------------------------------------+
```

The ids in both mockups are placeholders, not real items or runs.

- **A session's row** gains one line, "Learned: 6 lessons, 2 skills served", which opens what that session was served,
  each with Remove.
- **The mark.** "Make this a lesson" sits on your own text where it is shown: a typed answer on an item, a digest
  correction, and (after PR 4b) a message in the Overlord chat. It opens a small sheet with the subject key, the scope
  (the project by default) and a span picker; Save with the whole text makes the lesson live at once. It is not shown
  on a picked option, an accepted recommendation or anything a session wrote, and not while sign-in is dark.
- **About you** entries gain "Make it a lesson" once the operator model's entries exist (W4).
- **Settings, the Shadow lanes card** gains three rows: lessons served, learned-skill drafting, and the canary.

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
| `pinned`, `lastServedAt`, `reads` | the flag and the counters the list shows |

*Table 10a. What `practice_entries` carries beyond §9.7. Your words from a message to the Overlord are never a column:
a lesson holds `message:<id>` in its sources, and offsets for a span, and the server renders the text from the private
store.*

Two new tables, both this spec's: `practice_exposures` (one row per serving, withholding, `not-carried` or read,
written by the one exposure recorder) and `practice_events` (every move of an entry, with its actor, written by the
store's one apply step, whichever of §9.7's three writers called it).

### 10.2 Doors

| Door | Who | Gate | While sign-in is dark |
|---|---|---|---|
| `POST /api/practice/ops` | the Overlord's `propose-practice` and a coordinator's retro: §9.7's practice door | §9.7 places it in two of the parent design's door groups (§11.2): the Overlord's call passes the Overlord's doors' gate order (its caller identity, then the fence), and a coordinator's retro the coordinator-facing doors' (box token, attribution, then the owning coordinator). Each a row in `auth/gate.ts`'s exempt table | works: it only proposes |
| `GET /api/learned` | the console: the queue and the lists | session-gated | works, as the console's other reads |
| `POST /api/learned/:id/publish` | you: publish a proposal (the lesson's basis becomes `operator` and it goes live), or approve a skill from shadow to canary, with your edit and scope | session-gated; project scope with no step-up, role or fleet scope behind the account gate's step-up | refuses `auth-off`: a lesson that goes live must carry your signed-in actor |
| `POST /api/learned/from-source` | you: the mark, "Make this a lesson", on your own message, typed answer or digest correction, with its subject key and scope; a whole text goes live at once with basis `operator`, a span or a cut message is queued for your publish | session-gated; offered only on text the recorders show you typed while signed in; project scope with no step-up, role or fleet scope behind the step-up | refuses `auth-off` |
| `POST /api/learned/:id/tick`, `/renew`, `/restore` | you: canary to live, the canary's renewal, and an archived skill back to canary | each widens what is served, so the same gate as publish, by the entry's scope | refuses `auth-off` |
| `POST /api/learned/:id/dismiss`, `/retire`, `/pin` | you | session-gated, no step-up: each narrows or keeps what is served | works and records `flag-off`, as the rank door does |
| `POST /api/learned/draft` | you: "Draft a skill from this run" | session-gated | works and records `flag-off`; it only proposes |
| `GET /api/learned/session/:id/list` | a session listing its whole list in scope (`overlord-api learned list`) | box token, attributed; a row in the exempt table; writes one exposure row per item listed | works |
| `GET /api/learned/session/:id/show/:key` | a session reading one item by key: a skill's name or a lesson's subject (`overlord-api learned show`); renders a lesson from a message from the private store, with a read-ledger line | box token, attributed; a row in the exempt table; writes one exposure row | works |

*Table 10b. The doors. They register from one new lane source, `server/src/coord/learnedRoutes.ts`, which the
box-token census reads as a lane source of its own and checks against a hand-kept `LEARNED_DOORS` in both directions.
The practice door is §9.7's own and registers where the playbook's build puts it.*

### 10.3 Events and failure contracts

- **Events.** Every move writes a `practice_events` row with its actor, and a feed line for publish, retire and
  supersede. A weekly feed line counts what waits.
- **The reader never folds unmeasured into empty.** If `learnedFor` cannot read the store, the anchor's and the brief's
  learned section is one line, `learned: unavailable`, never an empty section that reads as "nothing learned"; the card
  says the same.
- **Refusal words**, one L0 list, each used above: `lesson-clash`, `entry-masked`, `content-changed`, `stale-base`,
  `not-eligible`. Dismissal reasons, one list: §9.7's `practice-contradicts`, and `other`.

## 11. Risks

What could go wrong once this is built, and what guards each risk.

| Risk | What could happen | What guards it |
|---|---|---|
| A wrong lesson from a passing remark | A remark read as a rule steers every session | Nothing becomes a lesson by being typed: only your mark makes one live at once, scoped to the project by default; one tap removes |
| A coordinator's text taken as yours | A picked option or accepted recommendation becomes a lesson | The mark is offered only on text recorded as typed by your signed-in actor (H29); everything else waits |
| Learned skills that do not help | The research says self-written skills do not help on average | The measured label, your two ticks, the holdout, the 90-day canary clock, archive when unread, caps |
| Growth | The learned section grows like skill text did | It lives inside the anchor's existing ceiling and the brief's existing cap; whole lines drop |
| A child keeps a removed lesson | A worker is served a lesson you removed for the rest of its wave | Stated as the limit (section 7.1); the removal reaches it at its next dispatch |
| Nothing reaches top-level sessions | The `anchor-slot` lane stays dark | Nothing does guard it: until you arm that lane, top-level sessions get no learned items (section 7.1). The build split names it as delivery's precondition, and the auto-start amendment (#4073) proposes to arm it at your consent |
| Your words copied out of the private store | A lesson from a message rides a stored brief as text, out of a wipe's reach | Such a lesson rides only as a reference resolved by a read (section 4.5) |
| A leak of a private name | A learned item reaches this public repository | Items live in `coord.db`, your words in the private store; private-name check on fleet and role items; CI's scan on any promotion |
| Authority creep | A learned item tells a session to run an operator-only act | The command flag at review, the fixed header, the SAFETY tier above everything |
| Gaming the measure | Served sessions move the outcomes the holdout reads | Outcomes only from server-written rows; no items for reviewers or the auditor; the residual is named (section 8) |
| Few runs per project | The canary never reaches a verdict | The 90-day clock asks you; the read rate is labelled as use, not help |
| The playbook arrives earlier | Its first build must carry these kinds | One build split (section 12), coordinated with the Overlord programme's W4b |

*Table 11a. Risks.*

## 12. Build split

After rebrand phase 3 lands, guards first. Each pull request ships in shadow behind its Shadow lanes row.

| # | Pull request | What it carries | Needs first |
|---|---|---|---|
| 1 | Guards | The L0 lists (kinds, the `start` trigger, refusal words, dismissal reasons); the command flag as a pure decider over command-shaped spans, with its false-positive policy (it flags, never refuses); the word-overlap decider; the mark rule (whole, typed, signed in, not cut) as a pure decider; each with a test that goes red when it is removed | nothing |
| 2 | Recorders | The tick door records the signed-in actor and whether the answer was typed or an option picked; the digest correction door records the signed-in actor | nothing |
| 3 | The store and the door | `practice_entries` first created with the three kinds, `practice_exposures`, `practice_events`, the store's one apply step, §9.7's practice door, and the check pass of Table 5b, which stands in for the replay for `start`-trigger entries (LS12). It advertises this spec's own capability word, `learned-v1`, never `practice-v1`, which stays W4b's word for the playbook's practice entries and their 60-day replay | 1 |
| 4a | Lessons from answers and corrections | Your mark on a typed answer or a digest correction (on PR 2's recorders), the publish sheet, the Lessons tab; these words are already in `coord.db` and may ride as text | 2, 3 |
| 4b | Lessons from messages to the Overlord | Your mark on a message to the Overlord, the reference and span storage, the rendered read; the wipe, pause and exclude wiring and the privacy journal's learning events | 4a; the private store's messages (Overlord W1, built); the learning controls and the journal's events (Overlord W4) |
| 5 | Delivery | `learnedFor`, the anchor's learned section, the card's section, the brief's section, the two session reads, the exposure recorder | 3; for top-level sessions, the `anchor-slot` lane live: an operator switch on the Shadow lanes card, seeded `shadow`, which the auto-start amendment (#4073) proposes to arm at your consent. Children need nothing more |
| 6 | Drafted lessons and import | The Overlord's lesson proposals, the queue for them, the import of feedback memory files and instruction-file rule sentences | 4a; the S1 and S2 feeds (Overlord W4) and background work (Overlord W3); proposals from messages also 4b |
| 7 | Learned skills | The eligibility gate, drafting, the Skills tab, Update compare, the retro pointer | 5; background work (W3) and the history door (built); the retro pointer needs §9.7's coordinator retro clause (W4b) |
| 8 | Measure and lifecycle | The holdout split, the canary and live ticks, the clocks, stale, archive, pin, refinement proposals | 7 |
| 9 | Promotion | "Offer for promotion", the request to the repository's coordinator, graduation on merge | 8 |

*Table 12a. The build, in order, with what each pull request needs from the Overlord programme. PRs 1 to 4a and 5
need no Overlord wave that is not built, so lessons from your answers and digest corrections can ship first; top-level
sessions see them once you arm `anchor-slot`, workers at once. Lessons from messages to the Overlord wait for W4's
controls.*

```mermaid
flowchart LR
  G["1 Guards"] --> S["3 Store and door"]
  R["2 Recorders"] --> A["4a Lessons from<br/>answers, corrections"]
  S --> A
  A --> B["4b Lessons from<br/>messages"]
  S --> D["5 Delivery"]
  A --> I["6 Drafted lessons<br/>and import"]
  D --> K["7 Learned skills"]
  K --> M["8 Measure and<br/>lifecycle"]
  M --> P["9 Promotion"]
  W4["Overlord W4<br/>controls, feeds"] -.-> B
  W4 -.-> I
  W3["Overlord W3<br/>background work"] -.-> I
  W3 -.-> K
  C["W4b retro clause"] -.-> K
  AS["anchor-slot lane,<br/>your switch"] -.-> D
```
*Figure 6. The order of the build. Lessons from your answers and corrections reach sessions before anything is drafted,
so the surer half proves the store and the delivery first; dotted edges are what a step waits for outside this design:
Overlord waves, and the `anchor-slot` switch for top-level sessions.*

## 13. Decisions

Each row is this design's call, with the alternative it beats. Every row marked Proposed is yours to approve or change,
and each is listed in Waiting on you.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| LS1 | Where lessons and learned skills live | the playbook extended; a store beside it; the operator model | The playbook extended: one store, one apply step, one holdout; a second lane is a parallel mechanism | Proposed |
| LS2 | How items reach a session | inside the anchor, the card and the brief; a new hook slot; files in homes; kit packages | Inside the server's own carriers: no hook slot is left, no home is edited. Removal reaches a top-level session at its next start; a child is frozen for its wave and sees it at its next dispatch; top-level sessions get nothing until `anchor-slot` is live | Proposed |
| LS3 | What makes a lesson live at once | your mark on your own whole typed text, with its subject and scope; every typed message automatically; the Overlord's pick; any exact span; nothing without a separate publish | Your mark: the mark is your tap, so the lesson is your statement by H29 and needs no second publish; nothing becomes a lesson just by being typed; spans, cut messages and proposals wait for your publish | Proposed |
| LS4 | Who drafts learned skills | the Overlord's background work; the run's own worker; a drafting run per merged run | The Overlord: it reads history through a declared record already; a worker is the author the research faults | Proposed |
| LS5 | Which runs are eligible | Table 5a; any merged run; Kiro Crew's tool-call count | Table 5a: server-measured rows only; the worker's own suite line does not count. In a project without the landing line, only your on-demand draft of a merged run you choose, meeting every row but the two landing rows (merged at the verified head, required checks green) | Proposed |
| LS6 | Order of the build | lessons from your answers and corrections first, messages after W4, drafting after; everything together; messages first | Answers and corrections first: they need no unbuilt Overlord wave and carry the surest label; messages wait for W4's controls, which a wipe needs | Proposed |
| LS7 | The clocks | canary 90 days with one-tap renewal, then a go-live clock for every scope, project skills renewing on measure; §9.7's 90 days from first serving | The go-live clock: counting from first serving would retire a renewed skill the moment it went live; a project skill can never become core text, so it renews on measure | Proposed |
| LS8 | What is absorbed, in what order | memory files, then instructions file, then plugin adaptations; wholesale plugin copies | That order, no wholesale copies: highest yield and lowest risk first, upstream fixes kept | Proposed |
| LS9 | Where it sits in the console | a Learned place with a count and a weekly line; Waiting on you items | A Learned place: the queue never crowds your decisions. No queue row is an item; a lesson clash, a repeat correction and a guard breach each raise one, in the Overlord's own programme | Proposed |
| LS10 | Caps and room | Table 5c and section 7.2's room; Kiro Crew's 100 | Table 5c inside the measured room: 8 to 12 lines on the anchor, what a brief leaves for a worker | Proposed |
| LS11 | Reviewers and the auditor | no learned items in version 1; the same as other roles | None in version 1: their strictness feeds the measure | Proposed |
| LS12 | How a `start` entry is checked before it is served | Table 5b's check pass in place of §9.7's 60-day replay; the replay itself; no check | The check pass: a contradiction with a pinned clause is a judgement of meaning, so it is flagged for your review rather than retired automatically | Proposed |
| LS13 | The basis of a published proposal | `operator` when you publish an unedited Overlord-worded rule or an import; `operator` only for your own words or your edit, as §9.7's fast path; `proposed` for ever | `operator` on publish: the sheet shows the text and lets you edit it, which is the confirm-or-edit H29 names; it widens §9.7's fast path, recorded as a departure in 5.5 | Proposed |
| LS14 | Core skills | edited by learning; changed only by pull request | Only by pull request, as you set on the item | Agreed |

*Table 13a. Decisions.*

## 14. Testing and proof

For the build, not this spec:

- each guard in pull request 1 ships with a test that goes red when the guard is deleted;
- a brief, an anchor and a card composed with a lesson from a message to the Overlord carry its reference line and
  none of its words, the card's snapshot in `coord.db` included, and a span is stored as offsets, never as text;
- the mark rule, the word-overlap decider, the eligibility gate and the command flag are pure deciders with
  table tests, the flag's tests including the prose it must not flag;
- the anchor's tests pin that the learned section never shortens an existing line, never passes 1,000 bytes and drops
  whole lines only; the hook's pinned sum is unchanged;
- dispatch's tests pin that a learned section never makes a brief `oversize`;
- the census tests cover the new doors in both directions;
- a wipe test proves a lesson whose message was wiped is not served after a restore;
- the canary's split and the clocks are replay-tested against recorded runs before the row goes live;
- no fixture, test or document carries a private name: test items use `project-a` and `lane-a`.

## 15. Promise delta

This section states the change to the product's Promise, which the tools parse from the fence below.

```promise-delta
none - a design spec that ships no behaviour; each build pull request carries its own Promise change when it arms a lane
```

## Words used here

- **Lesson:** one rule, from your words, served to the sessions in its scope.
- **Learned skill:** a procedure drafted from an eligible run, approved by you, served as an index line with its body on
  demand.
- **Core skill:** a skill shipped in this repository, its clauses pinned by tests.
- **Playbook:** the Overlord's table of short scoped practice entries, with one write path and a holdout
  (`2026-11-09-overlord-design.md` §9.7).
- **Holdout:** the share of eligible sessions an item is withheld from, so its effect can be measured.
- **Anchor:** the continuity card's short part, which the session hook prints at a start.
- **Whole message:** the entire text of one message, answer or correction you typed, never a part of it, and not one
  the private store cut at its record cap.
- **The mark:** your "Make this a lesson" on your own typed text; it is your tap, so a whole text goes live at once.
- **H29:** the parent design's rule that a fact's basis is derived by the server, and "stated" means done by you under
  the sign-in cookie; accepting a recommendation is not stating it.
- **`anchor-slot`:** the Shadow lanes row that switches the hook from printing the role card to printing the anchor;
  seeded `shadow`, armed by you.
- **Shadow lanes card:** the Settings card with one row per shadow lane, each `shadow` or `live`.

## Where things stand

### Agreed

- Lessons, learned skills and their review queue, designed now and built after rebrand phase 3 (you, 2026-12-02).
- Core skills are never edited automatically; a change to one stays a reviewed pull request (you, 2026-12-02).
- Your words to the Overlord stay in the private store: this is the parent design's §9.4 rule 5 applied, not a new
  choice, by two mechanisms (section 4.5). A lesson or a span from a message is stored as a reference (the message and
  its offsets) and rendered at serve time; and it rides a brief, the anchor or the card only as a reference the session
  resolves with one read, never as text, so no stored brief or card snapshot holds its words. A wipe removes the
  message, so the server renders and serves the lesson nowhere again; its retired row keeps only ids, offsets, its
  subject key and its title. The transcripts and history of the sessions that read the lesson keep it, as they keep a
  quoted mail. Your privacy controls apply to lessons.

### Waiting on you

- **LS1, one store.** Lessons and learned skills become kinds of the playbook's entries. Recommended: yes. A store beside
  it would be a second learning lane with a second holdout competing for the same runs; the operator model is the
  Overlord's private store and is not meant to be served to sessions.
- **LS2, delivery.** Inside the anchor (top-level sessions, once you arm `anchor-slot`; nothing before), the card, and
  the dispatch brief (workers, frozen for the wave, so a removal reaches a child at its next dispatch). Recommended:
  yes. A new hook slot does not fit (49 characters left); skill files in homes are edited per home and load unfenced; a
  kit package is pinned until relaunch.
- **LS3, what makes a lesson live at once.** Only your mark, "Make this a lesson", on your own whole text typed while
  signed in, which sets its subject key (proposed, editable) and its scope (the project the words were said in; a role
  or the fleet only by your choice behind the step-up). Recommended: yes. Making every typed message a lesson
  would turn notes like "done at 14:05" into rules with no subject to dedupe them by; letting the Overlord's pick go live
  would put a model's choice where yours belongs; letting any exact span go live could drop a negation; and asking for a
  second publish after the mark would make you approve your own sentence twice.
- **LS4, the drafter.** The Overlord drafts learned skills as background work. Recommended: yes. The run's own worker is
  the author the research faults; a drafting run per merged run costs a session each time.
- **LS5, eligibility.** A work run, merged at the verified head with its required checks green, no dequeue, at most one
  fix round, no stall past the first check (Table 5a). In a project without the landing line, a skill comes only from
  your on-demand draft of a merged run you choose, which must meet every row but the two landing rows (merged at the
  verified head, required checks green). Recommended: yes. Any merged run is the unlabelled experience the research
  warns about, and the exception is not that: it is one run you picked, still a work run with no dequeue, at most one
  fix round and no stall, and still behind your approval and the holdout; a tool-call count measures effort, not outcome;
  the worker's suite line is self-reported.
- **LS6, order.** Lessons from your answers and digest corrections first (PR 4a), lessons from messages to the
  Overlord after its W4 (PR 4b), drafting after. Recommended: yes. Answers and corrections need no unbuilt Overlord
  wave; messages need W4's wipe, pause and exclude controls before a lesson may rest on one; building everything
  together would make the first lessons wait for W3 and W4; messages first would wait the longest.
- **LS7, the clocks.** A canary skill stops at 90 days unless you renew it with one tap. Your tick to live starts a new
  clock for every scope: every live skill renews at 45 days on a measured effect, a role or fleet skill graduates or
  retires 90 days after going live, and a project skill keeps renewing on measure. Recommended: yes. §9.7's count from
  the first serving would retire a renewed skill the moment it went live; forcing project skills to graduate would
  retire every one, because none can become core text; no clock at all would serve unmeasured skills indefinitely.
- **LS8, absorption.** Feedback memory files, then your instructions file's rule sentences, then our adaptations of
  plugin skills, all as proposed lessons, each `operator` once you publish it (LS13); no wholesale plugin copies.
  Recommended: yes. The memory files are already
  lesson-shaped; wholesale copies would lose upstream fixes and depend on each licence.
- **LS9, the console.** A Learned place with a count and a weekly feed line. No queue row is a Waiting on you item; a
  lesson clash, a repeat correction and a guard breach each raise one, in the Overlord's own programme, since a fleet or
  role lesson has no other programme to sit under. Recommended: yes. Queue rows as items would put dozens of small
  approvals among the decisions only you make.
- **LS10, caps and room.** Table 5c, inside the measured room: about 8 to 12 lines on the anchor, often only a pointer
  line in a long brief. Recommended: start there. Kiro Crew's 100 would not fit any carrier; more room means taking it
  from something already on the card.
- **LS11, reviewers and the auditor.** No learned items for them in version 1. Recommended: yes. Their strictness feeds
  the fix rounds the holdout measures; serving them learned items would let the measure move itself.
- **LS12, the check before serving.** A `start` entry passes Table 5b's check pass in place of §9.7's 60-day replay,
  and a contradiction it finds is flagged for your review, not retired automatically. Recommended: yes. The replay itself
  retires an entry automatically on a contradiction, which for a lesson or a procedure is a judgement of meaning that
  code cannot make; no check at all would leave your review without the flags that point at a possible contradiction.
- **LS13, the basis of a published proposal.** Publishing an unedited Overlord-worded rule or an import (a memory file
  a session wrote, or a rule sentence of your instructions file) sets basis `operator`, like your own words: it never
  expires and is never held out. This widens §9.7's fast path, which covers only a ruling you stated; the publish sheet
  showing the text, editable, is what stands for your seeing it, and a bulk publish sets `operator` only on the texts
  its sheet shows whole. Recommended: yes. Keeping such a lesson `proposed` for ever would put your approved rule on the playbook's clocks
  and holdout, withheld from a fifth of sessions to test it; requiring an edit before `operator` would make you change
  words you already agree with.

### Later

- "Make it a lesson" on an About you entry: when the operator model's entries ship (Overlord W4).
- Three recorders that would tighten the eligibility gate: hook denies on a run, the tools a run used, and a secret path
  read; with the collaboration design's deny reports, when they become durable per run.
- Learned items for reviewers and the auditor: if the first measurements show the residual of section 8 is small.
- Lessons served just in time at a trigger, as playbook practice is: if the start-of-work section proves too coarse.
- A learned skill for a role that runs on another harness: when the kit's harness adapter exists.
- Off-run evidence (a top-level session's corrections) as a lesson source with its own key: with the collaboration
  design's `off-run-occurrences-wait`.

### Carried to the build plan

Points from the third and fourth design reviews that the build plan takes up, by their review ids, so nothing is lost
(C5, C10 and C12's count of departures were fixed in the text):

- **C1:** the overlap rules of 4.2 apply to proposals, imports and drafts; a whole mark on a live same-subject lesson
  offers supersede and is never dropped or queued by overlap (a negation must survive), with a PR 1 test.
- **C2:** the from-source door re-reads its source through the recorders, runs the mark rule, and refuses a
  non-qualifying source or a missing scope, with refusal words in 10.3's list and a red-when-removed test.
- **C3:** a picked option with a typed note is recorded as picked; the note alone may be marked only as a span.
- **C4:** every feed line, item, event and exposure about a message lesson holds the entry id and subject and renders
  the words at read time; an implied rule drawn from your messages is stored where a wipe deletes it; the test of
  section 14 extended to them.
- **C6:** PR 5's delivery row is named, and workers see learned items once that row is live.
- **C7:** a whole text over 300 characters is not offered the live-at-once mark and goes to the span queue.
- **C8:** the effect of a dark `anchor-slot` lane on the Overlord's own card read, stated.
- **C9:** Figure 6 gains the 4b to 6 edge; a PR is named for the reference-line render and the Review tab; PR 3 says
  what the parent's tables become and that `propose-practice` has no live caller before the Overlord's W2.
- **C11:** the reference line's 23-byte prefix against the 100-byte cap and an uncapped `subject`; 280 bytes as 276
  plus newlines; the pointer line at 68 bytes at Table 5c's caps; the role line in the anchor's room.
- **C12:** Table 1c's number ahead of 1a and 1b; "reference", `learned-v1`, "check pass" and "span" in the glossary;
  the "lessons lane" of 4.2 as a row of section 9's Shadow lanes card; `shortForm` for an answer lesson over 100 bytes
  is a reference.
- **C-a:** Table 12a's row 5 adds "(arming is refused until the replay quiz's baseline exists, section 7.1)".
- **C-b:** an on-demand draft "must still be merged, as its close recorded", and Table 5a's merge row names the close
  record beside the landing line.
- **C-c:** 5.5 reads "Four departures from §9.7's clocks and basis; LS12's check pass and LS10's per-kind budget are
  decided with their own decisions".
- **C-d:** the glossary's `anchor-slot` reads "armed by you, or by the quiz programme's coordinator once the baseline
  is confirmed".
- **C-e:** the C7 line reads "waits in the review queue, where you cut or edit it before publishing", for answers and
  digest corrections (a message lesson's statement is null).
- **C-f:** the C11 line names the 23-byte prefix as the lesson line's, and says whether the 100-byte cap covers the
  rendered line or `shortForm` alone.
- **C-g:** Table 12a's caption reads "workers once PR 5's row is live".
- **C-h:** one sentence in 5.5 on whether a `stale` skill is still served.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the figures are unchecked on the rendered page.*
