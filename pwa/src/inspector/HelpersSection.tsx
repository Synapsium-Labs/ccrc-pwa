// The Helpers section (session helpers H2, D-8872; spec 2026-11-19-session-helpers-design §4 and §10): the session's
// subagents and workflows, in the rail at 1600 px and up, and under the transcript below that or while the rail is hidden.
// One instance per width, by the strips rule `SessionScreen` applies to the mail and task strips: where the skin's
// inspector holds them, the column does not render this section's strip.
//
// L4, C3: it reads the session store (`agents`, `agentsUnmeasured`, `readEvery`, the workflow rows and `reports`, each
// replaced wholesale by the reducer), hands them to the words module (`helpersWords.ts`, which decides the head and the
// two lists) and draws the design system's section. Opening a finished row asks the server for its report through the
// store's `requestHelperReport`, read at the moment of the ask. A session with nothing to draw renders nothing.
import { useId, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { HelpersPanel, HelpersStrip } from '@ccrc/ui';
import { helpersView } from '../session/helpersWords';
import type { SessionStore } from '../stores/session';
import { InspectorSection, ShowMore } from './InspectorSection';
import { shownRows } from './overviewWords';
import { useInspectorSession } from './useInspectorSession';

/** The section's words from the store, subscribed through the store's own `subscribe` (D-5560's pattern): the reducer
 *  replaces each member on every frame, so each snapshot is stable between frames. */
function useHelpers(store: SessionStore) {
  const workflows = useSyncExternalStore(store.subscribe, () => store.getState().workflows);
  const workflowsUnreadable = useSyncExternalStore(store.subscribe, () => store.getState().workflowsUnreadable);
  const agents = useSyncExternalStore(store.subscribe, () => store.getState().agents);
  const agentsUnmeasured = useSyncExternalStore(store.subscribe, () => store.getState().agentsUnmeasured);
  const readEvery = useSyncExternalStore(store.subscribe, () => store.getState().readEvery);
  const reports = useSyncExternalStore(store.subscribe, () => store.getState().reports);
  const input = { workflows, workflowsUnreadable, agents, agentsUnmeasured, readEvery };
  const view = helpersView(input);
  const onReport = (id: string): void => store.getState().requestHelperReport(id);
  return { input, view, reports, onReport };
}

/** Under the transcript: the collapsible strip. */
export function HelpersStripFor({ store }: { store: SessionStore }): ReactNode {
  const { view, reports, onReport } = useHelpers(store);
  return view === null ? null : <HelpersStrip view={view} reports={reports} onReport={onReport} />;
}

function HelpersBody({ store, fold }: { store: SessionStore; fold: boolean }): ReactNode {
  const { input, view, reports, onReport } = useHelpers(store);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (view === null) return null;
  if (!fold) {
    return (
      <InspectorSection id="helpers" title="Helpers">
        <HelpersPanel view={view} reports={reports} onReport={onReport} />
      </InspectorSection>
    );
  }
  // The card's fold slices the running rows only: the panel already folds the finished ones behind their own door. The
  // words module draws the slice (`drawn`), so its "not known" notes count the drawn rows alone (B0, review 4450 F4).
  const rows = shownRows(view.main.length, expanded);
  const drawnView = helpersView(input, rows.shown) ?? view;
  return (
    <InspectorSection id="helpers" title="Helpers" count={view.main.length + view.finished.length} fold="helpers">
      <div id={listId}>
        <HelpersPanel view={drawnView} reports={reports} onReport={onReport} oneLine />
      </div>
      <ShowMore more={rows.more} expanded={expanded} onToggle={() => setExpanded((v) => !v)} controls={listId} />
    </InspectorSection>
  );
}

/** Without `fold` (the suites' `InspectorSections()`): the same rows, always open, under the section's heading. `fold`: the
 *  overview card's section, with its count (every row, running and finished), the heading's fold (wave H), its first
 *  `OVERVIEW_ROWS` running rows then See all (A1), and each row on one line (`oneLine`, wave H): the glyph and label cut
 *  with an ellipsis, line 2 visually hidden but read, the whole row in its `title`. Opening a row shows its report or
 *  detail as before. */
export function HelpersSection({ fold = false }: { fold?: boolean } = {}): ReactNode {
  const session = useInspectorSession();
  return session === null ? null : <HelpersBody store={session.store} fold={fold} />;
}
