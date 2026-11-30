// The overview card's Overview section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 1): the
// ⋯ menu's Docs, History and Browser tools doors (`overviewDoors`, the menu's own entries, so a door's words and gate are
// the menu's), each running its command (`commandDoor`), which the session screen's `SessionFlows` answers. Terminal stays
// in the header. L4: it takes the view the screen already built and reads no store.
import type { ReactNode } from 'react';
import { commandDoor } from '../command/door';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { overviewDoors } from './overviewWords';

export function OverviewDoorsSection({ view }: { view: SessionHeaderView }): ReactNode {
  const doors = overviewDoors(view.menu);
  if (doors.length === 0) return null;
  return (
    <InspectorSection id="overview" title="Overview">
      <div className="insp-doors">
        {doors.map((d) => (
          <button key={d.id} type="button" className="insp-link" disabled={!d.enabled} title={d.title} {...commandDoor(d.id)}>
            {d.label}
          </button>
        ))}
      </div>
    </InspectorSection>
  );
}
