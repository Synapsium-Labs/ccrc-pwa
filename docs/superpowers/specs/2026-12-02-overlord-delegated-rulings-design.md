# Delegated rulings: "Let the Overlord rule", "Rule them all!" and naming your character

**Spec** · 2026-12-02 · Status: Draft · Owner: the operator · Linear: none · Related: [the Overlord design](2026-11-09-overlord-design.md), [the collaboration design](2026-12-01-overlord-collaboration-design.md) (#4002), [the rebrand](2026-11-29-overlord-rebrand-design.md)

## In short

You asked for three things on 2026-12-02. The first is a way to hand any one item that needs a ruling to the Overlord.
The second is a "Rule them all!" button at the top of Waiting on you, which asks it to rule on everything outstanding,
behind a warning. The third is a name for your character, chosen in setup, with a die that rolls a themed name.

This spec makes the hand-over a **delegation**: your tap is the authority for the Overlord to rule on that one item, as
it stands when you tapped, and for nothing else. Some things never pass to it, whatever you tap: spending, secrets,
credentials and accounts, anything irreversible or outward-facing, and overriding a person. An item it will not or
cannot rule on comes back to you with its reason, and is never left silently. Every ruling it makes is marked as its own,
reaches the coordinator as your answer would, and can be overturned. "Rule them all!" is the same hand-over, applied one
item at a time to what the list shows. It covers less than one tap does, because you have not read each item.

Naming happens where the Overlord is started (the console has no other setup), and on a one-time card on the Throne Room.
It can be changed later in Settings. Each character gets its own list of original names.

**What to check:** the eleven choices in "Waiting on you". Each one carries a recommendation. The biggest are what a
single tap may cover (section 2.3), what "Rule them all!" covers (section 3.2), and the warning's exact words (section 3.3).

**Dependence:** this design adds no dependence on the coding harness. The Overlord gets each item through its own inbox
and the product's mail lane, answers through its own doors, and nothing types into a pane.

## 1. Context

This section quotes the request and says what the design builds on.

### 1.1 The request

The operator, 2026-12-02, verbatim:

> "I want a "Rule them all!" button up here, that will ask overlord to rule on all oustanding items. It should come with
> a warning to the user. Also, we need to add an option to every item that needs a ruling allowing operator to delegate
> the ruling to Overlord.
> ALSO I want users to name their character when they go through the setup, with a random name generator button in the
> form of a die, and thematic names for the overlord rolled for them"

"Up here" is the header of Waiting on you, beside its title and the summary pills ("blocking now", "needed soon", "being
checked", "came back").

### 1.2 What exists today

Each line below was read from the tree at `main` 5727307774 on 2026-12-02 (sourced).

| What | Where | What it means here |
|---|---|---|
| Waiting on you's header | `pwa/src/ledgers/WaitingScreen.tsx#WaitingHead`: the title and the readiness line | The button joins this row |
| The four pills | `pwa/src/ledgers/ledgerWords.ts#summaryWords` | Counts, not filters. They count what the programme rail shows |
| The real filter | the programme rail (`.wl-rail`, "All programmes" and one button per programme), held in the URL query | "What the list shows" means the rail's choice |
| Item kinds | `shared/ledgers.ts`: `decide`, `do`, `value`, `secret`; items with an `action` (end a run, end a programme, and others) | Section 2.4 says which kinds a delegation can reach |
| An item's revision | `operator_items.revision` | A delegation names the revision it was given at |
| The operator's answer | `POST /api/items/:id/tick`, mail composed by `server/src/coord/ledgersMail.ts#tickMail`, "The operator ticked item N" | An Overlord ruling needs its own move and its own mail (design C19, E2) |
| The could-handle marks | `shared/answerMarks.ts`: `could-answer` ("The Overlord could answer this", "could handle this" on a task) and `unsure` | A label that grants nothing. This spec does not change it |
| Classes on items | not stored yet. The collaboration design (#4002) adds `operator_items.operatorClass` and the cases O7 and O8 | Until that lands, every item's class reads `unknown` |
| The authority decider | `server/src/coord/overlordMayAct.ts`, with the covers `grant`, `command`, `operator-request` and `stated-entry` (`shared/overlord.ts#CLASS_COVERS`) | A delegation is a new cover, added to that one decider |
| The Overlord's answer doors | Designed as E2 (`POST /api/overlord/items/:id/answer`, `/questions/:id/answer`, each with `/escalate`), in the Overlord programme's wave W3, not built. The rung `full` waits on `overlord-answer-v1` | A delegated ruling rides these doors |
| The Overlord's inbox | `server/src/coord/overlordInboxRoutes.ts`, `shared/overlordInbox.ts` (kinds `probe-round`, `operator-message`; a coalesced wake mail) | A delegated item reaches it as a new inbox kind |
| Readiness | `shared/overlord-readiness.ts`: fourteen words, `ready` the one that takes work | Both controls read it |
| The character | `shared/face.ts` (`orb`, `dark-lord`, default `dark-lord`), one server row `face_settings`, `GET`/`POST /api/face`, `pwa/src/lib/character.ts` | No name exists. The labels are "The Orb" and "The Dark Lord" |
| Setup | none in the console. The only first-run screen is the Fleet's empty state. The CLI has no `setup` verb | Section 4.1 proposes where naming goes |
| Skins | Refined (roomy, touch first) and Instrument (dense, keyboard first), `ui/src/styles/skins.ts` | Section 5 shows both |

*Table 1a. What the tree holds, and what each fact means for this design.*

### 1.3 Where the Overlord design already stands

The Overlord design settles how the Overlord answers a question. It is **held** for the Overlord first, and only when the
server's checks say it may settle the question alone (§6.7). A question that has already reached you is yours: the
answer door refuses it with `operator-has-it`, and the Overlord may only attach a brief. You can always answer yourself,
and "You decide" (§6.6, H8) picks its recommendation for you once the recommendation is on screen.

That design leaves one gap, and it is the gap you named. Nothing lets you hand back a question that has already reached
you, before the Overlord has said anything, and say "you rule on this". A delegation fills that gap. It is the one
operator act that lifts `operator-has-it` for one row at one revision.

## 2. Delegating one item: "Let the Overlord rule"

This section says what the tap is, what it can and cannot move, what the Overlord rules from and records, what happens
when it will not rule, and how a task (a `do` item) differs.

### 2.1 What the tap is

**A delegation is your one-shot cover for one row at one revision.** Tapping "Let the Overlord rule" writes one
`item_delegations` row (section 6.2). It holds the row, its revision, your device's actor and a deadline. The server hands
the row to the Overlord through its inbox. The Overlord then rules through its answer door, or hands it back through
`/escalate` with a reason.

It sits beside the existing marks and powers like this:

| | What it says | Grants anything? | Who answers | Lasts |
|---|---|---|---|---|
| "The Overlord could answer this" (could-answer) | A training label: this kind of question could be its | No. Unchanged by this spec | You | Kept as a record |
| "I'm not sure of my answer" (unsure) | A label on your own answer | No | You | Kept as a record |
| "You decide" (designed, §6.6) | Pick the recommendation shown | It is your answer | You, by picking theirs | One row |
| **"Let the Overlord rule" (new)** | **You rule on this one, now** | **Yes, for this row at this revision only** | **The Overlord, or it comes back** | **Until ruled, returned, taken back or the deadline** |
| A grant (designed, §7.2) | One effect, one programme, standing | Yes, after a shadow period | The Overlord, on held rows | 30 days |
| The autonomy rung (designed, §7.5.1) | Every answer off the critical list | Yes, standing | The Overlord, on held rows | Until lowered or latched |

*Table 2a. The tap beside what exists or is designed. Only the tap is both explicit and scoped to one row.*

- **The tap does not tick the could-answer mark.** A delegation is its own record. The operator model may later learn
  from delegations as a separate source (Later). Marks keep their meaning (out of scope for this spec).
- **It is a new cover kind, `delegation`.** It joins `COVER_KINDS` and `CLASS_COVERS` in `shared/overlord.ts`, and a new
  authority kind, `delegation`, joins `ACT_AUTHORITY_KINDS`. So `overlordMayAct` decides it, beside the other covers, and
  the act row records `authority: delegation:<id>`. No second decider is built.
- **It behaves like a command, not like a grant.** A command already skips the evidence floor and `askOrAct` (§7.1),
  because you asked for the act. A delegation does the same. You asked for a ruling, so asking you again is never "cheaper",
  and the Overlord rules on the evidence it has. It still states its confidence, and the console shows it.
- **It is the operator's ruling for that item.** Design C19 says an Overlord answer is "a call, not a ruling, unless a
  grant, a command or the `autonomous` rung's cover stands behind it". A delegation stands behind it. So a coordinator may
  cite a delegated ruling as yours where the decision procedure needs your ruling, such as a spec approval, by its act id
  through the act read, as C19 already allows for a grant.

### 2.2 The flow

```mermaid
sequenceDiagram
  participant P as Operator
  participant S as Server
  participant O as Overlord
  participant C as Coordinator
  P->>S: Let the Overlord rule (item 812, revision 3)
  S->>S: delegable? ready? write the delegation
  S->>O: inbox row "delegation", one wake mail
  alt it rules
    O->>S: answer: option, classes it sees, ids, confidence
    S->>S: overlordMayAct, cover delegation 41
    S->>C: system mail from overlord, ruled by delegation 41
    S->>P: row shows "Ruled by the Overlord: B", with Overturn
  else it hands back
    O->>S: escalate: reason word, one line, its lean
    S->>P: row shows "Back from the Overlord", with the reason
  else the deadline passes, or it is not ready
    S->>P: row shows "Back from the Overlord: timed out"
  end
```
*Figure 1. One delegated item. Every path ends in a ruling you can overturn, or the item back on your list with its
reason. Nothing is typed into any pane: the server queues one wake mail through the product's mail lane.*

```mermaid
stateDiagram-v2
  [*] --> queued: tap, or a batch member
  queued --> handed: the server hands it over
  queued --> withdrawn: Take back, or Stop
  queued --> returned: not ready, row moved
  handed --> ruled: its answer is accepted
  handed --> returned: it hands back, timed out, not ready, refused, row moved
  handed --> withdrawn: Take back, or you answer first
  queued --> skipped: a batch member it may not take
  ruled --> [*]
  returned --> [*]
  withdrawn --> [*]
  skipped --> [*]
```
*Figure 2. A delegation's states, one closed list in L0. `ruled`, `returned`, `withdrawn` and `skipped` are terminal.
A single tap starts at `queued` and is handed at once when the Overlord is ready.*

### 2.3 What one tap can and cannot move

The server reads the row's effective class (design §6.7: the coordinator's statement, the floor by kind, every class
member its lineage reached, and the Overlord's own statement). Each member must be covered. A delegation covers some
members and never others.

| Class | Covered by one tap? | Why |
|---|---|---|
| none | Yes | A routine answer. The Overlord may already settle these alone at `full` |
| O3, goals, scope or definition of done: approving a spec, widening scope | Yes | You read the item and chose to hand it over. It is a decision, not an act |
| O3, a change to a goal or the definition of done (`change-goal`, `approve-dod`, `accept-limit`) | **Your choice (Q1).** Recommended: yes | You read it. Direction stays yours because you chose to delegate this one. "Rule them all!" never covers these (section 3.2) |
| O5, a fact only you hold (a `value` item) | Only through `state-a-fact` | It cannot know a fact you have not stated. With a stated entry resting on your own message, it answers with your words. Otherwise the item comes back, `only-you-know`, naming what it needs |
| O7, a costly preference that cannot be inferred; O8, a choice you reserved (#4002, approved 2026-12-02) | **Your choice (Q2).** Recommended: yes, for one tap only | Your tap is you making the choice: choosing to let it pick. For O8 the tap also releases your reservation for this item, and the act row records that. No grant, rung or batch ever covers either |
| `unknown`, no class stated | **Your choice (Q3).** Recommended: yes, when the Overlord states the classes it sees and none of them is on the never list | Until #4002's class column lands, every item reads `unknown`. Without this, a tap would hand almost every item back |
| O1, irreversible or outward-facing | **Never** | Stays physically yours |
| O2, spend beyond plan | **Never** | Stays physically yours |
| O4, credentials and access (secrets, accounts, sign-ins) | **Never** | Stays physically yours |
| O6, overriding a person | **Never** | It overrules someone else's word |
| any effect whose reversibility is `irreversible` | **Never** | The version-1 rule (design §7.3): no irreversible effect passes an Overlord door |

*Table 2b. What one tap covers. "Never" rows match the operator-only list's hard core (design §7.3, R1). Covering
`unknown` adds one rule: the Overlord must state the classes it sees (`class-unstated` otherwise), and its statement only
adds members, so a stated O2 makes the answer `operator-only`.*

**Some rows have no control at all**, because nothing the Overlord could do would answer them:
- a `secret` item: a secret never reaches a session (O4);
- an item with an `action`, such as end a run, end a programme, release a review, an untrusted build, or a Linear act: the
  answer is an act on a run or a programme through its own door, not an option. These stay yours in version 1 (Later);
- a parked permission prompt: the approvals lane keeps its own keys and rules;
- a usage-limit row: choosing to wait or move an account is O4;
- a review-cap row: lifting a cap is its own act kind (R22);
- a label card ("Help the Overlord learn"): it must never label its own training data;
- a row you marked "Ask me", once that mark exists (design C81). Untick it first, which takes the step-up.

**What else must hold.** The tap is refused, with the word shown on the row, unless:
- the server advertises `overlord-delegate-v1` and a designation is bound;
- the effective rung is `advise` or higher. A command already works at `advise`, and a delegation is as explicit as a
  command. At `chat` or `off` (Pause, a latch, a 95% load line, `degraded`) it is refused `rung`;
- readiness reads `ready` (`not-ready:<word>` otherwise);
- the server's isolation word is not `shared-user`. A command is refused there (§7.4), and a delegation is the same
  kind of authority (`server-not-isolated`);
- sign-in is armed. A delegation widens authority, so it asks the account gate and refuses `auth-off` while sign-in is
  dark, as ratifying goals does. A single tap takes no step-up (Q7 covers the batch).

### 2.4 Which rows get the control

| Row on Waiting on you | Control | What the Overlord can do |
|---|---|---|
| `decide` item, no action | "Let the Overlord rule" | Pick one of the options, or write its own answer when the item allows one |
| `value` item | "Let the Overlord rule" | `state-a-fact` from a stated entry, or hand it back `only-you-know` |
| A session's question (an ask) | "Let the Overlord rule" | Press one option in the dialog. No free text ever reaches a child |
| `do` item (a task) | **Your choice (Q4).** Recommended: "Ask for another way" | It cannot do your act. It may ask the coordinator for a path that needs no act of yours (section 2.7) |
| `secret`, action items, approvals, limits, review caps, label cards, "Ask me" rows | none | Section 2.3 |

*Table 2c. The control on each row.*

### 2.5 What the Overlord rules from, and what it records

It follows the design's procedure (C18), with the server's two checks lifted by the delegation:
1. **Class and effect.** It states the classes it sees. A member the delegation cannot cover sends the item back,
   `operator-only:<member>`.
2. **Goals and rulings.** The programme's ratified goals version, its definition of done, the ledger and your recorded
   rulings.
3. **Precedents.** The nearest settled questions, with any that went wrong marked.
4. **Your model.** The five best entries for this question, from the private store.
5. **The item itself.** The coordinator's options, its recommendation and why, the brief if one is attached, and the
   item's history.

Its answer records:
- the option (an index into the item's options), or its own answer where the item allows free text;
- the classes it sees and the ids it rests on (the evidence class is derived by the server, as today);
- **its confidence**: a stated probability that the pick will hold up, recorded and scored (§9.5). The console shows it
  beside the cell's measured record ("too few to judge" under 10 cases), never instead of it;
- up to three reasons, each marked measured or judged;
- a sealed outcome test, so the ruling is scored by how it turned out (§6.9).

The act row is an `answer-item` (or `answer-ask`) act with `authority: delegation:<id>`. In "Calls made for you" it shows
under its own heading, "Ruled for you", with Overturn beside it.

**Staging.** An O3 answer under a grant or the rung is staged behind a ten-minute veto window while identity is
attribution (§7.2, H26). A delegated O3 ruling is **not** staged (author's call): you asked for it, so you see it at once
with Overturn, and a veto window would only delay the ruling you asked for.

### 2.6 When it will not or cannot rule

A delegation always ends. If it does not end in a ruling, the item comes back to your list with a pill, "Back from the
Overlord", and one line saying why. The reasons are one closed list in L0 (`DELEGATION_RETURN_REASONS`):

| Reason word | Who decides it | What you see |
|---|---|---|
| `operator-only:<member>` | the Overlord or the decider | "Spending is yours" (or the class in plain words) |
| `only-you-know` | the Overlord | "Only you know this: <what it needs>" |
| `needs-your-direction` | the Overlord | "This turns on direction you have not set: <the question in one line>" |
| `options-do-not-fit` | the Overlord | "None of the options serves the goal. It would want: <one line>" |
| `refused:<word>` | the decider | The decider's word in plain words, such as "your sign-in identity is not strong enough" |
| `not-ready:<word>` | the server | "The Overlord is <readiness sentence>" |
| `timed-out` | the server | "It did not rule within 20 minutes" |
| `row-moved` | the server | "The coordinator changed or withdrew this item" |

*Table 2d. Why an item comes back. Each return carries the Overlord's lean when it has one (its option and confidence),
attached as a brief, so the work it did is not lost.*

- **Low confidence is not a reason.** When you delegate, it rules with its best pick and says how sure it is. A Setting
  to send back rulings below a confidence line can come later.
- **The deadline is set once.** 20 minutes from the hand-over (author's call). Nothing extends it.
- **You answering first wins.** If you answer an item while it is with the Overlord, the delegation ends `withdrawn`, and
  a late answer from the Overlord is refused with the row's new revision. If its answer landed first, your answer is the
  design's correction (§6.7): `overturned` if you saw its ruling, `superseded` if you did not.
- **Take back.** While the item is `queued` or `handed`, "Take back" ends it `withdrawn`. Taking back narrows authority,
  so it needs no step-up and works while sign-in is dark.

### 2.7 A task (a `do` item)

The Overlord cannot do your act: it has no shell and does no execution (R12), and a task's tick records your own act.
Two options:
- **No control on tasks.** Simple, and it says plainly that tasks are yours.
- **"Ask for another way" (recommended, Q4).** The Overlord relays to the coordinator as an outcome: "find a way to reach
  this item's goal that does not need the operator's act". It never suggests loosening a rule, the sandbox or an approval
  (the collaboration design's N7). The item stays on your list, marked "The Overlord asked for another way". The
  coordinator withdraws it if it finds one. If none exists, the item comes back `no-other-way`, with what you still need
  to do in one line. "Rule them all!" never includes tasks.

### 2.8 Undoing a ruling

An overturn goes through the one correction door (`POST /api/digest/correct`, the `overlord-act` kind, design §10.3). It
mails the coordinator what to undo. What it can still undo is measured when you ask (`overturnableNow`). A ruling the
coordinator has already acted on is compensable: the correction asks it to undo, it does not roll back by itself. An
answered ask is the same: the child went on at once, so an overturn sends the coordinator a correction.

An overturn of a delegated ruling counts like any overturn. It is a miss in the cell's record, it counts toward the
three-in-24-hours latch, and it latches autonomy mode down to `full` while that rung is yours (§7.5.1).

## 3. "Rule them all!"

This section says which items the button covers, the warning you see, the confirmation, the pace and order, what happens
when the Overlord is busy or down, and what you see after.

### 3.1 Which items: what the list shows

**Your choice (Q5).** Recommended: **the items the programme rail shows**. With "All programmes" selected, that is every
programme. With one programme selected, it is that programme only. The button's count says how many it will try, so
there is no surprise. The pills are counts, not filters, so they do not narrow it.

The alternative, always every programme whatever the rail shows, is simpler to describe but rules on items you are not
looking at.

### 3.2 What it covers: less than one tap

A batch is a delegation for each member, made in one act, but you have not read each item. So it covers less.

| | One tap | "Rule them all!" |
|---|---|---|
| Class none, approving a spec, widening scope | Yes | Yes |
| Goal and definition-of-done changes | Q1 (recommended yes) | **No**, comes back (recommended, Q6) |
| O7, O8 | Q2 (recommended yes) | **No**, skipped |
| `unknown`, with the Overlord's stated classes | Q3 (recommended yes) | Yes, same rule |
| `value` items | Yes, through `state-a-fact` | Yes, through `state-a-fact` |
| Session questions (asks) | Yes | Yes |
| Tasks | "Ask for another way" (Q4) | **No**, skipped |
| Never-list classes, secrets, action items, approvals, limits, review caps, labels, "Ask me" | No | No |
| Items already with the Overlord | n/a | Skipped, not handed twice |

*Table 3a. One tap against the batch. **Your choice (Q6).** Recommended: the batch never covers a change to a goal or the
definition of done, or O7 and O8, because those are the "higher-level stuff" you keep (R21) and you have not read them.
The alternative is that the batch covers exactly what one tap does, with the warning saying so.*

Items the batch skips are listed in the confirmation sheet with their reason, and stay on your list untouched.

### 3.3 The warning, word for word

The button opens a sheet in the page. The text below is the proposal (Q8). The numbers and lists are filled in by the
server from what it will try.

> **Let the Overlord rule on 9 items?**
>
> The Overlord will rule on the 9 items below, one at a time. It rules from each item's options and the coordinator's
> recommendation, your programmes' goals, your past rulings, and what it knows of how you decide.
>
> - **Each ruling is sent at once,** to the coordinator that asked, as your answer. It is marked as the Overlord's, with
>   how sure it was.
> - **You can overturn any ruling afterwards.** An overturn sends the coordinator a correction. Work already done on a
>   ruling is not undone by itself, and an answer to a session's question cannot be taken back from that session.
> - **It hands back what only you can decide:** spending, secrets, accounts and sign-ins, anything public or that cannot
>   be undone, changes to a programme's goals, and choices you reserved. Those come back to this list with the reason.
> - **3 items are not included:** 2 tasks only you can do, and 1 secret. They stay on your list.
>
> You can stop at any time. Items it has not ruled on yet come back to you.
>
> [ Cancel ]   [ Rule them all (9) ]

- **Cancel is the default.** It has the focus when the sheet opens, and Escape cancels.
- **The members are listed** under the text, collapsed to their titles on a phone, each with its programme.
- **The count is measured at confirm.** The server re-reads the members when you confirm. If the list changed, the sheet
  says so ("2 items changed since you opened this") and shows the new count before it starts.

### 3.4 Confirmation

**Your choice (Q7).** Recommended: the batch asks the account gate's step-up ("Confirm it's you") after "Rule them all",
and a single tap does not. A batch hands over many decisions unread, which is a widening of the kind the step-up exists
for. Stop needs no step-up, because it only narrows.

### 3.5 Pace and order

- **One at a time.** The server hands the next member only when the one before has ended. The Overlord's thread
  deliberates one item per turn, so handing several at once would only queue them in its head, where a restart loses
  them. Each member's 20-minute deadline starts when it is handed, not when the batch starts.
- **Order:** blocking first, then needed soon, then later, each oldest first: the list's own order. When the design's
  `decisionRank` exists (§6.6) the batch reads it instead. Its order is the same at the top.
- **Behind your chat.** A delegation rides the inbox's `deadline` band, after the `probe` and `operator` bands. A message
  you type to the Overlord mid-batch is read first, and the current member's deadline keeps running.
- **The pace is the lane's.** A row in the existing lane schedule (no new poller) hands the next member, returns members
  past their deadline, and applies the readiness rules below.

### 3.6 When the Overlord is busy, down or paused

| The Overlord is | Before the batch | During the batch |
|---|---|---|
| `ready` | The button works | Members are handed one at a time |
| Mid-turn, talking with you | The button works | The wake mail is idle-gated. The member waits for the turn to end, inside its deadline |
| `renewing` or `restarting` | The button is off, with the readiness sentence | No new member is handed. The current one keeps its deadline. If the word lasts past 30 minutes, the rest come back `not-ready:<word>` |
| `saturated` or `unproved` | The button is off | As above |
| `absent`, `off`, `dead`, `stranded`, `dialog-open`, `wedged`, `deaf`, `degraded` | The button is off | Everything not yet ruled comes back at once, `not-ready:<word>`, in one grouped push |
| Paused (rung `chat`), or the rung falls below `advise` | The button is off | Everything not yet ruled comes back, `refused:rung` |

*Table 3b. Readiness and the batch. This mirrors the design's retention table (Table 6.7c), so the hold tier and the
batch read one decider, `delegationRetention`, built here first and read by holds when wave W3 arrives.*

### 3.7 What you see after

A summary card sits at the top of Waiting on you until you dismiss it. It is also a line in the feed.

```text
Rule them all · 14:02 to 14:31 · 6 ruled · 2 back to you · 1 stopped · 3 skipped
Ruled for you
  #812  Retry policy for the sync lane    B: exponential, cap 5   sure 0.80  [Overturn]
  #815  Name of the new settings card     A: "Shadow lanes"       sure 0.65  [Overturn]
  ...
Back to you
  #818  Move the nightly run to a paid runner   Spending is yours
  #821  Pick the default theme                  Only you know this: your taste in colour
Skipped
  #823  Rotate the box token     A task only you can do
```

- **A push only when it matters.** If you leave the page, one push says the batch ended, with the counts, through the
  one notice funnel. An item that comes back pushes once on its own only if it is blocking.
- **Every ruled line has Overturn.** The same Overturn as in "Calls made for you".

### 3.8 The coordinators

Each ruling reaches its coordinator as your answer would, through a sibling of `tickMail`. It keeps the subject the
coordinator already reads (`done: item <id>: <title>`), so `items confirm` and `items return` work unchanged:

```text
From: overlord
Subject: done: item 812: Retry policy for the sync lane
The Overlord ruled item 812 (decide) of programme p for the operator, who delegated it (delegation 41).
The ruling: B, exponential, cap 5.
Authority: delegation 41, the operator's ruling for this item. Cite it by act 9034 through the act read.
Re-measure before you confirm; return it with what you found if it does not hold.
```

The item moves `open` to `checking` by a new move in the item transition table, actor `overlord` (design C19, E2). The
continuity reader that collects your rulings from tick mail reads this one too, marked as the Overlord's by delegation.

## 4. Naming your character

This section says where you name your character, how the die works, the names it rolls, where the name is kept and who
reads it, and how you change it.

### 4.1 Where "setup" is

The console has no setup flow. The one moment that works as setup is **starting the Overlord** (Settings, The Overlord,
Designation, "Start the Overlord"). Naming goes in three places, one component in each:

| Place | When | Recommended? |
|---|---|---|
| The Start flow: a step "Name your Overlord" after the character choice, before Start | Every new start | Yes |
| A one-time card on the Throne Room, "Meet your Overlord", while a designation is bound and no name was ever chosen | Installs started before this ships | Yes |
| Settings, Appearance, the Character card: the name field under the two characters | Any time | Yes, this is where it is changed |

*Table 4a. **Your choice (Q9).** Recommended: all three. A new first-run wizard is the alternative. It would be a whole
flow for one field, and the console has nothing else to set up yet.*

### 4.2 The die

```text
 Name your Overlord
 ┌──────────────────────────────────────┐  ┌─────┐
 │ Morvael, Warden of Main              │  │  ⚄  │  Roll a name
 └──────────────────────────────────────┘  └─────┘
  Rolled for the Dark Lord. Type over it to choose your own.
```

- **A die button** beside the name field, labelled "Roll a name" for screen readers. Each roll picks a name and a title
  from the chosen character's lists, never the name already in the field. The die tumbles for 300 ms, and not at all with
  reduced motion.
- **The field is plain text.** You can edit what was rolled, or type your own. Empty means no name, and the console uses
  the character's label ("The Dark Lord").
- **The roll is pure.** One L1 function, `rollName(character, current, chance)`, through the chance port the design
  already has (§3.6). Tests seed it.

### 4.3 The names

Each character has its own list, because a dark lord's name on the Orb would read wrong (Q10, recommended). A roll joins
one name and one title: a title starting with "the" follows a space, and any other follows a comma.

Every name below was composed for this spec. None is meant to be a character or name from any book, film or game. The
build checks each one by hand against a web search and drops any that turns out to be one (Q11).

**The Dark Lord: names**

| | | | | |
|---|---|---|---|---|
| Vorthane | Skarvex | Morvael | Ombrith | Draxholm |
| Velkarth | Thrennos | Azkorr | Kastrel | Sablethorn |
| Vashkar | Zerethul | Corvath | Belmorne | Gloamrick |
| Myrrkhan | Quorvane | Stygorn | Varnoch | Kelvorax |
| Draemir | Wrathmere | Sorvenna | Nyxhal | Grevane |
| Obsidrel | Ixtrebor | Malgren | Duskarion | Thornevar |

*Table 4b. Thirty names for the Dark Lord.*

**The Dark Lord: titles**

| | | |
|---|---|---|
| Warden of Main | the Unrebased | of the Long Ledger |
| Keeper of the Landing Line | the Unblinking | Lord of the Merge Queue |
| the Patient | Breaker of Stalls | of the Seven Pools |
| Master of Waves | the Thrice-Reviewed | Sealer of Predictions |
| the Green-Checked | Who Never Sleeps | the Unhurried |
| Shepherd of Sessions | of the Quiet Fleet | the Final Word |

*Table 4c. Eighteen titles, themed on the work it rules: 540 names in all.*

**The Orb: names**

| | | | | |
|---|---|---|---|---|
| Lumirel | Caelith | Veyra | Iolenne | Sefrael |
| Aurivane | Pellara | Ondrix | Quessa | Lorivel |
| Seravo | Ithrel | Calumen | Nivaline | Orrasin |
| Thessarine | Vireen | Elvanne | Solvenne | Meridane |

*Table 4d. Twenty names for the Orb.*

**The Orb: titles**

| | | |
|---|---|---|
| the All-Seeing | Who Watches the Queue | the Lucent |
| of the Steady Glow | Keeper of the Green Check | the Unclouded |
| Light of the Fleet | the Even-Tempered | of the Clear Horizon |
| Reader of Ledgers | the Ever-Lit | Who Counts the Waves |

*Table 4e. Twelve titles for the Orb: 240 names in all.*

### 4.4 Where the name is kept, and who reads it

- **One server row per character**, in a new table `face_names` (character, name, updatedAt, actor), beside
  `face_settings`. A table keyed by character, not a column per character, so a third character is a row. One writer,
  `setFaceName`. The name follows you to every device, like the character choice. The device copy in
  `pwa/src/lib/character.ts` gains the name for first paint and offline, under the same rules.
- **The door is the face door, widened.** `POST /api/face` accepts `{name: {character, value}}` beside `{character}`, and
  `GET /api/face` answers `names`. Both fields are additive. Same gate as today: session-gated, no box token, no
  step-up (a name grants nothing).
- **The name is checked once, in L0.** `shared/face.ts#parseCharacterName`: trimmed, 1 to 40 characters, letters of any
  script, digits, spaces, apostrophes, hyphens, commas and full stops. An empty value clears it.
- **Qho reads it.**

| Reader | What it does with the name |
|---|---|
| The console, where the Overlord speaks | The chat's sender, the readiness line ("Morvael is ready"), the Throne Room's heading, "Ruled by Morvael" in Waiting on you, the character's accessible name |
| The console, controls and warnings | Keep "the Overlord" (author's call): a control reads the same for everyone, and in docs |
| The Overlord session | Its card carries the name as one quoted field, so it can sign its chat messages. It is data, never an instruction |
| Coordinators, mail, act rows, logs, ids | Never. They keep `overlord`. A name is a costume, not an identity |

*Table 4f. The name's readers.*

### 4.5 Changing it

In Settings, Appearance, the Character card: the name field and the die sit under the two characters. Switching
character keeps each one's name, so switching back brings the old name back. The Overlord's card picks up a change at its
next turn. No renewal is needed.

## 5. The console

This section places each control at phone and desktop widths, in both skins, and lists their states.

### 5.1 Desktop (Instrument, and Refined at 900 px and up)

```text
┌ Waiting on you ─────────────────────── Morvael is ready ─────────── [ ⚔ Rule them all! (9) ] ┐
│ 3 blocking now · 4 needed soon · 1 being checked · 1 came back                               │
├───────────────┬──────────────────────────────────────────────────────────────────────────────┤
│ All programmes│ Decide  #812  Retry policy for the sync lane   Blocking                      │
│ programme-a   │   [ ] The Overlord could answer this  [ ] I'm not sure    [ Let the Overlord rule ]│
│ programme-b   │ Decide  #815  Name of the new settings card   Needed soon                    │
│               │   With the Overlord since 14:03 · 17 min left                  [ Take back ]  │
│               │ Do      #823  Rotate the box token                                           │
│               │                                               [ Ask for another way ]        │
└───────────────┴──────────────────────────────────────────────────────────────────────────────┘
```
*Mockup 1. The button sits at the right end of the header row, after the readiness line. The row control sits in the
row's controls area (`.wl-acts`), after the mark boxes, never inside the row's button.*

### 5.2 Phone (Refined, under 640 px)

```text
┌──────────────────────────────┐
│ Waiting on you          [⚔ 9]│
│ Morvael is ready             │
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
*Mockup 2. On a phone the button shrinks to its icon and count, with "Rule them all!" as its accessible name, and the
row's controls drop to their own line, as they do today below 640 px. The sheet of section 3.3 opens full height.*

### 5.3 States

| Control | State | What it shows |
|---|---|---|
| Rule them all! | idle | "Rule them all! (9)", enabled |
| | nothing to rule | Hidden when the count is zero |
| | unavailable | Shown off, with the reason on hover or long press: the readiness sentence, `rung`, `server-not-isolated` or "Sign in to delegate" |
| | confirming | The sheet (section 3.3), then the step-up |
| | running | "Ruling 4 of 9 · Stop" in place of the button, with a thin progress bar under the header |
| | partly done | The summary card, with "1 stopped" or "2 back to you" counts |
| | done | The summary card, until dismissed |
| A row | delegable | "Let the Overlord rule" |
| | with the Overlord | "With the Overlord since 14:03 · 17 min left · Take back", and in a batch "Queued, 3rd" |
| | ruled | "Ruled by Morvael: B · sure 0.80 · Overturn", until the coordinator confirms |
| | came back | The pill "Back from the Overlord" and the reason line, until you answer |
| | not delegable | No control. The item page says why in one line |

*Table 5a. States. In both skins the controls are the existing door family's buttons. Refined spaces them for touch.
Instrument keeps them on the row's line. Both actions also join the command palette (`command/registry.ts`), and take
a key only where the registry has one free.*

### 5.4 Both skins and both themes

A skin varies density and structure, never colour (`ui/src/styles/skins.ts`). The button uses the existing primary door
style with the attention tone, so it reads in every palette, light and dark. The pills for "With the Overlord" and "Back
from the Overlord" use the `checking` and `bounced` tones the summary already has. Neither adds a colour, so the contrast
gate's existing rules hold.

## 6. Server and data

This section names the doors, the store, the events and what the Overlord receives, with each failure contract. Every
operator door is session-gated. No door types into a pane.

### 6.1 Doors

| Door | Caller | Gate | What it does | Refusals |
|---|---|---|---|---|
| `POST /api/delegations` | the operator | session, the account gate, no step-up | Delegate one row: `{kind: 'item' or 'ask', id, revision, mode: 'rule' or 'another-way'}` | `auth-off`, `not-delegable:<why>`, `already-delegated`, `row-moved`, `rung`, `not-ready:<word>`, `server-not-isolated`, `unavailable` |
| `POST /api/delegations/:id/withdraw` | the operator | session, works while sign-in is dark | Take back. Narrows only | `already-ended`, `unknown-delegation` |
| `POST /api/rule-all` | the operator | session, the account gate, step-up (Q7) | Start a batch: `{programme or null, shown: [{kind, id, revision}]}`. The server re-derives members and skips | `auth-off`, `step-up`, `batch-running`, `list-changed` (with the new count), `rung`, `not-ready:<word>`, `server-not-isolated`, `nothing-to-rule` |
| `POST /api/rule-all/:id/stop` | the operator | session, works while sign-in is dark | Stop. Queued members end `withdrawn` | `already-ended` |
| `GET /api/waiting` | the operator | as today | Gains `delegation` on each item and ask view, and `ruleAll` for a running or undismissed batch. Additive | as today |
| `POST /api/overlord/items/:id/answer`, `/questions/:id/answer` (design E2) | the Overlord | box token, the Overlord gate, the fence | Gains a delegation arm: `{delegationId, revision, option, classes, ids, confidence, reasons, outcomeTest}` | the decider's words, `revision-stale`, `delegation-ended` |
| `/escalate` beside each (design E2) | the Overlord | as above | Gains a delegation arm: `{delegationId, reason, detail, lean}`. This is the hand-back. No second return door | `bad-reason`, `delegation-ended` |
| `POST /api/face` | the operator | as today | Gains `{name: {character, value}}` | `bad-request` with `name` |

*Table 6a. Doors. The new operator doors join a hand-kept list in the box-token census (`DELEGATION_DOORS`), checked
against their source file in both directions, as every lane source is. The Overlord's arms ride E2's doors, so the
Overlord's door table grows by none.*

**One capability word, `overlord-delegate-v1`**, advertised only when the answer doors' delegation arm is live. An older
console with no such word shows no control. An older server refuses the doors with 404, which the console reads as "not
supported", never as a refusal of the row.

### 6.2 Store

| Table | Holds | One writer |
|---|---|---|
| `item_delegations` | id, rowKind (`item` or `ask`), rowId, rowRevision, batchId or null, mode, state (Figure 2), reason and detail, actId when ruled, handedAt, deadlineAt, settledAt, actor, at | `delegationStore.ts#writeDelegation`, through one transition table in L0 (`DELEGATION_TRANSITIONS`, like `ITEM_TRANSITIONS`) |
| `rule_all_batches` | id, programme or null, actor, startedAt, endedAt, state (`running`, `done`, `stopped`), dismissedAt | the same store. Members and their skips are delegation rows with `batchId`, so counts are derived, never stored |
| `face_names` | character, name, updatedAt, actor | `CoordStore.setFaceName` |

*Table 6b. Three tables, each with one writer.*

- **The authority journal records each delegation** (design §7.6): its start and its end. So a restore of `coord.db`
  alone never revives an open delegation. On Confirm the restore, any delegation the journal shows open ends
  `returned`, `not-ready:restored`. No new journal is added.
- **Item history.** `operator_item_events` gains the moves `delegate`, `take-back`, `came-back` and the Overlord's
  `answer` (actor `overlord`). The item's revision moves with each, so a stale tap is decided as today.
- **The feed** gets one line per delegation start, ruling and return, and one per batch start and end.

### 6.3 What the Overlord receives

- **An inbox row of a new kind, `delegation`**, in the `deadline` band. Its packet is the item or ask as you see it: title,
  why, how, options, the coordinator's recommendation and why, the needed-by level, the item's history, the goals version
  id, the delegation id, its revision, its mode and its deadline. Text the coordinator wrote is fenced as content (design
  §3.8): it informs and never instructs.
- **One wake mail**, coalesced by the existing `overlordInboxWake.ts` lane. The mail lane delivers it when the session is
  idle. The server types nothing itself.
- **Its skill gains one clause** (the `ccrc-overlord` skill, pinned verbatim by its test): "A delegated item is the
  operator's request for your ruling: rule it with your best pick and state how sure you are, or hand it back with one
  reason word from the list; never leave it to the deadline."

### 6.4 Failure contracts

- **Every delegation ends** (invariant D1). It ends `ruled`, `returned`, `withdrawn` or `skipped`. The lane returns a
  handed row past its deadline within one sweep (`timed-out`).
- **A return never hides a row** (D2). A returned or withdrawn delegation leaves its row on Waiting on you, with its
  reason, at its current state.
- **One live delegation per row, one handed member per batch** (D3). The doors refuse `already-delegated`. The lane
  hands a member only when no other member of its batch is `handed`.
- **The never list holds** (D4). A property test pins that the `delegation` cover never covers O1, O2, O4, O6, an
  irreversible effect, a `secret` item or an "Ask me" row, and that adding a class never turns a refusal into an allow.
- **The revision binds** (D5). An answer whose revision is not the delegation's is refused `revision-stale` and changes
  nothing.
- **A restore never revives** (D6), above.
- **An unread fact is its own word.** A row whose class, readiness or rung cannot be read is refused `unmeasured`, never
  delegated, as `overlordMayAct` already answers.

## 7. Risks, and the build

### 7.1 Risks

| Risk | What guards it |
|---|---|
| You hand over everything and stop overseeing | Delegated rulings count toward supervision debt and the weekly check's spot-checks, as any unseen answer does (design §9.6). A batch's rulings are `glanced` at most, never agreement |
| An `unknown` item hides a spend or a secret | The Overlord must state the classes it sees. A stated never-list member sends it back. Once #4002's class column lands, the coordinator states the class first |
| A ruling is wrong and work moves on it at once | Each ruling is compensable and overturnable, scored by its outcome, and an overturn latches what it should. The batch covers less than one tap |
| The Overlord goes down mid-batch | Table 3b: members come back at once, with the reason, in one grouped push |
| A forged caller rules in the Overlord's name, since identity is attribution | The fence (term, generation, act key) and the revision bind each answer. The summary shows every ruling at once with Overturn. Staging stays for grants and the rung |
| The name carries an instruction into the Overlord's card | A 40-character field of letters and marks, quoted as data, read by nothing that decides |
| A rolled name turns out to be someone else's character | The hand check at build (Q11), and the field is editable |
| The answer doors do not exist yet (the Overlord programme's wave W3) | The build order below builds the delegation arm first |

*Table 7a. Risks.*

### 7.2 The build, in pull requests

```mermaid
flowchart LR
  A["PR 1<br/>Naming"] --> E["PR 5<br/>Rule them all!"]
  B["PR 2<br/>Delegation core, server"] --> C["PR 3<br/>Console: one tap"]
  C --> D["PR 4<br/>Session questions"]
  D --> E
  C --> F["PR 6<br/>Ask for another way"]
```
*Figure 3. The order. PR 1 can ship first and alone. PR 2 to PR 5 are one line. PR 6 waits on Q4.*

| PR | What | Depends on |
|---|---|---|
| 1. Naming | `face_names`, the widened face door, `parseCharacterName`, the name lists and `rollName` in L0 and L1, the field and die in Settings, the Start flow step, the Throne Room card, the speaker labels, the name on the Overlord's card | nothing |
| 2. Delegation core | The L0 vocabulary (cover kind, authority kind, states, transitions, return reasons, the delegable predicate), `item_delegations`, the journal records, the two operator doors, the lane row, the inbox kind, E2's item answer door and `/escalate` with their delegation arms (held rows join them in wave W3), `overlordTickMail`, the item move, the skill clause, the capability word | Wave W2's acts and inbox (merged) |
| 3. Console, one tap | The row control, the item page control, the row states, Take back, the "Ruled for you" heading and its Overturn | PR 2 |
| 4. Session questions | E2's question answer door with the delegation arm, the control on question rows | PR 3 |
| 5. Rule them all! | `rule_all_batches`, its two doors, the step-up, the header button, the sheet, progress, Stop, the summary card, the batch push | PR 4 |
| 6. Ask for another way | The `another-way` mode through the relay door, `no-other-way` | PR 3, and only if Q4 is yes |

*Table 7b. Six pull requests. No shadow stage (author's call): every act here is your own tap, and Pause, the rung and
Take back stop it. Ask if you want one.*

## 8. Testing and proof

- **The decider.** Property tests on `overlordMayAct` with the `delegation` cover: each never-list member is refused in
  each combination, adding a class never turns a refusal into an allow, and the batch's narrower set is the one-tap set
  less Q6's rows. Each guard ships with a test that goes red when the guard is removed (the mutation tool, per guard).
- **The states.** Every state of Figure 2 is reached and every terminal state is final, from the transition table.
- **The deadline and the lane.** A fake clock: a handed row past its deadline is returned within one sweep, and a batch
  hands the next member only after the one before ends.
- **Readiness.** Each row of Table 3b, before and during a batch.
- **The restore.** A `coord.db` restored from before a delegation's end does not revive it after Confirm.
- **The mail.** The coordinator's mail keeps the subject `items confirm` and `items return` read, and says `overlord`.
- **The console.** Each state of Table 5a in both skins, light and dark, at phone and desktop widths. The browser suite
  runs in the merge queue.
- **The names.** `parseCharacterName`'s edges, `rollName` never repeating the current name, and the lists' sizes.

## 9. Promise delta

This spec ships no behaviour, so it changes no Promise. The build pull requests carry any change.

```promise-delta
none - a design spec that ships no behaviour; the build pull requests of section 7.2 carry any Promise change
```

## Words used here

- **Delegation:** your tap that lets the Overlord rule on one item, as it stands when you tapped.
- **Cover:** what makes a class member of a question something the Overlord may act on: a grant, a command, an operator
  request, a stated entry, the autonomy rung, or now a delegation.
- **Never list:** O1, O2, O4, O6 and irreversible effects. No tap, grant or rung covers them.
- **Hand back:** the Overlord's return of a delegated item, with one reason word.
- **Ruled for you:** the heading over rulings the Overlord made on your delegation.
- **Batch:** one "Rule them all!", made of one delegation per item it took.

## Where things stand

### Agreed

- The three asks, in your words of 2026-12-02 (section 1.1).
- The design rule: no new dependence on the coding harness (In short).
- Out of scope: building any of it, changing the could-handle mark's meaning, and the rebrand's command names.

### Waiting on you

- **Q1. Goal changes on one tap** (section 2.3): may one tap cover a change to a goal or the definition of done?
  Recommended: yes, because you read the item and chose.
- **Q2. O7 and O8 on one tap** (section 2.3): may one tap cover a costly preference or a choice you reserved? Recommended:
  yes, for one tap only, with the reservation's release recorded. Never for a batch, a grant or the rung.
- **Q3. Items with no class** (section 2.3): may a delegation cover `unknown` when the Overlord states the classes it sees
  and none is on the never list? Recommended: yes. Otherwise almost every item comes back until #4002's class column lands.
- **Q4. Tasks** (section 2.7): no control, or "Ask for another way"? Recommended: "Ask for another way".
- **Q5. What "Rule them all!" covers** (section 3.1): the programme rail's choice, or always every programme?
  Recommended: the rail's choice.
- **Q6. How far the batch reaches** (section 3.2): less than one tap (no goal changes, no O7 or O8, no tasks), or the
  same? Recommended: less.
- **Q7. The step-up** (section 3.4): ask "Confirm it's you" for the batch and not for one tap? Recommended: yes.
- **Q8. The warning's words** (section 3.3): approve them, or change them.
- **Q9. Where naming lives** (section 4.1): the Start flow, a one-time Throne Room card and Settings? Recommended: all
  three, and no new wizard.
- **Q10. A list per character** (section 4.3): its own names for the Orb? Recommended: yes.
- **Q11. The names** (section 4.3): approve the lists. Recommended: approve them, with any name found to be someone else's
  dropped at build.

The author's calls, which you may overrule: no staging for a delegated O3 ruling (2.5), the 20-minute deadline (2.6), the
rung floor `advise` (2.3), one member at a time in the list's order (3.5), controls keep "the Overlord" while speakers use
the name (4.4), and no shadow stage (7.2).

### Later

- Delegating action items (end a run, end a programme, release a review), when the act kinds for those doors are live.
- A Setting that sends back rulings below a confidence line.
- The operator model learning from delegations as a source of its own (the Overlord programme's wave W4).
- `decisionRank` ordering the batch, when it exists (the Overlord programme's wave W3).
- A name list for any third character, as one more set of rows.

---

*Written by Claude for the operator. Diagrams are Mermaid text, unchecked on the rendered page.*
