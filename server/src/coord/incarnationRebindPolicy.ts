// L1 policy (pure, no I/O), context Coordination: a renewed coordinator keeps its programme (D-9495).
// A programme is bound to a session id AND the uuid of the conversation that session holds (programme lifecycle spec
// 2026-11-24 §2, R11 rule 2): a session id reused by a new incarnation owns nothing. A renewal keeps the session id and the
// registry row (its incarnation, `$REG/<id>.generation`) and starts a new conversation, so without a rebind every renewed
// coordinator lost its programme (its calls answered `not-your-programme`). This decides when the binding follows the session
// to its new conversation, and to which uuid; the writer is `programmeLifecycleStore.ts#rebindIncarnationInTx`, through
// `bindCoordinatorInTx`, and nothing here reads a clock, the store or the registry.
//
// THE RULE. The binding moves only to the uuid the registry reads for that session NOW (`RegistryUuidRead`, measured by the
// caller), never to a uuid it does not name, and never when that read is unmeasured or finds no row: those refuse, and nothing
// moves. A ROW INCARNATION IS THE LINEAGE: a removed and recreated workspace under the same id is a new incarnation, and it is
// never handed the old one's programme. Which bindings move depends on what proves the new conversation is the same coordinator:
//   - `proven-generation` (the continuity lane, at the step that makes a generation `active` on a live walk, and on later
//     passes for a generation that is `active`): whatever start began the generation (a renewal, a /clear, a crash respawn, a
//     swap or a wake: the start's class is not asked), only when the generation recorded a row incarnation (a null incarnation
//     is no lineage), only when its OWN conversation read its card at or after its own start (`ownRead`), only when the
//     registry names exactly that generation's conversation, and only a binding whose uuid is a proven conversation of an
//     EARLIER generation of the same session AND the same row incarnation;
//   - `operator` (the operator ticked the server-minted item of a degraded renewal): only the item's own programme's binding,
//     only when the registry row's incarnation now is the incarnation of the generation the item is about, so an old item
//     ticked after the id was reused binds nothing, and only a binding whose uuid is the conversation of a generation of that
//     same session AND incarnation (review R1: the generation the item is about may be the first of a recreated row, so the
//     two incarnation readings agree while the binding is the old row's; that binding refuses `not-in-lineage`).
// A conversation counts in a lineage only when a card read by that conversation's own uuid stands at or after its start (review
// F1): a start report is stored as sent, so a minted generation alone proves nothing about its conversation. The generation's
// `proven` flag is not asked (review G1): a degrade clears it on a generation that read its card, and a cleared shadow walk sets
// it with no read. So the generation that went live is proven the same way, by its own read, never by its walk or its mode.
// A binding left unmoved for want of proof while the registry confirms the session's conversation (`StrandedBinding`) is never
// moved: the lane raises the operator an item for it (G1 (b); every start class since #4542's consolidation). Its fix is Hand
// over on the programme only for a binding shown to be of the row the registry holds now; any other gets a neutral item that
// asks the operator to check and recommends no Hand over (`STRANDED_ITEM_OF`, the security review's ruling). A binding of
// another row, by the generation's incarnation or the registry row's current one (`RegistryRowRead`), raises nothing.
// A placeholder is never moved here (review F2): a placeholder's rebinding waits for the join sweep's rule, and the operator's
// tick of an item whose programme is a placeholder bound to the session refuses `programme-placeholder`.
// A binding with a null uuid (seeded by the migration) already matches by the session id alone, so it is never moved here.
// The hand-over door to the same id (B2) is `identityPathUuid` below.

import { LEDGER_ROUTE_REFUSALS } from '../../../shared/refusal.js';

/** The registry's reading of one session's conversation uuid, as the caller measured it: three words, never one null. */
export type RegistryUuidRead =
  | { readonly kind: 'measured'; readonly uuid: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unmeasured'; readonly detail: string };

/** A row incarnation as one side read it: the registry row's (`$REG/<id>.generation`) or a generation's recorded one. A
 *  generation that recorded none reads `absent`; never folded into another incarnation. */
export type IncarnationRead =
  | { readonly kind: 'measured'; readonly incarnation: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unmeasured'; readonly detail: string };

/** A session's conversations as the store sorted them (`continuityStore.ts#conversationsByRow`): `proven`, of the same row
 *  incarnation with a card read by their own uuid at or after their own start; `unproven`, of the same row with none;
 *  `otherRows`, recorded by any generation of another row incarnation. Other-row wins: a conversation another row ever
 *  recorded is never `proven` or `unproven` here, whatever this row's reads. A conversation no generation with an incarnation
 *  records is in none of them. */
export interface RowConversations {
  readonly proven: readonly string[]; readonly unproven: readonly string[]; readonly otherRows: readonly string[];
}

/** The lineage of the generation that went live, as the store read it: its conversation, whether that conversation read its
 *  card by its own uuid at or after its own start (`ownRead`, the same match as `RowConversations`' `proven`), its row
 *  incarnation, and the conversations of the earlier generations of the same session: `earlier`, the proven ones of the same
 *  incarnation, then `unproven` and `otherRows` (`RowConversations`). */
export type GenerationLineage =
  | { readonly kind: 'read'; readonly conversation: string; readonly ownRead: boolean; readonly incarnation: string | null;
      readonly earlier: readonly string[]; readonly unproven: readonly string[]; readonly otherRows: readonly string[] }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** The generation a degraded renewal's item is about, as the store read it: its row incarnation and the proven conversations
 *  of every generation of the same session AND that incarnation (`continuityStore.ts#incarnationLineageOf`), with the session's
 *  `unproven` and `otherRows` conversations (`RowConversations`), or why it cannot say. */
export type IncarnationLineage =
  | { readonly kind: 'measured'; readonly incarnation: string; readonly conversations: readonly string[];
      readonly unproven: readonly string[]; readonly otherRows: readonly string[] }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unmeasured'; readonly detail: string };

/** The registry row the session holds NOW, as the go-live rebind's stranding reads it (the security review's ruling): its
 *  current incarnation (`$REG/<id>.generation`; null when the row records none) and the conversations that generations of any
 *  OTHER incarnation of the session recorded, read by that current incarnation, whatever the generation's own (null or
 *  unreadable) incarnation says. `unmeasured`: the incarnation, or those conversations, could not be read this pass. */
export type RegistryRowRead =
  | { readonly kind: 'measured'; readonly incarnation: string | null; readonly otherRows: readonly string[] }
  | { readonly kind: 'unmeasured'; readonly detail: string };

/** What proves the session's current conversation is the coordinator the programme was bound to. */
export type RebindProof =
  | { readonly kind: 'proven-generation'; readonly lineage: GenerationLineage; readonly registryRow: RegistryRowRead }
  | { readonly kind: 'operator'; readonly program: string; readonly registryIncarnation: IncarnationRead;
      readonly itemLineage: IncarnationLineage;
      /** The item's programme is an unfiled placeholder bound to this session (review F2): it is refused, never moved. */
      readonly placeholderBound: boolean };

/** One live programme bound to the session, with the uuid it is bound under. */
export interface SessionBinding { readonly slug: string; readonly uuid: string | null }

export const REBIND_REFUSALS = [
  'registry-unmeasurable', 'not-in-registry', 'registry-names-another-conversation', 'lineage-unreadable',
  'incarnation-unmeasurable', 'incarnation-changed', 'not-in-lineage', 'programme-placeholder',
] as const;
export type RebindRefusal = (typeof REBIND_REFUSALS)[number];

/** Why nothing moved, when nothing needed to or the proof covers nothing. */
export const REBIND_NONE_WHYS = ['current', 'not-in-lineage', 'own-card-unread', 'no-lineage', 'not-bound'] as const;
export type RebindNoneWhy = (typeof REBIND_NONE_WHYS)[number];

/** Every proof kind, keyed by the type so a new kind is a compile error until it is placed here. */
const REBIND_PROOF_KINDS: Record<RebindProof['kind'], true> = { 'proven-generation': true, operator: true };

/** Whether `tok` is one of this policy's words (a proof kind, a refusal, a reason nothing moved or a writer's refusal): the mail-routes census's
 *  admission, derived from the lists above, never a hand-kept copy. */
export function isIncarnationRebindWord(tok: string): boolean {
  return Object.prototype.hasOwnProperty.call(REBIND_PROOF_KINDS, tok)
    || (REBIND_REFUSALS as readonly string[]).includes(tok) || (REBIND_NONE_WHYS as readonly string[]).includes(tok)
    || (REBIND_WRITE_REFUSALS as readonly string[]).includes(tok) || (STRANDED_ORIGINS as readonly string[]).includes(tok);
}

/** Why a binding was left behind for want of proof (review G1 (b); every start class since #4542's consolidation):
 *  `unproven`, bound to a conversation of the same row that never read its card by its own uuid; `own-card-unread`, bound to a
 *  conversation of the same row while the conversation now live never read its own card, so nothing moves to it; `unrecorded`,
 *  bound to one no generation with an incarnation records; `no-incarnation`, its start recorded no row incarnation, so there is
 *  no lineage; `lineage-unreadable`, the generation's lineage could not be read. */
export const STRANDED_ORIGINS = ['unproven', 'unrecorded', 'own-card-unread', 'no-incarnation', 'lineage-unreadable'] as const;
export type StrandedOrigin = (typeof STRANDED_ORIGINS)[number];

/** Which item a binding left behind raises (the security review's ruling). `hand-over` only for a binding SHOWN to be a
 *  conversation of the row the registry holds now (`unproven`, `own-card-unread`): Hand over to the same session mends it.
 *  `check` for every other origin: the server could not tell which workspace the binding belongs to, so its item names the
 *  programme and the session and asks the operator to check, and never recommends Hand over (it could hand the programme to
 *  a workspace that reused the id). Keyed by the type, so a new origin is a compile error until it is placed. */
export const STRANDED_ITEM_OF: Readonly<Record<StrandedOrigin, 'hand-over' | 'check'>> = {
  'unproven': 'hand-over', 'own-card-unread': 'hand-over', 'unrecorded': 'check', 'no-incarnation': 'check', 'lineage-unreadable': 'check',
};

/** A binding a go-live or a later pass leaves behind: the registry measures the session (and, but for an unreadable lineage,
 *  names the conversation that went live), but the programme is bound to another conversation that cannot be proven the same
 *  coordinator, so it is not moved and its coordinator would be refused every call. A conversation another row recorded, by
 *  the generation's incarnation or by the registry row's current one (`RegistryRowRead`), is never stranded: the session id was
 *  reused, and that programme is not this coordinator's. Nothing is stranded while the registry row's incarnation is
 *  unmeasured: the next listed pass asks again. */
export interface StrandedBinding { readonly slug: string; readonly uuid: string; readonly origin: StrandedOrigin }

export type RebindDecision =
  /** `stranded`, under `proven-generation` only and only when there are any: the bindings this go-live leaves behind. */
  | { readonly kind: 'rebind'; readonly toUuid: string; readonly moves: readonly { readonly slug: string; readonly fromUuid: string }[];
      readonly stranded?: readonly StrandedBinding[] }
  /** Nothing to move: every covered binding is on the registry's conversation (`current`), none the generation's lineage
   *  covers (`not-in-lineage`), the conversation that went live never read its own card (`own-card-unread`) or its start recorded
   *  no incarnation (`no-lineage`), or the item's programme is not bound to the session at all (`not-bound`). Each but the
   *  last carries `stranded` when the registry confirms the conversation and a binding is left behind. */
  | { readonly kind: 'none'; readonly why: RebindNoneWhy; readonly stranded?: readonly StrandedBinding[] }
  /** `stranded` only on `lineage-unreadable`, when the registry is measured and a binding is off its conversation. */
  | { readonly kind: 'refuse'; readonly why: RebindRefusal; readonly detail: string; readonly stranded?: readonly StrandedBinding[] };

/** Decide which of `bound` (the session's live bindings) move to the registry's uuid, under `proof`. */
export function decideIncarnationRebind(input: {
  readonly session: string; readonly registry: RegistryUuidRead; readonly bound: readonly SessionBinding[]; readonly proof: RebindProof;
}): RebindDecision {
  const { session, registry, bound, proof } = input;
  if (proof.kind === 'proven-generation') {
    const l = proof.lineage;
    // An unreadable lineage proves nothing, and still leaves no binding silently behind: every binding off the measured
    // registry's conversation is stranded. Another row cannot be told apart here.
    if (l.kind === 'unreadable') {
      const off = registry.kind === 'measured'
        ? bound.filter((b): b is { slug: string; uuid: string } => b.uuid !== null && b.uuid !== registry.uuid) : [];
      return { kind: 'refuse', why: 'lineage-unreadable', detail: l.detail, ...strandedOf(off, proof.registryRow, () => 'lineage-unreadable') };
    }
    // No binding on an earlier conversation, other than one of another row or one already on the registry's conversation:
    // nothing to move or leave behind, before any refusal (so a pass that asks again, review A5, is quiet for every generation
    // whose programme is not stuck). A binding on the registry's conversation is `current` even when the generation that went
    // live lags the registry (review H1: a start report that never arrived, then a same-id Hand over to the registry's uuid).
    const onRegistry = (b: SessionBinding): boolean => registry.kind === 'measured' && b.uuid === registry.uuid;
    if (!bound.some((b) => b.uuid !== null && b.uuid !== l.conversation && !l.otherRows.includes(b.uuid) && !onRegistry(b))) {
      return { kind: 'none', why: bound.some(onRegistry) ? 'current' : 'not-in-lineage' };
    }
  }
  // The operator's proof covers only the item's own programme (review A2): one not bound to the session has nothing to move,
  // whatever the registry reads, so its item can still be ticked (after a hand-over to another session, say).
  if (proof.kind === 'operator' && proof.placeholderBound) {
    return { kind: 'refuse', why: 'programme-placeholder',
      detail: `${proof.program} is still an unfiled placeholder of ${session}, and a placeholder is not moved to a new conversation until it is filed` };
  }
  if (proof.kind === 'operator' && !bound.some((b) => b.slug === proof.program)) return { kind: 'none', why: 'not-bound' };
  if (registry.kind === 'unmeasured') return { kind: 'refuse', why: 'registry-unmeasurable', detail: registry.detail };
  if (registry.kind === 'absent') return { kind: 'refuse', why: 'not-in-registry', detail: `no registry row names ${session}` };
  const toUuid = registry.uuid;
  if (proof.kind === 'proven-generation' && proof.lineage.kind === 'read' && proof.lineage.conversation !== toUuid) {
    return { kind: 'refuse', why: 'registry-names-another-conversation',
      detail: `the registry reads ${session} in another conversation than the generation that went live` };
  }
  const scope = proof.kind === 'operator' ? bound.filter((b) => b.slug === proof.program) : bound;
  const stale = scope.filter((b): b is { slug: string; uuid: string } => b.uuid !== null && b.uuid !== toUuid);
  if (stale.length === 0) return { kind: 'none', why: 'current' };
  // The incarnation checks gate an actual move only (review A3): a binding already on the registry's conversation (after a
  // same-id Hand over, say) stands whatever the incarnations read.
  if (proof.kind === 'operator') {
    const reg = proof.registryIncarnation;
    const item = proof.itemLineage;
    if (reg.kind === 'unmeasured') return { kind: 'refuse', why: 'incarnation-unmeasurable', detail: reg.detail };
    if (reg.kind === 'absent') return { kind: 'refuse', why: 'incarnation-unmeasurable', detail: `${session}'s registry row records no incarnation` };
    if (item.kind === 'unmeasured') return { kind: 'refuse', why: 'incarnation-unmeasurable', detail: item.detail };
    if (item.kind === 'absent') {
      return { kind: 'refuse', why: 'incarnation-unmeasurable', detail: `the renewal the item is about recorded no row incarnation` };
    }
    if (reg.incarnation !== item.incarnation) {
      return { kind: 'refuse', why: 'incarnation-changed',
        detail: `${session} is another registry row than the one whose renewal the item is about: the session id was reused` };
    }
    // Review R1: the binding must be a proven conversation of that same row. The two readings above agree for the first
    // generation of a recreated row, so without this the old row's binding would move to the new row. The detail says which
    // (review G1 (c)): another row only when a generation of another row records the conversation.
    const own = stale.filter((b) => item.conversations.includes(b.uuid));
    if (own.length === 0) {
      const slugs = stale.map((b) => b.slug).join(', ');
      const detail = stale.some((b) => item.otherRows.includes(b.uuid))
        ? `${slugs} is bound to a conversation of another registry row than ${session}'s now: the session id was reused`
        : stale.some((b) => item.unproven.includes(b.uuid))
          ? `${slugs} is bound to an earlier conversation of ${session}'s own registry row that never read its card, so it is not proven to be the same coordinator: Hand over on the programme moves it`
          : `${slugs} is bound to a conversation of ${session} that no generation of its row records, so it is not proven to be the same coordinator: Hand over on the programme moves it`;
      return { kind: 'refuse', why: 'not-in-lineage', detail };
    }
    return { kind: 'rebind', toUuid, moves: own.map((b) => ({ slug: b.slug, fromUuid: b.uuid })) };
  }
  const l = proof.lineage;
  if (l.kind !== 'read') return { kind: 'refuse', why: 'lineage-unreadable', detail: l.detail };
  // The registry confirms the conversation that went live: from here every stale binding left unmoved for want of proof is
  // stranded, whatever start began the generation, and only one of another row is not. The Hand over item is raised only for
  // a binding shown to be of the row the registry holds now: a conversation of the generation's own incarnation, which is the
  // registry row's current one; any other binding raises the neutral item.
  const row = proof.registryRow;
  const shownSameRow = (u: string): boolean => l.incarnation !== null && row.kind === 'measured' && row.incarnation === l.incarnation
    && (l.earlier.includes(u) || l.unproven.includes(u));
  if (l.incarnation === null) return { kind: 'none', why: 'no-lineage', ...strandedOf(stale, row, () => 'no-incarnation') };
  const ownRow = stale.filter((b) => !l.otherRows.includes(b.uuid));
  if (!l.ownRead) {
    return { kind: 'none', why: 'own-card-unread', ...strandedOf(ownRow, row, (b) => (shownSameRow(b.uuid) ? 'own-card-unread' : 'unrecorded')) };
  }
  const covered = stale.filter((b) => l.earlier.includes(b.uuid));
  const left = strandedOf(ownRow.filter((b) => !l.earlier.includes(b.uuid)), row,
    (b) => (l.unproven.includes(b.uuid) && shownSameRow(b.uuid) ? 'unproven' : 'unrecorded'));
  if (covered.length === 0) return { kind: 'none', why: 'not-in-lineage', ...left };
  return { kind: 'rebind', toUuid, moves: covered.map((b) => ({ slug: b.slug, fromUuid: b.uuid })), ...left };
}

/** The `stranded` field of a decision: the bindings left behind with their origin, or nothing when there are none. Nothing
 *  while the registry row's current incarnation is unmeasured (a later listed pass asks again), and never a conversation
 *  that a generation of another incarnation than the registry row's current one recorded (the security review's ruling). */
function strandedOf(left: readonly { slug: string; uuid: string }[], row: RegistryRowRead,
  origin: (b: { slug: string; uuid: string }) => StrandedOrigin): { stranded?: readonly StrandedBinding[] } {
  if (row.kind === 'unmeasured') return {};
  const mine = left.filter((b) => !row.otherRows.includes(b.uuid));
  return mine.length === 0 ? {} : { stranded: mine.map((b) => ({ slug: b.slug, uuid: b.uuid, origin: origin(b) })) };
}

/** Why the writer (`programmeLifecycleStore.ts#rebindIncarnationInTx`) wrote nothing for one move. `binding-moved`: the
 *  programme is no longer bound to `(session, fromUuid)` (a hand-over, an end or another rebind got there first); the other two
 *  are `bindCoordinatorInTx`'s and the heir rung's. */
export const REBIND_WRITE_REFUSALS = ['binding-moved', 'owns-another-programme', 'programme-ended'] as const;
export type RebindWriteRefusal = (typeof REBIND_WRITE_REFUSALS)[number];

/** What a writer answered for one move, as the tick's verdict reads it: written, or refused with the writer's word. */
export type RebindWrite = { readonly ok: true } | { readonly ok: false; readonly kind: RebindWriteRefusal; readonly by: string };

/** Whether the operator's tick of a degraded renewal's item stands, decided once (review A4): the tick stands only when its
 *  rebind moved everything it asked, or had nothing to do; any refusal, by the policy or by the writer, refuses the whole tick,
 *  so the item stays open and the binding is never left stale behind a ticked item. */
export type TickRebindVerdict =
  | { readonly kind: 'stand' }
  | { readonly kind: 'refuse'; readonly code: TickRebindRefusalCode; readonly why: string; readonly detail: string };

/** The tick door's answer word for a refused tick: `rebind-placeholder` for a placeholder (its own console sentence: it is
 *  not filed yet, so it cannot be moved, and Dismiss closes the item), `rebind-refused` for every other reason, which the
 *  body's `why` names. */
export type TickRebindRefusalCode =
  | typeof LEDGER_ROUTE_REFUSALS.renewalRebindRefused | typeof LEDGER_ROUTE_REFUSALS.renewalRebindPlaceholder;

export function tickRebindVerdict(decision: RebindDecision, writes: readonly { readonly slug: string; readonly result: RebindWrite }[]): TickRebindVerdict {
  if (decision.kind === 'refuse') {
    const code = decision.why === 'programme-placeholder'
      ? LEDGER_ROUTE_REFUSALS.renewalRebindPlaceholder : LEDGER_ROUTE_REFUSALS.renewalRebindRefused;
    return { kind: 'refuse', code, why: decision.why, detail: decision.detail };
  }
  if (decision.kind === 'none') return { kind: 'stand' };
  const failed = writes.find((w) => !w.result.ok);
  if (failed === undefined || failed.result.ok) return { kind: 'stand' };
  return { kind: 'refuse', code: LEDGER_ROUTE_REFUSALS.renewalRebindRefused, why: failed.result.kind,
    detail: `${failed.slug} was not rebound (${failed.result.kind} ${failed.result.by})` };
}

/**
 * The hand-over door to the SAME session id (B2): the uuid the binding takes. The reclaim ladder measured the heir's registry
 * uuid (`heirLadder`, which refuses an unreadable one). Only the operator's hand-over door opts in (`rebindIncarnation`); every
 * other mover keeps the binding's own uuid on the identity path (W1 review S3), so a new incarnation under a reused id that names
 * itself the heir through the ungated reclaim door is handed nothing.
 */
export function identityPathUuid(bound: string | null, measured: string | null, rebindIncarnation: boolean): string | null {
  // A null binding (migration-seeded) already matches the session id alone, as `decideIncarnationRebind` leaves it.
  return rebindIncarnation && bound !== null && measured !== null && measured !== '' ? measured : bound;
}
