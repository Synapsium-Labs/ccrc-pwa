// The programme read's facts port (W96 build 2, design 2026-12-03 section 5.5, N4): the Docs context declares
// `DocsProgrammeFacts` (`server/src/docs/ports.ts`), and the coordination store answers it with one read of the `programs`
// row (`ledgersStore.ts#programmeDocFacts`, through `CoordStore#programmeDocFacts`). The answer keeps "no row" apart from
// "a row with no home", which the goals read cannot (it answers null fields for both).
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { composeDocs } from '../src/docs/routes.js';
import { DOCS_PROGRAMME_FACTS_UNAVAILABLE } from '../../shared/docs.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-docs-facts-'), '.ccrc', 'coord.db')));

const row = (s: CoordStore, slug: string, homeProject: string | null, specPath: string | null): void => {
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject, specPath) VALUES (?, ?, 1, 'active', ?, ?)")
    .run(slug, slug.toUpperCase(), homeProject, specPath);
};

describe('the programme facts read (W96 2.5)', () => {
  it('a row with a home and a pin answers both, as stored', () => {
    const s = store();
    row(s, 'programme-a', 'project-a', 'docs/superpowers/specs/2026-01-01-a-design.md');
    expect(s.programmeDocFacts('programme-a')).toEqual({
      state: 'recorded', homeProject: 'project-a', specPath: 'docs/superpowers/specs/2026-01-01-a-design.md',
    });
  });

  it('a row with no home and no pin is recorded with two nulls', () => {
    const s = store();
    row(s, 'programme-a', null, null);
    expect(s.programmeDocFacts('programme-a')).toEqual({ state: 'recorded', homeProject: null, specPath: null });
  });

  it('no row is unrecorded, never a recorded row of nulls (the goals read cannot tell these apart)', () => {
    const s = store();
    row(s, 'programme-b', null, null);
    expect(s.programmeDocFacts('programme-a')).toEqual({ state: 'unrecorded' });
    // CONTROL: the goals read of the same missing slug answers null fields, the fold this read exists to avoid.
    expect(s.goalsFor('programme-a').specPath).toBeNull();
  });

  it('a store that cannot be read answers unreadable, never a throw', () => {
    const s = store();
    row(s, 'programme-a', 'project-a', null);
    s.db.close();
    expect(s.programmeDocFacts('programme-a')).toEqual({ state: 'unreadable' });
  });

  it('the composition with no facts wired answers unavailable for every slug', () => {
    const docs = composeDocs({ runCcd: async () => { throw new Error('no exec in this test'); }, fleetState: null as never });
    expect(docs.programmeFacts.read('programme-a')).toBe(DOCS_PROGRAMME_FACTS_UNAVAILABLE);
    expect(DOCS_PROGRAMME_FACTS_UNAVAILABLE).toEqual({ state: 'unavailable' });
  });

  it('the composition hands the wired facts on unchanged', () => {
    const s = store();
    row(s, 'programme-a', 'project-a', null);
    const docs = composeDocs({ runCcd: async () => { throw new Error('no exec in this test'); }, fleetState: null as never },
      { programmeFacts: { read: (slug) => s.programmeDocFacts(slug) } });
    expect(docs.programmeFacts.read('programme-a')).toEqual({ state: 'recorded', homeProject: 'project-a', specPath: null });
    expect(docs.programmeFacts.read('programme-z')).toEqual({ state: 'unrecorded' });
  });
});
