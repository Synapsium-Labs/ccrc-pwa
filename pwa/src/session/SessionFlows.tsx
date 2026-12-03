// The session's flows, lifted above its chrome (W2 Task S2d, D-5466): the ⋯ menu and the PR sheet.
//
// `SessionHeader` used to hold both as its own state and render both sheets. In the two skins the session's chrome
// is a skin's part, so a switch replaces it (spec §5.4: an open ⋯ menu or PR sheet must survive), and a skin whose
// chrome is not `SessionHeader` would have no owner for them unless it copied them. So `SessionScreen` hosts this
// component at one fixed position, and a part opens a sheet through `useSessionFlows()`. It is S2a's lift
// (`FleetFlows`), for the session. Every sheet is a portalled layer, so where this mounts moves no pixel.
//
// THE MENU'S ITEMS ARE REGISTRY COMMANDS (§The door table). Each item is built with `commandDoor(id)`, so the menu,
// the palette and any later door run one command through the one `CommandLayer`. The layer reaches this session
// through the target this host publishes (`useSessionCommandTarget`), which answers whether an item is offered with
// the menu's own gate (`sessionMenu`, the substrate fault included), so the palette can never offer what the menu
// shows disabled.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FleetSession } from '../../../shared/api';
import { LIST_ROW, ListRow, Sheet, cn, toast } from '@overlord/ui';
import { api } from '../lib/api';
import { RENEW_NOW_RECORDED_TEXT, RENEW_NOW_SHADOW_TEXT, renewNowText } from '../lib/refusalWords';
import { commandDoor } from '../command/door';
import { createTargetSlot } from '../command/targetSlot';
import type { SessionCommandTarget } from '../command/registry';
import { useFollowLink, useTabLink } from '../lib/useTabLink';
import { PrSheet } from './PrSheet';
import { hasPrCap } from './prCap';
import { sessionMenu, type SessionMenuEntry } from './sessionMenu';

/** What the session screen does for each flow the menu or a door opens. */
export interface SessionActions {
  changeModel: () => void;
  changeEffort: () => void;
  /** D-8121: the session's Browser tools sheet. */
  openBrowser: () => void;
  openHistory: () => void;
  moveAccount: () => void;
  archive: () => void;
  restore: () => void;
  openTerminal: () => void;
  /** `PrSheet`'s merged phase "Clean up…" hands off here. */
  reapWorkspace: () => void;
}

/** How a part opens one of the flows. */
export interface SessionFlowDoors {
  openMenu: () => void;
  openPr: () => void;
}

/** One row of the session menu: a label, and — for the ones that answer a slash command — the command itself,
 *  dimmed, read by nobody. Built with `commandDoor`, never a handler of its own, except the Docs item, a link
 *  (`DocsMenuItem`).
 *
 *  `aria-hidden` on the hint is deliberate and was already: the label is the accessible name, and "/model" read
 *  aloud after it is noise. */
function MenuItem({ entry, hint }: { entry: SessionMenuEntry; hint?: ReactNode }): ReactNode {
  if (entry.docs !== undefined) return <DocsMenuItem entry={entry} docs={entry.docs} hint={hint} />;
  return (
    <ListRow
      className={cn('menu-item', entry.danger === true && 'menu-item--danger')}
      disabled={!entry.enabled}
      title={entry.title}
      {...commandDoor(entry.id)}
    >
      <span className="menu-label">{entry.label}</span>
      {hint !== undefined && <span className="menu-hint" aria-hidden="true">{hint}</span>}
    </ListRow>
  );
}

/** The Docs item (docs design 4.8): a link, not a button, so it is an anchor wearing the row, at the session's Docs address,
 *  with an in-app link's props (`useTabLink`, desktop polish wave 174), so the browser's middle click, copy link and context
 *  menu work on it. A plain click runs its registry command, `session-docs`, as every item of this menu does (the palette runs
 *  the same one): the menu closes and `useFollowLink` opens the session's Docs drawer at the Docs address (the session drawer,
 *  build wave 3), at every width; with no session screen above, it moves this tab. A modified or middle click is the
 *  browser's. */
function DocsMenuItem({ entry, docs, hint }: {
  entry: SessionMenuEntry; docs: NonNullable<SessionMenuEntry['docs']>; hint?: ReactNode;
}): ReactNode {
  const props = useTabLink()(docs.href);
  const door = commandDoor(entry.id);
  return (
    <a
      {...props}
      className={cn(LIST_ROW, 'menu-item', 'docs-menu-item')}
      title={entry.title}
      data-command={door['data-command']}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        door.onClick();
      }}
    >
      <span className="menu-label">{entry.label}</span>
      {hint !== undefined && <span className="menu-hint" aria-hidden="true">{hint}</span>}
    </a>
  );
}

/** The hint beside an item. A NODE, not a string, and `server/test/no-routing-keystroke-from-server.test.ts` is why:
 *  two of these hints ARE the slash commands, and that census refuses a quote immediately before `/effort` or
 *  `/model` anywhere under `pwa/src` — the record is the arbiter and ccd is the one typer, so a routing keystroke
 *  must not exist as a string literal in this app even as a label. They are JSX text here, as they always were. */
function hintOf(entry: SessionMenuEntry): ReactNode {
  switch (entry.id) {
    case 'session-model': return <>/model</>;
    case 'session-effort': return <>/effort</>;
    case 'open-history': return 'journal';
    case 'session-docs': return entry.docs?.branch ?? 'default';
    default: return undefined;
  }
}

const SessionFlowsContext = createContext<SessionFlowDoors | null>(null);

/** How a part opens the ⋯ menu or the PR sheet. THROWS outside its host, as `useFleetChrome()` does: a part that
 *  forgot the host would otherwise render a ⋯ that opens nothing, and say nothing. */
export function useSessionFlows(): SessionFlowDoors {
  const doors = useContext(SessionFlowsContext);
  if (doors === null) throw new Error('useSessionFlows() outside SessionFlows: the session screen hosts it');
  return doors;
}

// THE TARGET THE COMMAND LAYER READS. The layer is mounted above the frame (D-5467) and this host inside the ladder,
// so the host publishes its target in the shared slot (`command/targetSlot.ts`) while it is mounted, and the layer
// subscribes. One slot: one session screen is mounted at a time; a host clears it on unmount only if it is still the
// one published.
const slot = createTargetSlot<SessionCommandTarget>();

/** The open session's command target, or null off a session screen (`CommandLayer`'s `ctx.session`). */
export function useSessionCommandTarget(): SessionCommandTarget | null {
  return slot.useValue();
}

export interface SessionFlowsProps {
  session: FleetSession | null;
  /** The menu sheet's title: the project, or the deep link's fallback before the first frame. */
  title: string;
  actions: SessionActions;
  children?: ReactNode;
}

/** Where the PR sheet was opened from, read as it opens: the door, the card section holding it and the card. */
interface PrOpener { readonly door: HTMLElement; readonly section: HTMLElement | null; readonly card: HTMLElement | null }

function prOpenerNow(): PrOpener | null {
  const door = document.activeElement;
  if (!(door instanceof HTMLElement) || door === document.body) return null;
  return { door, section: door.closest<HTMLElement>('[data-section]'), card: door.closest<HTMLElement>('#overview') };
}

/** CARRY G1 (desktop polish wave 231, the header wave's review): the sheet gives the focus back to its opener, but the card's
 *  Check or Retry door is swapped out when the fleet row changes under the open sheet (the PR is read), and the focus then
 *  fell to the body. On a close that left it there, it goes to the PR door the opener's section holds now (the PR cap, or
 *  the row's new door), else to that section's heading, else to the overview card; an opener still on the page took it back
 *  already, and a focus anywhere else is the reader's, so neither is moved. */
function prReturnTarget(from: PrOpener): HTMLElement | null {
  const section = from.section?.isConnected === true ? from.section : null;
  const door = section?.querySelector<HTMLElement>('[data-command="session-pr"]:not(:disabled)') ?? null;
  if (door !== null) return door;
  const heading = section?.querySelector<HTMLElement>('.insp-fold') ?? null;
  if (heading !== null) return heading;
  const card = from.card?.isConnected === true ? from.card : null;
  if (card !== null && !card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
  return card;
}

export function SessionFlows({ session, title, actions, children }: SessionFlowsProps): ReactNode {
  const [menuOpen, setMenuOpen] = useState(false);
  const [prOpen, setPrOpenState] = useState(false);
  // Carry G1: the opener, read where the sheet opens (a door's tap, the palette's run), kept until the close is placed.
  const prFrom = useRef<PrOpener | null>(null);
  const [setPrOpen] = useState(() => (open: boolean): void => {
    if (open) prFrom.current = prOpenerNow();
    setPrOpenState(open);
  });
  const entries = sessionMenu(session);

  // Read at run time, never closed over: the layer may run a command a render after this host last published.
  const follow = useFollowLink();
  const latest = useRef({ entries, actions, session, follow });
  latest.current = { entries, actions, session, follow };

  const [doors] = useState<SessionFlowDoors>(() => ({
    openMenu: () => setMenuOpen(true),
    openPr: () => setPrOpen(true),
  }));

  const [mine] = useState<SessionCommandTarget>(() => {
    const offers = (id: string): boolean => {
      const { entries: now, session: s } = latest.current;
      if (id === 'open-terminal') return true;
      if (id === 'session-pr') return hasPrCap(s);
      return now.some((e) => e.id === id && e.enabled);
    };
    return { offers, run: (id) => {
      // THE GATE IS ASKED AGAIN HERE, at the moment it runs: a palette list ranked a frame before a substrate fault
      // arrived must not reach a swap (whose sheet has no gate of its own) through a stale row.
      if (!offers(id)) return;
      const { entries: now, actions: act, follow: go } = latest.current;
      // Menu taps close the sheet first so the follow-up surface (swap sheet, archive sheet, arriving model dialog)
      // never fights it for the bottom edge.
      setMenuOpen(false);
      switch (id) {
        case 'session-model': act.changeModel(); break;
        case 'session-effort': act.changeEffort(); break;
        case 'session-browser': act.openBrowser(); break;
        case 'open-history': act.openHistory(); break;
        case 'session-docs': {
          const href = now.find((e) => e.id === 'session-docs')?.docs?.href;
          // The palette's "Open this session's docs" (the menu's own item is a link, `DocsMenuItem`): the session's Docs drawer
          // opens there (`useFollowLink` asks the opener the session screen provides).
          if (href !== undefined) go(href);
          break;
        }
        case 'session-swap': act.moveAccount(); break;
        // No confirm: the act only queues one request, which the server refuses while one waits (`renew-pending`).
        case 'session-renew': {
          const target = latest.current.session;
          if (target !== null) {
            api.renewNow(target.id).then(
              // A press while continuity is shadow is recorded and renews nothing (review 2312 F1): the toast says so.
              (r) => toast(r !== 'unreadable' && r.shadow === true ? RENEW_NOW_SHADOW_TEXT : RENEW_NOW_RECORDED_TEXT),
              (err: unknown) => toast(renewNowText(err), 'error'),
            );
          }
          break;
        }
        case 'session-archive': act.archive(); break;
        case 'session-restore': act.restore(); break;
        case 'open-terminal': act.openTerminal(); break;
        case 'session-pr': setPrOpen(true); break;
        default: break;
      }
    } };
  });

  useLayoutEffect(() => {
    slot.publish(mine);
    return () => slot.clear(mine);
  }, [mine]);

  // Carry G1: placed after the sheet's own give-back, which is its effect's cleanup and so runs before this effect.
  useEffect(() => {
    if (prOpen) return;
    const from = prFrom.current;
    prFrom.current = null;
    if (from === null || from.door.isConnected) return;
    // Unplaced: the body, or the closing sheet's own panel, which kept the focus the gone opener could not take and leaves
    // the page with it.
    const active = document.activeElement;
    const unplaced = active === null || active === document.body || active.closest('[role="dialog"][data-state="closed"]') !== null;
    if (unplaced) prReturnTarget(from)?.focus({ preventScroll: true });
  }, [prOpen]);

  return (
    <SessionFlowsContext.Provider value={doors}>
      {children}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} eyebrow="session" title={title}>
        <div className="menu">
          {entries.map((e) => <MenuItem key={e.id} entry={e} hint={hintOf(e)} />)}
        </div>
      </Sheet>
      <PrSheet
        session={session}
        open={prOpen}
        onClose={() => setPrOpen(false)}
        onReap={() => { setPrOpen(false); actions.reapWorkspace(); }}
      />
    </SessionFlowsContext.Provider>
  );
}
