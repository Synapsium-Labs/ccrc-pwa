// The next-step tap: the operator's own prompt to the coordinator that owns a request (Overlord spec §3.8, §5.4, H18; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 3, HQ4 to HQ7). Ring L4, context C5
// (Coordination): a body branch of the console's prompt route, `POST /api/sessions/:id/prompt` with `{ nextStep }`.
//
// IT DECIDES NO REFUSAL OF THE SET. `./nextStep.ts#tapTargetOf` (L1) answers whether a tap can be addressed and every
// refusal of that set; `shared/nextSteps.ts#nextStepPrompt` (L0) composes the one fixed text; `inject/promptSession.ts#promptSession` is the
// prompt route's own tail (the known id, `renewing`, the draft rule, the send, the refusal log line and W1a's
// `operator-at-programme` mark). This file reads, calls them in order, stamps the news line and answers.
//
// THE OWNER AT THE TAP (HQ5). The tap goes to the request's owning programme's coordinator as it stands now, whatever the
// path's `:id` says, and the decider is not re-run: the operator chose the step. A run that does not carry the request is
// refused `bad-request` by this file's own word, before anything is sent, as HQ4 puts that check in the route's branch.
// Which of its two sentences it carries (a run the request never had, or a run that carries it for its earlier owner) is
// chosen here too (review 4342, H). Only the detail text varies: the word, its status and the fact that nothing is sent are
// the same either way, so no outcome is decided in this delivery code.
//
// SEND FIRST, STAMP SECOND (HQ6). The news line says what happened, so it is stamped only after a sent prompt; a stamp that
// fails answers `newsStamped: false` and the prompt is never sent again. No `operator_messages` row, no inbox row.
//
// LOG LINES CARRY IDS AND WORDS ONLY.
import type { FastifyReply } from 'fastify';
import { NEXT_STEP_MAP, isNextStep, nextStepPrompt, type NextStep } from '../../../shared/nextSteps.js';
import type { PromptSessionAnswer } from '../inject/promptSession.js';
import { refuseRoute } from '../refuse.js';
import { tapTargetOf } from './nextStep.js';
import { requestById, stampRequestNewsInTx, type RequestNewsStamp } from './overlordRequestStore.js';
import type { CoordStore } from './store.js';
import { tx } from './tx.js';

/** The reads and acts the tap asks for. The store reads throw on an unreadable database: the tap answers `unmeasured`. */
export interface NextStepTapPorts {
  /** The request's stored state word and owner (a programme slug, or null), or `absent`. */
  readonly request: (id: number) => { readonly state: string; readonly owner: string | null } | 'absent';
  /** The runs of `programme` that carry `requestId`, each with its session (`CoordStore#runsForRequest`). */
  readonly runsForRequest: (requestId: number, programme: string) => readonly { readonly id: number; readonly sessionId: string | null }[];
  /** The programme a run belongs to, or `absent` when no run has that id (`CoordStore#run`). An object, so a programme
   *  whose slug is the word `absent` is still a programme (review 4342, G). */
  readonly runProgramme: (runId: number) => { readonly programme: string } | 'absent';
  /** The programme's coordinator session, or null when it has none (`CoordStore#programmeCoordinator`). */
  readonly coordinatorOf: (programme: string) => string | null;
  /** The pull-request number the watcher reads for a session now, or null with no reading or no number. */
  readonly prNumberOf: (sessionId: string) => number | null;
  /** `promptSession` on the resolved coordinator: the fixed text, the draft refused, no attachments. */
  readonly send: (sessionId: string, text: string) => Promise<PromptSessionAnswer>;
  /** `stampRequestNewsInTx` inside its own coordination transaction. */
  readonly stampNews: (requestId: number, line: string, at: number) => RequestNewsStamp;
  readonly now: () => number;
  readonly warn: (line: string) => void;
}

/** The tap's body: `{ nextStep: { requestId, runId, step } }` and no `text`. */
export interface NextStepTapBody { readonly requestId: number; readonly runId: number; readonly step: NextStep }

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

/** The body's one reader: a tap, or null for anything else (a `text` beside it, an unknown step, a non-integer id). */
export function nextStepTapBodyOf(body: unknown): NextStepTapBody | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (Object.hasOwn(b, 'text')) return null;
  const t = b.nextStep;
  if (typeof t !== 'object' || t === null || Array.isArray(t)) return null;
  const { requestId, runId, step } = t as Record<string, unknown>;
  return isId(requestId) && isId(runId) && isNextStep(step) ? { requestId, runId, step } : null;
}

const UNREAD = 'the request record could not be read';

/** The tap, from the body to the reply. */
export async function tapNextStep(ports: NextStepTapPorts, body: unknown, reply: FastifyReply): Promise<FastifyReply> {
  const tap = nextStepTapBodyOf(body);
  if (tap === null) return refuseRoute(reply, 'bad-request', { detail: 'a tap is { nextStep: { requestId, runId, step } } and no text' });
  let request: ReturnType<NextStepTapPorts['request']>;
  let coordinator: { readonly sessionId: string } | { readonly unresolved: string } = { unresolved: 'not asked' };
  try {
    request = ports.request(tap.requestId);
    if (request !== 'absent' && request.owner !== null) {
      const c = ports.coordinatorOf(request.owner);
      coordinator = c === null ? { unresolved: 'the programme has no coordinator' } : { sessionId: c };
    }
  } catch {
    return refuseRoute(reply, 'unmeasured', { detail: UNREAD });
  }
  const target = tapTargetOf(request, coordinator);
  if (!target.ok) return refuseRoute(reply, target.error, target.detail === undefined ? {} : { detail: target.detail });
  let run: { readonly id: number; readonly sessionId: string | null } | undefined;
  try {
    run = ports.runsForRequest(tap.requestId, (request as { readonly owner: string }).owner).find((r) => r.id === tap.runId);
  } catch {
    return refuseRoute(reply, 'unmeasured', { detail: 'the runs of the request could not be read' });
  }
  if (run === undefined) {
    // A run that carries the request for the programme that owned it before (review 4322, F3): the tap was built from an
    // earlier read, so the detail says to read again, apart from a body that names a run the request never had.
    let earlier: boolean;
    try {
      const of = ports.runProgramme(tap.runId);
      earlier = of !== 'absent' && ports.runsForRequest(tap.requestId, of.programme).some((r) => r.id === tap.runId);
    } catch {
      return refuseRoute(reply, 'unmeasured', { detail: 'the runs of the request could not be read' });
    }
    return refuseRoute(reply, 'bad-request', { detail: earlier
      ? `run ${tap.runId} carries request ${tap.requestId} for the programme that owned it before; read the request again`
      : `run ${tap.runId} does not carry request ${tap.requestId}` });
  }
  const pr = run.sessionId === null ? null : ports.prNumberOf(run.sessionId);
  const res = await ports.send(target.sessionId, nextStepPrompt(tap.step, { requestId: tap.requestId, runId: tap.runId, pr }));
  if (!res.ok && res.error === 'unknown-session') return reply.code(404).send(res);
  if (!res.ok && res.error === 'renewing') return refuseRoute(reply, 'renewing');
  if (!res.ok) return reply.code(409).send(res);
  let stamp: RequestNewsStamp | 'failed';
  try { stamp = ports.stampNews(tap.requestId, NEXT_STEP_MAP[tap.step].news, ports.now()); } catch { stamp = 'failed'; }
  if (stamp !== 'stamped') ports.warn(`ccrc-server: next-step tap: request ${tap.requestId} run ${tap.runId}: news ${stamp}`);
  return reply.send({ ok: true, sentTo: target.sessionId, step: tap.step, newsStamped: stamp === 'stamped' });
}

/** The ports over the coordination store, for `server.ts`'s prompt route. With no store every read throws, so the tap
 *  answers `unmeasured`. */
export function nextStepTapPorts(
  coord: CoordStore | undefined,
  rest: Pick<NextStepTapPorts, 'prNumberOf' | 'send' | 'now' | 'warn'>,
): NextStepTapPorts {
  const store = (): CoordStore => { if (coord === undefined) throw new Error('no coordination store'); return coord; };
  return {
    ...rest,
    request: (id) => requestById(store().db, id),
    runsForRequest: (requestId, programme) => store().runsForRequest(requestId, programme),
    runProgramme: (runId) => {
      const r = store().run(runId);
      if (!r.ok) throw new Error(r.detail);
      return r.run === null ? 'absent' : { programme: r.run.program };
    },
    coordinatorOf: (programme) => store().programmeCoordinator(programme),
    stampNews: (requestId, line, at) => { const db = store().db; return tx(db, () => stampRequestNewsInTx(db, requestId, line, at)); },
  };
}
