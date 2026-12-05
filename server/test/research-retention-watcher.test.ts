// The response watcher must hand its private store to the retention pass, not just run the response lane alone.
import { describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { WatcherDeps } from '../src/deps.js';
import { FleetWatcher } from '../src/watch.js';
import { fakeTime } from './fakeTime.js';
import { testDeps } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

describe('response watcher research retention', () => {
  it('passes the private store to the real retention lane with the response setting and wall clock', async () => {
    const home = mkTmp('research-retention-watcher-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    try {
      coord.setResponseRetention(14, NOW);
      const responseDeletion = vi.spyOn(coord, 'deleteResponsesThrough');
      const deleteResearchThrough = vi.fn(() => ({
        ok: true as const, value: { questions: 0, pages: 0, records: 0, refusals: 0 },
      }));
      // This sweep uses only the deletion boundary of the private store.
      const operatorModel = { deleteResearchThrough } as unknown as NonNullable<WatcherDeps['operatorModel']>;
      const watcher = quietAtTestEnd(new FleetWatcher({
        ...testDeps(home), coord, operatorModel, time: fakeTime({ wallMs: NOW }).ports,
      }, new Bus()));

      await watcher.sweepResponses();

      expect(responseDeletion).toHaveBeenCalledOnce();
      expect(responseDeletion).toHaveBeenCalledWith(NOW - 14 * DAY);
      expect(deleteResearchThrough).toHaveBeenCalledOnce();
      expect(deleteResearchThrough).toHaveBeenCalledWith({
        questionsBefore: NOW - 14 * DAY,
        pagesBefore: NOW - 7 * DAY,
        refusalsBefore: NOW - DAY,
      });
    } finally {
      coord.db.close();
    }
  });
});
