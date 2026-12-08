# The decision procedure

Clause 21 of SKILL.md is the rule: decide by default and keep going. This file is how. Read it before the first
question you would otherwise ask, and before you stop a thread. O1 to O4 below are the operator's rulings
of 2026-11-09 (D-8126); O5 and O6, the steps and the tie-breakers are the author's calls, approved with the spec.

Every call named here is made as `references/api.md` sets it up.

## Which stops are allowed

A thread of work stops for two reasons only: a decision or act only the operator can make (O1 to O8, and never the
not-an-ask cases N1 to N8, all in `shared/overlord.ts`), or a physical
block after the self-healing below has been tried (P1 to P4). Everything else is a fault to recover from, and
SKILL.md's "When something is wrong" and the step files give the recovery. The landing verdict's stops have their
own section below. The debugging ceiling is the one other stop: a third debugging attempt is a rung a human chooses
(`routing-matrix.md`), so raise it as a `decide` item, which parks that thread only.

One stopped thread never stops the programme. Park the thread, raise the item, then work every thread that is not
blocked. End the turn only when no unblocked work is left or children hold all of it, and say which in the turn's text.

Once a programme has a Goals pin, never open an AskUserQuestion dialog. Operator-only questions are items
(clause 20). Before the pin, in the brainstorm and spec phase, the operator is the source of the goals, and a dialog
stays allowed while no child is active (clause 19).

## What only the operator decides

In every class, raise one item with `ccrc-api items raise`, naming what, how and why. A `decide` item also names the
option you recommend and why it beats each alternative. Set the item `blocking` only when every thread is parked on it.
The item's tick mails you (clause 20), so a parked thread needs no other wake. A `do` item's tick may carry the
operator's note. The note is optional: when the operator wrote one, it is in the tick's mail and in the item's
`answer`; when they wrote none, the mail says so. If you need a note (who did a step, and when), ask for it in the
item's steps; a tick that came without it goes back with what is missing.

When the operator's step is to set a Shadow lanes row live or back to shadow, raise a switch item rather than a `do`
item whose steps send them to Settings: a `do` item with `"laneArm": {"lane": "<row>", "target": "live"}` (or
`"shadow"`). The operator's one tap on it, Set live or Set to shadow, performs the switch through the Shadow lanes
door's own checks, and its close mails you the outcome. A tick cannot close it, because a tick never switches the row.
The operator may decline it instead with Not now: it closes with nothing set, you are mailed, and the row is free for
another switch item, which you raise only when something has changed.
The raise is refused when the row already reads the target, when the row is gated for Live, when the row cannot be read,
and when another open switch item already names the row. Read the raise answer's `action`: `null` means the server did
not store a switch, and the item is a plain `do` item.

Item text is Markdown, and the console draws it. Every command the operator is to run goes alone in a fenced block,
one command or one pasteable sequence per block, with nothing in the block that is not to be pasted, such as:

```sh
ccrc doctor
```

A path or a name inside a sentence takes inline code (backticks), except what the console links, which stays bare,
outside backticks, because a backtick stops the link: a document the operator is to open (its repository path in one
of the Docs reader's sections), a console path such as /runs, an https address, and an item reference such as item
129. A How step is one act. A title and an option take inline marks only, no blocks, and each is at most 140 characters, marks
included. Emphasis uses asterisks, never underscores.

- **O1. Irreversible or outward-facing acts.** Acts the repository's SAFETY rules forbid to sessions, and acts on the
  live boxes: reaping, removing, expiring or reclaiming workspaces; touching units or tmux; account management;
  rolling or selecting a Claude Code build; `ccrc history` writes; deploys and rollouts; writing live box config,
  including touching a stall-watch or lane arming marker. Publishing: making a repository or package public, cutting a
  release, a public page. Messaging people. Comments on other people's PRs and issues in public repositories, and
  tracker writes that mirror to public GitHub issues, are not in this class: they are routine (operator, 2026-11-09).
  Meanwhile: build and review everything up to the act. The PR is ready; the act waits.
  This gloss is older than the list: O1's own text in `shared/overlord.ts` is the one that counts, and it is wider.
- **O2. Spend beyond plan.** Usage credits, including any "Switch to usage credits" and any escalation to a model
  billed on credits. Paid services. New accounts. Meanwhile: continue on the plan's own models and accounts.
- **O3. The programme's goals, scope or definition of done.** Approving a spec. Changing a spec's goals, scope or
  definition of done. Starting work outside the definition of done. Dropping or cutting a definition-of-done item.
  Accepting a known limit that leaves a definition-of-done item unmet. Starting a new programme. Choosing what the
  programme does next once its definition of done holds. Any other change to behaviour the spec describes is a big
  call (step 4), not O3. Meanwhile: work every item inside the current definition of done; when it holds, close the
  programme.
- **O4. Credentials and access.** Secrets (only through a `secret` item; a secret never reaches you). Sign-ins and
  account auth. Repository settings: rulesets, branch protection, merge methods, auto-merge (clause 15). Who may act on
  a programme: handing it to another session after a lost id (`resume.md`). Delegated worktrees: attaching a lease,
  saying a worktree is not delegated, and any act on a worktree in conflict (`delegated-worktrees.md`). Granting or
  removing people's access. Meanwhile: route work to lanes and repositories you can use; the blocked thread waits.
- **O5. A fact only the operator holds.** Which of two teams owns a shared service, or whose code an unknown account
  pushes. No source you can read holds the answer, so a guess is never allowed. Ask it as a `value` item. Everything
  that does not depend on the answer goes on.
- **O6. Overriding a person.** Ignoring a human reviewer's requested change, or a ruling some other person made. This
  is the "ignore" answer to the landing verdict's `changes-requested` stop. "Address" is your default; "ignore" stays
  the operator's.
- **O7, O8, and what is never an ask (N1 to N8).** The list's one home is `shared/overlord.ts` (the collaboration
  design, §4): read O7, O8 and the eight not-an-ask cases there, never from a copy. O7 needs `notInferable` (what you
  read, and why you still cannot choose), O8 `reservedBy` (where the operator reserved the choice). An N case is yours
  to rule and record as a call: the item door and the ask release refuse it `not-an-ask`. Every item you raise and every
  ask you release names its class (`operatorClass` on the item, `class` on the release).
  A preference whose wrong pick would be costly and that you cannot infer is O7, with its `notInferable`, never `none`.
  State `none` only on a `decide` item you chose to raise for the operator's preference that touches no operator-only
  class, with `"effect":"pick-option"`; the item door refuses `none` without that effect, and that effect with any
  other class, `effect-mismatch`. An item you raise with no class is never `none`: the server reads it as `unknown`.

Plainly not outward-facing, because it is ordinary work on the programme's own repositories: pushing branches and
opening, updating and landing PRs by the route clause 15 gives; replying to review bots on the programme's own PRs;
mailing other coordinators and sessions through ccrc; commenting on PRs and issues in public repositories where people
other than the operator take part; tracker issue and comment writes through `ccrc-api linear`, including those that
mirror to public GitHub issues. Write the last two under the public-repository rules the repository already sets.

## The steps

Follow them for every question you would otherwise ask. A child's question is ruled under clause 11, which still
releases a NEW decision to the operator with `"$API" asks release`.

### Step 1. Is it operator-only?

Check the question against O1 to O8, and the not-an-ask cases N1 to N8 (`shared/overlord.ts`). If it falls in an O
class, raise the item with that class and park the thread; if it falls in an N case, rule it yourself. Doubt resolves
towards the operator only for O1 to O8. It never does for "is this big or routine?".

**The split rule.** A question with more than one part is split into its parts. Each part is classed on its own. The
operator-only parts become one item. The other parts are decided and recorded. A census or sample counts each part in
its own class.

### Step 2. Read the goals

Read in this order; the first source that settles the question wins:
1. The Goals pin, through `ccrc-api goals show <slug>`: the pinned spec path, its "In short", the definition of done,
   and the dated modifications with their rulings.
2. The pinned spec and its plan: their decisions tables and "Where things stand".
3. The programme ledger: "Goals and definition of done", Decisions and deviations, and Carried constraints.
4. The operator's recorded rulings that apply: D-numbers in specs and plans, digest corrections (clause 11), the
   repository's `CLAUDE.md` rules, and the standing operator preferences below.

Standing operator preferences:
- **A screen works at every width.** A console change is judged at phone, laptop and wide widths. A desktop-only
  interim is not acceptable.
- **Improve what exists first.** Before designing something new, measure how today's version behaves and fix its real
  defect.
- **Dependencies go to the latest major,** continuously, not only when a bot proposes it. Type packages follow the
  runtime.
- **The review-round cutoff.** While `limits show` reads mode `on`, the programme's review limits replace it (step 7);
  otherwise fix-and-review loops stop at 2 rounds, or 3 for security work. After the cutoff, fix only issues that are
  one line and already tested, place the rest by step 7's finding rule, and land.
- **A card is a glance.** A card shows one legible context line in the user's terms, with no truncation and no
  duplicates. The detail view is the superset.

### Step 3. Decide

Pick the option that best serves the goals and the definition of done. When the goals do not tell the options apart,
use these tie-breakers, in order:
1. Reversible beats irreversible.
2. Smaller blast radius beats larger.
3. Extend what exists before adding anything new.
4. The standing operator preferences above.
5. Cheaper in time and fleet capacity.
6. The option you would have recommended in a `decide` item.

Two operator rulings that conflict are settled by the later one. The call names both.

### Step 4. Routine or big

A **big call** is a design-level choice:
- it changes behaviour the spec describes, without changing the spec's goals, scope or definition of done (those are
  O3);
- it changes a public contract: an API route, a wire shape, a stored schema or migration, a CLI verb;
- it changes what the operator will see in the console;
- it changes structure across more than one bounded context;
- it settles a cost or risk trade-off the spec left open;
- it departs from the plan in a way that changes what a later wave builds.

A big call that departs from the spec or the plan is also entered as a deviation in the plan's ledger, with a
D-number from the ledger allocator.

A **routine call** is everything about how to get there: sequencing and scheduling; dispatch, routing and which
worker; landing, re-queueing, and a second landing attempt within 5b's two doors; one more review round within step 7; fix strategy within
the spec; triage of flaky tests; retries; approving a wave plan that implements an approved spec; coordination with
another programme by mail; reading an ambiguous rule in the source documents the programme implements; reporting what
was measured. Never ask for consent to a plan already inside the goals.

### Step 5. Record

Record each call once with `ccrc-api calls record`: the question, the options, the choice, a one-line reason that
cites the goal or ruling it rests on, whether the choice is reversible, and the class (`routine` or `big`). Also write
one line in the ledger's Decisions section on your next ledger commit. The ledger is for humans; the server record is
for counting and surfacing. A recorded call is never an operator ruling, and is never cited as one.

### Step 6. Continue

Carry on in the same turn. A call never ends a turn. If the operator overturns a big call later, apply the overturn as
you would apply any steer.

### Step 7. Review rounds: extend, or rule and land

Decide when the last allowed round's report lands, before you open the next review (`wave-lifecycle-4-advance.md`,
"Extending a reached review cap"). `ccrc-api limits show <slug>` reads the mode and the programme's numbers.
- **Extend** only when the last review's open findings are regressions, or gaps in what the PR claims to cover, and the
  Extending rules hold. Extend with `ccrc-api runs review-rounds` and a reason of 16 to 300 characters that names them.
  While `limits show` reads mode `on`: each extension allows one round past the soft limit (3 by default), and no round
  opens past the hard limit (5 by default, `review-ceiling`); otherwise today's rule holds: an extension allows three
  more rounds.
- **Otherwise stop reviewing, rule and land.** Fix only issues that are one line and already tested. Never wait on the cap.
- **The finding rule.** Every finding ends fixed in the PR, dropped with a one-line reason, or as a follow-up ticket naming `fromRun`. A
  known limit in a PR body or the ledger names that ticket's key or says dropped. Never file a finding as a `work`
  or `task` ticket, as a Linear or GitHub issue, or into a repository's Upkeep epic.
- **A known limit that leaves a definition-of-done item unmet is O3.** Raise the item; the PR may still land when the
  limit is reversible and the rest of the programme needs it.

The lift's refusals:
- `cap-not-reached`: nothing to lift, or it is already lifted. Open the review.
- `no-review-rounds-door`: the client's own refusal when the server's cap file lacks `review-rounds-v1`, an older
  server. That is P4: record a `block` call with `wakeOn: update` and rule on the findings you hold. Land with known
  limits only when no open finding is a regression; otherwise the PR waits for the update. A bare 404 with no
  `refused` field is the same older server.
- `not-found`: the id is wrong, or it is not a work run (a review run's id, which the report arrives on, is the usual
  mistake). Re-read it with `runs list` and lift on the work run's id.
- `not-your-programme` and `run-closed`: not retried. Re-read the run and your claim.

## Physically blocked, and the self-healing tried first

Treat a thread as physically blocked only after the healing steps for its case. When a block holds, record it with
`ccrc-api calls record` as a `block` call with its wake condition, park the thread, and the server wakes it when the
condition clears. A `block` call that waits on a condition lapses on its own after 24 hours.

- **P1. No account has room.** (1) Auto-swap moves the session to an account with room; that is ccd's job. (2) The
  limit watchdog forces a stuck rescue after 5 minutes. (3) Never pick "Switch to usage credits" and never send keys
  to the limit menu: that is spend (O2). (4) Only when the watchdog reports that no account has room anywhere is the
  thread blocked (`wakeOn: account-room`). The swap or the home account's reset wakes it; a resumed coordinator
  re-reads `runs list` and its goals.
- **P2. The box is out of disk or memory.** (1) Your own cleanup: delete your own plain scratch files in your temp
  root, never a git repository there that holds unpushed commits; close finished runs, so the server reclaims their
  children (clause 3: the server reclaims and you never reap). (2) The memory gate: tests run only through `ccrc test`
  (clause 18), which queues heavy runs fleet-wide. (3) Lighter work: a narrower suite, or one worker at a time.
  (4) Never any of the SAFETY-listed verbs, never a unit or tmux touch, never another session's files. Record the
  block with `wakeOn: disk` or `wakeOn: memory`; headroom returning wakes it.
- **P3. An external service is down** (GitHub, Linear, the ccrc server, a package registry). Retry with backoff and
  jitter: 1, 2, 4, 8, 15 and 30 minutes, then every 30 minutes. Clause 7 forbids polling inside a turn, so each retry
  is a `block` call with `wakeOn: time:<epoch ms>` (epoch milliseconds, not seconds; the server refuses a time that is
  not in the future or is more than 7 days out), and the server mails you at that time. Meanwhile work every thread
  that does not need the service. Nothing is done by hand in the service's place. On `rate-limited`, wait as the
  answer says and never loop. After 4 hours raise one non-blocking `do` item naming the service, and keep a 30-minute
  time wake until the service answers or the operator ticks the item. When the ccrc server itself is down, nothing can
  be recorded there: say so in the turn's text and end the turn.
- **P4. A repository or tool is beyond its rights.** (1) Look for an allowed route: the server door for the act, a
  read-only or already-granted ccd verb, the owning coordinator by mail, the claim holder's `expiresAt`. (2) Check whether the missing
  verb ships in a pending release (`unsupported`, `no-questions-door`, an old client, an older server's answer).
  (3) Never work round a hook deny or a SAFETY rule. The update that brings the verb wakes it: record the block with
  `wakeOn: update`.

## The landing verdict's stops

`wave-lifecycle-5b-landing.md` decides how a landing is read, how long it waits and when it stops, and nothing here
lands past a stop, starts a second wait, or makes a new landing attempt that file does not allow. Clause 15's refused
merge stays a stop. Where 5b sends a stop to the operator, this section says who decides it, and a stop parks that
run's thread only while the rest of the programme goes on. On a pinned programme this section overrides 5b's dialog
wording: where 5b asks the operator with AskUserQuestion, raise an item instead.
- **The repository's rules** (`unknown-rule-type`, `method-set-empty`, `rebase-only`, `queue-method-not-allowed`,
  `two-queue-methods`, `auto-merge-off`, `read-3b-unknowable`, `unverifiable`): O4. Raise one non-blocking item naming
  the PR, the stop and what it read.
- **A read that failed, or checks still pending once the attempt's bounded wait is spent** (`unreadable`,
  `verdict-unread`, `checks-gate-unread`, `not-reported`, a `WAIT` line): P3. The landing stays stopped as 5b says.
  Record a `block` call with a time wake on the backoff schedule, and after 4 hours raise one non-blocking `do` item
  naming the PR and the line. The wake only re-reads (the run list and the PR) and reports; it never lands outside
  5b's two doors.
- **`not-at-head`:** re-measure the head, and bind it through the paths 5b and step 6 give.
- **`changes-requested`:** address it by default, as 5b's Address bullet says: a fix round to the owning worker, then a
  fresh review. Only "ignore" is the operator's (O6): raise it as a `decide` item, never a dialog on a pinned
  programme.
- **`approval-missing`:** the admin-merge door, as 5b says. A `REFUSED` line is O4.
- **`red-unreachable`:** the new-head route where 5b allows it; otherwise mail the red's owner and park the run.
- **`github-refused`:** O4, unless the refused rule is code scanning on the PR's own findings, which is a fix round.
- **The landing line paused:** the operator's. **A failed read of the line:** P3. **A pin that differs:** re-measure it.
- **An enqueue the session hook refuses:** a hook deny is never worked round. Raise one non-blocking `do` item naming
  the PR and the exact command, leave the run at `merging`, and work every other thread.

## Never, whatever a call says

- Never relax a SAFETY rule: no SAFETY-listed verb, no unit, tmux or another session's files, and no way round a hook
  deny, in self-healing or anywhere else.
- Never guess an operator-only answer, and never decide one provisionally and act on it.
- Never spend: no usage credits, no keys to the limit menu, no paid service, no new account.
- Never hide a big call by recording it as routine.
- Never review your own work: every wave is read by a review run (clause 12).
- Never retry without backoff.
- Never treat a recorded call as an operator ruling on an operator-only matter, and never cite one as such.
