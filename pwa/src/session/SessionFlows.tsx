// The session's flows, lifted above its chrome (W2 Task S2d, D-5466): the PR sheet, the Browser tools write, and the
// command target every door of the session runs through.
//
// `SessionHeader` used to hold its flows as its own state and render their sheets. In the two skins the session's chrome
// is a skin's part, so a switch replaces it (spec §5.4: an open sheet must survive), and a skin whose chrome is not
// `SessionHeader` would have no owner for them unless it copied them. So `SessionScreen` hosts this component at one fixed
// position, and a part reaches a flow through `useSessionFlows()`. It is S2a's lift (`FleetFlows`), for the session. Every
// sheet is a portalled layer, so where this mounts moves no pixel.
//
// THE ⋯ MENU IS GONE (desktop polish wave 232, spec 2026-11-29 §2.8). Its sheet lived here until then; every act it held has
// a home of its own now (`SESSION_ACT_HOMES`): the Session section's model and effort chips, the Overview section's Docs and
// History doors, its Browser tools switch and its closing rows (Move to another account, Renew now, Archive or Restore), and
// the header's Terminal door.
//
// THE ACTS ARE REGISTRY COMMANDS (§The door table). Each door is built with `commandDoor(id)`, so a door, the palette and
// any later door run one command through the one `CommandLayer`. The layer reaches this session through the target this
// host publishes (`useSessionCommandTarget`), which answers whether an act is offered with its one gate (`sessionMenu`, the
// substrate fault included), so the palette can never offer what a door shows disabled.
//
// THE BROWSER TOOLS WRITE (D-8121; a switch since wave 232): `session-browser` writes the session's `browser` routing field
// to the other word than the switch shows (`browserSwitchWrite`), `api.route` (`ccd route --set browser=…`), read at the
// session's NEXT start: nothing is typed into the pane. The box default it follows is read off the shell's one updates poll
// (`useChromeUpdatesIfMounted`), never a request of its own. While a write is in flight a second does nothing; a box whose
// ccd does not take the field answers 501, said in words in a toast and under the switch until a write lands. The route door
// answers without a fleet frame, so a landed write's word is held (`BrowserHold`): the switch, its note and its queued mark
// are drawn from it (`browserHeldView`), and a tap works from it, until the record carries a word other than the one it
// carried as the write landed (desktop polish wave 240, review 5188 B3): no poll and no request of its own.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FleetSession } from '../../../shared/api';
import { toast } from '@overlord/ui';
import { ApiError, api, failedTo } from '../lib/api';
import { RENEW_NOW_RECORDED_TEXT, RENEW_NOW_SHADOW_TEXT, renewNowText } from '../lib/refusalWords';
import { createTargetSlot } from '../command/targetSlot';
import type { SessionCommandTarget } from '../command/registry';
import { useFollowLink } from '../lib/useTabLink';
import { useChromeUpdatesIfMounted } from '../fleet/FleetChrome';
import {
  BROWSER_SWITCH_TEXT, browserBoxOf, browserHeldView, browserHoldOf, browserHoldStands, browserMcpView, browserSwitchWrite,
  type BrowserHold, type BrowserWord,
} from '../fleet/browserMcpWords';
import { PrSheet } from './PrSheet';
import { hasPrCap } from './prCap';
import { openerNow, placeAfterClose, type Opener } from './openerReturn';
import { sessionMenu } from './sessionMenu';

/** What the session screen does for each flow a door opens. */
export interface SessionActions {
  changeModel: () => void;
  changeEffort: () => void;
  openHistory: () => void;
  moveAccount: () => void;
  archive: () => void;
  restore: () => void;
  openTerminal: () => void;
  /** `PrSheet`'s merged phase "Clean up…" hands off here. */
  reapWorkspace: () => void;
}

/** The Browser tools write's state, for the switch: the word in flight, whether the box refused the field (501), and the
 *  word a landed write set while the record does not show it yet (`BrowserHold`; desktop polish wave 240, review 5188 B3). */
export interface BrowserWrite {
  readonly saving: BrowserWord | null;
  readonly unsupported: boolean;
  readonly hold: BrowserHold | null;
}

/** What a part reads of the flows: the PR sheet's opener, and the Browser tools write's state. */
export interface SessionFlowDoors {
  openPr: () => void;
  browser: BrowserWrite;
}

const SessionFlowsContext = createContext<SessionFlowDoors | null>(null);

/** How a part reaches the flows. THROWS outside its host, as `useFleetChrome()` does: a part that forgot the host would
 *  otherwise render a door that opens nothing, and say nothing. */
export function useSessionFlows(): SessionFlowDoors {
  const doors = useContext(SessionFlowsContext);
  if (doors === null) throw new Error('useSessionFlows() outside SessionFlows: the session screen hosts it');
  return doors;
}

/** The flows for a part a suite may mount with no session screen above it (the overview card's sections): null there, which
 *  the Browser tools switch reads as no write in flight. */
export function useSessionFlowsIfMounted(): SessionFlowDoors | null {
  return useContext(SessionFlowsContext);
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
  actions: SessionActions;
  children?: ReactNode;
}

/** The commands whose doors the PR sheet's opener may be. The card drew one (the PR section's cap or its Check or Retry row)
 *  until desktop polish wave 232; the command palette is the sheet's one door now, so no card section holds one, and the
 *  close falls back as `placeAfterClose` says. Kept so a door drawn again is returned to, not passed over. */
const PR_DOORS = ['session-pr'] as const;

export function SessionFlows({ session, actions, children }: SessionFlowsProps): ReactNode {
  const [prOpen, setPrOpenState] = useState(false);
  // Carry G1: the opener, read where the sheet opens (a door's tap, the palette's run), kept until the close is placed.
  const prFrom = useRef<Opener | null>(null);
  const [setPrOpen] = useState(() => (open: boolean): void => {
    if (open) prFrom.current = openerNow();
    setPrOpenState(open);
  });
  const entries = sessionMenu(session);

  const [written, setBrowser] = useState<BrowserWrite>({ saving: null, unsupported: false, hold: null });
  // A write in flight, read by the run synchronously: two taps in one frame must not send two writes.
  const writing = useRef(false);
  const updates = useChromeUpdatesIfMounted();
  const boxDefault = updates?.view == null ? null : browserBoxOf(updates.view.nodes).default;
  // A landed write's word stands until the record carries a word other than the one it read as the write landed.
  const record = session === null ? null : browserMcpView(session, boxDefault);
  const hold = written.hold !== null && record !== null && browserHoldStands(written.hold, record) ? written.hold : null;
  const browser = useMemo<BrowserWrite>(() => ({ ...written, hold }), [written, hold]);
  // Once the record has shown a change the hold is dropped, so a later frame carrying the old word again cannot revive it.
  useEffect(() => {
    if (written.hold !== null && hold === null) setBrowser((b) => ({ ...b, hold: null }));
  }, [written.hold, hold]);

  // Read at run time, never closed over: the layer may run a command a render after this host last published.
  const follow = useFollowLink();
  const latest = useRef({ entries, actions, session, follow, boxDefault, hold });
  latest.current = { entries, actions, session, follow, boxDefault, hold };

  const [mine] = useState<SessionCommandTarget>(() => {
    const offers = (id: string): boolean => {
      const { entries: now, session: s } = latest.current;
      if (id === 'open-terminal') return true;
      if (id === 'session-pr') return hasPrCap(s);
      return now.some((e) => e.id === id && e.enabled);
    };
    const writeBrowser = async (target: FleetSession, word: BrowserWord): Promise<void> => {
      writing.current = true;
      setBrowser((b) => ({ ...b, saving: word }));
      try {
        await api.route(target.id, 'browser', word);
        // The record as the write lands: the switch draws `word` over it until the next frame shows a change.
        const { session: now, boxDefault: dflt } = latest.current;
        setBrowser({ saving: null, unsupported: false, hold: browserHoldOf(now === null ? null : browserMcpView(now, dflt), word) });
        toast(BROWSER_SWITCH_TEXT.saved[word]);
      } catch (err) {
        const unsupported = err instanceof ApiError && err.status === 501;
        setBrowser((b) => ({ saving: null, unsupported: unsupported || b.unsupported, hold: b.hold }));
        toast(unsupported ? BROWSER_SWITCH_TEXT.unsupported : failedTo('save that', err), 'error');
      } finally {
        writing.current = false;
      }
    };
    return { offers, run: (id) => {
      // THE GATE IS ASKED AGAIN HERE, at the moment it runs: a palette list ranked a frame before a substrate fault
      // arrived must not reach a swap (whose sheet has no gate of its own) through a stale row.
      if (!offers(id)) return;
      const { entries: now, actions: act, follow: go } = latest.current;
      switch (id) {
        case 'session-model': act.changeModel(); break;
        case 'session-effort': act.changeEffort(); break;
        case 'session-browser': {
          const { session: target, boxDefault: dflt, hold: held } = latest.current;
          // One write at a time: a second tap while one is in flight does nothing, as the sheet's rows did.
          if (target === null || writing.current) break;
          // From the word the switch draws: a landed write's, until the record shows it (review 5188 B3).
          void writeBrowser(target, browserSwitchWrite(browserHeldView(browserMcpView(target, dflt), held)));
          break;
        }
        case 'open-history': act.openHistory(); break;
        case 'session-docs': {
          const href = now.find((e) => e.id === 'session-docs')?.docs?.href;
          // The session's Docs drawer opens there (`useFollowLink` asks the opener the session screen provides).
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
    placeAfterClose(from, PR_DOORS);
  }, [prOpen]);

  const doors = useMemo<SessionFlowDoors>(() => ({ openPr: () => setPrOpen(true), browser }), [setPrOpen, browser]);

  return (
    <SessionFlowsContext.Provider value={doors}>
      {children}
      <PrSheet
        session={session}
        open={prOpen}
        onClose={() => setPrOpen(false)}
        onReap={() => { setPrOpen(false); actions.reapWorkspace(); }}
      />
    </SessionFlowsContext.Provider>
  );
}
