/**
 * Two findings an automated scan raised against the session hook as #3913 landed it (Kit W3 PR B's hook round), each
 * measured here in a fixture HOME and fixed where it was real:
 *
 * 1. THE TEMP-ROOT CONTAINMENT. `KTMP` (ccd/session-hook.sh) exempts a path under a temp root from the kit rows (a fixture home
 *    lives there). `$TMPDIR` joined it unless it EQUALLED `$HOME`: a string compare where containment was meant, so a TMPDIR
 *    that is an ancestor of HOME exempted every path of the home. Now HOME inside TMPDIR (or equal to it) keeps TMPDIR out.
 *    The other shapes the finding names do not arise: every root is matched with a `/` after it (`/tmp/x` never matches
 *    `/tmp/xy`), `kitexempt` normalises `..` before it tests (`pnorm`), and `kstrip` keeps a word holding `..` as written
 *    (`KNL`); a symbolic link into the registry stays the known residual of wave 5's note.
 * 2. THE PREFILTER AND THE PROGRAM. The account arm's prefilter reads the payload with quotes and backslashes removed, as the
 *    program's `norm` does, but on a session that is not a child it skipped that strip over `APF_ACCT_STRIP_MAX` bytes, so a
 *    long payload whose kit path is split by quotes read as harmless and never reached the program. Now the same strip runs
 *    in one linear `sed` over the cap. What proves it is a top-level session's and a subagent's long rows; a child always ran
 *    the bash strip at any size, and a payload naming `.ccrc` wakes the prefilter by itself, so those rows pin the refusal
 *    and stay green with the fix reverted.
 *
 * Runs `ccd/session-hook.sh` for real, as `session-hook-ws-add-deny.test.ts` does.
 */
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const ID = 'project-a-calm-mesa';

let home: string;
beforeEach(() => {
  home = mkTmp('ccrc-scanner-rows-');
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.generation`), GENERATION);
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

type Caller = 'top-level' | 'child' | 'subagent';
const CALLERS: readonly Caller[] = ['top-level', 'child', 'subagent'];
/** The hook's PreToolUse answer: the deny reason, or null. `env` overrides the hook's environment (HOME, TMPDIR). */
function ask(caller: Caller, tool: string, input: Record<string, unknown>, env: Record<string, string> = {}): string | null {
  if (caller === 'child') fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.child`), '17');
  const r = spawnSync('bash', [HOOK], {
    // `cwd` is `/`: the fixture HOME's random name can hold a word the prefilter wakes on, which would hide finding 2.
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, cwd: '/',
      ...(caller === 'subagent' ? { agent_id: 'agent-1', agent_type: 'general-purpose' } : {}) }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`, TMPDIR: path.join(home, 'tmp'),
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION, ...env },
  });
  fs.rmSync(path.join(home, '.cc-sessions', `${ID}.child`), { force: true });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  const line = r.stdout.trim();
  if (line === '') return null;
  const j = JSON.parse(line) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
  return j.hookSpecificOutput.permissionDecision === 'deny' ? String(j.hookSpecificOutput.permissionDecisionReason) : null;
}

// The fixture HOME of the rows above lies under the per-run temp parent, which on a Linux runner is under /tmp, a temp root by
// itself, so finding 1 needs a HOME outside every temp root: a fixture under /dev/shm (absent on a Mac, where these rows skip),
// under a prefix only this file uses. Each directory is recorded as made and removed after its case, and again after the file
// (the coordinator's ruling on review 4587 A9). A run killed with SIGKILL runs neither, so it can leave one behind: the per-run
// parent's teardown does not reach /dev/shm, and a test file cannot register a removal there.
const SHM = fs.existsSync('/dev/shm') && fs.statSync('/dev/shm').isDirectory();
const shmMade: string[] = [];
afterAll(() => { for (const d of shmMade.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
describe.skipIf(!SHM)('scanner finding 1: a TMPDIR that holds HOME is no temp root', () => {
  let out = '';
  let shmHome = '';
  beforeEach(() => {
    out = fs.mkdtempSync('/dev/shm/ccrc-scanner-findings-');
    shmMade.push(out);
    shmHome = path.join(out, 'home-a');
    fs.mkdirSync(path.join(shmHome, '.cc-sessions'), { recursive: true });
    fs.writeFileSync(path.join(shmHome, '.cc-sessions', `${ID}.generation`), GENERATION);
  });
  afterEach(() => { fs.rmSync(out, { recursive: true, force: true }); });
  /** `ask` with HOME under /dev/shm; the registry is that home's, so the child marker goes there too. */
  const askShm = (caller: Caller, tool: string, input: Record<string, unknown>, tmpdir: string): string | null => {
    if (caller === 'child') fs.writeFileSync(path.join(shmHome, '.cc-sessions', `${ID}.child`), '17');
    try { return ask(caller === 'child' ? 'top-level' : caller, tool, input, { HOME: shmHome, TMPDIR: tmpdir }); } finally {
      fs.rmSync(path.join(shmHome, '.cc-sessions', `${ID}.child`), { force: true });
    }
  };

  it.each(CALLERS)('%s: a write of the home\'s pin is refused when TMPDIR is an ancestor of HOME, or HOME itself (red with the containment fix reverted)', (caller) => {
    for (const tmpdir of [() => out, () => shmHome, () => `${shmHome}/`]) {
      expect(askShm(caller, 'Write', { file_path: `${shmHome}/.cc-sessions/project-a-x.kitpin`, content: 'x' }, tmpdir())).not.toBeNull();
      expect(askShm(caller, 'Bash', { command: `cp /etc/hostname ${shmHome}/.cc-sessions/project-a-x.kitpin` }, tmpdir())).not.toBeNull();
    }
  });

  it.each(CALLERS)('%s: a TMPDIR beside HOME stays a temp root, and a name that only shares its prefix is not under it (pins the containment, with or without the fix)', (caller) => {
    const tmpdir = path.join(out, 'tmp-a');
    expect(askShm(caller, 'Write', { file_path: `${tmpdir}/fixture/.cc-sessions/x.kitpin`, content: 'x' }, tmpdir)).toBeNull();
    expect(askShm(caller, 'Write', { file_path: `${out}/tmp-ab/.cc-sessions/x.kitpin`, content: 'x' }, tmpdir)).not.toBeNull();
  });

  it.each(CALLERS)('%s: a `..` out of a temp root is no temp-root path (pins `pnorm` and `KNL`, with or without the fix)', (caller) => {
    const tmpdir = path.join(out, 'tmp-a');
    expect(askShm(caller, 'Write', { file_path: `${tmpdir}/../home-a/.cc-sessions/x.kitpin`, content: 'x' }, tmpdir)).not.toBeNull();
    expect(askShm(caller, 'Bash', { command: `cp /etc/hostname /tmp/../${shmHome.slice(1)}/.cc-sessions/x.kitpin` }, tmpdir)).not.toBeNull();
  });
});

describe('scanner finding 2: the prefilter reads what the program reads, at any size', () => {
  const PAD = `true ${'a'.repeat(9000)}`;
  /** The kit row's own words: the account arm, not another arm that happens to read the same text. */
  const KIT_WORDS = 'a write under the ccrc package or of a kit route file or pin';
  /** Quote-split pin names under `.cc-sessions`: no trigger word survives without the strip. */
  const SPLIT = [`echo x > ~/.cc-sessions/x.k''itpin`, `echo x > ~/.cc-sessions/x.k\\itpin`];
  it.each(['top-level', 'subagent'] as const)('%s: a quote-split pin name in a payload over the cap is refused by the kit row, as under it (red with the sed strip reverted)', (caller) => {
    for (const cmd of SPLIT) {
      expect(ask(caller, 'Bash', { command: cmd }), `short: ${cmd}`).toContain(KIT_WORDS);
      expect(ask(caller, 'Bash', { command: `${cmd}; ${PAD}` }), `long: ${cmd}`).toContain(KIT_WORDS);
    }
  });

  it('child: the same quote-split pin names are refused at any size (pins the refusal: a child always ran the bash strip, so it stays green with the fix reverted)', () => {
    for (const cmd of SPLIT) {
      expect(ask('child', 'Bash', { command: cmd }), `short: ${cmd}`).toContain(KIT_WORDS);
      expect(ask('child', 'Bash', { command: `${cmd}; ${PAD}` }), `long: ${cmd}`).toContain(KIT_WORDS);
    }
  });

  it.each(CALLERS)('%s: a quote-split store path that names `.ccrc` is refused at any size (pins the refusal: `.ccrc` wakes the prefilter by itself, so it stays green with the fix reverted)', (caller) => {
    const cmd = `echo x > ~/.ccrc/k''it/x`;
    expect(ask(caller, 'Bash', { command: cmd }), `short: ${cmd}`).toContain(KIT_WORDS);
    expect(ask(caller, 'Bash', { command: `${cmd}; ${PAD}` }), `long: ${cmd}`).toContain(KIT_WORDS);
  });

  it.each(CALLERS)('%s: a long payload that names nothing guarded stays open', (caller) => {
    expect(ask(caller, 'Bash', { command: `echo 'it''s fine' > /tmp/out; ${PAD}` })).toBeNull();
  });
});
