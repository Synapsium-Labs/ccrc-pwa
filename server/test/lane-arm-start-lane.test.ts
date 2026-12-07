// The start lane's Live on one lane (Overlord spec §3.2.1, C85; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Task 11): the decider, beside the card's and the coordinator's on their shared rule. The writer's cases (the spent marks across
// passes, the consent actor) are in the store's describe below once its tables exist.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ROSTER_CARD_LANE, type LaneArmLane } from '../../shared/lane-arm.js';
import { decideLaneArmStartLane } from '../src/coord/overlordAutoStart.js';
import { laneArmRowViewOf, type LaneArmBaseline, type LaneArmRead } from '../src/coord/laneArm.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { armLaneUnderConsentInTx, type LaneArmPorts } from '../src/coord/overlordAutoStartStore.js';
import type { ConsentValues } from '../src/coord/overlordConsent.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import { attributionIdentity, serverActorOf } from '../src/auth/attributionIdentity.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const row = (choice: string, lane: LaneArmLane = CONTINUITY_LANE) =>
  laneArmRowViewOf(lane, { kind: 'row', choice, updatedAt: 1, importedAt: null, imported: null }, null);
const UNREADABLE: LaneArmRead = { kind: 'unreadable', detail: 'disk' };
const HAS: LaneArmBaseline = { ok: true, exists: true };
const base = { lane: CONTINUITY_LANE, row: row('shadow'), baseline: HAS, recorded: { ok: true, value: 0 }, ticked: true, spent: false, gate: null } as const;

describe('decideLaneArmStartLane (C85)', () => {
  it('writes a ticked, unspent W1a lane in shadow once the baseline exists', () => {
    expect(decideLaneArmStartLane(base)).toEqual({ kind: 'write', lane: CONTINUITY_LANE });
    expect(decideLaneArmStartLane({ ...base, lane: ANCHOR_SLOT_LANE, row: row('shadow', ANCHOR_SLOT_LANE) })).toEqual({ kind: 'write', lane: ANCHOR_SLOT_LANE });
  });
  it('a lane already live is marked spent and not written', () => {
    expect(decideLaneArmStartLane({ ...base, row: row('live') })).toEqual({ kind: 'mark-spent', lane: CONTINUITY_LANE });
  });
  it('refuses a lane the record did not tick, and a spent lane', () => {
    expect(decideLaneArmStartLane({ ...base, ticked: false })).toEqual({ kind: 'not-ticked' });
    expect(decideLaneArmStartLane({ ...base, spent: true })).toEqual({ kind: 'spent' });
    expect(decideLaneArmStartLane({ ...base, row: row('live'), spent: true })).toEqual({ kind: 'spent' });
  });
  it('waits for the baseline, and refuses an unreadable baseline as unreadable, never as missing', () => {
    expect(decideLaneArmStartLane({ ...base, baseline: { ok: true, exists: false } })).toEqual({ kind: 'baseline-missing' });
    expect(decideLaneArmStartLane({ ...base, baseline: { ok: false, detail: 'locked' } })).toMatchObject({ kind: 'unreadable' });
  });
  it('refuses an unreadable row, a row whose gate stands, and a row that is not W1a', () => {
    expect(decideLaneArmStartLane({ ...base, row: laneArmRowViewOf(CONTINUITY_LANE, UNREADABLE, null) })).toEqual({ kind: 'unreadable', detail: 'disk' });
    expect(decideLaneArmStartLane({ ...base, gate: 'not yet' })).toEqual({ kind: 'gated', reason: 'not yet' });
    expect(decideLaneArmStartLane({ ...base, lane: ROSTER_CARD_LANE, row: row('shadow', ROSTER_CARD_LANE) })).toEqual({ kind: 'not-w1a' });
  });
});

// ── The writer, `armLaneUnderConsentInTx`, over a coord db opened through the real migrations ─────────────────────────────────

const NOW = 1_800_000_000_000;
const VALUES: ConsentValues = { opKey: 'op-consent-1', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: [ANCHOR_SLOT_LANE, CONTINUITY_LANE] };
const APPENDED = { ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend;
const journal: AuthorityAppender = { appendInTx: () => APPENDED };
let template = '';
const stores: CoordStore[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-start-lane-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const s of stores.splice(0)) { try { s.db.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

/** One store with a consent `on` over VALUES, its identity port (the guard coherent), the operator, the consent actor, and a
 *  pass of the writer whose baseline is `baseline`. */
function lane(baseline: LaneArmBaseline = HAS) {
  const dir = path.join(mkTmp('ccrc-start-lane-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const store = new CoordStore(openCoordDb(path.join(dir, 'coord.db')));
  stores.push(store);
  const id = attributionIdentity({
    attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    consent: () => ({ read: store.consentRead(), authority: { kind: 'coherent' } }),
  });
  const operator = id.operator(gateActorOf('operator-a', '0123456789abcdef'));
  const confirm = (values: ConsentValues = VALUES): RecordedActor => {
    expect(store.setConsent(journal, { write: { act: 'write', state: 'on', values }, actor: operator, at: NOW })).toMatchObject({ ok: true });
    const a = id.consent();
    expect(a).not.toBeNull();
    return a!;
  };
  const ports: LaneArmPorts = {
    read: (l) => store.laneArmSetting(l),
    write: (l, choice, at) => { store.setLaneArm(l, choice, at); },
    baseline: () => baseline,
    recorded: () => ({ ok: true, value: 0 }),
  };
  const pass = (l: LaneArmLane, actor: RecordedActor) => tx(store.db, () => armLaneUnderConsentInTx(store.db, ports, { lane: l, actor, at: NOW + 1 }));
  const choice = (l: LaneArmLane): unknown => (store.db.prepare('SELECT choice FROM lane_arm_settings WHERE lane = ?').get(l) as { choice: unknown } | undefined)?.choice;
  const marks = (): unknown => store.db.prepare('SELECT lanesSpent, lanesSpentFor FROM overlord_autostart WHERE id = 1').get();
  return { store, id, operator, confirm, pass, choice, marks };
}

describe('armLaneUnderConsentInTx: the spent marks across passes (C85)', () => {
  it('arms a ticked lane once; set back to shadow, the next pass does not arm it again; a new confirm, and it does', () => {
    const l = lane();
    const actor = l.confirm();
    expect(l.choice(CONTINUITY_LANE)).toBe('shadow');
    expect(l.pass(CONTINUITY_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'write', lane: CONTINUITY_LANE } });
    expect(l.choice(CONTINUITY_LANE)).toBe('live');
    expect(l.marks()).toEqual({ lanesSpent: JSON.stringify([CONTINUITY_LANE]), lanesSpentFor: 'op-consent-1' });
    l.store.setLaneArm(CONTINUITY_LANE, 'shadow', NOW + 2);
    expect(l.pass(CONTINUITY_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'spent' } });
    expect(l.choice(CONTINUITY_LANE)).toBe('shadow');
    const again = l.confirm({ ...VALUES, opKey: 'op-consent-2' });
    expect(l.pass(CONTINUITY_LANE, again)).toEqual({ ok: true, verdict: { kind: 'write', lane: CONTINUITY_LANE } });
    expect(l.choice(CONTINUITY_LANE)).toBe('live');
    expect(l.marks()).toEqual({ lanesSpent: JSON.stringify([CONTINUITY_LANE]), lanesSpentFor: 'op-consent-2' });
  });

  it('another actor arms it, a pass marks it spent, it is set back to shadow, and the next pass does not arm it', () => {
    const l = lane();
    const actor = l.confirm();
    l.store.setLaneArm(ANCHOR_SLOT_LANE, 'live', NOW);
    expect(l.pass(ANCHOR_SLOT_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'mark-spent', lane: ANCHOR_SLOT_LANE } });
    l.store.setLaneArm(ANCHOR_SLOT_LANE, 'shadow', NOW + 2);
    expect(l.pass(ANCHOR_SLOT_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'spent' } });
    expect(l.choice(ANCHOR_SLOT_LANE)).toBe('shadow');
  });

  it('the marks of each lane add up under one record', () => {
    const l = lane();
    const actor = l.confirm();
    l.pass(CONTINUITY_LANE, actor);
    l.pass(ANCHOR_SLOT_LANE, actor);
    expect(l.marks()).toEqual({ lanesSpent: JSON.stringify([ANCHOR_SLOT_LANE, CONTINUITY_LANE].sort()), lanesSpentFor: 'op-consent-1' });
  });
});

describe('armLaneUnderConsentInTx: the refusals (Task 11)', () => {
  it('waits for the baseline (baseline-missing), and an unreadable baseline answers unreadable; neither writes', () => {
    for (const [b, kind] of [[{ ok: true, exists: false }, 'baseline-missing'], [{ ok: false, detail: 'locked' }, 'unreadable']] as const) {
      const l = lane(b);
      expect(l.pass(CONTINUITY_LANE, l.confirm())).toMatchObject({ ok: true, verdict: { kind } });
      expect(l.choice(CONTINUITY_LANE)).toBe('shadow');
      expect(l.marks()).toBeUndefined();
    }
  });

  it('a lane the record did not tick, a non-W1a row: refused, nothing written', () => {
    const l = lane();
    const actor = l.confirm();
    expect(l.pass(LAUNCH_PROFILE_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'not-ticked' } });
    expect(l.pass(ROSTER_CARD_LANE, actor)).toEqual({ ok: true, verdict: { kind: 'not-w1a' } });
    expect(l.choice(LAUNCH_PROFILE_LANE)).toBe('shadow');
    expect(l.marks()).toBeUndefined();
  });

  it('the consent off, after Retire, held: the actor no longer stands, nothing written', () => {
    const cases: Record<string, (l: ReturnType<typeof lane>) => void> = {
      off: (l) => { l.store.setConsent(journal, { write: { act: 'write', state: 'off', values: { ...VALUES, opKey: 'op-off' } }, actor: l.operator, at: NOW }); },
      held: (l) => { l.store.db.prepare("INSERT INTO overlord_autostart (id, heldOpKey, lanesSpent, updatedAt) VALUES (1, 'op-consent-1', '[]', 1)").run(); },
    };
    for (const [name, voidIt] of Object.entries(cases)) {
      const l = lane();
      const actor = l.confirm();
      voidIt(l);
      expect(l.pass(CONTINUITY_LANE, actor), name).toMatchObject({ ok: false, reason: 'actor' });
      expect(l.choice(CONTINUITY_LANE), name).toBe('shadow');
    }
  });

  it('an actor that is not the consent actor (the operator\'s, a server actor) is refused, nothing written', () => {
    const l = lane();
    l.confirm();
    for (const actor of [l.operator, serverActorOf('overlord-start')]) {
      expect(l.pass(CONTINUITY_LANE, actor)).toMatchObject({ ok: false, reason: 'actor' });
    }
    expect(l.choice(CONTINUITY_LANE)).toBe('shadow');
    expect(l.marks()).toBeUndefined();
  });

  it('outside a transaction it throws', () => {
    const l = lane();
    const actor = l.confirm();
    expect(() => armLaneUnderConsentInTx(l.store.db, { read: () => ({ kind: 'absent' }), write: () => {}, baseline: () => HAS, recorded: () => ({ ok: true, value: 0 }) },
      { lane: CONTINUITY_LANE, actor, at: NOW })).toThrow(/only inside/);
  });
});
