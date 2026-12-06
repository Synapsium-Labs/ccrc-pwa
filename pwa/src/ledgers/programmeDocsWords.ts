// The programme screen's key documents panel, its pure half (desktop polish wave 239; the Docs reader's hand-over for the
// programme card, design 2026-12-03 section 7). Ring L1: no store, no DOM, no read. It holds every word the panel shows, the
// project the panel asks in, when an answer is asked again, and what the panel draws for each read; `ProgrammeDocsPanel.tsx`
// reads and draws.
//
// It takes the helper's shaped answer and a failure's word, never the Docs reader's own list or its types, so it stays out of
// the single-definition guard that keeps coordination files off the reader's ledger list. Nothing here, and nothing that reads
// it, decides a run, a gate, an ask or a mail: the panel only shows the documents.
import type { ProgrammeKeyDoc, ProgrammeKeyDocs } from '../../../shared/docs';

/** The helper's ok arm: the key documents, the full list's count, where the keys came from, and See all's address. */
export type KeyDocsShown = Extract<ProgrammeKeyDocs, { ok: true }>;

/** What the panel holds: no answer yet, no project to ask in, an ok answer shaped by the helper, or a not-ok answer's word
 *  (`programmeWordOf`'s: a failure word, or the nearest word for a client case). */
export type KeyDocsRead =
  | { readonly s: 'reading' }
  | { readonly s: 'no-project' }
  | { readonly s: 'shown'; readonly view: KeyDocsShown }
  | { readonly s: 'failed'; readonly word: string };

export const DOCS_PANEL_TITLE = 'Documents';

/** "1 document", "12 documents". */
export const documentsWords = (n: number): string => `${n} ${n === 1 ? 'document' : 'documents'}`;

/** The project the panel asks in: the programme's home project when the screen knows it; else the project of the programme's
 *  coordinator session, found in the sessions frame (this screen's nearest "session's own project"); else none, and nothing is
 *  asked. An empty string is no project. */
export function keyDocsProject(
  home: string | null, coordinator: string | null, sessions: readonly { readonly id: string; readonly project: string }[],
): string | null {
  if (home !== null && home !== '') return home;
  if (coordinator === null) return null;
  const project = sessions.find((s) => s.id === coordinator)?.project;
  return project === undefined || project === '' ? null : project;
}

/** The programme's coordinator session: the claimant of its newest run that names one, else the programmes row's, else none. */
export function keyDocsCoordinator(
  slug: string, runs: readonly { readonly id: number; readonly program: string; readonly claimedBy: string | null }[], rowClaimedBy: string | null,
): string | null {
  const newest = runs.filter((r) => r.program === slug && r.claimedBy !== null && r.claimedBy !== '').sort((a, b) => b.id - a.id)[0];
  return newest?.claimedBy ?? (rowClaimedBy === '' ? null : rowClaimedBy);
}

/** The project to ask again in, or null: only a `programme-elsewhere` failure whose body names a project (a non-empty string)
 *  is asked again, and only after the first answer (`asked` is how many reads were made), so there is never a third read. */
export function askAgainIn(failure: { readonly failure: string; readonly project?: unknown }, asked: number): string | null {
  if (asked !== 1 || failure.failure !== 'programme-elsewhere') return null;
  return typeof failure.project === 'string' && failure.project !== '' ? failure.project : null;
}

/** One sentence per failure word the panel says something particular about; any other word says the general one. A Map, so a
 *  word the server sends that is also a built-in property name (`constructor`, `__proto__`) is just another unknown word. */
const FAILED_SENTENCE: ReadonlyMap<string, string> = new Map(Object.entries({
  'unauthenticated': 'Sign in to read this programme\'s documents.',
  'link-failed': 'The server could not be reached, so the documents are not shown.',
  'no-programme-route': 'This server cannot list a programme\'s documents yet.',
  'programme-elsewhere': 'This programme\'s documents are in another project, which could not be read.',
  'no-such-programme': 'The Docs reader has no record of this programme.',
  'no-ledger': 'This programme has no ledger to list its documents from.',
}));
const FAILED_GENERAL = 'The programme\'s documents could not be read just now.';

export const DOCS_PANEL_TEXT = {
  reading: 'Reading the programme\'s documents.',
  readingCount: 'reading',
  noProject: 'No run names this programme\'s project yet, so its documents cannot be listed.',
  none: 'No document is marked as key for this programme.',
  unmeasured: 'The key documents could not be read just now. Refresh may find them.',
  notRead: 'not read',
} as const;

/** The open panel's body: a sentence for every state but a list. `word` rides a failed note for a test, never the words. */
export type DocsPanelBody =
  | { readonly kind: 'note'; readonly state: 'reading' | 'no-project' | 'empty' | 'unmeasured'; readonly sentence: string }
  | { readonly kind: 'note'; readonly state: 'failed'; readonly sentence: string; readonly word: string }
  | { readonly kind: 'list'; readonly groups: readonly { readonly word: string; readonly docs: readonly ProgrammeKeyDoc[] }[] };

export interface DocsPanelView {
  readonly title: string;
  /** Beside the title on the head: the count, "reading", "not read", or nothing. */
  readonly count: string | null;
  readonly body: DocsPanelBody;
  /** On an ok answer only, its address exactly as the helper gave it. */
  readonly seeAll: { readonly href: string; readonly label: string } | null;
}

/** The groups of `keys` under their group words: each group where its first document stands in the helper's order, and each
 *  group's documents in that order, so the most important document comes first. */
function groupsOf(keys: readonly ProgrammeKeyDoc[]): { word: string; docs: ProgrammeKeyDoc[] }[] {
  const groups: { word: string; docs: ProgrammeKeyDoc[] }[] = [];
  for (const d of keys) {
    const g = groups.find((x) => x.word === d.group);
    if (g === undefined) groups.push({ word: d.group, docs: [d] });
    else g.docs.push(d);
  }
  return groups;
}

/** What the panel draws for a read. An ok answer whose keys are empty is the empty state whatever its `keyFrom` says (the
 *  heading's included), in unmeasured's words or none's; a failed answer is never the empty state and offers no See all. */
export function docsPanelView(read: KeyDocsRead): DocsPanelView {
  const base = { title: DOCS_PANEL_TITLE };
  switch (read.s) {
    case 'reading':
      return { ...base, count: DOCS_PANEL_TEXT.readingCount, body: { kind: 'note', state: 'reading', sentence: DOCS_PANEL_TEXT.reading }, seeAll: null };
    case 'no-project':
      return { ...base, count: null, body: { kind: 'note', state: 'no-project', sentence: DOCS_PANEL_TEXT.noProject }, seeAll: null };
    case 'failed':
      return {
        ...base, count: DOCS_PANEL_TEXT.notRead, seeAll: null,
        body: { kind: 'note', state: 'failed', sentence: FAILED_SENTENCE.get(read.word) ?? FAILED_GENERAL, word: read.word },
      };
    case 'shown': {
      const v = read.view;
      const body: DocsPanelBody = v.keys.length > 0 ? { kind: 'list', groups: groupsOf(v.keys) }
        : v.keyFrom === 'unmeasured' ? { kind: 'note', state: 'unmeasured', sentence: DOCS_PANEL_TEXT.unmeasured }
          : { kind: 'note', state: 'empty', sentence: DOCS_PANEL_TEXT.none };
      return { ...base, count: documentsWords(v.count), body, seeAll: { href: v.seeAll, label: `See all ${documentsWords(v.count)}` } };
    }
  }
}

/** A row's one fact beside its title and date: where only a branch has the document, or that no branch has it (that row is
 *  plain text). Every other `where` word opens at the default address and needs no words. */
export function docRowFact(where: ProgrammeKeyDoc['where']): string | null {
  switch (where.word) {
    case 'branch': return `Only on branch ${where.branch}`;
    case 'nowhere': return 'Not on any branch';
    default: return null;
  }
}
