// Overlord W2, act reads A (plan `w2-act-reads.md` AR1 to AR4, AR8 to AR11): the act store's outcome writer, its Seen writer and its
// three readers, plus the request store's owner read. Rows come through the store's own writers (`writeActInTx`, `settleActInTx`,
// the request store's insert and move), never a raw INSERT. Fixture databases in temp dirs only, neutral names, never the live HOME.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import {
  actsForProgramme, answerActsForRun, answerActsIn, markActSeen, setActOutcomeInTx, settleActInTx, writeActInTx,
  type ActJournalPort, type ActOutcomeWrite, type ActWrite,
} from '../src/coord/overlordActsStore.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, highestRequestId, planRequestInsertInTx, planRequestMoveInTx, requestIdsOwnedBy,
  requestOwnerOf,
} from '../src/coord/overlordRequestStore.js';
import { actRow, type OverlordActKind } from '../../shared/overlord.js';
import type { ActOutcome } from '../../shared/overlordActs.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { allowFor } from './actCases.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-acts-outcome-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-acts-outcome-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const AT = 1_800_000_000_000;
const ACTOR = serverActorOf('lane-a');

/** A journal double that runs the apply inside its call, as the act journal will, and counts its calls. */
const journal = (): ActJournalPort & { calls: number } => {
  const j = {
    calls: 0,
    appendInTx(_db: DatabaseSync, records: readonly unknown[], apply: () => void) {
      j.calls += 1;
      apply();
      return { ok: true as const, sequence: records.length };
    },
  };
  return j;
};
/** A port that must never be asked: PR A journals no outcome. */
const forbiddenPort = (): ActJournalPort & { calls: number } => {
  const p = { calls: 0, appendInTx(): never { p.calls += 1; throw new Error('the outcome writer must not append'); } };
  return p;
};

let opSeed = 0;
const opKey = (): string => (++opSeed).toString(16).padStart(32, '0');
let nextTarget = 100;
/** One write, with a fresh allow the decider minted for exactly that write (#3759: the writer refuses any other). A programme is
 *  named by its slug alone, its row id and incarnation null, so the allow binds no programme row; an answer passes clear verdicts. */
const input = (over: Partial<ActWrite> = {}, kind: OverlordActKind = 'relay'): ActWrite => {
  const n = nextTarget++;
  const isAnswer = actRow(kind)?.answer === true;
  const base: Omit<ActWrite, 'allow'> = {
    // An answer carries its question's effect (the catalogue's `question-effect`); `acknowledge` stands in for it here.
    kind, effect: actRow(kind)?.mayCarry === 'question-effect' ? 'acknowledge' : null, programme: null, cell: 'allow',
    state: 'done', target: { kind: 'request', id: n, revision: 0 }, targets: [{ kind: 'request', id: String(n), revision: 0 }],
    requestId: n, widens: null, opens: null, summary: 'route it', why: 'its owner', authority: 'own', actor: ACTOR,
    identityStrength: 'attributed', isolation: 'shared-user', fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: opKey(), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' }, checks: [], journalHighest: null, ...over,
  };
  const allow = over.allow ?? allowFor(mayAct, { act: base.kind, effect: base.effect, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId,
    answer: isAnswer ? { kind: 'answer', evidence: 'enough', askOrAct: 'act', blindCheck: 'clear-yes' } : undefined,
    statedEntry: actRow(kind)?.covers.includes('stated-entry') === true
      ? { kind: 'cited', id: 41, active: true, stated: true, restsOnOperatorMessage: true, confirmedOrWhole: true, subjectMatches: true }
      : undefined });
  return { ...base, allow };
};
/** Writes one act through the store's writer and returns its id. */
const write = (db: DatabaseSync, over: Partial<ActWrite> = {}, at = AT, kind: OverlordActKind = 'relay'): number => {
  const r = tx(db, () => writeActInTx(db, journal(), input(over, kind), at));
  if (!r.ok) throw new Error(`write refused: ${r.error} ${r.detail}`);
  return r.act.id;
};
const inProgramme = (programme: string): Partial<ActWrite> => ({ programme: { slug: programme, id: null, incarnation: null } });
const outcome = (id: number, o: ActOutcome, over: Partial<ActOutcomeWrite> = {}): ActOutcomeWrite =>
  ({ id, outcome: o, note: null, actor: { kind: 'operator', subject: 'acct:operator-a' }, opKey: opKey(), at: AT + 50, ...over });
const set = (db: DatabaseSync, w: ActOutcomeWrite) => tx(db, () => setActOutcomeInTx(db, journal(), w));
const cols = (db: DatabaseSync, id: number) =>
  db.prepare('SELECT outcome, outcomeAt, overturnedAt, overturnNote, seenAt FROM overlord_acts WHERE id = ?').get(id) as Record<string, unknown>;
const idsOf = (r: { kind: string; value?: readonly { id: number }[] }): number[] => {
  if (r.kind !== 'measured') throw new Error('unmeasured');
  return r.value!.map((a) => a.id);
};

// The request store's own writers: one request opened, optionally routed to an owner programme.
const openRequest = (db: DatabaseSync, owner: string | null): number => {
  const id = tx(db, () => {
    const p = planRequestInsertInTx(db, { origin: 'overlord', summary: 'a summary', parentRequestId: null, consulted: [], expectedPaths: [],
      cites: [], journalHighest: null, actor: 'overlord', actorId: 'overlord-a', at: AT });
    if (!p.ok) throw new Error(`open refused: ${p.why}`);
    return applyRequestInsertInTx(db, p.plan).row.id;
  });
  if (owner !== null) {
    tx(db, () => {
      const p = planRequestMoveInTx(db, { id, move: 'route', actor: 'overlord', actorId: 'overlord-a', at: AT + 10, expectRevision: null,
        reason: null, promiseAt: null, set: { owner } });
      if (!p.ok) throw new Error(`route refused: ${p.why}`);
      applyRequestMoveInTx(db, p.plan, null);
    });
  }
  return id;
};

describe('setActOutcomeInTx', () => {
  it('answers set once and already after; the first outcome stands', () => {
    const db = openDb();
    const id = write(db);
    expect(set(db, outcome(id, 'concurred'))).toBe('set');
    expect(set(db, outcome(id, 'concurred'))).toBe('already');
    expect(set(db, outcome(id, 'overturned', { note: 'wrong' }))).toBe('already');
    expect(cols(db, id)).toMatchObject({ outcome: 'concurred', overturnedAt: null, overturnNote: null });
  });

  it('answers not-settled for a pending row and for a refused row, and writes nothing', () => {
    const db = openDb();
    const pending = write(db, { state: 'pending' });
    const refused = write(db, { state: 'pending' });
    expect(tx(db, () => settleActInTx(db, journal(), refused, 'refused', 'lane', AT + 1)).ok).toBe(true);
    for (const id of [pending, refused]) {
      expect(set(db, outcome(id, 'overturned', { note: 'n' }))).toBe('not-settled');
      expect(cols(db, id)).toMatchObject({ outcome: null, outcomeAt: null, overturnedAt: null, overturnNote: null });
    }
  });

  it('answers unknown for an id no row has', () => {
    const db = openDb();
    expect(set(db, outcome(999, 'concurred'))).toBe('unknown');
  });

  it('answers not-in-transaction outside a transaction and writes nothing', () => {
    const db = openDb();
    const id = write(db);
    expect(setActOutcomeInTx(db, journal(), outcome(id, 'concurred'))).toMatchObject({ error: 'not-in-transaction' });
    expect(cols(db, id)).toMatchObject({ outcome: null, outcomeAt: null });
  });

  it('stamps outcomeAt on every outcome; overturnedAt and overturnNote are written with overturned only', () => {
    const db = openDb();
    const o = write(db); const s = write(db); const c = write(db);
    expect(set(db, outcome(o, 'overturned', { note: 'undone', at: AT + 7 }))).toBe('set');
    expect(set(db, outcome(s, 'superseded', { note: 'ignored note', at: AT + 8 }))).toBe('set');
    expect(set(db, outcome(c, 'concurred', { note: 'ignored note', at: AT + 9 }))).toBe('set');
    expect(cols(db, o)).toMatchObject({ outcome: 'overturned', outcomeAt: AT + 7, overturnedAt: AT + 7, overturnNote: 'undone' });
    expect(cols(db, s)).toMatchObject({ outcome: 'superseded', outcomeAt: AT + 8, overturnedAt: null, overturnNote: null });
    expect(cols(db, c)).toMatchObject({ outcome: 'concurred', outcomeAt: AT + 9, overturnedAt: null, overturnNote: null });
  });

  it('a second call inside the same transaction finds already', () => {
    const db = openDb();
    const id = write(db);
    const j = journal();
    const answers = tx(db, () => [setActOutcomeInTx(db, j, outcome(id, 'superseded')), setActOutcomeInTx(db, j, outcome(id, 'overturned', { note: 'x' }))]);
    expect(answers).toEqual(['set', 'already']);
    expect(cols(db, id)).toMatchObject({ outcome: 'superseded', overturnedAt: null });
  });

  it('writes the row and calls no journal method, on the replay arm and on a port', () => {
    const db = openDb();
    const a = write(db); const b = write(db);
    const port = forbiddenPort();
    expect(tx(db, () => setActOutcomeInTx(db, 'replay', outcome(a, 'overturned', { note: 'r' })))).toBe('set');
    expect(tx(db, () => setActOutcomeInTx(db, port, outcome(b, 'concurred')))).toBe('set');
    expect(port.calls).toBe(0);
    expect(cols(db, a)).toMatchObject({ outcome: 'overturned' });
    expect(cols(db, b)).toMatchObject({ outcome: 'concurred' });
  });
});

describe('markActSeen', () => {
  it('answers seen, then already, keeping the first time', () => {
    const db = openDb();
    const id = write(db);
    expect(markActSeen(db, id, AT + 5)).toEqual({ kind: 'measured', value: 'seen' });
    expect(markActSeen(db, id, AT + 99)).toEqual({ kind: 'measured', value: 'already' });
    expect(cols(db, id).seenAt).toBe(AT + 5);
  });

  it('answers unknown for no row, and works on any state, a pending row too', () => {
    const db = openDb();
    expect(markActSeen(db, 999, AT)).toEqual({ kind: 'measured', value: 'unknown' });
    const pending = write(db, { state: 'pending' });
    expect(markActSeen(db, pending, AT + 3)).toEqual({ kind: 'measured', value: 'seen' });
    expect(cols(db, pending).seenAt).toBe(AT + 3);
  });
});

describe('requestIdsOwnedBy', () => {
  it('answers the owner\'s ids ascending, and none for a slug owning none or a request never routed', () => {
    const db = openDb();
    const a1 = openRequest(db, 'prog-a'); openRequest(db, 'prog-b'); const a2 = openRequest(db, 'prog-a'); openRequest(db, null);
    expect(requestIdsOwnedBy(db, 'prog-a')).toEqual({ kind: 'measured', ids: [a1, a2] });
    expect(requestIdsOwnedBy(db, 'prog-none')).toEqual({ kind: 'measured', ids: [] });
  });

  it('agrees with request ids A\'s owner reader (#3656): a slug\'s ids are exactly the requests that reader says it owns', () => {
    // "Owns" is one column read by two readers in opposite directions: this one lists a slug's requests, `requestOwnerOf`
    // answers one request's owner. Neither may disagree with the other about any request, routed, never routed or absent.
    const db = openDb();
    openRequest(db, 'prog-a'); openRequest(db, 'prog-b'); openRequest(db, null); openRequest(db, 'prog-a'); openRequest(db, 'prog-b');
    const highest = highestRequestId(db);
    if (highest === null) throw new Error('no request written');
    const ids = Array.from({ length: highest + 1 }, (_, i) => i + 1); // one past the highest: an absent id
    expect(requestOwnerOf(db, highest + 1)).toEqual({ kind: 'absent' });
    for (const slug of ['prog-a', 'prog-b', 'prog-none']) {
      const listed = requestIdsOwnedBy(db, slug);
      if (listed.kind !== 'measured') throw new Error(`owners unmeasured for ${slug}`);
      const ownedPerRequest = ids.filter((id) => { const r = requestOwnerOf(db, id); return r.kind === 'owned' && r.owner === slug; });
      expect(listed.ids, slug).toEqual(ownedPerRequest);
    }
    const progA = requestIdsOwnedBy(db, 'prog-a');
    expect(progA.kind === 'measured' ? progA.ids.length : 'unmeasured').toBe(2);
  });

  it('answers unmeasured, never an empty list, when the read throws', () => {
    const db = openDb();
    openRequest(db, 'prog-a');
    db.close();
    expect(requestIdsOwnedBy(db, 'prog-a')).toMatchObject({ kind: 'unmeasured' });
  });
});

describe('actsForProgramme', () => {
  const SINCE = AT - 1000;
  it('finds an act by its stored programme, a programme target, a widened programme or an owned request, and leaves the rest out', () => {
    const db = openDb();
    const owned = openRequest(db, 'prog-a'); const foreign = openRequest(db, 'prog-b'); const unrouted = openRequest(db, null);
    const byStored = write(db, inProgramme('prog-a'), AT + 1);
    const byTarget = write(db, { targets: [{ kind: 'programme', id: 'prog-a', revision: 0 }] }, AT + 2);
    // Since #3759 the writer widens only into the act's own programme, so a row widened into another is one an older build
    // wrote, which the schema still allows: a real widening through the writer, its widened programme then moved as that build
    // would have left it. This row is the only guard on the read's widened arm (with that arm off, this case alone goes red).
    const byWidened = write(db, { effect: 'widen-scope', widens: { programme: 'prog-b' }, ...inProgramme('prog-b') }, AT + 3);
    db.prepare("UPDATE overlord_acts SET widenedProgramme = 'prog-a' WHERE id = ?").run(byWidened);
    const byRequest = write(db, { targets: [{ kind: 'request', id: String(owned), revision: 0 }] }, AT + 4);
    const other = write(db, { ...inProgramme('prog-b'), targets: [{ kind: 'request', id: String(foreign), revision: 0 }] }, AT + 5);
    const never = write(db, { targets: [{ kind: 'request', id: String(unrouted), revision: 0 }] }, AT + 6);
    const old = write(db, inProgramme('prog-a'), SINCE - 1);
    const owners = requestIdsOwnedBy(db, 'prog-a');
    if (owners.kind !== 'measured') throw new Error('owners unmeasured');
    const ids = idsOf(actsForProgramme(db, 'prog-a', owners.ids, SINCE, 50));
    expect(ids).toEqual([byRequest, byWidened, byTarget, byStored]);
    for (const out of [other, never, old]) expect(ids).not.toContain(out);
  });

  it('answers newest first and caps at the limit', () => {
    const db = openDb();
    const ids = [1, 2, 3, 4].map((i) => write(db, inProgramme('prog-a'), AT + i));
    expect(idsOf(actsForProgramme(db, 'prog-a', [], SINCE, 2))).toEqual([ids[3], ids[2]]);
    expect(idsOf(actsForProgramme(db, 'prog-a', [], SINCE, 10))).toEqual([ids[3], ids[2], ids[1], ids[0]]);
  });

  it('reads the row\'s stored columns back, outcome and seen included', () => {
    const db = openDb();
    const id = write(db, inProgramme('prog-a'), AT + 1);
    set(db, outcome(id, 'overturned', { note: 'undone', at: AT + 20 }));
    markActSeen(db, id, AT + 30);
    const r = actsForProgramme(db, 'prog-a', [], SINCE, 5);
    expect(r).toMatchObject({ kind: 'measured', value: [{ id, state: 'done', outcome: 'overturned', outcomeAt: AT + 20, overturnedAt: AT + 20,
      overturnNote: 'undone', seenAt: AT + 30, programme: 'prog-a' }] });
  });
});

describe('answerActsIn and answerActsForRun', () => {
  // The answer kinds write through `writeActInTx` as any kind does; no raw INSERT and no raw UPDATE is needed here.
  const answer = (db: DatabaseSync, at: number, runId: number | null, kind: OverlordActKind = 'answer-item'): number =>
    write(db, { targets: runId === null ? [] : [{ kind: 'run', id: String(runId), revision: 0 }] }, at, kind);

  it('answerActsIn returns only answer kinds, inside [from, to), oldest first', () => {
    const db = openDb();
    const a = answer(db, AT + 100, 5, 'answer-item');
    const b = answer(db, AT + 200, null, 'answer-ask');
    const c = answer(db, AT + 150, null, 'state-a-fact');
    answer(db, AT + 300, 5, 'answer-item');
    answer(db, AT + 99, 5, 'answer-item');
    write(db, { targets: [{ kind: 'run', id: '5', revision: 0 }] }, AT + 120, 'relay');
    expect(idsOf(answerActsIn(db, AT + 100, AT + 300))).toEqual([a, c, b]);
    expect(idsOf(answerActsIn(db, AT + 101, AT + 200))).toEqual([c]);
  });

  it('answerActsForRun returns only answer kinds whose targets include the run, oldest first', () => {
    const db = openDb();
    const late = answer(db, AT + 200, 5, 'answer-ask');
    const early = answer(db, AT + 100, 5, 'answer-item');
    answer(db, AT + 150, 6, 'answer-item');
    answer(db, AT + 160, null, 'state-a-fact');
    write(db, { targets: [{ kind: 'run', id: '5', revision: 0 }] }, AT + 170, 'relay');
    write(db, { targets: [{ kind: 'request', id: '5', revision: 0 }] }, AT + 180, 'answer-item');
    expect(idsOf(answerActsForRun(db, 5))).toEqual([early, late]);
    expect(idsOf(answerActsForRun(db, 77))).toEqual([]);
  });
});
