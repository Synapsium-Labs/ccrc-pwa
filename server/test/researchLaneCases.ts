// Overlord W2r PR 3, the rows and the switch (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Tasks 1, 3, 4
// and 6): the cases over the research lane's new deciders, each over hand-built inputs. The `research-*.test.ts` files run them
// against the real modules, and `sim/researchSets.ts` runs them against each mutant, so one list of cases is both the suite and
// the mutation floor's judge. The question fixtures are PR 2's (`researchCases.ts`).
import { expect } from 'vitest';
import type * as ResearchAsk from '../src/coord/researchAsk.js';
import type * as EgressThrottle from '../src/coord/egressThrottle.js';
import type * as ResearchRetention from '../src/coord/researchRetention.js';
import {
  EGRESS_THROTTLE, RESEARCH_ADDRESS_UNRESOLVED, RESEARCH_BOUNDS, RESEARCH_FAIL_CAUSES, RESEARCH_INSERT_STATES, RESEARCH_MOVES,
  RESEARCH_SHADOW, RESEARCH_STATES, RESEARCH_THROTTLED,
} from '../../shared/research.js';
import { PRIVATE, QUESTION, QUESTION_FACTS, SECRET } from './researchCases.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

// ── Task 1: the moves (RA-MOVE) ──────────────────────────────────────────────────────────────────────────────────────────

export type MoveModule = Pick<typeof ResearchAsk, 'researchMoveVerdict'>;

export const MOVE_CASES: { name: string; run: (m: MoveModule) => void }[] = [
  { name: 'RESEARCH_MOVES: the spec\'s seven states, each placed (inserted, a source of a move, or terminal)', run: () => {
    expect([...RESEARCH_STATES]).toEqual(['recorded', 'refused', 'queued', 'running', 'answered', 'failed', 'withdrawn']);
    expect(Object.keys(RESEARCH_MOVES).sort()).toEqual([...RESEARCH_STATES].sort());
    for (const s of RESEARCH_STATES) {
      const placed = (RESEARCH_INSERT_STATES as readonly string[]).includes(s) || RESEARCH_MOVES[s].length > 0
        || RESEARCH_STATES.some((f) => RESEARCH_MOVES[f].includes(s));
      expect(placed, s).toBe(true);
    }
    expect([...RESEARCH_FAIL_CAUSES]).toEqual(['deadline', 'host-unmet', 'record-malformed']);
  } },
  { name: 'researchMoveVerdict: each move of the table passes, and failed takes a cause', run: (m) => {
    expect(m.researchMoveVerdict('queued', 'running', null)).toEqual({ ok: true });
    expect(m.researchMoveVerdict('queued', 'withdrawn', null)).toEqual({ ok: true });
    expect(m.researchMoveVerdict('running', 'answered', null)).toEqual({ ok: true });
    expect(m.researchMoveVerdict('running', 'withdrawn', null)).toEqual({ ok: true });
    for (const c of RESEARCH_FAIL_CAUSES) expect(m.researchMoveVerdict('running', 'failed', c)).toEqual({ ok: true });
  } },
  { name: 'researchMoveVerdict: a move out of a terminal state refuses', run: (m) => {
    for (const from of ['recorded', 'refused', 'answered', 'failed', 'withdrawn']) {
      for (const to of RESEARCH_STATES) expect(m.researchMoveVerdict(from, to, to === 'failed' ? 'deadline' : null), `${from}->${to}`).toMatchObject({ ok: false, why: 'terminal' });
    }
  } },
  { name: 'researchMoveVerdict: a move not in the table refuses', run: (m) => {
    expect(m.researchMoveVerdict('running', 'queued', null)).toEqual({ ok: false, why: 'not-a-move' });
    expect(m.researchMoveVerdict('queued', 'answered', null)).toEqual({ ok: false, why: 'not-a-move' });
    expect(m.researchMoveVerdict('queued', 'failed', 'deadline')).toEqual({ ok: false, why: 'not-a-move' });
    expect(m.researchMoveVerdict('queued', 'queued', null)).toEqual({ ok: false, why: 'not-a-move' });
  } },
  { name: 'researchMoveVerdict: failed needs a known cause, and no other state takes one', run: (m) => {
    expect(m.researchMoveVerdict('running', 'failed', null)).toEqual({ ok: false, why: 'cause-missing' });
    expect(m.researchMoveVerdict('running', 'failed', 'timeout')).toEqual({ ok: false, why: 'cause-unknown' });
    expect(m.researchMoveVerdict('running', 'answered', 'deadline')).toEqual({ ok: false, why: 'cause-unexpected' });
    expect(m.researchMoveVerdict('queued', 'withdrawn', 'deadline')).toEqual({ ok: false, why: 'cause-unexpected' });
  } },
  { name: 'researchMoveVerdict: a word this build does not know refuses', run: (m) => {
    expect(m.researchMoveVerdict('paused', 'running', null)).toEqual({ ok: false, why: 'unknown-state' });
    expect(m.researchMoveVerdict('queued', 'paused', null)).toEqual({ ok: false, why: 'unknown-state' });
  } },
];

// ── Task 3: the retention cutoffs (RA-RET) ──────────────────────────────────────────────────────────────────────────────

export type RetentionModule = Pick<typeof ResearchRetention, 'researchRetentionCutoffs'>;
const NOW = 1_800_000_000_000;

export const RETENTION_CASES: { name: string; run: (m: RetentionModule) => void }[] = [
  { name: 'researchRetentionCutoffs: questions and records at the setting\'s age, pages at seven days whatever the setting', run: (m) => {
    expect(m.researchRetentionCutoffs(NOW, { ok: true, days: 180 })).toEqual({
      questionsBefore: NOW - 180 * DAY, pagesBefore: NOW - 7 * DAY, refusalsBefore: NOW - DAY,
    });
    expect(m.researchRetentionCutoffs(NOW, { ok: true, days: 14 })).toMatchObject({ questionsBefore: NOW - 14 * DAY, pagesBefore: NOW - 7 * DAY });
    expect(m.researchRetentionCutoffs(NOW, { ok: true, days: 3650 })).toMatchObject({ questionsBefore: NOW - 3650 * DAY, pagesBefore: NOW - 7 * DAY });
    expect(RESEARCH_BOUNDS.pageRetentionDays).toBe(7);
  } },
  { name: 'researchRetentionCutoffs: an unreadable setting deletes no question or record, and still the old pages', run: (m) => {
    expect(m.researchRetentionCutoffs(NOW, { ok: false, detail: 'the setting is unreadable' })).toEqual({
      questionsBefore: null, pagesBefore: NOW - 7 * DAY, refusalsBefore: NOW - DAY,
    });
  } },
];

// ── Task 4: the egress throttle (RA-THR) ─────────────────────────────────────────────────────────────────────────────────

export type ThrottleModule = Pick<typeof EgressThrottle, 'egressThrottleVerdict' | 'egressWindowStart'>;
const refusalsAt = (...ats: number[]): { at: number; throttled: boolean }[] => ats.map((at) => ({ at, throttled: false }));

export const THROTTLE_CASES: { name: string; run: (m: ThrottleModule) => void }[] = [
  { name: 'egressThrottleVerdict: the starting values are ten an hour', run: () => {
    expect(EGRESS_THROTTLE).toEqual({ refusals: 10, windowMs: HOUR });
  } },
  { name: 'egressThrottleVerdict: under the cap passes, at the cap is throttled', run: (m) => {
    const nine = refusalsAt(...Array.from({ length: 9 }, (_, i) => NOW - i * 1000));
    expect(m.egressThrottleVerdict(nine, NOW)).toEqual({ throttled: false });
    expect(m.egressThrottleVerdict([...nine, { at: NOW - 20_000, throttled: false }], NOW)).toEqual({ throttled: true, why: 'cap' });
    expect(m.egressThrottleVerdict([], NOW)).toEqual({ throttled: false });
  } },
  { name: 'egressThrottleVerdict: the window rolls, and a refusal older than it does not count', run: (m) => {
    // Nine inside the last hour, one just outside: under the cap.
    const rows = [...refusalsAt(...Array.from({ length: 9 }, (_, i) => NOW - i * 60_000)), { at: NOW - HOUR, throttled: false }];
    expect(m.egressThrottleVerdict(rows, NOW)).toEqual({ throttled: false });
    // The same ten a minute earlier are all inside.
    expect(m.egressThrottleVerdict(rows, NOW - 60_000)).toEqual({ throttled: true, why: 'cap' });
    // Ten spread over the hour that straddles a clock hour: rolling, not a fixed hour.
    const straddle = refusalsAt(...Array.from({ length: 10 }, (_, i) => 7 * HOUR + 30 * 60_000 - i * 5 * 60_000));
    expect(m.egressThrottleVerdict(straddle, 7 * HOUR + 31 * 60_000)).toEqual({ throttled: true, why: 'cap' });
    expect(m.egressWindowStart(NOW)).toBe(NOW - HOUR);
  } },
  { name: 'egressThrottleVerdict: a throttled ask does not count toward the cap, so a stopped loop clears', run: (m) => {
    const rows = [...refusalsAt(...Array.from({ length: 9 }, (_, i) => NOW - i * 1000)),
      ...Array.from({ length: 30 }, (_, i) => ({ at: NOW - i * 100, throttled: true }))];
    expect(m.egressThrottleVerdict(rows, NOW)).toEqual({ throttled: false });
  } },
  { name: 'egressThrottleVerdict: an unmeasured count is throttled (fails closed)', run: (m) => {
    expect(m.egressThrottleVerdict('unmeasured', NOW)).toEqual({ throttled: true, why: 'unmeasured' });
  } },
];

// ── Task 6: the shadow ask (RA-ASK) ──────────────────────────────────────────────────────────────────────────────────────

export type ShadowAskModule = Pick<typeof ResearchAsk, 'researchShadowAskVerdict'>;
const MASK = (t: string): string => t.split(SECRET).join('[masked]');
const facts = (throttled: boolean): ResearchAsk.ShadowAskFacts => ({ question: QUESTION_FACTS, throttled, maskText: MASK, registeredSpans: () => [] });
const recorded = { refused: null, seed: null, addresses: RESEARCH_ADDRESS_UNRESOLVED };

export const SHADOW_ASK_CASES: { name: string; run: (m: ShadowAskModule) => void }[] = [
  { name: 'researchShadowAskVerdict: a passing question is recorded, answered research-shadow, and counts nothing', run: (m) => {
    expect(m.researchShadowAskVerdict(QUESTION, facts(false))).toEqual({
      kind: 'record', state: 'recorded', question: { ask: QUESTION.ask, fields: QUESTION.fields, seeds: QUESTION.seeds },
      verdicts: recorded, egress: null, answer: RESEARCH_SHADOW,
    });
  } },
  { name: 'researchShadowAskVerdict: a refused check is recorded refused with its word and counted, and still answered research-shadow', run: (m) => {
    const v = m.researchShadowAskVerdict({ ...QUESTION, ask: `about ${PRIVATE}` }, facts(false));
    expect(v).toMatchObject({ kind: 'record', state: 'refused', verdicts: { refused: 'private-name', seed: null }, egress: { door: 'research', throttled: false }, answer: RESEARCH_SHADOW });
    const fleet = m.researchShadowAskVerdict({ ...QUESTION, ask: 'when does project-a ship' }, facts(false));
    expect(fleet).toMatchObject({ state: 'refused', verdicts: { refused: 'fleet-name' }, egress: { door: 'research', throttled: false }, answer: RESEARCH_SHADOW });
  } },
  { name: 'researchShadowAskVerdict: a refused seed is recorded with its index and reason, its address unresolved', run: (m) => {
    const v = m.researchShadowAskVerdict({ ...QUESTION, seeds: ['https://docs.example.org/a', 'http://docs.example.org:8080/'] }, facts(false));
    expect(v).toMatchObject({ kind: 'record', state: 'refused', egress: { door: 'research', throttled: false }, answer: RESEARCH_SHADOW });
    if (v.kind !== 'record') throw new Error('a record');
    expect(v.verdicts.refused).toBe('seed');
    expect(v.verdicts.seed?.index).toBe(1);
    expect(typeof v.verdicts.seed?.reason).toBe('string');
    expect(v.verdicts.addresses).toBe(RESEARCH_ADDRESS_UNRESOLVED);
  } },
  { name: 'researchShadowAskVerdict: a storage-only seed rewrite records a counted refusal at its own index', run: (m) => {
    const plain = 'https://docs.example.org/plain';
    const v = m.researchShadowAskVerdict({ ...QUESTION, seeds: [plain, 'https://docs.example.org/sample%20label'] }, facts(false));
    expect(v).toMatchObject({ kind: 'record', state: 'refused', question: { seeds: [plain, '[REDACTED]'] },
      verdicts: { refused: 'seed', seed: { index: 1, reason: 'secret' } }, egress: { door: 'research', throttled: false } });
  } },
  { name: 'researchShadowAskVerdict: a masked part is recorded masked, never in the clear', run: (m) => {
    const v = m.researchShadowAskVerdict({ ...QUESTION, ask: `is ${SECRET} valid` }, facts(false));
    expect(v).toMatchObject({ kind: 'record', state: 'refused', verdicts: { refused: 'mask' }, egress: { door: 'research', throttled: false } });
    expect(JSON.stringify(v)).not.toContain(SECRET);
    const s = m.researchShadowAskVerdict({ ...QUESTION, seeds: [`https://docs.example.org/${SECRET}`] }, facts(false));
    expect(JSON.stringify(s)).not.toContain(SECRET);
    const f = m.researchShadowAskVerdict({ ...QUESTION, fields: [{ name: 'a', type: 'choice', options: [SECRET] }] }, facts(false));
    expect(JSON.stringify(f)).not.toContain(SECRET);
  } },
  { name: 'researchShadowAskVerdict: independent token and inherited matches mask the whole field', run: (m) => {
    const ask = `See ${SECRET} and demo:reader:fixture-pw@docs.example.org now.`;
    expect(m.researchShadowAskVerdict({ ...QUESTION, ask }, facts(false)))
      .toMatchObject({ kind: 'record', question: { ask: '[REDACTED]' } });
  } },
  { name: 'researchShadowAskVerdict: throttled, the ask is recorded refused with throttled, counts nothing, and runs no check', run: (m) => {
    expect(m.researchShadowAskVerdict(QUESTION, facts(true))).toMatchObject({
      kind: 'record', state: 'refused', verdicts: { refused: RESEARCH_THROTTLED, seed: null }, egress: { door: 'research', throttled: true }, answer: RESEARCH_SHADOW,
    });
    // A check that would refuse is not run: the word is throttled's.
    expect(m.researchShadowAskVerdict({ ...QUESTION, ask: `about ${PRIVATE}` }, facts(true))).toMatchObject({ verdicts: { refused: RESEARCH_THROTTLED }, egress: { door: 'research', throttled: true } });
    let asked = 0;
    const counting = { ...facts(true), question: { ...QUESTION_FACTS, maskChanges: (t: string) => { asked++; return QUESTION_FACTS.maskChanges(t); } } };
    m.researchShadowAskVerdict(QUESTION, counting);
    expect(asked).toBe(0);
  } },
  { name: 'researchShadowAskVerdict: a malformed body records nothing and counts nothing, throttled or not', run: (m) => {
    expect(m.researchShadowAskVerdict({ ...QUESTION, extra: 1 }, facts(false))).toEqual({ kind: 'malformed', reason: 'unknown-key' });
    expect(m.researchShadowAskVerdict(null, facts(true))).toEqual({ kind: 'malformed', reason: 'not-an-object' });
  } },
  { name: 'researchShadowAskVerdict: the answer word is research-shadow in every case, never a check\'s word', run: (m) => {
    for (const body of [QUESTION, { ...QUESTION, ask: `about ${PRIVATE}` }, { ...QUESTION, ask: SECRET }]) {
      for (const t of [false, true]) {
        const v = m.researchShadowAskVerdict(body, facts(t));
        expect(v.kind === 'record' && v.answer).toBe(RESEARCH_SHADOW);
      }
    }
  } },
];
