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
  `command`, `sudo`, `doas`, `nice`, `timeout`, `eval`, `coproc`, a shell with flags only) and then the program. A commit message,
  a `grep -n`, a PR body and a heredoc naming either verb are allowed, and the sizing script's row checks the program like the
  setup script's.
- **Kept anchoring, widened instead (automated security reviews).** Anchoring drops forms the old match-anywhere rows refused.
  The anywhere rows are what M-b removed, so they come back only behind a fed shell: a pipe into a shell outside quotes, a
  here-string, `<(…)`, `< <(…)`, a descriptor-numbered feed or `>(bash)` tests the whole text with the anywhere row.
- **Cost (D-5299).** Every new jq piece is linear and pinned: the normalisation (`lnorm`, equal to `norm`), the single cut per
  `fmatch` call, and the quote-aware pipe scan, each with cost rows naming the four literals in
  `server/test/session-hook-atcmd-linear.test.ts`; the classifier's rows have 256 KB units in `approvalguard.test.ts`. Against
  the merge base the hook costs about 10 ms more per call (5%), and no input measured adds super-linear cost.
- **Two timeouts.** The kit-find case and the copy-move-extraction case of `session-hook-account-deny.test.ts` run about a hundred
  hook calls per caller; they measured 18.6-19.3 s alone on `main` and up to 21 s here, against the 20 s default, so each has its
  own 60 s budget.
- **Review.** A per-task review, a fix round and a re-review, then a whole-branch review on Opus whose findings took four narrow
  fix rounds, each re-reviewed, and five automated security reviews folded into them. The last re-review found two crafted forms
  (below) and was ruled done: these rows are an accident guard, and the next shape would be one more.
- **Hook refusals met.** None on this run's own commands after the anchoring landed; one thread note naming the type-check tools
  was refused by the slice hook and reworded.
- **D-9476, the hook's growth.** Everything the hook gained lives in its static forbidden set, which the parity test compares
  with the classifier, so it cannot move to a library: `ccd/session-hook.sh` measured +71 net code lines at the first fast run,
  over the growth check's +40. A waiver for that file alone (`server/test/growth-waivers/D-9476-ccd-session-hook-sh.json`, max 71)
  lifts it; the number is defined in `docs/superpowers/plans/2026-12-08-effortless-install-guards-fix-1.md`, where the growth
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
  must-allow rows (the re-review's four and the older shape), two more (a comment with an apostrophe before a quoted body, and a
  body with literal `$(`, backticks and `#`), fourteen forbidden rows (continuations, quoted newlines, an escaped quote, a
  substitution, a nested double quote in a substitution, `$'…'`, an open quote, a comment apostrophe), and cost rows at 16 KB of
  quote-dense and pipe-dense text in `class`, `deny` and `account` mode (64 KB measured the reference's own quadratic: 46 s and
  117 s of CPU with no literal named). Measured at 16 KB, named against none, CPU ms: class 3861/3639, 3914/3524, 2584/2341,
  1568/1545; deny 9187/8987, 8169/7459, 6878/6389, 4855/5106; account 8899/8457, 8450/8037, 6168/5792, 4522/4266.
- **Named and left open (quote-aware scan):** a heredoc body is not tracked, so a `|` in it counts as a pipe (over-refusal);
  nested quoting inside a substitution is read fail-closed, not parsed.
- **Named and left open (observations):** `echo '…' | bash # done` (a trailing comment after the fed shell) answers escalate, and a
  `|` inside the comment that follows a pipe (`echo '…' | # a | b`, then the shell on the next line) does too; bash runs both.
- The kit-find case of `session-hook-account-deny.test.ts` has its own 60 s timeout (about 100 hook calls per caller, 18.6-19.3 s
  alone on main and 19.6-20.3 s here, against the 20 s default).

What stays open, named in the comments of both copies (an accident guard: the cost of each is a form that stays approvable,
never a wrongly forbidden one, except M1 and M5, which refuse more than bash would run):

- **I1b.** A quoted assignment value that holds whitespace before the program (`NAME='a b'` then the verb): `norm` unwraps the
  value, so the lead reads its second word as the program. Collapsing the value first is a `replace` over match-dense text,
  quadratic as C1 was.
- A wrapper flag that takes an operand (`sudo -u x`, `timeout -s KILL 30`, `exec -a x`, `env -u X`): an optional operand gives each
  word two parses inside nested bounded groups. The wrappers `flock`, `strace`, `script` and `su -c` are not read either.
- An assembled string, a script file, another interpreter, and a setup verb word held in a variable.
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
  runs a fed shell unrefused. Both are one-line fail-closed fixes for a follow-up.
- **B4 (re-review), out of scope.** The match-anywhere rows, like the update and account rows before them, have an unbounded flag
  run (`WBA <prog> \s+ (?:-\S+\s+)* verb`): `=` and `/` are word edges and flag characters, so `<prog> -=<prog> -=<prog> …` is
  quadratic (measured on `main` too: the hook at the merge base took 2.3 s and 9.2 s in `class` mode at 16 and 32 KB). It wants its
  own follow-up that bounds every such run, not this branch.
- The two split-word corpus rows (`se'tu'p`, `a\pply`) were green on arrival; they do guard the quote-tolerant scan: narrowing it
  to a plain literal test turns `class` mode silent on the quoted form and reds the parity row.
- **M6.** The corpus rows for a flag between `sizing` and `apply`, or before `sizing`, say what they pin: the script rejects that
  flag order, so the form runs nothing, and it is refused all the same, a harmless over-refusal kept for a simple row.
