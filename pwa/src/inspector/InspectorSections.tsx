// The inspector's shared sections (W2 Task S8, D-5474; spec §5.1 and §5.3, Inspector). Shared, and tested once
// (`inspector.test.tsx`): each reads the open session through `useInspectorSession()` and renders nothing off a session
// route, so whatever places them hands them no value. The session overview card places them in the session pane in both
// skins (`OverviewSections`); the inspector rail and the frame's slot that placed them first are gone (wave F). A section
// with nothing to show renders nothing (desktop polish T3d, D-6334). `InspectorSections` below draws every section in the
// rail's old order; only suites call it now, and it stays until a later wave decides its future. Routing and Lane are no
// sections since desktop polish wave 231 (spec 2026-11-29 §2.8): the Session section's chips and lane meter hold them. The PR
// section went in wave 232 (spec §2.8): the card's Landing section shows where a session's PR stands, and the command
// palette's "Open the pull request" opens the PR sheet.
import type { ReactNode } from 'react';
import { HelpersSection } from './HelpersSection';
import { HistorySection } from './HistorySection';
import { MailSection } from './MailSection';
import { TasksSection } from './TasksSection';
import './inspector.css';

export { HelpersSection, HistorySection, MailSection, TasksSection };

/** Every section, in the spec's order. */
export function InspectorSections(): ReactNode {
  return (
    <>
      <TasksSection />
      <MailSection />
      <HelpersSection />
      <HistorySection />
    </>
  );
}
