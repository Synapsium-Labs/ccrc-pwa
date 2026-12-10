import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { MANUAL_PATH } from './manualText.js';
import { DEFAULT_TEST_ROSTER } from './helpers.js';
import { seedAccountsSh } from './ccdWsHelpers.js';
import { ACCOUNT_DENY_RULES, CHILD_DENY_RULES, childDenyRules } from '../../shared/api.js';
import { HOOK_EVENTS } from '../../shared/hook-events.js';
import { CHILD_DENY_DIGESTS_FILE, CHILD_DENY_DIGESTS_MAX } from '../src/coord/approvalDenyFloor.js';

const INSTALLER = path.resolve(__dirname, '../../ccd/install-session-hooks.sh');

// The MEASURED real-world shape (2026-08-05): SessionStart with a compact
// matcher + a matcher-less entry, SessionEnd; one home carries an extra
// project-w SessionEnd entry. Every foreign entry survives byte-identically; managed ones are appended after them.
const EXISTING = {
  hooks: {
    SessionStart: [
      { matcher: 'compact', hooks: [{ type: 'command', command: '/home/u/.cc-handoff/restore.sh' }] },
      { hooks: [{ type: 'command', command: "'/home/u/.claude/skills/code-usage/scripts/cron-upload.sh' --hook" }] },
    ],
    SessionEnd: [
      { hooks: [{ type: 'command', command: "'/home/u/.claude/skills/code-usage/scripts/cron-upload.sh' --hook" }] },
      { hooks: [{ type: 'command', command: '/home/u/.project-w/project-w-session-end.sh' }] },
    ],
  },
  statusLine: { type: 'command', command: 'bash "$HOME/.claude/statusline-command.sh"' },
};

let home: string;
const cfg = (d: string): string => path.join(home, d, 'settings.json');
beforeEach(() => {
  home = mkTmp('ccrc-hookinstall-');
  for (const d of ['.claude', '.claude-home']) {
    fs.mkdirSync(path.join(home, d), { recursive: true });
    fs.writeFileSync(cfg(d), JSON.stringify(EXISTING, null, 2));
  }
  fs.mkdirSync(path.join(home, 'ccrc-backups'), { recursive: true });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const run = (...args: string[]): void => {
  execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude'), path.join(home, '.claude-home'), ...args],
    { env: { ...process.env, HOME: home } });
};

describe('install-session-hooks', () => {
  // MUTATION RECORD (measured): dropping "SessionStart" from EVENTS_JSON
  // turns this red on the SessionStart iteration alone ("expected false to
  // be true // SessionStart") — session-hook.sh:62-73 handles the event
  // (the F1 fix), but a fresh box's converger never registered it. Restored
  // after confirming the red. Main found the same gap independently (D-306 (was D-B8-10))
  // and made the pairing a mechanism: the derived-set test below fails on any
  // divergence between EVENTS_JSON and the hook's own case arms.
  it('registers the fourteen measured events and preserves existing entries byte-identically', () => {
    run();
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    for (const ev of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest',
      'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact', 'SessionStart', 'SessionEnd',
      'PreModelSwitch', 'PostModelSwitch']) {   // the model events, report-only (door process B2)
      const entries = s.hooks[ev] as any[];
      expect(entries.some((e) => e.hooks?.some((h: any) => String(h.command).includes('/session-hook.sh'))),
        ev).toBe(true);
    }
    // PreToolUse carries matcher '*'; the managed entries and nothing else.
    const pre = (s.hooks.PreToolUse as any[]).find((e) => e.hooks?.[0]?.command?.includes('/session-hook.sh'));
    expect(pre.matcher).toBe('*');
    // Every pre-existing entry survives exactly. SessionStart carries foreign
    // entries (restore.sh under matcher 'compact', the code-usage upload) AND
    // now a managed one: D-306 wired the arm that had never run. The foreign
    // entries must come through untouched and in order, with ours appended —
    // and exactly ONE of ours (the length pin catches a double-append).
    expect(s.hooks.SessionStart.slice(0, EXISTING.hooks.SessionStart.length))
      .toEqual(EXISTING.hooks.SessionStart);
    expect(s.hooks.SessionStart).toHaveLength(EXISTING.hooks.SessionStart.length + 1);
    expect(s.hooks.SessionEnd.slice(0, EXISTING.hooks.SessionEnd.length)).toEqual(EXISTING.hooks.SessionEnd);
    expect(s.hooks.SessionEnd).toHaveLength(EXISTING.hooks.SessionEnd.length + 1);   // one managed entry, appended (delegation broker §5.3)
    expect(s.hooks.WorktreeCreate).toBeUndefined();   // registering either REPLACES Claude Code's own worktree handling (delegation broker §3.1)
    expect(s.hooks.WorktreeRemove).toBeUndefined();
    expect(s.statusLine).toEqual(EXISTING.statusLine);
  });
  it('re-running converges (second run is a byte no-op)', () => {
    run();
    const first = fs.readFileSync(cfg('.claude'), 'utf8');
    run();
    expect(fs.readFileSync(cfg('.claude'), 'utf8')).toBe(first);
  });
  it('sweeps a stale managed entry with an old path (filename match, not exact command)', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.hooks.Stop = [{ hooks: [{ type: 'command', command: 'bash /old/place/session-hook.sh' }] }];
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s));
    run();
    const after = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    const stops = (after.hooks.Stop as any[]).filter((e) =>
      e.hooks?.some((h: any) => String(h.command).includes('session-hook.sh')));
    expect(stops).toHaveLength(1);
    expect(stops[0].hooks[0].command).not.toContain('/old/place/');
    // The managed-entry sweep matches on filename inside .hooks[*].hooks[*].command
    // only; statusLine is a different top-level key holding a different command
    // string (no /session-hook.sh substring), so it cannot be caught by — or
    // swept as — a stale managed entry.
    expect(after.statusLine).toEqual(EXISTING.statusLine);
  });
  it('refuses a home whose settings.json is broken JSON, touching nothing — but still processes the other home in the same run', () => {
    fs.writeFileSync(cfg('.claude-home'), '{broken');
    expect(() => run()).toThrow();
    expect(fs.readFileSync(cfg('.claude-home'), 'utf8')).toBe('{broken');
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    expect(s.hooks.Stop.some((e: any) => e.hooks?.some((h: any) => String(h.command).includes('/session-hook.sh'))))
      .toBe(true);
  });
  it('a home with NO settings.json gets one with only the managed hooks and the seeded statusLine', () => {
    fs.rmSync(cfg('.claude-home'));
    run();
    const s = JSON.parse(fs.readFileSync(cfg('.claude-home'), 'utf8'));
    expect(Object.keys(s).sort()).toEqual(['hooks', 'statusLine']);
    expect(s.statusLine).toEqual({ type: 'command', command: 'bash "$HOME/.claude/statusline-command.sh"' });
  });
  it('backs up every settings.json it rewrites', () => {
    run();
    const backups = fs.readdirSync(path.join(home, 'ccrc-backups'));
    expect(backups.length).toBeGreaterThan(0);
  });

  // statusLine is load-bearing, not cosmetic: statusline-command.sh writes the
  // ~/.cc-limits telemetry ccd's auto-swap and server placement consume, and
  // ccd parses its ctx segment for auto-compact — but nothing in this repo has
  // ever WRITTEN the settings.json key that wires the script in. The reference
  // fleet's entries are hand-made history; a fresh box gets nothing without
  // this seed.
  it('seeds statusLine when absent, $HOME left literal-unexpanded like HOOK_CMD', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    delete s.statusLine;
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s));
    run();
    const after = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    expect(after.statusLine).toEqual({ type: 'command', command: 'bash "$HOME/.claude/statusline-command.sh"' });
  });
  it('statusLine seeding is idempotent (second run is a byte no-op)', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    delete s.statusLine;
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s));
    run();
    const first = fs.readFileSync(cfg('.claude'), 'utf8');
    run();
    expect(fs.readFileSync(cfg('.claude'), 'utf8')).toBe(first);
  });
  it('never overwrites an operator-customized statusLine (set-if-absent: converge-not-damage)', () => {
    run(); // converge hooks first, so a second run touches nothing but statusLine
    const custom = { type: 'command', command: 'python3 /custom/statusline.py' };
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.statusLine = custom;
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s, null, 2));
    const before = fs.readFileSync(cfg('.claude'), 'utf8');
    run();
    // MUTATION RECORD (measured): deleting the `if has("statusLine") then .`
    // guard from JQ_PROGRAM (leaving only `.statusLine = {type:"command",
    // command:$sl}`) turns this red — the custom command is clobbered with the
    // default and the file is rewritten (no longer byte-identical). Restored
    // after confirming the red.
    expect(fs.readFileSync(cfg('.claude'), 'utf8')).toBe(before);
  });
});

describe('install-session-hooks.sh default homes are the roster, behaviourally', () => {
  // The installer no longer carries a literal home list to pin: it sources the
  // same generated `~/.ccrc/accounts.sh` ccd does and installs into every
  // account's config dir. So this is now the ONLY test of that default — the
  // source-text pin in wrapper-roster-fixture.test.ts parsed a
  // `homes=(...)` line that no longer exists — and it is the stronger of the
  // two anyway: it RUNS the installer with no --homes argv (its real default)
  // against a fixture HOME holding a config dir for every rostered account.
  //
  // There is no `hooksAble` subset any more, which is why the expectation is a
  // flat `true` rather than a per-account flag. That concept only ever meant
  // "in the hand-kept array", and its point — a sixth account that the array
  // forgot, the silent mail hole `claude-lab0` had — is now impossible by
  // construction rather than caught by a comparison.
  let rosterHome: string;
  beforeEach(() => {
    rosterHome = mkTmp('ccrc-hookinstall-roster-');
    seedAccountsSh(rosterHome);
    for (const a of DEFAULT_TEST_ROSTER.accounts) {
      fs.mkdirSync(path.join(rosterHome, a.configDirSuffix), { recursive: true });
    }
  });
  afterEach(() => { fs.rmSync(rosterHome, { recursive: true, force: true }); });

  it("touches every rostered account's config dir when given no --homes argv", () => {
    execFileSync('bash', [INSTALLER], { env: { ...process.env, HOME: rosterHome } });
    for (const a of DEFAULT_TEST_ROSTER.accounts) {
      const got = fs.existsSync(path.join(rosterHome, a.configDirSuffix, 'settings.json'));
      expect(got, a.id).toBe(true);
    }
  });

  it('refuses, naming the remedy, when the box has no roster at all', () => {
    const bare = mkTmp('ccrc-hookinstall-noroster-');
    try {
      expect(() => execFileSync('bash', [INSTALLER],
        { env: { ...process.env, HOME: bare }, stdio: 'pipe' })).toThrow(/no account roster/);
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  });
});

// ── The delegation event set (delegation broker wave 3, Task 5; mutation W3-M05) ───────────────────────────────────────
// The spool records seven hook events (`DELEGATION_EVENT_KINDS`), and the installer must register every one of them and
// nothing that would change what Claude Code does. `WorktreeCreate` and `WorktreeRemove` are the second half of that: a
// registered hook for either REPLACES Claude Code's own worktree handling (spec §3.1), so ccrc never registers them, and
// `ToolSearch` is not an event at all (a tool name; the one PreToolUse entry's matcher `*` already reaches the hook, which
// records nothing for it). Registration is measured per home by the doctor (Task 14), not attested by the capability token.
describe('the installer registers the delegation events, and never a native worktree hook (W3-M05)', () => {
  const managed = (s: any, ev: string): any[] => ((s.hooks?.[ev] ?? []) as any[]).filter((e) =>
    e.hooks?.some((h: any) => String(h.command).includes('/session-hook.sh')));
  const wiredEvents = (s: any): string[] => Object.keys(s.hooks ?? {}).filter((ev) => managed(s, ev).length > 0).sort();

  it('every kind of DELEGATION_EVENT_KINDS has exactly one managed entry in every home, and PreToolUse alone carries a matcher (*)', async () => {
    const { DELEGATION_EVENT_KINDS } = await import('../../shared/api.js');
    run();
    for (const d of ['.claude', '.claude-home']) {
      const s = JSON.parse(fs.readFileSync(cfg(d), 'utf8'));
      for (const ev of DELEGATION_EVENT_KINDS) expect(managed(s, ev), `${d} ${ev}`).toHaveLength(1);
      for (const ev of wiredEvents(s)) {
        for (const e of managed(s, ev)) {
          if (ev === 'PreToolUse') expect(e.matcher, 'PreToolUse reaches every tool, Agent, Task, Workflow and Bash among them').toBe('*');
          else expect(e, `${ev} has no matcher`).not.toHaveProperty('matcher');
        }
      }
    }
  });

  it('the wired set is the hook\'s handled set and contains no native worktree event, no ToolSearch and nothing spelled like one', () => {
    run();
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    const wired = wiredEvents(s);
    expect(wired).not.toContain('WorktreeCreate');
    expect(wired).not.toContain('WorktreeRemove');
    expect(wired.filter((e) => /worktree|toolsearch/i.test(e))).toEqual([]);
    expect(s.hooks.WorktreeCreate).toBeUndefined();
    expect(s.hooks.WorktreeRemove).toBeUndefined();
    const SRC = fs.readFileSync(INSTALLER, 'utf8');
    const list = JSON.parse(/^EVENTS_JSON='(.*)'$/m.exec(SRC)![1]!) as string[];
    expect(list.filter((e) => /worktree|toolsearch/i.test(e)), 'EVENTS_JSON names neither').toEqual([]);
    expect(SRC.replace(/^\s*#.*$/gm, '')).not.toMatch(/Worktree(Create|Remove)/);
  });

  it('a foreign WorktreeCreate or WorktreeRemove hook the operator owns survives a run untouched, and none of ours is added beside it', () => {
    const s0 = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s0.hooks.WorktreeCreate = [{ hooks: [{ type: 'command', command: '/opt/x/make-worktree.sh' }] }];
    s0.hooks.WorktreeRemove = [{ hooks: [{ type: 'command', command: '/opt/x/remove-worktree.sh' }] }];
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s0, null, 2));
    run();
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    expect(s.hooks.WorktreeCreate).toEqual(s0.hooks.WorktreeCreate);
    expect(s.hooks.WorktreeRemove).toEqual(s0.hooks.WorktreeRemove);
  });

  it('--remove takes every managed delegation entry out and leaves the operator\'s own hooks', () => {
    run();
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude'), path.join(home, '.claude-home')], { env: { ...process.env, HOME: home } });
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    expect(wiredEvents(s)).toEqual([]);
    expect(s.hooks.SessionEnd).toEqual(EXISTING.hooks.SessionEnd);
  });
});

// D-306. The set of events session-hook.sh HANDLES was enumerated twice — as
// `case` arms in the hook, and as EVENTS_JSON in the installer — with nothing
// tying them together. They drifted: the hook grew a SessionStart arm (F1) that
// the installer never wired, so on the live fleet that arm was dead code for
// months. Measured 2026-08-19: 12 of 17 resumed sessions carried hookstate
// written BEFORE the boot that restarted them, and two sat at `state: 'working'`
// stamped by a process the reboot had destroyed.
//
// This is the mechanism, not a comment: it derives the expected set from the
// hook's own case arms and measures what the installer actually writes, so
// adding an arm without wiring it (or wiring one that does not exist) is red.
describe('installer wiring cannot drift from the hook it installs (D-306)', () => {
  const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');

  /** Every event session-hook.sh dispatches on, read from its `case` block. */
  const handledEvents = (): string[] => {
    const src = fs.readFileSync(HOOK, 'utf8');
    const block = /case\s+"\$event"\s+in\n([\s\S]*?)\nesac/.exec(src);
    expect(block, 'case "$event" in ... esac not found in session-hook.sh').toBeTruthy();
    const events = new Set<string>();
    for (const line of block![1].split('\n')) {
      const m = /^\s{2}([A-Za-z|]+)\)/.exec(line);
      if (m) for (const ev of m[1].split('|')) events.add(ev);
    }
    return [...events].sort();
  };

  it('wires exactly the events the hook handles — no more, no fewer', () => {
    run();
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    const wired = Object.entries(s.hooks as Record<string, any[]>)
      .filter(([, entries]) => entries.some((e) =>
        e.hooks?.some((h: any) => String(h.command).includes('/session-hook.sh'))))
      .map(([ev]) => ev).sort();
    expect(wired).toEqual(handledEvents());
  });

  it('the derivation is real: it reads SessionStart out of the hook source', () => {
    expect(handledEvents()).toContain('SessionStart');
    expect(handledEvents().length).toBeGreaterThanOrEqual(10);
  });

  // D-8613: the TypeScript vocabulary is the same set a third time, so it is held to the hook's case arms in both
  // directions: an arm the union lacks, or a member no arm handles, is red.
  it('HOOK_EVENTS, the L0 union, is the hook\'s handled set as a set, both directions (D-8613)', () => {
    expect(new Set(HOOK_EVENTS).size, 'no duplicate member').toBe(HOOK_EVENTS.length);
    expect([...HOOK_EVENTS].sort()).toEqual(handledEvents());
  });
});

describe('every managed hook entry but SessionEnd\'s carries HOOK_TIMEOUT_S, a bounded timeout (D-4418)', () => {
  const SRC = fs.readFileSync(INSTALLER, 'utf8');
  const CLAUDE_CODE_DEFAULT_S = 600;   // a command hook's default timeout, measured on 2.1.289 (history spec §4.1, Tl=600000)
  const timeoutS = (): number => Number(/^HOOK_TIMEOUT_S=(\d+)$/m.exec(SRC)![1]);
  /** `run`, with the session environment scrubbed (Global Constraints: test isolation). */
  const runScrubbed = (): void => {
    execFileSync('bash', [INSTALLER, '--homes', path.join(home, '.claude'), path.join(home, '.claude-home')], {
      env: { ...process.env, HOME: home, CLAUDECODE: '', CLAUDE_CONFIG_DIR: '', TMUX: '', TMUX_PANE: '',
        ...Object.fromEntries(Object.keys(process.env).filter((k) => k.startsWith('CCRC_RECALL_')).map((k) => [k, ''])) },
    });
  };

  it('defined once, a positive integer no larger than Claude Code\'s default', () => {
    expect([...SRC.matchAll(/^HOOK_TIMEOUT_S=(\d+)$/gm)]).toHaveLength(1);
    expect(timeoutS()).toBeGreaterThan(0);
    expect(timeoutS()).toBeLessThanOrEqual(CLAUDE_CODE_DEFAULT_S);
  });

  it("README's hook section states the managed timeout from HOOK_TIMEOUT_S, SessionEnd's exception and the spool append's one blocking open (W1-B2 task 33)", () => {
    const readme = fs.readFileSync(path.resolve(__dirname, '../..', MANUAL_PATH), 'utf8').replace(/\s+/g, ' ');
    expect(readme).toContain(`Every managed entry but \`SessionEnd\`'s carries \`"timeout": ${timeoutS()}\``);
    expect(readme).toContain("`SessionEnd`'s carries none, because Claude Code runs `SessionEnd` hooks under its own 1.5 s budget");
    expect(readme).toContain("a FIFO swapped in between that test and the append blocks the hook until Claude Code kills it at its entry's timeout");
  });

  it('every event\'s managed entry but SessionEnd\'s, PreToolUse\'s included, carries timeout === HOOK_TIMEOUT_S; SessionEnd\'s and every foreign entry carry none', () => {
    runScrubbed();
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    let managed = 0;
    for (const [ev, entries] of Object.entries(s.hooks as Record<string, any[]>)) {
      for (const entry of entries) {
        for (const h of entry.hooks as any[]) {
          if (String(h.command).includes('/session-hook.sh')) {
            managed++;
            if (ev === 'SessionEnd') expect(h, ev).not.toHaveProperty('timeout');
            else expect(h.timeout, ev).toBe(timeoutS());
          } else {
            expect(h, ev).not.toHaveProperty('timeout');
          }
        }
      }
    }
    expect(managed).toBe((JSON.parse(/^EVENTS_JSON='(.*)'$/m.exec(SRC)![1]!) as string[]).length + 1);   // +1: PreToolUse
  });

  it('managed entries written in another timeout shape converge, and the next run is a byte no-op', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.hooks.Stop = [{ hooks: [{ type: 'command', command: 'bash "$HOME/.cc-sessions/session-hook.sh"' }] }];
    s.hooks.SessionEnd.push({ hooks: [{ type: 'command', command: 'bash "$HOME/.cc-sessions/session-hook.sh"', timeout: 600 }] });
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s, null, 2));
    runScrubbed();
    const after = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    const managedIn = (ev: string): any[] => (after.hooks[ev] as any[]).flatMap((e) => e.hooks as any[])
      .filter((h) => String(h.command).includes('/session-hook.sh'));
    expect(managedIn('Stop')).toHaveLength(1);
    expect(managedIn('Stop')[0].timeout).toBe(timeoutS());
    expect(managedIn('SessionEnd')).toHaveLength(1);
    expect(managedIn('SessionEnd')[0]).not.toHaveProperty('timeout');
    const bytes = fs.readFileSync(cfg('.claude'), 'utf8');
    runScrubbed();
    expect(fs.readFileSync(cfg('.claude'), 'utf8')).toBe(bytes);
  });
});

describe('the children\'s deny file (spec §6.6, plan Task 15, D-5299)', () => {
  const denyFile = (): string => path.join(home, '.cc-sessions', 'child-deny.settings.json');
  it('holds exactly CHILD_DENY_RULES, iterated, and nothing else', () => {
    run();
    const doc = JSON.parse(fs.readFileSync(denyFile(), 'utf8'));
    expect(Object.keys(doc)).toEqual(['permissions']);
    expect(Object.keys(doc.permissions)).toEqual(['deny']);
    expect(doc.permissions.deny).toHaveLength(CHILD_DENY_RULES.length);
    CHILD_DENY_RULES.forEach((rule, i) => expect(doc.permissions.deny[i], `rule ${i}`).toBe(rule));
  });
  // D-5696 (spec §7.6): the bash twin names `claude install` and `claude update` under the roster's upstream id too,
  // read from the generated roster this installer already sources, and is held equal to `childDenyRules` of it.
  it('with a roster whose upstream id is upstream-a, holds exactly childDenyRules(upstream-a), iterated', () => {
    const roster = { ...DEFAULT_TEST_ROSTER, accounts: DEFAULT_TEST_ROSTER.accounts.map((a) => (a.id === 'claude' ? { ...a, id: 'upstream-a', label: 'upstream-a' } : a)) };
    seedAccountsSh(home, roster);
    run();
    const doc = JSON.parse(fs.readFileSync(denyFile(), 'utf8'));
    const want = childDenyRules('upstream-a');
    expect(want.length).toBeGreaterThan(CHILD_DENY_RULES.length);
    expect(doc.permissions.deny).toHaveLength(want.length);
    want.forEach((rule, i) => expect(doc.permissions.deny[i], `rule ${i}`).toBe(rule));
  });
  it('an upstream id not in the roster id\'s shape is never written into a rule: the file is CHILD_DENY_RULES', () => {
    for (const bad of ['Upstream_A', 'up a', 'x:*) Bash(true', '../up']) {
      seedAccountsSh(home);
      fs.appendFileSync(path.join(home, '.ccrc', 'accounts.sh'), `CCRC_UPSTREAM=${JSON.stringify(bad)}\n`);
      run();
      expect(JSON.parse(fs.readFileSync(denyFile(), 'utf8')).permissions.deny, bad).toEqual([...CHILD_DENY_RULES]);
    }
  });
  it('with the default roster (upstream id claude), holds exactly CHILD_DENY_RULES', () => {
    seedAccountsSh(home);
    run();
    expect(JSON.parse(fs.readFileSync(denyFile(), 'utf8')).permissions.deny).toEqual([...CHILD_DENY_RULES]);
  });
  it('touches no home\'s own settings.json: no permissions key, and a home\'s own deny list survives as it was', () => {
    const own = { ...EXISTING, permissions: { deny: ['Bash(rm -rf /:*)'] } };
    fs.writeFileSync(cfg('.claude-home'), JSON.stringify(own, null, 2));
    run();
    expect(JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8')).permissions).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(cfg('.claude-home'), 'utf8')).permissions).toEqual(own.permissions);
  });
  it('re-running keeps the file\'s bytes (so every recorded digest still matches)', () => {
    run();
    const bytes = fs.readFileSync(denyFile());
    const ino = fs.statSync(denyFile()).ino;
    run();
    expect(fs.readFileSync(denyFile()).equals(bytes)).toBe(true);
    expect(fs.statSync(denyFile()).ino).toBe(ino);
  });
  // D-5392: the file is the BOX's, not a home's. `ccrc account remove` runs
  // `--remove --homes <that one home>`; deleting the file there stripped every
  // other account's children of the deny layer until the next install. Only
  // `ccrc uninstall`'s `_uninst_cc_sessions` removes it (ccrc-uninstall.test.ts).
  it('--remove, scoped to one home or roster-wide, leaves the file byte-identical (D-5392)', () => {
    run();
    const bytes = fs.readFileSync(denyFile());
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude')], { env: { ...process.env, HOME: home } });
    expect(fs.readFileSync(denyFile()).equals(bytes)).toBe(true);
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude'), path.join(home, '.claude-home')], { env: { ...process.env, HOME: home } });
    expect(fs.readFileSync(denyFile()).equals(bytes)).toBe(true);
  });
});

// Overlord approvals PR 0 (plan 2026-11-18-overlord-approvals.md §3.2.1, Task 0.2): the install spine is the one writer
// of `child-deny.digests`, one `<digest> <epoch ms>` line per digest the managed deny file has had, newest last, at most
// 32 lines. A child spawned under an older deny file is then routed by the hook and held by the server, its allow capped.
describe('the children\'s deny digest history (approvals PR 0)', () => {
  const reg = (): string => path.join(home, '.cc-sessions');
  const denyFile = (): string => path.join(reg(), 'child-deny.settings.json');
  const histFile = (): string => path.join(reg(), 'child-deny.digests');
  const digestOf = (p: string): string => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  const lines = (): string[] => fs.readFileSync(histFile(), 'utf8').split('\n').filter((l) => l !== '');
  const LINE = /^([0-9a-f]{64}) ([0-9]{13})$/;
  const upstream = (id: string): void => {
    seedAccountsSh(home, { ...DEFAULT_TEST_ROSTER, accounts: DEFAULT_TEST_ROSTER.accounts.map((a) => (a.id === 'claude' ? { ...a, id, label: id } : a)) });
  };

  it('the first run records the deny file it wrote: one line, its sha256 and the time in epoch ms', () => {
    const before = Date.now();
    run();
    const ls = lines();
    expect(ls).toHaveLength(1);
    const m = LINE.exec(ls[0]!);
    expect(m, ls[0]).not.toBeNull();
    expect(m![1]).toBe(digestOf(denyFile()));
    expect(Number(m![2])).toBeGreaterThanOrEqual(before - 1000);
    expect(Number(m![2])).toBeLessThanOrEqual(Date.now() + 1000);
    expect(fs.readFileSync(histFile(), 'utf8').endsWith('\n')).toBe(true);
  });
  // MUTATION (Task 0.2): write the line on every install, and this reds.
  it('an unchanged deny file writes no line: a re-run keeps the history byte for byte', () => {
    run();
    const bytes = fs.readFileSync(histFile());
    run();
    expect(fs.readFileSync(histFile()).equals(bytes)).toBe(true);
  });
  it('a changed deny file appends its new digest after the old one', () => {
    seedAccountsSh(home);
    run();
    const first = digestOf(denyFile());
    upstream('upstream-a');
    run();
    const second = digestOf(denyFile());
    expect(second).not.toBe(first);
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([first, second]);
    run();
    expect(lines()).toHaveLength(2);
    // Back to the first list: its digest is not the last line, so it is recorded again.
    seedAccountsSh(home);
    run();
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([first, second, first]);
  });
  it('a box whose deny file predates the history records that file once, though it rewrites nothing', () => {
    run();
    fs.rmSync(histFile());
    const bytes = fs.readFileSync(denyFile());
    run();
    expect(fs.readFileSync(denyFile()).equals(bytes)).toBe(true);
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([digestOf(denyFile())]);
    run();
    expect(lines()).toHaveLength(1);
  });
  // The coordinator's plan-review ruling F1 (2026-11-18): a rewrite records the OUTGOING file's digest before the incoming
  // one, so the children spawned under the outgoing file are named even on a box whose history never held it.
  it('a rewrite records the outgoing digest, then the incoming one', () => {
    fs.mkdirSync(reg(), { recursive: true });
    fs.writeFileSync(denyFile(), '{"permissions":{"deny":["Bash(ccd ws-rm:*)"]}}\n');
    const outgoing = digestOf(denyFile());
    run();
    const incoming = digestOf(denyFile());
    expect(incoming).not.toBe(outgoing);
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([outgoing, incoming]);
  });
  it('the outgoing digest already last is not written twice', () => {
    fs.mkdirSync(reg(), { recursive: true });
    fs.writeFileSync(denyFile(), '{"permissions":{"deny":["Bash(ccd ws-rm:*)"]}}\n');
    const outgoing = digestOf(denyFile());
    fs.writeFileSync(histFile(), `${outgoing} 1700000000000\n`);
    run();
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([outgoing, digestOf(denyFile())]);
    expect(lines()[0]).toBe(`${outgoing} 1700000000000`);
  });
  it('a symlink at the deny file\'s name is not ours: its target\'s digest is never recorded', () => {
    fs.mkdirSync(reg(), { recursive: true });
    const target = path.join(home, 'foreign.json');
    fs.writeFileSync(target, '{"permissions":{"deny":["Bash(ccd ws-rm:*)"]}}\n');
    fs.symlinkSync(target, denyFile());
    run();
    expect(lines().map((l) => LINE.exec(l)?.[1])).toEqual([digestOf(denyFile())]);
  });
  it('keeps the newest 32 lines, the new digest last', () => {
    fs.mkdirSync(reg(), { recursive: true });
    const old = Array.from({ length: 40 }, (_, i) => `${i.toString(16).padStart(64, '0')} ${1700000000000 + i}`);
    fs.writeFileSync(histFile(), `${old.join('\n')}\n`);
    run();
    const ls = lines();
    expect(ls).toHaveLength(32);
    expect(ls.slice(0, 31)).toEqual(old.slice(-31));
    expect(LINE.exec(ls[31]!)?.[1]).toBe(digestOf(denyFile()));
  });
  it('drops a line not of the shape when it rewrites, and keeps every good one', () => {
    fs.mkdirSync(reg(), { recursive: true });
    const good = `${'a'.repeat(64)} 1700000000000`;
    fs.writeFileSync(histFile(), `garbage\n${good}\n${'b'.repeat(63)} 1\n`);
    run();
    const ls = lines();
    expect(ls).toHaveLength(2);
    expect(ls[0]).toBe(good);
    expect(LINE.exec(ls[1]!)?.[1]).toBe(digestOf(denyFile()));
  });
  it('a symlink at the history\'s name is replaced by a regular file, and its target is never written', () => {
    fs.mkdirSync(reg(), { recursive: true });
    const target = path.join(home, 'elsewhere.txt');
    fs.writeFileSync(target, 'untouched\n');
    fs.symlinkSync(target, histFile());
    run();
    expect(fs.lstatSync(histFile()).isSymbolicLink()).toBe(false);
    expect(fs.readFileSync(target, 'utf8')).toBe('untouched\n');
    expect(lines()).toHaveLength(1);
  });
  it('--remove, scoped or roster-wide, leaves the history byte-identical', () => {
    run();
    const bytes = fs.readFileSync(histFile());
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude'), path.join(home, '.claude-home')], { env: { ...process.env, HOME: home } });
    expect(fs.readFileSync(histFile()).equals(bytes)).toBe(true);
    // And it never starts one: a --remove over a box with no history writes none.
    fs.rmSync(histFile());
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude')], { env: { ...process.env, HOME: home } });
    expect(fs.existsSync(histFile())).toBe(false);
  });
  it('the reader and the writer agree: the bound and the file name are the L1 module\'s', () => {
    const src = fs.readFileSync(INSTALLER, 'utf8');
    expect(src).toContain(`CHILD_DENY_DIGESTS="$HOME/.cc-sessions/${CHILD_DENY_DIGESTS_FILE}"`);
    expect(src).toContain(`CHILD_DENY_DIGESTS_MAX=${CHILD_DENY_DIGESTS_MAX}\n`);
  });
});

// D-6202 (accounts plan Task A9): the box's second managed file, beside the children's, written the same way.
describe('the account deny file (D-6202)', () => {
  const acctFile = (): string => path.join(home, '.cc-sessions', 'account-deny.settings.json');
  it('holds exactly ACCOUNT_DENY_RULES, touches no home\'s settings.json, and a re-run keeps its bytes and inode', () => {
    run();
    expect(JSON.parse(fs.readFileSync(acctFile(), 'utf8'))).toEqual({ permissions: { deny: [...ACCOUNT_DENY_RULES] } });
    expect(JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8')).permissions).toBeUndefined();
    const bytes = fs.readFileSync(acctFile());
    const ino = fs.statSync(acctFile()).ino;
    run();
    expect(fs.readFileSync(acctFile()).equals(bytes)).toBe(true);
    expect(fs.statSync(acctFile()).ino).toBe(ino);
  });
  it('a hand-edited or symlinked file is rewritten to the list; --remove leaves it byte-identical (D-5392\'s rule)', () => {
    run();
    const bytes = fs.readFileSync(acctFile());
    fs.writeFileSync(acctFile(), '{"permissions":{"deny":[]}}\n');
    run();
    expect(fs.readFileSync(acctFile()).equals(bytes)).toBe(true);
    const elsewhere = path.join(home, 'elsewhere.json');
    fs.renameSync(acctFile(), elsewhere);
    fs.symlinkSync(elsewhere, acctFile());
    run();
    expect(fs.lstatSync(acctFile()).isSymbolicLink()).toBe(false);
    expect(fs.readFileSync(acctFile()).equals(bytes)).toBe(true);
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude')], { env: { ...process.env, HOME: home } });
    expect(fs.readFileSync(acctFile()).equals(bytes)).toBe(true);
  });
});

// W4-I1..W4-I5 (delegation broker wave 4, PR4 Task 4.5a; option B, ruled 2026-10-15): the sweep removes ccrc's own hook
// COMMAND, never a foreign command that shares its group. A group the sweep empties goes; a foreign group that was already
// empty, and a non-object hook, are foreign and stay.
describe('the installer sweeps per hook, not per entry (option B, W4-I1..W4-I5)', () => {
  const FOREIGN = { type: 'command', command: '/opt/tools/guard.sh' };
  const OURS = { type: 'command', command: 'bash /old/place/session-hook.sh' };
  const isOurs = (h: any): boolean => typeof h === 'object' && h !== null && String(h.command ?? '').includes('/session-hook.sh');
  const plantMixed = (): string => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.hooks.PreToolUse = [{ matcher: 'Bash', hooks: [FOREIGN, OURS] }];
    s.hooks.Stop = [{ hooks: [OURS, FOREIGN] }];
    const text = JSON.stringify(s, null, 2);
    fs.writeFileSync(cfg('.claude'), text);
    return text;
  };
  const read = (): any => JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
  /** `--remove` goes FIRST: the installer reads it as argv[1] only, before `--homes`. */
  const remove = (): void => {
    execFileSync('bash', [INSTALLER, '--remove', '--homes', path.join(home, '.claude'), path.join(home, '.claude-home')], { env: { ...process.env, HOME: home } });
  };

  it('W4-I1: a group mixing a foreign hook with ours keeps the foreign hook and its matcher, beside one fresh managed group', () => {
    plantMixed();
    run();
    const s = read();
    expect((s.hooks.PreToolUse as any[]).filter((g) => g.hooks?.some((h: any) => !isOurs(h)))).toEqual([{ matcher: 'Bash', hooks: [FOREIGN] }]);
    expect((s.hooks.Stop as any[]).filter((g) => g.hooks?.some((h: any) => !isOurs(h)))).toEqual([{ hooks: [FOREIGN] }]);
    for (const ev of ['PreToolUse', 'Stop']) {
      const ours = (s.hooks[ev] as any[]).filter((g) => g.hooks?.some(isOurs));
      expect(ours, ev).toHaveLength(1);
      expect(ours[0].hooks, `${ev}: the managed group holds ours alone, at the current path`).toEqual([expect.objectContaining({ command: 'bash "$HOME/.cc-sessions/session-hook.sh"' })]);
    }
  });

  it('W4-I2: --remove keeps both foreign hooks in their groups', () => {
    plantMixed();
    remove();
    const s = read();
    expect(s.hooks.PreToolUse).toEqual([{ matcher: 'Bash', hooks: [FOREIGN] }]);
    expect(s.hooks.Stop).toEqual([{ hooks: [FOREIGN] }]);
  });

  it('W4-I3: a foreign group with an empty hooks list survives byte-identically (only a group the sweep emptied is dropped)', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.hooks.Notification = [{ matcher: 'idle', hooks: [] }];
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s, null, 2));
    const jqS = (v: unknown): string => execFileSync('jq', ['-S', '.'], { input: JSON.stringify(v), encoding: 'utf8' });
    run();
    expect(jqS(read().hooks.Notification)).toBe(jqS([{ matcher: 'idle', hooks: [] }]));
    remove();
    expect(jqS(read().hooks.Notification)).toBe(jqS([{ matcher: 'idle', hooks: [] }]));
  });

  it('W4-I3b: a non-object hook is foreign and kept, beside ours swept out of its group (today jq fails: "merge failed")', () => {
    const s = JSON.parse(fs.readFileSync(cfg('.claude'), 'utf8'));
    s.hooks.Stop = [{ hooks: ['not-an-object', OURS, FOREIGN] }];
    fs.writeFileSync(cfg('.claude'), JSON.stringify(s, null, 2));
    run();
    expect((read().hooks.Stop as any[]).filter((g) => g.hooks?.some((h: any) => !isOurs(h)))).toEqual([{ hooks: ['not-an-object', FOREIGN] }]);
    remove();
    expect(read().hooks.Stop).toEqual([{ hooks: ['not-an-object', FOREIGN] }]);
  });

  it('W4-I4: the run that rewrites a mixed file first backs it up, byte for byte', () => {
    const before = plantMixed();
    run();
    const stamps = fs.readdirSync(path.join(home, 'ccrc-backups'));
    expect(stamps).toHaveLength(1);
    expect(fs.readFileSync(path.join(home, 'ccrc-backups', stamps[0]!, '.claude.settings.json'), 'utf8')).toBe(before);
  });

  it('W4-I5: a second run over a swept mixed file is a no-op: bytes and mtime unchanged', () => {
    plantMixed();
    run();
    const bytes = fs.readFileSync(cfg('.claude'), 'utf8');
    const t = Date.now() / 1000 - 3600;
    fs.utimesSync(cfg('.claude'), t, t);
    const mtime = fs.statSync(cfg('.claude')).mtimeMs;
    run();
    expect(fs.readFileSync(cfg('.claude'), 'utf8')).toBe(bytes);
    expect(fs.statSync(cfg('.claude')).mtimeMs).toBe(mtime);
  });
});
