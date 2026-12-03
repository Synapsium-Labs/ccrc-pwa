# Kit wave 15, PR A: the Flows writes ask the account gate (`flows-doors-account-gate`)

Plan: `docs/superpowers/plans/2026-12-03-kit-flows-engine-live.md` (Decision 5, Decision 7, tasks A1 to A3).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§8, the doors).

## In short

The five Flows writes now ask the account gate (`server/src/flows/routes.ts`) first, before they read the store or the
body. While sign-in is dark, each one refuses `auth-off`. With no session, each refuses `unauthenticated`. Publish takes the
step-up, and so does setting the default to a flow (D-9305). A new flow, a draft, a delete and clearing the default take no
step-up. The four reads ask no account gate. The pinned-delete refusal from wave 8 (`flow-pinned`) still answers behind the
gate. Publish carries the draft it publishes and is refused `superseded` unless the stored draft is that same text (D-9306),
so the step-up binds what the operator saw. The Flows page shows the "Confirm it's you" step when a door answers
`step-up-required`, and says each of the gate's refusals in words. No route, lane, migration or route count is added. This is PR A of wave 15; PR B, the live arm, follows
from the same workspace once this merges.

## 1. What changed

| Where | What |
|---|---|
| `server/src/flows/routes.ts` | takes `gate: AccountGate`. Each write asks it with `cap: null`. Publish asks with the step-up. The default door asks once with no step-up, then again with the step-up only when the body names a flow. |
| `server/src/flows/doors.ts` | `decidePublish(draft, body)`: a publish with no `{ doc }` is `bad-request`; the doc it carries is validated and published, never the stored one (D-9306). The store's `stale` arm answers `superseded` when the stored draft differs. |
| `pwa/src/lib/api.ts` | `publishFlow(id, doc)` sends `{ doc }` (D-9306) |
| `server/src/server.ts` | passes `accountGate` (peer packet, claim 9020) |
| `pwa/src/flows/FlowsScreen.tsx` | the editor holds one `useStepUp` and one `ConfirmItsYou`. Publish and "Use for new programmes" run through `runAct`. A refused new flow keeps the list on screen. |
| `pwa/src/flows/flowWords.ts` | `FLOW_GATE_TEXT`, `flowGateText`, `flowStepNote` |
| `CLAUDE.md` | the Flows sentence of the box-token bullet now says what the doors ask |

## 2. Tests, each with the guard it goes red for

| Test | Red when |
|---|---|
| `server/test/flows-doors-account-gate.test.ts` (new, 7 cases, the real gate over a real coord.db) | a write loses its ask (dark and anonymous cases), publish or a named default loses the step-up, a narrowing gains one, the pinned check is skipped, a read gains the gate |
| `server/test/box-token-census.test.ts`, one new case (peer packet, claim 9020) | CLAUDE.md's Flows sentence and the source's gate calls disagree (six asks, two with the step-up) |
| `server/test/auth-gate.test.ts`, `FLAG_AWARE` (peer packet, claim 9029) | the five writes join it, 54 to 59: dark they answer `auth-off`, and signed in they answer 403 or 503 in the sweep |
| `server/test/secret-mask.test.ts` (peer packet, claim 8936) | its two Flows mask cases now seed through the store; the cases themselves are unchanged |
| `server/test/flows-routes.test.ts` | its doors are registered with a gate that passes, and every publish carries the draft it read. The session-gate case stays on `buildServer`. Two new cases (D-9306): a draft swapped after the read is refused `superseded` and nothing is published, and a publish with no draft is refused `bad-request`. Both went red when the decider fell back to the stored draft. |
| `pwa/test/flows-screen.test.tsx`, D-9306 case | Publish stops carrying the draft on screen, or a `superseded` answer stops reading the draft again (red when the `superseded` branch is dropped) |
| `pwa/test/flows-screen.test.tsx`, 4 new cases | Publish or the default stops going through the step; the gate words are dropped; a refused new flow replaces the list again |
| `pwa/test/flow-words.test.ts`, 2 new cases | a gate word is not said, or a word that is not the gate's is |
| `pwa/browser/flows-screen.browser.test.ts`, 1 new case | the step does not show in real Chrome at 390 and 1440, or the page scrolls sideways with it |

Before committing, I deleted or changed each guard on the working copy, ran its tests, and restored it. Server: the draft's
ask was deleted, publish's step-up dropped, the default's second ask deleted, and a step-up added to delete; 6 of the 7
cases went red, each for the expected reason. PWA: the gate words were dropped and the default bypassed `runAct`; 3 cases
went red.

## 3. For the ledger (the coordinator's)

- `kit.md`'s carried constraint ("Before the Flows engine acts live (wave 15), the Flows writes ask the account gate and
  Publish takes a step-up") is met by this PR. It is the coordinator's to strike, on its ledger PR.
- D-9305 (the default's step-up) and D-9306 (Publish carries the draft it publishes, the coordinator's ruling on a
  security review of the first push) are defined in the plan's "Deviations found". The rest of the issued block is unused.
- **A count word will conflict.** #4136 (overlord wave 310) moves the same `FLAG_AWARE` test title from fifty-four to
  fifty-five, and this PR moves it to fifty-nine. Its holder measured the three-way merge: that title is the only conflict.
  Whichever PR lands second resolves it to **sixty** (54, plus that PR's one door, plus these five) and keeps both sets of
  members.
