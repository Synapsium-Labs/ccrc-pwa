# effortless-install, wave 4 (`bundles-1`): the release builds the bundles

What the ledger should learn from wave 4 (run 5121). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w04-release-bundles.md`, under the index's global
  constraints.
- **The coordinator's ruling (call 3695), applied:** the pin is `deploy/node-pin.conf`, not `deploy/node-pin.env`.
  `_inst_tree`'s copy and `deploy/deploy.sh` exclude `*.env`, and that exclude is unchanged. `node-pin.test.ts` runs the
  real `_inst_tree` on a fixture box and finds the pin, byte-identical, in the placed version tree. A control case shows
  that the same file named `node-pin.env` is left out. Waves 5 and 8 read `deploy/node-pin.conf`.

## What shipped

- **The pin.** `deploy/node-pin.conf` pins Node 22.23.5, the newest 22.x release on 2026-12-06. Its four digests are
  nodejs.org's `SHASUMS256.txt` lines for `node-v22.23.5-{linux-x64,linux-arm64,darwin-arm64,darwin-x64}.tar.gz`, fetched
  over HTTPS. The file's GPG signature was not checked: no release key is on the fleet box. The local smoke checked the
  linux-x64 digest against the downloaded tarball, and it matched. `node-floor.test.ts` holds the pin at or above the
  engines floor, with the same major. No code reads the four digests yet: the bundle job takes Node from
  `actions/setup-node`, and the first reader is wave 5. A test checks only that each is 64 hex characters.
- **Bundle mode.** `deploy/build-release.sh --bundle <goos-goarch> [--untagged]`:
  - It refuses another machine, and any Node other than the pin, before anything is built.
  - It stages the platform-free tree.
  - It runs `npm ci --omit=dev` in the staged `server/` and `agent/`, and refuses if node-pty is missing.
  - It prunes node-pty's `build/` in both packages to the two files node-pty loads at run time: `Release/pty.node`,
    plus `Release/spawn-helper` where one was built. The compile's leftovers (`config.gypi`, the Makefiles,
    `obj.target/`) carry paths from the build box (fix round 1).
  - It writes `bundle.json`, extends `MANIFEST` over the modules, and writes `ccrc-<tag>-<goos-goarch>.tar.gz` and its
    `.sha256`, never a `SHA256SUMS`.
  - `MANIFEST` covers the symlinks under `node_modules/.bin` (fix round 1). Each link to a regular file gets an ordinary
    digest line, which `sha256sum -c` checks through the link. Every link and its target is listed in
    `MANIFEST.links`, which is written before `MANIFEST` so `MANIFEST` hashes it. A tree with no link, which is the
    platform-free tarball's, gets no `MANIFEST.links` and the same `MANIFEST` as before. So every reader works
    unchanged: the box's `sha256sum -c` and `release-main.sh`'s fingerprint.
  - A link whose target leaves the tree is refused. Since fix round 2 the test resolves the target physically, from
    the link's own directory, and compares it with the tree root, also resolved physically. Before, a pair such as
    `q -> .` and `p -> q/../outside` passed a lexical test while `p` reached a file beside the tree. The resolution uses
    only `cd` and `pwd -P`, because the darwin leg runs the builder too.
  - On the darwin bundle, the builder sets the execute bit on the agent's `node-pty` `spawn-helper` (fix round 2).
    node-pty 1.1.0 ships that helper without the bit, and without it every pty spawn on a Mac fails. The server's
    postinstall stays the one writer of the server's bit; the agent has no postinstall. The builder then refuses the
    bundle unless every `spawn-helper` node-pty can load on that platform, in both packages, is executable. It checks
    only the bundle's own platform: node-pty also ships helpers for the other darwin arch, which no box of this bundle
    loads, and the Linux bundles load none.
  - Without `--bundle`, its output is unchanged.
- **The hand-over** (`deploy/release-artifact.sh`):
  - `record --platform` checks the bundle job's bundle, its `.sha256`, its `build.json` and its `bundle.json` (against
    the pin), and writes `<bundle>.recorded`.
  - `verify --bundles` checks the nine handed-over files without opening a bundle, then copies the three bundles. Since
    fix round 1 each leg's three files arrive in a directory of their own, `<in>/<goos-goarch>/`. The verb refuses
    any other entry: a fourth directory, a stray file, another leg's file, or a symlink.
  - `check --tag <tag> --dir <dir>` (fix round 1) is the final check. It requires `SHA256SUMS` to be exactly the five
    composed lines, and each of the five files to hash to its line, the platform-free tarball's line 1 included. It
    never opens a tarball.
  - `compose --tag <tag> --dir <dir>` copies the checkout's `install.sh` and writes the five-line `SHA256SUMS`. Line 1 is
    the platform-free tarball's line, byte-identical, then the three bundles sorted by platform, then `install.sh`. The
    plan wrote `compose <dir>`. The verb takes `--tag` as `record` and `verify` do, so it checks the names against the
    tag.
- **What `verify --bundles` proves.** A matrix job cannot hand per-leg step outputs to the next job, so each bundle's
  recorded digest rides in its own artifact. `verify --bundles` therefore proves the transfer and the record's own checks,
  not the build. The platform-free tarball's digest still crosses as the build job's step output, as before.
- **The readers.**
  - `release-main.sh judge` reads line 1 of a base's `SHA256SUMS`. A first line that is anything else is still
    malformed.
  - `publish` refuses unless `check` passes, so every asset hashes to its line, the tarball included (before fix
    round 1, publish did not re-hash the tarball). It copies the
    second attestation (`CCRC_ASSETS_BUNDLE_PATH`) to each bundle's and `install.sh`'s `.sigstore.json`, and names all
    eleven assets.
  - The provenance verifier takes `--subject` for one subject of a multi-subject statement, for this tag only.
- **The workflows.** Both release workflows gain a read-only `bundle` matrix job:
  - The runners are `linux-amd64` on `ubuntu-24.04`, `linux-arm64` on `ubuntu-24.04-arm`, and `darwin-arm64` on
    `macos-latest`, the last with Homebrew bash and GNU tar.
  - The job builds the bundle, records it, smokes it, and only then hands it over as `bundle-<goos-goarch>`.
  - `publish` needs `[build, bundle]`. It downloads each bundle artifact by its exact name (fix round 1: a pattern
    download merged a duplicate artifact before the check could see it), and runs `verify --bundles` before `compose`.
    It attests the platform-free tarball by its exact name (the old glob would now match four tarballs), then the
    bundles and `install.sh` in a second statement. In `release.yml`, publish runs `check` again right before the upload.
    The publish timeout is now 30 minutes.
- **An old updater still reads the old asset.** A `ccrc-update-fetch.test.ts` case gives today's `_upd_resolve` a
  five-line `SHA256SUMS`, for both the `--to` and the latest arm. It resolves the platform-free tarball and the same
  version. The case was green before this wave and goes red when a bundle line is moved to line 1.

## What is proved where (plan step 6)

- **At merge time:** the workflow pins (`build-release.test.ts`, `release-job-boundary.test.ts`), the script tests, and
  the local smoke below. The `bundle` job runs only on a release, so no pull request runs it. Since fix round 1 the
  smoke script's own logic is proved too: `bundle-smoke.test.ts` runs it on a fake bundle, with a row that goes red when
  each of its checks is removed. Since fix round 2 the smoke spawns a pty from both the server and the agent package,
  so the darwin leg proves the agent's `spawn-helper` too.
- **The first release after this wave merges** is the live proof of all three legs. Three things run there for the
  first time: the arm64 Linux runner, the staged `npm ci` that builds node-pty on each of the three platforms, and the
  smoke on macOS.
- **A red bundle leg stops the whole release.** `publish` needs `[build, bundle]`, and the matrix fails fast. So a red
  or cancelled leg means nothing is published, the platform-free tarball included, and release-main pushes no tag.
  Installed boxes then get no update until the next release. The remedy is a fix forward. Since fix round 1,
  `JUDGES` in `deploy/release-main.sh` reads `.github/ci/bundle-smoke.sh` and `deploy/node-pin.conf`, so a merge that
  fixes either one cuts a release by itself.
- **A linux-amd64 bundle leg on pull requests** would prove the staged install and the smoke before merge, on the same
  image as CI. That is not this wave's work: the coordinator carries it to wave 11's brief (calls 3720 and 3721).
- **The pull request** runs the full suite, because it touches `.github/`.

## The local smoke (plan step 5)

- **Setup:** the pinned Node, downloaded and checked against the pin's `linux-x64` digest, extracted under the session's
  temp root, first on `PATH`.
- **The build:** `bash deploy/build-release.sh --bundle linux-amd64 --untagged` on this branch's commit `01c177e0fd`. It
  wrote `ccrc-untagged-01c177e0fd-linux-amd64.tar.gz` (64,035,004 bytes) and its `.sha256`. Its `bundle.json`:
  `{"platform":"linux-amd64","node":"22.23.5","abi":{"nodeMajor":22,"napi":10},"core":null}`.
- **The smoke:** `.github/ci/bundle-smoke.sh` on that bundle, under a scratch `HOME`, with `env -u CCRC_AGENT_TOKEN`. The
  script also runs the server and agent under `env -i`.
- **Two departures from the plan's smoke, both allowed by the review:**
  - The plan removes npm and the compilers from the runner. The script instead shadows them on `PATH` with stubs that
    log the call and fail, and refuses a run in which any stub was called. That is stronger: a hidden rebuild fails
    loudly instead of finding a missing tool.
  - It seeds a random mail token. The server refuses to boot with the committed placeholder.
- **The first run found a real gap:** the server refused to boot with no account roster (`RosterError: no account roster
  at <scratch>/.ccrc/accounts.json`). The smoke now seeds the bundle's own `deploy/accounts.default.json`, as an install
  does. The second run:

```
bundle-smoke: stage 1 ok (stubs shadow npm npx cc gcc c++ g++ clang clang++ make)
bundle-smoke: stage 2 ok (bundle.json platform linux-amd64)
bundle-smoke: stage 3 ok (node-pty loads from server and agent, a pty spawns)
bundle-smoke: stage 4 ok (server answered /health on port 35913)
bundle-smoke: stage 5 ok (agent exit 1, names CCRC_AGENT_TOKEN)
bundle-smoke: stage 6 ok (no stub was called)
bundle-smoke: ok linux-amd64
```

## Deviations found

- **D-9452** (`install-sh-subject-tag-bound`): the plan's `--subject` accepts `install.sh` like any other name. But
  `install.sh`'s name carries no tag. An older release's genuine `install.sh` and its attestation, offered under a newer
  tag, would then verify: a rollback. So `--subject install.sh` passes only in a statement that also names a bundle of
  this tag, and no `ccrc-` subject of any other tag. The release's second attestation always names all four, so nothing
  that reads a real release changes. A later wave that verifies `install.sh` (wave 8's bootstrap) must hand the verifier
  the bundles' `.sigstore.json`, the second statement, which every `install.sh.sigstore.json` already is.

## Residuals (from the wave's own review)

- **A bundle is trusted as its own leg built it.** `publish` proves each bundle is the bytes its leg recorded, not that
  its content matches the platform-free tarball. A bundle leg compromised through its `npm ci --omit=dev` supply chain
  would pass `record` and the smoke, and then be attested by the release identity. Today's platform-free path has the
  same exposure on the box instead: the box runs that `npm ci` itself.
- **A merge that changes only bundle machinery outside the judged files cuts no release.** `compare` decides on the
  platform-free tarball's fingerprint and on its judging files (`JUDGES`). Since fix round 1 those are the release
  workflow, the release script, `.github/ci/bundle-smoke.sh` and `deploy/node-pin.conf`, so a change to any of them
  releases (D-6409). A merge that changes only something else outside the tarball's set builds a matching tarball and
  skips. So its bundles are not rebuilt until the next release.
- **What the tarball pin cannot parse.** The pin that only the record side opens a tarball (`release-artifact.test.ts`,
  W26-A6) follows every write-side verb through the functions it reaches. Since fix round 2 any whole-word use of a
  function the file defines counts as a call, erring red, and `pax`, Python's `tarfile` and Perl's `Archive::Tar` count
  as unpackers. It still cannot see a function from a sourced file (the script sources none today), a name built at
  run time or run through `eval`, or an unpacker spelled in a way its list does not hold.
- **`MANIFEST.links` and its loops split on text (review M4).** A line is `<path> -> <target>`, so a name that holds
  ` -> ` or a newline is ambiguous, and the `find | read` loops split a name that holds a newline. npm trees hold no such
  names.

## What wave 8 inherits

- **A real four-subject statement is first verified in wave 8.** The provenance verifier's `--subject` and the
  `install.sh` tag rule (D-9452) are tested through the `gh` stub. The sigstore backend is tested only on the
  single-subject fixture. So wave 8's bootstrap, which verifies `install.sh` and a bundle against the release's second
  statement, is the first to parse a real multi-subject statement through the real backend. That is wave 8's proof
  (call 3721).
- **The macOS tree install's agent `spawn-helper` bit.** Fix round 2 sets the bit in the darwin bundle only. A tree
  install on a Mac runs `npm ci` in the agent, which has no postinstall, so its helper stays without the bit. The
  coordinator carries that to wave 8 (call 3750).

## Carried to later waves' briefs (fix round 2)

- **Wave 11** (review M1, M3, M5, M7): rows for the smoke's remaining checks (the roster copy's failure, a missing or
  unparseable `bundle.json`, the stub self-check, the tar failure, the server arm of the node-pty load); pinning the
  count of files `release.yml` uploads from `release-out/`; a test of the three exact download names; and dropping
  node-pty's non-target `prebuilds/` and its sources from the bundles (size only).
- **Wave 5** (review M2): the bundle installer compares each link on the box with `MANIFEST.links`. The box's
  `sha256sum -c MANIFEST` sees only file bytes, so today the link set is bound by the tarball's digest and its
  attestation, not checked after extraction.

## Follow-ups

- **`ccd/ccrc`'s comment on the size of `SHA256SUMS`** says a real one is at most 91 bytes. A five-line file is about
  477 bytes. The updater code is right and untouched: its reads stop at 4096 bytes and read line 1. Only the comment is
  stale. `ccd/ccrc` is not this wave's file, so a later wave that touches the updater should correct it.
- **An orphan attestation after a failed publish (for the record, review F13).** Both attest steps run before
  `publish` pushes the tag. If `publish` then fails, the tag is deleted but the signed statements stay. The next run
  re-derives the same version for a different commit. An orphan statement (an older `install.sh` beside `ccrc-vN-*`
  bundles) would then still verify under vN, because the provenance check binds by name, never by commit. The
  platform-free tarball's path has the same shape today, so the new subject rule is no weaker. It is the one replay
  path the review found for D-9452's concern.

- **`release-job-boundary.test.ts` pins five known findings on the `bundle` arm** (`BUNDLE_ARM_FINDINGS`; six before
  fix round 1, whose downloads by exact name retired the `pattern` ones). `server/test/workflowJobs.ts`'s checker
  accepts one runner, `ubuntu-24.04`, forbids `strategy` on a build job, and pins every download's path to
  `release-in`. The bundle job runs a matrix of three runners under a fail-fast `strategy`, and `publish` downloads each
  bundle by name into `bundles-in/<platform>`. That makes one runner finding, one `strategy` finding and three path
  findings, each pinned exactly by its own case. Any other finding, a missing one, or a repeat is red. Teaching
  `workflowJobs.ts` a matrix runner and a second hand-over directory would retire the list.
- **Wave 6's picker** reads lines 2 to 4 of `SHA256SUMS` by the name grammar `ccrc-<tag>-<goos-goarch>.tar.gz`, and
  `bundle.json`'s `abi`. Nothing in this wave reads them on a box.
