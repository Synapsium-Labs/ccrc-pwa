// The overview card's Timers section (wave 241; spec §2.9, row 5b of the §2.3 table): the reminders the session set itself,
// with Cancel, drawn in the card at every placement, on a phone's sheet too, where it left the chat's strips. L4: it reads
// the page's ONE timers read through `useSessionTimers` (`SessionTimersProvider`, mounted by the session screen, which the
// phone handle's pending count reads too) and asks no read of its own, so the card, absent while the sheet is closed,
// costs the page no second poll. What it says is `timersWords.ts`'s: it draws nothing while the read is in flight or lists no
// timer and no notice stands, a failed read says so with no pill, and the pill is the pending count. Open by default: a
// pending timer is short and has a Cancel. The run page keeps `TimersSection`.
import type { ReactNode } from 'react';
import { TimersBody } from '../session/TimersSection';
import { useSessionTimers } from '../session/sessionTimers';
import { TIMERS_WORDS, pendingTimerCount, timersHaveSomethingToShow } from '../session/timersWords';
import { InspectorSection } from './InspectorSection';

export function OverviewTimersSection(): ReactNode {
  const timers = useSessionTimers();
  if (timers === null || !timersHaveSomethingToShow(timers.read, timers.notice)) return null;
  return (
    <InspectorSection id="timers" title={TIMERS_WORDS.title} fold="timers" count={pendingTimerCount(timers.read) ?? undefined}>
      <TimersBody timers={timers} />
    </InspectorSection>
  );
}
