// Collaboration section 3, Task 9 (plan 2026-12-05-overlord-collab-work-state, section 9 and Review Focus 1): while the
// work-state Shadow lanes row is shadow, the session hook prints nothing of the state. For SessionStart `compact`, `resume`
// and `clear`, on a `.child` registry row and a plain one, the hook's stdout through the REAL door (a Fastify app over a real
// CoordStore that the real `ccrc-api` client reaches over HTTP) with a state stored is byte-identical to its stdout with no
// state stored, and to its stdout with `work-state-v1` unlisted in the cap file. A positive control flips the row live and
// shows the same harness does print, so the equalities are not the harness failing to reach the door.
// Fixture HOMEs only; the hook and the client run in them, never the live HOME.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerWorkStateRoutes } from '../src/continuity/workStateRoutes.js';
import { renderServerCaps, SERVER_CAPS, SERVER_CAPS_FILE } from '../../shared/api.js';
import { CCRC_API, ghContainedEnv, harnessBin } from './ccdWsHelpers.js';
import { writeClientHome } from './ccrcApiClient.js';
import { storedRun } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const HOOK = path.resolve(__dirname, '../../ccd/session-hook.sh');
const TOKEN = 'f'.repeat(64);
const ID = 'lane-a-project-a';
const COORD = 'lane-c-project-a';
const UUID = '00000000-0000-4000-8000-000000000001';
const GENERATION = '0189abcd-1234-5678-9abc-0123456789ab';
const WORD = 'work-state-v1';
const PREFIX = 'ccrc-work-state: ';
const GOAL = 'ship the shadow proof';

let home: string;
let coord: CoordStore;
let app: FastifyInstance;
let variant: 'child' | 'plain';
let runId: number;

const reg = (...p: string[]): string => path.join(home, '.cc-sessions', ...p);
const nowS = (): number => Math.floor(Date.now() / 1000);
const writeCaps = (words: readonly string[]): void => {
  fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  fs.writeFileSync(path.join(home, '.ccrc', SERVER_CAPS_FILE), renderServerCaps(words, nowS()));
};

const setup = async (v: 'child' | 'plain'): Promise<void> => {
  variant = v;
  home = mkTmp('ccrc-ws-shadow-home-');
  coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  runId = storedRun(coord, { state: 'working', sessionId: ID, claimedBy: COORD });
  app = Fastify({ logger: false });
  registerWorkStateRoutes(app, {
    coord, db: coord.db, mailToken: () => TOKEN, authEnabled: true,
    sessionAuth: () => ({ allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    attributeReader: async (id, uuid) => (id === ID && uuid === UUID ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'not the live uuid' }),
    setterStamp: async () => ({ kind: 'measured', incarnation: 'inc-1' }),
    cardRegistry: { childMark: async () => (variant === 'child' ? { kind: 'child', runId } : { kind: 'none' }) },
    laneArmSetting: (lane) => coord.laneArmSetting(lane),
    now: () => Date.now(),
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  writeClientHome(home, `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`, TOKEN);
  const bin = harnessBin(home);
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\necho "cc-${ID}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'ccrc-api'), `#!/bin/sh\nexec "${CCRC_API}" "$@"\n`, { mode: 0o755 });
  fs.mkdirSync(reg(), { recursive: true });
  fs.writeFileSync(reg(`${ID}.generation`), GENERATION);
  fs.writeFileSync(reg(`${ID}.uuid`), `${UUID}\n`);
  if (v === 'child') fs.writeFileSync(reg(`${ID}.child`), '11\n');
  writeCaps(SERVER_CAPS);
};

/** The hook's stdout for one SessionStart source. Async: the door listens in THIS process. */
const hook = (source: string): Promise<string> => new Promise((resolve, reject) => {
  const env = ghContainedEnv(home, { ...process.env, HOME: home });
  Object.assign(env, { TMUX_PANE: '%1', CLAUDE_CODE_SESSION_ID: UUID, CLAUDE_PID: '4242', CCRC_SESSION_GENERATION: GENERATION });
  const c = spawn('bash', [HOOK], { env, stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  c.stdout.on('data', (d) => { out += String(d); });
  c.on('error', reject);
  c.on('close', (code) => { expect(code, 'the hook contract: exit 0').toBe(0); resolve(out); });
  c.stdin.end(JSON.stringify({
    session_id: UUID, transcript_path: path.join('/rig', `${UUID}.jsonl`), cwd: path.join('/rig', 'work'),
    hook_event_name: 'SessionStart', source,
  }));
});

const store = async (): Promise<void> => {
  const r = await app.inject({
    method: 'POST', url: `/api/sessions/${ID}/work-state`, headers: { 'x-ccrc-mail-token': TOKEN },
    payload: { byId: ID, byUuid: UUID, goal: GOAL },
  });
  expect([r.statusCode, r.body]).toMatchObject([202, expect.any(String)]);
};

afterEach(async () => {
  await app.close();
  coord.db.close();
  removeTmpFixtures();
});

describe.each(['child', 'plain'] as const)('shadow prints nothing: on a %s registry row', (v) => {
  beforeEach(async () => { await setup(v); });

  it('the work-state row is seeded shadow', () => {
    expect(coord.laneArmSetting('work-state')).toMatchObject({ kind: 'row', choice: 'shadow' });
  });

  for (const source of ['compact', 'resume', 'clear']) {
    it(`SessionStart ${source}: stdout with a state stored is byte-identical to none stored, and to the word unlisted`, async () => {
      const none = await hook(source);
      await store();
      const stored = await hook(source);
      expect(stored, 'a stored state moves no byte while the row is shadow').toBe(none);
      expect(stored).not.toContain(PREFIX);
      expect(stored).not.toContain(GOAL);
      writeCaps(SERVER_CAPS.filter((w) => w !== WORD));
      const unlisted = await hook(source);
      expect(unlisted, 'the word unlisted moves no byte either').toBe(none);
    });
  }

  it('the control: the same harness prints the state once the row is live (compact on a plain row is a coordinator, which the card carries)', async () => {
    await store();
    coord.setLaneArm('work-state', 'live', 1);
    for (const source of ['compact', 'resume', 'clear']) {
      const out = await hook(source);
      const expectPrint = !(source === 'compact' && v === 'plain');
      expect(out.includes(PREFIX) && out.includes(GOAL), `${source} on a ${v} row`).toBe(expectPrint);
    }
  });

  // The cost measure (plan Task 12; CCRC_PERF=1 only, as every wall-clock case): SessionStart `compact` with the word
  // unlisted (main's path: the slot is never asked), with the row shadow and with it live, and `startup` with and without
  // the word, which must not ask at all. It prints the medians for the task note and asserts no wall-clock budget.
  it.runIf(process.env['CCRC_PERF'] === '1')('the cost: compact unlisted, shadow and live, and startup, medians of 15 runs', async () => {
    await store();
    // The modes interleave round by round, so a box whose load drifts during the run moves every mode alike.
    const modes = {
      compactUnlisted: { source: 'compact', listed: false, live: false }, startupUnlisted: { source: 'startup', listed: false, live: false },
      compactShadow: { source: 'compact', listed: true, live: false }, startupListed: { source: 'startup', listed: true, live: false },
      compactLive: { source: 'compact', listed: true, live: true },
    } as const;
    const times: Record<keyof typeof modes, number[]> = { compactUnlisted: [], startupUnlisted: [], compactShadow: [], startupListed: [], compactLive: [] };
    for (let round = 0; round < 16; round++) {
      for (const [name, m] of Object.entries(modes) as [keyof typeof modes, (typeof modes)[keyof typeof modes]][]) {
        writeCaps(m.listed ? SERVER_CAPS : SERVER_CAPS.filter((w) => w !== WORD));
        coord.setLaneArm('work-state', m.live ? 'live' : 'shadow', round + 1);
        const s = process.hrtime.bigint();
        await hook(m.source);
        if (round > 0) times[name].push(Number(process.hrtime.bigint() - s) / 1e6);   // round 0 is a warm-up, discarded
      }
    }
    const median = (t: number[]): number => [...t].sort((a, b) => a - b)[7]!;
    const [compactUnlisted, startupUnlisted, compactShadow, startupListed, compactLive] = [times.compactUnlisted, times.startupUnlisted,
      times.compactShadow, times.startupListed, times.compactLive].map(median) as [number, number, number, number, number];
    writeCaps(SERVER_CAPS);
    process.stderr.write(`work-state cost (${v} row, ms, median of 15): compact unlisted ${compactUnlisted.toFixed(1)}, shadow `
      + `${compactShadow.toFixed(1)}, live ${compactLive.toFixed(1)}; startup unlisted ${startupUnlisted.toFixed(1)}, listed ${startupListed.toFixed(1)}\n`);
    expect(await hook('startup')).not.toContain(PREFIX);
  }, 300_000);
});
