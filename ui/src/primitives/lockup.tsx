// Lockup — the character and the wordmark set together as one unit: L1, the bare character to the left of
// `> Overlord_`, with no tile behind it (the rebrand to Overlord, design 2026-11-29 §2.2; the operator's L1).
//
// THE GEOMETRY IS THIS FILE'S AND `lockup.css`'s, NOT A CALLER'S. The character is 1.6 times the type size (32 px
// beside 20 px, 64 beside 40, 128 beside 80), so it lands on the art's whole scales of 1, 2 and 4, and 0.4 times the
// type size stands between the two (the prompt's own gap). The box is the character's height and the word is centred in
// it; the wordmark's box is one line of Geist Mono at line height 1, whose capitals' midline is the box's own middle
// (`wordmark.tsx`), so the character's centre sits on the capitals' midline, and every offset (0.3 times the type size)
// is a whole pixel at 20, 40 and 80.
//
// THE CHARACTER IS THE CALLER'S, so a bar keeps the one mark it has. In the bars it is the `FaceMark` there today,
// which wears the console's mood and names it: one mark, not a second, static one beside it (§2.2). On the sign-in and
// splash screens the caller passes a `Character` in the chosen character's still neutral face. The face may sit inside
// a wrapper (an `aria-hidden` span where the word alone names the place); `lockup.css` sizes the `.chr` it finds.
//
// THE SIZE IS A PLACE, NOT A NUMBER. `bar` is every bar's: 20 px type and a 32 px character, at every width. `title`
// (the sign-in screen) takes 40 px type from 384 px wide, where the 336 px lockup fits inside the cover's 24 px
// padding; `hero` (the splash) takes 80 px as well from 720 px wide, where the 672 px lockup fits. Below 384 px both
// stay at 20, so nothing wraps or overflows at 320.
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Wordmark } from './wordmark';
import './lockup.css';

export type LockupSize = 'bar' | 'title' | 'hero';

export interface LockupProps {
  /** The character, drawn by the caller: the bar's live `FaceMark`, or a `Character` on the sign-in and splash
   *  screens. */
  face: ReactNode;
  /** Type the word, then blink the cursor (`Wordmark`'s `typed`): the sign-in and splash screens only. */
  typed?: boolean;
  /** Where the lockup stands: `bar` (default), `title` or `hero`. */
  size?: LockupSize;
  /** Placement only. */
  className?: string;
}

// THE FACE STANDS OUT OF FLOW, IN THE LOCKUP'S PADDING (`lockup.css`), so the word is the box's only in-flow item and the
// lockup's baseline is always the word's: in flow, the picture's bottom edge became the lockup's baseline and lifted it
// 6.5 px in a row aligned on the text baseline (the fleet head's, measured at 500 px). The face comes first in the DOM, as
// it is drawn, so assistive tech reads the face's name, then the word.
export function Lockup({ face, typed = false, size = 'bar', className }: LockupProps): ReactNode {
  return (
    <span data-lockup={size} className={cn('lockup', className)}>
      {face}
      <Wordmark typed={typed} />
    </span>
  );
}
