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
| `shared/claudeBuildCapture.ts#replayCapture` | The SessionStart copy is excused a *missing* `status` only; floor: at least one copy carries `status` as a string | Grammar, ruled YES (coordinator, mail 44113) |
| `shared/claudeBuildCapture.ts#STATUSLINE_RULES` | `context_window.used_percentage` is `number-or-null` (a new field kind); floor: at least one statusline carries it as a number | Grammar, ruled YES (same ruling) |
| `shared/claudeBuildTrust.ts` | `CAPTURE_RUNNER_REVISION` (2), stamped as `runner: revision N` just before every verdict line; `capturesToRetryForRunner` | Re-capture rule (section 4) |
| `shared/claudeBuildTrust.ts#nextCaptureJob`, `#captureBlockedBy` | Only builds a session runs are sent; the blocked line reads the queue's newest try on any row | Stale line (section 5) |
| `server/src/buildCaptureLane.ts` | Each pass requeues the builds `capturesToRetryForRunner` names (a fresh ladder), and passes the sessions' builds to `nextCaptureJob` | Lane |

**Design rule of the programme, in one line:** this adds no reliance on the harness and removes one. The capture now pins
the permission mode itself instead of inheriting the build's default, and the re-capture of a build the runner fell behind
is ccrc's own rule instead of the operator's Capture again.

## 3. The two grammar rows, and every reader of each field

The coordinator's ruling: each row loosened keeps a positive floor, and a recording without it still fails by name.

**Departure `capture-status-excused-at-start`.** The status file's `status` stays required on every copy but the one taken
at SessionStart, which may lack it (a `status` there that is not a string still fails). A recording in which no copy carries
it fails: `status file: no copy carries status as a string`. The readers of the live status file's `status`:

- `server/src/livestate.ts#readLiveStateMeasured`: a file with no `status` reads as `''`, never `idle` (D-77), so the
  unknown case fails toward work. It copes.
- ccd's `_ws_status` greps the file's bytes for `"status":"<word>"`; with no key it finds no word, the same as a file
  written mid-update. It copes.
- The session hook reads hook payloads, not this file.

**Departure `capture-used-percentage-null`.** `context_window.used_percentage` may be a number or `null`; a string, a
boolean or any other value still fails (`not a number or null`), and a recording in which no statusline carries a number,
`null` or the key missing everywhere, fails: `statusline: no copy carries context_window.used_percentage as a number`.
The readers of that field:

- `ccd/statusline-command.sh` reads it twice through jq: `// empty` for the drawn percentage (empty, so nothing is
  drawn) and `// null` for the usage record's `ctxPct`. It copes.
- `server/src/usage.ts` reads that record's `ctxPct` through `num()`, which keeps only a finite number. It copes.
- `server/src/pane/statusline.ts` parses the drawn status line in the pane, not this JSON, so it never sees the null.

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
The wait bounds a test box that still runs the older runner (a rollout half done): it judges the build again under that
runner and gives up again, so the cost is one ladder of three captures about every seven hours, never a loop, until the
box runs the newer release.

So the three builds go back once the server runs this change and their last verdicts are four hours old; the operator
does nothing.

## 5. The stale "build ccrc tried last" line

**Measured cause.** The console's line ("The fleet copy of the build ccrc tried last is not one it sends") is
`captureBlockedBy`, read on the page from the rows alone. The queue kept builds 2.1.312 to 2.1.328 `queued`: no session
runs them, the fleet's copies are gone, and every hourly try was a refused copy (`copy-refused`), each the newest try on a
queued row. Meanwhile the three current builds were not queued (given up), so the line named an old build's refusal.

**Departure `capture-queue-sends-run-builds-only`.** `nextCaptureJob` now takes the sessions' builds and sends only those,
as `capturesToRetry` already did for retries (review 3234 F5). A queued build the fleet dropped stays queued and untried,
and a session that runs it again sends it.

**Departure `capture-blocked-by-newest-try`.** `captureBlockedBy` reads the queue's newest try on any row, not only on
queued rows. A sent try whose row has since got its verdict is still the newest act. Read as no try (the earlier rule,
pinned as "a verdict row is not a try"), the line fell back to an older queued build's refusal every time a sent try
earned its verdict. That pin's expectation is changed in this pull request, with this reason beside it.

## 6. Finding: from 2.1.330 a build with no configured mode starts in permission mode auto

One reader of the hook payload's `permission_mode` exists: the Overlord sandbox check
(`server/src/continuity/sandboxCheck.ts`), which reads `bypassPermissions` as held and every other word as failed, so
`auto` reads exactly as `default` does today. `ccd` and the session hook read no such field. A session ccd spawns passes
the bypass flag, so it never starts in `auto`. Nothing is fixed there in this piece.

## 7. Tests and mutation rows

Red first, each against `main`'s code:

| Suite | Cases | Red on `main` |
|---|---|---|
| `agent/test/testbox-capture-new-builds.test.ts` (new) | The stand-in with the trailing system message, at every step; another role skipped; the seeded mode | 6 of 7 (the seventh, a conversation ending with the assistant, is a guard against over-skipping) |
| `agent/test/fixtures/fake-claude-build.mjs` (the runner suites' scripted build) | Now behaves as 2.1.330 does in all four respects, so the runner suite drives the new shapes end to end | Mutants A1, A3, G2 and G6b red it |
| `server/test/claude-build-capture.test.ts` | Each row's passing shape, its floor, the still-failing kinds, the runner line | 10 |
| `server/test/claude-build-trust.test.ts` | The runner rule, the revision reader, the queue's sessions' builds, the blocked line | 3 (the queue rules); the runner rule's cases by their mutants |
| `server/test/build-capture-lane.test.ts` | The three builds captured again and their items settled; the fresh ladder; a box still on the older runner, never in a loop; a dropped build not sent and the line cleared | all (the new exports and the queue's new argument) |

The box's fake answers in the lane suite now name the current runner, as a real box at this revision does; an answer with
no runner line is the older runner's (`OLD_FAIL_OUT`).

Mutation rows: each mutant was applied to a scratch copy of the tree, never the work tree, and the named suites ran alone.
24 mutants, 24 killed:

| Id | Mutant | Killed by |
|---|---|---|
| A1 | The stand-in reads every message (no filter) | new-builds 5 red; runner 5 red |
| A2 | The stand-in skips only `system` messages | new-builds 1 red (another role) |
| A3 | The seeded settings name no permission mode | new-builds 1 red; runner 5 red |
| A4 | The seeded mode is `auto` | new-builds 1 red; runner 5 red |
| G1 | `status` excused on every copy | replay 1 red |
| G2 | `status` excused on no copy | runner 4 red; replay 2 red (G2b) |
| G3 | The status floor dropped | replay 1 red |
| G4 | The used-percentage floor dropped | replay 2 red |
| G5 | `number-or-null` admits any value | replay 2 red |
| G6 | The used percentage back to `number` only | replay 4 red; runner 4 red (G6b) |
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

## 8. Known limits

- **The revision is raised by hand.** `CAPTURE_RUNNER_REVISION` must go up by one whenever the drive, the stand-in, the
  seeded config or the grammar changes what a capture can judge; nothing measures that it did. A forgotten raise leaves a
  build the old runner gave up waiting on the operator's Capture again, as before this change.
- **A box on the older runner** costs a ladder of captures every seven hours or so per given-up build until it updates
  (section 4), and each ladder that gives up raises its push again (keyed by attempt).
- **Queued builds no session runs stay queued** in the record, untried. They no longer cost a try or shape the console's
  line; removing them is not this piece's.
- **The PWA's page suite** was not run locally (its packages were not installed here); its fixtures keep `lastAttemptAt`
  null on every verdict row, so the new blocked rule reads them as before. CI's fast run reaches it for a `shared/` change.
