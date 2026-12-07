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
