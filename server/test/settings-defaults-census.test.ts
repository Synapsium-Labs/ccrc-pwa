// Effortless install wave 6, defaults-1. THE OPERATOR'S RULING (2026-12-07): "Every setting ccrc reads should be created by
// install with default values; nothing should depend on a file a person has to create by hand."
//
// THE CENSUS. One row per file a ccrc component reads under `~/.ccrc/` or the session registry (`~/.cc-sessions/`, `$REG`),
// keyed by its name there, each with a CLASS, its readers, what absence means today and who writes it:
//   template          a settings file a person edits; install must write it, commented, with its defaults
//   opt-in            absence is a fact its readers rely on (`sized.env`, `setup.json`, `exposure.env`): never templated
//   switch            an operator marker whose presence is the setting; absence is the default: never templated
//   state             ccrc writes it itself (a record, a lock, a log, a generated file, a directory of them)
//   secret            a token or key: never templated, only its absence handled
//   operator-machine  read on the operator's own machine, not on the box
// `installs` is MEASURED, not believed: case I runs a fresh `ccrc install` (role both) and `ccrc install --role server` on
// fixture boxes and reds when any row's file is there and the row says no, or the reverse, and when install leaves a file
// in `~/.ccrc` that no row names. A `template` row must be written for every role in its `roles`, unless it carries
// `owed`: the reason it is not yet, and the pinned OWED list below reds when that set moves either way.
//
// WHAT THE TEXT SCAN FINDS (case S), on code lines only (a bash line whose first non-blank is `#`, a TS line opening with
// `//`, `*` or `/*`, dropped) of every tracked file under ccd/, deploy/, server/src, agent/src and shared but data files:
// `~/.ccrc/<name>`, `$HOME/.ccrc/<name>`, `${HOME}/.ccrc/<name>`, `home)/.ccrc/<name>`, `'.ccrc', '<name>'`; and, in the bash
// and Python files, `$REG/<name>` and `${REG}/<name>`. Every name found must be a row, and every row but those marked
// `scanned: false` must still be found, so a new reader's file is classed before it lands.
// WHAT IT DOES NOT CATCH, named so no reader takes this file for more: a name joined to a directory held in a variable
// (`join(ccrcDir, X_FILE)`, `"$dir/$name"`), so the server's own `$REG` markers (classed by shared/switches.ts and the
// single-definition census) and its `cfg.ccrcDir` files are rows only where added by hand (`scanned: false`); a path
// spelled in a comment alone; a path a test box or the agent reads under another root (`/etc/ccrc-testbox`, the projects
// root); files below the first level (`~/.ccrc/landing/<project>/…`), which are their directory's row; and the fleet
// role's install (`--role fleet` prompts on a terminal for the agent's server URL and token; ccrc-install-role.test.ts
// measures it), so `agent.env`'s fleet write is not re-measured here.
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshBox, runInstall, dotCcrc, read, installBudgetMs, type Result } from './ccrc-installFixture.js';
import { ccrcSettingsNames } from './ccrcSettingsLine.js';
import { itLinux } from './platformFixtures.js';
import { SWITCHES, type SwitchName } from '../../shared/switches.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
type Cls = 'template' | 'opt-in' | 'switch' | 'state' | 'secret' | 'operator-machine';
type Role = 'both' | 'server' | 'fleet';
interface Row {
  cls: Cls;
  /** The reader(s): file, and function where one names it. */
  readers: string;
  /** What absence means today. */
  absent: string;
  /** Who writes it. */
  writer: string;
  /** The roles whose fresh install leaves it there (measured for both and server; fleet is ccrc-install-role's). */
  installs: Role[];
  /** template only: the roles whose readers read it, each of which install must write it on. */
  roles?: Role[];
  /** template only: why install does not write it yet (the wave's "rest"). */
  owed?: string;
  /** false: added by hand, the scan cannot see its spelling (the header's list). */
  scanned?: false;
  /** switch only: the `SWITCHES` row that owns `absent` and `writer` (built by `swn`). */
  board?: SwitchName;
}

const st = (readers: string, writer: string, installs: Role[] = [], absent = 'nothing yet recorded; its reader starts empty'): Row =>
  ({ cls: 'state', readers, absent, writer, installs });
const sw = (readers: string, absent = 'off (the default)', writer = 'nobody in the tree; the operator, by hand', installs: Role[] = []): Row =>
  ({ cls: 'switch', readers, absent, writer, installs });
/** A switch the switchboard (`SWITCHES`, shared/switches.ts) owns: its absence text and its writer are DERIVED from that row,
 *  never restated here. `also` adds a fact the switchboard does not carry (install's own write), after the switchboard's writer. */
const swn = (name: SwitchName, readers: string, also?: string, installs: Role[] = []): Row => {
  const s = SWITCHES[name];
  return { cls: 'switch', readers, absent: s.default, writer: also === undefined ? s.writer : `${s.writer}; ${also}`, installs, board: name };
};
const secret = (readers: string, writer: string, absent: string): Row => ({ cls: 'secret', readers, absent, writer, installs: [] });

/** `~/.ccrc/<name>`. */
const CCRC: Record<string, Row> = {
  'ccrc.env': { cls: 'template', readers: 'ccrc.service (EnvironmentFile=), the launchd job, ccd/ccrc `_ccrc_knob`/`_box_env_value`/`_box_unit_env`, ccd/lib/ccrc-settings.sh, doctor `config`/`auth`/`box-settings`, ccd/history/lib.mjs secret reader', absent: 'every default (local fleet on loopback); doctor `config` FAILs', writer: 'install `_inst_env`, seed-once', installs: ['both', 'server'], roles: ['both', 'server', 'fleet'] },
  'accounts.json': { cls: 'template', readers: 'server/src/config.ts `loadConfig`, deploy/gen-accounts.mjs, ccd, agent', absent: 'the server refuses to boot', writer: 'install `_inst_roster`, seed-once', installs: ['both', 'server'], roles: ['both', 'server', 'fleet'] },
  'remote-control': { cls: 'template', readers: 'ccd `_rc_enabled`, doctor', absent: 'off', writer: 'install `_inst_rc`, seed-once (`off`)', installs: ['both', 'server'], roles: ['both', 'server', 'fleet'] },
  'agent.env': { cls: 'template', readers: 'ccrc-agent.service (EnvironmentFile=), ccd-pool-sync, ccd-update-sync, ccrc, agent/src/server.ts', absent: 'a fleet box has no server address and no agent token: the agent cannot start', writer: 'install `_inst_agent_env`, fleet role, prompted on a terminal', installs: [], roles: ['fleet'] },
  'launchd-class': { cls: 'template', readers: 'ccd and ccrc `_launchd_class` (byte-identical platform layer)', absent: 'Background', writer: 'nobody; the operator, by hand', installs: [], roles: [], owed: 'macOS only; its reader takes the FIRST line, so a commented file says "names \'#\' … using Background" on stderr: the reader (in the pinned byte-identical region of ccd and ccrc) must skip comments first' },
  'project-origins': { cls: 'template', readers: 'ccd `_project_origins_dir`', absent: '$REG/origins', writer: 'nobody; the operator, by hand', installs: [], roles: ['both'], owed: 'its reader refuses a file whose first line is not an absolute path, so a commented template would refuse every `--empty` project: ccd must skip comment lines first' },
  'history-max-gb': { cls: 'template', readers: 'ccd/history/lib.mjs (`SWITCHES.maxGb`, the store cap)', absent: '50 GB', writer: 'nobody; the operator, by hand (D-4166)', installs: [], roles: ['both'], owed: 'its reader takes the file\'s integer; a commented file would read as a bad cap: the history reader must skip comments first (history files go through their own coordinator)' },
  'snapshot-posture': { cls: 'opt-in', readers: 'doctor `_check_snapshot-posture`', absent: 'WARN "not stated" (deliberate: the provider\'s snapshots are the operator\'s answer, with no default to write); a commented file FAILs', writer: 'nobody; the operator, by hand', installs: [] },
  'exposure.env': { cls: 'opt-in', readers: 'ccrc.service (second EnvironmentFile=), ccd/ccrc `_box_unit_env`, doctor', absent: 'not exposed (loopback only)', writer: '`ccrc expose`', installs: [] },
  'sized.env': { cls: 'opt-in', readers: 'ccd/ccrc `_ccrc_knob` (below ccrc.env), ccd/lib/ccrc-settings.sh, ccrc-test, doctor `sizing`', absent: 'the built-in limits: the box was never sized', writer: 'install `_inst_sizing` on a first install, `ccrc sizing apply`', installs: ['both'] },
  'setup.json': { cls: 'opt-in', readers: 'ccd/ccrc-setup', absent: '`ccrc setup` has not run', writer: 'ccd/ccrc-setup', installs: [] },
  'approvals-single-box': sw('doctor `approvals`, server/src/coord/questions.ts', 'off: rulings are not minted on a single box'),
  'landing': { cls: 'opt-in', readers: 'ccd-land-probe (`CONF_DIR`), doctor `land-probe`', absent: 'no project has opted in to the landing line', writer: 'the operator, per project', installs: [] },
  'deploy.env': { cls: 'operator-machine', readers: 'ccrc `cmd_rollout`, doctor, deploy/deploy.sh', absent: 'rollout refuses with no coordinates (environment variables override)', writer: 'nobody; the operator, on the deploying machine', installs: [] },
  'ccclip.env': { cls: 'operator-machine', readers: 'ccd/ccclip `_clip_env` (on the Mac)', absent: 'ccclip refuses (it carries no default box) and writes its commented template', writer: 'ccd/ccclip, seed-once on the Mac', installs: [] },
  'Caddyfile': st('Caddy (outside the tree)', '`ccrc expose`, regenerated'),
  'account-health-paused': sw('ccd-account-health'),
  'account-health.lock': st('ccd-account-health', 'ccd-account-health'),
  'accounts.sh': st('ccd, the sweeps, agent', 'install `_inst_accounts_sh`, regenerated', ['both', 'server']),
  'approval-key-offered': st('ccrc, doctor `approval-key`', 'install, on a key offer'),
  'approval-refusals.log': st('doctor', 'the session hook'),
  'approval-signing.key': secret('doctor', 'the server', 'approvals are not signed on this box'),
  'approval-signing.pub': st('ccrc, doctor, the session hook', 'install (the pinned server key)'),
  'auth-scratch': st('ccd-account-auth, ccrc, doctor', 'ccd-account-auth'),
  'auth.scrypt': secret('ccrc, server/src/config.ts', '`ccrc passwd`', 'no passphrase: the gate cannot arm'),
  'authority-witness.json': st('the agent', 'the agent'),
  'box-settings.json': st('the server (Settings)', 'ccrc-settings.timer (`ccrc settings --write`)'),
  'box-token-generation': st('ccrc, doctor, ccrc-token-sync', 'ccrc-token-sync'),
  'build.json': st('agent, ccd, ccrc, server', 'install `_inst_stamp`'),
  'ccrc-caps': st('ccrc, doctor', 'install `_inst_caps`', ['both', 'server']),
  'ccrc-card-off': swn('ccrc-card-off', 'the session hook'),
  'codex': st('ccgpt-runtime, ccgpt-usage.py, ccrc, ccrc-codex', '`ccrc account add --provider openai`'),
  'collect-lane-generation.log': st('ccrc', 'the server'),
  'compact-card-off': swn('compact-card-off', 'the session hook'),
  'coord.db': st('ccrc, doctor, deploy.sh, the server', 'the server'),
  'coordination-restore.foreign': st('the server', 'the server'),
  'coordination-restore.stage': st('the server', 'the server'),
  'floor': st('ccrc', 'install, update'),
  'graph-gate-off': swn('graph-gate-off', 'doctor, the session hook'),
  'graph-noise': st('ccd-graph-sweep, ccrc, doctor, deploy.sh', 'install `_inst_graph_noise` (`_default.list`)', ['both']),
  'graph-sweep-paused': sw('ccd-graph-sweep'),
  'graph-sweep.json': st('ccd-graph-sweep, doctor, the session hook', 'ccd-graph-sweep'),
  'graph-sweep.lock': st('ccd-graph-sweep', 'ccd-graph-sweep'),
  'graph-sweep.log': st('ccd-graph-sweep, doctor', 'ccd-graph-sweep'),
  'graphify-venv': st('ccd-graph-sweep, ccrc, doctor', 'install `_inst_graphify_engine`', ['both']),
  // Wave 6: the engine's background build. Its marker stands while the job runs (absent: no build in flight), its log is
  // the job's, and the pin is written through a temporary file; a fresh fixture box has a ready engine, so none is left.
  'graphify-venv.building': st('ccd-graph-sweep, ccrc, doctor', 'install `_inst_graphify_bg`, removed by the build job'),
  'graphify-venv.log': st('doctor', 'the engine build job (ccd/graphify-engine-build.sh)'),
  // The job unit's network values (0600, its EnvironmentFile): read once by systemd as the unit starts, then gone.
  'graphify-venv.env': st(
    'systemd, once, as the job unit\'s EnvironmentFile= when the unit starts',
    'install `_ge_start` (`_ge_job_env`), on a box with a user manager; removed by the build job as it starts, by `_ge_start` when its own write fails (a noclobber refusal of a file someone else made included) or the unit or its marker does not start, and by the next start',
    [],
    'no engine job is starting (the usual state: a started job removed it)'),
  'graphify.pin': st('ccd-graph-sweep, ccrc, doctor', 'install `_inst_graphify_engine`', ['both']),
  'graphify.pin.tmp': st('ccrc', 'the engine build job, renamed onto graphify.pin'),
  'graphs': st('ccrc, doctor', 'install (the graph store, CCRC_GRAPH_STORE)', ['both']),
  'history': st('ccrc, doctor, ccd/history', 'ccd-history-sweep'),
  'history-off': sw('ccd-history-sweep, ccrc, the session hook'),
  'history-steer-off': sw('the session hook'),
  'history-sweep.lock': st('ccd-history-sweep', 'ccd-history-sweep'),
  'hook-capture': st('deploy/hook-capture-reduce.mjs', 'the session hook'),
  'install-step': st('ccrc (update\'s classifier)', 'install `_inst_step`', ['both', 'server']),
  'installed': st('ccrc, server/src/rollLane.ts', 'install `_inst_installed`'),
  'keepalive-cwd': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'keepalive-paused': sw('ccd-telemetry-keepalive'),
  'keepalive-state': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'keepalive.flock-probe': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'keepalive.json': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'keepalive.lock': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'keepalive.log': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'kit': st('ccd, doctor', 'the server (the package store)'),
  'land-probe.lock': st('ccd-land-probe', 'ccd-land-probe'),
  'ledger-alloc.log': st('the server', 'the server'),
  'linear': secret('the server, doctor', 'the server (Settings)', 'no Linear workspace connected'),
  'linear.key': secret('the server (legacy, read only)', 'nobody now (legacy)', 'no legacy key'),
  'locks': st('ccd-account-health, ccrc', 'ccrc', ['both']),
  'logs': st('ccrc', 'ccrc'),
  'mail-hold-shadow.d': st('the session hook', 'the session hook'),
  'mail-hold-shadow.log': st('the session hook', 'the session hook'),
  'mail.token': secret('ccrc, doctor, server/src/config.ts', 'the server (minted and rotated)', 'the server mints one'),
  'memory': st('ccrc, doctor, the session hook', 'the session hook'),
  'migrating-to': st('ccrc', 'install (the one-time tree migration)'),
  'models': st('ccgpt-proxy.py, ccrc, doctor, ccrc-models-probe', '`ccrc models`'),
  'node': st('ccrc, ccrc-node, ccd/lib/private-node.sh', 'install `--private-node`'),
  'node-id': st('ccd-update-sync, ccrc, ccrc-token-sync, account-op', 'install `_inst_node_id`', ['both', 'server']),
  'notify-log.json': st('the server', 'the server'),
  'operator-model.db': st('the server', 'the server'),
  'operator-secrets': secret('the server, doctor', 'the server (secret slots)', 'no slot stored'),
  'passkeys.json': secret('the server', 'the server (sign-in)', 'no passkey enrolled'),
  'pool-edges.log': st('the server', 'the server'),
  'previous': st('ccrc', 'install, update'),
  'privacy-journal.log': st('the server', 'the server'),
  'privacy-journal.torn': st('the server', 'the server'),
  'probe': st('ccrc', 'ccrc'),
  'push-subs.json': st('the server', 'the server'),
  'quiz': st('doctor, deploy/history-quiz-unattended.mjs', 'the weekly quiz run'),
  'review-shares': st('the server', 'the server'),
  'roster-card-shadow.log': st('the session hook', 'the session hook'),
  'runtime': st('ccgpt-runtime, ccrc', 'ccgpt-runtime build'),
  'server-caps': st('ccd-update-sync, ccrc-api, doctor, the session hook', 'ccd-update-sync / the server'),
  'sessions.json': secret('the server, ccrc, deploy/gen-auth-hash.mjs', 'the server (sign-in sessions)', 'nobody is signed in'),
  'state-cache.json': st('the server', 'the server'),
  'testbox': st('ccd/testbox-knobs', 'the test box\'s tools'),
  'testbox-admin.key': secret('ccrc-testbox-admin', 'ccrc-testbox-admin', 'no test box is administered'),
  'testbox-admin.lock': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-admin.log': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-admin.state': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-box-settings.json': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-known-hosts': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-parity.json': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-push.key': secret('ccrc, ccrc-testbox-admin, testbox-knobs', 'ccrc-testbox-admin', 'no test box: `ccrc test` runs locally'),
  'testbox-repos.d': st('ccd/testbox-knobs', 'ccrc-testbox-admin'),
  'testbox-rows': st('ccrc-testbox-admin', 'ccrc-testbox-admin'),
  'testbox-service.token': secret('ccd/testbox-knobs', 'ccrc-testbox-admin', 'no test box service'),
  'testbox-times.json': st('ccrc, ccrc-test, testbox-knobs', 'ccd-testbox-times'),
  'testbox.env': st('ccd/ccrc `_ccrc_knob` (the overlay), ccd/lib/ccrc-settings.sh', 'the Test box card (`ccrc testbox-admin`)'),
  'testbox.token': secret('ccrc, ccrc-testbox-admin, testbox-knobs', 'ccrc-testbox-admin', 'no test box: `ccrc test` runs locally'),
  'tmp-sweep-live-arm': sw('ccd-tmp-sweep', 'shadow', 'install, on a first install (`_inst_cleanup_arms`)', ['both']),
  'tmp-sweep-paused': sw('ccd-tmp-sweep'),
  'tmp-sweep.json': st('ccd-tmp-sweep, the server', 'ccd-tmp-sweep'),
  'tmp-sweep.lock': st('ccd-tmp-sweep', 'ccd-tmp-sweep'),
  'token-sync.json': st('ccrc, doctor, ccrc-token-sync', 'ccrc-token-sync'),
  'update-intent': st('ccd-update-sync, ccrc, doctor, the server', 'the server / ccd-update-sync'),
  'update.json': st('ccrc, doctor, the agent', 'ccrc update'),
  'update.lock': st('ccrc, the agent', 'ccrc install / update', ['both', 'server']),
  'usage-sweep-paused': sw('ccd-usage-sweep'),
  'usage-sweep.json': st('ccd-usage-sweep', 'ccd-usage-sweep'),
  'usage-sweep.lock': st('ccd-usage-sweep', 'ccd-usage-sweep'),
  // Added by hand: the server joins these to `cfg.ccrcDir` by a constant, which the scan cannot see.
  'digest-hour': { cls: 'template', readers: 'server/src/coord/digest.ts `readDigestHour`', absent: '07:00 UTC, silently', writer: 'nobody; the operator, by hand', installs: [], roles: ['both', 'server'], owed: 'its reader warns on a file that does not hold an hour, so a commented template would warn on every beat: the server reader must skip comment lines first (server-side)', scanned: false },
};

/** `~/.cc-sessions/<name>` (`$REG`). A name ending `-` is a prefix (`install-<name>.sh`). */
const REG: Record<string, Row> = {
  'account-deny.settings.json': st('ccd (every spawn)', 'install (`install-session-hooks.sh`)', ['both']),
  'admin-merge-allowed': sw('the session hook'),
  'approval-verify.mjs': st('the session hook', 'install', ['both']),
  'approvals-disabled': sw('the session hook'),
  'carry-dedupe-live': sw('ccd-carry-dedupe-sweep', 'shadow'),
  'carry-dedupe-record': st('ccd-carry-dedupe-sweep', 'ccd-carry-dedupe-sweep'),
  'carry-dedupe-record.tmp.XXXXXX': st('ccd-carry-dedupe-sweep', 'ccd-carry-dedupe-sweep (a temp)'),
  'child-deny.digests': st('the session hook, the server', 'install', ['both']),
  'child-deny.settings.json': st('ccd, the session hook', 'install', ['both']),
  'codex-lane-workflows': sw('ccd (a codex lane\'s spawn)'),
  'coordinator-paused': swn('coordinator-paused', 'ccd, the server'),
  'delegation': st('ccd, ccd/lib/delegation-lease.sh, the session hook', 'ccd'),
  'delegation-adopt': swn('delegation-adopt', 'ccd'),
  // A row ccd both reads and writes says "ccd itself": the plain pair is the ccd script's path spelling, which only
  // ccdWsHelpers.ts may hold (core-vocab's single-definition census).
  'docs': st('ccd', 'ccd itself'),
  'docs-folders': st('ccd', '`ccd docs-folder` (the server\'s door)'),
  'graceful-stop-live': sw('ccd', 'shadow'),
  'install-': st('ccd (the skill installers)', 'install', ['both']),
  'keepalive-heartbeat-occupied': st('ccd-telemetry-keepalive', 'ccd-telemetry-keepalive'),
  'kit': st('ccd, ccrc-api', 'install / the server (the ccrc package)', ['both']),
  'land-probe-paused': sw('ccd-land-probe'),
  'landing': st('ccd-land-probe', 'ccd-land-probe / the server'),
  'leaf-newclass-stop': st('ccd `_ws_leaf_newclass_check`', 'ccd `_ws_leaf_newclass_check`, its one writer', [], 'the relaxed checkout rule runs (classes D and E)'),
  'mail-disabled': swn('mail-disabled', 'the session hook, the server'),
  'mailhold-notice-live': sw('the session hook', 'shadow'),
  'mailhold-refuse-live': sw('the session hook', 'shadow'),
  'nested-rescue-live': swn('nested-rescue-live', 'ccd/lib/disk-retention.sh', 'install, on a first install (`_inst_cleanup_arms`)', ['both']),
  'notify.sh': st('ccd', 'install', ['both']),
  'origins': st('ccd (`_project_origins_dir`)', 'ccd'),
  'pane-scope-stop-live': swn('pane-scope-stop-live', 'ccd', 'install, on a first install (`_inst_cleanup_arms`)', ['both']),
  'pool-epoch': st('ccd, ccd/lib/pool-set.sh', 'ccd-pool-sync'),
  'pools': { cls: 'opt-in', readers: 'ccd `_project_pool_state`', absent: 'untagged: unconstrained', writer: 'ccd (the server\'s pool doors)', installs: [] },
  'pr-landing': st('ccd', 'ccd itself'),
  'reclaim-paused': swn('reclaim-paused', 'ccd, ccd/lib/disk-retention.sh'),
  'scope-sweep-busy-live': swn('scope-sweep-busy-live', 'ccd, ccd-scope-sweep', 'install, on a first install (`_inst_cleanup_arms`)', ['both']),
  'scope-sweep-live': swn('scope-sweep-live', 'ccd-scope-sweep', 'install, on a first install (`_inst_cleanup_arms`)', ['both']),
  'scope-sweep-paused': sw('ccd-scope-sweep'),
  'swap-pin-expiry-off': sw('ccd'),
  'swap-stagger-off': sw('ccd'),
  'swap.log': st('ccd, ccd/lib/long-lived.sh, ccd/lib/model-aliases.sh', 'ccd'),
  'testbox-remote-live': swn('testbox-remote-live', 'ccd, ccrc-test'),
  'testbox-runs': st('ccrc-test', 'ccrc-test'),
  'tmpquarantine': st('ccd', 'ccd itself'),
  'tmpquarantine-loose': st('ccd/lib/disk-retention.sh', 'ccd'),
  'tmproots': st('ccd, ccd/lib/disk-retention.sh', 'ccd'),
  'usage': st('ccd, ccd-usage-sweep, ccd/lib/model-aliases.sh', 'ccd-usage-sweep'),
  // Added by hand: the server joins it to the registry by a constant.
  'hibernate-after-hours': { cls: 'template', readers: 'server/src/coord/hibernate.ts', absent: 'the default hours', writer: 'nobody; the operator, by hand', installs: [], roles: ['both'], owed: 'read only when listed and server-side: whether a commented file reads as the default is the server reader\'s to prove first', scanned: false },
};

/** The template rows install does not write yet, pinned: a row leaving or joining this list is a decision, and a red here. */
const OWED = ['ccrc/digest-hour', 'ccrc/history-max-gb', 'ccrc/launchd-class', 'ccrc/project-origins', 'reg/hibernate-after-hours'];

// ── the scan ─────────────────────────────────────────────────────────────────────────────────────────────────────
const SCAN_ROOTS = ['ccd', 'deploy', 'server/src', 'agent/src', 'shared'];
const DATA = /\.(md|json|ya?ml|tsv|txt|conf|example|list|jq|service|timer|socket|path|png|svg|html|css|jsonl)$/;
/** Not a path: `ccd/ccd`'s protected-folder label `('.ccrc', 'ccrc-state')` matches the join spelling. */
const NOT_PATHS = new Set(['ccrc-state']);
function scan(): { ccrc: Set<string>; reg: Set<string> } {
  const files = execFileSync('git', ['-C', REPO, 'ls-files', '--', ...SCAN_ROOTS], { encoding: 'utf8' })
    .split('\n').filter((f) => f !== '' && !DATA.test(f) && !f.includes('/test/'));
  const ccrc = new Set<string>(); const reg = new Set<string>();
  for (const f of files) {
    let text: string;
    try { text = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
    if (text.includes('\0')) continue;
    const ts = /\.(m?[jt]sx?)$/.test(f);
    for (const l of text.split('\n')) {
      if (ts ? /^\s*(\/\/|\*|\/\*)/.test(l) : /^\s*#/.test(l)) continue;
      for (const m of l.matchAll(/(?:~|\$HOME|\$\{HOME\}|"\$HOME"|home\)?)\/\.ccrc\/([A-Za-z0-9_-][A-Za-z0-9._-]*)/g)) ccrc.add(m[1]!.replace(/\.+$/, ''));
      for (const m of l.matchAll(/'\.ccrc',\s*'([A-Za-z0-9._-]+)'/g)) ccrc.add(m[1]!);
      if (!ts) for (const m of l.matchAll(/\$\{?REG\}?\/([a-z][A-Za-z0-9._-]*)/g)) reg.add(m[1]!.replace(/\.+$/, ''));
    }
  }
  for (const n of NOT_PATHS) ccrc.delete(n);
  return { ccrc, reg };
}
const scanned = (rows: Record<string, Row>): string[] => Object.keys(rows).filter((k) => rows[k]!.scanned !== false).sort();

describe('defaults-1: the settings-defaults census', () => {
  it('S: every file the scan finds is a row, and every scanned row is still found', () => {
    const s = scan();
    expect([...s.ccrc].filter((n) => !(n in CCRC)).sort(), '~/.ccrc names a reader reads that no row classes').toEqual([]);
    expect(scanned(CCRC).filter((n) => !s.ccrc.has(n)), 'rows the scan no longer finds (mark scanned: false with a reason, or drop)').toEqual([]);
    expect([...s.reg].filter((n) => !(n in REG)).sort(), '$REG names a reader reads that no row classes').toEqual([]);
    expect(scanned(REG).filter((n) => !s.reg.has(n)), '$REG rows the scan no longer finds').toEqual([]);
  });

  it('B: a row named by the switchboard carries the switchboard\'s own absence and writer, and no other row claims a board', () => {
    const faults: string[] = [];
    for (const [fam, rows] of [['ccrc', CCRC], ['reg', REG]] as const) {
      for (const [k, r] of Object.entries(rows)) {
        const board = (SWITCHES as Record<string, { default: string; writer: string }>)[k];
        const isFile = board !== undefined && (fam === 'reg' ? 'marker' in (SWITCHES as Record<string, { storage: object }>)[k]!.storage : 'ccrcFile' in (SWITCHES as Record<string, { storage: object }>)[k]!.storage);
        if (isFile) {
          if (r.board !== k) faults.push(`${fam}/${k}: a SWITCHES row, so its row is built by swn('${k}', …)`);
          else if (r.absent !== board.default || !r.writer.startsWith(board.writer)) faults.push(`${fam}/${k}: absence or writer disagrees with its SWITCHES row`);
        } else if (r.board !== undefined) faults.push(`${fam}/${k}: names the switchboard row ${r.board}, which is not its file`);
      }
    }
    expect(faults).toEqual([]);
  });

  it('T: the rows are well formed, and the owed templates are the pinned list', () => {
    const faults: string[] = [];
    const owed: string[] = [];
    for (const [fam, rows] of [['ccrc', CCRC], ['reg', REG]] as const) {
      for (const [k, r] of Object.entries(rows)) {
        if (r.cls === 'template' && r.roles === undefined) faults.push(`${fam}/${k}: a template row names the roles whose readers read it`);
        if (r.cls !== 'template' && (r.roles !== undefined || r.owed !== undefined)) faults.push(`${fam}/${k}: roles and owed are a template row's`);
        if (r.cls === 'template' && r.owed !== undefined) owed.push(`${fam}/${k}`);
        if (r.cls === 'template' && r.owed === undefined) {
          for (const role of r.roles ?? []) if (role !== 'fleet' && !r.installs.includes(role)) faults.push(`${fam}/${k}: a template its ${role} readers read, which a fresh ${role} install does not write`);
        }
        if ((r.cls === 'opt-in' || r.cls === 'secret') && r.installs.length > 0 && k !== 'sized.env') faults.push(`${fam}/${k}: an ${r.cls} file install writes`);
      }
    }
    expect(faults).toEqual([]);
    expect(owed.sort()).toEqual(OWED);
  });
});

// ── I: what a fresh install writes, measured ───────────────────────────────────────────────────────────────────────
const listing = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).sort() : []);
/** Two installs (or two settings reads and two doctor runs) in one hook or case. The family's formula, `installBudgetMs(2)`,
 *  is written from a hosted runner's figures; measured here, the two installs of the hook outran its 45 s on a loaded fleet
 *  box (the test slice's local fallback), so this census takes three times the formula. A bound, not a watchdog. */
const CENSUS_BUDGET_MS = 3 * installBudgetMs(2);
const present = (entries: string[], key: string): boolean =>
  key.endsWith('-') ? entries.some((e) => e.startsWith(key)) : entries.includes(key);

describe('defaults-1: a fresh install writes every template, and the census says what else it writes', () => {
  const boxes: Partial<Record<'both' | 'server', { home: string; r: Result }>> = {};
  beforeAll(() => {
    for (const role of ['both', 'server'] as const) {
      const home = freshBox(`settings-census-${role}-`);
      // A server box builds no engine, so it gets none planted (the install fixture plants a ready one by default).
      const r = role === 'both' ? runInstall(home, ['install']) : runInstall(home, ['install', '--role', 'server'], {}, { omit: ['graphify-venv'] });
      boxes[role] = { home, r };
    }
  }, CENSUS_BUDGET_MS);

  for (const role of ['both', 'server'] as const) {
    itLinux(`I-${role}: the ~/.ccrc and $REG rows match what a fresh ${role} install leaves`, () => {
      const { home, r } = boxes[role]!;
      expect(r.code, r.stderr).toBe(0);
      const ccrc = listing(join(home, '.ccrc'));
      const reg = listing(join(home, '.cc-sessions'));
      const faults: string[] = [];
      for (const [k, row] of Object.entries(CCRC))
        if (present(ccrc, k) !== row.installs.includes(role)) faults.push(`~/.ccrc/${k}: the row says ${row.installs.includes(role) ? '' : 'not '}written; the install ${present(ccrc, k) ? 'wrote' : 'did not write'} it`);
      for (const [k, row] of Object.entries(REG))
        if (present(reg, k) !== row.installs.includes(role)) faults.push(`$REG/${k}: the row says ${row.installs.includes(role) ? '' : 'not '}written; the install ${present(reg, k) ? 'wrote' : 'did not write'} it`);
      for (const e of ccrc) if (!(e in CCRC)) faults.push(`~/.ccrc/${e}: written by install, and no row classes it`);
      expect(faults).toEqual([]);
    });
  }

  itLinux('E1: a fresh ccrc.env holds its live lines and every key of deploy/ccrc.env.example, commented, in ASCII', () => {
    const example = read(join(REPO, 'deploy', 'ccrc.env.example'));
    const exampleKeys = [...example.matchAll(/^(?:# )?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]!);
    for (const role of ['both', 'server'] as const) {
      const env = read(dotCcrc(boxes[role]!.home, 'ccrc.env'));
      const live = env.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
      expect(live.map((l) => l.slice(0, l.indexOf('='))), `${role}: the live lines`).toEqual(['CCRC_HOST', 'CCRC_PORT', 'CCRC_FLEET', 'CCRC_PROJECTS_ROOT', 'CCRC_ROLE']);
      const commented = new Set([...env.matchAll(/^# ([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]!));
      expect(exampleKeys.filter((k) => !commented.has(k)), `${role}: example keys the fresh file does not carry commented`).toEqual([]);
      // eslint-disable-next-line no-control-regex
      expect(env.split('\n').filter((l) => /[^\x09\x20-\x7e]/.test(l)), `${role}: lines outside printable ASCII`).toEqual([]);
    }
    // Every setting ccrc reads from the file is among them (C2 of ccrc-settings-census holds them to their defaults), but the
    // test box's own keys, which live in its own example.
    const settings = ccrcSettingsNames(read(join(REPO, 'ccd', 'ccrc'))) ?? [];
    expect(settings.length).toBeGreaterThan(0);
    const testboxExample = read(join(REPO, 'deploy', 'testbox', 'ccrc.env.example'));
    const env = read(dotCcrc(boxes.both!.home, 'ccrc.env'));
    expect(settings.filter((s) => !new RegExp(`^# ${s}=`, 'm').test(env) && !new RegExp(`^(# )?${s}=`, 'm').test(testboxExample))).toEqual([]);
  });

  it('E2: the example sets no value but the three non-secret defaults, and names no secret with a value, so the template writes no token', () => {
    const example = read(join(REPO, 'deploy', 'ccrc.env.example'));
    expect([...example.matchAll(/^([A-Z][A-Z0-9_]*)=(.+)$/gm)].map((m) => m[1]!).sort()).toEqual(['CCRC_FLEET', 'CCRC_HOST', 'CCRC_PORT']);
    expect([...example.matchAll(/^(?:# ?)?([A-Z][A-Z0-9_]*(?:TOKEN|SECRET|PRIVATE|PASSWORD|PASSPHRASE))=(.+)$/gm)].map((m) => m[1]!)).toEqual([]);
  });

  itLinux('E3: every reader reads the commented template as it reads the live lines alone: `ccrc settings` and doctor say the same', () => {
    const { home } = boxes.both!;
    const file = dotCcrc(home, 'ccrc.env');
    const full = read(file);
    const settingsRows = (): Array<Record<string, unknown>> => {
      const r = runInstall(home, ['settings', '--json']);
      expect(r.code, r.stderr).toBe(0);
      const j = JSON.parse(r.stdout) as { settings: Array<Record<string, unknown>> };
      return j.settings.map(({ key, state, value, from, why }) => ({ key, state, value, from, why }));
    };
    const doctorFindings = (): string[] => {
      const r = runInstall(home, ['doctor']);
      return (r.stdout + r.stderr).split('\n').filter((l) => /^(WARN|FAIL) /.test(l));
    };
    const withTemplate = { settings: settingsRows(), doctor: doctorFindings() };
    writeFileSync(file, `${full.split('\n').filter((l) => l !== '' && !l.startsWith('#')).join('\n')}\n`);
    const liveOnly = { settings: settingsRows(), doctor: doctorFindings() };
    writeFileSync(file, full);
    expect(withTemplate).toEqual(liveOnly);
    // The template sets nothing (`file` or `empty`) and no setting is refused or unmeasured because of it. (The fixture tree
    // carries no testbox-knobs, so the test box rows are unmeasured for that reason in both readings, which the equality holds.)
    expect(withTemplate.settings.filter((s) => s['from'] === 'file' || s['from'] === 'empty' || s['state'] === 'refused'
      || (s['state'] === 'unmeasured' && /ccrc\.env/.test(String(s['why'])))), 'a setting the template sets, or leaves unread').toEqual([]);
    expect(withTemplate.doctor.filter((l) => /ccrc\.env/.test(l)), 'a doctor finding naming ccrc.env').toEqual([]);
  }, CENSUS_BUDGET_MS);
});
