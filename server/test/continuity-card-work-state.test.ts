// The card gathers a session's work state only while the Shadow lanes row is Live (collaboration section 3, plan
// `2026-12-05-overlord-collab-work-state.md` Task 6; Q1, F3, F4, F15). Shadow, an empty state, a `done` state and a closed
// run's state leave the field ABSENT, so the stored facts, the snapshot id and the text are main's; an unreadable read is an
// `unmeasured` fact, never an absent field. Neutral fixtures only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { gatherCardFacts, type CardFactsDeps } from '../src/continuity/cardFacts.js';
import { CARD_REGISTRY_UNREAD, renderCard, snapshotFactsJson, trimCard } from '../src/continuity/card.js';
import { workStateOf } from '../src/continuity/workState.js';
import { appendWorkStateEntry, workStateEntriesOf, type WorkStateEntryRow } from '../src/continuity/workStateStore.js';
import type { ChildMark, ChildReclaimGeneration } from '../../shared/api.js';
import { CARD_BUDGET_TOKENS, cardWorkStateOf, type CardFacts } from '../../shared/continuity-card.js';
import { storedRun } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures, removeTmpFixturesEachTest } from './tmpHelpers.js';

let template = '';
beforeAll(() => {
  template = path.join(mkTmp('ccrc-card-work-state-template-'), 'coord.db');
  openCoordDb(template).close();
});
removeTmpFixturesEachTest();
afterAll(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const ME = 'lane-a-project-a';
const COORD = 'lane-c-project-a';
const INC = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

const store = (): CoordStore => {
  const dir = path.join(mkTmp('ccrc-card-work-state-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  return new CoordStore(openCoordDb(path.join(dir, 'coord.db')));
};

/** The deps the server builds, over the real store and entries reader; `over` breaks one at a time. */
const deps = (c: CoordStore, live: boolean, over: Partial<CardFactsDeps> = {}): CardFactsDeps => ({
  coord: c, childMark: async (): Promise<ChildMark | typeof CARD_REGISTRY_UNREAD> => ({ kind: 'none' }),
  incarnation: async (): Promise<ChildReclaimGeneration> => ({ kind: 'value', v: INC }), declaredIntent: () => false,
  workState: (id, inc, runId) => {
    const r = workStateEntriesOf(c.db, id, inc, runId);
    return r.ok ? { ok: true, state: workStateOf(r.entries, r.unreadable) } : { ok: false };
  },
  workStateLive: () => live,
  ...over,
});

const entry = (runId: number | null, over: Partial<WorkStateEntryRow> = {}): WorkStateEntryRow => ({
  sessionId: ME, incarnation: INC, runId, at: NOW - 1000, goal: null, phase: null, reason: null, tried: null, artifacts: null, ...over,
});
const write = (c: CoordStore, row: WorkStateEntryRow): void => { expect(appendWorkStateEntry(c.db, row).ok).toBe(true); };
const building = (c: CoordStore, runId: number | null): void => write(c, entry(runId, {
  goal: 'ship the card', phase: 'building', reason: 'the plan is ruled', tried: [{ what: 'a second table', why: 'the fold is enough' }],
  artifacts: [{ label: 'branch', ref: 'ws/a' }],
}));

/** What main's deps (no work-state dependency at all) gather, for the byte-for-byte comparison. */
const mainFacts = async (c: CoordStore, id: string): Promise<CardFacts> => {
  const { workState: _w, workStateLive: _l, ...main } = deps(c, true);
  return (await gatherCardFacts(main, id, NOW)).facts;
};
const gather = async (c: CoordStore, live: boolean, over: Partial<CardFactsDeps> = {}, id = ME): Promise<CardFacts> =>
  (await gatherCardFacts(deps(c, live, over), id, NOW)).facts;

/** Main's stored facts, snapshot id and rendered text, for the same rows. */
async function expectMain(c: CoordStore, over: Partial<CardFactsDeps> = {}, live = true, id = ME): Promise<void> {
  const facts = await gather(c, live, over, id);
  const main = await mainFacts(c, id);
  expect('workState' in facts).toBe(false);
  expect(snapshotFactsJson(facts)).toBe(snapshotFactsJson(main));
  expect(sha(snapshotFactsJson(facts))).toBe(sha(snapshotFactsJson(main)));
  const role = (await gatherCardFacts(deps(c, live, over), id, NOW)).renderer;
  expect(trimCard(renderCard(role, facts), CARD_BUDGET_TOKENS).text).toBe(trimCard(renderCard(role, main), CARD_BUDGET_TOKENS).text);
}

describe('the card gathers the work state when the row is Live', () => {
  it('a worker with a bound open run: its state under that run reads onto the facts, and the card draws it', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    const f = await gather(c, true);
    const ws = cardWorkStateOf(f);
    expect(ws).toEqual({ kind: 'read', value: expect.objectContaining({ goal: 'ship the card', phase: 'building', reason: 'the plan is ruled' }) });
    const text = trimCard(renderCard('worker', f), CARD_BUDGET_TOKENS).text;
    expect(text).toContain('building');
    expect(text).toContain('the plan is ruled');
    expect(text).toContain('a second table');
  });

  it('a state keyed to another run does not read onto this one (the key is session, incarnation and run)', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId + 1000);
    await expectMain(c);
  });

  it('a coordinator (no bound run): its state under the null run reads onto its facts', async () => {
    const c = store();
    write(c, entry(null, { sessionId: COORD, goal: 'land the wave', phase: 'waiting', reason: 'the review is out' }));
    const f = await gather(c, true, {}, COORD);
    expect(cardWorkStateOf(f)).toEqual({ kind: 'read', value: expect.objectContaining({ phase: 'waiting', reason: 'the review is out' }) });
  });
});

describe('the row and the state decide whether the field exists (Q1, F3, F4)', () => {
  it('the row shadow, with a stored state: main\'s stored facts, snapshot id and text', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    await expectMain(c, {}, false);
  });

  it('no dependency at all, or no row reader, is main\'s too', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    const { workState: _w, ...noState } = deps(c, true);
    const { workStateLive: _l, ...noRow } = deps(c, true);
    for (const d of [noState, noRow]) expect('workState' in (await gatherCardFacts(d, ME, NOW)).facts).toBe(false);
  });

  it('a row that cannot be read is not live: main\'s', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    await expectMain(c, { workStateLive: () => { throw new Error('boom'); } });
  });

  it('an empty state (nothing written under the key): main\'s', async () => {
    const c = store();
    storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    await expectMain(c);
  });

  it('a done state: main\'s', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    write(c, entry(runId, { phase: 'done', reason: 'reported' }));
    await expectMain(c);
  });

  it('the state of a closed run: main\'s', async () => {
    const c = store();
    const runId = storedRun(c, { state: 'working', sessionId: ME, claimedBy: COORD });
    building(c, runId);
    expect(c.advance(runId, 'failed', 'test').ok).toBe(true);
    await expectMain(c);
  });

  it('a registry row with no incarnation stamp (absent) holds no key: main\'s', async () => {
    const c = store();
    building(c, null);
    await expectMain(c, { incarnation: async () => ({ kind: 'absent' }) });
  });
});

describe('a failed read is an unmeasured fact, never an absent field (no overloaded value)', () => {
  const unmeasuredOf = (f: CardFacts): string => {
    const ws = cardWorkStateOf(f);
    if (ws === null || ws.kind !== 'unmeasured') throw new Error(`expected unmeasured, got ${JSON.stringify(ws)}`);
    return ws.what;
  };

  it('the entries cannot be read (a failed answer, and a throw)', async () => {
    const c = store();
    for (const workState of [(): { ok: false } => ({ ok: false }), (): never => { throw new Error('disk'); }]) {
      expect(unmeasuredOf(await gather(c, true, { workState }))).toContain('work state');
    }
  });

  it('the incarnation cannot be read (unreadable, and a throw)', async () => {
    const c = store();
    for (const incarnation of [async (): Promise<ChildReclaimGeneration> => ({ kind: 'unreadable' }), async (): Promise<ChildReclaimGeneration> => { throw new Error('io'); }]) {
      expect(unmeasuredOf(await gather(c, true, { incarnation }))).toContain('work state');
    }
  });

  it('the binding cannot be read (the registry cannot say, or the runs cannot be read)', async () => {
    const c = store();
    expect(unmeasuredOf(await gather(c, true, { childMark: async () => CARD_REGISTRY_UNREAD }))).toContain('work state');
    const real = c.bindingsOf.bind(c);
    c.bindingsOf = (id) => ({ ...real(id), card: () => ({ ok: false, detail: 'db' }) });
    expect(unmeasuredOf(await gather(c, true))).toContain('work state');
    c.bindingsOf = (id) => ({ ...real(id), card: () => { throw new Error('db'); } });
    expect(unmeasuredOf(await gather(c, true))).toContain('work state');
  });
});
