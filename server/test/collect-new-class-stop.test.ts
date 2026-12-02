// Temp-root cleanup spec 2026-12-02 §7, the stop's server half: the decider (`collectNewClassStop.ts`, L1), the latch's
// column and its one writer (`collect_lane_settings.newClassStop`, migration and store), the pass (`collectNewClassStopLane.ts`,
// L4: one Waiting on you item and one push), the executor's hold on a root only the relaxed rule released, and the audit
// reader's `newClass`. FIXTURE coord.db files only; no ccd runs here.
import { describe, it, expect, vi, afterEach } from 'vitest';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  COLLECT_NEW_CLASS_BOX_CAUSE, COLLECT_NEW_CLASS_WINDOW_MS, collectNewClassCause, collectNewClassHolds, collectNewClassMoves,
  collectNewClassStop, type CollectNewClassRow,
} from '../src/collectNewClassStop.js';
import { CollectNewClassStopLane } from '../src/collectNewClassStopLane.js';
import { collectOpenRunHold } from '../src/coord/collectTempRoot.js';
import { parseCollectAudit } from '../src/collectLane.js';
import { CoordStore } from '../src/coord/store.js';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { parseJournalLine, type JournalRow } from '../src/coord/journalparse.js';
import { NotifyLog, type NotifyEvent } from '../src/notifylog.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { parseItemAction } from '../../shared/ledgers.js';
import { mkTmp } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); });

const NOW = 1_790_000_000_000;
const HOUR = 3_600_000;
const row = (outcome: string, at: number, refusal: string | null, tx: string | null = null, act = 'collect'): CollectNewClassRow =>
  ({ act, outcome, at, refusal, tx });
const back = (at: number, word = 'in-use'): CollectNewClassRow => row('refused', at, word, `tx-${at}`);

describe('collectNewClassCause (L1)', () => {
  it('a leaf moved back twice in the window for an in-use or containment reason is a cause; once is not', () => {
    expect(collectNewClassCause([back(NOW - 2 * HOUR)], 0)).toBeNull();
    expect(collectNewClassCause([back(NOW - 2 * HOUR), back(NOW - HOUR, 'containment-unproven')], 0))
      .toBe('a collection moved a temp root back after its move 2 times within a day (in-use, containment-unproven)');
  });

  it('a refusal with no intent (before any move), another word, another act or an older row is no move back', () => {
    expect(collectNewClassCause([row('refused', NOW, 'in-use'), row('refused', NOW, 'in-use')], 0)).toBeNull();
    expect(collectNewClassCause([back(NOW, 'registered'), back(NOW, 'registered')], 0)).toBeNull();
    expect(collectNewClassCause([row('refused', NOW, 'in-use', 't1', 'reclaim'), row('refused', NOW, 'in-use', 't2', 'reclaim')], 0)).toBeNull();
    expect(collectNewClassCause([back(NOW - 2 * HOUR), back(NOW)], NOW - HOUR)).toBeNull();
  });

  it('a refusal word the collector does not know is a cause at once; a known word is not', () => {
    expect(collectNewClassCause([row('refused', NOW, 'frobnicated')], 0))
      .toBe('ccd answered the temp-root collector with a word it does not know (frobnicated)');
    expect(collectNewClassCause([row('refused', NOW, 'quarantine-kept'), row('refused', NOW, 'paused')], 0)).toBeNull();
  });
});

describe('collectNewClassStop (L1)', () => {
  const twice = [back(NOW - 2 * HOUR), back(NOW - HOUR)];
  it('the box latch alone is a cause, and nothing is written', () => {
    expect(collectNewClassStop({ boxLatch: true, stored: { kind: 'clear', since: null }, rows: [], nowMs: NOW }))
      .toEqual({ write: null, causes: [COLLECT_NEW_CLASS_BOX_CAUSE] });
  });

  it('a server cause over a clear latch is written and stands', () => {
    const p = collectNewClassStop({ boxLatch: false, stored: { kind: 'clear', since: null }, rows: twice, nowMs: NOW });
    expect(p.write).toMatch(/moved a temp root back/);
    expect(p.causes).toEqual([p.write]);
  });

  it('rows before the last clear, or older than a day, are not counted again', () => {
    expect(collectNewClassStop({ boxLatch: false, stored: { kind: 'clear', since: NOW - 90 * 60_000 }, rows: twice, nowMs: NOW }).write).toBeNull();
    expect(collectNewClassStop({ boxLatch: false, stored: { kind: 'clear', since: null }, rows: twice,
      nowMs: NOW - HOUR + COLLECT_NEW_CLASS_WINDOW_MS + 1 }).write).toBeNull();
  });

  it('a stored stop stands without rows and writes nothing more', () => {
    expect(collectNewClassStop({ boxLatch: true, stored: { kind: 'stopped', cause: 'c', at: NOW - HOUR }, rows: null, nowMs: NOW }))
      .toEqual({ write: null, causes: [COLLECT_NEW_CLASS_BOX_CAUSE, 'c'] });
  });

  it('an unmeasured listing or an unreadable latch moves no item', () => {
    expect(collectNewClassStop({ boxLatch: null, stored: { kind: 'clear', since: null }, rows: [], nowMs: NOW }).causes).toBeNull();
    expect(collectNewClassStop({ boxLatch: false, stored: { kind: 'unreadable', detail: 'x' }, rows: [], nowMs: NOW }).causes).toBeNull();
  });

  it('the moves: settle on no cause, raise once, nothing unmeasured', () => {
    expect(collectNewClassMoves([], [4, 5])).toEqual({ settle: [4, 5], raise: false });
    expect(collectNewClassMoves(['c'], [])).toEqual({ settle: [], raise: true });
    expect(collectNewClassMoves(['c'], [4])).toEqual({ settle: [], raise: false });
    expect(collectNewClassMoves(null, [4])).toEqual({ settle: [], raise: false });
  });

  it('the hold stands while the latch stands or cannot be read', () => {
    expect(collectNewClassHolds({ kind: 'clear', since: null })).toBe(false);
    expect(collectNewClassHolds({ kind: 'stopped', cause: 'c', at: 1 })).toBe(true);
    expect(collectNewClassHolds({ kind: 'unreadable', detail: 'x' })).toBe(true);
  });

  it('the item’s action reads back', () => {
    expect(parseItemAction(JSON.stringify({ verb: 'temp-cleanup-stop' }))).toEqual({ verb: 'temp-cleanup-stop' });
  });
});

// ── the column, its migration and its one writer ───────────────────────────────────────────────────────────────────

const fresh = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-new-class-stop-'), '.ccrc', 'coord.db')));

describe('collect_lane_settings.newClassStop', () => {
  it('is one entry of two nullable columns, after the switch’s table', () => {
    const slot = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN newClassStop TEXT'));
    expect(slot).toBeGreaterThan(MIGRATIONS.findIndex((m) => /CREATE TABLE collect_lane_settings\b/.test(m)));
    expect(MIGRATIONS.filter((m) => m.includes('newClassStop')).length).toBe(1);
    expect(MIGRATIONS[slot]).toContain('ADD COLUMN newClassStopAt INTEGER');
  });

  it('reads clear on a new database; the first stop stands; a clear stamps its instant', () => {
    const c = fresh();
    expect(c.collectNewClassStopRead()).toEqual({ kind: 'clear', since: null });
    expect(c.writeCollectNewClassStop({ kind: 'stop', cause: 'first' }, NOW)).toBe(true);
    expect(c.writeCollectNewClassStop({ kind: 'stop', cause: 'second' }, NOW + 1)).toBe(false);
    expect(c.collectNewClassStopRead()).toEqual({ kind: 'stopped', cause: 'first', at: NOW });
    expect(c.writeCollectNewClassStop({ kind: 'clear' }, NOW + 2)).toBe(true);
    expect(c.collectNewClassStopRead()).toEqual({ kind: 'clear', since: NOW + 2 });
  });

  it('never touches the switch’s own row: choice and generation stand', () => {
    const c = fresh();
    const before = c.collectLaneRow();
    c.writeCollectNewClassStop({ kind: 'stop', cause: 'c' }, NOW);
    expect(c.collectLaneRow()).toEqual(before);
  });

  it('a value that is not a cause and an instant reads unreadable, never clear', () => {
    const p = path.join(mkTmp('ccrc-new-class-stop-raw-'), '.ccrc', 'coord.db');
    const c = new CoordStore(openCoordDb(p));
    const raw = new DatabaseSync(p);
    raw.exec("UPDATE collect_lane_settings SET newClassStop = 'c', newClassStopAt = NULL WHERE id = 1");
    raw.close();
    expect(c.collectNewClassStopRead().kind).toBe('unreadable');
  });
});

// ── the pass, on a real coord.db ─────────────────────────────────────────────────────────────────────────────────────

const GEN = '1789500000000000000';
let seq = 0;
const line = (outcome: string, at: number, refusal: string, tx?: string): JournalRow =>
  parseJournalLine(JSON.stringify({ uid: `ncs.1.${++seq}`, at, act: 'collect', outcome, id: 'demo-a', refusal,
    ...(tx === undefined ? {} : { tx }) }));

async function lane() {
  const home = mkTmp('ccrc-new-class-lane-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const notices: NotifyEvent[] = [];
  const record = notifyLog.record.bind(notifyLog);
  notifyLog.record = (e) => { const ev = record(e); if (ev.kind === 'coord') notices.push(ev); return ev; };
  let clock = NOW;
  const make = () => new CollectNewClassStopLane(() => ({ coord, notifyLog }), () => clock);
  let cursor = 0;
  const ingest = (rows: JournalRow[]): void => { cursor += 100; coord.ingestJournal({ gen: GEN, rows, cursor, size: cursor, at: 9 }); };
  const open = () => coord.itemsFor(OVERLORD_PROJECT, clock).open.filter((i) => i.action?.verb === 'temp-cleanup-stop');
  return { coord, notices, make, ingest, open, tick: (ms: number) => { clock += ms; }, now: () => clock };
}

describe('the pass: one item and one push, settled when neither stop stands', () => {
  it('the box latch in the listing raises one item and one push; a second pass and a restart raise nothing; gone, it settles', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = await lane();
    const l = s.make();
    l.pass(['leaf-newclass-stop', 'demo-a.child']);
    expect(s.open().map((i) => i.why)).toEqual([`Temp-root cleanup fell back to the strict rule: ${COLLECT_NEW_CLASS_BOX_CAUSE}.`]);
    expect(s.notices.map((n) => n.title)).toEqual(['Temp-root cleanup fell back to the strict rule']);
    expect(s.notices[0]?.body).toContain('Tap Live in Settings to resume once you have looked.');
    l.pass(['leaf-newclass-stop']);
    s.make().pass(['leaf-newclass-stop']);
    expect(s.open()).toHaveLength(1);
    expect(s.notices).toHaveLength(1);
    s.tick(60_000);
    l.pass(['demo-a.child']);
    expect(s.open()).toEqual([]);
    expect(s.notices).toHaveLength(1);
  });

  it('two move-backs write the server’s latch and raise; it stands after the rows age out, until a clear', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = await lane();
    s.ingest([line('intent', NOW - 3 * HOUR, 'x', 'a'), line('refused', NOW - 3 * HOUR, 'in-use', 'a'),
      line('refused', NOW - 2 * HOUR, 'containment-unproven', 'b')]);
    s.make().pass([]);
    expect(s.coord.collectNewClassStopRead()).toMatchObject({ kind: 'stopped', at: NOW });
    expect(s.open()).toHaveLength(1);
    s.tick(2 * COLLECT_NEW_CLASS_WINDOW_MS);
    s.make().pass([]);
    expect(s.open(), 'the latch stands until the operator clears it').toHaveLength(1);
    s.coord.writeCollectNewClassStop({ kind: 'clear' }, s.now());
    s.make().pass([]);
    expect(s.open()).toEqual([]);
  });

  it('a clear is not undone by the rows it was cleared over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const s = await lane();
    s.ingest([line('refused', NOW - 2 * HOUR, 'in-use', 'a'), line('refused', NOW - HOUR, 'in-use', 'b')]);
    s.make().pass([]);
    s.coord.writeCollectNewClassStop({ kind: 'clear' }, s.now());
    s.tick(60_000);
    s.make().pass([]);
    expect(s.coord.collectNewClassStopRead().kind).toBe('clear');
    expect(s.open()).toEqual([]);
  });
});

// ── the executor's hold, and the reader's key ────────────────────────────────────────────────────────────────────────

describe('the hold (g): a root only the relaxed rule released waits while the server stop stands', () => {
  const doc = { resume: 'moved', witnessRun: null, witnessAt: null } as const;
  it('held while the latch stands; clear, or a root an old rule released, is not held by it', () => {
    const c = fresh();
    expect(collectOpenRunHold(c, 'demo-a', { ...doc, newClass: true })).toEqual({ kind: 'clear' });
    c.writeCollectNewClassStop({ kind: 'stop', cause: 'two move-backs' }, NOW);
    expect(collectOpenRunHold(c, 'demo-a', { ...doc, newClass: true })).toMatchObject({ kind: 'held', why: 'new-class-stop' });
    expect(collectOpenRunHold(c, 'demo-a', doc)).toEqual({ kind: 'clear' });
  });
});

describe('parseCollectAudit reads newClass', () => {
  const ID = 'project-a-quiet-reef';
  const doc = (extra: object): string => JSON.stringify({ session: ID, mode: 'collect', exists: true,
    collect: { leaf: `/h/.cc-tmp/${ID}`, witness: { dev: '1', ino: '2', btime: '3', run: '7', at: '1791470480213' } },
    ...extra, verdict: 'collectable', detail: '', token: 'c'.repeat(64) });
  it('present: carried; absent or not true: no key', () => {
    expect(parseCollectAudit(ID, true, doc({ newClass: true }), '')).toMatchObject({ kind: 'collectable', newClass: true });
    expect(parseCollectAudit(ID, true, doc({}), '')).not.toHaveProperty('newClass');
    expect(parseCollectAudit(ID, true, doc({ newClass: 'yes' }), '')).not.toHaveProperty('newClass');
  });
});
