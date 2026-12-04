// The adaptive cap's Shadow lanes row (collaboration design 2026-12-01 section 5.3; plan
// `2026-12-04-overlord-collab-adaptive-cap.md` Task 11): `cap-adaptive`, in the card's order after the rows before it, no
// shadow log file (its record is the feed), no gate, and a Live confirm line that says Live puts the effective cap the
// caps control shows in force, a cut made in shadow included (plan Q12), and stops nothing running.
import { describe, expect, it } from 'vitest';
import {
  CAP_ADAPTIVE_LANE, KIT_GATEWAY_OAUTH_LANE, LANE_ARM_CONFIRM_EXTRA, LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT as T,
  isLaneArmLane, laneArmGate, laneArmLive,
} from '../../shared/lane-arm.js';

describe('the cap-adaptive Shadow lanes row', () => {
  it('is a lane the card knows, after kit-gateway-oauth, with no shadow log and no gate', () => {
    expect(CAP_ADAPTIVE_LANE).toBe('cap-adaptive');
    expect(isLaneArmLane(CAP_ADAPTIVE_LANE)).toBe(true);
    expect(LANE_ARM_LANES.indexOf(CAP_ADAPTIVE_LANE)).toBeGreaterThan(LANE_ARM_LANES.indexOf(KIT_GATEWAY_OAUTH_LANE));
    expect(LANE_ARM_SHADOW_LOGS[CAP_ADAPTIVE_LANE]).toBeNull();
    expect(laneArmGate(CAP_ADAPTIVE_LANE)).toBeNull();
  });

  it('only an exact live arms it', () => {
    expect(laneArmLive('live', laneArmGate(CAP_ADAPTIVE_LANE))).toBe(true);
    expect(laneArmLive('shadow', laneArmGate(CAP_ADAPTIVE_LANE))).toBe(false);
    expect(laneArmLive('LIVE', laneArmGate(CAP_ADAPTIVE_LANE))).toBe(false);
  });

  it('its notes say what shadow records and what live does; the cap in force stays the setting in shadow', () => {
    const R = T.rows[CAP_ADAPTIVE_LANE];
    expect(R.legend).toBe('Adaptive run cap');
    expect(R.shadowNote).toContain('The cap in force stays your setting, or the automatic cap when you set none.');
    expect(R.liveNote).toContain('Running workers are never stopped');
    expect(R.liveNote).toContain('Your setting, or the automatic cap when you set none, is the most it can be.');
  });

  it('its Live confirm carries one extra line: the effective cap now shown, a shadow cut included, and nothing stopped (plan Q12)', () => {
    const extra = LANE_ARM_CONFIRM_EXTRA[CAP_ADAPTIVE_LANE]!;
    expect(extra).toContain('including a cut made while in shadow');
    expect(extra).toContain('it never stops a running worker');
    const R = T.rows[CAP_ADAPTIVE_LANE];
    expect(T.confirmLines(R.legend, null, extra)).toHaveLength(T.confirmLines(R.legend, null, null).length + 1);
  });
});
