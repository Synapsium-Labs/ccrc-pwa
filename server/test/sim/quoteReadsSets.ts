// The mutant set of the quote's builders (Overlord W2, request ids B; review 4319 F1 and F3), beside `requestSets.ts`'s
// citations set CR1-CR4, whose registry spreads it. Each mutant names the case in `quoteReadsCases.ts` that kills it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet } from './mutate.js';
import { quoteReadsCases, type QuoteReadsModule } from '../quoteReadsCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const KEY = 'server/src/coord/mailFetch.ts';

const QUOTE_READS_SET: MutantSet<QuoteReadsModule> = { modulePath: path.join(ROOT, KEY), suite: quoteReadsCases, mutants: [
  // 'a citations read that throws answers the whole quote unmeasured, and reads no message'
  { id: 'QR1 a failed citations read throws out of the fetch', old: 'try { cites = reads.citations(requestId); } catch { return { requestId, unmeasured: true }; }',
    new: 'cites = reads.citations(requestId);' },
  // 'an own-names read that throws subtracts no names: a line naming the owner is withheld (own-names-fail-closed)'
  { id: 'QR2 a failed own-names read throws out of the fetch', old: 'try { own = reads.ownNames(requestId); } catch { own = []; }',
    new: 'own = reads.ownNames(requestId);' },
  // 'a name-list read that throws withholds every attested line, and keeps the other lines'
  { id: 'QR3 a failed name-list read reads as no list uploaded', old: "catch { list = { state: 'unreadable', reason: 'store' }; }",
    new: "catch { list = { state: 'none' }; }" },
  // 'the owner\'s home project is one of its own names: a line naming it is rendered'
  { id: 'QR4 the home project dropped from the own names', old: 'return home === null ? [o.owner] : [o.owner, home];', new: 'return [o.owner];' },
  // 'own names are the owner and its home only: another listed name is still withheld'
  { id: 'QR5 an unowned request exempts the home project', old: "if (o.kind !== 'owned') return [];", new: "if (o.kind !== 'owned') return [s.coord.programHome('') ?? ''];" },
  // 'a mail not from the Overlord\'s role, or naming no request, reserves nothing and reads no citation'
  { id: 'QR6 ordinary mail reserves a quote', old: 'if (!isRecipientOnlyMail(mail.mailFromId) || mail.requestId === null) return 0;',
    new: 'if (mail.requestId === null) return 0;' },
  // 'an Overlord mail reserves the head and each cited message at its cap; an unreadable citations read reserves the head'
  { id: 'QR7 the reserve ignores how many messages are cited', old: 'return QUOTE_HEAD_BYTES + n * (QUOTE_LINE_BYTES + MESSAGE_TEXT_MAX_BYTES);',
    new: 'return QUOTE_HEAD_BYTES + QUOTE_LINE_BYTES + MESSAGE_TEXT_MAX_BYTES;' },
  { id: 'QR8 an unreadable citations read reserves nothing', old: 'catch { return QUOTE_HEAD_BYTES; }', new: 'catch { return 0; }' },
  // 'a quote\'s bytes are its head and each line with its text\'s UTF-8 bytes, and a quote at the cap fits its reserve'
  { id: 'QR9 a line\'s text left out of the quote\'s bytes', old: "('text' in l ? Buffer.byteLength(l.text, 'utf8') : 0)", new: '0' },
  // 'a page whose budget the quote would pass: the Overlord entry waits for the next page, unread'
  { id: 'QR10 the page cut by the text alone', old: "(e) => Buffer.byteLength(e.text, 'utf8') + reserve.get(e)!", new: "(e) => Buffer.byteLength(e.text, 'utf8')" },
  // 'two pages of Overlord entries: only the first page\'s cited messages are read, and the cut entry reads nothing'
  { id: 'QR11 every entry quoted before the page is cut', old: '  const { page, remaining } = pageInbox(entries, budget,',
    new: '  for (const e of entries) quoteFor(e.row, reads);\n  const { page, remaining } = pageInbox(entries, budget,' },
  // 'entries that fit share a page: an ordinary entry carries no quote field, and each quote is masked'
  { id: 'QR12 a quote served unmasked', old: '{ attested: masker.maskDeep(attested) }', new: '{ attested }' },
  // 'a coordinator\'s mail naming a request is never quoted: no quote field, and no citation or message read (review 4343 F1)'
  { id: 'QR13 the quote\'s role term dropped: any mail naming a request is quoted',
    old: 'return isRecipientOnlyMail(mail.mailFromId) && mail.requestId !== null ? attestedFieldOf(reads, mail.requestId) : undefined;',
    new: 'return mail.requestId !== null ? attestedFieldOf(reads, mail.requestId) : undefined;' },
  // 'the home project is looked up by the owner\'s slug, never by the request id (review 4343 F5)'
  { id: 'QR14 the home looked up by the request id', old: 'const home = s.coord.programHome(o.owner);', new: 'const home = s.coord.programHome(String(id));' },
] };

/** Spread into `requestSets.ts#REQUEST_MUTANT_SETS`, keyed `<path>#<function>`. */
export const QUOTE_READS_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#attestedFieldOf`]: QUOTE_READS_SET as MutantSet<never>,
};
