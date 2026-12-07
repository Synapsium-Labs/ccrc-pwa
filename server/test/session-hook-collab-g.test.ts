// Collaboration G (design 2026-12-01 §2.2, §3.2, §6.1 to §6.3, §8; plan 2026-12-04 Tasks 4 to 6): the session hook's
// groundwork. Every deny names its arm from `shared/hook-deny-arms.ts`; a deny sends one `deny` report with the arm, the
// tool and the rule word, never the command; on the main thread the marker's `loop` folds a repeated deny and the third
// repeat sends one `loop` report; a child's main Stop writes its tool counts and sends `turn-end`; the work-state slot only
// asks. The hook's stdout never changes (Task 8 holds it to main's).
//
// Runs ccd/session-hook.sh for real in a fixture HOME with a RECORDING `ccrc-api` stub (each report body it reads on stdin,
// one per line). No live box, no live server, never the live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { HOOK_DENY_ARMS } from '../../shared/hook-deny-arms.js';
import { LOOP_THIRD, TOOL_NAME_MAX, TURN_END_TEXT_MAX_BYTES } from '../../shared/continuity-reports.js';
import { RUNS_ROSTER_CARD_FIELD } from '../../shared/lane-arm.js';
import { WORK_STATE_CUT_LINE, WORK_STATE_HOOK_MAX_BYTES, type WorkState } from '../../shared/work-state.js';
import { renderWorkState } from '../src/continuity/workState.js';
import { readTurnMarkMeasured } from '../src/turnmark.js';
import { localIO } from '../src/io.js';

// A mutation run points this at a mutated copy of the whole `ccd/` directory in its own temp root; nothing else sets it.
const HOOK = process.env['COLLAB_G_HOOK_UNDER_TEST'] ?? path.resolve(__dirname, '../../ccd/session-hook.sh');
const HOOK_TEXT = fs.readFileSync(HOOK, 'utf8');
const VECTORS = (JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/loop-fp/vectors.json'), 'utf8')) as {
  vectors: Array<{ source: string; tool: string; arm: string; rule: string | null; text: string; fp: string }>;
}).vectors;
const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const AGENT = 'a0000000000000001';

let home: string;
const reg = (...p: string[]): string => path.join(home, '.cc-sessions', ...p);

/** The client: records every `sessions report` body (one line each); its answer's code is the `status` file (200 by default). */
function client(): void {
  fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), [
    '#!/bin/sh',
    'printf "%s\\n" "$*" >> "$HOME/client-args"',
    '[ "$1 $2" = "sessions report" ] || exit 3',
    'cat >> "$HOME/reports.log"',
    'printf "{\\"ok\\":true}\\n"',
    'printf "http %s\\n" "$(cat "$HOME/status" 2>/dev/null || echo 200)" >&2',
    'exit 0',
  ].join('\n') + '\n', { mode: 0o755 });
}
beforeEach(() => {
  home = mkTmp('ccrc-hook-collab-g-');
  fs.mkdirSync(reg(), { recursive: true });
  fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  client();
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

type Report = Record<string, unknown>;
const reports = (): Report[] => {
  const f = path.join(home, 'reports.log');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Report) : [];
};
const of = (kind: string): Report[] => reports().filter((r) => r['kind'] === kind);
const common = { session_id: UUID, transcript_path: path.join('/rig', `${UUID}.jsonl`), cwd: path.join('/rig', 'work') };
const run = (payload: object, extraEnv: Record<string, string> = {}): string => {
  const r = spawnSyncGroup('bash', [HOOK], {
    input: JSON.stringify(payload), encoding: 'utf8', timeout: 30_000,
    env: {
      ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION, ...extraEnv,
    },
  });
  expect(r.error, 'the spawn itself did not fail').toBeUndefined();
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  return String(r.stdout);
};
/** The same run, started without waiting, so two hooks can race on one marker; resolves to the exit code. */
const runAsync = (payload: object): Promise<number | null> => new Promise((resolve, reject) => {
  const c = spawn('bash', [HOOK], {
    stdio: ['pipe', 'ignore', 'ignore'],
    env: { ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION },
  });
  c.on('error', reject);
  c.on('close', (code) => resolve(code));
  c.stdin.end(JSON.stringify(payload));
});
/** A reader in its own process that reads one file as fast as it can until `stop` exists, and counts every read that is not
 *  one whole JSON line. A writer that truncates the file and then writes into it shows such a reader an empty or cut line; a
 *  temp file and a rename never do, since a reader opens either the old file or the new one (review 4984). */
const POLL = `const fs=require('fs');const [f,stop]=process.argv.slice(1);const end=Date.now()+60000;let reads=0,torn=0,first=null;
for(;;){if(reads%32===0&&(fs.existsSync(stop)||Date.now()>end))break;let t;try{t=fs.readFileSync(f,'utf8')}catch(e){t='<'+e.code+'>'}reads++;
let ok=t.length>1&&t.indexOf('\\n')===t.length-1;if(ok){try{JSON.parse(t)}catch{ok=false}}if(!ok){torn++;if(first===null)first=t.slice(0,60)}}
process.stdout.write(JSON.stringify({reads,torn,first}))`;
const poll = (file: string, stop: string): Promise<{ reads: number; torn: number; first: string | null }> => new Promise((resolve, reject) => {
  const c = spawn(process.execPath, ['-e', POLL, file, stop], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  c.stdout.on('data', (d) => { out += String(d); });
  c.on('error', reject);
  c.on('close', () => { try { resolve(JSON.parse(out) as { reads: number; torn: number; first: string | null }); } catch (e) { reject(e); } });
});
const pre = (tool: string, input: unknown, extra: object = {}): object =>
  ({ ...common, hook_event_name: 'PreToolUse', tool_name: tool, tool_use_id: 'toolu_01', tool_input: input, ...extra });
const post = (tool: string): object => ({ ...common, hook_event_name: 'PostToolUse', tool_name: tool, tool_use_id: 'toolu_01', tool_input: {}, tool_response: {} });
/** A deny of the Fable arm, and one of the fan-out arm (rule `agent`): two arms every session has. */
const FABLE = (): object => pre('Agent', { description: 'x', prompt: 'SECRET-PROMPT words', model: 'fable' });
const NO_MODEL = (): object => pre('Agent', { description: 'x', prompt: 'SECRET-PROMPT words' });
const ALLOWED = (): object => pre('Agent', { description: 'x', prompt: 'p', model: 'opus' });
const marker = (): Record<string, unknown> => JSON.parse(fs.readFileSync(reg(`${ID}.turn.json`), 'utf8')) as Record<string, unknown>;
const loopOf = (): Record<string, unknown> | undefined => marker()['loop'] as Record<string, unknown> | undefined;
const readerOk = async (): Promise<boolean> =>
  (await readTurnMarkMeasured(localIO, reg(), ID, UUID, { startedAt: 0 })).ok;
const fpOf = (arm: string, tool: string, rule: string | null): string => VECTORS.find((v) => v.arm === arm && v.tool === tool && v.rule === rule)!.fp;

describe('the deny census: every deny site names one arm of HOOK_DENY_ARMS, both directions', () => {
  it('each `_hook_deny_json` call sets `deny_arm` on its own line, the approval park names its arm, and the ids are the list', () => {
    const lines = HOOK_TEXT.split('\n').filter((l) => !/^\s*#/.test(l));
    const calls = lines.filter((l) => l.includes('$(_hook_deny_json '));
    const ids = calls.map((l) => /\bdeny_arm=([a-z-]+)/.exec(l)?.[1] ?? `(none on: ${l.trim().slice(0, 80)})`);
    const park = /^_apr_park_print\(\) \{[\s\S]*?^\}/m.exec(HOOK_TEXT)?.[0] ?? '';
    const parkId = /\bdeny_arm=([a-z-]+)/.exec(park)?.[1];
    expect(parkId).toBe('approval-park');
    const all = [...ids, parkId!];
    expect([...all].sort()).toEqual([...HOOK_DENY_ARMS].sort());
    expect(new Set(all).size, 'each arm is named at one site').toBe(all.length);
  });
});

describe('the deny report', () => {
  for (const row of ['plain', 'child'] as const) {
    it(`a denied call on a ${row} row sends exactly one deny body, with exactly its seven keys and never the command`, () => {
      if (row === 'child') fs.writeFileSync(reg(`${ID}.child`), '11\n');
      const out = run(FABLE());
      expect(out).toContain('"permissionDecision":"deny"');
      expect(reports()).toHaveLength(1);
      const [d] = of('deny');
      expect(Object.keys(d!).sort()).toEqual(['arm', 'at', 'fromId', 'fromUuid', 'kind', 'rule', 'tool']);
      expect(d).toMatchObject({ kind: 'deny', arm: 'fable-model', tool: 'Agent', rule: null, fromId: ID, fromUuid: UUID });
      expect(typeof d!['at']).toBe('number');
      expect(fs.readFileSync(path.join(home, 'reports.log'), 'utf8')).not.toContain('SECRET-PROMPT');
    });
  }
  it('the arm\'s rule word rides the report where the arm holds one (the fan-out case)', () => {
    run(NO_MODEL());
    expect(of('deny')).toEqual([expect.objectContaining({ arm: 'fan-out-model', tool: 'Agent', rule: 'agent' })]);
  });
  it('an allowed call sends nothing and starts no client', () => {
    expect(run(ALLOWED())).not.toContain('"permissionDecision":"deny"');
    expect(reports()).toEqual([]);
    expect(fs.existsSync(path.join(home, 'client-args'))).toBe(false);
  });
  it('a joined subagent\'s deny is reported too, and leaves the loop state untouched (Q5)', () => {
    fs.writeFileSync(reg(`${ID}.joined`), `${AGENT}\n`);
    run(ALLOWED());   // the main thread's working line, which a fold would write into
    expect(marker()['state']).toBe('working');
    run(pre('Agent', { description: 'x', prompt: 'p', model: 'fable' }, { agent_id: AGENT, agent_type: 'general-purpose' }));
    expect(of('deny')).toHaveLength(1);
    expect(loopOf()).toBeUndefined();
  });
  it('a server that refuses the body (400) leaves no spool file and the same stdout', () => {
    const ok = run(FABLE());
    fs.writeFileSync(path.join(home, 'status'), '400');
    const refused = run(FABLE());
    expect(refused).toBe(ok);
    expect(fs.readdirSync(reg()).filter((f) => /spool/.test(f))).toEqual([]);
  });
});

describe('the loop state (main thread, from denies)', () => {
  it('the same deny twice is n 2 and no loop report; the third is n 3 and one loop report; the fourth sends none', async () => {
    run(FABLE());
    run(FABLE());
    expect(loopOf()).toMatchObject({ fp: fpOf('fable-model', 'Agent', null), n: 2, source: 'deny', tool: 'Agent' });
    expect(of('loop')).toEqual([]);
    expect(await readerOk()).toBe(true);
    run(FABLE());
    expect(loopOf()!['n']).toBe(LOOP_THIRD);
    const [l] = of('loop');
    expect(of('loop')).toHaveLength(1);
    expect(Object.keys(l!).sort()).toEqual(['at', 'firstAt', 'fp', 'fromId', 'fromUuid', 'kind', 'lastAt', 'n', 'source', 'tool']);
    expect(l).toMatchObject({ fp: fpOf('fable-model', 'Agent', null), n: 3, source: 'deny', tool: 'Agent', fromId: ID, fromUuid: UUID });
    expect(Number(l!['firstAt'])).toBeLessThanOrEqual(Number(l!['lastAt']));
    run(FABLE());
    expect(loopOf()!['n']).toBe(4);
    expect(of('loop')).toHaveLength(1);
    expect(of('deny')).toHaveLength(4);
    expect(await readerOk()).toBe(true);
  });
  it('a different deny between them starts again at 1', () => {
    run(FABLE()); run(FABLE());
    run(NO_MODEL());
    expect(loopOf()).toMatchObject({ fp: fpOf('fan-out-model', 'Agent', 'agent'), n: 1 });
    run(FABLE());
    expect(loopOf()).toMatchObject({ fp: fpOf('fable-model', 'Agent', null), n: 1 });
  });
  it('a PostToolUse of the same tool drops the loop; one of another tool keeps it', async () => {
    run(FABLE()); run(FABLE());
    run(post('Bash'));
    expect(loopOf()).toMatchObject({ n: 2 });
    run(post('Agent'));
    expect(loopOf()).toBeUndefined();
    expect(await readerOk()).toBe(true);
  });
  it('the loop survives a done and a working of the same session, and a clear drops it', async () => {
    run(FABLE()); run(FABLE());
    run({ ...common, hook_event_name: 'Stop', stop_hook_active: false });
    expect(marker()['state']).toBe('done');
    expect(loopOf()).toMatchObject({ n: 2 });
    run({ ...common, hook_event_name: 'UserPromptSubmit', prompt: 'next' });
    expect(marker()['state']).toBe('working');
    expect(loopOf()).toMatchObject({ n: 2 });
    run(FABLE());
    expect(loopOf()).toMatchObject({ n: 3 });
    expect(await readerOk()).toBe(true);
    run({ ...common, hook_event_name: 'SessionStart', source: 'clear' });
    expect(loopOf()).toBeUndefined();
  });
  it('another session\'s line carries no loop: a new session id starts without one', () => {
    run(FABLE()); run(FABLE());
    run({ ...common, session_id: '00000000-0000-4000-8000-000000000002', hook_event_name: 'UserPromptSubmit', prompt: 'p' },
      { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000002' });
    expect(marker()['sessionId']).toBe('00000000-0000-4000-8000-000000000002');
    expect(loopOf()).toBeUndefined();
  });
  it('the fold writes nothing for a tool name longer than a report\'s (TOOL_NAME_MAX), so the line stays readable', () => {
    const program = /^TURN_MARK_PROGRAM='([^']*)'$/m.exec(HOOK_TEXT)?.[1];
    expect(program).toBeTruthy();
    const prev = JSON.stringify({ v: 1, sessionId: UUID, state: 'working', event: 'UserPromptSubmit', at: 1_000, turnAt: 1_000, stopAt: null,
      bg: -1, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: -1, failAts: [] });
    const fold = (tool: string): string => spawnSync('jq', ['-cn', '--arg', 'prev', prev, '--arg', 'kind', 'loop', '--arg', 'sid', UUID, '--arg', 'ev', 'PreToolUse',
      '--argjson', 'at', '2000', '--argjson', 'bg', '-1', '--argjson', 'crons', '-1', '--arg', 'bgk', '', '--arg', 'bgi', '', '--arg', 'err', '',
      '--arg', 'lfp', '0123456789abcdef', '--arg', 'ltool', tool, program!], { encoding: 'utf8' }).stdout;
    expect((JSON.parse(fold('é'.repeat(TOOL_NAME_MAX))) as { loop: { tool: string } }).loop.tool).toBe('é'.repeat(TOOL_NAME_MAX));
    expect(fold('x'.repeat(TOOL_NAME_MAX + 1))).toBe('');
    expect(fold('x'.repeat(5_000))).toBe('');
  });
  // Review Focus 5 of the plan, promised in Task 4 (review 4958 F2): two hooks on one marker, unlocked, as main's writers are. The
  // write is a temp file and a rename, so the line is always one writer's whole line; a fold another write overtakes only lowers n.
  // A reader polls the marker all through the race (review 4984), so a write that is not atomic goes red on what it shows a reader.
  for (const [name, other] of [['a done write', 'stop'], ['a reset of the loop\'s tool', 'reset']] as const) {
    it(`two hooks racing on one marker, deny folds beside ${name}: every line stays whole and readable, a lost fold only lowers n`, async () => {
      const FOLDS = 3;
      run({ ...common, hook_event_name: 'SessionStart', source: 'clear' });
      const stop = path.join(home, 'poll.stop');
      const reader = poll(reg(`${ID}.turn.json`), stop);
      try {
        for (let round = 0; round < 4; round++) {
          run({ ...common, hook_event_name: 'SessionStart', source: 'clear' });
          run(ALLOWED());
          const racer = other === 'stop' ? { ...common, hook_event_name: 'Stop', stop_hook_active: false } : post('Agent');
          const codes = await Promise.all([...Array.from({ length: FOLDS }, () => runAsync(FABLE())), runAsync(racer)]);
          expect(codes, 'the hook contract: exit 0 on every path').toEqual(Array(FOLDS + 1).fill(0));
          const line = fs.readFileSync(reg(`${ID}.turn.json`), 'utf8');
          expect(line.split('\n').filter((l) => l !== ''), 'one line').toHaveLength(1);
          const m = JSON.parse(line) as Record<string, unknown>;
          expect(m).toMatchObject({ v: 1, sessionId: UUID });
          expect(['working', 'done']).toContain(m['state']);
          expect(await readerOk(), `round ${round}: the reader reads it`).toBe(true);
          const loop = m['loop'] as Record<string, unknown> | undefined;
          if (loop !== undefined) {
            expect(loop).toMatchObject({ fp: fpOf('fable-model', 'Agent', null), source: 'deny', tool: 'Agent' });
            expect(Number.isInteger(loop['n']) && Number(loop['n']) >= 1 && Number(loop['n']) <= FOLDS, `n ${String(loop['n'])}`).toBe(true);
          }
          expect(of('deny'), 'every deny is still reported').toHaveLength(FOLDS * (round + 1));
          expect(fs.readdirSync(reg()).filter((f) => f.endsWith('.hook-write.tmp')), 'no temp file left').toEqual([]);
        }
      } finally {
        fs.writeFileSync(stop, '');
      }
      const seen = await reader;
      expect(seen.reads, 'the reader read all through the race').toBeGreaterThan(100);
      expect({ torn: seen.torn, first: seen.first }, 'every read the reader made was one whole line').toEqual({ torn: 0, first: null });
    }, 60_000);
  }
  it('a line with no loop is the line main writes: no loop key, no count key', () => {
    run(ALLOWED());
    expect(Object.keys(marker())).not.toContain('loop');
    run({ ...common, hook_event_name: 'Stop', stop_hook_active: false });
    expect(Object.keys(marker()).filter((k) => ['loop', 'tools', 'plumb'].includes(k))).toEqual([]);
  });
});

describe('the loop fingerprint vectors', () => {
  const fpJq = /^LOOP_FP_JQ='([^']*)'$/m.exec(HOOK_TEXT)?.[1] ?? '';
  const textOf = (tool: string, arm: string, rule: string | null): string => {
    const r = spawnSync('jq', ['-rn', '--arg', 't', tool, '--arg', 'a', arm, '--arg', 'r', rule ?? '', `${fpJq}loop_fp_text("deny"; $t; $a; $r)`], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    return r.stdout.replace(/\n$/, '');
  };
  it('the hook\'s program gives every vector\'s text, and the first 16 hex of its sha256 is the vector\'s fp', () => {
    expect(fpJq).toContain('def loop_fp_text');
    for (const v of VECTORS) {
      expect(textOf(v.tool, v.arm, v.rule), v.text).toBe(v.text);
      expect(createHash('sha256').update(v.text).digest('hex').slice(0, 16), v.text).toBe(v.fp);
    }
  });
  it('the cut is 120 characters, not bytes, and rules that differ only past it give one fingerprint', () => {
    const t = textOf('é'.repeat(118), 'graph-gate', null);
    expect(t).toBe(`deny\n${'é'.repeat(115)}`);
    const long = VECTORS.filter((v) => v.tool.length > 100);
    expect(long.map((v) => v.rule)).toEqual(['prune', 'build']);
    expect(new Set(long.map((v) => v.fp)).size).toBe(1);
  });
  it('the hook end to end: a Fable deny\'s marker fingerprint is the vector\'s', () => {
    run(FABLE());
    expect(loopOf()!['fp']).toBe(fpOf('fable-model', 'Agent', null));
  });
});

// TASK 5: a child's main-thread Stop reads the turn once, before the done marker: its counts join the `done` line, and one `turn-end`
// body is sent after the marker, beside the reply arm, with the arm's own key kept in `$REG/<id>.turnendkey`. Nothing spools (Q7).
describe('the turn-end report and the turn\'s tool counts (a child\'s main-thread Stop)', () => {
  const TU = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const tx = (): string => path.join(home, 'transcript.jsonl');
  const transcript = (rows: object[]): void => { fs.writeFileSync(tx(), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); };
  const u = (n: number, content: unknown): object => ({ type: 'user', uuid: TU(n), message: { role: 'user', content } });
  const a = (n: number, content: unknown[]): object => ({ type: 'assistant', uuid: TU(n), message: { role: 'assistant', stop_reason: 'end_turn', content } });
  const call = (id: string, command: string): object => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
  const said = (t: string): object => ({ type: 'text', text: t });
  /** One turn: a prompt, a work call and a plumbing call, then the reply's text. */
  const TURN = (): object[] => [u(1, 'the prompt'), a(2, [call('c1', 'npm test'), call('c2', '~/.local/bin/ccrc-api mail inbox')]),
    u(3, [{ type: 'tool_result', tool_use_id: 'c1', content: 'ok' }]), a(4, [said('done')])];
  const stop = (extra: object = {}): object => ({ ...common, hook_event_name: 'Stop', transcript_path: tx(), stop_hook_active: false, ...extra });
  const child = (): void => { fs.writeFileSync(reg(`${ID}.child`), '11\n'); };

  it('the hook\'s bound is the shared one', () => {
    expect(/^TURN_END_TEXT_MAX_BYTES=(\d+)/m.exec(HOOK_TEXT)?.[1]).toBe(String(TURN_END_TEXT_MAX_BYTES));
  });

  it('writes `tools` and `plumb` in the done line and sends one turn-end with exactly its keys; the key is kept, owner-only', () => {
    child();
    transcript(TURN());
    run(stop());
    const m = marker();
    expect(m).toMatchObject({ state: 'done', tools: 1, plumb: 1 });
    const t = of('turn-end');
    expect(reports(), 'one body, the turn-end').toHaveLength(1);
    expect(Object.keys(t[0]!)).toEqual(['kind', 'word', 'text', 'truncated', 'tools', 'plumb', 'stopAt', 'fromId', 'fromUuid', 'at']);
    expect(t[0]).toMatchObject({ kind: 'turn-end', word: 'text', text: 'done', truncated: false, tools: 1, plumb: 1, stopAt: m['stopAt'], fromId: ID, fromUuid: UUID });
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(4)}\n`);
    expect(fs.statSync(reg(`${ID}.turnendkey`)).mode & 0o777).toBe(0o600);
  });

  it('the next Stop begins after the kept key: a turn a task notice opens does not re-report the earlier one', () => {
    child();
    transcript(TURN());
    run(stop());
    transcript([...TURN(), u(5, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>'), a(6, [said('later')])]);
    run(stop());
    expect(of('turn-end').map((r) => [r['text'], r['tools'], r['plumb']])).toEqual([['done', 1, 1], ['later', 0, 0]]);
    expect(marker()).toMatchObject({ tools: 0, plumb: 0 });
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(6)}\n`);
  });

  it('a plain row\'s Stop reads nothing, writes no counts and sends nothing', () => {
    transcript(TURN());
    run(stop());
    expect(marker()['state']).toBe('done');
    expect(Object.keys(marker())).not.toContain('tools');
    expect(reports()).toEqual([]);
    expect(fs.existsSync(reg(`${ID}.turnendkey`))).toBe(false);
  });

  it('a SubagentStop, and a joined subagent\'s Stop, send nothing', () => {
    child();
    transcript(TURN());
    fs.writeFileSync(reg(`${ID}.joined`), `${AGENT}\n`);
    run({ ...stop(), hook_event_name: 'SubagentStop', agent_id: AGENT, agent_type: 'general-purpose' });
    run(stop({ agent_id: AGENT, agent_type: 'general-purpose' }));
    expect(reports()).toEqual([]);
  });

  it('a start not in the tail sends no counts, and the marker has none', () => {
    child();
    transcript([a(2, [call('c1', 'npm test')]), a(4, [said('the tail of an older turn')])]);
    run(stop());
    expect(of('turn-end')).toEqual([expect.objectContaining({ word: 'start-not-in-tail' })]);
    expect(Object.keys(of('turn-end')[0]!)).not.toContain('tools');
    expect(Object.keys(of('turn-end')[0]!)).not.toContain('plumb');
    expect(Object.keys(marker())).not.toContain('tools');
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8'), 'the key moves to the newest assistant row').toBe(`${TU(4)}\n`);
  });

  it('the Overlord\'s reply arm is unchanged beside it: a door\'s plain row sends its reply and no turn-end; a door\'s child the reverse', () => {
    const door = { CCRC_DOOR_NONCE_SHA256: 'ab'.repeat(32) };
    transcript(TURN());
    run(stop(), door);
    expect(reports().map((r) => r['kind'])).toEqual(['reply']);
    expect(Object.keys(of('reply')[0]!)).toEqual(['kind', 'entryUuid', 'turnAt', 'text', 'truncated', 'answers', 'opener', 'carries', 'fromId', 'at', 'fromUuid']);
    expect(fs.existsSync(reg(`${ID}.replyspool`)), 'a 200 spools nothing').toBe(false);
    fs.rmSync(path.join(home, 'reports.log'));
    child();
    transcript([...TURN(), u(5, 'the next prompt'), a(6, [said('a reply the reply arm would send')])]);   // a new turn after the kept reply key
    run(stop(), door);
    expect(reports().map((r) => r['kind'])).toEqual(['turn-end']);
  });

  it('the hook\'s stdout on Stop is the same with the arm reading as without it', () => {
    child();
    const without = run(stop());   // no transcript: the arm reads nothing
    transcript(TURN());
    expect(run(stop())).toBe(without);
    expect(of('turn-end')).toHaveLength(1);
  });

  it('a 400 answer leaves no spool, and the key is still kept (nothing is resent)', () => {
    child();
    transcript(TURN());
    fs.writeFileSync(path.join(home, 'status'), '400');
    run(stop());
    expect(of('turn-end')).toHaveLength(1);
    expect(fs.readdirSync(reg()).filter((f) => /spool|\.turnendkey\d/.test(f))).toEqual([]);
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(4)}\n`);
  });

  // X5 (plan 2026-12-05 Task 1, D-9411 to D-9413): the arm reads the previous Stop's stamp from the marker line, before this Stop's
  // done line replaces it, and hands it to the jq as `$since`; the body carries it as `sinceAt`.
  describe('the previous Stop\'s stamp: `sinceAt` (X5a, X5c)', () => {
    const markerLine = (over: object): void => {
      fs.writeFileSync(reg(`${ID}.turn.json`), JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: 1, turnAt: null, stopAt: null, bg: -1, bgKinds: '',
        bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: -1, failAts: [], ...over }) + '\n');
    };
    const sinceOf = (): unknown => of('turn-end')[0]!['sinceAt'];

    it('a Stop after an earlier done line of the same session sends `sinceAt` equal to that line\'s stopAt, after `stopAt`', () => {
      child();
      transcript(TURN());
      run(stop());
      const first = marker()['stopAt'];
      expect(typeof first).toBe('number');
      transcript([...TURN(), u(5, 'the next prompt'), a(6, [said('later')])]);
      run(stop());
      const t = of('turn-end');
      expect(Object.keys(t[0]!), 'the first Stop knew no earlier one').not.toContain('sinceAt');
      expect(t[1]).toMatchObject({ word: 'text', text: 'later', sinceAt: first });
      expect(Object.keys(t[1]!)).toEqual(['kind', 'word', 'text', 'truncated', 'tools', 'plumb', 'stopAt', 'sinceAt', 'fromId', 'fromUuid', 'at']);
    });

    it('a Stop after a `failed` line sends that failed Stop\'s stopAt (the failed turn runs no turn-end arm of its own)', () => {
      child();
      markerLine({ state: 'failed', event: 'StopFailure', stopAt: 123456, err: 'server_error' });
      transcript(TURN());
      run(stop());
      expect(sinceOf()).toBe(123456);
    });

    for (const [name, line] of [
      ['a clear line (stopAt null)', { state: 'done', event: 'SessionStart', stopAt: null }],
      ['a foreign session\'s line', { sessionId: '11111111-1111-4111-8111-111111111111', stopAt: 123456 }],
    ] as const) {
      it(`after ${name}: no sinceAt`, () => {
        child();
        markerLine(line);
        transcript(TURN());
        run(stop());
        expect(of('turn-end')).toHaveLength(1);
        expect(Object.keys(of('turn-end')[0]!)).not.toContain('sinceAt');
      });
    }

    it('with no marker at all: no sinceAt', () => {
      child();
      transcript(TURN());
      run(stop());
      expect(Object.keys(of('turn-end')[0]!)).not.toContain('sinceAt');
    });

    it('a marker that is a symlink is not read: no sinceAt (review 5090 A4)', () => {
      child();
      markerLine({ stopAt: 123456 });
      fs.renameSync(reg(`${ID}.turn.json`), reg(`${ID}.elsewhere.json`));
      fs.symlinkSync(reg(`${ID}.elsewhere.json`), reg(`${ID}.turn.json`));
      transcript(TURN());
      run(stop());
      expect(of('turn-end')).toHaveLength(1);
      expect(Object.keys(of('turn-end')[0]!)).not.toContain('sinceAt');
    });

    it('X5a through the hook: no key, a notice opened the turn, the previous Stop after its prompt: start-not-in-tail, never the earlier text', () => {
      child();
      const at = (row: object, sec: number): object => ({ ...row, timestamp: new Date(sec * 1000).toISOString() });
      markerLine({ stopAt: 15000 });
      transcript([at(u(1, 'the prompt'), 10), at(a(2, [said('A')]), 12), at(u(5, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>'), 20), at(a(6, [said('reply B')]), 22)]);
      run(stop());
      expect(of('turn-end')).toEqual([expect.objectContaining({ word: 'start-not-in-tail', sinceAt: 15000 })]);
      expect(JSON.stringify(of('turn-end'))).not.toContain('reply B');
      // One refusal, not a run of them: the key moved to the newest assistant row, so the next turn is read from it.
      expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(6)}\n`);
      transcript([at(u(1, 'the prompt'), 10), at(a(2, [said('A')]), 12), at(u(5, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>'), 20),
        at(a(6, [said('reply B')]), 22), at(u(7, '<task-notification><task-id>b2</task-id><status>completed</status></task-notification>'), 30), at(a(8, [said('reply C')]), 32)]);
      run(stop());
      expect(of('turn-end').map((r) => [r['word'], r['text']])).toEqual([['start-not-in-tail', undefined], ['text', 'reply C']]);
    });

    it('X5b through the hook: a repeated Stop over the same rows sends no body, keeps the key, and its done line has no counts', () => {
      child();
      transcript(TURN());
      run(stop());
      expect(of('turn-end')).toHaveLength(1);
      expect(marker()).toMatchObject({ tools: 1, plumb: 1 });
      run(stop());
      expect(of('turn-end'), 'nothing new: nothing sent').toHaveLength(1);
      expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8'), 'the key stands').toBe(`${TU(4)}\n`);
      expect(marker()['state']).toBe('done');
      expect(Object.keys(marker()), 'unmeasured, never 0').not.toContain('tools');
    });

    // `tet_word` (F4): the read's outcome in one shell word, for the marker's other readers. The function is cut from the hook and run alone.
    describe('`tet_word`, the function run alone', () => {
      const fnBody = (): string => {
        const m = /^_hook_turn_end_read\(\) \{[^]*?\n\}\n/m.exec(HOOK_TEXT);
        expect(m, 'the function is in the hook').not.toBeNull();
        return m![0];
      };
      const word = (rows: object[], opts: { key?: string; marker?: object; child?: boolean; failJq?: boolean; path?: string } = {}): string => {
        const dir = mkTmp('ccrc-tet-word-');
        const regDir = path.join(dir, 'reg');
        fs.mkdirSync(regDir);
        fs.writeFileSync(path.join(dir, 't.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
        if (opts.child !== false) fs.writeFileSync(path.join(regDir, `${ID}.child`), '11\n');
        if (opts.key) fs.writeFileSync(path.join(regDir, `${ID}.turnendkey`), `${opts.key}\n`);
        if (opts.marker) fs.writeFileSync(path.join(regDir, `${ID}.turn.json`), JSON.stringify({ v: 1, sessionId: UUID, state: 'done', stopAt: null, ...opts.marker }) + '\n');
        const script = [
          `REG=./reg; id=${ID}; event=Stop; paid=''; msid=${UUID}; hts=99999999; REPLY_READ_MAX_BYTES=262144; REPORT_TIMEOUT_S=5; TURN_END_TEXT_MAX_BYTES=16384`,
          `ROSTER_CARD_LIB=${JSON.stringify(path.join(path.dirname(HOOK), 'lib'))}; payload='{"transcript_path":"'"$PWD"'/${opts.path ?? 't.jsonl'}"}'`,
          '_hook_timeout() { shift; "$@"; }',
          ...(opts.failJq ? ['jq() { case "$*" in *turn_end_report*) return 1 ;; esac; command jq "$@"; }'] : []),
          'TET_BODY="" TET_KEY="" tet_tools="" tet_plumb="" tet_cut="" tet_word=""',
          fnBody(), '_hook_turn_end_read', 'printf "%s" "$tet_word"',
        ].join('\n');
        fs.writeFileSync(path.join(dir, 'probe.sh'), `${script}\n`);
        const r = spawnSync('/bin/bash', ['probe.sh'], { cwd: dir, encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '' } });
        expect(r.status, r.stderr).toBe(0);
        fs.rmSync(dir, { recursive: true, force: true });
        return r.stdout;
      };

      it('`text` on a plain turn, `nothing` on the X5b window, `start-not-in-tail` on the X5a one, `no-text` on a silent prompt', () => {
        expect(word(TURN())).toBe('text');
        expect(word(TURN(), { key: TU(4) })).toBe('nothing');
        const at = (row: object, sec: number): object => ({ ...row, timestamp: new Date(sec * 1000).toISOString() });
        expect(word([at(u(1, 'p'), 10), at(a(2, [said('A')]), 12)], { marker: { stopAt: 15000 } })).toBe('start-not-in-tail');
        expect(word([at(u(1, 'p'), 10), at(a(2, [said('A')]), 12)], { marker: { stopAt: 5000 } })).toBe('text');
        expect(word([u(1, 'p')])).toBe('no-text');
      });

      it('a foreign session\'s marker line gives no since: the same rows read as text', () => {
        const at = (row: object, sec: number): object => ({ ...row, timestamp: new Date(sec * 1000).toISOString() });
        expect(word([at(u(1, 'p'), 10), at(a(2, [said('A')]), 12)], { marker: { sessionId: '11111111-1111-4111-8111-111111111111', stopAt: 15000 } })).toBe('text');
      });

      it('empty when the read failed, when it could not start and when the row is not a child\'s', () => {
        expect(word(TURN(), { failJq: true })).toBe('');
        expect(word(TURN(), { path: 'absent.jsonl' })).toBe('');
        expect(word(TURN(), { child: false })).toBe('');
      });
    });
  });

  // Review 4958 F1: the read is bounded in work, and a read that fails or passes its deadline is not paid again on the next Stop.
  it('counts past the turn\'s budget are cut: `toolsCut` on the body and on the done line, after the counts', async () => {
    child();
    const big = (i: number): object => call(`b${i}`, `~/.local/bin/ccrc-api mail list --to ${'a'.repeat(8000)}`);
    transcript([u(1, 'the prompt'), a(2, Array.from({ length: 6 }, (_, i) => big(i))), a(4, [said('done')])]);
    run(stop());
    const [t] = of('turn-end');
    expect(Object.keys(t!)).toEqual(['kind', 'word', 'text', 'truncated', 'tools', 'plumb', 'toolsCut', 'stopAt', 'fromId', 'fromUuid', 'at']);
    expect(t).toMatchObject({ tools: 2, plumb: 4, toolsCut: true });   // four commands of about 8 KiB fit the 32 KiB budget
    expect(marker()).toMatchObject({ state: 'done', tools: 2, plumb: 4, toolsCut: true });
    expect(Object.keys(marker()).slice(-3)).toEqual(['tools', 'plumb', 'toolsCut']);
    expect(await readerOk()).toBe(true);
  });

  it('a read past its deadline sends nothing, writes no counts, and records its span as skipped: the next Stop reads only what follows', () => {
    child();
    transcript(TURN());
    run(stop());
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(4)}\n`);
    // A `jq` first on PATH that hangs on the turn-end read only (`exec`, so the deadline's kill ends it), and runs the real one otherwise.
    const realJq = spawnSync('sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim();
    expect(realJq).not.toBe('');
    fs.writeFileSync(path.join(home, 'bin', 'jq'), `#!/bin/sh\ncase "$*" in *turn_end_report*) exec sleep 30 ;; esac\nexec '${realJq}' "$@"\n`, { mode: 0o755 });
    const notice = (n: number): object => u(n, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>');
    const slow = [...TURN(), notice(5), a(6, [call('c3', 'npm test'), said('later')])];
    transcript(slow);
    const t0 = Date.now();
    run(stop());
    expect(Date.now() - t0, 'one bounded read, then the skip read').toBeLessThan(15_000);
    expect(of('turn-end'), 'the slow turn sent nothing').toHaveLength(1);
    expect(marker()['state']).toBe('done');
    expect(Object.keys(marker()), 'no counts were measured').not.toContain('tools');
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8'), 'the span is skipped: the key is its last assistant row').toBe(`${TU(6)}\n`);
    fs.rmSync(path.join(home, 'bin', 'jq'));
    transcript([...slow, notice(7), a(8, [said('next')])]);
    run(stop());
    expect(of('turn-end').map((r) => [r['text'], r['tools'], r['plumb']]), 'the next Stop reads after the skipped span').toEqual([['done', 1, 1], ['next', 0, 0]]);
    expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8')).toBe(`${TU(8)}\n`);
  }, 60_000);

  // Review 4984 A1: the skip read is bounded too (1 s), and its `-` answer (no assistant row in the window) moves no key.
  for (const [name, arm] of [['hangs too', 'exec sleep 30'], ['answers `-`', 'cat >/dev/null; echo -; exit 0']] as const) {
    it(`a read past its deadline whose skip read ${name}: the Stop still ends in bounded time, sends nothing and keeps the old key`, () => {
      child();
      transcript(TURN());
      run(stop());
      const realJq = spawnSync('sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim();
      expect(realJq).not.toBe('');
      fs.writeFileSync(path.join(home, 'bin', 'jq'),
        `#!/bin/sh\ncase "$*" in *turn_end_report*) exec sleep 30 ;; *turn_end_skip_key*) ${arm} ;; esac\nexec '${realJq}' "$@"\n`, { mode: 0o755 });
      transcript([...TURN(), u(5, 'more'), a(6, [said('later')])]);
      const t0 = Date.now();
      run(stop());
      expect(Date.now() - t0, 'the 3 s read, then the 1 s skip read, never the stub\'s 30 s').toBeLessThan(15_000);
      expect(of('turn-end'), 'the slow turn sent nothing').toHaveLength(1);
      expect(marker()['state']).toBe('done');
      expect(fs.readFileSync(reg(`${ID}.turnendkey`), 'utf8'), 'no key was read, so the old one stands').toBe(`${TU(4)}\n`);
    }, 60_000);
  }
});

// TASK 6: the work-state slot's eligibility, and the slot, which only asks (D-9332): no server advertises `work-state-v1` yet.
describe('the work-state slot (it only asks)', () => {
  const ELIGIBLE = /^_hook_work_state_eligible\(\) \{[\s\S]*?^\}/m.exec(HOOK_TEXT)?.[0] ?? '';
  /** The predicate run alone, as the hook's own globals set it. */
  const eligible = (o: { paid?: string; child?: boolean; cardOff?: boolean; generation?: boolean }): boolean => {
    if (o.child) fs.writeFileSync(reg(`${ID}.child`), '11\n');
    if (o.generation === false) fs.rmSync(reg(`${ID}.generation`));
    const off = path.join(home, 'card-off');
    if (o.cardOff) fs.writeFileSync(off, '');
    const r = spawnSync('bash', ['-c', `${ELIGIBLE}\n_hook_work_state_eligible`], {
      encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '', paid: o.paid ?? '', CCRC_CARD_OFF: off, REG: reg(), id: ID },
    });
    for (const f of [reg(`${ID}.child`), off]) fs.rmSync(f, { force: true });
    if (o.generation === false) fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
    return r.status === 0;
  };
  const caps = (): void => {
    fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    fs.writeFileSync(path.join(home, '.ccrc', 'server-caps'), `at ${Math.floor(Date.now() / 1000)}\ncaps work-state-v1\nend\n`);
  };
  const start = (source: string): object => ({ ...common, hook_event_name: 'SessionStart', source });
  const args = (): string => { const f = path.join(home, 'client-args'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };

  it('is eligible on a child\'s main row and a plain main row; not on a subagent event, with the card kill switch, or with no row', () => {
    expect(ELIGIBLE).not.toBe('');
    expect(eligible({ child: true })).toBe(true);
    expect(eligible({})).toBe(true);
    expect(eligible({ paid: '1' })).toBe(false);
    expect(eligible({ cardOff: true })).toBe(false);
    expect(eligible({ generation: false })).toBe(false);
  });

  it('the slot asks only on compact, resume and clear: eligibility, no anchor served, the word, then the one read', () => {
    const slot = /^\s*case "\$src" in ([a-z|]+)\) \{ _hook_work_state_eligible && _hook_work_state_uncarded && _hook_server_cap ([a-z0-9-]+) && _hook_work_state_fetch; \} \|\| true ;; esac$/m.exec(HOOK_TEXT);
    expect(slot?.[1]).toBe('compact|resume|clear');
    expect(slot?.[2]).toBe('work-state-v1');
  });

  it('with `work-state-v1` advertised and a client that has no work-state answer, a start prints what it prints without it (the one extra call is the read)', () => {
    caps();
    const without = run(start('resume'));
    fs.rmSync(path.join(home, '.ccrc', 'server-caps'));
    expect(without).toBe(run(start('resume')));
  });
});

// TASK 8: the hook prints the state (plan 2026-12-05 Task 8; design 2026-12-01 §3.5). A recording client answers `work-state show
// --hook`, `card --anchor` and `runs list` from files in the fixture HOME, each after the delay a file names.
describe('the work-state slot prints the state', () => {
  const WS = 'ccrc-work-state: phase working; the thread: finish task 8.';
  const LIVE = (text = WS): string => JSON.stringify({ ok: true, part: 'work-state', text });
  const ANCHOR = 'ccrc-anchor: you are lane-a.';
  const put = (name: string, body: string): void => { fs.writeFileSync(path.join(home, name), body); };
  const caps = (): void => {
    fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    fs.writeFileSync(path.join(home, '.ccrc', 'server-caps'), `at ${Math.floor(Date.now() / 1000)}\ncaps work-state-v1\nend\n`);
  };
  const stub = (): void => {
    fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> "$HOME/client-args"',
      'case "$1 $2" in',
      '  "work-state show") [ -f "$HOME/ws-sleep" ] && sleep "$(cat "$HOME/ws-sleep")"; [ -f "$HOME/ws-rc" ] && { cat "$HOME/ws-body" 2>/dev/null; exit "$(cat "$HOME/ws-rc")"; }; cat "$HOME/ws-body" 2>/dev/null ;;',
      '  "runs list") [ -f "$HOME/runs-sleep" ] && sleep "$(cat "$HOME/runs-sleep")"; cat "$HOME/runs-body" 2>/dev/null ;;',
      '  "card --anchor") [ -f "$HOME/card-sleep" ] && sleep "$(cat "$HOME/card-sleep")"; cat "$HOME/card-body" 2>/dev/null ;;',
      '  "sessions report") cat > /dev/null; printf "{\\"ok\\":true}\\n"; echo "http 200" >&2 ;;',
      '  *) exit 3 ;;',
      'esac',
    ].join('\n') + '\n', { mode: 0o755 });
  };
  const start = (source: string, extra: object = {}): object => ({ ...common, hook_event_name: 'SessionStart', source, ...extra });
  const calls = (): string[] => {
    const f = path.join(home, 'client-args');
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => l !== '') : [];
  };
  const asked = (): boolean => calls().some((c) => c.startsWith('work-state show'));
  const ctx = (out: string): string => out === '' ? '' : ((JSON.parse(out) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput.additionalContext);
  const row = (kind: 'child' | 'plain'): void => { if (kind === 'child') fs.writeFileSync(reg(`${ID}.child`), '11\n'); };
  beforeEach(() => { stub(); });

  for (const kind of ['child', 'plain'] as const) {
    describe(`on a ${kind} row`, () => {
      beforeEach(() => { row(kind); });

      it('resume and clear, with an anchor to serve: a child prints the state; a row the anchor served prints the anchor alone', () => {
        caps(); put('ws-body', LIVE()); put('card-body', JSON.stringify({ ok: true, part: 'anchor', form: 'start', text: ANCHOR }));
        for (const source of ['resume', 'clear']) {
          const out = run(start(source));
          expect(JSON.parse(out).hookSpecificOutput.hookEventName).toBe('SessionStart');
          // A child is no anchor's reader (the roster card's rule), so its context is the state alone. A row the anchor was
          // served to reads its state on the card the anchor names, so the slot does not print it a second time (F1).
          expect(ctx(out), source).toBe(kind === 'plain' ? ANCHOR : WS);
        }
      });

      it('with no anchor the state is first, then the rest', () => {
        caps(); put('ws-body', LIVE());
        const c = ctx(run(start('resume')));
        expect(c.startsWith(`${WS}\n`) || c === WS).toBe(true);
        if (kind === 'plain') expect(c).toContain('ccrc-role:');
      });

      it('dark: the stdout is byte-identical to the stdout with no cap word and no client answer', () => {
        for (const source of ['resume', 'clear', 'compact']) {
          fs.rmSync(path.join(home, '.ccrc'), { recursive: true, force: true });
          const base = run(start(source));
          caps(); put('ws-body', JSON.stringify({ ok: true, part: 'work-state', dark: true }));
          expect(run(start(source)), source).toBe(base);
        }
      });

      it('carded (the Overlord, whose card carries the state; review 5147 F3): the stdout is byte-identical to no answer', () => {
        for (const source of ['resume', 'clear', 'compact']) {
          fs.rmSync(path.join(home, '.ccrc'), { recursive: true, force: true });
          const base = run(start(source));
          caps(); put('ws-body', JSON.stringify({ ok: true, part: 'work-state', carded: true }));
          expect(run(start(source)), source).toBe(base);
        }
      });

      it('no cap word: the client is never asked', () => {
        put('ws-body', LIVE());
        for (const source of ['resume', 'clear', 'compact']) run(start(source));
        expect(asked()).toBe(false);
      });

      for (const [name, body, rc] of [
        ['a failing client', LIVE(), '1'],
        ['no part', JSON.stringify({ ok: true, text: WS }), '0'],
        ['another part', JSON.stringify({ ok: true, part: 'anchor', text: WS }), '0'],
        ['no prefix', LIVE('phase working'), '0'],
        ['ok false', JSON.stringify({ ok: false, part: 'work-state', text: WS }), '0'],
        ['an empty answer', '', '0'],
        ['a text that is not a string', JSON.stringify({ ok: true, part: 'work-state', text: 7 }), '0'],
      ] as const) {
        it(`${name}: nothing prints and the session starts normally`, () => {
          fs.rmSync(path.join(home, '.ccrc'), { recursive: true, force: true });
          const base = run(start('resume'));
          caps(); put('ws-body', body); put('ws-rc', rc);
          expect(run(start('resume'))).toBe(base);
          expect(asked()).toBe(true);
        });
      }

      it('a client that hangs past its bound: nothing prints, within the bound', () => {
        fs.rmSync(path.join(home, '.ccrc'), { recursive: true, force: true });
        const base = run(start('resume'));
        caps(); put('ws-body', LIVE()); put('ws-sleep', '30');
        const t0 = Date.now();
        expect(run(start('resume'))).toBe(base);
        expect(Date.now() - t0).toBeLessThan(9_000);
      }, 30_000);

      it('startup and fork are not asked; nor is a subagent event, nor a start with the card kill switch', () => {
        caps(); put('ws-body', LIVE());
        run(start('startup')); run(start('fork')); run(start('resume', { agent_id: AGENT, agent_type: 'general-purpose' }));
        expect(asked()).toBe(false);
        fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        fs.writeFileSync(path.join(home, '.ccrc', 'ccrc-card-off'), '');
        run(start('resume'));
        expect(asked()).toBe(false);
      });
    });
  }

  describe('the card or the slot, never both and never neither (F5; fix round 1, F1)', () => {
    it('a row with no `.child` and no anchor served (the anchor row shadow) is asked and prints on compact, resume and clear', () => {
      caps(); put('ws-body', LIVE()); put('card-body', JSON.stringify({ ok: true, part: 'anchor', form: 'start', dark: true }));
      for (const source of ['compact', 'resume', 'clear']) expect(ctx(run(start(source))), source).toContain(WS);
      expect(calls().filter((c) => c.startsWith('work-state show'))).toHaveLength(3);
    });
    it('a row the anchor was served to is not asked on compact, resume or clear: the card the anchor names carries the state', () => {
      caps(); put('ws-body', LIVE()); put('card-body', JSON.stringify({ ok: true, part: 'anchor', form: 'start', text: ANCHOR }));
      for (const source of ['compact', 'resume', 'clear']) {
        const c = ctx(run(start(source)));
        expect(c, source).toContain(ANCHOR);
        expect(c, source).not.toContain(WS);
      }
      expect(asked()).toBe(false);
    });
    it('a worker (`.child`) is asked and prints on compact, resume and clear', () => {
      fs.writeFileSync(reg(`${ID}.child`), '11\n'); caps(); put('ws-body', LIVE());
      for (const source of ['compact', 'resume', 'clear']) expect(ctx(run(start(source))), source).toContain(WS);
    });
    it('a dangling `.child` link counts as a child', () => {
      fs.symlinkSync(path.join(home, 'nowhere'), reg(`${ID}.child`)); caps(); put('ws-body', LIVE());
      expect(ctx(run(start('compact')))).toContain(WS);
    });
  });

  describe('the order (F2): the roster read comes first', () => {
    const RUN = { id: 1, program: 'prog-a', programTitle: 'Programme A', wave: 1, waveOf: 3, project: 'project-a', sessionId: 'worker-a',
      state: 'working', claimedBy: ID, openedAt: Date.now() - 3 * 3600_000, dispatchedAt: Date.now() - 3 * 3600_000, unreadMail: 0,
      health: { mailOutstanding: 0, mailParked: 0 } };
    const shadowLog = (): string => { const f = path.join(home, '.ccrc', 'roster-card-shadow.log'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
    for (const field of ['live', 'shadow']) {
      it(`a work-state stub that hangs leaves the roster card's ${field === 'live' ? 'stdout' : 'shadow log'} what it is without the stub`, () => {
        put('runs-body', JSON.stringify({ runs: [RUN], [RUNS_ROSTER_CARD_FIELD]: field }));
        const base = run(start('resume'));
        const baseLog = shadowLog();
        expect(field === 'live' ? ctx(base) : baseLog).toContain('ccrc-roster');
        fs.rmSync(path.join(home, '.ccrc'), { recursive: true, force: true });
        caps(); put('ws-body', LIVE()); put('ws-sleep', '30');
        expect(run(start('resume'))).toBe(base);
        const noStamp = (l: string): string => l.replace(/^\d+ /gm, '');
        expect(noStamp(shadowLog())).toBe(noStamp(baseLog));
        expect(asked()).toBe(true);
      }, 40_000);
    }
    it('with the anchor and the roster reads using the budget, the work-state read is not started', () => {
      put('card-sleep', '3.7'); put('runs-sleep', '3.7'); put('runs-body', JSON.stringify({ runs: [RUN], [RUNS_ROSTER_CARD_FIELD]: 'live' }));
      const base = run(start('resume'));
      fs.rmSync(path.join(home, 'client-args'));
      caps(); put('ws-body', LIVE());
      expect(run(start('resume'))).toBe(base);
      expect(asked(), 'the budget was spent first').toBe(false);
    }, 40_000);
  });

  describe('the spill: the whole print stays under 10,000 characters', () => {
    const CONST = (name: string): string => new RegExp(`^ *${name}=.*$`, 'm').exec(HOOK_TEXT)?.[0] ?? '';
    const EMIT = /^_hook_emit_context\(\) \{[\s\S]*?^\}/m.exec(HOOK_TEXT)?.[0] ?? '';
    /** The emitter alone, with the hook's own constants and five slots of the given lengths (standing, compact, roster, anchor, state). */
    const emit = (n: [number, number, number, number, number], text?: string): { all: string; ws: string } => {
      const names = ['CARD_MAX_CHARS', 'COMPACT_CARD_MAX_CHARS', 'CARD_TOTAL_MAX_CHARS', 'ROSTER_CARD_MAX_CHARS', 'ANCHOR_CARD_MAX_CHARS', 'HOOK_CONTEXT_MAX_CHARS', 'WORK_STATE_CUT_LINE'];
      const decl = names.map((x) => CONST(x)).join('\n');
      const r = spawnSync('bash', ['-c', `${decl}\n${EMIT}\n_hook_emit_context "$S" "$C" "$R" "$A" "$W"`], {
        encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '', S: 's'.repeat(n[0]), C: 'c'.repeat(n[1]), R: 'r'.repeat(n[2]), A: 'a'.repeat(n[3]), W: text ?? `ccrc-work-state: ${'w'.repeat(Math.max(0, n[4] - 17))}` },
      });
      expect(r.status, r.stderr).toBe(0);
      const all = ctx(r.stdout.trim());
      return { all, ws: all.split('\n').filter((l) => l.startsWith('ccrc-work-state: ')).join('\n') };
    };
    it('every other slot at its ceiling (9951 characters): the slot prints nothing', () => {
      const { all, ws } = emit([5000, 5000, 5000, 5000, 5000]);
      expect(ws).toBe('');
      expect(all.length).toBe(9951);
    });
    it('small slots, a 5000-character text: the cut line alone, never a cut of the text (fix round 1, F2)', () => {
      const { all, ws } = emit([100, 0, 0, 0, 5000]);
      expect(ws).toBe(WORK_STATE_CUT_LINE);
      expect(all).not.toContain('w'.repeat(10));
      expect(all.length).toBeLessThan(10_000);
    });
    it('a real fenced text longer than the room prints the cut line alone, so no fence is left open over the cards after it (F2)', () => {
      const state: WorkState = {
        goal: 'g'.repeat(250), phase: 'building', reason: 'r'.repeat(150), phaseAt: 1,
        tried: Array.from({ length: 12 }, (_, i) => ({ what: `approach ${i} ${'w'.repeat(100)}`, why: `why ${'y'.repeat(100)}`, at: i })),
        artifacts: [], updatedAt: 1, unreadable: 0,
      };
      const text = renderWorkState(state, { program: 'prog-a', wave: 3 }, { kind: 'note', next: 'push', waitsOn: '' }, WORK_STATE_HOOK_MAX_BYTES);
      expect(text).toContain('```');
      expect(text.length).toBeGreaterThan(1500);
      // Room for 1095 characters: a standing card of 2400, a compact card of 4000, a roster card of 1000 and an anchor of 1500.
      const { all, ws } = emit([2400, 4000, 1000, 1500, 0], text);
      expect(ws).toBe(WORK_STATE_CUT_LINE);
      expect(all).not.toContain('```');
      expect(all).toContain('c'.repeat(4000));
    });
    /** One of the hook's numeric constants, as bash itself evaluates its declaration (`CARD_TOTAL_MAX_CHARS` is an expression). */
    const NUM = (name: string): number => {
      const decl = ['CARD_MAX_CHARS', 'COMPACT_CARD_MAX_CHARS', 'CARD_TOTAL_MAX_CHARS', 'ROSTER_CARD_MAX_CHARS', 'HOOK_CONTEXT_MAX_CHARS'].map((x) => CONST(x)).join('\n');
      const r = spawnSync('bash', ['-c', `${decl}\nprintf '%s' "$${name}"`], { encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '' } });
      expect(r.stdout, name).toMatch(/^\d+$/);
      return Number(r.stdout);
    };
    // THE WORST ROOM A START CAN MEET (review 5147 F1, F2), built from the hook's own constants, never literal lengths. The
    // slot is asked only when no anchor was served this start, so the anchor's slot is empty there. A child draws no roster
    // card. So the narrowest room is a non-child row on compact with no anchor served: the standing and compact cards at
    // their ceilings and a roster card at the emitter's ceiling for it, 1548 characters at today's constants (a bound: the
    // roster builder is asked for 64 fewer, so a real start meets at least 1612, review 5239 A6), under the door's 2048. A state
    // longer than that prints the cut line there, which is fence-safe; the room stays above the floor, so the slot never
    // goes silent for want of room. Raising a ceiling until the room falls under the floor is a red here, and the choice
    // between that and reserving the slot's room comes back to a ruling (D-9404).
    const worstRoom = (): number =>
      NUM('HOOK_CONTEXT_MAX_CHARS') - 1 - (NUM('CARD_TOTAL_MAX_CHARS') + 1 + NUM('ROSTER_CARD_MAX_CHARS')) - 1;
    it('the worst room (no anchor, standing, compact and roster at their ceilings) is the emitter\'s own: a state of that length prints whole, one more prints the cut line', () => {
      const room = worstRoom();
      const slots = (n: number): [number, number, number, number, number] =>
        [NUM('CARD_MAX_CHARS'), NUM('COMPACT_CARD_MAX_CHARS'), NUM('ROSTER_CARD_MAX_CHARS'), 0, n];
      const whole = emit(slots(room));
      expect(whole.ws.length).toBe(room);
      expect(whole.ws).not.toContain('cut to fit');
      expect(whole.all.length).toBeLessThan(10_000);
      expect(emit(slots(room + 1)).ws).toBe(WORK_STATE_CUT_LINE);
    });
    it('the worst room is above the slot\'s floor, so a full state there prints the cut line, never nothing; the note, the plan and D-9404 cite 1548', () => {
      const room = worstRoom();
      expect(room).toBeGreaterThanOrEqual(NUM('WORK_STATE_MIN_CHARS'));
      expect(room).toBeLessThan(WORK_STATE_HOOK_MAX_BYTES);
      expect(room, 'the task note, the plan and D-9404 cite this number: change them with it').toBe(1548);
    });
    it('a child (no roster card, no anchor) has room for the door\'s whole text with the standing and compact cards at their ceilings', () => {
      const { all, ws } = emit([NUM('CARD_MAX_CHARS'), NUM('COMPACT_CARD_MAX_CHARS'), 0, 0, WORK_STATE_HOOK_MAX_BYTES]);
      expect(ws.length).toBe(WORK_STATE_HOOK_MAX_BYTES);
      expect(ws).not.toContain('cut to fit');
      expect(all.length).toBeLessThan(10_000);
    });
    it('a text that fits prints whole with no cut line', () => {
      const { all, ws } = emit([100, 0, 0, 100, 500]);
      expect(ws.length).toBe(500);
      expect(ws).not.toContain('cut to fit');
      expect(all.startsWith('a'.repeat(100) + '\nccrc-work-state: ')).toBe(true);
    });
    it('the minimum: 255 characters of room prints nothing, 256 prints a text of 256 whole and a longer one as the cut line', () => {
      expect(emit([5000, 5000, 2048, 1292, 3000]).ws).toBe('');
      expect(emit([5000, 5000, 2048, 1291, 3000]).ws).toBe(WORK_STATE_CUT_LINE);
      const { all, ws } = emit([5000, 5000, 2048, 1291, 256]);
      expect(ws.length).toBe(256);
      expect(ws).not.toContain('cut to fit');
      expect(all.length).toBeLessThan(10_000);
    });
  });
});

