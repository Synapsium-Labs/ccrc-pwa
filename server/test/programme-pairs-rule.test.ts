// Overlord W2 overlaps B, plan w2-overlaps.md Task 7: the operator's goal-conflict ruling door,
// `POST /api/programme-pairs/rule` (the key in the body), and the pairs and their firing rate on `GET /api/portfolio`, both in
// `registerLedgerOperatorRoutes`, over `buildServer` and a fixture coord.db. Armed with a passphrase session, and dark. The
// pairs are opened through the arm's own writer (`applyPairMoves`), so a row here is a row the arm could have written.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { pairKeyOf, type PairEvidence, type PairKind, type PairRateWire, type StandingPairWire } from '../../shared/programmeFacts.js';
import { PROGRAM_SLUG_MAX_CHARS } from '../../shared/api.js';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { pairMoves, relayConflictVerdict } from '../src/coord/overlaps.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const BOX = 'e'.repeat(64);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IO = 'server/src/io.ts';
const GC = pairKeyOf('goal-conflict', 'prog-a', 'prog-b');
const OV = pairKeyOf('overlap', 'prog-a', 'prog-c');
// Two slugs at the longest a programme slug may be, so their pair key is the longest legal key (review 4287 F3).
const LONG_A = `${'p'.repeat(PROGRAM_SLUG_MAX_CHARS - 1)}a`;
const LONG_B = `${'p'.repeat(PROGRAM_SLUG_MAX_CHARS - 1)}b`;
const RULE_URL = '/api/programme-pairs/rule';

let app: FastifyInstance | null = null;
afterEach(async () => { vi.restoreAllMocks(); await app?.close(); app = null; });

interface Rig { app: FastifyInstance; coord: CoordStore; cookie: string | null }
async function rig(o: { armed: boolean }): Promise<Rig> {
  const home = mkTmp('ccrc-pairs-rule-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  if (o.armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  for (const slug of ['prog-a', 'prog-b', 'prog-c', LONG_A, LONG_B]) {
    coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state, inShort, inShortAt) VALUES (?, ?, ?, 'active', ?, ?)")
      .run(slug, `Title of ${slug}`, Date.now() - 50 * DAY, `In short for ${slug}.`, 1);
  }
  const base = testDeps(home);
  app = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: o.armed }, mailToken: BOX, coord });
  let cookie: string | null = null;
  if (o.armed) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    cookie = line.slice(0, line.indexOf(';'));
  }
  return { app, coord, cookie };
}
const headers = (r: Rig): Record<string, string> => (r.cookie === null ? {} : { cookie: r.cookie });
/** A body as sent, with no key added. */
const raw = (r: Rig, payload: unknown) =>
  r.app.inject({ method: 'POST', url: RULE_URL, headers: headers(r), payload: payload as Record<string, unknown> });
const rule = (r: Rig, key: string, payload: Record<string, unknown>) => raw(r, { key, ...payload });
const portfolio = (r: Rig) => r.app.inject({ method: 'GET', url: '/api/portfolio', headers: headers(r) });

const evidence = (kind: PairKind): PairEvidence => ({
  sources: [kind === 'overlap' ? 'claim-collision' : 'claim-history'], paths: [IO], pathsCut: false, claimIds: [1, 2, 3],
  prs: [], triples: kind === 'overlap' ? 0 : 2, hotPaths: [],
});
/** Opens one episode through the arm's writer, at `at`; answers its row id. */
const open = (r: Rig, key: string, episode = 1, at = Date.now() - HOUR): number => {
  const [kind, a, b] = key.split(':') as [PairKind, string, string];
  const stamp = (s: string) => (kind === 'goal-conflict' ? r.coord.goalsStamp(s) : null);
  return r.coord.applyPairMoves({ open: [{ sighting: { key, kind, a, b, evidence: evidence(kind), newestAt: at }, episode,
    goalsA: stamp(a), goalsB: stamp(b) }], refresh: [], close: [] }, at)[0]!;
};
const close = (r: Rig, id: number) => r.coord.applyPairMoves({ open: [], refresh: [], close: [{ id, why: 'lapsed' }] }, Date.now());
const ruledCols = (r: Rig, id: number) =>
  r.coord.db.prepare('SELECT ruled, ruledAt, ruledBy, goalsA, goalsB FROM programme_pairs WHERE id = ?').get(id) as
    { ruled: string | null; ruledAt: number | null; ruledBy: string | null; goalsA: string | null; goalsB: string | null };
const changeGoals = (r: Rig, slug: string) =>
  r.coord.db.prepare('UPDATE programs SET inShort = ?, inShortAt = inShortAt + 1 WHERE slug = ?').run(`Changed for ${slug}.`, slug);

describe('the ruling door, signed in', () => {
  it('a ruling of the standing episode stores the choice, the device actor and the time, and answers the pair', async () => {
    const r = await rig({ armed: true });
    const id = open(r, GC);
    const before = Date.now();
    const res = await rule(r, GC, { episode: 1, choice: 'a-first' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { ok: true; pair: StandingPairWire; previous: unknown };
    expect(body.previous).toBeNull();
    expect(body.pair).toMatchObject({ key: GC, kind: 'goal-conflict', a: 'prog-a', b: 'prog-b', episode: 1,
      ruled: { choice: 'a-first', by: 'device:lightMyRequest' } });
    expect(Object.keys(body.pair).sort()).toEqual(['a', 'b', 'episode', 'evidence', 'firstSeenAt', 'key', 'kind', 'lastSeenAt', 'ruled']);
    const c = ruledCols(r, id);
    expect(c).toMatchObject({ ruled: 'a-first', ruledBy: 'device:lightMyRequest' });
    expect(c.ruledAt).toBeGreaterThanOrEqual(before);
  });

  it('a second ruling of the same episode overwrites the choice and answers the first as previous', async () => {
    const r = await rig({ armed: true });
    const id = open(r, GC);
    expect((await rule(r, GC, { episode: 1, choice: 'a-first' })).statusCode).toBe(200);
    const res = await rule(r, GC, { episode: 1, choice: 'both-stand' });
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { previous: unknown }).previous).toMatchObject({ choice: 'a-first', by: 'device:lightMyRequest' });
    expect(ruledCols(r, id).ruled).toBe('both-stand');
  });

  it('without a session the door is 401 and stores nothing; the box token alone is still 401', async () => {
    const r = await rig({ armed: true });
    const id = open(r, GC);
    for (const h of [{}, { 'x-ccrc-mail-token': BOX }]) {
      expect((await r.app.inject({ method: 'POST', url: RULE_URL, headers: h, payload: { key: GC, episode: 1, choice: 'a-first' } })).statusCode).toBe(401);
    }
    expect(ruledCols(r, id).ruled).toBeNull();
  });

  it('the longest legal key (two slugs at the slug cap) is ruled: the key rides the body, past the path parameter cap', async () => {
    const r = await rig({ armed: true });
    const key = pairKeyOf('goal-conflict', LONG_A, LONG_B);
    expect(key.length).toBe('goal-conflict:'.length + 2 * PROGRAM_SLUG_MAX_CHARS + 1);
    expect(key.length).toBeGreaterThan(100);   // Fastify's default maxParamLength: a path parameter this long answers 414
    const id = open(r, key);
    const res = await rule(r, key, { episode: 1, choice: 'both-stand' });
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { pair: StandingPairWire }).pair).toMatchObject({ key, a: LONG_A, b: LONG_B, ruled: { choice: 'both-stand' } });
    expect(ruledCols(r, id).ruled).toBe('both-stand');
  });
});

describe('the ruling door, dark', () => {
  it('stores the ruling with ruledBy flag-off (it only lifts a hold, so it works dark)', async () => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    const res = await rule(r, GC, { episode: 1, choice: 'b-first' });
    expect(res.statusCode, res.body).toBe(200);
    expect(ruledCols(r, id)).toMatchObject({ ruled: 'b-first', ruledBy: 'flag-off' });
  });
});

describe('the ruling stamps the goals it ruled on (the review\'s F2)', () => {
  it('a goals change made before the ruling, then a pass with a newer sighting, leaves the pair ruled', async () => {
    const r = await rig({ armed: false });
    const id = open(r, GC, 1, Date.now() - 2 * HOUR);
    const opened = ruledCols(r, id);
    changeGoals(r, 'prog-a');                                   // the operator reads the new goals, then rules
    expect((await rule(r, GC, { episode: 1, choice: 'both-stand' })).statusCode).toBe(200);
    const ruled = ruledCols(r, id);
    expect(ruled.goalsA).toBe(r.coord.goalsStamp('prog-a'));
    expect(ruled.goalsA).not.toBe(opened.goalsA);
    expect(ruled.goalsB).toBe(opened.goalsB);
    // A sighting newer than the ruling, with the goals as ruled on: rule 10 refreshes, rule 7 does not close.
    const s = r.coord.standingPairs();
    if (!s.ok) throw new Error(s.detail);
    const n = r.coord.newestEpisodes();
    if (!n.ok) throw new Error(n.detail);
    const now = Date.now() + HOUR;
    const moves = pairMoves(s.rows, [{ key: GC, kind: 'goal-conflict', a: 'prog-a', b: 'prog-b', evidence: evidence('goal-conflict'), newestAt: now }],
      n.episodes, { now, live: () => true, hasOpenRun: () => false, goalsStamp: (slug) => r.coord.goalsStamp(slug),
        overlapSourcesRead: true, goalHistoryRead: true });
    expect(moves.close).toEqual([]);
    expect(moves.open).toEqual([]);
    r.coord.applyPairMoves(moves, now);
    expect(ruledCols(r, id).ruled).toBe('both-stand');
  });

  it('a goals read that throws answers 503 runs-unreadable and stores no ruling and no stamp', async () => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    const before = ruledCols(r, id);
    r.coord.db.exec('ALTER TABLE programme_modifications RENAME TO programme_modifications_gone');
    const res = await rule(r, GC, { episode: 1, choice: 'a-first' });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'runs-unreadable' });
    expect(ruledCols(r, id)).toEqual(before);
  });

  it('a ruling write that fails after the stamp was written rolls the stamp back: the goals stay as they were (one transaction)', async () => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    changeGoals(r, 'prog-a');                                   // the stamp the ruling writes would differ from the stored one
    const before = ruledCols(r, id);
    expect(r.coord.goalsStamp('prog-a')).not.toBe(before.goalsA);
    // The stamp's update names goalsA and goalsB only, so this trigger lets it through and fails the ruling's own update.
    r.coord.db.exec("CREATE TRIGGER refuse_ruling BEFORE UPDATE OF ruled ON programme_pairs BEGIN SELECT RAISE(ABORT, 'ruling refused'); END");
    const res = await rule(r, GC, { episode: 1, choice: 'a-first' });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'runs-unreadable' });
    expect(ruledCols(r, id)).toEqual(before);
  });
});

describe('the ruling door\'s refusals', () => {
  it('an old episode answers 409 pair-changed with the standing one; a closed pair with null', async () => {
    const r = await rig({ armed: false });
    close(r, open(r, GC, 1));
    const id2 = open(r, GC, 2);
    const old = await rule(r, GC, { episode: 1, choice: 'a-first' });
    expect(old.statusCode, old.body).toBe(409);
    expect(old.json()).toMatchObject({ ok: false, error: 'pair-changed', episode: 2 });
    close(r, id2);
    const gone = await rule(r, GC, { episode: 2, choice: 'a-first' });
    expect(gone.statusCode, gone.body).toBe(409);
    expect(gone.json()).toMatchObject({ ok: false, error: 'pair-changed', episode: null });
    expect(ruledCols(r, id2).ruled).toBeNull();
  });

  it('an overlap answers 409 pair-not-rulable; an unknown key 404 not-found', async () => {
    const r = await rig({ armed: false });
    const id = open(r, OV);
    const ov = await rule(r, OV, { episode: 1, choice: 'both-stand' });
    expect(ov.statusCode, ov.body).toBe(409);
    expect(ov.json()).toMatchObject({ ok: false, error: 'pair-not-rulable' });
    expect(ruledCols(r, id).ruled).toBeNull();
    const none = await rule(r, pairKeyOf('goal-conflict', 'prog-b', 'prog-c'), { episode: 1, choice: 'both-stand' });
    expect(none.statusCode, none.body).toBe(404);
    expect(none.json()).toMatchObject({ ok: false, error: 'not-found' });
  });

  it('a standing row this server cannot read answers 409 pair-unreadable, not pair-not-rulable, and the read counts it', async () => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    r.coord.db.prepare("UPDATE programme_pairs SET kind = 'merge' WHERE id = ?").run(id);   // a word a newer build might write
    const res = await rule(r, GC, { episode: 1, choice: 'a-first' });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'pair-unreadable' });
    expect(ruledCols(r, id).ruled).toBeNull();
    const read = (await portfolio(r)).json() as { pairs: StandingPairWire[]; pairsUnreadable: unknown };
    expect(read.pairs).toEqual([]);
    expect(read.pairsUnreadable).toBe(1);
  });

  it.each([
    ['a key out of order', { key: 'goal-conflict:prog-b:prog-a', episode: 1, choice: 'a-first' }],
    ['a key of an unknown kind', { key: 'merge:prog-a:prog-b', episode: 1, choice: 'a-first' }],
    ['no key', { episode: 1, choice: 'a-first' }],
    ['a key that is not a string', { key: 7, episode: 1, choice: 'a-first' }],
    ['episode 0', { key: GC, episode: 0, choice: 'a-first' }],
    ['a fractional episode', { key: GC, episode: 1.5, choice: 'a-first' }],
    ['an episode as a string', { key: GC, episode: '1', choice: 'a-first' }],
    ['an unknown choice', { key: GC, episode: 1, choice: 'none' }],
    ['no body fields', {}],
  ])('%s is 400 bad-request and stores nothing', async (_n, payload) => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    const res = await raw(r, payload);
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect(ruledCols(r, id).ruled).toBeNull();
  });

  // Fix round 2 (review 4295 M4): the parser's last three branches, each its own detail, each refused before any read.
  it.each([
    ['a key and a choice with no episode', { key: GC, choice: 'a-first' }, 'episode is a positive integer'],
    ['a key and an episode with no choice', { key: GC, episode: 1 }, 'choice is one of'],
    ['a body that is null', null, 'the body is { key, episode, choice }'],
    ['a body that is an array', [GC, 1, 'a-first'], 'the body is { key, episode, choice }'],
  ])('%s is 400 bad-request, before any read', async (_n, payload, detail) => {
    const r = await rig({ armed: false });
    const id = open(r, GC);
    const reads = vi.spyOn(r.coord, 'standingPairs');
    const res = await r.app.inject({ method: 'POST', url: RULE_URL, headers: { ...headers(r), 'content-type': 'application/json' },
      payload: JSON.stringify(payload) });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect((res.json() as { detail: string }).detail).toContain(detail);
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
    expect(ruledCols(r, id).ruled).toBeNull();
  });
});

describe('the pairs on the portfolio read (question 12)', () => {
  it('an unruled goal conflict comes before a ruled one, both before an overlap; the portfolio is intact', async () => {
    const r = await rig({ armed: false });
    open(r, OV, 1, Date.now() - 3 * HOUR);
    open(r, pairKeyOf('goal-conflict', 'prog-a', 'prog-c'), 1, Date.now() - 2 * HOUR);
    open(r, GC, 1, Date.now() - HOUR);
    expect((await rule(r, pairKeyOf('goal-conflict', 'prog-a', 'prog-c'), { episode: 1, choice: 'both-stand' })).statusCode).toBe(200);
    const res = await portfolio(r);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { ok: true; portfolio: unknown; pairs: StandingPairWire[]; pairRate: PairRateWire[]; pairsUnreadable: unknown };
    expect(body.portfolio).toBeTruthy();
    expect(body.pairs.map((p) => p.key)).toEqual([GC, pairKeyOf('goal-conflict', 'prog-a', 'prog-c'), OV]);
    expect(body.pairsUnreadable).toBe(0);
  });

  it('the firing rate counts the episodes opened in each of the last four weeks by kind, a closed one included', async () => {
    const r = await rig({ armed: false });
    const now = Date.now();
    close(r, open(r, GC, 1, now - HOUR));                        // week 0, closed: still counted
    open(r, OV, 1, now - 2 * HOUR);                              // week 0
    open(r, pairKeyOf('goal-conflict', 'prog-a', 'prog-c'), 1, now - 10 * DAY);   // week 1
    open(r, pairKeyOf('overlap', 'prog-b', 'prog-c'), 1, now - 35 * DAY);         // five weeks ago: in none
    const body = (await portfolio(r)).json() as { pairRate: PairRateWire[] };
    expect(body.pairRate.map((w) => w.opened)).toEqual([
      { overlap: 1, 'goal-conflict': 1 }, { overlap: 0, 'goal-conflict': 1 }, { overlap: 0, 'goal-conflict': 0 }, { overlap: 0, 'goal-conflict': 0 },
    ]);
  });

  it('a failing pairs read answers pairs, pairRate and the unreadable count unreadable beside a good portfolio', async () => {
    const r = await rig({ armed: false });
    r.coord.db.exec('ALTER TABLE programme_pairs RENAME TO programme_pairs_gone');
    const res = await portfolio(r);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, pairs: 'unreadable', pairRate: 'unreadable', pairsUnreadable: 'unreadable' });
    expect((res.json() as { portfolio: unknown }).portfolio).toBeTruthy();
  });
});

describe('after the ruling, the relay\'s verdict passes (Tasks 2, 3 and 7 end to end)', () => {
  it('a relay to prog-b refused unruled passes once the operator rules both-stand', async () => {
    const r = await rig({ armed: false });
    open(r, GC);
    const relay = { target: 'prog-b', expectedPaths: [IO] };
    const landed = (slug: string, at: number) => r.coord.programmeLandedSince(slug, at);
    const rows = () => { const s = r.coord.standingPairs(); if (!s.ok) throw new Error(s.detail); return s.rows; };
    expect(relayConflictVerdict(rows(), relay, landed)).toMatchObject({ ok: false, word: 'goal-conflict-open', why: 'unruled' });
    expect((await rule(r, GC, { episode: 1, choice: 'both-stand' })).statusCode).toBe(200);
    expect(relayConflictVerdict(rows(), relay, landed)).toEqual({ ok: true });
  });
});
