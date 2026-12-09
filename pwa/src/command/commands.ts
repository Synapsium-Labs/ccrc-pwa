// The base commands (D-5103): the screens, the sessions, the layout and the
// theme, and the shortcut sheet. W2 Task S2b adds "New session" (the fleet
// flows' own door, D-5468), "Go to Docs" (from the route table) and "Open the
// command palette" (D-5469: a door runs a command, so the search door needs
// one); S2d adds the session's (`SESSION_COMMANDS`, D-5466).
import { AUTO, SKINS, SYSTEM, THEMES } from '@ccrc/ui';
import type { FleetSession, RunSummary } from '../../../shared/api';
import { fleetTree } from '../fleet/fleetTree';
import { isRunClosed } from '../fleet/runWords';
import { readerLayoutHandle } from '../docs/readerLayoutHandle';
import { readerModeHandle } from '../docs/readerModeHandle';
import { chooseReaderLayout } from '../docs/reader/layoutPref';
import { READER_LAYOUTS_OFFERED } from '../docs/reader/offeredLayouts';
import { READER_MODE_KEY, READER_MODE_TEXT, readerLayoutCommandTitle } from '../docs/reader/readerModeWords';
import { matchRoute, placePath, ROUTES, sessionPath } from '../lib/routes';
import type { Command, CommandContext } from './registry';
import { sessionEntries } from './sessionEntries';
import { CHARACTER_CHOICES } from '../fleet/characterWords';

/** The `g` chord's second key per route. Archive and Docs have none: `a` is
 *  Accounts and `d` is unclaimed, and both are doors off the fleet rather
 *  than places visited every day. `g o` is the Overlord's place, and `g h`
 *  is "Go home" (not a route, so its keys are on its own entry below). */
const CHORDS: Readonly<Record<string, string>> = { overlord: 'o', fleet: 'f', inbox: 'i', runs: 'r', accounts: 'a', settings: 's' };

/** A "Go to" command offered only in some contexts: the Overlord's place only while the server advertises `overlord-v1`
 *  (plan question 9), so the palette offers no "Go to Overlord" without the word. `useShortcuts` binds a chord whatever its
 *  `when`, so the run asks the same question and does nothing where the command is not offered: `g o` without the word moves
 *  nothing (review 3319 A1), as the overview's `i` does with no card placed. */
const GO_TO_WHEN: Readonly<Record<string, (ctx: CommandContext) => boolean>> = {
  'go-overlord': (ctx) => ctx.overlordShown,
  // Settings › Overlord (home C): its "Go to" only under the word too, as its index row and its page.
  'go-settings-overlord': (ctx) => ctx.overlordShown,
};

/** A "Go to" command's search words beside its title. The Throne Room is The Overlord's place (the rebrand to Overlord,
 *  design §3), so the palette still finds it by the word people know it by. */
const GO_TO_TERMS: Readonly<Record<string, readonly string[]>> = {
  'go-overlord': ['Overlord'],
};

/** The top row whose page a path sits under (`/settings` for `/settings/updates`), or null. */
function parentOf(path: string): (typeof ROUTES)[number] | null {
  return ROUTES.find((p) => p.top && p.path !== null && p.path !== '/' && path.startsWith(`${p.path}/`)) ?? null;
}

/** The screens a "Go to" command opens: the route table's top rows (D-5466),
 *  each with its `g` chord's second key, then each page under one that has a
 *  path of its own, titled under its parent ("Go to Settings › Updates",
 *  D-5504). A row with no path (a session, the digest, `settings-section`)
 *  is never offered. `command-registry.test.ts` holds every path to a route
 *  `app.tsx` routes. */
export const GO_TO: readonly { id: string; title: string; path: string; chord?: string }[] = ROUTES.flatMap((r) => {
  if (r.path === null) return [];
  if (r.top) return [{ id: `go-${r.id}`, title: `Go to ${r.title}`, path: r.path, chord: CHORDS[r.id] }];
  const parent = parentOf(r.path);
  return parent === null ? [] : [{ id: `go-${r.id}`, title: `Go to ${parent.title} › ${r.title}`, path: r.path }];
});

/** The fleet in the order the fleet screen draws it: the fleet tree's
 *  (`fleetTree`, D-7182), its cards in `groupFleet`'s order (which sorts with
 *  `sortFleet`) and each card's rows in `nestFleet`'s, a run's bound worker
 *  under its owner. It calls the tree rather than re-composing it, so the
 *  palette's order and the cards cannot drift. The pending dispatch rows carry
 *  no session, so they are not stops. `]` and `[` walk this list, and "Open
 *  session…" lists it, so neither invents an order of its own. */
export function fleetOrder(
  sessions: readonly FleetSession[],
  runs: readonly RunSummary[],
): FleetSession[] {
  const active = runs.filter((r) => !isRunClosed(r));
  return fleetTree([...sessions], [], active).flatMap((g) =>
    g.rows.flatMap((row) => (row.kind === 'session' ? [row.session] : [])));
}

/** The session the path names, or null off a session screen. */
function currentId(path: string): string | null {
  const at = matchRoute(path);
  return at?.route.id === 'session' ? at.param : null;
}

/** Step through the fleet from the session in force, wrapping at either end.
 *  Off a session screen, `]` opens the first and `[` the last. */
export function stepSession(ctx: CommandContext, step: 1 | -1): void {
  const list = ctx.sessions;
  if (list.length === 0) return;
  const id = currentId(ctx.path);
  const at = id === null ? -1 : list.findIndex((s) => s.id === id);
  const next = at < 0
    ? (step > 0 ? 0 : list.length - 1)
    : (at + step + list.length) % list.length;
  ctx.navigate(sessionPath(list[next]!.id));
}

/** The session's commands (W2 Task S2d, D-5466): the session's acts (the ⋯ menu's items until desktop polish wave 232,
 *  now the overview card's rows, its Browser tools switch and the Session chips), plus the two doors that open a session
 *  flow (the terminal and the PR sheet). Each door is built with `commandDoor(id)`, so a door and the palette run one
 *  command. Offered only while a session screen's flows are mounted, and only where its door would be enabled: the gate
 *  is `SessionFlows`', asked through `offers`. `session-browser` is the switch's command: it turns the session's browser
 *  tools to the other word than the switch shows. */
export const SESSION_COMMANDS: readonly { id: string; title: string }[] = [
  { id: 'session-model', title: 'Change model' },
  { id: 'session-effort', title: 'Change effort' },
  { id: 'session-browser', title: 'Browser tools for this session: switch on or off' },
  { id: 'open-history', title: 'Show history' },
  { id: 'session-docs', title: "Open this session's docs" },
  { id: 'session-swap', title: 'Move to another account' },
  { id: 'session-renew', title: 'Renew now' },
  { id: 'session-archive', title: 'Archive this session' },
  { id: 'session-restore', title: 'Restore this session' },
  { id: 'open-terminal', title: 'Open the terminal' },
  { id: 'session-pr', title: 'Open the pull request' },
];

/** One command per reader layout (X2 P5.1, D-9180), the desk head's way to choose it, on every width: `Layout: <name>` for each of the
 *  layouts in their own order (`READER_LAYOUTS_OFFERED`, named by `readerLayoutCommandTitle`, the one list the Layout row's options read).
 *  Offered exactly where the Layout row would be drawn: the Docs screen's handle answers `readerLayoutRowDrawn` now, so no other
 *  screen and no reader mode lists them. Unlike `toggle-reader-mode` they ARE listed in the open palette, and they have no key. The
 *  run writes the per-device pref through the Layout row's own path (`chooseReaderLayout`), the layout already shown included, and
 *  asks the handle again as `toggle-reader-mode`'s run does (m-1): a run that reaches it where the row is not drawn (a list that went
 *  stale, reader mode entered meanwhile, another screen) does nothing. */
function readerLayoutCommands(): Command[] {
  const rowDrawn = (): boolean => readerLayoutHandle()?.layoutRowDrawn() === true;
  return READER_LAYOUTS_OFFERED.map((layout): Command => ({
    id: `reader-layout-${layout}`,
    title: readerLayoutCommandTitle(layout),
    group: 'Docs',
    when: rowDrawn,
    run: () => { if (rowDrawn()) chooseReaderLayout(layout); },
  }));
}

export function baseCommands(): Command[] {
  return [
    ...GO_TO.map((g): Command => ({
      id: g.id,
      title: g.title,
      group: 'Go to',
      keys: g.chord === undefined ? undefined : ['g', g.chord],
      terms: GO_TO_TERMS[g.id],
      when: GO_TO_WHEN[g.id],
      run: (ctx) => { if (GO_TO_WHEN[g.id]?.(ctx) !== false) ctx.navigate(g.path); },
    })),
    {
      // The wordmark's command (Overlord W1 home, Task 3): the place `homePlace` answers, the Overlord's or the Fleet's.
      id: 'go-home',
      title: 'Go home',
      group: 'Go to',
      keys: ['g', 'h'],
      run: (ctx) => ctx.navigate(placePath(ctx.home.place)),
    },
    {
      id: 'new-session',
      title: 'New session',
      group: 'Sessions',
      run: (ctx) => ctx.openNewSession(),
    },
    {
      id: 'open-session',
      title: 'Open session…',
      group: 'Sessions',
      when: (ctx) => ctx.sessions.length > 0,
      // The same entries the top search finds (D-6714), not search-only here: the page lists the whole fleet.
      run: (ctx) => ({ title: 'Open session', commands: sessionEntries(ctx.sessions, ctx.runs, 'page') }),
    },
    {
      id: 'next-session',
      title: 'Next session',
      group: 'Sessions',
      keys: [']'],
      run: (ctx) => stepSession(ctx, 1),
    },
    {
      id: 'prev-session',
      title: 'Previous session',
      group: 'Sessions',
      keys: ['['],
      run: (ctx) => stepSession(ctx, -1),
    },
    ...SESSION_COMMANDS.map((c): Command => ({
      id: c.id,
      title: c.title,
      group: 'Session',
      when: (ctx) => ctx.session !== null && ctx.session.offers(c.id),
      run: (ctx) => ctx.session?.run(c.id),
    })),
    {
      // Offered only while a session screen publishes its overview card's target (session overview card, plan wave B,
      // task B2; it replaces the inspector's T3e toggle, D-6385). A single key skips `when` (`useShortcuts`), so the run is
      // null-safe: `i` where no card is placed does nothing.
      id: 'toggle-overview',
      title: 'Show or hide the overview',
      group: 'Appearance',
      keys: ['i'],
      when: (ctx) => ctx.overview !== null,
      run: (ctx) => ctx.overview?.toggle(),
    },
    {
      id: 'switch-layout',
      title: 'Switch layout →',
      group: 'Appearance',
      run: () => ({
        title: 'Switch layout',
        // The picker's three (spec §7): Match this device, then the catalogue.
        commands: [
          { id: `layout-${AUTO}`, title: 'Match this device', group: 'Layout', run: (c) => c.setSkin(AUTO) },
          ...SKINS.map((s): Command => ({
            id: `layout-${s.id}`,
            title: s.preview ? `${s.label} (preview)` : s.label,
            group: 'Layout',
            run: (c) => c.setSkin(s.id),
          })),
        ],
      }),
    },
    {
      id: 'switch-theme',
      title: 'Switch theme…',
      group: 'Appearance',
      run: () => ({
        title: 'Switch theme',
        commands: [
          { id: `theme-${SYSTEM}`, title: 'Follow system', group: 'Theme', run: (c) => c.setTheme(SYSTEM) },
          ...THEMES.map((t): Command => ({
            id: `theme-${t.id}`,
            title: t.label,
            group: t.mode === 'light' ? 'Light' : 'Dark',
            run: (c) => c.setTheme(t.id),
          })),
        ],
      }),
    },
    {
      id: 'switch-character',
      title: 'Switch character…',
      group: 'Appearance',
      run: () => ({
        title: 'Switch character',
        commands: CHARACTER_CHOICES.map((ch): Command => ({
          id: `character-${ch.id}`, title: ch.label, group: 'Character', run: (c) => c.setCharacter(ch.id),
        })),
      }),
    },
    {
      // Offered by a door (the search door, the command field), never inside
      // the palette it would open: the palette is already open there.
      id: 'open-palette',
      title: 'Open the command palette',
      group: 'Help',
      when: (ctx) => !ctx.paletteOpen,
      run: (ctx) => ctx.openPalette(),
    },
    {
      id: 'show-shortcuts',
      title: 'Show shortcuts',
      group: 'Help',
      keys: ['?'],
      run: (ctx) => ctx.openShortcuts(),
    },
    {
      // The first-run steps' page (effortless install wave 10, spec §2.7), the console's help door to it: the Fleet draws the
      // panel until a session has run, and after that this is how a person gets back to it. Here, before reader mode's key
      // and the reader layouts, which keep their places at the end.
      id: 'open-setup',
      title: 'Set up this box',
      group: 'Help',
      run: (ctx) => ctx.navigate('/setup'),
    },
    {
      // Reader mode's key (X6 XR1.5, spec 2026-11-20 3.1 and 3.2), last, so every earlier command keeps its place. The
      // Docs screen sets a handle while it is mounted and this reads it at the moment of the act. A single key skips `when`
      // (`useShortcuts`), so the run checks for itself: `r` on any other screen, or on a Docs page that offers nothing and
      // is not on, does nothing. The `when` is false while the palette is open (the palette never lists it: choosing it
      // there would start reader mode while the palette's own layer is still leaving) and asks the same handle, so the
      // sheet lists `r` only where it acts. It asks `available()`, never `offered()`: the sheet is itself a dialog, and
      // `offered()` is false whenever one is mounted, so the row would vanish from the sheet at its next render. The act
      // keeps the full test (`run`).
      id: 'toggle-reader-mode',
      title: READER_MODE_TEXT.enter,
      group: 'Docs',
      keys: [READER_MODE_KEY],
      when: (ctx) => !ctx.paletteOpen && (readerModeHandle()?.available() === true || readerModeHandle()?.on() === true),
      run: () => {
        const handle = readerModeHandle();
        if (handle !== null && (handle.offered() || handle.on())) handle.toggle();
      },
    },
    ...readerLayoutCommands(),
  ];
}
