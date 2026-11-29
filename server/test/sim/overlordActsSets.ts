// The act row's deciders' mutant sets (Overlord W2, act rows A, Tasks A2 and A3). The cases are `actCases.ts`, shared with
// `overlord-acts.test.ts`; `mutation-floors.test.ts` runs each set against its textual mutants (D-8217's every-run floors).
// One mutant is left out on purpose: dropping `actSettleVerdict`'s `isActState` checks is equivalent, because a word outside
// `ACT_STATES` names no row of `ACT_TRANSITIONS` either; the checks are there to narrow the stored text's type.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet, SuiteCase } from './mutate.js';
import { actWriteAllowCases } from '../actAllowCases.js';
import {
  actAllowStoreCases, actApplyCases, actSettleLineCases, actNaturalKeyCases, actSettleVerdictCases, actWriteVerdictCases, ceilingStandingCases, countReadableCases, nextActIdCases,
  writeCountGroupsCases, type ActsModule, type ActsStoreModule, type CeilingModule, type CeilingWiringModule,
} from '../actCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MODULE = path.join(ROOT, 'server/src/coord/overlordActs.ts');
const KEY = 'server/src/coord/overlordActs.ts';
type M = ActsModule;

const set = (cases: (m: M) => Record<string, SuiteCase>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite: cases });

const KEY_SET = set(actNaturalKeyCases, [
  { id: 'K1 the kind dropped from the key', old: 'JSON.stringify([act, target.kind, target.id, target.revision])', new: 'JSON.stringify([target.kind, target.id, target.revision])' },
  { id: 'K2 the revision dropped from the key', old: 'JSON.stringify([act, target.kind, target.id, target.revision])', new: 'JSON.stringify([act, target.kind, target.id])' },
  { id: 'K3 the target kind dropped from the key', old: 'JSON.stringify([act, target.kind, target.id, target.revision])', new: 'JSON.stringify([act, target.id, target.revision])' },
  { id: 'K4 a start keyed with its kind', old: "JSON.stringify(['start', target.requestId])", new: "JSON.stringify([act, 'start', target.requestId])" },
  { id: 'K5 a start keyed as a request row', old: "JSON.stringify(['start', target.requestId])", new: "JSON.stringify([act, 'request', target.requestId, 0])" },
  { id: 'K6 a bad start request accepted', old: '    if (!isCount(target.requestId)) return null;\n', new: '' },
  { id: 'K7 a target kind outside the list accepted', old: "!(ACT_TARGET_KINDS as readonly string[]).includes(target.kind) || ", new: '' },
  { id: 'K8 a bad id accepted', old: ' || !isCount(target.id) ||', new: ' ||' },
  { id: 'K9 a bad revision accepted', old: ' || !isCount(target.revision)) return null;', new: ') return null;' },
  { id: 'K10 a negative count accepted', old: 'Number.isSafeInteger(n) && n >= 0', new: 'Number.isSafeInteger(n)' },
  { id: 'K11 a fraction accepted', old: "typeof n === 'number' && Number.isSafeInteger(n) && n >= 0", new: "typeof n === 'number' && !Number.isNaN(n) && n >= 0" },
  { id: 'K12 the parts not kept', old: 'kind: target.kind, id: target.id, revision: target.revision };', new: 'kind: target.kind, id: 0, revision: 0 };' },
]);

const ID_SET = set(nextActIdCases, [
  { id: 'I1 the lower of the two', old: 'Math.max(storeHighest', new: 'Math.min(storeHighest' },
  { id: 'I2 the highest itself', old: 'journalHighest ?? 0) + 1;', new: 'journalHighest ?? 0) + 0;' },
  { id: 'I3 the store only', old: 'Math.max(storeHighest ?? 0, journalHighest ?? 0)', new: '(storeHighest ?? 0)' },
  { id: 'I4 the journal only', old: 'Math.max(storeHighest ?? 0, journalHighest ?? 0)', new: '(journalHighest ?? 0)' },
  { id: 'I5 a null store is one', old: 'storeHighest ?? 0', new: 'storeHighest ?? 1' },
  { id: 'I6 a null journal is one', old: 'journalHighest ?? 0', new: 'journalHighest ?? 1' },
]);

const TX = "  if (!f.inTransaction) return { ok: false, error: 'not-in-transaction', detail: 'an act is written only inside the transaction that holds its row' };\n";
const STATE = "  if (!isActState(f.state) || !actMoveAllowed(null, f.state, 'door')) return { ok: false, error: 'bad-row', detail: `state ${f.state}` };\n";
const TARGET = "  if (f.natural === null) return { ok: false, error: 'bad-row', detail: 'target' };\n";
const FAULT = "  if (f.fault !== null) return { ok: false, error: 'bad-row', detail: f.fault };\n";
const OP_U = "  if (isUnmeasured(f.opKeyHolder)) return { ok: false, error: 'unmeasured', detail: `operation key: ${f.opKeyHolder.unmeasured}` };\n";
const OP_H = "  if (f.opKeyHolder !== null) return { ok: false, error: 'op-key-taken', detail: `act ${f.opKeyHolder.id}`, holder: f.opKeyHolder };\n";
const NK_U = "  if (isUnmeasured(f.naturalKeyHolder)) return { ok: false, error: 'unmeasured', detail: `natural key: ${f.naturalKeyHolder.unmeasured}` };\n";
const NK_H = "  if (f.naturalKeyHolder !== null) return { ok: false, error: 'natural-key-taken', detail: `act ${f.naturalKeyHolder.id}`, holder: f.naturalKeyHolder };\n";

// Act rows A, part three (Task A6): the verdict's allow, pairing, mismatch and cell arms. Their cases are `actAllowCases.ts`'s,
// written from the rule text by a subagent that never opened the verdict, run with the older verdict cases as one suite.
const ALLOW_ARM = "  if (f.allow.kind !== 'fresh') {\n    return f.allow.kind === 'spent' ? { ok: false, error: 'allow-spent', detail: 'spent by an earlier write' }\n"
  + "      : { ok: false, error: 'allow-forged', detail: 'not minted by the may-act decider' };\n  }\n";
const PAIR = "  if (p !== null && (p.id === null) !== (p.incarnation === null)) return { ok: false, error: 'bad-row', detail: 'programme' };\n";
const DIFF = "  const differs = allowMismatch(f.allow, f.asked, f.natural.key);\n  if (differs !== null) return { ok: false, error: 'allow-mismatch', detail: differs };\n";
const CELL = "  if (!cellBuilt(f.allow.cell)) return { ok: false, error: 'cell-not-built', detail: `cell ${f.allow.cell}` };\n";
const CMP = (field: string, line: string) => ({ id: `V-${field} not compared`, old: `${line}\n`, new: '' });
const bothCases = (m: M): Record<string, SuiteCase> => ({ ...actWriteVerdictCases(m), ...actWriteAllowCases(m) });

const WRITE_SET = set(bothCases, [
  { id: 'W1 the transaction not read', old: TX, new: '' },
  { id: 'W2 the state not read', old: STATE, new: '' },
  { id: 'W3 a state the door does not enter accepted', old: " || !actMoveAllowed(null, f.state, 'door')", new: '' },
  { id: 'W4 the target not read', old: TARGET, new: '' },
  { id: 'W5 the fault not read', old: FAULT, new: '' },
  { id: 'W6 an unread operation key passes', old: OP_U, new: '' },
  { id: 'W7 the operation key\'s holder not read', old: OP_H, new: '' },
  { id: 'W8 the natural key before the operation key', old: OP_U + OP_H + NK_U + NK_H, new: NK_U + NK_H + OP_U + OP_H },
  { id: 'W9 an unread natural key passes', old: NK_U, new: '' },
  { id: 'W10 the natural key\'s holder not read', old: NK_H, new: '' },
  { id: 'W11 the ceiling not read', old: '  if (!f.ceiling.pass) {', new: '  if (false) {' },
  { id: 'W12 an unavailable count passes', old: ": { ok: false, error: 'unmeasured', detail: `count ${f.ceiling.group}: ${f.ceiling.why}` };", new: ': { ok: true };' },
  { id: 'W13 the ceiling before the keys', old: OP_U + OP_H + NK_U + NK_H + '  if (!f.ceiling.pass) {',
    new: "  if (!f.ceiling.pass && f.ceiling.word === 'act-ceiling') return { ok: false, error: 'act-ceiling', detail: '', group: f.ceiling.group };\n" + OP_U + OP_H + NK_U + NK_H + '  if (!f.ceiling.pass) {' },
  // Rewritten in part three: the allow, pairing, mismatch and cell lines now sit between the shape and the keys, so the keys are
  // copied above the shape rather than swapped with it.
  { id: 'W14 the shape after the keys', old: TARGET + FAULT, new: OP_U + OP_H + TARGET + FAULT },
  { id: 'V1 a forged allow goes on', old: "  if (f.allow.kind !== 'fresh') {", new: "  if (f.allow.kind === 'spent') {" },
  { id: 'V2 a spent allow read as forged', old: "return f.allow.kind === 'spent' ? {", new: 'return false ? {' },
  { id: 'V3 the allow read after the shape', old: ALLOW_ARM + STATE + TARGET + FAULT, new: STATE + TARGET + FAULT + ALLOW_ARM },
  { id: 'V4 a programme with one of its id and incarnation passes', old: PAIR, new: '' },
  { id: 'V5 a programme with its incarnation alone passes', old: '(p.id === null) !== (p.incarnation === null)', new: 'p.id !== null && p.incarnation === null' },
  CMP('act', "  if (a.act !== w.act) return 'act';"),
  CMP('effect', "  if (a.effect !== w.effect) return 'effect';"),
  CMP('programme', "  if (a.programme !== (w.programme === null ? null : w.programme.id)) return 'programme';"),
  CMP('incarnation', "  if (a.incarnation !== (w.programme === null ? null : w.programme.incarnation)) return 'incarnation';"),
  CMP('natural key', "  if (a.naturalKey !== naturalKey) return 'natural key';"),
  CMP('cell', "  if (a.cell !== w.cell) return 'cell';"),
  CMP('generation', "  if (a.generation !== w.generation) return 'generation';"),
  CMP('widening\'s presence', "  if (widening !== (w.widens !== null)) return 'widens';"),
  CMP('widening\'s slug', "  if (w.widens !== null && (w.programme === null || w.widens.programme !== w.programme.slug)) return 'widens';"),
  { id: 'V6 the widening dropped from the comparison', old: "  if (widening !== (w.widens !== null)) return 'widens';\n  if (w.widens !== null && (w.programme === null || w.widens.programme !== w.programme.slug)) return 'widens';\n", new: '' },
  { id: 'V7 the programme compared with its slug', old: 'w.programme.id)) return', new: 'w.programme.slug)) return' },
  { id: 'V8 the first two fields compared in the other order', old: "  if (a.act !== w.act) return 'act';\n  if (a.effect !== w.effect) return 'effect';\n",
    new: "  if (a.effect !== w.effect) return 'effect';\n  if (a.act !== w.act) return 'act';\n" },
  { id: 'V9 the mismatch not read', old: DIFF, new: '' },
  { id: 'V10 the cell not read', old: CELL, new: '' },
  { id: 'V11 a proposal cell built', old: "proposal: { writes: \"a proposal row in the act's place\", built: false }", new: "proposal: { writes: \"a proposal row in the act's place\", built: true }" },
  { id: 'V12 an armed cell built', old: "armed: { writes: \"the act row with the allow's mode, shadow or live\", built: false }", new: "armed: { writes: \"the act row with the allow's mode, shadow or live\", built: true }" },
  { id: 'V13 a by-grant cell built', old: "'by-grant': { writes: \"the act row with the grant's authority\", built: false }", new: "'by-grant': { writes: \"the act row with the grant's authority\", built: true }" },
  { id: 'V14 a cell word outside the table built', old: 'Object.hasOwn(ALLOW_CELL_WRITES, cell) && ALLOW_CELL_WRITES[cell as keyof typeof ALLOW_CELL_WRITES].built === true',
    new: 'ALLOW_CELL_WRITES[cell as keyof typeof ALLOW_CELL_WRITES]?.built !== false' },
  { id: 'V15 the cell read before the mismatch', old: DIFF + CELL, new: CELL + DIFF },
  { id: 'V16 the allow compared after the keys', old: DIFF + CELL + OP_U + OP_H + NK_U + NK_H, new: OP_U + OP_H + NK_U + NK_H + DIFF + CELL },
]);

const S_TX = "  if (!f.inTransaction) return { ok: false, error: 'not-in-transaction', detail: 'an act is settled only inside the transaction that holds its row' };\n";
const SETTLE_SET = set(actSettleVerdictCases, [
  { id: 'S1 the transaction not read', old: S_TX, new: '' },
  { id: 'S2 an absent row is a bad move', old: "error: 'not-found', detail: 'no row'", new: "error: 'bad-row', detail: 'no row'" },
  { id: 'S3 the mover not read', old: '!actMoveAllowed(f.stored, f.to, f.by)', new: "!(actMoveAllowed(f.stored, f.to, 'lane') || actMoveAllowed(f.stored, f.to, 'door'))" },
  { id: 'S4 the table not read', old: ' || !actMoveAllowed(f.stored, f.to, f.by)) {', new: ') {' },
  { id: 'S5 from read as pending always', old: "? { ok: true, from: f.stored }", new: "? { ok: true, from: 'pending' }" },
]);

const GROUPS_SET = set(writeCountGroupsCases, [
  { id: 'G1 a group counts every kind', old: "return c.kind === 'counted' && c.group === group;", new: "return c.kind === 'counted';" },
  { id: 'G2 the effect\'s group not read', old: "effect: theirs !== undefined && theirs.kind === 'counted' ? theirs.group : null", new: 'effect: null' },
  { id: 'G3 the act\'s group not read', old: "act: own.kind === 'counted' ? own.group : null", new: 'act: null' },
  { id: 'G4 the effect read as the act', old: "const theirs = effect === null ? undefined : actRow(effect)?.ceiling;", new: 'const theirs = own;' },
]);

const CEILING_KEY = 'server/src/coord/overlordActCeiling.ts';
const GUARD_LINE = "    if (!countReadable(n.count)) return { pass: false, word: 'unavailable', group: n.group, why: UNREADABLE_COUNT, latch: null };\n";
const COUNT_GUARD_SET: MutantSet<CeilingModule> = {
  modulePath: path.join(ROOT, CEILING_KEY), suite: countReadableCases,
  mutants: [
    { id: 'C1 a negative count reads', old: 'Number.isSafeInteger(n) && n >= 0', new: 'Number.isSafeInteger(n)' },
    { id: 'C2 a fraction reads', old: 'Number.isSafeInteger(n) && n >= 0', new: '!Number.isNaN(n) && n >= 0' },
    { id: 'C3 the programme count not read', old: 'return isCount(c.all) && (c.programme === null || isCount(c.programme));', new: 'return isCount(c.all);' },
    { id: 'C4 the count in all not read', old: 'return isCount(c.all) && (c.programme === null || isCount(c.programme));', new: 'return c.programme === null || isCount(c.programme);' },
    { id: 'C5 the step never asks the guard', old: GUARD_LINE, new: '' },
    { id: 'C6 an unreadable count passes', old: GUARD_LINE, new: '    if (!countReadable(n.count)) return { pass: true };\n' },
  ],
};

// Review 4205: the store's two applies (F1, F3) and the ceiling latch's standing read (F2), each check red without it.
const STORE_KEY = 'server/src/coord/overlordActsStore.ts';
// Part three: the spend's place (brief item 3) and the effect the row stores, held by the store's allow cases beside the applies'.
const STORE_TEXT = readFileSync(path.join(ROOT, STORE_KEY), 'utf8');
const between = (from: string, to: string): string => {
  const a = STORE_TEXT.indexOf(from);
  const b = STORE_TEXT.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`overlordActsSets: the store no longer holds ${a < 0 ? from : to}`);
  return STORE_TEXT.slice(a, b);
};
const INSERT_BLOCK = between('  const seq = stampActLine(db, id, w.state', '  // THE SPEND, last');
const SPEND_BLOCK = between('  // THE SPEND, last', '  return seq;\n}\n\n/** THE one writer of an act row');
const SPEND = "  if (!spendMayActAllow(w.allow)) throw new Error('act write apply could not spend its allow');\n";
const applyAndAllow = (m: ActsStoreModule): Record<string, SuiteCase> => ({ ...actApplyCases(m), ...actAllowStoreCases(m) });
const APPLY_WRITE_SET: MutantSet<ActsStoreModule> = {
  modulePath: path.join(ROOT, STORE_KEY), suite: applyAndAllow,
  mutants: [
    { id: 'A1 the write\'s apply does not compare its plan', old: 'if (!again.ok || again.plan.id !== plan.id || again.plan.natural.key !== plan.natural.key) {', new: 'if (!again.ok) {' },
    { id: 'A6 the allow never spent', old: SPEND, new: '' },
    { id: 'A7 the allow spent before the row is inserted', old: INSERT_BLOCK + SPEND_BLOCK, new: SPEND_BLOCK + INSERT_BLOCK },
    { id: 'A8 the allow spent before the append', old: '  try { appended = journal.appendInTx(db, plan.records,',
      new: '  spendMayActAllow(plan.w.allow);\n  try { appended = journal.appendInTx(db, plan.records,' },
    { id: 'A9 a spend that answers false passes', old: "  if (!spendMayActAllow(w.allow)) throw new Error('act write apply could not spend its allow');\n", new: '  spendMayActAllow(w.allow);\n' },
    { id: 'A10 the row stores a null effect', old: 'id, at, seq, w.kind, w.allow.effect, w.requestId', new: 'id, at, seq, w.kind, null, w.requestId' },
  ],
};
// The allow's read, on the decider's own three-way read (call 2084): each word misread, and the state not checked at all.
const STATE_READ = '  const state = mayActAllowState(a);';
const misread = (from: string, to: string): string => `  const state = mayActAllowState(a) === '${from}' ? '${to}' : mayActAllowState(a);`;
const ALLOW_READ_SET: MutantSet<ActsStoreModule> = {
  modulePath: path.join(ROOT, STORE_KEY), suite: actAllowStoreCases,
  mutants: [
    { id: 'R1 a forged allow reads fresh', old: STATE_READ, new: misread('forged', 'fresh') },
    { id: 'R2 a spent allow read as forged', old: STATE_READ, new: misread('spent', 'forged') },
    { id: 'R3 a spent allow read fresh', old: STATE_READ, new: misread('spent', 'fresh') },
    { id: 'R4 the state not checked: every allow reads fresh', old: "  if (state !== 'fresh') return { kind: state };\n", new: '' },
  ],
};
const PLAN_WRITE_SET: MutantSet<ActsStoreModule> = {
  modulePath: path.join(ROOT, STORE_KEY), suite: actAllowStoreCases,
  mutants: [
    { id: 'P1 the ceilings not re-run inside the write', old: '  if (shapeOk) {\n    const groups', new: '  if (false) {\n    const groups' },
    { id: 'P2 the count reads no programme', old: '  const programme = w.programme?.slug ?? null;', new: '  const programme = null;' },
    { id: 'P3 the effect\'s group not counted', old: "effect: groups.effect === null ? 'not-asked' : reader.count(groups.effect, programme, since),", new: "effect: 'not-asked'," },
    { id: 'P4 the counts read the write\'s kind, with no effect', old: '    const groups = writeCountGroups(w.allow.act, w.allow.effect);\n    ceiling = actCeilingStep(w.allow.act, w.allow.effect, {',
      new: '    const groups = writeCountGroups(w.kind, null);\n    ceiling = actCeilingStep(w.kind, null, {' },
    // Review 4296 F1 (call 2181): the write's fault check dropped whole, and its programme arm alone.
    { id: 'P5 the write\'s fault check dropped', old: '  const fault = writeFault(w);', new: '  const fault = null;' },
    { id: 'P6 the programme\'s shape arm dropped', old: "  if (w.programme !== null && (typeof w.programme !== 'object'", new: "  if (false && (typeof w.programme !== 'object'" },
  ],
};
// The settle set also holds the other transitions' settle lines (its A3 to A5 are about those lines); the write's apply set does
// not, so its late-killed mutants do not run them (the coordinator's ruling on that set's floor time).
const applyAndSettleLines = (m: ActsStoreModule): Record<string, SuiteCase> => ({ ...actApplyCases(m), ...actSettleLineCases(m) });
const APPLY_SETTLE_SET: MutantSet<ActsStoreModule> = {
  modulePath: path.join(ROOT, STORE_KEY), suite: applyAndSettleLines,
  mutants: [
    { id: 'A2 the settle\'s apply does not compare its from', old: ' || again.plan.record.from !== plan.record.from) {', new: ') {' },
    { id: 'A3 every door settle\'s line is the server\'s', old: "const own = plan.by === 'door' && (a.kind === 'session' || a.kind === 'operator');", new: 'const own = false;' },
    { id: 'A4 an operator\'s door settle\'s line is the server\'s', old: "(a.kind === 'session' || a.kind === 'operator')", new: "a.kind === 'session'" },
    // Review 4218 F1: the other side of the same line, a lane's or the boot pass's settle of a session's or an operator's row.
    { id: 'A5 every settle\'s line is the act\'s own actor\'s', old: "plan.by === 'door' && ", new: '' },
  ],
};
const WIRING_KEY = 'server/src/coord/overlordCeilingWiring.ts';
const STANDING_SET: MutantSet<CeilingWiringModule> = {
  modulePath: path.join(ROOT, WIRING_KEY), suite: ceilingStandingCases,
  mutants: [
    { id: 'L1 any standing latch reads yes', old: 'r.standing.some((l) => l.cause === ACT_CEILING_LATCH)', new: 'r.standing.length > 0' },
    { id: 'L2 a standing latch never reads yes', old: 'r.standing.some((l) => l.cause === ACT_CEILING_LATCH)', new: 'false' },
  ],
};

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const ACT_ROWS_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#actNaturalKey`]: KEY_SET as MutantSet<never>,
  [`${KEY}#nextActId`]: ID_SET as MutantSet<never>,
  [`${KEY}#actWriteVerdict`]: WRITE_SET as MutantSet<never>,
  [`${KEY}#actSettleVerdict`]: SETTLE_SET as MutantSet<never>,
  [`${KEY}#writeCountGroups`]: GROUPS_SET as MutantSet<never>,
  [`${CEILING_KEY}#countReadable`]: COUNT_GUARD_SET as MutantSet<never>,
  [`${STORE_KEY}#applyWrite`]: APPLY_WRITE_SET as MutantSet<never>,
  [`${STORE_KEY}#allowRead`]: ALLOW_READ_SET as MutantSet<never>,
  [`${STORE_KEY}#planWrite`]: PLAN_WRITE_SET as MutantSet<never>,
  [`${STORE_KEY}#applySettle`]: APPLY_SETTLE_SET as MutantSet<never>,
  [`${WIRING_KEY}#ceilingLatchPorts`]: STANDING_SET as MutantSet<never>,
};
