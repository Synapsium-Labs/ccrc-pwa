# Delegated rulings: "Let the Overlord rule", "Rule them all!" and naming your character

**Spec** · 2026-12-02 · Status: Draft, fix round 1 · Owner: the operator · Linear: none · Related: [the Overlord design](2026-11-09-overlord-design.md), the collaboration design (#4002, not yet on main), [the rebrand](2026-11-29-overlord-rebrand-design.md)

## In short

You asked for three things on 2026-12-02. The first is a way to hand any one item that needs a ruling to the Overlord.
The second is a "Rule them all!" button on Waiting on you, which asks it to rule on everything outstanding, behind a
warning. The third is a name for your character, chosen in setup, with a die that rolls a themed name.

**Handing over one item.** Your tap lets the Overlord rule on that one item, as it stands when you tap, and on nothing
else. In code this is an **entrustment**, a word nothing else in the tree uses. It covers only a class the coordinator
**stated** when it raised the item, never a class the Overlord reads for itself. It never covers spending, secrets,
credentials and accounts, anything irreversible or outward-facing, overriding a person, or an item with no stated class.

**What guards each ruling.** Every ruling passes one explicit check of its own in the decider. That check refuses, by
name, whenever a safety latch has stepped the Overlord down. A ruling that approves a spec or widens scope waits ten
minutes of your watched time, with Veto and Answer now. An item the Overlord will not or cannot rule on comes back to you
with its reason, never silently. Every ruling is marked as its own and can be overturned.

**"Rule them all!"** is the same hand-over, one item at a time, over what the programme rail shows. It covers routine
items and facts you have told it, and never goals, specs or an item with no stated class.

**What runs today.** These rulings rest on the server being isolated from the sessions, and on today's installs the
server cannot show that. A one-box install reads `shared-user`, and a two-box install reads `unmeasured`. So nothing is
ruled until the split install, unless you allow routine items and stated facts before it (Q3, recommended yes).

**What else you need to know.**
- Items carry no class yet. Until the build's first server piece gives them one, almost every item comes back with the
  reason "no stated class".
- Naming goes in the Overlord's Start form on the Throne Room, on a one-time card there, and in Settings.

**What to check:** the nine questions in "Waiting on you", each with a recommendation and why it beats the alternatives.

**Dependence.** This design adds no new dependence on the coding harness. One existing dependence is reused. A ruling on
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

"Up here" is the top of Waiting on you: its header (the title and the readiness line) and the summary pills just below
it.

### 1.2 What exists today

Each line below was read from the tree at `main` 5727307774 on 2026-12-02 (sourced).

| What | Where | What it means here |
|---|---|---|
| Waiting on you's header | `pwa/src/ledgers/WaitingScreen.tsx#WaitingHead`: the title and the readiness line, in `.wl-head` (a flex row with no wrap) | The button joins this row |
| The summary pills | `pwa/src/ledgers/ledgerWords.ts#summaryWords`: up to seven ("blocking now", questions, usage limits, review caps, "needed soon", "being checked", "came back"), a list below the header | Counts, not filters. They count what the programme rail shows |
| The real filter | the programme rail (`.wl-rail`, "All programmes" and one button per programme), held in the URL query | "What the list shows" means the rail's choice |
| The list's order | `ledgerWords.ts`: programme groups, blocking programmes first, then by name. Inside one: blocking items, limits, questions, review caps, then the rest | The batch follows this order |
| Row controls | `ItemActs.tsx`: `.wl-acts` only on rows with an action or a cap. The answer marks are their own group, `.wl-marks` | The new control is a group of its own beside `.wl-marks` |
| Item kinds | `shared/ledgers.ts`: `decide`, `do`, `value`, `secret`; items with an `action` | Section 2.4 says which can be handed over |
| An item's revision | `operator_items.revision`, raised by each item move. `raise`, `block` and `unblock` are non-moves (`shared/ledgers.ts#isItemNonMove`) | An entrustment binds the revision. Its own events are non-moves (section 2.6) |
| The item's actors | `ItemActor = 'operator' \| 'coordinator' \| 'ccrc'` | An Overlord ruling needs the actor `overlord` (design C19, E2) |
| The operator's answer | `POST /api/items/:id/tick`, mail by `server/src/coord/ledgersMail.ts#tickMail`, `fromId: 'operator'`. The continuity reader selects `fromId = 'operator'` | A ruling needs its own mail and a reader arm |
| Classes on items | none stored. Clause 24 tells coordinators to raise with `operatorClass`, and the item door does not read it. #4002 adds `operator_items.operatorClass` | Every item's class reads `unknown` today |
| Effects on items | none stored. A carrier with no effect is refused at the decider's first step (`overlordMayAct.ts`) | The build gives items an effect beside the class |
| A released ask's class | none: the release body is `{kind, fromId, fromUuid}`. #4002 adds `asks.releaseClass` | Every ask's class reads `unknown` today |
| The could-handle marks | `shared/answerMarks.ts`, labels in `answerMarkWords.ts` | A label that grants nothing. This spec does not change it |
| The authority decider | `server/src/coord/overlordMayAct.ts`, covers `grant`, `command`, `operator-request`, `stated-entry` (`shared/overlord.ts#CLASS_COVERS`) | A new cover and a new act kind with its own cell |
| Answer rungs | `answer-item` and `answer-ask` refuse at `chat` and `advise` and need arming at `full` (`FULL_ARMED`). The gate runs the rung step before the decider | A ruling must not ride those kinds (section 2.3) |
| The answer doors | Designed as E2, wave W3, not built. `overlordDoors.ts` has no answer or escalate row | This wave builds four of them (section 7.2) |
| The Overlord's inbox | `shared/overlordInbox.ts`: kinds `probe-round` and `operator-message`; bands served `probe` and `operator` only | The `deadline` band is served for the first time |
| Isolation | `shared/isolation.ts`: `shared-user`, `separate-user`, `separate-host`, and `unmeasured`, which every reader that acts treats as `shared-user` | Section 2.3 |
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
one revision. It is not a command: a command is your tap on the one act the server rendered (§3.8). An entrustment comes
before any option is chosen. So it gets its own cell in the decider, its own guards, and the staging the design gives
any O3 answer you did not pick yourself.

## 2. Handing over one item: "Let the Overlord rule"

This section says what the tap is, what it covers, the decider cell that admits a ruling, which rows get the control,
the states, what the Overlord rules from, when it hands back, tasks, and undoing a ruling.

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
| **"Let the Overlord rule" (new)** | **Rule this one, now** | **Yes, a stated class it covers, on this row at this revision** | **The Overlord, or it comes back** | **Until it ends (section 2.5)** |
| A grant (designed, §7.2) | One effect, one programme, standing | Yes, after a shadow period | The Overlord, on held rows | 30 days |
| The autonomy rung (designed, §7.5.1) | Every answer off the critical list | Yes, standing | The Overlord, on held rows | Until lowered or latched |

*Table 2a. The tap beside what exists or is designed.*

- **The tap does not tick the could-answer mark.** An entrustment is its own record. Marks keep their meaning.
- **The code word is "entrust"**, chosen because "delegation" already names delegated worktree leases in the tree. The
  console's words stay "Let the Overlord rule".

### 2.2 What one tap covers

A tap covers only the class the raiser stated on the row, read from the item: the coordinator's `operatorClass` and
effect, written once at the raise (clause 24). It never covers a class the Overlord states, and never `unknown`. The
Overlord may still add a class member it sees (design H17: a class only grows), and an added member it cannot cover
sends the item back.

| Stated class and effect | One tap? | Why |
|---|---|---|
| none | Yes | A routine answer |
| O3, `approve-spec` or `widen-scope` | Yes, **staged** (section 2.3), after the split install | You read the item and chose. Staging keeps the design's forged-caller promise |
| O3, `approve-dod`, `change-goal` or `accept-limit` | **No (Q1, recommended no)** | `change-goal` and `accept-limit` are refuse cells at every rung, and all three are on the critical list (C81) |
| O5, a fact only you hold (a `value` item) | Only through `state-a-fact`, from a stated entry resting on your own message | The tap adds nothing to O5's one cover (`CLASS_COVERS.O5` stays `stated-entry`). It cannot know a fact you have not stated |
| O7 and O8, from #4002 | **No (Q2, recommended no)** | #4002, approved 2026-12-02, gives each "an empty entry in `CLASS_COVERS`" |
| no class stated (`unknown`) | **Never** | The design's floor (below) |
| O1, O2, O4, O6, or an effect whose reversibility is `irreversible` | **Never** | The operator-only list's hard core (design §7.3, R1) |

*Table 2b. What one tap covers.*

**Why `unknown` is never covered** (the programme coordinator's ruling on review 4686). The design's floor, §6.7, "Why a
floor": *"An optional field can be left out. If a missing class meant none, an omission would lower the class. Under
D-8126 a coordinator raises items only for O1 to O6, so an item with no class is more likely operator-only than not."*
The catalogue keeps that line: `unknown` is *"a class this build does not know: never none (R1), and never covered"*
(`shared/overlord.ts`), and `CLASS_COVERS.unknown` stays empty. Covering it would let the never list rest on the
Overlord's own reading of a class. So until coordinators raise items with a stated class and effect, almost every item
comes back with the reason `no-stated-class`. The build's first server piece gives items those two fields (section 7.2).

**The isolation gate.** A ruling needs the server's isolation word to read a measured `separate-user` or
`separate-host`, the same rule the decider already applies to a grant or a command (§7.4). Today a one-box install reads
`shared-user` and a two-box install reads `unmeasured`, so every ruling is refused `server-not-isolated` until the split
install. **Q3** asks whether to allow a narrow set before then.

| Before the split install, a tap covers | Exposure to a forged caller | Recommended? |
|---|---|---|
| **Class none, and `state-a-fact` from a stated entry** | A process that forges the Overlord's attribution could answer an entrusted routine item with one of its own options, while the item is open, as an act row you can overturn. That is the same exposure the design already accepts for class-none answers (Table 7.4a). A `state-a-fact` answer is the stated entry's span as the server renders it, so a forger cannot invent a fact | **Yes (Q3)** |
| Nothing | None | No: the feature you asked for would not run on any install you have |
| Everything a tap covers after the split install | A forger could approve a spec or widen scope with an open entrustment, held back only by the ten-minute veto window | No |

*Table 2c. Q3, before the split install. Everything above class none and stated facts waits for the split install.*

### 2.3 The decider cell

A ruling never rides `answer-item` or `answer-ask`, which refuse at `advise` and need arming at `full`. It rides one new
act kind, `rule-entrusted`, with a cell of its own.

- **The row.** `rule-entrusted` is a carrier of its question's effect. Its cover is `entrusted`, its compensator is the
  correction mail, and its ceiling is the `answer` group. Its rung cell is `chat` refuse, `advise` allow and `full` allow.
  It reads its effect's row for class and reversibility. An effect whose own cell refuses at every rung stays refused,
  so `change-goal` and `accept-limit` can never pass this way.
- **One target.** The cell allows an answer only on the row an entrustment names, at that revision, while the
  entrustment is `handed`. So at `advise` it is the only path that answers anything, and only the entrusted row. No
  answer kind is armed by it.
- **It refuses by name** whenever a latch or condition of Table 7.5a would cap the rung at `advise` or below, or would
  stop answers. Each refusal is the word `entrust-refused:<cause>`, and each has a red-first test in the build:

| Cause | Its row in design Table 7.5a | Refusal |
|---|---|---|
| three answers overturned in 24 hours | latch, cap `advise` | `entrust-refused:overturns` |
| the audit under its floor, or no verdict past its gap | latch and condition, cap `advise` | `entrust-refused:audit` |
| an act ceiling hit | latch, cap `advise` | `entrust-refused:ceiling` |
| the third unwitnessed write in a day (the forgery detector) | latch, cap `advise` | `entrust-refused:unwitnessed` |
| an invariant-monitor violation | latch, cap `advise` | `entrust-refused:invariant` |
| no witness off the server's volume since boot | condition, cap `advise` | `entrust-refused:witness` |
| isolation `shared-user` or `unmeasured` (Q3's carve-out excepted) | condition, cap `advise` | `server-not-isolated` |
| the breaker opened three times today | condition, cap `advise` | `entrust-refused:breaker` |
| supervision debt | condition, read by `askOrAct` | `entrust-refused:supervision-debt` |
| a missed drill | latch, answers to shadow | `entrust-refused:drill` |
| a restore detected, probes failed, `degraded`, the 95% load line, Pause | caps `chat` | the rung step: `rung-below` |

*Table 2d. The latches a ruling meets. The rung step stops it at `chat`, and the cell's own refusals stop it at
`advise`, so no safety latch is skipped.*

- **What else the cell runs.** It runs the fence (term, generation, act key), the identity floor of the effect, the
  isolation gate, and the evidence floor for a classed answer: an O3 ruling resting only on inferred evidence or none
  comes back `evidence-too-weak` (§6.3). It does not ask `askOrAct`, because you priced the ask yourself when you tapped
  (author's call).
- **Staging.** Every ruling on an O3 item is **staged** while identity is attributed, as H26 stages a grant's: "The
  Overlord will answer B at 14:10", with Veto and Answer now. The window is ten minutes of observed time, and the answer
  falls back to you after eight hours of wall time. The commit runs the cell again. O7 and O8 would be staged the same way
  if Q2 were yes. A ruling of class none, and `state-a-fact`, acts at once.
- **Never an O3 ask.** An entrustment never covers an ask whose class holds O3 (design §7.2: "No ask answer is ever
  staged ... An O3 ask goes to the operator").
- **The authority word.** The act row's authority is `entrusted:<id>`. It is not `delegated`, which the design's act
  table already uses for your own "You decide" (§10.1).
- **Citing it.** A committed O3 ruling is your ruling for that item. `goals modify`'s reference check gains one arm:
  an `entrusted` act that committed (not staged, vetoed, voided or overturned) for an item of the same programme row and
  incarnation (design C19).

### 2.4 Which rows get the control

| Row on Waiting on you | Control | What the Overlord can do |
|---|---|---|
| `decide` item, no action, with a stated class it may cover | "Let the Overlord rule" | Pick one of the options, or write an answer where the item allows one |
| `value` item stated O5 | "Let the Overlord rule" | `state-a-fact` from a stated entry, or hand it back `only-you-know` |
| A session's question: an `asks` row (an AskUserQuestion dialog), released with a stated class of none | "Let the Overlord rule" | Pick one option. The existing question door presses its key in the dialog. No free text reaches a child |
| `do` item (a task) | **Q4, recommended "Ask for another way"** | Section 2.8 |
| An item or ask with no stated class | The control shown off, with "No stated class: the coordinator must say what kind of decision this is" | Nothing |
| `secret`, action items, painted dialogs, permission prompts, usage limits, review caps, label cards, "Ask me" rows | none | Section 2.2 and the design's reasons: a secret never reaches a session; an action is a door act, not an option; prompts keep their own keys; a limit is O4; a cap lift is its own act kind; a label card is training data; "Ask me" is yours by your own mark |

*Table 2e. The control on each row. An ask is bound to its `asks` row id and its `askKey`; an answer to an ask whose
state or key moved is refused `row-moved`.*

### 2.5 Its states

```mermaid
stateDiagram-v2
  [*] --> queued: tap, or a batch member
  queued --> handed: the lane hands it over
  queued --> withdrawn: Take back, Stop, or you answer
  queued --> returned: row moved, refused, queue bound passed
  handed --> ruled: class none or a stated fact, accepted
  handed --> staged: an O3 ruling, accepted
  handed --> returned: hand-back, deadline, not ready, refused, row moved
  handed --> withdrawn: Take back, Stop, or you answer first
  staged --> ruled: the veto window ran out, and the commit passed
  staged --> withdrawn: Veto, or Answer now
  staged --> returned: voided, or eight hours unseen
  ruled --> [*]
  returned --> [*]
  withdrawn --> [*]
```
*Figure 1. An entrustment's states, one closed list in L0 (`ENTRUST_STATES`, moves in `ENTRUST_TRANSITIONS`). `ruled`,
`returned` and `withdrawn` are terminal. Every other state has a deadline column, and every deadline has an edge to a
terminal state, so every entrustment ends. The L0 test derives that from the table.*

| State | Its deadline | What the lane does at the deadline |
|---|---|---|
| `queued`, one tap | 30 minutes from the tap | `returned`, `not-ready:<word>` with the readiness word then |
| `queued`, a batch member | the batch's bound, 3 hours from its start | `returned`, `timed-out` |
| `handed` | 20 minutes from the hand-over | `returned`, `timed-out` |
| `staged` | ten minutes of observed time, or eight hours of wall time | commit to `ruled`, or `returned`, `unseen` |

*Table 2f. Deadlines, each written once and never moved (author's call on the numbers).*

- **The revision binds.** The tap records the item's revision. Entrusting, taking back and coming back are **non-moves**
  in the item's history, like `raise` and `block`, so they leave the revision alone. Any real move of the item (your
  tick, the coordinator's return or withdraw, a settle) raises it, and the next sweep ends the entrustment: `withdrawn` if
  you moved it, `returned`, `row-moved`, if anyone else did. An answer that names another revision is refused
  `revision-stale` and changes nothing.
- **One at a time, fleet-wide.** The lane hands one entrustment at a time, single taps and batch members alike, single
  taps first. The Overlord's thread rules one item per turn, and a restart loses what queues in its head.
- **You answering first wins.** While an entrustment is `queued` or `handed`, your own answer ends it `withdrawn`, and a
  late ruling is refused. If its ruling landed first, your answer is the design's correction (§6.7): `overturned` if
  you saw its ruling, `superseded` if you did not.
- **Take back** ends a `queued` or `handed` entrustment `withdrawn`. It narrows, so it takes no step-up and works while
  sign-in is dark. **Veto** ends a `staged` one the same way.

### 2.6 What the Overlord rules from, and what it records

It follows the design's procedure (C18):
1. **Class and effect**, as stated on the row. It states any member it sees beyond them, which can only send the item
   back.
2. **Goals and rulings**: the ratified goals version, the definition of done, the ledger and your recorded rulings.
3. **Precedents**: the nearest settled questions, with any that went wrong marked.
4. **Your model**: the five best entries for the question.
5. **The item itself**: the options, the coordinator's recommendation and why, any brief, and the item's history.

Its answer records the option, the classes it sees, the ids it rests on, **its confidence** (a stated probability that
the pick holds up, scored, shown beside the cell's measured record and never instead of it), up to three reasons each
marked measured or judged, and a sealed outcome test (§6.9). The act row is a `rule-entrusted` act with `authority:
entrusted:<id>`.

### 2.7 When it will not or cannot rule

An entrustment that does not end in a ruling leaves the item on your list with the pill "Back from the Overlord" and one
line. The reasons are one closed list in L0 (`ENTRUST_RETURN_REASONS`):

| Reason | Who decides it | What you see |
|---|---|---|
| `no-stated-class` | the door, at the tap | "No stated class: the coordinator must say what kind of decision this is" |
| `operator-only:<member>` | the Overlord or the cell | "Spending is yours" (the member in plain words) |
| `only-you-know` | the Overlord | "Only you know this: <what it needs>" |
| `needs-your-direction` | the Overlord | "This turns on direction you have not set: <the question>" |
| `options-do-not-fit` | the Overlord | "None of the options serves the goal. It would want: <one line>" |
| `evidence-too-weak` | the cell | "It found nothing to rest an O3 ruling on" |
| `entrust-refused:<cause>` or `server-not-isolated` | the cell | The cause in plain words, from Table 2d |
| `not-ready:<word>` | the lane | "The Overlord is <readiness sentence>" |
| `released:rung` | the lane | "The Overlord was paused or stepped down" |
| `timed-out` | the lane | "It did not rule in time" |
| `unseen` | the lane | "The staged ruling waited eight hours unseen" |
| `voided` | the lane | "The staged ruling no longer held when it came to commit" |
| `row-moved` | the lane | "The coordinator changed or withdrew this item" |
| `restored` | Confirm the restore | "A restore ended this hand-over" |

*Table 2g. Why an item comes back. A hand-back carries the Overlord's lean when it has one, attached as a brief.*

- **Low confidence is not a reason.** It rules with its best pick and says how sure it is.

### 2.8 A task (a `do` item)

The Overlord cannot do your act: it has no shell and does no execution (R12). **Q4** has two answers:

| Option | What happens | Better because | Worse because |
|---|---|---|---|
| **"Ask for another way" (recommended)** | The Overlord relays to the coordinator, as an outcome: "find a way to this item's goal that needs no act of the operator's". It never suggests loosening a rule, the sandbox or an approval (#4002's N7). The item stays on your list, marked "The Overlord asked for another way". The coordinator withdraws the item if it finds one, or it comes back `no-other-way`, with what you still need to do | It turns the one thing the Overlord can do for a task into a tap, and leaves the act yours | It adds a relay per task, which a coordinator may answer slowly |
| No control on tasks | Nothing | It is simplest, and says plainly that tasks are yours | A task you could avoid stays on your list until you ask the coordinator yourself |

*Table 2h. Q4. "Rule them all!" never includes tasks.*

### 2.9 Undoing a ruling

An overturn goes through the one correction door, `POST /api/digest/correct`, with a new row kind for an Overlord act
(design §10.3). It mails the coordinator what to undo. What can still be undone is measured when you ask
(`overturnableNow`). Neither piece exists today, and both are in the build (section 7.2). A ruling the coordinator has
acted on is compensable: the correction asks it to undo, and nothing rolls back by itself. An answered ask is the same:
the session went on at once.

An overturn of a ruling counts like any other. It is a miss in the cell's record, and three in 24 hours latch the rung at
`advise`. That latch then refuses every ruling by name (Table 2d) until you clear it.

## 3. "Rule them all!"

This section says which items the button covers, the warning, the confirmation, the pace and order, what happens when
the Overlord is busy or down, what you see after, and what the coordinators receive.

### 3.1 Which items

**Q5.** The button covers what the programme rail shows:

| Option | Better because | Worse because |
|---|---|---|
| **The rail's choice (recommended)**: "All programmes" is everything, one programme is that programme | You rule on what you are looking at, and the button's count says how many | You must pick "All programmes" to sweep the fleet |
| Always every programme | One meaning, whatever the rail shows | It rules on items you are not looking at |

*Table 3a. Q5.*

### 3.2 What it covers

A batch writes one entrustment per member at once. You have not read each item, so it covers less than one tap.

| | One tap | "Rule them all!" |
|---|---|---|
| Stated class none (decide items and asks) | Yes | Yes |
| `value` items stated O5, through `state-a-fact` | Yes | Yes |
| O3: approving a spec, widening scope | Yes, staged, after the split install | **Never**, so a batch never approves a spec |
| No stated class (`unknown`) | Never | Never |
| Goal and definition-of-done changes, O7, O8 | Q1 and Q2, recommended no | Never |
| Tasks | Q4 | Never |
| Never-list classes, secrets, action items, prompts, limits, caps, labels, "Ask me" | No | No |
| Items already handed over | n/a | Left out |

*Table 3b. One tap against the batch. Items the batch leaves out stay on your list untouched. The batch row records the
list it left out, with each reason, once at its start. At most 50 members a batch (author's call).*

### 3.3 The warning, word for word

The button opens a sheet in the page. The server fills in the numbers from what it will try. **Q6** asks you to approve
this text. Recommended: approve it. Every sentence is true of what the build does, and each item the review found
missing or wrong is now in it.

> **Let the Overlord rule on 9 routine items?**
>
> The Overlord will rule on the 9 items below, one at a time. Each is a routine question its coordinator marked as such,
> or a fact you have already told it. It rules from the item's options and the coordinator's recommendation, your
> programmes' goals, your past rulings and what it has learned of how you decide. It rules even when it is unsure, and
> says how sure it was.
>
> - **Each ruling takes effect at once.** It goes to the coordinator, or presses the option in the session that asked,
>   marked as the Overlord's.
> - **You can overturn any ruling.** The coordinator is told what to undo. Work already done is not rolled back, and a
>   session that went on cannot be taken back. Three overturns in a day stop it ruling for you until you clear that.
> - **It never rules on** goals, specs or scope, spending, secrets, accounts, anything public or that cannot be undone,
>   overriding a person, a choice you reserved, or an item with no stated class.
> - **14 items are left out** and stay on your list: 6 with no stated class, 3 goal or spec decisions, 2 tasks, 1 secret
>   and 2 already handed over.
>
> Stop at any time. Items it has not ruled on come back to you, and a ruling that arrives after Stop is refused.
>
> [ Cancel ]   [ Rule them all (9) ]

- **Cancel is the default.** It has the focus when the sheet opens, and Escape cancels.
- **The members are listed** under the text, collapsed to titles on a phone, each with its programme.
- **The count is measured at confirm.** If the list changed, the sheet says "2 items changed since you opened this"
  and shows the new count before it starts.
- **The left-out line lists only the reasons that apply.** A reason with no items is not shown.

### 3.4 Confirmation

The batch always asks the account gate's step-up ("Confirm it's you") after "Rule them all". A single tap asks it when
the row's stated class is anything but none (the programme coordinator's ruling, F6 of review 4686). Stop and Take back
take none: they narrow.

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
| `renewing`, `restarting` | The button is off, with the readiness sentence | Nothing new is handed. The handed member keeps its deadline. Queued members wait for the word's own bound (the renewal budget, the measured restart time), then come back `not-ready:<word>` |
| `saturated`, `unproved` | Off | Nothing new is handed; queued members wait to the batch bound |
| `unmeasured`, the server just started | Off | Nothing new is handed until the boot re-seed reads the word |
| `unmeasured`, the registry unreadable; `absent`, `off`, `dead`, `stranded`, `dialog-open`, `wedged`, `deaf`, `degraded` | Off | Everything not yet ruled comes back at once, `not-ready:<word>`, in one grouped push |
| Paused, or the rung below `advise` | Off | Everything not yet ruled comes back, `released:rung` |

*Table 3c. Readiness and the lane, shaped as the design's retention table (Table 6.7c). One decider,
`entrustRetention`, reads it. A staged ruling is not "not yet ruled": its window runs on.*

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
The ruling: B, exponential, cap 5.
Authority: entrusted 41, the operator's ruling for this item.
Cite it by act 9034 through the act read.
Re-measure before you confirm; return it with what you found if it does not hold.
```

The item moves `open` to `checking` by a new move, `overlord-answer`, with the new actor `overlord`. The continuity
reader that collects your rulings gains one arm: it reads `overlord` mail whose authority line is `entrusted`, marked as
the Overlord's. A ruling on an ask presses the option through the existing question door, and its coordinator gets
system mail from `overlord`, as the design's Figure 5 draws.

## 4. Naming your character

This section says where you name your character, how the die works, the names it rolls, where the name is kept and who
reads it, and how you change it.

### 4.1 Where "setup" is

The console has no setup flow. The one moment that works as setup is **starting the Overlord**, on the Throne Room
(`pwa/src/overlord/BodyPart.tsx`, its Start form). Settings only links there. **Q7**:

| Place | What it shows | Ends when |
|---|---|---|
| The Start form, after the account set | "Name your Overlord": the name field and the die, beside the current character's face at small scale, with "Change character" linking to Settings, Appearance | The Start succeeds or is cancelled |
| A one-time card on the Throne Room, "Meet your Overlord" | The same field and die, for installs started before this ships | A name is saved, or you tap "Not now". Both are recorded on the server, so the card never returns, even if you later clear the name |
| Settings, Appearance, the Character card | The name field and the die under the two characters | Never: this is where the name is changed |

*Table 4a. Q7. Recommended: all three. The alternative, a new first-run wizard, would be a whole flow for one field, and
the console has nothing else to set up yet. Settings alone would hide the name from most people starting the Overlord.*

### 4.2 The die

```text
 Name your Overlord
 ┌──────────────────────────────────────┐  ┌─────┐
 │ Skarvex the Unrebased                │  │  ⚄  │  Roll a name
 └──────────────────────────────────────┘  └─────┘
  Rolled for the Dark Lord. Type over it to choose your own.
```

- **A die button** labelled "Roll a name" for screen readers. Each roll picks a name and a title from the current
  character's lists, never the name already in the field. It tumbles for 300 ms, and not at all with reduced motion.
- **The field is plain text.** Edit the roll or type your own. Empty means no name, and the console uses the character's
  label ("The Dark Lord").
- **The roll is pure.** One L1 function, `rollName(character, current, random)`, where `random` is a plain function
  returning a number in [0, 1). The console passes `Math.random`, and tests pass a seeded one.
- **The join.** A title starting "the" or "of" follows a space ("Skarvex the Unrebased", "Gloamrick of the Long
  Ledger"). A title starting "who" follows a comma ("Wrathmere, who never sleeps"). Any other title follows a comma
  ("Obsidrel, Keeper of the Landing Line").

### 4.3 The names

Each character has its own list (**Q8**). Every name was composed for this spec and checked with a web search on
2026-12-02. A name that matched, or came within one letter of, a character, place, brand, company or real person was
dropped, and so was any name that was only cautioned. The titles were checked the same way. Titles echoing a known line
were dropped. **Q9** asks you to approve the lists.

| The Dark Lord: names | | | | |
|---|---|---|---|---|
| Skarvex | Sablethorn | Vashkar | Gloamrick | Quorvane |
| Kelvorax | Wrathmere | Obsidrel | Ixtrebor | Duskarion |
| Thornevar | | | | |

*Table 4b. Eleven names for the Dark Lord.*

| The Dark Lord: titles | | |
|---|---|---|
| the Unrebased | of the Long Ledger | Keeper of the Landing Line |
| the Unblinking | the Patient | of the Seven Pools |
| Master of Waves | the Thrice-Reviewed | Sealer of Predictions |
| the Green-Checked | who never sleeps | the Unhurried |
| Shepherd of Sessions | of the Quiet Fleet | the Final Word |

*Table 4c. Fifteen titles, themed on the work it rules: 165 names in all. The longest is "Sablethorn, Keeper of the
Landing Line", 38 characters.*

| The Orb: names | | | | |
|---|---|---|---|---|
| Lumirel | Iolenne | Sefrael | Aurivane | Ondrix |
| Orrasin | Solvenne | | | |

*Table 4d. Seven names for the Orb.*

| The Orb: titles | | |
|---|---|---|
| the Lucent | of the Steady Glow | Keeper of the Green Check |
| the Unclouded | Light of the Fleet | the Even-Tempered |
| of the Clear Horizon | Reader of Ledgers | the Ever-Lit |
| who counts the waves | | |

*Table 4e. Ten titles for the Orb: 70 names in all.*

**Dropped by the check:** for the Dark Lord, Vorthane, Velkarth, Azkorr and Corvath (each one letter off a published
name or a surname), and Morvael, Ombrith, Thrennos, Zerethul and Stygorn (cautioned). For the Orb, Caelith, Quessa,
Lorivel, Ithrel, Calumen, Nivaline and Vireen, and Pellara and Meridane (cautioned). From the review: Seravo, Draxholm,
Veyra and Kastrel. The titles "Warden of Main", "Breaker of Stalls", "Lord of the Merge Queue", "Who Watches the Queue"
and "the All-Seeing" each echo a known line.

### 4.4 Where the name is kept, and who reads it

- **One server row per character**, in a new table `face_names` (character, name, updatedAt, actor), beside
  `face_settings`. It is keyed by character, so a third character is a row, not a column. One writer, `setFaceName`.
  `face_settings` gains `nameCardEndedAt`, written once by the card's save or "Not now". The device copy in
  `pwa/src/lib/character.ts` keeps the name for first paint and offline, under its existing rules.
- **The door is the face door, widened.** `POST /api/face` accepts `{name: {character, value}}` and `{nameCard: 'ended'}`
  beside `{character}`. `GET /api/face` answers `names` (a map with one key per named character, a missing key meaning
  never named) and `nameCardEnded` (a boolean). Both are additive. The gate is today's: session-gated, no box token,
  no step-up. A name grants nothing.
- **Checked once, in L0.** `shared/face.ts#parseCharacterName` (new): trimmed, 1 to 40 characters, letters of any
  script, digits, spaces, apostrophes, hyphens, commas and full stops. An empty value clears it.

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

This section places each control at each width, in both skins, and lists their states.

### 5.1 900 px and up (Instrument, and Refined at desk width)

```text
┌ Waiting on you ── Skarvex is ready ───────────────────────── [ ⚔ Rule them all! (9) ] ┐
│ 3 blocking now · 4 needed soon · 1 being checked · 1 came back                        │
├──────────────┬────────────────────────────────────────────────────────────────────────┤
│ All          │ Decide #812  Retry policy for the sync lane              Blocking      │
│ programme-a  │   [ ] Could answer  [ ] Not sure     [ Let the Overlord rule ]         │
│ programme-b  │ Decide #815  Default sort for the run list               Needed soon   │
│              │   With the Overlord since 14:03 · 17 min left            [ Take back ] │
│              │ Decide #819  Approve the export spec                     Later         │
│              │   The Overlord will answer B at 14:10        [ Veto ]  [ Answer now ]  │
│              │ Do     #823  Rotate the box token            [ Ask for another way ]   │
└──────────────┴────────────────────────────────────────────────────────────────────────┘
```
*Mockup 1. The button sits at the end of `.wl-head`, after the readiness line. The pills stay where they are, below.
The row control is a new group, `.wl-entrust`, beside the marks group (`.wl-marks`), never inside the row's button.*

### 5.2 640 to 899 px

`.wl-head` gains `flex-wrap: wrap`. When the title, the readiness line and the button do not fit on one line, the button
wraps to its own line, right-aligned. From 760 px up the rail stays beside the list. Below 760 px it collapses above the
list, as it does today.

### 5.3 Under 640 px (Refined on a phone)

```text
┌──────────────────────────────┐
│ Waiting on you        [⚔ 9]  │
│ Skarvex is ready             │
│ 3 blocking now · 4 soon      │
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
keeps its place under the title, as `WaitingHead` draws it today. Under `pointer: coarse` the button is at least 44 by
44 px, as the screen's other tap targets are. The sheet of section 3.3 opens full height.*

### 5.4 States

| Control | State | What it shows |
|---|---|---|
| Rule them all! | idle | "Rule them all! (9)" |
| | nothing to rule | Hidden when the count is zero |
| | unavailable | Shown off, with the reason on hover or long press: the readiness sentence, `server-not-isolated` ("Waits for the split install"), a latch's cause, or "Sign in to hand over rulings" |
| | confirming | The sheet, then the step-up |
| | running | "Ruling 4 of 9 · Stop" in its place, with a thin progress bar under the header |
| | partly done, done | The summary card, until dismissed |
| A row | can be handed over | "Let the Overlord rule" |
| | no stated class | The control off, with the one-line reason |
| | queued, handed | "With the Overlord since 14:03 · 17 min left · Take back", and in a batch "Queued, 3rd" |
| | staged | "The Overlord will answer B at 14:10 · Veto · Answer now" |
| | ruled | "Ruled by Skarvex: B · sure 0.80 · Overturn", until the coordinator confirms |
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
| `POST /api/entrustments` | the operator | session, account gate; step-up beyond class none | Hand over one row: `{kind: 'item' or 'ask', id, revision or askKey, mode: 'rule' or 'another-way'}` | `auth-off`, `step-up`, `no-stated-class`, `not-entrustable:<why>`, `already-entrusted`, `row-moved`, `rung-below`, `entrust-refused:<cause>`, `server-not-isolated`, `not-ready:<word>`, `authority-rolled-back` (503), `journal-unreadable` (503), `unavailable` |
| `POST /api/entrustments/:id/withdraw` | the operator | session, works dark | Take back | `already-ended`, `unknown-entrustment` |
| `POST /api/entrustments/:id/veto` | the operator | session, works dark | Veto a staged ruling | `not-staged`, `already-ended` |
| `POST /api/entrust-batches` | the operator | session, account gate, step-up always | Start a batch: `{programme or null, shown: [{kind, id, revision or askKey}]}` | the first door's, and `batch-running`, `list-changed` (with the new count), `nothing-to-rule`, `too-many` |
| `POST /api/entrust-batches/:id/stop` | the operator | session, works dark | Stop: queued and handed members end `withdrawn` | `already-ended` |
| `GET /api/waiting` | the operator | as today | Each item and ask view gains `entrustment`: absent from an older server, else `{state: 'none'}` or the entrustment's view. The view gains `entrustBatch`, absent or the batch's view. Never `null` | as today |
| `POST /api/overlord/items/:id/answer` and `/escalate` (design E2) | the Overlord | box token, the Overlord gate, the fence | The entrusted arm only. W3 adds the held arm | the cell's words, `revision-stale`, `entrustment-ended`, `bad-reason` |
| `POST /api/overlord/questions/:id/answer` and `/escalate` (design E2) | the Overlord | as above | As above, for an `asks` row, through the existing press | as above |
| `POST /api/digest/correct` | the operator | as today | Gains the `overlord-act` kind (design §10.3) | as today, and `cannot-undo` from `overturnableNow` |
| `POST /api/face` | the operator | as today | Gains `name` and `nameCard` | `bad-request` with `name` |

*Table 6a. Doors. The five new operator doors join a hand-kept `ENTRUST_DOORS` in the box-token census, checked against
their source file in both directions. The four Overlord doors are new: each gets a row in `overlordDoors.ts`, a row in
`auth/gate.ts`'s EXEMPT table, a census lane and a sentence in CLAUDE.md's box-token bullet.*

**One capability word, `overlord-entrust-v1`**, advertised only once the answer doors' entrusted arm is live. An older
console with no such word shows no control. An older server answers the doors 404, which the console reads as "not
supported", never as a refusal of the row.

### 6.2 Store and journal

| Table | Holds | One writer |
|---|---|---|
| `item_entrustments` | id, rowKind, rowId, rowRevision or askKey, batchId, mode, state, reason and detail, actId, queuedAt, handedAt, deadlineAt, settledAt, actor | `entrustStore.ts#writeEntrustment`, through `ENTRUST_TRANSITIONS` |
| `entrust_batches` | id, programme or null, actor, startedAt, boundAt, endedAt, state (`running`, `done`, `stopped`), the left-out list with reasons (written once at start), dismissedAt | the same store. Member counts are derived from `item_entrustments`, never stored |
| `operator_items.operatorClass`, `operator_items.effect` | the raiser's stated class and effect | `raiseItem`, the one writer of a raise. Shared with #4002: whichever build lands first owns the columns, and the other reads them |
| `face_names`, `face_settings.nameCardEndedAt` | the names and the card's end | `CoordStore.setFaceName`, `CoordStore.endNameCard` |

*Table 6b. Each table and column has one writer.*

- **The authority journal.** `item_entrustments` and `entrust_batches` join `OVERLORD_AUTHORITY_TABLES`. Every write to
  them opens through `txWithAuthorityReceipt`, so the journal record and the row commit together. Boot coherence then
  sees them. An entrustment writes two records, at its start and at its end, and a batch writes two of its own. The
  design calls an authority record rare (§7.6). These records are bounded by your own taps and by the 50-member cap.
- **While the journal is incoherent**, the two widening doors refuse `authority-rolled-back` or `journal-unreadable`
  (503). The cell answers `unmeasured`, so no ruling lands. The lane writes no end and hands nothing. The items stay on
  Waiting on you, shown "With the Overlord", because an entrusted item never leaves the list. Once the journal is
  coherent, the next sweep ends every row past its deadline.
- **A restore.** On Confirm the restore, every entrustment the journal shows open ends `returned`, reason `restored`. A
  restore never revives one.
- **Item history.** `operator_item_events` gains the non-moves `entrust`, `take-back` and `came-back`, and the move
  `overlord-answer` (actor `overlord`). Only the move raises the revision.
- **The feed** gets one line per entrustment start, ruling and return, and one per batch start and end.

### 6.3 What the Overlord receives

- **An inbox row of a new kind, `entrust`**, in the `deadline` band. Its packet is the item or ask as you see it: title,
  why, how, options, the coordinator's recommendation and why, the needed-by level, the stated class and effect, the
  item's history, the goals version id, the entrustment id, its revision or askKey, its mode and its deadline.
  Coordinator text is fenced as content (design §3.8).
- **One wake mail**, coalesced by `overlordInboxWake.ts`. The mail lane delivers it when the session is idle.
- **One skill clause** (the `ccrc-overlord` skill, pinned verbatim by its test): "An entrusted item is the operator's
  request for your ruling: rule it with your best pick and state how sure you are, or hand it back with one reason word
  from the list; never leave it to the deadline."

### 6.4 Failure contracts

- **Every entrustment ends** (D1), derived from `ENTRUST_TRANSITIONS`: every non-terminal state has a deadline and an
  edge to a terminal state, and the lane ends a row within one sweep of its deadline.
- **A return never hides a row** (D2). An entrusted item stays on Waiting on you in every state.
- **One handed at a time, fleet-wide; one open per row** (D3).
- **The never list holds** (D4). A property test pins that `entrusted` never covers O1, O2, O4, O6, `unknown`, an
  irreversible effect, a refuse-cell effect, a `secret` item, an O3 ask or an "Ask me" row. It also pins that adding a
  class never turns a refusal into an allow, and that a batch never covers O3.
- **The revision binds** (D5).
- **A restore never revives** (D6).
- **An unread fact is its own word**: a class, a readiness word, a rung, a latch or the isolation word that cannot be
  read answers `unmeasured`, never a ruling.

## 7. Risks, and the build

This section names the risks and the order of the build, with the guards first.

### 7.1 Risks

| Risk | What guards it |
|---|---|
| You hand over everything and stop overseeing | Rulings count toward supervision debt and the weekly spot-checks (§9.6). Supervision debt refuses rulings by name. A batch's rulings are `glanced` at most |
| A wrong class stated by a coordinator | The class only grows: the Overlord may add a member, and any it cannot cover sends the item back. O3 is staged. A coordinator's misstatement is the coordinator's, recorded at the raise |
| A ruling is wrong and work moves on it at once | Compensable, overturnable and scored. Three overturns latch the rung, and the latch refuses rulings |
| A forged caller rules in the Overlord's name | The isolation gate, the fence and the revision. O3 is staged with the veto window. Before the split install, Q3's carve-out limits exposure to what Table 7.4a already accepts |
| The Overlord goes down mid-batch | Table 3c: members come back at once, with the reason |
| A ruling on an ask presses the wrong key | The existing question door's press, which coordinators already use, and its checks |
| The name carries an instruction into the Overlord's card | A 40-character field, quoted as data, read by nothing that decides |
| A rolled name is someone else's | The check of section 4.3, and the field is editable |

*Table 7a. Risks.*

### 7.2 The build, in pull requests

Each pull request gets one review. Guards come before any control the operator can tap. The answer and escalate doors,
the `deadline` band, the actor `overlord` and its move, and the readiness-retention decider are wave W3 pieces of the
Overlord programme, built here with only the entrusted arm. W3 adds the held arm to the same doors.

```mermaid
flowchart LR
  N["PR 1<br/>Naming"]
  C["PR 2<br/>Stated class and effect"] --> V["PR 3<br/>Vocabulary and the cell"]
  V --> S["PR 4<br/>Store, journal, operator doors, lane"]
  S --> O["PR 5<br/>Overlord doors, inbox, mail"]
  O --> G["PR 6<br/>Staging and veto"]
  G --> T["PR 7<br/>Overturn pieces"]
  T --> U["PR 8<br/>Console: one tap"]
  U --> A["PR 9<br/>Session questions"]
  A --> B["PR 10<br/>Rule them all!"]
  U --> W["PR 11<br/>Ask for another way"]
```
*Figure 2. The order. PR 1 stands alone. PR 2 to PR 10 are one line. PR 11 waits on Q4.*

| PR | What | Its guards |
|---|---|---|
| 1. Naming | `face_names`, the card's end, the widened face door, `parseCharacterName`, the lists and `rollName`, the Start form field, the Throne Room card, Settings, the speaker labels, the name on the Overlord's card | the parser's edges, `rollName` never repeating, the card never returning |
| 2. Stated class and effect | `operatorClass` and `effect` on items, read by the raise door, one writer; the coordinator skill's raise clause gains the effect | a raise with no class reads `unknown`; one writer |
| 3. Vocabulary and the cell | `shared/entrust.ts` (states, transitions, return reasons, the entrustable predicate), the cover `entrusted`, the act kind `rule-entrusted`, the authority word, the cell and its refusals in `overlordMayAct` | a red-first test per row of Table 2d, the D4 property test, D1 from the transition table |
| 4. Store, journal, operator doors, lane | the two tables in the authority journal, `POST /api/entrustments` and withdraw, the lane row, `entrustRetention` | D2, D3, D5, D6; each row of Table 3c; the journal refusals |
| 5. Overlord doors, inbox, mail | the item answer and escalate doors, the `entrust` inbox kind and the `deadline` band, the ruling mail, `overlord-answer`, the actor, the continuity reader's arm, the skill clause, `overlord-entrust-v1` | the census, the EXEMPT rows, the skill pin |
| 6. Staging and veto | the `staged` state for O3, the observed veto clock, Veto, Answer now, the commit re-check, `goals modify`'s entrusted arm | a staged act voided by each cause the design lists |
| 7. Overturn pieces | the `overlord-act` correction kind and `overturnableNow` for answers. If the Overlord programme's wave W2 lands them first, this PR is dropped | an overturn mails the coordinator once |
| 8. Console: one tap | the row control, the item page control, every state of Table 5a, "Ruled for you" | the states in both skins at each width |
| 9. Session questions | the question answer and escalate doors, the control on `asks` rows, `asks.releaseClass` if #4002 has not landed it | never an O3 ask; bound to the `askKey` |
| 10. Rule them all! | `entrust_batches`, its two doors, the header button, the sheet, progress, Stop, the summary card, the push | never O3 or `unknown`; the left-out list |
| 11. Ask for another way | the `another-way` mode through the relay door, `no-other-way`; only if Q4 is yes | never a suggestion to loosen a rule |

*Table 7b. Eleven pull requests. No shadow stage (author's call): every act is your own tap, and Pause, the latches,
Take back and Veto stop it. If PR 7's pieces cannot be built, the warning drops its overturn sentence until they are.*

## 8. Testing and proof

This section lists how the build shows each claim holds. Every guard ships with a test that goes red when the guard is
removed, measured with the mutation tool.

- **The cell.** One red-first test per row of Table 2d. The D4 property test. Adding a class never turns a refusal into
  an allow. `unknown` is refused for a tap and a batch alike.
- **The states.** Every state of Figure 1 is reached, every terminal state is final, and D1 is derived from the table.
- **Deadlines and the lane.** A fake clock: each row of Table 2f ends at its deadline within one sweep. One handed at a
  time, single taps first.
- **Readiness.** Each row of Table 3c, before and during a batch.
- **Staging.** An O3 ruling is staged, commits after observed time, and is voided by a latch, a revocation, a lower
  rung, a raised term or a new generation.
- **The journal.** Both widening doors refuse while the journal is incoherent. A restore ends every open entrustment
  `restored`.
- **The mail.** The subject stays readable by `items confirm` and `items return`, and the continuity reader reads the
  ruling as the Overlord's.
- **The console.** Each state of Table 5a in both skins, light and dark, at 375, 768 and 1280 px. The browser suite
  runs in the merge queue.
- **The names.** The parser's edges, the join rule, `rollName` never repeating, and the lists' sizes.

## 9. Promise delta

This spec ships no behaviour, so it changes no Promise. The build pull requests carry any change.

```promise-delta
none - a design spec that ships no behaviour; the build pull requests of section 7.2 carry any Promise change
```

## Words used here

- **Entrustment:** the code word for your tap that lets the Overlord rule on one item, as it stands when you tapped.
  The console says "Let the Overlord rule".
- **Stated class:** the class and effect the coordinator wrote on an item when it raised it. Only a stated class can be
  covered.
- **Cover:** what makes a class member something the Overlord may act on: a grant, a command, an operator request, a
  stated entry, the autonomy rung, or now an entrustment.
- **Never list:** O1, O2, O4, O6, `unknown` and irreversible effects. No tap, grant or rung covers them.
- **Staged:** a ruling held for ten minutes of your watched time, with Veto and Answer now, before it takes effect.
- **Hand back:** the Overlord's return of an entrusted item, with one reason word.
- **Ruled for you:** the group of rulings the Overlord made on your entrustment.
- **Batch:** one "Rule them all!", made of one entrustment per item it took.

## Where things stand

### Agreed

- The three asks, in your words of 2026-12-02 (section 1.1).
- Out of scope: building any of it, changing the could-handle mark's meaning, and the rebrand's command names.
- The programme coordinator's rulings on review 4686 (2026-12-02). Only a stated class is covered, never `unknown`. A
  ruling has its own cell, with every safety latch refusing it by name. O3 is staged, an O3 ask is never covered, and
  a batch never covers O3 or `unknown`. Session questions stay in scope through the existing question door. The step-up
  applies to one tap beyond class none and to every batch. The code word is "entrust". The build order is as in
  section 7.2.

### Waiting on you

- **Q1. Goal and definition-of-done changes on one tap.** Recommended: **no**. A yes would amend approved text and
  cells. `change-goal` and `accept-limit` are refused at every rung (design Table 7.1a; `accept-limit` is `refused` in
  `shared/overlord.ts`). `approve-dod`'s covers are `grant` and `command` only. All three sit on the critical list, C81:
  *"a change to a programme's goal or its definition of done (O3): `approve-dod`; `accept-limit` ...; and a new effect,
  `change-goal`"*. No beats yes because these are the "higher-level stuff" you said stays with you (R21), and a staged
  window is a thin guard for a change of direction. No beats "yes, as a command" because a command needs the Overlord's
  proposed text rendered first, which is a different control from this tap.
- **Q2. O7 and O8 on one tap.** Recommended: **no**. A yes would reverse #4002's approved sentence: *"Neither changes
  what the Overlord may do. Each takes an empty entry in `CLASS_COVERS` (`shared/overlord.ts`), which means no cover
  ever satisfies it, so neither can be acted on by anyone but you."* No beats yes because you approved that sentence
  today, and a costly preference or a reserved choice is exactly what a tap made in passing could get wrong.
- **Q3. Before the split install.** Recommended: **allow class none and stated facts only**, as Table 2c argues. This
  beats "nothing" because nothing would run on any install you have. It beats "everything" because an O3 approval by a
  forged caller would be held back only by the veto window.
- **Q4. Tasks.** Recommended: **"Ask for another way"** (Table 2h).
- **Q5. What "Rule them all!" covers.** Recommended: **the programme rail's choice** (Table 3a).
- **Q6. The warning's words** (section 3.3). Recommended: **approve them as written**. Every sentence is true of the
  build. The other choice is to change them, which means more words in a sheet you read in a hurry.
- **Q7. Where naming lives** (Table 4a). Recommended: **the Start form, a one-time Throne Room card and Settings**.
- **Q8. A list per character.** Recommended: **yes**. A dark lord's name on the Orb reads wrong. One shared list would
  fit neither character.
- **Q9. The names** (section 4.3). Recommended: **approve the lists as checked**. The other choice, a syllable generator,
  would roll names nobody has checked.

The author's calls, which you may overrule:
- the cell skips `askOrAct` but keeps the evidence floor (2.3);
- the deadlines of Table 2f;
- one handed at a time, single taps first (2.5);
- 50 members a batch (3.2);
- controls keep "the Overlord" while speakers use the name (4.4);
- no shadow stage (7.2).

### Later

- Handing over action items (end a run, end a programme, release a review), once their act kinds are live.
- A Setting that sends back rulings below a confidence line.
- The operator model learning from entrustments as a source of its own (the Overlord programme's wave W4).
- `decisionRank` ordering the batch, once it exists (the Overlord programme's wave W3).
- A name list for any third character, as more rows.

---

*Written by Claude for the operator. Diagrams are Mermaid text, unchecked on the rendered page.*
