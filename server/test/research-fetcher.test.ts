// Overlord W2r PR 4, Task 6 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93): the fetcher adapter
// over a stub resolver, a stub child and fixture facts, and the resolver over a stub lookup. No test here resolves a real name or
// opens a socket. The adapter's cases live in `researchCases.ts`, which the mutant sets run too.
import { describe, expect, it } from 'vitest';
import * as fetcher from '../src/coord/researchFetcher.js';
import { systemResolver } from '../src/coord/researchResolver.js';
import { FETCHER_CASES, ip, six } from './researchCases.js';

describe('the research fetcher adapter (W2r PR 4, Task 6)', () => {
  for (const c of FETCHER_CASES) it(c.name, () => c.run(fetcher));
});

describe('the system resolver (W2r PR 4, Task 6)', () => {
  type Rows = { address: string; family: number }[];
  const rig = (answer: () => Promise<Rows>, boundMs = 1000) => {
    const asked: { host: string; options: unknown }[] = [];
    const r = systemResolver({ boundMs, lookup: (host, options) => { asked.push({ host, options }); return answer(); } });
    return { r, asked };
  };

  it('answers every address, asks once a call with every family, and keeps no cache', async () => {
    const [a, b] = [ip(192, 0, 2, 1), six(0x2001, 0xdb8, 0, 0, 0, 0, 0, 1)];
    const { r, asked } = rig(async () => [{ address: a, family: 4 }, { address: b, family: 6 }]);
    expect(await r.lookup('docs.example.org')).toEqual([a, b]);
    expect(await r.lookup('docs.example.org')).toEqual([a, b]);
    expect(asked).toEqual([
      { host: 'docs.example.org', options: { all: true, verbatim: true } }, { host: 'docs.example.org', options: { all: true, verbatim: true } },
    ]);
  });

  it('an empty answer, an error and a lookup past its bound are each failed, never an empty list, never a throw', async () => {
    expect(await rig(async () => []).r.lookup('a.example.org')).toBe('failed');
    expect(await rig(() => Promise.reject(new Error('ENOTFOUND'))).r.lookup('a.example.org')).toBe('failed');
    expect(await rig(() => { throw new Error('sync'); }).r.lookup('a.example.org')).toBe('failed');
    expect(await rig(() => new Promise(() => {}), 20).r.lookup('a.example.org')).toBe('failed');
  });
});
