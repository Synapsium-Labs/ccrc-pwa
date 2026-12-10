// Collaboration G (design 2026-12-01 §8; plan 2026-12-04 Task 8): the proof that G changes no behaviour. G stores `deny` and
// `loop` reports, answers `turn-end` with no act, writes three new marker fields (`tools`, `plumb`, `loop`), and asks a
// capability word no server advertises. Each case below is one surface a session or the operator can see, measured against
// `main` at the plan's base (f9c958b251): the readings, the other readers of the report table, the marker's readers, the hook's
// stdout (golden outputs recorded from main's own hook), the mail tables, and the Shadow lanes card. Fixture HOMEs only; no
// git, no live box, no live server.
//
// The golden outputs: `fixtures/collab-g-golden/stdout.json` holds what main's hook printed for each scenario below, with the
// fixture HOME written `<HOME>`. To record them again, point `COLLAB_G_HOOK_UNDER_TEST` at a copy of main's `ccd/session-hook.sh`
// (in its own `ccd/` tree) and `COLLAB_G_GOLDEN_RECORD` at a scratch file; the golden case then writes that file instead of
// comparing, and the fixture is copied from it by hand.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { ID_GATE_TOKEN, appFor, recorder, seedRow } from './idGateFixture.js';
import type { CoordStore } from '../src/coord/store.js';
import type { OperatorModelStore } from '../src/operatorModel/store.js';
import { hookReportOf } from '../src/continuity/hookReports.js';
import { insertHookReport, modelSwitchesSince, readerEventsSinceStart, witnessesFor } from '../src/continuity/hookReportStore.js';
import { readersRunningReadingOf } from '../src/continuity/renewalReadings.js';
import { softRenewalMay, type SoftInputs } from '../src/continuity/softRenewal.js';
import { readTurnMarkMeasured } from '../src/turnmark.js';
import { localIO } from '../src/io.js';
import { mailTurnIdle, type MailTurnMode } from '../src/turnidle.js';
import { stallMarkView, type TurnMarkRead } from '../src/coord/stall.js';
import { TOOL_NAME_MAX, type HookReport } from '../../shared/continuity-reports.js';
import { LANE_ARM_LANES } from '../../shared/lane-arm.js';

const ID = 'lane-a-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const KEY = 'cd'.repeat(32);
const DAY = 86_400_000;

// ---------------------------------------------------------------------------------------------------------------------------
// The report table's readers. A generation with `deny`, `loop` and unknown-kind rows stored reads as the same generation without
// them: the reader count, the soft-renewal answer, the witnesses and the model switches.
// ---------------------------------------------------------------------------------------------------------------------------
const mem = (): DatabaseSync => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE continuity_hook_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, sessionId TEXT NOT NULL, kind TEXT NOT NULL, key TEXT, agentId TEXT, detail TEXT, at INTEGER NOT NULL, receivedAt INTEGER NOT NULL);
    CREATE TABLE continuity_starts (id INTEGER PRIMARY KEY, receivedAt INTEGER NOT NULL);
    INSERT INTO continuity_starts (id, receivedAt) VALUES (1, 100);`);
  return db;
};
const rep = (b: Record<string, unknown>): HookReport => {
  const v = hookReportOf(b);
  if (!v.ok) throw new Error(`fixture body does not narrow: ${v.field}`);
  return v.report;
};
/** A generation main already reads: a witness, a reader that started and one that started and stopped, a model switch. */
const MAIN_ROWS: Array<[Record<string, unknown>, number]> = [
  [{ kind: 'witness', key: KEY, tool: 'mcp__door__card', agentId: 'agent-1', at: 110 }, 110],
  [{ kind: 'reader-start', agentId: 'agent-1', agentType: 'reader', at: 120 }, 120],
  [{ kind: 'reader-start', agentId: 'agent-2', agentType: 'reader', at: 130 }, 130],
  [{ kind: 'reader-stop', agentId: 'agent-2', at: 140 }, 140],
  [{ kind: 'model-switch', how: 'switched', from: 'model-a', to: 'model-b', at: 150 }, 150],
];
/** G's rows, interleaved at the times between them. */
const G_ROWS: Array<[Record<string, unknown>, number]> = [
  [{ kind: 'deny', arm: 'graph-gate', tool: 'Grep', rule: null, at: 115 }, 115],
  [{ kind: 'loop', fp: '0123456789abcdef', n: 3, source: 'deny', tool: 'Grep', firstAt: 115, lastAt: 125 }, 125],
  [{ kind: 'deny', arm: 'forbidden-call', tool: 'Bash', rule: 'prune', at: 135 }, 135],
];
const generation = (withG: boolean, unknownKind: boolean): DatabaseSync => {
  const db = mem();
  const all = [...MAIN_ROWS, ...(withG ? G_ROWS : [])].sort((a, b) => a[1] - b[1]);
  for (const [b, receivedAt] of all) {
    const w = insertHookReport(db, ID, rep({ at: receivedAt, ...b }), receivedAt);
    if (!w.ok) throw new Error(w.detail);
  }
  // A kind no build has a reader for yet (a later section's, or a newer server's under a rollback): written straight to the table.
  if (unknownKind) db.prepare("INSERT INTO continuity_hook_reports (sessionId, kind, key, detail, at, receivedAt) VALUES (?, 'section-3-kind', 'k', '{}', 145, 145)").run(ID);
  return db;
};
const soft = (readersRunning: SoftInputs['readersRunning']): SoftInputs => ({
  role: 'worker', hibernateHold: { held: false }, readersRunning,
  operatorQuietObservedMs: { kind: 'measured', value: DAY }, placeHiddenObservedMs: { kind: 'not-applicable' },
  mode: 'when-away', dueSinceObservedMs: 0, generationAgeObservedMs: 10 * DAY, holdOffUntilObservedMs: null,
  softRenewalsInWindow: 0, overlordOutsideActive: false,
});

/** The store's own row ids, dropped: G's rows take ids between main's, and no reader decides by an id's value. */
const noIds = (v: unknown): unknown => Array.isArray(v) ? v.map(noIds)
  : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id').map(([k, x]) => [k, noIds(x)])) : v;

describe('the readings: G\'s rows and an unknown kind leave every reader of the report table where main has it', () => {
  const readings = (db: DatabaseSync) => {
    const events = readerEventsSinceStart(db, ID, 1);
    const readers = readersRunningReadingOf(events.ok ? { ok: true, value: events.value } : { ok: false, detail: events.detail }, 1_000);
    return noIds({ events, readers, soft: softRenewalMay(soft(readers)), witnesses: witnessesFor(db, ID, KEY, 1_000), switches: modelSwitchesSince(db, ID, 0) }) as {
      readers: unknown; soft: unknown; witnesses: { ok: boolean; value?: Array<{ agentId: string }> }; switches: { ok: boolean; value?: unknown[] };
    };
  };

  it('main\'s generation reads one reader running, a soft renewal that waits for it, one witness and one switch', () => {
    const r = readings(generation(false, false));
    expect(r.readers).toEqual({ kind: 'measured', value: 1 });
    expect(r.soft).toEqual({ start: false, waitFor: 'readers' });
    expect(r.witnesses.value?.map((w) => w.agentId)).toEqual(['agent-1']);
    expect(r.switches.value).toHaveLength(1);
  });
  for (const [label, withG, unknownKind] of [['deny and loop rows', true, false], ['an unknown kind', false, true], ['both', true, true]] as const) {
    it(`with ${label} stored, every reading is the same`, () => {
      expect(readings(generation(withG, unknownKind))).toEqual(readings(generation(false, false)));
    });
  }
  it('with no reader running, the soft renewal starts with and without G\'s rows', () => {
    const quiet = (withG: boolean): DatabaseSync => {
      const db = generation(withG, withG);
      const w = insertHookReport(db, ID, rep({ kind: 'reader-stop', agentId: 'agent-1', at: 160 }), 160);
      if (!w.ok) throw new Error(w.detail);
      return db;
    };
    expect(readings(quiet(true))).toEqual(readings(quiet(false)));
    expect(readings(quiet(true)).soft).toEqual({ start: true });
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// The marker's readers. A line with `tools`, `plumb` and `loop` reads exactly as the same line without them, so the mail gate and
// the stall lane, which read only the parsed mark, decide the same. The largest line the hook can write still reads.
// ---------------------------------------------------------------------------------------------------------------------------
describe('the marker: G\'s three fields change no read and no decision', () => {
  let home: string;
  beforeEach(() => { home = mkTmp('ccrc-collab-g-mark-'); });
  afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });
  const read = async (line: Record<string, unknown>): Promise<TurnMarkRead> => {
    fs.writeFileSync(path.join(home, `${ID}.turn.json`), `${JSON.stringify(line)}\n`);
    return readTurnMarkMeasured(localIO, home, ID, UUID, { startedAt: 0 });
  };
  const base = (state: 'working' | 'done' | 'failed'): Record<string, unknown> => ({
    v: 1, sessionId: UUID, state, event: state === 'working' ? 'UserPromptSubmit' : state === 'done' ? 'Stop' : 'StopFailure',
    at: 2_000, turnAt: 1_000, stopAt: state === 'working' ? null : 2_000, bg: 0, bgKinds: '', bgIds: '',
    err: state === 'failed' ? 'server_error' : null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', crons: -1,
    failAts: state === 'failed' ? [2_000] : [],
  });
  const G = { tools: 7, plumb: 3, loop: { fp: '0123456789abcdef', n: 3, source: 'deny', tool: 'Bash', firstAt: 1_500, lastAt: 1_900 } };
  /** The largest line the hook writes: every bounded field at its bound (the program's `fitk`, `fiti` and failAts cuts, an err
   *  at the reader's 64), nine-digit counts, and a loop whose tool is the longest name a report may carry. */
  const largest = (withG: boolean): Record<string, unknown> => {
    const kinds = Array.from({ length: 22 }, (_, i) => `kind-${String.fromCharCode(97 + i)}-x`).join(',').slice(0, 199);
    const ids = Array.from({ length: 8 }, (_, i) => `${String(i)}`.repeat(64)).join(',');
    return {
      ...base('failed'), err: 'e'.repeat(64), bg: 99, bgKinds: kinds, bgIds: ids, lostBg: 99, lostKinds: kinds, lostIds: ids,
      restartAt: 1_999, crons: 99, failAts: Array.from({ length: 8 }, (_, i) => 9_000_000_000_000 + i), at: 9_000_000_000_007,
      ...(withG ? { tools: 999_999_999, plumb: 999_999_999, loop: { ...G.loop, n: 999_999_999, tool: 'x'.repeat(TOOL_NAME_MAX), firstAt: 9_000_000_000_000, lastAt: 9_000_000_000_007 } } : {}),
    };
  };

  for (const state of ['working', 'done', 'failed'] as const) {
    it(`a ${state} line reads the same with and without them`, async () => {
      const without = await read(base(state));
      expect(without.ok).toBe(true);
      expect(await read({ ...base(state), ...G })).toEqual(without);
    });
  }
  it('the largest line the hook can write reads, and reads as the same line without them', async () => {
    const without = await read(largest(false));
    expect(without.ok, 'the base line reads').toBe(true);
    expect(Buffer.byteLength(JSON.stringify(largest(true))), 'under the reader\'s 4096-byte cap').toBeLessThan(4096);
    expect(await read(largest(true))).toEqual(without);
  });
  it('the mail gate decides the same in every mode, and the stall lane\'s view of the mark is the same', async () => {
    for (const state of ['working', 'done', 'failed'] as const) {
      const a = await read(base(state)), b = await read({ ...base(state), ...G });
      for (const mode of ['strict', 'shell', 'busy-shadow', 'busy'] as MailTurnMode[]) {
        for (const status of ['idle', 'busy', 'shell', 'waiting']) {
          const live = { status, statusUpdatedAt: 1_000 };
          expect(mailTurnIdle(live, b.ok ? b : null, 100_000, 5_000, mode), `${state} ${mode} ${status}`)
            .toEqual(mailTurnIdle(live, a.ok ? a : null, 100_000, 5_000, mode));
        }
      }
      for (const live of [{ ok: true, word: 'idle', since: 3_000 }, { ok: true, word: 'busy', since: 500 }] as const) {
        expect(a.ok && b.ok && stallMarkView(b, live)).toEqual(a.ok && stallMarkView(a, live));
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// The session's view: the hook's stdout for each event, on a dispatched child's row and on a plain row, is byte-identical to
// what main's hook printed. Every scenario runs with `work-state-v1` advertised, so a slot that printed would show here.
// ---------------------------------------------------------------------------------------------------------------------------
// A mutation run, and a recording, point this at another copy of `ccd/session-hook.sh`; nothing else sets it.
const HOOK = process.env['COLLAB_G_HOOK_UNDER_TEST'] ?? path.resolve(__dirname, '../../ccd/session-hook.sh');
const RECORD = process.env['COLLAB_G_GOLDEN_RECORD'];
const GOLDEN = path.resolve(__dirname, 'fixtures/collab-g-golden/stdout.json');
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const AGENT = 'a0000000000000001';
const TU = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** One turn: a prompt, a work call and a plumbing call, then the reply's text. */
const TURN_ROWS = [
  { type: 'user', uuid: TU(1), message: { role: 'user', content: 'the prompt' } },
  { type: 'assistant', uuid: TU(2), message: { role: 'assistant', stop_reason: 'tool_use', content: [
    { type: 'tool_use', id: 'c1', name: 'Bash', input: { command: 'npm test' } },
    { type: 'tool_use', id: 'c2', name: 'Bash', input: { command: '~/.local/bin/ccrc-api mail inbox' } }] } },
  { type: 'user', uuid: TU(3), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'c1', content: 'ok' }] } },
  { type: 'assistant', uuid: TU(4), message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } },
];
type Scenario = { readonly name: string; readonly payloads: (tx: string) => object[] };
const common = (tx: string): object => ({ session_id: UUID, transcript_path: tx, cwd: path.join('/rig', 'work') });
const pre = (tx: string, model: string): object => ({ ...common(tx), hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'toolu_01',
  tool_input: { description: 'x', prompt: 'p', model } });
/** Each scenario's payloads run in order in one HOME; the golden output is the last one's stdout. */
const SCENARIOS: readonly Scenario[] = [
  { name: 'PreToolUse allowed', payloads: (tx) => [pre(tx, 'opus')] },
  { name: 'PreToolUse denied', payloads: (tx) => [pre(tx, 'fable')] },
  { name: 'PreToolUse denied, the third repeat (the loop report)', payloads: (tx) => [pre(tx, 'fable'), pre(tx, 'fable'), pre(tx, 'fable')] },
  { name: 'PostToolUse', payloads: (tx) => [pre(tx, 'fable'), { ...common(tx), hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_use_id: 'toolu_01', tool_input: {}, tool_response: {} }] },
  { name: 'Stop', payloads: (tx) => [{ ...common(tx), hook_event_name: 'UserPromptSubmit', prompt: 'the prompt' }, { ...common(tx), hook_event_name: 'Stop', stop_hook_active: false }] },
  { name: 'SubagentStop', payloads: (tx) => [{ ...common(tx), hook_event_name: 'SubagentStop', agent_id: AGENT, agent_type: 'general-purpose', stop_hook_active: false }] },
  ...['compact', 'resume', 'clear'].map((source) => ({ name: `SessionStart ${source}`, payloads: (tx: string) => [{ ...common(tx), hook_event_name: 'SessionStart', source }] })),
];
const ROWS = ['child', 'plain'] as const;

/** Runs one scenario on one row in a fresh fixture HOME; the stdout of its last payload, with the HOME written `<HOME>`. */
function stdoutOf(row: (typeof ROWS)[number], s: Scenario): string {
  const home = mkTmp('ccrc-collab-g-golden-');
  try {
    const reg = path.join(home, '.cc-sessions');
    fs.mkdirSync(reg, { recursive: true });
    fs.writeFileSync(path.join(reg, `${ID}.generation`), GENERATION);
    if (row === 'child') fs.writeFileSync(path.join(reg, `${ID}.child`), '11\n');
    for (const d of ['bin', '.local/bin', '.ccrc']) fs.mkdirSync(path.join(home, d), { recursive: true });
    fs.writeFileSync(path.join(home, 'bin', 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(home, '.local', 'bin', 'ccrc-api'), [
      '#!/bin/sh', '[ "$1 $2" = "sessions report" ] || exit 3', 'cat >/dev/null', 'printf "{\\"ok\\":true}\\n"', 'echo "http 200" >&2', 'exit 0',
    ].join('\n') + '\n', { mode: 0o755 });
    fs.writeFileSync(path.join(home, '.ccrc', 'server-caps'), `at ${Math.floor(Date.now() / 1000)}\ncaps work-state-v1\nend\n`);
    const tx = path.join(home, 'transcript.jsonl');
    fs.writeFileSync(tx, TURN_ROWS.map((r) => JSON.stringify(r)).join('\n') + '\n');
    let out = '';
    for (const p of s.payloads(tx)) {
      const r = spawnSyncGroup('bash', [HOOK], {
        input: JSON.stringify(p), encoding: 'utf8', timeout: 30_000, cwd: home,
        env: {
          ...process.env, HOME: home, PATH: `${path.join(home, 'bin')}:${process.env['PATH'] ?? ''}`,
          TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION,
        },
      });
      expect(r.error, 'the spawn itself did not fail').toBeUndefined();
      expect(r.status, 'the hook contract: exit 0 on every path').toBe(0);
      out = String(r.stdout);
    }
    return out.split(home).join('<HOME>');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

describe('the session\'s view: the hook prints what main\'s hook printed, for every event, on a child row and a plain row', () => {
  const golden = (): Record<string, string> => (JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) as { outputs: Record<string, string> }).outputs;
  if (RECORD !== undefined) {
    it('records the outputs (a recording run, never CI)', () => {
      const outputs: Record<string, string> = {};
      for (const row of ROWS) for (const s of SCENARIOS) outputs[`${row}: ${s.name}`] = stdoutOf(row, s);
      fs.writeFileSync(RECORD, `${JSON.stringify({ base: 'f9c958b251', home: '<HOME>', outputs }, null, 2)}\n`);
    });
    return;
  }
  it('the fixture holds exactly these scenarios, and the denied ones print a deny', () => {
    const keys = ROWS.flatMap((row) => SCENARIOS.map((s) => `${row}: ${s.name}`));
    expect(Object.keys(golden()).sort()).toEqual([...keys].sort());
    for (const row of ROWS) expect(golden()[`${row}: PreToolUse denied`]).toContain('"permissionDecision":"deny"');
  });
  for (const row of ROWS) {
    for (const s of SCENARIOS) {
      it(`${row}: ${s.name}`, () => {
        expect(stdoutOf(row, s)).toBe(golden()[`${row}: ${s.name}`]);
      });
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------------------
// Mail. A turn-end, a deny and a loop through the real door leave the mail, the deliveries, the run events and the feed as they
// were: G stores two report rows and writes nothing else.
// ---------------------------------------------------------------------------------------------------------------------------
describe('mail: G\'s three reports through the real door write no mail, delivery, run event or feed row', () => {
  let home: string;
  let app: FastifyInstance | undefined;
  let coord: CoordStore | undefined;
  beforeEach(() => {
    home = mkTmp('ccrc-collab-g-mail-');
    seedRow(home, ID, { uuid: UUID, project: 'project-a' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    if (app) await app.close();
    app = undefined;
    coord?.db.close();
    coord = undefined;
    removeTmpFixtures();
  });
  const operatorModel = {} as unknown as OperatorModelStore;
  const snapshot = (): Record<string, unknown[]> => Object.fromEntries(['mail', 'mail_deliveries', 'run_events', 'feed_events']
    .map((t) => [t, coord!.db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));

  it('the three reports are answered 200; two report rows are stored and every other table is unchanged', async () => {
    const r = await appFor(home, recorder().run, { operatorModel });
    app = r.app;
    coord = r.coord;
    await app.ready();
    const before = snapshot();
    for (const b of [
      { kind: 'turn-end', word: 'text', text: 'Done: the suite is green.', truncated: false, stopAt: 1_000, tools: 4, plumb: 2 },
      { kind: 'deny', arm: 'graph-gate', tool: 'Grep', rule: null },
      { kind: 'loop', fp: '0123456789abcdef', n: 3, source: 'deny', tool: 'Grep', firstAt: 900, lastAt: 1_000 },
    ]) {
      const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/report`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
        payload: { fromId: ID, fromUuid: UUID, at: 1_000, ...b } });
      expect(res.statusCode, b.kind).toBe(200);
    }
    expect(snapshot()).toEqual(before);
    expect((coord.db.prepare('SELECT kind FROM continuity_hook_reports ORDER BY id').all() as Array<{ kind: string }>).map((x) => x.kind)).toEqual(['deny', 'loop']);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// No lane row: G arms nothing (§8: each later PR brings its own Shadow lanes row).
// ---------------------------------------------------------------------------------------------------------------------------
// Section 3 brings its own row, `work-state` (D-9393), seeded shadow: it is the one such row so far, named here.
describe('no lane row', () => {
  it('no Shadow lanes row names a deny, a loop or a turn end; the work state\'s is section 3\'s own', () => {
    expect(LANE_ARM_LANES.filter((l) => /deny|loop|turn-end|work-state|collab/.test(l))).toEqual(['work-state']);
  });
});
