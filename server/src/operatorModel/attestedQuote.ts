// The attested quote's one decider (Overlord W2, request ids B, Task B2; plan w2-request-ids.md section 5, Table 5). Ring L1,
// context C11: pure, no I/O and no imports. The reads of the cited messages are its input: the caller reads each cited
// message from the private store, and its stored hash from the request record's citations, before it asks.
//
// FOUR ANSWERS, NEVER FOLDED. A cited message renders as the operator's words only when the private store was read, the row
// is there, and the hash of its text is the hash the request stored when it cited it. Otherwise the line says why: the
// operator wiped it (`withdrawn`), it is missing or changed (`noLongerOnRecord`), or the store could not be read
// (`unmeasured`). A failed read is its own line, so a reader never takes a store outage for a withdrawal or a change, and
// a read this build does not know is `unmeasured` too: nothing unattested is ever shown as the operator's.
//
// OFF THE RECORD IS NEVER TEXT (the coordinator's ruling for stage 2, slug `off-record-is-no-longer-on-record`). A message the
// operator sent off the record reaches this decider as its own read word, with no text, and renders as no longer on record:
// Table 5 has no row for it, and the reader keeps it apart from absent so no seam folds the two.
//
// ONE ORDER: lines come in the messages' record order, ascending id. Message ids come from one increasing sequence, so the id
// is the order the operator wrote them in; only an attested line has a time, so the time cannot order the others, and a wall
// clock that stepped back cannot reorder a quote (slug `quote-order-is-record-order`).

/** One cited message as the caller read it. `storedSha` is the hash the request stored at its citation; an `ok` read's
 *  `sha256` is the hash of `text` as read (the private store's rehash), never a column taken on trust. */
export type CitedRead = {
  readonly messageId: number;
  readonly storedSha: string;
  readonly read:
    | { readonly kind: 'ok'; readonly text: string; readonly sha256: string; readonly at: number }
    | { readonly kind: 'gone' }
    | { readonly kind: 'absent' }
    | { readonly kind: 'off-record' }
    | { readonly kind: 'unmeasured' };
};

/** One line of the quote. Only the first arm carries the operator's text, and only it is marked attested. */
export type AttestedLine =
  | { readonly messageId: number; readonly at: number; readonly text: string }
  | { readonly messageId: number; readonly withdrawn: true }
  | { readonly messageId: number; readonly noLongerOnRecord: true }
  | { readonly messageId: number; readonly unmeasured: true };

export interface AttestedQuote { readonly requestId: number; readonly lines: readonly AttestedLine[] }

/** Table 5, first match wins. */
function lineOf(c: CitedRead): AttestedLine {
  const messageId = c.messageId;
  const r = c.read;
  switch (r.kind) {
    case 'unmeasured': return { messageId, unmeasured: true };
    case 'gone': return { messageId, withdrawn: true };
    case 'absent': return { messageId, noLongerOnRecord: true };
    case 'off-record': return { messageId, noLongerOnRecord: true };
    case 'ok':
      if (r.sha256 !== c.storedSha) return { messageId, noLongerOnRecord: true };
      return { messageId, at: r.at, text: r.text };
    default: return { messageId, unmeasured: true };
  }
}

/** The quote of one request: a line per cited message, in record order. A request that cites nothing has no lines. */
export function attestedQuoteOf(requestId: number, cites: readonly CitedRead[]): AttestedQuote {
  const lines = [...cites].sort((a, b) => a.messageId - b.messageId).map(lineOf);
  return { requestId, lines };
}
