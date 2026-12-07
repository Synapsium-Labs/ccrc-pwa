# effortless-install, wave 10 (`finish-2`): the first-run screen

What the ledger should learn from wave 10 (run 5186). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w10-first-run-screen.md`, with the index's Global
  constraints and Review focus. Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md` §2.4, §2.5 and
  §2.7.
- **Built:** the console's first-run steps: "Sign in to Claude", "Add a project" and "Start your first session", each
  `done`, `open` or `unmeasured`.
  - `GET /api/setup` answers them. It reads the setup record (`~/.ccrc/setup.json`) on the server's own box, which is
    the right box for the single-box install this programme builds.
  - The Fleet screen draws them in place of its empty state until a session has ever run.
  - `/setup` draws them always.
  - A Help command in the palette, "Set up this box", opens `/setup`.
  - Doctor's `gh_auth` and the Linux linger check WARN where they failed, and linger SKIPs on macOS.
- **The one file move (coordinator's ruling, call 3814):** `FirstRunStep`, `FIRST_RUN_STEPS` and `FirstRunWire` live in
  a new L0 file, `shared/firstRun.ts`, which imports nothing, not in `shared/api.ts`, which is at its growth cap. This is
  the plan's one file move, not a deviation.
  - `FIRST_RUN_STEPS` is a derived list beside the union, because the rings suite's wire-totality census asks every
    wire union for one.
  - The same file holds `FIRST_RUN_CLAUDE_COMMAND`, the command step 1 prints while sign-in is dark, so the server and the
    panel name it once.
- **Layers:**
  - L1 policy: `server/src/setup/firstRun.ts` (`firstRunOf`), with a purity scan and planted controls.
    - The scan reads each whole import statement, multi-line ones too.
    - It refuses `Date.now`, `new Date`, `performance.now` and `process.`.
    - Each of these has a planted control.
    - The first scan missed a multi-line import and `new Date` (review 5244's F4).
  - L3 reader: `server/src/setup/firstRunRead.ts`, with injected ports.
  - L4 route: `server/src/setup/routes.ts`, with about ten lines of wiring in `server.ts`.
  - `setup/**` joins C1 (Fleet Registry & Accounts) in the architecture spec's ring-context map. Its holder agreed to it
    by peer packet.
  - `server/test/rings/fastify-l4.data.ts` gains the route file's allowlist row.
- **Remote fleet mode serves no first-run read (coordinator's ruling, call 3822):** on the server box of a two-box fleet
  the terminal finish's record is on the fleet box, so an answer from the server's own disk would show step 1 `open`,
  with a command for the wrong box, to every two-box operator. The ruling offered two forms: a reader word of its own
  ("not read on this box"), or no panel in remote mode. This wave takes the second.
  - The wire has no state for "on the other box". Folding it into `unmeasured` would still print "Run in a terminal on
    this box", and a fourth state would grow the wire and the panel beyond the plan.
  - `firstRunServedIn(fleetMode)` (L1, `server/src/setup/firstRun.ts`) answers true for `local` only, and `server.ts`
    registers the route only when it does. A remote-mode server answers 404, which the console reads as absent: the
    Fleet screen keeps its old empty state, and `/setup` says "This server does not answer the first-run steps."
  - A red-first case in the route test runs the real server in remote mode with a fixture HOME and no record: 404, never
    `open`. A local-mode control answers 200.
  - **Residual, carried by the coordinator to a later wave:** reading the record over the agent link, so a two-box fleet
    gets the panel too.
- **Gating:** the route is session-gated when sign-in is armed, like every PWA read. The auth-gate suite's route sweep
  reads `setup/routes.ts` as a routes file of its own, so its three probes cover `GET /api/setup`. The suite's counts
  move by one, with `gate.ts`'s docstring count: on top of #4357's work state doors, 410 scanned, 407 HTTP, 265 gated
  and 142 exempt. The first build missed this; the suite's completeness case caught it. It consults no box token, has no
  EXEMPT row and opens no new box-token lane. The console's account gate is unchanged (D14), and an installed box sees no
  change until its operator opts in (D8, D12).
  - The secret-mask census lists `/api/setup` as exempt, with its reason. Its answer holds two booleans, three closed
    step words and one fixed command, and no session text or file text.
- **The facts carry `unmeasured`, never a folded null:** the plan's `FirstRunFacts` had bare counts. The built one carries
  `'unmeasured'` on the project count, the fleet session count and "any start recorded", so a read that failed is never
  read as zero.
  - A session step whose evidence is unmeasured answers `unmeasured`, unless a measured count already shows a session
    ran.
  - `claude: null` in the setup record (the step has not run) answers `open`, never `unmeasured`.
  - A Claude state word the policy does not know answers `unmeasured`. The table is read with an own-property guard, so
    `constructor` is unknown too.
  - An unreadable record answers `unmeasured`; an absent one, `open`.
  - The project count is `unmeasured` when the walk listed no project and anything was left unread: the walk itself,
    the session registry (unlistable) or an entry under the projects root. A project known only through the registry
    may then exist. The first build read only the walk, so a failed registry read showed step 2 as "Not done yet". This
    was review 5244's F2.
- **"Any start recorded"** is a new read on the continuity store, `anyStart(db)`, which answers `{ok, any}` or
  `{ok: false, detail}`. It has no `CoordStore` delegate, because `store.ts` was held by another wave and the route needs
  none.
- **The panel:** `pwa/src/fleet/FirstRunPanel.tsx`, with its words in `firstRunWords.ts` (L1).
  - Step 1 prints the command in both states. While sign-in is dark it offers no button. While armed it adds the
    design system's `Button`, which opens Accounts (D-9471, below). The first build drew a hand-made anchor, which the
    control census refuses.
  - The page has one name, "Set up this box": the route title, the h1, the panel's label and the palette command.
  - Step 2 opens Add project. Its button is the Add project door under its one name, "New project", as on the plain
    block and the runs line (fix round 2).
  - Step 3 opens New session, with the first known project chosen when there is one.
  - The panel reads again when the number of known projects or the number of listed sessions changes.
  - Once the Fleet screen has listed a session in its mount, it does not draw the panel again. Without that, a first
    session that left the list (archived) brought the panel back from the old answer, against spec §2.7: "the screen
    goes away once a session has run". This was review 5244's F3.
  - **Fix round 2** (the coordinator's mail 55121): the merge queue's browser run failed every case of the Add project
    sheet's browser file. Its harness answers `{}` to a read it does not know, and the console took that as a box where
    nothing had run. So the panel replaced the plain block after the block was drawn, under the test's click on its New
    project door, and the panel's own button had another name. The fix is in the product:
    - an empty Fleet screen draws the list's loading cards until the first-run read settles, as it does until the
      snapshot arrives, so the block the answer decides is the first and only one drawn;
    - `readFirstRunWire` (`shared/firstRun.ts`) is the console's one reader of the answer: a body that is not the wire is
      read as unavailable, never as steps with no states;
    - a re-read that fails, or answers no wire, keeps a panel already drawn;
    - step 2's button carries the door's one name.
    Three cases in two other suites read the plain block synchronously and now await it, the one in a file another wave
    holds by its holder's leave.
  - `/setup` heads its page with its own h1, "Set up this box", in the loading, ready and unavailable states, because
    the shell asks every routed page to say where you are.
  - `pwa/src/lib/api.ts` gains `setup()`; its holder agreed to it by peer packet.
  - The styles are in a new sheet, `pwa/src/fleet/firstRun.css`, which the panel imports. `fleet.css` is at its growth
    cap, and the first build's rules took it 66 lines over it. Every base rule in the new sheet that sets a text colour
    sets its background beside it: the page's for the `/setup` heading, and a step card's for a step's title and state.
    The two state variants, `done` and `unmeasured`, set the colour only. Their background comes from the base
    `.first-run-state` rule, which is where the contrast gate reads it. So the gate measures each pair instead of
    counting it in its census of colours with no background. The gate's sheet list gains the sheet's row.
- **The help door:** the plan left the link from Help open. It is a palette command in the Help group, placed right after
  Show shortcuts, because the reader-mode suite pins the reader commands last. The file's holder agreed to it by peer
  packet, then to a one-token correction of the test's route assertion.
- **Doctor, exactly three rows** (`ccd/ccrc-doctor-checks`):
  - `gh_auth`: its four FAIL branches are WARNs. `gh` missing and not signed in take the remedy
    `overlord setup --github`. A `gh auth status` that times out says it could not measure, with the same remedy.
  - No `repo` scope leads with `gh auth refresh -h github.com -s repo`, and names the setup step second. The setup step's
    GitHub arm leaves a token that is already signed in as it is, so it cannot add the scope. This is review 5244's F1,
    by the coordinator's ruling (call 3932). Its case pins the order, not only that the text is there. The wave's plan
    records the wording change in one line, with no number. Making the setup step check the scope is carried to wave 6.
  - Linger on macOS: the WARN "not a macOS concept" is now
    `SKIP linger: not applicable on macOS: a LaunchAgent runs in the login session, and launchd has no linger`.
  - Linger on Linux: "not enabled for uid …" and logind not knowing the uid are WARNs, each with
    `run: sudo loginctl enable-linger $UID`. No `loginctl` on `PATH` and an unreadable `Linger` value stay FAILs.
  - Each row has a red-first case in `ccrc-doctor-core.test.ts`: the file had 11 reds before the checks changed.
- **The linger sweep:** tests that used a refused linger to make doctor fail now use another lever.
  - `ccrc-install-units`' `failDoctor` uses a world-readable `exposure.env`, measured to fail doctor on Linux.
  - `ccrc-install-landing`'s "a box doctor fails on" case uses the same file on both platforms. On Linux it keeps the
    refused linger planted, so its "1 degraded step" line is still asserted. The plan did not name this case; the sweep
    found it.
  - The landing block's doctor cases and the fleet doctor test read WARN where they read FAIL, and SKIP on macOS.
  - `HEALTHY_SKIPS` on darwin moves from 3 to 4. A stale comment in `ccrc-doctor-codex-host.test.ts` is fixed.
  - Every other `linger` hit under `server/` is the ordinary word or the `loginctl` stub that the ccd harness poisons.
    None of them is a doctor row.
  - **Not edited:** `ccd/ccrc` has three stale comments, left for a later edit of that file because the plan does not
    touch it. Line numbers are at this head.
    - About line 18231: "FAIL linger", beside the landing block's exit-code reasoning.
    - About line 21755: "FAIL linger", on doctor's linger remedy.
    - About lines 20742-20743: macOS linger is "a standing WARN", which is now a SKIP.
  - `server/test/ccrc-installFixture.ts` (about lines 191-192) records that doctor once answered `FAIL gh_auth` and
    `FAIL linger` for the old fixture. That is a historical measurement, left as it is.
  - The darwin-only cases, the SKIP and `HEALTHY_SKIPS`, did not run here, because the build box is Linux. The macOS
    legs are the arbiter.
- **Test runs:** `ccrc test` runs on the fleet's test box by default, and that checkout has no `pwa` modules. The PWA
  suites and `typecheck-tests` ran with `ccrc test --local`. The rings suites' slow files timed out at load 12 and
  passed alone with a longer test timeout.
  - The pull request's first fast run, on 4f7f1764c7, was red on three whole-tree guards, all from this wave's own
    lines: the growth cap on `fleet.css`, the contrast gate's census and the secret-mask route census. They were not
    run before that push. The next commits fix all three.
- **Peer packets this wave sent, each answered yes:**
  - `pwa/src/lib/api.ts`;
  - the architecture spec's C1 row;
  - the palette's help command, and its one-token correction;
  - `server/test/auth-gate.test.ts`. That file's holder (#4357) moved the same count lines for its own two doors.
    #4357 landed first; this branch absorbed main once (the probe measured the conflict) and re-derived them: `ROUTES`
    410, HTTP 407, gated 265, exempt 142, "410 scanned", and `gate.ts` "all 407 routes".
  - `pwa/test/contrast.test.ts`: one row in the sheet list, for the new first-run sheet.
- **Peer packets answered yes, for other waves' edits of files this wave held:**
  - wave 5: private Node in the doctor checks and the core doctor suite, and the landing suite's two openers;
  - wave 3: the sizing check's fixes in the same two doctor files;
  - the Overlord research fetcher: three lines in `server.ts`.

  None of them shares a line with this wave's edits.
- **Small residuals the final review named, left for a later wave:**
  - The panel re-reads only when the number of known projects or listed sessions changes. So after the person runs
    step 1's command in a terminal, step 1 still reads "Not done yet" until a reload.
  - The Fleet screen asks `/api/setup` on every mount, even with sessions listed.
  - Doctor's `gh_auth` remedy names `overlord setup --github` as the plan wrote it, although doctor knows which name the
    box has.
  - A failed start read logs once per request.
  - The install's macOS linger line in `ccd/ccrc` still says doctor reports it.
- **Deviation:** defined in this wave's plan file, in its `## Deviations found` section (coordinator's ruling, call
  3835: each wave defines its own issued number there, because `deviation-refs` reds on any tracked number above the
  plans' definition high-water), for the coordinator's ledger pull request to record. Cited here:

  - **D-9471** (`armed-step-1-keeps-the-command`). The plan's Interfaces say that while sign-in is armed, step 1 links
    the Accounts screen *instead of* showing the command. The build shows the command in both states, and adds the
    Accounts button beside it when armed.
    - Why: step 1's state is read only from the setup record, which only the terminal finish writes. So a sign-in on the
      Accounts page never marks it done.
    - The Accounts sign-in also refuses the default first account (an `upstream` row; that flow takes only generated
      Anthropic accounts), and refuses on macOS. With the command hidden, the armed panel's only door could be a
      refusal, and the spec says this step is never a dead button.
    - Found by the wave's final review.
    - Residual, for a later wave: let step 1 also read a measured signed-in account, so a sign-in on the Accounts page
      counts.
