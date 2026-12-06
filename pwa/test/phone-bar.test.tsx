// Getting around on a phone (desktop-polish PL10, D-7952; spec 2026-10-31 §2, D25; §9 "Getting around on a phone").
//
// The console's ONE list of places (`lib/places.ts`) is read by the phone's bottom bar (`PhoneBar`, both skins' `PhoneNav`),
// Refined's desk bar and Instrument's top bar doors. The phone bar shows every place, fleet first, with their badges and a Search door,
// on every page but an open session; a desk's navigation shows no fleet place; nothing changes inside a session. jsdom applies
// no media query, so the width is the frame's `useMediaQuery` answer (`atWidth`), and the bar's real layout is the browser
// leg's (`browser/phone-bar.browser.test.ts`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { INSTRUMENT, REFINED } from '@ccrc/ui';
import { fleetSession } from './fleetFixture';
import type { RunSummary } from '../../shared/api';
import { itemView, waitingView } from './ledgersFixture';
import { labelInName, shownText } from './labelInName';
import { declValue, ruleIn } from './cssRule';

vi.mock('../src/lib/push', () => ({
  pushSupported: () => true,
  pushEnabled: async () => false,
  enablePush: async () => ({ status: 'enabled' }),
  disablePush: async () => {},
}));

const { App } = await import('../src/app');
const { navigate } = await import('../src/lib/router');
const { deskPlacesFor, placesFor, phoneBarShown } = await import('../src/lib/places');
const { ROUTES, topRouteOf } = await import('../src/lib/routes');
const { deskDoorsFor } = await import('../src/skins/instrument/TopBar');
const { useOverlordStore } = await import('../src/stores/overlord');

/** No Overlord: the places every bar draws before `overlord-v1` (Overlord W1 home). */
const NONE = { kind: 'none' } as const;
const HOME_NONE = { place: 'fleet', why: 'none' } as const;
const PLACES = placesFor(false, NONE, 'not-served');
const DESK_PLACES = deskPlacesFor(false, NONE, HOME_NONE, 'not-served');
const DESK_DOORS = deskDoorsFor(DESK_PLACES);
const { setSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');
const { isDocsHref } = await import('../src/lib/docTab');

/** Every width query answered against one viewport width. */
function atWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1]))
      && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

const SESSION = fleetSession({ id: 'lane-a-quiet', bucket: 'idle' });
/** The places as the operator steers them, written out here rather than read back from `PLACES`. */
const PHONE_DOORS = ['go-fleet', 'go-waiting', 'go-inbox', 'go-runs', 'go-accounts', 'go-docs', 'open-palette'];
const DESK_TABS = ['go-waiting', 'go-inbox', 'go-runs', 'go-flows', 'go-accounts', 'go-docs'];

const phoneBar = (): HTMLElement | null => document.querySelector<HTMLElement>('nav.shell-phone-nav');
const doorsOf = (el: Element): string[] => [...el.querySelectorAll('[data-command]')].map((d) => d.getAttribute('data-command')!);

/** The app loaded at `path`, as a first load. A Docs page is reached inside the console instead: a tab whose first page is a
 *  Docs address is a Docs tab, which draws no phone bar (desktop polish wave 174; `docs-own-tab.test.tsx`). */
function mount(path: string): void {
  const docs = isDocsHref(path);
  act(() => { navigate(docs ? '/fleet' : path); });
  render(<App />);
  if (docs) act(() => { navigate(path); });
  act(() => useFleetStore.setState({ conn: 'open', sessions: [SESSION], fleetFrameSeen: true, waiting: waitingView({ items: [itemView({ id: 1 })] }) }));
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  act(() => { navigate('/fleet'); });
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], feed: [], runs: [], runsFrameSeen: false, fleetFrameSeen: false, waiting: null }));
  act(() => useOverlordStore.setState({ caps: { state: 'loading' }, designation: { state: 'loading' }, ladder: { state: 'loading' }, consent: undefined }));
});

/** A server advertising `overlord-v1` with a bound Overlord on the `chat` rung (`over` changes the caps); the shell's own reads
 *  then fail offline, which keeps each answer as stale (Overlord W1 home). */
function withOverlord(words: readonly string[] = ['overlord-v1']): void {
  const at = 1_700_000_000_000;
  const row = {
    bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
    accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
  } as const;
  act(() => useOverlordStore.setState({
    caps: { state: 'answered', value: words, at },
    designation: { state: 'answered', value: row, at },
    ladder: { state: 'answered', value: { operatorRung: 'chat' } as never, at },
  }));
}

describe('the one list of places', () => {
  it('every place is a top route, in the operator\'s order, fleet first; the desk list is the same less the fleet', () => {
    // Flows is a desk place only (`phone: false`, flows design 2026-11-19 §9): `placesFor` leaves it out of the phone's list,
    // and the desk list carries it.
    expect(PLACES.map((p) => `go-${p.id}`)).toEqual(PHONE_DOORS.slice(0, -1));
    expect(DESK_PLACES.filter((p) => p.phone === false).map((p) => p.id)).toEqual(['flows']);
    for (const p of PLACES) expect(ROUTES.find((r) => r.id === p.id)?.top, p.id).toBe(true);
    expect(DESK_PLACES.map((p) => `go-${p.id}`)).toEqual(DESK_TABS);
  });

  it('the bar shows on every page but an open session', () => {
    for (const path of ['/', '/fleet', '/waiting', '/waiting/1', '/programmes/prog-a', '/docs', '/docs/project-a/specs/a.md', '/settings', '/runs', '/nope']) {
      expect(phoneBarShown(path), path).toBe(true);
    }
    expect(phoneBarShown(`/s/${SESSION.id}`)).toBe(false);
  });

  // Review 1466 F14 (fix round 1): a path outside the table is under no place, so no door says the page is there, whatever it
  // starts with; a path the table routes is under the place it starts with, and a session under the fleet.
  it('a path outside the table is under no place; one in the table is under its place', () => {
    for (const path of ['/waiting/abc', '/runs/x', '/settings/a/b', '/docsx', '/nope', '/waiting/%E0%A4%A']) {
      expect(topRouteOf(path)?.id ?? null, path).toBeNull();
    }
    const under: Array<[string, string]> = [
      ['/waiting/1', 'waiting'], ['/settings/measure-highlighting', 'settings'], ['/docs/project-a/specs/a.md', 'docs'],
      [`/s/${SESSION.id}`, 'fleet'], ['/runs', 'runs'], ['/fleet', 'fleet'],
    ];
    for (const [path, id] of under) expect(topRouteOf(path)?.id ?? null, path).toBe(id);
    // The home, `/`, is no place's page: it replaces itself with the place it answers (Overlord W1 home, plan question 1).
    expect(topRouteOf('/')).toBeNull();
  });
});

for (const skin of [REFINED, INSTRUMENT] as const) {
  describe(`${skin}: getting around on a phone`, () => {
    beforeEach(() => { setSkin(skin); });

    it('the phone bar shows the desk places with their badges on the ledger pages', () => {
      for (const width of [360, 390, 899]) {
        for (const path of ['/waiting', '/waiting/1', '/programmes/prog-a', '/docs', '/settings', '/fleet']) {
          atWidth(width);
          mount(path);
          const bar = phoneBar();
          expect(bar, `${width} ${path}: the bar`).not.toBeNull();
          expect(bar).toHaveAttribute('aria-label', 'Navigation');
          expect(doorsOf(bar!), `${width} ${path}`).toEqual(PHONE_DOORS);
          // The badge is the one count every door reads: one open item waits on the operator, one session asks nothing.
          expect(within(bar!).getByRole('button', { name: 'Waiting, 1 waiting on you' })).toHaveAttribute('data-command', 'go-waiting');
          expect(within(bar!).getByRole('button', { name: 'Inbox' })).toBeInTheDocument();
          // Each door is named by the word it shows, and that word begins its name (review 1723 N1): a place door shows its
          // place's title, or the place's `short` word where it has one ("Waiting", review 1722); the Search door
          // (`open-palette`) shows "Search", named "Search and commands" (review 1740 F6).
          for (const door of bar!.querySelectorAll<HTMLElement>('[data-command]')) {
            const word = door.querySelector('.phone-bar-word')?.textContent ?? '';
            expect(word, door.getAttribute('data-command')!).not.toBe('');
            expect(door.getAttribute('aria-label')!.startsWith(word), `${door.getAttribute('aria-label')} begins with ${word}`).toBe(true);
          }
          cleanup();
        }
      }
    });

    // Overlord W1 home, Task 3 (plan question 13): the Overlord's door is first while one is designated, under its word only;
    // a door keeps the width its word needs (`PHONE_DOOR_FIT_PX`), so the bar sheds places from the end, reached through Search.
    it('with overlord-v1 and an Overlord the Overlord door is first; narrower bars shed Docs, then Accounts, to Search', () => {
      const cases: ReadonlyArray<readonly [number, readonly string[]]> = [
        [412, ['go-overlord', ...PHONE_DOORS]],
        [390, ['go-overlord', ...PHONE_DOORS.filter((d) => d !== 'go-docs')]],
        [360, ['go-overlord', ...PHONE_DOORS.filter((d) => d !== 'go-docs')]],
        [320, ['go-overlord', ...PHONE_DOORS.filter((d) => d !== 'go-docs' && d !== 'go-accounts')]],
      ];
      for (const [width, doors] of cases) {
        atWidth(width);
        vi.stubGlobal('innerWidth', width);
        withOverlord();
        mount('/fleet');
        expect(doorsOf(phoneBar()!), `${skin} ${width}`).toEqual(doors);
        cleanup();
      }
    });

    // Auto-start PR 4 (spec §4, "Its door"): the door is drawn with nothing bound while the start consent is on.
    it('with the start consent on and nothing bound the Overlord door is first; with it off, or not served, it is not', () => {
      const at = 1_700_000_000_000;
      const values = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [] } as const;
      const consents = [
        [{ read: { word: 'on', values, tryAgainPending: false }, proposal: null, startsWith: null }, true],
        [{ read: { word: 'unconfirmed', why: 'never' }, proposal: null, startsWith: null }, true],
        [{ read: { word: 'off', values }, proposal: null, startsWith: null }, false],
        [{ read: { word: 'unmeasured', detail: 'x' }, proposal: null, startsWith: null }, false],
        [undefined, false],
      ] as const;
      for (const [consent, door] of consents) {
        atWidth(412);
        vi.stubGlobal('innerWidth', 412);
        act(() => useOverlordStore.setState({
          caps: { state: 'answered', value: ['overlord-v1'], at }, designation: { state: 'answered', value: null, at },
          ladder: { state: 'answered', value: { operatorRung: 'chat' } as never, at }, consent,
        }));
        mount('/fleet');
        expect(doorsOf(phoneBar()!), `${skin} ${consent?.read.word}`).toEqual(door ? ['go-overlord', ...PHONE_DOORS] : PHONE_DOORS);
        cleanup();
      }
    });

    it('without overlord-v1 no Overlord door is drawn, whatever the designation reads; today\'s seven at 360 px', () => {
      atWidth(360);
      vi.stubGlobal('innerWidth', 360);
      withOverlord(['continuity-v1']);
      mount('/fleet');
      expect(doorsOf(phoneBar()!)).toEqual(PHONE_DOORS);
    });

    // Review 1643 F5 (desktop-polish Task C14, D-8110): no contract change. At 100 or more the pill prints "99+" and the name
    // carries the real count, by design (`badgePrint`), so label in name is read on the door's word, not on its pill.
    it('at a count of 100 or more the pill prints 99+, the name the real count, and the word is in the name', () => {
      atWidth(390);
      mount('/fleet');
      const items = Array.from({ length: 120 }, (_, i) => itemView({ id: i + 1 }));
      act(() => useFleetStore.setState({ waiting: waitingView({ items }) }));
      const door = within(phoneBar()!).getByRole('button', { name: 'Waiting, 120 waiting on you' });
      const name = door.getAttribute('aria-label')!;
      expect(door.querySelector('.phone-bar-count')).toHaveTextContent(/^99\+$/);
      expect(labelInName(door.querySelector('.phone-bar-word')!.textContent!, name)).toBe(true);
      // The whole shown text at a capped count ("Waiting 99+") is not pinned: `labelInName` reads the name's words, and the name
      // carries "120", so the pill's "99+" never matches it by design. The low-count case below holds the word-then-count space.
    });

    // Review 1689 F9: the word and the pill are separated by a space, so the door's whole shown text ("Runs 2") reads as
    // words and is in its name ("Runs, 2 needs you"). The Waiting door, named by its short word since review 1722, has its
    // own case below.
    it('at a low count the door\'s whole shown text is in its name (review 1689 F9)', () => {
      atWidth(390);
      mount('/fleet');
      const runs = [1, 2].map((id) => ({ id, program: 'p', state: 'working', closedAt: null, sessionId: null, claimedBy: 'sess-a' }) as unknown as RunSummary);
      act(() => useFleetStore.setState({ sessions: [fleetSession({ id: 'sess-a', bucket: 'attention' })], fleetFrameSeen: true, runs, runsFrameSeen: true }));
      const door = within(phoneBar()!).getByRole('button', { name: 'Runs, 2 needs you' });
      expect(door.querySelector('.phone-bar-count')).toHaveTextContent(/^2$/);
      expect(labelInName(shownText(door), door.getAttribute('aria-label')!)).toBe(true);
    });

    // Review 1722, ruling 7 (Task C16 fix round 1): the Waiting door shows the short word "Waiting", so on the phone bar its
    // name starts with that word ("Waiting, 3 waiting on you"), and its whole shown text ("Waiting 3") is in its name. With
    // nothing waiting it shows "Waiting" and is named so. The desk bars and the route's title keep "Waiting on you".
    it("the Waiting door's name starts with the word it shows, so its whole shown text is in its name (review 1722)", () => {
      atWidth(390);
      mount('/fleet');
      act(() => useFleetStore.setState({ waiting: waitingView({ items: [] }) }));
      expect(within(phoneBar()!).getByRole('button', { name: 'Waiting' })).toHaveAttribute('data-command', 'go-waiting');
      act(() => useFleetStore.setState({ waiting: waitingView({ items: [1, 2, 3].map((id) => itemView({ id })) }) }));
      const door = within(phoneBar()!).getByRole('button', { name: 'Waiting, 3 waiting on you' });
      expect(shownText(door)).toBe('Waiting 3');
      expect(labelInName(shownText(door), door.getAttribute('aria-label')!)).toBe(true);
    });

    it('on a fleet with no sessions the Accounts and Inbox doors are there, the durable doors to both (D-161, D-2)', () => {
      atWidth(390);
      act(() => { navigate('/fleet'); });
      render(<App />);
      act(() => useFleetStore.setState({ conn: 'open', sessions: [], fleetFrameSeen: true }));
      const bar = phoneBar();
      expect(within(bar!).getByRole('button', { name: 'Accounts' })).toHaveAttribute('data-command', 'go-accounts');
      expect(within(bar!).getByRole('button', { name: 'Inbox' })).toHaveAttribute('data-command', 'go-inbox');
    });

    // The ruling of 2026-11-04 and review 1466 F3: a phone's chrome keeps no door to a place the bar holds. The lane cards are
    // gauges (each opens its own lane) and are the only doors passed over; the strip's All accounts and its no-lane placeholder
    // are doors to the Accounts place and are not drawn on a phone. The head is each skin's phone head and the accounts strip,
    // wherever a skin puts it (Instrument's sits outside its `<header>`).
    it('no door in a phone head duplicates a bar place, with no lane to show and with lanes (the ruling of 2026-11-04, review 1466 F3)', () => {
      const lane = { wrapper: 'lane-a', five: 10, seven: 20, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false };
      for (const usage of [null, [lane]]) {
        atWidth(390);
        mount('/fleet');
        act(() => useFleetStore.setState({ usage }));
        const heads = [...document.querySelectorAll<HTMLElement>('.shell-nav .ref-phone-head, .shell-nav .fleet-head, .shell-nav .accounts-strip')];
        expect(heads.length, `${skin}: the phone head`).toBeGreaterThan(0);
        const doorish = 'button, a, [role="link"], [data-command]';
        const chrome = heads.flatMap((h) => [...(h.matches(doorish) ? [h] : []), ...h.querySelectorAll<HTMLElement>(doorish)])
          .filter((el) => el.closest('.account-gauge') === null);
        // A place is named by its `short` word where it has one, as the bar names it (review 1723 N2): "Waiting", not "Waiting on you".
        const titles = PLACES.map((p) => p.short ?? ROUTES.find((r) => r.id === p.id)!.title);
        const places = new Set(PLACES.map((p) => p.id));
        for (const el of chrome) {
          const name = el.getAttribute('aria-label') ?? el.textContent ?? '';
          for (const title of [...titles, 'Mail', 'Account', 'All accounts']) expect(name.startsWith(title), `${skin}, ${usage === null ? 'no lane' : 'a lane'}: "${name}"`).toBe(false);
          const command = el.getAttribute('data-command');
          if (command !== null) expect(places.has(command.replace(/^go-/, '')), `${skin}: ${command}`).toBe(false);
        }
        if (usage !== null) expect(document.querySelectorAll('.shell-nav .account-gauge').length, `${skin}: the lane gauges stay`).toBeGreaterThan(0);
        expect(within(document.querySelector<HTMLElement>('.shell-nav')!).getByRole('button', { name: /^Settings/ })).toBeInTheDocument();
        cleanup();
        act(() => useFleetStore.setState({ usage: null }));
      }
    });

    it('the place the page is on or under is current; a tap goes there', () => {
      atWidth(390);
      mount('/docs/project-a/specs/a.md');
      const current = (): string[] => [...phoneBar()!.querySelectorAll('[aria-current="page"]')].map((d) => d.getAttribute('data-command')!);
      expect(current()).toEqual(['go-docs']);
      fireEvent.click(within(phoneBar()!).getByRole('button', { name: 'Fleet' }));
      expect(location.pathname).toBe('/fleet');
      expect(current()).toEqual(['go-fleet']);
      fireEvent.click(within(phoneBar()!).getByRole('button', { name: /^Waiting\b/ }));
      expect(location.pathname).toBe('/waiting');
      expect(current()).toEqual(['go-waiting']);
    });

    it('the phone bar is absent in an open session and at a desk', () => {
      for (const width of [360, 390]) {
        atWidth(width);
        mount(`/s/${SESSION.id}`);
        expect(phoneBar(), `${width}: in a session`).toBeNull();
        cleanup();
      }
      for (const width of [900, 1280]) {
        for (const path of ['/waiting', '/waiting/1', '/', `/s/${SESSION.id}`]) {
          atWidth(width);
          mount(path);
          expect(phoneBar(), `${width} ${path}`).toBeNull();
          cleanup();
        }
      }
    });

    // Desk-nav Task A (D-8100): Instrument's wordmark is the desk's one way home, a door that runs go-home since Overlord W1 home
    // (it lands on the Fleet while no Overlord is designated); no place door goes to the Fleet at a desk (D25).
    it('the desk bar shows no fleet place, and the phone bar shows it first', () => {
      atWidth(1280);
      mount('/waiting');
      const primary = document.querySelector('nav[aria-label="Primary"]')!;
      const desk = doorsOf(primary).filter((c) => c.startsWith('go-') && c !== 'go-home' && c !== 'go-settings' && c !== 'go-archive');
      expect(desk, 'the desk navigation').toEqual(DESK_TABS);
      expect(document.querySelectorAll('[data-command="go-fleet"]'), 'no Fleet door at a desk (D25)').toHaveLength(0);
      const home = [...document.querySelectorAll('[data-command="go-home"]')];
      expect(home, 'the one go-home at a desk is the wordmark door').toHaveLength(skin === INSTRUMENT ? 1 : 0);
      if (skin === INSTRUMENT) expect(home[0]!.querySelector('[data-wordmark]'), 'it holds the wordmark').not.toBeNull();
      cleanup();
      atWidth(390);
      mount('/waiting');
      expect(doorsOf(phoneBar()!)[0]).toBe('go-fleet');
    });

    // Named for what it checks (review 1466 F19): nothing of the bar reaches an open session, at either width.
    it('an open session draws no phone navigation and the shell publishes nothing inline, at phone and desk widths', () => {
      for (const width of [390, 1280]) {
        atWidth(width);
        mount(`/s/${SESSION.id}`);
        const navs = [...document.querySelectorAll('nav')].map((n) => n.getAttribute('aria-label'));
        // The navigation landmarks a session had before PL10: none of a phone's own, a desk's primary navigation.
        expect(navs.filter((n) => n === 'Navigation'), `${width}`).toEqual([]);
        expect(document.querySelector('.shell-phone-nav, .phone-bar'), `${width}`).toBeNull();
        expect(document.querySelector('.app-shell')!.getAttribute('style'), `${width}: the shell publishes nothing inline`).toBeNull();
        cleanup();
      }
    });
  });
}

// Review 1466 F19 (fix round 1): below 900 the shell lifts `--safe-bottom` above the bar, and `.fleet` reserves it at its foot,
// so the list inside it keeps only the device's inset under its own reservation for the round `+`: the bar is reserved once.
describe('the fleet reserves the bar once', () => {
  it("`.fleet` lifts above the bar through --safe-bottom; `.fleet-list` adds the device's inset alone", () => {
    const css = readFileSync(path.join(import.meta.dirname, '..', 'src', 'fleet', 'fleet.css'), 'utf8');
    expect(declValue(ruleIn(css, '.fleet'), 'padding')).toContain('var(--safe-bottom)');
    const list = declValue(ruleIn(css, '.fleet-list'), 'padding-bottom');
    expect(list).not.toContain('--safe-bottom');
    expect(list).toContain('env(safe-area-inset-bottom,0px)');
  });
});

describe("Instrument's desk doors read the one list", () => {
  it('they are the desk places with Archive after Accounts', () => {
    const ids = DESK_DOORS.filter((i) => !('reserved' in i)).map((i) => i.id);
    expect(ids).toEqual(['waiting', 'inbox', 'runs', 'flows', 'accounts', 'archive', 'docs']);
  });
});

// Review 3319 A5 and A7 (Overlord W1 home, plan question 14 and slug `refined-crowded-bar-sheds-words`): with the Overlord's
// and the Fleet's tabs drawn, Refined's Fleet tab is current on `/fleet` and on a session, as Instrument's door is; below 1200 px
// (`REF_ROOMY_QUERY`) the seven-tab bar names Waiting by its short word and draws New session as its "+" alone, and at 1200 and
// above, or with five tabs, the full words come back. Below 1200 the bar leaves Flows off in both arms, with or without the
// Overlord's door (`refinedDeskPlaces`, D-9209), so the default bar keeps its five uncrowded tabs there; from 1200 Flows is a
// tab (flows design 2026-11-19 §9). jsdom lays nothing out, so the widths are the media queries' answers.
describe("Refined's desk tabs with the Overlord's and the Fleet's", () => {
  beforeEach(() => { setSkin(REFINED); });
  afterEach(() => { setSkin(REFINED); });
  const tabs = (): HTMLElement => document.querySelector<HTMLElement>('header .ref-tabs')!;
  const current = (): string[] => [...document.querySelectorAll('header [aria-current="page"]')].map((d) => d.getAttribute('data-command')!);

  it('the Fleet tab is current on /fleet and on a session, in both skins, and on no other place', () => {
    for (const skin of [REFINED, INSTRUMENT]) {
      setSkin(skin);
      for (const [where, want] of [['/fleet', ['go-fleet']], [`/s/${SESSION.id}`, ['go-fleet']], ['/waiting', ['go-waiting']]] as const) {
        atWidth(1280);
        withOverlord();
        mount(where);
        expect(current(), `${skin} ${where}`).toEqual([...want]);
        cleanup();
      }
    }
  });

  it('below 1200 px the seven tabs shed words (Waiting, a "+" New session) and no bar draws Flows (D-9209); from 1200, or with five tabs, the full words, and from 1200 Flows', () => {
    const shown = (): { waiting: string; newText: string; newName: string | null } => {
      const fresh = document.querySelector<HTMLElement>('header .ref-bar-new')!;
      return {
        waiting: within(tabs()).getByRole('button', { name: /^Waiting/ }).textContent!.replace(/\s+/g, ' ').trim(),
        newText: fresh.textContent!.trim(),
        newName: fresh.getAttribute('aria-label') ?? fresh.textContent,
      };
    };
    for (const [width, words, crowded] of [[1100, ['overlord-v1'], true], [1199, ['overlord-v1'], true], [1200, ['overlord-v1'], false], [1100, [], false], [1200, [], false]] as const) {
      atWidth(width);
      withOverlord(words);
      mount('/fleet');
      const m = shown();
      const label = `${width} ${words.length > 0 ? 'with the Overlord' : 'no Overlord'}`;
      const flows = within(tabs()).queryByRole('button', { name: /^Flows/ }) !== null;
      expect(flows, `${label}: Flows is a tab from 1200 only, in both arms (D-9209)`).toBe(width >= 1200);
      expect(m.waiting.startsWith(crowded ? 'Waiting' : 'Waiting on you'), `${label}: ${m.waiting}`).toBe(true);
      expect(m.waiting.startsWith('Waiting on you'), `${label}: ${m.waiting}`).toBe(!crowded);
      expect(m.newText, label).toBe(crowded ? '+' : '+New session');
      expect(m.newName, label).toMatch(/New session$/);
      cleanup();
    }
  });
});
