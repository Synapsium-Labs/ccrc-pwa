// Overlord wave 355: the watcher hands the fleet assembly each live generation's headroom as the generations lane's own pass
// judged it. Red first: on main the watcher has no `currentGenerationHeadroom`, and a pass that stops building the map leaves
// it empty here.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { MintInput } from '../src/continuity/continuityStore.js';
import { DEFAULT_TEST_ROSTER, seedRoster, testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const ID = 'lane-a-project-a';

describe('the watcher keeps the lane-judged headroom for the fleet assembly (wave 355)', { timeout: 60_000 }, () => {
  it('empty before a pass; after one, every live generation has an answer, and one with no usage reading is unmeasured', async () => {
    const home = mkTmp('ccrc-gen-headroom-');
    seedRoster(home, DEFAULT_TEST_ROSTER);
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const deps = { ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord };
    const w = new FleetWatcher(deps as never, new Bus(), 10_000);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const start = coord.insertStart({ sessionId: ID, reportId: 'r-headroom-1', uuid: '11111111-2222-3333-4444-555555555555',
        source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
      if (!start.ok) throw new Error('start not recorded');
      const mint: MintInput = { identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId: start.id,
        startReportedAt: NOW, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000,
        proc: 'p1', now: NOW };
      const r = coord.mintGeneration(mint, null, false);
      if (!r.ok) throw new Error(`mint ${r.kind}`);
      const listed = coord.liveGenerations();
      if (!listed.ok) throw new Error(listed.detail);
      const id = listed.rows[0]!.id;

      expect(w.currentGenerationHeadroom().size).toBe(0);
      await w.sweepGenerations([], Date.now());
      const map = w.currentGenerationHeadroom();
      expect([...map.keys()]).toEqual([id]);
      expect(map.get(id)?.kind).toBe('unmeasured');
    } finally {
      warn.mockRestore();
      await quietWatcher(w);
      coord.db.close();
    }
  });
});
