// The words of pages that remember (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2 the `why`
// table and the not-saved sentence, §5.3 the eight reasons an opening has no memory, §5.4 the outside-host sentence, §6.5 the
// bar's two lines, the sheets and the Settings card, §7.2 the drop sentence; plan
// `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2b.2). Ring L1: no React, no DOM, no clock; the view and
// the Settings card draw these and decide nothing about them.
//
// Every sentence here is in the design, byte for byte (straight apostrophes, the `›` of "Settings › Integrations"), save the
// plan's fifth waiting reason, and `pwa/test/docs-memory-words.test.ts` pins each as a literal and reads the design file, so an
// edit to the design and an edit to these words must move together. The card's words for a read under way, a failed read and
// a refused clear, the dark card's singular, the binary sizes and the age form were this wave's own until the coordinator ruled
// them in (design §6.5, amended 2026-12-07 on review 5332's F5); the design now carries each. The limits a sentence names are
// written from the shared constants through `memorySize`, never as a second literal.
//
// Forms settled here and written once:
//   * `thingsCount`: "1 thing", "{n} things", the one place the count is written;
//   * `memorySize`: ONE binary formatter. The design's limits (64 KB, 256 KB, 4 MB, 64 MB) are binary (1 KB = 1 024 bytes), and
//     the console's `humanBytes` writes decimal "kB", so it is not used here (design §6.5, amended 2026-12-07);
//   * the folder row of the card.
import {
  DEFAULT_VIEW, PAGE_MEMORY_MAX_BOX_BYTES, branchView, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_PROJECT_BYTES,
  PAGE_MEMORY_MAX_VALUE_BYTES, type PageMemoryListRow, type PageMemoryWhy,
} from '../../../../shared/pageMemory';
import type { NoMemoryWhy } from './memoryPlace';
import type { RetryReason } from './memoryWire';

// ===== Counts and sizes =====

/** "1 thing" for one, "{n} things" otherwise (zero included): wherever the design writes "{n} things". */
export function thingsCount(n: number): string {
  return n === 1 ? '1 thing' : `${n} things`;
}

const KIB = 1_024;
const MIB = 1_048_576;

/** The size in the design's own binary units, rounded up: "3 KB" while that is under 1 024 KB, else "64 MB" (so 1 048 575 bytes,
 *  which rounds up to 1 024 KB, reads "1 MB", never "1024 KB"). */
export function memorySize(bytes: number): string {
  const kb = Math.ceil(bytes / KIB);
  return kb < KIB ? `${kb} KB` : `${Math.ceil(bytes / MIB)} MB`;
}

// ===== §4.2: what the page is told at a limit, and what the bar says under it =====

/** A why the console shows a sentence for: every one but `no-memory-here`, whose sentence is the opening's own (§5.3). */
export type RefusedWhy = Exclude<PageMemoryWhy, 'no-memory-here'>;

const SETTINGS_PATH = 'Settings › Integrations › Pages that remember';

const REFUSED_SENTENCE: Readonly<Record<RefusedWhy, string>> = {
  'value-too-large': `This page tried to keep a value larger than ${memorySize(PAGE_MEMORY_MAX_VALUE_BYTES)}. It was not kept.`,
  'page-full': `This page has used all of its room (${memorySize(PAGE_MEMORY_MAX_PAGE_BYTES)}). Clear it to keep more.`,
  'project-full': `Pages in this project have used all of their room (${memorySize(PAGE_MEMORY_MAX_PROJECT_BYTES)}). Clear some under ${SETTINGS_PATH}.`,
  'box-full': `Pages on this console have used all of their room. Clear some under ${SETTINGS_PATH}.`,
  'too-fast': 'This page sent changes faster than the console takes them. Its last changes were not kept.',
  'looks-secret': 'This page tried to keep something that looks like a password or key. It was not kept.',
  'changed-elsewhere': 'This page changed in another tab or on another device. Reload to see it; this change was not kept.',
  'cleared-elsewhere': 'What this page remembered was cleared. Reload to start again; this change was not kept.',
  'not-kept-here': 'Changes are not kept on an earlier version of a page.',
  'not-accepted': "The console could not accept this page's last changes. They were not kept.",
};

/** The sentence under the page for one refusal (design §4.2's table). */
export function refusedSentence(why: RefusedWhy): string {
  return REFUSED_SENTENCE[why];
}

/** Which refusals carry a button: the two that Reload fixes. Data, so the view draws what this says and decides nothing. */
export const REFUSAL_ACTION: Readonly<Partial<Record<RefusedWhy, 'reload'>>> = {
  'changed-elsewhere': 'reload',
  'cleared-elsewhere': 'reload',
};

const WAITING_REASON: Readonly<Record<RetryReason, string>> = {
  'no-answer': 'the server did not answer',
  expired: 'your sign-in has expired; sign in again',
  'folder-dark': 'sign-in is off, and pages in outside folders keep nothing while it is off',
  // The plan's fifth reason (M2a.2), not in the design's list of four: a folder whose registration could not be measured.
  'folder-unchecked': 'the outside folder could not be checked',
  'server-error': 'the server had an error',
};

/** The bar while a batch waits to be tried again: not a refusal, never sent to the page (design §4.2). */
export function waitingSentence(reason: RetryReason): string {
  return `This page's last change is not saved yet: ${WAITING_REASON[reason]}. It is tried again while the page is open.`;
}

/** What leaving the page says while changes are still unsent (design §4.2, §7.2). */
export const UNSAVED_ON_LEAVE = 'Changes on this page were not saved.';

/** The focus check's sentence (design §5.5): the console's window regained focus and the page's revision or epoch had moved by a hand
 *  other than this opening's own. Its one button is Reload; no value is pushed into the running frame. It is the first sentence of
 *  `changed-elsewhere`'s refusal (§4.2), which is why a refusal that carries Reload stands in its place and never beside it. */
export const CHANGED_ELSEWHERE_LINE = 'This page changed in another tab or on another device.';

/** The bar after sixteen dropped messages in one mount (design §7.2, "A message that fails"). */
export const DROPPED_MESSAGES = 'This page sent messages the console could not read. It no longer saves.';

// ===== §5.3 and §5.4: why an opening has no memory =====

const NO_MEMORY_SENTENCE: Readonly<Record<NoMemoryWhy, string>> = {
  'outside-host': 'This page loaded an outside host, so it does not use what it remembers on this opening.',
  'earlier-off-view': 'This version of the page is not on {view}, so it does not use what the page remembers.',
  'earlier-branch': 'This page kept things on an earlier branch of this name. They are not used here.',
  draft: 'This page is not committed on this branch yet, so it does not keep what it remembers.',
  'local-default': "This project's default branch is not on origin, so pages in this view do not keep what they remember.",
  'default-changed': "This project's default branch changed since this page kept things. They are not used here.",
  unmeasured: 'Whether this page may use what it remembers could not be checked. Reload to try again.',
  'folder-gone': 'This folder is no longer in Settings, so this page does not use what it remembers.',
};

/** §5.3's sentence for one of the eight, in its table's order; only `earlier-off-view` names a view, which `fill` supplies. A
 *  function replacer, so a `$` in a view name is text and never a replacement pattern. */
export function noMemorySentence(why: NoMemoryWhy, fill: { readonly view: string }): string {
  return NO_MEMORY_SENTENCE[why].replace('{view}', () => fill.view);
}

/** Which no-memory sentences carry a button: Clear for a branch's earlier memory and a changed default, Reload where the
 *  check could not be measured. */
export const NO_MEMORY_ACTION: Readonly<Partial<Record<NoMemoryWhy, 'clear' | 'reload'>>> = {
  'earlier-branch': 'clear',
  'default-changed': 'clear',
  unmeasured: 'reload',
};

// ===== §6.5: under the page =====

/** The bar's first line, once the page has kept at least one value. */
export function memoryBarLine1(count: number, bytes: number): string {
  return `This page remembers ${thingsCount(count)} (${memorySize(bytes)}), kept by the console for every device.`;
}

/** The bar's second line, whenever a seed or a port stands (it replaces TW's shorter sentence, never sits beside it). */
export const MEMORY_BAR_LINE2 = 'Its scripts can send what this page shows and remembers to a host they name.';

/** The bar on an earlier version of a page. */
export const EARLIER_VERSION_LINE = 'This is an earlier version. It shows what the page remembers but keeps no changes.';

/** A confirmation sheet's words: the question and its two buttons. */
export interface SheetWords {
  readonly text: string;
  readonly confirm: 'Clear';
  readonly keep: 'Keep';
}

/** The bar's Clear sheet; the card's Clear on one row asks the same (plan M2b.2). */
export function clearSheet(count: number): SheetWords {
  return {
    text: `Clear what this page remembers? It forgets ${thingsCount(count)} on every device. This cannot be undone.`,
    confirm: 'Clear',
    keep: 'Keep',
  };
}

// ===== §6.5: Settings › Integrations, the card =====

export const CARD_TITLE = 'Pages that remember';
export const CARD_INTRO = 'Pages keep ticks, settings and notes here, for every device you use.';
export const CARD_EMPTY = 'No page remembers anything yet.';
export const CARD_CLEAR_ALL = 'Clear all';

/** The card while its list is read, when the read failed (with Retry), and when a clear was refused (design §6.5, amended 2026-12-07
 *  on review 5332's F5). The refused clear's sentence shows under a page too, when the bar's Clear is not done; neither place types
 *  its own. */
export const CARD_READING = 'Reading what pages remember…';
export const CARD_READ_FAILED = 'What pages remember could not be read.';
export const CARD_RETRY = 'Retry';
export const CARD_CLEAR_FAILED = 'That could not be cleared. Try again.';

export const clearAllSheet: SheetWords = {
  text: 'Clear what every page remembers? Every page forgets everything, on every device. This cannot be undone.',
  confirm: 'Clear',
  keep: 'Keep',
};

/** The card's footer: what the box holds against its ceiling. */
export function cardFooter(usedBytes: number): string {
  return `${memorySize(usedBytes)} of ${memorySize(PAGE_MEMORY_MAX_BOX_BYTES)} used. A backup restored later brings cleared pages back.`;
}

/** The card's first sentence while sign-in is dark. */
export const CARD_DARK = 'Sign-in is off, so anything that reaches this console can read and change what pages remember.';

/** While sign-in is dark and outside-folder pages exist: the design's form for several, and its singular (amended 2026-12-07). */
export function cardDarkFolders(n: number): string {
  return n === 1
    ? '1 page in an outside folder is listed once you sign in.'
    : `${n} pages in outside folders are listed once you sign in.`;
}

/** Under the list when the answer carries `foldersUnchecked` (design §6.5, amended 2026-12-07). */
export const CARD_FOLDERS_UNCHECKED =
  'The outside folders could not be checked, so a page from a folder whose label now names another folder is not marked as earlier.';

/** A branch view's prefix, from the one spelling of a branch view (as `memoryPlace` takes it; fix round 1 of review 5332, F13). */
const BRANCH_VIEW_PREFIX = branchView('');

/** One row's name: a project's page by project, branch (when its view is one) and place; an outside folder's by its label
 *  and place, never a folder path (the row carries none), with a note on an earlier folder of that label. */
export function cardRowName(row: PageMemoryListRow): string {
  const place = `${row.section}/${row.path}`;
  if (row.project === undefined) {
    const label = row.label ?? '';
    return `${label}${row.earlierFolder === true ? ' (an earlier folder of this name)' : ''} · ${place}`;
  }
  if (row.view === DEFAULT_VIEW) return `${row.project} · ${place}`;
  if (row.view.startsWith(BRANCH_VIEW_PREFIX)) return `${row.project} · on branch ${row.view.slice(BRANCH_VIEW_PREFIX.length)} · ${place}`;
  return `${row.project} · ${row.view} · ${place}`;
}

/** One row's second line. `ago` is the time as the caller writes it (the card formats it); a row with no time says none. */
export function cardRowFacts(row: PageMemoryListRow, ago: string): string {
  const facts = `${thingsCount(row.keys)} · ${memorySize(row.bytes)}`;
  return row.savedAt === null ? facts : `${facts} · last saved ${ago}`;
}
