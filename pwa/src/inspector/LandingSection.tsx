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
//   Done leaves the focus inside the card (in the phone sheet, inside the sheet). The card is keyed by the session id, so
//   the next session's card starts fresh.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useChromeLandingLinesIfMounted } from '../fleet/FleetChrome';
import { LandingLine } from '../fleet/LandingLine';
import { landingSectionDrawOf, type LandingCardState } from '../fleet/landingLineView';
import { MARKER_EMPTY } from '../fleet/landingWords';
import { InspectorSection } from './InspectorSection';

export function LandingSection({ project, pr }: { project: string; pr: number | null }): ReactNode {
  const lines = useChromeLandingLinesIfMounted();
  const state = lines?.states.get(project);
  /** Whether this section has drawn the line in this card's visit (the ruling's "once it has drawn one"). */
  const drew = useRef(false);
  /** The empty-line sentence: the line's focus fallback, inside the section. */
  const emptyRef = useRef<HTMLParagraphElement>(null);
  const draw = landingSectionDrawOf(state, drew.current);
  if (draw === 'line') drew.current = true;
  if (lines === undefined || draw === 'nothing') return null;
  return (
    <InspectorSection id="landing-line" title="Landing">
      {draw === 'emptied' && <p ref={emptyRef} tabIndex={-1} className="landing-marker-empty">{MARKER_EMPTY}</p>}
      {/* Kept mounted while the section stands, so a withdraw sheet it holds outlives the line (its F1). */}
      <LandingLine project={project} state={state ?? NO_LINE} onReload={lines.reload} focusFallback={emptyRef} mine={pr} />
    </InspectorSection>
  );
}

/** The state an emptied section hands the line when the poll no longer reads the project (`landingSectionDrawOf`'s edge). */
const NO_LINE: LandingCardState = { kind: 'none' };
