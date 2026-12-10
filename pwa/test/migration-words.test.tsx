// Final review F4 and F5b: the report's failure lists reach the console. `report.failed`, `failure`, `rateLimited`, the re-read
// answers and a Put back's give-ups were sent but never drawn. Neutral fixtures: AAA-n.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { MigrationView } from '../../shared/plan';
import { MigrationBody } from '../src/ledgers/MigrationBody';
import { RATE_LIMITED_WORDS, REPORT_LISTS, reportLists } from '../src/ledgers/migrationWords';

afterEach(cleanup);

type Report = NonNullable<MigrationView['report']>;
const BASE: Report = { skipped: [], waiting: [], movedSince: [], milestonesLeft: [] };
const COUNTS = { created: 0, moved: 1, closed: 0, left: 0, skipped: 0 };

describe('the report lists (final review F4, F5b)', () => {
  it('lists the failed issues with their word, the build failure, the rate limit and the re-read answers, each only when it holds something', () => {
    expect(reportLists(BASE)).toEqual([]);
    const lists = reportLists({
      ...BASE,
      failed: [{ identifier: 'AAA-3', word: 'linear-invalid', at: 4 }, { identifier: 'AAA-5', word: 'timeout', at: 5 }],
      failure: { word: 'linear-invalid', object: 'epic:e-2', at: 6 },
      rateLimited: true,
      reread: { 'AAA-9': 'reopened', 'AAA-8': 'unknown', 'AAA-7': 'closed' },
      putBackFailed: [{ identifier: 'AAA-2', word: 'linear-invalid', at: 7 }],
    });
    const by = Object.fromEntries(lists.map((l) => [l.key, l.items]));
    expect(by['failed']).toEqual(['AAA-3: linear-invalid', 'AAA-5: timeout']);
    expect(by['failure']).toEqual(['epic:e-2: linear-invalid']);
    expect(by['rateLimited']).toEqual([RATE_LIMITED_WORDS]);
    expect(by['reopened']).toEqual(['AAA-9']);
    expect(by['unknown']).toEqual(['AAA-8']);
    expect(by['putBackFailed']).toEqual(['AAA-2: linear-invalid']);
    expect(Object.keys(by).length).toBe(6);
  });
  it('draws them in the order the list names', () => {
    const { container } = render(<MigrationBody kind="report" counts={COUNTS} entries={[]} report={{
      ...BASE, skipped: ['AAA-1'], failed: [{ identifier: 'AAA-3', word: 'linear-invalid', at: 4 }], rateLimited: true,
      putBackFailed: [{ identifier: 'AAA-2', word: 'linear-invalid', at: 7 }],
    }} />);
    expect([...container.querySelectorAll('[data-report-list]')].map((l) => l.getAttribute('data-report-list'))).toEqual(['failed', 'rateLimited', 'skipped', 'putBackFailed']);
    expect(container.querySelector('[data-report-list="failed"]')!.textContent).toContain('AAA-3: linear-invalid');
    expect(container.querySelector('[data-report-list="putBackFailed"]')!.textContent).toContain('AAA-2: linear-invalid');
  });
  it('every list key has a reader, so none is left undrawn', () => {
    const full: Report = {
      skipped: ['s'], waiting: ['w'], movedSince: ['m'], milestonesLeft: ['k'], unrelated: ['u'], taken: ['t'],
      failed: [{ identifier: 'f', word: 'x', at: 1 }], failure: { word: 'x', object: 'o', at: 1 }, rateLimited: true,
      reread: { r: 'reopened', n: 'unknown' }, putBackFailed: [{ identifier: 'p', word: 'x', at: 1 }],
    };
    expect(reportLists(full).map((l) => l.key)).toEqual(REPORT_LISTS.map((l) => l.key));
  });
});
