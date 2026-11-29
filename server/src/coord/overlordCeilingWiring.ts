// Gate step 10's two producers, and step 7k's operation-key lookup (act rows A part two), built once where they are bound, in the server's build function (`server.ts#buildServer`,
// delivery) (Overlord W2, act rows A, Task A6's count reader; act catalogue A's question 3). Ring L4, context C5: it fills the runner's `actCount` and `ceilingLatch` ports
// (`overlordGateRun.ts`, declared by the runner, their consumer) from the ONE existing producer of each fact, and decides
// nothing: the counts are the act store's (`overlordActsStore.ts#actCountReader`), the standing latches the ladder store's read,
// and the raise the ladder's one writer (`overlordLadderRead.ts#raiseLatch`). Whether a latch is due is `ceilingLatchDue`'s (L1),
// asked by the runner.
//
// THE LOG. A refused raise warns one line in the server's form, as before; a raise that THROWS warns one line too, then
// rethrows, so the runner's swallow (`attempt`, by design: a latch is a brake, never the refusal) stays the one thing that
// decides what a throw does to the call.
import type { DatabaseSync } from 'node:sqlite';
import { actCountReader, actOpKeyHit } from './overlordActsStore.js';
import { ACT_CEILING_LATCH } from './overlordActCeiling.js';
import { NOT_WIRED_ACT_COUNT, NOT_WIRED_OP_KEY, type ActCountReader, type CeilingLatchPorts, type OpKeyLookup } from './overlordGateRun.js';
import type { LadderRowsRead, LadderWrite } from './overlordLadderStore.js';
import type { SessionCaller } from '../auth/callerIdentity.js';

/** Step 10's count: the act store's reader over the open database, or the stated default where no store is open. */
export function actCountPort(coord: { readonly db: DatabaseSync } | undefined): ActCountReader {
  return coord === undefined ? NOT_WIRED_ACT_COUNT : actCountReader(coord.db);
}

/** Step 7k's lookup (W2 act rows A part two): the act store's `actOpKeyHit` over the open database, its answer kept whole (a row,
 *  none, or unmeasured with why), or the stated default where no store is open. Bound beside the count in the server's build
 *  function. In W2 no door writes an act row, so in production every lookup reads `none`. */
export function opKeyPort(coord: { readonly db: DatabaseSync } | undefined): OpKeyLookup {
  if (coord === undefined) return NOT_WIRED_OP_KEY;
  return (sessionId, generationId, key) => {
    const r = actOpKeyHit(coord.db, sessionId, generationId, key);
    if (r.kind === 'unmeasured') return { kind: 'unmeasured', why: r.why };
    return r.value === null ? { kind: 'none' } : { kind: 'hit', act: r.value.act, door: r.value.door, callSha256: r.value.callSha256 };
  };
}

export interface CeilingLatchWiring {
  /** The ladder store's rows (`CoordStore.ladderRows`), or `undefined` where no store is open. */
  readonly rows: () => LadderRowsRead | undefined;
  /** The ladder's one writer, bound to its journal, clock and entropy; `undefined` where no store is open. */
  readonly raise: ((detail: string, actor: SessionCaller['actor']) => LadderWrite) | undefined;
  readonly warn: (line: string) => void;
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The ceiling-hit latch's two ports: whether one stands (`unmeasured` when the rows cannot be read), and its raise. */
export function ceilingLatchPorts(w: CeilingLatchWiring): CeilingLatchPorts {
  return {
    standing: () => {
      const r = w.rows();
      return r === undefined || r.kind === 'unmeasured' ? 'unmeasured' : r.standing.some((l) => l.cause === ACT_CEILING_LATCH);
    },
    raise: (detail, actor) => {
      if (w.raise === undefined) return;
      let r: LadderWrite;
      try { r = w.raise(detail, actor); } catch (e) {
        w.warn(`ccrc-server: act-ceiling-hit latch raise threw: ${errText(e)}`);
        throw e;
      }
      if (!r.ok) w.warn(`ccrc-server: act-ceiling-hit latch not raised: ${'error' in r ? r.error : r.reason}`);
    },
  };
}
