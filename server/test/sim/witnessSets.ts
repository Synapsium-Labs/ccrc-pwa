// `witnessVerdict`'s and `unwitnessedLatchDue`'s oracles and mutant sets (Overlord W1 door process B1, plan `w1-door-process.md`
// Task 9 Step 5; its Global Constraints' "Mutation floors"). The cases are written ONCE here, as suite cases over a module:
// `continuity-witness.test.ts` runs them against the real module, and `mutation-floors.test.ts` against each textual mutant.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';
import { WITNESS_WINDOW_MS } from '../../../shared/continuity-reports.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type HookReportsModule = typeof import('../../src/continuity/hookReports.js');

const KEY = 'ab'.repeat(32);
const NOW = 10_000_000;
const W = WITNESS_WINDOW_MS;
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });
const bad = (detail: string): { ok: false; detail: string } => ({ ok: false, detail });
const w = (id: number, receivedAt: number, agentId: string | null = null) => ({ id, agentId, receivedAt });
const NONE = new Set<number>();

export function witnessVerdictCases(m: HookReportsModule): Record<string, SuiteCase> {
  const v = (over: Record<string, unknown> = {}) => m.witnessVerdict({
    witnesses: ok([]), used: ok(NONE), key: KEY, generationStartedAt: 0, now: NOW, ...over,
  } as never);
  return {
    'a fresh main-thread unused witness for the key is witnessed with its id': () => {
      expect(v({ witnesses: ok([w(7, NOW - 1000)]) })).toEqual({ kind: 'witnessed', witnessId: 7 });
    },
    'a missing key is unwitnessed none, whatever is stored or unreadable': () => {
      expect(v({ key: null, witnesses: ok([w(7, NOW - 1000)]) })).toEqual({ kind: 'unwitnessed', why: 'none' });
      expect(v({ key: null, witnesses: bad('x'), used: bad('y') })).toEqual({ kind: 'unwitnessed', why: 'none' });
    },
    'no witness at all is unwitnessed none': () => { expect(v()).toEqual({ kind: 'unwitnessed', why: 'none' }); },
    'the window: exactly 120 s before now counts, one ms past is stale': () => {
      expect(v({ witnesses: ok([w(1, NOW - W)]) })).toEqual({ kind: 'witnessed', witnessId: 1 });
      expect(v({ witnesses: ok([w(1, NOW - W - 1)]) })).toEqual({ kind: 'unwitnessed', why: 'stale' });
    },
    'the generation start: a witness at the start counts, one ms before is before-generation': () => {
      const start = NOW - 1000;
      expect(v({ witnesses: ok([w(1, start)]), generationStartedAt: start })).toEqual({ kind: 'witnessed', witnessId: 1 });
      expect(v({ witnesses: ok([w(1, start - 1)]), generationStartedAt: start })).toEqual({ kind: 'unwitnessed', why: 'before-generation' });
    },
    'a used witness is unwitnessed used': () => {
      expect(v({ witnesses: ok([w(7, NOW - 1000)]), used: ok(new Set([7])) })).toEqual({ kind: 'unwitnessed', why: 'used' });
    },
    'a witness carrying an agent id (a reader) is never main-thread': () => {
      expect(v({ witnesses: ok([w(7, NOW - 1000, 'agent-1')]) })).toEqual({ kind: 'unwitnessed', why: 'reader-scope' });
      expect(v({ witnesses: ok([w(7, NOW - 1000, 'agent-1'), w(8, NOW - 2000, 'agent-2')]) })).toEqual({ kind: 'unwitnessed', why: 'reader-scope' });
    },
    'a reader\'s witness beside a main-thread one never replaces it': () => {
      expect(v({ witnesses: ok([w(9, NOW - 100, 'agent-1'), w(7, NOW - 1000)]) })).toEqual({ kind: 'witnessed', witnessId: 7 });
    },
    'two for one key: the newest unused one is taken, an older unused one when the newest is used': () => {
      expect(v({ witnesses: ok([w(8, NOW - 500), w(7, NOW - 1000)]) })).toEqual({ kind: 'witnessed', witnessId: 8 });
      expect(v({ witnesses: ok([w(7, NOW - 1000), w(8, NOW - 500)]) })).toEqual({ kind: 'witnessed', witnessId: 8 });
      expect(v({ witnesses: ok([w(8, NOW - 500), w(7, NOW - 1000)]), used: ok(new Set([8])) })).toEqual({ kind: 'witnessed', witnessId: 7 });
      expect(v({ witnesses: ok([w(8, NOW - 500), w(7, NOW - 1000)]), used: ok(new Set([8, 7])) })).toEqual({ kind: 'unwitnessed', why: 'used' });
    },
    'the same receipt time breaks to the higher id': () => {
      expect(v({ witnesses: ok([w(7, NOW - 500), w(8, NOW - 500)]) })).toEqual({ kind: 'witnessed', witnessId: 8 });
      expect(v({ witnesses: ok([w(8, NOW - 500), w(7, NOW - 500)]) })).toEqual({ kind: 'witnessed', witnessId: 8 });
    },
    'a stale or early witness never stands in for a fresh one that is used': () => {
      expect(v({ witnesses: ok([w(1, NOW - 100), w(2, NOW - W - 5)]), used: ok(new Set([1])) })).toEqual({ kind: 'unwitnessed', why: 'used' });
    },
    'the reason when several kinds of witness fail: used, then before-generation, then stale, then reader-scope': () => {
      const start = NOW - 5000;
      const used = w(1, NOW - 100);
      const early = w(2, NOW - 6000);
      const stale = w(3, NOW - W - 100);
      const reader = w(4, NOW - 100, 'agent-1');
      const u = ok(new Set([1]));
      const x = (ws: ReturnType<typeof w>[], usedSet = u) => v({ witnesses: ok(ws), used: usedSet, generationStartedAt: start });
      expect(x([reader, stale, early, used])).toEqual({ kind: 'unwitnessed', why: 'used' });
      expect(x([reader, stale, early])).toEqual({ kind: 'unwitnessed', why: 'before-generation' });
      expect(x([reader, stale])).toEqual({ kind: 'unwitnessed', why: 'stale' });
      expect(x([reader])).toEqual({ kind: 'unwitnessed', why: 'reader-scope' });
    },
    'a failed witnesses read is unmeasured, never none': () => {
      expect(v({ witnesses: bad('table gone') })).toEqual({ kind: 'unmeasured', why: 'table gone' });
    },
    'a failed used read is unmeasured, even when a witness would stand': () => {
      expect(v({ witnesses: ok([w(7, NOW - 1000)]), used: bad('checks gone') })).toEqual({ kind: 'unmeasured', why: 'checks gone' });
      expect(v({ witnesses: ok([]), used: bad('checks gone') })).toEqual({ kind: 'unmeasured', why: 'checks gone' });
    },
    // The retried arm (W2 act rows A, plan question 4): a used witness spent under the call's own operation key.
    'a used witness spent under the call\'s own operation key reads retried; under another key, or none, it reads used': () => {
      const ws = ok([w(7, NOW - 1000)]);
      const u = ok(new Set([7]));
      expect(v({ witnesses: ws, used: u, opKey: 'k1', usedUnder: new Map([[7, 'k1']]) })).toEqual({ kind: 'unwitnessed', why: 'retried' });
      expect(v({ witnesses: ws, used: u, opKey: 'k1', usedUnder: new Map([[7, 'k2']]) })).toEqual({ kind: 'unwitnessed', why: 'used' });
      expect(v({ witnesses: ws, used: u, opKey: 'k1', usedUnder: new Map([[7, null]]) })).toEqual({ kind: 'unwitnessed', why: 'used' });
      expect(v({ witnesses: ws, used: u, opKey: 'k1' })).toEqual({ kind: 'unwitnessed', why: 'used' });
    },
    'a call with no operation key never reads retried, even beside a witness spent with none': () => {
      const ws = ok([w(7, NOW - 1000)]);
      const u = ok(new Set([7]));
      expect(v({ witnesses: ws, used: u, opKey: null, usedUnder: new Map([[7, null]]) })).toEqual({ kind: 'unwitnessed', why: 'used' });
      expect(v({ witnesses: ws, used: u, usedUnder: new Map([[7, null]]) })).toEqual({ kind: 'unwitnessed', why: 'used' });
    },
    'retried is decided first: ahead of used, and ahead of an unused witness of the same key (fix round 2)': () => {
      const u = ok(new Set([7, 8]));
      const under = new Map<number, string | null>([[7, 'k2'], [8, 'k1']]);
      expect(v({ witnesses: ok([w(7, NOW - 500), w(8, NOW - 1000)]), used: u, opKey: 'k1', usedUnder: under })).toEqual({ kind: 'unwitnessed', why: 'retried' });
      expect(v({ witnesses: ok([w(7, NOW - 500), w(8, NOW - 1000), w(9, NOW - 2000)]), used: u, opKey: 'k1', usedUnder: under }))
        .toEqual({ kind: 'unwitnessed', why: 'retried' });
    },
    // Review 4347 F1: call A (input X) was refused at step 8, 9 or 10, so its witness 1 stands unspent; call B (the same X, a
    // fresh key K2) passed and spent its own witness 2, and its answer was lost. B's retry must not take A's witness.
    'the retry of a passed call reads retried, though a refused call with the same input left an unspent witness': () => {
      const ws = ok([w(2, NOW - 1000), w(1, NOW - 5000)]);
      const u = ok(new Set([2]));
      const under = new Map<number, string | null>([[2, 'K2']]);
      expect(v({ witnesses: ws, used: u, opKey: 'K2', usedUnder: under })).toEqual({ kind: 'unwitnessed', why: 'retried' });
      // A first send under a fresh key, whose own key has spent nothing, still takes the newest unspent witness.
      expect(v({ witnesses: ws, used: u, opKey: 'K3', usedUnder: under })).toEqual({ kind: 'witnessed', witnessId: 1 });
      // A keyless caller keeps today's answer.
      expect(v({ witnesses: ws, used: u })).toEqual({ kind: 'witnessed', witnessId: 1 });
      expect(v({ witnesses: ws, used: u, opKey: null, usedUnder: under })).toEqual({ kind: 'witnessed', witnessId: 1 });
    },
    // Review 4347 A1: a retry whose own spent witness has aged past the window reads retried, not stale.
    'a witness spent under the call\'s own key past the window reads retried, not stale; under another key it reads stale': () => {
      const ws = ok([w(7, NOW - W - 1000)]);
      const u = ok(new Set([7]));
      expect(v({ witnesses: ws, used: u, opKey: 'k1', usedUnder: new Map([[7, 'k1']]) })).toEqual({ kind: 'unwitnessed', why: 'retried' });
      expect(v({ witnesses: ws, used: u, opKey: 'k1', usedUnder: new Map([[7, 'k2']]) })).toEqual({ kind: 'unwitnessed', why: 'stale' });
    },
    'a key the spent-under map names for a witness the used read does not hold is no spend': () => {
      expect(v({ witnesses: ok([w(7, NOW - 1000)]), used: ok(NONE), opKey: 'k1', usedUnder: new Map([[7, 'k1']]) }))
        .toEqual({ kind: 'witnessed', witnessId: 7 });
    },
  };
}

export function uncountedRetriesCases(m: HookReportsModule): Record<string, SuiteCase> {
  const r = (opKey: string | null, at: number) => ({ opKey, at });
  return {
    'the first retried check under each key is uncounted; a second under the same key is counted': () => {
      expect(m.uncountedRetries([], 0)).toBe(0);
      expect(m.uncountedRetries([r('k1', 10)], 0)).toBe(1);
      expect(m.uncountedRetries([r('k1', 10), r('k1', 20)], 0)).toBe(1);
      expect(m.uncountedRetries([r('k1', 10), r('k2', 20), r('k1', 30)], 0)).toBe(2);
    },
    'a retried check with no key is always counted': () => {
      expect(m.uncountedRetries([r(null, 10), r(null, 20)], 0)).toBe(0);
      expect(m.uncountedRetries([r(null, 10), r('k1', 20)], 0)).toBe(1);
    },
    'only the uncounted ones in the window are answered; a first outside it leaves a later one counted': () => {
      expect(m.uncountedRetries([r('k1', 10)], 10)).toBe(1);
      expect(m.uncountedRetries([r('k1', 9)], 10)).toBe(0);
      expect(m.uncountedRetries([r('k1', 9), r('k1', 20)], 10)).toBe(0);
    },
  };
}

export function unwitnessedLatchCases(m: HookReportsModule): Record<string, SuiteCase> {
  return {
    'the latch is due at three unwitnessed and no standing latch, not at two': () => {
      expect(m.unwitnessedLatchDue({ count: 0, latchStanding: false })).toBe(false);
      expect(m.unwitnessedLatchDue({ count: 2, latchStanding: false })).toBe(false);
      expect(m.unwitnessedLatchDue({ count: 3, latchStanding: false })).toBe(true);
    },
    'a count above three is still due, and a standing latch is never due again': () => {
      expect(m.unwitnessedLatchDue({ count: 4, latchStanding: false })).toBe(true);
      expect(m.unwitnessedLatchDue({ count: 3, latchStanding: true })).toBe(false);
      expect(m.unwitnessedLatchDue({ count: 40, latchStanding: true })).toBe(false);
    },
    'the count window starts at the later of 24 hours ago and the last clear': () => {
      const day = 24 * 3_600_000;
      expect(m.latchWindowStart({ now: 10 * day, clearedAt: null })).toBe(9 * day);
      expect(m.latchWindowStart({ now: 10 * day, clearedAt: 9 * day + 5 })).toBe(9 * day + 5);
      expect(m.latchWindowStart({ now: 10 * day, clearedAt: 8 * day })).toBe(9 * day);
    },
  };
}

const MUTANTS = [
  { id: 'W1 the missing-key arm removed', old: "  if (i.key === null) return { kind: 'unwitnessed', why: 'none' };\n", new: '' },
  { id: 'W2 the witnesses read failure folded into none', old: "  if (!i.witnesses.ok) return { kind: 'unmeasured', why: i.witnesses.detail };\n", new: "  if (!i.witnesses.ok) return { kind: 'unwitnessed', why: 'none' };\n" },
  { id: 'W3 the used read failure ignored', old: "  if (!i.used.ok) return { kind: 'unmeasured', why: i.used.detail };\n", new: '' },
  { id: 'W4 the window edge moved one ms in', old: 'w.receivedAt < i.now - WITNESS_WINDOW_MS', new: 'w.receivedAt <= i.now - WITNESS_WINDOW_MS' },
  { id: 'W5 the window edge moved one ms out', old: 'w.receivedAt < i.now - WITNESS_WINDOW_MS', new: 'w.receivedAt < i.now - WITNESS_WINDOW_MS - 1' },
  { id: 'W6 the generation edge moved one ms in', old: 'w.receivedAt < i.generationStartedAt', new: 'w.receivedAt <= i.generationStartedAt' },
  { id: 'W7 the generation edge moved one ms out', old: 'w.receivedAt < i.generationStartedAt', new: 'w.receivedAt < i.generationStartedAt - 1' },
  { id: 'W8 the before-generation arm dropped', old: "    if (w.receivedAt < i.generationStartedAt) { miss.add('before-generation'); continue; }\n", new: '' },
  { id: 'W9 the stale arm dropped', old: "    if (w.receivedAt < i.now - WITNESS_WINDOW_MS) { miss.add('stale'); continue; }\n", new: '' },
  { id: 'W10 a reader witness read as main-thread', old: "    if (w.agentId !== null) { miss.add('reader-scope'); continue; }\n", new: '' },
  { id: 'W11 the used set ignored', old: '    if (i.used.value.has(w.id)) {\n', new: '    if (false) {\n' },
  { id: 'W12 the oldest qualifying witness taken, not the newest', old: 'best === null || newer(w, best)', new: 'best === null' },
  { id: 'W13 the tie on receipt time broken to the lower id', old: 'a.receivedAt > b.receivedAt || (a.receivedAt === b.receivedAt && a.id > b.id)', new: 'a.receivedAt > b.receivedAt || (a.receivedAt === b.receivedAt && a.id < b.id)' },
  { id: 'W14 the reason precedence reversed (reader-scope first)', old: "  for (const why of ['used', 'before-generation', 'stale', 'reader-scope'] as const) {", new: "  for (const why of ['reader-scope', 'stale', 'before-generation', 'used'] as const) {" },
  { id: 'W15 no witness at all not none (reads stale)', old: "  return { kind: 'unwitnessed', why: 'none' };\n}", new: "  return { kind: 'unwitnessed', why: 'stale' };\n}" },
  // The retried arm (W2 act rows A, plan question 4; fix round 2, retry-prefers-its-own-spent-witness).
  { id: 'W16 the own-key check removed (a retry takes another unspent witness, or reads used)', old: "    return { kind: 'unwitnessed', why: 'retried' };\n", new: '' },
  { id: 'W17 a call with no key matches a witness spent with none', old: 'own !== null && under !== undefined && ', new: 'under !== undefined && ' },
  { id: 'W18 the own-key check held to the window (a retry past it reads stale)', old: 'i.witnesses.value.some((w) => spent.has(w.id)', new: 'i.witnesses.value.some((w) => w.receivedAt >= i.now - WITNESS_WINDOW_MS && spent.has(w.id)' },
  { id: 'W19 any used witness under any key reads retried', old: 'under.get(w.id) === own', new: 'under.has(w.id)' },
  { id: 'W20 a key named for an unspent witness read as a spend', old: 'spent.has(w.id) && under.get(w.id) === own', new: 'under.get(w.id) === own' },
] as const;

const RETRY_MUTANTS = [
  { id: 'R1 every retried check uncounted (not only the first)', old: '    if (r.opKey === null || seen.has(r.opKey)) continue;\n    seen.add(r.opKey);\n', new: '    if (r.opKey === null) continue;\n' },
  { id: 'R2 a row with no key uncounted', old: 'if (r.opKey === null || seen.has(r.opKey)) continue;', new: 'if (r.opKey !== null && seen.has(r.opKey)) continue;' },
  { id: 'R3 the window ignored', old: '    if (r.at >= since) n += 1;\n', new: '    n += 1;\n' },
  { id: 'R4 the window edge moved one ms in', old: 'r.at >= since', new: 'r.at > since' },
  { id: 'R5 the first outside the window lets a later one go uncounted', old: '    seen.add(r.opKey);\n    if (r.at >= since) n += 1;\n', new: '    if (r.at >= since) { seen.add(r.opKey); n += 1; }\n' },
] as const;

const LATCH_MUTANTS = [
  { id: 'L1 the threshold lowered to two', old: 'i.count >= UNWITNESSED_LATCH_AT', new: 'i.count >= UNWITNESSED_LATCH_AT - 1' },
  { id: 'L2 the threshold raised to four', old: 'i.count >= UNWITNESSED_LATCH_AT', new: 'i.count >= UNWITNESSED_LATCH_AT + 1' },
  { id: 'L3 the count compared for equality', old: 'i.count >= UNWITNESSED_LATCH_AT', new: 'i.count === UNWITNESSED_LATCH_AT' },
  { id: 'L4 a standing latch ignored', old: 'return !i.latchStanding && ', new: 'return ' },
  { id: 'L5 the window ignores the last clear', old: 'Math.max(i.now - UNWITNESSED_WINDOW_MS, i.clearedAt ?? -Infinity)', new: 'i.now - UNWITNESSED_WINDOW_MS' },
  { id: 'L6 the window ignores the day', old: 'Math.max(i.now - UNWITNESSED_WINDOW_MS, i.clearedAt ?? -Infinity)', new: 'i.clearedAt ?? 0' },
  { id: 'L7 the window takes the earlier, not the later', old: 'Math.max(i.now - UNWITNESSED_WINDOW_MS, i.clearedAt ?? -Infinity)', new: 'Math.min(i.now - UNWITNESSED_WINDOW_MS, i.clearedAt ?? Infinity)' },
] as const;

const modulePath = path.join(ROOT, 'server/src/continuity/hookReports.ts');

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const WITNESS_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/continuity/hookReports.ts#witnessVerdict': { modulePath, mutants: MUTANTS, suite: witnessVerdictCases } as MutantSet<never>,
  'server/src/continuity/hookReports.ts#unwitnessedLatchDue': { modulePath, mutants: LATCH_MUTANTS, suite: unwitnessedLatchCases } as MutantSet<never>,
  'server/src/continuity/hookReports.ts#uncountedRetries': { modulePath, mutants: RETRY_MUTANTS, suite: uncountedRetriesCases } as MutantSet<never>,
};
