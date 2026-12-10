# Coordinator Waiting Status

**Spec** · 2026-11-24 · Status: Approved (short design) · Related: [Desktop Polish Completion](../plans/2026-11-23-desktop-polish-completion.md)

## In short

A coordinator whose own turn has ended while its workers are still working no longer reads `done` in the session list. It reads `waiting on workers`. `done` is kept for the case the operator described: the coordinator and all of its workers are doing nothing. The change is to the word and the lamp's meaning only; nothing about how a session's state is measured changes.

## 1. Why the word is not just "waiting"

The list already uses the bare word `waiting` for a different fact: a session blocked on a question or a permission prompt. Giving a coordinator the same word while its workers run would make one word mean two things an operator handles differently, so the new state gets its own words.

```mermaid
flowchart TD
  Own{Coordinator's own state} -->|working, asking, exited, archived, asleep| Keep[Its own word, as today]
  Own -->|done or idle| Kids{Any worker working or spawning?}
  Kids -- yes --> Wait[waiting on workers]
  Kids -- no --> Done[done or idle, as today]
```
*Figure 1. Only a coordinator that would have read done or idle can read waiting on workers.*

| Concern | Decision |
|---|---|
| Who | A session whose role is coordinator. A worker row is never changed. |
| When | Its own state is `done` or `idle`, and at least one of its worker rows is working or still spawning. `idle` is included because `done` decays to `idle` after thirty minutes, and a coordinator waiting for hours would otherwise read `idle`. |
| Words | `waiting on workers` in the list row, the session header and the lamp's spoken label. The bare `waiting` keeps its present meaning. |
| Lamp | Not the finished look. A calm, non-alerting look that does not ask for the operator. |
| What stays | The measured state, its timestamp, the unseen-finished badge, sorting and the roll-up of quiet cards are decided as today unless one of them would now contradict the word; the builder says which it touched. |
| A worker that is itself blocked on a question | Out of scope: the coordinator's row is worded as today. |

## 2. Approaches

| Approach | Decision | Reason |
|---|---|---|
| Decide the word in the list's pure policy from the coordinator's worker rows | Chosen | The rows are what the operator sees nested under the coordinator; no new server fact or wire field. |
| Derive it on the server from open runs | Rejected | A run's state lags the worker's real activity, and it would add a field to the fleet wire for a display word. |
| Reuse the bare word `waiting` | Rejected | Collides with the existing meaning. |

## Where things stand

### Agreed

- A coordinator with working workers must not read `done`; `done` means the coordinator and its workers are all quiet. (Operator, 2026-11-24.)
- The words are `waiting on workers`, not the bare `waiting`. (Coordinator's call, because `waiting` already means blocked on a question; the operator may overturn it.)

### Waiting on you

- Nothing.

### Later

- Wording a coordinator whose worker is blocked on a question.
