// Collaboration section 2, Task 6: the turn-end report's door, through the REAL route (fastify inject) over a REAL store. The
// act itself (`turnReportAct`) is pinned in coord-turn-report-act.test.ts; here the door's arm is: the refusals G's door
// already made, the verdict's answer word, the shadow feed line after the commit, and that no answer, feed line or log line
// carries the reply's text. Plan docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md, Task 6.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { TURN_REPORT_LANE } from '../../shared/lane-arm.js';
import type { SecretMasker } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import type { TurnMarkRead } from '../src/coord/stall.js';
import { CoordStore } from '../src/coord/store.js';
import { registerContinuityRoutes, type ContinuityRouteDeps } from '../src/continuity/routes.js';
import { CARD_REGISTRY_UNREAD } from '../src/continuity/card.js';
import type { ChildMark } from '../../shared/api.js';
import { ID_GATE_TOKEN } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const WORKER = 'worker-a';
const UUID = '11111111-2222-3333-4444-555555555555';
const COORD = 'coord-a';
const SPOKEN = 'zq-unique-door-marker-5521';
const NOW = 1_800_000_000_000;

let app: FastifyInstance | undefined;
let coord: CoordStore | undefined;
let warns: string[];
let notices: Array<{ event: Record<string, unknown>; mode: string; opts: Record<string, unknown> | undefined }>;
let mark: ChildMark | typeof CARD_REGISTRY_UNREAD;
let marker: TurnMarkRead;
let withPort: boolean;
let maskThrows: boolean;
let withStore: boolean;
let portThrows: boolean;

beforeEach(() => {
  warns = [];
  notices = [];
  mark = { kind: 'none' };
  withPort = true;
  maskThrows = false;
  withStore = true;
  portThrows = false;
  vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { warns.push(a.map(String).join(' ')); });
});
afterEach(async () => {
  vi.restoreAllMocks();
  if (app) await app.close();
  app = undefined;
  coord?.db.close();
  coord = undefined;
  removeTmpFixtures();
});

const okMark = (stopAt: number, bgKinds: string[] = []): TurnMarkRead => ({
  ok: true, sessionId: 'u', state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10, stopAt,
  bg: 0, bgKinds, bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], crons: 0, graceUntil: null,
});

/** The continuity routes alone on a real store; the registry reads and the marker port are stubs the test steers. */
async function open(attribute: ContinuityRouteDeps['attribute'] = async () => ({ ok: true })): Promise<FastifyInstance> {
  coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-turn-report-door-'), '.ccrc', 'coord.db')));
  const a = Fastify({ logger: false });
  const unasked = async (): Promise<never> => { throw new Error('the turn-end arm reads no such port'); };
  registerContinuityRoutes(a, {
    coord: withStore ? coord : undefined, mailToken: () => ID_GATE_TOKEN, wall: () => NOW, attribute, attributeReader: unasked, setterStamp: unasked,
    cardRegistry: { childMark: async () => mark, incarnation: unasked, declaredIntent: () => false },
    notice: ((event, mode, opts) => { notices.push({ event: event as unknown as Record<string, unknown>, mode, opts: opts as Record<string, unknown> | undefined });
      return { recorded: true } as never; }),
    ...(withPort ? { turnMark: async (): Promise<TurnMarkRead> => { if (portThrows) throw new Error('marker read failed'); return marker; } } : {}),
    // A masker that fails with the text it was handed in its message: the worst error the act can raise.
    ...(maskThrows ? { masker: { maskText: (t: string): string => { throw new Error(`cannot mask ${t}`); } } as unknown as SecretMasker } : {}),
  });
  await a.ready();
  app = a;
  return a;
}

const TURN = { kind: 'turn-end', word: 'text', text: `${SPOKEN} done`, truncated: false, stopAt: 5_000, sinceAt: 4_900, tools: 2, plumb: 0 };
const post = (b: Record<string, unknown>, id = WORKER) =>
  app!.inject({ method: 'POST', url: `/api/sessions/${id}/report`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
    payload: { fromId: id, fromUuid: UUID, at: 5_001, ...TURN, ...b } });
const verdictOf = (res: { statusCode: number; json: () => unknown }): [number, unknown] => [res.statusCode, (res.json() as { verdict?: string }).verdict];

function workingRun(over: { worker?: string; coordinator?: string; program?: string; kind?: 'work' | 'review' } = {}): number {
  const s = coord!;
  const r = s.openRun({ program: over.program ?? 'prog-a', title: 'turn report', project: 'project-a', wave: 1, waveOf: 1,
    claimedBy: over.coordinator ?? COORD, ...(over.kind === undefined ? {} : { kind: over.kind }) }) as { id: number };
  s.dispatchRun({ runId: r.id, sessionId: over.worker ?? WORKER, workspace: 'ws-a', branch: 'ws/ws-a', resumed: false, clearedAt: null, items: [] });
  expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
  s.db.prepare('UPDATE runs SET dispatchedAt = 1000 WHERE id = ?').run(r.id);
  return r.id;
}
const live = (): void => { coord!.setLaneArm(TURN_REPORT_LANE, 'live', 5); };
const reports = (run: number): { toId: string; state: string }[] =>
  coord!.db.prepare("SELECT m.toId AS toId, d.state AS state FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.runId = ? AND m.subject = 'turn-report' ORDER BY m.id")
    .all(run) as never;
const details = (run: number): string[] =>
  (coord!.db.prepare("SELECT detail FROM run_events WHERE runId = ? AND detail LIKE 'turn-report%' ORDER BY id").all(run) as { detail: string }[]).map((r) => r.detail);
const feedLines = (): number => notices.filter((n) => n.event['title'] === 'turn report (shadow)').length;

describe('the turn-end door: the refusals stay G\'s', () => {
  it('another session\'s report, a failed attribution, and a malformed body are refused, and nothing is written', async () => {
    await open(async (id) => (id === 'stale-a' ? { ok: false, error: 'stale-uuid', detail: 'x' } : { ok: true }));
    const run = workingRun(); live();
    const other = await post({ fromId: 'worker-b' });
    expect([other.statusCode, (other.json() as { error: string }).error]).toEqual([403, 'not-owner']);
    const stale = await post({}, 'stale-a');
    expect(stale.statusCode).toBe(403);
    for (const bad of [{ word: 'empty' }, { stopAt: '5000' }, { text: 'x'.repeat(16 * 1024 + 1) }]) {
      const res = await post(bad);
      expect([res.statusCode, (res.json() as { error: string }).error], JSON.stringify(Object.keys(bad))).toEqual([400, 'bad-request']);
    }
    expect(details(run)).toEqual([]);
    expect(reports(run)).toEqual([]);
    expect(notices).toEqual([]);
  });
});

describe('the turn-end door: the verdict, then the act', () => {
  it('a child bound to a working run, lane live, a text turn: one mail to the coordinator, answered send', async () => {
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    const res = await post({});
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true, verdict: 'send' }]);
    expect(reports(run)).toEqual([{ toId: COORD, state: 'queued' }]);
    expect(details(run)).toEqual(['turn-report:5000']);
    expect(feedLines()).toBe(0);
    // No hook-report row: the report itself is never stored.
    expect((coord!.db.prepare('SELECT COUNT(*) AS n FROM continuity_hook_reports').get() as { n: number }).n).toBe(0);
  });

  it('lane absent, and lane shadow: no mail, one shadow observation, one feed line, answered shadow', async () => {
    await open(); const run = workingRun();
    marker = okMark(5_000);
    expect(verdictOf(await post({}))).toEqual([200, 'shadow']);
    expect(reports(run)).toEqual([]);
    expect(details(run)).toEqual(['turn-report-shadow:5000']);
    expect(feedLines()).toBe(1);
    const line = notices.find((n) => n.event['title'] === 'turn report (shadow)')!;
    expect(line.mode).toBe('record-only');
    expect(line.event['body']).toBe(`would have sent a turn report for run #${run} from ${WORKER} to ${COORD}`);
    expect(line.opts?.['dedupeKey']).toBe(`turn-report-shadow:${run}:5000`);
    coord!.setLaneArm(TURN_REPORT_LANE, 'shadow', 6);
    marker = okMark(6_000);
    expect(verdictOf(await post({ stopAt: 6_000, sinceAt: 5_000 }))).toEqual([200, 'shadow']);
    expect(feedLines()).toBe(2);
  });

  it('the coordinator acks the report and the same Stop body is posted again: no second mail, answered observed', async () => {
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    expect(verdictOf(await post({}))).toEqual([200, 'send']);
    const d = coord!.db.prepare("SELECT d.id AS id FROM mail_deliveries d JOIN mail m ON m.id = d.mailId WHERE m.runId = ?").get(run) as { id: number };
    coord!.markAcked(d.id, NOW);
    expect(verdictOf(await post({}))).toEqual([200, 'observed']);
    expect(reports(run)).toHaveLength(1);
    expect(details(run)).toEqual(['turn-report:5000']);
  });

  it('shadow, the same body posted twice: one feed line', async () => {
    await open(); const run = workingRun();
    marker = okMark(5_000);
    expect(verdictOf(await post({}))).toEqual([200, 'shadow']);
    expect(verdictOf(await post({}))).toEqual([200, 'observed']);
    expect(feedLines()).toBe(1);
    expect(details(run)).toEqual(['turn-report-shadow:5000']);
  });

  it('no turnMark port: answered unmeasured, and nothing is written', async () => {
    withPort = false;
    await open(); const run = workingRun(); live();
    expect(verdictOf(await post({}))).toEqual([200, 'unmeasured']);
    expect(details(run)).toEqual([]);
    expect(reports(run)).toEqual([]);
    expect(notices).toEqual([]);
  });

  // Review 5090 A3: the door's three untested paths.
  it('a door opened with no store refuses 503 unavailable', async () => {
    withStore = false;
    await open();
    const res = await post({});
    expect(res.statusCode).toBe(503);
    expect((res.json() as { error?: string }).error).toBe('unavailable');
  });

  it('a marker port that throws is unmeasured, never ignored: answered unmeasured, and nothing is written', async () => {
    portThrows = true;
    await open(); const run = workingRun(); live();
    expect(verdictOf(await post({}))).toEqual([200, 'unmeasured']);
    expect(details(run)).toEqual([]);
    expect(reports(run)).toEqual([]);
    // CONTROL: the same body with a port that answers sends.
    portThrows = false; marker = okMark(5_000);
    expect(verdictOf(await post({}))).toEqual([200, 'send']);
  });

  it('with no masker given, the door masks with the shape-only masker: a shaped secret never reaches the mail', async () => {
    // A shape the shape-only masker catches (coord-turn-report.test.ts drives the same one through the body).
    const secret = 'sk-ant-api03-Zq8Xk2Lm9Rt4Vw7Yb3Nc6Hd1Fg5Js0PaQeUiWo2Xn8Bv4Cm7';
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    expect(verdictOf(await post({ text: `${SPOKEN} ${secret} done` }))).toEqual([200, 'send']);
    const body = (coord!.db.prepare("SELECT body FROM mail WHERE runId = ? AND subject = 'turn-report'").get(run) as { body: string }).body;
    expect(body).toContain(SPOKEN);
    expect(body).not.toContain(secret);
  });

  it('a session that is not the run\'s worker writes nothing: the coordinator\'s own turn end, and a reused id of another incarnation', async () => {
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    expect(verdictOf(await post({}, COORD))).toEqual([200, 'not-the-runs']);
    // A reused id: the earlier occupant (its mark names the old minting run) is not the open run's worker.
    const s = coord!;
    const minting = workingRun({ program: 'prog-old', coordinator: 'coord-old', worker: 'worker-old' });
    s.db.prepare("UPDATE runs SET sessionBornAt = 500, sessionBornFor = ?, dispatchStartedAt = 500, state = 'done' WHERE id = ?").run('worker-old', minting);
    const current = workingRun({ program: 'prog-new', coordinator: 'coord-b', worker: 'worker-old' });
    s.db.prepare('UPDATE runs SET sessionBornAt = 900, sessionBornFor = ? WHERE id = ?').run('worker-old', current);
    mark = { kind: 'child', runId: minting };
    expect(verdictOf(await post({}, 'worker-old'))).toEqual([200, 'not-the-runs']);
    expect(details(run)).toEqual([]);
    expect(details(current)).toEqual([]);
    expect(notices).toEqual([]);
  });

  it('a reviewer on a review run is reported like a worker', async () => {
    await open(); const run = workingRun({ kind: 'review', worker: 'reviewer-a' }); live();
    marker = okMark(5_000);
    expect(verdictOf(await post({}, 'reviewer-a'))).toEqual([200, 'send']);
    expect(reports(run)).toEqual([{ toId: COORD, state: 'queued' }]);
  });

  it('the run\'s coordinator changes between two turns: the second mail goes to the new claimant', async () => {
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    expect(verdictOf(await post({}))).toEqual([200, 'send']);
    expect(coord!.reclaimProgram(run, 'coord-heir', NOW, null)).toMatchObject({ ok: true });
    marker = okMark(6_000);
    expect(verdictOf(await post({ stopAt: 6_000, sinceAt: 5_000 }))).toEqual([200, 'send']);
    const toIds = (coord!.db.prepare("SELECT d.toId AS toId FROM mail_deliveries d JOIN mail m ON m.id = d.mailId WHERE m.runId = ? AND m.subject = 'turn-report' AND d.state = 'queued'").all(run) as { toId: string }[]).map((r) => r.toId);
    expect(toIds).toEqual(['coord-heir']);
  });

  it('an unreadable registry mark is answered unmeasured and writes nothing', async () => {
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    mark = CARD_REGISTRY_UNREAD;
    expect(verdictOf(await post({}))).toEqual([200, 'unmeasured']);
    expect(details(run)).toEqual([]);
  });
});

describe('the turn-end door: no answer, feed line or log line carries the reply\'s text', () => {
  it('on every path', async () => {
    await open(); const run = workingRun();
    marker = okMark(5_000);
    const bodies: string[] = [];
    bodies.push((await post({})).body);                      // shadow
    bodies.push((await post({})).body);                      // observed
    live();
    marker = okMark(6_000);
    bodies.push((await post({ stopAt: 6_000, sinceAt: 5_000 })).body);   // send
    bodies.push((await post({}, COORD)).body);               // not the run's
    bodies.push((await post({ word: 'empty' })).body);       // refused
    for (const b of bodies) expect(b).not.toContain(SPOKEN);
    expect(warns.join('\n')).not.toContain(SPOKEN);
    expect(JSON.stringify(notices)).not.toContain(SPOKEN);
    expect(details(run).join('\n')).not.toContain(SPOKEN);
  });

  it('a failed act answers 502 unmeasured, and neither its answer nor its log line names the reply', async () => {
    maskThrows = true;
    await open(); const run = workingRun(); live();
    marker = okMark(5_000);
    const res = await post({});
    expect(res.statusCode).toBe(502);
    expect((res.json() as { error?: string }).error).toBe('unmeasured');
    expect(res.body).not.toContain(SPOKEN);
    expect(warns.some((w) => w.includes('turn report'))).toBe(true);
    expect(warns.join('\n')).not.toContain(SPOKEN);
    expect(details(run)).toEqual([]);
    expect(reports(run)).toEqual([]);
  });
});
