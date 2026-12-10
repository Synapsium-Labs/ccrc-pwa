// The run cap's wire vocabulary (D-8920; the operator's ruling of 2026-11-22: the run cap is derived from
// the machine the fleet runs on, never typed). L0: the server decides these values (`server/src/coord/caps.ts`), the caps
// view carries them as `CoordCapsView.capNow` (`shared/api.ts`), and the console reads them through `readCapNow` alone.
// It lives here and not in `shared/api.ts`, which is capped (`server/test/growth-caps/`).
//
// Imports L0 only (types, and `shared/pressure.ts`'s list of reasons): the PWA bundles this file.
import type { CoordCaps } from './api.js';
import { HOST_UNMEASURED_WHYS, type HostUnmeasuredWhy } from './pressure.js';

/** `automatic`: the cap is derived from the fleet host's memory and cores. `override`: the operator set a number, which
 *  stands until they choose automatic again. A fresh box is `automatic`. A box upgraded onto this field keeps a number
 *  somebody set as an `override` (so the upgrade moves no cap), and is `automatic` when it still held the untouched
 *  seed (`coordinator_state.capMode`, migration 121). */
export type CapMode = 'automatic' | 'override';
const CAP_MODE_MAP: Record<CapMode, true> = { automatic: true, override: true };
/** Every `CapMode`, derived from the type. */
export const CAP_MODES: readonly CapMode[] = Object.keys(CAP_MODE_MAP) as CapMode[];

/** Which term of the formula set the derived cap (`server/src/coord/caps.ts#deriveCap`): the box's memory, the
 *  sessions' memory limit, the cores, or one of the two clamps (`floor`: the terms came to less than one run;
 *  `ceiling`: to more than the most a cap may be). */
export type CapBound = 'memory' | 'session-limit' | 'cores' | 'floor' | 'ceiling';
const CAP_BOUND_MAP: Record<CapBound, true> = { memory: true, 'session-limit': true, cores: true, floor: true, ceiling: true };
/** Every `CapBound`, derived from the type. */
export const CAP_BOUNDS: readonly CapBound[] = Object.keys(CAP_BOUND_MAP) as CapBound[];

/** What the automatic cap is, and what it was derived from.
 *  - `measured`: the cap, the term that set it, and the measured figures: the box's total memory, its cores, and
 *    `sessionMemLimitBytes` when the sessions have a memory limit (absent: they have none).
 *  - `unmeasured`: there is no derived cap, and `why` says which remedy applies (`HostUnmeasuredWhy`: nothing has
 *    answered yet, the fleet agent is too old to say, or the read failed). Never a cap of zero. */
export type CoordCapDerived =
  | { readonly kind: 'measured'; readonly cap: number; readonly bound: CapBound; readonly memTotalBytes: number;
      readonly cores: number; readonly sessionMemLimitBytes?: number }
  | { readonly kind: 'unmeasured'; readonly why: HostUnmeasuredWhy };

/** The adaptive cap's congestion signals (collaboration spec 2026-12-01 §5.2), in the order they are judged and named:
 *  - `memory`: the memory pressure reading at the warning level, or the sessions' headroom below the wake gate's floor
 *    (one cause, one signal);
 *  - `oom-end`: a session ended by the out-of-memory killer in the window;
 *  - `stall-burst`: two or more sessions the stall watch read `frozen` or `dead` in the window, less those `oom-end`
 *    counted;
 *  - `provider-overload`: provider failures on two or more accounts in the window;
 *  - `test-queue`: a test run has waited ten minutes or more for a slot.
 *  The decider is `server/src/coord/adaptiveCap.ts#signalsOf`. */
export type CapSignal = 'memory' | 'oom-end' | 'stall-burst' | 'provider-overload' | 'test-queue';
const CAP_SIGNAL_MAP: Record<CapSignal, true> = {
  memory: true, 'oom-end': true, 'stall-burst': true, 'provider-overload': true, 'test-queue': true,
};
/** Every `CapSignal`, derived from the type, in judging order. */
export const CAP_SIGNALS: readonly CapSignal[] = Object.keys(CAP_SIGNAL_MAP) as CapSignal[];
export function isCapSignal(v: unknown): v is CapSignal {
  return typeof v === 'string' && (CAP_SIGNALS as readonly string[]).includes(v);
}

/** How the adaptive cap's effective cap last moved (`adaptive_cap_state.move`): halved on corroborated signals, one step
 *  up with demand, one step up idle, or put to the ceiling because the ceiling itself moved. */
export type CapAdaptiveMove = 'lower' | 'raise' | 'idle-raise' | 'ceiling';
const CAP_ADAPTIVE_MOVE_MAP: Record<CapAdaptiveMove, true> = { lower: true, raise: true, 'idle-raise': true, ceiling: true };
/** Every `CapAdaptiveMove`, derived from the type. */
export const CAP_ADAPTIVE_MOVES: readonly CapAdaptiveMove[] = Object.keys(CAP_ADAPTIVE_MOVE_MAP) as CapAdaptiveMove[];
export function isCapAdaptiveMove(v: unknown): v is CapAdaptiveMove {
  return typeof v === 'string' && (CAP_ADAPTIVE_MOVES as readonly string[]).includes(v);
}

/** The adaptive cap as the caps view carries it (collaboration spec §5.3), present only when a stored row stands:
 *  `ceiling` is the operator's setting or the derived cap; `effective` is the cap the row puts between 1 and it;
 *  `signals` are the signals that moved it last (empty after a raise); `movedAt` is when. `mode` is the `cap-adaptive`
 *  Shadow lanes row: in `shadow` the cap in force stays the ceiling and `effective` is what it would be. */
export interface CapAdaptiveNow {
  readonly mode: 'shadow' | 'live'; readonly ceiling: number; readonly effective: number;
  readonly signals: readonly CapSignal[]; readonly movedAt: number | null;
}

/** The cap in force (`cap`), by `mode` and by what the host measured (`derived`):
 *  - `override`: `cap` is the operator's number; `derived` says what automatic would be.
 *  - `automatic`, `derived.kind` `measured`: `cap` is `derived.cap`.
 *  - `automatic`, `derived.kind` `unmeasured`: `cap` is the STORED number (`CoordCapsView.caps`), used until the host
 *    is measured. The console says so, and why.
 *  - `adaptive` (ADDITIVE, collaboration spec §5): the adaptive cap's block when a row stands. Live, `cap` is its
 *    `effective`; in shadow `cap` stays the ceiling. Absent: no row, or an older server. */
export interface CoordCapNow {
  readonly mode: CapMode; readonly cap: number; readonly derived: CoordCapDerived; readonly adaptive?: CapAdaptiveNow;
}

/** `POST /api/coord/caps`'s body. `{ maxConcurrentWorkers: n }` sets the operator's override; `{ mode: 'automatic' }`
 *  clears it. ADDITIVE: a body from an older console carries the number alone, which is an override. */
export type CoordCapsWrite = Partial<CoordCaps> & { mode?: CapMode };

/** THE ONE READER of `CoordCapsView.capNow` (a wire boundary: validated, never trusted). Absent (an older server) and
 *  malformed alike are `null`, and the caller then shows the stored number as it did before the field existed. An
 *  `unmeasured` answer whose `why` is absent or unknown reads `no-reading`, the reason that asks nothing of anyone. */
export function readCapNow(view: unknown): CoordCapNow | null {
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
  if (!obj(view)) return null;
  const n = view['capNow'];
  if (!obj(n)) return null;
  const { mode, cap, derived } = n;
  if (typeof mode !== 'string' || !(CAP_MODES as readonly string[]).includes(mode) || !count(cap) || !obj(derived)) return null;
  // ADDITIVE (plan Q13): an absent or malformed `adaptive` block is dropped, and the rest of the answer stands.
  const found = readCapAdaptive(n['adaptive']);
  const adaptive = found === null ? {} : { adaptive: found };
  if (derived['kind'] === 'unmeasured') {
    const why = derived['why'];
    const known = typeof why === 'string' && (HOST_UNMEASURED_WHYS as readonly string[]).includes(why);
    return { mode: mode as CapMode, cap, derived: { kind: 'unmeasured', why: known ? why as HostUnmeasuredWhy : 'no-reading' }, ...adaptive };
  }
  if (derived['kind'] !== 'measured') return null;
  const { cap: derivedCap, bound, memTotalBytes, cores, sessionMemLimitBytes: limit } = derived;
  if (!count(derivedCap) || !count(memTotalBytes) || !count(cores)) return null;
  if (limit !== undefined && !count(limit)) return null;
  if (typeof bound !== 'string' || !(CAP_BOUNDS as readonly string[]).includes(bound)) return null;
  return { mode: mode as CapMode, cap,
    derived: { kind: 'measured', cap: derivedCap, bound: bound as CapBound, memTotalBytes, cores, ...(limit === undefined ? {} : { sessionMemLimitBytes: limit }) },
    ...adaptive };
}

/** The adaptive block's reader, used by `readCapNow` alone: `null` when it is absent or malformed (a mode that is neither
 *  word, a ceiling or effective that is not a positive safe integer, an effective above the ceiling, signals that are not
 *  an array of distinct `CapSignal` words, a `movedAt` that is neither null nor a non-negative safe integer). */
function readCapAdaptive(v: unknown): CapAdaptiveNow | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  const count = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;
  const { mode, ceiling, effective, signals, movedAt } = b;
  if (mode !== 'shadow' && mode !== 'live') return null;
  if (!count(ceiling) || !count(effective) || effective > ceiling) return null;
  if (!Array.isArray(signals) || !signals.every(isCapSignal) || new Set(signals).size !== signals.length) return null;
  if (movedAt !== null && !(typeof movedAt === 'number' && Number.isSafeInteger(movedAt) && movedAt >= 0)) return null;
  return { mode, ceiling, effective, signals: signals as readonly CapSignal[], movedAt };
}
