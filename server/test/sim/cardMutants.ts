// The card's mutant sets (Overlord W1a card plan, PR A; the floors rule is D-8217's): `trimCard`, and each renderer's
// never-empty rule (C51), each run against suite cases that load the mutated copy of server/src/continuity/card.ts. The
// never-empty set covers the Overlord's W1 card too (overlord-v1, mutants V1 to V5, their killing cases in its suite).
// Registered in mutation-floors.test.ts's MUTANT_SETS, with a floor each in mutation-floors.json.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { CardCheckpoint, CardFacts, CardMessage, CardNote, CardSection, Fact } from '../../../shared/continuity-card.js';
import type * as CardModule from '../../src/continuity/card.js';
import type { MutantSet, SuiteCase } from './mutate.js';

type Card = typeof CardModule;
const CARD_TS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/continuity/card.ts');
export const CARD_TRIM_KEY = 'server/src/continuity/card.ts#trimCard';
export const CARD_NEVER_EMPTY_KEY = 'server/src/continuity/card.ts#renderCard';
export const CARD_ONE_LINE_KEY = 'server/src/continuity/card.ts#oneLine';
export const CARD_BLOCK_KEY = 'server/src/continuity/card.ts#block';

const AT = Date.UTC(2026, 10, 13, 12, 0, 0);
const read = <T>(value: T): Fact<T> => ({ kind: 'read', value });
const unmeasured = (what: string): Fact<never> => ({ kind: 'unmeasured', what });
/** A live thread note whose next act is `next` (the notes piece's shape). */
const noteOf = (id: number, at: number, next: string): CardNote =>
  ({ id, at, kind: 'thread', key: 'run 11', keyFact: 'live', waitsOn: 'w', next });
/** A checkpoint whose handover note's tone is `tone`, with no threads or cautions. */
const cpOf = (at: number, tone: string): CardCheckpoint =>
  ({ at, handover: { generation: 1, dropped: 0, threads: [], cautions: [], tone } });
const empty = (over: Partial<CardFacts> = {}): CardFacts => ({
  sessionId: 'lane-a-project-a', role: 'coordinator', roleWhy: 'fixture', at: AT,
  runs: read([]), ledger: read([]), claims: read([]), intent: read(false), itemsRaised: read([]),
  mailOutstanding: read([]), mailMore: false, notes: read([]), checkpoint: read(null), timers: read([]),
  history: read({ verb: 'ccrc history describe', node: null }), ...over,
});
const RUN = { id: 11, programme: 'prog-a', wave: 1, waveOf: 2, state: 'working', planPath: null, kind: 'work' };
const MAIL = { deliveryId: 7, fromId: 'coordinator', at: AT, subject: 's', parked: false };
const sec = (key: string, rank: number, keep: boolean, size: number): CardSection => ({ key, rank, keep, text: `${key}:${'x'.repeat(size)}` });
const join = (s: readonly CardSection[]): string => s.map((x) => x.text).join('\n');

export const CARD_TRIM_SET: MutantSet<Card> = {
  modulePath: CARD_TS,
  mutants: [
    { id: 'T1', old: '.filter((i) => !s[i]!.keep)', new: '.filter(() => true)' },
    { id: 'T2', old: 's[a]!.rank - s[b]!.rank || b - a', new: 's[b]!.rank - s[a]!.rank || b - a' },
    { id: 'T3', old: 's[a]!.rank - s[b]!.rank || b - a', new: 's[a]!.rank - s[b]!.rank || a - b' },
    { id: 'T4', old: 'if (cardTokens(untrimmed) <= budgetTokens) return', new: 'if (cardTokens(untrimmed) < budgetTokens) return' },
    { id: 'T5', old: 'if (keptTokens > budgetTokens) {', new: 'if (keptTokens > budgetTokens * 2) {' },
    { id: 'T6', old: 'come to ${keptTokens} tokens', new: 'come to ${cardTokens(withLine(named))} tokens' },
    { id: 'T7', old: '  return { text: untrimmed, leftOut: 0 };\n}', new: '  return { text: counted, leftOut: dropped.size };\n}' },
    { id: 'T8', old: ' || utf8Bytes(counted) <= utf8Bytes(untrimmed)) return', new: ') return' },
    { id: 'T9', old: 'if (cardTokens(fitted) <= budgetTokens) return', new: 'if (false) return' },
  ],
  suite(m): Record<string, SuiteCase> {
    return {
      'a text at exactly the budget drops nothing': () => {
        const s = [sec('k', 0, true, 40), sec('a', 1, false, 400)];
        expect(m.trimCard(s, m.cardTokens(join(s)))).toEqual({ text: join(s), leftOut: 0 });
      },
      'keeps every keep section and drops the lowest rank first': () => {
        const s = [sec('role', 0, true, 50), sec('low', 1, false, 400), sec('high', 3, false, 40), sec('hist', 0, true, 50)];
        const r = m.trimCard(s, 100);
        expect(r.leftOut).toBe(1);
        expect(r.text).toContain('role:');
        expect(r.text).toContain('hist:');
        expect(r.text).toContain('high:');
        expect(r.text).toContain('Left out 1 part(s) of this card to fit its budget of 100 tokens: low.');
        expect(r.text).not.toMatch(/always keeps/);
      },
      'a tie drops the later section': () => {
        const r = m.trimCard([sec('k', 0, true, 10), sec('first', 5, false, 300), sec('second', 5, false, 300)], 150);
        expect([r.leftOut, r.text.includes('first:'), r.text.includes('second:')]).toEqual([1, true, false]);
      },
      'kept sections over the budget say so, with their own size': () => {
        const s = [sec('a', 0, true, 600), sec('b', 1, false, 10)];
        const r = m.trimCard(s, 150);
        expect(r.leftOut).toBe(1);
        expect(r.text).toMatch(new RegExp(`\\nThe parts this card always keeps come to ${m.cardTokens(s[0]!.text)} tokens, over its budget of 150; none of them was cut\\.$`));
      },
      'kept parts that fit return the untrimmed text when the left-out line would make it longer': () => {
        const s = [sec('a', 0, true, 290), sec('b', 1, false, 3)];
        expect(m.trimCard(s, 93)).toEqual({ text: join(s), leftOut: 0 });
      },
      'the left-out count alone, over budget but shorter than the untrimmed text': () => {
        const s = [sec('a', 0, true, 290), { key: 'k'.repeat(120), rank: 1, keep: false, text: 'x'.repeat(200) }];
        expect(m.trimCard(s, 93)).toEqual({ text: `${s[0]!.text}\nLeft out 1 part(s) of this card to fit its budget.`, leftOut: 1 });
      },
    };
  },
};

/** A hostile field: every line break and format character a field could carry, each followed by a forged row. */
const H = 'x\nFORGED a\r\nFORGED b\u2028FORGED c\u2029FORGED d\u202eFORGED e';
/** The card's lines outside every fenced block. */
function bareLines(text: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    if (fence === null && /^`{3,}$/.test(line)) fence = line;
    else if (fence !== null && line === fence) fence = null;
    else if (fence === null) out.push(line);
  }
  return out;
}
const forged = (text: string): boolean => bareLines(text).some((l) => /^FORGED|[\r\u2028\u2029\u202e]/.test(l));
/** A field that is escaped to one line (a note's, a handover's: review 2039 F9) cannot forge a line, so its fence is held by
 *  this: none of its text stands outside every fence. */
const exposed = (text: string): boolean => bareLines(text).some((l) => l.includes('FORGED'));
const card = (m: Card, f: CardFacts): string => join(m.renderCard('coordinator', f));

export const CARD_ONE_LINE_SET: MutantSet<Card> = {
  modulePath: CARD_TS,
  mutants: [
    { id: 'O1', old: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}\\\\]/gu', new: '/(?!)/gu' },
    { id: 'O2', old: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}\\\\]/gu', new: '/[\\p{Cc}\\p{Cs}\\\\]/gu' },
    { id: 'O7', old: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}\\\\]/gu', new: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\\\]/gu' },
    { id: 'O8', old: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}\\\\]/gu', new: '/[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{Cs}]/gu' },
    { id: 'O3', old: 'chars.length > max ?', new: 'false ?' },
    { id: 'O4', old: "c.paths.map((x) => oneLine(x)).join(', ')", new: "c.paths.join(', ')" },
    { id: 'O5', old: "oneLine(r.planPath)", new: 'r.planPath' },
    { id: 'O6', old: "from ${oneLine(m.fromId)}", new: 'from ${m.fromId}' },
  ],
  suite(m): Record<string, SuiteCase> {
    return {
      'a hostile claim path stays on its line': () => {
        expect(forged(card(m, empty({ claims: read([{ id: 1, paths: [H], runId: null }]) })))).toBe(false);
      },
      'a hostile plan path stays on its line': () => {
        expect(forged(card(m, empty({ runs: read([{ ...RUN, planPath: H }]) })))).toBe(false);
      },
      'a hostile sender stays on its line': () => {
        expect(forged(card(m, empty({ mailOutstanding: read([{ ...MAIL, fromId: H }]) })))).toBe(false);
      },
      'a lone surrogate in a bare field is escaped (review 2087 F1)': () => { expect(m.oneLine('a\ud800b\udc00')).toBe('a\\u{d800}b\\u{dc00}'); },
      'a backslash in a bare field is doubled (review 2087 F4)': () => { expect(m.oneLine('a\\u{1b}')).toBe('a\\\\u{1b}'); },
      'oneLine cuts a long field at its cap': () => { expect(m.oneLine('z'.repeat(250))).toBe(`${'z'.repeat(200)}…`); },
    };
  },
};

export const CARD_BLOCK_SET: MutantSet<Card> = {
  modulePath: CARD_TS,
  mutants: [
    { id: 'M1', old: '${fieldsBlock(fieldLine(n.next), NOTE_FIELD_CAP_BYTES, at)}', new: '${fieldLine(n.next)}' },
    { id: 'M7', old: '${fieldsBlock(fieldLine(n.waitsOn), NOTE_FIELD_CAP_BYTES, at)}', new: '${fieldLine(n.waitsOn)}' },
    { id: 'M2', old: "${fieldsBlock(lines.join('\\n'), CHECKPOINT_CAP_BYTES, 'stored on the checkpoint row')}", new: "${lines.join('\\n')}" },
    { id: 'M3', old: "block(it.text, SHORT_CAP_BYTES, `on item ${it.id}'s row`)", new: 'it.text' },
    { id: 'M4', old: "block(p.decisions.map((d) => `${iso(d.at)}: ${d.text}`).join('\\n'), SHORT_CAP_BYTES, where)", new: "p.decisions.map((d) => `${iso(d.at)}: ${d.text}`).join('\\n')" },
    { id: 'M5', old: "block(ratified.join('\\n'), SHORT_CAP_BYTES, where)", new: "ratified.join('\\n')" },
    { id: 'M6', old: "block(unratified.join('\\n'), SHORT_CAP_BYTES, where)", new: "unratified.join('\\n')" },
    { id: 'M8', old: "fieldsBlock(lines.join('\\n'), TIMERS_CAP_BYTES, 'in `ccrc-api timer list`')", new: "lines.join('\\n')" },
    { id: 'M9', old: 'untrustedBlock(blockText(text), capBytes, fullAt, CARD_TEXT_PREFACE)', new: 'untrustedBlock(text, capBytes, fullAt, CARD_TEXT_PREFACE)' },
    { id: 'M10', old: 'text.replace(ESCAPED, (c) =>', new: 'text.replace(/[\\p{Cc}]/gu, (c) =>' },
    { id: 'M11', old: 'untrustedBlock(escaped, capBytes, fullAt, CARD_TEXT_PREFACE)', new: 'untrustedBlock(blockText(escaped), capBytes, fullAt, CARD_TEXT_PREFACE)' },
  ],
  suite(m): Record<string, SuiteCase> {
    const ledger = (over: Partial<CardFacts['ledger'] extends Fact<infer T> ? T extends readonly (infer P)[] ? P : never : never>) =>
      empty({ ledger: read([{ slug: 'prog-a', goals: [], openItems: [], decisions: [], ...over }]) });
    return {
      'a note is fenced': () => {
        const t = card(m, empty({ notes: read([noteOf(8, AT, H)]) }));
        expect([forged(t), exposed(t)]).toEqual([false, false]);
      },
      'a note\'s waits-on is fenced': () => {
        const t = card(m, empty({ notes: read([{ ...noteOf(8, AT, 'n'), waitsOn: H }]) }));
        expect([forged(t), exposed(t)]).toEqual([false, false]);
      },
      'a checkpoint is fenced': () => {
        const t = card(m, empty({ checkpoint: read(cpOf(AT, H)) }));
        expect([forged(t), exposed(t)]).toEqual([false, false]);
      },
      'an item text is fenced': () => {
        expect(forged(card(m, empty({ itemsRaised: read([{ id: 6, programme: 'prog-a', kind: 'decide', state: 'open', neededBy: 'soon', at: AT, text: H, everTicked: false, held: false }]) })))).toBe(false);
      },
      'a decision is fenced': () => { expect(forged(card(m, ledger({ decisions: [{ at: AT, text: H }] })))).toBe(false); },
      'a ratified goal is fenced': () => { expect(forged(card(m, ledger({ goals: [{ text: H, ratified: true }] })))).toBe(false); },
      'an unratified goal is fenced': () => { expect(forged(card(m, ledger({ goals: [{ text: H, ratified: false }] })))).toBe(false); },
      'a timer preview is fenced': () => {
        const t = card(m, empty({ timers: read([{ id: 9, dueAt: AT, preview: H, runId: null, programme: null }]) }));
        expect([forged(t), exposed(t)]).toEqual([false, false]);
      },
      'a mail subject is fenced': () => { expect(forged(card(m, empty({ mailOutstanding: read([{ ...MAIL, subject: H }]) })))).toBe(false); },
      'a block escapes format characters, lone surrogates and the backslash (review 2087 F1, F2, F4)': () => {
        const t = card(m, empty({ mailOutstanding: read([{ ...MAIL, subject: 'a\u202eb\u200bc\ud800d\\e\u2028f' }]) }));
        expect(t).toContain('a\\u{202e}b\\u{200b}c\\u{d800}d\\\\e\\u{2028}f');
      },
      'a block of escaped fields is escaped once (review 2087 F4)': () => {
        const t = card(m, empty({ notes: read([noteOf(8, AT, 'x\ny\\z')]) }));
        expect(t).toContain('x\\u{a}y\\\\z');
        expect(t).not.toContain('x\\\\u{a}');
      },
      'a block escapes its controls but the newline and the tab (review 2027 N1)': () => {
        const t = card(m, empty({ mailOutstanding: read([{ ...MAIL, subject: 'a\u001b[2Jb\u0001c\td' }]) }));
        expect(t).toContain('a\\u{1b}[2Jb\\u{1}c\td');
      },
    };
  },
};

export const CARD_NEVER_EMPTY_SET: MutantSet<Card> = {
  modulePath: CARD_TS,
  mutants: [
    // R1 and R2 re-anchored on the line's overlord-v1 text: each fact is read through `bodyFact`, the optional `messages` through
    // its one reader (plan Task 1 Step 8).
    { id: 'R1', old: "const silent = facts.every((k) => bodyFact(f, k).kind === 'read' && !holds(f, k));", new: 'const silent = false;' },
    { id: 'R2', old: "const silent = facts.every((k) => bodyFact(f, k).kind === 'read' && !holds(f, k));", new: 'const silent = facts.every((k) => !holds(f, k));' },
    { id: 'R3', old: "if (typeof v === 'boolean') return v;", new: "if (typeof v === 'boolean') return false;" },
    { id: 'R4', old: 'return Array.isArray(v) ? v.length > 0 : true;', new: 'return Array.isArray(v) ? v.length >= 0 : true;' },
    { id: 'R5', old: 'if (v === null) return false;', new: 'if (v === null) return true;' },
    { id: 'R6', old: "worker: ['runs', 'claims', 'mailOutstanding'],", new: "worker: ['runs', 'claims'],"},
    { id: 'R7', old: "reviewer: ['runs', 'claims', 'mailOutstanding'],", new: "reviewer: ['claims', 'mailOutstanding'],"},
    { id: 'R8', old: "plain: ['claims', 'intent', 'itemsRaised', 'mailOutstanding'],", new: "plain: ['claims', 'intent', 'itemsRaised', 'mailOutstanding', 'runs'],"},
    { id: 'R9', old: "'mailOutstanding', 'notes', 'checkpoint'],", new: "'mailOutstanding', 'checkpoint'],"},
    { id: 'R10', old: 'const body = [...nothingSections(role, f), ...bodyOf(role, f)];', new: 'const body = [...bodyOf(role, f)];' },
    // The Overlord's W1 card (overlord-v1, plan Task 1 Step 8): each killed by a case in this suite.
    { id: 'V1 the Overlord answers the old one line', old: 'export function renderCard(role: CardRenderer, f: CardFacts): readonly CardSection[] {\n',
      new: "export function renderCard(role: CardRenderer, f: CardFacts): readonly CardSection[] {\n  if (role === 'overlord') return [keepLine('overlord', 'one line')];\n" },
    { id: 'V2 the Overlord counts timers as body facts', old: "overlord: ['messages', 'notes', 'checkpoint'],", new: "overlord: ['messages', 'notes', 'checkpoint', 'timers']," },
    { id: 'V3 the messages lines droppable', old: "return [{ key: 'messages', rank: RANK.keep, keep: true,", new: "return [{ key: 'messages', rank: RANK.keep, keep: false," },
    { id: 'V4 the cap drops the ids line', old: 'const tail = left === 0 ? [] : [', new: 'const tail = true ? [] : [' },
    { id: 'V5 an absent messages read as none', old: 'return f.messages ?? MESSAGES_ABSENT;', new: "return f.messages ?? { kind: 'read', value: [] };" },
    // W2r PR 2 (C89, plan question 5): the null card renders no section at all.
    { id: 'RA-ROLE-5 a section for the null card', old: "  if (role === 'none') return [];\n", new: '' },
  ],
  suite(m): Record<string, SuiteCase> {
    const has = (role: Parameters<Card['renderCard']>[0], f: CardFacts): boolean =>
      m.renderCard(role, f).some((x) => x.text === m.CARD_NOTHING_LINE);
    const overlord = (over: Partial<CardFacts> = {}): CardFacts => empty({ role: 'overlord', roleWhy: 'the designation names this session', ...over });
    const MSG = (id: number): CardMessage => ({ id, at: AT - id, term: 2, state: 'delivered', cut: false });
    const text = (f: CardFacts): string => join(m.renderCard('overlord', f));
    return {
      'the Overlord\'s card lists its unsettled messages, one line each': () => {
        expect(text(overlord({ messages: read([MSG(41), MSG(42)]) }))).toMatch(/\nmessage 41, [^\n]*\nmessage 42, /);
      },
      'an Overlord card holding only timers carries its own nothing line and the timers': () => {
        const s = m.renderCard('overlord', overlord({ messages: read([]), timers: read([{ id: 9, dueAt: AT, preview: 'p', runId: null, programme: null }]) }));
        expect([s.some((x) => x.text === m.CARD_OVERLORD_NOTHING_LINE), s.some((x) => x.key === 'timers')]).toEqual([true, true]);
      },
      'a tiny budget keeps every message id': () => {
        const notes = Array.from({ length: 20 }, (_, i) => noteOf(500 + i, AT - i, 'n'.repeat(300)));
        const r = m.trimCard(m.renderCard('overlord', overlord({ messages: read([MSG(41), MSG(42), MSG(43)]), notes: read(notes) })), 20);
        for (const id of [41, 42, 43]) expect(r.text, String(id)).toContain(`message ${id},`);
      },
      'past a small cap the block names every id and how many lines it left out': () => {
        const last = m.messagesSections(overlord({ messages: read([41, 42, 43, 44, 45].map(MSG)) }), 32)[0]!.text.split('\n').at(-1);
        expect(last).toBe("5 of these 5 message line(s) were left out past the block's cap of 32 bytes; every unsettled message's id: 41, 42, 43, 44, 45.");
      },
      'an absent messages field on the Overlord\'s card is named as unread, never the nothing line': () => {
        const t = text(overlord());
        expect([t.includes('\nCould not read the unsettled messages.\n'), t.includes(m.CARD_OVERLORD_NOTHING_LINE)]).toEqual([true, false]);
      },
      'the null card (the researcher\'s) renders no section, with nothing or with every fact (W2r PR 2)': () => {
        expect(m.renderCard('none', empty())).toStrictEqual([]);
        expect(m.renderCard('none', empty({ runs: read([RUN]), mailOutstanding: read([MAIL]), notes: read([noteOf(1, AT, 'n')]) }))).toStrictEqual([]);
      },
      'every role with nothing renders the line': () => {
        for (const role of ['coordinator', 'worker', 'reviewer', 'plain'] as const) expect(has(role, empty()), role).toBe(true);
      },
      'an unmeasured fact among empty ones is named, not folded into nothing': () => {
        expect(has('coordinator', empty({ claims: unmeasured('the claims') }))).toBe(false);
      },
      'intent alone is content': () => { expect(has('plain', empty({ intent: read(true) }))).toBe(false); },
      'a checkpoint of null is no content': () => { expect(has('coordinator', empty({ checkpoint: read(null) }))).toBe(true); },
      'a worker with only mail has content': () => { expect(has('worker', empty({ mailOutstanding: read([MAIL]) }))).toBe(false); },
      'a reviewer with only its run has content': () => { expect(has('reviewer', empty({ runs: read([RUN]) }))).toBe(false); },
      'plain does not read the runs': () => { expect(has('plain', empty({ runs: unmeasured('the runs') }))).toBe(true); },
      'a coordinator with only a note has content': () => {
        expect(has('coordinator', empty({ notes: read([noteOf(1, AT, 'n')]) }))).toBe(false);
      },
    };
  },
};

// PR B (plan `w1a-card.md` Task 3): `cardRoleOf`, the card's role, its reason and the renderer that draws it. Its suite
// writes each answer out rather than reading it off the code: the renderer per role, the wider card for an undecided
// reading, and the reason naming the fact that could not be measured.
export const CARD_ROLE_KEY = 'server/src/continuity/card.ts#cardRoleOf';
type RoleFactsArg = Exclude<Parameters<Card['cardRoleOf']>[0], string>;
const facts = (over: Partial<RoleFactsArg>): RoleFactsArg => ({
  designation: 'none', auditBody: false, replayBody: false, researchBody: false, child: { kind: 'none' }, childRunKind: 'unmeasured',
  claimsOpenRun: 'no', declaredIntent: 'no', ...over,
});
export const CARD_ROLE_SET: MutantSet<Card> = {
  modulePath: CARD_TS,
  mutants: [
    { id: 'R1 undecided coordinator-or-plain drawn plain', old: "could not be read: coordinator or plain`, renderer: 'coordinator' }", new: "could not be read: coordinator or plain`, renderer: 'plain' }" },
    { id: 'R2 undecided worker-or-reviewer drawn as reviewer', old: "return { role: 'undecided', roleWhy: why, renderer: 'worker' };", new: "return { role: 'undecided', roleWhy: why, renderer: 'reviewer' };" },
    { id: 'R3 every role drawn plain', old: 'renderer: FLEET_ROLES[role].cardRenderer }', new: "renderer: 'plain' }" },
    { id: 'R4 the intent never named as unread', old: "f.declaredIntent === 'unmeasured' ? 'its declared coordinator intent' : null", new: 'null' },
    { id: 'R5 the coordinator reason inverted', old: "f.claimsOpenRun === 'yes' ? 'it claims an open run'", new: "f.claimsOpenRun === 'no' ? 'it claims an open run'" },
    { id: 'R6 the child mark read as the run kind', old: "const why = f.child.kind === 'child'", new: "const why = f.child.kind !== 'child'" },
    { id: 'R7 the registry unread drawn by the worker card', old: "worker, reviewer, coordinator or plain', renderer: 'coordinator' }", new: "worker, reviewer, coordinator or plain', renderer: 'worker' }" },
    { id: 'R8 the registry unread folded into an unreadable marker', old: 'if (f === CARD_REGISTRY_UNREAD) {', new: "if (f === CARD_REGISTRY_UNREAD) { return cardRoleOf({ designation: 'none', auditBody: false, replayBody: false, researchBody: false, child: { kind: 'unreadable' }, childRunKind: 'unmeasured', claimsOpenRun: 'unmeasured', declaredIntent: 'unmeasured' });" },
  ],
  suite(m): Record<string, SuiteCase> {
    return {
      'each decided role is drawn by its FLEET_ROLES renderer': () => {
        expect(m.cardRoleOf(facts({ claimsOpenRun: 'yes' }))).toEqual({ role: 'coordinator', roleWhy: 'it claims an open run', renderer: 'coordinator' });
        expect(m.cardRoleOf(facts({ declaredIntent: 'yes' }))).toEqual({ role: 'coordinator', roleWhy: 'it declared coordinator intent', renderer: 'coordinator' });
        expect(m.cardRoleOf(facts({}))).toMatchObject({ role: 'plain', renderer: 'plain' });
        expect(m.cardRoleOf(facts({ child: { kind: 'child', runId: 3 }, childRunKind: 'work' }))).toEqual({ role: 'worker', roleWhy: 'a child of run 3, a work run', renderer: 'worker' });
        expect(m.cardRoleOf(facts({ child: { kind: 'child', runId: 3 }, childRunKind: 'review' }))).toMatchObject({ role: 'reviewer', renderer: 'reviewer' });
        expect(m.cardRoleOf(facts({ designation: 'live' }))).toMatchObject({ role: 'overlord', renderer: 'overlord' });
        expect(m.cardRoleOf(facts({ auditBody: true }))).toMatchObject({ role: 'auditor', renderer: 'plain' });
        // W2r PR 2: a research child is drawn no card, whatever its child mark says.
        expect(m.cardRoleOf(facts({ researchBody: true, child: { kind: 'child', runId: 3 }, childRunKind: 'work' })))
          .toEqual({ role: 'researcher', roleWhy: 'the research lane wrote this session', renderer: 'none' });
      },
      'an undecided reading is drawn by the wider card and names what could not be read': () => {
        expect(m.cardRoleOf(facts({ claimsOpenRun: 'unmeasured', declaredIntent: 'unmeasured' }))).toEqual({ role: 'undecided',
          roleWhy: 'its runs and its declared coordinator intent could not be read: coordinator or plain', renderer: 'coordinator' });
        expect(m.cardRoleOf(facts({ declaredIntent: 'unmeasured' })).roleWhy).toBe('its declared coordinator intent could not be read: coordinator or plain');
        expect(m.cardRoleOf(facts({ child: { kind: 'unreadable' } }))).toEqual({ role: 'undecided',
          roleWhy: 'its child marker could not be read: worker or reviewer', renderer: 'worker' });
        expect(m.cardRoleOf(facts({ child: { kind: 'child', runId: 4 } })).roleWhy).toBe('a child of run 4, whose kind could not be read: worker or reviewer');
      },
      'the registry could not say whether it is a child: no role ruled out, the widest card (review 2023 F7)': () => {
        expect(m.cardRoleOf(m.CARD_REGISTRY_UNREAD)).toEqual({ role: 'undecided',
          roleWhy: 'the registry could not say whether it is a child: worker, reviewer, coordinator or plain', renderer: 'coordinator' });
      },
    };
  },
};
