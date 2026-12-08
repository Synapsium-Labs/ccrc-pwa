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
  FEWER_LABEL, FOLDABLE_SECTIONS, OVERVIEW_ACT_IDS, OVERVIEW_DOOR_IDS, OVERVIEW_ROWS, OVERVIEW_SWITCH_ID, SECTION_FOLDED_BY_DEFAULT,
  SEE_ALL_LABEL, SESSION_ACT_HOMES, TASK_WINDOW_AFTER, TASK_WINDOW_BEFORE, overviewActs, overviewDoors, parseSectionFolds,
  OVERVIEW_COUNT_SEPARATOR, OVERVIEW_WORD, overviewHandleCount, overviewHandleName, overviewTimersPhrase, sectionFolded, shownRows, taskWindow, tasksByNumber,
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

describe('the section fold (wave H, spec §2.7, D10; wave 231, spec §2.8)', () => {
  it('SECTION_FOLDED_BY_DEFAULT: Worktrees, Work state, Mail and Helpers start folded, the rest open (Timers included), Overview not foldable', () => {
    // Wave 231 (spec §2.8): Routing and Lane are no longer sections, and Worktrees is one, right after Session, folded.
    // Wave 232 (spec §2.8, the operator's ruling of 2026-12-04): Pull requests is no longer a section either.
    // Wave 241 (spec §2.9): Work state, folded (its body is long), right after Programme; Timers, open (a pending timer is
    // short and has a Cancel), right after Tasks.
    expect(SECTION_FOLDED_BY_DEFAULT).toEqual({
      session: false, worktrees: true, programme: false, 'work-state': true, 'landing-line': false, tasks: false,
      timers: false, mail: true, helpers: true,
    });
    expect(FOLDABLE_SECTIONS).toEqual([
      'session', 'worktrees', 'programme', 'work-state', 'landing-line', 'tasks', 'timers', 'mail', 'helpers',
    ]);
    expect(FOLDABLE_SECTIONS).not.toContain('overview');
  });

  it('a stored fold for Work state or Timers reads, and a stored word that does not parse falls back to their defaults', () => {
    expect(parseSectionFolds('{"work-state":"open","timers":"folded"}')).toEqual({ 'work-state': 'open', timers: 'folded' });
    expect(sectionFolded(parseSectionFolds('{"work-state":"open"}'), 'work-state')).toBe(false);
    expect(sectionFolded(parseSectionFolds('{"timers":"folded"}'), 'timers')).toBe(true);
    expect(sectionFolded({}, 'work-state')).toBe(true);
    expect(sectionFolded({}, 'timers')).toBe(false);
    expect(sectionFolded(parseSectionFolds('{"work-state":"maybe","timers":1}'), 'timers')).toBe(false);
  });

  it('a stored fold for a removed section (Routing, Lane, PR) is ignored, never an error, and the rest still read', () => {
    expect(parseSectionFolds('{"routing":"open","lane":"open","mail":"open"}')).toEqual({ mail: 'open' });
    expect(parseSectionFolds('{"routing":"folded","lane":"folded"}')).toEqual({});
    expect(sectionFolded(parseSectionFolds('{"lane":"open"}'), 'worktrees')).toBe(true);
    // Wave 232: the PR section's stored fold, as a browser kept it before the section went.
    expect(parseSectionFolds('{"pr":"folded","tasks":"folded"}')).toEqual({ tasks: 'folded' });
    expect(parseSectionFolds('{"pr":"open"}')).toEqual({});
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
    expect(parseSectionFolds('{"mail":"open","tasks":"sideways"}')).toEqual({ mail: 'open' });
  });

  it('sectionFolded reads the remembered word over the default', () => {
    expect(sectionFolded({ helpers: 'open' }, 'helpers')).toBe(false);
    expect(sectionFolded({ session: 'folded' }, 'session')).toBe(true);
    expect(sectionFolded({}, 'mail')).toBe(true);
    expect(sectionFolded({}, 'tasks')).toBe(false);
  });
});

// Desktop polish wave 232 (spec §2.8): Browser tools is a switch, not a door, and the ⋯ menu's last acts are the section's
// closing rows; the doors are Docs and History.
describe('overviewDoors and overviewActs', () => {
  it('the doors are the menu\'s own entries, in the card\'s order, Docs only when the menu offers it; never Browser tools or Terminal', () => {
    const withDocs = sessionMenu(fleetSession({ project: 'project-a', workspace: 'ws-a' }));
    expect(withDocs.some((e) => e.id === 'session-docs')).toBe(true);
    const doors = overviewDoors(withDocs);
    expect(doors.map((d) => d.id)).toEqual([...OVERVIEW_DOOR_IDS]);
    // The entries themselves, so a door's words and gate are the menu's.
    for (const d of doors) expect(withDocs).toContain(d);
    expect(doors.map((d) => d.id)).not.toContain('open-terminal');
    expect(doors.map((d) => d.id)).not.toContain(OVERVIEW_SWITCH_ID);

    const noDocs = withDocs.filter((e) => e.id !== 'session-docs');
    expect(overviewDoors(noDocs).map((d) => d.id)).toEqual(['open-history']);
  });

  it('the acts are the menu\'s own entries in the menu\'s order: Move, Renew (a coordinator\'s), then Archive or Restore', () => {
    const coordinator = sessionMenu(fleetSession({ project: 'project-a', role: 'coordinator' }));
    const acts = overviewActs(coordinator);
    expect(acts.map((a) => a.id)).toEqual(['session-swap', 'session-renew', 'session-archive']);
    for (const a of acts) expect(coordinator).toContain(a);
    expect(acts.find((a) => a.id === 'session-archive')?.danger).toBe(true);
    const putAway = sessionMenu(fleetSession({ project: 'project-a', workspace: 'ws-b', archivedAt: 9 }));
    expect(overviewActs(putAway).map((a) => a.id)).toEqual(['session-swap', 'session-restore']);
    // Every act id is a home of the census, and the switch is the switch's.
    for (const id of OVERVIEW_ACT_IDS) expect(SESSION_ACT_HOMES[id]).toBe('overview-act');
    expect(SESSION_ACT_HOMES[OVERVIEW_SWITCH_ID]).toBe('overview-switch');
  });

  it('before the first frame, the menu offers Browser tools disabled, and the switch row reads it from there', () => {
    const menu = sessionMenu(null);
    expect(overviewDoors(menu).map((d) => d.id)).toEqual(['open-history']);
    expect(menu.find((d) => d.id === OVERVIEW_SWITCH_ID)?.enabled).toBe(false);
  });
});

// TASKS FOLLOW THE WORK (wave 231, spec §2.8): folded to its window, the Tasks section shows the three tasks before the
// running one, the running one and the two after it, in the list's number order, with a gap row where tasks are left out
// at either end; with none running the first unfinished one stands in; with everything done, the last six. The pill reads
// the running task's place over the total, or the done count over the total with none running.
describe('taskWindow', () => {
  type S = 'in_progress' | 'pending' | 'completed';
  /** `n` tasks, the first `done` completed, task `run` (1-based) running, the rest pending. */
  const list = (n: number, done: number, run: number | null): S[] => Array.from({ length: n }, (_, i) => (
    run !== null && i === run - 1 ? 'in_progress' : i < done ? 'completed' : 'pending'
  ));
  /** The rows as text: a task by its 1-based place, a gap as `…<count>`. */
  const drawn = (w: ReturnType<typeof taskWindow>): string[] => w.rows.map((r) => (r.kind === 'gap' ? `…${r.count}` : String(r.at + 1)));

  it('pins the sizes: three before, two after, six rows', () => {
    expect(TASK_WINDOW_BEFORE).toBe(3);
    expect(TASK_WINDOW_AFTER).toBe(2);
  });

  it('50 tasks, task 25 running: 22 to 27, a gap each side, the pill "25 / 50"', () => {
    const w = taskWindow(list(50, 24, 25), false, true);
    expect(drawn(w)).toEqual(['…21', '22', '23', '24', '25', '26', '27', '…23']);
    expect(w.pill).toBe('25 / 50');
    expect(w.more).toBe(44);
  });

  it('the running task first, second, last: the six rows stay inside the list, the gap only where tasks are cut', () => {
    expect(drawn(taskWindow(list(50, 0, 1), false, true))).toEqual(['1', '2', '3', '4', '5', '6', '…44']);
    expect(taskWindow(list(50, 0, 1), false, true).pill).toBe('1 / 50');
    expect(drawn(taskWindow(list(50, 1, 2), false, true))).toEqual(['1', '2', '3', '4', '5', '6', '…44']);
    expect(drawn(taskWindow(list(50, 49, 50), false, true))).toEqual(['…44', '45', '46', '47', '48', '49', '50']);
    expect(taskWindow(list(50, 49, 50), false, true).pill).toBe('50 / 50');
    // Third and fourth: the window starts at the first task, then leaves one out.
    expect(drawn(taskWindow(list(50, 3, 4), false, true))).toEqual(['1', '2', '3', '4', '5', '6', '…44']);
    expect(drawn(taskWindow(list(50, 4, 5), false, true))).toEqual(['…1', '2', '3', '4', '5', '6', '7', '…43']);
  });

  it('fewer than six tasks: every task, no gap, nothing to see all of', () => {
    for (let n = 1; n <= 6; n += 1) {
      const w = taskWindow(list(n, 0, 1), false, true);
      expect(drawn(w), `n ${n}`).toEqual(Array.from({ length: n }, (_, i) => String(i + 1)));
      expect(w.more, `n ${n}`).toBe(0);
    }
    expect(taskWindow([], false, true)).toEqual({ rows: [], more: 0, pill: '0 / 0' });
  });

  it('none running: the first unfinished task stands in, and the pill is the done count over the total', () => {
    const w = taskWindow(list(50, 30, null), false, true);
    expect(drawn(w)).toEqual(['…27', '28', '29', '30', '31', '32', '33', '…17']);
    expect(w.pill).toBe('30 / 50');
    // A stale list (`running` false): its in_progress task does not count as running.
    const stale = taskWindow(list(50, 24, 25), false, false);
    expect(drawn(stale)).toEqual(['…21', '22', '23', '24', '25', '26', '27', '…23']);
    expect(stale.pill).toBe('24 / 50');
  });

  it('everything done: the last six, and the pill is the done count', () => {
    const w = taskWindow(list(50, 50, null), false, true);
    expect(drawn(w)).toEqual(['…44', '45', '46', '47', '48', '49', '50']);
    expect(w.pill).toBe('50 / 50');
  });

  it('open (See all): every task, no gap, and the fold still says how many it hides', () => {
    const w = taskWindow(list(50, 24, 25), true, true);
    expect(drawn(w)).toEqual(Array.from({ length: 50 }, (_, i) => String(i + 1)));
    expect(w.more).toBe(44);
  });

  it('tasksByNumber orders by the task number, not the status', () => {
    const t = (id: string, status: S) => ({ id, status });
    expect(tasksByNumber([t('10', 'pending'), t('2', 'in_progress'), t('1', 'completed')]).map((x) => x.id)).toEqual(['1', '2', '10']);
  });
});

// Wave 241 (spec §2.9): the closed phone handle names the pending timers, so a reader of the page sees them without opening
// the sheet. A count nobody measured (`null`, a read in flight or failed) is no count, and says plain "Overview".
describe('overviewHandleName', () => {
  it('Overview for none or an unmeasured count, one timer, then n timers, with a middle dot between', () => {
    expect(overviewHandleName(null)).toBe('Overview');
    expect(overviewHandleName(0)).toBe('Overview');
    expect(overviewHandleName(1)).toBe('Overview · 1 timer');
    expect(overviewHandleName(2)).toBe('Overview · 2 timers');
    expect(overviewHandleName(12)).toBe('Overview · 12 timers');
    expect(overviewHandleName(2)).toContain(' · ');
  });

  // The handle (L4) renders the word and the count part from these two exports and never slices or spells the name itself.
  it('the name is the word plus the count part, and the count part is empty for none or an unmeasured count', () => {
    expect(OVERVIEW_WORD).toBe('Overview');
    expect(overviewHandleCount(null)).toBe('');
    expect(overviewHandleCount(0)).toBe('');
    expect(overviewHandleCount(1)).toBe(' · 1 timer');
    expect(overviewHandleCount(2)).toBe(' · 2 timers');
    expect(overviewHandleCount(12)).toBe(' · 12 timers');
    for (const n of [null, 0, 1, 2, 12]) expect(overviewHandleName(n)).toBe(`${OVERVIEW_WORD}${overviewHandleCount(n)}`);
  });

  // The desk button (wave 241, spec §2.9) draws the phrase in a span of its own and the separator with the word, so the
  // handle's count part and the button's two parts are one owner's words.
  it('the timers phrase is empty for none or an unmeasured count, else "1 timer" or "n timers"', () => {
    expect(overviewTimersPhrase(null)).toBe('');
    expect(overviewTimersPhrase(0)).toBe('');
    expect(overviewTimersPhrase(-1)).toBe('');
    expect(overviewTimersPhrase(1)).toBe('1 timer');
    expect(overviewTimersPhrase(2)).toBe('2 timers');
    expect(overviewTimersPhrase(12)).toBe('12 timers');
  });

  it('the count part is the separator and the phrase, and the separator is a spaced middle dot', () => {
    expect(OVERVIEW_COUNT_SEPARATOR).toBe(' · ');
    for (const n of [null, 0, -1, 1, 2, 12]) {
      expect(overviewHandleCount(n)).toBe(overviewTimersPhrase(n) === '' ? '' : `${OVERVIEW_COUNT_SEPARATOR}${overviewTimersPhrase(n)}`);
    }
  });
});
