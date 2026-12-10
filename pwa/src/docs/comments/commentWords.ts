// The words and the decisions of comments on a document section (section comments SC4.2; spec 2026-11-30 §3, §5, §6, §7, §10).
// Ring L1: pure, no IO, no component, no store, no `lib/api.ts`; it imports `shared/` and L1 modules only (type imports aside).
// Everything a person reads in the Comment action, its composer and the list of this console's comments is here: the offer
// table (`commentOffer`), the destination's two states, one sentence for every refusal word, the section choices, the unsent
// draft's key and what a draft keeps across versions (`draftAcrossVersions`), the composer's key (`mintRequestId`) and the list
// rows' lines. The components draw what this file decides.
//
// WHAT IS NEVER HERE: a label, a comment's text or an answer in a key, a URL or a log line. `draftKey` holds the document's place
// (its pin less the version) alone; the version, the section's lines, its digest and the text live in the value.
import { DOC_COMMENT_REQUEST_ID_RE, DOC_COMMENT_TEXT_MAX, type DocCommentListRow } from '../../../../shared/docComments';
import { sourceLines } from '../../../../shared/docHeadingLines';
import { docListPinKey, type DocPin } from '../../../../shared/docs';
import type { DocCommentRefusal } from '../../../../shared/refusal';
import { stripMultiline } from '../../../../shared/unprintable';
import { DOCS_RENDER_GATE_BYTES } from '../../lib/markdownLimits';
import { toB64url } from '../../lib/base64url';
import type { RenderedHeading } from '../../lib/renderTree';
import { fillSentence } from '../docsText';
import type { CommentAnswer, CommentDestination } from './commentWire';

/** The words of the action, the sheet and the list. `{x}` slots are filled by `fillSentence`. */
export const COMMENT_TEXT = {
  action: 'Comment',
  checking: 'Checking who receives comments…',
  needSignIn: 'Comments need sign-in',
  title: 'Comment on this section',
  section: 'Section',
  chooseSection: 'Choose a section',
  noSections: 'The sections could not be listed.',
  readAt: 'as read at {short}',
  to: 'To',
  toLine: 'coordinator of {programme} (session {session})',
  placeholder: 'Plain text. 2000 characters at most.',
  left: '{n} left',
  over: '{n} over the limit of {max} characters: shorten the comment to send it.',
  send: 'Send',
  sending: 'Sending…',
  close: 'Close',
  heading: 'Comments from this console',
  notify: 'Notify the coordinator now',
  states: { queued: 'Queued', read: 'Read', answered: 'Answered' },
  sentTo: 'sent to {a}',
  sentToLed: 'sent to {a}, now led by {b}',
  sentToEnded: 'sent to {a}; the programme has ended',
  erased: 'Its words were erased.',
  accepted: 'Queued: sent to {a}.',
  notified: 'Notified {a}.',
  alreadyNotified: 'Already notified.',
  nothingSent: ' Nothing was sent; your text is kept.',
  outcomeUnknown: ' It is not known whether the comment was sent. Your text is kept, and sending it unchanged cannot make a second comment.',
  maybeSecond: 'The earlier send may have arrived, so this may be a second comment.',
  checkAgain: 'Check again',
  draftSection: 'Kept from before: this comment goes to the section chosen then. You can change it.',
  // True of both states the mark is kept in (review 5530 F1): two sections still reading the same, and a later commit that left one.
  draftTwin: 'Kept from before: this section was a guess, because more than one section read the same as the one chosen then. Check that this is the section you mean.',
  unkept: 'This tab cannot keep your text, so it is lost if the composer closes.',
} as const;

// ===== The offer (spec §3's table) =====

/** What the head knows of the leaf it shows: whether it is a project's page or an outside folder's, its path and size, whether
 *  the body is the library's reader render (the caller maps `ExportBody.kind === 'reader'` to `'reader'`, any other body to
 *  `'other'`, none yet to null), whether the file opened, and whether its section takes section comments
 *  (`docSectionTakesComments` of the opened file's own section, spec 2026-12-03 section 3.2, N16; D-9300). */
export interface CommentOfferInput {
  readonly place: 'project' | 'folder';
  readonly path: string;
  readonly bytes: number;
  readonly body: 'reader' | 'other' | null;
  readonly fileOk: boolean;
  readonly sectionTakesComments: boolean;
}

/** The offer's own path test: a path ending in lowercase `.md`. `x.markdown` and `X.MD` are Markdown by class and never offered.
 *  The one copy of this rule: the desk head's loading sentence asks it too (review 5530 F5). */
export const commentPathOffered = (path: string): boolean => path.endsWith('.md');

/** The offer's own size test: the file's bytes are at most the reader's render gate (512 KiB; a Markdown file above it is read in
 *  parts). The one copy of this rule: `commentOffer` asks it of the opened file's bytes, and the desk head's loading sentence asks it
 *  of the size the tree listing holds, where the listing has one (review 5549 F3). */
export const commentSizeOffered = (bytes: number): boolean => bytes <= DOCS_RENDER_GATE_BYTES;

/** Is the Comment action offered? Only on a project's Markdown file the reader renders whole, in a section that takes section
 *  comments: not a docs-folder page (an outside folder has no git version), not a programme ledger or task note (N16), not a
 *  file that did not open, not another type (HTML, PDF, an image), not a text above the render gate (the reader then reads
 *  parts), not "Show as text", the raw view or the plain view. Not offered means no control at all. A shared snapshot never
 *  reaches the head that asks. */
export function commentOffer(d: CommentOfferInput): { readonly offered: boolean } {
  return {
    offered: d.place === 'project' && d.sectionTakesComments && d.fileOk && commentPathOffered(d.path)
      && commentSizeOffered(d.bytes) && d.body === 'reader',
  };
}

// ===== One sentence for every refusal =====

/** The words the doors send besides `DOC_COMMENT_REFUSALS`' own, and the two the client adds (`unreachable`: no answer;
 *  `unreadable`: an answer that was not one). */
type GenericWord = 'no-coordinator' | 'programme-ended' | 'programme-unknown' | 'programme-provisional' | 'key-conflict' | 'too-large'
  | 'too-many' | 'auth-off' | 'unauthenticated' | 'bad-request' | 'not-found' | 'unavailable' | 'unreachable' | 'unreadable';

/** A refusal's context: the programmes an ambiguous owner names. */
export interface RefusalContext { readonly programmes?: readonly string[] }

/** One sentence per word, typed so a new refusal word is a compile error here. */
const SENTENCES: Readonly<Record<DocCommentRefusal | GenericWord, string>> = {
  'not-markdown': 'Only a Markdown document takes comments.',
  'section-no-comments': 'Programme ledgers and task notes do not take comments.',
  'document-unowned': 'No programme owns this document.',
  'owner-ambiguous': 'More than one programme owns this document ({programmes}), so it has no single coordinator.',
  'owner-unmeasured': 'Who owns this document cannot be measured right now.',
  'coordinator-unmeasured': 'The coordinator cannot be measured right now.',
  'section-not-found': 'That section is not in this version of the document. Choose another.',
  'draft-uncommitted': 'This draft is not committed yet. Comment on a committed version.',
  'version-moved': 'The document changed since you opened it. Open it again to comment.',
  'owner-changed': 'Who receives comments on this document changed. Check the new destination and send again.',
  'version-unreadable': 'This version cannot be read right now. If its branch was merged or deleted, open the document again.',
  'too-long': 'The comment is longer than 2000 characters.',
  'empty': 'The comment is empty.',
  'comment-not-yours': 'This comment is not available.',
  'already-answered': 'This comment has been answered already.',
  'not-queued': 'This comment has been read already, or its words were erased.',
  'no-coordinator': 'The programme that owns this document has no coordinator right now.',
  'programme-ended': 'The programme that owns this document has ended.',
  'programme-unknown': 'The programme that owns this document is not known.',
  'programme-provisional': 'The programme that owns this document is not set up yet.',
  'key-conflict': 'This send clashes with an earlier one. Send again.',
  // The only `too-large` the doors answer is the server's read of the document, over what the comment door reads (2 MiB).
  'too-large': 'This document is larger than the comment door reads, so no comment can be sent on it.',
  'too-many': 'Too many comments are waiting right now. Try again later.',
  'auth-off': COMMENT_TEXT.needSignIn,
  'unauthenticated': COMMENT_TEXT.needSignIn,
  'bad-request': 'The server could not read what this app sent about the comment.',
  'not-found': 'This comment was not found.',
  'unavailable': 'Comments are unavailable right now. Try again in a moment.',
  'unreachable': 'The server did not answer.',
  'unreadable': 'The server answered in a way this app cannot read.',
};

/** The sentence for a refusal word, or a plain one naming a word this build does not know. */
export function refusalSentence(word: string, ctx: RefusalContext = {}): string {
  if (!Object.hasOwn(SENTENCES, word)) return fillSentence('The server refused this ({word}).', { word });
  return fillSentence(SENTENCES[word as keyof typeof SENTENCES], { programmes: (ctx.programmes ?? []).join(', ') });
}

/** The two words the client makes itself, not the server's answer: no answer came, or one it could not read (a 2xx with a cut
 *  body means the server may have stored the comment). Of a send under either, nobody knows whether the comment arrived. */
const CLIENT_OUTCOME_WORDS: ReadonlySet<string> = new Set<GenericWord>(['unreachable', 'unreadable']);

/** Is the outcome of a send that ended in this word unknown? Only for the client's own two words; every word the server answered
 *  says the send did not happen. */
export const outcomeUnknown = (word: string): boolean => CLIENT_OUTCOME_WORDS.has(word);

/** A failed send's line: the sentence, then either that nothing was sent (a server answer) or that it is not known whether the
 *  comment was sent (`outcomeUnknown`); the text is kept in both. */
export const sendRefusalSentence = (word: string, ctx: RefusalContext = {}): string =>
  refusalSentence(word, ctx) + (outcomeUnknown(word) ? COMMENT_TEXT.outcomeUnknown : COMMENT_TEXT.nothingSent);

/** What a send was made for: its text and its section (`sectionKey`), and the request id it was sent with (`requestId`; absent in a
 *  record an older build saved, after the server answered `key-conflict` for the id, and for a send made on another version of
 *  the document: then the send takes a new one). `earlier`: the send was made on another version of the document (D-9281), so
 *  its section's lines may name another place and the warning shows whatever the text and the section now are. */
export interface SentFor { readonly text: string; readonly key: string; readonly requestId?: string; readonly earlier?: true }

/** Does the composer say the next send may be a second comment? After a send whose outcome was unknown, while the text or the
 *  section now differs from what ANY such send (`unknown`: all of them since the last accepted send) was made for (`current`;
 *  null: no section chosen), because an edit takes a new request id and an earlier send may have arrived. Each unknown send keeps
 *  the id it was sent with: a send of the same text and section as one of them (the last attempt's, or any unknown record's)
 *  reuses that id, so the server replays it and makes no second comment of that send; the warning shows only while another
 *  unknown send differs. A send made on another version of the document (`earlier`) always warns: its id is not sent again, so
 *  no send on this version can be the server's replay of it (D-9281). */
export const maybeSecondComment = (unknown: readonly SentFor[], current: SentFor | null): boolean =>
  unknown.some((u) => u.earlier === true || current === null || current.text !== u.text || current.key !== u.key);

/** The record of unknown-outcome sends with one more. An entry of the same text and section is not added twice: it carries the
 *  newest id (the one the latest send of those words used), and the record is returned as it was when nothing changes. */
export const withUnknown = (unknown: readonly SentFor[], add: SentFor): readonly SentFor[] => {
  const same = (u: SentFor): boolean => u.text === add.text && u.key === add.key;
  if (!unknown.some(same)) return [...unknown, add];
  if (add.requestId === undefined || unknown.every((u) => !same(u) || u.requestId === add.requestId)) return unknown;
  return unknown.map((u) => (same(u) ? { ...u, requestId: add.requestId } : u));
};

/** The id of an unknown send made for this text and section, when it carries one (the earliest such entry). */
export const unknownIdFor = (unknown: readonly SentFor[], text: string, key: string): string | null =>
  unknown.find((u) => u.text === text && u.key === key && u.requestId !== undefined)?.requestId ?? null;

/** The record without a spent id: an id the server answered `key-conflict` for is on other content, so no entry keeps it. */
export const withoutSpentId = (unknown: readonly SentFor[], spent: string): readonly SentFor[] =>
  unknown.some((u) => u.requestId === spent)
    ? unknown.map((u) => (u.requestId === spent ? { text: u.text, key: u.key, ...(u.earlier === true ? { earlier: true as const } : {}) } : u))
    : unknown;

/** How a send ended, as the record of unknown sends reads it: accepted, or the word it was refused with (a client word too). */
export type SendEnd = { readonly ok: true } | { readonly ok: false; readonly word: string };

/** The record of unknown sends a send's answer leaves: null when the send was accepted (the record is cleared), else the record.
 *  `before` is the record as it was when the send was made and `withSend` the same with the send's own entry (`withUnknown`).
 *  An unknown outcome keeps the send's entry. A refusal the server answered drops it again, but only for a composer still open:
 *  a composer that has closed may have been opened again since, and that opening may have sent the same words with the same id
 *  (`withUnknown` then changes nothing, so the stored draft reads as this composer's own last write), so a known refusal of one
 *  request says nothing of the other, and a closed composer's answer never removes an entry (review 4679 F1). A `key-conflict`
 *  spends the id: no entry keeps it (`withoutSpentId`). */
export function recordAfterAnswer(end: SendEnd, before: readonly SentFor[], withSend: readonly SentFor[], id: string, open: boolean): readonly SentFor[] | null {
  if (end.ok) return null;
  const kept = outcomeUnknown(end.word) || !open ? withSend : before;
  return end.word === 'key-conflict' ? withoutSpentId(kept, id) : kept;
}

// ===== The action's two states =====

/** The destination read as the action shows it: ready with its recipient, or off with the reason (the action is disabled and says why). */
export type DestinationView =
  | { readonly s: 'ready'; readonly programme: string; readonly coordinator: string }
  | { readonly s: 'off'; readonly why: string };

/** From the destination read's answer to the action's state; sign-in dark or absent reads "Comments need sign-in". */
export function destinationView(a: CommentAnswer<CommentDestination>): DestinationView {
  if (a.ok) return { s: 'ready', programme: a.value.programme, coordinator: a.value.coordinator };
  return { s: 'off', why: refusalSentence(a.word, a.programmes === undefined ? {} : { programmes: a.programmes }) };
}

// ===== The sections =====

/** One option of the composer's select: the key `line-lineEnd` and its text. */
export interface HeadingChoice { readonly key: string; readonly text: string }

/** The options for the headings the job listed: the heading's label, with " (line N)" when two or more share it; an empty label is
 *  "(untitled, line N)". */
export function headingChoices(headings: readonly RenderedHeading[]): HeadingChoice[] {
  const seen = new Map<string, number>();
  for (const h of headings) seen.set(h.label, (seen.get(h.label) ?? 0) + 1);
  return headings.map((h) => ({
    key: `${h.line}-${h.lineEnd}`,
    text: h.label === '' ? `(untitled, line ${h.line})` : (seen.get(h.label) ?? 0) > 1 ? `${h.label} (line ${h.line})` : h.label,
  }));
}

/** The heading a page's own fragment names: its `id` equals the fragment, raw or percent-decoded. Nothing else picks a section. */
export function explicitHeading(fragment: string | null, headings: readonly RenderedHeading[]): RenderedHeading | null {
  if (fragment === null || fragment === '') return null;
  let decoded: string | null = null;
  try { decoded = decodeURIComponent(fragment); } catch { decoded = null; }
  return headings.find((h) => h.id !== null && (h.id === fragment || h.id === decoded)) ?? null;
}

// ===== The composer's keys =====

/** The `sessionStorage` key of an unsent draft: the project and the document's place, its pin less the version (a committed pin's
 *  served ref, section and path; a draft pin's branch, section and path), so no commit, no lines and no words (D-9281). The version
 *  the draft was typed on is in the value (`Draft.version`): a draft read on another version keeps its text only where its section's
 *  own bytes are unchanged (`draftAcrossVersions`). The project is part of the key because two project directories can be checkouts
 *  of one repository, with equal refs, sections and paths: without it they would share a draft, its request id included, which the
 *  server, comparing the project, would answer `key-conflict` for (review 4679 M4). A draft an older build kept under an older key
 *  (one that named the commit) is not read: the tab's storage drops it when the tab closes. */
export const draftKey = (project: string, pin: DocPin): string =>
  `docs-comment-draft:${[project, ...(pin.kind === 'committed' ? ['committed', pin.servedRef] : ['draft', pin.branch]), pin.section, pin.path].join('\u0000')}`;

/** The version a draft was typed on: the pin's whole key (`docListPinKey`, its commit or its draft bytes included). */
export const draftVersion = (pin: DocPin): string => docListPinKey(pin);

/** A digest of a string, for telling equal text from changed text: FNV-1a over its UTF-16 code units (32 bits, hex) and its length.
 *  Not a secret and not a hash of record; a collision would only keep a draft over a section that changed. */
export function textDigest(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${s.length}:${h.toString(16).padStart(8, '0')}`;
}

/** A section's own source text: from its heading's first line up to the line before the next heading of the same or a higher level
 *  (a smaller or equal level number), or to the end of the source. Its subsections are inside it. Null when no listed heading starts
 *  at `line`. Lines are counted from 1 by the one owner the headings job counts them with (`sourceLines`: CRLF, a lone CR and LF
 *  each end a line), and joined with LF, so a file's line endings alone never tell two sections apart (review 4775 F4). */
export function sectionSource(source: string, headings: readonly RenderedHeading[], line: number): string | null {
  const at = headings.findIndex((h) => h.line === line);
  if (at < 0) return null;
  const level = headings[at]!.level;
  const next = headings.slice(at + 1).find((h) => h.level <= level);
  const lines = sourceLines(source);
  return lines.slice(line - 1, next === undefined ? lines.length : next.line - 1).join('\n');
}

/** A section's heading path: the labels of the headings above it (each the nearest earlier heading of a higher level than the one
 *  below it), the outermost first. Null when no listed heading starts at `line`. Two sections with the same own bytes under other
 *  headings are other sections (review 4775 F2). */
export function headingPath(headings: readonly RenderedHeading[], line: number): readonly string[] | null {
  const at = headings.findIndex((h) => h.line === line);
  if (at < 0) return null;
  const path: string[] = [];
  let level = headings[at]!.level;
  for (let i = at - 1; i >= 0 && level > 1; i -= 1) {
    const h = headings[i]!;
    if (h.level < level) { path.unshift(h.label); level = h.level; }
  }
  return path;
}

const samePath = (a: readonly string[] | null, b: readonly string[]): boolean =>
  a !== null && a.length === b.length && a.every((s, i) => s === b[i]);

/** The digest of a section's own source text (`sectionSource`), or null when no listed heading starts at `line`. */
export function sectionDigest(source: string, headings: readonly RenderedHeading[], line: number): string | null {
  const own = sectionSource(source, headings, line);
  return own === null ? null : textDigest(own);
}

/** What a draft typed on another version of the document leaves on this one (D-9281), decided once the headings of this version are
 *  known. A headings job that failed decides nothing, so this is never asked then: the stored draft waits for a job that succeeds
 *  (review 4775 F3).
 *  - A section of this version is the one chosen before only when its own source (`Draft.digest`) AND its heading path
 *    (`Draft.path`, the labels of the headings above it) both match (review 4775 F2). The match at the old lines wins; else exactly
 *    one match elsewhere takes the text, at its new lines. No match (a change inside the section, or a draft with no section, digest
 *    or path): the text does not come back. More than one match left and none at the old lines: the text comes back on the nearest.
 *    Whenever more than one section matches, the old lines' included, `twin` is true (review 4798 F3), so the composer says more
 *    than one section reads the same and asks the person to check the section, never that it is the one chosen then. A draft that
 *    arrives already marked (`Draft.twin`: its text stands on a section that was guessed on an earlier commit and the person has
 *    not picked one since) stays marked across this commit even when one match is left, until the person picks a section (review
 *    4822 F6).
 *  - The attempt never comes back: its request id was for the other version's pin, and is never sent with this one.
 *  - Every unknown-outcome send comes back as `earlier`, without its id: the warning says the earlier send may have arrived, and a
 *    send here takes a new id. */
export function draftAcrossVersions(
  saved: Draft, source: string, headings: readonly RenderedHeading[],
): { readonly text: string; readonly lines: SectionLines | null; readonly twin: boolean; readonly unknown: readonly SentFor[] } {
  const unknown = saved.unknown.map((u): SentFor => ({ text: u.text, key: u.key, earlier: true }));
  const none = { text: '', lines: null, twin: false, unknown };
  if (saved.lines === null || saved.digest === null || saved.path === null) return none;
  const old = saved.lines.line;
  const path = saved.path;
  const same = headings.filter((h) => sectionDigest(source, headings, h.line) === saved.digest && samePath(headingPath(headings, h.line), path));
  if (same.length === 0) return none;
  // The nearest match to the old lines: one at the old lines is at distance 0 (heading lines are unique), so it wins as the nearest.
  const pick = same.reduce((a, b) => (Math.abs(b.line - old) < Math.abs(a.line - old) ? b : a));
  return { text: saved.text, lines: { line: pick.line, lineEnd: pick.lineEnd }, twin: same.length > 1 || saved.twin, unknown };
}

/** Which note the composer says over a kept draft's section (review 4798 F2, F10): the one choice, made here, and the component only
 *  draws it. None once a send was accepted (`sent`: the select is off and the section is no longer a guess to check; review 4822
 *  F5), and none unless the kept section still stands (the select names it and the headings are ready). Then `twin` while the draft
 *  is marked: more than one section read the same as the one chosen before, on this commit or an earlier one, and the person has not
 *  picked a section since (the mark is kept with the stored draft until a pick, even after a later commit leaves one match; review
 *  5549 F6), so the composer asks them to check it and never says it is the one chosen then; else
 *  `chosen-then` when it is not the page's own section; else none. */
export type DraftNote = 'twin' | 'chosen-then';
export function draftNoteFor(o: {
  readonly savedKey: string | null; readonly key: string; readonly ready: boolean; readonly twin: boolean;
  readonly explicitKey: string | null; readonly sent: boolean;
}): DraftNote | null {
  if (o.sent || o.savedKey === null || o.key !== o.savedKey || !o.ready) return null;
  if (o.twin) return 'twin';
  return o.explicitKey !== o.savedKey ? 'chosen-then' : null;
}

/** A section's name inside the composer: its lines alone (the composer's pin is fixed for its whole life). */
export const sectionKey = (line: number, lineEnd: number): string => `${line}-${lineEnd}`;

/** A section's lines. */
export interface SectionLines { readonly line: number; readonly lineEnd: number }

/** The lines a section name holds, or null for "no section" or a name that is not `line-lineEnd`. */
export function parseSectionKey(key: string): SectionLines | null {
  const m = /^(\d+)-(\d+)$/.exec(key);
  return m === null ? null : { line: Number(m[1]), lineEnd: Number(m[2]) };
}

/** The last send's request id with what it was sent for: its text and the section's lines. */
export interface DraftAttempt { readonly requestId: string; readonly text: string; readonly lines: SectionLines }

/** A saved draft, one per document place (`draftKey`): the text as typed (`text`), the section chosen (`lines`, null: none yet), the
 *  last send's attempt (`attempt`: its request id, so a retry after a reopen reuses it while text and section are unchanged), the
 *  sends of unknown outcome (`unknown`), the version it was typed on (`version`, `draftVersion`; null: unreadable, which reads as
 *  another version) and the digest of the chosen section's own source text on that version (`digest`, `sectionDigest`; null: no
 *  section, or the headings were not known when it was written) and its heading path (`path`, `headingPath`; null as for the
 *  digest), and whether more than one section read the same as the chosen one when it came across a commit and the person has not
 *  picked a section since (`twin`, review 4798 F2). On its own version it comes back whole; on another, only as
 *  `draftAcrossVersions` decides. */
export interface Draft {
  readonly text: string;
  readonly lines: SectionLines | null;
  readonly attempt: DraftAttempt | null;
  readonly unknown: readonly SentFor[];
  readonly version: string | null;
  readonly digest: string | null;
  readonly path: readonly string[] | null;
  readonly twin: boolean;
}

const readLines = (v: unknown): SectionLines | null => {
  if (typeof v !== 'object' || v === null) return null;
  const { line, lineEnd } = v as { line?: unknown; lineEnd?: unknown };
  return Number.isInteger(line) && Number.isInteger(lineEnd) ? { line: line as number, lineEnd: lineEnd as number } : null;
};

/** A saved draft, read leniently: a store that does not hold an object with a text, a heading path (an array of strings, or null)
 *  and a several-match mark (a boolean) reads as no draft, so a value an older build kept, with no heading path or no mark, is not
 *  read (review 4775 F2, review 4798 F2); a malformed `lines`, `attempt` or `unknown` entry reads as none, field by field. Never
 *  throws. */
export function readDraft(raw: string | null): Draft | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const { text, lines, attempt, unknown, version, digest, path, twin } = v as {
      text?: unknown; lines?: unknown; attempt?: unknown; unknown?: unknown; version?: unknown; digest?: unknown; path?: unknown;
      twin?: unknown;
    };
    if (typeof text !== 'string' || typeof twin !== 'boolean') return null;
    if (path !== null && !(Array.isArray(path) && path.every((s) => typeof s === 'string'))) return null;
    let kept: DraftAttempt | null = null;
    if (typeof attempt === 'object' && attempt !== null) {
      const { requestId, text: t, lines: l } = attempt as { requestId?: unknown; text?: unknown; lines?: unknown };
      const ls = readLines(l);
      if (typeof requestId === 'string' && DOC_COMMENT_REQUEST_ID_RE.test(requestId) && typeof t === 'string' && ls !== null) {
        kept = { requestId, text: t, lines: ls };
      }
    }
    const sent: SentFor[] = [];
    if (Array.isArray(unknown)) {
      for (const e of unknown as unknown[]) {
        if (typeof e !== 'object' || e === null) continue;
        const { text: t, key: k, requestId, earlier } = e as { text?: unknown; key?: unknown; requestId?: unknown; earlier?: unknown };
        if (typeof t !== 'string' || typeof k !== 'string') continue;
        // The id is read only when it passes the grammar the attempt's does; an entry without one, or with a bad one, has none.
        const id = typeof requestId === 'string' && DOC_COMMENT_REQUEST_ID_RE.test(requestId) ? { requestId } : {};
        sent.push({ text: t, key: k, ...id, ...(earlier === true ? { earlier: true as const } : {}) });
      }
    }
    return {
      text, lines: readLines(lines), attempt: kept, unknown: sent,
      version: typeof version === 'string' ? version : null, digest: typeof digest === 'string' ? digest : null,
      path: path === null ? null : [...(path as string[])], twin,
    };
  } catch {
    return null;
  }
}

/** The composer's key: 16 random bytes as 22 characters of base64url, spelled by its one owner (`lib/base64url.ts#toB64url`). The
 *  bytes are copied into a buffer of their own, so a view over a larger buffer encodes only its 16 bytes. */
export const mintRequestId = (random: (n: number) => Uint8Array): string => toB64url(new Uint8Array(random(16)).buffer);

/** The counter line under the box: "{n} left" up to the limit (0 left at it), and past it how many characters are over and what to
 *  do. The count is the code points the text rule leaves (`stripMultiline`, trimmed). Send is off past the limit (`admitNoteText`),
 *  and this line is what tells the reader why. */
export function counterLine(text: string): string {
  const room = DOC_COMMENT_TEXT_MAX - [...stripMultiline(text).trim()].length;
  return room >= 0 ? fillSentence(COMMENT_TEXT.left, { n: room }) : fillSentence(COMMENT_TEXT.over, { n: -room, max: DOC_COMMENT_TEXT_MAX });
}

// ===== The list's rows =====

type SentFacts = Pick<DocCommentListRow, 'sentTo' | 'coordinator' | 'programmeEnded'>;

/** Where a comment went: "sent to A", "sent to A, now led by B" after a hand-over, "sent to A; the programme has ended". */
export function sentLine(row: SentFacts): string {
  if (row.programmeEnded) return fillSentence(COMMENT_TEXT.sentToEnded, { a: row.sentTo });
  if (row.coordinator !== null && row.coordinator !== row.sentTo) return fillSentence(COMMENT_TEXT.sentToLed, { a: row.sentTo, b: row.coordinator });
  return fillSentence(COMMENT_TEXT.sentTo, { a: row.sentTo });
}

/** Is Notify offered on this row? Only a Queued comment whose words stand, of a programme that has not ended. */
export const notifyOffered = (row: Pick<DocCommentListRow, 'state' | 'erasedAt' | 'programmeEnded'>): boolean =>
  row.state === 'queued' && row.erasedAt === null && !row.programmeEnded;

/** When a row's state began, in local time: `HH:MM` on the day of `now`, `YYYY-MM-DD HH:MM` on any other day, a dash for an
 *  instant this build's `Date` cannot place. */
export function commentWhen(ms: number, now: number): string {
  const d = new Date(ms);
  if (typeof ms !== 'number' || Number.isNaN(d.getTime())) return '—';
  const pad = (n: number): string => String(n).padStart(2, '0');
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const n = new Date(now);
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return sameDay ? time : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}`;
}

/** The section line of each row: "§ label", with " (line N)" when two rows of the list share a label. */
export function listLabels(rows: readonly Pick<DocCommentListRow, 'label' | 'line'>[]): string[] {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.label, (seen.get(r.label) ?? 0) + 1);
  return rows.map((r) => `§ ${r.label}` + ((seen.get(r.label) ?? 0) > 1 ? ` (line ${r.line})` : ''));
}

/** The short commit the composer says the document was read at: a committed pin's commit, a draft's head, first 8 characters. */
export const pinShort = (pin: DocPin): string => (pin.kind === 'committed' ? pin.commit : pin.head).slice(0, 8);
