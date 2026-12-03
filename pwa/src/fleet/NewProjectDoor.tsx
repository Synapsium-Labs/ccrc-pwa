// The fleet screen's "New project" door (add-project spec 2026-11-04 §2, as redrawn): where the eye looks for it, just
// above the list it adds to, instead of a quiet row under the last card. Placed by `FleetScreen`, not a skin's part, so
// every skin has it.
//
// IT COSTS NO HEIGHT WHERE THE RUNS LINE IS DRAWN (`inline`): it rides that line, beside the class chooser, for the
// chooser's own reason (the line is full-width and nearly empty). A row of its own pushed the first session row past
// the phone's budget (`refined-phone.browser.test.ts`, 440 px at 390×844). Where no runs line is drawn (Instrument's
// desk column) it rides the list's own head row, at the end of the Status / Project toggle's line (`FleetTable`, desktop
// polish wave 182; before, a 44 px row of its own above the toggle, lining up with nothing). A screen with no runs line
// and no list that heads itself keeps the row of its own (`inline` false), at the row's end.
//
// `icon`: THE "+" ALONE (desktop polish wave 227; spec 2026-12-01 §3.1, R2-A, and the coordinator's ruling on a busy
// fleet's top). On the desk column's runs line the session count, the Runs door and this door share one line; with its
// words the three need about 412 px of a 287 px column in a busy fleet, so there the door is its icon, still named "New
// project" to a screen reader and on hover, with the 44 px tap floor of the other icon doors (`min-w-tap`, the wave's fix
// round 1, the review's F5). The phone and the other rows keep the words, but for the narrowest phone: the
// inline door's words are a span of their own, and below 360 px `fleet.css` hides them, because there the Runs door, the
// chooser and New project with its words need about 295 px of a 288 px line, and the runs words are never cut (the same
// ruling). The door keeps its name and title, and its 44 px target, there.
import type { ReactNode } from 'react';
import { Button, Icon } from '@overlord/ui';
import { PROJECT_ADD_TEXT } from './projectAddWords';
import './fleet.css';

export function NewProjectDoor(
  { inline, icon = false, onNewProject }: { inline: boolean; icon?: boolean; onNewProject: () => void },
): ReactNode {
  const door = icon ? (
    <Button
      variant="ghost" size="fit" className="fleet-new-project flex-none min-w-tap justify-center" onClick={onNewProject}
      aria-label={PROJECT_ADD_TEXT.open} title={PROJECT_ADD_TEXT.open}
    >
      <Icon name="plus" />
    </Button>
  ) : (
    <Button
      variant="ghost" size="fit" className="fleet-new-project flex-none gap-1" onClick={onNewProject}
      aria-label={PROJECT_ADD_TEXT.open} title={PROJECT_ADD_TEXT.open}
    >
      <Icon name="plus" />
      <span className="fleet-new-project-words">{PROJECT_ADD_TEXT.open}</span>
    </Button>
  );
  return inline ? door : <div className="fleet-projects-head flex justify-end">{door}</div>;
}
