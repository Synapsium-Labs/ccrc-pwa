// The Add account door and the connect sheet (accounts plan Task A18, D-5522, D-7740; spec §5, §6.1, §6.3, §12.3–§12.5).
// Anthropic Paste end to end against a fake box: the door per width and each of its narrowings, the provider and method
// rows narrowed by their cap words, the radio read from the provider table, the hue default, `config-dir-exists`, an
// outcome unknown, the result frame, offline, and the live region. The secret field's own rules are
// `secret-field.test.tsx`'s.
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccountAddBody, AccountsConnect, LaneWire, RosterWire } from '../../shared/api';
import { newLaneConfigSuffix } from '../../shared/roster';
import { PROVIDERS } from '../../shared/providers';
import { AccountsScreen } from '../src/screens/AccountsScreen';
import { ConnectSheet, DOOR_REASON_ID, DOOR_REASON_MARK_MS, type ConnectClient, type ConnectSheetProps } from '../src/accounts/ConnectSheet';
import { DOOR_PROVIDERS, defaultHue, methodChoices, onLedgerLine } from '../src/accounts/connectFlow';
import {
  DOOR_COMMAND_LABEL, DOOR_NARROWED, LEDGER, LOCAL_ARMING, METHOD_LINES, NOT_ON_THIS_FLEET_YET, ORIGIN_READ, OUTCOME_UNKNOWN, READ_AGAIN,
  checkedLine, notFoundAfterUnknown, offlineRefusal, resultDone, signInStartRefusal, stillUnknownAfterUnknown,
} from '../src/fleet/accountWords';
import { ApiError, api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { createFleetStore, useFleetStore } from '../src/stores/fleet';
import { FAILED_CHECKS, SEED_UNVERIFIED, SEED_UNVERIFIED_LINE } from './failedChecks';

const lane = (id: string, hue: RosterWire['hue']): RosterWire => ({
  id, label: id, hue, homeAble: true, hidden: false, pool: null, provider: 'anthropic', kind: 'token',
});
const ROSTER: RosterWire[] = [lane('lane-a', 'cyan'), lane('lane-b', 'violet')];
const FRESH = (): AccountsConnect => ({
  accountOps: 'available', gate: 'armed', origin: 'https', caps: ['account-v2'], stepUpFreshUntil: Date.now() + 300_000,
});
const LANE_READY: LaneWire = { state: { word: 'signed-in', source: 'checked just now' }, ready: true, check: { verdict: 'ok', at: Date.now() } };
const LANE_NEW: LaneWire = { state: { word: 'off', source: 'Off on the fleet host' }, ready: false, notReadyReason: 'not-checked' };
const TOKEN = 'sk-ant-oat01-' + 'Q'.repeat(60);

/** A viewport `width` px wide: every `(min-width: Npx)` answers from it (the stub the retired inspector-hide suite used). */
function stubWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const matches = (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1]));
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

/** A fake box: each route a spy, answering what the case says. */
function fakeClient(o: Partial<ConnectClient> = {}): { [K in keyof ConnectClient]: Mock<ConnectClient[K]> } {
  return {
    accountAdd: vi.fn<ConnectClient['accountAdd']>(o.accountAdd ?? (async () => ({ ok: true as const, roster: ROSTER, lane: LANE_NEW, fleetIdentity: null }))),
    accountCheck: vi.fn<ConnectClient['accountCheck']>(o.accountCheck ?? (async () => ({ ok: true as const, lane: LANE_READY }))),
    accountEnable: vi.fn<ConnectClient['accountEnable']>(o.accountEnable ?? (async () => ({ ok: true as const, roster: ROSTER, lane: LANE_READY }))),
  };
}

function sheet(over: Partial<ConnectSheetProps> = {}): { props: ConnectSheetProps; rerender: (p: Partial<ConnectSheetProps>) => void } {
  const props: ConnectSheetProps = {
    open: true, onClose: vi.fn(), roster: ROSTER, connect: FRESH(), offline: null,
    refresh: vi.fn(async () => 'ok' as const), readRoster: () => ROSTER, client: fakeClient(), ...over,
  };
  const r = render(<ConnectSheet {...props} />);
  return { props, rerender: (p) => { Object.assign(props, p); r.rerender(<ConnectSheet {...props} />); } };
}

/** Provider → Name it → Method, with the lane named `id`. */
function toMethod(id = 'lane-c'): void {
  fireEvent.click(screen.getByRole('button', { name: /Anthropic/ }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: id } });
  fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Lane C' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}
const field = (): HTMLInputElement => screen.getByLabelText('Paste the token') as HTMLInputElement;
const paste = (v = TOKEN): void => { fireEvent.input(field(), { target: { value: v } }); };
const addLane = (): void => { fireEvent.click(screen.getByRole('button', { name: 'Add lane' })); };
/** The one element showing `text` on the sheet, outside the live region (which repeats what it announces). */
const shown = async (text: string | RegExp): Promise<HTMLElement> => {
  let el: HTMLElement | undefined;
  await waitFor(() => {
    const all = screen.getAllByText(text).filter((e) => e.closest('.sr-only') === null);
    expect(all).toHaveLength(1);
    el = all[0];
  });
  return el!;
};
const later = <T,>(v: T): Promise<T> => new Promise((r) => setTimeout(() => r(v), 5));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
  act(() => useFleetStore.setState({
    sessions: [], conn: 'connecting', notices: [], blocked: false,
    usage: null, projected: undefined, roster: [], lanes: null, accountsConnect: null,
  }));
});

describe('the door (D-5522)', () => {
  const show = (connect: AccountsConnect | null, landed = true): void => {
    act(() => useFleetStore.setState({ usage: landed ? [] : null, roster: ROSTER, accountsConnect: connect, lanes: null }));
  };

  it('one door per width, and it narrows in place with each reason', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    // A phone: the lane list's last row, and nowhere else.
    show(FRESH());
    const { unmount } = render(<AccountsScreen />);
    const doors = screen.getAllByRole('button', { name: /Add account/ });
    expect(doors).toHaveLength(1);
    const list = document.querySelector('.accounts-list')!;
    expect(list.lastElementChild?.matches('.acct-door') || list.querySelector(':scope > .acct-door') === doors[0]).toBe(true);
    expect(doors[0]!).not.toHaveAttribute('aria-disabled');
    unmount();

    // A desk: the page header's action, and nowhere else.
    stubWidth(1280);
    const desk = render(<AccountsScreen />);
    const deskDoors = screen.getAllByRole('button', { name: /Add account/ });
    expect(deskDoors).toHaveLength(1);
    expect(deskDoors[0]!.closest('.accounts-list')).toBeNull();
    desk.unmount();
    vi.unstubAllGlobals();

    // Each narrowing: the door stays, aria-disabled, its reason beneath it and named as its description, so focusing it
    // says why (a changed claim: wave 181 reverses fix round 1's "no description"); a tap opens nothing.
    // Each narrowing's copy line, or none, as written (fix round 1): one that exists, changes nothing run alone and says
    // something true on the box that sees it. Literals, so a changed command is a red case here, not only a new string.
    const cases: [AccountsConnect | null, boolean, string, string | null][] = [
      [null, true, DOOR_NARROWED['gate-dark'].text, 'overlord passwd'],
      [{ ...FRESH(), origin: 'insecure' }, true, DOOR_NARROWED['insecure-origin'].text,
        "grep -sHE '^[[:space:]]*CCRC_(ORIGIN|RP_ID|AUTH|COOKIE_INSECURE)=' ~/.ccrc/ccrc.env ~/.ccrc/exposure.env"],
      [{ ...FRESH(), accountOps: 'unsupported', caps: [] }, true, DOOR_NARROWED.unsupported.text, null],
      [FRESH(), false, DOOR_NARROWED.waiting.text, null],
    ];
    for (const [connect, landed, text, copy] of cases) {
      show(connect, landed);
      const r = render(<AccountsScreen />);
      const door = screen.getByRole('button', { name: /Add account/ });
      expect(door, text).toHaveAttribute('aria-disabled', 'true');
      expect(door, text).toHaveAttribute('aria-describedby', DOOR_REASON_ID);
      expect(door, text).toHaveAccessibleDescription(text);
      const reason = document.getElementById(DOOR_REASON_ID)!;
      expect(reason).toHaveTextContent(text);
      const box = reason.closest('.acct-door-reason')!;
      const fields = box.querySelectorAll('.acct-fix-field');
      if (copy === null) expect(fields, text).toHaveLength(0);
      else {
        expect(fields, text).toHaveLength(1);
        expect(fields[0]!.textContent, text).toBe(copy);
        expect(fields[0]).toHaveAttribute('aria-label', DOOR_COMMAND_LABEL);
      }
      fireEvent.click(door);
      expect(screen.queryByRole('dialog'), text).toBeNull();
      r.unmount();
    }
  });

  /** Every live node on the page whose text is `sentence`: the door must have exactly one place that says it. */
  const liveSaying = (sentence: string): Element[] =>
    [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])')]
      .filter((n) => n.textContent?.includes(sentence));
  /** The scrolls of the door's reason, read off a spy on every element (a remount brings a new box). */
  const reasonScrolls = (spy: { mock: { contexts: unknown[] } }): number =>
    spy.mock.contexts.filter((el) => el instanceof Element && el.matches('.acct-door-reason')).length;

  it('a tap or Enter on a narrowed door brings its reason into view, marks it and announces it once (wave 180)', async () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    try {
      for (const desk of [false, true]) {
        if (desk) stubWidth(1280);
        show(null);
        vi.useFakeTimers();
        const r = render(<AccountsScreen />);
        const door = screen.getByRole('button', { name: /Add account/ });
        expect(door).toHaveAttribute('data-narrowed', 'true');
        // Both forms name the reason as their description (a changed claim, wave 181): focusing says why, a press says
        // it again.
        expect(door).toHaveAttribute('aria-describedby', DOOR_REASON_ID);
        expect(door).toHaveAccessibleDescription(DOOR_NARROWED['gate-dark'].text);
        const box = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
        // The door's one live region (fix round 1, review R2): no second node, filled or not.
        expect(box.querySelectorAll('[role="status"], [aria-live]')).toHaveLength(1);
        const live = box.querySelector('[role="status"]')!;
        expect(box).not.toHaveAttribute('data-marked');
        expect(live.textContent).toBe('');
        scrolled.mockClear();

        fireEvent.click(door);
        expect(reasonScrolls(scrolled), 'the reason is brought into view').toBe(1);
        expect(box).toHaveAttribute('data-marked', 'true');
        expect(live.children).toHaveLength(1);
        expect(live.textContent).toBe(DOOR_NARROWED['gate-dark'].text);
        expect(liveSaying(DOOR_NARROWED['gate-dark'].text), 'said in one live place').toHaveLength(1);
        const first = live.firstElementChild;
        expect(screen.queryByRole('dialog'), 'a narrowed door opens nothing').toBeNull();
        // A render that is not a tap announces nothing new.
        act(() => useFleetStore.setState({ lanes: {} }));
        expect(live.firstElementChild).toBe(first);
        // The mark is for a moment, and the live region empties with it, so the sentence is not left in the page twice.
        act(() => { vi.advanceTimersByTime(DOOR_REASON_MARK_MS + 1); });
        expect(box).not.toHaveAttribute('data-marked');
        expect(live.textContent).toBe('');
        // A second tap: marked again, and announced again, once.
        fireEvent.click(door);
        expect(box).toHaveAttribute('data-marked', 'true');
        expect(live.children).toHaveLength(1);
        expect(live.firstElementChild).not.toBe(first);
        act(() => { vi.advanceTimersByTime(DOOR_REASON_MARK_MS + 1); });
        vi.useRealTimers();

        // Enter on the focused door does the same.
        scrolled.mockClear();
        door.focus();
        await userEvent.keyboard('{Enter}');
        expect(reasonScrolls(scrolled)).toBe(1);
        expect(box).toHaveAttribute('data-marked', 'true');
        expect(live.textContent).toBe(DOOR_NARROWED['gate-dark'].text);
        expect(screen.queryByRole('dialog')).toBeNull();
        r.unmount();
        vi.unstubAllGlobals();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('the answer is the tap\'s snapshot: offline, a later render and three minutes of age never rewrite or repeat it (fix round 1)', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    vi.useFakeTimers();
    try {
      const readAt = Date.now() - 4 * 60_000;
      act(() => useFleetStore.setState({
        conn: 'down', usage: [], roster: ROSTER, accountsConnect: FRESH(), lanes: null, accountsReadAt: () => readAt,
      }));
      render(<AccountsScreen />);
      const door = screen.getByRole('button', { name: /Add account/ });
      const live = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!.querySelector('[role="status"]')!;
      const said = offlineRefusal(readAt, Date.now());
      fireEvent.click(door);
      expect(live.textContent).toBe(said);
      const node = live.firstElementChild;
      // A render that changes the sentence while the answer stands: the answer keeps the words of the tap.
      act(() => useFleetStore.setState({ accountsReadAt: () => readAt - 60_000 }));
      expect(document.getElementById(DOOR_REASON_ID)).not.toHaveTextContent(said);
      expect(live.firstElementChild).toBe(node);
      expect(live.textContent).toBe(said);
      // Three minutes of the sentence's age ticking: the live region is never filled again.
      const fills: string[] = [];
      for (let s = 0; s < 180; s += 5) {
        act(() => { vi.advanceTimersByTime(5_000); });
        if (live.textContent !== '' && live.textContent !== said) fills.push(live.textContent!);
        if (s > 5 && live.textContent !== '') fills.push(`still filled at ${s + 5}s: ${live.textContent}`);
      }
      expect(fills).toEqual([]);
      expect(document.getElementById(DOOR_REASON_ID)!.textContent).not.toBe(said);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a remount with no tap answers nothing: a tap while waiting, the door opening, then the link dropping (fix round 1)', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    show(FRESH(), false);
    render(<AccountsScreen />);
    const door = screen.getByRole('button', { name: /Add account/ });
    expect(document.getElementById(DOOR_REASON_ID)).toHaveTextContent(DOOR_NARROWED.waiting.text);
    fireEvent.click(door);
    expect(reasonScrolls(scrolled)).toBe(1);
    // The accounts land: the door opens and its reason goes.
    act(() => useFleetStore.setState({ usage: [] }));
    expect(document.getElementById(DOOR_REASON_ID)).toBeNull();
    scrolled.mockClear();
    // The link drops: the door narrows again, offline, and nobody has tapped since.
    act(() => useFleetStore.setState({ conn: 'down', accountsReadAt: () => Date.now() - 60_000 }));
    const box = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
    expect(reasonScrolls(scrolled), 'no scroll').toBe(0);
    expect(box, 'no mark').not.toHaveAttribute('data-marked');
    expect(box.querySelector('[role="status"]')!.textContent, 'no filled live region').toBe('');
  });

  it('the answer is dropped when the narrowing changes: a tap on one reason is never said under the next (fix round 1)', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    vi.useFakeTimers();
    try {
      show(null);
      render(<AccountsScreen />);
      const box = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
      fireEvent.click(screen.getByRole('button', { name: /Add account/ }));
      expect(box.querySelector('[role="status"]')!.textContent).toBe(DOOR_NARROWED['gate-dark'].text);
      // Within the mark, the server says the origin is the trouble now: the same box, a new reason, and nobody has
      // tapped it. Nothing of the old answer is left, and nothing is said.
      act(() => useFleetStore.setState({ accountsConnect: { ...FRESH(), origin: 'insecure' } }));
      const now = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
      expect(now).toBe(box);
      expect(now).toHaveTextContent(DOOR_NARROWED['insecure-origin'].text);
      expect(now.querySelector('[role="status"]')!.textContent).toBe('');
      expect(now).not.toHaveAttribute('data-marked');
      act(() => { vi.advanceTimersByTime(DOOR_REASON_MARK_MS + 1); });
      expect(now.querySelector('[role="status"]')!.textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a remount with no tap answers nothing: the 900 px crossing keeps an open disclosure open and replays nothing (fix round 1)', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    show(null);
    render(<AccountsScreen />);
    const phoneBox = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
    fireEvent.click(screen.getByRole('button', { name: /Add account/ }));
    expect(phoneBox).toHaveAttribute('data-marked', 'true');
    const more = phoneBox.querySelector('details')!;
    act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
    scrolled.mockClear();
    // Across the line: the reason moves to the desk slot, a new box.
    stubWidth(1280);
    act(() => useFleetStore.setState({ lanes: {} }));
    const deskBox = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
    expect(deskBox).not.toBe(phoneBox);
    expect(reasonScrolls(scrolled), 'no scroll').toBe(0);
    expect(deskBox, 'no mark').not.toHaveAttribute('data-marked');
    expect(deskBox.querySelector('[role="status"]')!.textContent, 'no filled live region').toBe('');
    expect(deskBox.querySelector('details')!.open, 'the disclosure is still open').toBe(true);
    // And back: the same.
    stubWidth(390);
    act(() => useFleetStore.setState({ lanes: {} }));
    const back = document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
    expect(reasonScrolls(scrolled)).toBe(0);
    expect(back).not.toHaveAttribute('data-marked');
    expect(back.querySelector('[role="status"]')!.textContent).toBe('');
    expect(back.querySelector('details')!.open).toBe(true);
  });

  it('the door\'s copy field is keyed by its command: Copied does not carry to the next narrowing\'s command (fix round 1, F9)', async () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
    show(null);
    render(<AccountsScreen />);
    const box = (): Element => document.getElementById(DOOR_REASON_ID)!.closest('.acct-door-reason')!;
    fireEvent.click(within(box() as HTMLElement).getByRole('button', { name: /Copy/ }));
    await waitFor(() => expect(within(box() as HTMLElement).getByRole('button', { name: /Copied/ })).toBeInTheDocument());
    act(() => useFleetStore.setState({ accountsConnect: { ...FRESH(), origin: 'insecure' } }));
    expect(box().querySelector('.acct-fix-field')!.textContent)
      .toBe("grep -sHE '^[[:space:]]*CCRC_(ORIGIN|RP_ID|AUTH|COOKIE_INSECURE)=' ~/.ccrc/ccrc.env ~/.ccrc/exposure.env");
    expect(within(box() as HTMLElement).queryByRole('button', { name: /Copied/ })).toBeNull();
  });

  it('the localhost route names overlord auth on in the gate-dark reason only, and the insecure-origin reason is true on its box (wave 181)', () => {
    // Literals, so a changed sentence is a red case here, not only a new string.
    const local = 'Used only at localhost on the box itself: once a passphrase is set (overlord passwd sets it), run overlord auth on '
      + 'there: it turns sign-in on, restarts the server and prints the address to open.';
    expect(DOOR_NARROWED['gate-dark'].more!.lines).toContain(local);
    // The commands are named by their new names, and the list closes with the one sentence that the old ones still work
    // (rebrand phase 3 C2.2).
    expect(DOOR_NARROWED['gate-dark'].more!.lines.at(-1)).toBe('The old names keep working: ccrc, ccd and ccrc-api run '
      + 'wherever they are installed, and where overlord, ovd or overlord-api is placed beside one, the two names run the '
      + 'same installed file.');
    expect(LOCAL_ARMING).toContain('overlord auth on');
    expect(LOCAL_ARMING).not.toMatch(/restart the server|by hand/);
    // The insecure-origin box is armed with a plain-HTTP origin that is not localhost, where the verb refuses: its
    // reason never offers the verb, and it says the cookie key, the two files and the unit.
    const insecure = DOOR_NARROWED['insecure-origin'].more!.lines.join(' ');
    expect(insecure).not.toContain(LOCAL_ARMING);
    expect(insecure).not.toMatch(/\b(?:ccrc|overlord) auth\b/);
    expect(insecure).toContain('CCRC_COOKIE_INSECURE');
    expect(insecure).toContain('~/.ccrc/exposure.env (the later file wins)');
    expect(insecure).toContain('or in the unit itself');
    expect(DOOR_NARROWED['insecure-origin'].fix).toBe(ORIGIN_READ);
    // The sign-in-start form of the sign-in-off sentence keeps its siblings' tail (A6): nothing is being added there.
    expect(signInStartRefusal('lane-a', 'auth-off', undefined)).toBe(`${DOOR_NARROWED['gate-dark'].text} Nothing was started.`);
  });

  it('opens the sheet at the provider frame when nothing narrows it', () => {
    vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    show(FRESH());
    render(<AccountsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Add account/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /Anthropic/ })).toBeInTheDocument();
    // OpenAI and OpenRouter narrow in place: their cap words are later waves'.
    expect(within(dialog).getAllByText('Not available on this fleet yet')).toHaveLength(2);
    expect(within(dialog).queryByRole('button', { name: /OpenAI/ })).toBeNull();
  });
});

describe('offline (spec §12.5)', () => {
  it('offline, every act on the screen and in the sheet is refused with its sentence and the read-line, and no request is sent', () => {
    const accounts = vi.spyOn(api, 'accounts').mockReturnValue(new Promise(() => {}));
    const writes = [vi.spyOn(api, 'accountAdd'), vi.spyOn(api, 'accountCheck'), vi.spyOn(api, 'accountEnable'),
      vi.spyOn(api, 'accountDisable'), vi.spyOn(api, 'stepUpStart')];
    const readAt = Date.now() - 4 * 60_000;
    act(() => useFleetStore.setState({
      conn: 'down', usage: [], roster: ROSTER, accountsConnect: FRESH(), accountsReadAt: () => readAt,
      lanes: {
        'lane-a': LANE_READY,
        'lane-b': { state: { word: 'signed-out', source: 'checked 1h ago' }, ready: false, notReadyReason: 'check-failed' },
      },
    }));
    const sentence = offlineRefusal(readAt, Date.now());
    expect(sentence).toBe("You're offline: nothing was sent. Read 4m ago.");
    render(<AccountsScreen />);
    // The door: narrowed in place with the sentence.
    const door = screen.getByRole('button', { name: /Add account/ });
    expect(door).toHaveAttribute('aria-disabled', 'true');
    expect(document.getElementById(DOOR_REASON_ID)).toHaveTextContent(sentence);
    fireEvent.click(door);
    expect(screen.queryByRole('dialog')).toBeNull();
    // The knob and Check on every card: disabled or gone, each with the sentence beneath.
    for (const sw of screen.getAllByRole('switch')) expect(sw).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Check/ })).toBeNull();
    expect(screen.getAllByText(sentence).length).toBeGreaterThanOrEqual(3);
    for (const w of writes) expect(w).not.toHaveBeenCalled();
    accounts.mockRestore();

    // The sheet, opened before the link dropped: every frame's primary refused, the sentence above them.
    cleanup();
    const client = fakeClient();
    sheet({ offline: sentence, client });
    expect(screen.getByText(sentence)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Anthropic/ })).toBeNull();
    for (const f of Object.values(client)) expect(f).not.toHaveBeenCalled();
  });

  it('offline, no secret field is rendered', () => {
    const { rerender } = sheet();
    toMethod();
    expect(field()).toBeInTheDocument();
    paste();
    rerender({ offline: offlineRefusal(null, Date.now()) });
    expect(screen.queryByLabelText('Paste the token')).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add lane' })).toBeDisabled();
  });
});

describe('announcements (spec §12.4)', () => {
  it('a step change lands in a role="status" region and a terminal state in a role="alert" one, each once', async () => {
    const said: { kind: string; text: string }[] = [];
    const watch = new MutationObserver(() => {
      for (const kind of ['status', 'alert'] as const) {
        const t = screen.getByTestId(`connect-${kind}`).textContent ?? '';
        const last = [...said].reverse().find((s) => s.kind === kind);
        if (t !== '' && last?.text !== t) said.push({ kind, text: t });
      }
    });
    const { rerender } = sheet({ client: fakeClient({
      accountAdd: () => later({ ok: true as const, roster: ROSTER, lane: LANE_NEW, fleetIdentity: null }),
      accountCheck: () => later({ ok: true as const, lane: LANE_READY }),
    }) });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    expect(screen.getByTestId('connect-status')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('connect-alert')).toHaveAttribute('role', 'alert');
    toMethod();
    paste();
    addLane();
    await screen.findByRole('button', { name: 'Turn it on' });
    rerender({});
    rerender({});
    await act(async () => { await Promise.resolve(); });
    watch.disconnect();
    const statuses = said.filter((s) => s.kind === 'status').map((s) => s.text);
    const alerts = said.filter((s) => s.kind === 'alert').map((s) => s.text);
    expect(statuses).toContain(LEDGER.adding('lane-c'));
    expect(statuses).toContain(LEDGER.checking('lane-c'));
    expect(statuses).not.toContain(resultDone('lane-c', false));
    // The terminal state, as an alert, once; the re-renders after it announced nothing.
    expect(alerts).toEqual([resultDone('lane-c', false)]);
    expect(statuses.filter((t) => t === LEDGER.checking('lane-c'))).toHaveLength(1);
  });
});

describe('Name it (spec §5)', () => {
  it('a taken hue is selectable and the least-used is the default', () => {
    // Every hue is worn; cyan and green twice. The least-used, in HUES order, is violet: never cyan, the first hue.
    const worn: RosterWire[] = [
      lane('lane-a', 'cyan'), lane('lane-b', 'cyan'), lane('lane-c', 'violet'), lane('lane-d', 'blue'),
      lane('lane-e', 'magenta'), lane('lane-f', 'amber'), lane('lane-g', 'green'), lane('lane-h', 'green'),
    ];
    expect(defaultHue(worn)).toBe('violet');
    expect(defaultHue([lane('lane-a', 'cyan')])).toBe('violet');
    expect(defaultHue([lane('lane-a', 'violet'), lane('lane-b', 'blue')])).toBe('cyan');
    sheet({ roster: worn });
    fireEvent.click(screen.getByRole('button', { name: /Anthropic/ }));
    expect(screen.getByRole('radio', { name: /violet/ })).toBeChecked();
    const cyan = screen.getByRole('radio', { name: /cyan/ });
    expect(cyan).toBeEnabled();
    expect(cyan.closest('label')).toHaveTextContent('also lane-a, lane-b');
    fireEvent.click(cyan);
    expect(cyan).toBeChecked();
  });

  it('the id is checked live against the rule, the reserved ids and the roster; the folder is derived read-only', () => {
    sheet();
    fireEvent.click(screen.getByRole('button', { name: /Anthropic/ }));
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'L' } });
    const name = screen.getByLabelText('Name');
    const cont = screen.getByRole('button', { name: 'Continue' });
    for (const [v, text] of [['Lane', /Lowercase letters/], ['auth', /reserved/], ['lane-a', /already a lane named lane-a/]] as const) {
      fireEvent.change(name, { target: { value: v } });
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(cont).toBeDisabled();
    }
    fireEvent.change(name, { target: { value: 'claude-x' } });
    expect(screen.getByText('Config folder ~/.claude-x · wrapper claude-x')).toBeInTheDocument();
    expect(cont).toBeEnabled();
    // The verb's rule, held to its cases (G4): `.<id>` when the id already starts `claude-`.
    expect(newLaneConfigSuffix('claude-a')).toBe('.claude-a');
    expect(newLaneConfigSuffix('lane-b')).toBe('.claude-lane-b');
  });

  it("`config-dir-exists` offers both choices, and Use what's there asks for step-up", async () => {
    const add = vi.fn<ConnectClient['accountAdd']>()
      .mockRejectedValueOnce(new ApiError(409, { error: 'config-dir-exists', signedIn: false }))
      .mockResolvedValue({ ok: true, roster: ROSTER, lane: LANE_NEW, fleetIdentity: null });
    const passphrase = vi.fn(async () => ({ ok: true as const, stepUpFreshUntil: Date.now() + 300_000 }));
    const stepUpDeps = {
      client: {
        stepUpStart: vi.fn(async () => ({ challengeB64url: 'c', rpId: 'box.example.invalid', allowCredentialIdsB64url: [] })),
        stepUpFinish: vi.fn(), stepUpPassphrase: passphrase,
      },
    };
    const { rerender } = sheet({ client: fakeClient({ accountAdd: add }), stepUpDeps });
    toMethod();
    paste();
    addLane();
    // Both choices, Pick another name first (the default) and primary.
    const pick = await screen.findByRole('button', { name: 'Pick another name' });
    const use = screen.getByRole('button', { name: "Use what's there" });
    expect(pick.compareDocumentPosition(use) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pick.className).toMatch(/btn-primary/);
    await shown(/still there · signed out/);
    // The step-up lapses before the operator chooses.
    rerender({ connect: { ...FRESH(), stepUpFreshUntil: Date.now() - 1 } });
    fireEvent.click(use);
    // A token lane is asked for its token. A ChatGPT lane says its own line (`chatgpt-sheet.test.tsx`).
    expect(screen.getByTestId('connect-status')).toHaveTextContent("Using what's there: paste the token");
    // Back at the method frame: Confirm it's you before the add, and the add waits for it.
    paste();
    await screen.findByRole('button', { name: 'Confirm with passphrase' });
    expect(screen.getByRole('button', { name: 'Add lane' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'pw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add lane' })).toBeEnabled());
    addLane();
    await screen.findByRole('button', { name: 'Turn it on' });
    expect(add).toHaveBeenCalledTimes(2);
    expect((add.mock.calls[1]![0] as AccountAddBody).adopt).toBe(true);
    expect((add.mock.calls[0]![0] as AccountAddBody).adopt).toBeUndefined();
  });
});

describe('Method (spec §6.1)', () => {
  /** A20's order: Mint first. */
  const A20 = { ...PROVIDERS, anthropic: { connect: ['setup-token', 'login', 'paste'] as const } };
  const withAuth = { ...FRESH(), caps: ['account-v2', 'account-auth-v1'] } as unknown as AccountsConnect;

  it('Mint is the default when `account-auth-v1` is present, and narrowed with Paste selected when it is not', () => {
    expect(methodChoices('anthropic', withAuth, A20).selected).toBe('setup-token');
    const today = methodChoices('anthropic', FRESH());
    expect(today.selected).toBe('paste');
    expect(today.choices.filter((c) => c.narrowed !== null).map((c) => c.value).sort()).toEqual(['login', 'setup-token']);
    // Drawn: Paste checked; Mint and Sign in disabled in place, with their reason.
    sheet({ table: A20 });
    toMethod();
    expect(screen.getByRole('radio', { name: /Paste a token/ })).toBeChecked();
    for (const n of [/Mint a long-lived token/, /Sign in with Claude/]) {
      const r = screen.getByRole('radio', { name: n });
      expect(r).toBeDisabled();
      expect(r.closest('label')).toHaveTextContent(NOT_ON_THIS_FLEET_YET);
    }
    cleanup();
    sheet({ table: A20, connect: withAuth });
    toMethod();
    expect(screen.getByRole('radio', { name: /Mint a long-lived token/ })).toBeChecked();
  });

  it("the radio order is the table's", () => {
    const names = (): string[] => screen.getAllByRole('radio').map((r) => {
      const t = r.closest('label')?.textContent ?? '';
      return (Object.values(METHOD_LINES).find((m) => t.includes(m.name))?.name) ?? t;
    });
    sheet({ table: { ...PROVIDERS, anthropic: { connect: ['paste', 'setup-token', 'login'] } } });
    toMethod();
    expect(names()).toEqual(['Paste a token', 'Mint a long-lived token', 'Sign in with Claude']);
    cleanup();
    sheet({ table: { ...PROVIDERS, anthropic: { connect: ['login', 'paste', 'setup-token'] } } });
    toMethod();
    expect(names()).toEqual(['Sign in with Claude', 'Paste a token', 'Mint a long-lived token']);
  });
});

describe('Run and Result (spec §6.2, §6.3, §12.3)', () => {
  it('outcome unknown re-reads the roster and resumes; no second add is sent', async () => {
    const client = fakeClient({ accountAdd: async () => { throw new ApiError(502, { error: 'outcome-unknown' }); } });
    let held = ROSTER;
    const refresh = vi.fn(async () => { held = [...ROSTER, lane('lane-c', 'blue')]; return 'ok' as const; });
    sheet({ client, refresh, readRoster: () => held });
    toMethod();
    paste();
    addLane();
    await screen.findByRole('button', { name: 'Turn it on' });
    await shown(OUTCOME_UNKNOWN);
    await shown(LEDGER.found('lane-c'));
    expect(client.accountAdd).toHaveBeenCalledTimes(1);
    expect(client.accountCheck).toHaveBeenCalledWith('lane-c');
  });

  it('outcome unknown with no lane on the re-read says nothing was added, and sends nothing again', async () => {
    const client = fakeClient({ accountAdd: async () => { throw new TypeError('network'); } });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    await shown(notFoundAfterUnknown('lane-c'));
    expect(field().value).toBe('');
    expect(client.accountAdd).toHaveBeenCalledTimes(1);
    expect(client.accountCheck).not.toHaveBeenCalled();
  });

  // D-7740 (5): the store's re-read is silent on failure, so the sheet must ask it whether the read landed. These two
  // wire the REAL store's `refreshAccounts` and roster, whose failed read leaves the roster held before the add.
  it('outcome unknown whose re-read fails too says the outcome is still unknown, never that nothing was added', async () => {
    const client = fakeClient({ accountAdd: async () => { throw new TypeError('network'); } });
    let reachable = false;
    const fetchAccounts = vi.fn(async () => {
      if (!reachable) throw new TypeError('network');
      return { accounts: [], projected: null, roster: [...ROSTER, lane('lane-c', 'blue')] };
    });
    const store = createFleetStore({ fetchAccounts });
    sheet({ client, refresh: () => store.getState().refreshAccounts(), readRoster: () => store.getState().roster });
    toMethod();
    paste();
    addLane();
    const text = stillUnknownAfterUnknown('lane-c');
    await shown(text);
    await waitFor(() => expect(screen.getByTestId('connect-alert')).toHaveTextContent(text));
    expect(screen.queryByText(notFoundAfterUnknown('lane-c'))).toBeNull();
    // No field to paste into and no Add lane: the only act is a fresh read, described by the sentence.
    expect(screen.queryByLabelText('Paste the token')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add lane' })).toBeNull();
    const again = await screen.findByRole('button', { name: READ_AGAIN });
    await waitFor(() => expect(again).toBeEnabled());
    expect(document.getElementById(again.getAttribute('aria-describedby')!)).toHaveTextContent(text);
    expect(client.accountCheck).not.toHaveBeenCalled();

    // A read that fails again holds the same state; one that lands resumes where its roster says (the lane is there).
    fireEvent.click(again);
    await waitFor(() => expect(fetchAccounts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: READ_AGAIN })).toBeEnabled());
    expect(screen.queryByText(notFoundAfterUnknown('lane-c'))).toBeNull();
    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: READ_AGAIN }));
    await screen.findByRole('button', { name: 'Turn it on' });
    await shown(LEDGER.found('lane-c'));
    expect(client.accountCheck).toHaveBeenCalledWith('lane-c');
    expect(client.accountAdd).toHaveBeenCalledTimes(1);
  });

  it('Read again that lands with no lane says nothing was added, and still sends nothing again', async () => {
    const client = fakeClient({ accountAdd: async () => { throw new ApiError(502, { error: 'outcome-unknown' }); } });
    let reachable = false;
    const fetchAccounts = vi.fn(async () => {
      if (!reachable) throw new TypeError('network');
      return { accounts: [], projected: null, roster: ROSTER };
    });
    const store = createFleetStore({ fetchAccounts });
    sheet({ client, refresh: () => store.getState().refreshAccounts(), readRoster: () => store.getState().roster });
    toMethod();
    paste();
    addLane();
    await shown(stillUnknownAfterUnknown('lane-c'));
    reachable = true;
    fireEvent.click(await screen.findByRole('button', { name: READ_AGAIN }));
    await shown(notFoundAfterUnknown('lane-c'));
    expect(field().value).toBe('');
    expect(screen.queryByText(stillUnknownAfterUnknown('lane-c'))).toBeNull();
    expect(client.accountAdd).toHaveBeenCalledTimes(1);
    expect(client.accountCheck).not.toHaveBeenCalled();
  });

  it("the store's re-read says whether a roster landed: a failed read and a roster-less answer are not one", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchAccounts = vi.fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce({ accounts: [], projected: null })
      .mockResolvedValueOnce({ accounts: [], projected: null, roster: ROSTER });
    const store = createFleetStore({ fetchAccounts });
    await expect(store.getState().refreshAccounts()).resolves.toBe('error');
    await expect(store.getState().refreshAccounts()).resolves.toBe('error');
    await expect(store.getState().refreshAccounts()).resolves.toBe('ok');
  });

  it('the result frame offers Turn it on and never closes itself', async () => {
    const client = fakeClient();
    const { props } = sheet({ client });
    toMethod();
    paste();
    addLane();
    const on = await screen.findByRole('button', { name: 'Turn it on' });
    expect(screen.getByRole('button', { name: 'Leave it off for now' })).toBeInTheDocument();
    await shown(/Checked: one test reply in \d+\.\d s/);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(on);
    await shown(LEDGER.on);
    expect(client.accountEnable).toHaveBeenCalledWith('lane-c');
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    // The add carried the paste, the provider, the name and the hue, and nothing a later wave adds.
    const body = client.accountAdd.mock.calls[0]![0] as AccountAddBody;
    expect(body).toEqual({ provider: 'anthropic', id: 'lane-c', label: 'Lane C', hue: 'blue', method: 'paste', credential: TOKEN });
  });

  it('Turn it on says the rotation takes the lane only where that is true: a pay-per-use lane joins where a pool names it (D-8098)', () => {
    const lines = Object.fromEntries(DOOR_PROVIDERS.map((p) => [p, onLedgerLine(p)]));
    expect(lines).toEqual({ anthropic: LEDGER.on, openai: LEDGER.on, openrouter: LEDGER.onPayPerUse });
    expect(LEDGER.onPayPerUse).toBe('✓ On · new sessions can land here. It joins swap rotation only for a project whose pool names it.');
    for (const p of DOOR_PROVIDERS) expect(onLedgerLine(p) === LEDGER.onPayPerUse).toBe(PROVIDERS[p].apiKeyModels);
    expect(onLedgerLine(null)).toBe(LEDGER.on);
  });

  it('a refused check holds Turn it on, with the refusal beneath it and Check again beside it (D-7740 (4))', async () => {
    let refuse = true;
    const client = fakeClient({
      accountCheck: async () => {
        if (refuse) throw new ApiError(409, { error: 'lane-act-refused', verbCode: 'probe-failed' });
        return { ok: true as const, lane: LANE_READY };
      },
    });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    const on = await screen.findByRole('button', { name: 'Turn it on' });
    const text = 'The fleet host refused (probe-failed): lane-c was not checked.';
    await waitFor(() => expect(screen.getByTestId('connect-alert')).toHaveTextContent(text));
    expect(screen.getByTestId('connect-alert')).not.toHaveTextContent(resultDone('lane-c', false));
    expect(on).toBeDisabled();
    const reason = document.getElementById(on.getAttribute('aria-describedby')!)!;
    expect(reason).toHaveTextContent(text);
    // The words stand in the ledger and once on the result, beneath the held primary.
    expect(screen.getAllByText(text).filter((e) => e.closest('.sr-only') === null)).toHaveLength(2);
    expect(screen.queryByText(/Checked: one test reply/)).toBeNull();
    fireEvent.click(on);
    expect(client.accountEnable).not.toHaveBeenCalled();

    // Check again: this time the box answers ready, and Turn it on opens.
    refuse = false;
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Turn it on' })).toBeEnabled());
    expect(client.accountCheck).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    await shown(/Checked: one test reply in \d+\.\d s/);
  });

  it.each(FAILED_CHECKS)('a check answered %s says what it found: no "Checked" line, and the alert says it too (D-8051 (12))', async (_name, failed, line) => {
    const client = fakeClient({ accountCheck: async () => ({ ok: true as const, lane: failed }) });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    const on = await screen.findByRole('button', { name: 'Turn it on' });
    expect(on).toBeDisabled();
    expect(document.querySelector('.acct-ledger')).toHaveTextContent(line);
    expect(document.querySelector('.acct-ledger')).not.toHaveTextContent(LEDGER.checked);
    // The result frame's latency line says "Checked: one test reply" too, and no test reply came.
    expect(screen.queryByText(/Checked: one test reply/)).toBeNull();
    await waitFor(() => expect(screen.getByTestId('connect-alert')).toHaveTextContent(line));
  });

  it('a probe that passed over a seed that refused says first-run setup is not verified, and the alert says it (D-8051 (18))', async () => {
    const client = fakeClient({ accountCheck: async () => ({ ok: true as const, lane: SEED_UNVERIFIED }) });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    expect(await screen.findByRole('button', { name: 'Turn it on' })).toBeDisabled();
    expect(document.querySelector('.acct-ledger')).toHaveTextContent(SEED_UNVERIFIED_LINE);
    expect(document.querySelector('.acct-ledger')).not.toHaveTextContent('first-run setup verified');
    await waitFor(() => expect(screen.getByTestId('connect-alert')).toHaveTextContent(SEED_UNVERIFIED_LINE));
  });

  it('a check that never answers holds Turn it on the same way, and says so', async () => {
    const client = fakeClient({ accountCheck: async () => { throw new TypeError('network'); } });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    const on = await screen.findByRole('button', { name: 'Turn it on' });
    const text = "The request didn't complete, so whether lane-c was checked is unknown. The screen reads it again.";
    await waitFor(() => expect(screen.getByTestId('connect-alert')).toHaveTextContent(text));
    expect(on).toBeDisabled();
    expect(document.getElementById(on.getAttribute('aria-describedby')!)).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });

  it('a refused paste says why from its code, and never the response text', async () => {
    const client = fakeClient({ accountAdd: async () => { throw new ApiError(400, { error: 'key-rejected', detail: 'PLANTED-TEXT' }); } });
    sheet({ client });
    toMethod();
    paste();
    addLane();
    await shown('That token was refused. Nothing was saved.');
    expect(document.body.textContent).not.toContain('PLANTED-TEXT');
    expect(screen.getByTestId('connect-alert')).toHaveTextContent('That token was refused');
  });
});

describe('checkedLine: the one reader of an answered check (D-8051 (12))', () => {
  const at = Date.now();
  const verdict = (v: string): Pick<LaneWire, 'check' | 'ready'> => ({ check: { verdict: v, at }, ready: v === 'ok' });

  it("says Checked only for a verdict of `ok`", () => {
    expect(checkedLine(verdict('ok'))).toBe(LEDGER.checked);
  });

  it('says first-run setup is verified only of a lane that is ready (D-8051 (18))', () => {
    expect(checkedLine(SEED_UNVERIFIED)).toBe(SEED_UNVERIFIED_LINE);
    expect(checkedLine({ ...SEED_UNVERIFIED, notReadyReason: 'no-credential' }))
      .toBe('✓ Checked: one test reply. Not ready: no credential is recorded for it. Give it one on the fleet host, then check it.');
  });

  it.each(FAILED_CHECKS)('%s reads as what it found', (_name, failed, line) => {
    expect(checkedLine(failed)).toBe(line);
  });

  it("a word it doesn't know is not a pass, and an inherited name is not a word", () => {
    expect(checkedLine(verdict('some-new-word'))).toBe(checkedLine(verdict('unknown')));
    expect(checkedLine(verdict('constructor'))).toBe(checkedLine(verdict('unknown')));
  });
});
