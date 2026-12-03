// The start consent's words (plan 2026-12-03-overlord-auto-start-pr1.md Task 1; spec §3.2.1, C84). L0: imports only `shared/`.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONSENT_LANES, CONSENT_READ_WORDS, CONSENT_STATES, isConsentLane, isConsentLaneList, isConsentState,
} from '../../shared/overlord-consent.js';
import { W1A_ARM_ROWS } from '../src/continuity/quiz.js';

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
