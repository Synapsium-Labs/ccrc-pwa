// The erase of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §9, retention's recommended
// default; plan SC2.5; D-9227): `docCommentsPolicy.ts#eraseDue` decides, `docCommentsStore.ts#eraseDueInTx` writes, and
// `docCommentsEraseLane.ts` runs one pass hourly from its `LANE_SCHEDULE` row. Clocked on `answeredAt`, or on the programme's
// `planEndAt` for an unanswered comment; never by age while the programme lives, or ended with no recorded end. Over a real
// coord.db in a fixture HOME. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DOC_COMMENT_RETENTION_MS, type DocCommittedPin } from '../../shared/docComments.js';
import { openCoordDb } from '../src/coord/db.js';
import { runDocCommentsEraseLane } from '../src/coord/docCommentsEraseLane.js';
import { eraseDue } from '../src/coord/docCommentsPolicy.js';
import { acceptComment, eraseDueInTx, textDigestOf } from '../src/coord/docCommentsStore.js';
import { CoordStore } from '../src/coord/store.js';
import { LANE_SCHEDULE } from '../src/laneSchedule.js';
import { mkTmp } from './tmpHelpers.js';

const SPEC = '2026-11-30-x-design.md';
const PIN: DocCommittedPin = { kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/remotes/origin/main', section: 'specs', path: SPEC };
const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_800_000_000_000;

const opened: CoordStore[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.db.close(); });

function store(): CoordStore {
  const c = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-doc-comments-erase-'), '.ccrc', 'coord.db')));
  c.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
    VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
  opened.push(c);
  return c;
}

/** One accepted comment at T0, through the store's own transaction. */
function comment(c: CoordStore, requestId = 'req-erase-00000001'): number {
  const text = 'Please say what the binding means.';
  const out = acceptComment(c.db, c, {
    requestId, key: { project: 'project-a', pin: PIN, section: { line: 3, lineEnd: 3, level: 2 }, actor: 'device-a 0123abcd', textDigest: textDigestOf(text) },
    actor: 'device-a 0123abcd', actorHash: 'h'.repeat(64), pin: PIN, section: { line: 3, lineEnd: 3, level: 2 }, label: 'The binding', text,
    query: { project: 'project-a', section: 'specs', path: SPEC, branch: 'main', defaultBranch: 'main' },
    owner: { programme: 'programme-a', binding: { session: 'lane-a-one', uuid: 'u-1' } }, recipient: { session: 'lane-a-one', uuid: 'u-1' }, now: T0,
  });
  if (out.kind !== 'accepted') throw new Error(`fixture: ${JSON.stringify(out)}`);
  return out.receipt.id;
}

const row = (c: CoordStore, id = 1) => c.db.prepare(`SELECT id, requestId, project, section, path, pinCommit, pinRef, line, lineEnd, level, label,
  text, textDigest, answer, answerDigest, program, sentTo, mailId, at, readAt, answeredAt, erasedAt FROM doc_comments WHERE id = ?`).get(id) as Record<string, unknown>;
const answer = (c: CoordStore, at: number) => c.db.prepare("UPDATE doc_comments SET answer = 'Yes.', answerDigest = ?, readAt = ?, answeredAt = ?")
  .run(textDigestOf('Yes.'), at, at);
const end = (c: CoordStore, at: number | null) => c.db.prepare("UPDATE programs SET state = 'done', planEnd = 'done', planEndAt = ? WHERE slug = 'programme-a'").run(at);

describe('eraseDue (L1)', () => {
  it('clocks an answered comment on answeredAt, an unanswered one on its ended programme\'s planEndAt, and nothing else', () => {
    const live = { state: 'active', planEndAt: null };
    expect(DOC_COMMENT_RETENTION_MS).toBe(90 * DAY);
    expect(eraseDue({ hasWords: true, answeredAt: T0, programme: live }, T0 + 90 * DAY)).toBe(true);
    expect(eraseDue({ hasWords: true, answeredAt: T0, programme: live }, T0 + 90 * DAY - 1)).toBe(false);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: live }, T0 + 9_000 * DAY)).toBe(false);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: { state: 'paused', planEndAt: null } }, T0 + 9_000 * DAY)).toBe(false);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: { state: 'done', planEndAt: T0 } }, T0 + 90 * DAY)).toBe(true);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: { state: 'abandoned', planEndAt: T0 } }, T0 + 90 * DAY)).toBe(true);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: { state: 'done', planEndAt: T0 } }, T0 + 90 * DAY - 1)).toBe(false);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: { state: 'done', planEndAt: null } }, T0 + 9_000 * DAY)).toBe(false);
    expect(eraseDue({ hasWords: true, answeredAt: null, programme: null }, T0 + 9_000 * DAY)).toBe(false);
    expect(eraseDue({ hasWords: false, answeredAt: T0, programme: live }, T0 + 9_000 * DAY)).toBe(false);
  });
});

describe('one erase pass over the store', () => {
  it('answered 90 days ago: erased, keeping the ids, pin, lines, label and times, and dropping the words, the answer and both digests', () => {
    const c = store();
    comment(c);
    answer(c, T0 + DAY);
    const before = row(c);
    expect(eraseDueInTx(c.db, T0 + DAY + 90 * DAY - 1)).toEqual({ ok: true, erased: 0 });
    expect(eraseDueInTx(c.db, T0 + DAY + 90 * DAY)).toEqual({ ok: true, erased: 1 });
    expect(row(c)).toEqual({ ...before, text: null, textDigest: null, answer: null, answerDigest: null, erasedAt: T0 + DAY + 90 * DAY });
  });

  it('unanswered on a live programme: never erased, however old', () => {
    const c = store();
    comment(c);
    expect(eraseDueInTx(c.db, T0 + 9_000 * DAY)).toEqual({ ok: true, erased: 0 });
    expect(row(c).text).toBe('Please say what the binding means.');
  });

  it('unanswered, its programme ended 90 days ago: erased', () => {
    const c = store();
    comment(c);
    end(c, T0 + DAY);
    expect(eraseDueInTx(c.db, T0 + DAY + 90 * DAY - 1)).toEqual({ ok: true, erased: 0 });
    expect(eraseDueInTx(c.db, T0 + DAY + 90 * DAY)).toEqual({ ok: true, erased: 1 });
    expect(row(c)).toMatchObject({ text: null, textDigest: null, erasedAt: T0 + DAY + 90 * DAY });
  });

  it('ended with no planEndAt (an older end the migration kept): never erased by age', () => {
    const c = store();
    comment(c);
    end(c, null);
    expect(eraseDueInTx(c.db, T0 + 9_000 * DAY)).toEqual({ ok: true, erased: 0 });
  });

  it('a reopen clears planEndAt, and the pending erase stops', () => {
    const c = store();
    comment(c);
    end(c, T0 + DAY);
    c.db.exec("UPDATE programs SET state = 'active', planEnd = NULL, planEndWhy = NULL, planEndAt = NULL WHERE slug = 'programme-a'");
    expect(eraseDueInTx(c.db, T0 + DAY + 90 * DAY)).toEqual({ ok: true, erased: 0 });
    expect(row(c).text).toBe('Please say what the binding means.');
  });

  it('a restored row past the age (its words back, erasedAt unset) is erased again on the next pass', () => {
    const c = store();
    comment(c);
    answer(c, T0);
    expect(eraseDueInTx(c.db, T0 + 90 * DAY)).toEqual({ ok: true, erased: 1 });
    // A restore of a snapshot taken before the erase brings the words and the digests back, with no erasedAt.
    c.db.prepare("UPDATE doc_comments SET text = 'Please say what the binding means.', textDigest = ?, answer = 'Yes.', answerDigest = ?, erasedAt = NULL")
      .run(textDigestOf('Please say what the binding means.'), textDigestOf('Yes.'));
    expect(eraseDueInTx(c.db, T0 + 91 * DAY)).toEqual({ ok: true, erased: 1 });
    expect(row(c)).toMatchObject({ text: null, textDigest: null, answer: null, answerDigest: null, erasedAt: T0 + 91 * DAY });
    expect(eraseDueInTx(c.db, T0 + 92 * DAY), 'an erased row with no words is not erased twice').toEqual({ ok: true, erased: 0 });
  });

  it('only due rows are touched in a pass of several', () => {
    const c = store();
    comment(c, 'req-erase-00000001');
    comment(c, 'req-erase-00000002');
    c.db.prepare("UPDATE doc_comments SET answer = 'Yes.', answerDigest = 'd', answeredAt = ? WHERE id = 1").run(T0);
    expect(eraseDueInTx(c.db, T0 + 90 * DAY)).toEqual({ ok: true, erased: 1 });
    expect([row(c, 1).text, row(c, 2).text]).toEqual([null, 'Please say what the binding means.']);
  });

  it('an unreadable store erases nothing', () => {
    const c = store();
    comment(c);
    c.db.exec('ALTER TABLE doc_comments RENAME TO doc_comments_gone');
    expect(eraseDueInTx(c.db, T0 + 9_000 * DAY)).toEqual({ ok: false });
  });
});

describe('the lane', () => {
  it('one pass asks the store at the wall clock and answers how many it erased', () => {
    const asked: number[] = [];
    const logs: string[] = [];
    const n = runDocCommentsEraseLane({ store: { eraseDue: (now) => { asked.push(now); return { ok: true, erased: 2 }; } },
      clock: { wall: () => 42 }, log: (l) => logs.push(l) });
    expect([n, asked, logs]).toEqual([2, [42], []]);
  });

  it('an unreadable store erases nothing and logs one line, with no words', () => {
    const logs: string[] = [];
    expect(runDocCommentsEraseLane({ store: { eraseDue: () => ({ ok: false }) }, clock: { wall: () => 42 }, log: (l) => logs.push(l) })).toBe(0);
    expect(logs).toEqual(['ccrc-server: the doc comments erase lane erased nothing: the store could not be read']);
  });

  it('its LANE_SCHEDULE row runs hourly, one pass at a time, on the monotonic throttle, and names its warning', () => {
    expect(LANE_SCHEDULE.find((r) => r.name === 'docCommentsErase')).toEqual({
      name: 'docCommentsErase', cadenceMs: 3_600_000, clock: 'mono', flight: 'skip',
      warnKey: 'ccrc-server: the doc comments erase lane failed', derivedFrom: null,
    });
  });
});
