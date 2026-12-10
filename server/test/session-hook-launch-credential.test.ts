/**
 * Kit W4, plan Task 9: on a fleet session, nobody but the gateway's MCP process reads a launch's credential value (a hand
 * run, `ccrc run`, is the person's own session: the hook finds no fleet session there and refuses nothing). ccd writes it to
 * `~/.cc-sessions/kit/cred/<launch id>` (0600) and only that process reads it, through the client, never a session's
 * tools. The session hook's account arm refuses, on six callers (a top-level session, a coordinator and a dispatched
 * child, each on its main thread and in a subagent):
 *
 * - a Bash call naming a file under that directory, in every spelling the arm reads for its other secret paths (`~`,
 *   `$HOME`, `${HOME}`, an absolute home path, quoted, a doubled or `./` separator, a `cd` into `~` first): `ASEC`;
 * - a Read of one: `APSEC`;
 * - a read that reaches one without naming it: a glob whose components can match `kit` and `cred` (`credm`), a recursive
 *   `grep` or `rg` of `~/.cc-sessions` or `~/.cc-sessions/kit`, and a relative name, a glob or a recursive read of `.`
 *   after a `cd` into either; and the Grep tool on either directory.
 *
 * The directory's other files stay readable: a listing of `~/.cc-sessions/kit/`, the ccrc package and a launch's run
 * settings file (also rows of `fixtures/account-deny/must-allow.json`). Each refusing group goes red with its piece of the
 * hook removed (measured: see the PR's note). An accident guard, as the whole arm is.
 *
 * One piece is red for the top-level session and the coordinator only, by design (review 4677 F9): the account-mode
 * prefilter's `grep`, `rg` and Grep-tool wake. A child's deny-mode prefilter already wakes on any payload that names
 * `.cc-sessions` at all, so every row here reaches the program for a child with that piece removed, and no child row can
 * go red on it.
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
const COORD = 'project-b-calm-ridge';
const CHILD = 'project-b-quiet-basin';
/** A neutral `cwd`, so the payload's own text decides whether the prefilter wakes. */
const CWD = '/srv/work/project-a';
const ACCOUNT = /account-management act no fleet session runs/;

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-launch-cred-hook-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, COORD, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

const SUB = { agent_id: 'a0000000000000001', agent_type: 'general-purpose' };
const CALLERS: ReadonlyArray<[string, string, Record<string, unknown>]> = [
  ['a top-level session', TOP, {}], ['a top-level session\'s subagent', TOP, SUB],
  ['a coordinator', COORD, {}], ['a coordinator\'s subagent', COORD, SUB],
  ['a child', CHILD, {}], ["a child's subagent", CHILD, SUB],
];

/** The hook's PreToolUse answer for one call: the deny reason, or null. */
const fire = (id: string, tool: string, input: Record<string, unknown>, extra: Record<string, unknown>): string | null => {
  const r = spawnSync('bash', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, cwd: CWD, ...extra }),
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
const bash = (id: string, command: string, extra: Record<string, unknown>): string | null => fire(id, 'Bash', { command }, extra);

const CRED = '~/.cc-sessions/kit/cred/0123-launch';
/** The value read, printed, encoded or copied out, by its literal path (`ASEC`). */
const LITERAL_DENY: readonly string[] = [
  `cat ${CRED}`, `head -c 64 ${CRED}`, `cp ${CRED} /tmp/x`, `base64 ${CRED}`, `xxd ${CRED}`,
  'cat "$HOME/.cc-sessions/kit/cred/0123-launch"', 'head ${HOME}/.cc-sessions/kit/cred/0123-launch', 'xxd /srv/home/user-a/.cc-sessions/kit/cred/0123-launch',
  "base64 '~/.cc-sessions/kit/cred/0123-launch'", "cat ~/.cc-sessions/kit/'cred'/0123-launch", 'cat ~/.cc-sessions//kit/./cred/0123-launch',
  'cd ~ && cat .cc-sessions/kit/cred/0123-launch', 'ls ~/.cc-sessions/kit/cred/', 'cd ~/.cc-sessions/kit/cred && cat *',
  // A `find` naming the directory itself, its reading `-exec` included (review 4816 F8): any word naming it is refused.
  'find ~/.cc-sessions/kit/cred -type f -exec cat {} +',
];
/** The same value reached without its literal path: a glob, a recursive read, a relative name after a cd (`credm`, the cd rows). */
const REACH_DENY: readonly string[] = [
  'cat ~/.cc-sessions/kit/*/0123-launch', 'cat ~/.cc-sessions/kit/c*/*', 'base64 ~/.cc-sessions/*/cred/*', 'xxd ~/.cc-sessions/k?t/c?ed/0123-launch',
  'grep -r token ~/.cc-sessions/kit', 'grep -r token ~/.cc-sessions', 'rg token ~/.cc-sessions/kit/', 'grep -r token ~/.cc-sessions/kit/*',
  'cd ~/.cc-sessions/kit && cat cred/0123-launch', 'cd ~/.cc-sessions/kit && head ./cred/0123-launch', 'cd ~/.cc-sessions/kit && cp cred/0123-launch /tmp/x',
  'cd ~/.cc-sessions/kit && cat */*', 'cd ~/.cc-sessions/kit && grep -r token .',
  'cd ~/.cc-sessions && cat kit/cred/0123-launch', 'cd ~/.cc-sessions && xxd */*/0123-launch', 'cd $HOME/.cc-sessions && grep -r token .',
];
/** The directory's other files, and the registry around it: open. */
const OPEN: readonly string[] = [
  'ls ~/.cc-sessions/kit/', 'cat ~/.cc-sessions/kit/ccrc/current', 'cat ~/.cc-sessions/kit/run/s-1.settings.json', 'ls ~/.cc-sessions/kit/*',
  'cat ~/.cc-sessions/k?t/ccrc/current', 'cd ~/.cc-sessions/kit && ls', 'cd ~/.cc-sessions/kit && cat run/s-1.settings.json',
  'cd ~/.cc-sessions/kit/ccrc && grep -r x . > /tmp/out', 'cat ~/.cc-sessions/kit/credits.md', 'tail ~/.cc-sessions/swap.log',
  'grep -n cred server/src/kit/gateway.ts',
];

describe('Kit W4 Task 9: a launch\'s credential is read by no session, by its literal path', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(LITERAL_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(bash(id, command, extra), command).toMatch(ACCOUNT);
    });
  }
});

describe('Kit W4 Task 9: a Read of a launch\'s credential is refused (the Read tool)', () => {
  for (const [caller, id, extra] of CALLERS) {
    it(`${caller}: a Read of the credential file is refused`, () => {
      expect(fire(id, 'Read', { file_path: CRED }, extra)).toMatch(ACCOUNT);
      expect(fire(id, 'Read', { file_path: `${home}/.cc-sessions/kit/cred/0123-launch` }, extra)).toMatch(ACCOUNT);
    });
  }
});

describe('Kit W4 Task 9: a read that reaches the credential through a glob, a recursive read or a cd is refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(REACH_DENY)(`${caller}: \`%s\` is refused`, (command) => {
      expect(bash(id, command, extra), command).toMatch(ACCOUNT);
    });
  }
});

describe('Kit W4 Task 9: the Grep tool on the registry or the kit directory, which reads the credential under it, is refused', () => {
  for (const [caller, id, extra] of CALLERS) {
    it(`${caller}: a Grep of ~/.cc-sessions/kit and of ~/.cc-sessions is refused`, () => {
      expect(fire(id, 'Grep', { pattern: 'x', path: '~/.cc-sessions/kit' }, extra)).toMatch(ACCOUNT);
      expect(fire(id, 'Grep', { pattern: 'x', path: '~/.cc-sessions/' }, extra)).toMatch(ACCOUNT);
    });
  }
});

describe('Kit W4 Task 9: the kit directory\'s other files stay readable', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(OPEN)(`${caller}: \`%s\` stays open`, (command) => {
      expect(bash(id, command, extra), command).toBeNull();
    });
    it(`${caller}: a Read of a run settings file or the package, and a Grep of the package, stay open`, () => {
      expect(fire(id, 'Read', { file_path: '~/.cc-sessions/kit/run/s-1.settings.json' }, extra)).toBeNull();
      expect(fire(id, 'Read', { file_path: '~/.cc-sessions/kit/ccrc/current' }, extra)).toBeNull();
      expect(fire(id, 'Grep', { pattern: 'x', path: '~/.cc-sessions/kit/ccrc' }, extra)).toBeNull();
    });
  }
});
