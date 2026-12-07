// The start consent's words (plan 2026-12-03-overlord-auto-start-pr1.md Task 1; spec §3.2.1, C84). L0: imports only `shared/`.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONSENT_LANES, CONSENT_READ_WORDS, CONSENT_STATES, isConsentLane, isConsentLaneList, isConsentState,
} from '../../shared/overlord-consent.js';
import { W1A_ARM_ROWS } from '../src/continuity/quiz.js';
import {
  consentDoorVerdict, consentReadOf, parseConsentBody, retireConsentVerdict,
  type AutoStartRowSeen, type ConsentRead, type ConsentRowSeen, type ConsentValues,
} from '../src/coord/overlordConsent.js';
import { authorityEntry, canonicalAuthorityMove } from '../src/coord/overlordAuthority.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('the consent words', () => {
  it('stores on and off, and reads on, off, unconfirmed and unmeasured', () => {
    expect(CONSENT_STATES).toEqual(['on', 'off']);
    expect(CONSENT_READ_WORDS).toEqual(['on', 'off', 'unconfirmed', 'unmeasured']);
    expect(isConsentState('on')).toBe(true);
    expect(isConsentState('unconfirmed')).toBe(false);
  });
  it('the lanes are the replay quiz\'s three rows, both ways', () => {
    expect([...CONSENT_LANES].sort()).toEqual([...W1A_ARM_ROWS].sort());
    expect(isConsentLane('roster-card')).toBe(false);
  });
  it('a lane list is a sorted subset with none twice', () => {
    expect(isConsentLaneList([])).toBe(true);
    expect(isConsentLaneList(['anchor-slot', 'continuity', 'launch-profile'])).toBe(true);
    expect(isConsentLaneList(['continuity', 'anchor-slot'])).toBe(false);
    expect(isConsentLaneList(['continuity', 'continuity'])).toBe(false);
    expect(isConsentLaneList(['roster-card'])).toBe(false);
    expect(isConsentLaneList('continuity')).toBe(false);
  });
  it('the module imports only shared modules', () => {
    const text = readFileSync(path.join(ROOT, 'shared/overlord-consent.ts'), 'utf8');
    const froms = [...text.matchAll(/^import[^;]*from '([^']+)'/gm)].map((m) => m[1]);
    expect(froms.every((f) => f!.startsWith('./'))).toBe(true);
  });
});

const VALUES: ConsentValues = { opKey: 'op-1', model: 'fable', accountPools: { pools: ['pool-b', 'pool-a'], untagged: true }, lanes: ['continuity'] };
const ON_ROW: ConsentRowSeen = { kind: 'row', state: 'on', values: VALUES, tryAgainAt: null };
const OFF_ROW: ConsentRowSeen = { kind: 'row', state: 'off', values: VALUES, tryAgainAt: null };
const NO_MARK: AutoStartRowSeen = { kind: 'absent' };
const mark = (heldOpKey: string | null): AutoStartRowSeen => ({
  kind: 'row', lastBootEpoch: 3, heldOpKey, lanesSpent: [], lanesSpentFor: null,
  counts: { failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null },
  lastOutcome: null, cause: null, gate: null, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
});

describe('consentReadOf (Task 5)', () => {
  it('no row reads unconfirmed (never); off reads off; on reads on with the record\'s values', () => {
    expect(consentReadOf({ kind: 'absent' }, NO_MARK)).toEqual({ word: 'unconfirmed', why: 'never' });
    expect(consentReadOf(OFF_ROW, NO_MARK)).toEqual({ word: 'off', values: VALUES });
    expect(consentReadOf(ON_ROW, NO_MARK)).toEqual({ word: 'on', values: VALUES, tryAgainAt: null });
    expect(consentReadOf(ON_ROW, mark(null))).toEqual({ word: 'on', values: VALUES, tryAgainAt: null });
  });
  it('on whose record the lane holds reads unconfirmed (held); a held mark of another record does not', () => {
    expect(consentReadOf(ON_ROW, mark('op-1'))).toEqual({ word: 'unconfirmed', why: 'held', values: VALUES });
    expect(consentReadOf(ON_ROW, mark('op-0'))).toMatchObject({ word: 'on' });
  });
  it('an unreadable row, or an unreadable lane row under on, reads unmeasured, never folded', () => {
    expect(consentReadOf({ kind: 'unreadable', detail: 'x' }, NO_MARK)).toEqual({ word: 'unmeasured', detail: 'x' });
    expect(consentReadOf(ON_ROW, { kind: 'unreadable', detail: 'y' })).toEqual({ word: 'unmeasured', detail: 'y' });
  });
});

const READS: Record<string, ConsentRead> = {
  on: { word: 'on', values: VALUES, tryAgainAt: null },
  off: { word: 'off', values: VALUES },
  never: { word: 'unconfirmed', why: 'never' },
  held: { word: 'unconfirmed', why: 'held', values: VALUES },
  unmeasured: { word: 'unmeasured', detail: 'z' },
};
const ON_BODY = { state: 'on', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot', 'continuity'] } as const;

describe('consentDoorVerdict (Task 6)', () => {
  it('on writes a new record with the fresh key, in every state', () => {
    for (const read of Object.values(READS)) {
      expect(consentDoorVerdict(ON_BODY, read, 'op-9')).toEqual({ act: 'write', state: 'on',
        values: { opKey: 'op-9', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot', 'continuity'] } });
    }
  });
  it('off over off is unchanged; off over anything else writes off, carrying the row\'s values or the narrowest', () => {
    expect(consentDoorVerdict({ state: 'off' }, READS['off']!, 'op-9')).toEqual({ act: 'unchanged' });
    for (const k of ['on', 'held']) {
      expect(consentDoorVerdict({ state: 'off' }, READS[k]!, 'op-9')).toEqual({ act: 'write', state: 'off', values: { ...VALUES, opKey: 'op-9' } });
    }
    const narrowest = { opKey: 'op-9', model: 'opus', accountPools: { pools: [], untagged: false }, lanes: [] };
    for (const k of ['never', 'unmeasured']) {
      expect(consentDoorVerdict({ state: 'off' }, READS[k]!, 'op-9')).toEqual({ act: 'write', state: 'off', values: narrowest });
    }
  });
  it('Try again: on sets the flag; off refuses consent-off; unconfirmed refuses consent-unconfirmed (D-9289); unmeasured refuses', () => {
    expect(consentDoorVerdict({ tryAgain: true }, READS['on']!, 'op-9')).toEqual({ act: 'try-again' });
    expect(consentDoorVerdict({ tryAgain: true }, READS['off']!, 'op-9')).toMatchObject({ act: 'refuse', word: 'consent-off' });
    expect(consentDoorVerdict({ tryAgain: true }, READS['never']!, 'op-9')).toMatchObject({ act: 'refuse', word: 'consent-unconfirmed' });
    expect(consentDoorVerdict({ tryAgain: true }, READS['held']!, 'op-9')).toMatchObject({ act: 'refuse', word: 'consent-unconfirmed' });
    expect(consentDoorVerdict({ tryAgain: true }, READS['unmeasured']!, 'op-9')).toMatchObject({ act: 'refuse', word: 'unavailable' });
  });
});

describe('retireConsentVerdict (Task 7)', () => {
  it('writes off in every state but off, the unconfirmed and unmeasured ones included', () => {
    expect(retireConsentVerdict(READS['off']!, 'op-r')).toEqual({ act: 'keep' });
    for (const k of ['on', 'held', 'never', 'unmeasured']) {
      expect(retireConsentVerdict(READS[k]!, 'op-r'), k).toMatchObject({ act: 'write', state: 'off', values: { opKey: 'op-r' } });
    }
  });
});

describe('parseConsentBody (Task 6, open choice 4)', () => {
  it('reads each of the three shapes', () => {
    expect(parseConsentBody(ON_BODY)).toEqual(ON_BODY);
    expect(parseConsentBody({ state: 'off' })).toEqual({ state: 'off' });
    expect(parseConsentBody({ tryAgain: true })).toEqual({ tryAgain: true });
  });
  it.each([
    ['two shapes', { state: 'off', tryAgain: true }],
    ['an unknown key', { ...ON_BODY, extra: 1 }],
    ['off with values', { state: 'off', model: 'opus' }],
    ['tryAgain false', { tryAgain: false }],
    ['a lane outside the start\'s', { ...ON_BODY, lanes: ['roster-card'] }],
    ['unsorted lanes', { ...ON_BODY, lanes: ['continuity', 'anchor-slot'] }],
    ['a model outside the classes', { ...ON_BODY, model: 'haiku' }],
    ['a pool the grammar cannot spell', { ...ON_BODY, accountPools: { pools: ['Pool A'], untagged: false } }],
    ['an account set with a key too many', { ...ON_BODY, accountPools: { pools: [], untagged: false, more: 1 } }],
    ['no body', null],
    ['state on alone', { state: 'on' }],
  ])('refuses %s', (_why, body) => {
    expect(parseConsentBody(body)).toBeNull();
  });
});

describe('the consent record\'s account set is canonicalised like an account-set move', () => {
  it('a reordered, repeated pool list reads sorted and once', () => {
    const e = authorityEntry(canonicalAuthorityMove({ kind: 'authority-consent', opKey: 'op-1', state: 'on', modelClass: 'opus',
      accountSet: { pools: ['pool-b', 'pool-a', 'pool-b'], untagged: false }, lanes: [] }));
    expect(e).toMatchObject({ accountSet: { pools: ['pool-a', 'pool-b'], untagged: false } });
  });
});
