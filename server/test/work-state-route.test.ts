// The work state's doors (collaboration section 3; plan `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`,
// Task 4): `POST` and `GET /api/sessions/:id/work-state`. Every identity case runs on a registry row with a `.child` mark and on
// a row without one (F7). The app is the door alone over a real CoordStore, with a fake registry (the mark, the stamp, the
// attribution) and a fake session layer. Fixture HOMEs only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerWorkStateRoutes, type WorkStateRouteDeps } from '../src/continuity/workStateRoutes.js';
import { buildServer, MASKED_GET_ROUTES } from '../src/server.js';
import { testDeps } from './helpers.js';
import { CARD_REGISTRY_UNREAD } from '../src/continuity/card.js';
import type { ChildMark } from '../../shared/api.js';
import type { DesignationRead, DesignationView } from '../../shared/overlord-designation.js';
import { WORK_STATE_ARTIFACT_LABEL_MAX, WORK_STATE_HOOK_MAX_BYTES } from '../../shared/work-state.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { storedRun } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { fakeTime } from './fakeTime.js';

const TOKEN = 'e'.repeat(64);
const ID = 'lane-a-project-a';
const OTHER = 'lane-b-project-a';
const COORD = 'lane-c-project-a';
const UUIDS: Record<string, string> = { [ID]: 'uuid-a', [OTHER]: 'uuid-b', [COORD]: 'uuid-c' };
// Assembled, so the file itself holds no token shape.
const SECRET = ['sk', 'or', 'v1', '0f1e2d3c4b5a6978'.repeat(4)].join('-');
/** A token shape short enough for an artifact label (at most 60 bytes), assembled the same way. */
const LABEL_SECRET = ['sk', 'or', 'v1', '0f1e2d3c4b5a6978'.repeat(3)].join('-');

type Env = {
  authEnabled: boolean;
  signedIn: boolean;
  marks: Map<string, ChildMark | typeof CARD_REGISTRY_UNREAD>;
  stamps: Map<string, string | null>;
  row: 'shadow' | 'live' | 'unreadable';
};

let app: FastifyInstance | undefined;
let coord: CoordStore;
let env: Env;
let warn: { mock: { calls: unknown[][] }; mockRestore: () => void };
const shadowLines = (): string[] => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('ccrc-server: work-state shadow: '));
const clock = fakeTime();

beforeEach(() => {
  const home = mkTmp('ccrc-work-state-route-');
  coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  env = {
    authEnabled: true, signedIn: false, marks: new Map(), row: 'shadow',
    stamps: new Map([[ID, 'inc-1'], [OTHER, 'inc-o'], [COORD, 'inc-c']]),
  };
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  warn.mockRestore();
  if (app) await app.close();
  app = undefined;
  coord.db.close();
  removeTmpFixtures();
});

const open = async (over: Partial<WorkStateRouteDeps> = {}): Promise<FastifyInstance> => {
  const a = Fastify({ logger: false });
  registerWorkStateRoutes(a, {
    coord, db: coord.db, mailToken: () => TOKEN, authEnabled: env.authEnabled,
    sessionAuth: (req) => (env.signedIn && req.headers['x-session'] === '1'
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'dev-1' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    attributeReader: async (id, uuid) => (UUIDS[id] === uuid ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'not the live uuid' }),
    setterStamp: async (id) => { const s = env.stamps.get(id) ?? null; return s === null ? { kind: 'unmeasured', reason: 'absent' } : { kind: 'measured', incarnation: s }; },
    cardRegistry: { childMark: async (id) => env.marks.get(id) ?? { kind: 'none' } },
    laneArmSetting: (lane) => (env.row === 'unreadable' ? { kind: 'unreadable', detail: 'boom' } : coord.laneArmSetting(lane)),
    now: () => clock.ports.clock.wall(),
    ...over,
  });
  await a.ready();
  app = a;
  return a;
};

const live = (): void => { coord.setLaneArm('work-state', 'live', 1); };
const auth = (token: string | null = TOKEN, session = false): Record<string, string> => ({
  ...(token === null ? {} : { 'x-ccrc-mail-token': token }), ...(session ? { 'x-session': '1' } : {}),
});
const post = (a: FastifyInstance, body: Record<string, unknown>, id = ID, token: string | null = TOKEN) =>
  a.inject({ method: 'POST', url: `/api/sessions/${id}/work-state`, headers: auth(token), payload: { byId: ID, byUuid: UUIDS[ID], ...body } });
const get = (a: FastifyInstance, q: Record<string, string> | null = {}, id = ID, headers: Record<string, string> = auth()) =>
  a.inject({ method: 'GET', url: `/api/sessions/${id}/work-state${q === null ? '' : `?${new URLSearchParams(q)}`}`, headers });
const own = { byId: ID, byUuid: UUIDS[ID]! };
const rows = (): Record<string, unknown>[] => coord.db.prepare('SELECT * FROM work_state_entries ORDER BY id').all() as Record<string, unknown>[];
const bind = (id = ID, state: 'working' | 'merging' = 'working'): number => storedRun(coord, { state, sessionId: id, claimedBy: COORD });
const markFor = (variant: Variant, id: string, runId: number): void => {
  env.marks.set(id, variant === 'child' ? { kind: 'child', runId } : { kind: 'none' });
};
const closeRun = (runId: number): void => { expect(coord.advance(runId, 'failed', 'test').ok).toBe(true); };
const thread = (runId: number, next = 'push the fix', waitsOn = 'the check'): void => {
  const r = coord.appendNote({ identity: ID, sessionId: ID, generationId: null, key: { kind: 'run', id: runId }, kind: 'thread', waitsOn, next, revises: null, closes: false, at: 5 });
  expect(r.ok).toBe(true);
};

type Variant = 'child' | 'plain';
describe.each(['child', 'plain'] as Variant[])('the work-state doors, on a %s registry row', (variant) => {
  describe('POST: who may write', () => {
    it('refuses no token (401), a wrong token (401) and a cookie alone (401), and writes nothing', async () => {
      env.signedIn = true;
      const a = await open();
      const res = [
        await post(a, { goal: 'g' }, ID, null), await post(a, { goal: 'g' }, ID, 'x'.repeat(64)),
        await a.inject({ method: 'POST', url: `/api/sessions/${ID}/work-state`, headers: auth(null, true), payload: { ...own, goal: 'g' } }),
      ];
      for (const r of res) expect([r.statusCode, r.json().error]).toEqual([401, 'unauthenticated']);
      expect(rows()).toEqual([]);
    });

    it("refuses another session's state (403 not-owner) before attribution, and a stale uuid (403 stale-uuid)", async () => {
      const a = await open();
      bind(); markFor(variant, ID, 0);
      const other = await a.inject({ method: 'POST', url: `/api/sessions/${OTHER}/work-state`, headers: auth(), payload: { ...own, goal: 'g' } });
      expect([other.statusCode, other.json().error]).toEqual([403, 'not-owner']);
      const noBy = await a.inject({ method: 'POST', url: `/api/sessions/${ID}/work-state`, headers: auth(), payload: { goal: 'g' } });
      expect([noBy.statusCode, noBy.json().error]).toEqual([403, 'not-owner']);
      const stale = await post(a, { goal: 'g', byUuid: UUIDS[OTHER] });
      expect([stale.statusCode, stale.json().error]).toEqual([403, 'stale-uuid']);
      expect(rows()).toEqual([]);
    });

    it('refuses a malformed identity 400', async () => {
      const a = await open();
      const res = await a.inject({ method: 'POST', url: `/api/sessions/${ID}/work-state`, headers: auth(), payload: { byId: ID, byUuid: 'a b', goal: 'g' } });
      expect([res.statusCode, res.json().error]).toEqual([400, 'bad-request']);
    });

    it('an absent stamp is 502 unmeasured, and writes nothing', async () => {
      env.stamps.set(ID, null);
      const a = await open();
      const res = await post(a, { goal: 'g' });
      expect([res.statusCode, res.json().error]).toEqual([502, 'unmeasured']);
      expect(rows()).toEqual([]);
    });

    it('an unreadable registry mark is 502 unmeasured, and writes nothing', async () => {
      env.marks.set(ID, CARD_REGISTRY_UNREAD);
      const a = await open();
      const res = await post(a, { goal: 'g' });
      expect([res.statusCode, res.json().error]).toEqual([502, 'unmeasured']);
      expect(rows()).toEqual([]);
    });
  });

  describe('POST: the verdict, through the door', () => {
    it('answers each refusal with its code and writes nothing', async () => {
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      const cases: [Record<string, unknown>, number, string][] = [
        [{ phase: 'building' }, 400, 'phase-needs-reason'],
        [{ phase: 'dancing', reason: 'x' }, 400, 'bad-phase'],
        [{ goal: 'g'.repeat(301) }, 413, 'too-large'],
        [{}, 400, 'bad-request'],
        [{ reason: 'orphan' }, 400, 'bad-request'],
      ];
      for (const [b, status, error] of cases) {
        const r = await post(a, b);
        expect([r.statusCode, r.json().error], JSON.stringify(b)).toEqual([status, error]);
      }
      expect(rows()).toEqual([]);
    });

    it('a write to a closed run is 409 run-closed', async () => {
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      closeRun(run);
      const r = await post(a, { goal: 'g' });
      expect([r.statusCode, r.json().error]).toEqual([409, 'run-closed']);
      expect(rows()).toEqual([]);
    });

    it('a phase move with its reason is 202 and stores one entry; the same phase again needs no reason and stores no phase (F6)', async () => {
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      const first = await post(a, { phase: 'building', reason: 'plan agreed', goal: 'ship it' });
      expect([first.statusCode, first.json().ok, typeof first.json().id]).toEqual([202, true, 'number']);
      const same = await post(a, { phase: 'building' });
      expect(same.statusCode).toBe(202);
      expect(rows().map((r) => [r.sessionId, r.incarnation, r.runId, r.phase, r.reason])).toEqual([
        [ID, 'inc-1', run, 'building', 'plan agreed'], [ID, 'inc-1', run, null, null],
      ]);
    });
  });

  describe('POST: masking', () => {
    it('stores a token-shaped string in goal, reason, tried and an artifact ref masked', async () => {
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      const r = await post(a, {
        goal: `use ${SECRET}`, phase: 'blocked', reason: `needs ${SECRET}`,
        tried: [{ what: `curl with ${SECRET}`, why: `refused ${SECRET}` }], artifacts: [{ label: 'doc', ref: `https://x/${SECRET}` }],
      });
      expect(r.statusCode).toBe(202);
      const stored = JSON.stringify(rows());
      expect(stored).not.toContain(SECRET);
      expect(rows()).toHaveLength(1);
    });
    it('stores a token-shaped artifact label masked: a label within its 60-byte limit (fix round 1, F10)', async () => {
      expect(Buffer.byteLength(LABEL_SECRET, 'utf8')).toBeLessThanOrEqual(WORK_STATE_ARTIFACT_LABEL_MAX);
      expect(SHAPE_ONLY_MASKER.maskText(LABEL_SECRET), 'the label is one the masker catches').not.toContain(LABEL_SECRET);
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      const r = await post(a, { artifacts: [{ label: LABEL_SECRET, ref: 'the plan' }] });
      expect(r.statusCode, r.body).toBe(202);
      expect(JSON.stringify(rows())).not.toContain(LABEL_SECRET);
    });
  });

  describe('keys: the run and the incarnation', () => {
    it("a worker's second wave (a new open run) reads an empty state, and the first wave's stays under its own run", async () => {
      const a = await open();
      const first = bind(); markFor(variant, ID, first);
      expect((await post(a, { goal: 'wave one' })).statusCode).toBe(202);
      const view1 = (await get(a, own)).json();
      expect(view1.state.goal).toBe('wave one');
      closeRun(first);
      const second = bind(); markFor(variant, ID, second);
      const view2 = (await get(a, own)).json();
      expect([view2.run?.id, view2.state.goal, view2.state.updatedAt]).toEqual([second, null, null]);
      expect((await post(a, { goal: 'wave two' })).statusCode).toBe(202);
      expect(rows().map((r) => [r.runId, r.goal])).toEqual([[first, 'wave one'], [second, 'wave two']]);
    });

    it('a session with no run writes and reads under runId NULL', async () => {
      const a = await open();
      expect((await post(a, { goal: 'plain goal' })).statusCode).toBe(202);
      expect(rows().map((r) => r.runId)).toEqual([null]);
      const view = (await get(a, own)).json();
      expect([view.run, view.state.goal, view.thread]).toEqual([null, 'plain goal', { kind: 'none' }]);
    });

    it('a reused session id under a new incarnation reads empty', async () => {
      const a = await open();
      expect((await post(a, { goal: 'old life' })).statusCode).toBe(202);
      env.stamps.set(ID, 'inc-2');
      const view = (await get(a, own)).json();
      expect(view.state.goal).toBeNull();
      expect((await post(a, { goal: 'new life' })).statusCode).toBe(202);
      expect(rows().map((r) => [r.incarnation, r.goal])).toEqual([['inc-1', 'old life'], ['inc-2', 'new life']]);
    });
  });

  describe('GET: who may read', () => {
    it('the token arm reads only the path\'s own session (403 not-owner), then attribution (403 stale-uuid)', async () => {
      const a = await open();
      const other = await get(a, { byId: ID, byUuid: UUIDS[ID]! }, OTHER);
      expect([other.statusCode, other.json().error]).toEqual([403, 'not-owner']);
      const stale = await get(a, { byId: ID, byUuid: UUIDS[OTHER]! });
      expect([stale.statusCode, stale.json().error]).toEqual([403, 'stale-uuid']);
      const bad = await get(a, { byId: ID, byUuid: 'a b' });
      expect([bad.statusCode, bad.json().error]).toEqual([400, 'bad-request']);
      const none = await get(a, {}, ID);
      expect([none.statusCode, none.json().error]).toEqual([403, 'not-owner']);
    });

    it('armed with neither a session nor the token is 401', async () => {
      const a = await open();
      const r = await get(a, own, ID, {});
      expect([r.statusCode, r.json().error]).toEqual([401, 'unauthenticated']);
    });

    it("the console arm (a signed-in session) reads any session's state", async () => {
      env.signedIn = true;
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      expect((await post(a, { goal: 'mine', phase: 'reading', reason: 'start' })).statusCode).toBe(202);
      const view = await get(a, null, ID, auth(null, true));
      expect(view.statusCode).toBe(200);
      expect(view.json()).toMatchObject({ ok: true, sessionId: ID, run: { id: run }, state: { goal: 'mine', phase: 'reading', reason: 'start' }, printable: true, thread: { kind: 'none' } });
      const elsewhere = await get(a, null, OTHER, auth(null, true));
      expect([elsewhere.statusCode, elsewhere.json().state.goal]).toEqual([200, null]);
    });

    it('the console arm refuses form=hook (400)', async () => {
      env.signedIn = true;
      const a = await open();
      const r = await get(a, { form: 'hook' }, ID, auth(null, true));
      expect([r.statusCode, r.json().error]).toEqual([400, 'bad-request']);
    });

    it('sign-in dark: no byId reads the console view open; a byId takes the token arm with all its checks', async () => {
      env.authEnabled = false;
      const a = await open();
      const open_ = await get(a, null, ID, {});
      expect([open_.statusCode, open_.json().ok]).toEqual([200, true]);
      const noToken = await get(a, own, ID, {});
      expect([noToken.statusCode, noToken.json().error]).toEqual([401, 'unauthenticated']);
      const other = await get(a, { byId: ID, byUuid: UUIDS[ID]! }, OTHER);
      expect([other.statusCode, other.json().error]).toEqual([403, 'not-owner']);
      const ok = await get(a, own);
      expect(ok.statusCode).toBe(200);
      const hookNoBy = await get(a, { form: 'hook' }, ID, {});
      expect([hookNoBy.statusCode, hookNoBy.json().error]).toEqual([400, 'bad-request']);
    });
  });

  describe('GET ?form=hook', () => {
    const seed = async (a: FastifyInstance) => {
      const run = bind(); markFor(variant, ID, run);
      expect((await post(a, { goal: 'ship the door', phase: 'building', reason: 'plan agreed', tried: [{ what: 'a', why: 'b' }] })).statusCode).toBe(202);
      return run;
    };
    const hook = (a: FastifyInstance) => get(a, { ...own, form: 'hook' });

    it('shadow: answers dark with no text, and logs the size once for two identical reads', async () => {
      const a = await open();
      await seed(a);
      const r1 = (await hook(a)).json();
      const r2 = (await hook(a)).json();
      for (const r of [r1, r2]) { expect(r).toEqual({ ok: true, part: 'work-state', dark: true }); expect('text' in r).toBe(false); }
      const lines = shadowLines();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/bytes/);
      // A changed text logs again.
      expect((await post(a, { goal: 'a different goal' })).statusCode).toBe(202);
      await hook(a);
      expect(shadowLines()).toHaveLength(2);
    });

    it('an unreadable row reads as not live: dark', async () => {
      const a = await open();
      await seed(a);
      env.row = 'unreadable';
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', dark: true });
    });

    it('an absent row (the seed gone) reads as not live: dark, with no text', async () => {
      const a = await open();
      await seed(a);
      expect(coord.db.prepare("DELETE FROM lane_arm_settings WHERE lane = 'work-state'").run().changes).toBe(1);
      expect(coord.laneArmSetting('work-state')).toEqual({ kind: 'absent' });
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', dark: true });
    });

    it('live and printable: the text, under the hook bound, with the prefix', async () => {
      const a = await open();
      await seed(a);
      live();
      const r = (await hook(a)).json();
      expect(r).toMatchObject({ ok: true, part: 'work-state' });
      expect(r.text.startsWith('ccrc-work-state: ')).toBe(true);
      expect(r.text).toContain('ship the door');
      expect(Buffer.byteLength(r.text, 'utf8')).toBeLessThanOrEqual(WORK_STATE_HOOK_MAX_BYTES);
      expect('dark' in r).toBe(false);
    });

    it('live and phase done: empty', async () => {
      const a = await open();
      await seed(a);
      expect((await post(a, { phase: 'done', reason: 'reported' })).statusCode).toBe(202);
      live();
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', empty: true });
    });

    it('live and a closed run: empty, and the console read keys the newest run with printable false', async () => {
      const a = await open();
      const run = await seed(a);
      closeRun(run);
      live();
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', empty: true });
      env.signedIn = true;
      const view = (await get(a, null, ID, auth(null, true))).json();
      expect([view.run?.id, view.state.goal, view.printable]).toEqual([run, 'ship the door', false]);
      expect(view.run?.closed, 'review 5147 F4: the console can tell a closed run from the one the session works').toBe(true);
    });

    it('an open run\'s console view says it is not closed (review 5147 F4)', async () => {
      const a = await open();
      const run = await seed(a);
      env.signedIn = true;
      const view = (await get(a, null, ID, auth(null, true))).json();
      expect([view.run?.id, view.run?.closed]).toEqual([run, false]);
    });

    it('live and nothing written: empty', async () => {
      const a = await open();
      live();
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', empty: true });
    });

    // Review 5147 F3: the Overlord reads its card at every start (its skill's clause 16), and the card draws the state while
    // the row is Live, so the slot would be its second copy while `anchor-slot` is still shadow. The door answers `carded`
    // for the designated session, live or pending, and the hook prints nothing; one copy in either order of arming.
    const designated = (d: DesignationRead): Partial<WorkStateRouteDeps> => ({ coord: Object.assign(Object.create(coord) as CoordStore, { designationRead: () => d }) });
    const VIEW = { term: 1, pending: null } as unknown as DesignationView;
    it('live, printable, and the session is the designated Overlord: carded, with no text', async () => {
      const a0 = await open();
      await seed(a0);
      await a0.close(); app = undefined;
      live();
      const a = await open(designated({ kind: 'designated', sessionId: ID, term: 1, row: VIEW }));
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', carded: true });
    });
    it('live, printable, and the Overlord\'s start is pending on this session: carded', async () => {
      const a0 = await open();
      await seed(a0);
      await a0.close(); app = undefined;
      live();
      const pendingRow = { term: 1, pending: { sessionId: ID, kind: 'designate' } } as unknown as DesignationView;
      const a = await open(designated({ kind: 'not-designated', row: pendingRow }));
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', carded: true });
    });
    it('another session designated, a start pending on another session, or the designation unreadable: the text (the slot errs toward one more copy, never none)', async () => {
      const a0 = await open();
      await seed(a0);
      await a0.close(); app = undefined;
      live();
      const pendingElsewhere = { term: 1, pending: { sessionId: OTHER, kind: 'designate' } } as unknown as DesignationView;
      for (const d of [
        { kind: 'designated', sessionId: OTHER, term: 1, row: VIEW },
        { kind: 'not-designated', row: pendingElsewhere },
        { kind: 'designated', sessionId: COORD, term: 1, row: pendingElsewhere },
        { kind: 'unmeasured', why: 'boom' },
      ] as DesignationRead[]) {
        const a = await open(designated(d));
        const r = (await hook(a)).json();
        expect(r.text.startsWith('ccrc-work-state: '), JSON.stringify(d)).toBe(true);
        await a.close(); app = undefined;
      }
    });
    it('shadow, and the session is the Overlord: dark, and no size is logged (live, it would print nothing)', async () => {
      const a0 = await open();
      await seed(a0);
      await a0.close(); app = undefined;
      const a = await open(designated({ kind: 'designated', sessionId: ID, term: 1, row: VIEW }));
      expect((await hook(a)).json()).toEqual({ ok: true, part: 'work-state', dark: true });
      expect(shadowLines()).toEqual([]);
    });
  });

  // Review 5181 F1: a row with no generation file holds no key, so nothing can ever have been stored for it. The read answers
  // what is true, the empty view, as the card already rules (an absent incarnation draws no section); only a stamp that could
  // not be read, or that changed between its two reads, is `unmeasured`. The write still needs a key, so the POST stays 502.
  describe('GET: a row with no generation file (review 5181 F1)', () => {
    const EMPTY = { goal: null, phase: null, reason: null, phaseAt: null, tried: [], artifacts: [], updatedAt: null, unreadable: 0 };
    it('the token arm and the console read the empty view, with the run the session works', async () => {
      const run = bind(); markFor(variant, ID, run);
      env.stamps.set(ID, null);
      const a = await open();
      const token = await get(a, own);
      expect(token.statusCode, token.body).toBe(200);
      expect(token.json()).toMatchObject({ ok: true, sessionId: ID, state: EMPTY, printable: false });
      expect(token.json().run?.id).toBe(run);
      env.signedIn = true;
      const console_ = await get(a, null, ID, auth(null, true));
      expect([console_.statusCode, console_.json().state]).toEqual([200, EMPTY]);
    });
    it('the hook form: dark in shadow, empty when Live; no size is logged', async () => {
      env.stamps.set(ID, null);
      const a = await open();
      expect((await get(a, { ...own, form: 'hook' })).json()).toEqual({ ok: true, part: 'work-state', dark: true });
      live();
      expect((await get(a, { ...own, form: 'hook' })).json()).toEqual({ ok: true, part: 'work-state', empty: true });
      expect(shadowLines()).toEqual([]);
    });
    it('a stamp that could not be read, or that changed between its reads, stays 502 unmeasured', async () => {
      for (const reason of ['unreadable', 'changing']) {
        const a = await open({ setterStamp: async () => ({ kind: 'unmeasured', reason }) });
        const r = await get(a, own);
        expect([r.statusCode, r.json().error], reason).toEqual([502, 'unmeasured']);
        await a.close(); app = undefined;
      }
    });
    it('the write still needs a key: the POST stays 502 unmeasured and stores nothing', async () => {
      env.stamps.set(ID, null);
      const a = await open();
      expect([(await post(a, { goal: 'g' })).statusCode, rows()]).toEqual([502, []]);
    });
  });

  describe('GET: the thread note', () => {
    it('a live thread note keyed to the open run is the note; none is none; unreadable notes are unmeasured', async () => {
      const a = await open();
      const run = bind(); markFor(variant, ID, run);
      expect((await get(a, own)).json().thread).toEqual({ kind: 'none' });
      thread(run);
      expect((await get(a, own)).json().thread).toEqual({ kind: 'note', next: 'push the fix', waitsOn: 'the check' });
      coord.liveNotes = () => ({ ok: false, detail: 'broken' });
      expect((await get(a, own)).json().thread).toEqual({ kind: 'unmeasured' });
    });

    it("a session with no run gets none, even with a note keyed to some other run", async () => {
      const a = await open();
      thread(999);
      expect((await get(a, own)).json().thread).toEqual({ kind: 'none' });
    });
  });
});

describe('the work-state doors: wiring', () => {
  it('the GET is masked by the one answer hook', () => {
    expect(MASKED_GET_ROUTES.has('/api/sessions/:id/work-state')).toBe(true);
  });

  // Task 9: the word lands after the client rows and the hook's print, so /health may advertise it.
  it("/health's caps list work-state-v1", async () => {
    const srv = await buildServer(testDeps());
    const res = await srv.inject({ method: 'GET', url: '/health' });
    expect((res.json() as { caps: string[] }).caps).toContain('work-state-v1');
    await srv.close();
  });
});
