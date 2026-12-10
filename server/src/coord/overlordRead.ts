// The Overlord's one read runner (Overlord W1, inbox piece, Task 2; plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-inbox.md`,
// questions 3, 4 and 18; spec §3.8, H10). Ring L4, context C5: every Overlord read door's "count, then record, then answer",
// once. A handler asks the gate with its own row's key and returns on `refused`, then hands the pass here; this runner never asks
// the gate. It READS the turn state and the ceiling's counter, ASKS `readCeilingVerdict` (L1), RECORDS the read-ledger line
// through the private store's one writer, and ANSWERS through `refuseRoute`; it decides nothing itself.
//
// NO LINE, NO READ: the turn state is read first (a session caller's), so every line carries one (the ledger's `CHECK` refuses a
// session's line without it); a counter that cannot count refuses 502 `unmeasured` before anything is read, and writes no line; a ceiling
// refusal writes one line for each door and window (the counter answers the newest), so a caller held at the ceiling cannot grow
// the store; a composed answer is sent only when its line landed. A failed write answers 503 `write-failed` and sends nothing.
// A door that writes rows of its own (the research ask, W2r PR 3) composes a `write`: its line goes to the door's write, which
// lands it with those rows in one transaction, so neither the line nor the rows stand alone.
//
// TWO CALLERS, ONE RUNNER (the chat plan, question 9). The Overlord's doors pass `OverlordReadArgs`: its `caller` is `overlord`,
// and the line names the identity the gate passed. Since board B2 a reader reaches the unfenced rows (the board and history)
// through the door process's read tool, as the Overlord, so its read is recorded as the Overlord's: attributed, not proven (slug
// `history-and-board-reads-attributed-not-proven`). A row whose `write` is false is not fenced, so its ceiling counts a forger's
// served reads too (question 18): the runner refuses to run for it unless the caller says `unfenced`. The operator's signed-in
// console, past the account gate, passes `OperatorReadArgs` (the chat's doors): it holds no session, so there is no fence row, no
// turn state and no generation; its counter is its own (`servedReadsSince(door, since, 'operator')`), so the console never spends
// the Overlord's ceilings and the Overlord never spends the console's, and every line it writes carries `caller: 'operator'`, a
// null `generation`, `generationRead: 'not-a-session'` and a null `turnState`, which is exactly what the ledger's `CHECK`s require
// of the console.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import type { ReadDoor, ReadLine, ReadTurnState } from '../../../shared/operatorMessages.js';
import { READ_CEILING_OUTCOME, READ_CEILING_WINDOW_MS, READ_SERVED_OUTCOME } from '../../../shared/overlordInbox.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import type { OverlordDoorRow } from './overlordDoors.js';
import type { GateRun } from './overlordGateRun.js';
import { readCeilingVerdict } from './overlordInbox.js';

export interface OverlordReadDeps {
  /** The private store's counter and its one ledger writer; undefined on a server that never opened the store. */
  readonly ledger: Pick<OperatorModelStore, 'servedReadsSince' | 'recordRead'> | undefined;
  /** `readTurnMarkMeasured`, one word a state; a throw is read as `unmeasured`. */
  readonly turn: (sessionId: string, uuid: string) => Promise<ReadTurnState>;
  readonly now: () => number;
}

/** A refusal's own closed fields: named keys only. The runner picks each by name, so a value built elsewhere that also
 *  carries `ok`, `error` or `detail` cannot override the answer's own (review 3730 F6, review 3749 F4: the type alone held only
 *  fresh literals). A door that needs another field names it here and in the runner's pick. */
export type ReadRefusalExtra = { readonly cause?: string; readonly refusal?: string;
  /** The landing reader door's refusal: the landing read's own remedy word (`replay`, `restart` or `repair`), as `GET /api/landing`
   *  answers it (W2r PR 1). */
  readonly recovery?: string };
/** What a door's compose answers: rows to send, another 200 that hands no session text (the history door's `busy`,
 *  `deadline` and the rest: a line with its outcome word, never a served line, ruled R8), or a refusal word with its
 *  detail or its own closed fields (`extra`, each picked by name after `detail`); either way its line's scope, count and outcome. */
export type ReadComposed =
  | { readonly kind: 'rows'; readonly body: unknown; readonly scope: string; readonly count: number }
  | { readonly kind: 'answer'; readonly body: unknown; readonly scope: string; readonly outcome: string }
  /** A door that writes its own rows with its line (the research ask door, Overlord W2r PR 3): `write` gets the composed line and
   *  writes it and the rows in ONE private-store transaction, so neither stands without the other; it answers the body to send,
   *  or `{ ok: false }` when nothing was written. The runner sends nothing on a throw or a refusal: 503 `write-failed`. */
  | { readonly kind: 'write'; readonly scope: string; readonly outcome: string;
      readonly write: (line: ReadLine) => { readonly ok: true; readonly body: unknown } | { readonly ok: false } }
  | { readonly kind: 'refuse'; readonly word: RouteRefusal; readonly detail?: string; readonly extra?: ReadRefusalExtra;
      readonly scope: string; readonly outcome: string };

export interface OverlordReadArgs {
  readonly door: ReadDoor;
  /** The handler's own gate call, already past `refused`. */
  readonly pass: Extract<GateRun, { kind: 'pass' }>;
  /** Its row: `write` must be true (the fence), unless `unfenced`. */
  readonly row: OverlordDoorRow;
  /** Question 18: a door not yet fenced says so, and its ceiling counts every attributed served line. */
  readonly unfenced?: true;
  readonly compose: () => ReadComposed | Promise<ReadComposed>;
}

export interface OperatorReadArgs {
  readonly door: ReadDoor;
  /** The operator's signed-in console, past the account gate (the chat's doors). */
  readonly caller: 'operator';
  readonly compose: () => ReadComposed | Promise<ReadComposed>;
}

/** The ledger's side of a line that is not a read's own: who read it and what the caller's session, if any, measured. */
type LineHead =
  | { readonly caller: 'overlord'; readonly generation: number | null; readonly generationRead: 'measured' | 'unmeasured'; readonly turnState: ReadTurnState }
  | { readonly caller: 'operator'; readonly generation: null; readonly generationRead: 'not-a-session'; readonly turnState: null };
const OPERATOR_HEAD: LineHead = { caller: 'operator', generation: null, generationRead: 'not-a-session', turnState: null };

export function runOverlordRead(deps: OverlordReadDeps): (req: FastifyRequest, reply: FastifyReply, a: OverlordReadArgs | OperatorReadArgs) => Promise<FastifyReply> {
  return async (_req, reply, a) => {
    const operator = 'caller' in a;
    // 1. A row that is not fenced says so, or this is a programming error the census catches. The console has no row.
    if (!('caller' in a) && !a.row.write && a.unfenced !== true) throw new Error(`runOverlordRead: ${a.door} is not a fenced door and did not say unfenced`);
    // 2. No store, no read.
    const ledger = deps.ledger;
    if (ledger === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the private store is not open' });
    // 3. The turn state, before any line, so every line carries one. The console holds no session and reads none.
    let head: LineHead;
    if ('caller' in a) head = OPERATOR_HEAD;
    else {
      let turnState: ReadTurnState;
      try { turnState = await deps.turn(a.pass.caller.sessionId, a.pass.caller.uuid); } catch { turnState = 'unmeasured'; }
      head = a.pass.generation === null
        ? { caller: 'overlord', generation: null, generationRead: 'unmeasured', turnState }
        : { caller: 'overlord', generation: a.pass.generation.n, generationRead: 'measured', turnState };
    }
    const at = deps.now();
    // 4. The ceiling's counter: a ceiling that cannot count cannot allow. Each side counts its own lines.
    const counted = ledger.servedReadsSince(a.door, at - READ_CEILING_WINDOW_MS, operator ? 'operator' : 'overlord');
    if (counted.kind === 'unmeasured') return refuseRoute(reply, 'unmeasured', { detail: 'the read ceiling could not be counted' });
    const line = { at, door: a.door, ...head };
    // 5. The ceiling: one line a door and window, and the refusal is answered whether or not that line landed.
    const verdict = readCeilingVerdict(a.door, counted.value, at);
    if (verdict.kind === 'refuse') {
      if (verdict.writeLine) {
        const wrote = ledger.recordRead({ ...line, scope: a.door, count: 0, outcome: READ_CEILING_OUTCOME });
        if (!wrote.ok) console.warn(`ccrc-server: the read-ceiling line of the ${a.door} door was not written (${wrote.error})`);
      }
      return refuseRoute(reply, 'read-ceiling', { retryAfterS: verdict.retryAfterS });
    }
    // 6. Compose: a throw is an unmeasured read, never a 500 that could carry the composer's own words.
    let composed: ReadComposed;
    try { composed = await a.compose(); } catch { return refuseRoute(reply, 'unmeasured', { detail: 'the read could not be composed' }); }
    // 7a. A writing door's line rides its own write, in one transaction; nothing is sent unless both landed.
    if (composed.kind === 'write') {
      let done: ReturnType<typeof composed.write>;
      try { done = composed.write({ ...line, scope: composed.scope, count: 0, outcome: composed.outcome }); } catch { done = { ok: false }; }
      if (!done.ok) return refuseRoute(reply, 'write-failed', { detail: 'the call could not be recorded' });
      return reply.code(200).send(done.body);
    }
    // 7. The line, before anything is sent.
    const wrote = ledger.recordRead(composed.kind === 'rows'
      ? { ...line, scope: composed.scope, count: composed.count, outcome: READ_SERVED_OUTCOME }
      : { ...line, scope: composed.scope, count: 0, outcome: composed.outcome });
    // 8. A line that did not land sends nothing; one that did sends the rows, the other 200, or the refusal.
    if (!wrote.ok) return refuseRoute(reply, 'write-failed', { detail: 'the read could not be recorded' });
    if (composed.kind === 'rows' || composed.kind === 'answer') return reply.code(200).send(composed.body);
    const x = composed.extra;
    return refuseRoute(reply, composed.word, { ...(composed.detail === undefined ? {} : { detail: composed.detail }),
      ...(x?.cause === undefined ? {} : { cause: x.cause }), ...(x?.refusal === undefined ? {} : { refusal: x.refusal }),
      ...(x?.recovery === undefined ? {} : { recovery: x.recovery }) });
  };
}
