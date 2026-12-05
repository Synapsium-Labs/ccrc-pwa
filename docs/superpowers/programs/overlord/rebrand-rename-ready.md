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
| The release catalogue (`server/src/update/catalogue.ts`) | Every request goes through one helper, `askGitHub`. When a redirect answers the poll's first request, that one request is sent again under the other name, and the rest of the poll asks the other name too. Every later poll asks the other name only once it has answered a request 200, or 304 to a request that carried an etag; otherwise the next poll asks the name it asked before (review 4790 F3, fix round 1; review 4803 F2, fix round 2). A redirect on a later request of a poll is not retried, switches nothing, and is logged (review 4790 F8). Redirects are still never followed (the catalogue's fix round 1 F9). No third name is ever asked. Any other status is not retried. A poll that retried skips its rare moved-away tag check, which waits for the next poll, so the poll stays inside `CATALOGUE_MAX_REQUESTS_PER_POLL` (3). The coordinator's ruling B (call 3066). |
| The design | `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: the repository row in section 4.1, the rollout figure and table in section 6, a new section 6.1, and the Agreed and Waiting boxes. |

## The flip (ticket rebrand-rename-flip, not built here)

After the operator renames the repository, the flip swaps the two lines in both `ccd/ccrc` and `install.sh`.
`CCRC_RELEASE_REPO` becomes `overlord`, and `CCRC_RELEASE_ALSO_REPO` becomes `ccrc-pwa`. The old name stays accepted,
so a box that rolls back to, or freshly fetches, a release cut before the rename still verifies it. The same edit
also points the catalogue at the new name first. The old name covers a rollback by fetch only: after the rename,
never roll a box below the step 1 build; one that is stops updating until it is flipped forward to a kept newer tree
or reinstalled (design section 6.1). Both default rollbacks cross that floor for a box whose previous build is from
before step 1, a bare `ccrc rollback` and the console's Roll back with no target; a box whose last move was step 2's
is one. A rollback with `--to` does not move that record, so it does not close the window. The step 3 gate is that
every node's default rollback target is at or above the step 1 tag, or there is none (review 4803 F1, made exact in
wave 314 from review 4814 F1, and hardened in its fix rounds from reviews 4830 and 4840):
- Read: each node's row in `GET /api/updates`, taken just before the operator's word is asked: `current.version`,
  `previousRead`, `previousVersion`, `reachable` and `measuredAt`. Without the console: line 1 of the box's
  `~/.ccrc/previous` against the tag `ccrc version` prints.
- A row passes only when all three hold:
  1. its running tag, `current.version`, is at or above the step 1 tag;
  2. `previousRead` is `absent` (a bare rollback refuses, so there is nothing to cross), or `measured` with
     `previousVersion` at or above the step 1 tag;
  3. the row is reachable and current: `reachable` is true, and `measuredAt` is recent and comes after the node's
     last move.
- A row fails when its running tag is below the step 1 tag or cannot be read, when `previousRead` is `unmeasured` or
  is `measured` below the step 1 tag, or when the node is unreachable or its row is stale. A line 1 of `untagged`
  reads as `absent` (a bare rollback refuses it), as does a missing or garbled file; a file that cannot be read fails.
- A failing node takes one update to a release newer than the one it runs, and is read again. An update to the tag
  it already runs, or a `--force` reinstall of it, keeps the previous build (`_upd_write_previous`: a same-tag run is
  not a new baseline), so it fixes nothing.

The flip should also carry these:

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
| `deploy/testbox/bin/tools-sync`, `box-update` | Source the INSTALLED tree's `ccd/ccrc` and call its fetch and verify path with that tree's verifier | Follow `ccd/ccrc` once that tree has synced at or above this wave's build; a tools tree left older refuses a release cut after the rename | Covered by the `ccd/ccrc` change, once that tree has synced; the step 2 gate counts it as a box (design section 6.1). Its argv pin, `agent/test/testbox-tools.test.ts`, was missed by this census and fixed in the wave's first fix |
| `deploy/ccrc.env.example` | Commented `CCRC_RELEASE_OWNER` and `CCRC_RELEASE_REPO` | Text only. A box that sets the override to the old name has a single-name source, so its catalogue reads `redirect` from the rename on. | No. The step 2 gate (design section 6.1): the server reads it only at start, so drop it on the server box and restart the server, or drop it before the step 2 move, whose install restarts the server (review 4803 F3). |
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
- **`rename-ready-commit-on-poll`** (fix round 1, review 4790 F3): the ruling said to commit the switch only when the
  retry answers 200 or 304. The retried request is a poll's first, `/releases/latest`, which answers 404 for a
  repository that holds no stable release while its listing answers 200. So the switch is tentative for the rest of
  the poll that retried, and it is committed for later polls when any answer under the other name in that poll is 200
  or 304. A stray 3xx in front of a name that does not exist yet still costs that one poll and no more. The residual:
  a repository of that name under the same owner that answers 200 would be committed to. Only the owner organisation
  can create one, which is the risk row the design now carries (ticket rename-repo-id-pin). The coordinator accepted
  this departure (review 4803 ruled, call 3102), and fix round 2 narrowed it: a 304 commits only when it answers a
  request that carried an etag (review 4803 F2).

## Tests and mutation rows

Red first. With the after-flip arguments (the new name first and the old name second), main's verifier answers usage
(exit 2), and this branch's verifier verifies the real bundle. The exactness case fails on main's matching, as
described above. The catalogue cases were 6 red of 13 before the poller change (the file then held 13 cases; it holds 22 now, the last four added in wave 314).

| Row | Mutant | Result |
|---|---|---|
| V1 | The second name dropped from the verifier's identity set | Killed: 5 cases red |
| V2 | A wildcard identity in the sigstore arm (`new RegExp('^https://github.com/<owner>/')`) | Killed: 6 red, the third-repository case among them |
| V3 | A wildcard identity in the gh arm (`--cert-identity-regex '^https://github.com/<owner>/'`; the gh stub now models the flag) | Killed: 5 red, the third repository admitted |
| V4 | The gh arm asks every identity under the first name's `--repo` | Killed: 1 red |
| V5 | The escaping dropped (main's matching, unescaped) | Red first: the dot case. Corrected in fix round 1: that case kills the escaping half only; the review's mutant with only the anchors dropped left every case green (review 4790 F4) |
| V6 | Both anchors dropped (fix round 1) | Killed: the anchored-pattern case, which runs the verifier's own `exactly` read from its source |
| V7 | Only the end anchor dropped (fix round 1) | Killed: the same case (a branch `main2`, a suffix) |
| V8 | An `m` flag on the pattern (fix round 2, review 4803 F6) | Killed: the same case's two-line probes |
| F1 | `ccd/ccrc` stops passing `--also-owner` and `--also-repo` | Killed: the provenance argv case |
| F2 | `install.sh` spells a different other name | Killed: the source pin |
| C1 | The catalogue never retries under the other name | Killed: 2 red |
| C2 | The catalogue retries any answer, not only a redirect | Killed: 5 red |
| C3 | A poll that retried still sends the moved-away check | Killed: the budget case |
| C4 | Any request of a poll may be retried, not only the first | Killed: the both-names-moved budget check |
| C5 | Fix round 1: the switch committed on any redirect (this wave's first form) | Killed: 2 red, the stray-redirect case and the later-request case |
| C6 | Only a 200 commits the switch, not a 304 (rebuilt in fix round 2: poll 1 gets a 200 carrying an etag, so the 304 answers a conditional request) | Killed: the conditional 304 case |
| C7 | Fix round 1: only the retry itself may commit the switch (the ruling's literal form) | Killed: 2 red, the cases whose new name has a listing and no stable release |
| C8 | Fix round 2 (review 4803 F2): any 304 commits, even one to a request that carried no etag (fix round 1's form) | Killed: the unsolicited 304 case |
| C9 | Wave 314 (review 4814 F2): the commit condition reads the listing's etag, not the sent request's (`etag !== null` for `etagIn !== null`) | Killed: 1 red, case (i), where the retry carries the `/latest` etag and the listing has none |
| C10 | Wave 314 (review 4814 F2): the commit condition reads the `/latest` etag (`latestEtag !== null` for `etagIn !== null`) | Killed: 1 red, case (ii), where the listing's unsolicited 304 meets a `/latest` etag that is still held |
| C11 | Wave 314 fix round 1 (review 4830 F1): a 304 commits only when both etags are held (`etagIn !== null && latestEtag !== null`) | Killed: 1 red, case (iii), where the listing alone holds an etag and its 304 must commit |
| C12 | Wave 314 fix round 1: the conjunctive form of an equality test, a 304 commits only when the request's etag is the `/latest` one (`etagIn !== null && etagIn === latestEtag`) | Killed: 1 red, case (iii), the same case |
| C13 | Wave 314 fix round 1: only the retry may commit on a 304 (`etagIn !== null && sentThisPoll === 2`) | Killed: 1 red, case (iii), where the listing's 304, the poll's third request, must commit |
| C14 | Wave 314 fix round 1: the OR form, a 304 commits when the request or the listing holds an etag (`etagIn !== null \|\| etag !== null`) | Killed: 1 red, case (iii)'s variant where the listing answers 500 and the retry's unsolicited 304 stands alone |
| C15 | Wave 314 fix round 2 (review 4840 F1): a 304 commits when the request carried an etag or the answer itself carries one (`etagIn !== null \|\| answer.etag !== null`). A real 304 repeats the ETag, so the unsolicited 304 of the unsolicited case now carries an etag header | Killed: 1 red, the unsolicited 304 case |
| C16 | Wave 314 fix round 2 (review 4840 A1): the request's etag is compared with the listing's, falling back to `/latest`'s (`etagIn !== null && etagIn === (etag ?? latestEtag)`). Case A now holds different etags for the two endpoints, and its new-name listing answers 500, so only the retry's 304 can commit | Killed: 1 red, case A (the conditional 304 case) |
| C17 | Wave 314 fix round 2 (review 4840 A1): the request's etag must equal the listing's whenever the listing holds one (`etagIn !== null && (etag === null \|\| etagIn === etag)`) | Killed: 1 red, case A, the same case |

Each mutant was a single in-place edit of the file, followed by the suite run and the edit undone. The coordinator
skill's mutation helper drives Python modules only. The tree was measured clean after each.

## Follow-ups proposed (not built)

- **Pin the repository's numeric id** (ticket rename-repo-id-pin, filed by the coordinator; it does not gate the
  rename). An automated security review suggested checking the certificate's source repository id and owner id
  extensions (the Fulcio certificate's source repository identifier and source repository owner identifier) against
  the repository's numeric ids, which survive a rename. With that check, trusting a name before it exists would not
  matter. Until it lands, the second name lowers the bar from landing code on a protected `main` to the right to
  create a repository in the owning organisation. `@sigstore/verify` 4.1.2's certificate policy takes `extensions`
  (its policy module checks them in `verifyOIDs`); whether that reaches these identifiers is the ticket's to measure.
- **The flip** (rebrand-rename-flip), with the README attestation line and the measurement of ccd's GraphQL reads
  under the old name (above).
