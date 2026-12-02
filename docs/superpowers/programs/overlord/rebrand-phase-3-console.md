# Rebrand phase 3, piece C2.2: the console names the new commands

Overlord wave 295, run 4665. Spec: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`, sections 4.2, 5
and 6. The rule (coordinator, call 2844): text a person reads names the new commands, and says once, where the console
already explains commands, that the old names still work on every box. Text an agent runs, and text the server renders
into a session, keeps the old names (other pieces).

This piece adds no dependence on the coding harness: it changes words the console shows and a test that reads them.

## What moved

Measured on main `e9139dc4e2`, 36 lines of `pwa/src` show a person a `ccrc` command to type and 8 a `ccd` one. 27 of
the `ccrc` lines moved to `overlord` and nine were kept (below); all 8 `ccd` lines moved to `ovd`.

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

`OLD_COMMAND_NAMES` in `fleet/accountWords.ts`: "The old names keep working: ccrc, ccd and ccrc-api run wherever they
are installed, and where overlord, ovd or overlord-api is placed beside one, the two names run the same installed
file." It closes the sign-in-off door's "How to turn sign-in on" list, the one place the console explains a run of
commands, step by step.

It is true on every box it can be read about (review 4672 F3): rule 5 of the spec's §5 keeps the old names wherever
they are installed, and rule 1 places a new name only as a second name of the same installed file. It does not say a
new name exists where placement refused or has not run, and it does not say a server-role box has a client.

## What keeps the old name, and why

| File | Text | Why |
|---|---|---|
| `fleet/FleetHostBanner.tsx` | `ccrc rollout`, `ccrc update` | the banner for a box left behind: such a box may predate the new names (call 2844) |
| `screens/updates.tsx` | `ccrc rollback --to <tag>`, `ccrc rollout --to <tag> --downgrade`, `ccrc update --to <tag>` | the way back: a rollback lands below the placement (call 2844) |
| `lib/refusalWords.ts` | `noBundleRollbackText` (`ccrc rollback --to`, `ccrc update --to`) | the same, by hand on the node (call 2844) |
| `screens/settings/boxTokenWords.ts` | "a stale ccrc-api on …" | names the client on a box whose release predates the token verb, so it predates the new names too |
| `fleet/settingsText.ts` | "(ccrc expose writes all three)" | `AFTER_VERB_PROSE` in `offered-commands.test.ts` reads this sentence by its old name; the brief leaves the lists' sentences unworded |

Left alone as the brief says: identifiers, storage keys, CSS names, `ccd` as a noun ("the fleet box's ccd is too old"),
`ccrc` as the product ("ccrc could not reach…"), paths (`~/.ccrc`, `ccrc.env`), `CCRC_*` names, log tags
(`[ccrc push]`), the passkey's user name, and comments, which no person sees. The updates screen's "Update this Mac
with ccrc on the Mac itself" names the tool, not a command to type, so the census does not read it and no keep is
needed.

## Carried

- `pwa/src/kit/kitWords.ts` (claimed by another programme): measured, and it shows no command line. Its `ccrc`/`ccd`
  uses are nouns ("ccrc's own skills", "The fleet box's ccd is too old"). Nothing is carried for the docs piece.
- Sentences the server renders into the console still name the old commands (for example a reap sentence naming
  `ccd ws-attic`); they are the server's text, another piece.
- The `(ccrc expose writes all three)` keep goes when a later piece rewords `AFTER_VERB_PROSE` with it.
- Known residual (the coordinator's ruling on review 4672): on a fleet box where placement refused or has not run, the
  console's moved lines name a command that is not there, and the old-names sentence shows only in the sign-in-off
  door. Doctor's second-names line (piece C2.1) tells a person on that box; the follow-up
  `rebrand-server-text-second-names-fact` is what would let the console know. Nothing else is built here.

## The census

`server/test/single-definition/offered-commands.test.ts`, describe "the console names the new commands". It reads the
same shown text as the offered-commands scan (the walker is now `shownOf`, shared by both; `hitsOf` keeps its
behaviour) and is red on any `ccrc <verb>` (a verb of `ccd/ccrc`'s dispatch), `ccd <verb>` (a `cmd_<verb>` of ccd, or
a label of its dispatch, so the aliases `list` and `pick` count) or `ccrc-api` outside `OLD_NAME_KEEPS`. Each keep is
in one file, with its why, and is either a sentence of more than two words or a whole literal (a code element's text,
a template piece). Each keep also carries the number of lines it excuses, so a new line carrying a kept command in a
kept file is red even where the keep's words would cover it (review 4672 F1). A keep that no longer stands is red too.
It checks only that the old names are gone: whether an `ovd <verb>` or an `overlord-api` line names a command that
exists is not checked (the `overlord <verb>` lines are, by the older scan in the same file).

The banner's two keeps are whole literals, `ccrc rollout` and `ccrc update`, each counted at 2: each command sits alone
in a code element, and the text around it is another literal, so no sentence of more than two words holds it.

Mutation rows, measured by hand on the file alone:

| Mutant | Result |
|---|---|
| `ccrc doctor` put back in `scopeSweepWords.ts`, `ccd ensure` put back in `SessionActionsSheet.tsx` | red: 1 case, both lines named |
| the `boxTokenWords.ts` entry's `sentence` in `OLD_NAME_KEEPS` changed so it no longer matches (`on` to `at`; re-measured by the docs piece C2.3 on main `96d59aec87`) | red: 4 cases (the probe case, the census, the stale keep, and the new-line case, whose count guard then names the stale keep too) |
| a new unrelated line `<code>ccrc rollout</code>` in `FleetHostBanner.tsx` (fix round 1; re-measured by the docs piece) | red: 2 cases, each an array diff naming the banner keep's count: the keep case (`excuses 3, counted 2`) and the new-line case, whose probe makes it 4 |
| a new unrelated sentence naming `ccrc rollback --to` in `refusalWords.ts` (fix round 1) | red: 1 case, the census, naming the line |
| `miscounted`'s comparison made to pass always (`n === k.count` read as `true`; fix round 2, the mutant re-measured and named by the docs piece) | red: 1 case, the new-line case, which runs the guard over the tree plus its probe |
| `miscounted`'s ternary removed, so the guard names every keep (measured by the docs piece) | red: 2 cases, the keep case and the new-line case |
| the literal arm of `keeps` changed to a substring match (fix round 2) | red: 1 case, its negative probes (the kept rollout command inside a longer sentence in the banner's file) |
| the literal arm of `keeps` changed to a match on the start of the text (the docs piece's new probe, review 4675 point 4) | red: 1 case, the probe `<code>ccrc rollout --to v1</code>` in the banner's file |

The new-line case derives the miscount it expects from the keep's own count (`banner.count + 1`), never a written
number (review 4675 point 3).

## Departures, by slug

- `old-names-sentence-in-the-sign-in-door`: the sentence went into the sign-in-off door's explained list, the one
  place the console explains a run of commands; no new surface was added for it.
- `census-in-offered-commands`: the census extends the existing console-text scan rather than adding a second scanner
  in `pwa/test`, so one walker reads what a person sees.
- `expose-sentence-kept-for-the-lists`: see the keep table.
- `stale-client-kept`: see the keep table.
- `connect-sheet-by-packet`: `pwa/test/connect-sheet.test.tsx` was claimed by run 4661; the pins changed only after
  its holder's yes to the exact hunk. Packet 1 was a unified diff of the file against main `e9139dc4e2`, sent in mail
  47121; the holder said yes in delivery 47128. It carried every changed line, the new assertion that the gate-dark list
  ends with `OLD_COMMAND_NAMES` included. Packet 2 (fix round 1) was a one-hunk diff against the branch tip
  `8edf31dee8`, rewording that assertion to the new sentence, sent in mail 47183; the holder said yes in delivery 47187.
