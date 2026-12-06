# Effortless install wave 4: the release builds the bundles (`bundles-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** every release also publishes a prebuilt, attested bundle for `linux-amd64`, `linux-arm64` and `darwin-arm64`, plus
`install.sh`, while line 1 of `SHA256SUMS` stays the platform-free tarball's line for every old reader.

**Spec:** §2.3, §2.1 (D11). **Depends on:** wave 1. **Collides with:** wave 6 (index, section 2). The pull request body names
`deploy/build-release.sh`, `release-main.yml`, `release.yml` and `build-release.test.ts` as Go core collisions, and
`deploy/build-release.sh` as a Windows port collision.

## Files

- Create:
  - `deploy/node-pin.env`;
  - `.github/ci/bundle-smoke.sh` (the smoke step's script);
  - `server/test/node-pin.test.ts`;
  - `server/test/build-release-bundle.test.ts`.
- Modify:
  - `deploy/build-release.sh` (new `--bundle <goos-goarch>` mode);
  - `deploy/release-artifact.sh` (a new `compose` sub; `record` and `verify` for the multi-file hand-over);
  - `deploy/release-main.sh` (`judge` reads line 1 of a multi-line base; `publish` uploads every asset);
  - `deploy/verify-provenance.mjs` (`--subject`);
  - `.github/workflows/release-main.yml` and `release.yml` (the `bundle` matrix job; publish attests twice);
  - `server/test/build-release.test.ts` (F4a becomes "line 1"; the W26-Y step-order pins for the new hand-over);
  - `release-artifact.test.ts`;
  - `release-main.test.ts`;
  - `release-job-boundary.test.ts`;
  - `verify-provenance.test.ts`;
  - `node-floor.test.ts`;
  - `ccrc-update-fetch.test.ts` (one case only, see step 7).

## Interfaces

- `deploy/node-pin.env` holds plain `KEY=value` lines, with no shell code:
  - `CCRC_NODE_VERSION=22.<y>.<z>`;
  - `CCRC_NODE_SHA256_linux_x64`, `CCRC_NODE_SHA256_linux_arm64`, `CCRC_NODE_SHA256_darwin_arm64` and
    `CCRC_NODE_SHA256_darwin_x64`, each the sha256 of nodejs.org's `node-v<ver>-<plat>.tar.gz`.
- `deploy/build-release.sh --bundle <goos-goarch> [--untagged]` builds one bundle:
  - It refuses unless `node --version` equals the pin's version, and unless `<goos-goarch>` matches the running machine.
  - It stages exactly the platform-free tree.
  - It runs `npm ci --omit=dev` in the staged `server/` and `agent/` (so `node-pty` builds or fetches here, on CI).
  - It writes `bundle.json` at the tarball's root, beside `build.json`:
    `{"platform":"<goos-goarch>","node":"<pin version>","abi":{"nodeMajor":<n>,"napi":<n>},"core":null}`, where `abi` is
    the building Node's major and `process.versions.napi`. node-pty is built on N-API, so wave 6 matches on these two,
    not on the exact version.
  - It extends `MANIFEST` over `node_modules`, and writes `ccrc-<tag>-<goos-goarch>.tar.gz` and
    `ccrc-<tag>-<goos-goarch>.tar.gz.sha256`.
- `release-artifact.sh compose <dir>` writes the published `SHA256SUMS`, five lines in a fixed order:
  1. line 1, the platform-free tarball's line, byte-identical to `build-release.sh`'s own one-line file;
  2. to 4. the three bundles, sorted by platform;
  5. `install.sh`.
- `verify-provenance.mjs --subject <name>` accepts `^ccrc-<tag>(-(linux-amd64|linux-arm64|darwin-arm64))?\.tar\.gz$` or
  `^install\.sh$`. Without the flag the subject stays `ccrc-<tag>.tar.gz`, as today.
- Workflows:
  - `bundle` is a matrix job: `linux-amd64` on `ubuntu-24.04`, `linux-arm64` on `ubuntu-24.04-arm`, `darwin-arm64` on
    `macos-latest`.
  - It runs `needs: build`, only when `build` decided to release, with `contents: read`, `persist-credentials: false` and
    `setup-node` at the pin's version.
  - It ends with `.github/ci/bundle-smoke.sh`: with `npm`, `cc`, `gcc`, `c++` and `make` removed from `PATH`, it extracts
    the bundle, loads `node-pty` from `server/` and `agent/`, starts the server on a scratch HOME and port until `/health`
    answers, and runs the agent until it refuses its missing config by name.
  - It hands its bundle over as the artifact `bundle-<goos-goarch>` (the bundle, its `.sha256`, and the line
    `release-artifact.sh record` writes for it).
  - `publish` then needs `[build, bundle]`. It downloads `pattern: bundle-*` with `merge-multiple: true`, and runs
    `release-artifact.sh verify` on every handed-over file against its recorded digest before `compose`. It attests the
    platform-free tarball by its exact name (step 1, unchanged subject), then the bundles and `install.sh` (step 2). It
    copies each attest step's sigstore bundle (the attestation file the action writes, not a release bundle) to
    `<asset>.sigstore.json` for every asset that step covers, and uploads all assets.

## Steps

- [ ] **Step 1: Red tests — the pin.** `node-pin.test.ts`: every key is present, each digest is 64 hex characters, and the version
  parses. `node-floor.test.ts` gains: the pin version is at or above the engines floor, with the same major.
- [ ] **Step 2: Red tests — bundle mode** (`build-release-bundle.test.ts`, the same fixture style as `build-release.test.ts`, with
  `npm` stubbed to plant a `node_modules/node-pty` marker):
  - it refuses a Node other than the pin, and a platform other than the machine's;
  - the layout is the platform-free set plus `server/node_modules`, `agent/node_modules` and `bundle.json` at the root;
  - `bundle.json`'s `abi` holds the building Node's major and N-API level;
  - `MANIFEST` covers the modules;
  - the name grammar holds;
  - the `.sha256` line is right;
  - `core/bin/` is absent and `bundle.json` says `"core": null`.
- [ ] **Step 3: Red tests — the hand-over and the readers.**
  - `release-artifact.test.ts`:
    - `compose` order;
    - line 1 is byte-identical to the one-line file;
    - a missing bundle refuses;
    - a duplicate refuses;
    - `verify` refuses a handed-over bundle whose digest differs from its recorded line.
  - `release-main.test.ts`:
    - `judge` on a base whose `SHA256SUMS` has five lines still compares only the tarball and skips on a match;
    - a base whose line 1 is not the tarball is still `malformed`.
  - `verify-provenance.test.ts`:
    - `--subject` for a bundle passes against a multi-subject statement;
    - a bundle name under another tag refuses;
    - the default subject is unchanged.
  - `release-job-boundary.test.ts`: the `bundle` job holds no write permission and no signing identity, and `publish`
    installs nothing and never opens a bundle.
  - `build-release.test.ts`, the W26-Y pins:
    - F4a now pins line 1 (91 bytes or fewer);
    - the `bundle` job's upload is named `bundle-<goos-goarch>`, and `publish` downloads `pattern: bundle-*`;
    - `verify` runs before `compose`, and both attest steps come after `compose`;
    - the tarball attest's `subject-path` is the exact name.
- [ ] **Step 4: Implement** in this order, running each step's tests:
  - the pin file;
  - `--bundle`;
  - `compose`, `record` and `verify`;
  - `judge`;
  - `--subject`;
  - the workflows and `bundle-smoke.sh`;
  - `publish`'s asset list.
- [ ] **Step 5: Prove a bundle starts without npm or a compiler.**
  - Get the pinned Node first, because `--bundle` refuses any other: download `node-v<ver>-linux-x64.tar.gz` from
    `https://nodejs.org/dist/v<ver>/` with the version from `deploy/node-pin.env`, check its sha256 against the pin's
    `linux-x64` digest, and extract it under this session's temp root (never in the work tree). Wave 5's fetcher does not
    exist yet, so this is done by hand, once.
  - With that Node's `bin` first on `PATH`, build a bundle with `--bundle --untagged`, then run
    `.github/ci/bundle-smoke.sh` on it locally on `linux-amd64`.
  - The workflow runs it on all three runners.
  - Record the local run's output in the task note.
- [ ] **Step 6: Say what is proved where.**
  - The `bundle` job runs only on a release. At merge time, the proof is the workflow pins plus step 5's local smoke.
  - The first release after this wave merges is the live proof of all three legs. The coordinator reads it, and a red leg
    there is a fix round.
  - The pull request runs the full suite anyway, because it touches `.github/`.
- [ ] **Step 7: Prove an old updater still reads the old asset.** Add one `ccrc-update-fetch.test.ts` case: today's `_upd_resolve`,
  given a five-line `SHA256SUMS`, resolves the platform-free tarball and the same `UPD_VERSION`. It is green on `main`
  before this wave too, which is the point: it pins the contract wave 6 must keep.
