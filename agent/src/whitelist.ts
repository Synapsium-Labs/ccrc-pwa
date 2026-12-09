import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { CCRC_DIR_NAME, HISTORY_STEER_ON_DIR, LANE_STATE_DIR_NAME, NODE_FILE_BASENAMES } from '../../shared/agent-protocol.js';
import { isRegistryId } from '../../shared/api.js';
import { CCRC_SWITCH_FILES } from '../../shared/switches.js';

/**
 * Everything a connection needs to evaluate the path/exec whitelists — the
 * agent's own $HOME (session/limits/clips/claude-config roots live under it)
 * and the fleet's projects root (a separate mount, not under $HOME).
 */
export interface WhitelistConfig { home: string; projectsRoot: string }

/**
 * Canonical-prefix check per the plan: resolve symlinks in whatever prefix of
 * `p` actually exists on disk (walking upward), then re-append any
 * not-yet-existing tail components literally — those can't be symlinks to
 * somewhere else because nothing is there yet. Always resolves to *something*
 * (worst case the filesystem root), so callers never need to handle failure.
 */
export async function canonicalize(p: string): Promise<string> {
  // Defense in depth: `p` is typed `string`, but the real caller chain
  // starts at an untrusted, JSON-parsed WS frame (`msg as AgentReq`, a
  // compile-time-only assertion) — a missing/wrong-typed field can hand a
  // `string`-typed parameter an actual `undefined`/number/etc at runtime.
  // node:path APIs throw synchronously on that, which — one layer up, in an
  // async fire-and-forget dispatch with no `.catch` — becomes an unhandled
  // promise rejection that crashes the whole process. Fail closed instead:
  // resolve to a sentinel no whitelist prefix will ever match.
  if (typeof p !== 'string' || p.length === 0) return path.sep;
  const abs = path.resolve(p);
  const parts = abs.split(path.sep);
  for (let i = parts.length; i >= 0; i--) {
    const prefix = parts.slice(0, i).join(path.sep) || path.sep;
    try {
      const real = await realpath(prefix);
      const rest = parts.slice(i);
      return rest.length ? path.join(real, ...rest) : real;
    } catch {
      continue;
    }
  }
  return abs;
}

const isUnder = (target: string, base: string): boolean =>
  target === base || target.startsWith(base + path.sep);

/** `$HOME/.claude*` is a glob in the spec — match any first path segment
 *  under home that literally starts with ".claude" (`.claude`, `.claude-gpt`, …). */
function underClaudeGlob(canonicalHome: string, canonicalTarget: string): boolean {
  if (!isUnder(canonicalTarget, canonicalHome)) return false;
  const rel = canonicalTarget.slice(canonicalHome.length + 1);
  const first = rel.split(path.sep)[0] ?? '';
  return first.startsWith('.claude');
}

export type PathMode = 'read' | 'write';

/**
 * The eleven `~/.ccrc` NODE FILES (design 2026-09-20 §8; the ninth,
 * `box-token-generation`, is box-token lifecycle wave 1's and holds an id,
 * never a value; the tenth, `tmp-sweep.json`, is the tmp sweep's census, D-6624; the eleventh, `box-settings.json`, is the box
 * settings record, D-6916, redacted and ASCII by its writer) — the one read grant
 * in this file that is not a prefix. `~/.ccrc` also holds `agent.env` (this
 * agent's own bearer), `auth.scrypt`, `coord.db`, `deploy.env` and every other
 * secret-bearing file `ccd/ccrc` writes, so an `isUnder(…/.ccrc)` arm would
 * hand every one of them to the wire. The grant is canonical-path EQUALITY
 * against the names `NODE_FILES` declares (`shared/agent-protocol.ts`), in a
 * Set built once per check.
 *
 * TWO conditions. `canonicalTarget` must BE one of `NODE_FILES`' names, AND it must be
 * the path the caller literally named — canonical === `<canonical
 * ~/.ccrc>/<the literal basename>`. Without the second: `~/.ccrc/floor` as a
 * live symlink to `~/.ccrc/installed` canonicalises onto a member, and this
 * function would admit `floor` for `read`/`stat`, returning `installed`'s own
 * content under `floor`'s name. The second condition is what keeps THOSE ops
 * honest; it is independent of `lstat`, which has its own guard (D-3195,
 * F12/fix round 1, below).
 *
 * What this function refuses: a live symlink carrying one of the `NODE_FILES` names
 * whose FULLY RESOLVED target — following any chain to its end — lies
 * outside every admitted prefix, or is another of them; both fail the
 * second condition, and — in the common case, `~/.ccrc` itself not being a
 * symlink into an admitted prefix (N-1, fix round 1 dispatch C re-review) —
 * no other `checkPath` arm admits a `~/.ccrc`-rooted
 * path either. A chain classifies by where it finally lands, not by its
 * first hop: `previous → installed → ~/.cc-sessions/x` resolves to
 * `.cc-sessions/x`, not to `installed`.
 *
 * What this function alone CANNOT refuse: a live symlink carrying one of the
 * `NODE_FILES` names whose fully resolved target lies in a *different* admitted
 * prefix (`.cc-sessions`, `.cc-clips`, a `.claude*` dir, the projects root) —
 * that target is a regular file the OTHER prefix's own arm in `checkPath`
 * admits independently, so the request is granted, just not through this
 * function. Nothing is disclosed by that grant (the target was already
 * readable on its own path). The remaining INTEGRITY question belongs to
 * `lstat`: for exactly this request, its subject is the literal `~/.ccrc`
 * directory entry, never `checkPath`'s canonical (already-resolved) answer
 * (F12/D-3195, fix round 1 dispatch C, `server.ts`'s `lstat` case) — so it
 * still reports `symlink`, which the server's inventory sweep refuses to
 * trust as the node file. A DANGLING symlink carrying one of the `NODE_FILES` names
 * canonicalises onto its own literal path and IS admitted by this function;
 * `lstat` reports it as `symlink` too, which the sweep also refuses.
 *
 * `canonicalCcrc` is `canonicalize(<home>/.ccrc)`, not `<canonical home>/.ccrc`,
 * so a `~/.ccrc` that is itself a symlink admits its own `NODE_FILES` names and nothing else —
 * in the common case (N-1): if that symlink's target is ITSELF under an
 * admitted prefix, the prefix arm admits all of `~/.ccrc`, not just those names.
 */
function isCcrcNodeFile(canonicalCcrc: string, targetPath: string, canonicalTarget: string): boolean {
  const admitted = new Set(NODE_FILE_BASENAMES.map((b) => path.join(canonicalCcrc, b)));
  return admitted.has(canonicalTarget)
    && canonicalTarget === path.join(canonicalCcrc, path.basename(path.resolve(targetPath)));
}

/**
 * Whitelist check for ALL file ops. Reads: `.cc-sessions/`, `.cc-limits/`,
 * `.cc-clips/`, `.claude*` (glob) under $HOME, plus the fleet projects root,
 * plus exactly the `~/.ccrc` node files `NODE_FILES` names by name (`isCcrcNodeFile`). No file under `~/.ccrc/models`:
 * the lane-models read grant (D-8406) is retired (R3b), and the server reads a lane's models through the `models` op.
 * Writes: `.cc-clips/` under $HOME only. Returns the canonical path to operate on when
 * allowed, `null` otherwise — canonicalizing here means every downstream fs
 * call in fileops.ts/tail.ts already has symlink-escapes resolved.
 */
export async function checkPath(
  targetPath: string,
  cfg: WhitelistConfig,
  mode: PathMode,
): Promise<string | null> {
  // Same defense-in-depth guard as `canonicalize`: never let a
  // missing/wrong-typed `path` field reach a node:path call unchecked.
  if (typeof targetPath !== 'string' || targetPath.length === 0) return null;

  const [canonicalHome, canonicalRoot, canonicalTarget, canonicalCcrc] = await Promise.all([
    canonicalize(cfg.home),
    canonicalize(cfg.projectsRoot),
    canonicalize(targetPath),
    canonicalize(path.join(cfg.home, CCRC_DIR_NAME)),
  ]);

  if (mode === 'write') {
    return isUnder(canonicalTarget, path.join(canonicalHome, '.cc-clips')) ? canonicalTarget : null;
  }

  const readAllowed =
    isUnder(canonicalTarget, path.join(canonicalHome, '.cc-sessions')) ||
    isUnder(canonicalTarget, path.join(canonicalHome, '.cc-limits')) ||
    isUnder(canonicalTarget, path.join(canonicalHome, '.cc-clips')) ||
    isUnder(canonicalTarget, canonicalRoot) ||
    underClaudeGlob(canonicalHome, canonicalTarget) ||
    isCcrcNodeFile(canonicalCcrc, targetPath, canonicalTarget);

  return readAllowed ? canonicalTarget : null;
}

/**
 * D-8382: the `stat` op's one grant beyond `checkPath`: the operator's `~/.ccrc` switch files (`CCRC_SWITCH_FILES`,
 * derived from the switchboard's `~/.ccrc` rows), so the server can say which of them stands on this box (Settings ›
 * Overrides in force). Empty touch files the session hook tests with `[ -e ]`; `stat` discloses only that one exists, its
 * size and its time. It is NOT part of `checkPath`, so `read`, `readFrom`, `readB64`, `readdir` and `lstat` admit none
 * of them, and `~/.ccrc` stays unlistable.
 *
 * The grant is the literal path `<canonical ~/.ccrc>/<one of the names>`, and its canonical form must be that same
 * path: a live symlink at a switch name (onto `agent.env`, say) is refused, never answered with its target's size and
 * time; a dangling one canonicalises onto itself and answers absent, as the hook's `[ -e ]` does.
 */
export async function checkCcrcSwitchStat(targetPath: string, cfg: WhitelistConfig): Promise<string | null> {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return null;
  const literal = path.resolve(targetPath);
  const base = path.basename(literal);
  if (!CCRC_SWITCH_FILES.includes(base)) return null;
  const [canonicalCcrc, canonicalParent, canonicalTarget] = await Promise.all([
    canonicalize(path.join(cfg.home, CCRC_DIR_NAME)),
    canonicalize(path.dirname(literal)),
    canonicalize(literal),
  ]);
  const admitted = path.join(canonicalCcrc, base);
  return canonicalParent === canonicalCcrc && canonicalTarget === admitted ? admitted : null;
}

/**
 * The `stat` op's second grant beyond `checkPath` (Overlord W1a launch profiles PR B, review 2024 F1): one history W3 steer
 * marker, `<canonical ~/.ccrc>/history/steer-on/<registry id>`, so the server's launch-profile lane can tell a steered session
 * from one it may write on a remote fleet. LEGITIMATELY DIFFERENT from `checkPath`'s roots, and kept out of them: another
 * host's file read by the server across the link, and only `stat` of one marker path (existence, size, time); `read`,
 * `readdir` and `lstat` admit none of it, and the directory stays unlistable.
 *
 * The name must be a registry id (`isRegistryId`). `~/.ccrc` itself may be a link, followed as the sibling grants follow it;
 * under it, `history` and `steer-on` must each be a real directory or absent, never a symlink (`lstat`, review 2031 F1), so
 * the grant cannot be pointed at another directory; the requested path's directory must be that one, and the marker's
 * canonical form must be the marker's own path: a live symlink at the marker is refused (the server then reads the marker
 * unreadable and skips the session, the safe direction), and a dangling one answers absent. A HARD link at a marker's name
 * cannot be told from a file: the same user who could make one can read its target anyway, and `stat` answers only its
 * existence, size and time.
 */
export async function checkSteerOnStat(targetPath: string, cfg: WhitelistConfig): Promise<string | null> {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return null;
  const literal = path.resolve(targetPath);
  const base = path.basename(literal);
  if (!isRegistryId(base)) return null;
  const [canonicalCcrc, canonicalParent, canonicalTarget] = await Promise.all([
    canonicalize(path.join(cfg.home, CCRC_DIR_NAME)),
    canonicalize(path.dirname(literal)),
    canonicalize(literal),
  ]);
  let canonicalDir = canonicalCcrc;
  for (const level of HISTORY_STEER_ON_DIR.split('/')) {
    canonicalDir = path.join(canonicalDir, level);
    try {
      if (!(await lstat(canonicalDir)).isDirectory()) return null;   // a symlink, or not a directory: refused
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return null;   // absent is fine: the stat answers absent
    }
  }
  const admitted = path.join(canonicalDir, base);
  return canonicalParent === canonicalDir && canonicalTarget === admitted ? admitted : null;
}

/** What a read op opens: a path and whether its last component may be a symlink, or `forbidden` (outside every read
 *  root), or `unreadable` (a lane-state name whose directory is not the real lane-state directory). */
export type ReadTarget = { kind: 'open'; path: string; noFollow: boolean } | { kind: 'forbidden' } | { kind: 'unreadable' };

/**
 * The read ops' target (`read`, `readFrom`, `readB64`; accounts plan Task A12, D-5755 (13d)). Every path goes through
 * {@link checkPath}, which follows symlinks to the canonical target and checks THAT against the read roots, except a
 * file named directly in `~/.cc-sessions/.accounts` (`LANE_STATE_DIR_NAME`), the lane-state files: any fleet-user
 * process can plant a symlink at a lane's name (spec §3.4), and following it would answer its target's bytes, a
 * `~/.claude*` credential among the things a read root admits. So for that name the DIRECTORY is canonicalized and
 * must be the real `<home>/.cc-sessions/.accounts` (a symlinked `.accounts` is `unreadable`), and the file is opened
 * by its own name in it with `O_NOFOLLOW`: a symlink there is `unreadable`, never followed (D-6058 (2)).
 */
export async function checkReadTarget(targetPath: string, cfg: WhitelistConfig): Promise<ReadTarget> {
  if (typeof targetPath !== 'string' || targetPath.length === 0) return { kind: 'forbidden' };
  const literal = path.resolve(targetPath);
  const laneStateDir = path.join(path.resolve(cfg.home), '.cc-sessions', LANE_STATE_DIR_NAME);
  if (path.dirname(literal) === laneStateDir) {
    const [canonicalDir, canonicalHome] = await Promise.all([canonicalize(laneStateDir), canonicalize(cfg.home)]);
    if (canonicalDir !== path.join(canonicalHome, '.cc-sessions', LANE_STATE_DIR_NAME)) return { kind: 'unreadable' };
    return { kind: 'open', path: path.join(canonicalDir, path.basename(literal)), noFollow: true };
  }
  const p = await checkPath(targetPath, cfg, 'read');
  return p === null ? { kind: 'forbidden' } : { kind: 'open', path: p, noFollow: false };
}

/**
 * The CLOSED set of command names `EXEC_WHITELIST` may key on. `ExecWhitelist`
 * below is `Record<ExecCommand, …>`, so writing `gh: [['pr','view']]` into that
 * object literal is a COMPILE ERROR (TS2353 excess property / TS2561) — at any
 * position in the literal, because a type has no notion of "above `ccd:`".
 *
 * WHY THIS SHAPE (final review, gates finding 4). The no-`gh` invariant — the
 * branch's own stated most dangerous change — used to be pinned by exactly one
 * test in one file: deleting `test/whitelist-noghosts.test.ts` and adding a
 * `gh` key left the agent suite at 99/99 PASS and the server's cross-check at
 * 35/35 PASS (both measured on `4e8b689`). A safety invariant a single `rm`
 * silently removes is not enforced. The human partner's standing ruling on this
 * class is STRUCTURAL OVER TEXTUAL — the same ruling that replaced layer 2b's
 * source-text scan with the `CcdArgv` brand (`server/src/ccdargv.ts`) after
 * four different ways of naming a value defeated four regexes in a row.
 *
 * So the pin is now four independent mechanisms in three different classes,
 * only one of which is a test file:
 *
 *   1. TYPE (this union + `ExecWhitelist`) — the key fails to compile.
 *   2. TYPE (`GRANTABLE_COMMANDS` below) — widening THIS union to make (1)
 *      compile is itself a compile error, on a different line.
 *   3. RUNTIME (`auditExecWhitelist`, called at module load) — a forbidden key
 *      makes the agent process THROW ON IMPORT, i.e. refuse to boot. This one
 *      is not a test and not a type: it survives a cast, an `as any`, a
 *      `JSON.parse`, and a hand-edit of the compiled `dist/` JS — the exact
 *      residual class `ccdargv.ts` documents that a brand CANNOT close.
 *   4. TESTS — `test/whitelist-noghosts.test.ts` (agent, runtime),
 *      `test/types/bypasses/*` + `whitelist-structural.test.ts` (agent, asserts
 *      the compile errors of 1 and 2 actually occur), and layer 3 of
 *      `server/test/whitelist-subset.test.ts` (a DIFFERENT PACKAGE, asserting
 *      `Object.keys(EXEC_WHITELIST)` exactly — position-independent, unlike the
 *      old source-text slice, which only saw keys written below the `ccd` one).
 *
 * Honest limit, stated rather than implied: nothing in a repository the editor
 * fully controls can be un-removable. What changed is the cost and the
 * visibility — granting `gh` now takes edits to three separately named
 * constants in this file plus deletions in two packages, and every one of them
 * says in its own name what it is for. It can no longer happen by `rm`, by
 * accident, or by a diff that reads as ordinary.
 */
export const EXEC_COMMANDS = ['tmux', 'ccd'] as const;
export type ExecCommand = (typeof EXEC_COMMANDS)[number];

/**
 * Names that must NEVER become grantable, whatever a future route claims to
 * need. `gh` is the one that matters and the reason this list exists: the host
 * token carries the `repo` WRITE scope and there is no second credential, so a
 * single `gh` grant makes `EXEC_WHITELIST` the sole control between the PWA and
 * `gh pr merge`. The rest are the obvious shell-equivalent escapes — anything
 * here can spawn arbitrary commands, exfiltrate the token, or reach the network
 * directly, which would make every other control in this file decorative.
 */
export const FORBIDDEN_COMMANDS = [
  'gh', 'hub', 'git', 'glab',
  'sh', 'bash', 'zsh', 'dash', 'env', 'xargs', 'eval', 'exec',
  'node', 'npm', 'npx', 'tsx', 'python', 'python3', 'perl', 'ruby',
  'ssh', 'scp', 'sftp', 'rsync', 'curl', 'wget', 'nc',
  'sudo', 'doas', 'su', 'rm', 'dd', 'mkfs', 'chmod', 'chown',
  'systemctl', 'journalctl', 'docker', 'podman', 'kubectl', 'crontab',
] as const;
export type ForbiddenCommand = (typeof FORBIDDEN_COMMANDS)[number];

/**
 * Mechanism 2. Evaluates to `ExecCommand` while the grantable and forbidden
 * sets are disjoint, and to `never` the instant they overlap — so adding `'gh'`
 * to `EXEC_COMMANDS` (the only way to make a `gh` key compile) turns the
 * annotation below into `readonly never[]` and the initializer stops
 * typechecking, TS2322. `[…] extends […]` rather than a bare conditional so the
 * `Extract` result is checked as a whole and not distributed member-by-member.
 */
type ProvenGrantable = [Extract<ExecCommand, ForbiddenCommand>] extends [never] ? ExecCommand : never;

/** The value of `EXEC_COMMANDS`, but only assignable while the proof holds.
 *  Consumed by `auditExecWhitelist`, so this is a live constant and not an
 *  unused type-test that a tidy-up could delete without noticing. */
export const GRANTABLE_COMMANDS: readonly ProvenGrantable[] = EXEC_COMMANDS;

/** The annotation on the real object literal below — exported so the negative
 *  type fixtures in `test/types/bypasses/` can replay the exact mutation the
 *  final review performed (`gh: [['pr','view']]`, above AND below `ccd:`)
 *  against the same type the real site is checked against. */
export type ExecWhitelist = Record<ExecCommand, readonly (readonly string[])[]>;

/* ---------------------------------------------------------------------------
 * PREFIX VALUES, not just the key set (verify round 2, P1).
 *
 * The gh-key pin above closed the reported instance and left the CLASS open:
 * every mechanism it added looks at `Object.keys(EXEC_WHITELIST)` and none of
 * them looks at what the prefix lists actually CONTAIN. Measured by the
 * verifier: changing `['ws-reap', '--expect']` to `['ws-reap']` — deleting the
 * confirmation token from the one verb whose own source comment says "no reap
 * without a confirmation token" — left `tsc -p agent` clean, left
 * `auditExecWhitelist()` silent, and left `server/test/whitelist-subset.test.ts`
 * at 37/37 (layer 3's reachability check passes, because `['ws-reap']` IS a
 * prefix of the legitimate argv the server builds). Exactly two agent test
 * files failed. `rm` them and a token-free reap crosses the wire with a green
 * suite — one file more than the original gh finding, in the same object the
 * gh fix had just restructured.
 *
 * So the same three-class treatment is applied one level down, to values:
 *   1. TYPE — `LawfulGrants` below turns an unlawful prefix into `never`, so
 *      the assignment on the proof line stops compiling (TS2322). Replayed by
 *      `test/types/bypasses/g5..g8` for all four unlawful shapes.
 *   2. RUNTIME — `auditExecWhitelist` walks the prefix lists at module load and
 *      refuses to boot, which survives a cast, an `any`, and a hand-edit of the
 *      compiled `dist/whitelist.js` that no type can see.
 *   3. TESTS — the behavioural pins in `test/exec.test.ts` /
 *      `test/whitelist-noghosts.test.ts` that the verifier could delete, plus a
 *      new cross-PACKAGE assertion in `server/test/whitelist-subset.test.ts`
 *      that reads this object (not its source text) and demands the flag.
 * ------------------------------------------------------------------------- */

/**
 * Verbs that are only ever grantable WITH a mandatory flag immediately after
 * them. Three entries, for three different reasons.
 *
 * `ws-reap` is the destructive one: it deletes a workspace, its branch and its
 * clips, and `--expect <fingerprint>` is the token ccd re-proves against the
 * world before it does. A grant of bare `['ws-reap']` is not a smaller grant,
 * it is a DIFFERENT one — it permits an UNCONFIRMED reap, i.e. the exact thing
 * §7 says can never cross the wire.
 *
 * `ws-rename` destroys nothing, and is here because it is the second write the
 * server calls UNATTENDED — after `ws-archive`, which `coord/close.ts`'s
 * failed-run close fires with no human anywhere in the path — and the first
 * whose argv is derived from model output (FleetWatcher's naming sweep).
 * Prefix matching means a one-token `['ws-rename']` permits `ccd ws-rename
 * <anything> <anything…>` — the whole positional argv surface the verb used
 * to have — for a call no human ever reviews. Naming the flag makes the grant
 * two tokens wide, and makes losing it both a compile error and a boot
 * refusal.
 *
 * `coord-pause` (Build 4) is the third entry and the first NON-destructive one,
 * so the table's own reasoning is widened rather than stretched: the flag is
 * not a confirmation token here, it is the whole argument surface. A one-token
 * `['coord-pause']` grant would permit `ccd coord-pause <anything…>` — every
 * positional form the verb might ever grow — for a route the PWA reaches with
 * NO token of any kind (D-282 (was D-B4-9)). Enrolment is what makes dropping `--state` a
 * compile error on `LAWFUL_EXEC_WHITELIST` and a boot refusal, instead of a
 * green diff: `isExecAllowed` is prefix-matching ("tokens after the prefix are
 * unconstrained"), so no subset test can tell the two grants apart.
 *
 * `project-pool` (account pools) is the fourth, and it is `coord-pause`'s
 * argument again with a sharper edge: `--project` is not a confirmation token,
 * it is the verb's whole argument surface. The verb WRITES the tag, and as of
 * this wave's Task 5, ccd's `_pool_ok` is now CALLED — from `_ws_least_loaded`
 * and from `cmd_ws_add`'s refusal loop — so running `project-pool` can refuse
 * a fresh placement. Wiring it into the swap tick and the manual verbs is
 * wave 2b's. The grant is narrow because the policy already binds fresh
 * placement and widens further once wave 2b lands: a one-token
 * `['project-pool']` grant would permit every positional form the verb might
 * ever grow, reached (wave 3) from a route the PWA will hit with no box token
 * of any kind.
 *
 * The four docs verbs (native Docs reader, spec 2026-10-01 section 2 (a)) are
 * the next family, enrolled for `coord-pause`'s reason rather than
 * `ws-reap`'s. `docs-index`, `docs-tree` and `docs-show` read and write
 * nothing; `docs-fetch` writes one remote-tracking ref and ccd's own fetch
 * stamp. None takes a confirmation token, so the flag — `--all` for the
 * index, `--project` for the other three — is each verb's whole argument
 * surface. They are reached from session-gated routes (three GETs and one
 * POST) that carry no box token of any kind, and a bare grant would admit
 * every positional form a verb might grow while staying green in
 * `whitelist-subset.test.ts`'s layers 2 and 3, because the bare verb is a
 * genuine prefix of every argv the server builds. `g16`-`g19` are the other
 * side.
 *
 * Kept as data rather than a hardcoded `if` so the type below and the runtime
 * audit read the SAME source — the P2 failure mode (auditor and lookup asking
 * different questions) is the one to avoid while fixing P1.
 */
export const REQUIRED_VERB_FLAG = {
  'ws-reap': '--expect', 'ws-rename': '--session', 'coord-pause': '--state',
  'project-pool': '--project', 'route': '--session',
  'win-size': '--session', 'ws-reclaim': '--expect',
  'reclaim-pause': '--state', 'ws-expire': '--expect',
  'docs-index': '--all', 'docs-tree': '--project', 'docs-show': '--project', 'docs-fetch': '--project', 'docs-log': '--project',
  'docs-where': '--project',
  'docs-show-range': '--project',
  'docs-folder-read': '--label',
  'kit-homes': '--all',
  'kit-launches': '--all',
  'ws-collect': '--expect',
  'ws-orphan': '--expect',
  'ws-title': '--session',
  'ws-shed-deps': '--session',
  'ws-lease-mark': '--lease',
  'ws-lease-audit': '--lease',
  'testbox-remote': '--state',
  'scope-sweep-busy': '--state',
  'delegation-adopt': '--state',
  'project-add': '--name',
  'skill-ensure': '--wrapper',
  'pane-scope-stop': '--state',
  'pool-answer': '--session',
  'keep-awake': '--session',
} as const;
type GatedVerb = keyof typeof REQUIRED_VERB_FLAG;

/**
 * Verbs no prefix may ever START with, whatever follows them. `ws-rm` is the
 * unguarded legacy delete (no audit, no token, no confirmation) and `ws-gc`
 * carries `--prune`, which a prefix of `['ws-gc']` would permit outright.
 * Re-admitting either is caught cross-package today only by layer 3's
 * reachability check; listing them here makes it a compile error and a boot
 * failure as well, in the same pass that closes `--expect`.
 */
export const UNGRANTABLE_VERBS = ['ws-rm', 'ws-gc'] as const;
type UngrantableVerb = (typeof UNGRANTABLE_VERBS)[number];

/**
 * `never` for a lawful prefix, and the prefix itself (i.e. something that is
 * NOT `never`) for an unlawful one. Four unlawful shapes, all of them real:
 *
 *   * `[]`            — an EMPTY prefix. `isExecAllowed`'s `p.every(...)` is
 *                       vacuously true on it, so one empty prefix in the `ccd`
 *                       list grants every ccd verb that exists, `ws-rm` and
 *                       `ws-gc --prune` included. The widest possible grant,
 *                       written as the smallest possible diff.
 *   * `['ws-rm', …]`  — an ungrantable verb at the head.
 *   * `['ws-reap']`   — a gated verb with nothing after it.
 *   * `['ws-reap', x]`— a gated verb with the WRONG token after it (the shape a
 *                       plausible-looking edit produces: `--session`).
 *
 * `P` is a naked type parameter, so this distributes over the union of every
 * prefix in the table and one bad entry anywhere poisons the whole result.
 */
export type IllegalGrant<P> =
  P extends readonly [infer H, ...infer R]
    ? H extends UngrantableVerb
      ? P
      : H extends GatedVerb
        ? R extends readonly [infer F, ...unknown[]]
          ? F extends (typeof REQUIRED_VERB_FLAG)[H & GatedVerb] ? never : P
          : P
        : never
    : P;

/**
 * Mechanism 1 for VALUES, the counterpart of `ProvenGrantable` for keys:
 * evaluates to `W` while every prefix in it is lawful, and to `never` the
 * instant one is not — so the proof line below stops typechecking (TS2322).
 * Exported so `test/types/bypasses/g5..g8` can replay each unlawful shape
 * against the same machinery the real table is checked against, rather than
 * against a lookalike.
 */
export type LawfulGrants<W extends Record<string, readonly (readonly string[])[]>> =
  [IllegalGrant<W[keyof W][number]>] extends [never] ? W : never;

/** cmd -> allowed argv PREFIXES. `args` must begin with one of them; tokens
 *  after the prefix are unconstrained. One-token prefixes are exactly the old
 *  behaviour, so every pre-existing entry is bit-identical.
 *
 *  `as const satisfies ExecWhitelist` rather than a `: ExecWhitelist`
 *  annotation: `satisfies` keeps every excess-property and missing-key error
 *  the annotation gave (measured — a `gh` key is still TS2353 above AND below
 *  `ccd:`, a missing `ccd` key is still TS2741), while `as const` preserves the
 *  literal TUPLE types that `LawfulGrants` needs to see. Under the old
 *  annotation every prefix widened to `readonly string[]` and no type could
 *  tell `['ws-reap','--expect']` from `['ws-reap']`. */
export const EXEC_WHITELIST = {
  tmux: [['has-session'], ['list-panes'], ['capture-pane'], ['send-keys'], ['resize-window']],

  // NO `gh` KEY, DELIBERATELY. The host token carries the `repo` WRITE scope
  // (gh auth status: gist, read:org, repo, workflow) and there is no second
  // layer — no read-only credential, no cwd sandbox. Any `gh` entry makes this
  // list the sole control between the PWA and `gh pr merge`. `gh: [['api']]` is
  // strictly worse still: -X POST|PATCH|PUT creates, closes and merges PRs.
  // PR reads and the one PR write go through `ccd` verbs, whose args[0] has no
  // write sibling reachable by changing args[1]. See whitelist-noghosts.test.ts.
  //
  // `ws-rm` is GONE from this list: it is the unguarded legacy verb and the PWA
  // must not be able to emit it. `ws-reap` replaces it and is pinned to carry
  // `--expect`, so an UNCONFIRMED reap cannot cross the wire at all.
  // `clip` is GONE: dead grant, no server call site emits it.
  // `ws-gc` is absent and must stay absent: ['ws-gc'] would permit `--prune`.
  ccd: [
    ['start'], ['enable'], ['ensure'], ['stop'], ['swap'], ['ws-add'],
    // `forget` removes a dead NON-workspace session's registry entry and
    // nothing else — no worktree, no branch, no transcript, no clips. Every
    // gate that decides it (not a workspace, not held, not alive) is ccd's
    // own, re-proven on the box; the grant is one token wide because the verb
    // takes nothing but the id. It is not ws-rm by another name: ws-rm tears
    // down a WORKSPACE (worktree + branch), which is exactly what forget
    // refuses to touch.
    ['forget'],
    // `hibernate` (D-5242) stops a long-idle session cleanly, journalled as deliberate; `ensure` wakes it. One token
    // wide for `forget`'s reason: the verb takes the id and a dec, and every gate that decides it (live idle, no
    // draft, the turn marker's `bg` and `crons` both 0, no hold, no opt-out, no fresh swap, nobody attached) is ccd's
    // own, re-measured on the box at the act.
    ['hibernate'],
    // `limit-wait` (D-8123) is the operator's "Wait until reset" choice on a session the limit watchdog found no room for:
    // one registry-line append to an OPEN `$REG/<id>.limitwait`, refused `not-waiting` otherwise. One token wide for `forget`'s
    // reason: the verb takes the id and nothing else, ccd re-asserts exact arity and the id grammar, and it moves no session
    // and sends no key. The server sends it only behind `ccd caps`' `limit-wait`.
    ['limit-wait'],
    ['pr-state', '--session'],
    ['pr-state', '--project'],
    // D-6784: the checks lane's read-only PR read; the verb takes only --project and --sessions.
    ['pr-landing', '--project'],
    // D-7378: the bounded train prover; it takes only --project (and ccd's own --max default), reads GitHub and keeps
    // train proofs in the registry, nothing else.
    ['pr-train-prove', '--project'],
    ['pr-open',  '--session'],
    // D-8147: the visibility reader; one `gh api` read of a project's repository, nothing written.
    ['repo-visibility', '--project'],
    // D-8147: the template PR; a branch and a pull request adding one file, never a push to the default branch.
    ['pr-template', '--project'],
    ['ws-archive', '--session'],
    ['ws-restore', '--session'],
    ['ws-audit', '--session'],
    ['ws-reap',  '--expect'],   // load-bearing: no reap without a confirmation token
    // CHILD-WORKSPACE RECLAMATION (spec 2026-09-22 §5.5): the one destructive
    // verb the SERVER sends with no human in the path. Granted on its
    // confirmation token for ws-reap's own reason — a bare `['ws-reclaim']` is
    // not a narrower grant, it permits an UNCONFIRMED reclaim of any id — and
    // ENROLLED in `REQUIRED_VERB_FLAG` above, so that narrowing is a TS2322
    // and a boot refusal (g13). ccd re-proves the token inside the reap lock,
    // and refuses `not-a-child` unless the box's `.child` marker equals the
    // `--child-of` the server composed. `ws-audit --reclaim` needs NO grant of
    // its own: it rides `['ws-audit','--session']`, and it destroys nothing.
    ['ws-reclaim', '--expect'],
    // ARCHIVED-WORKSPACE EXPIRY (workspace lifecycle spec 2026-09-24 §5.3): ws-reclaim's sibling, the second
    // destructive verb the SERVER sends with no human in the path. Granted on its confirmation token for the same
    // reason, ENROLLED in `REQUIRED_VERB_FLAG` above (g15), and its audit rides `['ws-audit','--session']`. ccd
    // re-proves the token — which binds the archive's epoch — inside the reap lock.
    ['ws-expire', '--expect'],
    ['ws-attic', '--session'],
    // The workspace-hold pair. The spec's "zero new agent whitelist grants"
    // bullet is about KEYS — no `gh`, no new command — and its own next clause
    // names the two verbs as this branch's only new argv surface. A verb the
    // server builds and the agent does not grant is not a narrower policy: in
    // remote mode `POST /hold`/`/release` would answer `502 {stderr:
    // 'forbidden'}` for every session, forever, while `/archive` and
    // `/restore` on the same actions sheet kept working (review finding 1).
    // Both are registry-file writes/unlinks, non-destructive, and a hold only
    // ever REFUSES ws-rm/ws-reap — granting them widens nothing that deletes.
    ['ws-hold',    '--session'],
    ['ws-release', '--session'],
    // The pause marker's writer (Build 4, spec §4.2), granted on the pair's own
    // argument: `$REG/coordinator-paused` is a registry-file write/unlink,
    // non-destructive, and granting it widens nothing that deletes. The server
    // may write only `~/.cc-clips` on the fleet host and `FleetIO` has no
    // unlink at all, so raising or clearing that marker is not a mutation that
    // exists server-side — the same gap `ws-hold`/`ws-release` were minted for.
    //
    // And the sentence that pair does not have: this verb is ENROLLED in
    // `REQUIRED_VERB_FLAG` above. `--state` is not a confirmation token, it is
    // the verb's whole argument surface, and a one-token grant would permit
    // every positional form it might ever grow — reached from a route that
    // carries no token of any kind (D-282).
    ['coord-pause', '--state'],
    // The reclaim kill-switch's writer (child-reclamation wave 4, spec §5.8),
    // granted on `coord-pause`'s argument exactly: `$REG/reclaim-paused` is a
    // registry-file write/unlink, non-destructive, and granting it widens
    // nothing that deletes — the file can only STOP a deletion. The server may
    // write only `~/.cc-clips` here and `FleetIO` has no unlink, so the marker
    // is raised through this verb or not at all.
    //
    // ENROLLED in `REQUIRED_VERB_FLAG` above: `--state` is the verb's whole
    // argument surface, reached from `POST /api/coord/reclaim-pause`, which
    // carries no box token. A bare `['reclaim-pause']` would admit every
    // positional form the verb might grow and stay green in
    // `whitelist-subset.test.ts`'s layers 2 and 3 (g14 is the other side).
    ['reclaim-pause', '--state'],
    // The test box switch's writer (test box plan TB9, D-7411; spec 2026-10-28 §2.7), granted on `coord-pause`'s
    // argument exactly: `$REG/testbox-remote-live` is a registry-file write/unlink, non-destructive, and the server
    // may write only `~/.cc-clips` here, so the marker is raised through this verb or not at all. ENROLLED in
    // `REQUIRED_VERB_FLAG` above: `--state` is the verb's whole argument surface, and a bare `['testbox-remote']`
    // would admit every positional form it might grow (g24 is the other side).
    ['testbox-remote', '--state'],
    // The pane-scope stop's switch writer (D-7902), granted on `coord-pause`'s argument exactly:
    // `$REG/pane-scope-stop-live` is a registry-file write/unlink, non-destructive (it arms a stop the next deliberate
    // stop makes, never one now), and the server may write only `~/.cc-clips` here, so the marker is raised through
    // this verb or not at all. ENROLLED in `REQUIRED_VERB_FLAG` above: `--state` is the verb's whole argument surface,
    // and a bare `['pane-scope-stop']` would admit every positional form it might grow (g27 is the other side).
    ['pane-scope-stop', '--state'],
    // The sweep's busy arm switch (D-7994), granted on `testbox-remote`'s argument exactly: `$REG/scope-sweep-busy-live` is
    // a registry-file write/unlink, and the verb stops nothing itself. ENROLLED in `REQUIRED_VERB_FLAG` above (g27 is the
    // other side).
    ['scope-sweep-busy', '--state'],
    // The delegation lane's adoption switch (D-8112), granted on `scope-sweep-busy`'s argument exactly: `$REG/delegation-adopt`
    // is a registry-file write/unlink, and the verb keeps or removes nothing itself; the server sends it only after its door's
    // refusal rule (D-8113). ENROLLED in `REQUIRED_VERB_FLAG` above (g28 is the other side).
    ['delegation-adopt', '--state'],
    // The project pool tag's writer (account pools, spec §5.4.2), granted on
    // `coord-pause`'s own argument: `$REG/pools/<project>` is a registry-file
    // write/unlink, non-destructive, and granting it widens nothing that
    // deletes. The server may write only `~/.cc-clips` on the fleet host and
    // `FleetIO` has no unlink at all, so setting or clearing a tag is not a
    // mutation that exists server-side — the same gap `ws-hold`/`ws-release`
    // and `coord-pause` were minted for.
    //
    // ENROLLED in `REQUIRED_VERB_FLAG` above, for `coord-pause`'s reason and
    // then some: prefix matching leaves everything after the granted tokens
    // unconstrained, so an unenrolled `['project-pool']` would admit every
    // positional form the verb might grow — and now that Task 5 has wired
    // `_pool_ok` into fresh placement, this verb already decides WHERE new
    // work may be PLACED, not merely whether it is paused; wave 2b still owes
    // that same decision on the swap tick and the manual verbs.
    ['project-pool', '--project'],
    // The routing record's writer (routing spec 2026-09-14 §5.3), granted on
    // `coord-pause`'s terms: `$REG/<id>.<field>` writes, non-destructive,
    // nothing server-side can perform them (`FleetIO` writes only
    // `~/.cc-clips`). ENROLLED in `REQUIRED_VERB_FLAG` for the same reason —
    // prefix matching leaves the tail unconstrained, so an unenrolled
    // `['route']` would admit every positional form the verb might grow, from
    // a route with no token of any kind. No `--apply` token in this slice.
    ['route', '--session'],
    // Unattended caller (FleetWatcher's naming sweep): the flag is what keeps
    // this grant two tokens wide instead of one, and REQUIRED_VERB_FLAG is what
    // makes losing it a boot refusal rather than a widening nobody notices.
    ['ws-rename',  '--session'],
    // The terminal drawer's un-pin (wave 2, spec §6.1). `tmux set-option` is
    // NOT granted and must never be: prefix matching leaves every token after
    // a granted prefix unconstrained, so `['tmux','set-option']` would permit
    // setting ANY option on ANY target of the shared server — and `set` is that
    // command's own alias (`tmux list-commands` on tmux 3.4 prints `set-option
    // (set)` and `set-window-option (setw)`), which is why
    // `whitelist-subset.test.ts` pins the granted tmux verbs EXACTLY rather
    // than refusing one spelling of one of them.
    //
    // WHAT THIS TABLE ENFORCES IS THE SPELLING AT `args[0]`, NOT THE
    // CAPABILITY, and the sentence that stood here claimed the stronger thing.
    // `isExecAllowed` compares a granted PREFIX and leaves every later token
    // free, and tmux treats a bare `;` ARGV ELEMENT as its own command
    // separator with no shell involved. Measured 2026-09-16:
    // `isExecAllowed('tmux', ['has-session','-t','x',';','set-option','-g',
    // 'window-size','manual'])` returns TRUE, and on a private `-L` socket
    // that argv really runs both commands — `show-options -g window-size`
    // went `latest` -> `manual`.
    //
    // WHAT KEEPS IT UNREACHABLE IS THE CALL CONVENTION, not this table. Every
    // tmux argv in `server/src/exec.ts` is a literal token array, and each
    // wire-supplied value lands as a SINGLE token (`tmuxTarget(id)`, and
    // `sendLiteral`'s text in the one slot after `-l`), so nothing on the wire
    // can contribute a `;` of its own: measured on the same socket, both
    // `send-keys -t <s> -l ';'` and `send-keys -t <s> -l '; set-option -g
    // window-size manual'` leave the global at `latest`, and a `;` inside a
    // `resize-window -x` value is refused `width invalid`. Hardening
    // `isExecAllowed` is OUT of this wave's scope by ruling — it is the single
    // function gating the whole PWA→fleet path, and changing it after the
    // reviews had run would ship an unreviewed change to it. Wrapping the
    // one option this program needs in a ccd verb keeps the mutation two tokens
    // wide and puts the validation on the box, where `cmd_win_size` re-states
    // `shared/roster.ts`'s ID_RE as a bash class and enforces it BEFORE any
    // target is built — and then anchors that target with tmux's exact-match
    // `=`, because `-t` is an fnmatch PATTERN and a well-formed id that names
    // no session would otherwise resolve to a DIFFERENT live one (D-2780).
    //
    // This is a FLEET-CONTROL verb, which is why it is outside CLAUDE.md's
    // "zero new ccd verbs for coordination mutation" — that rule is about the
    // coord surface (mail, runs, claims), and this touches none of it.
    //
    // ENROLLED in `REQUIRED_VERB_FLAG` above, for `coord-pause`'s reason and
    // then some: `--session` is not a confirmation token, it is half the verb's
    // whole argument surface, and the door it is reached from is as open as
    // `coord-pause`'s with one more hazard on top. `GET /ws/pty/:id` (wave 3)
    // carries no box token at all, as `coord-pause`'s route does not (D-282);
    // and its `:id` is a PATH PARAM THAT HANDLER VALIDATES NOWHERE — measured
    // over the whole handler body in `server/src/server.ts`, which destructures
    // `req.params` and hands the id straight to `resizeWindow` and `spawnPty`,
    // with no id-class test, no roster lookup and no 400 in it. So ccd's own
    // `cmd_win_size` gate is the whole of what stands behind this grant, which
    // is exactly why the grant stops at the flag. (An earlier draft of this
    // sentence said the id "arrives off a JSON-parsed websocket frame": that is
    // false — the only frame that handler parses carries `type`/`data`/`cols`/
    // `rows` and no id — and it understated the hazard. Wave 3's own plan lists
    // validating `:id` as work it will do, not as something already done.) A bare `['win-size']`
    // would admit every positional form the verb might grow, and is invisible
    // to layer 2 and to layer 3's reachability check in
    // `whitelist-subset.test.ts` — `['win-size']` is a genuine prefix of the
    // argv the server builds — which is why that file also carries an explicit
    // `win-size is grantable ONLY with --session` case, and why the enrolment
    // above exists: one of the two is in a different package from the other.
    ['win-size',   '--session'],
    // The read-only pool answer for one session's account (Overlord W1 pool set, plan Task 6): it writes nothing and
    // reads the session's registry fields only. ENROLLED in `REQUIRED_VERB_FLAG` above on `--session`, which is its
    // whole argument surface (g29 is the other side), so the wire cannot widen it to another form; an older agent
    // without this row refuses it `forbidden`, which the server reads as `ran: false`, never as an answer.
    ['pool-answer', '--session'],
    // The Overlord's sleep markers (Overlord W1 ccd arms, plan Task 3; spec §3.2, C4): `ccd keep-awake --session <id>
    // --state on|off` sets or clears one session's `.no-hibernate` and `.no-roll`, holding keep-awake's own stamp. A
    // registry-file write and unlink, non-destructive, on `coord-pause`'s argument: the server may write only `~/.cc-clips`
    // there, so the markers are raised through this verb or not at all. ENROLLED in `REQUIRED_VERB_FLAG` on `--session`
    // (g30 is the other side), so the wire cannot reach it with a positional tail. Forbidden to every session.
    ['keep-awake', '--session'],
    // NATIVE DOCS READER (spec 2026-10-01 section 2 (a), docs W2): the four
    // verbs `docs-v1` names, each ENROLLED in `REQUIRED_VERB_FLAG` above on the
    // flag that is its whole argument surface (g16-g19 are the other side).
    // Every token after the flag is unconstrained here; the exact argv is
    // ccd's (a usage die on any other shape) and the server's layer-2c table.
    // The fleet-wide listing: `--all` is its only argument.
    ['docs-index', '--all'],
    // One project's listing, at the origin default or at `--ref R`.
    ['docs-tree',  '--project'],
    // One file's bytes. ONE grant reaches BOTH argv shapes: committed (12
    // tokens after the verb) and draft (14).
    ['docs-show',  '--project'],
    // The one docs verb that writes: a fetch of one branch from origin.
    ['docs-fetch', '--project'],
    // One doc's history (rich-docs spec G4; the server sends it behind its own cap token): read-only, 8 tokens, ENROLLED above on
    // `--project` like the four; ccd dies with usage on any other shape.
    ['docs-log',   '--project'],
    // Which branches carry one docs path (W88, behind `docs-where-v1`): read-only, 6 tokens after the verb, ENROLLED above
    // on `--project` like the rest. PREFIX DATA ONLY (the coordinator's E11 ruling): no value check in the agent; ccd
    // refuses every other shape by position before any git call, and the server's builder emits only admitted values.
    ['docs-where', '--project'],
    // One file's bytes above the show caps, as a snapshot prepare and then frames (X2 P1, behind `docs-range-v1`):
    // read-only on the project, ENROLLED above on `--project`; its argv shapes are ccd's (a usage die on any other).
    ['docs-show-range', '--project'],
    // The outside-folder registry (X2 spec 2026-11-18 section 7, P2.1, behind `docs-folders-v1`): `docs-folder` is a
    // multi-flag verb, NOT enrolled in `REQUIRED_VERB_FLAG` (as `ws-audit`, `pr-state` and `ws-archive`): three grants each
    // name their flag as the second token, so a bare `docs-folder` matches none. `--list` reads the registry; `--add` and
    // `--remove` are its one writer's, server-composed only (the verb is forbidden to every session, in every form).
    ['docs-folder', '--list'],
    ['docs-folder', '--add'],
    ['docs-folder', '--remove'],
    // One read of a registered folder (X2 spec section 7, P2.2, behind `docs-folders-v1`): a tree, a show, a snapshot prepare
    // or a frame, read-only, ENROLLED above on `--label`; ccd resolves the label from its registry and dies with usage on any
    // other shape.
    ['docs-folder-read', '--label'],
    // The census of the rostered account homes (Kit W1 A6, behind `kit-homes-v1`): read-only, one JSON line of names only,
    // ENROLLED above on `--all` as `docs-index` is; ccd dies with usage on any other shape and writes nothing.
    ['kit-homes', '--all'],
    // The census of the live kit launches (Kit W3 PR B, behind `kit-launches-v1`): read-only, one JSON line of names and counts,
    // ENROLLED above on `--all` as `kit-homes` is; ccd dies with usage on any other shape and writes nothing.
    ['kit-launches', '--all'],
    // THE CHILD TEMP-ROOT COLLECTOR (child reclamation spec 2026-09-22 §5.10): the fourth destructive verb, and the third
    // the SERVER sends with no human in the path — on a witnessed child temp root whose workspace is gone. Granted on its
    // confirmation token for ws-reclaim's reason, ENROLLED in `REQUIRED_VERB_FLAG` above (g20), and its audit rides
    // `['ws-audit','--session']`. ccd recomputes the token and compares it inside the reap lock before anything moves.
    ['ws-collect', '--expect'],
    // THE ORPHAN LANE (fleet disk retention spec 2026-10-23 §2.3, D-6630). `ws-audit --orphans` is the read-only census of
    // linked worktrees no registry row names; `ws-audit --orphan-hex` answers one tree's ladder and mints the token the act
    // re-proves. Neither destroys anything, and neither is gated in `REQUIRED_VERB_FLAG` (`ws-audit` is not). `ws-orphan`
    // IS destructive, so it is ENROLLED there on `--expect` (its confirmation token leads); `--rescue` and the dec trail.
    // `ws-orphan` is not in `UNGRANTABLE_VERBS`: its only lawful form is the token-led one.
    ['ws-audit', '--orphans'],
    ['ws-audit', '--orphan-hex'],
    ['ws-orphan', '--expect'],
    // THE DEPS-SHED ARM (D-7278; design note 2026-10-28 §4). `ws-shed-deps` removes a sleeping session's git-ignored,
    // untracked dependency directories after the box re-proves the sleep, the class, its floor and git's own list, so it
    // is ENROLLED in `REQUIRED_VERB_FLAG` on `--session`: no bare form is grantable. It carries no token (what it removes
    // is rebuildable, and every rung is re-read at the act); `--class`, `--dry-run` and the dec trail.
    ['ws-shed-deps', '--session'],
    // THE LEASE CARRIER (delegation broker wave 5, PR1). `ws-lease-mark --lease <id> ...` writes one delegation lease's
    // carrier file on the box, the server's mark of a generation it has journalled. It is ENROLLED in
    // `REQUIRED_VERB_FLAG` on `--lease`, the flag that names the one lease it may write, so no bare form is grantable.
    ['ws-lease-mark', '--lease'],
    // THE LEASE AUDIT (delegation broker wave 5, PR2). `ws-lease-audit --lease <id> --generation <n> [--holders]` is the
    // read-only measure of one leased tree: it writes nothing to any durable path (its residuals, scratch files under
    // $TMPDIR and a configured clean filter, are named in `ccd/lib/delegation-lease.sh`). It is ENROLLED in
    // `REQUIRED_VERB_FLAG` on `--lease` all the same, so a bare grant cannot admit an audit of any lease the server was
    // talked into naming.
    ['ws-lease-audit', '--lease'],
    // THE COLLECTOR'S LOOSE ARM (fleet disk retention spec 2026-10-23 §2.4, D-6626). Two read-only `ws-audit` modes: the
    // census of the entries directly under the scratch root (names as hex) and one such entry's audit, which mints the
    // token. Neither destroys anything, and neither is gated in `REQUIRED_VERB_FLAG` (`ws-audit` is not). The loose VERB
    // rides `['ws-collect','--expect']` above (its token leads), so it takes no prefix of its own.
    ['ws-audit', '--collect-census'],
    ['ws-audit', '--loose-hex'],
    // RENAME AN EXISTING WORKSPACE (named workspaces S9, design 2026-10-20 §6): `ws-title --session <id> (--title <text>
    // | --clear)` writes a workspace's operator title and its `named` marker, or removes both, and nothing else — no
    // worktree, branch, transcript or session is touched. Granted on `--session` and ENROLLED in `REQUIRED_VERB_FLAG`
    // above for `route`'s and `win-size`'s reason: the flag is the verb's whole argument surface, a bare grant would
    // admit every positional form it might grow, and the id it names is the PWA's. ccd re-proves every gate on the box
    // (a real session, a workspace and not a main checkout, a clean title).
    ['ws-title', '--session'],
    // ADD A PROJECT (add-project spec 2026-11-04 §4): `project-add --name <n> (--url <github-url> | --empty)` clones a
    // GitHub repository, or `git init`s an empty one, into a NEW directory under the projects root, and nothing else:
    // it refuses an existing name, and its failure removes only its own temp directory. Granted on `--name` and
    // ENROLLED in `REQUIRED_VERB_FLAG` above for `ws-title`'s reason: the flag is the verb's whole argument surface. ccd
    // re-proves the name and the url (two exact github.com shapes) on the box; the clone is the agent's only way to a
    // `git clone`, since `git` is a forbidden exec command.
    ['project-add', '--name'],
    // SELF-INSTALL OF THE SKILLS (D-8126, wave A7): `skill-ensure --wrapper <id>` runs the two skill installers the deploy ships
    // against ONE rostered account's config dir and prints one JSON line; the server calls it where a dispatch measured the
    // worker skill absent. Granted on `--wrapper` and ENROLLED in `REQUIRED_VERB_FLAG` above for `project-add`'s reason: the
    // flag is the verb's whole argument surface, and a bare grant would admit every positional form it might grow. ccd
    // re-proves the id class and the roster on the box and refuses anything else at exit 2 before it writes a byte.
    ['skill-ensure', '--wrapper'],
  ],
} as const satisfies ExecWhitelist;

/**
 * The proof line. Typed `LawfulGrants<…>`, so it is the real table's own type
 * while every prefix is lawful and `never` the moment one is not — which makes
 * `['ws-reap']`, `['ws-reap','--session']`, `['ws-rm', …]` and `[]` COMPILE
 * ERRORS on this line rather than green diffs (verify round 2, P1).
 *
 * Consumed as `auditExecWhitelist`'s default argument, exactly as
 * `GRANTABLE_COMMANDS` is consumed by its body — a live constant on the real
 * path, not an unused type test a tidy-up could delete without noticing.
 */
const LAWFUL_EXEC_WHITELIST: LawfulGrants<typeof EXEC_WHITELIST> = EXEC_WHITELIST;

// The list is exported so a different package can assert its keys; freezing it
// (outer object, each prefix list, each prefix) means "exported for reading"
// stays true at RUNTIME too. Same reasoning as the mint-site freeze in
// `server/src/ccdargv.ts`: the type already forbids `EXEC_WHITELIST.ccd.push`,
// and the freeze is what stops the untyped shapes — `as any`, a `JSON.parse`
// result, array covariance — from reaching in and widening the list in place.
//
// Driven off `EXEC_COMMANDS` rather than `Object.values`: with the literal
// (`as const`) type above, `Object.values` falls to its `(o: {}): any[]`
// overload and both loop variables become `any`, which would silently
// un-typecheck the freeze itself.
for (const cmd of EXEC_COMMANDS) {
  const prefixes: readonly (readonly string[])[] = EXEC_WHITELIST[cmd];
  for (const prefix of prefixes) Object.freeze(prefix);
  Object.freeze(prefixes);
}
Object.freeze(EXEC_WHITELIST);

/** Every message this audit emits — fatal or not — carries the same prefix the
 *  rest of the agent logs with (`index.ts`), so whatever ends up printing it
 *  (node's uncaught-exception dump for the module-load throw, journald for the
 *  warning) shows up under `journalctl -u ccrc-agent | grep ccrc-agent:` next
 *  to every other line the agent ever wrote. See `refuseToBoot`. */
const LOG_PREFIX = 'ccrc-agent:';

/**
 * WHY THIS KILLS THE PROCESS, and where the line is drawn (verify round 2,
 * item 3 — the reviewer's availability objection, answered rather than waved
 * through).
 *
 * The objection is real and it is not theoretical: this box runs 11 live
 * sessions, and a module-load throw converts a class of future mistake from a
 * red test suite into a fleet-wide outage. So the audit no longer treats every
 * discrepancy the same way. The rule, stated once and applied below:
 *
 *   **Refuse to boot for OVER-permission. Never refuse to boot for UNDER-
 *   permission.**
 *
 * Over-permission (a forbidden key, an undeclared key, a prefix that grants
 * more than it names) is a control failure: the agent would be serving a
 * capability nobody in this file declared, and there is no second credential
 * behind it. A dead agent is loudly, obviously broken and takes one operator
 * minute to diagnose from the message below; a live agent with a `gh` grant or
 * a token-free `ws-reap` is silently, unrecoverably worse. That trade is worth
 * making, and it is the only trade this throw makes.
 *
 * Under-permission (a declared command with no entry; a value that is not a
 * prefix list at all) cannot escalate anything — the worst case is one route
 * answering 502 on the fleet. That is exactly the "dead agent" cost the
 * reviewer objected to, paid for a defect that CANNOT be a security failure, so
 * it is now a loud non-fatal error instead (see the `missing` branch). It is
 * also already caught three other ways before it could ever reach a host:
 * `Record<ExecCommand, …>` makes it TS2741 (fixture `g4-missing-declared-key`),
 * `whitelist-structural.test.ts` asserts it, and layer 3 of the server's
 * `whitelist-subset.test.ts` fails on the missing grant.
 *
 * DIAGNOSABILITY: the throw happens while this ESM module is being evaluated,
 * i.e. before `index.ts`'s body runs at all — so the `unhandledRejection`
 * backstop there cannot swallow it (a static import is evaluated before the
 * importing module's first statement), node prints the message and the stack to
 * stderr, and the process exits non-zero. The message names the offending key
 * or prefix, says what the rule is, and carries `LOG_PREFIX`. Disclosed
 * residual: if the static `import { startAgent } from './server.js'` in
 * `index.ts` were ever converted to a dynamic `await import()` inside a `try`,
 * that backstop COULD catch this and keep a widened agent alive. Nothing does
 * that today and nothing should.
 */
function refuseToBoot(message: string): never {
  throw new Error(`${LOG_PREFIX} ${message} Refusing to start.`);
}

/** The under-permission half: say it loudly, keep serving. */
function reportNonFatal(message: string): void {
  console.error(`${LOG_PREFIX} ${message} Continuing — this cannot grant anything.`);
}

/**
 * Mechanism 3 of the no-`gh` pin: a RUNTIME self-audit, run once at module
 * load (see the call directly below), which throws — so the agent refuses to
 * boot rather than serving a widened list.
 *
 * This is deliberately not a test and deliberately not a type. `ccdargv.ts`
 * discloses that a nominal brand cannot stop a deliberate cast, array
 * covariance, or an `any`-typed value; none of those help here, because this
 * reads the ACTUAL object at runtime, after every cast has already happened. It
 * also survives the case no type can reach at all: someone editing the compiled
 * `dist/whitelist.js` on the fleet host.
 *
 * Three separate questions, because they fail differently: a `gh` key is a
 * security failure; a key that is merely absent from `GRANTABLE_COMMANDS` is
 * drift that would otherwise ship as a silent 502; and — new in verify round 2,
 * P1 — a prefix VALUE that grants more than its name says is a security failure
 * that the old key-only audit could not see at all.
 *
 * Takes the object as a parameter, defaulted, so the pinning test can hand it a
 * real widened whitelist and observe the real throw — rather than asserting
 * only that today's list is fine, which would be a pin that cannot fail.
 */
export function auditExecWhitelist(
  whitelist: Readonly<Record<string, unknown>> = LAWFUL_EXEC_WHITELIST,
): void {
  // `Reflect.ownKeys`, NOT `Object.keys` (verify round 2, P2). `Object.keys`
  // returns own ENUMERABLE keys; `isExecAllowed` looks a command up with
  // `Object.hasOwn`, which is own ENUMERABLE-OR-NOT. The verifier measured the
  // gap: one line —
  //   Object.defineProperty(EXEC_WHITELIST, 'gh', { value: [['pr','merge']], enumerable: false })
  // — and `isExecAllowed('gh', ['pr','merge','1'])` answered TRUE while this
  // audit, the server's cross-package `Object.keys` assertion and both type
  // mechanisms all reported a clean two-key list. An auditor must consult
  // EXACTLY what the lookup consults. Symbol keys are stringified rather than
  // dropped, so a symbol-keyed grant lands in the drift branch instead of
  // vanishing (and `String(sym)` is the one conversion that does not throw).
  const keys = Reflect.ownKeys(whitelist).map((k) => (typeof k === 'symbol' ? String(k) : k));

  const forbidden = keys.filter((k) => (FORBIDDEN_COMMANDS as readonly string[]).includes(k));
  if (forbidden.length > 0) {
    refuseToBoot(
      `EXEC_WHITELIST grants a forbidden command: ${forbidden.join(', ')}. ` +
      'The host gh token carries the repo WRITE scope and there is no second ' +
      'credential; a gh grant makes this list the sole control between the PWA ' +
      'and `gh pr merge`. See whitelist.ts.',
    );
  }

  const declared: string[] = [...GRANTABLE_COMMANDS].sort();
  const actual: string[] = [...keys].sort();
  const extra = actual.filter((k) => !declared.includes(k));
  const missing = declared.filter((k) => !actual.includes(k));
  if (extra.length > 0) {
    refuseToBoot(
      `EXEC_WHITELIST keys drifted from EXEC_COMMANDS: have [${actual.join(', ')}], ` +
      `declared [${declared.join(', ')}]. Undeclared grant(s): ${extra.join(', ')}.`,
    );
  }
  if (missing.length > 0) {
    reportNonFatal(
      `EXEC_WHITELIST keys drifted from EXEC_COMMANDS: have [${actual.join(', ')}], ` +
      `declared [${declared.join(', ')}]. Missing grant(s): ${missing.join(', ')} — ` +
      'every route that needs one will answer 502.',
    );
  }

  // THE VALUES (verify round 2, P1). Everything above this line reads the key
  // SET, which is why deleting `--expect` from the one grant whose comment
  // calls it load-bearing was invisible to every non-test mechanism.
  for (const key of actual) {
    const prefixes: unknown = whitelist[key];
    if (!Array.isArray(prefixes)) {
      // Under-permission: `isExecAllowed`'s own `Array.isArray` guard answers
      // false for this command, so it grants nothing. Loud, not fatal.
      reportNonFatal(`EXEC_WHITELIST['${key}'] is not a list of argv prefixes, so nothing is grantable under it.`);
      continue;
    }
    for (const prefix of prefixes as unknown[]) {
      if (!Array.isArray(prefix) || (prefix as unknown[]).some((t) => typeof t !== 'string')) {
        // Fatal, and this one IS over-permission-shaped: a non-array prefix
        // makes `p.every` THROW inside the lookup rather than answer, which is
        // the destructive-F7 bug class the prototype guards were added for.
        refuseToBoot(`EXEC_WHITELIST['${key}'] contains a prefix that is not a list of string tokens.`);
      }
      const tokens = prefix as string[];
      if (tokens.length === 0) {
        refuseToBoot(
          `EXEC_WHITELIST['${key}'] contains an EMPTY prefix, which grants every ` +
          `${key} subcommand that exists — ws-rm and ws-gc --prune included.`,
        );
      }
      const [verb, second] = tokens;
      if ((UNGRANTABLE_VERBS as readonly string[]).includes(verb!)) {
        refuseToBoot(
          `EXEC_WHITELIST['${key}'] grants the ungrantable verb '${verb!}' ` +
          `(${tokens.join(' ')}). ws-rm is the unguarded legacy delete and ws-gc carries --prune.`,
        );
      }
      const required = (REQUIRED_VERB_FLAG as Readonly<Record<string, string>>)[verb!];
      if (required !== undefined && second !== required) {
        refuseToBoot(
          `EXEC_WHITELIST['${key}'] grants '${tokens.join(' ')}', but '${verb!}' is only ` +
          `grantable with '${required}' immediately after it. Dropping the flag widens the ` +
          `grant to the verb's whole positional argv surface — for ws-reap that is an ` +
          `UNCONFIRMED destructive call; for every gated verb it is an argv surface nobody declared.`,
        );
      }
    }
  }
}

auditExecWhitelist();

/**
 * Requires an EXACT match against the bare command name (`tmux`/`ccd`) —
 * NOT a basename match. Basename matching would let an absolute path like
 * `/tmp/x/tmux` or a fleet checkout's own `.../some-repo/ccd` whitelist the
 * same as the real binary, as long as the last path segment happened to
 * match and the subcommand was whitelisted — weaker than "whitelist"
 * implies. Any `cmd` containing `/` is rejected outright. Also guards
 * against non-string/non-array wire values (see `canonicalize`'s comment
 * for why: an untyped WS frame reaching a node:path call unchecked is a
 * process-crashing bug class, and `path.basename`/`args[0]` on the wrong
 * type throws synchronously).
 *
 * PROTOTYPE-NAMED COMMANDS (final review, gates finding 6 / destructive F7).
 * `EXEC_WHITELIST` is an object literal, so the old `EXEC_WHITELIST[cmd]`
 * returned an INHERITED value for `constructor`, `__proto__`, `toString`,
 * `valueOf`, `hasOwnProperty`, `isPrototypeOf`, `propertyIsEnumerable` and
 * `toLocaleString` — truthy, so `if (!prefixes) return false` did not fire, and
 * `prefixes.some(...)` threw `TypeError: prefixes.some is not a function`
 * (measured on all eight). It failed CLOSED — the throw is a rejection that
 * `server.ts`'s `handleReq(...).catch(...)` turns into a `fail` frame — so this
 * was never an escalation, and it is pre-existing: the pre-branch
 * `allowedSubs.includes(sub)` had the identical hazard. But a throw is the
 * wrong answer to "is this allowed?", and it is one tidy-up `try { … } catch`
 * away from becoming a real hole, in a function whose own siblings
 * (`canonicalize`, `checkPath`) were already hardened against exactly this
 * class. Two independent guards now answer it: `Object.hasOwn` (the
 * semantically correct question — is this a key we DECLARED?) and
 * `Array.isArray` (the structural one — an inherited function or prototype
 * object is not a prefix list). Either alone suffices; both are cheap.
 */
export function isExecAllowed(cmd: string, args: string[]): boolean {
  if (typeof cmd !== 'string' || cmd.length === 0 || cmd.includes('/')) return false;
  // DECLARED, not merely present (verify round 2, P2). `Object.hasOwn` alone
  // asks "is there an own property?", which a single
  // `Object.defineProperty(EXEC_WHITELIST, 'gh', { enumerable: false, … })`
  // answers yes to while every key-set mechanism in this file reports a clean
  // two-key list. `GRANTABLE_COMMANDS` is the CLOSED declared set, so this line
  // asks the question the whole file is about — and it means the lookup and the
  // audit now consult the same thing, which was the substance of P2. `hasOwn`
  // stays as the second guard: it is the one that survives GRANTABLE_COMMANDS
  // being widened, and neither is expensive.
  //
  // THIS LINE IS NOT PINNED BY ANY TEST, AND CANNOT BE. Stated here because
  // round 2's report folded it into a measurement of the OTHER half of that
  // fix (the auditor's `Reflect.ownKeys`), which reads as coverage it does not
  // have; verify round 3, P3 caught that. Delete the line and the agent suite
  // is 191/12, `tsc -p agent` is clean and the server's cross-package check is
  // 39/39. The reason is structural, not an oversight: for the two guards to
  // disagree, `EXEC_WHITELIST` would need an OWN key that is not in
  // `GRANTABLE_COMMANDS`, and there is no reachable state in which it has one.
  // The literal's keys are `Record<ExecCommand, …>` (compile error otherwise),
  // `auditExecWhitelist()` runs at module load over `Reflect.ownKeys` and
  // refuses to boot on an undeclared key, and the object is `Object.freeze`d
  // before any test can run — so a distinguishing input cannot be constructed
  // from outside, and one constructed INSIDE the module (a
  // `Object.defineProperty(EXEC_WHITELIST,'gh',{enumerable:false})` inserted
  // above the freeze) makes the import throw before this function exists.
  //
  // It is kept as defence-in-depth for the one future where that changes: the
  // freeze removed, the audit weakened, or the table sourced from anywhere but
  // a literal. What it must NOT become is a parameter — `auditExecWhitelist`
  // takes its table as a defaulted argument and that is safe, because injecting
  // there can only cause a false THROW. Injecting into the LOOKUP would create
  // an allow-path that does not exist today. `whitelist-structural.test.ts`
  // pins the PREMISE (own-key set === declared set, and frozen) rather than
  // pretending to pin this line.
  //
  // The `Object.hasOwn` line below is in exactly the same position, and was
  // measured the same way in round 3: delete it and the agent suite is 194/12,
  // `tsc -p agent` clean. Same reason, same verdict — two redundant guards
  // whose redundancy IS the point. The `Array.isArray(entry)` line after them
  // is different and IS pinned: deleting it is a TS2322 at the re-annotation
  // below plus one failing test.
  if (!(GRANTABLE_COMMANDS as readonly string[]).includes(cmd)) return false;
  if (!Object.hasOwn(EXEC_WHITELIST, cmd)) return false;
  const entry = (EXEC_WHITELIST as Readonly<Record<string, readonly (readonly string[])[] | undefined>>)[cmd];
  if (!Array.isArray(entry)) return false;
  // Re-annotated rather than cast: `Array.isArray` narrows a `readonly T[]` to
  // `any[]`, and letting that `any` flow into the callbacks below would silently
  // un-typecheck the prefix comparison itself (measured: TS7006 on `tok`/`i`).
  const prefixes: readonly (readonly string[])[] = entry;
  if (!Array.isArray(args) || !args.every((a) => typeof a === 'string')) return false;
  // MUTATION SURVIVOR, disclosed: `p.length <= args.length &&` is removable
  // with the suite green, and provably always will be. It is a fast path, not a
  // guard — when `args` is shorter than `p`, `args[i]` reads `undefined` for the
  // overhanging indices, every `tok` is a string literal from EXEC_WHITELIST, and
  // `undefined === tok` is false, so `every` already answers false. The two
  // clauses cannot disagree: the line above rejects any `args` element that is
  // not a string, so no `undefined` can arrive as a VALUE and make the short
  // read compare equal. Kept because it states the prefix rule in the same
  // breath as it checks it, and because dropping it would make the widening
  // mutants (M13/M14, empty prefix) read as ordinary rather than as the
  // fleet-killing change they are.
  return prefixes.some((p) => p.length <= args.length && p.every((tok, i) => args[i] === tok));
}
