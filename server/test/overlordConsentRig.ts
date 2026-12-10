// The rig of the start consent's route tests (auto-start PR 1, Tasks 6, 7 and 13): the Overlord doors over a real `CoordStore` on
// a migrated coord db in a fixture directory, a FAKE gate (pass, `auth-off` or `step-up-required`), a body that answers every
// call `ok` and records it, a fake authority journal that records every move, and the fake clock and entropy. Never the live HOME.
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerOverlordRoutes, type OverlordBody, type OverlordRouteDeps } from '../src/coord/overlordRoutes.js';
import { DESIGNATE_LANES } from '../src/coord/overlordDesignation.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend, AuthorityAppendError } from '../src/coord/overlordAuthorityJournal.js';
import type { OverlordAuthorityMove } from '../src/coord/overlordAuthority.js';
import type { AccountGate, AccountGateAsk } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { refuseRoute } from '../src/refuse.js';
import { DESIGNATE_CCD_WORDS } from '../../shared/overlord-designation.js';
import { fakeTime } from './fakeTime.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { mkTmp } from './tmpHelpers.js';

export const IDENTITY = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) });
/** The operator's actor as the doors mint it from the fake gate's actor. */
export const OPERATOR = IDENTITY.operator(gateActorOf('device-a', 'abcdef0123456789'));
export const GEN = '11111111-2222-3333-4444-555555555555';

export type GateMode = 'pass' | 'auth-off' | 'step-up-required';
export interface FakeGate extends AccountGate { asks: AccountGateAsk[]; mode: GateMode }
function fakeGate(): FakeGate {
  const g = ((_req, reply, ask) => {
    g.asks.push(ask);
    if (g.mode !== 'pass') { void refuseRoute(reply, g.mode); return { pass: false }; }
    // The fake's step-up is always fresh; a test that needs it absent sets `step-up-required`.
    return { pass: true, actor: gateActorOf('device-a', 'abcdef0123456789'), sessionIdHash: 'abcdef0123456789' };
  }) as FakeGate;
  g.asks = [];
  g.mode = 'pass';
  return g;
}

export interface FakeJournal extends AuthorityAppender { seen: OverlordAuthorityMove[]; refuse: AuthorityAppendError | null }
function fakeJournal(): FakeJournal {
  const j: FakeJournal = {
    seen: [], refuse: null,
    appendInTx(_db, entry): AuthorityAppend {
      j.seen.push(entry);
      return j.refuse === null ? ({ ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend) : { ok: false, error: j.refuse, detail: `refused: ${j.refuse}` };
    },
  };
  return j;
}

/** A body every call of which answers `ok`, recording the operation's name. */
function okBody(log: string[]): OverlordBody {
  const ok = async () => ({ ok: true }) as const;
  return {
    ensureProject: async () => { log.push('ensureProject'); return { ok: true }; },
    create: async () => { log.push('create'); return { ok: true, generation: GEN }; },
    writeSet: async () => { log.push('writeSet'); return { ok: true }; },
    writeClass: async () => { log.push('writeClass'); return { ok: true }; },
    clearProfile: async () => { log.push('clearProfile'); return { ok: true }; },
    poolAnswer: async () => { log.push('poolAnswer'); return { kind: 'unmeasured', detail: 'not asked here' } as unknown as Awaited<ReturnType<OverlordBody['poolAnswer']>>; },
    keepAwake: async (_id, state) => { log.push(`keepAwake-${state}`); return { ok: true, foreign: [] }; },
    ensure: async () => { log.push('ensure'); return ok(); },
    stop: async () => { log.push('stop'); return { ok: true, absent: false }; },
  };
}

export interface ConsentRig {
  app: FastifyInstance; db: DatabaseSync; coord: CoordStore; gate: FakeGate; journal: FakeJournal; body: string[];
  serialRuns: { n: number }; close(): Promise<void>;
}

let template: string | null = null;
/** One migrated coord db, made once per test file and copied for each rig (each fresh `openCoordDb` costs fsyncs). */
function templateDb(): string {
  if (template === null) {
    template = path.join(mkTmp('ccrc-consent-rig-template-'), 'coord.db');
    openCoordDb(template).close();
  }
  return template;
}

export async function consentRig(): Promise<ConsentRig> {
  const dir = path.join(mkTmp('ccrc-consent-rig-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(templateDb(), path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  const coord = new CoordStore(db);
  for (const lane of DESIGNATE_LANES) coord.setLaneArm(lane, 'live', 1);
  const gate = fakeGate(); const journal = fakeJournal(); const log: string[] = [];
  const time = fakeTime();
  const serialRuns = { n: 0 };
  let tail: Promise<unknown> = Promise.resolve();
  const serial: OverlordRouteDeps['serial'] = (fn) => { serialRuns.n += 1; const run = tail.then(fn, fn); tail = run.catch(() => undefined); return run; };
  const app = Fastify({ logger: false });
  registerOverlordRoutes(app, {
    gate, identity: IDENTITY, serial, coord, journal, body: okBody(log),
    host: { deliver: async () => ({ kind: 'sent' }) } as unknown as OverlordRouteDeps['host'],
    clock: time.ports.clock, entropy: time.ports.entropy, dec: () => null,
    facts: {
      ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed', roster: () => ROSTER,
      limits: async () => Object.fromEntries(['lane-a', 'lane-b', 'lane-c'].map((id) => [id, limit()])),
      shares: async () => ({ kind: 'absent' }), authority: () => ({ kind: 'coherent' }),
    },
  });
  await app.ready();
  return {
    app, db, coord, gate, journal, body: log, serialRuns,
    close: async () => { await app.close(); try { db.close(); } catch { /* already closed */ } },
  };
}

export const consentRow = (r: ConsentRig): Record<string, unknown> | undefined =>
  r.db.prepare('SELECT * FROM overlord_consent').get() as Record<string, unknown> | undefined;
export const consentMoves = (r: ConsentRig): OverlordAuthorityMove[] => r.journal.seen.filter((m) => m.kind === 'authority-consent');
