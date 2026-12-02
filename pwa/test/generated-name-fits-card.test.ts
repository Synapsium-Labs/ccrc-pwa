// A generated workspace name keeps its random tail on the fleet card (plan 2026-12-02-unique-session-names.md).
//
// ccd draws `<adjective>-<noun>-<tail>` (`ccd/ccd#_ws_slug_new`), and a session is called by its branch, `ws/<slug>`,
// until the naming lane renames it (`sessionLabel`). Below the desk the card shortens a name by whole tokens
// (`shortenByToken`, NAME_BUDGET), and beside the coordinator cell to what is left of it. A generated name that did
// not fit would lose its LAST token, the tail, and two sessions would read the same. This reads the word lists out of
// the shipped ccd, so lengthening a word there reds this file.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NAME_BUDGET, ROLE_CELL_CHARS, shortenByToken } from '../src/fleet/sessionFacts';

const ccd = readFileSync(path.join(import.meta.dirname, '..', '..', 'ccd', 'ccd'), 'utf8');

const words = (name: string): string[] => {
  const m = new RegExp(`^${name}=\\(([a-z ]+)\\)$`, 'm').exec(ccd);
  expect(m, `${name} in ccd/ccd in its one-line form`).not.toBeNull();
  return m![1]!.split(' ');
};

describe('the longest generated name fits the card whole', () => {
  it('as a branch, under the name budget and beside the coordinator cell', () => {
    const adj = words('WS_ADJ');
    const noun = words('WS_NOUN');
    expect(adj).toHaveLength(12);
    expect(noun).toHaveLength(12);
    const longest = (xs: string[]): string => xs.reduce((a, b) => (b.length > a.length ? b : a));
    const branch = `ws/${longest(adj)}-${longest(noun)}-zzzz`;
    expect(shortenByToken(branch, NAME_BUDGET)).toBe(branch);
    expect(shortenByToken(branch, NAME_BUDGET - ROLE_CELL_CHARS)).toBe(branch);
  });
});
