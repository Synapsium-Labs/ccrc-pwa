// The class an item raise and an ask release state (collaboration spec 2026-12-01 §4.3 to §4.5; plan
// `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` Tasks 2 and 7). The cases live in `sim/askClassSets.ts`;
// this file runs them against the module, then runs every mutant of each set and wants it killed.
import { describe, expect, it } from 'vitest';
import * as askClass from '../src/coord/askClass.js';
import { runMutants } from './sim/mutate.js';
import { ASK_CLASS_MUTANT_SETS, effectCases, mixCases, readCases, shownCases, storeCases } from './sim/askClassSets.js';

describe('readStatedClass (§4.3, §4.5)', () => {
  for (const [name, fn] of Object.entries(readCases(askClass))) it(name, fn);
});
describe('readStatedEffect (delegated rulings spec §2.3, D-9355, D-9356)', () => {
  for (const [name, fn] of Object.entries(effectCases(askClass))) it(name, fn);
});
describe('classToStore (§4.5)', () => {
  for (const [name, fn] of Object.entries(storeCases(askClass))) it(name, fn);
});
describe('askClassOf (§4.3, red case 7)', () => {
  for (const [name, fn] of Object.entries(shownCases(askClass))) it(name, fn);
});
describe('classMixOf (§4.3, D-9322)', () => {
  for (const [name, fn] of Object.entries(mixCases(askClass))) it(name, fn);
});

describe('every mutant of the deciders is killed by the cases above', () => {
  for (const [key, set] of Object.entries(ASK_CLASS_MUTANT_SETS)) {
    it(key, async () => {
      const report = await runMutants(set);
      expect(report.results.filter((r) => r.status !== 'killed').map((r) => `${r.id} ${r.status} ${r.detail}`), 'surviving mutants').toEqual([]);
      expect(report.score).toBe(1);
    }, 120_000);
  }
});
