// Refined's session chrome (W2 Task S7c, D-5471; spec §5.3, Session, phone and laptop rows): the short header.
//
// Back (phone only: the desk hides every `.back-btn` in the detail pane), then ONE line (session overview card, plan wave
// D): the project as a small crumb above the title, the title with the status and the row's fault beside it
// (`HeaderStatusLine`), and the doors on its edge. Who it works for, the Goals door, the lane, the model, the effort, the
// branch and every other fact are the overview card's (its Programme and Session sections); the chip rail that held them
// here until wave D is gone. All of it from `sessionHeaderView`, through the shared header's own pieces, so a word changes
// in one place.
//
// What it does NOT hold: the `esc` cap (Refined's Stop is the send slot's, W2 Task S7b), any sheet (the ⋯ menu and the
// PR sheet are `SessionFlows`', opened through `useSessionFlows()`), and any Escape binding (the session screen's
// `useEscapeInterrupt`). So a skin switch that replaces this part loses nothing that is open.
import type { ReactNode } from 'react';
import {
  HeaderBack, HeaderCrumbText, HeaderDoors, HeaderStatusLine, HeaderTitleText, useSessionChromeInputs, useSessionHeaderView,
} from '../../session/SessionHeader';
import { useSessionFlows } from '../../session/SessionFlows';
import { OverviewToggle } from '../../inspector/OverviewToggle';

export function SessionChrome(): ReactNode {
  const inputs = useSessionChromeInputs();
  const { openMenu } = useSessionFlows();
  const view = useSessionHeaderView(inputs);
  return (
    <header className="chat-head ref-session-head">
      <HeaderBack onBack={inputs.onBack} />
      {/* The title line holds the session's name and its status beside the doors; the project is a small crumb above it
          (desktop polish T3c, D-6333), where the shared header draws it before the title. */}
      <div className="ref-session-title">
        <HeaderCrumbText view={view} className="chat-crumb ref-session-crumb" />
        <div className="chat-title-wrap">
          <h1 className="chat-title">
            <HeaderTitleText view={view} />
          </h1>
          <HeaderStatusLine view={view} />
        </div>
      </div>
      <HeaderDoors view={view} openMenu={openMenu} />
      {/* Rightmost of the doors, only while the session screen places an overview card (session overview card wave B; the
          inspector's toggle stood here, desktop polish T3e, D-6385). */}
      <OverviewToggle />
    </header>
  );
}
