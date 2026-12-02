// Kit W4, Task 2 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md, open choice 8): the gateway's own budget, pure token
// buckets of 60 calls a minute per launch and 600 per service. The state is passed in and a new one returned; the input is never
// changed; a refusal says how long to wait, in whole seconds, at least one.
import { describe, expect, it } from 'vitest';
import {
  GATEWAY_BUDGET_PER_LAUNCH, GATEWAY_BUDGET_PER_SERVICE, budgetAfter, emptyBudgetState, gatewayBudgetTake, type BudgetState, type BudgetVerdict,
} from '../src/kit/gatewayBudget.js';

const T0 = 1_764_633_600_000;
const key = (launch: string) => ({ launch, service: 'linear' as const });

/** Takes `n` calls for one launch at one instant, threading the state; answers the verdicts and the last state. */
const takeN = (state: BudgetState, launch: string, n: number, now: number): { verdicts: BudgetVerdict[]; state: BudgetState } => {
  const verdicts: BudgetVerdict[] = [];
  let s = state;
  for (let i = 0; i < n; i += 1) {
    const r = gatewayBudgetTake(s, key(launch), now);
    verdicts.push(r.verdict);
    s = r.next;
  }
  return { verdicts, state: s };
};

const expectWait = (v: BudgetVerdict): number => {
  expect(v.ok).toBe(false);
  if (v.ok) throw new Error('unreachable');
  expect(Number.isInteger(v.retryAfterS)).toBe(true);
  expect(v.retryAfterS).toBeGreaterThanOrEqual(1);
  return v.retryAfterS;
};

describe('the gateway budget (Kit W4 Task 2)', () => {
  it('the figures are 60 a minute per launch and 600 per service', () => {
    expect(GATEWAY_BUDGET_PER_LAUNCH).toBe(60);
    expect(GATEWAY_BUDGET_PER_SERVICE).toBe(600);
  });

  it('refuses the 61st call of one launch in a minute, with a wait of at least one second', () => {
    const { verdicts } = takeN(emptyBudgetState(), 'lane-a-project-a', 61, T0);
    expect(verdicts.slice(0, 60).every((v) => v.ok)).toBe(true);
    expectWait(verdicts[60]!);
  });

  it('refuses the 601st call of the service across ten launches, even for a launch with calls of its own left', () => {
    let s = emptyBudgetState();
    for (let k = 0; k < 10; k += 1) {
      const r = takeN(s, `launch-${k}`, 60, T0 + k);
      expect(r.verdicts.every((v) => v.ok), `launch-${k}`).toBe(true);
      s = r.state;
    }
    // A fresh launch, whose own bucket is full: only the service's can refuse it.
    expectWait(gatewayBudgetTake(s, key('launch-fresh'), T0 + 10).verdict);
  });

  it('a refused call takes nothing: the service is not charged for a launch over its own budget', () => {
    let s = takeN(emptyBudgetState(), 'launch-a', 60, T0).state;
    for (let i = 0; i < 100; i += 1) {
      const r = gatewayBudgetTake(s, key('launch-a'), T0);
      expect(r.verdict.ok).toBe(false);
      s = r.next;
    }
    // 60 taken from the service, so another 540 across fresh launches pass.
    for (let k = 0; k < 9; k += 1) {
      const r = takeN(s, `launch-${k}`, 60, T0);
      expect(r.verdicts.every((v) => v.ok), `launch-${k}`).toBe(true);
      s = r.state;
    }
    expectWait(gatewayBudgetTake(s, key('launch-z'), T0).verdict);
  });

  it('refills with time: after the wait it names, the next call passes', () => {
    const { verdicts, state } = takeN(emptyBudgetState(), 'launch-a', 61, T0);
    const wait = expectWait(verdicts[60]!);
    expect(gatewayBudgetTake(state, key('launch-a'), T0 + wait * 1000).verdict).toEqual({ ok: true });
    // A full minute refills the whole bucket.
    const later = takeN(state, 'launch-a', 60, T0 + 60_000);
    expect(later.verdicts.every((v) => v.ok)).toBe(true);
  });

  it('never changes the state it is given, and a clock that goes back refills nothing', () => {
    const s0 = takeN(emptyBudgetState(), 'launch-a', 60, T0).state;
    const frozen = JSON.stringify(s0);
    const r = gatewayBudgetTake(s0, key('launch-a'), T0 - 3_600_000);
    expect(JSON.stringify(s0)).toBe(frozen);
    expectWait(r.verdict);
  });

  it('forgets a launch whose bucket has refilled whole, so the state does not grow with every launch ever seen', () => {
    let s = emptyBudgetState();
    for (let k = 0; k < 50; k += 1) s = gatewayBudgetTake(s, key(`launch-${k}`), T0).next;
    expect(Object.keys(s.launches)).toHaveLength(50);
    s = gatewayBudgetTake(s, key('launch-late'), T0 + 61_000).next;
    expect(Object.keys(s.launches)).toEqual(['launch-late']);
  });
});

describe('budgetAfter: only a pass spends (Kit W4 Task 5)', () => {
  it('keeps the taken state on a pass and the state before it on any other verdict', () => {
    const before = emptyBudgetState();
    const { next } = gatewayBudgetTake(before, key('launch-a'), T0);
    expect(budgetAfter({ kind: 'pass' }, before, next)).toBe(next);
    for (const kind of ['refused', 'shadow']) expect(budgetAfter({ kind }, before, next)).toBe(before);
  });

  it('61 refused calls then a passing one: the pass still has its whole minute', () => {
    let s = emptyBudgetState();
    for (let i = 0; i < GATEWAY_BUDGET_PER_LAUNCH + 1; i += 1) s = budgetAfter({ kind: 'refused' }, s, gatewayBudgetTake(s, key('launch-a'), T0).next);
    expect(gatewayBudgetTake(s, key('launch-a'), T0).verdict).toEqual({ ok: true });
  });
});
