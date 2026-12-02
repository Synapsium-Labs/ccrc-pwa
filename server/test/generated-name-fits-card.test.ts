// A generated workspace name keeps its random tail on the fleet card (plan 2026-12-02-unique-session-names.md).
//
// ccd draws `<adjective>-<noun>-<tail>` (`ccd/ccd#_ws_slug_new`), and a session is called by its branch, `ws/<slug>`,
// until the naming lane renames it (`sessionLabel`). Below the desk the card shortens a name by whole tokens
// (`pwa/src/fleet/sessionFacts.ts#shortenByToken`, which returns a text no longer than its budget whole), to NAME_BUDGET,
// and beside the coordinator cell to NAME_BUDGET - ROLE_CELL_CHARS. A generated name that did not fit would lose its
// LAST token, the tail, and two sessions would read the same.
//
// It lives in the server suite, not the PWA's, because it reads `ccd/ccd`, which the PWA suite never reads
// (`ci-reach-census.test.ts`): a change to ccd's word lists alone must still run it. It reads the PWA's two budgets
// as text, so a reshaped constant reds here rather than passing unread.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CCD } from './ccdWsHelpers.js';

const root = path.join(import.meta.dirname, '..', '..');
const ccd = readFileSync(CCD, 'utf8');
const facts = readFileSync(path.join(root, 'pwa', 'src', 'fleet', 'sessionFacts.ts'), 'utf8');

const words = (name: string): string[] => {
  const m = new RegExp(`^${name}=\\(([a-z ]+)\\)$`, 'm').exec(ccd);
  expect(m, `${name} in ccd/ccd in its one-line form`).not.toBeNull();
  return m![1]!.split(' ');
};

describe('the longest generated name fits the card whole', () => {
  it('as a branch, under the name budget and beside the coordinator cell', () => {
    const budget = /^export const NAME_BUDGET = (\d+);$/m.exec(facts);
    const cell = /^export const ROLE_CELL_CHARS = (\d+) \+ '([^']*)'\.length;$/m.exec(facts);
    expect(budget, 'NAME_BUDGET in sessionFacts.ts in its one-line form').not.toBeNull();
    expect(cell, 'ROLE_CELL_CHARS in sessionFacts.ts in its one-line form').not.toBeNull();
    const nameBudget = Number(budget![1]);
    const beside = nameBudget - (Number(cell![1]) + cell![2]!.length);
    const adj = words('WS_ADJ');
    const noun = words('WS_NOUN');
    expect(adj).toHaveLength(12);
    expect(noun).toHaveLength(12);
    const longest = (xs: string[]): string => xs.reduce((a, b) => (b.length > a.length ? b : a));
    const branch = `ws/${longest(adj)}-${longest(noun)}-zzzz`;
    expect(branch.length, `${branch} under the card's name budget`).toBeLessThanOrEqual(nameBudget);
    expect(branch.length, `${branch} beside the coordinator cell`).toBeLessThanOrEqual(beside);
  });
});
