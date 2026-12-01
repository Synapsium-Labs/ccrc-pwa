// Kit W3 PR B, Task 3 (plan docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md): `ccrc run`, the person's hand session with
// the plain role's kit. It asks the server for the kit through `ccrc-api kit route` and execs `ccd kit-run` in this directory.
// Here both are stubs in a fixture HOME that record what they were asked: nothing reaches a server, and nothing launches. The
// verb is the operator's, so a run that should get past the guards runs on a pty (node-pty), as `ccrc auth`'s suite does.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as pty from 'node-pty';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { ccrcContainedEnv } from './ccrcContainment.js';

const CCRC = resolve(__dirname, '../../ccd/ccrc');
const BASH = '/bin/bash';
const ROUTE = `v1:live:plain:${'a'.repeat(64)}:ccrc=builtin`;

/** A fixture HOME with a stub `ccrc-api` (answers `answer`, records its argv) and a stub `ccd` (records its argv and cwd),
 *  a roster projection naming `lane-a` upstream, and a git repository `project-a` with a linked worktree. */
function box(prefix: string, answer = JSON.stringify({ ok: true, route: ROUTE })): string {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  writeFileSync(join(home, '.ccrc', 'accounts.sh'), 'CCRC_UPSTREAM=lane-a\n');
  writeFileSync(join(home, 'answer.json'), `${answer}\n`);
  writeFileSync(join(bin, 'ccrc-api'), '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$HOME/api-argv"\ncat "$HOME/answer.json"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'ccd'), '#!/bin/sh\npwd > "$HOME/ccd-cwd"\nprintf \'%s\\n\' "$@" > "$HOME/ccd-argv"\n', { mode: 0o755 });
  const repo = join(home, 'projects', 'project-a');
  mkdirSync(repo, { recursive: true });
  const git = (cwd: string, ...a: string[]): void => { execFileSync('git', a, { cwd, stdio: 'ignore', env: { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' } }); };
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, '-c', 'user.email=t@example.test', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  git(repo, 'worktree', 'add', '-q', join(home, 'worktrees', 'calm-mesa'), '-b', 'ws/calm-mesa');
  return home;
}
function envOf(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const e = ccrcContainedEnv(home, process.env, { managers: false, curl: 'poison' });
  for (const k of ['CLAUDECODE', 'TMUX', 'TMUX_PANE']) delete e[k];
  return { ...(e as Record<string, string>), ...extra };
}
/** `ccrc run …` on a real terminal in `cwd`; a pty merges the two streams. */
function runTty(home: string, cwd: string, args: string[]): Promise<{ code: number; out: string }> {
  const p = pty.spawn(BASH, [CCRC, 'run', ...args], { name: 'xterm-color', cols: 300, rows: 40, cwd, env: envOf(home) });
  return new Promise((done) => {
    let out = '';
    const t = setTimeout(() => { p.kill(); done({ code: -1, out }); }, 60_000);
    p.onData((d) => { out += d; });
    p.onExit(({ exitCode }) => { clearTimeout(t); done({ code: exitCode, out }); });
  });
}
const lines = (f: string): string[] => (existsSync(f) ? readFileSync(f, 'utf8').trimEnd().split('\n') : []);

describe('ccrc run', () => {
  it('asks for the plain kit of the project this directory is in and execs ccd kit-run here with it', async () => {
    const home = box('ccrc-run-ok-');
    const wt = join(home, 'worktrees', 'calm-mesa');
    const r = await runTty(home, wt, []);
    expect(r.code, r.out).toBe(0);
    // A worktree names its parent project (the directory that holds the common git directory), and the lane is the upstream.
    expect(lines(join(home, 'api-argv'))).toEqual(['kit', 'route', '--role', 'plain', '--project', 'project-a']);
    expect(lines(join(home, 'ccd-argv'))).toEqual(['kit-run', '--kit', ROUTE, '--wrapper', 'lane-a', '--workdir', wt]);
    expect(lines(join(home, 'ccd-cwd'))).toEqual([wt]);
  });

  it('--project and --wrapper name them', async () => {
    const home = box('ccrc-run-named-');
    const r = await runTty(home, join(home, 'projects', 'project-a'), ['--project', 'project-b', '--wrapper', 'lane-b']);
    expect(r.code, r.out).toBe(0);
    expect(lines(join(home, 'api-argv'))).toContain('project-b');
    expect(lines(join(home, 'ccd-argv'))).toEqual(expect.arrayContaining(['--wrapper', 'lane-b']));
  });

  it('a refused kit says why and launches nothing', async () => {
    const home = box('ccrc-run-refused-', JSON.stringify({ ok: false, error: 'kit-refused', refusal: 'untrusted-source' }));
    const r = await runTty(home, join(home, 'projects', 'project-a'), []);
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('kit-refused: untrusted-source');
    expect(existsSync(join(home, 'ccd-argv'))).toBe(false);
  });

  it('outside a repository it asks for --project; a bad project name is refused; neither asks the server', async () => {
    const home = box('ccrc-run-norepo-');
    mkdirSync(join(home, 'plain-dir'));
    expect((await runTty(home, join(home, 'plain-dir'), [])).out).toContain('--project');
    expect((await runTty(home, join(home, 'plain-dir'), ['--project', '../x'])).out).toContain("is not a project name");
    expect(existsSync(join(home, 'api-argv'))).toBe(false);
  });

  it('refuses inside a Claude Code session (CLAUDECODE set) and without a terminal, before asking anything', () => {
    const home = box('ccrc-run-guard-');
    const cwd = join(home, 'projects', 'project-a');
    const inSession = spawnSyncGroup(BASH, [CCRC, 'run'], { cwd, env: envOf(home, { CLAUDECODE: '1' }), encoding: 'utf8', timeout: 30_000 });
    expect(inSession.status).not.toBe(0);
    expect(inSession.stderr).toContain('refuses inside a Claude Code session');
    const noTty = spawnSyncGroup(BASH, [CCRC, 'run'], { cwd, env: envOf(home), encoding: 'utf8', timeout: 30_000, input: '' });
    expect(noTty.status).not.toBe(0);
    expect(noTty.stderr).toContain('stdin here is not a terminal');
    expect(existsSync(join(home, 'api-argv'))).toBe(false);
  });
});
