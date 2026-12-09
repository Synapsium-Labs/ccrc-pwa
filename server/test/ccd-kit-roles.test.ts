// server/test/ccd-kit-roles.test.ts
//
// Kit W3 Tasks 4-5 in ccd (plan 2026-12-01-kit-w3-all-lanes.md, open choices 3 to 6): (A) `kit` rides `start` and `enable` only when
// the call creates the row; (B) the cap word `kit-roles-v1`; (C) the Overlord's two rules in `_kit_live_compose`, decided from the
// flags and the base settings and never from a role name; (D) lane words are not facts of the pin: a live pin whose first launch
// recorded one re-checks the CURRENT lane at every spawn. Fixture HOMEs only (`makeCcdHarness`); the spawn substrate is
// `ccd-kit-live.test.ts`'s (tmux stubbed, the launch line captured). R7: a lane's settings.json and CLAUDE.md are read, never written,
// which the tree hash measures.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, ccdSource, type CcdHarness } from './ccdWsHelpers.js';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { platformContrast } from './platformFixtures.js';
import { committedDigest } from './sim/launchProfileSets.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { KIT_LANE_WORDS, KIT_LAUNCH_WORDS, type KitEntry } from '../../shared/kit.js';

const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
const PROFILES = path.resolve(__dirname, '../../ccd/lib/launch-profiles.json');
const OVERLORD_ROW = (JSON.parse(fs.readFileSync(PROFILES, 'utf8')) as Record<string, any>).overlord as { // eslint-disable-line @typescript-eslint/no-explicit-any
  flags: string[]; surfaceSettings: { hooks: Record<string, unknown[]>; statusLine: unknown } };
const LAUNCH_SETTINGS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/kit-ccrc.json'), 'utf8')) as { settings: { hooks: Record<string, unknown>; statusLine: unknown } }).settings;
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const routeOf = (role: string, mode: 'live' | 'shadow', entries: KitEntry[]): string => encodeKitRoute({ mode, role: role as never, digest: kitDigestOf(entries), entries })!;
const DIGEST = kitDigestOf([CCRC, PKG_A]);
const pinLine = (role: string, record: string): string =>
  `v=1 mode=live role=${role} digest=${DIGEST} entries=ccrc=builtin,pkg-a=1.0.0 ccrc=${CCRC_V} at=1796000000 record=${record}\n`;
const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;

interface Rig { h: CcdHarness; reg: (f: string) => string; dir: (...p: string[]) => string; set: (f: string, v: string) => void;
  spawn: (pre?: string) => string[]; swapLog: () => string; pin: () => string | null; tree: () => Record<string, string>;
  /** Runs one ccd call and records (in `ccdWrites`) a difference in the lanes' tree across it (R7, structural for every case). */
  watch: <T>(label: string, fn: () => T) => T }
/** Every ccd call of this file that wrote a lane's config directory; the top-level afterEach asserts it is empty. */
const ccdWrites: string[] = [];
const hashTree = (roots: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isSymbolicLink()) out[p] = `link:${fs.readlinkSync(p)}`;
      else {
        // a mode-000 lane file cannot be read by the test either: it hashes as its mode and size (a write by ccd still shows)
        try { out[p] = createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch { const s = fs.statSync(p); out[p] = `unreadable:${s.mode}:${s.size}:${s.mtimeMs}`; }
      }
    }
  };
  roots.forEach(walk);
  return out;
};
const rig = (): Rig => {
  const h = makeCcdHarness('ccrc-ccd-kit-roles-');
  const reg = (f: string): string => path.join(h.home, '.cc-sessions', f.startsWith('/') ? f.slice(1) : `${ID}.${f}`);
  const norm = (l: string): string => l.split(h.home).join('<HOME>').replace(/CCRC_SESSION_TMPDIR='[^']*'/g, "CCRC_SESSION_TMPDIR='<TMP>'");
  const treeNow = (): Record<string, string> => hashTree(['.claude', '.claude-a', '.claude-b'].map((d) => path.join(h.home, d)));
  const watch = <T>(label: string, fn: () => T): T => {
    const before = treeNow();
    try { return fn(); } finally {
      const after = treeNow();
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      const diff = [...keys].filter((p) => before[p] !== after[p]);
      if (diff.length) ccdWrites.push(`${label}: ${diff.map((p) => path.relative(h.home, p)).join(', ')}`);
    }
  };
  // every `h.sh` call of this file is a ccd call: the harness's own `sh` is wrapped here, so none runs unwatched
  const rawSh = h.sh;
  h.sh = (snippet: string, env?: NodeJS.ProcessEnv): string => watch(`sh ${snippet.slice(0, 60)}`, () => rawSh(snippet, env));
  return {
    h, reg, dir: (...p) => path.join(h.home, ...p), watch,
    set: (f, v) => { h.sh(`_reg_set ${ID} ${f} '${v}'`); },
    spawn: (pre = '') => {
      h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-up"');
      watch('spawn', () => spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
        env: ghContainedEnv(h.home, { ...h.env(), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${pre} _spawn_start ${ID} new` }, { systemd: true, tmux: true, net: true }),
        cwd: h.home, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL',
      }));
      return h.calls().filter((c) => c.startsWith('tmux new-session')).map(norm);
    },
    swapLog: () => { const f = reg('/swap.log'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; },
    pin: () => { const f = reg('kitpin'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; },
    tree: treeNow,
  };
};
const cfgOf = (r: Rig, w: string): string => r.dir(w === 'claude' ? '.claude' : `.${w}`);
const LANE_ENV = { 'claude-a': { LANE: 'lane-a' }, 'claude-b': { LANE: 'lane-b' } } as const;
/** The row on lane-a, both lanes' settings with an env block, the ccrc package (its launch settings as given), the store package pkg-a. */
const stage = (r: Rig, o: { role?: string; route?: string | null; pkgSettings?: object; workdir?: string; mode?: 'live' | 'shadow' } = {}): void => {
  r.h.sh(`_reg_set ${ID} wrapper claude-a
          _reg_set ${ID} workdir '${o.workdir ?? r.h.home}'
          _reg_set ${ID} uuid ${UUID}`);
  for (const w of ['claude-a', 'claude-b'] as const) {
    fs.mkdirSync(cfgOf(r, w), { recursive: true });
    fs.writeFileSync(path.join(cfgOf(r, w), 'settings.json'), JSON.stringify({ env: LANE_ENV[w], theme: 'dark' }));
  }
  const dir = r.dir('.cc-sessions', 'kit', 'ccrc');
  fs.mkdirSync(path.join(dir, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(dir, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(dir, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(o.pkgSettings ?? LAUNCH_SETTINGS));
  fs.mkdirSync(r.dir('.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  fs.writeFileSync(r.dir('.cc-sessions', 'account-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(account-sentinel:*)'] } }));
  fs.writeFileSync(r.dir('.cc-sessions', 'child-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(child-sentinel:*)'] } }));
  if (o.route !== null) r.set('kit', o.route ?? routeOf(o.role ?? 'reviewer', o.mode ?? 'live', [CCRC, PKG_A]));
};
const settingsFile = (r: Rig): string => r.dir('.cc-sessions', 'kit', 'run', `${ID}.settings.json`);
const flagsOf = (line: string): string[] => {
  const m = /\/\.local\/bin\/[\w-]+' (.*) --dangerously-skip-permissions$/.exec(line);
  expect(m, line).not.toBeNull();
  return m![1]!.replace(/--settings '[^']*'/, '').replace(/--(session-id|resume) '[^']*'/, '').split(/\s+/).filter(Boolean);
};
const settingsOfLine = (line: string, r: Rig): Record<string, any> => {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = /--settings '([^']*)'/.exec(line);
  expect(s, line).not.toBeNull();
  expect(s![1]).toBe(`<HOME>/.cc-sessions/kit/run/${ID}.settings.json`);
  return JSON.parse(fs.readFileSync(settingsFile(r), 'utf8'));
};
const refusals = (r: Rig): string[] => r.swapLog().split('\n').filter((l) => l.includes(`kit-live-refused ${ID}:`)).map((l) => l.replace(/^\S+ \S+ /, ''));

let k: Rig;
beforeEach(() => { ccdWrites.length = 0; k = rig(); });
// R7, structural: no ccd call of any case wrote a lane's config directory. Asserted BEFORE the cleanup removes the home.
afterEach(() => {
  try { expect(ccdWrites, 'a ccd call wrote a lane config directory').toEqual([]); } finally { k.h.cleanup(); ccdWrites.length = 0; }
});

// ── A. The mint at start and enable ────────────────────────────────────────────────────────────────────────────────
describe('A. kit is accepted at start and enable only when the call creates the row (open choice 3)', () => {
  const START_SPAWNLESS = '_spawn() { :; }; _spawn_start() { SPAWN_FROMSWAP=0; }; _spawn_settle() { :; }; _ws_supervise() { :; }; _supervised_start() { :; }; tmux() { return 1; };';
  const ALIVE = `${START_SPAWNLESS} _session_probe() { PROBE_VERDICT=live; PROBE_DETAIL=""; }; _have_systemctl() { return 1; };`;
  const V = routeOf('plain', 'shadow', [CCRC]);
  const run = (snippet: string): { status: number; out: string } => {
    try {
      return { status: 0, out: k.watch('run', () => execFileSync('bash', ['-c', `source "${CCD}"; exec 2>&1; ${snippet}`],
        { encoding: 'utf8', cwd: k.h.home, env: ghContainedEnv(k.h.home, { ...process.env, HOME: k.h.home }, { systemd: true, tmux: true }) })) };
    } catch (e) { const x = e as { status?: number | null; stdout?: string }; return { status: x.status ?? -1, out: x.stdout ?? '' }; }
  };
  const boxTree = (r: Rig): Record<string, string> => hashTree([r.dir('.cc-sessions'), r.dir('.ccrc')]);
  beforeEach(() => { k.h.makeRepo('demo'); });

  it.each([['start', 'cmd_start'], ['enable', 'cmd_enable']])('%s <wrapper> <project> --route kit= on a NEW row writes the route', (_v, verb) => {
    const r = run(`${START_SPAWNLESS} ${verb} --route 'kit=${V}' claude demo`);
    expect(r.status, r.out).toBe(0);
    expect(k.h.reg('claude-demo', 'kit')).toBe(V);
  });

  it.each([['start', 'cmd_start'], ['enable', 'cmd_enable']])('%s on an EXISTING row refuses kit-mint-only before any write: the box tree hashes the same', (_v, verb) => {
    k.h.sh(`_reg_set claude-demo wrapper claude; _reg_set claude-demo uuid ${UUID}`);
    const before = boxTree(k);
    const r = run(`${ALIVE} ${verb} --route 'kit=${V}' claude demo`);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/kit-mint-only/);
    expect(k.h.reg('claude-demo', 'kit')).toBeNull();
    expect(boxTree(k)).toStrictEqual(before);
  });

  it.each([['start', 'cmd_start'], ['enable', 'cmd_enable']])('%s <id> (the one-positional form) refuses kit-mint-only, nothing touched', (_v, verb) => {
    k.h.sh(`_reg_set claude-demo wrapper claude; _reg_set claude-demo uuid ${UUID}`);
    const before = boxTree(k);
    const r = run(`${ALIVE} ${verb} --route 'kit=${V}' claude-demo`);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/kit-mint-only/);
    expect(boxTree(k)).toStrictEqual(before);
  });

  it('a Claude Code session (CLAUDECODE set) is refused even on a new row', () => {
    const before = boxTree(k);
    const r = run(`CLAUDECODE=1; ${START_SPAWNLESS} cmd_start --route 'kit=${V}' claude demo`);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/kit-mint-only: a Claude Code session may not mint a kit/);
    expect(boxTree(k)).toStrictEqual(before);
  });

  // The race (security review of c77dd15656): `_kit_mint_ctx` answered "this call creates the row", then another call made it before
  // this one wrote. Stubbing the check to answer as it did before the row appeared, the kit is still never written onto the row.
  it.each([['a live row (the already-running arm)', ALIVE], ['a row that is not running (the minting arm)', START_SPAWNLESS]])(
    'a row made since the check refuses kit-mint-only at the write, on %s, and writes no kit', (_arm, stubs) => {
      k.h.sh(`_reg_set claude-demo wrapper claude; _reg_set claude-demo uuid ${UUID}`);
      const before = boxTree(k);
      const r = run(`${stubs} _kit_mint_ctx() { return 0; }; cmd_start --route 'kit=${V}' claude demo`);
      expect(r.status, r.out).toBe(1);
      expect(r.out).toMatch(/kit-mint-only: claude-demo was created by another call since this one checked/);
      expect(k.h.reg('claude-demo', 'kit')).toBeNull();
      // F7: the guard runs before any write (no generation, no wrapper/project/workdir/uuid field), on the minting arm too
      expect(boxTree(k)).toStrictEqual(before);
    });

  // F7: the guard tests `.uuid` (what `_kit_mint_ctx` reads), not `.wrapper`: a row with a wrapper and no uuid is a creation.
  it('a row holding a .wrapper but no .uuid is still a creation: the start succeeds and writes the kit (no spurious race refusal)', () => {
    k.h.sh('_reg_set claude-demo wrapper claude');
    expect(k.h.reg('claude-demo', 'uuid')).toBeNull();
    const r = run(`${START_SPAWNLESS} cmd_start --route 'kit=${V}' claude demo`);
    expect(r.status, r.out).toBe(0);
    expect(r.out).not.toMatch(/kit-mint-only/);
    expect(k.h.reg('claude-demo', 'kit')).toBe(V);
  });

  it('a kit pair on a call that carries no kit is unchanged: a new row with another field is accepted', () => {
    const r = run(`${START_SPAWNLESS} cmd_start --route class=sonnet claude demo`);
    expect(r.status, r.out).toBe(0);
    expect(k.h.reg('claude-demo', 'class')).toBe('sonnet');
  });
});

// ── B. The cap word ────────────────────────────────────────────────────────────────────────────────────────────────
describe('B. ccd caps', () => {
  it('prints kit-roles-v1', () => { expect(k.h.sh('cmd_caps').split('\n')).toContain('kit-roles-v1'); });
});

// ── C. The Overlord's two rules ────────────────────────────────────────────────────────────────────────────────────
describe('C. a profile that keeps its own setting sources and hooks (open choice 5)', () => {
  const stub = (f: string): string => `_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="$2 ${f}"; PROFILE_SPAWN_ENV=; };`;
  /** The real overlord surface: the committed row, its digest on the route, a git workspace of its own, and a package whose launch
   *  settings DIFFER from the profile's (an extra hook event, another status line), so a merge of the package's would show. */
  const surfaced = (r: Rig, mode: 'live' | 'shadow' = 'live', wsDir?: string): void => {
    const ws = wsDir ?? r.dir('projects', 'overlord');
    fs.mkdirSync(ws, { recursive: true });
    execFileSync('git', ['-C', ws, 'init', '-q']);
    fs.mkdirSync(r.dir('.local', 'bin'), { recursive: true });
    fs.writeFileSync(r.dir('.local', 'bin', 'ccrc-api'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    stage(r, { role: 'overlord', mode, workdir: ws, pkgSettings: { ...LAUNCH_SETTINGS, hooks: { ...LAUNCH_SETTINGS.hooks, PkgOnlyEvent: [{ hooks: [{ type: 'command', command: 'pkg-hook' }] }] },
      statusLine: { type: 'command', command: 'pkg-status' } } });
    r.set('profile', 'overlord');
    r.set('profiledigest', committedDigest('overlord'));
  };

  it('a live Overlord first launch: --setting-sources project once (no project,local), the profile\'s tools, strict MCP and agents unchanged, each package by --plugin-dir', () => {
    surfaced(k);
    const before = k.tree();
    const [line] = k.spawn();
    expect(line, k.swapLog() + k.h.sh('true')).toBeDefined();
    const flags = flagsOf(line!);
    expect(flags.filter((f) => f === '--setting-sources')).toHaveLength(1);
    expect(flags[flags.indexOf('--setting-sources') + 1]).toBe('project');
    expect(line).not.toContain('project,local');
    expect(flags).toContain('--strict-mcp-config');
    expect(flags[flags.indexOf('--tools') + 1]).toBe('Agent,Skill');
    expect(line).toContain(`--agents '${OVERLORD_ROW.flags[OVERLORD_ROW.flags.indexOf('--agents') + 1]}'`);
    expect(flags.filter((f) => f === '--plugin-dir')).toHaveLength(2);
    expect(line).toContain(`--plugin-dir '<HOME>/.cc-sessions/kit/ccrc/${CCRC_V}' --plugin-dir '<HOME>/.ccrc/kit/pkg-a/1.0.0'`);
    expect(k.tree(), 'the lanes are read, never written').toStrictEqual(before);
  });

  // F1 (review 4574): a profile that keeps its own sources never loaded a lane's CLAUDE.md, so the kit launch carries none.
  const LANE_MD = 'overlord lane instructions\n';
  it('F1: a live Overlord first launch beside a lane CLAUDE.md carries NO --append-system-prompt-file and writes no copy; the lanes are untouched', () => {
    surfaced(k);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'), LANE_MD);
    const before = k.tree();
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(line).not.toContain('--append-system-prompt-file');
    expect(fs.existsSync(k.dir('.cc-sessions', 'kit', 'run', `${ID}.instructions.md`))).toBe(false);
    expect(refusals(k)).toEqual([]);
    expect(k.tree(), 'the lanes are read, never written').toStrictEqual(before);
  });

  it('F1: with <home>/.claude/CLAUDE.md standing and a workdir OUTSIDE the home, the Overlord still launches (no home-instructions-dropped)', () => {
    // A sibling of the fixture home under the run's own temp parent (`mkTmp`), which the run's teardown removes.
    const outside = mkTmp('ccrc-kit-roles-ws-');
    surfaced(k, 'live', outside);
    fs.mkdirSync(k.dir('.claude'), { recursive: true });
    fs.writeFileSync(k.dir('.claude', 'CLAUDE.md'), 'home instructions\n');
    expect(outside.startsWith(k.h.home)).toBe(false);
    const before = k.tree();
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(k.swapLog()).not.toContain('home-instructions-dropped');
    expect(refusals(k)).toEqual([]);
    expect(k.pin()!.trim()).toMatch(/ record=ok$/);
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
    expect(k.tree()).toStrictEqual(before);
  });

  // F3 (review 4574): the shadow record describes the launch the live arm would make.
  const shadowLine = (r: Rig): string => {
    const l = r.swapLog().split('\n').find((x) => x.includes(`kit-shadow ${ID}:`));
    expect(l, r.swapLog()).toBeDefined();
    return l!;
  };
  it('F3: an Overlord SHADOW first launch records the profile\'s own sources, statusLine and hooks, never project,local', () => {
    surfaced(k, 'shadow');
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
    const l = shadowLine(k);
    expect(l).toContain("--setting-sources project (the profile's own)");
    expect(l).toContain("the profile's statusLine");
    expect(l).toContain("the profile's hooks");
    expect(l).not.toContain('project,local');
    expect(l).not.toMatch(/hooks \d+ events/);
    expect(l).not.toContain('--append-system-prompt-file');
  });

  it('F3: a plain SHADOW launch on a lane holding its own CLAUDE.md records the instructions carrier after the plugin dirs', () => {
    stage(k, { role: 'plain', mode: 'shadow' });
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'), LANE_MD);
    k.spawn();
    const l = shadowLine(k);
    expect(l).toMatch(/--plugin-dir \S+ --plugin-dir \S+ --append-system-prompt-file \S+ ; settings: /);
    expect(l).toContain(`--append-system-prompt-file ${k.dir('.cc-sessions', 'kit', 'run', `${ID}.instructions.md`)} ;`);
    expect(l).toContain('--setting-sources project,local');
    expect(fs.existsSync(k.dir('.cc-sessions', 'kit', 'run', `${ID}.instructions.md`)), 'a shadow launch composes nothing').toBe(false);
  });

  it('F3: a plain SHADOW launch with no lane file keeps the old shape byte for byte', () => {
    stage(k, { role: 'plain', mode: 'shadow' });
    k.spawn();
    const l = shadowLine(k);
    expect(l).toMatch(/: would carry 2 packages \([0-9a-f]{12}\): --setting-sources project,local --plugin-dir \S+ --plugin-dir \S+ ; settings: env 1 keys, statusLine, hooks \d+ events$/);
    expect(l).not.toContain('--append-system-prompt-file');
    expect(l).not.toContain("the profile's");
  });

  it('its settings file keeps exactly the profile\'s hooks and status line, never the package\'s; the lane env still rides by value', () => {
    surfaced(k);
    const s = settingsOfLine(k.spawn()[0]!, k);
    expect(s.hooks).toStrictEqual(OVERLORD_ROW.surfaceSettings.hooks);
    for (const [event, entries] of Object.entries(OVERLORD_ROW.surfaceSettings.hooks)) expect(s.hooks[event], event).toHaveLength(entries.length);
    expect(s.hooks.PkgOnlyEvent).toBeUndefined();
    expect(s.statusLine).toStrictEqual(OVERLORD_ROW.surfaceSettings.statusLine);
    expect(s.env).toStrictEqual(LANE_ENV['claude-a']);
  });

  it('a swap of the live Overlord to lane-b composes the same and reads lane-b\'s env', () => {
    surfaced(k);
    const first = k.spawn()[0]!;
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.started"`);
    k.set('wrapper', 'claude-b');
    const before = k.tree();
    const second = k.spawn()[0]!;
    // the launcher's own name and the door's per-launch nonce differ by construction; every other word is the same
    const same = (l: string): string[] => flagsOf(l).filter((f) => !f.startsWith('CCRC_DOOR_NONCE_SHA256=') && !f.includes('/.local/bin/claude-'));
    expect(same(second)).toEqual(same(first));
    expect(settingsOfLine(second, k).env).toStrictEqual(LANE_ENV['claude-b']);
    expect(settingsOfLine(second, k).hooks).toStrictEqual(OVERLORD_ROW.surfaceSettings.hooks);
    expect(k.tree()).toStrictEqual(before);
  });

  it('_kit_launch_ok (read only) answers rc 0 for the real overlord surface, and writes nothing', () => {
    surfaced(k);
    k.spawn();
    const log = k.swapLog();
    const run = k.reg('/kit/run');
    fs.rmSync(run, { recursive: true, force: true });
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-b; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
    expect(fs.existsSync(run)).toBe(false);
    expect(k.swapLog()).toBe(log);
  });

  // Flag TEXT vouches for nothing (security review of c77dd15656): only the surfaced row its digest vouches for may keep its own
  // sources. The same allowed values, handed in by a composer with no vouched row, refuse.
  it.each([['project'], ['local'], ['project,local'], ['local,project']])('a flag --setting-sources %s that no vouched profile row names refuses kit-flags-conflict', (v) => {
    stage(k);
    expect(k.spawn(stub(`--setting-sources ${v}`))).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
  });

  it('the surfaced row\'s pair inside another flag\'s quoted value is not the row\'s own: the launch refuses (fail closed)', () => {
    surfaced(k);
    // the real row's flags, then a quoted value whose text names the same pair; the replace takes the text's first match, so the
    // real pair is left in the flags and the conflict check refuses rather than trust the text
    const wrapped = (r: Rig): string => `eval "$(declare -f _profile_spawn_compose | sed '1s/_profile_spawn_compose/_profile_spawn_compose_real/')"; _profile_spawn_compose() { _profile_spawn_compose_real "$@"; PROFILE_SPAWN_FLAGS="--model 'x --setting-sources project y' $PROFILE_SPAWN_FLAGS"; };`;
    expect(k.spawn(wrapped(k))).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
  });

  it.each([['user,project'], ['user'], ['project,user'], ['project,foo'], ['managed']])('a profile flag --setting-sources %s refuses kit-flags-conflict and starts no pane', (v) => {
    stage(k);
    expect(k.spawn(stub(`--setting-sources ${v}`))).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
  });

  it('two --setting-sources flags, one of them naming user, still refuse; a --plugin-dir still refuses beside an allowed one', () => {
    stage(k);
    expect(k.spawn(stub('--setting-sources project --setting-sources user'))).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
    const k2 = rig();
    try {
      stage(k2);
      expect(k2.spawn(stub('--setting-sources project --plugin-dir /x'))).toEqual([]);
      expect(refusals(k2)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
    } finally { k2.h.cleanup(); }
  });

  it('a profile flag --setting-sources user,project is refused by the read-only pre-check too, from the profile row the route names', () => {
    surfaced(k);
    k.spawn();
    const alt = k.dir('alt-profiles.json');
    const rows = JSON.parse(fs.readFileSync(PROFILES, 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    rows.overlord.flags[1] = 'user,project';
    fs.writeFileSync(alt, JSON.stringify(rows));
    const d = createHash('sha256').update(execFileSync('jq', ['-cS', '.overlord', alt], { encoding: 'utf8' })).digest('hex');
    k.set('profiledigest', d);
    expect(k.h.sh(`LAUNCH_PROFILES_JSON='${alt}'; _kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=kit-flags-conflict');
    expect(k.spawn(`LAUNCH_PROFILES_JSON='${alt}';`)).toEqual([]);
  });

  it('a base that holds hooks no vouched profile row names never drops the package\'s; a base with neither takes the package\'s (wave 5 unchanged)', () => {
    stage(k);
    const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'base-hook' }] }] } };
    // the profile composer is stubbed to hand the arm a base of hooks alone (the earlier layers' `--settings` is dropped for the case):
    // no surfaced row vouches for them (security review of c77dd15656), so the package's hooks merge last, as in wave 5
    fs.writeFileSync(k.dir('base.json'), JSON.stringify(mine));
    const s1 = settingsOfLine(k.spawn(`_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="--settings '$(cat "$HOME/base.json")'"; PROFILE_SPAWN_ENV=; };`)[0]!, k);
    expect(s1.hooks).toStrictEqual(LAUNCH_SETTINGS.hooks);
    expect(JSON.stringify(s1.hooks)).not.toContain('base-hook');
    expect(s1.statusLine).toStrictEqual(LAUNCH_SETTINGS.statusLine);
    const k2 = rig();
    try {
      stage(k2);
      const s2 = settingsOfLine(k2.spawn()[0]!, k2);
      expect(s2.hooks).toStrictEqual(LAUNCH_SETTINGS.hooks);
    } finally { k2.h.cleanup(); }
  });
});

// ── D. Lane words ──────────────────────────────────────────────────────────────────────────────────────────────────
describe('D. lane words are not facts of the pin (open choice 6)', () => {
  const pinWith = (r: Rig, record: string, role = 'plain'): void => { stage(r, { role, route: null }); fs.writeFileSync(r.reg('kitpin'), pinLine(role, record)); r.h.sh(`: > "$HOME/.cc-sessions/${ID}.started"`); };
  const pinBefore = (r: Rig): string | null => r.pin();

  it('KIT_LANE_WORDS are launch words, and ccd\'s list line is KIT_LANE_WORDS', () => {
    for (const w of KIT_LANE_WORDS) expect(KIT_LAUNCH_WORDS as readonly string[], w).toContain(w);
    expect(k.h.sh('echo "$KIT_LANE_WORDS"')).toBe(KIT_LANE_WORDS.join(' '));
    const src = ccdSource();
    expect(src.split('\n').filter((l) => l.startsWith('KIT_LANE_WORDS=')), 'one list line').toHaveLength(1);
  });

  it('lane-env-unreadable: launches once the lane\'s settings.json is fixed, and after a swap to a readable lane', () => {
    pinWith(k, 'lane-env-unreadable');
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'settings.json'), 'not json {');
    expect(k.spawn()).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: lane-env-unreadable`]);   // the CURRENT lane is still broken
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=lane-env-unreadable');
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-b; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
    k.set('wrapper', 'claude-b');
    const swapped = k.spawn();
    expect(swapped, k.swapLog()).toHaveLength(1);
    expect(settingsOfLine(swapped[0]!, k).env).toStrictEqual(LANE_ENV['claude-b']);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'settings.json'), JSON.stringify({ env: LANE_ENV['claude-a'] }));
    k.set('wrapper', 'claude-a');
    expect(k.spawn()).toHaveLength(1);
    expect(k.pin()!.trim()).toMatch(/ record=lane-env-unreadable$/);   // the pin keeps its first record as history
  });

  it('home-instructions-dropped (a pin from before the carrier): the lane is re-read, so its readable file is carried, an unreadable one refuses, a swap launches', () => {
    pinWith(k, 'home-instructions-dropped');
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'), 'lane a instructions\n');
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
    fs.rmSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'));
    fs.mkdirSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'));
    expect(k.spawn()).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: home-instructions-unreadable`]);
    k.set('wrapper', 'claude-b');
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
  });

  // F6 (review 4574): the pin read tests the WHOLE record, so the detail form is no lane word, and the bare word still is one.
  it('home-instructions-dropped:workdir-outside-home (its detail form) is NO lane word: a live pin recording it refuses, here and at the spawn', () => {
    pinWith(k, 'home-instructions-dropped:workdir-outside-home');
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=home-instructions-dropped:workdir-outside-home');
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-b; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=home-instructions-dropped:workdir-outside-home');
    expect(k.spawn()).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: home-instructions-dropped:workdir-outside-home`]);
  });

  it('the bare home-instructions-dropped is still a lane word: _kit_launch_ok answers rc 0 on a lane that can launch', () => {
    pinWith(k, 'home-instructions-dropped');
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
  });

  it('a swap refused on home-instructions-dropped:workdir-outside-home gives its own advice (the workdir), never "swap to another"', () => {
    pinWith(k, 'home-instructions-dropped:workdir-outside-home');
    const wd = k.dir('projects', 'project-a');
    fs.mkdirSync(wd, { recursive: true });
    k.h.sh(`git -C '${wd}' init -q`);
    k.set('workdir', wd);
    k.set('project', 'project-a');
    const mdir = fs.realpathSync(wd).replace(/[/._]/g, '-');
    fs.mkdirSync(path.join(cfgOf(k, 'claude-a'), 'projects', mdir), { recursive: true });
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'projects', mdir, `${UUID}.jsonl`), '{"type":"message"}\n');
    const stubs = `sleep() { :; };
      _svc_start() { echo "_svc_start $*" >> "$HOME/ccd-calls"; return 1; };
      _svc_stop() { echo "_svc_stop $*" >> "$HOME/ccd-calls"; return 0; };
      _svc_reset_failed() { :; }; _svc_enable() { :; }; _have_systemctl() { return 1; };
      tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; case "\${1:-}" in has-session) echo "can't find session: x" >&2; return 1 ;; esac; return 0; };`;
    let out = '';
    try { out = k.h.sh(`${stubs} cmd_swap ${ID} claude-b 2>&1`, { TMUX: '' }); } catch (e) { out = String((e as { stdout?: Buffer | string }).stdout ?? ''); }
    const said = `${k.h.reg(ID, 'swapblocked')}\n${out}`;
    expect(k.h.reg(ID, 'swapblocked'), out).toContain('kit: home-instructions-dropped:workdir-outside-home');
    expect(said).toContain('workdir is outside the home');
    expect(said).toContain('a fresh session in a workdir under the home launches');
    expect(said).not.toContain('swap to another');
    expect(said).not.toContain('fix that lane');
    expect(k.h.reg(ID, 'wrapper')).toBe('claude-a');
    expect(k.h.calls().filter((c) => c.startsWith('tmux kill-session') || c.startsWith('_svc_stop'))).toEqual([]);
  });

  it('kit-settings-unmergeable: launches once the directory ccd owns can be made', () => {
    pinWith(k, 'kit-settings-unmergeable');
    fs.mkdirSync(k.dir('.cc-sessions', 'kit'), { recursive: true });
    fs.writeFileSync(k.dir('.cc-sessions', 'kit', 'run'), 'in the way');
    expect(k.spawn()).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-settings-unmergeable`]);
    fs.rmSync(k.dir('.cc-sessions', 'kit', 'run'));
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
  });

  it('a pin word still refuses: package-absent:pkg-b, ccrc-package-absent, kit-flags-conflict, kit-pin-mismatch', () => {
    for (const rec of ['package-absent:pkg-b', 'ccrc-package-absent', 'kit-flags-conflict']) {
      const r = rig();
      try {
        pinWith(r, rec);
        expect(r.spawn(), rec).toEqual([]);
        expect(refusals(r), rec).toEqual([`kit-live-refused ${ID}: ${rec}`]);
        expect(r.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`), rec).toBe(`rc=1 why=${rec}`);
      } finally { r.h.cleanup(); }
    }
  });

  it('nothing is written to a pin or a lane by any of it', () => {
    pinWith(k, 'lane-env-unreadable');
    const pin = pinBefore(k);
    const before = k.tree();
    k.spawn();
    expect(k.pin()).toBe(pin);
    expect(k.tree()).toStrictEqual(before);
  });
});

// ── E. The instructions file by value (the coordinator's ruling on the plan's open choice 7, M8's carrier (a)) ────────────────
describe('E. a lane\'s own CLAUDE.md rides by value, read only', () => {
  const HEADER = "Contents of the lane's CLAUDE.md (user's private global instructions for all projects):";
  const copyOf = (r: Rig): string => r.dir('.cc-sessions', 'kit', 'run', `${ID}.instructions.md`);
  const laneMd = (r: Rig, w: string, text: string | Buffer): void => { fs.writeFileSync(path.join(cfgOf(r, w), 'CLAUDE.md'), text); };

  it('a live first launch on a lane with its own CLAUDE.md composes, with the copy (header, then the bytes verbatim) by --append-system-prompt-file', () => {
    stage(k);
    const bytes = Buffer.from('lane-a instructions\n\twith a tab, a quote \' and a $DOLLAR\nno newline at the end');
    laneMd(k, 'claude-a', bytes);
    const before = k.tree();
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    const flags = flagsOf(line!);
    expect(flags.filter((f) => f === '--append-system-prompt-file')).toHaveLength(1);
    expect(line).toContain(`--append-system-prompt-file '<HOME>/.cc-sessions/kit/run/${ID}.instructions.md'`);
    const copy = fs.readFileSync(copyOf(k));
    expect(copy.subarray(0, HEADER.length + 1).toString()).toBe(`${HEADER}\n`);
    expect(Buffer.compare(copy.subarray(HEADER.length + 1), bytes)).toBe(0);   // the copy minus its header is the lane file, byte for byte
    expect(fs.statSync(copyOf(k)).mode & 0o777).toBe(0o600);
    expect(k.swapLog(), 'a value never reaches the log').not.toContain('lane-a instructions');
    expect(k.pin()!, 'nor the pin').not.toContain('lane-a instructions');
    expect(line, 'nor an argv').not.toContain('lane-a instructions');
    expect(k.tree(), 'the lanes are read, never written').toStrictEqual(before);
  });

  it('a swap carries the NEW lane\'s file; a lane with none leaves no stale copy and passes no flag', () => {
    stage(k);
    laneMd(k, 'claude-a', 'lane-a instructions\n');
    laneMd(k, 'claude-b', 'lane-b instructions\n');
    k.spawn();
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.started"`);
    k.set('wrapper', 'claude-b');
    expect(k.spawn()).toHaveLength(1);
    expect(fs.readFileSync(copyOf(k), 'utf8')).toBe(`${HEADER}\nlane-b instructions\n`);
    fs.rmSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'));
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(line).not.toContain('--append-system-prompt-file');
    expect(fs.existsSync(copyOf(k))).toBe(false);
  });

  it.each([['mode 000', (r: Rig) => { laneMd(r, 'claude-a', 'x\n'); fs.chmodSync(path.join(cfgOf(r, 'claude-a'), 'CLAUDE.md'), 0o000); }],
    ['a directory', (r: Rig) => { fs.mkdirSync(path.join(cfgOf(r, 'claude-a'), 'CLAUDE.md')); }],
    ['256 KiB + 1 byte', (r: Rig) => { laneMd(r, 'claude-a', Buffer.alloc(262145, 0x61)); }],
  ])('a lane file that is %s refuses home-instructions-unreadable, at the spawn and in the read-only pre-check', (_what, make) => {
    if (_what === 'mode 000' && process.getuid?.() === 0) return;   // root reads a mode-000 file
    stage(k);
    make(k);
    expect(k.spawn()).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: home-instructions-unreadable`]);
    expect(fs.existsSync(copyOf(k))).toBe(false);
    // the first launch pinned the lane word; the pre-check (a move's, before any pane ends) re-reads the lane and refuses the same
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.started"`);
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=home-instructions-unreadable');
  });

  // F12 (review 4574): ONE bounded read. The check-time size test is fooled (a file that grew after the check); the copy's own
  // measurement still refuses, and leaves no copy and no temp file.
  // The stub fools only the check: `wc -c` reading the lane file on stdin answers 100; every other `wc` (the copy's, the
  // header's) is real. How the stub knows its stdin is the lane file is a platform means, and nothing else differs: Linux
  // reads the path behind /proc/self/fd/0; darwin has no /proc, so it compares stdin's device and inode with the lane
  // file's, through BSD `stat`, which reads fd 0 when it is given no file. Without a working stub the honest check
  // refuses before the copy, and the copy's own measurement goes untested.
  const growsPastTheCheck = (fool: string) => (): void => {
    stage(k);
    laneMd(k, 'claude-a', Buffer.alloc(300000, 0x61));
    expect(k.spawn(fool)).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: home-instructions-unreadable`]);
    expect(fs.existsSync(copyOf(k))).toBe(false);
    expect(fs.readdirSync(k.dir('.cc-sessions', 'kit', 'run')).filter((n) => n.startsWith(`.${ID}.`) || n.endsWith('.instructions.md'))).toEqual([]);
    expect(k.spawn()).toEqual([]);   // and without the stub the honest check refuses the same
  };
  platformContrast('a lane file that grows past 256 KiB after the size check refuses home-instructions-unreadable and leaves no copy or temp file', {
    darwin: ['the stub knows its stdin by device and inode', growsPastTheCheck(
      `wc() { local t f; t=$(stat -f %d:%i 2>/dev/null); f=$(stat -f %d:%i "$HOME/.claude-a/CLAUDE.md" 2>/dev/null); if [[ -n "$t" && "$t" == "$f" ]]; then echo 100; else command wc "$@"; fi; };`)],
    linux: ['the stub knows its stdin by /proc/self/fd/0', growsPastTheCheck(
      `wc() { local t; t=$(readlink /proc/self/fd/0 2>/dev/null); if [[ "$t" == "$HOME/.claude-a/CLAUDE.md" ]]; then echo 100; else command wc "$@"; fi; };`)],
  });

  it('exactly 256 KiB composes', () => {
    stage(k);
    laneMd(k, 'claude-a', Buffer.alloc(262144, 0x61));
    expect(k.spawn()).toHaveLength(1);
    expect(fs.statSync(copyOf(k)).size).toBe(HEADER.length + 1 + 262144);
  });

  it('home-instructions-unreadable is a lane word: a pin that recorded it launches once the lane file can be read', () => {
    stage(k, { route: null });
    fs.writeFileSync(k.reg('kitpin'), pinLine('reviewer', 'home-instructions-unreadable'));
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.started"`);
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
  });

  it('<home>/.claude/CLAUDE.md is no lane file: a lane whose config directory IS <home>/.claude is not copied (M7 reaches it)', () => {
    stage(k);
    fs.mkdirSync(k.dir('.claude'), { recursive: true });
    fs.writeFileSync(k.dir('.claude', 'CLAUDE.md'), 'home instructions\n');
    fs.symlinkSync(k.dir('.claude', 'CLAUDE.md'), path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'));
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(line).not.toContain('--append-system-prompt-file');
  });

  it('a profile flag that already appends a system prompt refuses kit-flags-conflict while a lane file rides', () => {
    stage(k);
    laneMd(k, 'claude-a', 'x\n');
    expect(k.spawn(`_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="$2 --append-system-prompt-file /x"; PROFILE_SPAWN_ENV=; };`)).toEqual([]);
    expect(refusals(k)).toEqual([`kit-live-refused ${ID}: kit-flags-conflict`]);
  });
});
