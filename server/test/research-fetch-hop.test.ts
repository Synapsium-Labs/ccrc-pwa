// Overlord W2r PR 4, Tasks 3 and 4 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93): the fetcher's
// vocabulary, and the hop decider `fetchHopVerdict` over one answer of the fetch child, run against the real module. The cases
// live in `researchCases.ts`, which the mutant sets run too.
import { describe, expect, it } from 'vitest';
import * as hop from '../src/coord/researchFetchHop.js';
import {
  FETCH_ADDRESS_REASONS, FETCH_FAIL_REASONS, FETCH_LANE_REASONS, FETCH_URL_REASONS, RESEARCH_FETCH_USER_AGENT, RESEARCH_PAGE_TYPE_SUFFIXES,
  RESEARCH_PAGE_TYPES, isResearchWord,
} from '../../shared/research.js';
import { HOP_CASES } from './researchCases.js';

describe('the fetcher\'s vocabulary (W2r PR 4, Task 3)', () => {
  it('each reason list is closed and pins its words', () => {
    expect([...FETCH_LANE_REASONS]).toEqual(['sign-in-dark']);
    expect([...FETCH_FAIL_REASONS]).toEqual([
      'resolve-failed', 'connect-failed', 'tls-failed', 'timeout', 'redirects', 'bad-redirect', 'content-type', 'child-failed',
    ]);
    expect([...RESEARCH_PAGE_TYPES]).toEqual(['text/html', 'text/plain', 'text/markdown', 'text/x-markdown', 'application/json']);
    expect([...RESEARCH_PAGE_TYPE_SUFFIXES]).toEqual(['+json']);
  });

  it('the refusal, address, lane and failure words are disjoint, and each is a research word', () => {
    const all = [...FETCH_URL_REASONS, ...FETCH_ADDRESS_REASONS, ...FETCH_LANE_REASONS, ...FETCH_FAIL_REASONS];
    expect(new Set(all).size).toBe(all.length);
    for (const w of [...FETCH_LANE_REASONS, ...FETCH_FAIL_REASONS]) expect(isResearchWord(w), w).toBe(true);
  });

  it('the user agent names the product and nothing of a deployment', () => {
    expect(RESEARCH_FETCH_USER_AGENT).toMatch(/^Overlord-research\/\d+$/u);
  });
});

describe('fetchHopVerdict (C93, at every hop; W2r PR 4, Task 4)', () => {
  for (const c of HOP_CASES) it(c.name, () => c.run(hop));
});
