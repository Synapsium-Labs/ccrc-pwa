// Collaboration 6.1 A, Task 2 (X6): the turn marker states `producedAt` on a CHILD's line, by the plan's four-step rule:
// Set (a done with no `tools`, or `tools > 0`, and a failed), Carry (a previous `v:1` line's own value, for any session id),
// State none (a fresh child, no previous line), Absent (a previous line that is not a readable `v:1` or carries no field).
// A non-child line never gains the field. Runs ccd/session-hook.sh for real in a fixture HOME with a recording `ccrc-api` stub;
// no live box, never the live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { readTurnMarkMeasured } from '../src/turnmark.js';
import { localIO } from '../src/io.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const UUID2 = '00000000-0000-4000-8000-000000000002';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';

let home: string;
const reg = (...p: string[]): string => path.join(home, '.cc-sessions', ...p);

function client(): void {
  fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), [
    '#!/bin/sh',
    '[ "$1 $2" = "sessions report" ] || exit 3',
    'cat >> "$HOME/reports.log"',
    'printf "{\\"ok\\":true}\\n"',
    'printf "http 200\\n" >&2',
    'exit 0',
  ].join('\n') + '\n', { mode: 0o755 });
}
beforeEach(() => {
  home = mkTmp('ccrc-hook-produced-at-');
  fs.mkdirSync(reg(), { recursive: true });
  fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  client();
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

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
const markerPath = (): string => reg(`${ID}.turn.json`);
const marker = (): Record<string, unknown> => JSON.parse(fs.readFileSync(markerPath(), 'utf8')) as Record<string, unknown>;
const keys = (): string[] => Object.keys(marker());
const readerOk = async (): Promise<boolean> => (await readTurnMarkMeasured(localIO, reg(), ID, UUID, { startedAt: 0 })).ok;

const TU = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tx = (): string => path.join(home, 'transcript.jsonl');
const transcript = (rows: object[]): void => { fs.writeFileSync(tx(), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); };
// A prompt row postdates every earlier Stop (#4359's X5: with no key, the read takes the previous line's `stopAt` as `$since`,
// and a prompt that does not postdate it is `start-not-in-tail`, which writes no counts).
const u = (n: number, content: unknown): object => ({ type: 'user', uuid: TU(n), timestamp: '2099-01-01T00:00:00.000Z', message: { role: 'user', content } });
const a = (n: number, content: unknown[]): object => ({ type: 'assistant', uuid: TU(n), message: { role: 'assistant', stop_reason: 'end_turn', content } });
const call = (id: string, command: string): object => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
const said = (t: string): object => ({ type: 'text', text: t });
const WORK = (): object[] => [u(1, 'the prompt'), a(2, [call('c1', 'npm test')]), a(4, [said('done')])];
const PLUMB = (): object[] => [u(1, 'the prompt'), a(2, [call('c1', '~/.local/bin/ccrc-api mail inbox')]), a(4, [said('read it')])];
const TEXT = (): object[] => [u(1, 'the prompt'), a(4, [said('only words')])];
const REPLY = (): object[] => [u(1, 'the prompt'), a(2, [
  call('c1', '~/.local/bin/ccrc-api mail fetch 12'),
  call('c2', '~/.local/bin/ccrc-api mail ack 12'),
  call('c3', "~/.local/bin/ccrc-api mail send --to coordinator --subject 're stall-check: working' --body-file - <<'EOF'\nworking\nEOF"),
]), a(4, [said('replied')])];
const stop = (extra: object = {}): object => ({ ...common, hook_event_name: 'Stop', transcript_path: tx(), stop_hook_active: false, ...extra });
const prompt = (): object => ({ ...common, hook_event_name: 'UserPromptSubmit', prompt: 'next' });
const child = (): void => { fs.writeFileSync(reg(`${ID}.child`), '11\n'); };
/** A previous marker line, written whole (a fixture: the hook's own writes are what the tests then read). */
const seed = (over: Record<string, unknown>, raw: string | null = null): void => {
  const line = raw ?? JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: 1_000, turnAt: 900, stopAt: 1_000,
    bg: -1, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: -1, failAts: [], ...over });
  fs.writeFileSync(markerPath(), line + '\n');
};
const SEEDED = 1_234_567;   // a work time an earlier line recorded

describe('X6: a child\'s turn marker states producedAt', () => {
  it('a fresh child\'s first line states none; a plumbing-only Stop then keeps none', async () => {
    child();
    run(prompt());
    expect(marker()).toMatchObject({ state: 'working', producedAt: 'none' });
    transcript(PLUMB());
    run(stop());
    expect(marker()).toMatchObject({ state: 'done', tools: 0, plumb: 1, producedAt: 'none' });
    expect(await readerOk()).toBe(true);
  });

  it('a work turn\'s Stop sets producedAt to its stopAt; a plumbing turn then keeps it while stopAt moves', () => {
    child();
    run(prompt());
    transcript(WORK());
    run(stop());
    const first = marker();
    expect(first).toMatchObject({ state: 'done', tools: 1, plumb: 0 });
    expect(first['producedAt']).toBe(first['stopAt']);
    expect(typeof first['producedAt']).toBe('number');
    run(prompt());
    transcript([...WORK(), u(5, 'again'), a(6, [call('c9', '~/.local/bin/ccrc-api mail inbox'), said('read')])]);
    run(stop());
    const second = marker();
    expect(second).toMatchObject({ state: 'done', tools: 0, plumb: 1 });
    expect(second['producedAt']).toBe(first['producedAt']);
    expect(Number(second['stopAt'])).toBeGreaterThanOrEqual(Number(first['stopAt']));
  });

  it('a reply turn (fetch, ack, a send whose subject is `re stall-check: working`) measures tools 0 and carries (C5)', () => {
    child();
    seed({ producedAt: SEEDED });
    transcript(REPLY());
    run(stop());
    expect(marker()['tools'], 'measured, not absent').toBe(0);
    expect(marker()['producedAt']).toBe(SEEDED);
  });

  it('a text-only turn keeps producedAt', () => {
    child();
    seed({ producedAt: SEEDED });
    transcript(TEXT());
    run(stop());
    expect(marker()).toMatchObject({ state: 'done', tools: 0, plumb: 0, producedAt: SEEDED });
  });

  it('a start-not-in-tail Stop (no counts) sets producedAt', () => {
    child();
    seed({ producedAt: SEEDED });
    transcript([a(2, [call('c1', 'npm test')]), a(4, [said('the tail of an older turn')])]);
    run(stop());
    expect(keys()).not.toContain('tools');
    expect(marker()['producedAt']).toBe(marker()['stopAt']);
    expect(marker()['producedAt']).not.toBe(SEEDED);
  });

  it('a done with no tools at all (the key-last shape) sets producedAt', () => {
    child();
    seed({ producedAt: 'none' });
    transcript([a(2, [call('c1', 'npm test')]), a(4, [said('no start in the window')])]);
    run(stop());
    expect(keys()).not.toContain('tools');
    expect(typeof marker()['producedAt']).toBe('number');
  });

  it('a toolsCut turn sets producedAt, and the done line\'s last three keys are tools, plumb, toolsCut', async () => {
    child();
    seed({ producedAt: SEEDED });
    const big = (i: number): object => call(`b${i}`, `~/.local/bin/ccrc-api mail list --to ${'a'.repeat(8000)}`);
    transcript([u(1, 'the prompt'), a(2, Array.from({ length: 6 }, (_, i) => big(i))), a(4, [said('done')])]);
    run(stop());
    expect(marker()).toMatchObject({ tools: 2, plumb: 4, toolsCut: true });
    expect(marker()['producedAt']).toBe(marker()['stopAt']);
    expect(keys().slice(-3)).toEqual(['tools', 'plumb', 'toolsCut']);
    expect(await readerOk()).toBe(true);
  });

  it('the done line\'s last two keys are still tools, plumb on a plain measured turn', () => {
    child();
    transcript(WORK());
    run(stop());
    expect(keys().slice(-2)).toEqual(['tools', 'plumb']);
    expect(keys().indexOf('producedAt')).toBeLessThan(keys().indexOf('tools'));
  });

  it('a StopFailure sets producedAt to its stopAt', () => {
    child();
    seed({ producedAt: SEEDED });
    run({ ...common, hook_event_name: 'StopFailure', error: 'server_error' });
    expect(marker()).toMatchObject({ state: 'failed' });
    expect(marker()['producedAt']).toBe(marker()['stopAt']);
    expect(marker()['producedAt']).not.toBe(SEEDED);
  });

  it('working, restart, loop, loop-reset and clear carry it', () => {
    child();
    seed({ producedAt: SEEDED });
    run(prompt());
    expect(marker()).toMatchObject({ state: 'working', producedAt: SEEDED });
    run({ ...common, hook_event_name: 'SessionStart', source: 'startup' });
    expect(marker()['producedAt']).toBe(SEEDED);
    const deny = { ...common, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'toolu_01',
      tool_input: { description: 'x', prompt: 'p', model: 'fable' } };
    run(deny);
    expect(marker()['loop'], 'the loop folded').toBeDefined();
    expect(marker()['producedAt']).toBe(SEEDED);
    run({ ...common, hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_use_id: 'toolu_01', tool_input: {}, tool_response: {} });
    expect(marker()['loop'], 'the loop reset').toBeUndefined();
    expect(marker()['producedAt']).toBe(SEEDED);
    run({ ...common, hook_event_name: 'SessionStart', source: 'clear' });
    expect(marker()['producedAt']).toBe(SEEDED);
  });

  it('a line written by a new session id over the old one carries it', () => {
    child();
    seed({ producedAt: SEEDED });
    run({ ...common, session_id: UUID2, hook_event_name: 'UserPromptSubmit', prompt: 'p' }, { CLAUDE_CODE_SESSION_ID: UUID2 });
    expect(marker()).toMatchObject({ sessionId: UUID2, producedAt: SEEDED });
    seed({ producedAt: 'none' });
    run({ ...common, session_id: UUID2, hook_event_name: 'UserPromptSubmit', prompt: 'p' }, { CLAUDE_CODE_SESSION_ID: UUID2 });
    expect(marker()['producedAt']).toBe('none');
  });

  // F3 (review 5125, narrowed by review 5134 F3 and F5): an interrupt fires no Stop and the hook cannot see its moment, so the
  // server sees it only while the marker still shows the old `working` line. A `working` over a same-session `working` (only a
  // prompt submit can write one: a tool event leaves a working line alone) restarts the clock at that prompt's start. That
  // time is no output (the prompt is usually a mail nudge); within one session an interrupt restarts the clock at most once
  // this way, in the safe direction. A restart line over the interrupted turn carries the older value (no case here claims
  // the start never falls back across one).
  describe('an interrupted turn: a working line over a same-session working line', () => {
    it('sets producedAt to the new turn\'s start: the interrupt restarts the clock once, at the next prompt', () => {
      child();
      seed({ state: 'working', event: 'UserPromptSubmit', turnAt: 800, stopAt: 700, producedAt: SEEDED });
      run(prompt());
      const m = marker();
      expect(m).toMatchObject({ state: 'working' });
      expect(m['producedAt'], 'the new turn\'s own start').toBe(m['turnAt']);
      expect(m['producedAt']).not.toBe(SEEDED);
      expect(Number(m['producedAt'])).toBeGreaterThan(SEEDED);
    });
    it('a fresh child that was interrupted before any work goes from none to the new turn\'s start', () => {
      child();
      seed({ state: 'working', event: 'UserPromptSubmit', turnAt: 800, stopAt: null, producedAt: 'none' });
      run(prompt());
      expect(marker()['producedAt']).toBe(marker()['turnAt']);
    });
    it('a working line over a done line still carries', () => {
      child();
      seed({ state: 'done', producedAt: SEEDED });
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working', producedAt: SEEDED });
    });
    it('a working line over a failed line still carries', () => {
      child();
      seed({ state: 'failed', err: 'server_error', producedAt: SEEDED });
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working', producedAt: SEEDED });
    });
    it('a working line over another session\'s working line still carries (only a same-session working is an interrupt)', () => {
      child();
      seed({ state: 'working', sessionId: UUID2, producedAt: SEEDED });
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working', sessionId: UUID, producedAt: SEEDED });
    });
    it('a tool event over the working line writes nothing, so the interrupted turn\'s line is the one the server sees', () => {
      child();
      seed({ state: 'working', event: 'UserPromptSubmit', turnAt: 800, producedAt: SEEDED });
      const before = fs.readFileSync(markerPath(), 'utf8');
      run({ ...common, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'toolu_02', tool_input: { command: 'ls' } });
      expect(fs.readFileSync(markerPath(), 'utf8')).toBe(before);
    });
    it('a plain row\'s working-over-working line gains no producedAt', () => {
      seed({ state: 'working', event: 'UserPromptSubmit', turnAt: 800 });
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working' });
      expect(keys()).not.toContain('producedAt');
    });
  });

  // F15 (review 5125): `none` is a MEASURED "no work yet", so it is written only when the marker file is ABSENT. A file that
  // exists but cannot be read (or is empty) reads as an empty previous line, and that is not a measurement.
  describe('a marker file that exists but states nothing is never written over with none', () => {
    it('a missing file on a child states none', () => {
      child();
      run(prompt());
      expect(marker()['producedAt']).toBe('none');
    });
    it.skipIf(process.getuid?.() === 0)('an unreadable file (mode 000) on a child states no producedAt', () => {
      child();
      seed({ producedAt: SEEDED });
      fs.chmodSync(markerPath(), 0o000);
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working' });
      expect(keys()).not.toContain('producedAt');
    });
    it('an empty file on a child states no producedAt', () => {
      child();
      fs.writeFileSync(markerPath(), '');
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working' });
      expect(keys()).not.toContain('producedAt');
    });
    // review 5134 R5: a dangling link is not an absent file (`! -L`), so it is no measurement of "no work yet" either
    it('a dangling link in the marker\'s place on a child states no producedAt', () => {
      child();
      fs.symlinkSync(reg('nowhere.json'), markerPath());
      run(prompt());
      expect(marker()).toMatchObject({ state: 'working' });
      expect(keys()).not.toContain('producedAt');
    });
  });

  describe('a previous line that states nothing', () => {
    const cases: Array<[string, () => void]> = [
      ['does not parse', () => seed({}, 'not json at all')],
      ['is not v:1', () => seed({ v: 2, producedAt: SEEDED })],
      ['is v:1 with no producedAt (an older hook\'s)', () => seed({})],
    ];
    for (const [name, make] of cases) {
      it(`${name}: a plumbing-only Stop gets no field, and a work Stop gets its stopAt`, () => {
        child();
        make();
        transcript(PLUMB());
        run(stop());
        expect(keys()).not.toContain('producedAt');
        make();
        fs.rmSync(reg(`${ID}.turnendkey`), { force: true });
        transcript(WORK());
        run(stop());
        expect(marker()['producedAt']).toBe(marker()['stopAt']);
      });
    }
  });

  it('every line stays under the reader\'s 4096 bytes and reads ok', async () => {
    child();
    run(prompt());
    transcript(WORK());
    run(stop());
    expect(fs.readFileSync(markerPath(), 'utf8').length).toBeLessThan(4096);
    expect(await readerOk()).toBe(true);
  });

  describe('a plain row (no .child): every line is main\'s, with no producedAt', () => {
    it('a prompt, a work Stop, a plumbing Stop, a StopFailure, a clear and a seeded line never gain the field', () => {
      const seen: string[] = [];
      run(prompt()); seen.push(JSON.stringify(marker()));
      transcript(WORK()); run(stop()); seen.push(JSON.stringify(marker()));
      transcript(PLUMB()); run(stop()); seen.push(JSON.stringify(marker()));
      run({ ...common, hook_event_name: 'StopFailure', error: 'server_error' }); seen.push(JSON.stringify(marker()));
      run({ ...common, hook_event_name: 'SessionStart', source: 'clear' }); seen.push(JSON.stringify(marker()));
      seed({}); run(prompt()); seen.push(JSON.stringify(marker()));
      for (const s of seen) expect(s).not.toContain('producedAt');
      expect(JSON.parse(seen[1]!)).not.toHaveProperty('tools');   // a plain row writes no counts either
    });
    it('a plain row never carries producedAt: a seeded value is dropped by the next Stop, not kept and not set', () => {
      seed({ producedAt: SEEDED });
      transcript(WORK());
      run(stop());
      expect(marker()['producedAt'], 'the field is absent on a plain row').toBeUndefined();
      expect(keys()).not.toContain('producedAt');
    });
    it('a `.child` that is a SYMLINK is not a child row: no producedAt is written (the hook tests -f and ! -L)', () => {
      fs.writeFileSync(reg('child-target'), '11\n');
      fs.symlinkSync(reg('child-target'), reg(`${ID}.child`));
      run(prompt());   // a real child's first line would state none
      expect(marker()).toMatchObject({ state: 'working' });
      expect(keys()).not.toContain('producedAt');
      transcript(WORK());
      run(stop());   // a real child's work Stop would set it
      expect(marker()).toMatchObject({ state: 'done' });
      expect(keys()).not.toContain('producedAt');
    });
  });

  // The cost: one more builtin file test and some jq text, no fork. Perf job only (D-6929).
  for (const row of ['child', 'plain'] as const) {
    it.runIf(process.env['CCRC_PERF'] === '1')(`p95 of 40 Stops on a ${row} row (CCRC_PERF=1 only; reports p95 ms)`, () => {
      if (row === 'child') child();
      transcript(WORK());
      run(stop());   // a warm-up, discarded
      const times: number[] = [];
      for (let i = 0; i < 40; i++) {
        const t0 = Date.now();
        run(stop());
        times.push(Date.now() - t0);
      }
      times.sort((x, y) => x - y);
      console.log(`produced-at perf (${row}): median ${times[20]} ms, p95 ${times[37]} ms`);
      expect(times[37]).toBeLessThan(1000);
    }, 120_000);
  }
});

// The seam with the turn-end wave (its review 5076 F4): the hook's turn-end read (`_hook_turn_end_read`) sets the shell word
// `tet_word` before the done line, and `nothing` (a repeated or early Stop with nothing after its key) writes no counts. Such
// a Stop is not an unmeasured turn, so it CARRIES producedAt; `start-not-in-tail` (also no counts) still SETS it (D-9384).
// The first block runs the marker program by itself, cut from the hook's own text, to pin its three words; the second runs
// the real hook, so the `--arg tword` wiring in `_hook_turn_mark` is pinned too (review 5125 F7).
describe('the turn-end seam: a done with no counts whose read answered nothing carries producedAt', () => {
  const src = fs.readFileSync(HOOK, 'utf8');
  const program = src.slice(src.indexOf("TURN_MARK_PROGRAM='") + "TURN_MARK_PROGRAM='".length, src.indexOf("'\n_hook_turn_mark()"));
  const prev = JSON.stringify({ v: 1, sessionId: UUID, state: 'done', at: 100, stopAt: 100, producedAt: 50 });
  const mark = (tword: string): Record<string, unknown> => {
    const r = spawnSyncGroup('jq', ['-cn', '--arg', 'prev', prev, '--arg', 'kind', 'done', '--arg', 'sid', UUID, '--arg', 'ev', 'Stop',
      '--argjson', 'at', '200', '--argjson', 'bg', '0', '--argjson', 'crons', '-1', '--arg', 'bgk', '', '--arg', 'bgi', '',
      '--arg', 'err', '', '--arg', 'lfp', '', '--arg', 'ltool', '', '--arg', 'tools', '', '--arg', 'plumb', '', '--arg', 'cut', '',
      '--arg', 'child', '1', '--arg', 'tword', tword, program], { encoding: 'utf8', timeout: 30_000 });
    expect(r.status, String(r.stderr)).toBe(0);
    return JSON.parse(String(r.stdout)) as Record<string, unknown>;
  };
  it('the program was found in the hook', () => { expect(program).toContain('$tword'); });
  it('nothing: carries the previous producedAt', () => { expect(mark('nothing')['producedAt']).toBe(50); });
  it('start-not-in-tail: sets it to the stop time', () => { expect(mark('start-not-in-tail')['producedAt']).toBe(200); });
  it('no word (an older turn-end read, or none ran): sets it, the safe direction', () => { expect(mark('')['producedAt']).toBe(200); });
});

describe('the turn-end seam through the real hook: a repeated child Stop carries producedAt (review 5125 F7)', () => {
  it('a second Stop with nothing after the key keeps the first Stop\'s producedAt, and its stopAt moves', () => {
    child();
    run(prompt());
    transcript(WORK());
    run(stop());
    const first = marker();
    expect(first).toMatchObject({ state: 'done', tools: 1 });
    expect(first['producedAt']).toBe(first['stopAt']);
    // The same transcript again: the key (the turn's last assistant row) now has nothing after it.
    run(stop());
    const second = marker();
    expect(second['state']).toBe('done');
    expect(keys(), 'a read that answered nothing writes no counts').not.toContain('tools');
    expect(Number(second['stopAt'])).toBeGreaterThan(Number(first['stopAt']));
    expect(second['producedAt'], 'carried, not the new stop time').toBe(first['producedAt']);
    expect(second['producedAt']).not.toBe(second['stopAt']);
  });
});
