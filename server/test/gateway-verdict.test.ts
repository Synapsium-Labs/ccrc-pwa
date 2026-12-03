// Kit W4, Task 2 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's one L1 verdict. Its checks in order,
// each refusal answering at once: service, tool; attribution; the presented credential; the record; the digest; the kit; then the
// lane (shadow records what live would answer); last, live only, the budget. One case per word, each with every earlier check
// passing. The digest and the comparison are injected; here they are the real sha256 and a plain equality, over fixture values.
// Kit W5, Task 7 adds a passthrough service's order (service, sign-in, the tool from the catalog, then the same launch checks,
// kit, hand-write, lane and budget), the tools verdict over a catalog, and the passthrough's pure helpers.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GATEWAY_SERVICES, GATEWAY_TOOLS, type GatewayWord, type LaunchRecord, type PassthroughGatewayTool } from '../../shared/gateway.js';
import { KIT_LANE_WORDS, type KitEntry, type KitPin } from '../../shared/kit.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { emptyBudgetState } from '../src/kit/gatewayBudget.js';
import {
  PASSTHROUGH_CATALOG_MAX_AGE_MS, gatewayAnswerOutcome, gatewayCallBodyOf, gatewayCallVerdict, gatewayCallerOf, gatewayLinearParts,
  gatewayPassthroughInput, gatewayToolsServices, gatewayToolsVerdict, gatewayVerdict, passthroughCatalogAwaited, passthroughCatalogDue, passthroughRefusal,
  passthroughSignInOf, type GatewayFacts, type Measured, type PassthroughToolsFacts,
} from '../src/kit/gatewayVerdict.js';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string): boolean => a === b;

/** A fixture credential, made here; its record holds only its sha256. */
const CRED = 'fixture-credential-0001';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const LINEAR: KitEntry = { name: GATEWAY_SERVICES.linear.package, version: 'builtin', builtin: false };
const OTHER: KitEntry = { name: 'pkg-a@market-a', version: '1.2.0', builtin: false };

const read = <T>(value: T): Measured<T> => ({ kind: 'read', value });
const record = (over: Partial<LaunchRecord> = {}): LaunchRecord => ({ v: 1, digest: sha(CRED), at: 1_764_633_600, entries: null, ...over });
const pin = (entries: KitEntry[]): KitPin => ({ mode: 'live', role: 'worker', digest: sha('fixture-kit'), entries, ccrcVersion: null,
  at: 1_764_633_600, record: 'ok', recordDetail: null });

/** A clean fleet call: every check passes, live, with budget. */
const fleet = (over: Partial<GatewayFacts> = {}): GatewayFacts => ({
  service: 'linear', tool: 'linear_issue',
  launch: { kind: 'fleet', id: 'lane-a-project-a', attribution: { ok: true } },
  presented: CRED, record: read(record()), pin: read(pin([CCRC, LINEAR])), lane: 'live', budget: { ok: true },
  ...over,
});
/** A clean hand call: its kit rides its record, and it has no pin. */
const hand = (over: Partial<GatewayFacts> = {}): GatewayFacts => ({
  service: 'linear', tool: 'linear_comments',
  launch: { kind: 'hand', id: 'hand-0123456789ab' },
  presented: CRED, record: read(record({ entries: [CCRC, LINEAR] })), pin: null, lane: 'live', budget: { ok: true },
  ...over,
});

const verdict = (f: GatewayFacts) => gatewayVerdict(f, sha, same);

/** Every gateway refusal the checks before the lane can answer, each with its facts (every earlier check passing). */
const REFUSING: readonly { word: GatewayWord; facts: GatewayFacts }[] = [
  { word: 'unknown-service', facts: fleet({ service: 'github' }) },
  { word: 'unknown-service', facts: fleet({ service: '__proto__' }) },
  { word: 'unknown-tool', facts: fleet({ tool: 'linear_delete' }) },
  { word: 'unknown-tool', facts: fleet({ tool: 'issue' }) },
  { word: 'launch-credential-missing', facts: fleet({ presented: null }) },
  { word: 'launch-credential-absent', facts: fleet({ record: { kind: 'absent' } }) },
  { word: 'launch-credential-unmeasured', facts: fleet({ record: { kind: 'unmeasured', detail: 'the record could not be read' } }) },
  { word: 'launch-credential-mismatch', facts: fleet({ presented: 'fixture-credential-0002' }) },
  { word: 'kit-lacks-service', facts: fleet({ pin: { kind: 'absent' } }) },
  { word: 'kit-lacks-service', facts: fleet({ pin: read(pin([CCRC, OTHER])) }) },
  { word: 'kit-unmeasured', facts: fleet({ pin: { kind: 'unmeasured', detail: 'the pin is not of its grammar' } }) },
  { word: 'kit-unmeasured', facts: fleet({ pin: null }) },
  { word: 'kit-lacks-service', facts: hand({ record: read(record({ entries: null })) }) },
  { word: 'kit-lacks-service', facts: hand({ record: read(record({ entries: [CCRC, OTHER] })) }) },
];

describe('the gateway verdict (Kit W4 Task 2)', () => {
  it('a clean fleet call and a clean hand call pass, with their tool', () => {
    expect(verdict(fleet())).toEqual({ kind: 'pass', tool: GATEWAY_TOOLS.find((t) => t.name === 'linear_issue') });
    expect(verdict(hand())).toEqual({ kind: 'pass', tool: GATEWAY_TOOLS.find((t) => t.name === 'linear_comments') });
  });

  for (const { word, facts } of REFUSING) {
    it(`refuses ${word} (${facts.launch.kind}) in live`, () => {
      expect(verdict(facts)).toEqual({ kind: 'refused', word });
    });
    it(`answers shadow would ${word} (${facts.launch.kind}) in shadow`, () => {
      expect(verdict({ ...facts, lane: 'shadow' })).toEqual({ kind: 'shadow', would: word });
    });
  }

  it("refuses a fleet launch with its attribution's own word, in either lane", () => {
    const f = fleet({ launch: { kind: 'fleet', id: 'lane-a-project-a', attribution: { ok: false, error: 'stale-uuid', detail: 'stale' } } });
    expect(verdict(f)).toEqual({ kind: 'refused', word: 'stale-uuid' });
    expect(verdict({ ...f, lane: 'shadow' })).toEqual({ kind: 'refused', word: 'stale-uuid' });
    const u = fleet({ launch: { kind: 'fleet', id: 'lane-a-project-a', attribution: { ok: false, error: 'registry-unmeasurable', detail: 'x' } } });
    expect(verdict(u)).toEqual({ kind: 'refused', word: 'registry-unmeasurable' });
  });

  it('checks the service and the tool before the attribution', () => {
    const f = fleet({ tool: 'linear_delete', launch: { kind: 'fleet', id: 'x', attribution: { ok: false, error: 'unknown-sender', detail: 'x' } } });
    expect(verdict(f)).toEqual({ kind: 'refused', word: 'unknown-tool' });
  });

  it('refuses the budget with its wait, in live only, and last', () => {
    expect(verdict(fleet({ budget: { ok: false, retryAfterS: 7 } }))).toEqual({ kind: 'refused', word: 'gateway-budget', retryAfterS: 7 });
    expect(verdict(fleet({ budget: { ok: false, retryAfterS: 7 }, lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'pass' });
    // An earlier refusal is answered before the budget.
    expect(verdict(fleet({ presented: null, budget: { ok: false, retryAfterS: 7 } }))).toEqual({ kind: 'refused', word: 'launch-credential-missing' });
  });

  it('a clean call in shadow would pass', () => {
    expect(verdict(fleet({ lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'pass' });
    expect(verdict(hand({ lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'pass' });
  });

  it('a digest that differs in one hex character refuses', () => {
    const d = sha(CRED);
    const flipped = `${d.slice(0, 20)}${d[20] === '0' ? '1' : '0'}${d.slice(21)}`;
    expect(verdict(fleet({ record: read(record({ digest: flipped })) }))).toEqual({ kind: 'refused', word: 'launch-credential-mismatch' });
  });

  it('compares through the injected comparison, never by its own equality', () => {
    let asked = 0;
    const never = (): boolean => { asked += 1; return false; };
    expect(gatewayVerdict(fleet(), sha, never)).toEqual({ kind: 'refused', word: 'launch-credential-mismatch' });
    expect(asked).toBe(1);
  });

  it('an unmeasured record never passes, in either lane, whatever else holds', () => {
    for (const lane of ['live', 'shadow'] as const) {
      for (const base of [fleet, hand]) {
        const v = verdict(base({ lane, record: { kind: 'unmeasured', detail: 'torn' } }));
        expect(v.kind === 'pass' || (v.kind === 'shadow' && v.would === 'pass'), `${lane}`).toBe(false);
      }
    }
  });

  describe("a fleet launch's pin names the service only when it composed it (review 4650 A1)", () => {
    const pinOf = (over: Partial<KitPin>): Measured<KitPin> => read({ ...pin([CCRC, LINEAR]), ...over });
    it('a shadow pin naming the service is a prediction: kit-lacks-service', () => {
      expect(verdict(fleet({ pin: pinOf({ mode: 'shadow' }) }))).toEqual({ kind: 'refused', word: 'kit-lacks-service' });
      expect(verdict(fleet({ pin: pinOf({ mode: 'shadow' }), lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'kit-lacks-service' });
    });
    it('a live pin whose record is a refusal word names nothing', () => {
      for (const record of ['kit-pin-mismatch', 'package-absent', 'ccrc-package-absent', 'route-kit-malformed'] as const) {
        expect(verdict(fleet({ pin: pinOf({ record }) })), record).toEqual({ kind: 'refused', word: 'kit-lacks-service' });
      }
    });
    it('a live pin whose record is ok or a bare lane word passes (ccd reads it as ok)', () => {
      for (const record of ['ok', ...KIT_LANE_WORDS] as const) {
        expect(verdict(fleet({ pin: pinOf({ record }) })), record).toEqual({ kind: 'pass', tool: GATEWAY_TOOLS.find((t) => t.name === 'linear_issue') });
      }
    });
    it('a lane word with a detail is no lane word: it is compared whole, as ccd does', () => {
      expect(verdict(fleet({ pin: pinOf({ record: 'home-instructions-dropped', recordDetail: 'workdir-outside-home' }) })))
        .toEqual({ kind: 'refused', word: 'kit-lacks-service' });
    });
  });

  it('a hand launch ignores any pin: its kit is its record', () => {
    expect(verdict(hand({ pin: { kind: 'absent' } }))).toEqual({ kind: 'pass', tool: GATEWAY_TOOLS.find((t) => t.name === 'linear_comments') });
  });
});

describe('a hand launch may only read (Kit W4 Task 2, the Linear programme ruling)', () => {
  const WRITES = ['linear_create', 'linear_update', 'linear_comment', 'linear_link'];
  const tool = (name: string) => GATEWAY_TOOLS.find((t) => t.name === name);

  it('the write tools are exactly create, update, comment and link', () => {
    expect(GATEWAY_TOOLS.filter((t) => t.write).map((t) => t.name).sort()).toEqual([...WRITES].sort());
  });

  for (const name of WRITES) {
    it(`refuses hand-write-refused for a hand launch asking ${name}, in live and in shadow`, () => {
      expect(verdict(hand({ tool: name }))).toEqual({ kind: 'refused', word: 'hand-write-refused' });
      expect(verdict(hand({ tool: name, lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'hand-write-refused' });
    });
    it(`passes a fleet launch asking ${name}`, () => {
      expect(verdict(fleet({ tool: name }))).toEqual({ kind: 'pass', tool: tool(name) });
    });
  }

  it("passes a hand launch's read tool, every one", () => {
    for (const t of GATEWAY_TOOLS.filter((x) => !x.write)) expect(verdict(hand({ tool: t.name })), t.name).toEqual({ kind: 'pass', tool: t });
  });

  it('answers after the credential and the kit checks, and before the budget', () => {
    expect(verdict(hand({ tool: 'linear_create', presented: null }))).toEqual({ kind: 'refused', word: 'launch-credential-missing' });
    expect(verdict(hand({ tool: 'linear_create', presented: 'fixture-credential-0002' }))).toEqual({ kind: 'refused', word: 'launch-credential-mismatch' });
    expect(verdict(hand({ tool: 'linear_create', record: read(record({ entries: [CCRC, OTHER] })) })))
      .toEqual({ kind: 'refused', word: 'kit-lacks-service' });
    expect(verdict(hand({ tool: 'linear_create', budget: { ok: false, retryAfterS: 3 } }))).toEqual({ kind: 'refused', word: 'hand-write-refused' });
  });
});

describe('the call verdict with its budget (Kit W4 Task 5)', () => {
  const { budget: _b, ...facts } = fleet();
  const T = 1_764_633_600_000;
  it('a pass spends; a refusal, a shadow call and an unknown service spend nothing', () => {
    const s0 = emptyBudgetState();
    const pass = gatewayCallVerdict(facts, s0, T, sha, same);
    expect(pass.verdict.kind).toBe('pass');
    expect(pass.budget).not.toBe(s0);
    expect(gatewayCallVerdict({ ...facts, presented: 'fixture-credential-0002' }, s0, T, sha, same).budget).toBe(s0);
    expect(gatewayCallVerdict({ ...facts, lane: 'shadow' }, s0, T, sha, same).budget).toBe(s0);
    const unknown = gatewayCallVerdict({ ...facts, service: 'github' }, s0, T, sha, same);
    expect(unknown).toEqual({ verdict: { kind: 'refused', word: 'unknown-service' }, budget: s0 });
  });
  it('the 61st pass of a launch in one minute is refused gateway-budget with its wait', () => {
    let s = emptyBudgetState();
    for (let i = 0; i < 60; i += 1) s = gatewayCallVerdict(facts, s, T, sha, same).budget;
    expect(gatewayCallVerdict(facts, s, T, sha, same).verdict).toEqual({ kind: 'refused', word: 'gateway-budget', retryAfterS: 1 });
  });
});

describe('the tools verdict (Kit W4 Task 5)', () => {
  const tools = (f: GatewayFacts) => gatewayToolsVerdict(f, sha, same);
  const linearNames = GATEWAY_TOOLS.filter((t) => t.service === 'linear').map((t) => t.name);
  it("a fleet launch whose kit names ccrc-linear is offered every Linear tool; a hand launch its read tools only", () => {
    const f = tools(fleet());
    expect(f.kind === 'tools' ? f.tools.map((t) => t.name) : f).toEqual(linearNames);
    const h = tools(hand());
    expect(h.kind === 'tools' ? h.tools.map((t) => t.name) : h).toEqual(GATEWAY_TOOLS.filter((t) => !t.write).map((t) => t.name));
  });
  it('a kit that does not name the service offers nothing; an unmeasured kit and every launch check refuse', () => {
    expect(tools(fleet({ pin: read(pin([CCRC, OTHER])) }))).toEqual({ kind: 'tools', tools: [] });
    expect(tools(fleet({ pin: { kind: 'absent' } }))).toEqual({ kind: 'tools', tools: [] });
    expect(tools(fleet({ pin: { kind: 'unmeasured', detail: 'x' } }))).toEqual({ kind: 'refused', word: 'kit-unmeasured' });
    expect(tools(fleet({ presented: null }))).toEqual({ kind: 'refused', word: 'launch-credential-missing' });
    expect(tools(fleet({ record: { kind: 'absent' } }))).toEqual({ kind: 'refused', word: 'launch-credential-absent' });
    expect(tools(fleet({ record: { kind: 'unmeasured', detail: 'x' } }))).toEqual({ kind: 'refused', word: 'launch-credential-unmeasured' });
    expect(tools(fleet({ presented: 'fixture-credential-0002' }))).toEqual({ kind: 'refused', word: 'launch-credential-mismatch' });
    expect(tools(fleet({ launch: { kind: 'fleet', id: 'x', attribution: { ok: false, error: 'stale-uuid', detail: 'x' } } })))
      .toEqual({ kind: 'refused', word: 'stale-uuid' });
  });
});

describe('the call body and the caller (Kit W4 Task 5)', () => {
  it('byUuid makes a fleet launch; a hand id with none a hand launch; anything else names its field', () => {
    expect(gatewayCallerOf({ byId: 'lane-a-project-a', byUuid: 'u-1' })).toEqual({ ok: true, caller: { kind: 'fleet', id: 'lane-a-project-a', uuid: 'u-1' } });
    expect(gatewayCallerOf({ byId: 'hand-0123456789ab' })).toEqual({ ok: true, caller: { kind: 'hand', id: 'hand-0123456789ab' } });
    expect(gatewayCallerOf({ byId: 'lane-a-project-a' })).toEqual({ ok: false, field: 'byUuid' });
    expect(gatewayCallerOf({ byId: 'hand-0123456789AB' })).toEqual({ ok: false, field: 'byUuid' });
    expect(gatewayCallerOf({ byId: 'a/b', byUuid: 'u' })).toEqual({ ok: false, field: 'byId' });
    expect(gatewayCallerOf({ byId: 'a', byUuid: 7 })).toEqual({ ok: false, field: 'byUuid' });
    expect(gatewayCallerOf([])).toEqual({ ok: false, field: 'body' });
  });
  it('reads service, tool and an object input (absent is none)', () => {
    const base = { byId: 'hand-0123456789ab', service: 'linear', tool: 'linear_issue' };
    expect(gatewayCallBodyOf(base)).toEqual({ ok: true, call: { caller: { kind: 'hand', id: 'hand-0123456789ab' }, service: 'linear', tool: 'linear_issue', input: {} } });
    expect(gatewayCallBodyOf({ ...base, input: [] })).toEqual({ ok: false, field: 'input' });
    expect(gatewayCallBodyOf({ ...base, service: 1 })).toEqual({ ok: false, field: 'service' });
    expect(gatewayCallBodyOf({ ...base, tool: null })).toEqual({ ok: false, field: 'tool' });
    expect(gatewayCallBodyOf('x')).toEqual({ ok: false, field: 'body' });
  });
});

describe("a tool's input as the proxy route reads it (Kit W4 Task 5)", () => {
  it('id is the path, the verb\'s query keys ride the query as strings, the rest is the body', () => {
    expect(gatewayLinearParts('comments', { id: 'AAA-12', workspace: 'ws-a', limit: 5 }))
      .toEqual({ params: { id: 'AAA-12' }, query: { workspace: 'ws-a', limit: '5' }, body: undefined });
    expect(gatewayLinearParts('search', { workspace: 'ws-a', team: 'AAA', limit: 5, text: 'x' }))
      .toEqual({ params: {}, query: { workspace: 'ws-a' }, body: { team: 'AAA', limit: 5, text: 'x' } });
    expect(gatewayLinearParts('comment', { id: 'AAA-12', body: 'hi' })).toEqual({ params: { id: 'AAA-12' }, query: {}, body: { body: 'hi' } });
    expect(gatewayLinearParts('workspaces', {})).toEqual({ params: {}, query: {}, body: undefined });
  });
  it('a field left over on a verb with no body is handed over as a body, so the validator refuses it; no prototype is reached', () => {
    expect(gatewayLinearParts('issue', { id: 'AAA-12', title: 'x' }).body).toEqual({ title: 'x' });
    const parts = gatewayLinearParts('comment', JSON.parse('{"id":"AAA-12","__proto__":{"polluted":1}}') as Record<string, unknown>);
    expect(Object.getPrototypeOf(parts.body)).toBe(Object.prototype);
    expect(Object.keys(parts.body as object)).toEqual(['__proto__']);
  });
});

// ─── Kit W5, Task 7: a passthrough service (Atlassian) ────────────────────────────────────────────────────────────

describe('the passthrough verdict (Kit W5 Task 7): service, sign-in, tool from the catalog, the launch, kit, hand-write, lane, budget', () => {
  const ATL: KitEntry = { name: GATEWAY_SERVICES.atlassian.package, version: 'builtin', builtin: false };
  const pt = (remoteName: string, write: boolean): PassthroughGatewayTool => ({
    service: 'atlassian', name: `atlassian_${remoteName}`, remoteName, write, description: `the ${remoteName} tool`, inputSchema: { type: 'object' },
  });
  const CATALOG = [pt('getIssue', false), pt('createIssue', true)];
  const atl = (over: Partial<GatewayFacts> = {}): GatewayFacts => fleet({
    service: 'atlassian', tool: 'atlassian_getIssue', pin: read(pin([CCRC, ATL])), signIn: read('signed-in'), catalog: read(CATALOG), ...over,
  });
  const atlHand = (over: Partial<GatewayFacts> = {}): GatewayFacts => hand({
    service: 'atlassian', tool: 'atlassian_getIssue', record: read(record({ entries: [CCRC, ATL] })), signIn: read('signed-in'), catalog: read(CATALOG), ...over,
  });
  const BAD_ID = { kind: 'fleet' as const, id: 'x', attribution: { ok: false as const, error: 'unknown-sender' as const, detail: 'x' } };

  it('a clean fleet call and a clean hand read pass with the catalog\'s tool', () => {
    expect(verdict(atl())).toEqual({ kind: 'pass', tool: CATALOG[0] });
    expect(verdict(atl({ tool: 'atlassian_createIssue' }))).toEqual({ kind: 'pass', tool: CATALOG[1] });
    expect(verdict(atlHand())).toEqual({ kind: 'pass', tool: CATALOG[0] });
  });

  const PT_REFUSING: readonly { word: GatewayWord; facts: GatewayFacts }[] = [
    { word: 'service-signed-out', facts: atl({ signIn: { kind: 'absent' } }) },
    { word: 'service-sign-in-expired', facts: atl({ signIn: read('expired') }) },
    { word: 'service-unmeasured', facts: atl({ signIn: { kind: 'unmeasured', detail: 'the row could not be read' } }) },
    { word: 'service-unmeasured', facts: atl({ signIn: undefined }) },
    { word: 'service-tools-unmeasured', facts: atl({ catalog: { kind: 'absent' } }) },
    { word: 'service-tools-unmeasured', facts: atl({ catalog: { kind: 'unmeasured', detail: 'the stored catalog is not JSON' } }) },
    { word: 'service-tools-unmeasured', facts: atl({ catalog: undefined }) },
    { word: 'unknown-tool', facts: atl({ tool: 'atlassian_deleteEverything' }) },
    { word: 'unknown-tool', facts: atl({ tool: 'linear_issue' }) },
    { word: 'launch-credential-missing', facts: atl({ presented: null }) },
    { word: 'launch-credential-absent', facts: atl({ record: { kind: 'absent' } }) },
    { word: 'launch-credential-mismatch', facts: atl({ presented: 'fixture-credential-0002' }) },
    { word: 'kit-lacks-service', facts: atl({ pin: read(pin([CCRC, LINEAR])) }) },
    { word: 'kit-unmeasured', facts: atl({ pin: { kind: 'unmeasured', detail: 'x' } }) },
    { word: 'kit-lacks-service', facts: atlHand({ record: read(record({ entries: [CCRC, LINEAR] })) }) },
    { word: 'hand-write-refused', facts: atlHand({ tool: 'atlassian_createIssue' }) },
  ];
  for (const { word, facts } of PT_REFUSING) {
    it(`refuses ${word} (${facts.launch.kind}) in live, and shadow would answer it`, () => {
      expect(verdict(facts)).toEqual({ kind: 'refused', word });
      expect(verdict({ ...facts, lane: 'shadow' })).toEqual({ kind: 'shadow', would: word });
    });
  }

  it('checks the sign-in before the tool, the tool before the launch, and the budget last', () => {
    expect(verdict(atl({ signIn: { kind: 'absent' }, catalog: { kind: 'absent' }, tool: 'atlassian_nope', launch: BAD_ID }))).toEqual({ kind: 'refused', word: 'service-signed-out' });
    expect(verdict(atl({ catalog: { kind: 'unmeasured', detail: 'x' }, launch: BAD_ID }))).toEqual({ kind: 'refused', word: 'service-tools-unmeasured' });
    expect(verdict(atl({ tool: 'atlassian_nope', presented: null }))).toEqual({ kind: 'refused', word: 'unknown-tool' });
    expect(verdict(atl({ launch: BAD_ID }))).toEqual({ kind: 'refused', word: 'unknown-sender' });
    expect(verdict(atl({ budget: { ok: false, retryAfterS: 4 } }))).toEqual({ kind: 'refused', word: 'gateway-budget', retryAfterS: 4 });
    expect(verdict(atl({ budget: { ok: false, retryAfterS: 4 }, lane: 'shadow' }))).toEqual({ kind: 'shadow', would: 'pass' });
    expect(verdict(atlHand({ tool: 'atlassian_createIssue', budget: { ok: false, retryAfterS: 4 } }))).toEqual({ kind: 'refused', word: 'hand-write-refused' });
  });

  it("Linear's order is unchanged: a Linear call reads no sign-in and no catalog", () => {
    const linear = fleet({ signIn: { kind: 'absent' }, catalog: { kind: 'unmeasured', detail: 'x' } });
    expect(verdict(linear)).toEqual({ kind: 'pass', tool: GATEWAY_TOOLS.find((t) => t.name === 'linear_issue') });
  });

  it('a passthrough pass spends the budget; a shadow call spends nothing', () => {
    const { budget: _b, ...facts } = atl();
    const s0 = emptyBudgetState();
    expect(gatewayCallVerdict(facts, s0, 1, sha, same).budget).not.toBe(s0);
    expect(gatewayCallVerdict({ ...facts, lane: 'shadow' }, s0, 1, sha, same).budget).toBe(s0);
  });

  describe('the tools verdict over a passthrough service', () => {
    const KIT_BOTH = read(pin([CCRC, ATL, LINEAR]));
    const linearNames = GATEWAY_TOOLS.map((t) => t.name);
    const facts = (over: Partial<PassthroughToolsFacts[keyof PassthroughToolsFacts] & object> = {}): PassthroughToolsFacts =>
      ({ atlassian: { signIn: read('signed-in'), catalog: read(CATALOG), ...over } });
    const names = (v: ReturnType<typeof gatewayToolsVerdict>): unknown => (v.kind === 'tools' ? v.tools.map((t) => t.name) : v);

    it("a fleet launch whose kit names both is offered Linear's tools then the catalog; a hand launch the read tools of each", () => {
      expect(names(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts()))).toEqual([...linearNames, 'atlassian_getIssue', 'atlassian_createIssue']);
      const h = hand({ record: read(record({ entries: [CCRC, ATL, LINEAR] })) });
      expect(names(gatewayToolsVerdict(h, sha, same, facts())))
        .toEqual([...GATEWAY_TOOLS.filter((t) => !t.write).map((t) => t.name), 'atlassian_getIssue']);
    });
    it('a kit that does not name the service asks no facts of it', () => {
      expect(names(gatewayToolsVerdict(fleet(), sha, same))).toEqual(linearNames);
    });
    it('signed out offers no tool of the service; expired offers the held catalog (a call is told it expired)', () => {
      expect(names(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ signIn: { kind: 'absent' } })))).toEqual(linearNames);
      expect(names(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ signIn: read('expired') }))))
        .toEqual([...linearNames, 'atlassian_getIssue', 'atlassian_createIssue']);
    });
    it("an unmeasured sign-in, no facts at all, or a catalog not held keeps Linear's measured tools and names the service (fix round 1 ruling)", () => {
      const linearOnly = (word: string) => ({ kind: 'tools', tools: GATEWAY_TOOLS, unmeasured: [{ service: 'atlassian', word }] });
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ signIn: { kind: 'unmeasured', detail: 'x' } })))
        .toEqual(linearOnly('service-unmeasured'));
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, {})).toEqual(linearOnly('service-unmeasured'));
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ catalog: { kind: 'absent' } })))
        .toEqual(linearOnly('service-tools-unmeasured'));
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ catalog: { kind: 'unmeasured', detail: 'x' } })))
        .toEqual(linearOnly('service-tools-unmeasured'));
      // An expired sign-in with no readable catalog is named by the word its call answers (review 4749 F9b).
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ signIn: read('expired'), catalog: { kind: 'absent' } })))
        .toEqual(linearOnly('service-sign-in-expired'));
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts({ signIn: read('expired'), catalog: { kind: 'unmeasured', detail: 'x' } })))
        .toEqual(linearOnly('service-sign-in-expired'));
      // A kit naming only the passthrough service: nothing measured, and the gap named, never a refusal.
      expect(gatewayToolsVerdict(fleet({ pin: read(pin([CCRC, ATL])) }), sha, same, facts({ catalog: { kind: 'absent' } })))
        .toEqual({ kind: 'tools', tools: [], unmeasured: [{ service: 'atlassian', word: 'service-tools-unmeasured' }] });
    });
    it('every service measured carries no unmeasured field; the kit and the launch checks still refuse the whole list', () => {
      expect(Object.keys(gatewayToolsVerdict(fleet({ pin: KIT_BOTH }), sha, same, facts()))).toEqual(['kind', 'tools']);
      expect(gatewayToolsVerdict(fleet({ pin: { kind: 'unmeasured', detail: 'x' } }), sha, same, {})).toEqual({ kind: 'refused', word: 'kit-unmeasured' });
      expect(gatewayToolsVerdict(fleet({ pin: KIT_BOTH, presented: null }), sha, same, {})).toEqual({ kind: 'refused', word: 'launch-credential-missing' });
    });
    it('the first step names the services the kit names, after the launch checks', () => {
      expect(gatewayToolsServices(fleet({ pin: KIT_BOTH }), sha, same)).toEqual({ kind: 'services', services: ['linear', 'atlassian'] });
      expect(gatewayToolsServices(fleet(), sha, same)).toEqual({ kind: 'services', services: ['linear'] });
      expect(gatewayToolsServices(fleet({ presented: null, pin: KIT_BOTH }), sha, same)).toEqual({ kind: 'refused', word: 'launch-credential-missing' });
      expect(gatewayToolsServices(fleet({ pin: { kind: 'unmeasured', detail: 'x' } }), sha, same)).toEqual({ kind: 'refused', word: 'kit-unmeasured' });
    });
  });

  it("the sign-in fact from the store's view: signed in and expired are read, signed out is absent, unmeasured keeps its detail", () => {
    const blank = { signedInAt: null, expiresAt: null, tools: null, dropped: 0 };
    expect(passthroughSignInOf({ state: 'signed-in', ...blank })).toEqual(read('signed-in'));
    expect(passthroughSignInOf({ state: 'expired', ...blank })).toEqual(read('expired'));
    expect(passthroughSignInOf({ state: 'signed-out', ...blank })).toEqual({ kind: 'absent' });
    expect(passthroughSignInOf({ state: 'unmeasured', detail: 'the row could not be read', ...blank })).toEqual({ kind: 'unmeasured', detail: 'the row could not be read' });
  });

  it('the tools door refreshes a catalog in live only, for a signed-in service, when it is older than 10 minutes or not held', () => {
    expect(PASSTHROUGH_CATALOG_MAX_AGE_MS).toBe(10 * 60_000);
    const T = 1_764_633_600_000;
    const old = T - PASSTHROUGH_CATALOG_MAX_AGE_MS - 1;
    expect(passthroughCatalogDue('live', read('signed-in'), old, T)).toBe(true);
    expect(passthroughCatalogDue('live', read('signed-in'), null, T)).toBe(true);
    expect(passthroughCatalogDue('live', read('signed-in'), T - PASSTHROUGH_CATALOG_MAX_AGE_MS, T)).toBe(false);
    expect(passthroughCatalogDue('shadow', read('signed-in'), old, T)).toBe(false);
    expect(passthroughCatalogDue('shadow', read('signed-in'), null, T)).toBe(false);
    expect(passthroughCatalogDue('live', read('expired'), old, T)).toBe(false);
    expect(passthroughCatalogDue('live', { kind: 'absent' }, null, T)).toBe(false);
    expect(passthroughCatalogDue('live', { kind: 'unmeasured', detail: 'x' }, null, T)).toBe(false);
  });

  it('the tools door waits for a due fetch only when no catalog is held; a held one is answered and refreshed behind it (final review I2)', () => {
    expect(passthroughCatalogAwaited(null)).toBe(true);
    expect(passthroughCatalogAwaited(0)).toBe(false);
    expect(passthroughCatalogAwaited(1_764_633_600_000)).toBe(false);
  });

  it('the input reaches the service with every key and string leaf masked by the masker handed in, at any depth (review 4749 F3)', () => {
    const shaped = `sk-${'A1b2C3d4E5f6G7h8'.repeat(3)}`;
    // A value the operator registered: no shape knows it, only the masker handed in does.
    const registered = 'fixture-registered-value-Wq3Er5';
    const mask = (t: string): string => SHAPE_ONLY_MASKER.maskText(t).split(registered).join('[MASKED]');
    const input = {
      jql: `project = A and text ~ ${shaped}`, n: 3, flag: true, none: null, deep: { list: ['plain', shaped, { [shaped]: registered }] },
      [registered]: 'a key the operator registered',
    };
    const before = JSON.stringify(input);
    const out = gatewayPassthroughInput(input, mask);
    expect(JSON.stringify(input)).toBe(before);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const text = JSON.stringify(out.input);
    expect(text).not.toContain(shaped);
    expect(text).not.toContain(registered);
    expect(out.input['n']).toBe(3);
    expect(out.input['flag']).toBe(true);
    expect(out.input['none']).toBeNull();
    expect((out.input['jql'] as string).startsWith('project = A and text ~ ')).toBe(true);
    const inner = (out.input['deep'] as { list: unknown[] }).list[2] as Record<string, unknown>;
    expect(Object.values(inner)).toEqual(['[MASKED]']);
    expect(out.input['[MASKED]']).toBe('a key the operator registered');
  });

  it('the egress profile runs after the masker handed in, on keys and leaves: a masker that masks nothing still leaves no header value or userinfo (the ruling on F3)', () => {
    const url = new URL('https://host.example.invalid/x');
    url.username = 'fixtureuser';
    url.password = 'fixturePw9';
    const seen: string[] = [];
    const out = gatewayPassthroughInput({ h: 'Authorization: Bearer fixtureHdrTok7', [url.href]: 'v' }, (t) => { seen.push(t); return t; });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const text = JSON.stringify(out.input);
    expect(text).not.toContain('fixtureHdrTok7');
    expect(text).not.toContain('fixturePw9');
    // The masker handed in saw the raw text first: the composition is that masker, then the egress profile.
    expect(seen).toContain('Authorization: Bearer fixtureHdrTok7');
  });

  it('a key named __proto__ stays an own key of the copy, and two keys that mask to the same text are refused', () => {
    const out = gatewayPassthroughInput(JSON.parse('{"__proto__": {"x": 1}}') as Record<string, unknown>, (t) => t);
    expect(out.ok).toBe(true);
    if (out.ok) expect(Object.hasOwn(out.input, '__proto__')).toBe(true);
    expect(gatewayPassthroughInput({ a: 1, b: 2 }, () => 'same')).toEqual({ ok: false });
  });

  it('an input nested too deep to walk is refused, never sent', () => {
    let deep: unknown = 'x';
    for (let i = 0; i < 200_000; i += 1) deep = [deep];
    expect(gatewayPassthroughInput({ deep }, (t) => t)).toEqual({ ok: false });
  });

  it("a remote failure as the caller is answered: the composition's word, and its detail (when it gave one) masked", () => {
    const shaped = `sk-${'Z9y8X7w6V5u4T3s2'.repeat(3)}`;
    expect(passthroughRefusal('service-sign-in-expired', undefined)).toEqual({ word: 'service-sign-in-expired' });
    const r = passthroughRefusal('service-refused', `tools/call: JSON-RPC error -32602: bad ${shaped}`);
    expect(r.word).toBe('service-refused');
    expect(r.detail).toContain('tools/call: JSON-RPC error -32602: bad ');
    expect(r.detail).not.toContain(shaped);
    expect(passthroughRefusal('service-unreachable', 'tools/call: no answer within the deadline'))
      .toEqual({ word: 'service-unreachable', detail: 'tools/call: no answer within the deadline' });
  });
});

describe('gatewayAnswerOutcome (fix round 1, review 4650 m1): what the record keeps for a call the gateway passed', () => {
  it('pass only below 400; else the entry\'s word of the grammar; else http-<status>, never free text', () => {
    expect(gatewayAnswerOutcome(200, { ok: true })).toBe('pass');
    expect(gatewayAnswerOutcome(201, null)).toBe('pass');
    expect(gatewayAnswerOutcome(400, { ok: false, error: 'bad-field' })).toBe('bad-field');
    expect(gatewayAnswerOutcome(403, { ok: false, error: 'overlord-uses-its-doors' })).toBe('overlord-uses-its-doors');
    expect(gatewayAnswerOutcome(502, { ok: false, error: 'Not A Word' })).toBe('http-502');
    expect(gatewayAnswerOutcome(500, 'text')).toBe('http-500');
    expect(gatewayAnswerOutcome(429, { error: 'x'.repeat(65) })).toBe('http-429');
  });
});
