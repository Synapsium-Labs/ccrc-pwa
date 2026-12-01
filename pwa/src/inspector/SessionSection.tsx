// The overview card's Session section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 2): the
// header's fact chips after the status (`SessionFactChips`: the lane, a restart, the repository, the archived chip, the
// model and effort doors, the branch), then every other fact in full (`SessionDetails placement="card"`: no details door
// and no lifted glance, at a phone's width too). L4: it draws the header's own view and reads no store, so no fact gains a
// second reader. Nothing to draw (`sessionSectionShows`) draws nothing.
//
// `details={false}` (the coordinator's ruling B, wave 213): until wave D slims the header, the card passes it and the
// section draws the chips only, so the details (worktrees and their controls included) are on the page once, in the
// header. Wave D's first step removes the prop and the card's `false`.
import type { ReactNode } from 'react';
import { SessionFactChips } from '../session/SessionHeader';
import { SessionDetails } from '../session/SessionDetails';
import { headerChip, type SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { sessionSectionShows } from './overviewWords';

export function SessionSection({ view, details: withDetails = true }: { view: SessionHeaderView; details?: boolean }): ReactNode {
  if (!sessionSectionShows(view, withDetails)) return null;
  const details = withDetails ? headerChip(view, 'details') : undefined;
  return (
    <InspectorSection id="session" title="Session">
      <div className="insp-session-facts">
        <SessionFactChips view={view} details={false} />
        {details !== undefined && <SessionDetails facts={details.facts} coordination={details.coordination} placement="card" />}
      </div>
    </InspectorSection>
  );
}
