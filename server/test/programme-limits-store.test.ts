// Programme limits (2026-12-07 spec §2.1, §2.6): the limits record, the mode and the shadow journal, over a real store.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { DEFAULT_LIMITS } from '../../shared/programme-limits.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => removeTmpFixtures());

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-limits-store-'), '.ccrc', 'coord.db')));

describe('the limits record and the mode', () => {
  it('a fresh database reads the defaults and shadow', () => {
    const c = store();
    expect(c.programmeLimits('p')).toEqual(DEFAULT_LIMITS);
    expect(c.programmeLimitsIsDefault('p')).toBe(true);
    expect(c.limitsMode()).toBe('shadow');
  });

  it('a set then read round-trips, per programme', () => {
    const c = store();
    const l = { reviewSoft: 2, reviewHard: 4, parallelEpics: 1, idleWarnDays: 3, idleCloseDays: 10 };
    c.setProgrammeLimits('p', l, 'device-a', 100);
    expect(c.programmeLimits('p')).toEqual(l);
    expect(c.programmeLimitsIsDefault('p')).toBe(false);
    expect(c.programmeLimits('q')).toEqual(DEFAULT_LIMITS);
    c.setLimitsMode('on', 5);
    expect(c.limitsMode()).toBe('on');
  });

  it('a corrupt mode token reads shadow', () => {
    const c = store();
    c.db.prepare("UPDATE programme_limits_settings SET choice = 'armed' WHERE id = 1").run();
    expect(c.limitsMode()).toBe('shadow');
    c.db.prepare('DELETE FROM programme_limits_settings').run();
    expect(c.limitsMode()).toBe('shadow');
  });

  it('a read that fails gives the defaults and shadow, never a throw', () => {
    const c = store();
    c.db.exec('DROP TABLE programme_limits; DROP TABLE programme_limits_settings');
    expect(c.programmeLimits('p')).toEqual(DEFAULT_LIMITS);
    expect(c.limitsMode()).toBe('shadow');
  });
});

describe('the shadow journal', () => {
  it('the same key twice keeps one row with the newer time', () => {
    const c = store();
    c.recordLimitWould({ program: 'p', door: 'review-open', code: 'review-extension-needed', subject: '7', at: 10 });
    c.recordLimitWould({ program: 'p', door: 'review-open', code: 'review-extension-needed', subject: '7', at: 20 });
    const rows = c.db.prepare('SELECT at FROM programme_limit_would').all() as { at: number }[];
    expect(rows).toEqual([{ at: 20 }]);
  });

  it('counts are by word, bounded by the since time and the programme', () => {
    const c = store();
    c.recordLimitWould({ program: 'p', door: 'review-open', code: 'review-ceiling', subject: '1', at: 5 });
    c.recordLimitWould({ program: 'p', door: 'work-open', code: 'epic-parallel-limit', subject: '2', at: 50 });
    c.recordLimitWould({ program: 'p', door: 'work-open', code: 'epic-parallel-limit', subject: '3', at: 60 });
    c.recordLimitWould({ program: 'q', door: 'work-open', code: 'epic-parallel-limit', subject: '4', at: 60 });
    const n = c.limitWouldCounts('p', 10);
    expect(n['epic-parallel-limit']).toBe(2);
    expect(n['review-ceiling']).toBe(0);
    expect(Object.keys(n).sort()).toEqual(['epic-parallel-limit', 'follow-up-epic', 'follow-up-needs-run', 'review-ceiling',
      'review-extension-needed', 'review-lift-retired']);
  });
});

describe('the migration', () => {
  it('adds plan_tickets.fromRun, review_cap.extensions and run_close_settings.idle with their defaults', () => {
    const c = store();
    const cols = (t: string) => (c.db.prepare(`PRAGMA table_info(${t})`).all() as { name: string; dflt_value: string | null }[]);
    expect(cols('plan_tickets').find((x) => x.name === 'fromRun')).toBeDefined();
    expect(cols('review_cap').find((x) => x.name === 'extensions')?.dflt_value).toBe('0');
    expect(c.db.prepare('SELECT idle FROM run_close_settings WHERE id = 1').get()).toEqual({ idle: 'shadow' });
    expect(cols('run_close_idle_warnings').map((x) => x.name)).toEqual(['runId', 'stretchFrom', 'warnedAt', 'deliveryId']);
  });
});
