// Kit W5, Task 1: the census home's optional `mcpSignIns` part. An older ccd sends none, and absence reads as unmeasured (never as
// "no hosts signed in"); present, it is a part state and a host list, checked strictly like every other field of a home.
import { describe, expect, it } from 'vitest';
import { readHomeCensus } from '../src/kit/homeCensus.js';
import { KIT_HOMES_CAP } from '../src/ccdargv.js';
import type { RunCcd } from '../src/coord/ports.js';
import { CENSUS_PARTS, mcpSignInsOf, signInHomesOf, type CensusHome } from '../../shared/kit.js';

const CAPS = { ccdVerbs: ['caps', KIT_HOMES_CAP] };
const ALL_READ = Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'read'])) as CensusHome['parts'];
const home = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  account: 'acct-a', state: 'read', detail: null, parts: { ...ALL_READ }, enabledPlugins: {}, installedPlugins: [],
  marketplaces: [], skills: [], agents: [], mcpServers: [], hooks: [], ...extra,
});
const run = (homes: unknown[]): RunCcd => async () => ({
  ran: true, ok: true, stdout: JSON.stringify({ v: 1, verb: 'kit-homes', ok: true, homes }), stderr: '', killed: false, signal: null,
});

describe('the census home mcpSignIns part (Kit W5 Task 1)', () => {
  it('keeps the part when present, whole', async () => {
    const part = { state: 'read', hosts: ['host-a.example', 'host-b.example'] };
    const r = await readHomeCensus(run([home({ mcpSignIns: part })]), CAPS);
    expect(r.kind).toBe('read');
    if (r.kind === 'read') expect(r.line.homes[0]!.mcpSignIns).toEqual(part);
  });

  it('accepts a home from an older ccd with no part, and reads its absence as unmeasured', async () => {
    const r = await readHomeCensus(run([home()]), CAPS);
    expect(r.kind).toBe('read');
    if (r.kind === 'read') {
      expect(r.line.homes[0]!.mcpSignIns).toBeUndefined();
      expect(mcpSignInsOf(r.line.homes[0]!)).toEqual({ state: 'unmeasured', hosts: [] });
    }
  });

  it('reads a present part as it stands', () => {
    expect(mcpSignInsOf({ mcpSignIns: { state: 'read', hosts: ['host-a.example'] } })).toEqual({ state: 'read', hosts: ['host-a.example'] });
    expect(mcpSignInsOf({ mcpSignIns: { state: 'unreadable', hosts: [] } })).toEqual({ state: 'unreadable', hosts: [] });
  });

  it.each([
    ['a part that is not an object', 'x'],
    ['an unknown state', { state: 'fine', hosts: [] }],
    ['hosts that are not a list', { state: 'read', hosts: 'host-a.example' }],
    ['a host that is not a string', { state: 'read', hosts: [1] }],
    ['no hosts field', { state: 'read' }],
  ])('refuses the whole line for %s, naming the field', async (_n, part) => {
    const r = await readHomeCensus(run([home({ mcpSignIns: part })]), CAPS);
    expect(r).toEqual({ kind: 'unreadable', detail: 'shape: acct-a field mcpSignIns' });
  });
});

describe("the Kit page's fallback line (signInHomesOf, Kit W5 Task 6)", () => {
  it('counts n of m homes signed in to the host, and every home whose part was not read as unmeasured, never as "no"', () => {
    const homes = [
      { mcpSignIns: { state: 'read' as const, hosts: ['host-a.example', 'host-b.example'] } },
      { mcpSignIns: { state: 'read' as const, hosts: ['host-b.example'] } },
      { mcpSignIns: { state: 'read' as const, hosts: [] } },
      {},
      { mcpSignIns: { state: 'absent' as const, hosts: [] } },
      { mcpSignIns: { state: 'malformed' as const, hosts: ['host-a.example'] } },
    ];
    expect(signInHomesOf(homes, 'host-a.example')).toEqual({ n: 1, m: 6, unmeasured: 3 });
    expect(signInHomesOf(homes, 'host-b.example')).toEqual({ n: 2, m: 6, unmeasured: 3 });
    expect(signInHomesOf([{}, {}], 'host-a.example')).toEqual({ n: 0, m: 2, unmeasured: 2 });
    expect(signInHomesOf([], 'host-a.example')).toEqual({ n: 0, m: 0, unmeasured: 0 });
  });
});
