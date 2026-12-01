// The right-side inspector's stored choice (desktop polish T3e, D-6385), as it stands until wave F of the session overview
// card retires it with its storage key.
//
// WHAT LEFT THIS FILE IN WAVE B, AND WHERE IT WENT. The overview card replaced the inspector rail (Refined's set places no
// inspector), the Inspector toggle (the Overview button) and `toggle-inspector` (`toggle-overview`), so the cases that
// guarded them guard nothing a person can reach. Each guard moved to `overview-card.test.tsx` in the card's terms: the
// door is a `commandDoor` with no handler of its own and says its state; the command is offered only where a card is
// placed, `i` in the composer stays text and `i` with nothing placed does nothing; focus never falls to the body on a
// close; the strips are mounted once at any width; the shortcuts sheet lists `i` only where a card is placed; and
// Instrument places the card as Refined does. The fold survives a skin switch in the card's own terms
// (`skin-switch.test.tsx`). Nothing of the card is stored, so the storage cases have no successor.
//
// RED FIRST, and what the case catches:
//   an unknown stored value read as hidden, or the read without try/catch ... "the stored choice: only 'hidden' hides…"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSPECTOR_STORAGE_KEY, resetInspectorChoiceForTests, storedInspectorHidden } from '../src/inspector/inspectorShown';

beforeEach(() => {
  localStorage.clear();
  resetInspectorChoiceForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetInspectorChoiceForTests();
});

describe('the choice, per device', () => {
  it("the stored choice: only 'hidden' hides; absent, unknown and unreadable storage read shown", () => {
    expect(INSPECTOR_STORAGE_KEY).toBe('ccrc-inspector');
    expect(storedInspectorHidden(), 'absent').toBe(false);
    localStorage.setItem(INSPECTOR_STORAGE_KEY, 'hidden');
    expect(storedInspectorHidden(), 'hidden').toBe(true);
    for (const value of ['shown', 'Hidden', 'HIDDEN', ' hidden', 'true', '1', '', 'none', '{"hidden":true}']) {
      localStorage.setItem(INSPECTOR_STORAGE_KEY, value);
      expect(storedInspectorHidden(), JSON.stringify(value)).toBe(false);
    }
    // Storage that throws on read (a private window, blocked site data): shown, and no exception to a first render.
    localStorage.setItem(INSPECTOR_STORAGE_KEY, 'hidden');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(storedInspectorHidden(), 'unreadable').toBe(false);
  });
});
