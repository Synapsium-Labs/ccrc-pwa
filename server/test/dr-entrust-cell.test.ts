// The entrustment cell in `overlordMayAct` (delegated rulings spec 2026-12-02 section 2.3, Tables 2d and 2e; plan
// `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` Task 3, ENT-C-1 to ENT-C-20). The cases live once in
// `sim/mayActSets.ts#entrustCellCases`, beside the decider's oracle, and the mutation floors run them against each textual
// mutant of the decider (`MAY_ACT_SET`). This file runs them against the real module, and holds what only a test file can: the
// type cases for the facts and for the answer's fourth arm.
import { describe, expect, it } from 'vitest';
import * as mayAct from '../src/coord/overlordMayAct.js';
import type { EntrustFacts, MayActAnswer, MayActFacts } from '../src/coord/overlordMayAct.js';
import { mayActW2 } from '../src/coord/overlordMayActW2.js';
import { entrustCellCases } from './sim/mayActSets.js';

describe('the entrustment cell', () => {
  for (const [name, fn] of Object.entries(entrustCellCases(mayAct))) it(name, fn);
});

describe('the cell\'s types', () => {
  it('an entrust-refused answer carries a reason and its evidence; one without evidence, or with a free-text reason, does not compile', () => {
    const ok: MayActAnswer = {
      kind: 'entrust-refused', reason: { head: 'entrustment-ended', param: null }, evidence: { step: 'entrust-target', path: null, read: 'x' },
    };
    expect(ok.kind).toBe('entrust-refused');
    // @ts-expect-error `evidence` is required on the cell's arm as on every other.
    const noEvidence: MayActAnswer = { kind: 'entrust-refused', reason: { head: 'entrustment-ended', param: null } };
    void noEvidence;
    // @ts-expect-error The reason's head is one of the cell's own (`ENTRUST_CELL_REASON_MAP`), not free text.
    const freeText: MayActAnswer = { kind: 'entrust-refused', reason: { head: 'ruled-out', param: null }, evidence: { step: 'entrust-target', path: null, read: 'x' } };
    void freeText;
  });

  it('the entrustment fact is one of two kinds, and an open one names its state, rows, members, ladder, latches and goals subject', () => {
    const none: EntrustFacts = { kind: 'none' };
    const fields: MayActFacts['entrust'] = none;
    expect(fields.kind).toBe('none');
    // @ts-expect-error An open entrustment with no ladder does not compile: the cell's read of the ladder is never left out.
    const noLadder: EntrustFacts = { kind: 'open', id: 1, state: 'handed', row: 'unmeasured', answerRow: 'unmeasured', statedMembers: [], addedMembers: [], latches: [], goalsSubject: 'not-goals' };
    void noLadder;
    // @ts-expect-error The goals subject is one of the four words (`GOALS_SUBJECT_MAP`).
    const badSubject: EntrustFacts = { kind: 'open', id: 1, state: 'handed', row: 'unmeasured', answerRow: 'unmeasured', statedMembers: [], addedMembers: [], ladder: 'unmeasured', latches: [], goalsSubject: 'goals' };
    void badSubject;
  });

  it('the W2 wrapper takes no entrustment: its gathered object has no entrust field, and a ruling reaches the cell as entrustment-ended', () => {
    const a = mayActW2('rule-entrusted', 'pick-option', { programme: { id: 7, incarnation: 1 }, startedBy: 'operator' },
      { caller: 'attributed', isolation: { kind: 'measured', word: 'separate-user', cause: 'other-user' }, request: { kind: 'none' },
        effectCeiling: { pass: true }, cell: 'allow', naturalKey: 'k', generation: 1 }, 1);
    expect(a.kind).toBe('entrust-refused');
    if (a.kind === 'entrust-refused') expect(a.reason).toEqual({ head: 'entrustment-ended', param: null });
  });
});
