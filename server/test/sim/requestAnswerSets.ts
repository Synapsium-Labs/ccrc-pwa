// The coordinator's request doors' deciders' mutant sets (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-coordinator-doors.md Task 1, Step 5; the floors rule is D-8217's). The cases are `../requestAnswerCases.ts`, whose expected
// answers were written from the plan and the interface without opening the decider; `mutation-floors.test.ts` runs each set
// against its textual mutants. The plan's five come first in their sets: a first counter that moves to needs-you, the owner
// edge dropped, the visited set dropped, a first news of 10,081 minutes, and a counter's proposal not parsed.
//
// The visited set's mutant is bounded: the harness runs a mutant in this process, so a walk that never ends would hang the run
// rather than red it. Without the set, the walk re-enqueues every node it reaches again, so it gives up (the cap) before a
// deep start in a graph of many walks, and the diamond ladder case reds it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet } from './mutate.js';
import {
  ackBodyOfCases, blockedBodyOfCases, counterVerdictCases, declineBodyOfCases, dependencyCycleCases, failedBodyOfCases,
  type RequestAnswerDeciders,
} from '../requestAnswerCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MODULE = path.join(ROOT, 'server/src/coord/requestAnswers.ts');
const KEY = 'server/src/coord/requestAnswers.ts';
type M = RequestAnswerDeciders;
const set = (suite: (m: M) => ReturnType<typeof ackBodyOfCases>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite });

const PARSE = "  const parsed = parseDoneTest(c.proposed);\n  if (!parsed.ok) return bad(`done-test-${parsed.why}`);\n";
const SIZE = '  if (utf8Bytes(JSON.stringify(c.proposed)) > READBACK_BOUNDS.proposedBytes) return large(\'proposed\');\n';
const REVISION = "  if (!isRevision(raw.revision)) return bad('revision');\n";
const NEWLINE = "  if (typeof outcome === 'string' && /[\\r\\n]/.test(outcome)) return bad('outcome');\n";
const OUTCOME = "  const o = textOf(outcome, READBACK_BOUNDS.outcomeChars, 'outcome');\n  if (!o.ok) return o;\n";

const ACK_SET = set(ackBodyOfCases, [
  { id: 'A1 a counter\'s proposal is not parsed', old: PARSE, new: '  const parsed = { ok: true as const, test: c.proposed as DoneTest };\n' },
  { id: 'A2 a first news of 10,081 minutes', old: '(m as number) > READBACK_BOUNDS.firstNewsMinutes', new: '(m as number) > READBACK_BOUNDS.firstNewsMinutes + 1' },
  { id: 'A3 a first news of 0 minutes', old: '(m as number) < 1', new: '(m as number) < 0' },
  { id: 'A4 the size is judged after the parse', old: SIZE + PARSE, new: PARSE + SIZE },
  { id: 'A5 the size is not judged', old: SIZE, new: '' },
  { id: 'A6 the size in characters, not bytes', old: 'utf8Bytes(JSON.stringify(c.proposed))', new: 'JSON.stringify(c.proposed).length' },
  { id: 'A7 an outcome may hold a newline', old: NEWLINE, new: '' },
  { id: 'A8 a text at its bound is too large', old: '  if (v.length > max) return large(detail);\n', new: '  if (v.length >= max) return large(detail);\n' },
  { id: 'A9 a blank text passes', old: "typeof v !== 'string' || v.trim() === ''", new: "typeof v !== 'string' || v === ''" },
  { id: 'A10 an accept may carry a proposal', old: "    if (!absent(raw.proposed)) return bad('proposed-not-allowed');\n", new: '' },
  { id: 'A11 a counter may carry a first news', old: "  if (!absent(raw.firstNewsIn)) return bad('first-news-in-not-allowed');\n", new: '' },
  { id: 'A12 the answer may carry other keys', old: '!isObj(dt) || Object.keys(dt).length !== 1 || !isObj(dt.counter)', new: '!isObj(dt) || !isObj(dt.counter)' },
  { id: 'A13 a negative revision passes', old: '(v as number) >= 0', new: '(v as number) >= -1' },
  { id: 'A14 the first news in seconds', old: '(m as number) * MINUTE_MS', new: '(m as number) * 1_000' },
  { id: 'A15 the outcome is read before the revision', old: REVISION + "  const outcome = raw.outcome;\n" + NEWLINE + OUTCOME,
    new: "  const outcome = raw.outcome;\n" + NEWLINE + OUTCOME + REVISION },
  { id: 'A16 the caller\'s proposal is carried, not the parse\'s', old: "proposed: parsed.test, why: why.text", new: "proposed: c.proposed as DoneTest, why: why.text" },
  { id: 'A17 a counter with no proposal reaches the parse', old: "  if (absent(c.proposed)) return bad('proposed');\n", new: '' },
  { id: 'A18 the why is not read', old: "  const why = textOf(c.why, READBACK_BOUNDS.whyChars, 'why');\n  if (!why.ok) return why;\n",
    new: "  const why = { ok: true as const, text: String(c.why) };\n" },
]);

const DECLINE_REASON = "  if (!isDeclineReason(raw.reason)) return bad('reason');\n";
const DECLINE_SET = set(declineBodyOfCases, [
  { id: 'D1 the reason is not checked', old: DECLINE_REASON, new: '' },
  { id: 'D2 a duplicate of with any reason', old: "    if (reason !== 'duplicate') return bad('duplicate-of-not-allowed');\n", new: '' },
  { id: 'D3 a duplicate of request 0', old: '(raw.duplicateOf as number) < 1', new: '(raw.duplicateOf as number) < 0' },
  { id: 'D4 the note is dropped', old: '    note = n.text;\n', new: '' },
  { id: 'D5 the reason is read before the revision', old: REVISION + DECLINE_REASON, new: DECLINE_REASON + REVISION },
  { id: 'D6 the duplicate of is dropped', old: '    duplicateOf = raw.duplicateOf as number;\n', new: '' },
]);

const BLOCKED_SET = set(blockedBodyOfCases, [
  { id: 'B1 a leading zero passes', old: '/^request:([1-9][0-9]*)$/', new: '/^request:([0-9]+)$/' },
  { id: 'B2 any programme slug passes', old: 'if (isProgramSlug(slug))', new: "if (slug !== '')" },
  { id: 'B3 the request form is not anchored', old: '/^request:([1-9][0-9]*)$/', new: '/request:([1-9][0-9]*)/' },
  { id: 'B4 no programme form', old: '  if (d.startsWith(PROGRAMME_PREFIX)) {', new: '  if (false) {' },
]);

const FAILED_NOTE = "  const n = textOf(raw.note, REQUEST_BOUNDS.closeNoteChars, 'note');\n  return n.ok";
const FAILED_SET = set(failedBodyOfCases, [
  { id: 'F1 the note is optional', old: FAILED_NOTE, new: "  if (raw.note === undefined) return { ok: true, note: '' };\n" + FAILED_NOTE },
  { id: 'F2 a note of 601 characters', old: FAILED_NOTE, new: FAILED_NOTE.replace('REQUEST_BOUNDS.closeNoteChars', 'REQUEST_BOUNDS.closeNoteChars + 1') },
  { id: 'F3 a body that is not an object reaches the note', old: "  if (!isObj(raw)) return bad('body');\n  const n", new: '  const n' },
]);

const COUNTER_SET = set(counterVerdictCases, [
  { id: 'C1 a first counter stays', old: 'countersOfOwner >= 1', new: 'countersOfOwner >= 2' },
  { id: 'C2 no counter moves to needs-you', old: 'countersOfOwner >= 1', new: 'countersOfOwner >= 0' },
  { id: 'C3 a count that is not finite is read', old: 'Number.isFinite(countersOfOwner) && ', new: '' },
]);

const CYCLE_SET = set(dependencyCycleCases, [
  { id: 'Y1 the owner edge is dropped', old: '{ from: `programme:${owner}`, to: start }, ', new: '' },
  { id: 'Y2 the visited set is dropped (bounded)', old: '      if (parent.has(n)) continue;\n      parent.set(n, node);\n',
    new: '      if (queue.length > 5_000) break;\n      if (!parent.has(n)) parent.set(n, node);\n' },
  { id: 'Y3 the stored edges are not read', old: ', ...edges];', new: '];' },
  { id: 'Y4 the path leaves out the start', old: "path: [start, ...walk.reverse()]", new: 'path: walk.reverse()' },
  { id: 'Y5 the path is in walk order backwards', old: "path: [start, ...walk.reverse()]", new: 'path: [start, ...walk]' },
]);

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const REQUEST_ANSWER_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#ackBodyOf`]: ACK_SET as MutantSet<never>,
  [`${KEY}#declineBodyOf`]: DECLINE_SET as MutantSet<never>,
  [`${KEY}#blockedBodyOf`]: BLOCKED_SET as MutantSet<never>,
  [`${KEY}#failedBodyOf`]: FAILED_SET as MutantSet<never>,
  [`${KEY}#counterVerdict`]: COUNTER_SET as MutantSet<never>,
  [`${KEY}#dependencyCycle`]: CYCLE_SET as MutantSet<never>,
};
