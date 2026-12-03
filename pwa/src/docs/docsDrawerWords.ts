// Every word the session document drawer shows (spec 2026-11-30 6.3, plan Global Constraints; build wave 2, Task 2.5), and the
// one derivation of its name: `drawerTitle(address)` over the screen's own parser (`parseDocsPage`), so the dialog is named
// by the page it shows and the name follows a link the drawer followed. Ring L1 words: pure, no React, no DOM.
import { parseDocsPage } from '../../../shared/docs';
import { SECTION_LABEL } from './docsTree';

/** The bar's controls, by the names the Sheet's `stops` arm takes (it owns no words), and the name of a page that has none. */
export const DRAWER_WORDS = {
  expand: 'Expand',
  collapse: 'Collapse',
  close: 'Close',
  /** The drawer's own step back to the document before, in memory (offered only when there is one). */
  previous: 'Previous',
  /** The index, and an address the reader would refuse: no document, no section, no project to name. */
  fallbackTitle: 'Docs',
} as const;

/** Where the drawer's bar (Previous, Expand or Collapse, Close; `drawerBar.tsx`) is drawn at `address` (native Docs reader wave 93,
 *  D-9286): `'head'`, in the first row of the head the screen draws, which it draws for every address that parses (a project's
 *  page, and an outside folder's, whose page draws its own head); `'drawer'`, in a row of the drawer's own above the screen, for an
 *  address the reader refuses, where the screen draws no head. One of the two, never both and never neither, so the drawer has one
 *  Close in every state. */
export function drawerBarHome(address: string): 'head' | 'drawer' {
  return parseAddress(address).ok ? 'head' : 'drawer';
}

/** `address` (its path and search) through the screen's own parser. */
function parseAddress(address: string): ReturnType<typeof parseDocsPage> {
  const cut = address.indexOf('?');
  return cut < 0 ? parseDocsPage(address, '') : parseDocsPage(address.slice(0, cut), address.slice(cut));
}

/** The name of the page the drawer shows at `address` (its path and search, no fragment): a document's file name as the page
 *  names it (the last segment of its path; a directory reads its own name), a listing's section, a project's name, an outside
 *  folder's label; the index, and an address the reader would refuse, read "Docs". */
export function drawerTitle(address: string): string {
  const parsed = parseAddress(address);
  if (!parsed.ok) return DRAWER_WORDS.fallbackTitle;
  const loc = parsed.loc;
  switch (loc.kind) {
    case 'index': return DRAWER_WORDS.fallbackTitle;
    case 'project': return loc.project;
    case 'section': return SECTION_LABEL[loc.section];
    case 'path': return loc.path.split('/').filter((s) => s !== '').at(-1) ?? SECTION_LABEL[loc.section];
    case 'folder': return loc.label;
    case 'folder-section': return SECTION_LABEL[loc.section];
    case 'folder-path': return loc.path.split('/').filter((s) => s !== '').at(-1) ?? SECTION_LABEL[loc.section];
  }
}
