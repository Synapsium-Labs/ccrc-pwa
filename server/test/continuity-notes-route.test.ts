// Overlord W1a, the notes piece (plan `w1a-notes.md` Task 2; spec §3.3.2 C37): the note door. `POST /api/sessions/:id/notes`
// appends one note keyed to a live row of the caller's, append-only with revisions, capped; `GET` answers the live notes
// newest first, each with its key's fact; `POST …/handover` stores one handover note per generation, only while the
// caller's generation is `checkpointed` as `effectiveGeneration` reads it. Fixture HOMEs only.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import { passGate } from './overlordGateFixture.js';
import type { DesignationRead, DesignationView } from '../../shared/overlord-designation.js';
import { MASKED_GET_ROUTES } from '../src/server.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { TOOL_RESULT_CUT_BYTES } from '../../shared/continuity-card.js';
import { HANDOVER_TONE_MAX_CHARS, NOTES_CAP } from '../../shared/continuity.js';
import { NOTE_LIST_LIMIT, STATUS_WORD_MARK } from '../src/continuity/notes.js';
import { fakeTime, type FakeTime } from './fakeTime.js';
import { ID_GATE_TOKEN, appFor, recorder, seedRow } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const ID = 'lane-a-project-a';
const OTHER = 'lane-b-project-a';
const UUID = '11111111-2222-3333-4444-555555555555';
const OTHER_UUID = '66666666-7777-8888-9999-000000000000';
const NOW = 1_800_000_000_000;

let home: string;
let app: FastifyInstance | undefined;
let coord: CoordStore | undefined;
let time: FakeTime;

beforeEach(() => {
  home = mkTmp('ccrc-notes-route-');
  seedRow(home, ID, { uuid: UUID, project: 'project-a' });
  seedRow(home, OTHER, { uuid: OTHER_UUID, project: 'project-a' });
  time = fakeTime();
});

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
const runOf = (program: string, claimedBy: string): number =>
  (c().openRun({ program, title: program.toUpperCase(), project: 'project-a', wave: 1, waveOf: 2, claimedBy }) as { id: number }).id;
const itemOf = (program: string, raisedBy: string): number =>
  c().raiseItem({ program, runId: null, raisedBy, kind: 'do', title: 't', why: 'w', how: [], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, NOW);

const headers = (token: string | null = ID_GATE_TOKEN) => (token === null ? {} : { 'x-ccrc-mail-token': token });
const post = (a: FastifyInstance, body: Record<string, unknown>, id = ID, token: string | null = ID_GATE_TOKEN) =>
  a.inject({ method: 'POST', url: `/api/sessions/${id}/notes`, headers: headers(token), payload: { byId: ID, byUuid: UUID, ...body } });
const get = (a: FastifyInstance, q: Record<string, string> = {}, id = ID, token: string | null = ID_GATE_TOKEN) =>
  a.inject({ method: 'GET', url: `/api/sessions/${id}/notes?${new URLSearchParams({ byId: ID, byUuid: UUID, ...q })}`, headers: headers(token) });
const handover = (a: FastifyInstance, body: Record<string, unknown>, id = ID, token: string | null = ID_GATE_TOKEN) =>
  a.inject({ method: 'POST', url: `/api/sessions/${id}/handover`, headers: headers(token), payload: { byId: ID, byUuid: UUID, ...body } });
const note = (key: Record<string, unknown>, over: Record<string, unknown> = {}) => ({ key, kind: 'thread', waitsOn: 'the review', next: 'rule on it', ...over });
const rows = (): Record<string, unknown>[] =>
  c().db.prepare('SELECT id, identity, keyKind, keyRef, revises, closes FROM continuity_notes ORDER BY id').all() as Record<string, unknown>[];
const liveIds = (): number[] => { const r = c().liveNotes(ID); if (!r.ok) throw new Error(r.detail); return r.notes.map((n) => n.id); };

describe('the note door: who may write and read', () => {
  it('refuses without the box token (401) on all three doors, and writes nothing', async () => {
    app = await open();
    for (const res of [await post(app, note({ kind: 'run', id: 1 }), ID, null), await get(app, {}, ID, null), await handover(app, {}, ID, null)]) {
      expect([res.statusCode, res.json().error]).toEqual([401, 'unauthenticated']);
    }
    expect(rows()).toEqual([]);
  });

  it("refuses another session's notes (403 not-owner) and a stale uuid (403 stale-uuid)", async () => {
    app = await open();
    for (const res of [await post(app, note({ kind: 'run', id: 1 }), OTHER), await get(app, {}, OTHER), await handover(app, {}, OTHER)]) {
      expect([res.statusCode, res.json().error]).toEqual([403, 'not-owner']);
    }
    const stale = await post(app, note({ kind: 'run', id: 1 }, { byUuid: OTHER_UUID }));
    expect([stale.statusCode, stale.json().error]).toEqual([403, 'stale-uuid']);
    expect(rows()).toEqual([]);
  });

  it('refuses a malformed body 400', async () => {
    app = await open();
    const bad: Record<string, unknown>[] = [
      note({ kind: 'request', id: 1 }), note({ kind: 'run', id: 0 }), note({ kind: 'run', id: '1' }), note({ kind: 'programme', slug: '' }),
      note({ kind: 'programme', slug: 'a\nb' }), note({ kind: 'run', id: 1 }, { kind: 'miss' }), note({ kind: 'run', id: 1 }, { next: 3 }),
      note({ kind: 'run', id: 1 }, { revises: -1 }), note({ kind: 'run', id: 1 }, { closes: 'yes' }), { closes: true },
      // The one programme slug grammar (`shapeProgramSlug`, a nit of review 2039), held exactly.
      note({ kind: 'programme', slug: 'prog a' }), note({ kind: 'programme', slug: ' prog-a' }), note({ kind: 'programme', slug: 'prog/a' }),
      // A thread names its next act (review 2039, F1).
      note({ kind: 'run', id: 1 }, { next: '' }), note({ kind: 'run', id: 1 }, { next: ' \n ' }),
      // Only invisible characters is blank too (review 2046, F3).
      note({ kind: 'run', id: 1 }, { next: '\u200b' }), note({ kind: 'run', id: 1 }, { next: '\u2800\u3164' }),
    ];
    for (const b of bad) {
      const res = await post(app, b);
      expect([res.statusCode, res.json().error], JSON.stringify(b)).toEqual([400, 'bad-request']);
    }
    expect(rows()).toEqual([]);
  });

  it('the notes GET is masked by the one answer hook', () => {
    expect(MASKED_GET_ROUTES.has('/api/sessions/:id/notes')).toBe(true);
  });
});

describe('POST /api/sessions/:id/notes: a note keys to a live row of the caller\'s', () => {
  it("a note on the caller's programme, run and item is 202; on another coordinator's programme 403 note-key-unknown", async () => {
    app = await open();
    const mine = runOf('prog-a', ID);
    runOf('prog-b', OTHER);
    const item = itemOf('prog-a', OTHER);
    for (const key of [{ kind: 'programme', slug: 'prog-a' }, { kind: 'run', id: mine }, { kind: 'item', id: item }]) {
      const res = await post(app, note(key));
      expect([res.statusCode, res.json().ok], JSON.stringify(key)).toEqual([202, true]);
    }
    for (const key of [{ kind: 'programme', slug: 'prog-b' }, { kind: 'programme', slug: 'prog-none' }, { kind: 'run', id: 999 }, { kind: 'item', id: 999 }]) {
      const res = await post(app, note(key));
      expect([res.statusCode, res.json().error], JSON.stringify(key)).toEqual([403, 'note-key-unknown']);
    }
    // A caution names no next act, so its `next` may be blank.
    expect((await post(app, note({ kind: 'run', id: mine }, { kind: 'caution', next: '' }))).statusCode).toBe(202);
    expect(rows().map((r) => [r.identity, r.keyKind, r.keyRef])).toEqual([
      [ID, 'programme', 'prog-a'], [ID, 'run', String(mine)], [ID, 'item', String(item)], [ID, 'run', String(mine)],
    ]);
  });

  it('a key that could not be read is 502 unmeasured, never note-key-unknown', async () => {
    app = await open();
    const mine = runOf('prog-a', ID);
    c().run = () => ({ ok: false, kind: 'run-unreadable', detail: 'x' });
    const res = await post(app, note({ kind: 'run', id: mine }));
    expect([res.statusCode, res.json().error]).toEqual([502, 'unmeasured']);
    expect(res.json().detail).toMatch(/^could not check/);
    c().claimsProgramme = () => { throw new Error('series unreadable'); };
    const p = await post(app, note({ kind: 'programme', slug: 'prog-a' }));
    expect([p.statusCode, p.json().error]).toEqual([502, 'unmeasured']);
    expect(rows()).toEqual([]);
  });

  it('the 201st live note is 409 note-cap; a revision at the cap is 202; a close makes room', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    for (let i = 0; i < NOTES_CAP.count; i += 1) {
      const r = c().appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'run', id: run }, kind: 'thread', waitsOn: `w${i}`, next: 'n', revises: null, closes: false, at: NOW });
      expect(r.ok).toBe(true);
    }
    const over = await post(app, note({ kind: 'run', id: run }));
    expect([over.statusCode, over.json().error]).toEqual([409, 'note-cap']);
    const revised = await post(app, note({ kind: 'run', id: run }, { revises: 1 }));
    expect(revised.statusCode).toBe(202);
    const closed = await post(app, { closes: true, revises: 2 });
    expect(closed.statusCode).toBe(202);
    expect(liveIds()).toHaveLength(NOTES_CAP.count - 1);
    expect((await post(app, note({ kind: 'run', id: run }))).statusCode).toBe(202);
  });

  it('a field over 500 characters is 400 note-too-long', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const res = await post(app, note({ kind: 'run', id: run }, { next: 'x'.repeat(NOTES_CAP.chars + 1) }));
    expect([res.statusCode, res.json().error]).toEqual([400, 'note-too-long']);
    expect((await post(app, note({ kind: 'run', id: run }, { next: 'x'.repeat(NOTES_CAP.chars) }))).statusCode).toBe(202);
  });

  it('a revision supersedes: the old note leaves the live notes, and the GET answers the newest first', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const first = (await post(app, note({ kind: 'run', id: run }, { next: 'one' }))).json().id as number;
    const second = (await post(app, note({ kind: 'programme', slug: 'prog-a' }, { next: 'two' }))).json().id as number;
    const third = (await post(app, note({ kind: 'run', id: run }, { next: 'three', revises: first }))).json().id as number;
    expect(liveIds()).toEqual([third, second]);
    const res = await get(app);
    expect(res.statusCode).toBe(200);
    expect(res.json().notes.map((n: { id: number; next: string; revises: number | null; keyFact: string }) => [n.id, n.next, n.revises, n.keyFact]))
      .toEqual([[third, 'three', first, 'live'], [second, 'two', null, 'live']]);
    // The superseded note's text is still on its row: append-only, nothing updated.
    expect(rows().map((r) => r.id)).toEqual([first, second, third]);
  });

  it('two revisions of one note: one wins, and the other is refused note-key-unknown (store and door)', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const first = (await post(app, note({ kind: 'run', id: run }))).json().id as number;
    const rev = { identity: ID, sessionId: ID, generationId: null, key: { kind: 'run' as const, id: run }, kind: 'thread' as const,
      waitsOn: 'w', next: 'n', revises: first, closes: false, at: NOW };
    // At the store: the partial unique index lets one revision of a note stand.
    expect(c().appendNote(rev).ok).toBe(true);
    expect(c().appendNote(rev)).toEqual({ ok: false, kind: 'superseded' });
    // At the door: the note it revises is no longer live.
    const res = await post(app, note({ kind: 'run', id: run }, { revises: first }));
    expect([res.statusCode, res.json().error]).toEqual([403, 'note-key-unknown']);
  });

  it("a revision of another identity's note, or of a closed one, is 403 note-key-unknown", async () => {
    app = await open();
    runOf('prog-b', OTHER);
    const theirs = c().appendNote({ identity: OTHER, sessionId: OTHER, generationId: null, key: { kind: 'programme', slug: 'prog-b' }, kind: 'thread', waitsOn: 'w', next: 'n', revises: null, closes: false, at: NOW });
    if (!theirs.ok) throw new Error('fixture');
    const run = runOf('prog-a', ID);
    for (const revises of [theirs.id, 999]) {
      const res = await post(app, note({ kind: 'run', id: run }, { revises }));
      expect([res.statusCode, res.json().error]).toEqual([403, 'note-key-unknown']);
      // The detail names the note, never what another identity's note is keyed to (review 2039, F5).
      expect(res.json().detail).toMatch(new RegExp(`\\(note ${revises}\\)$`));
      const close = await post(app, { closes: true, revises });
      expect([close.statusCode, close.json().error, close.json().detail.endsWith(`(note ${revises})`)]).toEqual([403, 'note-key-unknown', true]);
      expect(close.json().detail).not.toMatch(/prog-b|run 999/);
    }
    const mine = (await post(app, note({ kind: 'run', id: run }))).json().id as number;
    expect((await post(app, { closes: true, revises: mine })).statusCode).toBe(202);
    const again = await post(app, { closes: true, revises: mine });
    expect([again.statusCode, again.json().error]).toEqual([403, 'note-key-unknown']);
  });

  it('a note whose run closed stays live, is reported gone, and can be closed (close-needs-no-live-key)', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const id = (await post(app, note({ kind: 'run', id: run }))).json().id as number;
    c().db.prepare("UPDATE runs SET state = 'done' WHERE id = ?").run(run);
    const res = await get(app);
    expect(res.json().notes.map((n: { id: number; keyFact: string }) => [n.id, n.keyFact])).toEqual([[id, 'gone']]);
    expect((await post(app, { closes: true, revises: id })).statusCode).toBe(202);
    expect(liveIds()).toEqual([]);
    const closeRow = rows().at(-1)!;
    expect([closeRow.keyKind, closeRow.keyRef, closeRow.revises, closeRow.closes]).toEqual(['run', String(run), id, 1]);
  });

  it('records the identity\'s live generation on the note', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const gen = mint();
    const id = (await post(app, note({ kind: 'run', id: run }))).json().id as number;
    expect(c().db.prepare('SELECT generationId FROM continuity_notes WHERE id = ?').get(id)).toEqual({ generationId: gen.id });
  });
});

// ── the handover ─────────────────────────────────────────────────────────────────────────────────────────────────────
let reports = 0;
/** A generation of the caller's identity, minted `live` (a walk on `state`) or in shadow (a walk on `shadowState`). */
function mint(live = true): GenRow {
  reports += 1;
  const start = c().insertStart({ sessionId: ID, reportId: `report-${reports}`, uuid: UUID, source: 'clear', model: null, rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
  if (!start.ok) throw new Error('start');
  const held = c().liveGenerations();
  if (!held.ok) throw new Error(held.detail);
  const prev = held.rows.find((g) => g.identity === ID) ?? null;
  const input: MintInput = { identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId: start.id, startReportedAt: NOW,
    resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p', now: NOW };
  const m = c().mintGeneration(input, prev === null ? null : genExpectOf(prev), live);
  if (!m.ok) throw new Error(m.kind);
  return genOf();
}
function genOf(): GenRow {
  const r = c().liveGenerations();
  if (!r.ok) throw new Error(r.detail);
  return r.rows.find((g) => g.identity === ID)!;
}
/** Walk the caller's generation to `state` on its walk's column. */
function walkTo(state: 'checkpointed' | 'active' | 'draining', live: boolean): void {
  const g = genOf();
  // At the door's own clock (wave 357, fix F: a note the door stamps earlier than the walk's entry is an earlier walk's).
  const r = c().stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state }, live, time.ports.clock.wall());
  if (!r.changed) throw new Error('step');
}
const goodHandover = (run: number) => ({
  threads: [{ ref: { kind: 'run', id: run }, waitsOn: 'PR is merged and approved', next: 'close the run' }],
  cautions: ['the radar is slow'], tone: 'calm',
});

describe('POST /api/sessions/:id/handover: only when asked, every reference a live row', () => {
  it('with no generation, or outside checkpointed, is 409 note-not-asked', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const none = await handover(app, goodHandover(run));
    expect([none.statusCode, none.json().error]).toEqual([409, 'note-not-asked']);
    mint();
    for (const state of ['draining', 'active'] as const) {
      walkTo(state, true);
      const res = await handover(app, goodHandover(run));
      expect([res.statusCode, res.json().error], state).toEqual([409, 'note-not-asked']);
    }
    expect(c().db.prepare('SELECT count(*) AS n FROM continuity_handovers').get()).toEqual({ n: 0 });
  });

  it('SHADOW COLUMN: a shadow walk at checkpointed is asked though `state` reads active; a live walk reads `state`', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    mint(false);
    walkTo('checkpointed', false);
    const g = genOf();
    expect([g.state, g.shadowState, g.walk]).toEqual(['active', 'checkpointed', 'shadow']);
    expect((await handover(app, goodHandover(run))).statusCode).toBe(202);
    // A live walk at `checkpointed` with a shadow column that says otherwise: the walk's own column decides.
    mint(true);
    walkTo('checkpointed', true);
    c().db.prepare("UPDATE continuity_generations SET shadowState = 'draining' WHERE id = ?").run(genOf().id);
    expect((await handover(app, goodHandover(run))).statusCode).toBe(202);
  });

  it('a thread whose reference names no live row of the caller\'s is 400 reference-unknown; an unreadable one 502 unmeasured', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    mint();
    walkTo('checkpointed', true);
    const bad = await handover(app, { ...goodHandover(run), threads: [{ ref: { kind: 'run', id: 999 }, waitsOn: 'w', next: 'n' }] });
    expect([bad.statusCode, bad.json().error]).toEqual([400, 'reference-unknown']);
    c().run = () => ({ ok: false, kind: 'run-unreadable', detail: 'x' });
    const unread = await handover(app, goodHandover(run));
    expect([unread.statusCode, unread.json().error]).toEqual([502, 'unmeasured']);
    expect(c().db.prepare('SELECT count(*) AS n FROM continuity_handovers').get()).toEqual({ n: 0 });
  });

  it('a good one is stored once per generation, its status words dropped and counted', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const gen = mint();
    walkTo('checkpointed', true);
    const res = await handover(app, goodHandover(run));
    expect([res.statusCode, res.json()]).toEqual([202, { ok: true, generationId: gen.id, dropped: 2, fresh: true }]);
    // A second answers the STORED row's count, not the refused attempt's (review 2039, F6): this one would drop three.
    const again = await handover(app, { ...goodHandover(run), tone: 'done, merged, closed' });
    expect(again.json()).toEqual({ ok: true, generationId: gen.id, dropped: 2, fresh: false });
    const row = c().db.prepare('SELECT note, dropped FROM continuity_handovers WHERE generationId = ?').get(gen.id) as { note: string; dropped: number };
    expect([JSON.parse(row.note), row.dropped]).toEqual([{
      threads: [{ ref: { kind: 'run', id: run }, waitsOn: `PR is ${STATUS_WORD_MARK} and ${STATUS_WORD_MARK}`, next: 'close the run' }],
      cautions: ['the radar is slow'], tone: 'calm',
    }, 2]);
    // The next generation reads it as the one before it.
    const next = mint();
    expect(c().handoverBefore(ID, next.id)).toMatchObject({ ok: true, handover: { generationId: gen.id, dropped: 2 } });
  });

  it('wave 357, fix F: a later walk of the same generation stores its own note (fresh), and the earlier walk\'s is replaced', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const gen = mint();
    walkTo('checkpointed', true);
    expect((await handover(app, goodHandover(run))).json()).toMatchObject({ fresh: true });
    // The walk fails after the note; later the generation walks to checkpointed again.
    walkTo('active', true);
    time.advance(60_000);
    walkTo('checkpointed', true);
    const res = await handover(app, { ...goodHandover(run), cautions: ['the second walk'] });
    expect([res.statusCode, res.json()]).toEqual([202, { ok: true, generationId: gen.id, dropped: 2, fresh: true }]);
    const row = c().db.prepare('SELECT note FROM continuity_handovers WHERE generationId = ?').get(gen.id) as { note: string };
    expect(JSON.parse(row.note).cautions).toEqual(['the second walk']);
  });

  it('a handover at every field cap, in four-byte text, is 400 note-too-long, never 413 (review 2039, F3)', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    mint();
    walkTo('checkpointed', true);
    const wide = (n: number) => '🙂'.repeat(n);
    const body = {
      threads: Array.from({ length: NOTES_CAP.count }, () => ({ ref: { kind: 'run', id: run }, waitsOn: wide(NOTES_CAP.chars), next: wide(NOTES_CAP.chars) })),
      cautions: Array.from({ length: NOTES_CAP.count }, () => wide(NOTES_CAP.chars)), tone: wide(HANDOVER_TONE_MAX_CHARS),
    };
    expect(Buffer.byteLength(JSON.stringify(body))).toBeGreaterThan(1024 * 1024);
    const res = await handover(app, body);
    expect([res.statusCode, res.json().error]).toEqual([400, 'note-too-long']);
    expect(c().db.prepare('SELECT count(*) AS n FROM continuity_handovers').get()).toEqual({ n: 0 });
  });

  it('a tone over 300 characters is 400 note-too-long; a malformed body 400 bad-request', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    mint();
    walkTo('checkpointed', true);
    const long = await handover(app, { ...goodHandover(run), tone: 'x'.repeat(301) });
    expect([long.statusCode, long.json().error]).toEqual([400, 'note-too-long']);
    for (const b of [{ threads: 'x', cautions: [], tone: '' }, { threads: [], cautions: [1], tone: '' }, { threads: [{ ref: { kind: 'run' } }], cautions: [], tone: '' }]) {
      const res = await handover(app, b);
      expect([res.statusCode, res.json().error], JSON.stringify(b)).toEqual([400, 'bad-request']);
    }
  });
});

describe('GET /api/sessions/:id/notes: paged, every page under the tool result cut (review 2039, F2)', () => {
  const fill = (run: number, n: number, text: string): number[] => Array.from({ length: n }, (_, i) => {
    const r = c().appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'run', id: run }, kind: 'thread',
      waitsOn: text, next: `${i} ${text}`.slice(0, NOTES_CAP.chars), revises: null, closes: false, at: NOW + i });
    if (!r.ok) throw new Error('fixture');
    return r.id;
  });

  it('200 notes of 500 characters, ASCII and four-byte: paging with --before reads every live note once, newest first', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    for (const text of ['x'.repeat(NOTES_CAP.chars), '🙂'.repeat(NOTES_CAP.chars)]) {
      c().db.prepare('DELETE FROM continuity_notes').run();
      const ids = fill(run, NOTES_CAP.count, text);
      const seen: number[] = [];
      let before: number | null = null;
      for (let pages = 0; ; pages += 1) {
        expect(pages).toBeLessThan(NOTES_CAP.count);
        const q: Record<string, string> = { limit: String(NOTE_LIST_LIMIT.max), ...(before === null ? {} : { before: String(before) }) };
        const res = await get(app, q);
        expect(res.statusCode).toBe(200);
        expect(Buffer.byteLength(res.body), `page ${pages}`).toBeLessThan(TOOL_RESULT_CUT_BYTES - 1000);
        const body = res.json() as { notes: { id: number; keyFact: string }[]; more: boolean };
        expect(body.notes.length).toBeGreaterThan(0);
        expect(body.notes.every((n) => n.keyFact === 'live')).toBe(true);
        seen.push(...body.notes.map((n) => n.id));
        if (!body.more) break;
        before = body.notes.at(-1)!.id;
      }
      expect(seen).toEqual([...ids].reverse());
    }
  });

  it('WORST CASE: 200 small notes whose key facts read the widest words, at --limit 200, every page under the cut (review 2046, F2)', async () => {
    app = await open();
    const theirs = runOf('prog-b', OTHER);
    const mine = runOf('prog-a', ID);
    // About 130 bytes a note, so 200 of them fill a page's budget. Keys the caller does not claim read `not-yours`; with
    // every run read failing, every key reads `unmeasured`.
    for (let i = 0; i < NOTES_CAP.count; i += 1) {
      const r = c().appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'run', id: i % 2 === 0 ? theirs : mine },
        kind: 'thread', waitsOn: 'w'.repeat(20), next: `n${i}`, revises: null, closes: false, at: NOW + i });
      if (!r.ok) throw new Error('fixture');
    }
    for (const unread of [false, true]) {
      if (unread) c().run = () => ({ ok: false, kind: 'run-unreadable', detail: 'x' });
      const seen: number[] = [];
      let before: number | null = null;
      for (let pages = 0; pages < NOTES_CAP.count; pages += 1) {
        const res = await get(app, { limit: String(NOTE_LIST_LIMIT.max), ...(before === null ? {} : { before: String(before) }) });
        expect(res.statusCode).toBe(200);
        expect(Buffer.byteLength(res.body), `page ${pages}, unread ${unread}`).toBeLessThan(TOOL_RESULT_CUT_BYTES - 1000);
        const body = res.json() as { notes: { id: number; keyFact: string }[]; more: boolean };
        if (unread) expect(new Set(body.notes.map((n) => n.keyFact))).toEqual(new Set(['unmeasured']));
        else expect(body.notes.some((n) => n.keyFact === 'not-yours')).toBe(true);
        seen.push(...body.notes.map((n) => n.id));
        if (!body.more) break;
        before = body.notes.at(-1)!.id;
      }
      expect(seen).toHaveLength(NOTES_CAP.count);
    }
  });

  it('the default page is NOTE_LIST_LIMIT.default; --before is exclusive; --limit 1 reads one note', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    const ids = fill(run, 30, 'short');
    const first = (await get(app)).json() as { notes: { id: number }[]; more: boolean };
    expect([first.notes.length, first.more]).toEqual([NOTE_LIST_LIMIT.default, true]);
    const one = (await get(app, { before: String(ids[9]! + 1), limit: '1' })).json() as { notes: { id: number }[]; more: boolean };
    expect([one.notes.map((n) => n.id), one.more]).toEqual([[ids[9]], true]);
    const last = (await get(app, { before: String(ids[0]) })).json() as { notes: unknown[]; more: boolean };
    expect([last.notes, last.more]).toEqual([[], false]);
  });

  it('refuses a before or limit that is not a positive whole number in range 400', async () => {
    app = await open();
    for (const q of [{ limit: '0' }, { limit: String(NOTE_LIST_LIMIT.max + 1) }, { limit: 'x' }, { before: '0' }, { before: '-1' }, { before: '1.5' }] as Record<string, string>[]) {
      const res = await get(app, q);
      expect([res.statusCode, res.json().error], JSON.stringify(q)).toEqual([400, 'bad-request']);
    }
  });
});

// ── the designation (Overlord W1 designation A, Task 3, X5) ──────────────────────────────────────────────────────────

describe('liveGenerationOf reads the generation identity of the designation', () => {
  const view = (over: Partial<DesignationView>): DesignationView => ({
    bound: null, pending: null, term: 5, designatedTerm: 1, model: 'opus', accountPools: { pools: ['pool-a'], untagged: false },
    pastIds: [], actor: 'op', lastAttempt: null, stopsOwed: [], ...over,
  });
  const boundAs = (id: string, pending: DesignationView['pending'] = null): DesignationRead =>
    ({ kind: 'designated', sessionId: id, term: 5, row: view({ bound: { sessionId: id, generation: 'g1' }, pending }) });
  /** A generation of `identity` for this session, minted the way the lane does. */
  const mintAs = (identity: string, role: 'overlord' | 'coordinator'): GenRow => {
    reports += 1;
    const start = c().insertStart({ sessionId: ID, reportId: `report-${reports}`, uuid: UUID, source: 'resume', model: null, rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
    if (!start.ok) throw new Error('start');
    const held = c().liveGenerations();
    if (!held.ok) throw new Error(held.detail);
    const prev = held.rows.find((g) => g.identity === identity) ?? null;
    const m = c().mintGeneration({ identity, sessionId: ID, role, term: 5, rowIncarnation: null, startId: start.id, startReportedAt: NOW,
      resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p', now: NOW }, prev === null ? null : genExpectOf(prev), true);
    if (!m.ok) throw new Error(m.kind);
    return c().liveGenerations().ok ? (c().liveGenerations() as { rows: GenRow[] }).rows.find((g) => g.identity === identity)! : (() => { throw new Error('gens'); })();
  };
  const noteGen = (id: number): unknown => (c().db.prepare('SELECT generationId FROM continuity_notes WHERE id = ?').get(id) as { generationId: number | null }).generationId;

  // Gates B (plan w1-gates.md Task 6, slug overlord-note-case-moves-behind-the-gate): the bound session's note now runs the
  // gate order first. Its incarnation is checked at step 1 (this fixture's registry holds none, a measured absence), and a
  // write needs `continuity-v1`, the act key and a witness. Door process B1 bound the witness (`continuity/witnessPorts.ts`),
  // but this fixture presents no incarnation and no act key, so the door refuses it and writes nothing; which generation a
  // passing note records is `liveGenerationOf`'s, pinned by its own characterization (`live-generation.test.ts`), and the
  // passing path by the gate's suites.
  it('a restart of the Overlord: the bound session\'s note is refused by the gate and writes nothing', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    c().designationRead = () => boundAs(ID);
    mintAs('overlord', 'overlord');
    const res = await post(app, note({ kind: 'run', id: run }));
    expect([res.statusCode, res.json().error]).toEqual([403, 'not-the-overlord']);
    expect(rows()).toEqual([]);
  });

  // The passing path, behind a gate that passes (the gate's own answers are held by `overlord-gate-doors.test.ts`): the door
  // records the generation of the designation's identity (review 2803 F4; the case this replaced pinned it before gates B).
  it('a restart of the Overlord: the bound session\'s note, past a passing gate, records its overlord generation', async () => {
    coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const a = Fastify({ logger: false });
    registerContinuityRoutes(a, {
      coord, mailToken: () => ID_GATE_TOKEN, attribute: async () => ({ ok: true }), wall: () => time.ports.clock.wall(),
      attributeReader: async () => ({ ok: true }), gate: passGate(),
      cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: async () => ({ kind: 'absent' }), declaredIntent: () => false },
      setterStamp: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    });
    await a.ready();
    app = a;
    const run = runOf('prog-a', ID);
    c().designationRead = () => boundAs(ID);
    const gen = mintAs('overlord', 'overlord');
    const res = await post(a, note({ kind: 'run', id: run }));
    expect(res.statusCode).toBe(202);
    expect(noteGen(res.json().id as number)).toBe(gen.id);
  });

  it('a generations read that fails is the door\'s own 502 unmeasured, on a note and on a handover, and nothing is written', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    c().liveGenerations = () => ({ ok: false, detail: 'x' });
    const n = await post(app, note({ kind: 'run', id: run }));
    expect([n.statusCode, n.json().error]).toEqual([502, 'unmeasured']);
    const h = await handover(app, goodHandover(run));
    expect([h.statusCode, h.json().error]).toEqual([502, 'unmeasured']);
    expect(rows()).toEqual([]);
    expect(c().db.prepare('SELECT COUNT(*) AS n FROM continuity_handovers').get()).toEqual({ n: 0 });
  });

  it('a rebind with the old body live: the pending body\'s note finds no generation under its own id, never the old body\'s overlord row', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    c().designationRead = () => boundAs('overlord-old-owl', { sessionId: ID, kind: 'rebind', deadlineAt: 9, since: 1, actor: 'op', generation: null });
    mintAs('overlord', 'overlord');
    const id = (await post(app, note({ kind: 'run', id: run }))).json().id as number;
    expect(noteGen(id)).toBeNull();
  });

  // Gates B (question 13, ruled start-doors-fail-closed-on-an-unread-designation): the gate refuses every caller first.
  it('an unmeasured designation is refused by the gate: 503 unavailable on a note and on a handover, and nothing is written', async () => {
    app = await open();
    const run = runOf('prog-a', ID);
    mintAs('overlord', 'overlord');
    for (const bad of [(): DesignationRead => ({ kind: 'unmeasured', why: 'x' }), (): DesignationRead => { throw new Error('locked'); }]) {
      c().designationRead = bad;
      const n = await post(app, note({ kind: 'run', id: run }));
      expect([n.statusCode, n.json().error]).toEqual([503, 'unavailable']);
      const h = await handover(app, goodHandover(run));
      expect([h.statusCode, h.json().error]).toEqual([503, 'unavailable']);
    }
    expect(rows()).toEqual([]);
  });
});
