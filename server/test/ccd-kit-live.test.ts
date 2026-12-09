// server/test/ccd-kit-live.test.ts
//
// The kit's live arm in ccd (Kit W2 PR B, Task 3; plan 2026-11-30-kit-w2-live-arm; D-9193): `_kit_spawn_compose id wrapper
// launchflags`, called from `_spawn_start` right before the advisor. A pin whose mode is `live` composes
// `--setting-sources project,local`, one `--plugin-dir` per pinned package and one settings fragment merged LAST into the
// spawn's one `--settings` (the ccrc package's hooks and status line, and the lane's env by value); anything it cannot
// compose refuses the spawn with its own word (`kit-live-refused <id>: <record>` in swap.log, no pane). A `shadow` pin
// composes nothing and is held byte-equal to a no-kit spawn by `ccd-kit-pin.test.ts`. Fixture HOMEs only; the spawn
// substrate is `ccd-kit-pin.test.ts`'s (tmux stubbed, the launch line captured). R7: ccd READS a lane's settings.json and
// CLAUDE.md and writes neither, which the tree hash below measures.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, WIDE_PANE, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CANARY = 'sk-canary-0000';
const CCRC_V = 'abcdef012345';
const RESUME_DIES = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      case "$1" in
        new-session)  case "$*" in *--session-id*) : > "$HOME/pane-up" ;; esac ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        list-sessions) return 0 ;;
      esac
    };`;
/** The ccrc package's launch settings as the install spine stages them: the definition's `settings`, 14 hook events and a status line. */
const LAUNCH_SETTINGS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/kit-ccrc.json'), 'utf8')) as { settings: { hooks: object } }).settings;

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const PKG_B: KitEntry = { name: 'pkg-b', version: '2.0.0', builtin: false };
const routeOf = (mode: 'live' | 'shadow', entries: KitEntry[], digest?: string): string =>
  encodeKitRoute({ mode, role: 'reviewer', digest: digest ?? kitDigestOf(entries), entries })!;
const LIVE = routeOf('live', [CCRC, PKG_A]);
const SHADOW = routeOf('shadow', [CCRC, PKG_A]);

interface Rig {
  h: CcdHarness;
  reg: (f: string) => string;
  set: (f: string, v: string) => void;
  planted: (f: string) => void;
  spawn: (pre?: string) => string[];
  swapLog: () => string;
  pin: () => string | null;
  lanes: () => Record<string, string>;
  dir: (...p: string[]) => string;
}

const rig = (): Rig => {
  const h = makeCcdHarness('ccrc-ccd-kit-live-');
  const reg = (f: string): string => path.join(h.home, '.cc-sessions', f.startsWith('/') ? f.slice(1) : `${ID}.${f}`);
  const HOME = h.home;
  const norm = (l: string): string => l.split(HOME).join('<HOME>').replace(/CCRC_SESSION_TMPDIR='[^']*'/g, "CCRC_SESSION_TMPDIR='<TMP>'");
  return {
    h, reg,
    dir: (...p) => path.join(h.home, ...p),
    set: (f, v) => { h.sh(`_reg_set ${ID} ${f} '${v}'`); },
    planted: (f) => { fs.writeFileSync(reg(f), ''); },
    spawn: (pre = '') => {
      h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-up"');
      spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
        env: ghContainedEnv(h.home, { ...h.env(), A_SRC: CCD, A_SNIP: `${RESUME_DIES} ${pre} _spawn_start ${ID} new` }, { systemd: true, tmux: true, net: true }),
        cwd: h.home, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL',
      });
      return h.calls().filter((c) => c.startsWith('tmux new-session')).map(norm);
    },
    swapLog: () => { const f = reg('/swap.log'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; },
    pin: () => { const f = reg('kitpin'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; },
    lanes: () => hashTree(['.claude', '.claude-a', '.claude-b'].map((d) => path.join(h.home, d))),
  };
};
const hashTree = (roots: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isSymbolicLink()) out[p] = `link:${fs.readlinkSync(p)}`;
      else out[p] = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  roots.forEach(walk);
  return out;
};

const LANE_ENV = { claude: { ANTHROPIC_API_KEY: CANARY, LANE: 'main' }, 'claude-a': { ANTHROPIC_API_KEY: CANARY, LANE: 'lane-a' }, 'claude-b': { ANTHROPIC_BASE_URL: 'https://lane-b.example.test', LANE: 'lane-b' } } as const;
const cfgOf = (r: Rig, wrapper: string): string => r.dir(wrapper === 'claude' ? '.claude' : `.${wrapper}`);

/** The fixture: the row on lane-a (`claude-a`), both lanes' settings with an env block, the ccrc package, the store package pkg-a. */
const stage = (r: Rig, o: { wrapper?: string; ccrc?: boolean; pkgA?: boolean; route?: string | null } = {}): void => {
  const wrapper = o.wrapper ?? 'claude-a';
  r.h.sh(`_reg_set ${ID} wrapper ${wrapper}
          _reg_set ${ID} workdir '${r.h.home}'
          _reg_set ${ID} uuid ${UUID}`);
  for (const w of ['claude-a', 'claude-b'] as const) {
    fs.mkdirSync(cfgOf(r, w), { recursive: true });
    fs.writeFileSync(path.join(cfgOf(r, w), 'settings.json'), JSON.stringify({ env: LANE_ENV[w], theme: 'dark' }));
  }
  if (o.ccrc !== false) {
    const dir = r.dir('.cc-sessions', 'kit', 'ccrc');
    fs.mkdirSync(path.join(dir, CCRC_V), { recursive: true });
    fs.writeFileSync(path.join(dir, 'current'), `${CCRC_V}\n`);
    fs.writeFileSync(path.join(dir, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
  }
  if (o.pkgA !== false) fs.mkdirSync(r.dir('.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  // The two deny files every spawn merges (a sentinel rule each; `ccd-spawn-account-settings.test.ts` measures their content).
  fs.writeFileSync(r.dir('.cc-sessions', 'account-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(account-sentinel:*)'] } }));
  fs.writeFileSync(r.dir('.cc-sessions', 'child-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(child-sentinel:*)'] } }));
  if (o.route !== null) r.set('kit', o.route ?? LIVE);
};

/** The settings file a live launch names (`--settings '<path>'`), under the fixture's registry. */
const settingsPath = (r: Rig): string => r.dir('.cc-sessions', 'kit', 'run', `${ID}.settings.json`);
/** The launch line's flags (what follows the wrapper), and the one `--settings` read from the file the line names (never inline). */
const launch = (line: string, r: Rig): { settings: Record<string, any>; flags: string[]; text: string } => {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const m = /\/\.local\/bin\/[\w-]+' (.*) --dangerously-skip-permissions$/.exec(line);
  expect(m, line).not.toBeNull();
  const text = m![1]!;
  const s = /--settings '([^']*)'/.exec(text);
  expect(s, text).not.toBeNull();
  expect(s![1], 'the one --settings is a file ccd owns, not an inline value').toBe(`<HOME>/.cc-sessions/kit/run/${ID}.settings.json`);
  const flags = text.replace(/--settings '[^']*'/, '').replace(/--(session-id|resume) '[^']*'/, '').split(/\s+/).filter(Boolean);
  return { settings: JSON.parse(fs.readFileSync(settingsPath(r), 'utf8')), flags, text };
};
/** What a live launch appends (the launch line is normalised: the fixture home reads `<HOME>`). */
const LIVE_TAIL = ['--setting-sources', 'project,local', '--plugin-dir', `'<HOME>/.cc-sessions/kit/ccrc/${CCRC_V}'`, '--plugin-dir', "'<HOME>/.ccrc/kit/pkg-a/1.0.0'"];

let k: Rig;
let c: Rig;
beforeEach(() => { k = rig(); c = rig(); });
afterEach(() => { k.h.cleanup(); c.h.cleanup(); });

/** One refused spawn: no pane, one `kit-live-refused` line holding the record, the pin written when a first launch decided it. */
const expectRefused = (r: Rig, lines: string[], record: string): void => {
  expect(lines, r.swapLog()).toEqual([]);
  const refused = r.swapLog().split('\n').filter((l) => l.includes(`kit-live-refused ${ID}:`));
  expect(refused, r.swapLog()).toHaveLength(1);
  expect(refused[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: ${record}`);
  expect(r.swapLog().trimEnd().split('\n').pop(), 'the refusal is the last word: no launch line follows it').toBe(refused[0]);
};

describe('a live first launch composes the kit (K7, K8)', () => {
  it('1. the flags: Route B, the ccrc package then each store package; the one --settings holds every layer and the lane env by value', () => {
    stage(k);
    k.set('child', '17');
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    const { settings, flags } = launch(line!, k);
    // the lane env's value is NOWHERE on the composed command line (ps and /proc read it), and is in the settings file
    expect(line).not.toContain(CANARY);
    expect(line).not.toContain('lane-a');
    expect(fs.readFileSync(settingsPath(k), 'utf8')).toContain(CANARY);
    expect(fs.statSync(settingsPath(k)).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(settingsPath(k))).mode & 0o777).toBe(0o700);
    expect(flags.slice(-LIVE_TAIL.length)).toEqual(LIVE_TAIL);
    expect(flags.filter((f) => f === '--setting-sources')).toHaveLength(1);
    expect(flags).not.toContain('--strict-mcp-config');
    // the fleet pins, the account and child deny rules, the package's 14 hook events and status line, the lane env by value
    expect(settings.autoContinueAtUsageLimit).toBe(false);
    expect(settings.crossSessionInbound).toBe('refuse');
    expect(settings.idleCompaction).toBe(true);
    expect(settings.permissions.deny).toEqual(expect.arrayContaining(['Bash(account-sentinel:*)', 'Bash(child-sentinel:*)']));
    expect(Object.keys(settings.hooks)).toHaveLength(14);
    expect(settings.hooks).toEqual(LAUNCH_SETTINGS.hooks);
    expect(settings.statusLine).toEqual({ command: 'bash "$HOME/.claude/statusline-command.sh"', type: 'command' });
    expect(settings.env).toEqual(LANE_ENV['claude-a']);
    // Kit W3 (R7): the skip key rides the launch's own file, so the bypass dialog never shows and Claude Code never writes the
    // home's settings.json to record its acceptance (measured in the rig, kit-w3-bypass-write-a/-b).
    expect(settings.skipDangerousModePermissionPrompt).toBe(true);
    // ccrc's hook is registered once: one object holds each event, and the settings text names the hook script once per event
    const hookText = JSON.stringify(settings.hooks);
    expect(hookText.split('session-hook.sh').length - 1).toBe(14);
    // the pin and the journal
    const d = kitDigestOf([CCRC, PKG_A]);
    expect(k.pin()!.trim()).toMatch(new RegExp(`^v=1 mode=live role=reviewer digest=${d} entries=ccrc=builtin,pkg-a=1.0.0 ccrc=${CCRC_V} at=\\d+ record=ok$`));
    const j = k.swapLog().split('\n').find((l) => l.includes(`kit-live ${ID}:`));
    expect(j!.replace(/^\S+ \S+ /, '')).toBe(`kit-live ${ID}: 2 packages (${d.slice(0, 12)}); settings: env 2 keys, statusLine, hooks 14 events`);
    expect(k.swapLog()).not.toContain('kit-live-refused');
  });

  it('2. a later spawn with .kit removed composes the same flags and settings, and asks no server, store or agent', () => {
    stage(k);
    const first = launch(k.spawn()[0]!, k);
    const pin = k.pin();
    k.planted('started');
    fs.rmSync(k.reg('kit'));
    fs.rmSync(k.dir('.ccrc', 'accounts.json'), { force: true });   // no store, no roster file beyond the generated one: nothing else is asked
    fs.rmSync(settingsPath(k));   // every live spawn rewrites its settings file from the pin
    const second = launch(k.spawn()[0]!, k);
    expect(second.flags).toEqual(first.flags);
    expect(second.settings).toEqual(first.settings);
    expect(k.pin()).toBe(pin);
    expect(k.swapLog().match(/kit-live /g)).toHaveLength(2);
  });

  it('3. a swap to lane-b composes lane-b\'s env, the same packages, and the pin is untouched', () => {
    stage(k);
    const first = launch(k.spawn()[0]!, k);
    const pin = k.pin();
    k.planted('started');
    k.set('wrapper', 'claude-b');
    const swapped = launch(k.spawn()[0]!, k);
    expect(swapped.settings.env).toEqual(LANE_ENV['claude-b']);
    expect(swapped.settings.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(swapped.flags.slice(-6)).toEqual(first.flags.slice(-6));
    expect(k.pin()).toBe(pin);
  });

  it('4. a newer kit/ccrc/current never moves a relaunch: it names the version its pin names', () => {
    stage(k);
    k.spawn();
    const newer = 'ffffffffffff';
    fs.mkdirSync(k.dir('.cc-sessions', 'kit', 'ccrc', newer), { recursive: true });
    fs.writeFileSync(k.dir('.cc-sessions', 'kit', 'ccrc', newer, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
    fs.writeFileSync(k.dir('.cc-sessions', 'kit', 'ccrc', 'current'), `${newer}\n`);
    k.planted('started');
    const { flags } = launch(k.spawn()[0]!, k);
    expect(flags).toContain(`'<HOME>/.cc-sessions/kit/ccrc/${CCRC_V}'`);
    expect(flags.join(' ')).not.toContain(newer);
  });

  it('5. the pinned ccrc directory removed: ccrc-package-absent, no pane', () => {
    stage(k);
    k.spawn();
    k.planted('started');
    fs.rmSync(k.dir('.cc-sessions', 'kit', 'ccrc', CCRC_V), { recursive: true });
    expectRefused(k, k.spawn(), 'ccrc-package-absent');
    expect(k.swapLog().match(/kit-live-refused/g)).toHaveLength(1);
  });

  it('6. a pin that refused its first launch refuses every later spawn with the same word (open choice 2)', () => {
    stage(k, { ccrc: false });
    expectRefused(k, k.spawn(), 'ccrc-package-absent');
    expect(k.pin()!.trim()).toMatch(/ ccrc=- at=\d+ record=ccrc-package-absent$/);
    // the bytes arrive; the pin still decides
    const dir = k.dir('.cc-sessions', 'kit', 'ccrc');
    fs.mkdirSync(path.join(dir, CCRC_V), { recursive: true });
    fs.writeFileSync(path.join(dir, 'current'), `${CCRC_V}\n`);
    fs.writeFileSync(path.join(dir, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
    const again = k.spawn();
    expect(again).toEqual([]);
    expect(k.swapLog().match(/kit-live-refused \S+: ccrc-package-absent/g)).toHaveLength(2);
  });
});

describe('every refusal starts no pane and journals one kit-live-refused line', () => {
  it('7. a package with no directory: package-absent:pkg-b', () => {
    stage(k, { route: routeOf('live', [CCRC, PKG_A, PKG_B]) });
    expectRefused(k, k.spawn(), 'package-absent:pkg-b');
    expect(k.pin()!.trim()).toMatch(/ record=package-absent:pkg-b$/);
  });

  it('8. the lane\'s settings.json is not JSON, or an env of non-strings: lane-env-unreadable; an absent file is a lane with no env', () => {
    stage(k);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'settings.json'), 'not json {');
    expectRefused(k, k.spawn(), 'lane-env-unreadable');
    expect(k.pin()!.trim()).toMatch(/ record=lane-env-unreadable$/);

    const k2 = rig();
    try {
      stage(k2);
      fs.writeFileSync(path.join(cfgOf(k2, 'claude-a'), 'settings.json'), JSON.stringify({ env: { N: 1 } }));
      expectRefused(k2, k2.spawn(), 'lane-env-unreadable');
    } finally { k2.h.cleanup(); }

    const k3 = rig();
    try {
      stage(k3);
      fs.rmSync(path.join(cfgOf(k3, 'claude-a'), 'settings.json'));
      const { settings } = launch(k3.spawn()[0]!, k3);
      expect(settings.env).toEqual({});
      expect(k3.swapLog()).toContain('settings: env 0 keys');
    } finally { k3.h.cleanup(); }
  });

  it('9. an env value holding a quote launches (it rides the settings file, never the command line); a write that fails is kit-settings-unmergeable', () => {
    stage(k);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'settings.json'), JSON.stringify({ env: { A: "it's" } }));
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(launch(line!, k).settings.env).toEqual({ A: "it's" });
    expect(line).not.toContain("it's");

    // the directory ccd owns cannot be made (a plain file stands in its place): the merge cannot land, so no lane launches without its env
    const k2 = rig();
    try {
      stage(k2);
      fs.mkdirSync(k2.dir('.cc-sessions', 'kit'), { recursive: true });
      fs.writeFileSync(k2.dir('.cc-sessions', 'kit', 'run'), 'in the way');
      expectRefused(k2, k2.spawn(), 'kit-settings-unmergeable');
      expect(k2.pin()!.trim()).toMatch(/ record=kit-settings-unmergeable$/);
    } finally { k2.h.cleanup(); }
  });

  it('10. a hand-edited pin entry: kit-pin-mismatch', () => {
    stage(k);
    k.spawn();
    const pin = k.pin()!;
    fs.writeFileSync(k.reg('kitpin'), pin.replace('pkg-a=1.0.0', 'pkg-a=1.0.1'));
    k.planted('started');
    expectRefused(k, k.spawn(), 'kit-pin-mismatch');
  });

  it('10b. a standing route that is not the pin: kit-pin-mismatch; a missing route is no mismatch', () => {
    stage(k);
    k.spawn();
    k.planted('started');
    k.set('kit', routeOf('live', [CCRC, PKG_A, PKG_B]));
    expectRefused(k, k.spawn(), 'kit-pin-mismatch');
  });

  it('11. a torn pin under a live route: kit-pin-unreadable', () => {
    stage(k);
    fs.writeFileSync(k.reg('kitpin'), 'v=1 mode=li');
    k.planted('started');
    expectRefused(k, k.spawn(), 'kit-pin-unreadable');
  });

  it('12. a torn pin with no route file: kit-pin-unreadable (a known limit: the pin is the only witness of its mode)', () => {
    stage(k, { route: null });
    fs.writeFileSync(k.reg('kitpin'), 'garbage');
    k.planted('started');
    expectRefused(k, k.spawn(), 'kit-pin-unreadable');
  });

  /** A pin written by hand, as an editor would: its digest recomputed over `list` by ccd's own, so only the entries' grammar can refuse it. */
  const plantPin = (r: Rig, mode: 'live' | 'shadow', list: string): void => {
    const digest = r.h.sh(`_kit_entries_digest '${list}'`).trim();
    fs.writeFileSync(r.reg('kitpin'), `v=1 mode=${mode} role=reviewer digest=${digest} entries=${list} ccrc=${CCRC_V} at=1796000000 record=ok\n`);
    r.planted('started');
  };

  it('12b. a live pin whose entries are not of the grammar, its digest recomputed to match: kit-pin-unreadable, no pane, nothing run (review: pin entries reach a shell)', () => {
    for (const [list, dir] of [
      ['ccrc=builtin,x;touch${IFS}y=1', ['x;touch${IFS}y', '1']],
      ['ccrc=builtin,z$(id)=1', ['z$(id)', '1']],
      ['ccrc=builtin,pkg-a=1.0.0;id', ['pkg-a', '1.0.0;id']],
      ['..=1,ccrc=builtin', ['..', '1']],
      ['ccrc=builtin,pkg-a=..', ['pkg-a', '..']],
      ['.=1,ccrc=builtin', ['.', '1']],
    ] as const) {
      const r = rig();
      try {
        stage(r, { route: null });
        fs.mkdirSync(path.join(r.dir('.ccrc', 'kit'), ...dir), { recursive: true });   // the directory exists, so only the grammar stops it
        plantPin(r, 'live', list);
        expectRefused(r, r.spawn(), 'kit-pin-unreadable');
        expect(fs.existsSync(r.dir('y')), `${list}: nothing ran`).toBe(false);
        expect(fs.existsSync(settingsPath(r)), `${list}: no settings file`).toBe(false);
      } finally { r.h.cleanup(); }
    }
  });

  it('12c. a shadow pin whose entries are not of the grammar is TORN (the server reads it so too, review 4491 F2): under a valid shadow route it is journaled and launches with no plugin directory', () => {
    stage(k, { route: SHADOW });
    plantPin(k, 'shadow', 'ccrc=builtin,x;touch${IFS}y=1');
    const lines = k.spawn();
    expect(lines, k.swapLog()).toHaveLength(1);
    expect(lines[0]).not.toContain('--plugin-dir');
    expect(k.swapLog()).toMatch(new RegExp(`kit-pin-mismatch ${ID}: the pin could not be read`));
    expect(k.swapLog()).not.toContain('kit-live');
  });

  it('12e. the same shadow pin with no valid shadow route refuses kit-pin-unreadable, as a torn pin does (it used to launch)', () => {
    stage(k, { route: null });
    plantPin(k, 'shadow', 'ccrc=builtin,x;touch${IFS}y=1');
    expectRefused(k, k.spawn(), 'kit-pin-unreadable');
  });

  it('12f. a pin whose record word is outside the launch words, or whose :detail is not allowed on its word, is torn: kit-pin-unreadable, never the word', () => {
    for (const record of ['made-up-word', 'lane-env-unreadable:x', 'package-absent', 'package-absent:Pkg_B', 'ok:x']) {
      const r = rig();
      try {
        stage(r, { route: null });
        const d = r.h.sh(`_kit_entries_digest 'ccrc=builtin,pkg-a=1.0.0'`).trim();
        fs.writeFileSync(r.reg('kitpin'), `v=1 mode=live role=reviewer digest=${d} entries=ccrc=builtin,pkg-a=1.0.0 ccrc=${CCRC_V} at=1796000000 record=${record}\n`);
        r.planted('started');
        expectRefused(r, r.spawn(), 'kit-pin-unreadable');
      } finally { r.h.cleanup(); }
    }
  });

  it('12g. a live pin whose role is no launch profile row is torn; with the profiles file unreadable the role cannot be checked and it refuses kit-vocab-unavailable', () => {
    stage(k, { route: null });
    const d = k.h.sh(`_kit_entries_digest 'ccrc=builtin,pkg-a=1.0.0'`).trim();
    fs.writeFileSync(k.reg('kitpin'), `v=1 mode=live role=nosuchrole digest=${d} entries=ccrc=builtin,pkg-a=1.0.0 ccrc=${CCRC_V} at=1796000000 record=ok\n`);
    k.planted('started');
    expectRefused(k, k.spawn(), 'kit-pin-unreadable');
    const good = rig();
    try {
      stage(good, { route: null });
      plantPin(good, 'live', 'ccrc=builtin,pkg-a=1.0.0');
      expect(good.h.sh(`LAUNCH_PROFILES_JSON="$HOME/no-such-profiles.json"; _kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=kit-vocab-unavailable');
    } finally { good.h.cleanup(); }
  });

  it('12d. a live pin whose entry holds no quote is still composed with every plugin directory single-quoted, as --settings is', () => {
    stage(k);
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(line!.match(/--plugin-dir '[^']+'/g)).toEqual([`--plugin-dir '<HOME>/.cc-sessions/kit/ccrc/${CCRC_V}'`, "--plugin-dir '<HOME>/.ccrc/kit/pkg-a/1.0.0'"]);
    expect(line!.match(/--plugin-dir /g)).toHaveLength(2);
  });

  it('13. a malformed route reading v1:live:, at a first launch: route-kit-malformed, and no pin to write', () => {
    stage(k, { route: routeOf('live', [CCRC, PKG_A], '0'.repeat(64)) });
    expectRefused(k, k.spawn(), 'route-kit-malformed');
    expect(k.pin()).toBeNull();
    const k2 = rig();
    try {
      stage(k2, { route: 'v1:live:garbage' });
      expectRefused(k2, k2.spawn(), 'route-kit-malformed');
    } finally { k2.h.cleanup(); }
  });

  it('14. a profile\'s flags already carrying --setting-sources or --plugin-dir: kit-flags-conflict', () => {
    stage(k);
    const stub = (f: string): string => `_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="$2 ${f}"; PROFILE_SPAWN_ENV=; };`;
    expectRefused(k, k.spawn(stub('--setting-sources user')), 'kit-flags-conflict');
    const k2 = rig();
    try {
      stage(k2);
      expectRefused(k2, k2.spawn(`_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="$2 --plugin-dir=/x"; PROFILE_SPAWN_ENV=; };`), 'kit-flags-conflict');
    } finally { k2.h.cleanup(); }
  });
});

describe('a person\'s instructions file is never dropped silently (M7)', () => {
  const HOME_MD = (r: Rig): string => r.dir('.claude', 'CLAUDE.md');
  const writeHomeMd = (r: Rig): void => { fs.mkdirSync(r.dir('.claude'), { recursive: true }); fs.writeFileSync(HOME_MD(r), 'my instructions\n'); };

  // Kit W3 (the coordinator's ruling on M8): a lane's own CLAUDE.md is carried by value; one that cannot be read refuses.
  it('15. a lane config directory holding its own CLAUDE.md composes with its copy; one that cannot be read: home-instructions-unreadable', () => {
    stage(k);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'), 'lane instructions\n');
    const [line] = k.spawn();
    expect(line, k.swapLog()).toBeDefined();
    expect(line).toContain('--append-system-prompt-file');
    expect(k.pin()!.trim()).toMatch(/ record=ok$/);

    const k2 = rig();
    try {
      stage(k2);
      fs.mkdirSync(path.join(cfgOf(k2, 'claude-a'), 'CLAUDE.md'));
      expectRefused(k2, k2.spawn(), 'home-instructions-unreadable');
      expect(k2.pin()!.trim()).toMatch(/ record=home-instructions-unreadable$/);
    } finally { k2.h.cleanup(); }
  });

  it('16. the same file reached through a link launches; so does the one lane whose config directory IS $HOME/.claude', () => {
    stage(k);
    writeHomeMd(k);
    fs.symlinkSync(HOME_MD(k), path.join(cfgOf(k, 'claude-a'), 'CLAUDE.md'));
    expect(k.spawn(), k.swapLog()).toHaveLength(1);

    const k2 = rig();
    try {
      stage(k2, { wrapper: 'claude' });
      writeHomeMd(k2);
      fs.writeFileSync(k2.dir('.claude', 'settings.json'), JSON.stringify({ env: LANE_ENV.claude }));
      expect(k2.spawn(), k2.swapLog()).toHaveLength(1);
    } finally { k2.h.cleanup(); }
  });

  it('17. a swap to a lane that holds its own CLAUDE.md carries that lane\'s file; one whose file cannot be read refuses at the respawn', () => {
    stage(k);
    k.spawn();
    k.planted('started');
    fs.writeFileSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'), 'lane b instructions\n');
    k.set('wrapper', 'claude-b');
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
    expect(fs.readFileSync(k.dir('.cc-sessions', 'kit', 'run', `${ID}.instructions.md`), 'utf8')).toMatch(/\nlane b instructions\n$/);
    fs.rmSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'));
    fs.mkdirSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'));
    expectRefused(k, k.spawn(), 'home-instructions-unreadable');
  });

  it('18. the workdir outside $HOME while $HOME/.claude/CLAUDE.md exists: home-instructions-dropped with its own detail; no such file, no refusal', () => {
    stage(k);
    writeHomeMd(k);
    const outside = mkTmp('ccrc-kit-live-outside-');
    k.set('workdir', outside);
    expectRefused(k, k.spawn(), 'home-instructions-dropped:workdir-outside-home');
    expect(k.pin()!.trim()).toMatch(/ record=home-instructions-dropped:workdir-outside-home$/);

    const k2 = rig();
    try {
      stage(k2);
      k2.set('workdir', mkTmp('ccrc-kit-live-outside-'));
      expect(k2.spawn(), k2.swapLog()).toHaveLength(1);
    } finally { k2.h.cleanup(); }
  });
});

// F3 (review 4464): a live route on a STARTED session with no pin can only mean the pin was lost or removed, and a launch never
// falls back to the home's own setup. The compose and the read-only pre-check both refuse `kit-pin-missing` before any pane
// starts or ends; a shadow route (or none) keeps PR A's launch.
describe('a live route whose pin is gone refuses kit-pin-missing, never a launch from the home\'s own setup (F3)', () => {
  const NOPROFILES = 'LAUNCH_PROFILES_JSON="$HOME/no-such-profiles.json";';

  it('29. started + a live route + no pin: kit-pin-missing, no pane, no pin, no settings file', () => {
    stage(k);
    k.planted('started');
    expectRefused(k, k.spawn(), 'kit-pin-missing');
    expect(k.pin()).toBeNull();
    expect(fs.existsSync(k.dir('.cc-sessions', 'kit', 'run')), 'a refusal writes no settings file').toBe(false);
  });

  it('30. a real live launch whose pin is then removed (the session\'s own forms, or a disk fault) refuses the next spawn the same way', () => {
    stage(k);
    expect(k.spawn(), k.swapLog()).toHaveLength(1);
    k.planted('started');
    fs.rmSync(k.reg('kitpin'));
    expectRefused(k, k.spawn(), 'kit-pin-missing');
    expect(k.pin(), 'a refused spawn never re-derives a pin (K8)').toBeNull();
  });

  it('31. a shadow route, started, no pin: PR A\'s launch, its argv equal to a no-kit spawn\'s, and the read-only check passes', () => {
    stage(k, { route: SHADOW }); stage(c, { route: null });
    k.planted('started'); c.planted('started');
    const kLines = k.spawn(), cLines = c.spawn();
    expect(cLines.length).toBeGreaterThan(0);
    expect(kLines).toStrictEqual(cLines);
    expect(k.swapLog()).not.toMatch(/kit-/);
    expect(k.pin()).toBeNull();
    const log = k.swapLog();
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo rc=$?`)).toBe('rc=0');
    expect(k.swapLog()).toBe(log);
  });

  it('32. a started route that is not a shadow one and has no pin refuses: v1:live: reads as a lost pin, any other text is route-kit-malformed; v1:shadow: launches', () => {
    for (const [route, word] of [['v1:live:garbage', 'kit-pin-missing'], [routeOf('live', [CCRC, PKG_A], '0'.repeat(64)), 'kit-pin-missing'], ['garbage', 'route-kit-malformed']] as const) {
      const r = rig();
      try {
        stage(r, { route });
        r.planted('started');
        expectRefused(r, r.spawn(), word);
        expect(r.pin()).toBeNull();
      } finally { r.h.cleanup(); }
    }
    const r2 = rig(); const c2 = rig();
    try {
      stage(r2, { route: 'v1:shadow:garbage' }); stage(c2, { route: null });
      r2.planted('started'); c2.planted('started');
      const lines = r2.spawn();
      expect(lines.length).toBeGreaterThan(0);
      expect(lines).toStrictEqual(c2.spawn());
      expect(r2.swapLog()).not.toContain('kit-live-refused');
    } finally { r2.h.cleanup(); c2.h.cleanup(); }
  });

  it('33. _kit_launch_ok: a started live route with no pin is rc 1 with the word, writes nothing; a session never started passes (its first launch decides)', () => {
    stage(k);
    k.planted('started');
    const log = k.swapLog();
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=kit-pin-missing');
    expect(k.swapLog()).toBe(log);
    fs.rmSync(k.reg('started'));
    expect(k.h.sh(`_kit_launch_ok ${ID} claude-a; echo rc=$?`)).toBe('rc=0');
  });

  // A5 (review 4464): `_route_valid kit` answers 2 when the launch profiles file cannot be read; the kit callers keep that word.
  it('34. the first launch with the launch profiles unreadable: a live route refuses kit-vocab-unavailable (not route-kit-malformed), a shadow one journals it and launches, no pin either way', () => {
    stage(k);
    expectRefused(k, k.spawn(NOPROFILES), 'kit-vocab-unavailable');
    expect(k.pin()).toBeNull();

    const s = rig(); const sc = rig();
    try {
      stage(s, { route: SHADOW }); stage(sc, { route: null });
      const lines = s.spawn(NOPROFILES);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines).toStrictEqual(sc.spawn(NOPROFILES));
      expect(s.swapLog()).toMatch(new RegExp(`kit-shadow-refused ${ID}: kit-vocab-unavailable`));
      expect(s.pin()).toBeNull();
    } finally { s.h.cleanup(); sc.h.cleanup(); }

    // a value that is simply wrong keeps its own word, with the vocabulary readable
    const bad = rig();
    try { stage(bad, { route: 'v1:live:garbage' }); expectRefused(bad, bad.spawn(), 'route-kit-malformed'); } finally { bad.h.cleanup(); }
  });

  it('35. a torn pin under a valid shadow route whose vocabulary cannot be read refuses kit-vocab-unavailable (it cannot vouch); readable, it launches (case 19)', () => {
    stage(k, { route: SHADOW });
    fs.writeFileSync(k.reg('kitpin'), 'v=1 torn');
    k.planted('started');
    expectRefused(k, k.spawn(NOPROFILES), 'kit-vocab-unavailable');
    expect(k.h.sh(`LAUNCH_PROFILES_JSON="$HOME/no-such-profiles.json"; _kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=1 why=kit-vocab-unavailable');
  });

  // Review 4511 F2 (the coordinator's ruling): a pin's own mode decides what an unreadable vocabulary refuses. A well-formed SHADOW pin
  // whose role cannot be checked stays shadow and launches as main does; a live one still refuses (12g).
  it('35b. a well-formed SHADOW pin with the launch profiles unreadable launches, its argv equal to a no-kit spawn\'s, and a move is not refused', () => {
    const list = 'ccrc=builtin,pkg-a=1.0.0';
    stage(k, { route: SHADOW }); stage(c, { route: null });
    const digest = k.h.sh(`_kit_entries_digest '${list}'`).trim();
    fs.writeFileSync(k.reg('kitpin'), `v=1 mode=shadow role=reviewer digest=${digest} entries=${list} ccrc=${CCRC_V} at=1796000000 record=ok\n`);
    k.planted('started'); c.planted('started');
    const kLines = k.spawn(NOPROFILES), cLines = c.spawn(NOPROFILES);
    expect(cLines.length).toBeGreaterThan(0);
    expect(kLines, k.swapLog()).toStrictEqual(cLines);
    expect(k.swapLog()).not.toContain('kit-live-refused');
    expect(k.swapLog()).not.toContain('kit-vocab-unavailable');
    expect(fs.existsSync(k.dir('.cc-sessions', 'kit', 'run')), 'a shadow launch writes no settings file').toBe(false);
    expect(k.h.sh(`LAUNCH_PROFILES_JSON="$HOME/no-such-profiles.json"; _kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
  });
});

describe('shadow stays as PR A had it, and the seams hold', () => {
  it('19. a torn pin under a v1:shadow: route launches, its argv equal to a no-kit spawn\'s (PR A)', () => {
    stage(k, { route: SHADOW }); stage(c, { route: null });
    fs.writeFileSync(k.reg('kitpin'), 'v=1 torn');
    k.planted('started'); c.planted('started');
    const kLines = k.spawn(), cLines = c.spawn();
    expect(cLines.length).toBeGreaterThan(0);
    expect(kLines).toStrictEqual(cLines);
    expect(k.swapLog()).toMatch(new RegExp(`kit-pin-mismatch ${ID}: `));
    expect(k.swapLog()).not.toContain('kit-live');
    for (const r of [k, c]) expect(fs.existsSync(r.dir('.cc-sessions', 'kit', 'run')), 'a shadow or no-kit launch writes no settings file').toBe(false);
  });

  it('19b. _reg_purge takes the live settings file with the row', () => {
    stage(k);
    k.spawn();
    expect(fs.existsSync(settingsPath(k))).toBe(true);
    k.h.sh(`_reg_purge ${ID}`);
    expect(fs.existsSync(settingsPath(k))).toBe(false);
    expect(fs.existsSync(k.reg('kitpin'))).toBe(false);
  });

  it('20. the lane env\'s value reaches the --settings value and never swap.log or the pin', () => {
    stage(k);
    const first = k.spawn();
    k.planted('started');
    const second = k.spawn();
    expect(launch(first[0]!, k).settings.env.ANTHROPIC_API_KEY).toBe(CANARY);
    expect(launch(second[0]!, k).settings.env.ANTHROPIC_API_KEY).toBe(CANARY);
    for (const l of [...first, ...second]) expect(l, 'no composed command line holds the value').not.toContain(CANARY);
    expect(k.pin()).not.toContain(CANARY);
    expect(k.swapLog()).not.toContain(CANARY);
    const k2 = rig();
    try {
      stage(k2, { route: routeOf('live', [CCRC, PKG_A, PKG_B]) });
      k2.spawn();
      expect(k2.pin()).not.toContain(CANARY);
      expect(k2.swapLog()).not.toContain(CANARY);
    } finally { k2.h.cleanup(); }
  });

  it('21. every file under each lane\'s config directory hashes the same before and after every spawn (R7)', () => {
    stage(k);
    fs.mkdirSync(k.dir('.claude'), { recursive: true });
    fs.writeFileSync(k.dir('.claude', 'CLAUDE.md'), 'mine\n');
    fs.writeFileSync(k.dir('.claude', 'settings.json'), JSON.stringify({ env: { X: '1' } }));
    const before = k.lanes();
    expect(Object.keys(before).length).toBeGreaterThanOrEqual(4);
    k.spawn();
    k.planted('started');
    k.spawn();
    k.set('wrapper', 'claude-b');
    k.spawn();
    fs.writeFileSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'), 'b\n');
    const mid = k.lanes();
    k.spawn();   // a refused spawn writes no home either
    expect(k.lanes()).toStrictEqual(mid);
    delete mid[path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md')];
    expect(mid).toStrictEqual(before);
  });

  it('22. ccd caps prints kit-live-v1 right after kit-route-v1', () => {
    const caps = k.h.sh('cmd_caps').split('\n');
    const i = caps.indexOf('kit-route-v1');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(caps[i + 1]).toBe('kit-live-v1');
  });
});

describe('the settle answers the bypass dialog of a live kit spawn (M6, the coordinator\'s ruling)', () => {
  it('23. a "Bypass Permissions mode" dialog is answered with "Yes, I accept" (Enter on the Yes line, Down first from No)', () => {
    for (const [pane, down] of [
      ['Bypass Permissions mode\n ❯ Yes, I accept\n   No, exit\nEnter to confirm', false],
      ['Bypass Permissions mode\n ❯ No, exit\n   Yes, I accept\nEnter to confirm', true],
    ] as const) {
      const r = rig();
      try {
        stage(r);
        r.h.sh('rm -f "$HOME/ccd-calls" "$HOME/pane-calls"');
        // The pane stub: the dialog on the first capture, then a ready prompt; every other tmux call is recorded.
        const snip = `sleep() { :; };
            tmux() { ${WIDE_PANE} case "$1" in
              new-session) : > "$HOME/pane-up"; echo "tmux $*" >> "$HOME/ccd-calls" ;;
              has-session) [[ -e "$HOME/pane-up" ]] ;;
              capture-pane)
                n=$(cat "$HOME/pane-calls" 2>/dev/null || echo 0); echo $((n+1)) > "$HOME/pane-calls"
                if [[ "$n" -lt 1 ]]; then printf '%s' "$PANE_TEXT"; else printf '%s' '? for shortcuts'; fi ;;
              *) echo "tmux $*" >> "$HOME/ccd-calls" ;;
            esac; };
            _spawn ${ID} new; :`;
        spawnSyncGroup('bash', ['-c', 'a_src=$A_SRC a_snip=$A_SNIP; unset A_SRC A_SNIP; source "$a_src"; eval "$a_snip"'], {
          env: ghContainedEnv(r.h.home, { ...r.h.env(), A_SRC: CCD, PANE_TEXT: pane, A_SNIP: snip }, { systemd: true, tmux: true, net: true }),
          cwd: r.h.home, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL',
        });
        const calls = r.h.calls();
        expect(r.swapLog(), 'a live kit spawn, not a no-kit one').toMatch(new RegExp(`kit-live ${ID}:`));
        expect(calls.some((x) => x.startsWith('tmux new-session'))).toBe(true);
        const keys = calls.filter((x) => x.includes('send-keys'));
        expect(keys.some((x) => x.includes('Enter'))).toBe(true);
        expect(keys.some((x) => x.includes('Down'))).toBe(down);
      } finally { r.h.cleanup(); }
    }
  });
});

// A move that ends the pane before it respawns asks the kit first (`_kit_launch_ok`, read only), as the launch profile's
// pre-check does (`ccd-launch-surface-moves.test.ts`, whose unit-manager and tmux stubs and git workspace these reuse): a lane that
// fails a kit check is refused with the kit's word and the old pane is never killed.
describe('a move never ends a live-pinned pane it cannot respawn (swap, start, restart)', () => {
  const STUBS = `sleep() { :; };
    _svc_start() { echo "_svc_start $*" >> "$HOME/ccd-calls"; return 1; };
    _svc_stop() { echo "_svc_stop $*" >> "$HOME/ccd-calls"; return 0; };
    _svc_reset_failed() { :; }; _svc_enable() { :; }; _have_systemctl() { return 1; };
    tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; case "\${1:-}" in has-session) echo "can't find session: x" >&2; return 1 ;; esac; return 0; };`;
  /** A live-pinned reviewer on `claude` (its own config directory `.claude`), in a git workspace under HOME, with a transcript to carry. */
  const seedMove = (r: Rig): void => {
    stage(r, { wrapper: 'claude', route: null });
    fs.mkdirSync(r.dir('.claude'), { recursive: true });
    fs.writeFileSync(r.dir('.claude', 'settings.json'), JSON.stringify({ env: LANE_ENV.claude }));
    const wd = r.dir('projects', 'project-a');
    fs.mkdirSync(wd, { recursive: true });
    r.h.sh(`git -C '${wd}' init -q`);
    r.set('workdir', wd);
    r.set('project', 'project-a');
    const mdir = fs.realpathSync(wd).replace(/[/._]/g, '-');
    fs.mkdirSync(r.dir('.claude', 'projects', mdir), { recursive: true });
    fs.writeFileSync(r.dir('.claude', 'projects', mdir, `${UUID}.jsonl`), '{"type":"message"}\n');
    const d = kitDigestOf([CCRC, PKG_A]);
    fs.writeFileSync(r.reg('kitpin'), `v=1 mode=live role=reviewer digest=${d} entries=ccrc=builtin,pkg-a=1.0.0 ccrc=${CCRC_V} at=1796000000 record=ok\n`);
    r.planted('started');
  };
  const runMove = (r: Rig, snippet: string): { code: number; out: string } => {
    try { return { code: 0, out: r.h.sh(`${STUBS} ${snippet} 2>&1`, { TMUX: '' }) }; }
    catch (e) { const err = e as { status?: number; stdout?: Buffer | string }; return { code: err.status ?? 1, out: String(err.stdout ?? '') }; }
  };
  const kills = (r: Rig): string[] => r.h.calls().filter((c) => c.startsWith('tmux kill-session') || c.startsWith('_svc_stop'));
  const refused = (r: Rig): string[] => r.swapLog().split('\n').filter((l) => l.includes(`kit-live-refused ${ID}:`));

  it('24. a swap to a lane whose settings.json is not JSON refuses with the kit word, and the old pane is never ended', () => {
    seedMove(k);
    fs.writeFileSync(path.join(cfgOf(k, 'claude-b'), 'settings.json'), 'not json {');
    const before = k.lanes();
    const r = runMove(k, `cmd_swap ${ID} claude-b`);
    expect(r.code, r.out).not.toBe(0);
    expect(kills(k), 'no kill, no unit stop').toEqual([]);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(k.h.reg(ID, 'wrapper')).toBe('claude');
    expect(refused(k)).toHaveLength(1);
    expect(refused(k)[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: lane-env-unreadable`);
    expect(k.h.reg(ID, 'swapblocked')).toContain('kit: lane-env-unreadable');
    // Kit W3: a lane word is the lane's to fix, so the refusal says so (a pin word says no lane helps: test 36).
    expect(`${k.h.reg(ID, 'swapblocked')}\n${r.out}`).toContain('fix that lane, or swap to another.');
    expect(`${k.h.reg(ID, 'swapblocked')}\n${r.out}`).not.toContain('no lane helps');
    expect(k.swapLog()).not.toMatch(/kit-live /);
    expect(k.lanes(), 'the lanes are read, never written').toStrictEqual(before);
    expect(fs.existsSync(k.dir('.cc-sessions', 'kit', 'run')), 'a pre-check writes no settings file').toBe(false);
    expect(k.pin()!.trim()).toMatch(/ record=ok$/);
  });

  // Kit W3 (the coordinator's ruling on M8): a lane's own CLAUDE.md that can be read is carried, so only one that cannot refuses.
  it('25. a swap to a lane whose own CLAUDE.md cannot be read refuses the same way, before teardown', () => {
    seedMove(k);
    fs.mkdirSync(path.join(cfgOf(k, 'claude-b'), 'CLAUDE.md'));
    const r = runMove(k, `cmd_swap ${ID} claude-b`);
    expect(r.code, r.out).not.toBe(0);
    expect(kills(k)).toEqual([]);
    expect(k.h.reg(ID, 'wrapper')).toBe('claude');
    expect(refused(k)).toHaveLength(1);
    expect(refused(k)[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: home-instructions-unreadable`);
    expect(k.h.reg(ID, 'swapblocked')).toContain('kit: home-instructions-unreadable');
    expect(`${k.h.reg(ID, 'swapblocked')}\n${r.out}`).toContain('fix that lane, or swap to another.');
  });

  it('26. a swap to a good lane goes through and its respawn composes that lane\'s env', () => {
    seedMove(k);
    const r = runMove(k, `cmd_swap ${ID} claude-b`);
    expect(refused(k), r.out).toEqual([]);
    expect(kills(k).length, r.out).toBeGreaterThan(0);
    expect(k.h.reg(ID, 'wrapper')).toBe('claude-b');
    const line = k.h.calls().filter((c) => c.startsWith('tmux new-session')).map((c) => c.split(k.h.home).join('<HOME>')).pop();
    expect(line, r.out + k.swapLog()).toBeDefined();
    const { settings, flags } = launch(line!, k);
    expect(settings.env).toEqual(LANE_ENV['claude-b']);
    expect(flags.slice(-LIVE_TAIL.length)).toEqual(LIVE_TAIL);
  });

  it('27. the restart after a refused swap, once the source lane moved under it, starts nothing and says why', () => {
    seedMove(k);
    // The carry finds nothing after the flush (the uuid rotates at the kill), so the swap is refused with a restart on the source;
    // the kill also breaks the source lane's settings, so the restart is the move the probe must stop.
    const r = runMove(k, `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"
        case "\${1:-}" in
          kill-session) _reg_set ${ID} uuid 22222222-2222-4222-8222-222222222222; printf 'not json' > "$HOME/.claude/settings.json" ;;
          has-session) echo "can't find session: x" >&2; return 1 ;;
        esac; return 0; };
      cmd_swap ${ID} claude-b`);
    expect(r.code, r.out).not.toBe(0);
    expect(k.h.calls().filter((c) => c.startsWith('tmux kill-session'))).toHaveLength(1);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(refused(k)).toHaveLength(1);
    expect(k.h.reg(ID, 'swapblocked'), 'the row says the session is down').toContain('the session is down, not restarted: kit: lane-env-unreadable');
  });

  it('28. ccd start of a live-pinned row whose lane fails refuses before it writes anything; a shadow pin or none passes', () => {
    seedMove(k);
    fs.writeFileSync(k.dir('.claude', 'settings.json'), 'not json {');
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.stopped"`);
    const r = runMove(k, `CCD_IN_UNIT=1 cmd_start ${ID}`);
    expect(r.code, r.out).not.toBe(0);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(fs.existsSync(k.reg('stopped'))).toBe(true);
    expect(refused(k)).toHaveLength(1);

    // a shadow pin, and no pin at all, pass the read-only check whatever the lane holds (rc 0, nothing written)
    for (const pin of ['shadow', null] as const) {
      const r2 = rig();
      try {
        seedMove(r2);
        fs.writeFileSync(r2.dir('.claude', 'settings.json'), 'not json {');
        if (pin === null) fs.rmSync(r2.reg('kitpin'));
        else fs.writeFileSync(r2.reg('kitpin'), fs.readFileSync(r2.reg('kitpin'), 'utf8').replace('mode=live', 'mode=shadow'));
        const log = r2.swapLog();
        expect(r2.h.sh(`_kit_launch_ok ${ID} claude; echo rc=$?`)).toBe('rc=0');
        expect(r2.swapLog()).toBe(log);
        expect(fs.existsSync(r2.dir('.cc-sessions', 'kit', 'run'))).toBe(false);
      } finally { r2.h.cleanup(); }
    }
  });

  // F3: the pin of a started, live-routed session is gone. Each move refuses with `kit-pin-missing` and the session keeps running.
  it('36. a swap of a live-routed session whose pin is gone refuses kit-pin-missing before the old pane is touched', () => {
    seedMove(k);
    k.set('kit', LIVE);
    fs.rmSync(k.reg('kitpin'));
    const before = k.lanes();
    const r = runMove(k, `cmd_swap ${ID} claude-b`);
    expect(r.code, r.out).not.toBe(0);
    expect(kills(k), 'no kill, no unit stop').toEqual([]);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(k.h.reg(ID, 'wrapper')).toBe('claude');
    expect(refused(k)).toHaveLength(1);
    expect(refused(k)[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: kit-pin-missing`);
    expect(k.h.reg(ID, 'swapblocked')).toContain('kit: kit-pin-missing');
    // Kit W3: a pin word is no lane's to fix, so the refusal never advises a swap that cannot help.
    expect(`${k.h.reg(ID, 'swapblocked')}\n${r.out}`).toContain('no lane helps');
    expect(`${k.h.reg(ID, 'swapblocked')}\n${r.out}`).not.toContain('swap to another');
    expect(k.pin()).toBeNull();
    expect(k.lanes()).toStrictEqual(before);
  });

  it('37. the restart after a refused swap, the pin lost under it, starts nothing and says kit-pin-missing', () => {
    seedMove(k);
    k.set('kit', LIVE);
    const r = runMove(k, `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"
        case "\${1:-}" in
          kill-session) _reg_set ${ID} uuid 22222222-2222-4222-8222-222222222222; rm -f "$HOME/.cc-sessions/${ID}.kitpin" ;;
          has-session) echo "can't find session: x" >&2; return 1 ;;
        esac; return 0; };
      cmd_swap ${ID} claude-b`);
    expect(r.code, r.out).not.toBe(0);
    expect(k.h.calls().filter((c) => c.startsWith('tmux kill-session'))).toHaveLength(1);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(refused(k)).toHaveLength(1);
    expect(refused(k)[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: kit-pin-missing`);
    expect(k.h.reg(ID, 'swapblocked')).toContain('the session is down, not restarted: kit: kit-pin-missing');
  });

  it('38. ccd start (a resume) of a stopped, live-routed row whose pin is gone refuses before it writes anything; the row stays stopped', () => {
    seedMove(k);
    k.set('kit', LIVE);
    fs.rmSync(k.reg('kitpin'));
    k.h.sh(`: > "$HOME/.cc-sessions/${ID}.stopped"`);
    const r = runMove(k, `CCD_IN_UNIT=1 cmd_start ${ID}`);
    expect(r.code, r.out).not.toBe(0);
    expect(k.h.calls().filter((c) => c.startsWith('tmux new-session'))).toEqual([]);
    expect(fs.existsSync(k.reg('stopped'))).toBe(true);
    expect(refused(k)).toHaveLength(1);
    expect(refused(k)[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-live-refused ${ID}: kit-pin-missing`);
    expect(k.pin()).toBeNull();
  });

  it('39. a shadow route and no pin on a started session: a swap goes through as on main', () => {
    seedMove(k);
    k.set('kit', SHADOW);
    fs.rmSync(k.reg('kitpin'));
    const r = runMove(k, `cmd_swap ${ID} claude-b`);
    expect(refused(k), r.out).toEqual([]);
    expect(kills(k).length, r.out).toBeGreaterThan(0);
    expect(k.h.reg(ID, 'wrapper')).toBe('claude-b');
  });
});
