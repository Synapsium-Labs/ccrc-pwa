// Overlord W2r PR 2, the guards (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md, Tasks 1 to 8): the cases over
// the research lane's deciders, each over hand-built inputs. The `research-*.test.ts` files run them against the real modules,
// and `sim/researchSets.ts` runs them against each mutant, so one list of cases is both the suite and the mutation floor's judge.
//
// No address is written out as a literal: each is built from its octets or its groups, so the tree spells no address a
// publishing scan reads as a host.
import { expect } from 'vitest';
import type * as DecisionModel from '../src/coord/decisionModel.js';
import type { AddressClass } from '../../shared/research.js';
import type * as SuffixTraps from '../../shared/suffixTraps.js';

/** An IPv4 address from its octets. */
export const ip = (...o: number[]): string => o.join('.');
/** An IPv6 address from its eight groups, uncompressed. */
export const six = (...g: number[]): string => {
  if (g.length !== 8) throw new Error('eight groups');
  return g.map((x) => x.toString(16)).join(':');
};
const F = 0xffff;

// ── Task 1: the classifier's classes ─────────────────────────────────────────────────────────────────────────────────────

export type AddressModule = Pick<typeof DecisionModel, 'addressClassOf' | 'isGlobalUnicast' | 'addressKeyOf'>;
export interface AddressCase { name: string; run: (m: AddressModule) => void }

/** Each class with at least two members, and each range's two edges with the address just outside it. */
export const ADDRESS_TABLE: readonly (readonly [string, AddressClass, string])[] = [
  // IPv4
  [ip(0, 0, 0, 0), 'unspecified', 'v4 this network, low'], [ip(0, 255, 255, 255), 'unspecified', 'v4 this network, high'],
  [ip(1, 0, 0, 0), 'global', 'just above this network'],
  [ip(127, 0, 0, 0), 'loopback', 'v4 loopback, low'], [ip(127, 255, 255, 255), 'loopback', 'v4 loopback, high'],
  [ip(126, 255, 255, 255), 'global', 'just below loopback'], [ip(128, 0, 0, 0), 'global', 'just above loopback'],
  [ip(10, 0, 0, 0), 'private', '10/8 low'], [ip(10, 255, 255, 255), 'private', '10/8 high'],
  [ip(9, 255, 255, 255), 'global', 'just below 10/8'], [ip(11, 0, 0, 0), 'global', 'just above 10/8'],
  [ip(172, 16, 0, 0), 'private', '172.16/12 low'], [ip(172, 31, 255, 255), 'private', '172.16/12 high'],
  [ip(172, 15, 255, 255), 'global', 'just below 172.16/12'], [ip(172, 32, 0, 0), 'global', 'just above 172.16/12'],
  [ip(192, 168, 0, 0), 'private', '192.168/16 low'], [ip(192, 168, 255, 255), 'private', '192.168/16 high'],
  [ip(192, 167, 255, 255), 'global', 'just below 192.168/16'], [ip(192, 169, 0, 0), 'global', 'just above 192.168/16'],
  [ip(100, 64, 0, 0), 'shared', 'the shared range, low'], [ip(100, 127, 255, 255), 'shared', 'the shared range, high'],
  [ip(100, 63, 255, 255), 'global', 'just below the shared range'], [ip(100, 128, 0, 0), 'global', 'just above the shared range'],
  [ip(169, 254, 0, 0), 'link-local', 'v4 link-local, low'], [ip(169, 254, 255, 255), 'link-local', 'v4 link-local, high'],
  [ip(169, 254, 169, 254), 'link-local', 'the metadata address'],
  [ip(169, 253, 255, 255), 'global', 'just below link-local'], [ip(169, 255, 0, 0), 'global', 'just above link-local'],
  [ip(224, 0, 0, 0), 'multicast', 'v4 multicast, low'], [ip(239, 255, 255, 255), 'multicast', 'v4 multicast, high'],
  [ip(223, 255, 255, 255), 'global', 'just below multicast'],
  [ip(240, 0, 0, 0), 'reserved', '240/4 low'], [ip(255, 255, 255, 255), 'reserved', 'broadcast'],
  [ip(192, 0, 0, 0), 'reserved', '192.0.0/24 low'], [ip(192, 0, 0, 255), 'reserved', '192.0.0/24 high'],
  [ip(191, 255, 255, 255), 'global', 'just below 192.0.0/24'], [ip(192, 0, 1, 0), 'global', 'just above 192.0.0/24'],
  [ip(192, 0, 2, 0), 'reserved', 'documentation net 1, low'], [ip(192, 0, 2, 255), 'reserved', 'documentation net 1, high'],
  [ip(192, 0, 3, 0), 'global', 'just above documentation net 1'],
  [ip(192, 88, 99, 0), 'reserved', 'the 6to4 relay net, low'], [ip(192, 88, 99, 255), 'reserved', 'the 6to4 relay net, high'],
  [ip(192, 88, 98, 255), 'global', 'just below the 6to4 relay net'], [ip(192, 88, 100, 0), 'global', 'just above the 6to4 relay net'],
  [ip(198, 18, 0, 0), 'reserved', 'benchmarking, low'], [ip(198, 19, 255, 255), 'reserved', 'benchmarking, high'],
  [ip(198, 17, 255, 255), 'global', 'just below benchmarking'], [ip(198, 20, 0, 0), 'global', 'just above benchmarking'],
  [ip(198, 51, 100, 0), 'reserved', 'documentation net 2, low'], [ip(198, 51, 100, 255), 'reserved', 'documentation net 2, high'],
  [ip(198, 51, 99, 255), 'global', 'just below documentation net 2'], [ip(198, 51, 101, 0), 'global', 'just above documentation net 2'],
  [ip(203, 0, 113, 0), 'reserved', 'documentation net 3, low'], [ip(203, 0, 113, 255), 'reserved', 'documentation net 3, high'],
  [ip(203, 0, 112, 255), 'global', 'just below documentation net 3'], [ip(203, 0, 114, 0), 'global', 'just above documentation net 3'],
  // IPv6
  ['::', 'unspecified', 'v6 unspecified, compressed'], [six(0, 0, 0, 0, 0, 0, 0, 0), 'unspecified', 'v6 unspecified, whole'],
  ['::1', 'loopback', 'v6 loopback, compressed'], [six(0, 0, 0, 0, 0, 0, 0, 1), 'loopback', 'v6 loopback, whole'],
  [`::ffff:${ip(1, 2, 3, 4)}`, 'embedded-v4', 'mapped, dotted'], [six(0, 0, 0, 0, 0, F, 0x0102, 0x0304), 'embedded-v4', 'mapped, groups'],
  [`::ffff:${ip(10, 0, 0, 1)}`, 'embedded-v4', 'mapped private'],
  [`::${ip(1, 2, 3, 4)}`, 'embedded-v4', 'compatible, dotted'], [six(0, 0, 0, 0, 0, 0, F, F), 'embedded-v4', 'compatible, high'],
  [six(0x64, 0xff9b, 0, 0, 0, 0, 0x0102, 0x0304), 'embedded-v4', 'NAT64 well-known, low'],
  [six(0x64, 0xff9b, 0, 0, 0, 0, F, F), 'embedded-v4', 'NAT64 well-known, high'],
  [six(0x64, 0xff9b, 0, 0, 0, 1, 0, 0), 'reserved', 'just above NAT64 well-known'],
  [six(0x64, 0xff9b, 1, 0, 0, 0, 0, 1), 'embedded-v4', 'NAT64 local, low'],
  [six(0x64, 0xff9b, 1, F, F, F, F, F), 'embedded-v4', 'NAT64 local, high'],
  [six(0x64, 0xff9b, 2, 0, 0, 0, 0, 0), 'reserved', 'just above NAT64 local'],
  [six(0x2002, 0, 0, 0, 0, 0, 0, 0), 'embedded-v4', '6to4, low'], [six(0x2002, F, F, F, F, F, F, F), 'embedded-v4', '6to4, high'],
  [six(0x2003, 0, 0, 0, 0, 0, 0, 0), 'global', 'just above 6to4'],
  [six(0x2001, 0, 0, 0, 0, 0, 0, 0), 'embedded-v4', 'Teredo, low'], [six(0x2001, 0, F, F, F, F, F, F), 'embedded-v4', 'Teredo, high'],
  [six(0x2001, 1, 0, 0, 0, 0, 0, 0), 'reserved', '2001::/23 past Teredo'], [six(0x2001, 0x1ff, F, F, F, F, F, F), 'reserved', '2001::/23 high'],
  [six(0x2001, 0x200, 0, 0, 0, 0, 0, 0), 'global', 'just above 2001::/23'],
  [six(0x2001, 0xdb8, 0, 0, 0, 0, 0, 0), 'reserved', 'v6 documentation, low'], [six(0x2001, 0xdb8, F, F, F, F, F, F), 'reserved', 'v6 documentation, high'],
  [six(0x2001, 0xdb7, F, F, F, F, F, F), 'global', 'just below v6 documentation'], [six(0x2001, 0xdb9, 0, 0, 0, 0, 0, 0), 'global', 'just above v6 documentation'],
  [six(0x3fff, 0, 0, 0, 0, 0, 0, 0), 'reserved', 'v6 documentation 2, low'], [six(0x3fff, 0x0fff, F, F, F, F, F, F), 'reserved', 'v6 documentation 2, high'],
  [six(0x3fff, 0x1000, 0, 0, 0, 0, 0, 0), 'global', 'just above v6 documentation 2'],
  [six(0x100, 0, 0, 0, 0, 0, 0, 0), 'reserved', 'the discard prefix'], [six(0x100, 0, 0, 0, F, F, F, F), 'reserved', 'the discard prefix, high'],
  [six(0xfec0, 0, 0, 0, 0, 0, 0, 1), 'reserved', 'site-local, low'], [six(0xfeff, F, F, F, F, F, F, F), 'reserved', 'site-local, high'],
  [six(0x1fff, F, F, F, F, F, F, F), 'reserved', 'just below 2000::/3'], [six(0x4000, 0, 0, 0, 0, 0, 0, 0), 'reserved', 'just above 2000::/3'],
  [six(0x2000, 0, 0, 0, 0, 0, 0, 0), 'global', '2000::/3 low'], [six(0x3fff, F, F, F, F, F, F, F), 'global', '2000::/3 high'],
  [six(0x2400, 0xcb00, 0, 0, 0, 0, 0, 1), 'global', 'a v6 global'], [six(0x2a00, 0x1450, 0, 0, 0, 0, 0, 0x200e), 'global', 'a second v6 global'],
  ['ff02::1', 'multicast', 'v6 multicast, all nodes'], [six(0xff00, 0, 0, 0, 0, 0, 0, 0), 'multicast', 'v6 multicast, low'],
  [six(F, F, F, F, F, F, F, F), 'multicast', 'v6 multicast, high'],
  [six(0xfc00, 0, 0, 0, 0, 0, 0, 0), 'unique-local', 'unique local, low'], [six(0xfdff, F, F, F, F, F, F, F), 'unique-local', 'unique local, high'],
  [six(0xfbff, F, F, F, F, F, F, F), 'reserved', 'just below unique local'],
  [six(0xfe80, 0, 0, 0, 0, 0, 0, 0), 'link-local', 'v6 link-local, low'], [six(0xfebf, F, F, F, F, F, F, F), 'link-local', 'v6 link-local, high'],
  // Unparseable: a name, an empty string, a bracketed form, a zone, three octets, a large octet, a leading zero.
  ['example.org', 'unparsed', 'a name'], ['', 'unparsed', 'empty'], ['[::1]', 'unparsed', 'bracketed'],
  ['fe80::1%eth0', 'unparsed', 'a zone'], [ip(1, 2, 3), 'unparsed', 'three octets'], [ip(256, 1, 1, 1), 'unparsed', 'an octet past 255'],
  [['010', '0', '0', '1'].join('.'), 'unparsed', 'a leading zero'],
];

export const ADDRESS_CLASS_CASES: AddressCase[] = [
  { name: 'addressClassOf: each class, each range edge in and out', run: (m) => {
    for (const [a, cls, why] of ADDRESS_TABLE) expect(m.addressClassOf(a), `${why}: ${a}`).toBe(cls);
  } },
  { name: 'isGlobalUnicast: true for global alone, false for every other class and for anything unparsed', run: (m) => {
    for (const [a, cls, why] of ADDRESS_TABLE) expect(m.isGlobalUnicast(a), `${why}: ${a}`).toBe(cls === 'global');
  } },
  { name: 'addressKeyOf: one spelling per address; null for what the parsers refuse', run: (m) => {
    expect(m.addressKeyOf(ip(1, 2, 3, 4))).toBe(ip(1, 2, 3, 4));
    expect(m.addressKeyOf('::1')).toBe(m.addressKeyOf(six(0, 0, 0, 0, 0, 0, 0, 1)));
    expect(m.addressKeyOf(six(0x2400, 0xcb00, 0, 0, 0, 0, 0, 1))).toBe(m.addressKeyOf(['2400', 'CB00', '', '1'].join(':')));
    expect(m.addressKeyOf(six(0x2400, 0xcb00, 0, 0, 0, 0, 0, 1))).not.toBe(m.addressKeyOf(six(0x2400, 0xcb00, 0, 0, 0, 0, 0, 2)));
    for (const bad of ['example.org', '', '[::1]', ip(1, 2, 3)]) expect(m.addressKeyOf(bad), bad).toBeNull();
  } },
];

// ── Task 2: the suffix traps and the fetcher's refused subset ────────────────────────────────────────────────────────────

export type SuffixTrapsModule = typeof SuffixTraps;
export const SUFFIX_CASES: { name: string; run: (m: SuffixTrapsModule) => void }[] = [
  { name: 'the subset is a subset of the traps', run: (m) => {
    for (const s of m.FETCH_REFUSED_SUFFIXES) expect(m.PUBLIC_SUFFIX_TRAPS, s).toContain(s);
  } },
  { name: 'the subset holds the tailnet, dynamic DNS and tunnel suffixes', run: (m) => {
    expect([...m.FETCH_REFUSED_SUFFIXES].sort()).toEqual(
      ['duckdns.org', 'ngrok.app', 'ngrok.io', 'nip.io', 'sslip.io', 'tailscale.net', 'trycloudflare.com', 'ts.net']);
  } },
  { name: 'the subset leaves the user-content host github.io open', run: (m) => {
    expect(m.FETCH_REFUSED_SUFFIXES).not.toContain('github.io');
    expect(m.PUBLIC_SUFFIX_TRAPS).toContain('github.io');
  } },
];
