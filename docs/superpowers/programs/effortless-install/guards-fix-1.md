# Effortless install, follow-up `guards-fix-1` (epic `sizing`): the hook and the corpus catch up with `setup` and `sizing apply`

Run 5327, filed under wave 3. There is no wave file: review 5206's findings on wave 3 (measured at `eec89991`, before the
code of waves 9 and 3 merged) are the spec, re-found by their text on `origin/main` at `4a35fe6f48`. The plan index
`docs/superpowers/plans/2026-12-05-effortless-install.md` and its Global constraints bind the work. This note may define one
deviation, D-9476.

## The findings

- **F1.** `server/src/coord/approvalguard.ts` has two classifier rows for `sizing apply` (the `ccrc` and `overlord` subcommand,
  and a direct run of `ccd/ccrc-sizing` with `apply`), and wave 9 added rows for `setup` (the verb, and a direct run of
  `ccd/ccrc-setup`). The session hook's static copy of the forbidden set (`APPROVAL_FORBIDDEN_JQ` in `ccd/session-hook.sh`,
  documented there as held equal to the classifier) has no twin for the sizing rows. The parity test
  (`server/test/session-hook-approval-deny.test.ts`) compares the two only over `server/test/fixtures/approvals/guard-corpus.json`,
  which has no sizing or setup row, so the disagreement goes unseen.
- **M-a.** The classifier rows allow a quote only right after the program name, so `sizing "apply"`, `"sizing" apply`, a
  `$X` holding `apply` and the sizing script run with a quoted `apply` classify `escalate`, not `forbidden`. The `setup` row has
  the same shape.
- **M-b.** The classifier over-refuses prose: a `git commit -m` whose message names the sizing verb, a `grep -n` for the
  phrase, a `gh pr create --body` naming it and a heredoc holding it all classify `forbidden`, and the sizing script row does not
  check which program the segment runs (the setup script row does).
- **runPty drain (call 3889).** `server/test/ccrc-setup.test.ts` failed once in the merge queue: the stubbed sign-in case's
  expected `Signed in.` line was not matched although the stub exited 0 in 175 ms. Its `runPty` helper resolves on the pty's
  exit before the trailing output has drained.

## F1 measured: does the hook have a setup arm?

Yes, in part. Measured at `4a35fe6f48` by running the hook's jq program in its three modes and `approvalClass` over the same
commands (the verbs are written split here, as the hook reads prose):

| command shape | classifier | hook `class` | hook `account` | hook `deny` |
|---|---|---|---|---|
| the setup verb, bare or with flags, either name | forbidden | `account` row | `account` row | `account` row |
| the setup verb with the word quoted | escalate | nothing | `account` row (`norm` strips the quotes) | `account` row |
| a direct run of `ccd/ccrc-setup` | forbidden | **nothing** | `account` row (`SETUPRUN`) | `account` row |
| the sizing verb with `apply`, either name | forbidden | **nothing** | nothing | **nothing** |
| a direct run of `ccd/ccrc-sizing` with `apply` | forbidden | **nothing** | nothing | **nothing** |
| a commit message, `grep`, PR body or heredoc naming the setup verb | forbidden | `account` row | `account` row | `account` row |
| the same naming the sizing verb | forbidden | nothing | nothing | nothing |

So the hook has a setup verb row in `fmatch` (every mode) and `xmatch` (a `$VAR` program), and a setup script row
(`SETUPRUN`) in the account section only, which `class` mode never reads: the parity gap the reviewer saw for setup is the
script row. It has no sizing row at all, so a dispatched child, which runs with permissions bypassed and raises no prompt,
is not stopped from adopting the machine's sizing. The reviewer's own grep was refused by the setup verb row: it matches the
words anywhere, prose included, in every mode, and `account` mode runs on every session.

## Done in this run

- **runPty drain (call 3889).** `server/test/ptyRun.ts` holds the pty driver: on the pty's exit it keeps reading until the output
  has been quiet for 100 ms (at most 2 s) before it resolves, and it never types into an exited terminal. node-pty 1.1.0 already
  waits for its socket before it reports the exit, and the race did not reproduce on an idle box (0 in 160 runs), so the red case
  is a fake terminal (`server/test/pty-run-drain.test.ts`): 2 of its 5 cases failed on the old driver, 5 of 5 pass on the new.
  The file's real-child case (a child that prints and exits at once) is a control, not the pin: it stays green with the drain
  removed (review 5564), and only the fake-terminal cases go red.
  `server/test/ccrc-setup.test.ts`'s `runPty` is now a wrapper over it with the same signature, applied as the packet the file's
  claim holder (wave 6) agreed; 67 of 67 pass with the drain test.
- **F1.** The hook's `fmatch` now has the sizing verb, the sizing script and the setup script, so `class` mode answers what the
  classifier answers, and the corpus carries setup and sizing rows, refused and allowed, so the parity test sees them. The sizing
  rows are category `verb` (a dispatched child is refused; a top-level session meets the verb's own in-session refusal); setup
  stays `account` (every session). `xmatch` has the sizing twin for a `$VAR` program.
- **M-a.** Both verbs are read after normalisation: a quoted verb, a quoted program, a quoted `apply`, `$X` and `"$X"` in the
  sizing verb's slot, `$(…)` and a backslash-split word are refused in both copies. A setup verb word held in a variable stays
  open (named below).
- **M-b.** Both verbs' rows are anchored to the command position: the text is cut into pieces (newline, `;`, `&` outside a
  redirection, `|`, `(`, a backtick, `)`, find's `-exec`/`-execdir`/`-ok`/`-okdir`), and a piece matches only when it begins with
  the lead (keywords incl. `elif`/`until`, assignments, redirections), optional wrappers (`exec`, `env`, `time`, `nohup`,
  `command`, `sudo`, `doas`, `nice`, `timeout`, `eval`, `coproc`, a shell with flags only) and then the program. Prose that names
  a verb is allowed where the verb is not at the start of a piece (a plain commit message, a `grep -n` for the phrase, a PR body,
  a heredoc), and the sizing script's row checks the program like the setup script's. M-b is closed in part only: pieces are cut
  on the text, so a quoted `;`, `|`, `(`, backtick or newline still cuts, and these stay refused (review 5564, F4): a heredoc
  body that names the verb in a Markdown code span, a grep alternation (`grep -E 'foo|<prog> setup' f`), a commit message with
  `; <verb>` in it, `echo "(<verb>)"` and `python3 -c 'print("<verb>")'`. Against the merge base nearly all of these were refused
  before too, so they are improvements left partial, with two regressions: (a) a backticked sizing verb inside a quoted heredoc
  is now refused in class and deny mode (the base hook had no sizing row; the base classifier already refused it), and (b)
  `grep` or `rg` naming the script name `ccrc-setup` or `ccrc-sizing` is now refused in class mode too (the base refused it in
  deny and account mode only). Account mode, which runs on every session, is unaffected by (a). The account refusal text now
  tells the user to write such text through a file (`git commit -F <file>`, `gh pr create --body-file <file>`). Cutting pieces
  only at unquoted separators, by reusing the quote-aware pipe scan, is carried to a later wave.
- **Kept anchoring, widened instead (automated security reviews).** Anchoring drops forms the old match-anywhere rows refused.
  The anywhere rows are what M-b removed, so they come back only behind a fed shell: a pipe into a shell outside quotes, a
  here-string, `<(…)`, `< <(…)`, a descriptor-numbered feed or `>(bash)` tests the whole text with the anywhere row.
- **Cost (D-5299).** Every new jq piece is linear and pinned: the normalisation (`lnorm`, equal to `norm`), the single cut per
  `fmatch` call, and the quote-aware pipe scan, each with cost rows naming the four literals in
  `server/test/session-hook-atcmd-linear.test.ts`; the classifier's rows have 256 KB units in `approvalguard.test.ts`. Against
  the merge base, review 5574 re-measured the hook at 5f108a3f96 (medians, two independent measurements): about +12 to +15 ms
  per call on short commands (class 48 to 60 ms, deny 52 to 64, account 49 to 63-64), which is +23% to +31% of the jq program's
  own time (review 5564's figures at 48e33ec0b6 were +8 to +12 ms); a 27 KB heredoc write costs 86 to 279 ms. That is linear,
  not super-linear. One input was super-linear (review 5564, F3): the new match-anywhere
  sizing rows added one more instance of the quadratic class B4 names (an unbounded flag run, reached once a fed pipe is present).
  Fix round 1 bounds their flag run at 32 words, the way `RFLAGS` is bounded, and the recipe (`echo x | bash; `, the sizing script
  name with a quote inside it, then `-=<name> ` repeated) now measures linear, one jq run in class mode, median of three:

  | size | merge base 4a35fe6f48 | tip 48e33ec0b6 | now |
  |---|---|---|---|
  | 16 KB | 68 ms | 286 ms | 208 ms |
  | 32 KB | 84 ms | 653 ms | 349 ms |
  | 64 KB | 115 ms | 1815 ms | 631 ms |
  | 128 KB | 183 ms | 6096 ms | 1179 ms |

  The doubling ratio is 1.7 to 1.9 now (6.3 at 64 KB against 16 KB before). Against the base it is about 6x at 64 to 128 KB
  (class mode, review 5574: 3.1x, 4.6x, 6.3x, 6.6x and 7.3x at 16, 32, 64, 128 and 256 KB), growing linearly, from the added
  linear passes. Cost rows in `session-hook-atcmd-linear.test.ts` pin it (64 KB against 16 KB, bound 4.5): the script recipe
  above pins `SIZERUNANY`'s bound and reads about 3.0 (at most 4), and the verb recipe (review 5574, M1: `echo x | bash; `, the
  program name, then `-<program> ` units, so `SIZEANY`'s flag run is what grows) pins `SIZEANY`'s bound, at 3.53 with the bound
  and 8.81 without it (CPU time; details in the round 2 section below). The classifier's two `{0,32}` bounds need no row, because
  its 16 KB input cap answers first. The setup rows' `SETUPANY`/`SETUP_ANY` keep main's unbounded flag run, the class B4 names,
  and stay quadratic there. The figures above are class mode. In `deny` and `account` mode the same recipe stays super-linear
  through older rows, in the merge base too (the base's own cost from 16 to 64 KB grows about 10x in both modes, 362 to 3893 ms
  in `deny` and 279 to 2845 in `account`). Measured by guards-fix-2 (M5) at this branch against `4a35fe6f48`: the script recipe
  as one jq run of the hook's program, CPU time, the faster of two, two independent runs; this branch's cost over the base's at
  16, 32 and 64 KB (ms, first run):

  | mode | 16 KB | 32 KB | 64 KB |
  |---|---|---|---|
  | `class` | 177 / 54 = 3.28 (second run 3.22) | 349 / 78 = 4.47 (4.04) | 585 / 102 = 5.74 (5.41) |
  | `deny` | 608 / 362 = 1.68 (1.87) | 1566 / 1113 = 1.41 (1.34) | 4906 / 3893 = 1.26 (1.28) |
  | `account` | 539 / 279 = 1.93 (1.96) | 1278 / 820 = 1.56 (1.57) | 3824 / 2845 = 1.34 (1.32) |

  The earlier figures (review 5574: class 3.1 / 4.6 / 6.3, `deny` 1.73 / 1.39-1.53 / 1.21-1.35, `account` 1.98 / 1.39-1.68 at the
  three sizes) are close to these (within about 10%) but not inside the spread: the figures above are this branch's measurement,
  and the class figure at 64 KB is about 5.5x, not 6x.
- **Two timeouts.** The kit-find case and the copy-move-extraction case of `session-hook-account-deny.test.ts` have
  their own 60 s budget: they measured 18.6-19.3 s alone at `4a35fe6f48` (the merge base, before guards-fix-1 merged) and up to 21 s here, against the 20 s default. The kit-find case
  makes 86 hook calls per caller (guards-fix-2 counted it; the copy-move-extraction case was not re-counted), 19.8-20.5 s a caller
  at guards-fix-2's tip (the test box, wall time, once through the slice). What the whole hook costs over `4a35fe6f48` on that
  case's 86 commands is a dated measurement, one caller (a top-level session, main thread), median of 7 interleaved runs: on
  2026-12-09 guards-fix-2 read +17.6 ms of CPU a call (135.6 against 118.0 ms); review 5633 re-measured 8 to 12 ms; on
  2026-12-10 follow-up `bundles-3` read +10.0 ms at `0b22d3e051` (138.8 against 128.8 ms, every round 8.1 to 12.7 ms apart), about
  0.9 s a caller. So about 10 ms, as the test's comment once said, and not the 17.6 this note carried until `bundles-3`.
- **Review.** A per-task review, a fix round and a re-review, then a whole-branch review on Opus whose findings took four narrow
  fix rounds, each re-reviewed, and five automated security reviews folded into them. The last re-review found two crafted forms
  (below) and was ruled done: these rows are an accident guard, and the next shape would be one more.
- **Hook refusals met.** None on this run's own commands after the anchoring landed; one thread note naming the type-check tools
  was refused by the slice hook and reworded.
- **D-9476, the hook's growth.** Everything the hook gained lives in its static forbidden set, which the parity test compares
  with the classifier, so it cannot move to a library: `ccd/session-hook.sh` measured +71 net code lines at the first fast run,
  over the growth check's +40, and +72 after review 5564's fix round 1. A waiver for that file alone
  (`server/test/growth-waivers/D-9476-ccd-session-hook-sh.json`, max 72) lifts it; the number is defined in `docs/superpowers/plans/2026-12-08-effortless-install-guards-fix-1.md`, where the growth
  check reads it. The first fast run also found the two script names, `ccrc-setup` and `ccrc-sizing`, read as codes by the
  kebab-token scan in `server/test/mail-routes.test.ts`; they are file names, now in its allowlist.

## The final review's fix round, and the residual list

The final whole-branch review found the hook's new rows quadratic (C1: `norm` is a chain of `gsub`s, and each row ran it once a
text named a literal, 0.06 s to 4.5 s at 16 KB in `class` mode). The rows now read through `lnorm`, four linear passes equal to
`norm` for every input, computed once per `fmatch` call behind one quote-tolerant scan; the equality and the cost at 64 KB with
all four literals named are pinned in `server/test/session-hook-atcmd-linear.test.ts`, and the classifier's rows have 256 KB
units that name the literals in `approvalguard.test.ts`. Also closed: a shell fed on stdin (a pipe into a shell with flags
only, or a here-string) now tests the whole text with the row's match-anywhere regex (I1a); `doas` is a wrapper and the setup
script's row reads the wrappers the sizing script's does (I2); a redirection word may stand among the program's words (M3); the
classifier's account-script row cuts as the hook does (M4).

A shell is read as fed in two shapes (final fix 2 narrowed both, re-review B2 and B3). A segment after a `|` or `|&` is a shell
with flags or redirection words only (`| bash 2>/dev/null`, `| bash > /dev/null`, a separate-word target too), and the segment
before the pipe has text on its last line: a Markdown fence tagged bash, a table row whose first cell is `bash`, a backtick, a
newline or a `(` before the shell word feed nothing. Or a piece, cut without `(` and `)`, holds a shell word, `source` or `.`,
its flags and then, as the next word, a `<<<`, a `<(` or a `< <(`, glued to the word or not (`bash<<<'…'`, `source<(…)`);
`bash < 5.1`, `bash < file` and `source <https://…>` are no feed. The match-anywhere rows' word edge also takes a `<`, and the
program flag run takes a redirection word with a separate target too (`<prog> > /dev/null setup`). The hook's `lnorm` emits
(a `split` at the backslashes, per-segment removal, an `explode`/`map`/`implode` for the quotes) where its first version
appended, which was quadratic on plain text (re-review B1); `session-hook-atcmd-linear.test.ts` pins 64 KB of quotes, of kept
text and of kept escapes behind the four literals.

### Final fix 3 (re-review 2: N1, N2, and the security review of the previous head)

- **N1, closed.** The hook cut the normed text with jq's regex `split` for each of the four rows, and a third time in `fedpipe`; that
  split is quadratic in the number of pieces and was paid by every text naming `setup` or `sizing` (a Markdown table in a PR body:
  about 12 s of CPU at 16 KB, a few times main's own). `fmatch` now cuts once (`cutinfo`): string `split`/`join` only, with the find
  action words in an explicit pass that runs only when the text holds `-exec` or `-ok`, equal to the old splits on a 40,000-string
  fuzz. The rows test only the pieces that hold their own verb word, and the fed test is computed once. The classifier's V8 splits
  are linear and stay. `session-hook-atcmd-linear.test.ts` now pins 32 KB of table rows and of semicolons behind the four literals
  in `class`, `deny` and `account` mode against the same mode's cost naming none (bound 1.3x, or plus 1.5 s); the previous head
  measured 3x and 2.4x over that bound in `class` mode, and now costs what naming none costs.
- **Security, closed in both copies:** a descriptor number before a feed operator (`bash 0<<< '…'`, `bash 0< <(…)`); an
  input-duplication word in the shell's flag run (`bash <&- <<< '…'`, `bash 0<&3 <<< '…'`); a shell right after `>(`, an output
  process substitution (`printf '…' > >(bash)`, `… | tee >(sh)`). Must-allow controls: `diff <(sort a) <(sort b)`, and a commit
  message holding `>(` with no shell word after it.
- **N2, closed.** `SHFED`'s lead skips up to eight `#…` comment lines (bounded, one scan per segment), so `| # c\nbash` and
  `|\n  # c\n  bash` feed the shell, as in bash. A ninth comment line stays open.
- **Still open, named in both copies' comments:** `exec < <(…); bash` (the redirection belongs to the shell, reading it needs state
  across pieces); a wrapper before the shell inside `>(` (`>(sudo bash)`); more than eight comment lines after a pipe; and every
  item above (B3, B4, I1b, M1, M2, M5, the flag-operand wrappers).

### Final fix 4 (re-review 3: NB1, and the kit-find timeout)

- **NB1, closed, by a quote-aware pipe test** (the first attempt, a line-start table-row rule, was bypassable with a real newline
  inside quotes: `echo '…\n| x' | bash`). A `|` is a pipe for the fed-shell test only outside single quotes, double quotes and
  `$'…'` (backslash escapes inside the last two), read on the raw command by one linear left-to-right scan in both copies
  (`realpipes`, `realPipes`); the segments between real pipes are judged as before. A PR body with a table, a heading and a fence
  tagged `bash`, inside a quoted `--body`, holds no pipe, so it no longer refuses on any mention of the verb. A backslash-newline is
  joined first, so `echo '…' \<newline>| bash` is still fed. An unbalanced quote fails closed (every `|` counts). Outside quotes a `#` that starts a word is a
  comment to the next newline (its quotes change nothing); inside single quotes and `$'…'` a `#`, `$(` and a backtick are literal;
  once a `$(` or a backtick appears inside double quotes, nested quoting is not scoped and every later `|` counts; a `|` inside a
  skipped comment counts too; `$'…'` opens only after an unescaped bare `$` (not `$$'`); and after a `<<` that is not `<<<` outside
  quotes, quotes are no longer tracked and every later `|` counts. **This scan is an accident guard read in the fail-closed
  direction, not a bash parser.** Pinned by five
  must-allow rows (the re-review's four and the older shape), three more (among them a comment with an apostrophe before a quoted
  body, and a body with literal `$(`, backticks and `#`), for 8 escalate rows in all, and 16 forbidden rows (continuations, quoted newlines, an escaped quote, a
  substitution, a nested double quote in a substitution, `$'…'`, an open quote, a comment apostrophe), and cost rows at 16 KB of
  quote-dense and pipe-dense text in `class`, `deny` and `account` mode (64 KB measured the reference's own quadratic: 46 s and
  117 s of CPU with no literal named). Measured at 16 KB, named against none, CPU ms: class 3861/3639, 3914/3524, 2584/2341,
  1568/1545; deny 9187/8987, 8169/7459, 6878/6389, 4855/5106; account 8899/8457, 8450/8037, 6168/5792, 4522/4266.
- **Named and left open (quote-aware scan):** a heredoc body is not tracked, so a `|` in it counts as a pipe (over-refusal);
  nested quoting inside a substitution is read fail-closed, not parsed.
- **Named and left open (observations):** `echo '…' | bash # done` (a trailing comment after the fed shell) answers escalate, and a
  `|` inside the comment that follows a pipe (`echo '…' | # a | b`, then the shell on the next line) does too; bash runs both.
- The kit-find case of `session-hook-account-deny.test.ts` has its own 60 s timeout (86 hook calls per caller, 18.6-19.3 s
  alone at `4a35fe6f48` and 19.6-20.3 s here, 19.8-20.5 s at guards-fix-2's tip, against the 20 s default; the whole hook's
  added CPU a call over `4a35fe6f48`, median of 7, one caller, read +17.6 ms on 2026-12-09 and +10.0 ms on 2026-12-10, 138.8
  against 128.8 ms at `0b22d3e051`, review 5633 having read 8 to 12: see the bullet "Two timeouts" above).

What stays open, named in the comments of both copies (an accident guard: the cost of each is a form that stays approvable,
never a wrongly forbidden one, except M1 and M5, which refuse more than bash would run):

- **I1b.** A quoted assignment value that holds whitespace before the program (`NAME='a b'` then the verb): `norm` unwraps the
  value, so the lead reads its second word as the program. Collapsing the value first is a `replace` over match-dense text,
  quadratic as C1 was.
- **Wrappers and remote runs the anchored reading does not see (review 5564, F2).** Measured at 48e33ec0b6 against the merge
  base, in all three hook modes and the classifier: `ssh`, `ssh -t`, `runuser`, `chroot`, `nsenter`, `setpriv`, `unbuffer`,
  `taskset`, `busybox sh -c "…"`, `parallel ::: "…"`, `builtin`, `systemd-run --user` and `tmux send-keys "…" Enter` run a verb
  and are allowed by both copies. The merge base's match-anywhere setup row refused every one of them on every session (account
  mode). **Over `ssh -t` and `runuser` the hook was the only guard and is no longer one:** the scripts' own in-session refusal
  reads the session's environment (`CLAUDECODE`, and `TMUX_PANE` for a `cc-*` pane), which a remote side or a reset environment
  does not carry. Most of the others inherit the environment and still meet the script's own refusal. Landing is ruled
  acceptable on this list, because each gap is a form left unrefused and never a wrongly refused command, both verbs refuse
  themselves inside a session, and for sizing the hook gains a row it never had. A fail-closed match-anywhere fallback is NOT
  added: it would bring back the M-b refusals in account mode, which runs on every session, to catch forms the fed-shell arms
  already cover.
- **Wrapper flags that take an operand, and wrappers that take the command as a string** (`sudo -u x`, `timeout -s KILL 30`,
  `exec -a x`, `env -u X`: an optional operand gives each word two parses inside nested bounded groups; `flock`, `strace`,
  `script -c` and `su -c`).
- **Other classes (review 5564, F2):** nine or more assignments before the program; more than 32 flags or more than four
  wrappers; a fed shell given an operand (`… | bash /dev/stdin`, `bash /dev/stdin <<< '…'`); an ANSI-C escape inside the verb word
  (`$'\x73etup'`); `trap` and `alias`; an assembled string, a script file, another interpreter, and a setup verb word held in a
  variable.
- **This list names the classes the reviews have found so far and is not complete (an accident guard).** guards-fix-2 (F1)
  measured these as open, each allowed in every copy: a redirection word between a wrapper and the program
  (`sudo >/dev/null <prog> setup`) or before an assignment (`>/dev/null X=1 <prog> setup`); a here-string, `>|` or `{fd}>` before
  the program; a redirection glued to the program name (`<prog>>/dev/null setup`); a sourced sizing script that takes its verb
  from positional parameters (`set -- apply; source <script>`); a wrapper duration that is not read as a number (`timeout inf …`,
  `timeout 1e3 …`, `timeout $T …`; `5`, `1.5`, `5s`, `1m` and `1d` are read and refused); a glob in the program name (`ccr? setup`,
  `/usr/bin/ccr[c] setup`); and, since guards-fix-2's whole-branch review, bash 5.3's `source -p PATH -- <the sizing script>
  apply` (a `-p` option with an operand before `--`), which the rows do not read.
- **The wrapper trade (guards-fix-1), beside `ssh -t` and `runuser`:** a wrapper followed by a redirection word
  (`sudo >/dev/null <prog> setup`, `nice >/dev/null …`, `timeout 5 >/dev/null …`) was refused on every session by the
  match-anywhere setup row of the merge base, `4a35fe6f48`, and is now allowed (for the sizing verb only the classifier's
  match-anywhere row refused it there). For the setup verb the other listed classes split: a redirection before an assignment,
  a here-string, `>|`, `{fd}>`, `timeout inf|1e3|$T` and five nested `{` groups were refused on every session by that row and are
  open now (five nested `(` groups are refused at both commits, because a `(` cuts the piece the rows read), while the glued
  redirection and the program-name globs were open there too. For the sizing verb the merge base's hook had no row at all, and
  its classifier's match-anywhere row refused the same forms it refused for setup and also bash 5.3's
  `source -p PATH -- <the sizing script> apply` and its dot twin, which are open now; the sourced sizing script taking its verb
  from positional parameters was open there too (so the sizing trade is classifier-only). Measured by follow-up `bundles-3` on
  2026-12-10 at `0b22d3e051` against `4a35fe6f48`, in the hook's three modes and with the classifier.
- **The lead's own bounds (review 5574, F1):** the lead takes at most two keywords
  and four groups, `time` without a flag and `coproc` only before a simple command. Three keywords (`if a; then if ! <prog>
  <verb>`), `time -p` before a group or `!`, `coproc [NAME]` before a group and five nested `{` groups stay open (five nested
  `(` groups are refused).
- **Closed in fix round 1, no longer residuals:** `source` and `.` of the sizing script (`source ~/ccrc/ccd/ccrc-sizing apply`;
  since review 5574 they are a prefix of the sizing script's rows only, `SIZERUN` and `SIZING_SCRIPT_RUN`, not wrappers in
  `RWRAP`/`RUN_WRAP`; since guards-fix-2 also with `--` after `source` or `.`, `source -- ~/ccrc/ccd/ccrc-sizing apply`), a brace or parenthesis group after a keyword (`then { …; }`, `do { …; }`, `else { …; }`), `time { … }`,
  and `function NAME { …; }` (the lead takes `time` and `function NAME`, and a group after a keyword). Each has corpus rows
  that go red when its token is removed. One side effect remains, in the refusing direction: the new lead words widen the
  quoted-`;` over-refusal of M1 a little (a commit message whose quoted text holds `; time { <the verb> }`; round 2 re-measured
  it and it still holds, see below). Round 1's two other side effects, sourcing the setup script refused and the `)` or code
  span then `. <prog> <verb>` prose shape refused, are gone with `source` and `.` out of the shared list.
- **M1.** A quoted mention whose own piece begins with the verb is read as a command, including a Markdown code span in a PR
  body (the backtick cuts). M-b is closed for the four shapes named above and partial for this one; it refuses prose, the safe
  direction.
- **M2.** A backtick expansion in the sizing verb's slot (the backtick cuts the piece at `sizing `).
- **M5.** Deny and account modes run `fmatch` over the text and over `norm` of it, so a doubled backslash before the program
  is normalised twice and refused where bash would run `\<prog>`; the safe direction.
- **B3 (re-review), still open.** A shell given positional words (`echo '<prog> setup' | bash -s -- x`), and `printf '<verb>\n' |
  bash` (`norm` reads `\n` inside single quotes as `n`, so the text ends `…setupn` and the verb's tail fails).
- **B2 (re-review), the safe direction.** A Markdown table inside a quoted argument holds no pipe since final fix 4, so it is
  allowed; a table in a heredoc body is still read as pipes (heredoc bodies are not tracked), so `--body "$(cat <<'EOF' …)"` with
  a table or a heading and a fence tagged `bash` is refused when it names the setup verb: write the body to a file and pass
  `--body-file`. A real fed shell anywhere in a text makes the whole text anywhere-tested, so
  `echo hi | bash; git commit -m 'adds <prog> setup'` is refused.
- **Final re-review 4, crafted, left open under the stop ruling.** A `#` right after `$(…)`, `$((…))`, `<(…)` or `>(…)` is read as
  a comment start, though bash reads it as part of the word, and a comment line ending in a backslash is joined to the next line,
  though bash ends a comment at the newline; each lets a following quote desync the scan, so a crafted command built on either
  runs a fed shell unrefused (for example `echo $(true)#'<newline>' ; echo '<verb text>' | bash <newline>#'`, answered nothing in
  all three modes). Named in both copies' comments since review 5564 (F6). A `)` that closes a subshell starts a comment
  (`(true)# it's`) while one that closes `$(…)` does not, so dropping `)` from the word-boundary set only flips the crafted
  case. Review 5574 (M2) measured the fix: a fail-closed clause, setting the fed flag on a comment-starting `#` right after a
  `)` (in `realpipes` and `realPipes`), would close the four glued forms (`$(..)#`, `$((..))#`, `<(..)#`, `>(..)#`) and would not
  close the comment line that ends in a backslash; it is left for a follow-up. The scan is therefore not fail-closed for this
  input. Reachability is
  low: a session must glue a `#` to a substitution, balance a stray quote across lines and pipe the verb's text into a shell.
- **B4 (re-review), out of scope.** The match-anywhere rows, like the update and account rows before them, have an unbounded flag
  run (`WBA <prog> \s+ (?:-\S+\s+)* verb`): `=` and `/` are word edges and flag characters, so `<prog> -=<prog> -=<prog> …` is
  quadratic (measured on `main` too: the hook at the merge base took 2.3 s and 9.2 s in `class` mode at 16 and 32 KB). It wants its
  own follow-up that bounds every such run, not this branch. Fix round 1 bounded the sizing rows' run only (F3, above);
  `SETUPANY`/`SETUP_ANY` keep main's unbounded run.
- The two split-word corpus rows (`se'tu'p`, `a\pply`) were green on arrival; they do guard the quote-tolerant scan: narrowing it
  to a plain literal test turns `class` mode silent on the quoted form and reds the parity row.
- **M6.** The corpus rows for a flag between `sizing` and `apply`, or before `sizing`, say what they pin: the script rejects that
  flag order, so the form runs nothing, and it is refused all the same, a harmless over-refusal kept for a simple row.

## Review 5564, fix round 1

Part A (code, tests) and part B (this documentation). The corpus now holds 1,096 rows, 133 of them `guards-fix-1` rows (34
escalate, 99 forbidden); the round added 20 (1 escalate, 19 forbidden).

- **F1.** Six corpus rows, a newline, a backtick and a pipe before each verb (setup, sizing apply). Each cut, removed from both
  copies, now reds its two rows.
- **F2.** Code carries, one token each in both copies: `source` and `.` as wrappers (moved to the sizing script's rows only in
  round 2), `time` and `function NAME` as lead words, and a group after a keyword. Rows for each. The residual list names the classes found so far (above), not a complete set, the unfixed classes named in both
  copies' comments.
- **F3.** The sizing match-anywhere rows' flag run is bounded at 32 (`FLAGSB` in the hook, `{0,32}` in the classifier), with
  two cost rows in `session-hook-atcmd-linear.test.ts`: the script recipe pins `SIZERUNANY`'s bound (about 3.0 with it, 6.2 to
  7.2 without it), and the verb recipe added in fix round 2 pins `SIZEANY`'s (3.53 with it, 8.81 without it, CPU time). The note's "no super-linear input" sentence is corrected (above).
- **F4.** The account refusal text names the file workaround; the M-b wording is corrected (above); quote-aware cutting of pieces
  is carried to a later wave.
- **F5.** The deny and account case now filters on `startsWith('guards-fix-1')`, so the final-fix rows are held in all three
  modes, with no loosening. Rows added for `-execdir`, `-ok`, `-okdir`, `coproc`, the sizing script's `$` arm, the pipe scan's
  text-before-the-pipe rule and its `$'…'` state; a hook test for the account script row (`AOPRUN`) with five refused forms for
  all six callers (`CALLERS`: a top-level session, a coordinator and a child, each on the main thread and as a subagent) and two read controls. Mutants measured, class mode over the whole corpus, hook by a jq probe and classifier by
  a tsx probe, each restored: each cut removed reds its own two rows; `source`, `.`, the keyword-group arm, `time` and
  `function NAME` each red their rows (the keyword-group arm five); each find-action word, `coproc`, the `$` arm, the
  pipe scan's previous-text rule and its `$'…'` state each red their own row; removing `AOPRUN`'s lead leaves all five hook-test
  forms unrefused.
- **F6.** The crafted item (a `#` glued to a substitution, a comment line ending in a backslash) is named in both copies; round 1
  recorded its fix as a substitution-depth counter, which review 5574 (M2) corrected (see round 2 below). The "never hides a pipe"
  and "hides no pipe" claims are reworded in both copies. The per-call cost and the counts are corrected (above).
- **The pty drain test.** The real-child case is a control, not the pin (above).
- **Growth.** `ccd/session-hook.sh` is +72 net code lines; the waiver's max and reason read 72.
- **Not done.** F6's code fix and every residual class above.

## Review 5574, fix round 2 (the last round)

Review 5574 (at 5f108a3f96) found one documentation block (F1), one narrow regression (F2) and five minors. This round fixes
exactly those. The corpus now holds 1,098 rows, 135 of them `guards-fix-1` rows (36 escalate, 99 forbidden); the round added 2
escalate rows.

- **F1, documentation only.** The lead's own bounds are named in the residual list above and in both copies' comment blocks
  (the hook's, and `server/src/coord/approvalguard.ts`'s): at most two keywords and four groups, `time` without a flag, `coproc`
  only before a simple command; three keywords, `time -p` before a group or `!`, `coproc [NAME]` before a group and five nested
  groups stay open. Measured again at this round's tip (three keywords, `time -p {`, `coproc {` and five nested groups): each is
  allowed in class, deny and account mode and by the classifier.
  No code change: the reviewer's cheap code alternative is not taken.
- **F2, code.** `source` and `.` are out of the shared wrapper list (`RWRAP` in the hook, `RUN_WRAP` in the classifier) and a
  prefix of the sizing script's rows only (`SIZERUN`, `SIZING_SCRIPT_RUN`), where the script's unguarded dispatch needs them.
  Measured: sourcing the setup script is allowed again (a row, review-5574 source); a commit message, `gh pr create --body` or
  `echo` whose quoted text holds `(both copies). <prog> <setup verb> now refuses` is allowed in all three modes and by the
  classifier (a row, review-5574 prose); `source` and `.` of the sizing script with `apply`, also after `sudo`, are still
  refused in class and deny mode and allowed in account mode (measured at this tip: the sizing rows are category `verb`, which
  account mode never answers, as the deny-and-account describe in `session-hook-approval-deny.test.ts` pins; the classifier
  answers forbidden). The `; time { <verb> }` quoted-text over-refusal still holds (it needs the lead's `time`, not
  `source`), so it stays the one side effect named above. Mutants, on scratch copies, each over the whole corpus: removing
  `source` from the hook's `SIZERUN` prefix reds the `source` sizing row, removing `.` reds the dot row, removing the prefix reds
  both; the classifier's three twins the same; putting `source` and `.` back into the shared list (either copy) reds both new
  rows (measured on a scratch copy of the hook with `source|\.` added to `RWRAP`: both rows are refused in class, deny and
  account mode, the setup-script source row by an `account` row; the sizing `source` and `.` rows are unchanged; the classifier
  answers forbidden).
- **M1.** A second cost recipe in `session-hook-atcmd-linear.test.ts` pins `SIZEANY`'s bound; the round-1 recipe pins
  `SIZERUNANY`'s. The verb recipe is `echo x | bash; ccrc ` then `-<ccrc ` repeated, then `sizing`: the unit starts after a `<`
  because the match-anywhere rows' word edge takes it and the older rows' edge does not (a plain `-=ccrc ` unit is quadratic in
  those older rows, with or without the bound, 10 to 15x from 4 to 16 KB, so it cannot pin `SIZEANY`), and the text names no
  `setup`, so the unbounded setup row never runs. Measured at 64 KB against 16 KB (CPU time, as the row reads it, class mode, the faster of two
  samples, a loaded box; guards-fix-2 M4 re-measured these, the figures first written here, 3.35 and 8.92, were wall time): 3.53
  with the bound (212 and 749 ms), 8.81 with `SIZEANY`'s bound dropped on a scratch copy (364 and 3208 ms). The row's bound is
  4.5. The script recipe reads 3.28 with the bound (173 and 567 ms; about 3.0, at most 4 in the row) and 6.82 without it (256
  and 1746 ms). The classifier's `{0,32}` bounds need no row, because its 16 KB input cap answers first.
- **M2, reword.** The glued-`#` residual stays named, now with what review 5574 measured (above, in the residual list).
- **M3.** `session-hook-account-deny.test.ts` pins the account refusal's file hint (`git commit -F <file>` and `gh pr create
  --body-file <file>`) for all six callers (`CALLERS`), as the quiz, prune and merge tests pin theirs.
- **M4 and M5, reword.** The per-call cost and the ratios by size are corrected in the Cost bullet; the cost row's comment reads
  about 3.0, at most 4, against a bound of 4.5; the classifier's `RUN_LEAD0` comment names `time` and `function NAME` beside the
  keywords.
- **Not in this round.** B4 and Oniguruma's retry limit carry unchanged.
