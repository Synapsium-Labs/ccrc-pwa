// The mail fetch's deciders' cases (Overlord W2, request ids B, Task B3; plan w2-request-ids.md RI12), written once here for
// `mail-fetch-deciders.test.ts` and for the mutant set later.
// - `mailFetchVerdict`, first match wins: mail not from the Overlord's role -> the token alone (the console never widens it);
//   mail from it -> the console is quoted; else no token is unauthenticated; else no pair is `bad-kind`; else a pair that is not
//   the delivery's recipient is `unknown-recipient`; else quoted for the recipient.
// - `isRecipientOnlyMail`: mail from the Overlord's role only.
// - `citedReadOf`: each private-store answer keeps its own kind; an off-record message never carries text.
import { expect } from 'vitest';
import type { SuiteCase } from './sim/mutate.js';

export type MailFetchVerdictModule = Pick<typeof import('../src/coord/requestMail.js'), 'mailFetchVerdict' | 'isRecipientOnlyMail' | 'MAIL_FETCH_DETAIL'>;
export type CitedReadModule = Pick<typeof import('../src/coord/mailFetch.js'), 'citedReadOf'>;
type Credential = import('../src/coord/requestMail.js').MailFetchCredential;

const OVERLORD = 'overlord';
const overlordMail = { mailFromId: OVERLORD, toId: 'session-a' };
const ordinaryMail = { mailFromId: 'coordinator-a', toId: 'session-a' };
const cred = (c: Partial<Credential>): Credential => ({ console: false, token: false, pair: 'absent', ...c });
const SHA = 'f'.repeat(64);
const REHASH = 'e'.repeat(64);

export function mailFetchVerdictCases(m: MailFetchVerdictModule): Record<string, SuiteCase> {
  return {
    'mail from the Overlord\'s role is recipient-only, and no other mail is': () => {
      expect(m.isRecipientOnlyMail(OVERLORD)).toBe(true);
      expect(m.isRecipientOnlyMail('coordinator-a')).toBe(false);
      expect(m.isRecipientOnlyMail('')).toBe(false);
      expect(m.isRecipientOnlyMail('Overlord')).toBe(false);
      expect(m.isRecipientOnlyMail('overlord-2')).toBe(false);
    },
    'ordinary mail with the box token is served as before': () => {
      expect(m.mailFetchVerdict(ordinaryMail, cred({ token: true }))).toStrictEqual({ serve: 'as-before' });
    },
    'ordinary mail without the token is unauthenticated': () => {
      expect(m.mailFetchVerdict(ordinaryMail, cred({}))).toStrictEqual({ refuse: 'unauthenticated' });
    },
    'the console never widens ordinary mail: a console without the token is unauthenticated': () => {
      expect(m.mailFetchVerdict(ordinaryMail, cred({ console: true }))).toStrictEqual({ refuse: 'unauthenticated' });
    },
    'ordinary mail with the token and the console is served as before, not quoted': () => {
      expect(m.mailFetchVerdict(ordinaryMail, cred({ console: true, token: true }))).toStrictEqual({ serve: 'as-before' });
    },
    'ordinary mail needs no pair and no recipient match: the token alone serves it': () => {
      expect(m.mailFetchVerdict(ordinaryMail, cred({ token: true, pair: { fromId: 'someone-else' } }))).toStrictEqual({ serve: 'as-before' });
    },
    'Overlord mail to the console is quoted via the console, with no token and no pair': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ console: true }))).toStrictEqual({ serve: 'quoted', via: 'console' });
    },
    'Overlord mail to the console with the token is still quoted via the console': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ console: true, token: true }))).toStrictEqual({ serve: 'quoted', via: 'console' });
    },
    'the console plus another session\'s pair is quoted via the console': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ console: true, token: true, pair: { fromId: 'session-b' } })))
        .toStrictEqual({ serve: 'quoted', via: 'console' });
    },
    'Overlord mail with no console and no token is unauthenticated, whatever the pair': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({}))).toStrictEqual({ refuse: 'unauthenticated' });
      expect(m.mailFetchVerdict(overlordMail, cred({ pair: { fromId: 'session-a' } }))).toStrictEqual({ refuse: 'unauthenticated' });
    },
    'Overlord mail with the token and no pair is bad-kind': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ token: true }))).toStrictEqual({ refuse: 'bad-kind' });
    },
    'Overlord mail with the token and a pair that is not the recipient is unknown-recipient': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ token: true, pair: { fromId: 'session-b' } }))).toStrictEqual({ refuse: 'unknown-recipient' });
    },
    'Overlord mail with the token and the recipient\'s own pair is quoted via the recipient': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ token: true, pair: { fromId: 'session-a' } }))).toStrictEqual({ serve: 'quoted', via: 'recipient' });
    },
    'the recipient match is exact, not a prefix or a case fold': () => {
      for (const id of ['session-', 'session-a2', 'Session-A', ' session-a']) {
        expect(m.mailFetchVerdict(overlordMail, cred({ token: true, pair: { fromId: id } }))).toStrictEqual({ refuse: 'unknown-recipient' });
      }
    },
    'the order: unauthenticated comes before bad-kind, and bad-kind before unknown-recipient': () => {
      expect(m.mailFetchVerdict(overlordMail, cred({ token: false, pair: 'absent' }))).toStrictEqual({ refuse: 'unauthenticated' });
      expect(m.mailFetchVerdict(overlordMail, cred({ token: true, pair: 'absent' }))).toStrictEqual({ refuse: 'bad-kind' });
      expect(m.mailFetchVerdict(overlordMail, cred({ token: true, pair: { fromId: 'x' } }))).toStrictEqual({ refuse: 'unknown-recipient' });
    },
    'the verdicts carry exactly their own keys': () => {
      expect(Object.keys(m.mailFetchVerdict(ordinaryMail, cred({ token: true })))).toEqual(['serve']);
      expect(Object.keys(m.mailFetchVerdict(ordinaryMail, cred({})))).toEqual(['refuse']);
      expect(Object.keys(m.mailFetchVerdict(overlordMail, cred({ console: true }))).sort()).toEqual(['serve', 'via']);
    },
    'the refusal details are words and carry no id': () => {
      expect(Object.keys(m.MAIL_FETCH_DETAIL).sort()).toEqual(['bad-kind', 'unknown-recipient']);
      for (const detail of Object.values(m.MAIL_FETCH_DETAIL)) {
        expect(detail).not.toMatch(/\d/);
        expect(detail).not.toContain('session-a');
        expect(detail).not.toContain(OVERLORD);
      }
      expect(m.MAIL_FETCH_DETAIL['bad-kind']).toBe('fromId and fromUuid are required strings');
      expect(m.MAIL_FETCH_DETAIL['unknown-recipient']).toBe('this delivery is not addressed to the caller');
    },
  };
}

export function citedReadCases(m: CitedReadModule): Record<string, SuiteCase> {
  return {
    'an unmeasured read is an unmeasured read, with no reason carried over as text': () => {
      expect(m.citedReadOf(7, SHA, { kind: 'unmeasured', why: 'the store failed' }))
        .toStrictEqual({ messageId: 7, storedSha: SHA, read: { kind: 'unmeasured' } });
    },
    'a measured absent is absent, never unmeasured': () => {
      expect(m.citedReadOf(7, SHA, { kind: 'measured', value: 'absent' }))
        .toStrictEqual({ messageId: 7, storedSha: SHA, read: { kind: 'absent' } });
    },
    'a measured off-record is off-record, never ok and never text': () => {
      const out = m.citedReadOf(7, SHA, { kind: 'measured', value: { kind: 'off-record' } });
      expect(out).toStrictEqual({ messageId: 7, storedSha: SHA, read: { kind: 'off-record' } });
      expect(Object.keys(out.read)).toEqual(['kind']);
    },
    'an off-record read that carries text anyway still answers off-record with none of it': () => {
      const sneaky = { kind: 'measured', value: { kind: 'off-record', text: 'must never be shown', rehash: REHASH, at: 5 } } as unknown as Parameters<CitedReadModule['citedReadOf']>[2];
      const out = m.citedReadOf(7, SHA, sneaky);
      expect(out.read).toStrictEqual({ kind: 'off-record' });
      expect(JSON.stringify(out)).not.toContain('must never be shown');
    },
    'a measured on-record read is ok with its text, its time and the rehash as the hash': () => {
      expect(m.citedReadOf(7, SHA, { kind: 'measured', value: { kind: 'on-record', text: 'the words', rehash: REHASH, at: 1234 } }))
        .toStrictEqual({ messageId: 7, storedSha: SHA, read: { kind: 'ok', text: 'the words', sha256: REHASH, at: 1234 } });
    },
    'the stored hash is the argument, never the rehash': () => {
      const out = m.citedReadOf(7, SHA, { kind: 'measured', value: { kind: 'on-record', text: 't', rehash: REHASH, at: 1 } });
      expect(out.storedSha).toBe(SHA);
      expect(out.read).toMatchObject({ sha256: REHASH });
    },
    'the message id is the argument for every kind': () => {
      expect(m.citedReadOf(41, SHA, { kind: 'unmeasured', why: 'x' }).messageId).toBe(41);
      expect(m.citedReadOf(42, SHA, { kind: 'measured', value: 'absent' }).messageId).toBe(42);
      expect(m.citedReadOf(43, SHA, { kind: 'measured', value: { kind: 'off-record' } }).messageId).toBe(43);
      expect(m.citedReadOf(44, SHA, { kind: 'measured', value: { kind: 'on-record', text: '', rehash: REHASH, at: 0 } }).messageId).toBe(44);
    },
    'an on-record read with empty text and a time of zero is still ok, both passed through': () => {
      expect(m.citedReadOf(7, SHA, { kind: 'measured', value: { kind: 'on-record', text: '', rehash: REHASH, at: 0 } }).read)
        .toStrictEqual({ kind: 'ok', text: '', sha256: REHASH, at: 0 });
    },
    'the four answers stay four: unmeasured, absent, off-record and ok are each their own kind': () => {
      const kinds = [
        m.citedReadOf(1, SHA, { kind: 'unmeasured', why: 'x' }),
        m.citedReadOf(1, SHA, { kind: 'measured', value: 'absent' }),
        m.citedReadOf(1, SHA, { kind: 'measured', value: { kind: 'off-record' } }),
        m.citedReadOf(1, SHA, { kind: 'measured', value: { kind: 'on-record', text: 't', rehash: REHASH, at: 1 } }),
      ].map((c) => c.read.kind);
      expect(kinds).toEqual(['unmeasured', 'absent', 'off-record', 'ok']);
    },
  };
}
