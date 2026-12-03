/**
 * The rebrand to Overlord, phase 3, C1.1 (spec `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md` §5): the
 * AGENT text a box renders names `ovd`, `overlord` and `overlord-api` only where the box's one decider proves the second
 * name ours (`ccd/ccrc-second-names name <old> <bin>`, verdict `ours`), and the old name on every other verdict and when
 * the decider is missing, unreadable, fails, hangs or answers anything but one plain name. No renderer judges a name
 * itself. One describe per renderer:
 *   1. the session hook (bash): a child's deny reason, through the tree's decider and through the box tree's;
 *   2. the mail hold's texts (`ccd/lib/mail-hold.jq`), which take the names from the hook as arguments;
 *   3. the roster card (`ccd/lib/roster-card.jq`), which takes the client's name the same way;
 *   4. the client's hints (`ccd/ccrc-api`), through its usage text;
 *   5. the direct entry's two remedies (`ccd/ccd-entry.py`), rendered into a fixture install;
 *   6. ccd's remedies (`ccd/ccd`), from the tree and from a body outside it, which asks only a decider beside it.
 * Each describe holds the five verdicts (ours, foreign, absent, stale, unmeasured) or the decider's failures, so deleting a
 * renderer's fallback is red here (the mutation rows are in `docs/superpowers/programs/overlord/rebrand-phase-3-agent.md`).
 *
 * FIXTURE HOMEs ONLY: every hook, client, launcher and ccd runs with `HOME` set to a temp directory (ccd with systemd and
 * tmux poisoned, through `ghContainedEnv`); nothing runs against the live `HOME`.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { CCD, ghContainedEnv, installDirectEntry, seedAccountsSh } from './ccdWsHelpers.js';

const CCD_DIR = path.resolve(__dirname, '../../ccd');
const HOOK = path.join(CCD_DIR, 'session-hook.sh');
const LIB = path.join(CCD_DIR, 'lib');
const CLIENT = path.join(CCD_DIR, 'ccrc-api');
const DECIDER = path.join(CCD_DIR, 'ccrc-second-names');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const CHILD = 'project-b-quiet-basin';

let home: string;
beforeEach(() => {
  home = mkTmp('ccrc-agent-names-');
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, 'stub'), { recursive: true });
  fs.writeFileSync(path.join(home, 'stub', 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const bin = (): string => path.join(home, '.local', 'bin');
const PATH = (): string => `${path.join(home, 'stub')}:${process.env['PATH'] ?? ''}`;
type Verdict = 'ours' | 'foreign' | 'absent' | 'stale' | 'unmeasured';
const VERDICTS: readonly Verdict[] = ['ours', 'foreign', 'absent', 'stale', 'unmeasured'];

/** Stand `<old>` and `<neu>` in the fixture bin directory so the decider reads `v` for that pair. `unmeasured` needs a
 *  `readlink` that fails, which goes first on PATH (the decider reads a dangling link's text with it). `old` may already
 *  stand as a real file (the client copied in as its installed self); it is left as it is. */
function stand(old: string, neu: string, v: Verdict): void {
  const o = path.join(bin(), old);
  const n = path.join(bin(), neu);
  if (v !== 'stale' && !fs.existsSync(o)) fs.writeFileSync(o, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  if (v === 'ours' || v === 'stale') fs.symlinkSync(old, n);
  if (v === 'foreign') fs.writeFileSync(n, '#!/bin/sh\necho someone else\n', { mode: 0o755 });
  if (v === 'unmeasured') {
    fs.symlinkSync('gone', n);
    fs.writeFileSync(path.join(home, 'stub', 'readlink'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  }
}
/** The decider's own verdict for the pair, on the PATH the renderer runs with: each row first proves it built its verdict. */
function verdict(neu: string): string {
  const r = spawnSync('bash', [DECIDER, 'check', bin()], { encoding: 'utf8', env: { ...process.env, HOME: home, PATH: PATH() } });
  const line = r.stdout.split('\n').find((l) => l.startsWith(`${neu} `));
  return (line ?? '').split(' ')[1] ?? '';
}

/** The decider's failures, planted at the box tree's path (`~/ccrc/ccd/ccrc-second-names`), for a renderer that runs from
 *  outside a tree and so has none beside it. Each must leave the old name although the second name stands ours. */
const BROKEN: ReadonlyArray<[string, ((f: string) => void) | null]> = [
  ['no decider at all', null],
  ['an unreadable decider', (f) => { fs.copyFileSync(DECIDER, f); fs.chmodSync(f, 0o000); }],
  ['a decider that prints the second name and then fails', (f) => fs.writeFileSync(f, 'printf "%s\\n" "$(case $2 in ccd) echo ovd;; ccrc) echo overlord;; *) echo overlord-api;; esac)"\nexit 1\n')],
  ['a decider that answers something other than one plain name', (f) => fs.writeFileSync(f, 'printf "ovd overlord\\n"\n')],
  ['a decider that answers a path', (f) => fs.writeFileSync(f, 'printf "../ovd\\n"\n')],
];
const boxTreeDecider = (): string => {
  const d = path.join(home, 'ccrc', 'ccd');
  fs.mkdirSync(d, { recursive: true });
  return path.join(d, 'ccrc-second-names');
};

// ── 1. the session hook ────────────────────────────────────────────────────────────────────────────────────────────────
/** One Bash PreToolUse event from a dispatched child, through `hook`: the deny reason, or '' when nothing was denied. */
function childDeny(hook: string, command: string): string {
  const reg = path.join(home, '.cc-sessions');
  fs.writeFileSync(path.join(reg, `${CHILD}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const payload = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: '/srv/work/project-a' });
  const r = spawnSyncGroup('bash', [hook], {
    input: payload, encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, HOME: home, PATH: PATH(), TMUX_PANE: `%${CHILD}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242',
      CCRC_SESSION_GENERATION: GENERATION },
  });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  const line = r.stdout.trim();
  if (line === '') return '';
  return String((JSON.parse(line) as { hookSpecificOutput: { permissionDecisionReason?: string } }).hookSpecificOutput.permissionDecisionReason ?? '');
}
/** The hook as the installers place it, outside any tree: `~/.cc-sessions/session-hook.sh` with its jq beside it. */
function installedHook(): string {
  const dir = path.join(home, '.cc-sessions');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  for (const f of fs.readdirSync(LIB)) fs.copyFileSync(path.join(LIB, f), path.join(dir, 'lib', f));
  const h = path.join(dir, 'session-hook.sh');
  fs.copyFileSync(HOOK, h);
  return h;
}

describe('1. the session hook names ccd by the proved name', () => {
  it.each(VERDICTS)('%s', (v) => {
    stand('ccd', 'ovd', v);
    expect(verdict('ovd')).toBe(v);
    const reason = childDeny(HOOK, 'ccd ws-rm x');
    expect(reason).toContain(v === 'ours' ? 'this call runs `ovd ws-rm`' : 'this call runs `ccd ws-rm`');
  });

  it('every name in one reason comes from one ask: the account deny keeps its swap verbs on the same name', () => {
    stand('ccd', 'ovd', 'ours');
    const reason = childDeny(HOOK, 'ccd account-pane --id lane-x');
    expect(reason).toContain('this call is ovd account-pane');
    expect(reason).toContain('`ovd swap-self <lane>`, `ovd prefer` and `ovd swap` stay open');
    expect(reason).not.toMatch(/`ccd /);
  });

  it('a hook outside a tree asks the box tree\'s decider, and names the second name where it is ours', () => {
    stand('ccd', 'ovd', 'ours');
    const hook = installedHook();
    fs.copyFileSync(DECIDER, boxTreeDecider());
    expect(childDeny(hook, 'ccd ws-rm x')).toContain('this call runs `ovd ws-rm`');
  });

  it.each(BROKEN)('%s leaves the old name though ovd is ours', (_name, plant) => {
    stand('ccd', 'ovd', 'ours');
    const hook = installedHook();
    if (plant) plant(boxTreeDecider());
    expect(childDeny(hook, 'ccd ws-rm x')).toContain('this call runs `ccd ws-rm`');
  });

  it('a decider that hangs is cut off at its bound, and the old name stands', () => {
    stand('ccd', 'ovd', 'ours');
    const hook = installedHook();
    fs.writeFileSync(boxTreeDecider(), 'sleep 30\necho ovd\n');
    const t0 = Date.now();
    expect(childDeny(hook, 'ccd ws-rm x')).toContain('this call runs `ccd ws-rm`');
    expect(Date.now() - t0, 'three asks at a 2 s bound each, well under the decider\'s sleep').toBeLessThan(20_000);
  }, 60_000);
});

// ── 2. the mail hold's texts ───────────────────────────────────────────────────────────────────────────────────────────
const NOTICE_HEAD = 'ccrc: urgent mail is waiting for this session: delivery 42 from its coordinator. Read it with ~/.local/bin/';
/** The module as the hook calls it, over a plain Bash call with a live marker and the notice armed. */
function hold(extra: Record<string, string>, command = 'ls'): { o: string; t: string } {
  const now = Math.floor(Date.now() / 1000);
  const args = { strip: '', ran: '', cap: '4096', thread: '', pairs: 'coordinator.42', state: 'live', armed: 'notice,refuse',
    sid: 'lane-a-project-a', now: String(now), seen: '', ack: '', ...extra };
  const argv = ['-L', LIB, '-j', ...Object.entries(args).flatMap(([k, val]) => ['--arg', k, val]), 'include "mail-hold"; mail_hold($ARGS.named)'];
  const r = spawnSync('jq', argv, { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  const [o, t] = r.stdout.split('\u001f');
  return { o: o ?? '', t: t ?? '' };
}

describe('2. the mail hold prints the names the hook passes, and the old names for anything else', () => {
  it('the notice and the over-cap remedy name the client the hook proved', () => {
    expect(hold({ api: 'overlord-api', ccd: 'ovd' }).t).toContain(`${NOTICE_HEAD}overlord-api mail inbox, run bare`);
  });

  it('the admin-merge door\'s refusal names ccd the hook proved, and its log word keeps the old name', () => {
    const argv = ['-L', LIB, '-j', ...Object.entries({ strip: '=x\u001fccd pr-admin-merge --pr 1', ran: '1', cap: '4096', thread: '',
      pairs: 'coordinator.42', state: 'live', armed: 'notice,refuse', sid: 'lane-a-project-a', now: String(Math.floor(Date.now() / 1000)),
      seen: '', ack: '', api: 'overlord-api', ccd: 'ovd' }).flatMap(([k, val]) => ['--arg', k, val]), 'include "mail-hold"; mail_hold($ARGS.named)'];
    const r = spawnSync('jq', argv, { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ccd pr-admin-merge --pr 1' } }), encoding: 'utf8' });
    const [o, t, log] = r.stdout.split('\u001f');
    expect(o).toBe('deny');
    expect(t).toContain('ccrc: this ovd pr-admin-merge is held because urgent mail is waiting');
    expect(t).toContain('~/.local/bin/overlord-api mail inbox');
    expect(log, 'the shadow log keeps the act\'s one word').toMatch(/\tccd-pr-admin-merge\n/);
  });

  it.each([
    ['no argument (an older hook)', {}],
    ['an empty one', { api: '', ccd: '' }],
    ['two words', { api: 'overlord-api x', ccd: 'ovd x' }],
    ['a path', { api: '../overlord-api', ccd: '/tmp/ovd' }],
  ])('%s reads as the old names', (_name, extra) => {
    expect(hold(extra).t).toContain(`${NOTICE_HEAD}ccrc-api mail inbox, run bare`);
  });

  it('through the hook: a live notice names overlord-api where it is ours, and ccrc-api where it is absent', () => {
    const reg = path.join(home, '.cc-sessions');
    const id = 'lane-a-project-a';
    fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
    fs.writeFileSync(path.join(reg, 'mailhold-notice-live'), '');
    fs.writeFileSync(path.join(reg, `${id}.mailhold`), `${Math.floor(Date.now() / 1000) + 300}:coordinator.42`);
    const fire = (): string => {
      const payload = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' }, cwd: home, session_id: 'uuid-1' });
      const r = spawnSyncGroup('bash', [HOOK], { input: payload, encoding: 'utf8', timeout: 60_000,
        env: { ...process.env, HOME: home, PATH: PATH(), TMUX_PANE: `%${id}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION } });
      expect(r.status).toBe(0);
      return String((JSON.parse(r.stdout.trim()) as { hookSpecificOutput: { additionalContext?: string } }).hookSpecificOutput.additionalContext ?? '');
    };
    stand('ccrc-api', 'overlord-api', 'absent');
    expect(fire()).toContain(`${NOTICE_HEAD}ccrc-api mail inbox`);
    fs.symlinkSync('ccrc-api', path.join(bin(), 'overlord-api'));
    expect(fire()).toContain(`${NOTICE_HEAD}overlord-api mail inbox`);
  });
});

// ── 3. the roster card ─────────────────────────────────────────────────────────────────────────────────────────────────
const ME = 'project-a-calm-mesa';
const RUNS = JSON.stringify({ rosterCard: 'live', runs: [{ id: 11, program: 'prog-a', wave: 1, waveOf: 3, state: 'awaiting-review',
  claimedBy: ME, sessionId: 'worker-a', openedAt: 0, dispatchedAt: 0, unreadMail: 0, health: { mailParked: 0 } }] });
function card(api: unknown, max = 2000): string {
  const args = ['-L', LIB, '-r', '--arg', 'me', ME, '--argjson', 'now', '3600000', '--argjson', 'max', String(max),
    '--argjson', 'api', JSON.stringify(api), 'include "roster-card"; roster_card($me; $now; $max; $api)'];
  const r = spawnSync('jq', args, { input: RUNS, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

describe('3. the roster card names the client its caller proved', () => {
  it('overlord-api in the header, the autonomy line and the collapse line', () => {
    const c = card('overlord-api');
    expect(c).toContain('re-read with `~/.local/bin/overlord-api runs list`.');
    expect(c).toContain('read your goals (`overlord-api goals show <slug>`), decide, record (`overlord-api calls record`)');
    expect(c).not.toContain('ccrc-api');
    const many = JSON.stringify({ runs: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, program: 'prog-a', wave: 1, state: 'working',
      claimedBy: ME, sessionId: 'worker-a', openedAt: 0, dispatchedAt: 0, unreadMail: 0 })) });
    const r = spawnSync('jq', ['-L', LIB, '-r', '--arg', 'me', ME, '--argjson', 'now', '0', '--argjson', 'max', '700', '--arg', 'api', 'overlord-api',
      'include "roster-card"; roster_card($me; $now; $max; $api)'], { input: many, encoding: 'utf8' });
    expect(r.stdout).toMatch(/\+\d+ more open runs: overlord-api runs list/);
  });

  it.each([['null', null], ['a number', 7], ['two words', 'overlord-api x'], ['a path', '/x/overlord-api']])('%s reads as ccrc-api', (_n, api) => {
    const c = card(api);
    expect(c).toContain('re-read with `~/.local/bin/ccrc-api runs list`.');
    expect(c).toContain('(`ccrc-api goals show <slug>`)');
  });

  it('through the hook: a compaction\'s card names overlord-api where it is ours', () => {
    const reg = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(reg, `${ME}.generation`), GENERATION);
    fs.writeFileSync(path.join(home, 'runs.json'), RUNS);
    fs.writeFileSync(path.join(bin(), 'ccrc-api'), `#!/bin/sh\n[ "$1 $2" = "runs list" ] || exit 9\ncat "${path.join(home, 'runs.json')}"\n`, { mode: 0o755 });
    const fire = (): string => {
      const sid = '00000000-0000-4000-8000-000000000001';
      const payload = JSON.stringify({ session_id: sid, transcript_path: path.join(home, 'cfg', `${sid}.jsonl`), cwd: home,
        hook_event_name: 'SessionStart', source: 'compact', prompt_id: 'p1' });
      const r = spawnSyncGroup('bash', [HOOK], { input: payload, encoding: 'utf8', timeout: 60_000,
        env: { ...process.env, HOME: home, PATH: PATH(), TMUX_PANE: `%${ME}`, CLAUDE_CODE_SESSION_ID: sid, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION } });
      expect(r.status).toBe(0);
      const line = r.stdout.split('\n').find((l) => l.length > 0) ?? '{}';
      return String((JSON.parse(line) as { hookSpecificOutput?: { additionalContext?: string } }).hookSpecificOutput?.additionalContext ?? '');
    };
    expect(fire()).toContain('`~/.local/bin/ccrc-api runs list`');
    fs.symlinkSync('ccrc-api', path.join(bin(), 'overlord-api'));
    const c = fire();
    expect(c).toContain('`~/.local/bin/overlord-api runs list`');
    expect(c).toContain('(`overlord-api goals show <slug>`)');
  });
});

// ── 4. the client's hints ──────────────────────────────────────────────────────────────────────────────────────────────
/** The client's usage text, its first line: `<name> <group> <verb> …`. */
function usageHead(client: string): string {
  const r = spawnSyncGroup('bash', [client, '--help'], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, HOME: home, PATH: PATH() } });
  expect(r.status).toBe(0);
  return r.stderr.split('\n')[0] ?? '';
}
/** The client as the install spine places it, `~/.local/bin/ccrc-api`, outside any tree. */
function installedClient(): string {
  const c = path.join(bin(), 'ccrc-api');
  fs.copyFileSync(CLIENT, c);
  fs.chmodSync(c, 0o755);
  return c;
}

describe('4. the client names itself by the proved name in its hints', () => {
  it.each(VERDICTS)('%s', (v) => {
    stand('ccrc-api', 'overlord-api', v);
    expect(verdict('overlord-api')).toBe(v);
    expect(usageHead(CLIENT)).toBe(`${v === 'ours' ? 'overlord-api' : 'ccrc-api'} <group> <verb> [<id>] [--json <file|->] [--<key> <value>]`);
  });

  it('a client outside a tree asks the box tree\'s decider', () => {
    const c = installedClient();
    stand('ccrc-api', 'overlord-api', 'ours');
    fs.copyFileSync(DECIDER, boxTreeDecider());
    expect(usageHead(c)).toMatch(/^overlord-api <group>/);
  });

  it.each(BROKEN)('%s leaves ccrc-api though overlord-api is ours', (_name, plant) => {
    const c = installedClient();
    stand('ccrc-api', 'overlord-api', 'ours');
    if (plant) plant(boxTreeDecider());
    expect(usageHead(c)).toMatch(/^ccrc-api <group>/);
  });

  it('a decider that hangs is cut off at its bound, and ccrc-api stands', () => {
    const c = installedClient();
    stand('ccrc-api', 'overlord-api', 'ours');
    fs.writeFileSync(boxTreeDecider(), 'sleep 30\necho overlord-api\n');
    const t0 = Date.now();
    expect(usageHead(c)).toMatch(/^ccrc-api <group>/);
    expect(Date.now() - t0, 'one ask at a 2 s bound, well under the decider\'s sleep').toBeLessThan(20_000);
  }, 60_000);
});

// ── 5. the direct entry's remedies ─────────────────────────────────────────────────────────────────────────────────────
/** The launcher's env: the fixture HOME, with systemd and tmux poisoned like ccd's own (its body is ccd's script). */
const entryEnv = (): NodeJS.ProcessEnv => ghContainedEnv(home, { ...process.env, HOME: home, PATH: PATH() }, { systemd: true, tmux: true });
/** A fixture install of the launcher pair whose body is then removed: the launcher's `body-absent` refusal. */
function bodyAbsent(): string {
  const de = installDirectEntry(home, { body: '#!/usr/bin/env bash\nexit 0\n' });
  fs.rmSync(de.body);
  const r = spawnSyncGroup(de.entry, ['version'], { encoding: 'utf8', timeout: 60_000, env: entryEnv() });
  expect(r.status, 'the launcher refuses with its own status').toBe(125);
  return r.stderr;
}
/** The same, with the body edited after the launcher was rendered: `body-digest`. */
function bodyChanged(): string {
  const de = installDirectEntry(home, { body: '#!/usr/bin/env bash\nexit 0\n' });
  fs.writeFileSync(de.body, '#!/usr/bin/env bash\nexit 1\n');
  const r = spawnSyncGroup(de.entry, ['version'], { encoding: 'utf8', timeout: 60_000, env: entryEnv() });
  expect(r.status).toBe(125);
  return r.stderr;
}

describe('5. the direct entry names ccrc by the proved name in its two remedies', () => {
  it.each(VERDICTS)('%s', (v) => {
    stand('ccrc', 'overlord', v);
    fs.copyFileSync(DECIDER, boxTreeDecider());
    expect(verdict('overlord')).toBe(v);
    const n = v === 'ours' ? 'overlord' : 'ccrc';
    expect(bodyAbsent()).toMatch(new RegExp(`^ccd: refused \\(entry-body-absent\\): .* — re-run ${n} update \\(or ${n} install\\)\\n$`));
  });

  it('the digest refusal names it too', () => {
    stand('ccrc', 'overlord', 'ours');
    fs.copyFileSync(DECIDER, boxTreeDecider());
    expect(bodyChanged()).toContain('re-run overlord update (or overlord install)');
  });

  it.each(BROKEN)('%s leaves ccrc though overlord is ours', (_name, plant) => {
    stand('ccrc', 'overlord', 'ours');
    if (plant) plant(boxTreeDecider());
    expect(bodyAbsent()).toContain('re-run ccrc update (or ccrc install)');
  });

  it('a decider that hangs is cut off at its bound, and ccrc stands', async () => {
    stand('ccrc', 'overlord', 'ours');
    // The decider starts a child and records its pid: the entry runs the decider in a session of its own, so a kill of
    // its bash alone would leave that child running outside the test's process group, where no group check sees it.
    const pidFile = path.join(home, 'hang.pid');
    fs.writeFileSync(boxTreeDecider(), `sleep 30 &\necho $! > '${pidFile}'\nwait\necho overlord\n`);
    const t0 = Date.now();
    expect(bodyAbsent()).toContain('re-run ccrc update (or ccrc install)');
    expect(Date.now() - t0, 'one ask at its 2 s bound, well under the decider\'s sleep').toBeLessThan(20_000);
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    expect(pid, 'the decider ran and recorded its child').toBeGreaterThan(1);
    const alive = (): boolean => { try { process.kill(pid, 0); } catch { return false; }
      return !/^State:\s+Z/m.test((() => { try { return fs.readFileSync(`/proc/${pid}/status`, 'utf8'); } catch { return ''; } })()); };
    for (let i = 0; i < 50 && alive(); i++) await new Promise((r) => setTimeout(r, 100));
    expect(alive(), 'nothing the decider started outlives the ask').toBe(false);
  }, 60_000);
});

// ── 6. ccd's remedies ──────────────────────────────────────────────────────────────────────────────────────────────────
/** ccd from `body` (the tree's by default) in the fixture HOME, systemd and tmux poisoned: its exit and stderr. */
function ccdRun(args: string[], body: string = CCD): { status: number | null; stderr: string } {
  const r = spawnSyncGroup('bash', [body, ...args], {
    encoding: 'utf8', timeout: 60_000,
    env: ghContainedEnv(home, { ...process.env, HOME: home, PATH: PATH() }, { systemd: true, tmux: true }),
  });
  return { status: r.status, stderr: r.stderr };
}
/** ccd copied outside any tree with its `lib/`, as the installers place its body: no decider beside it. */
function installedCcd(): string {
  const d = path.join(home, 'libexec');
  fs.mkdirSync(d, { recursive: true });
  fs.cpSync(LIB, path.join(d, 'lib'), { recursive: true });
  const b = path.join(d, 'ccd');
  fs.copyFileSync(CCD, b);
  return b;
}

describe('6. ccd names ccd and ccrc by the proved names in its remedies', () => {
  it.each(VERDICTS)('%s: the absent roster\'s remedy names ccrc', (v) => {
    stand('ccrc', 'overlord', v);
    expect(verdict('overlord')).toBe(v);
    const r = ccdRun(['ensure', 'nobody']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('no account roster at');
    expect(r.stderr).toContain(`\`${v === 'ours' ? 'overlord' : 'ccrc'} install\``);
  });

  it.each(VERDICTS)('%s: a verb\'s remedy names ccd', (v) => {
    seedAccountsSh(home);
    stand('ccd', 'ovd', v);
    expect(verdict('ovd')).toBe(v);
    const r = ccdRun(['ensure', 'nobody']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toBe(`ccd: no registry for 'nobody' (run ${v === 'ours' ? 'ovd' : 'ccd'} start first)\n`);
  });

  // ccd names the box tree on no line of code (the versioned tree's audit, row 7), so it asks the decider beside its own
  // file and no other: an installed body with none beside it keeps the old names, though the box tree holds one.
  it('a body outside a tree asks the decider beside it', () => {
    const b = installedCcd();
    seedAccountsSh(home);
    stand('ccd', 'ovd', 'ours');
    fs.copyFileSync(DECIDER, path.join(path.dirname(b), 'ccrc-second-names'));
    expect(ccdRun(['ensure', 'nobody'], b).stderr).toContain('(run ovd start first)');
  });

  it('a body outside a tree never asks the box tree\'s decider: the old name, though ovd is ours there', () => {
    const b = installedCcd();
    seedAccountsSh(home);
    stand('ccd', 'ovd', 'ours');
    fs.copyFileSync(DECIDER, boxTreeDecider());
    expect(ccdRun(['ensure', 'nobody'], b).stderr).toBe('ccd: no registry for \'nobody\' (run ccd start first)\n');
  });

  it.each(BROKEN)('%s leaves ccd though ovd is ours', (_name, plant) => {
    const b = installedCcd();
    seedAccountsSh(home);
    stand('ccd', 'ovd', 'ours');
    if (plant) plant(path.join(path.dirname(b), 'ccrc-second-names'));
    expect(ccdRun(['ensure', 'nobody'], b).stderr).toBe('ccd: no registry for \'nobody\' (run ccd start first)\n');
  });

  it('a decider that hangs is cut off at its bound, and ccd stands', () => {
    const b = installedCcd();
    seedAccountsSh(home);
    stand('ccd', 'ovd', 'ours');
    fs.writeFileSync(path.join(path.dirname(b), 'ccrc-second-names'), 'sleep 30\necho ovd\n');
    const t0 = Date.now();
    expect(ccdRun(['ensure', 'nobody'], b).stderr).toBe('ccd: no registry for \'nobody\' (run ccd start first)\n');
    expect(Date.now() - t0, 'two asks at a 2 s bound each, well under the decider\'s sleep').toBeLessThan(20_000);
  }, 60_000);
});
