# Delegated rulings: "Let the Overlord rule", "Rule them all!" and naming your character

**Spec** · 2026-12-02 · Status: Approved by you on 2026-12-03 on item 879, *"as written, with all ten recommendations"*, with your steer that the die rolls names the Overlord writes (section 4.2), met by a pool it keeps topped up; fix round 7; amended 2026-12-03 by your steer on item 842, *"Sorry, the Overlord should be able to do this for me"*, which adds switch items (section 2.10) · Owner: the operator · Linear: none · Related: [the Overlord design](2026-11-09-overlord-design.md), the collaboration design (#4002, not yet on main), [the rebrand](2026-11-29-overlord-rebrand-design.md)

## In short

You asked for three things on 2026-12-02. The first is a way to hand any one item that needs a ruling to the Overlord.
The second is a "Rule them all!" button on Waiting on you, which asks it to rule on everything outstanding, behind a
warning. The third is a name for your character, chosen in setup, with a die that rolls a themed name.

**Handing over one item.** Your tap lets the Overlord rule on that one item, as it stands when you tap, and on nothing
else. In code this is an **entrustment**, a word nothing else in the tree uses.
- **What it covers.** Only the class and effect the coordinator **stated** when it raised the item, never a class the
  Overlord reads for itself, and never an item with no stated class.
- **What it never covers.** Spending, secrets, credentials and accounts, anything irreversible or outward-facing,
  overriding a person, goals and definitions of done, or a choice you reserved.
- **What a ruling can be.** Always one of the item's own options, or for a fact, an entry you already stated. The
  Overlord never writes an answer of its own under an entrustment.
- **A switch item.** An item that asks you to set one Shadow lanes row live or back to shadow. Handed over, the
  Overlord's ruling is to do that one act for you, as its own, and you can overturn it. Setting a row live always waits
  ten minutes for your veto; setting it back to shadow does not. A row that runs the Overlord itself, checks it, or
  calls an outside service with your sign-in is never handed over (section 2.10).

**What guards each ruling.**
- **Its own check in the decider.** That check fails closed: it refuses, naming the cause, whenever anything has stepped
  the Overlord down to `advise` or below, including a cause this build does not know.
- **A wait on bigger rulings.** A ruling that approves a spec or widens scope waits ten minutes of your watched time,
  with Veto and Answer now.
- **Nothing dropped silently.** An item the Overlord will not or cannot rule on comes back to you with its reason.
- **Everything visible.** Every ruling is marked as the Overlord's, and you can overturn it.

**"Rule them all!"** is the same hand-over, one item at a time, over what the programme rail shows. It covers routine
items, facts you have told it and switch items. It never covers goals, specs, scope or an item with no stated class.

**What runs today.** Two things stand between this design and a first ruling, and switch items wait on one more:
- **The rung.** A ruling needs the Overlord's rung at `advise` or above. Today the rung door stops at `chat`: raising it
  to `advise` needs the Overlord programme's W2 route word, `overlord-route-v1`, and to `full` its answer word,
  `overlord-answer-v1`, and neither has shipped. Until you can raise it, the control stays off, showing "The Overlord may
  not rule until you raise its rung".
- **Isolation.** Rulings rest on the server being kept apart from the sessions, and no install can show that yet. A
  one-box install reads `shared-user`, and a two-box install reads `unmeasured`. So once the rung is raised, nothing is
  ruled before the split install but routine items and stated facts, each waiting ten minutes for your veto (your yes
  to Q4, which amends your "no opt-in" ruling of 2026-11-10), except a switch item set back to shadow, which acts at
  once because it only returns the row to its shipped default.
- **Switch items.** Not built: they wait on wave 311 and this build's PR 12.

**Two prerequisites.**
- **A stated "none".** The routine lane needs a coordinator to be able to say "this touches no operator-only class".
  The approved collaboration design (#4002) accepts only O1 to O8 on a raise. Q1 adds `none`; you said yes.
  Without it, the tap and the batch cover only facts you have told the Overlord, and, after the split install, spec or
  scope approvals on one tap.
- **A stated class at all.** Items carry no class yet. Until #4002's class column lands, with this spec's PR 2 on top,
  every item's control stays off, showing the reason "no stated class".

**Naming** goes in the Overlord's Start form on the Throne Room, on a one-time card there, and in Settings. Its die
rolls at once from a pool of names the Overlord writes ahead of time, in each character's voice: 20 to 29 wait at a
time, and at most 10 more a character an hour. Each roll takes a pool name while the pool has one, and a name from the
checked lists only when it is empty. The server checks each written name for length, letters and your private names
before it enters the pool, but not against the web, so a written name could belong to someone else. While the pool is
empty, as in the Start form before the Overlord has ever run, the die rolls from the lists and says so.

**What to check:** nothing more except the author's calls at the end of "Waiting on you". You approved the ten
questions there on 2026-12-03, each as recommended, on item 879.

**Dependence.** This design adds no new dependence on the coding harness. The Overlord's own model, which the product
already runs, writes the names. One existing dependence is reused. A ruling on
a session's question is pressed into that session's dialog by the existing question door, as a coordinator's answer is
today, so it depends on Claude Code's dialog layout exactly as that door already does.

## 1. Context

This section quotes the request, says what the tree holds, and where the Overlord design already stands.

### 1.1 The request

The operator, 2026-12-02, verbatim:

> "I want a "Rule them all!" button up here, that will ask overlord to rule on all oustanding items. It should come with
> a warning to the user. Also, we need to add an option to every item that needs a ruling allowing operator to delegate
> the ruling to Overlord.
> ALSO I want users to name their character when they go through the setup, with a random name generator button in the
> form of a die, and thematic names for the overlord rolled for them"

On 2026-12-03 you ticked item 842, which asked you to set the "Kit for reviewers" row live on the Shadow lanes card,
with the note:

> "Sorry, the Overlord should be able to do this for me"

That steer adds switch items to this design (section 2.10).

"Up here" is the top of Waiting on you: its header (the title and the readiness line) and the summary pills just below
it.

### 1.2 What exists today

Each line below was read from the tree at `main` 5727307774 on 2026-12-02 (sourced).

| What | Where | What it means here |
|---|---|---|
| Waiting on you's header | `pwa/src/ledgers/WaitingScreen.tsx#WaitingHead`: the title and the readiness line in `.wl-head`, a flex row with no wrap. The line (`.ovl-line`, `flex: 1 1 100%`) shrinks to share the row with the title | The button joins this row |
| The summary pills | `pwa/src/ledgers/ledgerWords.ts#summaryWords`: up to seven ("blocking now", questions, usage limits, review caps, "needed soon", "being checked", "came back"), a list below the header | Counts, not filters. They count what the programme rail shows |
| The real filter | the programme rail (`.wl-rail`, "All programmes" and one button per programme), held in the URL query. It sits beside the list above 760 px and above it at 760 px and below (`ledgers.css`, `max-width: 760px`) | "What the list shows" means the rail's choice |
| The list's order | `ledgerWords.ts`: programme groups, blocking programmes first, then by name. Inside one: blocking items, limits, questions, review caps, then the rest | The batch follows this order |
| Row controls | `ItemActs.tsx`: `.wl-acts` only on rows with an action or a cap. The answer marks are their own group, `.wl-marks` | The new control is a group of its own beside `.wl-marks` |
| Item kinds | `shared/ledgers.ts`: `decide`, `do`, `value`, `secret`; items with an `action` | Section 2.4 says which can be handed over |
| An item's revision | `operator_items.revision`, raised by each item move. `raise`, `block` and `unblock` are non-moves (`shared/ledgers.ts#isItemNonMove`) | An entrustment binds the revision. Its own events are non-moves (section 2.5) |
| The item's actors | `ItemActor = 'operator' \| 'coordinator' \| 'ccrc'` | An Overlord ruling needs the actor `overlord` (design C19, E2) |
| The operator's answer | `POST /api/items/:id/tick`, mail by `server/src/coord/ledgersMail.ts#tickMail`, `fromId: 'operator'`. The store stamps `tickedAt` on a tick only. `ledgersStore.ts#newestTickMail` reads only `operator` mail, and is the one reader for the stale label and the duplicate-tick guard | A ruling needs its own mail, a reader arm and a `tickedAt` stamp (section 3.8) |
| Classes on items | none stored. Clause 24 tells coordinators to raise "with `operatorClass` and the effect set", and the item door reads neither. #4002 adds `operator_items.operatorClass`, O1 to O8 only, refusing a raise with none (`class-required`) or an unknown one (`bad-class`) | Every item's class reads `unknown` today |
| Effects on items | none stored. A carrier with no effect, or one not in the catalogue, is refused at the decider's first step (`overlordMayAct.ts#mayCarryRefusal`) | The build gives items an effect beside the class |
| A released ask's class | none: the release body is `{kind, fromId, fromUuid}`. #4002 adds `asks.releaseClass` | Every ask's class reads `unknown` today |
| The could-handle marks | `shared/answerMarks.ts`, labels in `answerMarkWords.ts` | A label that grants nothing. This spec does not change it |
| The authority decider | `server/src/coord/overlordMayAct.ts`. A member is covered only by a cover in both `CLASS_COVERS` and its own row's `covers` (`shared/overlord.ts`). Its isolation step runs on the grant and command paths only. It mints authority `none`, `entry`, `request`, `command` or `grant` (`ACT_AUTHORITY_KINDS`) | A new cover, a new authority kind and a new act kind with its own cell (section 2.3) |
| Answer rungs | `answer-item` and `answer-ask` refuse at `chat` and `advise` and need arming at `full` (`FULL_ARMED`). The gate runs the rung step before the decider | A ruling does not ride those kinds (section 2.3) |
| The ladder | `server/src/coord/overlordLadder.ts#effectiveRung` answers the rung, every binding cause (latches and conditions whose cap is at or below it, each marked known or not) and the causes a named decider reads. The causes are one table, `shared/overlord-ladder.ts#LADDER_CAUSE_MAP` | The cell derives its refusals from this answer (section 2.3) |
| The answer doors | Designed as E2, wave W3, not built. `overlordDoors.ts` has no answer or escalate row | This wave builds four of them (section 7.2) |
| The Overlord's inbox | `shared/overlordInbox.ts`: kinds `probe-round` and `operator-message`; bands served `probe` and `operator` only | The `deadline` band is served for the first time |
| Isolation | `shared/isolation.ts`: `shared-user`, `separate-user`, `separate-host`, and `unmeasured`, which every reader that acts treats as `shared-user`. A one-box install reads `shared-user`, the two-box link `unmeasured` | Section 2.2 |
| The authority journal | `overlordAuthorityJournal.ts#OVERLORD_AUTHORITY_TABLES` | The new tables join it (section 6.2) |
| Overturning an act | `POST /api/digest/correct`, kinds `ask`, `approval`, `call` (`shared/api.ts#DigestRowKind`). `overturnableNow` is not shipped | The build adds both pieces (section 7.2) |
| The character | `shared/face.ts` (`orb`, `dark-lord`, default `dark-lord`), one server row `face_settings`, `GET`/`POST /api/face` | No name exists. The labels are "The Orb" and "The Dark Lord" |
| Starting the Overlord | the Throne Room's body part, `pwa/src/overlord/BodyPart.tsx`: the Start form holds the model and the account set, behind the step-up. Settings only links to it | Naming joins this form (section 4.1) |
| Setup | no first-run flow in the console. The CLI has no `setup` verb | Section 4.1 |
| Skins | Refined and Instrument (`ui/src/styles/skins.ts`). A skin changes density, never colour | Section 5 |

*Table 1a. What the tree holds, and what each fact means for this design.*

### 1.3 Where the Overlord design already stands

The Overlord design settles how the Overlord answers a question. It is **held** for the Overlord first, and only when
the server's checks say it may settle the question alone (§6.7). Once a question has reached you, it is yours. The
answer door refuses it with `operator-has-it`, and the Overlord may only attach a brief. "You decide" (§6.6, H8) picks
its recommendation for you, once that recommendation is on screen.

Nothing lets you hand back a question that has already reached you, before the Overlord has said anything, and say "you
rule on this". An entrustment fills that gap. It is the one operator act that lifts `operator-has-it` for one row at
one revision. It is not a command: a command is your tap on the one act the server rendered (§3.8, H8). An entrustment
comes before any option is chosen. So it gets its own cell in the decider, its own guards, and the staging the design
gives any O3 answer you did not pick yourself.

## 2. Handing over one item: "Let the Overlord rule"

This section says what the tap is, what it covers, the decider cell that admits a ruling, which rows get the control,
the states, what the Overlord rules from, when it hands back, tasks, undoing a ruling, and switch items.

### 2.1 What the tap is

**An entrustment is your one-shot cover for one row at one revision.** Tapping "Let the Overlord rule" writes one
`item_entrustments` row (section 6.2), holding the row, its revision, your device's actor and a deadline. The server
hands the row to the Overlord through its inbox. The Overlord then rules through its answer door, or hands it back
through `/escalate` with a reason.

| | What it says | Grants anything? | Who answers | Lasts |
|---|---|---|---|---|
| "The Overlord could answer this" (could-answer) | A training label | No. Unchanged by this spec | You | Kept as a record |
| "I'm not sure of my answer" (unsure) | A label on your own answer | No | You | Kept as a record |
| "You decide" (designed, §6.6) | Pick the recommendation shown | It is your answer | You, by picking theirs | One row |
| A command (designed, §3.8) | Do this one act the server rendered | Yes, that act | The Overlord, that act only | Once |
| **"Let the Overlord rule" (new)** | **Pick one of this item's options, now** | **Yes, for a stated class it covers, on this row at this revision** | **The Overlord, or it comes back** | **Until it ends (section 2.5)** |
| A grant (designed, §7.2) | One effect, one programme, standing | Yes, after a shadow period | The Overlord, on held rows | 30 days |
| The autonomy rung (designed, §7.5.1) | Every answer off the critical list | Yes, standing | The Overlord, on held rows | Until lowered or latched |

*Table 2a. The tap beside what exists or is designed.*

- **The tap does not tick the could-answer mark.** An entrustment is its own record. Marks keep their meaning.
- **The code word is "entrust"**, chosen because "delegation" already names delegated worktree leases in the tree. The
  console's words stay "Let the Overlord rule".
- **A ruling is an option pick, for every class.** The Overlord picks one of the options the item carries. On a `value`
  item it answers with the span of an entry you stated, as the server renders it. It never writes an answer of its own
  under an entrustment. A `decide` item with no options to pick is not entrustable (`not-entrustable:no-options`). A
  `value` item carries no options (the raise door refuses options on any kind but `decide`), and it is entrustable
  through its stated entry alone. A switch item is the one exception: its ruling is the one act it names (section 2.10).

### 2.2 What one tap covers

A tap covers only the class and effect the raiser stated on the row, read from the item. It never covers a class the
Overlord states, and never `unknown`. The Overlord may still add a class member it sees (design H17: a class only
grows), and an added member it cannot cover sends the item back.

| Stated class and effect | One tap? | Why |
|---|---|---|
| `none`, effect `pick-option` (needs Q1) | Yes | A routine choice the coordinator raised for your preference |
| `none`, effect `set-lane`, on a switch item (needs Q1) | Yes, live always **staged**, shadow at once (section 2.10) | The one act you would do on the Shadow lanes card, on a row this design does not reserve |
| O3, effect `approve-spec` or `widen-scope` | Yes, **staged** (section 2.3), after the split install only | You read the item and chose. Staging keeps the design's forged-caller promise |
| O3, effect `approve-dod`, `change-goal` or `accept-limit` | **No (Q2, recommended no)** | `change-goal` and `accept-limit` are refuse cells at every rung, and all three are on the critical list (C81) |
| O5, effect `state-a-fact` (a `value` item) | Yes, answered only from a stated entry resting on your own message | The tap adds nothing to O5's one cover: `CLASS_COVERS.O5` stays `stated-entry`. It cannot know a fact you have not stated |
| O7 and O8, from #4002 | **No (Q3, recommended no)** | #4002, approved 2026-12-02, gives each "an empty entry in `CLASS_COVERS`" |
| no class stated (`unknown`), or no effect stated | **Never** | The design's floor (below) |
| O1, O2, O4, O6, or an effect whose reversibility is `irreversible` | **Never** | The operator-only list's hard core (design §7.3, R1) |

*Table 2b. What one tap covers.*

**Why `unknown` is never covered** (the programme coordinator's ruling on review 4686). The design's floor, §6.7, "Why a
floor": *"An optional field can be left out. If a missing class meant none, an omission would lower the class. Under
D-8126 a coordinator raises items only for O1 to O6, so an item with no class is more likely operator-only than not."*
The catalogue keeps that line: `unknown` is *"a class this build does not know: never none (R1), and never covered"*
(`shared/overlord.ts`), and `CLASS_COVERS.unknown` stays empty. Covering it would let the never list rest on the
Overlord's own reading of a class.

**A stated `none`** (Q1). #4002, approved, stores O1 to O8 only, refuses a raise with no class (`class-required`) and
one it does not know (`bad-class`, "for an unknown class or `unknown`"), and rules its not-an-ask cases the
coordinator's, never raised: *"N8 | A choice with a clear best option: act on it and report what was done"*. So under
#4002 alone no class-none item can exist. Q1 asks to make `none` a class a raiser may **state**, distinct from an absent
class:
- **What it is for.** An item the coordinator chose to raise for your preference, that touches no operator-only class.
  The N cases stay the coordinator's and are never raised.
- **Where it stops.** A preference whose wrong pick would be costly and that the coordinator cannot infer (#4002's O7,
  with its `notInferable`) is O7, never `none`. PR 2 pins that line in the coordinator skill's text, with its test.
- **What stays the same.** An absent class still reads `unknown` and is never covered. `bad-class` still refuses
  `unknown`.
- **Its effect.** A stated `none` carries the new routine effect, `pick-option` (section 2.3).
- **What a no leaves.** The tap covers stated facts, and spec or scope approvals after the split install. The batch
  covers stated facts only. Asks are out of scope. The warning and Table 3b shrink with it.

**The isolation gate.** A ruling needs the server's isolation read to be a measured `separate-user` or `separate-host`.
Today none is:
- **A one-box install** reads `shared-user` and is refused `server-not-isolated`.
- **A two-box install** reads `unmeasured` and is refused `unmeasured`.
- **What you see.** Both show one plain sentence: "Waits for the split install: this server cannot yet show it is kept
  apart from the sessions."

**Before the split install (Q4).** The design caps the ladder at `advise` on a shared box and refuses grants and
commands there, by your ruling: *"There is no opt-in (the operator's ruling of 2026-11-10): a switch that turns
authority on where it can be forged would ask the operator to accept a risk the design can remove"* (§7.4). A yes to Q4
amends that ruling for one narrow lane:

| Before the split install, a tap covers | Exposure to a forged caller | Recommended? |
|---|---|---|
| **Class `none` and `state-a-fact` only; an option pick, a stated entry or a switch item's one act only, never an ask; every ruling staged with the veto window but a switch set back to shadow** | A process that forges the Overlord's attribution, with an entrustment open, could stage a pick among that item's own options, a stated entry you wrote, or the live a switch item names, and could set a named row back to shadow at once, its shipped default. You can Veto it in the ten-minute window, or overturn it after. A forger cannot write its own text, cannot reach an O3 item, and cannot answer a session's question, because no ask answer is ever staged | **Yes (Q4)** |
| Nothing | None | No: the feature you asked for would not run on any install you have |
| Everything a tap covers after the split install | A forger could stage a spec approval or a scope widening, held back only by the window | No |

*Table 2c. Q4, before the split install. Everything above class none and stated facts waits for the split install.*

### 2.3 The decider cell

A ruling never rides `answer-item` or `answer-ask`, which refuse at `advise` and need arming at `full`. It rides one new
act kind with a cell of its own.

**The catalogue edits** (`shared/overlord.ts`), and no others:

| Edit | Where |
|---|---|
| A new cover, `entrusted`: "the operator's open entrustment of this row at this revision" | `COVER_KIND_MAP` |
| `CLASS_COVERS.O3` gains `entrusted` | `['grant', 'command', 'operator-request', 'entrusted']` |
| `approve-spec` gains `entrusted` | its `covers`: `['grant', 'command', 'entrusted']` |
| `widen-scope` gains `entrusted` | its `covers`: `['grant', 'command', 'operator-request', 'entrusted']` |
| A new effect, `pick-option`: "Answer a routine question with one of its options", `classes: []`, `answer: true`, `compensable`, compensator `correction-mail`, no covers, rungs `FULL_ARMED`, ceiling `answer` | a new row, off the critical list. It is `compensable`, not `reversible`: work moves on a ruling at once, so a ruling is undone by the correction mail, and the catalogue lets only a `compensable` row name a compensator |
| A new effect, `set-lane`: "Set one Shadow lanes row to the state its switch item names", `classes: []`, `answer: false`, `reversible` (Overturn sets the row back for what starts after it; sessions pinned, put to sleep or dispatched while the row was live stay as they are), no covers, rungs `FULL_ARMED`, ceiling a new counted group `lane` (2 a programme an hour, 6 in all; author's call) | a new row, off the critical list. It writes the row through the Shadow lanes door's decider only, never a registry marker, so `live-box-act` stays refused and unchanged (section 2.10) |
| A new carrier act kind, `rule-entrusted`: carries its question's effect, `answer: true`, its least strength the effect's, ceiling `answer`, chat refuse, advise allow, full allow | a new row |
| `ActAuthorityKind` gains `entrusted` | `ACT_AUTHORITY_MAP` |

*Table 2d. The catalogue edits. `approve-dod`, `accept-limit`, `state-a-fact`, O5, O7, O8 and every other row and class
are unchanged, and D4 pins that. `change-goal` is a row of the design (Table 7.1a) that the catalogue does not hold yet.
The cell refuses it from C81's derivation, coded in the cell, with no catalogue row.*

**The decider edits** (`overlordMayAct.ts`), in PR 3:
- **A new path.** An `entrusted` cover arm in the path choice, taken only for a `rule-entrusted` act on the entrusted
  row.
- **Step 11 skipped.** `askOrAct` is not asked for `rule-entrusted`. The evidence floor of step 10 still runs, since the
  row's `answer` is `true`.
- **Step 12's mint.** It mints `entrusted:<id>` on the new path.
- **Added members.** The Overlord's added class members are an input that can only refuse.

A red-first test pins that the evidence floor and the skipped `askOrAct` hold together.

**The one-target rule.** The cell allows an answer only on the row an entrustment names, at that revision, while the
entrustment is `handed`, or `staged` at the commit re-check. So at `advise` it is the only path that answers anything,
and only the entrusted row. It arms no answer kind.

**It fails closed.** The cell reads `effectiveRung`'s answer and refuses whenever any of these holds, naming the cause
as `entrust-refused:<cause>`:
- a binding cause, a latch or a standing or unmeasured condition, whose cap is at or below `advise`;
- a latch whose cause this build does not know (`known: false`), as `entrust-refused:unknown`;
- a read-by condition that stands or is unmeasured, when its reader is on the cell's list, `ENTRUST_REFUSING_READERS`:
  `askOrAct` (supervision debt), arming and the grants lane (two weekly checks missed).

The causes come from `LADDER_CAUSE_MAP`, the one table, so no second copy is kept here. A cause with a cap, or a latch,
added there later is refused with no edit to the cell. A read-by condition added later is refused once its reader is on
the cell's list, and a D7 case with a synthetic cause table pins that. A condition this build does not know is pushed
with the cap `off`, so the rung step stops it first, as `rung-below` (Table 2e's last rows).

**The isolation cause.** The ladder's `shared-user` cause spans both reads, `shared-user` on one box and `unmeasured` on
two. The cell never names it `entrust-refused:shared-user`. It answers with the isolation read's own word,
`server-not-isolated` or `unmeasured`, on every path, class none and stated facts included. The only exemption is
`ENTRUST_EXEMPT_CAUSES`, a named allow-list in L0 holding that one cause, and only if you answer yes to Q4. Then, for a
class-none ruling or a stated fact, the cause forces staging instead of refusing. The rung step still stops anything at
`chat` first.

| Cause, as Table 7.5a writes it | Cap or reader | The cell's word |
|---|---|---|
| three answers overturned in 24 hours | `advise` | `entrust-refused:<its cause key>` |
| the audit under its floor, or down ten points | `advise` | as above |
| no audit verdict past the audit gap | `advise` | as above |
| an act ceiling hit | `advise` | `entrust-refused:act-ceiling-hit` |
| the third unwitnessed write in a day | `advise` | `entrust-refused:unwitnessed-third` |
| an invariant-monitor violation | `advise` | `entrust-refused:invariant-violation` |
| no witness off the server's volume since boot | `advise` | `entrust-refused:no-witness-since-boot` |
| a generation off the designated model, its replay not passed | one under your rung: `advise` at `full` | `entrust-refused:off-model` |
| `server-isolation` `shared-user` or `unmeasured` | `advise` | the isolation step's word: `server-not-isolated` on one box, `unmeasured` on two. "Waits for the split install: this server cannot yet show it is kept apart from the sessions" |
| the breaker opened three times today | `advise` | `entrust-refused:<its cause key>` |
| supervision debt | a condition read by `askOrAct` | `entrust-refused:supervision-debt` |
| two weekly checks missed | a condition read by the grants lane | `entrust-refused:<its cause key>` |
| a missed drill | a latch: answers return to shadow | `entrust-refused:missed-drill`, refused as a latch |
| a latch whose cause this build does not know | its stored cap | `entrust-refused:unknown` |
| a condition whose cause this build does not know | cap `off` | the rung step: `rung-below`, returned as `released:rung` |
| a restore detected, probes failed, `degraded`, the 95% load line | `chat` | the rung step: `rung-below`, returned as `released:rung` |
| your own rung below `advise`, Pause and a manual step-down included | your rung | the rung step: `rung-below`, returned as `rung-not-raised` |

*Table 2e. What the derivation refuses today. Rows without a key yet join `LADDER_CAUSE_MAP` in the Overlord programme's
wave W3, and are refused the moment they do.*

**What else the cell runs.**
- **The decider's own steps.** The fence (term, generation, act key), the identity floor of the effect and the evidence
  floor for a classed answer: an O3 ruling resting only on inferred evidence comes back `evidence-too-weak` (§6.3). For
  every `rule-entrusted` act the isolation check reads as above: a measured separate user or host goes on; otherwise,
  under a yes to Q4, a class-none ruling or a stated fact is staged; otherwise it is refused with the read's word. The
  cell does not ask `askOrAct`, because you priced the ask yourself when you tapped (author's call).
- **The act ceiling.** A batch over one programme could hit a ceiling, and an act-ceiling hit raises a latch that caps
  `advise`, which the cell then reads as a refusal of every ruling, fleet-wide, until you clear it. A carrier counts
  against its own group, `answer`, and against its carried effect's group too, such as `fact` for a stated fact. So the
  batch stops short of the ceilings: the lane holds a member while the act's group or its carried effect's group is at
  its programme or all-programme ceiling. A member held back waits inside its fixed deadline, then comes back
  `ceiling-reached`.
- **C81's derivation, in the cell and again at the commit.** *"`change-goal` is derived, never taken from a label ...
  whatever the row states: any effect, `widen-scope` included, whose subject is a goals version that changes the
  definition of done (`doneWhen`) or the pin (`specPath`, `inShort`) is `change-goal`"* (design §7.5.1). An entrustment
  is your own cover, so the subject rule applies as it does under a grant. An effect that derives to `change-goal` is
  refused `operator-only:change-goal`.
- **Staging.** A ruling is **staged** while identity is attributed, as H26 stages a grant's: "The Overlord will answer B
  at 14:10", with Veto and Answer now. The window is ten minutes of observed time. After eight hours of wall time with
  the window not run out, the item falls back to you. The commit runs the cell again. Which rulings are staged:
  - **after the split install:** every O3 ruling;
  - **before it:** every ruling, class none and stated facts included, under Q4;
  - **on both:** a switch item's live; its shadow is never staged, because it returns the row to its shipped default
    (section 2.10).
  A class-none ruling or a stated fact acts at once only after the split install.
- **Never an O3 ask.** An entrustment never covers an ask whose class holds O3 (design §7.2: *"No ask answer is ever
  staged. A child waits on a live dialog. An O3 ask goes to the operator with the recommendation"*). For the same reason
  no ask is covered before the split install.
- **The authority word, on every path.** The decider mints what it mints today, plus the new kind: `none` for class
  none, `entry:<id>` for a stated fact, `entrusted:<id>` for O3. Every `rule-entrusted` act row also carries the
  entrustment's id in a column of its own, written by the lane, so every ruling names its entrustment whatever the
  decider minted. The authority is never `delegated`, which the design's act table uses for your own "You decide"
  (§10.1).
- **Until staging is built.** PR 3's cell refuses every ruling it would stage as `entrust-refused:staging-absent` until
  PR 6 lands: every O3 ruling, every switch item's live, and before the split install every ruling but a switch
  item's shadow. So nothing that must be staged commits
  unstaged, even if the split install lands between them. A test per lane pins it.

**Citing a ruling in `goals modify`.** The reference check gains one arm. It accepts an act that:
- is a committed `rule-entrusted` act, never staged, vetoed or voided;
- has the effect `approve-spec` or `widen-scope`;
- targets an item of the same programme row and incarnation;
- names this change as its subject;
- is off the critical list after C81's derivation;
- carries neither `overturned` nor `superseded`.

A class-none or O5 entrusted act never validates a reference. D4 and PR 6 pin it.

### 2.4 Which rows get the control

| Row on Waiting on you | Control | What the Overlord can do |
|---|---|---|
| `decide` item with options and a stated class it may cover | "Let the Overlord rule" | Pick one of its options |
| `value` item stated O5 | "Let the Overlord rule" | `state-a-fact` from a stated entry, or hand it back `only-you-know` |
| A session's question (an `asks` row, an AskUserQuestion dialog) released with class `none` and effect `pick-option`, after the split install | "Let the Overlord rule" | Pick one option. The existing question door presses its key in the dialog |
| `do` item (a task) | **Q5, recommended "Ask for another way"** | Section 2.8 |
| A switch item (a `do` item carrying a `lane-arm` action) stated `none` with `set-lane`, on a row this design does not reserve | "Let the Overlord rule" | Do its one act, or hand it back (section 2.10) |
| An item or ask with no stated class or effect | The control shown off: "No stated class: the coordinator must say what kind of decision this is" | Nothing |
| A row the split install must come first for | The control shown off: "Waits for the split install: this server cannot yet show it is kept apart from the sessions" | Nothing |
| `secret`, other action items, a switch item on a reserved row, painted dialogs, permission prompts, usage limits, review caps, label cards, "Ask me" rows, a `decide` item with no options | none | Section 2.2 and the design's reasons: a secret never reaches a session; an action is a door act, not an option; prompts keep their own keys; a limit is O4; a cap lift is its own act kind; a label card is training data; "Ask me" is yours by your own mark; with no options there is nothing to pick; a reserved row is section 2.10's |

*Table 2f. The control on each row. An ask is bound to its `asks` row id and its `askKey`, and an answer to an ask whose
state or key moved is refused `row-moved`. An ask is covered only when its release states class `none` and effect
`pick-option` (PR 9 adds the effect to the release body). One released without them comes back `no-stated-class`.*

### 2.5 Its states

```mermaid
stateDiagram-v2
  [*] --> queued: tap, or a batch member
  queued --> handed: the lane hands it over
  queued --> withdrawn: Take back, Stop, or your own answer
  queued --> returned: row moved, refused, or its deadline passed
  handed --> ruled: class none or a stated fact after the split install, or a switch set to shadow
  handed --> staged: an O3 ruling, a switch set live, or any other ruling before the split install
  handed --> returned: hand-back, deadline, not ready, refused, row moved
  handed --> withdrawn: Take back, Stop, or your own answer
  staged --> ruled: the window ran out, and the commit passed
  staged --> withdrawn: Veto, Answer now, or your own answer
  staged --> returned: voided, row moved, or the window not run in eight hours
  ruled --> [*]
  returned --> [*]
  withdrawn --> [*]
```
*Figure 1. An entrustment's states, one closed list in L0 (`ENTRUST_STATES`, moves in `ENTRUST_TRANSITIONS`, which holds
exactly these edges). `ruled`, `returned` and `withdrawn` are terminal. Every other state has a deadline, and every
deadline has an edge to a terminal state, so every entrustment ends. The L0 test derives that from the table.*

| State | Its deadline, fixed when the state is entered and never moved | At the deadline |
|---|---|---|
| `queued`, one tap | 30 minutes from the tap | `returned`: `not-ready:<word>` if the Overlord is not `ready` then, else `queued-too-long` |
| `queued`, a batch member | the batch's bound, 3 hours from its start | `returned`, `timed-out` |
| `handed` | 20 minutes from the hand-over | `returned`, `timed-out` |
| `staged` | ten minutes of observed time, or eight hours of wall time | commit to `ruled`, or `returned`, `window-not-run` |

*Table 2g. Deadlines (author's call on the numbers). A queued entrustment keeps its fixed deadline whatever the readiness
word, unlike a hold (design Table 6.7c): the console shows you a countdown, so it never moves.*

- **The revision binds.** The tap records the item's revision. Entrusting, taking back and coming back are **non-moves**
  in the item's history, like `raise` and `block`, so they leave the revision alone. Any real move of the item, by
  anyone, raises it, and the next sweep ends the entrustment in any non-terminal state, `staged` included: `withdrawn`
  if you moved it (your own tick or answer), `returned`, `row-moved`, if anyone else did. An answer that names another
  revision is refused `revision-stale` and changes nothing.
- **One at a time, fleet-wide** (author's call). The lane hands one entrustment at a time, single taps and batch members
  alike, single taps first. The Overlord's thread rules one item per turn, and a restart loses what queues in its head.
  A staged ruling is not handed, so it does not hold the lane.
- **You answering first wins.** While an entrustment is not terminal, your own answer ends it `withdrawn`, and a late
  ruling is refused. If its ruling committed first, your answer is the design's correction (§6.7): `overturned` if you
  saw its ruling, `superseded` if you did not.
- **Take back** ends a `queued` or `handed` entrustment `withdrawn`. **Veto** ends a `staged` one the same way. Both
  narrow, so neither takes a step-up, and both work while sign-in is dark.

### 2.6 What the Overlord rules from, and what it records

It follows the design's procedure (C18):
1. **Class and effect**, as stated on the row. It states any member it sees beyond them, which can only send the item
   back.
2. **Goals and rulings**: the ratified goals version, the definition of done, the ledger and your recorded rulings.
3. **Precedents**: the nearest settled questions, with any that went wrong marked.
4. **Your model**: the five best entries for the question.
5. **The item itself**: the options, the coordinator's recommendation and why, any brief, and the item's history.

Its answer records the option it picked, the classes it sees, the ids it rests on, **its confidence** (a stated
probability that the pick holds up, scored, shown beside the cell's measured record and never instead of it), up to
three reasons each marked measured or judged, and a sealed outcome test (§6.9). The act row is a `rule-entrusted` act
with the authority of section 2.3 and the entrustment's id.

### 2.7 When it will not or cannot rule

An entrustment that does not end in a ruling leaves the item on your list with the pill "Back from the Overlord" and one
line. The reasons are one closed list in L0 (`ENTRUST_RETURN_REASONS`), which every return reads:

| Reason | Who decides it | What you see |
|---|---|---|
| `no-stated-class` | the door, at the tap | "No stated class: the coordinator must say what kind of decision this is" |
| `operator-only:<member>` | the Overlord or the cell | "Spending is yours" (the member in plain words) |
| `only-you-know` | the Overlord | "Only you know this: <what it needs>" |
| `needs-your-direction` | the Overlord | "This turns on direction you have not set: <the question>" |
| `options-do-not-fit` | the Overlord | "None of the options serves the goal. It would want: <one line>" |
| `evidence-too-weak` | the cell | "It found nothing to rest a spec or scope ruling on" |
| `server-not-isolated`, `unmeasured` (isolation) | the cell | "Waits for the split install: this server cannot yet show it is kept apart from the sessions" |
| `entrust-refused:<cause>` | the cell | The cause in plain words, from Table 2e |
| `not-ready:<word>` | the lane | "The Overlord is <readiness sentence>" |
| `queued-too-long` | the lane | "It waited behind other hand-overs too long" |
| `rung-not-raised` | the door or the lane | "The Overlord may not rule until you raise its rung." A `rung-below` refusal while your own rung is below `advise`: never raised, paused or stepped down. When a cap also holds, this word wins |
| `released:rung` | the door or the lane | "A cap holds the Overlord below `advise`: <the cap>." A `rung-below` refusal while a cap, not your own rung, holds it below `advise` |
| `ceiling-reached` | the lane | "It stopped short of the hourly limit on answers, facts or switches for this programme" |
| `timed-out` | the lane | "It did not rule in time" |
| `window-not-run` | the lane | "The ten-minute veto window did not run within eight hours" |
| `voided` | the lane | "The staged ruling no longer held when it came to commit" |
| `row-moved` | the lane | "The coordinator changed or withdrew this item". For a switch item, also: the Shadow lanes row's state (shadow) or confirm key (live) differs from the tap's |
| `switch-refused:<verdict>` | the Shadow lanes door's decider | Its own refusal in plain words: the lane is gated, sign-in is off, the replay quiz's baseline is missing, or the row could not be read |
| `restored` | Confirm the restore | "A restore ended this hand-over" |
| `no-other-way` | the coordinator, on "Ask for another way" | "The coordinator found no other way: <what you still need to do>" |

*Table 2h. Why an item comes back. A hand-back carries the Overlord's lean when it has one, attached as a brief.*

- **Low confidence is not a reason.** It rules with its best pick and says how sure it is.

### 2.8 A task (a `do` item)

The Overlord cannot do your act: it has no shell and does no execution (R12). **Q5** has two answers:

| Option | What happens | Better because | Worse because |
|---|---|---|---|
| **"Ask for another way" (recommended)** | The Overlord relays to the coordinator, as an outcome: "find a way to this item's goal that needs no act of the operator's". It never suggests loosening a rule, the sandbox or an approval (#4002's N7). The item stays on your list, marked "The Overlord asked for another way". The coordinator withdraws the item if it finds one, or it comes back `no-other-way`, with what you still need to do | It turns the one thing the Overlord can do for a task into a tap, and leaves the act yours | It adds a relay per task, which a coordinator may answer slowly |
| No control on tasks | Nothing | It is simplest, and says plainly that tasks are yours | A task you could avoid stays on your list until you ask the coordinator yourself |

*Table 2i. Q5. "Rule them all!" never includes tasks. A switch item is not a task here: its act is a server door's,
not yours at a terminal (section 2.10).*

### 2.9 Undoing a ruling

An overturn goes through the one correction door, `POST /api/digest/correct`, with a new row kind for an Overlord act
(design §10.3). It mails the coordinator what to undo. What can still be undone is measured when you ask
(`overturnableNow`). Neither piece exists today, and both are in the build (section 7.2). A ruling the coordinator has
acted on is compensable: the correction asks it to undo, and nothing rolls back by itself. An answered ask is the same:
the session went on at once. A switch ruling is the exception: it is overturned through the Shadow lanes door (section
2.10).

An overturn of a ruling counts like any other. It is a miss in the cell's record, and three in 24 hours latch the rung at
`advise`. The fail-closed cell then refuses every ruling until you clear it. That latch is a row the Overlord programme's
wave W3 adds to the ladder's cause table; it does not exist today. So PR 10, which ships "Rule them all!" and its
warning ("Three overturns in a day stop it"), waits on that row.

### 2.10 A switch item

Your steer on item 842 (section 1.1) adds one act the Overlord may do for you. A **switch item** is a `do` item that
carries a `lane-arm` action: it names one Shadow lanes row and the state to set it to, live or shadow. The Overlord
programme's wave 311 (run 4796, ticket switch-item-act) builds it: your Act on the item runs `decideLaneArmPost`, the
Shadow lanes door's decider, as you, through `POST /api/items/:id/act`, and wave 311 makes that decider take an actor.
Until this build's PR 12 lands, a switch item is an action item, with no control and left out of a batch.

**What the ruling is.** Under an entrustment, from one tap or as a "Rule them all!" member, the Overlord's ruling on a
switch item is to do its one act, or to hand it back with a reason (Table 2h). It picks nothing and writes nothing of
its own: its answer door takes "do it" for a switch item, and refuses any other row or state, `not-the-named-switch`.
- **The decider.** The act runs through the same decider as your Act, with the entrusted actor. The decider accepts
  that actor for exactly the row and the state the item names, and for nothing else.
- **What it records.** The act row is a `rule-entrusted` act carrying `set-lane`, with the entrustment's id. The item
  ends by the act move, as your Act ends it, with the actor `overlord`: the act move admits `overlord` for a switch
  item under an open entrustment, and for nothing else. That is one row of the one-writer transition table, recorded in
  section 6.2's item history beside the `overlord-answer` move, because a ruling the Overlord made must never be
  recorded as yours. The Shadow lanes feed line names the Overlord and the entrustment, and the row shows the ruling as
  the Overlord's.
- **The rest of this design applies unchanged.** The rung, the isolation rule (Q4), the ten-minute veto wait, the
  ceilings and the fail-closed cell (section 2.3), the states and deadlines (section 2.5) and Overturn (section 2.9).

**Live waits; shadow does not** (the programme coordinator's rulings of 2026-12-03).
- **Setting a row live widens what runs**, so it is always staged, before and after the split install, with Veto and
  Answer now. The commit runs the cell and the decider again.
- **Setting a row back to shadow returns it to its shipped default**, which each row already runs safely, so it acts at
  once, on both installs, which is the one exception to Q4's "every ruling staged". A forger could only return a lane
  to its default, which you set live again.

**The decider's refusals stay the decider's.** A gated lane, sign-in off, a missing replay quiz baseline and an
unreadable row each come back to you with its reason, `switch-refused:<verdict>`.
- **Sign-in, for the entrusted actor.** The decider's sign-in input is true only when sign-in is armed on the server at
  the commit and the entrustment was written by an account-gated operator actor. Otherwise a live is
  `switch-refused:sign-in-unarmed`, so a live staged before you switched sign-in off does not commit.

The tap binds the row:
- **At the tap.** The store records the row's state and, for a live, its confirm key, as the Shadow lanes card's Live
  reads them. A tap that hands over a live shows you the same facts the card's Live confirm shows, before it is
  written.
- **At the commit.** The cell compares them for every switch ruling, live and shadow alike: the state for a shadow, the
  confirm key for a live. A shadow whose row's state differs, or a live whose confirm key differs, comes back
  `row-moved`. A shadow compares the state only, so a row set to another state and back since the tap is not
  `row-moved`: the shadow then commits, and returns the row to its shipped default. The decider never asks a shadow for
  the key, so the comparison is the cell's.

**Its class.** The coordinator states the item's class as for any item: a switch item is raised with class `none`
and effect `set-lane`, so it needs Q1. Under a no to Q1 a switch item has no control. One stated anything else is
refused `not-entrustable:switch-class`, and one stated O8 (a choice you reserved) is never covered (Q3).

**Reserved rows.** A switch item never covers a row that runs the Overlord, checks it, or calls an outside service with
your sign-in. Each row of `LANE_ARM_LANES` takes exactly one place in an L0 table, `ENTRUST_LANE_PLACES` in
`shared/entrust.ts`, typed over every lane, so a new lane does not compile until it is placed (author's call on the
places):

| Row | Place | Why |
|---|---|---|
| `continuity`, `launch-profile`, `anchor-slot`, `kit-launch-overlord` | reserved | They run the Overlord's own body. The design arms the first three only through your consent's start lane (C85) |
| `invariants` | reserved | It checks the Overlord: shadow would silence the monitor that raises its latches |
| `kit-gateway`, `kit-gateway-oauth` | reserved | Live answers calls through an outside service with your sign-in (O4, outward-facing) |
| `roster-card`, `approval-park`, `working-idle-sleep`, `cap-counts-working`, `kit-launch`, `kit-launch-worker`, `kit-launch-plain` | entrustable | A fleet behaviour you set on the card, undone going forward by setting it back |

*Table 2j. The Shadow lanes rows a switch item may name. A reserved row is refused `not-entrustable:reserved-lane` at
the tap and again in the cell. Item 842's row, `kit-launch`, is entrustable. The Shadow lanes card stays the one tap
until wave 311 and this build's PR 12 land.*

- **The SAFETY rules.** A switch item names a Shadow lanes row only, never a registry marker or a `ccd` verb. Switches
  with doors of their own, such as the collector's, the delegation lane's adoption and Pause, are not Shadow lanes
  rows, so a switch item cannot name them.
- **Overturn sets the row back.** A switch ruling is overturned through the Shadow lanes door
  (`POST /api/coord/lane-arm`), as your own write, with its confirm for a live. The ruling's Overturn (Table 5a) sends
  that write with one new optional field, `overturns: <entrustment id>`. The field is additive and its absence permits:
  the door's one body reader admits it, and a write without it is today's write. `POST /api/digest/correct` answers
  `cannot-undo` for a switch ruling and points there. PR 12 extends `overturnableNow` to `set-lane`: true while the row
  still holds the state the ruling set, and false once anyone has changed it since.
  - **What is an overturn.** A write carrying `overturns` is an overturn only when all four hold: its `lane` is the
    ruling's row, its `choice` is the state the row held before the ruling, `overturnableNow` holds, and the
    entrustment names an open switch ruling with no overturn recorded yet. The read, the check and the miss are one
    synchronous step. Only such a write records a miss in the cell's record, through the record's one writer.
  - **Any other write carrying `overturns`** is refused `not-an-overturn` and writes nothing. `overturns` changes none
    of `decideLaneArmPost`'s refusals: each still stands for a write that carries it.
  - **A write without `overturns`**, any later change on the card, yours or anyone's, counts as nothing: it is neither
    an overturn nor a miss, and it ends Overturn for that ruling.
  - **What it undoes.** Overturn sets the row back for what starts after it; sessions pinned, put to sleep or
    dispatched while the row was live stay as they are.

## 3. "Rule them all!"

This section says which items the button covers, the warning, the confirmation, the pace and order, what happens when
the Overlord is busy or down, what you see after, and what the coordinators receive.

### 3.1 Which items

**Q6.** The button covers what the programme rail shows:

| Option | Better because | Worse because |
|---|---|---|
| **The rail's choice (recommended)**: "All programmes" is everything, one programme is that programme | You rule on what you are looking at, and the button's count says how many | You must pick "All programmes" to sweep the fleet |
| Always every programme | One meaning, whatever the rail shows | It rules on items you are not looking at |

*Table 3a. Q6.*

### 3.2 What it covers

A batch writes one entrustment per member at once. You have not read each item, so it covers less than one tap.

| | One tap | "Rule them all!" |
|---|---|---|
| Stated class `none` (decide items; asks after the split install), if Q1 is yes | Yes | Yes |
| `value` items stated O5, through `state-a-fact` | Yes | Yes |
| Switch items stated `none` with `set-lane`, on an entrustable row (section 2.10) | Yes, live staged | Yes, live staged |
| O3: approving a spec, widening scope | Yes, staged, after the split install | **Never**, so a batch never approves a spec |
| No stated class or effect (`unknown`) | Never | Never |
| Goal and definition-of-done changes, O7, O8 | Q2 and Q3, recommended no | Never |
| Tasks | Q5 | Never |
| Never-list classes, secrets, other action items, reserved rows, prompts, limits, caps, labels, "Ask me", items with no options | No | No |
| Items already handed over | n/a | Left out |

*Table 3b. One tap against the batch. If Q1 is no, the batch covers stated facts only. Items the batch leaves out stay on
your list untouched. The batch row records the list it left out, with each reason, once at its start.*

- **Its size.** At most 50 members a batch (author's call), and a bound of three hours from its start. A member not
  handed by then comes back `timed-out`, which the warning says ("for up to three hours"). The lane also stops short of
  the hourly ceilings of the act's group and its carried effect's group, `answer` and `fact` among them (section 2.3),
  so a long batch over one programme slows rather than tripping the latch.

### 3.3 The warning, word for word

The button opens a sheet in the page. The server fills in the numbers and picks the first bullet's one true sentence for
this install. **Q7** asks you to approve this text. Recommended: approve it. Every sentence is true of what the build
does, once PR 10's dependence on the overturn latch is met (section 2.9). Counted from the title to the Stop line, with
markup left out, it is 209 words as shown here, against 228 for fix round 1's text counted the same way. As the sheet
draws it, with one of the two sentences, it is 195 words before the split install and 191 after. The switch words (the
first sentence's "or sets the Shadow lanes row a switch item names" and the switch bullet) show only when a member is a
switch item; without them it is 164 and 160.

> **Let the Overlord rule on 9 routine items?**
>
> It picks one of each item's own options, answers a fact from what you told it, or sets the Shadow lanes row a switch
> item names, one item at a time, for up to three hours. It rules from your goals, your past rulings and what it has
> learned of you, even when unsure, and says how sure it was.
>
> - **Before the split install:** each ruling waits ten minutes of your watched time, with Veto, then takes effect.
>   **After the split install:** each ruling takes effect at once, marked as the Overlord's.
> - **Switch items, either way:** setting a row live waits ten minutes, with Veto; setting one back to shadow takes
>   effect at once.
> - **You can overturn any ruling.** Work already done is not rolled back. Three overturns in a day stop it.
> - **It never rules on** goals, specs, scope, spending, secrets, accounts, people, or anything public or permanent.
> - **14 items are left out** and stay on your list: 6 with no stated class, 3 goal or spec decisions, 2 tasks, 1 secret,
>   2 already handed over.
>
> Stop at any time: items it has not ruled on stay on your list. A ruling still waiting its ten minutes keeps its Veto.
>
> [ Cancel ]   [ Rule them all (9) ]

- **Cancel is the default.** It has the focus when the sheet opens, and Escape cancels.
- **The first bullet shows one of its two sentences**, the one true for this install. The switch words show only
  when a member is a switch item.
- **The members are listed** under the text, collapsed to titles on a phone, each with its programme.
- **The count is measured at confirm.** If the list changed, the sheet says "2 items changed since you opened this"
  and shows the new count before it starts.
- **The left-out line lists only the reasons that apply.** A reason with no items is not shown.

### 3.4 Confirmation

The batch always asks the account gate's step-up ("Confirm it's you") after "Rule them all". A single tap asks it when
the row's stated class is anything but `none` (the programme coordinator's ruling, F6 of review 4686). Stop, Take back
and Veto take none: they narrow.

### 3.5 Pace and order

- **One at a time**, shared with single taps (section 2.5). Each member's 20 minutes start when it is handed.
- **In the list's own order**: programme groups as drawn (blocking programmes first, then by name), and inside a
  programme blocking items, then questions, then the rest. When the design's `decisionRank` exists (§6.6), the batch
  reads it instead.
- **Behind your chat.** An entrustment rides the inbox's `deadline` band, after `probe` and `operator`. This wave serves
  that band for the first time, with this one kind in it. A message you type mid-batch is read first, and the member's
  deadline keeps running.
- **The lane is a row in the existing lane schedule**, not a new poller. It hands the next member, ends past-deadline
  rows, and applies Table 3c.

### 3.6 When the Overlord is busy, down or paused

| The Overlord is | Before the batch | During the batch |
|---|---|---|
| `ready` | The button works | Members are handed one at a time |
| Mid-turn | The button works | The wake mail is idle-gated. The member waits inside its deadline |
| `renewing`, `restarting`, `saturated`, `unproved` | The button is off, with the readiness sentence | Nothing new is handed. The handed member keeps its deadline. Queued members wait to their fixed deadline (Table 2g), then come back `not-ready:<word>` |
| `unmeasured`, the server just started | Off | Nothing new is handed until the boot re-seed reads the word |
| `unmeasured`, the registry unreadable; `absent`, `off`, `dead`, `stranded`, `dialog-open`, `wedged`, `deaf`, `degraded` | Off | Everything not yet ruled comes back at once, `not-ready:<word>`, in one grouped push |
| A cap below `advise` | Off | Everything not yet ruled comes back, `released:rung` |
| Your own rung below `advise`, Pause and a manual step-down included | Off: "The Overlord may not rule until you raise its rung" | Everything not yet ruled comes back, `rung-not-raised` |

*Table 3c. Readiness and the lane, shaped as the design's retention table (Table 6.7c), with one departure: a queued
entrustment's deadline is fixed (Table 2g). One decider, `entrustRetention`, reads it. A staged ruling is not "not yet
ruled": its window runs on.*

### 3.7 What you see after

A summary card sits at the top of Waiting on you until you dismiss it, and the feed gets one line.

```text
Rule them all · 14:02 to 14:31 · 6 ruled · 2 back to you · 1 stopped · 14 left out
Ruled for you
  #812  Retry policy for the sync lane      B: exponential, cap 5   sure 0.80  [Overturn]
  #815  Default sort for the run list       A: newest first         sure 0.65  [Overturn]
Back to you
  #818  Label for the archive control       It found the options do not fit the goal
  #821  Default theme for new installs      Only you know this: your taste in colour
Left out
  6 with no stated class · 3 goal or spec decisions · 2 tasks · 1 secret · 2 already handed
```

- **A push only when it matters.** If you left the page, one push says the batch ended, through the one notice funnel.
  An item that comes back pushes on its own only if it is blocking.

### 3.8 The coordinators

A ruling on an item reaches its coordinator through a sibling of `tickMail`, `fromId: 'overlord'`. It keeps the subject
the coordinator already reads (`done: item <id>: <title>`), so `items confirm` and `items return` work unchanged:

```text
From: overlord
Subject: done: item 812: Retry policy for the sync lane
The Overlord ruled item 812 (decide) of programme p for the operator,
who entrusted it (entrustment 41).
The ruling: option B, exponential, cap 5.
Authority: none (class none), entrustment 41.
Cite it by act 9034 through the act read.
Re-measure before you confirm; return it with what you found if it does not hold.
```

- **The move.** The item moves `open` to `checking` by a new move, `overlord-answer`, with the new actor `overlord`. The
  move stamps `tickedAt`, as your tick does, and its answer is the option's text.
- **The stale label and the duplicate guard.** `newestTickMail` gains an arm: it reads the newest tick mail from
  `operator` or `overlord`. So the label and the guard see the ruling's mail as they see yours. A test pins that a ruled
  item whose mail the coordinator acked never reads stale.
- **Your rulings' history.** The continuity reader that collects your rulings gains one arm: it reads `overlord` mail
  that names an entrustment, marked as the Overlord's.
- **A session's question.** A ruling on an ask presses the option through the existing question door, and its
  coordinator gets system mail from `overlord`, as the design's Figure 5 draws.
- **A switch item.** It ends by the act move, as your Act ends it, so it never reaches `checking`. The move's actor is
  `overlord`, which the act move admits for a switch item under an open entrustment and for nothing else (section
  2.10), so the ruling is never recorded as yours. Its coordinator gets the mail wave 311's act sends, from `overlord`,
  naming the entrustment and the act.

## 4. Naming your character

This section says where you name your character, how the die works, the names it rolls, where the name is kept and who
reads it, and how you change it.

### 4.1 Where "setup" is

The console has no setup flow. The one moment that works as setup is **starting the Overlord**, on the Throne Room
(`pwa/src/overlord/BodyPart.tsx`, its Start form). Settings only links there. **Q8**:

| Place | What it shows | Ends when |
|---|---|---|
| The Start form, after the account set | "Name your Overlord": the name field and the die, beside the current character's face at small scale, with "Change character" linking to Settings, Appearance | The Start succeeds or is cancelled |
| A one-time card on the Throne Room, "Meet your Overlord" | The same field and die, for installs started before this ships | A name is saved, or you tap "Not now". Both are recorded on the server, so the card never returns, even if you later clear the name |
| Settings, Appearance, the Character card | The name field and the die under the two characters | Never: this is where the name is changed |

*Table 4a. Q8. Recommended: all three. The alternative, a new first-run wizard, would be a whole flow for one field, and
the console has nothing else to set up yet. Settings alone would hide the name from most people starting the Overlord.*

### 4.2 The die

```text
 Name your Overlord
 ┌──────────────────────────────────────┐  ┌─────┐
 │ Skarvex the Unrebased                │  │  ⚄  │  Roll a name
 └──────────────────────────────────────┘  └─────┘
  Rolled from the Dark Lord's list. Names come from the list
  until the Overlord writes more.
```

*The Start form before the Overlord has ever run: its pool is empty, so the die rolls from the list.*

**The die rolls from a pool of names the Overlord writes** (your steer of 2026-12-03 on item 879: *"One thing, I
don't understand why we have to limit to 30 names, and not an infinite possibility that is LLM-generated?!"*). The
die never waits on the Overlord: the Overlord keeps a **pool** of names topped up ahead of time, and the die rolls from
it at once. The pool is how names written by the Overlord meet your steer without the die ever waiting.
- **A die button** labelled "Roll a name" for screen readers. **Pool first:** each roll takes an unused pool name while
  the character's pool has one, and a name from its checked list (section 4.3) only when the pool is empty, never the
  name already in the field. It tumbles for a moment, and not at all with reduced motion.
- **A name the die shows is used.** The console marks a pool name used as it shows it, so that row is never shown
  again. A list name can come round again, as today. Whether a later batch may write a name the pool has held or a list
  name is PR 13's duplicate check (section 7.2).
- **Topping up.** When a character's unused pool falls below 20 names (the floor, author's call), the server puts one
  unhurried inbox row before the Overlord asking for a batch: up to 10 names with titles (author's call) in that
  character's voice (section 6.3). The Overlord answers through the name pool door (section 6.1), at most one batch an
  hour (author's call). So 20 to 29 names wait unused at a time, and the pool grows by at most 10 a character an hour.
- **No new dependence.** The Overlord's own model, which the product already runs, writes the names, through the body's
  existing door process and two new tool rows on it (section 6.1).
- **The server checks every written name on arrival**, at the name pool door, before it enters the pool:
  - **its shape:** the face door's parser (`parseCharacterName`, section 4.4), then the pool door's narrower rule: after
    NFKC, a name or a title holds Latin letters (A to Z, either case), spaces, hyphens and apostrophes only, and the
    joined name adds only the comma of the comma join; and the 40-character limit on the joined name;
  - **the private-name check:** the built-in private names and, once you have uploaded one, your private-name list,
    read twice: as the joined name, and again with its spaces, apostrophes and commas made hyphens and with them
    removed, so "Zz Alpha" and "Zz'Alpha" are hits wherever "Zz-Alpha" is;
  - **the join grammar** below.
  A name that fails is dropped and counted, never stored. The Latin-letters rule closes the lookalike-letter route
  only; the second reading closes the separators.
- **Which list, and failing closed.** With no list ever uploaded, only the built-in private names are checked, as every
  other private-name check does. An unreadable list or a throwing check stores no name: that batch still closes its
  ask and spends the hour, and its reason is recorded.
- **Empty pool, the list.** With no unused pool names the die rolls from the list. That covers the Start form before the
  Overlord has ever run, and any time the pool has run dry: before the Overlord has written a batch, while it is off,
  or once its names are spent and the next batch has not come.
- **The field is plain text.** Edit the roll or type your own. Empty means no name, and the console uses the character's
  label ("The Dark Lord").
- **The sentence under the field** says where the name in it came from:
  - after a pool name: "Written for the Dark Lord by the Overlord, not checked against the web";
  - after a list name: "Rolled from the Dark Lord's list", and while the pool is empty, "Names come from the list until
    the Overlord writes more";
  - before any roll, for a saved name, and once you type: "Type a name, or roll one".
- **The roll is pure.** One L1 function, `rollName(character, pool, current, random)`, where `pool` is the unused pool
  names: it draws from `pool` while `pool` holds a name other than `current`, and from the list otherwise. `random` is a
  plain function returning a number in [0, 1). The console passes `Math.random`, and tests pass a seeded one.
- **The join.** A title starting "the" or "of" follows a space ("Skarvex the Unrebased", "Gloamrick of the Long
  Ledger"). A title starting "who" follows a comma ("Lumirel, who counts the waves"). Any other title follows a comma
  ("Obsidrel, Keeper of the Landing Line").

### 4.3 The names

Each character has its own list (**Q9**), and you approved the lists (**Q10**, 2026-12-03). The die now rolls from
them while the Overlord's pool is empty, and takes a pool name while it has one (section 4.2). Every name and every
title was composed for this spec and checked with web searches on 2026-12-02, each searched on its own, quoted. A name
the Overlord writes is not searched: once the research lane (#4130) is live, it may be (Later).

**The rule.** A candidate was dropped if it matched, or came within one letter of, any of these:
- a character, place, brand, company or real person;
- the title of a work, a known title or epithet, or a well-known phrase.

A candidate that was only cautioned was dropped too. A search that finds nothing is not proof that nothing exists, so
the field stays editable.

| The Dark Lord: names | | | | |
|---|---|---|---|---|
| Skarvex | Morgrevane | Gloamrick | Quorvane | Kelvorax |
| Wrathmere | Obsidrel | Ixtrebor | Duskarion | Thornevar |

*Table 4b. Ten names for the Dark Lord.*

| The Dark Lord: titles | | |
|---|---|---|
| the Unrebased | of the Long Ledger | Keeper of the Landing Line |
| of the Seven Pools | the Thrice-Reviewed | Sealer of Predictions |
| the Green-Checked | the Unhurried | Shepherd of Sessions |
| of the Quiet Fleet | | |

*Table 4c. Ten titles, themed on the work it rules: 100 names in all. The longest is "Morgrevane, Keeper of the Landing
Line", 38 characters.*

| The Orb: names | | | | |
|---|---|---|---|---|
| Lumirel | Iolenne | Sefrael | Aurivane | Ondrix |
| Orrasin | Solvenne | | | |

*Table 4d. Seven names for the Orb.*

| The Orb: titles | | |
|---|---|---|
| the Softly Shining | of the Steady Glow | Keeper of the Green Check |
| the Unclouded | Light of the Fleet | the Even-Tempered |
| of the Clear Horizon | Reader of Ledgers | the Ever-Lit |
| who counts the waves | | |

*Table 4e. Ten titles for the Orb: 70 names in all.*

**Dropped by the checks.**
- **Dark Lord names:**
  - Vorthane, Velkarth, Azkorr and Corvath, each one letter off a published name or a surname;
  - Vashkar and Gravenmoor, each one letter off a village;
  - Sablethorn, one letter off a fictional planet;
  - Morvael, Ombrith, Thrennos, Zerethul and Stygorn, cautioned.
- **Orb names:**
  - Caelith, Quessa, Lorivel, Ithrel, Calumen, Nivaline and Vireen;
  - Pellara and Meridane, cautioned.
- **From the first review:** Seravo, Draxholm, Veyra and Kastrel.
- **Titles:**
  - "Warden of Main", "Breaker of Stalls", "Lord of the Merge Queue", "Who Watches the Queue" and "the All-Seeing",
    each an echo of a known line;
  - "the Patient", the title of a television series;
  - "Master of Waves", the name of a trading card;
  - "the Lucent", a company's name;
  - "the Final Word", the title of an album;
  - "the Unblinking" and "who never sleeps", cautioned (a trope page's title, and a well-known nickname).

### 4.4 Where the name is kept, and who reads it

- **One server row per character**, in a new table `face_names` (character, name, updatedAt, actor), beside
  `face_settings`. It is keyed by character, so a third character is a row, not a column. One writer, `setFaceName`.
  `face_settings` gains `nameCardEndedAt`, written once by the card's save or "Not now". The device copy in
  `pwa/src/lib/character.ts` keeps the name for first paint and offline, under its existing rules.
- **The door is the face door, widened.** `POST /api/face` accepts `{name: {character, value}}` and `{nameCard: 'ended'}`
  beside `{character}`. `GET /api/face` answers `names` (a map with one key per named character, a missing key meaning
  never named) and `nameCardEnded` (a boolean). Both are additive, and the console shows the name field only when `GET`
  answers `names`. The gate is today's: session-gated, no box token, no step-up. A name grants nothing.
- **Checked once, in L0.** `shared/face.ts#parseCharacterName` (new): NFKC, then trimmed, then 1 to 40 characters of
  letters of any script, digits, spaces, apostrophes, hyphens, commas and full stops, as you approved. An empty value
  clears it. The parser's edges in PR 1 pin each of these. A name you type keeps this rule. A name the Overlord writes
  is held to more at the name pool door: Latin letters only (section 4.2), so a lookalike letter of another script
  cannot carry a private name past the check.

| Reader | What it does with the name |
|---|---|
| The console, where the Overlord speaks | The chat's sender, the readiness line ("Skarvex is ready"), the Throne Room's heading, "Ruled by Skarvex", the character's accessible name |
| The console's controls and warnings | Keep "the Overlord" (author's call): a control reads the same for everyone, and in docs |
| The Overlord session | Its card carries the name as one quoted field, so it can sign its chat messages. It is data, never an instruction |
| Coordinators, mail, act rows, logs and ids | Never. They keep `overlord`. A name is a costume, not an identity |

*Table 4f. The name's readers.*

### 4.5 Changing it

In Settings, Appearance, the Character card. Switching character keeps each one's name, so switching back brings the old
name back. The Overlord's card picks up a change at its next turn. No renewal is needed.

## 5. The console

This section places each control at each width, in both skins, against the shipped CSS, and lists their states.

### 5.1 Above 760 px (Instrument, and Refined at desk width)

```text
┌ Waiting on you  Skarvex is ready ──────────────────────── [ ⚔ Rule them all! (9) ] ┐
│ 3 blocking now · 4 needed soon · 1 being checked · 1 came back                     │
├──────────────┬─────────────────────────────────────────────────────────────────────┤
│ All          │ Decide #812  Retry policy for the sync lane           Blocking      │
│ programme-a  │   [ ] Could answer  [ ] Not sure   [ Let the Overlord rule ]        │
│ programme-b  │ Decide #815  Default sort for the run list            Needed soon   │
│              │   With the Overlord since 14:03 · 17 min left         [ Take back ] │
│              │ Decide #819  Approve the export spec                  Later         │
│              │   The Overlord will answer B at 14:10     [ Veto ]  [ Answer now ]  │
│              │ Do     #823  Rotate the box token         [ Ask for another way ]   │
└──────────────┴─────────────────────────────────────────────────────────────────────┘
```
*Mockup 1. `.wl-head` stays a flex row with no wrap, as shipped. The readiness line keeps `flex: 1 1 100%` and shrinks
beside the title. The button is `flex: none` at the row's end, so the three share one row. The pills stay below. The row
control is a new group, `.wl-entrust`, beside the marks group (`.wl-marks`), never inside the row's button.*

### 5.2 From 640 to 760 px

The head is the same row: the title, the readiness line shrinking between them (its text wraps inside its own box,
`overflow-wrap: anywhere`) and the full button. At 760 px and below the rail leaves the side and sits above the list, as
it does today (`max-width: 760px`, inclusive).

### 5.3 Under 640 px (Refined on a phone)

```text
┌──────────────────────────────┐
│ Waiting on you ┌──────┐[⚔ 9] │
│                │Skarv…│      │
│                │ready │      │
│                └──────┘      │
│ 3 blocking now · 4 needed    │
│ soon                         │
├──────────────────────────────┤
│ All · programme-a · progr…   │
├──────────────────────────────┤
│ Decide #812  Blocking        │
│ Retry policy for the sync…   │
│ [ ] Could answer [ ] Unsure  │
│ [ Let the Overlord rule ]    │
├──────────────────────────────┤
│ Decide #815  Needed soon     │
│ With the Overlord · 17 min   │
│ [ Take back ]                │
└──────────────────────────────┘
```
*Mockup 2. The button shrinks to its icon and count, with "Rule them all!" as its accessible name. The readiness line
stays beside the title as shipped, wrapping inside its own box. The rail sits above the list. Under `pointer: coarse`
the button is at least 44 by 44 px, as the screen's other tap targets are. The sheet of section 3.3 opens full height.*

### 5.4 States

| Control | State | What it shows |
|---|---|---|
| Rule them all! | idle | "Rule them all! (9)" |
| | nothing to rule | Hidden when the count is zero |
| | unavailable | Shown off, with the reason on hover or long press: the readiness sentence; for isolation, "Waits for the split install: this server cannot yet show it is kept apart from the sessions"; for the rung, "The Overlord may not rule until you raise its rung"; a cause in plain words; or "Sign in to hand over rulings" |
| | confirming | The sheet, then the step-up |
| | running | "Ruling 4 of 9 · Stop" in its place, with a thin progress bar under the header |
| | partly done, done | The summary card, until dismissed |
| A row | can be handed over | "Let the Overlord rule" |
| | no stated class | The control off, with the one-line reason |
| | waits for the split install | The control off: "Waits for the split install: this server cannot yet show it is kept apart from the sessions" |
| | rung not raised | The control off: "The Overlord may not rule until you raise its rung" |
| | queued, handed | "With the Overlord since 14:03 · 17 min left · Take back", and in a batch "Queued, 3rd" |
| | staged | "The Overlord will answer B at 14:10 · Veto · Answer now" |
| | ruled | "Ruled by Skarvex: B · sure 0.80 · Overturn", until the coordinator confirms |
| | a switch item, staged or ruled | "Skarvex will set Kit for reviewers live at 14:10 · Veto · Answer now", then "Skarvex set Kit for reviewers live · Overturn". Overturn sets the row back through the Shadow lanes door with `overturns`, and with the card's Live confirm when it sets a row live |
| | came back | The pill "Back from the Overlord" and its reason line, until you answer |

*Table 5a. States. Both actions join the command palette (`command/registry.ts`), and take a key only where the registry
has one free.*

- **"Ruled for you"** is a new group on Waiting on you, drawn from the act read (`GET /api/acts`), beside "Calls made for
  you", which keeps holding coordinators' calls.
- **Both skins and every theme.** The button uses the existing primary door style with the attention tone. The row pills
  use the `checking` and `bounced` tones the summary already has. Nothing adds a colour, so the contrast gate's rules hold.

## 6. Server and data

This section names the doors, the store, the journal records, the events and what the Overlord receives, with each
failure contract. Every operator door is session-gated, and nothing new types into a pane.

### 6.1 Doors

| Door | Caller | Gate | What it does | Refusals |
|---|---|---|---|---|
| `POST /api/entrustments` | the operator | session, account gate; step-up beyond class none | Hand over one row: `{kind: 'item' or 'ask', id, revision or askKey, mode: 'rule' or 'another-way'}` | `auth-off`, `step-up`, `no-stated-class`, `not-entrustable:<why>`, `already-entrusted`, `row-moved`, `rung-not-raised` (it wins when a cap also holds), `released:rung`, `entrust-refused:<cause>`, `server-not-isolated`, `unmeasured`, `not-ready:<word>`, `authority-rolled-back` (503), `journal-unreadable` (503), `unavailable` |
| `POST /api/entrustments/:id/withdraw` | the operator | session, works dark | Take back | `already-ended`, `unknown-entrustment` |
| `POST /api/entrustments/:id/veto` | the operator | session, works dark | Veto a staged ruling | `not-staged`, `already-ended`, `unknown-entrustment` |
| `POST /api/entrust-batches` | the operator | session, account gate, step-up always | Start a batch: `{programme or null, shown: [{kind, id, revision or askKey}]}` | the first door's, and `batch-running`, `list-changed` (with the new count), `nothing-to-rule`, `too-many` |
| `POST /api/entrust-batches/:id/stop` | the operator | session, works dark | Stop: queued and handed members end `withdrawn`. A staged member keeps its window and its Veto | `already-ended`, `unknown-batch` |
| `GET /api/waiting` | the operator | as today | Each item and ask view gains `entrustment`: absent from an older server, else `{state: 'none'}` or the entrustment's view. The view gains `entrustBatch`, absent or the batch's view. Never `null` | as today |
| `POST /api/overlord/items/:id/answer` and `/escalate` (design E2) | the Overlord | box token, the Overlord gate, the fence | The entrusted arm only. W3 adds the held arm. For a switch item it takes "do it" in place of an option | the cell's words, `revision-stale`, `entrustment-ended`, `not-an-option`, `not-the-named-switch`, `switch-refused:<verdict>`, `bad-reason` |
| `POST /api/overlord/questions/:id/answer` and `/escalate` (design E2) | the Overlord | as above | As above, for an `asks` row, through the existing press | as above |
| `POST /api/digest/correct` | the operator | as today | Gains the `overlord-act` kind (design §10.3) | as today, and `cannot-undo` from `overturnableNow`; for a switch ruling always `cannot-undo`, pointing to the Shadow lanes door |
| `POST /api/coord/lane-arm` | the operator | as today | Gains one optional body field, `overturns: <entrustment id>` (additive; absence permits; the door's one body reader admits it). A write carrying it is an overturn only when its lane is the ruling's row, its choice is the state before the ruling, `overturnableNow` holds and the entrustment names an open switch ruling (section 2.10); it is recorded as a miss in the cell's record. A write without it counts as nothing (PR 12) | as today, and `not-an-overturn` for any other write carrying `overturns`, which writes nothing |
| `POST /api/face` | the operator | as today | Gains `name`, `nameCard` and `poolUsed` (a pool name's id, marked used as the die shows it) | `bad-request` with `name`; `unknown-pool-name` |
| `GET /api/face` | the operator | as today | Gains `pool`: each character's unused pool names with their ids, and whether its pool is empty. Absent from an older server, which the die reads as an empty pool | as today |
| `GET /api/overlord/name-pool/:askId` (the name pool read) | the Overlord | box token, the Overlord gate, the fence | Serve one open ask's content, fenced: the character, its theme line (an L0 constant), the most it may send (10) and every name the character's pool has held, used or not | `not-asked` |
| `POST /api/overlord/name-pool` (the name pool door) | the Overlord | box token, the Overlord gate, the fence | Answer the open batch ask with `{askId, character, names: [{name, title}]}`, at most 10. The server checks each on arrival (section 4.2), stores those that pass and answers `{stored, dropped}`: counts only, never which check failed. With no list ever uploaded the built-in names alone are checked. An unreadable private-name list or a throwing check stores nothing and answers `stored: 0`; that batch still closes its ask and spends the hour, and its reason is recorded on the server | `not-asked` (no open ask, or another), `too-many`, `pool-ceiling` (one batch an hour) |

*Table 6a. Doors.*

**The census.**
- **The five new operator doors** form a hand-kept `ENTRUST_DOORS` in the box-token census, checked against their
  source file in both directions. `ENTRUST_DOORS` joins `SESSION_ONLY_ALL`, so the session-only count reds if a door is
  added or removed without it. CLAUDE.md's box-token bullet names the five.
- **The six Overlord doors** (the item answer and escalate, the question answer and escalate, the name pool read and
  the name pool door) each get a row in `overlordDoors.ts`, a row in `auth/gate.ts`'s EXEMPT table, a census lane and a
  sentence in that bullet.
- **The name pool door's row** in `overlordDoors.ts`: `write: true`, `word: 'overlord-v1'`, `others: 'refuse'`,
  `ladderClass: 'other'`, `verbClass: 'operate'`, `act: null`, `unmeasuredDesignation: 'refuse'`, fenced. With no act
  kind it counts toward no act-ceiling group and can never raise the act-ceiling latch, and with `ladderClass: 'other'`
  it works at every rung but `off`, where it refuses. It is the second legitimate `act: null` row beside the timer
  doors (a batch of names decides nothing), so PR 13 amends main's pin that only the timer rows are null: the comment
  on the `act` cell in `overlordDoors.ts` and the act catalogue test, with a test of this row.
- **The name pool read's row:** a fenced `view`, act `read`, `others` refused, `unmeasuredDesignation` refused, word
  `overlord-v1`, as the Overlord's other reads.
- **Only `off` stops the asks.** No batch is asked while your rung is `off`, where the door refuses too. Pause lowers
  the rung to `chat`, which the pool does not read, and stored names keep serving the die.
- **Two tool rows.** The door process's `DOOR_TOOLS` gains `name_pool_read` (class `view`) and `name_pool` (class
  `operate`, fenced), each with its `ccrc-api overlord` verb.
- **The face door stays the face door.** Its new fields ride `face/routes.ts`, session-gated as today, and add no
  door to any census set.
- **When each lands.** Each pull request that adds a door extends the census in the same pull request (Table 7b).

**One capability word, `overlord-entrust-v1`**, advertised only once the answer doors' entrusted arm is live. An older
console with no such word shows no control. An older server answers the doors 404, which the console reads as "not
supported", never as a refusal of the row.

### 6.2 Store and journal

| Table or column | Holds | One writer |
|---|---|---|
| `item_entrustments` | id, rowKind, rowId, rowRevision or askKey, batchId, mode, state, reason and detail, actId, queuedAt, handedAt, deadlineAt, settledAt, actor; for a switch item, the row's state and, for a live, its confirm key at the tap | `entrustStore.ts#writeEntrustment`, through `ENTRUST_TRANSITIONS` |
| `entrust_batches` | id, programme or null, actor, startedAt, boundAt, endedAt, state (`running`, `done`, `stopped`, `restored`), the left-out list with reasons (written once at start), dismissedAt | the same store. Member counts are derived from `item_entrustments`, never stored |
| `operator_items.operatorClass`, `asks.releaseClass` | the raiser's stated class | **#4002's build owns both**, with one writer each (the raise, the release door). This spec's PR 2 adds the value `none` to what they accept |
| `operator_items.effect`, `asks.releaseEffect` | the raiser's stated effect | this spec: PR 2 for items (writer: the raise), PR 9 for asks (writer: the release door) |
| the act row's `entrustmentId` | the entrustment a `rule-entrusted` act serves | the lane, in the act's own transaction |
| `face_names`, `face_settings.nameCardEndedAt` | the names and the card's end | `CoordStore.setFaceName`, `CoordStore.endNameCard` |
| `face_name_pool` | id, character, name, title, batchId, storedAt, used and usedAt; one row per name that passed the checks | `CoordStore.writeNamePool`: the name pool door stores a batch, and the face door's `poolUsed` sets the used flag, both through it |
| the batch ask's record | the open ask per character (askId, character, askedAt, answeredAt), each batch's stored and dropped counts, and the why of a batch that was not stored | the same writer. One open ask per character at most; the hour's ceiling is counted from it |

*Table 6b. Each table and column has one named owner and one writer.*

- **The authority journal.** `item_entrustments` and `entrust_batches` join `OVERLORD_AUTHORITY_TABLES`. Every write to
  them opens through `txWithAuthorityReceipt`, so the journal record and the row commit together. Boot coherence then
  sees them. An entrustment writes two records, at its start and at its end, and a batch writes two of its own. The
  design calls an authority record rare (§7.6). These records are bounded by your own taps and by the 50-member cap.
- **A cover is open only when both say so.** The cell reads an entrustment as open only if the database row and the
  journal both show it open.
- **While the journal is incoherent**, the two widening doors refuse `authority-rolled-back` or `journal-unreadable`
  (503). The cell answers `unmeasured`, so no ruling lands. The lane writes no end and hands nothing. The items stay on
  Waiting on you, shown "With the Overlord", because an entrusted item never leaves the list. Once the journal is
  coherent, the next sweep ends every row past its deadline.
- **A restore.** On Confirm the restore, every entrustment open in **either** the database or the journal ends
  `returned`, reason `restored`, and every running batch ends `restored`. A row the journal shows ended and the database
  shows open ends too. A restore never revives one.
- **Item history.** `operator_item_events` gains the non-moves `entrust`, `take-back` and `came-back`, and the move
  `overlord-answer` (actor `overlord`). Only the move raises the revision. Beside it, the one-writer transition table
  gains one row: the `act` move admits the actor `overlord` for a switch item under an open entrustment, and for
  nothing else (PR 12).
- **The feed** gets one line per entrustment start, ruling and return, and one per batch start and end.

### 6.3 What the Overlord receives

- **An inbox row of a new kind, `entrust`**, in the `deadline` band. Its packet is the item or ask as you see it: title,
  why, how, options, the coordinator's recommendation and why, the needed-by level, the stated class and effect, the
  item's history, the goals version id, the entrustment id, its revision or askKey, its mode and its deadline.
  Coordinator text is fenced as content (design §3.8). That packet has the gap the name pool ask closes below: main's
  inbox carries ids, never words, and every kind names the door that serves its content. PR 5 carries it: the `entrust`
  row carries the entrustment's id only, and a fenced read door serves the packet.
- **One wake mail**, coalesced by `overlordInboxWake.ts`. The mail lane delivers it when the session is idle.
- **A name pool ask** is an inbox row of its own kind, `name-pool`, in the `background` band (author's call): it is
  unhurried and has no deadline. The server puts one when a character's unused pool falls below the floor of 20, unless
  an ask for it is open, the hour's batch is spent, or your rung is `off`. The row carries the ask's id only, as main's
  inbox carries ids, never words, and its kind names the name pool read as the door that serves its content: the
  character, the theme line (an L0 constant), the most it may send (10) and every name the pool has held, so it writes
  new ones. Nothing typed and nothing from the field reaches it. The Overlord answers through the name pool door with
  the batch. A batch decides nothing and grants nothing. The `background` band is a W3 piece of the Overlord
  programme; PR 13 serves it if W3 has not, as PR 5 serves the `deadline` band.
- **One skill clause** (the `ccrc-overlord` skill, pinned verbatim by its test): "An entrusted item is the operator's
  request for your ruling: pick one of its own options with your best judgement and state how sure you are, or hand it
  back with one reason word from the list; never write your own answer, and never leave it to the deadline." PR 12
  adds one sentence for switch items: "On a switch item your ruling is to do its one named act, or hand it back; never
  another row or state."

### 6.4 Failure contracts

- **D1, every entrustment ends**, derived from `ENTRUST_TRANSITIONS`. Every non-terminal state has a deadline and an
  edge to a terminal state, and the lane ends a row within one sweep of its deadline.
- **D2, a return never hides a row.** An entrusted item stays on Waiting on you in every state.
- **D3, one handed at a time, fleet-wide; one open per row.**
- **D4, the never list holds.** A property test pins that `entrusted` never covers:
  - O1, O2, O4, O6, O7, O8 or `unknown`;
  - `approve-dod`, `accept-limit`, `change-goal`, or any effect that derives to `change-goal`;
  - an irreversible effect, a refuse-cell effect, a `secret` item, an O3 ask or an "Ask me" row.

  It also pins that:
  - only `CLASS_COVERS.O3`, `approve-spec` and `widen-scope` gain `entrusted`;
  - adding a class never turns a refusal into an allow;
  - a batch never covers O3;
  - an answer to a `decide` item that is not one of its options is refused, and so is an answer to a `value` item that
    is not a stated entry's span;
  - a class-none or O5 entrusted act never validates a `goals modify` reference;
  - a switch ruling names exactly its item's row and state, never a reserved row of Table 2j, never a registry marker,
    and its live is always staged.
- **D5, the revision binds.**
- **D6, a restore never revives.** A test holds a row the database shows open and the journal shows ended, and Confirm
  ends it `restored`.
- **D7, it fails closed.** A binding cause at or below `advise`, known or not, refuses, and so does a standing read-by
  condition whose reader is on `ENTRUST_REFUSING_READERS`. The only exemption is `ENTRUST_EXEMPT_CAUSES`.
- **An unread fact is its own word.** A class, a readiness word, a rung, a cause or the isolation word that cannot be
  read answers `unmeasured`, never a ruling.

## 7. Risks, and the build

This section names the risks and the order of the build, with the guards first.

### 7.1 Risks

| Risk | What guards it |
|---|---|
| You hand over everything and stop overseeing | Rulings count toward supervision debt and the weekly spot-checks (§9.6). Supervision debt refuses rulings by name, once the Overlord programme's wave W3 adds its row and reader; it has none today. A batch's rulings are `glanced` at most |
| A wrong class stated by a coordinator | The class only grows: the Overlord may add a member, and any it cannot cover sends the item back. O3 is staged. A coordinator's misstatement is the coordinator's, recorded at the raise |
| A ruling is wrong and work moves on it at once | Compensable, overturnable and scored. Three overturns latch the rung, and the fail-closed cell then refuses, once W3 adds the overturn latch's row; it does not exist today, so PR 10 waits on it |
| A forged caller rules in the Overlord's name | The isolation gate, the fence and the revision. An option pick only, so no text of its own. O3 is staged, and before the split install everything is staged but a switch set back to shadow, its shipped default |
| A switch ruling widens the Overlord's own reach or turns off its checks | Table 2j: the rows that run it, check it or call outside with your sign-in are reserved, typed over every lane so a new one must be placed. Live is always staged, and the decider's gate, sign-in and baseline refusals stand |
| A ruling reaches a goal change | C81's derivation in the cell and at the commit, and the `goals modify` arm's conditions |
| The Overlord goes down mid-batch | Table 3c: members come back at once, with the reason |
| A ruling on an ask presses the wrong key | The existing question door's press, which coordinators already use, and its checks |
| The name carries an instruction into the Overlord's card | A 40-character field, saved by you, carried on the card as data inside the content fence and never as an instruction (PR 1 states the encoding) |
| A rolled name is someone else's | The lists passed the checks of section 4.3. A name the Overlord writes is not searched on the web, and the die's sentence says so; the field is editable, and a web check is Later (#4130) |
| A written name carries a private name | The server's private-name check, the built-in names and, once you have uploaded one, your list, runs on every written name before it enters the pool, after NFKC and the Latin-letters rule, which closes the lookalike-letter route. It reads the joined name and again with its spaces, apostrophes and commas made hyphens and removed, which closes the separators. An unreadable list or a throwing check stores no name. A mutation row reds the suite if the check is dropped |

*Table 7a. Risks.*

### 7.2 The build, in pull requests

Each pull request gets one review. Guards come before any control the operator can tap. The answer and escalate doors,
the `deadline` band, the actor `overlord` and its move, and the readiness-retention decider are wave W3 pieces of the
Overlord programme, built here with only the entrusted arm. W3 adds the held arm to the same doors. PR 2 builds on
#4002's class columns, which land first.

Three dependences outside this build:
- **The rung words.** A tap rules nothing until your rung can reach `advise`, which needs the Overlord programme's W2
  route word, `overlord-route-v1` (and `full` its answer word, `overlord-answer-v1`). PR 8's control ships showing
  "The Overlord may not rule until you raise its rung" until then.
- **The overturn latch.** PR 10 waits on W3's overturn latch row, which its warning promises.
- **The switch item.** PR 12 waits on wave 311's switch item and its decider that takes an actor (run 4796).

```mermaid
flowchart LR
  N["PR 1<br/>Naming"] --> NR["PR 13<br/>Name pool"]
  C["PR 2<br/>Stated none and effect"] --> V["PR 3<br/>Vocabulary and the cell"]
  V --> S["PR 4<br/>Store, journal, operator doors, lane"]
  S --> O["PR 5<br/>Overlord doors, inbox, mail"]
  O --> G["PR 6<br/>Staging and veto"]
  G --> T["PR 7<br/>Overturn pieces"]
  T --> U["PR 8<br/>Console: one tap"]
  U --> A["PR 9<br/>Session questions"]
  A --> B["PR 10<br/>Rule them all!"]
  U --> W["PR 11<br/>Ask for another way"]
  U --> X["PR 12<br/>Switch items"]
  R["W2: the rung words<br/>overlord-route-v1, overlord-answer-v1"] -.-> U
  L["W3: the overturn latch row"] -.-> B
  K["Wave 311: the switch item act"] -.-> X
```
*Figure 2. The order. PR 1 stands apart from the line, and PR 13 follows it. PR 2 to PR 10 are one line. PR 11 waits
on Q5. PR 12 follows PR 8. Dotted edges are the Overlord programme's pieces this build waits on: the first ruling needs
W2's rung word, PR 10 needs W3's overturn latch, and PR 12 needs wave 311's switch item.*

| PR | What | Its guards |
|---|---|---|
| 1. Naming | `face_names`, the card's end, the widened face door, `parseCharacterName` (NFKC, then the approved rule: letters of any script, digits, spaces, apostrophes, hyphens, commas and full stops), the lists and `rollName`, the Start form field, the Throne Room card, Settings, the speaker labels, the name on the Overlord's card, carried JSON-encoded inside the content fence and read only after you saved it, with the code points of "apostrophe" and "space" named (review 4812's C14) | the parser's edges, `rollName` never repeating, the card never returning, a name holding an apostrophe never closing its quoting |
| 2. Stated none and effect | on #4002's class column: the value `none` (if Q1 is yes), `operator_items.effect` read by the raise door, the `pick-option` effect row. Clause 24 already asks for the effect; the server now reads it. The coordinator skill's text gains the O7 line of section 2.2, pinned verbatim by the coordinator skill's test | a raise with no class reads `unknown`; a stated `none` without `pick-option` is refused; one writer each |
| 3. Vocabulary and the cell | `shared/entrust.ts` (states, transitions, return reasons, `ENTRUST_EXEMPT_CAUSES`, the entrustable predicate), the catalogue edits of Table 2d, the cell in `overlordMayAct` and its isolation step on the `entrusted` path | red-first: an off-model generation at an operator rung of `full`, and at `autonomous` once W3 adds that rung; an unknown-cause latch; the audit latch's ten-point drop; each cause of Table 2e; a read-by condition refused only when its reader is on `ENTRUST_REFUSING_READERS`, with a synthetic cause table (D7); the isolation word, `server-not-isolated` or `unmeasured`, never `entrust-refused:shared-user`, and Q4's staging on both installs; every ruling it would stage refused `staging-absent`; `rule-entrusted`'s row (`answer: true`, the effect's least strength, ceiling `answer`) and the four decider edits, with the evidence floor and the skipped `askOrAct` holding together; C81's derivation; D1 from the transition table; the D4 and D7 property tests |
| 4. Store, journal, operator doors, lane | the two tables in the authority journal, `POST /api/entrustments` and withdraw, the lane row, `entrustRetention` | D2, D3, D5, D6; each row of Table 3c; the journal refusals; `ENTRUST_DOORS` in the census and in `SESSION_ONLY_ALL`; the lane holds a member while the act's group or its carried effect's group is at its programme or all-programme ceiling, with an `answer` case and a `fact` case, and one held back returns `ceiling-reached`, so no batch raises the act-ceiling latch; a read-by condition on the cell's list stops the lane handing |
| 5. Overlord doors, inbox, mail | the item answer and escalate doors, the `entrust` inbox kind carrying the entrustment's id only, with a fenced read door that serves its packet (section 6.3), and the `deadline` band, the ruling mail, `overlord-answer` with `tickedAt`, the actor, the `newestTickMail` and continuity arms, the act row's `entrustmentId`, the skill clause, `overlord-entrust-v1` | the census, the EXEMPT rows, the skill pin, an acked ruling never stale, an answer that is not an option refused |
| 6. Staging and veto | the `staged` state, before the split install for every ruling and after it for O3; the observed veto clock, Veto, Answer now, the commit re-check with C81; `goals modify`'s entrusted arm | a staged act voided by each cause the design lists; the arm's six conditions; class-none and O5 acts never a reference; the veto door in `ENTRUST_DOORS` |
| 7. Overturn pieces | the `overlord-act` correction kind and `overturnableNow` for answers. A switch ruling's overturn is PR 12's, through the Shadow lanes door, and the correction door answers it `cannot-undo`. If the Overlord programme's wave W2 lands them first, this PR is dropped | an overturn mails the coordinator once |
| 8. Console: one tap | the row control, the item page control, every state of Table 5a, "Ruled for you". Its control shows "The Overlord may not rule until you raise its rung" until W2's `overlord-route-v1` and `overlord-answer-v1` ship | the states in both skins at each width |
| 9. Session questions | the question answer and escalate doors, the control on `asks` rows after the split install, `asks.releaseEffect` and the release body's effect. The ask's class stays #4002's column, with #4002's writer | never an O3 ask; never before the split install; bound to the `askKey`; released without class and effect comes back `no-stated-class`; the two doors in the census and EXEMPT |
| 10. Rule them all! | `entrust_batches`, its two doors, the header button, the sheet, progress, Stop, the summary card, the push. Waits on W3's overturn latch row | never O3 or `unknown`; the left-out list; the bound; Stop leaves staged members their Veto; the two doors in `ENTRUST_DOORS` |
| 11. Ask for another way | the `another-way` mode through the relay door, `no-other-way`, as Q5 chose | never a suggestion to loosen a rule |
| 12. Switch items | after wave 311: the `set-lane` effect and its `lane` ceiling group, `ENTRUST_LANE_PLACES` (Table 2j), the entrusted actor on the act decider for exactly the item's row and state, with its sign-in input, the state and, for a live, the confirm key at the tap, the cell's comparison at the commit, the `act` move's `overlord` row in the transition table, "do it" on the answer door, `not-the-named-switch`, `switch-refused:<verdict>`, the switch control, and its batch membership with the warning's switch words once PR 10 is in, the skill sentence, `overturnableNow` for `set-lane`, the Shadow lanes door's optional `overturns` field in its one body reader (and in `LaneArmRequest` and the console's `setLaneArm`), the four-part overturn check in one synchronous step, `not-an-overturn`, and the console's Overturn sending it | a reserved row refused at the tap and in the cell; another row or state refused; live always staged and shadow never; each decider refusal returned with its reason; sign-in switched off inside the window refuses the staged live `switch-refused:sign-in-unarmed`; a shadow whose row state changed since the tap, and a live whose confirm key changed, each come back `row-moved`, and a shadow whose row went to another state and back commits; the `act` move refuses `overlord` on any other item and on a switch item without an open entrustment; the correction door answers a switch ruling `cannot-undo`; `overturnableNow` true while the row holds the ruling's state and false once anyone changed it; a write carrying `overturns` counted as a miss only when its lane is the ruling's row, its choice the state before the ruling, `overturnableNow` holds and no overturn is recorded yet; one carrying it to another lane, to the state the row already holds, a second time, or after `overturnableNow` turned false refused `not-an-overturn` with nothing written; every `decideLaneArmPost` refusal still standing with the field; a plain card write counted as nothing, and a write without the field still today's write; every lane placed once |
| 13. Name pool | after PR 1: `face_name_pool` and the batch ask's record with their one writer, and their coord.db migration step; the name pool door (`POST /api/overlord/name-pool`) and the name pool read (`GET /api/overlord/name-pool/:askId`), each with its row in `overlordDoors.ts`, its EXEMPT row and its census lane (six Overlord doors); the pool door's `act: null` row and the amended only-timers-are-null pin (the `act` cell's comment and the act catalogue test); the `name_pool_read` and `name_pool` rows in `DOOR_TOOLS` and their `ccrc-api` verbs; the `name-pool` inbox kind carrying the ask's id only, its theme line an L0 constant, and the `background` band if W3 has not served it; the floor of 20, the batch of 10 and one batch an hour; the server's checks on arrival with the Latin-letters rule and the second reading; the face door's `pool` and `poolUsed`; `rollName`, pool first; the die's three sentences; the door's words added to `shared/refusal.ts`. Carried from review 4812: a duplicate check on arrival, a name the pool has held, used or not, or on the character's list dropped and counted (C10); an open ask ending unanswered after a bound, and the hour's scope stated, per character or in all (C11); a body naming another character than its ask's refused `not-asked`, and the batch stored and its ask closed in one transaction (C12); the private-name list's generation stored with each name, and only names checked under the current one served (C13); the full list of what a box-token Overlord door touches on main: a routes file of its own read as a census lane source, the `ccrc-api` route row, the client's identity arm, a case in the `overlord-v1` word gate and a row in the starting document's door table (C15) | a name failing the shape, the Latin-letters rule, the private-name check or the join is dropped, counted and never stored; "Zz Alpha" and "Zz'Alpha" each a hit where "Zz-Alpha" is; with no list ever uploaded the built-in names alone checked and the batch stored; an unreadable list and a throwing check each store no name, close the ask, spend the hour and record the reason; an answer with no open ask refused `not-asked`, an eleventh name `too-many`, a second batch in the hour `pool-ceiling`; no ask at rung `off`, at the floor or with one open, and asks at `chat` after Pause; the door refused at rung `off` and by any other session; the inbox row carrying the ask's id only, and the read serving its content; a repeat dropped; a pool name shown is marked used and never shown again; a roll takes a pool name while the pool has one and a list name only when it is empty; an empty pool rolls from the list with its sentence; a typed name of another script still accepted by the face door; a mutation row: the private-name check dropped turns the suite red |

*Table 7b. Thirteen pull requests. No shadow stage (author's call): every act is your own tap, and Pause, the latches,
Take back and Veto stop it. If PR 7's pieces cannot be built, the warning drops its overturn sentence until they are.
PR 10 ships only once W3's overturn latch row exists.*

## 8. Testing and proof

This section lists how the build shows each claim holds. Every guard ships with a test that goes red when the guard is
removed, measured with the mutation tool.

- **The cell.** It fails closed (D7): red-first tests for an off-model generation at an operator rung of `full`, an
  unknown-cause latch and the audit latch's ten-point drop, and one per cause of Table 2e. The D4 property test. `unknown`
  is refused for a tap and a batch alike. Every ruling it would stage is refused until staging lands. C81 refuses a
  derived `change-goal`. A tap below `advise` comes back `rung-not-raised`, and so does one after Pause or a manual
  step-down.
- **The states.** Every edge of Figure 1 is taken, every terminal state is final, and D1 is derived from the table.
- **Deadlines and the lane.** A fake clock: each row of Table 2g ends at its deadline within one sweep, including
  `queued-too-long` with a `ready` Overlord. One handed at a time, single taps first.
- **Readiness.** Each row of Table 3c, before and during a batch.
- **Staging.** Before the split install every ruling is staged. After it O3 is staged. Each commits after observed
  time, and is voided by a latch, a revocation, a lower rung, a raised term or a new generation. A row move ends a
  staged entrustment.
- **The journal.** Both widening doors refuse while the journal is incoherent. A restore ends every entrustment open in
  either store, and every running batch, `restored` (D6).
- **The mail.** The subject stays readable by `items confirm` and `items return`, the continuity reader reads the
  ruling as the Overlord's, and an acked ruling never reads stale.
- **`goals modify`.** Each of the arm's six conditions refuses on its own, and a class-none or O5 act never validates.
- **Switch items.** Each row of Table 2j is placed once and a reserved row is refused at the tap and in the cell; the
  decider accepts the entrusted actor for the item's row and state only; live is staged on both installs and shadow on
  neither; each of the decider's refusals comes back with its reason, and sign-in switched off inside the window
  refuses a staged live; the cell compares the row's state for a shadow and its confirm key for a live, a changed state
  or key comes back `row-moved`, and a shadow whose row went to another state and back commits; the `act` move refuses
  `overlord` on any other item and without an open entrustment; an overturn goes through the Shadow lanes door with
  `overturns`, the correction door answers `cannot-undo`, a write carrying `overturns` counts as a miss only on the
  ruling's row, back to its state before the ruling, while `overturnableNow` holds and once, any other write carrying
  it is refused `not-an-overturn`, the door's own refusals stand with it, and a plain card write counts as nothing.
- **The console.** Each state of Table 5a in both skins, light and dark, at 375, 768 and 1280 px. The browser suite
  runs in the merge queue.
- **The names.** The parser's edges, a typed name of any script accepted, the join rule, `rollName` never repeating,
  and the lists' sizes.
- **The name pool.** Every written name passes the shape, the Latin-letters rule with a lookalike letter refused, the
  private-name check in both readings ("Zz Alpha" and "Zz'Alpha" hits) and the join before it is stored; a failing name
  or a repeat is dropped and counted; with no list ever uploaded the built-in names alone are checked; an unreadable
  list or a throwing check stores no name and still closes the ask and spends the hour; the floor, the batch size and
  the hour's ceiling; no ask at rung `off`, and asks after Pause; the inbox row carries the ask's id only; a shown name
  is used once; pool first, and an empty pool rolls from the list. Its mutation row: with the private-name check
  removed, a planted private name enters the pool and the suite goes red.

## 9. Promise delta

This spec ships no behaviour, so it changes no Promise. The build pull requests carry any change.

```promise-delta
none - a design spec that ships no behaviour; the build pull requests of section 7.2 carry any Promise change
```

## Words used here

- **Entrustment:** the code word for your tap that lets the Overlord rule on one item, as it stands when you tapped.
  The console says "Let the Overlord rule".
- **Stated class:** the class and effect the coordinator wrote on an item when it raised it. Only a stated class can be
  covered. `none` is a stated class; an absent one is `unknown`.
- **Option pick:** the only answer a ruling can be: one of the item's own options, or a stated entry for a fact. A
  switch item's ruling is its one act instead.
- **Switch item:** an item that asks you to set one Shadow lanes row live or back to shadow, done by the item's Act.
- **Name pool:** the names the Overlord writes ahead of time and the server checks on arrival; the die takes a pool
  name while the pool has one, and rolls from the list while it is empty.
- **Cover:** what makes a class member something the Overlord may act on: a grant, a command, an operator request, a
  stated entry, the autonomy rung, or now an entrustment.
- **Never list:** O1, O2, O4, O6, `unknown` and irreversible effects. No tap, grant or rung covers them.
- **Staged:** a ruling held for ten minutes of your watched time, with Veto and Answer now, before it takes effect.
- **Split install:** the server running as a measured separate user or on a separate host from the sessions.
- **Hand back:** the Overlord's return of an entrusted item, with one reason word.
- **Ruled for you:** the group of rulings the Overlord made on your entrustment.
- **Batch:** one "Rule them all!", made of one entrustment per item it took.

## Where things stand

### Agreed

- The three asks, in your words of 2026-12-02 (section 1.1).
- Your approval of 2026-12-03 on item 879, *"as written, with all ten recommendations"*, and its steer that the die
  rolls names the Overlord writes, from a pool it keeps topped up, with the checked lists while the pool is empty
  (section 4.2, call 3098).
- Out of scope: building any of it, changing the could-handle mark's meaning, and the rebrand's command names.
- The programme coordinator's rulings on review 4686 (2026-12-02).
  - Only a stated class is covered, never `unknown`.
  - A ruling has its own cell.
  - O3 is staged, and an O3 ask is never covered.
  - A batch never covers O3 or `unknown`.
  - Session questions stay in scope through the existing question door.
  - The step-up applies to one tap beyond class none and to every batch.
  - The code word is "entrust".
  - The build order is guards first.
- The programme coordinator's rulings on review 4692 (2026-12-02).
  - A ruling is an option pick only, for every class.
  - The `goals modify` arm is stated in full, and C81's derivation runs in the cell and at the commit.
  - The cell fails closed over the ladder's cause table.
  - Before the split install every ruling is staged.
  - Asks need a stated class and effect.
  - The columns' owner is #4002's build.
- The programme coordinator's rulings on review 4693 (2026-12-02), text only.
  - The spec names the rung-word dependence, and a tap below `advise` comes back `rung-not-raised`.
  - Q1 quotes what it amends, and a preference whose wrong pick would be costly and that the coordinator cannot infer
    (#4002's O7, with its `notInferable`) is O7, never `none`.
  - The warning covers facts, and PR 10 waits on W3's overturn latch row.
  - "the Lucent" and "Sablethorn" are replaced, each replacement searched.
- Your steer of 2026-12-03 on item 842, *"Sorry, the Overlord should be able to do this for me"*, and the programme
  coordinator's rulings on it (call 3087).
  - A switch item is entrustable: the Overlord's ruling is its one act, through the act decider with the entrusted
    actor, journalled with the entrustment's id, shown as the Overlord's, and Overturn sets the row back.
  - Setting a row live always waits ten minutes; setting it back to shadow does not.
  - The decider's gate, sign-in and baseline refusals stay its own, each returned with its reason.
  - The coordinator states the class; a switch item never covers a row the SAFETY rules or you reserved.
- The programme coordinator's rulings on review 4800 (2026-12-03, call 3094).
  - `set-lane` stays `reversible`: Overturn sets the row back for what starts after it.
  - The `act` move admits the actor `overlord` for a switch item under an open entrustment, and for nothing else.
  - A switch ruling is overturned through the Shadow lanes door, never the correction door.
- The programme coordinator's rulings on review 4806 (2026-12-03, call 3106).
  - The die never waits on the Overlord: it rolls at once from a pool the Overlord keeps topped up, together with the
    lists, and from the lists while the pool is empty. One batch ask below a floor, one door, one batch an hour.
  - The name pool door's row: `others` and `unmeasuredDesignation` refused, a fenced write, `overlord-v1`, act `null`.
  - The private-name check fails closed: an unreadable list or a throwing check stores no batch.
  - A name or title holds Latin letters, spaces, hyphens and apostrophes only, after NFKC.
  - An overturn of a switch ruling is a Shadow lanes write that carries `overturns: <entrustment id>`; no other write
    counts.
  - A shadow compares the row's state only.
- The programme coordinator's rulings on review 4812 (2026-12-03, call 3113), which sharpen four of those above.
  - Pool first: each roll takes an unused pool name while the pool has one, and a list name only when it is empty.
  - With no list ever uploaded only the built-in private names are checked. An unreadable list or a throwing check
    stores no name; that batch still closes its ask and spends the hour, and its reason is recorded.
  - Only `off` stops the asks, and the door refuses there. Pause lowers the rung to `chat`, which the pool does not
    read.
  - `act: null` stays: the pool door is the second legitimate null row beside the timers, and PR 13 amends main's pin.
  - The inbox row carries the ask's id only, and a fenced read door serves its content: six Overlord doors.
  - An overturn is a write to the ruling's row, back to its state before the ruling, while `overturnableNow` holds, on
    an open switch ruling; any other write carrying `overturns` is refused `not-an-overturn`.
  - A written name is checked as the joined name and again with its separators made hyphens and removed.
  - The Latin-letters rule binds names the Overlord writes, at the pool door; a name you type keeps the approved rule.

### Waiting on you

You answered all ten on 2026-12-03, on item 879: *"as written, with all ten recommendations"*. Each question below keeps
its recommendation as the record, and Q9 and Q10 carry your steer on the names.

- **Q1. May a coordinator state class `none`?** Recommended: **yes**.
  - **What a yes amends.** Two passages of #4002. Its §4.3: *"`asks release` gains a `class` field, O1 to O8, stored on
    the ask (`asks.releaseClass`, one writer: the release door)"*, read with *"`parseRaise` reads `operatorClass` on
    `decide`, `do` and `value` items"*. Its §4.5 refusals: *"`class-required`"* and *"`bad-class`, for an unknown class
    or `unknown`"*. A yes adds `none` to the classes both doors accept.
  - **What it allows.** A coordinator may state `none`, with the effect `pick-option`, on an item it chose to raise for
    your preference that touches no operator-only class. The N cases stay never raised, an absent class stays
    `unknown`, and `bad-class` still refuses `unknown`.
  - **Where it stops.** A preference whose wrong pick would be costly and that the coordinator cannot infer (#4002's
    O7, with its `notInferable`) is O7, never `none`. PR 2 pins that line in the coordinator skill's text, with its
    test.
  - **Yes against no.** A yes is what makes "Rule them all!" rule on routine items at all, and what lets a switch item
    be handed over (section 2.10). A no leaves the tap with facts and staged spec or scope approvals, and the batch with
    facts only.
  - **Yes against treating absent as none.** That would lower the class of every omission, the design's own reason for
    the floor.
- **Q2. Goal and definition-of-done changes on one tap.** Recommended: **no**.
  - **What a yes would amend.** Approved text and cells: `change-goal` and `accept-limit` are refused at every rung
    (design Table 7.1a; `accept-limit` is `refused` in `shared/overlord.ts`), and `approve-dod`'s covers are `grant` and
    `command` only.
  - **The critical list.** All three sit on C81: *"a change to a programme's goal or its definition of done (O3):
    `approve-dod`; `accept-limit` ...; and a new effect, `change-goal`"*.
  - **No against yes.** These are the "higher-level stuff" you said stays with you (R21), and a staged window is a thin
    guard for a change of direction.
  - **No against "yes, as a command".** A command needs the Overlord's proposed text rendered first, which is a
    different control from this tap.
- **Q3. O7 and O8 on one tap.** Recommended: **no**.
  - **What a yes would reverse.** #4002's approved sentence: *"Neither changes what the Overlord may do. Each takes an
    empty entry in `CLASS_COVERS` (`shared/overlord.ts`), which means no cover ever satisfies it, so neither can be
    acted on by anyone but you."*
  - **No against yes.** You approved that sentence today, and a costly preference or a reserved choice is exactly what a
    tap made in passing could get wrong.
- **Q4. Before the split install.** Recommended: **yes, class none and stated facts only, every ruling staged** but a
  switch set back to shadow, its shipped default.
  - **What a yes amends.** Your ruling of 2026-11-10, *"There is no opt-in ... a switch that turns authority on where it
    can be forged would ask the operator to accept a risk the design can remove"*, for this one lane (Table 2c).
  - **The exposure.** A forger with an entrustment open could stage a pick among that item's own options or a stated
    entry, stage a switch item's live, or set a named row back to shadow at once, which only returns the row to its
    shipped default. You can veto
    a staged one in the window, or overturn any of them after.
  - **Yes against no.** With a no, nothing you asked for would run on any install you have, even once your rung can be
    raised. Either way nothing is ruled until then: the rung door stops at `chat` until the Overlord programme's W2 route
    word ships (section 7.2).
  - **Yes against a wider yes.** A wider yes would let a forger stage a spec approval.
- **Q5. Tasks.** Recommended: **"Ask for another way"** (Table 2i).
- **Q6. What "Rule them all!" covers.** Recommended: **the programme rail's choice** (Table 3a).
- **Q7. The warning's words** (section 3.3). Recommended: **approve them as written**.
  - Every sentence is true of the build once PR 10's wait on the overturn latch is met, and the sheet is shorter than fix
    round 1's.
  - The other choice is to change them, which means more words in a sheet you read in a hurry.
- **Q8. Where naming lives** (Table 4a). Recommended: **the Start form, a one-time Throne Room card and Settings**.
- **Q9. A list per character.** Recommended: **yes**. A dark lord's name on the Orb reads wrong, and one shared list
  would fit neither character.
  - **Your answer (2026-12-03, item 879):** yes, with all ten, and the steer below: the die rolls names the Overlord
    writes in each character's own voice, and rolls from that character's list only while its pool is empty.
- **Q10. The names** (section 4.3). Recommended: **approve the lists as checked**.
  - **Your answer (2026-12-03, item 879):** approved, with the steer *"One thing, I don't understand why we have to
    limit to 30 names, and not an infinite possibility that is LLM-generated?!"* So the die now takes a name from a
    pool the Overlord writes while the pool has one, and rolls from the lists below only while it is empty (section
    4.2). The server checks each written name for length, letters and your private names, but not against the web, so
    a written name could belong to someone else. The pool is how "an infinite possibility that is LLM-generated" is met
    without the die ever waiting: the Overlord tops it up ahead of time, a batch at a time. So the pool never ends, but
    it grows by at most 10 names a character an hour: 20 to 29 wait unused at any time, each name the die shows is
    spent, and once they are spent the die rolls from the lists until the next batch.
  - **How they were checked.** Each candidate name and all 30 candidate titles were searched on the web on 2026-12-02,
    quoted and alone. Titles were also searched with words such as "title", "epithet" and "character". The rule of
    section 4.3 dropped any match or caution. The last review then dropped "the Lucent" (a company's name) and
    "Sablethorn" (one letter off a fictional planet). Their replacements, "the Softly Shining" and "Morgrevane", were
    each searched quoted and alone, with no match and nothing within one letter; "Gravenmoor", one letter off a
    published village, was dropped on the way. So 17 names and 20 titles remain, of 31 titles searched in all: the 30 first
    candidates and the one replacement.
  - **History: approve against a syllable generator.** Before your steer this line said a generator would roll names
    nobody has checked. Your steer chose names the Overlord writes instead, checked by the server for shape, letters,
    private names and the join, and not against the web.

The author's calls, which you may overrule:
- the cell skips `askOrAct` but keeps the evidence floor (2.3);
- the deadlines of Table 2g, fixed and never moved;
- one handed at a time, single taps first (2.5);
- 50 members and three hours a batch (3.2);
- controls keep "the Overlord" while speakers use the name (4.4);
- no shadow stage (7.2);
- a switch item states class `none` with the new effect `set-lane`, so it rests on Q1 (2.10);
- the reserved rows of Table 2j, and the `lane` ceiling of 2 a programme an hour and 6 in all (2.10, Table 2d);
- a switch set back to shadow acts at once before the split install too, the one exception to Q4's staging (2.10);
- the name pool's numbers, which came after your approval: a floor of 20 unused names a character, a batch of up to
  10, and one batch an hour (4.2);
- the name pool ask in the `background` band, unhurried and with no deadline (6.3);
- ruled by the programme coordinator after your approval, and yours to overrule: pool first, the die showing a list
  name only while the pool is empty (4.2); and the Latin-letters rule for names the Overlord writes, while a name you
  type keeps the rule you approved (4.4).

### Later

- Handing over other action items (end a run, end a programme, release a review), once their act kinds are live. A
  switch item is the first (section 2.10).
- A Setting that sends back rulings below a confidence line.
- The operator model learning from entrustments as a source of its own (the Overlord programme's wave W4).
- `decisionRank` ordering the batch, once it exists (the Overlord programme's wave W3).
- A name list for any third character, as more rows.
- Once the research lane (#4130) is live, a name the Overlord writes may be checked for collisions on the web before it
  enters the pool. Not built here.
- For the build plan: a member held back by the ceiling at its batch's three-hour bound returns `ceiling-reached`, not
  `timed-out`, stated in Table 2g with a fake-clock test row (PR 4).
- For the build plan: after the split install, show "A ruling still waiting its ten minutes keeps its Veto" only with
  the before-the-split bullet, or keep it for a batch the install lands during (PR 10).
- For the build plan: `ENTRUST_REFUSING_READERS` and the missed drill: the D7 case says any standing latch is refused,
  or the drill row is relabelled (PR 3).
- For the build plan: the Overlord answer door names its refusal for a `value` answer that is not a stated entry's
  span, pinned in D4 (PR 5).
- For the build plan: Table 2e gains a row for `launch-profile-unengaged`, refused by the gate's own step for every
  door (PR 3).

---

*Written by Claude for the operator. Diagrams are Mermaid text, unchecked on the rendered page.*
