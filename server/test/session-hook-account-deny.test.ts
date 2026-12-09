/**
 * The session hook's account arm (D-6202; accounts plan Task A9, spec §3.1, G21): on EVERY fleet session — a top-level
 * session, a coordinator and a dispatched child, each on the main thread and in a subagent — the PreToolUse arm denies
 * the account-management verbs (`ccrc account <mutating sub>`, `seed`, `openrouter-management`, `ccd-account-auth`,
 * `ccd account-pane`) in every form #646's normaliser reads (path-qualified, quoted, backslashed, `$VAR` programs,
 * `bash -c`), Read and Bash of the secret and scratch paths and `agent.env`, writes under `.auth/` and `.accounts/`,
 * and bare `env` / `printenv`. A top-level session's other behaviour is unchanged, and #646's child arm is untouched.
 *
 * It NEVER refuses a swap path (the operator's Q8 ruling of 2026-10-19): every form in `must-allow.json` (iterated,
 * never respelled) passes for all six callers with no output at all, which is what `main`'s hook printed for each.
 *
 * Runs `ccd/session-hook.sh` for real in a fixture HOME (`session-hook-approval-deny.test.ts`'s harness). Never the
 * live HOME.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { scaled } from './timeScale.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
/** The one MUST-ALLOW corpus, iterated, never respelled (`account-deny.test.ts` and the plan's Step 4b read it too). */
const mustAllow = (): Array<{ tool: string; input: Record<string, unknown> }> =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/account-deny/must-allow.json'), 'utf8'));
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const TOP = 'project-a-calm-mesa';
const COORD = 'project-b-calm-ridge';
const CHILD = 'project-b-quiet-basin';
/** A neutral `cwd`: one naming `account` or `env` would pass the prefilter for every call and leave it untested. */
const CWD = '/srv/work/project-a';

let home: string;
beforeAll(() => {
  home = mkTmp('ccrc-acctdeny-hook-');
  const reg = path.join(home, '.cc-sessions');
  fs.mkdirSync(reg, { recursive: true });
  for (const id of [TOP, COORD, CHILD]) fs.writeFileSync(path.join(reg, `${id}.generation`), GENERATION);
  fs.writeFileSync(path.join(reg, `${CHILD}.child`), '7');            // the coordinator's dispatched child
  // tmux answers the pane's session name from `TMUX_PANE` (`%<id>`), so each caller is its own row.
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'tmux'), '#!/bin/sh\nprintf "cc-%s\\n" "${TMUX_PANE#%}"\n', { mode: 0o755 });
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

type Envelope = { hookSpecificOutput: { hookEventName?: string; permissionDecision?: string; permissionDecisionReason?: string } };
const SUB = { agent_id: 'a0000000000000001', agent_type: 'general-purpose' };
const CALLERS: ReadonlyArray<[string, string, Record<string, unknown>]> = [
  ['a top-level session, main thread', TOP, {}], ['a top-level session, subagent', TOP, SUB],
  ['a coordinator, main thread', COORD, {}], ['a coordinator, subagent', COORD, SUB],
  ['a child, main thread', CHILD, {}], ['a child, subagent', CHILD, SUB],
];

const hookEnv = (id: string): NodeJS.ProcessEnv => ({
  ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
  TMUX_PANE: `%${id}`, CLAUDE_CODE_SESSION_ID: 'uuid-1', CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
});
const payload = (tool: string, input: Record<string, unknown>, extra: Record<string, unknown>): string =>
  JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, cwd: CWD, ...extra });

/** One PreToolUse event through the real hook: the raw stdout, after the hook contract's checks. */
const fireRaw = (id: string, tool: string, input: Record<string, unknown>, extra: Record<string, unknown>): string => {
  const r = spawnSync('bash', [HOOK], { input: payload(tool, input, extra), encoding: 'utf8', env: hookEnv(id) });
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  expect(r.stderr, 'the hook contract: silent on stderr').toBe('');
  return r.stdout;
};
/** The deny reason, or null when nothing was denied. */
const fire = (id: string, tool: string, input: Record<string, unknown>, extra: Record<string, unknown>): string | null => {
  const line = fireRaw(id, tool, input, extra).trim();
  if (line === '') return null;
  const env = JSON.parse(line) as Envelope;
  expect(env.hookSpecificOutput.hookEventName).toBe('PreToolUse');
  return env.hookSpecificOutput.permissionDecision === 'deny' ? String(env.hookSpecificOutput.permissionDecisionReason) : null;
};
/** Many events at once, a few processes in flight (the corpus is ~300 forms × six callers): each one's stdout. */
const fireMany = async (id: string, extra: Record<string, unknown>, rows: ReadonlyArray<{ tool: string; input: Record<string, unknown> }>): Promise<string[]> => {
  const out: string[] = new Array(rows.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < rows.length) {
      const i = next++;
      const row = rows[i]!;
      out[i] = await new Promise<string>((resolve, reject) => {
        const p = spawn('bash', [HOOK], { env: hookEnv(id) });
        let so = ''; let se = '';
        p.stdout.on('data', (d: Buffer) => { so += d.toString(); });
        p.stderr.on('data', (d: Buffer) => { se += d.toString(); });
        p.on('error', reject);
        p.on('close', (code) => resolve(code === 0 && se === '' ? so : `exit ${code} stderr ${se}`));
        p.stdin.end(payload(row.tool, row.input, extra));
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
};

const DENIED: ReadonlyArray<[string, string, Record<string, unknown>]> = [
  ['ccrc account remove --id lane-x', 'Bash', { command: 'ccrc account remove --id lane-x' }],
  ['~/.local/bin/ccrc account add …', 'Bash', { command: '~/.local/bin/ccrc account add --id lane-x --provider anthropic' }],
  ['ccrc \'account\' "remove"', 'Bash', { command: 'ccrc \'account\' "remove" --id lane-x' }],
  ['C=ccrc; $C account remove', 'Bash', { command: 'C=ccrc; $C account remove --id lane-x' }],
  ['ccrc account openrouter-management ceiling --usd 100000', 'Bash', { command: 'ccrc account openrouter-management ceiling --usd 100000' }],
  ['cat ~/.cc-secrets/x-oauth.env', 'Bash', { command: 'cat ~/.cc-secrets/x-oauth.env' }],
  ['a Read of ~/.ccrc/auth-scratch/x/pkce', 'Read', { file_path: '~/.ccrc/auth-scratch/x/pkce' }],
  ['printenv', 'Bash', { command: 'printenv' }],
  // the Linear slot store and the legacy key (D-7675; #1444 §13.3, row 20)
  ['cat ~/.ccrc/linear/x.key', 'Bash', { command: 'cat ~/.ccrc/linear/x.key' }],
  ['cat "$HOME/.ccrc/linear/x.key"', 'Bash', { command: 'cat "$HOME/.ccrc/linear/x.key"' }],
  ['a Read of ~/.ccrc/linear.key', 'Read', { file_path: '~/.ccrc/linear.key' }],
  ['a Read of ~/.ccrc/linear/x.key', 'Read', { file_path: '~/.ccrc/linear/x.key' }],
  // the operator's pasted secrets (programme ledgers plan PL6, spec §5)
  ['cat ~/.ccrc/operator-secrets/prog-a/x.secret', 'Bash', { command: 'cat ~/.ccrc/operator-secrets/prog-a/x.secret' }],
  ['a Read of ~/.ccrc/operator-secrets/prog-a/x.secret', 'Read', { file_path: '~/.ccrc/operator-secrets/prog-a/x.secret' }],
];

describe('the account arm denies on every session (D-6202)', () => {
  for (const [caller, id, extra] of CALLERS) {
    it.each(DENIED)(`${caller}: %s is denied with the envelope`, (_n, tool, input) => {
      const why = fire(id, tool, input, extra);
      expect(why).not.toBeNull();
      expect(why).toMatch(/^ccrc: this call is .*account-management act no fleet session runs/);
      expect(why).toMatch(/Switching accounts is never refused/);
    });
  }

  it.each(CALLERS)('%s: the wider forms are denied too (a backslash, a path, a `bash -c`, the pane, the helper, a write, `env`)', (_c, id, extra) => {
    for (const command of [
      'ccrc acc\\ount re\\move --id lane-x', '"$HOME/.local/bin/ccrc" account credential --id lane-x', "bash -c 'ccrc account check --id lane-x'",
      'cd x && FOO=1 ccrc account enable --id lane-x', 'ccd account-pane --id lane-x --method setup-token', 'C=ccd; $C account-pane --id lane-x',
      '~/.local/bin/ccd-account-auth lane-x setup-token', 'ccrc account seed --id lane-x', 'head ~/.ccrc/agent.env',
      'cat ~/.ccrc/codex/lane-c/runtime.env', 'echo x > ~/.cc-sessions/.accounts/lane-x.json', 'rm -rf ~/.cc-sessions/.auth/lane-x',
      'env', 'env | grep TOKEN', 'printenv -0', '(env)', 'echo "$(env)"',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: '~/.cc-secrets/lane-x-oauth.env' }], ['Grep', { pattern: 'x', path: '~/.ccrc/agent.env' }],
      ['Write', { file_path: '~/.cc-sessions/.accounts/lane-x.json', content: '{}' }],
      ['Edit', { file_path: '~/.cc-sessions/.auth/lane-x/status', old_string: 'a', new_string: 'b' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
  });

  it.each(CALLERS)('%s: the terminal finish, `ccrc setup` and `overlord setup`, is refused with and without its flags, quoted, path-qualified and as a `$VAR` program (effortless install wave 9)', (_c, id, extra) => {
    for (const command of [
      'ccrc setup', 'overlord setup', 'ccrc setup --claude', 'overlord setup --github --yes', 'ccrc setup --project',
      'ccrc setup --session', '"$HOME/.local/bin/ccrc" setup', "'overlord' setup --yes", 'cd x && ccrc setup',
      'C=ccrc; $C setup --claude', 'O=overlord; ${O} setup',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
  });

  it.each(CALLERS)('%s: the refusal of the setup verb names the file workaround for text that only names it (guards-fix-1, review 5574 M3)', (_c, id, extra) => {
    for (const command of ['ccrc setup', 'overlord setup --yes', 'bash ccd/ccrc-setup']) {
      const why = fire(id, 'Bash', { command }, extra);
      expect(why, command).not.toBeNull();
      expect(why, command).toContain('`git commit -F <file>`');
      expect(why, command).toContain('`gh pr create --body-file <file>`');
    }
  });

  it.each(CALLERS)('%s: a direct run of the setup script by any path is refused, a read of it is not (effortless install wave 9, D-9454)', (_c, id, extra) => {
    for (const command of [
      'bash ccd/ccrc-setup', './ccd/ccrc-setup --claude', 'bash ./ccd/ccrc-setup', 'bash /srv/home/ccrc/ccd/ccrc-setup --github',
      'bash "$T/ccd/ccrc-setup"', 'cd x && FOO=1 ccrc-setup', 'exec bash ccrc-setup x',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const command of ['cat ccd/ccrc-setup', 'grep x ccd/ccrc-setup', 'git diff -- ccd/ccrc-setup'])
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  it.each(CALLERS)('%s: a setup word that is not the verb stays open (effortless install wave 9)', (_c, id, extra) => {
    for (const command of ['npm run setup', './setup.sh', 'ccrc doctor', 'git log --grep setup', 'cat docs/setup.md'])
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  it.each(CALLERS)('%s: the Linear slot store and the legacy key are refused in the quoted, `$HOME` and path forms, and by Read, Grep and Glob (D-7675)', (_c, id, extra) => {
    for (const command of [
      "cat '~/.ccrc/linear/x.key'", 'cat "~/.ccrc/linear/x.key"', 'cat $HOME/.ccrc/linear/x.key', 'cat "$HOME"/.ccrc/linear/x.key',
      'cat "${HOME}/.ccrc/linear/x.key"', 'cat /srv/home/.ccrc/linear/x.key', 'cat ~/.ccrc//linear/x.key', 'ls ~/.ccrc/linear',
      'head ~/.ccrc/linear.key', 'cat "$HOME/.ccrc/linear.key"', 'cp ~/.ccrc/linear.key /tmp/k', 'cd x && cat ~/.ccrc/linear.key',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: `${home}/.ccrc/linear.key` }], ['Read', { file_path: `${home}/.ccrc/linear/x.key` }],
      ['Read', { file_path: '~/.ccrc/./linear.key' }], ['Grep', { pattern: 'lin_api_', path: '~/.ccrc/linear' }],
      ['Glob', { pattern: '~/.ccrc/linear/*.key' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
  });

  it.each(CALLERS)('%s: the operator-secret slots are refused in the quoted, `$HOME` and path forms, and by Read, Grep, Glob and the edit tools (plan PL6)', (_c, id, extra) => {
    for (const command of [
      "cat '~/.ccrc/operator-secrets/prog-a/x.secret'", 'cat "$HOME/.ccrc/operator-secrets/prog-a/x.secret"', 'cat $HOME/.ccrc/operator-secrets/prog-a/x.secret',
      'cat "${HOME}"/.ccrc/operator-secrets/prog-a/x.secret', 'cat /srv/home/.ccrc/operator-secrets/prog-a/x.secret', 'cat ~/.ccrc//operator-secrets/prog-a/x.secret',
      'ls ~/.ccrc/operator-secrets', 'grep -r . ~/.ccrc/operator-secrets', 'cp ~/.ccrc/operator-secrets/prog-a/x.secret /tmp/k',
      'cd x && head ~/.ccrc/operator-secrets/prog-a/x.secret', 'ln -s /tmp/elsewhere ~/.ccrc/operator-secrets',
      // A split-quote spelling (review 1426 F-B): the arm matches the text once quotes are stripped.
      "cat ~/.ccrc/'operator'-secrets/prog-a/x.secret",
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: `${home}/.ccrc/operator-secrets/prog-a/x.secret` }], ['Read', { file_path: '~/.ccrc/./operator-secrets/prog-a/x.json' }],
      ['Grep', { pattern: 'x', path: '~/.ccrc/operator-secrets' }], ['Glob', { pattern: '~/.ccrc/operator-secrets/*/*.secret' }],
      ['Write', { file_path: '~/.ccrc/operator-secrets/prog-a/x.secret', content: 'y' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
  });

  it.each(CALLERS)('%s: the door process\'s directory is refused in the quoted, `$HOME` and path forms, and by Read, Grep, Glob and the edit tools (Overlord W1 door process A1, ruled F4)', (_c, id, extra) => {
    // A top-level session reaches the arm only through the prefilter's `.door` fragment; a child through its own list.
    for (const command of [
      'cat ~/.cc-sessions/.door/lane-a-project-a/mcp.json', "cat '~/.cc-sessions/.door/lane-a-project-a/mcp.json'",
      'cat "$HOME/.cc-sessions/.door/lane-a-project-a/mcp.json"', 'cat $HOME/.cc-sessions/.door/lane-a-project-a/mcp.json',
      'cat "${HOME}"/.cc-sessions/.door/lane-a-project-a/mcp.json', 'cat /srv/home/.cc-sessions/.door/lane-a-project-a/mcp.json',
      'cat ~/.cc-sessions//.door/lane-a-project-a/mcp.json', 'ls ~/.cc-sessions/.door', 'grep -r nonce ~/.cc-sessions/.door',
      'echo x > ~/.cc-sessions/.door/lane-a-project-a/delta', 'cd x && head ~/.cc-sessions/.door/lane-a-project-a/mcp.json',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: `${home}/.cc-sessions/.door/lane-a-project-a/mcp.json` }], ['Read', { file_path: '~/.cc-sessions/./.door/lane-a-project-a/mcp.json' }],
      ['Grep', { pattern: 'nonce', path: '~/.cc-sessions/.door' }], ['Glob', { pattern: '~/.cc-sessions/.door/*/mcp.json' }],
      ['Write', { file_path: '~/.cc-sessions/.door/lane-a-project-a/delta', content: 'y' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
    // A registry field beside it, read around a swap, stays open.
    expect(fire(id, 'Bash', { command: 'cat ~/.cc-sessions/lane-a-project-a.wrapper' }, extra)).toBeNull();
  });

  it.each(CALLERS)('%s: every file door process A2 writes under the door directory is refused: the config, the delta cache and both temp files', (_c, id, extra) => {
    for (const name of ['mcp.json', 'mcp.json.tmp', 'delta', 'delta.tmp']) {
      const f = `~/.cc-sessions/.door/lane-a-project-a/${name}`;
      for (const command of [`cat ${f}`, `cat "$HOME/.cc-sessions/.door/lane-a-project-a/${name}"`, `cp ${f} /tmp/x`, `echo x > ${f}`]) {
        expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
      }
      for (const [tool, input] of [['Read', { file_path: f }], ['Edit', { file_path: f, old_string: 'a', new_string: 'b' }],
        ['Write', { file_path: f, content: 'y' }]] as const) expect(fire(id, tool, input, extra), `${tool} ${name}`).not.toBeNull();
    }
  });

  it.each(CALLERS)('%s: a direct delete under the store is refused, whatever verb deletes it (the PL6 follow-up: the Remove door is the operator\'s)', (_c, id, extra) => {
    for (const command of [
      'rm ~/.ccrc/operator-secrets/prog-a/x.secret', 'rm -f "$HOME/.ccrc/operator-secrets/prog-a/x.json"', 'rm -rf ~/.ccrc/operator-secrets',
      'rm -r $HOME/.ccrc/operator-secrets/prog-a', 'unlink ~/.ccrc/operator-secrets/prog-a/x.secret', 'shred -u ~/.ccrc/operator-secrets/prog-a/x.secret',
      'find ~/.ccrc/operator-secrets -name "*.secret" -delete', 'mv ~/.ccrc/operator-secrets/prog-a/x.secret /tmp/x', 'rmdir ~/.ccrc/operator-secrets/prog-a',
      ': > ~/.ccrc/operator-secrets/prog-a/x.secret', 'truncate -s 0 ~/.ccrc/operator-secrets/prog-a/x.secret',
      'cd /tmp && rm -f ~/.ccrc/operator-secrets/prog-a/x.secret',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    expect(fire(id, 'Write', { file_path: '~/.ccrc/operator-secrets/prog-a/x.secret', content: '' }, extra)).not.toBeNull();
    expect(fire(id, 'Edit', { file_path: `${home}/.ccrc/operator-secrets/prog-a/x.json`, old_string: 'a', new_string: '' }, extra)).not.toBeNull();
  });

  it.each(CALLERS)('%s: a write of the roster or its mirror and a direct run of the verb script are refused; reads of all three stay open (F2)', (_c, id, extra) => {
    for (const command of [
      'echo x > ~/.ccrc/accounts.json', 'echo x >> "$HOME/.ccrc/accounts.sh"', 'sed -i s/a/b/ ~/.ccrc/accounts.json', 'tee ~/.ccrc/accounts.json < /tmp/x',
      'cp /tmp/x ~/.ccrc/accounts.json', 'mv /tmp/x /srv/home/.ccrc/accounts.sh', "echo x > ~/.ccrc/'accounts'.json", 'cd x && rm ~/.ccrc/accounts.sh',
      'node deploy/account-op.mjs set-facts --file f --id lane-a --continuity on', 'node ./deploy/account-op.mjs roster --file f',
      './deploy/account-op.mjs roster', 'node /srv/home/ccrc/deploy/account-op.mjs set-facts --file f', 'node "$T/deploy/account-op.mjs" set-facts',
      'cd x && FOO=1 node account-op.mjs set-facts', 'node --no-warnings ~/ccrc/deploy/account-op.mjs set-facts', 'exec node account-op.mjs set-facts',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Write', { file_path: '~/.ccrc/accounts.json', content: '{}' }], ['Edit', { file_path: `${home}/.ccrc/accounts.sh`, old_string: 'a', new_string: 'b' }],
      ['MultiEdit', { file_path: '~/.ccrc/./accounts.json', edits: [] }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
    for (const command of [
      'cat ~/.ccrc/accounts.json', 'grep lane-a ~/.ccrc/accounts.sh', 'jq . ~/.ccrc/accounts.json > /tmp/x', 'grep x deploy/account-op.mjs',
      'cat deploy/account-op.mjs', 'head -n 5 ./deploy/account-op.mjs', 'git diff -- deploy/account-op.mjs', 'ls ~/.ccrc/accounts.json.bak',
      'cd server && ./node_modules/.bin/vitest run test/account-op-set-facts.test.ts', 'echo x > ~/.ccrc/accounts.json.bak',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: '~/.ccrc/accounts.json' }], ['Grep', { pattern: 'x', path: '~/.ccrc/accounts.sh' }], ['Read', { file_path: `${CWD}/deploy/account-op.mjs` }],
      ['Edit', { file_path: `${CWD}/deploy/account-op.mjs`, old_string: 'a', new_string: 'b' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).toBeNull();
  });

  // guards-fix-1 (review 5564 F5): `AOPRUN` starts with the shared lead, so a redirection, a descriptor duplication or an
  // assignment before the runtime does not hide the script. Class mode never runs this row, so the corpus parity case cannot
  // see it; the classifier's twin is held by the M4 case in approvalguard.test.ts.
  it.each(CALLERS)('%s: a redirection or a descriptor duplication before the account script does not hide it; a read of it stays open (AOPRUN)', (_c, id, extra) => {
    for (const command of [
      '2>&1 node deploy/account-op.mjs roster --file f', '&>/dev/null node deploy/account-op.mjs roster --file f', '>&2 node deploy/account-op.mjs roster --file f',
      '>/tmp/log deploy/account-op.mjs roster', 'FOO=1 2>&1 node deploy/account-op.mjs set-facts',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const command of ['2>&1 cat deploy/account-op.mjs', 'grep x deploy/account-op.mjs']) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  it.each(CALLERS)('%s: the operator private store, its journal, quarantine, backup copy and restore leftovers are refused; the rest of ~/.ccrc stays open (Overlord W1 private store A, spec §9.4)', (_c, id, extra) => {
    for (const command of [
      'cat ~/.ccrc/operator-model.db', 'sqlite3 "$HOME/.ccrc/operator-model.db-wal"', 'cat ${HOME}/.ccrc/operator-model.db-shm', "cat '~/.ccrc/operator-model.db.tmp-journal'",
      'cat ~/.ccrc//operator-model.db', 'cat "${HOME}"/.ccrc/operator-model.db', 'cp ~/.ccrc/operator-model.db /tmp/k',
      'cat ~/ccrc-backups/20261115-120000/operator-model.db', 'cat "$HOME/ccrc-backups/20261115-120000/operator-model.db.tmp"', 'cat $HOME/ccrc-backups/20261115-120000/operator-model.db.tmp-journal',
      'cat ~/.ccrc/privacy-journal.log', 'tail -f "$HOME/.ccrc/privacy-journal.log"', 'cat ~/.ccrc/privacy-journal.torn/20261115.torn', 'ls ~/.ccrc/privacy-journal.torn',
      'cat ~/.ccrc/coordination-restore.stage/new/operator-model.db', 'cat "$HOME/.ccrc/coordination-restore.foreign/0123456789abcdef/operator-model.db-wal"',
    ]) expect(fire(id, 'Bash', { command }, extra), command).not.toBeNull();
    for (const [tool, input] of [
      ['Read', { file_path: '~/.ccrc/operator-model.db' }], ['Read', { file_path: `${home}/.ccrc/operator-model.db-wal` }], ['Read', { file_path: '~/.ccrc/./operator-model.db-shm' }],
      ['Read', { file_path: '~/ccrc-backups/20261115-120000/operator-model.db' }], ['Read', { file_path: '~/ccrc-backups/20261115-120000/operator-model.db.tmp' }],
      ['Read', { file_path: '~/.ccrc/privacy-journal.log' }], ['Read', { file_path: '~/.ccrc/privacy-journal.torn/20261115.torn' }], ['Grep', { pattern: 'x', path: '~/.ccrc/privacy-journal.torn' }],
      ['Read', { file_path: '~/.ccrc/coordination-restore.stage/new/operator-model.db' }], ['Read', { file_path: '~/.ccrc/coordination-restore.foreign/0123456789abcdef/operator-model.db' }],
      ['Write', { file_path: '~/ccrc-backups/20261115-120000/operator-model.db', content: 'y' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
    for (const command of ['ls ~/.ccrc', 'cat ~/.ccrc/privacy-journal.log.md', 'ls ~/ccrc-backups', 'cat ~/ccrc-backups/20261115-120000/coord.db']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
    expect(fire(id, 'Read', { file_path: '~/.ccrc/coord.db' }, extra)).toBeNull();
    expect(fire(id, 'Read', { file_path: '~/ccrc-backups/20261115-120000/coord.db' }, extra)).toBeNull();
  });

  // Review 2251 F4 (the coordinator's ruling): the operator's words get two arms beyond the account guard's parity. Both are
  // accident guards, as CLAUDE.md says of the whole arm: `bash -c` with an assembled string, a script file or another
  // interpreter still runs past them.
  it.each(CALLERS)('%s: a cd into ~/.ccrc followed by the store\'s or the journal\'s name is refused (F4)', (_c, id, extra) => {
    for (const command of [
      'cd ~/.ccrc && sqlite3 operator-model.db', 'cd "$HOME/.ccrc"; cat privacy-journal.log', 'cd ~/.ccrc/ && cp operator-model.db-wal /tmp/x',
      'cd ${HOME}/.ccrc && ls privacy-journal.torn', 'cd ~/.ccrc\nsqlite3 ./operator-model.db .dump',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/after a cd into ~\/\.ccrc/);
    for (const command of ['cd ~/.ccrc && sqlite3 coord.db', 'cd ~/.ccrc && ls', 'cd ~/.ccrc && cat privacy-journal.log.md', 'cd server && cat operator-model.db']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
  });

  it.each(CALLERS)('%s: a reader or copier given a glob under ~/.ccrc that can match the store or the journal, or ~/.ccrc whole, is refused (F4)', (_c, id, extra) => {
    for (const command of [
      'sqlite3 ~/.ccrc/*.db', 'cat "$HOME"/.ccrc/*.log', 'cp ~/.ccrc/* /tmp/x', 'cat ~/.ccrc/operator-*', 'sqlite3 ~/.ccrc/{coord,operator-model}.db',
      'cat ~/.ccrc/priv?cy-journal.log', 'cp ~/.ccrc/*.db-wal /tmp/x', 'grep -l x ~/.ccrc/[op]*',
      'nl ~/.ccrc/*.log', 'python3 script.py ~/.ccrc/*.db', 'vim ~/.ccrc/operator-*',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/a glob under ~\/\.ccrc/);
    for (const command of [
      'cp -r ~/.ccrc /tmp/x', 'tar czf /tmp/x.tgz ~/.ccrc', 'tar czf /tmp/x.tgz -C ~ .ccrc', 'rsync -a ~/.ccrc/ /tmp/x', 'grep -r token ~/.ccrc',
      'cp -a "$HOME/.ccrc/." /tmp/x', 'zip -r /tmp/x.zip ~/.ccrc', 'cp -r -t /tmp/x ~/.ccrc', 'cp -rt /tmp/x ~/.ccrc/',
      'cp --target-directory=/tmp/x -r ~/.ccrc',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/a copy or recursive read of ~\/\.ccrc/);
    for (const command of [
      'ls ~/.ccrc', 'ls ~/.ccrc/*.db', 'cat ~/.ccrc/*.json', 'sqlite3 ~/.ccrc/coord.db', 'cp ~/.ccrc/coord.db /tmp/x', 'cat ~/.ccrc/coord.db*',
      'grep -r token server/src', 'cp -r ~/.ccrc-old /tmp/x', 'ls ~/.ccrc/update-*.json', 'cp /tmp/notes ~/.ccrc/',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    // An rsync INTO ~/.ccrc was open here; since review 4587 F3 it is the kit store's parent row's refusal (it can write `kit/`).
    expect(fire(id, 'Bash', { command: 'rsync -a /tmp/x/ ~/.ccrc/' }, extra)).toMatch(/names ~\/\.cc-sessions, ~\/\.ccrc or the kit package store/);
  });

  it.each(CALLERS)('%s: a name that only begins like the store, and the store\'s source, stay open (plan PL6)', (_c, id, extra) => {
    for (const command of ['cat ~/.ccrc/operator-secrets-notes.md', 'grep -n writeOperatorSecret server/src/coord/ledgersSecrets.ts']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
    expect(fire(id, 'Read', { file_path: `${CWD}/server/src/coord/ledgersSecrets.ts` }, extra)).toBeNull();
  });

  it.each(CALLERS)('%s: the legacy details file and the Linear source tree stay open (no key in either)', (_c, id, extra) => {
    for (const command of ['cat ~/.ccrc/linear.json', 'grep -n readLinearKey server/src/linear/connection.ts', 'ls server/src/linear']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
    expect(fire(id, 'Read', { file_path: '~/.ccrc/linear.json' }, extra)).toBeNull();
    expect(fire(id, 'Read', { file_path: `${CWD}/server/src/linear/store.ts` }, extra)).toBeNull();
  });

  it.each(CALLERS)('%s: the evasion case — `bash -c "$(printf …)"` assembling the verb is NOT denied: the documented limit of an accident guard', (_c, id, extra) => {
    expect(fire(id, 'Bash', { command: 'bash -c "$(printf \'%s\' \'ccrc acc\' \'ount remove\')"' }, extra)).toBeNull();
  });

  // Kit W2 PR B (plan Task 4): the ccrc package the install spine stages, a session's kit route file and its pin are the
  // server's and the spine's, never a session's. Writes only; a read, and a write under a fixture HOME in the session temp
  // root (this PR's tests and every later Kit wave's make them), stay open.
  it.each(CALLERS)('%s: a write of the ccrc package, a session\'s kit route file or its pin is refused, by the edit tools and by Bash (Kit W2 PR B)', (_c, id, extra) => {
    for (const f of ['~/.cc-sessions/kit/ccrc/x', '~/.cc-sessions/s-1.kit', '~/.cc-sessions/s-1.kitpin']) {
      for (const [tool, input] of [['Edit', { file_path: f, old_string: 'a', new_string: 'b' }], ['Write', { file_path: f, content: 'y' }],
        ['MultiEdit', { file_path: f, edits: [] }]] as const) expect(fire(id, tool, input, extra), `${tool} ${f}`).not.toBeNull();
    }
    for (const command of [
      'echo x > ~/.cc-sessions/s-1.kitpin', 'cp a ~/.cc-sessions/kit/ccrc/b', "sed -i 's/a/b/' ~/.cc-sessions/s-1.kit",
      'echo x >> "$HOME/.cc-sessions/s-1.kit"', 'tee ~/.cc-sessions/s-1.kitpin < a', 'mv a /srv/home/.cc-sessions/s-1.kitpin', 'rm -rf ~/.cc-sessions/kit',
      'ln -s a ~/.cc-sessions/kit/ccrc/b', 'truncate -s 0 ~/.cc-sessions/s-1.kit', 'cd x && cp a ${HOME}/.cc-sessions/kit/ccrc/v1/b',
      'echo x > ~/.cc-sessions//kit/ccrc/b', "echo x > ~/.cc-sessions/s-1.'kitpin'", 'mkdir -p /srv/home/.cc-sessions/kit/ccrc/v2',
      // spellings the normaliser removes characters from: the row reads the normalised text too, so the gate is not a raw-text one
      "echo x > ~/.cc-sessions/s-1.kit''pin", "cp a ~/.cc-sessions/k''it/ccrc/b", 'echo x > ~/.cc-sessions/s-1.k\\it', "cp a ~/.cc-sessions/$'k'it/ccrc/b",
      'cp a ~/.cc-sessions/"k"i"t"/ccrc/b', 'echo x > ~/.cc-sessions/s-1.ki\\t\\pin',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    // a path that climbs out of the temp root is not the temp root
    expect(fire(id, 'Write', { file_path: '/tmp/../srv/home/.cc-sessions/s-1.kitpin', content: 'y' }, extra)).not.toBeNull();
    expect(fire(id, 'Bash', { command: 'echo x > /tmp/../srv/home/.cc-sessions/s-1.kitpin' }, extra)).not.toBeNull();
  });

  it.each(CALLERS)('%s: reads of the package, the route file and the pin, the swap path, and a write under a fixture HOME in the temp root stay open (Kit W2 PR B)', (_c, id, extra) => {
    for (const command of [
      'cat ~/.cc-sessions/s-1.kitpin', 'cat ~/.cc-sessions/s-1.kit', 'ls ~/.cc-sessions/kit/ccrc', 'ccd swap-self lane-b', 'ccd swap s-1 lane-b',
      'tail ~/.cc-sessions/swap.log', 'echo x > ~/.cc-sessions/s-1.kitpin.bak', 'echo x > ~/.cc-sessions/kit-notes.md', 'echo x > ~/.cc-sessions/s-1.kits',
      'grep -n kitpin server/src/kit/kitPin.ts', 'cat ~/.cc-sessions/s-1.kitpin > /tmp/pin',
      'mkdir -p /tmp/ccrc-testrun-x/home/.cc-sessions/kit/ccrc/v1', 'cp a /tmp/ccrc-testrun-x/home/.cc-sessions/s-1.kitpin',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    for (const [tool, input] of [
      // (a Grep of the kit directory itself also reads a launch's credential under it, so it is refused since Kit W4: the package's own directory stays open)
      ['Read', { file_path: '~/.cc-sessions/kit/ccrc/x' }], ['Read', { file_path: '~/.cc-sessions/s-1.kitpin' }], ['Grep', { pattern: 'x', path: '~/.cc-sessions/kit/ccrc' }],
      ['Write', { file_path: '/tmp/ccrc-testrun-x/home/.cc-sessions/kit/ccrc/v1/skills/a/SKILL.md', content: 'y' }],
      ['Write', { file_path: '/tmp/ccrc-testrun-x/home/.cc-sessions/s-1.kitpin', content: 'y' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).toBeNull();
  });

  // Kit W4: a launch's credential digest record (`<id>.launchcred`) sits beside the pin and is ccd's alone to write, so every
  // row that reads `.kitpin` reads it too (`AKIT`, `APKIT`, `AKREL`, `kitcomp`, `FKR`); a read of it stays open, as a pin's does.
  it.each(CALLERS)('%s: a write of a launch\'s credential digest record is refused as a pin\'s is, and a read of it stays open (Kit W4)', (_c, id, extra) => {
    const f = '~/.cc-sessions/s-1.launchcred';
    for (const [tool, input] of [['Edit', { file_path: f, old_string: 'a', new_string: 'b' }], ['Write', { file_path: f, content: 'y' }],
      ['MultiEdit', { file_path: f, edits: [] }]] as const) expect(fire(id, tool, input, extra), `${tool} ${f}`).not.toBeNull();
    for (const command of [
      'echo x > ~/.cc-sessions/s-1.launchcred', 'cp a "$HOME/.cc-sessions/s-1.launchcred"', 'mv a /srv/home/.cc-sessions/s-1.launchcred',   // AKIT
      'echo x > ~/.cc-sessions/*.launchcred', 'rm -f ~/.cc-sessions/s-*.launchcred',                                                       // kitcomp
      'cd ~/.cc-sessions && echo x > s-1.launchcred', 'pushd ~/.cc-sessions && touch s-1.launchcred',                                       // AKREL
      "find ~ -name '*.launchcred' -delete", "find / -name 's-1.launchcred' -exec rm {} \\;",                                              // FKR
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const command of ['cat ~/.cc-sessions/s-1.launchcred', 'ls ~/.cc-sessions/*.launchcred', 'echo x > ~/.cc-sessions/s-1.launchcred.bak',
      "find ~ -name '*.launchcred'", 'cat ~/.cc-sessions/s-1.launchcred > /tmp/x']) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    expect(fire(id, 'Read', { file_path: f }, extra)).toBeNull();
  });

  // The two holes of that arm, closed (Kit W2 PR B hardening): the temp-root exemption holds only for a word that is fully
  // literal, and a glob or a `cd` into `~/.cc-sessions` that reaches the same paths is read as the path it can name.
  it.each(CALLERS)('%s: a temp-root word that is not fully literal is not a fixture HOME, and a glob or a cd that reaches the package, a route file or a pin is refused (Kit W2 PR B)', (_c, id, extra) => {
    for (const command of [
      // a word that starts with a temp root but whose expansion climbs out of it
      'cp a /tmp/{..,x}/srv/home/.cc-sessions/kit/b', 'D=..; cp a /tmp/${D}/srv/home/.cc-sessions/kit/b', 'D=..; echo x > /tmp/$D/srv/home/.cc-sessions/s-1.kitpin',
      'cp a /tmp/.{.,x}/srv/home/.cc-sessions/kit/ccrc/b', 'echo x > /var/tmp/${D:-..}/srv/home/.cc-sessions/s-1.kit', 'cp a /tmp/~/srv/home/.cc-sessions/kit/b',
      // a glob that can match `kit`, `<x>.kit` or `<x>.kitpin`
      'cp a ~/.cc-sessions/k?t/ccrc/b', 'echo x > ~/.cc-sessions/*.kitp*', 'tee ~/.cc-sessions/s-1.k[i]t', 'echo x > ~/.cc-sessions/*.k[i]t',
      'rm -rf ~/.cc-sessions/kit*', 'cp a ~/.cc-sessions/kit*/x', 'echo x > ~/.cc-sessions/s-?.kit', 'echo x > ~/.cc-sessions/s-1.k?tpin',
      'cp a ~/.cc-sessions/{kit,x}/ccrc/b', 'echo x > ~/.cc-sessions/s-1.{kit,kitpin}', 'cp a $HOME/.cc-sessions/k?t/ccrc/b',
      'mv a /srv/home/.cc-sessions/k[i]t/ccrc/b', 'find ~/.cc-sessions/k?t -delete', 'ls ~/.cc-sessions/*.kitpin | xargs rm',
      'cp a ~/.cc-sessions/k?"t"/ccrc/b',
      // ANY glob under ~/.cc-sessions, whatever names it seems to match (the child build arm's rule): guessing them is a
      // parser differential (a negated or odd bracket class, nested braces)
      'echo x > ~/.cc-sessions/s-1.k[!x]t', 'echo x > ~/.cc-sessions/s-1.k[^x]tpin', 'cp a ~/.cc-sessions/{{k,x}it,y}/ccrc/b',
      'cp a ~/.cc-sessions/{a,b}/c', 'rm ~/.cc-sessions/k[a-h]t', 'cd ~/.cc-sessions && rm -f swap.log.*',
      // a glob component's final literal suffix S (after its last `*`, `?`, `]` or `}`; empty when S holds `$` or a backtick, or the
      // brackets or braces are unbalanced) can name a kit file when S is empty, a suffix of `kit`, `.kit` or `.kitpin`, or ends `.kit` or `.kitpin`
      'echo x > ~/.cc-sessions/s-1.k[i', 'echo x > ~/.cc-sessions/*$X', 'echo x > ~/.cc-sessions/*.k"it"', 'echo x > ~/.cc-sessions/*t', 'echo x > ~/.cc-sessions/s-*tpin',
      'cd ~/.cc-sessions && echo x > s-*.kit',
      // an extglob leaves `@`, `!` or `+` in S, a character outside the plain class: refused too
      'echo x > ~/.cc-sessions/*.k@(it)', 'echo x > ~/.cc-sessions/s-1.+(kit)pin', 'rm ~/.cc-sessions/*.k!(x)t', 'cd ~/.cc-sessions && echo x > *.k@(it)',
      'rm -rf ~/.cc-sessions/+(k)+(it)', 'echo x > ~/.cc-sessions/@(k)it/a',
      // a case variant, which `shopt -s nocaseglob` lets match the kit names: S is compared lower-cased
      'shopt -s nocaseglob; echo x > ~/.cc-sessions/*.KIT', 'shopt -s nocaseglob; rm ~/.cc-sessions/s-*.KitPin', 'shopt -s nocaseglob; cp a ~/.cc-sessions/K?T/ccrc/b',
      'shopt -s nocaseglob; cd ~/.cc-sessions && echo x > *.kIT',
      // a write after a cd into ~/.cc-sessions, to a relative name
      'cd ~/.cc-sessions && echo x > s-1.kitpin', 'cd ~/.cc-sessions; cp a kit/ccrc/b', 'cd $HOME/.cc-sessions && rm -rf kit', 'cd ~/.cc-sessions && echo x > *.kitp*',
      'cd ~/.cc-sessions\nrm s-1.kit', 'pushd ~/.cc-sessions && touch s-1.kitpin', 'cd /srv/home/.cc-sessions/ && ln -s a ./kit', 'cd ~/.cc-sessions && tee k?t/ccrc/b < a',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
  });

  // A glob whose final literal suffix cannot end a kit name is not the kit row's: `*.log` or `s-*.lock` can match no `kit`, `<x>.kit`
  // or `<x>.kitpin`. The build guard's trusted-file rule still answers a child's (`*.claude-canary`, with its own reason); every
  // other caller is not stopped by this arm.
  it.each(CALLERS)('%s: a write through a glob whose literal suffix cannot end a kit name is not refused by the kit row (the build arm answers a child\'s)', (_c, id, extra) => {
    for (const command of ['echo x > ~/.cc-sessions/*.log', 'echo x > ~/.cc-sessions/s-*.lock', 'rm -f ~/.cc-sessions/*.claude-canary',
      'cd ~/.cc-sessions && rm *.claude-canary']) {
      const reason = fire(id, 'Bash', { command }, extra);
      if (id === CHILD) expect(reason, command).toMatch(/launcher, roll or guard trusts/);   // the child's build arm (`TGL`), not this one's
      else expect(reason, command).toBeNull();
    }
    expect(fire(id, 'Bash', { command: 'cd ~/.cc-sessions && echo x > s-*.lock' }, extra)).toBeNull();
    // the build arm's reason, for a child, on a trusted file
    if (id === CHILD) expect(fire(id, 'Bash', { command: 'rm -f ~/.cc-sessions/*.claude-canary' }, extra)).toMatch(/launcher, roll or guard trusts/);
  });

  it.each(CALLERS)('%s: a read through a glob, a write to other names, a cd with no write to the package and a fully literal fixture HOME stay open (Kit W2 PR B)', (_c, id, extra) => {
    for (const command of [
      'ls ~/.cc-sessions/*.kitpin', 'cat ~/.cc-sessions/k?t/ccrc/current', 'cd ~/.cc-sessions && tail swap.log', 'cat ~/.cc-sessions/k?t/ccrc/current > /tmp/pin',
      'cd ~/.cc-sessions && echo x > swap.log',
      'cd ~/.cc-sessions && cat kit/ccrc/current > /tmp/pin', 'cd ~/.cc-sessions && ls *.kitpin', 'cd ~/.cc-sessions && echo x > s-1.kits',
      'cp a /tmp/ccrc-testrun-x/home/.cc-sessions/kit/ccrc/b', 'cd /tmp/ccrc-testrun-x/home/.cc-sessions && mkdir -p kit/ccrc',
      'cd /tmp/ccrc-testrun-x/home/.cc-sessions && echo x > s-1.kitpin', 'echo x > /var/tmp/ccrc-testrun-x/home/.cc-sessions/s-1.kit',
      'cp a /tmp/ccrc-testrun-x/home/.cc-sessions/s-1.kitpin /tmp/ccrc-testrun-y/home/.cc-sessions/s-1.kitpin',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Kit W2 PR B review: the three holes the review measured in that arm. A `cd` INTO `~/.cc-sessions/kit` (or below it) followed
  // by a write to a relative word; a write to a word under `~/.cc-sessions/` whose name a `$` or a backtick builds (its
  // expansion cannot be read, so it fails closed); and a symbolic link made to or from `~/.cc-sessions`, which would make a
  // later write land in the package through a path this arm cannot see.
  it.each(CALLERS)('%s: a write after a cd into ~/.cc-sessions/kit, to a name a $ or a backtick builds, or a symbolic link naming ~/.cc-sessions is refused (Kit W2 PR B review)', (_c, id, extra) => {
    for (const command of [
      // a cd or pushd into the kit directory or below it, then a write to a relative word
      'cd ~/.cc-sessions/kit && echo x > ccrc/b', 'cd ~/.cc-sessions/kit/ccrc; cp a b', 'pushd ~/.cc-sessions/kit && rm -rf ccrc',
      'cd $HOME/.cc-sessions/kit/ccrc/v1 && touch x', 'cd /srv/home/.cc-sessions/kit/ && mkdir -p ccrc/v2', 'cd ~/.cc-sessions/kit\nln -s a ccrc',
      // a word under ~/.cc-sessions/ that a variable, a command substitution or a backtick builds, in a write
      'X=kit; echo x > ~/.cc-sessions/$X/a', 'echo x > ~/.cc-sessions/$(echo kit)/a', 'echo x > ~/.cc-sessions/`echo s-1.kitpin`',
      'cp a ~/.cc-sessions/$(echo ki)$(echo t)/ccrc/b', 'echo x > "$HOME/.cc-sessions/${K}/a"', 'rm -rf /srv/home/.cc-sessions/s-1.$E',
      // a symbolic link whose target or whose path names ~/.cc-sessions
      'ln -s ~/.cc-sessions /tmp/l', 'ln -s ~/.cc-sessions/kit /tmp/l', 'ln -sf a ~/.cc-sessions/x', 'ln -sfn $HOME/.cc-sessions /tmp/l',
      'ln --symbolic /srv/home/.cc-sessions/kit l', 'cd ~ && ln -s .cc-sessions l',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
  });

  it.each(CALLERS)('%s: a read after a cd into ~/.cc-sessions/kit, a read of a built name, a link outside ~/.cc-sessions and a fixture HOME in the temp root stay open (Kit W2 PR B review)', (_c, id, extra) => {
    for (const command of [
      'cd ~/.cc-sessions/kit && ls ccrc', 'cd ~/.cc-sessions/kit && cat ccrc/current > /tmp/x', 'cd ~/.cc-sessions/kit/ccrc && grep -r x . > /tmp/out',
      'echo $HOME', 'cat ~/.cc-sessions/$ID.kitpin', 'ls ~/.cc-sessions/$(whoami)', 'echo x > /tmp/$ID.out', 'echo ~/.cc-sessions/$ID.hold',
      'ln -s /tmp/ccrc-testrun-x/a /tmp/ccrc-testrun-x/b', 'ln -s /tmp/ccrc-testrun-x/home/.cc-sessions/a /tmp/ccrc-testrun-x/b', 'ln a b',
      'cd /tmp/ccrc-testrun-x/home/.cc-sessions/kit && cp a b', 'cd ~/.cc-sessions/kit-notes && cp a b',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Kit W2 PR B review 4464, F4 and A3: the registry directory itself, and the kit package store (`~/.ccrc/kit`), as a DESTINATION. A pin
  // and the ccrc package live directly under `~/.cc-sessions`, so a copy, a move, an archive extraction or a `find` that names the directory
  // reaches them without naming one. Each row below is refused for all six callers and stays red with its hook row deleted.
  // Same cause as the kit-find case below: many hook calls per caller, measured 19.7-20.8 s alone on this branch against the 20 s default, so it takes the same 60 s budget.
  it.each(CALLERS)('%s: a copy, move, extraction or find that names ~/.cc-sessions or the kit package store itself as its destination is refused (Kit W2 PR B review, F4 and A3)', (_c, id, extra) => {
    for (const command of [
      // the nine the review measured as allowed
      'cp s-1.kitpin ~/.cc-sessions/', 'mv /tmp/s-1.kitpin ~/.cc-sessions', 'cp -r kit ~/.cc-sessions/', 'tar -xf a.tar -C ~/.cc-sessions',
      "find ~/.cc-sessions -name '*.kitpin' -delete", 'cp -t ~/.cc-sessions /tmp/s-1.kitpin', 'rsync -a /tmp/stage/ ~/.cc-sessions/',
      'unzip a.zip -d ~/.cc-sessions', 'find ~/.cc-sessions -name x -exec cp /tmp/p {} \\;',
      // spellings of the directory: $HOME, ${HOME}, an absolute path, quotes, a trailing slash or none, a redirect after it
      'cp a $HOME/.cc-sessions', 'cp a ${HOME}/.cc-sessions/', 'cp a /srv/home/.cc-sessions', 'cp a "$HOME/.cc-sessions/"', 'cp a ~/.cc-sessions/.',
      'cp a ~/.cc-sessions// 2>&1', 'mv a ~/.cc-sessions >/dev/null', 'cp a b ~/.cc-sessions; ls', 'install -m 600 a ~/.cc-sessions/', 'ln /tmp/p ~/.cc-sessions/',
      'cp --target-directory=~/.cc-sessions a', 'cp -rt $HOME/.cc-sessions a', 'mv -t /srv/home/.cc-sessions/ a', 'rsync -a a/ ${HOME}/.cc-sessions',
      // an extraction, in each flag spelling
      'tar xf a.tar -C ~/.cc-sessions', 'tar --directory ~/.cc-sessions -xf a.tar', 'tar -C $HOME/.cc-sessions -xzf a.tgz', 'tar --extract -f a.tar --directory=~/.cc-sessions',
      'unzip -o a.zip -d ${HOME}/.cc-sessions/', 'unzip a.zip -d/srv/home/.cc-sessions',
      // find rooted at or under the directory, with -delete or an -exec writer (a copy, a move, a removal, a tee, a link, sed -i, truncate, a shell)
      'find ~/.cc-sessions -name x -execdir mv {} /tmp/y \\;', "find ~/.cc-sessions -name x -exec sh -c 'echo > {}' \\;", 'find ~/.cc-sessions/ -type f -exec rm {} +',
      'find /srv/home/.cc-sessions -delete', 'find $HOME/.cc-sessions -name x -exec tee {} \\;', 'find ~/.cc-sessions -exec ln -s a {} \\;',
      "find ~/.cc-sessions -exec sed -i 's/a/b/' {} +", 'find ~/.cc-sessions -exec truncate -s 0 {} \\;', 'find ~/.cc-sessions -exec bash -c x {} \\;',
      'find ~/.cc-sessions/old -name x -ok rm {} \\;', 'find ~/.cc-sessions -name x | xargs rm', 'find ~/.cc-sessions -name x | xargs -I{} mv {} /tmp/y',
      // the directory moved or removed whole
      'rm -rf ~/.cc-sessions', 'mv ~/.cc-sessions /tmp/b', 'rm -rf "$HOME/.cc-sessions/"',
      // the package store, `~/.ccrc/kit`: literal paths, the directory as a destination and a find
      'cp a ~/.ccrc/kit/pkg-a/x', 'rm -rf ~/.ccrc/kit', 'echo x > ~/.ccrc/kit/pkg-a/hooks/h.sh', 'cp a ~/.ccrc/kit', 'cp -r kit ${HOME}/.ccrc/kit/',
      'tar -xf a.tar -C ~/.ccrc/kit', 'unzip a.zip -d $HOME/.ccrc/kit', 'find ~/.ccrc/kit -delete', 'find ~/.ccrc/kit -name x -exec cp /tmp/p {} \\;',
      'mv /tmp/pkg-a ~/.ccrc/kit/', 'rsync -a /tmp/stage/ /srv/home/.ccrc/kit/', 'cp ~/.ccrc/kit/a/x ~/.ccrc/kit/a/y', 'sed -i s/a/b/ ~/.ccrc/kit/pkg-a/x',
      'rm -rf ~/.ccrc/kit*', 'rm -rf ~/.ccrc/kit/*',
      // a cd into the directory or the store, then a write into the current directory
      'cd ~/.cc-sessions && cp /tmp/s-1.kitpin .', 'cd ~/.cc-sessions && tar -xf a.tar', 'cd ~/.cc-sessions && unzip a.zip', "cd ~/.cc-sessions && find . -name '*.kitpin' -delete",
      'cd ~/.cc-sessions && cp -t . /tmp/s-1.kitpin', 'cd $HOME/.cc-sessions; mv /tmp/s-1.kitpin ./', 'cd ~/.cc-sessions && rsync -a /tmp/stage/ .',
      'cd ~/.cc-sessions && find -name x -exec rm {} +', 'cd ~/.cc-sessions && tar -C . -xf a.tar', 'cd ~/.cc-sessions && unzip a.zip -d .',
      'cd ~/.ccrc && rm -rf kit', 'cd ~/.ccrc && cp a kit/x', 'cd ~/.ccrc/kit && find . -delete', 'cd ~/.ccrc/kit && cp a .', 'cd ~/.ccrc/kit/pkg-a && echo x > h.sh',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const [tool, input] of [['Edit', { file_path: '~/.ccrc/kit/pkg-a/x', old_string: 'a', new_string: 'b' }], ['Write', { file_path: '~/.ccrc/kit/pkg-a/hooks/h.sh', content: 'y' }],
      ['MultiEdit', { file_path: '/srv/home/.ccrc/kit/x', edits: [] }]] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).not.toBeNull();
  }, scaled(60_000));

  // Kit W2 PR B review 4491, F1: a `find` rooted ABOVE the registry (`~`, `$HOME`, `/`, `.`, `~/.ccrc`) with `-delete`, `-fprint*`, a writing
  // `-exec`/`-execdir`/`-ok`/`-okdir` or a pipe into an `xargs` writer removes or replaces every pin and route together, so it is refused
  // WHATEVER its root when a `-name`, `-iname`, `-path`, `-ipath`, `-regex` or `-iregex` predicate names `kit`, `.kit` or `.kitpin` (a word, a
  // suffix or a glob, any case). Each row stays red with the F1 row of `dmatch` deleted.
  // 86 hook calls per caller: measured 18.6-19.3 s alone at 4a35fe6f48 (the merge base of guards-fix-1, before it merged) and 19.8-20.5 s on this branch (test box, wall) against the 20 s default; the whole hook costs 17.6 ms more CPU a call than at the merge base (135.6 against 118.0 ms, median of 7, one caller).
  it.each(CALLERS)('%s: a find with a writer, whatever its root, whose predicate names kit, .kit or .kitpin is refused, and one that does not name them stays open (Kit W2 PR B review 4491, F1)', (_c, id, extra) => {
    for (const command of [
      // the review's seven measured forms
      "find ~ \\( -name '*.kitpin' -o -name '*.kit' \\) -delete", "find ~ -name '*.kitpin' -exec rm {} \\;", "find ~ -name '*.kitpin' -exec cp /tmp/p {} \\;",
      "find $HOME -name '*.kitpin' | xargs rm", "find ~ -name 'project-a-calm-mesa.kit*' -delete", "find / -name '*.kitpin' -delete", 'find ~/.ccrc -name kit -delete',
      // a case variant, a path or regex predicate, the other writers, the other roots and the other terminators
      // the rule (review 4511, no terminator is parsed): the rest of the line from the find holds the kit word, an action and ANY
      // writer. So a `{} +` inside a quoted or escaped argument, a `{} +` glued to a word, a writer after a first non-writing exec,
      // after a quoted, escaped or `$'…'` `;`, behind a `| xargs`, or after a `;` in a PREDICATE, is the find's
      "find ~ -name '*.kitpin' -exec env 'x {} +' cp /tmp/p {} \\;", "find ~ -name '*.kitpin' -exec nice \"a {} +\" rm {} \\;",
      "find ~ -name '*.kitpin' -exec nice a\\ {}\\ + rm {} \\;", "find ~ -name '*.kitpin' -exec nice + cp /tmp/p {} \\;",
      "find ~ -name '*.kitpin' -exec env A='x {} + y' rm {} \\;", "find ~ -name '*.kitpin' -exec env A=\"x {} + y\" rm {} \\;",
      "find ~ -name '*.kitpin' -exec nice -n 5 echo '{} + ' rm {} \\;", "find ~ -name '*.kitpin' -exec nice x{} + cp /tmp/p {} \\;",
      "find ~ -name '*.kitpin' -exec nice --x={} + cp /tmp/p {} \\;",
      "find ~ -name '*.kitpin' -exec echo {} \\; -exec rm {} \\;", "find ~ -name '*.kitpin' -exec true \\; -exec rm {} \\;",
      "find ~ -name '*.kitpin' -exec ls {} \\; -delete", "find ~ -name '*.kitpin' -exec echo {} \\; -fprint /tmp/x",
      "find ~ -name '*.kitpin' -ok echo {} \\; -ok rm {} \\;", "find ~ -name '*.kitpin' -exec echo {} \\; | xargs rm",
      "find ~ -name '*.kitpin' -exec echo {} ';' -exec rm {} ';'",
      "find ~ -name '*.kitpin' -exec echo 'a;b' \\; -exec rm {} \\;", "find ~ -name '*.kitpin' -exec echo \"a&b|c\" \\; -delete",
      "find ~ -name '*.kitpin' -exec echo a\\;b \\; -exec rm {} \\;", "find ~ -name '*.kitpin' -exec echo $'a;b' \\; -exec rm {} \\;",
      "find ~ -name '*.kitpin' -exec env a\\ \\; rm {} \\;", "find ~ -name '*.kitpin' -exec env 'a ; b' rm {} \\;",
      // a second find later on the line that deletes: refused too (fails closed). The rule reads the REST OF THE LINE from each find,
      // not the find's own words: here the first find's rest holds the kit word, an action and the later `-delete`. So it also refuses
      // the other order, an unrelated deleting find and then a mere read naming a kit word or the registry (review 4529 F4, accepted)
      "find ~ -name '*.kitpin' -exec cat {} \\; ; find /tmp -name x -delete",
      "find /tmp/scratch -name '*.o' -delete && find ~ -name '*.kitpin'", 'find /tmp/scratch -delete && ls ~/.cc-sessions',
      // commit review of e75714a92d: a writer after a non-writing exec and a `-print` before the pipe, a `;` or a `\\;` inside a
      // PREDICATE before the action, and escapes inside double quotes and `$'…'` (the first, third and fourth were open there; the
      // second, `-print0 | xargs -0 rm`, was refused there already, by the xargs arm)
      "find ~ -name '*.kitpin' -exec true \\; -print | xargs rm", "find ~ -name '*.kitpin' -print0 | xargs -0 rm",
      "find ~ -name 'a;b' -o -name '*.kitpin' -exec echo {} \\; -delete", "find ~ -name 'a\\;b' -o -name '*.kitpin' -exec echo {} \\; -delete",
      "find ~ -name '*.kitpin' -exec echo \"a\\\"; b\" \\; -exec rm {} \\;", "find ~ -name '*.kitpin' -exec echo $'a\\';b' \\; -exec rm {} \\;",
      // MOVED from open to refused by the fail-closed rule, which reads any writer after the action, a redirect included: the
      // find's own `> file`, a later `; rm` and a `{} + > file` are all refused now
      "find ~ -name '*.kitpin' -exec cat {} \\; > /tmp/out", "find ~ -name '*.kitpin' -exec cat {} \\; ; rm /tmp/x",
      "find ~ -name '*.kitpin' -exec cat {} + ; rm /tmp/x", "find ~ -name '*.kitpin' -exec cat {} + > /tmp/out", "find ~ -name '*.kitpin' -exec cat {} ';' > /tmp/out",
      "find . -iname '*.KITPIN' -delete", "find ~ -path '*kit*' -exec rm -rf {} +", "find ~ -regex '.*\\.kitpin' -delete", "find ~ -iregex '.*\\.KIT' -delete",
      "find ~ -ipath '*/KIT/*' -delete", "find ~ -wholename '*kit' -delete", "find ~ -name '*.kitpin' -exec mv {} /tmp \\;", "find ~ -name '*.kitpin' -exec tee {} \\;",
      "find ~ -name '*.kitpin' -exec sed -i s/a/b/ {} +", "find ~ -name '*.kitpin' -exec truncate -s0 {} \\;", "find ~ -name '*.kitpin' -exec ln -sf a {} \\;",
      "find ~ -name \"*.kitpin\" -exec install -m 600 a {} \\;", "find ~ -name '*.kitpin' -exec dd if=/dev/null of={} \\;", "find . -name '*.kit' -ok rm {} \\;",
      "find . -name '*.kitpin' -execdir sh -c 'rm {}' \\;", "find ~ -name '*.kitpin' -fprint /tmp/x", "find ~ -name '*.kit' -fls /tmp/o", "find ~ -name '*.kitpin' -fprintf /tmp/o %p",
      'find ~ -name kit -delete', "find ~ -name '.kit' -delete", "find ~ -name 'kit' -newer x -delete -print", "find ~ -name '*.kit*' -exec rm {} \\; -print",
      "find ~ -name '*.kitpin' | xargs -I{} cp /tmp/x {}", 'find . -name kit -print | xargs -0 rm',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const command of [
      "find . -name '*.tmp' -delete", "find ~ -name '*.log' -exec rm {} \\;", "find ~ -name '*.kitpin'", "find ~ -name '*.kitpin' -exec cat {} \\;", 'find ~ -name kitchen -delete',
      'find ~ -name kits -delete', 'find . -name kit.log -delete', "find ~ -name 'x.kitpin.bak' -delete", "find ~ -name '*kitchen*' -delete", "find ~ -type f -name 'a-kit' -delete",
      "find ~ -name '*.kitpin' -exec grep x {} +", 'find ~ -name kit -exec ls {} +', "find ~ -name '*.kitpin' | xargs cat",
      // review 4511: a kit find with no action and no writer (a `-print`, a `; ls`, a non-writing exec, a pipe into a non-writer) is
      // open; so is a `; rm` after a find that has NO action (the rule needs the action), and an unrelated find above
      "find ~ -name '*.kitpin' -print; rm /tmp/x", "find ~ -name '*.kitpin' -print", "find ~ -name '*.kitpin' -print; ls",
      "find ~ -name '*.kitpin' -exec cat {} \\; | xargs cat",
      "find ~ -name '*.kitpin' -exec echo {} \\; -exec cat {} \\;", "find ~ -name '*.kitpin' -exec echo 'a;b' \\; -exec cat {} \\;",
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  }, scaled(60_000));

  // Review 4491, F4: a directory-destination option of `wget` and `curl`, and an `xargs` writer after a one-step `cd` into the registry
  // directory or the store (the absolute row applied `xargsw`; the `cd` row did not). Refused here; the same word to another directory is open.
  it.each(CALLERS)('%s: wget -P, --directory-prefix and curl --output-dir into ~/.cc-sessions or the kit package store, and an xargs writer after a cd into either, are refused (Kit W2 PR B review 4491, F4)', (_c, id, extra) => {
    for (const command of [
      'wget -P ~/.cc-sessions http://x/a', 'wget --directory-prefix=~/.cc-sessions http://x/a', 'wget --directory-prefix ~/.cc-sessions/ http://x/a', 'wget -qP $HOME/.cc-sessions http://x/a',
      'wget -P ~/.ccrc/kit http://x/a', 'wget --directory-prefix ~/.ccrc/kit http://x/a', 'curl --output-dir $HOME/.cc-sessions -O http://x/a', 'curl --output-dir=/srv/home/.cc-sessions -O http://x/a',
      'curl --output-dir ~/.ccrc/kit -O http://x/a', 'cd ~/.cc-sessions && wget -P . http://x/a',
      "cd ~/.cc-sessions && find . -name '*.kitpin' | xargs rm", 'cd ~/.cc-sessions && ls | xargs rm', 'cd $HOME/.cc-sessions; ls | xargs -I{} mv {} /tmp/y',
      'cd ~/.ccrc/kit && ls | xargs rm', 'cd ~/.ccrc/kit && find . -name x | xargs -I{} cp /tmp/p {}',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const command of ['wget -P /tmp http://x/a', 'wget --directory-prefix=/tmp/x http://x/a', 'curl --output-dir /tmp -O http://x/a', 'cd ~/.cc-sessions && ls | xargs cat',
      'cd /tmp && ls | xargs rm', 'cd /tmp/ccrc-testrun-x/home/.cc-sessions && ls | xargs rm', 'wget -P /tmp/ccrc-testrun-x/home/.cc-sessions http://x/a',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Review 4491, F6 as it stands after review 4511: the F6 ruling kept `-exec grep -l x {} + > /tmp/out` open, but the fail-closed rule of
  // round 3 (the rest of the line from a registry-rooted find holds an action and ANY writer, no terminator parsed) refuses it, and
  // its `\;` version, now: the redirect is a writer after the action. That over-refusal is accepted, to refuse every writer that
  // escapes a parsed terminator. A registry-rooted find with no action and no writer stays open.
  it.each(CALLERS)('%s: a find rooted in ~/.cc-sessions with an action and any writer is refused, one with no writer stays open (Kit W2 PR B review 4491, F6 and review 4511)', (_c, id, extra) => {
    for (const command of ["find ~/.cc-sessions -name '*.log' -exec grep -l x {} + > /tmp/out", "find ~/.cc-sessions -name '*.log' -exec grep -l x {} \\; > /tmp/out"]) {
      expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    }
    for (const command of ["find ~/.cc-sessions -name '*.log' -exec grep -l x {} +", "find ~/.cc-sessions -name '*.log' -print", 'find ~/.cc-sessions -name x | xargs cat']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
    for (const command of ['find ~/.cc-sessions -exec rm {} \\;', 'find ~/.cc-sessions -exec rm {} +', "find ~/.cc-sessions -name '*.log' -exec rm {} + > /tmp/out",
      'find ~/.cc-sessions -exec nice + cp /tmp/p {} \\;', 'find ~/.cc-sessions -name x -exec env + rm {} +',
      // a `{} +` inside a quoted or escaped argument, with a writer after it, stays refused (no stop is parsed now: the writer
      // anywhere in the rest of the line is the find's; these rows are also refused by the destination rows)
      "find ~/.cc-sessions -exec env 'x {} +' cp /tmp/p {} \\;", 'find ~/.cc-sessions -exec nice "a {} +" rm {} \\;',
      'find ~/.cc-sessions -exec nice a\\ {}\\ + rm {} \\;',
      // review 4511, F1: a writer after a first non-writing -exec belongs to the same find
      'find ~/.cc-sessions -exec echo {} \\; -delete', 'find ~/.cc-sessions -exec echo {} \\; -exec rm {} \\;',
      // push security review of 6a1db6b228: a `;` inside a quoted or escaped argument of the first exec is that argument's
      "find ~/.cc-sessions -exec echo 'x;y' \\; -exec rm {} \\;", 'find ~/.cc-sessions -exec echo a\\;b \\; -delete',
      // ... and a destination that an exec's own `;` ends stays read by the destination rows (no text of theirs is rewritten).
      // Measured against 6a1db6b228, which rewrote it: the first three (`scp` and `rmdir` are no writer word of the find rows, so
      // only the destination rows refuse them) were refused before and OPEN there; the `cp` rows stay refused either way, by the
      // find row's own writer words, and are pinned beside them
      'find /tmp -exec scp a ~/.cc-sessions;', 'find /tmp -exec scp a ~/.cc-sessions \\;', 'find /tmp -exec rmdir ~/.cc-sessions;',
      'find /tmp -exec cp /tmp/p ~/.cc-sessions;', 'find /tmp -exec cp /tmp/p ~/.cc-sessions \\;', 'find /tmp -exec cp /tmp/p ~/.ccrc/kit \\;']) {
      expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    }
    expect(fire(id, 'Bash', { command: 'find /tmp -exec scp a /tmp/q;' }, extra)).toBeNull();
  });

  // Review 4511, the cd-then-find row: after a cd (or pushd) into the registry directory or the store, a find whose rest of the line holds
  // an action and ANY writer is refused, with no terminator parsed, as the two other find rows read it. Measured against b0a95648d3,
  // the first, fourth, sixth and seventh were OPEN there (the others were refused by the per-segment find clause or the xargs arm).
  it.each(CALLERS)('%s: a find after a cd into ~/.cc-sessions or the kit package store, with an action and any writer in the rest of its line, is refused (Kit W2 PR B review 4511)', (_c, id, extra) => {
    for (const command of [
      'cd ~/.cc-sessions && find . -exec echo {} \\; -delete', 'cd ~/.cc-sessions && find . -exec echo {} \\; -exec rm {} \\;',
      "cd ~/.cc-sessions; find . -name '*.kitpin' -exec echo {} \\; | xargs rm", "cd ~/.cc-sessions && find . -exec echo 'a;b' \\; -delete",
      'cd ~/.cc-sessions && find . -exec echo a\\;b \\; -exec rm {} \\;', 'cd ~/.ccrc/kit && find . -exec echo {} \\; -delete',
      'pushd ~/.cc-sessions && find . -exec true \\; -delete',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const command of [
      "cd ~/.cc-sessions && find . -name '*.log'", 'cd ~/.cc-sessions && find . -exec cat {} \\;', 'cd ~/.cc-sessions && find . -print | xargs cat', 'cd ~/.cc-sessions && ls',
      'cd /tmp && find . -exec echo {} \\; -delete', 'cd ~/.cc-sessions-backup && find . -exec echo {} \\; -delete',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Review 4529: F1, a cd and the find on LATER lines (`CDREST` reads the rest of the payload from the cd); F3, a relative name or a
  // glob as the find's root after that cd (`FREL`); F9, an `xargs` behind a wrapper or on the line after its pipe (`xargsw`); F10,
  // the compressors, `rename` and `split` as writer verbs (`BWR`). Every refused row below was open at the review's tip.
  it.each(CALLERS)('%s: a find on a later line after a cd, a relative or glob root after it, a wrapped xargs and the compressor writers are refused (Kit W2 PR B review 4529)', (_c, id, extra) => {
    for (const command of [
      'cd ~/.cc-sessions\nfind . -exec echo {} \\; -delete', 'pushd ~/.cc-sessions\nfind . -exec echo {} \\; -delete', 'cd ~/.ccrc/kit\nfind . -exec echo {} \\; -delete',
      'cd ~/.cc-sessions\n\nfind . -exec echo {} \\; -delete', 'cd ~/.cc-sessions\nfind . -exec echo {} \\; -fprint x', 'cd ~/.cc-sessions\nfind . -exec echo {} \\; > /tmp/x',
      'cd ~/.cc-sessions && find *.kitpin -delete', 'cd ~/.cc-sessions && find kit -delete', 'cd ~/.cc-sessions && find * -delete',
      'cd ~/.cc-sessions && find *.kitpin -exec echo {} \\; -delete', 'cd ~/.ccrc/kit && find pkg-a -delete',
      "find ~ -name '*.kitpin' | command xargs rm", "find ~ -name '*.kitpin' | /usr/bin/xargs rm", "find ~ -name '*.kitpin' -print | sudo xargs rm",
      "find ~ -name '*.kitpin' | nice xargs rm", "find ~ -name '*.kitpin' |\nxargs rm", 'find ~/.cc-sessions -name x | command xargs rm', 'find ~/.cc-sessions -name x |\nxargs rm',
      "find ~ -name '*.kitpin' -exec gzip {} +", "find ~ -name '*.kit' -exec bzip2 {} \\;", 'find ~/.cc-sessions -exec xz {} \\;', "find ~ -name '*.kit' -exec zstd -q {} \\;",
      "find ~ -name '*.kitpin' -exec rename s/x/y/ {} +", 'find ~/.cc-sessions -exec split {} \\;', 'gzip ~/.cc-sessions/x.kitpin',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    for (const command of [
      'cd /tmp && find * -delete', 'cd /tmp && find foo -delete', 'cd ~/.cc-sessions && find kit -print', 'cd ~/.cc-sessions && find * -name x',
      'cd ~/.cc-sessions\nfind . -print', 'cd ~/.cc-sessions\nls', "find . -name '*.log' | command xargs rm", 'ls | nice xargs rm', 'gzip /tmp/x', 'xz -d a.xz',
      "jq -r 'split(\"/\") | .[0]' ~/.cc-sessions/swap.log",
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Review 4587 F5: the open rows above hold no prefilter trigger word, so the hook returns before the program and they prove nothing
  // about FREL, BWR's new words or xargsw. These name `.ccrc` or `.cc-sessions` with a cd, so the program runs, and each goes red when
  // its guard is widened: FREL to every root, BWR's new words to any command word, xargsw to any pipe.
  it.each(CALLERS)('%s: an absolute find after a cd, the new compressor and rename words beside a read, and a non-writing wrapped or next-line xargs stay open, through the program (review 4587 F5)', (_c, id, extra) => {
    for (const command of [
      "cd ~/.cc-sessions && find /srv/scratch -name '*.o' -delete", 'cd ~/.ccrc/kit\nfind /srv/scratch -delete',
      'gzip -k /srv/work/a.log && ls ~/.ccrc/kit', 'xz -t /srv/work/a.xz; cat ~/.ccrc/kit/pkg-a/x', 'zstd -t /srv/work/a.zst; rename -n s/a/b/ /srv/work/a; ls ~/.ccrc/kit',
      "jq -r 'split(\"/\")[0]' ~/.ccrc/kit/pkg-a/x",
      "find ~/.ccrc/kit -name '*.md' | command xargs cat", "find ~/.ccrc/kit -name '*.md' |\nxargs grep -l x", 'ls ~/.ccrc/kit | nice xargs wc -l',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  // Kit wave 5 put the package store (`~/.ccrc/kit/**`) on the account write list: an edit tool's write and a Bash write under it are
  // the ACCOUNT arm's refusal for every caller, a dispatched child included (not only some other arm's).
  it.each(CALLERS)('%s: an edit tool write and a Bash write under the kit package store are the account arm\'s refusal (Kit wave 5 store guard)', (_c, id, extra) => {
    // (an absolute path outside the temp root: this fixture HOME sits under it, and a write there is exempt by design)
    for (const [tool, input] of [['Edit', { file_path: '/srv/home/.ccrc/kit/pkg-a/hooks/h.sh', old_string: 'a', new_string: 'b' }],
      ['Write', { file_path: '~/.ccrc/kit/pkg-a/plugin.json', content: '{}' }]] as const) {
      expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).toMatch(/account-management act no fleet session runs/);
    }
    for (const command of ['echo x > ~/.ccrc/kit/pkg-a/hooks/h.sh', 'cp /tmp/p "$HOME/.ccrc/kit/pkg-a/plugin.json"']) {
      expect(fire(id, 'Bash', { command }, extra), command).toMatch(/account-management act no fleet session runs/);
    }
  });

  // A glob component directly under `~/.ccrc` that can match `kit` (the package store): refused when it can match (the component read
  // as a bash glob, case-insensitively, failing closed on an extglob, a negated or nested bracket, a brace range, a `$` or an unbalanced
  // bracket or brace) and always when a further path component follows it. A child's `~/.ccrc` glob is also the build arm's (`TGL`),
  // which answers first with its own reason, so for the child the row asserts a refusal, and only the four other callers prove this row.
  it.each(CALLERS)('%s: a write through a glob under ~/.ccrc that can name the kit package store is refused, and one that cannot stays with the other arms (Kit W2 PR B review)', (_c, id, extra) => {
    for (const command of [
      'cp a ~/.ccrc/k?t/pkg-a/x', 'echo x > ~/.ccrc/*it/a', 'rm -rf ~/.ccrc/k*', 'tar -xf a.tar -C ~/.ccrc/k?t', 'cp a ~/.ccrc/*/pkg-a', 'rm ~/.ccrc/[k]it',
      'mv a ~/.ccrc/{kit,x}/b', 'rm -rf ~/.ccrc/K?T', 'echo x > ~/.ccrc/k@(i)t/a', 'rm -rf ~/.ccrc/*', 'rm ~/.ccrc/[^a]it', 'rm -rf ~/.ccrc/{k,x}it',
      'rm -rf ~/.ccrc/{k..l}it', 'cp a $HOME/.ccrc/k?t/x', 'cp a /srv/home/.ccrc/k?t/x', 'find ~/.ccrc/k?t -delete', 'ls ~/.ccrc/k* | xargs rm',
      'cp a ~/.ccrc/[a-z]it/x', 'cp a ~/.ccrc/?it/x', 'cp a ~/.ccrc/k??/x', 'cp a ~/.ccrc/ki[t]/x', 'cp a ~/.ccrc/*.d/x', 'cp a ~/.ccrc/"k"?t/x',
      'cd ~/.ccrc && rm -rf k?t', 'cd ~/.ccrc && cp a *it/x', 'cd ~/.ccrc && rm -rf kit', 'cd ~/.ccrc && cp a kit/x', 'cd $HOME/.ccrc; mv a k*',
    ]) {
      const reason = fire(id, 'Bash', { command }, extra);
      if (id === CHILD) expect(reason, command).not.toBeNull();
      else expect(reason, command).toMatch(/account-management act no fleet session runs/);
    }
    if (id === CHILD) return;
    for (const command of ['ls ~/.ccrc/k?t', 'cat ~/.ccrc/*it/a', 'rm ~/.ccrc/*.log', 'echo x > ~/.ccrc/update-*.tmp', 'cp a ~/.ccrc/claude-*', 'cp a ~/.ccrc/kits*',
      'cp a ~/.ccrc/x?y', 'cd ~/.ccrc && ls k?t', 'cd ~/.ccrc && rm *.log', 'cp a ~/.ccrc/other-file']) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
  });

  it.each(CALLERS)('%s: a read of the directory or the store, a copy or archive made out of it, a find with no writer, the session\'s own writes elsewhere and a fixture HOME stay open (Kit W2 PR B review, F4 and A3)', (_c, id, extra) => {
    for (const command of [
      'ls ~/.cc-sessions/', 'cp ~/.cc-sessions/swap.log /tmp/x', 'cp -r ~/.cc-sessions /tmp/backup', 'tar -cf /tmp/a.tar -C ~/.cc-sessions swap.log', 'tar -tvf a.tar -C ~/.cc-sessions',
      "find ~/.cc-sessions -name '*.log'", "find ~/.cc-sessions -name '*.log' -exec cat {} \\;", 'find ~/.cc-sessions -maxdepth 1 -newer /tmp/x -print', 'find /tmp/x -delete',
      'cp a /tmp/b', 'mv /tmp/a /tmp/b', 'rm -rf /tmp/x', 'tar -xf a.tar -C /tmp/x', 'unzip a.zip -d /tmp/x', 'rsync -a a/ /tmp/b/', 'cp -t /tmp/b a',
      'cp a /tmp/ccrc-testrun-x/home/.cc-sessions/', 'tar -xf a.tar -C /tmp/ccrc-testrun-x/home/.cc-sessions', 'find /tmp/ccrc-testrun-x/home/.cc-sessions -delete',
      'cp a /tmp/ccrc-testrun-x/home/.ccrc/kit/', 'rm -rf /var/tmp/ccrc-testrun-x/home/.cc-sessions',
      'ccd swap-self', 'ccd swap s-1 lane-b', 'cp a ~/.cc-sessions-x/', 'cp a ~/.cc-sessions.bak', 'ls ~/.ccrc/kit', 'cat ~/.ccrc/kit/pkg-a/x', 'grep -rn x ~/.ccrc/kit',
      "find ~/.ccrc/kit -name '*.md'", 'cat ~/.ccrc/kit-notes.md', 'echo x > ~/.ccrc/kit-notes.md',
      'cd ~/.cc-sessions && tar -cf /tmp/a.tar swap.log', 'cd ~/.cc-sessions && cp swap.log /tmp/x', "cd ~/.cc-sessions && find . -name '*.log'", 'cd ~/.cc-sessions && tar -xf a.tar -C /tmp/x',
      'cd ~/.cc-sessions && unzip a.zip -d /tmp/x', 'cd /tmp/ccrc-testrun-x/home/.cc-sessions && tar -xf a.tar', 'cd ~/.ccrc/kit && ls .',
    ]) expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    for (const [tool, input] of [['Read', { file_path: '~/.ccrc/kit/pkg-a/x' }], ['Grep', { pattern: 'x', path: '~/.ccrc/kit' }],
      ['Write', { file_path: '/tmp/ccrc-testrun-x/home/.ccrc/kit/pkg-a/x', content: 'y' }], ['Edit', { file_path: '~/.ccrc/kit-notes.md', old_string: 'a', new_string: 'b' }],
    ] as const) expect(fire(id, tool, input, extra), `${tool} ${JSON.stringify(input)}`).toBeNull();
  });

  it.each(CALLERS)('%s: a read of the lane-state file, a source file named like the helper and a variable read stay open', (_c, id, extra) => {
    for (const command of ['cat ~/.cc-sessions/.accounts/lane-x.json', 'grep -n foo ccd/ccd-account-auth.test.ts',
      'printenv HOME', 'env -i FOO=1 true', 'ccrc account roster --json', 'source .venv/bin/activate']) {
      expect(fire(id, 'Bash', { command }, extra), command).toBeNull();
    }
    expect(fire(id, 'Read', { file_path: '~/.cc-sessions/.accounts/lane-x.json' }, extra)).toBeNull();
  });
});

describe('#646\'s child arm is untouched by the account arm', () => {
  it('a child is still denied a SAFETY verb, with #646\'s own reason; a top-level session is not (its other behaviour is unchanged)', () => {
    const child = fire(CHILD, 'Bash', { command: 'ccd ws-rm x' }, {});
    expect(child).toMatch(/a dispatched child never runs in any form/);
    expect(fire(TOP, 'Bash', { command: 'ccd ws-rm x' }, {})).toBeNull();
    expect(fire(COORD, 'Bash', { command: 'ccrc-api approvals rule 1 allow' }, {})).toBeNull();
    expect(fire(CHILD, 'Bash', { command: 'ccrc-api approvals rule 1 allow' }, {})).toMatch(/approval surface/);
  });
});

describe('MUST-ALLOW: no swap path is ever refused (the operator\'s Q8 ruling, 2026-10-19)', () => {
  const rows = mustAllow();
  it.each(CALLERS)('%s: every form in must-allow.json gets no deny envelope, and the hook prints what main printed (nothing)', async (_c, id, extra) => {
    expect(rows.length).toBeGreaterThan(250);
    const outs = await fireMany(id, extra, rows);
    const bad = outs.flatMap((o, i) => (o === '' ? [] : [`${JSON.stringify(rows[i]!.input)} -> ${o.trim()}`]));
    expect(bad).toEqual([]);
  }, 300_000);
});
