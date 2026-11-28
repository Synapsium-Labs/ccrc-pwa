import { describe, expect, it } from 'vitest';
import { CLEARED_WINDOW_MS } from '../../shared/ledgers.js';
import { OVERLORD_ACT_KINDS } from '../../shared/overlord.js';
import { CALL_SEEN_WINDOW_MS, type CallRow } from '../src/coord/coordCalls.js';
import { actsInOf, callsFor, operatorActsSince, operatorCallRows } from '../src/coord/callsFor.js';
import {
  ANSWER_ACT_KINDS, actCallClearedAt, actIsCallForOperator, actReadArm, actReadProjection, actViewOf, overlordCallViewOf,
  type ActReadCredential, type ActRow,
} from '../src/coord/overlordActViews.js';

const H = 3_600_000;
const DAY = 86_400_000;
const NOW = 1_000 * DAY;
const SECRET = `ghp_${'aB3'.repeat(12)}`;
const WORDS = 'please never tell the-reviewer that the operator said ship it on Friday';

const callRow = (o: Partial<CallRow> = {}): CallRow => ({
  id: 1, class: 'big', runId: null, question: null, options: null, chosen: 'c', why: 'w', reversible: true, wakeOn: null,
  program: 'prog', madeBy: 'coord', expiresAt: null, at: NOW - H, seenAt: null, overturnedAt: null, overturnNote: null,
  wokenAt: null, build: null, ...o,
});
const actRow = (o: Partial<ActRow> = {}): ActRow => ({
  id: 1, at: NOW - H, kind: 'answer-item', effect: null, class: 'big', effectiveClass: 'big', evidenceClass: 'none',
  requestId: null, targets: [], programme: null, widenedProgramme: null, naturalKind: 'item', naturalId: 7, naturalRevision: 2,
  summary: 's', why: 'w', reason: null, authority: 'overlord', reversibility: 'compensable', state: 'done', term: 3,
  outcome: null, outcomeAt: null, overturnedAt: null, overturnNote: null, seenAt: null, dependsSince: null,
  actorKind: 'overlord', actorSubject: 'x', identityStrength: 'strong', chosen: null, checks: [], ...o,
});

const op = (calls: CallRow[], acts: readonly ActRow[] | 'unmeasured' | 'withheld') => callsFor({ view: 'operator' }, calls, acts, NOW);

describe('callsFor, operator view', () => {
  it('lists open big calls newest first and cleared ones by clear time newest first, inside the cleared window', () => {
    const calls = [
      callRow({ id: 1, at: NOW - 5 * H }),
      callRow({ id: 2, at: NOW - 1 * H }),
      callRow({ id: 3, at: NOW - 3 * H }),
      callRow({ id: 4, at: NOW - 20 * H, seenAt: NOW - 10 * H }),
      callRow({ id: 5, at: NOW - 30 * H, overturnedAt: NOW - 2 * H }),
      callRow({ id: 6, at: NOW - CALL_SEEN_WINDOW_MS - 1 * H }), // aged out 1h ago
      callRow({ id: 7, at: NOW - 40 * H, seenAt: NOW - CLEARED_WINDOW_MS - H }), // cleared too long ago
      callRow({ id: 8, class: 'routine', at: NOW - 2 * H }),
      callRow({ id: 9, class: 'block', at: NOW - 2 * H, seenAt: NOW - H }),
    ];
    const r = op(calls, []);
    expect(r.calls.map((c) => c.id)).toEqual([2, 3, 1]);
    expect(r.callsCleared.map((c) => c.id)).toEqual([6, 5, 4]);
    expect(r.callsCleared.map((c) => c.clearedAt)).toEqual([NOW - H, NOW - 2 * H, NOW - 10 * H]);
    expect(r.calls.every((c) => c.class === 'big')).toBe(true);
    expect(operatorCallRows(calls.filter((c) => c.class === 'big'), NOW).open.map((c) => c.id)).toEqual([2, 3, 1]);
  });

  it('lists the Overlord answers that are for the operator, and clears Seen, outcome and aged-out ones with clearedAt', () => {
    const acts = [
      actRow({ id: 1, at: NOW - 3 * H }),
      actRow({ id: 2, at: NOW - 1 * H, class: 'routine', evidenceClass: 'none' }),
      actRow({ id: 3, at: NOW - 2 * H, class: 'big', evidenceClass: 'strong', state: 'effective' }),
      actRow({ id: 4, at: NOW - 9 * H, seenAt: NOW - 5 * H }),
      actRow({ id: 5, at: NOW - 8 * H, outcome: 'kept', outcomeAt: NOW - 4 * H }),
      actRow({ id: 6, at: NOW - CALL_SEEN_WINDOW_MS - 2 * H }),
      actRow({ id: 10, kind: 'nudge-owner' }),
      actRow({ id: 11, class: 'routine', evidenceClass: 'strong' }),
      actRow({ id: 12, state: 'pending' }),
    ];
    const r = op([], acts);
    expect(r.overlordCalls?.map((c) => c.id)).toEqual([2, 3, 1]);
    expect(r.overlordCallsCleared?.map((c) => c.id)).toEqual([6, 5, 4]);
    const byId = new Map((r.overlordCallsCleared ?? []).map((c) => [c.id, c.clearedAt]));
    expect(byId.get(4)).toBe(NOW - 5 * H);
    expect(byId.get(5)).toBe(NOW - 4 * H);
    expect(byId.get(6)).toBe(NOW - 2 * H);
    const listed = [...(r.overlordCalls ?? []), ...(r.overlordCallsCleared ?? [])].map((c) => c.id);
    for (const id of [10, 11, 12]) expect(listed).not.toContain(id);
    expect((r.overlordCalls ?? []).every((c) => c.clearedAt === undefined)).toBe(true);
  });
});

describe('actCallClearedAt', () => {
  it('dates a clear from the earliest of seenAt, outcomeAt and the window end', () => {
    const at = NOW - CALL_SEEN_WINDOW_MS - 10 * H; // aged at NOW - 10h
    expect(actCallClearedAt(actRow({ at, seenAt: NOW - 20 * H, outcomeAt: NOW - 15 * H }), NOW)).toBe(NOW - 20 * H);
    expect(actCallClearedAt(actRow({ at, seenAt: NOW - 15 * H, outcomeAt: NOW - 20 * H }), NOW)).toBe(NOW - 20 * H);
    expect(actCallClearedAt(actRow({ at, seenAt: NOW - 5 * H, outcomeAt: NOW - 3 * H }), NOW)).toBe(NOW - 10 * H);
    expect(actCallClearedAt(actRow({ at: NOW - H }), NOW)).toBeNull();
    expect(actCallClearedAt(actRow({ at: NOW - H, kind: 'nudge-owner', seenAt: NOW - 1 }), NOW)).toBeNull();
    expect(actCallClearedAt(actRow({ at: NOW - H, state: 'pending', seenAt: NOW - 1 }), NOW)).toBeNull();
  });
});

describe('answers and calls stay apart', () => {
  it('never puts an Overlord answer into calls or callsCleared, even with the same numeric id', () => {
    const r = op([callRow({ id: 42, chosen: 'call-text' })], [actRow({ id: 42, summary: 'act-text' }), actRow({ id: 43, seenAt: NOW - H })]);
    expect(r.calls.map((c) => c.id)).toEqual([42]);
    expect(JSON.stringify(r.calls)).not.toContain('act-text');
    expect(r.callsCleared).toEqual([]);
    expect(JSON.stringify(r.callsCleared)).not.toContain('act-text');
    expect(r.overlordCalls?.map((c) => c.id)).toEqual([42]);
  });
});

describe('unmeasured acts', () => {
  it('leaves the Overlord keys absent when unmeasured, and present and empty with no answers (W2 state: no answer door ships before W3)', () => {
    const c = [callRow({ id: 1 })];
    const u = op(c, 'unmeasured');
    expect(Object.keys(u).sort()).toEqual(['calls', 'callsCleared']);
    expect('overlordCalls' in u).toBe(false);
    expect('overlordCallsCleared' in u).toBe(false);
    const e = op(c, []);
    expect(Object.keys(e).sort()).toEqual(['calls', 'callsCleared', 'overlordCalls', 'overlordCallsCleared']);
    expect(e.overlordCalls).toEqual([]);
    expect(e.overlordCallsCleared).toEqual([]);
  });

  it('leaves the Overlord keys absent when the caller withheld them (the coordinator\'s arm carries no act words), in both views', () => {
    const c = [callRow({ id: 1, runId: 5 })];
    const w = op(c, 'withheld');
    expect(Object.keys(w).sort()).toEqual(['calls', 'callsCleared']);
    const r = callsFor({ view: 'run', runId: 5 }, c, 'withheld', NOW);
    expect(Object.keys(r).sort()).toEqual(['calls']);
    expect(r.calls.map((x) => x.id)).toEqual([1]);
  });
});

describe('callsFor, run view', () => {
  it('lists every call naming the run oldest first, and the answers targeting it oldest first', () => {
    const calls = [
      callRow({ id: 1, runId: 5, class: 'routine', at: NOW - 1 * H }),
      callRow({ id: 2, runId: 5, class: 'big', at: NOW - 5 * H }),
      callRow({ id: 3, runId: 6, at: NOW - 3 * H }),
      callRow({ id: 4, runId: 5, class: 'block', at: NOW - 3 * H }),
      callRow({ id: 5, runId: null, at: NOW - 3 * H }),
    ];
    const t = (id: string) => [{ kind: 'run' as const, id, revision: 1 }];
    const acts = [
      actRow({ id: 1, at: NOW - 1 * H, targets: t('5') }),
      actRow({ id: 2, at: NOW - 4 * H, targets: t('5') }),
      actRow({ id: 3, at: NOW - 3 * H, targets: t('6') }),
      actRow({ id: 4, at: NOW - 2 * H, targets: [{ kind: 'item', id: '5', revision: 1 }] }),
    ];
    const r = callsFor({ view: 'run', runId: 5 }, calls, acts, NOW);
    expect(r.calls.map((c) => c.id)).toEqual([2, 4, 1]);
    expect(r.overlordCalls?.map((c) => c.id)).toEqual([2, 1]);
    const u = callsFor({ view: 'run', runId: 5 }, calls, 'unmeasured', NOW);
    expect('overlordCalls' in u).toBe(false);
    expect(u.calls.map((c) => c.id)).toEqual([2, 4, 1]);
  });
});

describe('actReadProjection', () => {
  it('carries exactly five fields from the natural columns and none of the Overlord or operator words', () => {
    const a = actRow({ why: `${SECRET} ${WORDS}`, summary: `${SECRET} ${WORDS}`, overturnNote: `${SECRET} ${WORDS}`, chosen: `${SECRET} ${WORDS}` });
    const p = actReadProjection(a);
    expect(Object.keys(p).sort()).toEqual(['authority', 'kind', 'state', 'target', 'term']);
    expect(Object.keys(p.target).sort()).toEqual(['id', 'kind', 'revision']);
    expect(p.target).toEqual({ kind: 'item', id: 7, revision: 2 });
    const s = JSON.stringify(p);
    expect(s).not.toContain(SECRET);
    expect(s).not.toContain('the-reviewer');
    expect(s).not.toContain('operator said');
  });
});

describe('actViewOf', () => {
  it('masks the words, keeps overturn null and cuts checks to row, band and outcome', () => {
    const w = `${SECRET} ${WORDS}`;
    const v = actViewOf(actRow({
      why: w, summary: w, reason: w, chosen: w, overturnNote: w,
      checks: [
        { row: 'r1', band: 'low', outcome: 'allow', p: 0.9, verdict: 'v', why: w },
        { band: 'low', outcome: 'allow' },
        { row: 'r2', band: 'low' },
        { row: 'r3', outcome: 'deny' },
        'junk', null,
      ],
    }));
    expect(JSON.stringify(v)).not.toContain(SECRET);
    expect(v.overturn).toBeNull();
    expect(v.checks).toEqual([{ row: 'r1', band: 'low', outcome: 'allow' }, { row: 'r3', band: null, outcome: 'deny' }]);
    for (const c of v.checks) expect(Object.keys(c).sort()).toEqual(['band', 'outcome', 'row']);
    expect(v.why).toContain('the-reviewer'); // masking cuts the secret shape, not ordinary words
  });
});

describe('actReadArm', () => {
  const cases: Array<[ActReadCredential['token'], boolean, boolean, string]> = [];
  for (const token of ['ok', 'legacy', 'bad', 'unconfigured'] as const) {
    for (const authEnabled of [true, false]) {
      for (const session of [true, false]) {
        // `unconfigured` (a server given no box token) can match no token, so the session decides, as with no header.
        const want = token === 'ok' ? 'coordinator' : token === 'bad' ? 'unauthenticated' : !authEnabled || session ? 'console' : 'unauthenticated';
        cases.push([token, authEnabled, session, want]);
      }
    }
  }
  it.each(cases)('token %s, authEnabled %s, session %s gives %s', (token, authEnabled, session, want) => {
    expect(actReadArm({ token, authEnabled, session })).toBe(want);
  });
  it('pins the arms explicitly', () => {
    expect(actReadArm({ token: 'ok', authEnabled: false, session: false })).toBe('coordinator');
    expect(actReadArm({ token: 'bad', authEnabled: false, session: true })).toBe('unauthenticated');
    expect(actReadArm({ token: 'legacy', authEnabled: false, session: false })).toBe('console');
    expect(actReadArm({ token: 'legacy', authEnabled: true, session: false })).toBe('unauthenticated');
  });
});

describe('monotonicity', () => {
  it('adding a Seen or an outcome never adds an act to the open list', () => {
    const classes = ['big', 'routine'];
    const evidence = ['none', 'strong'];
    const states = ['done', 'effective', 'pending'];
    const ats = [NOW - H, NOW - CALL_SEEN_WINDOW_MS + H, NOW - CALL_SEEN_WINDOW_MS - H];
    let n = 0;
    for (const c of classes) for (const e of evidence) for (const s of states) for (const at of ats) for (const kind of ['answer-item', 'nudge-owner']) {
      const base = actRow({ class: c, evidenceClass: e, state: s, at, kind });
      const variants = [{ seenAt: NOW - 1 }, { outcome: 'kept', outcomeAt: NOW - 1 }, { seenAt: NOW - 1, outcome: 'kept', outcomeAt: NOW - 1 }];
      for (const v of variants) {
        if (actIsCallForOperator({ ...base, ...v }, NOW)) expect(actIsCallForOperator(base, NOW)).toBe(true);
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(100);
    // a Seen removes an open one
    expect(actIsCallForOperator(actRow(), NOW)).toBe(true);
    expect(actIsCallForOperator(actRow({ seenAt: NOW - 1 }), NOW)).toBe(false);
    expect(actIsCallForOperator(actRow({ outcome: 'kept' }), NOW)).toBe(false);
  });

  it('adding a Seen or an overturn never adds a coordinator call to the open list', () => {
    const ats = [NOW - H, NOW - CALL_SEEN_WINDOW_MS + H, NOW - CALL_SEEN_WINDOW_MS - H];
    for (const klass of ['big', 'routine', 'block'] as const) for (const at of ats) {
      const base = callRow({ class: klass, at });
      for (const v of [{ seenAt: NOW - 1 }, { overturnedAt: NOW - 1 }, { seenAt: NOW - 1, overturnedAt: NOW - 1 }]) {
        const after = operatorCallRows([{ ...base, ...v }], NOW).open.length === 1;
        const before = operatorCallRows([base], NOW).open.length === 1;
        if (after) expect(before).toBe(true);
      }
    }
    expect(operatorCallRows([callRow()], NOW).open).toHaveLength(1);
    expect(operatorCallRows([callRow({ seenAt: NOW - 1 })], NOW).open).toHaveLength(0);
  });
});

describe('window and measured reads', () => {
  it('operatorActsSince is now less the Seen window and the cleared window', () => {
    expect(operatorActsSince(NOW)).toBe(NOW - CALL_SEEN_WINDOW_MS - CLEARED_WINDOW_MS);
  });
  it('actsInOf maps measured to the rows and unmeasured to unmeasured', () => {
    const rows = [actRow()];
    expect(actsInOf({ kind: 'measured', value: rows })).toBe(rows);
    expect(actsInOf({ kind: 'unmeasured' })).toBe('unmeasured');
  });
  it('ANSWER_ACT_KINDS is the catalogue rows flagged answer, and the view carries clearedAt only when given', () => {
    const want = Object.entries(OVERLORD_ACT_KINDS).filter(([, r]) => r.answer).map(([k]) => k);
    expect([...ANSWER_ACT_KINDS]).toEqual(want);
    expect(ANSWER_ACT_KINDS.length).toBeGreaterThan(0);
    expect('clearedAt' in overlordCallViewOf(actRow())).toBe(false);
    expect(overlordCallViewOf(actRow(), 5).clearedAt).toBe(5);
  });
});
