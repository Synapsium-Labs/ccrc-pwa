// The gate runner (Overlord W1, gates B; spec §11.2; plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-gates.md` Task 5).
// Ring L4, context C5: every Overlord door's one call, after its `onRequest` token check and its own body parse. It READS each
// fact once through a port filled at L5, ASKS the L1 deciders (`overlordGate.ts`), REFUSES through `refuseRoute`, and RECORDS
// what the verdict names, each through its one writer. It spells no gate word (a scan in `overlord-gate-run.test.ts` holds
// that), and it branches only on the deciders' answers: which facts a door reads, step 1's early answer, what to record and
// every refusal are the deciders'.
//
// Fail closed: the runner never throws. A port that throws reads as that fact's unmeasured arm, which refuses at its own step
// (slug `unmeasured-refuses-at-its-step`). A port whose producer has not landed is bound at L5 to its stated default, which
// refuses (the witness: `unmeasured`, 502), never to a stub that passes.
//
// SECRETS: the act key is read from its header, handed to the `actKey` port (which compares digests) and dropped. It never
// enters a decider, a refusal's detail, a recorded row or a log line.
//
// THE OPERATION KEY (W2 act rows A part two, step 7k): read from its header only at a door that looks it up
// (`overlordOpKey.ts#opKeyLooked`), shape-checked here, and handed to the `opKey` port with the session and the live generation.
// An absent header reads `none` with NO store read, so a caller that sends no key meets exactly the gate it met before the key
// existed. The key reaches no decider, detail or log line: a thrown lookup reads as a fixed `unmeasured` text. The witness port is
// handed it too (any fenced write's well-formed key), so a used witness spent under the same key reads `retried`, and the spend
// records it on the check row.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, OP_KEY_HEADER, OP_KEY_SHAPE, WITNESS_KEY_HEADER } from '../../../shared/continuity-door.js';
import { opCallSha256, opKeyLooked, opKeyVerdict, type OpKeyFact, type OpKeyRead } from './overlordOpKey.js';
import type { DesignationRead } from '../../../shared/overlord-designation.js';
import type { CallerIdentity, SessionCaller } from '../auth/callerIdentity.js';
import { effectiveGeneration, type CardReadRead, type GenRow, type GenerationsRead } from '../continuity/continuityStore.js';
import { designationFactFrom, identityOf } from '../roleOf.js';
import type { AuthorityState } from './overlordAuthorityCoherence.js';
import { doorRow, type OverlordDoorRow } from './overlordDoors.js';
import {
  callerStandingOf, cardFactFrom, cardHoldVerdict, counterVerdict, fenceVerdict, gateReads, incarnationNeeded, overlordGate, spendVerdict, standingVerdict, witnessRecordOf,
  type CallerStanding, type FenceFacts, type FencePresented, type FenceVerdict, type FenceWhy, type GateFacts, type GateStep, type GateVerdict, type WitnessRecord,
  type WitnessVerdict,
} from './overlordGate.js';
import type { ActKeyFact, CounterAnswer, FenceRefusalRow } from './overlordGateStore.js';
import type { CallerProfileRead } from './otherLanes.js';
import { ceilingLatchDue, type GroupCount } from './overlordActCeiling.js';
import { ACT_CEILING_WINDOW_MS, type CeilingGroup } from '../../../shared/overlord.js';

/** Step 10's act-count reader (W2 act catalogue A; plan question 1, slug `ceiling-counter-is-an-act-rows-port`): act rows
 *  written since `since` whose kind or effect is in the group, in all and for the programme, named by its slug (`null`: no
 *  programme target; act rows A, slug `programme-is-its-slug`); a row settled `refused` does not count. Its producer is act
 *  rows A's store (`overlordActsStore.ts#actCountReader`), built by `overlordCeilingWiring.ts#actCountPort` and bound in the
 *  server's build function (`server.ts#buildServer`, delivery). */
export interface ActCountReader {
  count(group: CeilingGroup, programme: string | null, since: number): GroupCount;
}
/** The stated default where no store is open: every counted kind refuses `unavailable` (`not-wired`). No door of today
 *  reaches a count, because every W1 door's kind has its bound held by an owner, or names none (`gateReads`' `ceiling`). */
export const NOT_WIRED_ACT_COUNT: ActCountReader = { count: () => ({ kind: 'unmeasured', why: 'not-wired' }) };

/** Step 7k's lookup (W2 act rows A part two): the act an operation key names in the session's proven generation, with its stored
 *  door and call hash. Its producer is the act store (`overlordActsStore.ts#actOpKeyHit`), composed by
 *  `overlordCeilingWiring.ts#opKeyPort`. Asked only with a well-formed presented key. */
export type OpKeyLookup = (sessionId: string, generationId: number, key: string) => OpKeyRead;
/** The stated default where no store is open: every presented key reads `unmeasured` (502). A call with no key never asks it. */
export const NOT_WIRED_OP_KEY: OpKeyLookup = () => ({ kind: 'unmeasured', why: 'not-wired' });

/** The ceiling-hit latch's two ports (plan question 3): whether a latch for the cause stands, and its raise through the
 *  ladder's one writer (`overlordLadderRead.ts#raiseLatch`, bound at L5). */
export interface CeilingLatchPorts {
  readonly standing: () => boolean | 'unmeasured';
  readonly raise: (detail: string, actor: SessionCaller['actor']) => void;
}

/** One witness check, as door process B's `recordWitnessCheck` records it: what `witnessRecordOf` (L1) decided, the used
 *  witness on a pass or the reason of a refusal at step 7a, with where and when; an unmeasured witness records nothing. */
export interface WitnessCheck {
  readonly sessionId: string; readonly generationId: number; readonly door: string;
  readonly outcome: WitnessRecord['outcome']; readonly witnessId: number | null; readonly why: string | null; readonly at: number;
  /** The attributed caller whose write was checked: the actor of a latch the checks raise (a brake takes only a minted actor,
   *  and the server has none of its own; slug latch-raised-under-the-callers-actor). */
  readonly actor: SessionCaller['actor'];
  /** The call's well-formed operation key, or null (W2 act rows A part two): the key a witness was spent under, or the retry's. */
  readonly opKey?: string | null;
}

/** The facts the runner reads and records, each a port filled at L5 (`server.ts`). */
export interface OverlordGateDeps {
  readonly identity: Pick<CallerIdentity, 'session' | 'incarnation'>;
  readonly designation: () => DesignationRead;
  /** `OverlordAuthorityGuard.state()`. */
  readonly authority: () => AuthorityState;
  /** The ladder's composed read, as the gate takes it (never `start-door`: the runner does not ask it for a start door). */
  readonly ladder: () => Exclude<GateFacts['ladder'], 'start-door'>;
  /** `CoordStore.liveGenerations()`. */
  readonly generations: () => GenerationsRead;
  /** Whether the `continuity` row is live, for `effectiveGeneration`. */
  readonly continuityLive: () => boolean;
  /** `cardReadOfStart`. */
  readonly cardRead: (startId: number) => CardReadRead;
  /** The live generation's act key against the presented one, compared by digest (`overlordGateStore.ts#actKeyFact`). */
  readonly actKey: (generationId: number, presentedKey: string | null) => ActKeyFact;
  /** The guarded compare-and-set (`overlordGateStore.ts#advanceCounterGuarded`). */
  readonly counter: (generationId: number, counter: number) => CounterAnswer;
  /** Door process B's witness lookup; `opKey` is the call's well-formed operation key or null (the `retried` arm). */
  readonly witness: (sessionId: string, generationId: number, witnessKey: string | null, opKey?: string | null) => WitnessVerdict;
  /** Door process B's `recordWitnessCheck`: true when the check was recorded, false when it was not (a witness already used, or
   *  a write that failed). On a passing write a false answer refuses it, as a throw does (review 2803 F2-a). */
  readonly recordWitness: (check: WitnessCheck) => boolean;
  /** `overlordGateStore.ts#recordFenceRefusal`. */
  readonly recordFenceRefusal: (row: FenceRefusalRow) => void;
  /** `SERVER_CAPS`, read at the call. */
  readonly serverWords: () => readonly string[];
  /** The `Clock` port's wall time. */
  readonly now: () => number;
  /** The caller's launch profile (the other-lane refusals' reader, `otherLaneReadsOf(...).profile`), asked only when the
   *  designation is unmeasured at a `by-profile` door, so a measured designation costs no read. Absent: `not-read`, which
   *  refuses (unmeasured) as gates B did. */
  readonly profile?: (sessionId: string) => Promise<Exclude<CallerProfileRead, 'not-read'>>;
  /** Step 10's act counts. Absent: `NOT_WIRED_ACT_COUNT`, the stated default, which refuses. */
  readonly actCount?: ActCountReader;
  /** The ceiling-hit latch. Absent: no latch is raised (the refusal still refuses). */
  readonly ceilingLatch?: CeilingLatchPorts;
  /** Step 7k's operation-key lookup. Absent: `NOT_WIRED_OP_KEY`, the stated default, which refuses a presented key. */
  readonly opKey?: OpKeyLookup;
}

/** `refused` and `replay` are both answered by the runner: the door returns the reply and is not entered. */
export type GateRun =
  | { readonly kind: 'pass'; readonly caller: SessionCaller; readonly generation: { readonly id: number; readonly n: number; readonly term: number } | null }
  | { readonly kind: 'hook'; readonly caller: SessionCaller }
  | { readonly kind: 'refused' }
  | { readonly kind: 'replay' };

export interface GateClaim { readonly sessionId: string; readonly uuid: string; readonly uuidField: 'byUuid' | 'fromUuid' }

const whyOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** A header's one value, or null when it is absent or repeated. */
const headerOf = (req: FastifyRequest, name: string): string | null => {
  const v = req.headers[name];
  return typeof v === 'string' ? v : null;
};
const POS_INT = /^[1-9][0-9]{0,15}$/;
const posIntOf = (v: string | null): number | null => (v !== null && POS_INT.test(v) && Number.isSafeInteger(Number(v)) ? Number(v) : null);

/** Each port's call, its throw read as the fact's unmeasured arm. */
function attempt<T>(read: () => T, unmeasured: (why: string) => T): T {
  try { return read(); } catch (e) { return unmeasured(whyOf(e)); }
}

/** The caller's live generation, read once for the runner, the read gate, the inbox handler and the wake lane (the one reading
 *  of "which generation is this session's"): the designation row's identity for the session, then that identity's row among the
 *  live generations, then its effective state. `gens` and `fact` are the inputs the runner's other facts reuse; `generation` keeps
 *  every distinction it received (a state, no live generation, unmeasured with why). A port that throws is the unmeasured arm. */
export interface CallerGeneration {
  readonly gens: GenerationsRead;
  readonly fact: ReturnType<typeof designationFactFrom>;
  readonly live: GenRow | null;
  readonly generation: GateFacts['generation'];
}
export function callerGenerationOf(
  src: Pick<OverlordGateDeps, 'generations' | 'continuityLive'>, sessionId: string, designation: DesignationRead,
): CallerGeneration {
  const fact = designationFactFrom(designation);
  const gens = attempt<GenerationsRead>(() => src.generations(), (detail) => ({ ok: false, detail }));
  let live: GenRow | null = null;
  let generation: GateFacts['generation'] = { kind: 'unmeasured', why: 'the generations could not be read' };
  if (gens.ok && fact !== 'unmeasured') {
    const identity = identityOf(sessionId, fact);
    live = gens.rows.find((g) => g.identity === identity) ?? null;
    generation = live === null ? { kind: 'none' }
      : attempt<GateFacts['generation']>(() => ({ kind: 'state', state: effectiveGeneration(live!, src.continuityLive()).state }), (why) => ({ kind: 'unmeasured', why }));
  } else if (!gens.ok) {
    generation = { kind: 'unmeasured', why: gens.detail };
  }
  return { gens, fact, live, generation };
}

/** The timer line's card hold (Overlord W1, the Overlord's timers; C62): the live generation of `identity` (the designated
 *  session's, `identityOf`) among the sweep's one generations read, its card read mapped by the gate's own `cardFactFrom` and
 *  judged by `cardHoldVerdict`. A hold's reason is logged once when it changes, and read again next sweep. */
let timerHoldLogged: string | null = null;
export function timerLineHold(gens: GenerationsRead, identity: string, cardRead: (startId: number) => CardReadRead,
                              log: (line: string) => void): boolean {
  const live = gens.ok ? gens.rows.find((g) => g.identity === identity) ?? null : null;
  const card = !gens.ok ? { kind: 'unmeasured' as const, why: gens.detail }
    : live === null ? 'none' as const : cardFactFrom(attempt<CardReadRead>(() => cardRead(live.startId), (detail) => ({ ok: false, detail })));
  const hold = cardHoldVerdict(card);
  const why = hold.deliver ? null : typeof card === 'object' ? `${hold.why}: ${card.why}` : hold.why;
  if (why !== null && why !== timerHoldLogged) log(`ccrc-server: the timer line to the Overlord holds: ${why}`);
  timerHoldLogged = why;
  return hold.deliver;
}

/** Step 1's reads: the designation, then the incarnation only for the bound or a pending designate id, and the launch profile
 *  only when the designation is unmeasured at a `by-profile` door. */
async function standingRead(deps: OverlordGateDeps, sessionId: string, door: OverlordDoorRow):
  Promise<{ designation: DesignationRead; standing: CallerStanding }> {
  const designation = attempt<DesignationRead>(() => deps.designation(), (why) => ({ kind: 'unmeasured', why }));
  let incarnation: Parameters<typeof callerStandingOf>[0]['incarnation'] = 'not-asked';
  if (incarnationNeeded(sessionId, designation)) {
    try { incarnation = await deps.identity.incarnation(sessionId); } catch (e) { incarnation = { kind: 'unmeasured', reason: whyOf(e) }; }
  }
  let profile: CallerProfileRead = 'not-read';
  if (designation.kind === 'unmeasured' && door.unmeasuredDesignation === 'by-profile' && deps.profile !== undefined) {
    try { profile = await deps.profile(sessionId); } catch (e) { profile = { kind: 'unreadable', why: whyOf(e) }; }
  }
  return { designation, standing: callerStandingOf({ sessionId, incarnation, profile }, designation, door.unmeasuredDesignation) };
}

/** The facts past step 1 that no fence or witness touches, read once, each port's throw its unmeasured arm. */
function plainFacts(deps: OverlordGateDeps, door: OverlordDoorRow, live: GenRow | null):
  Pick<GateFacts, 'ladder' | 'card' | 'authority' | 'serverWords' | 'ceiling'> {
  const reads = gateReads(door);
  const ladder: GateFacts['ladder'] = reads.ladder ? attempt(() => deps.ladder(), (why) => ({ kind: 'unmeasured', why })) : 'start-door';
  let card: GateFacts['card'] = 'none';
  if (reads.card) {
    const c = live === null ? { ok: true as const, read: null } : attempt<CardReadRead>(() => deps.cardRead(live.startId), (detail) => ({ ok: false, detail }));
    card = cardFactFrom(c);
  }
  const authority: GateFacts['authority'] = reads.authority
    ? attempt<AuthorityState>(() => deps.authority(), () => ({ kind: 'unmeasured', why: 'journal' })) : 'start-door';
  const serverWords = attempt<GateFacts['serverWords']>(() => deps.serverWords(), (why) => ({ kind: 'unmeasured', why }));
  // Step 10's count, only for the group `gateReads` names. The door names no programme target in this piece, so the count is
  // asked in all only (`null`); a later door that names its target passes it (W2 act catalogue A, known limit).
  const group = reads.ceiling;
  const ceiling: GateFacts['ceiling'] = group === null ? 'not-asked'
    : attempt<GroupCount>(() => (deps.actCount ?? NOT_WIRED_ACT_COUNT).count(group, null, deps.now() - ACT_CEILING_WINDOW_MS), (why) => ({ kind: 'unmeasured', why }));
  return { ladder, card, authority, serverWords, ceiling };
}

/** The gate's verdict for a caller that presents no call: the wake lane's own asking. It reads the facts the runner reads (the
 *  same helpers), as a read door's (`write` read as false: no fence, no witness), records nothing and never throws; a throw
 *  of a port is that fact's unmeasured arm, and any other fault reads as `unmeasured`. */
export function overlordReadGate(deps: OverlordGateDeps): (sessionId: string, key: string) => Promise<GateVerdict> {
  return async (sessionId, key) => {
    try {
      const row = doorRow(key);
      if (row.group !== 'overlord') throw new Error(`overlordReadGate: ${key} is not an Overlord door`);
      const door: OverlordDoorRow = { ...row, write: false };
      const { designation, standing } = await standingRead(deps, sessionId, door);
      const early = standingVerdict(door, standing);
      if (early !== null) return early;
      const g = callerGenerationOf(deps, sessionId, designation);
      const term = g.fact === 'unmeasured' || g.fact.kind === 'none' ? null : g.fact.term;
      return overlordGate({ door, standing, ...plainFacts(deps, door, g.live), term, fence: 'read-door', witness: 'read-door', generation: g.generation });
    } catch (e) {
      return { kind: 'refuse', word: 'unmeasured', detail: whyOf(e), step: '1', record: null, why: null };
    }
  };
}

/** Build the runner once (L5); every Overlord door calls the function it answers with its own row's key. */
export function overlordGateRun(deps: OverlordGateDeps):
  (req: FastifyRequest, reply: FastifyReply, key: string, claim: GateClaim) => Promise<GateRun> {
  const refused = (reply: FastifyReply, v: Extract<GateVerdict, { kind: 'refuse' }>): GateRun => {
    void refuseRoute(reply, v.word, { detail: v.detail, step: v.step });
    return { kind: 'refused' };
  };
  const recordWitness = (r: WitnessRecord | null, live: GenRow | null, caller: SessionCaller, door: string, opKey: string | null): void => {
    if (r === null || live === null) return;
    attempt(() => deps.recordWitness({ sessionId: caller.sessionId, generationId: live.id, door, ...r, at: deps.now(), actor: caller.actor, opKey }), () => false);
  };
  /** The witness spend on a passing write: true when the recorder answered that it recorded, false when it answered not or
   *  threw (which refuses). */
  const spendWitness = (r: WitnessRecord | null, live: GenRow, caller: SessionCaller, door: string, opKey: string | null): boolean =>
    r === null || attempt(() => deps.recordWitness({ sessionId: caller.sessionId, generationId: live.id, door, ...r, at: deps.now(), actor: caller.actor, opKey }), () => false);
  const refusedFence = (reply: FastifyReply, v: FenceVerdict, step: GateStep): GateRun => {
    if (v.kind === 'refuse') void refuseRoute(reply, v.word, { detail: v.detail, step });
    return { kind: 'refused' };
  };
  const recordFence = (sessionId: string, generationId: number | null, door: string, why: FenceWhy | null): void => {
    if (why === null) return;
    attempt(() => deps.recordFenceRefusal({ sessionId, generationId, door, why, at: deps.now() }), () => undefined);
  };
  /** The cause a refusal names (step 10's `act-ceiling`), raised through the ladder's one writer unless one stands, as
   *  `ceilingLatchDue` (L1) decides; the standing latches are read only for a refusal that names a cause. Never throws. */
  const raiseCeilingLatch = (v: Extract<GateVerdict, { kind: 'refuse' }>, caller: SessionCaller): void => {
    const ports = deps.ceilingLatch;
    if (ports === undefined || v.latch === undefined) return;
    const standing = attempt<boolean | 'unmeasured'>(() => ports.standing(), () => 'unmeasured');
    if (ceilingLatchDue(v.latch, standing)) attempt(() => ports.raise(v.detail, caller.actor), () => undefined);
  };

  return async (req, reply, key, claim) => {
    const row = doorRow(key);
    if (row.group !== 'overlord') throw new Error(`overlordGateRun: ${key} is not an Overlord door`);
    const door: OverlordDoorRow = row;
    // Step 1, attribution: the caller's id and current uuid against the registry (the box token was the door's onRequest).
    let who: Awaited<ReturnType<OverlordGateDeps['identity']['session']>>;
    try {
      who = await deps.identity.session(claim.sessionId, claim.uuid, claim.uuidField);
    } catch (e) {
      who = { ok: false, error: 'registry-unmeasurable', detail: whyOf(e) };
    }
    if (!who.ok) {
      void refuseRoute(reply, who.error, { detail: who.detail });
      return { kind: 'refused' };
    }
    const caller = who;
    // Step 1, standing: the designation, then the incarnation only for the bound or a pending designate id.
    const { designation, standing } = await standingRead(deps, claim.sessionId, door);
    const early = standingVerdict(door, standing);
    if (early !== null) return early.kind === 'refuse' ? refused(reply, early) : { kind: 'hook', caller };

    // The remaining facts, each read once: the identity's live generation, then what this door's order reads.
    const reads = gateReads(door);
    const { gens, fact, live, generation } = callerGenerationOf(deps, claim.sessionId, designation);
    const term = fact === 'unmeasured' || fact.kind === 'none' ? null : fact.term;
    const { ladder, card, authority, serverWords, ceiling } = plainFacts(deps, door, live);
    let fence: GateFacts['fence'] = 'read-door';
    let witness: GateFacts['witness'] = 'read-door';
    let opKey: OpKeyFact = 'no-act';
    let presentedOpKey: string | null = null;
    let presented: FencePresented = { generation: null, counter: null, key: false };
    if (reads.fence) {
      const presentedKey = headerOf(req, ACT_KEY_HEADER);
      presented = { generation: posIntOf(headerOf(req, ACT_GENERATION_HEADER)), counter: posIntOf(headerOf(req, ACT_COUNTER_HEADER)), key: presentedKey !== null };
      let facts: FenceFacts;
      if (!gens.ok) facts = { kind: 'unmeasured', why: gens.detail };
      else if (live === null) facts = { kind: 'read', live: null };
      else {
        const k = attempt<ActKeyFact>(() => deps.actKey(live!.id, presentedKey), (why) => ({ kind: 'unmeasured', why }));
        facts = k.kind === 'unmeasured' ? k : { kind: 'read', live: { id: live.id, n: live.n, term: live.term, key: k.key, counter: k.counter } };
      }
      fence = { presented, facts };
      // @anchor op-key-slot
      // W2's operation key (act rows A part two): read here, decided at step 7k, right after step 7 and before step 7a. An absent
      // header reads `none` with no store read; a malformed one reads no row; the hash binds the door, the path parameters and
      // the body. A key the lookup decides (a replay, a reuse, a malformed or unread key) leaves the witness unread: 7a is never
      // reached, and a replay spends none.
      const rawOpKey = headerOf(req, OP_KEY_HEADER);
      presentedOpKey = rawOpKey !== null && OP_KEY_SHAPE.test(rawOpKey) ? rawOpKey : null;
      if (opKeyLooked(door)) {
        const callSha256 = presentedOpKey === null ? null : opCallSha256(key, req.params, req.body);
        const read: OpKeyRead = rawOpKey === null ? { kind: 'none' }
          : presentedOpKey === null ? { kind: 'malformed' }
          : live === null ? { kind: 'unmeasured', why: 'no live generation' }
          : callSha256 === null ? { kind: 'unmeasured', why: 'the call could not be hashed' }
          // A thrown lookup's message never reaches the detail: the key may be in it.
          : attempt<OpKeyRead>(() => (deps.opKey ?? NOT_WIRED_OP_KEY)(claim.sessionId, live!.id, presentedOpKey!), () => ({ kind: 'unmeasured', why: 'the operation key lookup failed' }));
        opKey = { read, door: key, callSha256: callSha256 ?? '' };
      }
      witness = opKeyVerdict(opKey) !== null ? { kind: 'unmeasured', why: 'not read: the operation key decided the call' }
        : live === null ? { kind: 'unmeasured', why: 'no live generation' }
        // A thrown lookup's message never reaches the detail: the witness key may be in it (review 2803 N3).
        : attempt<WitnessVerdict>(() => deps.witness(claim.sessionId, live!.id, headerOf(req, WITNESS_KEY_HEADER), presentedOpKey), () => ({ kind: 'unmeasured', why: 'the witness lookup failed' }));
    }

    const verdict = overlordGate({ door, standing, serverWords, authority, ladder, term, fence, witness, card, generation, ceiling, opKey });
    if (verdict.kind === 'refuse') {
      if (verdict.record === 'fence-refusal') recordFence(claim.sessionId, live?.id ?? null, key, verdict.why);
      recordWitness(witnessRecordOf(verdict, witness), live, caller, key, presentedOpKey);
      raiseCeilingLatch(verdict, caller);
      return refused(reply, verdict);
    }
    if (verdict.kind === 'hook') return { kind: 'hook', caller };
    // Step 7k's replay (Table 3, row 4): the counter advances, because the retry was a send and a counter that never moved would
    // let a forked copy reuse it; no witness is read or spent; the stored act is answered and the door is never entered.
    if (verdict.kind === 'replay') {
      if (live === null) return refusedFence(reply, fenceVerdict('generation', presented, term, { kind: 'read', live: null }), '7');
      const counted = counterVerdict(attempt<CounterAnswer>(() => deps.counter(live!.id, presented.counter ?? 0), () => 'unmeasured'));
      if (counted.kind === 'refuse') {
        recordFence(claim.sessionId, live.id, key, counted.why);
        return refusedFence(reply, counted, '7');
      }
      void reply.code(200).send({ ok: true, replayed: true, act: verdict.act });
      return { kind: 'replay' };
    }
    if (!door.write) return { kind: 'pass', caller, generation: live === null ? null : { id: live.id, n: live.n, term: live.term } };
    // A write with no live generation is the fence's to refuse; the decider refused it at step 5, and this answers the same
    // if that ever changed (review 2803 N1).
    if (live === null) return refusedFence(reply, fenceVerdict('generation', presented, term, { kind: 'read', live: null }), '7');
    // A write that passed: the counter's compare-and-set first, a TOCTOU re-check of step 7's read (legitimately different: two
    // racing writes both read the same stored counter; only one may advance it); then the witness is spent, and a spend that
    // could not be recorded refuses the write (review 2803 F2). A counter that could not advance leaves the witness unspent.
    const counted = counterVerdict(attempt<CounterAnswer>(() => deps.counter(live!.id, presented.counter ?? 0), () => 'unmeasured'));
    if (counted.kind === 'refuse') {
      recordFence(claim.sessionId, live.id, key, counted.why);
      return refusedFence(reply, counted, '7');
    }
    const spent = spendVerdict(spendWitness(witnessRecordOf(verdict, witness), live, caller, key, presentedOpKey));
    if (spent.kind === 'refuse') return refused(reply, spent);
    return { kind: 'pass', caller, generation: { id: live.id, n: live.n, term: live.term } };
  };
}
