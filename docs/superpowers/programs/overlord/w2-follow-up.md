# W2 follow-up: task note

The task note of the W2 piece "Follow-up": plan
[`w2-follow-up.md`](../../plans/2026-11-16-overlord-w2/w2-follow-up.md) Tasks 1 to 6, one pull request built in two stages.
It records what Step 0 measured on `main`, what was built, every departure by slug, the mutation rows, and the known limits.
The coordinator folds it into the programme ledger; this pull request edits no plan, spec or ledger.

This is the server's own clock on its own requests, kept in the coordination database and read by a server lane: it adds no
dependence on the coding harness.

## 1. Step 0: what `main` held

### 1.1 Stage 1 (Tasks 1 and 2), measured at `2912d2bfe2` (2026-11-28)

| Plan says | `main` holds | What this piece does |
|---|---|---|
| `REQUEST_MOVE_REASONS` gains `two-silent-nudges` and `due-unarmed` (Task 1) | Both are rows of `REQUEST_MOVE_REASON_MAP` already, on the move `needs-you` (request record A copied them from this plan) | Nothing to add; the vocabulary test pins them |
| `FOLLOW_UP_REASON_MAP`, `FollowUpReason`, `FOLLOW_UP_REASONS` and the five constants | None of them | Added beside `REQUEST_MOVE_REASONS` and `REQUEST_NEXT_MOVE_MS` |
| `server/src/coord/followUp.ts` | Absent; no `followUpDue`, `followUpStreak`, `nextFollowUpAt` or `spreadAfterBoot` anywhere | New file |
| The rung's four words | `shared/overlord-ladder.ts#Rung` (`off`, `chat`, `advise`, `full`) | The decider takes its rung as `Rung`, not a restated union |
| `LadderRead` | `server/src/coord/overlordLadderRead.ts#LadderRead`, `measured` with `effective` or `unmeasured` with `why` | The decider reads its own narrow `Read<Rung>`; the gatherer (stage 2) maps the ladder read onto it |
| The time-port census | `coord/followUp.ts` is not in a family (`coord/` is not one, and the name does not start with `overlord`) | Joins `TIME_PORT_FILES` by name (a packet: the file is held) |
| The floors registry | `REQUEST_MUTANT_SETS` and its eight deciders at floor 1 | `FOLLOW_UP_MUTANT_SETS` and four keys at floor 1 (a packet: both files are held) |

### 1.2 For stage 2, as seen at `2912d2bfe2` (re-measured after the merge of `main`)

| Plan says | `main` holds |
|---|---|
| The lane table, 46 rows (Table 2) | 67 rows, every one `mono` (`lane-schedule.test.ts`, "67 of 67") |
| The migration slot | 137 migrations; this piece takes the first free slot measured on the merged tree |
| `CoordStore.runsForRequest` (request ids A, #3656) | Not on `main` yet |
| `lastNewsAt` | A column of `overlord_requests` already (request record A); its writer is request ids A's |
| The act rule | `server/src/coord/store.ts`, the private `lastActReader`, behind `driftOpenRuns` and `runLastMoves` |

## 2. What was built

### 2.1 Stage 1: Tasks 1 and 2

- **L0, `shared/overlordRequests.ts` (Task 1).** `FOLLOW_UP_REASON_MAP` (each reason with a line of what it means), its type,
  list and guard `isFollowUpReason`, in Table 3's order; `REQUEST_NEWS_EVERY_MS`, `FOLLOW_UP_BOOT_GRACE_MS`,
  `FOLLOW_UP_BOOT_STEP_MS`, `FOLLOW_UP_SILENT_LIMIT` and `FOLLOW_UP_RUNG_HOLD_PASSES`. It still imports nothing new. The
  file is request ids A's (#3656) until its merge: a packet went first and its holder said yes; it merges with that pull
  request's own change without a hand (its holder measured the three-way merge).
- **L1, `server/src/coord/followUp.ts` (Task 2).** `followUpDue` (Table 3, first match, total), `followUpStreak` (FU6),
  `nextFollowUpAt` (FU5) and `spreadAfterBoot` (FU9). Pure: no `node:*`, no clock; the pass's wall time and the boot's are
  arguments. It joins the time-port census by name.
- **The oracle discipline.** `server/test/followUpCases.ts` and `follow-up-policy.test.ts` were written by a subagent that was
  given the plan and a contract written from its tables, and did not open the decider. Its oracle spells Table 3 row by row;
  the sweep is 97,200 combinations (the plan's list, plus an open run that never acted), and the four properties of §4 run
  over the same sweep. All 102 cases passed on the decider's first run.
- **The census line.** The coordination directory's kebab-token census reds on the decider's words (measured: `not-routed`).
  `isFollowUpKebab` admits the four action kinds and L0's seven reasons, and the census gains one guard line, by a packet to
  its holder (done tests B1) and its yes, placed where that holder asked.

## 3. Departures

Each is a departure from the plan's text, by slug.

- **`next-follow-up-at-is-null-off-the-clock`.** The plan types `nextFollowUpAt` as `number`. It answers `number | null`:
  null for an unclocked or terminal state, as request record A's `followUpAfterMove` answers there, so a caller can never
  stamp a clock on a state I12 keeps unclocked.
- **`follow-up-skipped-is-what-was-reached`.** Table 3 says rows 8, 9, 11 and 12 "skip when their input is unmeasured, and
  the follow-up lists the skipped inputs". The decider lists, in reading order, each unmeasured owner input it reached before
  the matching row (first match: a row after the match is never read), each input once. `skipped` is typed as the three input
  names, not `string`.
- **`an-open-run-that-never-acted-is-quiet`.** Row 11 reads "a linked run is open and its newest act is older than the state's
  interval", and the store's act rule answers null for a run with no act (`lastActReader`: "or null when there is none"). A
  run with no act has done nothing inside any window, so the decider reads it as quiet. Reading it as active would let a run
  opened and never touched hide the specific reason behind `no-news`. Either way only the reason changes, never the action's
  kind (row 13 is a follow-up too), so the first property of §4 holds. One limit, measured on `main`: opening a run writes no
  `run_events` row (the insert in `CoordStore`'s open path writes none), so a run opened a minute ago also has no act. So in
  stage 2 the gatherer passes a run's newest act, or its `openedAt` when it has none. That gives the plan's reading, "older
  than the interval" measured from the run's start, and the decider's null arm is left as the closed direction for totality
  only. The interval is the state's own (`nextFollowUpAt`), and older means strictly older.
- **`news-never-pulls-the-clock-in`.** FU6 says news pushes the clock to `nextFollowUpAt(state, news)` and does not repeat
  movement's "if that is later". But "pushed" already names a move later, and Task 2's own case list says the clock is
  pushed, "never pulls it in". FU5 says "the read-back's promise still sets the first clock of `in-progress`". Table 11.5b
  gives that promise up to seven days, so news on day one that pulled the clock to day two would bring a follow-up five days
  before the date the owner promised. §5.4 says news "resets" the clock, which is meant to buy the owner time, not to bring
  the next nudge nearer. The two-news limit also only makes sense if each news can add time and never take it away.
- **`news-reset-limit-is-the-deciders`.** §5.4's "at most twice" is a constant of the decider (`NEWS_RESET_LIMIT`, 2), not a
  sixth L0 constant: no operator setting or other reader names it.
- **`spread-filters-the-rows-due-at-boot`.** `spreadAfterBoot` itself keeps only the rows due at or before the boot, so the
  rule that a row not yet due keeps its time is the decider's and is tested there (review focus 5).
- **`follow-up-reasons-carry-a-line`.** The plan's reason map holds `true`; each reason holds one line of what it means, as
  the request states do, for the skill's reference and band 3.

## 4. Mutation rows

Every decider registered at floor 1 through `FOLLOW_UP_MUTANT_SETS`; each set was run through the floors' own runner, and
every mutant was killed. The plan's seven named mutants are in the sets (F3, F4, F5, F6, S8, S4, X1).

| Decider | Mutants | Before | After |
|---|---|---|---|
| `followUpDue` | 35 | not registered | 1 |
| `followUpStreak` | 14 | not registered | 1 |
| `nextFollowUpAt` | 5 | not registered | 1 |
| `spreadAfterBoot` | 7 | not registered | 1 |

Two are left out on purpose, each equivalent: dropping `f.state === 'in-progress' &&` from row 12 (only an in-progress request
reaches it), and sorting `due` in place (it is the filter's own new array).

## 5. Known limits
