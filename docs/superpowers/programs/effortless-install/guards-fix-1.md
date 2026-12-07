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

To be filled in as each item lands.

## The final review's fix round, and the residual list

The final whole-branch review found the hook's new rows quadratic (C1: `norm` is a chain of `gsub`s, and each row ran it once a
text named a literal, 0.06 s to 4.5 s at 16 KB in `class` mode). The rows now read through `lnorm`, four linear passes equal to
`norm` for every input, computed once per `fmatch` call behind one quote-tolerant scan; the equality and the cost at 64 KB with
all four literals named are pinned in `server/test/session-hook-atcmd-linear.test.ts`, and the classifier's rows have 256 KB
units that name the literals in `approvalguard.test.ts`. Also closed: a shell fed on stdin (a pipe into a shell with flags
only, or a here-string) now tests the whole text with the row's match-anywhere regex (I1a); `doas` is a wrapper and the setup
script's row reads the wrappers the sizing script's does (I2); a redirection word may stand among the program's words (M3); the
classifier's account-script row cuts as the hook does (M4).

A shell is also read as fed when it is the whole piece with flags or redirection words (`| bash 2>/dev/null`), or when a piece,
cut without `(` and `)`, holds a shell word, `source` or `.` followed by a `<` (a here-string, `< file`, `<(…)`, `< <(…)`).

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
- The two split-word corpus rows (`se'tu'p`, `a\pply`) were green on arrival; they do guard the quote-tolerant scan: narrowing it
  to a plain literal test turns `class` mode silent on the quoted form and reds the parity row.
- **M6.** The corpus rows for a flag between `sizing` and `apply`, or before `sizing`, say what they pin: the script rejects that
  flag order, so the form runs nothing, and it is refused all the same, a harmless over-refusal kept for a simple row.
