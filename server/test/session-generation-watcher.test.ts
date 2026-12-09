// Overlord wave 355: the watcher hands the fleet assembly each live generation's headroom as the generations lane's own pass
// judged it. Red first: on main the watcher has no `currentGenerationHeadroom`, and a pass that stops building the map leaves
// it empty here. Fix round 1 (review 5490): F4, a measured reading comes out of the lane's own inputs; F2, a lane that throws
// after a good pass leaves no old fraction served as measured.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { MintInput } from '../src/continuity/continuityStore.js';
import { usageSidecarPath } from '../src/usage.js';
import { RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { DEFAULT_TEST_ROSTER, seedRoster, testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const ID = 'lane-a-project-a';

/** A watcher over a fixture home with one live coordinator generation of `ID`, not resumed; `run` gets them and cleans up. */
async function withGeneration(run: (w: FleetWatcher, o: { coord: CoordStore; id: number; registryDir: string; wallS: number;
  nextPeriod: () => void }) => Promise<void>): Promise<void> {
  const home = mkTmp('ccrc-gen-headroom-');
  seedRoster(home, DEFAULT_TEST_ROSTER);
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  // The lane runs on the monotonic clock at its period: `nextPeriod` moves it one period on, so a second sweep is due.
  let mono = 1_000_000_000;
  const deps = { ...testDeps(home, async () => ({ ran: true, code: 1, stdout: '', stderr: '' })), cfg, coord, monotonicMs: () => mono };
  const nextPeriod = (): void => { mono += RENEWAL_LANE_PERIOD_MS; };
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
    await run(w, { coord, id: listed.rows[0]!.id, registryDir: cfg.registryDir, wallS: Math.floor(deps.time.clock.wall() / 1000), nextPeriod });
  } finally {
    warn.mockRestore();
    await quietWatcher(w);
    coord.db.close();
  }
}

/** The statusline sidecar the gather reads for `ID`: this context and window, written now. */
function seedUsage(registryDir: string, wallS: number, ctxTokens: number, ctxWindow: number): void {
  const file = usageSidecarPath(registryDir, ID);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ts: wallS, model: 'claude-opus-5-5', ctxTokens, ctxWindow }));
}

describe('the watcher keeps the lane-judged headroom for the fleet assembly (wave 355)', { timeout: 60_000 }, () => {
  it('empty before a pass; after one, every live generation has an answer, and one with no usage reading is unmeasured', async () => {
    await withGeneration(async (w, { id }) => {
      expect(w.currentGenerationHeadroom().size).toBe(0);
      await w.sweepGenerations([], Date.now());
      const map = w.currentGenerationHeadroom();
      expect([...map.keys()]).toEqual([id]);
      expect(map.get(id)?.kind).toBe('unmeasured');
    });
  });

  it('a fresh usage reading comes out as the measured fraction of the hard cap, from the lane\'s own inputs (F4)', async () => {
    await withGeneration(async (w, { id, registryDir, wallS }) => {
      // A 1M window: the cap is HARD_CAP_TOKENS (250k); 100k of context is 0.4 of it. No compactions, a start not resumed.
      seedUsage(registryDir, wallS, 100_000, 1_000_000);
      await w.sweepGenerations([], Date.now());
      expect(w.currentGenerationHeadroom().get(id)).toEqual({ kind: 'measured', fraction: 0.4, row: 'hard-cap' });
    });
  });

  it('a lane that throws after a good pass empties the map: no old fraction is served as measured (F2)', async () => {
    await withGeneration(async (w, { coord, id, registryDir, wallS, nextPeriod }) => {
      seedUsage(registryDir, wallS, 100_000, 1_000_000);
      await w.sweepGenerations([], Date.now());
      expect(w.currentGenerationHeadroom().get(id)?.kind).toBe('measured');
      nextPeriod();
      const gens = vi.spyOn(coord, 'liveGenerations').mockImplementation(() => { throw new Error('locked'); });
      let calls = 0;
      try {
        await w.sweepGenerations([], Date.now());
        calls = gens.mock.calls.length;
      } finally { gens.mockRestore(); }
      expect(calls, 'the lane read the generations and threw').toBeGreaterThan(0);
      expect(w.currentGenerationHeadroom().size).toBe(0);
    });
  });
});
