// Programme limits (2026-12-07 spec §2.5), row E6: a run nobody has moved for `idleWarnDays` warns its claimant once per quiet
// stretch, and at `idleCloseDays` closes. A running turn or an unmeasured one holds; a merging run waits.
import { describe, it, expect } from 'vitest';
import { idleCloseAt, idleVerdict, RUN_CLOSE_ROWS, RUN_CLOSE_ROW_GROUP, RUN_CLOSE_ROW_SWITCH, RUN_CLOSE_GRACE_MS, runCloseRowArmed } from '../src/coord/runClose.js';
import { closedByGroup, runCloseGroupOfDetail } from '../src/coord/runCloseSwitch.js';
import { RUN_CLOSE_GROUPS, RUN_CLOSE_WHY } from '../../shared/run-close.js';

const DAY = 86_400_000;
const M = 1_800_000_000_000;
const LIMITS = { idleWarnDays: 5, idleCloseDays: 7 };
type In = Parameters<typeof idleVerdict>[0];
const base = (over: Partial<In> = {}): In => ({
  state: 'working', lastMoveAt: M, openedAt: M - DAY, turn: 'idle', warning: null, limits: LIMITS, armed: true, ...over,
});
const v = (over: Partial<In>, now: number) => idleVerdict(base(over), now);

describe('idleVerdict (E6)', () => {
  it('a merging run waits, however old', () => {
    expect(v({ state: 'merging' }, M + 30 * DAY)).toEqual({ kind: 'wait' });
  });
  it('a running turn holds', () => {
    expect(v({ turn: 'running' }, M + 30 * DAY)).toEqual({ kind: 'hold', word: 'turn-running' });
  });
  it('an unmeasured turn holds', () => {
    expect(v({ turn: 'unmeasured' }, M + 30 * DAY)).toEqual({ kind: 'hold', word: 'unmeasured' });
  });
  it('one millisecond before the warning it waits', () => {
    expect(v({}, M + 5 * DAY - 1)).toEqual({ kind: 'wait' });
  });
  it('at the warning with none sent: warn when armed, would-warn in shadow', () => {
    expect(v({}, M + 5 * DAY)).toEqual({ kind: 'warn' });
    expect(v({ armed: false }, M + 5 * DAY)).toEqual({ kind: 'would-warn' });
  });
  it('at the warning with one sent for this stretch: wait', () => {
    expect(v({ warning: { stretchFrom: M, warnedAt: M + 5 * DAY } }, M + 5 * DAY + 1)).toEqual({ kind: 'wait' });
  });
  it('at the warning with one sent for an older stretch: warn', () => {
    expect(v({ warning: { stretchFrom: M - 9 * DAY, warnedAt: M - 4 * DAY } }, M + 5 * DAY)).toEqual({ kind: 'warn' });
  });
  it('one millisecond before the close, already warned: wait', () => {
    expect(v({ warning: { stretchFrom: M, warnedAt: M + 5 * DAY } }, M + 7 * DAY - 1)).toEqual({ kind: 'wait' });
  });
  it('at the close: close when armed, would-close in shadow', () => {
    expect(v({ warning: { stretchFrom: M, warnedAt: M + 5 * DAY } }, M + 7 * DAY)).toEqual({ kind: 'close' });
    expect(v({ armed: false }, M + 7 * DAY)).toEqual({ kind: 'would-close' });
  });
  it('armed, past the close day with no warning for this stretch: warn first, never close (final review I2)', () => {
    expect(v({}, M + 30 * DAY)).toEqual({ kind: 'warn' });
    expect(v({ warning: { stretchFrom: M - 40 * DAY, warnedAt: M - 36 * DAY } }, M + 30 * DAY)).toEqual({ kind: 'warn' });
  });
  it('armed, warned late in the stretch: closes the warning lead after the warning, not at the close day', () => {
    const warned = { stretchFrom: M, warnedAt: M + 30 * DAY };
    expect(v({ warning: warned }, M + 32 * DAY - 1)).toEqual({ kind: 'wait' });
    expect(v({ warning: warned }, M + 32 * DAY)).toEqual({ kind: 'close' });
  });
  it('the lead is at least one day when warning and close days are equal', () => {
    const warned = { stretchFrom: M, warnedAt: M + 7 * DAY };
    const same = { limits: { idleWarnDays: 7, idleCloseDays: 7 }, warning: warned };
    expect(v(same, M + 8 * DAY - 1)).toEqual({ kind: 'wait' });
    expect(v(same, M + 8 * DAY)).toEqual({ kind: 'close' });
  });
  it('the close day is the later of the stretch\'s close day and the warning plus the lead', () => {
    expect(idleCloseAt(base({ warning: { stretchFrom: M, warnedAt: M + 5 * DAY } }), M + 6 * DAY)).toBe(M + 7 * DAY);
    expect(idleCloseAt(base({ warning: { stretchFrom: M, warnedAt: M + 30 * DAY } }), M + 31 * DAY)).toBe(M + 32 * DAY);
    // Not yet warned while armed: the warning goes now, so the close is the lead from now.
    expect(idleCloseAt(base(), M + 30 * DAY)).toBe(M + 32 * DAY);
    // In shadow the clock is the stretch's own close day, as arming from the start would have had it.
    expect(idleCloseAt(base({ armed: false }), M + 30 * DAY)).toBe(M + 7 * DAY);
  });
  it('a null lastMoveAt falls back to openedAt', () => {
    expect(v({ lastMoveAt: null, openedAt: M }, M + 5 * DAY - 1)).toEqual({ kind: 'wait' });
    expect(v({ lastMoveAt: null, openedAt: M }, M + 5 * DAY)).toEqual({ kind: 'warn' });
  });
  it('a programme with idleCloseDays 10 does not close at 7', () => {
    expect(v({ limits: { idleWarnDays: 5, idleCloseDays: 10 }, warning: { stretchFrom: M, warnedAt: M + 5 * DAY } }, M + 7 * DAY))
      .toEqual({ kind: 'wait' });
  });
});

describe('the idle row and group', () => {
  it('is a row of its own group, with no grace and no marker', () => {
    expect(RUN_CLOSE_ROWS).toContain('idle');
    expect(RUN_CLOSE_GROUPS).toContain('idle');
    expect(RUN_CLOSE_WHY.idle).toBe('idle');
    expect(RUN_CLOSE_ROW_GROUP.idle).toBe('idle');
    expect(RUN_CLOSE_GRACE_MS.idle).toBe(0);
    expect(RUN_CLOSE_ROW_SWITCH.idle).toBeNull();
  });
  it('is armed by its own exact on alone: no marker in the registry arms it', () => {
    expect(runCloseRowArmed('idle', [], 'on')).toBe(true);
    expect(runCloseRowArmed('idle', ['runs-expire-never-started', 'runs-expire-coordinator-gone'], 'shadow')).toBe(false);
  });
  it('a close detailed expired:idle counts as the idle group\'s', () => {
    expect(runCloseGroupOfDetail('expired:idle')).toBe('idle');
    expect(closedByGroup([{ detail: 'expired:idle', n: 2 }, { detail: null, n: 1 }]))
      .toEqual({ 'never-started': 0, 'claimant-crashed': 1, 'claimant-gone': 0, idle: 2 });
  });
});
