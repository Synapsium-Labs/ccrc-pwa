// The overview card's Landing section (session overview card, plan wave E2; desktop polish wave 218; spec 2026-11-29 §2.3,
// row 4b): the session's project's landing line, between Pull requests and Tasks, its status, its entries, where this
// session's PR stands in it, and the pause control, in the column, the float and the phone sheet alike. L4: it draws what
// `landingSectionDrawOf` (`landingLineView.ts`, L1) answers and decides nothing of its own.
//
// - ONE POLL PER PROJECT (the coordinator's Q2 ruling of wave 216): it reads the chrome's one poll, `chrome.landingLines`,
//   its state for the project and its reload, and never calls `useLandingLines` itself, so a desk with the left panel and
//   a session open reads each project once per poll. Outside a chrome provider (a suite that mounts the session screen
//   alone) it reads nothing and draws nothing (`useChromeLandingLinesIfMounted`).
// - The line is `LandingLine` as the project card's marker sheet draws it: its disclosure, rolled up by default with the
//   fold-state key it reads wherever it is drawn (`foldState.ts`), its pause control and its Withdraw doors, and the
//   session's own PR marked (`mine`).
// - Nothing for a line not read yet or with nothing to say. Once it has drawn a line in this card's visit, the section
//   outlives it (the coordinator's ruling A, wave 218): a re-read that leaves nothing keeps the heading and the marker's
//   empty-line sentence, which is the line's focus fallback, so a withdraw sheet open over the section stays mounted and
//   Done leaves the focus inside the card (in the phone sheet, inside the sheet).
// - THE VISIT HOLDS THAT FACT, not the section (fix round 1, F2): a fold, a closed float or sheet and a crossing between
//   placements each unmount the section, so the card keeps it (`useLandingVisit`, called once in `OverviewCard`, which the
//   session screen keys by the session) and hands it to the section at every placement; the section records the draw and
//   reads it back. A card shown for another session, remounted or not, starts without it.
// - A line that fills again while the focus is on the empty-line sentence (fix round 1, F1): the sentence leaves with the
//   commit that draws the line, so the focus moves to the line's first control, its disclosure, never the page or the
//   sheet's panel. A blur to nowhere (how a removed element loses the focus, in the engines that report it) keeps the
//   record; a move to another element forgets it, and a focus elsewhere when the line comes back is left where it is.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useChromeLandingLinesIfMounted } from '../fleet/FleetChrome';
import { LandingLine } from '../fleet/LandingLine';
import { LandingEmpty } from '../fleet/LandingMarker';
import { landingSectionDrawOf, type LandingCardState } from '../fleet/landingLineView';
import { InspectorSection } from './InspectorSection';

/** The card's visit's memory of its Landing section (fix round 1, F2): the project whose line the section drew while the
 *  card showed `session`, else `null`. One holder per card, handed to the section at every placement. */
export interface LandingVisit { readonly session: string | null; drewFor: string | null }

/** The card's holder of `LandingVisit`. A card re-pointed at another session without a remount starts a new visit; the
 *  swap is idempotent, so a render React discards leaves it right. */
export function useLandingVisit(session: string | null): LandingVisit {
  const visit = useRef<LandingVisit>({ session, drewFor: null });
  if (visit.current.session !== session) visit.current = { session, drewFor: null };
  return visit.current;
}

export function LandingSection({ project, pr, visit }: {
  project: string; pr: number | null; visit: LandingVisit;
}): ReactNode {
  const lines = useChromeLandingLinesIfMounted();
  const state = lines?.states.get(project);
  /** The empty-line sentence: the line's focus fallback, inside the section. */
  const emptyRef = useRef<HTMLParagraphElement>(null);
  /** The section the sentence was in while it held the focus (F1), until the focus moves to another element. */
  const heldIn = useRef<HTMLElement | null>(null);
  const draw = landingSectionDrawOf(state, visit.drewFor === project);

  useEffect(() => {
    if (draw === 'line') visit.drewFor = project;
  }, [draw, project, visit]);

  // F1: in the commit that draws the line again, before anything else moves a focus the sentence took to the page.
  useLayoutEffect(() => {
    const where = heldIn.current;
    if (draw !== 'line' || where === null) return;
    heldIn.current = null;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    where.querySelector<HTMLElement>('.landing-line button')?.focus({ preventScroll: true });
  }, [draw]);

  if (lines === undefined || draw === 'nothing') return null;
  return (
    <InspectorSection id="landing-line" title="Landing" fold="landing-line">
      {draw === 'emptied' && (
        <LandingEmpty
          ref={emptyRef}
          onFocus={(e) => { heldIn.current = e.currentTarget.parentElement; }}
          onBlur={(e) => { if (e.relatedTarget !== null) heldIn.current = null; }}
        />
      )}
      {/* Kept mounted while the section stands, so a withdraw sheet it holds outlives the line (its F1). */}
      <LandingLine project={project} state={state ?? NO_LINE} onReload={lines.reload} focusFallback={emptyRef} mine={pr} />
    </InspectorSection>
  );
}

/** The state an emptied section hands the line when the poll no longer reads the project (`landingSectionDrawOf`'s edge). */
const NO_LINE: LandingCardState = { kind: 'none' };
