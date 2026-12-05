// Every word the session document drawer shows (spec 2026-11-30 6.3, plan Global Constraints; build wave 2, Task 2.5), and the
// one derivation of its name: `drawerTitle(address)` over the screen's own parser (`parseDocsPage`), so the dialog is named
// by the page it shows and the name follows a link the drawer followed. Ring L1 words: pure, no React, no DOM.
import { parseDocsPage } from '../../../shared/docs';
import { SECTION_LABEL } from './docsTree';
import type { ProgrammePage } from './programmeList';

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

/** The drawer's name for a programme's folder page, as its listing decides (`programme`, the screen's `programmePageOf` answer
 *  for the address shown): the programme's name alone (programme documents design 4.2, D-9362). Any other answer, or none, is
 *  `null`: the page keeps the name it has today, so a folder of notes keeps its own. */
export function drawerProgrammeName(programme?: ProgrammePage | null): string | null {
  return programme?.kind === 'programme' ? programme.name : null;
}

/** The name of the page the drawer shows at `address` (its path and search, no fragment): a document's file name as the page
 *  names it (the last segment of its path; a directory reads its own name), a listing's section, a project's name, an outside
 *  folder's label; the index, and an address the reader would refuse, read "Docs". A programme's folder page reads the
 *  programme's name (`drawerProgrammeName`). */
export function drawerTitle(address: string, programme?: ProgrammePage | null): string {
  const named = drawerProgrammeName(programme);
  if (named !== null) return named;
  const cut = address.indexOf('?');
  const parsed = cut < 0 ? parseDocsPage(address, '') : parseDocsPage(address.slice(0, cut), address.slice(cut));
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
