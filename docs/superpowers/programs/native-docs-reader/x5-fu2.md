# Task X5-FU2: the setup command's follow-ups of HTML artifacts

The task note for native Docs reader waves 65 and 66 (X5-FU2: run 4223, finished in run 4241). It is what the ledger should learn from the work. The design is `docs/superpowers/specs/2026-11-19-native-docs-html-artifacts-design.md`, and its leaf plan is `docs/superpowers/plans/2026-11-19-native-docs-html-artifacts.md`. That plan's Results section, "Follow-up wave X5-FU2", gives what was measured, every mutation row and the slips.

Run 4223 committed items 5, 3 and 2, left item 1 built but uncommitted and item 4 measured, then stopped. Run 4241 merged that work (kept as local commits, never pushed) over `main` at `1ca7c235e1`, applied item 1's kept patch, finished items 1 and 4 and completed the record. The items were built and reviewed as separate local commits and landed as one: before the first push the branch was rebuilt as a single commit of the same tree over `1ca7c235e1`, as the coordinator ruled.

## In short

- **Item 1, `x5-fu-mac-port-remedy`.** On a Mac, a CCRC_PORT line in the exposure file that the shell reader cannot decide now gets the one-step remedy Linux gives: remove it there and write it in ccrc.env. `_exp_art_cport`'s case has a Mac arm, which fires only when the first line the shell reader cannot decide leads with CCRC_PORT, or `export` and CCRC_PORT, then `=`; any other undecided line keeps that reader's own remedy, and so does a CCRC_PORT line below another undecided line.
- **Item 2, doctor's `name` check.** It never prints a host of CCRC_DDNS_DOMAIN with a credential's shape: such a host is named by its key only, in the artifacts arm's words. An ordinary list is printed byte for byte as written, and the printer fails closed.
- **Item 3, the server's CCRC_PORT boot warning.** A value the shape half of the answer mask would alter (`SHAPE_MASK`, escapes stripped) is named by its key only; any other value is quoted only up to eight characters, and a longer one is described by its length.
- **Item 4, the Caddyfile writer's console port.** Moved by the value, not the refusal (the coordinator's ruling, way 2): `_exp_console_port` takes `_exp_art_cport`'s port wherever that reader decides, with the exposure file set aside in the tree's spelling, and keeps the plain read of ccrc.env where it does not. No console arm refuses anything new, and Linux answers as before for every shape, except an option-like value (`-n`, `-e`, `-E`), printed as written since fix round 1 where the old writer's `echo` printed an empty port. On a Mac two classes change, and the coordinator accepted every shape of both (ruling A): an `export CCRC_PORT=…` line, alone or after a plain line, now gives the port bash gives the server (a fix), and blanks after a value that is a port, or empty, no longer reach the Caddyfile (bytes only for a plain value; a fix for a quoted or empty one, whose quotes or empty port the old writer put in the proxy line). A wider probe measured 32 of 60 Mac rows changed and 0 of 60 Linux rows for the first build; after fix round 1 it measures 32 and 2 (measured again in fix round 2), because the format print moved the probe's own `CCRC_PORT=-n` row on both platforms while `abc` then a blank went back to its answer before the wave. Review 4266 found a class the probe lacked: on a Mac, an `export` line naming a value the server rejects (`abc`, `70000`, `0`, `-n`) moved the Caddyfile from 7788, where the server listens, to that value (F1). Fix round 1 takes the reader's port only when `_art_port` passes it, so since then no shape has a working console before and a broken one after.
- **Item 5, issue #3666.** The census's python rule-table scan reads each file once, not once per function body: the docs-l0 case went from 10.9 s to 0.5 s, with the same answer.
- **Deviations.** None. The growth check, run as CI runs it, measured `ccd/ccrc` at +3 net code lines after item 1 and +4 after item 4, and the doctor checks at +2, all inside the bound of 40, so no waiver entry was written. The two numbers reserved for run 4241 are returned unused (named in its head mail, not here: a number written in tracked text raises the ledger's floor).

## Choices made in the wave, for the ledger

| Choice | Why |
|---|---|
| The boot warning asks `SHAPE_MASK`, not `matchesShape` | The raw-text test missed a token split by a terminal escape (review finding) |
| A rejected CCRC_PORT longer than eight characters is described by its length | A port is five digits; a credential no shape knows would otherwise be printed whole |
| One phrase for a withheld value: `MASKED_VALUE`, exported from `artifacts/policy.ts` | One owner of the operator-visible words |
| Doctor's host list is joined field by field, never by replacing a host's text | A withheld host inside another would leave part of it shown (commit security review) |
| The Mac arm reads the named line with `mapfile` | The doctor fixture's PATH holds no system directory, and ccrc needs bash 4.4 already |
| The Mac arm's line is never printed, and the line read's error is silenced before its input is opened | The exposure file holds tokens; a file removed between the check and the read would otherwise print its path (the first build silenced it after the input, review 4266 A2) |
| The Caddyfile writer takes the reader's port only when `_art_port` passes it, else the plain read | For a value the server rejects it listens on 7788, the old writer's answer (review 4266 F1); a spelling the server reads but the test refuses (listed under Owed) keeps the old answer too, and the artifacts arm refuses it; one port test, the tier's own |
| `_art_hidden` withholds any control character | A terminal escape before a token hid its boundary while the server strips it and masks the token (review 4266 A1); no valid box's host holds one |
| The census keeps each file's text by the file a body's lines are in | A library body is judged by its own file, as before |
| The Caddyfile writer sets the exposure file aside as `"$f/."`, never by emptying the variable | An empty name turns `_box_unit_env`'s Linux refusal off, and the writer would put 7788 where ccrc.env names another port (row FU4-b) |
| Item 4's characterization test is one writer case over a shape of each class plus each arm end to end on three shapes | All 100 measured rows through four arms would be several hundred runs; the writer is every arm's one source of the port, and the arm runs prove each arm reaches it unrefused (about 13 s in all) |

## Slips, for the ledger

- Every Opus review was asked for at high effort and reported 15 (low) in its own context, in both runs.
- The item 4 stop mail said "50 ccrc.env shapes"; the table holds 25 shapes, each on both platforms and with and without a CCRC_PORT line in the exposure file.
- Run 4223's session ended a turn waiting on a background review agent, and did not come back to finish items 1 and 4.
- In run 4241 the brief asked for every Agent call in the foreground; the tool started both reviews in the background. The session ended no turn on either: it measured and built beside them, and each reported (item 1's in about 4 minutes, item 4's in about 16).
- Fixed `<label>.duckdns.org` hosts in item 2's case and Results, this note and item 4's first end-to-end case, which the topology guard refuses, and the two unused reserved numbers in the first records commit, which `deviation-refs` refuses: run 4241's gate found both, and both are fixed. Run 4223's review did not catch the hosts. The topology guard's range half reads every blob a branch adds, so a fix at the tip could not clear the older local commits; the cure was a rebuild of the unpushed branch as one commit before the first push (the coordinator's ruling).
- Item 5's fixture defines four bash functions in a test string (`_fx_a`, `_fx_b`, `_fx_c`, `_fx_lib`) that the harness integrity guard refuses unless listed as test-local helpers; neither run's gate ran that guard, and the pull request's fast run found it. They are now listed.

## Gate, for the next wave on these files

Run before the push, through the wrapper:
- the expose and doctor artifact suites, and the config, single-definition and census suites;
- the growth check as CI runs it;
- the document guards: deviation refs, anchors, citations, ccd line citations, the ledger guard and its suite, the cross-tree ledger, and topology clean (both halves, the branch half reading every blob the branch adds);
- the harness integrity guard (`ccd-harness-integrity.test.ts`, D-6051): a test that defines a shell function in a string has it shipped or listed as a test-local helper. Run 4241's gate left it out, and the pull request's fast run found item 5's four fixture functions.

## Supersedes

- `x5-fu.md`'s fix round 1 line ("a Mac's undecided line … take two steps") and its last follow-up line (the Mac's two steps): since item 1 a Mac takes one step when the first line there the shell reader cannot decide is the CCRC_PORT line. That file is left as written, as the worker rule asks.
- `x5-fu.md`'s follow-up that the Caddyfile writer should refuse as the tier does: item 4 moved the value only, as the coordinator ruled.

## Owed, for the ledger

- What is left of the one-owner bend in `_exp_console_port`: where `_exp_art_cport` does not decide, the plain read of ccrc.env stays. On Linux that is `export` and a space before `=` on the port line (the plain read misses it: 7788), and a quote left open or a backslash line above it, a carriage return inside a line, a non-ASCII byte in a NAME=value line or a NUL byte (the plain read finds the port; for a NUL byte systemd skips the file, so the old answer is wrong and kept). On a Mac it is every line shape the shell reader is conservative about. Since fix round 1 it is also every value the reader decides that `_art_port` does not pass, on both platforms. Refusing those shapes is the coordinator's ticket.
- On Linux the reader decides a value with blanks around it (systemd trims them), and both writers write it as written: `CCRC_PORT= ` writes `reverse_proxy 127.0.0.1: ` and `CCRC_PORT='9999' ` writes the quotes, while the server listens on 7788 and 9999. Unchanged by this wave; found by its probe.
- The coordinator's first wording of item 4's trailing-blank class ("the Caddyfile's bytes only") was too narrow: the class is every value bash reads without the blanks or tabs after it, quoted or not.
- The trap: an empty CCRC_EXPOSURE_FILE turns `_box_unit_env`'s Linux refusal off. No test empties it today; any new caller that sets the exposure file aside uses the tree's spelling, `"$f/."`.
- The Mac arm's line pattern runs in the caller's locale. glibc matches a line with an invalid byte in its value under `C.UTF-8` and `en_US.UTF-8` (measured); a Mac's libc was not measured.
- `ccrc expose duckdns` still accepts a console label with a credential's shape, and doctor's `exposure` and `cert` checks print the console's host as written.
- `config.ts`'s other boot warnings quote up to 40 characters of a value, unmasked (`CCRC_DISPATCH_ABANDON_MS`, the positive whole-number keys, `CCRC_WAKE_PRESSURE_GATE`, `CCRC_WAKE_HEADROOM_MIN_GIB`).
- `artifactConfig` is still handed `matchesShape`, so a refusal of an origin with a terminal escape inside would quote the split token.
- `_art_hidden` is wider than `_art_masked`, so a legal artifact host whose DuckDNS label is `sk-a` is withheld in `name` and printed in the same run's `artifacts` PASS.
- For a spelling the server's `Number()` reads but `_art_port` refuses (a leading zero, `+`, hex, `0b` or `0o`, an exponent, a decimal, a quoted value with a blank inside), on a Mac `export` line, the Caddyfile names 7788 while the server listens on the value, before the wave and now (review 4285 A2).
- Refuted by review 4285, carried: no case asserts the withheld wording on the artifacts arm's refusal lines or the DuckDNS prompt; a value withheld only for a control character is named in the shape's words.
- Refuted by review 4266, carried to the coordinator's ticket: the boot warning prints C1 controls, DEL and bidirectional marks raw through `JSON.stringify`; `ccrc expose duckdns` accepts a label over 63 characters or shaped like the service's own token; the CCRC_PORT remedy does not tell the operator to check what `ccrc.env` already names; no positive Mac case covers a leading `export` followed by a tab.
- The plain spelling of a CCRC_PORT value with a blank and a brace still reaches the Caddyfile on both platforms (review 4266 A4 closed only the `export` route), in the scope of refusing what the reader does not decide.
