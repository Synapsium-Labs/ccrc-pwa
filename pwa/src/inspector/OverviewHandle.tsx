// The overview card's handle on a phone (session overview card, plan wave C, task C1; spec 2026-11-29 §2.2: "a handle at
// the foot of the session screen, above the composer. A tap on it, or a pull up, opens the card as a sheet"). L4: it acts
// on the placement decider's answers and decides nothing of its own.
//
// It is a door to `toggle-overview` (`commandDoor`), as the header's Overview button is at a desk: a tap, the palette and
// `i` run one command with one context, and the card that publishes the target owns whether it is open. A pull is the same
// door: an upward pull of `PULL_OPEN_PX` (`pullOpens`, L1) runs the command once, with the pointer captured on the press so
// the pull is the handle's however far the finger travels, and the click that ends a pull is swallowed so it does not
// close the sheet it just opened. A pull down opens nothing.
//
// Two places, one component (the coordinator's ruling Q1 on C2, wave 215): the session screen mounts it above the composer
// where the decider says the handle is the card's door (`overviewDoor`), and the open sheet draws it again as its first row,
// expanded, where a tap closes it (the modal sheet covers the one at the foot). Its name is "Overview" in both;
// `aria-expanded` says which, `aria-controls` names the card. The key `i` is announced only on the closed handle: under the
// open sheet the shortcut layer holds every key (D-5457, the coordinator's ruling Q2), so Escape, the scrim, a pull down and
// this handle close it.
import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { pullOpens } from './overviewPlacement';
import { OVERVIEW_ID, useOverviewCommandTarget } from './overviewTarget';

export function OverviewHandle(): ReactNode {
  const target = useOverviewCommandTarget();
  const open = target?.open ?? false;
  const door = commandDoor('toggle-overview');
  // Where the press started (null when no pull is under way), and whether this press already opened the sheet by a pull.
  const start = useRef<number | null>(null);
  const pulled = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    pulled.current = false;
    if (open) return; // the open sheet's own drag is vaul's
    start.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (start.current === null || !pullOpens(start.current, e.clientY)) return;
    start.current = null;
    pulled.current = true;
    door.onClick();
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    start.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId) === true) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <button
      type="button"
      className="overview-handle"
      data-open={open ? 'true' : 'false'}
      aria-label="Overview"
      aria-expanded={open}
      aria-controls={OVERVIEW_ID}
      aria-keyshortcuts={open ? undefined : 'i'}
      title={open ? 'Hide the overview' : 'Show the overview'}
      data-command={door['data-command']}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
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
          <span className="overview-handle-word" aria-hidden="true">Overview</span>
        </>
      )}
    </button>
  );
}
