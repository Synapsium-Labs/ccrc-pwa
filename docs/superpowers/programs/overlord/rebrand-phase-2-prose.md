# The rebrand to Overlord, phase 2: the product prose, notes for the ledger

Run 4512 built the prose rows of phase 2 of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md` (section 4.1,
"The README and docs", and the console words a person reads). The `@ccrc/ui` package's new name is the other half of
phase 2 and is built by its own pull request (run 4510); this one touches no package name and no import. It is one pull
request. This note says:

- what changed, by class, and what was kept, with the reason for each class;
- where the build departed from the brief, each by a slug;
- the mutation rows, and what is left for later.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: it changes words the product owns and one guard's scan.

Counts below are `git diff --numstat` against the branch's base, 2a33e5f064, at the fix round's tip.

## What changed

| Where | Lines changed | What |
|---|---|---|
| `README.md` | 140 lines out, 145 in: the title, the opening line the message now leads, and 138 prose lines; the five more lines in are the message's and the note's | The title is "Overlord"; the tagline leads with "The ultimate tool for an agentic solo developer."; a three-line note says the commands keep their names for now. Every product-name use in prose says Overlord; commands, paths, code spans and fenced blocks stay as typed. The fleet and team wording stays (the design's Agreed box) |
| `CLAUDE.md` | 8 lines out, 11 in: the title and 7 prose lines, plus the note's lines | The note says the commands, paths and `CCRC_*` names keep their spelling until the rebrand renames them. No SAFETY rule, command or path changed |
| `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `ui/README.md` (prose lines only), `pwa/design/DIRECTION.md`, `.design-sync/conventions.md` | 12 (2, 2, 1, 3, 2, 2) | Product prose |
| `pwa/src` | 88 lines in 24 files | The console's words: refusals, cards, sheets, settings text, the passkey's display names |
| `server/src` | 108 lines out, 117 in, 18 files | Words the console shows from the server: refusal and item text, the run-close lane's item and feed text, the reclaim and collector words, the artifacts pages, the release push title, the update dispatch's three refusal sentences (now matching their console twin in `refusalWords.ts`). The nine more lines in are comments and the close-refused mail's derived table (`MAIL_WHY`) |
| `shared` | 18 lines in 3 files | The test box's refusal sentences, one account sentence, one capture line the builds card shows |
| `pwa/public/push-sw.js` | 2 | The push notification's fallback title |
| Pins | 52 test files, the helper `pwa/test/failedChecks.ts` and the golden `pwa/browser/fixtures/artifact-answers.json` | Every pin that reads a changed sentence moved in the same change; none deleted, no floor lowered. New: the server passkey case, the handle's salt pin, the two mails' one-name pins |

## What was kept, by class

| Class | Why it stays |
|---|---|
| Commands as typed (`ccrc <sub>`, `ccd`, `ccrc-api`) | Phase 3 renames them; a doc never names a command that does not exist yet |
| Paths and names (`~/.ccrc`, `ccrc.env`, `ccrc.service`, `CCRC_*`) | Phase 4, or never (`CCRC_*`, design 4.2) |
| The package name `@ccrc/ui` | The other half of phase 2 (run 4510) |
| Keys a program reads back | Actor wire tokens `'ccrc'`, the `by-ccrc` filter, frame markers, the SessionStart card's `ccrc:` subject, the user agent's `originator: ccrc`, regexes such as the drift policy's restored line, the passkey's user name, the artifact host's fixed not-found sentence ("This host serves ccrc artifacts by private link only.", which `ccrc doctor` matches byte for byte, from whatever build that box runs; its page title says Overlord) |
| Text sent out to Linear or GitHub | Outward-facing, and its readers must read the old text for ever |
| Agent-facing mail and `ccrc-api` refusals | Not a console screen; the skills and the commands change in phase 3. Where one sentence serves a console item and a mail, the item says Overlord and the mail keeps ccrc throughout, so no mail mixes names: the close-refused notice takes its reason from `MAIL_WHY` (`runCloseRefusals.ts`), and the drift hand-over's record block is written with `product: 'ccrc'` (`driftPass.ts#recordBlock`); a pin on each mail refuses the new name in it |
| The Overlord constitution and its digest | Carried to phase 3 (`constitution-carried-to-phase-3`, below) |
| Log lines (`ccrc-server: …`, devtools `ccrc:` lines, boot refusals) | Read in a journal, not on a screen |
| The OpenRouter key label "ccrc" | A literal label the audit matches |
| Code comments and identifiers | Section 4.3 |
| History (plans, specs, programme notes, research, dated briefs) | Section 4.1: history stays as written |
| Stored rows | Rows already in `coord.db` keep their words; only new rows say Overlord |

Measured by the classification pass (non-comment lines that name the product, kept): `pwa/src` 276 package, 96 key,
36 command, 27 path, 24 log, 1 label; `server/src` 89 key, 29 agent mail, 18 command, 16 outward, 11 log, 1 label, 1 path;
`shared` 235 path, 96 key, 49 command, 15 log, 2 not shown on any screen, 1 the hook card's own label.

## Departures

- **`guard-learns-new-name-early`.** `server/test/single-definition/offered-commands.test.ts` (the console never offers
  a command the CLI lacks) counted `ccrc <word>` sites in `pwa/src`, with a positive control of more than 100 sites,
  more than 50 of them prose. The rename removed that prose by design, so the control fell below 100 (92 at the build,
  94 at the fix round's tip, measured with the new name taken out of the scan). The coordinator ruled (ask 956) that the
  scan learns the new name rather than a floor coming down: it now reads `Overlord`/`overlord` beside `ccrc`
  (`PRODUCT_NAME`). A hit under the new name that is SHAPED as a command (backticks, a `<code>`-like element, a command
  position) is red until phase 3 places `overlord` (`NEW_NAME_IS_A_COMMAND`). Plain prose after the new name is judged
  exactly as plain prose after `ccrc` is, so a prose `Overlord install` passes as a prose `ccrc install` does (the
  guard's KNOWN WIDTH: a verb that needs no subcommand passes in prose); making an unshaped `overlord <verb>` red is
  phase 3's, with the command. "The Overlord" (or "the Overlord"), with its article and capital, is the session's name
  and is not read; a lower-case "the overlord" is. The failure messages name the name they hit. The floors stay as they
  were, now counted over both names, with a third control for the new name. This is design section 5, rule 2 (a guard learns a new command name before it is placed), done one phase early.
  Each new excused word stands with its sentence: the eleven entries the rename made stale were removed, and the new
  ones list their sentence or one exact literal of one file.
- **`passkey-user-name-kept`.** The passkey's `rp.name` and the user's `displayName` say Overlord. The user `name`
  stays "ccrc operator", the name a browser filed the existing key under. The `rp.id` and the user handle are
  untouched, so every passkey enrolled before keeps signing in. The new name shows only on a new enrolment. Both
  sides are pinned: the browser's options (`pwa/test/auth-passkey.test.tsx`), and on the server a credential enrolled
  through `verifyRegistration`, stored from what it returned and read back, still verifies; the user handle's salt is
  pinned by its exact output (`userHandleFor('box.example')`), so a rename of the salt is red.
- **`constitution-carried-to-phase-3`** (review 4518, F7). The build changed four words of
  `ccd/lib/overlord-constitution.md` and moved its digest in `shared/fleetRoles.ts#OVERLORD_SURFACE`. The fix round
  restores both to main's bytes. Why: a designated Overlord that started before the update keeps the old digest in its
  newest start report until it starts again. The sandbox check compares that report's loaded sha with
  `constitutionSha256` (`server/src/continuity/sandboxCheck.ts`), so `launch-profile-unengaged` stands
  (`overlordLadderRead.ts`) and the Overlord gate refuses at step 6 (`overlordGate.ts`) until the session's next start,
  which only the `new-install` renewal brings (`renewalDue.ts`, `renewalReadings.ts#overlordInstallBehindOf`). Phase 2
  changes nothing on a running box, so the constitution's words move in phase 3, where a planned restart of the
  Overlord comes with the command rename.
- **`limit-wait-quote-kept`.** The README quotes the limit-wait row ("ccrc is waiting until HH:MM …"). That row's file
  is run 4510's, so the console still says ccrc, and the README's quote stays as the console says it until the row moves.
- **`flows-template-kept`.** The flows template's title stays "ccrc": one of its two lines is pinned by a test another
  run holds, and a half-renamed template reads worse than one left whole.
- **`chat-nudge-label-kept`.** The quiet chat line "ccrc: mail nudge" stays: in The Overlord's own chat, "Overlord:"
  would read as the session speaking.
- **`claimed-files-skipped`.** A file another run held was not edited, and a sentence whose pin sat in such a file stayed
  with it. Left for later, when those claims are released:
  - run 4510's files (the package sweep): `RenderBoundary.tsx`, `MoveSessionsSheet.tsx`, `SwapSheet.tsx`,
    `TestBoxBuilds.tsx`, `LimitWaitRow.tsx`, `RunsAdvancedScreen.tsx`, `RunsScreen.tsx`, `boxTokenWords.ts`,
    `MessageBubble.tsx`, `PrKeycap.tsx`, `PrSheet.tsx`, `SessionActionsSheet.tsx`, `delegationWords.ts`,
    `accountOrgWords.ts`, `placementWords.ts`, `heldByRowsWords.ts` (and its server twin `cleanupHeldBy.ts`, held equal by
    a parity test), and `.design-sync/NOTES.md`;
  - a sentence in a file of mine whose pin sits in one of run 4510's: the test box's Start over sentence
    (`testboxAdminWords.ts`, `startOverWhy`), pinned word by word by `TestBoxConnect.test.tsx`;
  - the closer's name, which the console now shows two ways (review 4518, F6): run rows and trails say "closed by
    Overlord" (`usePrograms.ts`, `trailWords.ts`, `closeWords.ts`), while the Runs screen's "by ccrc" row
    (`RunsScreen.tsx`) and the Advanced screen's "Closed by ccrc" (`RunsAdvancedScreen.tsx`) are run 4510's files. The
    two rows and their browser pin (`pwa/browser/runs-widths.browser.test.ts`, which only the merge queue runs) move
    together later; the `by-ccrc` filter key stays;
  - other runs: `shared/api.ts` (21 reclaim and collector sentences), `settingsText.ts:112` and `updates.tsx:751`,
    `FlowsScreen.tsx` and `flowEdits.ts`, `kitWords.ts`, `server/src/buildCaptureLane.ts`, `continuity/quiz.ts`,
    `coord/untrustedBuildItem.ts` and the `linear/*` item text.
- **Peer packets.** README.md, CLAUDE.md and one line of `push-outbox-characterization.test.ts` are claimed by other
  runs; each holder answered yes to a unified diff before the edit, README's twice (the fix round's one word too).

## Mutation rows

| Mutant | Result |
|---|---|
| The new name dropped from the guard's scan | 3 red: the positive control (94 at the fix round's tip, not above 100), the new-name case, the stale case |
| The guard's command switch flipped (the new name read as a command) | 1 red: the new-name case |
| The guard's session-name skip removed | 2 red: the console scan and the new-name case |
| The session-name skip widened back to a lower-case "the overlord" | 1 red: the new-name case |
| The passkey's `rp.id` no longer the server's | 2 red in `pwa/test/auth-passkey.test.tsx` |
| The passkey's user name renamed | 2 red: the rename case in `pwa/test/auth-passkey.test.tsx`, and the guard's stale case (its `'ccrc operator'` literal goes stale); review 4518 measured both, the build's row had run the pwa suite only |
| The user handle's salt renamed (`webauthn.ts#userHandleFor`) | 1 red: the salt pin in `server/test/auth-passkey.test.ts` (it was 0 before the fix round) |

## Left for later

- The skipped files above, once their claims are released (the package sweep's second step is the natural moment).
- The skills, `ccd`'s and `ccrc`'s own output, and agent-facing mail: phase 3, with the commands.
- The Overlord constitution's four product words and its digest: phase 3, with the planned restart of the Overlord
  (`constitution-carried-to-phase-3`).
