// The research fetcher's own facts (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 8,
// ruling 6): what the server measures of itself, so a fetch never reaches the server, its fleet box or its own exposure. Ring L3,
// context C5 (Coordination): it reads each source through a port and keeps every distinction it receives; it decides nothing
// (`researchFetchTarget.ts#fetchHostVerdict` and `#fetchTargetVerdict` refuse what it measures).
//
// The addresses: every interface address of this server, every interface address the fleet box's agent reported, and every
// address the console's origin host and relying-party name resolve to. The names: the console's origin host and relying-party
// name, this server's host name and the fleet box's host name. ANY SOURCE THAT FAILS MAKES THE WHOLE ANSWER `unmeasured`, which
// refuses every fetch: a dropped source would leave a partial list that looks complete.
//
// Built here, composed by PR 5 with the fetcher (D-9479). This server's interface list is read here, and the fleet box's by its
// agent (`agent/src/server.ts#readBoxNames`): legitimately two readers, one on each host and in each process.
import { hostname, networkInterfaces } from 'node:os';
import type { ResearchOwn } from './researchFetchTarget.js';
import type { NameResolver } from './researchPorts.js';
import { consoleHostsOf, type FleetBoxNames } from './researchFacts.js';

export interface ResearchOwnSources {
  /** This server's host name and every interface address it has. May throw. */
  readonly server: () => { readonly host: string; readonly addresses: readonly string[] };
  /** The fleet box's names (`researchFacts.ts#fleetBoxNamesOf`). */
  readonly fleetBox: () => FleetBoxNames;
  /** The console's origin (a URL) and relying-party name; either absent on a server never exposed. */
  readonly console: () => { readonly origin: string | null; readonly rpId: string | null };
  /** The resolver the fetcher uses, asked once a console name. */
  readonly resolver: NameResolver;
}

/** This server's host name and interface addresses, as the platform lists them (an IPv6 address without its zone). */
export function serverOwnNames(): { host: string; addresses: string[] } {
  const addresses = Object.values(networkInterfaces()).flatMap((list) => (list ?? []).map((i) => i.address));
  return { host: hostname(), addresses: [...new Set(addresses)] };
}

/** The server's own addresses and names, measured now (see the header). Never throws. */
export async function researchOwnOf(s: ResearchOwnSources): Promise<ResearchOwn | 'unmeasured'> {
  try {
    const server = s.server();
    const box = s.fleetBox();
    if (box === 'unmeasured') return 'unmeasured';
    const consoleHosts = consoleHostsOf(s.console());
    if (consoleHosts === 'unmeasured') return 'unmeasured';
    const resolved: string[] = [];
    for (const name of consoleHosts) {
      const answer = await s.resolver.lookup(name);
      if (answer === 'failed') return 'unmeasured';
      resolved.push(...answer);
    }
    const addresses = [...server.addresses, ...(box === 'none' ? [] : box.addresses), ...resolved];
    const names = [...consoleHosts, server.host, ...(box === 'none' ? [] : [box.host])].filter((n) => n.trim() !== '');
    return { addresses: [...new Set(addresses)], names: [...new Set(names)] };
  } catch {
    return 'unmeasured';
  }
}
