// Kit W3 PR B, Task 3 (plan docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md; the coordinator's ruling on Kit W3's open
// choice 9): `ccd kit-run --kit <v1:live:plain:…> --wrapper <lane> --workdir <dir>`, the person's hand run with the plain role's
// kit. It composes with the live arm's own composer, writes ONLY its settings file under `$REG/kit/run/` (0600) and the launch
// credential (Kit W4: `ccd-launch-credential.test.ts` measures it, and that the launcher now runs as a child whose status is
// kit-run's), and runs the lane's launcher, which here is a stub in the fixture HOME that records its argv and its directory: nothing launches a real
// Claude Code, and no home is written (R7, the hash below). It refuses inside a Claude Code session (`CLAUDECODE` set).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, ghContainedEnv, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import type { KitEntry } from '../../shared/kit.js';

const CANARY = 'sk-canary-handrun-0000';
const CCRC_V = 'abcdef012345';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const LAUNCH_SETTINGS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../ccd/lib/kit-ccrc.json'), 'utf8')) as { settings: object }).settings;
const kitOf = (mode: 'live' | 'shadow', role: 'plain' | 'reviewer', entries: KitEntry[] = [CCRC, PKG_A], digest?: string): string =>
  encodeKitRoute({ mode, role, digest: digest ?? kitDigestOf(entries), entries })!;
const PLAIN = kitOf('live', 'plain');

let h: CcdHarness;
let work: string;
beforeEach(() => {
  h = makeCcdHarness('ccd-kit-run-');
  work = path.join(h.home, 'projects', 'project-a');
  fs.mkdirSync(work, { recursive: true });
  // The lane's config directory and its env, the staged ccrc package, the store package, and a launcher stub that records.
  fs.mkdirSync(path.join(h.home, '.claude-a'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.claude-a', 'settings.json'), JSON.stringify({ env: { ANTHROPIC_API_KEY: CANARY, LANE: 'lane-a' } }));
  const pkg = path.join(h.home, '.cc-sessions', 'kit', 'ccrc');
  fs.mkdirSync(path.join(pkg, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(pkg, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify(LAUNCH_SETTINGS));
  fs.mkdirSync(path.join(h.home, '.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.local', 'bin', 'claude-a'),
    '#!/bin/sh\npwd > "$HOME/launched-cwd"\nfor a in "$@"; do printf \'%s\\n\' "$a"; done > "$HOME/launched-argv"\n', { mode: 0o755 });
});
afterEach(() => { h.cleanup(); });

const runDir = (): string => path.join(h.home, '.cc-sessions', 'kit', 'run');
const handFiles = (): string[] => (fs.existsSync(runDir()) ? fs.readdirSync(runDir()).filter((f) => f.startsWith('hand-')).sort() : []);
/** `env.CCRC_TEST_CLAUDECODE` is the one way a case sets CLAUDECODE: the harness answers it empty otherwise (D-6791). */
function kitRun(args: string[], env: NodeJS.ProcessEnv = {}, cwd = h.home): { code: number; stderr: string } {
  const base = { ...h.env(), ...env };
  const r = spawnSyncGroup('bash', [CCD, 'kit-run', ...args], {
    env: ghContainedEnv(h.home, base, { systemd: true, tmux: true, net: true }), cwd, encoding: 'utf8', timeout: 60_000,
  });
  return { code: r.status ?? -1, stderr: r.stderr ?? '' };
}
const ARGS = (kit = PLAIN, wrapper = 'claude-a', dir?: string): string[] => ['--kit', kit, '--wrapper', wrapper, '--workdir', dir ?? work];
const hashTree = (roots: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else out[p] = createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  roots.forEach(walk);
  return out;
};

describe('ccd kit-run', () => {
  it('composes the plain kit: one settings file at 0600 holding the lane env, and the launcher run in the workdir with it', () => {
    const homes = hashTree([path.join(h.home, '.claude'), path.join(h.home, '.claude-a')]);
    const r = kitRun(ARGS());
    expect(r.code, r.stderr).toBe(0);
    const files = handFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^hand-[0-9a-f]{12}\.settings\.json$/);
    const f = path.join(runDir(), files[0]!);
    expect(fs.statSync(f).mode & 0o777).toBe(0o600);
    const s = JSON.parse(fs.readFileSync(f, 'utf8')) as { env: Record<string, string>; hooks: object };
    expect(s.env).toEqual({ ANTHROPIC_API_KEY: CANARY, LANE: 'lane-a' });
    expect(Object.keys(s.hooks).length).toBeGreaterThan(0);
    const argv = fs.readFileSync(path.join(h.home, 'launched-argv'), 'utf8').trimEnd().split('\n');
    expect(argv).toEqual(['--settings', f, '--setting-sources', 'project,local',
      '--plugin-dir', path.join(h.home, '.cc-sessions', 'kit', 'ccrc', CCRC_V), '--plugin-dir', path.join(h.home, '.ccrc', 'kit', 'pkg-a', '1.0.0')]);
    expect(argv.join(' ')).not.toContain(CANARY);
    expect(argv).not.toContain('--dangerously-skip-permissions');
    expect(fs.readFileSync(path.join(h.home, 'launched-cwd'), 'utf8').trim()).toBe(work);
    expect(hashTree([path.join(h.home, '.claude'), path.join(h.home, '.claude-a')]), 'no home is written (R7)').toEqual(homes);
  });

  it('refuses inside a Claude Code session (CLAUDECODE set), writing and launching nothing', () => {
    const r = kitRun(ARGS(), { CCRC_TEST_CLAUDECODE: '1' });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('kit-run-operator-only');
    expect(handFiles()).toEqual([]);
    expect(fs.existsSync(path.join(h.home, 'launched-argv'))).toBe(false);
  });

  it.each([
    ['a shadow value', ['--kit', kitOf('shadow', 'plain')]],
    ['another role\'s kit', ['--kit', kitOf('live', 'reviewer')]],
    ['entries off their digest', ['--kit', kitOf('live', 'plain', [CCRC, PKG_A], 'f'.repeat(64))]],
    ['an unknown lane', ['--wrapper', 'lane-z']],
    ['a relative workdir', ['--workdir', 'projects/project-a']],
    ['a missing workdir', ['--workdir', '/nonexistent-kit-run-dir']],
    ['a missing flag', ['--kit']],
  ] as const)('refuses %s before anything is written or launched', (_w, over) => {
    const args = [...ARGS()];
    for (let i = 0; i < over.length; i += 2) {
      const at = args.indexOf(over[i]!);
      if (over[i + 1] === undefined) args.splice(at, 2, over[i]!); else args[at + 1] = over[i + 1]!;
    }
    const r = kitRun(args);
    expect(r.code).not.toBe(0);
    expect(handFiles()).toEqual([]);
    expect(fs.existsSync(path.join(h.home, 'launched-argv'))).toBe(false);
  });

  // Review 4587 F6: `--setting-sources project,local` drops the home's own CLAUDE.md, and it reaches the launch only as an ancestor
  // of the workdir. So with `$HOME/.claude/CLAUDE.md` present the composer (`_kit_live_compose`, its 7th argument, the hand run's
  // workdir: a hand id has no registry row to read one from) refuses a workdir outside the home, `home-instructions-dropped`.
  // `kitRun` runs ccd with `cwd: h.home`, so the outside case takes a directory of its own beside the fixture HOME, never under it.
  // What each row proves (review 4619 F9): the under-HOME row is the one that reads the 7th argument: with the composer's `$7` read
  // reverted to the registry fallback, a hand id has no row and the workdir is empty. That row runs ccd from a directory OUTSIDE
  // the fixture HOME (review 4641 F9), so the revert refuses on any bash: where an empty `cd -P -- ""` fails (bash 5.3.9, measured)
  // the check cannot resolve the workdir, and where it is a no-op the directory it resolves is ccd's own, outside the home. Run from
  // the HOME, the second kind of bash would have turned that row green. The outside row proves the refusal and its word, and stays
  // green under that revert (an empty workdir refuses too).
  describe('the home instructions file and the workdir (review 4587 F6)', () => {
    const homeMd = (): string => path.join(h.home, '.claude', 'CLAUDE.md');
    beforeEach(() => {
      fs.mkdirSync(path.dirname(homeMd()), { recursive: true });
      fs.writeFileSync(homeMd(), '# home instructions\n');
    });

    it('a workdir outside the home refuses home-instructions-dropped:workdir-outside-home, writing and launching nothing', () => {
      const outside = mkTmp('ccd-kit-run-outside-');
      try {
        expect(outside === h.home || outside.startsWith(`${h.home}${path.sep}`), 'the fixture is not under the fixture HOME').toBe(false);
        const r = kitRun(ARGS(PLAIN, 'claude-a', outside));
        expect(r.code).not.toBe(0);
        expect(r.stderr).toContain('home-instructions-dropped:workdir-outside-home');
        expect(r.stderr).toContain('nothing was launched');
        expect(handFiles()).toEqual([]);
        expect(fs.existsSync(path.join(h.home, 'launched-argv'))).toBe(false);
      } finally { fs.rmSync(outside, { recursive: true, force: true }); }
    });

    it('a workdir under the home launches, with the same instructions file present (ccd run from outside the home)', () => {
      const outside = mkTmp('ccd-kit-run-cwd-');
      try {
        expect(outside === h.home || outside.startsWith(`${h.home}${path.sep}`), 'ccd\'s own directory is not under the fixture HOME').toBe(false);
        const r = kitRun(ARGS(), {}, outside);
        expect(r.code, r.stderr).toBe(0);
        expect(r.stderr).not.toContain('home-instructions-dropped');
        expect(handFiles()).toHaveLength(1);
        expect(fs.readFileSync(path.join(h.home, 'launched-cwd'), 'utf8').trim()).toBe(work);
      } finally { fs.rmSync(outside, { recursive: true, force: true }); }
    });
  });

  it('a kit the live arm refuses (a package not in the store) launches nothing', () => {
    fs.rmSync(path.join(h.home, '.ccrc', 'kit', 'pkg-a'), { recursive: true });
    const r = kitRun(ARGS());
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('package-absent:pkg-a');
    expect(fs.existsSync(path.join(h.home, 'launched-argv'))).toBe(false);
  });

  it('removes its own hand files (settings and instructions copy) older than 7 days, and keeps a younger one, a link, another name and a row\'s file', () => {
    fs.mkdirSync(runDir(), { recursive: true });
    const at = (name: string, days: number, body = '{}'): string => {
      const f = path.join(runDir(), name);
      fs.writeFileSync(f, body);
      const t = new Date(Date.now() - days * 86_400_000);
      fs.utimesSync(f, t, t);
      return f;
    };
    const old = at('hand-000000000001.settings.json', 8);
    // The composer's copy of a lane's own CLAUDE.md (Kit W3 PR A) is the hand run's too, and goes the same way.
    const oldCopy = at('hand-000000000001.instructions.md', 8, '# lane instructions');
    const youngCopy = at('hand-000000000002.instructions.md', 3, '# lane instructions');
    const young = at('hand-000000000002.settings.json', 3);
    const other = at('hand-x.settings.json', 30);
    const row = at('lane-a-project-a.settings.json', 30);
    const target = at('target.json', 30);
    const link = path.join(runDir(), 'hand-000000000003.settings.json');
    fs.symlinkSync(target, link);
    const t = new Date(Date.now() - 30 * 86_400_000);
    fs.lutimesSync(link, t, t);
    const r = kitRun(ARGS());
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(old)).toBe(false);
    expect(fs.existsSync(oldCopy)).toBe(false);
    for (const kept of [young, youngCopy, other, row, target]) expect(fs.existsSync(kept), kept).toBe(true);
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
  });
});
