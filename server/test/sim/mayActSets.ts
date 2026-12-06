// `overlordMayAct`'s oracle and its cases (Overlord W2, the act catalogue B; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-catalogue.md` §6, Tasks B2 and B3). The cases are written ONCE here, as
// suite cases over a module: `overlord-may-act.test.ts` runs them against the real decider and the mutation floors run them
// against each textual mutant, so a case reads only what `m` hands it, plus the catalogue as data.
//
// THE ORACLE IS WRITTEN FROM THE RULE LIST, NOT FROM THE DECIDER. It reads the catalogue's rows, `CLASS_COVERS` and
// `effectiveClasses` as data, and its own strength order and rank. It never calls or copies the decider's helpers
// (`coverVerdicts`, `runPath`, `mayActRank`, `grantCovers`); from the decider's file this module takes types only, and
// the functions under test. Every expected value of a named case is written out by hand.
import { expect } from 'vitest';
import {
  CLASS_COVERS, OVERLORD_ACT_KINDS, OVERLORD_ACT_KIND_LIST, OVERLORD_CLASSES, actRow, classMembersOf, effectiveClasses,
  type ActRowLookup, type ClassMember, type CoverKind, type OverlordActKind, type OverlordActRow, type OverlordClass,
} from '../../../shared/overlord.js';
import { ISOLATION_UNMEASURED, type IsolationRead } from '../../../shared/isolation.js';
import { CALLER_STRENGTHS, type CallerStrength } from '../../../shared/overlord-identity.js';
import { ENTRUST_REFUSING_READERS, entrustRungReason, entrustable, type EntrustableRow } from '../../../shared/entrust.js';
import { LADDER_CAUSE_MAP, type ConditionReading, type LadderCauseRow, type Rung } from '../../../shared/overlord-ladder.js';
import { ITEM_KINDS } from '../../../shared/ledgers.js';
import { effectiveRung, latchKnown, rungStep, type LadderFacts } from '../../src/coord/overlordLadder.js';
import type { CeilingVerdict } from '../../src/coord/overlordActCeiling.js';
import type {
  ActTarget, CommandFact, EntrustFacts, EntrustLadderRead, EntrustLatch, EntrustRowRef, EntrustStoredRow, GrantFact, MayActAnswer,
  MayActFacts,
} from '../../src/coord/overlordMayAct.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32 } from '../fakeTime.js';
import type { MutantSet, SuiteCase } from './mutate.js';

export type MayActModule = typeof import('../../src/coord/overlordMayAct.js');

// -------------------------------------------------------------------------------------------------------------- the oracle

/** What the oracle answers: the answer's shape, word, mode and authority (`none` or `kind:id`), the ceiling verdict, the
 *  step that answered, and the evidence path (`null` when the answer is decided before any path is chosen, else `none` or
 *  the candidate's `kind:id` with its cover kind word). */
export interface Expected {
  readonly kind: 'allowed' | 'refused' | 'ceiling' | 'entrust-refused';
  readonly word: string;
  readonly mode: string | null;
  readonly authority: string | null;
  readonly verdict: CeilingVerdict | null;
  readonly step: string;
  readonly path: string | null;
}

const STRENGTH_ORDER: readonly CallerStrength[] = ['attributed', 'workload', 'operator'];
const strengthRank = (s: CallerStrength): number => STRENGTH_ORDER.indexOf(s);

const refusalAt = (word: string, step: string, path: string | null): Expected =>
  ({ kind: 'refused', word, mode: null, authority: null, verdict: null, step, path });
/** A refusal decided before any path is chosen, so it names none. */
const refusal = (word: string, step: string): Expected => refusalAt(word, step, null);

/** The rule list's rank: a refusal 0 (`defer` 1); an allow `(staged ? 2 : 3) * 2 + (shadow or proposal ? 0 : 1)`. */
export function rankOfExpected(e: { readonly kind: string; readonly word: string; readonly mode: string | null }): number {
  if (e.kind !== 'allowed') return e.word === 'defer' ? 1 : 0;
  return (e.word === 'staged' ? 2 : 3) * 2 + (e.mode === 'shadow' || e.mode === 'proposal' ? 0 : 1);
}
/** The same rank over a decider answer, written here and not read from the decider. */
export function rankOfAnswer(a: MayActAnswer): number {
  if (a.kind === 'refused') return a.word === 'defer' ? 1 : 0;
  if (a.kind === 'ceiling' || a.kind === 'entrust-refused') return 0;
  return (a.allow.word === 'staged' ? 2 : 3) * 2 + (a.allow.mode === 'shadow' || a.allow.mode === 'proposal' ? 0 : 1);
}

type Verdict = 'covers' | 'no' | 'unmeasured';
type PathKind = 'none' | 'stated-entry' | 'entrusted' | 'operator-request' | 'command' | 'grant';
interface Candidate { readonly kind: PathKind; readonly id: number | null; readonly v: Verdict; readonly grant: GrantFact | null }

// Small readers for the positive form: a value outside its declared type (only a cast makes one) is never a pass.
type Obj = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number';
/** A membership test on the strengths list: a string that is one of its words, and nothing that merely coerces to one. */
const isStrength = (v: unknown): v is CallerStrength => (CALLER_STRENGTHS as readonly unknown[]).includes(v);

/** The rule list's grant test: any failing check is `no`, else any unread fact is `unmeasured`, else it covers. Every check
 *  reads its facts in the positive form: a fact that is not of its type is unread, and an object-valued fact that is not an
 *  object never throws. */
function oracleGrant(g: GrantFact, kind: string, target: ActTarget, f: MayActFacts, now: number): Verdict {
  let no = false;
  let unread = false;
  const gfRaw: unknown = f.grantFacts;
  const gf: Obj | null = isObj(gfRaw) ? gfRaw : null;
  if (g.state !== 'live') no = true;
  // Positive form: the suspended list is read only when it is an array of numbers; any other value is unread.
  if (gf === null) unread = true;
  else if (!Array.isArray(gf.suspendedNow) || !(gf.suspendedNow as readonly unknown[]).every(isNum)) unread = true;
  else if ((gf.suspendedNow as readonly number[]).includes(g.id)) no = true;
  if (g.effect !== kind) no = true;
  // Positive form: the target's programme is read only when it is an object with a number `id` and `incarnation`; a `null`
  // programme is `no`; a programme or a scope not of its type is unread; then a mismatch is `no`.
  const tgt: unknown = target;
  const p: unknown = isObj(tgt) ? tgt.programme : undefined;
  const sc: unknown = g.scope;
  const pRead = p !== null && isObj(p) && isNum(p.id) && isNum(p.incarnation);
  const scRead = isObj(sc) && isNum(sc.programme) && isNum(sc.incarnation);
  if (p === null) no = true;
  else if (!pRead || !scRead) unread = true;
  else if ((p as Obj).id !== (sc as Obj).programme || (p as Obj).incarnation !== (sc as Obj).incarnation) no = true;
  // Positive form: expiry needs two numbers, else it is unread.
  const exp: unknown = g.expiresAt;
  const nowV: unknown = now;
  if (!isNum(nowV) || !isNum(exp)) unread = true;
  else if (!(nowV < exp)) no = true;
  // Positive form: the conditions are read only as an array, and an element only as an object.
  const conds: unknown = g.conditions;
  if (!Array.isArray(conds)) unread = true;
  else {
    for (const cv of conds as readonly unknown[]) {
      if (!isObj(cv)) { unread = true; continue; }
      if (cv.kind === 'operator-started-only') {
        const sb: unknown = isObj(tgt) ? tgt.startedBy : undefined;
        if (sb === 'unmeasured') unread = true;
        else if (sb !== 'operator') no = true;
      } else if (cv.kind === 'max-per-day') {
        // Positive form: `n` must be a number; the use count is read only from an object, and only a number there is a reading.
        const uses: unknown = gf === null ? undefined : gf.usesToday;
        const used: unknown = isObj(uses) ? uses[g.id] : undefined;
        if (!isNum(cv.n) || !isNum(used)) unread = true;
        else if (!(used < cv.n)) no = true;
      } else if (cv.kind === 'model-class') {
        // Positive form: both class words must be strings and the fleet's not `unmeasured`; then equal covers, else `no`.
        const mc: unknown = gf === null ? undefined : gf.modelClass;
        if (typeof cv.modelClass !== 'string' || typeof mc !== 'string' || mc === 'unmeasured') unread = true;
        else if (mc !== cv.modelClass) no = true;
      } else if (cv.kind === 'only-when-recommended-by-coordinator') {
        // Positive form: exactly `true` covers, exactly `false` is `no`, any other value (`unmeasured` included) is unread.
        const rec: unknown = gf === null ? 'unmeasured' : gf.recommendedByCoordinator;
        if (rec === true) { /* covers */ }
        else if (rec === false) no = true;
        else unread = true;
      } else {
        // A kind this build does not know (cast in by a test, so the type calls it unreachable): an unread fact, never a pass
        // and never a `no` by itself.
        unread = true;
      }
    }
  }
  return no ? 'no' : unread ? 'unmeasured' : 'covers';
}

/** One path's answer, steps 4 to 15 of the rule list. */
function oraclePath(c: Candidate, row: OverlordActRow, effRow: OverlordActRow | null, members: readonly ClassMember[], f: MayActFacts,
  isRuling: boolean): Expected {
  const onGrant = c.kind === 'grant';
  const onCommand = c.kind === 'command';
  // The evidence path this candidate answers on: `none`, or the cover kind word and the id.
  const pathText = c.kind === 'none' ? 'none' : `${c.kind}:${c.id}`;
  const refusal = (word: string, step: string): Expected => refusalAt(word, step, pathText);
  // 4
  // Positive form: the caller's strength, and the grant's least strength on the grant path, must each be one of the strengths
  // list's words (a membership test: a non-string, or an object that only coerces to a word, is not one), else too weak.
  const grantStrength: unknown = c.grant === null ? undefined : (c.grant as { readonly leastStrength?: unknown }).leastStrength;
  if (!isStrength(f.caller) || (c.grant !== null && !isStrength(grantStrength))) return refusal('identity-too-weak', 'identity');
  let need = strengthRank(row.leastStrength);
  if (effRow !== null) need = Math.max(need, strengthRank(effRow.leastStrength));
  if (isStrength(grantStrength)) need = Math.max(need, strengthRank(grantStrength));
  if (strengthRank(f.caller) < need) return refusal('identity-too-weak', 'identity');
  // 5
  if (onCommand || onGrant) {
    // Positive form: an isolation read that is not an object is `unmeasured`; a measured separate user or host goes on, a
    // measured shared user is `server-not-isolated`, and anything else (any other kind or word included) is `unmeasured`.
    // Read through a widened type, so a cast-in value is not unreachable.
    const isoRaw: unknown = f.isolation;
    if (!isObj(isoRaw)) return refusal('unmeasured', 'isolation');
    const iso = isoRaw as { readonly kind: unknown; readonly word?: unknown };
    if (iso.kind === 'measured' && (iso.word === 'separate-user' || iso.word === 'separate-host')) { /* goes on */ }
    else if (iso.kind === 'measured' && iso.word === 'shared-user') return refusal('server-not-isolated', 'isolation');
    else return refusal('unmeasured', 'isolation');
  }
  // 6
  // Positive form: only a cell this build names goes on; any other value is `unmeasured`, before the by-grant rule.
  const cell: unknown = f.cell;
  if (cell !== 'allow' && cell !== 'proposal' && cell !== 'armed' && cell !== 'by-grant') return refusal('unmeasured', 'cell');
  if (f.cell === 'by-grant' && !onCommand && !onGrant) return refusal('operator-only', 'cell');
  // 6b: an unread arming refuses here, before the blind check could defer (fix after the monotonicity case: a refusal after
  // step 12's defer let a weakening raise the rank). Positive form: exactly `true` is live, exactly `false` is shadow, any
  // other value (`unmeasured` included) is unread.
  const live: unknown = f.armedLive;
  if (f.cell === 'armed' && live !== true && live !== false) return refusal('unmeasured', 'arming');
  // 15, the mode of every allow below
  const mint = (word: string, step: string, authority: string): Expected => {
    const at = pathText;
    if (f.cell === 'armed') return { kind: 'allowed', word, mode: live === true ? 'live' : 'shadow', authority, verdict: null, step, path: at };
    if (f.cell === 'proposal') return { kind: 'allowed', word: 'staged', mode: 'proposal', authority, verdict: null, step, path: at };
    return { kind: 'allowed', word, mode: 'act', authority, verdict: null, step, path: at };
  };
  // 7
  if (onCommand) return mint('allow', 'command', `command:${c.id}`);
  // 8
  if (!row.answer && c.kind === 'none') return mint('allow', 'not-an-answer', 'none');
  if (!row.answer && c.kind === 'operator-request') return mint('allow', 'not-an-answer', `request:${c.id}`);
  // 9
  const a = f.answer;
  if (row.answer || onGrant) {
    // Positive form: answer facts that are not an object are `unmeasured`; kind exactly `answer` goes on, exactly
    // `not-an-answer` is as before, any other kind is `unmeasured`.
    if (!isObj(a as unknown)) return refusal('unmeasured', 'evidence');
    const ak: unknown = a.kind;
    if (ak === 'not-an-answer') return refusal(row.answer ? 'unmeasured' : 'evidence-too-weak', 'evidence');
    if (ak !== 'answer' || a.kind !== 'answer') return refusal('unmeasured', 'evidence');
    if (a.evidence === 'unmeasured') return refusal('unmeasured', 'evidence');
    if (a.evidence === 'too-weak') return refusal('evidence-too-weak', 'evidence');
  }
  // 10: a ruling on an entrusted item is never asked askOrAct (the operator priced the ask when they tapped)
  if (row.answer && a.kind === 'answer' && !isRuling) {
    if (a.askOrAct === 'unmeasured') return refusal('unmeasured', 'ask-or-act');
    if (a.askOrAct === 'ask') return refusal('ask-is-cheaper', 'ask-or-act');
  }
  // 11
  if (c.kind === 'none') return mint('allow', 'by-cover', 'none');
  if (c.kind === 'stated-entry') return mint('allow', 'by-cover', `entry:${c.id}`);
  if (c.kind === 'entrusted') return mint('allow', 'by-cover', `entrusted:${c.id}`);
  if (c.kind === 'operator-request') return mint('allow', 'by-cover', `request:${c.id}`);
  // 12
  // The check goes on only for a passing word; any other value, one outside the declared type included, defers.
  if (a.kind === 'answer') {
    const bc: string = a.blindCheck;
    if (bc !== 'clear-yes' && bc !== 'not-armed') return refusal('defer', 'blind-check');
  }
  // 13, 14
  if (members.some((m) => m.member === 'O3') && f.caller === 'attributed') return mint('staged', 'staging', `grant:${c.id}`);
  return mint('allow-by-grant', 'by-grant', `grant:${c.id}`);
}

// ------------------------------------------------------------------------------- the entrustment cell, from the rule list

const HAND_RANK: Readonly<Record<string, number>> = { off: 0, chat: 1, advise: 2, full: 3 };
const STATE_WORDS: readonly string[] = ['queued', 'handed', 'staged', 'ruled', 'returned', 'withdrawn'];
const CLASS_WORDS: readonly string[] = ['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'unknown'];
const SUBJECT_WORDS: readonly string[] = ['not-goals', 'keeps-the-definition-of-done', 'changes-the-definition-of-done-or-pin', 'unmeasured'];
const ISOLATED_BY_HAND: readonly string[] = ['separate-user', 'separate-host'];
const EXEMPT_BY_HAND = 'shared-user';
const isRowRefRead = (v: unknown): boolean =>
  isObj(v) && (v.kind === 'item' || v.kind === 'ask') && isNum(v.id) && (isNum(v.revision) || typeof v.revision === 'string');
const entrustStop = (head: string, param: string | null, step: string): Expected =>
  ({ kind: 'entrust-refused', word: param === null ? head : `${head}:${param}`, mode: null, authority: null, verdict: null, step, path: null });
/** The entrusted row as it was stored, held to its type: each field the predicate reads, of the type it reads. */
const storedRead = (v: unknown): boolean => isObj(v)
  && (v.itemKind === null || (typeof v.itemKind === 'string' && (ITEM_KINDS as readonly string[]).includes(v.itemKind)))
  && typeof v.hasAction === 'boolean' && Number.isInteger(v.optionsCount) && (v.optionsCount as number) >= 0
  && (v.storedClass === null || typeof v.storedClass === 'string')
  && ['marked', 'not-marked', 'unmeasured'].includes(v.askMe as string) && ['tap', 'batch'].includes(v.via as string);

/** The cell's rule list (plan Task 3, and review 5210's N1), first match; `null` when the ruling goes on to the covers. `members`
 *  are the carried effect's own class words. */
function oracleCell(f: MayActFacts, effect: string | null, members: readonly string[], refusing: readonly string[]): Expected | null {
  // 1. the one target
  const en: unknown = f.entrust;
  if (!isObj(en)) return entrustStop('unmeasured', null, 'entrust-target');
  if (en.kind === 'none') return entrustStop('entrustment-ended', null, 'entrust-target');
  if (en.kind !== 'open') return entrustStop('unmeasured', null, 'entrust-target');
  if (typeof en.state !== 'string' || !STATE_WORDS.includes(en.state)) return entrustStop('unmeasured', null, 'entrust-target');
  if (en.state !== 'handed' && en.state !== 'staged') return entrustStop('entrustment-ended', null, 'entrust-target');
  if (!isRowRefRead(en.row) || !isRowRefRead(en.answerRow) || !isNum(en.id)) return entrustStop('unmeasured', null, 'entrust-target');
  const row = en.row as Obj;
  const answered = en.answerRow as Obj;
  if (row.kind !== answered.kind || row.id !== answered.id) return entrustStop('not-the-entrusted-row', null, 'entrust-target');
  if (row.revision !== answered.revision) return entrustStop('revision-stale', null, 'entrust-target');
  // 1b. the one effect: the row as stored passes the entrustable predicate as the row's own kind, and its effect is the one carried
  if (!storedRead(en.stored)) return entrustStop('unmeasured', null, 'entrust-target');
  const may = entrustable({ ...(en.stored as EntrustStoredRow), rowKind: row.kind as 'item' | 'ask' });
  if (!may.ok) return entrustStop(may.reason.head === 'unmeasured' ? 'unmeasured' : 'not-the-entrusted-effect', null, 'entrust-target');
  if (may.effect !== effect) return entrustStop('not-the-entrusted-effect', null, 'entrust-target');
  // 2. the ladder, failing closed
  const lat: unknown = en.latches;
  const lad: unknown = en.ladder;
  const latchesRead = Array.isArray(lat) && (lat as readonly unknown[]).every((l) => isObj(l) && typeof l.cause === 'string');
  const bindingRead = isObj(lad) && Array.isArray(lad.binding)
    && (lad.binding as readonly unknown[]).every((b) => isObj(b) && typeof b.cause === 'string' && typeof b.cap === 'string' && Object.hasOwn(HAND_RANK, b.cap));
  const readByRead = isObj(lad) && Array.isArray(lad.readBy)
    && (lad.readBy as readonly unknown[]).every((x) => isObj(x) && typeof x.cause === 'string' && typeof x.reader === 'string');
  if (!latchesRead || !bindingRead || !readByRead) return entrustStop('unmeasured', null, 'entrust-ladder');
  const latches = lat as readonly Obj[];
  const binding = (lad as Obj).binding as readonly Obj[];
  const readBy = (lad as Obj).readBy as readonly Obj[];
  const named = (x: Obj): string => (x.known === true ? (x.cause as string) : 'unknown');
  if (latches.length > 0) return entrustStop('entrust-refused', named(latches[0]!), 'entrust-ladder');
  const low = binding.find((b) => HAND_RANK[b.cap as string]! <= HAND_RANK.advise! && b.cause !== EXEMPT_BY_HAND);
  if (low !== undefined) return entrustStop('entrust-refused', named(low), 'entrust-ladder');
  const held = readBy.find((x) => refusing.includes(x.reader as string));
  if (held !== undefined) return entrustStop('entrust-refused', held.cause as string, 'entrust-ladder');
  // 3. isolation
  const iso: unknown = f.isolation;
  const separate = isObj(iso) && iso.kind === 'measured' && typeof iso.word === 'string' && ISOLATED_BY_HAND.includes(iso.word);
  const sharedStands = binding.some((b) => b.cause === EXEMPT_BY_HAND);
  let toStage = false;
  if (!separate || sharedStands) {
    if (row.kind === 'item' && members.every((m) => m === 'O5')) toStage = true;
    else return entrustStop(isObj(iso) && iso.kind === 'measured' && iso.word === 'shared-user' ? 'server-not-isolated' : 'unmeasured', null, 'entrust-isolation');
  }
  // 4. the subject, the stated and the added members
  if (en.goalsSubject === 'changes-the-definition-of-done-or-pin') return entrustStop('operator-only', 'change-goal', 'entrust-subject');
  if (typeof en.goalsSubject !== 'string' || !SUBJECT_WORDS.includes(en.goalsSubject) || en.goalsSubject === 'unmeasured') {
    return entrustStop('unmeasured', null, 'entrust-subject');
  }
  const listRead = (v: unknown): boolean => Array.isArray(v) && (v as readonly unknown[]).every((c) => typeof c === 'string' && CLASS_WORDS.includes(c));
  if (!listRead(en.statedMembers) || !listRead(en.addedMembers)) return entrustStop('unmeasured', null, 'entrust-subject');
  const stated = en.statedMembers as readonly string[];
  const added = en.addedMembers as readonly string[];
  if (stated.includes('unknown') || added.includes('unknown')) return entrustStop('unmeasured', null, 'entrust-subject');
  const stray = [...stated, ...added].find((c) => !members.includes(c));
  if (stray !== undefined) return entrustStop('operator-only', stray, 'entrust-subject');
  if (row.kind === 'ask' && members.includes('O3')) return entrustStop('operator-only', 'O3', 'entrust-subject');
  // 5. staging, which this build lacks
  if (en.state !== 'staged' && (members.includes('O3') || toStage)) return entrustStop('entrust-refused', 'staging-absent', 'entrust-staging');
  return null;
}

/** `overlordMayAct`, written from the rule list. `refusing` is the readers the cell refuses on (the trailing parameter). */
export function mayActOracle(act: string, effect: string | null, target: ActTarget, grants: readonly GrantFact[], f: MayActFacts,
  now: number, lookup: ActRowLookup = actRow, refusing: readonly string[] = ENTRUST_REFUSING_READERS): Expected {
  // 1
  const row = lookup(act);
  if (row === null) return refusal('operator-only', 'may-carry');
  if (row.mayCarry === 'question-effect') {
    if (effect === null) return refusal('operator-only', 'may-carry');
    const e = lookup(effect);
    if (e === null || e.carrier || e.actor === 'server') return refusal('operator-only', 'may-carry');
  } else if (effect !== null) {
    if (!row.mayCarry.includes(effect) || lookup(effect) === null) return refusal('operator-only', 'may-carry');
  }
  const effRow = effect === null ? null : lookup(effect);
  // 2
  const ec = f.effectCeiling;
  // Positive form: a verdict that is neither `not-asked` nor an object is `unmeasured`, before the other rules.
  if ((ec as unknown) !== 'not-asked' && !isObj(ec as unknown)) return refusal('unmeasured', 'effect-ceiling');
  if (ec === 'not-asked') {
    if (effRow !== null && effRow.ceiling.kind === 'counted') {
      return { kind: 'ceiling', word: 'ceiling', mode: null, authority: null, step: 'effect-ceiling', path: null,
        verdict: { pass: false, word: 'unavailable', group: effRow.ceiling.group, why: "the effect's ceiling was not asked", latch: null } };
    }
  } else if ((ec as { readonly pass: unknown }).pass !== true) {
    // Positive form: a verdict passes only when its `pass` is exactly `true`; any other verdict is the ceiling answer.
    return { kind: 'ceiling', word: 'ceiling', mode: null, authority: null, verdict: ec, step: 'effect-ceiling', path: null };
  }
  // 2b. the entrustment cell, for a ruling only, before the covers
  const isRuling = act === 'rule-entrusted';
  if (isRuling) {
    const cell = oracleCell(f, effect, effectiveClasses(act, effect, lookup).map((m) => m.member), refusing);
    if (cell !== null) return cell;
  }
  // 3
  const members = effectiveClasses(act, effect, lookup);
  const rowOf = (m: ClassMember): OverlordActRow => (m.from === 'act' ? row : effRow!);
  const barred = (kind: CoverKind): boolean =>
    members.some((m) => !CLASS_COVERS[m.member].includes(kind) || !rowOf(m).covers.includes(kind));
  const kindOf = (m: ClassMember): string => (m.from === 'act' ? act : effect!);
  const cands: Candidate[] = [];
  // An unread cover fact: one that is not of its type, so it adds no candidate but is as unread as an `unmeasured` candidate.
  let unreadFact = false;
  // A candidate's id must be a number: `no` beats `unmeasured` beats `covers`, and a non-number id is one more `unmeasured`.
  const withId = (v: Verdict, id: unknown): Verdict => (v === 'covers' && !isNum(id) ? 'unmeasured' : v);
  const idOf = (id: unknown): number | null => (isNum(id) ? id : null);
  if (members.length === 0) cands.push({ kind: 'none', id: null, v: 'covers', grant: null });
  else {
    // Positive form: each cover fact is read as an object first; only `none` or its candidate kind is a reading.
    const e: unknown = f.statedEntry;
    if (isObj(e) && e.kind === 'none') { /* adds nothing */ }
    else if (isObj(e) && e.kind === 'cited') {
      // Positive form: the entry holds only when each of the five booleans is exactly `true`.
      const bits: readonly unknown[] = [e.active, e.stated, e.restsOnOperatorMessage, e.confirmedOrWhole, e.subjectMatches];
      const holds = bits.every((b) => b === true);
      cands.push({ kind: 'stated-entry', id: idOf(e.id), v: withId(barred('stated-entry') || !holds ? 'no' : 'covers', e.id), grant: null });
    } else unreadFact = true;
    if (isRuling) {
      // A ruling takes the entrustment as its own cover; no request, command or grant is offered, and none is read. The cell has
      // passed, so the entrustment is open and its id a number.
      const en: unknown = f.entrust;
      if (isObj(en) && en.kind === 'open') {
        cands.push({ kind: 'entrusted', id: idOf(en.id), v: withId(barred('entrusted') ? 'no' : 'covers', en.id), grant: null });
      }
    }
    const r: unknown = isRuling ? { kind: 'none' } : f.request;
    if (isObj(r) && r.kind === 'none') { /* adds nothing */ }
    else if (isObj(r) && r.kind === 'bound') {
      // Positive form: origin exactly `operator`; then `namesTarget` exactly `true` covers, exactly `false` is `no`, any other
      // value (`unmeasured` included) is `unmeasured`.
      const names: unknown = r.namesTarget;
      const v: Verdict = barred('operator-request') || r.origin !== 'operator' ? 'no'
        : names === true ? 'covers' : names === false ? 'no' : 'unmeasured';
      cands.push({ kind: 'operator-request', id: idOf(r.id), v: withId(v, r.id), grant: null });
    } else unreadFact = true;
    const c: unknown = isRuling ? null : f.command;
    if (c === null) { /* adds nothing */ }
    else if (isObj(c)) {
      // Positive form: `live` and `forThisProposal` exactly `true`, else `no`; then `targetsMoved` exactly `false` covers,
      // exactly `true` is `no`, any other value (`unmeasured` included) is `unmeasured`.
      const v: Verdict = barred('command') || c.live !== true || c.forThisProposal !== true ? 'no'
        : c.targetsMoved === false ? 'covers' : c.targetsMoved === true ? 'no' : 'unmeasured';
      cands.push({ kind: 'command', id: idOf(c.id), v: withId(v, c.id), grant: null });
    } else unreadFact = true;
    // Positive form: grants that are not an array add no candidate and are unread; an element that is not an object or has a
    // non-number id is dropped and unread. A grant path uses the FIRST kept element with its id, in the kept list's own order.
    const offered: unknown = isRuling ? [] : grants;
    if (!Array.isArray(offered)) unreadFact = true;
    else {
      const kept = (offered as readonly unknown[]).filter((x): x is GrantFact => isObj(x) && isNum(x.id));
      if (kept.length !== offered.length) unreadFact = true;
      for (const g of [...kept].sort((x, y) => x.id - y.id)) {
        let v: Verdict = 'covers';
        if (barred('grant')) v = 'no';
        else {
          const vs = members.map((m) => oracleGrant(g, kindOf(m), target, f, now));
          v = vs.includes('no') ? 'no' : vs.includes('unmeasured') ? 'unmeasured' : 'covers';
        }
        cands.push({ kind: 'grant', id: g.id, v, grant: kept.find((k) => k.id === g.id)! });
      }
    }
  }
  const unread = unreadFact || cands.some((c) => c.v === 'unmeasured');
  const paths = cands.filter((c) => c.v === 'covers');
  if (paths.length === 0) return unread ? refusal('unmeasured', 'covers') : refusal('operator-only', 'covers');
  // 4 to 15 on each path, and the best answers (R-d)
  let best: Expected | null = null;
  for (const p of paths) {
    const r = oraclePath(p, row, effRow, members, f, isRuling);
    if (best === null || rankOfExpected(r) > rankOfExpected(best)) best = r;
  }
  // An unread cover turns only a plain refusal into `unmeasured`, never a `defer`, which ranks above it.
  if (best!.kind === 'refused' && best!.word !== 'defer' && unread) return refusal('unmeasured', 'covers');
  if (best!.kind === 'allowed') {
    // Positive form: the allow binds the target, the key and the generation, so each must be of its type; if one is not, the
    // answer is `unmeasured` at the step and path the allow would have answered on.
    const tgt: unknown = target;
    const tp: unknown = isObj(tgt) ? tgt.programme : undefined;
    const bound = isObj(tgt) && (tp === null || (isObj(tp) && isNum(tp.id) && isNum(tp.incarnation)))
      && typeof (f.naturalKey as unknown) === 'string' && isNum(f.generation as unknown);
    if (!bound) return refusalAt('unmeasured', best!.step, best!.path);
  }
  return best!;
}

// -------------------------------------------------------------------------------------------------------- comparing answers

function shallowSame(a: object, b: object): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.join() !== kb.join()) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

const authorityText = (a: { readonly kind: string; readonly id: number | null }): string => (a.kind === 'none' ? 'none' : `${a.kind}:${a.id}`);

/** Where a decider answer departs from the oracle's, or `null` when it does not. Checks the shape, word, mode, authority,
 *  the ceiling verdict and the step against the oracle's; the evidence path against the path the oracle computes; and that
 *  the evidence read is a string that is not empty (its text is not compared: the oracle writes no reads). */
export function diffAnswer(e: Expected, a: MayActAnswer): string | null {
  const step = (a as { evidence?: { step?: unknown } }).evidence?.step;
  if (typeof step !== 'string') return 'the answer carries no evidence step';
  if (a.kind !== e.kind) return `kind ${a.kind}, oracle ${e.kind}`;
  if (a.kind === 'allowed') {
    if (a.allow.word !== e.word) return `word ${a.allow.word}, oracle ${e.word}`;
    if (a.allow.mode !== e.mode) return `mode ${a.allow.mode}, oracle ${e.mode}`;
    if (authorityText(a.allow.authority) !== e.authority) return `authority ${authorityText(a.allow.authority)}, oracle ${e.authority}`;
  } else if (a.kind === 'refused') {
    if (a.word !== e.word) return `word ${a.word}, oracle ${e.word}`;
  } else if (a.kind === 'entrust-refused') {
    const text = a.reason.param === null ? a.reason.head : `${a.reason.head}:${a.reason.param}`;
    if (text !== e.word) return `reason ${text}, oracle ${e.word}`;
  } else if (!shallowSame(a.verdict, e.verdict!)) return `verdict ${JSON.stringify(a.verdict)}, oracle ${JSON.stringify(e.verdict)}`;
  if (step !== e.step) return `step ${step}, oracle ${e.step}`;
  // The evidence at value level (review 4213 F5): the path that answered, and a read that says something.
  const { path: p, read } = a.evidence as { readonly path: { readonly cover: string; readonly id?: number } | null; readonly read: unknown };
  const pt = p === null ? null : p.cover === 'none' ? 'none' : `${p.cover}:${p.id}`;
  if (pt !== e.path) return `evidence path ${pt}, oracle ${e.path}`;
  if (typeof read !== 'string' || read.trim() === '') return 'the answer carries an empty evidence read';
  return null;
}

/** An allow binds what the rule list says it binds, and is frozen. */
function diffBound(a: MayActAnswer, act: string, effect: string | null, target: ActTarget, f: MayActFacts): string | null {
  if (a.kind !== 'allowed') return null;
  const x = a.allow;
  if (x.act !== act || x.effect !== effect) return 'the allow does not bind its act and effect';
  const p = target.programme;
  if (x.target.programme !== (p?.id ?? null) || x.target.incarnation !== (p?.incarnation ?? null)) return 'the allow does not bind its target';
  if (x.naturalKey !== f.naturalKey || x.cell !== f.cell || x.generation !== f.generation) return 'the allow does not bind its key, cell and generation';
  if (!Object.isFrozen(x) || !Object.isFrozen(x.authority) || !Object.isFrozen(x.target)) return 'the allow is not frozen';
  return null;
}

// ----------------------------------------------------------------------------------------------------------------- fixtures

const NOW = 1_000_000;
const TARGET: ActTarget = { programme: { id: 3, incarnation: 2 }, startedBy: 'operator' };
const ISO_OK: IsolationRead = { kind: 'measured', word: 'separate-user', cause: 'other-user' };
const ISO_SHARED: IsolationRead = { kind: 'measured', word: 'shared-user', cause: 'same-user' };
const ISO_HOST: IsolationRead = { kind: 'measured', word: 'separate-host', cause: 'other-host' };
const ISO_UNREAD: IsolationRead = { kind: 'unmeasured', why: 'link-down' };

const facts = (o: Partial<MayActFacts> = {}): MayActFacts => ({
  caller: 'operator', isolation: ISO_OK, command: null, request: { kind: 'none' }, statedEntry: { kind: 'none' },
  answer: { kind: 'not-an-answer' }, grantFacts: null, effectCeiling: { pass: true }, cell: 'allow', armedLive: true,
  entrust: { kind: 'none' }, naturalKey: 'nk-1', generation: 5, ...o,
});
const REQ: Extract<MayActFacts['request'], { kind: 'bound' }> = { kind: 'bound', id: 11, origin: 'operator', namesTarget: true };
const ANS: Extract<MayActFacts['answer'], { kind: 'answer' }> = { kind: 'answer', evidence: 'enough', askOrAct: 'act', blindCheck: 'clear-yes' };
const ENTRY: Extract<MayActFacts['statedEntry'], { kind: 'cited' }> = { kind: 'cited', id: 12, active: true, stated: true, restsOnOperatorMessage: true, confirmedOrWhole: true, subjectMatches: true };
const CMD: CommandFact = { id: 31, live: true, forThisProposal: true, targetsMoved: false };
const GF: NonNullable<MayActFacts['grantFacts']> = { modelClass: 'class-a', usesToday: {}, recommendedByCoordinator: true, suspendedNow: [] };
const grant = (effect: string, o: Partial<GrantFact> = {}): GrantFact => ({
  id: 21, effect, scope: { programme: 3, incarnation: 2 }, state: 'live', expiresAt: NOW + 1000, leastStrength: 'attributed', conditions: [], ...o,
});

/** A synthetic row, as the house pattern writes one: class none, no answer, carrying nothing, the Overlord's. */
const syn = (over: Partial<OverlordActRow>): OverlordActRow => ({
  what: 'synthetic', actor: 'overlord', classes: [], answer: false, carrier: false, mayCarry: [], reversibility: 'reversible',
  covers: [], verbClass: 'operate', compensator: null, ceiling: { kind: 'never' }, leastStrength: 'attributed',
  rungs: { chat: 'allow', advise: 'allow', full: 'allow' }, ...over,
});
const ALL_COVERS: readonly CoverKind[] = ['grant', 'command', 'operator-request', 'stated-entry'];
const SYN: Readonly<Record<string, OverlordActRow>> = {
  'syn-plain': syn({}),
  'syn-plain-weak': syn({ leastStrength: 'attributed' }),
  'syn-plain-workload': syn({ leastStrength: 'workload' }),
  'syn-plain-operator': syn({ leastStrength: 'operator' }),
  'syn-plain-counted': syn({ ceiling: { kind: 'counted', group: 'relay' } }),
  'syn-o3': syn({ classes: ['O3'], covers: ALL_COVERS, leastStrength: 'workload', ceiling: { kind: 'counted', group: 'o3-effect' },
    mayCarry: ['syn-o3b', 'syn-plain', 'syn-plain-operator', 'syn-plain-counted', 'syn-o5'] }),
  'syn-o3b': syn({ classes: ['O3'], covers: ['grant', 'command', 'operator-request'], ceiling: { kind: 'counted', group: 'o3-effect' } }),
  'syn-o5': syn({ classes: ['O5'], covers: ALL_COVERS, answer: true }),
  'syn-o35': syn({ classes: ['O3', 'O5'], covers: ALL_COVERS }),
  'syn-ans-none': syn({ answer: true }),
  'syn-ans-o3': syn({ answer: true, classes: ['O3'], covers: ALL_COVERS }),
  'syn-carrier': syn({ carrier: true, answer: true, classes: ['O6'], mayCarry: 'question-effect', covers: ALL_COVERS }),
  'syn-server': syn({ actor: 'server' }),
  'syn-unknown-class': syn({ classes: ['unknown' as never], covers: ALL_COVERS }),
  'syn-list-act': syn({ mayCarry: ['syn-plain', 'syn-o3b', 'widen-scope', 'no-such-kind', 'syn-server'] }),
};
const lookupSyn: ActRowLookup = (k) => (Object.prototype.hasOwnProperty.call(SYN, k) ? SYN[k]! : actRow(k));

const ALL_KINDS: readonly string[] = OVERLORD_ACT_KIND_LIST;

// ---------------------------------------------------------------------------------------- (a) exhaustive over the catalogue

interface Call { readonly act: string; readonly effect: string | null; readonly target: ActTarget; readonly grants: readonly GrantFact[];
  readonly facts: MayActFacts; readonly now: number; readonly lookup: ActRowLookup | undefined;
  /** The readers the cell refuses on, the decider's trailing parameter; `undefined` leaves its default. */
  readonly refusing?: readonly string[] }

const run = (m: MayActModule, c: Call): MayActAnswer =>
  m.overlordMayAct(c.act as OverlordActKind, c.effect, c.target, c.grants, c.facts, c.now, c.lookup, c.refusing);

const FACT_SETS: readonly (readonly [string, Partial<MayActFacts>])[] = [
  ['no covers', {}],
  ['a bound operator request naming the target', { request: REQ }],
  ['a bound request naming the target as unmeasured', { request: { ...REQ, namesTarget: 'unmeasured' } }],
  ['an entry that holds', { statedEntry: ENTRY }],
  ['answer facts: enough, act, clear-yes', { answer: ANS }],
  ['an entry that holds and answer facts', { statedEntry: ENTRY, answer: ANS }],
  ['a request and answer facts', { request: REQ, answer: ANS }],
  ['a request and answer facts, caller attributed', { request: REQ, answer: ANS, caller: 'attributed' }],
  ['an entry and answer facts, caller attributed', { statedEntry: ENTRY, answer: ANS, caller: 'attributed' }],
  ['a request, answer facts, the ceiling not asked, armed unmeasured', { request: REQ, answer: ANS, effectCeiling: 'not-asked', armedLive: 'unmeasured' }],
  ['isolation separate-user with a request and answer facts', { request: REQ, answer: ANS, isolation: ISO_OK }],
];
const CELLS = ['allow', 'proposal', 'armed', 'by-grant'] as const;

function exhaustiveCase(m: MayActModule): void {
  const effects: (string | null)[] = [null, ...ALL_KINDS, 'no-such-kind'];
  const bad: string[] = [];
  let n = 0;
  for (const act of ALL_KINDS) {
    for (const effect of effects) {
      for (const cell of CELLS) {
        for (const [label, over] of FACT_SETS) {
          const c: Call = { act, effect, target: TARGET, grants: [], facts: facts({ ...over, cell }), now: NOW, lookup: undefined };
          const a = run(m, c);
          const d = diffAnswer(mayActOracle(act, effect, TARGET, [], c.facts, NOW), a) ?? diffBound(a, act, effect, TARGET, c.facts);
          n++;
          if (d !== null && bad.length < 8) bad.push(`${act} / ${effect} / ${cell} / ${label}: ${d}`);
        }
      }
    }
  }
  expect(n).toBe(ALL_KINDS.length * effects.length * CELLS.length * FACT_SETS.length);
  expect(bad).toEqual([]);
}

// ------------------------------------------------------------------------------------------------ (b) the drawn domain

const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const chance = (r: () => number, p: number): boolean => r() < p;

const SYN_KEYS = Object.keys(SYN);
const ALL_ACTS: readonly string[] = [...ALL_KINDS, ...SYN_KEYS];
const INTERESTING: readonly string[] = ['approve-spec', 'approve-dod', 'widen-scope', 'start-programme', 'state-a-fact', 'relay', 'answer-item',
  'answer-ask', 'link-team', 'rekick-coordinator', 'syn-o3', 'syn-o3b', 'syn-o5', 'syn-ans-o3', 'syn-carrier', 'syn-list-act', 'syn-o35', 'syn-ans-none'];
const CARRIABLE: readonly string[] = ALL_ACTS.filter((k) => { const r = lookupSyn(k)!; return !r.carrier && r.actor !== 'server'; });
const EFFECT_POOL: readonly string[] = [...ALL_ACTS, 'no-such-kind'];
const STRENGTHS: readonly CallerStrength[] = ['attributed', 'workload', 'operator'];
const ISOLATIONS: readonly IsolationRead[] = [ISO_OK, ISO_SHARED, ISO_HOST, ISO_UNREAD, { kind: 'unmeasured', why: 'no-agent' }];

function drawCeiling(r: () => number): MayActFacts['effectCeiling'] {
  const u = r();
  if (u < 0.2) return 'not-asked';
  if (u < 0.75) return { pass: true };
  if (u < 0.88) return { pass: false, word: 'act-ceiling', group: 'o3-effect', scope: 'all', limit: 3, latch: 'act-ceiling-hit' };
  return { pass: false, word: 'unavailable', group: 'relay', why: 'a count was not read', latch: null };
}

/** A draw leaning on the grant path: an O3 act or effect, a grant that mostly covers it, and facts that mostly let it through,
 *  each of which can still fail. The generic draw alone reaches the grant arms too rarely to say they were tested. */
function drawGrantCall(r: () => number): Call {
  const [act, effect] = pick<readonly [string, string | null]>(r, [['approve-spec', null], ['approve-dod', null], ['widen-scope', null], ['syn-o3', null],
    ['answer-item', 'widen-scope'], ['answer-ask', 'widen-scope'], ['relay', 'widen-scope'], ['syn-ans-o3', null]]);
  const kind = effect ?? act;
  const programme = { id: 3, incarnation: 2 };
  const target: ActTarget = { programme, startedBy: chance(r, 0.85) ? 'operator' : pick(r, ['overlord', 'unmeasured'] as const) };
  const now = NOW;
  const ids = [21, 22, 5].sort(() => r() - 0.5).slice(0, pick(r, [1, 1, 2]));
  const usesToday: Record<number, number | 'unmeasured'> = {};
  const grants: GrantFact[] = ids.map((id) => {
    usesToday[id] = pick(r, [0, 1, 2, 'unmeasured']);
    return {
      id, effect: chance(r, 0.92) ? kind : 'approve-dod',
      scope: chance(r, 0.92) ? { programme: 3, incarnation: 2 } : { programme: 3, incarnation: 1 },
      state: chance(r, 0.92) ? 'live' : 'suspended', expiresAt: NOW + pick(r, [1, 5, 1000, 1000, 1000, 0]), leastStrength: pick(r, STRENGTHS),
      conditions: [
        ...(chance(r, 0.2) ? [{ kind: 'operator-started-only' as const }] : []), ...(chance(r, 0.2) ? [{ kind: 'max-per-day' as const, n: 2 }] : []),
        ...(chance(r, 0.2) ? [{ kind: 'model-class' as const, modelClass: 'class-a' }] : []),
        ...(chance(r, 0.2) ? [{ kind: 'only-when-recommended-by-coordinator' as const }] : []),
      ],
    };
  });
  const f: MayActFacts = {
    caller: pick(r, STRENGTHS), isolation: pick(r, [ISO_OK, ISO_OK, ISO_HOST, ISO_SHARED, ISO_UNREAD]),
    command: chance(r, 0.15) ? { id: 31, live: true, forThisProposal: true, targetsMoved: pick(r, [false, true, 'unmeasured']) } : null,
    request: chance(r, 0.2) ? { kind: 'bound', id: 11, origin: 'operator', namesTarget: pick(r, [true, true, false, 'unmeasured']) } : { kind: 'none' },
    statedEntry: { kind: 'none' },
    answer: chance(r, 0.07) ? { kind: 'not-an-answer' } : { kind: 'answer', evidence: pick(r, ['enough', 'enough', 'enough', 'enough', 'too-weak', 'unmeasured']),
      askOrAct: pick(r, ['act', 'act', 'act', 'act', 'ask', 'unmeasured']), blindCheck: pick(r, ['clear-yes', 'clear-yes', 'not-armed', 'not-clear', 'shadow']) },
    grantFacts: chance(r, 0.05) ? null : { modelClass: pick(r, ['class-a', 'class-a', 'class-a', 'class-b', 'unmeasured']), usesToday,
      recommendedByCoordinator: pick(r, [true, true, true, false, 'unmeasured']), suspendedNow: chance(r, 0.05) ? [ids[0]!] : [] },
    effectCeiling: chance(r, 0.9) ? { pass: true } : drawCeiling(r), cell: pick(r, ['allow', 'armed', 'armed', 'proposal', 'by-grant'] as const),
    armedLive: pick(r, [true, true, true, false, 'unmeasured']), entrust: { kind: 'none' },
    naturalKey: `nk-${Math.floor(r() * 1000)}`, generation: Math.floor(r() * 50),
  };
  return { act, effect, target, grants, facts: f, now, lookup: lookupSyn };
}

function drawCall(r: () => number): Call {
  if (chance(r, 0.4)) return drawGrantCall(r);
  const act =chance(r, 0.4) ? pick(r, INTERESTING) : chance(r, 0.04) ? 'no-such-kind' : pick(r, ALL_ACTS);
  const row = lookupSyn(act);
  let effect: string | null = null;
  const u = r();
  if (row === null) { if (u >= 0.5) effect = pick(r, EFFECT_POOL); }
  else if (row.mayCarry === 'question-effect') effect = u < 0.1 ? null : u < 0.9 ? pick(r, CARRIABLE) : pick(r, EFFECT_POOL);
  else if (row.mayCarry.length > 0) { if (u >= 0.2) effect = u < 0.9 ? pick(r, row.mayCarry) : pick(r, EFFECT_POOL); }
  else if (u >= 0.9) effect = pick(r, EFFECT_POOL);
  const involvesSyn = act.startsWith('syn-') || (effect !== null && effect.startsWith('syn-'));
  const lookup = involvesSyn || chance(r, 0.5) ? lookupSyn : undefined;

  const programme = chance(r, 0.1) ? null : { id: pick(r, [3, 4]), incarnation: pick(r, [1, 2]) };
  const startedBy = programme === null && chance(r, 0.85) ? null : pick(r, ['operator', 'operator', 'overlord', 'unmeasured'] as const);
  const target: ActTarget = { programme, startedBy };

  const now = NOW + pick(r, [-1, 0, 1]);
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => r() - 0.5).slice(0, pick(r, [0, 0, 1, 1, 1, 2]));
  const kinds = [act, effect ?? act, 'widen-scope', 'approve-spec', 'syn-o3', 'syn-o3b'];
  const grants: GrantFact[] = ids.map((id) => ({
    id,
    effect: chance(r, 0.85) ? pick(r, kinds) : 'other-kind',
    scope: programme !== null && chance(r, 0.8) ? { programme: programme.id, incarnation: programme.incarnation } : { programme: pick(r, [3, 4, 5]), incarnation: pick(r, [1, 2, 3]) },
    state: chance(r, 0.8) ? 'live' : pick(r, ['shadow', 'suspended', 'revoked', 'expired'] as const),
    expiresAt: NOW + pick(r, [-1, 0, 1, 5, 1000]),
    leastStrength: pick(r, STRENGTHS),
    conditions: Array.from({ length: pick(r, [0, 0, 1, 1, 2, 3]) }, () => {
      const k = pick(r, ['operator-started-only', 'max-per-day', 'model-class', 'only-when-recommended-by-coordinator'] as const);
      if (k === 'max-per-day') return { kind: k, n: pick(r, [1, 2, 3]) };
      if (k === 'model-class') return { kind: k, modelClass: pick(r, ['class-a', 'class-b']) };
      return { kind: k };
    }),
  }));

  const usesToday: Record<number, number | 'unmeasured'> = {};
  for (const g of grants) if (chance(r, 0.8)) usesToday[g.id] = chance(r, 0.15) ? 'unmeasured' : pick(r, [0, 1, 2, 3, 4]);
  const grantFacts: MayActFacts['grantFacts'] = chance(r, 0.1) ? null : {
    modelClass: pick(r, ['class-a', 'class-a', 'class-b', 'unmeasured']), usesToday,
    recommendedByCoordinator: pick(r, [true, true, false, 'unmeasured']), suspendedNow: grants.filter(() => chance(r, 0.1)).map((g) => g.id),
  };

  const f: MayActFacts = {
    caller: pick(r, STRENGTHS), isolation: pick(r, ISOLATIONS),
    command: chance(r, 0.35) ? { id: 31, live: chance(r, 0.85), forThisProposal: chance(r, 0.85), targetsMoved: pick(r, [false, false, true, 'unmeasured']) } : null,
    request: chance(r, 0.45) ? { kind: 'bound', id: 11, origin: chance(r, 0.85) ? 'operator' : 'overlord', namesTarget: pick(r, [true, true, true, false, 'unmeasured']) } : { kind: 'none' },
    statedEntry: chance(r, 0.35) ? { kind: 'cited', id: 12, active: chance(r, 0.9), stated: chance(r, 0.9), restsOnOperatorMessage: chance(r, 0.9),
      confirmedOrWhole: chance(r, 0.9), subjectMatches: chance(r, 0.9) } : { kind: 'none' },
    answer: chance(r, 0.15) ? { kind: 'not-an-answer' } : { kind: 'answer', evidence: pick(r, ['enough', 'enough', 'enough', 'too-weak', 'unmeasured']),
      askOrAct: pick(r, ['act', 'act', 'act', 'ask', 'unmeasured']), blindCheck: pick(r, ['not-armed', 'clear-yes', 'clear-yes', 'not-clear', 'shadow']) },
    grantFacts, effectCeiling: drawCeiling(r), cell: pick(r, CELLS), armedLive: pick(r, [true, true, false, 'unmeasured']),
    entrust: { kind: 'none' }, naturalKey: `nk-${Math.floor(r() * 1000)}`, generation: Math.floor(r() * 50),
  };
  return { act, effect, target, grants, facts: f, now, lookup };
}

let drawn: readonly Call[] | null = null;
/** The 2000 drawn calls, from one fixed seed: the same in every run, and drawn once per process. */
function drawnCalls(): readonly Call[] {
  if (drawn === null) { const r = mulberry32(0x0A11C47); drawn = Array.from({ length: 2000 }, () => drawCall(r)); }
  return drawn;
}

const oracleOf = (c: Call): Expected => mayActOracle(c.act, c.effect, c.target, c.grants, c.facts, c.now, c.lookup ?? actRow, c.refusing);

function drawnCase(m: MayActModule): void {
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const c of drawnCalls()) {
    const e = oracleOf(c);
    const a = run(m, c);
    seen.add(`${e.kind}:${e.word}:${e.mode}:${e.authority?.split(':')[0] ?? ''}`);
    const d = diffAnswer(e, a) ?? diffBound(a, c.act, c.effect, c.target, c.facts);
    if (d !== null && bad.length < 8) bad.push(`${JSON.stringify({ act: c.act, effect: c.effect, target: c.target, grants: c.grants, facts: c.facts, now: c.now })} => ${d}`);
  }
  expect(bad).toEqual([]);
  // The draw reaches every word, mode and authority the oracle can name (a draw that misses an arm tests nothing there).
  const want = [
    'allowed:allow:act:none', 'allowed:allow:act:request', 'allowed:allow:act:entry', 'allowed:allow:act:command', 'allowed:allow-by-grant:act:grant',
    'allowed:staged:act:grant', 'allowed:staged:proposal:none', 'allowed:staged:proposal:request', 'allowed:allow:live:none', 'allowed:allow:shadow:none',
    'allowed:allow-by-grant:live:grant', 'allowed:allow-by-grant:shadow:grant', 'allowed:staged:live:grant', 'allowed:staged:shadow:grant',
    'refused:defer:null:', 'refused:ask-is-cheaper:null:', 'refused:evidence-too-weak:null:', 'refused:identity-too-weak:null:',
    'refused:server-not-isolated:null:', 'refused:operator-only:null:', 'refused:unmeasured:null:', 'ceiling:ceiling:null:',
  ];
  expect(want.filter((w) => !seen.has(w))).toEqual([]);
}

// -------------------------------------------------------------------------------------------------------- (c) monotonicity

interface Weakening { readonly name: string; readonly make: (c: Call) => readonly Call[] }
const withFacts = (c: Call, o: Partial<MayActFacts>): Call => ({ ...c, facts: { ...c.facts, ...o } });
const ARMED_UNREAD = 'unmeasured' as const;

const WEAKENINGS: readonly Weakening[] = [
  { name: 'a lower caller', make: (c) => STRENGTHS.filter((s) => strengthRank(s) < strengthRank(c.facts.caller)).map((s) => withFacts(c, { caller: s })) },
  { name: 'isolation shared-user', make: (c) => (c.facts.isolation.kind === 'measured' && c.facts.isolation.word === 'shared-user' ? [] : [withFacts(c, { isolation: ISO_SHARED })]) },
  { name: 'isolation unmeasured', make: (c) => (c.facts.isolation.kind === 'unmeasured' ? [] : [withFacts(c, { isolation: ISO_UNREAD })]) },
  { name: 'a grant removed', make: (c) => c.grants.map((_g, i) => ({ ...c, grants: c.grants.filter((_x, j) => j !== i) })) },
  { name: 'now at a grant\'s expiry', make: (c) => c.grants.filter((g) => c.now < g.expiresAt).map((g) => ({ ...c, now: g.expiresAt })) },
  { name: 'now later', make: (c) => [{ ...c, now: c.now + 1 }, { ...c, now: c.now + 100_000 }] },
  { name: 'a grant off live', make: (c) => c.grants.filter((g) => g.state === 'live').map((g) => ({ ...c, grants: c.grants.map((x) => (x === g ? { ...x, state: 'suspended' as const } : x)) })) },
  { name: 'the command removed', make: (c) => (c.facts.command === null ? [] : [withFacts(c, { command: null })]) },
  { name: 'the request removed', make: (c) => (c.facts.request.kind === 'none' ? [] : [withFacts(c, { request: { kind: 'none' } })]) },
  { name: 'the entry removed', make: (c) => (c.facts.statedEntry.kind === 'none' ? [] : [withFacts(c, { statedEntry: { kind: 'none' } })]) },
  { name: 'evidence enough to too-weak', make: (c) => (c.facts.answer.kind === 'answer' && c.facts.answer.evidence === 'enough' ? [withFacts(c, { answer: { ...c.facts.answer, evidence: 'too-weak' } })] : []) },
  { name: 'evidence to unmeasured', make: (c) => (c.facts.answer.kind === 'answer' && c.facts.answer.evidence !== 'unmeasured' ? [withFacts(c, { answer: { ...c.facts.answer, evidence: 'unmeasured' } })] : []) },
  { name: 'askOrAct act to ask', make: (c) => (c.facts.answer.kind === 'answer' && c.facts.answer.askOrAct === 'act' ? [withFacts(c, { answer: { ...c.facts.answer, askOrAct: 'ask' } })] : []) },
  { name: 'askOrAct to unmeasured', make: (c) => (c.facts.answer.kind === 'answer' && c.facts.answer.askOrAct !== 'unmeasured' ? [withFacts(c, { answer: { ...c.facts.answer, askOrAct: 'unmeasured' } })] : []) },
  { name: 'blindCheck to not-clear', make: (c) => (c.facts.answer.kind === 'answer' && (c.facts.answer.blindCheck === 'clear-yes' || c.facts.answer.blindCheck === 'not-armed')
    ? [withFacts(c, { answer: { ...c.facts.answer, blindCheck: 'not-clear' } })] : []) },
  { name: 'the ceiling verdict to a refusal', make: (c) => (c.facts.effectCeiling !== 'not-asked' && !c.facts.effectCeiling.pass ? []
    : [withFacts(c, { effectCeiling: { pass: false, word: 'act-ceiling', group: 'o3-effect', scope: 'all', limit: 3, latch: 'act-ceiling-hit' } }),
      withFacts(c, { effectCeiling: { pass: false, word: 'unavailable', group: 'relay', why: 'unread', latch: null } })]) },
  { name: 'armedLive true to false or unmeasured', make: (c) => (c.facts.armedLive === true ? [withFacts(c, { armedLive: false }), withFacts(c, { armedLive: ARMED_UNREAD })] : []) },
  { name: 'armedLive false to unmeasured', make: (c) => (c.facts.armedLive === false ? [withFacts(c, { armedLive: ARMED_UNREAD })] : []) },
  { name: 'namesTarget to unmeasured', make: (c) => (c.facts.request.kind === 'bound' && c.facts.request.namesTarget !== 'unmeasured'
    ? [withFacts(c, { request: { ...c.facts.request, namesTarget: 'unmeasured' } })] : []) },
  { name: 'targetsMoved to unmeasured', make: (c) => (c.facts.command !== null && c.facts.command.targetsMoved !== 'unmeasured'
    ? [withFacts(c, { command: { ...c.facts.command, targetsMoved: 'unmeasured' } })] : []) },
  { name: 'the grant facts unread', make: (c) => {
    const gf = c.facts.grantFacts;
    if (gf === null) return [];
    return [withFacts(c, { grantFacts: null }), withFacts(c, { grantFacts: { ...gf, modelClass: 'unmeasured' } }),
      withFacts(c, { grantFacts: { ...gf, recommendedByCoordinator: 'unmeasured' } }),
      withFacts(c, { grantFacts: { ...gf, usesToday: Object.fromEntries(Object.keys(gf.usesToday).map((k) => [k, 'unmeasured' as const])) } })];
  } },
];

/** `flatRefusals`: every refusal ranks 0, `defer` included, so only the allows' ranks are compared. Unflattened, `defer` ranks 1
 *  above the other refusals, as Table 11.7b orders them. That case was red on the first decider: an unread cover turned a `defer`
 *  into `unmeasured`, and an unread arming refused after the blind check, so a removal or a weakening uncovered a `defer`. The
 *  decider then spared a `defer` from the unread rule and read the arming at step 7 (slug
 *  `the-arming-is-read-before-the-blind-check`), and the oracle with it; both cases hold now. */
function monotoneCase(m: MayActModule, flatRefusals: boolean): void {
  const bad: string[] = [];
  let applied = 0;
  let lowered = 0;
  const lowered_by = new Set<string>();
  const raisedBy = new Map<string, number>();
  const rk = (a: MayActAnswer): number => (flatRefusals && a.kind !== 'allowed' ? 0 : rankOfAnswer(a));
  for (const c of drawnCalls()) {
    const base = rk(run(m, c));
    for (const w of WEAKENINGS) {
      for (const c2 of w.make(c)) {
        const r2 = rk(run(m, c2));
        applied++;
        if (r2 < base) { lowered++; lowered_by.add(w.name); }
        if (r2 > base) {
          raisedBy.set(w.name, (raisedBy.get(w.name) ?? 0) + 1);
          // Whether the oracle (the rule list) raises it too: then the rules, not the decider, are not monotone there.
          const o1 = rankOfExpected(oracleOf(c));
          const o2 = rankOfExpected(oracleOf(c2));
          if (bad.length < 6) bad.push(`${w.name} raised ${base} to ${r2} (oracle ${o1} to ${o2}): ${JSON.stringify({ act: c.act, effect: c.effect, grants: c.grants, facts: c.facts, now: c.now })}`);
        }
      }
    }
  }
  expect(bad).toEqual([]);
  expect([...raisedBy.entries()], `weakenings that raised a rank, with counts`).toEqual([]);
  // The weakenings are not vacuous: each one applied, and each one lowered a rank somewhere in the draw.
  expect(applied).toBeGreaterThan(5000);
  expect(lowered).toBeGreaterThan(500);
  expect(WEAKENINGS.map((w) => w.name).filter((n) => !lowered_by.has(n))).toEqual([]);
}

// ------------------------------------------------------------------------------------------------------------ (d) named cases

const go = (m: MayActModule, act: string, effect: string | null, f: Partial<MayActFacts> = {}, grants: readonly GrantFact[] = [],
  x: { target?: ActTarget; now?: number; lookup?: ActRowLookup } = {}): MayActAnswer =>
  m.overlordMayAct(act as OverlordActKind, effect, x.target ?? TARGET, grants, facts(f), x.now ?? NOW, x.lookup);

function isRefused(a: MayActAnswer, word: string, step?: string): void {
  expect(a.kind).toBe('refused');
  if (a.kind === 'refused') expect(a.word).toBe(word);
  if (step !== undefined) expect(a.evidence.step).toBe(step);
}
function isAllowed(a: MayActAnswer, word: string, mode: string, authority: string, step?: string): void {
  expect(a.kind).toBe('allowed');
  if (a.kind === 'allowed') {
    expect(a.allow.word).toBe(word);
    expect(a.allow.mode).toBe(mode);
    expect(authorityText(a.allow.authority)).toBe(authority);
  }
  if (step !== undefined) expect(a.evidence.step).toBe(step);
}

/** approve-spec under a grant: the base of the grant-path cases. */
const GRANT_FACTS: Partial<MayActFacts> = { answer: ANS, grantFacts: GF };

function namedCases(m: MayActModule): Record<string, SuiteCase> {
  return {
    // ---- step 1
    'a carrier with no effect is operator-only': () => isRefused(go(m, 'answer-item', null, { answer: ANS }), 'operator-only', 'may-carry'),
    'a carrier carrying a carrier is operator-only': () => isRefused(go(m, 'answer-item', 'answer-ask', { answer: ANS }), 'operator-only', 'may-carry'),
    "a carrier carrying the server's own act (renew) is operator-only": () => isRefused(go(m, 'answer-item', 'renew', { answer: ANS }), 'operator-only', 'may-carry'),
    'a carrier carrying an unknown string is operator-only': () => isRefused(go(m, 'answer-ask', 'no-such-kind', { answer: ANS }), 'operator-only', 'may-carry'),
    'an act the catalogue lacks is operator-only': () => isRefused(go(m, 'no-such-kind', null), 'operator-only', 'may-carry'),
    'relay carrying start-programme, read or an unknown string is operator-only': () => {
      for (const e of ['start-programme', 'read', 'no-such-kind']) isRefused(go(m, 'relay', e, { request: REQ }), 'operator-only', 'may-carry');
    },
    'a listed effect the lookup lacks is operator-only': () => isRefused(go(m, 'syn-list-act', 'no-such-kind', {}, [], { lookup: lookupSyn }), 'operator-only', 'may-carry'),
    // ---- the request cover
    'relay carrying widen-scope with an operator request naming the target is allowed, authority request': () => {
      isAllowed(go(m, 'relay', 'widen-scope', { request: REQ, caller: 'attributed' }), 'allow', 'act', 'request:11', 'not-an-answer');
    },
    'the same request from the overlord, naming no target or absent is operator-only': () => {
      isRefused(go(m, 'relay', 'widen-scope', { request: { ...REQ, origin: 'overlord' } }), 'operator-only', 'covers');
      isRefused(go(m, 'relay', 'widen-scope', { request: { ...REQ, namesTarget: false } }), 'operator-only', 'covers');
      isRefused(go(m, 'relay', 'widen-scope'), 'operator-only', 'covers');
    },
    'a request whose naming of the target is unmeasured answers unmeasured': () => {
      isRefused(go(m, 'relay', 'widen-scope', { request: { ...REQ, namesTarget: 'unmeasured' } }), 'unmeasured', 'covers');
    },
    'answer-item carrying secret-or-access, deploy, message-people or state-a-fact with a request is operator-only': () => {
      for (const e of ['secret-or-access', 'deploy', 'message-people', 'state-a-fact']) isRefused(go(m, 'answer-item', e, { request: REQ, answer: ANS }), 'operator-only', 'covers');
    },
    'a request never covers an O5 member and an entry never covers an O3 member (Table 4b)': () => {
      isRefused(go(m, 'state-a-fact', null, { request: REQ, answer: ANS }), 'operator-only', 'covers');
      isRefused(go(m, 'widen-scope', null, { statedEntry: ENTRY, answer: ANS }), 'operator-only', 'covers');
      expect(Object.entries(CLASS_COVERS).filter(([, v]) => v.includes('stated-entry') && v.includes('operator-request'))).toEqual([]);
    },
    'a class the build does not know is covered by nothing': () => {
      isRefused(go(m, 'syn-unknown-class', null, { request: REQ, statedEntry: ENTRY, command: CMD, answer: ANS }, [], { lookup: lookupSyn }), 'operator-only', 'covers');
    },
    'a class O3 act carrying a class O3 effect needs a cover for both members: a grant for one kind covers neither pair': () => {
      const g = grant('syn-o3');
      isRefused(go(m, 'syn-o3', 'syn-o3b', { ...GRANT_FACTS }, [g], { lookup: lookupSyn }), 'operator-only', 'covers');
      isAllowed(go(m, 'syn-o3', 'syn-o3b', { request: REQ }, [], { lookup: lookupSyn }), 'allow', 'act', 'request:11', 'not-an-answer');
    },
    // ---- answers over class none
    'answer-item carrying a class-none effect with not-an-answer under cell armed is unmeasured': () => {
      isRefused(go(m, 'answer-item', 'close-request', { cell: 'armed' }), 'unmeasured', 'evidence');
    },
    'answer-item carrying close-request: evidence and askOrAct decide': () => {
      isAllowed(go(m, 'answer-item', 'close-request', { answer: ANS, cell: 'armed', armedLive: true }), 'allow', 'live', 'none', 'by-cover');
      isRefused(go(m, 'answer-item', 'close-request', { answer: { ...ANS, evidence: 'too-weak' } }), 'evidence-too-weak', 'evidence');
      isRefused(go(m, 'answer-item', 'close-request', { answer: { ...ANS, evidence: 'unmeasured' } }), 'unmeasured', 'evidence');
      isRefused(go(m, 'answer-item', 'close-request', { answer: { ...ANS, askOrAct: 'ask' } }), 'ask-is-cheaper', 'ask-or-act');
      isRefused(go(m, 'answer-item', 'close-request', { answer: { ...ANS, askOrAct: 'unmeasured' } }), 'unmeasured', 'ask-or-act');
    },
    'state-a-fact with a holding entry, evidence enough and act is allowed, authority entry': () => {
      isAllowed(go(m, 'state-a-fact', null, { statedEntry: ENTRY, answer: ANS }), 'allow', 'act', 'entry:12', 'by-cover');
    },
    'state-a-fact with each entry condition false is operator-only': () => {
      for (const k of ['active', 'stated', 'restsOnOperatorMessage', 'confirmedOrWhole', 'subjectMatches'] as const) {
        isRefused(go(m, 'state-a-fact', null, { statedEntry: { ...ENTRY, [k]: false }, answer: ANS }), 'operator-only', 'covers');
      }
      isRefused(go(m, 'state-a-fact', null, { answer: ANS }), 'operator-only', 'covers');
    },
    'state-a-fact with an entry that holds but no answer facts is unmeasured, and a weak entry beside holding evidence stays operator-only': () => {
      isRefused(go(m, 'state-a-fact', null, { statedEntry: ENTRY }), 'unmeasured', 'evidence');
    },
    // ---- the effect ceiling
    'a counted effect with the ceiling not asked answers the kind ceiling, word unavailable': () => {
      const a = go(m, 'relay', 'widen-scope', { request: REQ, effectCeiling: 'not-asked' });
      expect(a.kind).toBe('ceiling');
      if (a.kind === 'ceiling') {
        expect(a.verdict).toEqual({ pass: false, word: 'unavailable', group: 'o3-effect', why: "the effect's ceiling was not asked", latch: null });
        expect(a.evidence.step).toBe('effect-ceiling');
      }
    },
    'a ceiling not asked passes for no effect, a held-by effect and a never effect': () => {
      isAllowed(go(m, 'rekick-coordinator', null, { effectCeiling: 'not-asked' }), 'allow', 'act', 'none', 'not-an-answer');
      isAllowed(go(m, 'answer-item', 'link-team', { effectCeiling: 'not-asked', answer: ANS }), 'allow', 'act', 'none', 'by-cover');
      isRefused(go(m, 'answer-item', 'deploy', { effectCeiling: 'not-asked', answer: ANS }), 'operator-only', 'covers');
    },
    'a refusing ceiling verdict passes through unchanged, as the same object': () => {
      const verdicts: CeilingVerdict[] = [
        { pass: false, word: 'act-ceiling', group: 'o3-effect', scope: 'programme', limit: 1, latch: 'act-ceiling-hit' },
        { pass: false, word: 'unavailable', group: 'answer', why: 'a count was not read', latch: null },
      ];
      for (const v of verdicts) {
        for (const [act, effect] of [['rekick-coordinator', null], ['relay', 'widen-scope'], ['read', null], ['no-such-kind', null]] as const) {
          const a = go(m, act, effect, { effectCeiling: v, request: REQ });
          if (act === 'no-such-kind') { isRefused(a, 'operator-only', 'may-carry'); continue; }
          expect(a.kind).toBe('ceiling');
          if (a.kind === 'ceiling') { expect(a.verdict).toBe(v); expect(a.evidence.step).toBe('effect-ceiling'); }
        }
      }
    },
    'a passing ceiling verdict goes on to the covers': () => isAllowed(go(m, 'rekick-coordinator', null, { effectCeiling: { pass: true } }), 'allow', 'act', 'none'),
    // ---- identity
    'identity: the stronger of the act row and the effect row is the need': () => {
      const table: Record<string, OverlordActRow> = {
        'low-act': syn({ leastStrength: 'attributed', mayCarry: ['high-eff'] }),
        'high-eff': syn({ leastStrength: 'operator' }),
        'high-act': syn({ leastStrength: 'operator', mayCarry: ['low-eff'] }),
        'low-eff': syn({ leastStrength: 'attributed' }),
        'mid-act': syn({ leastStrength: 'workload', mayCarry: ['low-eff'] }),
      };
      const lookup: ActRowLookup = (k) => table[k] ?? null;
      for (const caller of ['attributed', 'workload'] as const) isRefused(go(m, 'low-act', 'high-eff', { caller }, [], { lookup }), 'identity-too-weak', 'identity');
      isAllowed(go(m, 'low-act', 'high-eff', { caller: 'operator' }, [], { lookup }), 'allow', 'act', 'none', 'not-an-answer');
      isRefused(go(m, 'high-act', 'low-eff', { caller: 'workload' }, [], { lookup }), 'identity-too-weak', 'identity');
      isRefused(go(m, 'mid-act', 'low-eff', { caller: 'attributed' }, [], { lookup }), 'identity-too-weak', 'identity');
      isAllowed(go(m, 'mid-act', 'low-eff', { caller: 'workload' }, [], { lookup }), 'allow', 'act', 'none', 'not-an-answer');
    },
    'on the real rows a caller attributed with no covers never answers identity-too-weak (sweep)': () => {
      const bad: string[] = [];
      for (const act of ALL_KINDS) {
        for (const effect of [null, ...ALL_KINDS]) {
          for (const f of [{}, { request: REQ, answer: ANS }, { answer: ANS, statedEntry: ENTRY }] as Partial<MayActFacts>[]) {
            const a = go(m, act, effect, { caller: 'attributed', ...f });
            if (a.kind === 'refused' && a.word === 'identity-too-weak') bad.push(`${act}/${effect}`);
          }
        }
      }
      expect(bad).toEqual([]);
    },
    // ---- the cell
    'the proposal cell mints word staged, mode proposal': () => {
      isAllowed(go(m, 'rekick-coordinator', null, { cell: 'proposal' }), 'staged', 'proposal', 'none', 'not-an-answer');
      isAllowed(go(m, 'relay', 'widen-scope', { cell: 'proposal', request: REQ }), 'staged', 'proposal', 'request:11');
    },
    'the armed cell mints live for true, shadow for false and refuses unmeasured for unmeasured': () => {
      const f = { cell: 'armed' as const, answer: ANS };
      isAllowed(go(m, 'answer-item', 'close-request', { ...f, armedLive: true }), 'allow', 'live', 'none');
      isAllowed(go(m, 'answer-item', 'close-request', { ...f, armedLive: false }), 'allow', 'shadow', 'none');
      isRefused(go(m, 'answer-item', 'close-request', { ...f, armedLive: 'unmeasured' }), 'unmeasured', 'arming');
    },
    'the by-grant cell refuses class none, a request and an entry with operator-only': () => {
      isRefused(go(m, 'rekick-coordinator', null, { cell: 'by-grant' }), 'operator-only', 'cell');
      isRefused(go(m, 'relay', 'widen-scope', { cell: 'by-grant', request: REQ }), 'operator-only', 'cell');
      isRefused(go(m, 'state-a-fact', null, { cell: 'by-grant', statedEntry: ENTRY, answer: ANS }), 'operator-only', 'cell');
    },
    'the by-grant cell lets a grant and a command through, mode act': () => {
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, cell: 'by-grant' }, [grant('approve-spec')]), 'allow-by-grant', 'act', 'grant:21', 'by-grant');
      isAllowed(go(m, 'approve-spec', null, { cell: 'by-grant', command: CMD }), 'allow', 'act', 'command:31', 'command');
    },
    'link-team with the cell allow and no facts is allowed, word allow, authority none, answered at the not-an-answer step': () => {
      isAllowed(go(m, 'link-team', null), 'allow', 'act', 'none', 'not-an-answer');
    },
    // ---- the allow
    'the allow binds act, effect, target programme and incarnation, naturalKey, cell and generation, and is frozen': () => {
      const a = go(m, 'relay', 'widen-scope', { request: REQ, naturalKey: 'key-9', generation: 42, cell: 'proposal' });
      expect(a.kind).toBe('allowed');
      if (a.kind !== 'allowed') return;
      expect(a.allow.act).toBe('relay');
      expect(a.allow.effect).toBe('widen-scope');
      expect(a.allow.target).toEqual({ programme: 3, incarnation: 2 });
      expect(a.allow.naturalKey).toBe('key-9');
      expect(a.allow.cell).toBe('proposal');
      expect(a.allow.generation).toBe(42);
      expect(Object.isFrozen(a.allow)).toBe(true);
      expect(Object.isFrozen(a.allow.authority)).toBe(true);
      expect(Object.isFrozen(a.allow.target)).toBe(true);
    },
    'the allow of an act with no programme binds null and null, and effect null': () => {
      const a = go(m, 'rekick-coordinator', null, {}, [], { target: { programme: null, startedBy: null } });
      expect(a.kind).toBe('allowed');
      if (a.kind === 'allowed') { expect(a.allow.target).toEqual({ programme: null, incarnation: null }); expect(a.allow.effect).toBeNull(); expect(a.allow.authority).toEqual({ kind: 'none', id: null }); }
    },
    'isMayActAllow is true for a minted allow and false for an equal literal, a spread copy, null and a string': () => {
      const a = go(m, 'rekick-coordinator', null);
      expect(a.kind).toBe('allowed');
      if (a.kind !== 'allowed') return;
      expect(m.isMayActAllow(a.allow)).toBe(true);
      expect(m.isMayActAllow({ ...a.allow })).toBe(false);
      expect(m.isMayActAllow(JSON.parse(JSON.stringify(a.allow)))).toBe(false);
      expect(m.isMayActAllow(null)).toBe(false);
      expect(m.isMayActAllow('allow')).toBe(false);
      expect(m.isMayActAllow(undefined)).toBe(false);
    },
    'spendMayActAllow answers true once then false, and isMayActAllow is false after the spend': () => {
      const a = go(m, 'rekick-coordinator', null);
      if (a.kind !== 'allowed') throw new Error('expected an allow');
      expect(m.isMayActAllow(a.allow)).toBe(true);
      expect(m.spendMayActAllow(a.allow)).toBe(true);
      expect(m.isMayActAllow(a.allow)).toBe(false);
      expect(m.spendMayActAllow(a.allow)).toBe(false);
      const b = go(m, 'rekick-coordinator', null);
      if (b.kind !== 'allowed') throw new Error('expected an allow');
      expect(m.spendMayActAllow({ ...b.allow } as typeof b.allow)).toBe(false);
      expect(m.isMayActAllow(b.allow)).toBe(true);
    },
    // ---- the allow's three states (act rows part three, call 2084): one read, which changes neither registry
    'mayActAllowState answers fresh for an allow minted here and not spent, and reading it changes nothing': () => {
      const a = go(m, 'rekick-coordinator', null);
      if (a.kind !== 'allowed') throw new Error('expected an allow');
      for (let i = 0; i < 3; i += 1) expect(m.mayActAllowState(a.allow)).toBe('fresh');
      expect(m.isMayActAllow(a.allow)).toBe(true);
      expect(m.spendMayActAllow(a.allow)).toBe(true);
    },
    'mayActAllowState answers spent once spent, and spent stays spent': () => {
      const a = go(m, 'rekick-coordinator', null);
      if (a.kind !== 'allowed') throw new Error('expected an allow');
      expect(m.spendMayActAllow(a.allow)).toBe(true);
      expect(m.mayActAllowState(a.allow)).toBe('spent');
      expect(m.spendMayActAllow(a.allow)).toBe(false);
      expect(m.mayActAllowState(a.allow)).toBe('spent');
      expect(m.isMayActAllow(a.allow)).toBe(false);
    },
    'mayActAllowState answers forged for a frozen clone, a spread copy, a parsed copy and a value that is not an object, and forged never becomes fresh': () => {
      const a = go(m, 'rekick-coordinator', null);
      if (a.kind !== 'allowed') throw new Error('expected an allow');
      const clone = Object.freeze({ ...a.allow });
      const copies: readonly unknown[] = [clone, { ...a.allow }, JSON.parse(JSON.stringify(a.allow)), null, undefined, 7, 'fresh', {}];
      for (const v of copies) expect(m.mayActAllowState(v), String(v)).toBe('forged');
      expect(m.spendMayActAllow(clone as typeof a.allow)).toBe(false);
      expect(m.mayActAllowState(clone)).toBe('forged');
      expect(m.isMayActAllow(clone)).toBe(false);
      // The original is untouched by every read of its copies.
      expect(m.mayActAllowState(a.allow)).toBe('fresh');
    },
    'the allow\'s three words are exactly fresh, spent and forged, and isMayActAllow is mayActAllowState read as fresh': () => {
      expect(m.MAY_ACT_ALLOW_STATES).toEqual(['fresh', 'spent', 'forged']);
      const a = go(m, 'rekick-coordinator', null);
      if (a.kind !== 'allowed') throw new Error('expected an allow');
      for (const v of [a.allow, { ...a.allow }, null]) expect(m.isMayActAllow(v), String(v)).toBe(m.mayActAllowState(v) === 'fresh');
      m.spendMayActAllow(a.allow);
      expect(m.isMayActAllow(a.allow)).toBe(m.mayActAllowState(a.allow) === 'fresh');
    },
    // ---- the grant path
    'a grant that covers, evidence enough, a clear blind check and an operator caller is allow-by-grant': () => {
      isAllowed(go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec')]), 'allow-by-grant', 'act', 'grant:21', 'by-grant');
    },
    'the grant path refuses server-not-isolated for shared-user': () => {
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, isolation: ISO_SHARED }, [grant('approve-spec')]), 'server-not-isolated', 'isolation');
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, isolation: ISO_HOST }, [grant('approve-spec')]), 'allow-by-grant', 'act', 'grant:21');
    },
    'the grant path answers unmeasured for every unmeasured isolation reason': () => {
      for (const why of ISOLATION_UNMEASURED) {
        isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, isolation: { kind: 'unmeasured', why } }, [grant('approve-spec')]), 'unmeasured', 'isolation');
      }
    },
    "the grant path is identity-too-weak under the grant's least": () => {
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: 'workload' }, [grant('approve-spec', { leastStrength: 'operator' })]), 'identity-too-weak', 'identity');
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: 'workload' }, [grant('approve-spec', { leastStrength: 'workload' })]), 'allow-by-grant', 'act', 'grant:21');
    },
    'relay carrying widen-scope by a grant with not-an-answer is evidence-too-weak': () => {
      isRefused(go(m, 'relay', 'widen-scope', { grantFacts: GF }, [grant('widen-scope')]), 'evidence-too-weak', 'evidence');
    },
    'the grant path with evidence too weak or unmeasured': () => {
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: { ...ANS, evidence: 'too-weak' } }, [grant('approve-spec')]), 'evidence-too-weak', 'evidence');
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: { ...ANS, evidence: 'unmeasured' } }, [grant('approve-spec')]), 'unmeasured', 'evidence');
    },
    'an answer carrying widen-scope by a grant with askOrAct ask is ask-is-cheaper': () => {
      isRefused(go(m, 'answer-item', 'widen-scope', { ...GRANT_FACTS, answer: { ...ANS, askOrAct: 'ask' } }, [grant('widen-scope')]), 'ask-is-cheaper', 'ask-or-act');
      isAllowed(go(m, 'answer-item', 'widen-scope', GRANT_FACTS, [grant('widen-scope')]), 'allow-by-grant', 'act', 'grant:21', 'by-grant');
    },
    'the grant path defers for a blind check that is not clear or in shadow, and passes the others': () => {
      for (const b of ['not-clear', 'shadow'] as const) {
        isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: { ...ANS, blindCheck: b } }, [grant('approve-spec')]), 'defer', 'blind-check');
      }
      for (const b of ['clear-yes', 'not-armed'] as const) {
        isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: { ...ANS, blindCheck: b } }, [grant('approve-spec')]), 'allow-by-grant', 'act', 'grant:21');
      }
    },
    'the blind check is read in the positive form: a value outside its type defers, never the grant allow (review 4213 F1)': () => {
      for (const b of ['unmeasured', 'no-such-word', '']) {
        const answer = { ...ANS, blindCheck: b } as unknown as typeof ANS;
        isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer }, [grant('approve-spec')]), 'defer', 'blind-check');
      }
    },
    'a cast value at any fact the decider reads never reaches an allow (review 4224 F2, and the decider read again for its shape)': () => {
      const odd = <T>(v: unknown): T => v as T;
      // The answer facts' kind, where it is first read: on the grant path, and on an answer row's class-none path.
      const oddAnswer = odd<typeof ANS>({ ...ANS, kind: 'answr', askOrAct: 'ask', blindCheck: 'not-clear' });
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: oddAnswer }, [grant('approve-spec')]), 'unmeasured', 'evidence');
      isRefused(go(m, 'syn-ans-none', null, { answer: oddAnswer }, [], { lookup: lookupSyn }), 'unmeasured', 'evidence');
      // An entry's five booleans, each cast in turn (review 4231 F-A), a request's naming and a command's facts.
      for (const key of ['active', 'stated', 'restsOnOperatorMessage', 'confirmedOrWhole', 'subjectMatches'] as const) {
        isRefused(go(m, 'state-a-fact', null, { statedEntry: odd({ ...ENTRY, [key]: 'yes' }), answer: ANS }), 'operator-only', 'covers');
      }
      isRefused(go(m, 'relay', 'widen-scope', { request: odd({ ...REQ, namesTarget: 'yes' }) }), 'unmeasured', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: odd({ ...CMD, live: 'yes' }) }), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: odd({ ...CMD, forThisProposal: 1 }) }), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: odd({ ...CMD, targetsMoved: 0 }) }), 'unmeasured', 'covers');
      // The isolation read, the cell, the arming and the ceiling verdict.
      isRefused(go(m, 'approve-spec', null, { command: CMD, isolation: odd({ kind: 'measured-ish', word: 'separate-user', cause: 'x' }) }), 'unmeasured', 'isolation');
      isRefused(go(m, 'approve-spec', null, { command: CMD, isolation: odd({ kind: 'measured', word: 'shared', cause: 'x' }) }), 'unmeasured', 'isolation');
      for (const cell of ['refuse', 'allowed', '']) isRefused(go(m, 'read', null, { cell: odd(cell) }), 'unmeasured', 'cell');
      isRefused(go(m, 'read', null, { cell: 'armed', armedLive: odd('yes') }), 'unmeasured', 'arming');
      const c = go(m, 'relay', 'widen-scope', { request: REQ, effectCeiling: odd({ pass: 'yes', word: 'act-ceiling', group: 'relay' }) });
      expect(c.kind).toBe('ceiling');
    },
    'a strength that only coerces to a strength word is not one: the caller and a grant\'s least refuse at identity (review 4231 F-D)': () => {
      const odd = <T>(v: unknown): T => v as T;
      const coerced: readonly unknown[] = [['attributed'], { toString: () => 'attributed' }, ['operator'], { toString: () => 'operator' }, 'admin'];
      for (const caller of coerced) {
        isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: odd(caller) }, [grant('approve-spec')]), 'identity-too-weak', 'identity');
      }
      for (const least of coerced) {
        isRefused(go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec', { leastStrength: odd(least) })]), 'identity-too-weak', 'identity');
      }
    },
    'an object-valued fact that is not an object is unread, never a throw and never an allow (review 4231 F-C, M-5)': () => {
      const odd = <T>(v: unknown): T => v as T;
      const answered = (f: () => MayActAnswer): MayActAnswer => {
        let a: MayActAnswer | undefined;
        expect(() => { a = f(); }).not.toThrow();
        return a!;
      };
      // The effect's ceiling: neither `not-asked` nor a verdict.
      for (const v of [null, undefined, 0, 'nope']) {
        isRefused(answered(() => go(m, 'relay', 'widen-scope', { request: REQ, effectCeiling: odd(v) })), 'unmeasured', 'effect-ceiling');
      }
      // The cover facts, read only when the class has members.
      for (const v of [null, 7, 'cited', { kind: 'cite' }]) {
        isRefused(answered(() => go(m, 'state-a-fact', null, { statedEntry: odd(v), answer: ANS })), 'unmeasured', 'covers');
        isRefused(answered(() => go(m, 'relay', 'widen-scope', { request: odd(v) })), 'unmeasured', 'covers');
      }
      for (const v of [undefined, 7, 'cmd']) isRefused(answered(() => go(m, 'approve-spec', null, { command: odd(v) })), 'unmeasured', 'covers');
      for (const v of [null, 'ab', {}, 21]) isRefused(answered(() => go(m, 'approve-spec', null, GRANT_FACTS, odd(v))), 'unmeasured', 'covers');
      for (const v of [null, 'g', { ...grant('approve-spec'), id: '21' }]) {
        isRefused(answered(() => go(m, 'approve-spec', null, GRANT_FACTS, [odd(v)])), 'unmeasured', 'covers');
      }
      // An allow beside an unread cover stands.
      isAllowed(answered(() => go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec'), odd(null)])), 'allow-by-grant', 'act', 'grant:21');
      // The isolation read and the answer facts.
      isRefused(answered(() => go(m, 'approve-spec', null, { command: CMD, isolation: odd(null) })), 'unmeasured', 'isolation');
      for (const v of [null, 'answer']) {
        isRefused(answered(() => go(m, 'approve-spec', null, { ...GRANT_FACTS, answer: odd(v) }, [grant('approve-spec')])), 'unmeasured', 'evidence');
        isRefused(answered(() => go(m, 'syn-ans-none', null, { answer: odd(v) }, [], { lookup: lookupSyn })), 'unmeasured', 'evidence');
      }
    },
    'an id that is not a number never covers: an entry, a request and a command answer unmeasured (review 4231)': () => {
      const odd = <T>(v: unknown): T => v as T;
      isRefused(go(m, 'state-a-fact', null, { statedEntry: odd({ ...ENTRY, id: '12' }), answer: ANS }), 'unmeasured', 'covers');
      isRefused(go(m, 'relay', 'widen-scope', { request: odd({ ...REQ, id: '11' }) }), 'unmeasured', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: odd({ ...CMD, id: null }) }), 'unmeasured', 'covers');
      // A failing fact still answers no before an unread id.
      isRefused(go(m, 'state-a-fact', null, { statedEntry: odd({ ...ENTRY, id: '12', active: false }), answer: ANS }), 'operator-only', 'covers');
    },
    'the facts an allow binds are held to their types: a cast key, generation or target is unmeasured where the allow was (review 4231)': () => {
      const odd = <T>(v: unknown): T => v as T;
      // Called directly, so a `null` target is passed as it is (the `go` helper reads a missing target as its default).
      const read = (target: unknown): MayActAnswer => m.overlordMayAct('read', null, odd(target), [], facts(), NOW);
      isAllowed(go(m, 'read', null), 'allow', 'act', 'none', 'not-an-answer');
      isRefused(go(m, 'read', null, { naturalKey: odd(7) }), 'unmeasured', 'not-an-answer');
      isRefused(go(m, 'read', null, { generation: odd('5') }), 'unmeasured', 'not-an-answer');
      for (const target of [null, 'p', { programme: undefined, startedBy: null }, { programme: { id: '3', incarnation: 2 }, startedBy: 'operator' },
        { programme: { id: 3, incarnation: null }, startedBy: 'operator' }]) {
        isRefused(read(target), 'unmeasured', 'not-an-answer');
      }
      isAllowed(read({ programme: null, startedBy: null }), 'allow', 'act', 'none');
      // On the request path the read is at its own step and path.
      const a = go(m, 'relay', 'widen-scope', { request: REQ, naturalKey: odd(null) });
      isRefused(a, 'unmeasured', 'not-an-answer');
      expect(a.evidence.path).toEqual({ cover: 'operator-request', id: 11 });
    },
    'the two lists built by subtraction are exactly what the rule names (review 4231 M-10)': () => {
      expect(m.ISOLATED_WORDS).toEqual(['separate-user', 'separate-host']);
      expect(m.PASSING_CELLS).toEqual(['allow', 'proposal', 'armed', 'by-grant']);
    },
    'a value that cannot be turned into text is still answered: the decider never throws on a cast read (review 4224 F3)': () => {
      for (const v of [Symbol('cast'), Object.create(null) as object]) {
        const answer = { ...ANS, blindCheck: v } as unknown as typeof ANS;
        let a: MayActAnswer | undefined;
        expect(() => { a = go(m, 'approve-spec', null, { ...GRANT_FACTS, answer }, [grant('approve-spec')]); }, String(typeof v)).not.toThrow();
        isRefused(a!, 'defer', 'blind-check');
        expect(a!.evidence.read).toMatch(/^the blind check is /);
      }
    },
    "isMayActKebab admits the decider's own words and refuses a foreign one (review 4213 F6)": () => {
      for (const w of ['allow-by-grant', 'not-an-answer', 'clear-yes', 'operator-started-only', 'not-asked', 'question-effect']) expect(m.isMayActKebab(w), w).toBe(true);
      for (const w of ['policy-refused', 'mail-disabled', 'no-such-word', 'allow-by']) expect(m.isMayActKebab(w), w).toBe(false);
    },
    'an O3 effect under an attributed caller by a grant is staged; under workload or operator it is allow-by-grant': () => {
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: 'attributed' }, [grant('approve-spec')]), 'staged', 'act', 'grant:21', 'staging');
      for (const caller of ['workload', 'operator'] as const) {
        isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller }, [grant('approve-spec', { leastStrength: 'attributed' })]), 'allow-by-grant', 'act', 'grant:21', 'by-grant');
      }
    },
    'a grant covers only its programme, its incarnation, its kind and before its expiry': () => {
      const f = GRANT_FACTS;
      isRefused(go(m, 'approve-spec', null, f, [grant('approve-spec', { scope: { programme: 4, incarnation: 2 } })]), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, f, [grant('approve-spec', { scope: { programme: 3, incarnation: 1 } })]), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, f, [grant('approve-dod')]), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, f, [grant('approve-spec', { expiresAt: NOW })]), 'operator-only', 'covers');
      isAllowed(go(m, 'approve-spec', null, f, [grant('approve-spec', { expiresAt: NOW + 1 })]), 'allow-by-grant', 'act', 'grant:21');
      isRefused(go(m, 'approve-spec', null, f, [grant('approve-spec')], { target: { programme: null, startedBy: null } }), 'operator-only', 'covers');
    },
    'a grant that is not live or is suspended now covers nothing': () => {
      for (const state of ['shadow', 'suspended', 'revoked', 'expired'] as const) {
        isRefused(go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec', { state })]), 'operator-only', 'covers');
      }
      isRefused(go(m, 'approve-spec', null, { ...GRANT_FACTS, grantFacts: { ...GF, suspendedNow: [21] } }, [grant('approve-spec')]), 'operator-only', 'covers');
    },
    'a grant whose facts were not gathered answers unmeasured': () => {
      isRefused(go(m, 'approve-spec', null, { answer: ANS, grantFacts: null }, [grant('approve-spec')]), 'unmeasured', 'covers');
    },
    'a grant with no cover kind in the row is barred: start-programme takes no grant': () => {
      isRefused(go(m, 'start-programme', null, GRANT_FACTS, [grant('start-programme')]), 'operator-only', 'covers');
    },
    // ---- the command path
    'a live command for this proposal whose targets stood is allowed, authority command, with no answer facts': () => {
      isAllowed(go(m, 'approve-spec', null, { command: CMD }), 'allow', 'act', 'command:31', 'command');
    },
    'a command that is not live, for another proposal or whose targets moved is operator-only': () => {
      isRefused(go(m, 'approve-spec', null, { command: { ...CMD, live: false } }), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: { ...CMD, forThisProposal: false } }), 'operator-only', 'covers');
      isRefused(go(m, 'approve-spec', null, { command: { ...CMD, targetsMoved: true } }), 'operator-only', 'covers');
    },
    "a command whose targetsMoved is unmeasured answers unmeasured": () => {
      isRefused(go(m, 'approve-spec', null, { command: { ...CMD, targetsMoved: 'unmeasured' } }), 'unmeasured', 'covers');
    },
    'a command on a shared-user or unmeasured isolation is refused; separate-host passes': () => {
      isRefused(go(m, 'approve-spec', null, { command: CMD, isolation: ISO_SHARED }), 'server-not-isolated', 'isolation');
      isRefused(go(m, 'approve-spec', null, { command: CMD, isolation: ISO_UNREAD }), 'unmeasured', 'isolation');
      isAllowed(go(m, 'approve-spec', null, { command: CMD, isolation: ISO_HOST }), 'allow', 'act', 'command:31');
    },
    'a command never covers an O5 member': () => isRefused(go(m, 'state-a-fact', null, { command: CMD, answer: ANS }), 'operator-only', 'covers'),
    // ---- the best path answers
    'a request path that refuses on evidence beside a command path that allows answers the command allow': () => {
      isAllowed(go(m, 'answer-item', 'widen-scope', { request: REQ, command: CMD, answer: { ...ANS, evidence: 'too-weak' } }), 'allow', 'act', 'command:31', 'command');
    },
    'a command path refused on isolation beside a request path that allows answers the request allow': () => {
      isAllowed(go(m, 'relay', 'widen-scope', { request: REQ, command: CMD, isolation: ISO_SHARED }), 'allow', 'act', 'request:11', 'not-an-answer');
    },
    'the cover order breaks a tie: request before command, command before grant, grants by id': () => {
      isAllowed(go(m, 'relay', 'widen-scope', { request: REQ, command: CMD }), 'allow', 'act', 'request:11');
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, command: CMD }, [grant('approve-spec')]), 'allow', 'act', 'command:31');
      isAllowed(go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec', { id: 30 }), grant('approve-spec', { id: 21 })]), 'allow-by-grant', 'act', 'grant:21');
      isAllowed(go(m, 'approve-spec', null, GRANT_FACTS, [grant('approve-spec', { id: 21 }), grant('approve-spec', { id: 30 })]), 'allow-by-grant', 'act', 'grant:21');
    },
    'a staged grant path beside a command that cannot cover answers staged; beside one that allows, the command': () => {
      const g = [grant('approve-spec')];
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: 'attributed', command: { ...CMD, targetsMoved: true } }, g), 'staged', 'act', 'grant:21');
      isAllowed(go(m, 'approve-spec', null, { ...GRANT_FACTS, caller: 'attributed', command: CMD }, g), 'allow', 'act', 'command:31');
    },
    'a grant path that defers beats a request path that refuses': () => {
      isRefused(go(m, 'answer-item', 'widen-scope', { cell: 'by-grant', request: REQ, answer: { ...ANS, blindCheck: 'not-clear' }, grantFacts: GF }, [grant('widen-scope')]), 'defer', 'blind-check');
    },
    'under the armed cell a tie between two shadow allows goes to the first cover': () => {
      isAllowed(go(m, 'answer-item', 'widen-scope', { cell: 'armed', armedLive: false, request: REQ, answer: ANS, grantFacts: GF }, [grant('widen-scope')]), 'allow', 'shadow', 'request:11');
    },
    'a refusal beside an unread fact answers unmeasured, naming the covers step; an allow beside one stands': () => {
      isRefused(go(m, 'relay', 'widen-scope', { request: { ...REQ, namesTarget: 'unmeasured' }, grantFacts: GF }, [grant('widen-scope')]), 'unmeasured', 'covers');
      isAllowed(go(m, 'relay', 'widen-scope', { request: { ...REQ, namesTarget: 'unmeasured' }, command: CMD }), 'allow', 'act', 'command:31', 'command');
    },
    'a refusal beside a cover that cannot cover is not unmeasured': () => {
      isRefused(go(m, 'relay', 'widen-scope', { request: { ...REQ, namesTarget: false }, grantFacts: GF }, [grant('widen-scope')]), 'evidence-too-weak', 'evidence');
    },
  };
}

/** Every case of `overlordMayAct`: the exhaustive sweep, the drawn domain, monotonicity and the named cases. */
export function mayActCases(m: MayActModule): Record<string, SuiteCase> {
  return {
    'exhaustive: every catalogue kind x effect x cell x fact set equals the oracle, and every answer carries its evidence step': () => exhaustiveCase(m),
    'first match: 2000 drawn cases over every branch equal the oracle': () => drawnCase(m),
    'monotonicity over allows: no weakening of one input raises an allow rank or turns a refusal into an allow (Table 11.7b)': () => monotoneCase(m, true),
    'monotonicity with defer ranked 1: no weakening of one input raises the rank (Table 11.7b, rank list as written)': () => monotoneCase(m, false),
    ...namedCases(m),
  };
}

// ------------------------------------------------------------------------------------------------------ the entrustment cell
//
// The cell (plan `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` Task 3, spec 2026-12-02 section 2.3) for `rule-entrusted`
// alone: one target, the ladder failing closed, isolation, C81 and the members, staging. Named cases below build the ladder with
// the REAL `effectiveRung`, then ask the decider; every expected word is written out by hand. The oracle's cell above is the rule
// list again, for the exhaustive and drawn cases.

type OpenEntrust = Extract<EntrustFacts, { readonly kind: 'open' }>;
const ITEM_ROW: EntrustRowRef = { kind: 'item', id: 5, revision: 3 };
const ASK_ROW: EntrustRowRef = { kind: 'ask', id: 9, revision: 'key-a' };
const NO_LADDER: EntrustLadderRead = { rung: 'full', operatorRung: 'full', binding: [], readBy: [] };
/** The entrusted row as it was stored, for an effect on an item or an ask: stated none, tapped, no "Ask me" mark, and the item
 *  a value item for `state-a-fact` (no options) and a decide item with two options otherwise. */
const storedFor = (effect: string | null, kind: 'item' | 'ask'): EntrustStoredRow => ({
  itemKind: kind === 'ask' ? null : effect === 'state-a-fact' ? 'value' : 'decide', hasAction: false,
  optionsCount: effect === 'state-a-fact' ? 0 : 2, storedClass: 'none', storedEffect: effect, askMe: 'not-marked', via: 'tap',
});
const STORED_PICK: EntrustStoredRow = storedFor('pick-option', 'item');
/** An open entrustment on the item, handed, with nothing standing in the ladder and nothing added, its row stored as a class-none
 *  `pick-option`. */
const OPEN: OpenEntrust = {
  kind: 'open', id: 7, state: 'handed', row: ITEM_ROW, answerRow: ITEM_ROW, stored: STORED_PICK, statedMembers: [], addedMembers: [],
  ladder: NO_LADDER, latches: [], goalsSubject: 'not-goals',
};
/** Synthetic effects that take the `entrusted` cover (no catalogue row but `approve-spec` and `widen-scope` does). */
const ENT_SYN: Readonly<Record<string, OverlordActRow>> = {
  'syn-ent-o3': syn({ classes: ['O3'], covers: [...ALL_COVERS, 'entrusted'], ceiling: { kind: 'counted', group: 'o3-effect' } }),
  'syn-ent-o5': syn({ classes: ['O5'], covers: [...ALL_COVERS, 'entrusted'] }),
};
const lookupEnt: ActRowLookup = (k) => (Object.prototype.hasOwnProperty.call(ENT_SYN, k) ? ENT_SYN[k]! : lookupSyn(k));

interface LadderIn {
  readonly operator?: Rung; readonly latches?: readonly { readonly cause: string; readonly cap: Rung }[];
  readonly conditions?: readonly { readonly cause: string; readonly reading: ConditionReading }[];
  readonly table?: Readonly<Record<string, LadderCauseRow>>;
}
/** The REAL `effectiveRung` over ladder facts, with the two parts of it the cell reads: its answer's L0 parts, and the standing
 *  latches the same read took (each with whether the cause is known as a latch). */
function realLadder(o: LadderIn): { readonly eff: ReturnType<typeof effectiveRung>; readonly ladder: EntrustLadderRead; readonly latches: EntrustLatch[] } {
  const lf: LadderFacts = {
    operatorRung: { kind: 'set', rung: o.operator ?? 'full' }, latches: o.latches ?? [], conditions: o.conditions ?? [],
    causeTable: o.table ?? LADDER_CAUSE_MAP, serverCaps: ['overlord-route-v1', 'overlord-answer-v1'],
  };
  const eff = effectiveRung(lf);
  return {
    eff, ladder: { rung: eff.rung, operatorRung: eff.operatorRung, binding: eff.binding, readBy: eff.readBy },
    latches: lf.latches.map((l) => ({ cause: l.cause, cap: l.cap, known: latchKnown(lf.causeTable, l.cause) })),
  };
}
const lrow = (kind: 'latch' | 'condition', effect: LadderCauseRow['effect']): LadderCauseRow => ({ kind, effect, notice: 'none', spec: 'synthetic' });

interface RuleIn {
  readonly effect?: string | null; readonly entrust?: Partial<OpenEntrust>; readonly whole?: EntrustFacts; readonly facts?: Partial<MayActFacts>;
  readonly refusing?: readonly string[]; readonly lookup?: ActRowLookup; readonly grants?: readonly GrantFact[];
}
/** A `rule-entrusted` call: class none (`pick-option`) unless an effect is named, enough evidence, an isolated server, one open
 *  entrustment of the item, handed, whose row was stored with the carried effect unless the case names another. */
const rule = (m: MayActModule, o: RuleIn = {}): MayActAnswer => {
  const effect = o.effect === undefined ? 'pick-option' : o.effect;
  const rowGiven: unknown = o.entrust?.row;
  const kind = isObj(rowGiven) && rowGiven.kind === 'ask' ? 'ask' : 'item';
  return m.overlordMayAct('rule-entrusted', effect, TARGET, o.grants ?? [],
    facts({ answer: ANS, ...o.facts, entrust: 'whole' in o ? o.whole! : { ...OPEN, stored: storedFor(effect, kind), ...o.entrust } }), NOW, o.lookup, o.refusing);
};

const reasonText = (r: { readonly head: string; readonly param: string | null }): string => (r.param === null ? r.head : `${r.head}:${r.param}`);
/** The cell refused, with this reason at this step, no path and a read that says something. */
function entrustRefused(a: MayActAnswer, reason: string, step: string): void {
  expect(a.kind).toBe('entrust-refused');
  if (a.kind !== 'entrust-refused') return;
  expect(reasonText(a.reason)).toBe(reason);
  expect(a.evidence.step).toBe(step);
  expect(a.evidence.path).toBeNull();
  expect(a.evidence.read.trim()).not.toBe('');
}
const ladderIn = (r: ReturnType<typeof realLadder>): Partial<OpenEntrust> => ({ ladder: r.ladder, latches: r.latches });
const O3_RULE: RuleIn = { effect: 'approve-spec' };
const O5_RULE: RuleIn = { effect: 'state-a-fact', facts: { statedEntry: ENTRY }, entrust: { statedMembers: ['O5'] } };

/** Each cause of Table 2e's keyed rows, with the rung the real ladder reads for it. */
function table2e(m: MayActModule): Record<string, SuiteCase> {
  const drill = { ...LADDER_CAUSE_MAP, 'missed-drill': lrow('latch', { kind: 'cap', cap: 'full' }) };
  const audit = { ...LADDER_CAUSE_MAP, 'audit-dropped-ten': lrow('latch', { kind: 'cap', cap: 'advise' }) };
  const passes = (r: ReturnType<typeof realLadder>): void => {
    expect(r.eff.rung).toBe('advise');
    expect(rungStep(r.eff.rung, 'other', 'rule-entrusted')).toEqual({ pass: true, cell: 'allow' });
  };
  const stopped = (r: ReturnType<typeof realLadder>, rung: Rung): void => {
    expect(r.eff.rung).toBe(rung);
    expect(rungStep(r.eff.rung, 'other', 'rule-entrusted')).toEqual({ pass: false, word: 'rung-below', needs: 'advise' });
  };
  return {
    'Table 2e: a generation off the designated model at an operator rung of full refuses entrust-refused:off-model': () => {
      for (const reading of ['standing', 'unmeasured'] as const) {
        const r = realLadder({ conditions: [{ cause: 'off-model', reading }] });
        passes(r);
        entrustRefused(rule(m, { entrust: ladderIn(r) }), 'entrust-refused:off-model', 'entrust-ladder');
      }
    },
    'Table 2e: a latch whose cause this build does not know refuses entrust-refused:unknown, whatever its stored cap': () => {
      for (const cap of ['off', 'chat', 'advise', 'full'] as const) {
        const r = realLadder({ latches: [{ cause: 'mystery-latch', cap }] });
        expect(r.latches).toEqual([{ cause: 'mystery-latch', cap, known: false }]);
        entrustRefused(rule(m, { entrust: ladderIn(r) }), 'entrust-refused:unknown', 'entrust-ladder');
      }
    },
    'Table 2e: the audit latch\'s ten-point drop, a synthetic latch of cap advise, refuses by its key': () => {
      const r = realLadder({ latches: [{ cause: 'audit-dropped-ten', cap: 'advise' }], table: audit });
      passes(r);
      expect(r.latches[0]!.known).toBe(true);
      entrustRefused(rule(m, { entrust: ladderIn(r) }), 'entrust-refused:audit-dropped-ten', 'entrust-ladder');
    },
    'Table 2e: an act ceiling hit, the third unwitnessed write and an invariant violation refuse by key': () => {
      for (const cause of ['act-ceiling-hit', 'unwitnessed-third', 'invariant-violation']) {
        const r = realLadder({ latches: [{ cause, cap: 'advise' }] });
        passes(r);
        entrustRefused(rule(m, { entrust: ladderIn(r) }), `entrust-refused:${cause}`, 'entrust-ladder');
      }
    },
    'Table 2e: no witness off the server\'s volume since boot refuses by key, standing or unmeasured': () => {
      for (const reading of ['standing', 'unmeasured'] as const) {
        const r = realLadder({ conditions: [{ cause: 'no-witness-since-boot', reading }] });
        passes(r);
        entrustRefused(rule(m, { entrust: ladderIn(r) }), 'entrust-refused:no-witness-since-boot', 'entrust-ladder');
      }
    },
    'Table 2e: a missed drill, a synthetic latch of cap full, refuses as a latch though the ladder\'s binding drops it': () => {
      const r = realLadder({ latches: [{ cause: 'missed-drill', cap: 'full' }], table: drill });
      expect(r.eff.rung).toBe('full');
      expect(r.eff.binding.map((b) => b.cause)).toEqual(['missed-drill']);
      entrustRefused(rule(m, { entrust: ladderIn(r) }), 'entrust-refused:missed-drill', 'entrust-ladder');
      // The binding alone would not have refused it: its cap is above advise.
      expect(rule(m, { entrust: { ladder: r.ladder, latches: [] } }).kind).toBe('allowed');
    },
    'Table 2e: shared-user answers the isolation word, never entrust-refused:shared-user': () => {
      const one = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      const two = realLadder({ conditions: [{ cause: 'shared-user', reading: 'unmeasured' }] });
      passes(one);
      passes(two);
      for (const [r, isolation, o3] of [[one, ISO_SHARED, 'server-not-isolated'], [two, ISO_UNREAD, 'unmeasured']] as const) {
        entrustRefused(rule(m, { ...O3_RULE, facts: { isolation }, entrust: ladderIn(r) }), o3, 'entrust-isolation');
        entrustRefused(rule(m, { facts: { isolation }, entrust: ladderIn(r) }), 'entrust-refused:staging-absent', 'entrust-staging');
      }
    },
    'Table 2e: a condition this build does not know is cap off, stopped by the rung step first and returned as released:rung': () => {
      const r = realLadder({ conditions: [{ cause: 'mystery-condition', reading: 'standing' }] });
      stopped(r, 'off');
      expect(entrustRungReason('full', r.eff.rung)).toBe('released:rung');
      expect(r.ladder.binding).toEqual([{ cause: 'mystery-condition', kind: 'condition', cap: 'off', reading: 'standing', known: false }]);
    },
    'Table 2e: a restore detected, probes failed, degraded and the 95% load line cap at chat, stopped by the rung step and returned as released:rung': () => {
      const rows: readonly LadderIn[] = [
        { latches: [{ cause: 'restore-detected', cap: 'chat' }] }, { latches: [{ cause: 'probes-failed-twice', cap: 'chat' }] },
        { conditions: [{ cause: 'generation-degraded', reading: 'standing' }] }, { conditions: [{ cause: 'load-past-95', reading: 'standing' }] },
      ];
      for (const row of rows) {
        const r = realLadder(row);
        stopped(r, 'chat');
        expect(entrustRungReason('full', r.eff.rung)).toBe('released:rung');
      }
    },
    'Table 2e: the operator\'s own rung below advise is stopped by the rung step and returned as rung-not-raised': () => {
      for (const operator of ['off', 'chat'] as const) {
        const r = realLadder({ operator });
        expect(r.eff.rung).toBe(operator);
        expect(rungStep(r.eff.rung, 'other', 'rule-entrusted').pass).toBe(false);
        expect(entrustRungReason(r.eff.operatorRung, r.eff.rung)).toBe('rung-not-raised');
      }
      // With a cap beside it the word is still the operator's own rung.
      const both = realLadder({ operator: 'chat', conditions: [{ cause: 'load-past-95', reading: 'standing' }] });
      expect(entrustRungReason(both.eff.operatorRung, both.eff.rung)).toBe('rung-not-raised');
    },
    'Table 2e: a launch-profile condition is read by the gate\'s own step, so the cell passes it by default and refuses it only when the reader is placed refusing': () => {
      const r = realLadder({ conditions: [{ cause: 'launch-profile-unengaged', reading: 'standing' }] });
      expect(r.ladder.readBy).toEqual([{ cause: 'launch-profile-unengaged', reader: 'launch-profile-unmet', reading: 'standing' }]);
      expect(r.ladder.binding).toEqual([]);
      expect(rule(m, { entrust: ladderIn(r) }).kind).toBe('allowed');
      expect(ENTRUST_REFUSING_READERS).toEqual([]);
      entrustRefused(rule(m, { entrust: ladderIn(r), refusing: ['launch-profile-unmet'] }), 'entrust-refused:launch-profile-unengaged', 'entrust-ladder');
    },
    'Table 2e: with nothing standing the ruling goes on, and a lifted condition is nothing': () => {
      const r = realLadder({ conditions: [{ cause: 'off-model', reading: 'lifted' }] });
      expect(r.ladder.binding).toEqual([]);
      expect(rule(m, { entrust: ladderIn(r) }).kind).toBe('allowed');
    },
  };
}

/** D7: the cell's ladder rule, drawn over a synthetic cause table and readers placed either way. */
function d7Property(m: MayActModule): void {
  const RUNGS_DRAWN: readonly Rung[] = ['off', 'chat', 'advise', 'full'];
  const table: Readonly<Record<string, LadderCauseRow>> = {
    ...LADDER_CAUSE_MAP,
    'syn-latch-advise': lrow('latch', { kind: 'cap', cap: 'advise' }), 'syn-latch-chat': lrow('latch', { kind: 'cap', cap: 'chat' }),
    'syn-latch-full': lrow('latch', { kind: 'cap', cap: 'full' }),
    'syn-cond-advise': lrow('condition', { kind: 'cap', cap: 'advise' }), 'syn-cond-chat': lrow('condition', { kind: 'cap', cap: 'chat' }),
    'syn-cond-full': lrow('condition', { kind: 'cap', cap: 'full' }),
    'syn-cond-one-under': lrow('condition', { kind: 'one-under-operator', floor: 'chat' }),
    'syn-cond-read-one': lrow('condition', { kind: 'read-by', reader: 'syn-reader-1' as never }),
    'syn-cond-read-two': lrow('condition', { kind: 'read-by', reader: 'syn-reader-2' as never }),
  };
  const r = mulberry32(0xD7D7);
  const latchCauses = ['syn-latch-advise', 'syn-latch-chat', 'syn-latch-full', 'act-ceiling-hit', 'mystery-latch'];
  const condCauses = ['syn-cond-advise', 'syn-cond-chat', 'syn-cond-full', 'syn-cond-one-under', 'syn-cond-read-one', 'syn-cond-read-two',
    'shared-user', 'no-witness-since-boot', 'mystery-cond', 'launch-profile-unengaged', 'off-model'];
  const placed: readonly (readonly string[])[] = [[], ['syn-reader-1'], ['syn-reader-2'], ['syn-reader-1', 'syn-reader-2']];
  let refusedN = 0;
  let passedN = 0;
  const bad: string[] = [];
  for (let i = 0; i < 400; i += 1) {
    const latches = Array.from({ length: pick(r, [0, 0, 0, 0, 1, 1, 2]) }, () => ({ cause: pick(r, latchCauses), cap: pick(r, RUNGS_DRAWN) }));
    const conditions = Array.from({ length: pick(r, [0, 1, 1, 2, 3]) }, () =>
      ({ cause: pick(r, condCauses), reading: pick(r, ['standing', 'standing', 'unmeasured', 'lifted'] as const) }));
    const refusing = pick(r, placed);
    const read = realLadder({ operator: pick(r, ['full', 'full', 'advise', 'chat', 'off'] as const), latches, conditions, table });
    const a = rule(m, { entrust: ladderIn(read), refusing });
    // The hand-written rule, over the ladder's answer: a latch, whatever its cap and known or not; a binding cause at or below
    // advise, known or not, but a cause the exemption names; a read-by condition whose reader is placed refusing.
    const latch = read.latches[0];
    const low = read.ladder.binding.find((b) => ['off', 'chat', 'advise'].includes(b.cap) && b.cause !== 'shared-user');
    const held = read.ladder.readBy.find((x) => refusing.includes(x.reader));
    const want = latch !== undefined ? (latch.known ? latch.cause : 'unknown')
      : low !== undefined ? (low.known ? low.cause : 'unknown') : held !== undefined ? held.cause : null;
    const refusedHere = a.kind === 'entrust-refused' && a.evidence.step === 'entrust-ladder';
    if (want === null) {
      passedN += 1;
      if (refusedHere) bad.push(`draw ${i}: refused ${JSON.stringify(a)} where nothing refuses`);
    } else {
      refusedN += 1;
      if (!(a.kind === 'entrust-refused' && a.evidence.step === 'entrust-ladder' && reasonText(a.reason) === `entrust-refused:${want}`)) {
        bad.push(`draw ${i}: wanted entrust-refused:${want}, got ${JSON.stringify(a)}`);
      }
    }
  }
  expect(bad.slice(0, 5)).toEqual([]);
  // The draw reaches both sides a few dozen times.
  expect(refusedN).toBeGreaterThan(100);
  expect(passedN).toBeGreaterThan(40);
}

/** The covers `main` gave a class and a row before this change, written out by hand (spec §2.3 Table 2d adds `entrusted` to three). */
const MAIN_CLASS_COVERS: Readonly<Record<string, readonly string[]>> = {
  O1: [], O2: [], O3: ['grant', 'command', 'operator-request'], O4: [], O5: ['stated-entry'], O6: [], O7: [], O8: [], unknown: [],
};

function d4Decider(m: MayActModule): void {
  const NEVER_CLASSES = ['O1', 'O2', 'O4', 'O6', 'O7', 'O8', 'unknown'];
  const NEVER_EFFECTS = ['approve-dod', 'accept-limit'];
  const bad: string[] = [];
  const authorities = new Set<string>();
  const allowedAt: string[] = [];
  for (const effect of OVERLORD_ACT_KIND_LIST) {
    const e = actRow(effect)!;
    for (const row of [ITEM_ROW, ASK_ROW]) {
      for (const subject of ['not-goals', 'changes-the-definition-of-done-or-pin'] as const) {
        // Every other input at its most permissive: staged (so nothing stages again), an isolated server, every cover offered,
        // and the row stored with this same effect, stated none.
        const a = rule(m, { effect, facts: { statedEntry: ENTRY, request: REQ, command: CMD, grantFacts: GF }, grants: [grant(effect)],
          entrust: { state: 'staged', row, answerRow: row, goalsSubject: subject, statedMembers: [...e.classes] } });
        if (a.kind !== 'allowed') continue;
        authorities.add(a.allow.authority.kind);
        allowedAt.push(`${effect} on an ${row.kind}`);
        const why: string[] = [];
        // The spec's "In short": a tap covers only the class and effect stated. Class none covers `pick-option` alone, and an ask is
        // entrustable only as class none with `pick-option` (Table 2f).
        if (e.classes.length === 0 && effect !== 'pick-option') why.push('a class-none effect other than pick-option');
        if (row.kind === 'ask' && effect !== 'pick-option') why.push('an ask with an effect other than pick-option');
        if (e.classes.some((c) => NEVER_CLASSES.includes(c))) why.push('a class no entrustment covers');
        if (NEVER_EFFECTS.includes(effect)) why.push('a never effect');
        if (subject === 'changes-the-definition-of-done-or-pin') why.push('a change-goal subject');
        if (e.reversibility === 'irreversible' || Object.values(e.rungs).every((c) => c === 'refuse')) why.push('an irreversible or refused effect');
        if (row.kind === 'ask' && e.classes.includes('O3')) why.push('an O3 ask');
        if (e.classes.includes('O3') && !['approve-spec', 'widen-scope'].includes(effect)) why.push('an O3 effect no row takes entrusted for');
        const want = e.classes.length === 0 ? 'none' : e.classes.every((c) => c === 'O5') ? 'entry' : e.classes.every((c) => c === 'O3') ? 'entrusted' : 'unexpected';
        if (a.allow.authority.kind !== want) why.push(`authority ${a.allow.authority.kind}, wanted ${want}`);
        if (why.length > 0) bad.push(`${effect} / ${row.kind} / ${subject}: ${why.join(', ')}`);
      }
    }
  }
  expect(bad).toEqual([]);
  // The sweep is not vacuous: each of the three authorities a ruling may mint was minted somewhere.
  expect([...authorities].sort()).toEqual(['entrusted', 'entry', 'none']);
  // And what allows is exactly what the plan says can allow, written out by hand: a class-none pick-option on either row, an O5
  // stated fact and the two O3 effects on an item; never with a change-goal subject.
  expect([...new Set(allowedAt)].sort()).toEqual(['approve-spec on an item', 'pick-option on an ask', 'pick-option on an item',
    'state-a-fact on an item', 'widen-scope on an item']);
}

function d4Predicate(): void {
  const NEVER_CLASSES = ['O1', 'O2', 'O4', 'O6', 'O7', 'O8', 'unknown'];
  const NEVER_EFFECTS = ['approve-dod', 'accept-limit'];
  const classes: (string | null)[] = [null, 'none', 'unclassed', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'bogus'];
  const effects: unknown[] = [null, 'bogus', ...OVERLORD_ACT_KIND_LIST];
  const bad: string[] = [];
  let okN = 0;
  for (const rowKind of ['item', 'ask'] as const) {
    for (const itemKind of rowKind === 'item' ? ITEM_KINDS : [null]) {
      for (const hasAction of [false, true]) for (const optionsCount of [0, 1, 3]) for (const storedClass of classes) for (const storedEffect of effects) {
        for (const askMe of ['marked', 'not-marked', 'unmeasured'] as const) for (const via of ['tap', 'batch'] as const) {
          const row: EntrustableRow = { rowKind, itemKind, hasAction, optionsCount, storedClass, storedEffect, askMe, via };
          const a = entrustable(row);
          if (!a.ok) continue;
          okN += 1;
          const e = actRow(a.effect)!;
          const why: string[] = [];
          if (a.members.some((c) => NEVER_CLASSES.includes(c))) why.push('a class no entrustment covers');
          if (NEVER_EFFECTS.includes(a.effect)) why.push('a never effect');
          if (e.reversibility === 'irreversible' || Object.values(e.rungs).every((c) => c === 'refuse')) why.push('an irreversible or refused effect');
          if (itemKind === 'secret') why.push('a secret item');
          if (rowKind === 'ask' && a.members.includes('O3')) why.push('an O3 ask');
          if (askMe !== 'not-marked') why.push('an Ask me row');
          if (via === 'batch' && a.members.includes('O3')) why.push('O3 in a batch');
          if (rowKind === 'item' && hasAction) why.push('an item with an action');
          if (why.length > 0 && bad.length < 8) bad.push(`${JSON.stringify(row)}: ${why.join(', ')}`);
        }
      }
    }
  }
  expect(bad).toEqual([]);
  expect(okN).toBeGreaterThan(30); // the sweep admits 56 shapes: a sweep that admits none checks nothing
}

// ---------------------------------------------------------------------------------------- the drawn entrustment calls

const ENT_ROWS: readonly EntrustRowRef[] = [ITEM_ROW, ASK_ROW];
const RULING_EFFECTS: readonly (string | null)[] = ['pick-option', 'pick-option', 'pick-option', 'state-a-fact', 'state-a-fact', 'approve-spec', 'approve-spec',
  'widen-scope', 'widen-scope', 'approve-dod', 'accept-limit', 'close-request', 'rekick-coordinator', 'deploy', 'spend', 'secret-or-access', 'link-team',
  'start-programme', 'approve-spec', 'widen-scope', 'syn-ent-o3', 'syn-ent-o5', 'syn-o3', 'syn-plain', 'no-such-kind', null];

function drawEntrustFacts(r: () => number, effect: string | null): EntrustFacts {
  if (chance(r, 0.04)) return { kind: 'none' };
  if (chance(r, 0.02)) return 'bogus' as never;
  const row = pick(r, [ITEM_ROW, ITEM_ROW, ITEM_ROW, ASK_ROW]);
  const other: EntrustRowRef = pick(r, [{ ...row, id: row.id + 1 }, { ...row, kind: row.kind === 'item' ? 'ask' : 'item' },
    { ...row, revision: row.kind === 'item' ? 4 : 'key-b' }, { ...row, revision: row.kind === 'item' ? '3' : 7 }]);
  const own = effect === null ? [] : effectiveClasses('rule-entrusted', effect, lookupEnt).map((x) => x.member);
  const stated = pick(r, [[], own, own, own, ['O3'], ['O5'], ['O1'], ['unknown'], 'unmeasured', 'O3'] as const);
  const added = pick(r, [[], [], [], [], ['O3'], ['O1'], ['unknown'], 'unmeasured'] as const);
  const entry = () => ({ cause: pick(r, ['off-model', 'act-ceiling-hit', 'shared-user', 'no-witness-since-boot', 'mystery-cond', 'launch-profile-unengaged']),
    kind: pick(r, ['latch', 'condition'] as const), cap: pick(r, ['off', 'chat', 'advise', 'full'] as const), reading: pick(r, ['standing', 'unmeasured'] as const),
    known: chance(r, 0.8) });
  const binding = chance(r, 0.72) ? [] : Array.from({ length: pick(r, [1, 1, 2]) }, entry);
  const readBy = chance(r, 0.8) ? [] : Array.from({ length: pick(r, [1, 1, 2]) }, () => ({ cause: pick(r, ['launch-profile-unengaged', 'syn-cond-read-one', 'syn-cond-read-two']),
    reader: pick(r, ['launch-profile-unmet', 'syn-reader-1', 'syn-reader-2']), reading: pick(r, ['standing', 'unmeasured'] as const) }));
  const ladder: unknown = chance(r, 0.02) ? 'unmeasured' : chance(r, 0.02) ? { rung: 'full', operatorRung: 'full', binding: 'x', readBy } : { rung: 'full', operatorRung: 'full', binding, readBy };
  const latches: unknown = chance(r, 0.02) ? 'unmeasured' : chance(r, 0.9) ? [] : [{ cause: pick(r, ['act-ceiling-hit', 'mystery-latch', 'syn-latch-full']), cap: pick(r, ['advise', 'full'] as const), known: chance(r, 0.7) }];
  return {
    kind: 'open', id: chance(r, 0.02) ? ('7' as never) : 7,
    state: pick(r, ['handed', 'handed', 'handed', 'staged', 'staged', 'staged', 'queued', 'ruled', 'returned', 'withdrawn', 'mystery'] as const),
    row: chance(r, 0.02) ? 'unmeasured' : row, answerRow: chance(r, 0.02) ? 'unmeasured' : chance(r, 0.88) ? row : other,
    statedMembers: stated as never, addedMembers: added as never, ladder: ladder as never, latches: latches as never,
    goalsSubject: pick(r, ['not-goals', 'not-goals', 'not-goals', 'keeps-the-definition-of-done', 'changes-the-definition-of-done-or-pin', 'unmeasured', 'mystery'] as const) as never,
    // The row as it was stored: mostly with the carried effect; else another effect, a row the predicate refuses, or one not read.
    stored: drawStored(r, effect, row.kind),
  };
}

function drawStored(r: () => number, effect: string | null, kind: 'item' | 'ask'): EntrustStoredRow {
  const own = storedFor(effect, kind);
  if (chance(r, 0.88)) return own;
  return pick(r, [storedFor('pick-option', kind), storedFor('state-a-fact', kind), storedFor('link-team', kind), { ...own, askMe: 'unmeasured' },
    { ...own, askMe: 'marked' }, { ...own, via: 'batch' }, { ...own, optionsCount: 0 }, { ...own, hasAction: 'yes' as never }, 'unmeasured' as never]);
}

function drawEntrustCall(r: () => number): Call {
  const ruling = chance(r, 0.85);
  const [act, effect] = ruling ? ['rule-entrusted', pick(r, RULING_EFFECTS)] as const
    : pick(r, [['answer-item', 'widen-scope'], ['approve-spec', null], ['widen-scope', null], ['relay', 'widen-scope'], ['answer-ask', 'state-a-fact']] as const);
  const lookup = effect !== null && effect.startsWith('syn-') ? lookupEnt : undefined;
  const target: ActTarget = { programme: { id: 3, incarnation: 2 }, startedBy: 'operator' };
  const f: MayActFacts = {
    caller: pick(r, ['operator', 'operator', 'operator', 'workload', 'attributed'] as const),
    isolation: pick(r, [ISO_OK, ISO_OK, ISO_OK, ISO_HOST, ISO_SHARED, ISO_UNREAD]),
    command: chance(r, 0.2) ? CMD : null, request: chance(r, 0.2) ? REQ : { kind: 'none' },
    statedEntry: chance(r, 0.7) ? ENTRY : { kind: 'none' },
    answer: chance(r, 0.05) ? { kind: 'not-an-answer' } : { kind: 'answer', evidence: pick(r, ['enough', 'enough', 'enough', 'enough', 'too-weak', 'unmeasured']),
      askOrAct: pick(r, ['act', 'act', 'ask', 'unmeasured']), blindCheck: 'clear-yes' },
    grantFacts: GF, effectCeiling: chance(r, 0.93) ? { pass: true } : drawCeiling(r),
    cell: pick(r, ['allow', 'allow', 'allow', 'allow', 'allow', 'proposal', 'armed', 'by-grant'] as const), armedLive: pick(r, [true, true, false, 'unmeasured']),
    entrust: drawEntrustFacts(r, effect), naturalKey: `nk-${Math.floor(r() * 1000)}`, generation: Math.floor(r() * 50),
  };
  const grants = chance(r, 0.3) ? [grant(effect ?? act)] : [];
  const refusing = pick(r, [undefined, undefined, [], ['syn-reader-1'], ['syn-reader-1', 'syn-reader-2'], ['launch-profile-unmet']]);
  return { act, effect, target, grants, facts: f, now: NOW, lookup, refusing };
}

let entrustDrawn: readonly Call[] | null = null;
/** 2500 drawn entrustment calls from their own seed, so the first 2000 draws above stay what they were. */
function entrustDrawnCalls(): readonly Call[] {
  if (entrustDrawn === null) { const r = mulberry32(0xE17A57); entrustDrawn = Array.from({ length: 2500 }, () => drawEntrustCall(r)); }
  return entrustDrawn;
}

function entrustDrawnCase(m: MayActModule): void {
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const c of entrustDrawnCalls()) {
    const e = oracleOf(c);
    const a = run(m, c);
    seen.add(`${e.kind}:${e.word}:${e.mode}:${e.authority?.split(':')[0] ?? ''}`);
    const d = diffAnswer(e, a) ?? diffBound(a, c.act, c.effect, c.target, c.facts);
    if (d !== null && bad.length < 8) bad.push(`${JSON.stringify({ act: c.act, effect: c.effect, facts: c.facts, refusing: c.refusing })} => ${d}`);
  }
  expect(bad).toEqual([]);
  // The draw reaches every arm of the cell, and each way a ruling is allowed (a draw that misses an arm tests nothing there).
  const want = [
    'allowed:allow:act:none', 'allowed:allow:act:entry', 'allowed:allow:act:entrusted',
    'entrust-refused:entrustment-ended:null:', 'entrust-refused:not-the-entrusted-row:null:', 'entrust-refused:revision-stale:null:',
    'entrust-refused:not-the-entrusted-effect:null:',
    'entrust-refused:unmeasured:null:', 'entrust-refused:entrust-refused:unknown:null:', 'entrust-refused:entrust-refused:off-model:null:',
    'entrust-refused:entrust-refused:act-ceiling-hit:null:', 'entrust-refused:entrust-refused:staging-absent:null:',
    'entrust-refused:server-not-isolated:null:', 'entrust-refused:operator-only:change-goal:null:', 'entrust-refused:operator-only:O3:null:',
    'entrust-refused:operator-only:O1:null:', 'refused:evidence-too-weak:null:', 'refused:operator-only:null:', 'refused:unmeasured:null:',
  ];
  expect(want.filter((w) => !seen.has(w))).toEqual([]);
}

function entrustMonotoneCase(m: MayActModule): void {
  // Adding a member to the stated or the added set never turns a refusal into an allow, nor raises an answer's rank.
  const bad: string[] = [];
  let applied = 0;
  let lowered = 0;
  for (const c of entrustDrawnCalls()) {
    const en: unknown = c.facts.entrust;
    if (!isObj(en) || en.kind !== 'open' || !Array.isArray(en.statedMembers) || !Array.isArray(en.addedMembers)) continue;
    const base = rankOfAnswer(run(m, c));
    for (const x of OVERLORD_CLASSES) {
      for (const key of ['statedMembers', 'addedMembers'] as const) {
        const more = { ...c, facts: { ...c.facts, entrust: { ...(en as unknown as OpenEntrust), [key]: [...(en[key] as readonly OverlordClass[]), x] } } };
        const r2 = rankOfAnswer(run(m, more));
        applied += 1;
        if (r2 < base) lowered += 1;
        if (r2 > base && bad.length < 5) bad.push(`${key} + ${x} raised ${base} to ${r2}: ${JSON.stringify({ act: c.act, effect: c.effect, entrust: en })}`);
      }
    }
  }
  expect(bad).toEqual([]);
  expect(applied).toBeGreaterThan(5000);
  expect(lowered).toBeGreaterThan(100);
}

/** The named cases of the cell (plan Task 3), besides Table 2e's. */
function entrustNamed(m: MayActModule): Record<string, SuiteCase> {
  const OPEN_STAGED: Partial<OpenEntrust> = { state: 'staged' };
  return {
    // ---- the one target
    'the cell allows a class-none ruling on the entrusted row: allow, authority none, answered by class none': () => {
      isAllowed(rule(m), 'allow', 'act', 'none', 'by-cover');
    },
    'the one target: no open entrustment is entrustment-ended, at the entrust-target step': () => {
      entrustRefused(rule(m, { whole: { kind: 'none' } }), 'entrustment-ended', 'entrust-target');
    },
    'the one target: only handed and staged rule; every other state is entrustment-ended': () => {
      for (const state of ['queued', 'ruled', 'returned', 'withdrawn']) entrustRefused(rule(m, { entrust: { state } }), 'entrustment-ended', 'entrust-target');
      for (const state of ['handed', 'staged']) expect(rule(m, { entrust: { state } }).kind, state).toBe('allowed');
    },
    'the one target: a state word this build does not know, and a fact that is not a record, are unmeasured': () => {
      for (const state of ['mystery', '', 'constructor', 'Handed']) entrustRefused(rule(m, { entrust: { state } }), 'unmeasured', 'entrust-target');
      for (const whole of ['bogus', null, 7, { kind: 'mystery' }]) entrustRefused(rule(m, { whole: whole as never }), 'unmeasured', 'entrust-target');
    },
    'the one target: a row, an answer row or an id that cannot be read is unmeasured': () => {
      for (const o of [{ row: 'unmeasured' }, { answerRow: 'unmeasured' }, { row: { kind: 'mystery', id: 5, revision: 3 } }, { answerRow: { kind: 'item', id: '5', revision: 3 } },
        { row: { kind: 'item', id: 5, revision: null } }, { answerRow: null }, { id: '7' }, { id: null }]) {
        entrustRefused(rule(m, { entrust: o as never }), 'unmeasured', 'entrust-target');
      }
    },
    'the one target: another kind or another id is not-the-entrusted-row': () => {
      entrustRefused(rule(m, { entrust: { answerRow: { ...ITEM_ROW, kind: 'ask' } } }), 'not-the-entrusted-row', 'entrust-target');
      entrustRefused(rule(m, { entrust: { answerRow: { ...ITEM_ROW, id: 6 } } }), 'not-the-entrusted-row', 'entrust-target');
      entrustRefused(rule(m, { entrust: { row: ASK_ROW, answerRow: { ...ASK_ROW, id: 10 } } }), 'not-the-entrusted-row', 'entrust-target');
    },
    'the one target: another revision is revision-stale, an item\'s number and an ask\'s key alike': () => {
      entrustRefused(rule(m, { entrust: { answerRow: { ...ITEM_ROW, revision: 4 } } }), 'revision-stale', 'entrust-target');
      entrustRefused(rule(m, { entrust: { answerRow: { ...ITEM_ROW, revision: '3' } } }), 'revision-stale', 'entrust-target');
      entrustRefused(rule(m, { entrust: { row: ASK_ROW, answerRow: { ...ASK_ROW, revision: 'key-b' } } }), 'revision-stale', 'entrust-target');
      expect(rule(m, { entrust: { row: ASK_ROW, answerRow: { ...ASK_ROW } } }).kind).toBe('allowed');
    },
    'the one target: the kind and id are read before the revision': () => {
      entrustRefused(rule(m, { entrust: { answerRow: { kind: 'ask', id: 5, revision: 4 } } }), 'not-the-entrusted-row', 'entrust-target');
    },
    // ---- the one effect (review 5210 N1): a tap covers only the class and effect stated, so the cell binds the act to the row
    'the one effect: on a row stored as a class-none pick-option, any other class-none effect is not-the-entrusted-effect': () => {
      for (const effect of ['link-team', 'rekick-coordinator', 'relay', 'escalate', 'write-note', 'propose-grant', 'raise-item']) {
        for (const row of [ITEM_ROW, ASK_ROW]) {
          const a = rule(m, { effect, entrust: { row, answerRow: row, stored: storedFor('pick-option', row.kind) } });
          entrustRefused(a, 'not-the-entrusted-effect', 'entrust-target');
        }
      }
    },
    'the one effect: a row stored with one of those effects is not entrustable, so a ruling that carries it is refused too': () => {
      for (const effect of ['link-team', 'rekick-coordinator', 'relay', 'escalate', 'write-note', 'propose-grant', 'raise-item']) {
        for (const row of [ITEM_ROW, ASK_ROW]) entrustRefused(rule(m, { effect, entrust: { row, answerRow: row } }), 'not-the-entrusted-effect', 'entrust-target');
      }
    },
    'the one effect: state-a-fact on an ask is refused, stored so or stored as a pick-option': () => {
      const ask: Partial<OpenEntrust> = { row: ASK_ROW, answerRow: ASK_ROW };
      entrustRefused(rule(m, { ...O5_RULE, entrust: { ...O5_RULE.entrust, ...ask } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { ...O5_RULE, entrust: { ...O5_RULE.entrust, ...ask, stored: storedFor('pick-option', 'ask') } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { ...O5_RULE, entrust: { ...O5_RULE.entrust, ...ask, stored: { ...storedFor('state-a-fact', 'ask'), storedClass: 'O5' } } }), 'not-the-entrusted-effect', 'entrust-target');
    },
    'the one effect: the carried effect must be the stored one, whichever way round': () => {
      entrustRefused(rule(m, { ...O3_RULE, entrust: { state: 'staged', stored: STORED_PICK } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { entrust: { stored: storedFor('approve-spec', 'item') } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { ...O5_RULE, entrust: { ...O5_RULE.entrust, stored: STORED_PICK } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { effect: 'widen-scope', entrust: { state: 'staged', stored: storedFor('approve-spec', 'item') } }), 'not-the-entrusted-effect', 'entrust-target');
    },
    'the one effect (CONTROL): the row\'s own pick-option still allows, on an item and on an ask, and so do the O5 and O3 rows\' own effects': () => {
      isAllowed(rule(m, { entrust: { stored: STORED_PICK } }), 'allow', 'act', 'none', 'by-cover');
      isAllowed(rule(m, { entrust: { row: ASK_ROW, answerRow: ASK_ROW, stored: storedFor('pick-option', 'ask') } }), 'allow', 'act', 'none', 'by-cover');
      isAllowed(rule(m, O5_RULE), 'allow', 'act', 'entry:12', 'by-cover');
      isAllowed(rule(m, { ...O3_RULE, entrust: { state: 'staged', stored: { ...storedFor('approve-spec', 'item'), storedClass: 'O3' } } }), 'allow', 'act', 'entrusted:7', 'by-cover');
    },
    'the one effect: a row the predicate refuses is not-the-entrusted-effect, and one it cannot read is unmeasured': () => {
      const refusedRows: readonly EntrustStoredRow[] = [
        { ...STORED_PICK, askMe: 'marked' }, { ...STORED_PICK, itemKind: 'secret' }, { ...STORED_PICK, hasAction: true }, { ...STORED_PICK, itemKind: 'do' },
        { ...STORED_PICK, optionsCount: 0 }, { ...STORED_PICK, storedClass: 'O1' }, { ...STORED_PICK, storedClass: null }, { ...STORED_PICK, storedEffect: null },
        { ...STORED_PICK, storedEffect: 'made-up' }, { ...STORED_PICK, itemKind: 'value', optionsCount: 0 },
      ];
      for (const stored of refusedRows) entrustRefused(rule(m, { entrust: { stored } }), 'not-the-entrusted-effect', 'entrust-target');
      // A batch admits a class-none pick-option, and never an O3 ruling.
      isAllowed(rule(m, { entrust: { stored: { ...STORED_PICK, via: 'batch' } } }), 'allow', 'act', 'none');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { state: 'staged', stored: { ...storedFor('approve-spec', 'item'), via: 'batch' } } }), 'not-the-entrusted-effect', 'entrust-target');
      // The predicate's own unmeasured stays unmeasured: an "Ask me" mark not read, and an item whose kind was not read.
      entrustRefused(rule(m, { entrust: { stored: { ...STORED_PICK, askMe: 'unmeasured' } } }), 'unmeasured', 'entrust-target');
      entrustRefused(rule(m, { entrust: { stored: { ...STORED_PICK, itemKind: null } } }), 'unmeasured', 'entrust-target');
      entrustRefused(rule(m, { entrust: { row: ASK_ROW, answerRow: ASK_ROW, stored: STORED_PICK } }), 'unmeasured', 'entrust-target');
      // A stored row that was not read, or is not of its type, is unmeasured, never an allow.
      for (const stored of ['unmeasured', null, 7, {}, { ...STORED_PICK, itemKind: 'mystery' }, { ...STORED_PICK, hasAction: 'no' }, { ...STORED_PICK, optionsCount: '2' },
        { ...STORED_PICK, optionsCount: Number.NaN }, { ...STORED_PICK, optionsCount: -1 }, { ...STORED_PICK, optionsCount: 1.5 }, { ...STORED_PICK, storedClass: 3 },
        { ...STORED_PICK, askMe: 'no' }, { ...STORED_PICK, askMe: undefined }, { ...STORED_PICK, via: 'tapped' }, { ...STORED_PICK, via: null }]) {
        entrustRefused(rule(m, { entrust: { stored: stored as never } }), 'unmeasured', 'entrust-target');
      }
    },
    'the one effect is read after the row and its revision, and before the ladder': () => {
      const latch = [{ cause: 'act-ceiling-hit', cap: 'advise' as const, known: true }];
      entrustRefused(rule(m, { entrust: { answerRow: { ...ITEM_ROW, revision: 4 }, stored: 'unmeasured' as never } }), 'revision-stale', 'entrust-target');
      entrustRefused(rule(m, { effect: 'link-team', entrust: { latches: latch } }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { entrust: { latches: latch } }), 'entrust-refused:act-ceiling-hit', 'entrust-ladder');
    },
    'the cell runs only for rule-entrusted, and only after the may-carry and ceiling steps': () => {
      // Another act with no entrustment is not cell-refused.
      expect(m.overlordMayAct('rekick-coordinator', null, TARGET, [], facts(), NOW).kind).toBe('allowed');
      // The effect gate and the ceiling answer first.
      isRefused(m.overlordMayAct('rule-entrusted', null, TARGET, [], facts({ answer: ANS }), NOW), 'operator-only', 'may-carry');
      isRefused(m.overlordMayAct('rule-entrusted', 'answer-item', TARGET, [], facts({ answer: ANS }), NOW), 'operator-only', 'may-carry');
      const a = rule(m, { effect: 'approve-spec', facts: { effectCeiling: 'not-asked' } });
      expect(a.kind).toBe('ceiling');
      expect(a.evidence.step).toBe('effect-ceiling');
    },
    // ---- the ladder, failing closed
    'the ladder: a ladder or a latch list that was not read is unmeasured, and so is one not of its type': () => {
      for (const o of [{ ladder: 'unmeasured' }, { latches: 'unmeasured' }, { ladder: null }, { latches: {} }, { latches: 'abc' },
        { ladder: { ...NO_LADDER, binding: 'x' } }, { ladder: { ...NO_LADDER, readBy: undefined } }, { latches: [null] }, { latches: [{ cap: 'advise', known: true }] },
        { ladder: { ...NO_LADDER, binding: [{ cause: 'a', kind: 'condition', cap: 'mystery', reading: 'standing', known: true }] } },
        { ladder: { ...NO_LADDER, binding: [{ kind: 'condition', cap: 'advise', reading: 'standing', known: true }] } },
        { ladder: { ...NO_LADDER, readBy: [{ cause: 'a', reading: 'standing' }] } }]) {
        entrustRefused(rule(m, { entrust: o as never }), 'unmeasured', 'entrust-ladder');
      }
    },
    'the ladder: a binding cause is read through its cap, at or below advise and not above it': () => {
      const entry = (cap: Rung) => ({ cause: 'syn-cond', kind: 'condition' as const, cap, reading: 'standing' as const, known: true });
      for (const cap of ['off', 'chat', 'advise'] as const) {
        entrustRefused(rule(m, { entrust: { ladder: { ...NO_LADDER, binding: [entry(cap)] } } }), 'entrust-refused:syn-cond', 'entrust-ladder');
      }
      expect(rule(m, { entrust: { ladder: { ...NO_LADDER, binding: [entry('full')] } } }).kind).toBe('allowed');
    },
    'the ladder: a binding condition that is unmeasured refuses as a standing one does, and an unknown one is unknown': () => {
      const unread = { cause: 'syn-cond', kind: 'condition' as const, cap: 'advise' as const, reading: 'unmeasured' as const, known: true };
      entrustRefused(rule(m, { entrust: { ladder: { ...NO_LADDER, binding: [unread] } } }), 'entrust-refused:syn-cond', 'entrust-ladder');
      entrustRefused(rule(m, { entrust: { ladder: { ...NO_LADDER, binding: [{ ...unread, known: false }] } } }), 'entrust-refused:unknown', 'entrust-ladder');
    },
    'the ladder: a latch refuses before a binding condition, and a binding condition before a reader': () => {
      const cond = { cause: 'syn-cond', kind: 'condition' as const, cap: 'advise' as const, reading: 'standing' as const, known: true };
      const read = { cause: 'syn-read', reader: 'syn-reader-1' as never, reading: 'standing' as const };
      const ladder = { ...NO_LADDER, binding: [cond], readBy: [read] };
      const latch = [{ cause: 'syn-latch', cap: 'full' as const, known: true }];
      entrustRefused(rule(m, { entrust: { ladder, latches: latch }, refusing: ['syn-reader-1'] }), 'entrust-refused:syn-latch', 'entrust-ladder');
      entrustRefused(rule(m, { entrust: { ladder }, refusing: ['syn-reader-1'] }), 'entrust-refused:syn-cond', 'entrust-ladder');
      entrustRefused(rule(m, { entrust: { ladder: { ...ladder, binding: [] } }, refusing: ['syn-reader-1'] }), 'entrust-refused:syn-read', 'entrust-ladder');
    },
    'D7 (CONTROL): a read-by condition whose reader is placed passing does not refuse, and the same one placed refusing does': () => {
      const read = { cause: 'syn-read', reader: 'syn-reader-1' as never, reading: 'standing' as const };
      const ladder = { ...NO_LADDER, readBy: [read] };
      isAllowed(rule(m, { entrust: { ladder }, refusing: [] }), 'allow', 'act', 'none');
      isAllowed(rule(m, { entrust: { ladder }, refusing: ['syn-reader-2'] }), 'allow', 'act', 'none');
      isAllowed(rule(m, { entrust: { ladder } }), 'allow', 'act', 'none');
      entrustRefused(rule(m, { entrust: { ladder }, refusing: ['syn-reader-1'] }), 'entrust-refused:syn-read', 'entrust-ladder');
      // An unmeasured read-by condition refuses as a standing one does.
      entrustRefused(rule(m, { entrust: { ladder: { ...NO_LADDER, readBy: [{ ...read, reading: 'unmeasured' }] } }, refusing: ['syn-reader-1'] }), 'entrust-refused:syn-read', 'entrust-ladder');
    },
    'D7: over a synthetic cause table, the cell refuses exactly when the hand-written rule says so': () => d7Property(m),
    // ---- isolation, on both installs
    'isolation, one box (measured shared-user): class none and O5 are staged then refused staging-absent, O3 is server-not-isolated': () => {
      const one = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      const base = { facts: { isolation: ISO_SHARED }, entrust: ladderIn(one) };
      entrustRefused(rule(m, base), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O5_RULE, facts: { ...O5_RULE.facts, ...base.facts }, entrust: { ...O5_RULE.entrust, ...base.entrust } }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O3_RULE, ...base }), 'server-not-isolated', 'entrust-isolation');
    },
    'isolation, two boxes (unmeasured): the same, with the word unmeasured': () => {
      const two = realLadder({ conditions: [{ cause: 'shared-user', reading: 'unmeasured' }] });
      const base = { facts: { isolation: ISO_UNREAD }, entrust: ladderIn(two) };
      entrustRefused(rule(m, base), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O5_RULE, facts: { ...O5_RULE.facts, ...base.facts }, entrust: { ...O5_RULE.entrust, ...base.entrust } }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O3_RULE, ...base }), 'unmeasured', 'entrust-isolation');
    },
    'isolation, a measured separate user or host: class none allows with authority none, O5 with entry, O3 is staged then refused staging-absent': () => {
      for (const isolation of [ISO_OK, ISO_HOST]) {
        isAllowed(rule(m, { facts: { isolation } }), 'allow', 'act', 'none', 'by-cover');
        isAllowed(rule(m, { ...O5_RULE, facts: { ...O5_RULE.facts, isolation } }), 'allow', 'act', 'entry:12', 'by-cover');
        entrustRefused(rule(m, { ...O3_RULE, facts: { isolation } }), 'entrust-refused:staging-absent', 'entrust-staging');
      }
    },
    'isolation: an isolation read that is not a measured word, with no cause standing in the ladder, is still not isolated': () => {
      entrustRefused(rule(m, { facts: { isolation: ISO_UNREAD } }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O3_RULE, facts: { isolation: ISO_UNREAD } }), 'unmeasured', 'entrust-isolation');
      entrustRefused(rule(m, { ...O3_RULE, facts: { isolation: ISO_SHARED } }), 'server-not-isolated', 'entrust-isolation');
      entrustRefused(rule(m, { ...O3_RULE, facts: { isolation: { kind: 'mystery' } as never } }), 'unmeasured', 'entrust-isolation');
      entrustRefused(rule(m, { ...O3_RULE, facts: { isolation: null as never } }), 'unmeasured', 'entrust-isolation');
    },
    'isolation: a shared-user cause standing in the ladder is not isolated even when the read says separate': () => {
      const one = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      entrustRefused(rule(m, { entrust: ladderIn(one) }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O3_RULE, entrust: ladderIn(one) }), 'unmeasured', 'entrust-isolation');
    },
    'isolation: an ask is never staged, so on a server not isolated it is refused with the isolation word whatever its class': () => {
      const one = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      const ask: Partial<OpenEntrust> = { row: ASK_ROW, answerRow: ASK_ROW, ...ladderIn(one) };
      entrustRefused(rule(m, { facts: { isolation: ISO_SHARED }, entrust: ask }), 'server-not-isolated', 'entrust-isolation');
      entrustRefused(rule(m, { facts: { isolation: ISO_UNREAD }, entrust: ask }), 'unmeasured', 'entrust-isolation');
      isAllowed(rule(m, { entrust: { row: ASK_ROW, answerRow: ASK_ROW } }), 'allow', 'act', 'none');
    },
    'isolation: a ruling whose class is neither none nor only O5 is not staged on a server not isolated': () => {
      // The one catalogue row a ruling can carry with O5 beside another class is none, so a synthetic O3-and-O5 effect is drawn over
      // a lookup, its row stored as a pick-option the predicate admits: the members the cell reads are the lookup's.
      const o35: ActRowLookup = (k) => (k === 'pick-option' ? lookupSyn('syn-o35') : lookupSyn(k));
      entrustRefused(rule(m, { lookup: o35, facts: { isolation: ISO_SHARED } }), 'server-not-isolated', 'entrust-isolation');
      entrustRefused(rule(m, { effect: 'widen-scope', facts: { isolation: ISO_SHARED } }), 'server-not-isolated', 'entrust-isolation');
      // An effect the catalogue does not hold is no stored effect: the predicate reads the catalogue, never the lookup.
      entrustRefused(rule(m, { effect: 'syn-o35', lookup: lookupSyn, facts: { isolation: ISO_SHARED } }), 'not-the-entrusted-effect', 'entrust-target');
    },
    // ---- staging absent, per lane
    'staging absent, per lane: class none, O5 and O3 are each refused where they would stage, and none is refused at staged': () => {
      const one = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      const shared = { isolation: ISO_SHARED };
      // Where each would stage: class none and O5 on a server not isolated, O3 always before the commit.
      entrustRefused(rule(m, { facts: shared, entrust: ladderIn(one) }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { ...O5_RULE, facts: { ...O5_RULE.facts, ...shared }, entrust: { ...O5_RULE.entrust, ...ladderIn(one) } }), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, O3_RULE), 'entrust-refused:staging-absent', 'entrust-staging');
      entrustRefused(rule(m, { effect: 'widen-scope' }), 'entrust-refused:staging-absent', 'entrust-staging');
      // At the commit re-check nothing stages again: class none allows by none, O5 by its entry, O3 by the entrustment.
      isAllowed(rule(m, { facts: shared, entrust: { ...OPEN_STAGED, ...ladderIn(one) } }), 'allow', 'act', 'none');
      isAllowed(rule(m, { ...O5_RULE, facts: { ...O5_RULE.facts, ...shared }, entrust: { ...O5_RULE.entrust, ...OPEN_STAGED, ...ladderIn(one) } }), 'allow', 'act', 'entry:12');
      isAllowed(rule(m, { ...O3_RULE, entrust: OPEN_STAGED }), 'allow', 'act', 'entrusted:7', 'by-cover');
    },
    // ---- the four edits
    'the four edits: the evidence floor still runs and askOrAct is skipped, together': () => {
      isAllowed(rule(m, { facts: { answer: { ...ANS, askOrAct: 'ask' } } }), 'allow', 'act', 'none');
      isAllowed(rule(m, { facts: { answer: { ...ANS, askOrAct: 'unmeasured' } } }), 'allow', 'act', 'none');
      isRefused(rule(m, { facts: { answer: { ...ANS, askOrAct: 'ask', evidence: 'too-weak' } } }), 'evidence-too-weak', 'evidence');
      isRefused(rule(m, { facts: { answer: { ...ANS, evidence: 'unmeasured' } } }), 'unmeasured', 'evidence');
      isRefused(rule(m, { facts: { answer: { kind: 'not-an-answer' } } }), 'unmeasured', 'evidence');
      // An O3 ruling on inferred evidence comes back evidence-too-weak (§6.3), even at the commit.
      isRefused(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { answer: { ...ANS, evidence: 'too-weak' } } }), 'evidence-too-weak', 'evidence');
    },
    'the four edits: askOrAct is still asked of every other answer kind': () => {
      isRefused(go(m, 'answer-item', 'close-request', { answer: { ...ANS, askOrAct: 'ask' } }), 'ask-is-cheaper', 'ask-or-act');
      isRefused(go(m, 'answer-ask', 'close-request', { answer: { ...ANS, askOrAct: 'unmeasured' } }), 'unmeasured', 'ask-or-act');
      isRefused(go(m, 'pick-option', null, { answer: { ...ANS, askOrAct: 'ask' } }), 'ask-is-cheaper', 'ask-or-act');
    },
    'the four edits: at the commit re-check an O3 ruling mints authority entrusted:<id>, mode act, naming the entrustment': () => {
      for (const effect of ['approve-spec', 'widen-scope']) {
        const a = rule(m, { effect, entrust: { ...OPEN_STAGED, id: 41 } });
        isAllowed(a, 'allow', 'act', 'entrusted:41', 'by-cover');
        expect(a.kind === 'allowed' && a.evidence.path).toEqual({ cover: 'entrusted', id: 41 });
        expect(a.kind === 'allowed' && a.allow.act).toBe('rule-entrusted');
        expect(a.kind === 'allowed' && a.allow.effect).toBe(effect);
      }
      // Under a proposal cell it is staged as a proposal, under an armed cell live or shadow, as any allow is.
      isAllowed(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { cell: 'proposal' } }), 'staged', 'proposal', 'entrusted:7');
      isAllowed(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { cell: 'armed', armedLive: false } }), 'allow', 'shadow', 'entrusted:7');
    },
    'the four edits: the entrusted cover is allowed only where the class and the row both take it': () => {
      // The covers read the decider's lookup: a row stored as approve-spec, which the predicate admits, carried over a lookup that
      // gives approve-spec a synthetic row. An O3 row that lists no entrusted cover, and an O5 row that does: neither is covered.
      const as = (k: string): ActRowLookup => (x) => (x === 'approve-spec' ? lookupEnt(k) : lookupEnt(x));
      const staged = { ...OPEN_STAGED, statedMembers: [] };
      isRefused(rule(m, { ...O3_RULE, lookup: as('syn-o3'), entrust: staged }), 'operator-only', 'covers');
      isRefused(rule(m, { ...O3_RULE, lookup: as('syn-ent-o5'), entrust: staged }), 'operator-only', 'covers');
      isAllowed(rule(m, { ...O3_RULE, lookup: as('syn-ent-o3'), entrust: staged }), 'allow', 'act', 'entrusted:7');
      // In the catalogue itself the predicate refuses them first: approve-dod takes no entrusted cover, and accept-limit no cover.
      entrustRefused(rule(m, { effect: 'approve-dod', entrust: OPEN_STAGED }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { effect: 'accept-limit', entrust: OPEN_STAGED }), 'not-the-entrusted-effect', 'entrust-target');
      // A synthetic effect is no stored effect at all: the predicate reads the catalogue, never the lookup.
      entrustRefused(rule(m, { effect: 'syn-ent-o3', lookup: lookupEnt, entrust: OPEN_STAGED }), 'not-the-entrusted-effect', 'entrust-target');
    },
    'the four edits: a grant, a command or a request offered with rule-entrusted adds no path and is not read': () => {
      const offered: Partial<MayActFacts> = { command: CMD, request: REQ, grantFacts: GF };
      // At handed an O3 ruling is refused by the cell, whatever is offered; at staged it is the entrustment that allows, never them.
      entrustRefused(rule(m, { ...O3_RULE, facts: offered, grants: [grant('approve-spec')] }), 'entrust-refused:staging-absent', 'entrust-staging');
      const a = rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: offered, grants: [grant('approve-spec')] });
      isAllowed(a, 'allow', 'act', 'entrusted:7', 'by-cover');
      // Class none stays on its one path: a request is not a path for it either.
      isAllowed(rule(m, { facts: offered }), 'allow', 'act', 'none', 'by-cover');
      // Offered values that are not of their types are not read, so they cannot refuse or throw.
      const garbage: Partial<MayActFacts> = { command: 7 as never, request: 'x' as never };
      isAllowed(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: garbage, grants: 'abc' as never }), 'allow', 'act', 'entrusted:7');
      isAllowed(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, grants: [null, 7] as never }), 'allow', 'act', 'entrusted:7');
      // With no entrustment a grant does not carry a ruling.
      entrustRefused(rule(m, { ...O3_RULE, whole: { kind: 'none' }, facts: offered, grants: [grant('approve-spec')] }), 'entrustment-ended', 'entrust-target');
    },
    'the four edits: a ruling\'s grants are dropped, so grants that are not a list cannot turn its refusal into unmeasured (review 5210 F1)': () => {
      // On inferred evidence the entrustment's own path refuses evidence-too-weak. Were the grants read, a list that is not one
      // would be an unread cover, and the answer unmeasured at the covers step.
      const weak: Partial<MayActFacts> = { answer: { ...ANS, evidence: 'too-weak' } };
      for (const grants of ['abc', 7, null, [null], [{ id: 'x' }]]) {
        isRefused(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: weak, grants: grants as never }), 'evidence-too-weak', 'evidence');
      }
    },
    'the four edits: a ruling is offered no command, request or grant path, so none of them can allow it (review 5210 F2)': () => {
      // A live command for this proposal would allow an O3 act on its own path without the answer's evidence; a ruling on inferred
      // evidence stays refused, because its one path is the entrustment's.
      const weak: Partial<MayActFacts> = { answer: { ...ANS, evidence: 'too-weak' } };
      isRefused(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { ...weak, command: CMD } }), 'evidence-too-weak', 'evidence');
      isRefused(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { ...weak, request: REQ } }), 'evidence-too-weak', 'evidence');
      isRefused(rule(m, { ...O3_RULE, entrust: OPEN_STAGED, facts: { ...weak, grantFacts: GF }, grants: [grant('approve-spec')] }), 'evidence-too-weak', 'evidence');
    },
    'the four edits: a stated entry is still offered to a ruling, beside the entrustment': () => {
      isAllowed(rule(m, O5_RULE), 'allow', 'act', 'entry:12', 'by-cover');
      isRefused(rule(m, { ...O5_RULE, facts: { answer: ANS } }), 'operator-only', 'covers');
      isRefused(rule(m, { ...O5_RULE, facts: { statedEntry: { ...ENTRY, subjectMatches: false } } }), 'operator-only', 'covers');
    },
    'the four edits: the entrusted cover is never offered to another act kind': () => {
      const en: Partial<MayActFacts> = { entrust: { ...OPEN, state: 'staged' }, answer: ANS };
      isRefused(go(m, 'approve-spec', null, en), 'operator-only', 'covers');
      isRefused(go(m, 'widen-scope', null, en), 'operator-only', 'covers');
      isRefused(go(m, 'answer-item', 'widen-scope', en), 'operator-only', 'covers');
      isRefused(go(m, 'answer-ask', 'approve-spec', en), 'operator-only', 'covers');
      isRefused(go(m, 'relay', 'widen-scope', en), 'operator-only', 'covers');
      // Another act on class none is not touched by a ruling's entrustment, and never takes its path.
      isAllowed(go(m, 'pick-option', null, en), 'allow', 'act', 'none');
    },
    // ---- C81
    'C81: a goals subject that is not goals, or keeps the definition of done, goes on': () => {
      for (const goalsSubject of ['not-goals', 'keeps-the-definition-of-done'] as const) isAllowed(rule(m, { entrust: { goalsSubject } }), 'allow', 'act', 'none');
    },
    'C81: a subject that changes the definition of done or the pin is operator-only:change-goal, on any effect': () => {
      const goalsSubject = 'changes-the-definition-of-done-or-pin';
      entrustRefused(rule(m, { entrust: { goalsSubject } }), 'operator-only:change-goal', 'entrust-subject');
      entrustRefused(rule(m, { effect: 'widen-scope', entrust: { goalsSubject, state: 'staged' } }), 'operator-only:change-goal', 'entrust-subject');
      entrustRefused(rule(m, { ...O5_RULE, entrust: { ...O5_RULE.entrust, goalsSubject } }), 'operator-only:change-goal', 'entrust-subject');
    },
    'C81: an unmeasured subject, and a word this build does not know, are unmeasured': () => {
      for (const goalsSubject of ['unmeasured', 'mystery', '', 'constructor', 7, null]) {
        entrustRefused(rule(m, { entrust: { goalsSubject: goalsSubject as never } }), 'unmeasured', 'entrust-subject');
      }
    },
    // ---- members
    'members: a stated or added member outside the effect\'s own members is operator-only:<member>': () => {
      entrustRefused(rule(m, { entrust: { statedMembers: ['O3'] } }), 'operator-only:O3', 'entrust-subject');
      entrustRefused(rule(m, { entrust: { addedMembers: ['O1'] } }), 'operator-only:O1', 'entrust-subject');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { statedMembers: ['O3', 'O5'] } }), 'operator-only:O5', 'entrust-subject');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { addedMembers: ['O2'] } }), 'operator-only:O2', 'entrust-subject');
      entrustRefused(rule(m, { ...O5_RULE, entrust: { statedMembers: ['O5', 'O3'] } }), 'operator-only:O3', 'entrust-subject');
      // The first stray is named: the stated list before the added one.
      entrustRefused(rule(m, { entrust: { statedMembers: ['O4'], addedMembers: ['O1'] } }), 'operator-only:O4', 'entrust-subject');
    },
    'members: members within the effect\'s own go on, stated or added': () => {
      isAllowed(rule(m, O5_RULE), 'allow', 'act', 'entry:12');
      isAllowed(rule(m, { ...O5_RULE, entrust: { statedMembers: ['O5'], addedMembers: ['O5'] } }), 'allow', 'act', 'entry:12');
      isAllowed(rule(m, { ...O3_RULE, entrust: { ...OPEN_STAGED, statedMembers: ['O3'], addedMembers: ['O3'] } }), 'allow', 'act', 'entrusted:7');
    },
    'members: an unread list, or an unknown member in either, is unmeasured, never an allow': () => {
      for (const o of [{ statedMembers: 'unmeasured' }, { addedMembers: 'unmeasured' }, { statedMembers: ['unknown'] }, { addedMembers: ['unknown'] },
        { statedMembers: [] , addedMembers: ['O3', 'unknown'] }, { statedMembers: ['O9'] }, { addedMembers: [3] }, { statedMembers: {} }, { addedMembers: null }]) {
        entrustRefused(rule(m, { entrust: o as never }), 'unmeasured', 'entrust-subject');
      }
    },
    'members: an O3 ask is never answered: the predicate refuses it first, and the cell\'s own step after it': () => {
      const ask: Partial<OpenEntrust> = { row: ASK_ROW, answerRow: ASK_ROW, state: 'staged' };
      // An ask is entrustable only as class none with pick-option, so an O3 effect on one is not the entrusted effect.
      entrustRefused(rule(m, { ...O3_RULE, entrust: ask }), 'not-the-entrusted-effect', 'entrust-target');
      entrustRefused(rule(m, { effect: 'widen-scope', entrust: ask }), 'not-the-entrusted-effect', 'entrust-target');
      isAllowed(rule(m, { entrust: ask }), 'allow', 'act', 'none');
      // The cell's own step holds where the decider's lookup gives the stored pick-option an O3 member (the catalogue does not).
      const o3: ActRowLookup = (k) => (k === 'pick-option' ? lookupEnt('syn-ent-o3') : lookupEnt(k));
      entrustRefused(rule(m, { lookup: o3, entrust: ask }), 'operator-only:O3', 'entrust-subject');
      isAllowed(rule(m, { lookup: o3, entrust: { state: 'staged' } }), 'allow', 'act', 'entrusted:7');
    },
    'members: an unknown class among the effect\'s own is covered by nothing': () => {
      const unknownClass: ActRowLookup = (k) => (k === 'pick-option' ? lookupSyn('syn-unknown-class') : lookupSyn(k));
      isRefused(rule(m, { lookup: unknownClass, entrust: OPEN_STAGED }), 'operator-only', 'covers');
      entrustRefused(rule(m, { effect: 'syn-unknown-class', lookup: lookupSyn, entrust: OPEN_STAGED }), 'not-the-entrusted-effect', 'entrust-target');
    },
    // ---- the order of the cell's steps
    'the cell\'s order: target, ladder, isolation, subject, staging': () => {
      const shared = realLadder({ conditions: [{ cause: 'shared-user', reading: 'standing' }] });
      const all: Partial<OpenEntrust> = { ...ladderIn(shared), goalsSubject: 'changes-the-definition-of-done-or-pin', statedMembers: ['O1'] };
      const f = { isolation: ISO_SHARED };
      entrustRefused(rule(m, { ...O3_RULE, facts: f, entrust: { ...all, state: 'ruled' } }), 'entrustment-ended', 'entrust-target');
      entrustRefused(rule(m, { ...O3_RULE, facts: f, entrust: { ...all, stored: STORED_PICK } }), 'not-the-entrusted-effect', 'entrust-target');
      const latch = { latches: [{ cause: 'mystery-latch', cap: 'full' as const, known: false }] };
      entrustRefused(rule(m, { ...O3_RULE, facts: f, entrust: { ...all, ...latch } }), 'entrust-refused:unknown', 'entrust-ladder');
      entrustRefused(rule(m, { ...O3_RULE, facts: f, entrust: all }), 'server-not-isolated', 'entrust-isolation');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { ...all, ladder: NO_LADDER } }), 'operator-only:change-goal', 'entrust-subject');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { ...all, ladder: NO_LADDER, goalsSubject: 'not-goals' } }), 'operator-only:O1', 'entrust-subject');
      entrustRefused(rule(m, { ...O3_RULE, entrust: { ...all, ladder: NO_LADDER, goalsSubject: 'not-goals', statedMembers: [] } }), 'entrust-refused:staging-absent', 'entrust-staging');
    },
    // ---- the cell's own refusals are an answer arm of their own
    'the answer: an entrust-refused answer ranks 0, with the same rank as any refusal': () => {
      const a = rule(m, { whole: { kind: 'none' } });
      expect(a.kind).toBe('entrust-refused');
      expect(m.mayActRank(a as never)).toBe(0);
      expect(m.mayActRank({ kind: 'entrust-refused' })).toBe(0);
      expect(m.mayActRank({ kind: 'refused', word: 'defer' })).toBe(1);
    },
    'the answer: the five cell steps sit between effect-ceiling and covers, in order': () => {
      const steps = m.MAY_ACT_STEPS;
      const at = steps.indexOf('effect-ceiling');
      expect(steps.slice(at, at + 7)).toEqual(['effect-ceiling', 'entrust-target', 'entrust-ladder', 'entrust-isolation', 'entrust-subject', 'entrust-staging', 'covers']);
    },
    'the kebab guard admits the cell\'s words from their homes and refuses a foreign one': () => {
      for (const w of ['entrust-target', 'entrust-staging', 'entrustment-ended', 'not-the-entrusted-row', 'not-the-entrusted-effect', 'revision-stale', 'entrust-refused', 'staging-absent', 'unknown',
        'not-goals', 'keeps-the-definition-of-done', 'changes-the-definition-of-done-or-pin', 'change-goal']) expect(m.isMayActKebab(w), w).toBe(true);
      for (const w of ['entrust-nothing', 'staging-present', 'changes-the-goal']) expect(m.isMayActKebab(w), w).toBe(false);
    },
    // ---- the properties
    'D4 (the decider): over every effect and both row kinds an entrusted ruling never covers what no entrustment may': () => d4Decider(m),
    'D4 (the predicate): over every row shape the predicate never admits what no entrustment may': () => d4Predicate(),
    'D4: only CLASS_COVERS.O3, approve-spec and widen-scope hold entrusted, compared with main\'s table written out': () => {
      for (const c of OVERLORD_CLASSES) {
        expect([...CLASS_COVERS[c]].filter((k) => k !== 'entrusted'), c).toEqual(MAIN_CLASS_COVERS[c]);
        expect(CLASS_COVERS[c].includes('entrusted'), c).toBe(c === 'O3');
      }
      const holders = OVERLORD_ACT_KIND_LIST.filter((k) => OVERLORD_ACT_KINDS[k].covers.includes('entrusted'));
      expect(holders).toEqual(['approve-spec', 'widen-scope']);
    },
    'D4: a ruling\'s entrusted authority is minted only at the cell\'s commit re-check, for an O3 member': () => {
      const seen: string[] = [];
      for (const c of entrustDrawnCalls()) {
        const a = run(m, c);
        if (a.kind !== 'allowed') continue;
        if (a.allow.authority.kind === 'entrusted') {
          seen.push(c.act);
          const en = c.facts.entrust as OpenEntrust;
          expect(c.act).toBe('rule-entrusted');
          expect(en.state).toBe('staged');
          expect(a.allow.authority.id).toBe(en.id);
          expect(effectiveClasses(c.act, c.effect, c.lookup ?? actRow).map((x) => x.member)).toEqual(['O3']);
        }
      }
      expect(seen.length).toBeGreaterThanOrEqual(3); // the draw is seeded and reaches it a few times; the named cases pin it by hand
    },
    'D4: adding a member to the stated or the added set never raises an answer, so never turns a refusal into an allow': () => entrustMonotoneCase(m),
    'the drawn entrustment calls: 2500 draws over every arm of the cell equal the oracle': () => entrustDrawnCase(m),
    // The rung words the cell shares with the ladder: the cell reads the ladder's answer, never a second list of causes.
    'the cell reads causes from the ladder\'s answer: a cause no table holds is named as it stands': () => {
      const entry = { cause: 'a-cause-no-table-holds', kind: 'condition' as const, cap: 'chat' as const, reading: 'standing' as const, known: true };
      entrustRefused(rule(m, { entrust: { ladder: { ...NO_LADDER, binding: [entry] } } }), 'entrust-refused:a-cause-no-table-holds', 'entrust-ladder');
    },
  };
}

/** The cell's cases (plan Task 3): Table 2e, D7, the isolation step on both installs, the four edits, C81, D4 and the drawn calls. */
export function entrustCellCases(m: MayActModule): Record<string, SuiteCase> {
  return { ...table2e(m), ...entrustNamed(m) };
}

// ------------------------------------------------------------------------------------------------------------- grantCovers

const GKIND = 'widen-scope';
const gc = (m: MayActModule, g: GrantFact, o: { kind?: string; target?: ActTarget; gf?: MayActFacts['grantFacts']; now?: number } = {}): string =>
  m.grantCovers(g, o.kind ?? GKIND, o.target ?? TARGET, facts({ grantFacts: o.gf === undefined ? GF : o.gf }), o.now ?? NOW).kind;

/** `grantCovers`, the grant test of C26: every check, every unread fact, and the order of a failing and an unread one. */
export function grantCoversCases(m: MayActModule): Record<string, SuiteCase> {
  const g = (o: Partial<GrantFact> = {}): GrantFact => grant(GKIND, o);
  return {
    'a live grant in scope, before its expiry, with no conditions covers': () => expect(gc(m, g())).toBe('covers'),
    'a state other than live does not cover': () => { for (const state of ['shadow', 'suspended', 'revoked', 'expired'] as const) expect(gc(m, g({ state })), state).toBe('no'); },
    'a grant suspended now does not cover': () => expect(gc(m, g(), { gf: { ...GF, suspendedNow: [21] } })).toBe('no'),
    'a grant suspended now is not confused with another id': () => expect(gc(m, g(), { gf: { ...GF, suspendedNow: [22] } })).toBe('covers'),
    'a grant for another kind does not cover': () => expect(gc(m, g(), { kind: 'approve-spec' })).toBe('no'),
    'a target with no programme, another programme or another incarnation does not cover': () => {
      expect(gc(m, g(), { target: { programme: null, startedBy: null } })).toBe('no');
      expect(gc(m, g(), { target: { programme: { id: 4, incarnation: 2 }, startedBy: 'operator' } })).toBe('no');
      expect(gc(m, g(), { target: { programme: { id: 3, incarnation: 1 }, startedBy: 'operator' } })).toBe('no');
    },
    'now equal to expiresAt does not cover, one less does': () => {
      expect(gc(m, g({ expiresAt: NOW }))).toBe('no');
      expect(gc(m, g({ expiresAt: NOW + 1 }))).toBe('covers');
      expect(gc(m, g({ expiresAt: NOW - 1 }))).toBe('no');
    },
    'operator-started-only: operator covers, overlord and none do not, unmeasured is unread': () => {
      const c = g({ conditions: [{ kind: 'operator-started-only' }] });
      const t = (startedBy: ActTarget['startedBy']): ActTarget => ({ programme: TARGET.programme, startedBy });
      expect(gc(m, c, { target: t('operator') })).toBe('covers');
      expect(gc(m, c, { target: t('overlord') })).toBe('no');
      expect(gc(m, c, { target: t(null) })).toBe('no');
      expect(gc(m, c, { target: t('unmeasured') })).toBe('unmeasured');
    },
    'max-per-day: under n covers, at n and over do not, absent or unmeasured is unread': () => {
      const c = g({ conditions: [{ kind: 'max-per-day', n: 3 }] });
      const gf = (u: Record<number, number | 'unmeasured'>): MayActFacts['grantFacts'] => ({ ...GF, usesToday: u });
      expect(gc(m, c, { gf: gf({ 21: 0 }) })).toBe('covers');
      expect(gc(m, c, { gf: gf({ 21: 2 }) })).toBe('covers');
      expect(gc(m, c, { gf: gf({ 21: 3 }) })).toBe('no');
      expect(gc(m, c, { gf: gf({ 21: 9 }) })).toBe('no');
      expect(gc(m, c, { gf: gf({}) })).toBe('unmeasured');
      expect(gc(m, c, { gf: gf({ 21: 'unmeasured' }) })).toBe('unmeasured');
      expect(gc(m, c, { gf: gf({ 22: 9 }) })).toBe('unmeasured');
    },
    'model-class: equal covers, another does not, unmeasured is unread': () => {
      const c = g({ conditions: [{ kind: 'model-class', modelClass: 'class-a' }] });
      expect(gc(m, c, { gf: { ...GF, modelClass: 'class-a' } })).toBe('covers');
      expect(gc(m, c, { gf: { ...GF, modelClass: 'class-b' } })).toBe('no');
      expect(gc(m, c, { gf: { ...GF, modelClass: 'unmeasured' } })).toBe('unmeasured');
    },
    'only-when-recommended-by-coordinator: true covers, false does not, unmeasured is unread': () => {
      const c = g({ conditions: [{ kind: 'only-when-recommended-by-coordinator' }] });
      expect(gc(m, c, { gf: { ...GF, recommendedByCoordinator: true } })).toBe('covers');
      expect(gc(m, c, { gf: { ...GF, recommendedByCoordinator: false } })).toBe('no');
      expect(gc(m, c, { gf: { ...GF, recommendedByCoordinator: 'unmeasured' } })).toBe('unmeasured');
    },
    'a condition of a kind this build does not know cannot say: unmeasured, never a cover, whatever the recommendation (review 4213 F2)': () => {
      const c = g({ conditions: [{ kind: 'suspend-on-holiday' } as unknown as GrantFact['conditions'][number]] });
      expect(gc(m, c, { gf: { ...GF, recommendedByCoordinator: true } })).toBe('unmeasured');
      expect(gc(m, c, { gf: { ...GF, recommendedByCoordinator: false } })).toBe('unmeasured');
      expect(gc(m, g({ conditions: [...c.conditions], state: 'revoked' }))).toBe('no');
    },
    'a cast value in the grant facts cannot say: a recommendation or a use count outside its type is unmeasured (review 4224)': () => {
      const rec = g({ conditions: [{ kind: 'only-when-recommended-by-coordinator' }] });
      expect(gc(m, rec, { gf: { ...GF, recommendedByCoordinator: 'yes' as never } })).toBe('unmeasured');
      const uses = g({ conditions: [{ kind: 'max-per-day', n: 3 }] });
      expect(gc(m, uses, { gf: { ...GF, usesToday: { 21: '1' as never } } })).toBe('unmeasured');
    },
    'a condition kind that cannot be turned into text is still unmeasured, never a throw (review 4224 F3)': () => {
      for (const kind of [Symbol('cast'), Object.create(null) as object]) {
        const c = g({ conditions: [{ kind } as unknown as GrantFact['conditions'][number]] });
        let v: string | undefined;
        expect(() => { v = gc(m, c); }, String(typeof kind)).not.toThrow();
        expect(v).toBe('unmeasured');
      }
    },
    'a fact list that is not a list of its type cannot say: suspended grants and conditions (review 4231 F-C)': () => {
      const odd = <T>(v: unknown): T => v as T;
      for (const s of ['', 'abc', null, {}, 21, ['21'], [21, '22']]) {
        let v: string | undefined;
        expect(() => { v = gc(m, g(), { gf: { ...GF, suspendedNow: odd(s) } }); }, String(s)).not.toThrow();
        expect(v, JSON.stringify(s)).toBe('unmeasured');
      }
      for (const conditions of ['', 'x', null, {}, 5, [null], ['operator-started-only']]) {
        let v: string | undefined;
        expect(() => { v = gc(m, g({ conditions: odd(conditions) })); }, String(conditions)).not.toThrow();
        expect(v, JSON.stringify(conditions)).toBe('unmeasured');
        expect(gc(m, g({ conditions: odd(conditions), state: 'revoked' })), JSON.stringify(conditions)).toBe('no');
      }
      expect(gc(m, g(), { gf: { ...GF, suspendedNow: [22, 23] } })).toBe('covers');
    },
    'grant facts, a scope or a target programme that is not of its type cannot say, never a throw (review 4231 F-C, M-5)': () => {
      const odd = <T>(v: unknown): T => v as T;
      const said = (f: () => string): string => {
        let v: string | undefined;
        expect(() => { v = f(); }).not.toThrow();
        return v!;
      };
      for (const gf of [7, 'x', true]) expect(said(() => gc(m, g(), { gf: odd(gf) })), String(gf)).toBe('unmeasured');
      // Grant facts left undefined, called directly (the `gc` helper reads a missing value as its default).
      expect(said(() => m.grantCovers(g(), GKIND, TARGET, facts({ grantFacts: odd(undefined) }), NOW).kind)).toBe('unmeasured');
      for (const scope of [null, undefined, 'p', { programme: '3', incarnation: '2' }, { programme: 3 }]) {
        expect(said(() => gc(m, g({ scope: odd(scope) }))), JSON.stringify(scope)).toBe('unmeasured');
      }
      // Two casts that would be equal as text: neither is a number, so neither is compared.
      const textual = odd<ActTarget>({ programme: { id: '3', incarnation: '2' }, startedBy: 'operator' });
      expect(said(() => gc(m, g({ scope: odd({ programme: '3', incarnation: '2' }) }), { target: textual }))).toBe('unmeasured');
      // Called directly, so a `null` target is passed as it is (the `gc` helper reads a missing target as its default).
      const direct = (grantRow: GrantFact, target: unknown): string => m.grantCovers(grantRow, GKIND, odd(target), facts({ grantFacts: GF }), NOW).kind;
      for (const target of [null, 'p', { programme: undefined, startedBy: 'operator' }, { programme: { id: '3', incarnation: 2 }, startedBy: 'operator' }]) {
        expect(said(() => direct(g(), target)), JSON.stringify(target)).toBe('unmeasured');
      }
      // Who started it, read from a `null` target, is not the operator: a `no`, which beats the unread programme, and no throw.
      expect(said(() => direct(g({ conditions: [{ kind: 'operator-started-only' }] }), null))).toBe('no');
    },
    'an expiry, a clock, a limit or a model class not of its type cannot say (review 4231 M-2)': () => {
      const odd = <T>(v: unknown): T => v as T;
      for (const expiresAt of ['1e20', null, '999999999']) expect(gc(m, g({ expiresAt: odd(expiresAt) })), String(expiresAt)).toBe('unmeasured');
      // Called directly, so a `null` clock is passed as it is.
      for (const now of ['5', null]) expect(m.grantCovers(g(), GKIND, TARGET, facts({ grantFacts: GF }), odd(now)).kind, String(now)).toBe('unmeasured');
      expect(gc(m, g({ conditions: [{ kind: 'max-per-day', n: odd('5') }] }), { gf: { ...GF, usesToday: { 21: 1 } } })).toBe('unmeasured');
      for (const usesToday of [null, 'abc', 7]) {
        let v: string | undefined;
        expect(() => { v = gc(m, g({ conditions: [{ kind: 'max-per-day', n: 3 }] }), { gf: { ...GF, usesToday: odd(usesToday) } }); }).not.toThrow();
        expect(v, String(usesToday)).toBe('unmeasured');
      }
      const model = (want: unknown, have: unknown): string =>
        gc(m, g({ conditions: [{ kind: 'model-class', modelClass: odd(want) }] }), { gf: { ...GF, modelClass: odd(have) } });
      expect(model(undefined, undefined)).toBe('unmeasured');
      expect(model(5, 5)).toBe('unmeasured');
      expect(model('class-a', 5)).toBe('unmeasured');
      expect(model(5, 'class-a')).toBe('unmeasured');
      expect(model('class-a', 'class-a')).toBe('covers');
    },
    'every condition must hold: one that fails among holding ones is no': () => {
      const c = g({ conditions: [{ kind: 'operator-started-only' }, { kind: 'model-class', modelClass: 'class-a' }, { kind: 'only-when-recommended-by-coordinator' }, { kind: 'max-per-day', n: 2 }] });
      const gf = { ...GF, usesToday: { 21: 1 } };
      expect(gc(m, c, { gf })).toBe('covers');
      expect(gc(m, c, { gf: { ...gf, modelClass: 'class-b' } })).toBe('no');
      expect(gc(m, c, { gf: { ...gf, recommendedByCoordinator: false } })).toBe('no');
      expect(gc(m, c, { gf: { ...gf, usesToday: { 21: 2 } } })).toBe('no');
      expect(gc(m, c, { gf, target: { programme: TARGET.programme, startedBy: 'overlord' } })).toBe('no');
    },
    'grant facts that were not gathered are unmeasured, with or without conditions': () => {
      expect(gc(m, g(), { gf: null })).toBe('unmeasured');
      expect(gc(m, g({ conditions: [{ kind: 'max-per-day', n: 1 }, { kind: 'model-class', modelClass: 'class-a' }, { kind: 'only-when-recommended-by-coordinator' }] }), { gf: null })).toBe('unmeasured');
    },
    'a failing check beats an unread one, whichever comes first': () => {
      expect(gc(m, g({ state: 'shadow' }), { gf: null })).toBe('no');
      expect(gc(m, g({ expiresAt: NOW }), { gf: null })).toBe('no');
      expect(gc(m, g({ conditions: [{ kind: 'max-per-day', n: 1 }, { kind: 'model-class', modelClass: 'class-a' }] }), { gf: { ...GF, modelClass: 'class-b', usesToday: {} } })).toBe('no');
      expect(gc(m, g({ conditions: [{ kind: 'model-class', modelClass: 'class-a' }, { kind: 'max-per-day', n: 1 }] }), { gf: { ...GF, modelClass: 'class-b', usesToday: {} } })).toBe('no');
      expect(gc(m, g({ conditions: [{ kind: 'operator-started-only' }] }), { target: { programme: TARGET.programme, startedBy: 'unmeasured' }, gf: { ...GF, suspendedNow: [21] } })).toBe('no');
      expect(gc(m, g(), { kind: 'approve-spec', gf: null })).toBe('no');
      expect(gc(m, g(), { target: { programme: null, startedBy: null }, gf: null })).toBe('no');
    },
  };
}

// --------------------------------------------------------------------------------------------------------- mutant sets

const DECIDER_TS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/coord/overlordMayAct.ts');

/** `overlordMayAct`'s mutants: one per step's comparison, per cover's fact, per binding field and per allow rule (plan §8, F13;
 *  the plan's least was 24). */
export const MAY_ACT_SET: MutantSet<MayActModule> = {
  modulePath: DECIDER_TS, suite: (m) => ({ ...mayActCases(m), ...entrustCellCases(m) }),
  mutants: [
    // 1. what it may carry
    { id: 'D1 a carrier carries a carrier', old: '    if (e.carrier) return', new: '    if (false) return' },
    { id: 'D2 a carrier carries the server\'s act', old: "    if (e.actor === 'server') return", new: '    if (false) return' },
    { id: 'D3 a listed row carries anything', old: '  if (!row.mayCarry.includes(effect)) return', new: '  if (false) return' },
    { id: 'D4 a listed effect the lookup lacks is carried', old: '  if (lookup(effect) === null) return', new: '  if (false) return' },
    // 2. the effect's ceiling
    { id: 'D5 a counted effect not asked passes', old: "    if (effRow !== null && effRow.ceiling.kind === 'counted') {", new: '    if (false) {' },
    { id: 'D6 a refusing verdict is ignored', old: '  } else if ((ec as { readonly pass: unknown }).pass !== true) {', new: '  } else if (false) {' },
    { id: 'D68 a verdict read as passing unless false (review 4224)', old: '.pass !== true) {', new: '.pass === false) {' },
    // 3. covers
    { id: 'D7 CLASS_COVERS ignored', old: '    if (!CLASS_COVERS[m.member].includes(kind)) return', new: '    if (false) return' },
    { id: 'D8 the row\'s covers ignored', old: '    if (!rowOf(m).covers.includes(kind)) return', new: '    if (false) return' },
    { id: 'D9 an inactive entry covers', old: 'const holds = e.active === true && e.stated === true', new: 'const holds = e.stated === true' },
    { id: 'D10 an entry with another subject covers', old: '\n      && e.subjectMatches === true;', new: ';' },
    { id: 'D69 an entry boolean read as truthy (review 4224)', old: 'const holds = e.active === true &&', new: 'const holds = !!e.active &&' },
    { id: 'D11 an overlord request covers', old: ": r.origin !== 'operator' ? {", new: ': false ? {' },
    { id: 'D12 an unread naming reads as named', old: ": { kind: 'unmeasured', fact: said`whether request ${r.id} names the target` } });", new: ': COVERS });' },
    { id: 'D13 a request not naming the target covers', old: ": names === true ? numbered(r.id, 'the request') : names === false ? {", new: ": names === true || names === false ? numbered(r.id, 'the request') : names === false ? {" },
    { id: 'D14 a command not live covers', old: ': c.live !== true ? {', new: ': false ? {' },
    { id: 'D70 a live of another type read as live (review 4224)', old: ': c.live !== true ? {', new: ': !c.live ? {' },
    { id: 'D15 a command for another proposal covers', old: ': c.forThisProposal !== true ? {', new: ': false ? {' },
    { id: 'D71 a proposal match of another type read as a match (review 4224)', old: ': c.forThisProposal !== true ? {', new: ': !c.forThisProposal ? {' },
    { id: 'D16 a command whose targets moved reads as unread, not as no (review 4231 M-6)', old: ": moved === true ? { kind: 'no'", new: ": false ? { kind: 'no'" },
    { id: 'D17 an unread command reads as unmoved', old: ": { kind: 'unmeasured', fact: said`whether command ${c.id}'s targets moved` } });", new: ': COVERS });' },
    { id: 'D18 no path and an unread cover is operator-only', old: "return unread !== null ? refused('unmeasured', ev('covers', null, said`${unread} is unmeasured`))\n", new: "return false ? refused('unmeasured', ev('covers', null, said`${unread} is unmeasured`))\n" },
    // 4 to 7. identity, isolation, the cell, the arming
    { id: 'D19 the effect\'s least ignored', old: '  if (effRow !== null) need = strongest(need, effRow.leastStrength);', new: '' },
    { id: 'D20 the grant\'s least ignored', old: '  if (grant !== null) need = strongest(need, grant.leastStrength);', new: '' },
    { id: 'D21 identity not checked', old: '  if (!strengthAtLeast(facts.caller, need)) return', new: '  if (false) return' },
    { id: 'D22 isolation skipped on the command path', old: '  if (onGrant || onCommand) {', new: '  if (onGrant) {' },
    { id: 'D23 an unmeasured isolation passes', old: "    if (iso.kind !== 'measured' || !ISOLATED_WORDS.includes(iso.word)) {", new: '    if (false) {' },
    { id: 'D24 an unmeasured isolation read as shared-user', old: "return no('unmeasured', 'isolation', said`the isolation read is ${what}`", new: "return no('server-not-isolated', 'isolation', said`the isolation read is ${what}`" },
    { id: 'D25 a shared-user server passes', old: "    if (iso.kind === 'measured' && iso.word === 'shared-user') return", new: '    if (false) return' },
    { id: 'D72 an isolation of an unknown kind passes (review 4224)', old: "if (iso.kind !== 'measured' ||", new: "if (iso.kind === 'unmeasured' ||" },
    { id: 'D73 an isolation word this build does not know passes (review 4224)', old: ' || !ISOLATED_WORDS.includes(iso.word)) {', new: ') {' },
    { id: 'D74 an unknown cell passes (review 4224)', old: '  if (!PASSING_CELLS.includes(facts.cell)) return', new: '  if (false) return' },
    { id: 'D26 by-grant lets every path on', old: "  if (facts.cell === 'by-grant' && !onGrant && !onCommand) return", new: '  if (false) return' },
    { id: 'D27 an unread arming reads as live', old: "  if (facts.cell === 'armed' && armedLive !== true && armedLive !== false) return", new: '  if (false) return' },
    { id: 'D28 the arming read after the blind check', old: "  if (facts.cell === 'armed' && armedLive !== true && armedLive !== false) return no('unmeasured', 'arming', 'whether the kind is armed is unmeasured');\n", new: '' },
    { id: 'D75 an arming of another type read as shadow (review 4224)', old: 'armedLive !== true && armedLive !== false) return', new: "armedLive === 'unmeasured') return" },
    { id: 'D76 the answer kind read in the negative form (review 4224 F2)', old: "    if (a.kind !== 'answer') return no('unmeasured', 'evidence',", new: "    if (false) return no('unmeasured', 'evidence'," },
    { id: 'D29 a disarmed kind acts live', old: "mode: armedLive === true ? 'live' : 'shadow'", new: "mode: 'live'" },
    { id: 'D30 a proposal acts', old: "    if (cell === 'proposal') return", new: '    if (false) return' },
    // 8 to 15. the paths
    { id: 'D31 a command path runs on', old: "  if (path.cover === 'command') return mint(", new: '  if (false) return mint(' },
    { id: 'D32 is an answer read from the facts', old: "  if (!row.answer && path.cover === 'none') return", new: "  if (facts.answer.kind === 'not-an-answer' && path.cover === 'none') return" },
    { id: 'D33 the grant path skips evidence', old: '  if (row.answer || onGrant) {', new: '  if (row.answer) {' },
    { id: 'D34 an answer with no verdicts is too weak', old: "if (row.answer) return no('unmeasured', 'evidence'", new: "if (row.answer) return no('evidence-too-weak', 'evidence'" },
    { id: 'D35 an unmeasured evidence is too weak', old: "    if (a.evidence === 'unmeasured') return", new: '    if (false) return' },
    { id: 'D36 too-weak evidence passes', old: "    if (a.evidence !== 'enough') return", new: '    if (false) return' },
    { id: 'D37 an unmeasured askOrAct is ask-is-cheaper', old: "    if (a.askOrAct === 'unmeasured') return", new: '    if (false) return' },
    { id: 'D38 ask passes', old: "    if (a.askOrAct !== 'act') return", new: '    if (false) return' },
    { id: 'D39 an entry runs on to the grant steps', old: "  if (path.cover === 'stated-entry') return", new: '  if (false) return' },
    { id: 'D40 a not-armed blind check defers', old: "= ['clear-yes', 'not-armed'];", new: "= ['clear-yes'];" },
    { id: 'D41 a shadow blind check passes', old: "= ['clear-yes', 'not-armed'];", new: "= ['clear-yes', 'not-armed', 'shadow'];" },
    { id: 'D65 the blind check read in the negative form', old: '!BLIND_CHECK_PASSES.includes(a.blindCheck)', new: "(a.blindCheck === 'not-clear' || a.blindCheck === 'shadow')" },
    // the evidence and the kebab guard (review 4213 F5, F6)
    { id: 'D66 the evidence emptied', old: '({ step, path, read });', new: "({ step, path: null, read: '' });" },
    { id: 'D67 the kebab guard admits every word', old: 'export const isMayActKebab = (word: string): boolean =>', new: 'export const isMayActKebab = (word: string): boolean => true ||' },
    // a read written from a value that cannot be shown (review 4224 F3)
    { id: 'D77 shown with no guard', old: '  try {\n    return String(v);\n  } catch {\n    return UNSHOWABLE;\n  }', new: '  return `${v as string}`;' },
    { id: 'D78 said bypasses shown', old: '(i < values.length ? shown(values[i]) : \'\')', new: '(i < values.length ? `${values[i] as string}` : \'\')' },
    { id: 'D42 an O3 effect is staged under operator', old: "members.some((m) => m.member === 'O3') && facts.caller === 'attributed'", new: "members.some((m) => m.member === 'O3')" },
    // Measured equivalent and left out: staging without the O3 test ("a classless grant is staged"), because `CLASS_COVERS` gives a
    // grant to O3 alone, so every grant path holds an O3 member.
    { id: 'D44 a request allow names no authority', old: "{ kind: 'request', id: path.id }, said`request ${path.id} covers every member, and it is not an answer`", new: "{ kind: 'none', id: null }, said`request ${path.id} covers every member, and it is not an answer`" },
    // across paths
    { id: 'D45 the first path answers', old: '    if (best === null || mayActRank(r) > mayActRank(best)) best = r;', new: '    if (best === null) best = r;' },
    { id: 'D46 a tie goes to the last path', old: 'mayActRank(r) > mayActRank(best)', new: 'mayActRank(r) >= mayActRank(best)' },
    { id: 'D47 an unread cover is dropped after a refusal', old: "return unread !== null && b.word !== 'defer' ? refused(", new: 'return false ? refused(' },
    { id: 'D48 a defer turned unmeasured', old: "return unread !== null && b.word !== 'defer' ? refused(", new: 'return unread !== null ? refused(' },
    { id: 'D49 defer ranks with the refusals', old: "  if (a.kind !== 'allowed') return a.word === 'defer' ? 1 : 0;", new: "  if (a.kind !== 'allowed') return 0;" },
    { id: 'D50 staged ranks above allow', old: "  const word = a.word === 'staged' ? 2 : 3;", new: "  const word = a.word === 'staged' ? 4 : 3;" },
    // the allow
    { id: 'D51 the key not bound', old: '    naturalKey: facts.naturalKey,', new: "    naturalKey: ''," },
    { id: 'D52 the generation not bound', old: 'generation: facts.generation,', new: 'generation: 0,' },
    { id: 'D53 the cell not bound', old: 'cell: facts.cell, generation', new: "cell: 'allow', generation" },
    { id: 'D54 the programme not bound', old: "programme: p.kind === 'one' ? p.id : null,", new: 'programme: null,' },
    { id: 'D55 the incarnation not bound', old: "incarnation: p.kind === 'one' ? p.incarnation : null }", new: 'incarnation: null }' },
    { id: 'D56 the effect not bound', old: 'effect: effect as OverlordActKind | null,', new: 'effect: null,' },
    { id: 'D57 the allow not frozen', old: '  const allow = Object.freeze({', new: '  const allow = ({' },
    { id: 'D58 the authority not frozen', old: 'authority: Object.freeze({ ...f.authority })', new: 'authority: { ...f.authority }' },
    { id: 'D59 the target not frozen', old: 'target: Object.freeze({ ...f.target })', new: 'target: { ...f.target }' },
    { id: 'D60 minted outside the registry', old: '  mintedAllows.add(allow);\n', new: '' },
    { id: 'D61 a spent allow still reads as one', old: "return spentAllows.has(v) ? 'spent' : 'fresh';", new: "return 'fresh';" },
    { id: 'D62 any object reads as an allow', old: " || !mintedAllows.has(v)) return 'forged';", new: ") return 'forged';" },
    // the allow's three-way read (act rows part three, call 2084): each arm, and the check derived from it
    { id: 'D101 the forged arm answers fresh (call 2084)', old: "!mintedAllows.has(v)) return 'forged';", new: "!mintedAllows.has(v)) return 'fresh';" },
    { id: 'D102 the spent arm answers forged (call 2084)', old: "? 'spent' : 'fresh';", new: "? 'forged' : 'fresh';" },
    { id: 'D103 the fresh arm answers spent (call 2084)', old: "? 'spent' : 'fresh';", new: "? 'spent' : 'spent';" },
    { id: 'D104 the run-time check derived from the registries, not the read (call 2084)', old: "  return mayActAllowState(v) === 'fresh';", new: '  return typeof v === \'object\' && v !== null && mintedAllows.has(v);' },
    { id: 'D105 the run-time check reads every minted allow as fresh (call 2084)', old: "mayActAllowState(v) === 'fresh'", new: "mayActAllowState(v) !== 'forged'" },
    { id: 'D63 an allow spent twice', old: '  if (!mintedAllows.has(a) || spentAllows.has(a)) return false;', new: '  if (!mintedAllows.has(a)) return false;' },
    { id: 'D64 a forgery spent', old: '  if (!mintedAllows.has(a) || spentAllows.has(a)) return false;', new: '  if (spentAllows.has(a)) return false;' },
    // review 4231 F-A: each of the four other entry booleans read as truthy
    { id: 'D79 an entry\'s stated read as truthy (review 4231 F-A)', old: 'e.stated === true', new: '!!e.stated' },
    { id: 'D80 an entry\'s operator message read as truthy (review 4231 F-A)', old: 'e.restsOnOperatorMessage === true', new: '!!e.restsOnOperatorMessage' },
    { id: 'D81 an entry\'s confirmation read as truthy (review 4231 F-A)', old: 'e.confirmedOrWhole === true', new: '!!e.confirmedOrWhole' },
    { id: 'D82 an entry\'s subject match read as truthy (review 4231 F-A)', old: 'e.subjectMatches === true', new: '!!e.subjectMatches' },
    // review 4231 F-D: a strength that only coerces to a word
    { id: 'D83 a caller that coerces to a strength passes (review 4231 F-D)', old: '  if (!isStrength(facts.caller)) return', new: '  if (false) return' },
    { id: 'D84 a grant least that coerces to a strength passes (review 4231 F-D)', old: '  if (grant !== null && !isStrength(grant.leastStrength)) {', new: '  if (false) {' },
    // review 4231 F-C and M-5: an object-valued fact that is not an object, a cover of an unknown kind, an id of another type
    { id: 'D85 a stated entry that is not an object read as one (review 4231)', old: "if (!isObj(e) || (e.kind !== 'cited'", new: "if ((e.kind !== 'cited'" },
    { id: 'D86 a stated entry of an unknown kind adds nothing (review 4231)', old: "(e.kind as unknown) !== 'none')) unreadOut", new: 'false)) unreadOut' },
    { id: 'D87 a request that is not an object read as one (review 4231)', old: "if (!isObj(r) || (r.kind !== 'bound'", new: "if ((r.kind !== 'bound'" },
    { id: 'D88 a request of an unknown kind adds nothing (review 4231)', old: "(r.kind as unknown) !== 'none')) unreadOut", new: 'false)) unreadOut' },
    { id: 'D89 a command that is not an object read as one (review 4231)', old: '  if (c !== null && !isObj(c)) unreadOut.push', new: '  if (false) unreadOut.push' },
    { id: 'D90 grants that are not a list add nothing (review 4231)', old: '    if (!Array.isArray(grants)) shapes.push(', new: '    if (false) shapes.push(' },
    { id: 'D91 a grant row of another shape dropped silently (review 4231)', old: '    else if (kept.length !== grants.length) shapes.push(', new: '    else if (false) shapes.push(' },
    { id: 'D92 a grant row of another shape read (review 4231)', old: 'grants.filter(isGrantRecord)', new: 'grants.filter(() => true)' },
    { id: 'D93 an id of another type covers (review 4231)', old: "(typeof id === 'number' ? COVERS :", new: '(true ? COVERS :' },
    { id: 'D94 an isolation read that is not a read is read (review 4231)', old: '    if (!isObj(iso)) return no(', new: '    if (false) return no(' },
    { id: 'D95 answer facts that are not a record are read (review 4231)', old: '    if (!isObj(a)) return no(', new: '    if (false) return no(' },
    { id: 'D96 a ceiling verdict that is not a verdict is read (review 4231)', old: '  if (ec !== CEILING_NOT_ASKED && !isObj(ec)) return', new: '  if (false) return' },
    // review 4231: the facts an allow binds
    { id: 'D97 the bound facts not held to their types (review 4231)', old: '  if (notBound !== null) return', new: '  if (false) return' },
    { id: 'D98 a key of another type bound (review 4231)', old: "  if (typeof facts.naturalKey !== 'string') return", new: '  if (false) return' },
    { id: 'D99 a generation of another type bound (review 4231)', old: "  if (typeof facts.generation !== 'number') return", new: '  if (false) return' },
    { id: 'D100 a programme with ids of another type bound (review 4231)', old: "return typeof id === 'number' && typeof incarnation === 'number' ? { kind: 'one'", new: "return true ? { kind: 'one'" },
    // the entrustment cell (delegated rulings PR 3, plan Task 3, ENT-C-1 to ENT-C-20)
    { id: 'ENT-C-1 the one-target rule skipped: another row is entrusted', old: 'if (row.kind !== answered.kind || row.id !== answered.id) return stop(', new: 'if (false) return stop(' },
    { id: 'ENT-C-2 the revision compare dropped', old: 'if (row.revision !== answered.revision) return stop(', new: 'if (false) return stop(' },
    { id: 'ENT-C-3 staged not read as open', old: 'if (!ENTRUST_RULING_STATES.includes(state)) return stop(', new: "if (state !== 'handed') return stop(" },
    { id: 'ENT-C-4 an unread state read as handed', old: 'const state: unknown = open.state;', new: "const state: unknown = isEntrustState(open.state) ? open.state : 'handed';" },
    { id: 'ENT-C-5 latches read only at or below advise', old: 'const standing = latches[0];', new: "const standing = latches.find((l) => rungRank(l.cap) <= rungRank('advise'));" },
    { id: 'ENT-C-6 an unknown latch passes', old: 'if (standing !== undefined) return stop(', new: 'if (standing !== undefined && standing.known === true) return stop(' },
    { id: 'ENT-C-7 conditions read at below advise, not at or below', old: "rungRank(b.cap) <= rungRank('advise')", new: "rungRank(b.cap) < rungRank('advise')" },
    { id: 'ENT-C-8 an unmeasured condition skipped', old: 'const low = binding.find((b) =>', new: "const low = binding.filter((b) => b.reading !== 'unmeasured').find((b) =>" },
    { id: 'ENT-C-9 the read-by arm dropped', old: 'const held = readBy.find((x) => refusing.includes(x.reader));', new: 'const held = undefined as ReadByEntry | undefined;' },
    { id: 'ENT-C-10 the readers\' place ignored', old: 'const held = readBy.find((x) => refusing.includes(x.reader));', new: 'const held = readBy.find(() => true);' },
    { id: 'ENT-C-11 the exempt list ignored', old: ' && !isExempt(b.cause));', new: ');' },
    { id: 'ENT-C-12 the isolation step skipped for class none', old: 'if (!separate || sharedHere) {', new: 'if ((!separate || sharedHere) && memberWords.length > 0) {' },
    { id: 'ENT-C-13 an unmeasured isolation read as isolated', old: 'const separate = ISOLATED_WORDS.includes(word as IsolationWord);', new: 'const separate = word === undefined || ISOLATED_WORDS.includes(word as IsolationWord);' },
    { id: 'ENT-C-14 C81 dropped', old: 'if (subject === CHANGES_GOALS) return stop(', new: 'if (false) return stop(' },
    { id: 'ENT-C-15 an unmeasured goals subject read as not-goals', old: " || !Object.hasOwn(GOALS_SUBJECT_MAP, subject) || subject === 'unmeasured') {", new: ' || !Object.hasOwn(GOALS_SUBJECT_MAP, subject)) {' },
    { id: 'ENT-C-16 added members ignored', old: 'const strayAdded = added.find((c) => !memberWords.includes(c));', new: 'const strayAdded = undefined;' },
    { id: 'ENT-C-17 stated members ignored', old: 'const strayStated = stated.find((c) => !memberWords.includes(c));', new: 'const strayStated = undefined;' },
    // ENT-C-18, split per staging lane (review 5210 F4): the O3 lane, the isolation lane (class none and O5), the commit re-check.
    { id: 'ENT-C-18a staging-absent dropped for the O3 lane', old: "(memberWords.includes('O3') || toStage)) {", new: '(toStage)) {' },
    { id: 'ENT-C-18b staging-absent dropped for the isolation lane', old: "(memberWords.includes('O3') || toStage)) {", new: "(memberWords.includes('O3'))) {" },
    { id: 'ENT-C-18c the commit re-check staged again', old: "if (state !== 'staged' && (memberWords", new: 'if ((memberWords' },
    { id: 'ENT-C-19 step 11\'s skip extended to every answer kind', old: 'members, p.grant, facts, act === RULE_ENTRUSTED);', new: 'members, p.grant, facts, true);' },
    { id: 'ENT-C-20 the entrusted candidate offered to every act', old: 'if (act === RULE_ENTRUSTED && entrustedId !== undefined) {', new: 'if (entrustedId !== undefined) {' },
    // review 5210 F4: the cell's refusals that had no row
    { id: 'ENT-C-21 no open entrustment read as an unknown kind', old: "if (kind === 'none') return stop(", new: 'if (false) return stop(' },
    { id: 'ENT-C-22 an unread row or answer row read', old: "if (!isRowRef(open.row) || !isRowRef(open.answerRow) || typeof open.id !== 'number') {", new: "if (typeof open.id !== 'number') {" },
    { id: 'ENT-C-23 an unread ladder read', old: "    return stop('entrust-ladder', 'unmeasured', null, 'the ladder read", new: "    if (false) return stop('entrust-ladder', 'unmeasured', null, 'the ladder read" },
    { id: 'ENT-C-24 a shared-user cause in the ladder ignored by isolation', old: 'const sharedHere = binding.some((b) => isExempt(b.cause));', new: 'const sharedHere = false;' },
    { id: 'ENT-C-25 the isolation words swapped', old: "word === 'shared-user' ? 'server-not-isolated' : 'unmeasured'", new: "word === 'shared-user' ? 'unmeasured' : 'server-not-isolated'" },
    { id: 'ENT-C-26 an unknown member read as a member', old: "if (stated.includes('unknown') || added.includes('unknown')) return stop(", new: 'if (false) return stop(' },
    { id: 'ENT-C-27 an O3 ask answered', old: "if (row.kind === 'ask' && memberWords.includes('O3')) return stop(", new: 'if (false) return stop(' },
    // review 5210 F1 and F2: a ruling reads no grant, and is offered no request, command or grant path
    { id: 'ENT-C-28 a ruling\'s grants read', old: '    grants = [];\n', new: '' },
    { id: 'ENT-C-29 a ruling offered the request, command and grant paths', old: '  if (act === RULE_ENTRUSTED) return out;\n', new: '' },
    // review 5210 N1: the act bound to the entrusted row's own effect, through L0's predicate
    { id: 'ENT-C-30 the predicate skipped: the stored effect taken as it stands', old: 'const may = entrustable({ ...stored, rowKind: row.kind });',
      new: 'const may = { ok: true, effect: stored.storedEffect, members: [] } as unknown as ReturnType<typeof entrustable>;' },
    { id: 'ENT-C-31 the carried effect not compared with the stored one', old: 'if (may.effect !== effect) return stop(', new: 'if (false) return stop(' },
    { id: 'ENT-C-32 the predicate read as an item whatever the row', old: 'const may = entrustable({ ...stored, rowKind: row.kind });', new: "const may = entrustable({ ...stored, rowKind: 'item' });" },
    { id: 'ENT-C-33 a stored row not held to its type', old: 'if (!isStoredRead(stored)) return stop(', new: 'if (false) return stop(' },
    { id: 'ENT-C-34 the predicate\'s unmeasured read as a refusal', old: "may.reason.head === 'unmeasured' ? 'unmeasured' : 'not-the-entrusted-effect'", new: "'not-the-entrusted-effect'" },
  ],
};

/** `grantCovers`' mutants (the plan's least was 10). */
export const GRANT_COVERS_SET: MutantSet<MayActModule> = {
  modulePath: DECIDER_TS, suite: grantCoversCases,
  mutants: [
    { id: 'G1 a grant not live covers', old: "  if (g.state !== 'live') checks.push", new: '  if (false) checks.push' },
    { id: 'G2 a suspended grant covers', old: '  else if (gf.suspendedNow.includes(g.id)) checks.push', new: '  else if (false) checks.push' },
    { id: 'G3 grant facts not gathered pass', old: "  if (gf === null) checks.push(unread('the grant facts'));", new: '' },
    { id: 'G4 a grant for another kind covers', old: '  if (g.effect !== kind) checks.push', new: '  if (false) checks.push' },
    { id: 'G5 another incarnation covers', old: ' || scope.incarnation !== p.incarnation)', new: ')' },
    { id: 'G6 another programme covers', old: 'scope.programme !== p.id || ', new: '' },
    { id: 'G7 no programme covers', old: "if (p.kind === 'none') checks.push(no(said`grant ${g.id} is scoped to another programme`));", new: "if (p.kind === 'none') checks.push(COVERS);" },
    { id: 'G8 expiry read with <=', old: 'if (!(now < g.expiresAt))', new: 'if (!(now <= g.expiresAt))' },
    { id: 'G9 who started it unread reads as the operator', old: "checks.push(startedBy === 'unmeasured' ? unread(", new: 'checks.push(false ? unread(' },
    { id: 'G10 who started it ignored', old: ": startedBy === 'operator' ? COVERS", new: ': true ? COVERS' },
    { id: 'G11 the uses read with <=', old: 'uses < c.n ? COVERS', new: 'uses <= c.n ? COVERS' },
    { id: 'G12 unread uses read as a number', old: "checks.push(typeof uses !== 'number' ? unread(", new: 'checks.push(false ? unread(' },
    { id: 'G13 absent uses read as zero', old: 'gf.usesToday[g.id] :', new: 'gf.usesToday[g.id] ?? 0 :' },
    { id: 'G22 a use count of another type read as a number (review 4224)', old: "checks.push(typeof uses !== 'number' ? unread(", new: "checks.push(uses === 'unmeasured' || uses === undefined ? unread(" },
    { id: 'G14 the model class ignored', old: 'mc === c.modelClass ? COVERS', new: 'true ? COVERS' },
    { id: 'G15 an unread model class passes', old: "|| mc === 'unmeasured' ? unread(", new: '|| false ? unread(' },
    { id: 'G16 the recommendation ignored', old: "r === true ? COVERS : r === false ? no('the coordinator did not recommend it')", new: "true ? COVERS : r === false ? no('the coordinator did not recommend it')" },
    { id: 'G17 an unread recommendation reads as yes', old: ": unread(\"the coordinator's recommendation\"));", new: ': COVERS);' },
    { id: 'G23 a recommendation of another type read as yes (review 4224)', old: 'checks.push(r === true ? COVERS', new: "checks.push(r === 'unmeasured' ? unread('x') : r ? COVERS" },
    { id: 'G18 an unread check beats a failing one', old: "return vs.find((v) => v.kind === 'no') ?? vs.find((v) => v.kind === 'unmeasured') ?? COVERS;", new: "return vs.find((v) => v.kind === 'unmeasured') ?? vs.find((v) => v.kind === 'no') ?? COVERS;" },
    { id: 'G19 an unread check covers', old: "?? vs.find((v) => v.kind === 'unmeasured') ?? COVERS;", new: '?? COVERS;' },
    { id: 'G20 an unknown kind read as the recommendation (review 4213 F2)', old: "} else if (c.kind === 'only-when-recommended-by-coordinator') {", new: '} else if (true) {' },
    { id: 'G21 an unknown kind covers', old: "checks.push(unread(said`grant ${g.id}'s condition of kind", new: "checks.push(COVERS); void ((said`grant ${g.id}'s condition of kind" },
    // review 4231 F-C: the fact lists read as lists of their type
    { id: 'G24 suspended grants that are not a list read as one (review 4231 F-C)', old: '  else if (!isNumberList(gf.suspendedNow)) checks.push(', new: '  else if (false) checks.push(' },
    { id: 'G25 a suspended list of another element type read (review 4231 F-C)', old: "Array.isArray(v) && v.every((n) => typeof n === 'number')", new: 'Array.isArray(v)' },
    { id: 'G26 conditions that are not a list read as none (review 4231 F-C)', old: '  if (!Array.isArray(g.conditions)) checks.push(', new: '  if (false) checks.push(' },
    { id: 'G27 a condition that is not an object read as one (review 4231 F-C)', old: '    if (!isObj(c)) {', new: '    if (false) {' },
    // review 4231 F-C and M-5: grant facts, scope and the target's programme
    { id: 'G28 grant facts that are not an object read (review 4231)', old: 'const gf = isObj(facts.grantFacts) ? facts.grantFacts : null;', new: 'const gf = facts.grantFacts;' },
    { id: 'G29 a scope of another type compared (review 4231)', old: "scope === null || typeof scope.programme !== 'number' || typeof scope.incarnation !== 'number'", new: 'scope === null' },
    { id: 'G30 a scope that is not an object read (review 4231)', old: 'isObj(s) ? (s as { readonly programme: unknown; readonly incarnation: unknown }) : null', new: '(s as { readonly programme: unknown; readonly incarnation: unknown })' },
    { id: 'G31 an unread target programme compared (review 4231)', old: "p.kind === 'unread' || scope === null", new: 'scope === null' },
    { id: 'G32 a target programme with ids of another type compared (review 4231)', old: "return typeof id === 'number' && typeof incarnation === 'number' ? { kind: 'one'", new: "return true ? { kind: 'one'" },
    { id: 'G33 who started it read from a target that is not an object (review 4231)', old: 'isObj(target) ? target.startedBy : undefined', new: 'target.startedBy' },
    // review 4231 M-2: an expiry, a clock, a limit, a use count and a model class held to their types
    { id: 'G34 an expiry of another type compared (review 4231 M-2)', old: "|| typeof g.expiresAt !== 'number') checks.push(", new: ') checks.push(' },
    { id: 'G35 a clock of another type compared (review 4231 M-2)', old: "  if (typeof now !== 'number' || ", new: '  if (' },
    { id: 'G36 a limit of another type compared (review 4231 M-2)', old: "      if (typeof c.n !== 'number') checks.push(", new: '      if (false) checks.push(' },
    { id: 'G37 uses read from a value that is not an object (review 4231)', old: 'isObj(gf.usesToday) ? gf.usesToday[g.id] : undefined', new: 'gf.usesToday[g.id]' },
    { id: 'G38 a condition\'s model class of another type compared (review 4231 M-2)', old: "checks.push(typeof c.modelClass !== 'string' ? unread(", new: 'checks.push(false ? unread(' },
    { id: 'G39 a generation\'s model class of another type compared (review 4231 M-2)', old: ": typeof mc !== 'string' || mc === 'unmeasured'", new: ": mc === 'unmeasured'" },
  ],
};
