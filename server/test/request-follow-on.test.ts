// The follow-on deciders (Overlord W2 done tests B, Task B2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md
// §7, Tables 5 and 6, DT11): `followOnCandidates`, `followOnAdmit`, `parentMove` and `dependencyMove`, over the real module.
// The same cases run against each mutant of the decider.
import { describe, expect, it } from 'vitest';
import * as deciders from '../src/coord/requestFollowOn.js';
import { dependencyMoveCases, followOnAdmitCases, followOnCandidatesCases, parentMoveCases } from './requestFollowOnCases.js';

describe('followOnCandidates: the rows a move asks about (DT11)', () => {
  for (const [name, run] of Object.entries(followOnCandidatesCases(deciders))) it(name, run);
});

describe('followOnAdmit: the cap and the visited set', () => {
  for (const [name, run] of Object.entries(followOnAdmitCases(deciders))) it(name, run);
  it('the cap is 16 moves', () => { expect(deciders.FOLLOW_ON_CAP).toBe(16); });
});

describe('parentMove: Table 5, first match', () => {
  for (const [name, run] of Object.entries(parentMoveCases(deciders))) it(name, run);
});

describe('dependencyMove: Table 6, first match', () => {
  for (const [name, run] of Object.entries(dependencyMoveCases(deciders))) it(name, run);
});
