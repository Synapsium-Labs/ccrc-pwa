// Single-definition scanner, one area of the guard (see ./helpers.ts for the doctrine and the shared walkers): the Shadow lanes
// card's shadow records are ONE table, `LANE_ARM_SHADOW_LOGS` in `shared/lane-arm.ts` (Kit W2 PR B, review 4427).
//
// Before it, the server's Live confirm (`laneArmShadowLog`, which knew only the roster card's) and the card (a `SHADOW_LOG` of its
// own in `ShadowLanesSection.tsx`) each held a table of their own, so a row's record could be named on the card and missing from
// the server's confirm facts, and the confirm sheet then showed no record to read before going live. This holds that no second
// per-lane table of shadow records comes back: no file but L0's declares a `Record<LaneArmLane, string | null>`, and none names a
// `SHADOW_LOG` or `SHADOW_LOGS` constant of its own.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL, rel } from './helpers.js';

const HOME = 'shared/lane-arm.ts';
/** A per-lane table of strings or nulls, as a type annotation: the shape a second shadow-log table takes. */
const TABLE_TYPE = /Record<\s*LaneArmLane\s*,\s*string\s*\|\s*null\s*>/;
/** A constant named for the table (`SHADOW_LOG`, `SHADOW_LOGS`, `LANE_ARM_SHADOW_LOGS`), declared. The single-record constants
 *  (`ROSTER_CARD_SHADOW_LOG`) are the table's values, not copies of it. */
const TABLE_NAME = /(?:^|\n)\s*(?:export\s+)?const\s+(?:LANE_ARM_)?SHADOW_LOGS?\s*[:=]/;

describe('the Shadow lanes card has one table of shadow records (Kit W2 PR B)', () => {
  const texts = new Map(ALL.map((f) => [rel(f), readFileSync(f, 'utf8')] as const));

  it('CONTROL: the home declares the table, the scan reaches the card and the route, and both patterns see a planted copy', () => {
    expect(TABLE_TYPE.test(texts.get(HOME) ?? ''), `${HOME} declares the table`).toBe(true);
    expect(texts.has('pwa/src/fleet/ShadowLanesSection.tsx'), 'the card is not in the scanned roots').toBe(true);
    expect(texts.has('server/src/coord/laneArm.ts'), 'the server\'s Live confirm is not in the scanned roots').toBe(true);
    expect(TABLE_TYPE.test('const SHADOW_LOG: Readonly<Record<LaneArmLane, string | null>> = {')).toBe(true);
    expect(TABLE_NAME.test('\nconst SHADOW_LOG: Readonly<Record<string, string>> = {')).toBe(true);
    expect(TABLE_NAME.test('export const LANE_ARM_SHADOW_LOGS = {')).toBe(true);
    // A use is not a declaration.
    expect(TABLE_NAME.test('  return SHADOW_LOG[row.lane];')).toBe(false);
  });

  it('only shared/lane-arm.ts declares a per-lane table of shadow records', () => {
    const typed = [...texts].filter(([, src]) => TABLE_TYPE.test(src)).map(([f]) => f);
    expect(typed).toEqual([HOME]);
    const named = [...texts].filter(([, src]) => TABLE_NAME.test(src)).map(([f]) => f);
    expect(named).toEqual([HOME]);
  });
});
