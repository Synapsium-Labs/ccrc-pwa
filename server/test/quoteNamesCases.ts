// The fetch-time private-name check's cases (Overlord W2, request ids B, Task B3; plan w2-request-ids.md RI12, section 5, and the
// relay plan's "The other end, at fetch"), written once here for `quote-names.test.ts` and for the mutant set later.
// `quoteNamesOf(quote, list, ownNames)` is pure. Only an attested line (one with text) is matched: a hit that is not the
// recipient's own name withholds it under its id alone. A list never uploaded renders every line; a list that cannot be read,
// or one the matcher refuses, withholds every attested line. The other lines pass by reference. Neutral fixture names only.
import { expect } from 'vitest';
import { CANARY, entriesOf, entryOf } from '../../shared/private-names.mjs';
import type { AttestedLine, AttestedQuote } from '../src/operatorModel/attestedQuote.js';
import type { NameListVerdict } from '../src/operatorModel/nameListState.js';
import type { SuiteCase } from './sim/mutate.js';

export type QuoteNamesModule = Pick<typeof import('../src/operatorModel/quoteNames.js'), 'quoteNamesOf'>;

const KEY = 'quote-names-test-key-0123456789';
const OTHER_KEY = 'quote-names-other-key-9876543210';
const NAME = 'zorbquix';
const OTHER_NAME = 'flimflam';
const OWNER_NAME = 'yarnwick';

type Mode = 'part' | 'exact' | 'run' | 'words';
const listOf = (names: readonly string[], key: string = KEY, mode: Mode = 'part'): NameListVerdict => ({
  state: 'list',
  list: { key, entries: [entryOf(CANARY, 'part', key), ...names.flatMap((n) => entriesOf(n, mode, key))] },
  rows: names.length, uploadedAt: 1000, generation: 3,
});

const attested = (messageId: number, text: string, at = messageId * 10): AttestedLine => ({ messageId, at, text });
const quoteOf = (lines: AttestedLine[], requestId = 5): AttestedQuote => ({ requestId, lines });
const keysOf = (line: object): string[] => Object.keys(line).sort();
const FREE = 'a sentence that names nobody on any list';

export function quoteNamesCases(m: QuoteNamesModule): Record<string, SuiteCase> {
  return {
    'an attested line that hits a private name is withheld, with its id and the word withheld and nothing else': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, `ask ${NAME} about it`)]), listOf([NAME]), []);
      expect(out).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, withheld: true }] });
      expect(keysOf(out.lines[0]!)).toEqual(['messageId', 'withheld']);
    },
    'a withheld line leaves its text and its time nowhere in the whole answer': () => {
      const text = `ask ${NAME} about the unmistakable-marker-phrase`;
      const out = m.quoteNamesOf(quoteOf([attested(11, text, 987654)]), listOf([NAME]), []);
      const json = JSON.stringify(out);
      expect(json).not.toContain(NAME);
      expect(json).not.toContain('unmistakable-marker-phrase');
      expect(json).not.toContain('987654');
    },
    'an attested line that hits nothing is rendered as it came': () => {
      const line = attested(11, FREE);
      const out = m.quoteNamesOf(quoteOf([line]), listOf([NAME]), []);
      expect(out).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, at: 110, text: FREE }] });
      expect(out.lines[0]).toBe(line);
    },
    'a hit on the recipient\'s own name is rendered unchanged': () => {
      const line = attested(11, `ask ${OWNER_NAME} about it`);
      const out = m.quoteNamesOf(quoteOf([line]), listOf([OWNER_NAME]), [OWNER_NAME]);
      expect(out.lines).toStrictEqual([{ messageId: 11, at: 110, text: `ask ${OWNER_NAME} about it` }]);
    },
    'the same hit is withheld when the name is not the recipient\'s own': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, `ask ${OWNER_NAME} about it`)]), listOf([OWNER_NAME]), [NAME]);
      expect(out.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'own names that are empty strings subtract nothing': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, `ask ${NAME} about it`)]), listOf([NAME]), ['', '']);
      expect(out.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'the owner\'s name removes only the owner\'s ids: a line naming the owner and another private name is withheld': () => {
      const out = m.quoteNamesOf(
        quoteOf([attested(11, `${OWNER_NAME} and ${OTHER_NAME} met`)]), listOf([OWNER_NAME, OTHER_NAME]), [OWNER_NAME]);
      expect(out.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'a line naming only the owner is rendered while a line naming the owner and another is withheld, in one quote': () => {
      const out = m.quoteNamesOf(quoteOf([
        attested(1, `${OWNER_NAME} alone`),
        attested(2, `${OWNER_NAME} with ${OTHER_NAME}`),
        attested(3, `${OTHER_NAME} alone`),
      ]), listOf([OWNER_NAME, OTHER_NAME]), [OWNER_NAME]);
      expect(out.lines).toStrictEqual([
        { messageId: 1, at: 10, text: `${OWNER_NAME} alone` },
        { messageId: 2, withheld: true },
        { messageId: 3, withheld: true },
      ]);
    },
    'a list never uploaded renders every line as it came, the same objects': () => {
      const lines: AttestedLine[] = [attested(1, `ask ${NAME}`), { messageId: 2, withdrawn: true }];
      const q = quoteOf(lines);
      const out = m.quoteNamesOf(q, { state: 'none' }, []);
      expect(out).toStrictEqual({ requestId: 5, lines });
      expect(out.lines[0]).toBe(lines[0]);
      expect(out.lines[1]).toBe(lines[1]);
    },
    'an unreadable list withholds every attested line, whatever its text': () => {
      const out = m.quoteNamesOf(quoteOf([attested(1, FREE), attested(2, `ask ${NAME}`)]), { state: 'unreadable', reason: 'store' }, []);
      expect(out.lines).toStrictEqual([{ messageId: 1, withheld: true }, { messageId: 2, withheld: true }]);
      expect(JSON.stringify(out)).not.toContain(FREE);
    },
    'an unreadable list, whatever its reason, withholds the attested line': () => {
      for (const reason of ['key-unreadable', 'list-missing', 'key-missing', 'key-mismatch'] as const) {
        const out = m.quoteNamesOf(quoteOf([attested(1, FREE)]), { state: 'unreadable', reason }, []);
        expect(out.lines).toStrictEqual([{ messageId: 1, withheld: true }]);
      }
    },
    'an unreadable list leaves the withdrawn, no-longer-on-record and unmeasured lines as they are': () => {
      const lines: AttestedLine[] = [
        { messageId: 1, withdrawn: true }, { messageId: 2, noLongerOnRecord: true }, { messageId: 3, unmeasured: true },
        attested(4, FREE),
      ];
      const out = m.quoteNamesOf(quoteOf(lines), { state: 'unreadable', reason: 'store' }, []);
      expect(out.lines).toStrictEqual([
        { messageId: 1, withdrawn: true }, { messageId: 2, noLongerOnRecord: true }, { messageId: 3, unmeasured: true },
        { messageId: 4, withheld: true },
      ]);
    },
    'a list that changed between send and fetch: the same quote renders as the list reads when fetched': () => {
      const q = quoteOf([attested(11, `ask ${NAME} about it`)]);
      const before = m.quoteNamesOf(q, listOf([NAME]), []);
      const after = m.quoteNamesOf(q, listOf([OTHER_NAME]), []);
      expect(before.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
      expect(after.lines).toStrictEqual([{ messageId: 11, at: 110, text: `ask ${NAME} about it` }]);
      expect(m.quoteNamesOf(q, listOf([NAME]), []).lines).toStrictEqual(before.lines);
    },
    'a list that grew a name since the send withholds the line the older list let through': () => {
      const q = quoteOf([attested(11, `ask ${NAME} about it`)]);
      expect(m.quoteNamesOf(q, listOf([OTHER_NAME]), []).lines).toStrictEqual([{ messageId: 11, at: 110, text: `ask ${NAME} about it` }]);
      expect(m.quoteNamesOf(q, listOf([OTHER_NAME, NAME]), []).lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'a list the matcher refuses (a key that is too short) withholds the attested line and does not throw': () => {
      const bad = listOf([NAME], 'short');
      let out: ReturnType<QuoteNamesModule['quoteNamesOf']> | undefined;
      expect(() => { out = m.quoteNamesOf(quoteOf([attested(11, FREE), attested(12, `ask ${NAME}`)]), bad, []); }).not.toThrow();
      expect(out!.lines).toStrictEqual([{ messageId: 11, withheld: true }, { messageId: 12, withheld: true }]);
    },
    'a list the matcher refuses (no canary first) withholds the attested line and does not throw': () => {
      const noCanary: NameListVerdict = { state: 'list', list: { key: KEY, entries: entriesOf(NAME, 'part', KEY) }, rows: 1, uploadedAt: 1, generation: 1 };
      let out: ReturnType<QuoteNamesModule['quoteNamesOf']> | undefined;
      expect(() => { out = m.quoteNamesOf(quoteOf([attested(11, FREE)]), noCanary, []); }).not.toThrow();
      expect(out!.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'a list the matcher refuses leaves the other lines as they are': () => {
      const bad = listOf([NAME], 'short');
      const out = m.quoteNamesOf(quoteOf([{ messageId: 1, withdrawn: true }, attested(2, FREE), { messageId: 3, unmeasured: true }]), bad, []);
      expect(out.lines).toStrictEqual([{ messageId: 1, withdrawn: true }, { messageId: 2, withheld: true }, { messageId: 3, unmeasured: true }]);
    },
    'a list under another key does not match a name hashed under the first key': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, `ask ${NAME}`)]), listOf([NAME], OTHER_KEY), []);
      expect(out.lines).toStrictEqual([{ messageId: 11, withheld: true }]);
    },
    'the owner\'s names are hashed under the list\'s own key': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, `ask ${OWNER_NAME}`)]), listOf([OWNER_NAME], OTHER_KEY), [OWNER_NAME]);
      expect(out.lines).toStrictEqual([{ messageId: 11, at: 110, text: `ask ${OWNER_NAME}` }]);
    },
    'the non-attested lines of a readable list pass by reference, matched or not': () => {
      const w: AttestedLine = { messageId: 1, withdrawn: true };
      const n: AttestedLine = { messageId: 2, noLongerOnRecord: true };
      const u: AttestedLine = { messageId: 3, unmeasured: true };
      const out = m.quoteNamesOf(quoteOf([w, n, u]), listOf([NAME]), []);
      expect(out.lines[0]).toBe(w);
      expect(out.lines[1]).toBe(n);
      expect(out.lines[2]).toBe(u);
    },
    'an attested line that is not withheld is the same object that came in': () => {
      const line = attested(11, FREE);
      expect(m.quoteNamesOf(quoteOf([line]), listOf([NAME]), []).lines[0]).toBe(line);
    },
    'the request id passes through, for every list state': () => {
      const q = quoteOf([attested(1, FREE)], 4242);
      expect(m.quoteNamesOf(q, { state: 'none' }, []).requestId).toBe(4242);
      expect(m.quoteNamesOf(q, { state: 'unreadable', reason: 'store' }, []).requestId).toBe(4242);
      expect(m.quoteNamesOf(q, listOf([NAME]), []).requestId).toBe(4242);
      expect(m.quoteNamesOf(q, listOf([NAME], 'short'), []).requestId).toBe(4242);
    },
    'the order of the lines is kept, withheld lines in their own places': () => {
      const out = m.quoteNamesOf(quoteOf([
        attested(30, FREE), attested(10, `ask ${NAME}`), { messageId: 20, withdrawn: true }, attested(40, `${NAME} again`),
      ]), listOf([NAME]), []);
      expect(out.lines.map((l) => l.messageId)).toEqual([30, 10, 20, 40]);
      expect(out.lines.map((l) => 'withheld' in l)).toEqual([false, true, false, true]);
    },
    'an empty quote is an empty quote for every list state': () => {
      const q = quoteOf([], 9);
      expect(m.quoteNamesOf(q, { state: 'none' }, [])).toStrictEqual({ requestId: 9, lines: [] });
      expect(m.quoteNamesOf(q, { state: 'unreadable', reason: 'store' }, [])).toStrictEqual({ requestId: 9, lines: [] });
      expect(m.quoteNamesOf(q, listOf([NAME]), [])).toStrictEqual({ requestId: 9, lines: [] });
    },
    'the input quote and its lines are not mutated': () => {
      const q = quoteOf([attested(11, `ask ${NAME}`), attested(12, FREE)]);
      Object.freeze(q.lines[0]); Object.freeze(q.lines[1]); Object.freeze(q.lines); Object.freeze(q);
      const before = JSON.stringify(q);
      m.quoteNamesOf(q, listOf([NAME]), []);
      expect(JSON.stringify(q)).toBe(before);
    },
    'a name list with an attested line of empty text renders it': () => {
      const out = m.quoteNamesOf(quoteOf([attested(11, '')]), listOf([NAME]), []);
      expect(out.lines).toStrictEqual([{ messageId: 11, at: 110, text: '' }]);
    },
  };
}
