// Collaboration section 3, Task 5: a run's worker keeps a `thread` note keyed to its run (plan
// `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, D-9397). The `run` key reading gains `workedByCaller`, a
// memoized read of the caller's binding by incarnation; `noteKeyFact` takes the note's kind and widens by one rule: a
// `thread` note on a run the caller works. Every door case runs on a registry row with a `.child` mark and on a row
// without one (F7). Fixture HOMEs only; neutral names.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { CoordStore } from '../src/coord/store.js';
import { incarnationOfMark } from '../src/coord/runWire.js';
import { noteKeyReader, type NoteKeysCoord } from '../src/continuity/noteKeys.js';
import { noteKeyFact } from '../src/continuity/notes.js';
import { ID_GATE_TOKEN, appFor, recorder, seedRow, storedRun } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { fakeTime } from './fakeTime.js';

const ID = 'lane-a-project-a';
const COORD = 'lane-b-project-a';
const COORD2 = 'lane-c-project-a';
const UUID = '11111111-2222-3333-4444-555555555555';

let home: string;
let app: FastifyInstance | undefined;
let coord: CoordStore | undefined;
const time = fakeTime();

beforeEach(() => { home = mkTmp('ccrc-notes-worker-'); });
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  coord?.db.close();
  coord = undefined;
  removeTmpFixtures();
});

const open = async (): Promise<FastifyInstance> => {
  const r = await appFor(home, recorder().run, { time: time.ports });
  coord = r.coord;
  await r.app.ready();
  return r.app;
};
const c = (): CoordStore => coord!;
const post = (a: FastifyInstance, runId: number, kind: string) =>
  a.inject({
    method: 'POST', url: `/api/sessions/${ID}/notes`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
    payload: { byId: ID, byUuid: UUID, key: { kind: 'run', id: runId }, kind, waitsOn: 'the review', next: 'rule on it' },
  });
const list = (a: FastifyInstance) =>
  a.inject({ method: 'GET', url: `/api/sessions/${ID}/notes?${new URLSearchParams({ byId: ID, byUuid: UUID })}`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN } });
const outcome = (r: { statusCode: number; json: () => { error?: string } }): [number, string | undefined] => [r.statusCode, r.json().error];

type Variant = 'child' | 'plain';
/** The session's registry row: with a `.child` mark naming `minting`, or without one. */
const seed = (variant: Variant, minting: number | null): void => {
  seedRow(home, ID, { uuid: UUID, project: 'project-a', ...(variant === 'child' && minting !== null ? { child: String(minting) } : {}) });
};

describe.each(['child', 'plain'] as Variant[])("a run's worker keeps a thread note on its run, on a %s registry row", (variant) => {
  it('accepts a thread note keyed to the run it works, and lists it live', async () => {
    const a = await open();
    const own = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD });
    seed(variant, own);
    expect(outcome(await post(a, own, 'thread'))).toEqual([202, undefined]);
    const notes = (await list(a)).json().notes as { keyFact: string }[];
    expect(notes.map((n) => n.keyFact)).toEqual(['live']);
  });

  it("refuses a thread note keyed to another session's run (note-key-unknown)", async () => {
    const a = await open();
    const own = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD });
    const theirs = storedRun(c(), { state: 'working', sessionId: 'lane-d-project-a', claimedBy: COORD2 });
    seed(variant, own);
    expect(outcome(await post(a, theirs, 'thread'))).toEqual([403, 'note-key-unknown']);
  });

  it('refuses a caution note keyed to its own run, as today (D-9397: thread only)', async () => {
    const a = await open();
    const own = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD });
    seed(variant, own);
    expect(outcome(await post(a, own, 'caution'))).toEqual([403, 'note-key-unknown']);
  });

  it('refuses a note keyed to a run the session worked under an older incarnation of its id', async () => {
    const a = await open();
    const old = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD });
    const mint = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD2 });
    if (variant === 'plain') {
      // No mark, no birth: the id-string rule holds, so the old life's run is told apart by its end.
      expect(c().advance(old, 'failed', 'test').ok).toBe(true);
    } else {
      // Two lives of one id: each run carries its own occupant's birth (the placeable shape `childBirthOf` reads).
      for (const [runId, at] of [[old, 1_000], [mint, 2_000]] as const) {
        c().markDispatchStarted(runId, at);
        c().bindSession(runId, ID, at);
      }
    }
    seed(variant, mint);
    expect(outcome(await post(a, old, 'thread'))).toEqual([403, 'note-key-unknown']);
    expect(outcome(await post(a, mint, 'thread'))).toEqual([202, undefined]);
  });

  it("a coordinator's note keyed to a run it claims is as before, thread or caution", async () => {
    const a = await open();
    const claimed = storedRun(c(), { state: 'working', sessionId: 'lane-d-project-a', claimedBy: ID });
    seed(variant, null);
    expect(outcome(await post(a, claimed, 'thread'))).toEqual([202, undefined]);
    expect(outcome(await post(a, claimed, 'caution'))).toEqual([202, undefined]);
  });
});

describe.each(['child', 'plain'] as Variant[])('the run key reader, on a %s row', (variant) => {
  const readerOver = (worker: () => unknown, runId: number) => {
    const real = c();
    const wrapped = {
      claimsProgramme: real.claimsProgramme.bind(real), itemById: real.itemById.bind(real), run: real.run.bind(real),
      designationRead: real.designationRead.bind(real),
      bindingsOf: (id: string) => ({ ...real.bindingsOf(id), worker }),
    } as unknown as NoteKeysCoord;
    const mark = variant === 'child' ? { kind: 'child' as const, runId } : { kind: 'none' as const };
    return noteKeyReader(wrapped, { id: ID, uuid: UUID }, undefined, incarnationOfMark(real, ID, mark));
  };

  it('an unreadable worker binding answers unmeasured for a thread note, never live, and not-yours for any other kind', async () => {
    await open();
    const run = storedRun(c(), { state: 'working', sessionId: 'lane-d-project-a', claimedBy: COORD });
    const read = readerOver(() => ({ ok: false, detail: 'boom' }), run);
    expect(noteKeyFact(read({ kind: 'run', id: run }), ID, 'thread')).toBe('unmeasured');
    expect(noteKeyFact(read({ kind: 'run', id: run }), ID, 'caution')).toBe('not-yours');
    const throws = readerOver(() => { throw new Error('boom'); }, run);
    expect(noteKeyFact(throws({ kind: 'run', id: run }), ID, 'thread')).toBe('unmeasured');
  });

  it('a run the caller claims stays live when the worker read fails, and the read is not made', async () => {
    await open();
    const claimed = storedRun(c(), { state: 'working', sessionId: 'lane-d-project-a', claimedBy: ID });
    let reads = 0;
    const read = readerOver(() => { reads += 1; throw new Error('boom'); }, claimed);
    expect(noteKeyFact(read({ kind: 'run', id: claimed }), ID, 'thread')).toBe('live');
    expect(noteKeyFact(read({ kind: 'run', id: claimed }), ID, 'caution')).toBe('live');
    expect(reads).toBe(0);
  });

  it('reads the worker binding at most once per reader', async () => {
    await open();
    const run = storedRun(c(), { state: 'working', sessionId: ID, claimedBy: COORD });
    let reads = 0;
    const real = c();
    const read = readerOver(() => { reads += 1; return real.bindingsOf(ID).worker(); }, run);
    // The reading carries a thunk the fact consults; the same reader answers the same key twice off one read.
    expect(noteKeyFact(read({ kind: 'run', id: run }), ID, 'thread')).toBe('live');
    expect(noteKeyFact(read({ kind: 'run', id: run }), ID, 'thread')).toBe('live');
    expect(reads).toBe(1);
  });
});
