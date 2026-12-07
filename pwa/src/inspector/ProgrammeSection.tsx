// The overview card's Programme section (spec 2026-11-29 §2.3 and §2.8): the coordination line, then the programme's
// goal rows. GoalRows is inside the fold so it reads the plan only while the section is open. If the view has neither
// coordination nor a programme, the section draws nothing.
import type { ReactNode } from 'react';
import { SessionCoordination } from '../session/SessionDetails';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { GoalRows } from './GoalRows';
import { InspectorSection } from './InspectorSection';
import { programmeCoordinationOf, programmeSectionShows } from './overviewWords';

export function ProgrammeSection({ view }: { view: SessionHeaderView }): ReactNode {
  if (!programmeSectionShows(view)) return null;
  const coord = programmeCoordinationOf(view);
  return (
    <InspectorSection id="programme" title="Programme" fold="programme">
      {coord !== undefined && <SessionCoordination facts={coord.facts} coordination={coord.coordination} />}
      {view.programme !== null && (
        <GoalRows slug={view.programme.slug} title={view.programme.title} hasCoordinationLine={coord !== undefined} />
      )}
    </InspectorSection>
  );
}
