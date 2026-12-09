// The session hook's researcher arm (Overlord W2r PR 2, Task 12; plan `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`).
// A research child is launched under the `researcher` launch profile (`CCRC_LAUNCH_PROFILE=researcher:<digest>`) and must
// read nothing the hook would otherwise print into its context: no card, no anchor, no delta and no roster card. The arm
// silences the prints at the hook's four print sites (the start's emit, the delta's read, the roster wake and the owed
// anchor) and nothing else: the hookstate is still written. A start prints a bare `{}`, an envelope with no context, so the
// hook's own success is still recorded in the transcript (the start-loads reader's `hooks` kind; measured in Task 14).
//
// Each case has a control: the same fixture for a session with no launch profile prints the thing the researcher must not.
// Runs ccd/session-hook.sh for real inside a fixture HOME with a stub `ccrc-api`. No live box, no live server, never the
// live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';
import { renderMailNudge } from '../src/coord/envelope.js';
import { IDLE_COMPACT_NOTICE_PREFIXES } from '../../shared/api.js';
import { RUNS_ROSTER_CARD_FIELD } from '../../shared/lane-arm.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const HASH = 'ab'.repeat(32);
const RESEARCHER = `researcher:${'cd'.repeat(32)}`;
const LINE = 'ccrc-delta: term 2 · generation 5 · card 0123456789ab · 1 runs · 0 open items and asks · 0 outstanding mail · 0 notes';
const ANCHOR = "ccrc-anchor: term 2 · generation 5 · card 0123456789ab\nYour card is the server's record of what stands. Read it now with `ccrc-api card`, before anything else.";

let home: string;
const reg = (...p: string[]): string => path.join(home, '.cc-sessions', ...p);
const hookstate = (): string => reg(`${ID}.hookstate.json`);
beforeEach(() => {
  home = mkTmp('ccrc-hook-researcher-');
  fs.mkdirSync(reg('.door', ID), { recursive: true, mode: 0o700 });
  fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, '.local', 'bin'), { recursive: true });
  fs.mkdirSync(path.join(home, 'work'), { recursive: true });
  fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  // The client: `card` answers from a stub file named by its form, `runs list` from runs.json, anything else nothing.
  fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), [
    '#!/bin/sh',
    '[ "$1" = card ] && [ -f "$HOME/stub-$4" ] && { cat "$HOME/stub-$4"; exit 0; }',
    '[ "$1 $2" = "runs list" ] && [ -f "$HOME/runs.json" ] && { cat "$HOME/runs.json"; echo "http 200" >&2; exit 0; }',
    'exit 3',
  ].join('\n') + '\n', { mode: 0o755 });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const transcript = (): string => path.join(home, 'cfg', `${UUID}.jsonl`);
const start = (source: string): object => ({
  session_id: UUID, transcript_path: transcript(), cwd: path.join(home, 'work'), hook_event_name: 'SessionStart', source,
});
const prompt = (said = 'carry on'): object => ({
  session_id: UUID, transcript_path: transcript(), cwd: path.join(home, 'work'), hook_event_name: 'UserPromptSubmit', prompt: said,
});
/** The hook's stdout, its exit 0 asserted. `profile` is the launch profile word, `door` puts the spawn's hash in. */
const run = (payload: object, o: { profile?: string; door?: boolean } = {}): string => {
  const r = spawnSyncGroup('bash', [HOOK], {
    input: JSON.stringify(payload), encoding: 'utf8', timeout: 20_000,
    env: {
      ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
      TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
      ...(o.door === true ? { CCRC_DOOR_NONCE_SHA256: HASH } : {}),
      ...(o.profile === undefined ? {} : { CCRC_LAUNCH_PROFILE: o.profile }),
    },
  });
  expect(r.error, 'the spawn itself did not fail').toBeUndefined();
  expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
  return String(r.stdout);
};
/** Every context the stdout's envelopes carry, joined; '' when none does. */
const contextOf = (stdout: string): string => stdout.split('\n').filter((l) => l.length > 0)
  .map((l) => (JSON.parse(l) as { hookSpecificOutput?: { additionalContext?: string } }).hookSpecificOutput?.additionalContext ?? '')
  .join('\n');

describe('the start: a researcher prints an envelope with no context, on every source', () => {
  for (const source of ['startup', 'resume', 'clear', 'compact']) {
    it(`${source}: the control prints a card; the researcher prints {} and still writes its state`, () => {
      expect(contextOf(run(start(source))), 'the control: a session with no launch profile is given its card').toMatch(/ccrc-/);
      fs.writeFileSync(path.join(home, 'stub-start'), JSON.stringify({ ok: true, part: 'anchor', form: 'start', hash: '0'.repeat(64), text: ANCHOR }));
      expect(contextOf(run(start(source))), 'the control with the door answering: the anchor').toContain('ccrc-anchor: ');
      fs.rmSync(hookstate(), { force: true });
      const out = run(start(source), { profile: RESEARCHER });
      expect(out.trim(), 'one envelope, carrying no context').toBe('{}');
      // A compact start writes no hookstate by design (D-306); every other source does.
      if (source !== 'compact') expect(fs.existsSync(hookstate()), 'the hookstate is still written').toBe(true);
    });
  }
});

describe('the prompt: a researcher reads no delta', () => {
  it('with a fresh delta cache and the door hash set, the control prints the delta; the researcher prints nothing', () => {
    const at = Date.now();
    fs.writeFileSync(reg('.door', ID, 'delta'), `v=1 at=${at} until=${at + 180_000}\n${LINE}`, { mode: 0o600 });
    expect(contextOf(run(prompt(), { door: true }))).toBe(LINE);
    fs.rmSync(hookstate(), { force: true });
    expect(run(prompt(), { door: true, profile: RESEARCHER })).toBe('');
    expect((JSON.parse(fs.readFileSync(hookstate(), 'utf8')) as { state?: string }).state, 'the hookstate is still written').toBe('working');
  });
});

describe('the roster wake: a researcher is given no roster card', () => {
  it('a mail nudge after an idle compaction: the control prints the roster card; the researcher prints nothing', () => {
    fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const now = Date.now();
    fs.writeFileSync(path.join(home, 'runs.json'), JSON.stringify({
      runs: [{ id: 41, program: 'prog-a', programTitle: 'Programme A', wave: 1, waveOf: 3, project: 'project-a', sessionId: 'worker-a',
        state: 'working', claimedBy: ID, openedAt: now - 3_600_000, dispatchedAt: now - 3_600_000, unreadMail: 0,
        health: { mailOutstanding: 0, mailParked: 0 } }],
      [RUNS_ROSTER_CARD_FIELD]: 'live',
    }));
    const rows = [
      { type: 'assistant', uuid: 'a1', message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } },
      { type: 'system', subtype: 'stop_hook_summary' },
      { type: 'system', subtype: 'compact_boundary', uuid: 'b1', timestamp: new Date(now - 60_000).toISOString(), compactMetadata: { trigger: 'auto' } },
      { type: 'user', isCompactSummary: true, message: { role: 'user', content: 'the summary' } },
      { type: 'system', subtype: 'informational', content: `${IDLE_COMPACT_NOTICE_PREFIXES[0]} to save tokens` },
    ];
    fs.mkdirSync(path.dirname(transcript()), { recursive: true });
    fs.writeFileSync(transcript(), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    expect(contextOf(run(prompt(renderMailNudge(ID))))).toMatch(/^ccrc-roster: /);
    fs.rmSync(hookstate(), { force: true });
    expect(run(prompt(renderMailNudge(ID)), { profile: RESEARCHER })).toBe('');
    expect(fs.existsSync(hookstate()), 'the hookstate is still written').toBe(true);
  });
});

describe('the owed anchor: a researcher is given no anchor on a prompt', () => {
  it('with the anchor owed and the door answering text, the control prints it; the researcher prints nothing', () => {
    fs.writeFileSync(path.join(home, 'stub-prompt'), JSON.stringify({ ok: true, part: 'anchor', form: 'prompt', hash: '0'.repeat(64), text: ANCHOR }));
    fs.writeFileSync(reg(`${ID}.anchor-owed`), '0\n');
    expect(contextOf(run(prompt()))).toBe(ANCHOR);
    fs.writeFileSync(reg(`${ID}.anchor-owed`), '0\n');
    fs.rmSync(hookstate(), { force: true });
    expect(run(prompt(), { profile: RESEARCHER })).toBe('');
    expect(fs.existsSync(hookstate()), 'the hookstate is still written').toBe(true);
  });
});
