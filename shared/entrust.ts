// The words an entrustment is made of (delegated rulings spec 2026-12-02 section 2.2 to 2.7, Tables 2b, 2e to 2h and Figure 1;
// plan `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` Task 2). Ring L0, context K: pure vocabulary and pure
// functions, no I/O. It imports sibling `shared/` files only and no `node:*` module, because the PWA bundles it. Every union is
// the key set of a const map, with its runtime list beside it. A reader of a value it does not know answers `unknown`, never a
// near word. The plain sentences stay the console's (PR 8); the cell that uses these words is `overlordMayAct`'s (Task 3).
import {
  CLASS_COVERS, OVERLORD_ACT_KINDS, OVERLORD_CLASSES, PICK_OPTION, classMembersOf, isOverlordActKind, readStoredEffect,
  type CoverKind, type ItemEffect, type OverlordClass,
} from './overlord.js';
import { LADDER_READERS, isLadderCauseKey, rungRank, type LadderCause, type LadderReader, type Rung } from './overlord-ladder.js';
import type { ItemKind } from './ledgers.js';

// ---------------------------------------------------------------------------------------------- states and moves (Figure 1)

/** An entrustment's six states. `ruled`, `returned` and `withdrawn` are terminal. */
export const ENTRUST_STATE_MAP = {
  queued: 'tapped or batched, waiting for the lane to hand it over',
  handed: 'handed to the Overlord, which is ruling on it',
  staged: 'ruled, held for the ten-minute veto window before it commits',
  ruled: 'ruled and committed',
  returned: 'back on the operator\'s list, with a reason',
  withdrawn: 'ended by the operator: Take back, Veto, Stop or their own answer',
} as const;
export type EntrustState = keyof typeof ENTRUST_STATE_MAP;
export const ENTRUST_STATES = Object.keys(ENTRUST_STATE_MAP) as EntrustState[];
export function isEntrustState(v: unknown): v is EntrustState {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ENTRUST_STATE_MAP, v);
}

export interface EntrustTransition { readonly from: EntrustState; readonly to: EntrustState; readonly trigger: string }
/** Figure 1's ten edges and no others, each with its trigger in the figure's words. */
export const ENTRUST_TRANSITIONS: readonly EntrustTransition[] = [
  { from: 'queued', to: 'handed', trigger: 'the lane hands it over' },
  { from: 'queued', to: 'withdrawn', trigger: 'Take back, Stop, or your own answer' },
  { from: 'queued', to: 'returned', trigger: 'row moved, refused, or its deadline passed' },
  { from: 'handed', to: 'ruled', trigger: 'class none or a stated fact after the split install, or a switch set to shadow' },
  { from: 'handed', to: 'staged', trigger: 'an O3 ruling, a switch set live, or any other ruling before the split install' },
  { from: 'handed', to: 'returned', trigger: 'hand-back, deadline, not ready, refused, row moved' },
  { from: 'handed', to: 'withdrawn', trigger: 'Take back, Stop, or your own answer' },
  { from: 'staged', to: 'ruled', trigger: 'the window ran out, and the commit passed' },
  { from: 'staged', to: 'withdrawn', trigger: 'Veto, Answer now, or your own answer' },
  { from: 'staged', to: 'returned', trigger: 'voided, row moved, or the window not run in eight hours' },
];
export function entrustMoveAllowed(from: EntrustState, to: EntrustState): boolean {
  return ENTRUST_TRANSITIONS.some((t) => t.from === from && t.to === to);
}

const MINUTE = 60_000;
const HOUR = 3_600_000;
/** A deadline in Table 2g: the state it applies to, its wall-time bound and (the veto window only) its observed-time bound, the
 *  terminal states it ends in, and the heads of the reasons it returns with. */
export interface EntrustDeadline {
  readonly state: EntrustState;
  readonly wallMs: number;
  readonly observedMs: number | null;
  readonly endsIn: readonly EntrustState[];
  readonly reasons: readonly EntrustReturnHead[];
}
/** Table 2g. Each is fixed when the state is entered and never moved. A batch member's bound is measured from the batch's start. */
export const ENTRUST_DEADLINES = {
  'queued-tap': { state: 'queued', wallMs: 30 * MINUTE, observedMs: null, endsIn: ['returned'], reasons: ['not-ready', 'queued-too-long'] },
  'queued-batch': { state: 'queued', wallMs: 3 * HOUR, observedMs: null, endsIn: ['returned'], reasons: ['timed-out'] },
  handed: { state: 'handed', wallMs: 20 * MINUTE, observedMs: null, endsIn: ['returned'], reasons: ['timed-out'] },
  staged: { state: 'staged', wallMs: 8 * HOUR, observedMs: 10 * MINUTE, endsIn: ['ruled', 'returned'], reasons: ['window-not-run'] },
} as const satisfies Readonly<Record<string, EntrustDeadline>>;
export type EntrustDeadlineKey = keyof typeof ENTRUST_DEADLINES;
export const ENTRUST_DEADLINE_KEYS = Object.keys(ENTRUST_DEADLINES) as EntrustDeadlineKey[];
/** The most members one batch holds (spec section 3). */
export const ENTRUST_BATCH_MAX = 50;

/** The terminal states: those no edge leaves. Derived, never listed by hand. */
export const ENTRUST_TERMINAL_STATES: readonly EntrustState[] =
  ENTRUST_STATES.filter((s) => !ENTRUST_TRANSITIONS.some((t) => t.from === s));
/** The states in which the cell may allow a ruling ("the one-target rule"): `staged` only at the commit re-check. */
export const ENTRUST_RULING_STATES: readonly EntrustState[] = ['handed', 'staged'];

// ------------------------------------------------------------------------------------------------ return reasons (Table 2h)

type ReasonDecider = 'door' | 'overlord' | 'cell' | 'lane' | 'decider' | 'restore' | 'coordinator';
type ReasonParam = 'member' | 'cause' | 'readiness' | 'verdict' | 'why' | 'release';
interface ReturnReasonRow { readonly decidedBy: readonly ReasonDecider[]; readonly param: ReasonParam | null }

/** Why an item comes back, keyed by the head word; each row names who decides it and its parameter kind (`null`: it takes none).
 *  `not-entrustable` is the door's refusal at the tap (Q6, Table 2j). */
export const ENTRUST_RETURN_REASON_MAP = {
  'no-stated-class': { decidedBy: ['door'], param: null },
  'operator-only': { decidedBy: ['overlord', 'cell'], param: 'member' },
  'only-you-know': { decidedBy: ['overlord'], param: null },
  'needs-your-direction': { decidedBy: ['overlord'], param: null },
  'options-do-not-fit': { decidedBy: ['overlord'], param: null },
  'evidence-too-weak': { decidedBy: ['cell'], param: null },
  'server-not-isolated': { decidedBy: ['cell'], param: null },
  unmeasured: { decidedBy: ['cell'], param: null },
  'entrust-refused': { decidedBy: ['cell'], param: 'cause' },
  'not-ready': { decidedBy: ['lane'], param: 'readiness' },
  'queued-too-long': { decidedBy: ['lane'], param: null },
  'rung-not-raised': { decidedBy: ['door', 'lane'], param: null },
  released: { decidedBy: ['door', 'lane'], param: 'release' },
  'ceiling-reached': { decidedBy: ['lane'], param: null },
  'timed-out': { decidedBy: ['lane'], param: null },
  'window-not-run': { decidedBy: ['lane'], param: null },
  voided: { decidedBy: ['lane'], param: null },
  'row-moved': { decidedBy: ['lane'], param: null },
  'switch-refused': { decidedBy: ['decider'], param: 'verdict' },
  restored: { decidedBy: ['restore'], param: null },
  'no-other-way': { decidedBy: ['coordinator'], param: null },
  'not-entrustable': { decidedBy: ['door'], param: 'why' },
} as const satisfies Readonly<Record<string, ReturnReasonRow>>;
export type EntrustReturnHead = keyof typeof ENTRUST_RETURN_REASON_MAP;
export const ENTRUST_RETURN_HEADS = Object.keys(ENTRUST_RETURN_REASON_MAP) as EntrustReturnHead[];
function isEntrustReturnHead(v: string): v is EntrustReturnHead {
  return Object.prototype.hasOwnProperty.call(ENTRUST_RETURN_REASON_MAP, v);
}

/** A reason: its head, and the parameter its head takes (`null` where it takes none). */
export type EntrustReason = { readonly head: EntrustReturnHead; readonly param: string | null };

/** The cause word of an `entrust-refused` for a latch or condition this build does not know. */
export const ENTRUST_UNKNOWN_CAUSE = 'unknown';
/** The cause word of an `entrust-refused` for a ruling the cell would stage, until staging is built (PR 6). */
export const ENTRUST_STAGING_ABSENT = 'staging-absent';

/** The cell's own refusals (plan Q7: the cell answers its own arm), keyed by head, each with its parameter kind.
 *  `not-the-entrusted-effect` (review 5210 N1): a tap covers only the class and effect stated, so a ruling whose effect is not
 *  the entrusted row's own, or whose row the `entrustable` predicate refuses, is not this entrustment's to rule. */
export const ENTRUST_CELL_REASON_MAP = {
  'entrust-refused': { param: 'cause' },
  'operator-only': { param: 'member' },
  'server-not-isolated': { param: null },
  unmeasured: { param: null },
  'revision-stale': { param: null },
  'not-the-entrusted-row': { param: null },
  'not-the-entrusted-effect': { param: null },
  'entrustment-ended': { param: null },
} as const satisfies Readonly<Record<string, { readonly param: ReasonParam | null }>>;
export type EntrustCellHead = keyof typeof ENTRUST_CELL_REASON_MAP;
export const ENTRUST_CELL_HEADS = Object.keys(ENTRUST_CELL_REASON_MAP) as EntrustCellHead[];
export type EntrustCellReason = { readonly head: EntrustCellHead; readonly param: string | null };

/** A reason as text: `head`, or `head:param` (`operator-only:O2`, `entrust-refused:act-ceiling-hit`, `not-ready:renewing`). */
export function entrustReasonText(r: EntrustReason | EntrustCellReason): string {
  return r.param === null ? r.head : `${r.head}:${r.param}`;
}

/** The predicate's why-words (Q6). */
export const NOT_ENTRUSTABLE_WHY_MAP = {
  secret: 'a secret never reaches a session',
  action: 'an action is a door act, not an option',
  task: 'a task (a do item) is the operator\'s to do',
  'no-options': 'with no options there is nothing to pick',
  'ask-me': 'an "Ask me" row is the operator\'s by their own mark',
  'unknown-effect': 'the stored effect is one this build does not know',
  'spec-or-scope-in-a-batch': 'a spec approval or a scope widening is never ruled in a batch',
} as const;
export type NotEntrustableWhy = keyof typeof NOT_ENTRUSTABLE_WHY_MAP;
export const NOT_ENTRUSTABLE_WHYS = Object.keys(NOT_ENTRUSTABLE_WHY_MAP) as NotEntrustableWhy[];

/** A class member word, an act kind, or `change-goal` (C81's derived subject, which is no catalogue row). */
function isMemberParam(p: string): boolean {
  const known = (OVERLORD_CLASSES as readonly string[]).includes(p) && p !== 'unknown';
  return known || isOverlordActKind(p) || p === 'change-goal';
}
function paramFits(kind: ReasonParam, p: string): boolean {
  switch (kind) {
    case 'member': return isMemberParam(p);
    case 'cause': case 'readiness': case 'verdict': return isLadderCauseKey(p);
    case 'why': return isLadderCauseKey(p) && (NOT_ENTRUSTABLE_WHYS as readonly string[]).includes(p);
    case 'release': return p === 'rung';
  }
}

/** One reason read back from its text. `unknown` for a non-string, an unknown head, a head that takes a parameter given none, a
 *  head that takes none given one, and a parameter that fails its kind's check: never a near word. */
export function readEntrustReason(text: unknown): EntrustReason | 'unknown' {
  if (typeof text !== 'string') return 'unknown';
  const at = text.indexOf(':');
  const head = at === -1 ? text : text.slice(0, at);
  const param = at === -1 ? null : text.slice(at + 1);
  if (!isEntrustReturnHead(head)) return 'unknown';
  const kind: ReasonParam | null = ENTRUST_RETURN_REASON_MAP[head].param;
  if (kind === null) return param === null ? { head, param: null } : 'unknown';
  if (param === null || !paramFits(kind, param)) return 'unknown';
  return { head, param };
}

// --------------------------------------------------------------------------------------- the exemption and the readers (Q3, Q4)

/** The one binding cause an entrusted ruling is not refused for: the isolation step answers it in its own word (Q4). */
export const ENTRUST_EXEMPT_CAUSES: readonly LadderCause[] = ['shared-user'];

/** Where each ladder reader stands for a ruling: `refuses` it, or `passes` it because an earlier step already refused. The Record
 *  type makes a reader that is not placed a compile error. `launch-profile-unmet` passes: the gate order's step 6 refuses it for
 *  every door before any decider runs, so the cell need not. `askOrAct`, arming and the grants lane join `LADDER_READER_MAP` in W3
 *  and must be placed here (D-9481: a table typed over every reader, not a list of names). */
export const ENTRUST_READER_PLACES: Readonly<Record<LadderReader, 'refuses' | 'passes'>> = {
  'launch-profile-unmet': 'passes',
};
/** The readers the cell refuses on, derived from the places. */
export const ENTRUST_REFUSING_READERS: readonly LadderReader[] = LADDER_READERS.filter((r) => ENTRUST_READER_PLACES[r] === 'refuses');

// ------------------------------------------------------------------------------------------------------ the rung reason

/** Why the Overlord may not rule for want of a rung (Table 2h): the operator's own rung below `advise` (never raised, Pause or a
 *  step-down), which wins when a cap also holds; or the operator's rung at or above `advise` with a cap holding the effective rung
 *  below it; else null. "Below" is read through `rungRank`, never a list of rungs. */
export function entrustRungReason(operatorRung: Rung, effectiveRung: Rung): 'rung-not-raised' | 'released:rung' | null {
  const advise = rungRank('advise');
  if (rungRank(operatorRung) < advise) return 'rung-not-raised';
  if (rungRank(effectiveRung) < advise) return 'released:rung';
  return null;
}

// ---------------------------------------------------------------------------------------------- the entrustable predicate

/** The "Ask me" mark as it was read, and the two ways a row is entrusted: each the key set of a map, its list beside it, so the
 *  decider's cell can hold a stored row to its type without spelling a word of its own. */
const ENTRUST_ASK_ME_MAP = {
  marked: 'the operator marked the row "Ask me"',
  'not-marked': 'the row carries no "Ask me" mark',
  unmeasured: 'the mark could not be read',
} as const;
export type EntrustAskMe = keyof typeof ENTRUST_ASK_ME_MAP;
export const ENTRUST_ASK_ME_WORDS = Object.keys(ENTRUST_ASK_ME_MAP) as EntrustAskMe[];
const ENTRUST_VIA_MAP = { tap: 'one tap on one row', batch: 'one of a batch' } as const;
export type EntrustVia = keyof typeof ENTRUST_VIA_MAP;
export const ENTRUST_VIA_WORDS = Object.keys(ENTRUST_VIA_MAP) as EntrustVia[];

/** The static facts of one row the predicate reads (Tables 2b and 2f). `itemKind` is null for an ask. `storedClass` and
 *  `storedEffect` are the stored columns as they were read. `askMe` is `unmeasured` when the mark could not be read. */
export interface EntrustableRow {
  readonly rowKind: 'item' | 'ask';
  readonly itemKind: ItemKind | null;
  readonly hasAction: boolean;
  readonly optionsCount: number;
  readonly storedClass: string | null;
  readonly storedEffect: unknown;
  readonly askMe: EntrustAskMe;
  readonly via: EntrustVia;
}
export type EntrustableAnswer =
  | { readonly ok: true; readonly effect: ItemEffect; readonly members: readonly OverlordClass[] }
  | { readonly ok: false; readonly reason: EntrustReason };

/** The covers an entrustment can rest on: its own, and a stated entry (Table 2b; the catalogue holds who takes which). */
const ENTRUST_COVERS: readonly CoverKind[] = ['entrusted', 'stated-entry'];
const refused = (head: EntrustReturnHead, param: string | null = null): EntrustableAnswer => ({ ok: false, reason: { head, param } });

/** Whether one row may be entrusted, from its static facts alone; coverage is read from the catalogue (`CLASS_COVERS` and the
 *  effect row's `covers`), never a second table. First match. `change-goal` is no catalogue row: C81 is the cell's. */
export function entrustable(row: EntrustableRow): EntrustableAnswer {
  if (row.askMe === 'unmeasured') return refused('unmeasured');
  if (row.askMe === 'marked') return refused('not-entrustable', 'ask-me');
  if (row.rowKind === 'item') {
    if (row.itemKind === null) return refused('unmeasured');
    if (row.itemKind === 'secret') return refused('not-entrustable', 'secret');
    if (row.hasAction) return refused('not-entrustable', 'action');
    if (row.itemKind === 'do') return refused('not-entrustable', 'task');
  } else if (row.itemKind !== null) return refused('unmeasured');
  if (row.optionsCount < 1 && row.itemKind !== 'value') return refused('not-entrustable', 'no-options');

  const stated = classMembersOf(row.storedClass);
  if (stated.includes('unknown')) return refused('no-stated-class');
  const effect = readStoredEffect(row.storedEffect);
  if (effect === null) return refused('no-stated-class');
  if (effect === 'unknown') return refused('not-entrustable', 'unknown-effect');
  // A value item needs no options for its fact, but with none there is nothing to pick (Table 2f).
  if (effect === PICK_OPTION && row.optionsCount < 1) return refused('not-entrustable', 'no-options');

  const effectRow = OVERLORD_ACT_KINDS[effect];
  const own: readonly OverlordClass[] = effectRow.classes;
  const members = OVERLORD_CLASSES.filter((c) => stated.includes(c) || own.includes(c));
  if (Object.values(effectRow.rungs).every((cell) => cell === 'refuse') || effectRow.reversibility === 'irreversible') {
    return refused('operator-only', effect);
  }
  if (row.rowKind === 'ask' && members.length > 0) return refused('operator-only', members[0]!);
  if (members.length === 0 && effect !== PICK_OPTION) return refused('operator-only', effect);
  for (const member of members) {
    const covered = CLASS_COVERS[member].some((c) => ENTRUST_COVERS.includes(c) && effectRow.covers.includes(c));
    if (covered) continue;
    // A class no entrustment can cover is the member's; a class it could cover, on a row that does not take the cover, is the effect's.
    const coverable = CLASS_COVERS[member].some((c) => ENTRUST_COVERS.includes(c));
    return refused('operator-only', coverable ? effect : member);
  }
  if (row.via === 'batch' && members.includes('O3')) return refused('not-entrustable', 'spec-or-scope-in-a-batch');
  return { ok: true, effect, members };
}
