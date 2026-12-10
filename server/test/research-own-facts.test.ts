// Overlord W2r PR 4, Task 8 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93, ruling 6): the
// server's own facts, `researchOwnOf`, over stub sources (the cases in `researchCases.ts`, which the mutant set runs too), and the
// fetcher refusing what it measured. No case resolves a real name; the one case over this server's interface list checks its
// shape and prints nothing.
import { describe, expect, it } from 'vitest';
import * as own from '../src/coord/researchOwnFacts.js';
import { researchFetcher } from '../src/coord/researchFetcher.js';
import { addressClassOf } from '../src/coord/decisionModel.js';
import { OWN_CASES, TARGET_FACTS, ip, ownRig } from './researchCases.js';

describe('researchOwnOf: what the server measures of itself (W2r PR 4, Task 8)', () => {
  for (const c of OWN_CASES) it(c.name, () => c.run(own));

  it('serverOwnNames: this server\'s host name and addresses, each one the address rule can read', () => {
    const s = own.serverOwnNames();
    expect(s.host.trim()).not.toBe('');
    expect(s.addresses.length).toBeGreaterThan(0);
    expect(s.addresses.filter((a) => addressClassOf(a) === 'unparsed')).toEqual([]);
  });

  it('the fetcher refuses the fleet box\'s address, a console name and anything while the own facts are unmeasured', async () => {
    const measured = await own.researchOwnOf(ownRig().sources);
    expect(measured).not.toBe('unmeasured');
    const fetchWith = async (o: Awaited<ReturnType<typeof own.researchOwnOf>>, url: string, address: string) => researchFetcher({
      facts: async () => ({ ...TARGET_FACTS, consoleHosts: [], own: o }),
      resolver: { lookup: async () => [address] },
      child: () => { throw new Error('no child may start'); },
    }).fetch(url);
    expect(await fetchWith(measured, 'https://docs.example.org/', ip(93, 184, 216, 51))).toEqual({ kind: 'refused', reason: 'own-address' });
    expect(await fetchWith(measured, 'https://docs.example.org/', ip(93, 184, 216, 50))).toEqual({ kind: 'refused', reason: 'own-address' });
    expect(await fetchWith(measured, 'https://api.example.net/', ip(93, 184, 216, 34))).toEqual({ kind: 'refused', reason: 'own-name' });
    expect(await fetchWith(measured, 'https://box-east/', ip(93, 184, 216, 34))).toMatchObject({ kind: 'refused' });
    expect(await fetchWith('unmeasured', 'https://docs.example.org/', ip(93, 184, 216, 34))).toEqual({ kind: 'refused', reason: 'own-unmeasured' });
  });
});
