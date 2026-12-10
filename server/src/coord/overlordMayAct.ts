// `overlordMayAct`, the one decider that answers whether an Overlord act may pass (Overlord W2, the act catalogue B; spec
// §7.1 H24, §7.2 C26, §7.4 C27 and H28, §3.8 C12; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-catalogue.md`
// §6 and Tasks B2 and B3). Ring L1, context C5: pure, no I/O and no clock (`now` is an argument); it imports L0 and the
// ceiling step's verdict type only (the entrustment cell's words are L0's, `shared/entrust.ts`). Its one importer of the decider
// itself is `overlordMayActW2.ts` (W2's wrapper), held by `server/test/single-definition/overlord-may-act.test.ts`.
//
// THE ENTRUSTMENT CELL (delegated rulings, spec 2026-12-02 §2.3; plan `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md`
// Task 3). For `rule-entrusted` alone, between step 2 and step 3, five steps run first match and answer in the fourth arm
// `entrust-refused`, whatever any path would say: the one target and its own effect, which the row as stored must pass L0's
// `entrustable` with (`entrust-target`, review 5210 N1), the ladder failing closed (`entrust-ladder`),
// isolation (`entrust-isolation`), C81 and the members (`entrust-subject`) and staging, which this build lacks
// (`entrust-staging`). A ruling then takes the entrustment as its own cover beside a stated entry, and no request, command or grant
// (their facts are not read for it). Step 11 skips `askOrAct` for it (the operator priced the ask when they tapped); step 10's
// evidence floor still runs. Every fact of the cell is read in the positive form, so what is unread answers `unmeasured`.
//
// FIRST MATCH WITHIN A PATH, THE BEST PATH ACROSS COVERS (slug `the-best-cover-answers`). Steps 1 to 3 are common: what the
// act may carry, the effect's ceiling, and which covers cover every member of the effective class. Each cover that covers is a
// path (class none is the one path `none`), and steps 4 to 16 run over each path in §6's order, first match. The answer is the
// most permissive path's, ties to the first in the cover order (entry, request, command, grants by id). A fixed order alone
// cannot be monotone: a command skips evidence but needs isolation, and a request needs evidence but not isolation, so either
// order lets removing one cover turn a refusal into an allow. Taking the best path makes "weakening an input never moves the
// answer up" hold by construction, because removing a cover removes a candidate.
//
// AN UNREAD FACT IS ITS OWN WORD (the coordinator's item 5). Every fact with an `unmeasured` arm, and every fact the decider
// needed that was not gathered (an answer's verdicts, the grant facts), answers `unmeasured`, naming the fact: never an allow,
// and never another refusal's word. One exception, by the row and not by the facts (review 4213 F4): on the grant path, an act
// that is not an answer and carries no verdicts answers `evidence-too-weak`, because it has no answer facts to gather (the plan's
// F2); W3 may split that value. Every answer carries its evidence, by its type and by value: the step, the path and a read that
// is never empty, the step and the path held against the oracle.
//
// EVERY FACT IS READ IN THE POSITIVE FORM (reviews 4213, 4224 and 4231): a fact is held to its type before it is compared,
// iterated, indexed or coerced, and only its passing values go on. So a value outside its type, which only a cast can make, is
// unread or refused, never an allow: a strength is a word of the strengths' list (not a value that coerces to one), a list is
// an array of its element type, an id, an expiry, a limit and the clock are numbers, a model class is a string, and an
// object-valued fact that is not an object (a null, a primitive) answers `unmeasured`, never a throw. The facts an allow binds
// (the target, the key, the generation) are held to their types too. `facts` itself is the bag, not a fact: the wrapper builds
// it field by field. Every read is written through `said`, which renders a value and never throws where the decider answers.
import {
  CLASS_COVERS, COVER_KINDS, MAY_ACT_WORDS, OVERLORD_CLASSES, RULE_ENTRUSTED, RUNG_CELL_WORDS, actRow, effectiveClasses, isRungCellWord,
  type ActAuthority, type ActRowLookup, type AllowMode, type ClassMember, type CoverKind, type MayActAllowWord, type MayActWord,
  type OverlordActKind, type OverlordActRow, type OverlordClass, type RungCellWord,
} from '../../../shared/overlord.js';
import { CALLER_STRENGTHS, strengthAtLeast, type CallerStrength } from '../../../shared/overlord-identity.js';
import {
  ENTRUST_ASK_ME_WORDS, ENTRUST_CELL_HEADS, ENTRUST_EXEMPT_CAUSES, ENTRUST_REFUSING_READERS, ENTRUST_RULING_STATES, ENTRUST_STAGING_ABSENT,
  ENTRUST_UNKNOWN_CAUSE, ENTRUST_VIA_WORDS, entrustReasonText, entrustable, isEntrustState, type EntrustCellHead, type EntrustCellReason,
  type EntrustableRow,
} from '../../../shared/entrust.js';
import { ITEM_KINDS } from '../../../shared/ledgers.js';
import { isRung, rungRank, type Binding, type ReadByEntry, type Rung } from '../../../shared/overlord-ladder.js';
import { ISOLATION_WORDS, type IsolationRead, type IsolationWord } from '../../../shared/isolation.js';
import type { CeilingVerdict } from './overlordActCeiling.js';

/** What the act targets (C26's scope): the programme's row and incarnation, and who started it; or no programme. */
export interface ActTarget {
  readonly programme: { readonly id: number; readonly incarnation: number } | null;
  /** `null` when there is no programme. */
  readonly startedBy: 'operator' | 'overlord' | 'unmeasured' | null;
}

/** A grant's states (§7.2). Only `live` covers; a suspended grant reads as absent. */
export type GrantState = 'shadow' | 'live' | 'suspended' | 'revoked' | 'expired';
/** A grant condition's kinds (§7.2), each with what it holds the act to. */
const GRANT_CONDITION_KIND_MAP = {
  'operator-started-only': 'the programme was started by the operator',
  'max-per-day': 'the grant was used fewer than its n times today',
  'model-class': "the act runs on the model class the grant names",
  'only-when-recommended-by-coordinator': "the programme's coordinator recommended the act",
} as const;
export type GrantConditionKind = keyof typeof GRANT_CONDITION_KIND_MAP;
export const GRANT_CONDITION_KINDS = Object.keys(GRANT_CONDITION_KIND_MAP) as GrantConditionKind[];
/** `T` when its keys are exactly `K`: a missing kind fails the constraint, and an extra one makes it `never` (review 4213 F10).
 *  Exported for the decider suite's two type cases (review 4224 F5). */
export type KeyedExactly<T extends Record<K, object>, K extends PropertyKey> = Exclude<keyof T, K> extends never ? T : never;
/** Each condition kind's own fields, written once. */
export type GrantConditionFieldShape = {
  'operator-started-only': Record<never, never>; 'max-per-day': { readonly n: number };
  'model-class': { readonly modelClass: string }; 'only-when-recommended-by-coordinator': Record<never, never>;
};
/** The fields, keyed by the map's kinds both ways. */
type GrantConditionFields = KeyedExactly<GrantConditionFieldShape, GrantConditionKind>;
/** A grant condition, derived from the map: one arm per kind, with that kind's fields. */
export type GrantCondition = { [K in GrantConditionKind]: { readonly kind: K } & GrantConditionFields[K] }[GrantConditionKind];
/** One grant row the door read (C26). Dormant in W2: `mayActW2` passes none (index question 27). */
export interface GrantFact {
  readonly id: number; readonly effect: string; readonly scope: { readonly programme: number; readonly incarnation: number };
  readonly state: GrantState; readonly expiresAt: number; readonly leastStrength: CallerStrength;
  readonly conditions: readonly GrantCondition[];
}
/** The operator's command on a proposal (§7.1). Dormant in W2. */
export interface CommandFact {
  readonly id: number; readonly live: boolean; readonly forThisProposal: boolean; readonly targetsMoved: boolean | 'unmeasured';
}

/** An answer's evidence verdict (step 10) and its blind check (step 13), each with what it says. */
const ANSWER_EVIDENCE_MAP = {
  enough: 'the evidence is enough for the answer', 'too-weak': 'the evidence is too weak for the answer',
  unmeasured: 'the evidence was not read',
} as const;
const BLIND_CHECK_MAP = {
  'not-armed': 'the blind check is not armed', 'clear-yes': 'the blind check agrees', 'not-clear': 'the blind check does not agree',
  shadow: 'the blind check runs in shadow',
} as const;
/** The blind check's two words that let the grant path go on: it agrees, or it is not armed (the spec's skipped word). The
 *  unread word and its arm come with W3's gatherer. */
const BLIND_CHECK_PASSES: readonly (keyof typeof BLIND_CHECK_MAP)[] = ['clear-yes', 'not-armed'];
/** The measured isolation words under which the command and grant paths go on (step 5): every word but `shared-user`. Exported
 *  for the decider suite's exact-list pin (review 4231 M-10). */
export const ISOLATED_WORDS: readonly IsolationWord[] = ISOLATION_WORDS.filter((w) => w !== 'shared-user');
/** The cells an act may pass with (step 6): every rung cell word but `refuse`, under which no door asks. Exported for the same
 *  pin. */
export const PASSING_CELLS: readonly string[] = RUNG_CELL_WORDS.filter((w) => w !== 'refuse');
/** The effect's ceiling verdict when the door did not ask the ceiling step. */
const CEILING_NOT_ASKED = 'not-asked';
/** The one may-carry word that is not a list of effects (`OverlordActRow['mayCarry']`, `shared/overlord.ts`). */
const QUESTION_EFFECT: Extract<OverlordActRow['mayCarry'], string> = 'question-effect';

/** A row an entrustment names, or an answer names: its kind, id and revision (an ask's revision is its askKey). */
export interface EntrustRowRef { readonly kind: 'item' | 'ask'; readonly id: number; readonly revision: number | string }
/** The ladder read the cell takes: `effectiveRung`'s answer, by its L0 parts. */
export interface EntrustLadderRead {
  readonly rung: Rung; readonly operatorRung: Rung; readonly binding: readonly Binding[]; readonly readBy: readonly ReadByEntry[];
}
/** A standing latch row the same read took, with whether this build knows its cause as a latch (`latchKnown`). */
export interface EntrustLatch { readonly cause: string; readonly cap: Rung; readonly known: boolean }
/** What a ruling's effect is, as to a goals version (C81): the subject the cell's derivation reads. */
const GOALS_SUBJECT_MAP = {
  'not-goals': 'the effect is about no goals version',
  'keeps-the-definition-of-done': 'the effect is about a goals version and keeps its definition of done and its pin',
  'changes-the-definition-of-done-or-pin': 'the effect changes a goals version\'s definition of done or its pin (C81: change-goal)',
  unmeasured: 'the subject could not be read',
} as const;
type GoalsSubject = keyof typeof GOALS_SUBJECT_MAP;
/** The subject word the cell refuses (C81), and the member it names. `change-goal` is a row of the design, not of the catalogue. */
const CHANGES_GOALS: GoalsSubject = 'changes-the-definition-of-done-or-pin';
const CHANGE_GOAL = 'change-goal';
/** The entrusted row as it was stored, as `entrustable` reads it (Tables 2b and 2f): its kind is the entrustment's row's own, so
 *  it is not carried twice. PR 4's gatherer reads it from the row, and the stated members beside it from the same class column. */
export type EntrustStoredRow = Omit<EntrustableRow, 'rowKind'>;
/** The entrustment fact (`rule-entrusted` reads it; every other act ignores it): none open, or the one the lane handed over. */
export type EntrustFacts = { readonly kind: 'none' } | {
  readonly kind: 'open'; readonly id: number; readonly state: string;
  readonly row: EntrustRowRef | 'unmeasured'; readonly answerRow: EntrustRowRef | 'unmeasured';
  readonly stored: EntrustStoredRow | 'unmeasured';
  readonly statedMembers: readonly OverlordClass[] | 'unmeasured'; readonly addedMembers: readonly OverlordClass[] | 'unmeasured';
  readonly ladder: EntrustLadderRead | 'unmeasured'; readonly latches: readonly EntrustLatch[] | 'unmeasured';
  readonly goalsSubject: GoalsSubject;
};

/** Everything the door gathered before its transaction (H24: the decider makes no call). */
export interface MayActFacts {
  readonly caller: CallerStrength;
  readonly isolation: IsolationRead;
  readonly command: CommandFact | null;
  readonly request: { readonly kind: 'none' } | { readonly kind: 'bound'; readonly id: number;
    readonly origin: 'operator' | 'overlord'; readonly namesTarget: boolean | 'unmeasured' };
  readonly statedEntry: { readonly kind: 'none' } | { readonly kind: 'cited'; readonly id: number;
    readonly active: boolean; readonly stated: boolean; readonly restsOnOperatorMessage: boolean;
    readonly confirmedOrWhole: boolean; readonly subjectMatches: boolean };
  /** An answer's verdicts; `not-an-answer` when none were gathered. The decider reads whether the act is an answer from its row:
   *  an answer row with none is unread (`unmeasured`), and a row that is not an answer on the grant path is `evidence-too-weak`. */
  readonly answer: { readonly kind: 'not-an-answer' } | { readonly kind: 'answer';
    readonly evidence: keyof typeof ANSWER_EVIDENCE_MAP; readonly askOrAct: 'act' | 'ask' | 'unmeasured';
    readonly blindCheck: keyof typeof BLIND_CHECK_MAP };
  /** The facts a grant's conditions read; `null` when none were gathered. */
  readonly grantFacts: { readonly modelClass: string | 'unmeasured';
    readonly usesToday: Readonly<Record<number, number | 'unmeasured'>>;
    readonly recommendedByCoordinator: boolean | 'unmeasured'; readonly suspendedNow: readonly number[] } | null;
  /** The effect's ceiling verdict, gathered by `actCeilingStep` with both counts read (F9; call 1874). */
  readonly effectCeiling: CeilingVerdict | typeof CEILING_NOT_ASKED;
  /** Step 10's cell for the act (F4). */
  readonly cell: Exclude<RungCellWord, 'refuse'>;
  /** Whether an `armed` kind is live (W3's arming), read only under `armed`. */
  readonly armedLive: boolean | 'unmeasured';
  /** The entrustment a ruling rests on; `{ kind: 'none' }` for every act that is not one (the cell reads it for `rule-entrusted` alone). */
  readonly entrust: EntrustFacts;
  /** The act's natural key and the gate's live generation (F5). */
  readonly naturalKey: string;
  readonly generation: number;
}

/** The decider's steps, in its order (§6), each the step an answer's evidence names. */
const MAY_ACT_STEP_MAP = {
  'may-carry': 1, 'effect-ceiling': 2,
  // The entrustment cell runs between steps 2 and 3, for `rule-entrusted` alone (first match; its answer is the fourth arm).
  'entrust-target': 2.1, 'entrust-ladder': 2.2, 'entrust-isolation': 2.3, 'entrust-subject': 2.4, 'entrust-staging': 2.5,
  covers: 3, identity: 4, isolation: 5, cell: 6, arming: 7, command: 8, 'not-an-answer': 9,
  evidence: 10, 'ask-or-act': 11, 'by-cover': 12, 'blind-check': 13, staging: 14, 'by-grant': 15,
} as const;
export type MayActStep = keyof typeof MAY_ACT_STEP_MAP;
export const MAY_ACT_STEPS = Object.keys(MAY_ACT_STEP_MAP) as MayActStep[];

/** Every word the decider names as a literal, each from its one declared list: L0's answer words, covers, cell words and
 *  isolation words, and this module's steps, grant condition kinds, answer verdicts, the ceiling not asked and the one
 *  may-carry word. Derived from those lists, so the coordination directory's kebab-token census
 *  (`server/test/mail-routes.test.ts`) admits a word only from its home. */
export const isMayActKebab = (word: string): boolean =>
  (MAY_ACT_WORDS as readonly string[]).includes(word) || (COVER_KINDS as readonly string[]).includes(word)
  || isRungCellWord(word) || (ISOLATION_WORDS as readonly string[]).includes(word)
  || Object.hasOwn(MAY_ACT_STEP_MAP, word) || Object.hasOwn(GRANT_CONDITION_KIND_MAP, word)
  || Object.hasOwn(ANSWER_EVIDENCE_MAP, word) || Object.hasOwn(BLIND_CHECK_MAP, word)
  || word === CEILING_NOT_ASKED || word === QUESTION_EFFECT
  // The entrustment cell's words (spec §2.3): its refusals' heads and causes from `shared/entrust.ts`, the goals subjects, C81's member.
  || (ENTRUST_CELL_HEADS as readonly string[]).includes(word) || word === ENTRUST_STAGING_ABSENT || word === ENTRUST_UNKNOWN_CAUSE
  || Object.hasOwn(GOALS_SUBJECT_MAP, word) || word === CHANGE_GOAL;

/** A path the decider ran: class none, or the cover it rests on. */
export type MayActPath = { readonly cover: 'none' } | { readonly cover: Exclude<CoverKind, 'grant'>; readonly id: number }
  | { readonly cover: 'grant'; readonly id: number };

/** Why the answer is what it is: the step that answered, the path it ran on (`null` before a path is chosen) and what it read. */
export interface MayActEvidence { readonly step: MayActStep; readonly path: MayActPath | null; readonly read: string }

declare const mayActAllowBrand: unique symbol;
/** The decider's bound allow (F4, F5): frozen, minted only here, registered so `isMayActAllow` knows it, and spent once by act
 *  rows A's writer. */
export type MayActAllow = {
  readonly word: MayActAllowWord; readonly mode: AllowMode; readonly authority: ActAuthority;
  readonly act: OverlordActKind; readonly effect: OverlordActKind | null;
  readonly target: { readonly programme: number | null; readonly incarnation: number | null };
  readonly naturalKey: string; readonly cell: Exclude<RungCellWord, 'refuse'>; readonly generation: number;
} & { readonly [mayActAllowBrand]: true };

export type MayActRefusal = Exclude<MayActWord, MayActAllowWord>;
export type CeilingRefusal = Exclude<CeilingVerdict, { readonly pass: true }>;
export type MayActAnswer =
  | { readonly kind: 'allowed'; readonly allow: MayActAllow; readonly evidence: MayActEvidence }
  | { readonly kind: 'refused'; readonly word: MayActRefusal; readonly evidence: MayActEvidence }
  | { readonly kind: 'ceiling'; readonly verdict: CeilingRefusal; readonly evidence: MayActEvidence }
  // The entrustment cell's own refusal (plan Q7, D-9483): one reason of L0's, with the cause or member it names. Never an allow.
  | { readonly kind: 'entrust-refused'; readonly reason: EntrustCellReason; readonly evidence: MayActEvidence };

// ---------------------------------------------------------------------------------------------------------- the allow

const mintedAllows = new WeakSet<object>();
const spentAllows = new WeakSet<object>();

type AllowFields = Omit<MayActAllow, typeof mayActAllowBrand>;
/** THE ONE MINTER: the only place a `MayActAllow` is made (the census in the area file holds it). */
function mintMayActAllow(f: AllowFields): MayActAllow {
  const allow = Object.freeze({
    ...f, authority: Object.freeze({ ...f.authority }), target: Object.freeze({ ...f.target }),
  }) as MayActAllow;
  mintedAllows.add(allow);
  return allow;
}

/** What a value is as an allow (act rows part three, call 2084): its three words, each with what it says. */
const MAY_ACT_ALLOW_STATE_MAP = {
  fresh: 'minted here and not spent',
  spent: 'minted here and spent',
  forged: 'not minted here: a clone, a copy, a literal or a value that is not an object',
} as const;
export type MayActAllowState = keyof typeof MAY_ACT_ALLOW_STATE_MAP;
export const MAY_ACT_ALLOW_STATES = Object.keys(MAY_ACT_ALLOW_STATE_MAP) as MayActAllowState[];

/** Run time: what any value is as an allow, in one read that changes neither registry. `fresh` is an allow `overlordMayAct`
 *  minted and nobody has spent, `spent` one it minted that was spent, and `forged` anything else, so act rows A's writer can tell
 *  a spent allow from a forged one. */
export function mayActAllowState(v: unknown): MayActAllowState {
  if (typeof v !== 'object' || v === null || !mintedAllows.has(v)) return 'forged';
  return spentAllows.has(v) ? 'spent' : 'fresh';
}

/** Run time: true only for an allow `overlordMayAct` minted and nobody has spent, derived from the three-way read. */
export function isMayActAllow(v: unknown): v is MayActAllow {
  return mayActAllowState(v) === 'fresh';
}

/** Act rows A's writer spends an allow once; a second spend, or an allow this module did not mint, answers `false`. */
export function spendMayActAllow(a: MayActAllow): boolean {
  if (!mintedAllows.has(a) || spentAllows.has(a)) return false;
  spentAllows.add(a);
  return true;
}

// ------------------------------------------------------------------------------------------------------------ helpers

const ev = (step: MayActStep, path: MayActPath | null, read: string): MayActEvidence => ({ step, path, read });

/** What a value that cannot be turned into text reads as. */
const UNSHOWABLE = 'a value that cannot be shown';
/** A value as text, never throwing. `String` renders a Symbol as `Symbol(<description>)`, where a template would throw; it
 *  renders, it does not replace. An object with no prototype, or one whose conversion throws, reads as a fixed word. The text
 *  is the value's own, neither bounded nor stripped: a consumer that shows a read bounds and strips it at its own edge. */
function shown(v: unknown): string {
  try {
    return String(v);
  } catch {
    return UNSHOWABLE;
  }
}
/** THE DECIDER'S ONE WAY TO WRITE A READ (review 4224 F3): a template whose every value goes through `shown`, so a read built
 *  from a cast value never throws where the decider answers. Every interpolation in this file is one of these, which the area
 *  file's template rule holds (review 4231 M-4). */
function said(parts: TemplateStringsArray, ...values: readonly unknown[]): string {
  return parts.reduce((out, part, i) => out + part + (i < values.length ? shown(values[i]) : ''), '');
}
const refused = (word: MayActRefusal, evidence: MayActEvidence): MayActAnswer => ({ kind: 'refused', word, evidence });
const strongest = (a: CallerStrength, b: CallerStrength): CallerStrength => (strengthAtLeast(a, b) ? a : b);

// The positive form's type tests (review 4231): each holds a fact to its type before the decider compares, iterates, indexes or
// coerces it.
/** An object-valued fact read as one: a null or a primitive is not (an array is, where the rule then asks for one). */
const isObj = (v: unknown): v is object => typeof v === 'object' && v !== null;
/** A strength is a word of the strengths' list: membership, never an object index, so a value that only coerces to a word is
 *  not one (review 4231 F-D). */
const isStrength = (v: unknown): v is CallerStrength => (CALLER_STRENGTHS as readonly unknown[]).includes(v);
/** A list of numbers: an array whose every element is a number. */
const isNumberList = (v: unknown): v is readonly number[] => Array.isArray(v) && v.every((n) => typeof n === 'number');
/** A grant row the decider can read: an object with a number id. */
const isGrantRecord = (g: unknown): g is GrantFact => isObj(g) && typeof (g as { readonly id: unknown }).id === 'number';
/** A target's programme, held to its type: none, one with a number id and incarnation, or unread. */
type ProgrammeRead = { readonly kind: 'none' } | { readonly kind: 'one'; readonly id: number; readonly incarnation: number } | { readonly kind: 'unread' };
function programmeOf(target: unknown): ProgrammeRead {
  const p: unknown = isObj(target) ? (target as { readonly programme: unknown }).programme : undefined;
  if (p === null) return { kind: 'none' };
  if (!isObj(p)) return { kind: 'unread' };
  const { id, incarnation } = p as { readonly id: unknown; readonly incarnation: unknown };
  return typeof id === 'number' && typeof incarnation === 'number' ? { kind: 'one', id, incarnation } : { kind: 'unread' };
}
/** Why the facts an allow binds are not of their types, or `null` when they are: the target, the key and the generation. */
function boundUnread(target: unknown, facts: MayActFacts): string | null {
  if (programmeOf(target).kind === 'unread') return said`the target, ${target}, is not a target with a numbered programme or none`;
  if (typeof facts.naturalKey !== 'string') return said`the natural key, ${facts.naturalKey}, is not text`;
  if (typeof facts.generation !== 'number') return said`the generation, ${facts.generation}, is not a number`;
  return null;
}

/** Step 1: why the act may not carry this effect, or `null` when it may (F1). */
function mayCarryRefusal(row: OverlordActRow | null, effect: string | null, lookup: ActRowLookup): string | null {
  if (row === null) return 'the act kind is not in the catalogue';
  if (row.mayCarry === QUESTION_EFFECT) {
    if (effect === null) return "a carrier carries its question's effect, and none was given";
    const e = lookup(effect);
    if (e === null) return said`the effect ${effect} is not in the catalogue`;
    if (e.carrier) return said`the effect ${effect} is a carrier`;
    if (e.actor === 'server') return said`the effect ${effect} is the server's own act`;
    return null;
  }
  if (effect === null) return null;
  // @anchor may-act-read-effect
  if (!row.mayCarry.includes(effect)) return said`its row does not list the effect ${effect}`;
  if (lookup(effect) === null) return said`the effect ${effect} is not in the catalogue`;
  return null;
}

/** A cover's verdict over every member: it covers, it cannot, or a fact it needs was not read. */
type CoverVerdict = { readonly kind: 'covers' } | { readonly kind: 'no'; readonly why: string } | { readonly kind: 'unmeasured'; readonly fact: string };
const COVERS: CoverVerdict = { kind: 'covers' };

/** One verdict from several checks, read whole: any `no` is no, else any `unmeasured` is unmeasured, else it covers. */
function combine(vs: readonly CoverVerdict[]): CoverVerdict {
  return vs.find((v) => v.kind === 'no') ?? vs.find((v) => v.kind === 'unmeasured') ?? COVERS;
}

/** Whether a cover of this kind is allowed for every member: by `CLASS_COVERS` and by the member's row's `covers` (F1). */
function allowedForEvery(kind: CoverKind, members: readonly ClassMember[], rowOf: (m: ClassMember) => OverlordActRow): string | null {
  for (const m of members) {
    if (!CLASS_COVERS[m.member].includes(kind)) return said`${kind} never covers ${m.member}`;
    if (!rowOf(m).covers.includes(kind)) return said`the ${m.from}'s row takes no ${kind} cover for ${m.member}`;
  }
  return null;
}

/** C26's grant test (§7.2, plan §6), read whole: the grant is live and not suspended now, for this kind, in the target's
 *  programme and incarnation, before `expiresAt`, and every condition holds. A fact a check needs that was not read answers
 *  `unmeasured`; any check that fails answers `no` first. */
export function grantCovers(g: GrantFact, kind: string, target: ActTarget, facts: MayActFacts, now: number): CoverVerdict {
  // @anchor grant-read-facts
  const gf = isObj(facts.grantFacts) ? facts.grantFacts : null;
  const checks: CoverVerdict[] = [];
  const no = (why: string): CoverVerdict => ({ kind: 'no', why });
  const unread = (fact: string): CoverVerdict => ({ kind: 'unmeasured', fact });
  // @anchor grant-read-state
  if (g.state !== 'live') checks.push(no(said`grant ${g.id} is ${g.state}`));
  // @anchor grant-read-suspended
  if (gf === null) checks.push(unread('the grant facts'));
  else if (!isNumberList(gf.suspendedNow)) checks.push(unread(said`the suspended grants, ${gf.suspendedNow}`));
  else if (gf.suspendedNow.includes(g.id)) checks.push(no(said`grant ${g.id} is suspended now`));
  // @anchor grant-read-effect
  if (g.effect !== kind) checks.push(no(said`grant ${g.id} covers ${g.effect}, not ${kind}`));
  // The scope and the target's programme, each held to numbers before they are compared (review 4231 F-C).
  // @anchor grant-read-scope
  const p = programmeOf(target);
  const s: unknown = g.scope;
  const scope = isObj(s) ? (s as { readonly programme: unknown; readonly incarnation: unknown }) : null;
  if (p.kind === 'none') checks.push(no(said`grant ${g.id} is scoped to another programme`));
  else if (p.kind === 'unread' || scope === null || typeof scope.programme !== 'number' || typeof scope.incarnation !== 'number') {
    checks.push(unread(said`grant ${g.id}'s scope, or the target's programme`));
  } else if (scope.programme !== p.id || scope.incarnation !== p.incarnation) checks.push(no(said`grant ${g.id} is scoped to another programme`));
  // The expiry and the clock, each a number before they are compared (review 4231 M-2).
  // @anchor grant-read-expiry
  if (typeof now !== 'number' || typeof g.expiresAt !== 'number') checks.push(unread(said`grant ${g.id}'s expiry, or the clock`));
  else if (!(now < g.expiresAt)) checks.push(no(said`grant ${g.id} has expired`));
  // Each condition's fact is read in the positive form (reviews 4224 and 4231): the list is an array and each condition an
  // object, only a fact's passing value covers, and a value outside its type cannot say.
  // @anchor grant-read-conditions
  if (!Array.isArray(g.conditions)) checks.push(unread(said`grant ${g.id}'s conditions, ${g.conditions}`));
  const conditions: readonly GrantCondition[] = Array.isArray(g.conditions) ? g.conditions : [];
  for (const c of conditions) {
    if (!isObj(c)) {
      checks.push(unread(said`grant ${g.id}'s condition ${c}`));
    } else if (c.kind === 'operator-started-only') {
      // @anchor grant-read-started-by
      const startedBy: unknown = isObj(target) ? target.startedBy : undefined;
      checks.push(startedBy === 'unmeasured' ? unread('who started the programme')
        : startedBy === 'operator' ? COVERS : no('the programme was not started by the operator'));
    } else if (c.kind === 'max-per-day') {
      // @anchor grant-read-uses
      const uses: unknown = gf === null ? 'unmeasured' : isObj(gf.usesToday) ? gf.usesToday[g.id] : undefined;
      if (typeof c.n !== 'number') checks.push(unread(said`grant ${g.id}'s daily limit, ${c.n}`));
      else checks.push(typeof uses !== 'number' ? unread(said`grant ${g.id}'s uses today`) : uses < c.n ? COVERS : no(said`grant ${g.id} is used ${uses} of ${c.n} today`));
    } else if (c.kind === 'model-class') {
      // @anchor grant-read-model-class
      const mc: unknown = gf === null ? 'unmeasured' : gf.modelClass;
      checks.push(typeof c.modelClass !== 'string' ? unread(said`grant ${g.id}'s model class, ${c.modelClass}`)
        : typeof mc !== 'string' || mc === 'unmeasured' ? unread("the generation's model class")
          : mc === c.modelClass ? COVERS : no(said`the model class is ${mc}, not ${c.modelClass}`));
    } else if (c.kind === 'only-when-recommended-by-coordinator') {
      // @anchor grant-read-recommendation
      const r: unknown = gf === null ? 'unmeasured' : gf.recommendedByCoordinator;
      checks.push(r === true ? COVERS : r === false ? no('the coordinator did not recommend it') : unread("the coordinator's recommendation"));
    } else {
      // @anchor grant-read-unknown-kind
      // A kind this build does not know cannot say (review 4213 F2): never a cover. W3's reader refuses one first.
      checks.push(unread(said`grant ${g.id}'s condition of kind ${(c as { readonly kind: unknown }).kind}`));
    }
  }
  return combine(checks);
}

/** The kind a member comes from: the act, or the effect it carries. */
const kindOf = (m: ClassMember, act: string, effect: string | null): string => (m.from === 'act' ? act : effect!);

/** A cover that would cover, held to a number id first: an id of another type cannot say (review 4231). A `no` is decided
 *  before this, so a failing fact still answers no before an unread id. */
// @anchor may-act-read-cover-id
const numbered = (id: unknown, what: string): CoverVerdict =>
  (typeof id === 'number' ? COVERS : { kind: 'unmeasured', fact: said`the id of ${what}, ${id}` });

/** Step 3's candidates, in the cover order, each with its verdict over every member. A cover fact that is not of its type (not
 *  an object, or of a kind this build does not know) adds no candidate and is pushed to `unreadOut`, which the decider reads as
 *  an unread cover (review 4231 F-C). `grants` are the readable ones; the decider reads the list itself. */
function coverVerdicts(act: string, effect: string | null, members: readonly ClassMember[], rowOf: (m: ClassMember) => OverlordActRow,
  target: ActTarget, grants: readonly GrantFact[], facts: MayActFacts, now: number, unreadOut: string[]): { readonly path: MayActPath; readonly verdict: CoverVerdict }[] {
  const out: { path: MayActPath; verdict: CoverVerdict }[] = [];
  // Each cover's facts are read in the positive form (reviews 4224 and 4231): the fact is an object of a known kind, a boolean
  // passes only as `true` (or, for whether a command's targets moved, `false`), an id is a number, and a value outside its type
  // is unread or no, never a pass.
  // @anchor may-act-read-stated-entry
  const e = facts.statedEntry;
  if (!isObj(e) || (e.kind !== 'cited' && (e.kind as unknown) !== 'none')) unreadOut.push(said`the stated entry, ${isObj(e) ? e.kind : e}`);
  else if (e.kind === 'cited') {
    const barred = allowedForEvery('stated-entry', members, rowOf);
    const holds = e.active === true && e.stated === true && e.restsOnOperatorMessage === true && e.confirmedOrWhole === true
      && e.subjectMatches === true;
    out.push({ path: { cover: 'stated-entry', id: e.id },
      verdict: barred !== null ? { kind: 'no', why: barred } : holds ? numbered(e.id, 'the stated entry') : { kind: 'no', why: said`entry ${e.id} does not hold` } });
  }
  // The entrustment (delegated rulings spec §2.3, D-9480): a ruling takes it as its own cover beside a stated entry, and no
  // request, command or grant, whose facts are not read at all for this act; no other act kind is ever offered it. The cell has
  // already held the entrustment to its type, so a ruling's id here is a number.
  const opened: unknown = facts.entrust;
  const entrustedId: unknown = isObj(opened) && (opened as { readonly kind: unknown }).kind === 'open' ? (opened as { readonly id: unknown }).id : undefined;
  if (act === RULE_ENTRUSTED && entrustedId !== undefined) {
    const barred = allowedForEvery('entrusted', members, rowOf);
    out.push({ path: { cover: 'entrusted', id: entrustedId as number },
      verdict: barred !== null ? { kind: 'no', why: barred } : numbered(entrustedId, 'the entrustment') });
  }
  if (act === RULE_ENTRUSTED) return out;
  // @anchor may-act-read-request
  const r = facts.request;
  if (!isObj(r) || (r.kind !== 'bound' && (r.kind as unknown) !== 'none')) unreadOut.push(said`the request, ${isObj(r) ? r.kind : r}`);
  else if (r.kind === 'bound') {
    const barred = allowedForEvery('operator-request', members, rowOf);
    const names: unknown = r.namesTarget;
    out.push({ path: { cover: 'operator-request', id: r.id },
      verdict: barred !== null ? { kind: 'no', why: barred } : r.origin !== 'operator' ? { kind: 'no', why: said`request ${r.id} is not the operator's` }
        : names === true ? numbered(r.id, 'the request') : names === false ? { kind: 'no', why: said`request ${r.id} does not name the target` }
          : { kind: 'unmeasured', fact: said`whether request ${r.id} names the target` } });
  }
  // @anchor may-act-read-command
  const c = facts.command;
  if (c !== null && !isObj(c)) unreadOut.push(said`the command, ${c}`);
  else if (c !== null) {
    const barred = allowedForEvery('command', members, rowOf);
    const moved: unknown = c.targetsMoved;
    out.push({ path: { cover: 'command', id: c.id },
      verdict: barred !== null ? { kind: 'no', why: barred } : c.live !== true ? { kind: 'no', why: said`command ${c.id} is not live` }
        : c.forThisProposal !== true ? { kind: 'no', why: said`command ${c.id} is for another proposal` }
          : moved === false ? numbered(c.id, 'the command') : moved === true ? { kind: 'no', why: said`command ${c.id}'s targets moved` }
            : { kind: 'unmeasured', fact: said`whether command ${c.id}'s targets moved` } });
  }
  for (const g of [...grants].sort((a, b) => a.id - b.id)) {
    const barred = allowedForEvery('grant', members, rowOf);
    out.push({ path: { cover: 'grant', id: g.id },
      verdict: barred !== null ? { kind: 'no', why: barred } : combine(members.map((m) => grantCovers(g, kindOf(m, act, effect), target, facts, now))) });
  }
  return out;
}

/** One path's answer before the mint: an allowing word with its authority and mode, or a refusal. */
type PathAnswer =
  | { readonly kind: 'allowed'; readonly word: MayActAllowWord; readonly mode: AllowMode; readonly authority: ActAuthority; readonly evidence: MayActEvidence }
  | { readonly kind: 'refused'; readonly word: MayActRefusal; readonly evidence: MayActEvidence };

/** The answers from least to most permissive (Table 11.7b): every refusal, `defer`, `staged`, then the two allows; and the
 *  modes `shadow` and `proposal` below `act` and `live`. */
export function mayActRank(a: { readonly kind: 'allowed'; readonly word: MayActAllowWord; readonly mode: AllowMode }
  | { readonly kind: 'refused' | 'ceiling' | 'entrust-refused'; readonly word?: string }): number {
  if (a.kind !== 'allowed') return a.word === 'defer' ? 1 : 0;
  const word = a.word === 'staged' ? 2 : 3;
  const mode = a.mode === 'shadow' || a.mode === 'proposal' ? 0 : 1;
  return word * 2 + mode;
}

/** Steps 4 to 16 over one path, first match (§6, with the arming read at step 7: slug `the-arming-is-read-before-the-blind-check`). */
function runPath(path: MayActPath, row: OverlordActRow, effRow: OverlordActRow | null, members: readonly ClassMember[],
  grant: GrantFact | null, facts: MayActFacts, skipAskOrAct: boolean): PathAnswer {
  const no = (word: MayActRefusal, step: MayActStep, read: string): PathAnswer => ({ kind: 'refused', word, evidence: ev(step, path, read) });
  const onGrant = path.cover === 'grant';
  const onCommand = path.cover === 'command';
  // 4. Identity (F11): the stronger of the act's least, the effect's and, on the grant path, the grant's. The caller's strength
  //    and the grant's least are words of the strengths' list (review 4231 F-D): a value that only coerces to a word is not a
  //    strength, so it refuses here, and step 14's staging only ever reads a real word. The rows' leasts are the catalogue's.
  // @anchor may-act-read-strengths
  if (grant !== null && !isStrength(grant.leastStrength)) {
    return no('identity-too-weak', 'identity', said`grant ${grant.id}'s least strength, ${grant.leastStrength}, is not a strength`);
  }
  if (!isStrength(facts.caller)) return no('identity-too-weak', 'identity', said`the caller's strength, ${facts.caller}, is not a strength`);
  // @anchor may-act-read-row-strengths
  let need = row.leastStrength;
  if (effRow !== null) need = strongest(need, effRow.leastStrength);
  if (grant !== null) need = strongest(need, grant.leastStrength);
  if (!strengthAtLeast(facts.caller, need)) return no('identity-too-weak', 'identity', said`the caller is ${facts.caller}, and the act needs ${need}`);
  // 5. Isolation, on the command and grant paths only (H28), in the positive form (review 4224): a measured separate user or
  //    host goes on, `shared-user` refuses, and any other read, the unread one included, is its own word.
  if (onGrant || onCommand) {
    // @anchor may-act-read-isolation
    const iso = facts.isolation;
    if (!isObj(iso)) return no('unmeasured', 'isolation', said`the isolation read is not a read: ${iso}`);
    if (iso.kind === 'measured' && iso.word === 'shared-user') return no('server-not-isolated', 'isolation', said`the server is shared-user (${iso.cause})`);
    if (iso.kind !== 'measured' || !ISOLATED_WORDS.includes(iso.word)) {
      const what = iso.kind === 'unmeasured' ? said`unmeasured: ${iso.why}`
        : said`not one this build knows: ${(iso as { readonly kind: unknown }).kind} ${(iso as { readonly word?: unknown }).word}`;
      return no('unmeasured', 'isolation', said`the isolation read is ${what}`);
    }
  }
  // 6. The cell (F4), in the positive form (review 4224): a cell outside the four an act may pass with is unread; under
  //    `by-grant` only the grant and command paths go on.
  // @anchor may-act-read-cell
  if (!PASSING_CELLS.includes(facts.cell)) return no('unmeasured', 'cell', said`the cell is unknown, ${facts.cell}`);
  if (facts.cell === 'by-grant' && !onGrant && !onCommand) return no('operator-only', 'cell', said`the cell is by-grant, and the path is ${path.cover}`);
  // 7. The arming, under `armed`: an arming that is not read as `true` or `false` refuses here, before the blind check can
  //    defer, because a refusal after a `defer` would let a clearer blind check lower the answer (monotonicity).
  // @anchor may-act-read-arming
  const armedLive: unknown = facts.armedLive;
  if (facts.cell === 'armed' && armedLive !== true && armedLive !== false) return no('unmeasured', 'arming', 'whether the kind is armed is unmeasured');
  // 16. The mode of every allow below: `armed` live or shadow, `proposal` staged as a proposal, otherwise act.
  const mint = (word: MayActAllowWord, step: MayActStep, authority: ActAuthority, read: string): PathAnswer => {
    const cell = facts.cell;
    if (cell === 'armed') return { kind: 'allowed', word, mode: armedLive === true ? 'live' : 'shadow', authority, evidence: ev(step, path, read) };
    if (cell === 'proposal') return { kind: 'allowed', word: 'staged', mode: 'proposal', authority, evidence: ev(step, path, read) };
    return { kind: 'allowed', word, mode: 'act', authority, evidence: ev(step, path, read) };
  };
  // 8. A command: allow, the command spent by the door's transaction.
  if (path.cover === 'command') return mint('allow', 'command', { kind: 'command', id: path.id }, said`command ${path.id} covers every member`);
  // 9. Not an answer, decided from the row (F2), by class none or a request: allow.
  if (!row.answer && path.cover === 'none') return mint('allow', 'not-an-answer', { kind: 'none', id: null }, 'class none, and not an answer');
  if (!row.answer && path.cover === 'operator-request') {
    return mint('allow', 'not-an-answer', { kind: 'request', id: path.id }, said`request ${path.id} covers every member, and it is not an answer`);
  }
  // 10. Evidence, for an answer or the grant path. The answer facts' kind is first read here, in the positive form (review 4224
  //     F2): `answer` goes on, `not-an-answer` is an unread fact (or, for a row that is not an answer, too weak), and any other
  //     kind is unread. So steps 11 and 13 below only ever see an `answer`.
  // @anchor may-act-read-answer
  const a = facts.answer;
  if (row.answer || onGrant) {
    if (!isObj(a)) return no('unmeasured', 'evidence', said`the answer facts are not a record: ${a}`);
    if (a.kind === 'not-an-answer') {
      if (row.answer) return no('unmeasured', 'evidence', "the answer's verdicts were not gathered");
      return no('evidence-too-weak', 'evidence', 'the grant path needs evidence, and the act carries no answer facts');
    }
    if (a.kind !== 'answer') return no('unmeasured', 'evidence', said`the answer facts are of an unknown kind, ${(a as { readonly kind: unknown }).kind}`);
    // @anchor may-act-read-evidence
    if (a.evidence === 'unmeasured') return no('unmeasured', 'evidence', 'the evidence verdict is unmeasured');
    if (a.evidence !== 'enough') return no('evidence-too-weak', 'evidence', said`the evidence is ${a.evidence}`);
  }
  // 11. askOrAct, for an answer, except a ruling on an entrusted item: the operator priced the ask when they tapped (spec §2.3).
  if (row.answer && a.kind === 'answer' && !skipAskOrAct) {
    // @anchor may-act-read-ask-or-act
    if (a.askOrAct === 'unmeasured') return no('unmeasured', 'ask-or-act', 'askOrAct is unmeasured');
    if (a.askOrAct !== 'act') return no('ask-is-cheaper', 'ask-or-act', said`askOrAct says ${a.askOrAct}`);
  }
  // 12. By class none, an entry or a request: allow.
  if (path.cover === 'none') return mint('allow', 'by-cover', { kind: 'none', id: null }, 'class none');
  if (path.cover === 'stated-entry') return mint('allow', 'by-cover', { kind: 'entry', id: path.id }, said`entry ${path.id} covers every member`);
  if (path.cover === 'entrusted') return mint('allow', 'by-cover', { kind: 'entrusted', id: path.id }, said`entrustment ${path.id} covers every member`);
  if (path.cover === 'operator-request') return mint('allow', 'by-cover', { kind: 'request', id: path.id }, said`request ${path.id} covers every member`);
  // 13. The blind check, by grant, read in the positive form (review 4213 F1): only a passing word goes on; every other value,
  //     `not-clear`, `shadow` or one this build does not know, defers.
  // @anchor may-act-read-blind-check
  if (a.kind === 'answer' && !BLIND_CHECK_PASSES.includes(a.blindCheck)) {
    return no('defer', 'blind-check', said`the blind check is ${a.blindCheck}`);
  }
  const authority: ActAuthority = { kind: 'grant', id: path.id };
  // 14. Staging: an O3 member under a caller of strength `attributed`.
  if (members.some((m) => m.member === 'O3') && facts.caller === 'attributed') {
    return mint('staged', 'staging', authority, said`an O3 member under an ${facts.caller} caller, by grant ${path.id}`);
  }
  // 15. Otherwise allow by grant.
  return mint('allow-by-grant', 'by-grant', authority, said`grant ${path.id} covers every member`);
}

// ------------------------------------------------------------------------------------------------- the entrustment cell

const fieldOf = (o: object, k: string): unknown => (o as Readonly<Record<string, unknown>>)[k];
/** A row the cell can read: a known kind, a number id, and a revision that is a number or text. */
const isRowRef = (v: unknown): v is EntrustRowRef => isObj(v) && (fieldOf(v, 'kind') === 'item' || fieldOf(v, 'kind') === 'ask')
  && typeof fieldOf(v, 'id') === 'number' && (typeof fieldOf(v, 'revision') === 'number' || typeof fieldOf(v, 'revision') === 'string');
/** A latch the cell can read: its cause is text. Its cap is not read, because any standing latch refuses whatever its cap (Q4). */
const isLatchRead = (v: unknown): v is EntrustLatch => isObj(v) && typeof fieldOf(v, 'cause') === 'string';
/** A binding the cell can read: its cause is text and its cap one of the rungs. */
const isBindingRead = (v: unknown): v is Binding => isObj(v) && typeof fieldOf(v, 'cause') === 'string' && isRung(fieldOf(v, 'cap'));
/** A read-by entry the cell can read: its cause and its reader are text. */
const isReadByRead = (v: unknown): v is ReadByEntry => isObj(v) && typeof fieldOf(v, 'cause') === 'string' && typeof fieldOf(v, 'reader') === 'string';
/** A stored row the cell can read: each field the predicate reads, of the type it reads, its words each from its L0 list. */
const isStoredRead = (v: unknown): v is EntrustStoredRow => isObj(v)
  && (fieldOf(v, 'itemKind') === null || (ITEM_KINDS as readonly unknown[]).includes(fieldOf(v, 'itemKind')))
  && typeof fieldOf(v, 'hasAction') === 'boolean' && Number.isInteger(fieldOf(v, 'optionsCount')) && (fieldOf(v, 'optionsCount') as number) >= 0
  && (fieldOf(v, 'storedClass') === null || typeof fieldOf(v, 'storedClass') === 'string')
  && (ENTRUST_ASK_ME_WORDS as readonly unknown[]).includes(fieldOf(v, 'askMe')) && (ENTRUST_VIA_WORDS as readonly unknown[]).includes(fieldOf(v, 'via'));
/** A list of class words: an array whose every element is one of the classes' list. */
const isClassList = (v: unknown): v is readonly OverlordClass[] => Array.isArray(v) && v.every((c) => (OVERLORD_CLASSES as readonly unknown[]).includes(c));
/** The binding cause an entrusted ruling is not refused for: the isolation step answers it in its own word (Q4). */
const isExempt = (cause: string): boolean => (ENTRUST_EXEMPT_CAUSES as readonly string[]).includes(cause);
/** A cause as the cell names it: the ladder's own key, or `unknown` for one this build does not know as what it stands as. */
const causeNamed = (cause: string, known: boolean): string => (known ? cause : ENTRUST_UNKNOWN_CAUSE);
const stop = (step: MayActStep, head: EntrustCellHead, param: string | null, read: string): MayActAnswer =>
  ({ kind: 'entrust-refused', reason: { head, param }, evidence: ev(step, null, read) });

/** The entrustment cell (spec §2.3), for a `rule-entrusted` act: first match, `null` when the ruling goes on to the covers.
 *  `effect` is the effect the ruling carries, and `memberWords` its own class members. `refusing` is the readers whose read-by
 *  conditions refuse. */
function entrustCell(effect: string | null, memberWords: readonly OverlordClass[], facts: MayActFacts, refusing: readonly string[]): MayActAnswer | null {
  // 1. The one target: the entrustment's row, at its revision, with its own effect, while it is handed, or staged at the commit
  //    re-check.
  const en: unknown = facts.entrust;
  if (!isObj(en)) return stop('entrust-target', 'unmeasured', null, said`the entrustment fact, ${en}, is not a record`);
  const kind: unknown = fieldOf(en, 'kind');
  if (kind === 'none') return stop('entrust-target', 'entrustment-ended', null, 'no entrustment is open on this row');
  if (kind !== 'open') return stop('entrust-target', 'unmeasured', null, said`the entrustment fact is of an unknown kind, ${kind}`);
  const open = en as Extract<EntrustFacts, { readonly kind: 'open' }>;
  const state: unknown = open.state;
  if (!isEntrustState(state)) return stop('entrust-target', 'unmeasured', null, said`the entrustment's state, ${state}, is not one this build knows`);
  if (!ENTRUST_RULING_STATES.includes(state)) return stop('entrust-target', 'entrustment-ended', null, said`the entrustment is ${state}, and only a handed or staged one rules`);
  if (!isRowRef(open.row) || !isRowRef(open.answerRow) || typeof open.id !== 'number') {
    return stop('entrust-target', 'unmeasured', null, 'the entrustment, its row or the row the answer names was not read');
  }
  const row = open.row;
  const answered = open.answerRow;
  if (row.kind !== answered.kind || row.id !== answered.id) return stop('entrust-target', 'not-the-entrusted-row', null, said`the answer names ${answered.kind} ${answered.id}, not ${row.kind} ${row.id}`);
  if (row.revision !== answered.revision) return stop('entrust-target', 'revision-stale', null, said`the answer names revision ${answered.revision}, and the entrustment ${row.revision}`);
  // The one effect (review 5210 N1): a tap covers only the class and effect stated (spec "In short"), so the cell does not rest on
  // a door to bind them. The row as it was stored passes L0's own predicate, read as the entrusted row's kind, and its effect is the
  // one the ruling carries. A refusal is one reason, `not-the-entrusted-effect`; what the predicate could not read stays unmeasured.
  const stored: unknown = open.stored;
  if (!isStoredRead(stored)) return stop('entrust-target', 'unmeasured', null, 'the entrusted row as it was stored was not read, or is not of its type');
  const may = entrustable({ ...stored, rowKind: row.kind });
  if (!may.ok) {
    return stop('entrust-target', may.reason.head === 'unmeasured' ? 'unmeasured' : 'not-the-entrusted-effect', null, said`the entrusted row is not entrustable: ${entrustReasonText(may.reason)}`);
  }
  if (may.effect !== effect) return stop('entrust-target', 'not-the-entrusted-effect', null, said`the ruling carries ${effect}, and the entrusted row ${may.effect}`);
  // 2. The ladder, failing closed: an unread ladder or latch list is unmeasured; then any standing latch, any binding cause at or
  //    below advise and any read-by condition whose reader is placed refusing. Causes are read from the ladder's answer. A standing
  //    latch refuses whatever its cap (Q4, D-9482): `effectiveRung`'s binding drops a latch capped above the rung.
  const ladder: unknown = open.ladder;
  const latchList: unknown = open.latches;
  const bindingList: unknown = isObj(ladder) ? fieldOf(ladder, 'binding') : undefined;
  const readByList: unknown = isObj(ladder) ? fieldOf(ladder, 'readBy') : undefined;
  if (!Array.isArray(latchList) || !latchList.every(isLatchRead) || !Array.isArray(bindingList) || !bindingList.every(isBindingRead)
    || !Array.isArray(readByList) || !readByList.every(isReadByRead)) {
    return stop('entrust-ladder', 'unmeasured', null, 'the ladder read or its standing latches were not read, or are not of their types');
  }
  const latches = latchList as readonly EntrustLatch[];
  const binding = bindingList as readonly Binding[];
  const readBy = readByList as readonly ReadByEntry[];
  const standing = latches[0];
  if (standing !== undefined) return stop('entrust-ladder', 'entrust-refused', causeNamed(standing.cause, standing.known === true), said`a latch stands: ${standing.cause}`);
  const low = binding.find((b) => rungRank(b.cap) <= rungRank('advise') && !isExempt(b.cause));
  if (low !== undefined) return stop('entrust-ladder', 'entrust-refused', causeNamed(low.cause, low.known === true), said`the ladder binds ${low.cause} at ${low.cap}`);
  const held = readBy.find((x) => refusing.includes(x.reader));
  if (held !== undefined) return stop('entrust-ladder', 'entrust-refused', held.cause, said`${held.cause} is read by ${held.reader}`);
  // 3. Isolation, on every path: a measured separate user or host with no shared-user cause standing. A ruling on an item whose
  //    members are none or only O5 is then marked to stage (Q4); any other is refused with the read's own word, never with the cause.
  const iso: unknown = facts.isolation;
  const word: unknown = isObj(iso) && fieldOf(iso, 'kind') === 'measured' ? fieldOf(iso, 'word') : undefined;
  const separate = ISOLATED_WORDS.includes(word as IsolationWord);
  const sharedHere = binding.some((b) => isExempt(b.cause));
  let toStage = false;
  if (!separate || sharedHere) {
    if (row.kind === 'item' && memberWords.every((w) => w === 'O5')) toStage = true;
    else return stop('entrust-isolation', word === 'shared-user' ? 'server-not-isolated' : 'unmeasured', null, said`the server is not shown isolated: ${word}`);
  }
  // 4. C81, then the stated and added members: only what the effect's own members already hold.
  const subject: unknown = open.goalsSubject;
  if (subject === CHANGES_GOALS) return stop('entrust-subject', 'operator-only', CHANGE_GOAL, "the effect changes a goals version's definition of done or its pin");
  if (typeof subject !== 'string' || !Object.hasOwn(GOALS_SUBJECT_MAP, subject) || subject === 'unmeasured') {
    return stop('entrust-subject', 'unmeasured', null, said`the goals subject, ${subject}, was not read`);
  }
  const stated: unknown = open.statedMembers;
  const added: unknown = open.addedMembers;
  if (!isClassList(stated) || !isClassList(added)) return stop('entrust-subject', 'unmeasured', null, 'the stated or the added members were not read');
  if (stated.includes('unknown') || added.includes('unknown')) return stop('entrust-subject', 'unmeasured', null, 'a stated or added member is a class this build does not know');
  const strayStated = stated.find((c) => !memberWords.includes(c));
  const strayAdded = added.find((c) => !memberWords.includes(c));
  const stray = strayStated ?? strayAdded;
  if (stray !== undefined) return stop('entrust-subject', 'operator-only', stray, said`${stray} is outside the effect's own members`);
  if (row.kind === 'ask' && memberWords.includes('O3')) return stop('entrust-subject', 'operator-only', 'O3', 'an ask is never answered for an O3 member');
  // 5. Staging, which this build lacks: every O3 ruling, and every ruling step 3 marked, is refused until it is built. At the commit
  //    re-check, state `staged`, nothing is staged again.
  if (state !== 'staged' && (memberWords.includes('O3') || toStage)) {
    return stop('entrust-staging', 'entrust-refused', ENTRUST_STAGING_ABSENT, 'the ruling would be staged, and staging is not built');
  }
  return null;
}

// --------------------------------------------------------------------------------------------------------- the decider

/** H24's decider (§6), with a trailing row lookup so a test can run it over synthetic rows (F11), and the readers the entrustment
 *  cell refuses on (a test places a synthetic one; production passes none, so L0's list stands). */
export function overlordMayAct(act: OverlordActKind, effect: string | null, target: ActTarget, grants: readonly GrantFact[],
  facts: MayActFacts, now: number, lookup: ActRowLookup = actRow, refusing: readonly string[] = ENTRUST_REFUSING_READERS): MayActAnswer {
  // @anchor may-act-read-act-kind
  const row = lookup(act);
  // 1. What it may carry (F1).
  const carry = mayCarryRefusal(row, effect, lookup);
  if (carry !== null || row === null) return refused('operator-only', ev('may-carry', null, carry ?? ''));
  const effRow = effect === null ? null : lookup(effect);
  // 2. The effect's ceiling (F9). A verdict that is neither `not-asked` nor an object cannot say (review 4231 F-C).
  // @anchor may-act-read-effect-ceiling
  const ec = facts.effectCeiling;
  if (ec !== CEILING_NOT_ASKED && !isObj(ec)) return refused('unmeasured', ev('effect-ceiling', null, said`the ceiling verdict, ${ec}, is not a verdict`));
  if (ec === CEILING_NOT_ASKED) {
    if (effRow !== null && effRow.ceiling.kind === 'counted') {
      return { kind: 'ceiling', verdict: { pass: false, word: 'unavailable', group: effRow.ceiling.group, why: "the effect's ceiling was not asked", latch: null },
        evidence: ev('effect-ceiling', null, "the effect's ceiling was not asked") };
    }
  } else if ((ec as { readonly pass: unknown }).pass !== true) {
    // In the positive form (review 4224): only a verdict that passes as `true` goes on; any other is the ceiling's answer.
    const v = ec as CeilingRefusal;
    return { kind: 'ceiling', verdict: v, evidence: ev('effect-ceiling', null, said`the ceiling verdict refused: ${v.word} in ${v.group}`) };
  }
  // 3. The effective class and its covers (F1).
  const members = effectiveClasses(act, effect, lookup);
  // 2.1 to 2.5. The entrustment cell, for a ruling only, before any cover (spec §2.3): its refusals answer in their own arm. A
  // ruling reads no grant (Q2): its one cover is the entrustment, so the grants it was given are dropped, malformed or not.
  if (act === RULE_ENTRUSTED) {
    grants = [];
    const cell = entrustCell(effect, members.map((m) => m.member), facts, refusing);
    if (cell !== null) return cell;
  }
  const rowOf = (m: ClassMember): OverlordActRow => (m.from === 'act' ? row : effRow!);
  let paths: { readonly path: MayActPath; readonly grant: GrantFact | null }[];
  let unread: string | null = null;
  if (members.length === 0) paths = [{ path: { cover: 'none' }, grant: null }];
  else {
    // The grants, read as a list of grant rows (review 4231 F-C): a list that is not an array, or a row that is not an object with
    // a number id, is an unread cover; the rows that read go on.
    // @anchor may-act-read-grants
    const kept: readonly GrantFact[] = Array.isArray(grants) ? grants.filter(isGrantRecord) : [];
    const shapes: string[] = [];
    const vs = coverVerdicts(act, effect, members, rowOf, target, kept, facts, now, shapes);
    if (!Array.isArray(grants)) shapes.push(said`the grants, ${grants}, which are not a list`);
    else if (kept.length !== grants.length) shapes.push('a grant that is not a row with a numbered id');
    unread = vs.map((v) => (v.verdict.kind === 'unmeasured' ? v.verdict.fact : null)).find((f) => f !== null) ?? shapes[0] ?? null;
    paths = vs.filter((v) => v.verdict.kind === 'covers')
      .map((v) => ({ path: v.path, grant: v.path.cover === 'grant' ? kept.find((g) => g.id === (v.path as { id: number }).id)! : null }));
    if (paths.length === 0) {
      const named = members.map((m) => m.member).join(', ');
      return unread !== null ? refused('unmeasured', ev('covers', null, said`${unread} is unmeasured`))
        : refused('operator-only', ev('covers', null, said`no cover covers every member (${named})`));
    }
  }
  // 4 to 16 over each path; the best answers (slug `the-best-cover-answers`).
  let best: PathAnswer | null = null;
  for (const p of paths) {
    const r = runPath(p.path, row, effRow, members, p.grant, facts, act === RULE_ENTRUSTED);
    if (best === null || mayActRank(r) > mayActRank(best)) best = r;
  }
  const b = best!;
  if (b.kind === 'refused') {
    // A cover whose fact was not read might have allowed: a plain refusal names that fact (the coordinator's item 5). A `defer`
    // stands, because it ranks above `unmeasured` and removing the unread cover would raise the answer back to it.
    return unread !== null && b.word !== 'defer' ? refused('unmeasured', ev('covers', null, said`${unread} is unmeasured`)) : refused(b.word, b.evidence);
  }
  // The facts the allow binds, held to their types (review 4231): one that is not answers `unmeasured` at the step and on the
  // path that would have allowed.
  const notBound = boundUnread(target, facts);
  if (notBound !== null) return refused('unmeasured', ev(b.evidence.step, b.evidence.path, notBound));
  const p = programmeOf(target);
  return { kind: 'allowed', evidence: b.evidence, allow: mintMayActAllow({
    word: b.word, mode: b.mode, authority: b.authority, act, effect: effect as OverlordActKind | null,
    target: { programme: p.kind === 'one' ? p.id : null, incarnation: p.kind === 'one' ? p.incarnation : null },
    naturalKey: facts.naturalKey, cell: facts.cell, generation: facts.generation,
  }) };
}
