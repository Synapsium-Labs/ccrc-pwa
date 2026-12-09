// The overview card's handle on a phone (session overview card, plan wave C, task C1; spec 2026-11-29 §2.2: "a handle at
// the foot of the session screen, above the composer. A tap on it, or a pull up, opens the card as a sheet"). L4: it acts
// on the placement decider's answers and decides nothing of its own.
//
// It is a door to `toggle-overview` (`commandDoor`), as the header's Overview button is at a desk: a tap, the palette and
// `i` run one command with one context, and the card that publishes the target owns whether it is open. A pull is the same
// door: an upward pull of `PULL_OPEN_PX` (`pullOpens`, L1) runs the command once, with the pointer captured on the press so
// the pull is the handle's however far the finger travels. A pull down opens nothing.
//
// A pull is one pointer's (fix round 1, wave 215): the primary pointer, pressed with the main button; its moves and its end
// are read by its `pointerId`, so a second finger or a right press starts, moves and ends nothing, and a cancelled pointer
// ends its pull, as does a pointer whose capture is lost (wave D, review 4536's carries): the release, the cancel and the
// lost capture are one end, which clears the pull's mark the same way. The click a mouse release brings after a pull comes
// in the same task as the release, and is swallowed so it does not close the sheet the pull just opened; the pull's mark
// is cleared once that task ends, so the next activation of this handle (Enter or Space, a switch, a screen reader) is
// never swallowed, and a finger, whose pull past the slop brings no click at all, leaves nothing behind.
//
// Two places, one component (the coordinator's ruling Q1 on C2, wave 215): the session screen mounts it above the composer
// where the decider says the handle is the card's door (`overviewDoor`), and the open sheet draws it again as its first row,
// expanded, where a tap closes it (the modal sheet covers the one at the foot). Its name is "Overview" in both, except that
// the CLOSED handle also names the pending timers, "Overview · 2 timers" (wave 241, spec §2.9: `overviewHandleName`, from the
// session page's one timers read, which lives while the card is not in the document), in its `aria-label` and in the visible
// word, whose count part is its own span (`overview-handle-count`), which no rule styles yet; the open sheet's handle is
// "Overview" and its chevron alone. `aria-expanded` says which, `aria-controls` names the card. While the sheet is closed
// the card is not in the document, so the name points at nothing; that is tolerated beside `aria-expanded="false"`, as the
// header's button does for the closed float (wave B), and one rule serves both doors. The key `i` is announced only on the
// closed handle: under the open sheet the shortcut layer holds every key (D-5457, the coordinator's ruling Q2), so Escape,
// the scrim, a pull down and this handle close it.
import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { useSessionTimers } from '../session/sessionTimers';
import { pendingTimerCount } from '../session/timersWords';
import { OVERVIEW_WORD, overviewHandleCount, overviewHandleName } from './overviewWords';
import { pullOpens } from './overviewPlacement';
import { OVERVIEW_ID, useOverviewCommandTarget } from './overviewTarget';

export function OverviewHandle(): ReactNode {
  const target = useOverviewCommandTarget();
  const open = target?.open ?? false;
  const door = commandDoor('toggle-overview');
  // The pending timers, from the page's one timers read (`SessionTimersProvider`, which lives while the sheet is closed): the
  // closed handle's name says how many (`overviewHandleName`), its visible count is `overviewHandleCount`, the part after the
  // word (both composed in L1, never sliced or spelled here).
  const timers = useSessionTimers();
  const pending = timers === null ? null : pendingTimerCount(timers.read);
  const name = overviewHandleName(pending);
  const extra = overviewHandleCount(pending);
  // The pull under way (its pointer and where it was pressed; null when none), and whether a pull opened the sheet: set by
  // the pull, cleared by the click it swallows or when its release's task ends, whichever comes first.
  const pull = useRef<{ id: number; y: number } | null>(null);
  const pulled = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!e.isPrimary || e.button !== 0) return;
    pulled.current = false;
    if (open) return; // the open sheet's own drag is vaul's
    pull.current = { id: e.pointerId, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const p = pull.current;
    if (p === null || e.pointerId !== p.id || pulled.current || !pullOpens(p.y, e.clientY)) return;
    pulled.current = true;
    door.onClick();
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    const p = pull.current;
    if (p === null || e.pointerId !== p.id) return;
    pull.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId) === true) e.currentTarget.releasePointerCapture(e.pointerId);
    if (pulled.current) window.setTimeout(() => { pulled.current = false; }, 0);
  };

  return (
    <button
      type="button"
      className="overview-handle"
      data-open={open ? 'true' : 'false'}
      aria-label={open ? OVERVIEW_WORD : name}
      aria-expanded={open}
      aria-controls={OVERVIEW_ID}
      aria-keyshortcuts={open ? undefined : 'i'}
      title={open ? 'Hide the overview' : 'Show the overview'}
      data-command={door['data-command']}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      onClick={() => {
        if (pulled.current) {
          pulled.current = false;
          return;
        }
        door.onClick();
      }}
    >
      {open ? (
        <span className="overview-handle-glyph" aria-hidden="true"><Icon name="chevron-down" /></span>
      ) : (
        <>
          <span className="overview-handle-grip" aria-hidden="true" />
          <span className="overview-handle-word" aria-hidden="true">
            {OVERVIEW_WORD}
            {extra !== '' && <span className="overview-handle-count">{extra}</span>}
          </span>
        </>
      )}
    </button>
  );
}
