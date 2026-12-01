// The command layer (D-5103): the palette, the shortcut sheet and the global
// keys, mounted once. `app.tsx` mounts it above the skin frame (D-5467), so a
// skin switch never remounts it and an open palette keeps its query. It is
// also where every door's command runs (`door.ts`, D-5469).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  COMMAND_KEY, CommandPalette, KeyHint, RESET_LIST, Sheet, type CommandPaletteOption,
} from '@ccrc/ui';
import { useAuthLost } from '../lib/auth';
import { useLocation } from '../lib/router';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useFollowLink } from '../lib/useTabLink';
import { setSkin } from '../lib/skin';
import { setTheme } from '../lib/theme';
import { setCharacter } from '../lib/character';
import { focusShownLandmark } from '../skins/frame';
import { useFleetStore } from '../stores/fleet';
import { useHome, useOverlordShown } from '../stores/overlord';
import { useSessionCommandTarget } from '../session/SessionFlows';
import { useComposerKeys } from '../session/composerKeys';
import { useOverviewCommandTarget } from '../inspector/overviewTarget';
import { baseCommands, fleetOrder } from './commands';
import {
  available, COMMAND_FIELD_WORDS, rankCommands, SEARCH_EMPTY, type CommandContext, type CommandPage,
} from './registry';
import { DOOR_EVENT } from './door';
import { runEntries } from './runEntries';
import { sessionEntries } from './sessionEntries';
import { useShortcuts } from './useShortcuts';

/** How long a closing palette may hold focus before the layer restores it:
 *  forty ticks of 25 ms, a second, well past any exit animation. */
const RESTORE_TICK_MS = 25;
const RESTORE_TRIES = 40;

/** Is a command's answer a page to open, rather than nothing? */
function isPage(r: void | CommandPage): r is CommandPage {
  return typeof r === 'object' && r !== null;
}

/** The palette's chord, which the layer owns (`useShortcuts` binds it). The shortcut sheet lists it. The composer's key
 *  hints showed it too (W2 Task S7c) until desktop polish wave 205 removed them, so the layer is its one reader. */
const PALETTE_KEYS: readonly string[] = [COMMAND_KEY, 'K'];

/** The composer's own keys, which are no commands: the message box's Enter and Shift+Enter (`Composer`) and the session
 *  screen's Escape interrupt (`useEscapeInterrupt`). The sheet lists them, as rows of its own, under a fine pointer, at
 *  any width, from one source, the composer the page mounts (`composerKeys.ts`, desktop polish wave 210, review 4385 F4):
 *  Send and New line wherever a composer is mounted, the Overlord chat's too, where Enter sends as on a session; Stop the
 *  turn only where its page binds the Escape interrupt (`escapeInterrupt`), the session screen. The gate is the composer
 *  and the pointer only, not the session's state, so a dead, asleep or idle session, or one with an inline ask up (Enter
 *  held, Escape standing down), lists them too, and so does the Overlord chat before it is designated (its box disabled).
 *  On glass Enter is a newline and no Escape is bound, so none is listed. Escape stands down inside a text field, so its
 *  row says it acts outside the message box. The composer's key-hint strip named these keys until desktop polish wave 205
 *  took it away (the coordinator's ruling). */
const COMPOSER_KEYS: readonly { id: string; title: string; keys: readonly string[]; escape: boolean }[] = [
  { id: 'send', title: 'Send', keys: ['Enter'], escape: false },
  { id: 'newline', title: 'New line', keys: ['Shift', 'Enter'], escape: false },
  { id: 'stop', title: 'Stop the turn, outside the message box', keys: ['Esc'], escape: true },
];

/** What the layer needs from the shell: the fleet flows' New session door
 *  (`useFleetFlows().openNewSession`), handed down by `app.tsx`. */
export interface CommandLayerProps {
  openNewSession: () => void;
}

export function CommandLayer({ openNewSession }: CommandLayerProps): ReactNode {
  const { path } = useLocation();
  const sessions = useFleetStore((s) => s.sessions);
  const runs = useFleetStore((s) => s.runs);
  const blocked = useFleetStore((s) => s.blocked);
  const { lost } = useAuthLost();
  const enabled = !lost && !blocked;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<CommandPage | null>(null);
  const [sheet, setSheet] = useState(false);

  const close = (): void => {
    setOpen(false);
    setQuery('');
    setPage(null);
  };

  // FOCUS GOES BACK WHERE IT CAME FROM, never to <body> (spec §5.4, W2 Task
  // S2b, D-5679). The palette's close leaves focus on the body (measured in jsdom on
  // main: Escape from a palette opened in the composer left it there), so the
  // layer puts it back on what had it when the palette opened, or, when a
  // command took that away (a route change, a skin switch that replaced a
  // part), on the landmark that is on screen (`focusShownLandmark`): the main
  // one, or the fleet column's where the phone swap hides main.
  const opener = useRef<Element | null>(null);
  // NEVER BEHIND A COVER (D-5679). The login and block screens cover a
  // non-inert app: a restore while one is up would put the passphrase's
  // keystrokes into the composer behind it. Read at restore time, not closed
  // over, because the cover arrives in the same commit that closes the palette.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const openPalette = useCallback((): void => {
    if (!open) opener.current = document.activeElement;
    setOpen(true);
  }, [open]);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return undefined;
    }
    if (!wasOpen.current) return undefined;
    wasOpen.current = false;
    const back = opener.current;
    opener.current = null;
    // After the palette's own close has run its course, not inside this
    // commit: while its layer animates out (`data-state="closed"`, still
    // mounted) its focus trap would pull focus straight back, and it drops
    // focus on the body as it unmounts. Measured in Chromium at 1280: a
    // restore at 0 ms was undone that way. So wait for the closing layer to
    // go, a bounded number of short ticks.
    let tries = 0;
    let t = 0;
    const restore = (): void => {
      if (document.querySelector('[role="dialog"][data-state="closed"]') !== null && tries < RESTORE_TRIES) {
        tries += 1;
        t = window.setTimeout(restore, RESTORE_TICK_MS);
        return;
      }
      if (!enabledRef.current) return;
      const active = document.activeElement;
      if (active !== null && active !== document.body) return;
      if (back instanceof HTMLElement && back !== document.body && back.isConnected) back.focus({ preventScroll: true });
      // An opener still connected can refuse focus (the phone swap hides the
      // fleet column with display: none), and so can the main landmark (the
      // same swap hides it on a phone's fleet view, measured at 390 in T2a's
      // review): the landmark that is on screen, never the body.
      if (document.activeElement === null || document.activeElement === document.body) focusShownLandmark();
    };
    t = window.setTimeout(restore, 0);
    return () => window.clearTimeout(t);
  }, [open]);

  const ordered = useMemo(() => fleetOrder(sessions, runs), [sessions, runs]);
  // The open session's flows (W2 Task S2d): its commands are offered only while a session screen hosts them.
  const session = useSessionCommandTarget();
  // The overview card's fold and open (session overview card, wave B; it replaces the inspector rail's T3e flip, D-6385),
  // while a session screen places a card.
  const overview = useOverviewCommandTarget();
  // The composer the page mounts, and whether its page binds the Escape interrupt (`composerKeys.ts`): the one source of
  // the sheet's own key rows (`COMPOSER_KEYS`, desktop polish wave 210).
  const composer = useComposerKeys();
  // Where the composer's own keys act (`COMPOSER_KEYS`): a keyboard is likely.
  const finePointer = useMediaQuery('(pointer: fine)');
  // The home and the word (Overlord W1 home, Task 3): "Go home" and the wordmark read where the home is, and "Go to Overlord"
  // is offered only while the server advertises the word.
  const home = useHome();
  const overlordShown = useOverlordShown();
  const follow = useFollowLink();
  const ctx = useMemo<CommandContext>(() => ({
    path,
    sessions: ordered,
    runs,
    // A command's move follows the Docs tab rule (`useFollowLink`, desktop polish wave 174): at a desk "Go to Docs", a bar's
    // Docs door and "Open this session's docs" open a Docs tab of their own; every other move is in-app, as before.
    navigate: follow,
    setSkin,
    setTheme: (choice) => setTheme(choice),
    setCharacter,
    openShortcuts: () => setSheet(true),
    openNewSession,
    openPalette,
    paletteOpen: open,
    session,
    overview,
    home,
    overlordShown,
  }), [path, ordered, runs, follow, openNewSession, openPalette, open, session, overview, home, overlordShown]);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const commands = useMemo(() => baseCommands(), []);
  useShortcuts({ enabled, commands, context: () => ctxRef.current, onPalette: openPalette });

  // A door's click (D-5469): the same command, the same context, offered
  // under the same `when`. A command that answers a page opens the palette on
  // that page, as choosing it in the palette would.
  useEffect(() => {
    if (!enabled) return undefined;
    const onDoor = (e: Event): void => {
      const id = (e as CustomEvent<string>).detail;
      const c = available(commands, ctxRef.current).find((x) => x.id === id);
      if (c === undefined) return;
      const answer = c.run(ctxRef.current);
      if (isPage(answer)) {
        setPage(answer);
        setQuery('');
        setOpen(true);
      }
    };
    window.addEventListener(DOOR_EVENT, onDoor);
    return () => window.removeEventListener(DOOR_EVENT, onDoor);
  }, [enabled, commands]);

  // The login and block screens cover everything: nothing of this layer
  // stays open over them.
  useEffect(() => {
    if (enabled) return;
    close();
    setSheet(false);
  }, [enabled]);

  // The first level is the top search (D-6714): the commands offered here, then every session, search-only, so an
  // empty query lists the commands alone and a session ranks after every matching command.
  const list = useMemo(
    () => (page === null
      ? [...available(commands, ctx), ...sessionEntries(ctx.sessions, ctx.runs, 'top'), ...runEntries(query, ctx.runs)]
      : page.commands),
    [page, commands, ctx, query],
  );
  const ranked = useMemo(() => rankCommands(query, list), [query, list]);
  const options = useMemo<CommandPaletteOption[]>(
    () => ranked.map((c) => ({ id: c.id, title: c.title, group: c.group, keys: c.keys, label: c.label })),
    [ranked],
  );

  const run = (id: string): void => {
    const c = ranked.find((x) => x.id === id);
    if (c === undefined) return;
    const answer = c.run(ctxRef.current);
    if (isPage(answer)) {
      setPage(answer);
      setQuery('');
    } else {
      close();
    }
  };

  // The sheet lists the keys that act here: the registry's own keys on the
  // commands offered in this context, plus the one chord the layer itself
  // owns. `useShortcuts` binds every key everywhere, but a single key skips
  // `when` and its run does nothing where its command is not offered (the
  // overview's `i` with no card placed), so such a key is not listed. The
  // composer's own keys (`COMPOSER_KEYS`) have a gate of their own: the
  // composer the page mounts, under a fine pointer, not the session's state.
  const ownKeys = composer === null || !finePointer ? [] : COMPOSER_KEYS.filter((k) => !k.escape || composer.escapeInterrupt);
  const escListed = ownKeys.some((k) => k.escape);
  const rows: { id: string; title: string; keys: readonly string[] }[] = [
    { id: 'palette', title: 'Open the command palette', keys: PALETTE_KEYS },
    ...ownKeys.map(({ id, title, keys }) => ({ id, title, keys })),
    ...available(commands, ctx).flatMap((c) => (c.keys === undefined ? [] : [{ id: c.id, title: c.title, keys: c.keys }])),
  ];

  return (
    <>
      <CommandPalette
        open={open && enabled}
        onClose={close}
        query={query}
        onQueryChange={setQuery}
        options={options}
        onRun={run}
        onBack={page === null ? undefined : () => { setPage(null); setQuery(''); }}
        label={page === null ? 'Command palette' : page.title}
        // The first level is the top search (D-6714): it says the field's own words, and finds sessions and runs too. A page
        // keeps its own placeholder and the palette's default empty text.
        placeholder={page === null ? COMMAND_FIELD_WORDS : `${page.title}…`}
        empty={page === null ? SEARCH_EMPTY : undefined}
      />
      <Sheet open={sheet && enabled} onClose={() => setSheet(false)} title="Keyboard shortcuts">
        <ul className={RESET_LIST}>
          {rows.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center gap-3 border-b border-edge-subtle py-2">
              <span className="min-w-0 flex-1 font-ui text-base text-ink-primary">{c.title}</span>
              <KeyHint keys={c.keys} />
            </li>
          ))}
        </ul>
        <p className="mt-3 font-ui text-sm text-ink-secondary">
          {/* Beside the composer's own rows the footnote is true of each of them: Send and New line act in the message box
              (review A1, fix round 1) and Esc outside text fields, the interrupt's true rule (it stands down in any input,
              textarea or editable element, and while a dialog is open; desktop polish wave 210, review 4419 A1, while the
              row's title keeps "outside the message box", where an operator types), and the single keys it speaks of are
              the others, so "no Ctrl, Alt or ⌘ held" is never said of Esc, whose interrupt checks no modifier (review 4385
              A2). */}
          {ownKeys.length > 0 && `Send and New line act in the message box${escListed ? ', and Esc outside text fields' : ''}. `}
          Ctrl+K opens the palette too. {ownKeys.length > 0 ? 'Every other single key works' : 'The single keys work'} outside text
          fields, with no Ctrl, Alt or {COMMAND_KEY} held; an empty message box passes [, ] and ? on, and keeps the g chords as
          text.
          {/* D-5457: the empty-composer rule, useShortcuts.ts. */}
        </p>
      </Sheet>
    </>
  );
}
