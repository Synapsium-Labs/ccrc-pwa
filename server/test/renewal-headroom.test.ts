// Overlord wave 355: `renewalHeadroom`, how close a generation is to the renewal rows that can be forecast, beside `renewalDue`
// and against its own thresholds. Red first: on main the function does not exist.
import { describe, expect, it } from 'vitest';
import { sourceOfSymbol } from './scan/symbols.js';
import { COMPACTIONS_SOFT, HARD_CAP_TOKENS } from '../../shared/continuity.js';
import { FLEET_ROLES, type FleetRole } from '../../shared/fleetRoles.js';
import { GENERATION_HEADROOM_ROWS } from '../../shared/sessionGeneration.js';
import { RENEWAL_ROWS, renewalDue, renewalHeadroom, type HeadroomInputs, type RenewalInputs } from '../src/continuity/renewalDue.js';

const m = (value: number) => ({ kind: 'measured', value }) as const;
const u = (why: string) => ({ kind: 'unmeasured', why }) as const;
const coordinator = (o: Partial<HeadroomInputs> = {}): HeadroomInputs =>
  ({ role: 'coordinator', contextTokens: m(0), windowTokens: m(400_000), compactions: m(0), ...o });

/** `renewalDue`'s inputs with every other row unmeasured, so only the context and compaction rows can fire. */
const dueInputs = (h: HeadroomInputs): RenewalInputs => {
  const blind = u('not this test');
  return {
    ...h, fittedCeilingTokens: blind, turns: blind, idleMs: blind, backstopDue: blind, installBehind: blind, probeFailedUnfixed: blind,
    modelDrift: blind, startResumed: blind, startOtherOrg: blind, entryRetired: blind, termRaised: blind, accountOutsideSet: blind,
    classUnservable: blind, accountLoadMove: blind, compactionRefused: blind, classChanged: blind, evaluationDue: blind, notLocal: blind,
    waveBoundary: blind, renewNow: false,
  };
};

describe('renewalHeadroom against renewalDue\'s own thresholds', () => {
  it('the context against the hard cap for its window: just under the cap, and at it, where hard-cap fires', () => {
    // A 400k window: the cap is half of it, 200k, below HARD_CAP_TOKENS.
    const under = coordinator({ contextTokens: m(199_999) });
    expect(renewalHeadroom(under)).toEqual({ kind: 'measured', fraction: 199_999 / 200_000, row: 'context' });
    expect(renewalDue(dueInputs(under)).due).toBe(false);
    const at = coordinator({ contextTokens: m(200_000) });
    expect(renewalHeadroom(at)).toEqual({ kind: 'measured', fraction: 1, row: 'context' });
    expect(renewalDue(dueInputs(at))).toMatchObject({ due: true, why: 'hard-cap' });
  });

  it('a large window is capped at HARD_CAP_TOKENS, never at half the window', () => {
    expect(renewalHeadroom(coordinator({ windowTokens: m(1_000_000), contextTokens: m(HARD_CAP_TOKENS / 2) })))
      .toEqual({ kind: 'measured', fraction: 0.5, row: 'context' });
  });

  it('the compactions against the two-compactions row: one is half way, two fire it', () => {
    const one = coordinator({ compactions: m(1) });
    expect(renewalHeadroom(one)).toEqual({ kind: 'measured', fraction: 1 / COMPACTIONS_SOFT, row: 'compactions' });
    expect(renewalDue(dueInputs(one)).due).toBe(false);
    const two = coordinator({ compactions: m(COMPACTIONS_SOFT) });
    expect(renewalHeadroom(two)).toEqual({ kind: 'measured', fraction: 1, row: 'compactions' });
    expect(renewalDue(dueInputs(two))).toMatchObject({ due: true, why: 'two-compactions' });
  });

  it('the larger fraction wins and names its row', () => {
    expect(renewalHeadroom(coordinator({ contextTokens: m(124_000), compactions: m(1) })))
      .toEqual({ kind: 'measured', fraction: 0.62, row: 'context' });
    expect(renewalHeadroom(coordinator({ contextTokens: m(20_000), compactions: m(1) })))
      .toEqual({ kind: 'measured', fraction: 0.5, row: 'compactions' });
  });

  it('a reading that is not measured is unmeasured with its reason, never 0', () => {
    expect(renewalHeadroom(coordinator({ contextTokens: u('usage stale') }))).toEqual({ kind: 'unmeasured', why: 'context: usage stale' });
    expect(renewalHeadroom(coordinator({ windowTokens: u('usage has no ctxWindow') })))
      .toEqual({ kind: 'unmeasured', why: 'window: usage has no ctxWindow' });
    expect(renewalHeadroom(coordinator({ compactions: u('compactions unreadable') })))
      .toEqual({ kind: 'unmeasured', why: 'compactions: compactions unreadable' });
    expect(renewalHeadroom(coordinator({ contextTokens: m(Number.NaN) }))).toEqual({ kind: 'unmeasured', why: 'context: not a count' });
  });

  it('a role that takes neither row has no gauge, whatever its readings say', () => {
    for (const role of ['worker', 'reviewer', 'plain', 'auditor', 'replay', 'researcher'] as const) {
      expect(renewalHeadroom({ role, contextTokens: m(199_999), windowTokens: m(400_000), compactions: m(1) }), role).toEqual({ kind: 'none' });
      expect(renewalHeadroom({ role, contextTokens: u('x'), windowTokens: u('x'), compactions: u('x') }), role).toEqual({ kind: 'none' });
    }
  });

  it('the gauge names only the context and compaction rows, for every role, and only the rows the role takes', () => {
    expect(GENERATION_HEADROOM_ROWS).toEqual(['context', 'compactions']);
    for (const role of Object.keys(FLEET_ROLES) as FleetRole[]) {
      const takes = RENEWAL_ROWS[role].filter((t) => t === 'hard-cap' || t === 'two-compactions');
      const h = renewalHeadroom({ role, contextTokens: m(10_000), windowTokens: m(400_000), compactions: m(1) });
      if (takes.length === 0) expect(h, role).toEqual({ kind: 'none' });
      else expect(h.kind === 'measured' && GENERATION_HEADROOM_ROWS.includes(h.row), role).toBe(true);
    }
  });

  it('no threshold is restated: the function\'s body names no number at all', () => {
    const body = sourceOfSymbol('server/src/continuity/renewalDue.ts', 'renewalHeadroom');
    expect(body.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').match(/\b\d[\d_.]*\b/g) ?? []).toEqual([]);
  });
});
