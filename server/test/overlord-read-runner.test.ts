// Overlord W1, inbox piece, Task 2 (plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-inbox.md`; spec §3.8, H10): the one read
// runner (`coord/overlordRead.ts`) in a real Fastify route, with fake ports for the turn state and the clock and a real
// `OperatorModelStore` on a fixture file, so the ledger's `CHECK`s and the counter are the real ones. The order is the contract:
// the turn state, then the counter, then the ceiling, then compose, then the line, then the send, and a read whose line did not
// land is never sent.
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import { runOverlordRead, type OperatorReadArgs, type OverlordReadDeps, type ReadComposed } from '../src/coord/overlordRead.js';
import type { ReadRefusalExtra } from '../src/coord/overlordRead.js';
import { doorRow, type OverlordDoorRow } from '../src/coord/overlordDoors.js';
import type { GateRun } from '../src/coord/overlordGateRun.js';
import { READ_TURN_STATES, type ReadDoor, type ReadLine, type ReadTurnState } from '../../shared/operatorMessages.js';
import { READ_CEILINGS, READ_CEILING_WINDOW_MS } from '../../shared/overlordInbox.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { mkTmp } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const MARKER = 'the-composed-bodys-marker-string';
const ISSUER: PrivacyIssuer = { kind: 'ready', issue: () => ({ ok: true, id: 1 }) };
const PASS: Extract<GateRun, { kind: 'pass' }> = {
  kind: 'pass', caller: { ok: true, sessionId: 'lane-a-overlord', uuid: 'u-1', actor: { kind: 'session', subject: 'lane-a-overlord' } as never },
  generation: { id: 41, n: 3, term: 1 },
};
const FENCED = doorRow('card-record') as OverlordDoorRow;   // `write: true`
const UNFENCED = doorRow('card') as OverlordDoorRow;         // `write: false`

const opened: DatabaseSync[] = [];
const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of opened.splice(0)) if (db.isOpen) db.close();
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

function storeOnFile(): { store: OperatorModelStore; db: DatabaseSync } {
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-readrun-')));
  opened.push(db);
  return { store: new OperatorModelStore(db, ISSUER), db };
}
const lines = (db: DatabaseSync): Record<string, unknown>[] =>
  db.prepare('SELECT at, door, caller, scope, count, outcome, generation, generationRead, turnState FROM read_ledger ORDER BY id').all() as never;
const SERVED: ReadLine = {
  at: NOW - 1_000, door: 'history', caller: 'overlord', scope: 'history', count: 1, outcome: 'rows', generation: 3, generationRead: 'measured', turnState: 'done',
};
/** `n` served lines of a door inside the window, the oldest `agoMs` before now. */
function fill(store: OperatorModelStore, door: ReadDoor, n: number, agoMs = 600_000): void {
  for (let i = 0; i < n; i += 1) store.recordRead({ ...SERVED, door, scope: door, at: NOW - agoMs + i });
}

interface Rig { app: FastifyInstance; log: string[]; composes: () => number }
interface RigOpts {
  door?: ReadDoor; ledger?: OverlordReadDeps['ledger']; turn?: OverlordReadDeps['turn']; row?: OverlordDoorRow; unfenced?: true;
  pass?: Extract<GateRun, { kind: 'pass' }>; compose?: () => ReadComposed | Promise<ReadComposed>;
  /** The operator's console mode: no pass, no row, no turn read. */
  operator?: true;
}
async function rig(o: RigOpts): Promise<Rig> {
  const log: string[] = [];
  let composes = 0;
  const base = o.ledger;
  const ledger: OverlordReadDeps['ledger'] = base === undefined ? undefined : {
    servedReadsSince: (d, s, c) => { log.push(`count:${c}`); return base.servedReadsSince(d, s, c); },
    recordRead: (l) => { log.push(`record:${l.outcome}`); return base.recordRead(l); },
  };
  const run = runOverlordRead({
    ledger,
    turn: async (id, uuid) => { log.push('turn'); return o.turn === undefined ? 'done' : o.turn(id, uuid); },
    now: () => NOW,
  });
  const app = Fastify({ logger: false });
  apps.push(app);
  app.get('/r', async (req, reply) => {
    const compose = (): ReadComposed | Promise<ReadComposed> => {
      composes += 1; log.push('compose');
      return o.compose === undefined ? { kind: 'rows', body: { ok: true, marker: MARKER }, scope: o.operator ? 'chat' : 'history', count: 2 } : o.compose();
    };
    const r = await run(req, reply, o.operator
      ? ({ door: o.door ?? 'chat', caller: 'operator', compose } satisfies OperatorReadArgs)
      : {
        door: o.door ?? 'history', pass: o.pass ?? PASS, row: o.row ?? FENCED, ...(o.unfenced ? { unfenced: true as const } : {}), compose,
      });
    log.push('sent');
    return r;
  });
  await app.ready();
  return { app, log, composes: () => composes };
}
const get = (r: Rig) => r.app.inject({ method: 'GET', url: '/r' });
const json = (res: { body: string }): Record<string, unknown> => JSON.parse(res.body) as Record<string, unknown>;

describe('the runner\'s order', () => {
  it('a pass reads the turn state before the counter, then composes, then records its line, then sends', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store });
    const res = await get(r);
    expect(res.statusCode).toBe(200);
    expect(json(res)).toEqual({ ok: true, marker: MARKER });
    expect(r.log).toEqual(['turn', 'count:overlord', 'compose', 'record:rows', 'sent']);
    expect(lines(db)).toEqual([{ at: NOW, door: 'history', caller: 'overlord', scope: 'history', count: 2, outcome: 'rows', generation: 3, generationRead: 'measured', turnState: 'done' }]);
  });

  it('an unmeasured counter refuses 502 unmeasured before anything is read, and records nothing', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: { servedReadsSince: () => ({ kind: 'unmeasured', why: 'the store is gone' }), recordRead: store.recordRead.bind(store) } });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS.unmeasured);
    expect(json(res)).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(res.body).not.toContain('the store is gone');
    expect(r.composes()).toBe(0);
    expect(r.log).toEqual(['turn', 'count:overlord', 'sent']);
    expect(lines(db)).toEqual([]);
  });

  it('a ceiling refusal records one read-ceiling line carrying a turn state, which lands, and calls no compose; a second one in the window records none', async () => {
    const { store, db } = storeOnFile();
    fill(store, 'history', READ_CEILINGS.history.perHour);
    const before = lines(db).length;
    const r = await rig({ ledger: store, turn: async () => 'working' });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(json(res)).toMatchObject({ ok: false, error: 'read-ceiling', retryAfterS: 3000 });   // the oldest line leaves in (3600 - 600) s
    expect(r.composes()).toBe(0);
    expect(r.log).toEqual(['turn', 'count:overlord', 'record:read-ceiling', 'sent']);
    const after = lines(db);
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)).toEqual({ at: NOW, door: 'history', caller: 'overlord', scope: 'history', count: 0, outcome: 'read-ceiling', generation: 3, generationRead: 'measured', turnState: 'working' });
    const again = await rig({ ledger: store });
    const res2 = await get(again);
    expect(res2.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(again.log).toEqual(['turn', 'count:overlord', 'sent']);
    expect(lines(db).length).toBe(before + 1);
  });

  it('a ceiling refusal is still answered when its line could not be written, and the warning names the door and never the scope', async () => {
    const { store } = storeOnFile();
    fill(store, 'history', READ_CEILINGS.history.perHour);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const r = await rig({ ledger: { servedReadsSince: store.servedReadsSince.bind(store), recordRead: () => ({ ok: false, error: 'write-failed', detail: 'disk' }) } });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/^ccrc-server: .*history/);
  });

  it('the ceiling counts the door\'s own lines only, the console\'s lines not at all, and a line at the window\'s edge not at all', async () => {
    const { store } = storeOnFile();
    fill(store, 'messages', READ_CEILINGS.history.perHour);      // another door
    for (let i = 0; i < READ_CEILINGS.history.perHour; i += 1) {
      store.recordRead({ ...SERVED, caller: 'operator', generation: null, generationRead: 'not-a-session', turnState: null, at: NOW - 10_000 + i });
    }
    store.recordRead({ ...SERVED, at: NOW - READ_CEILING_WINDOW_MS });
    const r = await rig({ ledger: store });
    expect((await get(r)).statusCode).toBe(200);
  });
});

describe('no line, no read', () => {
  it('a line that did not land answers 503 write-failed and the composed body is dropped', async () => {
    const { store } = storeOnFile();
    const r = await rig({ ledger: { servedReadsSince: store.servedReadsSince.bind(store), recordRead: () => ({ ok: false, error: 'write-failed', detail: 'disk' }) } });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['write-failed']);
    expect(json(res)).toMatchObject({ ok: false, error: 'write-failed' });
    expect(res.body).not.toContain(MARKER);
    expect(r.composes()).toBe(1);
  });

  it('a server with no private store refuses 503 unavailable and reads nothing', async () => {
    const r = await rig({ ledger: undefined });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS.unavailable);
    expect(json(res)).toMatchObject({ ok: false, error: 'unavailable' });
    expect(r.composes()).toBe(0);
    expect(r.log).toEqual(['sent']);
  });
});

describe('the line the runner writes', () => {
  it('carries each turn word unchanged, and a turn read that threw as unmeasured', async () => {
    for (const word of READ_TURN_STATES) {
      const { store, db } = storeOnFile();
      const r = await rig({ ledger: store, turn: async () => word as ReadTurnState });
      expect((await get(r)).statusCode, word).toBe(200);
      expect(lines(db).map((l) => l.turnState), word).toEqual([word]);
    }
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, turn: async () => { throw new Error('boom'); } });
    expect((await get(r)).statusCode).toBe(200);
    expect(lines(db).map((l) => l.turnState)).toEqual(['unmeasured']);
  });

  it('carries the pass\'s generation number as measured, and a pass with none as unmeasured and no number', async () => {
    const { store, db } = storeOnFile();
    await get(await rig({ ledger: store }));
    await get(await rig({ ledger: store, pass: { ...PASS, generation: null } }));
    expect(lines(db).map((l) => [l.generation, l.generationRead])).toEqual([[3, 'measured'], [null, 'unmeasured']]);
  });

  it('a refuse compose writes its line with its outcome and count 0, and answers its word at the word\'s own status', async () => {
    for (const [word, outcome] of [['unmeasured', 'unmeasured'], ['said-not-operator', 'absent']] as const) {
      const { store, db } = storeOnFile();
      const r = await rig({ ledger: store, compose: () => ({ kind: 'refuse', word, detail: 'a source', scope: 'id:7', outcome }) });
      const res = await get(r);
      expect(res.statusCode, word).toBe(REFUSAL_STATUS[word]);
      expect(json(res)).toMatchObject({ ok: false, error: word, detail: 'a source' });
      expect(lines(db)).toEqual([{ at: NOW, door: 'history', caller: 'overlord', scope: 'id:7', count: 0, outcome, generation: 3, generationRead: 'measured', turnState: 'done' }]);
    }
    expect(REFUSAL_STATUS.unmeasured).toBe(502);
  });

  it('a refuse compose whose line did not land answers write-failed, never its own word', async () => {
    const { store } = storeOnFile();
    const r = await rig({
      ledger: { servedReadsSince: store.servedReadsSince.bind(store), recordRead: () => ({ ok: false, error: 'not-open', detail: 'closed' }) },
      compose: () => ({ kind: 'refuse', word: 'said-not-operator', detail: 'x', scope: 'id:7', outcome: 'absent' }),
    });
    expect((await get(r)).statusCode).toBe(REFUSAL_STATUS['write-failed']);
  });

  it('a compose that throws answers 502 unmeasured with a fixed detail and writes no line', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, compose: () => { throw new Error('the composer broke'); } });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS.unmeasured);
    expect(res.body).not.toContain('the composer broke');
    expect(lines(db)).toEqual([]);
  });
});

describe('the fence is said', () => {
  it('a row with write: false throws without unfenced, and runs with it', async () => {
    const { store } = storeOnFile();
    const bare = await rig({ ledger: store, row: UNFENCED });
    expect((await get(bare)).statusCode).toBe(500);
    expect(bare.composes()).toBe(0);
    const said = await rig({ ledger: store, row: UNFENCED, unfenced: true });
    expect((await get(said)).statusCode).toBe(200);
  });
});

// Overlord W1, PR B1 (the history door): a 200 that hands no session text (the history door's `busy`, `deadline` and the rest) is a
// line with its own outcome word and never a served line, so it does not count against the ceiling (ruled R8); and a refusal may carry
// its own closed fields (`history-unreachable`'s `cause`) beside or instead of a detail.
describe('the other 200, and a refusal\'s own fields (Overlord W1, PR B1)', () => {
  it('an answer compose sends its body at 200 and writes its outcome with count 0', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, compose: () => ({ kind: 'answer', body: { ok: true, outcome: 'busy' }, scope: 'all', outcome: 'busy' }) });
    const res = await get(r);
    expect(res.statusCode).toBe(200);
    expect(json(res)).toEqual({ ok: true, outcome: 'busy' });
    expect(r.log).toEqual(['turn', 'count:overlord', 'compose', 'record:busy', 'sent']);
    expect(lines(db)).toEqual([{ at: NOW, door: 'history', caller: 'overlord', scope: 'all', count: 0, outcome: 'busy', generation: 3, generationRead: 'measured', turnState: 'done' }]);
  });

  it('answer lines are not served lines: a ceiling of them leaves the next rows read served', async () => {
    const { store } = storeOnFile();
    for (let i = 0; i < READ_CEILINGS.history.perHour + 1; i += 1) store.recordRead({ ...SERVED, outcome: 'busy', count: 0, at: NOW - 1_000 + i });
    const r = await rig({ ledger: store });
    expect((await get(r)).statusCode).toBe(200);
  });

  it('a refusal\'s extra fields ride its answer beside its word, with no detail when none is given', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, compose: () => ({ kind: 'refuse', word: 'history-unreachable', extra: { cause: 'no-agent' }, scope: 'all', outcome: 'no-agent' }) });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['history-unreachable']);
    expect(json(res)).toEqual({ ok: false, error: 'history-unreachable', cause: 'no-agent' });
    expect(lines(db).map((l) => [l.outcome, l.count])).toEqual([['no-agent', 0]]);
  });

  it("a refusal's extra may not carry the answer's own ok, error or detail (review 3730 F6; the tests type check holds it)", () => {
    const shapes: ReadComposed[] = [
      // @ts-expect-error -- `ok` is the answer's own key
      { kind: 'refuse', word: 'bad-request', extra: { ok: true }, scope: 'all', outcome: 'x' },
      // @ts-expect-error -- `error` is the answer's own key
      { kind: 'refuse', word: 'bad-request', extra: { error: 'other' }, scope: 'all', outcome: 'x' },
      // @ts-expect-error -- `detail` rides its own field, never the extra
      { kind: 'refuse', word: 'bad-request', extra: { detail: 'd' }, scope: 'all', outcome: 'x' },
    ];
    expect(shapes).toHaveLength(3);
  });

  // Review 3749 F4: an extra built elsewhere (not a fresh literal, so the type's excess-property check never saw it) that also
  // carries the answer's own keys cannot override them: the runner picks `cause` and `refusal` by name.
  it('an extra value that carries ok, error or detail beside its own fields overrides nothing: only cause and refusal ride', async () => {
    const { store } = storeOnFile();
    const built = { cause: 'no-agent', refusal: 'oversize', ok: true, error: 'other', detail: 'a producer\'s words', note: 'x' };
    const extra: ReadRefusalExtra = built;
    const r = await rig({ ledger: store, compose: () => ({ kind: 'refuse', word: 'history-unreachable', extra, scope: 'all', outcome: 'no-agent' }) });
    const res = await get(r);
    expect(json(res)).toEqual({ ok: false, error: 'history-unreachable', cause: 'no-agent', refusal: 'oversize' });
  });

  it('a refusal\'s recovery words ride its answer beside its word, and the line carries its outcome', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, compose: () => ({ kind: 'refuse', word: 'landing-fenced', extra: { recovery: 'some remedy words' }, scope: 'landing', outcome: 'fenced' }) });
    const res = await get(r);
    expect(REFUSAL_STATUS['landing-fenced']).not.toBe(200);
    expect(res.statusCode).toBe(REFUSAL_STATUS['landing-fenced']);
    expect(json(res)).toEqual({ ok: false, error: 'landing-fenced', recovery: 'some remedy words' });
    expect(lines(db).map((l) => [l.scope, l.outcome, l.count])).toEqual([['landing', 'fenced', 0]]);
  });

  it('a refusal with no recovery carries no recovery key', async () => {
    const { store } = storeOnFile();
    const r = await rig({ ledger: store, compose: () => ({ kind: 'refuse', word: 'landing-fenced', scope: 'landing', outcome: 'fenced' }) });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['landing-fenced']);
    expect(Object.keys(json(res))).not.toContain('recovery');
    expect(json(res)).toEqual({ ok: false, error: 'landing-fenced' });
  });

  it('an answer whose line did not land sends nothing but write-failed', async () => {
    const { store } = storeOnFile();
    const r = await rig({ ledger: { servedReadsSince: store.servedReadsSince.bind(store), recordRead: () => ({ ok: false, error: 'refused', detail: 'x' }) as never },
      compose: () => ({ kind: 'answer', body: { ok: true, outcome: 'deadline', marker: MARKER }, scope: 'all', outcome: 'deadline' }) });
    const res = await get(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['write-failed']);
    expect(res.body).not.toContain(MARKER);
  });
});

// Overlord W2r PR 3 (the research ask door): a door that writes rows of its own composes a `write`, and the runner hands it the
// line instead of writing the line itself, so the door's one transaction lands both or neither.
describe('the writing door\'s arm (Overlord W2r PR 3)', () => {
  it('hands its write the composed line (count 0, its outcome, the pass\'s head) and sends its body; the runner writes no line itself', async () => {
    const { store, db } = storeOnFile();
    const handed: ReadLine[] = [];
    const r = await rig({ ledger: store, compose: () => ({ kind: 'write', scope: 'question', outcome: 'research-shadow',
      write: (l) => { handed.push(l); store.recordRead(l); return { ok: true, body: { ok: true, marker: MARKER } }; } }) });
    const res = await get(r);
    expect(res.statusCode).toBe(200);
    expect(json(res).marker).toBe(MARKER);
    expect(handed).toEqual([{ at: NOW, door: 'history', caller: 'overlord', generation: 3, generationRead: 'measured', turnState: 'done',
      scope: 'question', count: 0, outcome: 'research-shadow' }]);
    expect(r.log).toEqual(['turn', 'count:overlord', 'compose', 'sent']);
    expect(lines(db)).toHaveLength(1);
  });

  it('a write that refuses or throws answers 503 write-failed and sends nothing of its body', async () => {
    const { store } = storeOnFile();
    for (const write of [() => ({ ok: false as const }), () => { throw new Error(MARKER); }]) {
      const res = await get(await rig({ ledger: store, compose: () => ({ kind: 'write', scope: 'question', outcome: 'research-shadow', write }) }));
      expect(res.statusCode).toBe(REFUSAL_STATUS['write-failed']);
      expect(res.body).not.toContain(MARKER);
    }
  });

  it('the ceiling still comes first: at the ceiling the write is never called', async () => {
    const { store } = storeOnFile();
    fill(store, 'history', READ_CEILINGS.history.perHour);
    let called = 0;
    const res = await get(await rig({ ledger: store, compose: () => ({ kind: 'write', scope: 'q', outcome: 'research-shadow',
      write: () => { called += 1; return { ok: true, body: {} }; } }) }));
    expect(res.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(called).toBe(0);
  });
});

// Overlord W1, chat piece, Task 2 (question 9): the operator's console is a caller of the same runner. It holds no session, so it has no
// fence row, no turn state and no generation; its counter is its own, so the console never spends the Overlord's ceilings and the
// Overlord never spends the console's.
describe('the operator\'s console mode (the chat plan, question 9)', () => {
  const OPERATOR_LINE: ReadLine = { ...SERVED, caller: 'operator', generation: null, generationRead: 'not-a-session', turnState: null };
  const fillOperator = (store: OperatorModelStore, door: ReadDoor, n: number): void => {
    for (let i = 0; i < n; i += 1) store.recordRead({ ...OPERATOR_LINE, door, scope: door, at: NOW - 600_000 + i });
  };

  it('runs with no pass and no row, never reads the turn, counts as the operator, composes, records a console line, then sends', async () => {
    const { store, db } = storeOnFile();
    const r = await rig({ ledger: store, operator: true, turn: async () => { throw new Error('the turn must not be read'); } });
    const res = await get(r);
    expect(res.statusCode).toBe(200);
    expect(json(res)).toEqual({ ok: true, marker: MARKER });
    expect(r.log).toEqual(['count:operator', 'compose', 'record:rows', 'sent']);
    expect(lines(db)).toEqual([{ at: NOW, door: 'chat', caller: 'operator', scope: 'chat', count: 2, outcome: 'rows', generation: null, generationRead: 'not-a-session', turnState: null }]);
  });

  it('writes the console line on an answer and a refuse too, and the ceiling line', async () => {
    const { store, db } = storeOnFile();
    await get(await rig({ ledger: store, operator: true, compose: () => ({ kind: 'answer', body: { ok: true }, scope: 'chat', outcome: 'busy' }) }));
    await get(await rig({ ledger: store, operator: true, compose: () => ({ kind: 'refuse', word: 'unmeasured', detail: 'a source', scope: 'chat', outcome: 'unmeasured' }) }));
    fillOperator(store, 'chat-history', READ_CEILINGS['chat-history'].perHour);
    const before = lines(db).length;
    const limited = await rig({ ledger: store, operator: true, door: 'chat-history' });
    const res = await get(limited);
    expect(res.statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect(limited.composes()).toBe(0);
    expect(limited.log).toEqual(['count:operator', 'record:read-ceiling', 'sent']);
    const all = lines(db);
    expect(all.slice(0, 2).map((l) => [l.outcome, l.caller, l.generation, l.generationRead, l.turnState])).toEqual([
      ['busy', 'operator', null, 'not-a-session', null], ['unmeasured', 'operator', null, 'not-a-session', null]]);
    expect(all.length).toBe(before + 1);
    expect(all.at(-1)).toEqual({ at: NOW, door: 'chat-history', caller: 'operator', scope: 'chat-history', count: 0, outcome: 'read-ceiling', generation: null, generationRead: 'not-a-session', turnState: null });
  });

  it('keeps the shared rules: no store is unavailable, an unmeasured counter refuses with no line, a compose throw writes no line, a failed write sends nothing', async () => {
    const none = await rig({ ledger: undefined, operator: true });
    expect((await get(none)).statusCode).toBe(REFUSAL_STATUS.unavailable);
    expect(none.log).toEqual(['sent']);
    const { store, db } = storeOnFile();
    const blind = await rig({ ledger: { servedReadsSince: () => ({ kind: 'unmeasured', why: 'x' }), recordRead: store.recordRead.bind(store) }, operator: true });
    expect((await get(blind)).statusCode).toBe(REFUSAL_STATUS.unmeasured);
    expect(blind.composes()).toBe(0);
    const thrown = await rig({ ledger: store, operator: true, compose: () => { throw new Error('the composer broke'); } });
    const res = await get(thrown);
    expect(res.statusCode).toBe(REFUSAL_STATUS.unmeasured);
    expect(res.body).not.toContain('the composer broke');
    expect(lines(db)).toEqual([]);
    const failing = await rig({ ledger: { servedReadsSince: store.servedReadsSince.bind(store), recordRead: () => ({ ok: false, error: 'write-failed', detail: 'disk' }) }, operator: true });
    const sent = await get(failing);
    expect(sent.statusCode).toBe(REFUSAL_STATUS['write-failed']);
    expect(sent.body).not.toContain(MARKER);
  });

  it('the console\'s served lines never bring an Overlord read to its ceiling, and the Overlord\'s never bring the console\'s', async () => {
    const { store } = storeOnFile();
    fillOperator(store, 'chat', READ_CEILINGS.chat.perHour);
    fillOperator(store, 'history', READ_CEILINGS.history.perHour);
    expect((await get(await rig({ ledger: store, door: 'history' }))).statusCode).toBe(200);
    const { store: other } = storeOnFile();
    fill(other, 'chat', READ_CEILINGS.chat.perHour);
    expect((await get(await rig({ ledger: other, operator: true }))).statusCode).toBe(200);
    // and each is held by its own lines
    expect((await get(await rig({ ledger: store, operator: true }))).statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
    expect((await get(await rig({ ledger: other, door: 'chat' }))).statusCode).toBe(REFUSAL_STATUS['read-ceiling']);
  });
});
