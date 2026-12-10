// Overlord wave 355: `renewalHeadroom`, how close a generation is to its renewal over every row that can be forecast, beside
// `renewalDue` and against its own thresholds. Red first: on main the function does not exist; fix round 1 (F1) added the
// resumed-long, soft-ceiling and turns rows, and named the winning row by its trigger.
import { describe, expect, it } from 'vitest';
import { sourceOfSymbol } from './scan/symbols.js';
import {
  COMPACTIONS_SOFT, HARD_CAP_TOKENS, RESUMED_LONG_FRACTION, SOFT_CEILING_FRACTION, TURNS_SOFT, isRenewalTrigger, type RenewalTrigger,
} from '../../shared/continuity.js';
import { FLEET_ROLES, type FleetRole } from '../../shared/fleetRoles.js';
import { GENERATION_HEADROOM_ROWS } from '../../shared/sessionGeneration.js';
import {
  FORECAST_ROWS, RENEWAL_ROWS, renewalDue, renewalHeadroom, type HeadroomInputs, type RenewalInputs,
} from '../src/continuity/renewalDue.js';

const m = <T>(value: T) => ({ kind: 'measured', value }) as const;
const u = (why: string) => ({ kind: 'unmeasured', why }) as const;
const NOT_RESUMED = m(false);
const RESUMED = m(true);

/** A coordinator with a 400k window (its cap is half of it, 200k, below HARD_CAP_TOKENS), a fresh start, nothing else read. */
const coordinator = (o: Partial<HeadroomInputs> = {}): HeadroomInputs => ({
  role: 'coordinator', contextTokens: m(0), windowTokens: m(400_000), compactions: m(0), startResumed: NOT_RESUMED,
  fittedCeilingTokens: u('not this role'), turns: u('not this role'), ...o,
});
/** The overlord with a 1M window (its cap is HARD_CAP_TOKENS), a 200k fitted ceiling, ten turns and no compactions. */
const overlord = (o: Partial<HeadroomInputs> = {}): HeadroomInputs => ({
  role: 'overlord', contextTokens: m(0), windowTokens: m(1_000_000), compactions: m(0), startResumed: NOT_RESUMED,
  fittedCeilingTokens: m(200_000), turns: m(10), ...o,
});

/** `renewalDue`'s inputs with every event row unmeasured, so only the forecastable rows can fire. */
const dueInputs = (h: HeadroomInputs): RenewalInputs => {
  const blind = u('not this test');
  return {
    ...h, idleMs: blind, backstopDue: blind, installBehind: blind, probeFailedUnfixed: blind, modelDrift: blind,
    startOtherClass: blind, startOtherOrg: blind, entryRetired: blind, termRaised: blind, accountOutsideSet: blind, classUnservable: blind,
    accountLoadMove: blind, compactionRefused: blind, classChanged: blind, evaluationDue: blind, notLocal: blind,
    waveBoundary: blind, renewNow: false,
  };
};

describe('renewalHeadroom against renewalDue\'s own thresholds', () => {
  it('the context against the hard cap for its window: just under the cap, and at it, where hard-cap fires', () => {
    const under = coordinator({ contextTokens: m(199_999) });
    expect(renewalHeadroom(under)).toEqual({ kind: 'measured', fraction: 199_999 / 200_000, row: 'hard-cap' });
    expect(renewalDue(dueInputs(under)).due).toBe(false);
    const at = coordinator({ contextTokens: m(200_000) });
    expect(renewalHeadroom(at)).toEqual({ kind: 'measured', fraction: 1, row: 'hard-cap' });
    expect(renewalDue(dueInputs(at))).toMatchObject({ due: true, why: 'hard-cap' });
  });

  it('a large window is capped at HARD_CAP_TOKENS, never at half the window', () => {
    expect(renewalHeadroom(coordinator({ windowTokens: m(1_000_000), contextTokens: m(HARD_CAP_TOKENS / 2) })))
      .toEqual({ kind: 'measured', fraction: 0.5, row: 'hard-cap' });
  });

  it('the compactions against the two-compactions row: one is half way, two fire it', () => {
    const one = coordinator({ compactions: m(1) });
    expect(renewalHeadroom(one)).toEqual({ kind: 'measured', fraction: 1 / COMPACTIONS_SOFT, row: 'two-compactions' });
    expect(renewalDue(dueInputs(one)).due).toBe(false);
    const two = coordinator({ compactions: m(COMPACTIONS_SOFT) });
    expect(renewalHeadroom(two)).toEqual({ kind: 'measured', fraction: 1, row: 'two-compactions' });
    expect(renewalDue(dueInputs(two))).toMatchObject({ due: true, why: 'two-compactions' });
  });

  it('the larger fraction wins and names its row', () => {
    expect(renewalHeadroom(coordinator({ contextTokens: m(124_000), compactions: m(1) })))
      .toEqual({ kind: 'measured', fraction: 0.62, row: 'hard-cap' });
    expect(renewalHeadroom(coordinator({ contextTokens: m(20_000), compactions: m(1) })))
      .toEqual({ kind: 'measured', fraction: 0.5, row: 'two-compactions' });
  });

  it('a resumed coordinator: resumed-long at half the cap, at 0.49 and at 0.5 of it, then due one token past', () => {
    const half = 200_000 * RESUMED_LONG_FRACTION;
    const at49 = coordinator({ startResumed: RESUMED, contextTokens: m(98_000) });
    expect(renewalHeadroom(at49)).toEqual({ kind: 'measured', fraction: 98_000 / half, row: 'resumed-long' });
    expect(renewalDue(dueInputs(at49)).due).toBe(false);
    const at50 = coordinator({ startResumed: RESUMED, contextTokens: m(100_000) });
    expect(renewalHeadroom(at50)).toEqual({ kind: 'measured', fraction: 1, row: 'resumed-long' });
    expect(renewalDue(dueInputs(at50)).due).toBe(false);
    expect(renewalDue(dueInputs(coordinator({ startResumed: RESUMED, contextTokens: m(100_001) }))))
      .toMatchObject({ due: true, why: 'resumed-long' });
  });

  it('a measured not-resumed start drops resumed-long; an unmeasured start report makes the gauge unmeasured', () => {
    expect(renewalHeadroom(coordinator({ contextTokens: m(98_000) }))).toEqual({ kind: 'measured', fraction: 0.49, row: 'hard-cap' });
    // A start report that was never read stays unmeasured, never 0 (wave 357, fix A: the model class no longer rides this reading).
    expect(renewalHeadroom(coordinator({ contextTokens: m(98_000), startResumed: u('start report unread') })))
      .toEqual({ kind: 'unmeasured', why: 'start report: start report unread' });
  });

  it('the overlord: its soft ceiling wins over the hard cap, and fires past its own threshold', () => {
    const ceiling = 200_000 * SOFT_CEILING_FRACTION;
    const h = overlord({ contextTokens: m(100_000) });
    expect(renewalHeadroom(h)).toEqual({ kind: 'measured', fraction: 100_000 / ceiling, row: 'soft-ceiling' });
    expect(renewalDue(dueInputs(h)).due).toBe(false);
    expect(renewalDue(dueInputs(overlord({ contextTokens: m(ceiling + 1) })))).toMatchObject({ due: true, why: 'soft-ceiling' });
    expect(renewalHeadroom(overlord({ fittedCeilingTokens: m(0) })))
      .toEqual({ kind: 'unmeasured', why: 'fitted ceiling: not a positive size' });
  });

  it('the overlord\'s turns: at TURNS_SOFT the gauge is full and nothing fires; one above, turns fires', () => {
    const at = overlord({ turns: m(TURNS_SOFT) });
    expect(renewalHeadroom(at)).toEqual({ kind: 'measured', fraction: 1, row: 'turns' });
    expect(renewalDue(dueInputs(at)).due).toBe(false);
    const above = overlord({ turns: m(TURNS_SOFT + 1) });
    expect(renewalHeadroom(above)).toEqual({ kind: 'measured', fraction: (TURNS_SOFT + 1) / TURNS_SOFT, row: 'turns' });
    expect(renewalDue(dueInputs(above))).toMatchObject({ due: true, why: 'turns' });
  });

  it('a tie goes to the row the role\'s RENEWAL_ROWS names first, the same way every time', () => {
    // hard-cap before two-compactions for a coordinator; soft-ceiling before turns for the overlord.
    for (let k = 0; k < 3; k += 1) {
      expect(renewalHeadroom(coordinator({ contextTokens: m(100_000), compactions: m(1) })))
        .toEqual({ kind: 'measured', fraction: 0.5, row: 'hard-cap' });
      expect(renewalHeadroom(overlord({ contextTokens: m(60_000), turns: m(TURNS_SOFT / 2) })))
        .toEqual({ kind: 'measured', fraction: 0.5, row: 'soft-ceiling' });
    }
  });

  it('a reading a row of the role needs that is not measured is unmeasured with its reason, never 0', () => {
    expect(renewalHeadroom(coordinator({ contextTokens: u('usage stale') }))).toEqual({ kind: 'unmeasured', why: 'context: usage stale' });
    expect(renewalHeadroom(coordinator({ windowTokens: u('usage has no ctxWindow') })))
      .toEqual({ kind: 'unmeasured', why: 'window: usage has no ctxWindow' });
    expect(renewalHeadroom(coordinator({ compactions: u('compactions unreadable') })))
      .toEqual({ kind: 'unmeasured', why: 'compactions: compactions unreadable' });
    expect(renewalHeadroom(coordinator({ contextTokens: m(Number.NaN) }))).toEqual({ kind: 'unmeasured', why: 'context: not a count' });
    expect(renewalHeadroom(overlord({ turns: u('W1') }))).toEqual({ kind: 'unmeasured', why: 'turns: W1' });
    expect(renewalHeadroom(overlord({ fittedCeilingTokens: u('no fit yet') }))).toEqual({ kind: 'unmeasured', why: 'fitted ceiling: no fit yet' });
    // Wave 357, fix E (F6): a full turns row never hides an unmeasured one; the overlord at TURNS_SOFT turns with its
    // compactions unread is unmeasured, not "100% to renewal".
    expect(renewalHeadroom(overlord({ turns: m(TURNS_SOFT), compactions: u('compactions unreadable') })))
      .toEqual({ kind: 'unmeasured', why: 'compactions: compactions unreadable' });
    // A row the role does not take reads nothing: the coordinator has no soft ceiling and no turns row.
    expect(renewalHeadroom(coordinator({ contextTokens: m(20_000) }))).toEqual({ kind: 'measured', fraction: 0.1, row: 'hard-cap' });
  });

  it('a role that takes no forecastable row has no gauge, whatever its readings say', () => {
    for (const role of ['worker', 'reviewer', 'plain', 'auditor', 'replay', 'researcher'] as const) {
      expect(renewalHeadroom(overlord({ role, contextTokens: m(199_999), compactions: m(1) })), role).toEqual({ kind: 'none' });
      expect(renewalHeadroom({ role, contextTokens: u('x'), windowTokens: u('x'), compactions: u('x'), startResumed: u('x'),
        fittedCeilingTokens: u('x'), turns: u('x') }), role).toEqual({ kind: 'none' });
    }
  });

  it('every trigger a role takes is forecastable or an event, never both; the forecast list is the wire\'s row list', () => {
    // The events, spelled here by hand: a flag, a resumed start's class or organization, or an event with a context floor
    // (idle, wave-boundary). A new trigger in RENEWAL_ROWS reds this until it is put in one of the two lists.
    const EVENTS: readonly RenewalTrigger[] = ['operator', 'model-drift', 'resumed-other-class', 'resumed-other-org',
      'entry-retired', 'term-raised', 'account-outside-set', 'class-unservable', 'account-load', 'not-local', 'idle',
      'daily-backstop', 'new-install', 'probe-failed', 'compaction-refused', 'class-changed', 'evaluation-due', 'wave-boundary'];
    const taken = new Set(Object.values(RENEWAL_ROWS).flat());
    expect(FORECAST_ROWS.filter((t) => EVENTS.includes(t))).toEqual([]);
    expect([...taken].filter((t) => !FORECAST_ROWS.includes(t) && !EVENTS.includes(t))).toEqual([]);
    expect([...FORECAST_ROWS, ...EVENTS].filter((t) => !taken.has(t))).toEqual([]);
    expect([...FORECAST_ROWS]).toEqual([...GENERATION_HEADROOM_ROWS]);
    expect(GENERATION_HEADROOM_ROWS.every(isRenewalTrigger)).toBe(true);
  });

  it('for every role, with every reading measured, the gauge names one of the role\'s own forecastable rows', () => {
    for (const role of Object.keys(FLEET_ROLES) as FleetRole[]) {
      const takes = RENEWAL_ROWS[role].filter((t) => FORECAST_ROWS.includes(t));
      const h = renewalHeadroom(overlord({ role, contextTokens: m(10_000), compactions: m(1), startResumed: RESUMED }));
      if (takes.length === 0) expect(h, role).toEqual({ kind: 'none' });
      else expect(h.kind === 'measured' && takes.includes(h.row), role).toBe(true);
    }
  });

  it('no threshold is restated: neither the gauge, its per-row forecast nor the three shares it reads names a number', () => {
    // Wave 357, fix E (F5): the shares are scanned too. The one number they may name is the bare 0 of a positive-size test
    // (`f > 0`), which restates no threshold.
    for (const symbol of ['renewalHeadroom', 'rowForecast', 'contextShare', 'ceilingShare', 'countShare']) {
      const body = sourceOfSymbol('server/src/continuity/renewalDue.ts', symbol);
      expect(body.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').match(/\b(?!0\b)\d[\d_.]*\b/g) ?? [], symbol).toEqual([]);
    }
  });
});
