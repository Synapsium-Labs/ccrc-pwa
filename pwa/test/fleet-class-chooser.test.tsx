// The fleet screen's class chooser (routing slice 5, Task 6): a control (a `<select>` until desktop polish wave 227, the
// design system's popover of radios since) beside the fleet head that re-fetches `GET /api/projects?class=<cls>` and
// seeds the same class into the `+`'s `route` body. Verified seams: `api.projects(cls?)`
// already appends `?class=` (slice 4); `api.workspaceAdd` takes an options object
// whose `route` this task adds (named workspaces S7 widened it with `name` and `wrapper`); `ProjectCard` already
// renders `no lane can serve <class>` for a `{kind:'none', class}` placement
// (D-2854) — this suite asserts against those exact rendered words, not a
// paraphrase.
//
// W2 desk polish, Task T2f (D-6371): Instrument's desk column loses its "Runs · n" row, and the chooser is this one component.
// MUTATION TABLE (plan Task T2f Step 3; RUN, each mutant on the working tree, this suite alone unless named, then restored from a saved copy):
//   `ListColumn` without `runsLine={false}` (the runs row kept at the desk)
//                                                       instrument-list.test.tsx: "status mode at the desk: no runs row and no class chooser" and
//                                                         "project mode at the desk: the chooser on the toggle's row" (`the runs line: expected <div class="fleet-runs-line">…(2)</div> to be null`).
//                                                         Green in this file, instrument-shell and fleet-screen.
//   `FleetColumn` passes `runsLine` without `|| !desktop`  instrument-list.test.tsx: "below 900 the runs row is as today" (`the runs line: expected null not to be null`).
//                                                         Green in this file, instrument-shell and fleet-screen.
//   the chooser copied into `FleetTable` (the inline Select instead of `<ClassChooser />`)
//                                                       "the chooser is one component: FleetScreen and FleetTable import ClassChooser and declare no class select of their own"
//                                                         (`skins/instrument/FleetTable.tsx renders ClassChooser: expected '// Instrument's fleet list (W2 Task …' to contain '<ClassChooser'`)
//   `FleetTable`'s chooser gate without `desk &&`       instrument-list.test.tsx: "below 900 the runs row is as today"
//                                                         (`class choosers in project mode: expected [ <select …(2)>…(6)</select>, …(1) ] to have a length of 1 but got 2`)
//   the chooser shown in status mode (`mode === 'project' &&` dropped)
//                                                       instrument-list.test.tsx: "status mode at the desk: no runs row and no class chooser" (`class choosers: … to have a length of +0 but got 1`)
//                                                         and "project mode at the desk: the chooser on the toggle's row" (`class choosers in status mode: … to have a length of +0 but got 1`)
// Fix round 1 (the toggle keeps the row's width):
//   the radiogroup's `flex-auto` removed ............... "the toggle's radiogroup grows to the row's width beside the chooser (T2f, D-6371)"
//                                                         (`the radiogroup no longer grows into the row: expected [ 'ins-toggle' ] to include 'flex-auto'`)
//   `flex-auto` replaced by `flex-1` ................... the same case (`the radiogroup no longer grows into the row: expected [ 'ins-toggle', 'flex-1' ] to include 'flex-auto'`;
//                                                         `flex-auto flex-1` together trips its `not.toContain('flex-1')` line)
// Final-review fix wave (the chooser as tall as the toggle's options):
//   `FleetTable` without `className="min-h-row"` (since wave 227 the `rowHeight` flag) on the chooser  "the toggle row's chooser is as tall as the toggle's options, not the tap floor's (T2f, D-6371)"
//                                                         (`FleetTable no longer passes min-h-row to the chooser: expected '// Instrument's fleet list (W2 Task …' to contain '<ClassChooser className="min-h-row" />'`);
//                                                         green in instrument-list, which cannot measure a height
// Desktop polish wave 227 (the select becomes the design system's control; spec 2026-12-01 §3.1, R2-A). RUN on a scratch
// clone, this suite alone; the rows are in the wave's note, docs/superpowers/programs/desktop-polish/visual-polish-round-2.md.
// The press on a choice no longer closing the panel, the trigger losing the choice's word from its name, and a second
// class control declared in FleetScreen or FleetTable each red a case here by name.
// The pins here are source reads: jsdom has no layout. This file catches the `flex-auto` rows and the `min-h-row` row by
// their classes, and the copied-chooser row by its source text (the `ClassChooser` import, `<ClassChooser`, and no
// `aria-label="Class"` of the file's own); the runs-row and gate rows live in instrument-list.test.tsx. What the classes DO is
// measured in a real Chrome by browser/fleet-toggle-row.browser.test.ts ("the row is one height in both modes, under a fine
// pointer / touch at 900 / 1280", and "the chooser wraps below the radiogroup at 150% and 200% text, under a fine pointer /
// touch at 1280"), which also kills the `flex-wrap`, `flex-1` and `min-h-row` mutants by their geometry.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buttonVariants } from '../../ui/src/primitives/button';
import { cn } from '../../ui/src/lib/cn';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { FleetScreen } from '../src/screens/FleetScreen';
import { renderFleet } from './fleetHost';
import { TEST_ROSTER } from './rosterFixture';
import type { FleetSession } from '../../shared/api';
import { fleetSession } from './fleetFixture';

beforeEach(() => {
  window.localStorage.clear();
  resetAcks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const MIN = 60_000;

const session = (over: Partial<FleetSession> = {}): FleetSession => (fleetSession({ id: 'claude:alpha', home: '/home/u', project: 'alpha', workdir: '/home/u/projects/alpha', statusUpdatedAt: Date.now() - 2 * MIN, limits: { five: 10, seven: 40 }, version: '2.1.0', ...over }));

/** Store whose ReconnectingSocket gets an inert fake — connect() is harmless. */
const makeStore = (): FleetStore =>
  createFleetStore({
    makeSocket: () =>
      ({
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        close(): void {},
      }) as unknown as WebSocket,
  });

const accountsRoute = (): Response =>
  new Response(JSON.stringify({ accounts: [], projected: null, roster: TEST_ROSTER }), {
    status: 200, headers: { 'content-type': 'application/json' },
  });

const seed = (store: FleetStore, patch: Partial<ReturnType<FleetStore['getState']>>): void => {
  act(() => {
    store.setState(patch);
  });
};

/** The chooser's trigger: a button named "Class: <the choice in force>" (desktop polish wave 227). */
const chooser = (): HTMLElement => screen.getByRole('button', { name: /^Class: / });

/** Open the chooser and press one of its choices, as a person does: a pointer press, then the click it makes (jsdom's
 *  `click` alone sends no `pointerdown`, and the press is what tells a pick from an arrow key's move). */
const choose = async (word: string): Promise<void> => {
  fireEvent.click(chooser());
  const radio = await screen.findByRole('radio', { name: word });
  fireEvent.pointerDown(radio);
  fireEvent.click(radio);
};

describe('the fleet screen class chooser (routing slice 5, Task 6)', () => {
  it('choosing Fable re-fetches with ?class=fable and renders the none-with-class row', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/api/accounts')) return accountsRoute();
      if (String(url).includes('/api/projects?class=fable')) {
        return new Response(JSON.stringify({
          roots: [], projects: [{
            name: 'alpha', workdir: '/home/u/projects/alpha',
            pool: { state: 'untagged' },
            placement: { kind: 'none', pool: null, class: 'fable' },
          }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).includes('/api/projects')) {
        return new Response(JSON.stringify({ roots: [], projects: [] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      sessions: [session()],
    });

    await waitFor(() => expect(urls.some((u) => u.includes('/api/projects'))).toBe(true));

    await choose('Fable');

    await waitFor(() => expect(urls.some((u) => u.includes('/api/projects?class=fable'))).toBe(true));
    // A press on a choice closes the panel, as a pick closes a select, and the trigger names the new choice.
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Fable' })).toBeNull());
    expect(chooser()).toHaveAccessibleName('Class: Fable');
    expect(await screen.findByRole('button', { name: /no lane can serve fable/ })).toBeInTheDocument();
  });

  it('tapping + while Fable is chosen posts route: { class: "fable" }', async () => {
    const add = vi.spyOn(api, 'workspaceAdd').mockResolvedValue({ named: false });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/api/accounts')) return accountsRoute();
      if (String(url).includes('/api/projects')) {
        return new Response(JSON.stringify({ roots: [], projects: [] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      sessions: [session()],
    });

    await choose('Fable');

    fireEvent.click(await screen.findByRole('button', { name: /New workspace on alpha/i }));
    // The tap opens the sheet; the sheet's own confirm is what creates (named workspaces S7).
    expect(add).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledWith('alpha', { route: { class: 'fable' } });
  });

  it('the unset chooser posts no route and fetches without the query', async () => {
    const add = vi.spyOn(api, 'workspaceAdd').mockResolvedValue({ named: false });
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/api/accounts')) return accountsRoute();
      if (String(url).includes('/api/projects')) {
        return new Response(JSON.stringify({ roots: [], projects: [] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      sessions: [session()],
    });
    await waitFor(() => expect(urls.some((u) => u.includes('/api/projects'))).toBe(true));

    // The chooser starts on "Automatic" (unset) — never touched here.
    expect(chooser()).toHaveAccessibleName('Class: Automatic');
    expect(urls.some((u) => u.includes('/api/projects?class='))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /New workspace on alpha/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    // No route and no name: the options object is empty, and `api.workspaceAdd` sends no body for it.
    expect(add).toHaveBeenCalledWith('alpha', {});
  });

  it('choosing Default fetches with ?class=default and posts route: { class: "default" }', async () => {
    const add = vi.spyOn(api, 'workspaceAdd').mockResolvedValue({ named: false });
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/api/accounts')) return accountsRoute();
      if (String(url).includes('/api/projects')) {
        return new Response(JSON.stringify({ roots: [], projects: [] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, {
      conn: 'open',
      pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      sessions: [session()],
    });
    await waitFor(() => expect(urls.some((u) => u.includes('/api/projects'))).toBe(true));

    await choose('Default');
    await waitFor(() => expect(urls.some((u) => u.includes('/api/projects?class=default'))).toBe(true));

    fireEvent.click(await screen.findByRole('button', { name: /New workspace on alpha/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add workspace' }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledWith('alpha', { route: { class: 'default' } });
  });

  it('offers the four classes in capability order, plus Automatic and Default', async () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', sessions: [session()] });

    fireEvent.click(chooser());
    // The set is named "Class", as the select was, and holds the same six choices in the same order and words.
    const group = await screen.findByRole('group', { name: 'Class' });
    const radios = Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    expect(radios.map((r) => r.value)).toEqual(['', 'default', 'fable', 'opus', 'sonnet', 'haiku']);
    expect(radios.map((r) => r.closest('label')?.textContent)).toEqual(['Automatic', 'Default', 'Fable', 'Opus', 'Sonnet', 'Haiku']);
    // The one in force is checked: nothing chose a class, so it is "Automatic".
    expect(radios.map((r) => r.checked)).toEqual([true, false, false, false, false, false]);
    // The unset choice's word and its title (T3a, D-6331): "Coordinator row" is the registry's name for it. The trigger
    // carries the same title while that choice is in force.
    expect(radios[0]!.closest('label')!.querySelector('[title]')).toHaveAttribute('title', 'The routing matrix picks the class');
    expect(chooser()).toHaveAttribute('title', 'The routing matrix picks the class');
    expect(radios.map((r) => r.closest('label')?.textContent)).not.toContain('Coordinator row');
  });

  it('renders outside the fleet head, on the runs line below a desk', () => {
    // Below 900 (jsdom answers no media query, so this is the phone) the runs line holds it; at a desk it opens the bucket
    // counts' line instead (desktop polish wave 227: refined-shell, instrument-shell and the sidebar-polish browser file).
    // Where this control LIVES is a layout fact with a measured cause, not a
    // cosmetic one: `.fleet-head-right`'s four other items need 244px of
    // min-content and the group has 294px at 390px, while this select is
    // sized to its widest option, then "Coordinator row" (now "Automatic"), at 167px. While it sat
    // in the head the fleet screen overflowed the viewport by 225px at 390px
    // and 219px at 700px — measured in Chromium against this component's own
    // rendered markup. Nothing about its BEHAVIOUR is different out here,
    // which is why the rest of this suite is untouched; the assertions below
    // exist so a future tidy-up cannot quietly put it back. It shares the
    // runs line rather than holding a band of its own, which read as an
    // orphan; the runs door is the partner because it always renders, while
    // HotFilesStrip renders nothing with no live claim.
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('/api/accounts')) return accountsRoute();
      if (String(url).includes('/api/projects')) {
        return new Response(JSON.stringify({ roots: [], projects: [] }),
          { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    seed(store, { conn: 'open', pools: { listed: true, byProject: {}, enforcement: 'enforced' },
      sessions: [session()] });

    const trigger = chooser();
    expect(trigger.closest('.fleet-head'), 'the class chooser is back inside the fleet head')
      .toBeNull();
    const line = trigger.closest('.fleet-runs-line');
    expect(line, 'the class chooser left the runs line').not.toBeNull();
    // The partner is there too — a line holding only the chooser is the
    // orphan row this replaced.
    expect(line!.querySelector('.fleet-runs-row'),
      'the runs door left the line, so the chooser is orphaned again').not.toBeNull();
    // The head itself is still there and still carries the items that DO fit,
    // so this is not passing merely because the header stopped rendering.
    expect(document.querySelector('.fleet-head .fleet-head-right')).not.toBeNull();
  });
});

describe('the class chooser is one component (T2f, D-6371)', () => {
  const src = path.join(import.meta.dirname, '..', 'src');
  const read = (...p: string[]): string => readFileSync(path.join(src, ...p), 'utf8');

  /** Every .ts/.tsx under src, as paths relative to it with `/` separators. */
  const sources = (dir = ''): string[] =>
    readdirSync(path.join(src, dir), { withFileTypes: true }).flatMap((e) => {
      const rel = dir === '' ? e.name : `${dir}/${e.name}`;
      if (e.isDirectory()) return sources(rel);
      return /\.tsx?$/.test(e.name) ? [rel] : [];
    });

  it('the chooser is one component: FleetScreen and FleetTable import ClassChooser and declare no class select of their own', () => {
    const chooser = read('fleet', 'ClassChooser.tsx');
    // Non-vacuity: the component holds the one control (its trigger's name and its set's legend), so the absences below
    // are read against a file that has them.
    expect(chooser.split('aria-label={`Class: ${word}`}').length - 1, 'ClassChooser.tsx names the class trigger once').toBe(1);
    expect(chooser.split('legend="Class"').length - 1, 'ClassChooser.tsx holds the class set once').toBe(1);

    const homes: readonly [string, string, string][] = [
      ['screens/FleetScreen.tsx', read('screens', 'FleetScreen.tsx'), "from '../fleet/ClassChooser'"],
      ['skins/instrument/FleetTable.tsx', read('skins', 'instrument', 'FleetTable.tsx'), "from '../../fleet/ClassChooser'"],
    ];
    for (const [name, text, importLine] of homes) {
      expect(text, `${name} imports ClassChooser`).toContain(importLine);
      expect(text, `${name} renders ClassChooser`).toContain('<ClassChooser');
      expect(text, `${name} declares a class select of its own`).not.toContain('aria-label="Class"');
      expect(text, `${name} declares a class control of its own`).not.toMatch(/aria-label=\{`Class: |legend="Class"/);
      expect(text, `${name} reads chooseClass itself`).not.toContain('chooseClass');
      expect(text, `${name} reads classFilter itself`).not.toContain('classFilter');
    }

    // The one caller of `chooseClass(` in the tree is the component; its definition is `useProjectRows`'s own.
    const callers = sources().filter((f) => read(...f.split('/')).includes('chooseClass(')).sort();
    expect(callers).toEqual(['fleet/ClassChooser.tsx']);
  });

  it("the toggle's radiogroup grows to the row's width beside the chooser (T2f, D-6371)", () => {
    const table = read('skins', 'instrument', 'FleetTable.tsx');
    // A source pin: the width itself is measured in a real browser, jsdom has no layout.
    const group = table.match(/<div\s+role="radiogroup"[^>]*?className="([^"]*)"/);
    expect(group, 'the toggle radiogroup is not where this read looks').not.toBeNull();
    const classes = group![1]!.split(/\s+/);
    expect(classes, 'the radiogroup lost its class').toContain('ins-toggle');
    expect(classes, 'the radiogroup no longer grows into the row').toContain('flex-auto');
    // `flex-1` has a 0% basis, so a `flex-wrap` row never wraps and the chooser overlaps the toggle at large text sizes:
    // the basis must stay auto, so that the row wraps the chooser instead.
    expect(classes, "a 0% basis (`flex-1`) lets the chooser overlap the toggle: the basis must stay auto, so the row wraps").not.toContain('flex-1');
  });

  it("the toggle row's chooser is as tall as the toggle's options, not the tap floor's (T2f, D-6371)", () => {
    // `min-h-row` REPLACES the trigger button's `min-h-tap` (ui's `cn` declares `row` a spacing key), so the row is as tall
    // in project mode as in status mode. Under a coarse pointer `--row-h` is 44, so the tap floor still holds there.
    const merged = cn(buttonVariants({ variant: 'quiet', size: 'fit' }), 'class-chooser flex-none max-w-full gap-1 min-h-row').split(/\s+/);
    expect(merged, 'min-h-row did not reach the DOM').toContain('min-h-row');
    expect(merged, 'min-h-tap survived beside min-h-row').not.toContain('min-h-tap');
    // The other half: Instrument's desk asks for it (the bucket counts' line it opens since desktop polish wave 227), and
    // the component wears it then. A flag, not a className, since wave 227: two literal class strings, which the
    // line-height scan reads. The fleet screen's own line never asks: there `--row-h` is a list row's 52 (tokens.css), so
    // its trigger keeps the tap floor, as tall as the select it replaced.
    expect(read('skins', 'instrument', 'FleetTable.tsx'), 'FleetTable no longer asks for the row height').toContain('<ClassChooser rowHeight />');
    expect(read('screens', 'FleetScreen.tsx'), 'FleetScreen asks for a 52 px trigger').not.toContain('<ClassChooser rowHeight');
    expect(read('fleet', 'ClassChooser.tsx'), 'ClassChooser no longer wears min-h-row for the flag')
      .toContain("rowHeight ? 'class-chooser flex-none max-w-full gap-1 min-h-row' : 'class-chooser flex-none max-w-full gap-1'");
  });
});
