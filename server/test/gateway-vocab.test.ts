// Kit W4, Task 1 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md): the gateway's L0 vocabulary. One tool per Linear verb,
// held equal to the server's verb list (L0 imports no server code, so the gateway declares the thirteen names itself and this test
// keeps the two lists one); the launch record's one line grammar; and every gateway word in the route refusal table at its status.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CCRC_MCP_TOOL_PREFIX, CLAUDE_TOOL_NAME_MAX, GATEWAY_LINEAR_VERBS, GATEWAY_SERVICES, GATEWAY_SERVICE_PACKAGES, GATEWAY_TOOLS,
  KIT_GATEWAY_OAUTH_LANE, KIT_REMOTE_SERVICES, LAUNCH_CREDENTIAL_HEADER, isGatewayLinearVerb, isGatewayService, isGatewayServicePackage, parseLaunchRecordLine,
  passthroughToolName, type GatewayLinearVerb, type GatewayWord,
} from '../../shared/gateway.js';
import {
  LANE_ARM_CONFIRM_EXTRA, LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT, laneArmGate,
} from '../../shared/lane-arm.js';
import { KIT_GATEWAY_REFUSALS, KIT_OAUTH_REFUSALS, REFUSAL_STATUS, ROUTE_REFUSALS } from '../../shared/refusal.js';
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

  it('the service guard holds exactly the services table, and no prototype name', () => {
    for (const s of Object.keys(GATEWAY_SERVICES)) expect(isGatewayService(s), s).toBe(true);
    for (const v of ['figma', 'ccrc-linear', '__proto__', 'constructor', 'toString', '', 1, null]) expect(isGatewayService(v), String(v)).toBe(false);
  });

  it('the services table names the linear proxy and the atlassian passthrough, and the header is the one name', () => {
    expect(GATEWAY_SERVICES).toEqual({
      linear: { kind: 'proxy', package: 'ccrc-linear' },
      atlassian: {
        kind: 'passthrough', package: 'ccrc-atlassian', mcpUrl: 'https://mcp.atlassian.com/v1/mcp',
        issuer: 'https://mcp.atlassian.com', lane: 'kit-gateway-oauth',
      },
    });
    expect(GATEWAY_SERVICE_PACKAGES).toEqual(['ccrc-linear', 'ccrc-atlassian']);
    expect(isGatewayServicePackage('ccrc-atlassian')).toBe(true);
    expect(LAUNCH_CREDENTIAL_HEADER).toBe('x-ccrc-launch-credential');
  });

  it('Linear stays thirteen tools, all of the linear service, each with a verb', () => {
    expect(GATEWAY_TOOLS).toHaveLength(13);
    expect(GATEWAY_TOOLS.every((t) => t.service === 'linear' && typeof t.verb === 'string')).toBe(true);
  });

  it('every production passthrough row is https, and its url and issuer share one origin', () => {
    const rows = Object.values(GATEWAY_SERVICES).filter((s) => s.kind === 'passthrough');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      if (r.kind !== 'passthrough') continue;
      const u = new URL(r.mcpUrl);
      const i = new URL(r.issuer);
      expect(u.protocol, r.package).toBe('https:');
      expect(i.protocol, r.package).toBe('https:');
      expect(u.origin, r.package).toBe(i.origin);
    }
  });

  it('the remote services table names the host each is reached at, and which has an adapter', () => {
    expect(KIT_REMOTE_SERVICES).toEqual({
      atlassian: { host: 'mcp.atlassian.com', adapter: 'atlassian' },
      figma: { host: 'mcp.figma.com', adapter: null },
    });
  });

  it('the OAuth lane is its own name', () => {
    expect(KIT_GATEWAY_OAUTH_LANE).toBe('kit-gateway-oauth');
    expect(LANE_ARM_LANES).toContain(KIT_GATEWAY_OAUTH_LANE);
    expect(LANE_ARM_TEXT.rows[KIT_GATEWAY_OAUTH_LANE].legend).toBeTruthy();
    expect(LANE_ARM_TEXT.rows[KIT_GATEWAY_OAUTH_LANE].gate).toBeNull();
    expect(laneArmGate(KIT_GATEWAY_OAUTH_LANE)).toBeNull();
    expect(LANE_ARM_SHADOW_LOGS[KIT_GATEWAY_OAUTH_LANE]).toBeNull();
    expect(LANE_ARM_CONFIRM_EXTRA[KIT_GATEWAY_OAUTH_LANE]).toBeTruthy();
  });
});

describe('the passthrough tool name (Kit W5 Task 1)', () => {
  it('prefixes the service and keeps the remote name', () => {
    expect(passthroughToolName('atlassian', 'getJiraIssue')).toBe('atlassian_getJiraIssue');
    expect(passthroughToolName('atlassian', 'search-v2_x')).toBe('atlassian_search-v2_x');
  });

  it('is null for a name outside the grammar', () => {
    for (const n of ['get issue', 'get.issue', '', 'a/b', 'é', 'a\nb']) expect(passthroughToolName('atlassian', n), JSON.stringify(n)).toBeNull();
  });

  it('is null when the full Claude Code name would pass 64 characters, and fits at the limit', () => {
    expect(CLAUDE_TOOL_NAME_MAX).toBe(64);
    expect(CCRC_MCP_TOOL_PREFIX).toBe('mcp__plugin_ccrc_ccrc__');
    expect(passthroughToolName('atlassian', 'x'.repeat(42))).toBeNull();
    const room = CLAUDE_TOOL_NAME_MAX - CCRC_MCP_TOOL_PREFIX.length - 'atlassian_'.length;
    expect(passthroughToolName('atlassian', 'x'.repeat(room))).toBe(`atlassian_${'x'.repeat(room)}`);
    expect(passthroughToolName('atlassian', 'x'.repeat(room + 1))).toBeNull();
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
    'service-signed-out': 409, 'service-sign-in-expired': 409, 'service-unmeasured': 503, 'service-unreachable': 502,
    'service-refused': 502, 'service-answer-too-large': 502, 'service-tools-unmeasured': 503,
  };
  const WANT_OAUTH = {
    'origin-unset': 409, 'oauth-metadata-refused': 502, 'oauth-registration-unoffered': 409, 'oauth-registration-refused': 502,
    'oauth-state-unknown': 400, 'oauth-state-expired': 400, 'oauth-state-used': 400, 'oauth-state-foreign': 403, 'oauth-denied': 409,
    'oauth-exchange-refused': 502, 'oauth-busy': 409, 'kit-service-unknown': 404,
  } as const;

  it('every word is in the route refusal table at its status, declared once in KIT_GATEWAY_REFUSALS', () => {
    expect(KIT_GATEWAY_REFUSALS).toEqual(WANT);
    for (const [word, status] of Object.entries(WANT)) {
      expect(ROUTE_REFUSALS, word).toContain(word);
      expect(REFUSAL_STATUS[word as GatewayWord], word).toBe(status);
    }
  });

  it('every OAuth word is in the route refusal table at its status, declared once in KIT_OAUTH_REFUSALS', () => {
    expect(KIT_OAUTH_REFUSALS).toEqual(WANT_OAUTH);
    for (const [word, status] of Object.entries(WANT_OAUTH)) {
      expect(ROUTE_REFUSALS, word).toContain(word);
      expect((REFUSAL_STATUS as Record<string, number>)[word], word).toBe(status);
    }
  });
});
