// The closed list of what is and is not an ask (collaboration spec 2026-12-01 §4.2; plan
// `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` Task 1). The O classes gain O7 and O8, and the not-an-ask
// cases N1 to N8 join them in `shared/overlord.ts` as a second map. This file pins the two maps' key sets, the empty covers of
// the two new classes (§4.4: no cover ever satisfies them), and the two guards a door reads, `isStatedClass` and
// `isNotAnAskCode`.
import { describe, expect, it } from 'vitest';
import {
  ASK_CLASS_UNCHECKED, ASK_CLASS_UNCLASSED, CLASS_COVERS, NOT_AN_ASK_CODES, OVERLORD_CLASSES, STATED_CLASSES,
  isNotAnAskCode, isStatedClass, notAnAskText, overlordClassText, readStoredClass,
} from '../../shared/overlord.js';

describe('the O classes (§4.2)', () => {
  it('O1 to O8 then unknown, in that order', () => {
    expect(OVERLORD_CLASSES).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'unknown']);
  });
  it('the stated words are the eight, then none (D-9355), without unknown', () => {
    expect(STATED_CLASSES).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'none']);
  });
  it('O7 and O8 take empty covers, so nothing but the operator can act on them (§4.4)', () => {
    expect(CLASS_COVERS.O7).toEqual([]);
    expect(CLASS_COVERS.O8).toEqual([]);
  });
  it('O1 names another\'s work, O7 a preference that cannot be inferred, O8 a reserved choice', () => {
    expect(overlordClassText('O1')).toMatch(/someone else's work/);
    expect(overlordClassText('O7')).toMatch(/cannot be inferred/);
    expect(overlordClassText('O8')).toMatch(/reserved/);
  });
  it('isStatedClass takes the eight and none, and refuses unknown, an N code and a non-string', () => {
    for (const c of STATED_CLASSES) expect(isStatedClass(c), c).toBe(true);
    expect(isStatedClass('none')).toBe(true);
    for (const v of ['unknown', 'None', 'N4', 'O9', 'o1', '', 1, null, undefined]) expect(isStatedClass(v), String(v)).toBe(false);
  });
});

describe('the not-an-ask cases (§4.2)', () => {
  it('N1 to N8, in order, each with a text', () => {
    expect(NOT_AN_ASK_CODES).toEqual(['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8']);
    for (const n of NOT_AN_ASK_CODES) expect(notAnAskText(n).length, n).toBeGreaterThan(10);
  });
  it('N4 is a question the operator already ruled on', () => {
    expect(notAnAskText('N4')).toMatch(/already ruled on/);
  });
  it('isNotAnAskCode takes the eight and refuses an O class and other words', () => {
    for (const n of NOT_AN_ASK_CODES) expect(isNotAnAskCode(n), n).toBe(true);
    for (const v of ['O1', 'N9', 'n4', 'unknown', '', 4, null]) expect(isNotAnAskCode(v), String(v)).toBe(false);
  });
});

describe('readStoredClass, the one reader of a stored class column', () => {
  it('NULL is null, a stated word (none included) or unclassed is itself, any other text is unknown', () => {
    expect(readStoredClass(null)).toBe(null);
    expect(readStoredClass('O3')).toBe('O3');
    expect(readStoredClass('O8')).toBe('O8');
    expect(readStoredClass('none')).toBe('none');
    expect(readStoredClass('unclassed')).toBe('unclassed');
    for (const v of ['None', 'unchecked', 'unknown', 'O9', 7]) expect(readStoredClass(v), String(v)).toBe('unknown');
  });
});

describe('the two words that are no class', () => {
  it('unclassed is stored, unchecked is shown, and neither is a stated class', () => {
    expect(ASK_CLASS_UNCLASSED).toBe('unclassed');
    expect(ASK_CLASS_UNCHECKED).toBe('unchecked');
    expect(isStatedClass(ASK_CLASS_UNCLASSED)).toBe(false);
    expect(isStatedClass(ASK_CLASS_UNCHECKED)).toBe(false);
  });
});
