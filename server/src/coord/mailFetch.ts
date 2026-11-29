// The quote a mail fetch serves beside the envelope (Overlord W2, request ids B, Task B3; plan w2-request-ids.md RI12, RI13,
// RI20). Context C5, with the private store (C11) reached only through the port this file declares. The routes that answer
// an envelope (`GET /api/mail/:id` and `GET /api/mail/inbox`) read through `quoteFor`, one renderer for both, and it never
// fails a fetch: a read that fails is an `unmeasured` line or an unmeasured quote, never a refusal.
//
// The quote is rendered at fetch and never stored: the stored envelope is served as it is, and the quote is a typed field
// beside it. It is built from the request's citations (the request store's one reader), each cited message as the private
// store reads it then (one read-ledger line each), the quote's decider (`attestedQuoteOf`) and the fetch-time name check
// (`quoteNamesOf`) against the list as it reads then, less the recipient programme's own names.
import { attestedQuoteOf, type CitedRead } from '../operatorModel/attestedQuote.js';
import { quoteNamesOf, type RenderedQuote } from '../operatorModel/quoteNames.js';
import type { NameListVerdict } from '../operatorModel/nameListState.js';
import { MESSAGE_TEXT_MAX_BYTES } from '../../../shared/operatorMessages.js';
import { pageInbox } from './envelope.js';
import { isRecipientOnlyMail } from './requestMail.js';

/** The quote read's kinds of a present row: each word once, here, so the coordination word census admits them through
 *  `isQuoteReadKebab`. */
const QUOTE_READ_KIND_MAP = {
  'on-record': 'a cited message on the record: its text, the rehash of that text and its time',
  'off-record': 'a cited message sent off the record: never its text',
} as const;
export const isQuoteReadKebab = (word: string): boolean => Object.hasOwn(QUOTE_READ_KIND_MAP, word);
type QuoteReadKind = keyof typeof QUOTE_READ_KIND_MAP;

/** One cited message as the private store's quote read answers it: never text for a message sent off the record. */
export type QuoteMessageRead =
  | { readonly kind: 'measured'; readonly value: 'absent' | { readonly kind: Extract<QuoteReadKind, 'off-record'> }
      | { readonly kind: Extract<QuoteReadKind, 'on-record'>; readonly text: string; readonly rehash: string; readonly at: number } }
  | { readonly kind: 'unmeasured'; readonly why: string };

/** The quote's reads, declared here by their consumer. `citations` and `ownNames` throw on a failed read; `message` and
 *  `nameList` answer their own unmeasured and unreadable words. */
export interface QuoteReads {
  citations(requestId: number): readonly { readonly messageId: number; readonly sha256: string }[];
  ownNames(requestId: number): readonly string[];
  message(id: number): QuoteMessageRead;
  nameList(): NameListVerdict;
}

/** The typed field beside the envelope: the rendered lines, or a quote whose citations could not be read. */
export type AttestedField = RenderedQuote | { readonly requestId: number; readonly unmeasured: true };

/** A private-store answer as the quote's decider reads it: each distinction kept, the text only for a message on the record. */
export function citedReadOf(messageId: number, storedSha: string, r: QuoteMessageRead): CitedRead {
  if (r.kind === 'unmeasured') return { messageId, storedSha, read: { kind: 'unmeasured' } };
  const v = r.value;
  if (v === 'absent') return { messageId, storedSha, read: { kind: 'absent' } };
  if (v.kind === 'on-record') return { messageId, storedSha, read: { kind: 'ok', text: v.text, sha256: v.rehash, at: v.at } };
  return { messageId, storedSha, read: { kind: 'off-record' } };
}

/** The quote of one request, read now. Own names that cannot be read are none, so a hit on them is withheld (fail closed). */
export function attestedFieldOf(reads: QuoteReads, requestId: number): AttestedField {
  let cites: readonly { readonly messageId: number; readonly sha256: string }[];
  try { cites = reads.citations(requestId); } catch { return { requestId, unmeasured: true }; }
  let own: readonly string[];
  try { own = reads.ownNames(requestId); } catch { own = []; }
  let list: NameListVerdict;
  try { list = reads.nameList(); } catch { list = { state: 'unreadable', reason: 'store' }; }
  const quote = attestedQuoteOf(requestId, cites.map((c) => citedReadOf(c.messageId, c.sha256, reads.message(c.messageId))));
  return quoteNamesOf(quote, list, own);
}

/** The answer when this server has no private store: every cited message is unmeasured, never absent. */
export const NO_PRIVATE_STORE: QuoteMessageRead = { kind: 'unmeasured', why: 'no private store' };

/** What the routes hand over to build the port: the coordination store's three reads, the private store's quote read (written
 *  inside each route handler, where the operator-message readers' census judges it), and the name list's one reader. */
export interface QuoteSources {
  readonly coord: {
    requestCitations(id: number): readonly { readonly messageId: number; readonly sha256: string }[];
    requestOwner(id: number): { readonly kind: 'owned'; readonly owner: string } | { readonly kind: 'unowned' | 'absent' };
    programHome(slug: string): string | null;
  };
  readonly message: (id: number) => QuoteMessageRead;
  readonly nameList: () => NameListVerdict;
}

/** The port over the sources. The recipient programme's own names are the request owner's slug and its home project. */
export function quoteReadsOf(s: QuoteSources): QuoteReads {
  return {
    citations: (id) => s.coord.requestCitations(id),
    ownNames: (id) => {
      const o = s.coord.requestOwner(id);
      if (o.kind !== 'owned') return [];
      const home = s.coord.programHome(o.owner);
      return home === null ? [o.owner] : [o.owner, home];
    },
    message: s.message,
    nameList: s.nameList,
  };
}

type QuotedMail = { readonly mailFromId: string; readonly requestId: number | null };

/** The one renderer every envelope route calls: a quote only for mail from the Overlord's role that names a request. */
export function quoteFor(mail: QuotedMail, reads: QuoteReads): AttestedField | undefined {
  return isRecipientOnlyMail(mail.mailFromId) && mail.requestId !== null ? attestedFieldOf(reads, mail.requestId) : undefined;
}

// THE INBOX PAGES BEFORE IT QUOTES (review 4319 F1). A quote's size is known only from the private store's read, and that read
// writes the read-ledger line, so the page cannot be cut by a quote's real size without reading entries it then cuts. It
// reserves each quote's ceiling instead: a fixed head, and per cited message a fixed line and the store's own cap on a
// message's text. The citations come from the coordination store, which writes no ledger line. Only the page's rows are then
// quoted, so an entry the page cuts reads nothing from the private store. Every entry after the first fits the budget with its
// quote's reserve; the first entry always rides (`pageInbox`), so a first entry whose text and reserve pass the budget is
// served whole, its quote with it, and that page passes its budget (review 4343 F3).
/** The fixed bytes of a quote's head, and of each line beside its text, as the page counts them. */
export const QUOTE_HEAD_BYTES = 96;
export const QUOTE_LINE_BYTES = 96;

/** The bytes a rendered quote takes in the inbox's page: its head, and each line with its text if it carries one. No source code
 *  calls it: it is the measure the reserve is proven against (a quote at the store's cap takes exactly its reserve), in
 *  `quoteReadsCases.ts` and mutant QR9. */
export function attestedBytes(f: AttestedField): number {
  if (!('lines' in f)) return QUOTE_HEAD_BYTES;
  return f.lines.reduce((n, l) => n + QUOTE_LINE_BYTES + ('text' in l ? Buffer.byteLength(l.text, 'utf8') : 0), QUOTE_HEAD_BYTES);
}

/** What the page reserves for a mail's quote before any private read: none for a mail that is not quoted; the head alone when
 *  the citations cannot be read (the quote is then the unmeasured head); else the head and each cited message at its cap. */
export function quoteReserveOf(mail: QuotedMail, reads: QuoteReads): number {
  if (!isRecipientOnlyMail(mail.mailFromId) || mail.requestId === null) return 0;
  let n: number;
  try { n = reads.citations(mail.requestId).length; } catch { return QUOTE_HEAD_BYTES; }
  return QUOTE_HEAD_BYTES + n * (QUOTE_LINE_BYTES + MESSAGE_TEXT_MAX_BYTES);
}

/** One inbox page with its quotes: cut first, each entry sized as its text and its quote's reserve, then only the page's rows
 *  quoted, each quote masked. */
export function quotedInboxPage<E extends { readonly deliveryId: number; readonly text: string; readonly row: QuotedMail }>(
  entries: readonly E[], reads: QuoteReads, budget: number, masker: { maskDeep<T>(v: T): T },
): { page: { deliveryId: number; text: string; attested?: AttestedField }[]; remaining: number } {
  const reserve = new Map(entries.map((e) => [e, quoteReserveOf(e.row, reads)]));
  const { page, remaining } = pageInbox(entries, budget, (e) => Buffer.byteLength(e.text, 'utf8') + reserve.get(e)!);
  return {
    page: page.map((e) => {
      const attested = quoteFor(e.row, reads);
      return { deliveryId: e.deliveryId, text: e.text, ...(attested === undefined ? {} : { attested: masker.maskDeep(attested) }) };
    }),
    remaining,
  };
}
