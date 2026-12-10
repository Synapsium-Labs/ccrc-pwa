// L4 delivery, context Coordination (C5): the reader's doors of comments on a document section (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5, §6, §7, §8, §9, §10; plan SC1.4, SC2.3, SC3.4). Four
// doors:
//
//   GET  /api/doc-comments/destination?project&section&path&branch
//        the programme and the coordinator a comment on this document would reach, or why there is none, asked before the
//        composer opens. It stores nothing and sends nothing. (SC1)
//   POST /api/doc-comments {requestId, project, pin, section, expect, text}
//        the send: in Figure 1's order, it stores one row and queues one record-only notice in one transaction, or answers
//        the first receipt again, or refuses with nothing stored and nothing sent. (SC2)
//   GET  /api/doc-comments[?project&section&path][&before&limit]
//        every comment of this console, newest first, with its state from its times, its words and answer (null once
//        erased), and `sentTo` beside the programme's current coordinator. (SC2)
//   POST /api/doc-comments/:id/renotify
//        Notify the coordinator now: one record-only notice to the CURRENT coordinator of a comment still Queued (after a
//        hand-over, the heir), replacing `sentTo`, `sentToUuid`, `mailId` and `notifiedAt`; a replay with no mail when that
//        session and uuid had it already; `not-queued` once Read or once its words were erased (D-9284), `not-found` for an
//        unknown id; the destination read's
//        recipient words otherwise, decided by the same `ownerOf` and `recipientOf` over the comment's own programme. (SC3)
//
// UNDER THE SIGN-IN COOKIE (spec §8). Every door asks the account gate with `{ cap: null }` and no step-up, so it refuses
// `auth-off` while sign-in is dark and `unauthenticated` without a session, before reading anything. None consults the box
// token. The two reads are in `MASKED_GET_ROUTES` (`server.ts`).
//
// FIGURE 1's ORDER (the send): the gate; the path check (`parseSendBody`), before any read; the text rule (`admitNoteText`);
// the replay lookup, which reads no document; the pinned read (`DocsPinnedRead`); the line check (`headingAtLines`); the
// project's default branch from the server's own read of the Docs index; the owner, then one registry reading of the bound
// session (the destination read's own decision, `decide` below, so the preview and the send cannot disagree), with the run
// tie asked on the bare branch the pin names (`branchOfPin`); the preview (`expect`) compared; then the store's one
// transaction, which re-runs the lookup, re-reads the ties and the binding, checks the counts, and writes the row and the notice.
//
// DECIDE IN L1, ACT IN L4: every decision is `docCommentsPolicy.ts`'s; this file reads through its consumer-declared deps
// and sends the word through `refuseRoute`. It never holds the store's handle: `accept`, `replayOf` and `list` are the
// store file's functions, bound to the open store in `server.ts#buildServer`. No word of a comment, a label or a path reaches a log line or a refusal
// body: a log line names the door and the refusal word only.
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  DOC_COMMENT_TEXT_MAX, branchOfPin, headingAtLines, type DocCommentList, type DocCommentListRow, type DocCommentNotifyReceipt,
} from '../../../shared/docComments.js';
import type { DocsIndexOk } from '../../../shared/docs.js';
import { admitNoteText } from '../../../shared/plainNote.js';
import { isEnded, type CoordinatorRegistryReading } from '../../../shared/programmeLifecycle.js';
import type { AccountGate } from '../accounts/gate.js';
import { refuseRoute } from '../refuse.js';
import type { DocsPinnedRead } from './docCommentsPorts.js';
import {
  defaultBranchOf, docCommentStateOf, ownerOf, parseCommentId, parseDestinationQuery, parseListQuery, parseSendBody,
  queuedVerdict, recipientOf, receiptOf, replayVerdict, type DocCommentKeyAsk, type DocCommentKeyRow, type DocCommentListQuery,
  type DocCommentNotifyFacts, type DocDestinationQuery, type DocOwner, type DocOwnerFacts, type DocOwnerQuery, type DocRecipient,
} from './docCommentsPolicy.js';
import {
  textDigestOf, type DocCommentAccept, type DocCommentAcceptAnswer, type DocCommentListSql, type DocCommentNotifyAsk,
  type DocCommentNotifyOutcome,
} from './docCommentsStore.js';

/** What the reader's doors read and write, declared here by their consumer and bound in `server.ts#buildServer`. */
export interface DocCommentsReaderDeps {
  /** The account gate (`accounts/gate.ts#createAccountGate`). */
  gate: AccountGate;
  /** The node's Docs index, the server's own read (`docs/routes.ts#readIndex`); a read that failed is `{ ok: false }`. */
  docsIndex(): Promise<{ ok: true; answer: DocsIndexOk } | { ok: false }>;
  /** The owner facts of one document (`docCommentsStore.ts#ownerFactsOf` over the open store). */
  ownerFacts(q: DocOwnerQuery): DocOwnerFacts;
  /** One registry reading of a session (`programmeCoordinatorReading.ts#coordinatorReadingOf`). */
  coordinatorReading(session: string): Promise<CoordinatorRegistryReading>;
  /** The committed whole read (`docs/routes.ts#pinnedReadOver`). Never throws. */
  pinnedRead: DocsPinnedRead;
  /** The stored comment a request id names (`docCommentsStore.ts#replayOf`); throws when the store cannot be read. */
  replayOf(requestId: string): DocCommentKeyRow | null;
  /** The accepting transaction (`docCommentsStore.ts#acceptComment`); throws, rolled back, when it could not commit. */
  accept(a: DocCommentAccept): DocCommentAcceptAnswer;
  /** The console's list (`docCommentsStore.ts#listOf`); throws when the store cannot be read. */
  list(q: DocCommentListQuery): DocCommentListSql[];
  /** Notify's read of one comment (`docCommentsStore.ts#notifyFactsOf`), or null; throws when the store cannot be read. */
  notifyFacts(id: number): DocCommentNotifyFacts | null;
  /** The owner facts of a comment's own programme (`docCommentsStore.ts#programmeFactsOf`). */
  programmeFacts(slug: string): DocOwnerFacts;
  /** Notify's transaction (`docCommentsStore.ts#notifyInTx`); throws, rolled back, when it could not commit. */
  renotify(n: DocCommentNotifyAsk): DocCommentNotifyOutcome;
  /** The wall clock, ms. */
  now(): number;
}

/** The destination read's 200 body. */
export interface DocCommentDestination { ok: true; programme: string; coordinator: string }

type Decided =
  | { ok: true; query: DocOwnerQuery; owner: Extract<DocOwner, { ok: true }>; to: Extract<DocRecipient, { ok: true }> }
  | { ok: false; send: (reply: FastifyReply) => FastifyReply };

/** The owner and the coordinator of one document, as the destination read and the send both ask it: the project's default
 *  branch from the Docs index the server read, the owner from the store's facts, then one registry reading of the bound
 *  session. Every refusal is sent as its word, the ambiguous one with the programmes it names. The owner query it asked is
 *  handed back, so the send's transaction re-reads the ties with the same default branch. */
async function decide(deps: DocCommentsReaderDeps, place: Omit<DocOwnerQuery, 'defaultBranch'>): Promise<Decided> {
  const branch = defaultBranchOf(await deps.docsIndex(), place.project);
  if (!branch.ok) return { ok: false, send: (r) => refuseRoute(r, 'owner-unmeasured') };
  const query: DocOwnerQuery = { ...place, defaultBranch: branch.name };
  const owner = ownerOf(deps.ownerFacts(query));
  if (!owner.ok) {
    return { ok: false, send: (r) => refuseRoute(r, owner.why, owner.why === 'owner-ambiguous' ? { programmes: owner.programmes } : {}) };
  }
  const session = owner.binding.session;
  const reading: CoordinatorRegistryReading = session === null ? { kind: 'absent' } : await deps.coordinatorReading(session);
  const to = recipientOf(owner, reading);
  if (!to.ok) return { ok: false, send: (r) => refuseRoute(r, to.why) };
  return { ok: true, query, owner, to };
}

/** One stored row of the list, as the console reads it: its state from its times, and whether its programme has ended. */
function listRowOf(r: DocCommentListSql): DocCommentListRow {
  return {
    id: r.id, project: r.project,
    pin: { kind: 'committed', commit: r.pinCommit, servedRef: r.pinRef, section: r.section as DocCommentListRow['pin']['section'], path: r.path },
    line: r.line, lineEnd: r.lineEnd, level: r.level, label: r.label, programme: r.program,
    state: docCommentStateOf(r), at: r.at, readAt: r.readAt, answeredAt: r.answeredAt, erasedAt: r.erasedAt,
    text: r.text, answer: r.answer, sentTo: r.sentTo, coordinator: r.coordinator,
    programmeEnded: r.programmeState !== null && isEnded(r.programmeState),
  };
}

export function registerDocCommentsRoutes(app: FastifyInstance, deps: DocCommentsReaderDeps): void {
  app.get('/api/doc-comments/destination', { exposeHeadRoute: false }, async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const q = parseDestinationQuery(req.query as DocDestinationQuery);
    if (!q.ok) return refuseRoute(reply, q.why);
    const d = await decide(deps, { project: q.project, section: q.section, path: q.path, branch: q.branch });
    if (!d.ok) return d.send(reply);
    const body: DocCommentDestination = { ok: true, programme: d.owner.programme, coordinator: d.to.session };
    return reply.send(body);
  });

  app.post('/api/doc-comments', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null });
    if (!g.pass) return reply;
    const parsed = parseSendBody(req.body);
    if (!parsed.ok) return refuseRoute(reply, parsed.why);
    const ask = parsed.ask;
    const admitted = admitNoteText(ask.text, DOC_COMMENT_TEXT_MAX);
    if (!admitted.ok) return refuseRoute(reply, admitted.why);
    const key: DocCommentKeyAsk = {
      project: ask.project, pin: ask.pin, section: ask.section, actor: String(g.actor), textDigest: textDigestOf(admitted.text),
    };
    let prior: DocCommentKeyRow | null;
    try {
      prior = deps.replayOf(ask.requestId);
    } catch {
      console.warn('ccrc-server: doc comments: the send could not read the store (unavailable)');
      return refuseRoute(reply, 'unavailable');
    }
    const verdict = replayVerdict(prior, key);
    if (verdict === 'replay') return reply.send(receiptOf(prior!, true));
    if (verdict === 'key-conflict') return refuseRoute(reply, 'key-conflict');
    const read = await deps.pinnedRead.read(ask.project, ask.pin, new AbortController().signal);
    if (!read.ok) return refuseRoute(reply, read.word);
    const heading = headingAtLines(read.text, ask.section);
    if (!heading.ok) return refuseRoute(reply, 'section-not-found');
    const d = await decide(deps, { project: ask.project, section: ask.pin.section, path: ask.pin.path, branch: branchOfPin(ask.pin) });
    if (!d.ok) return d.send(reply);
    if (d.owner.programme !== ask.expect.programme || d.to.session !== ask.expect.coordinator) return refuseRoute(reply, 'owner-changed');
    let out: DocCommentAcceptAnswer;
    try {
      out = deps.accept({
        requestId: ask.requestId, key, actor: key.actor, pin: read.committed, section: ask.section,
        label: heading.label, text: admitted.text, query: d.query,
        owner: { programme: d.owner.programme, binding: d.owner.binding }, recipient: { session: d.to.session, uuid: d.to.uuid },
        now: deps.now(),
      });
    } catch {
      console.warn('ccrc-server: doc comments: the send could not be stored (unavailable)');
      return refuseRoute(reply, 'unavailable');
    }
    if (out.kind === 'refused') return refuseRoute(reply, out.why);
    return reply.send(out.receipt);
  });

  app.get('/api/doc-comments', { exposeHeadRoute: false }, async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const q = parseListQuery(req.query as DocDestinationQuery);
    if (!q.ok) return refuseRoute(reply, q.why);
    let rows: DocCommentListSql[];
    try {
      rows = deps.list(q.q);
    } catch {
      console.warn('ccrc-server: doc comments: the list could not read the store (unavailable)');
      return refuseRoute(reply, 'unavailable');
    }
    const body: DocCommentList = { ok: true, comments: rows.slice(0, q.q.limit).map(listRowOf), more: rows.length > q.q.limit };
    return reply.send(body);
  });

  app.post('/api/doc-comments/:id/renotify', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const id = parseCommentId((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'a comment id' });
    let row: DocCommentNotifyFacts | null;
    try {
      row = deps.notifyFacts(id);
    } catch {
      console.warn('ccrc-server: doc comments: Notify could not read the store (unavailable)');
      return refuseRoute(reply, 'unavailable');
    }
    const queued = queuedVerdict(row);
    if (queued !== 'queued') return refuseRoute(reply, queued);
    const owner = ownerOf(deps.programmeFacts(row!.program));
    if (!owner.ok) return refuseRoute(reply, owner.why);
    const session = owner.binding.session;
    const reading: CoordinatorRegistryReading = session === null ? { kind: 'absent' } : await deps.coordinatorReading(session);
    const to = recipientOf(owner, reading);
    if (!to.ok) return refuseRoute(reply, to.why);
    let out: DocCommentNotifyOutcome;
    try {
      out = deps.renotify({ id, programme: owner.programme, binding: owner.binding, recipient: { session: to.session, uuid: to.uuid }, now: deps.now() });
    } catch {
      console.warn('ccrc-server: doc comments: Notify could not be stored (unavailable)');
      return refuseRoute(reply, 'unavailable');
    }
    if (out.kind === 'refused') return refuseRoute(reply, out.why);
    const body: DocCommentNotifyReceipt = { ok: true, id, sentTo: out.sentTo, notifiedAt: out.notifiedAt, replay: out.kind === 'replay' };
    return reply.send(body);
  });
}
