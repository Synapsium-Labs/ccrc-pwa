// The overview card's body (session overview card, plan wave A, task A4; spec 2026-11-29 §2.3): every section in the
// spec's order, Overview doors, Session, Worktrees (wave 231, §2.8), Programme, the Landing slot (filled in wave E), Tasks, Mail, Helpers. Routing
// and Lane left the card in desktop polish wave 231 (spec §2.8): the model and effort are the Session chips, their asks the
// chips' pending marks, and the lane's meter is drawn in Session. Pull requests left it in wave 232 (spec §2.8, the
// operator's ruling of 2026-12-04): the Landing section shows where the session's PR stands, and the PR sheet's one door is
// the command palette's "Open the pull request". History is a door of the Overview section only (the
// coordinator's ruling 5 of 2026-11-30), so the card has no
// History section. Each section draws nothing when it has nothing to show, as the Inspector's already do; the list
// sections pass `fold`: each folds from its heading, with its count, and shows four rows then "See all" (wave H). The slot's prop is `landingSlot`, not the plan's `landing`:
// an identifier named `landing` anywhere in pwa/src reads as a second reader of the row's landing fact
// (`rings/pwa-one-owner.test.ts`), and this slot reads none, it only places what wave E hands it.
//
// The first three draw the header's own view, which the session screen builds and hands in; the rest are the Inspector's
// shared sections, which read the open session from the route. L4: no decision here beyond the order.
import type { ReactNode } from 'react';
import type { SessionHeaderView } from '../session/sessionHeaderView';
import { HelpersSection } from './HelpersSection';
import { MailSection } from './MailSection';
import { OverviewDoorsSection } from './OverviewDoorsSection';
import { ProgrammeSection } from './ProgrammeSection';
import { SessionSection } from './SessionSection';
import { TasksSection } from './TasksSection';
import { WorktreesSection } from './WorktreesSection';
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
      <SessionSection view={view} />
      <WorktreesSection view={view} />
      <ProgrammeSection view={view} />
      {landingSlot}
      {strips && <TasksSection fold />}
      {strips && <MailSection fold />}
      {strips && <HelpersSection fold />}
    </>
  );
}
