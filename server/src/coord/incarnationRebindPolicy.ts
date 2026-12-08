// L1 policy (pure, no I/O), context Coordination: a renewed coordinator keeps its programme (D-TBD-coordinator-rebind-after-renewal).
// A programme is bound to a session id AND the uuid of the conversation that session holds (programme lifecycle spec
// 2026-11-24 §2, R11 rule 2): a session id reused by a new incarnation owns nothing. A renewal keeps the session id and starts
// a new conversation, so without a rebind every renewed coordinator lost its programme (its calls answered
// `not-your-programme`). This decides when the binding follows the session to its new conversation, and to which uuid; the
// writer is `programmeLifecycleStore.ts#rebindIncarnationInTx`, through `bindCoordinatorInTx`, and nothing here reads a
// clock, the store or the registry.
//
// THE RULE. The binding moves only to the uuid the registry reads for that session NOW (`RegistryUuidRead`, measured by the
// caller), never to a uuid it does not name, and never when that read is unmeasured or finds no row: those refuse, as two
// words, and nothing moves. Which bindings move depends on what proves the new conversation is the same coordinator:
//   - `proven-generation` (the continuity lane, at the step that makes a renewed generation `active`: it read its card and
//     passed a probe round): the registry must name exactly that generation's conversation, and only a binding whose uuid
//     is the conversation of an EARLIER generation of the same session moves, so a reused session id whose history the
//     lane never saw is handed nothing;
//   - `operator` (the operator ticked the server-minted item of a degraded renewal, or handed the programme to the same
//     session id): the operator's act is the proof, so any binding of that session id under another uuid moves.
// A binding with a null uuid (seeded by the migration) already matches by the session id alone, so it is never moved here.

/** The registry's reading of one session's conversation uuid, as the caller measured it: three words, never one null. */
export type RegistryUuidRead =
  | { readonly kind: 'measured'; readonly uuid: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unmeasured'; readonly detail: string };

/** What proves the session's current conversation is the coordinator the programme was bound to. */
export type RebindProof =
  | { readonly kind: 'proven-generation'; readonly conversation: string; readonly earlier: readonly string[] }
  | { readonly kind: 'operator' };

/** One live programme bound to the session, with the uuid it is bound under. */
export interface SessionBinding { readonly slug: string; readonly uuid: string | null }

export const REBIND_REFUSALS = ['registry-unmeasurable', 'not-in-registry', 'registry-names-another-conversation'] as const;
export type RebindRefusal = (typeof REBIND_REFUSALS)[number];

export type RebindDecision =
  | { readonly kind: 'rebind'; readonly toUuid: string; readonly moves: readonly { readonly slug: string; readonly fromUuid: string }[] }
  /** Nothing to move: no binding of this session under another uuid (`current`), or none the proof covers (`not-in-lineage`). */
  | { readonly kind: 'none'; readonly why: 'current' | 'not-in-lineage' }
  | { readonly kind: 'refuse'; readonly why: RebindRefusal; readonly detail: string };

/** Decide which of `bound` (the session's live bindings) move to the registry's uuid, under `proof`. */
export function decideIncarnationRebind(input: {
  readonly session: string; readonly registry: RegistryUuidRead; readonly bound: readonly SessionBinding[]; readonly proof: RebindProof;
}): RebindDecision {
  const { session, registry, bound, proof } = input;
  if (registry.kind === 'unmeasured') return { kind: 'refuse', why: 'registry-unmeasurable', detail: registry.detail };
  if (registry.kind === 'absent') return { kind: 'refuse', why: 'not-in-registry', detail: `no registry row names ${session}` };
  const toUuid = registry.uuid;
  if (proof.kind === 'proven-generation' && proof.conversation !== toUuid) {
    return { kind: 'refuse', why: 'registry-names-another-conversation',
      detail: `the registry reads ${session} in another conversation than the generation that went live` };
  }
  const stale = bound.filter((b): b is { slug: string; uuid: string } => b.uuid !== null && b.uuid !== toUuid);
  if (stale.length === 0) return { kind: 'none', why: 'current' };
  const covered = proof.kind === 'operator' ? stale : stale.filter((b) => proof.earlier.includes(b.uuid));
  if (covered.length === 0) return { kind: 'none', why: 'not-in-lineage' };
  return { kind: 'rebind', toUuid, moves: covered.map((b) => ({ slug: b.slug, fromUuid: b.uuid })) };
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
