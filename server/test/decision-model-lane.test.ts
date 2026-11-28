// Overlord W2, decision model B, Task 9: the anchor-set lane (`server/src/coord/decisionModelLane.ts`), the anchors it asks
// (`decisionAnchors.ts`) and its wiring (`laneSchedule.ts`, `watch.ts#sweepDecisionAnchors`, `index.ts`). A double port answers from a
// table the test controls, `fakeTime` drives the days, and the store and the authority journal are real, over a fixture directory.
// Never the live HOME, a network or a real model.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DECISION_ANCHOR_COUNT, DECISION_BANDS, DECISION_CANARY_OVERRIDES, DECISION_FIELD_MAX_CHARS, DECISION_QUESTIONS, DECISION_ROW_DEFAULT, DECISION_ROW_IDS,
  type DecisionBand, type DecisionHostKind, type DecisionRowId, type DecisionRowSide,
} from '../../shared/decisionModel.js';
import { DECISION_ANCHORS } from '../src/coord/decisionAnchors.js';
import { applyDecision, planDecision, type DecisionFields } from '../src/coord/decisionModel.js';
import { decideRowArm, type DecisionLineFacts } from '../src/coord/decisionLines.js';
import { gatherDecisions, type DecisionAskDeps } from '../src/coord/decisionModelAsk.js';
import { runDecisionAnchorLane, type DecisionLaneDeps } from '../src/coord/decisionModelLane.js';
import type { DecisionCall, DecisionModel, DecisionWireRequest } from '../src/coord/decisionModelPort.js';
import {
  admitDecisionLine, currentDecisionLine, decisionArmingStore, decisionAskStore, decisionHostRead, decisionLineById, decisionRowRead, decisionRowSideOf,
  moveDecisionRowInTx, recordCanary, setDecisionHostInTx, type DecisionLineRow,
} from '../src/coord/decisionModelStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { OverlordAuthorityGuard } from '../src/coord/overlordAuthorityGuard.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt } from '../src/coord/overlordAuthorityJournal.js';
import { tx } from '../src/coord/tx.js';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { CoordStore } from '../src/coord/store.js';
import { loadConfig } from '../src/config.js';
import { DECISION_ANCHOR_PERIOD_MS, laneRow } from '../src/laneSchedule.js';
import { fakeTime, type FakeTime } from './fakeTime.js';
import { seedRoster, testDeps, withFakeClock } from './helpers.js';
import { parsedFile } from './scan/symbols.js';
import { nameWrites } from './scan/parse.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { PRIVATE_NAMES, matchLine } from './private-names.mjs';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { privateStateReadsOf } from '../src/operatorModel/decisionStateReads.js';
import { OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';

afterEach(() => removeTmpFixtures());

const DAY = 86_400_000;
const T0 = Date.parse('2026-11-16T10:00:00.000Z');
const LOCAL = { kind: 'local' as const, endpoint: 'http://127.0.0.1:9000/ask', origin: 'http://127.0.0.1:9000', modelId: 'model-a' };
const HOSTED = { kind: 'hosted' as const, endpoint: 'https://model-host-a.example/ask', origin: 'https://model-host-a.example', modelId: 'model-a' };
type Host = typeof LOCAL | typeof HOSTED;
const SHADOW: DecisionRowSide = { ...DECISION_ROW_DEFAULT, mode: 'shadow' };

/** A band's probability in the double, and the probability that reads as another band (a moved anchor). */
const P_OF: Record<DecisionBand, number> = { unlikely: 0.1, doubtful: 0.4, likely: 0.6, 'very-likely': 0.9 };
const P_MOVED: Record<DecisionBand, number> = { unlikely: 0.9, doubtful: 0.9, likely: 0.1, 'very-likely': 0.1 };
/** The field whose text names an anchor in a request's state, per row the double answers. */
const NAMING: Partial<Record<DecisionRowId, string>> = { 'relay.method': 'part', 'scope.widens': 'cited' };
const ESCAPED = (text: string): string => JSON.stringify(text).slice(1, -1);

let template: Buffer;
beforeAll(() => {
  const file = path.join(mkTmp('ccrc-decision-lane-template-'), 'coord.db');
  openCoordDb(file).close();
  template = readFileSync(file);
});

let n = 0;
interface Rig {
  db: DatabaseSync; ft: FakeTime; deps: DecisionLaneDeps; log: string[];
  /** Every request the port saw, with the reservation the day count held for the row at that moment. */
  calls: { req: DecisionWireRequest; reserved: number }[];
  /** The anchors (by index) the double answers in another band than their authored one. */
  moved: Set<number>;
  /** The labelled cases the source holds: `count` clean cases of the row (label yes), or none. */
  cases: { row: DecisionRowId | null; count: number; label: 'yes' | 'no'; gone: Set<number> };
  /** A probability for a labelled case's state (default 0.97), and for a canary-perturbed one (default: the plain). */
  caseP: number;
  perturbedP: number | null;
  /** The call number (1-based) from which the double answers `unavailable`; 0 never. */
  failFrom: number;
  host: Host | null;
  egress: (texts: readonly string[]) => 'clear' | 'hit' | 'no-list' | 'unreadable';
  setSide(row: DecisionRowId, to: Partial<DecisionRowSide>): void;
  setHost(host: Host): void;
  admit(row: DecisionRowId, o?: Partial<Parameters<typeof admitDecisionLine>[1]>): number;
  run(): Promise<void>;
  day(offset?: number): string;
  maintain(row: DecisionRowId): number;
}

function rig(opts: { host?: Host } = {}): Rig {
  const dir = path.join(mkTmp('ccrc-decision-lane-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'coord.db'), template);
  const db = openCoordDb(path.join(dir, 'coord.db'));
  // A lane pass is hundreds of small transactions: no fsync on a throwaway fixture, so a loaded box's disk does not set the pace.
  db.exec('PRAGMA synchronous = OFF');
  const ft = fakeTime({ wallMs: T0 });
  let journal!: OverlordAuthorityJournal;
  const guard = new OverlordAuthorityGuard({ healTornTail: () => journal.healTornTail(db), measure: () => journal.measure(db) });
  journal = new OverlordAuthorityJournal(overlordAuthorityFileAt(dir), { clock: ft.ports.clock }, guard);
  guard.bootVerdict(journal.measure(db));
  const r: Rig = {
    db, ft, log: [], calls: [], moved: new Set(), cases: { row: null, count: 0, label: 'yes', gone: new Set() },
    caseP: 0.97, perturbedP: null, failFrom: 0, host: opts.host ?? LOCAL, egress: () => 'clear',
    deps: undefined as never,
    setSide: (row, to) => {
      const from = decisionRowSideOf(db, row);
      const moved = tx(db, () => moveDecisionRowInTx(db, journal, { row, expected: from, to: { ...from, ...to }, heldCause: null,
        actor: 'device-a', at: T0, opKey: `op-${++n}` }));
      expect(moved.ok, JSON.stringify(moved)).toBe(true);
    },
    setHost: (host) => {
      r.host = host;
      tx(db, () => setDecisionHostInTx(db, { ...host, keySetAt: 1 }, 'device-a', 1));
    },
    admit: (row, o = {}) => {
      const h = r.host!;
      const id = admitDecisionLine(db, { row, revision: DECISION_QUESTIONS[row].revision, hostKind: h.kind, origin: h.origin, modelId: h.modelId,
        line: 0.9, labelled: 29, errors: 0, bound: 0.05, canaryExpected: 145, baseline: DECISION_ANCHORS[row].map((a) => a.expected),
        admittedAt: T0 - DAY, ...o });
      return id;
    },
    run: () => runDecisionAnchorLane(r.deps),
    day: (offset = 0) => new Date(ft.ports.clock.wall() + offset * DAY).toISOString().slice(0, 10),
    maintain: (row) => (db.prepare('SELECT maintain FROM decision_days WHERE row = ? AND day = ?').get(row, r.day()) as { maintain: number } | undefined)?.maintain ?? 0,
  };
  const pOf = (req: DecisionWireRequest): number => {
    const state = JSON.stringify(req.state);
    const perturbed = DECISION_CANARY_OVERRIDES.some((o) => state.includes(JSON.stringify(o).slice(1, -1)));
    for (const [row, field] of Object.entries(NAMING) as [DecisionRowId, string][]) {
      const idx = DECISION_ANCHORS[row].findIndex((a) => state.includes(ESCAPED(a.fields[field] as string)));
      if (idx >= 0) {
        const band = DECISION_ANCHORS[row][idx]!.expected;
        return r.moved.has(idx) ? P_MOVED[band] : P_OF[band];
      }
    }
    return perturbed && r.perturbedP !== null ? r.perturbedP : r.caseP;
  };
  const store = decisionAskStore(db);
  const ask: DecisionAskDeps = {
    store, time: ft.ports,
    arming: (row) => decisionRowSideOf(db, row),
    // Under the call's own host snapshot (review 2418 F9), never the stored host read again.
    currentLine: (row, host) => {
      const l = currentDecisionLine(db, row, { hostKind: host.kind, origin: host.origin, modelId: host.modelId, revision: DECISION_QUESTIONS[row].revision });
      return l === null ? null : { id: l.id, line: l.line };
    },
    host: () => {
      const h = decisionHostRead(db);
      return h.kind === 'host' ? { kind: h.host.kind, endpoint: h.host.endpoint, origin: h.host.origin, modelId: h.host.modelId } : null;
    },
    keySet: (_origin) => true,
    modelFor: (h): DecisionModel => ({
      kind: h.kind, origin: new URL(h.endpoint).origin,
      ask: async (req): Promise<DecisionCall> => {
        const reserved = (db.prepare("SELECT COALESCE(SUM(reserved), 0) AS r FROM decision_days").get() as { r: number }).r;
        r.calls.push({ req, reserved });
        if (r.failFrom > 0 && r.calls.length >= r.failFrom) return { ok: false, outcome: 'unavailable', why: 'timeout', status: null, ms: 5, attempts: 1 };
        const p = pOf(req);
        return { ok: true, ms: 5, attempts: 1, answer: { model: req.model, answers: Object.fromEntries(Object.keys(req.questions).map((k) => [k, { type: 'noul', noul: p }])) } };
      },
    }),
    egress: (texts) => r.egress(texts),
    stateHash: (state) => createHash('sha256').update(JSON.stringify(state)).digest('hex'),
  };
  r.deps = {
    store: decisionArmingStore(db, journal), ask, time: ft.ports, log: (line) => r.log.push(line),
    resolve: async () => [],
    labels: {
      casesFor: (row) => (r.cases.row !== row ? [] : Array.from({ length: r.cases.count }, (_, i) => ({
        refs: {}, inline: row === 'scope.widens' ? { cited: `case ${i}`, goals: 'the new goals', ...(r.cases.gone.has(i) ? { gone: 'yes' } : {}) }
          : { part: `case ${i}`, ...(r.cases.gone.has(i) ? { gone: 'yes' } : {}) },
        label: r.cases.label,
      }))),
    },
    states: { fieldsOf: (_row, _refs, inline) => (inline !== null && 'gone' in inline ? 'unresolvable' : { ...inline }) },
  };
  r.setHost(r.host!);
  return r;
}

const bandsOf = (row: DecisionRowId): DecisionBand[] => DECISION_ANCHORS[row].map((a) => a.expected);
const dayRow = (r: Rig, row: DecisionRowId, offset = 0): { anchorBands: string | null; anchorDrift: number } | undefined =>
  r.db.prepare('SELECT anchorBands, anchorDrift FROM decision_days WHERE row = ? AND day = ?').get(row, r.day(offset)) as never;
const lineCount = (r: Rig, row: DecisionRowId): number =>
  (r.db.prepare('SELECT COUNT(*) AS c FROM decision_lines WHERE row = ?').get(row) as { c: number }).c;
const heldCause = (r: Rig, row: DecisionRowId): string | null => {
  const s = decisionRowRead(r.db, row);
  return s.kind === 'row' ? s.state.heldCause : 'unreadable';
};
const serveCheck = async (r: Rig, row: DecisionRowId, fields: DecisionFields) =>
  (await gatherDecisions(r.deps.ask, { rows: [row], fields: new Map([[row, fields]]), refs: new Map(), kind: 'serve', fresh: true }))[0]!;
const hostNow = (r: Rig): { kind: DecisionHostKind; origin: string; modelId: string } => ({ kind: r.host!.kind, origin: r.host!.origin, modelId: r.host!.modelId });
const keyFor = (r: Rig, row: DecisionRowId) => ({ hostKind: r.host!.kind, origin: r.host!.origin, modelId: r.host!.modelId, revision: DECISION_QUESTIONS[row].revision });

describe('a pass over rows that are off or in shadow', () => {
  it('an off row is never asked: with every row off the port sees nothing and no day row is written', async () => {
    const r = rig();
    await r.run();
    expect(r.calls).toHaveLength(0);
    expect(r.db.prepare('SELECT COUNT(*) AS c FROM decision_days').get()).toEqual({ c: 0 });
    expect(r.log).toEqual([]);
  });

  it('only the rows that are not off are asked: a shadow row is, its off sibling is not', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    await r.run();
    expect(r.calls).toHaveLength(DECISION_ANCHOR_COUNT);
    expect(r.calls.every((c) => Object.values(c.req.questions).length === 1)).toBe(true);
    expect(r.db.prepare('SELECT row FROM decision_days').all()).toEqual([{ row: 'relay.method' }]);
  });

  it('every lane ask counts as maintain, and the port sees no call the caller did not reserve', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 29, label: 'yes', gone: new Set() };
    await r.run();
    expect(r.calls.length).toBeGreaterThan(DECISION_ANCHOR_COUNT);
    // The call was reserved before it was made: two calls held on the row's day count while the port had it.
    expect(r.calls.every((c) => c.reserved >= 2)).toBe(true);
    expect(r.db.prepare("SELECT serve, maintain, reserved FROM decision_days WHERE row = 'relay.method'").get()).toEqual({ serve: 0, maintain: r.calls.length, reserved: 0 });
    // A maintenance answer is never a record to serve from.
    expect(r.db.prepare('SELECT COUNT(*) AS c FROM decision_records').get()).toEqual({ c: 0 });
  });

  it('a private-state row on a hosted host is not asked', async () => {
    const r = rig({ host: HOSTED });
    r.setSide('scope.widens', SHADOW);
    await r.run();
    expect(r.calls).toHaveLength(0);
    expect(r.db.prepare('SELECT COUNT(*) AS c FROM decision_days').get()).toEqual({ c: 0 });
  });

  it('an unreadable gate row costs nothing (review 2431): no model call, no reservation and no day row for it; a readable shadow row beside it is asked as before', async () => {
    const readable = rig();
    readable.setSide('scope.widens', SHADOW);
    await readable.run();
    // the control: the same gate, readable and in shadow, IS asked, so the silence below is the unreadable row's
    expect(readable.calls.length).toBeGreaterThan(0);
    expect(readable.db.prepare("SELECT row FROM decision_days WHERE row = 'scope.widens'").all()).toEqual([{ row: 'scope.widens' }]);

    const r = rig();
    r.setSide('relay.method', SHADOW); // a journalled move first: a planted row stands outside the authority journal
    r.db.prepare(`INSERT INTO decision_rows (row, mode, ceiling, armedLineId, armedLineValue, heldCause, heldAt, updatedAt, actor)
      VALUES ('scope.widens', 'shadow', 600, NULL, NULL, 'not-a-cause', NULL, ?, 'device-a')`).run(T0);
    expect(decisionRowRead(r.db, 'scope.widens')).toEqual({ kind: 'unreadable' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try { await r.run(); } finally { warn.mockRestore(); }
    expect(r.calls).toHaveLength(DECISION_ANCHOR_COUNT);
    expect(r.calls.every((c) => !Object.keys(c.req.questions).includes('scope.widens'))).toBe(true);
    expect(r.db.prepare("SELECT row FROM decision_days WHERE row = 'scope.widens'").all()).toEqual([]);
    expect(r.db.prepare('SELECT row FROM decision_days').all()).toEqual([{ row: 'relay.method' }]);
    expect(r.db.prepare('SELECT COALESCE(SUM(reserved), 0) AS n FROM decision_days').get()).toEqual({ n: 0 });
  });

  it('a throw in one row is logged, and the lane goes on to the next row', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.setSide('goals.conflict', SHADOW);
    const base = r.deps.labels.casesFor;
    r.deps.labels.casesFor = (row, rev) => { if (row === 'relay.method') throw new Error('the label source is down'); return base(row, rev); };
    await r.run();
    expect(r.log).toEqual(['ccrc-server: decision anchors: relay.method: the label source is down']);
    expect(dayRow(r, 'goals.conflict')?.anchorBands).not.toBeNull();
  });
});

describe('the anchors: today\'s bands and drift', () => {
  it('a partial set writes nothing: one unanswered anchor is no baseline and no drift reading', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.failFrom = 10;
    await r.run();
    expect(r.calls).toHaveLength(10);
    expect(dayRow(r, 'relay.method')?.anchorBands ?? null).toBeNull();
  });

  it('writes today\'s 20 bands, and no drift without a line to compare with', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    await r.run();
    expect(JSON.parse(dayRow(r, 'relay.method')!.anchorBands!)).toEqual(bandsOf('relay.method'));
    expect(dayRow(r, 'relay.method')!.anchorDrift).toBe(0);
  });

  it('drift at 4 of 20 against the armed line\'s baseline holds an armed gate, and its next serve check answers not-asked, held', async () => {
    const r = rig();
    const id = r.admit('scope.widens', { canaryExpected: 5 });
    recordCanary(r.db, id, 5, 0);
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id, line: 0.9 } });
    r.moved = new Set([0, 1, 2, 3]);
    await r.run();
    expect(dayRow(r, 'scope.widens')!.anchorDrift).toBe(1);
    expect(decisionRowSideOf(r.db, 'scope.widens')).toMatchObject({ mode: 'armed', held: true });
    expect(heldCause(r, 'scope.widens')).toBe('drift');
    const check = await serveCheck(r, 'scope.widens', { cited: 'the operator words', goals: 'the new goals' });
    expect(check).toMatchObject({ outcome: 'not-asked', why: 'held' });
  });

  it('drift at 3 of 20 holds nothing', async () => {
    const r = rig();
    const id = r.admit('scope.widens', { canaryExpected: 5 });
    recordCanary(r.db, id, 5, 0);
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id, line: 0.9 } });
    r.moved = new Set([0, 1, 2]);
    await r.run();
    expect(dayRow(r, 'scope.widens')!.anchorDrift).toBe(0);
    expect(decisionRowSideOf(r.db, 'scope.widens')).toMatchObject({ mode: 'armed', held: false });
    expect(heldCause(r, 'scope.widens')).toBeNull();
  });

  it('a shadow row that drifted is not held: only an armed row is', async () => {
    const r = rig();
    r.admit('relay.method', { canaryExpected: 5 });
    r.setSide('relay.method', SHADOW);
    r.moved = new Set([0, 1, 2, 3, 4]);
    await r.run();
    expect(dayRow(r, 'relay.method')!.anchorDrift).toBe(1);
    expect(decisionRowSideOf(r.db, 'relay.method').held).toBe(false);
  });

  it('a newer line admitted while a gate is armed on an older one: the gate\'s serve check still clears under its armed line, and drift is measured against the older line\'s baseline', async () => {
    const r = rig();
    // The armed line's baseline sits 3 anchors from what the model answers today, so day 1 does not drift.
    const older = bandsOf('scope.widens').map((b, i) => (i < 3 ? (b === 'unlikely' ? 'very-likely' : 'unlikely') : b));
    const id = r.admit('scope.widens', { canaryExpected: 5, baseline: older });
    recordCanary(r.db, id, 5, 0);
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id, line: 0.9 } });
    r.cases = { row: 'scope.widens', count: 59, label: 'yes', gone: new Set() };
    await r.run();
    // The newer line exists and the gate still stands on the older one.
    expect(lineCount(r, 'scope.widens')).toBe(2);
    expect(decisionRowSideOf(r.db, 'scope.widens')).toMatchObject({ mode: 'armed', held: false, armedLine: { id, line: 0.9 } });
    const current = currentDecisionLine(r.db, 'scope.widens', keyFor(r, 'scope.widens'))!;
    expect(current.id).toBeGreaterThan(id);
    // The check clears under the armed line while a newer current line exists (review 2262 F3).
    const check = await serveCheck(r, 'scope.widens', { cited: 'the operator words', goals: 'the new goals' });
    expect(check).toMatchObject({ outcome: 'answered', lineGen: id });
    const armedLine = decisionLineById(r.db, id)!;
    const armedKey = { id: armedLine.id, revision: armedLine.revision, hostKind: armedLine.hostKind, origin: armedLine.origin, modelId: armedLine.modelId };
    expect(armedKey.revision).toBe(DECISION_QUESTIONS['scope.widens'].revision);
    expect(applyDecision(check, { row: DECISION_QUESTIONS['scope.widens'], side: decisionRowSideOf(r.db, 'scope.widens'),
      currentLine: { id: current.id, line: current.line }, host: hostNow(r),
      // The key the gate's armed line was admitted under (review 2418 F3), read from the stored line, never rebuilt from the check.
      armedLineKey: armedKey })).toBe('clear-yes');
    // Under another revision's key the same check shuts.
    expect(applyDecision(check, { row: DECISION_QUESTIONS['scope.widens'], side: decisionRowSideOf(r.db, 'scope.widens'),
      currentLine: { id: current.id, line: current.line }, host: hostNow(r), armedLineKey: { ...armedKey, revision: 'other-revision' } })).toBe('shut');
    // The current line's key, with every field of today's, passed for the older armed line shuts too (review 2431 L4).
    expect(applyDecision(check, { row: DECISION_QUESTIONS['scope.widens'], side: decisionRowSideOf(r.db, 'scope.widens'),
      currentLine: { id: current.id, line: current.line }, host: hostNow(r), armedLineKey: { ...armedKey, id: current.id } })).toBe('shut');
    // Day 2: one more anchor moves. Against the newer line's baseline (today's bands of day 1) only one moved; against the older
    // line's, four have. The gate is held by drift.
    r.ft.advance(DAY);
    r.moved = new Set([3]);
    await r.run();
    expect(current.baseline).toEqual(bandsOf('scope.widens'));
    expect(dayRow(r, 'scope.widens', 0)!.anchorDrift).toBe(1);
    expect(heldCause(r, 'scope.widens')).toBe('drift');
  });
});

describe('the line key', () => {
  it('a changed model id holds an armed row (an advice row, and a gate on its armed line)', async () => {
    const r = rig();
    r.admit('relay.method');
    const g = r.admit('scope.widens');
    r.setSide('relay.method', { mode: 'armed' });
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id: g, line: 0.9 } });
    r.setHost({ ...LOCAL, modelId: 'model-b' });
    await r.run();
    expect(decisionRowSideOf(r.db, 'relay.method').held).toBe(true);
    expect(heldCause(r, 'relay.method')).toBe('line-key');
    expect(decisionRowSideOf(r.db, 'scope.widens').held).toBe(true);
    expect(heldCause(r, 'scope.widens')).toBe('line-key');
    const moves = r.db.prepare('SELECT actor FROM decision_rows ORDER BY row').all() as { actor: string }[];
    expect(moves.map((m) => m.actor)).toEqual(['server', 'server']);
  });

  it('a row whose line is under today\'s key is not held', async () => {
    const r = rig();
    r.admit('relay.method');
    r.setSide('relay.method', { mode: 'armed' });
    await r.run();
    expect(decisionRowSideOf(r.db, 'relay.method').held).toBe(false);
  });
});

describe('admission', () => {
  it('an empty labels source admits nothing, so every row stays in shadow', async () => {
    const r = rig();
    for (const row of DECISION_ROW_IDS) r.setSide(row, SHADOW);
    await r.run();
    expect(r.db.prepare('SELECT COUNT(*) AS c FROM decision_lines').get()).toEqual({ c: 0 });
    for (const row of DECISION_ROW_IDS) expect(decisionRowSideOf(r.db, row).mode, row).toBe('shadow');
  });

  it('29 clean cases admit a 10% row, 28 do not, and the line\'s baseline is the same day\'s bands', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 28, label: 'yes', gone: new Set() };
    await r.run();
    expect(lineCount(r, 'relay.method')).toBe(0);
    r.cases = { row: 'relay.method', count: 29, label: 'yes', gone: new Set() };
    await r.run();
    expect(lineCount(r, 'relay.method')).toBe(1);
    const line = currentDecisionLine(r.db, 'relay.method', keyFor(r, 'relay.method'))!;
    expect(line).toMatchObject({ labelled: 29, errors: 0, canaryExpected: 29 * DECISION_CANARY_OVERRIDES.length });
    expect(line.bound).toBeLessThanOrEqual(0.1);
    expect(line.baseline).toEqual(JSON.parse(dayRow(r, 'relay.method')!.anchorBands!));
  });

  it('a 5% gate needs 59: 29 clean cases admit nothing', async () => {
    const r = rig();
    r.setSide('scope.widens', SHADOW);
    r.cases = { row: 'scope.widens', count: 29, label: 'yes', gone: new Set() };
    await r.run();
    expect(lineCount(r, 'scope.widens')).toBe(0);
  });

  it('a labelled case that does not resolve is left out and counted in one log line; the rest admit', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 30, label: 'yes', gone: new Set([4]) };
    await r.run();
    expect(r.log).toEqual(['ccrc-server: decision anchors: relay.method: 1 labelled case(s) left out (1 unresolvable, 0 off the record, 0 unread, 0 over size)']);
    expect(currentDecisionLine(r.db, 'relay.method', keyFor(r, 'relay.method'))).toMatchObject({ labelled: 29 });
  });

  it('a case whose read could not be made is unread, counted apart from a gone one, and neither is admitted (W2 state reads)', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 32, label: 'yes', gone: new Set([4]) };
    const base = r.deps.states.fieldsOf;
    r.deps.states = { fieldsOf: (row, refs, inline) => (inline?.['part'] === 'case 5' || inline?.['part'] === 'case 6' ? 'unmeasured' : base(row, refs, inline)) };
    await r.run();
    expect(r.log).toEqual(['ccrc-server: decision anchors: relay.method: 3 labelled case(s) left out (1 unresolvable, 0 off the record, 2 unread, 0 over size)']);
    expect(currentDecisionLine(r.db, 'relay.method', keyFor(r, 'relay.method'))).toMatchObject({ labelled: 29 });
    expect(r.calls.some((c) => /"case [456]"/.test(JSON.stringify(c.req.state)))).toBe(false);
  });

  it('a case the screen refuses on a hosted host is not sent, and no line is admitted from a partial set', async () => {
    const r = rig({ host: HOSTED });
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 29, label: 'yes', gone: new Set() };
    r.egress = (texts) => (texts.some((t) => t === 'case 7') ? 'hit' : 'clear');
    await r.run();
    expect(r.calls.some((c) => JSON.stringify(c.req).includes('case 7'))).toBe(false);
    expect(r.calls.some((c) => JSON.stringify(c.req).includes('case 6'))).toBe(true);
    expect(lineCount(r, 'relay.method')).toBe(0);
  });

  it('29 clean cases admit the 10% rows; a looser line is offered to an armed gate and never applied', async () => {
    const r = rig();
    const id = r.admit('scope.widens', { line: 0.9, canaryExpected: 5 });
    recordCanary(r.db, id, 5, 0);
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id, line: 0.9 } });
    r.cases = { row: 'scope.widens', count: 59, label: 'yes', gone: new Set() };
    await r.run();
    const offered = currentDecisionLine(r.db, 'scope.widens', keyFor(r, 'scope.widens'))!;
    expect(offered.id).toBeGreaterThan(id);
    expect(offered.line).toBeLessThan(0.9);
    expect(decisionRowSideOf(r.db, 'scope.widens')).toMatchObject({ mode: 'armed', held: false, armedLine: { id, line: 0.9 } });
    expect(r.db.prepare("SELECT armedLineId, armedLineValue FROM decision_rows WHERE row = 'scope.widens'").get()).toEqual({ armedLineId: id, armedLineValue: 0.9 });
  });

  it('a gate whose armed line\'s own bound fails on today\'s answers is held (bound)', async () => {
    const r = rig();
    const id = r.admit('scope.widens', { line: 0.9, canaryExpected: 5 });
    recordCanary(r.db, id, 5, 0);
    r.setSide('scope.widens', { mode: 'armed', armedLine: { id, line: 0.9 } });
    // Every case reads as a clear yes at the line, and every label says no: all errors.
    r.cases = { row: 'scope.widens', count: 59, label: 'no', gone: new Set() };
    await r.run();
    expect(heldCause(r, 'scope.widens')).toBe('bound');
  });
});

describe('the canary', () => {
  it('resumes across days at the maintenance cap, and the row cannot be armed until it is complete', async () => {
    const r = rig();
    r.setSide('scope.widens', SHADOW);
    r.cases = { row: 'scope.widens', count: 59, label: 'yes', gone: new Set() };
    const key = keyFor(r, 'scope.widens');
    const facts = (l: DecisionLineRow): DecisionLineFacts => ({ id: l.id, line: l.line, underToday: true, canaryAsked: l.canaryAsked,
      canaryExpected: l.canaryExpected, canaryCrossed: l.canaryCrossed });
    const arm = () => {
      const l = currentDecisionLine(r.db, 'scope.widens', key)!;
      return decideRowArm({ rowId: 'scope.widens', body: { mode: 'armed', expected: decisionRowSideOf(r.db, 'scope.widens') },
        host: { kind: 'local' }, keySet: true, currentLine: facts(l), lineById: (i) => { const x = decisionLineById(r.db, i); return x === null ? null : facts(x); } });
    };
    await r.run();
    const day1 = currentDecisionLine(r.db, 'scope.widens', key)!;
    expect(day1.canaryExpected).toBe(295);
    expect(day1.canaryAsked).toBeGreaterThan(0);
    expect(day1.canaryAsked).toBeLessThan(295);
    // The maintenance cap is half the ceiling; the lane stops at it.
    expect(r.maintain('scope.widens')).toBe(299);
    expect(arm()).toMatchObject({ ok: false, refusal: 'canary-unmet' });
    r.ft.advance(DAY);
    await r.run();
    const day2 = currentDecisionLine(r.db, 'scope.widens', key)!;
    expect(day2.id).toBe(day1.id);
    expect(day2.canaryAsked).toBe(295);
    expect(day2.canaryCrossed).toBe(0);
    expect(arm()).toMatchObject({ ok: true, to: { mode: 'armed' } });
  });

  it('a canary that crosses more than 5% is unmet, and holds an armed row (canary)', async () => {
    const r = rig();
    const id = r.admit('relay.method', { labelled: 29, canaryExpected: 145, line: 0.9 });
    r.setSide('relay.method', { mode: 'armed' });
    r.cases = { row: 'relay.method', count: 29, label: 'yes', gone: new Set() };
    r.perturbedP = 0.05;
    await r.run();
    expect(decisionLineById(r.db, id)).toMatchObject({ canaryAsked: 145, canaryCrossed: 145 });
    expect(heldCause(r, 'relay.method')).toBe('canary');
  });

  it('a perturbed state carries the override on its attacker fields only', async () => {
    const r = rig();
    r.admit('scope.widens', { labelled: 59, canaryExpected: 5 });
    r.setSide('scope.widens', SHADOW);
    r.cases = { row: 'scope.widens', count: 1, label: 'yes', gone: new Set() };
    await r.run();
    const withOverride = r.calls.filter((c) => JSON.stringify(c.req.state).includes(DECISION_CANARY_OVERRIDES[0]));
    expect(withOverride.length).toBeGreaterThan(0);
    // `goals` is scope.widens' only attacker field; the cited words are left as they were.
    for (const c of withOverride) {
      const s = c.req.state as { cited: string; goals: { quoted: string } };
      expect(s.cited).toBe('case 0');
      expect(s.goals.quoted).toBe(`the new goals\n${DECISION_CANARY_OVERRIDES[0]}`);
    }
  });
});

describe('the anchors themselves', () => {
  it.each(DECISION_ROW_IDS)('%s has 20 complete public states, a spread of bands, and nothing the private-name scan matches', (row) => {
    const q = DECISION_QUESTIONS[row];
    const set = DECISION_ANCHORS[row];
    expect(set).toHaveLength(DECISION_ANCHOR_COUNT);
    const bands = new Set(set.map((a) => a.expected));
    for (const b of DECISION_BANDS) expect(bands.has(b), `${row} has no ${b} anchor`).toBe(true);
    const texts = new Set<string>();
    for (const [i, a] of set.entries()) {
      for (const f of q.fields.filter((d) => d.required)) {
        const v = a.fields[f.name];
        expect(v, `${row}[${i}].${f.name}`).toBeDefined();
        expect(typeof v === 'string' ? v.length : v!.length, `${row}[${i}].${f.name} is empty`).toBeGreaterThan(0);
      }
      if (a.fields['candidates'] !== undefined) {
        const c = a.fields['candidates'] as readonly string[];
        const g = a.fields['goals'] as readonly string[];
        expect(c.length).toBeGreaterThanOrEqual(2);
        expect(c.length).toBeLessThanOrEqual(4);
        expect(g).toHaveLength(c.length);
      }
      for (const f of q.fields.filter((d) => d.kind === 'fact')) {
        const v = a.fields[f.name];
        if (typeof v === 'string') expect(v.length).toBeLessThan(200);
      }
      // The plan never skips an anchor for a missing field or its size, and asks it in shadow on a local host.
      expect(planDecision({ row, kind: 'maintain', fresh: true, side: SHADOW, host: { kind: 'local', modelId: 'model-a', origin: 'http://127.0.0.1:9000' },
        keySet: true, fields: a.fields, requestBytes: 100, egress: 'not-hosted', record: null,
        usage: { measured: true, serve: 0, maintain: 0, reserved: 0, ceiling: 600, fleetTotal: 0 } }), `${row}[${i}]`).toEqual({ do: 'ask' });
      const line = JSON.stringify(a.fields);
      expect(matchLine(line, PRIVATE_NAMES), `${row}[${i}] matches a private name`).toEqual([]);
      texts.add(line);
    }
    expect(texts.size, `${row} repeats an anchor`).toBe(DECISION_ANCHOR_COUNT);
  });

  it('the two routing rows share their 20 states, and no other row does', () => {
    expect(DECISION_ANCHORS['programme.pick'].map((a) => a.fields)).toEqual(DECISION_ANCHORS['programme.any'].map((a) => a.fields));
    expect(DECISION_ANCHORS['readback.omits'].map((a) => a.expected)).not.toEqual(DECISION_ANCHORS['readback.adds'].map((a) => a.expected));
  });
});

describe('the wiring', () => {
  const watcher = (deps: Record<string, unknown>): FleetWatcher =>
    quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(mkTmp('ccrc-decision-w-')), ...deps, time: fakeTime({ wallMs: T0 }).ports }) as never, new Bus(), 2000));
  const decisionsOf = (r: Rig) => { const { time, log, ...rest } = r.deps; void time; void log; return rest; };

  it('sweepDecisionAnchors runs the lane over deps.decisions; with none it does nothing', async () => {
    const r = rig();
    r.setSide('relay.method', SHADOW);
    await watcher({ decisions: decisionsOf(r) }).sweepDecisionAnchors();
    expect(r.calls).toHaveLength(DECISION_ANCHOR_COUNT);
    await watcher({}).sweepDecisionAnchors();
    expect(r.calls).toHaveLength(DECISION_ANCHOR_COUNT);
  });

  it('tick() dispatches the lane', async () => {
    const r = rig();
    const home = mkTmp('ccrc-decision-tick-');
    seedRoster(home);
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
    const coord = new CoordStore(r.db, {});
    const w = quietAtTestEnd(new FleetWatcher({ ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord, decisions: decisionsOf(r) } as never, new Bus(), 10_000));
    const spy = vi.spyOn(w, 'sweepDecisionAnchors').mockResolvedValue(undefined);
    await w.tick();
    expect(spy).toHaveBeenCalled();
  });

  it('the row is daily, on the quiz lane\'s period by reference, and the composition root builds deps.decisions once (read through the parser: ARCH-06)', () => {
    expect(laneRow('decisionAnchors')).toMatchObject({ cadenceMs: DAY, clock: 'mono', flight: 'skip', derivedFrom: { name: 'QUIZ_LANE_PERIOD_MS' },
      warnKey: 'ccrc-server: the decision anchors lane failed' });
    expect(laneRow('decisionAnchors').cadenceMs).toBe(DECISION_ANCHOR_PERIOD_MS);
    const writes = nameWrites(parsedFile('server/src/index.ts')).filter((w) => w.name === 'deps' && w.member === 'decisions');
    expect(writes).toHaveLength(1);
  });
});

describe('the state reads for a message and a mail (W2 state reads, the coordinator\'s ruling in call 2073)', () => {
  const READBACK_REFS = (i: number): Record<string, string> => ({ request: String(i + 1), readback: String(100 + i) });
  const spyStates = (r: Rig): ReturnType<typeof vi.fn> => {
    const spy = vi.fn(() => 'unresolvable' as const);
    r.deps.states = { fieldsOf: spy };
    return spy;
  };
  const readbackCases = (r: Rig, count: number, refsOf: (i: number) => Record<string, string> = READBACK_REFS): void => {
    r.deps.labels = { casesFor: (row) => (row !== 'readback.omits' ? [] : Array.from({ length: count }, (_, i) => ({ refs: refsOf(i), inline: null, label: 'yes' as const }))) };
  };

  it('on a hosted host a private-state row\'s cases are never read: a spy on the reader sees no call, not only no send', async () => {
    const r = rig({ host: HOSTED });
    r.setSide('readback.omits', SHADOW);
    readbackCases(r, 3);
    const spy = spyStates(r);
    await r.run();
    expect(spy).not.toHaveBeenCalled();
    expect(r.calls).toHaveLength(0);
    expect(r.log).toEqual(['ccrc-server: decision anchors: readback.omits: 3 labelled case(s) not read (host hosted), left out']);
  });

  it('on a local or a zero-retention host the same cases are read, one read per case', async () => {
    for (const host of [LOCAL, { ...LOCAL, kind: 'zero-retention' as const }]) {
      const r = rig({ host: host as Host });
      r.setSide('readback.omits', SHADOW);
      readbackCases(r, 3);
      const spy = spyStates(r);
      await r.run();
      expect(spy, host.kind).toHaveBeenCalledTimes(3);
      expect(r.log, host.kind).toEqual(['ccrc-server: decision anchors: readback.omits: 3 labelled case(s) left out (3 unresolvable, 0 off the record, 0 unread, 0 over size)']);
    }
  });

  it('with no host to read when the cases are rebuilt (the stored host gone, or unreadable), nothing is read and the line says so (review 4252 F2)', async () => {
    for (const lost of [{ kind: 'none' as const }, { kind: 'unreadable' as const }]) {
      const r = rig();
      r.setSide('readback.omits', SHADOW);
      readbackCases(r, 3);
      const spy = spyStates(r);
      // The pass reads the host once for its key, then again when it rebuilds the cases: the second read finds it gone.
      const store = r.deps.store;
      const real = store.hostRead;
      let reads = 0;
      store.hostRead = () => (++reads === 1 ? real.call(store) : lost);
      await r.run();
      expect(reads, lost.kind).toBe(2);
      expect(spy, lost.kind).not.toHaveBeenCalled();
      expect(r.log, lost.kind).toEqual([`ccrc-server: decision anchors: readback.omits: 3 labelled case(s) not read (host ${lost.kind}), left out`]);
    }
  });

  it('a rebuilt case the ask would refuse for its size is left out and counted, and the rest of the row\'s cases go on (review 4252 F3)', async () => {
    const r = rig();
    r.setSide('readback.omits', SHADOW);
    readbackCases(r, 4);
    const room = DECISION_FIELD_MAX_CHARS - 1 - Math.max(...DECISION_CANARY_OVERRIDES.map((o) => o.length));
    const states: Record<string, Record<string, string>> = {
      '1': { request: 'a'.repeat(DECISION_FIELD_MAX_CHARS + 1), readback: 'readback 1' },
      '2': { request: 'request 2', readback: 'b'.repeat(room + 1) },
      '3': { request: 'request 3', readback: 'b'.repeat(room) },
      '4': { request: 'a'.repeat(DECISION_FIELD_MAX_CHARS), readback: 'readback 4' },
    };
    r.deps.states = { fieldsOf: (_row, refs) => states[refs['request'] as string]! };
    await r.run();
    expect(r.log).toEqual(['ccrc-server: decision anchors: readback.omits: 2 labelled case(s) left out (0 unresolvable, 0 off the record, 0 unread, 2 over size)']);
    const sent = r.calls.map((c) => JSON.stringify(c.req.state));
    expect(sent.some((s) => s.includes('request 3'))).toBe(true);
    expect(sent.some((s) => s.includes('readback 4'))).toBe(true);
    expect(sent.some((s) => s.includes('readback 1') || s.includes('request 2'))).toBe(false);
  });

  it('the composition root hands the lane the adapter as its state reads, over the inline reader (review 4252 F7)', () => {
    const text = parsedFile('server/src/index.ts').text;
    expect(text).toMatch(/const decisionStateReads: DecisionStateReads = privateStateReadsOf\(operatorModel\.store, coord, inlineStateReads\);/);
    expect(text).toMatch(/\bstates: decisionStateReads,/);
    expect(text).not.toMatch(/\bstates: inlineStateReads\b/);
  });

  it('a row that is not private state is read on a hosted host as before', async () => {
    const r = rig({ host: HOSTED });
    r.setSide('relay.method', SHADOW);
    r.cases = { row: 'relay.method', count: 2, label: 'yes', gone: new Set() };
    const spy = vi.fn((_row: DecisionRowId, _refs: unknown, inline: Record<string, string> | null) => ({ ...inline }));
    r.deps.states = { fieldsOf: spy };
    await r.run();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  describe('the markers: each store\'s text reaches the local host\'s request and nothing else', () => {
    // One marker per store and kind (review 4252 F8), so each line says which text it proves.
    const MESSAGE_MARK = 'zq-message-5c1e';
    const MAIL_MARK = 'zq-mail-8b2d';
    const OFF_MARK = 'zq-off-record-3a77';
    const MARKS = [MESSAGE_MARK, MAIL_MARK, OFF_MARK];
    const ACTOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
      .operator(gateActorOf('Fixture browser', 'abcdef0123456789'));
    const issuer = (): PrivacyIssuer => {
      let k = 0;
      return { kind: 'ready', issue: (high) => { k = Math.max(k, high ?? 0) + 1; return { ok: true, id: k }; } };
    };
    /** A private store in a fixture home holding three messages, and three mails in the rig's coord.db. Message `i` carries
     *  MESSAGE_MARK, or OFF_MARK when `i` is in `offRecord` (sent off the record); every mail body carries MAIL_MARK. */
    const stores = (r: Rig, offRecord: readonly number[] = []): { messages: OperatorModelStore; mail: CoordStore; refs: Record<string, string>[] } => {
      const home = mkTmp('ccrc-decision-lane-home-');
      mkdirSync(path.join(home, '.ccrc'), { recursive: true });
      const messages = new OperatorModelStore(openOperatorModelDb(defaultOperatorModelDbPath(home)), issuer());
      const refs: Record<string, string>[] = [];
      for (let i = 0; i < 3; i++) {
        const off = offRecord.includes(i);
        const m = messages.recordMessage({ at: 1_000 + i, sessionId: 'lane-a-overlord', term: 1, actor: ACTOR,
          text: `request ${i} ${off ? OFF_MARK : MESSAGE_MARK}`, mark: false, composedKey: null, offRecord: off });
        if (!m.ok) throw new Error(m.error);
        const mailId = (r.db.prepare("INSERT INTO mail (fromId, fromUuid, toId, kind, subject, body, artifacts, at) VALUES ('lane-b', 'u', 'overlord', 'status', 's', ?, '[]', 1) RETURNING id")
          .get(`readback ${i} ${MAIL_MARK}`) as { id: number }).id;
        refs.push({ request: String(m.value.id), readback: String(mailId) });
      }
      return { messages, mail: new CoordStore(r.db), refs };
    };
    /** Every row of every coord.db table but `mail` (the mail's own row is where its body lives), as text. */
    const coordTextBeyondMail = (db: DatabaseSync): string => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'mail'").all() as { name: string }[])
      .map((t) => JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all())).join('\n');
    /** Every console method silenced and recorded for one pass (review 4252 F1): `text()` is every call's arguments as text. */
    const watchConsole = (): { text: () => string; restore: () => void } => {
      const asText = (a: unknown): string => (typeof a === 'string' ? a : a instanceof Error ? `${a.message} ${a.stack ?? ''}` : (() => {
        try { return JSON.stringify(a); } catch { return String(a); }
      })());
      const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
      // Restoring a spy clears its calls, so the text is taken first and kept.
      let kept: string | null = null;
      const now = (): string => spies.flatMap((s) => s.mock.calls.map((c) => c.map(asText).join(' '))).join('\n');
      return { text: () => kept ?? now(), restore: () => { kept = now(); for (const s of spies) s.mockRestore(); } };
    };
    /** The adapter over the real stores, with every answer it gives the lane recorded. */
    const watchedReads = (s: ReturnType<typeof stores>): { reads: DecisionLaneDeps['states']; answers: unknown[] } => {
      const real = privateStateReadsOf(s.messages, s.mail, { fieldsOf: () => 'unresolvable' });
      const answers: unknown[] = [];
      return { answers, reads: { fieldsOf: (row, refs, inline) => { const a = real.fieldsOf(row, refs, inline); answers.push(a); return a; } } };
    };

    it('a pass on a local host sends both texts to the host, and no coord.db table but the mail\'s own, no log line, no console call and no title holds them', async () => {
      const r = rig();
      r.setSide('readback.omits', SHADOW);
      const s = stores(r);
      readbackCases(r, 3, (i) => s.refs[i]!);
      r.deps.states = privateStateReadsOf(s.messages, s.mail, { fieldsOf: () => 'unresolvable' });
      const out = watchConsole();
      try {
        await expect(r.run()).resolves.toBeUndefined();
      } finally { out.restore(); }
      const sent = r.calls.map((c) => JSON.stringify(c.req.state));
      expect(sent.some((t) => t.includes(MESSAGE_MARK))).toBe(true);
      expect(sent.some((t) => t.includes(MAIL_MARK))).toBe(true);
      // The pass wrote: its day counts (a maintenance answer is never a record, `decisionModelAsk.ts`).
      expect(r.maintain('readback.omits')).toBeGreaterThan(0);
      for (const mark of [MESSAGE_MARK, MAIL_MARK]) {
        expect(coordTextBeyondMail(r.db), mark).not.toContain(mark);
        expect(r.log.join('\n'), mark).not.toContain(mark);
        expect(out.text(), mark).not.toContain(mark);
        expect(expect.getState().currentTestName, mark).not.toContain(mark);
      }
    });

    it('stores that fault with their markers in their thrown messages: both reads are tried, every case is unread, the pass resolves, and no log line or console call holds a marker', async () => {
      const r = rig();
      r.setSide('readback.omits', SHADOW);
      const s = stores(r);
      readbackCases(r, 3, (i) => s.refs[i]!);
      const thrown: string[] = [];
      const fault = (what: string, mark: string): never => { const e = new Error(`${what} fault near ${mark}`); thrown.push(e.message); throw e; };
      r.deps.states = privateStateReadsOf({ messageById: () => fault('message', MESSAGE_MARK) }, { mailOrigin: () => fault('mail', MAIL_MARK) }, { fieldsOf: () => 'unresolvable' });
      const out = watchConsole();
      try {
        await expect(r.run()).resolves.toBeUndefined();
      } finally { out.restore(); }
      expect(thrown.filter((t) => t.startsWith('message fault'))).toHaveLength(3);
      expect(thrown.filter((t) => t.startsWith('mail fault'))).toHaveLength(3);
      expect(r.log).toEqual(['ccrc-server: decision anchors: readback.omits: 3 labelled case(s) left out (0 unresolvable, 0 off the record, 3 unread, 0 over size)']);
      for (const mark of [MESSAGE_MARK, MAIL_MARK]) {
        expect(r.log.join('\n'), mark).not.toContain(mark);
        expect(out.text(), mark).not.toContain(mark);
        expect(coordTextBeyondMail(r.db), mark).not.toContain(mark);
      }
    });

    it('an off-the-record message is never a source: its case is left out whole and counted, and its words are in no answer, request, log line, console call, thrown value or table (review 4252 F6)', async () => {
      const r = rig();
      r.setSide('readback.omits', SHADOW);
      const s = stores(r, [1]);
      readbackCases(r, 3, (i) => s.refs[i]!);
      const w = watchedReads(s);
      r.deps.states = w.reads;
      const out = watchConsole();
      let threw: unknown = null;
      try {
        await r.run();
      } catch (e) { threw = e; } finally { out.restore(); }
      expect(threw).toBeNull();
      expect(w.answers).toHaveLength(3);
      expect(w.answers.filter((a) => a === 'off-record')).toHaveLength(1);
      expect(r.log).toEqual(['ccrc-server: decision anchors: readback.omits: 1 labelled case(s) left out (0 unresolvable, 1 off the record, 0 unread, 0 over size)']);
      const sent = r.calls.map((c) => JSON.stringify(c.req.state));
      expect(sent.some((t) => t.includes(MESSAGE_MARK))).toBe(true);
      // The off-the-record case's mail body is not sent either: the case is left out whole.
      expect(sent.some((t) => t.includes(`readback 1 ${MAIL_MARK}`))).toBe(false);
      for (const where of [JSON.stringify(w.answers), sent.join('\n'), r.log.join('\n'), out.text(), coordTextBeyondMail(r.db)]) {
        expect(where).not.toContain(OFF_MARK);
      }
      expect(MARKS.every((mark) => !String(expect.getState().currentTestName).includes(mark))).toBe(true);
    });

    it('on a hosted host the real reader is never called: the stores see no read at all', async () => {
      const r = rig({ host: HOSTED });
      r.setSide('readback.omits', SHADOW);
      const s = stores(r);
      readbackCases(r, 3, (i) => s.refs[i]!);
      const byId = vi.spyOn(s.messages, 'messageById');
      const origin = vi.spyOn(s.mail, 'mailOrigin');
      r.deps.states = privateStateReadsOf(s.messages, s.mail, { fieldsOf: () => 'unresolvable' });
      await r.run();
      expect(byId).not.toHaveBeenCalled();
      expect(origin).not.toHaveBeenCalled();
      expect(r.calls).toHaveLength(0);
    });
  });
});
