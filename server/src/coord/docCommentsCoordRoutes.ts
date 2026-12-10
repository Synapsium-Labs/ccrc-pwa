// L4 delivery, context Coordination (C5): the coordinator's doors of comments on a document section (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §7, §9, §10; plan SC3.1 to SC3.3). Three box-token lanes,
// a lane source of its own for the censuses, registered from `server.ts#buildServer`:
//
//   GET  /api/programmes/:slug/doc-comments?byId&byUuid
//        the programme's comments not answered and not erased: ids, documents, pins, lines, states and times. No words and
//        no label.
//   POST /api/doc-comments/:id/read {byId, byUuid}
//        the record and its fenced envelope (`envelope.ts#renderDocCommentEnvelope`, D-9235), stamping Read on the first call.
//        Read is a POST because it records that the leading coordinator received the words (D-9234, a read door that records
//        Read). An erased comment returns its record and
//        an envelope that says it was erased, with no words, and stamps nothing (D-9284: it carries no words to receive).
//   POST /api/doc-comments/:id/answer {byId, byUuid, text}
//        one answer, after the text rule; Read stamped if unset. Its outcomes: a first answer is stored; the same answer
//        replays; another is `already-answered`; an erased comment that was never answered is `gone` (D-9284), its words being
//        unreadable; an answered comment whose words were erased replays any answer. After a first answer commits, one
//        operator notice in mode `push` holding the id and the programme only (Figure 2's push); a replay and a refusal write
//        nothing and raise nothing, so no dedupe key is needed.
//
// THE ORDER (spec §7): the box token, before any await; the id or the slug and the caller's pair, and the answer's text rule,
// before any read; attribution against the registry (`attributionVerdict`, the lanes' one sender check); then, with no await
// between them, the comment's read, `CoordStore#claimsProgramme` on its programme at this moment, and the write. A missing
// comment, another programme's, and one of a programme the caller no longer leads (a hand-over, an end, which releases the
// binding) all answer `comment-not-yours` with ONE detail, as does a list of a slug the caller does not lead. A store that
// cannot be read answers `unavailable`, never `comment-not-yours`.
//
// The doors consult no account gate, so they work while sign-in is dark; they sit in `auth/gate.ts`'s EXEMPT table. They reach
// `coord.db` only through the store file's functions, bound in `server.ts`: this file holds no handle. DECIDE IN L1: the id,
// the caller, the answer rule and what the coordinator is shown are `docCommentsPolicy.ts`'s. No word of a comment, a label, a
// path or an answer reaches a log line, a refusal body or the notice.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  DOC_COMMENT_TEXT_MAX, docCommentAnsweredNotice, type DocCommentAnswerReceipt, type DocCommentCoordList, type DocCommentCoordRow,
  type DocCommentRead,
} from '../../../shared/docComments.js';
import { admitNoteText } from '../../../shared/plainNote.js';
import type { NoticeSink } from '../notice.js';
import { refuseRoute } from '../refuse.js';
import {
  DOC_COMMENT_GONE_DETAIL, DOC_COMMENT_NOT_YOURS_DETAIL, docCommentStateOf, parseCommentId, parseCoordCaller, parseProgrammeSlug, recordOf,
  type DocCommentCoordFacts,
} from './docCommentsPolicy.js';
import type { DocCommentAnswerAsk, DocCommentAnswerOutcome } from './docCommentsStore.js';
import { renderDocCommentEnvelope } from './envelope.js';
import type { AttributionRead } from './openRun.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';

/** What the coordinator's doors read and write, declared here by their consumer and bound in `server.ts#buildServer`. */
export interface DocCommentsCoordDeps {
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  mailToken(): string | BoxTokenHolder | null;
  /** The lanes' sender check (`coord/attribution.ts#attributionVerdict`, field `byUuid`). */
  attribute(id: string, uuid: string): Promise<AttributionRead>;
  /** `CoordStore#claimsProgramme`: does this session lead the programme now? Throws when the store cannot be read. */
  claimsProgramme(session: string, programme: string, uuid: string): boolean;
  /** A programme's open comments (`docCommentsStore.ts#coordListOf`); throws when the store cannot be read. */
  list(programme: string): DocCommentCoordRow[];
  /** One comment (`docCommentsStore.ts#coordCommentOf`), or null; throws when the store cannot be read. */
  comment(id: number): DocCommentCoordFacts | null;
  /** Read, stamped once (`docCommentsStore.ts#markReadInTx`); throws, rolled back, when it could not commit. */
  markRead(id: number, by: string, now: number): DocCommentCoordFacts;
  /** The answer's transaction (`docCommentsStore.ts#answerInTx`); throws, rolled back, when it could not commit. */
  answer(a: DocCommentAnswerAsk): DocCommentAnswerOutcome;
  /** The notice funnel (`notice.ts#notify` bound in `server.ts`). */
  notice: NoticeSink;
  /** The wall clock, ms. */
  now(): number;
}

/** Each box-token verdict's detail (the Overlord lanes' words). */
const TOKEN_DETAIL = {
  legacy: `no box token presented: this lane takes the box token (${MAIL_TOKEN_HEADER}) and nothing else`,
  bad: 'wrong box token',
  unconfigured: 'no box token is configured on this server: this lane fails shut, it does not fail open',
} as const;

export function registerDocCommentsCoordRoutes(app: FastifyInstance, deps: DocCommentsCoordDeps): void {
  /** The box token, first and before any await: 401 `unauthenticated` on anything but a match. Named as `coord/routes.ts` names
   *  its own, so the box-token census (`routeRegistrations.ts#GATE_PATTERNS`) sees each handler's check. */
  const requireMailToken = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const v = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'doc comments');
    if (v === 'ok') return true;
    refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[v] });
    return false;
  };
  const notYours = (reply: FastifyReply) => refuseRoute(reply, 'comment-not-yours', { detail: DOC_COMMENT_NOT_YOURS_DETAIL });
  const unavailable = (reply: FastifyReply, door: string) => {
    console.warn(`ccrc-server: doc comments: the ${door} door could not read or write the store (unavailable)`);
    return refuseRoute(reply, 'unavailable');
  };
  /** Attribution: true when the registry knows the pair; else the verdict's own word is sent. */
  const attributed = async (reply: FastifyReply, who: { byId: string; byUuid: string }): Promise<boolean> => {
    const v = await deps.attribute(who.byId, who.byUuid);
    if (!v.ok) refuseRoute(reply, v.error, { detail: v.detail });
    return v.ok;
  };

  app.get('/api/programmes/:slug/doc-comments', { exposeHeadRoute: false }, async (req, reply) => {
    if (!requireMailToken(req, reply)) return reply;
    const slug = parseProgrammeSlug((req.params as { slug: unknown }).slug);
    const who = parseCoordCaller(req.query);
    if (slug === null || who === null) return refuseRoute(reply, 'bad-request', { detail: 'a programme slug, byId and byUuid' });
    if (!(await attributed(reply, who))) return reply;
    let comments: DocCommentCoordRow[];
    try {
      if (!deps.claimsProgramme(who.byId, slug, who.byUuid)) return notYours(reply);
      comments = deps.list(slug);
    } catch {
      return unavailable(reply, 'list');
    }
    const body: DocCommentCoordList = { ok: true, programme: slug, comments };
    return reply.send(body);
  });

  app.post('/api/doc-comments/:id/read', async (req, reply) => {
    if (!requireMailToken(req, reply)) return reply;
    const id = parseCommentId((req.params as { id: string }).id);
    const who = parseCoordCaller(req.body);
    if (id === null || who === null) return refuseRoute(reply, 'bad-request', { detail: 'a comment id, byId and byUuid' });
    if (!(await attributed(reply, who))) return reply;
    let f: DocCommentCoordFacts;
    try {
      const before = deps.comment(id);
      if (before === null || !deps.claimsProgramme(who.byId, before.program, who.byUuid)) return notYours(reply);
      f = deps.markRead(id, who.byId, deps.now());
    } catch {
      return unavailable(reply, 'read');
    }
    const envelope = renderDocCommentEnvelope({
      id: f.id, programme: f.program, project: f.project, commit: f.pin.commit, line: f.line, lineEnd: f.lineEnd, level: f.level,
      signIn: f.signIn, state: docCommentStateOf(f), answeredAt: f.answeredAt, erasedAt: f.erasedAt, section: f.pin.section,
      servedRef: f.pin.servedRef, path: f.pin.path, label: f.label, text: f.erasedAt === null ? f.text : null,
    });
    const body: DocCommentRead = { ok: true, comment: recordOf(f), envelope };
    return reply.send(body);
  });

  app.post('/api/doc-comments/:id/answer', async (req, reply) => {
    if (!requireMailToken(req, reply)) return reply;
    const id = parseCommentId((req.params as { id: string }).id);
    const who = parseCoordCaller(req.body);
    const raw = (req.body as { text?: unknown } | null)?.text;
    if (id === null || who === null || typeof raw !== 'string') {
      return refuseRoute(reply, 'bad-request', { detail: 'a comment id, byId, byUuid and the answer' });
    }
    const admitted = admitNoteText(raw, DOC_COMMENT_TEXT_MAX);
    if (!admitted.ok) return refuseRoute(reply, admitted.why);
    if (!(await attributed(reply, who))) return reply;
    let out: DocCommentAnswerOutcome;
    try {
      const before = deps.comment(id);
      if (before === null || !deps.claimsProgramme(who.byId, before.program, who.byUuid)) return notYours(reply);
      out = deps.answer({ id, by: who.byId, text: admitted.text, now: deps.now() });
    } catch {
      return unavailable(reply, 'answer');
    }
    if (out.kind === 'already-answered') return refuseRoute(reply, 'already-answered');
    if (out.kind === 'gone') return refuseRoute(reply, 'gone', { detail: DOC_COMMENT_GONE_DETAIL });
    if (out.kind === 'answered') {
      const n = docCommentAnsweredNotice(id, out.programme);
      deps.notice({ kind: 'coord', sessionId: '', runId: null, title: n.title, body: n.body }, 'push',
        { degraded: `doc comment ${id} answered, feed archive degraded` });
    }
    const body: DocCommentAnswerReceipt = { ok: true, id, programme: out.programme, answeredAt: out.answeredAt, replay: out.kind === 'replay' };
    return reply.send(body);
  });
}
