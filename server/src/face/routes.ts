// The operator's character choice and its name (the Overlord face plan, Task 6; delegated rulings design 2026-12-02 section
// 4.4): `GET /api/face` and `POST /api/face`. L4, context C6: they own the reply and decide nothing; `decideFacePost` (L1)
// decides the body and `CoordStore` holds the rows. Both are session-gated like every route not in the gate's `EXEMPT` table,
// and neither reads the box token: the operator chooses in the console. A name grants nothing, so it takes no step-up.
//
// THE ANSWER, ADDITIVE. Both routes answer the character row's `{character, updatedAt}` and, beside it, `names` (one key per
// named character) and `nameCardEnded`. An older console reads the first two and ignores the rest; a console reads the
// presence of `names` as "this server keeps names" (absence permits).
import type { FastifyInstance } from 'fastify';
import { refuseRoute } from '../refuse.js';
import type { CoordStore } from '../coord/store.js';
import { decideFacePost } from './faceBody.js';

export interface FaceRouteOpts {
  /** The coordination store; undefined (a test, a script): `unavailable`. */
  coord: CoordStore | undefined;
  now?: () => number;
}

/** Who writes a name through this door: the console's operator, the only caller it serves. */
const FACE_ACTOR = 'operator';

export function registerFaceRoutes(app: FastifyInstance, opts: FaceRouteOpts): void {
  const now = opts.now ?? Date.now;
  const answer = (coord: CoordStore) => ({ ...coord.faceSettings(), ...coord.faceNames() });

  app.get('/api/face', async (_req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    return answer(opts.coord);
  });

  app.post('/api/face', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const decision = decideFacePost(req.body);
    if (decision.kind === 'refused') return refuseRoute(reply, 'bad-request', { detail: decision.detail });
    opts.coord.writeFace(decision.change, FACE_ACTOR, now());
    return answer(opts.coord);
  });
}
