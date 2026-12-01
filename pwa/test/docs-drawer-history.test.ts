// The session drawer's addresses in memory (session drawer wave 2, Task 2.1; spec 4.5). Every rule of the pure L1 list is
// a case here: open, follow (push, and drop the forward entries), replace, the `from` guard, back, the 50-entry cap, the
// fragment and state writes on the current entry only, and that no input is ever mutated.
import { describe, expect, it } from 'vitest';
import {
  DRAWER_ENTRIES_MAX,
  drawerBack,
  drawerFollow,
  drawerHere,
  drawerOpen,
  drawerSetFragment,
  drawerSetState,
  type DrawerHistory,
} from '../src/docs/docsDrawerHistory';

/** Freezes a history all the way down, so a function that writes to its input throws in strict mode. */
function frozen(h: DrawerHistory): DrawerHistory {
  for (const e of h.entries) {
    Object.freeze(e.state);
    Object.freeze(e);
  }
  Object.freeze(h.entries);
  return Object.freeze(h);
}

const addresses = (h: DrawerHistory): string[] => h.entries.map((e) => e.address);

describe('drawerOpen', () => {
  it('starts one entry at the link address, with an empty state', () => {
    const h = drawerOpen('/docs/project-a/specs/x.md', 'intro');
    expect(h.entries).toEqual([{ address: '/docs/project-a/specs/x.md', fragment: 'intro', state: {} }]);
    expect(h.index).toBe(0);
    expect(drawerHere(h)).toBe(h.entries[0]);
  });

  it('keeps a null fragment as null', () => {
    expect(drawerHere(drawerOpen('/docs/project-a', null)).fragment).toBeNull();
  });
});

describe('drawerFollow', () => {
  it('pushes a new entry with an empty state and moves the index to it', () => {
    const a = drawerSetState(drawerOpen('/a', null), { scroll: 40 });
    const b = drawerFollow(a, '/b', 'sec');
    expect(addresses(b)).toEqual(['/a', '/b']);
    expect(b.index).toBe(1);
    expect(drawerHere(b)).toEqual({ address: '/b', fragment: 'sec', state: {} });
    expect(b.entries[0]?.state).toEqual({ scroll: 40 });
  });

  it('drops every entry after the index', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', null);
    h = drawerFollow(h, '/c', null);
    const back = drawerBack(h);
    expect(back).not.toBeNull();
    const back2 = drawerBack(back as DrawerHistory) as DrawerHistory;
    expect(addresses(back2)).toEqual(['/a', '/b', '/c']);
    expect(back2.index).toBe(0);
    const d = drawerFollow(back2, '/d', null);
    expect(addresses(d)).toEqual(['/a', '/d']);
    expect(d.index).toBe(1);
  });

  it('with replace rewrites the current entry, state reset, and does not push', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', 'one');
    h = drawerSetState(h, { scroll: 9 });
    const r = drawerFollow(h, '/c', 'two', { replace: true });
    expect(addresses(r)).toEqual(['/a', '/c']);
    expect(r.index).toBe(1);
    expect(drawerHere(r)).toEqual({ address: '/c', fragment: 'two', state: {} });
  });

  it('with replace on an earlier entry keeps the forward entries', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', null);
    const back = drawerBack(h) as DrawerHistory;
    const r = drawerFollow(back, '/z', null, { replace: true });
    expect(addresses(r)).toEqual(['/z', '/b']);
    expect(r.index).toBe(0);
  });

  it('with `from` equal to the current address follows as usual', () => {
    const h = drawerOpen('/a', null);
    expect(addresses(drawerFollow(h, '/b', null, { from: '/a' }))).toEqual(['/a', '/b']);
    expect(addresses(drawerFollow(h, '/b', null, { from: '/a', replace: true }))).toEqual(['/b']);
  });

  it('with `from` that is not the current address answers the same object', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', null);
    expect(drawerFollow(h, '/c', null, { from: '/a' })).toBe(h);
    expect(drawerFollow(h, '/c', null, { from: '/a', replace: true })).toBe(h);
  });

  it('keeps at most 50 entries: the 51st drops the oldest and the index stays on the new last entry', () => {
    let h = drawerOpen('/p0', null);
    for (let i = 1; i < DRAWER_ENTRIES_MAX; i++) h = drawerFollow(h, `/p${i}`, null);
    expect(h.entries).toHaveLength(DRAWER_ENTRIES_MAX);
    expect(h.index).toBe(DRAWER_ENTRIES_MAX - 1);
    expect(h.entries[0]?.address).toBe('/p0');

    const over = drawerFollow(h, `/p${DRAWER_ENTRIES_MAX}`, null);
    expect(over.entries).toHaveLength(DRAWER_ENTRIES_MAX);
    expect(over.entries[0]?.address).toBe('/p1');
    expect(over.index).toBe(DRAWER_ENTRIES_MAX - 1);
    expect(drawerHere(over).address).toBe(`/p${DRAWER_ENTRIES_MAX}`);
  });

  it('the cap is 50', () => {
    expect(DRAWER_ENTRIES_MAX).toBe(50);
  });
});

describe('drawerBack', () => {
  it('steps the index down one and keeps the entries', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', null);
    h = drawerFollow(h, '/c', null);
    const one = drawerBack(h) as DrawerHistory;
    expect(one.index).toBe(1);
    expect(addresses(one)).toEqual(['/a', '/b', '/c']);
    expect(drawerHere(one).address).toBe('/b');
  });

  it('reaches the first entry, then answers null', () => {
    let h = drawerOpen('/a', null);
    h = drawerFollow(h, '/b', null);
    const first = drawerBack(h) as DrawerHistory;
    expect(first.index).toBe(0);
    expect(drawerHere(first).address).toBe('/a');
    expect(drawerBack(first)).toBeNull();
  });

  it('answers null for a one-entry history', () => {
    expect(drawerBack(drawerOpen('/a', null))).toBeNull();
  });
});

describe('drawerSetFragment and drawerSetState', () => {
  function three(): DrawerHistory {
    let h = drawerOpen('/a', 'fa');
    h = drawerFollow(h, '/b', 'fb');
    h = drawerFollow(h, '/c', 'fc');
    return drawerBack(h) as DrawerHistory; // on /b
  }

  it('the fragment write touches the current entry only', () => {
    const h = three();
    const w = drawerSetFragment(h, 'new');
    expect(w.entries.map((e) => e.fragment)).toEqual(['fa', 'new', 'fc']);
    expect(w.index).toBe(h.index);
    expect(drawerHere(drawerSetFragment(h, null)).fragment).toBeNull();
    expect(w.entries[0]).toBe(h.entries[0]);
    expect(w.entries[2]).toBe(h.entries[2]);
  });

  it('the state write merges the patch over the current entry only, keeping its other keys', () => {
    const h = drawerSetState(three(), { scroll: 5, mode: 'read' });
    const w = drawerSetState(h, { scroll: 99, extra: true });
    expect(drawerHere(w).state).toEqual({ scroll: 99, mode: 'read', extra: true });
    expect(w.entries[0]?.state).toEqual({});
    expect(w.entries[2]?.state).toEqual({});
    expect(w.entries[0]).toBe(h.entries[0]);
    expect(w.entries[2]).toBe(h.entries[2]);
  });

  it('leave the address of the entry alone', () => {
    const h = three();
    expect(drawerHere(drawerSetFragment(h, 'x')).address).toBe('/b');
    expect(drawerHere(drawerSetState(h, { k: 1 })).address).toBe('/b');
  });
});

describe('no function mutates its input', () => {
  it('open, follow, replace, back and both writes all work on frozen inputs and return new objects', () => {
    const h = frozen(drawerSetState(drawerFollow(drawerOpen('/a', null), '/b', 'f'), { k: 1 }));
    const snapshot = JSON.stringify(h);

    const pushed = drawerFollow(h, '/c', null);
    const replaced = drawerFollow(h, '/c', null, { replace: true });
    const back = drawerBack(h) as DrawerHistory;
    const frag = drawerSetFragment(h, 'g');
    const st = drawerSetState(h, { j: 2 });

    for (const next of [pushed, replaced, back, frag, st]) expect(next).not.toBe(h);
    expect(pushed.entries).not.toBe(h.entries);
    expect(JSON.stringify(h)).toBe(snapshot);
  });

  it('a push past the cap does not touch the frozen full list', () => {
    let h = drawerOpen('/p0', null);
    for (let i = 1; i < DRAWER_ENTRIES_MAX; i++) h = drawerFollow(h, `/p${i}`, null);
    frozen(h);
    const over = drawerFollow(h, '/over', null);
    expect(h.entries).toHaveLength(DRAWER_ENTRIES_MAX);
    expect(h.entries[0]?.address).toBe('/p0');
    expect(over.entries).not.toBe(h.entries);
  });
});
