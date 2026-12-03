// The overview card's Overview section (session overview card, plan wave A, task A3; spec 2026-11-29 §2.3, row 1): the
// ⋯ menu's Docs, History and Browser tools doors (`overviewDoors`, the menu's own entries, so a door's words and gate are
// the menu's), each running its command (`commandDoor`), which the session screen's `SessionFlows` answers. Terminal stays
// in the header. L4: it takes the view the screen already built and reads no store.
//
// Wave H (spec §2.7): the doors are rows, one per line in a vertical list, each an icon (`OVERVIEW_DOOR_ICONS`) and its
// label, the height of a list row, with the card's rounded highlight under the pointer and on keyboard focus. The section
// has no fold and no count.
import type { ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection } from './InspectorSection';
import { OVERVIEW_DOOR_ICONS, overviewDoors } from './overviewWords';

export function OverviewDoorsSection({ view }: { view: SessionHeaderView }): ReactNode {
  const doors = overviewDoors(view.menu);
  if (doors.length === 0) return null;
  return (
    <InspectorSection id="overview" title="Overview">
      <ul className="insp-doors">
        {doors.map((d) => (
          <li key={d.id}>
            <button type="button" className="insp-link" disabled={!d.enabled} title={d.title} {...commandDoor(d.id)}>
              <Icon name={OVERVIEW_DOOR_ICONS[d.id as keyof typeof OVERVIEW_DOOR_ICONS]} />
              <span className="insp-row-label">{d.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </InspectorSection>
  );
}
