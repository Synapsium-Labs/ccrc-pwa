// Settings › Debug (polish wave 214; the Debug section's design note, §2): one section for what has no use to an operator
// running the fleet. T1 the section (last in the one list, its icon and purpose line, no status line, its "Go to" derived);
// T2 the page (five cards moved whole, in the note's order, then the doors to Reader lab and Measure highlighting, each card
// on one page only); T3 the index (the two measurement rows gone, Kit still its one door).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CommandLayer } from '../src/command/CommandLayer';
import { GO_TO } from '../src/command/commands';
import { api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { matchRoute, ROUTES, SETTINGS_SECTIONS, type SettingsSectionId } from '../src/lib/routes';
import { SETTINGS_CARDS, SETTINGS_INDEX_TEXT } from '../src/fleet/settingsText';
import { UNTRUSTED_BUILD_SETTINGS_PATH } from '../../shared/ledgers';
import { DEBUG_DOORS } from '../src/screens/settings/DebugSection';
import { SettingsDataProvider } from '../src/screens/settings/SettingsDataProvider';
import { SettingsScreen } from '../src/screens/settings/SettingsFrame';
import { SECTION_ICON } from '../src/screens/settings/SettingsIndex';
import { sectionStatus } from '../src/screens/settings/sectionStatus';
import { renderSettings } from './settingsHost';
import { node, updatesView } from './settingsViewFixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  navigate('/');
});

/** Every Settings read pending forever, but the updates poll, which answers one node (so Box settings has something to show). */
const reads = (): void => {
  const never = (): Promise<never> => new Promise(() => {});
  vi.stubGlobal('fetch', vi.fn(never));
  vi.spyOn(api, 'updates').mockResolvedValue(updatesView({ nodes: [node()] }));
  vi.spyOn(api, 'stallWatch').mockImplementation(never);
  vi.spyOn(api, 'collectLane').mockImplementation(never);
  vi.spyOn(api, 'dispatchAbandon').mockImplementation(never);
  vi.spyOn(api, 'testbox').mockImplementation(never);
};
const settle = (): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const index = (): HTMLElement => screen.getByRole('navigation', { name: SETTINGS_INDEX_TEXT.navLabel });
const debugRow = (): HTMLElement | null => index().querySelector<HTMLElement>('a[data-section="debug"]');

/** The note's §2.1, in its order: the five cards Debug mounts. */
const MOVED = [
  SETTINGS_CARDS.automation.shadowLanes.title,
  SETTINGS_CARDS.automation.testbox.title,
  SETTINGS_CARDS.automation.transcripts.title,
  SETTINGS_CARDS.updates.boxSettings.title,
  SETTINGS_CARDS.security.approvalCensus.title,
] as const;
const DOORS = [
  { title: 'Reader lab', href: '/settings/reader-lab', command: 'go-reader-lab' },
  { title: 'Measure highlighting', href: '/settings/measure-highlighting', command: 'go-measure-highlighting' },
] as const;
const PURPOSE = 'Measurements, test lanes and raw readings for developing ccrc. Nothing here is needed to run the fleet.';

describe('T1: the Debug section', () => {
  it('debug is the last of the one section list, titled Debug', () => {
    expect(SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1]).toEqual({ id: 'debug', title: 'Debug' });
  });

  it('the index draws Debug last, with its icon, its purpose line and no status line, before and after the reads land', async () => {
    reads();
    renderSettings(null);
    const before = debugRow();
    expect(before, 'a Debug row').not.toBeNull();
    expect(before!.querySelector('.settings-index-status')).toBeNull();
    expect(within(before!).queryByRole('status', { name: 'Loading' }), 'no skeleton either').toBeNull();
    await settle();
    const rows = [...index().querySelectorAll('a[data-section]')].map((a) => a.getAttribute('data-section'));
    expect(rows[rows.length - 1]).toBe('debug');
    const row = debugRow()!;
    expect(row).toHaveAttribute('href', '/settings/debug');
    expect(row).toHaveAttribute('data-command', 'go-settings-debug');
    expect(row.querySelector('.settings-index-name')?.textContent).toBe('Debug');
    expect(row.querySelector('.settings-index-purpose')?.textContent).toBe(PURPOSE);
    expect(SETTINGS_INDEX_TEXT.purpose.debug).toBe(PURPOSE);
    expect(SECTION_ICON.debug).toBe('folder-code');
    expect(row.querySelectorAll('svg')).toHaveLength(2);
    expect(row.querySelector('.settings-index-status')).toBeNull();
  });

  it('its status is none, never a skeleton, where every measured section waits on the view', () => {
    const facts = { skin: 'Matches this device', theme: null, hostname: 'localhost', now: 0, overlord: { state: 'loading' } as const };
    expect(sectionStatus('debug', null, facts)).toEqual({ kind: 'none' });
    expect(sectionStatus('updates', null, facts)).toEqual({ kind: 'skeleton' });
  });

  it('go-settings-debug is derived from the route table: Go to Settings › Debug, at /settings/debug', () => {
    const go = GO_TO.find((g) => g.id === 'go-settings-debug');
    expect(go).toEqual({ id: 'go-settings-debug', title: 'Go to Settings › Debug', path: '/settings/debug' });
    expect(matchRoute('/settings/debug')?.route.id).toBe('settings-debug');
  });

  // The title is read from the frame itself (the index's own title, which every section's title follows), never written
  // here, so a rename of the product's name in the frame (the Overlord rebrand) leaves this case green (review 4483 F3).
  it('the page is Debug under the h1 Settings, its title Debug · the frame\'s own Settings title', async () => {
    reads();
    renderSettings(null);
    await settle();
    const settingsTitle = document.title;
    expect(settingsTitle).toMatch(/^Settings · \S/);
    cleanup();
    renderSettings('debug');
    await settle();
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Debug']);
    expect(document.title).toBe(`Debug · ${settingsTitle}`);
  });
});

describe('T2: the Debug page', () => {
  it('mounts Shadow lanes, Test box, Work in transcript folders, Box settings and Permission prompts, in that order, then the two doors', async () => {
    reads();
    renderSettings('debug');
    await settle();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([...MOVED]);
    const doors = document.querySelector<HTMLElement>('[data-debug-doors]')!;
    expect(doors, 'the doors after the cards').not.toBeNull();
    const last = screen.getAllByRole('heading', { level: 3 }).at(-1)!;
    expect(last.compareDocumentPosition(doors) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const links = within(doors).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(DOORS.map((d) => d.href));
    expect(links.map((a) => a.getAttribute('data-command'))).toEqual(DOORS.map((d) => d.command));
    expect(links.map((a) => a.querySelector('.settings-index-name')?.textContent)).toEqual(DOORS.map((d) => d.title));
    expect(links.map((a) => a.querySelector('.settings-index-purpose')?.textContent))
      .toEqual([SETTINGS_INDEX_TEXT.diagnosticPurpose['reader-lab'], SETTINGS_INDEX_TEXT.diagnosticPurpose['measure-highlighting']]);
  });

  // A door is written once: its route's row and that path's own "Go to" command (review 4483 A2).
  it('DEBUG_DOORS is the two routes\' own rows and their own Go to commands, in the note\'s order', () => {
    expect(DEBUG_DOORS.map((d) => ({ title: d.title, href: d.href, command: d.commandId }))).toEqual([...DOORS]);
    for (const d of DEBUG_DOORS) {
      const route = ROUTES.find((r) => r.id === d.id);
      expect(route, d.id).toBeDefined();
      expect({ title: d.title, href: d.href }).toEqual({ title: route!.title, href: route!.path });
      expect(GO_TO.filter((g) => g.path === d.href).map((g) => g.id)).toEqual([d.commandId]);
      expect(matchRoute(d.href)?.route.id).toBe(d.id);
    }
  });

  // The untrusted-build item's step links a path (`UNTRUSTED_BUILD_SETTINGS_PATH`, shared/ledgers.ts) where the operator finds
  // the build's row in the Test box's list and its Capture again: that page must mount the Test box card, wherever it moves
  // (review 4483 F1).
  it('the untrusted-build item\'s path opens the page that mounts the Test box card', async () => {
    reads();
    const route = matchRoute(UNTRUSTED_BUILD_SETTINGS_PATH)?.route.id ?? '';
    expect(route).toMatch(/^settings-/);
    const id = route.slice('settings-'.length) as SettingsSectionId;
    expect(SETTINGS_SECTIONS.map((s) => s.id)).toContain(id);
    renderSettings(id);
    await settle();
    expect(screen.getAllByRole('heading', { level: 3, name: SETTINGS_CARDS.automation.testbox.title })).toHaveLength(1);
  });

  it('a fleet with no node has no Box settings card on Debug, as before on Updates', async () => {
    reads();
    vi.spyOn(api, 'updates').mockResolvedValue(updatesView({ nodes: [] }));
    renderSettings('debug');
    await settle();
    expect(screen.queryByRole('heading', { level: 3, name: SETTINGS_CARDS.updates.boxSettings.title })).toBeNull();
    expect(screen.getByRole('heading', { level: 3, name: SETTINGS_CARDS.security.approvalCensus.title })).toBeInTheDocument();
  });

  it('each moved card is drawn on exactly one page, Debug, once', async () => {
    reads();
    const pages = new Map<string, string[]>();
    for (const s of SETTINGS_SECTIONS.filter((x) => x.id !== 'overlord')) {
      renderSettings(s.id);
      await settle();
      for (const title of MOVED) {
        const n = screen.queryAllByRole('heading', { level: 3, name: title }).length;
        for (let i = 0; i < n; i += 1) pages.set(title, [...(pages.get(title) ?? []), s.id]);
      }
      cleanup();
    }
    for (const title of MOVED) expect(pages.get(title), title).toEqual(['debug']);
  });

  it('a door is its command: an ordinary click lands on its own route, a modified one is left to the browser', () => {
    reads();
    navigate('/settings/debug');
    render(<><SettingsDataProvider active><SettingsScreen /></SettingsDataProvider><CommandLayer openNewSession={vi.fn()} /></>);
    for (const d of DOORS) {
      const a = within(document.querySelector<HTMLElement>('[data-debug-doors]')!).getByRole('link', { name: new RegExp(`^${d.title}`) });
      let notPrevented = false;
      act(() => { notPrevented = fireEvent.click(a, { metaKey: true }); });
      expect(notPrevented, `${d.title}: a modified click left alone`).toBe(true);
      expect(location.pathname).toBe('/settings/debug');
      act(() => { fireEvent.click(a); });
      expect(location.pathname).toBe(d.href);
      act(() => navigate('/settings/debug'));
    }
  });
});

describe('T3: the index', () => {
  it('lists no Reader lab or Measure highlighting row; Kit stays the one door under the sections', async () => {
    reads();
    renderSettings(null);
    await settle();
    const hrefs = within(index()).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).not.toContain('/settings/reader-lab');
    expect(hrefs).not.toContain('/settings/measure-highlighting');
    expect([...index().querySelectorAll('a[data-diagnostic]')].map((a) => a.getAttribute('data-diagnostic'))).toEqual(['kit']);
    expect(hrefs[hrefs.length - 1]).toBe('/kit');
    expect(hrefs[hrefs.length - 2]).toBe('/settings/debug');
  });
});
