// One inspector section's frame (W2 Task S8, D-5474): a labelled region with its heading, so every section reads as a
// landmark-free group a screen reader can jump between by heading, in both skins.
//
// The overview card's sections (session overview card, plan wave A, task A1; wave H, spec §2.7) use the same frame with
// three additions, each the card's alone (the suites' `InspectorSections()` passes none of them):
//   - a `count` beside the name, inside the heading in a pill, so a screen reader hears "Tasks 7";
//   - the `ShowMore` door under a list cut past `OVERVIEW_ROWS` (`shownRows`, overviewWords.ts): "See all", then
//     "Show fewer";
//   - a `fold` (wave H, task H2): the heading's one button folds and opens the whole section, by click, Enter or Space, and
//     says open or folded to a screen reader (`aria-expanded`, `aria-controls` naming the body). It holds the name, the
//     count pill and a chevron, down while open and right while folded, which the card's CSS shows on hover and keyboard
//     focus with a fine pointer and always on a touch screen (`overview.css`). Folded, the section draws its heading line
//     only: the body is not rendered. Whether a section is folded is `useSectionFold`'s (`sectionFold.ts`), remembered in
//     this browser for every session, from the defaults `SECTION_FOLDED_BY_DEFAULT` names. A section whose fold could hide
//     a fault passes `marks` (review 4681 F1: Mail's parked, blocked and held marks), drawn in the button beside the
//     count, folded and open, so the button's name says them.
// Without a count the heading is the name alone; without a fold, the heading is text, as the Overview section's is.
import { useId } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@ccrc/ui';
import { FEWER_LABEL, SEE_ALL_LABEL, type FoldableSection } from './overviewWords';
import { useSectionFold } from './sectionFold';

interface SectionProps {
  id: string;
  title: string;
  /** The pill: a count, or the Tasks section's place over its total ("25 / 50", wave 231). */
  count?: number | string;
  /** The card's fold: the heading folds this section, remembered under this id. */
  fold?: FoldableSection;
  /** Marks the folded heading must still show, beside the count, folded and open (review 4681 F1: Mail's `MailMarks`). */
  marks?: ReactNode;
  children?: ReactNode;
}

/** The count, in its pill, after a space a screen reader keeps between the name and the number. */
function Count({ count }: { count: number | string | undefined }): ReactNode {
  if (count === undefined) return null;
  return (
    <>
      {' '}
      <span className="insp-count">{count}</span>
    </>
  );
}

function FoldingSection({ id, title, count, fold, marks, children }: SectionProps & { fold: FoldableSection }): ReactNode {
  const headingId = useId();
  const bodyId = useId();
  const [folded, toggle] = useSectionFold(fold);
  return (
    <section className="insp-section" data-section={id} data-folded={folded ? 'true' : 'false'} aria-labelledby={headingId}>
      <h2 id={headingId} className="insp-heading">
        <button type="button" className="insp-fold" aria-expanded={!folded} aria-controls={bodyId} onClick={toggle}>
          <span className="insp-fold-name">{title}</span>
          <Count count={count} />
          {marks !== undefined && (
            <>
              {' '}
              <span className="insp-fold-marks">{marks}</span>
            </>
          )}
          <span className="insp-fold-chevron" aria-hidden="true">
            <Icon name={folded ? 'chevron-right' : 'chevron-down'} />
          </span>
        </button>
      </h2>
      <div id={bodyId} className="insp-body" hidden={folded}>
        {folded ? null : children}
      </div>
    </section>
  );
}

export function InspectorSection({ id, title, count, fold, marks, children }: SectionProps): ReactNode {
  const headingId = useId();
  if (fold !== undefined) {
    return <FoldingSection id={id} title={title} count={count} fold={fold} marks={marks}>{children}</FoldingSection>;
  }
  return (
    <section className="insp-section" data-section={id} aria-labelledby={headingId}>
      <h2 id={headingId} className="insp-heading">
        {title}
        <Count count={count} />
      </h2>
      {children}
    </section>
  );
}

/** The rows' door: "See all" while `more` rows are cut away, "Show fewer" while they are open. Nothing when no row is cut.
 *  `controls` is the id of the list it opens. */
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
