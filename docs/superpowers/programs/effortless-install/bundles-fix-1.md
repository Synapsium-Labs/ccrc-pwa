# Effortless install, wave 4 fix: a bundle builds the PWA with vite alone (`bundles-fix-1`)

Fix run for wave 4 (`bundles-1`, #4424). Call 3830. This note records what was wrong, what changed, what was measured,
and what only the first release run after the merge can prove. It defines no deviation.

## What was wrong

Since #4424 added the bundle job, `release-main.yml` has failed on every merge to `main`. The job
`bundle (darwin-arm64, macos-latest)` runs `bash deploy/build-release.sh --bundle darwin-arm64`. pwa's `npm run build` is
`tsc --noEmit && vite build`, and its typecheck died with "JavaScript heap out of memory" (exit 134). The Linux legs were
then cancelled and `publish` was skipped, so no prerelease has been cut since the merge.

## What changed

- `deploy/build-release.sh`: with `--bundle`, the PWA is built with `npm exec --no -- vite build`, and the typecheck is
  skipped. Without `--bundle`, the platform-free tarball still runs pwa's full `npm run build`. The script's comment says
  why the bundle path can skip the typecheck. Both release workflows run the tarball build in their `build` job on the same
  commit, and every bundle leg `needs: build`, so the typecheck has already passed before any bundle starts. `--no` means
  npm runs pwa's own vite and never installs one. The pwa line stays a top-level `( cd "$ROOT/pwa" && npm ci …` line,
  with the build command chosen in an array just before it. That shape is the one `build-release.test.ts`'s lockfile scan
  reads (the cache-key pin). The workflows are unchanged.
- `server/test/build-release-bundle.test.ts`: a new describe block, red first. A bundle build records no `run build` and
  no `tsc` in pwa, and records `exec --no -- vite build` there; server and agent still record `run build`. A tarball
  build records `run build` in pwa and no `vite`. The fixture's `npm` stub writes the PWA's `index.html` for the
  vite-only call too.

## Measured

The runner's memory was not measured: no macOS runner is reachable from here. These numbers come from a Linux box (16
cores, 125 GB) running Node v24.23.0, on pwa at this branch's base:

| Build | Old-space limit | Result | Peak resident |
|---|---|---|---|
| `tsc --noEmit` | default (2240 MB here) | passes, 1:26 | 3.3 GB |
| `tsc --noEmit` | 1792 MB | heap out of memory, exit 134 | 1.9 GB |
| `vite build` | default | passes, 1:40 | 1.5 GB |
| `vite build` | 1792 MB | passes | 1.4 GB |
| `vite build` | 1024 MB | passes | 1.4 GB |
| `vite build` | 512 MB | passes, 2:14 | — |

`vite build` is far from the limit that kills the typecheck, so no heap limit is raised.

## Proof

- Locally: the two new cases fail on the old script and pass on the new one. Two hand mutants were each killed by one of
  them: a bundle running `npm run build` in pwa, and a tarball running the vite-only build. The whole of
  `build-release-bundle.test.ts`, `build-release.test.ts`, `release-main.test.ts` and `release-job-boundary.test.ts`
  passes (405 tests). `shellcheck -S warning` is clean. pwa's real `npm exec --no -- vite build` writes
  `server/dist-pwa/index.html`.
- Not run here: a real `--bundle linux-amd64`. This box runs Node v24.23.0 and the pin names 22.23.5, so the script
  refuses, as designed.
- Only the first `release-main.yml` run after the merge can prove the rest: that the darwin-arm64 leg gets through the
  PWA build on `macos-latest`, that the three bundle legs finish, and that `publish` cuts the prerelease.
