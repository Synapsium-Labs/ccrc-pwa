// The work state's Shadow lanes row (collaboration section 3; plan `2026-12-05-overlord-collab-work-state.md`, Task 2):
// `work-state`, in the card's order after `overlord-research` (the rows land in order: `cap-adaptive`, `turn-report`,
// `overlord-research`, then this one), no shadow log, no gate, seeded shadow.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  OVERLORD_RESEARCH_LANE, LANE_ARM_CONFIRM_EXTRA, LANE_ARM_LANES, LANE_ARM_SHADOW_LOGS, LANE_ARM_TEXT as T, WORK_STATE_LANE,
  isLaneArmLane, laneArmGate, laneArmLive,
} from '../../shared/lane-arm.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { mkTmp } from './tmpHelpers.js';

describe('the work-state Shadow lanes row', () => {
  it('is a lane the card knows, after overlord-research, with no shadow log, no gate and no confirm extra', () => {
    expect(WORK_STATE_LANE).toBe('work-state');
    expect(isLaneArmLane(WORK_STATE_LANE)).toBe(true);
    expect(LANE_ARM_LANES.indexOf(WORK_STATE_LANE)).toBe(LANE_ARM_LANES.indexOf(OVERLORD_RESEARCH_LANE) + 1);
    expect(LANE_ARM_SHADOW_LOGS[WORK_STATE_LANE]).toBeNull();
    expect(laneArmGate(WORK_STATE_LANE)).toBeNull();
    expect(LANE_ARM_CONFIRM_EXTRA[WORK_STATE_LANE]).toBeUndefined();
  });

  it('only an exact live arms it', () => {
    expect(laneArmLive('live', laneArmGate(WORK_STATE_LANE))).toBe(true);
    expect(laneArmLive('shadow', laneArmGate(WORK_STATE_LANE))).toBe(false);
    expect(laneArmLive('LIVE', laneArmGate(WORK_STATE_LANE))).toBe(false);
  });

  it('carries the plan\'s words', () => {
    const R = T.rows[WORK_STATE_LANE];
    expect(R.legend).toBe('Work state after a compaction');
    expect(R.shadowNote).toBe('Sessions can record their work state, and the server logs the size of what it would print after a compaction. Nothing is printed and no card changes.');
    expect(R.liveNote).toBe('After a compaction, a resume or a clear, each session is shown its own work state: its goal, phase, rejected approaches and artifacts, cut to fit. A coordinator\'s card carries it too, so while "Renew long-lived sessions" is Live and "Anchor at every start" is in shadow, a coordinator can be shown it twice after a resume or a clear.');
  });

  it('is seeded shadow on a fresh database', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-work-state-lane-'), '.ccrc', 'coord.db')));
    expect(s.laneArmSetting(WORK_STATE_LANE)).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
  });
});
