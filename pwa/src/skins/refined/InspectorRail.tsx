// Refined's inspector (W2 Task S8, D-5474; spec §5.3, Inspector, wide row): at >=1600, on a session route, a 320 rail to
// the right of the reading column, which scrolls itself, inside the frame's `<aside aria-label="Inspector">`. Below
// 1600 and off a session route it renders nothing.
//
// UNPLACED (session overview card, plan wave B): the overview card in the session pane holds the same sections at every
// desk width, so Refined's set places no inspector (`parts.tsx`) and this rail publishes no command target (the target
// and `i` are the card's, `toggle-overview`). The file stands, still rendering by width and the device's choice
// (`inspectorShown.ts`), until wave F retires it with the choice; its suites still read it.
//
// The sections are the SHARED ones (`inspector/`), placed here in Refined's order: this file defines none. A section
// with nothing to show renders nothing, so with no content the rail holds History alone (desktop polish T3d, D-6334).
import type { ReactNode } from 'react';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useInspectorShown } from '../../inspector/inspectorShown';
import {
  HelpersSection, HistorySection, LaneSection, MailSection, PrSection, RoutingSection, TasksSection,
} from '../../inspector/InspectorSections';
import { INSPECTOR_QUERY, useInspectorSession } from '../../inspector/useInspectorSession';

export function InspectorRail(): ReactNode {
  const wide = useMediaQuery(INSPECTOR_QUERY);
  const session = useInspectorSession();
  // The one shown fact (`inspectorShown.ts`), which the frame's attribute reads too.
  const shown = useInspectorShown();
  if (!wide || session === null || !shown) return null;
  return (
    <div className="ref-inspector">
      <TasksSection />
      <MailSection />
      <HelpersSection />
      <PrSection />
      <RoutingSection />
      <LaneSection />
      <HistorySection />
    </div>
  );
}
