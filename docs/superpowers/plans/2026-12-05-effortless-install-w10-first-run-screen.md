# Effortless install wave 10: the first-run screen and doctor's WARNs (`finish-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a person who skipped a step of the terminal finish sees the three first-run steps in the console, and a clean box
with no GitHub sign-in passes doctor with WARNs only.

**Spec:** §2.7, §2.5 (doctor), §2.4 (linger on macOS). **Depends on:** waves 2 and 9. **Collides with:** waves 3, 5 and 6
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
    - The darwin linger line becomes `SKIP linger: not applicable on macOS: a LaunchAgent runs in the login session, and
      launchd has no linger` (spec §2.4 marks it not applicable).
  - tests: `ccrc-doctor-core.test.ts`, `fleet-screen*.test.tsx` and `app.test.tsx`.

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
- **Doctor's scope.** No doctor FAIL becomes a WARN beyond the two this wave names: `gh_auth` (spec §2.5) and darwin
  linger (spec §2.4). `git_email` stays a FAIL: the finish sets it, and wave 8's final doctor runs after the finish.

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
  - A fresh healthy fixture box with a git identity and without `gh` sign-in exits 0, with exactly one WARN, for `gh_auth`.
  - Each of the four `gh_auth` branches is a WARN with the remedy `overlord setup --github`.
  - On a darwin fixture, the linger line is `SKIP` with its one-clause reason, never a WARN.
  - If the fresh fixture box shows any other FAIL, do not change it: stop and put it to the coordinator as a structured
    ask, with the measured line.
- [ ] **Step 5: Implement**, then run the policy, route and panel suites, `app`, `fleet-screen*`, `ccrc-doctor-*`,
  `box-token-census` and `typecheck-tests`. Commit.
