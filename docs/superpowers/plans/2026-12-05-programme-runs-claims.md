# Programme screen wave 2: the Runs & claims tab

**Plan** · 2026-12-05 · Desktop polish wave 235 · Spec: `2026-12-03-programme-work-map-design.md` (approved 2026-12-04,
section 4 and section 5's look; section 6's wave 2). Wave 1: `2026-12-04-programme-work-map.md`.

## In short

The programme screen's **Runs & claims** tab becomes two panels in the console's own look. **Runs** is a table, newest
first, each work run with the review runs that read it indented beneath, and every closed run folded into **Finished**
below. **Claims** lists this programme's active and recently lapsed claims, with a **Break** on an active one through the
existing operator door, behind a confirmation that names the holder and the path. Stored secrets stay at the tab's foot.
**Mail is not in this wave** (the coordinator's ruling on section 10): no console read gives a programme's mail today, the
read section 5 proposes is approved in principle, and it ships with the Mail panel in a wave of its own, so this wave stays
in the PWA. Every fact and action the tab has today stays reachable, and the tab also takes the screen's carries from the
two wave 1 reviews (section 8).

```mermaid
flowchart TB
  T["Runs & claims tab"] --> R["Runs panel: live rows, reviews indented, notes line"]
  T --> C["Claims panel: active and recently lapsed, Break"]
  T --> S["Stored secrets (as today)"]
  R --> F["Finished fold: closed runs, newest close first, paged"]
  R -.->|a row opens| P["The run's page: Abandon, Reclaim, Keep"]
  C -.->|Break| B["Confirmation naming holder and path, then POST /api/claims/:id/break"]
```
*Figure 1. The tab after this wave. The Mail panel and its read come in the next wave.*

## 1. Starting point (read before writing this plan)

No knowledge graph exists in this tree (the sweep's last pass skipped it on budget), so there was no graph query to make;
the code was read directly.

| What | Where it is today |
|---|---|
| The tab | `pwa/src/ledgers/ProgrammeScreen.tsx`: the `runs` panel draws `ProgrammeRunsSection` then `StoredSecretsSection` |
| Today's Runs | `ProgrammeRuns.tsx`: `ProgrammeRunsSection` lists `openWaves(open)` (`fleet/runWords.ts`: one entry per wave, newest wave first, reviews nested, an orphan review on its own), each a `RunRow` (`screens/RunRow.tsx`) or a `StuckRow` with **Abandon** (`screens/StuckBand.tsx`, `AbandonSheet`); then a "Closed waves" fold of `ResultRow`s from `GET /api/runs/find` (`scope: 'closed'`, `limit: 50`, no paging) |
| The run page | `screens/RunDetailScreen.tsx` at `runPath(id)`: Abandon (open runs), the review-cap lift, Resume, the child reclaim facts, the signals (suite) read |
| Runs on the wire | open runs: `RunSummary` on the fleet socket's runs frame (`useHeard`); closed runs: `RunHit` from `find` (no `items`, `reviewCap`, `handoffCommit`, `lastMoveAt`, `stuck`, `health`) |
| Suite | `RunSignals.signals.suite` from `GET /api/runs/:id/signals` (session or box token), **one run per read**; the console's client is `api.runSignals` |
| Ticket of a run | `runs.ticketId` exists in the database but is **not on `RunSummary` or `RunHit`**. The plan read (`useWorkRead`, which the screen already holds) names a ticket's current run (`WorkItemView.runId`) and its last failed run (`WorkItemView.lastFailedRunId`). It carries no done run: `WorkItemView` has no done evidence, so a ticket's done run is not joined (corrected after the first review) |
| Claims | `GET /api/claims` (session or box token): no `project` answers every project's **live** rows; `?project=` answers live rows plus `recentlyLapsed` (lapsed within `CLAIM_LEASE_MS`, an unswept one included). The console's client is `api.claims({all?})`; its one reader is the fleet's `HotFilesStrip` (live rows, polled every 30 s), which says the break door is "deliberately unnamed everywhere" |
| Break | `POST /api/claims/:id/break`: one of the four ungated operator doors, session-gated when sign-in is armed, no body read. Answers `200 {ok, state:'broken'}`, `400 bad-request`, `404 unknown-claim`, `409 claim-terminal` (with the row's `state`), `501 not-configured`; the gate adds `401 unauthenticated` and `403 foreign-origin`. **No console client exists** |
| Mail | `GET /api/mail?program=` answers a programme's thread (`mailForProgram`: deliveries of mail naming one of its runs, newest first) but is **box-token only**, so the console cannot call it, and it carries no body. `GET /api/mail/:id` serves a body to a signed-in console only for the Overlord's recipient-only mail. The session socket carries one session's outstanding mail, no body. **No console read gives a programme's mail** |
| Tones | `workTreeWords.ts#STATE_TONE` and `toneOf`: the one state-to-tone table, read by the Work map's pills (`.pw-pill[data-tone]`, `programmeWork.css`) |

## 2. Files

Deciders are pure (L1) in words or policy modules; components only draw (L4); one client per door in `lib/api.ts` and one
reader per answer. No new package, font, colour token or animation; `ui/src/styles/tokens.css` untouched.

| File | New / changed | Owns |
|---|---|---|
| `pwa/src/ledgers/stateTone.ts` | **new**, L1 | **The one state-to-tone table**, moved here whole from `workTreeWords.ts` (`STATE_TONE`, `toneOf`, `TONES`) and extended with the claim words (`active`, `lapsed`, `released`, `broken`); the mail delivery words come with the Mail wave. The Work map's pills and this tab's pills read it; `workTreeWords.ts` keeps no copy and no re-export |
| `pwa/src/ledgers/runsTable.ts` | **new**, L1 | `runsTableOf(open, closed)`: **the order and the nesting** (live rows newest first by run id; each work run's reviews beneath it, newest first; a review whose work run is not live stands as its own row naming the run it reviews), **the Finished fold** (closed rows newest close first, their reviews nested the same way; `finishedStartsOpen`: open only when no run is live), and **each row's facts** (`runRowFacts`), each field with where it came from or why it is absent; `ticketsByRun(view)`: the plan read's run-to-ticket join, and `runTicketsOf(read)`: that join with why a run has no ticket, by the plan read's state (added in the first fix round) |
| `pwa/src/ledgers/runsClaimsWords.ts` | **new**, L1 | every word of the three panels: column names, "2 of 3 rounds", "3/5 items", "handed off at 1a2b3c4", "Finished · 48", "Show 20 more", the claim's lease line, the mail row's line; **the Break refusal table** (`BREAK_REFUSAL_TEXT`, one sentence per refusal word, section 4) |
| `pwa/src/ledgers/claimsTable.ts` (built as `claimsPanel.ts`, renamed: beside `ClaimsPanel.tsx` it is one file on a case-insensitive disk) | **new**, L1 | `programmeClaimsOf(answers, runIds, now)`: **which claims belong** (a row whose `runId` is one of this programme's runs, live or closed), their order (active first, then lapsed, newest first), **the lease words** (`claimLease`: active "expires in 12m", an unswept expired row "lapsed", a lapsed row "lapsed 5m ago" or "lapsed at its 8-hour cap"), and `breakable(claim, now)` (state `live` and `expiresAt > now`) |
| `pwa/src/ledgers/mailFold.ts` | **new**, L1 | **the mail fold**: `mailPreview(body)` (the first two non-empty lines, each cut at 240 characters, and whether more remains), the row's words (kind, subject, state, from, to, run or "no run"), and the reader of the proposed mail answer (`readProgrammeMail`, section 5) |
| `pwa/src/fleet/claimWords.ts` | **new**, L1 | `expiresIn(at, now)`, moved out of `HotFilesStrip.tsx` (where it is local) so the strip and the Claims panel read one writer |
| `pwa/src/ledgers/RunsClaimsTab.tsx` | **new**, L4 | the tab: the three panels, then Stored secrets; mounts the tab's reads only while it is shown |
| `pwa/src/ledgers/RunsPanel.tsx` | **new**, L4 | draws `runsTableOf`'s rows: the run link, the copy of the tip, the notes line (today's row facts, section 3), Abandon on a stuck row, the Finished fold and its Show more |
| `pwa/src/ledgers/ClaimsPanel.tsx` | **new**, L4 | draws the claims and the Break confirmation (`Sheet`, as the screen's other confirmations) |
| `pwa/src/ledgers/MailPanel.tsx` | **new**, L4 | draws the mail rows, each a disclosure, artifacts as `Chip`s |
| `pwa/src/ledgers/useRunSuites.ts` | **new**, L4 | the suite reads (section 3) |
| `pwa/src/ledgers/useProgrammeClaims.ts`, `useProgrammeMail.ts` | **new**, L4 | the claims poll (`usePoll`, 30 s, as the strip) and the mail read |
| `pwa/src/ledgers/programmeRuns.css` | **new** | the tab's panels, rows, notes, pills (reusing `.pw-pill[data-tone]`), fold and sheet; each root names its ground |
| `pwa/src/ledgers/ProgrammeRuns.tsx` | changed | `ProgrammeRunsSection` and `ClosedWaves` leave; `useClosedWaves` pages `find` by its `next` cursor (50 a page) instead of one read of 50; the header's facts and the coordinator's Resume stay as they are |
| `pwa/src/ledgers/ProgrammeScreen.tsx` | changed | draws `RunsClaimsTab`; passes the plan read for the ticket join; Refresh also re-reads claims, mail and suites; the carries of section 8 |
| `pwa/src/ledgers/useWorkRead.ts` | changed (the second fix round) | hands out one value per answer (memoised on the read and the slug), so the tickets derived from it keep their identity across the screen's other renders and the Runs rows' memo holds on the screen |
| `pwa/src/ledgers/workTreeWords.ts`, `WorkMapTab.tsx`, `workTree.ts` | changed | import the tone table from `stateTone.ts`; the carries of section 8 |
| `pwa/src/fleet/HotFilesStrip.tsx` | changed | imports `expiresIn`; its header's "the break door is deliberately unnamed everywhere" becomes true of the strip only: the operator's Break now lives on the programme screen, by the approved spec |
| `pwa/src/lib/api.ts` | changed | two clients, one per door: `projectClaims(project)` (`GET /api/claims?project=`), `breakClaim(id)` (`POST /api/claims/:id/break`, no body); the `claims` client's comment stops calling the break door unnamed. (`programmeMail(slug)` comes with the Mail wave) |
| server, shared | none in this wave | section 5 moved to the next wave |

## 3. Runs (spec section 4, first panel)

One row per run, newest first (highest run id first, which is the order runs are opened). Each work run's reviews sit
indented under it, newest first, each a row of its own with the same columns. A review whose work run is not live (closed,
or another programme's) stands as its own row at its place, with "reviews #N" as a link to that run's page. At 1024 px of
panel width and up the rows are a grid under one header row; below that each row stacks its fields with a small label, so
no width scrolls sideways. A row's run number is a link (the ghost button on an anchor, `GHOST_ANCHOR`) that opens the
run's page, which keeps Abandon, Reclaim and Keep; a stuck row also keeps today's **Abandon** on the row.

| Field | Drawn as | From, for a live run | For a closed run |
|---|---|---|---|
| Run | "#412 · work · W12", the run's title when it has one | `id`, `runKindChip`, `waveLabel`, `runRowName` | the same, from `RunHit` |
| Ticket | its key, a link to the epic page when the plan names its epic | **not on the wire**: `ticketsByRun` over the plan read (the ticket whose current or last failed run is this one; the read carries no done run); "—" when none names it, its title saying why: the plan not read yet, no plan read on this server, the read failed, no plan, or the plan names no ticket for this run | the same |
| Project | the run's project, and the crossing mark when it works away from home | `project`, `crossingNote` | `project` |
| State | the state pill (`stateTone.ts`), "stuck" when the header's stuck rule holds, and what it waits for | `runStateWord`, `stuckLine`, `runWaitLine` (the run it waits behind is a link), the stuck rule the header counts (`isStuckRun`) | the close word (`closeWords`) |
| Tip and branch | the 7-character tip with a Copy button (the full sha copied, "Copied" said in a status), the branch in mono | **no live tip read exists**: the tip drawn is `handoffCommit`, the commit the run handed off at its last accepted wave-done, and its title says so; "no hand-off yet" before one; `branch` | `branch` only: `find` carries no `handoffCommit`, so the tip reads "—" with that reason in its title |
| Suite | "suite green", "suite red", "suite unrun", or nothing | `useRunSuites`: `GET /api/runs/:id/signals` for each live **work** run on arrival and when its state moves, and for each Finished row once it is drawn, answers kept for the visit, at most four reads in flight; a failed read draws nothing and says so in the title | the same |
| Review rounds | "2 of 3 rounds" on a work run | `reviewCapOf` (`rounds`, `cap`); nothing on a review run | **not in `find`**: "—" |
| Items | "3/5 items" | `runItems`, `itemTallyLabel`, `itemTallyTitle` | **not in `find`**: "—" |
| Last activity | "4m ago", the exact time on hover and in the row's notes for touch | `runLastMove` | `closedAt` |

**The notes line keeps today's row facts** that are not columns, each through its existing reader: the branch commits note
(`branchCommitsNote`), the worker's last turn (`workerSeenNote`), a dispatch in flight or stalled (`dispatchWindow`), the
resumed note (`resumeNote`), the child reclaim chip and sentence (`childReclaimChip`), the warnings (`runWarnings`) and the
spawn, graph and unmeasured chips. Three facts today's rows drew are not drawn on the row, deliberately (named after the
first review; placed exactly after the second): the dispatch age and the workspace in the row's title are on the run's page,
one tap away on the row's link; a stuck row's "holds a workspace" or "holds a session" marker was the stuck band's own row
(`StuckRow`, which today's programme page drew for a stuck run), and it stays on the Runs screen's stuck band, while the
run's page draws the facts it is made from, the workspace and the worker.

**Finished** is a fold below the live rows: "Finished · n" (n counts what `find` has answered, "48+" while a next page
exists), folded unless no run is live, 20 rows drawn at a time with "Show 20 more", and the next `find` page read when the
drawn rows reach the end of what is held. Show more is never disabled, so it keeps the keyboard's focus while a page reads; its
status says it is reading, then how many rows the press added, and the press that draws the last rows moves the focus to the
first new row (the first fix round). Each thing the status says is a fresh node in the one polite region, so a press that adds
as many rows as the last is said again; a press that draws nothing is never counted (the second fix round): a press whose page
fails after every held row was already drawn, a fold closed while a press waits, and a press while the page has failed with
nothing more held. A press can also draw rows already held and ask for the next page in the same act (50 held, 40 drawn: it draws
10 and asks for 10 more). If that page fails, the rows it drew stay drawn and their count is said, and only the part it could not
fill is dropped, so the page Try again reads draws nothing until the next press (the third fix round). A failed read keeps
today's "Could not load closed waves. Try again." with its Retry, now under Finished.

**Fields no read carries yet** (for the coordinator's follow-up list, not built here): a run's own ticket (`runs.ticketId`
on `RunSummary` and `RunHit`), a live branch tip, and `items`, `reviewCap` and `handoffCommit` on `RunHit`. The suite of
many runs in one read is the batched alternative to the per-run read above (decision 2).

## 4. Claims (spec section 4, second panel)

Read per project: one `GET /api/claims?project=<p>` for each distinct project of this programme's runs (live runs and the
Finished rows read so far; usually one or two), polled every 30 s while the tab is shown, as the Hot files strip does. Its
`claims` and `recentlyLapsed` are joined and filtered by `programmeClaimsOf` to the rows whose `runId` is one of this
programme's runs. A row whose run is another programme's, or which names no run, is not drawn.

| Field | Drawn as |
|---|---|
| Number and state | "#87" and its state pill: active (accent), lapsed (warning), released (neutral), broken (danger) |
| Path and project | each path in mono and bold, wrapping anywhere; the project beside it |
| Run | "#412" as a link to the run's page |
| Holder and intent | the holder's session id (a link to the session when it is in the fleet frame) and the intent, wrapped |
| Lease | `claimLease`: "expires in 12m" (the strip's own `expiresIn`), "lapsed", "lapsed 5m ago", "lapsed at its 8-hour cap" |
| Break | on an active row only (`breakable`): a Break button |

**Break.** The button opens a confirmation sheet: "Break claim #87? `<holder>` holds `<path>` (and n more) for run
#412. Breaking it ends the claim now; the holder is not told." with Break and Cancel. Break calls `api.breakClaim(id)`
once. On success the sheet closes, the panel's polite status says "Claim #87 broken" and the panel re-reads; the project
read carries live and recently lapsed claims only, so the broken row leaves the list, and the focus goes to the panel's
heading, never the page. A 2xx the console cannot read is not "could not be sent": the client answers `unreadable`, the
status says "The break of claim #87 may have landed; the list is read again." and the panel re-reads the same way. (The
first plan said the row would read broken; the first review measured that it leaves the list, and the fix round followed.)
A refusal stays in the sheet as one plain sentence from `BREAK_REFUSAL_TEXT`, never a bare code:

| Refusal | Sentence |
|---|---|
| `claim-terminal`, state `lapsed` | "This claim had already lapsed, so there was nothing to break." |
| `claim-terminal`, state `released` | "The holder released this claim before the break." |
| `claim-terminal`, state `broken` | "This claim was already broken." |
| `claim-terminal`, any other or no state | "This claim had already ended." |
| `unknown-claim` | "The server has no claim with this number." |
| `bad-request` | "The server could not read this claim's number." |
| `not-configured` | "Coordination is not running on this server." |
| `unauthenticated` | "Sign in again to break a claim." |
| `foreign-origin` | "The break was refused because it did not come from this console's address." |
| a request that never left, a body that is no refusal, or a word not above | "The break could not be sent. Try again." |

After any refusal the panel re-reads, so a row that lapsed while the sheet was open reads lapsed and loses its Break; closing
the sheet then puts the focus on the panel's heading.

## 5. Mail (spec section 4, third panel), and the read it needs: the next wave

**Ruled: not in this wave.** The coordinator approved the read below in principle (its gate class: no box token, the account
gate, no step-up; the withheld recipient-only body; the masking row; the census rows; the one `CLAUDE.md` sentence) and moved
it, with the Mail panel, into a wave of its own, so the one server change on this screen gets a review of its own and this
wave stays in the PWA, clear of the server-side holders. This wave draws **no Mail panel and no placeholder** for it, and adds
no mail client, reader or tone word. The coordinator files the follow-up; the proposal stays here as its record.

**No read gives a programme's mail to the console** (section 1). The narrowest read, as proposed:

`GET /api/programmes/:slug/mail` answers `{ ok: true, program, mail: ProgrammeMailRow[] }`: the programme's newest 40
deliveries, every state (the store's `mailForProgram(slug, { limit: 40, all: true })`), each the `MailSummary` the wire
already defines plus `body` (the stored body, at most `MAIL_BODY_MAX_BYTES`, 8 KiB). A mail from the Overlord's role, which
is recipient-only (`isRecipientOnlyMail`), answers `body: null` with `bodyWithheld: 'recipient-only'`.

| Question | Proposal |
|---|---|
| Ring | L4 delivery: a new routes file, `server/src/coord/programmeMailRoute.ts`, registered beside the mail routes; the read is the store's (L3), one new synchronous read of the bodies by mail id; the withholding is the existing L1 rule `isRecipientOnlyMail`; no decision in the route |
| Gate class | the console's alone: **no box token**; behind the account gate with no step-up, so it refuses `auth-off` while sign-in is dark and `unauthenticated` with no session, as the console's other reads of message bodies do (the Overlord chat's reads, the doc comment reader doors). Bodies are session-written text, and `GET /api/mail/:id` already serves no body to a console while sign-in is dark. No EXEMPT row |
| Masking | the answer hook masks it: a row in `server.ts`'s `MASKED_GET_ROUTES` and the egress inventory of the secret mask suite |
| Census rows | `box-token-census.test.ts`: the new file read as a source of its own with a hand-kept `PROGRAMME_MAIL_DOORS` checked against it in both directions, a planted box-token call seen, and no lane; it joins neither `SESSION_ONLY` nor the lane totals. The auth gate suite's derived route count moves by one. `CLAUDE.md` gets one sentence beside the doc comment reader doors. The PWA: one client, `api.programmeMail`, and one reader, `readProgrammeMail` (`mailFold.ts`) |
| Shared | `ProgrammeMailRow` and `ProgrammeMailAnswer` beside `MailSummary` in `shared/api.ts` |

**The panel.** The newest 40, newest first: the kind, the subject, the state pill and the time ("4m ago", the exact time in
the open row); from → to, and the run as a link, or "no run"; the body folded to two lines (`mailPreview`), the row a
disclosure that opens the whole body (wrapped, never scrolling sideways, its own height bounded with a vertical scroll); a
withheld body says why ("This mail is the Overlord's; its body is read in the Overlord's chat."); artifacts as `Chip`s
holding each path's last segment, the full path in the title. Read on arrival, when one of this programme's runs moves in
the runs frame (its state or `unreadMail`), and on Refresh; while sign-in is dark the panel says "Mail needs sign-in" and
the rest of the tab is unaffected.

**The read was not ruled in for this wave**, so the Mail panel is not drawn, and the rows of sections 2, 6, 7 and 9 that
name mail (`mailFold.ts`, `MailPanel.tsx`, `useProgrammeMail.ts`, `api.programmeMail`, the mail tone words, the mail edge
inputs, the server proof and the server-side collisions) belong to the next wave.

## 6. Edge inputs and their tests

Each is a test that goes red first, in the commit that touches its file.

| Input | Expected |
|---|---|
| A programme with no runs | Runs: "No run is open." and no Finished; Claims: "No claims for this programme's runs.", said only once the runs are heard |
| Only finished runs | "No run is open." and Finished drawn **open** |
| A review run whose work run is not in the frame | its own row, "reviews #N" linking that run's page; nothing is dropped |
| A claim on a run of another programme | not drawn |
| A lapsed claim (`recentlyLapsed`) | drawn lapsed, its lapse time, no Break |
| An unswept expired live row | drawn "lapsed", no Break |
| Break refused because the claim already lapsed (`409 claim-terminal`, state `lapsed`) | the sentence above in the sheet; the panel re-reads; the row reads lapsed |
| A mail with no run (the Mail wave's) | "no run", no link (the proposed read never answers one, the reader still handles it) |
| A body of 8 KiB, one unbroken line (the Mail wave's) | the preview is two lines of at most 240 characters; opened, it wraps; no sideways scroll at 390 |
| 200 runs | the browser harness: a fixture of 12 live runs (4 of them reviews) and 188 closed over four `find` pages, at 1280 and 390, `performance.now()` around each act and a long-task observer. Targets: the tab's mount to settled under 200 ms, opening Finished and each Show more under 50 ms; asserted generously (1000 ms, 250 ms, no long task over 200 ms) so the queue's loaded runners never flake; the measured numbers, against the targets, go in the note and the wave-done |
| A long path at 390 | wraps anywhere; `scrollWidth <= clientWidth` on the page and the panel |
| A suite read refused or missing | no suite word; the row's title says it could not be read |
| A claims read failed | "Claims could not be read." with Try again; the other panels unaffected |
| A run with no `handoffCommit` | "no hand-off yet", no Copy |
| The mail read refused `auth-off` (the Mail wave's) | "Mail needs sign-in"; Runs and Claims unaffected |

## 7. Proof

- **Red first** per behaviour, in the commit that touches its file: each decider (`runsTableOf`, `runRowFacts`,
  `ticketsByRun`, `programmeClaimsOf`, `claimLease`, `breakable`, `mailPreview`, `readProgrammeMail`, the refusal table, the
  tone table's new words) in its own unit file; the tab's composition and every reachable fact and action in the screen's
  suite.
- **Mutants** on a scratch clone for each new decider and guard, with the corrected runner wave 1 settled on (the clone's
  own vitest, a kill counted only on a failed test, a file that does not load an error), kept under my temp root.
- **Pictures** before and after at 390, 768 and 1280, in both skins and both palettes (Phosphor and the light one), of a
  fixture programme with live runs, a nested review, a stuck run, Finished, two claims (one active, one lapsed) and the Break
  sheet (no mail: the Mail wave's); kept under my temp root, never committed, named in the wave-done.
- **The control census**: a row per new control (the run link, the review's "reviews #N" link, Copy, the Finished fold, Show
  more, the claim's run link, Break, the sheet's Break and Cancel, the mail disclosure, the mail's run link, each Try again),
  each row shown red under a mutant that removes its variant.
- **Contrast**: each new ink measured on the ground it is drawn on, pressed and hover included; the gate stays ALL PASS.
- **Tap targets**: 44 px by hit area on both axes for every new control, with a test that reads the width as well as the
  height.
- **Storage keys** (none added: Finished's fold is held for the visit), **skin axis**, **shape** census.
- **Server** (only if section 5 is ruled in): the route's unit suite (rows, order, limit, bodies, the withheld body, each
  refusal), the census rows of section 5, the scope and single-definition guards. In any case the server's scope and
  single-definition guards run locally before the push, because they read PWA source as text.
- **Browser**: every browser file that opens the programme screen, run alone (programme page, programme work page,
  programme work tree, epic page, item navigation, one waiting page, phone bar, programme box, run tally, runs widths,
  console spacing, calls made), plus the new tab's file (layout at 390, 768, 1280 and the 200-run timing). The browser suite
  runs only in the merge queue, so these local runs are the proof.
- Tests through the supported runner, foreground, one at a time, two workers; a run killed for memory is re-run alone and
  reported.

## 8. The screen's carries from wave 1's reviews

C-numbered rows are the first review's carried findings, F-numbered rows the second review's.

| Carry | Taken | How, and its test |
|---|---|---|
| The heading order under the Goals heading (wave 1's first review, C7) | yes | the tree gets its own `h2` ("Work", visible) after the goals panel, so its phase headings no longer sit under "Goals"; a case reads the heading levels in order |
| "Nothing matches" and Clear's focus (C7) | yes | the status region is mounted empty and filled when nothing matches, so it is announced; Clear moves focus to the filter's text box; a case for each |
| The checkpoint's exact time for touch (C7) | yes | a met checkpoint's evidence disclosure also states the exact time as a `time` element; a case reads it there |
| The tabs' `aria-controls` names only a drawn panel, and the note corrected (wave 1's second review, F1) | yes | only the selected tab carries `aria-controls`; a case reads all three tabs; the wave 1 note's sentence is corrected in place under the ledger trailer |
| Refresh's goals re-read pinned (F2) | yes | the Refresh case also asserts the goals read is asked again |
| The three dead words removed (F4) | two of three | `PROVED_WORD` and `NOT_PROVED_WORD` deleted; `WORK_TITLE` stays, read again as the tree's own heading (the C7 row above); a grep-style case is not added (the typecheck finds a reader) |
| The pressed-ground contrast pairs for run pills (F5) | yes, differently | measured first: adding the done and attention label inks on the pressed ground to the gate's pressed list fails one theme (the done ink, 4.38 against 4.5), and tokens are not this wave's, so the run pill's label paints its own surface instead and the gate's lists are unchanged |
| The refusal fallbacks for the state door's two other words (F7) | yes | `not-configured` and `bad-request` get their own sentences; a case per word |
| The carried-from line's size (F8a) | yes | its own rule at `--fs-xs`; the screen's look case reads its class |
| The repeated ticket rules (F8b) | yes | the four `.pw-ticket` rules that repeat `.pw-map`'s are removed; the contrast gate still measures those inks on the raised row through `.pw-ticket`'s ground |
| The plan's stale rule name (F8c) | yes | wave 1's plan line naming `ACTIVE_RUN_STATES (as runsLineLabel)` reads `isActiveRun`, corrected in place under the ledger trailer |
| The tap floor's width pins (F3, not in the brief's list) | yes | the picker trigger and the run pill: a case reads `min-width` beside `min-height` |
| The disabled fold head's hover (F6) | yes, in the first fix round | left at first on a wrong reason (that every disabled ghost control lifts); the design system's ghost lifts and presses only when enabled, and the head lifts because this screen made it `aria-disabled` to keep it in the tab order. So it is a rule of this screen's: on the head's `aria-disabled` state, no hover or press ground and no press scale; the look case reads it |

## 9. Collisions

Read from the claims list before claiming anything; holders named by role.

| Path | Holder | What I do |
|---|---|---|
| The programme screen's own files (`pwa/src/ledgers/Programme*`, `WorkMapTab.tsx`, `workTree*.ts`, `programmeWork.css`), `pwa/src/lib/api.ts`, `pwa/src/fleet/HotFilesStrip.tsx` | nobody | claimed by this wave |
| `pwa/test/control-census.test.ts`, `tap-targets.test.tsx`, `role-census.test.ts`, `pwa/design/contrast-check.mjs`, `pwa/browser/one-waiting-page.browser.test.ts` | the browser polish wave (same programme) | a peer packet with each exact hunk, sent before the edit |
| `pwa/design/audit.mjs` (the sheet list, for the Break sheet) | the Docs reader fragment-mark wave | a peer packet with the one-line hunk |
| `server/src/coord/routes.ts`, `CLAUDE.md` | the Kit flows engine wave | only if section 5 is ruled in: a peer packet with the registration line and the sentence |
| `server/src/server.ts`, `server/test/box-token-census.test.ts` | the Overlord rows-switch wave | only if section 5 is ruled in: a peer packet with the masked-route row and the census rows |
| The Docs reader programme | its programme | its later documents panel goes under the Work map's goals panel, not on this tab; nothing here reads its documents |

## 10. Decisions for the coordinator, and its rulings

| # | Question | Ruling |
|---|---|---|
| 1 | **The mail read** (section 5): build it here, or leave Mail out of this wave | **Not in this wave.** The read is approved in principle and goes, with the Mail panel, in its own next wave. No Mail panel and no placeholder here |
| 2 | **Suite**: one signals read per drawn work run, or a batched server read | **One read per drawn work run**, at most four in flight, Finished rows read only when drawn; the in-flight bound is pinned by a test |
| 3 | **Ticket of a run**: the plan read's join, "—" where it names none | **As recommended.** The wire field (`runs.ticketId` on `RunSummary` and `RunHit`) is a follow-up, named in the note |
| 4 | **Abandon on a stuck row** stays on the row, beside the link to the run page | **As recommended** |
| 5 | **The wave 1 note and plan** corrected in place under the head commit's ledger trailer | **As recommended** |

The fields no read carries are drawn as section 3 says (the hand-off commit titled as such, never called the live tip). The
carries of section 8 are taken as its table says (F4 two of three words, F5 differently, F6 in the first fix round), the tap
floor's width pins included. The Break refusal table of section 4 gets one case per row, the unknown word included. With Mail out,
the server-side holders of section 9 drop away; the PWA census, contrast, browser and audit sheet list holders get a peer
packet with the exact hunk before those files are edited.

## Deviations found

None yet. Numbers are the coordinator's to mint; each entry here is described, not numbered.
