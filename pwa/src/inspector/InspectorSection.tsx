// One inspector section's frame (W2 Task S8, D-5474): a labelled region with its heading, so every section reads as a
// landmark-free group a screen reader can jump between by heading, in both skins.
//
// The overview card's sections (session overview card, plan wave A, task A1) use the same frame with two additions, each
// the card's alone (the coordinator's ruling on A1, 2026-11-30: the Inspector rail renders as on main until wave F retires
// it): a `count` beside the name, inside the heading so a screen reader hears "Tasks 7", and the `ShowMore` door under
// a list folded past `OVERVIEW_ROWS` (`shownRows`, overviewWords.ts). Without a count the heading is the name alone.
import { useId } from 'react';
import type { ReactNode } from 'react';
import { FEWER_LABEL, SEE_ALL_LABEL } from './overviewWords';

export function InspectorSection({ id, title, count, children }: {
  id: string; title: string; count?: number; children?: ReactNode;
}): ReactNode {
  const headingId = useId();
  return (
    <section className="insp-section" data-section={id} aria-labelledby={headingId}>
      <h2 id={headingId} className="insp-heading">
        {title}
        {count !== undefined && (
          <>
            {' '}
            <span className="insp-count">{count}</span>
          </>
        )}
      </h2>
      {children}
    </section>
  );
}

/** The fold's door: "show N more" while `more` rows are folded away, "show fewer" while they are open. Nothing when no row
 *  folds. `controls` is the id of the list it opens. */
export function ShowMore({ more, expanded, onToggle, controls }: {
  more: number; expanded: boolean; onToggle: () => void; controls: string;
}): ReactNode {
  if (more <= 0) return null;
  return (
    <button type="button" className="insp-link insp-more" aria-expanded={expanded} aria-controls={controls} onClick={onToggle}>
      {expanded ? FEWER_LABEL : SEE_ALL_LABEL}
    </button>
  );
}
