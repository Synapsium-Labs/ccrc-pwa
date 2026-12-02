// Kit W4, Task 2 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's one L1 verdict. Its checks in order,
// each refusal answering at once: service, tool; attribution; the presented credential; the record; the digest; the kit; then the
// lane (shadow records what live would answer); last, live only, the budget. One case per word, each with every earlier check
// passing. The digest and the comparison are injected; here they are the real sha256 and a plain equality, over fixture values.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GATEWAY_SERVICES, GATEWAY_TOOLS, type GatewayWord, type LaunchRecord } from '../../shared/gateway.js';
import { KIT_LANE_WORDS, type KitEntry, type KitPin } from '../../shared/kit.js';
import { emptyBudgetState } from '../src/kit/gatewayBudget.js';
import {
  gatewayAnswerOutcome, gatewayCallBodyOf, gatewayCallVerdict, gatewayCallerOf, gatewayLinearParts, gatewayToolsVerdict, gatewayVerdict,
  type GatewayFacts, type Measured,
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
