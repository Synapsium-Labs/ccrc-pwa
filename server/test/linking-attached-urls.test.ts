// Linear-hierarchy wave 8 (the attached-issues capture, #3123): the URL source. The capture, and later the wiring of the
// attached-issues read, asks Linear about this repository's recent merged pull requests; their URLs come from the rows the pull
// request sweep already read (`ccd pr-state --project`), never from a caller. Neutral data: `owner/repo`.
import { describe, expect, it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ATTACHED_URLS_MAX, mergedPullUrls } from '../src/linking/attachedUrls.js';
import { ATTACHED_URLS_MAX as READER_MAX } from '../src/linking/attachedIssues.js';
import { Bus } from '../src/bus.js';
import type { Runner } from '../src/exec.js';
import { FleetWatcher } from '../src/watch.js';
import { testDeps, withFakeClock } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';

const url = (n: number): string => `https://github.com/owner/repo/pull/${n}`;
const merged = (n: number, at: string) => ({ number: n, state: 'MERGED', url: url(n), mergedAt: at });

describe('mergedPullUrls', () => {
  it('keeps only merged rows with a pull request URL, newest merge first', () => {
    const rows = [
      merged(1, '2026-12-01T10:00:00Z'),
      { number: 2, state: 'OPEN', url: url(2), mergedAt: null },
      { number: 3, state: 'CLOSED', url: url(3), mergedAt: null },
      merged(4, '2026-12-03T10:00:00Z'),
      merged(5, '2026-12-02T10:00:00Z'),
    ];
    expect(mergedPullUrls(rows)).toEqual([url(4), url(5), url(1)]);
  });

  it('counts a pull request two lines carry once', () => {
    expect(mergedPullUrls([merged(1, '2026-12-01T10:00:00Z'), merged(1, '2026-12-01T10:00:00Z')])).toEqual([url(1)]);
  });

  it('keeps at most ATTACHED_URLS_MAX, the reader\'s own bound', () => {
    expect(ATTACHED_URLS_MAX).toBe(READER_MAX);
    const rows = Array.from({ length: 15 }, (_, i) => merged(i + 1, `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z`));
    const out = mergedPullUrls(rows);
    expect(out).toHaveLength(ATTACHED_URLS_MAX);
    expect(out[0]).toBe(url(15));
  });

  it('refuses a URL outside a GitHub pull request\'s shape, and a row with no URL', () => {
    const rows = [
      { number: 1, state: 'MERGED', url: 'https://example.com/owner/repo/pull/1', mergedAt: '2026-12-01T10:00:00Z' },
      { number: 2, state: 'MERGED', url: 'https://github.com/owner/repo/issues/2', mergedAt: '2026-12-01T10:00:00Z' },
      { number: 3, state: 'MERGED', mergedAt: '2026-12-01T10:00:00Z' },
      { number: 4, state: 'MERGED', url: `${url(4)} `, mergedAt: '2026-12-01T10:00:00Z' },
      merged(5, '2026-12-01T10:00:00Z'),
    ];
    expect(mergedPullUrls(rows)).toEqual([url(5)]);
  });

  it('places a merged row with no merge time after every dated one', () => {
    expect(mergedPullUrls([{ state: 'MERGED', url: url(1) }, merged(2, '2026-12-01T10:00:00Z')])).toEqual([url(2), url(1)]);
  });

  it('no rows is no URLs', () => {
    expect(mergedPullUrls([])).toEqual([]);
  });
});

describe('the PR sweep keeps each project\'s merged pull request URLs (FleetWatcher.mergedPullUrlsOf)', () => {
  /** One workspace row of project `demo` under a fixture HOME, as `pr-sweep.test.ts` seeds one. */
  const seed = (id: string): string => {
    const home = mkTmp('ccrc-attached-urls-');
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    for (const [f, v] of [['uuid', `u-${id}`], ['wrapper', 'claude'], ['workdir', `/w/${id}`], ['project', 'demo'],
      ['workspace', id.slice('demo-'.length)], ['branch', `ws/${id}`], ['base', 'origin/main']] as const) {
      writeFileSync(path.join(reg, `${id}.${f}`), v);
    }
    return home;
  };
  const line = (id: string): string => JSON.stringify({
    id, project: 'demo', repo: 'owner/repo', branch: `ws/${id}`, base: 'origin/main', baseShort: 'main',
    tip: 'f'.repeat(40), ahead: 0, dirty: 0, commits: [], template: null,
    rows: [
      { number: 42, state: 'MERGED', headRefName: `ws/${id}`, mergedAt: '2026-12-01T10:00:00Z', url: url(42), title: 't', ours: true },
      { number: 43, state: 'OPEN', headRefName: `ws/${id}`, mergedAt: null, url: url(43), title: 't', ours: true },
    ],
    phase: 'merged', number: 42, checkedAt: 1785300000000, reason: null,
  });
  const runner = (prOut: string): Runner => async (_cmd, args) => {
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
    if (args[0] === 'pr-state') return { ran: true, code: 0, stdout: prOut, stderr: '' };
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };

  it('is null before the sweep read the project, and the merged URLs of its rows after', async () => {
    const home = seed('demo-quiet-basin');
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock(testDeps(home, runner(line('demo-quiet-basin')))), new Bus(), 10_000));
    expect(w.mergedPullUrlsOf('demo')).toBeNull();
    await w.tick();
    await vi.waitFor(() => expect(w.mergedPullUrlsOf('demo')).toEqual([url(42)]));
    expect(w.mergedPullUrlsOf('other')).toBeNull();
    w.stop();
  });
});
