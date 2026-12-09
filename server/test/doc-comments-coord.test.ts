// The coordinator's doors of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §7, §9, §10; plan
// SC3.1). Three box-token lanes in `server/src/coord/docCommentsCoordRoutes.ts`, each in the order box token, attribution, then
// `claimsProgramme` on the comment's programme at the time of the call:
//   GET  /api/programmes/:slug/doc-comments   the programme's comments not answered or erased, with no words and no label;
//   POST /api/doc-comments/:id/read           the record and its fenced envelope, stamping Read on the first call;
//   POST /api/doc-comments/:id/answer         one answer, stamping Read if unset; the same answer replays, another is refused.
// A comment that does not exist, belongs to another programme, or to one the caller no longer leads (a hand-over, an end) is
// `comment-not-yours` with one detail for every case. Over the bare rig (`docCommentsCoordRig.ts`): a real coord.db, the store
// file's real functions. Fixtures: `project-a`, `programme-a`, `programme-b`, `lane-a` only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PROGRAM_SLUG_MAX_CHARS } from '../../shared/api.js';
import type { DocCommentCoordList, DocCommentRead } from '../../shared/docComments.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { DOC_COMMENT_GONE_DETAIL, DOC_COMMENT_NOT_YOURS_DETAIL } from '../src/coord/docCommentsPolicy.js';
import { eraseDueInTx } from '../src/coord/docCommentsStore.js';
import {
  LABEL, NOW, TEXT, TOKEN, caller, closeCoordRigs, coordRig, seedComment, seededStore, specOf, tokenHeaders, type CoordRig,
} from './docCommentsCoordRig.js';
import { commentsServer } from './docCommentsServerRig.js';

afterEach(closeCoordRigs);

const list = (r: CoordRig, slug: string, who = caller()) =>
  r.app.inject({ method: 'GET', url: `/api/programmes/${slug}/doc-comments?byId=${who.byId}&byUuid=${who.byUuid}`, headers: tokenHeaders });
const read = (r: CoordRig, id: number | string, who = caller()) =>
  r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: tokenHeaders, payload: who });
const answer = (r: CoordRig, id: number | string, text: string, who = caller()) =>
  r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tokenHeaders, payload: { ...who, text } });
const row = (r: CoordRig, id: number) => r.coord.db.prepare(
  'SELECT readAt, readBy, answer, answeredAt, answeredBy, erasedAt FROM doc_comments WHERE id = ?').get(id);
const NOT_YOURS = { ok: false, error: 'comment-not-yours', detail: DOC_COMMENT_NOT_YOURS_DETAIL };

describe('the list door: the programme\'s open comments, no words and no label', () => {
  it('lists ids, documents, pins, lines, states and times, and never the text or the label', async () => {
    const r = await coordRig();
    const a = seedComment(r.coord, 'programme-a', 1);
    seedComment(r.coord, 'programme-b', 2);
    const res = await list(r, 'programme-a');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as DocCommentCoordList;
    expect(body.programme).toBe('programme-a');
    expect(body.comments.map((c) => c.id)).toEqual([a]);
    expect(Object.keys(body.comments[0]!).sort()).toEqual(
      ['at', 'id', 'level', 'line', 'lineEnd', 'notifiedAt', 'pin', 'project', 'readAt', 'sentTo', 'state']);
    expect(body.comments[0]).toMatchObject({ project: 'project-a', state: 'queued', at: NOW, readAt: null, sentTo: 'lane-a-one',
      pin: { kind: 'committed', commit: 'c'.repeat(40), section: 'specs' } });
    expect(res.body).not.toContain(TEXT);
    expect(res.body).not.toContain(LABEL);
  });

  it('leaves out an answered comment and an erased one, and keeps a Read one', async () => {
    const r = await coordRig();
    const queued = seedComment(r.coord, 'programme-a', 1);
    const readOne = seedComment(r.coord, 'programme-a', 2);
    const answered = seedComment(r.coord, 'programme-a', 3);
    expect((await read(r, readOne)).statusCode).toBe(200);
    expect((await answer(r, answered, 'Done.')).statusCode).toBe(200);
    const body = (await list(r, 'programme-a')).json() as DocCommentCoordList;
    expect(body.comments.map((c) => [c.id, c.state])).toEqual([[readOne, 'read'], [queued, 'queued']]);
    eraseDueInTx(r.coord.db, NOW + 91 * 86_400_000);
    expect(((await list(r, 'programme-a')).json() as DocCommentCoordList).comments.map((c) => c.id)).toEqual([readOne, queued]);
  });

  it('leaves out an erased comment that was never answered (review 4591 F11a: only the erase, not the answer, hides it)', async () => {
    const r = await coordRig();
    // Reachable as the review measured it: the programme ended, ninety days passed and the erase ran, then it was reopened.
    const erased = seedComment(r.coord, 'programme-a', 1);
    r.coord.db.prepare("UPDATE programs SET state = 'done', planEndAt = ? WHERE slug = 'programme-a'").run(NOW);
    expect(eraseDueInTx(r.coord.db, NOW + 91 * 86_400_000)).toEqual({ ok: true, erased: 1 });
    r.coord.db.prepare("UPDATE programs SET state = 'active', planEndAt = NULL WHERE slug = 'programme-a'").run();
    const queued = seedComment(r.coord, 'programme-a', 2);
    expect(row(r, erased)).toMatchObject({ answeredAt: null, erasedAt: NOW + 91 * 86_400_000 });
    const body = (await list(r, 'programme-a')).json() as DocCommentCoordList;
    expect(body.comments.map((c) => c.id)).toEqual([queued]);
  });

  it('a programme slug of the programme grammar lists (review 4591 F2): an upper-case letter, an underscore, 41 to 56 characters',
    async () => {
      const r = await coordRig();
      const long41 = `p${'a'.repeat(40)}`;
      const longMax = `p${'b'.repeat(PROGRAM_SLUG_MAX_CHARS - 1)}`;
      expect([long41.length, longMax.length]).toEqual([41, 56]);
      // A coordinator leads one programme (`programs_one_per_coordinator`): the caller's programme takes each slug in turn.
      const rename = r.coord.db.prepare("UPDATE programs SET slug = ?, title = ? WHERE coordinator = 'lane-a-one'");
      for (const slug of ['Programme-A', 'programme_a', long41, longMax]) {
        rename.run(slug, slug);
        const res = await list(r, slug);
        expect(res.statusCode, `${slug}: ${res.body}`).toBe(200);
        expect(res.json()).toEqual({ ok: true, programme: slug, comments: [] });
      }
    });

  it('a slug outside the programme grammar is bad-request: too long, a dot, a space', async () => {
    const r = await coordRig();
    for (const slug of [`p${'c'.repeat(PROGRAM_SLUG_MAX_CHARS)}`, 'programme.a', 'programme%20a']) {
      expect((await list(r, slug)).json(), slug).toMatchObject({ ok: false, error: 'bad-request' });
    }
  });

  it('a slug the grammar would trim is not that slug: a trailing encoded space is bad-request (review 4606 F4)', async () => {
    // `shapeProgramSlug` trims, so `programme-a ` shapes to `programme-a`, which the caller leads; only the equality half of
    // `parseProgrammeSlug` refuses it.
    const r = await coordRig();
    seedComment(r.coord, 'programme-a', 1);
    for (const slug of ['programme-a%20', '%20programme-a']) {
      expect((await list(r, slug)).json(), slug).toMatchObject({ ok: false, error: 'bad-request' });
    }
  });

  it('a slug the caller does not lead answers comment-not-yours, with the one detail', async () => {
    const r = await coordRig();
    seedComment(r.coord, 'programme-b', 1);
    const res = await list(r, 'programme-b');
    expect(res.statusCode).toBe(REFUSAL_STATUS['comment-not-yours']);
    expect(res.json()).toEqual(NOT_YOURS);
    expect((await list(r, 'programme-z')).json()).toEqual(NOT_YOURS);
  });
});

describe('the read door: the record and its envelope, Read stamped once', () => {
  it('stamps readAt and readBy on the first read only, and hands the words inside the envelope alone', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.world.now = NOW + 10;
    const first = await read(r, id);
    expect(first.statusCode, first.body).toBe(200);
    const body = first.json() as DocCommentRead;
    expect(body.comment).toMatchObject({ id, programme: 'programme-a', project: 'project-a', state: 'read', readAt: NOW + 10, erasedAt: null });
    expect(Object.keys(body.comment)).not.toContain('text');
    expect(Object.keys(body.comment)).not.toContain('label');
    expect(body.envelope).toContain(TEXT);
    expect(body.envelope).toContain(LABEL);
    r.world.now = NOW + 20;
    expect(((await read(r, id)).json() as DocCommentRead).comment.readAt).toBe(NOW + 10);
    expect(row(r, id)).toMatchObject({ readAt: NOW + 10, readBy: 'lane-a-one' });
  });

  it('an erased comment reads with no words, and its envelope says it was erased', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    expect((await answer(r, id, 'Noted.')).statusCode).toBe(200);
    eraseDueInTx(r.coord.db, NOW + 91 * 86_400_000);
    const res = await read(r, id);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as DocCommentRead;
    expect(body.comment.erasedAt).toBe(NOW + 91 * 86_400_000);
    expect(body.envelope).not.toContain(TEXT);
    expect(body.envelope).not.toContain('Noted.');
    expect(body.envelope).toMatch(/^erased: /m);
  });

  it('a binding seeded with no stored uuid is served', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.coord.db.exec("UPDATE programs SET coordinatorUuid = NULL WHERE slug = 'programme-a'");
    expect((await read(r, id)).statusCode).toBe(200);
    expect((await list(r, 'programme-a')).statusCode).toBe(200);
    expect((await answer(r, id, 'Yes.')).statusCode).toBe(200);
  });
});

describe('the answer door: one answer, Read stamped if unset', () => {
  it('stores the answer, stamps readAt when unset, replays the same answer and refuses another', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.world.now = NOW + 5;
    const first = await answer(r, id, '  It means the session that leads.  ');
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toEqual({ ok: true, id, programme: 'programme-a', answeredAt: NOW + 5, replay: false });
    expect(row(r, id)).toEqual({ readAt: NOW + 5, readBy: 'lane-a-one', answer: 'It means the session that leads.',
      answeredAt: NOW + 5, answeredBy: 'lane-a-one', erasedAt: null });
    r.world.now = NOW + 9;
    const again = await answer(r, id, 'It means the session that leads.');
    expect(again.json()).toEqual({ ok: true, id, programme: 'programme-a', answeredAt: NOW + 5, replay: true });
    const other = await answer(r, id, 'Something else.');
    expect(other.statusCode).toBe(REFUSAL_STATUS['already-answered']);
    expect(other.json()).toMatchObject({ ok: false, error: 'already-answered' });
    expect(row(r, id)).toMatchObject({ answer: 'It means the session that leads.', answeredAt: NOW + 5 });
  });

  it('a Read comment keeps its first readAt when answered', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.world.now = NOW + 1;
    await read(r, id);
    r.world.now = NOW + 7;
    await answer(r, id, 'Fine.');
    expect(row(r, id)).toMatchObject({ readAt: NOW + 1, answeredAt: NOW + 7 });
  });

  it('the text rule: empty and too long are refused, nothing stored', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    expect((await answer(r, id, '   \u0000  ')).json()).toMatchObject({ ok: false, error: 'empty' });
    expect((await answer(r, id, 'x'.repeat(2001))).json()).toMatchObject({ ok: false, error: 'too-long' });
    expect(row(r, id)).toMatchObject({ answer: null, answeredAt: null, readAt: null });
  });
});

/** An erased comment that was never answered, made the way review 4591 F8b measured it reachable: the programme ended, ninety
 *  days passed and the erase ran, then the programme was reopened (still bound to `lane-a-one`). */
const ERASED_AT = NOW + 91 * 86_400_000;
function erasedUnanswered(r: CoordRig): number {
  const id = seedComment(r.coord, 'programme-a', 1);
  r.coord.db.prepare("UPDATE programs SET state = 'done', planEndAt = ? WHERE slug = 'programme-a'").run(NOW);
  expect(eraseDueInTx(r.coord.db, ERASED_AT)).toEqual({ ok: true, erased: 1 });
  r.coord.db.prepare("UPDATE programs SET state = 'active', planEndAt = NULL WHERE slug = 'programme-a'").run();
  r.world.now = ERASED_AT + 5;
  return id;
}
const mailCount = (r: CoordRig): number => (r.coord.db.prepare('SELECT COUNT(*) AS n FROM mail').get() as { n: number }).n;
const fullRow = (r: CoordRig, id: number) => r.coord.db.prepare(
  'SELECT readAt, readBy, answer, answerDigest, answeredAt, answeredBy, text, textDigest, erasedAt FROM doc_comments WHERE id = ?').get(id);

describe('an erased comment that was never answered (review 4591 F8b): no Read stamp, and no answer', () => {
  it('the read answers the record, still Queued with no Read time, and the same envelope that says erased with no words; it '
    + 'stamps nothing', async () => {
    const r = await coordRig();
    const id = erasedUnanswered(r);
    const before = fullRow(r, id);
    const res = await read(r, id);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as DocCommentRead;
    expect(body.comment).toMatchObject({ id, state: 'queued', readAt: null, answeredAt: null, erasedAt: ERASED_AT });
    expect(body.envelope).toMatch(/^erased: /m);
    expect(body.envelope).toMatch(/^state: queued$/m);
    expect(body.envelope).not.toContain(TEXT);
    expect(body.envelope).not.toMatch(/^comment:$/m);
    expect(fullRow(r, id)).toEqual(before);
    expect(fullRow(r, id)).toMatchObject({ readAt: null, readBy: null });
  });

  it('an answer is refused `gone`, with one detail and no words, and nothing moves: no answer, no digest, no Read, no notice, '
    + 'no mail', async () => {
    const r = await coordRig();
    const id = erasedUnanswered(r);
    const before = fullRow(r, id);
    const mails = mailCount(r);
    const res = await answer(r, id, 'Noted, will do.');
    expect(res.statusCode).toBe(REFUSAL_STATUS.gone);
    expect(res.json()).toEqual({ ok: false, error: 'gone', detail: DOC_COMMENT_GONE_DETAIL });
    expect(res.body).not.toContain('Noted, will do.');
    expect(fullRow(r, id)).toEqual(before);
    expect(r.notices).toHaveLength(0);
    expect(mailCount(r)).toBe(mails);
    // Asked again, the same: a refusal is not a state that a second call turns into a replay.
    expect((await answer(r, id, 'Noted, will do.')).json()).toMatchObject({ ok: false, error: 'gone' });
    expect(fullRow(r, id)).toEqual(before);
    expect(r.notices).toHaveLength(0);
  });

  it('a caller who does not lead its programme gets comment-not-yours, never `gone`: the refusal comes after ownership', async () => {
    const r = await coordRig();
    const id = erasedUnanswered(r);
    r.coord.db.exec("UPDATE programs SET coordinator = 'lane-a-three', coordinatorUuid = 'u-3' WHERE slug = 'programme-a'");
    for (const res of [await read(r, id), await answer(r, id, 'Noted.')]) {
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual(NOT_YOURS);
    }
    expect(fullRow(r, id)).toMatchObject({ readAt: null, answer: null, answeredAt: null });
    expect(r.notices).toHaveLength(0);
  });

  it('an answered comment whose words were erased still replays any answer, writing nothing and raising nothing', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    expect((await answer(r, id, 'Done.')).statusCode).toBe(200);
    expect(eraseDueInTx(r.coord.db, ERASED_AT)).toEqual({ ok: true, erased: 1 });
    const before = fullRow(r, id);
    const res = await answer(r, id, 'Something else.');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ ok: true, id, programme: 'programme-a', answeredAt: NOW, replay: true });
    expect(fullRow(r, id)).toEqual(before);
    expect(r.notices).toHaveLength(1);
  });
});

describe('comment-not-yours: one word and one detail for every case', () => {
  it('a missing comment, another programme\'s, the old coordinator after a hand-over, and an ended programme\'s', async () => {
    const c = seededStore();
    const r = await coordRig(c);
    const mine = seedComment(c, 'programme-a', 1);
    const theirs = seedComment(c, 'programme-b', 2);
    const bodies: unknown[] = [];
    for (const res of [await read(r, 9999), await answer(r, 9999, 'x'), await read(r, theirs), await answer(r, theirs, 'x')]) {
      expect(res.statusCode).toBe(404);
      bodies.push(res.json());
    }
    c.db.exec("UPDATE programs SET coordinator = 'lane-a-three', coordinatorUuid = 'u-3' WHERE slug = 'programme-a'");
    for (const res of [await read(r, mine), await answer(r, mine, 'x'), await list(r, 'programme-a')]) bodies.push(res.json());
    // The end releases the binding (programme lifecycle W1): the heir is refused too.
    c.db.exec(`UPDATE programs SET state = 'done', planEnd = 'done', planEndAt = ${NOW}, coordinator = NULL, coordinatorUuid = NULL
      WHERE slug = 'programme-a'`);
    for (const res of [await read(r, mine, caller('lane-a-three', 'u-3')), await answer(r, mine, 'x', caller('lane-a-three', 'u-3'))]) {
      bodies.push(res.json());
    }
    expect(bodies).toHaveLength(9);
    for (const b of bodies) expect(b).toEqual(NOT_YOURS);
    expect(row(r, mine)).toMatchObject({ readAt: null, answer: null });
    expect(row(r, theirs)).toMatchObject({ readAt: null, answer: null });
  });

  it('after a hand-over the heir reads and answers', async () => {
    const c = seededStore();
    const r = await coordRig(c);
    const id = seedComment(c, 'programme-a', 1);
    c.db.exec("UPDATE programs SET coordinator = 'lane-a-three', coordinatorUuid = 'u-3' WHERE slug = 'programme-a'");
    expect((await read(r, id, caller('lane-a-three', 'u-3'))).statusCode).toBe(200);
    expect((await answer(r, id, 'Taken over.', caller('lane-a-three', 'u-3'))).statusCode).toBe(200);
    expect(row(r, id)).toMatchObject({ readBy: 'lane-a-three', answeredBy: 'lane-a-three' });
  });
});

describe('the lane\'s order: the box token, then attribution, then ownership', () => {
  it('no token or a wrong one is 401 before anything is read or stamped', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    const bare = await r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, payload: caller() });
    expect(bare.statusCode).toBe(401);
    const wrong = await r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: { 'x-ccrc-mail-token': 'nope' }, payload: caller() });
    expect(wrong.statusCode).toBe(401);
    expect(row(r, id)).toMatchObject({ readAt: null });
  });

  it('a refused attribution answers its own word, before ownership, and nothing is stamped', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.world.attribution = { ok: false, error: 'stale-uuid', detail: 'byUuid does not match' };
    const res = await read(r, id);
    expect(res.json()).toMatchObject({ ok: false, error: 'stale-uuid' });
    expect(row(r, id)).toMatchObject({ readAt: null });
  });

  it('attribution is asked before ownership, on a comment the caller does not own (review 4591 F11b)', async () => {
    // A comment of `programme-b`, which `lane-a-one` does not lead: with the order swapped, ownership would answer first.
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-b', 1);
    r.world.attribution = { ok: false, error: 'stale-uuid', detail: 'byUuid does not match' };
    expect((await read(r, id)).json()).toMatchObject({ ok: false, error: 'stale-uuid' });
    expect((await answer(r, id, 'Done.')).json()).toMatchObject({ ok: false, error: 'stale-uuid' });
    expect((await list(r, 'programme-b')).json()).toMatchObject({ ok: false, error: 'stale-uuid' });
    expect(row(r, id)).toMatchObject({ readAt: null, answer: null });
  });

  it('a bad id or caller is bad-request', async () => {
    const r = await coordRig();
    expect((await read(r, 'x')).json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect((await read(r, '0')).json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect((await r.app.inject({ method: 'POST', url: '/api/doc-comments/1/read', headers: tokenHeaders, payload: { byId: 'lane-a-one' } }))
      .json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect((await r.app.inject({ method: 'GET', url: '/api/programmes/programme-a/doc-comments', headers: tokenHeaders }))
      .json()).toMatchObject({ ok: false, error: 'bad-request' });
  });

  it('through the real composition, dark and armed: the doors take the box token and attribution, never the sign-in', async () => {
    for (const dark of [true, false]) {
      const rig = await commentsServer(undefined, { dark, mailToken: TOKEN });
      try {
        const reg = path.join(rig.home, '.cc-sessions');
        mkdirSync(reg, { recursive: true });
        writeFileSync(path.join(reg, 'lane-a-one.uuid'), 'u-1\n');
        writeFileSync(path.join(reg, 'lane-a-one.wrapper'), 'lane-a\n');
        writeFileSync(path.join(reg, 'lane-a-one.workdir'), '/work/lane-a-one\n');
        rig.coord.db.exec(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
          VALUES ('programme-a', 'programme-a', 1, 'active', 'docs/superpowers/specs/${specOf('programme-a')}', 'project-a', 'lane-a-one', 'u-1')`);
        const id = seedComment(rig.coord, 'programme-a', 1);
        const listed = await rig.app.inject({ method: 'GET', url: '/api/programmes/programme-a/doc-comments?byId=lane-a-one&byUuid=u-1', headers: tokenHeaders });
        expect(listed.statusCode, `${dark ? 'dark' : 'armed'}: ${listed.body}`).toBe(200);
        const readRes = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: tokenHeaders, payload: caller() });
        expect(readRes.statusCode, readRes.body).toBe(200);
        expect((readRes.json() as DocCommentRead).envelope).toContain(TEXT);
        const answered = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tokenHeaders, payload: { ...caller(), text: 'Yes.' } });
        expect(answered.statusCode, answered.body).toBe(200);
        const stale = await rig.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/read`, headers: tokenHeaders, payload: caller('lane-a-one', 'u-9') });
        expect(stale.json()).toMatchObject({ ok: false, error: 'stale-uuid' });
      } finally {
        await rig.app.close();
      }
    }
  });

  it('a store that cannot be read answers unavailable, never not-yours', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    r.coord.db.exec('ALTER TABLE doc_comments RENAME TO doc_comments_gone');
    expect((await read(r, id)).json()).toMatchObject({ ok: false, error: 'unavailable' });
    expect((await list(r, 'programme-a')).json()).toMatchObject({ ok: false, error: 'unavailable' });
  });
});
