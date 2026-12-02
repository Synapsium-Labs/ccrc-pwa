// Kit W4, Task 1 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's L0 vocabulary. One tool per Linear verb,
// held equal to the server's verb list (L0 imports no server code, so the gateway declares the thirteen names itself and this test
// keeps the two lists one); the launch record's one line grammar; and every gateway word in the route refusal table at its status.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  GATEWAY_LINEAR_VERBS, GATEWAY_SERVICES, GATEWAY_TOOLS, LAUNCH_CREDENTIAL_HEADER, isGatewayLinearVerb, parseLaunchRecordLine,
  type GatewayLinearVerb, type GatewayWord,
} from '../../shared/gateway.js';
import { KIT_GATEWAY_REFUSALS, REFUSAL_STATUS, ROUTE_REFUSALS } from '../../shared/refusal.js';
import { LINEAR_OPS, LINEAR_VERBS, type LinearVerb } from '../src/linear/ops.js';
import { LINEAR_PROXY_ROUTES } from '../src/linear/proxyRoutes.js';

// Compile-time: the gateway's verb names and the server's are the same set, both ways.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const verbsAreOne: Same<GatewayLinearVerb, LinearVerb> = true;

/** A fixture digest, made here: the sha256 of a fixture string. Nothing real. */
const DIGEST = createHash('sha256').update('fixture-launch-credential').digest('hex');
const sorted = (xs: readonly string[]): string[] => [...xs].sort();

describe('the gateway tools (Kit W4 Task 1)', () => {
  it('the gateway names exactly the server verb list, the operation table and the proxy routes', () => {
    expect(verbsAreOne).toBe(true);
    expect(sorted(Object.keys(GATEWAY_LINEAR_VERBS))).toEqual(sorted(LINEAR_VERBS));
    expect(sorted(Object.keys(GATEWAY_LINEAR_VERBS))).toEqual(sorted(Object.keys(LINEAR_OPS)));
    expect(sorted(Object.keys(GATEWAY_LINEAR_VERBS))).toEqual(sorted(Object.keys(LINEAR_PROXY_ROUTES)));
  });

  it('every Linear verb has exactly one tool, named linear_<verb>, of the linear service', () => {
    for (const verb of LINEAR_VERBS) {
      const tools = GATEWAY_TOOLS.filter((t) => t.verb === verb);
      expect(tools, verb).toHaveLength(1);
      expect(tools[0]).toMatchObject({ service: 'linear', name: `linear_${verb}` });
    }
    expect(GATEWAY_TOOLS).toHaveLength(LINEAR_VERBS.length);
    expect(new Set(GATEWAY_TOOLS.map((t) => t.name)).size).toBe(GATEWAY_TOOLS.length);
  });

  it("a tool writes exactly when its verb's row is of the write class (create, update, comment, link)", () => {
    for (const t of GATEWAY_TOOLS) expect(t.write, t.name).toBe(LINEAR_OPS[t.verb].class === 'write');
    expect(GATEWAY_TOOLS.filter((t) => t.write).map((t) => t.verb).sort()).toEqual(['comment', 'create', 'link', 'update']);
  });

  it("a tool's input names exactly what the proxy route reads: the path id, the declared query keys, the body fields", () => {
    for (const t of GATEWAY_TOOLS) {
      const row = LINEAR_OPS[t.verb];
      const want = [...(row.ref ? ['id'] : []), ...row.query, ...(row.body ?? [])];
      const schema = t.inputSchema as { type: string; properties: Record<string, unknown>; required?: string[]; additionalProperties: boolean };
      expect(schema.type, t.name).toBe('object');
      expect(schema.additionalProperties, t.name).toBe(false);
      expect(sorted(Object.keys(schema.properties)), t.name).toEqual(sorted(want));
      for (const r of schema.required ?? []) expect(want, `${t.name} requires ${r}`).toContain(r);
      if (row.ref) expect(schema.required, t.name).toContain('id');
    }
  });

  it('the verb guard holds exactly the table, and no prototype name', () => {
    for (const v of LINEAR_VERBS) expect(isGatewayLinearVerb(v), v).toBe(true);
    for (const v of ['delete', 'linear_issue', '__proto__', 'constructor', 'toString', '', 1, null]) expect(isGatewayLinearVerb(v), String(v)).toBe(false);
  });

  it('the services table names the linear package, and the header is the one name', () => {
    expect(GATEWAY_SERVICES).toEqual({ linear: { package: 'ccrc-linear' } });
    expect(LAUNCH_CREDENTIAL_HEADER).toBe('x-ccrc-launch-credential');
  });
});

describe('the launch record line (Kit W4 Task 1)', () => {
  it('reads a fleet line, with no entries, and a trailing newline', () => {
    expect(parseLaunchRecordLine(`v=1 digest=${DIGEST} at=1764633600`)).toEqual({ v: 1, digest: DIGEST, at: 1764633600, entries: null });
    expect(parseLaunchRecordLine(`v=1 digest=${DIGEST} at=1764633600\n`)).toEqual({ v: 1, digest: DIGEST, at: 1764633600, entries: null });
  });

  it("reads a hand line, its entries in the pin's grammar", () => {
    const r = parseLaunchRecordLine(`v=1 digest=${DIGEST} at=7 entries=ccrc=builtin,ccrc-linear=builtin,pkg-a@market-a=1.2.0`);
    expect(r).toEqual({ v: 1, digest: DIGEST, at: 7, entries: [
      { name: 'ccrc', version: 'builtin', builtin: true },
      { name: 'ccrc-linear', version: 'builtin', builtin: false },
      { name: 'pkg-a@market-a', version: '1.2.0', builtin: false },
    ] });
  });

  it('refuses a short digest, an uppercase digest, a trailing field, a missing at, a second digest and an empty line', () => {
    const bad = [
      `v=1 digest=${DIGEST.slice(1)} at=1`,
      `v=1 digest=${DIGEST.toUpperCase()} at=1`,
      `v=1 digest=${DIGEST} at=1 extra=1`,
      `v=1 digest=${DIGEST} at=1 entries=ccrc=builtin extra=1`,
      `v=1 digest=${DIGEST}`,
      `v=1 digest=${DIGEST} digest=${DIGEST} at=1`,
      '',
      '\n',
    ];
    for (const line of bad) expect(parseLaunchRecordLine(line), JSON.stringify(line)).toBeNull();
  });

  it('refuses another version, a long at, padding, two newlines and entries outside the grammar', () => {
    const bad = [
      `v=2 digest=${DIGEST} at=1`,
      `v=1 digest=${DIGEST} at=1234567890123`,
      ` v=1 digest=${DIGEST} at=1`,
      `v=1 digest=${DIGEST} at=1 `,
      `v=1 digest=${DIGEST} at=1\n\n`,
      `v=1 digest=${DIGEST} at=1 entries=`,
      `v=1 digest=${DIGEST} at=1 entries=pkg-a@market-a=1.2.0`,               // no ccrc=builtin
      `v=1 digest=${DIGEST} at=1 entries=pkg-a@market-a=1.2.0,ccrc=builtin`,  // not sorted
      `v=1 digest=${DIGEST} at=1 entries=ccrc=builtin,ccrc=builtin`,           // a duplicate
      `v=1 digest=${DIGEST} at=1 entries=ccrc=builtin,..=1`,                   // a name out of its class
      `v=1 digest=${DIGEST} at=1 entries=ccrc=builtin,pkg-a`,                  // no version
    ];
    for (const line of bad) expect(parseLaunchRecordLine(line), JSON.stringify(line)).toBeNull();
  });
});

describe('the gateway words (Kit W4 Task 1)', () => {
  const WANT: Readonly<Record<GatewayWord, number>> = {
    'unknown-service': 404, 'unknown-tool': 404, 'launch-credential-missing': 401, 'launch-credential-absent': 403,
    'launch-credential-mismatch': 403, 'launch-credential-unmeasured': 503, 'kit-lacks-service': 403, 'kit-unmeasured': 503,
    'hand-write-refused': 403, 'gateway-budget': 429, 'gateway-shadow': 409,
  };

  it('every word is in the route refusal table at its status, declared once in KIT_GATEWAY_REFUSALS', () => {
    expect(KIT_GATEWAY_REFUSALS).toEqual(WANT);
    for (const [word, status] of Object.entries(WANT)) {
      expect(ROUTE_REFUSALS, word).toContain(word);
      expect(REFUSAL_STATUS[word as GatewayWord], word).toBe(status);
    }
  });
});
