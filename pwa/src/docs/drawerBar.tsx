// The session document drawer's own controls, drawn in the Docs head's first row (native Docs reader wave 93, D-9286; spec
// 2026-11-30 §5.2 as amended by wave 93): Previous at its start, Expand or Collapse and Close at its end. The Sheet's `stops` arm
// draws no bar of its own in the drawer (`bar: 'caller'`), so these are the drawer's one copy of each, and the head's row, which
// already holds the page's name as its last crumb, is the drawer's line one.
//
// THE ONE WAY A HEAD LEARNS IT IS IN THE DRAWER. `DocsDrawer` provides `DrawerBarContext`; nothing else does. A head that reads a
// value draws the lead and the tail and keys the drawer's line two on it; a head that reads `null` (the Docs page) draws what it
// always drew. The screen's own `surface` prop stays the screen's (its reader mode, its outside door): no decision reads both.
//
// The lead and the tail read the context themselves and draw nothing without one, so a head form draws them unconditionally and
// the Docs page's DOM is what it was. Below 600 px (`compact`, the head's own width class, which the drawer measures with
// `DOCS_COMPACT_QUERY`, spelled once, in DocsHead.tsx, and hands over in the value) Previous and Expand or Collapse draw an icon, each with its word as its accessible name and its title (D-9288), so
// the row keeps room for the page's label. Previous's glyph is a step back through the drawer's documents, never the head's
// back chevron, which goes up a level. Close is the design system's close at every width. None of the three ever folds.
//
// Ring L4 delivery: the context and three controls; the words are `docsDrawerWords.ts`'s.
import { createContext, useContext, useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Button, CloseButton, Icon, type IconName } from '@overlord/ui';
import { DRAWER_WORDS } from './docsDrawerWords';

/** What the drawer hands its head: each control's act, or `null` where the control is not drawn. */
export interface DrawerBar {
  /** One step back through the documents opened in this drawer; `null`: there is none to go back to. */
  readonly previous: (() => void) | null;
  /** Previous was pressed with the focus on it and this is the page it stepped to: the Previous drawn here takes the focus. */
  readonly previousFocus: boolean;
  /** The stop and its toggle; `null`: the window is too short for a rest stop, so the drawer is expanded and offers neither. */
  readonly stop: { readonly at: 'rest' | 'expanded'; readonly toggle: () => void } | null;
  /** Closes the drawer. */
  readonly close: () => void;
  /** Below the Docs compact width: Previous and Expand or Collapse draw icons. */
  readonly compact: boolean;
}

/** `null`, the default, has one meaning: this head is not in the drawer. */
export const DrawerBarContext = createContext<DrawerBar | null>(null);

/** The drawer's bar for a head, or `null` on the Docs page. */
export function useDrawerBar(): DrawerBar | null {
  return useContext(DrawerBarContext);
}

/** A bar control's face: its word at a desk width; below 600 px its icon, with the word as name and title. Each face's class
 *  is a ternary of literal strings, one arm per kind, so the Button line-height scan reads every class this draws. */
function BarButton(p: {
  readonly word: string; readonly icon: IconName; readonly compact: boolean; readonly kind: 'previous' | 'stop'; readonly onClick: () => void;
  readonly buttonRef?: Ref<HTMLButtonElement>;
}): ReactNode {
  if (!p.compact) {
    return (
      <Button ref={p.buttonRef} variant="ghost" size="fit" className={p.kind === 'previous' ? 'docs-drawer-previous flex-none' : 'docs-drawer-stop flex-none'} onClick={p.onClick}>
        {p.word}
      </Button>
    );
  }
  return (
    <Button
      ref={p.buttonRef} variant="ghost" size="fit"
      className={p.kind === 'previous' ? 'docs-drawer-previous flex-none min-w-tap px-0' : 'docs-drawer-stop flex-none min-w-tap px-0'}
      aria-label={p.word} title={p.word} onClick={p.onClick}
    >
      <Icon name={p.icon} size={20} />
    </Button>
  );
}

/** Previous, the row's first control, drawn only in the drawer and while there is a document to go back to. */
export function DrawerBarLead(): ReactNode {
  const bar = useDrawerBar();
  if (bar === null || bar.previous === null) return null;
  return <PreviousButton compact={bar.compact} focus={bar.previousFocus} onClick={bar.previous} />;
}

/** Previous itself. Pressed with the focus on it while history remains, it is drawn again for the page it stepped to (below
 *  600 px the head is drawn anew for each page), and that Previous takes the focus as it mounts, so a keyboard keeps its place. */
function PreviousButton(p: { readonly compact: boolean; readonly focus: boolean; readonly onClick: () => void }): ReactNode {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (p.focus && document.activeElement !== ref.current) ref.current?.focus();
  }, [p.focus]);
  return <BarButton buttonRef={ref} word={DRAWER_WORDS.previous} icon="undo-2" compact={p.compact} kind="previous" onClick={p.onClick} />;
}

/** Expand or Collapse, then Close, the row's last controls, drawn only in the drawer. Expand and Collapse are one button whose word
 *  changes, so a keyboard that pressed it keeps the focus on it. */
export function DrawerBarTail(): ReactNode {
  const bar = useDrawerBar();
  if (bar === null) return null;
  const { stop, close } = bar;
  return (
    <span className="docs-drawer-tail">
      {stop !== null && (
        <BarButton
          word={stop.at === 'rest' ? DRAWER_WORDS.expand : DRAWER_WORDS.collapse}
          icon={stop.at === 'rest' ? 'maximize-2' : 'minimize-2'}
          compact={bar.compact} kind="stop" onClick={stop.toggle}
        />
      )}
      <CloseButton label={DRAWER_WORDS.close} className="docs-drawer-close flex-none" onClick={close} />
    </span>
  );
}
