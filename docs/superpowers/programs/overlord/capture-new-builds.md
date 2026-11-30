# Capture new builds (overlord wave 281): task note

The task note of the overlord programme's wave 281: the test box's build capture failed for every Claude Code build from
2.1.330 on (2.1.330, 2.1.331 and 2.1.332 each failed three times, and ccrc stopped retrying them). The spec is
[`2026-11-22-build-capture-runner-design.md`](../../specs/2026-11-22-build-capture-runner-design.md). This pull request
edits no plan, spec or ledger; the coordinator folds this note into the ledger. No deviation number was allocated, so the
departures below go by slug.

## 1. Diagnosis

**Reproduced locally, never on the live test box.** The compiled runner, stand-in model and recorder were composed with
the production tmux launcher against each build, read by path from the fleet box's own builds folder (read only, nothing
copied into it), in a scratch home under the session's temporary directory, with the stand-in as the only model endpoint
and no credential. The output matched the console's for all three builds:

```
drive: did not finish every step
#1 SessionStart status file: status: missing
#2 statusline: context_window.used_percentage: not a number
#6 statusline: context_window.used_percentage: not a number
event PreToolUse: never recorded   (and PostToolUse, PermissionRequest, StopFailure, SubagentStart,
                                    SubagentStop, PreCompact, PostCompact, SessionEnd)
approval: the write raised no permission prompt
verdict: fail
```

**The first failing step is step 3** (`ccrc capture step one`): UserPromptSubmit and Stop are recorded, PreToolUse never is.

**Cause 1, the stall.** From 2.1.330 the build ends every request's `messages` with a message whose role is `system` (the
environment block), after the user's prompt or tool result. The stand-in's rule read only the very last message as the
user's turn, so it never saw step one's mark, answered a plain text, and the turn ended with no tool call. Evidence: the
stand-in's request log. The first request's roles are `user, system`; after a tool call they are
`user, system, assistant, user, system`. The prompt's mark sits in the last text block of the `user` message, behind
reminder blocks.

**Cause 2, behind the first.** With the stand-in patched in the reproduction, the drive went on and the write ran with no
permission prompt: from 2.1.330 a build whose settings name no permission mode starts in `auto`. Evidence: every hook
payload from UserPromptSubmit on carries `permission_mode: "auto"`, and the transcript records `"permissionMode":"auto"`.
The seeded settings named no mode.

**Two shapes, new and harmless.** With both drive fixes in place (stand-in and seeded mode), all three builds finish the
drive, record every event, and the write's prompt names the `cd` directory. Only two grammar lines are left:

- the status file's copy taken at SessionStart has no `status` key: the build writes the file first and adds `status`
  (`idle`) about 60 ms later;
- the statusline gives `context_window.used_percentage` (and `remaining_percentage`, which ccrc does not read) as `null`
  until the build's first answer, then `0`.

## 2. The fix

| Where | What | Kind |
|---|---|---|
| `agent/src/testbox/capture.ts#standInReply` | The rule reads the conversation less every message whose role is neither `user` nor `assistant` | Drive (stand-in) |
| `agent/src/testbox/capture.ts#captureSettings` | The seeded settings pin `permissions.defaultMode: "default"` (`CAPTURE_PERMISSION_MODE`); the recorder's PermissionRequest hook still answers `allow` | Drive (seeded config) |
| `shared/claudeBuildCapture.ts#replayCapture` | The copy at the SessionStart whose `source` is `startup` is excused a *missing* `status` only; floor: at least one copy carries `status` as a string | Grammar, ruled YES (coordinator, mail 44113) |
| `shared/claudeBuildCapture.ts#STATUSLINE_RULES` | `context_window.used_percentage` is `number-or-null` (a new field kind); floor: at least one statusline carries it as a number | Grammar, ruled YES (same ruling) |
| `shared/claudeBuildTrust.ts` | `CAPTURE_RUNNER_REVISION` (2), stamped as `runner: revision N` just before every verdict line; `capturesToRetryForRunner`; `givenUpToTell` tells only of a give-up the current runner judged | Re-capture rule (section 4) |
| `shared/claudeBuildTrust.ts#nextCaptureJob`, `#captureBlockedBy` | Only builds a session runs are sent; the blocked line reads the queue's newest try on any row | Stale line (section 5) |
| `server/src/buildCaptureLane.ts` | Each pass requeues the builds `capturesToRetryForRunner` names (a fresh ladder), and passes the sessions' builds to `nextCaptureJob` | Lane |
| `server/src/coord/routes.ts` (Capture again), `pwa/src/fleet/TestBoxBuilds.tsx` | The door's answer (`detail`, and its feed line) and the page's result line say the build is sent on the next pass while a session runs it | Words (section 5) |

**Design rule of the programme, in one line:** this adds no reliance on the harness and removes one. The capture now pins
the permission mode itself instead of inheriting the build's default, and the re-capture of a build the runner fell behind
is ccrc's own rule instead of the operator's Capture again.

## 3. The two grammar rows, and every reader of each field

The coordinator's ruling: each row loosened keeps a positive floor, and a recording without it still fails by name.

**Departure `capture-status-excused-at-start`.** The status file's `status` stays required on every copy but the one taken
at the session's start, the SessionStart whose `source` is `startup`, which may lack it (a `status` there that is not a
string still fails). A SessionStart raised by `/compact` is not excused: in the local recordings of 2.1.330, 2.1.331 and
2.1.332 the first SessionStart is labelled `startup` and is the only copy without `status`, while the one at `/compact`
carries it. Those are the three recordings of section 1, made by its method in a scratch home under the session's temporary
directory and not committed; the run that left only two grammar lines replayed them against the grammar before this
change. The scripted build never raises a SessionStart at `/compact`, so the replay suite's `/compact` case is a synthetic
record. A recording in which no copy carries it fails: `status file: no copy carries status as a string`. The readers of
the live status file's `status`:

- `server/src/livestate.ts#readLiveStateMeasured`: a file with no `status` reads as `''`, never `idle` (D-77), so the
  unknown case fails toward work. It copes.
- ccd's `_ws_status` greps the file's bytes for `"status":"<word>"`; with no key it answers that the status cannot be read
  (a non-zero exit), the same as a file written mid-update. It copes.
- ccd's `_swap_idle_gate` and `_idle_for_keystroke` read the session as not at an idle turn boundary when the status is not
  `idle`, so a missing one holds the move or the keystroke. They cope.
- `server/src/coord/archiveDoor.ts` takes the status as `readLiveStateMeasured` answers it, and a status that is not a
  measured `busy` or `idle` refuses the archive (`status-unknown`). It copes.
- The session hook reads hook payloads, not this file.

**Departure `capture-used-percentage-null`.** `context_window.used_percentage` may be a number or `null`; a string, a
boolean or any other value still fails (`not a number or null`), and a recording in which no statusline carries a number,
`null` or the key missing everywhere, fails: `statusline: no copy carries context_window.used_percentage as a number`.
The readers of that field:

- `ccd/statusline-command.sh` reads it twice through jq: `// empty` for the drawn percentage (empty, so nothing is
  drawn) and `// null` for the usage record's `ctxPct`. It copes.
- `server/src/usage.ts` reads that record's `ctxPct` through `num()`, which keeps only a finite number. It copes.
- `server/src/pane/statusline.ts` parses the drawn status line in the pane, not this JSON, so it never sees the null.

**Departure `capture-used-percentage-required-once`.** The floor tightens a field that was optional. Before this change
`context_window` was checked only for its type when present, so a recording whose statuslines carried no `context_window` at
all passed; now it fails by the floor's name. No real build is known to write a statusline without it (builds since at least
2.1.270 document it), and the runner suites' scripted build carried none until this change, which is how the tightening
showed. The spec's Table 4 caption now says so.

## 4. The three given-up builds are captured again with no operator step

**Nothing in the product did this before.** The lane's automatic retry (`capturesToRetry`) stops at the ceiling, and only
the operator's Capture again requeued a given-up build.

**Departure `capture-runner-revision-retry`.** A failed capture can be the runner's fault, as here. Every verdict's output
now names the revision of the runner that judged it (`runner: revision 2`, one line just before the verdict, so the
output's kept tail holds it). An output with no such line reads as revision 1, every runner before the line. Each pass of
the lane requeues, with a fresh ladder, every given-up build that meets three conditions:

- a session still runs it;
- its verdict names a revision below `CAPTURE_RUNNER_REVISION`;
- that verdict is at least `CAPTURE_RUNNER_RETRY_MS` old (four hours, the ladder's next step).

The requeue settles the build's open Waiting on you item in the same pass, as the operator's Capture again does. Once the
current runner has judged the build, its output names the current revision and the rule is done with it, pass or fail.

**A give-up only the current runner judged tells the operator** (fix round 1 F2, the coordinator's ruling B, call 2364).
`givenUpToTell` now also asks that the verdict name the current runner revision, so the push and the Waiting on you item are
raised only for such a give-up. A give-up an older or unnamed runner judged raises neither, and settles nothing it did not
raise. So the items already open for 2.1.330, 2.1.331 and 2.1.332 settle by themselves on the pass that requeues each
build, and none is raised again during the wait or while the build is back in the ladder. A test box that still runs the older runner (a rollout half done) judges the build again under that runner and gives
up again, so the ladder repeats about every seven hours while the box runs an older runner. While a box runs an older
runner, a given-up build raises no push and no item. It stays untrusted, so a child's permission prompt on it is refused
and reaches the operator in the pane, as for any untrusted build, and the Test box card shows why. A box that never takes
the newer release re-runs the ladder for as long as it lags. No migration: the row has
no column that survives a ladder to hold a once-per-revision mark (mail 44150).

**A build mid-ladder when the revision is raised** (one or two failures under the older runner, not yet given up) keeps its
ladder: its remaining tries run under the newer runner, and if they fail it is given up under the newer revision, so this
rule leaves it and the operator's Capture again starts a full ladder.

So the three builds go back once the server runs this change and their last verdicts are four hours old; the operator
does nothing.

## 5. The stale "build ccrc tried last" line

**Measured cause.** The console's line ("The fleet copy of the build ccrc tried last is not one it sends") is
`captureBlockedBy`, read on the page from the rows alone. The queue kept builds 2.1.312 to 2.1.328 `queued`: no session
runs them, the fleet's copies are gone, and every hourly try was a refused copy (`copy-refused`), each the newest try on a
queued row. Meanwhile the three current builds were not queued (given up), so the line named an old build's refusal.

**Departure `capture-queue-sends-run-builds-only`.** `nextCaptureJob` now takes the sessions' builds and sends only those,
as `capturesToRetry` already did for retries (review 3234 F5). A queued build the fleet dropped stays queued and untried,
and a session that runs it again sends it. This covers the operator's Capture again too: on a failed build no live session
runs, the door still accepts it and queues it, but nothing is sent until a session runs the build. So the door's answer
(its `detail`, and the feed line) and the page's result line now say "the test box gets it on the next pass while a session
runs this build" (fix round 1 F1).

**Departure `capture-blocked-by-newest-try`.** `captureBlockedBy` reads the queue's newest try on any row, not only on
queued rows. A sent try whose row has since got its verdict is still the newest act. Read as no try (the earlier rule,
pinned as "a verdict row is not a try"), the line fell back to an older queued build's refusal every time a sent try
earned its verdict. That pin's expectation is changed in this pull request, with this reason beside it.

## 6. Finding: from 2.1.330 a build with no configured mode starts in permission mode auto

One chain reads the permission mode: ccd's transcript reader (`ccd/lib/transcript.jq`) takes `permission_mode` into the
loads report's `permissionMode`, which `server/src/continuity/startLoads.ts` narrows and passes to the Overlord sandbox
check (`server/src/continuity/sandboxCheck.ts`). That check reads `bypassPermissions` as held and every other word as
failed, so `auto` reads exactly as `default` does today. The session hook reads no such field. A session ccd spawns passes
the bypass flag, so it never starts in `auto`. Nothing is fixed there in this piece.

## 7. Tests and mutation rows

Red first, each against `main`'s code:

| Suite | Cases | Red on `main` |
|---|---|---|
| `agent/test/testbox-capture-new-builds.test.ts` (new) | The stand-in with the trailing system message, at every step; another role skipped; the seeded mode | 6 of 7 (the seventh, a conversation ending with the assistant, is a guard against over-skipping) |
| `agent/test/fixtures/fake-claude-build.mjs` (the runner suites' scripted build) | Now behaves as 2.1.330 does in all four respects, so the runner suite drives the new shapes end to end; a patch of 329 behaves as builds before 2.1.330 did (fix round 1 F8) | Mutants A1, A3, G2 and G6b red it |
| `agent/test/testbox-capture-runner.test.ts` | A build before 2.1.330 (the scripted build's older shape) still passes end to end (fix round 1 F8). What it pins is the request with no trailing message to skip; the older status and used-percentage shapes are only tolerated there and are pinned at unit level in the replay suite; the no-mode default never runs, because the runner always seeds the mode | Its mutant R7 (which the reviewer also measured red in the stand-in suite, 5 cases) |
| `server/test/claude-build-capture.test.ts` | Each row's passing shape, its floor, the still-failing kinds, the runner line; a SessionStart at `/compact` without `status` fails (fix round 1 F4) | 10, and the `/compact` case by its mutant R5 |
| `server/test/claude-build-trust.test.ts` | The runner rule, the revision reader, the queue's sessions' builds, the blocked line; a give-up tells only when the current runner judged it (fix round 1 F2) | 3 (the queue rules); the runner rule's cases by their mutants |
| `server/test/build-capture-lane.test.ts` | The three builds captured again and their older items settled; the fresh ladder; a box still on the older runner repeating its ladder silently; an older runner's give-up raising no push and no item, the current one's both; an item already open for an older runner's give-up settling on the requeue pass and not raised again in the wait or the ladder; a dropped build not sent and the line cleared | all (the new exports and the queue's new argument) |
| `server/test/testbox-builds-route.test.ts` | Capture again on a failed build no session runs: queued, and the answer says it goes only while a session runs it (fix round 1 F1) | 1, and its mutant R1 |
| `pwa/src/fleet/TestBoxBuilds.test.tsx` | The page's result line after Capture again says the same (fix round 1 F1) | 1, and its mutant R2 |
| `server/test/untrustedBuildItemCases.ts`, `approval-untrusted-build.test.ts`, `push-outbox-characterization.test.ts` | Their failing verdicts now name the current runner, as a real one's does; an older runner's give-up raises no item (a new case) | The new case by mutant R3 |

The box's fake answers in the lane suite now name the current runner, as a real box at this revision does; an answer with
no runner line is the older runner's (`OLD_FAIL_OUT`). Its case "a build no session runs any more is not retried, and gives
up quietly" seeds the current runner's verdicts too (fix round 2 F1), so the build is silent only because no session runs
it; mutant R9 reds it by name. Its case "the three given-up builds are captured again" changed expectation in fix round 1:
it plants the items an older server raised itself and asserts they stand, then settle, where it first asserted that the
lane raised them.

Mutation rows: each mutant was applied to a scratch copy of the tree, never the work tree, and the named suites ran alone.
The first round measured 24 rows, 24 killed, at the first tip: 22 mutants, two of them (G2 and G6) run again against a
second suite as G2b and G6b, now rows of their own. Fix rounds 1 and 2 add R1 to R9, all killed, so 33 rows. R6 is the
same mutant as G2b, measured again on the narrowed excuse, so the rows hold 32 distinct mutants. G1 (the excuse on every
copy) was measured on the first tip's code; R5 is a different mutant of the narrowed rule (the excuse on every
SessionStart, any source).

| Id | Mutant | Killed by |
|---|---|---|
| A1 | The stand-in reads every message (no filter) | new-builds 5 red; runner 5 red |
| A2 | The stand-in skips only `system` messages | new-builds 1 red (another role) |
| A3 | The seeded settings name no permission mode | new-builds 1 red; runner 5 red |
| A4 | The seeded mode is `auto` | new-builds 1 red; runner 5 red |
| G1 | `status` excused on every copy | replay 1 red |
| G2 | `status` excused on no copy | runner 4 red |
| G2b | The same mutant, against the replay suite | replay 2 red |
| G3 | The status floor dropped | replay 1 red |
| G4 | The used-percentage floor dropped | replay 2 red |
| G5 | `number-or-null` admits any value | replay 2 red |
| G6 | The used percentage back to `number` only | replay 4 red |
| G6b | The same mutant, against the runner suite | runner 4 red |
| G7 | The used floor counts a `null` | replay 1 red |
| G8 | The runner line dropped | replay 2 red |
| T1 | The runner rule ignores the revision | trust 1 red (the lane suite printed no summary within the run's bound: unmeasured there) |
| T2 | The runner rule ignores the wait | trust 1 red; lane 3 red |
| T3 | The runner rule ignores the sessions' builds | trust 1 red |
| T4 | The queue sends builds no session runs | trust 1 red; lane 1 red |
| T5 | The blocked line reads queued rows only (the old rule) | trust 2 red; lane 1 red |
| T6 | An output naming no runner reads as the current one | trust 3 red; lane 3 red |
| T7 | The revision not raised (1) | trust 3 red; lane 3 red |
| L1 | The lane re-judges with the old ladder kept | lane 3 red |
| L2 | The lane never re-judges | lane 3 red |
| L3 | The lane sends every queued build | lane 1 red |
| R1 | The door's answer names no condition | route 1 red |
| R2 | The page's words back to "on the next pass" | page 1 red |
| R3 | An older runner's give-up tells the operator (the revision not read) | trust 1 red; lane 3 red; approval 1 red (re-measured in fix round 2) |
| R4 | Only a newer runner's give-up tells (`>` for `>=`) | trust 1 red; lane 5 red; approval 3 red |
| R5 | The `status` excuse on every SessionStart, any source | replay 1 red |
| R6 | The `status` excuse on no copy | replay 2 red |
| R7 | The stand-in drops the last message whatever its role (breaks builds before 2.1.330) | runner 1 red (the older-shape case) |
| R8 | The item settle skips a build the runner rule requeued: `untrustedBuildItemsToSettle` keeps an item whose row is `queued` with no output | lane 2 red; approval 2 red |
| R9 | The tell rule drops the session check (`givenUpToTell` without the sessions' builds) | lane 1 red, by name: "a build no session runs any more is not retried, and gives up quietly"; trust 1 red; approval 1 red |

## 8. Known limits

- **The revision is raised by hand.** `CAPTURE_RUNNER_REVISION` must go up by one whenever the drive, the stand-in, the
  seeded config or the grammar changes what a capture can judge; nothing measures that it did. A forgotten raise leaves a
  build the old runner gave up waiting on the operator's Capture again, as before this change.
- **A box on the older runner:** the ladder repeats about every seven hours while the box runs an older runner (section
  4). While a box runs an older runner, a given-up build raises no push and no item. It stays untrusted, so a child's
  permission prompt on it is refused and reaches the operator in the pane, as for any untrusted build, and the Test box
  card shows why. A box that never takes the newer release re-runs the ladder for as long as it lags.
- **The `startup` and `/compact` labels are measured on 2.1.330 to 2.1.332 only.** A later build that labels its first
  SessionStart otherwise, or drops `status` at `/compact`, fails its capture by name (the safe direction) until the
  grammar is ruled again.
- **The page's amber row** for a build given up under an older runner still reads "ccrc has stopped retrying" during the
  four-hour wait before the runner rule sends it again; the page reads the rows alone and does not know the sessions'
  builds. The item and the push are no longer raised for it.
- **Queued builds no session runs stay queued** in the record, untried. They no longer cost a try or shape the console's
  line; removing them is not this piece's.

## 9. Fix round 1 (review 4392, the coordinator's rulings of calls 2363 and 2364)

| Finding | Where it went |
|---|---|
| F1, Capture again on a build no session runs | The door's `detail` and feed line, the page's result line (section 5); a door case and a page case (section 7) |
| F2, the older runner's ladder repeats | Ruling B: no migration; a give-up tells only when the current runner judged it (section 4); the lane test renamed for what holds; cases and mutants R3, R4; the open items settle at the requeue (the coordinator's addition), mutant R8 |
| F3 residue | The two comments in `shared/claudeBuildTrust.ts` that said only the operator's Capture again sends a given-up build |
| F4, the `status` excuse | Narrowed to the SessionStart whose `source` is `startup`, as measured on the three builds (section 3); a `/compact` case; mutants R5, R6 |
| F5, the mutation count | Section 7: G2b and G6b as rows of their own |
| F6, the note | (a) the permission-mode chain through the transcript reader (section 6); (b) the three more status readers and `_ws_status`'s own answer (section 3); (c) the page file's header now describes the blocked rule |
| F7, a build mid-ladder at a raise | Section 4 |
| F8, older builds | The scripted build's pre-2.1.330 mode and its runner case, mutant R7; departure `capture-used-percentage-required-once` (section 3); the spec's Table 4 caption |

## 10. Fix round 2 (review 4396, the coordinator's ruling of call 2372)

| Finding | Where it went |
|---|---|
| F1, a lane case silent for the wrong reason | Its seed names the current runner (section 7); mutant R9 reds it by name |
| A1, the scripted build's claim | Its header and section 7 say what the runner case pins, what is tolerated and pinned at unit level, and that the no-mode default never runs |
| A2, comments and counts | The door's comment (the `detail` comes with every accepted requeue); the item's two comments in `untrustedBuildItem.ts` and the lane's raise comment name the current-runner condition; section 7's G1 and R5 sentence, 32 distinct mutants in 33 rows, R3's lane count, R8's approval count, the changed lane expectation |
| A3, the older-runner silence | Worded in `shared/claudeBuildTrust.ts`, the lane's header, section 4 and section 8: no push and no item, the build untrusted, its children's prompts in the pane, the card saying why. No behaviour changed |
| A4, the F4 evidence | Section 3 says where the recordings came from and that the `/compact` case is synthetic; a known limit in section 8 |
