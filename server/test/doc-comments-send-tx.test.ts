// The accepted record of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §6, §9; plan SC2.1,
// SC2.3): `doc_comments` and its one writer, `docCommentsStore.ts`. The send's last checks and its write share one synchronous
// transaction: the replay lookup run again, the ties and the binding re-read, the counts, the row, and the one record-only notice
// through `insertSystemMailTx`, which joins it. A throw anywhere leaves no row and no mail. Over a real coord.db in a fixture
// HOME. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { committedPinOf, type DocCommittedPin } from '../../shared/docComments.js';
import type { DocPin } from '../../shared/docs.js';
import { openCoordDb } from '../src/coord/db.js';
import type { DocCommentKeyAsk, DocOwnerQuery } from '../src/coord/docCommentsPolicy.js';
import {
  acceptComment, countsOf, listOf, replayOf, textDigestOf, type DocCommentAccept,
} from '../src/coord/docCommentsStore.js';
import { COORD_SCHEMA_VERSION } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { mkTmp } from './tmpHelpers.js';

const SPEC = '2026-11-30-x-design.md';
const PIN: DocCommittedPin = { kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/remotes/origin/main', section: 'specs', path: SPEC };
const QUERY: DocOwnerQuery = { project: 'project-a', section: 'specs', path: SPEC, branch: 'main', defaultBranch: 'main' };
const NOW = 1_800_000_000_000;

const opened: CoordStore[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.db.close(); });

/** A fresh store whose `programme-a` is live, pins the spec in `project-a`, and is led by `lane-a-one` (uuid `u-1`). */
function store(): CoordStore {
  const c = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-doc-comments-tx-'), '.ccrc', 'coord.db')));
  c.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
    VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
  opened.push(c);
  return c;
}

function ask(over: Partial<DocCommentAccept> = {}, text = 'Please say what the binding means.'): DocCommentAccept {
  const key: DocCommentKeyAsk = { project: 'project-a', pin: PIN, section: { line: 3, lineEnd: 3, level: 2 }, actor: 'device-a 0123abcd',
    textDigest: textDigestOf(text) };
  return {
    requestId: 'req-0000000000000001', key, actor: key.actor, pin: PIN, section: key.section,
    label: 'The binding', text, query: QUERY, owner: { programme: 'programme-a', binding: { session: 'lane-a-one', uuid: 'u-1' } },
    recipient: { session: 'lane-a-one', uuid: 'u-1' }, now: NOW, ...over,
  };
}

const rows = (c: CoordStore) => c.db.prepare('SELECT id, requestId, program, sentTo, mailId FROM doc_comments ORDER BY id').all();
const mails = (c: CoordStore) => c.db.prepare('SELECT id, fromId, toId, kind, subject, body, runId FROM mail ORDER BY id').all() as
  { id: number; fromId: string; toId: string; kind: string; subject: string; body: string; runId: number | null }[];

describe('the doc_comments table', () => {
  it('a fresh file carries the table, its columns and its two indexes', () => {
    const c = store();
    const cols = (c.db.prepare('PRAGMA table_info(doc_comments)').all() as { name: string }[]).map((r) => r.name);
    expect(cols).toEqual([
      'id', 'requestId', 'actor', 'project', 'section', 'path', 'pinCommit', 'pinRef', 'line', 'lineEnd', 'level',
      'label', 'text', 'textDigest', 'program', 'sentTo', 'sentToUuid', 'mailId', 'notifiedAt', 'at', 'readAt', 'readBy',
      'answer', 'answerDigest', 'answeredAt', 'answeredBy', 'erasedAt',
    ]);
    expect((c.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'doc_comments' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[]).map((r) => r.name)).toEqual(['doc_comments_program', 'doc_comments_request']);
  });

  it('a second row with the same requestId fails at the unique index', () => {
    const c = store();
    expect(acceptComment(c.db, c, ask()).kind).toBe('accepted');
    const insert = () => c.db.prepare(`INSERT INTO doc_comments (requestId, actor, project, section, path, pinCommit, pinRef, line,
      lineEnd, level, label, program, sentTo, sentToUuid, notifiedAt, at) VALUES ('req-0000000000000001', 'a', 'project-a', 'specs',
      'x.md', 'c', 'r', 1, 1, 1, 'l', 'programme-a', 'lane-a-one', 'u-1', 1, 1)`).run();
    expect(insert).toThrow(/UNIQUE constraint failed: doc_comments\.requestId/);
  });

  it('a file at a version newer than the build reading it opens as it is, its comments untouched (the rolled-back server)', () => {
    // A rolled-back server takes the opener's rule 3 for a file newer than itself: it warns, reads as-is, migrates nothing.
    // No statement outside `docCommentsStore.ts` names the table (the one-writer census), so such a server neither reaches
    // nor erases the rows; here the same opener meets a file one version past this build's.
    const dir = mkTmp('ccrc-doc-comments-rollback-');
    const file = path.join(dir, '.ccrc', 'coord.db');
    const first = new CoordStore(openCoordDb(file));
    first.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
      VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
    expect(acceptComment(first.db, first, ask()).kind).toBe('accepted');
    first.db.exec(`PRAGMA user_version = ${COORD_SCHEMA_VERSION + 1}`);
    first.db.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const again = openCoordDb(file);
      expect((again.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(COORD_SCHEMA_VERSION + 1);
      expect(again.prepare('SELECT requestId, text FROM doc_comments').all())
        .toEqual([{ requestId: 'req-0000000000000001', text: 'Please say what the binding means.' }]);
      again.close();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('acceptComment: one row and one record-only notice, in one transaction', () => {
  it('writes one row and one mail from operator, kind status, subject doc-comment:<id>, no run, whose body holds no words, path or label', () => {
    const c = store();
    const out = acceptComment(c.db, c, ask());
    expect(out).toEqual({ kind: 'accepted', receipt: { ok: true, id: 1, programme: 'programme-a', sentTo: 'lane-a-one', at: NOW, replay: false } });
    const m = mails(c);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ fromId: 'operator', toId: 'lane-a-one', kind: 'status', subject: 'doc-comment:1', runId: null,
      body: 'Doc comment 1 for programme-a: read it with ccrc-api comments read 1' });
    for (const word of ['binding', 'Please', SPEC, 'The binding']) expect(m[0]!.body).not.toContain(word);
    expect(rows(c)).toEqual([{ id: 1, requestId: 'req-0000000000000001', program: 'programme-a', sentTo: 'lane-a-one', mailId: m[0]!.id }]);
    const d = c.db.prepare('SELECT toId, state FROM mail_deliveries WHERE mailId = ?').all(m[0]!.id);
    expect(d).toEqual([{ toId: 'lane-a-one', state: 'queued' }]);
  });

  it('stores the committed pin, the lines, the label, the text and its digest, the actor and the uuid the registry read', () => {
    const c = store();
    acceptComment(c.db, c, ask());
    expect(c.db.prepare(`SELECT actor, project, section, path, pinCommit, pinRef, line, lineEnd, level, label, text, textDigest,
      sentToUuid, notifiedAt, at, readAt, answeredAt, erasedAt FROM doc_comments`).get()).toEqual({
      actor: 'device-a 0123abcd', project: 'project-a', section: 'specs', path: SPEC, pinCommit: 'c'.repeat(40),
      pinRef: 'refs/remotes/origin/main', line: 3, lineEnd: 3, level: 2, label: 'The binding', text: 'Please say what the binding means.',
      textDigest: textDigestOf('Please say what the binding means.'), sentToUuid: 'u-1', notifiedAt: NOW, at: NOW, readAt: null,
      answeredAt: null, erasedAt: null,
    });
  });

  it('a throw inside insertSystemMailTx leaves no row and no mail', () => {
    const c = store();
    const failing = Object.create(c, { insertMail: { value: () => { throw new Error('fixture: the mail insert failed'); } } }) as CoordStore;
    expect(() => acceptComment(c.db, failing, ask())).toThrow('fixture: the mail insert failed');
    expect(rows(c)).toEqual([]);
    expect(mails(c)).toEqual([]);
  });

  it('a throw after the mail (the row stamp) rolls back the row and the mail together', () => {
    const c = store();
    // Fail at the stamp only if the real notice and its delivery already exist in this transaction.
    c.db.exec(`CREATE TEMP TRIGGER fail_comment_stamp BEFORE UPDATE OF mailId ON doc_comments
      WHEN EXISTS (SELECT 1 FROM mail JOIN mail_deliveries ON mail.id = mail_deliveries.mailId WHERE mail.id = NEW.mailId)
      BEGIN SELECT RAISE(ABORT, 'fixture: the comment mail stamp failed'); END;`);
    expect(() => acceptComment(c.db, c, ask())).toThrow('fixture: the comment mail stamp failed');
    expect(rows(c)).toEqual([]);
    expect(mails(c)).toEqual([]);
    expect(c.db.prepare('SELECT id FROM mail_deliveries').all()).toEqual([]);
  });

  it('the same key again (the transaction re-runs the lookup): the first receipt, replay true, still one row and one mail', () => {
    const c = store();
    acceptComment(c.db, c, ask());
    expect(acceptComment(c.db, c, ask({ now: NOW + 5 }))).toEqual({ kind: 'replay',
      receipt: { ok: true, id: 1, programme: 'programme-a', sentTo: 'lane-a-one', at: NOW, replay: true } });
    expect(rows(c)).toHaveLength(1);
    expect(mails(c)).toHaveLength(1);
  });

  it('the same key with other text: key-conflict, nothing stored', () => {
    const c = store();
    acceptComment(c.db, c, ask());
    expect(acceptComment(c.db, c, ask({}, 'Other words entirely.'))).toEqual({ kind: 'refused', why: 'key-conflict' });
    expect(rows(c)).toHaveLength(1);
    expect(mails(c)).toHaveLength(1);
  });

  it('a binding that moved since the slow reads (another session, another uuid, another programme): owner-changed, nothing stored', () => {
    const c = store();
    const restoreOwner = c.db.prepare(`UPDATE programs SET coordinator = 'lane-a-one', coordinatorUuid = 'u-1',
      state = 'active', specPath = ? WHERE slug = 'programme-a'`);
    for (const move of [
      "UPDATE programs SET coordinator = 'lane-a-two' WHERE slug = 'programme-a'",
      "UPDATE programs SET coordinatorUuid = 'u-2' WHERE slug = 'programme-a'",
      "UPDATE programs SET state = 'done' WHERE slug = 'programme-a'",
      "UPDATE programs SET specPath = NULL WHERE slug = 'programme-a'",
    ]) {
      c.db.exec(move);
      expect(acceptComment(c.db, c, ask()), move).toEqual({ kind: 'refused', why: 'owner-changed' });
      expect(rows(c), move).toEqual([]);
      expect(mails(c), move).toEqual([]);
      restoreOwner.run(`docs/superpowers/specs/${SPEC}`);
    }
    // SC2's last review (F7): the restore is proved, so a drifted restore cannot leave a later probe refused by the one before.
    expect(acceptComment(c.db, c, ask())).toMatchObject({ kind: 'accepted', receipt: { programme: 'programme-a', sentTo: 'lane-a-one' } });
    expect(rows(c)).toHaveLength(1);
    expect(mails(c)).toHaveLength(1);
  });

  it('owner facts that cannot be read inside the transaction throw (unavailable), never owner-changed', () => {
    const c = store();
    c.db.exec('ALTER TABLE runs RENAME TO runs_gone');
    expect(() => acceptComment(c.db, c, ask({ query: { ...QUERY, branch: 'ws/x' } }))).toThrow(/owner facts could not be read/);
    expect(rows(c)).toEqual([]);
  });

  it('the 51st open comment of a programme and the 31st of an hour answer too-many, with nothing stored', () => {
    const c = store();
    for (let i = 0; i < 50; i++) {
      const id = `req-open-${String(i).padStart(10, '0')}`;
      // One an hour and a millisecond apart, the last more than an hour before NOW: none counts toward the hourly bound.
      expect(acceptComment(c.db, c, ask({ requestId: id, now: NOW - 100 * 3_600_000 + i * 3_600_001 })).kind, id).toBe('accepted');
    }
    expect(countsOf(c.db, 'programme-a', NOW)).toEqual({ open: 50, lastHour: 0 });
    expect(acceptComment(c.db, c, ask({ requestId: 'req-open-overflow1' }))).toEqual({ kind: 'refused', why: 'too-many' });
    c.db.exec('UPDATE doc_comments SET answeredAt = 1 WHERE id <= 30');
    for (let i = 0; i < 30; i++) {
      const id = `req-hour-${String(i).padStart(10, '0')}`;
      expect(acceptComment(c.db, c, ask({ requestId: id, now: NOW - i })).kind, id).toBe('accepted');
    }
    expect(countsOf(c.db, 'programme-a', NOW)).toEqual({ open: 50, lastHour: 30 });
    c.db.exec('UPDATE doc_comments SET answeredAt = 1 WHERE id <= 60');
    expect(countsOf(c.db, 'programme-a', NOW).open).toBeLessThan(50);
    expect(acceptComment(c.db, c, ask({ requestId: 'req-hour-overflow1' }))).toEqual({ kind: 'refused', why: 'too-many' });
  });

  it('a Read but unanswered comment still counts toward the 50; an erased one does not', () => {
    const c = store();
    acceptComment(c.db, c, ask());
    c.db.exec('UPDATE doc_comments SET readAt = 2');
    expect(countsOf(c.db, 'programme-a', NOW).open).toBe(1);
    c.db.exec('UPDATE doc_comments SET erasedAt = 3');
    expect(countsOf(c.db, 'programme-a', NOW).open).toBe(0);
  });
});

describe('replayOf and listOf', () => {
  it('replayOf answers the stored key row, null for an unknown id', () => {
    const c = store();
    acceptComment(c.db, c, ask());
    expect(replayOf(c.db, 'req-0000000000000002')).toBeNull();
    expect(replayOf(c.db, 'req-0000000000000001')).toEqual({
      id: 1, project: 'project-a', pin: PIN, line: 3, lineEnd: 3, level: 2, textDigest: textDigestOf('Please say what the binding means.'),
      actor: 'device-a 0123abcd', program: 'programme-a', sentTo: 'lane-a-one', at: NOW, erasedAt: null,
    });
  });

  it('a draft-origin request stores the committed pin derived from its head', () => {
    const c = store();
    const draft: DocPin = { kind: 'draft', branch: 'ws/x', head: 'd'.repeat(40), section: 'specs', path: SPEC, fp: 'f'.repeat(64) };
    const committed = committedPinOf(draft);
    acceptComment(c.db, c, ask({ pin: committed, key: { ...ask().key, pin: draft } }));
    expect(replayOf(c.db, 'req-0000000000000001')?.pin).toEqual({ kind: 'committed', commit: 'd'.repeat(40), servedRef: 'refs/heads/ws/x', section: 'specs', path: SPEC });
  });

  it('listOf answers newest first, filtered by place, one row past the page, with the programme state and its current coordinator', () => {
    const c = store();
    for (let i = 1; i <= 3; i++) acceptComment(c.db, c, ask({ requestId: `req-list-${String(i).padStart(10, '0')}`, now: NOW + i }));
    const page = listOf(c.db, { project: null, section: null, path: null, before: null, limit: 2 });
    expect(page.map((r) => r.id)).toEqual([3, 2, 1]);
    expect(page[0]).toMatchObject({ programmeState: 'active', coordinator: 'lane-a-one', text: 'Please say what the binding means.' });
    expect(listOf(c.db, { project: null, section: null, path: null, before: 2, limit: 50 }).map((r) => r.id)).toEqual([1]);
    expect(listOf(c.db, { project: 'project-a', section: 'plans', path: null, before: null, limit: 50 })).toEqual([]);
    expect(listOf(c.db, { project: 'project-a', section: 'specs', path: SPEC, before: null, limit: 50 })).toHaveLength(3);
  });
});
