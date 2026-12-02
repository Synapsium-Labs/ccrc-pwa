// Kit W4, Task 2 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's one L1 verdict. Its checks in order,
// each refusal answering at once: service, tool; attribution; the presented credential; the record; the digest; the kit; then the
// lane (shadow records what live would answer); last, live only, the budget. One case per word, each with every earlier check
// passing. The digest and the comparison are injected; here they are the real sha256 and a plain equality, over fixture values.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GATEWAY_SERVICES, GATEWAY_TOOLS, type GatewayWord, type LaunchRecord } from '../../shared/gateway.js';
import type { KitEntry, KitPin } from '../../shared/kit.js';
import { gatewayVerdict, type GatewayFacts, type Measured } from '../src/kit/gatewayVerdict.js';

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
