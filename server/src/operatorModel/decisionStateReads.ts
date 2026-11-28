// Overlord W2, the decision model's state reads for a message and a mail (ticket `decision-model-state-reads-for-message-and-mail`;
// plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-decision-model.md, question 7 and Task 9). Ring: L3, context Operator Model
// (C11): an adapter of the decision model's port `DecisionStateReads` (`coord/decisionModelPort.ts`, declared by its consumer, the
// anchor-set lane), over the private store's by-id read and the coordination store's one-row mail read, each handed in typed by
// what it calls. It decides nothing beyond the port's three answers; which refs need a read is `labelQueue.ts#cardRefNeeds`, the
// one parser of a record's refs (L1, pure).
//
// THE ONE LANE READER (the coordinator's ruling, call 2073). The words of the operator's messages are read in one place, and outside
// it only inside a named route handler. This file is the one exception: the only caller of the private store's by-id read outside
// a handler, held by name in `operator-message-readers.test.ts`'s lane-reader list. The lane asks it ONLY for a row whose host is
// not hosted (`decisionModel.ts#privateStateHosted`, asked before any read).
//
// THE TEXT GOES NOWHERE BUT THE ANSWER. A message's text and a mail's body live only in the fields this returns to the lane's
// rebuild, and from there in the request the existing ask makes of a local or zero-retention host. Nothing here stores, logs or
// throws; a store's reason and a thrown value are dropped, so `unmeasured` carries no text.
//
// Every other case is the inner reader's, unchanged: refs that cite no message and no mail (programme refs, inline fields, a goals
// version alone) go to it as they are. A goals version beside a message still has no reader, and answers `unresolvable`, as before.
import { DECISION_QUESTIONS, type DecisionRowId } from '../../../shared/decisionModel.js';
import type { DecisionStateReads } from '../coord/decisionModelPort.js';
import { cardRefNeeds } from '../coord/labelQueue.js';

/** The private store's by-id read, as this adapter calls it (`OperatorModelStore.messageById`). */
export interface StateReadMessages {
  messageById(id: number): { kind: 'measured'; value: { readonly text: string } | 'absent' } | { kind: 'unmeasured'; why: string };
}
/** The coordination store's one-row mail read (`CoordStore.mailOrigin`), the reader the label card door uses; null for no mail. */
export interface StateReadMail { mailOrigin(id: number): { readonly body: string } | null }

type Read = { text: string } | 'absent' | 'unmeasured';

function messageText(messages: StateReadMessages | undefined, id: number): Read {
  if (messages === undefined) return 'unmeasured';
  try {
    const r = messages.messageById(id);
    if (r.kind === 'unmeasured') return 'unmeasured';
    return r.value === 'absent' ? 'absent' : { text: r.value.text };
  } catch {
    return 'unmeasured';
  }
}

function mailText(mail: StateReadMail | undefined, id: number): Read {
  if (mail === undefined) return 'unmeasured';
  try {
    const m = mail.mailOrigin(id);
    return m === null ? 'absent' : { text: m.body };
  } catch {
    return 'unmeasured';
  }
}

/** True when a ref of the case cites a message or a mail by the row's catalogue fields. */
const citesPrivateText = (row: DecisionRowId, refs: Readonly<Record<string, unknown>>): boolean => Object.keys(refs).some((name) => {
  const kind = DECISION_QUESTIONS[row].fields.find((f) => f.name === name)?.refKind;
  return kind === 'message' || kind === 'mail';
});

/** The state reads for a message and a mail ref, with `inner` (the composition root's inline reader) for every other case. A ref
 *  proven absent makes the case `unresolvable` whatever another read answered; a read that could not be made makes it `unmeasured`. */
export function privateStateReadsOf(messages: StateReadMessages | undefined, mail: StateReadMail | undefined,
  inner: DecisionStateReads): DecisionStateReads {
  return {
    fieldsOf(row, refs, inline) {
      if (!citesPrivateText(row, refs)) return inner.fieldsOf(row, refs, inline);
      const needs = cardRefNeeds(DECISION_QUESTIONS[row], refs);
      if (needs.kind !== 'reads') return 'unresolvable';
      const out: Record<string, string | readonly string[]> = { ...refs };
      let unread = false;
      for (const r of needs.reads) {
        const texts: string[] = [];
        for (const id of r.ids) {
          const t = r.refKind === 'message' ? messageText(messages, id) : mailText(mail, id);
          if (t === 'absent') return 'unresolvable';
          if (t === 'unmeasured') unread = true;
          else texts.push(t.text);
        }
        out[r.name] = typeof refs[r.name] === 'string' ? texts[0] ?? '' : texts;
      }
      return unread ? 'unmeasured' : { ...out, ...inline };
    },
  };
}
