// The session header's Overview button (session overview card, plan wave B, task B2; it replaces the inspector's toggle,
// desktop polish T3e, D-6385): the door to `toggle-overview`.
//
// It is built with `commandDoor`, never a handler of its own, so a tap, the palette and `i` run one command with one
// context. It is MOUNTED only while the session screen's card publishes a target whose door is the header's
// (`overviewDoor`: at a desk, open or folded), never hidden by CSS: on a phone the handle above the composer is the card's
// door (wave C, `OverviewHandle`), so there is no button here to find. Its name is "Overview" while the card is open;
// `aria-expanded` says which, `aria-controls` names the card, and the `title` says what a tap does. While the card is NOT
// showing (a float closed, or the column folded to its rail) it also names the pending timers, "Overview · 2 timers" (wave
// 241, spec §2.9), in its `aria-label` and its text, from the page's one timers read (`useSessionTimers`, as the phone's
// handle reads it; never a read of its own), and nothing while the card is open (the Timers section shows the count there),
// when none is pending or when the count is unmeasured. It wears the header's other keycaps (glyph at 44px), so it sits
// beside them; its word shows from 1280 and below that the glyph stands alone (`chat.css`, the coordinator's ruling A), so
// the count is a span of its own, which shows wherever the button does: "2 timers" after the glyph, and from 1280 after the
// word and its separator. Both skins' headers place it last of their doors.
import type { ReactNode } from 'react';
import { Icon, Keycap } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { useSessionTimers } from '../session/sessionTimers';
import { pendingTimerCount } from '../session/timersWords';
import { overviewDoor } from './overviewPlacement';
import { OVERVIEW_COUNT_SEPARATOR, OVERVIEW_WORD, overviewHandleName, overviewTimersPhrase } from './overviewWords';
import { OVERVIEW_ID, useOverviewCommandTarget } from './overviewTarget';

export function OverviewToggle(): ReactNode {
  const target = useOverviewCommandTarget();
  const timers = useSessionTimers();
  if (target === null || overviewDoor(target.placement) !== 'header') return null;
  const pending = target.open || timers === null ? null : pendingTimerCount(timers.read);
  const phrase = overviewTimersPhrase(pending);
  return (
    <Keycap
      className="keycap--overview"
      aria-label={overviewHandleName(pending)}
      aria-expanded={target.open}
      aria-controls={OVERVIEW_ID}
      aria-keyshortcuts="i"
      title={target.open ? 'Hide the overview' : 'Show the overview'}
      {...commandDoor('toggle-overview')}
    >
      <span aria-hidden="true"><Icon name={target.open ? 'panel-right-close' : 'panel-right-open'} /></span>
      <span className="keycap-word" aria-hidden="true">
        {OVERVIEW_WORD}
        {phrase !== '' && <span className="keycap-sep">{OVERVIEW_COUNT_SEPARATOR}</span>}
      </span>
      {phrase !== '' && <span className="keycap-count" aria-hidden="true">{phrase}</span>}
    </Keycap>
  );
}
