// The attested quote's cases (Overlord W2 request ids, plan w2-request-ids.md Task B2, Table 5 "attestedQuoteOf"), written once here
// for `attested-quote.test.ts` and for the mutant set in `sim/requestSets.ts`. `attestedQuoteOf` is pure: the reads are its input.
// Per cited message, first match wins: a failed read is `unmeasured` (never withdrawn, never no longer on record); a `gone` row is
// `withdrawn`; an absent row or a hash that is not the stored one is `noLongerOnRecord`; otherwise the text, its id and its time.
// A `read.kind` no build here knows is `unmeasured`, never attested. Lines come in record order (ascending message id).
import { expect } from 'vitest';
import type { SuiteCase } from './sim/mutate.js';

export type AttestedQuoteModule = Pick<typeof import('../src/operatorModel/attestedQuote.js'), 'attestedQuoteOf'>;
type CitedRead = import('../src/operatorModel/attestedQuote.js').CitedRead;

const H1 = 'a'.repeat(64);
const H2 = 'b'.repeat(64);
const H3 = 'c'.repeat(64);

const ok = (messageId: number, text: string, sha: string, at: number, storedSha: string = sha): CitedRead =>
  ({ messageId, storedSha, read: { kind: 'ok', text, sha256: sha, at } });
const gone = (messageId: number, storedSha: string = H1): CitedRead => ({ messageId, storedSha, read: { kind: 'gone' } });
const absent = (messageId: number, storedSha: string = H1): CitedRead => ({ messageId, storedSha, read: { kind: 'absent' } });
const unmeasured = (messageId: number, storedSha: string = H1): CitedRead => ({ messageId, storedSha, read: { kind: 'unmeasured' } });
const offRecord = (messageId: number, storedSha: string = H1): CitedRead => ({ messageId, storedSha, read: { kind: 'off-record' } });
/** A read a newer build could send: a kind none of the four, reached by a cast. */
const unknownKind = (messageId: number, storedSha: string = H1): CitedRead =>
  ({ messageId, storedSha,
    read: { kind: 'recovered-from-backup', text: 'words', sha256: storedSha, at: 5 } as unknown as CitedRead['read'] });

const keysOf = (line: object): string[] => Object.keys(line).sort();

function deepFreeze(cites: CitedRead[]): readonly CitedRead[] {
  for (const c of cites) { Object.freeze(c.read); Object.freeze(c); }
  return Object.freeze(cites);
}

export function attestedQuoteCases(m: AttestedQuoteModule): Record<string, SuiteCase> {
  return {
    'a failed read of the private store is an unmeasured line and nothing else': () => {
      const q = m.attestedQuoteOf(5, [unmeasured(11)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, unmeasured: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'unmeasured']);
    },
    'a gone row is a withdrawn line and nothing else': () => {
      const q = m.attestedQuoteOf(5, [gone(11)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, withdrawn: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'withdrawn']);
    },
    'an absent row is a no-longer-on-record line and nothing else': () => {
      const q = m.attestedQuoteOf(5, [absent(11)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, noLongerOnRecord: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'noLongerOnRecord']);
    },
    'a row whose hash is not the one the request stored is a no-longer-on-record line, and its text is not shown': () => {
      const q = m.attestedQuoteOf(5, [ok(11, 'words that were edited after the citation', H2, 90, H1)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, noLongerOnRecord: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'noLongerOnRecord']);
    },
    'a row whose hash is the stored one is attested with its id, its time and its text': () => {
      const q = m.attestedQuoteOf(5, [ok(11, 'the first sentence the operator wrote', H1, 1234)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, at: 1234, text: 'the first sentence the operator wrote' }] });
      expect(keysOf(q.lines[0]!)).toEqual(['at', 'messageId', 'text']);
    },
    'an attested line with empty text and a time of zero is still attested, both passed through': () => {
      const q = m.attestedQuoteOf(5, [ok(11, '', H1, 0)]);
      expect(q.lines).toStrictEqual([{ messageId: 11, at: 0, text: '' }]);
    },
    'a read kind none of the four is an unmeasured line, never attested, even when it carries a matching hash and text': () => {
      const q = m.attestedQuoteOf(5, [unknownKind(11)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, unmeasured: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'unmeasured']);
    },
    'an unknown read kind is not folded into withdrawn or no-longer-on-record': () => {
      const line = m.attestedQuoteOf(5, [unknownKind(11)]).lines[0]!;
      expect('withdrawn' in line).toBe(false);
      expect('noLongerOnRecord' in line).toBe(false);
      expect('text' in line).toBe(false);
    },
    'an unmeasured read is never withdrawn and never no-longer-on-record': () => {
      const line = m.attestedQuoteOf(5, [unmeasured(11)]).lines[0]!;
      expect('withdrawn' in line).toBe(false);
      expect('noLongerOnRecord' in line).toBe(false);
      expect(line).toStrictEqual({ messageId: 11, unmeasured: true });
    },
    'in a mixed list the unmeasured line stays unmeasured and the others keep their own words': () => {
      const q = m.attestedQuoteOf(5, [
        ok(10, 'kept words', H1, 100), unmeasured(11), gone(12), absent(13), ok(14, 'changed words', H3, 140, H2),
      ]);
      expect(q.lines).toStrictEqual([
        { messageId: 10, at: 100, text: 'kept words' },
        { messageId: 11, unmeasured: true },
        { messageId: 12, withdrawn: true },
        { messageId: 13, noLongerOnRecord: true },
        { messageId: 14, noLongerOnRecord: true },
      ]);
      const unm = q.lines[1]!;
      expect('withdrawn' in unm).toBe(false);
      expect('noLongerOnRecord' in unm).toBe(false);
    },
    'the four answers stay four: attested, withdrawn, changed and unmeasured are each their own line': () => {
      const q = m.attestedQuoteOf(5, [ok(1, 't', H1, 10), gone(2), ok(3, 'u', H2, 30, H1), unmeasured(4)]);
      expect(q.lines.map((l) => keysOf(l))).toEqual([
        ['at', 'messageId', 'text'],
        ['messageId', 'withdrawn'],
        ['messageId', 'noLongerOnRecord'],
        ['messageId', 'unmeasured'],
      ]);
    },
    'gone is not the same line as absent': () => {
      const q = m.attestedQuoteOf(5, [gone(1), absent(2)]);
      expect(q.lines).toStrictEqual([{ messageId: 1, withdrawn: true }, { messageId: 2, noLongerOnRecord: true }]);
    },
    'a gone row is withdrawn whatever hash the request stored': () => {
      const q = m.attestedQuoteOf(5, [gone(1, H1), gone(2, H3)]);
      expect(q.lines).toStrictEqual([{ messageId: 1, withdrawn: true }, { messageId: 2, withdrawn: true }]);
    },
    'lines come in record order, ascending message id, whatever order the cites were given in': () => {
      const q = m.attestedQuoteOf(5, [
        ok(30, 'third', H3, 300), ok(10, 'first', H1, 100), ok(20, 'second', H2, 200),
      ]);
      expect(q.lines).toStrictEqual([
        { messageId: 10, at: 100, text: 'first' },
        { messageId: 20, at: 200, text: 'second' },
        { messageId: 30, at: 300, text: 'third' },
      ]);
    },
    'lines of every kind are ordered by message id, since a line with no time has only its id': () => {
      const q = m.attestedQuoteOf(5, [absent(40), unmeasured(20), ok(30, 'mid', H1, 5), gone(10)]);
      expect(q.lines.map((l) => l.messageId)).toEqual([10, 20, 30, 40]);
      expect(q.lines[0]).toStrictEqual({ messageId: 10, withdrawn: true });
      expect(q.lines[1]).toStrictEqual({ messageId: 20, unmeasured: true });
      expect(q.lines[2]).toStrictEqual({ messageId: 30, at: 5, text: 'mid' });
      expect(q.lines[3]).toStrictEqual({ messageId: 40, noLongerOnRecord: true });
    },
    'when a wall clock stepped back, the id order still wins over the times': () => {
      const q = m.attestedQuoteOf(5, [ok(21, 'written later by the id', H2, 100), ok(20, 'written earlier by the id', H1, 900)]);
      expect(q.lines).toStrictEqual([
        { messageId: 20, at: 900, text: 'written earlier by the id' },
        { messageId: 21, at: 100, text: 'written later by the id' },
      ]);
    },
    'the id order is numeric, not the order of the ids as text': () => {
      const q = m.attestedQuoteOf(5, [ok(100, 'c', H3, 3), ok(9, 'a', H1, 1), ok(20, 'b', H2, 2)]);
      expect(q.lines.map((l) => l.messageId)).toEqual([9, 20, 100]);
    },
    'a request citing three messages, one gone and one changed: the third is attested and the lines are exact': () => {
      const q = m.attestedQuoteOf(77, [
        ok(103, 'what the operator said third', H3, 3000),
        gone(101, H1),
        ok(102, 'what the operator said second, since edited', H3, 2000, H2),
      ]);
      expect(q).toStrictEqual({
        requestId: 77,
        lines: [
          { messageId: 101, withdrawn: true },
          { messageId: 102, noLongerOnRecord: true },
          { messageId: 103, at: 3000, text: 'what the operator said third' },
        ],
      });
    },
    'each cite is compared with its own stored hash, not with another cite\'s': () => {
      const q = m.attestedQuoteOf(5, [ok(1, 'one', H1, 10, H2), ok(2, 'two', H2, 20, H1)]);
      expect(q.lines).toStrictEqual([{ messageId: 1, noLongerOnRecord: true }, { messageId: 2, noLongerOnRecord: true }]);
    },
    'a hash that differs only in letter case is a mismatch': () => {
      const stored = 'abcdef0123456789'.repeat(4);
      const q = m.attestedQuoteOf(5, [ok(1, 'text', stored.toUpperCase(), 10, stored), ok(2, 'text', stored, 20, stored.toUpperCase())]);
      expect(q.lines).toStrictEqual([{ messageId: 1, noLongerOnRecord: true }, { messageId: 2, noLongerOnRecord: true }]);
    },
    'a read hash that is a prefix of the stored hash is a mismatch': () => {
      const stored = 'abcdef0123456789'.repeat(4);
      const q = m.attestedQuoteOf(5, [ok(1, 'text', stored.slice(0, 32), 10, stored)]);
      expect(q.lines).toStrictEqual([{ messageId: 1, noLongerOnRecord: true }]);
    },
    'a stored hash that is a prefix of the read hash is a mismatch': () => {
      const read = 'abcdef0123456789'.repeat(4);
      const q = m.attestedQuoteOf(5, [ok(1, 'text', read, 10, read.slice(0, 32))]);
      expect(q.lines).toStrictEqual([{ messageId: 1, noLongerOnRecord: true }]);
    },
    'a hash that differs in its last character only is a mismatch': () => {
      const q = m.attestedQuoteOf(5, [ok(1, 'text', `${'a'.repeat(63)}b`, 10, H1)]);
      expect(q.lines).toStrictEqual([{ messageId: 1, noLongerOnRecord: true }]);
    },
    'no cites is an empty quote': () => {
      expect(m.attestedQuoteOf(5, [])).toStrictEqual({ requestId: 5, lines: [] });
    },
    'the request id is the argument, for any number of cites': () => {
      expect(m.attestedQuoteOf(42, []).requestId).toBe(42);
      expect(m.attestedQuoteOf(9001, [ok(1, 't', H1, 1)]).requestId).toBe(9001);
      expect(m.attestedQuoteOf(0, [gone(1)]).requestId).toBe(0);
    },
    'one line per cite': () => {
      const cites = [ok(1, 'a', H1, 1), gone(2), absent(3), unmeasured(4), ok(5, 'b', H2, 5, H1), unknownKind(6)];
      expect(m.attestedQuoteOf(5, cites).lines).toHaveLength(cites.length);
    },
    'a non-attested line never carries text or a time, even when the read held both': () => {
      const q = m.attestedQuoteOf(5, [
        ok(1, 'changed words', H2, 10, H1), gone(2), absent(3), unmeasured(4), unknownKind(5),
      ]);
      expect(q.lines).toHaveLength(5);
      for (const line of q.lines) {
        expect('text' in line).toBe(false);
        expect('at' in line).toBe(false);
        expect(keysOf(line)).toHaveLength(2);
      }
    },
    'an attested line carries exactly the id, the time and the text': () => {
      const line = m.attestedQuoteOf(5, [ok(1, 'words', H1, 10)]).lines[0]!;
      expect(keysOf(line)).toEqual(['at', 'messageId', 'text']);
      expect('withdrawn' in line).toBe(false);
      expect('noLongerOnRecord' in line).toBe(false);
      expect('unmeasured' in line).toBe(false);
    },
    'the input array and its elements are not mutated, and their order is kept': () => {
      const cites = deepFreeze([ok(30, 'third', H3, 300), unmeasured(10), ok(20, 'second', H1, 200, H2)]);
      const before = JSON.stringify(cites);
      const q = m.attestedQuoteOf(5, cites);
      expect(JSON.stringify(cites)).toBe(before);
      expect(cites.map((c) => c.messageId)).toEqual([30, 10, 20]);
      expect(q.lines.map((l) => l.messageId)).toEqual([10, 20, 30]);
    },
    'asking twice of the same cites answers the same quote': () => {
      const cites = deepFreeze([gone(2), ok(1, 'words', H1, 10)]);
      expect(m.attestedQuoteOf(5, cites)).toStrictEqual(m.attestedQuoteOf(5, cites));
    },
    'a read of kind off-record is a no-longer-on-record line with exactly the keys messageId and noLongerOnRecord': () => {
      const q = m.attestedQuoteOf(5, [offRecord(11)]);
      expect(q).toStrictEqual({ requestId: 5, lines: [{ messageId: 11, noLongerOnRecord: true }] });
      expect(keysOf(q.lines[0]!)).toEqual(['messageId', 'noLongerOnRecord']);
    },
    'an off-record read is never withdrawn and never unmeasured': () => {
      const line = m.attestedQuoteOf(5, [offRecord(11)]).lines[0]!;
      expect('withdrawn' in line).toBe(false);
      expect('unmeasured' in line).toBe(false);
      expect('text' in line).toBe(false);
      expect('at' in line).toBe(false);
    },
  };
}
