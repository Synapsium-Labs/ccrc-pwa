// The stated none and the effect (delegated rulings spec 2026-12-02 §2.1 to §2.4, D-9355, D-9356; plan
// `docs/superpowers/plans/2026-12-04-dr-stated-none-effect.md` Task 1): the L0 words in `shared/overlord.ts`. `none` is a stated
// word beside the class map, never a class member; `classMembersOf` reads a stored class as the members it stands for, `unknown`
// for every word that is not a stated one; `pick-option` is the routine effect, and `readStoredEffect` never folds an unknown
// word into null. The cases live in `sim/askClassSets.ts`, which `ask-class.test.ts` runs against each mutant of this module.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import * as ov from '../../shared/overlord.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { RaiseItemInput } from '../src/coord/ledgersStore.js';
import { statedWordCases } from './sim/askClassSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => { removeTmpFixtures(); });

describe('the stated none and the effect, in the words module (L0)', () => {
  for (const [name, fn] of Object.entries(statedWordCases(ov))) it(name, fn);
});

describe('none is a stated word beside the class map, not a class member (D-9355)', () => {
  it('STATED_NONE is none, its text is its own, and no class row carries it', () => {
    expect(ov.STATED_NONE).toBe('none');
    expect(ov.OVERLORD_CLASSES).not.toContain('none');
    expect(ov.statedClassText('none').length).toBeGreaterThan(10);
    for (const c of ov.STATED_CLASSES.filter((w) => w !== 'none')) expect(ov.statedClassText(c), c).not.toBe(ov.statedClassText('none'));
  });
  it('the stated list is O1 to O8 then none, and each word has its text', () => {
    expect(ov.STATED_CLASSES).toEqual(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'none']);
    for (const c of ov.STATED_CLASSES) expect(ov.statedClassText(c).length, c).toBeGreaterThan(10);
    for (const c of ov.STATED_CLASSES.filter((w) => w !== 'none')) expect(ov.statedClassText(c), c).toBe(ov.overlordClassText(c as never));
  });
  it('readStoredClass and readShownClass accept none; unknown, unchecked and unclassed keep their words', () => {
    expect(ov.readStoredClass('none')).toBe('none');
    expect(ov.readShownClass('none')).toBe('none');
    expect(ov.readShownClass('unchecked')).toBe('unchecked');
    expect(ov.readStoredClass('unclassed')).toBe('unclassed');
    expect(ov.readStoredClass('unchecked')).toBe('unknown');
  });
});

describe('the item effects: Overlord acts that are not carriers (spec §2.3)', () => {
  it('ITEM_EFFECTS omits the carriers and the server’s own act, in catalogue order', () => {
    const excluded = ['answer-item', 'answer-ask', 'rule-entrusted', 'renew'];
    expect(ov.ITEM_EFFECTS).toEqual(ov.OVERLORD_ACT_KIND_LIST.filter((k) => !excluded.includes(k)));
    expect(ov.ITEM_EFFECTS).toContain('pick-option');
  });
  it('pick-option is the effect of a routine choice: class none, an answer, compensable by the correction mail', () => {
    expect(ov.PICK_OPTION).toBe('pick-option');
    const r = ov.OVERLORD_ACT_KINDS['pick-option'];
    expect(r.what).toBe('Answer a routine question with one of its options');
    expect([r.classes, r.answer, r.carrier, r.mayCarry, r.reversibility, r.covers, r.compensator, r.ceiling, r.rungs]).toEqual([
      [], true, false, [], 'compensable', [], 'correction-mail', { kind: 'counted', group: 'answer' }, { chat: 'refuse', advise: 'refuse', full: 'armed' },
    ]);
  });
});

// Task 3: the store. `operator_items.effect` (migration 160) is written by `raiseItemInTx` alone and read through
// `readStoredEffect`; `checkRaise` refuses a word that is no item effect, whoever raises.
describe('the effect an item is raised with (the store, Task 3)', () => {
  const rig = (): CoordStore => {
    const home = mkTmp('ccrc-dr-effect-store-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    return new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  };
  const input = (over: Partial<RaiseItemInput> = {}): RaiseItemInput => ({
    program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'decide', title: 'a decide item', why: 'w', how: [],
    options: ['main', 'release'], recommended: 0, recommendedWhy: 'Main is what ships.', neededBy: 'soon', soonLabel: null,
    secretSlot: null, ...over,
  });

  it('none with pick-option is read back, class and effect', () => {
    const c = rig();
    const id = c.raiseItem(input({ operatorClass: 'none', effect: 'pick-option' }), Date.now());
    expect(c.itemById(id)).toMatchObject({ operatorClass: 'none', effect: 'pick-option' });
  });
  it('an effect on O3 is read back too (optional on O1 to O8)', () => {
    const c = rig();
    const id = c.raiseItem(input({ operatorClass: 'O3', effect: 'approve-spec' }), Date.now());
    expect(c.itemById(id)).toMatchObject({ operatorClass: 'O3', effect: 'approve-spec' });
  });
  it('no effect is read back as null, for a coordinator raise and for a server raise', () => {
    const c = rig();
    expect(c.itemById(c.raiseItem(input({ operatorClass: 'O1' }), Date.now()))!.effect).toBeNull();
    expect(c.itemById(c.raiseItem(input({ operatorClass: 'O1', effect: null }), Date.now(), 'ccrc'))!.effect).toBeNull();
  });
  it('a word a newer build stored reads as unknown, never as null', () => {
    const c = rig();
    const id = c.raiseItem(input({ operatorClass: 'O1' }), Date.now());
    c.db.prepare('UPDATE operator_items SET effect = ? WHERE id = ?').run('some-future-effect', id);
    expect(c.itemById(id)!.effect).toBe('unknown');
  });
  it('checkRaise rejects carriers, server acts and unknown effects without opening an item', () => {
    const c = rig();
    for (const bad of ['answer-item', 'answer-ask', 'renew', 'nonsense', '']) {
      expect(() => c.raiseItem(input({ operatorClass: 'O1', effect: bad as never }), Date.now()), bad).toThrow(RangeError);
    }
    expect(c.itemsFor(null, Date.now()).open).toEqual([]);
  });
  it.each<Partial<RaiseItemInput>>([
    { operatorClass: 'none' },
    { operatorClass: 'none', effect: 'approve-spec' },
    { operatorClass: 'O3', effect: 'pick-option' },
    { operatorClass: 'unclassed', effect: 'pick-option' },
    { effect: 'pick-option' },
    { kind: 'value', operatorClass: 'none', effect: 'pick-option' },
  ])('checkRaise rejects a mismatched class, effect or kind: %j', (over) => {
    const c = rig();
    expect(() => c.raiseItem(input(over), Date.now())).toThrow(/effect-mismatch/);
    expect(c.itemsFor(null, Date.now()).open).toEqual([]);
  });
});
