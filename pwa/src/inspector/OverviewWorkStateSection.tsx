// The overview card's Work state section (wave 241; spec §2.9, row 3b of the §2.3 table): what the session keeps of its own
// work, drawn in the card at every placement, on a phone's sheet too, where it left the chat's strips. L4: it reads the
// session from the route, asks `useWorkStateRead` (the session page's one work-state read) and draws what `workStateWords.ts`
// decides, in the shared `InspectorSection` frame with the card's fold (`work-state`, folded by default: its body is long).
//
// The read lives in this component, not in the folded body, so the heading's pill, the phase word (`workStatePill`), shows
// while the section is folded. It draws nothing while the read is in flight and nothing for a state that holds nothing;
// a failed read draws its one line and no pill, never "No work state kept yet." The run page keeps `WorkStateSection`.
import type { ReactNode } from 'react';
import { WorkStateBody, WorkStateFailedLine, useWorkStateRead } from '../session/WorkStateSection';
import { WORK_STATE_WORDS, workStateIsEmpty, workStatePill } from '../session/workStateWords';
import { InspectorSection } from './InspectorSection';
import { useInspectorSession } from './useInspectorSession';

function WorkStateCard({ sessionId }: { sessionId: string }): ReactNode {
  const read = useWorkStateRead(sessionId);
  if (read.kind === 'loading') return null;
  if (read.kind === 'failed') {
    return (
      <InspectorSection id="work-state" title={WORK_STATE_WORDS.title} fold="work-state">
        <WorkStateFailedLine />
      </InspectorSection>
    );
  }
  if (workStateIsEmpty(read.view.state)) return null;
  return (
    <InspectorSection id="work-state" title={WORK_STATE_WORDS.title} fold="work-state" count={workStatePill(read.view.state)}>
      <WorkStateBody view={read.view} />
    </InspectorSection>
  );
}

export function OverviewWorkStateSection(): ReactNode {
  const session = useInspectorSession();
  if (session === null) return null;
  return <WorkStateCard sessionId={session.id} />;
}
