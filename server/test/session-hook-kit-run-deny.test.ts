/**
 * The child's hand-run deny (Kit W3 PR B; the coordinator's ruling on Kit W3's open choice 9): `ccd kit-run`, the person's hand
 * run with the plain role's kit (`ccrc run`), is never a session's. A top-level session is refused by the verb itself
 * (`CLAUDECODE` set, `ccd-kit-run.test.ts`); a dispatched child is refused by two layers beside that: its deny file
 * (`Bash(ccd kit-run:*)`, `CHILD_SCOPE_DENY_CCD_VERBS` in shared/api.ts) and the session hook's arm (`CCD_KITRUN_RE`, on the
 * workspace deny's strip and head grammar), with its own reason. These rows go red when the arm or the entry is deleted.
 *
 * Runs `ccd/session-hook.sh` for real in a fixture HOME, as `session-hook-ws-add-deny.test.ts` does.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { CHILD_DENY_RULES, childDenyRules } from '../../shared/api.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const ID = 'project-a-calm-mesa';
const KIT = `v1:live:plain:${'a'.repeat(64)}:ccrc=builtin`;
const REASON = '`ccd kit-run` is the person\'s own hand run';

let home: string;
beforeEach(() => {
  home = mkTmp('ccrc-kitrun-deny-');
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.generation`), GENERATION);
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

/** The child marker, as `cmd_ws_add --child 17` writes it. */
const marker = (): void => { fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.child`), '17'); };
/** The hook's PreToolUse answer for one Bash command: the deny reason, or null. `subagent` adds a subagent's fields. */
const bash = (command: string, subagent = false): string | null => {
  const r = spawnSync('bash', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: home,
      ...(subagent ? { agent_id: 'agent-1', agent_type: 'general-purpose' } : {}) }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION },
  });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  const line = r.stdout.trim();
  if (line === '') return null;
  const j = JSON.parse(line) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
  return j.hookSpecificOutput.permissionDecision === 'deny' ? String(j.hookSpecificOutput.permissionDecisionReason) : null;
};

const DENIED = [
  `ccd kit-run --kit ${KIT} --wrapper lane-a --workdir /tmp/x`,
  '~/.local/bin/ccd kit-run --kit x',
  'env CLAUDECODE= ccd kit-run --kit x',
  'echo ok; ccd kit-run',
  'ccd\tkit-run',
];
const PASSED = ['ccd kit-runx', 'echo ccd kit-run', 'git commit -m "ccd kit-run"', 'ccd kit-launches --all', 'ccd kit-homes --all'];

describe('the child\'s hand-run deny (Kit W3 PR B)', () => {
  it.each(DENIED)('a child is refused %j with its own reason, and so is its subagent', (c) => {
    marker();
    for (const sub of [false, true]) {
      const d = bash(c, sub);
      expect(d, `${c} (subagent ${sub})`).toContain(REASON);
      expect(d).toContain('Ask your coordinator');
    }
  });

  it.each(PASSED)('a child passes %j: a mention, another word or a read verb', (c) => {
    marker();
    expect(bash(c), c).toBeNull();
  });

  it('a top-level session and its subagent are not refused by the hook: the verb refuses them itself (CLAUDECODE)', () => {
    for (const c of DENIED) for (const sub of [false, true]) expect(bash(c, sub), `top-level: ${c}`).toBeNull();
  });

  it('a child\'s ws-add still answers the workspace reason, not this one', () => {
    marker();
    const d = bash('ccd ws-add project-a');
    expect(d).toContain('a child never creates a workspace');
    expect(d).not.toContain(REASON);
  });

  it('the deny file layer: CHILD_DENY_RULES names `kit-run` under both command names for any upstream id, right after ws-add\'s pair', () => {
    for (const rules of [CHILD_DENY_RULES, childDenyRules('upstream-a')]) {
      const at = rules.indexOf('Bash(ccd ws-add:*)');
      expect(rules.slice(at, at + 4)).toEqual(['Bash(ccd ws-add:*)', 'Bash(ovd ws-add:*)', 'Bash(ccd kit-run:*)', 'Bash(ovd kit-run:*)']);
    }
  });
});
