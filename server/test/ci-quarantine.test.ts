// Fast-merge plan PR 1, task 1.3 (spec 2026-12-10 §5): `.github/ci/quarantine.json` keeps known flakes from blocking,
// and stays short and dated. The committed list must hold `retry.mjs`'s `checkQuarantine`: at most 10 entries, each a
// file that exists in a shard's package, an issue `#<digits>`, a reason, and an `expires` no more than 14 days after
// `added`, with nothing listed twice. An entry past its expiry is not a red here: `retry.mjs` ignores it, so the test
// blocks again, and nothing turns red on a calendar date.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkQuarantine, MAX_QUARANTINE_DAYS, MAX_QUARANTINE_ENTRIES } from '../../.github/ci/retry.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIST = path.join(REPO, '.github', 'ci', 'quarantine.json');
const exists = (f: string): boolean => existsSync(path.join(REPO, f));

const ok = { file: 'server/test/ci-retry.test.ts', issue: '#1', added: '2026-12-01', expires: '2026-12-15', reason: 'a timing flake' };

describe('quarantine.json', () => {
  it('the committed list holds every rule', () => {
    const entries = JSON.parse(readFileSync(LIST, 'utf8'));
    expect(checkQuarantine(entries, { exists })).toEqual([]);
  });

  it('the bounds are 10 entries and 14 days', () => {
    expect(MAX_QUARANTINE_ENTRIES).toBe(10);
    expect(MAX_QUARANTINE_DAYS).toBe(14);
  });

  it('a 14-day entry holds and a 15-day entry is red', () => {
    expect(checkQuarantine([{ ...ok, expires: '2026-12-15' }], { exists })).toEqual([]);
    expect(checkQuarantine([{ ...ok, expires: '2026-12-16' }], { exists }).join('\n')).toMatch(/15 days from added to expires/);
    expect(checkQuarantine([{ ...ok, expires: '2026-11-30' }], { exists }).join('\n')).toMatch(/before added/);
  });

  it('a missing file is red, and so is a file in no shard\'s package', () => {
    expect(checkQuarantine([{ ...ok, file: 'server/test/no-such.test.ts' }], { exists }).join('\n')).toMatch(/does not exist/);
    expect(checkQuarantine([{ ...ok, file: 'agent/test/a.test.ts' }], { exists: () => true }).join('\n')).toMatch(/in no shard's package/);
  });

  it('an 11th entry is red; ten are fine', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...ok, test: `case ${i}` }));
    expect(checkQuarantine(many(10), { exists })).toEqual([]);
    expect(checkQuarantine(many(11), { exists }).join('\n')).toMatch(/11 entries: at most 10/);
  });

  it('an issue that is not #<digits>, a missing reason, a bad date and a duplicate are each red', () => {
    for (const [bad, why] of [
      [{ ...ok, issue: '4622' }, /issue must be/],
      [{ ...ok, issue: 'https://example.invalid/1' }, /issue must be/],
      [{ ...ok, reason: ' ' }, /no reason/],
      [{ ...ok, added: '2026-12-1' }, /added must be/],
      [{ ...ok, test: '' }, /test, when given/],
    ] as const) {
      expect(checkQuarantine([bad], { exists }).join('\n'), JSON.stringify(bad)).toMatch(why);
    }
    expect(checkQuarantine([ok, ok], { exists }).join('\n')).toMatch(/listed twice/);
    expect(checkQuarantine([ok, { ...ok, test: 'one case' }], { exists }), 'a file and one of its cases are two entries').toEqual([]);
    expect(checkQuarantine({}, { exists })).toEqual(['the quarantine list is not a JSON array']);
  });

  it('an expired entry is not a red (it is ignored at run time, so its file blocks again)', () => {
    expect(checkQuarantine([{ ...ok, added: '2020-01-01', expires: '2020-01-10' }], { exists })).toEqual([]);
  });
});
