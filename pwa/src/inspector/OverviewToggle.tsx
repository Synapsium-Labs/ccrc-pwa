// The session header's Overview button (session overview card, plan wave B, task B2; it replaces the inspector's toggle,
// desktop polish T3e, D-6385): the door to `toggle-overview`.
//
// It is built with `commandDoor`, never a handler of its own, so a tap, the palette and `i` run one command with one
// context. It is MOUNTED only while the session screen's card publishes a target whose door is the header's
// (`overviewDoor`: at a desk, open or folded), never hidden by CSS: on a phone the handle above the composer is the card's
// door (wave C, `OverviewHandle`), so there is no button here to find. Its name is "Overview" in
// both states; `aria-expanded` says which, `aria-controls` names the card, and the `title` says what a tap does. It wears
// the header's other keycaps (glyph at 44px), so it sits beside them; its word shows from 1280 and below that the glyph
// stands alone, as the Goals door's does (`chat.css`, the coordinator's ruling A). Both skins' headers place it last of
// their doors.
import type { ReactNode } from 'react';
import { Icon, Keycap } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { overviewDoor } from './overviewPlacement';
import { OVERVIEW_ID, useOverviewCommandTarget } from './overviewTarget';

export function OverviewToggle(): ReactNode {
  const target = useOverviewCommandTarget();
  if (target === null || overviewDoor(target.placement) !== 'header') return null;
  return (
    <Keycap
      className="keycap--overview"
      aria-label="Overview"
      aria-expanded={target.open}
      aria-controls={OVERVIEW_ID}
      aria-keyshortcuts="i"
      title={target.open ? 'Hide the overview' : 'Show the overview'}
      {...commandDoor('toggle-overview')}
    >
      <span aria-hidden="true"><Icon name={target.open ? 'panel-right-close' : 'panel-right-open'} /></span>
      <span className="keycap-word" aria-hidden="true">Overview</span>
    </Keycap>
  );
}
