# Rebrand: the repository rename made safe (overlord wave 308, run 4772)

The ticket rebrand-rename-ready. The operator ruled on 2026-12-03 (item 895) to bring the GitHub rename forward,
ahead of phase 4. This wave builds the piece that lets every box keep updating across the rename. The rename is
still the operator's own act, on their word. This wave ran no `gh repo rename` and wrote no settings.

This piece adds no dependence on the coding harness. It changes the product's own updater, its provenance verifier
and its release catalogue, and nothing in it reads or drives Claude Code.

No deviation number was allocated to this wave. The departures below are recorded by slug, for the coordinator to
fold into the ledger.

## What was built

| Piece | Change |
|---|---|
| The provenance verifier (`deploy/verify-provenance.mjs`) | `--also-owner` and `--also-repo`, given together, add a second repository name. The verifier then accepts the same two workflow identities for each name: four exact URIs, `release-main.yml` at `refs/heads/main` and `release.yml` at the tag. Its verified line names the identity that matched. The gh arm asks each identity under its own `--repo`. Half a pair, or a malformed name, is a usage error (exit 2). |
| The sigstore arm's matching | Each identity is now escaped and anchored before the library sees it (see `rename-ready-sigstore-pattern`). |
| `ccd/ccrc` | One new line beside the release source, `CCRC_RELEASE_ALSO_REPO="overlord"`. `_upd_fetch` passes `--also-owner "$CCRC_RELEASE_OWNER" --also-repo "$CCRC_RELEASE_ALSO_REPO"`. The release URL keeps the current name, and GitHub redirects it after the rename. The holder of `ccd/ccrc` (run 4734) said yes to these two hunks. |
| `install.sh` | The same line, held equal to `ccd/ccrc`'s by the source pin. This bootstrap runs no verifier, so nothing there reads it. It is spelled there so the flip is the same edit in both files. |
| `server/src/config.ts` | `parseReleaseSource` reads the optional `CCRC_RELEASE_ALSO_REPO` line from the installed tree, so the server reads the same source the box uses, once. An absent line means no other name. One valid line gives `alsoRepo`, which is left out when it equals the source. A second line, or a malformed one, makes the tree malformed, as for the pair. The environment override names one repository and carries no other name. The holder of `config.ts` (run 4711) said yes to this block. |
| The release catalogue (`server/src/update/catalogue.ts`) | Every request goes through one helper, `askGitHub`. A redirect switches the name asked to the other name, for the rest of the poll and every later poll. When the redirect answered the poll's first request, that one request is sent again under the other name. Redirects are still never followed (F9). No third name is ever asked. Any other status is not retried. A poll that retried skips its rare moved-away tag check, which waits for the next poll, so the poll stays inside `CATALOGUE_MAX_REQUESTS_PER_POLL` (3). The coordinator's ruling B (call 3066). |
| The design | `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: the repository row in section 4.1, the rollout figure and table in section 6, a new section 6.1, and the Agreed and Waiting boxes. |

## The flip (ticket rebrand-rename-flip, not built here)

After the operator renames the repository, the flip swaps the two lines in both `ccd/ccrc` and `install.sh`.
`CCRC_RELEASE_REPO` becomes `overlord`, and `CCRC_RELEASE_ALSO_REPO` becomes `ccrc-pwa`. The old name stays accepted,
so a box that rolls back to, or freshly fetches, a release cut before the rename still verifies it. The same edit
also points the catalogue at the new name first. The flip should also carry these:

- The README's operator instructions name the old repository. `gh release list -R` and `gh release download --repo`
  keep working through the redirect. `gh attestation verify … --repo Synapsium-Labs/ccrc-pwa` does not verify a
  release cut after the rename, so the README should give the new name there at the flip.
- The checkouts' `origin` remotes (see the census row on ccd's GraphQL reads).

## Census: every other place that names the repository as a GitHub repository

This covers the tracked tree at main 2eb0bca69b. It excludes the project directory name, the Docs reader's
project name and the product word. "Context" means the name is resolved at run time and follows the rename.

| Site | What it does with the name | After a rename | Fixed here? |
|---|---|---|---|
| `.github/workflows/*.yml` (`ci.yml`, `macos.yml`, `release-stable.yml`, `codeql.yml`, `codex-wire-watch.yml`) | `REPO: ${{ github.repository }}`, `GH_REPO`, `repos/$GITHUB_REPOSITORY/...` | Context. No workflow compares `github.repository` to a literal. | No need |
| `.github/ci/main-artifact.mjs`, `docs-followup.mjs`, `queue-live.mjs`, `flake-ledger.mjs`, `codex-wire-watch.mjs` | REST reads on the slug passed in | Context, from `GITHUB_REPOSITORY`. Two of them compare the numeric `repository_id`, which a rename keeps. | No need |
| `.github/workflows/release-main.yml`, `release.yml` | Attest the tarball with the job's OIDC token | Context. New releases are signed under the new name, which is the break this wave fixes. | Yes, in the verifier |
| `deploy/release-stable.sh`, `deploy/release-main.sh` | `gh api 'repos/{owner}/{repo}/...'`, `gh release ...`, with the repository taken from the checkout | Context: the runner's checkout carries the new name | No need |
| `deploy/release-notes.mjs`, `release-notes-backfill.mjs` | `--repo` names a directory, not a slug | Not a GitHub name | No need |
| `deploy/measure-landing.py` | REST GETs on a slug the operator passes | Redirect: the REST API answers 301 and `gh api` follows it | No need |
| `ccd/ccrc` and `install.sh`: the release URL | `https://github.com/$CCRC_RELEASE_OWNER/$CCRC_RELEASE_REPO/releases`, fetched by `curl -L` | Redirect | No need, until the flip |
| `deploy/verify-provenance.mjs`, called from `ccd/ccrc` | Accepted exactly two identities built from one name | Breaks: refuses every release cut after the rename | Yes |
| `server/src/update/catalogue.ts`, through `server/src/config.ts`'s `readReleaseSource` | Polls `repos/<owner>/<repo>/releases...` with redirects refused | Breaks: the console's catalogue reads `redirect` and stops seeing releases | Yes (ruling B) |
| `deploy/testbox/bin/tools-sync`, `box-update` | Source `ccd/ccrc` and call its fetch and verify path | Follow `ccd/ccrc` | Covered by the `ccd/ccrc` change |
| `deploy/ccrc.env.example` | Commented `CCRC_RELEASE_OWNER` and `CCRC_RELEASE_REPO` | Text only. A box that sets the override to the old name has a single-name source, so its catalogue reads `redirect` after the rename. | No. Listed for the flip: such a box should drop or update the override. |
| `shared/release-notes.ts`, `shared/docs.ts`, `pwa/src/lib/chatRefs.ts`, `server/src/coord/fleetTicketPolicy.ts`, `server/src/linear/planSync.ts` | Build `https://github.com/<slug>/...` links | Text only: the links redirect | No need |
| `pwa/src/lib/chatRefs.ts`, `chatRepoEvidence.ts` (`repoKey`) | Compare a repository named in a chat with the project's measured slug | Degrades until the checkouts' remotes move: a pull request mark naming the new slug can show as text, not a link | No. Clears with the remotes. |
| `ccd/ccd` `_gh_repo_slug`, and the REST reads built from it (`repos/$slug/...`, rules, protection, compare, check runs) | Slug from each checkout's `origin` URL | Redirect for REST | No need |
| `ccd/ccd` GraphQL `repository(owner:, name:)` (`PR_QUEUE_QUERY`, `_gh_pr_landing_query`, the merge-queue read), and `gh pr ... --repo` | GraphQL on the slug from `origin` | Uncertain. This wave made no live probe of GitHub (the brief rules it out), and whether GraphQL resolves a renamed repository's old name was not measured. If it does not, the landing read and the merge-queue check go unmeasured until `origin` names the new repository. | No. For the flip: measure, and move the checkouts' remotes if needed. |
| `ccd/coordinator-skill/references/*.md` | `gh` fills `{owner}/{repo}` from the checkout | Context, with the same GraphQL caveat | No need |
| `README.md` install and verify instructions | `git clone`, the `install.sh` curl, `gh release list -R`, `gh release download --repo`, `gh attestation verify --repo` | Redirect, except the attestation line, which does not verify a new release under the old name | No: the flip (above) |
| Tests that read the pair from `ccd/ccrc` (`ccrc-update-fetch`, `ccrc-update-flip-backups`, `single-definition/vocabularies`, `license`, `verify-provenance`), and `config.test.ts` (invented names) | Pin or derive from the pair | Follow `ccd/ccrc` | Extended where this wave added the other name |
| Plans, specs and programme notes (about 40 files) | History | Stay as written | No |

## Departures, by slug

- **`rename-ready-one-variable`**: the brief asked for "one new pair beside the release source". This wave added one
  variable, `CCRC_RELEASE_ALSO_REPO`, and passes `$CCRC_RELEASE_OWNER` as the second owner. The single-definition
  pin on the org allows exactly one code line in each holder to spell it, and the rename stays within the org. The
  verifier still takes a full pair (`--also-owner`, `--also-repo`), so a move to another owner needs only a new line
  in the two holders.
- **`rename-ready-pin-file`**: the brief named `ccrc-update-kept` as the source pin. The pin that holds `ccd/ccrc` and
  `install.sh` equal is the "source pins" case in `server/test/ccrc-update-fetch.test.ts`, and that is the one
  extended. `ccrc-update-kept` was run and is green.
- **`rename-ready-sigstore-pattern`** (a defect on main, fixed here): `@sigstore/verify` reads a string identity as a
  regular expression and tests it unanchored (`signerIdentity.match(policyIdentity)`). The verifier's URIs were
  therefore never exact. They matched as substrings, and every dot matched any character. A signer on a branch named
  `main2` would have passed, as would a repository whose name differs from the source's where the source has a dot.
  This was measured red first on the real bundle: with `--repo ccrc.pwa` (the dashes written as dots), main's
  verifier verified the release-main bundle. The verifier now escapes and anchors each URI. The gh arm's
  `--cert-identity` was already exact.
- **`rename-ready-catalogue`**: the census found the catalogue break. The coordinator ruled B, to fix it here, and
  the window that option A would have left is closed. Option A's record: without this fix, a box still naming the old
  repository would read the console's catalogue as `redirect` from the rename until it installed the flip, while the
  command-line update kept working.
- **`rename-ready-install-sh-mirror`**: `install.sh` spells the other name but does not use it, because the bootstrap
  trusts the transport checksum and runs no verifier. It carries a lint directive saying so. Shellcheck of
  `install.sh` alone reports the same 22 lines before and after this change.

## Tests and mutation rows

Red first. With the after-flip arguments (the new name first and the old name second), main's verifier answers usage
(exit 2), and this branch's verifier verifies the real bundle. The exactness case fails on main's matching, as
described above. The catalogue cases were 6 red of 13 before the poller change.

| Row | Mutant | Result |
|---|---|---|
| V1 | The second name dropped from the verifier's identity set | Killed: 5 cases red |
| V2 | A wildcard identity in the sigstore arm (`new RegExp('^https://github.com/<owner>/')`) | Killed: 6 red, the third-repository case among them |
| V3 | A wildcard identity in the gh arm (`--cert-identity-regex '^https://github.com/<owner>/'`; the gh stub now models the flag) | Killed: 5 red, the third repository admitted |
| V4 | The gh arm asks every identity under the first name's `--repo` | Killed: 1 red |
| V5 | The anchoring dropped (main's matching) | Red first: the exactness case |
| F1 | `ccd/ccrc` stops passing `--also-owner` and `--also-repo` | Killed: the provenance argv case |
| F2 | `install.sh` spells a different other name | Killed: the source pin |
| C1 | The catalogue never retries under the other name | Killed: 2 red |
| C2 | The catalogue retries any answer, not only a redirect | Killed: 5 red |
| C3 | A poll that retried still sends the moved-away check | Killed: the budget case |
| C4 | Any request of a poll may be retried, not only the first | Killed: the both-names-moved budget check |

Each mutant was a single in-place edit of the file, followed by the suite run and the edit undone. The coordinator
skill's mutation helper drives Python modules only. The tree was measured clean after each.

## Follow-ups proposed (not built)

- **Pin the repository's numeric id.** An automated security review suggested checking the certificate's source
  repository id and owner id extensions (the Fulcio certificate's source repository identifier and source repository
  owner identifier) against the repository's numeric
  ids, which survive a rename. With that check, trusting a name before it exists would not matter. Today a name under
  the owner can only be created by a member of the owning organisation, which is the trust the release workflow on
  `main` already needs. `@sigstore/verify` exposes a `certificateOIDs` policy that could carry the check. This is a
  hardening for its own ticket, not part of the rename.
- **The flip** (rebrand-rename-flip), with the README attestation line and the measurement of ccd's GraphQL reads
  under the old name (above).
