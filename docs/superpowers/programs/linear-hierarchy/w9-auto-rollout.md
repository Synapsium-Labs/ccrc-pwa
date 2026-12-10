# Run 4498 (`w9-auto-rollout`): after the proven pilot, the other teams migrate one at a time

Linear hierarchy wave 9, the `automation` epic's second ticket. The plan is
`docs/superpowers/plans/2026-12-01-linear-automation-w9-auto-rollout.md`; its Deviations section defines D-9221
(rollout-lane), D-9222 (rollout-executor) and D-9223 (rollout-console), and this note defines none. The spec is
`docs/superpowers/specs/2026-11-30-linear-automation-design.md` §3 to §5, with the operator's no-stop ruling of
2026-11-30, and `docs/superpowers/specs/2026-11-10-linear-hierarchy-design.md` §10.2 (the pilot is the team of ccrc's
own repository).

## What the ledger should learn

- **Checkpoints.** Neither live checkpoint is met by this pull request's merge or by its fixtures.
  `auto-rollout-landed` is the first team the lane migrates after the proven pilot (a row with `startedBy = 'rollout'`,
  `state = 'applied'` and `reportDoneAt` set). `teams-migrated` is `linear_rollout.completedAt`, written once from fresh
  facts; the summary item alone never meets it.
- **The coordinator's four clarifications at the go**, built as the plan's P1, P5, P7, P8, P10 and P11 rows now say:
  - The pilot is proved by three agreeing facts: the release source equals a project's measured repository, the routing
    store resolves it to one team, and the stored migration home (`linear_migrations.project`) proves that team was
    reshaped from that project. A release project relinked before the first boot to an already-done unrelated team
    fails closed (`history-contradicts`); a row with no recorded home stays `home-unrecorded`, never inferred; once
    pinned, the pilot never switches (`relinked` holds). Only the operator's genuine Done on the pilot's newest report
    opens the lane (D-9221).
  - A failed cutover is proved only through the plan sync's own create recovery: the binding is requeued once by the
    one requeue writer, and only a definitive failure after that requeue counts. Each binding keeps its own probe record
    (`report.cutoverProbes`), so another object's probe never erases it. The cutover ends only with no unreconciled
    send and every pending writer fenced, inside the flights of every key the unapplied entries name. Comment and state
    progress are counted apart; the comment's `conflict` stays a success; a share-limiter refusal, proven unsent, gives
    its mark back. A failed cutover enables no managed-team or plan-required effect, and Put back reverses what landed
    (D-9222).
  - A share only ranks: after four refused reads (a 429 counts, its wait honoured), the team ranks last in its
    workspace with its share shown as not measured, and still starts. The owner item is raised once even when nothing
    can start. The summary is a point-in-time snapshot that names waiting and unresolved teams; completion is recorded
    later only from fresh facts, and a migrated team whose owner is away does not block it (D-9221).
  - A Put back asked while another team applies is kept and drained after the apply and before any start, by request
    time with the lower row id breaking a tie, the same after a restart. No review stop, no second poller (D-9222).
- **Built differently from the plan's first text** (each recorded in its D-line or the plan):
  - A refusal is stored on the move row and the next tick reads the issue before deciding, rather than reading inside
    the same tick: the terminal still needs a fresh read showing `before` (D-9222).
  - The cutover is judged after the tick's own writes, not before them, so a same-tick re-failure of a fresh probe is
    never read as proof (D-9222).
  - Fixture team keys are `TEAMA`..`TEAMD` and `TEAMX`: Linear team keys take no hyphen.
  - The constants the plan named (`SHARE_RETRY_MS`, `SHARE_READ_ATTEMPTS`, `REREAD_ATTEMPTS`) live in
    `rolloutPolicy.ts`, beside the pure verdicts the lane asks (`shareRefusalVerdict`, `rereadVerdict`,
    `teamOutcomeOf`), so the lane decides nothing itself.
  - Put back on a settled report shows on the item page; the project row's place keeps its light verbs, and the row's
    link reaches the item.
- **Doors and censuses.** One new door, `POST /api/hierarchy/rollout`, in `coord/hierarchyRoutes.ts` beside the
  automatic-ticket door, sharing its body parser: session-gated, no box token, not EXEMPT, in no census set. The
  status rides `GET /api/hierarchy` only when readable. The gated route count moved by one (`auth/gate.ts`,
  `auth-gate.test.ts`). One migration (two tables and `linear_migrations.startedBy`). `server.ts` gains one line, the
  migration lane's late-bound serialiser.
- **Peer packets and consent.** Claim 8378 (Flows wave 2) consented to the gate comment, the gate test's counts, the
  coord-db test, the two rewind tests and the PWA client's one method; claim 8386 (docs comments SC1) to the
  `server.ts` line. Flows wave 2 also takes migration slot 147 and route 370: whichever lands second merges main,
  keeps the first lander's lines and renumbers its own one further.
- **Red-first proof.** Every guard was mutated by hand and its named assertion went red (the plan's mutation tool takes
  Python modules only). Each mutant is listed in its task's report in the build's working notes, which are not in the
  tree; no count here is reproducible from the tree, so none is claimed.

- **The final review's rulings (one fix wave).** A failed cutover shows its own `failed` state on the project row,
  linking its report, and Reshape is not offered while it can still be put back. The status after the summary no longer
  claims every team migrated. The rollout raises its own owner item, once per team, even after a dismissal. The
  console's report lists failed issues, rate limits and put-back failures. The close's comment is exempt from the send
  budget (its request id makes every resend idempotent, and no read of the issue's fields can reconcile it), while the
  state write keeps its budget and hold. Put back's restore writes are read-proved like an apply's: a restore Linear
  refuses for good, whose fresh read still shows the moved value, is listed and the Put back finishes, so one refused
  restore never blocks the single executor (D-9222). The cutover's subject choice moved into L1 (`cutoverSubject`).
  (Superseded in review fix round 1: the owner item's once-ever rule, below.)

- **Review fix round 1 (review of the whole branch, the coordinator's rulings; plan P7, P11 and P13 amended first).**
  - F1: a migration's map and report items refuse the generic Dismiss (`actionAdmits`, as drift does), so a dismissal
    can no longer wedge the rollout; the typed acts and their ownership checks are unchanged, and the console never
    offered Dismiss on an item with an action (D-9223).
  - F2: a Linear 429 on a close's state write is a proven refusal of that attempt only. Its pre-send mark moves to its
    own bounded counter (`after.stateRefusals`) with a durable retry time (`after.stateRetryAt`, never shortened), and
    the row's earlier refusal is kept, so a prior unknown is never cleared (by a share-limiter refusal either). Only
    refusals of that kind alone, with a fresh read of `before`, end the issue as failed (`rate-limited`), and the team
    finishes `applied` with issue failures; a possibly-sent attempt still holds `write-uncertain` (D-9222).
  - A9: `report.rateLimited` is credited only by a call under the applying migration's own tick budget; another team's
    read never sets it (D-9222).
  - F3: the rollout's owner item is keyed as the inbound path's is: one open `linear-owner` item per team's own
    project, through one predicate both paths ask; its title names the team and the project. A settled or dismissed
    item stands for nothing, so a later loss of the owner raises a new item; the same key in two workspaces raises two
    (D-9221).
  - F4: the `summarised` status says nothing more is left to start before the summary exists, and after it that the
    summary lists how each team stood when written, naming the unresolved teams; only `complete` says every team is
    migrated (D-9221).
  - F5: each summary line whose migration Put back admits now (`putBackVerdict`, no Put back asked, a report item)
    reads `Put back from item N`, which the console draws as a link to that report's page and its existing control;
    a put-back, asked or superseded row names none (D-9223).
  - The original note's open case, a queued Put back whose restore cannot be built: when the issue's team is absent
    from a readable slot whose team list is non-empty and under the key check's cap, the restore takes the reversal
    rule's read-first proof (a fresh read, then listed in `report.putBackFailed` as `team-gone` and Put back goes on,
    or held when the read fails), pinned by fixtures; it no longer holds the executor (`putBackInability`, D-9222).
    The unmeasured cases still hold (below).
  - The `complete` status is in the past tense ("Every team was migrated when the rollout completed."): completion is
    written once, and a later Put back does not unwrite it, so the line no longer claims the teams stand migrated now.

## Review 4530's advisories, each carried (not claimed fixed unless it says so)

- A1, open: every settled `linear-report` item shows Put back whatever its migration's state, so a report whose
  migration is already put back shows a control the server refuses (`item-act-mismatch`, the generic sentence). The
  console holds no migration state beside the item; hiding it needs a new wire fact. A separate stale-control
  limitation; nothing in this branch claims otherwise.
- A2, open: a pilot whose newest row is a failed cutover reads `pilot-reversed`, whose sentence says it was put back.
- A3, open: the `pilot-unproven` status never carries the team, so the team-naming reasons fall back to their generic
  wording.
- A4, fixed with F4.
- A5, open: the "every write runs inside the serialiser" test wraps `recordRolloutSummaryInTx` without asserting it,
  and never wraps `recordRolloutCompleteInTx`.
- A6, open: Linear's rate refusals are stored per migration as a boolean; the spec (§3.3 row 5) asks for a count.
- A7, open: the "edited by hand" bound and an unmeasured share have no mark in the status or the summary; only a feed
  line records them.
- A8, open: issues people moved after the apply appear only in the summary, in no report list.
- A9, fixed (above).
- A10, open: the one-copy guard over the lane's team comparison and newest pick passes a rewrite of the pick that
  keeps both imports.
- A11, fixed in this note (the unreproducible mutant count is no longer claimed).
- A12, fixed with F3 (the "even after a dismissal" test now pins the open-item rule).

## Where the design and the code still disagree (for the next wave)

- A migration held `applying` (an unknown state write past its budget, or a probed object waiting on the sync) has no
  console exit: Return, Done and Put back refuse it, and under the single executor it holds every other start until
  Linear or the sync answers. A genuine unknown send stays held on purpose; a run of Linear 429s no longer reaches this
  hold (F2), timeouts and maybe-sent answers still do. An operator door is a new decision.
- A pilot reshaped before `linear_migrations.project` existed reads `home-unrecorded` and stays visibly unproven: the
  lane never opens and nothing infers its home. Recording it needs an operator door, a new decision.
- Off with nothing in flight raises the one summary (the plan's Global Constraint), listing paused ready teams as
  unresolved; switching On later never summarises again, though completion is still recorded from fresh facts.
- A map or report item dismissed before this build stays dismissed: nothing re-opens it or answers for it, so a rollout
  row behind one still waits (`not-open` every tick). Only items dismissed from now on are refused.
- A queued Put back with no state of the restored type in the directory still holds the single executor (pinned by a
  fixture): the directory's listing stops at its page cap without a mark, so a missing type cannot be told from a
  truncated list. Measuring it needs a completeness mark on the directory read. An empty team list, or one at the key
  check's team cap (which may be cut without a mark), is unmeasured and holds too. The measured case shipped (above).
- `team-gone` is judged by team key, so a Linear team renamed since the apply reads as gone; its rows are given up
  (after the fresh read) and listed, though a restore by id might have worked. ccrc routes by key everywhere.
- The close's 429 bookkeeping (the mark given back, the refusal counted, the earlier refusal kept, the retry time
  only lengthened) is written inline in the close, beside the share limiter's give-back it follows; its verdicts are
  pure (`issueVerdict`, `terminalWord`, `budgetedRefusals`), the patch is not.
- The summary names a team put back before it as `put back` and does not list that Put back's failures
  (`report.putBackFailed`, `team-gone` among them); the report item lists them.
- The rollout's own console words still say "ccrc" where main's rebrand phase 2 says "Overlord" in nearby console
  prose; no guard asks for it, and the migration's item text on main says "ccrc" too.
- The summary's Put back link is written with the summary; a later Put back or a later migration makes it stale, and the
  report's own gate then refuses the act.
- The plan sync may requeue a structure binding on its own; a later definitive failure still proves the cutover, but
  that send sits outside the probe record.
- `viaFleet` answers an empty set when its read fails, which only moves a team later in the order (unchanged).
