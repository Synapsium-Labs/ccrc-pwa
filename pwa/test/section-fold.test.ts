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
//   a page's old choices re-applied over another tab's newer word .. "a write that took forgets the page's choices"
//   the same, after another tab's write rather than this page's ..... "another tab's write forgets the page's refused choices too"
//   a write that takes while reads throw, so the toggle does nothing  "a write that takes while reads throw keeps the page's choice"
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
    act(() => { setSectionFolded('pr', true); });
    expect(readSectionFolded('tasks'), 'the refused choice, after the next write took').toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SECTION_FOLDS_KEY)!)).toEqual({ tasks: 'folded', pr: 'folded' });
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
    act(() => { setSectionFolded('pr', true); });
    expect(readSectionFolded('pr'), 'this page\'s refused choice').toBe(true);
    expect(readSectionFolded('tasks'), 'the other tab\'s newer word').toBe(false);
    expect(reader.result.current[0], 'the reader, after the refused write').toBe(false);
    set.mockRestore();
    reader.unmount();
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
    act(() => { setSectionFolded('pr', true); });
    expect(readSectionFolded('pr'), 'this page\'s new refused choice').toBe(true);
    expect(reader.result.current[0], 'the other tab\'s word, not the page\'s older choice').toBe(false);
    again.mockRestore();
    reader.unmount();
  });

  it('a write that takes while reads throw keeps the page\'s choice, so the toggle still folds', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const { result, unmount } = renderHook(() => useSectionFold('session'));
    expect(result.current[0], 'the default').toBe(false);
    act(() => { result.current[1](); });
    expect(result.current[0], 'folded, though storage cannot be read back').toBe(true);
    act(() => { result.current[1](); });
    expect(result.current[0], 'open again').toBe(false);
    unmount();
  });
});
