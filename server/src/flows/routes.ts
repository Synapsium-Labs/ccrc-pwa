// The Flows doors (spec 2026-11-19 §8). Ring: L4, context Coordination (C5): the operator's doors, session-gated when
// the auth gate is armed, and no box token — a session never edits a flow. They decide nothing: each asks
// `doors.ts` (L1) and acts on the answer through the store's delegates.
//
// THE ACCOUNT GATE (Kit wave 15 PR A, `flows-doors-account-gate`). The four reads carry none: the server's session gate
// covers them while sign-in is armed, and they work dark, like Kit's reads. Every write asks the account gate
// (`accounts/gate.ts`, `cap: null`: no ccd verb) FIRST, before the store or the body is read, so each refuses `auth-off`
// while sign-in is dark and `unauthenticated` without a session. Publish takes the step-up: a published version is what a
// programme pins, and with the `flows-engine` row Live its prompts are sent; and it carries the draft it publishes, so the
// step-up binds the text the operator saw (D-9306). Setting the default flow takes it too
// (D-9305), since it decides the version every new programme pins; it asks the gate once with no step-up, then again with
// the step-up only when `decideDefault` answers that the body widens (it names a flow), as Kit's layer write does. Clearing the default, a new flow, a draft and a
// delete take none: a draft governs nothing, a cleared default only narrows, and a pinned flow cannot be deleted.
import type { FastifyInstance } from 'fastify';
import type { FlowAnswer, FlowProgrammeRow, FlowsListAnswer } from '../../../shared/flows.js';
import type { AccountGate } from '../accounts/gate.js';
import { refuseRoute } from '../refuse.js';
import type { CoordStore } from '../coord/store.js';
import { decideCreate, decideDefault, decideDraft, decidePublish, flowIdOf, problemsOf, type DoorRefusal } from './doors.js';
import { FLOW_TEMPLATES } from './templates.js';
import { flowBlockTitleOf, flowPositionOf } from './position.js';

export interface FlowsRouteOpts {
  /** The coordination store; undefined (a test, a script): `unavailable`. */
  coord: CoordStore | undefined;
  /** The account gate every write asks first (`server.ts`'s `accountGate`). */
  gate: AccountGate;
  now?: () => number;
}

export function registerFlowsRoutes(app: FastifyInstance, opts: FlowsRouteOpts): void {
  const now = opts.now ?? Date.now;
  const refuse = (reply: Parameters<typeof refuseRoute>[0], r: DoorRefusal) =>
    refuseRoute(reply, r.refusal, { detail: r.detail, ...(r.refusal === 'conflict' && r.problems ? { problems: r.problems } : {}) });

  app.get('/api/flows', async (_req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const list = opts.coord.listFlows();
    if (!list.ok) return refuseRoute(reply, 'unavailable', { detail: list.detail });
    const answer: FlowsListAnswer = { flows: list.value, templates: [...FLOW_TEMPLATES], defaultFlowId: opts.coord.readDefaultFlow() };
    return answer;
  });

  // Wave 2: the flow new programmes pin. Registered before the `:id` routes.
  app.put('/api/flows/default', async (req, reply) => {
    // First ask: who is calling, before a body or the store is read. The step-up waits for the body that names a flow.
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const d = decideDefault(req.body);
    if (!d.ok) return refuse(reply, d);
    if (d.widens && !opts.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    const done = opts.coord.setDefaultFlow(d.flowId);
    if (!done.ok) {
      return done.refused === 'not-found' ? refuseRoute(reply, 'not-found')
        : refuseRoute(reply, 'conflict', { detail: 'the flow has no published version' });
    }
    return { ok: true, defaultFlowId: d.flowId };
  });

  app.get('/api/flows/:id', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const read = opts.coord.readFlow(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    if (read.value === null) return refuseRoute(reply, 'not-found');
    const { draft, versions, ...flow } = read.value;
    const answer: FlowAnswer = { flow, draft, problems: problemsOf(draft), versions, isDefault: opts.coord.readDefaultFlow() === id };
    return answer;
  });

  // Wave 3a: the programmes that pin this flow, each with where it is, derived on this read (`position.ts`).
  app.get('/api/flows/:id/programmes', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const flow = opts.coord.readFlow(id);
    if (!flow.ok) return refuseRoute(reply, 'unavailable', { detail: flow.detail });
    if (flow.value === null) return refuseRoute(reply, 'not-found');
    const read = opts.coord.flowProgrammes(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    const docs = new Map<number, ReturnType<typeof opts.coord.readFlowVersion>>();
    const docOf = (version: number) => {
      if (!docs.has(version)) docs.set(version, opts.coord!.readFlowVersion(id, version));
      const v = docs.get(version)!;
      return v.ok && v.value !== null ? v.value.doc : null;
    };
    const programmes: FlowProgrammeRow[] = [];
    for (const p of read.value) {
      // Wave 3b: the newest outcome reported against THIS flow. A read that fails refuses the answer rather than reading as
      // "none reported". Kit wave 15 (B6): the entry the engine decided for it, and the step the outcome before it led to
      // (omitted when there is none).
      const last = opts.coord.lastFlowOutcome(p.slug, id);
      if (!last.ok) return refuseRoute(reply, 'unavailable', { detail: last.detail });
      const o = last.value;
      programmes.push({ slug: p.slug, title: p.title, version: p.version, position: flowPositionOf(docOf(p.version), p.facts),
        ...(o === null ? {} : { lastOutcome: { blockId: o.blockId, blockTitle: flowBlockTitleOf(docOf(o.version), o.blockId),
          outcome: o.outcome, nextBlock: o.nextBlock, wouldSend: o.wouldSend, at: o.at, entered: o.entry,
          ...(o.priorNextBlock === null ? {} : { prior: { nextBlock: o.priorNextBlock } }) } }) });
    }
    return { programmes };
  });

  app.get('/api/flows/:id/versions/:version', async (req, reply) => {
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const p = req.params as { id?: unknown; version?: unknown };
    const id = flowIdOf(p.id);
    const version = flowIdOf(p.version);
    if (id === null || version === null) return refuseRoute(reply, 'bad-request', { detail: 'id or version' });
    const read = opts.coord.readFlowVersion(id, version);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    if (read.value === null) return refuseRoute(reply, 'not-found');
    return read.value;
  });

  app.post('/api/flows', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const d = decideCreate(req.body);
    if (!d.ok) return refuse(reply, d);
    return { ok: true, id: opts.coord.createFlow(d.doc, d.source, now()) };
  });

  app.put('/api/flows/:id/draft', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const d = decideDraft(req.body);
    if (!d.ok) return refuse(reply, d);
    if (!opts.coord.saveFlowDraft(id, d.doc, now()).changed) return refuseRoute(reply, 'not-found');
    return { ok: true, problems: d.problems };
  });

  app.post('/api/flows/:id/publish', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const read = opts.coord.readFlow(id);
    if (!read.ok) return refuseRoute(reply, 'unavailable', { detail: read.detail });
    const d = decidePublish(read.value?.draft ?? null, req.body);
    if (!d.ok) return refuse(reply, d);
    // D-9306: the shown draft, published only while the stored draft is the same; otherwise `superseded`.
    const done = opts.coord.publishFlow(id, d.doc, now());
    if (!done.ok) {
      return done.reason === 'absent' ? refuseRoute(reply, 'not-found')
        : refuseRoute(reply, 'superseded', { detail: 'the draft changed since it was shown' });
    }
    return { ok: true, version: done.version };
  });

  app.delete('/api/flows/:id', async (req, reply) => {
    if (!opts.gate(req, reply, { cap: null, stepUp: false }).pass) return reply;
    if (opts.coord === undefined) return refuseRoute(reply, 'unavailable');
    const id = flowIdOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'id' });
    const done = opts.coord.deleteFlow(id);
    if ('refused' in done) return refuseRoute(reply, 'flow-pinned', { detail: `pinned by ${done.by} programme${done.by === 1 ? '' : 's'}` });
    if (!done.changed) return refuseRoute(reply, 'not-found');
    return { ok: true };
  });
}
