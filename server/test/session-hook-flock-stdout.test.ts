// The session hook's two flock calls with a closed stdout (macOS legs H, wave 342).
//
// Homebrew's flock (macOS) exits 1 at exit when its stdout is closed, after it took the lock, so a hook whose stdout is
// closed read the row's free lock as contended: `_hook_lock_acquire` refused, and the PreCompact refusal's "a print that
// fails" path recorded nothing (Mac run 47510370319: `expected [] to deeply equal [ 'refused', 'pre' ]`). Both flock calls
// in the hook send flock's own stdout to /dev/null. This runs ccd/session-hook.sh for real inside a fixture HOME (the
// harness of session-hook-precompact-refuse.test.ts, copied: a test file cannot import another) with `flockShim.ts`'s
// Homebrew-shaped flock first on PATH, so a Linux run shows the Mac's answer. Mutation rows: dropping `>/dev/null` from
// `_hook_lock_acquire`'s flock reds the first case; dropping it from the join file's rotation reds the scan.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { plantHomebrewFlock } from './flockShim.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';

let home: string;
beforeEach(() => {
  home = mkTmp('ccrc-hook-flock-stdout-');
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.generation`), GENERATION);
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  plantHomebrewFlock(path.join(home, 'brewflock'));
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const reg = (f: string): string => path.join(home, '.cc-sessions', f);
const phases = (): unknown[] => {
  const p = reg(`${ID}.compactevents`);
  return fs.existsSync(p)
    ? fs.readFileSync(p, 'utf8').split('\n').filter((l) => l !== '').map((l) => (JSON.parse(l) as Record<string, unknown>)['phase'])
    : [];
};
const env = (): NodeJS.ProcessEnv => ({
  ...process.env, HOME: home,
  PATH: `${path.join(home, 'brewflock')}:${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
  TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242',
  CCRC_SESSION_GENERATION: GENERATION, CS_REFUSED: '', CLAUDECODE: '',
});
/** The armed refusal: the route says refuse, this turn began a minute ago, and a main transcript stands. */
const armed = (): string => {
  fs.writeFileSync(reg(`${ID}.precompact`), 'refuse\n');
  const turnAt = Date.now() - 60_000;
  fs.writeFileSync(reg(`${ID}.turn.json`), `${JSON.stringify({ v: 1, sessionId: UUID, state: 'working', event: 'UserPromptSubmit', at: turnAt, turnAt, stopAt: null, bg: -1, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: -1 })}\n`);
  const proj = path.join(home, '.claude', 'projects', '-rig-repo');
  fs.mkdirSync(proj, { recursive: true });
  const t = path.join(proj, `${UUID}.jsonl`);
  fs.writeFileSync(t, '{"type":"user"}\n');
  const old = Math.floor(Date.now() / 1000) - 600;
  fs.utimesSync(t, old, old);
  return t;
};

describe('the hook\'s flock under Homebrew\'s, with the hook\'s stdout closed', () => {
  it('the row lock is taken with stdout closed: the refused line is recorded and the compaction\'s pre line follows', () => {
    const t = armed();
    const payload = { session_id: UUID, transcript_path: t, cwd: path.join(home, 'repo'), hook_event_name: 'PreCompact', trigger: 'auto', custom_instructions: null };
    const r = spawnSyncGroup('bash', ['-c', 'bash "$0" >&-; echo "rc=$?"', HOOK], { input: JSON.stringify(payload), encoding: 'utf8', env: env(), timeout: 30_000 });
    expect(r.error).toBeUndefined();
    expect([r.stdout, r.stderr]).toEqual(['rc=0\n', '']);
    expect(phases(), 'the lock was not read as contended').toEqual(['refused', 'pre']);
  });
  it('every flock call in the hook sends flock\'s stdout to /dev/null', () => {
    const code = fs.readFileSync(HOOK, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l));
    const calls = code.filter((l) => /\bflock -[nw]\b/.test(l));
    expect(calls.length, 'the hook\'s two flock calls').toBe(2);
    for (const l of calls) expect(l, l.trim()).toMatch(/\bflock -(?:n|w "\$1") "\$fd" >\/dev\/null 2>\/dev\/null/);
  });
});
