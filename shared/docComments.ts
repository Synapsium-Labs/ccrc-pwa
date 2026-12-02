// L0 (imports only `shared/`): comments on a document section, their vocabulary and the line check (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §4, §9; plan SC1.2). The composer (PWA) and the
// server run the one `headingAtLines`, so the composer never offers a section the server refuses, and the server checks a
// section with no Markdown parser of its own.
//
// THE LINE CHECK. A section is the first and last source line of one heading (1-based, inclusive, as the reader library's
// `data-line` marks them) and its level. The text is split by the parser's line model (`\r\n`, a lone `\r`, `\n`), and
// exactly two shapes pass:
//   ATX     `line === lineEnd`: up to three spaces, exactly `level` `#`, then a space, a tab or the end of the line;
//   Setext  `lineEnd > line`: lines `line` to `lineEnd - 1` not blank, the first of them led by at most three spaces and
//           no tab and not starting (after those spaces) with a quote marker or a list marker, and line `lineEnd` up to
//           three spaces, then a run of `=` (level 1) or `-` (level 2), with only spaces or tabs after.
// Anything else is no heading. So a heading whose own line is indented four or more (or by a tab), or starts with a quote
// or a list marker, is refused in both arms. The residuals (spec §4, stated; D-9219, the line check in place of a server
// parse): there is no parser, so a heading-shaped line inside a code fence or an HTML block passes if a client names its
// lines; and the Setext arm does not ask whether the renderer makes its lines a heading, so an ATX line, an underline or a
// table row over an underline passes, and a range may start inside a paragraph. The harm in every case is a wrong label on that client's own
// comment; the route and the owner do not move.
//
// THE LABEL is read from those lines by the server, never taken from a client: the ATX text without its markers and
// without a closing `#` run, or the Setext lines joined by a space. It passes `stripLine` and is cut to
// `DOC_COMMENT_LABEL_MAX` code points. It is document text, untrusted, and shown as text only.
import type { DocPin } from './docs.js';
import { DOC_COMMENT_REFUSALS } from './refusal.js';
import { stripLine } from './unprintable.js';

/** Is `w` one of comments' own words: a refusal word (`DOC_COMMENT_REFUSALS`, one status each) or the envelope's fence info
 *  string (`DOC_COMMENT_FENCE_INFO`, SC3)? The coordination directory's kebab-word census (`server/test/mail-routes.test.ts`)
 *  admits the decider's, the store's and the doors' words through this guard: the refusal words derived from the map, and the
 *  one info string named here by its constant, the one word this guard adds by hand (review 4591 F12). */
export function isDocCommentWord(w: string): boolean {
  return (Object.keys(DOC_COMMENT_REFUSALS) as string[]).includes(w) || w === DOC_COMMENT_FENCE_INFO;
}

/** The info string of the coordinator's envelope (spec §7, SC3): the read door's fence is opened with it. */
export const DOC_COMMENT_FENCE_INFO = 'ccrc-doc-comment';

/** One section: its heading's first and last source line (1-based, inclusive) and its level (1 to 6). */
export interface DocSectionLines {
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
}

/** A comment's text and a coordinator's answer, after the text rule: 1 to this many code points (R4's number). */
export const DOC_COMMENT_TEXT_MAX = 2000;
/** A section's label, read from the source: cut to this many code points. */
export const DOC_COMMENT_LABEL_MAX = 200;
/** Comments not yet answered, per programme, before a send answers `too-many`. */
export const DOC_COMMENT_OPEN_PER_PROGRAMME_MAX = 50;
/** Comments accepted on this console per hour, before a send answers `too-many`. */
export const DOC_COMMENT_PER_HOUR_MAX = 30;
/** The composer's key, minted once per comment: 16 to 64 characters of `[A-Za-z0-9_-]`. */
export const DOC_COMMENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** The source lines, split by the parser's line model: `\r\n`, a lone `\r` and `\n` each end a line. */
export function sourceLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/);
}

const isLine = (n: number): boolean => Number.isInteger(n) && n >= 1;
const isBlank = (s: string): boolean => /^[ \t]*$/.test(s);
/** Up to three spaces of indentation: four or more make an indented code block. */
const LEAD = '^ {0,3}';

/** The label as shown: `stripLine`, then cut to `DOC_COMMENT_LABEL_MAX` code points. */
function labelOf(raw: string): string {
  return [...stripLine(raw)].slice(0, DOC_COMMENT_LABEL_MAX).join('').trim();
}

/** The text of an ATX heading line of `level`, or null when the line is not one. A closing `#` run is dropped when a
 *  space or a tab stands before it (or it is the whole text), as CommonMark reads it. */
function atxText(lineText: string, level: number): string | null {
  // `s`: U+2028 and U+2029 are no line ending to the parser, so `.` must match them inside a heading's text.
  const m = new RegExp(`${LEAD}#{${level}}(?:[ \\t]+(.*))?$`, 's').exec(lineText);
  if (m === null) return null;
  const content = (m[1] ?? '').replace(/[ \t]+$/, '');
  if (/^#+$/.test(content)) return '';
  return content.replace(/[ \t]+#+$/, '');
}

/** The level a Setext underline line gives (1 for `=`, 2 for `-`), or null when the line is not one. */
function setextLevel(lineText: string): 1 | 2 | null {
  const m = new RegExp(`${LEAD}(=+|-+)[ \\t]*$`).exec(lineText);
  if (m === null) return null;
  return m[1]!.startsWith('=') ? 1 : 2;
}

/** Does the line start, after up to three spaces, with a quote marker (`>`) or a list marker (`-`, `*`, `+`, or one to
 *  nine digits then `.` or `)`, each followed by a space, a tab or the end of the line)? */
const startsWithContainerMarker = (lineText: string): boolean =>
  new RegExp(`${LEAD}(?:>|(?:[-*+]|[0-9]{1,9}[.)])(?:[ \\t]|$))`).test(lineText);

/** Is the line indented four or more spaces, or by a tab among its leading whitespace? The ATX arm's `LEAD` refuses the same
 *  lines; the Setext arm asks it of its first body line, so both arms keep one indent rule (review 4546 F1). */
const indentedPastLead = (lineText: string): boolean => /^(?: {4}| {0,3}\t)/.test(lineText);

/** Spec §4's line check: is there a heading of `s.level` at `s.line` to `s.lineEnd` of `text`, and what is its label? */
export function headingAtLines(text: string, s: DocSectionLines): { ok: true; label: string } | { ok: false } {
  return headingAtSourceLines(sourceLines(text), s);
}

/** `headingAtLines` over text already split by `sourceLines`: the one check, for a caller that asks it of many headings of one
 *  text (the composer's headings job, SC4.1) and so splits the text once rather than once per heading. */
export function headingAtSourceLines(lines: readonly string[], s: DocSectionLines): { ok: true; label: string } | { ok: false } {
  const { line, lineEnd, level } = s;
  if (!isLine(line) || !isLine(lineEnd) || !Number.isInteger(level) || level < 1 || level > 6) return { ok: false };
  if (lineEnd < line) return { ok: false };
  if (lineEnd > lines.length) return { ok: false };
  if (lineEnd === line) {
    const t = atxText(lines[line - 1]!, level);
    return t === null ? { ok: false } : { ok: true, label: labelOf(t) };
  }
  if (setextLevel(lines[lineEnd - 1]!) !== level) return { ok: false };
  const body = lines.slice(line - 1, lineEnd - 1);
  if (body.some(isBlank) || indentedPastLead(body[0]!) || startsWithContainerMarker(body[0]!)) return { ok: false };
  return { ok: true, label: labelOf(body.join(' ')) };
}

// ===== SC2: the accepted record, its notice and the console's list (spec §6, §9; plan SC2.3 to SC2.5) =====

/** An answered comment's words, answer and digests are erased this long after `answeredAt`; an unanswered one this long after
 *  its programme's `planEndAt` (spec §9, retention's recommended default). */
export const DOC_COMMENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** The console's list: at most this many rows a page, and this many when the query names no `limit`. */
export const DOC_COMMENT_LIST_MAX = 100;
export const DOC_COMMENT_LIST_DEFAULT = 50;

/** The notice's subject: `doc-comment:<id>`, the id alone. */
export function docCommentSubject(id: number): string {
  return `doc-comment:${id}`;
}

/** The notice's body (spec §6, K5): the id, the programme slug and the verb that reads it. Never the words, the path or the
 *  label: those leave the server only through the coordinator's read door. */
export function docCommentNoticeBody(id: number, programme: string): string {
  return `Doc comment ${id} for ${programme}: read it with ccrc-api comments read ${id}`;
}

const DOC_COMMENT_SUBJECT_RE = /^doc-comment:[1-9][0-9]*$/;

/** Is this mail a comment's notice (system mail from `operator` whose subject is `docCommentSubject`'s)? The watcher's push
 *  lane records such a mail and never pushes it: the operator is not pushed about their own comment (spec §6, S10; D-9226). */
export function isDocCommentMail(m: { readonly fromId: string; readonly subject: string }): boolean {
  return m.fromId === 'operator' && DOC_COMMENT_SUBJECT_RE.test(m.subject);
}

/** A committed pin: what every stored comment names (K3). */
export type DocCommittedPin = Extract<DocPin, { kind: 'committed' }>;

/** The committed pin a pin names (spec §4, §6): a committed pin itself; a draft's head, served as `refs/heads/<branch>`. The
 *  ONE derivation: the pinned read reads a draft's head through it, and the replay compares a draft-origin request against
 *  it, with no read. Whether the draft's bytes ARE that commit's is the pinned read's question, not this function's. */
export function committedPinOf(pin: DocPin): DocCommittedPin {
  if (pin.kind === 'committed') return pin;
  return { kind: 'committed', commit: pin.head, servedRef: `refs/heads/${pin.branch}`, section: pin.section, path: pin.path };
}

/** A committed pin's served ref with exactly one qualified prefix removed, or a draft pin's branch. A served ref with
 *  neither prefix (a tag, a bare name) names no branch: null, and the run tie is not asked. */
export function branchOfPin(pin: DocPin): string | null {
  if (pin.kind === 'draft') return pin.branch;
  for (const prefix of ['refs/heads/', 'refs/remotes/origin/']) {
    if (pin.servedRef.startsWith(prefix)) {
      const rest = pin.servedRef.slice(prefix.length);
      return rest === '' ? null : rest;
    }
  }
  return null;
}

/** What the preview showed, carried by the send so a moved owner fails it (`owner-changed`). It names no recipient the
 *  server would use: it can only make a send fail (T3). */
export interface DocCommentExpect {
  readonly programme: string;
  readonly coordinator: string;
}

/** `POST /api/doc-comments`'s body: the composer's key, the document as opened, the section's lines, the preview, the text. */
export interface DocCommentSendAsk {
  readonly requestId: string;
  readonly project: string;
  readonly pin: DocPin;
  readonly section: DocSectionLines;
  readonly expect: DocCommentExpect;
  readonly text: string;
}

/** The send's 200: the comment, the programme it belongs to, the coordinator notified, when, and whether this answer is the
 *  first receipt again (`replay`). */
export interface DocCommentReceipt {
  readonly ok: true;
  readonly id: number;
  readonly programme: string;
  readonly sentTo: string;
  readonly at: number;
  readonly replay: boolean;
}

/** A comment's state, from its times (spec §3): Queued, Read, Answered. Erased is a fact beside it, never a state. */
export type DocCommentState = 'queued' | 'read' | 'answered';
/** The states, once (the wire-totality ring's sibling map), and the list derived from it. */
export const DOC_COMMENT_STATE_MAP: Record<DocCommentState, true> = { queued: true, read: true, answered: true };
export const DOC_COMMENT_STATES = Object.keys(DOC_COMMENT_STATE_MAP) as DocCommentState[];

/** One row of the console's list. `text` and `answer` are null once erased; `coordinator` is the programme's current bound
 *  session beside `sentTo`, and `programmeEnded` says the programme has ended (spec §7: "sent to A; the programme has ended"). */
export interface DocCommentListRow {
  readonly id: number;
  readonly project: string;
  readonly pin: DocCommittedPin;
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
  readonly label: string;
  readonly programme: string;
  readonly state: DocCommentState;
  readonly at: number;
  readonly readAt: number | null;
  readonly answeredAt: number | null;
  readonly erasedAt: number | null;
  readonly text: string | null;
  readonly answer: string | null;
  readonly sentTo: string;
  readonly coordinator: string | null;
  readonly programmeEnded: boolean;
}

/** `GET /api/doc-comments`'s 200: newest first; `more` when an older page exists (ask again with `before` = the last id). */
export interface DocCommentList {
  readonly ok: true;
  readonly comments: readonly DocCommentListRow[];
  readonly more: boolean;
}

// ===== SC3: the coordinator's side (spec §7, §10; plan SC3.1 to SC3.4) =====

/** One row of the coordinator's list (`GET /api/programmes/:slug/doc-comments`): the comment's place, pin, lines, state and
 *  times. No words and no label: those reach the coordinator only inside the read door's envelope. */
export interface DocCommentCoordRow {
  readonly id: number;
  readonly project: string;
  readonly pin: DocCommittedPin;
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
  readonly state: DocCommentState;
  readonly at: number;
  readonly readAt: number | null;
  readonly sentTo: string;
  readonly notifiedAt: number;
}

/** The coordinator's list's 200: the programme's comments not answered and not erased, oldest last (newest first). */
export interface DocCommentCoordList {
  readonly ok: true;
  readonly programme: string;
  readonly comments: readonly DocCommentCoordRow[];
}

/** The record the read door returns beside the envelope: ids, place, lines, state and times, and the sign-in's hash. No words,
 *  no label and no answer: the envelope alone carries them, fenced. */
export interface DocCommentRecord {
  readonly id: number;
  readonly programme: string;
  readonly project: string;
  readonly pin: DocCommittedPin;
  readonly line: number;
  readonly lineEnd: number;
  readonly level: number;
  readonly state: DocCommentState;
  readonly signIn: string;
  readonly at: number;
  readonly readAt: number | null;
  readonly answeredAt: number | null;
  readonly erasedAt: number | null;
}

/** `POST /api/doc-comments/:id/read`'s 200: the record, and the envelope as the server rendered it (the client prints it as
 *  served). */
export interface DocCommentRead {
  readonly ok: true;
  readonly comment: DocCommentRecord;
  readonly envelope: string;
}

/** `POST /api/doc-comments/:id/answer`'s 200: the comment, its programme, when it was answered, and whether this answer is the
 *  first one again (`replay`: the same answer, nothing written, nothing raised). */
export interface DocCommentAnswerReceipt {
  readonly ok: true;
  readonly id: number;
  readonly programme: string;
  readonly answeredAt: number;
  readonly replay: boolean;
}

/** `POST /api/doc-comments/:id/renotify`'s 200: the coordinator notified and when; `replay` when that session and uuid had the
 *  notice already, so no mail was queued. */
export interface DocCommentNotifyReceipt {
  readonly ok: true;
  readonly id: number;
  readonly sentTo: string;
  readonly notifiedAt: number;
  readonly replay: boolean;
}

/** The operator's one notice for a first answer (spec §7, Figure 2's push): the id and the programme, never a word. */
export function docCommentAnsweredNotice(id: number, programme: string): { readonly title: string; readonly body: string } {
  return { title: `Comment ${id} answered`, body: `A coordinator answered comment ${id} (${programme})` };
}
