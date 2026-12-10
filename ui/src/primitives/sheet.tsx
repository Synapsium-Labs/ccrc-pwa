// Bottom sheet — vaul (shadcn's Drawer: radix dialog underneath, so focus is
// trapped and Esc dismisses) wearing the Phosphor & Ink chrome: scrim,
// spring-up panel with r-xl top corners, grabber, safe-area padded. From 900
// it is a centred dialog instead (D-5933): the same Root, re-placed by CSS.
import { Drawer } from 'vaul';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { cn } from '../lib/cn';
import { liftHeld, recordModalLayer } from '../lib/modal-layers';
import { EYEBROW } from '../lib/text';
import { SHEET_DESK_MOTION_VARS, SHEET_MOTION_VARS, VAUL_MOTION } from '../lib/motion';
import { useDesk } from '../lib/use-media-query';
import { Button } from './button';
import { CloseButton } from './close-button';

/** Where a `Sheet` draws its portal (reader mode, X6 XR1.2). On a Docs page it is the reading container's portal target, so
 *  a sheet is drawn inside the element that goes full screen, in the normal view and in reader mode alike, and is never moved
 *  or remounted as reader mode starts or ends. `null`, the default and everywhere else, keeps the portal on the body as
 *  Radix does today. */
export const SheetPortalContext = createContext<HTMLElement | null>(null);

interface SheetBaseProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  /** Mono uppercase kicker above the title, e.g. "claude is asking". Accepts an
   *  element so callers can hang a chip off it. Falsy renders no kicker line at
   *  all — an empty <p> is invisible but still spends its margin. */
  eyebrow?: ReactNode;
  className?: string;
  /** Called with a physical Escape before the sheet dismisses on it, as
   *  Radix's `onEscapeKeyDown` (vaul passes it through). `preventDefault()`
   *  keeps the sheet open; the keydown still reaches what has focus. Absent,
   *  Escape dismisses as it always has. The terminal drawer passes one so an
   *  Esc typed into its terminal goes to the session and never closes it. */
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  /** What takes the focus when the sheet opens (D-5931). Absent, or empty when the panel mounts, the panel itself
   *  takes it: never an input, so a phone's keyboard never rises unasked. A danger confirm passes its Cancel
   *  (`useCancelFirst`). The terminal drawer passes nothing: xterm focuses its own textarea when its socket opens. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Does the visible title scroll on its own (D-6325)? Default `true`: capped at 38vh with its own scroller, so a long
   *  title can never push the body out of reach. `false` drops both, and the title grows inside the one scrolling
   *  body: a surface whose question must read in full beside its options (the ask sheets) passes it, so the sheet has
   *  exactly one vertical scroller. */
  titleScroll?: boolean;
}

/** `full` and `footer` are exclusive (D-5932): the terminal drawer's glass runs to the safe-area line and has no
 *  answers to pin, so the type refuses a footer on it rather than the Sheet ignoring one. */
export type SheetProps = SheetBaseProps & (
  | {
      full?: false;
      /** The sheet's answers, PINNED (D-5932, spec §2.5): drawn after the scrolling body as a row of the panel that
       *  does not shrink, so a tall body scrolls and the answers stay in reach, at every width. It sits inside the
       *  panel's own side padding and safe-area bottom. Every confirm's `QC_ACTIONS` row goes here, never in the
       *  children. */
      footer?: ReactNode;
      /** The centred dialog's width from 900 (D-5933): `sm` 440, `md` 560 (the default), `lg` 720 px, each capped by
       *  the gutters. Below 900 every size is the full-width bottom sheet. */
      size?: SheetSize;
      stops?: never;
    }
  | {
      /** Full-height variant — the terminal drawer's chrome: a --bg-well panel
       *  rising to the safe-area line on --z-drawer, body as a flex column. The
       *  title goes screen-reader-only so the glass keeps its full height. */
      full: true;
      footer?: never;
      size?: never;
      stops?: never;
    }
  | {
      /** THE STOPS ARM (session drawer, build wave 2; spec 2026-11-30 §5.2): a bottom panel at every width with two
       *  height stops, `rest` (66 % of what shows) and `expanded` (to the safe top), a bar of title, Expand or Collapse,
       *  and Close, and one drag target, vaul's handle, which the arm reads itself. The caller owns the stop and
       *  hears every move through `onStop`; a caller that passes no `stops` gets none of this. `full`, `footer` and
       *  `size` are not part of it (`full` is the terminal's chrome and stays the terminal's). */
      stops: {
        readonly stop: 'rest' | 'expanded';
        readonly onStop: (stop: 'rest' | 'expanded') => void;
        /** `false`: only `expanded`, no Collapse, a tap on the handle does nothing (a window too short for a rest stop). */
        readonly restAllowed: boolean;
        /** The names of the bar's controls: the arm owns no words. */
        readonly labels: { readonly expand: string; readonly collapse: string; readonly close: string };
        /** Where the focus goes at close AND at unmount, asked at that moment and never read from the render that
         *  opened (it is held in a ref): an element that is still in the document takes it, `null` is the Sheet's
         *  default (the element active at open), `'nothing'` gives none back. */
        readonly returnFocus: () => HTMLElement | 'nothing' | null;
        /** Pixels the on-screen keyboard covers at the bottom, 0 when it is down. The design system cannot import the
         *  app's keyboard hook, so the caller reads it and passes it, as the terminal drawer applies its own. */
        readonly keyboardInset: number;
        /** WHO DRAWS THE BAR (native Docs reader wave 93, D-9286). Absent or `'sheet'`: the arm draws it, as it always has.
         *  `'caller'`: the arm draws no visible bar and no control of its own, so the caller draws Expand or Collapse (from
         *  `stop`, `restAllowed` and `onStop`) and Close in its own first row; the title stays the dialog's name, visually
         *  hidden; and the handle loses the panel's top padding and its own margin under it, keeping its 44 px hit area and
         *  its third of the width. `labels` are then the caller's to use. With `'caller'` the panel also provides the body's
         *  height at the rest stop as `--sheet-rest-body` (`STOPS_REST_BODY`), at both stops, so a caller sizes a part of its
         *  body by the one rest height the arm computes, keyboard inset included (native Docs reader wave 122). */
        readonly bar?: 'sheet' | 'caller';
      };
      full?: never;
      footer?: never;
      size?: never;
    }
);

export type SheetSize = 'sm' | 'md' | 'lg';

/** EVERY CLASS HERE IS WRITTEN LITERALLY (Tailwind emits only what it reads in the source). */
const DESK_WIDTH: { readonly [S in SheetSize]: string } = {
  sm: 'min-[900px]:w-[min(440px,calc(100vw-2*var(--sp-8)))]',
  md: 'min-[900px]:w-[min(560px,calc(100vw-2*var(--sp-8)))]',
  lg: 'min-[900px]:w-[min(720px,calc(100vw-2*var(--sp-8)))]',
};

/** THE DESKTOP ARM'S PLACEMENT (D-5933, spec §2.2), from CSS alone so a crossing remounts nothing: all four insets
 *  0, auto margins and a content height centre the panel, at most the viewport less two `--sp-8` gutters tall, round
 *  on every corner, on `--elev-pop`. vaul draws an `::after` under a bottom drawer (`top: 100%; height: 200%`, the
 *  panel's own ground) to cover an overscroll pull; under a centred panel it is a strip of sheet below the dialog.
 *  vaul injects that rule unlayered, so only importance removes it (the handle-ground precedent below). The motion
 *  replaces vaul's slide with the arm's fade (`theme.css`'s `sheet-pop-in`/`-out`), timed by `VAUL_MOTION`'s
 *  variables, which `SHEET_DESK_MOTION_VARS` sets at this width. */
const DESK_PANEL =
  'min-[900px]:inset-0 min-[900px]:m-auto min-[900px]:h-fit min-[900px]:max-h-[calc(100dvh-2*var(--sp-8))]'
  + ' min-[900px]:rounded-xl min-[900px]:shadow-pop min-[900px]:pt-4 min-[900px]:pb-card'
  + ' min-[900px]:after:content-none!'
  + ' min-[900px]:data-[state=open]:[animation-name:sheet-pop-in]!'
  + ' min-[900px]:data-[state=closed]:[animation-name:sheet-pop-out]!';


/** The input types that raise no keyboard when focused: a radio or a checkbox gets the focus back on every pointer (Task
 *  C38, D-8670: a switch card's radio is the opener its confirm gives the focus back to). */
const NO_KEYBOARD_INPUTS: ReadonlySet<string> = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** A field that raises a phone's keyboard when focused. */
const isTextField = (el: HTMLElement): boolean =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NO_KEYBOARD_INPUTS.has(el.type)) || el.isContentEditable;

/** A mouse or a trackpad, where focusing a field raises no on-screen keyboard. */
const finePointer = (): boolean => window.matchMedia?.('(pointer: fine)').matches === true;

/** The element that last took the focus anywhere on the page, kept by one capturing `focusin` listener that the first
 *  Sheet to mount installs (Task C38, D-8670). Read only by `droppedOpener`. */
let lastFocused: HTMLElement | null = null;
let trackingFocus = false;
function trackFocus(): void {
  if (trackingFocus || typeof document === 'undefined') return;
  trackingFocus = true;
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof HTMLElement) lastFocused = event.target;
  }, true);
}

/** THE OPENER A DISABLE DROPPED (Task C38, D-8670; review 1703). A switch card disables its fieldset while its write waits
 *  or while its confirm is open, and Chrome drops the focus of a control that becomes disabled to the page, moving it
 *  nowhere: the sheet then opens with the body focused. The control that held the focus last is the opener when it is
 *  still in the page and now disabled, because then it lost the focus to that, not to the operator going elsewhere. An
 *  enabled one is never taken back. */
function droppedOpener(): HTMLElement | null {
  const el = lastFocused;
  return el !== null && el.isConnected && el.matches(':disabled') ? el : null;
}

/** WHERE A RADIO OPENER TAKES THE FOCUS BACK (Task C38, D-8670). A switch card's confirm opens from the radio of the choice
 *  the operator picked, and a sheet closed without a write leaves the group on its reading, so that radio stays unchecked.
 *  The focus goes back to the group's checked radio, where a keyboard enters a radio group: on the tapped one, a card's
 *  keyboard preview would describe the choice declined, and Space would open the confirm again. A group with no enabled
 *  checked radio (an unmeasured reading) gives it back to the opener. */
function radioHome(el: HTMLElement): HTMLElement {
  if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || el.checked || el.name === '') return el;
  const checked = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    .find((r) => r.name === el.name && r.form === el.form && r.checked && !r.disabled);
  return checked ?? el;
}

/** What a stops arm's `returnFocus` answers (`SheetProps['stops']`), kept in a ref by `useSheetFocus`. */
type ReturnFocus = () => HTMLElement | 'nothing' | null;

/** Whether another modal layer is open while `panel` mounts (D-9224): an open dialog that is neither this panel nor holds
 *  it. Its focus trap stays live until this panel's own scope is on Radix's stack. */
function overAnOpenLayer(panel: HTMLElement): boolean {
  return [...document.querySelectorAll('[role="dialog"][data-state="open"]')].some((d) => d !== panel && !d.contains(panel));
}

/** Whether `panel` is the topmost open modal layer: the last open dialog in document order is it, holds it or is held by it. */
function topmostLayer(panel: HTMLElement): boolean {
  const open = [...document.querySelectorAll('[role="dialog"][data-state="open"]')];
  const top = open[open.length - 1];
  return top !== undefined && (top === panel || top.contains(panel) || panel.contains(top));
}

/** THE SHEET OWNS FOCUS (D-5931, spec §2.4 (b)). In on open, trapped while open (Radix's modal scope), back to the
 *  opener on close. One owner: no caller moves the focus into or out of a sheet.
 *
 *  It moves the focus at three points only: on open, on close, and back from a frame outside the sheet when the window
 *  blurs (the effect below). It never moves it otherwise while open, so a child that takes the focus later (xterm on
 *  its socket's open) keeps it. The move on open comes from one of two events:
 *  - THE PANEL MOUNTS WHILE OPEN (the returned callback ref, stable, so it fires on a mount and on nothing else).
 *    A first open mounts the panel one pass after the opening commit (Radix's `Portal` waits for a layout effect of
 *    its own), and so does every open of a sheet whose parent mounts it already open (`UpdateMoveSheet`). Child refs
 *    attach before the parent's, so `initialFocus` is already set. OVER AN OPEN SHEET (D-9224) the move waits for the
 *    panel's open autofocus event (`openAutoFocus`), which Radix fires once the new dialog's focus scope is on its
 *    stack: until then the open sheet's trap is live, and a focus moved from the ref leaves its container and is
 *    pulled back, so the sheet on top never held the focus. A sheet with none open under it moves at the ref, as
 *    before.
 *  - `open` TURNS TRUE (the effect). It runs before that mount pass, while the opener still has the focus, so it
 *    reads the opener there. On a REOPEN DURING THE CLOSE TRANSITION the closing panel is still mounted and no ref
 *    fires, so the effect moves the focus itself.
 *  Every focus passes `preventScroll`: the body is its own scroller and a Cancel at its foot must not scroll the
 *  question away (D-5610). Radix's own open focus stays suppressed (`onOpenAutoFocus` is prevented); it would pick the
 *  first tabbable, an input on the new-session and free-text sheets. Over an open sheet only its timing is used.
 *
 *  The give-back is the effect's cleanup: the dialog's trap (`trapped={open}`) is released by then, and a focus moved
 *  outside a live trap is pulled back in. Radix gives the focus back only to its own `Dialog.Trigger`, which no sheet
 *  uses. An opener that has left the document is left alone, and a disabled one ignores the call (an Ack in flight:
 *  `AckConfirm`'s effect, its parent's, runs after this one and places the focus). A text field gets it back only on a
 *  fine pointer: on a phone that would raise the keyboard unasked, and one tap on the field resumes typing.
 *
 *  THE STOPS ARM'S GIVE-BACK (`returnFocus`, a ref the caller's function is kept in): asked INSIDE the cleanup, so at
 *  a close and at an unmount alike and from the latest render, never closed over from the one that opened. `'nothing'`
 *  gives none back; an element still in the document takes it (a text field only on a fine pointer, as above); `null`,
 *  or an element that has left, is the default. */
function useSheetFocus(
  open: boolean,
  initialFocus: RefObject<HTMLElement | null> | undefined,
  returnFocus?: RefObject<ReturnFocus>,
): {
  /** The panel's callback ref: it records the panel, and moves the focus unless another sheet is open under it. */
  panelRef: (el: HTMLElement | null) => void;
  /** The panel's `onOpenAutoFocus`: Radix's own focus prevented; over an open sheet, this hook's moved here (D-9224). */
  openAutoFocus: (event: Event) => void;
} {
  const panel = useRef<HTMLElement | null>(null);
  const isOpen = useRef(open);
  isOpen.current = open;
  const target = useRef(initialFocus);
  target.current = initialFocus;
  // The opener as the focus left it for this sheet: read by whichever of the two events runs first.
  const opener = useRef<HTMLElement | null>(null);
  const focusIn = useCallback((el: HTMLElement): void => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !el.contains(active)) opener.current = active;
    const want = target.current?.current ?? null;
    (want !== null && el.contains(want) ? want : el).focus({ preventScroll: true });
  }, []);
  useEffect(() => { trackFocus(); }, []);
  // A FRAME OUTSIDE THE OPEN SHEET TAKES THE FOCUS. A click in a cross-process frame (the Docs reader's) gives that frame
  // the focus at its mousedown, and the page hears of it from the browser later: when the click has already opened a
  // sheet and the sheet has the focus, the page's blur lands on the sheet (focusout with no relatedTarget, then the
  // window's blur, with the iframe as the active element). Radix's trap lets every focusout with no relatedTarget go
  // (a tab or window switch looks the same to it), so the sheet stays open with the focus in the frame. A switch away
  // leaves the sheet's element active; only a frame outside the panel makes the iframe active. The topmost open sheet
  // alone takes it back, so a sheet under it never competes.
  // AT THE NEXT FRAME, NOT IN THE BLUR (measured in Chrome): a focus moved inside the blur handler, or in a microtask of
  // it, makes the panel the page's active element while the browser keeps the frame focused, so the keys still go to the
  // frame. One animation frame later the same focus moves the browser's too. The test is asked again there, and the
  // focus is the panel's own (`focus`, not `focusIn`, which would record the frame as the opener). Once per blur, no retry.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (): HTMLElement | null => {
      const el = panel.current;
      const active = document.activeElement;
      return el === null || !isOpen.current || !(active instanceof HTMLIFrameElement) || el.contains(active) || !topmostLayer(el) ? null : el;
    };
    let frame = 0;
    const back = (): void => {
      if (outside() === null) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { outside()?.focus({ preventScroll: true }); });
    };
    window.addEventListener('blur', back);
    return () => { window.removeEventListener('blur', back); cancelAnimationFrame(frame); };
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const el = panel.current;
    if (el !== null && el.isConnected) {
      // A reopen during the close transition: the panel is mounted already and no ref fires.
      if (!el.contains(document.activeElement)) focusIn(el);
    } else {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : droppedOpener();
    }
    const from = opener;
    return () => {
      const back = from.current;
      from.current = null;
      const asked = returnFocus?.current() ?? null;
      if (asked === 'nothing') return;
      if (asked !== null && asked.isConnected) {
        if (!(isTextField(asked) && !finePointer())) asked.focus({ preventScroll: true });
        return;
      }
      if (back === null || !back.isConnected) return;
      if (isTextField(back) && !finePointer()) return;
      radioHome(back).focus({ preventScroll: true });
    };
  }, [open, focusIn, returnFocus]);
  const panelRef = useCallback((el: HTMLElement | null): void => {
    panel.current = el;
    if (el !== null && isOpen.current && !overAnOpenLayer(el)) focusIn(el);
  }, [focusIn]);
  const openAutoFocus = useCallback((event: Event): void => {
    event.preventDefault();
    const el = panel.current;
    // The ref moved it already, or a child took it since: either way the focus is in the panel and stays (the rule
    // above: while open, the focus moves only back from an outside frame when the window blurs).
    if (el !== null && isOpen.current && !el.contains(document.activeElement)) focusIn(el);
  }, [focusIn]);
  return useMemo(() => ({ panelRef, openAutoFocus }), [panelRef, openAutoFocus]);
}

/** THE PAGE'S HIDING FOLLOWS `open` (Task C38, D-8670; PR10b's reviews). Radix hides everything outside a modal's content
 *  (`hideOthers`: `aria-hidden` plus its `data-aria-hidden` mark) from the content's mount to its unmount, and the content
 *  stays mounted through the exit animation, so a refusal's live region, or a focus a row places as the sheet leaves, sat in
 *  a hidden page and might not be announced. Radix's trap already follows `open` (`trapFocus={open}`); this makes the hiding
 *  follow it too. As the sheet turns closed with its panel still mounted, the marks Radix made are lifted; while any other
 *  open Radix dialog (`[role="dialog"][data-state="open"]`) is still mounted, only the marks over or inside the topmost
 *  one are, so the page and any dialog under that one stay hidden behind it. A reopen during
 *  the exit, where Radix hides nothing again, puts them back. An element the page hid itself is never lifted, whatever
 *  modal marked it (Task C40, D-8698; reviews 2310 F1 and F2): the `aria-hidden` package takes a node already hidden as the
 *  page's and never puts it back, so a lift would leave it announced for good. What the page hid is `recordModalLayer`'s
 *  answer (`../lib/modal-layers.ts`), read at the panel's mount, before this sheet's Radix marks anything; every other
 *  mark, this sheet's own or another modal's (the palette's, which never lifts its own, or a sheet's closed under this one),
 *  is lifted (review 2334 F1 and F2). Radix's focus guards are left too. Radix's own undo at the unmount then removes what
 *  is left, but never an `aria-hidden` it found set. One such node is left: the console reader mode hid as the page's own and
 *  released while this sheet was open, which stays hidden for the close to lift. A sheet that UNMOUNTS open is no close, so
 *  its unmount gives that node back once no open dialog stands (`liftHeld`; X6 XR fix round 2, review 4043 F1).
 *
 *  THE READ IS AT THE PANEL'S MOUNT, in its callback ref. Radix mounts a dialog's content at least one commit after `open`
 *  turns true (its portal, and for a Root that mounted closed its presence, mount first), so the ref runs in a layout
 *  phase before Radix's own passive `hideOthers` marks anything for this sheet (inferred from the installed React and
 *  Radix sources; measured in jsdom and in Chrome by its effect). Unlike a read of every hidden node (review 2323's round),
 *  the record's answer does not depend on whether a sheet closing in the same commit has lifted its marks yet. */
function useHidingFollowsOpen(open: boolean): (el: HTMLElement | null) => void {
  const panel = useRef<HTMLElement | null>(null);
  const lifted = useRef<Element[]>([]);
  // What the page hid itself, as the modal layers recorded it at this panel's mount (`recordModalLayer`).
  const pageOwn = useRef<ReadonlySet<Element>>(new Set());
  useEffect(() => {
    const el = panel.current;
    if (open) {
      // Only a reopen DURING the exit puts back what this sheet lifted: Radix's hiding is still in place then, and hides
      // nothing again. Once the panel has gone Radix hides afresh, and a node put back before it would read as hidden by
      // the page itself, which Radix's undo never clears. Only a node a modal still marks is put back (Task C42, D-8714;
      // review 2343 F3): the mark of another modal lifted here may have gone since (the palette's, once its exit ends and
      // its undo runs), and a node put back with no mark is lifted by no close and cleared by no undo.
      if (el !== null && el.isConnected) {
        for (const node of lifted.current) {
          if (node.isConnected && node.hasAttribute('data-aria-hidden')) node.setAttribute('aria-hidden', 'true');
        }
      }
      lifted.current = [];
      return;
    }
    if (el === null || !el.isConnected) return;
    // An open dialog still under this one (a confirm stacked on a sheet) keeps the page hidden: then only the topmost such
    // dialog is lifted, the marks over it and any inside it (a live region there makes Radix mark the dialog's children,
    // not the dialog), so it is announced from the moment this one starts to close, and a dialog under it stays hidden
    // (review 2272 F1, F2; review 2287 L1-1, L1-2). Each sheet's portal is appended to the body as it opens, so the last
    // open dialog in document order is the topmost.
    const top = [...document.querySelectorAll('[role="dialog"][data-state="open"]')].filter((d) => d !== el).at(-1);
    const marked = [...document.querySelectorAll('[data-aria-hidden="true"][aria-hidden="true"]')]
      .filter((node) => !pageOwn.current.has(node) && !node.hasAttribute('data-radix-focus-guard') && !node.contains(el))
      .filter((node) => top === undefined || node.contains(top) || top.contains(node));
    for (const node of marked) node.removeAttribute('aria-hidden');
    lifted.current = marked;
  }, [open]);
  // THE UNMOUNT'S LIFT (X6 XR fix round 2, review 4043 F1). A sheet that unmounts while open lifts nothing above (`open` never
  // turns false), and reader mode may have ended behind it, leaving the console hidden for it (`releaseAsPage`). The passive
  // cleanup runs after the panel has left the document, so this sheet's own dialog no longer counts as open there. An unmount
  // while another dialog is open lifts nothing: the lift looks for no open dialog at all. StrictMode's simulated unmount lifts
  // nothing from behind an open dialog for the same reason. For a sheet portaled into the reading container (every Docs body sheet,
  // the only kind reader mode can hand to) that dialog includes the sheet's own panel, which is then still in the document and
  // open; a body-portaled sheet draws its panel one commit after its mount (Radix's portal), so at its simulated unmount only
  // another open dialog holds the lift back (review 4052 A2).
  useEffect(() => liftHeld, []);
  return useCallback((el: HTMLElement | null): void => {
    if (el !== null) pageOwn.current = recordModalLayer(el);
    panel.current = el;
  }, []);
}

/** SHIFT+TAB PRESSED FIRST STAYS IN THE SHEET (Task C38, D-8670; PR10b's reviews). The Sheet focuses its panel before
 *  Radix's trap listens, so the trap has no last focus to pull a stray one back to, and its own keydown wraps only from the
 *  first tabbable: from the panel itself the browser's Shift+Tab left the dialog for the page. From the panel, Shift+Tab
 *  goes to the last tabbable inside it; Tab already goes to the first by document order. */
const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), '
  + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function onPanelKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab' || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target !== event.currentTarget) return;
  const inside = [...event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.closest('[hidden], [inert]') === null);
  event.preventDefault();
  inside.at(-1)?.focus();
}

/** THE SHEET: one of two renders, chosen by whether the caller passed `stops`. Every Sheet that passes none is
 *  `PlainSheet`, which is the Sheet this file has always been, untouched (spec A9: the stops arm changes no other Sheet's
 *  defaults, classes, layers, `handleOnly` or `repositionInputs`); the arm that does is `StopsSheet`, below. */
export function Sheet(props: SheetProps): ReactNode {
  return props.stops === undefined ? <PlainSheet {...props} /> : <StopsSheet {...props} stops={props.stops} />;
}

function PlainSheet({
  open,
  onClose,
  children,
  title,
  eyebrow,
  full,
  className,
  onEscapeKeyDown,
  initialFocus,
  footer,
  size = 'md',
  titleScroll = true,
}: SheetProps): ReactNode {
  const portalContainer = useContext(SheetPortalContext);
  const { panelRef: focusRef, openAutoFocus } = useSheetFocus(open, initialFocus);
  const hidingRef = useHidingFollowsOpen(open);
  const panelRef = useCallback((el: HTMLElement | null): void => { focusRef(el); hidingRef(el); }, [focusRef, hidingRef]);
  // THE ARM IS CHOSEN BY WIDTH, NEVER BY SKIN (D-5933; the skins spec §5.3). One reading turns the grabber and the
  // drag off and draws the ✕; the layout is CSS's. Nothing is keyed on it, so a crossing keeps every child's state.
  // The full variant (the terminal drawer) is the same at every width.
  const atDesk = useDesk();
  const desk = atDesk && !full;
  // The visible title rides INSIDE the scroller, above the children it heads.
  // Outside it, the header row is flex-none and uncapped while only the body
  // scrolls — so a long title (a real AskUserQuestion runs to ~15 lines on a
  // phone) squeezes the body toward zero and, on a landscape viewport, leaves
  // nothing scrollable to reach the options with. Inside, question and options
  // scroll as one.
  const inBody = !full && Boolean(title);
  const heading = (
    <Drawer.Title
      className={
        inBody
          ? // `anywhere` because the title is dynamic: paths, URLs and
            // snake_case identifiers included, and the panel is position:fixed
            // with nothing to clip against. Capped at 38vh so a long question
            // can never push the options out of reach (`titleScroll={false}` drops the cap: the title then grows inside
            // the body, the one scroller).
            cn('sheet-title', titleScroll && 'max-h-[38vh]', 'flex-none', titleScroll && 'overflow-y-auto', 'mb-4 font-ui text-lg font-semibold leading-tight text-ink-primary [overflow-wrap:anywhere]', desk && 'pe-10')
          : 'sr-only'
      }
    >
      {title ?? 'Sheet'}
    </Drawer.Title>
  );
  return (
    <Drawer.Root
      open={open}
      // THE FULL VARIANT GIVES THE PANEL'S DRAG BACK TO ITS CONTENT. Every
      // other sheet holds a list that vaul's own scroll detection handles, so
      // a downward swipe anywhere is a dismissal and should stay one. The
      // terminal is not a list: its glass owns the wheel and the touch drag
      // (that is the whole of the history this drawer exists to reach), and a
      // panel that also claims the gesture wins it — measured on a phone, a
      // swipe over the console collapsed the drawer instead of scrolling it.
      // `handleOnly` leaves exactly one place that drags the panel: the
      // grabber, which is why it becomes a real `Drawer.Handle` below.
      // THE DESKTOP ARM HAS NO DRAG AT ALL (D-5933): `handleOnly` with no
      // handle rendered leaves vaul nothing to drag. The ✕, Escape and the
      // scrim close it.
      handleOnly={full || desk}
      // THE KEYBOARD IS COUNTED ONCE. vaul's `repositionInputs` shrinks the panel
      // to the visual viewport whenever a textarea has focus, and the terminal
      // already pads its own bottom by the keyboard's height (`useKeyboardInset`,
      // the discipline the session screen shares). Both at once subtract the
      // keyboard twice: measured on an Android phone (Chrome 155, a 792px layout
      // viewport, a 444px visual one), the glass collapsed to zero rows and the
      // input box the operator was typing into left the screen. The full variant
      // keeps the app's inset; every other sheet keeps vaul's
      // (`sheet-keyboard-once.test.tsx`).
      repositionInputs={!full}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Drawer.Portal container={portalContainer}>
        <Drawer.Overlay
          // The scrim fades on vaul's keyframes at the panel's pace (D-5930).
          className={cn('sheet-scrim fixed inset-0 z-sheet bg-scrim', VAUL_MOTION, SHEET_MOTION_VARS, !full && SHEET_DESK_MOTION_VARS)}
          data-testid="sheet-overlay"
          onClick={onClose}
        />
        <Drawer.Content
          ref={panelRef}
          // Focusable from script only, and named by its title (Radix's `aria-labelledby`): the panel is what takes
          // the focus when nothing else is asked for (D-5931).
          tabIndex={-1}
          aria-describedby={undefined}
          onEscapeKeyDown={onEscapeKeyDown}
          onKeyDown={onPanelKeyDown}
          // Radix's own open focus stays off; the focus is `useSheetFocus`'s, never this event's (D-5931). Over an open
          // sheet the hook moves it at this event's time (D-9224).
          onOpenAutoFocus={openAutoFocus}
          className={cn(
            // NO z-index HERE, on purpose: each arm states its own. `z-sheet` and
            // `z-drawer` are custom utilities cn() cannot tell apart, so both
            // survived on the full panel and the alphabetical emit order of Tailwind
            // let `z-sheet` (40) win — the terminal drawer sank to the level of
            // the sheets it is meant to sit above (main: 50).
            // `outline-none!` is IMPORTANT because the panel takes the focus (D-5931): after a keyboard open Chrome
            // marks it `:focus-visible`, and the app's page-wide `:focus-visible` ring is unlayered, so it beats a
            // layered utility. A ring round the whole panel says nothing; the panel is a container, not a control.
            'sheet-panel fixed inset-x-0 bottom-0 flex flex-col outline-none!',
            // vaul slides the panel with KEYFRAMES, which no transition utility
            // reaches: retimed that way it slid for vaul's own half second, and
            // under reduced motion too. 'lib/motion.ts' puts the keyframes on the
            // tokens (D-5930): the entrance springs on --dur-sheet, the exit
            // leaves swiftly on --dur-slow, and both are 1ms under reduce. The
            // same helper retimes vaul's inline drag transition (the snap-back
            // after a short drag), which the old utilities had covered.
            VAUL_MOTION,
            SHEET_MOTION_VARS,
            full
              ? // The panel becomes the well itself: dark glass in BOTH themes,
                // stacked above ordinary sheets. Horizontal padding drops to
                // zero — the terminal runs to the glass edge. It keeps the
                // r-xl top corners and the lift shadow of every sheet: on main,
                // `.sheet-panel--full` only re-stated height, ground, padding
                // and z-index over `.sheet-panel`, so it inherited both.
                'sheet-panel--full z-drawer h-[calc(100dvh-var(--safe-top)-var(--sp-6))] rounded-t-xl bg-well shadow-sheet px-0 pt-2 pb-[calc(var(--sp-2)+var(--safe-bottom))]'
              : // The sides pad with the card role (D-5093, Task 14b): 16px in
                // Refined, the --sp-4 it used before, and 12px in Instrument.
                cn(
                  'z-sheet max-h-[calc(100dvh-var(--sp-12)-var(--safe-top))] rounded-t-xl bg-sheet shadow-sheet px-card pt-2 pb-[calc(var(--sp-4)+var(--safe-bottom))]',
                  SHEET_DESK_MOTION_VARS,
                  DESK_PANEL,
                  DESK_WIDTH[size],
                ),
            className,
          )}
        >
          {/* On-well furniture restates itself in the well's ink so it survives
              the dark glass in the light theme too.

              A DECORATIVE BAR CANNOT BE THE ONE THING THAT DRAGS. With
              `handleOnly` above, the full sheet's only drag target is this
              element, so it becomes vaul's own handle: that carries the
              pointer wiring and an invisible hit area larger than the 4px bar
              a thumb would otherwise have to find. The plain div stays for
              every other sheet, where the whole panel is still the drag target
              and the bar is only a hint. */}
          {/* THE GROUND OF THE HANDLE IS IMPORTANT (`!`) BECAUSE THE ONE vaul
              INJECTS IS UNLAYERED: `[data-vaul-handle]{background:#e2e2e4; …}`
              at runtime, outside every layer, and an unlayered rule beats
              these layered utilities — the grabber went near-white on the
              dark glass. On main `.sheet-panel--full .sheet-grabber` won on
              specificity; a utility can only win on importance. `mt-1` is the
              top margin of the base grabber, which the full variant kept on main. */}
          {full
            ? <Drawer.Handle
                aria-hidden="true"
                className="sheet-grabber mx-auto mt-1 mb-2 h-1 w-9 flex-none rounded-full bg-ink-on-well/30!"
              />
            : desk
              ? // The dialog's close (D-6033), at the top right over the head of the body; the title and the eyebrow pad
                // clear of it at this width.
                <CloseButton className="sheet-close absolute right-2 top-2" onClick={onClose} />
              : <div
                  aria-hidden="true"
                  className="sheet-grabber mx-auto mt-1 mb-4 h-1 w-9 flex-none rounded-full bg-edge-strong"
                />}
          {eyebrow ? (
            <p
              className={cn(
                `sheet-eyebrow mb-2 flex-none ${EYEBROW} [overflow-wrap:anywhere]`,
                full ? 'px-4 text-ink-on-well/55' : 'text-ink-tertiary',
                desk && 'pe-10',
              )}
            >
              {eyebrow}
            </p>
          ) : null}
          {inBody ? null : heading}
          {/* A box that scrolls on one axis clips on both, so the scrolling
              body is a clip edge at its sides, flush with every full-width
              row, and `FOCUS_RING` draws 4px outside its control (2px outline,
              2px offset). `px-1 -mx-1` moves the clip edge out by that reach
              and leaves the content box where it was (D-5495,
              `pwa/test/sheet-ring-room.test.tsx`). */}
          <div
            className={cn(
              'sheet-body min-h-0',
              full ? 'flex flex-1 flex-col overflow-hidden' : '-mx-1 px-1 overflow-y-auto overscroll-contain',
            )}
          >
            {inBody ? heading : null}
            {children}
          </div>
          {/* THE FOOTER IS NOT IN THE BODY (D-5932). The panel is a column capped below the viewport and the body may
              shrink below its content (`min-h-0`) and scrolls what it lost; this row may not shrink, so the answers
              stay inside the panel however tall the body is. The panel's `px-card` and safe-area `pb` are its side
              padding and bottom; `pt-4` parts it from the body's last line.
              A ROW THAT MAY NOT SHRINK NEEDS ITS OWN CEILING (D-6030): uncapped, a tall footer (the resume sheet's
              five reclaim controls) took the whole panel in a landscape phone and left the body, title and question
              0px. Past half the viewport its rows scroll inside `.sheet-footer-rows`, which sits below the `pt-4` gap
              so a half-scrolled row never butts against the body's clip edge, and moves its own clip edge out by the
              focus ring's reach on all four sides (`-m-1 p-1`, as the body does at its sides). */}
          {footer != null && footer !== false && !full ? (
            <div className="sheet-footer flex-none pt-4">
              <div className="sheet-footer-rows max-h-[50dvh] -m-1 p-1 overflow-y-auto overscroll-contain">{footer}</div>
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** The rest stop's share of the visible height (spec §5.2): 66 %, rounded to a whole px, of the window's height less the
 *  keyboard's inset. Exported, the one definition: a caller that asks whether rest is too short reads it from here. */
export const SHEET_REST_SHARE = 0.66;
/** The custom property a stops panel with the caller's bar provides: its body's height at the rest stop (see `bar`). */
const STOPS_REST_BODY = '--sheet-rest-body';
/** A gesture that moved at most this many px (vertically, at its farthest) is still a tap; past it the click that follows
 *  a mouse drag is the drag's end. */
const TAP_MOVE_PX = 10;
/** A release this far (px) past its press, in the stop's direction, moves the stop: up from rest, down from expanded. */
const STOP_DRAG_PX = 40;
/** The handle's classes after its name and its margin (the margin is the arm's bar's alone, D-9286): 44 px tall, a third of the
 *  panel wide, and the visible bar its `::before`. */
const STOPS_HANDLE = "h-tap! w-1/3! flex-none touch-none overscroll-contain bg-transparent! before:absolute before:left-1/2 before:top-1/2 before:h-1 before:w-9 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-edge-strong before:content-['']";

/** THE STOPS ARM (session drawer, build wave 2; spec 2026-11-30 §5.2, plan Task 2.0 Step 3 and Task 2.4). A bottom panel at
 *  every width (never the centred desk arm) on `z-sheet` (never `z-drawer`), sized by its own `height` between two stops.
 *  It is its own render, not a branch of `PlainSheet`, so no other Sheet's code path or class changes with it.
 *
 *  VAUL KEEPS: the modal, the portal, the focus trap, the scrim (no snap points: it stays at its opacity at both stops)
 *  and, AT REST, the close drag. THE ARM READS THE HANDLE ITSELF, because vaul 1.1.2 does nothing on a handle tap without
 *  snap points, never starts an upward drag on an untranslated panel, and closes on a downward release before any root
 *  callback could turn that into a move to rest. Capture-phase pointer handlers on the handle measure every gesture; the
 *  handle's `onClick` (replacing vaul's) is the tap, ignored when the gesture moved past `TAP_MOVE_PX`.
 *  - AT REST (and with no rest stop allowed) the arm passes NO `onPointerDown` or `onPointerMove` KEY, not even
 *    `undefined`, because the handle spreads a caller's props after its own and a key's presence replaces vaul's: so vaul
 *    keeps its press and its close drag, and an upward drag is the arm's alone (to expanded).
 *  - AT EXPANDED it passes its own, which replace vaul's: vaul never presses, so it cannot close from there, and a
 *    downward release goes to rest. Pointer capture is taken here, since vaul's `onPress` is not run.
 *
 *  THE HEIGHT TRANSITION. vaul writes an inline `transition: transform …` from the first drag on, and its own unlayered
 *  `[data-vaul-drawer]` rule says the same before it, so a transition class that is not important never animates a height.
 *  `[transition-property:transform,height]!` is important and lists BOTH, so vaul's transform transition survives; the
 *  duration and the curve are `VAUL_MOTION`'s important longhands, on the `--dur-*` tokens (1 ms under reduced motion).
 *
 *  THE KEYBOARD. `repositionInputs` is off (vaul cannot see focus inside a sandboxed frame): the caller passes the inset,
 *  the panel's bottom sits on it and both heights shrink by it, at the same stop. */
function StopsSheet({
  open,
  onClose,
  children,
  title,
  eyebrow,
  className,
  onEscapeKeyDown,
  initialFocus,
  stops,
}: SheetProps & { stops: NonNullable<SheetProps['stops']> }): ReactNode {
  const { onStop, restAllowed, labels, returnFocus, keyboardInset } = stops;
  // The caller draws the bar's controls (D-9286): none here, and no padding around the handle that only the bar needed.
  const callerBar = stops.bar === 'caller';
  const portalContainer = useContext(SheetPortalContext);
  // Held in a ref, written every render and read in the give-back's cleanup (`useSheetFocus`): never the open render's.
  const giveBack = useRef(returnFocus);
  giveBack.current = returnFocus;
  const { panelRef: focusRef, openAutoFocus } = useSheetFocus(open, initialFocus, giveBack);
  const hidingRef = useHidingFollowsOpen(open);
  const panelRef = useCallback((el: HTMLElement | null): void => { focusRef(el); hidingRef(el); }, [focusRef, hidingRef]);
  // With no rest stop allowed there is one stop, whatever was asked.
  const stop = restAllowed ? stops.stop : 'expanded';

  // The window's height, followed while open: `resize` and the visual viewport's (a phone's bars, a rotation).
  const [windowHeight, setWindowHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    if (!open) return undefined;
    const read = (): void => { setWindowHeight(window.innerHeight); };
    read();
    window.addEventListener('resize', read);
    const visual = window.visualViewport;
    visual?.addEventListener('resize', read);
    return () => {
      window.removeEventListener('resize', read);
      visual?.removeEventListener('resize', read);
    };
  }, [open]);
  const restPx = Math.round(SHEET_REST_SHARE * (windowHeight - keyboardInset));
  const height = stop === 'rest' ? `${restPx}px` : `calc(100dvh - var(--safe-top) - var(--sp-6) - ${keyboardInset}px)`;
  // THE REST BODY'S HEIGHT, provided once (native Docs reader wave 122): with the caller's bar the body starts directly under the
  // handle (`h-tap`), and the panel pads only its bottom (`--safe-bottom`), so at rest the body is the rest height less those two.
  // Under the arm's own bar the bar's height is its words', which this cannot know, so it is provided with the caller's bar only.
  const restBody = callerBar ? { [STOPS_REST_BODY]: `calc(${restPx}px - var(--tap-min) - var(--safe-bottom, 0px))` } : {};

  // One gesture on the handle at a time: where it began and how far it strayed, and the farthest of the last one for the
  // click that may follow it.
  const gesture = useRef<{ startY: number; farthest: number } | null>(null);
  const lastFarthest = useRef(0);
  // WHILE A HANDLE GESTURE IS LIVE THE BODY TAKES NO POINTER: a sandboxed frame in the body (the Docs reader) swallows the
  // pointer once it crosses into it, even under pointer capture, so a drag from expanded that ends over the document never
  // saw its release (measured in Chrome, build wave 2 Task 2.7). With the body out of the hit test the pointer stays on the
  // panel, whose captured handle keeps every move and the release. Set on the element itself, never through state: a render
  // in the middle of a gesture would have vaul measure the panel at expanded, where it must never press.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const setDragging = (on: boolean): void => {
    const el = bodyRef.current;
    if (el === null) return;
    el.style.pointerEvents = on ? 'none' : '';
    if (on) el.setAttribute('data-dragging', '');
    else el.removeAttribute('data-dragging');
  };
  const onDown = (event: ReactPointerEvent<HTMLElement>): void => {
    gesture.current = { startY: event.clientY, farthest: 0 };
    lastFarthest.current = 0;
    setDragging(true);
  };
  const onMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const g = gesture.current;
    if (g !== null) g.farthest = Math.max(g.farthest, Math.abs(event.clientY - g.startY));
  };
  const onUp = (event: ReactPointerEvent<HTMLElement>): void => {
    const g = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (g === null) return;
    const dy = event.clientY - g.startY;
    lastFarthest.current = Math.max(g.farthest, Math.abs(dy));
    if (!restAllowed) return;
    if (stop === 'rest' && dy <= -STOP_DRAG_PX) onStop('expanded');
    else if (stop === 'expanded' && dy >= STOP_DRAG_PX) onStop('rest');
  };
  const onCancel = (): void => {
    const g = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (g !== null) lastFarthest.current = g.farthest;
  };
  const onTap = (): void => {
    const farthest = lastFarthest.current;
    lastFarthest.current = 0;
    if (farthest > TAP_MOVE_PX || !restAllowed) return;
    onStop(stop === 'rest' ? 'expanded' : 'rest');
  };
  // AT EXPANDED ONLY: these two keys replace vaul's press and move (see above). Spread, so at rest the keys do not exist.
  const ownPress = restAllowed && stop === 'expanded'
    ? {
        onPointerDown: (event: ReactPointerEvent<HTMLElement>): void => {
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a pointer that has already ended */ }
        },
        onPointerMove: (): void => undefined,
      }
    : {};

  return (
    <Drawer.Root
      open={open}
      handleOnly
      repositionInputs={false}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Drawer.Portal container={portalContainer}>
        <Drawer.Overlay
          className={cn('sheet-scrim fixed inset-0 z-sheet bg-scrim', VAUL_MOTION, SHEET_MOTION_VARS)}
          data-testid="sheet-overlay"
          onClick={onClose}
        />
        <Drawer.Content
          ref={panelRef}
          tabIndex={-1}
          aria-describedby={undefined}
          onEscapeKeyDown={onEscapeKeyDown}
          onKeyDown={onPanelKeyDown}
          onOpenAutoFocus={openAutoFocus}
          data-sheet-stops=""
          data-stop={stop}
          // The height and the bottom are the panel's own, never a transform (vaul owns the transform).
          style={{ height, bottom: `${keyboardInset}px`, ...restBody }}
          className={cn(
            'sheet-panel fixed inset-x-0 bottom-0 z-sheet flex flex-col outline-none!',
            VAUL_MOTION,
            SHEET_MOTION_VARS,
            '[transition-property:transform,height]!',
            callerBar ? 'rounded-t-xl bg-sheet shadow-sheet px-card pb-[var(--safe-bottom)]' : 'rounded-t-xl bg-sheet shadow-sheet px-card pt-2 pb-[var(--safe-bottom)]',
            className,
          )}
        >
          {/* THE ONE DRAG TARGET: vaul's own handle (aria-hidden, no tabindex), 44 px tall and a third of the panel wide.
              vaul's unlayered rule sizes and paints it (5 px, 32 px wide, a light ground), so each of these is important;
              the visible bar is its `::before`. `touch-action: none` leaves every touch on it to the pointer events. */}
          <Drawer.Handle
            className={callerBar ? `sheet-stops-handle ${STOPS_HANDLE}` : `sheet-stops-handle mb-1 ${STOPS_HANDLE}`}
            onPointerDownCapture={onDown}
            onPointerMoveCapture={onMove}
            onPointerUpCapture={onUp}
            onPointerCancelCapture={onCancel}
            // A release that never reached the handle (lost outside the window) still ends the gesture, so the body never
            // stays out of the hit test.
            onLostPointerCaptureCapture={onCancel}
            onClick={onTap}
            {...ownPress}
          />
          {callerBar ? (
            // The caller's bar (D-9286): the dialog keeps its name, drawn for assistive technology only.
            <Drawer.Title className="sheet-title sr-only">{title ?? 'Sheet'}</Drawer.Title>
          ) : (
            <div className="sheet-stops-bar flex flex-none items-center gap-2 pb-2">
              <div className="min-w-0 flex-1">
                {eyebrow ? <p className={`sheet-eyebrow mb-1 ${EYEBROW} text-ink-tertiary [overflow-wrap:anywhere]`}>{eyebrow}</p> : null}
                <Drawer.Title className="sheet-title line-clamp-2 font-ui text-lg font-semibold leading-tight text-ink-primary [overflow-wrap:anywhere]">
                  {title ?? 'Sheet'}
                </Drawer.Title>
              </div>
              {restAllowed
                ? (
                  <Button variant="ghost" size="fit" onClick={() => { onStop(stop === 'rest' ? 'expanded' : 'rest'); }}>
                    {stop === 'rest' ? labels.expand : labels.collapse}
                  </Button>
                )
                : null}
              <CloseButton label={labels.close} onClick={onClose} />
            </div>
          )}
          <div ref={bodyRef} className="sheet-body -mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-1">
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
