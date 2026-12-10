# Closeout E: the box side

The task note for native Docs reader wave 128 (run 5682). It is what the ledger should learn from the work. The design is `docs/superpowers/specs/2026-11-19-native-docs-html-artifacts-design.md`, and its leaf plan is `docs/superpowers/plans/2026-11-19-native-docs-html-artifacts.md`. The wave closes the box-side carries of the earlier follow-up waves (X5-FU and X5-FU2, and the documents pass): the setup command (`ccd/ccrc`), doctor (`ccd/ccrc-doctor-checks`) and the server's boot warnings (`server/src/config.ts`).

Each point was built as its own commits, red first, and reviewed. Code on `main` was taken over a review's words wherever the two disagree.

## In short

- **The setup command's DuckDNS step** refuses a console label that is not one DNS label, and one with the shape of the service's own token, naming the key and the rule and never the value.
- **Doctor** withholds a host with a credential's shape in every check that prints one, in the name check's words, decided by one test per run.
- **The server's boot warnings** print a rejected value through one printer: the key only where the answer mask would alter the value or its raw text has a credential's shape; otherwise quoted, with control and direction characters escaped.
- **The Caddyfile writer** names the port systemd hands the server where the reader decides a value with blanks around it on Linux, and **doctor's caddyfile check warns** when the console port it would proxy to is not one the server is sure to listen on.
- **A guard** fails on any box-script line that empties or unsets the exposure-file variable.
- **The Mac arm's line pattern** runs in the C locale (D-9557).
- **Review 4266's residuals** are closed: the port remedy says to keep one CCRC_PORT line in ccrc.env, a value withheld only for a control character is named by that, and the refusal lines are pinned.
- **Doctor's Docs warning** names only the gaps of the capabilities this box's ccd does not list.
- **The `where` read's words** say "at most one more batch" in the test; the script's own comment stays as it is (see Limits).

## The points

| Point | Outcome | Where | Red first |
|---|---|---|---|
| 1. The DuckDNS label | Fixed. `cmd_expose`'s duckdns arm refuses a label that is not one DNS label (1 to 63 letters, digits and hyphens, no hyphen first or last), and a label of 8-4-4-4-12 hex digits in either case, the service's token shape. As the coordinator ruled, no other credential shape is refused at this step: a label such as `sk-` and eight letters can be a working name, and every print withholds it instead (a pinning case). An exposure file a box already has is not judged again, and doctor fails no box for it. | `9c0f74b657`, `02d39a7a2d`, `5ae32156b4` | 4 of 75 (the DNS label), 2 of 12 (the token shape) |
| 2. Doctor's hosts | Fixed. `_dr_host_shown` and `_dr_kv_shown` are the one printer; the exposure, cert and artifacts checks print every console, artifact and bind host through them, and `update-exposure`, `build` and `fleet` print the bind host and the dialled address through `_dr_host_shown` and `_dr_addr_shown` (the address dialled is unchanged). One test, `_art_hidden`, the wider one, decides every print of a run. | `1b36d87554`, `3c976ea8b8` | 1 of 25; 1 of 2 |
| 3. The boot warnings | Fixed. `shownRejected` (`server/src/config.ts`) prints the dispatch-abandon key, the positive whole-number keys, both wake keys and the port. It names the key only when the value, or its 40-character cut, is one the mask would alter (`SHAPE_MASK.maskDeep` alters it) or whose raw text `matchesShape` matches, as the coordinator ruled; otherwise it quotes it through `quotedForLog`, which escapes DEL, the C1 controls and the direction marks after `JSON.stringify`. The port warning describes a value longer than its bound by its length. `artifactConfig` is handed the same either-or test. | `b419bc6fee`, `bc2cfc4e36`, `1d5e6af030`, `39c1028660` | 10 of 78 on the old source; 4 of 78 (the cut, an OSC closed past it); 5 of 82 (the either-or test) |
| 4. The port reader | Fixed by value, as ruled: on Linux, where `_box_unit_env` decides a value with blanks around it, `_exp_console_port` writes the trimmed value systemd hands the server (an empty one is 7788). No new refusal. Every other class is in the table below, and since the stop the coordinator ruled on, `_check_caddyfile` warns for each of them. | `9dc21d5352`, `04f34a1848`, `947e320ac5` | 2 of 2 (the writer); 5 of 16 with the new arm removed |
| 5. The exposure-file variable | Fixed. The case "no box script empties CCRC_EXPOSURE_FILE" in `server/test/single-definition/docs-artifact-tiers.test.ts` fails on any assignment of the key in a box script other than its one definition and the set-aside spelling (`"$f/."` or `"$CCRC_EXPOSURE_FILE/."`), on an `unset` or `env -u` of it, and on a bare `local`, `declare` or `typeset` of it. `_box_unit_env` is unchanged. | `6d16ae3061`, `fa0ff13253` | 1 of 7 against a planted assignment |
| 6. The Mac arm's locale | Fixed under D-9557: the pattern in `_exp_art_cport` runs in a subshell with `LC_ALL=C`. A UTF-8 locale reads the Unicode spaces as blanks, so 6 of the 28 measured shapes answered differently. A Mac's own library is unmeasured. | `b63fa58c01`, `068242de14` | 6 of 7 (the control green) |
| 7a. The port remedy | Fixed. Both remedies that send a CCRC_PORT line to ccrc.env end "after checking what CCRC_PORT that file already names: keep one line there" (review 4266 L1-5). | `58c2611000`, `4f385c4ffe` | 3 |
| 7b. A Mac `export` then a tab | Added, a pinning case (today's answer, so no red is possible): the writer table's row "decided on a Mac only (export, then a tab)" (review 4266 L3-2). | `58c2611000` | none |
| 7c. Withheld wording | Added: every refusal line of `_art_config` and `_art_check_origin` that can hold a shaped value (the port, the console origin, the equality, loopback, address and port-form refusals) is pinned in the shape's words, and a tab-valued refusal line and DuckDNS label in the control character's. The DuckDNS prompt's shaped-label words were already pinned ("the DuckDNS prompt's refusals never print a shaped label", since `fe021c6cb1`). Unreachable with a shaped value, so with no case: the console-port equality, the console's own port and the loopback-origin refusals, whose values are digit or pattern checked first. | `58c2611000`, `4f385c4ffe` | none (pinning) |
| 7d. A control character's words | Fixed. `_art_words` names a withheld value "(a value with a control character, not shown)" when it holds a control character and no `sk-`, `eyJ`, `%`, `\`, `"`, escape or newline; anything else keeps the shape's words. So a token split by an escape, which the server's mask still finds, reads as a shape. `_art_q`, `_art_shown` and doctor's `_dr_host_shown` use it; without it doctor keeps the shape's words. | `58c2611000`, `4f385c4ffe` | 2 |
| 7e. The rest of review 4266 | Already true on `main`: F1 and A4 (`_exp_console_port` takes a port only when `_art_port` passes it, now through `_exp_cport_served`), A1 (`_art_hidden`'s control-character arm), A2 (the line read in `_exp_art_cport` silences its error before its input opens), A3 (`printf` in `_exp_console_port`). Its refuted items: L2-4 became point 3, L2-5 point 1, L1-5 point 7a, L3-2 point 7b; L2-2, L2-3, L3-1, L3-3 and L3-4 asked for nothing. Review 4285's A1, A2 and A3 were fixed in the second fix round of X5-FU2 (the plan's "A2." bullet and `x5-fu2.md`'s counts); its L2-1 residual is point 7d, its L3-3 residual point 7c. | | |
| 8. The Docs warning | Fixed. `_dr_docs_lacks` gives each word of `CCRC_DOCTOR_DOCS_CAPS` its own gap (per-doc history, the vision and promise sections, large-file reads, outside folders, the programme documents), and `_check_docs` names only the missing ones, in list order: one, `a or b`, or `a, b or c`. The old tail never named the programme documents. | `93babdafe8`, `3c11eeb71f` | 11 of 21 |
| 9. The `where` read's words | Fixed in the test: its comment says at most one more batch, only when a side or target lies past the cut, and the case title drops the claim about the extra batch it never counted (the count stays pinned by the case beside it). The same words in `verb_where`'s comment were taken back in the fix round, because that comment is text inside the script's embedded Python and the split pin reads a change there as a program change (see Limits). Words only. | `1e2b053b49`, and the fix round | none (words) |

## Point 4: the console port classes

Measured on 2026-12-10 with the setup command sourced in a fixture home, each platform forced. "The server" is what `config.ts` listens on for the value the service manager hands it (`Number()`, a whole number 1 to 65535, else 7788 with a boot warning). "Not decided" means `_box_unit_env` will not model what the service manager hands the server, so that port is unmeasured.

| Class | Spellings | The Caddyfile names (Linux; Mac) | The server listens on | Reported by |
|---|---|---|---|---|
| A. The reader does not decide; the plain read stays | `CCRC_PORT =9999`; a non-ASCII byte above it; on Linux `export CCRC_PORT=9999`; on a Mac ` 9999`, `9999 x`, a two-word line above | 7788 or the plain value; 7788, ` 9999` or `9999 ` | not decided | `_check_caddyfile`, WARN (the reader's words and remedy); `_check_artifacts`, FAIL, on a box with artifact keys |
| B. Decided; the port test refuses; the server rejects | `abc`, `-n`, `70000`, `0`, on Linux `9999 x` | the value as written, on both | 7788 | `_check_caddyfile`, WARN (`_art_port_why`, `_dr_port_fix`); `_check_artifacts`, FAIL, with artifact keys |
| C. Decided; the port test refuses; the server reads it | `07790`, `0x1e61`, `7790.0`, `1e4`, `+7790`, `' 7790'` | the value as written, on both | 7790, 7777, 7790, 10000, 7790, 7790 | `_check_caddyfile`, WARN; `_check_artifacts`, FAIL, with artifact keys |
| D. The plain blank-and-brace spelling | `CCRC_PORT=7790 } x {` | the value, into the proxy line; the same (a Mac does not decide it) | 7788 | `_check_caddyfile`, WARN; `_check_artifacts`, FAIL, with artifact keys |

Fixed by point 4 (Linux, decided, blanks around the value): `9999 `, ` 9999`, `'9999' ` and a lone blank now give the Caddyfile 9999, 9999, 9999 and 7788, the ports the server listens on. A box with artifact keys may show both the artifacts FAIL and the caddyfile WARN for one line: the first is about the tier, the second about the proxy.

## Choices made in the wave, for the ledger

| Choice | Why |
|---|---|
| The caddyfile check asks `_exp_cport_served`, the writer's own question, and never reads the Caddyfile's proxy line | One reader of the port and one port test (the coordinator's ruling: no second parser); the WARN says what caddy loaded was not measured |
| The caddyfile finding is a WARN | A class C box works (the server reads `07790`), and a FAIL would fail its update's doctor |
| `_exp_console_port` and the caddyfile check share `_exp_cport_served`; `_art_config` and the check share `_art_port_why`; the artifacts and caddyfile checks share `_dr_port_fix` | One owner per sentence and per decision |
| The control character's words are found positively, and an escape or newline keeps the shape's words | An unloaded or failing test keeps the cautious words, and a token the server's mask still finds is never called a control character only |
| The boot warnings withhold on either test, the mask's or the raw text's | The mask strips an escape sequence whole and leaves a token inside an OSC, CSI or APC sequence; the raw test finds it (the coordinator's ruling; no number) |
| The cut is judged too, not only the whole value | An OSC closed past the 40-character cut hides the token from the whole value's mask and shows it in the cut (found by a search, pinned) |
| The Mac arm's match runs in a subshell, not under the file's `local … LC_ALL=C` | Only that match changes locale |
| The Docs gaps are a `case` table beside the word list | One row per word; a pin reads that function's body, and the behaviour cases catch a missing row |

## Limits, measured and left

- **A real DuckDNS label with the token's shape** is refused by the duckdns arm. The way through is `ccrc expose byo` with that host's https origin, which accepts it but installs no DuckDNS updater, so keeping the address current is the operator's; or another subdomain.
- **A token glued after a DCS introducer** (an escape, then `P`, then the token): the mask strips the sequence with the token inside it, and the raw test finds no boundary before `sk-`, so the boot warning quotes the value escaped, up to its bound. A known limit, as ruled.
- **The answer mask** leaves a token inside an OSC, CSI or APC sequence unaltered. It is not touched here; the coordinator's ticket `close-fu-answer-mask-escape-sequence-gap` owns it.
- **Withholding any value with a C0 control or an escape**, a security review's suggestion for the boot warnings: left, since the ruling quotes such values escaped.
- **A Mac's own library** was not measured for the C-locale match (point 6).
- **The caddyfile WARN clears** once CCRC_PORT is fixed and the server restarted, before the arm is re-run and the Caddyfile rewritten; the remedy says to re-run it.
- **A value with `sk-` inside a word and a control character** (`desk-1` and a bell) gets the shape's words, which the server's mask would not find: the safe side, kept.
- **`verb_where`'s comment in `ccd/ccd` still says "ONE more batch"**: the read is at most one more batch, only when a side or target lies past the cut. The comment sits in the script's embedded Python, so changing it alone moves the program text the split pin compares, and the pin refuses it, rightly. It stays as it is under the coordinator's ticket `close-fu-where-read-batch-comment`.
- **The session hook's timing case at 64 KB** (the gated program within 1.15x of the program with the quiz row deleted) went red once on this pull request's first run, 11680 against 9894 cpu ms, a ratio of 1.181, on a file this wave does not touch. Run alone three times on the box this wave ran on, it passed at 0.997, 1.059 and 1.021. A sighting, left as it is.
- **The caddyfile WARN adds one reader call to every doctor run**, so the land-probe case that runs doctor eight times takes about one second longer. On the box this wave ran on, that case already passed its 20 s bound on neither `main` (22.6 s) nor this branch (23.7 s, run alone): a red on `main`, reported and left.

## Deviations

- D-9557, defined in the leaf plan (point 6).
- The growth check, run as CI runs it, measured `ccd/ccrc` at +12 and `ccd/ccrc-doctor-checks` at +33 net code lines, inside the bound of 40, and measured the same after the review fixes.

## For the ledger: what this wave supersedes

Each file below is left as written, as the worker rule asks.

- `x5-fu2.md`, "Owed": the Linux line "both writers write it as written" for a value with blanks around it: the Caddyfile writer now writes what systemd hands the server (point 4). The tier's readers still judge the value as written.
- `x5-fu2.md`, "Owed": "The trap: an empty CCRC_EXPOSURE_FILE … No test empties it today": a guard now fails on any such line (point 5).
- `x5-fu2.md`, "Owed": "The Mac arm's line pattern runs in the caller's locale": it runs in the C locale (point 6); the Mac's own library is still unmeasured.
- `x5-fu2.md`, "Choices made": "`_art_hidden` withholds any control character": it still does, and since point 7d the words say why.
- `x5-fu2.md`, "Owed": the one-owner bend in `_exp_console_port`: every class it keeps the old answer for now has a doctor finding (point 4).
- `closeout-documents-pass.md`, "Left for a code wave", item 1: done in the test (point 9); the script's comment stays, under `close-fu-where-read-batch-comment`.
- `w95-programme-docs-build-1.md` and the plan `docs/superpowers/plans/2026-12-03-docs-programme-documents.md` (its note that the Docs warning's tail does not name the programme documents): it names them now, and only the missing gaps (point 8).
- The leaf plan's D-9161 entry and its Results paragraph on the boot warning each carry a dated note for point 3.

## Gate, for the next wave on these files

Run before the push, through the wrapper: every file the wave touched; the expose and doctor artifact suites; the config, single-definition and census suites; the growth check as CI runs it; the document guards (deviation refs, anchors, citations, ccd line citations, the ledger guard and its suite, the cross-tree ledger, topology clean on both halves); the harness integrity guard; the layout guard; and the whole-tree guards. Add every test that reads a changed script as text: `grep -l` over the server tests for `ccd/ccd` and for `ccrc-doctor-checks` finds them (about 80 and 65). This wave's first run went red on two such tests the list above leaves out: the split pin, which reads `ccd/ccd`, and the runbook pins, which read the doctor checks.

## What a person sees

- At `ccrc expose duckdns`, a mistyped subdomain (a dot, a space, over 63 characters, a hyphen at an end) or a pasted DuckDNS token is refused before anything is written, and the refusal never repeats what was typed.
- `ccrc doctor` never prints a host or address that looks like a credential; it names the setting instead, and says "a control character" when that is the only reason.
- The server's startup warnings never print a rejected value that looks like a credential, and never print raw control or direction characters.
- On Linux, a CCRC_PORT written with a space after it no longer breaks the console's HTTPS proxy.
- `ccrc doctor` warns, under `caddyfile`, when the HTTPS proxy may point at a port the server does not listen on, and says how to fix it.
- When doctor or the setup command asks to move a CCRC_PORT line into ccrc.env, it says to check the line already there and keep one.
- `ccrc doctor`'s Docs warning says only what this box's Docs lacks.
