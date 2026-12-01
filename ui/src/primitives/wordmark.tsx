// Wordmark — `> Overlord_`, the first item of the identity core (D-5094, spec §3.1; the rebrand to Overlord, design
// 2026-11-29 §2.1, the operator's W1).
//
// ONE PRIMITIVE, ONE ARM, BECAUSE EVERY SKIN'S BAR RENDERS IT (D-5470). The element half of D-5094's guard requires
// both shells to show the same mark, and a mark spelled once per shell is two marks that agree until one of them is
// edited. So it is built once, here, and every bar and screen draws this one arm: the `❯ ccrc` arm and the lower-case
// `overlord_` arm retired with the rename (design §2.1).
//
// THE MARK. A plain ASCII `>` (the prompt), drawn by Geist Mono, in the accent; a box gap of 0.4em; `Overlord`, capital
// O, in the primary ink; then an `_` (the cursor) in the accent, against the last letter with no gap. The whole mark is
// Geist Mono at weight 800 (`font-extrabold`, Tailwind's default: no weight token maps 800, and Geist Mono is variable
// from 100 to 900), `--fs-xl` (20px) unless a lockup sets `--wordmark-size` (`lockup.css`: a custom property, so the
// lockup's layered sheet need not out-rank a utility), `leading-none` (1). With a line height of 1, Geist Mono's capitals sit
// on the box's own middle (ascent 1005, descent 295, cap height 710, per 1000: the baseline is 0.855em down and the
// capitals' midline 0.5em), which is what lets the lockup centre the character on the capitals by centring two boxes
// (`lockup.tsx`). `not-italic normal-nums` restore what a `font:` shorthand on an ancestor resets, as `Well` and `Keycap`
// do for the same reason.
//
// `text-phosphor`, NOT `text-accent`. theme.css maps the console's `--accent` to the Tailwind key `phosphor`, because
// shadcn reserves `accent` for a muted hover surface. `text-accent` compiles to no console colour at all, so the prompt
// would render in whatever ink it inherits: the failure `wordmark.test.tsx` resolves through theme.css's `@theme` map
// rather than trusting a class string.
//
// A BOX GAP, NOT A TEXT SPACE. The prompt and the word are two flex items with a gap between them and no text node, so
// there is no wrap opportunity between them (the foundations plan's F13 item 4). The word and the cursor are one inner
// group with no gap. `nowrap` holds the mark; a caller that genuinely wants it to wrap passes `whitespace-normal`, which
// `cn` (tailwind-merge) lets win because `className` merges after the base.
//
// THE MOTION. `typed` adds `wordmark-type` to the word (width, `steps(8)` over 1.2 s, once: the operator's T2) and
// `wordmark-cursor` to the cursor, which blinks once a second, a hard cut, when the typing ends (B2). The prompt shows
// from the first frame; only the word types. Only the sign-in and splash screens pass `typed`; in every bar the word is
// whole and the cursor holds still. Reduced motion shows the whole word and a steady cursor everywhere (`wordmark.css`).
// One stylesheet, for the motion only: the mark's type, colour and gap stay utilities.
//
// Accessible text is "Overlord": the prompt and the cursor are decoration, and `aria-hidden`.
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import './wordmark.css';

export const WORDMARK =
  'inline-flex items-baseline gap-[0.4em] whitespace-nowrap'
  + ' font-mono font-extrabold text-[length:var(--wordmark-size,var(--fs-xl))] leading-none not-italic normal-nums'
  + ' text-ink-primary';

/** The word and its cursor: one group, the cursor against the last letter. */
const WORD = 'inline-flex items-baseline';

export interface WordmarkProps {
  /** Type the word once, then blink the cursor: the sign-in and splash screens only. Default false, the still mark
   *  every bar draws. */
  typed?: boolean;
  /** Placement only (a margin, a flex item's grow). The mark's type and colour are the identity core and are not a
   *  call site's to change; the lockup alone sets its size (`lockup.css`). */
  className?: string;
}

export function Wordmark({ typed = false, className }: WordmarkProps): ReactNode {
  return (
    <span data-wordmark="" className={cn(WORDMARK, className)}>
      <span aria-hidden="true" className="text-phosphor">&gt;</span>
      <span className={WORD}>
        <span className={typed ? 'wordmark-type' : undefined}>Overlord</span>
        <span aria-hidden="true" className={cn('text-phosphor', typed && 'wordmark-cursor')}>_</span>
      </span>
    </span>
  );
}
