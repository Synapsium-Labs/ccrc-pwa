// The session document drawer's pure decisions (native Docs reader wave 93, D-9286, D-9287): where the drawer's bar is drawn, and
// which of the truth line's parts the drawer's line two draws. Line two always draws the branch, the short commit with its copy,
// the dangling-HEAD notice, a draft's entry mark, the fresh chip and Open in browser where the full line would; what it leaves out
// is the full line's, which Page details draws at its top in the drawer.
//
// Mutation table (each break, alone, and the cases that go red):
//   (a) `drawerBarHome` answers `'head'` for every address ....... "an address the reader refuses keeps the bar in the drawer"
//   (b) `via` drawn whatever it says ............................. "the via sentence: dropped when it says nothing new"
//   (c) `via` kept off for local/origin even when they disagree .. "the via sentence: kept when it says something"
//   (d) `relation` drawn when local and origin agree ............. "the relation: everything but agree"
//   (e) `source` drawn for plain committed ........................ "the source: plain committed goes to Page details"
//   (f) `size` or `read` drawn on line two ......................... "size and read time go to Page details"
//   (g) `drawerFold` moves the first icons, not the last ......... "the phone's give-way moves the last icons first ..."
//   (h) `drawerFold` reverses the moved icons ...................... "the phone's give-way moves the last icons first ..."
import { describe, expect, it } from 'vitest';
import type { DocsTreeOk } from '../../shared/docs';
import { drawerBarHome, drawerFold, drawerLineTwo, type DrawerTruthFacts } from '../src/docs/docsDrawerPolicy';

type Via = DocsTreeOk['ref']['via'];
type Relation = DocsTreeOk['ref']['relation'];

const facts = (over: Partial<DrawerTruthFacts> = {}): DrawerTruthFacts => ({ via: 'default:origin-head', relation: 'equal', source: 'committed', ...over });

describe('drawerBarHome: where the bar goes', () => {
  it.each([
    '/docs/demo/specs/a.md', '/docs/demo/specs/a.md?ref=ws/one', '/docs/demo/specs/', '/docs/demo', '/docs', '/docs/~notes/specs/a.md',
  ])('%s parses, so the head draws the bar', (address) => {
    expect(drawerBarHome(address)).toBe('head');
  });

  it.each(['/elsewhere', '/docs/demo/nowhere/a.md'])('an address the reader refuses keeps the bar in the drawer: %s', (address) => {
    expect(drawerBarHome(address)).toBe('drawer');
  });
});

describe('drawerLineTwo: what line two draws', () => {
  it.each<[Via, Relation]>([
    ['default:origin-head', 'equal'], ['qualified', 'equal'], ['qualified', 'local-ahead'], ['local', 'equal'], ['origin', 'equal'],
  ])('the via sentence: dropped when it says nothing new (%s, %s)', (via, relation) => {
    expect(drawerLineTwo(facts({ via, relation })).via).toBe(false);
  });

  it.each<[Via, Relation]>([
    ['default:origin-main', 'equal'], ['default:origin-master', 'equal'], ['default:local-main', 'equal'], ['default:local-master', 'equal'],
    ['local', 'local-ahead'], ['local', 'diverged'], ['origin', 'local-behind'], ['origin', 'unmeasured'], ['local', 'local-only'],
  ])('the via sentence: kept when it says something (%s, %s)', (via, relation) => {
    expect(drawerLineTwo(facts({ via, relation })).via).toBe(true);
  });

  it.each<[Relation, boolean]>([
    ['equal', false], ['local-only', true], ['origin-only', true], ['local-ahead', true], ['local-behind', true], ['diverged', true], ['unmeasured', true],
  ])('the relation: everything but agree (%s)', (relation, drawn) => {
    expect(drawerLineTwo(facts({ via: 'local', relation })).relation).toBe(drawn);
  });

  it.each<[DrawerTruthFacts['source'], boolean]>([
    ['committed', false], ['committed-view', true], ['draft', true], ['version', true], ['none', true], [null, false],
  ])('the source: plain committed goes to Page details (%s)', (source, drawn) => {
    expect(drawerLineTwo(facts({ source })).source).toBe(drawn);
  });

  it('size and read time go to Page details', () => {
    for (const source of ['committed', 'draft', 'version'] as const) {
      const d = drawerLineTwo(facts({ source }));
      expect(d.size, source).toBe(false);
      expect(d.read, source).toBe(false);
    }
  });
});

describe('drawerFold: the phone\'s give-way in the drawer', () => {
  const ROW = ['share', 'export', 'reader-mode'] as const;
  it('the phone\'s give-way moves the last icons first, and Page details keeps the row\'s order', () => {
    expect(drawerFold(ROW, 0)).toEqual({ kept: ROW, moved: [] });
    expect(drawerFold(ROW, 1)).toEqual({ kept: ['share', 'export'], moved: ['reader-mode'] });
    expect(drawerFold(ROW, 2)).toEqual({ kept: ['share'], moved: ['export', 'reader-mode'] });
    expect(drawerFold(ROW, 3)).toEqual({ kept: [], moved: ROW });
  });
  it('a count outside the list is clamped', () => {
    expect(drawerFold(ROW, 9)).toEqual({ kept: [], moved: ROW });
    expect(drawerFold(ROW, -1)).toEqual({ kept: ROW, moved: [] });
    expect(drawerFold([], 2)).toEqual({ kept: [], moved: [] });
  });
});
