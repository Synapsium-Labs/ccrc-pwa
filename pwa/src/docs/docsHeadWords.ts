// The Docs head's layout deciders (desk-nav Part B, D-8101; moved out of DocsHead.tsx by desktop-polish Task C16,
// D-8139, review 1704 F10): which head a page draws, how the full head is drawn, and the stages the desk row tries in
// order. Pure: each answers from its arguments, and DocsHead.tsx measures and renders. The trial render that finds a
// row's stage (`useRowStage`) and the two DOM readers it uses (`nameCut`, `rowFits`) stay in DocsHead.tsx, because they
// read the laid-out page; this module only names the order they try.
import { DOCS_CLASS_CAP, pdfVerdict, type DocContentClass, type DocsPageLocation } from '../../../shared/docs';

/** Why a desk Page details holds no Print and no Comment yet (native Docs reader wave 91, review 4676 R2): one sentence each, the
 *  coordinator's words. They live here, not in `docsText.ts`, while another wave holds that file. */
export const DESK_DETAILS_TEXT = {
  opening: 'Still opening. Print and Comment appear when the document is here.',
  failed: 'This document did not open, so there is nothing to print or comment on.',
  'too-large': 'This document is too large to show here, so Print and Comment are not offered.',
  'too-large-print': 'This document is too large to show whole here, so Comment is not offered.',
} as const;
export type DeskDetailsNote = keyof typeof DESK_DETAILS_TEXT;

/** What the decider reads of the leaf's file slot (`useDocsVisit.ts#FileSlot`): its `s` word, and the listed size a range slot
 *  carries. */
export interface DeskDetailsFile { readonly s: string; readonly size?: number }

/** The sentence a desk Page details says for the leaf's file slot, or null when there is nothing to explain (review 4798 F1, the
 *  coordinator's ruling: no sentence says a document is still opening or too large while the page shows it whole). The panel is
 *  drawn only over a listing that is here, so:
 *  - `ok`, or `none`: null. `none` there is a settled page with no read: an image (its own route), a class with no preview within
 *    its cap, a link or a nested repository entry. Nothing it could promise is still to arrive.
 *  - being read, or re-read after its pin moved (`loading`, `changing`): `opening`.
 *  - read by range, too large for the file route (`too-large`) or a draft pinned by its stat (`stat-pinned`): a sentence only
 *    where the bytes are over the class cap (`DOCS_CLASS_CAP`) and the page does not draw them whole, which a PDF up to the
 *    inline ceiling (`pdfVerdict`) it does. A Markdown or text file within the cap is shown whole, and any other class within it is
 *    a settled page that is not Markdown: none. Comment is never offered there, and Print may be (a Markdown file over the cap is
 *    shown by parts, which publish a print source, review 4775 F1), so the sentence names Print only when no print control is
 *    drawn (`printDrawn` false: `too-large`; true: `too-large-print`). It changes when Print arrives on a large Markdown file.
 *  - every other word is a failure (a docs word or a client slot): `failed`. */
export function deskDetailsNoteFor(file: DeskDetailsFile, cls: DocContentClass, printDrawn: boolean): DeskDetailsNote | null {
  if (file.s === 'ok' || file.s === 'none') return null;
  if (file.s === 'loading' || file.s === 'changing') return 'opening';
  if (file.s === 'too-large' || file.s === 'stat-pinned') {
    const size = file.size ?? Number.NaN;
    const whole = size <= DOCS_CLASS_CAP[cls] || (cls === 'pdf' && pdfVerdict(size) === 'inline');
    if (whole) return null;
    return printDrawn ? 'too-large-print' : 'too-large';
  }
  return 'failed';
}

/** Which header a page draws. */
export type HeadLayout = 'full' | 'compact' | 'one-bar';

/** A leaf page: a path whose URL does not end in `/` (a directory, a section, a project and the index are listings). The compact row
 *  and the desk row's Page details (SC5.2) are a leaf's alone. */
export function isLeafPage(page: DocsPageLocation): page is DocsPageLocation & { kind: 'path' } {
  return page.kind === 'path' && !page.dirSlash;
}

/** The header for `page` (phone-header refinement (a); the library 1.1 take-up plan, refinement (f)): the one bar on a
 *  leaf whose reader frame takes commands (ready, and mounted on ccrc's bar, which only a mount at the compact width
 *  is; it stays at any later width, so the reader's tools stay reachable); else the compact row on a leaf page at the
 *  compact width; else the full header. A directory (its URL ends in `/`), a section, a project and the index keep the
 *  full header at every width. */
export function headLayoutFor(compactWidth: boolean, page: DocsPageLocation, takesCommands: boolean): HeadLayout {
  const leaf = isLeafPage(page);
  if (leaf && takesCommands) return 'one-bar';
  return compactWidth && leaf ? 'compact' : 'full';
}

/** How the full header is drawn (desk-nav Part B, D-8101; fix round 1, F2(b)): at 600 CSS px and wider, the desk head's
 *  one row and dense line (`row`); under the compact width, where only a listing or the index draws the full header,
 *  the stacked header main drew (`stacked`): the crumbs row, the truth line, then the actions in words. Part B is the
 *  head at 600 px and wider, so below it nothing changes. */
export type FullHeadForm = 'row' | 'stacked';

export function fullHeadFormFor(compactWidth: boolean): FullHeadForm {
  return compactWidth ? 'stacked' : 'row';
}

/** How far the desk row has given way (desk-nav Part B, fix round 2, D-8101): 0, every crumb and the action words; 1,
 *  every crumb and the actions as icons; 2, the actions as icons and the middle crumbs folded behind `…`; 3 (native Docs
 *  reader wave 73, fix round 2), as 2, and Open in browser leaves the row for the end of the truth line, in its words, so the
 *  page's name keeps the room it had before that action was drawn; 4 (wave 91, item 7), as 3, and View on GitHub leaves the row
 *  too, for the desk Page details panel, drawn there while the panel is open. Stage 4 is a coarse pointer's alone: its icons are a
 *  whole tap wide, so the row runs out of room sooner, and a mouse never reaches it. Past the last stage of the pointer's list,
 *  docs.css gives way: the page's name shortens to its floor, and only then do the actions wrap onto a second line. */
export type RowStage = 0 | 1 | 2 | 3 | 4;

/** The stages a fine pointer (a mouse) tries in order: the first that fits is the row's, and the last is kept whatever it
 *  measures. */
export const ROW_STAGES: readonly RowStage[] = [0, 1, 2, 3];

/** The stages a coarse pointer tries: a fine pointer's, then the stage where View on GitHub moves into Page details. */
export const COARSE_ROW_STAGES: readonly RowStage[] = [0, 1, 2, 3, 4];

/** The stages the row tries for the pointer: the one list `useRowStage` walks, and the one its "last stage" is read from. */
export function rowStagesFor(coarse: boolean): readonly RowStage[] {
  return coarse ? COARSE_ROW_STAGES : ROW_STAGES;
}

/** The first stage at which the middle crumbs are folded, and GitHub's refusal may shorten (`data-fold`). */
export const ROW_FOLD_STAGE: RowStage = 2;

/** The first stage at which Open in browser is out of the row, drawn at the end of the truth line (it stays moved at every later one). */
export const ROW_OPEN_MOVE_STAGE: RowStage = 3;

/** The first stage at which View on GitHub is out of the row, drawn in the desk Page details panel while it is open. A coarse
 *  pointer's list alone holds it. */
export const ROW_GITHUB_MOVE_STAGE: RowStage = 4;

/** Whether the pointer's row has the stage that moves View on GitHub out of it: the one answer the panel's link and the row's
 *  own-move mark both read (review 4798 F9), so a later change to the lists moves both together. */
export function githubLeavesRowFor(coarse: boolean): boolean {
  return rowStagesFor(coarse).includes(ROW_GITHUB_MOVE_STAGE);
}
