// The overview card's Session section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 2): the
// header's fact chips after the status (`SessionFactChips`: the lane, a restart, the repository, the archived chip, the
// model and effort doors, the branch), then every other fact in full (`SessionDetails`: no details door and no lifted
// glance, at a phone's width too). L4: it draws the header's own view and reads no store, so no fact gains a
// second reader. Nothing to draw (`sessionSectionShows`) draws nothing.
//
// The details are drawn here and only here (wave D): the header keeps one line, so the worktrees section and its controls
// are on the page once, in the card, at every width. Wave B's `details` prop, which left them to the header until then
// (the coordinator's ruling B, wave 213), is gone.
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
    <InspectorSection id="session" title="Session" fold="session">
      <div className="insp-session-facts">
        <SessionFactChips view={view} />
        {details !== undefined && <SessionDetails facts={details.facts} coordination={details.coordination} />}
      </div>
    </InspectorSection>
  );
}
