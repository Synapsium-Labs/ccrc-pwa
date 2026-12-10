// Every other widening refuses the start consent's actor (Overlord spec §3.2.1, C83; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 12). With a STANDING consent actor (the consent on, the guard
// coherent): the rung up, a latch clear, the class to `fable`, a set widened and Confirm the restore's writers each refuse it and
// write nothing. The lane-arm card's and the coordinator's deciders take no actor, so their doors are pinned never to ask the
// identity port for it. The decision-model gate rows, grants and kinds are refused by reach: the census
// (`single-definition/overlord-consent-census.test.ts`, D-9294).
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyDesignationRestoreInTx, designatePending, goLive, setAccountSet, setModelClass, type AuthorityAppender,
} from '../src/coord/overlordDesignationStore.js';
import { clearLatchInTx, raiseLatchInTx, setRungInTx } from '../src/coord/overlordLadderStore.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt } from '../src/coord/overlordAuthorityJournal.js';
import { OverlordAuthorityGuard } from '../src/coord/overlordAuthorityGuard.js';
import { applyConsentRestoreInTx, consentRead, setConsent } from '../src/coord/overlordConsentStore.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const SET = { pools: ['pool-a'], untagged: false };
const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-consent-refusals-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

/** A db with a live designation on `opus` over SET, the rung braked to `off`, a latch standing, and the consent `on`; the
 *  consent actor minted from it. */
function standing() {
  const dir = path.join(mkTmp('ccrc-consent-refusals-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  let journal!: OverlordAuthorityJournal;
  const guard = new OverlordAuthorityGuard({ healTornTail: () => journal.healTornTail(db), measure: () => journal.measure(db) });
  journal = new OverlordAuthorityJournal(overlordAuthorityFileAt(dir), { clock: fakeTime({ wallMs: NOW }).ports.clock }, guard);
  guard.bootVerdict(journal.measure(db));
  const id = attributionIdentity({
    attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    consent: () => ({ read: consentRead(db), authority: guard.state() }),
  });
  const operator = id.operator(gateActorOf('operator-a', '0123456789abcdef'));
  expect(designatePending(db, journal, { sessionId: 'overlord-quiet-otter', deadlineAt: NOW + 60_000, model: 'opus', accountPools: SET, actor: operator, at: NOW, opKey: 'op-d' }))
    .toEqual({ ok: true, changed: true });
  expect(goLive(db, journal, 'overlord-quiet-otter', '11111111-2222-3333-4444-555555555555', NOW + 1)).toMatchObject({ ok: true });
  expect(tx(db, () => setRungInTx(db, journal, { from: 'chat', to: 'off', actor: operator, at: NOW, opKey: 'op-rung' }))).toMatchObject({ ok: true });
  expect(tx(db, () => raiseLatchInTx(db, journal, { cause: 'shared-user', cap: 'off', detail: 'why', raisedBy: operator, at: NOW, opKey: 'op-latch' }))).toMatchObject({ ok: true });
  expect(setConsent(db, journal, { write: { act: 'write', state: 'on', values: { opKey: 'op-consent', model: 'opus', accountPools: SET, lanes: ['continuity'] } }, actor: operator, at: NOW }))
    .toMatchObject({ ok: true });
  const actor = id.consent();
  expect(actor).not.toBeNull();
  const snapshot = (): unknown => ['overlord_designation', 'overlord_ladder', 'overlord_latches', 'overlord_consent']
    .map((t) => db.prepare(`SELECT * FROM ${t}`).all());
  return { db, journal: journal as AuthorityAppender, actor: actor!, snapshot };
}

describe('every other widening refuses a standing consent actor, writing nothing (Task 12)', () => {
  it('the rung up', () => {
    const s = standing();
    const before = s.snapshot();
    expect(tx(s.db, () => setRungInTx(s.db, s.journal, { from: 'off', to: 'chat', actor: s.actor, at: NOW + 2, opKey: 'op-up' }))).toEqual({ ok: false, reason: 'actor' });
    expect(s.snapshot()).toEqual(before);
  });

  it('a latch clear', () => {
    const s = standing();
    const before = s.snapshot();
    expect(tx(s.db, () => clearLatchInTx(s.db, s.journal, { cause: 'shared-user', actor: s.actor, at: NOW + 2, opKey: 'op-clear' }))).toEqual({ ok: false, reason: 'actor' });
    expect(s.snapshot()).toEqual(before);
  });

  it('the class to fable, and the set widened', () => {
    const s = standing();
    const before = s.snapshot();
    expect(setModelClass(s.db, s.journal, { model: 'fable', actor: s.actor, at: NOW + 2, opKey: 'op-m' })).toEqual({ ok: false, reason: 'actor' });
    expect(setAccountSet(s.db, s.journal, { accountPools: { pools: ['pool-a', 'pool-b'], untagged: true }, actor: s.actor, at: NOW + 2, opKey: 'op-s' }))
      .toEqual({ ok: false, reason: 'actor' });
    expect(s.snapshot()).toEqual(before);
  });

  it('Confirm the restore\'s writers (the designation\'s and the consent\'s) throw, so Confirm\'s transaction rolls back', () => {
    const s = standing();
    const before = s.snapshot();
    expect(() => tx(s.db, () => applyDesignationRestoreInTx(s.db, {
      binding: { kind: 'cleared' }, pastIdsJoin: [], term: 9, model: 'fable', accountPools: { pools: ['pool-a', 'pool-b'], untagged: true },
    } as unknown as Parameters<typeof applyDesignationRestoreInTx>[1], s.actor, NOW + 2))).toThrow(/account-gate operator/);
    expect(() => tx(s.db, () => applyConsentRestoreInTx(s.db, s.actor, 'op-confirm', NOW + 2))).toThrow(/account-gate operator/);
    expect(s.snapshot()).toEqual(before);
  });
});

describe('the lane-arm card\'s and the coordinator\'s doors never ask for the consent actor', () => {
  it('no file that calls their deciders calls the identity port\'s consent()', () => {
    for (const rel of ['src/coord/routes.ts', 'src/continuity/quizRoutes.ts', 'src/continuity/quizStore.ts', 'src/continuity/quiz.ts', 'src/coord/laneArm.ts']) {
      const text = readFileSync(path.join(serverRoot, rel), 'utf8');
      expect(/\.consent\s*\(/.test(text), `${rel} calls consent()`).toBe(false);
    }
  });
});
