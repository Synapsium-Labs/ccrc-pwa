// The overview card's Worktrees section (desktop polish wave 231; spec 2026-11-29 §2.8, "Worktrees fold too"): the worktrees
// the session holds, which the Session section's details listed until this wave. Right after Session, it folds from its
// heading like the others (folded by default, `SECTION_FOLDED_BY_DEFAULT`, its fold remembered by `useSectionFold`), its pill
// the count. Its rows are `SessionWorktrees`' (one row each: an icon, the short name, which opens the row's details, its
// `inferred` and kept-until words, the controls at the row's end), four of them, then "See all" (`shownRows`, `ShowMore`). L4: it draws the header's own view (`headerChip(view, 'details')`, the
// facts the session screen already reads), so the worktrees gain no second reader; nothing held, nothing drawn.
//
// THE FOCUS when a row leaves, or loses its controls, while one of its controls holds it (review 2995 F2, review 4558 F1):
// to the section's heading button while the section stays, else to the overview card, never the body. Whether the section
// stays is decided by the render now committing (`stays`, kept in a ref): a removal's cleanup runs while the leaving nodes
// are still in the document, so it cannot tell a heading that is leaving from one that stays by asking the document.
import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SessionWorktrees } from '../session/SessionWorktrees';
import { headerChip, type SessionHeaderView } from '../session/sessionHeaderView';
import { InspectorSection, ShowMore } from './InspectorSection';
import { shownRows } from './overviewWords';
import { OVERVIEW_ID } from './overviewTarget';

export function WorktreesSection({ view }: { view: SessionHeaderView }): ReactNode {
  const details = headerChip(view, 'details');
  const worktrees = details?.facts.worktrees ?? [];
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const stays = useRef(false);
  stays.current = worktrees.length > 0;
  // The section and the card, kept from the last render that drew a row: asked when the focus moves, never looked up then.
  const host = useRef<{ section: HTMLElement | null; card: HTMLElement | null }>({ section: null, card: null });
  const keepHost = (el: HTMLElement | null): void => {
    if (el !== null) {
      host.current = { section: el.closest<HTMLElement>('[data-section="worktrees"]'), card: el.closest<HTMLElement>(`#${OVERVIEW_ID}`) };
    }
  };
  const restFocusAt = (): HTMLElement | null => {
    const { section, card } = host.current;
    const fold = section?.querySelector<HTMLElement>('.insp-fold') ?? null;
    if (stays.current && fold?.isConnected === true) return fold;
    if (card?.isConnected !== true) return null;
    if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
    return card;
  };
  if (details === undefined || worktrees.length === 0) return null;
  const { shown, more } = shownRows(worktrees.length, expanded);
  return (
    <InspectorSection id="worktrees" title="Worktrees" count={worktrees.length} fold="worktrees">
      <div className="insp-worktrees" ref={keepHost}>
        <SessionWorktrees
          worktrees={worktrees.slice(0, shown)} project={details.facts.session.project} sessionId={details.facts.session.id}
          nowMs={details.facts.now} listId={listId}
          getHeading={restFocusAt}
        />
      </div>
      <ShowMore more={more} expanded={expanded} onToggle={() => setExpanded((v) => !v)} controls={listId} />
    </InspectorSection>
  );
}
