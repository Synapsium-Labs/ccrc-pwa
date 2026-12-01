// L4 delivery, context Coordination (C5): the reader's doors of comments on a document section (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5, §8, §10; plan SC1.4). In this wave one door:
//
//   GET /api/doc-comments/destination?project&section&path&branch
//       the programme and the coordinator a comment on this document would reach, or why there is none, asked before the
//       composer opens. It stores nothing and sends nothing.
//
// UNDER THE SIGN-IN COOKIE (spec §8). The door asks the account gate with `{ cap: null }` and no step-up, so it refuses
// `auth-off` while sign-in is dark and `unauthenticated` without a session, before reading anything. It consults no box token.
// Its answer is in `MASKED_GET_ROUTES` (`server.ts`).
//
// FIGURE 1's ORDER, up to the coordinator: the gate; the path check (`parseDestinationQuery`), before any read; the
// project's default branch from the server's own read of the Docs index (`defaultBranchOf`), unmeasured answering
// `owner-unmeasured`; the owner (`ownerOf` over the store's `ownerFactsOf`); then one registry reading of the bound session
// (`recipientOf`). No recipient is taken from the query: the query has no such key, and a key it does not know is refused.
//
// DECIDE IN L1, ACT IN L4: every decision is `docCommentsPolicy.ts`'s; this file reads through its consumer-declared deps
// and sends the word through `refuseRoute`. No word of a document reaches a log line or a refusal body.
import type { FastifyInstance } from 'fastify';
import type { DocsIndexOk } from '../../../shared/docs.js';
import type { CoordinatorRegistryReading } from '../../../shared/programmeLifecycle.js';
import type { AccountGate } from '../accounts/gate.js';
import { refuseRoute } from '../refuse.js';
import {
  defaultBranchOf, ownerOf, parseDestinationQuery, recipientOf, type DocDestinationQuery, type DocOwnerFacts, type DocOwnerQuery,
} from './docCommentsPolicy.js';

/** What the reader's doors read, declared here by their consumer and bound in `server.ts#buildServer`. */
export interface DocCommentsReaderDeps {
  /** The account gate (`accounts/gate.ts#createAccountGate`). */
  gate: AccountGate;
  /** The node's Docs index, the server's own read (`docs/routes.ts#readIndex`); a read that failed is `{ ok: false }`. */
  docsIndex(): Promise<{ ok: true; answer: DocsIndexOk } | { ok: false }>;
  /** The owner facts of one document (`docCommentsStore.ts#ownerFactsOf` over the open store). */
  ownerFacts(q: DocOwnerQuery): DocOwnerFacts;
  /** One registry reading of a session (`programmeCoordinatorReading.ts#coordinatorReadingOf`). */
  coordinatorReading(session: string): Promise<CoordinatorRegistryReading>;
}

/** The destination read's 200 body. */
export interface DocCommentDestination { ok: true; programme: string; coordinator: string }

export function registerDocCommentsRoutes(app: FastifyInstance, deps: DocCommentsReaderDeps): void {
  app.get('/api/doc-comments/destination', { exposeHeadRoute: false }, async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const q = parseDestinationQuery(req.query as DocDestinationQuery);
    if (!q.ok) return refuseRoute(reply, q.why);
    const branch = defaultBranchOf(await deps.docsIndex(), q.project);
    if (!branch.ok) return refuseRoute(reply, 'owner-unmeasured');
    const owner = ownerOf(deps.ownerFacts({ project: q.project, section: q.section, path: q.path, branch: q.branch, defaultBranch: branch.name }));
    if (!owner.ok) return refuseRoute(reply, owner.why, owner.why === 'owner-ambiguous' ? { programmes: owner.programmes } : {});
    const session = owner.binding.session;
    const reading: CoordinatorRegistryReading = session === null ? { kind: 'absent' } : await deps.coordinatorReading(session);
    const to = recipientOf(owner, reading);
    if (!to.ok) return refuseRoute(reply, to.why);
    const body: DocCommentDestination = { ok: true, programme: owner.programme, coordinator: to.session };
    return reply.send(body);
  });
}
