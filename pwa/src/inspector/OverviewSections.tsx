// The overview card's body (session overview card, plan wave A, task A4; spec 2026-11-29 §2.3): every section in the
// spec's order, Overview doors, Session, Programme, PR, the Landing slot (filled in wave E), Tasks, Mail, Helpers, Routing,
// Lane. History is a door of the Overview section only (the coordinator's ruling 5 of 2026-11-30), so the card has no
// History section. Each section draws nothing when it has nothing to show, as the Inspector's already do; the list
// sections pass `fold`, the card's count and "show N more" (A1). The slot's prop is `landingSlot`, not the plan's `landing`:
// an identifier named `landing` anywhere in pwa/src reads as a second reader of the row's landing fact
// (`rings/pwa-one-owner.test.ts`), and this slot reads none, it only places what wave E hands it.
//
// The first three draw the header's own view, which the session screen builds and hands in; the rest are the Inspector's
// shared sections, which read the open session from the route. L4: no decision here beyond the order.
import type { ReactNode } from 'react';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { HelpersSection } from './HelpersSection';
import { LaneSection } from './LaneSection';
import { MailSection } from './MailSection';
import { OverviewDoorsSection } from './OverviewDoorsSection';
import { PrSection } from './PrSection';
import { ProgrammeSection } from './ProgrammeSection';
import { RoutingSection } from './RoutingSection';
import { SessionSection } from './SessionSection';
import { TasksSection } from './TasksSection';
import './inspector.css';

export function OverviewSections({ view, landingSlot = null, strips = true }: {
  view: SessionHeaderView;
  landingSlot?: ReactNode;
  /** Whether the card holds the task, mail and helpers lists (`overviewHoldsStrips`): false on a phone, where the chat's
   *  strips hold them and the sheet draws the rest in this order (wave C, the coordinator's ruling Q3 on C2), so each is
   *  mounted once at every width. */
  strips?: boolean;
}): ReactNode {
  return (
    <>
      <OverviewDoorsSection view={view} />
      {/* The details stay in the header until wave D (the coordinator's ruling B, wave 213): wave D drops this `false`. */}
      <SessionSection view={view} details={false} />
      <ProgrammeSection view={view} />
      <PrSection />
      {landingSlot}
      {strips && <TasksSection fold />}
      {strips && <MailSection fold />}
      {strips && <HelpersSection fold />}
      <RoutingSection />
      <LaneSection />
    </>
  );
}
