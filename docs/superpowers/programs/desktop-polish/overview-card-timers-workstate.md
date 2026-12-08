# Desktop polish wave 241: Timers and Work state move into the Overview card, and the phone handle names the pending timers

The task note for wave 241, written by its worker for the coordinator to fold into the ledger. The spec is §2.9 of
`2026-11-29-session-overview-card-design.md`, with its amended §2.5 bullet. Each claim says whether it was **measured** (read
on the tree, in a real Chrome or in a test run by this wave) or **inferred**.

## 1. What changed

Timers and Work state left the chat strips at every width and became Overview card sections. Mail, Helpers and Tasks are
unchanged, and the run page is unchanged.

| Item | Where | Basis |
|---|---|---|
| Work state is a card section right after Programme, folded by default, its pill the bare phase word (`workStatePill`), none when the session has no phase | `pwa/src/inspector/OverviewWorkStateSection.tsx`, `OverviewSections.tsx`, `pwa/src/session/workStateWords.ts` | Measured: the unit file's cases (b) to (e) |
| Timers is a card section right after Tasks (last on a phone, where Tasks, Mail and Helpers stay in the chat), open by default, its pill the pending count (`timersPill`), no pill at none | `pwa/src/inspector/OverviewTimersSection.tsx`, `OverviewSections.tsx`, `pwa/src/session/timersWords.ts` | Measured: the unit file's cases (b) to (e) |
| Each section is drawn only with something to show (`timersHaveSomethingToShow` for Timers); a failed read says so inside the section, with no pill | the two section files above | Measured: case (e), and the failed-read browser cases |
| Two new fold keys, `work-state` (folded) and `timers` (open), in `SECTION_FOLDED_BY_DEFAULT`, the one list of foldable sections | `pwa/src/inspector/overviewWords.ts` | Measured: the overview words suite |
| The phone's closed handle names the pending count: `Overview · 2 timers`, both the visible text and the accessible name, composed in L1 by `overviewHandleName` and `overviewHandleCount` over `OVERVIEW_WORD`, with `pendingTimerCount` as the count; at none, on a failed read and while the read is in flight it says `Overview`; the open handle keeps `Overview` | `pwa/src/inspector/OverviewHandle.tsx`, `overviewWords.ts`, `pwa/src/session/timersWords.ts` | Measured: case (f) and the browser handle cases |
| The strips' two lines are removed from the session screen's chat strips | `pwa/src/screens/SessionScreen.tsx` | Measured: case (a), in both skins and every placement |

## 2. One reader per fact

- `SessionTimersProvider` (`pwa/src/session/sessionTimers.tsx`) owns the page's one timers read. It wraps the whole session
  pane at every width, so the read lives while the phone's sheet is closed and the card is not in the document. The card's
  Timers section and the handle both consume it through its context; nothing else on the session page asks for the
  timers. Measured: case (g) counts the reads on a phone and at a desk, a column and a float opened and closed, and expects
  one; case (h) shows a cancel from the card re-reads and the handle's count follows through the shared read.
- The run page keeps its own `TimersSection` and `WorkStateSection`, with their own reader hook (the same hook, a different
  mount), unchanged in behaviour.
- Work state's read lives in the card's section, because only it needs it: no handle names a phase, so it is not a second
  reader of a fact the page already reads.

## 3. The proof

- **Unit.** `pwa/test/overview-timers-workstate.test.tsx` holds the wave's cases, by letter: (a) the strips hold neither
  section; (b) the order in the card at a phone, a desk column and a desk float; (c) Work state folded and Timers open, with
  a timer and its Cancel, and a click opens Work state; (d) the headings' pills; (e) a failed read in each section;
  (f) the closed handle's words for two, one, none, a failed read and a read in flight; (g) one read; (h) a cancel and a
  standing notice over an empty list. Cases (a) to (e) run in both skins; the handle's cases (f) to (h) run in Refined, and the browser file covers both skins. `pwa/test/work-state-mounts.test.tsx`
  and `pwa/test/overview-handle.test.tsx` carry the page-level mount and the handle's own cases. On the clean tree at the
  head of this task, the three files pass: 3 files, 50 cases.
- **Browser.** Two browser files are rewritten, both skins at 390 and at 1280: `pwa/browser/session-timers.browser.test.ts`
  (27 cases at the head, after the fix round) and `pwa/browser/session-work-state.browser.test.ts` (13 cases). Run alone
  through the wrapper, the other browser files that draw the card or the chat strips pass too: overview-phone 22,
  overview-card 65, refined-phone 61, session-polish 114, row-fit 133, history-timeline 16 with 1 skipped, one-waiting-page 12
  and session-header 100 (measured at the wave's third commit, whose `pwa/src` is the head's: later commits change only the two browser files above and this note).
- **Typecheck.** `tsc --noEmit` over `pwa/` was clean after the behaviour commit and again at the final head.

## 4. The mutants

Each mutant was applied with the file tools, run through the wrapper over the three unit files above, and restored with
`git checkout` of its one file; none is committed. Each turned named cases red, and the clean tree is green again after.

| Mutant | File | Red cases | Failure line |
|---|---|---|---|
| 1. The strips' two lines put back (with their imports and the class constant) | `pwa/src/screens/SessionScreen.tsx` | case (a) in all six placement and skin pairs; (g) both; (h) both; the work-state mount case, 11 red | `no Timers in the strips: expected <section …> to be null`; `expected "sessionTimers" to be called 1 times, but got 2 times` |
| 2. The Work state section's mount removed | `pwa/src/inspector/OverviewSections.tsx` | (b) in all six pairs; (c), (d), (e) in both skins; the work-state mount case, 13 red | `Work state right after Programme: expected -1 to be 3`; `Unable to find an accessible element with the role "button" and name /^Work state/` |
| 3. The Timers section's mount removed | `pwa/src/inspector/OverviewSections.tsx` | (b) in all six pairs; (c), (d), (e) in both skins; (g) on a phone; (h) both, 15 red | `a desk: Timers right after Tasks: expected [ … ] to deeply equal [ … ]`; `Unable to find an accessible element with the role "button" and name /^Timers/` |
| 4. The handle's count removed (the name and count functions take `null`) | `pwa/src/inspector/OverviewHandle.tsx` | (f), (g) on a phone, (h) first case, 3 red | `expected 'Overview' to be 'Overview · 2 timers'` |

Mutant 4 was also run against `pwa/browser/session-timers.browser.test.ts` alone, through the wrapper: 8 of 27 red, the four
390 px cases that read the handle's words (the pending timer's line, the cancel that makes the handle read `Overview` again,
the cancel of a timer already gone, and the plural on the closed handle), each in both skins. The desk and the other 390 px
cases stay green, as they do not read the count.

The first run of mutant 1 put back the two lines without the class constant the wave also removed, so it failed on a missing
name in every session render and proved nothing; it was discarded and re-run with the constant, and the table is the re-run.

## 5. Known limits

1. The run page's `TimersSection quiet` and `WorkStateSection mode="quiet"` options now have no production caller; they stay
   for their own tests, and a cleanup wave can drop them.
2. Work state is read when the card mounts, so on a phone's sheet or a desk float it pops in after the card opens.
3. At a desk with the float closed, or the column folded to its rail, a pending timer shows nowhere and the header's Overview button carries no count: spec §2.9 scopes the count to the phone handle.
4. The failed Work state browser case accepts a section that opens by default, where the brief says "once opened".
5. The desk `openCard` helper in the browser files decides from a non-retrying count: a latent flake, not seen in 40 runs.
6. The `[data-timers]` count assertions in the browser file can no longer fail; the `data-section` count carries the proof.

No deviation from the spec was found, so this note carries no deviation number.
