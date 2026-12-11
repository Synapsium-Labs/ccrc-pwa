# Run 5740 (`w9-pr-facts-minors`): the minor findings of two reviews, closed in words and tests

Linear hierarchy wave 9. Two held-out panel reviews returned minor findings as advisories, each accepted with the finding
left open: two test pins that could not go red (the review of #4725, the per-pull-request facts, whose note is
`w9-pr-facts.md` beside this one) and three sentences that said something no longer true (the review of #4697, the rollout
follow-ups, whose note is `w9-rollout-followups.md`). Words and tests only: no behaviour changed.

## What changed, and the test that pins it

| Item | Change | Pinned by |
|---|---|---|
| 1. A landing sight is first seen at its pin | The case "a line whose createdAt is malformed still files…" could not go red if that rule broke: its malformed `createdAt` reads as null, and every other case sends a `createdAt` far after the setting's since (`seedAutoTicketSetting(1000)`), so a lane that used `createdAt ?? pinnedAt` stayed green. A new case sends a VALID `createdAt` before since (`1970-01-01T00:00:00.500Z`, 500 ms) and a pin after it (2000 ms), and expects the entry to file. | `server/test/fleet-ticket-lane.test.ts`, "a line whose valid createdAt is before the setting began still files when the entry was pinned after it" |
| 2. The three facts are null on a train-unread line | ccd's comment and #4725's note say `title`, `headRefName` and `createdAt` are null on the train-unproven and the train-unread lines, but only train-unproven was pinned with a `gh` body that carries them. A new case gives a claimed train member a body carrying all three, fails the train's read, and expects the train-unread line with all three null. Fixture HOME through the file's `makeCcdHarness` rig. | `server/test/ccd-pr-state.test.ts`, the three-facts describe, "a train-unread line keeps its echo and prints all three null too: it is unmeasured" |
| 3a. The plan's six `rolloutOrder` cases | The D-9516 entry of `docs/superpowers/plans/2026-12-09-linear-automation-w9-rollout-followups.md` said all six cases now use `unmarked: 1` "for the team they expect picked" and implied the default mattered for all six. It now says what review 5687 measured: the fixture goes to the ordinary measured teams (both teams in "pilot workspace first" and "ties by key"; "due again: measured before pick" picks no team, it expects a measure), and put back to the default only four of the six go red. The words match the corrected task note on the programme's ledger branch. | No behaviour. |
| 3b. The plan's D-9518 entry | "an unread or failed read" now says "an unread or refused read (a read the server rejected)", as the task note does. A dated line under the entry says both sentences were corrected after review, citing #4697. | No behaviour. |
| 4. The controls' comment | `pwa/src/ledgers/LinearItemControls.tsx`: the comment said a settled report is "Done by the lane". It now says the lane settles it on `applied`, and on `failed` the operator's Done settles it (D-9518, P8). Comment only. | No behaviour. |

## What was measured

Every run went through the fleet test slice with `--maxWorkers=2`.

| Run | Result |
|---|---|
| The two new cases against today's code | 2 passed |
| Item 1 mutation: the lane keeps the read's `createdAt` and a landing sight's `firstSeenAt` becomes `createdAt ?? pinnedAt` (`server/src/coord/fleetTicketLane.ts`) | `fleet-ticket-lane`: 1 failed, 58 passed; the one red is the new case; restored |
| Item 2 mutation: ccd's `by-pr` arm prints the three facts unless the line is train-unproven (`if not unproven:` for `if line['state'] != 'unmeasured':`) | `ccd-pr-state`: 1 failed, 265 passed; the one red is the new case; restored |
| Final: `fleet-ticket-lane`, `ccd-pr-state` | 325 passed |
| Final: `pwa` `linear-item-controls`; `pwa` `tsc --noEmit` | 35 passed; exit 0 |
| Server test tree (`tsc --noEmit -p test/tsconfig.tests.json`) | 8 errors, all in `agent/src/server.ts` and `agent/src/testbox/main.ts`: this checkout has no `agent/node_modules`; none in a file this run touched. CI's typecheck rules on it. |

A first try at the item 1 mutation was malformed (it named an undefined variable, so 30 cases went red for that reason); it
was corrected before the measurement above and is not a finding.

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## For the ledger

- No deviation: neither of the two numbers issued to this run is used (a note that names an unspent number raises the
  ledger floor, so they are named only in the wave-done mail).
- The plan edit is the brief's own (item 3): its head commit carries a `Ledger-Edit` trailer.
- Limit, unchanged: item 1 pins only the landing sight's first-seen time. A session sight is still first seen at its pull
  request's creation time (D-9208), and the existing cases pin that.
