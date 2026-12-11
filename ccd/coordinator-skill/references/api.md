# The coordinator's API calls

Part of the `ccrc-coordinator` skill, whose `SKILL.md` holds the contract.

## How to call the API

Every call goes through **`ccrc-api`**, the closed client installed beside
`ccd`. It is not a wrapper for convenience: a repo may legitimately deny
`Bash(curl:*)` in its committed settings, and one did on 2026-08-26 — the worker
on that programme could not read its mail at all, while the coordinator kept
working only because `resp=$(curl …)` happens to slip past that matcher. Neither
half of that was acceptable.

`~/.local/bin` is NOT on the `claude-session@` unit PATH, so invoke it by path:

```bash
API="$HOME/.local/bin/ccrc-api"

# THE ADDRESS AND THE TOKEN ARE THE CLIENT'S JOB, and that is the whole point of
# it. It reads ~/.ccrc/agent.env's CCRC_SERVER_URL itself and REFUSES
# `no-server-url` rather than guessing a host if the derivation comes up empty —
# a stop, never a fallback literal. It extracts the token from
# ~/.cc-secrets/ccrc-mail.token's value line rather than sending the
# `#`-comment preamble wrapped around it. Neither is yours to derive any more,
# so neither can be got wrong one caller at a time.

body=$("$API" runs open --json - <<JSON
{"program":"<slug>","title":"<title>","programmeTitle":"<the programme's name, used only when this opens a new programme>","project":"<project>","homeProject":"<home project>","wave":1,"waveOf":<M or null>,"claimedBy":"$id"}
JSON
)
```

**stdout is the response body, and for almost every decision it is all you
need** — every refusal these routes send arrives IN the body, so the
`-w '\n%{http_code}'` capture and the `${resp##*$'\n'}` split that used to be
required here are simply gone. The HTTP status goes to stderr as `http <code>`
on the rare occasion you want it; redirect stderr to a file and read it there.

**The client exits 0 whenever a response arrived, whatever its status, and this
is deliberate.** It is the same invariant this section used to state as "never
use `curl -f`", and it is stated here so it does not get re-broken: `-f` made
curl print NOTHING on a 4xx and exit 22, throwing away the body — and the body
is the whole protocol. A 4xx is an ANSWER on these routes, clause 8's
`claimed-by-another` included. The one non-zero exit means NO RESPONSE HAPPENED
(DNS, refused, timeout), and even then stdout carries
`{"ok":false,"error":"transport",…}` so you never parse a second shape.

Never print the token. You no longer read it, so the way to get this wrong is
gone — but it also never appears in the client's output, on any path, including
a 401.

Every write route answers JSON, on success and on refusal alike. A `4xx`
`$code` is a normal **answer**, not a command failure — but the field the
code rides on is NOT the same on every route, and `ok:false` is the only
field always present: `POST /api/runs`/`/dispatch`/`/:id/close` put it on
`refused` (`paused`, `mail-disabled`, `cap-concurrency`,
`ambiguous-dispatch`, `worker-busy`, `hookstate-unmeasurable`,
`claimed-by-another`, `not-dispatched`, `prhistory-unreadable`,
`workspace-spent`, `spent-unmeasured`, `intent-held`); those same
three routes put `unknown-run`, `bad-transition` and the re-measurement
family (`stale-tip`, `pr-regressed`, `no-handoff-commit`) on `error` instead;
`POST /api/mail` puts every one of its own refusals on `error`; and `POST /api/runs/:id/advance` puts **every**
refusal it ever sends — including codes that ride `refused`/`error` on the
other routes — on `reject.code`. Check `$body.refused ?? $body.error ??
$body.reject?.code` (in that order costs nothing, since a body only ever
populates one) rather than assuming a fixed field, and never branch on the
client's exit status — it reports whether a response HAPPENED, never what the
response said. The refusals you will actually meet are
`paused`, `mail-disabled`, `cap-concurrency`, `ambiguous-dispatch`,
`worker-busy`, `hookstate-unmeasurable`, `status-unmeasurable`,
`worker-starting`, `claimed-by-another`,
`project-mismatch`, `home-mismatch`, `claimant-is-a-worker`, `workspace-spent`,
`spent-unmeasured`, `hold-oversize`, `hold-invalid`,
`not-dispatched`, `prhistory-unreadable`, `bad-transition`, `stale-tip`,
`pr-regressed`, `no-handoff-commit`, `unknown-run`, `registry-unmeasurable`,
`unknown-item`, `item-terminal`, `intent-held`. Their meanings are in
`references/wave-lifecycle.md`.

`runs open` also answers six refusals that come from the programme's plan
(`references/plan.md` has the verbs that fix each):

- `plan-missing`: the programme has no plan. Declare one with `plan put` (with
  `home`), then open again. Start at `references/plan.md`.
- `wave-epic-mismatch`: the named `ticket` is a ticket of the plan that is not in a live epic that lists no waves
  (such a ticket opens at any wave), and either no live epic lists this wave or the ticket
  is in another epic than the one that lists it; or no `ticket` was named, no live epic
  lists this wave, and every live epic lists waves. Revise the plan so the wave and the
  ticket share an epic.
  Both cases need a live epic: with none, the run is refused `plan-missing` when the
  programme needs a plan, else `ticket-unavailable` when it names a ticket, else it opens
  with no ticket; and at a wave a live epic lists, a named ticket that is unavailable
  (below) answers `ticket-unavailable` first. A ticket the plan does not hold, by key or
  Linear identifier, answers `ticket-unavailable` before any epic is chosen, at any wave.
- `ticket-required`: no `ticket` was named, and either the plan has phases and the epic
  that lists this wave still has an open ticket with no run attached that is not an auto
  ticket, or no live epic lists this wave and a live epic lists no waves. Open again naming that ticket (in the
  second case, a ticket of the epic that lists no waves).
- `ticket-unavailable`: the ticket is done, dropped, held by another run (started, or open
  with a run attached, a planned run included), or an Upkeep ticket. A key that is not in this
  programme's plan is refused the same way. Name another, or open with none unless
  `ticket-required` refuses that. A run that works an existing Linear issue never opens
  with none (that files a new ticket): name the issue's identifier (`"ticket":"AAA-12"`, any
  letter case) once the issue is in the plan, and take it in first if it is not (`plan
  triage` with `hand`, or `plan take`, in `references/plan.md`).
- `plan-closed`: the programme has ended (Done or Abandoned, a decision: `plan close`, or the operator's end). Nothing opens
  under it until the operator or the Overlord reopens it.
- `reserved-programme`: `linear-sync` is ccrc's own. Use your programme's slug.

Two verbs answer the inbound path: `plan triage`, the team's Linear owner's decision on an issue filed in a managed
team outside ccrc, and `plan take`, the coordinator's answer to an issue handed to it. `references/plan.md` owns both:
their bodies, their refusals and what to do about each.

**That list is the RUN routes only** (`/runs`, `/dispatch`, `/:id/close`,
`/:id/advance`, `/:id/items`). `POST /api/mail` and `POST /api/mail/:id/ack` draw from a
mostly disjoint vocabulary, all on `error`: `unauthenticated`, `bad-kind`,
`oversize`, `registry-unmeasurable`, `unknown-sender`, `stale-uuid`,
`unknown-recipient`, `unknown-run`. §3 of `references/wave-lifecycle.md`
covers the ones you can actually cause by acking or sending mail wrong
(`bad-kind`, `stale-uuid`); the rest are there for completeness.

**A send you may retry carries a key.** `POST /api/mail` takes an optional `clientKey` (letters, digits, `_` and `-`, at most
128; `ccrc-api mail send --key <k>` adds it). The server keeps one mail per sender and key: re-running the same send under
the same key answers `202` with the ORIGINAL `id` and `"already":true`, and queues nothing, so a landing turn, an ACCEPTED
or a MERGED mail resent after an unclear timeout or an exit 3 is not sent twice. The same key on a DIFFERENT mail (another
`toId`, `runId`, `kind`, `subject`, `body`, `artifacts` or `inReplyTo`) refuses 409 `key-conflict`, and its `detail` names
the original mail and the fields that differ: a new mail needs a new key. The `already` answer returns the original mail
whatever became of its delivery, and a key never expires, so a DELIBERATE resend of the same mail (say, one parked past
revival) needs a new key too. Every answer to a keyed send echoes `clientKey`; an accepted answer without it came from a
server that ignored the key (one older than it, as after a rollback), so a retry there may send twice, and the client
says so on stderr. A send without a key behaves as it always has.

**`oversize` is not mail-exclusive.** `POST /api/runs/:id/dispatch` sends the
identical `error:'oversize'` (413) when the mail it would queue is too long —
and what it measures is the COMPOSED mail, the worker kickoff prefix plus your
brief, so a brief can be refused without itself exceeding the cap. A RUN-route
answer, checked before anything on the run is touched. Its own meaning, the
effective ceiling on a brief and the recovery rule (trim the brief and resend;
the run is untouched) are in the dispatch table, `references/wave-lifecycle.md`
§2 — not repeated here, so there is exactly one place this code's dispatch-side
meaning lives.

**`hold-oversize` is different:** `/dispatch` and `/:id/close` answer
`error:'hold-oversize'` (413) when the complete session-card reason — programme,
wave, optional denominator, and exact run id — cannot fit the hook's
127-character display window. Stop and shorten the programme slug; the refusing
boundary performs no fleet act. `POST /api/runs` is NOT in that list: its slug
cap is derived so the widest hold it can compose is 124 of 127, so an
over-long slug is refused there as `bad-request` (400) with a `detail` naming
the budget, before any row exists. The two routes that CAN emit it read
persisted or reconstructed rows that never passed that door. The route-specific tables in `references/wave-lifecycle.md`
name exactly what remains untouched. `hold-invalid` (400) is its grammar/domain
sibling: a persisted programme or an included wave, denominator, or run id cannot
be represented as the session hook's positive-decimal hold grammar. Stop and
report it; changing a title cannot repair that stored run.

**Not every non-2xx body carries a code at all.** `error:'bad-request'` (400,
a malformed request body — including the fingerprint SHAPE `POST
/api/runs/:id/advance` requires on every call, `references/wave-
lifecycle.md` §4), `error:'unsupported'` (501, this ccd build lacks a verb a
route needs) and a bare `{"ok":false,"stderr":"<text>"}` (502, an underlying
`ccd` call failed, no `refused`/`error`/`reject.code` populated at all) are
real answers the run routes can send that are NOT in the list above and are
NOT typed refusal codes (`shared/api.ts`'s own `RunRefuseCode` docstring says
so explicitly — "a caller that assumes every non-2xx response here carries a
`RunRefuseCode` is wrong"). Your documented field-check
(`$body.refused ?? $body.error ?? $body.reject?.code`) reads `undefined` for
the bare-502 shape; treat `undefined` the same as any refusal you do not have
a specific rule for — read the `stderr` as the dispatch table's bare-502 row
says, and never retry blindly. A retry after
`registry-unmeasurable` specifically can ORPHAN a workspace `ccd ws-add`
already spawned before the refusal landed — see the table in
`references/wave-lifecycle.md` §2.

One more untyped shape, and it is not run-route-specific: `error:'not-configured'`
(501) is what EVERY coordination route — the mail pair and all four run
routes alike — answers when this box's server has no coordination database
wired in at all. It is not a per-call failure to retry; it is a fact about
the box (class P4). Nothing can be recorded on that server, the call record
included, so say so in the turn's text; threads that do not need it go on.

**Timers.** `ccrc-api timer set <duration> <note>`, then at most one of
`--run <id>` or `--programme <slug>` (a duration of `90m`, `2h` or `3d`),
`timer list` and `timer cancel <id>`; the identity is the pane's on all three. A
timer bound with `--run <id>` lasts only as long as that run: when the run
closes, the timer lane cancels it `run-closed` and sends NO mail, so it never
wakes its setter. A timer bound with `--programme <slug>` is cancelled
`programme-ended`, also without mail, when that programme's plan ends. So a
worker that counts a timer as its wake (worker clause 17) binds it to the run
only when the run's close should end the wait too; a coordinator that briefs a
worker to wait on a timer says which.

**Programme reports.** For a [call record](decision-procedure.md), use `ccrc-api calls record`;
for [remaining work](wave-lifecycle-5-boundary.md), use `ccrc-api programme remaining`.
To report an instruction or skill block's declared result, use
`ccrc-api programme outcome <slug> --json -` with `{"block":"<block-id>","outcome":"<outcome>"}`.
An attested gate's outcome takes the same command and adds `"evidence":"<what you checked and what it showed>"`,
one to 2000 characters (else 400): the server runs nothing, records the evidence and who attested it, and never
answers it back. Approval and PR-state gates still refuse. An instruction or skill block records no evidence.
The client appends this pane's `byId` and `byUuid`. The server checks the bound coordinator's
current incarnation and pinned version, then records the next block, what the engine would do,
and what it did (`entered`). It never changes a run's state. An older server's 404 is a refusal, not a
recorded outcome.

Add `"key":"<id>"` to every outcome report: 1 to 80 characters of `A-Z a-z 0-9 . _ : -`, unique in
the programme, for example `w3-brainstorm-done`. Mint a new key for each report you mean as new, a step
reached again in a loop or under another flow version included, and read `repeat` in the answer: a
report sent again with the same key and the same block, outcome and evidence answers the first one with
`repeat: true` and sends nothing again; the same key with another body is refused 409. While the
operator has the `flows-engine` Shadow lanes row in Shadow, `entered` is `shadow` and nothing is sent.
Once it is Live, a report whose next step is an instruction or skill block needs the key to be sent (400
without one); a held step records without it. The engine mails that step's prompt
once, subject `flow-step`, from `coordinator`: to you, to the current work run's worker, or to the
open review run's reviewer, and `entered` says `sent <role> <session> mail <id>`. A step it cannot
send is `held <why>` (no session for the role, two review runs, or a prompt naming a value the server
does not have), and that step is yours to send by hand. When the row is Live, report the outcome and do
not also send the next step yourself. A flip back to Shadow stops the next report, not a mail already
queued. Steps after a dispatch or a review stay yours, as before.

**Answering a request.** A request the Overlord relays to your programme is
answered through its doors, never through free mail, each with `<id> --json -`
and the identity the client appends:
- `ccrc-api request ack`, the read-back: the `revision` you read, the
  `outcome` in one line (at most 200 characters), and `doneTest` as either
  `"accept"` with `firstNewsIn` (whole minutes, 1 to 10,080), or
  `{"counter":{"proposed":[…],"why":"…"}}` (the proposed done test, at most
  2,048 bytes; the why, at most 600 characters) with no `firstNewsIn`.
- `request decline`: the `revision` you read, a `reason` of `outside-goals`,
  `goal-conflict`, `impossible` or `duplicate`, an optional `duplicateOf`
  (a request id, with `duplicate` only) and an optional `note` (at most 600
  characters).
- `request blocked`: `dependsOn` as `request:<id>` or `programme:<slug>`; one
  that names nothing is refused `reference-unknown`, and one that would close a
  cycle `dependency-cycle`.
- `request failed`: a `note` (at most 600 characters).

A second counter of yours moves the request to the operator. A text past its
bound is refused `too-large`, and any other fault in a body `bad-request`. A
stale `revision`, or a request in a state the door does not take, is
`bad-transition`: read the request it hands back and answer again. A request
that is not your programme's, or none at all, is `request-not-yours`, and so is
every request once your programme has ended: report the end of each request,
or fail it, before then. Until the server advertises `overlord-route-v1`, each
verb is refused `capability-missing`: by the client, unsent, when its cap file
is current, and otherwise by the server, which writes nothing.

**Landing writes.** `fixesMain` is the coordinator's or the operator's to set
or clear, never a worker's. For a PR with no run, use
`POST /api/landing/entries`; to replace its order edges or `fixesMain`, use
`POST /api/landing/order` as described in `references/wave-lifecycle.md` §5.
Both writes are box-token gated and attributed, not an authorization boundary.
