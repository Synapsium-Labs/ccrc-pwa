// `turn_reply` (ccd/lib/transcript.jq; Overlord W1 chat, PR B, plan w1-chat.md Task 5 step 1): the reply of the turn a
// transcript tail window ends in. The session hook's `Stop` arm runs it over the last REPLY_READ_MAX_BYTES of the
// transcript (`tail -c` into `jq -Rsc`, the shape below) and reports `{entryUuid, text}`, or nothing.
//
// The rule, in the cases: the window's first line may be cut, so a line that does not parse is stepped over; the turn is
// everything after the newest top-level main-thread user row that is a real prompt (the module's own `prompt`, shared with the
// continuation reader: not a tool result, not meta, not a compact summary, not a slash command's echo); the reply is the
// text blocks of the main-thread assistant rows after it, in order, joined by one blank line; thinking, tool input and tool
// output are never in it; `entryUuid` is the LAST main-thread assistant row's uuid; a turn with no text, and a window that
// holds no prompt (so its text may belong to an earlier turn), answer nothing.
//
// Fixture transcripts are written under the run's temp root; the module is run on every jq this machine has (the list the
// continuation parity test uses, and `CCRC_TEST_JQ`). No live box, no live HOME.
import { describe, it, expect } from 'vitest';
import { accessSync, constants, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { mkTmp } from './tmpHelpers.js';
import { REPLY_ANSWERS_MAX, REPLY_CARRIES_MAX, REPLY_READ_MAX_BYTES, replyTurnOpens } from '../../shared/operatorMessages.js';
import type { ChatEvent } from '../../shared/api.js';
import type { ChatEntry } from '../../shared/overlordChat.js';
import { renderOperatorMessageNudge as nudgeLine } from '../src/coord/envelope.js';
import { parseTranscriptLine } from '../src/transcript/parse.js';
import { REPLY_TURN_OPENS_TABLE } from './sim/replySets.js';
import { TURN_END_TEXT_MAX_BYTES } from '../../shared/continuity-reports.js';

// A mutation run (collaboration G) points this at a mutated copy of the whole `ccd/` directory in its own temp root; nothing else sets it.
const LIB = process.env['COLLAB_G_CCD_UNDER_TEST'] ? path.join(process.env['COLLAB_G_CCD_UNDER_TEST'], 'lib') : path.resolve(__dirname, '../../ccd/lib');
const ROOT = path.resolve(__dirname, '../..');
/** The console's own builder and merge, loaded by path (the `w7-compaction-parity.test.ts` precedent: the server does not depend
 *  on the PWA), typed here only as far as this file reads them. */
type LiveRow = { kind: string; item?: { kind: string; event?: { kind: string; text?: string } } };
const consoleModules = async (): Promise<{
  buildChatItems: (events: ChatEvent[], pending: never[]) => unknown[];
  mergeLive: (thread: readonly ChatEntry[], live: readonly unknown[]) => readonly LiveRow[];
}> => ({
  ...(await import(path.join(ROOT, 'pwa/src/session/chatItems.ts')) as { buildChatItems: (events: ChatEvent[], pending: never[]) => unknown[] }),
  ...(await import(path.join(ROOT, 'pwa/src/overlord/chatWords.ts')) as { mergeLive: (thread: readonly ChatEntry[], live: readonly unknown[]) => readonly LiveRow[] }),
});
const PROG = 'include "transcript"; turn_reply(.; $k)';
const dir = mkTmp('ccd-turn-reply-');

const BASH = spawnSync('sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
function jqBinaries(): string[] {
  const onPath = spawnSync('sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim();
  const listed = (process.env.CCRC_TEST_JQ ?? '').split(':').filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of [onPath, '/usr/bin/jq', '/usr/local/bin/jq', '/opt/homebrew/bin/jq', ...listed]) {
    if (c === '' || !existsSync(c)) continue;
    try { accessSync(c, constants.X_OK); } catch { continue; }
    const real = realpathSync(c);
    if (seen.has(real)) continue;
    seen.add(real);
    out.push(c);
  }
  return out;
}

type Rec = Record<string, unknown>;
const U = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = (n: number, content: unknown, extra: Rec = {}): Rec => ({ type: 'user', uuid: U(n), message: { role: 'user', content }, ...extra });
const asst = (n: number, content: unknown, extra: Rec = {}): Rec =>
  ({ type: 'assistant', uuid: U(n), message: { role: 'assistant', stop_reason: 'end_turn', content }, ...extra });
const text = (t: string): Rec => ({ type: 'text', text: t });
const toolUse = (id: string, input: Rec): Rec => ({ type: 'tool_use', id, name: 'Bash', input });
const toolResult = (n: number, id: string, out: string): Rec =>
  user(n, [{ type: 'tool_result', tool_use_id: id, content: out }]);
/** A message Claude Code absorbed mid-turn, as it writes one (server/src/transcript/parse.ts#absorbedPrompt): an `attachment` row of
 *  type `queued_command`, and no user row at all. `over` replaces members of the attachment. */
const absorbed = (n: number, prompt: unknown, over: Rec = {}): Rec => ({
  type: 'attachment', uuid: U(n), timestamp: '2026-11-28T10:00:00.000Z',
  attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: 'human' }, ...over },
});
const jsonl = (rows: Array<Rec | string>): string => rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';

let seq = 0;
/** `tail -c <bytes>` of the transcript into `jq -Rsc`, the hook's own shape, with the previously reported reply's key (`''`:
 *  none kept); the answer's lines, parsed. */
function reply(jq: string, transcript: string, bytes = REPLY_READ_MAX_BYTES, key = ''): Array<{ entryUuid: string; text: string }> {
  const f = path.join(dir, `t${seq++}.jsonl`);
  writeFileSync(f, transcript, 'utf8');
  const r = spawnSyncGroup(BASH, ['-c', 'tail -c "$3" -- "$2" | "$1" -L "$L" -Rsc --arg k "$4" "$P"', '_', jq, f, String(bytes), key],
    { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: PROG }, { systemd: true, tmux: true }) });
  expect(r.status, r.stderr).toBe(0);
  return String(r.stdout).split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as { entryUuid: string; text: string });
}

for (const jq of jqBinaries()) {
  const version = spawnSync(jq, ['--version'], { encoding: 'utf8' }).stdout.trim() || 'unknown';
  describe(`turn_reply on ${version} (${jq})`, () => {
    const one = (rows: Array<Rec | string>, bytes?: number, key = ''): { entryUuid: string; text: string } | undefined => {
      const got = reply(jq, jsonl(rows), bytes, key);
      expect(got.length, 'at most one answer').toBeLessThanOrEqual(1);
      return got[0];
    };

    /** `reply_report`'s answered ids over `rows`, after `key`: `{answers}`, with `answersCut` only when the list was cut. */
    const answered = (rows: Array<Rec | string>, key = ''): Rec | undefined => {
      const f = path.join(dir, `a${seq++}.jsonl`);
      writeFileSync(f, jsonl(rows), 'utf8');
      const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -Rsc --arg k "$3" --arg id i --argjson t 1 --argjson a 2 --argjson m 65536 "$P" < "$2"', '_', jq, f, key],
        { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: 'include "transcript"; reply_report(.; $k; $id; $t; $a; $m)' }, { systemd: true, tmux: true }) });
      expect(r.status, r.stderr).toBe(0);
      const line = String(r.stdout).trim();
      if (line === '') return undefined;
      const b = JSON.parse(line) as Rec;
      return { answers: b['answers'], ...('answersCut' in b ? { answersCut: b['answersCut'] } : {}) };
    };

    /** `reply_report`'s record-state fields over `rows`, after `key`: what opened the turn, the carried keys, and the doubt. */
    const opened = (rows: Array<Rec | string>, key = ''): Rec | undefined => {
      const f = path.join(dir, `o${seq++}.jsonl`);
      writeFileSync(f, jsonl(rows), 'utf8');
      const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -Rsc --arg k "$3" --arg id i --argjson t 1 --argjson a 2 --argjson m 65536 "$P" < "$2"', '_', jq, f, key],
        { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: 'include "transcript"; reply_report(.; $k; $id; $t; $a; $m)' }, { systemd: true, tmux: true }) });
      expect(r.status, r.stderr).toBe(0);
      const line = String(r.stdout).trim();
      if (line === '') return undefined;
      const b = JSON.parse(line) as Rec;
      return { opener: b['opener'], carries: b['carries'], cut: b['answersCut'] === true };
    };

    // WHAT OPENED THE TURN (chat B carries, rule 1): `prompt` only when the reported key was found and the turn's opening rows end
    // in a real prompt, with nothing before it but prompts, a compaction's rows, a command's echo or a leading tag other than a notice.
    describe('what opened the turn (chat B carries, rule 1)', () => {
      const notice = (n: number, id = 'toolu_x'): Rec => user(n, `<task-notification><task-id>b1</task-id><tool-use-id>${id}</tool-use-id><status>completed</status></task-notification>`);
      const KEY = asst(1, [text('the reply before')]);
      const END = asst(9, [text('this turn\'s reply')]);
      const opener = (rows: Rec[], key = U(1)): unknown => opened([KEY, ...rows, END], key)?.['opener'];
      it('a prompt after the reported key opens the turn', () => {
        expect(opener([user(2, nudgeLine(7))])).toBe('prompt');
        expect(opener([user(2, 'go')])).toBe('prompt');
      });
      it('a compaction\'s rows before the prompt (summary, caveat, command echo, local stdout) leave it a prompt turn', () => {
        expect(opener([user(2, 'the summary', { isCompactSummary: true }), user(3, '<local-command-caveat>c</local-command-caveat>', { isMeta: true }),
          user(4, '<command-name>/compact</command-name>'), user(5, '<local-command-stdout>ok</local-command-stdout>'), user(6, 'go')])).toBe('prompt');
      });
      it('a task notice, a typed command, a scheduled wake (a meta row with no tag) or an absorbed message opens no prompt turn', () => {
        expect(opener([notice(2)]), 'a notice').toBe('other');
        expect(opener([user(2, '<command-name>/status</command-name>'), user(3, '<local-command-stdout>ok</local-command-stdout>')]), 'a command').toBe('other');
        expect(opener([user(2, 'wake: check the run', { isMeta: true })]), 'a wake').toBe('other');
        expect(opener([absorbed(2, nudgeLine(7))]), 'an absorbed message alone').toBe('other');
      });
      it('a notice, a wake or an absorbed row before a prompt makes the turn no prompt turn: the prompt did not open it alone', () => {
        expect(opener([notice(2), user(3, 'go')])).toBe('other');
        expect(opener([user(2, 'wake: check the run', { isMeta: true }), user(3, 'go')])).toBe('other');
        expect(opener([absorbed(2, nudgeLine(7)), user(3, 'go')])).toBe('other');
      });
      it('a prompt taken in mid-turn, after the turn\'s first assistant row, does not make a notice turn a prompt turn', () => {
        expect(opener([notice(2), asst(3, [text('working')]), user(4, 'go')])).toBe('other');
      });
      it('no reported key (a session\'s first reply), or a key the window does not hold, is no prompt turn: the turn\'s bounds are not proven', () => {
        expect(opener([user(2, 'go')], '')).toBe('other');
        expect(opener([user(2, 'go')], U(77))).toBe('other');
      });
    });

    // THE LAUNCHING TURN (shape B, the coordinator's ruling): each task notice in the turn names its tool call; when that call stands
    // before the turn's start, the key of the reply of the turn that launched it is carried; when it cannot be tied, the doubt.
    describe('the launching turn a notice carries (shape B)', () => {
      const notice = (n: number, id: string | null, tail = ''): Rec => user(n, `<task-notification><task-id>b1</task-id>${id === null ? '' : `<tool-use-id>${id}</tool-use-id>`}<status>completed</status>${tail}</task-notification>`);
      const noticeQ = (n: number, id: string): Rec => absorbed(n, `<task-notification><task-id>b1</task-id><tool-use-id>${id}</tool-use-id></task-notification>`, { commandMode: 'task-notification' });
      const step = (n: number, content: unknown): Rec => ({ type: 'assistant', uuid: U(n), message: { role: 'assistant', stop_reason: 'tool_use', content } });
      // Turn 1: a prompt, a background launch, its result, and the turn's text over two rows of one message; its key is U(5).
      const TURN1 = [user(1, 'go'), step(2, [toolUse('toolu_1', { command: 'sleep 9' })]), toolResult(3, 'toolu_1', 'started'),
        asst(4, [text('started it')]), asst(5, [text('more')])];
      const END = asst(9, [text('the task finished')]);
      it('a notice opening the turn, for a task an earlier turn launched, carries that turn\'s key: the last row of its end_turn message', () => {
        expect(opened([...TURN1, notice(6, 'toolu_1'), END], U(5))).toEqual({ opener: 'other', carries: [U(5)], cut: false });
      });
      it('a notice absorbed in a prompt turn, for an earlier turn\'s task, carries it too (the absorbed shape)', () => {
        expect(opened([...TURN1, user(6, 'next'), step(7, [toolUse('toolu_2', { command: 'ls' })]), toolResult(8, 'toolu_2', 'x'),
          noticeQ(10, 'toolu_1'), END], U(5))).toEqual({ opener: 'prompt', carries: [U(5)], cut: false });
      });
      it('a notice for a task this turn launched carries nothing and raises no doubt: it is the turn\'s own work', () => {
        expect(opened([...TURN1, user(6, 'next'), step(7, [toolUse('toolu_2', { command: 'sleep 1' })]), toolResult(8, 'toolu_2', 'started'),
          noticeQ(10, 'toolu_2'), END], U(5))).toEqual({ opener: 'prompt', carries: [], cut: false });
      });
      it('two notices of one launch carry its key once; notices of two launches carry both keys', () => {
        const turn2 = [user(6, 'more'), step(7, [toolUse('toolu_3', { command: 'sleep 9' })]), toolResult(8, 'toolu_3', 'started'), asst(11, [text('ok')])];
        expect(opened([...TURN1, notice(12, 'toolu_1'), notice(13, 'toolu_1'), END], U(5))?.['carries']).toEqual([U(5)]);
        expect(opened([...TURN1, ...turn2, notice(12, 'toolu_1'), notice(13, 'toolu_3'), END], U(11))?.['carries']).toEqual([U(5), U(11)].sort());
      });
      it('a notice that names no tool call, or one the window does not hold, sends the doubt: the reply is off the record', () => {
        expect(opened([...TURN1, notice(6, null), END], U(5))).toEqual({ opener: 'other', carries: [], cut: true });
        expect(opened([...TURN1, notice(6, 'toolu_gone'), END], U(5))).toEqual({ opener: 'other', carries: [], cut: true });
      });
      it('a tool call id written in the notice\'s summary or result is not its tool call: only the head before them is read', () => {
        expect(opened([...TURN1, notice(6, null, '<summary>see <tool-use-id>toolu_1</tool-use-id></summary>'), END], U(5))).toEqual({ opener: 'other', carries: [], cut: true });
        expect(opened([...TURN1, notice(6, null, '<result><tool-use-id>toolu_1</tool-use-id></result>'), END], U(5))).toEqual({ opener: 'other', carries: [], cut: true });
      });
      it('a launching turn with no end_turn before this turn\'s start sends the doubt', () => {
        const open1 = [user(1, 'go'), step(2, [toolUse('toolu_1', { command: 'sleep 9' })]), toolResult(3, 'toolu_1', 'started'), step(4, [toolUse('toolu_9', { command: 'x' })])];
        expect(opened([...open1, notice(6, 'toolu_1'), END], U(4))).toEqual({ opener: 'other', carries: [], cut: true });
      });
      // Review 4320 D1 (call 2226): the walk from the launch stops at the launching turn's own end. A terminal stop reason other than
      // end_turn, or a prompt row, before the first end_turn means that end_turn is a LATER turn's: no end, so the doubt.
      it('a launching turn that ended on another stop reason, or a prompt row before the first end_turn, sends the doubt: never a later turn\'s key', () => {
        const cut = (n: number): Rec => ({ type: 'assistant', uuid: U(n), message: { role: 'assistant', stop_reason: 'max_tokens', content: [text('cut off')] } });
        const later = [user(5, 'next'), asst(6, [text('a later turn')])];
        // The later turn opens with a scheduled wake (no prompt), so only the stop reason ends the walk.
        const woken = [user(5, 'wake: check the run', { isMeta: true }), asst(6, [text('a later turn')])];
        expect(opened([user(1, 'go'), step(2, [toolUse('toolu_1', { command: 'sleep 9' })]), toolResult(3, 'toolu_1', 'started'), cut(4),
          ...woken, notice(7, 'toolu_1'), END], U(6)), 'a max-tokens ending').toEqual({ opener: 'other', carries: [], cut: true });
        expect(opened([user(1, 'go'), step(2, [toolUse('toolu_1', { command: 'sleep 9' })]), toolResult(3, 'toolu_1', 'started'),
          ...later, notice(7, 'toolu_1'), END], U(6)), 'a prompt row before any end').toEqual({ opener: 'other', carries: [], cut: true });
      });
      // Review 4320 K2: the launching turn's last row must bear a transcript uuid; any other key sends the doubt.
      it('a launching turn whose last row bears no uuid sends the doubt', () => {
        const bare = { type: 'assistant', uuid: 'not-a-uuid', message: { role: 'assistant', stop_reason: 'end_turn', content: [text('more')] } };
        expect(opened([user(1, 'go'), step(2, [toolUse('toolu_1', { command: 'sleep 9' })]), toolResult(3, 'toolu_1', 'started'),
          asst(4, [text('started it')]), bare, user(6, 'more'), asst(7, [text('ok')]), notice(8, 'toolu_1'), END], U(7)))
          .toEqual({ opener: 'other', carries: [], cut: true });
      });
      it('a tool result row holding notice-shaped text is no notice and carries nothing', () => {
        expect(opened([...TURN1, user(6, 'go'), step(7, [toolUse('toolu_r', { command: 'cat' })]),
          toolResult(8, 'toolu_r', '<task-notification><tool-use-id>toolu_gone</tool-use-id></task-notification>'), END], U(5)))
          .toEqual({ opener: 'prompt', carries: [], cut: false });
      });
      // Ruling 2161, points 11 and 12: past the bound the reply sends the doubt and NO keys, never a truncated list. `count` earlier
      // turns each launch one task; this turn opens with one notice for each, and the reported key is the last launching turn's.
      const launches = (count: number): { rows: Rec[]; keys: string[]; key: string } => {
        const rows: Rec[] = [];
        const keys: string[] = [];
        for (let k = 0; k < count; k++) {
          const b = 100 + k * 4;
          rows.push(user(b, 'go'), step(b + 1, [toolUse(`toolu_k${k}`, { command: 'sleep 9' })]), toolResult(b + 2, `toolu_k${k}`, 'started'),
            asst(b + 3, [text('started it')]));
          keys.push(U(b + 3));
        }
        for (let k = 0; k < count; k++) rows.push(notice(10_000 + k, `toolu_k${k}`));
        return { rows: [...rows, END], key: keys[count - 1]!, keys: keys.sort() };
      };
      it('exactly REPLY_CARRIES_MAX distinct launching keys are all carried, with no doubt', () => {
        const l = launches(REPLY_CARRIES_MAX);
        expect(opened(l.rows, l.key)).toEqual({ opener: 'other', carries: l.keys, cut: false });
      });
      it('one key past REPLY_CARRIES_MAX sends the doubt and no keys at all: never the first REPLY_CARRIES_MAX', () => {
        const l = launches(REPLY_CARRIES_MAX + 1);
        expect(opened(l.rows, l.key)).toEqual({ opener: 'other', carries: [], cut: true });
      });
      it('the library\'s bound is the L0 constant', () => {
        const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -n "$P"', '_', jq], { encoding: 'utf8', timeout: 60_000,
          env: ghContainedEnv(dir, { ...process.env, L: LIB, P: 'include "transcript"; reply_carries_max' }, { systemd: true, tmux: true }) });
        expect(r.status, r.stderr).toBe(0);
        expect(Number(String(r.stdout).trim())).toBe(REPLY_CARRIES_MAX);
      });
    });

    // THE ANSWERED IDS (review 4173 F2, call 1953): the ids the turn's own prompt rows name, by the picked-up arm's one grammar.
    describe('the answered ids a reply names (F2)', () => {
      it('a turn opened by a nudge names its message; a turn with no nudge names none', () => {
        expect(answered([user(1, nudgeLine(41)), asst(2, [text('done')])])).toEqual({ answers: [41] });
        expect(answered([user(1, 'a plain prompt'), asst(2, [text('done')])])).toEqual({ answers: [] });
      });

      it('several nudges, repeated and out of order, are named once each, ascending', () => {
        expect(answered([user(1, `${nudgeLine(9)}\n${nudgeLine(3)}\n${nudgeLine(9)}\nand a line of my own`), asst(2, [text('done')])])).toEqual({ answers: [3, 9] });
      });

      // AN ABSORBED MESSAGE (review 4237 F2): Claude Code writes a message taken in mid-turn as a `queued_command` attachment row,
      // never a user row. It names its message exactly as a prompt row does; a row of that shape whose prompt cannot be read sends the
      // doubt (the cut flag: off the record).
      it('a message absorbed mid-turn, after the opening prompt, names its message beside the prompt\'s (review 4237 F2)', () => {
        const rows = [user(1, nudgeLine(8)), asst(2, [toolUse('t1', {})]), toolResult(3, 't1', 'ok'), absorbed(4, nudgeLine(7)),
          asst(5, [text('done')])];
        expect(answered(rows)).toEqual({ answers: [7, 8] });
        expect(one(rows)?.text, 'the turn\'s text is unchanged by it').toBe('done');
      });

      it('a message absorbed before the opening prompt, after the reported key, is in the turn and names its message (review 4237 F2)', () => {
        const rows = [user(1, 'the first prompt'), asst(2, [text('REPLY-A')]), absorbed(3, nudgeLine(7)), user(4, nudgeLine(8)),
          asst(5, [text('reply B')])];
        expect(answered(rows, U(2))).toEqual({ answers: [7, 8] });
        expect(one(rows, undefined, U(2))?.text).toBe('reply B');
      });

      it('an absorbed row whose prompt cannot be read sends the doubt: the cut flag, so the reply is off the record (review 4237 F2)', () => {
        for (const prompt of [[{ type: 'text', text: nudgeLine(7) }], null, 7]) {
          const rows = [user(1, nudgeLine(8)), absorbed(2, prompt), asst(3, [text('done')])];
          expect(answered(rows), JSON.stringify(prompt)).toEqual({ answers: [8], answersCut: true });
        }
        const missing = { type: 'attachment', uuid: U(2), attachment: { type: 'queued_command', commandMode: 'prompt' } };
        expect(answered([user(1, nudgeLine(8)), missing, asst(3, [text('done')])]), 'no prompt member').toEqual({ answers: [8], answersCut: true });
      });

      it('an absorbed row that is no nudge (a peer\'s message, a task notice of this turn\'s own task) names nothing and raises no doubt (review 4237 F2)', () => {
        // The notice names its tool call, launched in this same turn (chat B carries, shape B: a notice that names none raises the doubt).
        const launch = { type: 'assistant', uuid: U(5), message: { role: 'assistant', stop_reason: 'tool_use', content: [toolUse('toolu_b1', { command: 'sleep 1' })] } };
        const rows = [user(1, nudgeLine(8)), launch, toolResult(6, 'toolu_b1', 'started'), absorbed(2, 'a peer says hello', { origin: { kind: 'peer' } }),
          absorbed(3, '<task-notification><task-id>b1</task-id><tool-use-id>toolu_b1</tool-use-id></task-notification>', { commandMode: 'task-notification' }),
          asst(4, [text('done')])];
        expect(answered(rows)).toEqual({ answers: [8] });
      });

      it('an absorbed row before the turn begins (the turn before it, a sidechain) names nothing in this turn (review 4237 F2)', () => {
        const rows = [user(1, nudgeLine(6)), absorbed(2, nudgeLine(5)), asst(3, [text('REPLY-A')]), user(4, nudgeLine(8)), asst(5, [text('reply B')])];
        expect(answered(rows), 'no key: the turn begins at the newest prompt').toEqual({ answers: [8] });
        expect(answered(rows, U(3)), 'after the reported key').toEqual({ answers: [8] });
        const side = [user(1, nudgeLine(8)), { ...absorbed(2, nudgeLine(7)), isSidechain: true }, asst(3, [text('done')])];
        expect(answered(side), 'a sidechain\'s row is no part of the main thread').toEqual({ answers: [8] });
      });

      it('a message\'s text the Overlord read through its door (a tool result) names nothing, even holding a nudge-shaped line', () => {
        const rows = [user(1, nudgeLine(4)), asst(2, [toolUse('t1', {})]), toolResult(3, 't1', `the message says:\n${nudgeLine(99)}`), asst(4, [text('done')])];
        expect(answered(rows)).toEqual({ answers: [4] });
      });

      it('A LINE INSIDE A MESSAGE (condition 4): a prompt whose own text holds a nudge-shaped line names that id too; the server decides it', () => {
        // The operator pastes a nudge line into a prompt, naming message 77. The reader names it, exactly as the picked-up arm would;
        // the store verifies it (this session's, readable) before it links it, and an id that fails makes the reply off the record.
        expect(answered([user(1, `look at this:\n${nudgeLine(77)}\nthanks`), asst(2, [text('done')])])).toEqual({ answers: [77] });
        expect(answered([user(1, `inline ${nudgeLine(78)}`), asst(2, [text('done')])]), 'only a whole line is the grammar').toEqual({ answers: [] });
      });

      it('THE CUT (condition 5): the bound is the L0 one; at it the list is whole, past it the newest are sent with answersCut', () => {
        const lines = (n: number): string => Array.from({ length: n }, (_v, i) => nudgeLine(i + 1)).join('\n');
        expect(REPLY_ANSWERS_MAX).toBe(64);
        const at = answered([user(1, lines(REPLY_ANSWERS_MAX)), asst(2, [text('done')])]);
        expect(at).toEqual({ answers: Array.from({ length: REPLY_ANSWERS_MAX }, (_v, i) => i + 1) });
        const past = answered([user(1, lines(REPLY_ANSWERS_MAX + 1)), asst(2, [text('done')])]);
        expect(past).toEqual({ answers: Array.from({ length: REPLY_ANSWERS_MAX }, (_v, i) => i + 2), answersCut: true });
      });

      it('the library\'s bound is the L0 constant', () => {
        const lib = readFileSync(path.join(LIB, 'transcript.jq'), 'utf8');
        expect(/^def reply_answers_max: (\d+);$/m.exec(lib)?.[1]).toBe(String(REPLY_ANSWERS_MAX));
      });
    });

    // THE TURN'S ONE DEFINITION (review 4237 F3, shared/operatorMessages.ts#replyTurnStart): the hook's reader and the console's walk
    // bound a reply's turn alike. The same transcript rows go through this library and, as the console reads them, through the
    // server's parser, the console's builder and its merge: the live text the console drops is exactly the text the reply holds.
    describe('the turn\'s one definition: the library and the console bound it alike (review 4237 F3)', () => {
      it('the library\'s prompt rule and replyTurnOpens answer one table', () => {
        const f = path.join(dir, `o${seq++}.json`);
        writeFileSync(f, JSON.stringify(REPLY_TURN_OPENS_TABLE.map(([t]) => t)), 'utf8');
        const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -c "$P" < "$2"', '_', jq, f],
          { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: 'include "transcript"; [.[] | prompttext]' }, { systemd: true, tmux: true }) });
        expect(r.status, r.stderr).toBe(0);
        const want = REPLY_TURN_OPENS_TABLE.map(([, o]) => o);
        expect(JSON.parse(String(r.stdout)), 'the library').toEqual(want);
        expect(REPLY_TURN_OPENS_TABLE.map(([t]) => replyTurnOpens(t)), 'the shared rule').toEqual(want);
      });

      const notice = (n: number): Rec => user(n, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>');
      const shapes: Array<[string, Array<Rec>, string]> = [
        ['a user row inside the turn, after the previous reply\'s key',
          [user(1, 'the first prompt'), asst(2, [text('REPLY-A')]), user(3, 'go'), asst(4, [text('first half')]), user(5, 'typed while it worked'),
            asst(6, [text('second half')])], U(2)],
        ['a message absorbed mid-turn, after the previous reply\'s key',
          [user(1, 'the first prompt'), asst(2, [text('REPLY-A')]), user(3, 'go'), asst(4, [text('first half')]), absorbed(5, nudgeLine(7)),
            asst(6, [text('second half')])], U(2)],
        ['a task notice opens the turn after the previous reply\'s key',
          [user(1, 'go'), asst(2, [text('REPLY-A')]), notice(3), asst(4, [text('the notice turn')])], U(2)],
        ['no key: a notice inside the turn opens none', [asst(1, [text('an earlier turn')]), user(2, 'go'), asst(3, [text('one')]), notice(4),
          asst(5, [text('two')])], ''],
        ['no key: a typed command\'s echo opens none', [user(1, 'go'), asst(2, [text('one')]),
          user(3, '<command-name>/status</command-name><command-message>status</command-message>'), asst(4, [text('two')])], ''],
        ['no key: the newest prompt opens the turn', [user(1, 'p1'), asst(2, [text('one')]), user(3, 'p2'), asst(4, [text('two')])], ''],
      ];
      for (const [name, rows, key] of shapes) {
        it(`${name}: the console drops exactly the text the reply holds`, async () => {
          const hook = one(rows, undefined, key);
          expect(hook, 'the library answers a reply').toBeDefined();
          const { buildChatItems, mergeLive } = await consoleModules();
          const events = rows.flatMap((r) => parseTranscriptLine(JSON.stringify({ timestamp: '2026-11-28T10:00:00.000Z', ...r })));
          const live = buildChatItems(events, []);
          const all = events.flatMap((e) => (e.kind === 'assistant' ? [e.text] : []));
          const reply = { id: 8, at: 1, turnAt: 1, term: 1, entryUuid: hook!.entryUuid, text: hook!.text, cut: false, sha256: 'b'.repeat(64), inReplyTo: null,
            offRecord: false, ...(key === '' ? {} : { previousEntryUuid: key }) };
          const drawn = mergeLive([{ kind: 'reply', row: reply, response: { kind: 'no-row' } }], live)
            .flatMap((r) => (r.kind === 'live' && r.item?.kind === 'message' && r.item.event?.kind === 'assistant' ? [r.item.event.text ?? ''] : []));
          const dropped = all.filter((t) => !drawn.includes(t));
          expect(dropped.join('\n\n'), 'the console\'s dropped text is the reply\'s').toBe(hook!.text);
        });
      }
    });

    // A REPLY IS ONE TURN'S TEXT (review 4173 F1, call 1952): nothing at or before the previously reported reply's key row is ever in
    // it. The hook keeps that key (`$REG/<id>.replykey`); a turn begins after it when the window holds it, whatever opened the turn.
    describe('the turn begins after the previously reported key (F1)', () => {
      const notice = (n: number): Rec => user(n, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>');
      const typed = (n: number): Rec => user(n, '<command-name>/status</command-name><command-message>status</command-message>');

      it('a task notice that opens a turn after a reported Stop takes in nothing of the reported reply', () => {
        const rows = [user(1, 'the prompt'), asst(2, [text('REPLY-A')]), notice(3), asst(4, [text('reply B')])];
        expect(one(rows, undefined, U(2))).toEqual({ entryUuid: U(4), text: 'reply B' });
      });

      it('a typed command that opens a turn after a reported Stop takes in nothing of the reported reply', () => {
        const rows = [user(1, 'the prompt'), asst(2, [text('REPLY-A')]), typed(3), asst(4, [text('reply B')])];
        expect(one(rows, undefined, U(2))).toEqual({ entryUuid: U(4), text: 'reply B' });
      });

      it('two such turns in a row: each takes in only its own text', () => {
        const rows = [user(1, 'the prompt'), asst(2, [text('REPLY-A')]), notice(3), asst(4, [text('REPLY-B')]), notice(5), asst(6, [text('reply C')])];
        expect(one(rows.slice(0, 4), undefined, U(2))).toEqual({ entryUuid: U(4), text: 'REPLY-B' });
        expect(one(rows, undefined, U(4))).toEqual({ entryUuid: U(6), text: 'reply C' });
      });

      it('a prompt taken in the middle of a turn does not move its start: the turn\'s earlier text is still reported', () => {
        const rows = [user(1, 'old'), asst(2, [text('REPLY-A')]), user(3, 'the prompt'), asst(4, [text('first half')]),
          user(5, 'typed while it worked'), asst(6, [text('second half')])];
        expect(one(rows, undefined, U(2))).toEqual({ entryUuid: U(6), text: 'first half\n\nsecond half' });
      });

      it('the key itself and every row before it are never text: a Stop fired twice over the same rows reports nothing', () => {
        expect(one([user(1, 'go'), asst(2, [text('REPLY-A')])], undefined, U(2))).toBeUndefined();
        expect(one([user(1, 'go'), asst(2, [text('REPLY-A')]), notice(3)], undefined, U(2))).toBeUndefined();
      });

      it('a key the window does not hold (an older window, another transcript) falls back to the newest real prompt', () => {
        const rows = [user(1, 'old'), asst(2, [text('OLD')]), user(3, 'the prompt'), asst(4, [text('the answer')])];
        expect(one(rows, undefined, '00000000-0000-4000-8000-999999999999')).toEqual({ entryUuid: U(4), text: 'the answer' });
      });

      it('the answered ids come only from after the key: an earlier turn\'s nudge is not this turn\'s', () => {
        const rows = [user(1, nudgeLine(5)), asst(2, [text('REPLY-A')]), typed(3), asst(4, [text('reply B')])];
        expect(answered(rows, U(2))).toEqual({ answers: [] });
        const mid = [user(1, 'old'), asst(2, [text('REPLY-A')]), user(3, nudgeLine(7)), asst(4, [text('one')]), user(5, nudgeLine(8)), asst(6, [text('two')])];
        expect(answered(mid, U(2)), 'a nudge taken mid-turn is named beside the one that opened it').toEqual({ answers: [7, 8] });
      });

      it('a sidechain row bearing the key is not the bound: only a main-thread row is', () => {
        const rows = [user(1, 'the prompt'), asst(2, [text('part one')]), asst(3, [text('SIDE')], { isSidechain: true }), asst(4, [text('part two')])];
        expect(one(rows, undefined, U(3))).toEqual({ entryUuid: U(4), text: 'part one\n\npart two' });
      });
    });

    it('a turn of one text entry answers its text, keyed by that entry', () => {
      expect(one([user(1, 'hello'), asst(2, [text('the answer')])])).toEqual({ entryUuid: U(2), text: 'the answer' });
    });

    it('text, a tool call and more text: the two texts joined by exactly one blank line, keyed by the last entry', () => {
      const got = one([
        user(1, 'do it'),
        asst(2, [text('first part')]),
        asst(3, [toolUse('t1', { command: 'ls' })], { message: { role: 'assistant', stop_reason: 'tool_use', content: [toolUse('t1', { command: 'ls' })] } }),
        toolResult(4, 't1', 'a.txt'),
        asst(5, [text('second part')]),
      ]);
      expect(got).toEqual({ entryUuid: U(5), text: 'first part\n\nsecond part' });
    });

    it('several text blocks in one entry join the same way, and a plain-string content is text', () => {
      expect(one([user(1, 'q'), asst(2, [text('a'), text('b')]), asst(3, 'c')])).toEqual({ entryUuid: U(3), text: 'a\n\nb\n\nc' });
    });

    it('thinking blocks, tool input and tool output are never part of the reply', () => {
      const got = one([
        user(1, 'go'),
        asst(2, [{ type: 'thinking', thinking: 'SECRET-THOUGHT', signature: 'sig' }, text('visible one')]),
        asst(3, [toolUse('t1', { command: 'echo SECRET-INPUT' })]),
        toolResult(4, 't1', 'SECRET-OUTPUT'),
        asst(5, [{ type: 'redacted_thinking', data: 'SECRET-REDACTED' }, text('visible two')]),
      ]);
      expect(got?.text).toBe('visible one\n\nvisible two');
      expect(JSON.stringify(got)).not.toContain('SECRET');
    });

    it('a turn with no text block answers nothing, even when it has thinking and a tool call', () => {
      expect(one([user(1, 'go'), asst(2, [{ type: 'thinking', thinking: 'hmm' }]), asst(3, [toolUse('t1', {})]), toolResult(4, 't1', 'out')])).toBeUndefined();
      expect(one([user(1, 'go')]), 'a prompt and no assistant row').toBeUndefined();
    });

    it('a text block that is only whitespace is not text', () => {
      expect(one([user(1, 'go'), asst(2, [text(' \n\t ')])])).toBeUndefined();
      expect(one([user(1, 'go'), asst(2, [text('real')]), asst(3, [text('\n\n')])])).toEqual({ entryUuid: U(3), text: 'real' });
    });

    it('a sidechain entry, assistant or user, is left out and never keys the reply or opens a turn', () => {
      const got = one([
        user(1, 'go'),
        asst(2, [text('main text')]),
        asst(3, [text('SIDE-TEXT')], { isSidechain: true }),
        user(4, 'a subagent prompt', { isSidechain: true }),
        asst(5, [text('SIDE-TWO')], { isSidechain: true }),
      ]);
      expect(got).toEqual({ entryUuid: U(2), text: 'main text' });
    });

    it('an API error row is Claude Code\'s notice, not the reply: its text is left out beside real text, and it never keys the reply', () => {
      const got = one([
        user(1, 'go'),
        asst(2, [text('real words')]),
        asst(3, [text('API Error: ERROR-NOTICE overloaded')], { isApiErrorMessage: true }),
      ]);
      expect(got).toEqual({ entryUuid: U(2), text: 'real words' });
      expect(JSON.stringify(got)).not.toContain('ERROR-NOTICE');
      // An error row between two real ones leaves both and keys the later real one.
      expect(one([user(1, 'go'), asst(2, [text('one')]), asst(3, [text('ERROR-NOTICE')], { isApiErrorMessage: true }), asst(4, [text('two')])]))
        .toEqual({ entryUuid: U(4), text: 'one\n\ntwo' });
      // `isApiErrorMessage: false` is an ordinary row.
      expect(one([user(1, 'go'), asst(2, [text('fine')], { isApiErrorMessage: false })])).toEqual({ entryUuid: U(2), text: 'fine' });
    });

    it('a turn whose assistant rows are all API error rows answers nothing', () => {
      expect(one([user(1, 'go'), asst(2, [text('ERROR-NOTICE one')], { isApiErrorMessage: true }), asst(3, [text('ERROR-NOTICE two')], { isApiErrorMessage: true })])).toBeUndefined();
    });

    it('a turn made only of sidechain text answers nothing', () => {
      expect(one([user(1, 'go'), asst(2, [text('SIDE')], { isSidechain: true })])).toBeUndefined();
    });

    it('the previous turn\'s text is never taken: a new prompt with no reply yet answers nothing', () => {
      expect(one([user(1, 'first'), asst(2, [text('OLD-ANSWER')]), user(3, 'second'), asst(4, [{ type: 'thinking', thinking: 'x' }])])).toBeUndefined();
      expect(one([user(1, 'first'), asst(2, [text('OLD-ANSWER')]), user(3, 'second')])).toBeUndefined();
    });

    it('the newest prompt starts the turn: an older turn\'s text is not joined to it', () => {
      expect(one([user(1, 'first'), asst(2, [text('OLD')]), user(3, 'second'), asst(4, [text('NEW')])])).toEqual({ entryUuid: U(4), text: 'NEW' });
    });

    it('the key is the last assistant entry\'s uuid, whether or not that entry has text', () => {
      expect(one([user(1, 'go'), asst(2, [text('says it')]), asst(3, [toolUse('t1', {})])])).toEqual({ entryUuid: U(3), text: 'says it' });
    });

    it('rows that are not prompts leave the turn open: a tool result, a meta row, a command echo, a reminder, an interruption notice', () => {
      const got = one([
        user(1, 'the prompt'),
        asst(2, [text('part one')]),
        toolResult(3, 't1', 'out'),
        user(4, 'meta text', { isMeta: true }),
        user(5, '<local-command-stdout>ok</local-command-stdout>'),
        user(6, '<system-reminder>remember</system-reminder>'),
        user(7, '[Request interrupted by user]'),
        user(8, 'a summary of earlier work', { isCompactSummary: true }),
        asst(9, [text('part two')]),
      ]);
      expect(got).toEqual({ entryUuid: U(9), text: 'part one\n\npart two' });
    });

    it('records that are neither user nor assistant (attachments, system rows, queue operations) are stepped over', () => {
      const got = one([
        user(1, 'go'),
        { type: 'attachment', uuid: U(2), attachment: { type: 'queued_command', prompt: 'ATT' } },
        asst(3, [text('answer')]),
        { type: 'system', subtype: 'turn_duration', uuid: U(4) },
        { type: 'queue-operation', operation: 'enqueue', content: 'QUEUED' },
      ]);
      expect(got).toEqual({ entryUuid: U(3), text: 'answer' });
    });

    it('a window that holds no prompt answers nothing rather than taking text that may belong to an earlier turn', () => {
      expect(one([asst(2, [text('tail of a long turn')]), toolResult(3, 't1', 'out'), asst(4, [text('more')])])).toBeUndefined();
    });

    it('a window whose first line is cut reads the turn inside it', () => {
      const whole = jsonl([user(1, 'go'), asst(2, [text('part one')]), asst(3, [text('part two')])]);
      const cut = whole.slice(whole.indexOf('{"role"') + 3);   // the first row's head is gone
      expect(cut.startsWith('{')).toBe(false);
      expect(reply(jq, cut)).toEqual([]);   // the prompt was in the cut line: no prompt left, nothing is taken
      expect(one([`${jsonl([user(0, 'old')]).slice(20).trim()}`, user(1, 'go'), asst(2, [text('part one')]), asst(3, [text('part two')])]))
        .toEqual({ entryUuid: U(3), text: 'part one\n\npart two' });
    });

    it('a line that does not parse, and a line that parses to something that is not an object, is stepped over', () => {
      expect(one([user(1, 'go'), 'not json at all', asst(2, [text('kept')]), '"a string"', '[1,2]', '', '{"type":"assistant","uuid":', asst(3, [text('also kept')])]))
        .toEqual({ entryUuid: U(3), text: 'kept\n\nalso kept' });
    });

    it('text keeps its characters: quotes, newlines, a non-BMP character and a combining mark survive', () => {
      const t = 'say "hi"\n\nline two\ttab é 😀 é';
      expect(one([user(1, 'go'), asst(2, [text(t)])])?.text).toBe(t);
    });

    it('a tail of exactly the bound, read through `tail -c`, reads the turn inside it (the first line cut mid-row)', () => {
      const pad = (n: number): Rec => asst(n, [{ type: 'thinking', thinking: 'p'.repeat(60_000) }]);
      const rows: Rec[] = [user(1, 'old prompt'), asst(2, [text('OLD-ANSWER')])];
      for (let i = 0; i < 80; i += 1) rows.push(pad(100 + i));   // ~4.8 MB of earlier turn
      rows.push(user(300, 'the prompt'), asst(301, [text('part one')]), asst(302, [toolUse('t1', {})]), toolResult(303, 't1', 'out'), asst(304, [text('part two')]));
      const body = jsonl(rows);
      expect(Buffer.byteLength(body)).toBeGreaterThan(REPLY_READ_MAX_BYTES);
      expect(reply(jq, body, REPLY_READ_MAX_BYTES)).toEqual([{ entryUuid: U(304), text: 'part one\n\npart two' }]);
      // The same turn when the window is cut so close that the prompt itself is gone: nothing, never the old turn.
      expect(reply(jq, body, Buffer.byteLength(jsonl(rows.slice(-3))) - 10)).toEqual([]);
    });

    describe('reply_report: the body, and the cut at a code point', () => {
      const MAX = 20;
      const report = (t: string, max = MAX): Rec | undefined => {
        const f = path.join(dir, `r${seq++}.jsonl`);
        writeFileSync(f, jsonl([user(1, 'go'), asst(2, [text(t)])]), 'utf8');
        const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -Rsc --arg k "" --arg id lane-a-project-a --argjson t 111 --argjson a 222 --argjson m "$M" "$P" < "$2"',
          '_', jq, f], { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, M: String(max), P: 'include "transcript"; reply_report(.; $k; $id; $t; $a; $m)' }, { systemd: true, tmux: true }) });
        expect(r.status, r.stderr).toBe(0);
        const line = String(r.stdout).trim();
        return line === '' ? undefined : (JSON.parse(line) as Rec);
      };

      it('carries the six fields, the answered ids, the opener and the carried keys, and the sender\'s id, in the report door\'s shape, and no uuid (the hook adds it at each send)', () => {
        expect(report('short')).toEqual({ kind: 'reply', entryUuid: U(2), turnAt: 111, text: 'short', truncated: false, answers: [], opener: 'other', carries: [],
          fromId: 'lane-a-project-a', at: 222 });
      });

      it('answers nothing for a turn with no text', () => {
        const f = path.join(dir, `r${seq++}.jsonl`);
        writeFileSync(f, jsonl([user(1, 'go')]), 'utf8');
        const r = spawnSyncGroup(BASH, ['-c', '"$1" -L "$L" -Rsc --arg k "" --arg id i --argjson t 1 --argjson a 2 --argjson m 20 "$P" < "$2"', '_', jq, f],
          { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: 'include "transcript"; reply_report(.; $k; $id; $t; $a; $m)' }, { systemd: true, tmux: true }) });
        expect(r.status, r.stderr).toBe(0);
        expect(String(r.stdout)).toBe('');
      });

      it('a text of exactly the bound is whole; one byte more is cut and says so', () => {
        expect(report('a'.repeat(MAX))).toMatchObject({ text: 'a'.repeat(MAX), truncated: false });
        expect(report('a'.repeat(MAX + 1))).toMatchObject({ text: 'a'.repeat(MAX), truncated: true });
      });

      it('never cuts mid-character: a 2-, 3- and 4-byte character straddling the bound is dropped whole', () => {
        for (const ch of ['é', '€', '😀']) {
          const bytes = Buffer.byteLength(ch);
          const t = 'a'.repeat(MAX - bytes + 1) + ch + 'tail';   // the character ends one byte past the bound
          const got = report(t) as { text: string; truncated: boolean };
          expect(got.truncated, ch).toBe(true);
          expect(got.text, ch).toBe('a'.repeat(MAX - bytes + 1));
          expect(Buffer.byteLength(got.text), ch).toBeLessThanOrEqual(MAX);
          const fits = 'a'.repeat(MAX - bytes) + ch + 'tail';   // the character ends exactly on the bound
          expect(report(fits), ch).toMatchObject({ text: 'a'.repeat(MAX - bytes) + ch, truncated: true });
        }
      });

      it('counts bytes, not characters: a text of 20 two-byte characters is cut to 10', () => {
        expect(report('é'.repeat(MAX))).toMatchObject({ text: 'é'.repeat(MAX / 2), truncated: true });
        expect(report('é'.repeat(MAX / 2))).toMatchObject({ text: 'é'.repeat(MAX / 2), truncated: false });
      });
    });
  });
}

// COLLABORATION G (design 2026-12-01 §2.2 and §6.1; plan 2026-12-04 Task 5): `turn_end_report`, the session hook's read at a child's
// main-thread Stop, over the same window `turn_reply` reads, in the hook's own shape (`tail -c` into `jq -Rsr`). It answers two lines:
// `<entryUuid|-> <tools|-> <plumb|->`, then the `turn-end` body. Three words, never folded; the counts by the §6.1 grammar, whose
// forms §8.1 X2 left open (Q3 counted them as work) X2 has since settled as the plumbing grammar's table
// (`server/test/fixtures/plumbing-grammar/cases.json`); the turn bounded by the arm's own key first (Q1: the X5 constraint).
const TE_PROG = 'include "transcript"; turn_end_report(.; $k; $id; $s; $m; $since)';
const bash = (command: string): Rec => ({ type: 'tool_use', id: `tu${seq++}`, name: 'Bash', input: { command } });
type TurnEnd = { head: string; body: Rec };
function turnEnd(jq: string, transcript: string, key = '', bytes = REPLY_READ_MAX_BYTES, prog = TE_PROG, since: number | null = null): { status: number | null; stdout: string; stderr: string } {
  const f = path.join(dir, `e${seq++}.jsonl`);
  writeFileSync(f, transcript, 'utf8');
  const r = spawnSyncGroup(BASH, ['-c', 'tail -c "$3" -- "$2" | "$1" -L "$L" -Rsr --arg k "$4" --arg id lane-a-child --argjson s 7 --argjson m "$5" --argjson since "$6" "$P"',
    '_', jq, f, String(bytes), key, String(TURN_END_TEXT_MAX_BYTES), String(since)],
    { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: prog }, { systemd: true, tmux: true }) });
  return { status: r.status, stdout: String(r.stdout), stderr: String(r.stderr) };
}

for (const jq of jqBinaries()) {
  const version = spawnSync(jq, ['--version'], { encoding: 'utf8' }).stdout.trim() || 'unknown';
  describe(`turn_end_report on ${version} (${jq})`, () => {
    const teLines = (rows: Array<Rec | string>, key = '', since: number | null = null): string[] => {
      const r = turnEnd(jq, jsonl(rows), key, REPLY_READ_MAX_BYTES, TE_PROG, since);
      expect(r.status, r.stderr).toBe(0);
      const lines = r.stdout.split('\n').filter((l) => l !== '');
      expect(lines, 'two lines: the head, then the body').toHaveLength(2);
      return lines;
    };
    const te = (rows: Array<Rec | string>, key = '', since: number | null = null): TurnEnd => {
      const lines = teLines(rows, key, since);
      return { head: lines[0]!, body: JSON.parse(lines[1]!) as Rec };
    };
    /** The counts of one turn whose only tool calls are `calls`, its prompt first and its text last. */
    const counts = (...calls: Rec[]): Rec => {
      const { body } = te([user(1, 'the prompt'), asst(2, calls), ...calls.map((c, i) => toolResult(3 + i, String(c['id']), 'ok')), asst(90, [text('done')])]);
      return { tools: body['tools'], plumb: body['plumb'] };
    };

    describe('three words, never folded', () => {
      it('a turn with text is `text`: the text, its cut flag, its counts and the last assistant row\'s key', () => {
        const got = te([user(1, 'the prompt'), asst(2, [bash('npm test')]), toolResult(3, 'x', 'ok'), asst(4, [text('done')])]);
        expect(got.head).toBe(`${U(4)} 1 0`);
        expect(got.body).toEqual({ kind: 'turn-end', word: 'text', text: 'done', truncated: false, tools: 1, plumb: 0, stopAt: 7, fromId: 'lane-a-child' });
      });

      it('a turn found with no text is `no-text`, with its counts', () => {
        const got = te([user(1, 'the prompt'), asst(2, [bash('npm test')]), toolResult(3, 'x', 'ok'), asst(4, [text('   \n ')])]);
        expect(got.head).toBe(`${U(4)} 1 0`);
        expect(got.body).toEqual({ kind: 'turn-end', word: 'no-text', tools: 1, plumb: 0, stopAt: 7, fromId: 'lane-a-child' });
      });

      it('a window with neither the key row nor a prompt is `start-not-in-tail`: no counts, never 0, and the key moves to its newest assistant row', () => {
        const got = te([asst(2, [bash('npm test')]), toolResult(3, 'x', 'ok'), asst(4, [text('the tail of an older turn')]), asst(5, [text('E')], { isApiErrorMessage: true })], U(99));
        expect(got.head, 'the next turn starts after this one, never at an error row').toBe(`${U(4)} - -`);
        expect(got.body).toEqual({ kind: 'turn-end', word: 'start-not-in-tail', stopAt: 7, fromId: 'lane-a-child' });
      });

      it('an empty window is `start-not-in-tail` too, with no key', () => {
        expect(te([]).head).toBe('- - -');
        expect(te([]).body).toEqual({ kind: 'turn-end', word: 'start-not-in-tail', stopAt: 7, fromId: 'lane-a-child' });
      });

      it('a text past the bound is cut at a code point and says so', () => {
        const long = 'é'.repeat(TURN_END_TEXT_MAX_BYTES);
        const { body } = te([user(1, 'the prompt'), asst(2, [text(long)])]);
        expect(body).toMatchObject({ word: 'text', truncated: true });
        expect(Buffer.byteLength(String(body['text']))).toBe(TURN_END_TEXT_MAX_BYTES);
      });
    });

    describe('the turn is bounded by the arm\'s own key first (Q1, the X5 constraint)', () => {
      const notice = (n: number): Rec => user(n, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>');
      const rows = [user(1, 'the prompt'), asst(2, [bash('npm test'), text('A')]), toolResult(3, 'x', 'ok'), asst(4, [text('reply A')]),
        notice(5), asst(6, [text('reply B')])];

      it('a turn opened by a task notification after the reported key does not re-report the earlier turn', () => {
        const got = te(rows, U(4));
        expect(got.head).toBe(`${U(6)} 0 0`);
        expect(got.body).toMatchObject({ word: 'text', text: 'reply B', tools: 0, plumb: 0 });
      });

      it('with no key kept and no previous Stop ($since null), the same window reads back to the newest prompt: the earlier turn\'s call and text are in it', () => {
        const got = te(rows);
        expect(got.body).toMatchObject({ word: 'text', text: 'A\n\nreply A\n\nreply B', tools: 1, plumb: 0 });
        expect(Object.keys(got.body), 'no sinceAt when it is not known').not.toContain('sinceAt');
      });

      // X5b (plan 2026-12-05, D-9412): a key with nothing after it is no report at all.
      const NOTHING = { head: '- - -', body: '-' };
      const nothing = (rs: Array<Rec | string>, key: string, since: number | null = null): { head: string; body: string } => {
        const l = teLines(rs, key, since);
        return { head: l[0]!, body: l[1]! };
      };

      it('the key row last in the window is a Stop with nothing new: the head `- - -` and the body `-`, no counts', () => {
        expect(nothing(rows, U(6))).toEqual(NOTHING);
      });

      it('the key followed only by a notice row and no assistant row is the same', () => {
        expect(nothing([...rows, notice(7)], U(6))).toEqual(NOTHING);
      });

      it('the key followed by a newer prompt and no assistant row is the same: the key wins as the start', () => {
        expect(nothing([...rows, user(7, 'a newer prompt')], U(6))).toEqual(NOTHING);
      });

      it('the key followed only by an API-error assistant row is the same', () => {
        expect(nothing([...rows, asst(7, [text('overloaded')], { isApiErrorMessage: true })], U(6))).toEqual(NOTHING);
      });

      it('X5b is the key\'s: a PROMPT with no assistant row after it is still `no-text`, a measured silence', () => {
        expect(te([user(1, 'the prompt')])).toEqual({ head: '- 0 0', body: { kind: 'turn-end', word: 'no-text', tools: 0, plumb: 0, stopAt: 7, fromId: 'lane-a-child' } });
      });
    });

    // X5a (plan 2026-12-05, D-9411): the fallback prompt counts only when it postdates the previous Stop. Rows carry epoch-second
    // timestamps: the prompt at t=10 s, the notice that opened the second turn at t=20 s.
    describe('the fallback prompt must postdate the previous Stop ($since, epoch ms)', () => {
      const ts = (sec: number): Rec => ({ timestamp: new Date(sec * 1000).toISOString() });
      const notice = (n: number, sec: number): Rec => user(n, '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>', ts(sec));
      const rows = [user(1, 'the prompt', ts(10)), asst(2, [text('A')], ts(12)), asst(4, [text('reply A')], ts(14)), notice(5, 20), asst(6, [text('reply B')], ts(22))];

      it('no key, a notice opened the turn, the previous Stop at 15 s: the start is not proven (never the earlier turn\'s text)', () => {
        const got = te(rows, '', 15000);
        expect(got.head, 'the key moves to the newest assistant row, so the next turn is keyed').toBe(`${U(6)} - -`);
        expect(got.body).toEqual({ kind: 'turn-end', word: 'start-not-in-tail', stopAt: 7, sinceAt: 15000, fromId: 'lane-a-child' });
      });

      it('GUARD: the same rows with the previous Stop at 5 s keep the prompt: `text`, all of it, with `sinceAt` after `stopAt`', () => {
        const got = te(rows, '', 5000);
        expect(got.body).toMatchObject({ word: 'text', text: 'A\n\nreply A\n\nreply B', sinceAt: 5000 });
        const keys = Object.keys(got.body);
        expect(keys.slice(-3)).toEqual(['stopAt', 'sinceAt', 'fromId']);
      });

      it('a prompt in the same whole second as the previous Stop is not after it', () => {
        expect(te(rows, '', 10000).body).toMatchObject({ word: 'start-not-in-tail' });
        expect(te(rows, '', 10999).body).toMatchObject({ word: 'start-not-in-tail' });
        expect(te(rows, '', 9999).body, 'one whole second earlier it is after').toMatchObject({ word: 'text' });
      });

      it('a prompt with no readable timestamp, with a number to compare it to, is not proven', () => {
        const bare = [user(1, 'the prompt'), asst(2, [text('A')]), notice(5, 20), asst(6, [text('reply B')])];
        expect(te(bare, '', 5000).body).toMatchObject({ word: 'start-not-in-tail' });
        expect(te([user(1, 'the prompt', { timestamp: 'garbage-not-a-time' }), asst(2, [text('A')])], '', 5000).body).toMatchObject({ word: 'start-not-in-tail' });
        // A stamp long enough to pass the length check that `strptime` cannot parse reaches the catch (review 5090 A4).
        expect(te([user(1, 'the prompt', { timestamp: '2026-13-45T99:99:99Z' }), asst(2, [text('A')])], '', 5000).body).toMatchObject({ word: 'start-not-in-tail' });
        expect(te(bare).body, 'and with null the same rows answer as today').toMatchObject({ word: 'text', text: 'A\n\nreply B' });
      });

      it('$since null keeps today\'s fallback answer, whatever the stamps', () => {
        expect(te(rows).body).toMatchObject({ word: 'text', text: 'A\n\nreply A\n\nreply B' });
      });

      it('the key in the window ignores $since entirely: the key wins, as today', () => {
        expect(te(rows, U(4), 15000).body).toMatchObject({ word: 'text', text: 'reply B', sinceAt: 15000 });
        expect(te(rows, U(4), 99999999).body).toMatchObject({ word: 'text', text: 'reply B' });
      });

      it('X5b ignores $since too: the key last with a previous Stop is still nothing', () => {
        const l = teLines(rows, U(6), 15000);
        expect(l).toEqual(['- - -', '-']);
      });
    });

    describe('the §6.1 grammar, on the §6.5 A cases it settles', () => {
      it('a nudge\'s own text, then fetch and ack: every segment is plumbing', () => {
        expect(counts(bash('~/.local/bin/ccrc-api mail list --to lane-a-child'), bash('~/.local/bin/ccrc-api mail fetch 7'),
          bash('~/.local/bin/ccrc-api mail ack 7 --json body.json'))).toEqual({ tools: 0, plumb: 3 });
      });

      it('the skill\'s form: a variable assigned the client\'s path, then called', () => {
        expect(counts(bash('API="$HOME/.local/bin/ccrc-api"; "$API" mail inbox'), bash('API=~/.local/bin/overlord-api\n${API} whoami')))
          .toEqual({ tools: 0, plumb: 2 });
      });

      it('a variable no segment of the same command assigned the client is not the client', () => {
        expect(counts(bash('"$API" mail inbox'), bash('API=/usr/bin/env; "$API" mail inbox'))).toEqual({ tools: 2, plumb: 0 });
      });

      it('`mail inbox && npm test` is work: one segment is', () => {
        expect(counts(bash('ccrc-api mail inbox && npm test'))).toEqual({ tools: 1, plumb: 0 });
      });

      it('the work state and the thread note are bookkeeping, so plumbing', () => {
        expect(counts(bash('ccrc-api work-state set --phase build'), bash('ccrc-api note add --json n.json; ccrc-api note list'),
          bash('overlord-api work-state show || ccrc-api note close --json c.json'))).toEqual({ tools: 0, plumb: 3 });
      });

      it('every other verb of the list, an env prefix, a path and a redirection stay plumbing', () => {
        expect(counts(bash('CCRC_API_STATUS=line ccrc-api mail send --json m.json 2>&1'), bash('/opt/x/overlord-api timer set --json t.json'),
          bash('ccrc-api timer list >/dev/null; ccrc-api peers list --of lane-a; ccrc-api runs list'))).toEqual({ tools: 0, plumb: 3 });
      });

      it('the client with no verb of the list, or a verb it does not hold, is work', () => {
        expect(counts(bash('ccrc-api mail'), bash('ccrc-api claims take --json c.json'), bash('ccrc-api'))).toEqual({ tools: 3, plumb: 0 });
      });

      it('a segment that only assigns is plumbing; another tool than Bash is always work', () => {
        const read: Rec = { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/x' } };
        expect(counts(bash('X=1 Y=2'), read)).toEqual({ tools: 1, plumb: 1 });
      });
    });

    describe("X2's settled plumbing forms", () => {
      const forms: Array<[string, string]> = [
        ['a heredoc', 'ccrc-api mail ack 7 --json - <<EOF\n{"fromId":"lane-a"}\nEOF'],
        ['a quoted heredoc', "ccrc-api mail ack 7 --json - <<'EOF'\n{}\nEOF"],
        ['a here-string', 'ccrc-api mail ack 7 --json - <<<"{}"'],
        ['a printf piped into the client', `printf '%s' '{"fromId":"lane-a"}' | ccrc-api mail ack 7 --json -`],
        ['an echo piped into the client', 'echo "{}" | ccrc-api mail ack 7 --json -'],
        ['a command substitution assigned whole', 'id=$(ccrc-api whoami)'],
      ];
      for (const [name, command] of forms) {
        it(`${name} is plumbing (D-9392)`, () => { expect(counts(bash(command))).toEqual({ tools: 0, plumb: 1 }); });
      }
    });

    describe('the forms the grammar still counts as work (Q3)', () => {
      const forms: Array<[string, string]> = [
        ['a single ampersand', 'ccrc-api mail inbox &'],
        ['a command substitution inside double quotes', 'ccrc-api mail fetch "$(cat id)"'],
        ['backticks', 'ccrc-api mail fetch `cat id`'],
        ['a subshell', '(ccrc-api mail inbox)'],
        ['an unterminated quote', 'ccrc-api mail list --to "lane-a'],
        ['a command past the bound', `ccrc-api mail list --to ${'a'.repeat(8200)}`],
      ];
      for (const [name, command] of forms) {
        it(`${name} is work`, () => { expect(counts(bash(command))).toEqual({ tools: 1, plumb: 0 }); });
      }
    });

    describe('a hostile window gives one of the three words or nothing, never an error', () => {
      it('a torn last line is stepped over', () => {
        const t = jsonl([user(1, 'the prompt'), asst(2, [text('done')])]) + '{"type":"assistant","uuid":"0000';
        const r = turnEnd(jq, t);
        expect(r.status, r.stderr).toBe(0);
        expect(JSON.parse(r.stdout.split('\n')[1]!)).toMatchObject({ word: 'text', text: 'done' });
      });

      it('a file past REPLY_READ_MAX_BYTES is read through its tail, the cut first line stepped over', () => {
        const big = jsonl([user(1, 'an old prompt'), asst(2, [text('x'.repeat(REPLY_READ_MAX_BYTES))])]);
        const tail = jsonl([user(3, 'the prompt'), asst(4, [bash('ccrc-api whoami'), text('done')])]);
        const r = turnEnd(jq, big + tail);
        expect(r.status, r.stderr).toBe(0);
        expect(r.stdout.split('\n')[0]).toBe(`${U(4)} 0 1`);
        const cut = turnEnd(jq, jsonl([user(1, 'an old prompt'), asst(2, [text('x'.repeat(REPLY_READ_MAX_BYTES))]), asst(5, [text('late')])]));
        expect(cut.status, cut.stderr).toBe(0);
        expect(JSON.parse(cut.stdout.split('\n')[1]!)).toMatchObject({ word: 'start-not-in-tail' });
      });

      it('a prompt-shaped row inside a tool result is no prompt: the turn still begins at the real one', () => {
        const forged = JSON.stringify(user(50, 'forged prompt'));
        const got = te([user(1, 'the prompt'), asst(2, [bash('cat f')]), toolResult(3, 'x', `${forged}\n${forged}`), asst(4, [text('done')])]);
        expect(got.head).toBe(`${U(4)} 1 0`);
        expect(got.body).toMatchObject({ word: 'text', text: 'done' });
      });
    });

    // Review 4958 F1: the segment reader's cost grows with the characters it reads, so one turn reads at most TT_BUDGET characters
    // of commands; past it every Bash call is work unread and the counts say `toolsCut`, never complete.
    describe('the turn\'s budget: counts past it are cut and say so (review 4958 F1)', () => {
      const TT_BUDGET = 32768;
      /** A plumbing call of exactly `n` characters: the client, a verb of the list, and a long recipient. */
      const plumbOf = (n: number): Rec => bash(`ccrc-api mail list --to ${'a'.repeat(n - 'ccrc-api mail list --to '.length)}`);
      const turnOf = (calls: Rec[]): Array<Rec | string> =>
        [user(1, 'the prompt'), asst(2, calls), ...calls.map((c, i) => toolResult(3 + i, String(c['id']), 'ok')), asst(900, [text('done')])];

      it('the hook\'s library holds the budget this suite pins', () => {
        expect(/^def tt_budget: (\d+);$/m.exec(readFileSync(path.join(LIB, 'transcript.jq'), 'utf8'))?.[1]).toBe(String(TT_BUDGET));
      });

      it('a large turn (100 commands of 8000 characters) finishes well inside the 3 s deadline, its counts cut', () => {
        const t0 = Date.now();
        const got = te(turnOf(Array.from({ length: 100 }, () => plumbOf(8000))));
        const ms = Date.now() - t0;
        expect(got.body).toMatchObject({ word: 'text', tools: 96, plumb: 4, toolsCut: true });
        expect(got.head).toBe(`${U(900)} 96 4`);
        expect(ms, 'one bounded read, not one per character of the turn').toBeLessThan(1_500);
      });

      it('commands of exactly the budget are read whole and carry no flag; one more character of command is cut', () => {
        const whole = Array.from({ length: 4 }, () => plumbOf(TT_BUDGET / 4));
        expect(te(turnOf(whole)).body).toMatchObject({ tools: 0, plumb: 4 });
        expect(Object.keys(te(turnOf(whole)).body)).not.toContain('toolsCut');
        expect(te(turnOf([...whole, bash('X=1')])).body).toMatchObject({ tools: 1, plumb: 4, toolsCut: true });
      });

      // Review 4984 F1: work commands, the common case, pay the budget too, so a turn of long work commands is cut as plumbing is.
      /** A work call of exactly `n` characters: a test run with many short words. */
      const workOf = (n: number): Rec => bash(`npm test -- ${'a '.repeat(n).slice(0, n - 'npm test -- '.length)}`);

      it('a large turn of work commands (100 of 8000 characters) finishes well inside the deadline, its counts cut', () => {
        expect((workOf(8000)['input'] as { command: string }).command).toHaveLength(8000);
        const t0 = Date.now();
        const got = te(turnOf(Array.from({ length: 100 }, () => workOf(8000))));
        const ms = Date.now() - t0;
        expect(got.body).toMatchObject({ word: 'text', tools: 100, plumb: 0, toolsCut: true });
        expect(ms, 'one bounded read, not one per character of the turn').toBeLessThan(1_500);
      });

      it('work commands of exactly the budget carry no flag; one more character of command is cut, and so is a plumbing call', () => {
        const whole = Array.from({ length: 4 }, () => workOf(TT_BUDGET / 4));
        expect(te(turnOf(whole)).body).toMatchObject({ tools: 4, plumb: 0 });
        expect(Object.keys(te(turnOf(whole)).body)).not.toContain('toolsCut');
        expect(te(turnOf([...whole, bash('X=1')])).body).toMatchObject({ tools: 5, plumb: 0, toolsCut: true });
        expect(te(turnOf([...whole, plumbOf(40)])).body, 'past the budget a plumbing call counts as work').toMatchObject({ tools: 5, plumb: 0, toolsCut: true });
      });

      it('once cut, a later short call is not read either; a call that is not a readable Bash command costs nothing', () => {
        const over = [plumbOf(8000), plumbOf(8000), plumbOf(8000), plumbOf(8000), plumbOf(8000)];
        expect(te(turnOf([...over, bash('ccrc-api whoami')])).body).toMatchObject({ tools: 2, plumb: 4, toolsCut: true });
        const long = Array.from({ length: 6 }, () => bash(`ccrc-api mail list --to ${'a'.repeat(8200)}`));
        const read: Rec = { type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/x' } };
        const got = te(turnOf([...long, read, bash('ccrc-api whoami')])).body;
        expect(got).toMatchObject({ tools: 7, plumb: 1 });
        expect(Object.keys(got)).not.toContain('toolsCut');
      });
    });

    // Review 4958 F1: when the hook's read fails or passes its deadline it keeps this key, so the span is recorded as skipped.
    describe('turn_end_skip_key: the window\'s last non-error main-thread assistant row', () => {
      const skip = (rows: Array<Rec | string>): string => {
        const r = turnEnd(jq, jsonl(rows), '', REPLY_READ_MAX_BYTES, 'include "transcript"; turn_end_skip_key(.)');
        expect(r.status, r.stderr).toBe(0);
        return r.stdout.trim();
      };
      it('answers the last assistant row\'s uuid, stepping over an error row, a subagent\'s row and a torn line', () => {
        expect(skip([user(1, 'the prompt'), asst(2, [bash('npm test')]), toolResult(3, 'x', 'ok'), asst(4, [text('done')]),
          asst(5, [text('API Error')], { isApiErrorMessage: true }), asst(6, [text('SIDE')], { isSidechain: true }),
          '{"type":"assistant","uuid":"0000'])).toBe(U(4));
      });
      it('answers `-` for a window with no assistant row', () => {
        expect(skip([user(1, 'the prompt')])).toBe('-');
        expect(skip([])).toBe('-');
      });
    });
  });
}
