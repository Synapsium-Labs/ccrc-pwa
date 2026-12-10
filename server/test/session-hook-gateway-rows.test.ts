/**
 * Kit W4, plan Task 11 (Review Focus 6): the box client's two credential gateway rows, `gateway tools` and `gateway call`, are
 * ccrc's own tool server's (`ccrc-mcp`), which sends the launch's credential. The session hook's gateway row refuses them on a
 * session's Bash, on six callers (a top-level session, a coordinator and a dispatched child, each on its main thread and in a
 * subagent), in the quiz row's program forms: bare, path-qualified, quoted, a `$VAR` program, with flags, after a `cd`, a tab
 * or a line continuation between the words. Every other client call, and text that only uses the word elsewhere, stays open.
 * An accident guard, not a wall: `bash -c` with an assembled string or a script file runs past it.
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
const WHY = /the credential gateway's rows are called only by ccrc's own tool server/;

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-gateway-rows-hook-');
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

/** The hook's PreToolUse answer for one Bash call: the deny reason, or null. */
const bash = (id: string, command: string, extra: Record<string, unknown>): string | null => {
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

const VERBS = ['tools', 'call --service linear --tool linear_issue --json -'] as const;
/** The client as a program, in the quiz row's forms. */
const PROGRAMS: ReadonlyArray<[string, (v: string) => string]> = [
  ['bare', (v) => `ccrc-api gateway ${v}`],
  ['path-qualified (home)', (v) => `~/.local/bin/ccrc-api gateway ${v}`],
  ['path-qualified ($HOME, quoted)', (v) => `"$HOME/.local/bin/ccrc-api" gateway ${v}`],
  ['path-qualified (absolute)', (v) => `/srv/home/user-a/.local/bin/ccrc-api gateway ${v}`],
  ['path-qualified (repository)', (v) => `./ccd/ccrc-api gateway ${v}`],
  ['double-quoted', (v) => `"ccrc-api" gateway ${v}`],
  ['single-quoted', (v) => `'ccrc-api' gateway ${v}`],
  ['the rebrand name', (v) => `overlord-api gateway ${v}`],
  ['a $VAR program', (v) => `API=~/.local/bin/ccrc-api; $API gateway ${v}`],
  ['a ${VAR} program', (v) => `\${CLIENT} gateway ${v}`],
  ['a "$VAR" program', (v) => `"$API" gateway ${v}`],
  ['with flags', (v) => `ccrc-api --x gateway ${v}`],
  ['after a cd', (v) => `cd work && ccrc-api gateway ${v}`],
  ['piped input', (v) => `echo '{"id":"ABC-1"}' | ccrc-api gateway ${v}`],
  ['a tab before the verb', (v) => `ccrc-api gateway\t${v}`],
  ['a tab before gateway', (v) => `ccrc-api\tgateway ${v}`],
  ['a line continuation', (v) => `ccrc-api gateway \\\n${v}`],
  ['a quoted group word', (v) => `ccrc-api "gateway" ${v}`],
];

describe('the gateway row refuses the client\'s gateway rows on every session\'s Bash', () => {
  for (const [caller, id, extra] of CALLERS) {
    for (const verb of VERBS) {
      it.each(PROGRAMS)(`${caller}: ${verb.split(' ')[0]}, %s`, (_n, build) => {
        const why = bash(id, build(verb), extra);
        expect(why, build(verb)).not.toBeNull();
        expect(why).toMatch(WHY);
      });
    }
  }
});

describe('the gateway row leaves every other call open', () => {
  const OPEN: readonly string[] = [
    'ccrc-api whoami', '~/.local/bin/ccrc-api mail inbox', 'ccrc-api linear issue ABC-12', 'ccrc-api quiz live',
    'ccrc-api kit route --role plain --project project-a', 'grep -n gateway server/src/kit/gatewayRoutes.ts',
    'cat docs/superpowers/programs/kit/w4-gateway.md', 'git log --oneline -- server/src/kit/gatewayRoutes.ts',
    './node_modules/.bin/vitest run test/gateway-routes.test.ts', 'echo the gateway is shadow', 'ccrc-api gateways tools',
    'node ccd/kit/ccrc-mcp.mjs', 'ls ~/.cc-sessions/kit/',
  ];
  for (const [caller, id, extra] of CALLERS) {
    it.each(OPEN)(`${caller}: %s`, (command) => {
      expect(bash(id, command, extra), command).toBeNull();
    });
  }
});
