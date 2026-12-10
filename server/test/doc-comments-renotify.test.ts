// Notify the coordinator now (spec 2026-11-30-docs-section-comments-design.md §7's hand-over, Figure 3; plan SC3.4):
// `POST /api/doc-comments/:id/renotify`, a reader door behind the account gate. It queues one record-only notice to the CURRENT
// coordinator of a comment still Queued, and replaces `sentTo`, `sentToUuid`, `mailId` and `notifiedAt`; it replays with no mail
// when that session and uuid already had the notice; a Read comment is `not-queued` and an unknown id `not-found`; every
// recipient refusal of the destination read applies. Over a bare Fastify with the store file's real functions over a real
// coord.db; the gate and the registry reading are fakes the cases steer. Fixtures: `project-a`, `programme-a`, `lane-a` only.
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { isDocCommentMail, type DocCommittedPin } from '../../shared/docComments.js';
import type { CoordinatorRegistryReading } from '../../shared/programmeLifecycle.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { createAccountGate, type AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { openCoordDb } from '../src/coord/db.js';
import { registerDocCommentsRoutes } from '../src/coord/docCommentsRoutes.js';
import {
  acceptComment, eraseDueInTx, markReadInTx, notifyFactsOf, notifyInTx, programmeFactsOf, textDigestOf, type DocCommentAccept,
} from '../src/coord/docCommentsStore.js';
import { CoordStore } from '../src/coord/store.js';
import { mkTmp } from './tmpHelpers.js';

const SPEC = '2026-11-30-x-design.md';
const NOW = 1_800_000_000_000;
const PIN: DocCommittedPin = { kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/remotes/origin/main', section: 'specs', path: SPEC };

interface World { signedIn: boolean; dark: boolean; reading: CoordinatorRegistryReading; duringReading?: () => void; now: number }
interface Rig { app: FastifyInstance; coord: CoordStore; world: World }
const rigs: Rig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) { await r.app.close(); r.coord.db.close(); } });

const present = (uuid: string | null): CoordinatorRegistryReading => ({ kind: 'present', uuid, archived: false, carrying: false });

function gateOf(world: World): AccountGate {
  const dark = createAccountGate({
    enabled: false, origin: 'https://console.example', sessionAuth: () => ({ allow: false, verdict: 'no-cookie' } as never),
    fleetState: () => undefined, stepUp: { requireRecentAssertion: () => () => false },
  });
  return (req, reply, ask) => {
    if (world.dark) return dark(req, reply, ask);
    if (!world.signedIn) { void reply.code(401).send({ ok: false, error: 'unauthenticated' }); return { pass: false }; }
    return { pass: true, actor: gateActorOf('device-a', 'a'.repeat(64)), sessionIdHash: 'a'.repeat(64) };
  };
}

/** `programme-a`, live, pinning the spec, led by `lane-a-one` (`u-1`), with one Queued comment sent to it. */
async function rig(): Promise<Rig & { id: number }> {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-doc-comments-renotify-'), '.ccrc', 'coord.db')));
  coord.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
    VALUES ('programme-a', 'programme-a', 1, 'active', ?, 'project-a', 'lane-a-one', 'u-1')`).run(`docs/superpowers/specs/${SPEC}`);
  const section = { line: 3, lineEnd: 3, level: 2 };
  const a: DocCommentAccept = {
    requestId: 'req-0000000000000001', key: { project: 'project-a', pin: PIN, section, actor: 'device-a 0', textDigest: textDigestOf('Words.') },
    actor: 'device-a 0', pin: PIN, section, label: 'The binding', text: 'Words.',
    query: { project: 'project-a', section: 'specs', path: SPEC, branch: 'main', defaultBranch: 'main' },
    owner: { programme: 'programme-a', binding: { session: 'lane-a-one', uuid: 'u-1' } }, recipient: { session: 'lane-a-one', uuid: 'u-1' }, now: NOW,
  };
  const out = acceptComment(coord.db, coord, a);
  if (out.kind !== 'accepted') throw new Error('fixture: seed refused');
  const world: World = { signedIn: true, dark: false, reading: present('u-1'), now: NOW + 100 };
  const app = Fastify({ logger: false });
  registerDocCommentsRoutes(app, {
    gate: gateOf(world),
    docsIndex: async () => { throw new Error('Notify reads no index'); },
    ownerFacts: () => { throw new Error('Notify asks no ties'); },
    coordinatorReading: async () => { world.duringReading?.(); return world.reading; },
    pinnedRead: { read: async () => { throw new Error('Notify reads no document'); } },
    replayOf: () => { throw new Error('Notify replays no send'); },
    accept: () => { throw new Error('Notify stores no comment'); },
    list: () => { throw new Error('Notify lists nothing'); },
    notifyFacts: (id) => notifyFactsOf(coord.db, id),
    programmeFacts: (slug) => programmeFactsOf(coord.db, slug),
    renotify: (n) => notifyInTx(coord.db, coord, n),
    now: () => world.now,
  });
  await app.ready();
  const r = { app, coord, world, id: out.receipt.id };
  rigs.push(r);
  return r;
}

const notify = (r: Rig, id: number | string) => r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/renotify` });
const mails = (r: Rig) => r.coord.db.prepare('SELECT id, fromId, toId, kind, subject, body, runId FROM mail ORDER BY id').all() as
  { id: number; fromId: string; toId: string; kind: string; subject: string; body: string; runId: number | null }[];
const sent = (r: Rig, id: number) => r.coord.db.prepare('SELECT sentTo, sentToUuid, mailId, notifiedAt FROM doc_comments WHERE id = ?').get(id);
const handOver = (r: Rig) => {
  r.coord.db.exec("UPDATE programs SET coordinator = 'lane-a-three', coordinatorUuid = 'u-3' WHERE slug = 'programme-a'");
  r.world.reading = present('u-3');
};

describe('Notify after a hand-over: one record-only notice to the heir', () => {
  it('queues one notice from operator to the heir and replaces sentTo, sentToUuid, mailId and notifiedAt', async () => {
    const r = await rig();
    handOver(r);
    const res = await notify(r, r.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ ok: true, id: r.id, sentTo: 'lane-a-three', notifiedAt: NOW + 100, replay: false });
    const m = mails(r);
    expect(m).toHaveLength(2);
    expect(m[1]).toMatchObject({ fromId: 'operator', toId: 'lane-a-three', kind: 'status', runId: null, subject: `doc-comment:${r.id}`,
      body: `Doc comment ${r.id} for programme-a: read it with ccrc-api comments read ${r.id}` });
    expect(isDocCommentMail(m[1]!)).toBe(true);
    expect(sent(r, r.id)).toEqual({ sentTo: 'lane-a-three', sentToUuid: 'u-3', mailId: m[1]!.id, notifiedAt: NOW + 100 });
  });

  it('a second Notify is a replay with no mail, and so is a Notify to the coordinator already notified', async () => {
    const r = await rig();
    expect((await notify(r, r.id)).json()).toEqual({ ok: true, id: r.id, sentTo: 'lane-a-one', notifiedAt: NOW, replay: true });
    expect(mails(r)).toHaveLength(1);
    handOver(r);
    await notify(r, r.id);
    r.world.now = NOW + 200;
    expect((await notify(r, r.id)).json()).toEqual({ ok: true, id: r.id, sentTo: 'lane-a-three', notifiedAt: NOW + 100, replay: true });
    expect(mails(r)).toHaveLength(2);
  });

  it('a new incarnation of the same session (another uuid) is notified once', async () => {
    const r = await rig();
    r.coord.db.exec("UPDATE programs SET coordinatorUuid = NULL WHERE slug = 'programme-a'");
    r.world.reading = present('u-1b');
    expect((await notify(r, r.id)).json()).toMatchObject({ ok: true, sentTo: 'lane-a-one', replay: false });
    expect((await notify(r, r.id)).json()).toMatchObject({ ok: true, replay: true });
    expect(mails(r)).toHaveLength(2);
    expect(sent(r, r.id)).toMatchObject({ sentTo: 'lane-a-one', sentToUuid: 'u-1b' });
  });
});

describe('Notify refuses, with nothing queued', () => {
  it('a Read comment is not-queued, an answered one too, and an unknown id is not-found', async () => {
    const r = await rig();
    r.coord.db.exec(`UPDATE doc_comments SET readAt = ${NOW + 1}, readBy = 'lane-a-one' WHERE id = ${r.id}`);
    handOver(r);
    const read = await notify(r, r.id);
    expect(read.statusCode).toBe(REFUSAL_STATUS['not-queued']);
    expect(read.json()).toMatchObject({ ok: false, error: 'not-queued' });
    r.coord.db.exec(`UPDATE doc_comments SET readAt = NULL, readBy = NULL, answer = 'x', answeredAt = ${NOW + 2} WHERE id = ${r.id}`);
    expect((await notify(r, r.id)).json()).toMatchObject({ ok: false, error: 'not-queued' });
    const unknown = await notify(r, 9999);
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ ok: false, error: 'not-found' });
    expect((await notify(r, 'x')).json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect(mails(r)).toHaveLength(1);
  });

  it('an erased comment is not-queued, whether never read, read by the coordinator after the erase, or erased after a hand-over: '
    + 'no mail, and sentTo, mailId and notifiedAt stay (D-9284, review 4781 F1)', async () => {
    // Erased the way it is reachable: the programme ended, ninety days passed and the erase ran, then it was reopened.
    const erase = (r: Rig) => {
      r.coord.db.prepare("UPDATE programs SET state = 'done', planEndAt = ? WHERE slug = 'programme-a'").run(NOW);
      expect(eraseDueInTx(r.coord.db, NOW + 91 * 86_400_000)).toEqual({ ok: true, erased: 1 });
      r.coord.db.exec("UPDATE programs SET state = 'active', planEndAt = NULL WHERE slug = 'programme-a'");
    };
    const refusedWithNothingMoved = async (r: Rig & { id: number }) => {
      const before = { mails: mails(r), sent: sent(r, r.id) };
      const res = await notify(r, r.id);
      expect(res.statusCode).toBe(REFUSAL_STATUS['not-queued']);
      expect(res.json()).toMatchObject({ ok: false, error: 'not-queued' });
      expect(mails(r)).toEqual(before.mails);
      expect(sent(r, r.id)).toEqual(before.sent);
    };
    const neverRead = await rig();
    erase(neverRead);
    handOver(neverRead);
    await refusedWithNothingMoved(neverRead);

    const readAfter = await rig();
    erase(readAfter);
    markReadInTx(readAfter.coord.db, readAfter.id, 'lane-a-one', NOW + 92 * 86_400_000);
    expect((readAfter.coord.db.prepare('SELECT readAt FROM doc_comments WHERE id = ?').get(readAfter.id) as { readAt: number | null }).readAt,
      'a read of an erased comment stamps nothing').toBeNull();
    handOver(readAfter);
    await refusedWithNothingMoved(readAfter);

    const afterHandOver = await rig();
    handOver(afterHandOver);
    erase(afterHandOver);
    await refusedWithNothingMoved(afterHandOver);
  });

  it('a comment Read after the door\'s own check is refused not-queued inside the transaction, with nothing queued (review 4591 F11c)',
    async () => {
      // The door asks `queuedVerdict` first, then reads the registry; the comment is Read during that reading, so only the
      // transaction's own re-read (`notifyInTx`'s `renotifyVerdict`) can refuse it.
      const r = await rig();
      handOver(r);
      r.world.duringReading = () => {
        r.coord.db.exec(`UPDATE doc_comments SET readAt = ${NOW + 1}, readBy = 'lane-a-one' WHERE id = ${r.id}`);
      };
      const res = await notify(r, r.id);
      expect(res.statusCode).toBe(REFUSAL_STATUS['not-queued']);
      expect(res.json()).toMatchObject({ ok: false, error: 'not-queued' });
      expect(mails(r)).toHaveLength(1);
      expect(sent(r, r.id)).toMatchObject({ sentTo: 'lane-a-one' });
    });

  it('a comment erased after the door\'s own check is refused not-queued inside the transaction, with nothing queued (review 4805 F1)',
    async () => {
      // The door asks `queuedVerdict` first, then reads the registry; the comment is erased during that reading (the programme
      // ended, ninety days passed, the erase ran, the programme was reopened), so only the transaction's own re-read
      // (`notifyInTx`'s `renotifyVerdict`) can refuse it. The programme was handed over first, so the door would notify otherwise.
      const r = await rig();
      handOver(r);
      r.world.duringReading = () => {
        r.coord.db.prepare("UPDATE programs SET state = 'done', planEndAt = ? WHERE slug = 'programme-a'").run(NOW);
        expect(eraseDueInTx(r.coord.db, NOW + 91 * 86_400_000)).toEqual({ ok: true, erased: 1 });
        r.coord.db.exec("UPDATE programs SET state = 'active', planEndAt = NULL WHERE slug = 'programme-a'");
      };
      const before = { mails: mails(r), sent: sent(r, r.id) };
      const res = await notify(r, r.id);
      expect(res.statusCode).toBe(REFUSAL_STATUS['not-queued']);
      expect(res.json()).toMatchObject({ ok: false, error: 'not-queued' });
      expect(mails(r)).toEqual(before.mails);
      expect(mails(r)).toHaveLength(1);
      expect(sent(r, r.id)).toEqual(before.sent);
      expect(sent(r, r.id)).toEqual({ sentTo: 'lane-a-one', sentToUuid: 'u-1', mailId: before.mails[0]!.id, notifiedAt: NOW });
    });

  it('every recipient refusal of the destination read applies', async () => {
    const cases: [string, (r: Rig) => void, string][] = [
      ['an ended programme', (r) => r.coord.db.exec("UPDATE programs SET state = 'done', planEnd = 'done', coordinator = NULL, coordinatorUuid = NULL WHERE slug = 'programme-a'"), 'programme-ended'],
      ['a placeholder', (r) => r.coord.db.exec("UPDATE programs SET placeholder = 'open' WHERE slug = 'programme-a'"), 'programme-provisional'],
      ['no binding', (r) => r.coord.db.exec("UPDATE programs SET coordinator = NULL, coordinatorUuid = NULL WHERE slug = 'programme-a'"), 'no-coordinator'],
      ['a stored uuid other than the registry\'s', (r) => { r.world.reading = present('u-9'); }, 'no-coordinator'],
      ['an unreadable registry', (r) => { r.world.reading = { kind: 'unreadable' }; }, 'coordinator-unmeasured'],
      ['no readable uuid', (r) => { r.world.reading = present(null); }, 'coordinator-unmeasured'],
    ];
    for (const [name, arrange, word] of cases) {
      const r = await rig();
      arrange(r);
      const res = await notify(r, r.id);
      expect(res.json(), name).toMatchObject({ ok: false, error: word });
      expect(res.statusCode, name).toBe(REFUSAL_STATUS[word as keyof typeof REFUSAL_STATUS]);
      expect(mails(r), name).toHaveLength(1);
    }
  });

  it('a binding that moved during the registry reading is owner-changed, with nothing queued', async () => {
    const r = await rig();
    handOver(r);
    r.world.duringReading = () => { r.coord.db.exec("UPDATE programs SET coordinator = 'lane-a-four', coordinatorUuid = 'u-4' WHERE slug = 'programme-a'"); };
    expect((await notify(r, r.id)).json()).toMatchObject({ ok: false, error: 'owner-changed' });
    expect(mails(r)).toHaveLength(1);
    expect(sent(r, r.id)).toMatchObject({ sentTo: 'lane-a-one' });
  });

  it('dark answers auth-off, and unsigned unauthenticated, before anything is read', async () => {
    const r = await rig();
    handOver(r);
    r.world.dark = true;
    const dark = await notify(r, r.id);
    expect(dark.statusCode).toBe(501);
    expect(dark.json()).toMatchObject({ ok: false, error: 'auth-off' });
    r.world.dark = false;
    r.world.signedIn = false;
    expect((await notify(r, r.id)).statusCode).toBe(401);
    expect(mails(r)).toHaveLength(1);
  });
});
