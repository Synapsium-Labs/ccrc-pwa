// Auto-start PR 3 review (R2): the watcher's generations sweep hands its item reach to the start lane's pass, so the item a stop
// raises pushes once. The lane's own cases call `startPass` themselves, so nothing there goes red when the sweep stops passing the
// reach. This drives the watcher's real `sweepGenerations` with a stub lane that records what its `startPass` got.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { OverlordLanePort } from '../src/continuity/renewalActs.js';
import { testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { FAKE_T0, fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template: Buffer = Buffer.alloc(0);
beforeAll(() => { const f = path.join(mkTmp('ccrc-watcher-reach-template-'), 'coord.db'); openCoordDb(f).close(); template = readFileSync(f); });

let watcher: FleetWatcher | undefined;
let coord: CoordStore | undefined;
afterEach(async () => {
  if (watcher) await quietWatcher(watcher);
  coord?.db.close();
  watcher = undefined; coord = undefined;
  removeTmpFixtures();
});

describe('the watcher hands the start lane\'s pass its item reach (review R2)', () => {
  it('sweepGenerations runs the installed lane\'s startPass with the watcher\'s item reach: a function that builds an item\'s bound write', async () => {
    const home = mkTmp('ccrc-watcher-reach-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(home, '.ccrc', 'coord.db'), template);
    coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const time = fakeTime();
    const deps = { ...testDeps(home), time: time.ports, monotonicMs: () => time.ports.clock.mono(), coord };
    watcher = new FleetWatcher(deps as never, new Bus(), 10_000);
    const got: unknown[][] = [];
    const lane: OverlordLanePort = {
      facts: async () => undefined as never,   // the pass reads no attempt facts: only the start lane's call is under test
      resettle: async () => ({ act: 'none' }),
      expire: async () => ({ changed: false }),
      drain: async () => ({ stopped: [], owed: [] }),
      beforeRenew: async () => ({ ok: true }),
      startPass: async (...args: unknown[]) => { got.push(args); return null; },
    };
    watcher.useOverlordLane(lane);
    await watcher.sweepGenerations([], FAKE_T0);
    expect(got).toHaveLength(1);
    const reach = got[0]![0] as ((item: { title: string; neededBy: 'soon' }) => (id: number) => { due: { due: string } }) | undefined;
    expect(typeof reach, 'the sweep handed the pass no item reach').toBe('function');
    expect(reach!({ title: 'An item', neededBy: 'soon' })(7).due.due).toBe('silent'); // never `now`: a soon item does not push
  });
});
