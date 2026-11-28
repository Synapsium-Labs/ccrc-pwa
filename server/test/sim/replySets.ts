// The Overlord's reply deciders: their oracle cases and mutant sets (Overlord W1 chat, PR B; plan `w1-chat.md` Task 5 Step 5).
// The cases are written ONCE here, over a loaded module: `operator-model-replies.test.ts` runs them against the real modules, and
// `mutation-floors.test.ts` against each textual mutant. `replyLinks` (L0) says what a reply answers and whether it is off the
// record; `replyTargetVerdict` (L1) says which session records a reply.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { DesignationRead } from '../../../shared/overlord-designation.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type ReplyLinksModule = Pick<typeof import('../../../shared/operatorMessages.js'), 'replyLinks'>;
export type ReplyTargetModule = typeof import('../../src/operatorModel/replies.js');

export function replyLinksCases(m: ReplyLinksModule): Record<string, SuiteCase> {
  const on = (id: number) => ({ id, verdict: 'on' as const });
  const off = (id: number) => ({ id, verdict: 'off' as const });
  const unverified = (id: number) => ({ id, verdict: 'unverified' as const });
  const w = (id: number, offRecord = false) => ({ id, offRecord });
  // The session's previous reply, as the store measured it (review 4237 F1): none, its off-the-record fact, or unread.
  const NONE = { kind: 'none' } as const;
  const UNREAD = { kind: 'unread' } as const;
  const was = (offRecord: boolean) => ({ kind: 'measured', offRecord } as const);
  return {
    'a turn that answers no message (no id named, an empty window) is on the record with no link': () => {
      expect(m.replyLinks([], [], false, NONE)).toEqual({ inReplyTo: null, offRecord: false });
    },
    'inReplyTo is the newest verified named id, whatever the order, and beats the window': () => {
      expect(m.replyLinks([on(9), on(4), on(12)], [w(30)], false, NONE)).toEqual({ inReplyTo: 12, offRecord: false });
    },
    'with no verified named id the window\'s newest links, whatever the order': () => {
      expect(m.replyLinks([], [w(9), w(4), w(12)], false, NONE)).toEqual({ inReplyTo: 12, offRecord: false });
      expect(m.replyLinks([unverified(50)], [w(3)], false, NONE)).toEqual({ inReplyTo: 3, offRecord: true });
    },
    'one message off the record, named or in the window, makes the reply off the record, wherever it sits': () => {
      expect(m.replyLinks([on(1), off(2), on(3)], [], false, NONE)).toEqual({ inReplyTo: 3, offRecord: true });
      expect(m.replyLinks([off(5)], [], false, NONE)).toEqual({ inReplyTo: 5, offRecord: true });
      expect(m.replyLinks([on(7)], [w(1), w(2, true), w(3)], false, NONE)).toEqual({ inReplyTo: 7, offRecord: true });
      expect(m.replyLinks([on(1), on(2)], [w(3), w(4)], false, NONE).offRecord).toBe(false);
    },
    'an unverified id makes the reply off the record and is never written as what it answers': () => {
      expect(m.replyLinks([unverified(7)], [], false, NONE)).toEqual({ inReplyTo: null, offRecord: true });
      expect(m.replyLinks([on(3), unverified(70)], [], false, NONE)).toEqual({ inReplyTo: 3, offRecord: true });
    },
    'a cut list makes the reply off the record, links unchanged': () => {
      expect(m.replyLinks([on(3)], [], true, NONE)).toEqual({ inReplyTo: 3, offRecord: true });
      expect(m.replyLinks([], [], true, NONE)).toEqual({ inReplyTo: null, offRecord: true });
    },
    'a turn that names nothing, with an empty window, takes the previous reply\'s state: off before is off now; on before, or none, is on with no link (review 4237 F1)': () => {
      expect(m.replyLinks([], [], false, was(true))).toEqual({ inReplyTo: null, offRecord: true });
      expect(m.replyLinks([], [], false, was(false))).toEqual({ inReplyTo: null, offRecord: false });
      expect(m.replyLinks([], [], false, NONE)).toEqual({ inReplyTo: null, offRecord: false });
    },
    'a previous reply that could not be read falls off the record (review 4237 F1)': () => {
      expect(m.replyLinks([], [], false, UNREAD)).toEqual({ inReplyTo: null, offRecord: true });
    },
    'the previous reply is asked only when nothing is named and the window is empty (review 4237 F1)': () => {
      expect(m.replyLinks([on(3)], [], false, was(true)), 'a named on-record message decides').toEqual({ inReplyTo: 3, offRecord: false });
      expect(m.replyLinks([on(3)], [], false, UNREAD)).toEqual({ inReplyTo: 3, offRecord: false });
      expect(m.replyLinks([], [w(4)], false, was(true)), 'an on-record window message decides').toEqual({ inReplyTo: 4, offRecord: false });
      expect(m.replyLinks([], [w(4)], false, UNREAD)).toEqual({ inReplyTo: 4, offRecord: false });
    },
  };
}

// ── THE TURN A REPLY SPANS (review 4237 F3): the shared definition the hook's reader and the console's walk both follow ───────────
export type ReplyTurnModule = Pick<typeof import('../../../shared/operatorMessages.js'), 'replyTurnOpens' | 'replyTurnStart'>;

/** Texts and whether each opens a turn: the library's `prompttext` answers, which ccd-transcript-turn-reply.test.ts runs through every
 *  jq it finds and holds `replyTurnOpens` equal to. */
export const REPLY_TURN_OPENS_TABLE: readonly (readonly [string, boolean])[] = [
  ['go', true],
  ['  a prompt with spaces around it  ', true],
  ['ccrc-mail: you have new mail. Operator message 7: read it with your messages door.', true],
  ['<pasted_content id="p1">a pasted block</pasted_content>', true],
  ['<bash-input>ls</bash-input>', true],
  ['a <b> tag mid-text', true],
  ['<3 thanks', true],
  ['<Upper case is no tag>', true],
  ['<ab', true],
  ['<a', true],
  ['[Request interrupted by user', true],
  ['', false],
  [' \t\n ', false],
  ['<command-name>/status</command-name>', false],
  ['please run <command-name>/x</command-name> now', false],
  ['run <command-name>/x\r</command-name>', true],
  ['[Request interrupted by user]', false],
  ['[Request interrupted by user for tool use]', false],
  ['<task-notification><task-id>b1</task-id></task-notification>', false],
  ['<local-command-stdout>ok</local-command-stdout>', false],
  ['<system-reminder>\nnote', false],
  [' <ab cd', false],
];

export function replyTurnCases(m: ReplyTurnModule): Record<string, SuiteCase> {
  const r = (uuid: string | null, opens = false) => ({ uuid, opens });
  return {
    'replyTurnOpens answers the library\'s prompt rule over the table': () => {
      expect(REPLY_TURN_OPENS_TABLE.map(([t]) => m.replyTurnOpens(t))).toEqual(REPLY_TURN_OPENS_TABLE.map(([, o]) => o));
    },
    'the previous reply\'s key row bounds the turn, nearest below the key, and beats a nearer opening row': () => {
      const rows = [r('p'), r(null, true), r('a1'), r(null, true), r('a2')];
      expect(m.replyTurnStart(rows, 4, 'p')).toBe(0);
      expect(m.replyTurnStart([r('p'), r('a0'), r('p'), r('a1')], 3, 'p'), 'two rows of one record: the nearer').toBe(2);
    },
    'with no bound, or one the rows do not hold, the newest opening row below the key; with none, the rows\' start': () => {
      const rows = [r(null, true), r('a1'), r(null, true), r('a2'), r('k')];
      expect(m.replyTurnStart(rows, 4, null)).toBe(2);
      expect(m.replyTurnStart(rows, 4, 'gone')).toBe(2);
      expect(m.replyTurnStart([r('a1'), r('a2')], 1, null)).toBe(-1);
    },
    'nothing at or after the key bounds it': () => {
      expect(m.replyTurnStart([r('a1'), r('k'), r(null, true), r('p')], 1, 'p')).toBe(-1);
      expect(m.replyTurnStart([r('k', true), r('a1')], 0, 'k')).toBe(-1);
    },
  };
}

const VIEW = {} as never;
export function replyTargetCases(m: ReplyTargetModule): Record<string, SuiteCase> {
  const designated = (sessionId: string, term: number): DesignationRead => ({ kind: 'designated', sessionId, term, row: VIEW });
  return {
    'the designated session records at the current term': () => {
      expect(m.replyTargetVerdict(designated('lane-a-overlord', 3), 'lane-a-overlord')).toEqual({ kind: 'record', term: 3 });
    },
    'any other session, or nobody designated, is not the Overlord': () => {
      expect(m.replyTargetVerdict(designated('lane-a-overlord', 3), 'lane-b-overlord')).toMatchObject({ kind: 'refuse', word: 'not-the-overlord' });
      expect(m.replyTargetVerdict({ kind: 'not-designated', row: null }, 'lane-a-overlord')).toMatchObject({ kind: 'refuse', word: 'not-the-overlord' });
    },
    'an unreadable designation is unmeasured, never a record': () => {
      expect(m.replyTargetVerdict({ kind: 'unmeasured', why: 'fixture' }, 'lane-a-overlord')).toMatchObject({ kind: 'refuse', word: 'unmeasured' });
    },
  };
}

const set = <M>(file: string, suite: (m: M) => Record<string, SuiteCase>, mutants: MutantSet<M>['mutants']): MutantSet<never> =>
  ({ modulePath: path.join(ROOT, file), mutants, suite } as unknown as MutantSet<never>);

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const REPLY_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'shared/operatorMessages.ts#replyLinks': set<ReplyLinksModule>('shared/operatorMessages.ts', replyLinksCases, [
    { id: 'L1 the window\'s offRecord ignored', old: '    if (m.offRecord) offRecord = true;\n', new: '' },
    { id: 'L2 the oldest named id links', old: '(verified === null || m.id > verified)', new: '(verified === null || m.id < verified)' },
    { id: 'L3 the window\'s last message decides offRecord', old: '    if (m.offRecord) offRecord = true;\n', new: '    offRecord = m.offRecord;\n' },
    { id: 'L4 a named off or unverified id ignored', old: "    if (m.verdict !== 'on') offRecord = true;\n", new: '' },
    { id: 'L5 only an off id counts, an unverified one does not', old: "if (m.verdict !== 'on') offRecord = true;", new: "if (m.verdict === 'off') offRecord = true;" },
    { id: 'L6 an unverified id links', old: "if (m.verdict !== 'unverified' && (verified", new: 'if ((verified' },
    { id: 'L7 the cut ignored', old: 'let offRecord = cut;', new: 'let offRecord = false;' },
    { id: 'L8 the window links before a named id', old: 'inReplyTo: verified ?? windowNewest', new: 'inReplyTo: windowNewest ?? verified' },
    { id: 'L9 the oldest window id links', old: '(windowNewest === null || m.id > windowNewest)', new: '(windowNewest === null || m.id < windowNewest)' },
    // Review 4237 F1: the previous reply's state, asked when the turn names nothing and the window is empty.
    { id: 'L10 the previous reply ignored', old: "  if (named.length === 0 && window.length === 0 && previous.kind !== 'none' && (previous.kind === 'unread' || previous.offRecord)) offRecord = true;\n", new: '' },
    { id: 'L11 an unread previous reply read as on the record', old: "(previous.kind === 'unread' || previous.offRecord)", new: "(previous.kind === 'measured' && previous.offRecord)" },
    { id: 'L12 the previous reply asked although a message is named', old: "named.length === 0 && window.length === 0 && previous", new: 'window.length === 0 && previous' },
    { id: 'L13 the previous reply asked although the window holds a message', old: "named.length === 0 && window.length === 0 && previous", new: 'named.length === 0 && previous' },
  ]),
  'shared/operatorMessages.ts#replyTurnStart': set<ReplyTurnModule>('shared/operatorMessages.ts', replyTurnCases, [
    { id: 'S1 the previous reply\'s key ignored', old: '  if (bound !== null) for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.uuid === bound) return i;\n', new: '' },
    { id: 'S2 the oldest opening row', old: '  for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.opens) return i;', new: '  for (let i = 0; i < key; i += 1) if (rows[i]!.opens) return i;' },
    { id: 'S3 the oldest bound row', old: 'for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.uuid === bound) return i;', new: 'for (let i = 0; i < key; i += 1) if (rows[i]!.uuid === bound) return i;' },
    { id: 'S4 the key row bounds itself', old: 'for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.uuid === bound) return i;', new: 'for (let i = key; i >= 0; i -= 1) if (rows[i]!.uuid === bound) return i;' },
  ]),
  'shared/operatorMessages.ts#replyTurnOpens': set<ReplyTurnModule>('shared/operatorMessages.ts', replyTurnCases, [
    { id: 'O1 a pasted block not opening', old: "  if (text.includes('<pasted_content id=\"')) return true;\n", new: '' },
    { id: 'O2 a slash command\'s echo opening', old: "    if (rest.includes('</command-name>')) return false;", new: '    if (rest.includes(\'</command-name>\')) continue;' },
    { id: 'O3 an interruption opening', old: '  if (n.startsWith(interrupted) && n.slice(interrupted.length).includes(\']\')) return false;', new: '' },
    { id: 'O4 a leading tag opening', old: '    if (k < n.length && (n.charCodeAt(k) === 62 || ws(n.charCodeAt(k)))) return false;', new: '' },
    { id: 'O5 a bash-input block not opening', old: "  if (bash.length > 1 && bash.slice(1).join('<bash-input>').includes('</bash-input>')) return true;", new: '' },
    { id: 'O6 the text not trimmed', old: '  while (a <= b && ws(text.charCodeAt(a))) a += 1;', new: '' },
    { id: 'O7 the command line cut at no line break', old: ".split('\\r')[0]!", new: '' },
  ]),
  'server/src/operatorModel/replies.ts#replyTargetVerdict': set<ReplyTargetModule>('server/src/operatorModel/replies.ts', replyTargetCases, [
    { id: 'V1 any session records', old: "designation.kind === 'designated' && designation.sessionId === sessionId", new: "designation.kind === 'designated'" },
    { id: 'V2 unmeasured records', old: "  if (designation.kind === 'unmeasured') return { kind: 'refuse', word: 'unmeasured', detail: 'the designation could not be read' };\n", new: '' },
  ]),
};
