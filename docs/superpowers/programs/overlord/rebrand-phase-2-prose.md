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

This piece adds no dependence on the coding harness: it changes words the product owns, one guard's scan, and the
digest of a file the product ships.

## What changed

| Where | Lines changed | What |
|---|---|---|
| `README.md` | 139 prose lines, plus the title, the message and a note | The title is "Overlord"; the tagline leads with "The ultimate tool for an agentic solo developer."; a three-line note says the commands keep their names for now. Every product-name use in prose says Overlord; commands, paths, code spans and fenced blocks stay as typed. The fleet and team wording stays (the design's Agreed box) |
| `CLAUDE.md` | 7, plus the title and a two-line note | The note says the commands, paths and `CCRC_*` names keep their spelling until the rebrand renames them. No SAFETY rule, command or path changed |
| `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `ui/README.md` (prose lines only), `pwa/design/DIRECTION.md`, `.design-sync/conventions.md` | 11 | Product prose |
| `ccd/lib/overlord-constitution.md` | 4 | "their Overlord environment", "Overlord's tooling", "the operator's Overlord environment", "leave Overlord"; its sha256 in `shared/fleetRoles.ts#OVERLORD_SURFACE` moves with it (`constitution-digest-moves`) |
| `pwa/src` | 88 lines in 24 files | The console's words: refusals, cards, sheets, settings text, the passkey's display names |
| `server/src` | 100 lines in 17 files | Words the console shows from the server: refusal and item text, the run-close lane's item and feed text, the reclaim and collector words, the artifacts pages, the release push title |
| `shared` | 18 lines in 3 files, plus the digest | The test box's refusal sentences, one account sentence, one capture line the builds card shows |
| `pwa/public/push-sw.js` | 2 | The push notification's fallback title |
| Pins | 51 test files | Every pin that reads a changed sentence moved in the same change; none deleted, no floor lowered |

## What was kept, by class

| Class | Why it stays |
|---|---|
| Commands as typed (`ccrc <sub>`, `ccd`, `ccrc-api`) | Phase 3 renames them; a doc never names a command that does not exist yet |
| Paths and names (`~/.ccrc`, `ccrc.env`, `ccrc.service`, `CCRC_*`) | Phase 4, or never (`CCRC_*`, design 4.2) |
| The package name `@ccrc/ui` | The other half of phase 2 (run 4510) |
| Keys a program reads back | Actor wire tokens `'ccrc'`, the `by-ccrc` filter, frame markers, the SessionStart card's `ccrc:` subject, the user agent's `originator: ccrc`, regexes such as the drift policy's restored line, the passkey's user name, the artifact host's fixed not-found sentence ("This host serves ccrc artifacts by private link only.", which `ccrc doctor` matches byte for byte, from whatever build that box runs; its page title says Overlord) |
| Text sent out to Linear or GitHub | Outward-facing, and its readers must read the old text for ever |
| Agent-facing mail and `ccrc-api` refusals | Not a console screen; the skills and the commands change in phase 3 |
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
  more than 50 of them prose. The rename removed that prose by design, so the control fell to 92. The coordinator
  ruled (ask 956) that the scan learns the new name rather than a floor coming down: it now reads `Overlord`/`overlord`
  beside `ccrc` (`PRODUCT_NAME`), prose after it is held by the same two lists, and a command written under the new name
  is red until phase 3 places `overlord` (`NEW_NAME_IS_A_COMMAND`). "The Overlord", with its article, is the session's
  name and is not read. The floors stay as they were, now counted over both names, with a third control for the new
  name. This is design section 5, rule 2 (a guard learns a new command name before it is placed), done one phase early.
  Each new excused word stands with its sentence: the eleven entries the rename made stale were removed, and the new
  ones list their sentence or one exact literal of one file.
- **`passkey-user-name-kept`.** The passkey's `rp.name` and the user's `displayName` say Overlord. The user `name`
  stays "ccrc operator", the name a browser filed the existing key under. The `rp.id` and the user handle are
  untouched, so every passkey enrolled before keeps signing in. The new name shows only on a new enrolment.
- **`constitution-digest-moves`.** The Overlord constitution is in the living set, and the sandbox check compares the
  loaded file against `constitutionSha256`, so the digest moves in the same commit. While the two boxes run different
  builds during a rollout, the check reads the constitution as changed, as it does on any release that edits it.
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
  - other runs: `shared/api.ts` (21 reclaim and collector sentences), `settingsText.ts:112` and `updates.tsx:751`,
    `FlowsScreen.tsx` and `flowEdits.ts`, `kitWords.ts`, `server/src/buildCaptureLane.ts`, `continuity/quiz.ts`,
    `coord/untrustedBuildItem.ts` and the `linear/*` item text.
- **Peer packets.** README.md, CLAUDE.md and one line of `push-outbox-characterization.test.ts` are claimed by other
  runs; each holder answered yes to a unified diff before the edit.

## Mutation rows

| Mutant | Result |
|---|---|
| The new name dropped from the guard's scan | 3 red: the positive control (92, not above 100), the new-name case, the stale case |
| The guard's command switch flipped (the new name read as a command) | 1 red: the new-name case |
| The guard's session-name skip removed | 2 red: the console scan and the new-name case |
| The passkey's `rp.id` no longer the server's | 2 red in `pwa/test/auth-passkey.test.tsx` |
| The passkey's user name renamed | 1 red: the rename case |

## Left for later

- The skipped files above, once their claims are released (the package sweep's second step is the natural moment).
- The skills, `ccd`'s and `ccrc`'s own output, and agent-facing mail: phase 3, with the commands.
