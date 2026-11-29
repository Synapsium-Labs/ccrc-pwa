// The coordinator doors' deciders (Overlord W2 coordinator doors, Task 1; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-coordinator-doors.md §2 RD5 to RD11, §4 "The deciders", §9 Task 1 Step 1): the four body deciders, `counterVerdict` and
// `dependencyCycle`, over the real `server/src/coord/requestAnswers.ts`. The cases live in `requestAnswerCases.ts` and run
// against each named mutant in `sim/requestSets.ts`.
//
// The expected answers were written from the plan and its interface alone, without opening the decider (the oracle discipline).
import { describe, it } from 'vitest';
import * as deciders from '../src/coord/requestAnswers.js';
import {
  ackBodyOfCases, blockedBodyOfCases, counterVerdictCases, declineBodyOfCases, dependencyCycleCases, failedBodyOfCases,
} from './requestAnswerCases.js';

describe('ackBodyOf: the read-back\'s body, an accept or a counter (RD5, RD6)', () => {
  for (const [name, run] of Object.entries(ackBodyOfCases(deciders))) it(name, run);
});

describe('declineBodyOf: the four closed reasons, an optional duplicateOf and note (RD9)', () => {
  for (const [name, run] of Object.entries(declineBodyOfCases(deciders))) it(name, run);
});

describe('blockedBodyOf: one dependency, request:<id> or programme:<slug> (RD10)', () => {
  for (const [name, run] of Object.entries(blockedBodyOfCases(deciders))) it(name, run);
});

describe('failedBodyOf: the note the owner reports (RD5 bounds)', () => {
  for (const [name, run] of Object.entries(failedBodyOfCases(deciders))) it(name, run);
});

describe('counterVerdict: a second counter from one owner is needs-you (RD7)', () => {
  for (const [name, run] of Object.entries(counterVerdictCases(deciders))) it(name, run);
});

describe('dependencyCycle: requests and their programmes, the owner edge included (RD11)', () => {
  for (const [name, run] of Object.entries(dependencyCycleCases(deciders))) it(name, run);
});
