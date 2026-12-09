// The overview card's Session section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 2): the
// header's fact chips after the status (`SessionFactChips`: the lane, a restart, the repository, the archived chip, the
// model and effort doors, the branch), then the lane's meter under them (`LaneMeter`, desktop polish wave 231: the Lane
// section is gone), then every other fact in full (`SessionDetails`: no details door and no lifted glance, at a phone's
// width too). The model and effort chips' pending marks say what the routing record asks and the pane has not read back
// yet (wave 231: the Routing section is gone). L4: it draws the header's own view, and the meter reads the fleet store's
// usage as the Lane section did, so no fact gains a second reader. Nothing to draw (`sessionSectionShows`) draws nothing.
//
// The details are drawn here and only here (wave D): the header keeps one line. The worktrees left them for a section of
// their own in wave 231 (`WorktreesSection`, spec §2.8).
import type { ReactNode } from 'react';
import { SessionFactChips } from '../session/SessionHeader';
import { SessionDetails } from '../session/SessionDetails';
import { headerChip, type SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { LaneMeter } from './LaneMeter';
import { sessionSectionShows } from './overviewWords';

export function SessionSection({ view }: { view: SessionHeaderView }): ReactNode {
  if (!sessionSectionShows(view)) return null;
  const details = headerChip(view, 'details');
  return (
    <InspectorSection id="session" title="Session" fold="session">
      <div className="insp-session-facts">
        <div className="insp-session-chips">
          <SessionFactChips view={view} />
        </div>
        <LaneMeter />
        {details !== undefined && <SessionDetails facts={details.facts} coordination={details.coordination} />}
      </div>
    </InspectorSection>
  );
}
