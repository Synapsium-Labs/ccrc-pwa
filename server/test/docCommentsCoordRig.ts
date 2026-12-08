// The coordinator's side of comments on a document section (spec 2026-11-30-docs-section-comments-design.md §7; plan SC3.1 to
// SC3.4), over a bare Fastify: a real coord.db in a fixture HOME with two live programmes, the store file's real functions bound
// as `server.ts#buildServer` binds them, and fakes the cases steer for the box token's value, attribution, the registry reading
// and the notice sink. Fixtures: `project-a`, `programme-a`, `programme-b`, `lane-a` only.
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DocCommittedPin } from '../../shared/docComments.js';
import type { CoordinatorRegistryReading } from '../../shared/programmeLifecycle.js';
import { openCoordDb } from '../src/coord/db.js';
import { registerDocCommentsCoordRoutes } from '../src/coord/docCommentsCoordRoutes.js';
import type { DocOwnerQuery } from '../src/coord/docCommentsPolicy.js';
import {
  acceptComment, answerInTx, coordCommentOf, coordListOf, markReadInTx, textDigestOf, type DocCommentAccept,
} from '../src/coord/docCommentsStore.js';
import type { AttributionRead } from '../src/coord/openRun.js';
import { CoordStore } from '../src/coord/store.js';
import type { NoticeMode, NoticeRecord } from '../src/notice.js';
import { mkTmp } from './tmpHelpers.js';

export const TOKEN = 'box-token-fixture-0123456789';
export const NOW = 1_800_000_000_000;
export const TEXT = 'Please say what the binding means.';
export const LABEL = 'The binding';

/** The spec each programme pins, so a seeded comment's spec tie names that programme. */
export const specOf = (programme: string): string => `2026-11-30-${programme}-design.md`;

/** A fresh store: `programme-a` led by `lane-a-one` (uuid `u-1`), `programme-b` by `lane-a-two` (`u-2`), both live in `project-a`. */
export function seededStore(): CoordStore {
  const c = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-doc-comments-coord-'), '.ccrc', 'coord.db')));
  const add = c.db.prepare(`INSERT INTO programs (slug, title, createdAt, state, specPath, homeProject, coordinator, coordinatorUuid)
    VALUES (?, ?, 1, 'active', ?, 'project-a', ?, ?)`);
  add.run('programme-a', 'programme-a', `docs/superpowers/specs/${specOf('programme-a')}`, 'lane-a-one', 'u-1');
  add.run('programme-b', 'programme-b', `docs/superpowers/specs/${specOf('programme-b')}`, 'lane-a-two', 'u-2');
  return c;
}

/** One accepted comment of `programme` (through the one writer's transaction), sent to its coordinator; answers its id. */
export function seedComment(c: CoordStore, programme: 'programme-a' | 'programme-b', n: number, over: { text?: string; label?: string; at?: number } = {}): number {
  const text = over.text ?? TEXT;
  const pin: DocCommittedPin = { kind: 'committed', commit: 'c'.repeat(40), servedRef: 'refs/remotes/origin/main', section: 'specs', path: specOf(programme) };
  const query: DocOwnerQuery = { project: 'project-a', section: 'specs', path: specOf(programme), branch: 'main', defaultBranch: 'main' };
  const session = programme === 'programme-a' ? 'lane-a-one' : 'lane-a-two';
  const uuid = programme === 'programme-a' ? 'u-1' : 'u-2';
  const section = { line: 3, lineEnd: 3, level: 2 };
  const a: DocCommentAccept = {
    requestId: `req-${programme}-${String(n).padStart(8, '0')}`,
    key: { project: 'project-a', pin, section, actor: 'device-a 0123abcd', textDigest: textDigestOf(text) },
    actor: 'device-a 0123abcd', pin, section, label: over.label ?? LABEL, text, query,
    owner: { programme, binding: { session, uuid } }, recipient: { session, uuid }, now: over.at ?? NOW,
  };
  const out = acceptComment(c.db, c, a);
  if (out.kind !== 'accepted') throw new Error(`fixture: seed refused ${JSON.stringify(out)}`);
  return out.receipt.id;
}

/** What a case steers. */
export interface CoordWorld {
  attribution: AttributionRead;
  reading: CoordinatorRegistryReading;
  now: number;
}

export interface CoordRig {
  app: FastifyInstance;
  coord: CoordStore;
  world: CoordWorld;
  notices: { event: NoticeRecord; mode: NoticeMode }[];
}

const rigs: CoordRig[] = [];
/** Close every rig a case opened (each test file's `afterEach`). */
export async function closeCoordRigs(): Promise<void> {
  for (const r of rigs.splice(0)) { await r.app.close(); r.coord.db.close(); }
}

/** The coordinator's three doors over `seededStore()`, bound as the composition binds them. */
export async function coordRig(c: CoordStore = seededStore()): Promise<CoordRig> {
  const world: CoordWorld = { attribution: { ok: true }, reading: { kind: 'present', uuid: 'u-1', archived: false, carrying: false }, now: NOW };
  const notices: CoordRig['notices'] = [];
  const app = Fastify({ logger: false });
  registerDocCommentsCoordRoutes(app, {
    mailToken: () => TOKEN,
    attribute: async () => world.attribution,
    claimsProgramme: (session, programme, uuid) => c.claimsProgramme(session, programme, uuid),
    list: (programme) => coordListOf(c.db, programme),
    comment: (id) => coordCommentOf(c.db, id),
    markRead: (id, by, now) => markReadInTx(c.db, id, by, now),
    answer: (a) => answerInTx(c.db, a),
    notice: (event, mode) => { notices.push({ event, mode }); return { recorded: true, archived: 'none' }; },
    now: () => world.now,
  });
  await app.ready();
  const rig: CoordRig = { app, coord: c, world, notices };
  rigs.push(rig);
  return rig;
}

/** The box token header, and the caller's pair as the client sends it. */
export const tokenHeaders = { 'x-ccrc-mail-token': TOKEN, 'content-type': 'application/json' };
export const caller = (byId = 'lane-a-one', byUuid = 'u-1') => ({ byId, byUuid });
