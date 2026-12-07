// The start consent's row and its one writer module (Overlord spec §3.2.1, C83 and C84; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Tasks 5, 7 and 16). Ring L3, context C5. ONE table,
// `overlord_consent` (an authority table, `overlordAuthorityJournal.ts#OVERLORD_AUTHORITY_TABLES`), its ONE row (`id = 1`), and
// the only functions that write it: `setConsent` (the consent door's on and off, and Retire's off), `requestTryAgain` (the Try
// again flag, never journalled), `applyConsentRestoreInTx` (Confirm the restore's off, D-9295) and `clearTryAgainInTx` (clears
// `tryAgainAt` alone; its one caller is `overlordAutoStartStore.ts#consumeTryAgainInTx`, D-9313). `consentRead` is the reader
// every caller asks: it reads this row and the start lane's held mark (`overlord_autostart`, whose writer is
// `overlordAutoStartStore.ts`) and asks `overlordConsent.ts#consentReadOf`.
//
// THE AUTHORITY DUTIES, as the designation's: `setConsent` appends the `authority-consent` record BEFORE it writes the row, in one
// transaction opened through `txWithAuthorityReceipt`; a refusal writes nothing; `row-only` (an `off` the journal could not
// append) writes the row over a row that stands, and with NO row writes nothing (review 4831 F2): the consent then still reads
// `unconfirmed`, the door answers `recorded: false` and Retire carries no consent field (review 4869 A1, A2). Only the account gate's operator writes (`isAccountGateOperator`): a console actor, a session actor,
// the server's own actor and the consent actor are each refused `actor`.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './tx.js';
import { txWithAuthorityReceipt } from './overlordAuthorityJournal.js';
import { consentReadOf, type AutoStartRowSeen, type ConsentRead, type ConsentRowSeen, type ConsentValues, type ConsentWrite } from './overlordConsent.js';
import { parseAccountPools, parseOverlordModel } from '../../../shared/overlord-designation.js';
import { isConsentLaneList, isConsentState, type ConsentLane } from '../../../shared/overlord-consent.js';
import { isAutoStartCause, isAutoStartGate, isAutoStartStop, isAutoStartVerdictWord } from '../../../shared/overlord-autostart.js';
import type { ActorWire } from '../../../shared/overlord-identity.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import { isAccountGateOperator } from '../auth/attributionIdentity.js';
import type { ActorRefused, AuthorityAppender, AuthorityRefused } from './overlordDesignationStore.js';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const intOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);
function jsonOf(v: unknown): unknown {
  if (typeof v !== 'string') return undefined;
  try { return JSON.parse(v); } catch { return undefined; }
}
const actorCols = (a: ActorWire): [string, string, string, string] => [a.subject, a.kind, a.issuer, a.strength];
const ACTOR_REFUSED: ActorRefused = { ok: false, reason: 'actor' };

/** The consent row, narrowed, or why it cannot be. Never throws. */
export function consentRowRead(db: DatabaseSync): ConsentRowSeen {
  let r: Record<string, unknown> | undefined;
  try {
    r = db.prepare('SELECT state, opKey, model, accountPools, lanes, tryAgainAt FROM overlord_consent WHERE id = 1').get() as Record<string, unknown> | undefined;
  } catch (e) {
    return { kind: 'unreadable', detail: `overlord_consent could not be read: ${message(e)}` };
  }
  if (r === undefined) return { kind: 'absent' };
  const state = r['state'];
  if (!isConsentState(state)) return { kind: 'unreadable', detail: 'the consent state is not on or off' };
  const opKey = r['opKey'];
  if (typeof opKey !== 'string' || opKey === '') return { kind: 'unreadable', detail: 'the consent opKey is not a key' };
  const model = parseOverlordModel(r['model']);
  if (model === null) return { kind: 'unreadable', detail: 'the consent model is not a class word' };
  const accountPools = parseAccountPools(jsonOf(r['accountPools']));
  if (accountPools === null) return { kind: 'unreadable', detail: 'the consent account set is not {pools: string[], untagged: boolean}' };
  const lanes = jsonOf(r['lanes']);
  if (!isConsentLaneList(lanes)) return { kind: 'unreadable', detail: 'the consent lanes are not a sorted list of the start\'s lanes' };
  const tryAgainAt = r['tryAgainAt'] === null ? null : intOrNull(r['tryAgainAt']);
  if (r['tryAgainAt'] !== null && tryAgainAt === null) return { kind: 'unreadable', detail: 'the Try again time is not a time' };
  return { kind: 'row', state, values: { opKey, model, accountPools, lanes: [...lanes] }, tryAgainAt };
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isCount = (v: unknown): v is number => isTime(v) && v >= 0;
/** A JSON array of non-negative safe integers (the 24-hour time lists), or undefined. */
function countListOf(v: unknown): number[] | undefined {
  const j = jsonOf(v);
  return Array.isArray(j) && j.every(isCount) ? (j as number[]) : undefined;
}

/** The start lane's row, narrowed, or why it cannot be. Never throws. (Its writer is `overlordAutoStartStore.ts`.) A malformed
 *  column answers `unreadable` NAMING the column, never a default that would restart a count (D-9310, slug
 *  autostart-unreadable-row-holds). */
export function autoStartRowRead(db: DatabaseSync): AutoStartRowSeen {
  let r: Record<string, unknown> | undefined;
  try {
    r = db.prepare(
      'SELECT lastBootEpoch, heldOpKey, lanesSpent, lanesSpentFor, failedStarts, recoveries, backoffCount, nextTryAt, digest, stopped, lastOutcome, '
      + 'cause, gate, probeAskedAt, attemptId, liveSessionId, liveGeneration, wentLiveAt, tryAgainConsumedAt FROM overlord_autostart WHERE id = 1',
    ).get() as Record<string, unknown> | undefined;
  } catch (e) {
    return { kind: 'unreadable', detail: `overlord_autostart could not be read: ${message(e)}` };
  }
  if (r === undefined) return { kind: 'absent' };
  const lastBootEpoch = r['lastBootEpoch'] === null ? null : intOrNull(r['lastBootEpoch']);
  if (r['lastBootEpoch'] !== null && lastBootEpoch === null) return { kind: 'unreadable', detail: 'the last boot epoch is not an epoch' };
  const heldOpKey = r['heldOpKey'];
  if (heldOpKey !== null && typeof heldOpKey !== 'string') return { kind: 'unreadable', detail: 'the held key is not a key' };
  const spent = jsonOf(r['lanesSpent']);
  if (!Array.isArray(spent) || !spent.every((l) => isConsentLaneList([l]))) return { kind: 'unreadable', detail: 'the spent lanes are not lanes' };
  const lanesSpentFor = r['lanesSpentFor'];
  if (lanesSpentFor !== null && typeof lanesSpentFor !== 'string') return { kind: 'unreadable', detail: 'the spent marks\' key is not a key' };
  const failedStarts = countListOf(r['failedStarts']);
  if (failedStarts === undefined) return { kind: 'unreadable', detail: 'failedStarts is not a list of times' };
  const recoveries = countListOf(r['recoveries']);
  if (recoveries === undefined) return { kind: 'unreadable', detail: 'recoveries is not a list of times' };
  const backoffCount = r['backoffCount'];
  if (!isCount(backoffCount)) return { kind: 'unreadable', detail: 'backoffCount is not a count' };
  const timeOrNull = (column: 'nextTryAt' | 'probeAskedAt' | 'wentLiveAt' | 'tryAgainConsumedAt'): number | null | undefined =>
    r[column] === null ? null : isTime(r[column]) ? (r[column] as number) : undefined;
  const nextTryAt = timeOrNull('nextTryAt');
  if (nextTryAt === undefined) return { kind: 'unreadable', detail: 'nextTryAt is not a time' };
  const probeAskedAt = timeOrNull('probeAskedAt');
  if (probeAskedAt === undefined) return { kind: 'unreadable', detail: 'probeAskedAt is not a time' };
  const wentLiveAt = timeOrNull('wentLiveAt');
  if (wentLiveAt === undefined) return { kind: 'unreadable', detail: 'wentLiveAt is not a time' };
  const tryAgainConsumedAt = timeOrNull('tryAgainConsumedAt');
  if (tryAgainConsumedAt === undefined) return { kind: 'unreadable', detail: 'tryAgainConsumedAt is not a time' };
  const stopped = r['stopped'];
  if (stopped !== null && !isAutoStartStop(stopped)) return { kind: 'unreadable', detail: 'stopped is not a stop word' };
  const lastOutcome = r['lastOutcome'];
  if (lastOutcome !== null && !isAutoStartVerdictWord(lastOutcome)) return { kind: 'unreadable', detail: 'lastOutcome is not a verdict word' };
  const cause = r['cause'];
  if (cause !== null && !isAutoStartCause(cause)) return { kind: 'unreadable', detail: 'cause is not a cause word' };
  const gate = r['gate'];
  if (gate !== null && !isAutoStartGate(gate)) return { kind: 'unreadable', detail: 'gate is not a gate word' };
  const stringOrNull = (column: 'digest' | 'attemptId' | 'liveSessionId' | 'liveGeneration'): string | null | undefined =>
    r[column] === null ? null : typeof r[column] === 'string' ? (r[column] as string) : undefined;
  const digest = stringOrNull('digest');
  if (digest === undefined) return { kind: 'unreadable', detail: 'digest is not a string' };
  const attemptId = stringOrNull('attemptId');
  if (attemptId === undefined) return { kind: 'unreadable', detail: 'attemptId is not a string' };
  const liveSessionId = stringOrNull('liveSessionId');
  if (liveSessionId === undefined) return { kind: 'unreadable', detail: 'liveSessionId is not a string' };
  const liveGeneration = stringOrNull('liveGeneration');
  if (liveGeneration === undefined) return { kind: 'unreadable', detail: 'liveGeneration is not a string' };
  return {
    kind: 'row', lastBootEpoch, heldOpKey, lanesSpent: spent as ConsentLane[], lanesSpentFor,
    counts: { failedStarts, recoveries, backoffCount, nextTryAt, digest, stopped, wentLiveAt, tryAgainConsumedAt },
    lastOutcome, cause, gate, probeAskedAt, attemptId, liveSessionId, liveGeneration,
  };
}

/** The consent's read: its row and the lane's held mark, as `consentReadOf` reads them. Never throws. */
export function consentRead(db: DatabaseSync): ConsentRead {
  return consentReadOf(consentRowRead(db), autoStartRowRead(db));
}

export type ConsentSetResult =
  | { readonly ok: true; readonly changed: true; readonly journalled: boolean }
  | { readonly ok: true; readonly changed: false }
  | AuthorityRefused | ActorRefused;

/** Upsert of the row from one record's values; a new record clears the Try again flag. Called only after the record. */
function writeRow(db: DatabaseSync, state: 'on' | 'off', v: ConsentValues, actor: ActorWire, at: number): void {
  db.prepare(
    'INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, tryAgainAt, actor, actorKind, actorIssuer, actorStrength, updatedAt) '
    + 'VALUES (1, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET state = excluded.state, opKey = excluded.opKey, model = excluded.model, '
    + 'accountPools = excluded.accountPools, lanes = excluded.lanes, tryAgainAt = NULL, actor = excluded.actor, '
    + 'actorKind = excluded.actorKind, actorIssuer = excluded.actorIssuer, actorStrength = excluded.actorStrength, updatedAt = excluded.updatedAt',
  ).run(state, v.opKey, v.model, JSON.stringify({ pools: v.accountPools.pools, untagged: v.accountPools.untagged }),
    JSON.stringify(v.lanes), ...actorCols(actor), at);
}

/** The consent door's and Retire's writer, in a transaction of its own: the `authority-consent` record first, then the row.
 *  `on` widens, so it is refused while the journal is not coherent; `off` narrows, so it lands `row-only` then, over a row that
 *  stands. With no row a `row-only` writes nothing and answers `changed: false` (review 4831 F2), the same as Retire's keep arm:
 *  an authority row with no record and no head behind it would read as rolled back (`missing`) at the next boot, fencing every
 *  widening door until Confirm the restore. */
export function setConsent(db: DatabaseSync, journal: AuthorityAppender, i: { write: ConsentWrite; actor: RecordedActor; at: number },
  onOff?: (db: DatabaseSync, at: number) => void): ConsentSetResult {
  if (!isAccountGateOperator(i.actor)) return ACTOR_REFUSED;
  const { state, values } = i.write;
  return txWithAuthorityReceipt(db, journal, (held): ConsentSetResult => {
    const a = held.appendInTx(db, {
      kind: 'authority-consent', opKey: values.opKey, state, modelClass: values.model,
      accountSet: { pools: values.accountPools.pools, untagged: values.accountPools.untagged }, lanes: values.lanes,
    });
    if (!a.ok) return { ok: false, authority: a.error, detail: a.detail };
    if (a.kind === 'row-only' && db.prepare('SELECT 1 FROM overlord_consent WHERE id = 1').get() === undefined) return { ok: true, changed: false };
    writeRow(db, state, values, i.actor, i.at);
    // C86's lift (auto-start PR 3, Task 7; D-9343): an `off` written here lifts the start lane's stops in this same transaction,
    // through the hook `CoordStore` hands, so this module imports no lane module. A refused write never reaches it.
    if (state === 'off') onOff?.(db, i.at);
    return { ok: true, changed: true, journalled: a.kind === 'appended' };
  });
}

export type TryAgainResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'consent-off' | 'consent-unconfirmed' | 'unavailable'; readonly detail: string }
  | ActorRefused;

/** Try again (C84): sets only the flag, appends nothing, and only over a consent that reads `on`, read again in this transaction
 *  (D-9289: an unconfirmed consent has nothing to try again, and no row to set it on). */
export function requestTryAgain(db: DatabaseSync, i: { actor: RecordedActor; at: number }): TryAgainResult {
  if (!isAccountGateOperator(i.actor)) return ACTOR_REFUSED;
  return tx(db, (): TryAgainResult => {
    const read = consentRead(db);
    if (read.word === 'off') return { ok: false, reason: 'consent-off', detail: 'the start consent is off' };
    if (read.word === 'unconfirmed') return { ok: false, reason: 'consent-unconfirmed', detail: `the start consent is not confirmed (${read.why})` };
    if (read.word === 'unmeasured') return { ok: false, reason: 'unavailable', detail: read.detail };
    db.prepare('UPDATE overlord_consent SET tryAgainAt = ?, updatedAt = ? WHERE id = 1').run(i.at, i.at);
    return { ok: true };
  });
}

/** Clears the Try again flag and nothing else (not `updatedAt`, not an authority field): the start lane consumes the tap in its own
 *  transaction (`overlordAutoStartStore.ts#consumeTryAgainInTx`, its one caller; D-9313). Only inside the caller's transaction. */
export function clearTryAgainInTx(db: DatabaseSync): void {
  if (!db.isTransaction) throw new Error('clearTryAgainInTx: only inside the caller\'s tx()');
  db.prepare('UPDATE overlord_consent SET tryAgainAt = NULL WHERE id = 1').run();
}

/** Confirm the restore's writer of this row (D-9291, D-9295): called ONLY in Confirm's transaction, AFTER `appendConfirmInTx`,
 *  whose record carries the consent `off`; it appends nothing. It writes the row `off` under the Confirm record's key, keeping the
 *  row's last values (the narrowest when it has none or cannot be read). Only the account gate's operator; it throws otherwise, so
 *  the caller's transaction rolls back. */
export function applyConsentRestoreInTx(db: DatabaseSync, actor: RecordedActor, opKey: string, at: number): void {
  if (!isAccountGateOperator(actor)) throw new Error('Confirm the restore writes the start consent only as the account-gate operator');
  const row = consentRowRead(db);
  const was = row.kind === 'row' ? row.values : { model: 'opus' as const, accountPools: { pools: [], untagged: false }, lanes: [] };
  writeRow(db, 'off', { opKey, model: was.model, accountPools: was.accountPools, lanes: was.lanes }, actor, at);
}
