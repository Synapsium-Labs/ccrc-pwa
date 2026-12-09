// D-9495: the rebind's compositions over the coordination database, ring L3, context C5, cut out of `CoordStore` (store.ts)
// so the god file does not grow by them. The policy decides (`incarnationRebindPolicy.ts#decideIncarnationRebind`, L1) and the one writer moves the
// binding (`programmeLifecycleStore.ts#rebindIncarnationInTx`); this file only composes the two, inside the caller's
// transaction: the go-live rebind of a generation whose conversation proved itself, and the operator's tick of a degraded
// renewal's item. It names the handle by `import type` and every function takes it as an argument (`ledgersStore.ts`' idiom).
// `CoordStore` owns the transactions and is the only caller.
import type { DatabaseSync } from 'node:sqlite';
import * as lifecycle from './programmeLifecycleStore.js';
import * as timers from '../continuity/continuityStore.js';
import { raiseOriginOf, type ItemRow } from './ledgersStore.js';
import {
  decideIncarnationRebind, tickRebindVerdict, type IncarnationLineage, type IncarnationRead, type RebindDecision, type RebindProof,
  type RegistryUuidRead, type TickRebindVerdict,
} from './incarnationRebindPolicy.js';
import { isDegradedRenewalItem, renewalItemGenerationOf } from '../continuity/renewalFeed.js';

/** The registry's reading of one session at a generations pass, as the go-live rebind asks it (D-9495): the row's conversation
 *  uuid, and its current incarnation, which the stranding reads (`continuityStore.ts#registryRowOfSession`). */
export interface RegistryReading { readonly uuid: RegistryUuidRead; readonly incarnation: IncarnationRead }

/** What one rebind of a session's programme binding decided and wrote (D-9495): the policy's
 *  decision and, for each move it asked, the writer's answer. `session` is null only when the generation's own row could not be
 *  read, which refuses as unmeasured. */
export interface SessionRebind {
  readonly session: string | null;
  readonly decision: RebindDecision;
  readonly results: readonly { readonly slug: string; readonly result: lifecycle.RebindResult }[];
}

/** The registry reading the tick door gives for a degraded renewal's item, and the operator who ticked (review A6). */
export interface TickRenewal { readonly registry: RegistryUuidRead; readonly registryIncarnation: IncarnationRead; readonly actor: lifecycle.ProgrammeActor }

/** Thrown inside the tick's transaction when the tick's rebind is refused (`tickRebindVerdict`, review A4), so the whole tick
 *  rolls back and the item stays open for the operator to tick again: a tick that stood with its rebind refused would leave the
 *  item in `checking`, where it can be ticked no more, and the coordinator still refused. Caught by `CoordStore#tickWithMail`. */
export class TickRebindRefused extends Error {
  constructor(readonly rebound: SessionRebind, readonly verdict: Extract<TickRebindVerdict, { kind: 'refuse' }>) { super(verdict.why); }
}

/** The actor a go-live rebind records: the continuity lane, a system act. */
const RENEWAL_ACTOR: lifecycle.ProgrammeActor = { kind: 'system', id: 'renewal' };

/** The rebind's one composition (D-9495), inside the caller's transaction: the session's live bindings, the policy's decision
 *  over them, and each move through the one writer (`rebindIncarnationInTx`). */
export function rebindSessionInTx(db: DatabaseSync, session: string, registry: RegistryUuidRead, proof: RebindProof,
  actor: lifecycle.ProgrammeActor, why: string, cause: Readonly<Record<string, unknown>>, now: number): SessionRebind {
  const decision = decideIncarnationRebind({ session, registry, bound: lifecycle.liveBindingsOfSession(db, session), proof });
  const results = decision.kind !== 'rebind' ? [] : decision.moves.map((m) => ({ slug: m.slug,
    result: lifecycle.rebindIncarnationInTx(db, { program: m.slug, session, fromUuid: m.fromUuid, toUuid: decision.toUuid, actor, why, cause }, now) }));
  return { session, decision, results };
}

/** The go-live rebind's one composition (D-9495, review A1): the generation's lineage (`continuityStore.ts#generationLineageOf`),
 *  the registry's reading, the policy's decision under `proven-generation`, and each move through the one writer. A row that
 *  cannot be read refuses `lineage-unreadable` with a null session; a lineage that cannot be read under a known session is
 *  the policy's to refuse, so a binding it leaves behind is stranded. */
export function goLiveRebindInTx(db: DatabaseSync, id: number, registryOf: (sessionId: string) => RegistryReading, now: number,
  what: (n: number | null) => string): SessionRebind {
  const l = timers.generationLineageOf(db, id);
  if (l.sessionId === null) {
    const detail = l.lineage.kind === 'unreadable' ? l.lineage.detail : `generation ${id}'s lineage cannot be read`;
    return { session: null, decision: { kind: 'refuse', why: 'lineage-unreadable', detail }, results: [] };
  }
  const reg = registryOf(l.sessionId);
  const proof: RebindProof = { kind: 'proven-generation', lineage: l.lineage,
    registryRow: timers.registryRowOfSession(db, l.sessionId, reg.incarnation) };
  return rebindSessionInTx(db, l.sessionId, reg.uuid, proof, RENEWAL_ACTOR, `its new conversation ${what(l.n)}`, { generation: id }, now);
}

/** The tick's rebind (D-9495, reviews A2 to A6, F2), inside the tick's transaction: when the ticked item IS the server-minted
 *  item of a degraded renewal (`isDegradedRenewalItem` over its raise origin, re-read here), the renewed session's binding moves
 *  under proof `operator`; null for any other item. Only the item's own programme moves (A2), only while the registry row is
 *  the incarnation of the generation the item is about (A3: its `n`, read back from the server's title), and only from a
 *  conversation of that same row (R1). An item whose programme is an unfiled placeholder bound to the session refuses (F2).
 *  Any refusal, by the policy or by the writer, throws `TickRebindRefused` (A4), so the caller rolls the whole tick back. */
export function tickRenewalRebindInTx(db: DatabaseSync, item: ItemRow, renewal: TickRenewal, now: number): SessionRebind | null {
  if (!isDegradedRenewalItem({ ...item, origin: raiseOriginOf(db, item.id) })) return null;
  const n = renewalItemGenerationOf(item.raisedBy, item.title);
  const itemLineage: IncarnationLineage = n === null
    ? { kind: 'unmeasured', detail: `item ${item.id}'s title names no generation of ${item.raisedBy}` }
    : timers.incarnationLineageOf(db, item.raisedBy, n);
  const row = lifecycle.programmeRowOf(db, item.program);
  const placeholderBound = row !== null && row.placeholder === 'unfiled' && row.coordinator === item.raisedBy;
  const rebound = rebindSessionInTx(db, item.raisedBy, renewal.registry,
    { kind: 'operator', program: item.program, registryIncarnation: renewal.registryIncarnation, itemLineage, placeholderBound },
    renewal.actor,
    `the operator ticked item ${item.id}, the degraded renewal of ${item.raisedBy}: its current conversation keeps the programme`,
    { item: item.id }, now);
  const verdict = tickRebindVerdict(rebound.decision, rebound.results);
  if (verdict.kind === 'refuse') throw new TickRebindRefused(rebound, verdict);
  return rebound;
}
