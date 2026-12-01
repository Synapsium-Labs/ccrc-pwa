// Kit W2, Task 4 (plan 2026-11-30-kit-w2-one-lane.md; D-9193): the mint-only route field `kit` in ccd. `ws-add --route kit=…`
// writes `$REG/<id>.kit` once, a malformed value dies before any side effect, `ccd route` refuses the field in every form, and
// `ccd caps` advertises `kit-route-v1`. Fixture HOMEs only; the substrate is `ccd-route-argv.test.ts`'s.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, ghContainedEnv, makeCcdHarness, WS_ADD_REAL_SPAWN, type CcdHarness } from './ccdWsHelpers.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-kit-route-'); h.makeRepo('demo'); });
afterEach(() => { h.cleanup(); });

const shStatus = (snippet: string): { status: number; out: string } => {
  try {
    const out = execFileSync('bash', ['-c', `source "${CCD}"; exec 2>&1; ${snippet}`],
      { encoding: 'utf8', cwd: h.home, env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return { status: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG: KitEntry = { name: 'pkg-a@market-a', version: '1.2.0', builtin: false };
const VALID = encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: kitDigestOf([CCRC]), entries: [CCRC] })!;
const VALID2 = encodeKitRoute({ mode: 'live', role: 'reviewer', digest: kitDigestOf([CCRC, PKG]), entries: [CCRC, PKG] })!;
const D = kitDigestOf([CCRC]);
// VALID padded with n more entries, each of the grammar and in order: only its length can be wrong (review 4421 F2).
const PAD = (n: number): string => [VALID, ...Array.from({ length: n }, (_, k) => `pkg-${String(k).padStart(2, '0')}@market-a=1.0.0`)].join(',');
const PAD_N = ((): number => { let n = 1; while (PAD(n).length <= 1024) n += 1; return n; })();

const wsAdd = (kit: string): { status: number; out: string } =>
  shStatus(`${WS_ADD_REAL_SPAWN} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --route 'kit=${kit}' demo`);
const ID = 'demo-quiet-mesa';
const untouched = (): void => {
  const wt = h.sh('echo "$WORKTREES_ROOT"');
  expect(fs.existsSync(path.join(wt, 'demo', 'quiet-mesa'))).toBe(false);
  expect(fs.existsSync(path.join(h.home, '.cc-sessions', `${ID}.uuid`))).toBe(false);
  expect(h.reg(ID, 'kit')).toBeNull();
  expect(h.calls().filter((c) => c.startsWith('tmux new-session'))).toHaveLength(0);
};

describe('ws-add --route kit=<value> (the mint)', () => {
  it.each([['one entry', VALID], ['two entries, live', VALID2]])('%s: $REG/<id>.kit holds exactly the value', (_l, v) => {
    // ws-add's spawn launches a live kit: the ccrc package and the store package it names must stand (`ccd-kit-live.test.ts`'s fixture).
    const ccrcDir = path.join(h.home, '.cc-sessions', 'kit', 'ccrc');
    fs.mkdirSync(path.join(ccrcDir, 'abcdef012345'), { recursive: true });
    fs.writeFileSync(path.join(ccrcDir, 'current'), 'abcdef012345\n');
    fs.writeFileSync(path.join(ccrcDir, 'abcdef012345', 'ccrc-launch-settings.json'), JSON.stringify({ hooks: { Stop: [] } }));
    fs.mkdirSync(path.join(h.home, '.ccrc', 'kit', 'pkg-a@market-a', '1.2.0'), { recursive: true });
    const r = wsAdd(v);
    expect(r.status, r.out).toBe(0);
    expect(h.reg(ID, 'kit')).toBe(v);
    expect(fs.readFileSync(path.join(h.home, '.cc-sessions', `${ID}.kit`), 'utf8').replace(/\n$/, '')).toBe(v);
  });

  it.each([
    ['a wrong tag', VALID.replace(/^v1:/, 'v2:')],
    ['a wrong mode', VALID.replace(':shadow:', ':dark:')],
    ['no ccrc=builtin entry', `v1:shadow:reviewer:${D}:pkg-a@market-a=1.2.0`],
    ['a role not in launch-profiles.json', VALID.replace(':reviewer:', ':janitor:')],
    ['a short digest', VALID.replace(D, D.slice(0, 63))],
    ['past 1024 bytes, every entry of the grammar', PAD(PAD_N)],
  ])('%s: dies before any side effect', (_l, v) => {
    expect(_l !== 'past 1024 bytes, every entry of the grammar' || v.length > 1024).toBe(true);
    const r = wsAdd(v);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/bad value for kit \(\d+ bytes\)/);
    untouched();
  });

  it('the byte bound is what refuses: the same entries one short of 1024 bytes pass the value check, one more do not', () => {
    expect(PAD(PAD_N - 1).length).toBeLessThanOrEqual(1024);
    expect(h.sh(`_route_valid kit '${PAD(PAD_N - 1)}'; echo "rc=$?"`)).toBe('rc=0');
    expect(h.sh(`_route_valid kit '${PAD(PAD_N)}'; echo "rc=$?"`)).toBe('rc=1');
  });
});

describe('_route_valid kit has three answers (review 4464 A5)', () => {
  it('rc 0 in the vocabulary, rc 1 not in it, rc 2 when the launch profiles cannot be read (absent, not JSON, not an object): never folded into rc 1', () => {
    expect(h.sh(`_route_valid kit '${VALID}'; echo "rc=$?"`)).toBe('rc=0');
    expect(h.sh(`_route_valid kit '${VALID.replace(':reviewer:', ':janitor:')}'; echo "rc=$?"`)).toBe('rc=1');
    expect(h.sh(`_route_valid kit 'garbage'; echo "rc=$?"`)).toBe('rc=1');
    fs.writeFileSync(path.join(h.home, 'not-json.json'), 'not json {');
    fs.writeFileSync(path.join(h.home, 'an-array.json'), '[1,2]');
    for (const f of ['$HOME/no-such.json', '$HOME/not-json.json', '$HOME/an-array.json']) {
      expect(h.sh(`LAUNCH_PROFILES_JSON="${f}"; _route_valid kit '${VALID}'; echo "rc=$?"`), f).toBe('rc=2');
      // a value that fails the shape never reaches the file: rc 1 whatever the file holds
      expect(h.sh(`LAUNCH_PROFILES_JSON="${f}"; _route_valid kit 'garbage'; echo "rc=$?"`), f).toBe('rc=1');
    }
  });

  it('ws-add --route kit= with the launch profiles unreadable dies naming them, not "bad value", and touches nothing', () => {
    const r = shStatus(`LAUNCH_PROFILES_JSON="$HOME/no-such.json"; ${WS_ADD_REAL_SPAWN} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --route 'kit=${VALID}' demo`);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/launch profiles .*cannot be read/);
    expect(r.out).not.toMatch(/bad value for kit/);
    expect(r.out).not.toMatch(/subagent class list/);
    untouched();
  });
});

describe('ccd route refuses kit in every form', () => {
  const seedRow = (): void => {
    h.sh(`_reg_set ${ID} wrapper claude; _reg_set ${ID} uuid deadbeef-0000-4000-8000-000000000000; _reg_set ${ID} kit '${VALID}'`);
  };
  it.each([['a valid value', VALID2], ['an empty clear', '']])('--set kit= with %s: kit-mint-only, .kit unchanged', (_l, v) => {
    seedRow();
    const r = shStatus(`cmd_route --session ${ID} --set 'kit=${v}'`);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/kit-mint-only/);
    expect(h.reg(ID, 'kit')).toBe(VALID);
  });

  it('with the launch profiles unreadable it still dies kit-mint-only: `kit` never reaches `_route_valid`, so cmd_route\'s rc-2 arm names no kit (review 4491 F9)', () => {
    seedRow();
    const r = shStatus(`LAUNCH_PROFILES_JSON="$HOME/no-such.json"; cmd_route --session ${ID} --set 'kit=${VALID2}'`);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/kit-mint-only/);
    expect(r.out).not.toMatch(/launch profiles/);
    expect(h.reg(ID, 'kit')).toBe(VALID);
    // The live twin is `_route_argv_check`'s (the ws-add path, which mints a kit); cmd_route's own arm holds `profile` alone.
    const arm = (fn: string): string[] => h.sh(`declare -f ${fn}`).split('\n').filter((l) => /^\s+\[\[ "\$f" == profile.*launch profiles/.test(l));
    expect(arm('cmd_route')).toHaveLength(1);
    expect(arm('cmd_route')[0]).not.toContain('kit');
    expect(arm('_route_argv_check')).toHaveLength(1);
    expect(arm('_route_argv_check')[0]).toContain('"$f" == kit');
  });
});

describe('kit is mint-only: start and enable never write it, and a session never mints one (security review of the build)', () => {
  it.each([['start <id>', `cmd_start --route 'kit=${VALID2}' ${ID}`], ['start <wrapper> <project>', `cmd_start --route 'kit=${VALID2}' claude demo`]])(
    '%s --route kit=: kit-mint-only before any side effect, .kit unchanged', (_l, cmd) => {
      // Kit W3 (open choice 3): `start <wrapper> <project>` takes `kit` when it CREATES the row, so this one names a row that stands
      // (`claude-demo`, beside the `ID` row the one-positional form names); `ccd-kit-roles.test.ts` holds the creating form.
      h.sh(`_reg_set ${ID} wrapper claude; _reg_set ${ID} uuid deadbeef-0000-4000-8000-000000000000; _reg_set ${ID} kit '${VALID}'
            _reg_set claude-demo wrapper claude; _reg_set claude-demo uuid deadbeef-0000-4000-8000-000000000001`);
      const r = shStatus(cmd);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/kit-mint-only/);
      expect(h.reg(ID, 'kit')).toBe(VALID);
      expect(h.calls().filter((c) => c.startsWith('tmux new-session'))).toHaveLength(0);
    });

  it('ws-add --route kit= from a Claude Code session\'s shell (CLAUDECODE set) dies kit-mint-only, nothing made', () => {
    const r = shStatus(`CLAUDECODE=1 ${WS_ADD_REAL_SPAWN} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --route 'kit=${VALID}' demo`);
    expect(r.status).toBe(1);
    expect(r.out).toMatch(/kit-mint-only/);
    untouched();
  });
});

describe('ccd caps', () => {
  it('advertises kit-route-v1', () => {
    expect(h.sh('cmd_caps').split('\n')).toContain('kit-route-v1');
  });
  it('advertises kit-roles-v1 (Kit W3)', () => {
    expect(h.sh('cmd_caps').split('\n')).toContain('kit-roles-v1');
  });
});
