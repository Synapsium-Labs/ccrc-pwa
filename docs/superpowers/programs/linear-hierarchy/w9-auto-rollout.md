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
- **Red-first proof.** Every guard was mutated by hand and its named assertion went red: 49 mutants across the seven
  tasks (the plan's mutation tool takes Python modules only).

- **The final review's rulings (one fix wave).** A failed cutover shows its own `failed` state on the project row,
  linking its report, and Reshape is not offered while it can still be put back. The status after the summary no longer
  claims every team migrated. The rollout raises its own owner item, once per team, even after a dismissal. The
  console's report lists failed issues, rate limits and put-back failures. The close's comment is exempt from the send
  budget (its request id makes every resend idempotent, and no read of the issue's fields can reconcile it), while the
  state write keeps its budget and hold. Put back's restore writes are read-proved like an apply's: a restore Linear
  refuses for good, whose fresh read still shows the moved value, is listed and the Put back finishes, so one refused
  restore never blocks the single executor (D-9222). The cutover's subject choice moved into L1 (`cutoverSubject`).

## Where the design and the code still disagree (for the next wave)

- A migration held `applying` (an unknown state write past its budget, or a probed object waiting on the sync) has no
  console exit: Return, Done and Put back refuse it, and under the single executor it holds every other start until
  Linear or the sync answers. An operator door is a new decision.
- Off with nothing in flight raises the one summary (the plan's Global Constraint), listing paused ready teams as
  unresolved; switching On later never summarises again, though completion is still recorded from fresh facts.
- A map item the operator dismisses (rather than approves or returns) leaves the lane asking to approve it every tick,
  answered `not-open`, with no feed line. Proposed follow-up: refuse dismiss on `linear-map` and `linear-report` items.
- A done report whose migration is already put back keeps its Put back control; a tap answers the generic
  "does not take this action" sentence. Hiding it needs the item page, held by another run during this wave.
- The rollout's owner item is keyed by team key, so the same key in two workspaces shares one item.
- The plan sync may requeue a structure binding on its own; a later definitive failure still proves the cutover, but
  that send sits outside the probe record.
- `viaFleet` answers an empty set when its read fails, which only moves a team later in the order (unchanged).
