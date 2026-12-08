// L3 adapter, context Coordination (C5): comments on a document section's `coord.db` SQL (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §5, §6, §9; plans SC1.3, SC2.1, SC2.3, SC2.5): the owner
// facts (SC1), and the `doc_comments` table, whose ONE writer this file is (SC2; D-9225, the record as a store legitimately
// different from the existing owners: mail bodies may not hold the words, items run the other way, and the Overlord's stores
// are typed for its own moves, spec §13). Every function takes the store's `DatabaseSync` by argument and is synchronous, as
// `coordCallsStore.ts` is; no route and no lane holds the handle: the composition root binds these functions to the open store,
// the watcher reaches the erase through the store's own method (`CoordStore.eraseDocComments`, over `eraseDueInTx`) and binds none
// of them, and every transaction over the table is a function here.
//
// Nothing is stored for ownership (spec §5): both ties are read at the moment of asking.
//   * THE RUN TIE: open runs (state outside `TERMINAL_RUN_STATES`) whose `project` and `branch` equal the document's
//     project and the asked branch, byte for byte, and that were NOT bound in place. `runs.inPlace` is 1 for an in-place run
//     and NULL for every other, never 0, so the filter is `inPlace IS NOT 1` (D-9220: a branch a coordinator named takes no
//     part; only one the server's dispatch minted is evidence).
//   * THE SPEC TIE: programmes whose `specPath` equals the asked repository path and whose `homeProject` equals the project,
//     byte for byte (SQLite's default BINARY collation), with no normalisation.
// Which ties are asked is `docCommentsPolicy.ts#tiesOf`'s decision (L1), never this file's.
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import {
  docCommentNoticeBody, docCommentSubject, type DocCommentCoordRow, type DocCommentReceipt, type DocCommittedPin, type DocSectionLines,
} from '../../../shared/docComments.js';
import type { DocSectionSlug } from '../../../shared/docs.js';
import type { CoordinatorBinding } from '../../../shared/programmeLifecycle.js';
import type { DocCommentsErasePass } from './docCommentsPorts.js';
import type { WatcherCoordPort } from './ports.js';
import { runFactsOf } from './programmeLifecycleStore.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { tx } from './tx.js';
import {
  answerVerdict, coordRowOf, countsVerdict, eraseDue, ownerChanged, ownerOf, readStampDue, receiptOf, renotifyVerdict, replayVerdict,
  tiesOf,
  type DocCommentCoordFacts, type DocCommentCounts, type DocCommentKeyAsk, type DocCommentKeyRow, type DocCommentListQuery,
  type DocCommentNotifyFacts, type DocOwnerCandidate, type DocOwnerFacts, type DocOwnerQuery,
} from './docCommentsPolicy.js';

const TERMINAL_SQL = `(${TERMINAL_RUN_STATES.map((s) => `'${s}'`).join(', ')})`;

interface ProgrammeRow { slug: string; state: string; placeholder: string | null; coordinator: string | null; coordinatorUuid: string | null }

/** The owner facts of one document: the programmes each asked tie names and each named programme's state, placeholder,
 *  run facts and binding. A read that throws (a closed or damaged store) answers `{ ok: false }`, never empty ties. */
export function ownerFactsOf(db: DatabaseSync, q: DocOwnerQuery): DocOwnerFacts {
  const ties = tiesOf(q);
  try {
    const runTie = ties.runBranch === null ? [] : (db.prepare(
      `SELECT DISTINCT program FROM runs WHERE project = ? AND branch = ? AND inPlace IS NOT 1 AND state NOT IN ${TERMINAL_SQL} ORDER BY program`,
    ).all(q.project, ties.runBranch) as { program: string }[]).map((r) => r.program);
    const specTie = ties.specPath === null ? [] : (db.prepare(
      'SELECT slug FROM programs WHERE specPath = ? AND homeProject = ? ORDER BY slug',
    ).all(ties.specPath, q.project) as { slug: string }[]).map((r) => r.slug);
    const programmes: DocOwnerCandidate[] = [...new Set([...runTie, ...specTie])].sort().map((slug) => {
      const c = candidateOf(db, slug);
      if (c === null) throw new Error(`doc comments: run names programme ${slug}, which has no row`);
      return c;
    });
    return { ok: true, runTie, specTie, programmes };
  } catch {
    return { ok: false };
  }
}

/** One programme's owner facts: its state, placeholder, run facts and binding, or null when it has no row. */
function candidateOf(db: DatabaseSync, slug: string): DocOwnerCandidate | null {
  const p = db.prepare('SELECT slug, state, placeholder, coordinator, coordinatorUuid FROM programs WHERE slug = ?')
    .get(slug) as ProgrammeRow | undefined;
  if (p === undefined) return null;
  return {
    slug: p.slug, state: p.state, placeholder: p.placeholder, runs: runFactsOf(db, p.slug),
    binding: { session: p.coordinator, uuid: p.coordinatorUuid },
  };
}

/** The owner facts of a comment's own programme, for Notify (spec §7): the programme the comment was fixed to at the send is
 *  its only candidate, so `ownerOf` (L1) answers its live words, and `recipientOf` its coordinator, exactly as at the send. A
 *  programme with no row is a candidate missing (`owner-unmeasured`); a read that throws is `{ ok: false }`. */
export function programmeFactsOf(db: DatabaseSync, slug: string): DocOwnerFacts {
  try {
    const c = candidateOf(db, slug);
    return { ok: true, runTie: [], specTie: [slug], programmes: c === null ? [] : [c] };
  } catch {
    return { ok: false };
  }
}

// ===== SC2: `doc_comments`, its one writer (spec §6; plan SC2.1, SC2.3) =====
//
// `doc_comments` (schema.ts, the entry that names this file) holds one row per accepted comment, whose states are times. This
// file is its ONE writer (`server/test/single-definition/doc-comments.test.ts`), and every transaction over it is a function
// here: the doors and the erase lane call these through their consumer-declared deps, never a handle of their own. Every
// statement names its columns; none is `SELECT *`.

/** The sha256 of a text after the text rule, as stored (`textDigest`, `answerDigest`). Unkeyed: the erase drops both (§9). */
export function textDigestOf(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const KEY_COLUMNS = 'id, project, section, path, pinCommit, pinRef, line, lineEnd, level, textDigest, actor, program, sentTo, at, erasedAt';

interface KeyRowSql {
  id: number; project: string; section: string; path: string; pinCommit: string; pinRef: string; line: number; lineEnd: number;
  level: number; textDigest: string | null; actor: string; program: string; sentTo: string; at: number; erasedAt: number | null;
}

const keyRowOf = (r: KeyRowSql): DocCommentKeyRow => ({
  id: r.id, project: r.project,
  pin: { kind: 'committed', commit: r.pinCommit, servedRef: r.pinRef, section: r.section as DocSectionSlug, path: r.path },
  line: r.line, lineEnd: r.lineEnd, level: r.level, textDigest: r.textDigest, actor: r.actor, program: r.program,
  sentTo: r.sentTo, at: r.at, erasedAt: r.erasedAt,
});

/** The stored comment a `requestId` names, for the replay (spec §6), or null. A store that cannot be read throws: the door
 *  answers `unavailable`, never a new comment. */
export function replayOf(db: DatabaseSync, requestId: string): DocCommentKeyRow | null {
  const r = db.prepare(`SELECT ${KEY_COLUMNS} FROM doc_comments WHERE requestId = ?`).get(requestId) as KeyRowSql | undefined;
  return r === undefined ? null : keyRowOf(r);
}

/** Spec §9's two counts at `now`: the programme's comments not yet answered (Read ones included; an erased one has left the
 *  count), and the comments accepted on this console in the hour before `now`. */
export function countsOf(db: DatabaseSync, program: string, now: number): DocCommentCounts {
  const open = db.prepare('SELECT COUNT(*) AS n FROM doc_comments WHERE program = ? AND answeredAt IS NULL AND erasedAt IS NULL')
    .get(program) as { n: number };
  const hour = db.prepare('SELECT COUNT(*) AS n FROM doc_comments WHERE at > ?').get(now - 3_600_000) as { n: number };
  return { open: open.n, lastHour: hour.n };
}

/** What the door hands the accepting transaction: the request (for the replay's re-run), the comment to store, and what the
 *  slow reads decided (the owner query, the owner and its binding, and the recipient the registry measured). */
export interface DocCommentAccept {
  readonly requestId: string;
  readonly key: DocCommentKeyAsk;
  readonly actor: string;
  readonly pin: DocCommittedPin;
  readonly section: DocSectionLines;
  readonly label: string;
  readonly text: string;
  readonly query: DocOwnerQuery;
  readonly owner: { readonly programme: string; readonly binding: CoordinatorBinding };
  readonly recipient: { readonly session: string; readonly uuid: string };
  readonly now: number;
}

export type DocCommentAcceptAnswer =
  | { readonly kind: 'accepted' | 'replay'; readonly receipt: DocCommentReceipt }
  | { readonly kind: 'refused'; readonly why: 'key-conflict' | 'owner-changed' | 'too-many' };

/**
 * Spec §6's transaction, in one synchronous `tx()`: re-run the replay lookup; re-read the ties and the binding (an owner or a
 * binding that moved since the slow reads is `owner-changed`); check the counts; insert the row; queue the one record-only
 * notice through `insertSystemMailTx`, which joins the transaction; stamp the notice's id on the row. A throw anywhere rolls
 * the whole of it back and reaches the caller, which answers `unavailable`. The notice names the id and the programme only.
 */
export function acceptComment(db: DatabaseSync, mail: WatcherCoordPort, a: DocCommentAccept): DocCommentAcceptAnswer {
  return tx(db, (): DocCommentAcceptAnswer => {
    const prior = replayOf(db, a.requestId);
    const verdict = replayVerdict(prior, a.key);
    if (verdict === 'replay') return { kind: 'replay', receipt: receiptOf(prior!, true) };
    if (verdict === 'key-conflict') return { kind: 'refused', why: 'key-conflict' };
    const facts = ownerFactsOf(db, a.query);
    if (!facts.ok) throw new Error('doc comments: the owner facts could not be read inside the transaction');
    if (ownerChanged(a.owner, ownerOf(facts))) return { kind: 'refused', why: 'owner-changed' };
    const counts = countsVerdict(countsOf(db, a.owner.programme, a.now));
    if (!counts.ok) return { kind: 'refused', why: counts.why };
    const id = Number(db.prepare(
      `INSERT INTO doc_comments (requestId, actor, project, section, path, pinCommit, pinRef, line, lineEnd, level, label,
         text, textDigest, program, sentTo, sentToUuid, notifiedAt, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(a.requestId, a.actor, a.key.project, a.pin.section, a.pin.path, a.pin.commit, a.pin.servedRef,
      a.section.line, a.section.lineEnd, a.section.level, a.label, a.text, a.key.textDigest, a.owner.programme,
      a.recipient.session, a.recipient.uuid, a.now, a.now).lastInsertRowid);
    const notice = insertSystemMailTx(mail, { program: a.owner.programme }, {
      fromId: 'operator', toId: a.recipient.session, runId: null, kind: 'status',
      subject: docCommentSubject(id), body: docCommentNoticeBody(id, a.owner.programme),
    });
    db.prepare('UPDATE doc_comments SET mailId = ? WHERE id = ?').run(notice.mailId, id);
    return { kind: 'accepted', receipt: { ok: true, id, programme: a.owner.programme, sentTo: a.recipient.session, at: a.now, replay: false } };
  });
}

/**
 * One erase pass (spec §9; plan SC2.5): in one transaction, every row that still holds words is asked `eraseDue` (L1) at `now`,
 * and each due row loses its text, its answer and both digests (unkeyed hashes of short text, which would confirm a guess);
 * it keeps its ids, pin, lines, label and times, and `erasedAt` (a row erased before keeps its first stamp). A restore that
 * brought words back makes the row due again. A store that cannot be read or written erases nothing: `{ ok: false }`.
 */
export function eraseDueInTx(db: DatabaseSync, now: number): DocCommentsErasePass {
  try {
    return tx(db, (): DocCommentsErasePass => {
      const rows = db.prepare(
        `SELECT c.id, c.answeredAt, p.state AS state, p.planEndAt AS planEndAt, p.slug AS slug FROM doc_comments c
           LEFT JOIN programs p ON p.slug = c.program
           WHERE c.text IS NOT NULL OR c.textDigest IS NOT NULL OR c.answer IS NOT NULL OR c.answerDigest IS NOT NULL`,
      ).all() as { id: number; answeredAt: number | null; state: string | null; planEndAt: number | null; slug: string | null }[];
      const erase = db.prepare(`UPDATE doc_comments SET text = NULL, textDigest = NULL, answer = NULL, answerDigest = NULL,
        erasedAt = COALESCE(erasedAt, ?) WHERE id = ?`);
      let erased = 0;
      for (const r of rows) {
        const programme = r.slug === null || r.state === null ? null : { state: r.state, planEndAt: r.planEndAt };
        if (!eraseDue({ hasWords: true, answeredAt: r.answeredAt, programme }, now)) continue;
        erase.run(now, r.id);
        erased++;
      }
      return { ok: true, erased };
    });
  } catch {
    return { ok: false };
  }
}

// ===== SC3: the coordinator's side (spec §7; plan SC3.1, SC3.3) =====
//
// The doors read one comment or one programme's open comments, stamp Read once, and store one answer, each a function here. The
// doors ask ownership (`CoordStore#claimsProgramme`) between the read and the write with no await between them, so no other
// request runs in that gap; each write below also re-reads its row inside its own transaction.

const COORD_COLUMNS = `id, program, project, section, path, pinCommit, pinRef, line, lineEnd, level, label, text, actor, sentTo,
  notifiedAt, at, readAt, answeredAt, erasedAt`;

interface CoordSql {
  id: number; program: string; project: string; section: string; path: string; pinCommit: string; pinRef: string; line: number;
  lineEnd: number; level: number; label: string; text: string | null; actor: string; sentTo: string; notifiedAt: number; at: number;
  readAt: number | null; answeredAt: number | null; erasedAt: number | null;
}

/** The sign-in's hash the coordinator sees (spec §8): the first 16 hex of the actor's sha256, never the actor. */
export function signInHashOf(actor: string): string {
  return createHash('sha256').update(actor, 'utf8').digest('hex').slice(0, 16);
}

const pinOf = (r: { pinCommit: string; pinRef: string; section: string; path: string }): DocCommittedPin =>
  ({ kind: 'committed', commit: r.pinCommit, servedRef: r.pinRef, section: r.section as DocSectionSlug, path: r.path });

const coordFactsOf = (r: CoordSql): DocCommentCoordFacts => ({
  id: r.id, program: r.program, project: r.project, pin: pinOf(r), line: r.line, lineEnd: r.lineEnd, level: r.level,
  label: r.label, text: r.text, signIn: signInHashOf(r.actor), sentTo: r.sentTo, notifiedAt: r.notifiedAt, at: r.at,
  readAt: r.readAt, answeredAt: r.answeredAt, erasedAt: r.erasedAt,
});

/** One comment as the coordinator's doors read it, or null when no comment has the id. A store that cannot be read throws. */
export function coordCommentOf(db: DatabaseSync, id: number): DocCommentCoordFacts | null {
  const r = db.prepare(`SELECT ${COORD_COLUMNS} FROM doc_comments WHERE id = ?`).get(id) as CoordSql | undefined;
  return r === undefined ? null : coordFactsOf(r);
}

/** A programme's comments not answered and not erased, newest first, read with no words and no label (spec §7's list). */
export function coordListOf(db: DatabaseSync, program: string): DocCommentCoordRow[] {
  const rows = db.prepare(
    `SELECT id, project, section, path, pinCommit, pinRef, line, lineEnd, level, sentTo, notifiedAt, at, readAt FROM doc_comments
       WHERE program = ? AND answeredAt IS NULL AND erasedAt IS NULL ORDER BY id DESC`,
  ).all(program) as unknown as Omit<CoordSql, 'program' | 'label' | 'text' | 'actor' | 'answeredAt' | 'erasedAt'>[];
  return rows.map((r) => coordRowOf({ ...r, pin: pinOf(r) }));
}

/** Read, stamped once (spec §7; D-9234, a read door that records Read): in one transaction that re-reads the row, `readAt` and
 *  `readBy` are written only when `readStampDue` (L1) says so: while unset, and never once the words were erased (D-9284).
 *  Answers the row as it stands after the transaction. A store that cannot be read or written throws. */
export function markReadInTx(db: DatabaseSync, id: number, by: string, now: number): DocCommentCoordFacts {
  return tx(db, (): DocCommentCoordFacts => {
    const before = coordCommentOf(db, id);
    if (before === null) throw new Error(`doc comments: comment ${id} vanished inside the read`);
    if (!readStampDue(before)) return before;
    db.prepare('UPDATE doc_comments SET readAt = ?, readBy = ? WHERE id = ?').run(now, by, id);
    const after = coordCommentOf(db, id);
    if (after === null) throw new Error(`doc comments: comment ${id} vanished inside the read`);
    return after;
  });
}

/** What the answer door hands its transaction: the comment, the attributed coordinator, the text after the text rule. */
export interface DocCommentAnswerAsk {
  readonly id: number;
  readonly by: string;
  readonly text: string;
  readonly now: number;
}

export type DocCommentAnswerOutcome =
  | { readonly kind: 'answered' | 'replay'; readonly programme: string; readonly answeredAt: number }
  | { readonly kind: 'already-answered' }
  | { readonly kind: 'gone' };

/** Spec §7's answer, in one transaction: re-read the row, ask `answerVerdict` (L1), and on a first answer store it with its
 *  digest, `answeredAt`, `answeredBy`, and Read if unset. A replay and a refusal (`already-answered`, or `gone` for an erased
 *  comment never answered, D-9284) write nothing. A store that cannot be read or written throws. The caller has asked
 *  ownership already; a comment missing here throws. */
export function answerInTx(db: DatabaseSync, a: DocCommentAnswerAsk): DocCommentAnswerOutcome {
  return tx(db, (): DocCommentAnswerOutcome => {
    const r = db.prepare('SELECT program, answeredAt, answerDigest, erasedAt FROM doc_comments WHERE id = ?').get(a.id) as
      { program: string; answeredAt: number | null; answerDigest: string | null; erasedAt: number | null } | undefined;
    if (r === undefined) throw new Error(`doc comments: comment ${a.id} vanished inside the answer`);
    const digest = textDigestOf(a.text);
    const verdict = answerVerdict(r, digest);
    if (verdict === 'already-answered') return { kind: 'already-answered' };
    if (verdict === 'gone') return { kind: 'gone' };
    if (verdict === 'replay') return { kind: 'replay', programme: r.program, answeredAt: r.answeredAt! };
    db.prepare(`UPDATE doc_comments SET answer = ?, answerDigest = ?, answeredAt = ?, answeredBy = ?,
      readAt = COALESCE(readAt, ?), readBy = COALESCE(readBy, ?) WHERE id = ?`).run(a.text, digest, a.now, a.by, a.now, a.by, a.id);
    return { kind: 'answered', programme: r.program, answeredAt: a.now };
  });
}

// ===== SC3: Notify the coordinator now (spec §7's hand-over; plan SC3.4) =====

/** The facts Notify reads off one comment, or null when no comment has the id. A store that cannot be read throws. */
export function notifyFactsOf(db: DatabaseSync, id: number): DocCommentNotifyFacts | null {
  const r = db.prepare('SELECT id, program, readAt, answeredAt, erasedAt, sentTo, sentToUuid, notifiedAt FROM doc_comments WHERE id = ?')
    .get(id) as DocCommentNotifyFacts | undefined;
  return r === undefined ? null : { ...r };
}

/** What the Notify door hands its transaction: the comment, its programme and the binding the slow reads saw, the recipient
 *  the registry measured, and the clock. */
export interface DocCommentNotifyAsk {
  readonly id: number;
  readonly programme: string;
  readonly binding: CoordinatorBinding;
  readonly recipient: { readonly session: string; readonly uuid: string };
  readonly now: number;
}

export type DocCommentNotifyOutcome =
  | { readonly kind: 'notified' | 'replay'; readonly sentTo: string; readonly notifiedAt: number }
  | { readonly kind: 'refused'; readonly why: 'not-found' | 'not-queued' | 'owner-changed' };

/**
 * Notify, in one synchronous `tx()` (spec §7; plan SC3.4): re-read the comment and ask `renotifyVerdict` (L1), so a comment
 * Read since the slow reads is `not-queued` and the incarnation already notified replays with no mail; re-read the programme's
 * binding, so one that moved during the registry reading is `owner-changed`; queue one record-only notice to the current
 * coordinator through `insertSystemMailTx`, which joins the transaction; and replace `sentTo`, `sentToUuid`, `mailId` and
 * `notifiedAt`. A throw rolls the whole of it back and reaches the caller, which answers `unavailable`. The notice is the send's
 * own, naming the id and the programme only.
 */
export function notifyInTx(db: DatabaseSync, mail: WatcherCoordPort, n: DocCommentNotifyAsk): DocCommentNotifyOutcome {
  return tx(db, (): DocCommentNotifyOutcome => {
    const row = notifyFactsOf(db, n.id);
    const verdict = renotifyVerdict(row, n.recipient);
    if (verdict === 'not-found' || verdict === 'not-queued') return { kind: 'refused', why: verdict };
    if (verdict === 'replay') return { kind: 'replay', sentTo: row!.sentTo, notifiedAt: row!.notifiedAt };
    const facts = programmeFactsOf(db, n.programme);
    if (!facts.ok) throw new Error('doc comments: the programme could not be read inside Notify');
    if (ownerChanged({ programme: n.programme, binding: n.binding }, ownerOf(facts))) return { kind: 'refused', why: 'owner-changed' };
    const notice = insertSystemMailTx(mail, { program: n.programme }, {
      fromId: 'operator', toId: n.recipient.session, runId: null, kind: 'status',
      subject: docCommentSubject(n.id), body: docCommentNoticeBody(n.id, n.programme),
    });
    db.prepare('UPDATE doc_comments SET sentTo = ?, sentToUuid = ?, mailId = ?, notifiedAt = ? WHERE id = ?')
      .run(n.recipient.session, n.recipient.uuid, notice.mailId, n.now, n.id);
    return { kind: 'notified', sentTo: n.recipient.session, notifiedAt: n.now };
  });
}

/** One row of the console's list as stored, with its programme's stored state and current bound session (null for a
 *  programme with no row or no binding). */
export interface DocCommentListSql {
  id: number; project: string; section: string; path: string; pinCommit: string; pinRef: string; line: number; lineEnd: number;
  level: number; label: string; program: string; at: number; readAt: number | null; answeredAt: number | null;
  erasedAt: number | null; text: string | null; answer: string | null; sentTo: string;
  programmeState: string | null; coordinator: string | null;
}

/** The console's list (spec §9's visibility: every comment of this console): newest first, filtered by place, one row more
 *  than the page so the door can say `more`. */
export function listOf(db: DatabaseSync, q: DocCommentListQuery): DocCommentListSql[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.project !== null) { where.push('c.project = ?'); args.push(q.project); }
  if (q.section !== null) { where.push('c.section = ?'); args.push(q.section); }
  if (q.path !== null) { where.push('c.path = ?'); args.push(q.path); }
  if (q.before !== null) { where.push('c.id < ?'); args.push(q.before); }
  return db.prepare(
    `SELECT c.id, c.project, c.section, c.path, c.pinCommit, c.pinRef, c.line, c.lineEnd, c.level, c.label, c.program, c.at,
       c.readAt, c.answeredAt, c.erasedAt, c.text, c.answer, c.sentTo, p.state AS programmeState, p.coordinator AS coordinator
     FROM doc_comments c LEFT JOIN programs p ON p.slug = c.program
     ${where.length === 0 ? '' : `WHERE ${where.join(' AND ')}`} ORDER BY c.id DESC LIMIT ?`,
  ).all(...args, q.limit + 1) as unknown as DocCommentListSql[];
}
