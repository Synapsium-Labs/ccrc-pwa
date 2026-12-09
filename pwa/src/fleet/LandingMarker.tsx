// One project's landing line as its project card shows it since desktop polish wave 216 (plan wave E3, the coordinator's
// ruling 4): one line, "N in the landing line", that opens the line itself in a sheet. The session overview card's
// Landing section draws the line too (wave 218, plan wave E2); the marker keeps a line with no open session reachable.
// L4: the words and the choice are `landingMarkerOf`'s (`landingLineView.ts`); this draws them and owns the sheet.
//
// - The sheet holds the same `LandingLine`, fed by the same poll state and reload the card is handed (the chrome's one
//   poll), so the pause control, the Withdraw doors and the fold-state key (`foldState.ts`) work as they do anywhere the
//   line is drawn. The sheet primitive gives focus back to the marker on close.
// - The line's focus fallback is inside the open sheet (fix round 1, F1): the sentence saying the line is empty, which is
//   drawn exactly when the line has gone, the one case the line falls back. The marker sits behind the sheet's scrim, so
//   a fallback there would leave the focus on the page the sheet hides.
// - The sheet outlives the line (F1's rule, carried): while it is open the marker stays drawn with the words it last
//   showed, so the sheet keeps its opener, and a re-read that empties the line says so in the sheet until the operator
//   closes it. Closed with nothing to say, the marker is gone, and the focus that fell to the page goes to the card.
import { useEffect, useRef, useState } from 'react';
import type { FocusEventHandler, ReactNode, Ref, RefObject } from 'react';
import { Button, Sheet } from '@ccrc/ui';
import { LandingLine } from './LandingLine';
import { landingMarkerOf, type LandingCardState } from './landingLineView';
import { LINE_LABEL, MARKER_EMPTY, MARKER_NAME } from './landingWords';
import './landing-line.css';

export interface LandingMarkerProps {
  project: string;
  state: LandingCardState;
  onReload?: () => void;
  /** The card's own `<section>`, focused when the sheet closes on a line a re-read emptied: the marker goes with the
   *  sheet then, so the sheet has no opener to give the focus back to (wave 5k's R6 fallback, carried). */
  focusFallback: RefObject<HTMLElement | null>;
}

/** The sentence saying a line it held has emptied, focusable from script: the line's focus fallback wherever an emptied
 *  line is still shown, the marker's open sheet (fix round 1, F1) and the overview card's Landing section (wave 218). One
 *  leaf, written once (`markup-census`). The Landing section reads where its focus goes (fix round 1, F1). */
export function LandingEmpty({ ref, onFocus, onBlur }: {
  ref: Ref<HTMLParagraphElement>;
  onFocus?: FocusEventHandler<HTMLParagraphElement>;
  onBlur?: FocusEventHandler<HTMLParagraphElement>;
}): ReactNode {
  return <p ref={ref} tabIndex={-1} className="landing-marker-empty" onFocus={onFocus} onBlur={onBlur}>{MARKER_EMPTY}</p>;
}

export function LandingMarker({ project, state, onReload, focusFallback }: LandingMarkerProps): ReactNode {
  const [open, setOpen] = useState(false);
  /** The sheet's empty-line sentence: the line's focus fallback, inside the open sheet (F1). */
  const emptyRef = useRef<HTMLParagraphElement>(null);
  const text = landingMarkerOf(state);
  /** The words the marker last showed, so an open sheet keeps its opener when a re-read empties the line. Meanwhile the
   *  view-hold key already reads no marker (`landingLineHoldPart` is `''`): the strip still drawn under the open sheet is
   *  one line, and the card is held while its sheet is open, so nothing below it moves until the sheet closes (F6). */
  const shown = useRef(text);
  if (text !== null) shown.current = text;
  /** Set as the sheet closes over an emptied line; the effect below moves the focus once the marker has gone. */
  const [closedEmpty, setClosedEmpty] = useState(0);
  useEffect(() => {
    if (closedEmpty === 0) return;
    const active = document.activeElement;
    if ((active === null || active === document.body) && focusFallback.current?.isConnected === true) {
      focusFallback.current.focus({ preventScroll: true });
    }
  }, [closedEmpty, focusFallback]);
  const close = (): void => {
    setOpen(false);
    if (text === null) setClosedEmpty((n) => n + 1);
  };
  if (text === null && !open) return null;
  const words = text ?? shown.current ?? '';
  return (
    <div className="landing-marker">
      <Button
        className="landing-marker-door"
        variant="quiet"
        size="fit"
        aria-label={MARKER_NAME(project, words)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {words}
      </Button>
      <Sheet open={open} onClose={close} title={LINE_LABEL(project)}>
        {state.kind === 'none' && <LandingEmpty ref={emptyRef} />}
        <LandingLine project={project} state={state} onReload={onReload} focusFallback={emptyRef} />
      </Sheet>
    </div>
  );
}
