// The digest's two routes (coordinator-first routing plan Task 17, spec §10, D-5300): `GET /api/digest?day=` reads any
// day's digest from the durable tables, and `POST /api/digest/correct` queues durable system mail from `operator` to
// the row's coordinator (kind `finding`, the subject naming the row, the text verbatim) and marks the row corrected.
// Both are session-gated when armed and carry no box token. The fixture is the approvals lane's (a fixture HOME, a
// real store, the real server); neutral ids only.
import { describe, it, expect, afterEach } from 'vitest';
import { Bus } from '../src/bus.js';
import { buildServer } from '../src/server.js';
import { approvalsFixture, CHILD, PARENT, type Approvals } from './approvalsHarness.js';
import { DIGEST_CORRECTION_MAX_CHARS, type DigestAnswer } from '../../shared/api.js';
import type { NewCall } from '../src/coord/coordCalls.js';
import { recordActHeadInTx } from '../src/coord/overlordActHeadStore.js';

let f: Approvals | undefined;
afterEach(async () => { if (f) await f.close(); f = undefined; });

const DAY = '2026-10-18';
const at = (min: number): number => Date.parse('2026-10-17T08:00:00Z') + min * 60_000;
let seq = 0;

function ask(fx: Approvals, t: number, parent = PARENT): number {
  seq += 1;
  return fx.coord.insertAsk({ childId: CHILD, parentId: parent, runId: null, askKey: `k${seq}`, askAt: t, dialogId: `d${seq}`,
    question: 'Which colour?', options: ['Red', 'Blue'], now: t });
}
function answer(fx: Approvals, id: number, by: string, t: number): void {
  const r = fx.coord.askById(id);
  if (!r.ok || r.ask === null) throw new Error('fixture');
  if (!fx.coord.takeAskForAnswer(id, r.ask.askAt).ok) throw new Error('fixture: take refused');
  fx.coord.settleAsk(id, by, 'Red', t);
}
function approval(fx: Approvals, t: number, releaseReason?: 'forbidden'): number {
  seq += 1;
  return fx.coord.insertApproval({ childId: CHILD, parentId: PARENT, runId: null, digest: 'a'.repeat(64),
    nonce: String(seq).padStart(32, '0'), agentId: '', tool: 'Bash', inputRedacted: 'rm -rf build', truncated: false,
    class: releaseReason ?? 'ordinary', askAt: t, notifyAt: t + 60_000, ...(releaseReason ? { releaseReason } : {}) });
}

const mails = (fx: Approvals): { fromId: string; toId: string; kind: string; subject: string; body: string }[] =>
  fx.coord.db.prepare('SELECT m.fromId, d.toId, m.kind, m.subject, m.body FROM mail m JOIN mail_deliveries d ON d.mailId = m.id ORDER BY m.id')
    .all() as { fromId: string; toId: string; kind: string; subject: string; body: string }[];
const correct = (fx: Approvals, payload: unknown) => fx.app.inject({ method: 'POST', url: '/api/digest/correct', payload: payload as object });
const corrected = (fx: Approvals, table: 'asks' | 'approvals', id: number): number =>
  (fx.coord.db.prepare(`SELECT corrected FROM ${table} WHERE id = ?`).get(id) as { corrected: number }).corrected;

describe('GET /api/digest?day= (spec §10)', () => {
  it('answers the day\'s lines, totals and window, with sentAt null until the beat runs, then the beat\'s mark', async () => {
    f = await approvalsFixture();
    const q = ask(f, at(0));
    answer(f, q, PARENT, at(1));
    const a = approval(f, at(2));
    f.coord.takeApprovalForRule(a, { by: PARENT, verdict: 'deny', reason: 'outside the worktree', ruling: '{}', now: at(3) });
    const res = await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` });
    expect(res.statusCode).toBe(200);
    const d = res.json() as DigestAnswer;
    expect({ v: d.v, day: d.day, hourUtc: d.hourUtc, fromMs: d.fromMs, toMs: d.toMs, sentAt: d.sentAt, pushed: d.pushed }).toEqual({
      v: 1, day: DAY, hourUtc: 7, fromMs: Date.parse('2026-10-17T07:00:00Z'), toMs: Date.parse('2026-10-18T07:00:00Z'),
      sentAt: null, pushed: false,
    });
    expect(d.lines.map((l) => [l.rowKind, l.id, l.kind])).toEqual([['ask', q, 'answer'], ['approval', a, 'deny']]);
    expect(d.totals).toMatchObject({ decisions: 2, answers: 1, denies: 1 });
    f.watcher.sweepDigest(Date.parse('2026-10-18T07:00:30Z'));
    const after = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as DigestAnswer;
    expect(after.sentAt).toBe(Date.parse('2026-10-18T07:00:30Z'));
    expect(after.pushed).toBe(true);
  });

  it('carries the drift section, and an answer without it still parses on the old reader (D-5923)', async () => {
    f = await approvalsFixture();
    f.coord.recordDriftPass([{ key: 'run-quiet:3', kind: 'run-quiet', subject: '{}', detail: 'quiet', factAt: at(0), runId: 3,
      sessionId: null }], at(1));
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as DigestAnswer;
    expect(d.v).toBe(1);
    expect(d.drift?.lines.map((l) => [l.key, l.runId])).toEqual([['run-quiet:3', 3]]);
    // The old reader knows no `drift`: the rest of the answer is whole without it.
    const { drift: _drift, ...old } = d;
    const reader = (a: { v: 1; day: string; lines: readonly unknown[]; totals: { decisions: number } }): number => a.totals.decisions + a.lines.length;
    expect(reader(old)).toBe(0);
    expect(old.day).toBe(DAY);
  });

  it("a day whose window has not closed yet ages its drift to now, never past it", async () => {
    f = await approvalsFixture();
    const now = Date.now();
    f.coord.recordDriftPass([{ key: 'run-quiet:4', kind: 'run-quiet', subject: '{}', detail: 'quiet', factAt: now - 60_000, runId: 4,
      sessionId: null }], now - 30_000);
    const tomorrow = new Date(now + 86_400_000).toISOString().slice(0, 10);
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${tomorrow}` })).json() as DigestAnswer;
    expect(d.toMs).toBeGreaterThan(now);
    const age = d.drift?.lines[0]?.ageMs ?? -1;
    expect(age).toBeGreaterThanOrEqual(60_000);
    expect(age).toBeLessThan(d.toMs - (now - 60_000));
    expect(age).toBeLessThanOrEqual(Date.now() - (now - 60_000));
  });

  it('a day that is not a UTC date is 400 bad-request', async () => {
    f = await approvalsFixture();
    for (const bad of ['2026-13-01', 'yesterday', '2026-10-18%27']) {
      const res = await f.app.inject({ method: 'GET', url: `/api/digest?day=${bad}` });
      expect(res.statusCode, bad).toBe(400);
      expect(res.json()).toEqual({ ok: false, error: 'bad-request' });
    }
  });

  it('no day reads the newest day whose window has closed', async () => {
    f = await approvalsFixture();
    const d = (await f.app.inject({ method: 'GET', url: '/api/digest' })).json() as DigestAnswer;
    expect(d.toMs).toBeLessThanOrEqual(Date.now());
    expect(d.toMs).toBeGreaterThan(Date.now() - 86_400_000);
  });
});

const callOf = (cls: NewCall['class']): NewCall => cls === 'block'
  ? { class: 'block', runId: null, question: null, options: null, chosen: 'waiting on disk', why: 'full', reversible: true, wakeOn: 'disk' }
  : { class: cls, runId: null, question: 'Which store?', options: ['sqlite', 'postgres'], chosen: 'sqlite', why: 'one box', reversible: true, wakeOn: null };
const overturned = (fx: Approvals, id: number): { overturnedAt: number | null; overturnNote: string | null } =>
  fx.coord.db.prepare('SELECT overturnedAt, overturnNote FROM coordinator_calls WHERE id = ?').get(id) as never;

// Overlord W2 act journal A (slug digest-field-rides-an-intersection, review 4247 S5): the digest's `actHead` field, composed in the
// route, has three arms that must not swap: no head recorded gives no key, a recorded head its shape, an unreadable table `unmeasured`.
describe('GET /api/digest?day= carries the act journal\'s head (act journal A)', () => {
  const H = { day: '2026-10-17', sequence: 4, journalId: 'a'.repeat(64), digest: 'b'.repeat(64), signature: null, unsigned: 'shared-user', at: 1 } as const;
  it('no head recorded: the answer has no actHead key', async () => {
    f = await approvalsFixture();
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as Record<string, unknown>;
    expect('actHead' in d).toBe(false);
  });
  it('a head recorded at or before the day: actHead is its recorded shape; one after the day is not read', async () => {
    f = await approvalsFixture();
    recordActHeadInTx(f.coord.db, H);
    recordActHeadInTx(f.coord.db, { ...H, day: '2026-10-19', sequence: 9 });
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as Record<string, unknown>;
    expect(d.actHead).toEqual({ day: '2026-10-17', sequence: 4, journalId: H.journalId, digest: H.digest, signature: null, unsigned: 'shared-user' });
  });
  it('a heads table that cannot be read: actHead is unmeasured, never folded into none', async () => {
    f = await approvalsFixture();
    f.coord.db.exec('DROP TABLE overlord_act_heads');
    const res = await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` });
    expect(res.statusCode).toBe(200);
    expect((res.json() as Record<string, unknown>).actHead).toBe('unmeasured');
  });
});

describe('POST /api/digest/correct on a call row (D-8126)', () => {
  it('mails the coordinator, overturns the call in the same transaction, and the digest reads corrected', async () => {
    f = await approvalsFixture();
    const id = f.coord.insertCall('prog-a', PARENT, callOf('big'), null, at(0));
    const res = await correct(f, { rowKind: 'call', id, text: 'Use postgres here.' });
    expect(res.statusCode).toBe(200);
    expect(mails(f)).toEqual([{ fromId: 'operator', toId: PARENT, kind: 'finding', subject: `Operator correction on call ${id}`, body: 'Use postgres here.' }]);
    expect(overturned(f, id)).toEqual({ overturnedAt: expect.any(Number), overturnNote: 'Use postgres here.' });
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as DigestAnswer;
    expect(d.lines).toMatchObject([{ rowKind: 'call', id, kind: 'big-call', corrected: true }]);
    expect(d.totals.calls).toBe(1);
  });

  it('a routine or a block row is 409 not-coordinator and nothing is written', async () => {
    f = await approvalsFixture();
    for (const cls of ['routine', 'block'] as const) {
      const id = f.coord.insertCall('prog-a', PARENT, callOf(cls), null, at(0));
      const res = await correct(f, { rowKind: 'call', id, text: 'No.' });
      expect(res.statusCode, cls).toBe(409);
      expect(res.json()).toEqual({ ok: false, error: 'not-coordinator' });
      expect(overturned(f, id).overturnedAt).toBeNull();
    }
    expect(mails(f)).toEqual([]);
  });

  it('a corrected call tells the live Waiting frame to re-read; an ask correction does not', async () => {
    f = await approvalsFixture();
    const bus = new Bus();
    const app = await buildServer(f.deps, bus);
    try {
      let waiting = 0;
      bus.on('waiting', () => { waiting += 1; });
      const id = f.coord.insertCall('prog-a', PARENT, callOf('big'), null, at(0));
      const res = await app.inject({ method: 'POST', url: '/api/digest/correct', payload: { rowKind: 'call', id, text: 'Use postgres here.' } });
      expect(res.statusCode).toBe(200);
      expect(waiting).toBe(1);
      const q = ask(f, at(1));
      answer(f, q, PARENT, at(2));
      const res2 = await app.inject({ method: 'POST', url: '/api/digest/correct', payload: { rowKind: 'ask', id: q, text: 'No.' } });
      expect(res2.statusCode).toBe(200);
      expect(waiting).toBe(1);
    } finally { await app.close(); }
  });

  it('an unknown call is 404 unknown-call; a second correction before the first is read is 409 duplicate', async () => {
    f = await approvalsFixture();
    expect((await correct(f, { rowKind: 'call', id: 999, text: 'x' })).json()).toEqual({ ok: false, error: 'unknown-call' });
    const id = f.coord.insertCall('prog-a', PARENT, callOf('big'), null, at(0));
    expect((await correct(f, { rowKind: 'call', id, text: 'One.' })).statusCode).toBe(200);
    const again = await correct(f, { rowKind: 'call', id, text: 'Two.' });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ ok: false, error: 'duplicate' });
    expect(mails(f)).toHaveLength(1);
    expect(overturned(f, id).overturnNote).toBe('One.');
  });
});

describe('POST /api/digest/correct (spec §10)', () => {
  it('queues one finding mail from operator to the coordinator, the text verbatim, and marks the ask corrected', async () => {
    f = await approvalsFixture();
    const q = ask(f, at(0));
    answer(f, q, PARENT, at(1));
    const text = "Blue was right: the child's branch is the release one.";
    const res = await correct(f, { rowKind: 'ask', id: q, text });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, mailId: expect.any(Number), deliveryId: expect.any(Number) });
    expect(mails(f)).toEqual([{ fromId: 'operator', toId: PARENT, kind: 'finding', subject: `Operator correction on ask ${q}`, body: text }]);
    expect(corrected(f, 'asks', q)).toBe(1);
    const d = (await f.app.inject({ method: 'GET', url: `/api/digest?day=${DAY}` })).json() as DigestAnswer;
    expect(d.lines[0]).toMatchObject({ id: q, corrected: true });
  });

  it('an approval\'s correction goes to its coordinator, never to the child, and marks the approval', async () => {
    f = await approvalsFixture();
    const a = approval(f, at(0));
    f.coord.takeApprovalForRule(a, { by: PARENT, verdict: 'allow', reason: 'inside the worktree', ruling: '{}', now: at(1) });
    const res = await correct(f, { rowKind: 'approval', id: a, text: 'Deny deletes outside build/ next time.' });
    expect(res.statusCode).toBe(200);
    expect(mails(f).map((m) => [m.toId, m.subject])).toEqual([[PARENT, `Operator correction on approval ${a}`]]);
    expect(mails(f).some((m) => m.toId === CHILD)).toBe(false);
    expect(corrected(f, 'approvals', a)).toBe(1);
  });

  it('a row the operator answered themselves is 409 not-coordinator, and nothing is mailed or marked', async () => {
    f = await approvalsFixture();
    const q = ask(f, at(0));
    answer(f, q, 'operator', at(1));
    const res = await correct(f, { rowKind: 'ask', id: q, text: 'No.' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'not-coordinator' });
    expect(mails(f)).toEqual([]);
    expect(corrected(f, 'asks', q)).toBe(0);
  });

  it('an approval the operator answered inside its window, or one minted released, is 409 not-coordinator, unmailed and unmarked', async () => {
    f = await approvalsFixture();
    const mine = approval(f, at(0));
    f.coord.markApprovalOperator(CHILD, at(0) + 30_000);
    const guard = approval(f, at(5), 'forbidden');
    for (const id of [mine, guard]) {
      const res = await correct(f, { rowKind: 'approval', id, text: 'No.' });
      expect(res.statusCode, String(id)).toBe(409);
      expect(res.json()).toEqual({ ok: false, error: 'not-coordinator' });
      expect(corrected(f, 'approvals', id)).toBe(0);
    }
    expect(mails(f)).toEqual([]);
  });

  it('a second correction while the first is undelivered is 409 duplicate', async () => {
    f = await approvalsFixture();
    const q = ask(f, at(0));
    answer(f, q, PARENT, at(1));
    expect((await correct(f, { rowKind: 'ask', id: q, text: 'One.' })).statusCode).toBe(200);
    const again = await correct(f, { rowKind: 'ask', id: q, text: 'Two.' });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ ok: false, error: 'duplicate' });
    expect(mails(f)).toHaveLength(1);
  });

  it('no such row is 404; a malformed body 400; an over-long text 413', async () => {
    f = await approvalsFixture();
    expect((await correct(f, { rowKind: 'ask', id: 999, text: 'x' })).json()).toEqual({ ok: false, error: 'unknown-ask' });
    expect((await correct(f, { rowKind: 'approval', id: 999, text: 'x' })).statusCode).toBe(404);
    for (const bad of [{}, { rowKind: 'run', id: 1, text: 'x' }, { rowKind: 'ask', id: '1', text: 'x' }, { rowKind: 'ask', id: 0, text: 'x' },
      { rowKind: 'ask', id: 1, text: '   ' }, { rowKind: 'ask', id: 1 }]) {
      expect((await correct(f, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    const long = await correct(f, { rowKind: 'ask', id: 1, text: 'x'.repeat(DIGEST_CORRECTION_MAX_CHARS + 1) });
    expect(long.statusCode).toBe(413);
    expect(mails(f)).toEqual([]);
  });
});
