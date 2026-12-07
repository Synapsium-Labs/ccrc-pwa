// The registrable domain of a host, under the ICANN section of the public suffix list (Overlord spec §3.9 C92: a verified field
// is `corroborated` when found spans holding its literal come from two registrable domains, never across user-content
// suffixes; plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md, Task 3). Ring L1, context C5 (Coordination): pure,
// no I/O. The list is `researchSuffixes.ts`, read into a set once at module load.
//
// THE ALGORITHM IS THE LIST'S OWN. Of every rule matching the host's labels from the right, an exception rule (`!x.y`) wins
// outright and makes its own name minus its leftmost label the public suffix; otherwise the matching rule with the most labels,
// a wildcard (`*.y`) matching any one label in its place; and when none matches, the default rule `*` (the top label). The
// registrable domain is the public suffix plus one label, or null when the host is itself a public suffix.
//
// The host must already be a name in its ASCII form (the fetcher reads it from a parsed URL, whose host is). Case and one
// trailing dot are folded; anything else outside a name's letters, digits, hyphens and dots, an empty label, a single label
// and an address literal answer null.
import { addressClassOf } from './decisionModel.js';
import { RESEARCH_PUBLIC_SUFFIXES } from './researchSuffixes.js';

const RULES: ReadonlySet<string> = new Set(RESEARCH_PUBLIC_SUFFIXES);

/** The registrable domain of `host`, or null (a bare suffix, a single label, an address literal, a malformed name). */
export function registrableDomainOf(host: string): string | null {
  let h = host.toLowerCase();
  if (h.endsWith('.')) h = h.slice(0, -1);
  if (!/^[a-z0-9.-]+$/.test(h) || addressClassOf(h) !== 'unparsed') return null;
  const labels = h.split('.');
  if (labels.length < 2 || labels.some((l) => l === '')) return null;
  let suffix = 1;
  for (let i = labels.length - 1; i >= 0; i--) {
    const n = labels.length - i;
    const name = labels.slice(i).join('.');
    if (RULES.has(`!${name}`)) { suffix = n - 1; break; }
    if (RULES.has(name)) suffix = n;
    else if (n >= 2 && RULES.has(`*.${labels.slice(i + 1).join('.')}`)) suffix = n;
  }
  if (suffix >= labels.length) return null;
  return labels.slice(labels.length - suffix - 1).join('.');
}
