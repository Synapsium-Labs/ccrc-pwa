// `limit_samples` and its store (Overlord W1 serviceability PR B, plan
// `docs/superpowers/plans/2026-11-14-overlord-w1/w1-serviceability.md` Task 5): one row per account reading, read back by
// account oldest first, pruned strictly before a bound; over a fixture coord.db.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { COORD_SCHEMA_VERSION, MIGRATIONS } from '../src/coord/schema.js';
import type { LimitSample } from '../src/poolRunway.js';
import { limitSamplePass } from '../src/limitSampler.js';
import { parseRoster } from '../../shared/roster.js';
import { mkTmp } from './tmpHelpers.js';

const NOW = 2_000_000_000;
let coord: CoordStore;
beforeEach(() => { coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-limit-samples-'), '.ccrc', 'coord.db'))); });

const s = (account: string, ts: number, over: Partial<LimitSample> = {}): LimitSample => ({
  account, ts, five: 40, seven: 20, fiveResetAt: ts + 9_000, sevenResetAt: ts + 300_000, fiveRolled: false, sevenRolled: false,
  fiveWindowMinutes: null, ...over,
});

describe('limit_samples (C57)', () => {
  it('the table and its index exist at this build\'s version', () => {
    const names = coord.db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'limit_samples%' ORDER BY name").all() as { name: string }[];
    expect(names.map((n) => n.name)).toEqual(['limit_samples', 'limit_samples_ts']);
    expect((coord.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(COORD_SCHEMA_VERSION);
  });

  it('a reading inserted twice is one row, and the first beat\'s flags stand', () => {
    expect(coord.insertLimitSamples([s('lane-a', NOW - 60)], NOW)).toBe(1);
    expect(coord.insertLimitSamples([s('lane-a', NOW - 60, { fiveRolled: true, five: 0 })], NOW + 300)).toBe(0);
    expect(coord.limitSamplesSince(['lane-a'], 0)).toEqual([s('lane-a', NOW - 60)]);
    expect(coord.db.prepare('SELECT sampled_at AS at FROM limit_samples').all()).toEqual([{ at: NOW }]);
  });

  it('rows read back by account, oldest first, only for the asked accounts and at or after the bound', () => {
    coord.insertLimitSamples([s('lane-b', NOW - 10), s('lane-a', NOW - 20), s('lane-a', NOW - 300), s('lane-c', NOW - 5),
      s('lane-a', NOW - 900, { five: null, fiveWindowMinutes: 0, sevenRolled: true })], NOW);
    expect(coord.limitSamplesSince(['lane-a', 'lane-b'], NOW - 300).map((r) => [r.account, r.ts]))
      .toEqual([['lane-a', NOW - 300], ['lane-a', NOW - 20], ['lane-b', NOW - 10]]);
    expect(coord.limitSamplesSince(['lane-a'], 0)[0]).toEqual(s('lane-a', NOW - 900, { five: null, fiveWindowMinutes: 0, sevenRolled: true }));
    expect(coord.limitSamplesSince([], 0)).toEqual([]);
  });

  it('prune deletes only rows strictly older than the bound, answering the count', () => {
    coord.insertLimitSamples([s('lane-a', NOW - 100), s('lane-a', NOW - 50), s('lane-b', NOW - 101)], NOW);
    expect(coord.pruneLimitSamples(NOW - 100)).toBe(1);
    expect(coord.limitSamplesSince(['lane-a', 'lane-b'], 0).map((r) => r.ts)).toEqual([NOW - 100, NOW - 50]);
  });

  it('a second sampler pass over the same reading adds no row (plan Task 6)', () => {
    const roster = parseRoster({ version: 1, accounts: [
      { id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a', exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' },
    ] });
    const limits = { 'lane-a': { five: 40, seven: 20, ts: NOW - 30, fiveResetAt: NOW + 9_000, sevenResetAt: NOW + 300_000,
      fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false } };
    expect(limitSamplePass(coord, limits, roster, NOW).inserted).toBe(1);
    expect(limitSamplePass(coord, limits, roster, NOW + 300).inserted).toBe(0);
    expect(coord.limitSamplesSince(['lane-a'], 0)).toHaveLength(1);
  });

  it('an empty insert writes nothing', () => {
    expect(coord.insertLimitSamples([], NOW)).toBe(0);
  });
});

describe('the migration (the plan\'s F15)', () => {
  const versionOf = (db: { prepare(sql: string): { get(): unknown } }): number => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  it('a file at the version before this one is migrated, never opened empty, and gains the table and its index', () => {
    const file = path.join(mkTmp('ccrc-limit-samples-up-'), '.ccrc', 'coord.db');
    const first = openCoordDb(file);
    first.exec("CREATE TABLE kept_fixture (x TEXT); INSERT INTO kept_fixture VALUES ('kept')");
    first.exec('DROP TABLE limit_samples');
    // Undo the forty-two later migrations too: programme lifecycle (127), timers (128), invariant findings (129),
    // paste delivery (130), Docs settings (131), the readiness word's two tables (132), the account holds (133), box
    // frames (134), the request record's three tables (135), the act rows (136), the label queue (137), the request
    // ids' three columns and index (138), the frames' shape column (139, gone with the box frames table), the act
    // journal's two (140), the witness checks' operation key (141), the follow-up's six columns (142), the kit store's
    // four tables (143), the kit-launch lane-arm row (144), the flows' two tables (145), the automatic tickets' three
    // tables and column (146), the flow settings row and the programme flow pin (147, Flows wave 2), and the section
    // comments' table (148, SC2), then the flow outcomes table (149, Flows wave 3b), the three kit rows (150, Kit W3), and
    // the flow outcomes' evidence column (151, Flows wave 4a, gone with the table), the kit-gateway row (152, Kit W4), and
    // the sign-in table and the kit-gateway-oauth row (153, Kit W5), and the character names' table and the name card's
    // column (154, delegated rulings PR 1), and the start consent's two tables (155, auto-start PR 1), with the start lane's
    // counts (156, auto-start PR 2, gone with the overlord_autostart table), and the name pool's two tables (157, delegated
    // rulings PR 13), and the ask list's four class columns and the ask-class lane-arm row (158, overlord wave 320), and
    // the adaptive cap's table and its cap-adaptive row (159, collaboration section 5), and the item's effect column
    // (160, delegated rulings PR 2), and the start lane's failed item's column (161, auto-start PR 3, gone with the
    // overlord_autostart table), page memory's two tables (162, Docs interactive pages M1; the index goes with them),
    // the research seed (163, W2r PR 3), the stale arm's four activity indexes (164, #4434), the work state's table
    // and row (165, collaboration section 3), the Flows entry columns, partial index and flows-engine row (166, Kit
    // W15), the produced clock's tip table and its stall-produced row (167, collaboration 6.1 A), and the automatic
    // rollout's two tables and startedBy column (168), the done-ticket word (169), and the stored checkpointed entry (170,
    // overlord wave 358), and the temp-root cleanup stop's latch (171), undone newest first. The rows are deleted, as cap-adaptive's is, and read back after the
    // reopen, so the replay's INSERT OR IGNORE cannot hide a missing seed. The reopen replays all forty-six from the
    // version before limit samples.
    first.exec('DROP TABLE collect_new_class_stop;');
    first.exec('ALTER TABLE continuity_generations DROP COLUMN checkpointedAt;');
    first.exec('ALTER TABLE project_linking DROP COLUMN ticketDone;');
    first.exec('DROP TABLE linear_rollout_shares; DROP TABLE linear_rollout; ALTER TABLE linear_migrations DROP COLUMN startedBy;');
    first.exec("DROP TABLE run_tip_seen; DELETE FROM lane_arm_settings WHERE lane = 'stall-produced'");
    first.exec('DROP INDEX flow_outcomes_key_once; ALTER TABLE flow_outcomes DROP COLUMN clientKey; '
      + "ALTER TABLE flow_outcomes DROP COLUMN entry; DELETE FROM lane_arm_settings WHERE lane = 'flows-engine'");
    first.exec("DROP TABLE work_state_entries; DELETE FROM lane_arm_settings WHERE lane = 'work-state'");
    first.exec('DROP INDEX mail_activity_from; DROP INDEX mail_activity_to; '
      + 'DROP INDEX mail_deliveries_activity_delivered; DROP INDEX mail_deliveries_activity_acked;');
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'overlord-research'");
    first.exec('DROP TABLE docs_page_memory; DROP TABLE docs_page_memory_pages;');
    first.exec('ALTER TABLE operator_items DROP COLUMN effect;');
    first.exec("DROP TABLE adaptive_cap_state; DELETE FROM lane_arm_settings WHERE lane = 'cap-adaptive'");
    first.exec('ALTER TABLE operator_items DROP COLUMN operatorClass; ALTER TABLE operator_items DROP COLUMN classProof; '
      + 'ALTER TABLE asks DROP COLUMN releaseClass; ALTER TABLE asks DROP COLUMN releaseClassProof;');
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'ask-class'");
    first.exec('DROP TABLE face_name_pool_asks; DROP TABLE face_name_pool;');
    first.exec('DROP TABLE overlord_autostart; DROP TABLE overlord_consent;');
    first.exec('DROP TABLE face_names; ALTER TABLE face_settings DROP COLUMN nameCardEndedAt;');
    first.exec("DROP TABLE kit_service_sign_ins; DELETE FROM lane_arm_settings WHERE lane = 'kit-gateway-oauth'");
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'kit-gateway'");
    first.exec("DELETE FROM lane_arm_settings WHERE lane IN ('kit-launch-worker', 'kit-launch-plain', 'kit-launch-overlord')");
    first.exec('DROP TABLE flow_outcomes;');
    first.exec('DROP TABLE doc_comments;');
    first.exec('DROP TABLE flow_settings; ALTER TABLE programs DROP COLUMN flowId; ALTER TABLE programs DROP COLUMN flowVersion;');
    first.exec('DROP TABLE plan_ticket_notes; DROP TABLE fleet_pr_tickets; DROP TABLE linear_auto_ticket_settings; ALTER TABLE project_linking DROP COLUMN autoTickets;');
    first.exec('DROP TABLE flow_versions; DROP TABLE flows;');
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'kit-launch'");
    first.exec('DROP TABLE kit_events; DROP TABLE kit_layers; DROP TABLE kit_sources; DROP TABLE kit_packages;');
    first.exec('ALTER TABLE overlord_requests DROP COLUMN followedUpAt; ALTER TABLE overlord_requests DROP COLUMN followUpReason; '
      + 'ALTER TABLE overlord_requests DROP COLUMN newsResets; ALTER TABLE overlord_requests DROP COLUMN newsSeenAt; '
      + 'ALTER TABLE overlord_requests DROP COLUMN movedAt; ALTER TABLE overlord_requests DROP COLUMN rungUnmeasuredSince;');
    first.exec('ALTER TABLE continuity_witness_checks DROP COLUMN opKey;');
    first.exec('DROP TABLE overlord_act_heads; DROP TABLE overlord_act_journal_head;');
    first.exec('DROP INDEX runs_request; ALTER TABLE runs DROP COLUMN requestId; ALTER TABLE mail DROP COLUMN requestId; ALTER TABLE programme_modifications DROP COLUMN requestId;');
    first.exec('DROP TABLE decision_labels; DROP TABLE label_cards;');
    first.exec('DROP TABLE overlord_acts;');
    first.exec('DROP TABLE overlord_request_moves; DROP TABLE overlord_request_messages; DROP TABLE overlord_requests;');
    first.exec('DROP TABLE claude_build_frames;');
    first.exec('DROP TABLE overlord_account_holds;');
    first.exec('DROP TABLE overlord_readiness_items; DROP TABLE overlord_readiness;');
    first.exec('DROP TABLE docs_settings');
    first.exec('DROP TABLE claude_build_deliveries;');
    first.exec("DROP TABLE overlord_invariant_findings; DELETE FROM lane_arm_settings WHERE lane = 'invariants'");
    first.exec('DROP TABLE continuity_timer_refusals; ALTER TABLE continuity_timers DROP COLUMN setRestoreGeneration;');
    first.exec(`DROP INDEX programs_one_per_coordinator; DROP TABLE programme_picks; DROP TABLE programme_events;
      ALTER TABLE programs DROP COLUMN filedInto; ALTER TABLE programs DROP COLUMN placeholder; ALTER TABLE programs DROP COLUMN coordinatorSince;
      ALTER TABLE programs DROP COLUMN coordinatorUuid; ALTER TABLE programs DROP COLUMN coordinator;`);
    const slot = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE limit_samples'));
    expect(slot).toBe(COORD_SCHEMA_VERSION - 46);
    first.exec(`PRAGMA user_version = ${slot}`);
    first.close();
    const db = openCoordDb(file);
    expect(versionOf(db)).toBe(COORD_SCHEMA_VERSION);
    expect((db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'limit_samples%' ORDER BY name").all() as { name: string }[]).map((n) => n.name))
      .toEqual(['limit_samples', 'limit_samples_ts']);
    expect(db.prepare('SELECT x FROM kept_fixture').all()).toEqual([{ x: 'kept' }]);
    expect((db.prepare("SELECT lane FROM lane_arm_settings WHERE lane IN ('cap-adaptive', 'work-state', 'flows-engine', 'stall-produced') ORDER BY lane").all() as { lane: string }[]).map((r) => r.lane))
      .toEqual(['cap-adaptive', 'flows-engine', 'stall-produced', 'work-state']);
    db.close();
  });
  it('a file at a higher version than this build opens as it is, with the build\'s warning, and its samples read', () => {
    const file = path.join(mkTmp('ccrc-limit-samples-hi-'), '.ccrc', 'coord.db');
    const first = new CoordStore(openCoordDb(file));
    first.insertLimitSamples([s('lane-a', NOW - 60)], NOW);
    first.db.exec(`PRAGMA user_version = ${COORD_SCHEMA_VERSION + 1}`);
    first.db.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const again = new CoordStore(openCoordDb(file));
      expect(versionOf(again.db)).toBe(COORD_SCHEMA_VERSION + 1);
      expect(again.limitSamplesSince(['lane-a'], 0)).toEqual([s('lane-a', NOW - 60)]);
      expect(warn.mock.calls.map((c) => String(c[0])).some((l) => l.includes(`is at schema ${COORD_SCHEMA_VERSION + 1}, this build knows ${COORD_SCHEMA_VERSION}`))).toBe(true);
      again.db.close();
    } finally { warn.mockRestore(); }
  });
});
