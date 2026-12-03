// The Overlord's reader doors' pure part (Overlord W2r PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`,
// Task T4; spec 2026-11-09 C94, Table 3.9d). Ring L1, context C5: no clock, no store, no I/O. The routes file
// (`overlordReaderRoutes.ts`) reads; this file narrows what was read to each door's view and names each read's ledger scope.
//
// WHAT A VIEW KEEPS. Each documents view is the Docs reader's own answer, narrowed: the tree view keeps the ref it was read at
// and the COMMITTED files only (a draft, an untracked file and the checkout's own path are never carried, ruled by call 3110:
// committed content only); the projects view keeps each index row's name, state, origin, default branch and section counts.
// Nothing is added that the reader did not answer.
import { READ_SCOPE_MAX_CHARS } from '../../../shared/operatorMessages.js';
import { contentClass, type DocContentClass, type DocsIndexOk, type DocSectionSlug, type DocsTreeOk } from '../../../shared/docs.js';
import {
  OVERLORD_DOCS_FILE_WORDS, OVERLORD_FEED_DEFAULT_LIMIT, OVERLORD_FEED_MAX_LIMIT, type OverlordDocsFile, type OverlordDocsFileWord,
  type OverlordDocsProject, type OverlordDocsRef,
} from '../../../shared/overlordReaders.js';

/** The content classes the file view serves as text. A raster, an SVG, a PDF or anything else is not read as text. */
const TEXT_CLASS: Readonly<Record<DocContentClass, boolean>> = {
  markdown: true, html: true, text: true, raster: false, svg: false, pdf: false, other: false,
};
export const isTextDocument = (path: string): boolean => TEXT_CLASS[contentClass(path)];

/** The ref a tree was read at, from the tree's own answer. */
export function docsRefOf(tree: DocsTreeOk): OverlordDocsRef {
  return { requested: tree.ref.requested, name: tree.ref.name, served: tree.ref.served, side: tree.ref.side, commit: tree.ref.commit };
}

/** The tree view's files: the committed regular files of the listing, in its order. A file present only as a draft, a symlink,
 *  a submodule or an executable bit's other kinds is not a document the file view would read, so it is not listed. */
export function docsTreeFiles(tree: DocsTreeOk): OverlordDocsFile[] {
  return tree.entries.filter((e) => e.committed !== null && e.committed.kind === 'file')
    .map((e) => ({ section: e.section, path: e.path, size: e.committed!.size }));
}

/** Why the file view will not read a place in a tree, in the Docs reader's own words, or null when it is a committed file. */
export function docsFileWord(tree: DocsTreeOk, section: DocSectionSlug, path: string): OverlordDocsFileWord | null {
  const e = tree.entries.find((x) => x.section === section && x.path === path);
  if (e === undefined || e.committed === null) return OVERLORD_DOCS_FILE_WORDS.absent;
  return e.committed.kind === 'file' ? null : OVERLORD_DOCS_FILE_WORDS.notFile;
}

/** The projects view: each index row, narrowed. */
export function docsProjectsOf(index: DocsIndexOk): OverlordDocsProject[] {
  return index.projects.map((p) => ({
    project: p.project, state: p.state, github: p.github,
    default: p.default === undefined ? null : { name: p.default.name, commit: p.default.commit },
    sections: p.sections ?? null,
  }));
}

/** A ledger scope within the ledger's bound: the text as it is when it fits, else its head and a `~` that marks the cut. */
export function boundedScope(text: string): string {
  return text.length <= READ_SCOPE_MAX_CHARS ? text : `${text.slice(0, READ_SCOPE_MAX_CHARS - 1)}~`;
}

/** The documents door's ledger scope: `projects`, `<project>@<ref>` or `<project>/<section>/<path>@<ref>`, the ref as asked
 *  (`default` for none). */
export function docsScope(r: { view: 'projects' } | { view: 'tree' | 'file'; project: string; ref: string | null; section?: string; path?: string }): string {
  if (r.view === 'projects') return 'projects';
  const at = `@${r.ref ?? 'default'}`;
  return boundedScope(r.view === 'tree' ? `${r.project}${at}` : `${r.project}/${r.section}/${r.path}${at}`);
}

/** The feed door's query: `limit` a positive whole number in plain digits (absent: the default page; past the most, the most),
 *  `program` trimmed as `GET /api/feed` trims it (blank: every event). The pair rides the same query and is not read here. */
export function feedQueryOf(q: unknown):
  { ok: true; limit: number; program: string | null } | { ok: false; detail: string } {
  const o = (typeof q === 'object' && q !== null ? q : {}) as Record<string, unknown>;
  const raw = o['limit'];
  let limit = OVERLORD_FEED_DEFAULT_LIMIT;
  if (raw !== undefined) {
    if (typeof raw !== 'string' || !/^[1-9][0-9]{0,5}$/.test(raw)) return { ok: false, detail: 'limit is a positive whole number in plain digits' };
    limit = Math.min(Number(raw), OVERLORD_FEED_MAX_LIMIT);
  }
  const p = o['program'];
  if (p !== undefined && typeof p !== 'string') return { ok: false, detail: 'program is one programme slug' };
  const program = typeof p === 'string' && p.trim() !== '' ? p.trim() : null;
  return { ok: true, limit, program };
}
