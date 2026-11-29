// The quote's builders over its reads (Overlord W2, request ids B; review 4319 F1 and F3, review 4343 F1 and F5):
// `attestedFieldOf`, `quoteReadsOf`, `quoteFor`, `quoteReserveOf`, `attestedBytes` and `quotedInboxPage` in
// `server/src/coord/mailFetch.ts`, over stub reads that throw or answer, written once here for `mail-quote-reads.test.ts` and for
// the mutant set `QUOTE_READS_SET` (defined in `sim/quoteReadsSets.ts`, spread into `sim/requestSets.ts`'s registry).
// - Only mail from the Overlord's role is quoted: a coordinator's mail naming a request carries no quote and reads nothing.
// - A failed citations read is the whole quote unmeasured, and reads no message (A7's departure, `quote-unmeasured-whole`).
// - A failed own-names read subtracts no names, so a hit on the owner's name is withheld (`own-names-fail-closed`).
// - A failed name-list read withholds every attested line.
// - The recipient programme's own names are the request owner's slug and its home project, and nothing wider.
// - The inbox page reserves each quote's ceiling before any private read and quotes only its own rows, so an entry the page
//   cuts reads nothing from the private store (F1). Neutral fixture names only.
import { expect } from 'vitest';
import { CANARY, entriesOf, entryOf } from '../../shared/private-names.mjs';
import { MESSAGE_TEXT_MAX_BYTES } from '../../shared/operatorMessages.js';
import type { NameListVerdict } from '../src/operatorModel/nameListState.js';
import type { QuoteMessageRead, QuoteReads, QuoteSources } from '../src/coord/mailFetch.js';
import type { SuiteCase } from './sim/mutate.js';

export type QuoteReadsModule = Pick<typeof import('../src/coord/mailFetch.js'),
  'attestedFieldOf' | 'quoteReadsOf' | 'quoteFor' | 'quoteReserveOf' | 'attestedBytes' | 'quotedInboxPage' | 'QUOTE_HEAD_BYTES'
  | 'QUOTE_LINE_BYTES'>;

const KEY = 'quote-reads-test-key-0123456789';
const OWNER = 'yarnwick';
const HOME = 'quillmoor';
const OTHER = 'zorbquix';
const SHA = 'a'.repeat(64);
const BUDGET = 20 * 1024;
const SECRET = 'fixture-secret-to-mask';

const listOf = (names: readonly string[]): NameListVerdict => ({
  state: 'list',
  list: { key: KEY, entries: [entryOf(CANARY, 'part', KEY), ...names.flatMap((n) => entriesOf(n, 'part', KEY))] },
  rows: names.length, uploadedAt: 1000, generation: 3,
});
const onRecord = (text: string, at = 100): QuoteMessageRead => ({ kind: 'measured', value: { kind: 'on-record', text, rehash: SHA, at } });

interface Stub extends QuoteReads { readonly read: number[]; readonly cited: number[] }
/** Stub reads: `cites` maps a request id to its cited message ids; `texts` maps a message id to its text (else absent). Each
 *  read can be made to throw. `read` lists every message read, `cited` every citations read. */
function stub(o: {
  cites?: Record<number, number[]>; texts?: Record<number, string>; own?: readonly string[]; list?: NameListVerdict;
  citesThrow?: boolean; ownThrow?: boolean; listThrow?: boolean;
} = {}): Stub {
  const read: number[] = [];
  const cited: number[] = [];
  return {
    read, cited,
    citations: (id) => {
      cited.push(id);
      if (o.citesThrow) throw new Error('citations read failed');
      return (o.cites?.[id] ?? []).map((messageId) => ({ messageId, sha256: SHA }));
    },
    ownNames: () => { if (o.ownThrow) throw new Error('own names read failed'); return o.own ?? []; },
    message: (id) => { read.push(id); const t = o.texts?.[id]; return t === undefined ? { kind: 'measured', value: 'absent' } : onRecord(t, id * 10); },
    nameList: () => { if (o.listThrow) throw new Error('name list read failed'); return o.list ?? { state: 'none' }; },
  };
}
/** The coordination store's three reads, for `quoteReadsOf`. The programme row (and so its home) is the owner's slug's alone,
 *  as the store keys it, so a lookup by any other key finds no row (review 4343 F5). `asked` lists every slug looked up. */
function sources(owner: { kind: 'owned'; owner: string } | { kind: 'unowned' | 'absent' }, home: string | null,
  s: Stub, list: NameListVerdict, asked: string[] = []): QuoteSources {
  return {
    coord: { requestCitations: (id) => s.citations(id), requestOwner: () => owner,
      programHome: (slug) => { asked.push(slug); return owner.kind === 'owned' && slug === owner.owner ? home : null; } },
    message: s.message,
    nameList: () => list,
  };
}
const OVERLORD = 'overlord';
const entry = (deliveryId: number, text: string, mailFromId: string, requestId: number | null) =>
  ({ deliveryId, text, row: { mailFromId, requestId } });
const masker = { maskDeep<T>(v: T): T { return JSON.parse(JSON.stringify(v).replaceAll(SECRET, '[masked]')) as T; } };
const pad = (n: number): string => 'x'.repeat(n);

export function quoteReadsCases(m: QuoteReadsModule): Record<string, SuiteCase> {
  const reserveOne = m.QUOTE_HEAD_BYTES + m.QUOTE_LINE_BYTES + MESSAGE_TEXT_MAX_BYTES;
  return {
    'a citations read that throws answers the whole quote unmeasured, and reads no message': () => {
      const s = stub({ citesThrow: true, texts: { 3: 'words' } });
      expect(m.attestedFieldOf(s, 5)).toStrictEqual({ requestId: 5, unmeasured: true });
      expect(s.read).toEqual([]);
    },
    'an own-names read that throws subtracts no names: a line naming the owner is withheld (own-names-fail-closed)': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: `ask ${OWNER} about it` }, ownThrow: true, list: listOf([OWNER]) });
      expect(m.attestedFieldOf(s, 5)).toStrictEqual({ requestId: 5, lines: [{ messageId: 3, withheld: true }] });
    },
    'the same line with the owner\'s name readable as its own is rendered': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: `ask ${OWNER} about it` }, own: [OWNER], list: listOf([OWNER]) });
      expect(m.attestedFieldOf(s, 5)).toStrictEqual({ requestId: 5, lines: [{ messageId: 3, at: 30, text: `ask ${OWNER} about it` }] });
    },
    'a name-list read that throws withholds every attested line, and keeps the other lines': () => {
      const s = stub({ cites: { 5: [3, 4] }, texts: { 3: 'names nobody' }, listThrow: true });
      expect(m.attestedFieldOf(s, 5)).toStrictEqual({ requestId: 5, lines: [{ messageId: 3, withheld: true }, { messageId: 4, noLongerOnRecord: true }] });
    },
    'every cited message is read once, in message order, with no list uploaded every line renders': () => {
      const s = stub({ cites: { 5: [4, 3] }, texts: { 3: 'first words', 4: 'second words' } });
      expect(m.attestedFieldOf(s, 5)).toStrictEqual({ requestId: 5, lines: [
        { messageId: 3, at: 30, text: 'first words' }, { messageId: 4, at: 40, text: 'second words' }] });
      expect([...s.read].sort()).toEqual([3, 4]);
      expect(s.cited).toEqual([5]);
    },
    'the owner\'s home project is one of its own names: a line naming it is rendered': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: `deploy to ${HOME} first` } });
      const reads = m.quoteReadsOf(sources({ kind: 'owned', owner: OWNER }, HOME, s, listOf([HOME, OWNER])));
      expect(reads.ownNames(5)).toEqual([OWNER, HOME]);
      expect(m.attestedFieldOf(reads, 5)).toStrictEqual({ requestId: 5, lines: [{ messageId: 3, at: 30, text: `deploy to ${HOME} first` }] });
    },
    'own names are the owner and its home only: another listed name is still withheld': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: `deploy to ${OTHER} first` } });
      const reads = m.quoteReadsOf(sources({ kind: 'owned', owner: OWNER }, HOME, s, listOf([OTHER])));
      expect(m.attestedFieldOf(reads, 5)).toStrictEqual({ requestId: 5, lines: [{ messageId: 3, withheld: true }] });
    },
    'the home project is looked up by the owner\'s slug, never by the request id (review 4343 F5)': () => {
      const asked: string[] = [];
      const reads = m.quoteReadsOf(sources({ kind: 'owned', owner: OWNER }, HOME, stub(), { state: 'none' }, asked));
      expect(reads.ownNames(5)).toEqual([OWNER, HOME]);
      expect(asked).toEqual([OWNER]);
    },
    'a coordinator\'s mail naming a request is never quoted: no quote field, and no citation or message read (review 4343 F1)': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: 'the operator words' } });
      expect(m.quoteFor({ mailFromId: 'coordinator-a', requestId: 5 }, s)).toBeUndefined();
      const out = m.quotedInboxPage([entry(11, 'hello', 'coordinator-a', 5)], s, BUDGET, masker);
      expect(out).toStrictEqual({ page: [{ deliveryId: 11, text: 'hello' }], remaining: 0 });
      expect(s.cited).toEqual([]);
      expect(s.read).toEqual([]);
    },
    'an owner with no programme row exempts its slug alone; an unowned or absent request exempts nothing': () => {
      const s = stub();
      expect(m.quoteReadsOf(sources({ kind: 'owned', owner: OWNER }, null, s, { state: 'none' })).ownNames(5)).toEqual([OWNER]);
      expect(m.quoteReadsOf(sources({ kind: 'unowned' }, HOME, s, { state: 'none' })).ownNames(5)).toEqual([]);
      expect(m.quoteReadsOf(sources({ kind: 'absent' }, HOME, s, { state: 'none' })).ownNames(5)).toEqual([]);
    },
    'the port passes the citations, the message read and the name list through unchanged': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: 'words' } });
      const list = listOf([OTHER]);
      const reads = m.quoteReadsOf(sources({ kind: 'absent' }, null, s, list));
      expect(reads.citations(5)).toEqual([{ messageId: 3, sha256: SHA }]);
      expect(reads.message(3)).toEqual(onRecord('words', 30));
      expect(reads.nameList()).toBe(list);
    },
    'a mail not from the Overlord\'s role, or naming no request, reserves nothing and reads no citation': () => {
      const s = stub({ cites: { 5: [3] } });
      expect(m.quoteReserveOf({ mailFromId: 'coordinator-a', requestId: 5 }, s)).toBe(0);
      expect(m.quoteReserveOf({ mailFromId: OVERLORD, requestId: null }, s)).toBe(0);
      expect(s.cited).toEqual([]);
    },
    'an Overlord mail reserves the head and each cited message at its cap; an unreadable citations read reserves the head': () => {
      expect(m.quoteReserveOf({ mailFromId: OVERLORD, requestId: 5 }, stub({ cites: { 5: [3, 4] } })))
        .toBe(m.QUOTE_HEAD_BYTES + 2 * (m.QUOTE_LINE_BYTES + MESSAGE_TEXT_MAX_BYTES));
      expect(m.quoteReserveOf({ mailFromId: OVERLORD, requestId: 5 }, stub({ cites: { 5: [] } }))).toBe(m.QUOTE_HEAD_BYTES);
      expect(m.quoteReserveOf({ mailFromId: OVERLORD, requestId: 5 }, stub({ citesThrow: true }))).toBe(m.QUOTE_HEAD_BYTES);
    },
    'a quote\'s bytes are its head and each line with its text\'s UTF-8 bytes, and a quote at the cap fits its reserve': () => {
      expect(m.attestedBytes({ requestId: 5, unmeasured: true })).toBe(m.QUOTE_HEAD_BYTES);
      expect(m.attestedBytes({ requestId: 5, lines: [{ messageId: 3, at: 1, text: 'é' }, { messageId: 4, withheld: true }] }))
        .toBe(m.QUOTE_HEAD_BYTES + 2 * m.QUOTE_LINE_BYTES + 2);
      const atCap = { requestId: 5, lines: [{ messageId: 3, at: 1, text: pad(MESSAGE_TEXT_MAX_BYTES) }] };
      expect(m.attestedBytes(atCap)).toBe(reserveOne);
    },
    'two pages of Overlord entries: only the first page\'s cited messages are read, and the cut entry reads nothing': () => {
      const s = stub({ cites: { 5: [3], 6: [4] }, texts: { 3: 'first words', 4: 'second words' } });
      const first = m.quotedInboxPage([entry(11, pad(200), OVERLORD, 5), entry(12, pad(200), OVERLORD, 6)], s, BUDGET, masker);
      expect(first.page.map((e) => e.deliveryId)).toEqual([11]);
      expect(first.remaining).toBe(1);
      expect(s.read).toEqual([3]);
      const second = m.quotedInboxPage([entry(12, pad(200), OVERLORD, 6)], s, BUDGET, masker);
      expect(second.page.map((e) => e.deliveryId)).toEqual([12]);
      expect(s.read).toEqual([3, 4]);
    },
    'a page whose budget the quote would pass: the Overlord entry waits for the next page, unread': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: 'words' } });
      const out = m.quotedInboxPage([entry(11, pad(5000), 'coordinator-a', null), entry(12, pad(200), OVERLORD, 5)], s, BUDGET, masker);
      expect(out.page.map((e) => e.deliveryId)).toEqual([11]);
      expect(out.remaining).toBe(1);
      expect(s.read).toEqual([]);
      expect(out.page[0]).toStrictEqual({ deliveryId: 11, text: pad(5000) });
    },
    'the first entry always rides, its quote read in full, even when its reserve alone passes the budget': () => {
      const s = stub({ cites: { 5: [3, 4] }, texts: { 3: 'first words', 4: 'second words' } });
      const out = m.quotedInboxPage([entry(11, pad(10), OVERLORD, 5), entry(12, pad(10), 'coordinator-a', null)], s, BUDGET, masker);
      expect(out.page.map((e) => e.deliveryId)).toEqual([11]);
      expect(out.remaining).toBe(1);
      expect([...s.read].sort()).toEqual([3, 4]);
    },
    'entries that fit share a page: an ordinary entry carries no quote field, and each quote is masked': () => {
      const s = stub({ cites: { 5: [3] }, texts: { 3: `the key is ${SECRET}` } });
      const out = m.quotedInboxPage([entry(11, 'hello', 'coordinator-a', null), entry(12, 'relay', OVERLORD, 5)], s, BUDGET, masker);
      expect(out.remaining).toBe(0);
      expect(out.page).toStrictEqual([
        { deliveryId: 11, text: 'hello' },
        { deliveryId: 12, text: 'relay', attested: { requestId: 5, lines: [{ messageId: 3, at: 30, text: 'the key is [masked]' }] } },
      ]);
    },
  };
}
