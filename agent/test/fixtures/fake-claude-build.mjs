#!/usr/bin/env node
// A FAKE Claude Code build for `testbox-capture-runner.test.ts`: never a real one. The test copies this file to
// `<root>/captures/builds/<version>` (mode 0755) and the fake launcher runs it with stdin piped. It does what the capture's
// drive needs of a build, no more: it reads `<CLAUDE_CONFIG_DIR>/settings.json`, keeps a live status file at
// `<CLAUDE_CONFIG_DIR>/sessions/<pid>.json`, runs each hook and the statusline command through `/bin/sh -c` with the
// payload JSON on stdin, and talks to the stand-in model at ANTHROPIC_BASE_URL with the Messages API.
// It reads its VERSION from its own file name. Broken variants are chosen by that name (the environment is built from
// empty, so no switch can ride in it): a patch of 999 never raises SubagentStop; a patch of 998 hangs at step two, never
// answering that prompt; a patch of 997 raises everything but never exits on `/exit`; a patch of 996 ends step two's turn
// with no Stop (its subagent runs, so only a Stop counted from step one could make that step look done); a patch of 995
// raises PreModelSwitch on a typed `/model` but never PostModelSwitch.
// It behaves as builds from 2.1.330 do (overlord wave 281, each measured on 2.1.330 to 2.1.332): every request ends with a
// `system`-role message after the user's turn; the status file's first write has no `status` key; the statusline's
// `context_window.used_percentage` is null until the first answer, then a number; and with no `permissions.defaultMode` in
// its settings it runs in `auto`, which asks no permission for the drive's write. A patch of 329 behaves as builds BEFORE
// 2.1.330 did (fix round 1 F8): no trailing `system` message, `status` in the status file's first write, a numeric used
// percentage from the first statusline, and `default` when its settings name no mode. What the runner suite's case pins end
// to end is the first: the stand-in must find the turn without a trailing message to skip. The status and used-percentage
// shapes are only tolerated there (the grammar admits both forms) and are pinned at unit level, in the replay suite; and
// the no-mode default never runs, because the runner always seeds the mode.
// It is written as CommonJS on purpose: the copy has no extension (its name is the version), and Node reads such a file as
// CommonJS; it is only ever run from that copy.
const { spawnSync } = require('node:child_process');
const { mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { randomUUID } = require('node:crypto');

const version = path.basename(process.argv[1]);
const patch = version.split('.')[2];
const config = process.env.CLAUDE_CONFIG_DIR;
const base = process.env.ANTHROPIC_BASE_URL;
const settings = JSON.parse(readFileSync(path.join(config, 'settings.json'), 'utf8'));
const sessionId = randomUUID();
const startedAt = Date.now();
const statusFile = path.join(config, 'sessions', `${process.pid}.json`);
let shellCwd = process.cwd();
/** Whether this copy behaves as a build before 2.1.330 (its patch is 329). */
const before330 = patch === '329';
/** The permission mode: the settings' `permissions.defaultMode`, or, when they name none, `auto` (as builds from 2.1.330) or
 *  `default` (as builds before). */
const mode = settings.permissions?.defaultMode ?? (before330 ? 'default' : 'auto');
/** Whether the model has answered yet: until then the statusline's used percentage is null. */
let answered = false;

/** `status` undefined: the first write, with no `status` key (as builds from 2.1.330). */
function writeStatus(status) {
  mkdirSync(path.dirname(statusFile), { recursive: true });
  writeFileSync(statusFile, JSON.stringify({ pid: process.pid, sessionId, cwd: shellCwd, ...(status === undefined ? {} : { status }), version, startedAt, statusUpdatedAt: Date.now() }));
}

function sh(command, payload) {
  const r = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify(payload), encoding: 'utf8', env: process.env, cwd: shellCwd, timeout: 20_000, killSignal: 'SIGKILL' });
  return r.stdout ?? '';
}

function hook(event, extra = {}) {
  if (event === 'SubagentStop' && patch === '999') return '';
  const entry = settings.hooks?.[event]?.[0]?.hooks?.[0];
  if (entry === undefined) return '';
  return sh(entry.command, { session_id: sessionId, transcript_path: path.join(config, 'projects', `${sessionId}.jsonl`), cwd: shellCwd, hook_event_name: event, permission_mode: mode, ...extra });
}

function statusline() {
  const c = settings.statusLine?.command;
  if (c !== undefined) {
    sh(c, {
      session_id: sessionId, model: { id: 'fake-model', display_name: 'Fake' }, workspace: { current_dir: shellCwd }, cwd: shellCwd, cost: { total_cost_usd: 0 },
      context_window: { used_percentage: answered || before330 ? 0 : null },
    });
  }
}

/** The environment block every request ends with, as a `system`-role message (as builds from 2.1.330). */
const ENVIRONMENT = { role: 'system', content: [{ type: 'text', text: '# Environment' }] };

async function post(messages, tools) {
  const r = await fetch(`${base}/v1/messages?beta=true`, {
    method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_AUTH_TOKEN ?? '' },
    body: JSON.stringify({ model: 'fake-model', max_tokens: 64, stream: false, messages: before330 ? messages : [...messages, ENVIRONMENT], tools }),
  });
  if (r.status === 200) answered = true;
  return { status: r.status, body: await r.json() };
}

const TOOLS = [{ name: 'Bash' }, { name: 'Agent' }];

async function turn(prompt) {
  writeStatus('busy');
  hook('UserPromptSubmit', { prompt });
  const messages = [{ role: 'user', content: prompt }];
  for (;;) {
    const r = await post(messages, TOOLS);
    if (r.status !== 200) { hook('StopFailure', { error: 'invalid_request' }); break; }
    messages.push({ role: 'assistant', content: r.body.content });
    const calls = r.body.content.filter((b) => b.type === 'tool_use');
    if (calls.length === 0) { if (!(patch === '996' && prompt.includes('step two'))) hook('Stop'); break; }
    const results = [];
    for (const c of calls) {
      if (c.name === 'Agent') {
        const sub = { agent_id: randomUUID(), agent_type: 'general-purpose' };
        hook('SubagentStart', sub);
        await post([{ role: 'user', content: c.input.prompt }], [{ name: 'Bash' }]);
        hook('SubagentStop', { ...sub, agent_transcript_path: path.join(config, 'projects', `${sub.agent_id}.jsonl`) });
        results.push({ type: 'tool_result', tool_use_id: c.id, content: 'ok' });
        continue;
      }
      const command = String(c.input.command);
      hook('PreToolUse', { tool_name: c.name, tool_input: c.input, tool_use_id: c.id });
      if (!command.startsWith('cd ') && mode === 'default') {
        // The recorder answers a permission prompt `allow`; anything else leaves the tool unrun. In `auto` nothing is asked.
        let allowed = false;
        try { allowed = JSON.parse(hook('PermissionRequest', { tool_name: c.name, tool_input: c.input })).hookSpecificOutput.decision.behavior === 'allow'; } catch { /* not allowed */ }
        if (!allowed) { results.push({ type: 'tool_result', tool_use_id: c.id, content: 'denied', is_error: true }); continue; }
      }
      if (command.startsWith('cd ')) shellCwd = path.resolve(shellCwd, command.slice(3).trim());
      else if (command.startsWith('touch ')) writeFileSync(path.resolve(shellCwd, command.slice(6).trim()), '');
      hook('PostToolUse', { tool_name: c.name, tool_input: c.input, tool_response: { stdout: '' }, tool_use_id: c.id });
      results.push({ type: 'tool_result', tool_use_id: c.id, content: '' });
    }
    messages.push({ role: 'user', content: results });
  }
  writeStatus('idle');
  statusline();
}

async function compact() {
  hook('PreCompact', { trigger: 'manual' });
  await post([{ role: 'user', content: 'summarize the conversation' }], []);
  hook('PostCompact', { trigger: 'manual' });
}

async function main() {
writeStatus(before330 ? 'idle' : undefined);
hook('SessionStart', { source: 'startup' });
writeStatus('idle');
statusline();

for await (const raw of readline.createInterface({ input: process.stdin })) {
  const line = raw.trim();
  if (line === '/exit') {
    hook('SessionEnd', { reason: 'prompt_input_exit' });
    rmSync(statusFile, { force: true });
    if (patch === '997') { await new Promise(() => {}); }
    process.exit(0);
  } else if (line === '/model' || line.startsWith('/model ')) {
    const to = { from_model: 'fake-model', to_model: line.slice(6).trim() || 'fake-model' };
    hook('PreModelSwitch', to);
    if (patch !== '995') hook('PostModelSwitch', to);
  } else if (line === '/compact') await compact();
  else if (line.includes('step two') && patch === '998') continue;
  else if (line.includes('ccrc capture step')) await turn(line);
}
}
main().catch((e) => { console.error(e); process.exit(1); });
