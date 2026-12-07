# Programme limits: review rounds, follow-up placement, parallel epics and idle runs

**Spec** · 2026-12-07 · Status: Approved by the operator 2026-12-07 · Owner: the operator · Linear: none · Related:
`ccd/coordinator-skill/references/decision-procedure.md` (step 7), `ccd/coordinator-skill/references/wave-lifecycle-4-advance.md`
("Extending a reached review cap"), `ccd/coordinator-skill/references/plan.md`, `server/src/coord/reviewcap.ts`,
`server/src/coord/runStuck.ts`, `server/src/coord/runCloseLane.ts`, `docs/superpowers/specs/2026-11-19-flows-design.md`

## In short

Programmes drift and rarely finish. Measured on 2026-12-07, the causes include review rounds that never stop, review
findings that become tickets instead of being fixed or dropped, and runs left open for weeks. The rules against the
first two already exist as skill prose, and nothing enforces them. This design makes the server enforce four rules on
every programme: **review rounds** (3 as normal, 4 and 5 only with a stated reason, never a 6th), **follow-up
placement** (every review finding is fixed, dropped, or a ticket in an existing epic of the programme, by default the
reviewed run's own, so no leftover hangs outside the plan), **parallel epics** (at most 3 epics with work in flight at once;
a plan may hold any number) and **idle runs** (warned at 5 days without a move, abandoned at 7). The limits are hard:
no session and no single case lifts them. The operator changes a programme's numbers on its screen, and nobody else can.
Everything ships in shadow first, recording what it would refuse, and the operator turns it on with one switch.
**Check:** the numbers in §2.1, the removals in §2.2 and the placement rule in §2.3 (revised 2026-12-07, replacing
the first draft's per-run budget).

## 1. Context

This section says what was measured and what exists today.

**Measured** on 2026-12-07 from `runs list`, `goals show` and `plan show` across the 13 programmes with open runs:

- One work run in another project's programme had **37 review rounds**; another had 7.
- In the `overlord` programme, 390 of 395 tickets sit in one epic that lists no waves. About 210 of them came from
  review findings ("carries"), 172 of those are open, and only 33 are done. Even the oldest fifth of the epic's tickets
  is half open.
- Several runs had not moved for 15 to 42 days while their coordinators were alive and active elsewhere.
- Counted as work in flight, no programme ran more than 3 epics or 4 tickets at once. **Concurrency is not the problem
  today**; the parallel-epic limit is a guardrail.

**What exists** (sourced from `origin/main` at `995a87a78e`):

| Area | Today | Gap |
|---|---|---|
| Review rounds | `REVIEW_ROUND_CAP = 3` (`reviewcap.ts`). At the cap, the open is refused `cap-review-rounds` and the server raises an operator ask. | A coordinator grant adds 3 more rounds, with no limit on grants (D-8125). An operator lift removes the cap for the run. |
| Review prose | Decision procedure step 7 and the Extending rules say: extend only on shrinking majors, otherwise fix one-liners, list the rest as known limits, land. | Prose only. |
| Follow-ups | Every plan ticket names an epic. `plan ticket-add` lets a worker file a `follow-up` into its run's epic; coordinators add tickets to any epic. Step 7 sends unfixed findings to "known limits" in the PR body and the ledger. | Leftovers land in catch-all epics or outside the plan altogether (a PR body, the ledger's Carried constraints, a repository's Upkeep epic, which never closes), and no ticket links to the run whose review found it. |
| Epics | Epics are `planned`, `active`, `done` or `dropped` (`shared/plan.ts`). | Nothing limits how many have work in flight. |
| Stale runs | The run-close lane (`runClose.ts`, `RUN_CLOSE_ROWS`) closes never-started waves, orphaned reviews, crashed claimants, a coordinator removed or stopped by a person, and reused session names. Its rule R6 refuses any close while the run has an open PR or unpushed commits. | The stuck verdict also reads a gone worker and an overtaken run, but no row closes them. A run that simply stops moving is never closed. |

## 2. Design

The four rules share one store and one switch. Each is enforced at a door the work already passes through.

### 2.1 The limits and where they live

Each programme has one limits record. A programme with no record uses the fleet defaults. Only the operator writes a
record, through a new operator door and a Limits panel on the programme screen. No session, coordinator or Overlord
door writes it.

| Limit | Default | Allowed values | Enforced at |
|---|---|---|---|
| `reviewSoft`: review rounds that open freely | 3 | 1 to `reviewHard` | `runs open` (review) |
| `reviewHard`: the ceiling | 5 | `reviewSoft` to 10 | `runs open` (review), `runs review-rounds` |
| `parallelEpics`: epics with work in flight | 3 | 1 to 10 | `runs open` (work) |
| `idleWarnDays`: days without a move before the warning | 5 | 1 to `idleCloseDays` − 1 | run-close lane |
| `idleCloseDays`: days without a move before the abandon | 7 | 2 to 30 | run-close lane |

*The allowed ranges are this design's call; they stop a typo from switching a limit off. The fleet defaults are
constants in code, not an editable record: a programme record covers every case the operator has asked for.*

### 2.2 Review rounds

```mermaid
flowchart TD
  A["Coordinator opens review round n"] --> B{"n at most reviewSoft?"}
  B -- "yes" --> OK["Opens"]
  B -- "no" --> C{"n at most reviewHard?"}
  C -- "no" --> R["Refused: review-ceiling<br/>no ask, no lift"]
  C -- "yes" --> D{"Extension recorded<br/>for round n?"}
  D -- "yes" --> OK
  D -- "no" --> S["Refused: review-extension-needed"]
  R --> L["Coordinator rules on every finding<br/>then lands or abandons the run"]
```
*Figure 1. How a review open is judged. Rounds 1 to 3 open freely, 4 and 5 need a recorded reason, a 6th never opens.*

- **Rounds up to `reviewSoft`** open as today.
- **Rounds `reviewSoft`+1 to `reviewHard`** open only after the coordinator records an extension for that round with
  `runs review-rounds`, with a reason of 16 to 300 characters naming the open major findings. One call grants one round
  (today a grant adds three). The skill's Extending rules stay as the test the coordinator applies; their standing
  "review-round cutoff, 2 rounds, 3 for security work" line is removed, since `reviewSoft` replaces it.
- **Past `reviewHard`**, both the open and the extension are refused `review-ceiling`. Nothing raises an operator ask.
  The coordinator rules on the findings it holds as §2.3 says (fixed, dropped, or a follow-up ticket) and lands, or it
  abandons the run.
- **Removed:** the operator's per-run lift (`liftReviewCap`, the run detail's lift control) and the cap ask
  (`raiseReviewCapAsk`). The operator changes `reviewSoft` and `reviewHard` per programme instead.
- **A run already past `reviewHard`** when this turns on gets no further rounds. Grants recorded before then are
  ignored: the limits decide.

### 2.3 Follow-up placement

No review finding is left hanging outside the plan. Each one the coordinator rules on ends in exactly one place:

| Outcome | Where it is recorded |
|---|---|
| Fixed in the PR | The PR. |
| Dropped | One line with its reason in the review ruling (the ledger's Decisions, and the PR body). |
| A follow-up ticket | A ticket of kind `follow-up` in an existing epic of the same programme. |

The server enforces the ticket side:

- **A follow-up names `fromRun`**, the work run whose work or review found it, and that run must belong to the same
  programme. A follow-up without one is refused `follow-up-needs-run`.
- **Its epic defaults to the reviewed run's epic.** `plan ticket-add` with `fromRun` and no `epic` places it there. The
  coordinator may name another existing epic of the same programme where it fits better. An epic of another
  programme, a repository's Upkeep epic, or a dropped epic is refused `follow-up-epic`. A `done` epic reopens (today
  only attaching a run reopens one, in `attachTicketInTx`; adding a ticket does not, so this is new), so the work it
  came from reads unfinished until the follow-up is done or dropped.
- **No count.** A programme may have any number of follow-ups (operator ruling, §3 D5). An epic cannot finish while one
  of its follow-ups is open (`settleEpicInTx`), which is the pressure.
- `plan put` applies the same two rules to any follow-up its body adds.
- Existing tickets are untouched; a follow-up filed before this lands needs no `fromRun`.

The skills change to match: a "known limit" in a PR body, and an entry in the ledger's Carried constraints, either
names its follow-up ticket's key or says it was dropped. Nothing is deferred to a PR body or the ledger alone, and no
follow-up is filed as a Linear or GitHub issue outside the plan, or into a repository's Upkeep epic.

> [!NOTE]
> The server cannot tell a review finding filed as `work` or `task` from real planned work, so that route bypasses
> `fromRun`. The skills forbid it. Telling them apart is left for Flows.

### 2.4 Parallel epics

An epic is **in flight** when at least one of its tickets is attached to an open work run (opened, dispatched,
working, awaiting review or merging). A ticket `started` with no open run (a fleet ticket started from a PR, or a
started Linear issue the migration adopted) does not count: nothing is being worked on there (this design's call).
Review runs attach to their work run's ticket and add nothing.

```mermaid
flowchart LR
  A["runs open (work)<br/>ticket in epic E"] --> B{"E already in flight?"}
  B -- "yes" --> OK["Opens"]
  B -- "no" --> C{"Fewer than parallelEpics<br/>epics in flight?"}
  C -- "yes" --> OK
  C -- "no" --> R["Refused: epic-parallel-limit<br/>lists the epics in flight"]
```
*Figure 2. A work run may join an epic already in flight, or start a new one while the programme is under its limit.*

- The check runs at `runs open` for a work run, after the plan resolves the run's ticket and epic, including the
  auto ticket a run opened with none receives.
- An epic leaves flight when its last in-flight ticket's run closes, whatever the epic's own state.
- A programme with no plan has no epics and is not limited.
- A programme already over the limit when the switch turns on keeps its runs; only a run that would start one more
  epic is refused. Shadow shows which programmes that is.

### 2.5 Idle runs

A new row in the run-close lane, **E6 `idle`**, for runs that nobody has moved while their people are alive.

- **Candidate:** an open run, work or review, that is not `merging`, whose `lastMoveAt` is older than `idleCloseDays`,
  whoever is alive. `lastMoveAt` is the existing reading: the newer of the run's last act and its last mail from its
  worker, reviewer or coordinator (`store.ts`, `runLastMoves`). A run another lane row already fits stays that row's;
  E6 takes every other one, including the gone-worker and overtaken runs no row closes today (this design's call).
- **Warning:** at `idleWarnDays`, one mail to the coordinator naming the run, its last move and the close date. One
  warning per idle stretch; any move resets the clock.
- **Close:** at `idleCloseDays`, through the abandon arm the lane already uses, with close detail `idle`. Its ticket
  goes back to `open`. Its branch is never deleted by this row. The workspace follows the existing reclaim rules.
- **Holds:** a turn in progress holds the run that pass: the worker's or reviewer's `workerLastTurn` reading running,
  or the coordinator's `claimantBusyAt`. Unlike the other rows, a session that is merely alive does not hold an E6
  candidate (`runCloseLane.ts`'s alive-session hold is skipped for this row), or nothing idle would ever close. The
  lane's other doubts ("not this pass") hold as they do today.
- **Open PR or unpushed commits do not hold an E6 close** (operator ruling, §3 D9). R6's refusal is skipped for this
  row: the run is abandoned, its PR stays open and its branch untouched, and unpushed commits stay in the workspace,
  which the existing reclaim rules keep. The close mail to the coordinator names the PR or the unpushed commits, so a
  later run can take the PR up or the coordinator can close it deliberately. No Waiting-on-you item is raised.
- It is its own group in the lane, `run-close-idle-choice` (off, shadow or on), so it can be turned off without the
  other three limits.

### 2.6 Shadow, then on

- One new switch, `programme-limits-choice` (off, shadow or on), covers §2.2 to §2.4. §2.5 uses its own lane group.
  Both start in **shadow**.
- In shadow, today's behaviour stands in full, including the +3 coordinator grant, the operator's per-run lift and the
  cap ask. §2.2's removals and the one-round grant take effect when the switch turns on. Each door records what it
  would refuse, and the lane what it would warn and close, in the feed and as a count on the programme screen.
- The skills describe both: today's rules while the switch reads shadow, the limits once it reads on. When the switch
  has been on for a release, a clean-up task removes the shadow wording, the lift and the ask from code and skills.
- After 3 days of shadow, the coordinator of this work reads the recorded counts and reports them to the operator; no
  server digest is built. The operator turns the two switches on, separately.

### 2.7 What else changes

- **Coordinator skill:** decision procedure step 7, the `cap-review-rounds` row and Extending rules in
  wave-lifecycle-4, `wave-steps.md`'s "land with known limits", the ledger template's Carried constraints, and
  `plan.md` (new refusals, `fromRun`, placement).
- **Worker skill:** filing a follow-up names `fromRun` and lands in the run's own epic.
- **Console:** the programme screen's Limits panel (read for everyone, edit for the operator), each run's rounds shown as
  n of `reviewHard`, and on each epic the follow-ups it holds, with the run each came from.
- **Later, Flows:** once flows execute, these limits become gates of the pinned flow. This design does not build that.

## 3. Decisions

Ruled decisions are the operator's words in the session of 2026-12-07; agreed ones were this design's calls, approved with it.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | What a limit does when reached | Refuse and ask the operator; refuse with no override; warn only | Refuse, no per-case override; the operator changes the numbers per programme. No new Waiting-on-you items. | Ruled |
| D2 | How to build it | Server doors now; Flows gates; skill prose only | Server doors now; prose alone already failed; Flows does not execute yet. | Ruled |
| D3 | Review rounds | Cap 3; soft 3 and hard 5 | Soft 3, hard 5, in the operator's words: "keep a limit of 3 review soft, it's ok to go up to 5 which is a hard cap". | Ruled |
| D4 | What the epic limit counts | Planned or started epics; epics with work in flight | Work in flight: "the question is how many are being worked on in parallel, not how many are in plan". | Ruled |
| D5 | Review leftovers | A budget of 2 per run; a cap on waiting follow-ups; placement in an existing epic | Placement, no count: "what we don't want to have is hanging tickets not assigned to anything". Default the reviewed run's epic; any existing epic of the programme allowed. A budget was measured to bite on 4 of 275 tickets. | Ruled |
| D6 | Idle runs | None; warn only; warn then abandon | Warn at 5 days, abandon at 7, branch kept. | Agreed |
| D7 | Rollout | Straight on; shadow then on | 3 days of shadow, then the operator turns it on. | Agreed |
| D8 | The operator's per-run review lift and cap ask | Keep; remove | Remove: D1 allows no per-case override, and the ask is the kind of item D1 avoids. | Agreed |
| D9 | An idle run with an open PR | Abandon, PR left open; hold quietly; abandon and close the PR | Abandon the run, leave the PR open and the branch intact, mail the coordinator. No item. | Ruled |

## 4. Promise delta

```promise-delta
none - a design spec for review that ships no behaviour, and the build plan carries any Promise change
```

## 5. Testing and proof

- **Pure deciders** for each rule (review open, extension, follow-up placement, epic in flight, idle candidate), each
  with a table test over its boundaries: soft, soft+1, hard, hard+1; a follow-up with no `fromRun`, with `fromRun` of
  another programme, defaulting to the run's epic, naming another epic of the programme, naming an Upkeep, dropped or
  foreign epic, and reopening a done epic; the 3rd and 4th epic, and a run
  joining an epic already in flight; idle at warn−1, warn, close−1 and close.
- **Door tests** for every new refusal (`review-ceiling`, `review-extension-needed`, `follow-up-needs-run`,
  `follow-up-epic`, `epic-parallel-limit`) in shadow (records, does not refuse) and on (refuses, records).
- **Lane tests** for E6: precedence under the lane's existing rows, a turn in progress holding, a merely alive session
  not holding, a move resetting the warning, the ticket returning to open, an open PR closing with the PR left open and
  named in the mail, and the branch kept.
- **The operator door** refuses every session caller, and refuses values outside §2.1's ranges.
- **Shadow proof:** after 3 days, the recorded would-refuse list is compared with the runs it names before the switch
  turns on.

## Where things stand

### Agreed

- D1 to D5 and D9, ruled by the operator on 2026-12-07 (D5 revised the same day).
- D6 to D8 and the whole design, approved by the operator on 2026-12-07.

### Waiting on you

- Nothing.

### Later

- The limits as gates of a pinned flow, once Flows executes (flows design §4).
- Telling a review finding filed as `work` from real planned work (§2.3 note).
- The `overlord` programme runs nearly all its work through one catch-all epic, so placement changes little there
  until its plan is split into real epics; that is its coordinator's plan change, not this build.

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the docserver or the spec viewer copies the source, which pastes into Lucid as editable shapes.*
