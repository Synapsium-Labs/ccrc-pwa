// The face on the place (Overlord W1 home B, Task 6; plan question 11): the character at scale 4 in `useMood()`'s mood, the
// mood's cause in its accessible name, played for `MOOD_PLAY_MS` after each change and then still. `useMood` is replaced by a
// handle the test turns; `face-mark.test.tsx` pins the mood itself, and the bar's mark, over the real store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ART } from '@overlord/ui';
import { DEFAULT_CHARACTER, type Mood } from '../../shared/face';
import { MOOD_PLAY_MS } from '../src/face/FaceMark';
import { MOOD_RULES } from '../src/face/mood';
import { FacePart } from '../src/overlord/FacePart';
import { CHARACTER_NAMES_STORAGE_KEY, initCharacter, resetCharacterForTests } from '../src/lib/character';

const handle: { mood: Mood; cause: string } = { mood: 'sleeping', cause: 'nothing needs anyone' };
vi.mock('../src/face/useMood', () => ({ useMood: () => ({ mood: handle.mood, cause: handle.cause }) }));

beforeEach(() => {
  handle.mood = 'sleeping';
  handle.cause = 'nothing needs anyone';
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const face = (): SVGElement => screen.getByRole('img') as unknown as SVGElement;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('FacePart', () => {
  it('draws the character at scale 4: 128 px', () => {
    render(<FacePart />);
    expect(face().getAttribute('width')).toBe('128');
    expect(face().getAttribute('height')).toBe('128');
  });

  it('the accessible name is the art\'s label and then the cause, for every mood the console can wear', () => {
    const { rerender } = render(<FacePart />);
    // The default character, the Dark Lord since the rebrand to Overlord (design §2.3).
    expect(DEFAULT_CHARACTER).toBe('dark-lord');
    expect(face().getAttribute('aria-label')).toBe(`${ART['dark-lord'].sleeping.label}: nothing needs anyone`);
    handle.mood = 'alert';
    handle.cause = MOOD_RULES.alert.kind === 'measured' ? MOOD_RULES.alert.cause : '';
    rerender(<FacePart />);
    expect(face().getAttribute('aria-label')).toBe(`${ART['dark-lord'].alert.label}: a session has a question for you`);
    expect(face().getAttribute('aria-label')).toContain(handle.cause);
  });

  // Review 4858 F3: a saved name leads the accessible name, isolated (review 4849 F9).
  it('a saved name leads the accessible name, between a first strong isolate and its pop', () => {
    const fsi = String.fromCodePoint(0x2068);
    const pdi = String.fromCodePoint(0x2069);
    localStorage.setItem(CHARACTER_NAMES_STORAGE_KEY, JSON.stringify({ 'dark-lord': 'Lumirel' }));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    try {
      resetCharacterForTests();
      act(() => { initCharacter(); });
      render(<FacePart />);
      expect(face().getAttribute('aria-label')).toBe(`${fsi}Lumirel${pdi}, ${ART['dark-lord'].sleeping.label}: nothing needs anyone`);
    } finally {
      resetCharacterForTests();
      localStorage.removeItem(CHARACTER_NAMES_STORAGE_KEY);
      vi.unstubAllGlobals();
    }
  });

  it('plays for MOOD_PLAY_MS, then holds still', () => {
    render(<FacePart />);
    expect(face().hasAttribute('data-still')).toBe(false);
    advance(MOOD_PLAY_MS - 1);
    expect(face().hasAttribute('data-still')).toBe(false);
    advance(1);
    expect(face().hasAttribute('data-still')).toBe(true);
  });

  it('a new mood plays again, and the old timer does not cut it short', () => {
    const { rerender } = render(<FacePart />);
    advance(4000);
    handle.mood = 'alert';
    handle.cause = 'a session has a question for you';
    rerender(<FacePart />);
    expect(face().hasAttribute('data-still')).toBe(false);
    advance(MOOD_PLAY_MS - 1);
    expect(face().hasAttribute('data-still')).toBe(false);
    advance(1);
    expect(face().hasAttribute('data-still')).toBe(true);
  });
});
