/**
 * A session that never had a turn has no transcript under any account (#4536).
 *
 * Two defects, measured on a live fleet:
 *  1. The auto-home swap refused such a session every SWAPBLOCK_COOLDOWN, with a
 *     banner each time, because `cmd_swap` found no transcript to carry. There is
 *     nothing to lose, so the swap now moves it and carries nothing.
 *  2. A claimed row (`started` 1) always spawned with `--resume <uuid>`. Claude Code
 *     exits on a uuid with no transcript, but only after about ten seconds (startup
 *     and SessionEnd hooks), past the 2 s check that would retry with
 *     `--session-id`, so the row looped on spawn rc 3 for good. `_spawn_mode` now
 *     answers `new` when the uuid has, measured, no transcript under the row's account.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness, WIDE_PANE } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-ccd-swap-never-started-'); });
afterEach(() => {
  for (const d of ['.claude', '.claude-a']) {
    const p = path.join(h.home, d, 'projects');
    if (fs.existsSync(p)) fs.chmodSync(p, 0o755);
    if (fs.existsSync(path.join(p, '-x-other'))) fs.chmodSync(path.join(p, '-x-other'), 0o755);
  }
  if (fs.existsSync(path.join(h.home, 'locked'))) fs.chmodSync(path.join(h.home, 'locked'), 0o755);
  h.cleanup();
});

const UUID = '33333333-3333-4333-8333-333333333333';

/** Every external act `cmd_swap` reaches, logged and inert (the shape `ccd-swap-refuse.test.ts` uses). */
const SWAP_STUBS = `
  systemctl() { echo "systemctl $*" >> "$HOME/ccd-calls"; return 0; };
  launchctl() { echo "launchctl $*" >> "$HOME/ccd-calls"; return 0; };
  tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; ${WIDE_PANE} case "\${1:-}" in has-session) echo "can't find session: x" >&2; return 1 ;; esac; return 0; };
  sleep() { :; };
  cmd_ensure() { echo "cmd_ensure $*" >> "$HOME/ccd-calls"; return 0; };
`;

const seed = (id = 'lane-a'): string => {
  fs.mkdirSync(path.join(h.home, 'projects', 'demo'), { recursive: true });
  h.sh(`_reg_set ${id} uuid ${UUID}
    _reg_set ${id} project demo
    _reg_set ${id} workdir "$HOME/projects/demo"
    _reg_set ${id} wrapper claude
    _reg_set ${id} started 1`);
  return id;
};

const plantTranscript = (cfg: string, uuid = UUID): void => {
  const dir = path.join(h.home, cfg, 'projects', '-x-projects-demo');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${uuid}.jsonl`), '{"type":"message"}\n');
};

const plantNotify = (): void => {
  fs.writeFileSync(path.join(h.home, '.cc-sessions', 'notify.sh'),
    '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$HOME/notify-log"\n', { mode: 0o755 });
};
const notices = (): string => {
  const f = path.join(h.home, 'notify-log');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
};

const shFail = (snippet: string): { code: number; stderr: string; stdout: string } => {
  try { return { code: 0, stderr: '', stdout: h.sh(snippet) }; }
  catch (e) {
    const err = e as { status?: number; stderr?: Buffer; stdout?: Buffer };
    return { code: err.status ?? 1, stderr: String(err.stderr ?? ''), stdout: String(err.stdout ?? '') };
  }
};

describe('_spawn_mode of a claimed row', () => {
  it('answers new when its uuid has no transcript under its account', () => {
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects', '-x-projects-demo'), { recursive: true });
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('new');
  });

  it('answers new when the account has no projects directory yet', () => {
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude'), { recursive: true });
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('new');
  });

  it('answers resume when the transcript is there', () => {
    const id = seed();
    plantTranscript('.claude');
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when the projects directory cannot be searched: unmeasured is not absent', () => {
    if (process.getuid?.() === 0) return;   // root searches anything
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    fs.chmodSync(path.join(h.home, '.claude', 'projects'), 0o000);
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when the transcript is only under another account: one rule with the swap', () => {
    // A `new` here would write a second conversation under the uuid, and a later swap back would carry the other
    // account's copy over it.
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    plantTranscript('.claude-b');
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when one project directory cannot be searched (D-8376)', () => {
    if (process.getuid?.() === 0) return;
    const id = seed();
    const other = path.join(h.home, '.claude', 'projects', '-x-other');
    fs.mkdirSync(other, { recursive: true });
    fs.chmodSync(other, 0o000);
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when an account root cannot be reached (a dangling link is not a missing root)', () => {
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    fs.symlinkSync(path.join(h.home, 'gone'), path.join(h.home, '.claude-b'));
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when a missing account root sits under a parent that cannot be searched', () => {
    // Only a missing root under a SEARCHABLE parent is measured absent; behind an unsearchable one it is unmeasured.
    if (process.getuid?.() === 0) return;
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    fs.mkdirSync(path.join(h.home, 'locked'));
    fs.chmodSync(path.join(h.home, 'locked'), 0o600);
    const cfg = `_ccrc_cfg_dir() { case "$1" in claude-b) echo "$HOME/locked/.claude-b" ;; *) echo "$HOME/.$1" ;; esac; };`;
    expect(h.sh(`${cfg} _spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('answers resume when the row\'s own account is no longer in the roster: its transcript cannot be looked for', () => {
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    h.sh(`_reg_set ${id} wrapper claude-retired`);
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('resume');
  });

  it('still answers new for an unclaimed row', () => {
    const id = seed();
    h.sh(`_reg_set ${id} started 0`);
    plantTranscript('.claude');
    expect(h.sh(`_spawn_mode ${id}`).trim()).toBe('new');
  });
});

describe('a swap of a session that never had a turn', () => {
  it('moves it, carrying nothing, with no refusal and no banner', () => {
    const id = seed();
    plantNotify();
    const out = h.sh(`${SWAP_STUBS} cmd_swap ${id} claude-a`);
    expect(out).toContain(`swapped ${id}: claude -> claude-a`);
    expect(h.reg(id, 'wrapper')).toBe('claude-a');
    expect(h.reg(id, 'swapblocked')).toBeNull();
    expect(notices()).not.toContain('BLOCKED');
  });

  it('still refuses when the uuid has a transcript under another account', () => {
    const id = seed();
    plantTranscript('.claude-b');
    plantNotify();
    const r = shFail(`${SWAP_STUBS} cmd_swap ${id} claude-a`);
    expect(r.code).not.toBe(0);
    expect(h.reg(id, 'wrapper')).toBe('claude');
    expect(h.reg(id, 'swapblocked')).toMatch(new RegExp(`no transcript found for ${UUID} under claude; one is under claude-b$`));
  });

  it('still refuses when an account root cannot be reached, and names it', () => {
    const id = seed();
    fs.symlinkSync(path.join(h.home, 'gone'), path.join(h.home, '.claude-b'));
    const r = shFail(`${SWAP_STUBS} cmd_swap ${id} claude-a`);
    expect(r.code).not.toBe(0);
    expect(h.reg(id, 'wrapper')).toBe('claude');
    expect(h.reg(id, 'swapblocked')).toMatch(/; claude-b cannot be searched$/);
  });

  it('refuses after the flush when the account can no longer be searched: only measured absence moves the row', () => {
    if (process.getuid?.() === 0) return;
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude', 'projects'), { recursive: true });
    const shut = `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; ${WIDE_PANE}
      case "\${1:-}" in
        kill-session) chmod 000 "$HOME/.claude/projects" ;;
        has-session) echo "can't find session: x" >&2; return 1 ;;
      esac; return 0; };`;
    const r = shFail(`${SWAP_STUBS} ${shut} cmd_swap ${id} claude-a`);
    expect(r.code).not.toBe(0);
    expect(h.reg(id, 'wrapper')).toBe('claude');
    expect(h.reg(id, 'swapblocked')).toMatch(/claude cannot be searched/);
  });

  it('still refuses when an account cannot be searched', () => {
    if (process.getuid?.() === 0) return;
    const id = seed();
    fs.mkdirSync(path.join(h.home, '.claude-a', 'projects'), { recursive: true });
    fs.chmodSync(path.join(h.home, '.claude-a', 'projects'), 0o000);
    const r = shFail(`${SWAP_STUBS} cmd_swap ${id} claude-a`);
    expect(r.code).not.toBe(0);
    expect(h.reg(id, 'wrapper')).toBe('claude');
    expect(h.reg(id, 'swapblocked')).toMatch(/; claude-a cannot be searched$/);
  });

  it('names the failed copy, not a missing transcript, when the first turn lands during the flush and the carry fails', () => {
    const id = seed();
    const turn = `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; ${WIDE_PANE}
      case "\${1:-}" in
        kill-session) mkdir -p "$HOME/.claude/projects/-x-projects-demo"; echo '{"type":"message"}' > "$HOME/.claude/projects/-x-projects-demo/${UUID}.jsonl" ;;
        has-session) echo "can't find session: x" >&2; return 1 ;;
      esac; return 0; }; _swap_carry_jsonl() { return 1; };`;
    const r = shFail(`${SWAP_STUBS} ${turn} cmd_swap ${id} claude-a`);
    expect(r.code).not.toBe(0);
    expect(h.reg(id, 'wrapper')).toBe('claude');
    expect(h.reg(id, 'swapblocked')).toMatch(new RegExp(`transcript found for ${UUID} under claude but every copy failed$`));
  });

  it('carries the transcript as before when the first turn lands during the flush', () => {
    const id = seed();
    const turn = `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; ${WIDE_PANE}
      case "\${1:-}" in
        kill-session) mkdir -p "$HOME/.claude/projects/-x-projects-demo"; echo '{"type":"message"}' > "$HOME/.claude/projects/-x-projects-demo/${UUID}.jsonl" ;;
        has-session) echo "can't find session: x" >&2; return 1 ;;
      esac; return 0; };`;
    const out = h.sh(`${SWAP_STUBS} ${turn} cmd_swap ${id} claude-a`);
    expect(out).toContain(`swapped ${id}: claude -> claude-a`);
    expect(fs.readdirSync(path.join(h.home, '.claude-a', 'projects'), { recursive: true }).join('\n'))
      .toContain(`${UUID}.jsonl`);
  });
});

describe('a spawn that starts a claimed row anew', () => {
  const TMUX = `sleep() { :; };
    tmux() {
      echo "tmux $*" >> "$HOME/ccd-calls"
      ${WIDE_PANE}
      case "$1" in
        new-session)  : > "$HOME/pane-up" ;;
        has-session)  [[ -e "$HOME/pane-up" ]] ;;
        capture-pane) printf '%s' '? for shortcuts' ;;
      esac
    };`;
  const newSessions = (): string[] => h.calls().filter((c) => c.startsWith('tmux new-session'));
  const swapLog = (): string => {
    const f = path.join(h.home, '.cc-sessions', 'swap.log');
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  };

  it('says so in swap.log, with the uuid: absent may be retention, not a session that never had a turn', () => {
    const id = seed();
    h.sh(`${TMUX} _spawn_start ${id} new 2>/dev/null`);
    expect(newSessions()[0]).toContain(`--session-id '${UUID}'`);
    expect(swapLog()).toMatch(new RegExp(`spawn-new ${id}: ${UUID}: transcript absent under all accounts`));
  });

  it('logs nothing for a row that was never claimed', () => {
    const id = seed();
    h.sh(`_reg_set ${id} started 0; ${TMUX} _spawn_start ${id} new 2>/dev/null`);
    expect(newSessions()).toHaveLength(1);
    expect(swapLog()).not.toContain('spawn-new');
  });

  it('logs nothing for a fresh start: the roll minted that uuid, nothing was lost', () => {
    const id = seed();
    h.sh(`_reg_set ${id} fresh ${UUID}; ${TMUX} _spawn_start ${id} new 2>/dev/null`);
    expect(newSessions()[0]).toContain(`--session-id '${UUID}'`);
    expect(h.reg(id, 'fresh')).toBe(`used ${UUID}`);
    expect(swapLog()).not.toContain('spawn-new');
  });

  it('does not spawn, unsupervised, while a background job holds the uuid that has no transcript yet', () => {
    const id = seed();
    const bg = `mkdir -p "$(_cfg_dir claude)/sessions"; __ps="$(LC_ALL=C TZ=UTC ps -o lstart= -p $$ | sed 's/ *$//')"; `
      + `printf '{"pid":%s,"sessionId":"%s","cwd":"/w","startedAt":1,"procStart":"%s","version":"2.1.296",`
      + `"peerProtocol":1,"kind":"bg","entrypoint":"cli","jobId":"%s"}' "$$" '${UUID}' "$__ps" '${UUID.slice(0, 8)}' `
      + `> "$(_cfg_dir claude)/sessions/$$.json"; `;
    const out = h.sh(`${bg} ${TMUX} _have_systemctl() { return 1; }; { _supervised_start ${id}; echo "RC:$?"; } 2>&1`);
    expect(out).toContain(`background job ${UUID.slice(0, 8)} holds conversation ${UUID}`);
    expect(/RC:(\d+)/.exec(out)?.[1]).toBe(h.sh('echo $_CI_HELD_RC').trim());
    expect(newSessions()).toEqual([]);
  });
});
