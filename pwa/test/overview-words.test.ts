// The overview card's row rule and door list (session overview card, plan wave A, tasks A1 and A3).
//
// RED FIRST, and what each case catches:
//   the limit spelled as a literal or off by one ................ "…at and around OVERVIEW_ROWS"
//   an open section that loses its way back ...................... "…open, the fold still says how many fold away"
//   a door read from a second list, or Terminal among them ....... "…the menu's own entries, in the card's order"
//   wave H (spec §2.7): the limit not four, the old words .......... "folds past four rows", "says the fold in words"
//   a default other than D10's, or a section missing ............. "SECTION_FOLDED_BY_DEFAULT: Mail, Helpers, Routing…"
//   a stored value that does not parse read as a fold ............ "parseSectionFolds keeps only…"
import { describe, expect, it } from 'vitest';
import { fleetSession } from './fleetFixture';
import { sessionMenu } from '../src/session/sessionMenu';
import {
  FEWER_LABEL, FOLDABLE_SECTIONS, OVERVIEW_DOOR_IDS, OVERVIEW_ROWS, SECTION_FOLDED_BY_DEFAULT, SEE_ALL_LABEL,
  overviewDoors, parseSectionFolds, sectionFolded, shownRows,
} from '../src/inspector/overviewWords';

describe('shownRows', () => {
  // Wave B, B0 (review 4450 F6): every other case derives its counts from the constant, so the product decision is
  // pinned here alone, and changing the limit is a visible decision. Wave H (spec §2.7): four rows, then See all.
  it('folds past four rows: OVERVIEW_ROWS is 4', () => {
    expect(OVERVIEW_ROWS).toBe(4);
  });

  it('draws every row up to OVERVIEW_ROWS and folds the rest, at and around OVERVIEW_ROWS', () => {
    for (let total = 0; total <= 12; total += 1) {
      const folded = shownRows(total, false);
      expect(folded, `total ${total}`).toEqual({
        shown: Math.min(total, OVERVIEW_ROWS), more: Math.max(0, total - OVERVIEW_ROWS),
      });
    }
    expect(shownRows(OVERVIEW_ROWS, false)).toEqual({ shown: OVERVIEW_ROWS, more: 0 });
    expect(shownRows(OVERVIEW_ROWS + 1, false)).toEqual({ shown: OVERVIEW_ROWS, more: 1 });
  });

  it('open, every row is drawn and the fold still says how many fold away', () => {
    expect(shownRows(7, true)).toEqual({ shown: 7, more: 7 - OVERVIEW_ROWS });
    expect(shownRows(3, true)).toEqual({ shown: 3, more: 0 });
  });

  it('takes another limit when given one, and reads a total that is not a count as none', () => {
    expect(shownRows(4, false, 2)).toEqual({ shown: 2, more: 2 });
    expect(shownRows(-1, false)).toEqual({ shown: 0, more: 0 });
    expect(shownRows(Number.NaN, true)).toEqual({ shown: 0, more: 0 });
  });

  it('says the fold in words', () => {
    expect(SEE_ALL_LABEL).toBe('See all');
    expect(FEWER_LABEL).toBe('Show fewer');
  });
});

describe('the section fold (wave H, spec §2.7, D10)', () => {
  it('SECTION_FOLDED_BY_DEFAULT: Mail, Helpers, Routing and Lane start folded, the rest open, Overview not foldable', () => {
    expect(SECTION_FOLDED_BY_DEFAULT).toEqual({
      session: false, programme: false, pr: false, 'landing-line': false, tasks: false,
      mail: true, helpers: true, routing: true, lane: true,
    });
    expect(FOLDABLE_SECTIONS).toEqual(['session', 'programme', 'pr', 'landing-line', 'tasks', 'mail', 'helpers', 'routing', 'lane']);
    expect(FOLDABLE_SECTIONS).not.toContain('overview');
  });

  it('parseSectionFolds keeps only a known section\'s open or folded word; anything else reads the default', () => {
    expect(parseSectionFolds(null)).toEqual({});
    expect(parseSectionFolds('{"helpers":"open","session":"folded"}')).toEqual({ helpers: 'open', session: 'folded' });
    for (const bad of ['not json', '[]', '"folded"', 'null', '7', '{"helpers":true}', '{"helpers":"closed"}', '{"overview":"folded"}']) {
      const folds = parseSectionFolds(bad);
      expect(folds, bad).toEqual({});
      for (const id of FOLDABLE_SECTIONS) expect(sectionFolded(folds, id), `${bad} ${id}`).toBe(SECTION_FOLDED_BY_DEFAULT[id]);
    }
    // One bad word does not cost the good ones.
    expect(parseSectionFolds('{"mail":"open","lane":"sideways"}')).toEqual({ mail: 'open' });
  });

  it('sectionFolded reads the remembered word over the default', () => {
    expect(sectionFolded({ helpers: 'open' }, 'helpers')).toBe(false);
    expect(sectionFolded({ session: 'folded' }, 'session')).toBe(true);
    expect(sectionFolded({}, 'mail')).toBe(true);
    expect(sectionFolded({}, 'tasks')).toBe(false);
  });
});

describe('overviewDoors', () => {
  it('are the menu\'s own entries, in the card\'s order, Docs only when the menu offers it, Terminal never', () => {
    const withDocs = sessionMenu(fleetSession({ project: 'project-a', workspace: 'ws-a' }));
    expect(withDocs.some((e) => e.id === 'session-docs')).toBe(true);
    const doors = overviewDoors(withDocs);
    expect(doors.map((d) => d.id)).toEqual([...OVERVIEW_DOOR_IDS]);
    // The entries themselves, so a door's words and gate are the menu's.
    for (const d of doors) expect(withDocs).toContain(d);
    expect(doors.map((d) => d.id)).not.toContain('open-terminal');

    const noDocs = withDocs.filter((e) => e.id !== 'session-docs');
    expect(overviewDoors(noDocs).map((d) => d.id)).toEqual(['open-history', 'session-browser']);
  });

  it('before the first frame, offers the menu\'s disabled Browser tools as the menu does', () => {
    const doors = overviewDoors(sessionMenu(null));
    expect(doors.map((d) => d.id)).toEqual(['open-history', 'session-browser']);
    expect(doors.find((d) => d.id === 'session-browser')?.enabled).toBe(false);
  });
});
