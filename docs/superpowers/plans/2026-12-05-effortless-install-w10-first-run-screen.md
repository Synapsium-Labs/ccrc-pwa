# Effortless install wave 10: the first-run screen and doctor's WARNs (`finish-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a person who skipped a step of the terminal finish sees the three first-run steps in the console, and a clean box
with no GitHub sign-in passes doctor with WARNs only.

**Spec:** §2.7, §2.5 (doctor), §2.4 (linger). **Depends on:** waves 2 and 9. **Collides with:** waves 2, 3, 5, 6, 8 and 9
(index, section 2).

## Files

- Create:
  - `server/src/setup/firstRun.ts` (L1 `firstRunOf`);
  - `server/src/setup/firstRunRead.ts` (L3: reads `setup.json` and asks the continuity store for any start row);
  - `server/src/setup/routes.ts` (L4, `GET /api/setup`, registered from `server.ts`, session-gated when armed);
  - `pwa/src/fleet/firstRunWords.ts` (L1);
  - `pwa/src/fleet/FirstRunPanel.tsx`;
  - tests: `server/test/first-run-policy.test.ts`, `server/test/setup-route.test.ts`, `pwa/test/first-run-panel.test.tsx`.
- Modify:
  - `shared/api.ts` (`FirstRunWire`);
  - `server/src/continuity/continuityStore.ts` (one read, `anyStart(): boolean`);
  - `pwa/src/screens/FleetScreen.tsx` (draws the panel in place of the `.first-run` section while `everRan` is false);
  - `pwa/src/lib/routes.ts` and `pwa/src/app.tsx` (a `/setup` route drawing the panel, linked from the console's help);
  - `ccd/ccrc-doctor-checks`:
    - `_check_gh_auth`'s four FAIL branches become WARNs. `gh` missing, not signed in and no `repo` scope each take the
      remedy `overlord setup --github`. The `gh auth status` timeout says it could not measure, with the same remedy.
    - The darwin linger line, a WARN today ("not a macOS concept"), becomes `SKIP linger: not applicable on macOS: a
      LaunchAgent runs in the login session, and launchd has no linger` (spec §2.4 marks it not applicable).
    - `_check_linger`'s two Linux FAIL arms become `WARN linger`, each with the remedy
      `run: sudo loginctl enable-linger $UID`: "not enabled for uid …" and logind not knowing the uid (`loginctl
      show-user` exits nonzero for a user with neither a live session nor linger). Spec §2.4: on a box set up without
      `sudo`, linger is a WARN with its command. The arms for no `loginctl` on `PATH` and an unreadable `Linger` value stay
      FAILs.
  - `server/src/server.ts`: registers the setup route.
  - `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`, the `ring-context-map` block: the C1 row's
    `server/src` cell gains `setup/**`, and its `pwa/src` cell gains the two new `fleet/` files where no pattern in the row
    reaches them already. Without the row, the `rings` suite lists the new files as unmapped and its totality case fails.
  - tests: `ccrc-doctor-core.test.ts` (the linger block), `ccrc-doctor-fleet.test.ts` (its darwin linger pin, which
    expects `^WARN linger: not a macOS concept` today), `fleet-screen*.test.tsx` and `app.test.tsx`.

## Interfaces

```ts
// shared/api.ts
export type FirstRunStep = 'done' | 'open' | 'unmeasured';
export interface FirstRunWire {
  everRan: boolean;
  claude: FirstRunStep;          // from setup.json: signed-in|already → done; skipped|failed|absent → open; unreadable → unmeasured
  project: FirstRunStep;         // done when the project walk lists any project
  session: FirstRunStep;         // done when everRan
  claudeCommand: 'overlord setup --claude';
  signInArmed: boolean;          // console sign-in armed: step 1 links the Accounts screen instead of showing the command
}
// server/src/setup/firstRun.ts
export interface FirstRunFacts {
  setup: { kind: 'read'; claude: string | null } | { kind: 'absent' } | { kind: 'unreadable' };
  projects: number; fleetSessions: number; anyStart: boolean; signInArmed: boolean;
}
export function firstRunOf(f: FirstRunFacts): FirstRunWire;   // everRan = fleetSessions > 0 || anyStart
```

- **The reader.** `firstRunRead.ts` reads `~/.ccrc/setup.json` with the server's own local reader, `localIO`'s
  `readFileMeasured` (`server/src/io.ts`), because the record is on the box that ran the install. A two-box layout is out
  of scope (spec §2). An absent file is `absent`, and any other failure is `unreadable`.
- The panel draws the three steps of spec §2.7 with their states.
  - **Step 1** shows the command while sign-in is dark, and a link to `/accounts` when it is armed.
  - **Step 2** opens the existing `AddProjectSheet`.
  - **Step 3** opens the existing new-session flow with the project preselected.
- Words live in `firstRunWords.ts`, inside the design system.
- Each new `server/src` and `pwa/src` file takes its ring and context (the Fleet Registry & Accounts context) in the rings
  census the `rings` suite reads. The decider is L1, the reader L3, the route L4, the words L1 and the panel L4.
- **Doctor's scope.** Exactly three doctor rows change, and no other: `gh_auth`'s FAILs become WARNs (spec §2.5); the
  darwin linger WARN becomes a SKIP (spec §2.4); and the Linux linger FAILs for "not enabled" and for logind not knowing
  the uid become WARNs with their command (spec §2.4). `git_email` stays a FAIL: the finish sets it, and wave 8's final
  doctor runs after the finish.

## Steps

- [ ] **Step 1: Red test — the policy table** (`first-run-policy.test.ts`).
  - Cases:
    - absent record, no projects, no sessions;
    - `already`, one project, no sessions;
    - `skipped`;
    - an unreadable record (`unmeasured`, never `open`);
    - fleet non-empty;
    - start rows with an empty fleet (`everRan` true);
    - armed and dark.
  - Add the purity scan.
- [ ] **Step 2: Red test — the route** (`setup-route.test.ts`). It answers the wire in local mode with a fixture HOME; it is
  session-gated when armed; it adds no box-token lane (the census stays green).
- [ ] **Step 3: Red test — the panel** (`first-run-panel.test.tsx`).
  - It renders the three states.
  - Dark: the command is shown and there is no button.
  - Armed: the Accounts link.
  - Add project opens the sheet. Start opens the flow.
  - `FleetScreen` draws the panel only while `everRan` is false. It keeps "No sessions yet" after a session has run.
  - `/setup` is in `ROUTES` and the ladder.
- [ ] **Step 4: Red tests — doctor** (`ccrc-doctor-core.test.ts`).
  - A fresh healthy fixture box with a git identity, linger enabled (`fixture-linger` reads `yes`) and without `gh`
    sign-in exits 0, with exactly one WARN, for `gh_auth`.
  - The same box with linger off (`fixture-linger` reads `no`) exits 0 with two WARNs, `gh_auth` and `linger`.
  - Each of the four `gh_auth` branches is a WARN with the remedy `overlord setup --github`.
  - **Linux linger.** The core test's "goes red when linger is off" case flips: linger off reads
    `^WARN linger: not enabled`, with the remedy line `run: sudo loginctl enable-linger <uid>`. The uid-unknown case
    (no `fixture-linger`) reads `^WARN linger: ` with the same remedy. No `loginctl` still reads `FAIL`. Red-first.
  - On a darwin fixture, the linger line is `SKIP` with its one-clause reason, never a WARN; the fleet test's darwin pin
    changes with it. Red-first.
  - If the fresh fixture box shows any other FAIL, do not change it: stop and put it to the coordinator as a structured
    ask, with the measured line.
- [ ] **Step 5: Implement**, then run the policy, route and panel suites, `app`, `fleet-screen*`, `ccrc-doctor-*`,
  the `rings` suites, `box-token-census` and `typecheck-tests`. Commit.

## Deviations found

Each wave defines its own issued number here, and the programme's ledger pull request records it afterwards
(coordinator's ruling, call 3835).

- **D-9471** (`armed-step-1-keeps-the-command`) — while console sign-in is armed, step 1 still shows `claudeCommand`,
  and adds the link to the Accounts screen beside it. The Interfaces above say "instead of" the command. Found by the
  wave's final review:
  - step 1's state is read only from the setup record, which only the terminal finish writes, so a sign-in on the
    Accounts screen never marks it done;
  - that screen's sign-in refuses the default first account and refuses on macOS, so with the command hidden the
    armed step could offer only a door that refuses, which spec §2.7 rules out ("never a dead button").

  Residual for a later wave: step 1 also reads a measured signed-in account. The task note
  `docs/superpowers/programs/effortless-install/finish-2.md` cites this entry.

- **A wording change, no number** (coordinator's ruling, call 3932, on review 5244's F1): on `gh_auth`'s no-`repo`-scope
  branch only, the remedy leads with `gh auth refresh -h github.com -s repo`, because the setup step's GitHub arm leaves a
  signed-in token's scopes as they are. The other three branches keep `overlord setup --github`, as Step 4 says.

## Fix rounds

- **Round 1** (review 5244, call 3932): F1 to F4; the wording line above is its only plan change.
- **Round 2** (coordinator's mail 55121, the merge queue's browser run): an empty Fleet screen draws its loading cards until the
  first-run read settles, then one block, never swapped under a click; an answer that is not the wire reads as unavailable; a
  failed re-read keeps the drawn answer; step 2's button is the Add project door under its one name, "New project".
