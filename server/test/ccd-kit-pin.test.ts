// server/test/ccd-kit-pin.test.ts
//
// The kit's pin in ccd (Kit W2, Task 6; plan 2026-11-30-kit-w2-one-lane; D-9193): `_kit_spawn_compose`, called from `_spawn_start`
// right before the advisor. A session whose route file `.kit` stands, with no `.started` and no pin, gets `$REG/<id>.kitpin` at
// its first spawn and one swap.log line saying what a kit launch WOULD carry; it composes NOTHING onto the claude command line.
// Every later spawn reads the pin alone. Fixture HOMEs only; the spawn substrate is `ccd-advisor-spawn.test.ts`'s (tmux stubbed,
// the launch line captured). Each case runs a rig with the kit beside a control rig without it, and compares the launch lines.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

const ID = 'lane-a-project-a';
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

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PLUG: KitEntry = { name: 'plugin-a@market-a', version: '5.0.1', builtin: false };
const routeOf = (entries: KitEntry[], digest?: string): string =>
  encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: digest ?? kitDigestOf(entries), entries })!;
const ONE = routeOf([CCRC]);
const TWO = routeOf([CCRC, PLUG]);

interface Rig {
  h: CcdHarness;
  reg: (f: string) => string;
  seed: (wrapper?: string) => void;
  set: (f: string, v: string) => void;
  planted: (f: string) => void;
  spawn: (pre?: string) => string[];
  swapLog: () => string;
  pin: () => string | null;
  lanes: () => Record<string, string>;
}

const rig = (): Rig => {
  const h = makeCcdHarness('ccrc-ccd-kit-pin-');
  const reg = (f: string): string => path.join(h.home, '.cc-sessions', f.startsWith('/') ? f.slice(1) : `${ID}.${f}`);
  const HOME = h.home;
  const norm = (l: string): string => l.split(HOME).join('<HOME>')
    .replace(/CCRC_SESSION_TMPDIR='[^']*'/g, "CCRC_SESSION_TMPDIR='<TMP>'");
  return {
    h, reg,
    seed: (wrapper = 'claude') => {
      h.sh(`_reg_set ${ID} wrapper ${wrapper}
            _reg_set ${ID} workdir '${h.home}'
            _reg_set ${ID} uuid ${UUID}`);
    },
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
    lanes: () => hashTree([path.join(h.home, '.claude'), path.join(h.home, '.claude-a'), path.join(h.home, '.claude-b')]),
  };
};

const hashTree = (roots: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[p] = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  roots.forEach(walk);
  return out;
};

/** The same fixture on a rig: lane settings (the canary in its env), the ccrc package, and the row. */
const stage = (r: Rig, o: { ccrc?: boolean; settings?: string | null; wrapper?: string } = {}): void => {
  const wrapper = o.wrapper ?? 'claude';
  r.seed(wrapper);
  const cfg = path.join(r.h.home, wrapper === 'claude' ? '.claude' : `.${wrapper}`);
  fs.mkdirSync(cfg, { recursive: true });
  const settings = o.settings === undefined ? JSON.stringify({ env: { ANTHROPIC_API_KEY: CANARY, OTHER: 'x' } }) : o.settings;
  if (settings !== null) fs.writeFileSync(path.join(cfg, 'settings.json'), settings);
  if (o.ccrc !== false) {
    const dir = path.join(r.h.home, '.cc-sessions', 'kit', 'ccrc');
    fs.mkdirSync(path.join(dir, CCRC_V), { recursive: true });
    fs.writeFileSync(path.join(dir, 'current'), `${CCRC_V}\n`);
    fs.writeFileSync(path.join(dir, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify({ hooks: { PreToolUse: [], Stop: [] } }));
  }
};

let k: Rig;   // the kit's rig
let c: Rig;   // the control: the same fixture, no route
beforeEach(() => { k = rig(); c = rig(); });
afterEach(() => { k.h.cleanup(); c.h.cleanup(); });

const pkgDir = (r: Rig): string => path.join(r.h.home, '.cc-sessions', 'kit', 'ccrc', CCRC_V);

describe('_kit_spawn_compose: the first spawn writes the pin and composes nothing (K8, D-9193)', () => {
  it('1. a valid .kit: the pin, the shadow line, and a launch line byte-equal to a no-kit spawn', () => {
    stage(k); stage(c);
    k.set('kit', ONE);
    const kLines = k.spawn(), cLines = c.spawn();
    expect(cLines.length).toBeGreaterThan(0);
    expect(kLines).toStrictEqual(cLines);
    const d = kitDigestOf([CCRC]);
    expect(k.pin()!.trim()).toMatch(new RegExp(
      `^v=1 mode=shadow role=reviewer digest=${d} entries=ccrc=builtin ccrc=${CCRC_V} at=\\d+ record=ok$`));
    const line = k.swapLog().split('\n').find((l) => l.includes(`kit-shadow ${ID}:`));
    expect(line, k.swapLog()).toBeDefined();
    expect(line!.replace(/^\S+ \S+ /, '')).toBe(
      `kit-shadow ${ID}: would carry 1 packages (${d.slice(0, 12)}): --setting-sources project,local --plugin-dir ${pkgDir(k)} ; settings: env 2 keys, statusLine, hooks 2 events`);
    expect(k.swapLog()).not.toContain('kit-shadow-refused');
    expect(c.pin()).toBeNull();
    expect(c.swapLog()).not.toContain('kit-shadow');
  });

  it('2. a later spawn (started, .kit removed) leaves the pin byte-identical, journals no kit line, argv equals a no-kit spawn', () => {
    stage(k); stage(c);
    k.set('kit', ONE);
    k.spawn();
    const pin = k.pin();
    expect(pin).not.toBeNull();
    const logBefore = k.swapLog();
    k.planted('started'); c.planted('started');
    fs.rmSync(k.reg('kit'));
    const kLines = k.spawn(), cLines = c.spawn();
    expect(kLines).toStrictEqual(cLines);
    expect(k.pin()).toBe(pin);
    expect(k.swapLog()).toBe(logBefore);
  });

  it('3. a swap to another lane then a spawn reuses the pin unchanged (the row\'s wrapper field changed, then a spawn)', () => {
    stage(k); stage(c);
    k.set('kit', ONE);
    k.spawn();
    const pin = k.pin();
    const logBefore = k.swapLog();
    fs.mkdirSync(path.join(k.h.home, '.claude-a'), { recursive: true });
    fs.writeFileSync(path.join(k.h.home, '.claude-a', 'settings.json'), JSON.stringify({ env: { A: '1', B: '2', C: '3' } }));
    k.set('wrapper', 'claude-a');
    k.planted('started');
    const lines = k.spawn();
    expect(lines.length).toBeGreaterThan(0);
    expect(k.pin()).toBe(pin);
    expect(k.swapLog().slice(logBefore.length)).not.toMatch(/kit-/);
  });
});

describe('_kit_spawn_compose: what the record says', () => {
  it('4. a package with no directory: package-absent:<name> and a refused line; with the directory, ok and its --plugin-dir', () => {
    stage(k); stage(c);
    k.set('kit', TWO);
    k.spawn();
    expect(k.pin()!.trim()).toMatch(/ record=package-absent:plugin-a@market-a$/);
    expect(k.swapLog()).toMatch(new RegExp(`kit-shadow-refused ${ID}: package-absent:plugin-a@market-a`));
    expect(k.swapLog()).not.toMatch(/kit-shadow lane/);

    const k2 = rig();
    try {
      stage(k2);
      const pdir = path.join(k2.h.home, '.ccrc', 'kit', 'plugin-a@market-a', '5.0.1');
      fs.mkdirSync(pdir, { recursive: true });
      k2.set('kit', TWO);
      k2.spawn();
      expect(k2.pin()!.trim()).toMatch(/ entries=ccrc=builtin,plugin-a@market-a=5\.0\.1 ccrc=abcdef012345 at=\d+ record=ok$/);
      const line = k2.swapLog().split('\n').find((l) => l.includes(`kit-shadow ${ID}:`))!;
      expect(line).toContain(`would carry 2 packages (${kitDigestOf([CCRC, PLUG]).slice(0, 12)})`);
      expect(line).toContain(`--plugin-dir ${pkgDir(k2)} --plugin-dir ${pdir} ;`);
    } finally { k2.h.cleanup(); }
  });

  it('5. no ccrc package staged: ccrc=- and record=ccrc-package-absent', () => {
    stage(k, { ccrc: false });
    k.set('kit', ONE);
    k.spawn();
    expect(k.pin()!.trim()).toMatch(/ ccrc=- at=\d+ record=ccrc-package-absent$/);
    expect(k.swapLog()).toMatch(new RegExp(`kit-shadow-refused ${ID}: ccrc-package-absent`));
  });

  it('6. a settings.json that is not an object: lane-env-unreadable; no settings.json: ok with env 0 keys', () => {
    stage(k, { settings: '[1,2]' });
    k.set('kit', ONE);
    k.spawn();
    expect(k.pin()!.trim()).toMatch(/ record=lane-env-unreadable$/);
    expect(k.swapLog()).toMatch(new RegExp(`kit-shadow-refused ${ID}: lane-env-unreadable`));

    const k2 = rig();
    try {
      stage(k2, { settings: null });
      k2.set('kit', ONE);
      k2.spawn();
      expect(k2.pin()!.trim()).toMatch(/ record=ok$/);
      expect(k2.swapLog()).toContain('settings: env 0 keys, statusLine, hooks 2 events');
    } finally { k2.h.cleanup(); }
  });
});

// A2 (review 4464): the shadow first launch asks the live arm's own read-only rules (`_kit_live_compose … check`), so the line the
// Live confirm tells the operator to read first predicts a live launch. It journals (and the pin records) the word a live launch
// WOULD refuse with and still launches exactly as a no-kit spawn: shadow never refuses.
describe('_kit_spawn_compose: a shadow first launch journals the word the live arm would refuse with, and still launches as PR A', () => {
  const wouldRefuse = (word: string, setup: (r: Rig) => void, pre = ''): void => {
    const a = rig(); const b = rig();
    try {
      for (const r of [a, b]) { stage(r, { wrapper: 'claude-a' }); setup(r); }
      a.set('kit', ONE);
      const aLines = a.spawn(pre), bLines = b.spawn(pre);
      expect(bLines.length).toBeGreaterThan(0);
      expect(aLines, a.swapLog()).toStrictEqual(bLines);
      const refusedLines = a.swapLog().split('\n').filter((l) => l.includes(`kit-shadow-refused ${ID}:`));
      expect(refusedLines, a.swapLog()).toHaveLength(1);
      expect(refusedLines[0]!.replace(/^\S+ \S+ /, '')).toBe(`kit-shadow-refused ${ID}: ${word}`);
      expect(a.swapLog()).not.toMatch(new RegExp(`kit-shadow ${ID}:`));
      expect(a.swapLog()).not.toContain('kit-live-refused');
      expect(a.pin()!.trim()).toMatch(new RegExp(`^v=1 mode=shadow .* record=${word}$`));
      expect(fs.existsSync(path.join(a.h.home, '.cc-sessions', 'kit', 'run')), 'shadow writes no settings file').toBe(false);
    } finally { a.h.cleanup(); b.h.cleanup(); }
  };

  it('12. an env whose value is not a string: lane-env-unreadable', () => {
    wouldRefuse('lane-env-unreadable', (r) => {
      fs.writeFileSync(path.join(r.h.home, '.claude-a', 'settings.json'), JSON.stringify({ env: { N: 1, OTHER: 'x' } }));
    });
  });

  // Kit W3 (the coordinator's ruling on M8): a lane's own CLAUDE.md is carried by value now, so only one that cannot be read is
  // a would-be refusal (a readable one is the next case's own composing launch, in ccd-kit-roles.test.ts section E).
  it('13. a lane config directory whose own CLAUDE.md cannot be read: home-instructions-unreadable', () => {
    wouldRefuse('home-instructions-unreadable', (r) => {
      fs.mkdirSync(path.join(r.h.home, '.claude-a', 'CLAUDE.md'), { recursive: true });
    });
  });

  it('14. a workdir outside $HOME while $HOME/.claude/CLAUDE.md exists: home-instructions-dropped:workdir-outside-home', () => {
    const outside = mkTmp('ccrc-kit-pin-outside-');
    wouldRefuse('home-instructions-dropped:workdir-outside-home', (r) => {
      fs.mkdirSync(path.join(r.h.home, '.claude'), { recursive: true });
      fs.writeFileSync(path.join(r.h.home, '.claude', 'CLAUDE.md'), 'my instructions\n');
      r.set('workdir', outside);
    });
  });

  it('15. a profile whose flags already choose the settings sources or plugin directories: kit-flags-conflict', () => {
    wouldRefuse('kit-flags-conflict', () => { /* the flags come from the profile stub below */ },
      '_profile_spawn_compose() { PROFILE_SPAWN_FLAGS="$2 --setting-sources user"; PROFILE_SPAWN_ENV=; };');
  });

  it('16. a lane that passes every rule journals kit-shadow as before (no word)', () => {
    stage(k, { wrapper: 'claude-a' });
    k.set('kit', ONE);
    k.spawn();
    expect(k.swapLog()).toMatch(new RegExp(`kit-shadow ${ID}: would carry 1 packages`));
    expect(k.swapLog()).not.toContain('kit-shadow-refused');
  });
});

describe('_kit_spawn_compose: a pin is read, never re-derived', () => {
  it('7. a hand-edited pin: the next spawn journals kit-pin-mismatch, argv stays a no-kit spawn\'s, the pin is not rewritten', () => {
    stage(k); stage(c);
    fs.mkdirSync(path.join(k.h.home, '.ccrc', 'kit', 'plugin-a@market-a', '5.0.1'), { recursive: true });
    k.set('kit', TWO);
    k.spawn();
    const pin = k.pin()!;
    expect(pin).toContain('plugin-a@market-a=5.0.1');
    const edited = pin.replace('plugin-a@market-a=5.0.1', 'plugin-a@market-a=5.0.2');
    expect(edited).not.toBe(pin);
    fs.writeFileSync(k.reg('kitpin'), edited);
    const logBefore = k.swapLog();
    k.planted('started'); c.planted('started');
    const kLines = k.spawn(), cLines = c.spawn();
    expect(kLines).toStrictEqual(cLines);
    expect(k.pin()).toBe(edited);
    const added = k.swapLog().slice(logBefore.length);
    expect(added).toMatch(new RegExp(`kit-pin-mismatch ${ID}: `));
    expect(added).not.toMatch(/kit-shadow/);
  });

  it('10. a malformed .kit (the digest does not match its entries): no pin and kit-shadow-refused route-kit-malformed', () => {
    stage(k);
    k.set('kit', routeOf([CCRC], '0'.repeat(64)));
    k.spawn();
    expect(k.pin()).toBeNull();
    expect(k.swapLog()).toMatch(new RegExp(`kit-shadow-refused ${ID}: route-kit-malformed`));
  });

  it('11. a started session with no pin and a .kit is never pinned mid-life (K8)', () => {
    stage(k);
    k.set('kit', ONE);
    k.planted('started');
    k.spawn();
    expect(k.pin()).toBeNull();
    expect(k.swapLog()).not.toMatch(/kit-/);
  });
});

describe('_kit_spawn_compose: what it never touches or says', () => {
  it('8. neither the pin, swap.log nor a launch line ever holds the lane env\'s value', () => {
    stage(k);
    k.set('kit', ONE);
    const first = k.spawn();
    k.planted('started');
    const second = k.spawn();
    for (const text of [k.pin()!, k.swapLog(), ...first, ...second]) expect(text).not.toContain(CANARY);
    const k2 = rig();
    try {
      stage(k2, { ccrc: false });
      k2.set('kit', TWO);
      const lines = k2.spawn();
      for (const text of [k2.pin()!, k2.swapLog(), ...lines]) expect(text).not.toContain(CANARY);
    } finally { k2.h.cleanup(); }
  });

  it('9. every file under each lane\'s config directory is byte-identical before and after the spawns', () => {
    stage(k);
    fs.mkdirSync(path.join(k.h.home, '.claude-a'), { recursive: true });
    fs.writeFileSync(path.join(k.h.home, '.claude-a', 'settings.json'), JSON.stringify({ env: { A: '1' } }));
    k.set('kit', ONE);
    const before = k.lanes();
    expect(Object.keys(before).length).toBeGreaterThanOrEqual(2);
    k.spawn();
    k.planted('started');
    k.set('wrapper', 'claude-a');
    k.spawn();
    expect(k.lanes()).toStrictEqual(before);
  });
});
