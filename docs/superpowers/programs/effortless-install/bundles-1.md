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
  engines floor, with the same major.
- **Bundle mode.** `deploy/build-release.sh --bundle <goos-goarch> [--untagged]`:
  - It refuses another machine, and any Node other than the pin, before anything is built.
  - It stages the platform-free tree.
  - It runs `npm ci --omit=dev` in the staged `server/` and `agent/`, and refuses if node-pty is missing.
  - It writes `bundle.json`, extends `MANIFEST` over the modules, and writes `ccrc-<tag>-<goos-goarch>.tar.gz` and its
    `.sha256`, never a `SHA256SUMS`.
  - Without `--bundle`, its output is unchanged.
- **The hand-over** (`deploy/release-artifact.sh`):
  - `record --platform` checks the bundle job's bundle, its `.sha256`, its `build.json` and its `bundle.json` (against
    the pin), and writes `<bundle>.recorded`.
  - `verify --bundles` checks the nine handed-over files without opening a bundle, then copies the three bundles.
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
  - `publish` refuses unless `SHA256SUMS` is the five composed lines and every asset hashes to its line. It copies the
    second attestation (`CCRC_ASSETS_BUNDLE_PATH`) to each bundle's and `install.sh`'s `.sigstore.json`, and names all
    eleven assets.
  - The provenance verifier takes `--subject` for one subject of a multi-subject statement, for this tag only.
- **The workflows.** Both release workflows gain a read-only `bundle` matrix job:
  - The runners are `linux-amd64` on `ubuntu-24.04`, `linux-arm64` on `ubuntu-24.04-arm`, and `darwin-arm64` on
    `macos-latest`, the last with Homebrew bash and GNU tar.
  - The job builds the bundle, records it, smokes it, and only then hands it over as `bundle-<goos-goarch>`.
  - `publish` needs `[build, bundle]`. It runs `verify --bundles` before `compose`. It attests the platform-free tarball
    by its exact name (the old glob would now match four tarballs), then the bundles and `install.sh` in a second
    statement.
- **An old updater still reads the old asset.** A `ccrc-update-fetch.test.ts` case gives today's `_upd_resolve` a
  five-line `SHA256SUMS`, for both the `--to` and the latest arm. It resolves the platform-free tarball and the same
  version. The case was green before this wave and goes red when a bundle line is moved to line 1.

## What is proved where (plan step 6)

- **At merge time:** the workflow pins (`build-release.test.ts`, `release-job-boundary.test.ts`), the script tests, and
  the local smoke below. The `bundle` job runs only on a release, so no pull request runs it.
- **The first release after this wave merges** is the live proof of all three legs. A red leg there fails the release
  run before `publish` starts, so nothing is published (and release-main pushes no tag), and it is a fix round. Three
  things run there for the first time: the arm64 Linux runner, the staged `npm ci` that builds node-pty on each of the
  three platforms, and the smoke on macOS.
- **The pull request** runs the full suite, because it touches `.github/`.

## The local smoke (plan step 5)

- **Setup:** the pinned Node, downloaded and checked against the pin's `linux-x64` digest, extracted under the session's
  temp root, first on `PATH`.
- **The build:** `bash deploy/build-release.sh --bundle linux-amd64 --untagged` on this branch's commit `01c177e0fd`. It
  wrote `ccrc-untagged-01c177e0fd-linux-amd64.tar.gz` (64,035,004 bytes) and its `.sha256`. Its `bundle.json`:
  `{"platform":"linux-amd64","node":"22.23.5","abi":{"nodeMajor":22,"napi":10},"core":null}`.
- **The smoke:** `.github/ci/bundle-smoke.sh` on that bundle, under a scratch `HOME`, with `env -u CCRC_AGENT_TOKEN`. The
  script also runs the server and agent under `env -i`.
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
- **A merge that changes only bundle machinery cuts no release.** `compare` decides on the platform-free tarball's
  fingerprint. A merge that changes only `bundle-smoke.sh`, or anything else outside the tarball's set and outside
  `compare`'s judging files, builds a matching tarball and skips. So its bundles are not rebuilt until the next release.
  A change to the release workflow or the release script still releases, as before (D-6409).

## Follow-ups

- **`release-job-boundary.test.ts` pins six known findings on the `bundle` arm** (`BUNDLE_ARM_FINDINGS`). The reason is
  that `server/test/workflowJobs.ts`'s checker understands neither a matrix runner nor a `pattern`-keyed download. Any
  other finding, a missing one, or a repeat is red. Teaching `workflowJobs.ts` both shapes would retire the list.
- **Wave 6's picker** reads lines 2 to 4 of `SHA256SUMS` by the name grammar `ccrc-<tag>-<goos-goarch>.tar.gz`, and
  `bundle.json`'s `abi`. Nothing in this wave reads them on a box.
