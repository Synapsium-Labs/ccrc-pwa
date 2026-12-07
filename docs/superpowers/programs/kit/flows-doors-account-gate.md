# Kit wave 15, PR A: the Flows writes ask the account gate (`flows-doors-account-gate`)

Plan: `docs/superpowers/plans/2026-12-03-kit-flows-engine-live.md` (Decision 5, Decision 7, tasks A1 to A3).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§8, the doors).

## In short

The five Flows writes now ask the account gate (`server/src/flows/routes.ts`) first, before they read the store or the
body. While sign-in is dark, each one refuses `auth-off`. With no session, each refuses `unauthenticated`. Publish takes the
step-up, and so does setting the default to a flow (D-9305). A new flow, a draft, a delete and clearing the default take no
step-up. The four reads ask no account gate. The pinned-delete refusal from wave 8 (`flow-pinned`) still answers behind the
gate. Publish carries the draft it publishes and is refused `superseded` unless the stored draft is the same document
(canonical JSON) (D-9306),
so the step-up binds what the operator saw. The Flows page shows the "Confirm it's you" step when a door answers
`step-up-required`, and says each of the gate's refusals in words. No route, lane, migration or route count is added. This is PR A of wave 15; PR B, the live arm, follows
from the same workspace once this merges.

## 1. What changed

| Where | What |
|---|---|
| `server/src/flows/routes.ts` | takes `gate: AccountGate`. Each write asks it with `cap: null`. Publish asks with the step-up. The default door asks once with no step-up, then again with the step-up only when `decideDefault` answers `widens`. |
| `server/src/flows/doors.ts` | `decidePublish(draft, body)`: a publish with no `{ doc }` is `bad-request`; the doc it carries is validated and published, never the stored one (D-9306). The store's `stale` arm answers `superseded` when the stored draft is not the same document (canonical JSON). `decideDefault` answers `widens` (a named flow widens, `null` narrows), as Kit's `layerWidens` does, so the route only acts on it (review 4863 F8a). |
| `pwa/src/lib/api.ts` | `publishFlow(id, doc)` sends `{ doc }` (D-9306) |
| `server/src/server.ts` | passes `accountGate` (peer packet, claim 9020) |
| `pwa/src/flows/FlowsScreen.tsx` | the editor holds one `useStepUp` and one `ConfirmItsYou`. Publish and "Use for new programmes" run through `runAct`. A refused new flow keeps the list on screen. The gate words are read through `refusalText` (review 4863 F3). A `superseded` publish re-reads the stored draft without putting it over text typed since the request left, and a failed re-read keeps the editor (review 4863 F4). |
| `pwa/src/flows/flowWords.ts` | `FLOW_GATE_TEXT`, `flowStepNote`, the `superseded` notes |
| `CLAUDE.md` | the Flows sentence of the box-token bullet now says what the doors ask |

## 2. Tests, each with the guard it goes red for

| Test | Red when |
|---|---|
| `server/test/flows-doors-account-gate.test.ts` (new, 8 cases, the real gate over a real coord.db) | the draft, publish, create or delete door loses its ask (dark and anonymous cases), publish or a named default loses the step-up, a narrowing gains one, `decideDefault`'s `widens` moves or flips, the pinned check is skipped, a read gains the gate. The default door's FIRST ask is not held here: with it deleted, the dark and anonymous cases still reach the second ask, which refuses them the same way |
| `server/test/box-token-census.test.ts`, one new case (peer packet, claim 9020) | CLAUDE.md's Flows sentence and the source's gate calls disagree (six asks, two with the step-up). The count of six asks is what holds the default door's first ask |
| `server/test/auth-gate.test.ts`, `FLAG_AWARE` (peer packet, claim 9029) | the five writes join it, which makes sixty with #4136's one door (54, plus that door, plus these five): dark, each answers 501 in the sweep, which checks the status and not the `auth-off` word, and the sweep sends no signed-in request to a `FLAG_AWARE` route (review 4868 F-C). With the census's count, this sweep is what holds the default door's first ask: with that ask deleted, a body-less dark PUT reaches `decideDefault` and answers 400 or 503, not 501 (review 4863 F8b) |
| `server/test/secret-mask.test.ts` (peer packet, claim 8936) | its two Flows mask cases now seed through the store; the cases themselves are unchanged |
| `server/test/flows-routes.test.ts` | its doors are registered with a gate that passes, and every publish carries the draft it read. The session-gate case stays on `buildServer`. Two new cases (D-9306): a draft swapped after the read is refused `superseded` and nothing is published, and a publish with no draft is refused `bad-request`. Both went red when the decider fell back to the stored draft. |
| `pwa/test/flows-screen.test.tsx`, D-9306 case | Publish stops carrying the draft on screen, or a `superseded` answer stops reading the draft again (red when the `superseded` branch is dropped) |
| `pwa/test/flows-screen.test.tsx`, 4 new cases | Publish or the default stops going through the step; the gate words are dropped; a refused new flow replaces the list again |
| `pwa/test/flows-screen.test.tsx`, 2 cases (review 4863 F4) | a `superseded` re-read puts the stored draft over text typed while the publish was in flight, or a failed re-read replaces the editor with the failure page |
| `pwa/test/flow-words.test.ts`, 3 new cases | a gate word is not said through `refusalText`, or a word that is not the gate's is; a `superseded` note is dropped |
| `pwa/browser/flows-screen.browser.test.ts`, 1 new case | the step does not show in real Chrome at 390 and 1440, or the page scrolls sideways with it |

Before committing, I deleted or changed each guard on the working copy, ran its tests, and restored it. Server: the draft's
ask was deleted, publish's step-up dropped, the default's second ask deleted, and a step-up added to delete; 6 of the 7
cases went red, each for the expected reason. PWA: the gate words were dropped and the default bypassed `runAct`; 3 cases
went red.

In fix round 1 (review 4863) the same was done for the new guards: the gate words read without `refusalText` turned the two
`auth-off` screen cases red, and a re-read that put the stored draft over typed text turned the in-flight case red; a failed
re-read that showed the failure page turned its case red. Each was restored.

## 3. Known limits

- A malformed JSON body on a dark box gets Fastify's 400, not `auth-off`, because Fastify parses the body before the handler
  asks the gate; nothing is written (review 4863 F5).
- A step-up proves the session, not the act, as for every step-up door: a fresh step-up from any door lets that session
  publish or name a default for its window. The `{ doc }` compare binds the published text (review 4863 F6).
- Publish on a dirty draft saves it first, and that save stands when the publish is then refused (`step-up-required` or
  `superseded`); the refused publish itself writes nothing (review 4863 F7).

## 4. For the ledger (the coordinator's)

- `kit.md`'s carried constraint ("Before the Flows engine acts live (wave 15), the Flows writes ask the account gate and
  Publish takes a step-up") is met by this PR. It is the coordinator's to strike, on its ledger PR.
- D-9305 (the default's step-up) and D-9306 (Publish carries the draft it publishes, the coordinator's ruling on a
  security review of the first push) are defined in the plan's "Deviations found". The rest of the issued block is unused.
- **A count word will conflict.** #4136 (overlord wave 310) moves the same `FLAG_AWARE` test title from fifty-four to
  fifty-five, and this PR moves it to fifty-nine. Its holder measured the three-way merge: that title is the only conflict.
  Whichever PR lands second resolves it to **sixty** (54, plus that PR's one door, plus these five) and keeps both sets of
  members.
