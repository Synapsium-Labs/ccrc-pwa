// L0 (imports only `shared/`): comments on a document section, their vocabulary and the line check (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §4, §9; plan SC1.2). The composer (PWA) and the
// server run the one `headingAtLines`, so the composer never offers a section the server refuses, and the server checks a
// section with no Markdown parser of its own.
//
// THE LINE CHECK and THE LABEL are in `shared/docHeadingLines.ts`, a file of their own so the reader's parse worker reaches
// them and nothing else of this file, and are re-exported here unchanged: every caller imports them from this file as before.
import type { DocPin } from './docs.js';
import type { DocSectionLines } from './docHeadingLines.js';
import { DOC_COMMENT_REFUSALS } from './refusal.js';

export { DOC_COMMENT_LABEL_MAX, headingAtLines, headingAtSourceLines, sourceLines, type DocSectionLines } from './docHeadingLines.js';

/** Is `w` one of comments' own words: a refusal word (`DOC_COMMENT_REFUSALS`, one status each) or the envelope's fence info
 *  string (`DOC_COMMENT_FENCE_INFO`, SC3)? The coordination directory's kebab-word census (`server/test/mail-routes.test.ts`)
 *  admits the decider's, the store's and the doors' words through this guard: the refusal words derived from the map, and the
 *  one info string named here by its constant, the one word this guard adds by hand (review 4591 F12). */
export function isDocCommentWord(w: string): boolean {
  return (Object.keys(DOC_COMMENT_REFUSALS) as string[]).includes(w) || w === DOC_COMMENT_FENCE_INFO;
}

/** The info string of the coordinator's envelope (spec §7, SC3): the read door's fence is opened with it. */
export const DOC_COMMENT_FENCE_INFO = 'ccrc-doc-comment';

/** A comment's text and a coordinator's answer, after the text rule: 1 to this many code points (R4's number). */
export const DOC_COMMENT_TEXT_MAX = 2000;
/** Comments not yet answered, per programme, before a send answers `too-many`. */
export const DOC_COMMENT_OPEN_PER_PROGRAMME_MAX = 50;
/** Comments accepted on this console per hour, before a send answers `too-many`. */
export const DOC_COMMENT_PER_HOUR_MAX = 30;
/** The composer's key, minted once per comment: 16 to 64 characters of `[A-Za-z0-9_-]`. */
export const DOC_COMMENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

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
