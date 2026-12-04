// The console's one reader of a programme's lifecycle (desktop polish wave 234, under the name programme lifecycle W6 planned):
// a row's `lifecycle` as a word, and whether the programme's header offers Pause or Resume. An older server sends no
// lifecycle, and a newer one may send a word this build does not hold: neither offers a door, and neither is drawn as a state.
import { describe, expect, it } from 'vitest';
import { PROGRAMME_LIFECYCLES, type ProgrammeLifecycle } from '../../shared/programmeLifecycle';
import { lifecycleOf, lifecycleOffer, lifecycleWord } from '../src/screens/programmeLifecycleWords';

describe('the lifecycle reader', () => {
  it('reads each lifecycle the shared list holds, and nothing else', () => {
    for (const l of PROGRAMME_LIFECYCLES) expect(lifecycleOf({ lifecycle: l })).toBe(l);
    expect(lifecycleOf({})).toBeNull();
    expect(lifecycleOf({ lifecycle: null })).toBeNull();
    expect(lifecycleOf({ lifecycle: 'retired' })).toBeNull();
    expect(lifecycleOf({ lifecycle: 7 })).toBeNull();
    expect(lifecycleOf(null)).toBeNull();
  });

  it('offers Pause on an open, active or idle programme and Resume on a paused one, and nothing on an ended or unknown one', () => {
    const offers = Object.fromEntries(PROGRAMME_LIFECYCLES.map((l) => [l, lifecycleOffer(l)]));
    expect(offers).toEqual({ open: 'pause', active: 'pause', idle: 'pause', paused: 'resume', done: null, abandoned: null, unknown: null });
    expect(lifecycleOffer(null)).toBeNull();
  });

  it('words every lifecycle, keyed by the shared type', () => {
    const words = Object.fromEntries(PROGRAMME_LIFECYCLES.map((l) => [l, lifecycleWord(l)]));
    expect(words).toEqual({ open: 'Open', active: 'Active', idle: 'Idle', paused: 'Paused', done: 'Done', abandoned: 'Abandoned', unknown: 'State unknown' });
  });

  it('a lifecycle a newer server adds reads as itself, never as undefined', () => {
    expect(lifecycleWord('retired' as ProgrammeLifecycle)).toBe('retired');
    expect(lifecycleWord('constructor' as ProgrammeLifecycle)).toBe('constructor');
  });
});
