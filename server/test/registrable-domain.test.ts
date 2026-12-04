// Overlord W2r PR 2, Task 3 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md; spec §3.9 C92 and C93): the pinned
// ICANN section of the public suffix list, and `registrableDomainOf` over it, which `corroborated` reads (two registrable
// domains, never across user-content suffixes). The cases live in `researchCases.ts`; the provenance pins are here.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as registrable from '../src/coord/registrableDomain.js';
import { RESEARCH_PUBLIC_SUFFIXES } from '../src/coord/researchSuffixes.js';
import { REGISTRABLE_CASES } from './researchCases.js';

const SUFFIXES_TS = fileURLToPath(new URL('../src/coord/researchSuffixes.ts', import.meta.url));

describe('registrableDomainOf (C92, the ICANN section only)', () => {
  for (const c of REGISTRABLE_CASES) it(c.name, () => c.run(registrable));
});

describe('the pinned public suffix list: its provenance', () => {
  it('the header names its source, its version and the source file\'s sha256', () => {
    const head = readFileSync(SUFFIXES_TS, 'utf8').split('export const')[0]!;
    expect(head).toContain('public_suffix_list.dat');
    expect(head).toContain('20260129.1928-1');
    expect(head).toContain('f3604fee29f4a2234547ca068da1e4c6a1c480418f1c418d4b4040633be501b4');
    expect(head).toContain('===BEGIN ICANN DOMAINS===');
  });
  it('the rules are the ICANN section in file order, comments and blank lines removed, each name in its ASCII form', () => {
    expect(RESEARCH_PUBLIC_SUFFIXES.length).toBe(6930);
    expect(RESEARCH_PUBLIC_SUFFIXES[0]).toBe('ac');
    expect(RESEARCH_PUBLIC_SUFFIXES[RESEARCH_PUBLIC_SUFFIXES.length - 1]).toBe('zuerich');
    expect(createHash('sha256').update(RESEARCH_PUBLIC_SUFFIXES.join('\n')).digest('hex'))
      .toBe('362ebf0b737987890032f01fbe64ff866af951ce8fb86b5765cf3756b25fcbb7');
    for (const r of RESEARCH_PUBLIC_SUFFIXES) expect(r, r).toMatch(/^(?:!|\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*$/);
    expect(new Set(RESEARCH_PUBLIC_SUFFIXES).size).toBe(RESEARCH_PUBLIC_SUFFIXES.length);
    expect(Object.isFrozen(RESEARCH_PUBLIC_SUFFIXES)).toBe(true);
  });
  it('the private section is not in it', () => {
    for (const r of ['github.io', 'blogspot.com', 'herokuapp.com']) expect(RESEARCH_PUBLIC_SUFFIXES, r).not.toContain(r);
  });
});
