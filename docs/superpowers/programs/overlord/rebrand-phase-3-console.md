# Rebrand phase 3, piece C2.2: the console names the new commands

Overlord wave 295, run 4665. Spec: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`, sections 4.2, 5
and 6. The rule (coordinator, call 2844): text a person reads names the new commands, and says once, where the console
already explains commands, that the old names still work on every box. Text an agent runs, and text the server renders
into a session, keeps the old names (other pieces).

This piece adds no dependence on the coding harness: it changes words the console shows and a test that reads them.

## What moved

Every line of `pwa/src` that shows a person a command to type, measured on main `e9139dc4e2`: 27 lines naming `ccrc`
and 8 naming `ccd`. `ccrc` became `overlord`, `ccd` became `ovd`.

| File | What it shows now |
|---|---|
| `fleet/accountWords.ts` | the trouble card's three fix commands (`overlord account check`, `credential`, `disable`); the sign-in-off door's copy line (`overlord passwd`) and its lines (`overlord account add`, `overlord passwd`, `overlord expose duckdns`, `overlord auth on`); the insecure-origin line (`overlord expose duckdns`) |
| `screens/settings/ThisSessionCard.tsx` | `overlord passwd` in the passphrase sentence |
| `overlord/chatWords.ts` | "Read generation N in overlord history" |
| `fleet/settingsText.ts` | the Test box section's purpose (`overlord test`) |
| `fleet/scopeSweepWords.ts` | two lines naming `overlord doctor` |
| `fleet/TestBoxSection.tsx` | the switch note (`overlord test`) |
| `accounts/useStepUp.ts` | the not-configured refusal (`overlord doctor`) |
| `docs/docsText.ts` | four Docs failure sentences (`overlord doctor`) |
| `docs/artifact/artifactWords.ts` | `overlord expose artifacts`, `overlord doctor` |
| `fleet/boxSettingsWords.ts` | `overlord settings`, "An overlord test run" |
| `fleet/githubWords.ts` | two lines naming `overlord doctor` |
| `components/LoginScreen.tsx` | the unconfigured verdict (`overlord doctor`) |
| `session/ReapAuditRows.tsx` | the kept line (`ovd ws-attic`), both arms |
| `session/PrKeycap.tsx` | branch drift (`ovd ws-rename`) |
| `fleet/SessionActionsSheet.tsx` | the revive notes (`ovd start`, twice; `ovd ensure`) |
| `fleet/browserMcpWords.ts` | the per-session line (`ovd route --set browser=on`) |
| `fleet/workspaceAddWords.ts` | the left-behind refusal (`ovd start <account> …`) |

No line named `ccrc-api` as a command to move; its one use is kept (below).

## The one sentence that the old names still work

`OLD_COMMAND_NAMES` in `fleet/accountWords.ts`: "The old names still work on every box: ccrc, ccd and ccrc-api run the
same commands as overlord, ovd and overlord-api." It closes the sign-in-off door's "How to turn sign-in on" list, the
one place the console explains a run of commands, step by step.

## What keeps the old name, and why

| File | Text | Why |
|---|---|---|
| `fleet/FleetHostBanner.tsx` | `ccrc rollout`, `ccrc update` | the banner for a box left behind: such a box may predate the new names (call 2844) |
| `screens/updates.tsx` | `ccrc rollback --to <tag>`, `ccrc rollout --to <tag> --downgrade`, `ccrc update --to <tag>`, "Update this Mac with ccrc" | the way back: a rollback lands below the placement (call 2844) |
| `lib/refusalWords.ts` | `noBundleRollbackText` (`ccrc rollback --to`, `ccrc update --to`) | the same, by hand on the node (call 2844) |
| `screens/settings/boxTokenWords.ts` | "a stale ccrc-api on …" | names the client on a box whose release predates the token verb, so it predates the new names too |
| `fleet/settingsText.ts` | "(ccrc expose writes all three)" | `AFTER_VERB_PROSE` in `offered-commands.test.ts` reads this sentence by its old name; the brief leaves the lists' sentences unworded |

Left alone as the brief says: identifiers, storage keys, CSS names, `ccd` as a noun ("the fleet box's ccd is too old"),
`ccrc` as the product ("ccrc could not reach…"), paths (`~/.ccrc`, `ccrc.env`), `CCRC_*` names, log tags
(`[ccrc push]`), the passkey's user name, and comments, which no person sees.

## Carried

- `pwa/src/kit/kitWords.ts` (claimed by another programme): measured, and it shows no command line. Its `ccrc`/`ccd`
  uses are nouns ("ccrc's own skills", "The fleet box's ccd is too old"). Nothing is carried for the docs piece.
- Sentences the server renders into the console still name the old commands (for example a reap sentence naming
  `ccd ws-attic`); they are the server's text, another piece.
- The `(ccrc expose writes all three)` keep goes when a later piece rewords `AFTER_VERB_PROSE` with it.

## The census

`server/test/single-definition/offered-commands.test.ts`, describe "the console names the new commands". It reads the
same shown text as the offered-commands scan (the walker is now `shownOf`, shared by both; `hitsOf` keeps its
behaviour) and is red on any `ccrc <verb>` (a verb of `ccd/ccrc`'s dispatch), `ccd <verb>` (a `cmd_<verb>` of
`ccd/ccd`) or `ccrc-api` outside `OLD_NAME_KEEPS`, each keep a sentence in one file with its why. A keep that no longer
stands is red too.

Mutation rows, measured by hand on the file alone:

| Mutant | Result |
|---|---|
| `ccrc doctor` put back in `scopeSweepWords.ts`, `ccd ensure` put back in `SessionActionsSheet.tsx` | red: 1 case, both lines named |
| the `boxTokenWords.ts` keep's sentence changed so it no longer matches | red: 3 cases (the probe case, the census, the stale keep) |

## Departures, by slug

- `old-names-sentence-in-the-sign-in-door`: the sentence went into the sign-in-off door's explained list, the one
  place the console explains a run of commands; no new surface was added for it.
- `census-in-offered-commands`: the census extends the existing console-text scan rather than adding a second scanner
  in `pwa/test`, so one walker reads what a person sees.
- `expose-sentence-kept-for-the-lists`: see the keep table.
- `stale-client-kept`: see the keep table.
- `connect-sheet-by-packet`: `pwa/test/connect-sheet.test.tsx` was claimed by run 4661; the pins changed only after
  its holder's yes to the exact hunk.
