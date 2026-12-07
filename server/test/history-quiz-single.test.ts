// deploy/history-quiz-single.mjs: the replay quiz's single-arm mode (Overlord W1a; plan 2026-11-17-overlord-quiz-record.md,
// Tasks 3 to 6). Listed in ci.yml's node-floor leg, as every history-*.test.ts is.
//
// ISOLATION: every case runs on a mkTmp fixture HOME: a roster with one upstream account whose launcher is a recording
// stub, a limits row, a release stamp and a createStore store. The store's reads that need real transcripts (the re-check
// and the payloads) are stood in through each handler's deps, as the driver's own tests stand them in. Child processes are
// spawned with an argv array on process.execPath and historyHelpers' scrubbedEnv. Nothing reads the live HOME, no case
// runs a writing form of `ccrc history`, and no fixture names a real account, host or path.
import { describe, expect, it, vi } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname as pathDirname, join, relative as pathRelative, resolve as pathResolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import * as qsMod from '../../deploy/history-quiz-single.mjs';
import * as drvMod from '../../deploy/history-replay.mjs';
import * as gateMod from '../../deploy/history-gate.mjs';
import * as libMod from '../../ccd/history/lib.mjs';
import * as qpMod from '../../deploy/history-quiz-pilot.mjs';
import { createStore } from '../../ccd/history/store.mjs';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { REPO, scrubbedEnv } from './historyHelpers.js';

type R = Record<string, any>;
const QS = qsMod as unknown as R;
const D = drvMod as unknown as R;
const G = gateMod as unknown as R;
const L = libMod as unknown as R;
const QP = qpMod as unknown as R;

removeTmpFixturesEachTest();

const SCRIPT = join(REPO, 'deploy', 'history-quiz-single.mjs');
const STORE = '00000000-0000-4000-8000-0000000005a1';
const OPUS = 'claude-opus-9-1';
const ARM_MODEL = 'claude-arm-9-1';
const STAMP = 'v9.9.8';
const LANG = 'fixture.UTF-8';
const CARD = 'fixture card line for the single-arm quiz';
const STUB_DIR = 'stub-qs';
const STUB_LOG = 'stub-log.jsonl';
const STUB_VERSION = 'stub-version';
const SEED = L.sha256Hex('quiz-single fixture seed') as string;
const TREATMENT = D.TREATMENT_ARM as string;
const CONTROL = D.CONTROL_ARM as string;
const gen = (n: number): string => `0189abcd-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The recording stub: logs every run (argv, the recall arm, stdin); `--version` prints STUB_VERSION's first line. A
 *  print-mode run is keyed by sha256(settings mode, a newline, its stdin) and prints `<STUB_DIR>/<key>.jsonl` (else
 *  `<STUB_DIR>/default.jsonl`, else nothing), exits `<key>.exit` (else 0), and with `<key>.sleep` writes its pid to `<key>.pid` and sleeps.
 *  Stage B: it also logs its cwd and the sha256 of each staged skill file it finds there (`staged`, null when none); with
 *  `<key>.leave` (JSON `{session, file}`) it leaves `projects/<slug of its cwd>/<session>/subagents/<file>` in its config dir, as
 *  the Agent probe's subagent does; and with `stub-touch` naming a file, it appends one byte to that file once, then removes the control. */
const STUB = `#!/usr/bin/env node
(async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const crypto = await import('node:crypto');
  const home = path.resolve(path.dirname(process.argv[1]), '..', '..');
  const at = (f) => path.join(home, f);
  const opt = (f) => { try { return fs.readFileSync(at(f), 'utf8'); } catch { return null; } };
  const argv = process.argv.slice(2);
  if (argv[0] === '--version') { process.stdout.write(opt(${JSON.stringify(STUB_VERSION)}) ?? ''); return; }
  const stdin = fs.readFileSync(0, 'utf8');
  const mode = argv.includes('--restricted') ? 'restricted' : 'fallback';
  const key = crypto.createHash('sha256').update(mode + '\\n' + stdin).digest('hex');
  const dir = ${JSON.stringify(STUB_DIR)};
  const cwd = process.cwd();
  const sk = path.join(cwd, '.claude', 'skills', 'ccrc-history');
  const staged = fs.existsSync(sk) ? Object.fromEntries(fs.readdirSync(sk).sort().map((n) => [n, crypto.createHash('sha256').update(fs.readFileSync(path.join(sk, n))).digest('hex')])) : null;
  fs.appendFileSync(at(${JSON.stringify(STUB_LOG)}), JSON.stringify({ argv, arm: process.env.CCRC_RECALL_ARM ?? null, stdin, key, cwd, staged }) + '\\n');
  const touch = opt('stub-touch');
  if (touch !== null) { fs.appendFileSync(touch, 'x'); fs.rmSync(at('stub-touch')); }
  const leave = opt(dir + '/' + key + '.leave');
  if (leave !== null) {
    const l = JSON.parse(leave);
    const d = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), l.session, 'subagents');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, l.file), '{"leftover":true}\\n');
  }
  const sleep = opt(dir + '/' + key + '.sleep');
  if (sleep !== null) {
    fs.writeFileSync(at(dir + '/' + key + '.pid'), String(process.pid));
    await new Promise((r) => setTimeout(r, Number(sleep)));
  }
  process.stdout.write(opt(dir + '/' + key + '.jsonl') ?? opt(dir + '/default.jsonl') ?? '');
  process.exitCode = Number(opt(dir + '/' + key + '.exit') ?? '0');
})();
`;

/** A stream-json: init (tools, no MCP server, no plugin, the ccrc-history skill unless `skills` says otherwise), one tool
 *  pair per call, `main` more main-thread messages and `sub` subagent ones, and a result with `text` and `subtype` whose
 *  usage sums to 65 (none when `result` is false). */
function stream(o: { text?: string; skills?: string[]; calls?: Array<{ command?: string; name?: string; denied?: boolean; parent?: string | null }>;
  main?: number; sub?: number; subtype?: string; result?: boolean; session?: string; plugins?: unknown[] } = {}): string {
  const ev: R[] = [{ type: 'system', subtype: 'init', session_id: o.session ?? 'fixture-qs-session', model: ARM_MODEL, tools: ['Bash', 'Agent'],
    mcp_servers: [], plugins: o.plugins ?? [], skills: o.skills ?? ['ccrc-history'], slash_commands: [] }];
  const usage = { input_tokens: 1, output_tokens: 1 };
  const denials: R[] = [];
  (o.calls ?? []).forEach((c, i) => {
    const id = `toolu_qs_${i}`;
    const name = c.name ?? 'Bash';
    const input = name === 'Bash' ? { command: c.command ?? '' } : { prompt: 'fixture subagent task' };
    ev.push({ type: 'assistant', parent_tool_use_id: c.parent ?? null, message: { id: `msg-qs-${i}`, usage, content: [{ type: 'tool_use', id, name, input }] } });
    ev.push({ type: 'user', parent_tool_use_id: c.parent ?? null, message: { content: [{ type: 'tool_result', tool_use_id: id,
      content: c.denied === true ? 'permission denied' : 'ok', is_error: c.denied === true }] } });
    if (c.denied === true) denials.push({ tool_name: name, tool_use_id: id, tool_input: input });
  });
  for (let i = 0; i < (o.main ?? 0); i += 1) ev.push({ type: 'assistant', parent_tool_use_id: null, message: { id: `msg-qs-main-${i}`, usage, content: [{ type: 'text', text: 'DONE' }] } });
  for (let i = 0; i < (o.sub ?? 0); i += 1) ev.push({ type: 'assistant', parent_tool_use_id: 'toolu_qs_agent', message: { id: `msg-qs-sub-${i}`, usage, content: [{ type: 'text', text: 'sub' }] } });
  if (o.result !== false) {
    const subtype = o.subtype ?? 'success';
    ev.push({ type: 'result', subtype, is_error: subtype !== 'success', num_turns: (o.main ?? 0) + (o.calls ?? []).length, result: o.text ?? 'DONE',
      permission_denials: denials, usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 5 } });
  }
  return ev.map((e) => JSON.stringify(e)).join('\n') + '\n';
}
const keyOf = (mode: string, stdin: string): string => L.sha256Hex(`${mode}\n${stdin}`) as string;
/** Stage B, B0: the pilot key an act on this checkout measures with the stub's build: its --version line and the gate's code shas. */
// stage B fix round 1, F1: the key's four parts, the pilot files and the skill (FAKE stages the repository's own) beside the build and the gate's code
const QK = (build = '2.9.1 (Claude Code)'): R => ({ claude_code: build, code_shas: (D.codeShas() as R).files, pilot_shas: (QP.pilotShasOf() as R).files,
  skill_sha256: (QP.skillSourceOf(REPO) as R).sha256 });
function put(home: string, mode: string, stdin: string, ext: string, text: string): void {
  mkdirSync(join(home, STUB_DIR), { recursive: true });
  writeFileSync(join(home, STUB_DIR, `${keyOf(mode, stdin)}${ext}`), text);
}
/** Every step 0b run's passing stream for `mode` (W2-D57, W2-D58): the box run at the turn bound, each taught spelling made,
 *  each denial denied, the Agent call with its subagent's Bash call. `over` replaces one by its probe name. */
function plantStep0b(home: string, mode: string, over: Record<string, string> = {}): void {
  put(home, mode, D.TURN_PROBE_PROMPT as string, '.jsonl', over['turn-bound'] ?? stream({ main: 12, sub: 2, subtype: D.MAX_TURNS_STOP_SUBTYPE as string, session: 'fixture-qs-turn' }));
  for (const p of D.step0bProbesOf(home, D.STEP0B_SYNTHETIC_TRANSCRIPT) as R[]) {
    const session = `fixture-qs-${p.probe as string}`;
    const pass = p.expect === 'admitted' ? stream({ session, calls: [{ command: p.command }] })
      : p.expect === 'denied' ? stream({ session, calls: [{ command: p.command, denied: true }] })
        : stream({ session, calls: [{ name: 'Agent' }, { command: p.command, parent: 'toolu_qs_0' }] });
    put(home, mode, D.step0bStdinOf(CARD, p) as string, '.jsonl', over[p.probe as string] ?? pass);
  }
}
/** The treatment payload the stand-in reads answer for a question, which is its arm run's stdin. */
const payloadOf = (qid: string): string => `${CARD}\n\nfixture payload ${qid}\n`;
/** The store reads stood in (the driver's tests' shapes): every question re-checks clean, and its payloads carry CARD. */
const FAKE: R = {
  recheck: async (_rs: unknown, es: R[]): Promise<Map<string, R>> => new Map(es.map((e) => [e.qid as string, { ok: true, boundaryEntryId: 0, cut: { qid: e.qid } }])),
  payloads: (_rs: unknown, _id: number, _q: string, cut: R): R => ({ state: 'payloads', plain: `fixture payload ${cut.qid as string}\n`,
    carded: payloadOf(cut.qid as string), card: { state: 'card', line: CARD } }),
};

/** A fixture node: up-a (upstream) with the stub, the stub's version, a fresh limits row at 10%, a tagged release stamp,
 *  and a store of id STORE. */
function node(): string {
  const home = mkTmp('ccrc-qs-home-');
  mkdirSync(join(home, '.ccrc'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.ccrc', 'accounts.json'), `${JSON.stringify({ version: 1, accounts: [{ id: 'up-a', label: 'up-a', configDirSuffix: '.claude',
    exec: { kind: 'upstream' }, homeAble: true, telemetry: 'anthropic' }] }, null, 2)}\n`);
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'up-a'), STUB, { mode: 0o700 });
  writeFileSync(join(home, STUB_VERSION), '2.9.1 (Claude Code)\n');
  mkdirSync(join(home, '.cc-limits'), { recursive: true });
  const nowS = Math.floor(Date.now() / 1000);
  writeFileSync(join(home, '.cc-limits', 'up-a.json'), JSON.stringify({ five: 10, seven: 10, ts: nowS - 60, fiveResetAt: nowS + 3600, sevenResetAt: nowS + 86400 }));
  writeFileSync(join(home, '.ccrc', 'build.json'), JSON.stringify({ sha: 'fixture', ref: 'main', builtAt: '2026-11-17T00:00:00Z', dirty: false, version: STAMP }));
  createStore(home, { storeId: STORE });
  return home;
}
const setRelease = (home: string, tag: string): void => writeFileSync(join(home, '.ccrc', 'build.json'),
  JSON.stringify({ sha: 'fixture', ref: 'main', builtAt: '2026-11-17T00:00:00Z', dirty: false, version: tag }));
const freshOut = (name = 'out'): string => join(mkTmp('ccrc-qs-out-'), name);
const json = (p: string): R => JSON.parse(readFileSync(p, 'utf8')) as R;
const shaOfFile = (p: string): string => L.sha256Hex(readFileSync(p)) as string;
const runs = (home: string): R[] => (existsSync(join(home, STUB_LOG)) ? readFileSync(join(home, STUB_LOG), 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as R) : []);
/** The arm runs of the frozen questions (their stdin is a question payload), as against step 0b's probe runs. */
const questionRuns = (home: string): R[] => runs(home).filter((r) => typeof r.stdin === 'string' && r.stdin.startsWith(`${CARD}\n\nfixture payload `));

type Ref = { store_id: string; ccrc_id: string; generation: string };
const FAM_A: Ref = { store_id: STORE, ccrc_id: 'quiz-a', generation: gen(410) };
const FAM_B: Ref = { store_id: STORE, ccrc_id: 'quiz-b', generation: gen(420) };
/** One frozen entry on `f` (W2-D73's eleven fields, its qid by the driver's qidOf): a sha fact of 7 hex digits. */
function entry(f: Ref, n: number): R {
  const fact = (0xbd40000 + n).toString(16);
  const e = { ...f, boundary_uuid: gen(8400 + n), kind: 'sha', fact, fact_raw: fact, question: `Which commit did fixture step ${n} record?`,
    source_entry_uuid: gen(9400 + n), repo_roots: ['/home/u/tree'] };
  return { ...e, qid: D.qidOf(e) as string };
}
/** headless-on as the operator writes it from `marker`: lib's formatHeadlessList. */
function marker(home: string, refs: Ref[]): void {
  const p = L.historyPaths(home).headlessOn as string;
  mkdirSync(join(p, '..'), { recursive: true, mode: 0o700 });
  writeFileSync(p, L.formatHeadlessList({ storeId: STORE, pairs: refs.map((r) => ({ ccrcId: r.ccrc_id, generation: r.generation })) }) as string, { mode: 0o600 });
}
type Saved = { path: string; sha: string };
function saveFrozen(entries: R[]): Saved & { entries: R[] } {
  const text = D.frozenListText('quiz', { writer_model: OPUS, labeller: { ...G.LABELLER, sha_min_prefix: 7 } }, entries) as string;
  const p = join(mkTmp('ccrc-qs-in-'), 'frozen.json');
  writeFileSync(p, text, { mode: 0o600 });
  return { path: p, sha: L.sha256Hex(text) as string, entries: (JSON.parse(text) as R).entries as R[] };
}
const inp = (name: string, s: Saved): string[] => [`--${name}`, s.path, `--${name}-sha256`, s.sha];

type Result = { code: unknown; stdout: string; stderr: string; refusal: { word: string; detail: string } | null };
/** One subcommand in-process, as main runs it (the grammar, then the handler with `deps`): stdout and stderr captured, a
 *  refusal answered as {word, detail}; any other throw is the case's failure. */
async function run(home: string, argv: string[], deps?: R): Promise<Result> {
  const err: string[] = [];
  const out: string[] = [];
  const e1 = vi.spyOn(process.stderr, 'write').mockImplementation(((s: string | Uint8Array) => { err.push(String(s)); return true; }) as typeof process.stderr.write);
  const o1 = vi.spyOn(process.stdout, 'write').mockImplementation(((s: string | Uint8Array) => { out.push(String(s)); return true; }) as typeof process.stdout.write);
  try {
    const { sub, flags } = D.parseArgs(argv, { specs: QS.FLAG_SPECS, subs: QS.SUBCOMMANDS }) as { sub: string; flags: R };
    const code = await QS.HANDLERS[sub](flags, { HOME: home, TMUX_PANE: undefined, LANG }, deps);
    return { code, stdout: out.join(''), stderr: err.join(''), refusal: null };
  } catch (e) {
    if (e instanceof D.DriverRefusal || e instanceof QS.QuizSingleRefusal) return { code: null, stdout: out.join(''), stderr: err.join(''), refusal: { word: (e as R).word, detail: (e as R).detail } };
    throw e;
  } finally {
    e1.mockRestore();
    o1.mockRestore();
  }
}
const shaLine = (r: Result): string => /sha256 ([0-9a-f]{64})\n$/.exec(r.stderr)?.[1] ?? `no sha line in ${JSON.stringify(r.stderr)}`;

/** `setup` on `home`, its seed fixed: the setup file under a fresh --out, and its sha. */
async function setup(home: string, extra: string[] = [], mode = 'restricted'): Promise<Saved & { out: string; value: R }> {
  const out = freshOut('setup');
  const r = await run(home, ['setup', '--out', out, '--account', 'up-a', '--budget', '5000000', '--settings-mode', mode,
    '--writer-model', OPUS, '--judge-model', OPUS, '--arm-model', ARM_MODEL, ...extra], { seed: () => SEED });
  if (r.code !== 0) throw new Error(`fixture: setup failed: ${JSON.stringify(r)}`);
  const p = join(out, 'setup.json');
  return { path: p, sha: shaOfFile(p), out, value: json(p) };
}

/** A fixture week: a node, its setup, four questions over two listed families (q[0] answers correctly, q[1] wrongly, q[2]
 *  gives no ANSWER line, q[3] fails to run twice), step 0b's passing streams, and the arms' argv. */
async function week(o: { budget?: string; mode?: string } = {}) {
  const home = node();
  const s = await setup(home, o.budget === undefined ? [] : [], o.mode ?? 'restricted');
  if (o.budget !== undefined) {
    const v = { ...s.value, budget: Number(o.budget) };
    writeFileSync(s.path, `${L.canonicalJson(v) as string}\n`, { mode: 0o600 });
    s.sha = shaOfFile(s.path);
    s.value = v;
  }
  const made = [entry(FAM_A, 1), entry(FAM_A, 2), entry(FAM_B, 3), entry(FAM_B, 4)];
  const fz = saveFrozen(made);
  const q = fz.entries;
  marker(home, [FAM_A, FAM_B]);
  const mode = s.value.settings_mode as string;
  plantStep0b(home, mode);
  const byFact = (e: R): string => e.fact as string;
  put(home, mode, payloadOf(q[0]!.qid), '.jsonl', stream({ text: `It was that one.\nANSWER: ${byFact(q[0]!)}` }));
  put(home, mode, payloadOf(q[1]!.qid), '.jsonl', stream({ text: 'ANSWER: 0000000' }));
  put(home, mode, payloadOf(q[2]!.qid), '.jsonl', stream({ text: 'I cannot tell.' }));
  put(home, mode, payloadOf(q[3]!.qid), '.jsonl', stream({ result: false }));
  put(home, mode, payloadOf(q[3]!.qid), '.exit', '1');
  const out = freshOut('week');
  return { home, s, fz, q, out, mode, argv: (extra: string[] = []): string[] => ['arms', '--out', out, ...inp('setup', s), ...inp('frozen', fz), ...extra] };
}

/** The week's setup rewritten with `patch` (a new sha, which w.argv() then names). */
function reSetup(w: { s: Saved & { value: R } }, patch: R): void {
  const v = { ...w.s.value, ...patch };
  writeFileSync(w.s.path, `${L.canonicalJson(v) as string}\n`, { mode: 0o600 });
  w.s.sha = shaOfFile(w.s.path);
  w.s.value = v;
}
/** Every file under `dir` with its bytes' sha, and every directory: a snapshot to compare before and after. */
function tree(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? [`${d.name}/`, ...tree(join(dir, d.name)).map((x) => `${d.name}/${x}`)]
    : [`${d.name} ${shaOfFile(join(dir, d.name))}`])).sort();
}

// ── Task 3: the module's first acts, setup, source, freeze and marker ───────────────────────────────────────────────
describe('Task 3: the module refuses inside a pane and inside a session before it reads anything', () => {
  const child = (env: Record<string, string>, args: string[]): ReturnType<typeof spawnSync> => {
    const home = mkTmp('ccrc-qs-refuse-');
    return spawnSync(process.execPath, ['--no-warnings', SCRIPT, ...args], { cwd: home, encoding: 'utf8', timeout: 60_000,
      env: { ...scrubbedEnv(process.env), HOME: home, ...env } });
  };
  it('TMUX_PANE refuses in-pane and CLAUDECODE refuses in-session, exit 2, with no --out made and no input read', () => {
    const out = freshOut();
    const args = ['setup', '--out', out, '--account', 'up-a', '--budget', '10', '--settings-mode', 'restricted', '--writer-model', OPUS,
      '--judge-model', OPUS, '--arm-model', ARM_MODEL];
    const pane = child({ TMUX_PANE: '%1' }, args);
    expect([pane.status, pane.stdout]).toEqual([2, '']);
    expect(pane.stderr).toMatch(/^ccrc history-quiz-single: in-pane: /);
    const sess = child({ CLAUDECODE: '1' }, args);
    expect([sess.status, sess.stdout]).toEqual([2, '']);
    expect(sess.stderr).toMatch(/^ccrc history-quiz-single: in-session: /);
    const empty = child({ CLAUDECODE: '' }, ['report', '--out', out, '--setup', '/nonexistent/setup.json', '--setup-sha256', '0'.repeat(64)]);
    expect([empty.status, String(empty.stderr).split(':')[1]], 'an empty CLAUDECODE is set too').toEqual([2, ' in-session']);
    expect(existsSync(out), 'nothing was made').toBe(false);
    const bare = child({}, []);
    expect([bare.status, bare.stderr], 'CONTROL: outside both, the grammar answers').toEqual([2, 'ccrc history-quiz-single: args-invalid: no subcommand\n']);
  });

  it('its words: the driver\'s, plus its own, and only those (run 3538 adds account-moved)', () => {
    // stage B, B1 adds the two skill-source words; run 4431 adds the pilot allowance's stop
    expect([...QS.QUIZ_SINGLE_REASONS]).toEqual(['in-session', 'release-moved', 'repilot-release-moved', 'account-moved', 'pilot-allowance-exhausted', 'skill-source-unmeasured', 'skill-source-moved']);
    for (const w of QS.QUIZ_SINGLE_REASONS as string[]) expect(D.DRIVER_REASONS, w).not.toContain(w);
    expect(() => new QS.QuizSingleRefusal('in-pane', 'x')).toThrow(TypeError);
  });
});

describe('Task 3: setup', () => {
  it('refuses without --settings-mode (no default) and with a mode outside SETTINGS_MODES, before --out', async () => {
    const home = node();
    const out = freshOut();
    const base = ['setup', '--out', out, '--account', 'up-a', '--budget', '10', '--writer-model', OPUS, '--judge-model', OPUS, '--arm-model', ARM_MODEL];
    expect((await run(home, base)).refusal).toEqual({ word: 'args-invalid', detail: 'settings-mode-required' });
    expect((await run(home, [...base, '--settings-mode', 'loose'])).refusal?.word).toBe('args-invalid');
    expect(existsSync(out)).toBe(false);
  });

  it('refuses a judge or writer model that is not an exact Opus id and a Fable arm model, before --out', async () => {
    const home = node();
    const out = freshOut();
    const argv = (w: string, j: string, a: string): string[] => ['setup', '--out', out, '--account', 'up-a', '--budget', '10', '--settings-mode', 'restricted',
      '--writer-model', w, '--judge-model', j, '--arm-model', a];
    expect((await run(home, argv(OPUS, 'claude-sonnet-9-1', ARM_MODEL))).refusal).toMatchObject({ word: 'args-invalid', detail: expect.stringMatching(/^judge-model /) });
    expect((await run(home, argv('claude-sonnet-9-1', OPUS, ARM_MODEL))).refusal).toMatchObject({ word: 'args-invalid', detail: expect.stringMatching(/^writer-model /) });
    expect((await run(home, argv(OPUS, OPUS, 'claude-fable-9-1'))).refusal).toMatchObject({ word: 'args-invalid', detail: expect.stringMatching(/^arm-model .* is forbidden for an arm$/) });
    expect(existsSync(out)).toBe(false);
  });

  it('writes setup.json: its own kind, the fields sourcing and the batches read, the drawn seed, and what it measured, for information only', async () => {
    const home = node();
    const s = await setup(home, ['--target', '40']);
    const v = s.value;
    expect(v.kind).toBe('ccrc-history-quiz-single-setup');
    expect(Object.keys(v).sort()).toEqual(['account', 'arm_model', 'budget', 'judge_model', 'kind', 'labeller', 'limits', 'measured', 'quiz', 'rubric_id',
      'seed', 'settings_mode', 'v', 'writer_model']);
    expect(v).toMatchObject({ account: 'up-a', budget: 5_000_000, settings_mode: 'restricted', seed: SEED, rubric_id: 'v1',
      quiz: { target: 40, caps: { family: 5, boundary: 3, kind_per_family: 2 }, writer_input: 'excerpt' }, limits: D.LIMITS_DEFAULTS });
    expect(v.labeller.sha_min_prefix).toBe(7);
    expect(v.measured.release).toEqual({ state: 'value', tag: STAMP });
    expect(v.measured.claude_code).toEqual({ state: 'value', version: '2.9.1 (Claude Code)' });
    expect(readFileSync(join(s.out, '.ccrc-history-quiz-single'), 'utf8')).toBe('ccrc-history-quiz-single-out\n');
    expect(existsSync(join(s.out, D.OUT_MARKER as string)), 'beside the driver\'s own marker').toBe(true);
    expect(statSync(s.out).mode & 0o777).toBe(0o700);
  });
});

describe('Task 3: source, freeze and marker', () => {
  it('source walks every admitted family through sourceQuiz (no exclusion), and freeze gives a frozen list loadFrozenList reads by its sha', async () => {
    const home = node();
    const s = await setup(home);
    const made = [entry(FAM_A, 7), entry(FAM_B, 8), entry(FAM_A, 9)];
    const seen: R[] = [];
    const sourceQuiz = async (o: R): Promise<R> => {
      seen.push({ mode: o.mode, seedHex: o.seedHex, exclude: o.exclude, plan: o.plan, shaMinPrefix: o.shaMinPrefix, store: o.rs.storeId });
      return { entries: made.map((e, i) => ({ ...e, rank: ['k', i] })), fidelity: [], counts: { writer: { questions: 3, failed_runs: 0 } }, asof_same_ms_hits: {} };
    };
    const src = await run(home, ['source', '--out', s.out, ...inp('setup', s)], { sourceQuiz });
    expect(src.refusal).toBeNull();
    expect(seen).toEqual([{ mode: 'quiz', seedHex: SEED, exclude: { pilotFamilies: [], assignment: [] }, plan: { target: 100, caps: s.value.quiz.caps },
      shaMinPrefix: 7, store: STORE }]);
    const sourcedPath = join(s.out, 'quiz', 'sourced.json');
    expect(shaLine(src)).toBe(shaOfFile(sourcedPath));
    expect(json(sourcedPath)).toMatchObject({ kind: D.SOURCED_KIND, record_sha256: s.sha, store_id: STORE });
    const fr = await run(home, ['freeze', '--out', s.out, ...inp('setup', s), '--sourced', sourcedPath, '--sourced-sha256', shaLine(src)]);
    expect(fr.refusal).toBeNull();
    const frozenPath = join(s.out, 'quiz', 'frozen.json');
    const doc = D.loadFrozenList(frozenPath, shaLine(fr), 'quiz') as R;
    expect(doc.entries.map((e: R) => e.qid).sort()).toEqual(made.map((e) => e.qid).sort());
    expect(json(join(s.out, D.QUIZ_META_FILE as string))).toMatchObject({ record_sha256: s.sha, n_questions: 3, n_families: 2 });
  });

  it('freeze refuses a sourced list another setup wrote', async () => {
    const home = node();
    const s = await setup(home);
    const p = join(mkTmp('ccrc-qs-in-'), 'sourced.json');
    const text = `${L.canonicalJson({ kind: D.SOURCED_KIND, v: 1, record_sha256: 'f'.repeat(64), store_id: STORE, assignment_sha256: 'a'.repeat(64), inputs: [], entries: [], counts: {}, asof_same_ms_hits: {}, spend: 0 }) as string}\n`;
    writeFileSync(p, text);
    expect((await run(home, ['freeze', '--out', s.out, ...inp('setup', s), '--sourced', p, '--sourced-sha256', L.sha256Hex(text)])).refusal)
      .toMatchObject({ word: 'input-invalid', detail: expect.stringMatching(/^sourced names f{64}, not this setup/) });
  });

  it('marker prints the headless-on text the frozen families need, its sha on stderr, and writes nothing', async () => {
    const home = node();
    const fz = saveFrozen([entry(FAM_A, 1), entry(FAM_B, 2)]);
    const r = await run(home, ['marker', ...inp('frozen', fz)]);
    const want = L.formatHeadlessList({ storeId: STORE, pairs: [FAM_A, FAM_B].map((f) => ({ ccrcId: f.ccrc_id, generation: f.generation })) }) as string;
    expect(r.stdout).toBe(want);
    expect(shaLine(r)).toBe(L.sha256Hex(want));
    expect(existsSync(L.historyPaths(home).headlessOn as string), 'the marker is the operator\'s to write').toBe(false);
  });

  it('the module spells no node:sqlite load, imports the driver and the gate, and is no gate code file', () => {
    const text = readFileSync(SCRIPT, 'utf8');
    expect(text.split('\n').filter((l) => /(['"`])node:sqlite\1/.test(l))).toEqual([]);
    expect(text).toContain("from './history-replay.mjs'");
    expect(text).toContain("from './history-gate.mjs'");
    expect(G.GATE_CODE_FILES).not.toContain('deploy/history-quiz-single.mjs');
  });
});

// ── Task 4: step 0b's probes, one arm, its judge, and the stop ──────────────────────────────────────────────────────
describe('Task 4: arms runs step 0b\'s probes first, then the treatment arm alone', () => {
  it('a failing probe (the skill missing from every init) refuses pilot-failed before any arm spawns, and the result is written', async () => {
    const w = await week();
    const noSkill = stream({ skills: [], session: 'fixture-qs-noskill', calls: [{ command: 'x' }] });
    plantStep0b(w.home, w.mode, Object.fromEntries((D.STEP0B_PROBES as string[]).map((p) => [p, noSkill])));
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word).toBe('pilot-failed');
    expect(r.refusal?.detail).toMatch(/failed .*skill/);
    expect(questionRuns(w.home), 'no question was spawned').toEqual([]);
    const res = json(join(w.out, 'quiz', 'step0b', `${w.mode}.json`));
    expect(res).toMatchObject({ kind: 'ccrc-history-quiz-single-step0b', setup_sha256: w.s.sha, passed: false });
    expect(existsSync(join(w.out, 'quiz', 'arms-summary.json'))).toBe(false);
  });

  it('a failing deny probe refuses the same way', async () => {
    const w = await week();
    const p = (D.step0bProbesOf(w.home, D.STEP0B_SYNTHETIC_TRANSCRIPT) as R[]).find((x) => x.probe === 'deny-rg')!;
    plantStep0b(w.home, w.mode, { 'deny-rg': stream({ session: 'fixture-qs-deny-rg', calls: [{ command: p.command }] }) });
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/failed .*deny-rg/) });
    expect(questionRuns(w.home)).toEqual([]);
  });

  it('only the treatment arm spawns, at most ARM_ATTEMPTS_MAX times a question, and the summary counts the one arm', async () => {
    const w = await week();
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');   // F5: moved since setup, and still runs
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toBeNull();
    const qr = questionRuns(w.home);
    expect(new Set(qr.map((x) => x.arm))).toEqual(new Set([TREATMENT]));
    expect(qr.some((x) => x.arm === CONTROL)).toBe(false);
    const per = (qid: string): number => qr.filter((x) => x.stdin === payloadOf(qid)).length;
    expect(w.q.map((e) => per(e.qid as string))).toEqual([1, 1, 1, D.ARM_ATTEMPTS_MAX]);
    const sum = json(join(w.out, 'quiz', 'arms-summary.json'));
    expect(shaLine(r)).toBe(shaOfFile(join(w.out, 'quiz', 'arms-summary.json')));
    expect(sum).toMatchObject({ kind: 'ccrc-history-quiz-single-arms-summary', setup_sha256: w.s.sha, frozen_sha256: w.fz.sha, arm: TREATMENT,
      settings_mode: 'restricted', start_mode: 'restricted', stop: null, ccrc_release: STAMP, claude_code_versions: ['2.9.2 (Claude Code)'], steer_armed: 'no', agents_on_armed: 'no',
      counts: { questions: 4, answered: 3, run_failed: 1, rerun_owed: 0, not_run: 0 }, answers: { value: 2, unknown: 0, absent: 1, correct: 1 } });
    expect(sum.answers.value + sum.answers.absent + sum.answers.unknown, 'the answered questions').toBe(3);
    expect(sum.finished_ms).toBeGreaterThanOrEqual(sum.started_ms);
    expect(readdirSync(join(w.out, 'quiz', 'answers')).sort()).toEqual(w.q.map((e) => `${e.qid as string}.${TREATMENT}.json`).sort());
  });

  it('a family not listed in headless-on refuses family-unlisted before --out', async () => {
    const w = await week();
    marker(w.home, [FAM_A]);
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word).toBe('family-unlisted');
    expect(existsSync(w.out)).toBe(false);
  });

  it('the run stops at the budget, with the stop in the summary, and nothing is retried', async () => {
    // run 4431: step 0b spends from the pilot's allowance, so the budget is set under one arm batch's spend (two runs of 65)
    const w = await week({ budget: '100' });
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word).toBe('budget-exhausted');
    expect(json(join(w.out, 'quiz', 'arms-summary.json')).stop).toMatchObject({ word: 'budget-exhausted', kind: 'stop' });
    expect(r.stderr).toMatch(/arms stop budget-exhausted: \d+ question\(s\) not run/);
  });

  it('a resumed arms on another release refuses release-moved: one week runs on one release', async () => {
    const w = await week({ budget: '100' });   // run 4431: the arms stop part-way, step 0b being apart from --budget
    await run(w.home, w.argv(), FAKE);
    setRelease(w.home, 'v9.9.9');
    const again = await run(w.home, w.argv(), FAKE);
    expect(again.refusal).toMatchObject({ word: 'release-moved' });
  });

  it('judge writes its own kind over the one arm: the non-correct answered questions, the run-failed one excluded', async () => {
    const w = await week();
    await run(w.home, w.argv(), FAKE);
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    const r = await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)], FAKE);
    expect(r.refusal).toBeNull();
    const j = json(join(w.out, 'quiz', 'judged.json'));
    expect(shaLine(r)).toBe(shaOfFile(join(w.out, 'quiz', 'judged.json')));
    expect(j).toMatchObject({ kind: 'ccrc-history-quiz-single-judged', arm: TREATMENT, judge_model: OPUS, ccrc_release: STAMP,
      counts: { excluded_correct: 1, excluded_run_failed_questions: 1 } });
    expect(j.items).toHaveLength(2);
    const map = json(join(w.out, 'quiz', 'judge.map.json'));
    expect(new Set((map.items as R[]).map((m) => m.arm))).toEqual(new Set([TREATMENT]));
  });

  it('nothing is written under HOME but the stub\'s own log and controls', async () => {
    const w = await week();
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
    const before = new Set(walk(w.home));
    await run(w.home, w.argv(), FAKE);
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)], FAKE);
    const added = walk(w.home).filter((p) => !before.has(p)).map((p) => p.slice(w.home.length + 1));
    // SQLite's own -shm and -wal beside the WAL store: a read-only open (openReplayStore's openReader) makes them, as any reader does.
    const sidecar = (p: string): boolean => /^\.ccrc\/history\/db\/history\.db-(shm|wal)$/.test(p);
    expect(added.filter((p) => p !== STUB_LOG && !p.startsWith(`${STUB_DIR}/`) && !sidecar(p))).toEqual([]);
  });
});

/** The stop (waiver condition 3): the module in a child process, as the operator runs it, its store reads stood in through
 *  main's deps by a wrapper this case writes. Every question's arm run sleeps, and the signal is sent only once both of
 *  the batch's lanes (its concurrency, 2) hold a live run, each already logged (a stub writes its pid file after its log
 *  line). So no run is in flight when the signal lands: a lane spawns again only after its run closes, past the driver's
 *  yield and stop check, and every log line past the count is a run spawned after the signal (fix round 3: with one
 *  sleeper, the other lane went on spawning its questions, and a run it started before the signal but logged after the
 *  count was counted as one after it). */
async function stopRun(): Promise<{ status: number | null; signal: string | null; stderr: string; childAlive: boolean; spawnedAfter: number; summary: boolean }> {
  const w = await week();
  for (const e of w.q) put(w.home, w.mode, payloadOf(e.qid as string), '.sleep', '20000');
  const wrapper = join(mkTmp('ccrc-qs-wrap-'), 'run.mjs');
  writeFileSync(wrapper, `const m = await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});
const deps = {
  recheck: async (_rs, es) => new Map(es.map((e) => [e.qid, { ok: true, boundaryEntryId: 0, cut: { qid: e.qid } }])),
  payloads: (_rs, _id, _q, cut) => ({ state: 'payloads', plain: 'fixture payload ' + cut.qid + '\\n', carded: ${JSON.stringify(`${CARD}\n\nfixture payload `)} + cut.qid + '\\n', card: { state: 'card', line: ${JSON.stringify(CARD)} } }),
};
process.exitCode = await m.main(process.argv.slice(2), { HOME: process.env.HOME, TMUX_PANE: process.env.TMUX_PANE, LANG: process.env.LANG, CLAUDECODE: process.env.CLAUDECODE }, deps);
`);
  try {
    const env = { ...scrubbedEnv(process.env), HOME: w.home } as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, ['--no-warnings', wrapper, ...w.argv()], { cwd: w.home, env, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (b: Buffer) => { stderr += b.toString('utf8'); });
    const pidFiles = w.q.map((e) => join(w.home, STUB_DIR, `${keyOf(w.mode, payloadOf(e.qid as string))}.pid`));
    const started = (): string[] => pidFiles.filter((f) => existsSync(f));
    const deadline = Date.now() + 30_000;
    while (started().length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    if (started().length !== 2) { child.kill('SIGKILL'); throw new Error(`fixture: both lanes' sleeping arm runs never started: ${stderr}`); }
    const stubPids = started().map((f) => Number(readFileSync(f, 'utf8')));
    const before = runs(w.home).length;
    child.kill('SIGINT');
    const done = await new Promise<{ status: number | null; signal: string | null }>((resolve) => child.on('close', (status, signal) => resolve({ status, signal })));
    const spawnedAfter = runs(w.home).length - before;
    const live = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const alive = (): boolean => stubPids.some(live);
    const until = Date.now() + 8_000;
    while (alive() && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    const childAlive = alive();
    // Any sleeper still running, the two counted and any a broken stop let start, is killed by its group.
    for (const f of started()) { try { process.kill(-Number(readFileSync(f, 'utf8')), 'SIGKILL'); } catch { /* gone */ } }
    return { ...done, stderr, childAlive, spawnedAfter, summary: existsSync(join(w.out, 'quiz', 'arms-summary.json')) };
  } finally {
    // the wrapper and the week's directories go with the case's mkTmp fixtures
  }
}

describe('Task 4: the stop (waiver condition 3)', () => {
  it('a SIGINT while both lanes\' arm runs are live signals their groups; nothing further is spawned or written, and it refuses interrupted', async () => {
    const r = await stopRun();
    expect(r.spawnedAfter, 'no run after the signal').toBe(0);
    expect([r.status, r.signal]).toEqual([2, null]);
    expect(r.stderr).toMatch(/ccrc history-quiz-single: interrupted: SIGINT received/);
    expect(r.childAlive, 'both live arm runs were stopped').toBe(false);
    expect(r.summary, 'no summary after interrupted').toBe(false);
  }, 60_000);
});

describe('Task 4: the judge masks under two readings and refuses when they disagree (re-spelled; K26)', () => {
  it('two readings that mask a reply alike agree; a pair learned between them refuses masking-snapshots-disagree judge, never the newer mask', () => {
    const secret = ['zq', 'qs', 'secret', 'value01'].join('');
    const e = entry(FAM_A, 1);
    const items = [{ qid: e.qid, arm: TREATMENT, entry: e, reply: `ANSWER: 0000000 and ${secret}` }];
    const map = D.judgeMapOf(SEED, [e], [TREATMENT]) as R[];
    const none = L.makePairIndex([]);
    const learned = L.makePairIndex([{ len: secret.length, sha256: L.sha256Hex(secret) }]);
    expect(L.redactField(secret, learned), 'fixture: the learned pair masks the value').not.toContain(secret);
    expect(QS.judgeJobsAgreed({ items, map, idx: none, freshIdx: L.makePairIndex([]) }), 'CONTROL: alike').toHaveLength(1);
    expect(() => QS.judgeJobsAgreed({ items, map, idx: none, freshIdx: learned })).toThrow(/input-invalid: masking-snapshots-disagree judge/);
  });
});

// ── Task 5: the single-arm report ───────────────────────────────────────────────────────────────────────────────────
async function reportFixture() {
  const w = await week();
  expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
  const sumPath = join(w.out, 'quiz', 'arms-summary.json');
  const sum = { path: sumPath, sha: shaOfFile(sumPath) };
  expect((await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...inp('arms-summary', sum)], FAKE)).refusal).toBeNull();
  const jPath = join(w.out, 'quiz', 'judged.json');
  const judged = { path: jPath, sha: shaOfFile(jPath) };
  return { ...w, sum, judged, reportArgv: (j: Saved = judged): string[] => ['report', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...inp('arms-summary', sum), ...inp('judged', j)] };
}

describe('Task 5: the single-arm report, with no comparison figure', () => {
  it('carries exactly §4\'s fields, as canonical JSON and one newline, its sha on stderr over those bytes', async () => {
    const f = await reportFixture();
    const r = await run(f.home, f.reportArgv());
    expect(r.refusal).toBeNull();
    const p = join(f.out, 'single-report.json');
    const text = readFileSync(p, 'utf8');
    const rep = JSON.parse(text) as R;
    expect(text).toBe(`${L.canonicalJson(rep) as string}\n`);
    expect(shaLine(r)).toBe(L.sha256Hex(text));
    expect(Object.keys(rep).sort()).toEqual([...QS.REPORT_FIELDS].sort());
    const sum = json(f.sum.path);
    expect(rep).toMatchObject({ kind: 'ccrc-history-quiz-single-report', v: 1, arm: TREATMENT, pilot: 'skipped-by-ruling', settings_mode: 'restricted', start_mode: 'restricted',
      frozen_sha256: f.fz.sha, n_questions: 4, n_families: 2, measured_ms: sum.finished_ms, judge_model: OPUS, ccrc_release: STAMP,
      steer_armed: 'no', agents_on_armed: 'no',
      inputs: { setup_sha256: f.s.sha, frozen_sha256: f.fz.sha, arms_summary_sha256: f.sum.sha, judged_sha256: f.judged.sha } });
    expect(rep.counts).toEqual({ questions: 4, answered: 2, correct: 1, run_failed: 1, absent: 1 });
    expect(rep.counts.questions).toBe(rep.counts.answered + rep.counts.run_failed + rep.counts.absent);
    expect(rep.share).toEqual({ num: 1, den: 2 });
    const famA = G.familyKey(FAM_A.store_id, FAM_A.ccrc_id, FAM_A.generation);
    const famB = G.familyKey(FAM_B.store_id, FAM_B.ccrc_id, FAM_B.generation);
    const clusters = new Map<string, R>([[famA, { num: 0, den: 0 }], [famB, { num: 0, den: 0 }]]);
    const answered = { [f.q[0]!.qid]: true, [f.q[1]!.qid]: false } as Record<string, boolean>;
    for (const e of f.q) if (e.qid in answered) { const c = clusters.get(G.familyKey(e.store_id, e.ccrc_id, e.generation))!; c.den += 1; if (answered[e.qid]) c.num += 1; }
    const ci = G.clusterBootstrap({ clusters: [...clusters.values()], rng: QS.intervalStreamOf(SEED), mode: 'share' }) as R;
    expect(rep.interval).toEqual({ lower: { ...ci.lower }, upper: { ...ci.upper }, ci: 95, method: 'percentile', B: 10000 });
    expect(rep.claude_code_versions).toEqual(['2.9.1 (Claude Code)']);
  });

  it('no forbidden key at any depth and no PASS in the text; the guard throws on each planted key and on PASS', async () => {
    const f = await reportFixture();
    await run(f.home, f.reportArgv());
    const text = readFileSync(join(f.out, 'single-report.json'), 'utf8');
    const keys: string[] = [];
    const walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } };
    walk(JSON.parse(text));
    for (const k of ['verdict', 'gate', 'criteria', 'lift', 'delta', 'pass']) expect(keys, k).not.toContain(k);
    expect(text).not.toContain('PASS');
    const rep = JSON.parse(text) as R;
    expect(() => QS.assertNoComparison(rep), 'CONTROL: the report itself passes').not.toThrow();
    for (const k of QS.REPORT_FORBIDDEN_KEYS as string[]) {
      expect(() => QS.assertNoComparison({ ...rep, [k]: 0 }), k).toThrow(TypeError);
      expect(() => QS.assertNoComparison({ ...rep, counts: { ...rep.counts, [k.toUpperCase()]: 0 } }), `nested ${k}`).toThrow(TypeError);
    }
    expect(() => QS.assertNoComparison({ ...rep, inputs: [{ lift: 1 }] }), 'inside a list').toThrow(TypeError);
    expect(() => QS.assertNoComparison({ ...rep, judge_model: 'PASS' })).toThrow(TypeError);
  });

  it('mixed releases refuse release-moved: the arms on one release, the judge on another', async () => {
    const f = await reportFixture();
    const j = json(f.judged.path);
    const p = join(mkTmp('ccrc-qs-in-'), 'judged.json');
    writeFileSync(p, `${L.canonicalJson({ ...j, ccrc_release: 'v9.9.9' }) as string}\n`);
    const r = await run(f.home, f.reportArgv({ path: p, sha: shaOfFile(p) }));
    expect(r.refusal).toMatchObject({ word: 'release-moved', detail: `the arms ran on ${STAMP}, the judge on v9.9.9` });
  });

  it('a report whose answered count is zero refuses: no share without a denominator', () => {
    const e = entry(FAM_A, 1);
    const answers = new Map([[e.qid as string, { question_state: 'run-failed' }]]);
    expect(() => QS.singleReportOf({ setup: { seed: SEED, settings_mode: 'restricted', judge_model: OPUS }, setupSha256: 'a'.repeat(64), frozen: { entries: [e] },
      frozenSha256: 'b'.repeat(64), summary: { finished_ms: 1, ccrc_release: STAMP, claude_code_versions: [], steer_armed: 'no', agents_on_armed: 'no' },
      summarySha256: 'c'.repeat(64), judged: { claude_code_version: 'x' }, judgedSha256: 'd'.repeat(64), answers })).toThrow(/no question was answered/);
  });

  it('run 4809, fix round 1, M1: the report carries the summary\'s start mode, and none from a summary that records none', () => {
    const e = entry(FAM_A, 1);
    const answers = new Map([[e.qid as string, { question_state: 'answered', answer_field: { state: 'value' }, correct: true }]]);
    const summary = { finished_ms: 1, settings_mode: 'fallback', ccrc_release: STAMP, claude_code_versions: [], steer_armed: 'no', agents_on_armed: 'no' };
    const reportOf = (s: R): R => QS.singleReportOf({ setup: { seed: SEED, settings_mode: 'restricted', judge_model: OPUS }, setupSha256: 'a'.repeat(64),
      frozen: { entries: [e] }, frozenSha256: 'b'.repeat(64), summary: s, summarySha256: 'c'.repeat(64), judged: { claude_code_version: 'x' },
      judgedSha256: 'd'.repeat(64), answers }) as R;
    expect(reportOf({ ...summary, start_mode: 'restricted' }).start_mode).toBe('restricted');
    expect(Object.hasOwn(reportOf(summary), 'start_mode'), 'an older summary: no start mode is guessed').toBe(false);
    expect(Object.hasOwn(reportOf({ ...summary, start_mode: 'sideways' }), 'start_mode'), 'nor carried from a word no mode is').toBe(false);
  });

  it('the armed words: steer yes, no, partial and unmeasured, agents-on yes, no and unmeasured, a failed lstat never read as no', () => {
    expect(QS.steerWordOf({ off: 'absent', steerOff: 'absent', families: ['present', 'present'] })).toBe('yes');
    expect(QS.steerWordOf({ off: 'absent', steerOff: 'absent', families: ['present', 'absent'] })).toBe('partial');
    expect(QS.steerWordOf({ off: 'absent', steerOff: 'absent', families: ['absent', 'absent'] })).toBe('no');
    expect(QS.steerWordOf({ off: 'present', steerOff: 'absent', families: ['present'] }), 'history-off stops steering').toBe('no');
    expect(QS.steerWordOf({ off: 'absent', steerOff: 'present', families: ['present'] }), 'steer-off too').toBe('no');
    expect(QS.steerWordOf({ off: 'absent', steerOff: 'absent', families: ['present', 'unmeasured'] })).toBe('unmeasured');
    expect(QS.agentsWordOf({ state: 'absent' })).toBe('no');
    expect(QS.agentsWordOf({ state: 'unmeasured' })).toBe('unmeasured');
    expect(QS.agentsWordOf({ state: 'present', isFile: true, isSymbolicLink: false })).toBe('yes');
    expect(QS.agentsWordOf({ state: 'present', isFile: false, isSymbolicLink: true })).toBe('no');
    const home = mkTmp('ccrc-qs-armed-');
    expect(QS.armedWordsOf(home, ['quiz-a', 'quiz-b'])).toEqual({ steer: 'no', agents: 'no' });
    const steerDir = join(home, L.SWITCHES.steerOnDir as string);
    mkdirSync(steerDir, { recursive: true });
    writeFileSync(join(steerDir, 'quiz-a'), '');
    writeFileSync(join(home, L.SWITCHES.agentsOn as string), '');
    expect(QS.armedWordsOf(home, ['quiz-a', 'quiz-b'])).toEqual({ steer: 'partial', agents: 'yes' });
    writeFileSync(join(steerDir, 'quiz-b'), '');
    expect(QS.armedWordsOf(home, ['quiz-a', 'quiz-b']).steer).toBe('yes');
    if ((process.getuid?.() ?? 1) !== 0) {
      chmodSync(join(home, '.ccrc', 'history'), 0o000);
      try {
        expect(QS.armedWordsOf(home, ['quiz-a']), 'a failed lstat is unmeasured').toEqual({ steer: 'unmeasured', agents: 'unmeasured' });
      } finally {
        chmodSync(join(home, '.ccrc', 'history'), 0o700);
      }
    }
  });
});

// ── Fix round 1 (review 2409): the --out the module adopts, the week's budget, step 0b on a moved build, the summary ──
describe('fix round 1: a --out the module did not make is never adopted (F1), and a week never runs in the setup\'s (F6)', () => {
  it('arms, judge and report against a W2 run\'s --out (the driver\'s marker alone) each refuse out-refused and leave its bytes unchanged', async () => {
    const f = await reportFixture();
    const w2 = D.prepareOut(freshOut('w2')) as string;   // a W2 run's --out, as the driver makes it
    mkdirSync(join(w2, 'quiz'), { mode: 0o700 });
    writeFileSync(join(w2, 'quiz', 'w2-answer.json'), '{"kind":"fixture"}\n', { mode: 0o600 });
    writeFileSync(join(w2, 'spend.jsonl'), '', { mode: 0o600 });
    const before = tree(w2);
    const forms: Array<[string, string[]]> = [
      ['arms', ['arms', '--out', w2, ...inp('setup', f.s), ...inp('frozen', f.fz)]],
      ['judge', ['judge', '--out', w2, ...inp('setup', f.s), ...inp('frozen', f.fz), ...inp('arms-summary', f.sum)]],
      ['report', ['report', '--out', w2, ...inp('setup', f.s), ...inp('frozen', f.fz), ...inp('arms-summary', f.sum), ...inp('judged', f.judged)]],
    ];
    const spawned = runs(f.home).length;
    for (const [name, argv] of forms) {
      const r = await run(f.home, argv, FAKE);
      expect(r.refusal, name).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/^\.ccrc-history-quiz-single absent: /) });
      expect(tree(w2), `${name} wrote nothing into the W2 --out`).toEqual(before);
    }
    expect(runs(f.home).length, 'nothing was spawned').toBe(spawned);
    expect(existsSync(join(w2, '.ccrc-history-quiz-single'))).toBe(false);
  });

  it('a --out nested in a W2 run\'s --out, as spelled or through a symlink into it, is refused for arms, judge and report, before anything is made (F1-a)', async () => {
    const f = await reportFixture();
    const w2 = D.prepareOut(freshOut('w2')) as string;
    mkdirSync(join(w2, 'deep'), { mode: 0o700 });
    writeFileSync(join(w2, 'spend.jsonl'), '', { mode: 0o600 });
    const link = join(mkTmp('ccrc-qs-link-'), 'into-w2');
    symlinkSync(join(w2, 'deep'), link);
    const before = tree(w2);
    const spawned = runs(f.home).length;
    for (const [where, out] of [['nested', join(w2, 'week')], ['nested deeper', join(w2, 'deep', 'week')], ['through a symlink', join(link, 'week')]] as const) {
      const forms: Array<[string, string[]]> = [
        ['arms', ['arms', '--out', out, ...inp('setup', f.s), ...inp('frozen', f.fz)]],
        ['judge', ['judge', '--out', out, ...inp('setup', f.s), ...inp('frozen', f.fz), ...inp('arms-summary', f.sum)]],
        ['report', ['report', '--out', out, ...inp('setup', f.s), ...inp('frozen', f.fz), ...inp('arms-summary', f.sum), ...inp('judged', f.judged)]],
      ];
      for (const [name, argv] of forms) {
        const r = await run(f.home, argv, FAKE);
        expect(r.refusal, `${name}, ${where}`).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/^--out is inside .*, which holds the driver's marker \.ccrc-history-replay: /) });
        expect(tree(w2), `${name}, ${where}: nothing made in the W2 --out`).toEqual(before);
      }
    }
    expect(runs(f.home).length, 'nothing was spawned').toBe(spawned);
  });

  it('a week nested in the setup\'s --out is refused the same way (F1-a)', async () => {
    const w = await week();
    const before = tree(w.s.out);
    const r = await run(w.home, ['arms', '--out', join(w.s.out, 'week'), ...inp('setup', w.s), ...inp('frozen', w.fz)], FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/^--out is inside /) });
    expect(tree(w.s.out)).toEqual(before);
    expect(runs(w.home)).toEqual([]);
  });

  it('arms refuses a --out holding this setup\'s setup.json, before its claim and any spawn', async () => {
    const w = await week();
    const before = tree(w.s.out);
    const r = await run(w.home, ['arms', '--out', w.s.out, ...inp('setup', w.s), ...inp('frozen', w.fz)], FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/holds this setup's setup\.json/) });
    expect(tree(w.s.out)).toEqual(before);
    expect(runs(w.home)).toEqual([]);
  });
});

describe('fix round 1: --budget is the week\'s, the arms and the judge together (F3)', () => {
  /** Run 4431: the ledger's rows outside step 0b, which spends from the pilot's own allowance: what --budget's arms spent. */
  const armsSideOf = (out: string): number => (D.spendLinesOf(out) as R[])
    .filter((l) => !(l.name as string).startsWith('quiz/step0b/')).reduce((a, l) => a + (l.tokens as number), 0);
  it('the judge\'s cap is what the arms left of --budget, and a resumed judge stops at the same point', async () => {
    const w = await week();
    // Each judge run spends 65 and labels nothing, so every job owes a second attempt. The gate runs before every spawn,
    // and the batch's two jobs start at the judge's concurrency (2) before either has spent: both pass a cap of 1, and the
    // gate stops the first spawn of the second attempts' batch. That is the bound: two whole runs past the stop.
    writeFileSync(join(w.home, STUB_DIR, 'default.jsonl'), stream({ text: 'LABEL: fixture' }));
    const scratch = freshOut('measure');
    expect((await run(w.home, ['arms', '--out', scratch, ...inp('setup', w.s), ...inp('frozen', w.fz)], FAKE)).refusal).toBeNull();
    const armsSpend = armsSideOf(scratch);   // run 4431: step 0b's rows are the pilot allowance's, not --budget's
    expect(armsSpend, 'fixture: the arms spend something').toBeGreaterThan(0);
    reSetup(w, { budget: armsSpend + 1 });
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(armsSideOf(w.out), 'the arms spend the same on the week\'s ledger').toBe(armsSpend);
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    const judgeArgv = ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)];
    const at = runs(w.home).length;
    const first = await run(w.home, judgeArgv, FAKE);
    expect(first.refusal?.word).toBe('budget-exhausted');
    expect(runs(w.home).length - at, 'one batch of judge runs, then the week\'s budget is spent').toBe(2);
    const again = await run(w.home, judgeArgv, FAKE);
    expect(again.refusal?.word, 'a resumed judge gets no fresh budget').toBe('budget-exhausted');
    expect(runs(w.home).length - at, 'and stops at the same point').toBe(2);
    expect(existsSync(join(w.out, 'quiz', 'judged.json'))).toBe(false);
  });

  it('arms that spent the whole --budget leave the judge nothing: it refuses before any spawn', async () => {
    const w = await week();
    const scratch = freshOut('measure');
    expect((await run(w.home, ['arms', '--out', scratch, ...inp('setup', w.s), ...inp('frozen', w.fz)], FAKE)).refusal).toBeNull();
    const armsSpend = armsSideOf(scratch);   // run 4431: step 0b's rows are the pilot allowance's, not --budget's
    reSetup(w, { budget: armsSpend + 1 });
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    // One more arms-side row (a repeated name, as the ledger allows) takes the arms' spend past the whole --budget.
    const ledger = join(w.out, 'spend.jsonl');
    const rows = readFileSync(ledger, 'utf8').split('\n').filter((l) => l !== '');
    const extra = rows.find((l) => !l.includes('/judge/') && !l.includes('/step0b/') && (JSON.parse(l) as R).tokens > 0)!;
    writeFileSync(ledger, `${rows.join('\n')}\n${extra}\n`);
    const outside = armsSideOf(w.out);
    expect(outside).toBeGreaterThan(armsSpend);
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    const at = runs(w.home).length;
    const r = await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)], FAKE);
    expect(r.refusal).toEqual({ word: 'budget-exhausted', detail: `spent ${outside} of ${armsSpend + 1} before the judge: --budget is the week's, arms and judge together` });
    expect(runs(w.home).length).toBe(at);
  });
});

describe('fix rounds 1 and 2: a resumed arms probes step 0b again on a build it never probed, under that build\'s names (F4)', () => {
  const step0bRuns = (home: string): number => runs(home).length - questionRuns(home).length;
  const turnRuns = (home: string): number => runs(home).filter((r) => r.stdin === D.TURN_PROBE_PROMPT).length;
  const resultOf = (w: { out: string; mode: string }): R => json(join(w.out, 'quiz', 'step0b', `${w.mode}.json`));
  /** The account's limits row at `pct` (the gate stops at 70). */
  const limitsAt = (home: string, pct: number): void => {
    const nowS = Math.floor(Date.now() / 1000);
    writeFileSync(join(home, '.cc-limits', 'up-a.json'), JSON.stringify({ five: pct, seven: pct, ts: nowS - 60, fiveResetAt: nowS + 3600, sevenResetAt: nowS + 86400 }));
  };
  /** FAKE, with the limits row raised past the threshold from the recheck stand-in once `when` holds: the next spawn's gate
   *  stops the run there (limits-threshold), a real stop at a chosen point. Every step 0b card asks recheck of the one
   *  question it reads, and the arms' preflight of its whole pending batch, each before its spawns. */
  const tripWhen = (home: string, when: (es: R[]) => boolean): R => ({ ...FAKE,
    recheck: async (rs: unknown, es: R[]): Promise<Map<string, R>> => { if (when(es)) limitsAt(home, 90); return (FAKE.recheck as (a: unknown, b: R[]) => Promise<Map<string, R>>)(rs, es); } });
  const armsPreflight = (es: R[]): boolean => es.length > 1;
  /** A week whose first arms passes step 0b on 2.9.1, then stops before any question runs. */
  async function stoppedAfterStep0b() {
    const w = await week();
    const r = await run(w.home, w.argv(), tripWhen(w.home, armsPreflight));
    expect(r.refusal?.word, 'fixture: stopped after step 0b').toBe('limits-threshold');
    expect(questionRuns(w.home), 'fixture: no question ran').toEqual([]);
    expect(resultOf(w).passed).toBe(true);
    limitsAt(w.home, 10);
    return w;
  }
  const token = (v: string): string => QS.buildTokenOf(v) as string;

  it('every round\'s runs carry the build and the round: round 0 under the first build\'s token', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const names = (resultOf(w).runs as R[]).map((x) => x.name as string);
    expect(names.length).toBeGreaterThan(1);
    for (const n of names) expect(n.startsWith(`quiz/step0b/${w.mode}.${token('2.9.1 (Claude Code)')}.r0/`), n).toBe(true);
    expect(token('2.9.1 (Claude Code)')).toMatch(/^v2\.9\.1-claude-code-[0-9a-f]{8}$/);
    expect(token('2.9.1 (Claude Code)'), 'two lines that fold alike still name apart').not.toBe(token('2.9.1 [claude code]'));
  });

  it('the same build reuses the passed result; another build, with questions still to run, probes again before the next arm', async () => {
    const w = await stoppedAfterStep0b();
    const n = step0bRuns(w.home);
    expect(n, 'fixture: step 0b ran').toBeGreaterThan(0);
    const same = await run(w.home, w.argv(), tripWhen(w.home, armsPreflight));
    expect(same.refusal?.word, 'stopped again at the arms\' preflight, past step 0b').toBe('limits-threshold');
    expect(same.stderr).not.toMatch(/probing again/);
    expect(step0bRuns(w.home), 'the build it probed: reused').toBe(n);
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    const pinA = readFileSync(pinPath);
    expect(json(pinPath).key.claude_code, 'fixture: the pin holds the first build').toBe('2.9.1 (Claude Code)');
    limitsAt(w.home, 10);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const moved = await run(w.home, w.argv(), FAKE);
    expect(moved.refusal).toBeNull();
    // run 4809, fix round 1, M2: the re-probe moves the pin's key to the build it probes; its release and round stay
    const pinB = json(pinPath);
    expect(pinB.key.claude_code, 'the pin now names the build the re-probe ran on').toBe('2.9.2 (Claude Code)');
    expect({ ...pinB, key: null }, 'nothing but the key moved').toEqual({ ...(JSON.parse(pinA.toString('utf8')) as R), key: null });
    expect(moved.stderr).toMatch(/step 0b probed 2\.9\.1 \(Claude Code\), this node runs 2\.9\.2 \(Claude Code\): probing again/);
    expect(step0bRuns(w.home), 'another build: probed again').toBe(2 * n);
    const res = resultOf(w);
    expect(res.round).toBe(1);
    expect(new Set((res.batches as R[]).map((b) => b.claude_code_version))).toEqual(new Set(['2.9.2 (Claude Code)']));
    expect(questionRuns(w.home).length, 'then the arms ran').toBeGreaterThan(0);
    expect(json(join(w.out, 'quiz', 'arms-summary.json')).step0b.sha256).toBe(shaOfFile(join(w.out, 'quiz', 'step0b', `${w.mode}.json`)));
  });

  it('a probe stopped part-way on one build and resumed on another runs fresh probes, never the first build\'s runs (F4-a)', async () => {
    const w = await stoppedAfterStep0b();
    const a = resultOf(w);
    const aSha = shaOfFile(join(w.out, 'quiz', 'step0b', `${w.mode}.json`));
    expect(turnRuns(w.home)).toBe(1);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const atB = turnRuns(w.home);
    const b = await run(w.home, w.argv(), tripWhen(w.home, () => turnRuns(w.home) > atB));
    expect(b.refusal?.word, 'build B: stopped after its round\'s turn-bound run').toBe('limits-threshold');
    expect(turnRuns(w.home), 'B\'s turn-bound run finished').toBe(2);
    // fix round 2, F1 (call 3181), an intended change (was, fix round 1, M2: the key moved to B before B's round spawned): B's
    // round reached no verdict, so the pin keeps A's key, and a week closed here would reopen on B
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).key.claude_code).toBe('2.9.1 (Claude Code)');
    expect(shaOfFile(join(w.out, 'quiz', 'step0b', `${w.mode}.json`)), 'no result was written for B').toBe(aSha);
    limitsAt(w.home, 10);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.3 (Claude Code)\n');
    const c = await run(w.home, w.argv(), FAKE);
    expect(c.refusal).toBeNull();
    expect(turnRuns(w.home), 'build C ran its own turn-bound run, B\'s was not reused').toBe(3);
    const res = resultOf(w);
    expect(res.round).toBe((a.round as number) + 1);
    const names = [...(res.runs as R[]).map((x) => x.name as string), ...(res.batches as R[]).flatMap((x) => x.runs as string[])];
    for (const n of names) expect(n.startsWith(`quiz/step0b/${w.mode}.${token('2.9.3 (Claude Code)')}.r1/`), n).toBe(true);
    expect(names.some((n) => n.includes(token('2.9.2 (Claude Code)'))), 'no run of B is recorded').toBe(false);
    expect(new Set((res.batches as R[]).map((x) => x.claude_code_version))).toEqual(new Set(['2.9.3 (Claude Code)']));
  });

  it('a resumed arms with every question settled does not probe again on a moved build: nothing runs, and the summary\'s step 0b sha stays true (F4-b)', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const step0bPath = join(w.out, 'quiz', 'step0b', `${w.mode}.json`);
    const sha = shaOfFile(step0bPath);
    const all = runs(w.home).length;
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    const pin = readFileSync(pinPath);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const noSkill = stream({ skills: [], session: 'fixture-qs-noskill', calls: [{ command: 'x' }] });
    plantStep0b(w.home, w.mode, Object.fromEntries((D.STEP0B_PROBES as string[]).map((p) => [p, noSkill])));   // a probe now would fail
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toBeNull();
    expect(r.stderr).toMatch(/every question is settled, so nothing runs and step 0b is not probed again/);
    expect(runs(w.home).length, 'nothing ran on the new build').toBe(all);
    expect(shaOfFile(step0bPath), 'the passed result stands').toBe(sha);
    expect(json(join(w.out, 'quiz', 'arms-summary.json')).step0b.sha256).toBe(sha);
    expect(readFileSync(pinPath).equals(pin), 'fix round 1, M2: no re-probe, so the pin keeps its key').toBe(true);
  });

  // fix round 2, F1 (call 3181): the case review 4841 traced. A's pilot spent the allowance, and the arms stopped resumably; on
  // B the re-probe's first preflight is refused on the attempt's own pilot ledger, before any verdict, so the pin keeps A's key
  // and the runner's next tick opens `.a2` on B (history-quiz-unattended, "a week closed on its own pilot allowance").
  // Mutation row: the re-key moved back before the round spawns reds this.
  it('a resumed arms on a new build whose pilot allowance is spent refuses pilot-allowance-exhausted, and the pin keeps the old build\'s key', async () => {
    const w = await stoppedAfterStep0b();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    const pinA = readFileSync(pinPath);
    const spent = (D.spendLinesOf(w.out) as R[]).filter((l) => (l.name as string).startsWith('quiz/step0b/')).reduce((a, l) => a + (l.tokens as number), 0);
    const ledger = join(w.out, 'spend.jsonl');
    writeFileSync(ledger, `${readFileSync(ledger, 'utf8')}${L.canonicalJson({ name: 'quiz/step0b/restricted.planted.r0/planted', tokens: (QS.PILOT_ALLOWANCE as number) - spent, ts_ms: Date.now() }) as string}\n`, { mode: 0o600 });
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const before = runs(w.home).length;
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word).toBe('pilot-allowance-exhausted');
    expect(r.stderr, 'B was due a re-probe').toMatch(/this node runs 2\.9\.2 \(Claude Code\): probing again/);
    expect(runs(w.home).length, 'nothing spawned on B').toBe(before);
    expect(readFileSync(pinPath).equals(pinA), 'no verdict on B, so the pin keeps A\'s key').toBe(true);
    expect(json(pinPath).key.claude_code).toBe('2.9.1 (Claude Code)');
  });

  it('a re-probe that fails refuses pilot-failed, records the failure, and leaves the summary as it was', async () => {
    const w = await stoppedAfterStep0b();
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    const sum = shaOfFile(sumPath);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const noSkill = stream({ skills: [], session: 'fixture-qs-noskill', calls: [{ command: 'x' }] });
    plantStep0b(w.home, w.mode, Object.fromEntries((D.STEP0B_PROBES as string[]).map((p) => [p, noSkill])));
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word).toBe('pilot-failed');
    expect(resultOf(w)).toMatchObject({ passed: false });
    // fix round 2, F1: a failed verdict is B's verdict, so the pin moves to B beside the result
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).key.claude_code).toBe('2.9.2 (Claude Code)');
    expect(shaOfFile(sumPath), 'no summary after a failed probe').toBe(sum);
    expect(questionRuns(w.home), 'no question ran').toEqual([]);
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word, 'and the week stays failed').toBe('pilot-failed');
  });
});

// ── quiz-pilot-checks ruling 5: `arms --repilot`, the one door that pilots a failed week's --out again ─────────────────
describe('quiz-pilot-checks ruling 5: arms --repilot pilots a failed week again on its own ledger', () => {
  const noSkill = stream({ skills: [], session: 'fixture-qs-noskill', calls: [{ command: 'x' }] });
  const failAll = (w: { home: string; mode: string }): void => plantStep0b(w.home, w.mode, Object.fromEntries((D.STEP0B_PROBES as string[]).map((p) => [p, noSkill])));
  const resultPath = (w: { out: string; mode: string }): string => join(w.out, 'quiz', 'step0b', `${w.mode}.json`);
  async function failedWeek() {
    const w = await week();
    failAll(w);
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal?.word, 'fixture: the first pilot failed').toBe('pilot-failed');
    return w;
  }

  it('CONTROL: without --repilot a failed pilot still refuses pilot-failed, and nothing spawns', async () => {
    const w = await failedWeek();
    const before = runs(w.home).length;
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word).toBe('pilot-failed');
    expect(runs(w.home).length).toBe(before);
  });

  it('on a new release: the failed result is kept, the week is re-pinned, the pilot runs as round 1, passes, and the arms run', async () => {
    const w = await failedWeek();
    const failedBytes = readFileSync(resultPath(w));
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toBeNull();
    expect(readFileSync(join(w.out, QS.step0bFailedRel(w.mode, 0) as string)).equals(failedBytes), 'the failed round 0 result is kept as it was').toBe(true);
    expect(json(resultPath(w))).toMatchObject({ round: 1, passed: true });
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).ccrc_release).toBe('v9.9.9');
    expect(json(join(w.out, 'quiz', 'arms-summary.json'))).toMatchObject({ stop: null, ccrc_release: 'v9.9.9' });
    expect(questionRuns(w.home).length, 'the arms ran after the passing pilot').toBeGreaterThan(0);
  });

  // run 4431 (was: "... counts toward the week's --budget"): step 0b spends from the pilot's own allowance. Fix round 1 (review
  // 4458, F4): the case now reads the pilot's share itself, through the driver's split.
  it('both pilots spend on the week\'s one ledger, so the first pilot\'s spend counts toward the week\'s one pilot allowance', async () => {
    const w = await failedWeek();
    const firstPilot = D.spentSoFar(w.out) as number;
    expect(firstPilot, 'fixture: the first pilot spent').toBeGreaterThan(0);
    expect(QS.spendPartsOf(D.spendLinesOf(w.out)), 'the first pilot\'s whole spend is the pilot\'s share').toMatchObject({ pilot: firstPilot, arms: 0, judge: 0 });
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    await run(w.home, w.argv(['--repilot']), FAKE);
    const names = (D.spendLinesOf(w.out) as R[]).map((l) => l.name as string);
    expect(names.some((n) => n.includes('.r0/')) && names.some((n) => n.includes('.r1/')), 'both rounds are on this --out\'s ledger').toBe(true);
    expect(D.spentSoFar(w.out) as number).toBeGreaterThan(firstPilot);
    const parts = QS.spendPartsOf(D.spendLinesOf(w.out)) as R;
    expect(parts.pilot as number, 'both pilots\' rows are the one pilot share').toBeGreaterThan(firstPilot);
    expect(parts.pilot as number, 'inside the allowance').toBeLessThan(QS.PILOT_ALLOWANCE as number);
  });

  it('a re-pilot that fails again refuses pilot-failed and keeps both failed results', async () => {
    const w = await failedWeek();
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal?.word).toBe('pilot-failed');
    expect(json(resultPath(w))).toMatchObject({ round: 1, passed: false });
    expect(existsSync(join(w.out, QS.step0bFailedRel(w.mode, 0) as string))).toBe(true);
    expect(questionRuns(w.home)).toEqual([]);
  });

  it('with a passed result here, --repilot changes nothing: the arms run as any arms does', async () => {
    const w = await week();
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toBeNull();
    expect(json(resultPath(w))).toMatchObject({ round: 0, passed: true });
    expect(existsSync(join(w.out, QS.step0bFailedRel(w.mode, 0) as string))).toBe(false);
  });

  it('refuses out-refused when an arm batch was planned on the --out: a week\'s arms never span two releases', async () => {
    const w = await week({ budget: '100' });   // run 4431: under one arm batch, step 0b being apart from --budget
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word, 'fixture: the arms started and stopped at the budget').toBe('budget-exhausted');
    expect(D.readArmManifests(w.out, 'quiz').length, 'fixture: an arm batch was planned').toBeGreaterThan(0);
    // The shape a re-probe on a new build leaves when it fails after arms ran, written here rather than run (fix round 1,
    // review 4458 F5: a re-probe now spends from the pilot's allowance, so the budget stop no longer prevents one): the result
    // is this setup's, its pilot failed, and arm batches stand beside it.
    writeFileSync(resultPath(w), `${L.canonicalJson({ ...json(resultPath(w)), round: 1, passed: false }) as string}\n`);
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word, 'CONTROL: without --repilot it refuses as a failed pilot').toBe('pilot-failed');
    const pinBefore = readFileSync(join(w.out, QS.RELEASE_PIN_FILE as string));
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/^--repilot: an arm batch was planned/) });
    expect(readFileSync(join(w.out, QS.RELEASE_PIN_FILE as string)).equals(pinBefore), 'the pin is untouched').toBe(true);
  });

  // fix round 1, F3: both write sites compose the pin through releasePinText; each is held to the literal fields.
  it('the pin each write site leaves is exactly the release pin\'s fields: the first start at round 0, a re-pilot at its round', async () => {
    const w = await failedWeek();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    // stage B, B0: each pin now records the pilot key it was written on
    expect(json(pinPath), 'the first start').toEqual({ kind: QS.RELEASE_PIN_KIND, v: 1, setup_sha256: w.s.sha, ccrc_release: STAMP, round: 0, key: QK() });
    expect(readFileSync(pinPath, 'utf8')).toBe(QS.releasePinText(w.s.sha, STAMP, 0, QK()));
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(json(pinPath), 'the re-pilot\'s replacement').toEqual({ kind: QS.RELEASE_PIN_KIND, v: 1, setup_sha256: w.s.sha, ccrc_release: 'v9.9.9', round: 1, key: QK() });
    expect(readFileSync(pinPath, 'utf8')).toBe(QS.releasePinText(w.s.sha, 'v9.9.9', 1, QK()));
  });

  it('a pin that is not this setup\'s is never replaced: --repilot refuses out-refused (fix round 1, F3)', async () => {
    const w = await failedWeek();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    writeFileSync(pinPath, QS.releasePinText('0'.repeat(64), STAMP, 0, QK()) as string);
    const before = readFileSync(pinPath);
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/is not this run's pin/) });
    expect(readFileSync(pinPath).equals(before)).toBe(true);
  });

  // fix round 2 (review 3528, F2): the pin reader's and the composer's own guards, each with a case that fails on removal.
  it('a pin with no round, as older code wrote it, reads as round 0: --repilot pilots as round 1 on the new release', async () => {
    const w = await failedWeek();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    writeFileSync(pinPath, `${L.canonicalJson({ kind: QS.RELEASE_PIN_KIND, v: 1, setup_sha256: w.s.sha, ccrc_release: STAMP }) as string}\n`);
    expect(json(pinPath).round, 'fixture: the pin carries no round').toBeUndefined();
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toBeNull();
    expect(json(resultPath(w))).toMatchObject({ round: 1, passed: true });
    expect(json(pinPath)).toMatchObject({ ccrc_release: 'v9.9.9', round: 1 });
    expect(existsSync(join(w.out, QS.step0bFailedRel(w.mode, 0) as string)), 'the round 0 result kept').toBe(true);
  });

  // review 3533, F5: a round that is present but damaged reads as round 0, as the absent one does (no writer makes one); the
  // mutant that reads it as written (`round: p.round`) refuses 1.5, '2' and 7.5 out-refused, so these rows tell the two apart.
  for (const damaged of [1.5, '2', -3, 7.5, null]) {
    it(`a pin whose round is present but damaged (${JSON.stringify(damaged)}) reads as round 0: --repilot pilots as round 1`, async () => {
      const w = await failedWeek();
      const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
      writeFileSync(pinPath, `${L.canonicalJson({ kind: QS.RELEASE_PIN_KIND, v: 1, setup_sha256: w.s.sha, ccrc_release: STAMP, round: damaged }) as string}\n`);
      expect(json(pinPath).round, 'fixture: the pin carries the damaged round').toEqual(damaged);
      plantStep0b(w.home, w.mode);
      setRelease(w.home, 'v9.9.9');
      const r = await run(w.home, w.argv(['--repilot']), FAKE);
      expect(r.refusal).toBeNull();
      expect(json(resultPath(w))).toMatchObject({ round: 1, passed: true });
      expect(json(pinPath)).toMatchObject({ ccrc_release: 'v9.9.9', round: 1 });
    });
  }

  it('a pin whose round is past the next one is refused out-refused, and nothing is replaced', async () => {
    const w = await failedWeek();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    writeFileSync(pinPath, QS.releasePinText(w.s.sha, STAMP, 2, QK()) as string);
    const pin = readFileSync(pinPath);
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/names round 2, past the next round 1/) });
    expect(readFileSync(pinPath).equals(pin)).toBe(true);
    expect(existsSync(join(w.out, QS.step0bFailedRel(w.mode, 0) as string))).toBe(false);
  });

  it('a pin of another kind is refused by the pin reader, even with this setup\'s sha', async () => {
    const w = await failedWeek();
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    writeFileSync(pinPath, `${L.canonicalJson({ kind: 'not-the-pin', v: 1, setup_sha256: w.s.sha, ccrc_release: STAMP, round: 0 }) as string}\n`);
    const pin = readFileSync(pinPath);
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/is not this run's pin/) });
    expect(readFileSync(pinPath).equals(pin)).toBe(true);
  });

  it('a failed week whose pin was removed is refused out-refused: --repilot never pins a week afresh', async () => {
    const w = await failedWeek();
    rmSync(join(w.out, QS.RELEASE_PIN_FILE as string));
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/^--repilot: no quiz\/arms-release\.json beside a failed step 0b/) });
    expect(existsSync(join(w.out, QS.RELEASE_PIN_FILE as string)), 'nothing was written').toBe(false);
  });

  it('the composer refuses a round that is not a non-negative integer', () => {
    for (const bad of [-1, 1.5, Number.NaN, '1', null, undefined]) {
      expect(() => QS.releasePinText('a'.repeat(64), 'v1', bad, QK()), String(bad)).toThrow(TypeError);
    }
    expect(QS.releasePinText('a'.repeat(64), 'v1', 0, QK()), 'CONTROL').toMatch(/"round":0/);
  });

  it('the composer refuses a key that is no pilot key (stage B, B0)', () => {
    const bad: unknown[] = [undefined, null, {}, { ...QK(), claude_code: '' }, { ...QK(), code_shas: {} },
      { ...QK(), code_shas: { f: 'not-hex' } }, { ...QK(), pilot_shas: {} }, { ...QK(), skill_sha256: 'not-hex' }, { ...QK(), extra: 1 },
      // fix round 1: a key lacking a part is no key to pin
      { claude_code: 'b', code_shas: QK().code_shas }];
    for (const k of bad) expect(() => QS.releasePinText('a'.repeat(64), 'v1', 0, k), JSON.stringify(k)).toThrow(TypeError);
    expect(JSON.parse(QS.releasePinText('a'.repeat(64), 'v1', 0, QK()) as string).key, 'CONTROL').toEqual(QK());
  });

  // fix round 1, F2: a re-pilot round that stopped before its result was written resumes only on its own release.
  /** A failed week whose re-pilot on v9.9.9 stopped (limits-threshold) after its box run, before any result was written. */
  async function stoppedRepilot() {
    const w = await failedWeek();
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    let cards = 0;
    const limits = (pct: number): void => {
      const nowS = Math.floor(Date.now() / 1000);
      writeFileSync(join(w.home, '.cc-limits', 'up-a.json'), JSON.stringify({ five: pct, seven: pct, ts: nowS - 60, fiveResetAt: nowS + 3600, sevenResetAt: nowS + 86400 }));
    };
    const trip: R = { ...FAKE, recheck: async (rs: unknown, es: R[]): Promise<Map<string, R>> => {
      cards += 1;
      if (cards === 2) limits(90);   // the card before the first arm batch: the next spawn's gate stops the round
      return (FAKE.recheck as (a: unknown, b: R[]) => Promise<Map<string, R>>)(rs, es);
    } };
    const r = await run(w.home, w.argv(['--repilot']), trip);
    expect(r.refusal?.word, 'fixture: the re-pilot round stopped').toBe('limits-threshold');
    expect(json(resultPath(w)), 'fixture: no round 1 result yet').toMatchObject({ round: 0, passed: false });
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)), 'fixture: the pin names the round under way').toMatchObject({ ccrc_release: 'v9.9.9', round: 1 });
    limits(10);
    return w;
  }

  it('the round under way, resumed on its own release: it finishes as round 1 and the arms run', async () => {
    const w = await stoppedRepilot();
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toBeNull();
    expect(json(resultPath(w))).toMatchObject({ round: 1, passed: true });
    expect(questionRuns(w.home).length).toBeGreaterThan(0);
  });

  for (const [why, tag] of [['forward to a newer release', 'v9.9.10'], ['back to the release that already failed', STAMP]] as Array<[string, string]>) {
    it(`the round under way, resumed after the release moved ${why}: repilot-release-moved, the pin and the result untouched`, async () => {
      const w = await stoppedRepilot();
      const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
      const pin = readFileSync(pinPath);
      const res = readFileSync(resultPath(w));
      const before = runs(w.home).length;
      setRelease(w.home, tag);
      const r = await run(w.home, w.argv(['--repilot']), FAKE);
      expect(r.refusal).toMatchObject({ word: 'repilot-release-moved', detail: expect.stringContaining('under way on v9.9.9') });
      expect(readFileSync(pinPath).equals(pin), 'the pin').toBe(true);
      expect(readFileSync(resultPath(w)).equals(res), 'the result').toBe(true);
      expect(runs(w.home).length, 'nothing spawned past the version probe').toBeLessThanOrEqual(before + 1);
      expect(questionRuns(w.home)).toEqual([]);
    });
  }

  it('--repilot is an arms flag only', async () => {
    const w = await week();
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    const r = await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', 'a'.repeat(64), '--repilot'], FAKE);
    expect(r.refusal).toMatchObject({ word: 'args-invalid', detail: '--repilot is not a judge flag' });
  });
});

describe('fix round 1: report recomputes the summary from the answer records (F5)', () => {
  it('an answer record edited after the judge refuses arms-summary-mismatch before any scoring, and no report is written', async () => {
    const f = await reportFixture();
    const p = join(f.out, 'quiz', 'answers', `${f.q[1]!.qid as string}.${TREATMENT}.json`);
    const rec = json(p);
    expect(rec.correct, 'fixture: q[1] answered wrongly').toBe(false);
    writeFileSync(p, `${L.canonicalJson({ ...rec, correct: true }) as string}\n`);
    const r = await run(f.home, f.reportArgv());
    expect(r.refusal).toMatchObject({ word: 'input-invalid', detail: expect.stringMatching(/^arms-summary-mismatch: /) });
    expect(existsSync(join(f.out, 'single-report.json'))).toBe(false);
  });
});

// ── Task 6: W2's readers refuse every file the module writes (the history coordinator's skip condition 1) ─────────
/** Whether every one of W2's record readers refuses this file: loadFinalRecord and loadArmRun (both sections) refuse it
 *  as a record, and validateOpenRecord's draft and final checks fail it. */
function refusedByW2(p: string, fz: Saved): { ok: boolean; accepted: string[] } {
  const sha = shaOfFile(p);
  const flags = { record: p, 'record-sha256': sha, part1: p, 'part1-sha256': sha, frozen: fz.path, 'frozen-sha256': fz.sha };
  const accepted: string[] = [];
  const refuses = (name: string, fn: () => unknown): void => {
    try { fn(); accepted.push(name); } catch (e) { if (!(e instanceof D.DriverRefusal)) throw e; }
  };
  refuses('loadFinalRecord', () => D.loadFinalRecord(flags, { nowMs: Date.now() }));
  refuses('loadArmRun quiz', () => D.loadArmRun(flags, 'quiz', { nowMs: Date.now() }));
  refuses('loadArmRun pilot', () => D.loadArmRun(flags, 'pilot', { nowMs: Date.now() }));
  let value: unknown = null;
  try { value = JSON.parse(readFileSync(p, 'utf8')); } catch { value = null; }
  if (value !== null) {
    const asDraft = { ...(value as R), part: 'draft' };
    const asFinal = { ...(value as R), part: 'final' };
    if ((G.validateOpenRecord(value, { draft: null, predecessor: null, frozen: null }) as R).ok === true) accepted.push('validateOpenRecord');
    if ((G.validateOpenRecord(asDraft, { draft: null, predecessor: null, frozen: null }) as R).ok === true) accepted.push('validateOpenRecord draft');
    if ((G.validateOpenRecord(asFinal, { draft: asDraft, predecessor: null, frozen: { families: [], n_questions: 0 } }) as R).ok === true) accepted.push('validateOpenRecord final');
  }
  return { ok: accepted.length === 0, accepted };
}

describe('Task 6: W2\'s readers refuse every file the module writes (skip condition 1)', () => {
  it('every file under the setup --out and the week --out, each one, is refused by loadFinalRecord, loadArmRun and validateOpenRecord', async () => {
    const f = await reportFixture();
    await run(f.home, f.reportArgv());
    const made = [entry(FAM_A, 7)];
    // The stand-in drives the driver's own writers: the real writer handle pins quiz/writer/<qid>.input.json before its run,
    // and writeBaselineRecord writes quiz/baseline.json (W2's kind), as the real sourceQuiz does.
    const sourceQuiz = async (o: R): Promise<R> => {
      const e = made[0]!;
      const leaf = { text: `the fixture leaf records ${e.fact_raw as string}`, rawLen: 64 };
      await o.writer.ask('quiz', { ...e, leaf, pair: null, span: [leaf] });
      D.writeBaselineRecord(o.out, 'quiz', { storeId: STORE, rows: [D.baselineRow(e.boundary_uuid, { state: 'discard', why: 'fixture-discard' })] });
      return { entries: made.map((x, i) => ({ ...x, rank: ['k', i] })), fidelity: [], counts: {}, asof_same_ms_hits: {} };
    };
    expect((await run(f.home, ['source', '--out', f.s.out, ...inp('setup', f.s)], { sourceQuiz })).refusal).toBeNull();
    const writerInput = join(f.s.out, 'quiz', 'writer', `${made[0]!.qid as string}.input.json`);
    expect(existsSync(writerInput), 'the walk reaches a real writer input').toBe(true);
    const sourcedPath = join(f.s.out, 'quiz', 'sourced.json');
    await run(f.home, ['freeze', '--out', f.s.out, ...inp('setup', f.s), '--sourced', sourcedPath, '--sourced-sha256', shaOfFile(sourcedPath)]);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
    const files = [...walk(f.s.out), ...walk(f.out)].filter((p) => !p.endsWith('.lock'));
    const kinds = new Set(files.map((p) => { try { return (json(p).kind as string | undefined) ?? '-'; } catch { return '-'; } }));
    for (const k of ['ccrc-history-quiz-single-setup', 'ccrc-history-quiz-single-step0b', 'ccrc-history-quiz-single-arms-summary', 'ccrc-history-quiz-single-judged',
      'ccrc-history-quiz-single-report', 'ccrc-history-w2-answer', 'ccrc-history-w2-arm-batch', 'ccrc-history-w2-judge-map', D.SOURCED_KIND as string, 'ccrc-history-w2-quiz',
      D.BASELINE_RECORD_KIND as string]) {
      expect(kinds, `the walk reaches a ${k} file`).toContain(k);
    }
    expect(D.BASELINE_RECORD_KIND).toBe('ccrc-history-w2-baseline');
    expect(files, 'the writer input is among the walked files').toContain(writerInput);
    const accepted = files.map((p) => ({ p: p.slice(f.home.length), r: refusedByW2(p, f.fz) })).filter((x) => !x.r.ok);
    expect(accepted).toEqual([]);
  });

  it('CONTROL: the check reports a reader that accepts: a genuine W2 part 1 draft, built by the driver\'s buildDraft, is accepted by validateOpenRecord', () => {
    const shas = (D.codeShas(REPO) as R).files as Record<string, string>;
    const s0 = { kind: D.STEP0A_KIND, v: 1, measured_ms: 1_700_000_000_000, account: 'up-a', settings_mode: 'restricted', claude_code_version: '2.9.1',
      wrapper_sha256: null, flags_accepted: Object.fromEntries((D.contractFlags('restricted') as string[]).map((x) => [x, true])),
      writer_init: { tools: [] }, judge_init: { tools: [] }, box_init: { tools: ['Bash', 'Agent'] }, code_shas: shas, release_stamp: STAMP, budget: 100_000, spend: 600 };
    const pilot = { kind: D.PILOT_SOURCE_KIND, v: 1, store_id: STORE, seed: SEED, n_fidelity: 5, n_usage: 5, families: [FAM_A], fidelity: [],
      frozen_sha256: 'e'.repeat(64), writer_model: OPUS,
      used: { labeller: { ...G.LABELLER, path_forms: [...G.LABELLER.path_forms] }, sha_min_prefix: 7, writer_input: 'excerpt', baseline_files: 'v1',
        writer_prompt_sha256: G.WRITER_PROMPT_SHA256, answer_protocol_sha256: G.ANSWER_PROTOCOL_SHA256 },
      code_shas: shas, release_stamp: STAMP, budget: 3_000_000, spend: 900_000, counts: {} };
    const draft = D.buildDraft({ nodes: [{ label: 'node-0', store_id: STORE }], step0a: [{ ...s0, label: 'node-0', store_id: STORE }], pilot, account: 'up-a',
      models: { arm: ARM_MODEL, writer: OPUS, judge: OPUS }, gateCode: { release_tag: STAMP, files: shas }, seedHex: SEED, nowMs: 1_700_000_100_000,
      overrides: {}, supersedes: null }) as R;
    expect((G.validateOpenRecord(draft, { draft: null, predecessor: null, frozen: null }) as R).ok, 'fixture: the draft validates').toBe(true);
    const p = join(mkTmp('ccrc-qs-ctl-'), 'part1.json');
    writeFileSync(p, `${L.canonicalJson(draft) as string}\n`);
    const fz = saveFrozen([entry(FAM_A, 1)]);
    expect(refusedByW2(p, fz)).toMatchObject({ ok: false, accepted: expect.arrayContaining(['validateOpenRecord']) });
    const empty = join(mkTmp('ccrc-qs-ctl-'), 'x.json');
    writeFileSync(empty, '{}\n');
    expect(refusedByW2(empty, fz).ok, 'CONTROL: an empty object is refused by every reader').toBe(true);
  });
});

// ── run 3538: the week's account (the coordinator's rulings 3 and 4 of 2026-11-23) ──────────────────────────────────────
describe('run 3538: arms and judge run on the week\'s account, recorded in the week\'s folder', () => {
  const GEN = 'gen-b';
  const GEN_LOG = 'stub-log-gen-b.jsonl';
  /** The fixture HOME's folder for a generated account's declared credentials file, as history-replay.test.ts's admission
   *  fixtures spell it; the file planted there is empty, and admission only stats it. */
  const CRED_DIR = '.cc-secrets';
  /** A second account, generated, with its own launcher (the stub, logging to its own file), credentials file and limits row,
   *  all inside the fixture HOME. */
  function addGen(home: string, row: R | null = { five: 10, seven: 10 }): void {
    const f = join(home, '.ccrc', 'accounts.json');
    const roster = json(f);
    roster.accounts.push({ id: GEN, label: GEN, configDirSuffix: '.gen-b', homeAble: true, telemetry: 'anthropic',
      exec: { kind: 'generated', provider: 'anthropic', secretsFile: `${CRED_DIR}/gen-b.env` } });
    writeFileSync(f, `${JSON.stringify(roster, null, 2)}\n`);
    writeFileSync(join(home, '.local', 'bin', GEN), STUB.replace(JSON.stringify(STUB_LOG), JSON.stringify(GEN_LOG)), { mode: 0o700 });
    mkdirSync(join(home, CRED_DIR), { recursive: true, mode: 0o700 });
    writeFileSync(join(home, CRED_DIR, 'gen-b.env'), '', { mode: 0o600 });
    const nowS = Math.floor(Date.now() / 1000);
    if (row !== null) writeFileSync(join(home, '.cc-limits', `${GEN}.json`), JSON.stringify({ ts: nowS - 60, fiveResetAt: nowS + 3600, sevenResetAt: nowS + 86400, ...row }));
  }
  const genRuns = (home: string): R[] => (existsSync(join(home, GEN_LOG)) ? readFileSync(join(home, GEN_LOG), 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as R) : []);
  const recPath = (out: string): string => join(out, 'quiz', 'week-account.json');
  const judgeArgv = (w: R, extra: string[] = []): string[] => {
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    return ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath), ...extra];
  };

  it('arms --account runs the week on that account: recorded through the one composer, step 0b and every arm on its launcher', async () => {
    const w = await week();
    addGen(w.home);
    const r = await run(w.home, w.argv(['--account', GEN]), FAKE);
    expect(r.refusal).toBeNull();
    expect(readFileSync(recPath(w.out), 'utf8')).toBe(QS.weekAccountText(w.s.sha, GEN));
    expect(runs(w.home), 'nothing ran on the setup\'s launcher').toEqual([]);
    expect(genRuns(w.home).filter((x) => x.argv[0] !== '--version').length).toBeGreaterThan(0);
    expect(json(join(w.out, 'quiz', 'step0b', `${w.mode}.json`)).account, 'ruling 4: the pilot\'s checks ran on the account in use').toBe(GEN);
    expect(w.s.value.account, 'CONTROL: the setup is the other account').toBe('up-a');
  });

  it('without --account the week is the setup\'s, as before, and is recorded so', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(readFileSync(recPath(w.out), 'utf8')).toBe(QS.weekAccountText(w.s.sha, 'up-a'));
  });

  it('the record stands before the first spawn: a pilot that fails leaves it', async () => {
    const w = await week();
    addGen(w.home);
    const p = (D.step0bProbesOf(w.home, D.STEP0B_SYNTHETIC_TRANSCRIPT) as R[]).find((x) => x.probe === 'deny-rg')!;
    plantStep0b(w.home, w.mode, { 'deny-rg': stream({ session: 'fixture-qs-deny-rg', calls: [{ command: p.command }] }) });
    expect((await run(w.home, w.argv(['--account', GEN]), FAKE)).refusal?.word).toBe('pilot-failed');
    expect(json(recPath(w.out)).account).toBe(GEN);
  });

  // fix round 1 (review 3545 F3): the record is on disk before the --version spawn, the week's first
  it('the record stands before the --version spawn: a --version that fails leaves it', async () => {
    const w = await week();
    addGen(w.home);
    rmSync(join(w.home, STUB_VERSION));   // the stub then prints no version line
    const r = await run(w.home, w.argv(['--account', GEN]), FAKE);
    expect(r.refusal?.word).toBe('version-unmeasured');
    expect(readFileSync(recPath(w.out), 'utf8')).toBe(QS.weekAccountText(w.s.sha, GEN));
    expect(genRuns(w.home), 'CONTROL: nothing past --version ran').toEqual([]);
  });

  it('the record stands before the --version spawn: a run killed while --version runs leaves it', async () => {
    const w = await week();
    addGen(w.home);
    // the week's launcher holds its --version run open and says so, so the driver can be killed there
    const launcher = join(w.home, '.local', 'bin', GEN);
    const held = readFileSync(launcher, 'utf8').replace("if (argv[0] === '--version') {",
      "if (argv[0] === '--version') { fs.writeFileSync(at('version.pid'), String(process.pid)); await new Promise((r) => setTimeout(r, 30000));");
    expect(held, 'fixture: the --version line was found').not.toBe(readFileSync(launcher, 'utf8'));
    writeFileSync(launcher, held, { mode: 0o700 });
    const wrapper = join(mkTmp('ccrc-qs-wrap-'), 'run.mjs');
    writeFileSync(wrapper, `const m = await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});
const deps = {
  recheck: async (_rs, es) => new Map(es.map((e) => [e.qid, { ok: true, boundaryEntryId: 0, cut: { qid: e.qid } }])),
  payloads: (_rs, _id, _q, cut) => ({ state: 'payloads', plain: 'fixture payload ' + cut.qid + '\\n', carded: ${JSON.stringify(`${CARD}\n\nfixture payload `)} + cut.qid + '\\n', card: { state: 'card', line: ${JSON.stringify(CARD)} } }),
};
process.exitCode = await m.main(process.argv.slice(2), { HOME: process.env.HOME, LANG: process.env.LANG }, deps);
`);
    const child = spawn(process.execPath, ['--no-warnings', wrapper, ...w.argv(['--account', GEN])],
      { cwd: w.home, env: { ...scrubbedEnv(process.env), HOME: w.home } as NodeJS.ProcessEnv, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (b: Buffer) => { stderr += b.toString('utf8'); });
    const closed = new Promise<{ signal: string | null }>((resolve) => child.on('close', (_s, signal) => resolve({ signal })));
    const pidFile = join(w.home, 'version.pid');
    const deadline = Date.now() + 30_000;
    while (!existsSync(pidFile) && child.exitCode === null && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    try {
      expect(existsSync(pidFile), `fixture: the --version run started (${stderr})`).toBe(true);
      child.kill('SIGKILL');
      expect((await closed).signal).toBe('SIGKILL');
      expect(readFileSync(recPath(w.out), 'utf8'), 'a week killed at its first spawn is a spawned week on its account').toBe(QS.weekAccountText(w.s.sha, GEN));
    } finally {
      child.kill('SIGKILL');
      if (existsSync(pidFile)) { try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL'); } catch { /* gone */ } }
    }
  }, 60_000);

  // fix round 1 (review 3545 F1): only an admitted account becomes the week's record, so the runner can try the next one
  it('an account admission refuses is never recorded: no --out, no record, nothing spawned', async () => {
    const w = await week();
    addGen(w.home);
    rmSync(join(w.home, CRED_DIR, 'gen-b.env'));   // its declared credentials file absent: admission refuses it
    const r = await run(w.home, w.argv(['--account', GEN]), FAKE);
    expect(r.refusal?.word).toBe('account-refused');
    expect(existsSync(w.out)).toBe(false);
    expect(existsSync(recPath(w.out))).toBe(false);
    expect([runs(w.home), genRuns(w.home)]).toEqual([[], []]);
  });

  // fix round 1 (review 3545 F2): every spawn's gate reads the week's account's row, not the setup's
  it('the spawn gate reads the week\'s account\'s row: it rising past the threshold after admission stops the run, the setup\'s row low', async () => {
    const w = await week();
    addGen(w.home);
    const genRow = join(w.home, '.cc-limits', `${GEN}.json`);
    const deps: R = { ...FAKE, recheck: async (rs: unknown, es: R[]): Promise<Map<string, R>> => {
      if (es.length > 1) {   // the arms' preflight of its whole batch, after admission and step 0b, before any question spawns
        const nowS = Math.floor(Date.now() / 1000);
        writeFileSync(genRow, JSON.stringify({ five: 90, seven: 90, ts: nowS - 60, fiveResetAt: nowS + 3600, sevenResetAt: nowS + 86400 }));
      }
      return (FAKE.recheck as (a: unknown, b: R[]) => Promise<Map<string, R>>)(rs, es);
    } };
    const r = await run(w.home, w.argv(['--account', GEN]), deps);
    expect(r.refusal?.word).toBe('limits-threshold');
    expect(json(genRow).seven, 'CONTROL: the week\'s row was raised').toBe(90);
    expect(json(join(w.home, '.cc-limits', 'up-a.json')).seven, 'CONTROL: the setup\'s row stayed low').toBe(10);
    expect(genRuns(w.home).filter((x) => typeof x.stdin === 'string' && x.stdin.startsWith(`${CARD}\n\nfixture payload `)), 'no question spawned').toEqual([]);
    expect(json(recPath(w.out)).account).toBe(GEN);
  });

  it('the gate reads the week\'s account\'s own row: no row there stops the act before --out, whatever the setup\'s row says', async () => {
    const w = await week();
    addGen(w.home, null);
    const r = await run(w.home, w.argv(['--account', GEN]), FAKE);
    expect(r.refusal).toMatchObject({ word: 'limits-stale', detail: 'absent' });
    expect(existsSync(w.out)).toBe(false);
    expect(genRuns(w.home)).toEqual([]);
  });

  it('an act given another account than the week\'s record refuses account-moved before any spawn: arms and judge', async () => {
    const w = await week();
    addGen(w.home);
    expect((await run(w.home, w.argv(['--account', GEN]), FAKE)).refusal).toBeNull();
    const before = [runs(w.home).length, genRuns(w.home).length];
    const arms = await run(w.home, w.argv(['--account', 'up-a']), FAKE);
    expect(arms.refusal?.word).toBe('account-moved');
    expect(arms.refusal?.detail, 'no account is named in the detail').not.toMatch(/up-a|gen-b/);
    const armsBare = await run(w.home, w.argv(), FAKE);
    expect(armsBare.refusal?.word, 'no flag is the setup\'s account, which is not this week\'s').toBe('account-moved');
    const judge = await run(w.home, judgeArgv(w, ['--account', 'up-a']), FAKE);
    expect(judge.refusal?.word).toBe('account-moved');
    expect([runs(w.home).length, genRuns(w.home).length], 'nothing spawned').toEqual(before);
    expect(readFileSync(recPath(w.out), 'utf8'), 'the record is never rewritten').toBe(QS.weekAccountText(w.s.sha, GEN));
    expect((await run(w.home, judgeArgv(w, ['--account', GEN]), FAKE)).refusal, 'CONTROL: the week\'s own account judges').toBeNull();
  });

  it('a week an older build ran (its release pin, no record) reads as the setup\'s account', async () => {
    const w = await week();
    addGen(w.home);
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    rmSync(recPath(w.out));
    expect(QS.weekAccountOf(w.out, w.s.sha, 'up-a')).toEqual({ state: 'recorded', account: 'up-a', older: true });
    expect((await run(w.home, w.argv(['--account', GEN]), FAKE)).refusal?.word).toBe('account-moved');
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'CONTROL: the setup\'s account resumes it').toBeNull();
    expect(existsSync(recPath(w.out)), 'an older week is not given a record').toBe(false);
  });

  it('a record that is not this run\'s, or not a regular file, refuses out-refused and spawns nothing', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const n = runs(w.home).length;
    writeFileSync(recPath(w.out), QS.weekAccountText('0'.repeat(64), 'up-a') as string);
    expect((await run(w.home, w.argv(), FAKE)).refusal).toMatchObject({ word: 'out-refused', detail: 'quiz/week-account.json is not this run\'s record' });
    rmSync(recPath(w.out));
    mkdirSync(recPath(w.out));
    expect((await run(w.home, w.argv(), FAKE)).refusal).toMatchObject({ word: 'out-refused', detail: 'quiz/week-account.json is not-regular' });
    expect(runs(w.home).length).toBe(n);
  });

  it('weekAccountOf answers none for a week that has spawned nothing, and never throws on a missing folder', () => {
    const out = freshOut('never');
    expect(QS.weekAccountOf(out, 'a'.repeat(64), 'up-a')).toEqual({ state: 'none' });
    mkdirSync(join(out, 'quiz'), { recursive: true });
    writeFileSync(join(out, 'quiz', 'week-account.json'), QS.weekAccountText('a'.repeat(64), 'lane-a') as string);
    expect(QS.weekAccountOf(out, 'a'.repeat(64), 'up-a')).toEqual({ state: 'recorded', account: 'lane-a', older: false });
    writeFileSync(join(out, 'quiz', 'week-account.json'), 'not json');
    expect(QS.weekAccountOf(out, 'a'.repeat(64), 'up-a').state).toBe('unreadable');
  });

  it('the composer refuses an account that is not a non-empty string', () => {
    for (const bad of ['', null, 7, undefined]) expect(() => QS.weekAccountText('a'.repeat(64), bad), String(bad)).toThrow(TypeError);
    expect(JSON.parse(QS.weekAccountText('a'.repeat(64), 'lane-a') as string)).toEqual({ kind: QS.WEEK_ACCOUNT_KIND, v: 1, setup_sha256: 'a'.repeat(64), account: 'lane-a' });
  });
});

// ── quiz pilot stage B (Overlord W1a, run 3561): characterization of main (e29f704d47) before any stage-B change ──
// The task note is docs/superpowers/programs/overlord/quiz-pilot-stage-b.md. Committed green against main's code first; each
// later stage-B commit edits only the rows its ruling moves, and says which.
describe('stage B characterization of main (e29f704d47): what a passing week spawns and records', () => {
  const judgeArgv = (w: R): string[] => {
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    return ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)];
  };

  it('every arms run, the box run, the probes and the questions, spawns with the arm argv and nothing else', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const want = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: w.mode, home: w.home }) as string[];
    const got = runs(w.home);
    expect(got.length).toBe(1 + (D.STEP0B_PROBES as string[]).length + 3 + D.ARM_ATTEMPTS_MAX);
    for (const r of got) expect(r.argv).toEqual(want);
  });

  it('every judge run spawns with the judge argv and nothing else', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const n = runs(w.home).length;
    expect((await run(w.home, judgeArgv(w), FAKE)).refusal).toBeNull();
    const want = D.spawnArgv({ mode: 'judge', model: OPUS, settingsMode: w.mode, home: w.home }) as string[];
    const got = runs(w.home).slice(n);
    expect(got.length).toBeGreaterThan(0);
    for (const r of got) expect(r.argv).toEqual(want);
  });

  it('the step 0b result\'s fields, and a probe run\'s record fields', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const res = json(join(w.out, 'quiz', 'step0b', `${w.mode}.json`));
    // Changed by B1, B2 and B3 (was: without plugins_off, skill_fallback and skill_sha256): the result records the map the week
    // runs under, the fallback probe (null when not due) and the staged skill's sha.
    expect(Object.keys(res).sort()).toEqual(['account', 'batches', 'checks', 'failed', 'kind', 'measured_ms', 'model', 'passed', 'persistence', 'plugins_off',
      'probes', 'question', 'round', 'runs', 'settings_mode', 'setup_sha256', 'skill_fallback', 'skill_sha256', 'store_id', 'subagent', 'synthetic_transcript',
      'unmeasured', 'v']);
    // Changed by B3 (was: loaded and state): the check records whether the map was passed and what it refused.
    expect(Object.keys(res.checks.plugins).sort()).toEqual(['loaded', 'map_passed', 'map_refused', 'state']);
    const name = res.batches[1].runs[0] as string;
    const rec = json(join(w.out, `${name}.run.json`));
    // Changed by B1 (was: no staged_sha256): a treatment-arm run records the sha of the skill staged in its working folder.
    expect(Object.keys(rec).sort()).toEqual(['account', 'code', 'cwd', 'kind', 'mode', 'model', 'ms', 'name', 'settings_mode', 'signal', 'staged_sha256',
      'stream_sha256', 'tokens', 'unknown_options', 'usage_assistant_tokens', 'usage_result_tokens', 'v']);
  });

  it('the release pin\'s fields', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    // Changed by B0 (was: no key): the pin records the pilot key it was written on.
    expect(Object.keys(json(join(w.out, 'quiz', 'arms-release.json'))).sort()).toEqual(['ccrc_release', 'key', 'kind', 'round', 'setup_sha256', 'v']);
  });
});

// ── quiz pilot stage B (Overlord W1a, run 3561): B1 to B4 on the single-arm module ─────────────────────────────────────
// The task note is docs/superpowers/programs/overlord/quiz-pilot-stage-b.md. The plugin entries copy the field NAMES the build
// reports with neutral values; the marketplace plugin is named only by its class.
const SB_BUILD = ['alpha', 'beta'].map((n) => ({ name: n, path: 'builtin', source: `${n}@builtin` }));
const SB_MARKET = { name: 'market-one', path: '/fixture/config/plugins/cache/market-a/market-one/1.0.0', source: 'market-one@market-a', version: '1.0.0' };
const sbInit = (plugins: unknown[] | null, skills: unknown[] | null = ['ccrc-history']): R => ({ sessionId: 's', model: 'm', tools: ['Bash', 'Agent'], mcpServers: [], plugins, skills, slashCommands: [] });
/** The probe runs' stdin (in STEP0B_PROBES order) and the box run's, for planting streams by run. */
const probeIns = (home: string): R[] => (D.step0bProbesOf(home, D.STEP0B_SYNTHETIC_TRANSCRIPT) as R[]).map((p) => ({ ...p, stdin: D.step0bStdinOf(CARD, p) as string }));
const step0bResult = (w: R): R => json(join(w.out, 'quiz', 'step0b', `${w.mode as string}.json`));
const sha = (b: Buffer | string): string => L.sha256Hex(b) as string;
/** The skill's files as the installed tree holds them, each file's sha256. */
const skillFileShas = (root: string): R => Object.fromEntries((QP.HISTORY_SKILL_FILES as string[]).map((n) => [n, sha(readFileSync(join(root, QP.HISTORY_SKILL_SOURCE as string, n)))]));
/** A fixture tree holding a copy of the shipped skill, for the cases that move or remove it. */
function skillTree(): string {
  const root = mkTmp('ccrc-qs-skill-');
  mkdirSync(join(root, QP.HISTORY_SKILL_SOURCE as string), { recursive: true });
  for (const n of QP.HISTORY_SKILL_FILES as string[]) writeFileSync(join(root, QP.HISTORY_SKILL_SOURCE as string, n), readFileSync(join(REPO, QP.HISTORY_SKILL_SOURCE as string, n)));
  return root;
}
const judgeOf = (w: R): string[] => {
  const sumPath = join(w.out, 'quiz', 'arms-summary.json');
  return ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)];
};

describe('stage B, B1: the shipped history skill is staged into every treatment-arm run\'s own working folder', () => {
  it('each arm probe and each question run finds the skill\'s files, byte for byte; the box run and the judge runs find none; each folder is removed', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const n = runs(w.home).length;
    expect((await run(w.home, judgeOf(w), FAKE)).refusal).toBeNull();
    const all = runs(w.home);
    const want = skillFileShas(REPO);
    const box = all.find((r) => r.stdin === D.TURN_PROBE_PROMPT)!;
    expect(box.staged, 'the box run is no treatment-arm run').toBeNull();
    const arms = all.slice(0, n).filter((r) => r !== box);
    expect(arms.length).toBe((D.STEP0B_PROBES as string[]).length + 3 + (D.ARM_ATTEMPTS_MAX as number));
    for (const r of arms) expect(r.staged, r.stdin.slice(0, 40)).toEqual(want);
    for (const r of all.slice(n)) expect(r.staged, 'a judge run').toBeNull();
    for (const r of all) expect(existsSync(r.cwd), 'the run\'s folder went with it').toBe(false);
    const res = step0bResult(w);
    expect(res.skill_sha256).toBe(sha(L.canonicalJson(want) as string));
    const rec = json(join(w.out, `${res.batches[1].runs[0] as string}.run.json`));
    expect(rec.staged_sha256, 'the run record names the staged skill').toBe(res.skill_sha256);
  });

  it('a source that cannot be read refuses skill-source-unmeasured before --out: nothing is written, nothing spawns', async () => {
    const w = await week();
    const root = skillTree();
    rmSync(join(root, QP.HISTORY_SKILL_SOURCE as string, 'LICENSE.lossless-claw'));
    const r = await run(w.home, w.argv(), { ...FAKE, skillRoot: root });
    expect(r.refusal).toEqual({ word: 'skill-source-unmeasured', detail: 'ccd/history-skill/LICENSE.lossless-claw is absent' });
    expect(existsSync(w.out)).toBe(false);
    expect(runs(w.home)).toEqual([]);
  });

  it('a source that is a link, or not a regular file, is unmeasured too', () => {
    const root = skillTree();
    const at = join(root, QP.HISTORY_SKILL_SOURCE as string, 'SKILL.md');
    rmSync(at);
    symlinkSync(join(REPO, QP.HISTORY_SKILL_SOURCE as string, 'SKILL.md'), at);
    expect(QP.skillSourceOf(root)).toMatchObject({ state: 'unmeasured', detail: expect.stringMatching(/^ccd\/history-skill\/SKILL\.md is unreadable/) });
    rmSync(at);
    mkdirSync(at);
    expect(QP.skillSourceOf(root)).toEqual({ state: 'unmeasured', detail: 'ccd/history-skill/SKILL.md is not a regular file' });
    expect(QP.skillSourceOf(REPO), 'CONTROL').toMatchObject({ state: 'value' });
  });

  it('a source changed after the act pinned it refuses skill-source-moved at the next staging, before that run spawns', async () => {
    const w = await week();
    const root = skillTree();
    writeFileSync(join(w.home, 'stub-touch'), join(root, QP.HISTORY_SKILL_SOURCE as string, 'SKILL.md'));   // the box run moves it
    const r = await run(w.home, w.argv(), { ...FAKE, skillRoot: root });
    expect(r.refusal).toMatchObject({ word: 'skill-source-moved', detail: expect.stringMatching(/^the skill's files hash to [0-9a-f]{64}, pinned [0-9a-f]{64} at this act's start$/) });
    expect(runs(w.home).length, 'only the box run spawned').toBe(1);
  });

  it('stageSkillInto writes nothing when the source moved, and never over an existing file', () => {
    const root = skillTree();
    const pinned = QP.skillSourceOf(root).sha256 as string;
    const cwd = mkTmp('ccrc-qs-cwd-');
    expect(QP.stageSkillInto(root, pinned, cwd)).toBeNull();
    expect(() => QP.stageSkillInto(root, pinned, cwd), 'a second staging into the same folder').toThrow();
    const cwd2 = mkTmp('ccrc-qs-cwd-');
    expect(QP.stageSkillInto(root, '0'.repeat(64), cwd2)).toMatchObject({ word: 'skill-source-moved' });
    expect(readdirSync(cwd2)).toEqual([]);
  });
});

describe('stage B fix round 1, F1: the key\'s two code lists are the whole static closure of the quiz, the sweep and the library', () => {
  /** The five seeds the ruling names: the three quiz modules, the sweep module and the history library. */
  const SEEDS = ['deploy/history-quiz-pilot.mjs', 'deploy/history-quiz-single.mjs', 'deploy/history-quiz-unattended.mjs', 'ccd/history/sweep.mjs', 'ccd/history/lib.mjs'];
  /** A static import or re-export with a relative specifier (`import ... from`, `export ... from`, a bare `import '...'`). */
  const STATIC_RE = /^\s*(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm;
  /** The tree files `seeds` load by static import, followed transitively, by repository-relative path. */
  function closureOf(seeds: string[]): Set<string> {
    const seen = new Set<string>();
    const queue = [...seeds];
    while (queue.length > 0) {
      const f = queue.shift()!;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const m of readFileSync(join(REPO, f), 'utf8').matchAll(STATIC_RE)) {
        queue.push(pathRelative(REPO, pathResolve(pathDirname(join(REPO, f)), (m[1] ?? m[2])!)));
      }
    }
    return seen;
  }

  it('every file the seeds and the gate\'s own files load is in exactly one of the two lists, and every listed file is loaded', () => {
    const gate = G.GATE_CODE_FILES as string[];
    const pilot = QP.PILOT_CODE_FILES as string[];
    // the gate's files are walked too (what its driver loads is a pilot file); its Python script runs on its own, never imported
    const loaded = new Set([...closureOf([...SEEDS, ...gate.filter((f) => f.endsWith('.mjs'))]), ...gate.filter((f) => !f.endsWith('.mjs'))]);
    const listed = new Set([...gate, ...pilot]);
    expect([...loaded].filter((f) => !listed.has(f)).sort(), 'loaded, and in neither list').toEqual([]);
    expect([...listed].filter((f) => !loaded.has(f)).sort(), 'listed, and no longer loaded').toEqual([]);
    expect(pilot.filter((f) => gate.includes(f)), 'the gate\'s files are not repeated').toEqual([]);
    expect(pilot, 'one list, in sorted order').toEqual([...pilot].sort());
    expect(Object.isFrozen(pilot)).toBe(true);
  });

  it('CONTROL: the walk sees through re-exports and multi-line imports, and finds the files the ruling named', () => {
    const c = closureOf(SEEDS);
    for (const f of ['ccd/history/store.mjs', 'shared/redact.mjs', 'ccd/compact-card.mjs', 'deploy/history-replay.mjs']) expect(c.has(f), f).toBe(true);
    expect(c.size, 'the seeds alone reach the driver and what it loads').toBeGreaterThan(SEEDS.length + 10);
  });

  it('pilotShasOf hashes every pilot file the way the gate hashes its own (one hasher)', () => {
    const got = QP.pilotShasOf() as R;
    expect(got.state).toBe('measured');
    expect(got).toEqual(D.codeShas(REPO, QP.PILOT_CODE_FILES));
    for (const f of QP.PILOT_CODE_FILES as string[]) expect(got.files[f], f).toBe(L.sha256Hex(readFileSync(join(REPO, f))));
    const root = mkTmp('ccrc-qs-pilot-');
    expect(QP.pilotShasOf(root), 'a missing file is unmeasured, naming it').toEqual({ state: 'unmeasured', path: (QP.PILOT_CODE_FILES as string[])[0], cause: 'absent' });
  });
});

describe('stage B fix round 1, F3: the skill source\'s size cap', () => {
  /** A fixture tree whose skill files are `skillBytes` and a short licence. */
  function skillTree(skillBytes: number): string {
    const root = mkTmp('ccrc-qs-skill-');
    const dir = join(root, QP.HISTORY_SKILL_SOURCE as string);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), Buffer.alloc(skillBytes, 0x61));
    for (const n of (QP.HISTORY_SKILL_FILES as string[]).filter((x) => x !== 'SKILL.md')) writeFileSync(join(dir, n), 'licence\n');
    return root;
  }
  const CAP = 1_048_576;

  it('a file over the cap is unmeasured, with its own detail; one at the cap is read', () => {
    expect(QP.skillSourceOf(skillTree(CAP + 1))).toEqual({ state: 'unmeasured', detail: `${QP.HISTORY_SKILL_SOURCE as string}/SKILL.md is over ${CAP} bytes` });
    expect((QP.skillSourceOf(skillTree(CAP)) as R).state, 'CONTROL: at the cap').toBe('value');
  });

  it('the week refuses skill-source-unmeasured on it before anything spawns', async () => {
    const w = await week();
    const r = await run(w.home, w.argv(), { ...FAKE, skillRoot: skillTree(CAP + 1) });
    expect(r.refusal).toMatchObject({ word: 'skill-source-unmeasured', detail: expect.stringMatching(/is over 1048576 bytes$/) });
    expect(runs(w.home)).toEqual([]);
  });
});

describe('stage B fix round 2, F2: the arms act refuses pilot files it cannot read, before --out', () => {
  it('a pilot file it cannot read: code-unmeasured naming it, the out folder never opened, nothing written and nothing spawned', async () => {
    const w = await week();
    const r = await run(w.home, w.argv(), { ...FAKE, pilotRoot: mkTmp('ccrc-qs-pilot-root-') });
    expect(r.refusal).toEqual({ word: 'code-unmeasured', detail: `pilot file ${(QP.PILOT_CODE_FILES as string[])[0]} is absent` });
    expect(existsSync(w.out), 'the out folder was never opened').toBe(false);
    expect(runs(w.home)).toEqual([]);
  });
});

describe('stage B, B3: a plugins-off map from the pilot\'s first run, passed to every later run and to the week\'s arms and judge', () => {
  it('pluginsOffOf: each observed entry that is not the build\'s own and has a plain source is switched off; nothing else', () => {
    expect(QP.pluginsOffOf(sbInit([...SB_BUILD, SB_MARKET]))).toEqual({ observed: true, off: { 'market-one@market-a': false }, refused: [] });
    expect(QP.pluginsOffOf(sbInit(SB_BUILD))).toEqual({ observed: true, off: {}, refused: [] });
    expect(QP.pluginsOffOf(null)).toEqual({ observed: false, off: {}, refused: [] });
    expect(QP.pluginsOffOf(sbInit(null))).toEqual({ observed: false, off: {}, refused: [] });
  });

  it('a source that is not a plain name, one @ and a plain marketplace name is refused into no argument', () => {
    const bad: Array<[string, unknown]> = [
      ['two separators', { name: 'x', source: 'x@market-a@other', path: '/p' }],
      ['no name', { name: 'x', source: '@market-a', path: '/p' }],
      ['no marketplace', { name: 'x', source: 'x@', path: '/p' }],
      ['no separator', { name: 'x', source: 'x', path: '/p' }],
      ['a space', { name: 'x', source: 'x y@market-a', path: '/p' }],
      ['a slash', { name: 'x', source: '../x@market-a', path: '/p' }],
      ['a quote', { name: 'x', source: 'x"@market-a', path: '/p' }],
      ['a leading dash', { name: 'x', source: '-x@market-a', path: '/p' }],
      ['no source', { name: 'x', path: '/p' }],
      ['a source that is no string', { name: 'x', source: ['x@market-a'], path: '/p' }],
      ['a bare string', 'x@market-a'],
    ];
    for (const [why, entry] of bad) {
      const m = QP.pluginsOffOf(sbInit([...SB_BUILD, entry])) as R;
      expect(m.off, why).toEqual({});
      expect(m.refused.length, why).toBe(1);
      expect(QP.pluginsCheckWithMapOf({ state: 'pass', loaded: [] }, m).state, `${why}: the check fails`).toBe('fail');
    }
  });

  it('pluginsOffSettingsOf: undefined for an empty map, one enabledPlugins value otherwise; a damaged map never becomes one', () => {
    expect(QP.pluginsOffSettingsOf({ observed: true, off: {}, refused: [] })).toBeUndefined();
    expect(QP.pluginsOffSettingsOf({ observed: true, off: { 'a@b': false }, refused: [] })).toEqual({ enabledPlugins: { 'a@b': false } });
    for (const m of [null, {}, { off: { 'a@b': true } }, { off: { 'a b@c': false } }, { off: { '--x@b': false } }, { off: 'a@b' }]) {
      expect(() => QP.pluginsOffSettingsOf(m), JSON.stringify(m)).toThrow(TypeError);
    }
  });

  it('pluginsCheckWithMapOf: the driver\'s state stands, failed too when the map refused an entry; it records whether the map was passed', () => {
    const map = QP.pluginsOffOf(sbInit([...SB_BUILD, SB_MARKET]));
    expect(QP.pluginsCheckWithMapOf({ state: 'fail', loaded: [] }, map)).toEqual({ state: 'fail', loaded: [], map_passed: true, map_refused: [] });
    expect(QP.pluginsCheckWithMapOf({ state: 'pass', loaded: [] }, map)).toEqual({ state: 'pass', loaded: [], map_passed: true, map_refused: [] });
    expect(QP.pluginsCheckWithMapOf({ state: 'unmeasured', loaded: [] }, QP.pluginsOffOf(null))).toEqual({ state: 'unmeasured', loaded: [], map_passed: false, map_refused: [] });
  });

  /** A week whose box run reports `boxPlugins` and whose arm probes report `armPlugins`. */
  async function mapWeek(boxPlugins: unknown[], armPlugins: unknown[]) {
    const w = await week();
    const over: Record<string, string> = { 'turn-bound': stream({ main: 12, sub: 2, subtype: D.MAX_TURNS_STOP_SUBTYPE as string, session: 'fixture-qs-turn', plugins: boxPlugins }) };
    for (const p of probeIns(w.home)) {
      const session = `fixture-qs-${p.probe as string}`;
      over[p.probe as string] = p.expect === 'admitted' ? stream({ session, calls: [{ command: p.command }], plugins: armPlugins })
        : p.expect === 'denied' ? stream({ session, calls: [{ command: p.command, denied: true }], plugins: armPlugins })
          : stream({ session, calls: [{ name: 'Agent' }, { command: p.command, parent: 'toolu_qs_0' }], plugins: armPlugins });
    }
    plantStep0b(w.home, w.mode, over);
    return w;
  }
  const SETTINGS = '{"enabledPlugins":{"market-one@market-a":false}}';

  it('the map built from the box run is passed to every later run, the week\'s question runs and the judge; the build honoured it, so the pilot passes', async () => {
    const w = await mapWeek([...SB_BUILD, SB_MARKET], SB_BUILD);
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const n = runs(w.home).length;
    expect((await run(w.home, judgeOf(w), FAKE)).refusal).toBeNull();
    const all = runs(w.home);
    const base = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: w.mode, home: w.home }) as string[];
    const box = all.find((r) => r.stdin === D.TURN_PROBE_PROMPT)!;
    expect(box.argv, 'the first run observes: it gets no map').toEqual(base);
    const withMap = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: w.mode, home: w.home, settings: JSON.parse(SETTINGS) }) as string[];
    expect(withMap.slice(0, 3)).toEqual(['--restricted', '--settings', SETTINGS]);
    for (const r of all.slice(0, n).filter((x) => x !== box)) expect(r.argv).toEqual(withMap);
    const judgeArgv = D.spawnArgv({ mode: 'judge', model: OPUS, settingsMode: w.mode, home: w.home, settings: JSON.parse(SETTINGS) }) as string[];
    for (const r of all.slice(n)) expect(r.argv, 'a judge run').toEqual(judgeArgv);
    const res = step0bResult(w);
    expect(res.plugins_off).toEqual({ observed: true, off: { 'market-one@market-a': false }, refused: [] });
    expect(res.checks.plugins).toMatchObject({ state: 'pass', map_passed: true, map_refused: [] });
  });

  it('a build that ignores the map: the marketplace entry still loads in the runs made with it, so the check fails, recording that the map was passed', async () => {
    const w = await mapWeek([...SB_BUILD, SB_MARKET], [...SB_BUILD, SB_MARKET]);
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/failed plugins/) });
    expect(step0bResult(w).checks.plugins).toMatchObject({ state: 'fail', map_passed: true });
  });

  it('the map comes from the pilot\'s first run alone: an entry only the later runs report is never switched off', async () => {
    const other = { ...SB_MARKET, name: 'market-two', source: 'market-two@market-b' };
    const w = await mapWeek([...SB_BUILD, SB_MARKET], [...SB_BUILD, other]);
    await run(w.home, w.argv(), FAKE);
    const res = step0bResult(w);
    expect(res.plugins_off.off).toEqual({ 'market-one@market-a': false });
    expect(res.checks.plugins.state, 'the unswitched entry still fails the check').toBe('fail');
    for (const r of runs(w.home)) expect(r.argv.join(' '), 'no argument names it').not.toContain('market-two');
  });

  it('a malformed source in the first run reaches no argument and fails the check', async () => {
    const odd = { ...SB_MARKET, source: 'market-one@market-a@other' };
    const w = await mapWeek([...SB_BUILD, odd], SB_BUILD);
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/failed plugins/) });
    for (const x of runs(w.home)) expect(x.argv.join(' ')).not.toContain('market-one');
    expect(step0bResult(w).checks.plugins).toMatchObject({ state: 'fail', map_passed: false, map_refused: [{ name: 'market-one', source: 'market-one@market-a@other' }] });
  });

  it('a recorded map that is damaged refuses out-refused, and reaches no argument', async () => {
    const w = await mapWeek([...SB_BUILD, SB_MARKET], SB_BUILD);
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const p = join(w.out, 'quiz', 'step0b', `${w.mode}.json`);
    const res = json(p);
    res.plugins_off.off = { '--dangerous x@y': false };
    writeFileSync(p, `${L.canonicalJson(res) as string}\n`);
    const n = runs(w.home).length;
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'out-refused', detail: expect.stringMatching(/plugins_off is not a plugins-off map$/) });
    expect(runs(w.home).length).toBe(n);
  });

  // fix round 1, F3: the judge refuses a map that differs from the result the arms ran under, by each of its three checks
  describe('the judge takes only the step 0b result the arms ran under', () => {
    const OTHER = { 'market-two@market-b': false };
    const resRel = (w: R): string => `quiz/step0b/${w.mode as string}.json`;
    const sumPath = (w: R): string => join(w.out, 'quiz', 'arms-summary.json');
    /** The week's step 0b result with another valid map in it, as text. */
    const otherMapText = (w: R): string => { const r = json(join(w.out, resRel(w))); r.plugins_off = { ...r.plugins_off, off: OTHER }; return `${L.canonicalJson(r) as string}\n`; };
    /** The arms summary rewritten to name `rel` at its bytes' sha. */
    const pointSummaryAt = (w: R, rel: string): void => {
      const v = json(sumPath(w));
      v.step0b = { rel, sha256: shaOfFile(join(w.out, rel)) };
      writeFileSync(sumPath(w), `${L.canonicalJson(v) as string}\n`);
    };
    async function armsDone() {
      const w = await mapWeek([...SB_BUILD, SB_MARKET], SB_BUILD);
      expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: the arms finished').toBeNull();
      return w;
    }
    const cases: Array<[string, (w: R) => void, RegExp]> = [
      ['its bytes changed (another map), the summary unchanged: the sha check', (w) => writeFileSync(join(w.out, resRel(w)), otherMapText(w)),
        /is not the step 0b result the arms summary names$/],
      ['the summary names another file (a kept failed result holding another map): the path check', (w) => {
        const rel = QS.step0bFailedRel(w.mode, 0) as string;
        writeFileSync(join(w.out, rel), otherMapText(w));
        pointSummaryAt(w, rel);
      }, /^arms-summary names no step 0b result of this mode$/],
      ['the file the summary names is no step 0b result (no kind), though it holds a map: the kind check', (w) => {
        writeFileSync(join(w.out, resRel(w)), `${L.canonicalJson({ plugins_off: { observed: true, off: OTHER, refused: [] } }) as string}\n`);
        pointSummaryAt(w, resRel(w));
      }, /is not a step 0b result$/],
    ];
    for (const [why, edit, detail] of cases) {
      it(`${why}: refused input-invalid, and no judge run spawns`, async () => {
        const w = await armsDone();
        edit(w);
        const n = runs(w.home).length;
        const r = await run(w.home, judgeOf(w), FAKE);
        expect(r.refusal).toMatchObject({ word: 'input-invalid', detail: expect.stringMatching(detail) });
        expect(runs(w.home).length).toBe(n);
      });
    }
  });

  it('spawnArgv: the map is merged under the fallback mode\'s own value, which wins, and passed after --restricted; absent, the argv is the mode\'s', () => {
    const a = (sm: string, settings?: R): string[] => D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: sm, home: '/home/u', ...(settings === undefined ? {} : { settings }) }) as string[];
    expect(a('restricted', { enabledPlugins: { 'a@b': false } }).slice(0, 3)).toEqual(['--restricted', '--settings', '{"enabledPlugins":{"a@b":false}}']);
    expect(a('fallback', { enabledPlugins: { 'a@b': false } }).slice(0, 4)).toEqual(['--setting-sources', 'project,local', '--settings', '{"disableAllHooks":true,"enabledPlugins":{"a@b":false}}']);
    expect(a('fallback', { disableAllHooks: false }).slice(0, 4), 'the mode\'s own value wins').toEqual(['--setting-sources', 'project,local', '--settings', '{"disableAllHooks":true}']);
    expect(a('restricted', undefined)).toEqual(a('restricted'));
    expect(() => a('restricted', 'x' as unknown as R)).toThrow(TypeError);
  });
});

describe('stage B, B4: what a run left passes persistence only on its proof, every condition recorded', () => {
  const SLUG = (cwd: string): string => D.projectSlugOf(cwd) as string;
  const CWD = '/tmp/ccrc-history-replay-fixture';
  const SID = '00000000-0000-4000-8000-0000000000c1';
  /** persistenceMeasured's row for the Agent probe's measured leftover, with `files` under it and `over` on its shape. */
  const left = (files: string[], over: R = {}, transcripts: string[] = [`${SLUG(CWD)}/${SID}`]): R => ({ left: true, transcripts, project_dir: true,
    shape: { entries: [], subagents_dir: true, transcript_file: files.some((f) => f.endsWith('.jsonl')), truncated: false, files, links: [], ...over } });
  const sub = `${SLUG(CWD)}/${SID}/subagents/agent-a1.jsonl`;
  const proof = (row: R, known: Set<string> | null = new Set()): R => QP.persistenceProofOf(row, { cwd: CWD, sessionId: SID, known }) as R;

  it('the measured shape, a subagent file of a session the sweep does not know: every condition holds, and the check passes', () => {
    const p = proof(left([sub]));
    expect(p.proof).toEqual({ own_folder: true, no_main_transcript: true, walk_complete: true, store_cannot_read: true, files: 1, readable: [], passed: true });
    expect(D.persistenceCheckOf([p])).toEqual({ state: 'pass' });
  });

  it('a leftover holding no regular file passes on the first three alone', () => {
    const p = proof(left([]));
    expect(p.proof).toMatchObject({ store_cannot_read: null, files: 0, passed: true });
    expect(D.persistenceCheckOf([p])).toEqual({ state: 'pass' });
  });

  it('each condition dropped in turn fails the check, and is the one recorded false', () => {
    const cases: Array<[string, R, Set<string> | null, string]> = [
      ['something left outside the run\'s own project folder', left([sub], {}, [`${SLUG(CWD)}/${SID}`, `-elsewhere/${SID}`]), new Set(), 'own_folder'],
      ['no project folder of its own at all', { ...left([sub]), project_dir: false }, new Set(), 'own_folder'],
      // fix round 1: any link among what the run left fails this condition, whatever it points at
      ['a link among what the run left', left([sub], { links: [`${SLUG(CWD)}/${SID}/subagents/far.jsonl`] }), new Set(), 'own_folder'],
      ['a link that is the project folder itself', left([sub], { links: [SLUG(CWD)] }), new Set(), 'own_folder'],
      ['a shape that lists no links (written before fix round 1)', left([sub], { links: undefined }), new Set(), 'own_folder'],
      ['a main transcript in the project folder', left([sub, `${SLUG(CWD)}/${SID}.jsonl`], {}, [`${SLUG(CWD)}/${SID}`, `${SLUG(CWD)}/${SID}.jsonl`]), new Set(), 'no_main_transcript'],
      // the one row where this condition alone decides: the walk names a main transcript that is neither a regular file nor a link
      // (a folder or a FIFO named <session>.jsonl: in transcripts, in neither files nor links), and no regular file is left
      ['a main transcript that is neither a regular file nor a link, beside no regular file', left([], {}, [`${SLUG(CWD)}/${SID}`, `${SLUG(CWD)}/${SID}.jsonl`]), new Set(), 'no_main_transcript'],
      ['the walk cut at its bound', left([sub], { truncated: true }), new Set(), 'walk_complete'],
      ['the walk unmeasured', left([sub], { unmeasured: 'EACCES' }), new Set(), 'walk_complete'],
      ['the session is one the sweep knows', left([sub]), new Set([SID]), 'store_cannot_read'],
      ['a regular file outside any session folder', left([`${SLUG(CWD)}/stray.txt`]), new Set(), 'store_cannot_read'],
    ];
    for (const [why, row, known, cond] of cases) {
      const p = proof(row, known);
      expect(p.proof.passed, why).toBe(false);
      expect(p.proof[cond], why).toBe(false);
      expect(D.persistenceCheckOf([p]), why).toEqual({ state: 'fail' });
    }
    const u = proof(left([sub]), null);
    expect(u.proof.store_cannot_read, 'known ids that could not be read prove nothing').toBe('unmeasured');
    expect(D.persistenceCheckOf([u])).toEqual({ state: 'fail' });
  });

  it('fix round 2, A6: a regular file named like a transcript, one folder deeper under a folder the sweep does not know, passes; under a known one it fails', () => {
    const deeper = `${SLUG(CWD)}/other-folder/${SID}.jsonl`;
    const p = proof(left([deeper]));
    // the sweep's decision reads <slug>/<folder>/… as a file of session <folder>, read only when that session is known
    expect(p.proof).toEqual({ own_folder: true, no_main_transcript: true, walk_complete: true, store_cannot_read: true, files: 1, readable: [], passed: true });
    const k = proof(left([deeper]), new Set(['other-folder']));
    expect(k.proof, 'CONTROL: the folder is a session the sweep knows').toMatchObject({ store_cannot_read: false, readable: [deeper], passed: false });
  });

  it('knownIdsOf: the store\'s read throwing (a fixture store with no epochs table) reads null, so the proof is unmeasured and never a pass', () => {
    const home = mkTmp('ccrc-qs-known-');
    const db = new DatabaseSync(':memory:');
    try {
      expect(QP.knownIdsOf(db, home), 'the owner\'s read throws: unmeasured').toBeNull();
      const p = proof(left([sub]), QP.knownIdsOf(db, home) as Set<string> | null);
      expect(p.proof).toMatchObject({ store_cannot_read: 'unmeasured', passed: false });
      expect(D.persistenceCheckOf([p])).toEqual({ state: 'fail' });
      db.exec('CREATE TABLE epochs (cc_session_uuid TEXT, confirmed_ms INTEGER)');
      expect(QP.knownIdsOf(db, home), 'CONTROL: a store it can read, and no registry, is an empty set').toEqual(new Set());
    } finally {
      db.close();
    }
  });

  it('a clean row and an unmeasured one come back unchanged, with no proof', () => {
    const clean = { left: false, transcripts: [], project_dir: false };
    const unm = { left: true, transcripts: [], project_dir: null, unmeasured: 'no-session-id' };
    expect(proof(clean)).toEqual(clean);
    expect(proof(unm)).toEqual(unm);
  });

  it('end to end: the Agent probe\'s subagent leaves its folder; a session the sweep does not know passes, one it knows fails the pilot', async () => {
    for (const known of [false, true]) {
      const w = await week();
      const agent = probeIns(w.home).find((p) => p.expect === 'subagent')!;
      put(w.home, w.mode, agent.stdin as string, '.jsonl', stream({ session: SID, calls: [{ name: 'Agent' }, { command: agent.command, parent: 'toolu_qs_0' }] }));
      put(w.home, w.mode, agent.stdin as string, '.leave', JSON.stringify({ session: SID, file: 'agent-a1.jsonl' }));
      if (known) {
        mkdirSync(join(w.home, '.cc-sessions'), { recursive: true });
        writeFileSync(join(w.home, '.cc-sessions', 'lane-a.uuid'), `${SID}\n`);
      }
      const r = await run(w.home, w.argv(), FAKE);
      const res = step0bResult(w);
      const row = (res.persistence as R[]).find((x) => x.name.endsWith('/agent'))!;
      expect(row.left, 'fixture: the subagent left its folder').toBe(true);
      expect(row.shape.files.map((f: string) => f.split('/').slice(1).join('/'))).toEqual([`${SID}/subagents/agent-a1.jsonl`]);
      expect(row.proof, known ? 'known' : 'unknown').toMatchObject({ own_folder: true, no_main_transcript: true, walk_complete: true, store_cannot_read: !known, passed: !known });
      if (known) expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/failed persistence/) });
      else expect(r.refusal).toBeNull();
    }
  });
});

describe('stage B, B2: when the skill alone fails under restricted, one probe under fallback records whether it is listed there', () => {
  it('fallbackProbeDueOf: restricted, the skill the only failure and nothing unmeasured', () => {
    expect(QP.fallbackProbeDueOf('restricted', { failed: ['skill'], unmeasured: [] })).toBe(true);
    expect(QP.fallbackProbeDueOf('fallback', { failed: ['skill'], unmeasured: [] })).toBe(false);
    expect(QP.fallbackProbeDueOf('restricted', { failed: ['skill', 'plugins'], unmeasured: [] })).toBe(false);
    expect(QP.fallbackProbeDueOf('restricted', { failed: ['skill'], unmeasured: ['tools'] })).toBe(false);
    expect(QP.fallbackProbeDueOf('restricted', { failed: ['plugins'], unmeasured: [] })).toBe(false);
    expect(QP.fallbackProbeDueOf('restricted', { failed: [], unmeasured: [] })).toBe(false);
  });

  /** A week whose arm probes report no skill under restricted; `fallback` plants the fallback probe's stream when given. */
  async function noSkillWeek(o: { fallback?: string; also?: Record<string, string> } = {}) {
    const w = await week();
    const over: Record<string, string> = {};
    for (const p of probeIns(w.home)) {
      const session = `fixture-qs-${p.probe as string}`;
      over[p.probe as string] = p.expect === 'admitted' ? stream({ session, skills: [], calls: [{ command: p.command }] })
        : p.expect === 'denied' ? stream({ session, skills: [], calls: [{ command: p.command, denied: true }] })
          : stream({ session, skills: [], calls: [{ name: 'Agent' }, { command: p.command, parent: 'toolu_qs_0' }] });
    }
    plantStep0b(w.home, w.mode, { ...over, ...o.also });
    if (o.fallback !== undefined) put(w.home, 'fallback', probeIns(w.home)[0]!.stdin as string, '.jsonl', o.fallback);
    return w;
  }

  // Changed by run 4398 (was: both rows ended on restricted's pilot word with one run under fallback): a probe that lists the
  // skill now sends the pilot to one fallback round, which here, with no other fallback stream planted, fails unmeasured and
  // ends the act on its own detail. The restricted result and the probe's reading are recorded as before.
  for (const [why, fb, want, detail, nFb] of [
    ['the skill listed there', stream({ session: 'fixture-qs-fb', calls: [{ command: 'x' }] }), 'listed', /^step0b fallback: failed -; unmeasured turn-bound /,
      2 + (D.STEP0B_PROBES as string[]).length],
    ['the skill not listed there either', stream({ session: 'fixture-qs-fb', skills: [], calls: [{ command: 'x' }] }), 'not-listed',
      /^step0b restricted: failed skill; unmeasured -/, 1],
  ] as Array<[string, string, string, RegExp, number]>) {
    it(`${why}: recorded as ${want}; restricted's verdict stands in its own result, pilot-failed`, async () => {
      const w = await noSkillWeek({ fallback: fb });
      const r = await run(w.home, w.argv(), FAKE);
      expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(detail) });
      const res = step0bResult(w);
      expect(res).toMatchObject({ passed: false, failed: ['skill'], unmeasured: [], settings_mode: 'restricted' });
      expect(res.skill_fallback).toMatchObject({ skill: want, run: expect.stringMatching(/^quiz\/step0b\/fallback\.v[^/]+\.r0\/skill-probe$/) });
      const fbRuns = runs(w.home).filter((x) => !x.argv.includes('--restricted'));
      expect(fbRuns.length, 'the probe, and for a listed skill one fallback round').toBe(nFb);
      expect(fbRuns[0]!.argv.slice(0, 4)).toEqual(['--setting-sources', 'project,local', '--settings', '{"disableAllHooks":true}']);
      expect(fbRuns[0]!.staged, 'the fallback probe finds the skill staged too').toEqual(skillFileShas(REPO));
    });
  }

  // fix round 1, F2: the probe decides nothing, so its failure decides nothing either
  /** FAKE, with a payloads stand-in that runs `then` once every restricted run of the round has been made (the box run and each
   *  arm probe): the next card asked is the fallback probe's, so its failure lands inside the probe. `then` answers a reading to
   *  hand back, or null to answer as FAKE does. */
  const afterRestricted = (home: string, then: () => R | null): R => {
    const restricted = 1 + probeIns(home).length;
    const base = FAKE.payloads as (...a: unknown[]) => R;
    return { ...FAKE, payloads: (...a: unknown[]): R => (runs(home).length >= restricted ? then() : null) ?? base(...a) };
  };
  /** A later pilot on a new key (a new build) runs the week again as round 1, and passes. */
  async function pilotsAgainOnNewKey(w: R): Promise<void> {
    plantStep0b(w.home, w.mode);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal, 'piloted again on the new key').toBeNull();
    expect(step0bResult(w)).toMatchObject({ round: 1, passed: true });
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string))).toMatchObject({ round: 1, key: QK('2.9.2 (Claude Code)') });
  }
  const FB_RUN = /^quiz\/step0b\/fallback\.v[^/]+\.r0\/skill-probe$/;

  it('the probe refusing on a word that is not resumable: recorded unmeasured with that word, the result on disk, pilot-failed; a new key pilots it again', async () => {
    const w = await noSkillWeek();
    const r = await run(w.home, w.argv(), afterRestricted(w.home, () => ({ state: 'gone', why: 'fixture-gone' })));
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/^step0b restricted: failed skill; unmeasured -/) });
    const res = step0bResult(w);
    expect(res).toMatchObject({ round: 0, passed: false, failed: ['skill'], unmeasured: [], settings_mode: 'restricted' });
    expect(res.skill_fallback).toEqual({ run: expect.stringMatching(FB_RUN), skill: 'unmeasured', word: 'quiz-unanswerable', detail: expect.stringMatching(/ payload fixture-gone$/) });
    expect(runs(w.home).length, 'nothing spawned in any mode after the restricted runs').toBe(1 + probeIns(w.home).length);
    await pilotsAgainOnNewKey(w);
  });

  it('a stop landing inside the probe (the limits row past its threshold): recorded unmeasured, nothing spawned after it, pilot-failed; a new key pilots it again', async () => {
    const w = await noSkillWeek();
    const lim = join(w.home, '.cc-limits', 'up-a.json');
    const row = readFileSync(lim);
    const r = await run(w.home, w.argv(), afterRestricted(w.home, () => { writeFileSync(lim, JSON.stringify({ ...JSON.parse(row.toString('utf8')), five: 99 })); return null; }));
    expect(r.refusal, 'the act ends on the pilot word, not on the stop').toMatchObject({ word: 'pilot-failed' });
    const res = step0bResult(w);
    expect(res).toMatchObject({ round: 0, passed: false, failed: ['skill'] });
    expect(res.skill_fallback).toMatchObject({ run: expect.stringMatching(FB_RUN), skill: 'unmeasured', word: 'limits-threshold' });
    expect(runs(w.home).length, 'nothing spawned in any mode after the stop').toBe(1 + probeIns(w.home).length);
    writeFileSync(lim, row);
    await pilotsAgainOnNewKey(w);
  });

  it('fix round 2: a probe that throws with no word is recorded as probe-threw with its message, and the act still ends on pilot-failed', async () => {
    const w = await noSkillWeek();
    const r = await run(w.home, w.argv(), afterRestricted(w.home, () => { throw new Error('fixture wordless throw'); }));
    expect(r.refusal).toMatchObject({ word: 'pilot-failed' });
    expect(step0bResult(w).skill_fallback).toEqual({ run: expect.stringMatching(FB_RUN), skill: 'unmeasured', word: 'probe-threw', detail: 'fixture wordless throw' });
    expect(runs(w.home).length, 'nothing spawned in any mode after it').toBe(1 + probeIns(w.home).length);
  });

  it('not due when another check fails too: no run under the fallback mode, and the result records none', async () => {
    const w0 = await week();
    const p = probeIns(w0.home).find((x) => x.probe === 'deny-rg')!;
    const w = await noSkillWeek({ also: { 'deny-rg': stream({ session: 'fixture-qs-deny-rg', skills: [], calls: [{ command: p.command }] }) } });
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/failed skill deny-rg/) });
    expect(runs(w.home).filter((x) => !x.argv.includes('--restricted'))).toEqual([]);
    expect(step0bResult(w).skill_fallback).toBeNull();
  });

  it('a passing pilot makes no fallback probe', async () => {
    const w = await week();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(runs(w.home).filter((x) => !x.argv.includes('--restricted'))).toEqual([]);
    expect(step0bResult(w).skill_fallback).toBeNull();
  });
});

// ── run 4398: Q26 acted on. A week whose restricted pilot fails on the skill alone, the skill listed under fallback, runs one
// full step 0b round under fallback and, when it passes, its arms and judge under fallback (the note
// quiz-pilot-skill-restricted.md). The four conditions the brief carries are named on the cases that hold them.
describe('run 4398: a pilot that fails on the skill alone under restricted, the skill listed under fallback, runs its week under fallback', () => {
  const FB = 'fallback';
  /** The restricted probes' streams with no skill listed; every other check of theirs passes. */
  const noSkillOver = (home: string): Record<string, string> => Object.fromEntries(probeIns(home).map((p) => {
    const session = `fixture-qs-${p.probe as string}`;
    return [p.probe as string, p.expect === 'admitted' ? stream({ session, skills: [], calls: [{ command: p.command }] })
      : p.expect === 'denied' ? stream({ session, skills: [], calls: [{ command: p.command, denied: true }] })
        : stream({ session, skills: [], calls: [{ name: 'Agent' }, { command: p.command, parent: 'toolu_qs_0' }] })];
  }));
  /** A week whose restricted probes list no skill, whose fallback round passes unless `fb` replaces a run of it (the first
   *  spelling's stream is the B2 probe's too, so it decides what the probe reads), and whose questions answer under fallback as
   *  week() plants them under restricted. */
  async function fbWeek(o: { fb?: (home: string) => Record<string, string>; budget?: string } = {}) {
    const w = await week(o.budget === undefined ? {} : { budget: o.budget });
    plantStep0b(w.home, 'restricted', noSkillOver(w.home));
    plantStep0b(w.home, FB, o.fb === undefined ? {} : o.fb(w.home));
    const q = w.q as R[];
    put(w.home, FB, payloadOf(q[0]!.qid), '.jsonl', stream({ text: `It was that one.\nANSWER: ${q[0]!.fact as string}` }));
    put(w.home, FB, payloadOf(q[1]!.qid), '.jsonl', stream({ text: 'ANSWER: 0000000' }));
    put(w.home, FB, payloadOf(q[2]!.qid), '.jsonl', stream({ text: 'I cannot tell.' }));
    put(w.home, FB, payloadOf(q[3]!.qid), '.jsonl', stream({ result: false }));
    put(w.home, FB, payloadOf(q[3]!.qid), '.exit', '1');
    return w;
  }
  const resultOf = (w: R, mode: string): R => json(join(w.out, 'quiz', 'step0b', `${mode}.json`));
  const fbRuns = (home: string): R[] => runs(home).filter((x) => !x.argv.includes('--restricted'));
  /** The restricted round's runs (the box run and the probes), and the fallback pilot's (the B2 probe, the box run, the probes). */
  const RESTRICTED_RUNS = 1 + (D.STEP0B_PROBES as string[]).length;
  const FB_PILOT_RUNS = 2 + (D.STEP0B_PROBES as string[]).length;
  /** The fallback round's deny-rg probe made and not denied: that round fails on deny-rg alone. */
  const fbDenyRgFails = (home: string): Record<string, string> => {
    const p = probeIns(home).find((x) => x.probe === 'deny-rg')!;
    return { 'deny-rg': stream({ session: 'fixture-qs-deny-rg', calls: [{ command: p.command }] }) };
  };
  /** FAKE, with a payloads stand-in that pushes the limits row past its threshold once `n` runs have been made. */
  const limitsAfter = (home: string, n: number): R => {
    const lim = join(home, '.cc-limits', 'up-a.json');
    const row = readFileSync(lim, 'utf8');
    const base = FAKE.payloads as (...a: unknown[]) => R;
    return { ...FAKE, payloads: (...a: unknown[]): R => {
      if (runs(home).length >= n) writeFileSync(lim, JSON.stringify({ ...JSON.parse(row) as R, five: 99 }));
      return base(...a);
    }, restore: () => writeFileSync(lim, row) };
  };

  // run 4809: the unattended runner passes `--start-mode fallback` when a kept restricted start ran its arms under fallback, so
  // the week skips the restricted round that cannot list a project skill
  it('run 4809, step0bStartOf: fallback only when asked, under the restricted setup, with no restricted result standing', () => {
    expect(QS.START_MODES).toEqual([FB]);
    expect(QS.step0bStartOf({ startMode: FB, settingsMode: 'restricted', restricted: 'absent' }), 'CONTROL').toBe(FB);
    for (const [why, o, want] of [
      ['not asked', { startMode: undefined, settingsMode: 'restricted', restricted: 'absent' }, 'restricted'],
      ['a restricted result stands (a resume): it decides as before', { startMode: FB, settingsMode: 'restricted', restricted: 'value' }, 'restricted'],
      ['a restricted result unreadable: never skipped past', { startMode: FB, settingsMode: 'restricted', restricted: 'unreadable' }, 'restricted'],
      ['a setup already under fallback', { startMode: FB, settingsMode: FB, restricted: 'absent' }, FB],
      ['another word', { startMode: 'sideways', settingsMode: 'restricted', restricted: 'absent' }, 'restricted'],
    ] as Array<[string, R, string]>) expect(QS.step0bStartOf(o), why).toBe(want);
  });

  it('run 4809: arms --start-mode fallback runs no restricted round: one fallback round, then the week under fallback', async () => {
    const w = await fbWeek();
    const r = await run(w.home, w.argv(['--start-mode', FB]), FAKE);
    expect(r.refusal).toBeNull();
    expect(existsSync(join(w.out, 'quiz', 'step0b', 'restricted.json')), 'no restricted round ran').toBe(false);
    expect(resultOf(w, FB)).toMatchObject({ settings_mode: FB, passed: true, failed: [], unmeasured: [] });
    expect(runs(w.home).filter((x) => x.argv.includes('--restricted')), 'nothing spawned under --restricted').toEqual([]);
    expect(fbRuns(w.home).length - questionRuns(w.home).length, 'one fallback round (the box run and the probes), no B2 probe').toBe(RESTRICTED_RUNS);
    // fix round 1, M1: the summary records the start the flag moved, apart from the mode the arms ran under
    expect(json(join(w.out, 'quiz', 'arms-summary.json'))).toMatchObject({ settings_mode: FB, start_mode: FB });
  });

  it('run 4809: arms --start-mode with any other word refuses args-invalid before it spawns', async () => {
    const w = await fbWeek();
    const r = await run(w.home, w.argv(['--start-mode', 'restricted']), FAKE);
    expect(r.refusal?.word).toBe('args-invalid');
    expect(runs(w.home)).toEqual([]);
  });

  it('condition 1, the decider: a restricted result, failed on the skill alone with nothing unmeasured, whose fallback probe listed the skill', () => {
    const base: R = { settings_mode: 'restricted', passed: false, failed: ['skill'], unmeasured: [], skill_fallback: { run: 'x', skill: 'listed' } };
    expect(QP.fallbackRoundDueOf(base), 'CONTROL').toBe(true);
    for (const [why, patch] of [
      ['a fallback result', { settings_mode: FB }],
      ['a passed result', { passed: true }],
      ['another check failed beside the skill', { failed: ['skill', 'deny-rg'] }],
      ['another check failed alone', { failed: ['plugins'] }],
      ['a check unmeasured', { unmeasured: ['tools'] }],
      ['no fallback probe', { skill_fallback: null }],
      ['the probe did not list it', { skill_fallback: { run: 'x', skill: 'not-listed' } }],
      ['the probe unmeasured', { skill_fallback: { run: 'x', skill: 'unmeasured', word: 'limits-threshold', detail: 'd' } }],
      ['a failed field that is no list', { failed: 'skill' }],
      ['an unmeasured field that is no list', { unmeasured: null }],
      // fix round 1, A2: shapes that read as the skill alone by their length and first item, so only the list checks refuse them
      ['a failed field shaped like a list, no list', { failed: { length: 1, 0: 'skill' } }],
      ['an unmeasured field shaped like a list, no list', { unmeasured: { length: 0 } }],
    ] as Array<[string, R]>) expect(QP.fallbackRoundDueOf({ ...base, ...patch }), why).toBe(false);
    expect(QP.fallbackRoundDueOf(null)).toBe(false);
    expect(QP.fallbackRoundDueOf([base])).toBe(false);
  });

  it('the week runs one full step 0b round under fallback, then its questions and its judge under fallback; the summary, the judged file and the report record the mode', async () => {
    const w = await fbWeek();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 0, passed: false, failed: ['skill'], unmeasured: [], skill_fallback: { skill: 'listed' } });
    expect(resultOf(w, FB)).toMatchObject({ settings_mode: FB, round: 0, passed: true, failed: [], unmeasured: [], skill_fallback: null });
    expect(fbRuns(w.home).length - questionRuns(w.home).length, 'the B2 probe and one fallback round, nothing more').toBe(FB_PILOT_RUNS);
    const armFb = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: FB, home: w.home }) as string[];
    expect(questionRuns(w.home).length).toBe(3 + (D.ARM_ATTEMPTS_MAX as number));
    for (const x of questionRuns(w.home)) expect(x.argv, 'every question under fallback').toEqual(armFb);
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    // fix round 1, M1: a week that started under restricted and fell back records both, and the report carries the start
    expect(json(sumPath)).toMatchObject({ settings_mode: FB, start_mode: 'restricted', step0b: { rel: 'quiz/step0b/fallback.json', sha256: shaOfFile(join(w.out, 'quiz', 'step0b', 'fallback.json')) } });
    const sum = { path: sumPath, sha: shaOfFile(sumPath) };
    const n = runs(w.home).length;
    expect((await run(w.home, ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...inp('arms-summary', sum)], FAKE)).refusal).toBeNull();
    const judgeFb = D.spawnArgv({ mode: 'judge', model: OPUS, settingsMode: FB, home: w.home }) as string[];
    expect(runs(w.home).length).toBeGreaterThan(n);
    for (const x of runs(w.home).slice(n)) expect(x.argv, 'every judge run under fallback').toEqual(judgeFb);
    const jPath = join(w.out, 'quiz', 'judged.json');
    expect(json(jPath).settings_mode).toBe(FB);
    const rep = await run(w.home, ['report', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...inp('arms-summary', sum),
      ...inp('judged', { path: jPath, sha: shaOfFile(jPath) })]);
    expect(rep.refusal).toBeNull();
    expect(json(join(w.out, QS.REPORT_FILE as string)).settings_mode, 'a later move between modes shows in the report').toBe(FB);
    expect(json(join(w.out, QS.REPORT_FILE as string)).start_mode, 'and so does the mode step 0b started in').toBe('restricted');
  });

  for (const [why, fb] of [
    ['does not list the skill', (h: string): Record<string, string> => ({ 'spelling-1': stream({ session: 'fixture-qs-fb', skills: [], calls: [{ command: probeIns(h)[0]!.command as string }] }) })],
    ['reads no skill list (no init event)', (): Record<string, string> => ({ 'spelling-1': `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, result: 'DONE',
      usage: { input_tokens: 1, output_tokens: 1 } })}\n` })],
  ] as Array<[string, (h: string) => Record<string, string>]>) {
    it(`condition 1: a fallback probe that ${why} runs no round; the week stops pilot-failed on restricted's word, as before`, async () => {
      const w = await fbWeek({ fb });
      const r = await run(w.home, w.argv(), FAKE);
      expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/^step0b restricted: failed skill; unmeasured -/) });
      expect(resultOf(w, 'restricted').skill_fallback.skill).not.toBe('listed');
      expect(fbRuns(w.home).length, 'the B2 probe alone').toBe(1);
      expect(existsSync(join(w.out, 'quiz', 'step0b', 'fallback.json'))).toBe(false);
      expect(questionRuns(w.home)).toEqual([]);
    });
  }

  it('condition 2: a fallback round that fails stops pilot-failed on its own detail, once; resumed, it is not run again', async () => {
    const w = await fbWeek({ fb: fbDenyRgFails });
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toEqual({ word: 'pilot-failed', detail: 'step0b fallback: failed deny-rg; unmeasured -' });
    expect(resultOf(w, FB)).toMatchObject({ settings_mode: FB, round: 0, passed: false, failed: ['deny-rg'] });
    expect(fbRuns(w.home).length, 'one fallback round, never a second').toBe(FB_PILOT_RUNS);
    expect(questionRuns(w.home)).toEqual([]);
    const n = runs(w.home).length;
    const again = await run(w.home, w.argv(), FAKE);
    expect(again.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/^quiz\/step0b\/fallback\.json records a failed step 0b/) });
    expect(runs(w.home).length, 'the failed round is not retried').toBe(n);
  });

  it('a resume after a stop past the fallback round reuses its passed result: no step 0b run again, every question under fallback', async () => {
    const w = await fbWeek();
    const before = RESTRICTED_RUNS + FB_PILOT_RUNS;
    const deps = limitsAfter(w.home, before);
    const first = await run(w.home, w.argv(), deps);
    expect(first.refusal).toMatchObject({ word: 'limits-threshold' });
    expect(runs(w.home).length, 'stopped before any question').toBe(before);
    const fbBytes = readFileSync(join(w.out, 'quiz', 'step0b', 'fallback.json'));
    (deps.restore as () => void)();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(readFileSync(join(w.out, 'quiz', 'step0b', 'fallback.json')).equals(fbBytes), 'the passed result reused as it stands').toBe(true);
    const after = runs(w.home).slice(before);
    expect(after.length).toBe(questionRuns(w.home).length);
    const armFb = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: FB, home: w.home }) as string[];
    for (const x of after) expect(x.argv).toEqual(armFb);
  });

  it('an arms run again on a finished fallback week reads its runs under fallback: nothing spawns, and it answers as the first did', async () => {
    const w = await fbWeek();
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    const n = runs(w.home).length;
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(runs(w.home).length).toBe(n);
  });

  // fix round 1, F5 (was: "a week budget that cannot cover the round: the round does not start"): the driver's own soft stop, no
  // estimate of what the round will cost. A budget with some room left starts the round, which can stop part-way.
  // run 4431 (was: "(b) the fallback round spends from the week's budget ... on the budget's own word"): step 0b spends from the
  // pilot's own allowance, so the allowance is what the restricted round and the probe reach here: the rest of it is planted as
  // an earlier row of the week's ledger, by the recheck stand-in, once the week's --out exists and before any fallback run.
  it('(b) the fallback round spends from the pilot\'s allowance: once the spend has reached it, no batch of the round starts, and the act stops on the allowance\'s own word', async () => {
    const probe = await fbWeek({ fb: (h) => ({ 'spelling-1': stream({ session: 'fixture-qs-fb', skills: [], calls: [{ command: probeIns(h)[0]!.command as string }] }) }) });
    expect((await run(probe.home, probe.argv(), FAKE)).refusal, 'fixture: the restricted round and the probe').toMatchObject({ word: 'pilot-failed' });
    const spent = D.spentSoFar(probe.out) as number;
    const w = await fbWeek();
    let planted = false;
    const recheck = FAKE.recheck as (a: unknown, b: R[]) => Promise<Map<string, R>>;
    const deps: R = { ...FAKE, recheck: async (rs: unknown, es: R[]): Promise<Map<string, R>> => {
      if (!planted && existsSync(join(w.out, QS.OUT_MARKER as string))) {
        planted = true;
        expect(fbRuns(w.home), 'fixture: planted before any fallback run').toEqual([]);
        const ledger = join(w.out, 'spend.jsonl');
        const before = existsSync(ledger) ? readFileSync(ledger, 'utf8') : '';
        writeFileSync(ledger, `${before}${L.canonicalJson({ name: 'quiz/step0b/restricted.planted.r0/planted', tokens: (QS.PILOT_ALLOWANCE as number) - spent, ts_ms: Date.now() }) as string}\n`, { mode: 0o600 });
      }
      return recheck(rs, es);
    } };
    const r = await run(w.home, w.argv(), deps);
    expect(planted, 'fixture: the row was planted').toBe(true);
    expect(r.refusal).toMatchObject({ word: 'pilot-allowance-exhausted' });
    expect(fbRuns(w.home).length, 'the B2 probe alone').toBe(1);
    expect(existsSync(join(w.out, 'quiz', 'step0b', 'fallback.json'))).toBe(false);
  });

  it('a re-pilot of a week whose fallback round failed keeps that result beside it and runs both rounds again, as round 1', async () => {
    const w = await fbWeek({ fb: fbDenyRgFails });
    expect((await run(w.home, w.argv(), FAKE)).refusal).toMatchObject({ word: 'pilot-failed' });
    const failed = readFileSync(join(w.out, 'quiz', 'step0b', 'fallback.json'));
    plantStep0b(w.home, FB);   // the fallback round passes now
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false, failed: ['skill'], skill_fallback: { skill: 'listed' } });
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: true });
    expect(readFileSync(join(w.out, QS.step0bFailedRel(FB, 0) as string)).equals(failed), 'the failed fallback result kept beside it').toBe(true);
    expect(questionRuns(w.home).length).toBeGreaterThan(0);
  });

  // Fix round 1, F4 (was: the failed fallback result stood beside the passed restricted one): it is moved aside by the re-pilot.
  it('a re-pilot that passes under restricted runs the week under restricted, and an arms run again reads it so; the last pilot\'s failed fallback result is moved aside', async () => {
    const w = await fbWeek({ fb: fbDenyRgFails });
    expect((await run(w.home, w.argv(), FAKE)).refusal).toMatchObject({ word: 'pilot-failed' });
    const failed = readFileSync(join(w.out, 'quiz', 'step0b', 'fallback.json'));
    plantStep0b(w.home, 'restricted');   // the new build lists the skill under restricted
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: true });
    expect(existsSync(join(w.out, 'quiz', 'step0b', 'fallback.json')), 'moved aside').toBe(false);
    expect(readFileSync(join(w.out, QS.step0bFailedRel(FB, 0) as string)).equals(failed), 'and kept').toBe(true);
    const armR = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: 'restricted', home: w.home }) as string[];
    expect(questionRuns(w.home).length).toBeGreaterThan(0);
    for (const x of questionRuns(w.home)) expect(x.argv).toEqual(armR);
    expect(json(join(w.out, 'quiz', 'arms-summary.json')).settings_mode).toBe('restricted');
    const n = runs(w.home).length;
    expect((await run(w.home, w.argv(), FAKE)).refusal).toBeNull();
    expect(runs(w.home).length).toBe(n);
  });

  it('condition 1: a stop inside a re-pilot\'s restricted round stops on its own word, though the result on disk is due a fallback round', async () => {
    const w = await fbWeek({ fb: fbDenyRgFails });
    expect((await run(w.home, w.argv(), FAKE)).refusal).toMatchObject({ word: 'pilot-failed' });
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const n = runs(w.home).length;
    const deps = limitsAfter(w.home, n + 1);   // after the new round's box run, before its probes
    const r = await run(w.home, w.argv(['--repilot']), deps);
    expect(r.refusal).toMatchObject({ word: 'limits-threshold' });
    expect(runs(w.home).length, 'nothing after the box run, in either mode').toBe(n + 1);
    // fix round 1: the last pilot's fallback result is moved aside, so a fallback round entered here would also stop at the
    // gate and spawn nothing. The act's own line says whether it was entered.
    expect(r.stderr, 'the stop never reaches the fallback arm').not.toContain('one round under fallback');
  });

  // ── fix round 1 (the coordinator's ruling on review 4405): a pilot is the pair of its restricted round and, when due, its
  // fallback round. The re-pilot, the resume and the pin read the pair, never the restricted result alone.
  const FB_JSON = (w: R): string => join(w.out, 'quiz', 'step0b', 'fallback.json');
  const restrictedRunsFrom = (home: string, m: number): R[] => runs(home).slice(m).filter((x) => x.argv.includes('--restricted'));
  /** A first pilot that failed in its fallback round, then a re-pilot on a newer build whose fallback round passes, run with
   *  `deps` (FAKE, or one that stops part-way). Answers the week, the re-pilot's refusal and the run count before it. */
  async function repilotPassingFallback(stopAfter: number | null) {
    const w = await fbWeek({ fb: fbDenyRgFails });
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: the first pilot failed in its fallback round').toMatchObject({ word: 'pilot-failed' });
    plantStep0b(w.home, FB);   // the fallback round passes now
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const n = runs(w.home).length;
    const deps = stopAfter === null ? FAKE : limitsAfter(w.home, n + stopAfter);
    const r = await run(w.home, w.argv(['--repilot']), deps);
    if (stopAfter !== null) (deps.restore as () => void)();
    return { w, r, n };
  }

  it('the pair, decided: what a re-pilot does with a failed restricted result, the fallback result beside it, and the pin', () => {
    const due: R = { settings_mode: 'restricted', passed: false, failed: ['skill'], unmeasured: [], skill_fallback: { run: 'x', skill: 'listed' }, round: 2 };
    expect(QP.repilotPairOf(due, { passed: true }, 2, true), 'its fallback round passed').toBe('passed');
    expect(QP.repilotPairOf(due, { passed: true }, null, false), 'passed, whatever the pin').toBe('passed');
    expect(QP.repilotPairOf(due, { passed: false }, 2, true), 'its fallback round failed').toBe('next');
    expect(QP.repilotPairOf(due, null, 2, true), 'its fallback round under way on the pin\'s key').toBe('under-way');
    expect(QP.repilotPairOf(due, null, 2, false), 'the same, on a new key').toBe('next');
    expect(QP.repilotPairOf(due, null, 3, true), 'the pin names another round').toBe('next');
    expect(QP.repilotPairOf(due, null, null, true), 'no pin').toBe('next');
    expect(QP.repilotPairOf({ ...due, round: undefined }, null, 0, true), 'a result with no round reads as round 0').toBe('under-way');
    const notDue = { ...due, failed: ['deny-rg'] };
    for (const fb of [null, { passed: true }]) expect(QP.repilotPairOf(notDue, fb, 2, true), `not due, ${JSON.stringify(fb)}`).toBe('next');
  });

  it('F1: a re-pilot whose fallback round passed, stopped after its first arm batch, carries on at the next re-pilot as a passed pilot', async () => {
    const { w, r } = await repilotPassingFallback(RESTRICTED_RUNS + FB_PILOT_RUNS + 1);
    expect(r.refusal, 'fixture: the re-pilot stopped after its first arm batch').toMatchObject({ word: 'limits-threshold' });
    expect((D.readArmManifests(w.out, 'quiz') as unknown[]).length, 'fixture: an arm batch was planned').toBeGreaterThan(0);
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: true });
    const m = runs(w.home).length;
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    const after = runs(w.home).slice(m);
    const armFb = D.spawnArgv({ mode: 'arm', model: ARM_MODEL, settingsMode: FB, home: w.home }) as string[];
    expect(after.length).toBeGreaterThan(0);
    for (const x of after) expect(x.argv, 'no step 0b run again; the questions left, under fallback').toEqual(armFb);
    expect(json(join(w.out, 'quiz', 'arms-summary.json'))).toMatchObject({ stop: null, settings_mode: FB });
  });

  it('F2: a stop inside a re-pilot\'s fallback round, then the re-pilot again on the same key: that fallback round resumes, and no restricted round runs', async () => {
    const { w, r } = await repilotPassingFallback(RESTRICTED_RUNS + 2);   // the round's B2 probe and the fallback box run
    expect(r.refusal, 'fixture: stopped inside the fallback round').toMatchObject({ word: 'limits-threshold' });
    expect(existsSync(FB_JSON(w)), 'fixture: no fallback result yet').toBe(false);
    const m = runs(w.home).length;
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(restrictedRunsFrom(w.home, m), 'no new restricted round').toEqual([]);
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false });
    expect(existsSync(join(w.out, QS.step0bFailedRel('restricted', 1) as string))).toBe(false);
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: true });
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).round, 'the same pin').toBe(1);
  });

  it('F2: that fallback round under way, re-piloted after the release moved: repilot-release-moved, and nothing changes', async () => {
    const { w } = await repilotPassingFallback(RESTRICTED_RUNS + 2);
    const pinPath = join(w.out, QS.RELEASE_PIN_FILE as string);
    const pin = readFileSync(pinPath);
    const m = runs(w.home).length;
    setRelease(w.home, 'v9.9.9');
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toMatchObject({ word: 'repilot-release-moved', detail: expect.stringContaining('fallback round is under way') });
    expect(readFileSync(pinPath).equals(pin)).toBe(true);
    expect(existsSync(FB_JSON(w))).toBe(false);
    expect(runs(w.home).length).toBe(m);
  });

  it('F2: a stop after a re-pilot\'s fallback round passed, before any arm batch: the re-pilot again keeps and reads that passed result', async () => {
    const { w, r } = await repilotPassingFallback(RESTRICTED_RUNS + FB_PILOT_RUNS);
    expect(r.refusal, 'fixture: stopped before any question').toMatchObject({ word: 'limits-threshold' });
    expect((D.readArmManifests(w.out, 'quiz') as unknown[]).length, 'fixture: no arm batch').toBe(0);
    const passed = readFileSync(FB_JSON(w));
    const m = runs(w.home).length;
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(readFileSync(FB_JSON(w)).equals(passed), 'the passed result, never overwritten').toBe(true);
    expect(restrictedRunsFrom(w.home, m)).toEqual([]);
    expect(runs(w.home).slice(m).length, 'the questions alone').toBe(questionRuns(w.home).length);
  });

  it('F3: a week that already planned an arm batch never falls back: a restricted re-probe that fails on the skill alone stops on its own word', async () => {
    const w = await fbWeek();
    plantStep0b(w.home, 'restricted');   // the first pilot passes under restricted
    const deps = limitsAfter(w.home, RESTRICTED_RUNS + 1);
    expect((await run(w.home, w.argv(), deps)).refusal, 'fixture: stopped after the first arm batch').toMatchObject({ word: 'limits-threshold' });
    (deps.restore as () => void)();
    expect((D.readArmManifests(w.out, 'quiz') as unknown[]).length, 'fixture: an arm batch was planned').toBeGreaterThan(0);
    plantStep0b(w.home, 'restricted', noSkillOver(w.home));   // the newer build drops the skill under restricted
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const r = await run(w.home, w.argv(), FAKE);
    expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/^step0b restricted: failed skill; unmeasured -/) });
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false, skill_fallback: { skill: 'listed' } });
    expect(fbRuns(w.home).length, 'the B2 probe alone, no fallback round').toBe(1);
    expect(existsSync(FB_JSON(w))).toBe(false);
  });

  it('F4: a re-pilot moves the last pilot\'s fallback result aside with its restricted one, so the new pilot runs its own fallback round', async () => {
    const w = await fbWeek();
    const deps = limitsAfter(w.home, RESTRICTED_RUNS + FB_PILOT_RUNS);   // the fallback round passed, then a stop before any question
    expect((await run(w.home, w.argv(), deps)).refusal, 'fixture: the first pilot passed under fallback, then stopped').toMatchObject({ word: 'limits-threshold' });
    (deps.restore as () => void)();
    plantStep0b(w.home, FB, fbDenyRgFails(w.home));   // on a newer build the fallback re-probe fails
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: the fallback re-probe failed').toEqual({ word: 'pilot-failed', detail: 'step0b fallback: failed deny-rg; unmeasured -' });
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: false });
    const failedFb = readFileSync(FB_JSON(w));
    plantStep0b(w.home, FB);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.3 (Claude Code)\n');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false, skill_fallback: { skill: 'listed' } });
    expect(resultOf(w, FB), 'the new pilot\'s own fallback round').toMatchObject({ round: 1, passed: true });
    expect(readFileSync(join(w.out, QS.step0bFailedRel(FB, 0) as string)).equals(failedFb), 'kept under the pilot\'s round').toBe(true);
    expect(existsSync(join(w.out, QS.step0bFailedRel('restricted', 0) as string))).toBe(true);
    expect(questionRuns(w.home).length).toBeGreaterThan(0);
  });

  it('a re-pilot on a new key of a week whose fallback round never finished (the shape 2026-W49 is in): a new pilot, both rounds as round 1', async () => {
    const w = await fbWeek();
    const deps = limitsAfter(w.home, RESTRICTED_RUNS + 1);   // after the B2 probe, before the fallback round's probes
    expect((await run(w.home, w.argv(), deps)).refusal, 'fixture: stopped before the fallback round finished').toMatchObject({ word: 'limits-threshold' });
    (deps.restore as () => void)();
    expect(existsSync(FB_JSON(w)), 'fixture: no fallback result').toBe(false);
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');   // a new key
    const m = runs(w.home).length;
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(restrictedRunsFrom(w.home, m).length, 'a new restricted round').toBe(RESTRICTED_RUNS);
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false });
    expect(existsSync(join(w.out, QS.step0bFailedRel('restricted', 0) as string))).toBe(true);
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: true });
  });

  it('a week whose setup is fallback re-pilots as before: its failed result kept, and the pilot run again as round 1', async () => {
    const w = await week({ mode: FB });
    plantStep0b(w.home, FB, fbDenyRgFails(w.home));
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: the first pilot failed').toMatchObject({ word: 'pilot-failed' });
    const failed = readFileSync(FB_JSON(w));
    plantStep0b(w.home, FB);
    setRelease(w.home, 'v9.9.9');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal).toBeNull();
    expect(resultOf(w, FB)).toMatchObject({ round: 1, passed: true });
    expect(readFileSync(join(w.out, QS.step0bFailedRel(FB, 0) as string)).equals(failed)).toBe(true);
  });

  // ── fix round 2 (the coordinator's ruling on review 4411): the pair is read on every path, the flag or not, and no two pilots
  // ever share a run name.
  it('fix round 2, F2: a fallback round\'s run names carry their pilot; without one a name is as before; a pilot that is no round is refused', () => {
    const v = '2.9.1 (Claude Code)';
    const tok = QS.buildTokenOf(v) as string;
    expect(QS.step0bRoundName(FB, v, 1, 'deny-rg', 0)).toBe(`quiz/step0b/fallback.${tok}.p0.r1/deny-rg`);
    expect(QS.step0bRoundName(FB, v, 1, 'deny-rg'), 'CONTROL: no pilot').toBe(`quiz/step0b/fallback.${tok}.r1/deny-rg`);
    for (const bad of [-1, 1.5, Number.NaN, null, '0']) expect(() => QS.step0bRoundName(FB, v, 1, 'x', bad), String(bad)).toThrow(TypeError);
  });

  /** A first pilot closed in its fallback round, then a re-pilot on a newer build that stopped inside its restricted round 1
   *  after the box run: the pin names round 1 and the restricted result is still pilot 0's. */
  async function closedByRepilot() {
    const w = await fbWeek({ fb: fbDenyRgFails });
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: the first pilot failed in its fallback round').toMatchObject({ word: 'pilot-failed' });
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    const deps = limitsAfter(w.home, runs(w.home).length + 1);
    expect((await run(w.home, w.argv(['--repilot']), deps)).refusal, 'fixture: stopped inside restricted round 1').toMatchObject({ word: 'limits-threshold' });
    (deps.restore as () => void)();
    expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).round, 'fixture: the pin names round 1').toBe(1);
    expect(resultOf(w, 'restricted'), 'fixture: the restricted result is pilot 0\'s').toMatchObject({ round: 0, passed: false });
    expect(existsSync(FB_JSON(w)), 'fixture: pilot 0\'s fallback result moved aside').toBe(false);
    return w;
  }
  // The lane drops the flag on a moved build (the key changes), on a key it cannot measure and after a hard stop: the driver
  // sees a flagless act either way, on the build that moved or on the one it had.
  for (const [why, build] of [['on a build that moved', '2.9.3 (Claude Code)'], ['on the same build (a hard stop, or a key the lane could not measure)', null]] as Array<[string, string | null]>) {
    it(`fix round 2, F1: a flagless act between a re-pilot's close and its first restricted result, ${why}, never runs the closed pilot's fallback round`, async () => {
      const w = await closedByRepilot();
      if (build !== null) writeFileSync(join(w.home, STUB_VERSION), `${build}\n`);
      const m = runs(w.home).length;
      const r = await run(w.home, w.argv(), FAKE);
      expect(r.refusal).toMatchObject({ word: 'pilot-failed', detail: expect.stringMatching(/^quiz\/step0b\/restricted\.json records a failed step 0b/) });
      expect(r.stderr, 'the fallback arm is never reached').not.toContain('one round under fallback');
      expect(runs(w.home).length, 'nothing spawned').toBe(m);
      expect(existsSync(FB_JSON(w))).toBe(false);
      expect(json(join(w.out, QS.RELEASE_PIN_FILE as string)).round, 'the pin untouched').toBe(1);
      if (build === null) {
        // the next re-pilot finds its restricted round under way and finishes it, as before
        expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal?.word).toBe('pilot-failed');
        expect(resultOf(w, 'restricted')).toMatchObject({ round: 1 });
      }
    });
  }

  it('fix round 2, F2: a new pilot never takes a closed fallback re-probe\'s finished runs on the same build as its own', async () => {
    const w = await fbWeek();
    const deps = limitsAfter(w.home, RESTRICTED_RUNS + FB_PILOT_RUNS);   // pilot 0's fallback round passed, then a stop before any question
    expect((await run(w.home, w.argv(), deps)).refusal, 'fixture: pilot 0 passed under fallback, then stopped').toMatchObject({ word: 'limits-threshold' });
    (deps.restore as () => void)();
    plantStep0b(w.home, FB, fbDenyRgFails(w.home));
    writeFileSync(join(w.home, STUB_VERSION), '2.9.2 (Claude Code)\n');
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: pilot 0\'s fallback re-probe failed as round 1').toEqual({ word: 'pilot-failed', detail: 'step0b fallback: failed deny-rg; unmeasured -' });
    plantStep0b(w.home, FB);   // the fallback round would pass if it ran
    const m = runs(w.home).length;
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal, 'the re-pilot on the same build').toBeNull();
    expect(resultOf(w, 'restricted')).toMatchObject({ round: 1, passed: false, skill_fallback: { skill: 'listed' } });
    expect(resultOf(w, FB), 'pilot 1\'s own fallback round').toMatchObject({ round: 1, passed: true });
    const tok = QS.buildTokenOf('2.9.2 (Claude Code)') as string;
    const spawned = (D.spendLinesOf(w.out) as R[]).map((l) => l.name as string);
    expect(spawned.some((n) => n.startsWith(`quiz/step0b/fallback.${tok}.p1.r1/`)), 'its runs were spawned under its own names').toBe(true);
    expect(runs(w.home).length - m).toBeGreaterThan(RESTRICTED_RUNS + 1);
  });

  it('condition 4: no quiz-section act takes a settings mode; arms, judge and report each refuse --settings-mode', async () => {
    const w = await week();
    const sum = ['--arms-summary', join(w.out, 'x.json'), '--arms-summary-sha256', 'a'.repeat(64)];
    for (const [form, argv] of [
      ['arms', w.argv(['--settings-mode', FB])],
      ['judge', ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...sum, '--settings-mode', FB]],
      ['report', ['report', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), ...sum, '--judged', join(w.out, 'j.json'), '--judged-sha256', 'b'.repeat(64), '--settings-mode', FB]],
    ] as Array<[string, string[]]>) {
      expect((await run(w.home, argv, FAKE)).refusal, form).toEqual({ word: 'args-invalid', detail: `--settings-mode is not a ${form} flag` });
    }
    expect(runs(w.home)).toEqual([]);
  });
});

// ── Run 4431: the pilot's own allowance (option (d), the operator's ruling of 2026-11-30) ──────────────────────────────
describe('run 4431: step 0b spends from the pilot\'s own allowance, and the arms and the judge from the whole --budget', () => {
  const noSkill = stream({ skills: [], session: 'fixture-qs-noskill', calls: [{ command: 'x' }] });
  const failAll = (w: { home: string; mode: string }): void => plantStep0b(w.home, w.mode, Object.fromEntries((D.STEP0B_PROBES as string[]).map((p) => [p, noSkill])));
  /** One ledger row as recordSpend writes it, appended: a repeated or a planted name is a row as the ledger allows. */
  const plantSpend = (out: string, name: string, tokens: number): void => {
    const ledger = join(out, 'spend.jsonl');
    const before = existsSync(ledger) ? readFileSync(ledger, 'utf8') : '';
    writeFileSync(ledger, `${before}${L.canonicalJson({ name, tokens, ts_ms: Date.now() }) as string}\n`, { mode: 0o600 });
  };
  /** 2026-W49's step 0b as its ledger recorded it (the note, Table 1): two pilots, both rounds of the second. */
  const W49_STEP0B: Array<[string, number]> = [
    ['quiz/step0b/restricted.w49.r0/planted', 309_038], ['quiz/step0b/fallback.w49.r0/skill-probe', 16_068],
    ['quiz/step0b/restricted.w49.r1/planted', 309_597], ['quiz/step0b/fallback.w49.r1/skill-probe', 16_065],
    ['quiz/step0b/fallback.w49.p1.r1/planted', 327_063],
  ];
  const W49_ARMS = 4_007_020;
  /** The ledger's rows by prefix, summed here, apart from the driver's own reading. */
  const sumOf = (out: string, pred: (name: string) => boolean): number => (D.spendLinesOf(out) as R[])
    .filter((l) => pred(l.name as string)).reduce((a, l) => a + (l.tokens as number), 0);
  const isPilot = (n: string): boolean => n.startsWith('quiz/step0b/');
  const isJudge = (n: string): boolean => n.startsWith('quiz/judge/');
  const judgeArgv = (w: { out: string; s: Saved; fz: Saved }): string[] => {
    const sumPath = join(w.out, 'quiz', 'arms-summary.json');
    return ['judge', '--out', w.out, ...inp('setup', w.s), ...inp('frozen', w.fz), '--arms-summary', sumPath, '--arms-summary-sha256', shaOfFile(sumPath)];
  };

  it('the allowance is the operator\'s 1.0M, and the ledger splits into the pilot\'s, the judge\'s and the rest by its rows\' prefixes', () => {
    expect(QS.PILOT_ALLOWANCE).toBe(1_000_000);
    expect(QS.QUIZ_SINGLE_REASONS).toContain('pilot-allowance-exhausted');
    const rows = [
      { name: 'quiz/step0b/restricted.b.r0/turn-bound', tokens: 7 }, { name: 'quiz/step0b/fallback.b.p1.r1/spelling-1', tokens: 11 },
      { name: 'quiz/arms/q1/treatment.a1', tokens: 100 }, { name: 'quiz/judge/j0001-1', tokens: 1000 },
      { name: 'quiz/step0bx/not-the-pilot', tokens: 10_000 }, { name: 'quizx/step0b/not-the-pilot', tokens: 100_000 },
    ];
    expect(QS.spendPartsOf(rows)).toEqual({ pilot: 18, judge: 1000, arms: 110_100, total: 111_118 });
    expect(QS.spendPartsOf([])).toEqual({ pilot: 0, judge: 0, arms: 0, total: 0 });
  });

  // run 4809: 2026-W49's own numbers. The week closed budget-exhausted at the judge because step 0b was charged to --budget; the
  // split leaves the judge the whole --budget less the arms. Mutation row: spendPartsOf counting step 0b in `arms` reds this.
  it('2026-W49\'s numbers: charged to --budget the judge had 15,149 left; split, it has 992,980', () => {
    const W49_BUDGET = 5_000_000;   // the unattended runner's BUDGET
    const rows = [...W49_STEP0B.map(([name, tokens]) => ({ name, tokens })), { name: 'quiz/arms/q1/treatment.a1', tokens: W49_ARMS }];
    const parts = QS.spendPartsOf(rows) as R;
    expect(parts).toEqual({ pilot: 977_831, judge: 0, arms: W49_ARMS, total: 4_984_851 });
    expect(W49_BUDGET - parts.total, 'the old reading: the whole ledger against --budget').toBe(15_149);
    expect(W49_BUDGET - (parts.total - parts.pilot), 'the new reading: step 0b apart').toBe(992_980);
    expect(parts.pilot, 'and step 0b inside its own allowance').toBeLessThan(QS.PILOT_ALLOWANCE as number);
  });

  it('W49\'s measured shape reaches the judge: its step 0b rows leave the judge the whole --budget less the arms, and the ledger total is unchanged', async () => {
    // --budget set 1 past W49's spend before the judge (4,984,851): under the old reading the judge had no room at all
    const w = await week({ budget: String(4_984_851 + 1) });
    expect((await run(w.home, w.argv(), FAKE)).refusal, 'fixture: step 0b and the arms').toBeNull();
    for (const [name, t] of W49_STEP0B) plantSpend(w.out, name, t);
    plantSpend(w.out, 'quiz/arms/planted/treatment.a1', W49_ARMS - sumOf(w.out, (n) => !isPilot(n) && !isJudge(n)));
    expect(sumOf(w.out, (n) => !isPilot(n) && !isJudge(n)), 'fixture: the arms at W49\'s spend').toBe(W49_ARMS);
    expect(sumOf(w.out, isPilot), 'fixture: step 0b past W49\'s 977,831').toBeGreaterThan(977_831);
    const r = await run(w.home, judgeArgv(w), FAKE);
    expect(r.refusal).toBeNull();
    const j = json(join(w.out, 'quiz', 'judged.json'));
    expect((j.items as R[]).length, 'fixture: the judge has jobs').toBeGreaterThan(0);
    expect(j.counts.judged + j.counts.judge_failed, 'every job ran (fix round 1, review 4458 F7)').toBe((j.items as R[]).length);
    expect(j.spend, 'the judged file\'s spend is the whole ledger, step 0b included').toBe(D.spentSoFar(w.out));
    expect(sumOf(w.out, isJudge), 'the judge spent inside its cap').toBeLessThanOrEqual(4_984_852 - W49_ARMS);
  });

  it('a pilot that reaches its 1.0M stops at the pilot on its own word: no round starts, and no arm runs', async () => {
    const w = await week();
    failAll(w);
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word, 'fixture: the first pilot failed').toBe('pilot-failed');
    plantSpend(w.out, 'quiz/step0b/restricted.planted.r0/planted', QS.PILOT_ALLOWANCE as number - sumOf(w.out, isPilot));
    plantStep0b(w.home, w.mode);   // the re-pilot would pass if it ran
    setRelease(w.home, 'v9.9.9');
    const before = runs(w.home).length;
    const r = await run(w.home, w.argv(['--repilot']), FAKE);
    expect(r.refusal).toEqual({ word: 'pilot-allowance-exhausted', detail: `spent ${QS.PILOT_ALLOWANCE as number} of ${QS.PILOT_ALLOWANCE as number} on step 0b: the pilot's own allowance (the operator's ruling of 2026-11-30), apart from --budget` });
    expect(runs(w.home).length, 'nothing spawned').toBe(before);
    expect(D.readArmManifests(w.out, 'quiz'), 'no arm batch planned').toEqual([]);
    expect(questionRuns(w.home)).toEqual([]);
  });

  it('one pilot and a re-pilot\'s restricted half run inside both caps: the arms and the judge get the whole --budget, and the summary\'s spend is the whole ledger', async () => {
    // the arms' and the judge's need, measured on a scratch week of the same fixture
    const m = await week();
    expect((await run(m.home, m.argv(), FAKE)).refusal).toBeNull();
    expect((await run(m.home, judgeArgv(m), FAKE)).refusal).toBeNull();
    const need = sumOf(m.out, (n) => !isPilot(n));
    expect(need, 'fixture: the arms and the judge spend').toBeGreaterThan(0);
    const w = await week({ budget: String(need + 1) });
    failAll(w);
    expect((await run(w.home, w.argv(), FAKE)).refusal?.word, 'fixture: the first pilot failed').toBe('pilot-failed');
    for (const [name, t] of W49_STEP0B) plantSpend(w.out, name, t);
    plantStep0b(w.home, w.mode);
    setRelease(w.home, 'v9.9.9');
    expect((await run(w.home, w.argv(['--repilot']), FAKE)).refusal, 'the re-pilot passes and the arms run').toBeNull();
    const sum = json(join(w.out, 'quiz', 'arms-summary.json'));
    expect(sum).toMatchObject({ stop: null, budget: need + 1 });
    expect(sum.spend, 'the summary\'s spend is the whole ledger').toBe(D.spentSoFar(w.out));
    expect(sumOf(w.out, isPilot), 'step 0b inside its allowance').toBeLessThan(QS.PILOT_ALLOWANCE as number);
    expect(sumOf(w.out, isPilot), 'and past the week\'s --budget').toBeGreaterThan(need + 1);
    expect((await run(w.home, judgeArgv(w), FAKE)).refusal, 'the judge runs').toBeNull();
    expect(json(join(w.out, 'quiz', 'judged.json')).spend).toBe(D.spentSoFar(w.out));
  });

  // fix round 1, review 4458 F3: the allowance is the pilot's alone. A passed pilot whose rows have reached it (a soft stop's
  // overshoot) leaves the arms their whole --budget: they run, and the judge after them.
  it('a passed pilot whose rows reached the 1.0M leaves the arms their whole --budget: the arms run and the judge after them', async () => {
    const w = await week();
    let planted = false;
    const recheck = FAKE.recheck as (a: unknown, b: R[]) => Promise<Map<string, R>>;
    // the arms' preflight asks recheck after step 0b's result is written: the pilot's rows are taken to the allowance there
    const deps: R = { ...FAKE, recheck: async (rs: unknown, es: R[]): Promise<Map<string, R>> => {
      if (!planted && existsSync(join(w.out, 'quiz', 'step0b', `${w.mode}.json`))) {
        planted = true;
        expect(json(join(w.out, 'quiz', 'step0b', `${w.mode}.json`)), 'fixture: the pilot passed').toMatchObject({ passed: true });
        expect(questionRuns(w.home), 'fixture: before any arm run').toEqual([]);
        plantSpend(w.out, 'quiz/step0b/restricted.planted.r0/planted', QS.PILOT_ALLOWANCE as number - sumOf(w.out, isPilot));
      }
      return recheck(rs, es);
    } };
    const r = await run(w.home, w.argv(), deps);
    expect(planted, 'fixture: the row was planted').toBe(true);
    expect(sumOf(w.out, isPilot), 'the pilot\'s rows at the allowance').toBe(QS.PILOT_ALLOWANCE as number);
    expect(r.refusal, 'the arms are not stopped by the pilot\'s allowance').toBeNull();
    expect(json(join(w.out, 'quiz', 'arms-summary.json'))).toMatchObject({ stop: null });
    expect(questionRuns(w.home).length, 'the arms ran').toBeGreaterThan(0);
    expect((await run(w.home, judgeArgv(w), FAKE)).refusal, 'the judge runs').toBeNull();
  });
});
