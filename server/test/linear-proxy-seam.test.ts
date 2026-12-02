// The Linear proxy's in-process entry (Kit W4, plan Task 3): `linearProxyAnswer` runs every step of a route's handler after
// attribution and answers as data. The routes send its answer, so the route-versus-entry cases below compare the entry with
// its own route, which since this commit is the entry plus one copy step: they hold that the copy step (status, payload,
// `retry-after`) loses nothing, and they cannot pin the routes' behaviour before the move. What pins that is the unchanged
// `linear-proxy-routes`, `-auth` and `-deadline` suites, which pass over the moved handler (review 4650 m7). A hand launch (an
// id with no uuid) reaches Linear through the entry to read, never to write (the Linear programme's ruling), and the key is in
// no answer, journal row or log line. Linear is the rig's stand-in (`linearProxyRig.ts`).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { LINEAR_CALL_BUDGET_MS, LINEAR_ROUTE_BUDGET_MS, linearProxyAnswer, type LinearProxyAsk, type LinearProxyDeps } from '../src/linear/proxyRoutes.js';
import type { LinearVerb } from '../src/linear/ops.js';
import type { LinearWriteAsk } from '../src/linear/policy.js';
import { NOT_DESIGNATED_READS, boundReads } from './otherLanesFixture.js';
import { BODIES, PROXY_TOKEN, SESSION, WS, bodyOf, proxyRig, seedSlot, who, type ProxyRig } from './linearProxyRig.js';

let rig: ProxyRig | null = null;
afterEach(async () => { await rig?.close(); rig = null; vi.restoreAllMocks(); });

const HAND = 'hand-0123456789ab';

/** The entry's deps over a rig's own services: the same rate service, refresher, journal and policy the routes use.
 *  Its `attribute` throws, so a test sees at once if the entry ever attributes (it never does: its caller has). */
const depsOf = (r: ProxyRig, over: Partial<LinearProxyDeps> = {}): LinearProxyDeps => ({
  ccrcDir: r.ccrcDir, mailToken: () => PROXY_TOKEN,
  attribute: async () => { throw new Error('the entry never attributes'); },
  otherLaneReads: NOT_DESIGNATED_READS,
  rate: r.fx.rate, refresher: r.fx.refresher, journal: r.fx.journal, policy: r.fx.policy,
  fetch: r.fetch,
  ...over,
});

/** The ask a route would hand the entry for one `rig.call`: the verb, the caller, the path's `id`, the query and the body. */
const askOf = (verb: LinearVerb, o: { ref?: string; body?: unknown; as?: { id: string; uuid: string | null } } = {}): LinearProxyAsk => ({
  verb, who: o.as ?? who(), params: o.ref === undefined ? {} : { id: o.ref }, query: {},
  body: o.body === undefined ? BODIES[verb] : o.body,
});

const open = async (o: Parameters<typeof proxyRig>[0] = {}): Promise<ProxyRig> => {
  rig = await proxyRig({ via: 'direct', ...o });
  await seedSlot(rig.ccrcDir, 'a');
  return rig;
};

describe('the entry answers what the route answers for the same ask', () => {
  // Each case is one verb and the call a route test makes of it, and each runs twice on a fresh rig: through the route, then
  // through the entry. The status, the JSON payload and the `retry-after` of the two must be equal.
  const CASES: { name: string; verb: LinearVerb; ref?: string; body?: unknown; seed?: 'stale-teams' }[] = [
    { name: 'a read through the resolve-free path (issue)', verb: 'issue', ref: 'AAA-12' },
    { name: 'a store-answered read (workspaces)', verb: 'workspaces' },
    { name: 'a store-answered read (teams)', verb: 'teams' },
    { name: 'a search', verb: 'search' },
    { name: 'a create (the provenance line, the journal row)', verb: 'create', body: { team: 'AAA', title: 'A fixture title', description: 'Some text.' } },
    { name: 'a comment (resolve, then the mutation)', verb: 'comment', ref: 'AAA-12', body: { body: 'A note.' } },
    { name: 'a bad field (a validator refusal)', verb: 'create', body: { team: 'AAA', nope: 1 } },
    { name: 'a team the directory does not know (a routing refusal with retry-after)', verb: 'update', ref: 'ZZZ-1', seed: 'stale-teams' },
  ];

  it.each(CASES)('$name', async ({ verb, ref, body, seed }) => {
    const viaRoute = await proxyRig({ via: 'direct' });
    await seedSlot(viaRoute.ccrcDir, 'a', seed === 'stale-teams' ? { teamsAt: 0 } : {});
    const routed = await viaRoute.call(verb, { ref, body });
    const routedRows = viaRoute.rows().map((x) => [x['op'], x['outcome'], x['code'], x['target'], x['sessionId'], x['sessionUuid']]);
    await viaRoute.close();

    const r = await open();
    if (seed === 'stale-teams') await seedSlot(r.ccrcDir, 'a', { teamsAt: 0 });
    const answered = await linearProxyAnswer(depsOf(r), askOf(verb, { ref, body }));
    const rows = r.rows().map((x) => [x['op'], x['outcome'], x['code'], x['target'], x['sessionId'], x['sessionUuid']]);

    expect(answered.status, JSON.stringify(answered.payload)).toBe(routed.statusCode);
    expect(answered.payload).toEqual(bodyOf(routed));
    expect(answered.headers['retry-after']).toBe(routed.headers['retry-after']);
    expect(answered.headers['cache-control']).toBe('no-store');
    expect(rows, 'the same journal rows').toEqual(routedRows);
  });

  it('the Overlord\'s body is refused a write by the entry as the route refuses it, before any call to Linear', async () => {
    const reads = boundReads(SESSION);
    const viaRoute = await proxyRig({ via: 'direct', otherLaneReads: reads });
    await seedSlot(viaRoute.ccrcDir, 'a');
    const routed = await viaRoute.call('comment', { ref: 'AAA-12', body: { body: 'A note.' } });
    await viaRoute.close();
    expect(routed.statusCode).toBeGreaterThanOrEqual(400);

    const r = await open({ otherLaneReads: reads });
    const answered = await linearProxyAnswer(depsOf(r, { otherLaneReads: reads }), askOf('comment', { ref: 'AAA-12', body: { body: 'A note.' } }));
    expect([answered.status, answered.payload]).toEqual([routed.statusCode, bodyOf(routed)]);
    expect(r.calls).toEqual([]);
    expect(r.rows()).toEqual([]);
    // A read of the same body is not a write: the lane asks only a write verb.
    const read = await linearProxyAnswer(depsOf(r, { otherLaneReads: reads }), askOf('issue', { ref: 'AAA-12' }));
    expect(read.status).toBe(200);
  });

  it('an absent service answers linear-unavailable from the entry too, and nothing calls Linear', async () => {
    const r = await open();
    for (const absent of ['rate', 'refresher', 'journal'] as const) {
      const answered = await linearProxyAnswer(depsOf(r, { [absent]: null }), askOf('issue', { ref: 'AAA-12' }));
      expect([answered.status, (answered.payload as Record<string, unknown>)['error']], absent).toEqual([503, 'linear-unavailable']);
    }
    const noPolicy = await linearProxyAnswer(depsOf(r, { policy: null }), askOf('comment', { ref: 'AAA-12', body: { body: 'A note.' } }));
    expect((noPolicy.payload as Record<string, unknown>)['error']).toBe('linear-unavailable');
    expect(r.calls).toEqual([]);
  });
});

describe('a caller with no uuid (a hand launch)', () => {
  it('a read reaches Linear with the slot\'s key and answers; it writes no journal row', async () => {
    const r = await open();
    const answered = await linearProxyAnswer(depsOf(r), askOf('issue', { ref: 'AAA-12', as: { id: HAND, uuid: null } }));
    expect(answered.status, JSON.stringify(answered.payload)).toBe(200);
    expect(r.calls.map((c) => c.op)).toEqual(['Issue']);
    expect(r.calls[0]!.authorization).toBe(WS.a.key);
    expect(r.rows()).toEqual([]);
  });

  // The Linear programme's ruling (2026-12-02): an id spelling is not launch attribution, so a write needs an attributed pair.
  // A write with no uuid is refused `hand-write-refused` before the bucket, the policy point, the journal and any call.
  const WRITES: { verb: LinearVerb; ref?: string; body: unknown }[] = [
    { verb: 'create', body: { team: 'AAA', title: 'A fixture title' } },
    { verb: 'update', ref: 'AAA-12', body: { title: 'A fixture title' } },
    { verb: 'comment', ref: 'AAA-12', body: { body: 'A note.' } },
    { verb: 'link', ref: 'AAA-12', body: BODIES.link },
  ];
  it.each(WRITES)('a $verb with no uuid answers hand-write-refused and makes no upstream call', async ({ verb, ref, body }) => {
    const asked: LinearWriteAsk[] = [];
    const r = await open();
    const take = vi.spyOn(r.fx.rate, 'take');
    const policy = async (a: LinearWriteAsk) => { asked.push(a); return { allow: true as const, decisionId: null }; };
    const answered = await linearProxyAnswer(depsOf(r, { policy }), askOf(verb, { ref, body, as: { id: HAND, uuid: null } }));
    expect([answered.status, (answered.payload as Record<string, unknown>)['error']]).toEqual([403, 'hand-write-refused']);
    expect(r.calls).toEqual([]);
    expect(r.rows()).toEqual([]);
    expect(asked).toEqual([]);
    expect(take).not.toHaveBeenCalled();
  });

  it('a fleet write journals the attributed pair and asks the policy point with it', async () => {
    const asked: LinearWriteAsk[] = [];
    const r = await open();
    const policy = async (a: LinearWriteAsk) => { asked.push(a); return { allow: true as const, decisionId: null }; };
    const pair = who();
    const answered = await linearProxyAnswer(depsOf(r, { policy }), askOf('comment', { ref: 'AAA-12', body: { body: 'A note.' }, as: pair }));
    expect(answered.status, JSON.stringify(answered.payload)).toBe(200);
    expect(r.rows()).toMatchObject([{ op: 'comment', outcome: 'ok', sessionId: pair.id, sessionUuid: pair.uuid }]);
    expect(asked.map((a) => a.actor)).toEqual([{ kind: 'session', id: pair.id, uuid: pair.uuid }]);
  });

  it('the rate service keys the session bucket by the id alone', async () => {
    const r = await open();
    const take = vi.spyOn(r.fx.rate, 'take');
    await linearProxyAnswer(depsOf(r), askOf('issue', { ref: 'AAA-12', as: { id: HAND, uuid: null } }));
    expect(take).toHaveBeenCalledWith(expect.objectContaining({ session: { id: HAND, write: false } }));
  });
});

describe('a route\'s budget starts before its attribution (spec §6.6)', () => {
  it('an attribution that took past twelve of the twenty seconds leaves no room for the second call', async () => {
    let t = 1_000_000;
    const now = (): number => t;
    rig = await proxyRig({
      via: 'direct', clock: now,
      attribute: async () => { t += LINEAR_ROUTE_BUDGET_MS - LINEAR_CALL_BUDGET_MS + 1; return { ok: true }; },
    });
    await seedSlot(rig.ccrcDir, 'a');
    const res = await rig.call('comment', { ref: 'AAA-12', body: { body: 'A note.' } });
    expect([res.statusCode, bodyOf(res)['error'], bodyOf(res)['detail']]).toEqual([503, 'timeout', 'not-sent']);
    expect(rig.calls.map((x) => x.op)).toEqual(['ResolveIssue']);
  });
});

describe('the key stays in the slot file', () => {
  it('no answer, journal row or log line carries it, for a read, a write and a refusal', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    }
    const r = await open();
    const answers = [
      await linearProxyAnswer(depsOf(r), askOf('issue', { ref: 'AAA-12', as: { id: HAND, uuid: null } })),
      await linearProxyAnswer(depsOf(r), askOf('comment', { ref: 'AAA-12', body: { body: 'A note.' } })),
      await linearProxyAnswer(depsOf(r), askOf('create', { body: { team: 'AAA', nope: 1 } })),
    ];
    const seen = JSON.stringify({ answers, rows: r.rows(), lines });
    expect(seen).not.toContain(WS.a.key);
    expect(seen).not.toContain(WS.a.key.slice(0, 16));
    // The stand-in saw it, as the one call's authorization header, so the check above is not over nothing.
    expect(r.calls.every((c) => c.authorization === WS.a.key)).toBe(true);
    expect(r.calls.length).toBeGreaterThan(0);
  });
});
