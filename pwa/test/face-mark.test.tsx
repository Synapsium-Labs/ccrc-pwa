// The face in the bar (the Overlord face plan, Task 8): the console's character in the mood the fleet is in, after the
// wordmark of each skin's bar. It plays for five seconds after each change of mood, then holds the still frame.
// Fake timers drive the clock, `Date` included; a fixture store stands in for the fleet; `fetch` is refused, so the
// shell's polls answer nothing (no health: the agent is not down).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { INSTRUMENT, REFINED } from '@overlord/ui';
import { FleetChromeProvider } from '../src/fleet/FleetChrome';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { FaceMark, MOOD_PLAY_MS } from '../src/face/FaceMark';
import { HAPPY_WINDOW_MS, MOOD_COOLDOWN_MS, MOOD_RULES, OFFLINE_AGENT_CAUSE } from '../src/face/mood';
import { api } from '../src/lib/api';
import { CHARACTER_NAMES_STORAGE_KEY, initCharacter, resetCharacterForTests, setCharacter } from '../src/lib/character';
import { fleetSession } from './fleetFixture';
import { useFleetStore } from '../src/stores/fleet';
import { setSkin } from '../src/lib/skin';
import { navigate } from '../src/lib/router';
import { waitingView } from './ledgersFixture';

vi.mock('../src/lib/push', () => ({
  pushSupported: () => true,
  pushEnabled: async () => false,
  enablePush: async () => ({ status: 'enabled' }),
  disablePush: async () => {},
}));

const { App } = await import('../src/app');

const NOW = 1_800_000_000_000;
const MIN = 60_000;

let reduced = false;
function stubMedia(width = 1400): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = /prefers-reduced-motion/.test(q)
      ? reduced
      : (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

beforeEach(() => {
  reduced = false;
  localStorage.clear();
  vi.useFakeTimers({ now: NOW, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  stubMedia();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

/** A store that has heard every reader and holds `sessions`: a calm fleet by default. */
function heard(over: Partial<ReturnType<FleetStore['getState']>> = {}): FleetStore {
  const store = createFleetStore();
  store.setState({
    conn: 'open', sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })], fleetFrameSeen: true, runs: [], runsFrameSeen: true,
    waiting: waitingView({ items: [] }), accountsHeard: true, lanes: {}, ...over,
  });
  return store;
}

const mountFace = (store: FleetStore) => render(<FleetChromeProvider store={store}><FaceMark /></FleetChromeProvider>);
const face = (): SVGElement => {
  const el = document.querySelector<SVGElement>('svg.face-mark');
  if (el === null) throw new Error('no face mounted');
  return el;
};
const still = (): boolean => face().hasAttribute('data-still');
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('the face', () => {
  it('plays five seconds, then still', () => {
    mountFace(heard());
    expect(still()).toBe(false);
    advance(MOOD_PLAY_MS - 1);
    expect(still()).toBe(false);
    advance(1);
    expect(still()).toBe(true);
  });

  it('a new mood plays again', () => {
    const store = heard();
    mountFace(store);
    advance(MOOD_PLAY_MS);
    expect(still()).toBe(true);
    act(() => store.setState({ sessions: [fleetSession({ id: 'lane-a-1', bucket: 'attention' })] }));
    expect(face().getAttribute('aria-label')).toContain('a session has a question for you');
    expect(still()).toBe(false);
    advance(MOOD_PLAY_MS);
    expect(still()).toBe(true);
  });

  it('an escalation inside a running play opens a fresh five seconds, and the old timer does not cut it short', () => {
    const store = heard();
    mountFace(store);
    advance(4000);
    expect(still()).toBe(false);
    act(() => store.setState({ sessions: [fleetSession({ id: 'lane-a-1', bucket: 'attention' })] }));
    expect(face().getAttribute('aria-label')).toContain('a session has a question for you');
    expect(still()).toBe(false);
    advance(MOOD_PLAY_MS - 1);
    expect(still()).toBe(false);
    advance(1);
    expect(still()).toBe(true);
  });

  it('a return to a mood that had settled plays again once the cool-down has let it back', () => {
    const store = heard();
    mountFace(store);
    advance(MOOD_PLAY_MS);
    expect(still()).toBe(true);
    act(() => store.setState({ sessions: [fleetSession({ id: 'lane-a-1', bucket: 'attention' })] }));
    advance(MOOD_PLAY_MS);
    expect(still()).toBe(true);
    // The calming change waits for the cool-down, which runs from the change to Alert; its end plays Sleeping again.
    act(() => store.setState({ sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })] }));
    expect(face().getAttribute('aria-label')).toContain('a session has a question for you');
    advance(MOOD_COOLDOWN_MS - MOOD_PLAY_MS);
    expect(face().getAttribute('aria-label')).toContain('nothing needs anyone');
    expect(still()).toBe(false);
    advance(MOOD_PLAY_MS);
    expect(still()).toBe(true);
  });

  it('a change that keeps the mood does not play again', () => {
    const store = heard();
    mountFace(store);
    advance(MOOD_PLAY_MS);
    act(() => store.setState({ sessions: [fleetSession({ id: 'lane-a-2', bucket: 'idle' })] }));
    expect(still()).toBe(true);
  });

  // The cool-down on mood change (item 218): every change the face shows still plays, but it does not calm until the
  // cool-down has passed since its last change; a more urgent mood shows at once.
  describe('the cool-down', () => {
    const quest = (b: 'attention' | 'idle' | 'working') => [fleetSession({ id: 'lane-a-1', bucket: b })];
    const label = () => face().getAttribute('aria-label') ?? '';

    it('an escalation inside the cool-down shows at once and plays', () => {
      const store = heard();
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ sessions: quest('attention') }));
      expect(label()).toContain('a session has a question for you');
      expect(still()).toBe(false);
    });

    it('a calming change inside the cool-down waits, then shows at its end and plays', () => {
      const store = heard({ sessions: quest('attention') });
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ sessions: quest('idle') }));
      expect(label()).toContain('a session has a question for you');
      advance(MOOD_COOLDOWN_MS - MOOD_PLAY_MS - 1);
      expect(label()).toContain('a session has a question for you');
      expect(still()).toBe(true);
      advance(1);
      expect(label()).toContain('nothing needs anyone');
      expect(still()).toBe(false);
    });

    it('a flip-flop inside the cool-down shows the first mood throughout and never plays again', () => {
      const store = heard({ sessions: quest('working') });
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ sessions: quest('idle') }));
      advance(10_000);
      act(() => store.setState({ sessions: quest('working') }));
      advance(10_000);
      act(() => store.setState({ sessions: quest('idle') }));
      advance(10_000);
      act(() => store.setState({ sessions: quest('working') }));
      expect(label()).toContain('a session is working');
      expect(still()).toBe(true);
      advance(MOOD_COOLDOWN_MS);
      expect(label()).toContain('a session is working');
      expect(still()).toBe(true);
    });

    it('at the cool-down\'s end the face shows what is decided then, not the changes it missed', () => {
      const store = heard({ sessions: quest('attention') });
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ sessions: quest('idle') }));
      advance(10_000);
      act(() => store.setState({ sessions: quest('working') }));
      advance(MOOD_COOLDOWN_MS);
      expect(label()).toContain('a session is working');
    });

    it('Offline shows at once, and leaving it for a calmer mood waits', () => {
      const store = heard();
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ conn: 'down', linkLost: true }));
      expect(label()).toContain('the console has lost its link to the server');
      act(() => store.setState({ conn: 'open', linkLost: false }));
      advance(MOOD_COOLDOWN_MS - 1);
      expect(label()).toContain('the console has lost its link to the server');
      advance(1);
      expect(label()).toContain('nothing needs anyone');
    });

    it('the name follows the mood shown, with its cause, never a mood being held back', () => {
      const store = heard({ sessions: quest('attention') });
      mountFace(store);
      advance(MOOD_PLAY_MS);
      act(() => store.setState({ sessions: quest('working') }));
      expect(label().endsWith(': a session has a question for you')).toBe(true);
      expect(label()).toMatch(/^The Dark Lord alert:/);
      expect(label()).not.toContain('a session is working');
    });

    it('the cool-down\'s own timer is cleared on unmount', () => {
      const store = heard({ sessions: quest('attention') });
      const tree = (on: boolean) => <FleetChromeProvider store={store}>{on ? <FaceMark /> : null}</FleetChromeProvider>;
      const { rerender } = render(tree(false));
      const bare = vi.getTimerCount();
      rerender(tree(true));
      act(() => store.setState({ sessions: quest('idle') }));
      rerender(tree(false));
      expect(vi.getTimerCount()).toBe(bare);
    });
  });

  // Review of the merge queue: the browser fixtures send session rows with no `limitWait` key (an older server's frame), and
  // the Crying arm read `limitWait.waitingBy` off `undefined`: the whole shell fell to the error boundary. A face over such
  // rows must mount and name a mood.
  it('rows with no limitWait key at all mount a face and name a mood', () => {
    const row: Record<string, unknown> = { ...fleetSession({ id: 'lane-a-1', bucket: 'idle' }) };
    delete row.limitWait;
    mountFace(heard({ sessions: [row as unknown as ReturnType<typeof fleetSession>] }));
    expect(face().getAttribute('aria-label')).toContain('nothing needs anyone');
  });

  it('reduced motion is still from the start', () => {
    reduced = true;
    mountFace(heard());
    expect(still()).toBe(true);
  });

  it('a window edge re-renders the mood', () => {
    const merged = fleetSession({ id: 'lane-a-1', bucket: 'idle' });
    const store = heard({ sessions: [{ ...merged, pr: { ...merged.pr, mergedAt: NOW - 9 * MIN } as never }] });
    mountFace(store);
    expect(face().getAttribute('aria-label')).toContain('a pull request just merged');
    advance(HAPPY_WINDOW_MS - 9 * MIN - 1);
    expect(face().getAttribute('aria-label')).toContain('a pull request just merged');
    advance(1);
    expect(face().getAttribute('aria-label')).toContain('nothing needs anyone');
  });

  it('the face is Neutral until the fleet has been heard, never calm', () => {
    mountFace(heard({ fleetFrameSeen: false }));
    expect(face().getAttribute('aria-label')).toContain('not heard from the fleet yet');
  });

  // The accounts route answers `lanes` to a signed-in reader only: an unarmed box sends the answer with none. A calm fleet is
  // still calm there; only the face before any answer says it has not heard the accounts.
  it('before the accounts read lands the face is Neutral and names the accounts', () => {
    mountFace(heard({ accountsHeard: false, lanes: null }));
    expect(face().getAttribute('aria-label')).toContain('not heard yet: the accounts');
  });

  it('an accounts answer with no lanes (sign-in unarmed) lets a calm fleet sleep', async () => {
    const store = createFleetStore({ fetchAccounts: async () => ({ accounts: [], projected: null, roster: [] }) as never });
    store.setState({ conn: 'open', sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })], fleetFrameSeen: true, runs: [], runsFrameSeen: true, waiting: waitingView({ items: [] }) });
    mountFace(store);
    expect(face().getAttribute('aria-label')).toContain('not heard yet: the accounts');
    await act(async () => { await store.getState().refreshAccounts(); });
    expect(store.getState().lanes).toBeNull();
    expect(store.getState().accountsHeard).toBe(true);
    expect(face().getAttribute('aria-label')).toContain('nothing needs anyone');
  });

  it('an accounts answer with no roster is not a heard one: accountsHeard stays false and the face stays Neutral', async () => {
    const store = createFleetStore({ fetchAccounts: async () => ({ accounts: [], projected: null }) as never });
    store.setState({ conn: 'open', sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })], fleetFrameSeen: true, runs: [], runsFrameSeen: true, waiting: waitingView({ items: [] }) });
    mountFace(store);
    await act(async () => { await store.getState().refreshAccounts(); });
    expect(store.getState().accountsHeard).toBe(false);
    expect(face().getAttribute('aria-label')).toContain('not heard yet: the accounts');
  });

  it("the face's name says the cause", () => {
    mountFace(heard());
    // The default character, the Dark Lord (the rebrand to Overlord, design §2.3).
    expect(face().getAttribute('aria-label')).toBe('The Dark Lord asleep: both eyes closed to thin lines, with small letter Zs drifting up, opening one eye at a time to peek: nothing needs anyone');
  });

  it('it wears the chosen character', () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    mountFace(heard());
    act(() => { setCharacter('orb'); });
    expect(face().getAttribute('aria-label')).toMatch(/^The Orb/);
    act(() => { setCharacter('dark-lord'); });
    expect(face().getAttribute('aria-label')).toMatch(/^The Dark Lord/);
  });

  // Review 4858 F3: a saved name leads the bar's face's accessible name, isolated (review 4849 F9).
  it('a saved name leads the accessible name, between a first strong isolate and its pop', () => {
    const fsi = String.fromCodePoint(0x2068);
    const pdi = String.fromCodePoint(0x2069);
    localStorage.setItem(CHARACTER_NAMES_STORAGE_KEY, JSON.stringify({ 'dark-lord': 'Lumirel' }));
    try {
      resetCharacterForTests();
      act(() => { initCharacter(); });
      mountFace(heard());
      expect(face().getAttribute('aria-label')).toMatch(new RegExp(`^${fsi}Lumirel${pdi}, The Dark Lord asleep:`, 'u'));
    } finally {
      resetCharacterForTests();
      localStorage.removeItem(CHARACTER_NAMES_STORAGE_KEY);
    }
  });

  it('timers are cleared on unmount', () => {
    // The shell's own polls hold timers too: the face's are the difference its unmounting makes, in one tree.
    const store = heard();
    const tree = (face: boolean) => <FleetChromeProvider store={store}>{face ? <FaceMark /> : null}</FleetChromeProvider>;
    const { rerender } = render(tree(false));
    const bare = vi.getTimerCount();
    rerender(tree(true));
    expect(vi.getTimerCount()).toBeGreaterThan(bare);
    rerender(tree(false));
    expect(vi.getTimerCount()).toBe(bare);
  });
});

describe('the face is Offline for each input of the bar', () => {
  const rule = MOOD_RULES.offline;
  if (rule.kind !== 'measured') throw new Error('Offline is a measured mood');
  const offlineCause = rule.cause;
  const label = (): string => face().getAttribute('aria-label') ?? '';

  it('a lost link with the socket down', () => {
    mountFace(heard({ conn: 'down', linkLost: true }));
    expect(label()).toContain(offlineCause);
  });

  it('a lost link with the socket reconnecting', () => {
    mountFace(heard({ conn: 'connecting', linkLost: true }));
    expect(label()).toContain(offlineCause);
  });

  it('a remote fleet whose agent is not connected', async () => {
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: false, downSince: NOW - MIN } as never);
    mountFace(heard());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(label()).toContain(OFFLINE_AGENT_CAUSE);
  });

  it('control: reconnecting with no lost link is not Offline', () => {
    mountFace(heard({ conn: 'connecting', linkLost: false }));
    expect(label()).not.toContain(offlineCause);
  });

  it('control: a remote fleet whose agent is connected is not Offline', async () => {
    vi.spyOn(api, 'fleetHealth').mockResolvedValue({ mode: 'remote', connected: true, downSince: null } as never);
    mountFace(heard());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(label()).not.toContain(OFFLINE_AGENT_CAUSE);
  });
});

describe('the bars', () => {
  const cases: Array<[string, string, number]> = [
    ['Instrument\'s top bar', INSTRUMENT, 1400],
    ['Refined\'s desk bar', REFINED, 1400],
    ['Refined\'s phone header', REFINED, 390],
  ];
  for (const [name, skin, width] of cases) {
    it(`${name} shows one face beside the wordmark: the lockup's character, drawn on its left`, () => {
      vi.useRealTimers();
      stubMedia(width);
      act(() => { setSkin(skin); navigate('/'); });
      render(<App />);
      act(() => useFleetStore.setState({ conn: 'open', sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })], fleetFrameSeen: true }));
      const faces = document.querySelectorAll('svg.face-mark');
      expect(faces).toHaveLength(1);
      const mark = document.querySelector('[data-wordmark]');
      expect(mark).not.toBeNull();
      // Beside the wordmark, never inside a button: found by its own accessible name (the mood and its cause).
      const named = screen.getAllByRole('img', { name: /not heard yet: the runs/ });
      expect(named).toEqual([faces[0]]);
      expect(faces[0]!.closest('button, a')).toBeNull();
      // Instrument's wordmark is inside the home door, inside the doors-only nav: the face comes just before that nav.
      // Refined's bars draw the `Lockup` (the rebrand to Overlord, design §2.2): the face, then the wordmark, in one box.
      if (skin === INSTRUMENT) expect(faces[0]!.nextElementSibling).toBe(mark!.closest('nav'));
      else {
        expect(faces[0]!.nextElementSibling).toBe(mark);
        expect(faces[0]!.parentElement?.matches('[data-lockup="bar"]')).toBe(true);
      }
      act(() => { navigate('/'); setSkin(REFINED); });
    });
  }

  it('the shared fleet head (Instrument on a phone) shows one face beside the wordmark, in the lockup', () => {
    vi.useRealTimers();
    stubMedia(390);
    act(() => { setSkin(INSTRUMENT); navigate('/'); });
    render(<App />);
    act(() => useFleetStore.setState({ conn: 'open', sessions: [fleetSession({ id: 'lane-a-1', bucket: 'idle' })], fleetFrameSeen: true }));
    const faces = document.querySelectorAll('svg.face-mark');
    expect(faces).toHaveLength(1);
    const head = document.querySelector('header.fleet-head');
    expect(head).not.toBeNull();
    const mark = head!.querySelector('[data-wordmark]');
    expect(mark).not.toBeNull();
    const named = screen.getAllByRole('img', { name: /not heard yet: the runs/ });
    expect(named).toEqual([faces[0]]);
    expect(faces[0]!.nextElementSibling).toBe(mark);
    expect(faces[0]!.parentElement?.matches('.fleet-id[data-lockup="bar"]')).toBe(true);
    act(() => { navigate('/'); setSkin(REFINED); });
  });
});
