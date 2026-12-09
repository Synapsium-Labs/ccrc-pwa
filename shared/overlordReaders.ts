// The Overlord's reader doors, the wire (Overlord W2r PR 1, plan `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md`;
// spec 2026-11-09 §3.9 C94, Table 3.9d). L0, context C5: types and pure shape checks only, imported by the server's doors, the
// door process's table holds the same names by test.
//
// Five unfenced views over readers the console already reads, each through the read tool: documents, one item, a programme's
// story, the landing line and the feed. Only the documents door takes a body (a `POST`, so a path rides the body, never a
// URL, as the history door's search words do, ruled R7); this file is its request's ONE shape reader. The grammar of each
// value (the project, the ref, the section and the path) is the Docs reader's own and is judged by its parsers on the server,
// never by a second grammar here.
//
// TEXT A SESSION OR A DOCUMENT WROTE IS MARKED (spec C94: the main thread sees it only through the untrusted renderer; review
// 4837 F1). Every free-text field of every answer is the board's own `UntrustedText` (`shared/overlordBoard.ts`), never a bare
// string: a document's text and each path in a tree, an item's title, why, steps, options, recommendation, soon label, answer,
// note and history notes, a story line's actor, why and detail, the landing line's setters, and a feed event's title and body.
// Ids, words and numbers stay plain, and so do branch names, whose grammar admits no sentence (review 4855 F1).
import type { DocSectionSlug, DocsGithub } from './docs.js';
import type { ItemView } from './ledgers.js';
import type { LandingEntry, LandingLineView, LandingOrder, LandingRecovery, LandingRecoverySubject } from './landingLine.js';
import type { NotifyEvent } from './api.js';
import type { ProgrammeHistoryEntry } from './programmeLifecycle.js';
import type { UntrustedText } from './overlordBoard.js';

// ── documents ──────────────────────────────────────────────────────────────────────────────────────────────────────

const DOCS_VIEW_MAP = {
  projects: 'the projects the Docs reader lists, each with its default branch and section counts',
  tree: "one project's committed documents at its default branch or a named branch (the newer of the local and the origin branch)",
  file: 'one committed text document at its default branch or a named branch (the newer of the local and the origin branch)',
} as const;
export type OverlordDocsView = keyof typeof DOCS_VIEW_MAP;
export const OVERLORD_DOCS_VIEWS = Object.keys(DOCS_VIEW_MAP) as OverlordDocsView[];

/** Each view's keys, beyond `view` itself. A key outside its view's row is refused, so a request cannot name an outside
 *  folder's label, a draft's fingerprint or anything else the door does not read. */
const DOCS_VIEW_KEYS: Readonly<Record<OverlordDocsView, readonly string[]>> = {
  projects: [], tree: ['project', 'ref'], file: ['project', 'ref', 'section', 'path'],
};
/** The keys each view requires (`ref` is optional: absent, the project's default branch, as the Docs reader's default view). */
const DOCS_VIEW_REQUIRED: Readonly<Record<OverlordDocsView, readonly string[]>> = {
  projects: [], tree: ['project'], file: ['project', 'section', 'path'],
};

/** The docs door's `bad-request` refusals. The shape reader below answers all but the last; `not-a-text-document` is the route's,
 *  answered once the Docs reader's own grammar has parsed the place (`overlordReaderRoutes.ts`, `isTextDocument`). */
const DOCS_REQUEST_REFUSAL_MAP = {
  'not-object': 'the request is not a JSON object',
  'bad-view': 'view is not one of projects, tree or file',
  'unknown-key': 'the request names a key its view does not read',
  'missing-key': 'the request lacks a key its view needs',
  'not-text': 'a value is not a string, or is longer than the door reads',
  'not-a-text-document': 'the file view serves text documents only: Markdown, HTML source and plain text',
} as const;
export type OverlordDocsRequestRefusal = keyof typeof DOCS_REQUEST_REFUSAL_MAP;
export const OVERLORD_DOCS_REQUEST_REFUSALS = Object.keys(DOCS_REQUEST_REFUSAL_MAP) as OverlordDocsRequestRefusal[];
/** The route's own refusal of the list, named here so no file under `server/src/coord` quotes the word (`mail-routes.test.ts`'s
 *  rejection census reads every quoted code there, and these words are no mail or run code). */
export const OVERLORD_DOCS_NOT_TEXT: OverlordDocsRequestRefusal = 'not-a-text-document';

/** Why the file view will not read a place in a committed tree: the Docs reader's own words for it, carried in a 200's `failure`.
 *  Named here for the same reason as the raster word: the deciding module (`coord/overlordReaders.ts#docsFileWord`) quotes none. */
export const OVERLORD_DOCS_FILE_WORDS = { absent: 'absent-path', notFile: 'not-a-file' } as const;
export type OverlordDocsFileWord = (typeof OVERLORD_DOCS_FILE_WORDS)[keyof typeof OVERLORD_DOCS_FILE_WORDS];
/** The committed read's own word for a document past what the door serves (`DocsPinnedReadWord`'s `too-large`), named here for
 *  the same reason (review 4837 A1). */
export const OVERLORD_DOCS_TOO_LARGE = 'too-large' as const;

/** The most a file view's whole answer may take as it is written, in UTF-8 bytes: serialized as JSON and masked by the answer
 *  hook's masker (review 4837 A1, review 4855 F4). The Docs reader's 2 MiB cap bounds the bytes it reads, but escaping can
 *  multiply them (a quote or newline two bytes, a control character six) and masking can lengthen them (a short secret-shaped
 *  value becomes a longer marker), and the door process reads the client's answer into a 4 MiB buffer
 *  (`ccd/door-process.mjs#CLIENT_MAX_BUFFER_BYTES`). So a file answer past this answers `too-large` with no text. 3 MiB leaves the
 *  client's own envelope room below the buffer; `overlord-reader-doors.test.ts` holds the numbers apart. */
export const OVERLORD_DOCS_ANSWER_MAX_BYTES = 3 * 1024 * 1024;

/** The longest value the door reads, in characters (a path the Docs reader serves is far shorter). */
export const OVERLORD_DOCS_VALUE_MAX_CHARS = 1024;

/** A documents request as its shape reader typed it. The values are still unjudged: the server hands each to the Docs reader's
 *  own parser before anything is read. */
export type OverlordDocsRequest =
  | { readonly view: 'projects' }
  | { readonly view: 'tree'; readonly project: string; readonly ref: string | null }
  | { readonly view: 'file'; readonly project: string; readonly ref: string | null; readonly section: string; readonly path: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (o: Record<string, unknown>, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** THE ONE SHAPE READER of a documents request (a wire boundary: validated, never trusted), less the caller's pair, which the
 *  route takes off first. It answers the typed request or the word it refused with. */
export function readOverlordDocsRequest(raw: unknown):
  { readonly ok: true; readonly request: OverlordDocsRequest } | { readonly ok: false; readonly refusal: OverlordDocsRequestRefusal } {
  const no = (refusal: OverlordDocsRequestRefusal) => ({ ok: false, refusal }) as const;
  if (!isObj(raw)) return no('not-object');
  const view = raw['view'];
  if (typeof view !== 'string' || !has(DOCS_VIEW_MAP, view)) return no('bad-view');
  const v = view as OverlordDocsView;
  const allowed = DOCS_VIEW_KEYS[v];
  for (const k of Object.keys(raw)) if (k !== 'view' && !allowed.includes(k)) return no('unknown-key');
  for (const k of DOCS_VIEW_REQUIRED[v]) if (!has(raw, k)) return no('missing-key');
  for (const k of allowed) {
    if (!has(raw, k)) continue;
    const x = raw[k];
    if (typeof x !== 'string' || x.length === 0 || x.length > OVERLORD_DOCS_VALUE_MAX_CHARS) return no('not-text');
  }
  const ref = typeof raw['ref'] === 'string' ? raw['ref'] : null;
  if (v === 'projects') return { ok: true, request: { view: 'projects' } };
  if (v === 'tree') return { ok: true, request: { view: 'tree', project: raw['project'] as string, ref } };
  return { ok: true, request: { view: 'file', project: raw['project'] as string, ref, section: raw['section'] as string, path: raw['path'] as string } };
}

/** The ref a view was read at, as the Docs reader's tree answered it: the name asked for (null: the default branch), the
 *  branch it resolved to, the full ref it served, which side of the local and origin pair it read, and the commit. */
export interface OverlordDocsRef {
  readonly requested: string | null; readonly name: string; readonly served: string; readonly side: 'local' | 'origin'; readonly commit: string;
}

/** One project row of the projects view: the Docs reader's own index row, less what a decision has no use for. */
export interface OverlordDocsProject {
  readonly project: string; readonly state: string; readonly github: DocsGithub;
  readonly default: { readonly name: string; readonly commit: string } | null;
  readonly sections: Readonly<Partial<Record<DocSectionSlug, number | null>>> | null;
}

/** One committed document of the tree view. A draft, an untracked file and the checkout's own path are never carried. Its path
 *  is marked (`document-path`, review 4855 F1): the file view takes the mark's text as its `path`. */
export interface OverlordDocsFile { readonly section: DocSectionSlug; readonly path: UntrustedText; readonly size: number | null }

export type OverlordDocsAnswer =
  | { readonly ok: true; readonly view: 'projects'; readonly at: number; readonly projects: readonly OverlordDocsProject[] }
  | { readonly ok: true; readonly view: 'tree'; readonly at: number; readonly project: string; readonly ref: OverlordDocsRef;
      readonly files: readonly OverlordDocsFile[] }
  | { readonly ok: true; readonly view: 'file'; readonly at: number; readonly project: string; readonly ref: OverlordDocsRef;
      readonly section: DocSectionSlug; readonly path: string; readonly text: UntrustedText }
  /** The Docs reader refused or could not read: its own word, never rebuilt (a tree read's failure word, or the committed
   *  read's own four). It is a 200 that hands no document text, and its ledger line is not a served line. */
  | { readonly ok: false; readonly view: OverlordDocsView; readonly failure: string; readonly detail?: string };

// ── one item, a programme's story, the landing line, the feed ─────────────────────────────────────────────────────

type ItemHistoryLine = ItemView['history'][number];
/** An item as the item door serves it: the console's view (`viewOfItem`) with each text its coordinator or the operator wrote
 *  marked. */
export type OverlordItemView = Omit<ItemView, 'title' | 'why' | 'how' | 'options' | 'recommendedWhy' | 'soonLabel' | 'answer' | 'note' | 'history' | 'classProof'> & {
  readonly title: UntrustedText; readonly why: UntrustedText; readonly how: readonly UntrustedText[];
  readonly options: readonly UntrustedText[] | null; readonly recommendedWhy: UntrustedText | null; readonly soonLabel: UntrustedText | null;
  readonly answer: UntrustedText | null; readonly note: UntrustedText | null;
  readonly history: readonly (Omit<ItemHistoryLine, 'note'> & { readonly note: UntrustedText | null })[];
  /** The class's proof (O7's `notInferable`, O8's `reservedBy`, the ask list, D-9314): the coordinator's text, so marked. */
  readonly classProof?: UntrustedText;
};
/** `GET /api/overlord/items/:id`'s 200: the item as the console's own read builds it, held items included, its text marked. */
export interface OverlordItemAnswer { readonly ok: true; readonly at: number; readonly item: OverlordItemView }

type StoryProgrammeLine = Extract<ProgrammeHistoryEntry, { source: 'programme' }>;
type StoryRunLine = Extract<ProgrammeHistoryEntry, { source: 'run' }>;
/** One story line as the story door serves it: its actor, why and detail marked (the detail, any JSON, as its JSON text). */
export type OverlordStoryLine =
  | (Omit<StoryProgrammeLine, 'actor' | 'why' | 'detail'> & { readonly actor: UntrustedText; readonly why: UntrustedText; readonly detail: UntrustedText | null })
  | (Omit<StoryRunLine, 'actor'> & { readonly actor: UntrustedText });
/** `GET /api/overlord/programmes/:slug/story`'s 200: the programme's story, oldest first (`CoordStore.programmeHistory`). */
export interface OverlordStoryAnswer { readonly ok: true; readonly at: number; readonly slug: string; readonly history: readonly OverlordStoryLine[] }

/** A landing entry with its setter marked. */
export type OverlordLandingEntry = Omit<LandingEntry, 'setBy'> & { readonly setBy: UntrustedText };
type PausedOrder = Extract<LandingOrder, { paused: true }>;
type FlowingOrder = Extract<LandingOrder, { paused: false }>;
export type OverlordLandingOrder =
  | (Omit<FlowingOrder, 'order' | 'head'> & { readonly order: readonly OverlordLandingEntry[]; readonly head: OverlordLandingEntry | null })
  | (Omit<PausedOrder, 'order'> & { readonly order: readonly OverlordLandingEntry[] });
type RecoveryCreation = LandingRecoverySubject['creation'];
type RecoveryAuthority = LandingRecoverySubject['authority'];
/** A recovery subject with the setters of its recorded claim and its authority marked. */
export type OverlordRecoverySubject = Omit<LandingRecoverySubject, 'creation' | 'authority'> & {
  readonly creation: Exclude<RecoveryCreation, { kind: 'recorded' }>
    | (Omit<Extract<RecoveryCreation, { kind: 'recorded' }>, 'claim'> & { readonly claim: Omit<Extract<RecoveryCreation, { kind: 'recorded' }>['claim'], 'setBy'> & { readonly setBy: UntrustedText } });
  readonly authority: Exclude<RecoveryAuthority, { kind: 'set' }>
    | { readonly kind: 'set'; readonly value: Omit<Extract<RecoveryAuthority, { kind: 'set' }>['value'], 'setBy'> & { readonly setBy: UntrustedText } };
};
/** The landing line as the landing door serves it: the one read's view (`landingLineRead`), every setter marked. */
export type OverlordLandingView = Omit<LandingLineView, 'entries' | 'order' | 'recovery'> & {
  readonly entries: readonly OverlordLandingEntry[]; readonly order: OverlordLandingOrder;
  readonly recovery?: Omit<LandingRecovery, 'subjects'> & { readonly subjects: readonly OverlordRecoverySubject[] };
};
/** `GET /api/overlord/landing`'s 200: the landing line's one read, as `GET /api/landing` answers it, its setters marked. */
export type OverlordLandingAnswer = { readonly ok: true; readonly at: number } & OverlordLandingView;

/** A feed event with its title and body marked. */
export type OverlordFeedEvent = Omit<NotifyEvent, 'title' | 'body'> & { readonly title: UntrustedText; readonly body: UntrustedText };
/** `GET /api/overlord/feed`'s 200: the newest events, oldest first, masked as `GET /api/feed` masks them, their text marked. */
export interface OverlordFeedAnswer { readonly ok: true; readonly at: number; readonly program: string | null; readonly events: readonly OverlordFeedEvent[] }

/** The feed door's page: `limit` absent reads this many; past the most it reads the most. */
export const OVERLORD_FEED_DEFAULT_LIMIT = 50;
export const OVERLORD_FEED_MAX_LIMIT = 200;
