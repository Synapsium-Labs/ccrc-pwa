// The drawer entry's decider (session drawer wave 2, Task 2.3; spec 2026-11-30 section 6.4): what the entry now shown
// means to the session screen, read from the token alone. The decider is pure, so these cases are table rows.
import { describe, expect, it } from 'vitest';
import { COMPOSER_ENTRY_KEY, composerTokenOf, entryToken } from '../src/lib/historyPlaces';
import { DRAWER_ENTRY_KEY, drawerEntryOnClose, drawerEntryOnLeave, drawerEntryOnPop, drawerTokenOf } from '../src/session/drawerEntry';

describe('DRAWER_ENTRY_KEY', () => {
  it('is the state key spec 6.4 names', () => {
    expect(DRAWER_ENTRY_KEY).toBe('docsDrawer');
  });
});

describe('drawerTokenOf', () => {
  it('reads the token under the key of an object state', () => {
    expect(drawerTokenOf({ docsDrawer: 't1' })).toBe('t1');
    expect(drawerTokenOf({ docsIdx: 3, docsDrawer: 't2', other: 1 })).toBe('t2');
  });

  it('answers null for a state that is not an object: null, undefined, a string, a number', () => {
    expect(drawerTokenOf(null)).toBeNull();
    expect(drawerTokenOf(undefined)).toBeNull();
    expect(drawerTokenOf('docsDrawer')).toBeNull();
    expect(drawerTokenOf(7)).toBeNull();
  });

  it('answers null for an array, even one that carries the key as a property', () => {
    const arr: unknown = Object.assign(['t1'], { docsDrawer: 't1' });
    expect(Array.isArray(arr)).toBe(true);
    // The dispatcher's own state reader and `pushHereWith` both treat an array state as no object, so no token is ours.
    expect(drawerTokenOf(arr)).toBeNull();
    expect(drawerTokenOf(['t1'])).toBeNull();
  });

  it('answers null for an object without the key', () => {
    expect(drawerTokenOf({})).toBeNull();
    expect(drawerTokenOf({ docsIdx: 1 })).toBeNull();
  });

  it('answers null when the value is not a string or is empty', () => {
    expect(drawerTokenOf({ docsDrawer: 5 })).toBeNull();
    expect(drawerTokenOf({ docsDrawer: true })).toBeNull();
    expect(drawerTokenOf({ docsDrawer: null })).toBeNull();
    expect(drawerTokenOf({ docsDrawer: {} })).toBeNull();
    expect(drawerTokenOf({ docsDrawer: '' })).toBeNull();
  });
});

// The generic reader the drawer's token reader delegates to (SC5.3: the composer's entry is read by the same rule).
describe('entryToken', () => {
  it('reads the string under any key by the drawer\'s rule', () => {
    expect(entryToken({ docComment: 'c1' }, 'docComment')).toBe('c1');
    expect(entryToken({ docsDrawer: 'd1', docComment: 'c1' }, 'docsDrawer')).toBe('d1');
    expect(entryToken({ docsDrawer: 'd1' }, 'docComment')).toBeNull();
  });

  it('answers null for a non-object, an array, a non-string and an empty string', () => {
    expect(entryToken(null, 'k')).toBeNull();
    expect(entryToken(undefined, 'k')).toBeNull();
    expect(entryToken('k', 'k')).toBeNull();
    expect(entryToken(Object.assign(['x'], { k: 'x' }), 'k')).toBeNull();
    expect(entryToken({ k: 5 }, 'k')).toBeNull();
    expect(entryToken({ k: '' }, 'k')).toBeNull();
  });

  it('is what drawerTokenOf and composerTokenOf read through', () => {
    const state = { docsDrawer: 'd1', docComment: 'c1' };
    expect(drawerTokenOf(state)).toBe(entryToken(state, DRAWER_ENTRY_KEY));
    expect(composerTokenOf(state)).toBe(entryToken(state, COMPOSER_ENTRY_KEY));
    expect(composerTokenOf(state)).toBe('c1');
  });
});

describe('drawerEntryOnPop: the four rows of spec 6.4', () => {
  it('shown is this opening and the drawer is open: stay', () => {
    expect(drawerEntryOnPop({ shown: 't1', open: 't1' })).toBe('stay');
  });

  it('shown carries no token and the drawer is open: close', () => {
    expect(drawerEntryOnPop({ shown: null, open: 't1' })).toBe('close');
  });

  it('shown carries a token and the drawer is closed: step off', () => {
    expect(drawerEntryOnPop({ shown: 't1', open: null })).toBe('step-off');
  });

  it('shown carries a token that is not the open drawer\'s: step off', () => {
    expect(drawerEntryOnPop({ shown: 't1', open: 't2' })).toBe('step-off');
  });

  it('shown carries no token and the drawer is closed: nothing', () => {
    expect(drawerEntryOnPop({ shown: null, open: null })).toBe('nothing');
  });

  it('the push\'s own pop: stay, whatever is shown (a push that returned without writing shows the session\'s entry)', () => {
    expect(drawerEntryOnPop({ shown: null, open: 't1', own: true })).toBe('stay');
    expect(drawerEntryOnPop({ shown: 't1', open: 't1', own: true })).toBe('stay');
    // control: the same entry heard from any other pop is Back leaving the drawer's entry
    expect(drawerEntryOnPop({ shown: null, open: 't1', own: false })).toBe('close');
  });

  it('takes no address: the input has the two tokens and whether the pop is the push\'s own', () => {
    // @ts-expect-error the decider reads the token alone; an address is not an input
    drawerEntryOnPop({ shown: null, open: 't1', address: '/session/x' });
    // @ts-expect-error a bare address is not an input either
    drawerEntryOnPop('/session/x');
    expect(drawerEntryOnPop.length).toBe(1);
  });
});

// A close or a leave (review F1): is the entry now shown the open drawer's own? Read from the token, never from a push call.
describe('drawerEntryOnLeave and drawerEntryOnClose', () => {
  // The answers come first in each row, so the title's slots print them: `%s` fills from the row's start.
  it.each([
    ['the open drawer\'s own entry is shown', 'replace', 'back', 't1', 't1'],
    ['a refused push: the session\'s entry, no token, is shown', 'push', 'none', null, 't1'],
    ['another (dead) drawer token is shown', 'push', 'none', 't0', 't1'],
    ['no drawer is open', 'push', 'none', 't1', null],
    ['no drawer is open and no token is shown', 'push', 'none', null, null],
  ] as const)('%s: a leave %s and a close %s', (_what, leave, close, shown, open) => {
    expect(drawerEntryOnLeave({ shown, open })).toBe(leave);
    expect(drawerEntryOnClose({ shown, open })).toBe(close);
  });
});
