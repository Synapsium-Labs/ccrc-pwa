// The quote's fetch-time private-name check (Overlord W2, request ids B, Task B3; the relay plan's "The other end, at fetch",
// carried to this piece and ruled in by the coordinator for stage 2). Ring L1, context C11: pure, no I/O. It takes the
// quote's lines, the private-name list as the fetch read it, and the recipient programme's own names, and answers the lines
// to render.
//
// ONLY AN ATTESTED LINE IS MATCHED: the other lines carry no text. An attested line that hits an entry of the list, less the
// entries the recipient programme's own names make under the list's key, is withheld under its own word, apart from
// withdrawn, no longer on record and unmeasured. A list never uploaded renders every line; a list that cannot be read, or
// one the matcher refuses, withholds every attested line (fail closed). The matcher and the list reader are the ones on
// `main` (`privateNameHits`, `readPrivateNameList`): no second matcher, no copy of the list. A withheld line carries its id
// only, and nothing here logs or throws a line's text.
import { MODES, entriesOf, privateNameHits } from '../../../shared/private-names.mjs';
import type { AttestedLine, AttestedQuote } from './attestedQuote.js';
import type { NameListVerdict } from './nameListState.js';

/** A rendered line: one of the quote's four, or an attested line held back because it names a private name. */
export type RenderedLine = AttestedLine | { readonly messageId: number; readonly withheld: true };
export interface RenderedQuote { readonly requestId: number; readonly lines: readonly RenderedLine[] }

const isAttested = (l: AttestedLine): l is Extract<AttestedLine, { text: string }> => 'text' in l;
const withheld = (messageId: number): RenderedLine => ({ messageId, withheld: true });

/** The entry ids (`h8`) the owner's names make under `key`, in every mode: a hit on one of these is the recipient's own. */
function ownIdsOf(ownNames: readonly string[], key: string): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const name of ownNames) {
    if (name === '') continue;
    for (const mode of MODES) for (const e of entriesOf(name, mode, key)) ids.add(e.h.slice(0, 8));
  }
  return ids;
}

/** Each attested line against the list, less the owner's own names; the other lines pass as they are. */
export function quoteNamesOf(quote: AttestedQuote, list: NameListVerdict, ownNames: readonly string[]): RenderedQuote {
  if (list.state === 'none') return { requestId: quote.requestId, lines: quote.lines };
  if (list.state !== 'list') {
    return { requestId: quote.requestId, lines: quote.lines.map((l) => (isAttested(l) ? withheld(l.messageId) : l)) };
  }
  let own: ReadonlySet<string>;
  try { own = ownIdsOf(ownNames, list.list.key); } catch { own = new Set(); }
  const lines = quote.lines.map((l): RenderedLine => {
    if (!isAttested(l)) return l;
    let hits: readonly string[];
    try { hits = privateNameHits(l.text, list.list); } catch { return withheld(l.messageId); }
    return hits.some((h) => !own.has(h)) ? withheld(l.messageId) : l;
  });
  return { requestId: quote.requestId, lines };
}
