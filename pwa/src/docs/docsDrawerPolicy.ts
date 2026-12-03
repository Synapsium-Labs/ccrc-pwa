// The session document drawer's pure decisions (native Docs reader wave 93): where the drawer's bar is drawn (D-9286), and what
// the drawer's line two draws of the Docs head's truth line (D-9287). Ring L1 policy: pure, no React, no DOM; the words are
// `docsText.ts`'s and `docsDrawerWords.ts`'s, which the head and the drawer draw, and nothing here spells one.
import { parseDocsPage, type DocsTreeOk } from '../../../shared/docs';

/** `address` (its path and search, no fragment) through the screen's own parser. */
export function parseDrawerAddress(address: string): ReturnType<typeof parseDocsPage> {
  const cut = address.indexOf('?');
  return cut < 0 ? parseDocsPage(address, '') : parseDocsPage(address.slice(0, cut), address.slice(cut));
}

/** Where the drawer's bar (Previous, Expand or Collapse, Close; `drawerBar.tsx`) is drawn at `address` (D-9286): `'head'`, in the
 *  first row of the head the screen draws, which it draws for every address that parses (a project's page, and an outside
 *  folder's, whose page draws its own head); `'drawer'`, in a row of the drawer's own above the screen, for an address the reader
 *  refuses, where the screen draws no head. One of the two, never both and never neither, so the drawer has one Close in every
 *  state. */
export function drawerBarHome(address: string): 'head' | 'drawer' {
  return parseDrawerAddress(address).ok ? 'head' : 'drawer';
}

/** The facts of a served page that decide line two: how the ref was chosen, local against origin, and a leaf's source
 *  (`'committed-view'` is a committed source the page asked for with `view=committed`; `null`, a page that is not a leaf). */
export interface DrawerTruthFacts {
  readonly via: DocsTreeOk['ref']['via'];
  readonly relation: DocsTreeOk['ref']['relation'];
  readonly source: 'none' | 'committed' | 'committed-view' | 'version' | 'draft' | null;
}

/** Which of the truth line's optional parts the drawer's line two draws (D-9287), each where the full line would draw it. The
 *  rest of the line is always drawn: the served branch, the short commit with its copy, the dangling-HEAD notice, a draft's
 *  entry mark, the fresh chip and Open in browser. A part not drawn here says nothing new beside them (the default branch at
 *  origin/HEAD, exactly the ref asked for, local and origin agreeing, a plain committed source) or is a detail (the size, the
 *  time a range was read): Page details draws the whole line at its top in the drawer, so each stays one tap away. */
export interface DrawerLineTwo {
  readonly via: boolean;
  readonly relation: boolean;
  readonly source: boolean;
  readonly size: boolean;
  readonly read: boolean;
}

export function drawerLineTwo(f: DrawerTruthFacts): DrawerLineTwo {
  const asAsked = f.via === 'default:origin-head' || f.via === 'qualified'
    || ((f.via === 'local' || f.via === 'origin') && f.relation === 'equal');
  return {
    via: !asAsked,
    relation: f.relation !== 'equal',
    source: f.source !== null && f.source !== 'committed',
    size: false,
    read: false,
  };
}
