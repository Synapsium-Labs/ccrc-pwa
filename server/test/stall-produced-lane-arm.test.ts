// The produced clock's Shadow lanes row (collaboration 6.1 A; plan `2026-12-05-overlord-collab-produced-clock.md` Task 5):
// `stall-produced`, last in the card's order, no shadow log file (its record is the feed), no gate, and a Live confirm
// line that says Live moves only the first stall check's time.
import { describe, expect, it } from 'vitest';
import {
  CAP_ADAPTIVE_LANE, LANE_ARM_CONFIRM_EXTRA, LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT as T, STALL_PRODUCED_LANE,
  isLaneArmLane, laneArmGate, laneArmLive,
} from '../../shared/lane-arm.js';

describe('the stall-produced Shadow lanes row', () => {
  it('is a lane the card knows, last, with no shadow log and no gate', () => {
    expect(STALL_PRODUCED_LANE).toBe('stall-produced');
    expect(isLaneArmLane(STALL_PRODUCED_LANE)).toBe(true);
    expect(LANE_ARM_LANES[LANE_ARM_LANES.length - 1]).toBe(STALL_PRODUCED_LANE);
    expect(LANE_ARM_LANES.indexOf(STALL_PRODUCED_LANE)).toBeGreaterThan(LANE_ARM_LANES.indexOf(CAP_ADAPTIVE_LANE));
    expect(LANE_ARM_SHADOW_LOGS[STALL_PRODUCED_LANE]).toBeNull();
    expect(laneArmGate(STALL_PRODUCED_LANE)).toBeNull();
  });

  it('only an exact live arms it', () => {
    expect(laneArmLive('live', laneArmGate(STALL_PRODUCED_LANE))).toBe(true);
    expect(laneArmLive('shadow', laneArmGate(STALL_PRODUCED_LANE))).toBe(false);
    expect(laneArmLive('LIVE', laneArmGate(STALL_PRODUCED_LANE))).toBe(false);
  });

  it('its notes say what shadow records and that live changes the first check\'s time only', () => {
    const R = T.rows[STALL_PRODUCED_LANE];
    expect(R.legend).toBe('Stall clock');
    expect(R.shadowNote).toContain('would have');
    expect(R.shadowNote).toContain('went on producing');
    expect(R.liveNote).toContain('first check');
  });

  it('its Live confirm carries one extra line: only the first check\'s time moves', () => {
    const extra = LANE_ARM_CONFIRM_EXTRA[STALL_PRODUCED_LANE]!;
    expect(extra).toContain('only the time of the first stall check');
    const R = T.rows[STALL_PRODUCED_LANE];
    expect(T.confirmLines(R.legend, null, extra)).toHaveLength(T.confirmLines(R.legend, null, null).length + 1);
  });
});
