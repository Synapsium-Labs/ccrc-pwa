# Program: effortless-install

Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md` (accepted by the operator 2026-12-05, when they
asked for this programme)
Plan: written by wave 1 under `docs/superpowers/plans/` (recorded here once it exists)
Coordinator: `ccrc-pwa-installation-and-speed` (workspace-resident, branch `ws/installation-and-speed`)
Home project: `ccrc-pwa`
Ledger branch: `ledger/effortless-install`
Deviation block: ten numbers of the deviation series, 9446 to 9455, issued by the allocator on 2026-12-05 for this
programme's plans (written here without their prefix, because this ledger defines none of them). A plan defines a
number from this block when it records a deviation; a wave that needs more asks the coordinator, never the allocator.

## Goals and definition of done

Goal: one command on Linux or macOS takes a newcomer from nothing to their first Claude session running on a project.
The installer asks once, installs what is missing, brings a private Node, installs a prebuilt per-platform bundle,
sizes Overlord's limits to the machine, and finishes in the terminal (Claude sign-in, optional GitHub sign-in, the first
project, the first session, the console's address). The console's first-run screen is only a fallback.

Definition of done (spec §5, copied verbatim in meaning):

1. On each of a clean Ubuntu 24.04 LTS, Debian 12, Fedora (current) and macOS (current, Apple silicon), the one command,
   one consent and the terminal finish's answers end with a session running on a project, with no other command typed.
2. On a remote box reached by SSH the same holds, and the printed tunnel line opens the console.
3. Doctor exits green apart from any WARN the person chose (for example, skipping GitHub).
4. From the command to the terminal finish's first question in under 5 minutes on a 50 Mbit/s link, not counting the
   time the person spends answering, measured on each platform above and recorded with the release.
5. The sizing decider's table test passes (4, 16, 64 and 128 GiB machines and the large box today's numbers were tuned
   on); an installed box's effective values do not change until `overlord sizing apply`; an installed box keeps its Node.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | Implementation plan: split the spec into build waves, with interfaces, files and tests per wave; no code (run 5110, ticket `plan-1`) | #4409 | wave-done 2026-12-06 at f170e13588, fast run green; in review (run 5115) | plan |

## Decisions & deviations

- 2026-12-05, the operator: approach A (grow `install.sh`), install what is missing after one ask, success is the first
  running session, rightsizing derives and keeps pinned values, and the terminal finish (option 1 of 3). Recorded in
  the spec's §3 as D1 to D4 and D14.
- 2026-12-05, the operator asked for this to become a programme. I read that as accepting my calls D5 to D13 and D15
  and the §5 speed target; each stays open to correction.
- 2026-12-05, my call: the Go core (`feat/go-core`, not on `main`) is not waited for. This programme stays compatible
  with it (spec §2.9): `<goos>-<goarch>` bundle names, a place in each bundle for `ccrc-core`, a pure sizing decider
  with a table test, and new bash kept to the bootstrap and the converge path.

## Carried constraints

- The repository is public: no private names, hosts or paths in code, docs, commits or PRs.
- The console's account gate is not changed by this programme (D14): Claude sign-in happens in the terminal.
- An installed box sees no change from an update until its operator opts in (D8, D12).
- The `feat/go-core` and `feat/windows-port` branches touch `deploy/build-release.sh`, the release workflows,
  `install-session-hooks.sh` and `deploy/deploy.sh`. A wave that edits those files says so in its PR body, so the merge
  with the Go core is visible.

## Next-wave brief

Wave 1 writes the implementation plan from the spec with `superpowers:writing-plans`. It names the build waves (each
one pull request, each with its files, interfaces, tests and the spec sections it serves), which waves can run side by
side on disjoint files, and the order. It writes no code. Its pull request carries the plan only (docs), so later
waves' fresh workspaces branch from a `main` that holds it; it goes through review and lands like any wave.
