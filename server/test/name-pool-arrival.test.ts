// The name pool's checks on arrival (delegated rulings design 2026-12-02 section 4.2; plan `2026-12-04-dr-name-pool.md` Task 4):
// the body, the refusals, then each name's shape, the duplicate check and the private-name check on each window of the name's words, failing
// closed; and which stored names the face door serves (C13). Pure: no fixture home. The private names here are fixtures built
// under a test key; no real one is named, the repository is public.
import { describe, it, expect } from 'vitest';
import { listNames } from '../../shared/faceNames.js';
import { CANARY, PRIVATE_NAME_SALT, entriesOf, entryOf, type NameList } from '../../shared/private-names.mjs';
import { NAME_POOL_HOUR_MS, poolNameKey, poolNameShape } from '../../shared/namePool.js';
import {
  namePoolArrival, namePoolBody, namePoolServed, poolGenerationOf, poolNameCheck, type NamePoolArrivalFacts, type PoolListRead,
} from '../src/face/namePool.js';

const KEY = 'k'.repeat(32);
/** An uploaded list carrying "Zz-Alpha" as an exact name: "Zz Alpha" alone misses it, so only the hyphen form catches it.
 *  "Zz Echo" as a words row, which reads words joined by a space only: "Zz-Echo" alone misses it, so only the space form
 *  catches it. "Zz-Delta" as a run row, built as the upload door builds a row (`entriesOf`): a run row is a whole run, with
 *  no run joiner on either side, so only a window of the name's words read on its own catches it (review 4898 F1). And
 *  "Zzgolf" as a one-word part row: "Zz Golf" is two tokens in every form but the one with no separator. */
const LIST: NameList = {
  key: KEY,
  entries: [entryOf(CANARY, 'part', KEY), entryOf('Zz-Alpha', 'exact', KEY), entryOf('Zz Echo', 'words', KEY),
    ...entriesOf('Zz-Delta', 'run', KEY), entryOf('Zzgolf', 'part', KEY)],
};
/** Built-in fixtures, under the public salt as the committed names are: "Zz-Bravo" exact, and "Zz-Foxtrot" a run entry (the
 *  built-in list holds run entries of two tokens). */
const BUILT_IN = [entryOf('Zz-Bravo', 'exact', PRIVATE_NAME_SALT), ...entriesOf('Zz-Foxtrot', 'run', PRIVATE_NAME_SALT)];
/** The reviewer's seven stored names and the three comma forms the base dropped (review 4898 F1), for a run row spelled
 *  `Zz-<word>`: each is a name the shape rule keeps, and each spells the row split or with a neighbour. */
const RUN_SPELLINGS = (w: string) => [
  n(`Zz ${w}`, 'the Great'), n(`Zz'${w}`, 'the Great'), n(`Zz--${w}`, 'the Great'), n(`Zz  ${w}`, 'the Great'),
  n('Kel', `Zz--${w}`), n('Kel', `Zz ${w}`), n(`Zz ${w}`, 'Kel'), n(`Zz'${w}`, 'Kel'), n(`Zz-${w}`, 'the Great'),
];
const T0 = 1_800_000_000_000;

const facts = (over: Partial<NamePoolArrivalFacts> = {}): NamePoolArrivalFacts => ({
  ask: { askId: 7, character: 'dark-lord', askedAt: T0 - 60_000, endedAt: null },
  lastAnsweredAt: null, held: new Set(), list: { state: 'list', list: LIST, generation: 3 }, builtIn: BUILT_IN, now: T0, ...over,
});
const batch = (names: { name: unknown; title: unknown }[], over: Record<string, unknown> = {}) => {
  const b = namePoolBody({ askId: 7, character: 'dark-lord', names, ...over });
  if (b.kind !== 'batch') throw new Error(`not a batch: ${b.error}`);
  return b;
};
const n = (name: string, title = 'the Calm') => ({ name, title });

describe('namePoolBody: the door\'s body', () => {
  it('takes an ask id, a character and a list of names', () => {
    expect(namePoolBody({ askId: 7, character: 'orb', names: [n('Lumen')] }))
      .toEqual({ kind: 'batch', askId: 7, character: 'orb', names: [n('Lumen')] });
  });

  it('refuses anything else as bad-request', () => {
    for (const b of [null, 7, [], { askId: '7', character: 'orb', names: [] }, { askId: 7, character: 'imp', names: [] },
      { askId: 7, character: 'orb' }, { askId: 0, character: 'orb', names: [] }, { askId: 7.5, character: 'orb', names: [] }]) {
      expect(namePoolBody(b), JSON.stringify(b)).toEqual({ kind: 'refused', error: 'bad-request' });
    }
  });
});

describe('namePoolArrival: the refusals', () => {
  it('not-asked: no such ask, an ended one, or a body naming another character than the ask\'s (C12)', () => {
    expect(namePoolArrival(batch([n('Skarvane')]), facts({ ask: null }))).toEqual({ kind: 'refused', error: 'not-asked' });
    expect(namePoolArrival(batch([n('Skarvane')]), facts({ ask: { askId: 7, character: 'dark-lord', askedAt: T0, endedAt: T0 } })))
      .toEqual({ kind: 'refused', error: 'not-asked' });
    expect(namePoolArrival(batch([n('Skarvane')], { character: 'orb' }), facts())).toEqual({ kind: 'refused', error: 'not-asked' });
    expect(namePoolArrival(batch([n('Skarvane')], { askId: 8 }), facts())).toEqual({ kind: 'refused', error: 'not-asked' });
  });

  it('too-many: an eleventh name', () => {
    const eleven = Array.from({ length: 11 }, (_, i) => n(`Skar${'v'.repeat(i + 1)}ane`));
    expect(namePoolArrival(batch(eleven), facts())).toEqual({ kind: 'refused', error: 'too-many' });
    expect(namePoolArrival(batch(eleven.slice(0, 10)), facts()).kind).toBe('store');
  });

  it('pool-ceiling: a batch answered for this character within the hour', () => {
    expect(namePoolArrival(batch([n('Skarvane')]), facts({ lastAnsweredAt: T0 - NAME_POOL_HOUR_MS + 1 })))
      .toEqual({ kind: 'refused', error: 'pool-ceiling' });
    expect(namePoolArrival(batch([n('Skarvane')]), facts({ lastAnsweredAt: T0 - NAME_POOL_HOUR_MS })).kind).toBe('store');
  });
});

describe('namePoolArrival: each name, in order', () => {
  it('stores the names that pass, with their key and the list\'s generation, and counts the dropped', () => {
    const r = namePoolArrival(batch([n('Skarvane'), n('Sk<arvane'), n(`Sk${String.fromCodePoint(0x430)}rvane`)]), facts());
    expect(r).toEqual({
      kind: 'store', askId: 7, character: 'dark-lord', generation: 3, dropped: 2, why: null,
      rows: [{ name: 'Skarvane', title: 'the Calm', joined: 'Skarvane the Calm', folded: 'skarvane the calm' }],
    });
  });

  it('the private-name check reads the name\'s word windows: "Zz Alpha" and "Zz\'Alpha" hit where "Zz-Alpha" is', () => {
    const r = namePoolArrival(batch([n('Zz Alpha'), n("Zz'Alpha"), n('Zz-Alpha'), n('Skarvane')]), facts());
    expect(r).toMatchObject({ kind: 'store', dropped: 3, why: null, rows: [{ joined: 'Skarvane the Calm' }] });
  });

  it('a run of separators reads as one: "Zz--Alpha", "Zz  Alpha" and "Kel Zz, Alpha" hit too (review 4890 F1)', () => {
    const r = namePoolArrival(batch([n('Zz--Alpha'), n('Zz  Alpha'), n('Kel Zz', 'Alpha'), n('Skarvane')]), facts());
    expect(r).toMatchObject({ kind: 'store', dropped: 3, why: null, rows: [{ joined: 'Skarvane the Calm' }] });
  });

  it('the space form catches a words row split by a hyphen or a comma join', () => {
    const r = namePoolArrival(batch([n('Zz-Echo'), n('Kel Zz', 'Echo'), n('Skarvane')]), facts());
    expect(r).toMatchObject({ kind: 'store', dropped: 2, why: null, rows: [{ joined: 'Skarvane the Calm' }] });
  });

  it('the form with no separator catches a one-word row the name spells as two words', () => {
    const r = namePoolArrival(batch([n('Zz Golf'), n("Zz'Golf", 'Kel'), n('Skarvane')]), facts());
    expect(r).toMatchObject({ kind: 'store', dropped: 2, why: null, rows: [{ joined: 'Skarvane the Calm' }] });
  });

  // Review 4898 F1 (the coordinator's ruling, call 3298): a run row is refused only as a whole run, and any reading of the whole
  // name puts the title next to it, so each window of the name's words is read on its own.
  it.each([
    ['an uploaded run row', 'Delta', {}],
    ['a built-in run entry, with no list uploaded', 'Foxtrot', { list: { state: 'none' } }],
  ] as const)('%s: every split spelling, and the row beside a title either side of a comma, is refused', (_what, w, over) => {
    for (const name of RUN_SPELLINGS(w)) {
      const shaped = poolNameShape(name.name, name.title);
      expect(shaped.kind, `${name.name} / ${name.title} keeps its shape`).toBe('shaped');
      const r = namePoolArrival(batch([name]), facts(over as Partial<NamePoolArrivalFacts>));
      expect(r, shaped.kind === 'shaped' ? shaped.joined : '').toMatchObject({ kind: 'store', dropped: 1, why: null, rows: [] });
    }
  });

  it('a name that shares no window with any row is stored, on either path', () => {
    for (const over of [{}, { list: { state: 'none' } }] as const) {
      const r = namePoolArrival(batch([n('Skarvane', 'Kel'), n('Kel Delta', 'the Zz')]), facts(over as Partial<NamePoolArrivalFacts>));
      expect(r).toMatchObject({ kind: 'store', dropped: 0, why: null });
      expect(r.kind === 'store' && r.rows.map((x) => x.joined)).toEqual(['Skarvane, Kel', 'Kel Delta the Zz']);
    }
  });

  it('a planted private name never enters the pool', () => {
    const r = namePoolArrival(batch([n('Zz-Alpha', 'of the Long Ledger')]), facts());
    expect(r).toMatchObject({ kind: 'store', rows: [], dropped: 1 });
  });

  it('the built-in names are checked always, the uploaded list too', () => {
    const r = namePoolArrival(batch([n('Zz Bravo'), n('Skarvane')]), facts());
    expect(r).toMatchObject({ kind: 'store', rows: [{ joined: 'Skarvane the Calm' }], dropped: 1 });
  });

  it('with no list ever uploaded the built-in names alone are checked, the batch is stored, and its generation is 0', () => {
    const r = namePoolArrival(batch([n('Zz Bravo'), n('Zz Alpha'), n('Skarvane')]), facts({ list: { state: 'none' } }));
    expect(r).toMatchObject({ kind: 'store', generation: 0, dropped: 1, why: null });
    expect(r.kind === 'store' && r.rows.map((x) => x.joined)).toEqual(['Zz Alpha the Calm', 'Skarvane the Calm']);
  });

  it('an unreadable list stores no name at all and records list-unreadable', () => {
    const r = namePoolArrival(batch([n('Skarvane'), n('Kelvane')]), facts({ list: { state: 'unreadable' } }));
    expect(r).toEqual({ kind: 'store', askId: 7, character: 'dark-lord', generation: 0, rows: [], dropped: 2, why: 'list-unreadable' });
  });

  it('an unreadable list records list-unreadable though no name reaches the check (review 4890 F4)', () => {
    const held = new Set([poolNameKey('Kelvane the Calm')]);
    for (const names of [[n('Sk<arvane')], [n('Kelvane')], []]) {
      const r = namePoolArrival(batch(names), facts({ list: { state: 'unreadable' }, held }));
      expect(r, JSON.stringify(names)).toEqual({
        kind: 'store', askId: 7, character: 'dark-lord', generation: 0, rows: [], dropped: names.length, why: 'list-unreadable',
      });
    }
  });

  it('a throwing check stores no name at all and records check-threw', () => {
    const bad: PoolListRead = { state: 'list', list: { key: 'short', entries: LIST.entries }, generation: 3 };
    const r = namePoolArrival(batch([n('Skarvane'), n('Kelvane')]), facts({ list: bad }));
    expect(r).toEqual({ kind: 'store', askId: 7, character: 'dark-lord', generation: 3, rows: [], dropped: 2, why: 'check-threw' });
  });

  it('a repeat is dropped: a name the pool has held (used or not), a list name, or one earlier in the batch', () => {
    const held = new Set([poolNameKey('Kelvane the Calm')]);
    const listed = listNames('dark-lord')[0]!; // "Skarvex the Unrebased"
    const r = namePoolArrival(batch([n('KELVANE'), n('Skarvex', 'the Unrebased'), n('Ondane'), n('ondane'), n('Brisk')]),
      facts({ held }));
    expect(listed).toBe('Skarvex the Unrebased');
    expect(r).toMatchObject({ kind: 'store', dropped: 3 });
    expect(r.kind === 'store' && r.rows.map((x) => x.joined)).toEqual(['Ondane the Calm', 'Brisk the Calm']);
  });

  it('a doubled space is no new name: a list name, a held one or one earlier in the batch (review 4890 F3)', () => {
    const held = new Set([poolNameKey('Kelvane the Calm')]);
    const r = namePoolArrival(batch([n('Skarvex', 'the  Unrebased'), n('Kelvane', 'the  Calm'), n('Ondane'), n('Ondane', 'the   Calm')]),
      facts({ held }));
    expect(r).toMatchObject({ kind: 'store', dropped: 3 });
    expect(r.kind === 'store' && r.rows.map((x) => x.joined)).toEqual(['Ondane the Calm']);
  });

  it('a name the other character\'s list holds is not a repeat for this one', () => {
    const orbName = listNames('orb')[0]!; // "Lumirel the Softly Shining"
    const [name, ...rest] = orbName.split(' ');
    const r = namePoolArrival(batch([n(name!, rest.join(' '))]), facts());
    expect(r).toMatchObject({ kind: 'store', dropped: 0 });
  });
});

describe('poolNameCheck', () => {
  it('answers clear, hit, list-unreadable or check-threw', () => {
    expect(poolNameCheck(['Skarvane'], { state: 'list', list: LIST, generation: 1 }, BUILT_IN)).toBe('clear');
    expect(poolNameCheck(['Skarvane', 'Zz-Alpha'], { state: 'list', list: LIST, generation: 1 }, BUILT_IN)).toBe('hit');
    expect(poolNameCheck(['Zz-Bravo'], { state: 'none' }, BUILT_IN)).toBe('hit');
    expect(poolNameCheck(['Skarvane'], { state: 'unreadable' }, BUILT_IN)).toBe('list-unreadable');
    expect(poolNameCheck(['Skarvane'], { state: 'list', list: { key: KEY, entries: [] }, generation: 1 }, BUILT_IN)).toBe('check-threw');
  });
});

describe('namePoolServed: only names checked under the list in force (C13; Q6)', () => {
  const rows = [
    { id: 1, joined: 'Skarvane the Calm', listGeneration: 0 },
    { id: 2, joined: 'Kelvane the Calm', listGeneration: 3 },
    { id: 3, joined: 'Ondane the Calm', listGeneration: 2 },
  ];
  it('serves the rows of the current generation, 0 when no list was ever uploaded', () => {
    expect(namePoolServed(rows, { state: 'list', list: LIST, generation: 3 })).toEqual([{ id: 2, name: 'Kelvane the Calm' }]);
    expect(namePoolServed(rows, { state: 'none' })).toEqual([{ id: 1, name: 'Skarvane the Calm' }]);
  });

  it('answers list-unreadable while the list cannot be read, never an empty pool (review 4890 F5)', () => {
    expect(namePoolServed(rows, { state: 'unreadable' })).toBe('list-unreadable');
    expect(namePoolServed([], { state: 'unreadable' })).toBe('list-unreadable');
    expect(namePoolServed([], { state: 'none' })).toEqual([]);
  });
});

describe('poolGenerationOf: the generation a pool name is served and marked under (review 4890 F7)', () => {
  it('the list\'s generation, 0 when no list was ever uploaded, and unreadable while it cannot be read', () => {
    expect(poolGenerationOf({ state: 'list', list: LIST, generation: 3 })).toBe(3);
    expect(poolGenerationOf({ state: 'none' })).toBe(0);
    expect(poolGenerationOf({ state: 'unreadable' })).toBe('unreadable');
  });
});
