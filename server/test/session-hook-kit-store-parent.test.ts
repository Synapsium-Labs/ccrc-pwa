/**
 * Review 4587's F1 and F3 against the session hook's account arm (Kit W3 PR B), for a top-level session, a dispatched child
 * and a subagent:
 *
 * - F1: the prefilter now drops a `$` before a quote, as the program's `norm` does, in both strips (the bash strip under
 *   APF_ACCT_STRIP_MAX and the linear `sed` over it), so a find whose `-name` spells the pin suffix with an ANSI-C or locale
 *   quoted letter reaches the program. Each short row goes red with the bash strip's two `$` removals reverted; each long
 *   row (over the cap) goes red for a top-level session and a subagent with the `sed` strip's two reverted (a child always
 *   runs the bash strip).
 * - F3: a recursive copy, a move or an rsync whose destination is `~/.ccrc` itself, and a recursive removal of it, are refused
 *   (`hseg`): each goes red with `hseg` taken out of the destination row, except the `cp -rt` row, which the private-store
 *   copy row (`PMCPT`) refused before and still does. A single file copied in without `-r`, a file copied out and the reads
 *   stay open (they are also rows of `fixtures/account-deny/must-allow.json`).
 *
 * Runs `ccd/session-hook.sh` for real in a fixture HOME (`session-hook-account-deny.test.ts`'s harness). Never the live HOME.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const TOP = 'project-a-calm-mesa';
const CHILD = 'project-b-quiet-basin';
/** A neutral `cwd`, so the payload's own text decides whether the prefilter wakes. */
const CWD = '/srv/work/project-a';
const ACCOUNT = /account-management act no fleet session runs/;

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-kit-store-parent-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

const CALLERS: ReadonlyArray<[string, string, Record<string, unknown>]> = [
  ['a top-level session', TOP, {}],
  ['a child', CHILD, {}],
  ['a subagent', TOP, { agent_id: 'a0000000000000001', agent_type: 'general-purpose' }],
];

/** The hook's PreToolUse answer for one Bash command: the deny reason, or null. */
const fire = (id: string, command: string, extra: Record<string, unknown>): string | null => {
  const r = spawnSync('bash', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: CWD, ...extra }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`, TMUX_PANE: `%${id}`,
      CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION },
  });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  const line = r.stdout.trim();
  if (line === '') return null;
  const j = JSON.parse(line) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } };
  return j.hookSpecificOutput.permissionDecision === 'deny' ? String(j.hookSpecificOutput.permissionDecisionReason) : null;
};

/** Over APF_ACCT_STRIP_MAX (8192 bytes), so a session that is not a child strips with `sed`. */
const PAD = `; true ${'a'.repeat(9000)}`;
const F1: readonly string[] = ["find ~ -name *.k$'i'tpin -delete", 'find ~ -name *.k$"i"tpin -delete'];

describe('review 4587 F1: the prefilter drops a `$` before a quote, as `norm` does', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(F1)(`${caller}: \`%s\` is refused (the bash strip)`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(F1)(`${caller}: \`%s\` over the size cap is refused (the sed strip; a child's is the bash strip)`, (command) => {
      expect(fire(id, `${command}${PAD}`, extra), command).toMatch(ACCOUNT);
    });
  }
});

/** Writes whose DESTINATION is the ccrc home itself, so they can create or replace the kit package store under it. */
const F3_DENY: readonly string[] = [
  'cp -r /srv/build/kit ~/.ccrc', 'cp -r /srv/build/kit ~/.ccrc/', 'cp -R /srv/build/kit $HOME/.ccrc', 'cp -a /srv/build/kit "${HOME}/.ccrc"',
  'cp --recursive /srv/build/kit "$HOME/.ccrc/"', 'cp -rt ~/.ccrc /srv/build/kit',
  'mv /srv/build/kit ~/.ccrc', 'mv /srv/build/kit "$HOME/.ccrc/"', 'mv -t ~/.ccrc /srv/build/kit',
  'rsync -a /srv/build/kit ~/.ccrc/', 'rsync -a /srv/build/kit ${HOME}/.ccrc',
  'rm -r ~/.ccrc', 'rm -rf ~/.ccrc', 'rm -fr $HOME/.ccrc/', 'rm -R "$HOME/.ccrc"',
];
/** The same home named as a single file's destination or source, and reads of it: open. */
const F3_OPEN: readonly string[] = [
  'cp notes.md ~/.ccrc/', 'cp "$HOME/.ccrc/notes.md" /srv/work/notes.md', 'ls -la ~/.ccrc', 'cat ~/.ccrc/notes.md', "find ~/.ccrc -name '*.md'",
];

describe('review 4587 F3: a recursive copy, a move or an rsync into ~/.ccrc, and a recursive removal of it, are refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(F3_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(fire(id, command, extra), command).toMatch(ACCOUNT);
    });
    it.each(F3_OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(fire(id, command, extra), command).toBeNull();
    });
  }
});
