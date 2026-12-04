// The operator's character choice and its name (the Overlord face plan, Task 6; delegated rulings design 2026-12-02 section
// 4.4): `GET /api/face` and `POST /api/face`. L4, context C6: they own the reply and decide nothing; `decideFacePost` (L1)
// decides the body and `CoordStore` holds the rows. Both are session-gated like every route not in the gate's `EXEMPT` table,
// and neither reads the box token: the operator chooses in the console. A name grants nothing, so it takes no step-up.
//
// THE ANSWER, ADDITIVE. Both routes answer the character row's `{character, updatedAt}` and, beside it, `names` (one key per
// named character) and `nameCardEnded`. An older console reads the first two and ignores the rest; a console reads the
// presence of `names` as "this server keeps names" (absence permits).
//
// THE NAME POOL (delegated rulings PR 13, plan `2026-12-04-dr-name-pool.md` Task 8). Both routes also answer `pool`: per
// character, the unused pool names `namePool.ts#namePoolServed` serves under the private-name list in force, with their ids,
// and `empty`, which means only a truly empty pool. A pool that cannot be read, and names withheld because the private-name
// list cannot be read (review 4890 F5), each leave `pool` out with one `ccrc-server:` line, and the rest of the answer stands;
// the console reads that absence as it reads an older server's, an empty pool, so its die rolls from the character's list
// either way. A `poolUsed` row the pool does not hold unused for its character under the list's generation in force
// (`namePool.ts#poolGenerationOf`; none while the list is unreadable) refuses the whole body `unknown-pool-name`: the store
// rolls the transaction back (review 4890 F7).
import type { FastifyInstance } from 'fastify';
import { refuseRoute } from '../refuse.js';
import type { CoordStore } from '../coord/store.js';
import { CHARACTERS, type Character } from '../../../shared/face.js';
import type { FacePool, PoolNameView } from '../../../shared/namePool.js';
import { decideFacePost } from './faceBody.js';
import { namePoolServed, poolGenerationOf, type PoolListRead } from './namePool.js';

export interface FaceRouteOpts {
  /** The coordination store; undefined (a test, a script): `unavailable`. */
  coord: CoordStore | undefined;
  /** The private-name list as `readPrivateNameList` answers it: the pool serves only names checked under the list in force. */
  list: () => PoolListRead;
  now?: () => number;
}

/** Who writes a name through this door: the console's operator, the only caller it serves. */
const FACE_ACTOR = 'operator';

export function registerFaceRoutes(app: FastifyInstance, opts: FaceRouteOpts): void {
  const now = opts.now ?? Date.now;
  const poolOf = (coord: CoordStore): FacePool | undefined => {
    try {
      const list = opts.list();
      const pool: Partial<Record<Character, { names: PoolNameView[]; empty: boolean }>> = {};
      for (const c of CHARACTERS) {
        const names = namePoolServed(coord.namePoolUnused(c), list);
        if (names === 'list-unreadable') {
          console.warn('ccrc-server: the face door withholds the name pool: the private-name list cannot be read');
          return undefined;
        }
        pool[c] = { names, empty: names.length === 0 };
      }
      return pool;
    } catch (err) {
      console.warn(`ccrc-server: the face door could not read the name pool: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    }
  };
  const answer = (coord: CoordStore) => {
    const pool = poolOf(coord);
    return { ...coord.faceSettings(), ...coord.faceNames(), ...(pool === undefined ? {} : { pool }) };
  };

  app.get('/api/face', async (_req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    return answer(opts.coord);
  });

  app.post('/api/face', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const decision = decideFacePost(req.body);
    if (decision.kind === 'refused') return refuseRoute(reply, 'bad-request', { detail: decision.detail });
    const generation = ((): number | 'unreadable' => {
      try { return poolGenerationOf(opts.list()); } catch { return 'unreadable'; }
    })();
    const wrote = opts.coord.writeFace(decision.change, FACE_ACTOR, now(), generation);
    if (!wrote.ok) return refuseRoute(reply, wrote.error);
    return answer(opts.coord);
  });
}
