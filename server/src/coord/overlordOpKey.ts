// The operation key's deciders (Overlord W2, act rows A part two; spec §10.1 "Two keys", §11.2 step 7k; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md` §5, Table 3, Task A4). Ring L1, context C5: pure decisions over
// facts the gate runner (`overlordGateRun.ts`, L4) gathered; imports the catalogue (L0), the journals' canonical encoder and hash
// (`canonical.ts`, L1) and types only. No `fs`, no Fastify, no clock, no randomness.
//
//   - `opKeyLooked`: whether a door looks its key up at all. ONE derived rule from the door table and the catalogue, never a
//     hand list: a write (the fence proves the generation the key is scoped to) whose row names an act kind that is not a view.
//     A door that names no act kind (the three timer rows) and a door whose act is `read` (the card, the inbox, the messages, the
//     board, the sequence, the history, the reads of notes and probes) read `no-act`, and ignore any key they are sent.
//   - `opCallSha256`: the call hash the verdict compares (F4), over the door, its path parameters and the body.
//   - `opKeyVerdict`: Table 3, first match, right after step 7 and before step 7a. It is the gate's step 7k.
//   - `heldKeyAnswer`: the act writer's two holder answers mapped to what the door answers (the coordinator's ruling on review
//     2275, F8): `op-key-taken` is the replay, `natural-key-taken` refuses `act-key-taken` naming the holder.
//
// THE KEY ITSELF never reaches a decider here: the lookup has already compared it, and a fact carries only what it found. So no
// detail this file writes can carry it.
import { rfc8785Json, sha256HexOfText } from '../canonical.js';
import { OVERLORD_ACT_KINDS } from '../../../shared/overlord.js';
import type { ActAnswer } from '../../../shared/overlordActs.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import type { OverlordDoorRow } from './overlordDoors.js';

/** The lookup's answer (the runner's `opKey` port, and the runner's own shape check before it). `none`: no header, or no row
 *  under it; `malformed`: a header that is not 32 lowercase hex, which reads no row; `hit`: the act the key names in this session's
 *  proven generation, with the door and the call hash it was stored under; `unmeasured`: the lookup could not be made. */
export type OpKeyRead =
  | { readonly kind: 'none' }
  | { readonly kind: 'malformed' }
  | { readonly kind: 'hit'; readonly act: ActAnswer; readonly door: string; readonly callSha256: string }
  | { readonly kind: 'unmeasured'; readonly why: string };

/** Step 7k's fact: the read with this call's own door key and call hash, or `no-act` for a door that looks no key up. */
export type OpKeyFact = { readonly read: OpKeyRead; readonly door: string; readonly callSha256: string } | 'no-act';

/** Whether a door looks its operation key up (the derived no-act rule). */
export function opKeyLooked(door: Pick<OverlordDoorRow, 'write' | 'act'>): boolean {
  return door.write && door.act !== null && OVERLORD_ACT_KINDS[door.act].verbClass !== 'view';
}

/** The call hash (review 2275, F4): sha256 of the RFC 8785 text of the door's row key, the route's path parameters and the parsed
 *  body (`null` for none), the journals' own encoder. So one key sent again to another `:id`, or with another body, hashes apart.
 *  The body carries the caller's id and uuid, which a retry repeats unchanged. `null`: the call is outside the encoder's domain
 *  (an unsafe integer, a lone surrogate), which the runner reads as an unmeasured lookup. */
export function opCallSha256(door: string, params: unknown, body: unknown): string | null {
  const fail = (detail: string): Error => new Error(detail);
  try {
    // The router's parameters object is not a plain object (the encoder refuses a class instance), so its own entries are copied.
    const plain = params === undefined || params === null ? {} : Object.fromEntries(Object.entries(params as object));
    return sha256HexOfText(rfc8785Json({ door, params: plain, body: body === undefined ? null : body }, fail), fail);
  } catch {
    return null;
  }
}

type OpKeyWord = Extract<RouteRefusal, 'bad-request' | 'unmeasured' | 'op-key-reused'>;
export type OpKeyVerdict =
  | { readonly kind: 'replay'; readonly act: ActAnswer }
  | { readonly kind: 'refuse'; readonly word: OpKeyWord; readonly detail: string };

/** Table 3, first match: `no-act` and `none` go on to step 7a (`null`); `malformed` refuses `bad-request`; `unmeasured` refuses
 *  `unmeasured` (502), recorded nowhere; a hit whose stored door and call hash both equal this call's is the replay; any other
 *  hit refuses `op-key-reused`. */
export function opKeyVerdict(f: OpKeyFact): OpKeyVerdict | null {
  if (f === 'no-act') return null;
  const r = f.read;
  if (r.kind === 'none') return null;
  if (r.kind === 'malformed') return { kind: 'refuse', word: 'bad-request', detail: 'the operation key is not 32 lowercase hex characters' };
  if (r.kind === 'unmeasured') return { kind: 'refuse', word: 'unmeasured', detail: `the operation key could not be looked up: ${r.why}` };
  if (r.door === f.door && r.callSha256 === f.callSha256) return { kind: 'replay', act: r.act };
  return { kind: 'refuse', word: 'op-key-reused', detail: `the operation key already names act ${r.act.id}, made by another door, on another target or with another body` };
}

/** The act writer's holder answers (the act store's write, `overlordActsStore.ts`), as a door maps them (F8): they reach a door only in a
 *  race the gate's lookup could not see, two calls inside one window. */
export interface ActWriteHolder { readonly error: 'op-key-taken' | 'natural-key-taken'; readonly holder: ActAnswer }
export function heldKeyAnswer(w: ActWriteHolder):
  { readonly kind: 'replay'; readonly act: ActAnswer } | { readonly kind: 'refuse'; readonly word: Extract<RouteRefusal, 'act-key-taken'>; readonly detail: string } {
  if (w.error === 'op-key-taken') return { kind: 'replay', act: w.holder };
  return { kind: 'refuse', word: 'act-key-taken', detail: `act ${w.holder.id} already holds this act's natural key` };
}
