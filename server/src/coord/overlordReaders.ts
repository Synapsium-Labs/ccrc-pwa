// The Overlord's reader doors' pure part (Overlord W2r PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`,
// Task T4; spec 2026-11-09 C94, Table 3.9d). Ring L1, context C5: no clock, no store, no I/O. The routes file
// (`overlordReaderRoutes.ts`) reads; this file narrows what was read to each door's view and names each read's ledger scope.
//
// WHAT A VIEW KEEPS. Each documents view is the Docs reader's own answer, narrowed: the tree view keeps the ref it was read at
// and the COMMITTED files only (a draft, an untracked file and the checkout's own path are never carried, ruled by call 3110:
// committed content only); the projects view keeps each index row's name, state, origin, default branch and section counts.
// Nothing is added that the reader did not answer.
//
// WHAT A VIEW MARKS (review 4837 F1). Every free-text field a session, the operator or a document wrote is handed out as the
// board's `UntrustedText`, through the board's own constructor (`overlordBoard.ts#untrusted`): one mark, never a second. The
// markers below are the only place the doors turn a reader's view into their answer's.
import { READ_SCOPE_MAX_CHARS } from '../../../shared/operatorMessages.js';
import { contentClass, type DocContentClass, type DocsIndexOk, type DocSectionSlug, type DocsTreeOk } from '../../../shared/docs.js';
import type { NotifyEvent } from '../../../shared/api.js';
import type { ItemView } from '../../../shared/ledgers.js';
import type { LandingEntry, LandingLineView, LandingOrder, LandingRecoverySubject } from '../../../shared/landingLine.js';
import type { ProgrammeHistoryEntry } from '../../../shared/programmeLifecycle.js';
import type { UntrustedText } from '../../../shared/overlordBoard.js';
import {
  OVERLORD_DOCS_ANSWER_MAX_BYTES, OVERLORD_DOCS_FILE_WORDS, OVERLORD_FEED_DEFAULT_LIMIT, OVERLORD_FEED_MAX_LIMIT,
  type OverlordDocsFile, type OverlordDocsFileWord, type OverlordDocsProject, type OverlordDocsRef, type OverlordFeedEvent,
  type OverlordItemView, type OverlordLandingEntry, type OverlordLandingOrder, type OverlordLandingView, type OverlordRecoverySubject,
  type OverlordStoryLine,
} from '../../../shared/overlordReaders.js';
import { untrusted } from './overlordBoard.js';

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
 *  a submodule or an executable bit's other kinds is not a document the file view would read, so it is not listed. Each path is
 *  marked: whoever wrote the file chose its name, and the Docs reader's path grammar admits spaces and punctuation (review 4855
 *  F1). The file view takes the mark's text as its path. */
export function docsTreeFiles(tree: DocsTreeOk): OverlordDocsFile[] {
  return tree.entries.filter((e) => e.committed !== null && e.committed.kind === 'file')
    .map((e) => ({ section: e.section, path: untrusted('document-path', e.path), size: e.committed!.size }));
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

// ── the marks (review 4837 F1) ──────────────────────────────────────────────────────────────────────────────────────

const UTF8 = new TextEncoder();
/** Whether a file view's answer, as it will be written (the masked answer, serialized as JSON), fits the cap below the door
 *  process's buffer, counted in UTF-8 bytes (review 4837 A1, review 4855 F4). */
export const docsAnswerFits = (masked: unknown): boolean => UTF8.encode(JSON.stringify(masked)).length <= OVERLORD_DOCS_ANSWER_MAX_BYTES;

/** A document's text, marked. */
export const markedDocText = (text: string): UntrustedText => untrusted('document-text', text);

const itemText = (t: string): UntrustedText => untrusted('item-text', t);
const itemTextOrNull = (t: string | null): UntrustedText | null => (t === null ? null : itemText(t));
/** The item door's view: the console's item view with its title, why, steps, options, recommendation, soon label, answer, note,
 *  history notes and class proof marked; every other field as the console's view holds it (ids, numbers, words, flags, the
 *  class word, the slot name the raise holds to a lower-case slug, and the secret's metadata, whose tail is the designed four
 *  characters, review 4837 L1-3). */
export function markedItem(v: ItemView): OverlordItemView {
  const { classProof, ...rest } = v;
  return {
    ...rest,
    title: untrusted('item-title', v.title), why: itemText(v.why), how: v.how.map(itemText),
    options: v.options === null ? null : v.options.map(itemText), recommendedWhy: itemTextOrNull(v.recommendedWhy),
    soonLabel: itemTextOrNull(v.soonLabel),
    answer: itemTextOrNull(v.answer), note: itemTextOrNull(v.note),
    history: v.history.map((h) => ({ ...h, note: itemTextOrNull(h.note) })),
    // The ask list (D-9314): O7's or O8's proof is the coordinator's text.
    ...(classProof === undefined ? {} : { classProof: itemText(classProof) }),
  };
}

/** The story door's lines: each actor a session name, a programme line's why and detail story text (the detail, any JSON the
 *  store held, as its JSON text; none stays null). */
export function markedStory(lines: readonly ProgrammeHistoryEntry[]): OverlordStoryLine[] {
  return lines.map((l): OverlordStoryLine => (l.source === 'run'
    ? { ...l, actor: untrusted('session-name', l.actor) }
    : { ...l, actor: untrusted('session-name', l.actor), why: untrusted('story-text', l.why),
        detail: l.detail === null || l.detail === undefined ? null : untrusted('story-text', JSON.stringify(l.detail)) }));
}

const markedEntry = (e: LandingEntry): OverlordLandingEntry => ({ ...e, setBy: untrusted('session-name', e.setBy) });
function markedOrder(o: LandingOrder): OverlordLandingOrder {
  return o.paused
    ? { ...o, order: o.order.map(markedEntry) }
    : { ...o, order: o.order.map(markedEntry), head: o.head === null ? null : markedEntry(o.head) };
}
function markedSubject(s: LandingRecoverySubject): OverlordRecoverySubject {
  return {
    ...s,
    creation: s.creation.kind === 'recorded'
      ? { ...s.creation, claim: { ...s.creation.claim, setBy: untrusted('session-name', s.creation.claim.setBy) } } : s.creation,
    authority: s.authority.kind === 'set'
      ? { kind: 'set', value: { ...s.authority.value, setBy: untrusted('session-name', s.authority.value.setBy) } } : s.authority,
  };
}
/** The landing door's view: the one read's view with every setter marked (its entries', its order's and its recovery's). */
export function markedLanding(v: LandingLineView): OverlordLandingView {
  const { recovery, ...rest } = v;
  return {
    ...rest, entries: v.entries.map(markedEntry), order: markedOrder(v.order),
    ...(recovery === undefined ? {} : { recovery: { ...recovery, subjects: recovery.subjects.map(markedSubject) } }),
  };
}

/** The feed door's events: each title and body marked. */
export const markedFeed = (events: readonly NotifyEvent[]): OverlordFeedEvent[] =>
  events.map((e) => ({ ...e, title: untrusted('feed-text', e.title), body: untrusted('feed-text', e.body) }));
