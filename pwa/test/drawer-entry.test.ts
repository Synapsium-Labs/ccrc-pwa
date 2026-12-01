// The drawer entry's decider (session drawer wave 2, Task 2.3; spec 2026-11-30 section 6.4): what the entry now shown
// means to the session screen, read from the token alone. The decider is pure, so these cases are table rows.
import { describe, expect, it } from 'vitest';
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

  it('takes no address: the input has exactly the two fields', () => {
    // @ts-expect-error the decider reads the token alone; an address is not an input
    drawerEntryOnPop({ shown: null, open: 't1', address: '/session/x' });
    // @ts-expect-error a bare address is not an input either
    drawerEntryOnPop('/session/x');
    expect(drawerEntryOnPop.length).toBe(1);
  });
});

// A close or a leave (review F1): is the entry now shown the open drawer's own? Read from the token, never from a push call.
describe('drawerEntryOnLeave and drawerEntryOnClose', () => {
  it.each([
    ['the open drawer\'s own entry is shown', 't1', 't1', 'replace', 'back'],
    ['a refused push: the session\'s entry, no token, is shown', null, 't1', 'push', 'none'],
    ['another (dead) drawer token is shown', 't0', 't1', 'push', 'none'],
    ['no drawer is open', 't1', null, 'push', 'none'],
    ['no drawer is open and no token is shown', null, null, 'push', 'none'],
  ] as const)('%s: a leave %s and a close %s', (_what, shown, open, leave, close) => {
    expect(drawerEntryOnLeave({ shown, open })).toBe(leave);
    expect(drawerEntryOnClose({ shown, open })).toBe(close);
  });
});
