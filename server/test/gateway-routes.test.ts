// Kit W4, Task 5 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the credential gateway's two doors
// (`server/src/kit/gatewayRoutes.ts`). End to end over `buildServer` (the Linear proxy rig's: a fixture HOME, the fixture registry,
// a Linear stand-in, the real `linearProxyAnswer`), and over the doors registered alone with a spy for the Linear entry where a
// case counts its calls. Fixture values only: the credential below is made here and is no real one; its record holds its sha256.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { GATEWAY_TOOLS, LAUNCH_CREDENTIAL_HEADER, type GatewayWord } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { KIT_GATEWAY_LANE } from '../../shared/lane-arm.js';
import { KIT_GATEWAY_REFUSALS, REFUSAL_STATUS } from '../../shared/refusal.js';
import { SecretMasker } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { localIO, type FleetIO, type MeasuredRead } from '../src/io.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { GATEWAY_RECORD_SIZE, GatewayShadowRing, registerGatewayRoutes, type GatewayDeps } from '../src/kit/gatewayRoutes.js';
import type { LinearProxyAnswer, LinearProxyAsk } from '../src/linear/proxyRoutes.js';
import type { Deps } from '../src/server.js';
import { PROXY_TOKEN, SESSION, issueNode, proxyRig, seedSlot, type ProxyRig, type Responder } from './linearProxyRig.js';
import { boundReads } from './otherLanesFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const sha = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
/** A fixture credential, distinctive so a leak is found by a plain search; never one a real launch was given. */
const CRED = 'fixture-launch-cred-QzX7Wv3Kp9Lm';
const CRED_DIGEST = sha(CRED);
const WRONG = 'fixture-launch-cred-other-0000';
const HAND = 'hand-0123456789ab';
const UUID = `u-${SESSION}`;

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const LINEAR: KitEntry = { name: 'ccrc-linear', version: 'builtin', builtin: false };
const entriesText = (entries: readonly KitEntry[]): string => entries.map((e) => `${e.name}=${e.version}`).join(',');
const pinLine = (entries: readonly KitEntry[]): string =>
  `v=1 mode=live role=worker digest=${kitDigestOf(entries)} entries=${entriesText(entries)} ccrc=- at=1764633600 record=ok\n`;
const recordLine = (digest = CRED_DIGEST, entries?: readonly KitEntry[]): string =>
  `v=1 digest=${digest} at=1764633600${entries === undefined ? '' : ` entries=${entriesText(entries)}`}\n`;

const READ_TOOLS = GATEWAY_TOOLS.filter((t) => !t.write).map((t) => t.name);
const WRITE_TOOLS = GATEWAY_TOOLS.filter((t) => t.write).map((t) => t.name);

afterAll(removeTmpFixtures);

// ─── The server rig: `buildServer` over the proxy rig ─────────────────────────────────────────────────────────────

interface GwRig {
  r: ProxyRig;
  coord: CoordStore;
  reg: string;
  call: (body: Record<string, unknown>, o?: { cred?: string | null; token?: string | null }) => Promise<LightMyRequestResponse>;
  tools: (body: Record<string, unknown>, o?: { cred?: string | null }) => Promise<LightMyRequestResponse>;
  fleetRecord: (line: string) => void;
  fleetPin: (line: string) => void;
  handRecord: (line: string) => void;
}
let rigs: GwRig[] = [];
afterEach(async () => {
  for (const g of rigs) { await g.r.close(); g.coord.db.close(); }
  rigs = [];
  vi.restoreAllMocks();
});

async function gwRig(o: { live?: boolean; respond?: Responder; over?: Partial<Deps> } = {}): Promise<GwRig> {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-gateway-coord-'), '.ccrc', 'coord.db')));
  if (o.live === true) coord.setLaneArm(KIT_GATEWAY_LANE, 'live', 1);
  const r = await proxyRig({ respond: o.respond, over: { coord, ...(o.over ?? {}) } });
  await seedSlot(r.ccrcDir, 'a');
  const reg = path.join(r.home, '.cc-sessions');
  const put = (file: string, line: string): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, line); };
  const g: GwRig = {
    r, coord, reg,
    call: (body, c = {}) => r.app.inject({
      method: 'POST', url: '/api/gateway/call',
      headers: {
        ...(c.token === null ? {} : { 'x-ccrc-mail-token': c.token ?? PROXY_TOKEN }),
        ...(c.cred === null ? {} : { [LAUNCH_CREDENTIAL_HEADER]: c.cred ?? CRED }),
      },
      payload: body,
    }),
    tools: (body, c = {}) => r.app.inject({
      method: 'POST', url: '/api/gateway/tools',
      headers: { 'x-ccrc-mail-token': PROXY_TOKEN, ...(c.cred === null ? {} : { [LAUNCH_CREDENTIAL_HEADER]: c.cred ?? CRED }) },
      payload: body,
    }),
    fleetRecord: (line) => put(path.join(reg, `${SESSION}.launchcred`), line),
    fleetPin: (line) => put(path.join(reg, `${SESSION}.kitpin`), line),
    handRecord: (line) => put(path.join(reg, 'kit', 'run', `${HAND}.launchcred`), line),
  };
  rigs.push(g);
  return g;
}

/** A rig whose fleet launch (the seeded session) and hand launch both hold a good record and a kit naming ccrc-linear. */
async function goodRig(o: Parameters<typeof gwRig>[0] = {}): Promise<GwRig> {
  const g = await gwRig(o);
  g.fleetRecord(recordLine());
  g.fleetPin(pinLine([CCRC, LINEAR]));
  g.handRecord(recordLine(CRED_DIGEST, [CCRC, LINEAR]));
  return g;
}

const fleetBody = (tool: string, input: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ byId: SESSION, byUuid: UUID, service: 'linear', tool, input });
const handBody = (tool: string, input: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ byId: HAND, service: 'linear', tool, input });
const json = (res: LightMyRequestResponse): Record<string, any> => res.json() as Record<string, any>;
const expectWord = (res: LightMyRequestResponse, word: string): void => {
  expect({ status: res.statusCode, error: json(res)['error'] }, res.body).toEqual({ status: REFUSAL_STATUS[word as GatewayWord], error: word });
};

describe('each refusal word, end to end, with its status', () => {
  it('the service and tool words, decided before the credential (a call that presents none is still told the service is unknown)', async () => {
    const g = await goodRig({ live: true });
    expectWord(await g.call({ ...fleetBody('linear_issue'), service: 'jira' }, { cred: null }), 'unknown-service');
    expectWord(await g.call(fleetBody('linear_delete'), { cred: null }), 'unknown-tool');
    expectWord(await g.call({ ...fleetBody('linear_issue'), service: 'jira' }), 'unknown-service');
    expectWord(await g.call(fleetBody('linear_delete')), 'unknown-tool');
    expect(KIT_GATEWAY_REFUSALS['unknown-service']).toBe(404);
    expect(g.r.calls).toEqual([]);
  });

  it('the credential words: missing, absent, unmeasured (a torn record), mismatch', async () => {
    const g = await gwRig({ live: true });
    g.fleetPin(pinLine([CCRC, LINEAR]));
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' }), { cred: null }), 'launch-credential-missing');
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'launch-credential-absent');
    g.fleetRecord(`v=1 digest=${CRED_DIGEST.slice(0, 20)}`);
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'launch-credential-unmeasured');
    g.fleetRecord(recordLine());
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' }), { cred: WRONG }), 'launch-credential-mismatch');
    expect(g.r.calls).toEqual([]);
  });

  it('the kit words: a pin that does not name ccrc-linear, no pin, a malformed pin, a hand record with no entries', async () => {
    const g = await gwRig({ live: true });
    g.fleetRecord(recordLine());
    g.fleetPin(pinLine([CCRC]));
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'kit-lacks-service');
    g.fleetPin('v=1 mode=live\n');
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'kit-unmeasured');
    g.handRecord(recordLine());
    expectWord(await g.call(handBody('linear_issue', { id: 'AAA-12' })), 'kit-lacks-service');
    expect(g.r.calls).toEqual([]);
    // No pin at all: a rig whose fleet launch has its record and never had a pin written.
    const bare = await gwRig({ live: true });
    bare.fleetRecord(recordLine());
    expectWord(await bare.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'kit-lacks-service');
    expect(bare.r.calls).toEqual([]);
  });

  it('a fleet pin names the service only when it composed it: a shadow pin and a live pin with a refusal record are kit-lacks-service (review 4650 A1)', async () => {
    const g = await gwRig({ live: true });
    g.fleetRecord(recordLine());
    const entries = entriesText([CCRC, LINEAR]);
    const pin = (mode: string, record: string): string =>
      `v=1 mode=${mode} role=worker digest=${kitDigestOf([CCRC, LINEAR])} entries=${entries} ccrc=- at=1764633600 record=${record}\n`;
    g.fleetPin(pin('shadow', 'ok'));
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'kit-lacks-service');
    g.fleetPin(pin('live', 'kit-pin-mismatch'));
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'kit-lacks-service');
    expect(g.r.calls).toEqual([]);
    g.fleetPin(pin('live', 'launch-credential-unwritten'));   // a lane word: ccd reads it as ok
    expect((await g.call(fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(200);
  });

  it('hand-write-refused for every write tool of a hand launch, with no Linear call', async () => {
    const g = await goodRig({ live: true });
    for (const tool of WRITE_TOOLS) expectWord(await g.call(handBody(tool, { id: 'AAA-12', body: 'x' })), 'hand-write-refused');
    expect(g.r.calls).toEqual([]);
    expect(g.r.rows()).toEqual([]);
  });

  it('gateway-budget with retry-after: the 61st pass of one launch in a minute', async () => {
    const g = await goodRig({ live: true });
    for (let i = 0; i < 60; i += 1) expect((await g.call(fleetBody('linear_workspaces'))).statusCode).toBe(200);
    const res = await g.call(fleetBody('linear_workspaces'));
    expectWord(res, 'gateway-budget');
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });

  it('gateway-shadow with would, in the default lane (shadow): the clean call would pass, a mismatch would be refused', async () => {
    const g = await goodRig();
    const clean = await g.call(fleetBody('linear_issue', { id: 'AAA-12' }));
    expectWord(clean, 'gateway-shadow');
    expect(json(clean)['would']).toBe('pass');
    const bad = await g.call(fleetBody('linear_issue', { id: 'AAA-12' }), { cred: WRONG });
    expect(json(bad)).toMatchObject({ error: 'gateway-shadow', would: 'launch-credential-mismatch' });
  });

  it("a fleet launch the registry does not vouch for answers the attribution's own word, in either lane", async () => {
    for (const live of [true, false]) {
      const g = await goodRig({ live });
      const res = await g.call({ ...fleetBody('linear_issue', { id: 'AAA-12' }), byUuid: 'u-someone-else' });
      expect({ status: res.statusCode, error: json(res)['error'] }).toEqual({ status: REFUSAL_STATUS['stale-uuid'], error: 'stale-uuid' });
      expect(typeof json(res)['detail']).toBe('string');
      expect(g.r.calls).toEqual([]);
    }
  });

  it('a body out of its grammar is bad-request naming the field', async () => {
    const g = await goodRig({ live: true });
    expect(json(await g.call({ byId: SESSION, service: 'linear', tool: 'linear_issue' }))).toMatchObject({ error: 'bad-request', detail: 'byUuid' });
    expect(json(await g.call({ ...handBody('linear_issue'), input: [1] }))).toMatchObject({ error: 'bad-request', detail: 'input' });
  });
});

describe('a live pass reaches the Linear stand-in through the real proxy entry', () => {
  it('a fleet launch reads an issue and writes a comment, journalled under its attributed pair', async () => {
    const g = await goodRig({ live: true });
    const read = await g.call(fleetBody('linear_issue', { id: 'AAA-12' }));
    expect(read.statusCode, read.body).toBe(200);
    expect(json(read)).toMatchObject({ ok: true });
    expect(g.r.calls.map((c) => c.op)).toContain('Issue');
    const write = await g.call(fleetBody('linear_comment', { id: 'AAA-12', body: 'A fixture comment' }));
    expect(write.statusCode, write.body).toBe(200);
    expect(g.r.calls.map((c) => c.op)).toContain('CommentCreate');
    expect(g.r.rows().map((row) => [row['sessionId'], row['sessionUuid']])).toEqual([[SESSION, UUID]]);
  });

  it("a hand launch's read passes on its credential alone (no registry row) and reaches the stand-in", async () => {
    const g = await goodRig({ live: true });
    const res = await g.call(handBody('linear_comments', { id: 'AAA-12', limit: 5 }));
    expect(res.statusCode, res.body).toBe(200);
    expect(g.r.calls.map((c) => c.op)).toContain('Comments');
    expect(g.r.rows()).toEqual([]);
  });

  it("the input reaches the proxy's validator: a field out of its grammar is the proxy's own refusal", async () => {
    const g = await goodRig({ live: true });
    const res = await g.call(fleetBody('linear_issue', { id: 'not an id' }));
    expect(json(res)['error']).toBe('bad-field');
    expect(g.r.calls).toEqual([]);
  });
});

describe('Review Focus 1: the record replaced between two calls', () => {
  it('the second call with the old credential refuses launch-credential-mismatch; the new one passes', async () => {
    const g = await goodRig({ live: true });
    expect((await g.call(fleetBody('linear_workspaces'))).statusCode).toBe(200);
    const NEXT = 'fixture-launch-cred-relaunch-0001';
    g.fleetRecord(recordLine(sha(NEXT)));
    expectWord(await g.call(fleetBody('linear_workspaces')), 'launch-credential-mismatch');
    expect((await g.call(fleetBody('linear_workspaces'), { cred: NEXT })).statusCode).toBe(200);
  });
});

describe('Review Focus 3: a Linear answer holding a secret is masked by the one answer hook', () => {
  it("an issue description carrying a secret the masker knows comes back masked", async () => {
    const SECRET = 'Zq7'.repeat(12);
    const mdb = openCoordDb(path.join(mkTmp('ccrc-gateway-mask-'), '.ccrc', 'coord.db'));
    const masker = new SecretMasker({ db: mdb, token: () => PROXY_TOKEN, log: () => {} });
    try {
      expect(masker.ingestSecret('lane-a', SECRET)).toBe('masked');
      const respond: Responder = (c) => (c.op === 'Issue'
        ? { body: { data: { issue: issueNode('AAA-12', { description: `the pasted key ${SECRET} is here` }) } } } : null);
      const g = await goodRig({ live: true, respond, over: { masker } });
      const res = await g.call(fleetBody('linear_issue', { id: 'AAA-12' }));
      expect(res.statusCode, res.body).toBe(200);
      expect(res.body).toContain('the pasted key');
      expect(res.body).not.toContain(SECRET);
    } finally { mdb.close(); }
  });
});

describe('Review Focus 4: the fleet box unreadable', () => {
  const failing: FleetIO = {
    ...localIO,
    readFileMeasured: async (): Promise<MeasuredRead> => ({ ok: false, reason: 'unreadable' }),
    readFile: async () => null,
    readdirMeasured: async () => ({ ok: false, reason: 'unreadable' }),
    readdir: async () => null,
  };

  it('a hand launch refuses launch-credential-unmeasured, with no Linear call', async () => {
    const g = await goodRig({ live: true, over: { io: failing } });
    expectWord(await g.call(handBody('linear_issue', { id: 'AAA-12' })), 'launch-credential-unmeasured');
    expect(g.r.calls).toEqual([]);
  });

  it("a fleet launch's attribution, read first, cannot be measured either: registry-unmeasurable, no Linear call", async () => {
    const g = await goodRig({ live: true, over: { io: failing } });
    const res = await g.call(fleetBody('linear_issue', { id: 'AAA-12' }));
    expect(json(res)['error']).toBe('registry-unmeasurable');
    expect(g.r.calls).toEqual([]);
  });

  it('the record read alone failing: launch-credential-unmeasured, no Linear call', async () => {
    const io: FleetIO = { ...localIO, readFileMeasured: async (p, t, s) => (p.endsWith('.launchcred') ? { ok: false, reason: 'unreadable' } : localIO.readFileMeasured(p, t, s)) };
    const g = await goodRig({ live: true, over: { io } });
    expectWord(await g.call(fleetBody('linear_issue', { id: 'AAA-12' })), 'launch-credential-unmeasured');
    expect(g.r.calls).toEqual([]);
  });
});

describe('shadow records and calls nothing', () => {
  it('never calls the stand-in, and each verdict is in the ring that GET /api/kit answers', async () => {
    const g = await goodRig();
    await g.call(fleetBody('linear_issue', { id: 'AAA-12' }));
    await g.call(fleetBody('linear_comment', { id: 'AAA-12', body: 'x' }), { cred: WRONG });
    await g.call(handBody('linear_create', { team: 'AAA', title: 'x' }));
    expect(g.r.calls).toEqual([]);
    expect(g.r.rows()).toEqual([]);
    const kit = await g.r.app.inject({ method: 'GET', url: '/api/kit' });
    expect(kit.statusCode, kit.body).toBe(200);
    const gw = json(kit)['gateway'];
    expect(gw.counts).toEqual({ live: {}, shadow: { pass: 1, 'launch-credential-mismatch': 1, 'hand-write-refused': 1 } });
    expect(gw.last.map((x: { outcome: string; lane: string }) => [x.outcome, x.lane])).toEqual([
      ['hand-write-refused', 'shadow'], ['launch-credential-mismatch', 'shadow'], ['pass', 'shadow']]);
    expect(gw.last[2]).toMatchObject({ launch: { kind: 'fleet', id: SESSION }, service: 'linear', tool: 'linear_issue' });
  });
});

describe('a tokenless call reads no body', () => {
  it('a tokenless POST with a body that is not JSON answers the token refusal, not a parse error', async () => {
    const g = await goodRig({ live: true });
    for (const url of ['/api/gateway/call', '/api/gateway/tools']) {
      const tokenless = await g.r.app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json' }, payload: '{not json' });
      expect({ status: tokenless.statusCode, error: json(tokenless)['error'] }).toEqual({ status: 401, error: 'unauthenticated' });
      const wrong = await g.r.app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json', 'x-ccrc-mail-token': 'f'.repeat(64) }, payload: '{not json' });
      expect({ status: wrong.statusCode, error: json(wrong)['error'] }).toEqual({ status: 401, error: 'unauthenticated' });
      // With the token, the same body is read, and refused as a body.
      const withToken = await g.r.app.inject({ method: 'POST', url, headers: { 'content-type': 'application/json', 'x-ccrc-mail-token': PROXY_TOKEN }, payload: '{not json' });
      expect(json(withToken)).toMatchObject({ error: 'bad-request', detail: 'body' });
    }
  });
});

describe('the credential never leaks', () => {
  it('across a pass, a write, a mismatch, a missing record and a shadow call: no answer, log line, ring row or journal row holds it', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) {
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    }
    const answers: string[] = [];
    const live = await goodRig({ live: true });
    answers.push((await live.call(fleetBody('linear_issue', { id: 'AAA-12' }))).body);
    answers.push((await live.call(fleetBody('linear_comment', { id: 'AAA-12', body: 'A fixture comment' }))).body);
    answers.push((await live.call(fleetBody('linear_issue', { id: 'AAA-12' }), { cred: `${CRED}-not` })).body);
    answers.push((await live.call(handBody('linear_issue', { id: 'AAA-12' }), { cred: CRED })).body);
    answers.push((await live.tools({ byId: SESSION, byUuid: UUID }, { cred: `${CRED}-not` })).body);
    const missing = await gwRig({ live: true });
    answers.push((await missing.call(fleetBody('linear_issue', { id: 'AAA-12' }))).body);
    const shadow = await goodRig();
    answers.push((await shadow.call(fleetBody('linear_issue', { id: 'AAA-12' }))).body);
    answers.push((await shadow.call(fleetBody('linear_issue', { id: 'AAA-12' }), { cred: `${CRED}-not` })).body);
    for (const g of [live, missing, shadow]) {
      answers.push((await g.r.app.inject({ method: 'GET', url: '/api/kit' })).body);
      answers.push(JSON.stringify(g.r.rows()));
    }
    expect(live.r.rows().length).toBe(1);   // the write was journalled, and the scan below read it
    const all = [...answers, ...lines].join('\n');
    expect(all).not.toContain(CRED);
    expect(all).not.toContain(CRED_DIGEST);
    // Three whole servers in one case: about 1.3 s on an idle box, past the suite's 20 s twice in loaded batch runs.
  }, 60_000);
});

describe('the tools door', () => {
  it("lists the Linear tools for a launch whose kit names ccrc-linear (a hand launch its read tools), none otherwise", async () => {
    const g = await goodRig();
    const fleet = await g.tools({ byId: SESSION, byUuid: UUID });
    expect(fleet.statusCode, fleet.body).toBe(200);
    expect(json(fleet)['tools'].map((t: { name: string }) => t.name)).toEqual(GATEWAY_TOOLS.map((t) => t.name));
    expect(json(await g.tools({ byId: HAND }))['tools'].map((t: { name: string }) => t.name)).toEqual(READ_TOOLS);
    g.fleetPin(pinLine([CCRC]));
    expect(json(await g.tools({ byId: SESSION, byUuid: UUID }))).toEqual({ ok: true, tools: [] });
  });

  it('refuses with the same words as a call: no credential, a wrong one, an unmeasured kit, a stale identity', async () => {
    const g = await goodRig();
    expectWord(await g.tools({ byId: SESSION, byUuid: UUID }, { cred: null }), 'launch-credential-missing');
    expectWord(await g.tools({ byId: SESSION, byUuid: UUID }, { cred: WRONG }), 'launch-credential-mismatch');
    g.fleetPin('v=1 mode=live\n');
    expectWord(await g.tools({ byId: SESSION, byUuid: UUID }), 'kit-unmeasured');
    expect(json(await g.tools({ byId: SESSION, byUuid: 'u-someone-else' }))['error']).toBe('stale-uuid');
  });
});

describe("the Overlord's body: a Linear write through the gateway is refused as through the proxy", () => {
  // The other-lanes census classes the call door by this: the gateway hands the entry the caller's id, and the entry's one
  // `refuseOtherLane` refuses the designated session a write before any call (H10). A read of the same caller still passes.
  it('the designated session writes nothing through the call door, and reads through it', async () => {
    const g = await goodRig({ live: true });
    vi.spyOn(g.coord, 'designationRead').mockReturnValue(boundReads(SESSION).designation());
    const write = await g.call(fleetBody('linear_comment', { id: 'AAA-12', body: 'A note.' }));
    expect({ status: write.statusCode, error: json(write)['error'] }, write.body).toEqual({ status: 403, error: 'overlord-uses-its-doors' });
    expect(g.r.calls).toEqual([]);
    expect(g.r.rows()).toEqual([]);
    expect((await g.call(fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(200);
  });
});

// ─── The doors alone, with a spy for the Linear entry ─────────────────────────────────────────────────────────────

interface Direct { app: FastifyInstance; linear: ReturnType<typeof vi.fn>; files: Map<string, MeasuredRead>; ring: GatewayShadowRing }
const REG = '/fixture-home/.cc-sessions';
const HAND_PATH = path.join(REG, 'kit', 'run', `${HAND}.launchcred`);
const FLEET_PATH = path.join(REG, `${SESSION}.launchcred`);
const PIN_PATH = path.join(REG, `${SESSION}.kitpin`);
let directs: FastifyInstance[] = [];
afterEach(async () => { for (const a of directs) await a.close(); directs = []; });

async function direct(o: { lane?: 'live' | 'shadow' } = {}): Promise<Direct> {
  const app = Fastify({ logger: false });
  const files = new Map<string, MeasuredRead>();
  const linear = vi.fn(async (_ask: LinearProxyAsk): Promise<LinearProxyAnswer> => ({ status: 200, payload: { ok: true }, headers: {} }));
  const deps: GatewayDeps = {
    mailToken: () => PROXY_TOKEN,
    attribute: async (id, uuid) => (uuid === `u-${id}` ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'stale' }),
    io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } },
    registryDir: REG, lane: () => o.lane ?? 'live', linear, now: () => 1_764_633_600_000,
  };
  const { ring } = registerGatewayRoutes(app, deps);
  await app.ready();
  directs.push(app);
  return { app, linear, files, ring };
}
const send = (d: Pick<Direct, 'app'>, body: Record<string, unknown>, cred: string | null = CRED): Promise<LightMyRequestResponse> => d.app.inject({
  method: 'POST', url: '/api/gateway/call',
  headers: { 'x-ccrc-mail-token': PROXY_TOKEN, ...(cred === null ? {} : { [LAUNCH_CREDENTIAL_HEADER]: cred }) }, payload: body,
});

describe("the Linear programme's conditions: a hand launch reaches the entry only through a verified launch", () => {
  it("(a) a hand launch's read reaches the Linear entry only after the credential and kit checks pass", async () => {
    const d = await direct();
    const read = handBody('linear_issue', { id: 'AAA-12' });
    expectWord(await send(d, read, null), 'launch-credential-missing');
    expectWord(await send(d, read), 'launch-credential-absent');
    d.files.set(HAND_PATH, { ok: true, content: recordLine(CRED_DIGEST, [CCRC, LINEAR]) });
    expectWord(await send(d, read, WRONG), 'launch-credential-mismatch');
    d.files.set(HAND_PATH, { ok: true, content: recordLine(CRED_DIGEST, [CCRC]) });
    expectWord(await send(d, read), 'kit-lacks-service');
    expect(d.linear).not.toHaveBeenCalled();
    d.files.set(HAND_PATH, { ok: true, content: recordLine(CRED_DIGEST, [CCRC, LINEAR]) });
    expect((await send(d, read)).statusCode).toBe(200);
    expect(d.linear).toHaveBeenCalledTimes(1);
    expect(d.linear.mock.calls[0]![0]).toEqual({ verb: 'issue', who: { id: HAND, uuid: null }, params: { id: 'AAA-12' }, query: {}, body: undefined });
  });

  it("(b) a hand launch's write (create, update, comment, link) answers hand-write-refused and never calls the Linear entry", async () => {
    const d = await direct();
    d.files.set(HAND_PATH, { ok: true, content: recordLine(CRED_DIGEST, [CCRC, LINEAR]) });
    for (const tool of ['linear_create', 'linear_update', 'linear_comment', 'linear_link']) {
      expectWord(await send(d, handBody(tool, { id: 'AAA-12', team: 'AAA', title: 'x', body: 'x', url: 'https://github.com/example-org/example-repo/pull/1' })), 'hand-write-refused');
    }
    expect(d.linear).not.toHaveBeenCalled();
  });

  it('a fleet pass hands the entry its attributed pair', async () => {
    const d = await direct();
    d.files.set(FLEET_PATH, { ok: true, content: recordLine() });
    d.files.set(PIN_PATH, { ok: true, content: pinLine([CCRC, LINEAR]) });
    expect((await send(d, fleetBody('linear_comment', { id: 'AAA-12', body: 'x' }))).statusCode).toBe(200);
    expect(d.linear.mock.calls[0]![0]).toMatchObject({ verb: 'comment', who: { id: SESSION, uuid: UUID }, params: { id: 'AAA-12' }, body: { body: 'x' } });
  });
});

describe('fix round 1 (review 4650 m1, m2): a live call is recorded by what the Linear entry answered', () => {
  const ready = async (): Promise<Direct> => {
    const d = await direct();
    d.files.set(FLEET_PATH, { ok: true, content: recordLine() });
    d.files.set(PIN_PATH, { ok: true, content: pinLine([CCRC, LINEAR]) });
    return d;
  };

  it('an ok answer is recorded pass; an entry refusal is recorded under its own word, never as pass', async () => {
    const d = await ready();
    expect((await send(d, fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(200);
    d.linear.mockResolvedValueOnce({ status: 503, payload: { ok: false, error: 'linear-unavailable' }, headers: {} });
    expect((await send(d, fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(503);
    d.linear.mockResolvedValueOnce({ status: 502, payload: { ok: false, error: 'Free Text That Is No Word' }, headers: {} });
    expect((await send(d, fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(502);
    const v = d.ring.view();
    expect(v.last.map((r) => r.outcome)).toEqual(['http-502', 'linear-unavailable', 'pass']);
    expect(v.counts).toEqual({ live: { pass: 1, 'linear-unavailable': 1, 'http-502': 1 }, shadow: {} });
  });

  it('an entry that throws is recorded internal, and answers internal', async () => {
    const d = await ready();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    d.linear.mockRejectedValueOnce(new Error('fixture failure'));
    expect(json(await send(d, fleetBody('linear_issue', { id: 'AAA-12' })))['error']).toBe('internal');
    expect(d.ring.view().counts.live).toEqual({ internal: 1 });
  });

  it('through the real proxy entry: a field out of its grammar is recorded bad-field in live, not pass', async () => {
    const g = await goodRig({ live: true });
    expect(json(await g.call(fleetBody('linear_issue', { id: 'not an id' })))['error']).toBe('bad-field');
    const gw = json(await g.r.app.inject({ method: 'GET', url: '/api/kit' }))['gateway'];
    expect(gw.counts).toEqual({ live: { 'bad-field': 1 }, shadow: {} });
  });

  it('the lanes are counted apart: shadow would-pass and live pass never share a count', () => {
    const ring = new GatewayShadowRing(() => 1);
    const row = { at: 1, launch: { kind: 'hand' as const, id: HAND }, service: 'linear', tool: 'linear_issue', outcome: 'pass' };
    ring.record({ ...row, lane: 'shadow' });
    ring.record({ ...row, lane: 'shadow' });
    ring.record({ ...row, lane: 'live' });
    expect(ring.view().counts).toEqual({ live: { pass: 1 }, shadow: { pass: 2 } });
  });
});

describe('review 4650 m9: a credential header sent twice', () => {
  it('reads as one joined value no record matches: launch-credential-mismatch, fail-closed, no Linear call', async () => {
    const d = await direct();
    d.files.set(HAND_PATH, { ok: true, content: recordLine(CRED_DIGEST, [CCRC, LINEAR]) });
    const res = await d.app.inject({
      method: 'POST', url: '/api/gateway/call',
      headers: { 'x-ccrc-mail-token': PROXY_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: [CRED, CRED] }, payload: handBody('linear_issue', { id: 'AAA-12' }),
    });
    expectWord(res, 'launch-credential-mismatch');
    expect(d.linear).not.toHaveBeenCalled();
  });
});

describe('a call the gateway refused charges no budget', () => {
  it('61 refused calls (kit-lacks-service), then a good call of the same launch still passes', async () => {
    const d = await direct();
    d.files.set(FLEET_PATH, { ok: true, content: recordLine() });
    d.files.set(PIN_PATH, { ok: true, content: pinLine([CCRC]) });
    for (let i = 0; i < 61; i += 1) expectWord(await send(d, fleetBody('linear_workspaces')), 'kit-lacks-service');
    d.files.set(PIN_PATH, { ok: true, content: pinLine([CCRC, LINEAR]) });
    expect((await send(d, fleetBody('linear_workspaces'))).statusCode).toBe(200);
    expect(d.linear).toHaveBeenCalledTimes(1);
  });

  it('nor does a call in shadow: 61 shadow calls, then the lane live, and a good call passes', async () => {
    let lane: 'live' | 'shadow' = 'shadow';
    const app = Fastify({ logger: false });
    const files = new Map<string, MeasuredRead>([[FLEET_PATH, { ok: true, content: recordLine() }], [PIN_PATH, { ok: true, content: pinLine([CCRC, LINEAR]) }]]);
    const linear = vi.fn(async (): Promise<LinearProxyAnswer> => ({ status: 200, payload: { ok: true }, headers: {} }));
    registerGatewayRoutes(app, {
      mailToken: () => PROXY_TOKEN, attribute: async () => ({ ok: true }), io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } },
      registryDir: REG, lane: () => lane, linear, now: () => 1_764_633_600_000,
    });
    directs.push(app);
    for (let i = 0; i < 61; i += 1) expectWord(await send({ app }, fleetBody('linear_workspaces')), 'gateway-shadow');
    lane = 'live';
    expect((await send({ app }, fleetBody('linear_workspaces'))).statusCode).toBe(200);
  });
});

describe('the record (GatewayShadowRing)', () => {
  it('keeps the newest verdicts, newest first, up to its size, and counts every one since its first record', () => {
    let wall = 7;
    const ring = new GatewayShadowRing(() => wall);
    for (let i = 0; i < GATEWAY_RECORD_SIZE + 5; i += 1) {
      if (i === 1) wall = 99;   // read once, at the first record: a later clock moves nothing
      ring.record({ at: i, launch: { kind: 'hand', id: HAND }, service: 'linear', tool: 'linear_issue', lane: 'shadow', outcome: i % 2 === 0 ? 'pass' : 'kit-lacks-service' });
    }
    const v = ring.view();
    expect(v.last).toHaveLength(GATEWAY_RECORD_SIZE);
    expect(v.last[0]!.at).toBe(GATEWAY_RECORD_SIZE + 4);
    expect(v.counts).toEqual({ live: {}, shadow: { pass: 103, 'kit-lacks-service': 102 } });
    expect(v.since).toBe(7);
  });

  it("keeps each service's last failed live catalog fetch apart (catalogFailed, review 4749 F9b): absent until one fails, gone once one succeeds", () => {
    const ring = new GatewayShadowRing(() => 1);
    expect(Object.keys(ring.view())).toEqual(['counts', 'last', 'since']);
    ring.noteCatalog('atlassian', { word: 'service-refused', at: 10 });
    ring.noteCatalog('atlassian', { word: 'service-unreachable', at: 20 });
    ring.noteCatalog('svc-b', { word: 'service-refused', at: 30 });
    expect(ring.view().catalogFailed).toEqual({ atlassian: { word: 'service-unreachable', at: 20 }, 'svc-b': { word: 'service-refused', at: 30 } });
    ring.noteCatalog('atlassian', null);
    expect(ring.view().catalogFailed).toEqual({ 'svc-b': { word: 'service-refused', at: 30 } });
    ring.noteCatalog('svc-b', null);
    expect(ring.view().catalogFailed).toBeUndefined();
    // The view is a copy: changing it changes nothing the ring holds.
    ring.noteCatalog('atlassian', { word: 'service-refused', at: 40 });
    (ring.view().catalogFailed as Record<string, { word: string }>)['atlassian']!.word = 'changed';
    expect(ring.view().catalogFailed).toEqual({ atlassian: { word: 'service-refused', at: 40 } });
  });

  it('registering the doors reads no clock: a server is built before every rig hands it one', async () => {
    // CI's fast run on the first push measured it: ten server shards red, every rig with no `deps.time` failing in buildServer
    // at the ring's construction. The clock is read at the first record or view, as every other route reads it at a request.
    const app = Fastify({ logger: false });
    const now = vi.fn((): number => { throw new Error('the clock was read at registration'); });
    const { ring } = registerGatewayRoutes(app, {
      mailToken: () => PROXY_TOKEN, attribute: async () => ({ ok: true }), io: { readFileMeasured: async () => ({ ok: false, reason: 'absent' }) },
      registryDir: REG, lane: () => 'shadow', linear: vi.fn(), now,
    });
    directs.push(app);
    await app.ready();
    expect(now).not.toHaveBeenCalled();
    now.mockReturnValue(42);
    expect(ring.view().since).toBe(42);
  });

  it('Kit W5 Task 7: each Shadow lanes row keeps its own record; a server with no passthrough wiring reads the service as unmeasured, in shadow', async () => {
    const app = Fastify({ logger: false });
    const files = new Map<string, MeasuredRead>([[FLEET_PATH, { ok: true, content: recordLine() }], [PIN_PATH, { ok: true, content: pinLine([CCRC, LINEAR]) }]]);
    const lane = vi.fn((): 'live' | 'shadow' => 'live');
    const { ring, oauthRing } = registerGatewayRoutes(app, {
      mailToken: () => PROXY_TOKEN, attribute: async () => ({ ok: true }), io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } },
      registryDir: REG, lane, linear: vi.fn(async (): Promise<LinearProxyAnswer> => ({ status: 200, payload: { ok: true }, headers: {} })), now: () => 5,
    });
    directs.push(app);
    expect((await send({ app }, fleetBody('linear_issue', { id: 'AAA-12' }))).statusCode).toBe(200);
    expect(lane).toHaveBeenCalledTimes(1);
    const pt = await send({ app }, { ...fleetBody('atlassian_getIssue'), service: 'atlassian' });
    expectWord(pt, 'gateway-shadow');
    expect(json(pt)['would']).toBe('service-unmeasured');
    // The Linear row is never read for a passthrough call.
    expect(lane).toHaveBeenCalledTimes(1);
    expect(ring.view().last.map((r) => [r.service, r.outcome])).toEqual([['linear', 'pass']]);
    expect(oauthRing.view().last.map((r) => [r.service, r.tool, r.lane, r.outcome])).toEqual([['atlassian', '', 'shadow', 'service-unmeasured']]);
  });

  it('keeps no caller free text: an unknown service or tool is recorded as empty', async () => {
    const d = await direct();
    await send(d, { ...handBody('linear_issue'), service: 'free-text-service' });
    await send(d, handBody('free-text-tool'));
    expect(d.ring.view().last.map((r) => [r.service, r.tool, r.outcome])).toEqual([['linear', '', 'unknown-tool'], ['', '', 'unknown-service']]);
  });
});
