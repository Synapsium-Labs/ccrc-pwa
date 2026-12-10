// The research fetcher's resolver (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 6):
// the one adapter of `researchPorts.ts#NameResolver`. Ring L3, context C5 (Coordination). It asks the system resolver once a
// call for every address of every family, in the order it answers, keeps no cache of its own, and answers `'failed'` for an
// error, an empty answer or a lookup past its bound: never a throw, never an empty list. The bound's timer is a local of the call.
import { lookup as dnsLookup } from 'node:dns/promises';
import type { NameResolver } from './researchPorts.js';

/** The lookup it asks, `node:dns/promises`' `lookup` unless a test names a stub. */
export type SystemLookup = (host: string, options: { all: true; verbatim: true }) => Promise<{ address: string; family: number }[]>;

/** A lookup's own bound, inside the fetch's 20 s. */
export const RESOLVE_BOUND_MS = 5_000;

export function systemResolver(o: { readonly lookup?: SystemLookup; readonly boundMs?: number } = {}): NameResolver {
  const ask = o.lookup ?? (dnsLookup as SystemLookup);
  return {
    lookup: async (host) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const bound = new Promise<'failed'>((resolve) => { timer = setTimeout(() => resolve('failed'), o.boundMs ?? RESOLVE_BOUND_MS); });
      try {
        const answer = Promise.resolve()
          .then(() => ask(host, { all: true, verbatim: true }))
          .then((rows) => (rows.length === 0 ? 'failed' as const : rows.map((r) => r.address)), () => 'failed' as const);
        return await Promise.race([answer, bound]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
