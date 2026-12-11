// The class an item raise and an ask release state (collaboration spec 2026-12-01 §4.3 to §4.5; plan
// `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` Tasks 2, 5 and 7). Ring L1, context C5: pure deciders, no
// I/O, no store and no clock. The item door (`ledgersRoutes.ts`) and the ask release door (`questions.ts#release`) both read a
// stated class through `readStatedClass` and turn it into the word to store through `classToStore`; the server's own items take
// theirs from `SERVER_ITEM_CLASS`; the waiting view reads `askClassOf` and `classMixOf`. The server never judges whether a
// class is right; it requires one (§4.3, Figure 4).
import type { AnswerMarkView, AnswerMarksView } from '../../../shared/answerMarks.js';
import { ITEM_TEXT_MAX, type ItemAction, type ItemKind } from '../../../shared/ledgers.js';
import {
  ASK_CLASS_UNCHECKED, ASK_CLASS_UNCLASSED, NOT_AN_ASK_CODES, PICK_OPTION, STATED_CLASSES, STATED_NONE, isItemEffect, isNotAnAskCode,
  isStatedClass, notAnAskText, type ClassMixCount, type ItemEffect, type ShownClass, type StatedClass, type StoredClass,
} from '../../../shared/overlord.js';
import { ASK_CLASS_REFUSALS, type AskClassRefusal } from '../../../shared/refusal.js';

/** The three body fields, read under each door's own name for the class (`operatorClass` on a raise, `class` on a release). */
export interface ClassFields { readonly cls: unknown; readonly notInferable: unknown; readonly reservedBy: unknown }
/** What the class is stated on: an item of its kind, or an ask. */
export type ClassSubject = ItemKind | 'ask';
/** A class the body stated, with its proof: O7's `notInferable` or O8's `reservedBy`, trimmed, and null for every other. */
export interface StatedClassRead { readonly cls: StatedClass; readonly proof: string | null }
export type ClassRefusal = { readonly ok: false; readonly why: AskClassRefusal | 'bad-request'; readonly detail: string };
export type ClassRead = { readonly ok: true; readonly stated: StatedClassRead | null } | ClassRefusal;

const refuse = (why: ClassRefusal['why'], detail: string): ClassRefusal => ({ ok: false, why, detail });
const given = (v: unknown): boolean => v !== undefined && v !== null;
/** The classes of the list proper, O1 to O8: the stated words but the stated none, which is no class. */
const LISTED_CLASSES = STATED_CLASSES.filter((c) => c !== STATED_NONE);
/** The proof field each class takes; a class with none takes neither. */
const PROOF_OF: Partial<Record<StatedClass, 'notInferable' | 'reservedBy'>> = { O7: 'notInferable', O8: 'reservedBy' };

/** A proof text: absent (no text, or empty once trimmed), the trimmed text, or refused (not a text, or over the item text
 *  bound, counted before the trim as the item door counts its texts). */
const proofText = (v: unknown): { ok: true; text: string | null } | { ok: false } => {
  if (!given(v)) return { ok: true, text: null };
  if (typeof v !== 'string' || v.length > ITEM_TEXT_MAX) return { ok: false };
  const t = v.trim();
  return { ok: true, text: t === '' ? null : t };
};

/** The stated class of a raise or a release, or its refusal (§4.3, §4.5). A missing class reads as none stated, except on a
 *  `secret` item, which is O4 by its kind (D-9317). A present class is refused when it is wrong, in shadow too: shadow forgives
 *  only a missing one. An N code is the coordinator's to rule, refused `not-an-ask` with its own text (D-9316 at the raise).
 *  O7 needs `notInferable` and O8 `reservedBy`; a proof on any other class, or with no class, is `bad-request`. The stated `none`
 *  (D-9355) is read as a class word on every subject but `secret`, where it is `bad-class` as any class but O4 is. Item raises
 *  check its pairing through `readStatedEffect`; ask releases accept the class alone until the ask effect lands in PR 9. */
export function readStatedClass(fields: ClassFields, subject: ClassSubject): ClassRead {
  const { cls } = fields;
  if (cls === undefined || cls === null) {
    if (given(fields.notInferable) || given(fields.reservedBy)) {
      return refuse('bad-request', 'notInferable and reservedBy go with the class they prove (O7, O8), and no class was given');
    }
    if (subject === 'secret') return { ok: true, stated: { cls: 'O4', proof: null } };
    return { ok: true, stated: null };
  }
  const stated = cls;
  if (isNotAnAskCode(stated)) {
    return refuse('not-an-ask', `${stated}: ${notAnAskText(stated)}. It is not an ask: rule it yourself and record the call (shared/overlord.ts)`);
  }
  if (!isStatedClass(stated)) {
    return refuse('bad-class', `the class is one of ${STATED_CLASSES.join(', ')}; ${NOT_AN_ASK_CODES[0]} to ${NOT_AN_ASK_CODES[NOT_AN_ASK_CODES.length - 1]} are not asks`);
  }
  if (subject === 'secret' && stated !== 'O4') return refuse('bad-class', 'a secret item is O4 by its kind');
  const own = PROOF_OF[stated];
  const foreign = (['notInferable', 'reservedBy'] as const).find((k) => k !== own && given(fields[k])) ?? null;
  if (foreign !== null) return refuse('bad-request', `${foreign} goes with ${foreign === 'notInferable' ? 'O7' : 'O8'} only, not ${stated}`);
  if (own === undefined) return { ok: true, stated: { cls: stated, proof: null } };
  const proof = proofText(fields[own]);
  if (!proof.ok) return refuse('bad-request', `${own} is a text of at most ${ITEM_TEXT_MAX} characters`);
  if (proof.text === null) {
    if (stated === 'O7') return refuse('needs-reason', 'O7 needs notInferable: what you read, and why you still cannot choose');
    return refuse('needs-reservation', "O8 needs reservedBy: where the operator reserved this choice (a ruling, a call record or a goals line)");
  }
  return { ok: true, stated: { cls: stated, proof: proof.text } };
}

/** The effect a raise stated, or its refusal (delegated rulings spec 2026-12-02 §2.3; plan `2026-12-04-dr-stated-none-effect.md`
 *  Task 2). Read after `readStatedClass`, with the class it stated. `null` is no effect: the body gave none, or gave null, which
 *  is optional on O1 to O8 (Q4). An effect that is no item effect (unknown, a carrier, a server act, or not text) is
 *  `bad-effect`. A stated `none` goes with the routine effect and nothing else, on a `decide` item only (D-9356); the
 *  routine effect requires a stated `none` (D-9357). Any other pairing is `effect-mismatch`. */
export type EffectRead = { readonly ok: true; readonly effect: ItemEffect | null } | ClassRefusal;
export function readStatedEffect(fields: { readonly effect?: unknown }, subject: ClassSubject, stated: StatedClassRead | null): EffectRead {
  const { effect } = fields;
  const none = stated !== null && stated.cls === STATED_NONE;
  if (effect === undefined || effect === null) {
    if (none) return refuse('effect-mismatch', `a stated ${STATED_NONE} goes with the effect ${PICK_OPTION}, and no effect was given`);
    return { ok: true, effect: null };
  }
  if (!isItemEffect(effect)) return refuse('bad-effect', 'the effect is an act kind of the Overlord catalogue, not a carrier or a server act (shared/overlord.ts)');
  if (none && effect !== PICK_OPTION) return refuse('effect-mismatch', `a stated ${STATED_NONE} goes with the effect ${PICK_OPTION}, not ${effect}`);
  if (effect === PICK_OPTION) {
    if (!none) return refuse('effect-mismatch', `the effect ${PICK_OPTION} goes with a stated ${STATED_NONE}, and no other class`);
    if (subject !== 'decide') return refuse('effect-mismatch', `the effect ${PICK_OPTION} is for a decide item, the one kind that has options to pick`);
  }
  return { ok: true, effect };
}

export type ClassToStore =
  | { readonly ok: true; readonly cls: StoredClass; readonly proof: string | null }
  | { readonly ok: false; readonly why: 'class-required'; readonly detail: string };

/** The word to store (§4.5): a stated class with its proof, live or shadow; with none, `class-required` while the `ask-class`
 *  row is live, and `unclassed` while it is shadow (D-9318), so the item or ask still reaches the operator. */
export function classToStore(stated: StatedClassRead | null, laneLive: boolean): ClassToStore {
  if (stated !== null) return { ok: true, cls: stated.cls, proof: stated.proof };
  if (laneLive) return { ok: false, why: 'class-required', detail: `state the class, ${LISTED_CLASSES[0]} to ${LISTED_CLASSES[LISTED_CLASSES.length - 1]}, or ${STATED_NONE} (shared/overlord.ts)` };
  return { ok: true, cls: ASK_CLASS_UNCLASSED, proof: null };
}

/** The class of each item the server raises with an action, by its verb (D-9315): one place a server item's class is decided,
 *  a `Record` over every verb, so a new verb is a compile error until it has a row. `raiser-states`: the switch item's
 *  coordinator states its class through the item door. No server item is O7. One is O8: the Linear rollout summary
 *  (`linear/rolloutPolicy.ts#rolloutSummaryInput`), whose proof is a fixed citation of the operator's recorded ruling of
 *  2026-11-30, which the server can write (D-9493). Every other server item takes its class from this table or its
 *  builder. */
export const SERVER_ITEM_CLASS: Readonly<Record<ItemAction['verb'], StatedClass | 'raiser-states'>> = {
  'end-run': 'O1',
  'close-refused': 'O1',
  'release-review': 'O1',
  'linear-map': 'O1',
  'linear-report': 'O1',
  'linear-drift': 'O3',
  'linear-initiatives': 'O4',
  'linear-owner': 'O5',
  'linear-team-workspace': 'O5',
  'untrusted-build': 'O4',
  'disk-lane-stall': 'O5',
  'temp-cleanup-stop': 'O1',
  'end-programme': 'O3',
  'lane-arm': 'raiser-states',
};
/** The kebab words this module spells as literals, for `mail-routes.test.ts`'s census of quoted tokens in `server/src/coord`:
 *  the class and effect refusal words (each a route's `error` with its status in `ASK_CLASS_REFUSALS`), the action verbs
 *  `SERVER_ITEM_CLASS` is keyed by, and its `raiser-states`. Derived from the maps, never a hand list. */
export function isAskClassKebab(tok: string): boolean {
  return Object.prototype.hasOwnProperty.call(ASK_CLASS_REFUSALS, tok)
    || Object.prototype.hasOwnProperty.call(SERVER_ITEM_CLASS, tok) || Object.values(SERVER_ITEM_CLASS).includes(tok as never);
}
/** A server item's class from its action, or null when its raiser states it. */
export function serverItemClass(action: ItemAction): StatedClass | null {
  const c = SERVER_ITEM_CLASS[action.verb];
  return c === 'raiser-states' ? null : c;
}

/** How an ask reached the operator and the class its parent stored (read through `readStoredClass`), from the ask list's row. */
export interface AskClassFacts {
  readonly how: 'declined' | 'lapsed' | 'released-at-mint' | 'answered'; readonly releaseClass: StoredClass | 'unknown' | null;
}

/** The class word an ask shows (§4.3): the class its parent stored when it released it; else `unchecked` for an ask nobody
 *  checked (its window lapsed, or it was minted released, D-9319, or it was answered after either); and null, no label, for an
 *  ask its parent declined before the ask-class migration. */
export function askClassOf(row: AskClassFacts): ShownClass | 'unknown' | null {
  if (row.releaseClass !== null) return row.releaseClass;
  return row.how === 'declined' ? null : ASK_CLASS_UNCHECKED;
}

type MixRow = { readonly answerMarks?: AnswerMarksView };

/** The counts by class over the rows the operator was shown (§4.3, D-9322): items by their `operatorClass`, asks by their
 *  `askClass`. A row with no class word (an item from before the ask-class migration, a declined ask from before it) is left
 *  out. A mark grants nothing and decides nothing; it is only counted. */
export function classMixOf(
  items: readonly (MixRow & { readonly operatorClass?: string | null })[],
  asks: readonly (MixRow & { readonly askClass?: string | null })[],
): Record<string, ClassMixCount> {
  const out: Record<string, { shown: number; couldAnswer: number; unmeasured: number }> = {};
  const add = (cls: string | null | undefined, mark: AnswerMarkView | undefined): void => {
    if (cls === null || cls === undefined) return;
    const c = (out[cls] ??= { shown: 0, couldAnswer: 0, unmeasured: 0 });
    c.shown += 1;
    if (mark?.state === 'marked') c.couldAnswer += 1;
    if (mark?.state === 'unmeasured') c.unmeasured += 1;
  };
  for (const i of items) add(i.operatorClass, i.answerMarks?.couldAnswer);
  for (const a of asks) add(a.askClass, a.answerMarks?.couldAnswer);
  return out;
}
