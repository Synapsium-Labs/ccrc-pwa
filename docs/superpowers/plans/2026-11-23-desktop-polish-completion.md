# Desktop Polish Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the existing chat, paste and acceptance work and make its proof visible in the programme ledger and Work plan.

**Architecture:** This is a programme closeout map, not a combined feature branch. Chat history, paste capture, composer presentation, session-helper maintenance and speed measurement remain separately reviewable. Existing feature notes and the approved speed and helper plans own their implementation details; new interfaces get their own plan before source edits.

**Tech Stack:** TypeScript, React/Virtuoso, bounded transcript I/O, the existing isolated capture runner, focused browser tests, and the programme Work plan.

**Spec:** `docs/superpowers/programs/desktop-polish.md` (Goal changes 90 and 98 record the paste and chat requests respectively; only 90 is marked operator-ratified); `docs/superpowers/specs/2026-11-04-console-speed-design.md`; the session-helper plan and acceptance gates referenced by the ledger.

## Global Constraints

- No review, claim, required-check or landing gate is waived. Do not retry, rephrase, transfer or otherwise reroute a refused operation.
- Keep browser request, terminal editor and final session receipt as separate evidence. Never retry an uncertain send automatically or discard its draft.
- A merge is not rollout or live acceptance. Record exact revisions, environments and unmeasured cases separately.
- The proposed ad-hoc credential relay is not part of this plan.

## Review Focus

- A historical ask must not acquire a current Answer control; a live question or approval must be reachable exactly once in either disclosure state (Task 1).
- A page boundary overlapping the live tail must not duplicate a turn or displace the reader (Task 2).
- A successful HTTP request with a missing late line or a duplicate final prompt must fail delivery acceptance (Task 3).
- Replacing selected content or moving through edit history must not drop or revive another paste, even when text looks exactly like a chip label (Task 4).
- A refused or unmeasured maintenance preview, or a result reporting `closes: 0` rather than actual `closed: 0` after undo, must not count as activation evidence (Task 5).

### Task 1: Finish nested tool disclosure (`chat-disclosure`)

**Files and interface:** Existing chat disclosure PR and its `chat-readability.md` task note; the transcript row and current decision surface. This task changes no history transport.

- [x] Resolve the review-handoff block through a supported disposition: the operator ruled on 2026-11-24 that the reviewer may write its finished report with the file tool, this once.
- [x] Receive and close the second review on the measured head `b9094fd7`: seven confirmed findings, eight advisories. Rule all seven in scope and send the run back for one fix round.
- [x] Fix round: re-take the lapsed claims first. Pass the pending flag only to the entry the fold singled out; draw an earlier turn's resultless call as having no recorded result; carry the kind of the live wait so an approval is never pinned to a question; the foot follow ignores a height change the reader caused. Each case red on the reviewed tip first, exactly one Answer control in both skins, the wait control measured at 360 px, and a row above the reading position changing height. Received at `cbe58fd0` (worker-reported, required checks green), including a bounded correction that holds the reader's place when a row above changes height; the third review is dispatched and nothing is accepted until it closes.
- [x] Third review closed on `cbe58fd0`: decisions sound, two scroll findings in the new place-keeping correction. One narrow round, the round limit extended from 3 to 6; received at `f21230d6`.
- [x] Fourth review closed on `f21230d6` with nothing blocking; four minor items carried to the chat screen wave.
- [x] Land only after exact-head independent review, required checks and normal queue verification. Record release verification separately. MERGED 2026-11-24T18:34:32Z from `f21230d6` as `9cf062c2`, with known limits; first carried by prerelease v0.0.1440. Run 3422 closed.
- [ ] See one disclosure per tool stretch in the motivating session once a build at or after v0.0.1440 is installed.

### Task 2: Load older chat turns (`chat-history`)

**Files and interface:** Existing transcript-tail and session websocket readers on the server; session store and virtualized chat list in the PWA. The existing websocket EOF offset stays a forward resume coordinate, not an older-page cursor.

- [x] Compare the sources against published main. Choose bounded backward reads over the existing transcript tier, not access to the separate history store. Draft the [paging design](../specs/2026-11-23-older-chat-paging-design.md).
- [ ] Independently verify the [isolated record-framing slice](2026-11-23-older-chat-record-framing.md). The worker reports local synthetic proof. No socket or UI change is authorized.
- [x] Obtain exact owner consent for the two-line agent reply hunk against the named base; it does not cover a new base, the shared protocol or the socket.
- [x] Receive the worker's local [byte-read identity](2026-11-23-older-chat-read-identity.md) implementation report. Focused passes are reported; the broader run had timeouts, and memory limits prevented whole test-project typecheck results.
- [x] Resolve the scoped handoff stop: the operator ruled on 2026-11-24 that the worker may write the three missing handoff files with the file tool, this once. The ruling covers those files only.
- [x] Receive the completed packet: the worker reports no drift against its base and re-took its two lapsed claims.
- [x] Publish both dormant slices as one ordinary pull request on the original base. PR #3274 is open at `0d685146`; the four required checks pass at that head, and the worker reports a clean merge probe and the consented change carried byte for byte. The run is at awaiting review with its first review dispatched.
- [x] First independent review, closed on the exact head `0d685146`: EOF behavior, same-handle bytes and identity, shrink behavior and the birth-time rule held; the peer-held file changed by two lines in the reply builder. Two important findings: the nonblocking-open guard has no failing test, and the identity slice is live rather than dormant.
- [x] Fix round received as one commit (`b529469c`): the worker reports a failing test for the nonblocking open, negative-birth rows, a producer-side rule that a short or empty answer carries no token, the missing framing fixtures and corrected wording. The identity slice is accepted as built, without a gate. The suite that timed out passed alone on base and tip with no timeout, on different hosts; the PR's own selection is not published. Required checks pass at that head.
- [x] Second independent review, scoped to the delta: no confirmed finding; eight wording advisories carried to the paging slice.
- [x] Enqueue through the normal route: landing verdict route Q, required checks and judge green after it, line unpaused, entry pinned at `b529469c`, queue entry read back.
- [x] First queue attempt ejected: the group run failed two server shards on one 20-second timeout each, with no conflict. Re-enqueued once after a fresh verdict, checks and line read. A second ejection with timeouts is a fix round to investigate the replaced local read under load, not a third enqueue.
- [x] Verify `MERGED` at the reviewed head `b529469c` as merge commit `01dce5c8`, with the queue's own run successful on that commit. The earlier timeouts did not recur; their cause is not established.
- [x] Receive the worker's claim-release handoff and close the run with the exact fingerprint. The plan's `chat-history` ticket closed with it; the remaining steps below are tracked by the added ticket `chat-history-paging`.
- [x] Server paging slice (run 3609; #3284 merged 2026-11-24 as `7b0dc02ff9`, two reviews, run closed): a clean record seam for the backlog, binding to the measured identity and a boundary witness, a server-signed continuation, one page in flight, independent event and reply caps, distinct end states, late replies dropped. Do not carry owner consent forward to any other change.
- [x] Before integrating into the socket, prove that the actual backlog anchor and all older byte reads can be tied to the same regular-file incarnation; also establish reconnect behavior and separate response caps. Keep the older cursor separate from the live offset. Proven inside #3284: every page read carries the backlog's identity token and a keyed boundary witness, a reconnect presents the server-signed continuation, and events and reply size are capped separately.
- [ ] (Run 3690, wave 175, dispatched 2026-11-24, ticket `chat-history-screen`.) Prove that retained older turns prepend once across an overlapping live tail, the reader keeps the same visible turn, and a truncated or unavailable older source is not shown as a complete history. Exercise both skins and verify live appends still work.
- [ ] Measure available depth in the motivating session through the supported surface. Keep reads bounded and do not promise access across all epochs or beyond retention. Coordinate any overlap with Task 1 before editing or integration.

### Task 3: Prove exactly-once paste delivery (`paste-delivery`)

**Files and interface:** Start from `docs/superpowers/programs/desktop-polish/paste-reliability.md`; extend the existing isolated runner through its supported wiring. Preserve the existing build-trust recipe and records.

- [ ] (Started 2026-11-25: wiring MERGED as `09c8f5d502`, #3347; run 3775, wave 178, dispatched with a design gate first.) Obtain exact wiring merge evidence and claim clearance before implementing an isolated paste recipe; send any shared-contract change to its owner first. Use synthetic text, a stand-in upstream, one capture at a time, a fixed deadline and cleanup on all paths. No live key, paid model call or new egress.
- [ ] Verify the oracle using a short control and multiline cases. Record the composer body, HTTP result, editor observation, and the complete received prompt body and count. A mock network success or first-line echo is not a receipt.
- [ ] If a current failure is reproduced, pin it red, repair the first failing boundary and rerun the same cases. Record cases, version, limits and any unmeasured states even if the fault is not reproduced; do not invent a diagnosis or credit chip tests as delivery.

### Task 4: Ship lossless compact paste chips (`paste-chips`)

**Files and interface:** Composer draft, compact controls and focused tests; no server send, provider or draft-lifetime change. Payload expansion feeds the existing whole-message trim, retry and conflict paths.

- [x] Choose a smaller representation that tracks pasted occurrences explicitly. Decided 2026-11-24: the field's value carries the identity (a reserved invisible marker pair around each label; pasted texts in a table keyed by the label's number; the live chips are an exact parse of the value after every change). A label without both markers is always ordinary text. Rejected: leaving the full text in the field with a summary row (lossless, but does not compact the field), a rich editable surface (larger, riskier on phones), and an attachment row (loses position).
- [x] Feasibility in a real browser before building: the worker reports native undo and redo restore the markers with the label, and a caret and selection stay off a chip's inside through ordinary movement. Worker-reported until the review confirms it.
- [x] Receive the redesign as one push (`9c61fc70`), verify the head on the PR and branch, and dispatch the fourth independent review against the mechanism rather than the earlier findings.
- [x] Read the one rerun of the failed server shard: all four required checks pass at `9c61fc70`. The first attempt was not green.
- [x] Close the fourth review on the exact head. The identity mechanism held; five important findings remain in the automatic clean-up of a chip broken by an unplanned edit.
- [x] Fix round: remove the automatic clean-up. A marker outside a well-formed chip is inert and stripped at send; a broken chip shows a notice with Undo and Dismiss and holds Send; markers are stripped only from typed or composed input; numbers are never reused for the composer's life; a pasted text is sent byte for byte. Measure the wrapped-label line delete and a composition reaching into a label in Chrome, with undo and redo read through to the intact chip. Received at `52c1c64a` (required checks green).
- [x] Close the fifth review on the exact head: nothing blocking in the reviewer's reading; eight findings, three of them untrue statements in the PR's own note.
- [x] Final small round, then the sixth and last review: correct the statements and on-screen wording, pin the hold's two reasons, fix or record the caret slip during a break, add two known limits. No other behaviour change. Received at `ea323781`; the sixth review closed on that head with nothing blocking.
- [x] Require red-first coverage for pasting into a selection ending inside a chip, literal bracket replacement, repeated label text, undo/redo, clipboard selection, and composition or recovery. Verify the exact outgoing text, order and settled HTTP request count, plus accessible expand/remove controls. Do not approve a solution that silently drops, duplicates or revives payloads.
- [x] Land only after exact-head verification and an independent acceptance decision. Keep the separate delivery goal open until Task 3 has its own evidence. MERGED 2026-11-24T15:56:08Z from `ea323781` as `8148ddc7`, with known limits; first carried by prerelease v0.0.1436. Run 3430 closed.
- [ ] Correct the note's two overstated sentences when it is folded into the ledger, and see chips working in the installed console once a build at or after v0.0.1436 is installed.

### Task 4b: Attach any type of file (`attach-any-file`)

**Files and interface:** The shared attachment-type definitions, the server's clip module and the composer's attach hook; see the [short design](../specs/2026-11-24-attach-any-file-design.md). The server file holding the upload and serve routes and the composer file are held by others and are not edited without asking.

- [x] Record the operator's request as Goal change 102, write the short design, add the ticket and dispatch run 3610.
- [ ] Replace the extension list as a gate with a rule on the extension's shape, from one definition. Keep the picture list for thumbnails and downscaling; keep the served-type table an allow-list with nothing script-capable in it. Limits stay 12 MB per file and four per message, enforced on the server.
- [ ] Pin, red first: byte-for-byte storage for an archive, an office document, a source file and a file with no extension; an uploaded page and vector image served as downloads only; a hostile name confined to the session's folder; the picker, paste and drop each staging a non-picture as a chip.
- [ ] Land only after exact-head independent review with a security reading of the upload path. Record separately which file types a session can open on the fleet box; that is not measured by this task.

### Task 4c: Coordinator waiting status (`coordinator-waiting`)

**Files and interface:** The session list's pure policy and the session header's status word; see the [short design](../specs/2026-11-24-coordinator-waiting-status-design.md). No server, wire or shared change.

- [x] Record the operator's request as Goal change 103, write the short design, add the ticket and dispatch run 3611.
- [ ] One pure rule: a coordinator whose own state is done or idle and that has a worker working or spawning reads `waiting on workers`; every other row reads as today. The words are defined once and are not the bare `waiting`.
- [ ] Pin the rule's table, the header and lamp label agreeing with the row, and the fit at 360 px in both skins. State which of sorting, the unseen-finished badge and the quiet-card roll-up were touched, if any.
- [ ] Land only after exact-head independent review.

### Task 4d: Documents in their own browser tab (`docs-own-tab`)

**Files and interface:** The app's route switch and shell frame, and the places that build a link to a document outside the reader; see the [short design](../specs/2026-11-24-docs-own-tab-design.md). The reader's frame, library bridge, export, share and the server's Docs routes belong to the Docs reader programme and are not edited.

- [x] Record the operator's request as Goal change 104, write the short design and add the ticket.
- [x] Ask the Docs reader coordinator who builds it, where Reader Mode stands and which reader files are about to change.
- [x] On its answer, dispatch one wave: document links open a new tab at desk width; a Docs route draws the reader alone; the tab raises no second copy of the console's notifications; phone widths unchanged. Answered the same day (the tab view is Desktop polish's; Reader Mode is not merged in the console); run 3633 dispatched.
- [x] Send the Docs reader coordinator the PR number when it opens. Sent 2026-11-24: #3289.
- [x] Review and land. Four reviews; MERGED 2026-11-25 as `1bab67c56f` (#3289), run 3633 closed, first release v0.0.1452.
- [ ] See it in the installed console (the operator's check, build v0.0.1452 or later).
- [ ] Tests and note follow-up (`docs-own-tab-tests`, run 3745, wave 177): the fold's guarding case, the pinned 1280 px header, the shared teardown, a true note. Dispatched 2026-11-25.

### Task 4e: Compact mail rows in the chat (`mail-rows-compact`)

**Files:** `pwa/src/session/chatItems.ts`, `pwa/src/session/MessageBubble.tsx`, the mail card in `ui/`, their tests; task note `docs/superpowers/programs/desktop-polish/mail-rows-compact.md`.

**Design:** `docs/superpowers/specs/2026-11-24-compact-mail-rows-design.md` (Goal change 106).

- [x] **Step 1: Record the goal change, the short design and the ticket**
- [x] **Step 2: Dispatch the wave (run 3691, wave 176)**
- [x] **Step 3: Review the handed-off draft PR and land it** (two reviews; MERGED 2026-11-25 as `3e08b98dfc`, #3358; first release v0.0.1460; follow-up ticket `mail-rows-followup`)
- [ ] **Step 4: The operator's check in a coordinator's chat on an installed build**

### Task 5: Finish the session-helper backfill (`helper-backfill`)

**Files and interface:** Existing helper S2 wave; retain the recorded pass IDs and pass/undo interface. Any conflict packet binds the named current base and exact edits.

- [x] Remeasure the integration conflict and path ownership. Verify publication of the exact candidate with the scoped, cleared changes and one tracked middle age-band fixture. The worker reports the cutoff mutation failed the reporting assertion without changing the close set.
- [x] Read back the exact pull-request workflow after the GitHub rate-limit backoff. It completed successfully on the published candidate, including all twelve server shards; the PR remains `UNSTABLE`. Do not count skipped steps as execution.
- [x] Verify the exact worker handoff and close the independent review on the exact head. Three lenses returned no blocking code findings; carry the advisory findings. The supported local reproduction was unavailable, and the reviewer could not independently read the consent packets.
- [x] Verify all four required GitHub checks. This is separate from the judge and from merge-group CI.
- [x] Read the exact-head structured judge verdict after backoff: the only blocking codes are `rules-mixed` on `CLAUDE.md` and `proof-not-built`. Apply the standing direction for these codes without waiving independent review or required checks.
- [x] Verify the native landing route, fresh required checks and exact unpaused pin. Read back the GitHub queue entry on the reviewed commit while the PR was open.
- [x] Verify successful merge-group CI on the exact merge commit and the `MERGED` PR at the reviewed head. Verify that the published prerelease tag `v0.0.1427` resolves to that merge commit. This does not verify installation or activation.
- [x] Verify the worker's claim-release handoff and read back the implementation run as done at the reviewed head. The separate Work ticket remains open for signed-in acceptance.
- [ ] Before activation, establish a reviewed, supported signed-in preview/pass/undo path on an S2-capable build. Record the actual post-undo `closed: 0`; a refusal, dry-run projection or different field is not evidence.

### Task 6: Read the shipped console performance (`speed-measurement`)

**Files and interface:** Existing perf counters and the documented measurement pass in `docs/superpowers/plans/2026-11-04-console-speed.md`; no new write, rollout, or logging mechanism.

- [ ] Verify the installed release on both nodes contains the relevant changes; verify a supported read-only source before sampling.
- [ ] Over a day, collect tick p50/p95/max and slowest phase, link round trip by operation, event-loop p99/max, slow routes and comparable per-tick request counts. Publish the sample window and missing observations beside any measured result.
- [ ] If a measure remains slow, record that measured result separately before proposing any additional fix.

### Task 6a: Polish the Overlord console alongside the rebrand (`overlord-console-visual-polish`)

**Design:** [Draft visual direction](../specs/2026-12-01-overlord-console-visual-polish-design.md). This is a tracking task until the design is approved, not an implementation brief.

- [x] Apply UI UX Pro Max's review order to the supplied session view and the existing design system; establish the baseline and capture the proposed direction.
- [x] Confirm the rebrand baseline with its coordinator: #3859, #3946 and #3945 are all on main. Keep the approved identity and bar compaction; the rebrand owns the upcoming import and copy changes.
- [ ] Approve the pilot direction and confirm exact claims. Use main after the session header and Landing layout have also landed. Route a change to the lockup, character, or Refined bar compaction by exact peer packet first.
- [ ] For any later change to Refined app-bar spacing, type or tab widths, run `pwa/browser/refined-bar.browser.test.ts` locally before landing. Retain the compact bands below 960 px, at 1000–1023 px, and at 1200–1279 px when eight tabs show; check the cutoffs with the New session action visible. The rebrand owns its separate band-edge follow-up unless explicitly transferred.
- [ ] Write the detailed plan and prove a session-screen pilot in both skins, light and dark, on desktop and phone with neutral fixtures and the design's accessibility gates.
- [ ] Review the pilot before opening separately scoped expansion work for programme navigation, Settings and other shared surfaces. Do not equate opening the pilot ticket with approval to change those surfaces.

### Task 6b: Finish Runs & claims review carries (`runs-claims-review-round-2-carries`)

**Prerequisite:** Runs & claims (#4318) merged at its independently reviewed head. Its separate Mail panel is not part of this task.

- [ ] Measure the grid and header at a viewport where the panel crosses its own wide-layout threshold; add a fixture picture and a browser assertion for the wide branch.
- [ ] Verify keyboard focus when a later page adds a review under an already drawn parent. Also cover Break confirmation double-press, cancellation while a request is pending, and cancellation before a re-read removes the opener.
- [ ] Keep Copy failure feedback for its intended duration and announce it on repeated failures. Do not reopen the layout or change routes for these checks.

### Task 6c: Fold programme documents into the Overview card (`overview-card-programme-docs`)

**Design:** [Overview card §2.8](../specs/2026-11-29-session-overview-card-design.md), Goal change 165. **Dependency:** Docs reader build 4 (#4335) is verified on main at `288c15e2eb`; this is not rollout. Integrate after waves 232 and 233 land and release the card seam.

- [ ] Plan the fold, count, critical Specs and Plans rows, and See all. Use the existing [programme documents handover](../programs/native-docs-reader/w101-programme-key-docs-hand-over.md) for the read, ordered keys and full-list address. Preserve the existing project Docs door when the session has no programme. No new Docs route or drawer changes.
- [ ] Pin both handover corrections: an ok result with empty `keys` is empty regardless of `keyFrom` (including `heading`); a `programme-elsewhere` response retries once only when it supplies a project. Keep unavailable keys and read failures distinct from empty, and make rows without an address non-links. Guard count and ranking, the no-programme door, and See all opening the full list through the existing Docs navigation.
- [ ] Check current claims, prove the fold and links with local fixtures, and land only after exact-head independent review. The compact drawer (#4196) is on main. For a programme page, verify the existing drawer shows the breadcrumb above the proper title without repeating the filename; do not add a title or a header in the caller. Record merge and installed-console evidence separately.

### Task 6d: Show programme documents under the Work map goals (`programme-screen-docs-panel`)

**Placement:** A separate panel under the goals, folded by default; not a fourth tab. Use the same Docs handover as Task 6c. The Runs & claims merge and release prerequisite is met. **Wave 239, run 5156,** was dispatched on 2026-12-06 after a claims read found the Work map tab and programme screen free; it plans in a task note, then builds and publishes a draft. Nothing is built or reviewed yet.

**Separate work:** The [interactive HTML build plan](2026-12-05-docs-interactive-pages.md) (#4331), page-memory follow-up (#4413), and approved libraries (#4372) are on main. Rollout is not verified. Pages cannot yet use saved state; the Docs reader programme owns frame integration and later live-data work. None of these is a prerequisite for either listing. Recheck claims at dispatch if either integration touches files shared with the Docs reader.

- [x] Verify the worker's wave-done and commission independent review (delivery 53354, 2026-12-06): draft #4452 at `dd015ea64d3db664225b2d28a7a7a83b39fbd4d9`, 13 files, the server accepted the fingerprint and run 5156 reads `awaiting-review`; review run 5169 is dispatched with the held-out panel. The head's fast run was red in one server shard the change does not touch; it was re-run once and passed (read 14:02Z), so the head's server check reads success. Built and unreviewed.
- [x] Rule on review 5169 (call 3783, mail 53383, 2026-12-06): no behaviour blocker, but three of the reviewer's rule removals survived (the read's ready gate, the project half of the held-answer key, the hidden documents slot) and an idle programme can briefly say no run names its project before the programmes row is heard. Fix round 1 covers F1 to F5 and A1 to A4; A5 is overruled. Run 5156 is back at `working`.
- [x] Answer the worker's F1 question (delivery 53389, call 3784): one additive field on the Runs section's view saying the programmes read has answered, so the panel reads until then and says no project only after; no existing field or consumer changes.
- [x] Worker pushed fix round 1 once (`d9c2fc5d8e`, 14:31Z) and sent a fresh wave-done after the fast run (18:10Z, suite green; the code-scanning JavaScript job was cancelled and re-run once, pending at the read).
- [x] Verify the wave-done and commission a fresh review (run 5187, dispatched 18:15Z): the held-out panel reads the new tip, checks the worker's reach list and names the browser files it ran.
- [x] Rule on review 5187's accepted report (call 3819, 19:00Z): accepted at `d9c2fc5d8e`, no blocker, five minor advisories. Run 5156 is at `merging`, landing entry 1198.
- [x] First enqueue (22:46Z) dropped from the merge queue at 23:17Z: the fourth browser shard was cancelled at its 30-minute job limit with every finished case green, seconds before its last file ended. Re-enqueued once at the reviewed head (call 3877, 23:22Z). A second drop on the same cause stops the retries.
- [x] Landed: #4452 read MERGED at the reviewed head (23:56Z, second pass through the queue), run 5156 closed. The worker held no claim by then and its session was already reclaimed. Not verified: rollout and the signed-in look of the panel.
- [x] Carry handed over (mail 54178, answer in delivery 54186): the fourth browser shard runs at 26 to 30 minutes on a 30-minute limit. The Overlord coordinator took the shard budget: one small wave there for a fifth shard and a refreshed times table, opened once new sessions can launch again. No wave here. Until it lands, a shard cancelled at the job limit with every case green is a timing drop.
- [ ] Carry, unowned: when the programmes read fails and no home project is known, the open panel's sentence gives no hint that Refresh may help.
- [ ] Plan the panel in its own file. Reuse the read, key order and See all address; carry both corrections from Task 6c. No coordination decisions use the result. Add the display-only reader to the existing guard list if it is in the coordination context.
- [ ] Verify the real Work map placement and fold, the successful empty and failed outcomes, and the existing Docs drawer links and heading as in Task 6c. Keep existing Work map and Runs & claims behavior unchanged. Check claims and land only after exact-head independent review.

### Task 6e: Follow up on Finished rereads (`runs-claims-review-round-3-carries`)

**Prerequisite:** Runs & claims (#4318) merged at its independently reviewed head. Keep this apart from the two earlier carry tickets and the in-wave partial-page announcement and comparator proof.

- [ ] Keep focus on a useful surviving control when a shrinking reread removes the focused Show more button without adding rows; prove that focus does not fall to the page.
- [ ] Verify and address the existing reread path that temporarily drops drawn Finished rows above the first page and refills them without a press or announcement. Also correct the stale comment naming the stuck band as a programme-page caller. No new read or operator action.

### Task 6f: Verify and fix the Finished press-ordering edge (`runs-claims-show-more-ordering-carry`)

**Reported on #4318:** A Show more press after a page answer draws but before its effects settle can add Finished rows without announcing them. This is separate from task 6e and from the partial press whose next page fails. Call 3593 keeps ordering changes out of the focused patch; the report is not a landing acceptance.

- [x] Compare the reported schedule with the prior tip. Review 5075 reproduced silent rows at both `92c2c51e58` and `3be1bad39a`: a forced jsdom schedule and scripted keyboard events in real Chrome near a page answer. The measured successful-page edge predates this patch. The closed supplement (5079) upheld it as an advisory and refuted one proposed failed-answer trim mechanism by source reading only. Human timing and key repeat, other browsers, and the failed-answer variant remain unmeasured. The focused patch passed review; this follow-up stays open.
- [ ] Pin the ordering with a controlled red-first test and match the press to the rows it adds. Check both success and failure around the page answer; keep the scripted and ordinary-input evidence separate. Preserve the stable polite region, loaded and deferred success, partial failure, cancellation and retry behavior. No new read or layout change.

### Task 6g: Add the separate programme Mail panel (`programme-screen-mail-panel`)

**Prerequisite met:** Runs & claims (#4318) merged at reviewed head `3be1bad39a` as `b831e6a90c` on main. The worker's file claims are released and run 5026 is closed. This is separate from Waiting and from the Work map Docs panel.

- [x] Receive the plan draft for the separate read-only panel. Run 5081 is working on the Mail ticket; its immutable plan copy was verified against the handoff checksum. This records receipt, not approval of any field or route.
- [x] Independently review the first access plan. The reviewer found that console sign-in does not grant ordinary mail detail, masking cannot supply that grant, a run reference alone does not prove provenance, and the proposed gate order and cache coverage did not match the existing server. Call 3622 requires a plan revision before any build go.
- [x] Independently recheck revision 2. A metadata-only projection addresses content disclosure on paper, but the role stamp does not prove which producer wrote the row. The proposed gate structure is sound on source review only; the precise unusable-secret and unmatched-cookie cases, runtime validation and early cache-header proof remain due.
- [x] Receive the provenance addendum. The frozen revision 3 checksum matched. The worker found no write-time binding for the planned run notices on the measured base and recommends against a panel for the few other notices with retained links. The addendum carries the auth table corrections and runtime validation plan; neither is implemented or runtime-proved.
- [x] Independently verify the provenance inventory. Source review at the pinned base confirmed no exact write-time binding for the planned run notices. A runless timer pack need not belong to one programme; the current close-warning row links through delivery ID and does not reverify its claimant in the send transaction. Call 3626 parks the read without reducing scope. Run 5081 remains open at planning. The worker reported releasing the plan claim and cancelling its renewal timer; the coordinator verified no live or recently lapsed claims remain for the run or worker.
- [ ] Land a separately planned and reviewed forward-only writer prerequisite with useful notice coverage. Start the design review with a narrow producer slice; require a verified run binding to drive the mail and provenance in one transaction. No historic backfill or retroactive binding on dedupe. Preserve producer guards and test rollback. A writer pilot alone does not reopen the reader.
- [ ] Rewrite and independently recheck the read plan against the landed writer. Exclude absent or conflicting provenance, resolve both run and mail request links, and exclude disagreeing request IDs before the cap. Require armed sign-in and an authenticated console session; the box token cannot substitute or widen the answer. Distinguish an empty session token from a nonempty unmatched token, verify numeric domains at runtime and keep the early no-store proof. No coordination or mail mutation; session activity refresh is separate. Subjects, previews, bodies, participant names, artifacts and ordinary mail remain open; a limited notices view does not meet them.
- [ ] Recheck current and recently lapsed claims before build. Pin the access policy and route census with neutral fixtures: auth off, signed out, box token only, programme isolation, and protected content absent from the serialized response, not merely the UI. Prove the newest-40 cap, delivery state, fold, empty and unreadable states, keyboard use and phone layout. Record exact-head review and merge separately from signed-in acceptance.

### Task 6h: Measure repeated Runs & claims draw-budget misses (`runs-claims-draw-budget`)

Two hosted logs confirm the final Show more draw exceeded the strict 250 ms budget on the 200-run, 390 px fixture. Both runs drew all 188 Finished rows. This is separate from Task 6f's missing announcement. The cause remains unverified. Wave 238, run 5155, is linked to the Work ticket and queued for a measurement-only comparison. Dispatched on 2026-12-06 to a fresh worker. The local baseline and a second measurement are in: the step on the final press is the focus move made when Show more leaves (worker-measured, not reviewed). A third measurement traced the step to the scripted press itself: it is made from the top of the page, so the focus move scrolls the page and a scroll listener pulls a pending layout into the timed window; a real press shows no step (worker-measured, not reviewed). The worker built a change to the check's stimulus only, with the budget unchanged, and published it as draft #4454; its independent review (run 5171) found no behaviour fault and the change is accepted (call 3787), waiting its turn on the landing line. It is not landed.

- [x] Verify the hosted evidence. The first merge-group run (47560131131, job 145799250248, #4381) measured 253.7 ms; its head changes no PWA or UI files against its parent. The PR left the queue after that run failed and merged after a later entry. The second run (47582484424, job 145869913243, #4372 at `3ccfcf01a3`) measured 287.2 ms and the job was cancelled; the head's parent diff touches only a Docs proof case and note.
- [x] Receive the local baseline on unchanged main (delivery 53246, worker-reported, not reviewed): 24 runs of the existing case in four conditions (alone, with five neighbouring files at two workers, the same at one worker, the whole file alone), all 188 rows drawn every time. The budget was missed in 12 of 24, and the miss tracked CPU pressure more than the condition: every sampled run at 38% pressure or more failed, every one at 8% or less passed with the final press at 87 to 111 ms. Limits: the box was never quiet, the first twelve runs have no pressure reading, three to six samples a condition, one browser build, a capped test slice unlike a hosted runner.
- [x] Read the two hosted jobs' own timing lines (the coordinator, one bounded read). At 390 px the first hosted run pressed 19 to 37 ms seven times, then 85, then 253.7, with four long tasks; the second pressed 72 to 106 ms eight times, then 287.2, with sixteen. The second looks like a loaded runner; the first does not. In every line compared, hosted or local, quiet or loaded, the final press costs about twice the one before it or more.
- [x] Explain the final press (delivery 53278, worker-measured, not reviewed): only the ninth press removes the Show more control and so moves focus to the first new row's link. With that one focus call made a no-op in a scratch probe page, the ninth press cost the same as the eighth at 390 px; the call itself took 41 to 205 ms, which fits both hosted steps. The 1280 px step in the second hosted run is not explained.
- [x] Rule on guard or product (call 3769): the focus move stays inside what the budget measures; the guard, the 250 ms budget, the row count and every assertion are unchanged. The open question is on the product side.
- [x] Find why the following frame is paid again at 390 px (delivery 53309, worker-measured, not reviewed): the scripted press is made from the top of the page, so the focus call scrolls the page 49,503 px, and a window scroll listener registered by every closed sheet forces the press's pending layout into the timed window. A real pointer press has the control in view, does not scroll and shows no step. At 1280 px the page never scrolls and no variant shows a step. Not explained: what dirties the 12 layout objects again, why that layout costs 30 to 40 ms, and the second hosted run's step at 1280 px.
- [x] Rule on the third report (call 3773, mail 53310): only the check's stimulus changes. Each timed press is made with the control in view; the focus move stays inside the timed window; the 250 ms budget, the 188 rows, every assertion and every deadline are unchanged. No change to the shared sheet primitive in this wave and no fourth measurement step.
- [x] Worker builds the stimulus change with a load-independent assertion that goes red when it is removed, shows the budget case still goes red on a seeded draw regression, writes the task note, pushes once and opens a draft (draft #4454 at `1469bc291a69f5ef079e01bb23e7c9d026168c30`, delivery 53362; the teeth and the timings are worker-measured, not reviewed).
- [x] On wave-done: re-measure the fingerprint and commission the independent review (run 5155 at `awaiting-review`; review run 5171 dispatched 13:52Z).
- [x] Rule on the review report (review run 5171 at `1469bc291a`, call 3787): accepted. No behaviour finding; the reviewer's own two mutants went red at both widths; two wording errors in the task note are corrected on the ledger pull request after landing. Run 5155 is at `merging`, entry 1190 on the landing line, the pull request a draft until its turn.
- [x] Enqueue on this entry's turn (16:06Z): binding ready for entry 1190 at `1469bc291a`, probe against main `b0be3c89df` clean, verdict `ROUTE Q`, required gate 0, queued at position 1.
- [x] Read the queue's first answer (dropped, 16:37Z): no case failed; the last browser shard passed 40 of 40 files, the changed file included, and was cancelled at its 30-minute job limit. Re-enqueued once at the same head (call 3802, 16:40Z).
- [x] Read the queue's second answer (17:15:54Z): #4454 MERGED at the reviewed head `1469bc291a`, merge commit `6845e07d7e`. Run 5155 closed as done and released (17:19Z); the worker is told to release claim 9811.
- [x] Correct the note's two sentences and its limits (ledger pull request #4460, 17:36Z): the empty dependency list, the six Drawer roots of which five are the app shell's, and the out-of-view press added to Limits. Checked against the installed library before writing: the listener's effect has an empty dependency list. The root count is the review's.
- [x] Read #4460 MERGED at its pushed head (18:26Z: merged 18:21:54Z, merge commit `532824d789`).
- [ ] Not verified: rollout of the merged build to the boxes. The change is a browser test and a task note, so there is no signed-in acceptance to do.
- [ ] Carry: closed sheets register window scroll listeners that read the scroll position (`ui/src/primitives/sheet.tsx` over the drawer dependency). The carry also owns measuring a press made with Show more out of view (assistive activation, a restored scroll position), which no case covers. Not assigned.

### Task 6i: Restore wider session transcript prose on desktop (`desktop-transcript-prose-width`)

**Wave 237, run 5108.** The 2026-12-05 operator steer is recorded in Goals modification 194 and the Work ticket. The local-only dispatch timed out on 2026-12-06, but the server recorded the start. Read-back after the worker's first status confirmed the binding and `working` in both Runs and Work. The brief does not authorize publication.

- [x] Trace the reported narrow column on a wide console to #4137 (wave 228). It replaced the desktop Refined 90ch and Instrument 100ch prose caps from #2412 with a shared 54ch cap at every width. The wave's fixture measured 537 px after the change versus 895 px (Refined) and 908 px (Instrument, pane-limited) at a 1280 px viewport. This is source and recorded fixture evidence, not a fresh measurement of the installed console.
- [x] Receive red-first fixture evidence from the worker on base `8c54e7df77eaed6fca44a18a8ce559d7ca5eb39e` (delivery 52557). The worker reported 14/53 browser cases and 2/11 CSS-rule cases failing as expected before the fix. In a scratch copy with the proposal applied, the worker measured 537 → 895 px in Refined and 537 → 908 px in Instrument at 1280 px; opening Overview at 1600 px limited Refined to 848 px. Phone prose at 390 px stayed 358 px in both skins, with no horizontal scroll. These are worker-reported fixture results, not an accepted review or installed verification.
- [x] Receive the worker's report of wave 232's explicit approval for the exact packet (mail 52553, holder reply delivery 52559). The approval covers only the named base and patch in wave 237's workspace, neither claim transfers, and there is no merge order. A changed hunk or base needs a new check.
- [x] Receive the local implementation and verification report (delivery 52576). The worker reports 21/21 targeted unit checks, 167/167 targeted Chrome checks, a clean PWA typecheck, and exit 0 from the PWA production build. Widths match the scratch result; Instrument reached 994.5 px at 2560 px, and the 390 px phone width and desktop/phone bubble and attachment caps were unchanged. The coordinator verified the worker's branch still points to the named base and that no corresponding remote branch exists. The implementation is uncommitted; none of this is independent product review.
- [x] Authorize one commit, push and draft PR for the tested five files on the holder-approved base during the operator's eight-hour Desktop polish window ending 19:04 UTC on 2026-12-06 (call 3747, mail 53162). The original brief was local-only; this follow-up does not authorize another wave, merging or rollout.
- [x] Verify the draft exists as reported: #4449 at head `e0a8d2ff7893c6124d5f494ae36114d6dd907716`, open, draft, base `main`, exactly the five reported files (delivery 53203, read by the coordinator on 2026-12-06). The exact head's checks are not yet measured.
- [x] Verify the wave-done and commission independent review (delivery 53251, 2026-12-06): the server accepted the fingerprint at that head and run 5108 reads `awaiting-review`; review run 5161 is dispatched with the held-out panel. The head's fast run was red in one server shard (three timeouts in a file the change does not touch); the failed jobs were re-run once and the result is not in.
- [x] Rule on the accepted review report (review run 5161 at `e0a8d2ff78`, call 3770): accepted. No confirmed finding; the reviewer's own mutant went red at desk widths only and its own measurements match the worker's. The opened compaction recap body follows the desk measure with the rest of the assistant's prose. Two stale comment passages are carried to the next touch of the block. Run 5108 is at `merging`, entry 1187 on the landing line, the pull request a draft until its turn.
- [x] Enqueue on this entry's turn (2026-12-06 14:18Z, delivery 53408): conflict probe against main `d26667b09c` clean, verdict `ROUTE Q`, required checks exit 0, line binding ready for entry 1187 at `e0a8d2ff78`, queue read-back `QUEUED`. Enqueued is not merged.
- [x] Read the queue's answer (delivery 53439, 14:48Z): dropped. One browser case went red in the queue's run, the reopen of a chat at Instrument 1280 px resting 10 px short of the foot; it passes on main without the change. Pull requests skip the browser cases, so this was the first run of the whole browser suite with the change. One sample; cause not yet shown.
- [x] Send the wave back (call 3790, mails 53440 and 53441): pull request a draft, run 5108 at `working`, entry 1187 ejected. The worker reproduces with and without the change first, fixes the cause with the case unchanged, and runs the whole browser suite locally before its wave-done.
- [x] Rule on how wide the fix goes (call 3794, 15:41Z): the settle-end path only. The worker reproduced the queue's red at 4 of 5 runs with the change and 0 of 5 without, and traced it to the list leaving a reader short of the foot when a prepend settle ends.
- [x] Read the worker's paired measurement of the first open (delivery 53601, 17:08Z). Instrument 1280 px first open rested 27 px short in 7 of 10 runs with the change and the first fix, 3 of 4 with the change alone, and 0 of 10 on main's behaviour, at loads from 5 to 41 on both sides. The first fix alone left the reopen case green in 2 of 10 runs.
- [x] Rule the wider fix in (big call 3806, 17:09Z): the same decider also keeps a reader at the foot on a late height change, inside the column's opening settle only, at every width. A reader not at the foot is never moved and a reader's own input ends it at once. Ten of ten runs at the foot at all four views before anything is published; any miss is a stop.
- [x] Withdraw the whole-suite requirement (call 3803, 17:00Z): measured at over a day on this box. The wave-done instead carries the browser files the change can reach, each run alone, and every red compared alone at the tip and on a clean main.
- [x] Rule on its browser evidence (17:09Z): the decider is shared by lists, so after the push and the fast run the worker dispatches one hosted full run, once, on the same terms as wave 240.
- [x] Read the ten runs with both fixes (17:46Z): the first open is at the foot in 10 of 10 at all four views; the Instrument 1280 reopen is still 10 px short in 4 of 10, and 0 of 10 on main. Stopped before publishing.
- [x] Rule one measurement (call 3809, 17:46Z): temporary diagnostics only, to show which path takes the last 10 px growth and why no write follows it, against main at the same frame. Nothing built or published until the cause is mailed.
- [x] Rule on the measured cause (call 3816, 18:16Z): the second fix wrote to the foot inside the height report, before the page had the reported height, and the browser clamped it. It now acts in the frame after and never against a page still short of that height.
- [x] Ten of ten at the foot at all four views, first open and reopen, before the one push (`7242842f8f`, 18:53Z). This is the worker's report; review 5195 runs the reopen case itself.
- [ ] Carry, unowned: Refined 1280 px first open rested short on main too (45 px in 1 of 10 runs). With both fixes it was at the foot in 10 of 10, and main did not miss in that stretch either, so ten runs do not show the size of the effect.
- [x] On the fix round's wave-done: re-measure and commission a fresh review that checks the phone widths, the list of lists on the changed path and what browser files it ran (run 5195, dispatched 20:22Z). The hosted full run on the branch alone is red in one server case, the deviation reference guard, because the branch's base predates main's definition of D-9445; the pull request's fast run on the merge with main is green. No absorb was asked for, since no conflict is measured.
- [x] Rule on review 5195's accepted report (call 3851, 22:04Z): fix round 2, narrow. The reviewer measured the reopen case at the foot in 20 of 20 cases, and one defect: a reader who left the foot is taken back when the column's settle restarts before an older page's settle ends, because that arm reads a copy of the pinned mark. Two corrections to the lines above, from the same report: only the session transcript uses the changed path, so the decider is not shared by lists; and the foot follow acts during the column's settle, which covers a width change and a skin switch as well as the opening.
- [ ] Fix round 2, with the worker: that arm reads the live mark, pinned by the reviewer's case. A second order (the reader leaves by a scroll with no input event) is measured before anything more changes. Five rules the first round added get a case each, red on removal. One test title loses a mail number; the pull request text describes the whole change and its known limits.
- [x] Rule on the second order (call 3852, 22:10Z): no second condition. During the column's settle a scroll with no input from the reader counts as the list's, as main already decides, so a reader still marked at the foot is returned to it at an older page's settle end. Both variants are pinned and the pull request text says so.
- [x] The worker stopped before the round's push (delivery 54279, 2026-12-07 00:31Z): points 1 to 5 are built and their unit cases pass, but the foot browser file run whole is red in 4 of 5 runs on the branch (a reader at the foot who closes the newest stretch is left 96 to 97 px above it, four times; once 662 px after the view shrank) and 22 of 22 in 4 runs with main's behaviour. The paging browser file read 46 of 46 three times. Nothing committed or pushed.
- [x] Rule (call 3888, 00:33Z): measure the split before anything else, measurement only: the foot arms without the prose declaration, and the declaration without the arms, four whole runs each. No product change and no push; draft #4449 stays at `7242842f8f`.
- [x] Read the split's counts and rule: a one-place correction inside this round, or the approach to the width goes to the operator as an item with the measurement. No further round is promised. Ruled (call 3891, 2026-12-07 01:17Z): the split told nothing apart, so one correction at the one place the recorder showed, inside this round.
- [x] The round is pushed and reported (2026-12-07 02:46Z): draft #4449 at `3ec7a2bfda`, the advance accepted, run 5108 at `awaiting-review`.
- [ ] Commission the third review, of the round's changes only. It is the last: another behaviour defect in the foot follow sends the approach to the width to the operator. Held (call 3893): no new session starts on the box, item 969; the brief is written and gated.
- [ ] Carry, unowned: the foot answer inside a height report still writes inside the report, as on main. The cause the worker measured for the other answers could apply to it; no failure is measured.
- [ ] Carry, unowned: two whole-file browser reds in the reviewer's loaded runs (one foot case at Refined 1280, one older-chat paging case at Refined 390) did not reproduce alone at the tip or the base. The worker re-runs both files whole in the fix round. Re-run (2026-12-07): the paging file is clean, 46 of 46 three times; the foot case is the branch's own, see the lines above, and is no longer unowned.
- [ ] Rule on the third review's accepted report, then land on the landing line's turn.
- [ ] Read the pull request MERGED at the reviewed head, then close run 5108 and have the worker release its claim. Verify both skins on phone, laptop and wide desktop, including a narrowed pane, and check that phone wrapping, alignment, wide content, tool disclosure and the composer stay unchanged. Record landing and signed-in acceptance separately.

### Task 6j: Publish the Overview card's Browser switch and row acts from the wave 232 hand-over (`overview-card-browser-switch-publish`)

Wave 232 (run 4950) built and proved its work locally and never committed: its worker's rules need the operator's own typed line, the operator ticked item 939 for it on 2026-12-05, and the line never reached that session. The worker wrote a hand-over snapshot (one unified diff of its tree against its base, with a checksum and a note of what is proved and what is not). Wave 240 publishes that same work as a draft through a fresh worker. It is a publication of existing work, not a redesign: no new behaviour, layout, word or token beyond the snapshot.

- [x] Verify the snapshot (the coordinator, 2026-12-06): the patch's checksum matches its note, it lists 76 paths on base `74d111841a`, and an apply check against main at that time took everything except one architecture-map cell that had since changed on main.
- [x] Rule that the changed opener hunk in the Docs drawer browser cases needs no holder approval (call 3757): its last holder released the path on 2026-12-05 and nobody holds it; the hunk is named to the reviewer instead.
- [x] Open and dispatch wave 240 (run 5164, call 3771, 2026-12-06): bound to a fresh worker on the first dispatch; wave 232's worker told to keep its claims and answer one packet.
- [x] Wave 240's worker applied the snapshot on fresh main, redid the one architecture-map removal against main's current cell, got the holder's yes for the paths wave 232 still claims, and published one draft (#4457 at `a853ad295f`, one push). This is the worker's report; review 5188 checks the publication's fidelity and its proof.
- [x] Rule on its browser evidence (call 3804, 17:05Z): the change reaches 50 browser files, every one that opens a session path, and 35 of them would take several hours locally. One hosted full run on the draft's head instead, dispatched once by the worker; its checks land on the head the landing verdict reads, so every red there is re-run green or named.
- [x] Rule on the fast run's second red (call 3808, 17:41Z): four self-update cases timed out at 20 s in both attempts; three of them did the same in a documents-only queue run earlier in the day. Wait for the hosted full run, then one last re-run of the fast run's failed job; a third red is a stop and the coordinator measures main.
- [x] Verify the wave-done and commission independent review with the held-out panel (run 5188, dispatched 18:35Z): draft #4457 at `a853ad295f`, the hosted full run and the fast run's third attempt green at that head. The review names the changed opener hunk and the interaction with wave 237's three shared files, and checks the worker's reach list.
- [x] Rule on review 5188's accepted report (call 3825, 19:42Z): fix round 1. The review reports the branch cannot land as measured. Fidelity, scope and hygiene are clean; four behaviour findings sit in the snapshot's own code.
- [ ] Fix round 1, with the worker: focus rests on a named place after Restore and after Archive turns into Restore (the second measured first), a case pins the screen's own focus wiring, and the switch draws the word it wrote until the record carries it. An unreadable or unknown browser record stays Off with its note, pinned by a new case. The note, the pull request text, stale comments and one mutant count are corrected.
- [x] First wave-done of the fix round (22:35Z, call 3863): not advanced. The one push is red in a required check, on a whole-tree form guard the new focus browser file misses. One more push is licensed for that two-line fix.
- [x] Second wave-done of the fix round verified (2026-12-07 00:12Z): draft #4457 at `cfe1c4d180`, its fast run green on that head, the four required checks passing, the merge probe clean. Run 5164 at `awaiting-review`.
- [ ] Second independent review: run 5241 opened and its brief written, but the dispatch died after the reviewer's workspace was made and before a session started (00:13Z). Not retried; item 962 raised, then replaced by item 969 (02:53Z), which covers both waiting reviews. Dispatch once the run reads bound or abandoned, then rule on the report.
- [ ] Carry, unowned: whether an unreadable browser record should draw a third state rather than Off with a note.
- [ ] Land only with every required check green on the reviewed head. Then release wave 233, which builds on this work, and put the end of run 4950 to the operator, since only the operator ends a run whose worker is alive.

### Task 6k: Timers and Work state move into the Overview card (`overview-card-timers-workstate`)

**Wave 241.** The operator, 2026-12-08: on a phone the Timers and Work state strips can fill the screen above the composer. Goals modification 196 and big call 4235 record it; spec `2026-11-29-session-overview-card-design.md` section 2.9 is the design. Today `SessionScreen.tsx` draws `TimersSection` and `WorkStateSection` in the chat strips at every width, outside the `overviewHoldsStrips` rule that moves Mail, Helpers and Tasks into the card at a desk.

- [ ] Red first: browser and unit cases that a session with a pending timer and a kept work state draws neither above the composer at a phone width and at a desk width, in both skins, and that the card (column, float and phone sheet) draws both as folding sections in the spec's places.
- [ ] Work state becomes a card section after Programme, its pill the phase, folded by default; Timers a card section after Tasks, its pill the pending count, open by default. Each drawn only when it has something to show; a failed read says so in the section. Both leave the chat strips at every width.
- [ ] The phone handle names the pending timer count beside "Overview" and in its accessible name while any is pending, and nothing when none is. The handle and the section share one read of the session's timers (one reader, no second poll), including while the sheet is closed.
- [ ] The desk's Overview button names the pending timer count the same way while the card is closed (a floating card) or folded to its rail, and nothing while the card is open or none is pending, from that same one read (the operator, 2026-12-08, item 1042, goals modification 199; spec section 2.9). Added after the first build, for the fix round, before the pull request lands.
- [ ] The run page's Work state section is unchanged; Mail, Helpers and Tasks keep their placement.
- [ ] Mutation proof: removing the strips' removal, a section's mount, the handle's count, or the desk button's count turns a named case red.
- [ ] One draft PR from the workspace branch, reviewed, then landed; verify on a phone and a desk in both skins after rollout.

### Task 7: Reconcile and close the programme (`programme-closeout`)

- [ ] Keep Goals, Work tickets and the programme ledger in sync. Backfill completed work from verified historical runs, not run counts or stale Goals wording. Do not mark a combined Goal met when only one part lands.
- [ ] Record exact review, merge, release and acceptance evidence where applicable, and name any unresolved dependency or explicitly agreed exclusion. Publish ledger changes through their own reviewed change, then close the Work plan only when its evidence meets the agreed criteria.

## Deviations found

- **D-9445 — Desktop assistant prose uses the wider per-skin measure again.** The 2026-12-05 operator steer supersedes the all-width 54ch cap from visual polish wave 228 for assistant prose on desktop. Restore the existing 90ch Refined and 100ch Instrument caps from the earlier chat-reading design at the existing desktop breakpoint; still yield to the available pane. Narrow-screen wrapping, user bubbles and attachment limits, the reading edge's alignment, and tool disclosure do not change.
