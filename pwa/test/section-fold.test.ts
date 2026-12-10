// The overview card's remembered section folds (wave H, task H1; spec 2026-11-29 §2.7, D9 and D10): one storage owner,
// `sectionFold.ts`, under `ccrc-overview-folds`.
//
// RED FIRST, and what each case catches:
//   a default read from anywhere but SECTION_FOLDED_BY_DEFAULT ..... "with nothing stored, each section reads its default"
//   a fold kept per hook or per mount, not per browser ............. "a toggle survives a remount, and a second hook sees it"
//   a stored value that does not parse read as a fold, or rewritten  "a stored value that does not parse…"
//   a toggle that loses the other sections' words ................. "a toggle keeps every other section's word"
//   a private window that cannot fold ............................. "storage that throws still folds for the visit"
//   a refused write that storage's stale word then overrides ...... "a refused write: the page's choice holds"
//   a write after a refused one that drops the refused choice ...... "a write after a refused one stores the folds in force"
//   a page's old choices re-applied over another tab's newer word .. "a write that took forgets the page's choices, so…"
//   the same with no reader mounted (the forget-after-write line) .. "a write that took forgets the page's choices with no reader…"
//   the same, after another tab's write rather than this page's ..... "another tab's write forgets the page's refused choices too"
//   a write that takes while reads throw, so the toggle does nothing  "a write that takes while reads throw keeps the page's choice"
//   another tab's event wiping the choices while reads throw ........ "while reads throw, another tab's event keeps the page's choices"
//   that event lost, so a refused choice outlives the other tab ..... "a refused write, then reads that throw while another tab…"
//   the same for a choice kept by a write that took while reads threw "a write that took while reads threw, then another tab's…"
//   a mounted section left drawing the forgotten choice ............. "reads recover after the event: a mounted reader is told…"
//   a dead first click when that click is the first read that works .. "reads recover after the event and the first read that works…"
//   a choice made after the event forgotten with the older ones ..... "a toggle refused after the event, before reads recover…"
//   a blind write over the other tab's word while reads still throw .. "a write that would take while reads still throw after…"
//   a write held for an event already followed ...................... "an event heard while reads work clears the mark…"
//   an event lost with no section mounted ........................... "another tab's event with no section mounted is heard…"
//   a test reset that keeps the waiting mark (a case's order leaks) .. "the test reset clears the waiting mark, so a write…"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { FOLDABLE_SECTIONS, SECTION_FOLDED_BY_DEFAULT } from '../src/inspector/overviewWords';
import {
  readSectionFolded, resetSectionFoldsForTests, SECTION_FOLDS_KEY, setSectionFolded, useSectionFold,
} from '../src/inspector/sectionFold';

beforeEach(() => { resetSectionFoldsForTests(); window.localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); resetSectionFoldsForTests(); window.localStorage.clear(); });

describe('useSectionFold', () => {
  it('the key is ccrc-overview-folds', () => {
    expect(SECTION_FOLDS_KEY).toBe('ccrc-overview-folds');
  });

  it('with nothing stored, each section reads its default (Mail, Helpers, Routing, Lane folded)', () => {
    for (const id of FOLDABLE_SECTIONS) {
      const { result, unmount } = renderHook(() => useSectionFold(id));
      expect(result.current[0], id).toBe(SECTION_FOLDED_BY_DEFAULT[id]);
      unmount();
    }
    expect(window.localStorage.getItem(SECTION_FOLDS_KEY), 'a read writes nothing').toBeNull();
  });

  it('a toggle survives a remount, and a second hook sees it at once', () => {
    const a = renderHook(() => useSectionFold('helpers'));
    const b = renderHook(() => useSectionFold('helpers'));
    expect(a.result.current[0]).toBe(true);
    act(() => { a.result.current[1](); });
    expect(a.result.current[0]).toBe(false);
    expect(b.result.current[0], 'the second instance').toBe(false);
    a.unmount();
    b.unmount();
    const again = renderHook(() => useSectionFold('helpers'));
    expect(again.result.current[0], 'after a remount (the next session)').toBe(false);
    expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY) ?? 'null')).toEqual({ helpers: 'open' });
    again.unmount();
  });

  it('a toggle keeps every other section\'s word', () => {
    setSectionFolded('session', true);
    setSectionFolded('mail', false);
    expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY) ?? 'null')).toEqual({ session: 'folded', mail: 'open' });
    expect(readSectionFolded('session')).toBe(true);
    expect(readSectionFolded('mail')).toBe(false);
  });

  it('a stored value that does not parse falls back to the defaults and is rewritten only on the next toggle', () => {
    for (const bad of ['not json', '{"helpers":"closed"}', '[1,2]']) {
      resetSectionFoldsForTests();
      window.localStorage.setItem(SECTION_FOLDS_KEY, bad);
      const { result, unmount } = renderHook(() => useSectionFold('helpers'));
      expect(result.current[0], bad).toBe(true);
      for (const id of FOLDABLE_SECTIONS) expect(readSectionFolded(id), `${bad} ${id}`).toBe(SECTION_FOLDED_BY_DEFAULT[id]);
      expect(window.localStorage.getItem(SECTION_FOLDS_KEY), `${bad}: left as it is`).toBe(bad);
      act(() => { result.current[1](); });
      expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY) ?? 'null'), `${bad}: rewritten`).toEqual({ helpers: 'open' });
      unmount();
    }
  });

  it('storage that throws (a private window) still folds for the visit', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    const { result, unmount } = renderHook(() => useSectionFold('session'));
    expect(result.current[0]).toBe(false);
    act(() => { result.current[1](); });
    expect(result.current[0]).toBe(true);
    act(() => { result.current[1](); });
    expect(result.current[0]).toBe(false);
    unmount();
  });

  it('a refused write: the page\'s choice holds over storage\'s stale word until another tab writes the key', () => {
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const { result, unmount } = renderHook(() => useSectionFold('tasks'));
    act(() => { result.current[1](); });
    expect(result.current[0], 'the page\'s choice').toBe(true);
    set.mockRestore();
    // Another tab writes the key: storage speaks again.
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(result.current[0], 'storage\'s word, after another tab wrote').toBe(false);
    unmount();
  });

  it('a write after a refused one stores the folds in force, so the refused choice is kept', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('tasks', true); });
    set.mockRestore();
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('tasks'), 'the refused choice, after the next write took').toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY)!)).toEqual({ tasks: 'folded', programme: 'folded' });
  });

  it('a write that took forgets the page\'s choices, so a later refused write does not re-apply them over another tab\'s word', () => {
    act(() => { setSectionFolded('tasks', true); });
    // A mounted reader hears the other tab's write, as the card's sections do; with no hook mounted nothing listens.
    const reader = renderHook(() => useSectionFold('tasks'));
    expect(reader.result.current[0]).toBe(true);
    // Another tab opens Tasks.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(reader.result.current[0], 'the reader follows the other tab').toBe(false);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('programme'), 'this page\'s refused choice').toBe(true);
    expect(readSectionFolded('tasks'), 'the other tab\'s newer word').toBe(false);
    expect(reader.result.current[0], 'the reader, after the refused write').toBe(false);
    set.mockRestore();
    reader.unmount();
  });

  // Wave 223 (review 4699 T1): the same rule with NOBODY mounted, so no listener hears the other tab and only the forget
  // after a write that took keeps the page's old choice off the other tab's word. The case above has a mounted reader,
  // which forgets on the event; this one is what the forget-after-write line itself protects.
  it('a write that took forgets the page\'s choices with no reader mounted, so a refused write leaves another tab\'s word', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    act(() => { setSectionFolded('tasks', true); });
    expect(set, 'the write took').toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(SECTION_FOLDS_KEY)).toBe('{"tasks":"folded"}');
    set.mockRestore();
    // Another tab opens Tasks; no section is mounted here, so no event is heard.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('programme'), 'this page\'s refused choice').toBe(true);
    expect(readSectionFolded('tasks'), 'the other tab\'s word, not the page\'s older choice').toBe(false);
    refuse.mockRestore();
  });

  it('another tab\'s write forgets the page\'s refused choices too, so a later refused write does not re-apply them over its word', () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('tasks', true); });
    expect(reader.result.current[0], 'the refused choice holds').toBe(true);
    set.mockRestore();
    // Another tab opens Tasks; the mounted reader hears it.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(reader.result.current[0], 'the other tab\'s word').toBe(false);
    // A later refused write of another section must not bring the older refused choice back.
    const again = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('programme'), 'this page\'s new refused choice').toBe(true);
    expect(reader.result.current[0], 'the other tab\'s word, not the page\'s older choice').toBe(false);
    again.mockRestore();
    reader.unmount();
  });

  it('a write that takes while reads throw keeps the page\'s choice, so the toggle still folds', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const { result, unmount } = renderHook(() => useSectionFold('session'));
    expect(result.current[0], 'the default').toBe(false);
    act(() => { result.current[1](); });
    // Review 4699 T7: the write took (jsdom's own setItem ran and did not throw), so this is the shape the guard is for.
    expect(set, 'the write was made').toHaveBeenCalledTimes(1);
    expect(set.mock.results[0]!.type, 'and it took').toBe('return');
    expect(result.current[0], 'folded, though storage cannot be read back').toBe(true);
    act(() => { result.current[1](); });
    expect(result.current[0], 'open again').toBe(false);
    unmount();
  });

  // Wave 223 (review 4699 C4): the header's case (1) holds against another tab too. While reads throw, the page's choices
  // are all there is to read, so another tab's event (a write of the key, or a clear) must not snap every section back to
  // its default: storage's word cannot be read to follow it anyway.
  it('while reads throw, another tab\'s event keeps the page\'s choices, so the visit still folds', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const { result, unmount } = renderHook(() => useSectionFold('session'));
    act(() => { result.current[1](); });
    expect(result.current[0], 'folded by this page').toBe(true);
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(result.current[0], 'after another tab wrote the key').toBe(true);
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: null })); });
    expect(result.current[0], 'after another tab cleared storage').toBe(true);
    unmount();
  });

  // Wave 224 (review 4729 N1): the event heard while reads throw is not lost. The refused flag is cleared at once and the
  // page's choices are forgotten at the first read that works, so once reads recover the other tab's word reads, and a
  // later refused write of this page does not lay the older choice back over it.
  it('a refused write, then reads that throw while another tab writes the key: once reads recover, the other tab\'s word reads', () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { reader.result.current[1](); });
    expect(reader.result.current[0], 'the refused choice holds').toBe(true);
    refuse.mockRestore();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    // Another tab opens Tasks while this page cannot read storage.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(reader.result.current[0], 'while reads throw, the page\'s choice (C4)').toBe(true);
    reads.mockRestore();
    expect(readSectionFolded('tasks'), 'reads recovered: the other tab\'s word, not the page\'s older choice').toBe(false);
    const again = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('programme'), 'this page\'s new refused choice').toBe(true);
    expect(readSectionFolded('tasks'), 'after a later refused write, still the other tab\'s word').toBe(false);
    expect(reader.result.current[0], 'the reader too').toBe(false);
    again.mockRestore();
    reader.unmount();
  });

  it('a write that took while reads threw, then another tab\'s write: once reads recover, a refused write leaves the other tab\'s word', () => {
    const reader = renderHook(() => useSectionFold('session'));
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    act(() => { reader.result.current[1](); });
    expect(reader.result.current[0], 'folded by this page, the write took').toBe(true);
    // Another tab opens Session while this page cannot read storage.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"session":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(reader.result.current[0], 'while reads throw, the page\'s choice (C4)').toBe(true);
    reads.mockRestore();
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('programme'), 'this page\'s refused choice').toBe(true);
    expect(readSectionFolded('session'), 'the other tab\'s word, not the choice kept while reads threw').toBe(false);
    expect(reader.result.current[0], 'the reader too').toBe(false);
    refuse.mockRestore();
    reader.unmount();
  });

  // Wave 225 (review 4746 F1): the first read that works after the event forgets the page's older choice inside a read,
  // so a mounted section is told (one notify, a microtask after the read) and draws the other tab's word; and its toggle
  // flips the value it drew, so the first click after recovery always changes what is drawn.
  it('reads recover after the event: a mounted reader is told and draws the other tab\'s word, and one click changes it', async () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { reader.result.current[1](); });
    expect(reader.result.current[0], 'the refused choice holds').toBe(true);
    refuse.mockRestore();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    expect(reader.result.current[0], 'while reads throw, the page\'s choice (C4)').toBe(true);
    reads.mockRestore();
    // The first read that works is another section's (here a direct read): it forgets the older choice and tells.
    await act(async () => { readSectionFolded('programme'); });
    expect(reader.result.current[0], 'the mounted reader draws the other tab\'s word').toBe(false);
    act(() => { reader.result.current[1](); });
    expect(reader.result.current[0], 'one click folds it').toBe(true);
    reader.unmount();
  });

  it('reads recover after the event and the first read that works is the click itself: the click still changes what is drawn', () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { reader.result.current[1](); });
    refuse.mockRestore();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    reads.mockRestore();
    const drawn = reader.result.current[0];
    expect(drawn, 'nothing has read since reads recovered: the older choice is still drawn').toBe(true);
    act(() => { reader.result.current[1](); });
    expect(reader.result.current[0], 'the first click changes what is drawn').toBe(!drawn);
    reader.unmount();
  });

  // Wave 225 (review 4746 F2): the forget at recovery takes only the choices that pre-date the event. A toggle made after
  // it keeps its key, and a write that would take while reads still throw is held, so it cannot store the page's older
  // choices over the other tab's word for keys this page did not choose after the event.
  it('a toggle refused after the event, before reads recover, keeps its key; the older choice is forgotten', () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('tasks', true); });
    act(() => { setSectionFolded('programme', true); });
    refuse.mockRestore();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    const again = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('session', true); });
    // PR was chosen before the event and is chosen again after it: the newer choice is the one that counts.
    act(() => { setSectionFolded('programme', true); });
    expect(readSectionFolded('session'), 'while reads throw, the new choice').toBe(true);
    reads.mockRestore();
    again.mockRestore();
    expect(readSectionFolded('session'), 'reads recovered: the choice made after the event').toBe(true);
    expect(readSectionFolded('programme'), 'reads recovered: a choice made again after the event').toBe(true);
    expect(readSectionFolded('tasks'), 'reads recovered: the other tab\'s word over the older choice').toBe(false);
    reader.unmount();
  });

  it('a write that would take while reads still throw after the event does not overwrite the other tab\'s word', () => {
    const reader = renderHook(() => useSectionFold('tasks'));
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('tasks', true); });
    refuse.mockRestore();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    // Another tab opens Tasks and folds PR while this page cannot read storage.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open","programme":"folded"}');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY })); });
    act(() => { setSectionFolded('session', true); });
    expect(readSectionFolded('session'), 'while reads throw, the new choice').toBe(true);
    reads.mockRestore();
    expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY) ?? 'null'), 'storage keeps the other tab\'s words')
      .toMatchObject({ tasks: 'open', programme: 'folded' });
    expect(readSectionFolded('tasks'), 'the other tab\'s word').toBe(false);
    expect(readSectionFolded('programme'), 'the other tab\'s word').toBe(true);
    expect(readSectionFolded('session'), 'the choice made after the event').toBe(true);
    reader.unmount();
  });

  // Wave 225: the hold is for an event heard while reads threw and not yet followed. An event heard while reads work is
  // followed at once (the choices forgotten), so it clears that mark, and a later toggle while reads throw writes as case
  // (1) says, rather than being held for an event already followed.
  it('an event heard while reads work clears the mark of one heard while they threw, so a later write is made, not held', () => {
    renderHook(() => useSectionFold('tasks')).unmount();
    const reads = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY }));
    reads.mockRestore();
    window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY }));
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const set = vi.spyOn(Storage.prototype, 'setItem');
    act(() => { setSectionFolded('session', true); });
    expect(set, 'the write was made').toHaveBeenCalledTimes(1);
    expect(readSectionFolded('session'), 'and the toggle folds').toBe(true);
  });

  // Wave 225 (review 4746 F9): another tab's event is heard with no section mounted. One listener, installed with the
  // first subscribe and kept, so the next mount does not lay an older refused choice over the newer word (case (2)).
  it('another tab\'s event with no section mounted is heard, so the next mount draws the other tab\'s word', () => {
    renderHook(() => useSectionFold('tasks')).unmount();
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    act(() => { setSectionFolded('tasks', true); });
    expect(readSectionFolded('tasks'), 'the refused choice').toBe(true);
    refuse.mockRestore();
    // Another tab opens Tasks; nothing here is mounted.
    window.localStorage.setItem(SECTION_FOLDS_KEY, '{"tasks":"open"}');
    window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY }));
    const reader = renderHook(() => useSectionFold('tasks'));
    expect(reader.result.current[0], 'the other tab\'s word, not the older refused choice').toBe(false);
    reader.unmount();
  });

  // Wave 226 (review 4768 F3): the test reset is every case's only isolation from the mark a case leaves (the case above
  // that keeps the choices through an event heard while reads throw ends with it set). So the reset clears it: after it, a
  // toggle while reads throw writes as case (1) says, rather than being held for an event of an earlier case. Without
  // this case, a reset that kept the mark reds only under a shuffled order.
  it('the test reset clears the waiting mark, so a write while reads throw is made, not held', () => {
    renderHook(() => useSectionFold('tasks')).unmount();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    act(() => { setSectionFolded('tasks', true); });
    window.dispatchEvent(new StorageEvent('storage', { key: SECTION_FOLDS_KEY }));
    resetSectionFoldsForTests();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    act(() => { setSectionFolded('session', true); });
    expect(set, 'the write was made').toHaveBeenCalledTimes(1);
    expect(readSectionFolded('session'), 'and the toggle folds').toBe(true);
  });
});
