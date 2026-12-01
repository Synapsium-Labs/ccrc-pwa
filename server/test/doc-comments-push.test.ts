// A section comment's notice is record-only (spec 2026-11-30-docs-section-comments-design.md §6, S10; plan SC2.4; D-9226): the
// watcher's push lane (`watch.ts#pushNewMail`) records a `doc-comment:<id>` mail from `operator` and never pushes it, because the
// operator would be pushed about their own comment; another `operator` mail beside it still pushes. `shared/docComments.ts`'s
// `isDocCommentMail` is the one predicate. Over the real `FleetWatcher`, a real coord.db and a push stub. Fixtures: `lane-a` only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { docCommentNoticeBody, docCommentSubject, isDocCommentMail } from '../../shared/docComments.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { Runner } from '../src/exec.js';
import { NotifyLog } from '../src/notifylog.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { testDeps, withFakeClock } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';

const ID = 'lane-a-project-a';

describe('isDocCommentMail', () => {
  it('is a doc-comment:<id> subject from operator, and nothing else', () => {
    expect(isDocCommentMail({ fromId: 'operator', subject: docCommentSubject(17) })).toBe(true);
    expect(isDocCommentMail({ fromId: 'lane-a-one', subject: docCommentSubject(17) })).toBe(false);
    for (const subject of ['doc-comment:', 'doc-comment:0', 'doc-comment:17 more', 'doc-comment:x', 'Doc-comment:17', 're: doc-comment:17']) {
      expect(isDocCommentMail({ fromId: 'operator', subject }), subject).toBe(false);
    }
  });
});

describe('pushNewMail: a comment\'s notice is recorded and never pushed', () => {
  async function rig() {
    const home = mkTmp('ccrc-doc-comments-push-');
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    const run: Runner = async () => ({ ran: true, code: 1, stdout: '', stderr: '' });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const sent: { title: string; body: string; tag?: string }[] = [];
    const push = { notify: async (p: { title: string; body: string; tag?: string }) => { sent.push(p); } };
    const deps = { ...testDeps(home, run), coord, push, notifyLog: new NotifyLog(path.join(home, '.ccrc', 'notify.json')) } as unknown as Deps;
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000));
    await w.tick();
    writeFileSync(path.join(reg, `${ID}.uuid`), 'u-1\n');
    writeFileSync(path.join(reg, `${ID}.wrapper`), 'lane-a\n');
    writeFileSync(path.join(reg, `${ID}.workdir`), '/work/lane-a\n');
    return { coord, w, sent };
  }

  it('the notice is recorded on the feed and not pushed, while an ordinary operator mail beside it pushes', async () => {
    const { coord, w, sent } = await rig();
    const notice = coord.insertMail({ fromId: 'operator', fromUuid: 'operator', toId: ID, runId: null, kind: 'status',
      subject: docCommentSubject(17), body: docCommentNoticeBody(17, 'programme-a'), artifacts: [] });
    coord.queueDelivery(notice.id, ID, 'e');
    const other = coord.insertMail({ fromId: 'operator', fromUuid: 'operator', toId: ID, runId: null, kind: 'status',
      subject: 'ordinary operator news', body: 'b', artifacts: [] });
    coord.queueDelivery(other.id, ID, 'e');
    await w.tick();
    const bodies = sent.filter((p) => p.tag?.startsWith('mail-')).map((p) => p.body);
    expect(bodies, 'the control: the ordinary operator mail beside it is pushed, so the tick read both').toContain('ordinary operator news');
    expect(bodies).not.toContain(docCommentSubject(17));
    const feed = (coord.db.prepare("SELECT body FROM feed_events WHERE kind = 'mail'").all() as { body: string }[]).map((r) => r.body);
    expect(feed, 'the notice is recorded on the feed').toContain(docCommentSubject(17));
  }, 60_000);
});
