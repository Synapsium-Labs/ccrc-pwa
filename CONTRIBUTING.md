# Contributing to Overlord

Thanks for looking. A few things about this codebase are unusual enough that knowing them
before you start will save you an afternoon.

Read the manual, `docs/manual/README.md`, for what Overlord is and how it works, `CLAUDE.md` for the operational rules that are not
obvious from the code, and `docs/superpowers/specs/` for why a subsystem has the shape it
has — before changing it.

## The layout: five directories, three runnable, no root runner

There is **no root `package.json`**. Three packages, each `"type": "module"`, each run
from inside its own directory:

    cd server && npm ci && npm test
    cd agent  && npm ci && npm test
    cd ui     && npm ci                # before pwa, always
    cd pwa    && npm ci && npm test

`ui/` is `@ccrc/ui`, the design system, and pwa builds it from source (`file:../ui`). Its
imports resolve from `ui/node_modules` alone, so install `ui` before anything typechecks,
tests or bundles `pwa`; without it every pwa suite fails at import.

`shared/` is not a real package — it carries a bare `"type": "module"` marker, and that
marker is load-bearing: without it `tsc` emits CommonJS into `dist/shared/` and the server
dies at startup.

**Run one suite with `./node_modules/.bin/vitest run test/foo.test.ts` from inside the
package.** Never bare `npx vitest` — it resolves a global copy with no jsdom and reports
"no tests" while looking like it passed.

Run suites in the **foreground**. They are load-sensitive, and backgrounding one hides a
hang. A handful are known to flake under parallel load; re-run in isolation before
concluding a break is real. CI on a quiet runner is the arbiter.

**Tests are hermetic: fixture HOMEs only**, never the machine's own `$HOME` and never a
live service. `ccd`'s suites in particular drive real workspace operations, and `HOME` is
the one isolation boundary they rely on — pointed at your own, they delete your work. Copy
the harness idioms from a neighbouring test (`makeCcdHarness`, `ghContainedEnv`) rather
than assembling one. Each server run also keeps every temp write under one
`$TMPDIR/ccrc-testrun-XXXXXX` parent of its own, removed at teardown or on a signal, and after
a SIGKILL by a later run under the same `TMPDIR` once quiet; a `TMPDIR` too long for a unix
socket prints `ccrc-test: per-run temp dir refused (<code>)` and falls back to loose fixtures.

Node floor is `>=22.16.0`, identical across all three engines, and pinned by a test. Below
22.13 the server fails to boot (it imports `node:sqlite` unconditionally); below 22.16 that
`node:sqlite` has no FTS5, which history search needs. If that test goes red, raise the floor; never lower it.

## How changes are expected to look

**A guard ships with a test that goes red when the guard is removed.** Not a comment
saying it matters — a test you have actually watched fail. The doctrine here is "a comment
is a request; a red suite is a mechanism", and PRs routinely include the measured mutation
table (delete the guard → N tests red). Please include yours.

**Write the test first and watch it fail for the reason you expect.** A test written after
the fact passes for whatever the code happens to do; one that has never been red has not
been shown to measure anything.

**A value with one meaning is spelled once.** Runtime lists derive from the type that
defines them rather than being re-typed beside it, and `server/test/single-definition/*.test.ts`
text-scans four roots and fails the build when a second copy appears. If you find yourself
keeping two lists in agreement by hand, that is the defect.

**Tests should measure behaviour, not the spelling of an implementation.** A test that
asserts a config file *contains a particular string* breaks when the rule is strengthened;
one that asks whether the tool would actually do the thing does not.

**Every file opens with a comment explaining its reasoning** — why this shape, what was
tried, what would break. That is deliberate, and it is why there are no per-file licence
headers: boilerplate on top would compete with the thing the reader came for. Match the
density of the file you are editing.

**Do not edit the shared ledgers in a feature pull request.** Existing files under
`docs/superpowers/programs/` and `docs/superpowers/plans/` belong to the coordinator's `ledger/<programme>`
pull request. Add a new note, `docs/superpowers/programs/<programme>/<task-or-pr>.md`, and the coordinator folds it
in. `.github/ci/ledger-guard.mjs` checks it; a `Ledger-Edit: <D-TBD reason>` trailer on the head commit is the escape
(a trailer on an earlier commit does not count). A new file under `docs/superpowers/specs/` or `docs/superpowers/plans/`
takes the repo's review judge's layout, a dated spec (`YYYY-MM-DD-<slug>-design.md`, or its `-design.promise-ids.json`)
or plan (`YYYY-MM-DD-<slug>.md`) directly in that directory; the guard's layout arm refuses anything else, with no
escape (D-8719). A spec's images, mockup pages and other non-spec files go under
`docs/design/<spec file name less its extension>/` (for example `docs/design/2026-11-16-programme-work-map/`), and
the spec links to them by relative path; files already on `main` stay where they are.

**`D-N` markers in comments are the deviation ledger** — a global, monotonic record of
decisions and the measurements behind them. Read them as history; don't delete them. If
you add one, you are ISSUED numbers by the allocator (`POST /api/ledger/deviations`),
and **allocate and define in the same act** — the gap between asking for a number and
writing it down is where two branches come to hold the same one.

Two branches allocating in parallel has forced a renumber more than once, so it is checked
rather than remembered:

```bash
git fetch origin main
cd server && ./node_modules/.bin/vitest run test/deviation-refs.test.ts
```

That suite compares this branch's ledger entries against `origin/main`'s **without merging
either into the other**, and reds if any allocator-era number is defined in two different
plans. It measures whatever `origin/main` your checkout has fetched — hence the `git fetch`
first — and it goes red on a base it cannot resolve rather than quietly passing, so a
shallow clone reports a problem instead of a clean bill. CI runs it on every PR.

**Don't collapse two conditions a caller handles differently into one value.** "Absent"
and "unreadable" are not the same answer; a function that returns `null` for both has
thrown away the distinction its caller needed. This is treated as a defect, not a style
preference.

## What to expect from review

Small, focused PRs get read quickly. Large mechanical sweeps are fine but say so in the
description, and keep the mechanical part separate from the judgement part.

`main` is protected: every change lands by pull request, and there are no direct pushes —
including by the maintainer. A pull request needs one approving review; the maintainers
can merge their own through the ruleset's admin bypass.

CI runs the agent and PWA suites and a PWA build in full on every pull request. The
server suite runs only the tests the change can affect, as chosen from a traced
dependency map, plus a fixed set that always runs. A change to the pipeline, a
manifest or a lockfile runs the whole server suite. The whole suite also runs daily
on `main` and before any promotion to `stable`, so a green pull request proves its
selection, not the whole suite. Fork PRs run with a read-only token and no
repository secrets. A fork PR's workflow runs wait
for a maintainer to approve them the first time you contribute — that is GitHub's gate,
not a judgement about your patch.

Found a security problem? Do not open an issue — see [`SECURITY.md`](SECURITY.md).

## Licence

By contributing you agree that your contributions are licensed under the **AGPL-3.0-only**, the
same licence as the project. See [`LICENSE`](LICENSE).
