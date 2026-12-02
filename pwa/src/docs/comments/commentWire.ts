// The readers of the four comment doors' answers, and their query strings (section comments SC4.2; spec 2026-11-30 §5, §8, §10).
// Ring L1: pure, imports only `shared/`. Each reader takes `(status, body)`, which is what `lib/api.ts#readAnswer` hands it, and
// answers a `CommentAnswer`: a 2xx body is accepted only when `ok` is true and every field the console reads is present and of
// the right type (a 2xx that is not is `unreadable`, never a half-filled value); a non-2xx body `{ ok: false, error }` is that
// word, with `programmes` when it is a list of strings (`owner-ambiguous`); any other failure is `unreadable`. A request with no
// answer at all is `UNREACHABLE`. The words are the server's own, so the sentence for each is `commentWords.ts`'s.
import {
  DOC_COMMENT_STATES, branchOfPin, type DocCommentList, type DocCommentListRow, type DocCommentNotifyReceipt, type DocCommentReceipt,
} from '../../../../shared/docComments';
import type { DocPin } from '../../../../shared/docs';

/** One answer: the value, or the refusal's word (and the programmes an ambiguous owner names). */
export type CommentAnswer<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly word: string; readonly programmes?: readonly string[] };

/** The destination read's 200: the programme and its coordinator session. */
export interface CommentDestination { readonly programme: string; readonly coordinator: string }

/** No answer came at all (the request never completed). */
export const UNREACHABLE: CommentAnswer<never> = { ok: false, word: 'unreachable' };
const UNREADABLE: CommentAnswer<never> = { ok: false, word: 'unreadable' };

type Rec = Readonly<Record<string, unknown>>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNumOrNull = (v: unknown): boolean => v === null || isNum(v);
const isStrOrNull = (v: unknown): boolean => v === null || isStr(v);

/** The one reader: a 2xx goes to `ok`, which accepts the body or says it is not one; anything else is a refusal's word. */
function read<T>(status: number, body: unknown, ok: (b: Rec) => T | null): CommentAnswer<T> {
  if (status >= 200 && status < 300) {
    if (!isRec(body) || body.ok !== true) return UNREADABLE;
    const value = ok(body);
    return value === null ? UNREADABLE : { ok: true, value };
  }
  if (!isRec(body) || body.ok !== false || !isStr(body.error)) return UNREADABLE;
  const p = body.programmes;
  return Array.isArray(p) && p.every(isStr) ? { ok: false, word: body.error, programmes: p as readonly string[] } : { ok: false, word: body.error };
}

export const readDestination = (status: number, body: unknown): CommentAnswer<CommentDestination> =>
  read(status, body, (b) => (isStr(b.programme) && isStr(b.coordinator) ? { programme: b.programme, coordinator: b.coordinator } : null));

export const readReceipt = (status: number, body: unknown): CommentAnswer<DocCommentReceipt> =>
  read(status, body, (b) => (isNum(b.id) && isStr(b.sentTo) && isNum(b.at) && typeof b.replay === 'boolean' ? (b as unknown as DocCommentReceipt) : null));

export const readNotify = (status: number, body: unknown): CommentAnswer<DocCommentNotifyReceipt> =>
  read(status, body, (b) => (isStr(b.sentTo) && typeof b.replay === 'boolean' ? (b as unknown as DocCommentNotifyReceipt) : null));

/** Every field of a row the console reads, checked. */
function rowOk(r: unknown): r is DocCommentListRow {
  return isRec(r) && isNum(r.id) && isNum(r.line) && isNum(r.lineEnd) && isNum(r.at) && isStr(r.label) && isStr(r.sentTo)
    && isStr(r.state) && (DOC_COMMENT_STATES as readonly string[]).includes(r.state)
    && isNumOrNull(r.readAt) && isNumOrNull(r.answeredAt) && isNumOrNull(r.erasedAt) && isStrOrNull(r.text) && isStrOrNull(r.answer)
    && isStrOrNull(r.coordinator) && typeof r.programmeEnded === 'boolean';
}

export const readList = (status: number, body: unknown): CommentAnswer<DocCommentList> =>
  read(status, body, (b) => (Array.isArray(b.comments) && b.comments.every(rowOk) && typeof b.more === 'boolean' ? (b as unknown as DocCommentList) : null));

/** The destination read's query: the document's place and, when the pin names a branch, that branch (a tag names none). */
export function destinationQuery(project: string, pin: DocPin): string {
  const q = new URLSearchParams({ project, section: pin.section, path: pin.path });
  const branch = branchOfPin(pin);
  if (branch !== null) q.set('branch', branch);
  return q.toString();
}

/** The console list's query for one document. */
export const listQuery = (project: string, section: string, path: string): string => new URLSearchParams({ project, section, path }).toString();
