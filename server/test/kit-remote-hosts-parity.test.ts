// server/test/kit-remote-hosts-parity.test.ts
//
// Kit W5 Task 9 (open choice 9, ruled): `ccd kit-homes --all` reports a home's MCP sign-ins (`mcpSignIns`) as the hosts on ccd's
// own remote-service list, `KIT_REMOTE_HOSTS`, and no other: a home's other MCP hosts never leave the home. That list is a second
// copy of `KIT_REMOTE_SERVICES`' hosts (`shared/gateway.ts`, the server's table), because ccd cannot import TypeScript; this test
// holds the two equal, as `kit-pin-compose-parity.test.ts` holds `KIT_SERVICE_ENTRIES` equal to `GATEWAY_SERVICES`.
// Fixture HOMEs only; nothing here touches the live registry.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { KIT_REMOTE_SERVICES } from '../../shared/gateway.js';

let h: CcdHarness;
beforeAll(() => { h = makeCcdHarness('ccrc-kit-remote-hosts-parity-'); });
afterAll(() => { h.cleanup(); });

describe('ccd\'s remote-service host list (KIT_REMOTE_HOSTS)', () => {
  it('is KIT_REMOTE_SERVICES\' hosts, each once', () => {
    const ccd = h.sh('echo "$KIT_REMOTE_HOSTS"');
    const hosts = ccd.trim().split(' ');
    expect(hosts.length).toBeGreaterThan(0);
    expect(new Set(hosts).size).toBe(hosts.length);
    expect([...hosts].sort()).toEqual(Object.values(KIT_REMOTE_SERVICES).map((s) => s.host).sort());
  });

  it('is space-padded on both ends, so a whole-word match needs no edge case', () => {
    const raw = h.sh('printf "[%s]" "$KIT_REMOTE_HOSTS"');
    expect(raw).toMatch(/^\[ \S.* \]$/);
  });
});
