// THE PLUMBING GRAMMAR'S SETTLED FORMS (Collaboration 6.1 A, Task 1; D-9392): `turn_tools` in ccd/lib/transcript.jq reads each Bash
// call of a turn as work (`tools`) or plumbing (`plumb`). The fixture is the table of the forms §8.1 X2 settled: a heredoc, a
// here-string, a piped printf or echo, a `#` comment, a single `&`, and a substitution in an assignment. Each plumbing row has a
// work twin that differs in the one detail that makes it work. Every row runs through a one-turn transcript and the hook's own
// `jq -Rsr` shape, on every jq this machine has (the list the turn-reply suite uses, and `CCRC_TEST_JQ`).
import { describe, it, expect } from 'vitest';
import { accessSync, constants, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { mkTmp } from './tmpHelpers.js';
import { REPLY_READ_MAX_BYTES } from '../../shared/operatorMessages.js';
import { TURN_END_TEXT_MAX_BYTES } from '../../shared/continuity-reports.js';

const LIB = process.env['COLLAB_G_CCD_UNDER_TEST'] ? path.join(process.env['COLLAB_G_CCD_UNDER_TEST'], 'lib') : path.resolve(__dirname, '../../ccd/lib');
const PROG = 'include "transcript"; turn_end_report(.; $k; $id; $s; $m; $since)';
const dir = mkTmp('ccd-plumbing-grammar-');
const BASH = spawnSync('sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();

type Case = { name: string; command: string; plumb: boolean };
const CASES = JSON.parse(readFileSync(path.resolve(__dirname, 'fixtures/plumbing-grammar/cases.json'), 'utf8')) as Case[];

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

const U = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let seq = 0;

/** The counts of a turn whose only tool call is the Bash `command`. */
function countsOf(jq: string, command: string): { tools: number; plumb: number } {
  const rows = [
    { type: 'user', uuid: U(1), message: { role: 'user', content: 'the prompt' } },
    { type: 'assistant', uuid: U(2), message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${seq}`, name: 'Bash', input: { command } }] } },
    { type: 'user', uuid: U(3), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu${seq}`, content: 'ok' }] } },
    { type: 'assistant', uuid: U(4), message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } },
  ];
  const f = path.join(dir, `g${seq++}.jsonl`);
  writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
  const r = spawnSyncGroup(BASH, ['-c', 'tail -c "$3" -- "$2" | "$1" -L "$L" -Rsr --arg k "" --arg id lane-a-child --argjson s 7 --argjson m "$4" --argjson since null "$P"',
    '_', jq, f, String(REPLY_READ_MAX_BYTES), String(TURN_END_TEXT_MAX_BYTES)],
    { encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(dir, { ...process.env, L: LIB, P: PROG }, { systemd: true, tmux: true }) });
  expect(r.status, String(r.stderr)).toBe(0);
  const body = JSON.parse(String(r.stdout).split('\n').filter((l) => l !== '')[1]!) as { tools: number; plumb: number };
  return { tools: body.tools, plumb: body.plumb };
}

describe('the fixture is a table with a work twin beside every plumbing form', () => {
  it('has unique names and a work row for each family of plumbing rows', () => {
    expect(new Set(CASES.map((c) => c.name)).size).toBe(CASES.length);
    expect(CASES.filter((c) => c.plumb).length).toBeGreaterThanOrEqual(20);
    expect(CASES.filter((c) => !c.plumb).length).toBeGreaterThanOrEqual(30);
  });
});

for (const jq of jqBinaries()) {
  const version = spawnSync(jq, ['--version'], { encoding: 'utf8' }).stdout.trim() || 'unknown';
  describe(`the plumbing grammar's settled forms on ${version} (${jq})`, () => {
    for (const c of CASES) {
      it(`${c.plumb ? 'plumbing' : 'work'}: ${c.name}`, () => {
        expect(countsOf(jq, c.command)).toEqual(c.plumb ? { tools: 0, plumb: 1 } : { tools: 1, plumb: 0 });
      });
    }
  });
}

// The grammar's cost on the turn budget (Task 8, section 6.4): the longest heredoc form the grammar reads, a command at
// `tt_max` (8192 characters; a longer one is work unread), timed beside the short form. `tt_budget` (32768) admits four such
// calls in one turn, so a turn's worst case is four times the long median. Perf job only (D-6929).
describe.runIf(process.env['CCRC_PERF'] === '1')('the grammar\'s cost: a heredoc at the turn budget (CCRC_PERF=1 only)', () => {
  const head = 'ccrc-api mail ack 7 --json - <<\'EOF\'\n';
  const line = '{"fromId":"lane-a","note":"a long body line"}\n';
  const body = line.repeat(Math.floor((8192 - head.length - 'EOF'.length) / line.length));
  const long = `${head}${body}EOF`;
  const short = `${head}${line}EOF`;
  const timed = (jq: string, command: string): number => {
    const t: number[] = [];
    for (let i = 0; i < 11; i++) {
      const t0 = Date.now();
      expect(countsOf(jq, command)).toEqual({ tools: 0, plumb: 1 });
      t.push(Date.now() - t0);
    }
    return t.sort((x, y) => x - y)[5]!;
  };
  for (const jq of jqBinaries()) {
    it(`${jq}: the long form stays uncut and plumbing, and reports its median beside the short form's`, () => {
      expect(long.length).toBeLessThanOrEqual(8192);
      const s = timed(jq, short);
      const l = timed(jq, long);
      console.log(`plumbing grammar perf (${jq}): short median ${s} ms, budget-length heredoc (${long.length} chars) median ${l} ms`);
      expect(l).toBeLessThan(5000);
    });
  }
});
