// A Docs tab's link back to the console (desktop polish wave 174): the tab bar's one link at a desk (below it the frame draws
// no bar, fix round 3), and the failed-render fallback's way out in a Docs tab (fix round 1, A1), so both go to one place,
// the console's root, by one rule.
//
// A LINK THAT STANDS ALONE IS A CONTROL (fix round 1, A3): an anchor wearing the ghost button (`GHOST_ANCHOR`), which
// carries the button's tap floor, never the inline `TextLink`. It is an ordinary in-app anchor at every width
// (`useTabLink`): its address is the console's root, a plain click moves THIS tab there (which is then the console for good,
// so Browser Back stays inside it), a modified or middle click is the browser's, and its name is its visible word.
import type { ReactNode } from 'react';
import { cn } from '@overlord/ui';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { CONSOLE_ROOT } from '../lib/docTab';
import { useTabLink } from '../lib/useTabLink';

export function ConsoleLink({ label, className }: { readonly label: string; readonly className?: string }): ReactNode {
  const props = useTabLink()(CONSOLE_ROOT);
  return (
    <a {...props} className={cn(GHOST_ANCHOR, 'w-auto px-3', className)}>
      {label}
    </a>
  );
}
