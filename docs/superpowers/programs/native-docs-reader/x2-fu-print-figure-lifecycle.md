# x2-fu-print-figure-lifecycle: a Print waiting on figures, across a reset and a thrown check (wave 71, run 4357)

The task note for wave 71 of the native Docs reader programme, ticket `x2-fu-print-figure-lifecycle`, for the coordinator to fold
into the ledger. It carries two findings of review 4335 (of wave 68, P5.5, #3767) into code: F2, a Print waiting on a figure run
that a reset ended, and F3, a check that throws stopping every later figure. It implements spec 2026-11-18 §4.6's existing print
lifecycle ("Print waits at most 10 s after `print-figures`; whatever has not arrived prints as source"); it is not a new deviation,
and it changes no wire field, frame op, library, gate, deadline, cutter, cap or print resource policy. Read at `main` `fb7af7429b`
(which holds #3767).

## What landed

**F2: the run a press asked is named by the figures it was asked of, not by its number.**

- `usePrintFigures.ts` (L4): one `ask` function names one text's figures for the body's life. An ask and every figure keep it;
  a new text (the hook's `key`) publishes a new one, at the same moment its pictures are dropped and revoked; another body is
  another hook, so it has its own. No field was added to `PrintFiguresState`: the existing `ask` carries the identity, and its doc
  comment now says so.
- `printPlan.ts#figuresSettled` (L1) takes `AskedFigures` (`{ ask, run }`, the function the press called and the run it answered)
  in place of a bare number. Figures published under another `ask` are no longer the ones asked of: that run can never finish, so
  Print has nothing more to wait for from it. Under the same `ask` the old rule stands unchanged: the run asked and settled ends the
  wait; any other run (a republish that lags the ask) does not.
- `usePrint.ts` (L4) records `{ ask, run }` at the press. Nothing else of the press changed: choice, the part on screen, the
  deadline from the press and the cancel when the source goes are as before. A superseded run asks the frame for nothing new; the
  new text's figures print as their source under the note, as any figure that has not come does (§4.6).

**F3: a throw in one figure's own work is that copy's refusal, and the queue goes on.**

- `usePrintFigures.ts`: the check (`checkFigurePng`) and the address (`figureObjectUrl`) are each guarded, and nothing else in the
  queued step. A throw in either counts as a refusal of that copy: the copy comes back checked with no picture, an earlier copy's
  picture of the index stays as a refused copy leaves it, the run still settles, and the next figure is checked. The queue stays
  serial, a replaced copy's check is still dropped, and cleanup at a new ask, a new text and the body going is unchanged. The PNG
  checks, the caps, the console's re-encode, the URL lifecycle, the source fallback and D-9163 are untouched.

## Red first, then green, then each fix reversed

The cases, at the print hook seam (`usePrint`, driven by `renderHook` with hand-made sources and with the real `usePrintFigures`)
and at the Docs screen (the reader rig):

| Case | File | What it pins |
|---|---|---|
| T1 | `docs-print.test.tsx` | another body ends the wait on the run the press asked of the old one: its figures carry the same run number, not settled; Print prints the new page once its tree is prepared, well before the deadline, with no old picture and no new ask, and prints once |
| T2 | `docs-print.test.tsx` | a new text in the same body (the real figures hook, keyed by the text): Print prints the new text once prepared, the old picture revoked and not printed, the frame not asked again, one print |
| T3 | `docs-print.test.tsx` | CONTROL: a run still current (same `ask`) keeps the press waiting to its deadline, through a republish that lags the ask (run 2, settled) and then an unsettled run 3; one print at the deadline |
| T4 | `docs-print.test.tsx` | a figure whose check throws (an injected bitmap release fault) prints as its source under the note; the next figure is its picture; Print prints when both came, without the deadline |
| T5 | `docs-print-figures.test.ts` | the hook: a check that throws and an address that cannot be made are refusals; the third figure settles the run; a later copy that throws keeps the earlier picture; every address made is revoked when the body goes; no rejection escapes |
| T6 | `docs-print-figures.test.ts` | `figuresSettled`: figures under another `ask` at the very run number asked are not waited for; the same `ask` behind the ask is |
| T7 | `docs-print-figures.test.ts` | the hook keeps one `ask` across an ask and its figures, and publishes another for a new text |

The failure injections are local: a decoder stub whose bitmap `close` throws, a canvas `toBlob`, and the test setup's
`URL.createObjectURL` mock made to throw once. No frame can cause either fault; F3 is a defensive lifecycle fault.

**Red first** (base source `fb7af7429b`, the cases as first written): T1, T2, T4, T5 and T7 red; T3 green, as a control should
be (log kept by the worker). T1 and T2 then needed their fake clock moved in short steps, each its own act, because the new page's
tree lands after an advancing act ends and its print task is scheduled only then; the case text changed, not the hook. So the red
on the final case text is the combined reversal below.

**Green** at the final source: `docs-print-figures.test.ts` and `docs-print.test.tsx` whole, 85 of 85; the pwa typecheck
(`tsc --noEmit` over pwa's `tsconfig.json`, which includes `test/`) clean.

**Each fix reversed** (one at a time on the final source, then restored; the diff's hash checked equal after each):

| Mutation | Red |
|---|---|
| M1: drop the `ask` identity test in `figuresSettled` | T1, T2, T6 |
| M1c: test the run's number instead of the `ask` (`run !== asked.run` ends the wait) | T1, T3, T6 and the existing lag row of `figuresSettled` |
| M1b: a new text keeps the old `ask` | T2, T7 |
| M2: no guard on the check | T4, T5 (and the rejection escapes) |
| M3: no guard on the address | T5 |
| all four together (the base's behaviour on the final case text) | T1, T2, T4, T5, T6, T7 |

## Pre-commit review

One Sonnet reviewer read the diff before the commit: nothing critical or important. Taken: the `ask` doc now says to pass it on
unwrapped (a wrapper made per render would end every wait). Recorded for the coordinator, not changed here:

- `printFigures.ts#checkFigurePng`'s doc says "Never throws", but a throw from the bitmap's `close` in its `finally` escapes it (the
  fault T4 and T5 inject). The file is outside this wave's paths; the guard in the hook is what holds now. A one-line follow-up.
- Not covered by a case: a real figures hook whose run never settles reaching the deadline (T3 uses hand-made figures with one
  `ask`), and a press in the single commit after a new text renders and before its reset effect runs (read as harmless: the press
  asks the old `ask`, the reset then ends the wait, and the new text prints with its figures as source).

## Not measured

- No browser leg and no installed or device evidence (out of scope by the brief); the cases run under jsdom.
- No local full suite and no broad build: the two focused files whole and the pwa typecheck only.
- The workspace had no installed dependencies. The test wrapper's local fallback ran its own clean install of the pwa package in
  this workspace on the first run (the test box runs only the server package); the ui package's dependencies were linked
  read-only from a sibling workspace at the same lockfile, not installed and not changed. Neither touches the repository.
