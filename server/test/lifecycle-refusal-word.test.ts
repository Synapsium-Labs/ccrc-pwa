// The journal's own refusal copy, and the ONE property that keeps it from
// becoming a second, drifting copy of `wsaudit.ts`'s SENTENCES: the two maps
// are DISJOINT. A token with a word in both is exactly the shape the
// `branch-drift` -> `registry-branch-drift` incident left behind.
//
// Why two maps at all, rather than widening SENTENCES: `wsaudit.test.ts` holds
// SENTENCES set-equal in BOTH directions to tokens grepped from ccd's source
// by four regexes (`wsaudit.test.ts:57-60`), and a `_lc_refuse` call changes
// no stdout and no exit contract — it produces no `verdict`/`refused` JSON for
// those regexes to see. A SENTENCES entry for a journal-only token would
// therefore red that test's stale-copy direction, and the only fixes would be
// deleting copy or weakening an approved mechanism (`ccd:3025-3032` records
// the same argument being had once already). D15 rules it: no SENTENCES entry;
// journal-only tokens get their word here.
import { describe, it, expect } from 'vitest';
import {
  LC_REFUSAL_TOKENS, LC_REFUSAL_WORD, isLcRefusalToken, lcRefusalWord,
  type LcRefusalToken,
} from '../../shared/api.js';
import { SENTENCES, refusalSentence } from '../src/wsaudit.js';

const ALL_TOKENS: Record<LcRefusalToken, true> = {
  'scratch-unwritable': true, 'tip-unreadable': true, 'bad-session-id': true,
  'flock-unavailable': true, 'lock-unopenable': true, 'is-a-workspace': true,
  'session-live': true, 'session-verdict-unknown': true, 'workspace-unreadable': true, 'spawn-failed': true,
  'purge-refused': true, 'purge-incomplete': true, 'purge-mechanism-absent': true,
  'pin-failed': true, 'unit-still-active': true, 'branch-unmeasured': true, 'probe-unmeasured': true,
  'token-malformed': true, 'run-id-malformed': true, 'containment-refuted': true,
  'witness-mismatch': true, 'quarantine-kept': true,
  'not-witnessed': true, 'registered': true, 'changed-recently': true,
  'hibernated': true,
  'roll-fresh-unproven': true,
};
const TOKENS = Object.keys(ALL_TOKENS) as LcRefusalToken[];

describe('the journal-only refusal vocabulary', () => {
  it.each(TOKENS)('isLcRefusalToken(%s)', (t) => { expect(isLcRefusalToken(t)).toBe(true); });

  it('covers the whole union and derives its list from the map', () => {
    expect(TOKENS.length).toBe(27);
    expect([...LC_REFUSAL_TOKENS].sort()).toEqual([...TOKENS].sort());
  });

  it('every token has a real sentence — no blanks, no bare token echoed back', () => {
    for (const t of LC_REFUSAL_TOKENS) {
      const w = LC_REFUSAL_WORD[t];
      expect(w, t).toBeTruthy();
      expect(w.length, `${t}'s word is too short to be one`).toBeGreaterThan(20);
      expect(w, `${t} echoes its own token at a person`).not.toContain(t);
    }
  });
});

describe('DISJOINT from wsaudit`s SENTENCES — one word for one token, once', () => {
  it('shares no key with SENTENCES', () => {
    const both = LC_REFUSAL_TOKENS.filter((t) => t in SENTENCES);
    expect(both, `these have copy in BOTH maps — delete one: ${both.join(', ')}`).toEqual([]);
  });

  it('and the scan is looking at something — SENTENCES really is populated', () => {
    // Guards the guard: an empty SENTENCES would make the filter above
    // vacuously empty and retire the assertion silently. Measured today: 54.
    expect(Object.keys(SENTENCES).length).toBeGreaterThan(50);
    expect(SENTENCES).toHaveProperty('held');
    expect(SENTENCES).toHaveProperty('dirty-tree');
  });

  it('the tokens ccd ALREADY answers in JSON are deliberately NOT here', () => {
    // These nine are the shared rungs — ws-rm and ws-reap both refuse on them
    // — and every one already has a SENTENCES entry. A word here would be the
    // second copy.
    for (const t of ['held', 'dirty-tree', 'no-such-session', 'not-a-workspace',
      'incomplete-registry', 'foreign-worktree', 'tree-unreadable',
      'nested-checkouts-present', 'in-progress']) {
      expect(isLcRefusalToken(t), t).toBe(false);
      expect(refusalSentence(t), `${t} must still be answerable`)
        .not.toBe(`Overlord declined: ${t}.`);
    }
  });
});

describe('lcRefusalWord — null is a POSITIVE answer, not a failure', () => {
  it('answers the word for a journal-only token', () => {
    expect(lcRefusalWord('session-live')).toBe(LC_REFUSAL_WORD['session-live']);
  });

  it('answers null for a token wsaudit owns, so the caller falls through to it', () => {
    expect(lcRefusalWord('held')).toBeNull();
    expect(lcRefusalWord('')).toBeNull();
    expect(lcRefusalWord('a-token-nobody-writes')).toBeNull();
    // The composition wave 9 writes: `lcRefusalWord(t) ?? refusalSentence(t)`.
    // L0 cannot import wsaudit (it imports nothing), so the fallthrough is the
    // caller's and the null is how L0 says "not mine".
  });
});

describe('ws-reclaim’s failure words claim only what is true at EVERY site that emits them (child reclamation, wave 3)', () => {
  // `pin-failed` and `unit-still-active` ride the fresh arm, the vanished arm
  // (no worktree at all) and every resumed arm (an earlier attempt may have
  // removed the worktree or the branch), so neither may promise either is
  // intact — only that nothing FURTHER was deleted.
  it.each(['pin-failed', 'unit-still-active', 'branch-unmeasured'] as const)('%s says nothing further went, and never that anything is intact', (t) => {
    expect(LC_REFUSAL_WORD[t]).not.toMatch(/intact/);
    expect(LC_REFUSAL_WORD[t]).toMatch(/anything further/);
  });

  // The tail answers `unit-still-active` for a unit that did not answer
  // "stopped" AND for a pane it could not prove gone after the kill (a live
  // pane, or tmux not answering) — so its word names both, and claims neither
  // was seen running: "could not prove" is true of every cause.
  it('unit-still-active names the service AND the terminal pane, and claims only that neither was proven stopped', () => {
    expect(LC_REFUSAL_WORD['unit-still-active']).toMatch(/service/);
    expect(LC_REFUSAL_WORD['unit-still-active']).toMatch(/pane/);
    expect(LC_REFUSAL_WORD['unit-still-active']).toMatch(/could not prove/);
    expect(LC_REFUSAL_WORD['unit-still-active']).toMatch(/tries again/);
  });

  // Wave 6 (spec §5.5): the tail's step 5 could not READ whether the branch
  // still stands. The word says the read failed, never that the branch is gone
  // or that it was kept, and that a retry follows.
  it('branch-unmeasured says whether the branch exists could not be read, and that ccrc tries again', () => {
    expect(LC_REFUSAL_WORD['branch-unmeasured']).toMatch(/could not read whether the branch still exists/);
    expect(LC_REFUSAL_WORD['branch-unmeasured']).toMatch(/tries again/);
    expect(LC_REFUSAL_WORD['branch-unmeasured']).not.toMatch(/\bgone\b|was kept|was deleted/);
  });

  // Wave 7 (spec §5.6): the same word is printed when the branch READS as present but the tombstone's tip, or a nested
  // checkout's recorded head, is the all-zero id (git's `update-ref -d` reads that as no compare at all). The sentence
  // names the record that cannot be compared against, so it is true of those two arms as well as the unread branch.
  it('branch-unmeasured also names a record that cannot be compared against, for the two all-zero arms', () => {
    expect(LC_REFUSAL_WORD['branch-unmeasured']).toMatch(/record it keeps of the branch cannot be compared against/);
  });

  // Three reap words that ws-reclaim's tail also emits, each widened to be
  // true of every site: a removal refused because a tree (or a checkout inside
  // it) could not be PROVEN the workspace's own, not only because git refused;
  // a branch kept because the record names no commit to delete it at, not only
  // because it moved; a cleanup record that could not be READ, not only one
  // that could not be written.
  it('the three reused reap words name the reclaim tail’s causes too', () => {
    expect(SENTENCES['worktree-remove-failed']).toMatch(/could not prove that the tree at this workspace’s path — or a checkout inside it — is its own/);
    // …and it claims no worktree was about to be removed: the reclaim tail
    // emits it at the `branch` and `artifacts` phases and on the vanished arm,
    // where an earlier attempt removed the worktree or there never was one.
    expect(SENTENCES['worktree-remove-failed']).not.toMatch(/before removing a worktree/);
    expect(SENTENCES['branch-moved']).toMatch(/names no commit to delete it at/);
    expect(SENTENCES['tombstone-unwritable']).toMatch(/write, update or read/);
  });
});
