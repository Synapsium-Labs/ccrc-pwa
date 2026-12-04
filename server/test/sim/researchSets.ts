// The research lane's mutant sets (Overlord W2r PR 2, the guards; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md,
// Tasks 1 to 8). Each set runs the cases of `../researchCases.ts` over a mutated copy of its module. Registered in
// mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADDRESS_CLASS_CASES, SUFFIX_CASES, type AddressModule, type SuffixTrapsModule,
} from '../researchCases.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** A set over one module, named from the repository root, judged by one list of cases. */
function setOver<M>(file: string, cases: readonly { name: string; run: (m: M) => void }[],
  mutants: MutantSet<M>['mutants']): MutantSet<M> {
  return {
    modulePath: path.join(ROOT, file), mutants,
    suite: (m: M): Record<string, SuiteCase> => Object.fromEntries(cases.map((c) => [c.name, () => c.run(m)])),
  };
}

// ── Task 1: the classifier's classes (RA-ADDR) ───────────────────────────────────────────────────────────────────────────

const address = (mutants: MutantSet<AddressModule>['mutants']): MutantSet<AddressModule> =>
  setOver('server/src/coord/decisionModel.ts', ADDRESS_CLASS_CASES, mutants);

export const ADDRESS_CLASS_SET = address([
  // The plan's rows: each embedded form dropped, the shared range dropped, link-local v4 dropped, the allowlist turned over.
  { id: 'RA-ADDR-1 no mapped form', old: '  if (zeros(5) && g[5] === 0xffff) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-2 no compatible form', old: '  if (zeros(6)) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-3a no NAT64 well-known prefix', old: 'g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return \'embedded-v4\';', new: 'false) return \'embedded-v4\';' },
  { id: 'RA-ADDR-3b no NAT64 local prefix', old: '  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-4 no 6to4', old: '  if (g[0] === 0x2002) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-5 no Teredo', old: '  if (g[0] === 0x2001 && g[1] === 0) return \'embedded-v4\';\n', new: '' },
  { id: 'RA-ADDR-6 no shared range', old: '  if (a === 100 && b >= 64 && b <= 127) return \'shared\';\n', new: '' },
  { id: 'RA-ADDR-7 no link-local v4', old: '  if (a === 169 && b === 254) return \'link-local\';\n', new: '' },
  { id: 'RA-ADDR-8 an unparsed address reads global', old: "return v6 === null ? 'unparsed' : v6ClassOf(v6);", new: "return v6 === null ? 'global' : v6ClassOf(v6);" },
  // Each other range, and each edge.
  { id: 'RA-ADDR-9 no this-network', old: "  if (a === 0) return 'unspecified';\n", new: '' },
  { id: 'RA-ADDR-10 no v4 loopback', old: "  if (a === 127) return 'loopback';\n", new: '' },
  { id: 'RA-ADDR-11 no v4 private', old: "  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';\n", new: '' },
  { id: 'RA-ADDR-12 172.16/12 too wide', old: '(a === 172 && b >= 16 && b <= 31)', new: '(a === 172 && b >= 16 && b <= 32)' },
  { id: 'RA-ADDR-13 the shared range too narrow', old: 'b >= 64 && b <= 127) return \'shared\'', new: 'b >= 64 && b <= 126) return \'shared\'' },
  { id: 'RA-ADDR-14 no v4 multicast', old: "  if (a >= 224 && a <= 239) return 'multicast';\n", new: '' },
  { id: 'RA-ADDR-15 no 240/4', old: "  if (a >= 240) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-16 no 192.0.0/24 or the first documentation net', old: "  if (a === 192 && b === 0 && (c === 0 || c === 2)) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-17 no 6to4 relay net', old: "  if (a === 192 && b === 88 && c === 99) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-18 no benchmarking', old: "  if (a === 198 && (b === 18 || b === 19)) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-19 no second documentation net', old: "  if (a === 198 && b === 51 && c === 100) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-20 no third documentation net', old: "  if (a === 203 && b === 0 && c === 113) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-21 no v6 unspecified', old: "  if (zeros(8)) return 'unspecified';\n", new: '' },
  { id: 'RA-ADDR-22 no v6 loopback', old: "  if (zeros(7) && g[7] === 1) return 'loopback';\n", new: '' },
  { id: 'RA-ADDR-23 no v6 multicast', old: "  if ((g[0]! & 0xff00) === 0xff00) return 'multicast';\n", new: '' },
  { id: 'RA-ADDR-24 no unique local', old: "  if ((g[0]! & 0xfe00) === 0xfc00) return 'unique-local';\n", new: '' },
  { id: 'RA-ADDR-25 no v6 link-local', old: "  if ((g[0]! & 0xffc0) === 0xfe80) return 'link-local';\n", new: '' },
  { id: 'RA-ADDR-26 global outside 2000::/3', old: "  if ((g[0]! & 0xe000) !== 0x2000) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-27 no 2001::/23', old: "  if (g[0] === 0x2001 && g[1]! < 0x200) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-28 no v6 documentation', old: "  if (g[0] === 0x2001 && g[1] === 0xdb8) return 'reserved';\n", new: '' },
  { id: 'RA-ADDR-29 no second v6 documentation', old: "  if (g[0] === 0x3fff && g[1]! < 0x1000) return 'reserved';\n", new: '' },
]);

export const GLOBAL_UNICAST_SET = address([
  { id: 'RA-ADDR-30 a denylist of unparsed only', old: "return addressClassOf(address) === 'global';", new: "return addressClassOf(address) !== 'unparsed';" },
]);

export const ADDRESS_KEY_SET = address([
  { id: 'RA-ADDR-31 the text, not the address', old: "  return v6 === null ? null : v6.map((x) => x.toString(16)).join(':');", new: '  return v6 === null ? null : address.toLowerCase();' },
  { id: 'RA-ADDR-32 a name keyed', old: "  return v6 === null ? null : v6.map((x) => x.toString(16)).join(':');", new: "  return v6 === null ? address : v6.map((x) => x.toString(16)).join(':');" },
]);

// ── Task 2: the fetcher's refused subset (RA-SUF) ────────────────────────────────────────────────────────────────────────

export const SUFFIX_SET = setOver<SuffixTrapsModule>('shared/suffixTraps.ts', SUFFIX_CASES, [
  { id: 'RA-SUF-1 github.io refused', old: "'ngrok.app', 'trycloudflare.com',\n];", new: "'ngrok.app', 'trycloudflare.com', 'github.io',\n];" },
  { id: 'RA-SUF-2 duckdns.org not refused', old: "'ts.net', 'tailscale.net', 'duckdns.org', 'nip.io', 'sslip.io', 'ngrok.io',", new: "'ts.net', 'tailscale.net', 'nip.io', 'sslip.io', 'ngrok.io'," },
]);

const DM = 'server/src/coord/decisionModel.ts#';

export const RESEARCH_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'shared/suffixTraps.ts#FETCH_REFUSED_SUFFIXES': SUFFIX_SET as MutantSet<never>,
  [`${DM}addressClassOf`]: ADDRESS_CLASS_SET as MutantSet<never>,
  [`${DM}isGlobalUnicast`]: GLOBAL_UNICAST_SET as MutantSet<never>,
  [`${DM}addressKeyOf`]: ADDRESS_KEY_SET as MutantSet<never>,
};
