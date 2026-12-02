// Kit W3 PR B, Task 1 (plan docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md): `ccd kit-launches --all`, the read-only
// census of what each LIVE kit launch loads. Every case runs the shipped dispatcher in a fixture HOME (`runCcdDocs` contains it),
// never the live HOME. The verb prints ONE JSON line, the `LaunchCensusLine` of `shared/kit.ts`: ids, package names and
// versions, the launch's refusal word, and its settings file's state, hook events and fingerprints, status line presence and env
// key count. Never a command, an env key or value, or a status line's text.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { parseOneLine, runCcdDocs } from './ccdDocsHelpers.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute } from '../src/kit/kitRoute.js';
import { LAUNCH_HOOK_COMMAND, launchRowOf } from '../src/continuity/launchProfile.js';
import type { KitEntry } from '../../shared/kit.js';
import type { FleetRole } from '../../shared/fleetRoles.js';

const CANARY = 'sk-canary-launches-0000';
const HOOK_CMD = 'bash "$HOME/hook-canary.sh"';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const ENTRIES = [CCRC, PKG_A];
const DIGEST = kitDigestOf(ENTRIES);
const LIST = 'ccrc=builtin,pkg-a=1.0.0';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-kit-launches-'); });
afterEach(() => { h.cleanup(); });

const reg = (...p: string[]): string => path.join(h.home, '.cc-sessions', ...p);
/** A pin line in the server's grammar (`parseKitPinLine`), and the route field beside it, as a first launch leaves them. */
function pin(id: string, mode: 'live' | 'shadow', record = 'ok', role: FleetRole = 'reviewer'): void {
  fs.writeFileSync(reg(`${id}.kitpin`), `v=1 mode=${mode} role=${role} digest=${DIGEST} entries=${LIST} ccrc=abcdef012345 at=1 record=${record}\n`);
  fs.writeFileSync(reg(`${id}.kit`), `${encodeKitRoute({ mode, role, digest: DIGEST, entries: ENTRIES })}\n`);
}
/** The launch's own settings file, as the live arm writes it. */
function settings(id: string, body: unknown): string {
  fs.mkdirSync(reg('kit', 'run'), { recursive: true });
  const f = reg('kit', 'run', `${id}.settings.json`);
  fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
  return f;
}
const LAUNCH = {
  hooks: { Stop: [{ hooks: [{ type: 'command', command: HOOK_CMD }] }], PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: HOOK_CMD }] }] },
  statusLine: { type: 'command', command: 'status-canary' },
  env: { ANTHROPIC_API_KEY: CANARY, LANE: 'lane-a' },
};
const fp = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);
type Line = { v: number; verb: string; ok: boolean; launches: { id: string; entries: { name: string; version: string }[]; record: string | null;
  settings: { state: string; hooks: { event: string; fingerprint: string }[]; statusLine: boolean; envKeys: number } }[] };
function census(): { line: Line; stdout: string } {
  const run = runCcdDocs(h, ['kit-launches', '--all']);
  expect(run.code, run.stderr).toBe(0);
  return { line: parseOneLine(run) as unknown as Line, stdout: run.stdout };
}

describe('ccd kit-launches --all', () => {
  it('a live pin\'s line: its entries, no record, and its settings file\'s events, fingerprints, status line and env key count', () => {
    pin('lane-a-project-a', 'live');
    settings('lane-a-project-a', LAUNCH);
    const { line, stdout } = census();
    expect(line).toEqual({ v: 1, verb: 'kit-launches', ok: true, launches: [{
      id: 'lane-a-project-a', entries: [{ name: 'ccrc', version: 'builtin' }, { name: 'pkg-a', version: '1.0.0' }], record: null,
      // In the file's own order, as `kit-homes` prints a home's (`_kit_settings`).
      settings: { state: 'read', hooks: [{ event: 'Stop', fingerprint: fp(HOOK_CMD) }, { event: 'PreToolUse', fingerprint: fp(HOOK_CMD) }], statusLine: true, envKeys: 2 },
    }] });
    for (const leak of [CANARY, 'ANTHROPIC_API_KEY', 'hook-canary', 'status-canary', h.home]) expect(stdout, leak).not.toContain(leak);
  });

  it('a shadow pin and a hand run\'s settings file are not listed; an empty registry is an empty list', () => {
    expect(census().line.launches).toEqual([]);
    pin('lane-a-project-a', 'shadow');
    settings('lane-a-project-a', LAUNCH);
    settings('hand-0123456789ab', LAUNCH);
    expect(census().line.launches).toEqual([]);
  });

  it('several live pins are listed in id order', () => {
    for (const id of ['lane-b-project-a', 'lane-a-project-a']) { pin(id, 'live'); settings(id, LAUNCH); }
    expect(census().line.launches.map((l) => l.id)).toEqual(['lane-a-project-a', 'lane-b-project-a']);
  });

  it.each([
    ['absent', (): undefined => undefined, 'absent'],
    ['not one JSON object', () => settings('lane-a-project-a', '[1]'), 'malformed'],
    ['two documents', () => settings('lane-a-project-a', '{} {}'), 'malformed'],
    ['an env that is not an object', () => settings('lane-a-project-a', { env: ['x'] }), 'malformed'],
  ] as const)('a settings file that is %s reads %s, with no hooks and no counts: never an empty read', (_w, plant, state) => {
    pin('lane-a-project-a', 'live');
    plant();
    expect(census().line.launches[0]!.settings).toEqual({ state, hooks: [], statusLine: false, envKeys: 0 });
  });

  it.skipIf(process.getuid?.() === 0)('a settings file that cannot be read reads unreadable', () => {
    pin('lane-a-project-a', 'live');
    const f = settings('lane-a-project-a', LAUNCH);
    fs.chmodSync(f, 0o000);
    try { expect(census().line.launches[0]!.settings.state).toBe('unreadable'); } finally { fs.chmodSync(f, 0o600); }
  });

  // PR A (#3975) composes a live launch for every role. A worker's and a plain session's file carry the package's hooks and an
  // instructions copy beside it (`<id>.instructions.md`, not a launch); the Overlord's own profile keeps its own hooks and status
  // line, so its file holds the profile's surface settings, which the census reads like any other.
  it.each([
    ['worker', LAUNCH, [{ event: 'Stop', fingerprint: fp(HOOK_CMD) }, { event: 'PreToolUse', fingerprint: fp(HOOK_CMD) }], 2],
    ['plain', LAUNCH, [{ event: 'Stop', fingerprint: fp(HOOK_CMD) }, { event: 'PreToolUse', fingerprint: fp(HOOK_CMD) }], 2],
    ['overlord', { ...(launchRowOf('overlord').surfaceSettings as Record<string, unknown>), env: { LANE: 'lane-a' }, skipDangerousModePermissionPrompt: true },
      Object.keys((launchRowOf('overlord').surfaceSettings as { hooks: Record<string, unknown> }).hooks).map((event) => ({ event, fingerprint: fp(LAUNCH_HOOK_COMMAND) })), 1],
  ] as const)('a live %s pin reads its own launch file', (role, body, hooks, envKeys) => {
    const id = `lane-a-${role}`;
    pin(id, 'live', 'ok', role);
    settings(id, body);
    if (role !== 'overlord') fs.writeFileSync(reg('kit', 'run', `${id}.instructions.md`), '# lane instructions\n');
    expect(hooks.length).toBeGreaterThan(0);
    expect(census().line.launches).toEqual([{ id, entries: [{ name: 'ccrc', version: 'builtin' }, { name: 'pkg-a', version: '1.0.0' }], record: null,
      settings: { state: 'read', hooks, statusLine: true, envKeys } }]);
  });

  it('a live pin whose first launch refused carries its record word', () => {
    pin('lane-a-project-a', 'live', 'kit-flags-conflict');
    expect(census().line.launches[0]).toMatchObject({ id: 'lane-a-project-a', record: 'kit-flags-conflict', settings: { state: 'absent' } });
  });

  // PR A (#3975): a lane word (`KIT_LANE_WORDS`) is a fact of the lane the first launch sat on, not of the pin; the pin reader sets
  // no refusal from it and the next spawn re-checks the CURRENT lane, so the census lists no record for it. The WHOLE record: a
  // `:detail` form is no lane word, and keeps refusing.
  it.each(['lane-env-unreadable', 'home-instructions-dropped', 'home-instructions-unreadable', 'kit-settings-unmergeable'])(
    'a live pin that recorded the lane word %s carries no record', (word) => {
      pin('lane-a-project-a', 'live', word);
      expect(census().line.launches[0]).toMatchObject({ id: 'lane-a-project-a', record: null });
    });
  it('a live pin that recorded home-instructions-dropped:workdir-outside-home still carries it', () => {
    pin('lane-a-project-a', 'live', 'home-instructions-dropped:workdir-outside-home');
    expect(census().line.launches[0]).toMatchObject({ id: 'lane-a-project-a', record: 'home-instructions-dropped:workdir-outside-home' });
  });

  it('writes nothing: the registry hashes the same before and after', () => {
    pin('lane-a-project-a', 'live');
    settings('lane-a-project-a', LAUNCH);
    const tree = (): string[] => fs.readdirSync(reg(), { recursive: true }).map(String).sort()
      .map((p) => { const f = reg(p); return fs.statSync(f).isFile() ? `${p}:${createHash('sha256').update(fs.readFileSync(f)).digest('hex')}` : p; });
    const before = tree();
    census();
    expect(tree()).toEqual(before);
  });

  it('refuses any other argv, and ccd caps lists the verb and its token', () => {
    for (const args of [['kit-launches'], ['kit-launches', '--all', 'x'], ['kit-launches', '--some']]) expect(runCcdDocs(h, args).code, args.join(' ')).not.toBe(0);
    const caps = runCcdDocs(h, ['caps']).stdout.split('\n');
    expect(caps).toEqual(expect.arrayContaining(['kit-launches', 'kit-launches-v1']));
  });
});
