// installTreeFixture.ts — the ONE definition of the `ccrc install` fixture
// tree, shared by `ccrc-install-*.test.ts` and `ccrc-install-graphify.test.ts`.
//
// Both suites used to carry their own copy of `TREE_FILES` / `TREE_STUBS` /
// `installFixtureTree`, each citing the other's header as the reason: a
// `.test.ts` file registers `describe`/`it` blocks as a SIDE EFFECT of being
// imported, so importing one sibling test file from another to reuse its
// helpers would register that whole suite a second time. That reasoning
// still holds — it just argues for a THIRD file with no `describe` in it,
// not for two copies. This file is that third file: it imports nothing from
// vitest and registers no tests, so both suites can import it directly. Its
// non-`node:` imports are `containedTools.ts` (itself `node:*` only), for
// `keepDigestEnv`, and `swFixtures.ts` (no imports at all), for the bundle's
// `sw.js`; it never imports `ccrcContainment.ts`, which reaches vitest.
//
// The cost of the two-copy shape was real: an edit to one `TREE_FILES` that
// missed the other broke 34 tests in the file nobody touched. This module
// makes that a structural impossibility rather than a discipline.
import {
  copyFileSync, cpSync, mkdirSync, statSync, chmodSync, writeFileSync, symlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import path, { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// The first non-`node:` import, and it imports only `node:*` itself — which is what keeps this file vitest-free
// (wave 9 R9-F8). It may never import `ccrcContainment.ts`, which reaches vitest through `ccdWsHelpers.ts`.
import { CONTAINED_TOOLS, plantPoison } from './containedTools.js';
// The second, and it imports nothing at all (Docs W4): the PWA bundle's one fixture worker, so the closing doctor's
// `docs-sw` check reads the same text `ccrc-doctorFixture.ts`'s `healthy()` plants.
import { swJs } from './swFixtures.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');

/** Every path the fixture tree is built from, repo-relative. Tasks 8-9 add
 *  lines here (the unit files) as the steps that read them land.
 *
 *  A DIRECTORY entry is copied whole; every other entry is one file. The
 *  recursive branch exists because `deploy/systemd/` is four drop-ins under
 *  three directories and listing them one by one is a fixture that goes stale
 *  the moment a fifth lands (Task 6 review, Minor 5). */
export const TREE_FILES = [
  // The four executables that ship in `ccd/` and resolve each other through
  // `CCRC_HERE`: `ccrc` itself, plus the check table, the wrapper-shape
  // contract and `ccrc-adopt`. Absent siblings are not a smaller fixture —
  // `cmd_doctor` and `cmd_wrappers` refuse by name when one is missing, so the
  // doctor tail (Task 8) would fail for a fixture reason.
  'ccd/ccrc',
  // D-1160: the sweep's shipped default noise list. `_inst_graph_noise`
  // refuses a tree without it, which is the point — a placed tree missing it
  // would leave the box refusing builds over ccrc's own artifacts.
  'ccd/graph-noise.default.list',
  'ccd/ccrc-doctor-checks',
  'ccd/ccrc-wrapper-shape',
  'ccd/ccrc-adopt',
  // D-7298: the `ccrc test` wrapper, which doctor's closing `test-slice` check asks for the slice and
  // the queue (`$CCRC_HERE/ccrc-test --status`). A real tree has it: `_inst_tree` rsyncs `ccd/` whole.
  'ccd/ccrc-test',
  // `ccrc setup`'s body (wave 9): `ccrc` execs it from beside itself. A real tree has it: `ccd/` is rsynced whole.
  'ccd/ccrc-setup',
  // `ccrc sizing`'s body (wave 3, D-9467): `ccrc` execs it from beside itself, as it does `ccrc-setup`.
  'ccd/ccrc-sizing',
  // D-7354, D-7360: the graph resolver, which `ccrc install`/`update` (the sweep units' renderers and the store's
  // creation) and `ccrc uninstall` (the marked store) source from beside ccrc. A real tree has it: `ccd/` is rsynced whole.
  'ccd/graph-resolve',
  // D-7353: the engine wrapper, which doctor's closing graphify check runs as `graph-build --probe` from beside
  // ccrc (`$CCRC_HERE/graph-build`) and FAILs by name when absent. A real tree has it: `ccd/` is rsynced whole.
  'ccd/graph-build',
  // The GPT lane's five common executables, COPIED from the repository: the
  // two `.py` files (Plan 2a, placed since Plan 2b-1), and the runtime builder
  // and launcher. Plan 2b-2 wrote each of those two unplaced, then added both
  // here in the commit that made `_inst_bins` place them: an entry joins this
  // list NO EARLIER than the commit that writes its source. `_inst_bins`
  // places all five, so a tree missing any one fails an install for a fixture
  // reason rather than a real one. NEVER stubbed: a stub once hid a placement
  // that dies on a real tree (D-3165), the class `install-census.test.ts`'s
  // tracked-source case reds on. The launcher is `ccrc-codex`, not `ccgpt`
  // (D-3478). The auth library `ccgpt-auth.py` (codex bridge Stage 1, Task 5)
  // joined in the commit that placed it, first, as `_inst_bins` orders it.
  'ccd/ccgpt-auth.py',
  'ccd/ccgpt-proxy.py',
  'ccd/ccgpt-usage.py',
  'ccd/ccgpt-runtime',
  'ccd/ccrc-codex',
  // The codex bridge's package (codex bridge Stage 2, Task 9), which the shim's
  // direct entry imports from the installed TREE (CCGPT_BRIDGE_DIR, the tree's
  // `ccd/codexbridge`), never from `~/.local/bin`: no installer places it, so
  // it rides the tree and nothing else. A DIRECTORY entry, copied whole, so
  // every `ccd/codexbridge/*.py` is in the fixture tree, a module added later
  // included.
  'ccd/codexbridge',
  // The generators, reached as `$CCRC_HERE/../deploy/<name>.mjs` — the same
  // "one directory up from this script" resolution `cmd_wrappers` uses, true
  // in a checkout and at `~/ccrc/deploy` on a deployed box.
  'deploy/gen-accounts.mjs',
  'deploy/gen-wrappers.mjs',
  // The third module reached that way, and it is here because the install now
  // ENDS with doctor: `_check_accounts` runs `node
  // "$CCRC_HERE/../deploy/account-op.mjs" doctor …`, and a placed tree without
  // it makes that check WARN on a box these suites assert has zero warnings. A
  // real box has it — `_inst_tree`'s rsync copies `$src/deploy` and
  // `$src/shared` whole — so its absence here is a property of this list
  // rather than of an installed box. Its two imports, `shared/roster-json.mjs`
  // and `shared/base-url.mjs`, are both in this list too.
  'deploy/account-op.mjs',
  // Plan 3a Task 10: the model-registry op, the two modules it imports at
  // load, the probe it runs and the template `ccrc models litellm` renders,
  // so the PLACED launcher can run `ccrc models refresh --all` the way
  // `ccrc-models.service` runs it (`ExecStart=%h/.local/bin/ccrc models
  // refresh --all`). Without the two imports every models verb dies with
  // ERR_MODULE_NOT_FOUND. Copied, never stubbed, for the GPT lane's reason above.
  'ccd/ccrc-models-probe',
  'deploy/models-op.mjs',
  // The Anthropic arm of the models op (model-class Anthropic arm A2): `deploy/models-op.mjs` imports it at load, so a
  // placed tree without it fails every models verb with ERR_MODULE_NOT_FOUND.
  'deploy/models-anthropic.mjs',
  'deploy/litellm-config.template.yaml',
  'shared/modelenv.mjs',
  'shared/litellm.mjs',
  // The auto-advance plan's pure rules (Codex arm, Task 3): `deploy/models-op.mjs` imports them at load, so a
  // placed tree without this file fails every models verb with ERR_MODULE_NOT_FOUND.
  'shared/model-advance.mjs',
  // The Anthropic arm's pure rules (model-class Anthropic arm A2): `deploy/models-op.mjs` imports them at load too.
  'shared/model-aliases.mjs',
  'shared/model-suggest.mjs',
  // The sizing op (effortless install wave 2): `_inst_sizing` runs `deploy/sizing-op.mjs write` from the placed tree,
  // and the op imports the decider at load, so a tree without either fails the step for a fixture reason.
  'deploy/sizing-op.mjs',
  'shared/sizing.mjs',
  // The roster SEED `_inst_roster` places on a box that has none. The
  // realistic "the operator already has a roster" fixture is no repo file any
  // more — the shipped five-account migration roster left the tree with the
  // stage-5 de-brand (spec §5, D-202) — so FIVE_ACCOUNT_ROSTER (in
  // `ccrc-install-*.test.ts`) serialises `DEFAULT_TEST_ROSTER` instead: a roster
  // with `claude-b` in it, so "generated FROM the installed roster" stays
  // provable rather than merely plausible.
  'deploy/accounts.default.json',
  // defaults-1 (effortless install wave 6): `_inst_env` renders a fresh ccrc.env's commented defaults from the example,
  // through the library ccd/ccrc sources from its own tree; without both it writes the live lines alone and says so.
  'deploy/ccrc.env.example',
  'ccd/lib/ccrc-install-defaults.sh',
  // `gen-accounts.mjs` imports the first three; `gen-wrappers.mjs` imports
  // `wrapper.mjs` and two of the same three. `generate.mjs` also imports
  // `shared/models.mjs` (routing slice 1, `SUBAGENT_CLASSES`) — so the set
  // below is the complete TRANSITIVE closure, not just the direct imports of
  // the two generators — and `the fixture tree is the one the generator
  // needs` proves it by running the generator inside the fixture rather than
  // by re-reading the imports here.
  'shared/generate.mjs',
  'shared/models.mjs',
  'shared/mark.mjs',
  // `shared/base-url.mjs` joined this list in the wave that gave
  // `shared/roster-json.mjs` its first import: the endpoint gate is IMPORTED
  // rather than hand-copied (D-1854's split-verdict argument), so a fixture
  // tree missing it fails the generator's first spawn with
  // `ERR_MODULE_NOT_FOUND`, not a lint warning. It came back at the
  // account-pools merge (D-2599), which replaced both suites' own copies of
  // this list with this shared one and took the entries only they carried with
  // it — 120 tests red, reported as an ESM resolve error with no mention of a
  // fixture. When a conflict's other side is EMPTY, diff the deleted block.
  'shared/base-url.mjs',
  'shared/roster-json.mjs',
  'shared/wrapper.mjs',
  // The docs redactor's two files (D-7077, OA-C11 (a)): their reader is ccd's pair installer
  // (`ccd/ccd-entry-install.py`), which publishes both beside ccd's body and pins their digests, and refuses a tree
  // without them, so every install fixture built on this list needs them.
  'shared/redact.mjs',
  'shared/redact-cli.mjs',
  // ccrc history's policy ring (`ccd/history/lib.mjs`, copied whole with `ccd/history`) imports the run-id grammar from here
  // (W4 addendum P10, the shared arm); a placed tree without it fails `status --json` at load, and doctor's history check with it.
  'shared/workflow-ids.mjs',
  // The weekly quiz runner (run 3212): `ccd-quiz-weekly.service` runs it as `%h/ccrc/deploy/history-quiz-unattended.mjs`, so the
  // versioned audit's unit row needs it in the placed tree.
  'deploy/history-quiz-unattended.mjs',
  // The node floor doctor reads out of the shipped `package.json`, for BOTH
  // box roles (`_check_node` looks for the server's, then the agent's). The
  // doctor tail arrives in Task 8; the files are cheap and their absence would
  // make that task's first run fail for a fixture reason.
  'server/package.json',
  'agent/package.json',
  // ── Task 7: what `_inst_bins` and `_inst_files` place ──────────────────
  // `ccd` itself is 570 KB and is copied whole rather than stubbed, because
  // the assertion it serves ("`~/.local/bin/ccd` is a byte copy of the tree's
  // ccd") is satisfied by any two identical stubs — while the things that
  // actually go wrong are installing a symlink, a truncated copy, or the
  // wrong file, all of which a real payload catches and a 12-byte one does
  // not.
  'ccd/ccd',
  // ccd's direct-entry PAIR (D-3696): the launcher TEMPLATE `_inst_bins`
  // renders onto PATH and the program that renders, self-tests and publishes
  // the pair. COPIED, never stubbed — an install test must render the real
  // template through the real publisher.
  'ccd/ccd-entry.py',
  'ccd/ccd-entry-install.py',
  // The library the body pins and loads (D-6913): the publisher reads it from the tree and refuses a tree
  // without it, or with one the body does not pin, so it is COPIED beside the body it belongs to.
  'ccd/lib/disk-retention.sh',
  // Its second library (D-7463), the train proof: read, pinned and published exactly as the first.
  'ccd/lib/train-proof.sh',
  // Its third library (wave 5), the delegation lease: read, pinned and published exactly as the others.
  'ccd/lib/delegation-lease.sh',
  // Its fourth library (the Overlord's pool set): read, pinned and published exactly as the others.
  'ccd/lib/pool-set.sh',
  // Its fifth library (the Overlord's ccd arms): read, pinned and published exactly as the others.
  'ccd/lib/long-lived.sh',
  'ccd/lib/door.sh',
  // Its seventh library (the model-class Anthropic arm): read, pinned and published exactly as the others.
  'ccd/lib/model-aliases.sh',
  // Its eighth library (effortless install wave 5), the private Node: ccd pins and loads it as the others, and ccd/ccrc
  // loads it at the top for `_pn_resolve` and the install's helpers. The shim `_inst_bins` places and the pin the
  // install reads ride with it.
  'ccd/lib/private-node.sh',
  // The update's asset picker and the install's bundle decision (effortless install wave 6): ccd/ccrc sources it at the top.
  'ccd/lib/ccrc-install-bundle.sh',
  'ccd/ccrc-node',
  'deploy/node-pin.conf',
  // The door program (plan question 2): read with `read_regular`, pinned (`__CCD_DOOR_SHA256`) and published beside the body by the same installer.
  'ccd/door-process.mjs',
  'ccd/ccd-cap-scopes',
  // graphify Task 10: the sweep executable `_inst_bins` ships alongside the
  // other two, unconditionally (mirrors the `ccd-cap-scopes` line — only the
  // UNIT and its ENABLE are role-gated, per `_inst_units`/`_inst_enable`).
  'ccd/ccd-graph-sweep',
  // The account-health probe (spec 2026-09-07 §A): `_inst_bins` ships it beside
  // the sweep, on the same gate — not Darwin, every role.
  'ccd/ccd-account-health',
  // spec 2026-09-07 §C: the telemetry keepalive `_inst_bins` ships beside
  // the other two on the non-Darwin arm. Only its UNIT and its ENABLE are
  // role-gated, per `_inst_units`/`_inst_enable`. NB fixture INPUT only — the
  // assertions that make this land are in the two suites, not here.
  'ccd/ccd-telemetry-keepalive',
  // Routing slice 0 Task 7: the usage-accounting sweep's runner and its
  // scanner, shipped beside the other three on the non-Darwin arm. Two files,
  // not one — the runner is a thin bash driver, the scanner is the Python
  // engine Task 6 landed, and `_inst_bins` places both under this name each.
  'ccd/ccd-usage-sweep',
  'ccd/ccd-usage-sweep.py',
  // The per-uid temp-dir reaper, shipped by `_inst_bins` on the same
  // non-Darwin, every-ROLE arm; without it `_inst_atomic` dies naming a source
  // the fixture tree does not carry.
  'ccd/ccd-tmp-sweep',
  // history spec 2026-10-05 §9.5: the history sweep's shim, placed by
  // `_inst_bins` on the non-Darwin arm for every role but server; without it
  // `_inst_atomic` dies naming a source the tree does not carry. And the
  // directory its `exec node` and doctor's `status --json` read, copied whole.
  'ccd/ccd-history-sweep',
  'ccd/history',
  // `ccrc-api` (wave 17, D-5313), placed by `_inst_bins` on both arms for every
  // role but server; without it `_inst_atomic` dies naming a source the tree
  // does not carry.
  'ccd/ccrc-api',
  // The second names' one decider (rebrand phase 3 PR B), which `_inst_bins` runs last; without it the step degrades.
  'ccd/ccrc-second-names',
  // The pane-scope sweep (session-continuity wave 4), shipped by `_inst_bins` on
  // the same non-Darwin, every-ROLE arm as the reaper above.
  'ccd/ccd-scope-sweep',
  // The read-only conflict radar (landing order wave 3b), placed by `_inst_bins` on the same non-Darwin, every-ROLE arm.
  'ccd/ccd-land-probe',
  // Test box TB11 (D-7413): the durations fetch, placed by `_inst_bins` on the radar's non-Darwin, every-ROLE arm.
  'ccd/ccd-testbox-times',
  // D-7857: the carry dedupe sweep, placed by `_inst_bins` on the radar's non-Darwin, every-ROLE arm.
  'ccd/ccd-carry-dedupe-sweep',
  // D-5241: the tool-child priority's shell prefix, placed by `_inst_bins` on
  // the same non-Darwin, every-ROLE arm as the sweep above.
  'ccd/ccd-tool-adj',
  // account-pool-membership wave 1, Task 4 fix round 1 (F1): the leased-
  // projection puller, shipped by `_inst_bins` on the same non-Darwin, every-
  // ROLE arm as the four above. Without this row `_inst_atomic` dies naming a
  // source the tree does not carry and EVERY Linux describe in the install
  // suite goes red for a fixture reason (measured: 72 of them).
  'ccd/ccd-pool-sync',
  // programme wave 4 (design 2026-09-20 §9): the update-intent puller,
  // shipped by `_inst_bins` on the same non-Darwin, every-ROLE arm. Without
  // this row `_inst_atomic` dies naming a source the tree does not carry, and
  // every Linux describe in the install suite goes red for a fixture reason.
  'ccd/ccd-update-sync',
  // The account-connection helper `ccd account-pane` execs. `_inst_bins`
  // places it on BOTH platform arms — it is neither cgroup- nor timer-bound —
  // so unlike the four above it, a Darwin install expects it on PATH too.
  'ccd/ccd-account-auth',
  // The compaction card's helper (compaction-card spec §2). `_inst_files`
  // places it beside the hook and BEFORE it, so the tree has to carry it or
  // `_inst_atomic` dies naming the missing source and every describe here goes
  // red for a fixture reason.
  'ccd/compact-card.mjs',
  // The launch profiles ccd renders at a profile-naming spawn (Overlord W1a); `_inst_files` places it under `.cc-sessions/lib`.
  'ccd/lib/launch-profiles.json',
  // The ccrc package's one definition (Kit W2); `_inst_kit_ccrc` reads it from the placed tree and refuses without it.
  'ccd/lib/kit-ccrc.json',
  // The package's program it names under `bin` (Kit W4, Task 11): `_inst_kit_ccrc` copies it into the package and refuses without it.
  'ccd/kit/ccrc-mcp.mjs',
  // The Overlord's constitution (W1 sandbox); `_inst_files` places it under `.cc-sessions/lib`.
  'ccd/lib/overlord-constitution.md',
  // The transcript reader ccd and the doctor load with `jq -L` (ARCH-65); `_inst_files` places it under `.cc-sessions/lib`.
  'ccd/lib/transcript.jq',
  // The roster card's one builder (D4, R-5a, D-8201); `_inst_files` places it beside the reader above.
  'ccd/lib/roster-card.jq',
  'ccd/lib/mail-hold.jq',
  // `ccd carry-dedupe`'s program (#317); `_inst_files` places it beside the reader above.
  'ccd/lib/carry-dedupe.py',
  // the in-flight manifest's program (session-continuity 6b); placed beside it.
  'ccd/lib/inflight-manifest.py',
  // The settings reader the ccd-* sweeps source (wave 29): `_inst_bins` places it under ~/.local/libexec/ccrc on every
  // OS and role, so a tree without it dies in `_inst_atomic` naming the missing source.
  'ccd/lib/ccrc-settings.sh',
  // The approval verifier (coordinator-first routing, plan Task 14, D-5297): `_inst_files` places it beside the hook
  // and before it, as the card's helper above, so a tree without it dies the same way.
  'ccd/approval-verify.mjs',
  'ccd/session-hook.sh',
  'ccd/install-session-hooks.sh',
  'ccd/tmux.conf',
  'ccd/statusline-command.sh',
  'deploy/notify.sh',
  // The first DIRECTORY entry. Nothing in Task 7 reads it — `_inst_tree`
  // copies it as part of `deploy/`, and Task 8's `_inst_units` installs the
  // drop-ins out of it. It is here now so the recursive branch above ships
  // with a user rather than as untested fixture machinery.
  'deploy/systemd',
  // ── Task 8: the two unit files that do NOT live under `deploy/systemd/`,
  // and the script `_inst_enable` runs after the service is started. The
  // supervisor unit ships in `ccd/` beside the script that instantiates it;
  // `ccrc.service` ships at the top of `deploy/`. `verify-service.sh` is
  // reached as `$CCRC_HERE/../deploy/verify-service.sh`, so it has to be in
  // the tree the verb is RUN from and not merely in the one it places.
  'deploy/ccrc.service',
  'ccd/claude-session@.service',
  'deploy/verify-service.sh',
  // ── Stage 4 Task 5: the agent's unit, which `--role fleet` installs and
  // every other role still refuses (its REQUIRED EnvironmentFile is the
  // reasoned exclusion — the role gate replaced the blanket refusal).
  'deploy/ccrc-agent.service',
  // ── Stage 3a Task 9: the passphrase hasher. This install writes NO
  // passphrase (the seed-once doctrine applied to a credential, and the
  // `curl … | bash` stdin hazard `cmd_passwd`'s tty refusal exists for), but
  // the run ENDS with doctor, whose `auth` check reaches this file through
  // `$CCRC_HERE/../deploy/` to measure what is (not) there. Without it in the
  // tree, that check would report a bug in ccrc on every fixture box.
  'deploy/gen-auth-hash.mjs',
  // ── The five SKILL TREES and their five installers (worker-skill Task 4,
  // reviewer-skill Task 10). `_inst_skills` places each tree into
  // `~/.cc-sessions/` and then RUNS the installer it just placed beside it,
  // so all eight are read out of the tree this fixture builds. They are
  // DIRECTORY entries for the same reason `deploy/systemd` is: the
  // coordinator skill is a SKILL.md plus a `references/` directory whose
  // contents its own installer refuses to run without, and a hand-listed
  // fixture would go stale the moment a fourth reference lands.
  'ccd/coordinator-skill',
  'ccd/worker-skill',
  'ccd/reviewer-skill',
  'ccd/history-skill',
  'ccd/linear-skill',
  // The Overlord's skill tree and its staging installer (Overlord W1): `_inst_skills` runs that installer out of this
  // tree, and it stages the tree once at `~/.cc-sessions/overlord-skill`, in no account home.
  'ccd/overlord-skill',
  'ccd/install-overlord-skill.sh',
  'ccd/install-coordinator-skill.sh',
  'ccd/install-worker-skill.sh',
  'ccd/install-reviewer-skill.sh',
  'ccd/install-history-skill.sh',
  'ccd/install-linear-skill.sh',
  // graphify Task 3: `_inst_graphify_skill` stages this beside the other three
  // installers, through the same `_inst_atomic`. It ships alone — no
  // `ccd/graphify-skill` tree — because its SRC is assembled from the
  // installed package at run time, never vendored (spec §B).
  'ccd/install-graphify-skill.sh',
  // Effortless install wave 6: the engine's venv builds in the background. The library decides (sourced by ccd/ccrc),
  // the script is the job `_inst_graphify_bg` starts from the placed tree.
  'ccd/lib/ccrc-graphify-engine.sh',
  'ccd/graphify-engine-build.sh',
];

/** The three BUILD ARTIFACTS `_inst_tree` refuses to place a tree without.
 *  They are build output, not repository files, so the fixture WRITES them
 *  instead of copying them — and it writes placeholders, because the step
 *  measures that the path EXISTS (a box cannot run a server or agent it
 *  never built) and a real bundle would make every test that builds a
 *  fixture tree slower for nothing. The tests that want the refusal delete
 *  one. */
export const TREE_STUBS: Record<string, string> = {
  'server/dist/server/src/index.js': '// fixture: stands in for the built server\n',
  'server/dist-pwa/index.html': '<!doctype html><title>fixture PWA</title>\n',
  // Docs W4: the service worker the bundle ships. The closing doctor's `docs-sw` FAILs a tree without one, so every
  // fixture that ends in `ccrc doctor` places it; `swJs()` is the default-denylist text a build emits.
  'server/dist-pwa/sw.js': swJs(),
  // D-1159: the agent entry point `ccrc-agent.service` runs. Present for the
  // same reason the two above are — a fleet box cannot run an agent it never
  // built — and deleted by the one test that wants that refusal.
  'agent/dist/agent/src/index.js': '// fixture: stands in for the built agent\n',
};

/** Builds a fixture tree out of `TREE_FILES` + `TREE_STUBS`, preserving each
 *  file's mode (the `ccd/` scripts are 0755 in the repository and one of them
 *  is `exec`d by `cmd_adopt`). `sub` is the directory under `$HOME` it lands
 *  in: `checkout` for the ordinary case, `ccrc` for the one test that runs the
 *  verb from the tree it would otherwise be copying onto itself. Returns the
 *  tree root. */
export function installFixtureTree(home: string, sub = 'checkout'): string {
  const root = join(home, sub);
  for (const rel of TREE_FILES) {
    const src = join(REPO, rel);
    const dest = join(root, rel);
    mkdirSync(dirname(dest), { recursive: true });
    if (statSync(src).isDirectory()) { cpSync(src, dest, { recursive: true }); continue; }
    copyFileSync(src, dest);
    chmodSync(dest, statSync(src).mode & 0o777);
  }
  for (const [rel, body] of Object.entries(TREE_STUBS)) {
    const dest = join(root, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, body);
  }
  return root;
}

/** keepDigest's env (wave 9 R9-F8, D-3820): the real `ccd/ccrc` is sourced here, so nothing real may resolve. Its
 *  poisons live in `<home>/.keep-digest-poison-bin` — INSIDE the fixture HOME, so `assertNoRealTool` (which passes only
 *  a realpath under home) passes and the dir goes when the mkTmp home goes; OUTSIDE `~/.local/bin`, so
 *  `adoptPlantedSystemd` and the exact listings of that dir never read it. Create-if-absent, on every call. PATH keeps
 *  the parent's PATH after it, so `bash`, `sha256sum`/`shasum` and `find` resolve as they do today (a narrowed PATH
 *  would hand macOS's /bin/bash 3.2 — M1's lesson). No process-exit cleanup: the agent suite measured
 *  `process.on('exit')` as insufficient under vitest's forks pool (agent/test/contain-path.setup.ts). */
export function keepDigestEnv(home: string): NodeJS.ProcessEnv {
  const bin = join(home, '.keep-digest-poison-bin');
  mkdirSync(bin, { recursive: true });
  for (const n of CONTAINED_TOOLS) plantPoison(bin, n);
  return {
    HOME: home, PATH: `${bin}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
    XDG_RUNTIME_DIR: join(home, 'no-runtime-dir'), DBUS_SESSION_BUS_ADDRESS: `unix:path=${join(home, 'no-bus')}`,
  };
}

/** Record `root`'s digest the way the SHIPPED code does (D-3465): source the
 *  checkout's `ccd/ccrc` (its dispatch is guarded by `BASH_SOURCE[0] == $0`, so
 *  sourcing runs nothing) in a fixture-HOME shell and call its own
 *  `_ver_digest_write` — never a second implementation of the recipe in TS.
 *  A test that changes a kept version's tree AFTER planting it calls this
 *  again, so the change is part of what "kept" describes; a test that wants a
 *  write-through leaves it out. Throws when the shipped helper refuses. */
export function keepDigest(root: string, home: string): void {
  const r = spawnSync('bash', ['-c', '. "$1"; _ver_digest_write "$2" || { echo "$VER_WHY" >&2; exit 1; }',
    'keep-digest', join(REPO, 'ccd', 'ccrc'), root],
  { env: keepDigestEnv(home), encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`keepDigest(${root}) failed: ${r.stderr}`);
}

/** A W6 box's version directory (W6 Task 2): the fixture tree placed at
 *  `<home>/ccrc-versions/<name>`, the shape `_inst_tree` leaves behind.
 *
 *  `complete` (default true) writes the two files a version keeps at its root
 *  once an install completed from it — `.ccrc-stamp.json`, a stamp
 *  `_box_build_fields` accepts (`sha` default forty `a`s, `ref` main, a fixed
 *  `builtAt`, `dirty: false`, and `version` only when given), and
 *  `.ccrc-installed`, one line naming that sha. Without them the version is
 *  incomplete, which is what a placement that died leaves.
 *
 *  `digest` (default true, and only when `complete`) also records the tree's
 *  digest through the shipped helper (`keepDigest`) — a version "kept" before
 *  digests existed is `digest: false`. It is written AFTER the tree is
 *  planted and BEFORE `link`, so a caller that edits the tree afterwards must
 *  call `keepDigest` again.
 *
 *  `link` (default true) points `<home>/ccrc` at it with an ABSOLUTE target,
 *  the value `_plat_ln_swap` writes and `_ver_layout` reads back.
 *
 *  Returns the version root. The one helper later W6 tasks plant a
 *  versioned box with. */
export function installVersionedTree(
  home: string, name: string,
  opts: { link?: boolean; complete?: boolean; digest?: boolean; stamp?: { sha: string; version?: string } } = {},
): string {
  const root = installFixtureTree(home, join('ccrc-versions', name));
  if (opts.complete ?? true) {
    const sha = opts.stamp?.sha ?? 'a'.repeat(40);
    const version = opts.stamp?.version;
    const stamp = {
      sha, ref: 'main', builtAt: '2026-09-23T00:00:00Z', dirty: false,
      ...(version === undefined ? {} : { version }),
    };
    writeFileSync(join(root, '.ccrc-stamp.json'), `${JSON.stringify(stamp)}\n`);
    if (opts.digest ?? true) keepDigest(root, home);
    writeFileSync(join(root, '.ccrc-installed'), `${sha}\n`);
  }
  if (opts.link ?? true) symlinkSync(root, join(home, 'ccrc'));
  return root;
}

/** THE rsync recorder (wave 9 M6, D-3811): logs the argv of every call ccrc MAKES, then execs the real binary. A call
 *  whose first argument is `--server` is the rsync implementation's OWN re-exec — openrsync, macOS's /usr/bin/rsync,
 *  forks `rsync --server …` by PATH lookup for a local copy and so reaches this file a second time; samba rsync on
 *  Linux copies in-process and never does — so it is handed straight on and not logged. One spelling, imported by
 *  ccrc-install, ccrc-update and ccrc-install-graphify. */
export function rsyncRecorder(realRsync: string): string {
  return `#!/bin/sh\ncase "$1" in --server) exec ${realRsync} "$@" ;; esac\n`
    + `printf '%s\\n' "$*" >> "$HOME/rsync-argv"\nexec ${realRsync} "$@"\n`;
}

/** A `node` that measures the large box (125 GiB, 16 cores, 8 GiB of swap) for `deploy/sizing-op.mjs` alone, so a case sees
 *  the two test-slice keys derived and the session slice at 88G on a runner too small to derive them (sizing-4). Every
 *  other call goes to the `node` on PATH, which the update fixture fronts for its verifier seam. The op reads `totalmem`,
 *  `cpus`, `availableParallelism` and /proc/meminfo; the preload replaces them and re-syncs the ESM exports. Throws when
 *  the faked machine does not derive the test cap, so no case relies on a fake that did not take. */
export function fakeMachineNode(home: string): string {
  const preload = join(home, 'fake-machine.mjs');
  writeFileSync(preload, [
    "import os from 'node:os';",
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'os.totalmem = () => 125 * 2 ** 30;',
    'os.cpus = () => Array.from({ length: 16 }, () => ({}));',
    'os.availableParallelism = () => 16;',
    'const real = fs.readFileSync;',
    "fs.readFileSync = (p, ...a) => (p === '/proc/meminfo' ? 'SwapTotal:       8388608 kB\\n' : real(p, ...a));",
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  const node = join(home, 'fake-node');
  writeFileSync(node, `#!/usr/bin/env bash\ncase "\${1:-}" in */deploy/sizing-op.mjs) exec '${process.execPath}' --import '${pathToFileURL(preload).href}' "$@" ;; esac\nexec node "$@"\n`, { mode: 0o755 });
  const r = spawnSync(node, [join(REPO, 'deploy', 'sizing-op.mjs'), 'derive', '--json'], { encoding: 'utf8' });
  if (!/"CCRC_TEST_SLICE_MEMORY_MAX":\{"value":"21G"/.test(r.stdout)) {
    throw new Error(`the faked machine does not derive the test cap: ${r.stderr}`);
  }
  return node;
}
