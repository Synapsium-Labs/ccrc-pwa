// Temp root cleanup PR 5 (spec 2026-12-02 §5.2, §5.5): the collector lane READS the incarnation spelling `<id>+<inc>`
// before anything writes it. Whose root it is stays ccd's decision, at the act, under the lock; the lane only:
//   - admits `<id>+<inc>` as a temp-root name (`isTmpRootId`, L0's one predicate), so its witness and records join the
//     population;
//   - pre-filters a name on its ROW, `<id>.child` or `<id>.uuid` (`collectRowStands`), never on the bare name: a live
//     child's own incarnation root is never asked;
//   - lifts that pre-filter for a root ccd's census classes `superseded` (a row of its id stands, and the root is not
//     that row's), so an earlier incarnation's root is collected while a later session of the name runs.
// Pure: no ccd runs and no HOME is touched.
import { describe, it, expect } from 'vitest';
import { isTmpRootId } from '../../shared/api.js';
import {
  collectAttentionViews, collectFirstSighting, collectPopulation, collectRowStands, parseCollectCensus, parseCollectRecordName,
  type CollectListing, type CollectLooseCensus,
} from '../src/collectLane.js';

const ID = 'demo-quiet-mesa';
const NAME = `${ID}+a1b2`;
const ROW = [`${ID}.child`];
const hex = (s: string): string => Buffer.from(s, 'utf8').toString('hex');
const listed = (...names: string[]): CollectListing => ({ kind: 'listed', names });
const ABSENT: CollectListing = { kind: 'absent' };
const censusDoc = (entries: { name: string; cls: string }[]): string => JSON.stringify({
  mode: 'collect-census', truncated: false, max: 1024, counts: {},
  entries: entries.map((e) => ({ hex: hex(e.name), class: e.cls })), records: [], recordsUnmeasured: 0,
});
const census = (entries: { name: string; cls: string }[]): CollectLooseCensus =>
  parseCollectCensus(true, censusDoc(entries), '');

describe('the name (L0 `isTmpRootId`)', () => {
  it('`<id>+<4 base36>` is a temp-root name', () => {
    expect(isTmpRootId(NAME)).toBe(true);
    expect(parseCollectRecordName(`${NAME}.1790000000000000000.4242`)).toBe(NAME);
  });

  it.each([`${ID}+`, `${ID}+a1b`, `${ID}+A1B2`, `${ID}+a1b2+c3d4`, '+a1b2', '-x+a1b2', '.x+a1b2'])(
    '%j is none', (name) => { expect(isTmpRootId(name)).toBe(false); });
});

describe('the row pre-filter reads the id before the `+`', () => {
  it('a row of the id stands for its incarnation root', () => {
    expect(collectRowStands(new Set(ROW), NAME)).toBe(true);
    expect(collectRowStands(new Set(ROW), ID)).toBe(true);
  });
});

describe('the census\'s `superseded` class', () => {
  it('is read off the census, beside the loose names', () => {
    const c = census([{ name: ID, cls: 'superseded' }, { name: 'stray', cls: 'loose' }]);
    expect(c).toEqual({ kind: 'measured', truncated: false, looseHex: [hex('stray')], recordHex: [], recordsUnmeasured: 0,
      supersededHex: [hex(ID)] });
  });

  it('lifts the row pre-filter for that root alone: a flat legacy root beside a row that reads a `.tmpinc`', () => {
    const p = collectPopulation({ tmproots: listed(ID, 'demo-calm-reef'), tmpquarantine: ABSENT,
      registryNames: new Set([...ROW, 'demo-calm-reef.child']), loose: census([{ name: ID, cls: 'superseded' }]) });
    expect(p.candidates).toEqual([ID]);
  });

  it('a current incarnation root is no candidate, and an earlier one the census calls superseded is', () => {
    const p = collectPopulation({ tmproots: listed(NAME, `${ID}+zzzz`), tmpquarantine: ABSENT,
      registryNames: new Set(ROW), loose: census([{ name: NAME, cls: 'current' }, { name: `${ID}+zzzz`, cls: 'superseded' }]) });
    expect(p.ids).toEqual([NAME, `${ID}+zzzz`]);
    expect(p.candidates).toEqual([`${ID}+zzzz`]);
    expect(p.refusedNames).toBe(0);
  });

  it('with no census (an older ccd), a root beside a standing row is never a candidate', () => {
    const p = collectPopulation({ tmproots: listed(NAME, ID), tmpquarantine: ABSENT, registryNames: new Set(ROW) });
    expect(p.candidates).toEqual([]);
  });

  it('attention keeps a superseded root listed while the newer row stands, as it keeps a candidate', () => {
    const p = collectPopulation({ tmproots: listed(ID), tmpquarantine: ABSENT, registryNames: new Set(ROW),
      loose: census([{ name: ID, cls: 'superseded' }]) });
    expect([...collectAttentionViews(new Map([[ID, collectFirstSighting(1)]]), p, new Set(ROW)).keys()]).toEqual([ID]);
  });
});

describe('what the census lifts, and what it never does', () => {
  it('a census with no `superseded` entry carries no field, so an older shape reads unchanged', () => {
    expect(census([{ name: 'stray', cls: 'loose' }, { name: ID, cls: 'current' }])).toEqual(
      { kind: 'measured', truncated: false, looseHex: [hex('stray')], recordHex: [], recordsUnmeasured: 0 });
  });

  it('a `superseded` hex that names no listed temp-root id lifts nothing, and adds no id', () => {
    const p = collectPopulation({ tmproots: listed(ID), tmpquarantine: ABSENT, registryNames: new Set(ROW),
      loose: census([{ name: 'demo-other-id', cls: 'superseded' }, { name: '--actor', cls: 'superseded' }]) });
    expect(p.ids).toEqual([ID]);
    expect(p.candidates).toEqual([]);
  });

  it('an unmeasured census lifts nothing', () => {
    const p = collectPopulation({ tmproots: listed(ID), tmpquarantine: ABSENT, registryNames: new Set(ROW),
      loose: { kind: 'unmeasured', why: 'stub' } });
    expect(p.candidates).toEqual([]);
  });

  it('CONTROL: a root with no row of its id is a candidate whatever the census says', () => {
    const p = collectPopulation({ tmproots: listed(NAME), tmpquarantine: ABSENT, registryNames: new Set(),
      loose: census([]) });
    expect(p.candidates).toEqual([NAME]);
  });
});
