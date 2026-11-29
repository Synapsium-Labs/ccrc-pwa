// The act rows' store (Overlord spec §10.1, C25, H24, H27; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md`
// Tasks A2, A3 and A6's count reader). Ring L3, context C5: the one owner of the SQL of `overlord_acts`. It decides nothing:
// `./overlordActs.ts` (L1) and `./overlordActCeiling.ts` (L1) answer every rule, and this file reads the facts they ask for and
// writes what they answered.
//
// DECIDE, APPEND, APPLY (§4.3; the coordinator's item 2). Each writer reads every fact inside the caller's `BEGIN IMMEDIATE` and
// asks its decider: a refusal writes nothing and reserves no id. On a pass it hands the act journal its records and, as the
// journal's apply, the row and the `act` line. The apply re-reads the facts, re-asks the decider and THROWS if the answer
// differs: inside the journal's call that is a failure after the append (the journal tells its guard `trailing`). The apply's
// savepoint alone is undone (`undoable`), so neither the row nor its line is left; the writer answers `journal-append`; and the
// caller's transaction is the door's to end (`ActJournalPort` says what a door does on any answer that is not ok, and the
// word's other arm). It is a programming error, never a refusal: `DatabaseSync` is synchronous, so what the plan read is still
// true when the apply runs.
//
// THE ALLOW (part three; F5, F1). The write takes the may-act decider's own `MayActAllow`. The verdict refuses an allow the
// decider did not mint (`allow-forged`), one this writer spent (`allow-spent`), one whose facts differ from the write
// (`allow-mismatch`) and one whose cell writes a row this build lacks (`cell-not-built`), before any key or count is read. The
// apply spends it last, after the row is inserted (`applyWrite`'s note says what each refusal leaves).
//
// NO PRODUCTION CALLER YET (the coordinator's item 3). `ActJournalPort` is declared here by its consumer and implemented by the
// act journal (act journal A); the first caller waits for act journal B, whose adoption must be on main before any act writer
// gains a production caller (act journal A's note, section 8, limit 7). Until then the writers have no caller outside this file
// and the tests, and the tests bind the port to a double. `overlord-act-writers.test.ts` holds that every call of
// `writeActInTx` in `server/src` passes an allow its own function took from the decider's W2 door. The count reader IS wired:
// gate step 10 reads it (`overlordCeilingWiring.ts`).
//
// NO OPERATOR WORDS. The row keeps ids, kinds and states, and the Overlord's own `summary` and `why`, masked by the egress
// profile and cut whole. The journal's records carry ids, kinds and states only.
import type { DatabaseSync } from 'node:sqlite';
import { ACT_CEILING_WINDOW_MS, OVERLORD_ACT_KINDS, type CeilingGroup, type OverlordActKind, type RungCellWord } from '../../../shared/overlord.js';
import {
  ACT_LANE_STATES, ACT_SETTLED_STATES, ACT_SUMMARY_MAX, ACT_WHY_MAX, isActTargetRefKind,
  type ActAnswer, type ActMover, type ActOutcome, type ActOutcomeSetWord, type ActTarget, type ActTargetRef,
} from '../../../shared/overlordActs.js';
import { ANSWER_ACT_KINDS, type ActRow } from './overlordActViews.js';
import { requestIdsOwnedBy } from './overlordRequestStore.js';
import type { CallerStrength } from '../../../shared/overlord-identity.js';
import { isRecordedActor } from '../auth/attributionIdentity.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import { actCeilingStep, type CeilingVerdict, type GroupCount } from './overlordActCeiling.js';
import type { ActCountReader } from './overlordGateRun.js';
import {
  actNaturalKey, actSettleVerdict, actWriteVerdict, groupKinds, nextActId, recordNatural, sortedTargets, writeCountGroups,
  writeRecords, type ActAllowRead, type ActJournalRecord, type ActNaturalKey, type ActRecordBody, type ActSettleRefusal,
  type ActWriteRefusal,
} from './overlordActs.js';
import { mayActAllowState, spendMayActAllow, type MayActAllow } from './overlordMayAct.js';
import { redactCommand } from './redact.js';
import { cutWhole } from './reviewcap.js';
import { stampSequenceInTx } from './overlordSequenceStore.js';

// ---------------------------------------------------------------------------------------------------------------------- the port

/** L2, declared here by its consumer (§4.3, F12). The act journal implements it. It appends the records inside the caller's
 *  `tx()`, then runs `apply` (the row and the act line), as `journalKernel.ts#appendThenApply` does. A throw from `apply` after the
 *  append is told to the journal's guard as `trailing` at once and answered `journal-append`. Never throws.
 *
 *  THE OK ANSWER. `sequence` is the sequence of the LAST record this append wrote. The writers do not read it.
 *
 *  A DOOR ON ANY ANSWER THAT IS NOT OK. Whatever the word (the journal's, the authority's or a refusal of the writer's own), the
 *  door ends its transaction without committing what it wrote for this act: it throws out of its `tx()`, so the transaction
 *  rolls back. It never commits an effect with no act row.
 *
 *  `journal-append` HAS TWO ARMS, and the door's duty is the same in both. (1) The apply threw: the writer has undone only the
 *  apply's savepoint, so the row and its line are gone, while everything else the door wrote still stands and the journal's
 *  record is already appended; the journal's guard was told `trailing`, and then fences the doors (the act journal's to build).
 *  (2) Rarely, the append answered ok and the writer's read-back of the row then failed: the row and its line may stand, and the
 *  guard was not told. */
export interface ActJournalPort {
  appendInTx(db: DatabaseSync, records: readonly ActJournalRecord[], apply: () => void): ActJournalAppend;
}
export type ActJournalAppend =
  | { readonly ok: true; readonly sequence: number }
  | { readonly ok: false; readonly error: 'not-in-transaction' | 'authority-rolled-back' | 'authority-unmeasured' | 'journal-append'; readonly detail: string };

// --------------------------------------------------------------------------------------------------------------------- the input

/** One act to write (the plan's `ActWrite`). */
export interface ActWrite {
  /** The may-act decider's own allow for this act (F5): checked to be one it minted and nobody spent, compared with this write,
   *  and spent once, by this writer, inside the apply after the row is inserted. Its `effect` is what the row stores. */
  readonly allow: MayActAllow;
  readonly kind: OverlordActKind; readonly state: 'pending' | 'done'; readonly target: ActTarget;
  /** The effect the caller asks for; it must equal the allow's, and the row stores the allow's, never this one. */
  readonly effect: OverlordActKind | null;
  /** The act's target programme (the coordinator's call 2083): the slug the row stores and counts by, and the row id and
   *  incarnation the allow binds, both null or both set (one alone is a bad row); `null` when the act targets no programme. In W2
   *  no reader gives a programme a row id or an incarnation, so every caller passes null for both (slug
   *  `allow-binds-programme-by-row-id-only`). */
  readonly programme: { readonly slug: string; readonly id: number | null; readonly incarnation: number | null } | null;
  /** The rung cell the gate's step 10 read for this act; it must equal the allow's. */
  readonly cell: Exclude<RungCellWord, 'refuse'>;
  readonly targets: readonly ActTargetRef[]; readonly requestId: number | null;
  /** Set exactly when the allow's effect is `widen-scope`, naming the write's target programme (F1). */
  readonly widens: { readonly programme: string } | null;
  /** The open door's new request id: an `act-open-request` record follows the first. */
  readonly opens: number | null;
  readonly summary: string; readonly why: string; readonly authority: string;
  readonly actor: RecordedActor; readonly identityStrength: CallerStrength; readonly isolation: string;
  readonly fence: { readonly term: number; readonly generationId: number; readonly model: string | null; readonly lane: string | null };
  readonly op: { readonly key: string; readonly door: string; readonly callSha256: string; readonly sessionId: string };
  /** The decision-model answers, canonical JSON text in a later piece; opaque here. */
  readonly checks: readonly unknown[];
  /** The act journal's highest act id, or null until act journal B supplies it. */
  readonly journalHighest: number | null;
}

export type ActWritten =
  | { readonly ok: true; readonly act: ActAnswer; readonly seq: number }
  | { readonly ok: false; readonly error: 'natural-key-taken' | 'op-key-taken'; readonly detail: string; readonly holder: ActAnswer }
  | { readonly ok: false; readonly error: 'act-ceiling'; readonly detail: string; readonly group: CeilingGroup }
  | { readonly ok: false; readonly error: Exclude<ActWriteRefusal, 'natural-key-taken' | 'op-key-taken' | 'act-ceiling'>; readonly detail: string };
type JournalFailure = Extract<ActJournalAppend, { ok: false }>['error'];
export type ActSettled =
  | { readonly ok: true; readonly act: ActAnswer; readonly seq: number }
  | { readonly ok: false; readonly error: ActSettleRefusal | 'unmeasured' | JournalFailure; readonly detail: string };

// -------------------------------------------------------------------------------------------------------------------- the reads

/** A read that could not be made answers why, never an empty value (the plan's "no overloaded null"). */
export type ActRead<T> = { readonly kind: 'measured'; readonly value: T } | { readonly kind: 'unmeasured'; readonly why: string };

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const inTx = (db: DatabaseSync): boolean => { try { return db.isTransaction; } catch { return false; } };
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : typeof v === 'bigint' ? Number(v) : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const read = <T>(f: () => T): ActRead<T> => { try { return { kind: 'measured', value: f() }; } catch (e) { return { kind: 'unmeasured', why: errText(e) }; } };

/** A stored targets text, read back; an unreadable entry is dropped from the projection, never invented. */
function targetsOf(v: unknown): readonly ActTargetRef[] {
  try {
    const raw: unknown = typeof v === 'string' ? JSON.parse(v) : [];
    return Array.isArray(raw) ? raw.filter((t): t is ActTargetRef => typeof t === 'object' && t !== null && isActTargetRefKind((t as ActTargetRef).kind)
      && typeof (t as ActTargetRef).id === 'string' && Number.isSafeInteger((t as ActTargetRef).revision)) : [];
  } catch { return []; }
}
const ANSWER_COLS = 'id, kind, state, outcome, naturalKey, targets, requestId';
function answerOf(r: Record<string, unknown>): ActAnswer {
  return { id: num(r.id) ?? 0, kind: str(r.kind) ?? '', state: str(r.state) ?? '', outcome: str(r.outcome), naturalKey: str(r.naturalKey) ?? '',
    targets: targetsOf(r.targets), requestId: num(r.requestId) };
}

/** One act by its id: `absent` when no row has it. */
export function actById(db: DatabaseSync, id: number): ActRead<ActAnswer | 'absent'> {
  return read(() => { const r = db.prepare(`SELECT ${ANSWER_COLS} FROM overlord_acts WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    return r === undefined ? 'absent' : answerOf(r); });
}
/** The act an operation key names in one session's generation, or `null` (question 1). */
export function actByOpKey(db: DatabaseSync, sessionId: string, generationId: number, key: string): ActRead<ActAnswer | null> {
  return read(() => { const r = db.prepare(`SELECT ${ANSWER_COLS} FROM overlord_acts WHERE opSessionId = ? AND opGenerationId = ? AND opKey = ?`)
    .get(sessionId, generationId, key) as Record<string, unknown> | undefined; return r === undefined ? null : answerOf(r); });
}
/** The same act with the door and the call hash it was stored under, for the gate's step 7k (act rows A part two, Table 3: a
 *  hit with the same door and hash is a replay, another is `op-key-reused`), or `null`. A stored door or hash that does not read
 *  as text is a failed read, `unmeasured`, never a mismatch. */
export function actOpKeyHit(db: DatabaseSync, sessionId: string, generationId: number, key: string):
  ActRead<{ readonly act: ActAnswer; readonly door: string; readonly callSha256: string } | null> {
  return read(() => {
    const r = db.prepare(`SELECT ${ANSWER_COLS}, opDoor, opCallSha256 FROM overlord_acts WHERE opSessionId = ? AND opGenerationId = ? AND opKey = ?`)
      .get(sessionId, generationId, key) as Record<string, unknown> | undefined;
    if (r === undefined) return null;
    const door = str(r.opDoor);
    const callSha256 = str(r.opCallSha256);
    if (door === null || callSha256 === null) throw new Error(`overlord_acts row ${String(r.id)}: its stored door or call hash does not read`);
    return { act: answerOf(r), door, callSha256 };
  });
}
/** The live act holding a natural key (not settled `refused`), or `null`. */
export function actByNaturalKey(db: DatabaseSync, key: string): ActRead<ActAnswer | null> {
  return read(() => { const r = db.prepare(`SELECT ${ANSWER_COLS} FROM overlord_acts WHERE naturalKey = ? AND state <> 'refused'`)
    .get(key) as Record<string, unknown> | undefined; return r === undefined ? null : answerOf(r); });
}
/** Every row the settling lane re-measures (`pending` and `unknown`), oldest first. */
export function openActs(db: DatabaseSync): ActRead<readonly ActAnswer[]> {
  const marks = ACT_LANE_STATES.map(() => '?').join(', ');
  return read(() => (db.prepare(`SELECT ${ANSWER_COLS} FROM overlord_acts WHERE state IN (${marks}) ORDER BY id`).all(...ACT_LANE_STATES) as Record<string, unknown>[]).map(answerOf));
}
/** The table's highest id, `null` for an empty table. */
export function highestActId(db: DatabaseSync): ActRead<number | null> {
  return read(() => num((db.prepare('SELECT max(id) AS m FROM overlord_acts').get() as { m: unknown }).m));
}

/** Act catalogue A's `ActCountReader` over `overlord_acts` (F6): rows at or after `since`, not settled `refused`, whose kind OR
 *  effect counts in the group, in all and, when a programme is named, for that programme. An overturned row counts (§10.3). It
 *  reads in whatever transaction its caller holds, or in none (gate step 10 reads it outside one), and a failed read answers
 *  `unmeasured`, never a zero. */
export function actCountReader(db: DatabaseSync): ActCountReader {
  return {
    count(group: CeilingGroup, programme: string | null, since: number): GroupCount {
      try {
        const kinds = groupKinds(group);
        if (kinds.length === 0) return { kind: 'counted', programme: programme === null ? null : 0, all: 0 };
        const marks = kinds.map(() => '?').join(', ');
        const where = `state <> 'refused' AND at >= ? AND (kind IN (${marks}) OR effect IN (${marks}))`;
        const all = num((db.prepare(`SELECT count(*) AS n FROM overlord_acts WHERE ${where}`).get(since, ...kinds, ...kinds) as { n: unknown }).n);
        const mine = programme === null ? null
          : num((db.prepare(`SELECT count(*) AS n FROM overlord_acts WHERE ${where} AND programme = ?`).get(since, ...kinds, ...kinds, programme) as { n: unknown }).n);
        if (all === null || (programme !== null && mine === null)) return { kind: 'unmeasured', why: 'a count read back no integer' };
        return { kind: 'counted', programme: mine, all };
      } catch (e) {
        return { kind: 'unmeasured', why: errText(e) };
      }
    },
  };
}

// -------------------------------------------------------------------------------------------------------------------- the write

const OP_KEY = /^[0-9a-f]{32}$/;
const isCount = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isText = (s: unknown): boolean => typeof s === 'string' && s !== '';

/** The input's shape: the first field out of shape, or `null`. */
function writeFault(w: ActWrite): string | null {
  if (!isRecordedActor(w.actor)) return 'actor';
  if (w.programme !== null && (typeof w.programme !== 'object' || !isText(w.programme.slug)
    || (w.programme.id !== null && !isCount(w.programme.id)) || (w.programme.incarnation !== null && !isCount(w.programme.incarnation)))) return 'programme';
  if (!OP_KEY.test(w.op.key)) return 'op.key';
  if (!isText(w.op.door) || !isText(w.op.callSha256) || !isText(w.op.sessionId)) return 'op';
  if (!isCount(w.fence.term) || !isCount(w.fence.generationId)) return 'fence';
  if (w.requestId !== null && !isCount(w.requestId)) return 'requestId';
  if (w.opens !== null && !isCount(w.opens)) return 'opens';
  if (!Array.isArray(w.targets) || !w.targets.every((t) => isActTargetRefKind(t.kind) && isText(t.id) && isCount(t.revision))) return 'targets';
  if (typeof w.summary !== 'string' || typeof w.why !== 'string' || !isText(w.authority) || !isText(w.isolation)) return 'text';
  if (w.widens !== null && !isText(w.widens.programme)) return 'widens';
  if (!Array.isArray(w.checks)) return 'checks';
  return null;
}

interface WritePlan {
  readonly w: ActWrite; readonly at: number; readonly id: number; readonly natural: ActNaturalKey;
  readonly summary: string; readonly why: string; readonly records: readonly ActJournalRecord[];
}
type WritePlanAnswer = { readonly ok: true; readonly plan: WritePlan } | Exclude<ActWritten, { ok: true }>;

const holderOf = (r: ActRead<ActAnswer | null>): ActAnswer | null | { readonly unmeasured: string } =>
  r.kind === 'unmeasured' ? { unmeasured: r.why } : r.value;

/** The allow as the verdict reads it: the decider's own three-way read (`mayActAllowState`, the coordinator's call 2084), and
 *  for a fresh allow the facts it binds. Read-only: this writer keeps no record of its own of which allows it spent. */
function allowRead(a: MayActAllow): ActAllowRead {
  const state = mayActAllowState(a);
  if (state !== 'fresh') return { kind: state };
  return { kind: 'fresh', act: a.act, effect: a.effect, programme: a.target.programme, incarnation: a.target.incarnation,
    naturalKey: a.naturalKey, cell: a.cell, generation: a.generation };
}

/** Read-only, inside the caller's `tx()`: every fact the write decides from, and the decider's answer (§4.3). Nothing is read
 *  under an allow that is not fresh: the verdict refuses it before any key or count. The counts read the allow's act and effect
 *  (F1, F6), and the write's programme slug. */
function planWrite(db: DatabaseSync, w: ActWrite, at: number): WritePlanAnswer {
  const inTransaction = inTx(db);
  const allow = allowRead(w.allow);
  const natural = actNaturalKey(w.kind, w.target);
  const fault = writeFault(w);
  const shapeOk = inTransaction && natural !== null && fault === null && allow.kind === 'fresh';
  const opKeyHolder = shapeOk ? holderOf(actByOpKey(db, w.op.sessionId, w.fence.generationId, w.op.key)) : null;
  const naturalKeyHolder = shapeOk && natural !== null ? holderOf(actByNaturalKey(db, natural.key)) : null;
  const reader = actCountReader(db);
  const since = at - ACT_CEILING_WINDOW_MS;
  const programme = w.programme?.slug ?? null;
  let ceiling: CeilingVerdict = { pass: true };
  if (shapeOk) {
    const groups = writeCountGroups(w.allow.act, w.allow.effect);
    ceiling = actCeilingStep(w.allow.act, w.allow.effect, {
      act: groups.act === null ? 'not-asked' : reader.count(groups.act, programme, since),
      effect: groups.effect === null ? 'not-asked' : reader.count(groups.effect, programme, since),
    });
  }
  const asked = { act: w.kind, effect: w.effect, programme: w.programme, cell: w.cell, generation: w.fence.generationId, widens: w.widens };
  const v = actWriteVerdict({ inTransaction, allow, asked, state: w.state, natural, fault, opKeyHolder, naturalKeyHolder, ceiling });
  if (!v.ok) return v;
  const highest = highestActId(db);
  if (highest.kind === 'unmeasured') return { ok: false, error: 'unmeasured', detail: `highest act id: ${highest.why}` };
  const id = nextActId(highest.value, w.journalHighest);
  const body: ActRecordBody = {
    opKey: w.op.key, actId: id, act: w.kind, effect: w.allow.effect, natural: recordNatural(natural!), targets: sortedTargets(w.targets),
    requestId: w.requestId, authority: w.authority, term: w.fence.term, generationId: w.fence.generationId,
    actor: { kind: w.actor.kind, subject: w.actor.subject }, identityStrength: w.identityStrength, isolation: w.isolation,
  };
  return { ok: true, plan: { w, at, id, natural: natural!, summary: cutWhole(redactCommand(w.summary), ACT_SUMMARY_MAX),
    why: cutWhole(redactCommand(w.why), ACT_WHY_MAX), records: writeRecords(body, w.state, w.opens) } };
}

const ROW_COLS = 'id, at, sequence, kind, effect, requestId, targets, programme, naturalKey, naturalKind, naturalId, naturalRevision, '
  + 'widens, widenedProgramme, summary, why, authority, reversibility, state, term, generationId, model, lane, actorKind, '
  + 'actorSubject, actorIssuer, identityStrength, isolation, opKey, opDoor, opCallSha256, opSessionId, opGenerationId, checks';

/** The journal's apply: the plan re-made and compared, then the act line and the row with the reserved id. Throws when the plan
 *  no longer holds, or when the line is refused. */
function applyWrite(db: DatabaseSync, plan: WritePlan): number {
  const again = planWrite(db, plan.w, plan.at);
  if (!again.ok || again.plan.id !== plan.id || again.plan.natural.key !== plan.natural.key) {
    throw new Error(`act write apply disagrees with its plan (${again.ok ? 'id or key' : again.error})`);
  }
  const { w, at, id, natural } = plan;
  const seq = stampActLine(db, id, w.state, w.actor.subject, w.actor.kind, at);
  db.prepare(`INSERT INTO overlord_acts (${ROW_COLS}) VALUES (${ROW_COLS.split(', ').map(() => '?').join(', ')})`).run(
    id, at, seq, w.kind, w.allow.effect, w.requestId, JSON.stringify(sortedTargets(w.targets)), w.programme?.slug ?? null, natural.key, natural.kind,
    natural.id, natural.revision, w.widens === null ? 0 : 1, w.widens?.programme ?? null, plan.summary, plan.why, w.authority,
    OVERLORD_ACT_KINDS[w.kind].reversibility, w.state, w.fence.term, w.fence.generationId, w.fence.model, w.fence.lane, w.actor.kind,
    w.actor.subject, w.actor.issuer, w.identityStrength, w.isolation, w.op.key, w.op.door, w.op.callSha256, w.op.sessionId,
    w.fence.generationId, JSON.stringify(w.checks));
  // THE SPEND, last (brief item 3; slug `the-allow-is-spent-with-its-row`): inside the apply's savepoint, after the row is in.
  // Every refusal before it (the verdict's, the journal's) and an insert that fails leave the allow fresh; a spend that fails
  // throws, so the savepoint undoes the row. A transaction the door rolls back after this keeps the spend (it lives in memory) and
  // loses the row: never two rows from one allow, and a retry asks the decider again.
  if (!spendMayActAllow(w.allow)) throw new Error('act write apply could not spend its allow');
  return seq;
}

/** THE one writer of an act row's insert (§4.3): decide, then the journal's records, then, as the journal's apply, the act line
 *  and the row. A refusal before the append writes nothing and reserves no id. Never throws. */
export function writeActInTx(db: DatabaseSync, journal: ActJournalPort, w: ActWrite, at: number): ActWritten {
  let p: WritePlanAnswer;
  try { p = planWrite(db, w, at); } catch (e) { return { ok: false, error: 'bad-row', detail: errText(e) }; }
  if (!p.ok) return p;
  const plan = p.plan;
  let seq = 0;
  let appended: ActJournalAppend;
  try { appended = journal.appendInTx(db, plan.records, () => { seq = undoable(db, () => applyWrite(db, plan)); }); } catch (e) {
    appended = { ok: false, error: 'journal-append', detail: errText(e) };
  }
  if (!appended.ok) return { ok: false, error: appended.error, detail: appended.detail };
  const act = actById(db, plan.id);
  if (act.kind === 'unmeasured' || act.value === 'absent') return { ok: false, error: 'journal-append', detail: `act ${plan.id} not read back` };
  return { ok: true, act: act.value, seq };
}

// -------------------------------------------------------------------------------------------------------------------- the settle

interface SettlePlan { readonly id: number; readonly to: 'done' | 'refused' | 'unknown'; readonly by: ActMover; readonly at: number; readonly record: ActJournalRecord }
type SettlePlanAnswer = { readonly ok: true; readonly plan: SettlePlan } | { readonly ok: false; readonly error: ActSettleRefusal | 'unmeasured'; readonly detail: string };

function planSettle(db: DatabaseSync, id: number, to: 'done' | 'refused' | 'unknown', by: ActMover, at: number): SettlePlanAnswer {
  const inTransaction = inTx(db);
  let r: Record<string, unknown> | undefined;
  if (inTransaction) {
    try { r = db.prepare(`SELECT ${ROW_COLS} FROM overlord_acts WHERE id = ?`).get(id) as Record<string, unknown> | undefined; } catch (e) {
      return { ok: false, error: 'unmeasured', detail: errText(e) };
    }
  }
  const v = actSettleVerdict({ inTransaction, stored: r === undefined ? 'absent' : str(r.state) ?? '', to, by });
  if (!v.ok) return v;
  const row = r!;
  const natural = actNaturalKey(str(row.kind) ?? '', str(row.naturalKind) === 'start'
    ? { kind: 'start', requestId: num(row.naturalId) ?? -1 }
    : { kind: (str(row.naturalKind) ?? '') as Exclude<ActTarget['kind'], 'start'>, id: num(row.naturalId) ?? -1, revision: num(row.naturalRevision) ?? -1 });
  if (natural === null) return { ok: false, error: 'bad-row', detail: 'the stored natural key reads back no target' };
  const body: ActRecordBody = {
    opKey: str(row.opKey) ?? '', actId: id, act: str(row.kind) ?? '', effect: str(row.effect), natural: recordNatural(natural),
    targets: sortedTargets(targetsOf(row.targets)), requestId: num(row.requestId), authority: str(row.authority) ?? '',
    term: num(row.term) ?? 0, generationId: num(row.generationId) ?? 0,
    actor: { kind: str(row.actorKind) ?? '', subject: str(row.actorSubject) ?? '' }, identityStrength: str(row.identityStrength) ?? '',
    isolation: str(row.isolation) ?? '',
  };
  return { ok: true, plan: { id, to, by, at, record: { kind: 'act-settle', from: v.from, to, ...body } } };
}

/** The journal's apply of a settle: the plan re-made and compared, then the act line and the state. Throws when the plan no longer
 *  holds, or when the line is refused. The door's second step is the act's own actor's move; the lane and the boot pass are the
 *  server's. */
function applySettle(db: DatabaseSync, plan: SettlePlan): number {
  const again = planSettle(db, plan.id, plan.to, plan.by, plan.at);
  if (!again.ok || again.plan.record.kind !== 'act-settle' || plan.record.kind !== 'act-settle' || again.plan.record.from !== plan.record.from) {
    throw new Error(`act settle apply disagrees with its plan (${again.ok ? 'from' : again.error})`);
  }
  const a = plan.record.actor;
  const own = plan.by === 'door' && (a.kind === 'session' || a.kind === 'operator');
  const seq = stampActLine(db, plan.id, plan.to, own ? a.subject : 'server', own ? a.kind as 'session' | 'operator' : 'server', plan.at);
  db.prepare('UPDATE overlord_acts SET state = ? WHERE id = ?').run(plan.to, plan.id);
  return seq;
}

/** THE one writer of an act row's state after its insert (§4.3): the door's second step, the lane and the boot pass.
 *  `ACT_TRANSITIONS` checked against the row read in this transaction, then the journal's `act-settle` carrying that `from`, then,
 *  as the apply, the state and the act line. Never throws. */
export function settleActInTx(db: DatabaseSync, journal: ActJournalPort, id: number, to: 'done' | 'refused' | 'unknown',
  by: 'door' | 'lane' | 'boot', at: number): ActSettled {
  let p: SettlePlanAnswer;
  try { p = planSettle(db, id, to, by, at); } catch (e) { return { ok: false, error: 'bad-row', detail: errText(e) }; }
  if (!p.ok) return p;
  const plan = p.plan;
  let seq = 0;
  let appended: ActJournalAppend;
  try {
    appended = journal.appendInTx(db, [plan.record], () => { seq = undoable(db, () => applySettle(db, plan)); });
  } catch (e) {
    appended = { ok: false, error: 'journal-append', detail: errText(e) };
  }
  if (!appended.ok) return { ok: false, error: appended.error, detail: appended.detail };
  const act = actById(db, id);
  if (act.kind === 'unmeasured' || act.value === 'absent') return { ok: false, error: 'journal-append', detail: `act ${id} not read back` };
  return { ok: true, act: act.value, seq };
}

/** An apply that leaves nothing behind when it throws: a savepoint inside the caller's transaction, rolled back to on the throw,
 *  which is then rethrown to the journal (so the act line of a row whose insert failed never commits without its row). */
function undoable<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('SAVEPOINT overlord_act_apply');
  try {
    const r = fn();
    db.exec('RELEASE overlord_act_apply');
    return r;
  } catch (e) {
    db.exec('ROLLBACK TO overlord_act_apply');
    db.exec('RELEASE overlord_act_apply');
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------------------------------- the line

/** The `act` kind's stamp: the writer's answer checked, and a refusal thrown so the row rolls back with the line. */
function stampActLine(db: DatabaseSync, id: number, state: string, actor: string, actorKind: 'operator' | 'session' | 'server', at: number): number {
  const s = stampSequenceInTx(db, { kind: 'act', id: String(id), state, actor, actorKind, at });
  if (!s.ok) throw new Error(`act line refused: ${s.error}: ${s.detail}`);
  return s.seq;
}

// --------------------------------------------------------------------------------------------- the outcome and Seen (act reads A)

/** One outcome to write (plan `w2-act-reads.md` AR1 to AR3). `note` is stored with `overturned` only. `actor` and `opKey` are
 *  the `act-overturn` record's, which PR B appends for `overturned`; they are carried now so the callers' shape is final. */
export interface ActOutcomeWrite {
  readonly id: number; readonly outcome: ActOutcome; readonly note: string | null;
  readonly actor: { readonly kind: string; readonly subject: string }; readonly opKey: string; readonly at: number;
}
export type ActOutcomeSet = ActOutcomeSetWord | { readonly error: 'not-in-transaction' | 'unmeasured'; readonly detail: string };

const SETTLED_MARKS = ACT_SETTLED_STATES.map(() => '?').join(', ');

/** THE one writer of `outcome`, `outcomeAt`, `overturnedAt` and `overturnNote` (AR1, AR2), inside the caller's `tx()`: a
 *  compare-and-set, so the first outcome stands and a second call answers `already`, and only on a settled row (`not-settled`
 *  otherwise). Every outcome stamps `outcomeAt`; `overturnedAt` and `overturnNote` are written with `overturned` alone. The
 *  journal argument is the act journal's port, or `'replay'` for the reconciliation's arm, which never appends. In PR A no
 *  outcome is journalled: PR B adds the fold check and the `act-overturn` append for `overturned`, here. Never throws. */
export function setActOutcomeInTx(db: DatabaseSync, journal: ActJournalPort | 'replay', w: ActOutcomeWrite): ActOutcomeSet {
  void journal;
  if (!inTx(db)) return { error: 'not-in-transaction', detail: "an outcome is written inside the caller's transaction" };
  try {
    const overturned = w.outcome === 'overturned';
    const r = db.prepare(`UPDATE overlord_acts SET outcome = ?, outcomeAt = ?, overturnedAt = ?, overturnNote = ? WHERE id = ? AND outcome IS NULL AND state IN (${SETTLED_MARKS})`)
      .run(w.outcome, w.at, overturned ? w.at : null, overturned ? w.note : null, w.id, ...ACT_SETTLED_STATES);
    if (Number(r.changes) === 1) return 'set';
    const row = db.prepare('SELECT outcome FROM overlord_acts WHERE id = ?').get(w.id) as { outcome: unknown } | undefined;
    return row === undefined ? 'unknown' : row.outcome !== null ? 'already' : 'not-settled';
  } catch (e) {
    return { error: 'unmeasured', detail: errText(e) };
  }
}

/** THE one writer of `seenAt` (AR8): any act, whatever its state; a second Seen answers `already` and keeps the first time. */
export function markActSeen(db: DatabaseSync, id: number, at: number): ActRead<'seen' | 'already' | 'unknown'> {
  return read(() => {
    if (Number(db.prepare('UPDATE overlord_acts SET seenAt = ? WHERE id = ? AND seenAt IS NULL').run(at, id).changes) === 1) return 'seen';
    return db.prepare('SELECT 1 AS x FROM overlord_acts WHERE id = ?').get(id) === undefined ? 'unknown' : 'already';
  });
}

const ACT_ROW_COLS = 'id, at, kind, effect, class, effectiveClass, evidenceClass, requestId, targets, programme, widenedProgramme, '
  + 'naturalKind, naturalId, naturalRevision, summary, why, reason, authority, reversibility, state, term, outcome, outcomeAt, '
  + 'overturnedAt, overturnNote, seenAt, dependsSince, actorKind, actorSubject, identityStrength, chosen, checks';
function checksOf(v: unknown): readonly unknown[] {
  try { const raw: unknown = typeof v === 'string' ? JSON.parse(v) : []; return Array.isArray(raw) ? raw : []; } catch { return []; }
}
function actRowOf(r: Record<string, unknown>): ActRow {
  return {
    id: num(r.id) ?? 0, at: num(r.at) ?? 0, kind: str(r.kind) ?? '', effect: str(r.effect), class: str(r.class),
    effectiveClass: str(r.effectiveClass), evidenceClass: str(r.evidenceClass), requestId: num(r.requestId),
    targets: targetsOf(r.targets), programme: str(r.programme), widenedProgramme: str(r.widenedProgramme),
    naturalKind: str(r.naturalKind) ?? '', naturalId: num(r.naturalId) ?? 0, naturalRevision: num(r.naturalRevision) ?? 0,
    summary: str(r.summary) ?? '', why: str(r.why) ?? '', reason: str(r.reason), authority: str(r.authority) ?? '',
    reversibility: str(r.reversibility) ?? '', state: str(r.state) ?? '', term: num(r.term) ?? 0, outcome: str(r.outcome),
    outcomeAt: num(r.outcomeAt), overturnedAt: num(r.overturnedAt), overturnNote: str(r.overturnNote), seenAt: num(r.seenAt),
    dependsSince: num(r.dependsSince), actorKind: str(r.actorKind) ?? '', actorSubject: str(r.actorSubject) ?? '',
    identityStrength: str(r.identityStrength) ?? '', chosen: str(r.chosen), checks: checksOf(r.checks),
  };
}
/** One act's whole row by its id, for the views (`overlordActViews.ts`): `absent` when no row has it. */
export function actRowById(db: DatabaseSync, id: number): ActRead<ActRow | 'absent'> {
  return read(() => { const r = db.prepare(`SELECT ${ACT_ROW_COLS} FROM overlord_acts WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    return r === undefined ? 'absent' : actRowOf(r); });
}
/** One target of the row names `kind` and one of `ids` (the targets text is a JSON array of `{ kind, id, revision }`). */
const TARGET_NAMES = (kind: string): string => 'EXISTS (SELECT 1 FROM json_each(overlord_acts.targets) t WHERE '
  + `json_extract(t.value, '$.kind') = '${kind}' AND json_extract(t.value, '$.id') IN (SELECT value FROM json_each(?)))`;

/** A programme's acts (AR4), made at or after `since`, newest first, at most `limit`: an act belongs to it when its stored
 *  programme or its widened programme is the slug, a `programme` target names it, or a `request` target names one of
 *  `requestIds`, the requests it owns by the request store's own reader (`requestIdsOwnedBy`). This store never names the
 *  request table. */
export function actsForProgramme(db: DatabaseSync, slug: string, requestIds: readonly number[], since: number, limit: number): ActRead<readonly ActRow[]> {
  return read(() => (db.prepare(`SELECT ${ACT_ROW_COLS} FROM overlord_acts WHERE at >= ? AND (programme = ? OR widenedProgramme = ? `
    + `OR ${TARGET_NAMES('programme')} OR ${TARGET_NAMES('request')}) ORDER BY at DESC, id DESC LIMIT ?`)
    .all(since, slug, slug, JSON.stringify([slug]), JSON.stringify(requestIds.map(String)), limit) as Record<string, unknown>[]).map(actRowOf));
}

const ANSWER_KINDS_JSON = JSON.stringify(ANSWER_ACT_KINDS);
/** The Overlord's answers (`answer: true` kinds) made inside `[from, to)`, oldest first: what "Calls made for you" decides over
 *  (`callsFor.ts`, AR9 to AR11). Empty in W2: no answer door ships before W3. */
export function answerActsIn(db: DatabaseSync, from: number, to: number): ActRead<readonly ActRow[]> {
  return read(() => (db.prepare(`SELECT ${ACT_ROW_COLS} FROM overlord_acts WHERE kind IN (SELECT value FROM json_each(?)) `
    + 'AND at >= ? AND at < ? ORDER BY at, id').all(ANSWER_KINDS_JSON, from, to) as Record<string, unknown>[]).map(actRowOf));
}
/** The Overlord's answers whose targets name the run, oldest first: the run page's half of `callsFor`. */
export function answerActsForRun(db: DatabaseSync, runId: number): ActRead<readonly ActRow[]> {
  return read(() => (db.prepare(`SELECT ${ACT_ROW_COLS} FROM overlord_acts WHERE kind IN (SELECT value FROM json_each(?)) `
    + `AND ${TARGET_NAMES('run')} ORDER BY at, id`).all(ANSWER_KINDS_JSON, JSON.stringify([String(runId)])) as Record<string, unknown>[]).map(actRowOf));
}

/** The act doors' store over the open database (`overlordActRoutes.ts` declares its port; `server.ts` composes this), so the
 *  doors hold no handle: a programme's acts with its requests' acts (the request store's own reader, `requestIdsOwnedBy`; an
 *  owner that cannot be read answers why), Seen, and one row. */
export function actDoorsStoreOf(db: DatabaseSync) {
  return {
    programmeActs(slug: string, since: number, limit: number): ActRead<readonly ActRow[]> {
      const owned = requestIdsOwnedBy(db, slug);
      if (owned.kind === 'unmeasured') return { kind: 'unmeasured', why: `the requests' owners could not be read: ${owned.why}` };
      return actsForProgramme(db, slug, owned.ids, since, limit);
    },
    seen: (id: number, at: number): ActRead<'seen' | 'already' | 'unknown'> => markActSeen(db, id, at),
    row: (id: number): ActRead<ActRow | 'absent'> => actRowById(db, id),
  };
}
