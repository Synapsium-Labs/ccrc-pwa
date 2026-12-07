// The overview card's Programme section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 3): who
// the session works for, the header's own coordination line (`SessionCoordination`: whose code, its programme and wave,
// its coordinator), with the programme's Goals door last on it (`view.goals`). Before the first fleet frame the view has no
// coordination line, and the door stands alone. L4: it draws the header's own view and reads no store. A session in no
// programme that works for nobody (`programmeSectionShows`) draws nothing.
import type { ReactNode } from 'react';
import { GoalsDoor, SessionCoordination } from '../session/SessionDetails';
import { headerChip, type SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { programmeSectionShows } from './overviewWords';

export function ProgrammeSection({ view }: { view: SessionHeaderView }): ReactNode {
  if (!programmeSectionShows(view)) return null;
  const coord = headerChip(view, 'coordination');
  return (
    <InspectorSection id="programme" title="Programme" fold="programme">
      {coord !== undefined
        ? <SessionCoordination facts={coord.facts} coordination={coord.coordination} goals={view.goals} />
        : view.goals !== null && <GoalsDoor goals={view.goals} />}
    </InspectorSection>
  );
}
