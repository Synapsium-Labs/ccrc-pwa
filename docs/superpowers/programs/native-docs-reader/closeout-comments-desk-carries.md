# Closeout E, part three: the comments and desk head carries (task note for the ledger)

Run 5484, wave 116 of the native Docs reader programme (ticket `close-e3-comments-desk-carries`). Nine carries from the reviews
of waves 87 to 93 (reviews 4775, 4798, 4805, 4822 and 4866), each read against `main` at `470d585bd1` before it was touched.
The code on `main` won over a review's words where they differed. Each fix is its own commit, and each new guard was measured
red without its fix. Counts are the failing cases of the one test file named, run alone.

Outcomes: **fixed** (own commit, red first), **already true** (cited), **measured and kept**, **left** (with the reason).

## What each point became

| # | Point | Held on `main`? | Outcome | Commits | Proof |
|---|---|---|---|---|---|
| 4 | `x6-fu-head-probe-hook-shared` (4866 F8): one width-probe hook for the desk row's stages and the drawer's give-way | Partly: the give-way already watched late fonts through the shared `watchLateFonts`; the skeleton was copied | fixed, done first | `c888413410` (cases), `e8232769ba` (move) | Seven cases pin both watches (in the crumbs, outside them, Open in browser's move; the width compare, a child joining, the give-way's own icons, a change below the children), green on the old code: desk head 77 to 80, drawer head 36 to 40, unchanged after the move. `DocsHead.tsx#useWidthProbe` |
| 2 | `x6-f1-fu-desk-github-coarse-probe` (4798 F5): under a coarse pointer a change made only of GitHub's nodes started no probe | Yes | fixed (D-9499) | `225f82e542` | The probe takes its own records back (`takeRecords`), and the `data-stage-move` mark is gone. Red first 2 of 81 (the coarse arm of the GitHub-nodes case, a new may-differ case). Take-back removed: the two no-loop cases red (62 reads against a cap of 8) |
| 3 | `x6-f1-fu-desk-listing-coarse-stage`: a listing under a coarse pointer tries stage 4 and draws it as 3 | Yes | measured and kept (D-9499) | none | Per probe, coarse against fine: 4 commits and 4 reads of the crumbs' box against 3 and 3, and the same 5 mutations of the row. Point 2's fix does not remove it, and no person sees it |
| 1 | `x6-f1-fu-desk-github-focus-carry` (4798): a focused View on GitHub moved at stage 4 with Page details closed lost the focus; a probe moved the focus twice | Yes | fixed (D-9499) | `52f778e9b0` | The panel's link follows the settled stage; the carry hands a focus on once, when the probe settles, else to the Page details button. Red first 2 of 85. Mutations: the panel on the trial stage, 1 red; no button fallback, 1 red. Focus moves below |
| 5 | `x6-f1-fu-desk-note-positive-evidence` (4822 F1, F2, F3, F4, F8; a section taking no comments) | Yes, all six | fixed (D-9498) | `3852f9d4fb`, `bb2f53d776` | `docsHeadWords.ts#deskDetailsNoteFor` takes `commentable`; the version page's too-large failure is the size limit; the size words claim nothing about how the page is shown. Red first 12 of 94 (eleven new cases and the load flake below). Mutations: the version page arm dropped, 2 red; `commentable` always true, 2 red |
| 6 | `x6-f1-fu-draft-twin-carries` (4822 F5, F6, F11, F13) | Yes, all four | fixed | `2927211629` (F5), `38b0d8ca52` (F6), `34a7f63ae4` (F11), `ddb64bb55d` (F13) | F5: `draftNoteFor` takes `sent`, red first 2 of 165 (words and sheet). F6: the stored mark stays across a later commit, 1 of 72. F11: the `atOld` arm removed, 166 before and after. F13: a prefix-path case; only the length check removed, 1 of 73 |
| 7 | `x6-f1-fu-notify-erase-in-tx-pin` (4805 F1) | Yes: no case erased a comment during the door's read | fixed (a pin) | `6445cddda4` | A comment erased while the door reads the registry is refused `not-queued` with nothing queued and nothing moved. Green on `main`'s code (it pins the transaction's re-ask); `renotifyVerdict` deciding without `erasedAt`: 1 of 10, that case alone |
| 8a | stale comment in `useArtifacts.ts` (4822 F7) | Yes | fixed | `c8635a459f` | The index's key holds its stay (`ArtifactList`, `ARTIFACT_INDEX_KEY`) |
| 8b | the comments cases' titles and notes (4805) | Yes | fixed | `6497cc1869` | The read of an erased comment asserts no Read stamp; "No notice of a comment is mailed at a hand-over"; the case that reads only the page is titled so |
| 8c | the erased comment's refusal sentence (4805) | Yes | fixed | `a5f4044bed` | "This comment has been read already, or its words were erased." and its two pins |
| 8d | `ccd/coordinator-skill/references/doc-comments.md` (4805, 4822 F7) | Yes | fixed, page and pins in one commit, no clause of the skill | `1a61f0e821`, `5fdd5ed45a` (wrapping only) | The checkout rule said once before the first command, git's measured errors (git 2.53), a stop when the fetch does not bring the commit, "every command from this page", and `comments list` leaving erased comments out. Two new cases; the stop sentence removed: 2 of 56 |
| 9 | the closing documents pass's task note (wave 114) | n/a | carried word for word, in a commit of its own | `aaf25772a1` | `closeout-documents-pass.md`, byte-equal to its text at `6d98b12909` (compared with `cmp`) |

Documents: the comments plan gains D-9498 and D-9499 and dated clauses under D-9282 and D-9281; the drawer plan's D-9288 and the
comments server-carries plan's D-9284 and D-9285 gain dated clauses. The comments spec needed none: its sentences stay true.

### Focus moves on View on GitHub, per probe (point 1)

No session can run a screen reader. What was measured instead: `focusin` events on the document in jsdom, under a coarse
pointer, before and after the fix.

| Case | Before | After |
|---|---|---|
| Page details open, focus on its GitHub link, a probe that settles at stage 4 again | 2 | 0, the same node |
| The row's link moved into an open Page details | 1 | 1, the panel's link |
| The row's link moved while Page details is closed | 0 (the focus fell to the page) | 1, the Page details button |
| The panel's link moved back into the row | 1 | 1, the row's link |

## Hand-off runs

Each file alone through the fleet's test wrapper, `--maxWorkers=2`, at loads of about 25 to 30: desk head 93 of 95, drawer
head 40, compact head 56 of 57, layout row 15, comments words 73, comments sheet 94; server envelope with both skill pins 377;
server source typecheck clean. The three reds are the load flake below. The full counts, the browser files and the guards are in
the wave-done.

**Load flake, not this wave's:** cases that wait for the whole Docs screen to settle ("a row that changes width by less than a
pixel is probed again", "the crumbs tell docs.css how many are drawn", the compact head's "at 390px a leaf draws the compact
row") fail under load with "Unable to find role button Export" or a 5 s timeout. Measured side by side on a checkout of
`main`'s code: 4 of 4 on both at a load of about 30, and the crumbs case 2 of 3 on `main`, 3 of 3 here.

## Slips

- Three implementer subagents each wrote a test file once outside the file tools (a python one-liner twice, `sed` once), and
  one put two source files back with `git checkout` and `git apply` to run its red-first cases. Each file was then written with
  the file tools, and every diff was read before the next point; the committed text is what was meant.

## For the ledger (merged rows and notes, not edited here)

- The comments plan's mutation rows W91-M10 to W91-M12, W91-M33, W91-M34 and W91-M42 to W91-M44 name `deskDetailsNoteFor`
  with its older inputs; their counts were taken before D-9498. W91-M26 names the `atOld` arm, which is gone.
- D-9262's item 6 still states the wave 91 words and its non-UTF-8 residual; D-9498 supersedes both. It was not edited
  because the closing documents pass changed the lines beside it.
- D-9282's fix round 1 bullet F6 pins a coarse-pointer control that no longer holds (D-9499).
- The comments server-carries plan's rows M6 to M9 and M12 were counted before this wave's two envelope cases, which type the
  page's commands too, so those mutants may now redden more cases (not measured). Row M13's case is now titled for the page.

## What a person sees

- On a touch screen, a keyboard user on View on GitHub keeps their place when the head runs short of room and moves the link
  into Page details: the focus goes to the link, or to the Page details button when the panel is closed, and never drops to
  the page. While the head re-measures, the focus does not jump back and forth.
- On a touch screen the head re-fits itself when GitHub's link changes (a branch the link can no longer reach, or the "may
  differ" note appearing), instead of waiting for the next resize.
- Page details stops saying things that are not true: a version of a large file no longer says it "did not open" beside a
  working Print; a large file shown as plain text is not told it cannot be shown whole; a PDF or text file still loading is
  not promised a Comment; the ledger's pages are never told about Comment; and a page whose listing changed says nothing.
- A comment typed on one of two identical sections stays marked "check that this is the section you mean" across later commits
  until a section is picked, and that note leaves once the comment is sent.
- A comment whose words were erased reads "This comment has been read already, or its words were erased." when Notify refuses.
- A coordinator answering a comment on a version its checkout lacks fetches once, then stops and says so instead of trying
  other commands.
