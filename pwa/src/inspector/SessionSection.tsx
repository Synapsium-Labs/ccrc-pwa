// The overview card's Session section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 2): the
// header's fact chips after the status (`SessionFactChips`: the lane, a restart, the repository, the archived chip, the
// model and effort doors, the branch), then every other fact in full (`SessionDetails placement="card"`: no details door
// and no lifted glance, at a phone's width too). L4: it draws the header's own view and reads no store, so no fact gains a
// second reader. Nothing to draw (`sessionSectionShows`) draws nothing.
import type { ReactNode } from 'react';
import { SessionFactChips } from '../session/SessionHeader';
import { SessionDetails } from '../session/SessionDetails';
import { headerChip, type SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { sessionSectionShows } from './overviewWords';

export function SessionSection({ view }: { view: SessionHeaderView }): ReactNode {
  if (!sessionSectionShows(view)) return null;
  const details = headerChip(view, 'details');
  return (
    <InspectorSection id="session" title="Session">
      <div className="insp-session-facts">
        <SessionFactChips view={view} details={false} />
        {details !== undefined && <SessionDetails facts={details.facts} coordination={details.coordination} placement="card" />}
      </div>
    </InspectorSection>
  );
}
