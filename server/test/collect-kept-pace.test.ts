// Temp-root cleanup spec 2026-12-02 §4.5: a slot only root can empty is retried at most once a day. The decider
// (`collectKeptPace.ts`, L1) reads ccd's journal rows; the collector's pass (`watch.ts`) holds such an id back from every
// ask while its newest `collect` row is `failed quarantine-kept` and younger than a day, and seeds the memory a restart
// lost, so the attention list shows the slot once. FIXTURE HOME ONLY (`collectLaneFixture.ts`): ccd is a scripted model.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  COLLECT_KEPT_RETRY_MS, collectKeptEntry, collectKeptWaits, type CollectKeptRow,
} from '../src/collectKeptPace.js';
import { collectAttentionCauses } from '../src/collectLane.js';
import { CHILD_RECLAIM_SWEEP_MS } from '../src/watch.js';
import { CHILD_RECLAIM_DEFER_CEILING_MS } from '../src/childReclaimSweep.js';
import { parseJournalLine, type JournalRow } from '../src/coord/journalparse.js';
import { collectRig, type CollectRig } from './collectLaneFixture.js';

afterEach(() => { vi.restoreAllMocks(); });

const NOW = 1_790_000_000_000;
const HOUR = 3_600_000;
const row = (sessionId: string, outcome: string, at: number, refusal: string | null = null, act = 'collect'): CollectKeptRow =>
  ({ act, outcome, sessionId, at, refusal, detail: `${outcome} ${refusal ?? ''}` });

describe('collectKeptWaits (L1)', () => {
  it('an id whose newest collect row is a failed quarantine-kept within a day waits, with ccd’s line', () => {
    const w = collectKeptWaits([row('demo-a', 'intent', NOW - 2 * HOUR), row('demo-a', 'failed', NOW - HOUR, 'quarantine-kept')], NOW);
    expect([...w]).toEqual([['demo-a', { at: NOW - HOUR, detail: 'failed quarantine-kept' }]]);
  });

  it('waits exactly a day, and not a millisecond more', () => {
    expect(collectKeptWaits([row('demo-a', 'failed', NOW - COLLECT_KEPT_RETRY_MS, 'quarantine-kept')], NOW).has('demo-a')).toBe(true);
    expect(collectKeptWaits([row('demo-a', 'failed', NOW - COLLECT_KEPT_RETRY_MS - 1, 'quarantine-kept')], NOW).size).toBe(0);
  });

  it('any newer row of the id ends the wait at once; another id’s does not', () => {
    const kept = row('demo-a', 'failed', NOW - 2 * HOUR, 'quarantine-kept');
    expect(collectKeptWaits([kept, row('demo-a', 'refused', NOW - HOUR, 'in-use')], NOW).size).toBe(0);
    expect(collectKeptWaits([kept, row('demo-b', 'done', NOW - HOUR)], NOW).has('demo-a')).toBe(true);
  });

  it('another failure word, another act, no journal and no clock hold nothing back', () => {
    expect(collectKeptWaits([row('demo-a', 'failed', NOW - HOUR, 'probe-unmeasured')], NOW).size).toBe(0);
    expect(collectKeptWaits([row('demo-a', 'failed', NOW - HOUR, 'quarantine-kept', 'reclaim')], NOW).size).toBe(0);
    expect(collectKeptWaits(null, NOW).size).toBe(0);
    expect(collectKeptWaits([row('demo-a', 'failed', NOW - HOUR, 'quarantine-kept')], Number.NaN).size).toBe(0);
  });

  it('the seeded memory is the act’s own terminal answer, listed at once', () => {
    const e = collectKeptEntry({ at: NOW - HOUR, detail: 'removing x failed' },
      { now: { monoMs: 9_000, wallMs: NOW }, gen: 7, passIntervalMs: CHILD_RECLAIM_SWEEP_MS });
    expect(collectAttentionCauses(e)).toEqual([{ kind: 'terminal', word: 'quarantine-kept', detail: 'removing x failed' }]);
  });
});

// ── the lane, on a real coord.db ──────────────────────────────────────────────────────────────────────────────────────

const GEN = '1789000000000000000';
let seq = 0;
const line = (id: string, outcome: string, at: number, refusal?: string): JournalRow =>
  parseJournalLine(JSON.stringify({ uid: `kept.1.${++seq}`, at, act: 'collect', outcome, id,
    detail: 'the quarantine record r is kept: removing slot failed, leaving 3 entries uid 1000 does not own',
    ...(refusal === undefined ? {} : { refusal }) }));
let cursor = 0;
const ingest = (r: CollectRig, rows: JournalRow[]): void => {
  cursor += 100;
  r.coord.ingestJournal({ gen: GEN, rows, cursor, size: cursor, at: 9 });
};

describe('the collector’s pass holds a kept slot back for a day', () => {
  it('after a restart: never asked while the failure is younger than a day, listed once, asked again after it', async () => {
    const r = await collectRig();
    r.pastHoldOff();
    r.witness('demo-kept');
    r.witness('demo-free');
    ingest(r, [line('demo-kept', 'failed', r.now() - HOUR, 'quarantine-kept')]);
    r.next();
    await r.pass();
    await r.settled();
    expect(r.audits('demo-kept')).toEqual([]);
    expect(r.audits('demo-free').length, 'another id is asked as before').toBeGreaterThan(0);
    const listed = (await r.attention()).filter((a) => a.kind === 'collect' && a.sessionId === 'demo-kept');
    expect(listed.map((a) => (a.kind === 'collect' ? a.word : null))).toEqual(['quarantine-kept']);
    expect(listed[0]?.kind === 'collect' ? listed[0].sentence : '').toContain('3 entries uid 1000 does not own');
    // Hours later, long past the lane's own terminal pace (at most four hours), it is still not asked.
    r.advance(20 * HOUR);
    for (let i = 0; i < 3; i += 1) { r.next(); await r.pass(); await r.settled(); }
    expect(r.audits('demo-kept')).toEqual([]);
    // A day after the failure the slot is asked again.
    r.advance(4 * HOUR);
    await r.passesUntil(() => r.audits('demo-kept').length > 0);
  });

  it('a newer row of the id ends the wait at once: only the lane’s own terminal pace (its first, the ceiling) stands', async () => {
    const r = await collectRig();
    r.pastHoldOff();
    r.witness('demo-kept');
    ingest(r, [line('demo-kept', 'failed', r.now() - 2 * HOUR, 'quarantine-kept')]);
    r.next();
    await r.pass();
    await r.settled();
    expect(r.audits('demo-kept')).toEqual([]);
    ingest(r, [line('demo-kept', 'refused', r.now() - HOUR, 'in-use')]);
    const passes = await r.passesUntil(() => r.audits('demo-kept').length > 0);
    expect(passes * CHILD_RECLAIM_SWEEP_MS).toBeLessThanOrEqual(CHILD_RECLAIM_DEFER_CEILING_MS + CHILD_RECLAIM_SWEEP_MS);
  });
});
