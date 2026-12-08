// D-8077 (spec 2026-11-04 §12.3, A15, o7, o12; the runs rebuild, Task 26): arming the run-close lanes from the UI. The store's
// three-state row, the lane's would-close reading, the view the Advanced rows read, and `GET`/`POST /api/coord/run-close`. The lane
// runs over a real store with scripted fakes, so nothing reaches a box.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { closeRun, type CloseOutcome } from '../src/coord/close.js';
import { createRunVerdicts } from '../src/coord/runVerdicts.js';
import { createRunCloseMemory, runClosePass, type RunCloseLaneDeps } from '../src/coord/runCloseLane.js';
import { closedByGroup, runCloseViewOf, DISPATCH_ABANDON_CLOSE_DETAIL } from '../src/coord/runCloseSwitch.js';
import { deadCoordinatorLaneArmed, deadCoordinatorLaneOff } from '../src/coord/endDeadCoordinator.js';
import type { ClaimantVerdict } from '../src/coord/reclaim.js';
import { NotifyLog } from '../src/notifylog.js';
import { Bus } from '../src/bus.js';
import type { GateDecision } from '../src/auth/gate.js';
import { COORDINATOR_PAUSE_MARKER, RECLAIM_PAUSE_MARKER } from '../src/coord/rundefs.js';
import { DEAD_COORDINATOR_LANE_LIVE_MARKER, RUNS_EXPIRE_NEVER_STARTED_MARKER, SWITCHES } from '../../shared/switches.js';
import { runCloseChoiceOf } from '../../shared/run-close.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
  removeTmpFixtures();
});

const H = 3_600_000;
const T0 = 1_800_000_000_000;
const ALIVE: ClaimantVerdict = { state: 'alive', why: 'live' };
const DEAD: ClaimantVerdict = { state: 'dead', cause: 'orphan', why: 'gone' };

const rig = async (o: { names?: string[] | null; verdicts?: Record<string, ClaimantVerdict>; choice?: 'off' | 'shadow' | 'on' } = {}) => {
  const home = mkTmp('ccrc-runclose-switch-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const base = testDeps(home);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const verdicts = createRunVerdicts();
  if (o.choice !== undefined) coord.setRunCloseChoice('never-started', o.choice, T0);
  const state = { clock: T0, names: o.names === undefined ? [] : o.names, verdicts: { 'coord-a': ALIVE, ...(o.verdicts ?? {}) } as Record<string, ClaimantVerdict> };
  const deps = (): RunCloseLaneDeps => ({
    coord, verdicts, memory: createRunCloseMemory(), notifyLog, now: () => state.clock,
    registryNames: async () => state.names,
    measure: async (id) => state.verdicts[id] ?? DEAD,
    claimantBusyAt: () => null, abandonRefusal: () => null,
    branchFacts: async () => ({ readAt: state.clock, openPr: false, unpushed: false }),
    childMark: async () => ({ kind: 'none' }),
    serial: async (c, fn) => fn((runId, claimedBy, stillStuck, extra): Promise<CloseOutcome> =>
      closeRun({ coord: c, io: base.io, cfg: base.cfg, runCcd: base.runCcd }, runId, { intent: 'abandon' }, 'sweep', { claimedBy, stillStuck, ...extra })),
  });
  const pass = () => runClosePass(deps());
  // Programme lifecycle W1 (R11): one coordinator owns at most one live programme, so each programme's default claimant is
  // its own (`programme-a` -> `coord-a`, `programme-b` -> `coord-b`, ...), measured alive unless the test says otherwise.
  const open = (program: string, wave: number, over: { kind?: 'review'; reviews?: number; claimedBy?: string } = {}): number => {
    const claimedBy = over.claimedBy ?? `coord-${program.replace(/^programme-/, '')}`;
    if (over.claimedBy === undefined && !(claimedBy in state.verdicts)) state.verdicts[claimedBy] = ALIVE;
    const r = coord.openRun({ program, title: `T ${wave}`, project: 'demo', wave, waveOf: null, claimedBy,
      ...(over.kind === undefined ? {} : { kind: over.kind, reviews: over.reviews ?? null }) });
    if (!('id' in r)) throw new Error(`fixture openRun refused: ${JSON.stringify(r)}`);
    coord.db.prepare('UPDATE runs SET openedAt = ? WHERE id = ?').run(T0 - 100 * H, r.id);
    return r.id;
  };
  const seed = (laneRow: string, key: string, firstAgo: number): void =>
    coord.setRunCloseAnchor(laneRow, key, { firstAt: T0 - firstAgo, lastAt: T0 - 60_000 });
  return { coord, state, verdicts, pass, open, seed, home, base, notifyLog };
};

describe('the store: three states per group, default shadow', () => {
  it('a fresh database reads shadow for both groups, and only an exact on or off is anything else', async () => {
    const r = await rig();
    expect(r.coord.runCloseSetting()).toEqual({ kind: 'row', neverStarted: 'shadow', claimantCrashed: 'shadow', claimantGone: 'shadow', idle: 'shadow', updatedAt: 0 });
    expect(r.coord.runCloseChoice('never-started')).toBe('shadow');
    expect(r.coord.runCloseChoice('claimant-gone')).toBe('shadow');
    r.coord.setRunCloseChoice('never-started', 'on', 5);
    r.coord.setRunCloseChoice('claimant-crashed', 'off', 6);
    expect(r.coord.runCloseChoice('never-started')).toBe('on');
    expect(r.coord.runCloseChoice('claimant-crashed')).toBe('off');
    for (const raw of ['ON', 'live', '', null, 1, undefined]) expect(runCloseChoiceOf(raw)).toBe('shadow');
    r.coord.db.prepare("UPDATE run_close_settings SET neverStarted = 'armed-by-a-newer-build'").run();
    expect(r.coord.runCloseChoice('never-started')).toBe('shadow');
  });

  it('migration 54 adds the claimant-gone group to a database at version 53 as shadow and keeps the other two choices (D-8078)', () => {
    const file = path.join(mkTmp('ccrc-runclose-migrate-'), 'coord.db');
    const fresh = openCoordDb(file);
    fresh.prepare("UPDATE run_close_settings SET neverStarted = 'on', claimantCrashed = 'off', updatedAt = 9").run();
    // Back to version 53: undo migrations 167 (run_tip_seen, collaboration 6.1 A; its stall-produced row goes with
    // lane_arm_settings below), 166 (the Flows entry columns, their index and the flows-engine row, Kit W15),
    // 165 (the work state's table and row, collaboration section 3), then keep 164's activity indexes (IF NOT EXISTS),
    // 163 (the research seed, W2r PR 3, gone with lane_arm_settings below),
    // 162 (page memory's two tables, Docs interactive pages M1),
    // 161 (the start lane's failed item, auto-start PR 3, gone with overlord_autostart below),
    // 160 (operator_items.effect, delegated rulings PR 2),
    // 159 (adaptive_cap_state and the cap-adaptive row, collaboration section 5, the row
    // gone with lane_arm_settings below),
    // 158 (operator_items.operatorClass and classProof, asks.releaseClass and
    // releaseClassProof, and the ask-class row, overlord wave 320, the row gone with lane_arm_settings below),
    // 157 (face_name_pool and face_name_pool_asks, the name pool, delegated rulings PR 13),
    // 156 (the start lane's counts, auto-start PR 2, gone with overlord_autostart below),
    // 155 (overlord_consent and overlord_autostart, auto-start PR 1),
    // 154 (face_names and face_settings.nameCardEndedAt, delegated rulings PR 1, the column gone with face_settings below),
    // 153 (kit_service_sign_ins and the kit-gateway-oauth row, Kit W5, the row gone with lane_arm_settings below),
    // 152 (the kit-gateway row, Kit W4, gone with lane_arm_settings below),
    // 151 (flow_outcomes.evidence, Flows wave 4a, gone with flow_outcomes below),
    // 150 (the three kit rows, Kit W3, gone with lane_arm_settings below),
    // 149 (flow_outcomes, Flows wave 3b),
    // 148 (doc_comments, section comments SC2),
    // 147 (flow_settings and the programme flow pin, Flows wave 2),
    // 146 (linear_auto_ticket_settings, fleet_pr_tickets, plan_ticket_notes and project_linking.autoTickets, automatic tickets, Linear automation wave 9),
    // 145 (flows and flow_versions, flows wave 1), 144 (the kit-launch lane-arm row, gone
    // with lane_arm_settings below), 143 (kit_packages, kit_sources, kit_layers and kit_events, Kit W1 A5),
    // 142 (the follow-up's six columns on overlord_requests, Overlord W2 follow-up),
    // 141 (continuity_witness_checks.opKey, Overlord W2 act rows A, gone with
    // continuity_witness_checks below), 140 (overlord_act_journal_head and overlord_act_heads, the Overlord act journal, W2),
    // 139 (claude_build_frames.shape, the box frames alarm, Desktop polish wave 198,
    // gone with claude_build_frames below), 138 (runs.requestId, mail.requestId, programme_modifications.requestId and
    // runs_request, Overlord W2 request ids A), 137 (label_cards and decision_labels, the label queue, Overlord W2),
    // 136 (overlord_acts, the Overlord's act rows, W2), 135 (overlord_requests,
    // overlord_request_messages and overlord_request_moves, the Overlord's request record, W2), 134 (claude_build_frames, the box frames recipe's results, Desktop polish wave 187),
    // 133 (overlord_account_holds, the Overlord's account holds, renewal readings H),
    // 132 (overlord_readiness and overlord_readiness_items, the Overlord's readiness word), 131 (docs_settings),
    // 130 (claude_build_deliveries, the paste delivery recipe's results, Desktop polish
    // wave 178), 129 (overlord_invariant_findings, the invariant monitor, Overlord W1 sequence B2, its
    // lane-arm row gone with lane_arm_settings below), 128 (continuity_timers.setRestoreGeneration and continuity_timer_refusals, the Overlord's timers, undone by the table drops below), 127 (the programme lifecycle's binding and placeholder columns on programs, its
    // one-binding-per-coordinator index, programme_events and programme_picks, programme lifecycle W1), 126 (limit_samples, the history of limits, run 3296), 125 (overlord_sequence and overlord_sequence_pruned, Overlord W1 sequence A), 124 (the claude_builds rebuild for the capture refusal words, gone with claude_builds below), 123 (advisor_settings, advisor_calls and advisor_reads, the coordinator advisor, D-8967), 122 (continuity_generations.designatedClass, Overlord W1 renewal readings C, run 3303, undone by the continuity_generations drop below), 121 (coordinator_state.capMode, the run cap derived from the machine, D-8920), 120 (continuity_quiz_status and four continuity_quiz_runs columns, the weekly unattended quiz, run 3212, the columns gone with continuity_quiz_runs below), 119 (claude_builds.fails, gone with claude_builds below), 118 (delegation_activities.endBasis, session helpers S1, D-8830), 117 (runs.inPlace, the in-place bind, D-6096), 116 (project_linking.teamWorkspace, teamSuggestions and teamCallId, the project row's Linear workspace, Linear hierarchy wave 8), 115 (approval_parks, four approvals columns and the approval-park lane row, approvals PR 3), 114 (linear_migrations' four per-team columns, Linear hierarchy wave 7, gone with linear_migrations below), 113 (runs.admissionWaitSince, lastRefusedAt and admissionWokenAt, the admission wait, D-6095), 112 (the cap-counts-working lane-arm row, D-8792), 111 (the working-idle-sleep lane-arm row, D-8790; both rows gone with lane_arm_settings below), 110 (continuity_hook_reports and continuity_witness_checks, Overlord W1 door process B1), 109 (overlord_fence_refusals, Overlord W1 gates B), 108 (mail.urgentAs and mail_urgent, mid-turn mail PR 2), 107 (the drift cursors, the inbound notes and linear_inbound.retiredWhy, Linear hierarchy wave 4 follow-ups), 106 (plan_tickets.doneAt and doneEvidence, programme work map WM1, gone with plan_tickets below), 105 (mail.clientKey, mail.inReplyTo and mail_client_key_once, Overlord wave 164), 104 (approval_census, the two approvals columns and push_outbox.pushSource, approvals PR 1, the last undone by the push_outbox drop below), 103 (continuity_act_keys and continuity_starts.doorNonceSha256, Overlord W1 door process A1, undone by the table drops below), 102 (approvals.denyCurrent, Overlord approvals PR 0), 101 (programme_health, run_spend and runs.dispatchConversation, Overlord W2 forecasts B), 99 (overlord_ladder and overlord_latches, Overlord W1 ladder), 98 (decision_rows, decision_host and decision_lines, Overlord W2 decision model B), 97 (the renewal hand-offs' four tables, Overlord W1a), 96 (the designation actor columns, undone by the table drop below), 95 (the drift, migration and inbound stores, Linear hierarchy wave 4), 94 (programme_forecasts, Overlord W2 forecasts A), 93 (plan_phases and plan_phase_refs, programme work map WM0), 92 (runs.closePr, Overlord W2 done tests A), 91 (overlord_designation, Overlord W1 designation), 90 (continuity_generations.prevLane, account organization D, undone by the continuity_generations drop below), 89 (programme_edges and programme_remaining, Overlord W2 remaining work), 88 (renewal_backstop_settings, Overlord W1 renewal readings A), 87 (asks.revision and operator_items.revision, Overlord W2 row revisions), 86 (decision_records and decision_days, Overlord W2 decision model), 85 (claim_collisions and programme_pairs, Overlord W2 overlaps), 84 (response_settings, Overlord W1 responses B), 83 (the goals versions' ratification columns, Overlord W1 portfolio B), 82 (operator_responses, response_receipts and response_boots, Overlord W1
    // responses), 81 (overlord_authority_head, Overlord W1), 80 (answer_marks, Overlord W1), 79 (continuity_checkpoints, continuity_renew_calls and continuity_soft_renewals, Overlord W1a), 78 (continuity_start_loads, Overlord W1 sandbox), 77 (continuity_quiz_runs, the replay quiz, Overlord W1a), 76 (portfolio_rank and portfolio_rank_revision, Overlord W1), 75 (push_outbox, push_outbox_meta and the reach stamps, Overlord W1), 74 (the anchor-slot lane-arm row, which goes with lane_arm_settings), 73 (continuity_probes and continuity_reads, Overlord W1a), 72 (continuity_notes and
    // continuity_handovers, Overlord W1a), 71
    // (plain_memory_settings, Overlord W1a launch profiles PR B), 70 (continuity_timers,
    // Overlord W1a), 69 (continuity_snapshots and continuity_card_reads, Overlord W1a), 68
    // (continuity_generations and continuity_cursor, Overlord W1a), 67 (face_settings, the
    // Overlord face plan Task 6), 66 (continuity_starts,
    // Overlord W1a), 65 (mail.answersMail and mail_answers_once, #2726),
    // 64 (project_linking's team link columns,
    // D-8405), 63 (testbox_staged_changes and
    // testbox_events.changes, D-8399), 62 (claims.chainedFrom,
    // D-8395), 61 (nodes.reportedSweep, D-8386), 60 (claude_builds, D-8289), 59 (the plan model, D-8181), 58 (practice_cases,
    // Overlord W1a), 57 (testbox_events, D-8166), 56 (lane_arm_settings, D-8274) and 55 (coordinator_calls, D-8126) as well
    // as 54 (100, the replay quiz run's state and counts, goes with continuity_quiz_runs), so the reopen replays
    // 54 through 167, including the unseeded Docs settings singleton (131, X2 P4.3), the readiness word's two tables (132),
    // the account holds (133), the box frames table (134), the request record's three tables (135), the act rows (136),
    // the label queue's two tables (137), the request ids (138), the frames' shape column (139), the act journal's two (140),
    // the witness checks' operation key (141), the follow-up's six columns (142), the kit store's four tables (143), the
    // kit-launch row (144), the flows' two tables (145), the automatic tickets' three tables and column (146), the flow
    // settings row and the programme flow pin (147), the section comments' table (148), the flow outcomes table (149), the three kit rows (150), the outcomes' evidence column (151), the kit-gateway row (152), the sign-in table with the kit-gateway-oauth row (153), the character names (154; its column goes
    // with face_settings, dropped below), the start consent's two tables (155), the start lane's counts (156), the name
    // pool's two tables (157), the ask list's four class columns with the ask-class row (158), the adaptive cap's
    // table (159), the item's effect (160), the start lane's failed item (161), page memory's two tables (162, Docs
    // interactive pages M1; the index goes with them), the research seed (163), the work state's table and row (165),
    // the flow entry columns and flows-engine row (166) and the produced clock's tip table (167).
    // 164's four activity indexes (#4434) stay: its `IF NOT EXISTS` replays over them.
    // Newest first: 167 (run_tip_seen, collaboration 6.1 A, its stall-produced row gone with lane_arm_settings), then 166
    // (Flows columns, index and row), 165 (work_state_entries and the work-state row, the row gone with
    // lane_arm_settings), then 163 (its row gone with lane_arm_settings too), then 162.
    // Programme limits (168, the newest): its four tables, the would index and its three columns.
    fresh.exec('DROP TABLE run_close_idle_warnings; ALTER TABLE run_close_settings DROP COLUMN idle; ALTER TABLE review_cap DROP COLUMN extensions; ALTER TABLE plan_tickets DROP COLUMN fromRun; DROP TABLE programme_limit_would; DROP TABLE programme_limits_settings; DROP TABLE programme_limits;');
    fresh.exec('DROP TABLE run_tip_seen;');
    fresh.exec('DROP INDEX flow_outcomes_key_once; ALTER TABLE flow_outcomes DROP COLUMN clientKey; '
      + "ALTER TABLE flow_outcomes DROP COLUMN entry; DELETE FROM lane_arm_settings WHERE lane = 'flows-engine'");
    fresh.exec('DROP TABLE work_state_entries;');
    fresh.exec('DROP TABLE docs_page_memory; DROP TABLE docs_page_memory_pages;');
    fresh.exec('ALTER TABLE operator_items DROP COLUMN effect;');
    fresh.exec('DROP TABLE adaptive_cap_state;');
    fresh.exec('ALTER TABLE operator_items DROP COLUMN operatorClass; ALTER TABLE operator_items DROP COLUMN classProof; '
      + 'ALTER TABLE asks DROP COLUMN releaseClass; ALTER TABLE asks DROP COLUMN releaseClassProof;');
    fresh.exec('DROP TABLE face_name_pool_asks; DROP TABLE face_name_pool;');
    fresh.exec('DROP TABLE overlord_autostart; DROP TABLE overlord_consent;');
    fresh.exec('DROP TABLE face_names;');
    fresh.exec('DROP TABLE kit_service_sign_ins;');
    fresh.exec('DROP TABLE kit_events; DROP TABLE kit_layers; DROP TABLE kit_sources; DROP TABLE kit_packages;');
    fresh.exec('DROP TABLE doc_comments;');
    fresh.exec('DROP TABLE plan_ticket_notes; DROP TABLE fleet_pr_tickets; DROP TABLE linear_auto_ticket_settings; ALTER TABLE project_linking DROP COLUMN autoTickets;');
    fresh.exec('ALTER TABLE overlord_requests DROP COLUMN followedUpAt; ALTER TABLE overlord_requests DROP COLUMN followUpReason; '
      + 'ALTER TABLE overlord_requests DROP COLUMN newsResets; ALTER TABLE overlord_requests DROP COLUMN newsSeenAt; '
      + 'ALTER TABLE overlord_requests DROP COLUMN movedAt; ALTER TABLE overlord_requests DROP COLUMN rungUnmeasuredSince;');
    fresh.exec('DROP TABLE overlord_act_heads; DROP TABLE overlord_act_journal_head;');
    fresh.exec('DROP INDEX runs_request; ALTER TABLE runs DROP COLUMN requestId; ALTER TABLE mail DROP COLUMN requestId; ALTER TABLE programme_modifications DROP COLUMN requestId;');
    fresh.exec('DROP TABLE decision_labels; DROP TABLE label_cards;');
    fresh.exec('DROP TABLE overlord_acts;');
    fresh.exec('DROP TABLE overlord_request_moves; DROP TABLE overlord_request_messages; DROP TABLE overlord_requests;');
    fresh.exec('DROP TABLE claude_build_frames;');
    fresh.exec('DROP TABLE overlord_account_holds;');
    fresh.exec('DROP TABLE overlord_readiness_items; DROP TABLE overlord_readiness;');
    fresh.exec('DROP TABLE docs_settings');
    fresh.exec('DROP TABLE claude_build_deliveries;');
    fresh.exec(`DROP TABLE overlord_invariant_findings;
      DROP INDEX programs_one_per_coordinator; DROP TABLE programme_picks; DROP TABLE programme_events;
      ALTER TABLE programs DROP COLUMN filedInto; ALTER TABLE programs DROP COLUMN placeholder; ALTER TABLE programs DROP COLUMN coordinatorSince;
      ALTER TABLE programs DROP COLUMN coordinatorUuid; ALTER TABLE programs DROP COLUMN coordinator;`);
    fresh.exec(`ALTER TABLE project_linking DROP COLUMN teamCallId; ALTER TABLE project_linking DROP COLUMN teamSuggestions; ALTER TABLE project_linking DROP COLUMN teamWorkspace; ALTER TABLE project_linking DROP COLUMN teamSource; ALTER TABLE project_linking DROP COLUMN teamName;
      ALTER TABLE project_linking DROP COLUMN teamEvidence; ALTER TABLE project_linking DROP COLUMN teamAt;
      ALTER TABLE project_linking DROP COLUMN teamCandidates;
      DROP TABLE linear_bindings; DROP TABLE plan_sync_due; DROP TABLE plan_tickets; DROP TABLE plan_checkpoints; DROP TABLE plan_epics;
      ALTER TABLE runs DROP COLUMN ticketId;
      ALTER TABLE project_linking DROP COLUMN initiatives; ALTER TABLE project_linking DROP COLUMN linearOwner; ALTER TABLE project_linking DROP COLUMN ownsTeam;
      ALTER TABLE programs DROP COLUMN planBy; ALTER TABLE programs DROP COLUMN planAt; ALTER TABLE programs DROP COLUMN planRequired;
      ALTER TABLE programs DROP COLUMN planEnd; ALTER TABLE programs DROP COLUMN planEndWhy; ALTER TABLE programs DROP COLUMN planEndAt;
      DELETE FROM programs WHERE slug = 'linear-sync';`);
    fresh.exec('ALTER TABLE coordinator_state DROP COLUMN capMode;');
    fresh.exec('ALTER TABLE delegation_activities DROP COLUMN endBasis;');
    fresh.exec(`DROP TABLE approval_parks; DROP INDEX approvals_by_park_key; ALTER TABLE approvals DROP COLUMN parkWord;
      ALTER TABLE approvals DROP COLUMN parkKey; ALTER TABLE approvals DROP COLUMN fetchedAt; ALTER TABLE approvals DROP COLUMN wouldPark;`);
    fresh.exec('DROP INDEX mail_urgent; ALTER TABLE mail DROP COLUMN urgentAs;');
    fresh.exec('ALTER TABLE runs DROP COLUMN inPlace;');
    fresh.exec('ALTER TABLE runs DROP COLUMN admissionWaitSince; ALTER TABLE runs DROP COLUMN lastRefusedAt; ALTER TABLE runs DROP COLUMN admissionWokenAt;');
    fresh.exec('DROP TABLE continuity_witness_checks; DROP TABLE continuity_hook_reports;');
    fresh.exec('DROP TABLE overlord_fence_refusals;');
    fresh.exec('DROP TABLE flow_outcomes;');
    fresh.exec('DROP TABLE flow_settings; ALTER TABLE programs DROP COLUMN flowId; ALTER TABLE programs DROP COLUMN flowVersion;');
    fresh.exec('DROP TABLE flow_versions; DROP TABLE flows;');
    fresh.exec('DROP INDEX mail_client_key_once; ALTER TABLE mail DROP COLUMN clientKey; ALTER TABLE mail DROP COLUMN inReplyTo;');
    fresh.exec('DROP TABLE continuity_act_keys;');
    fresh.exec('ALTER TABLE approvals DROP COLUMN denyCurrent;');
    fresh.exec('ALTER TABLE runs DROP COLUMN dispatchConversation; DROP TABLE run_spend; DROP TABLE programme_health;');
    fresh.exec('DROP TABLE decision_lines; DROP TABLE decision_host; DROP TABLE decision_rows;');
    fresh.exec('DROP TABLE programme_forecasts;');
    fresh.exec('DROP TABLE plan_phase_refs; DROP TABLE plan_phases;');
    fresh.exec('DROP TABLE programme_edges; DROP TABLE programme_remaining;');
    fresh.exec('ALTER TABLE operator_items DROP COLUMN revision; ALTER TABLE asks DROP COLUMN revision;');
    fresh.exec('DROP TABLE programme_pairs; DROP TABLE claim_collisions;');
    fresh.exec('ALTER TABLE linear_inbound DROP COLUMN retiredWhy; DROP TABLE linear_inbound_notes; DROP TABLE linear_drift_cursors;');
    fresh.exec('DROP TABLE linear_probe_settled; DROP TABLE linear_sync_streaks; DROP TABLE linear_inbound; DROP TABLE linear_migration_moves; DROP TABLE linear_migrations; DROP TABLE linear_drift_events; DROP TABLE linear_drift_marks;');
    fresh.exec('DROP TABLE decision_days; DROP TABLE decision_records;');
    fresh.exec('ALTER TABLE programs DROP COLUMN ratifiedBy; ALTER TABLE programs DROP COLUMN ratifiedAt; ALTER TABLE programs DROP COLUMN doneWhenBy; ALTER TABLE programme_modifications DROP COLUMN ratifiedBy; ALTER TABLE programme_modifications DROP COLUMN ratifiedAt; ALTER TABLE programs DROP COLUMN ratifiedActor; ALTER TABLE programme_modifications DROP COLUMN ratifiedActor;');
    fresh.exec('DROP TABLE approval_census; ALTER TABLE approvals DROP COLUMN literalInRoot; ALTER TABLE approvals DROP COLUMN commandWords;');
    fresh.exec('DROP TABLE overlord_latches; DROP TABLE overlord_ladder;');
    fresh.exec('ALTER TABLE runs DROP COLUMN closePr;');
    fresh.exec('DROP TABLE overlord_designation; DROP TABLE renewal_backstop_settings; DROP TABLE response_settings; DROP TABLE response_boots; DROP TABLE response_receipts; DROP TABLE operator_responses;');
    fresh.exec('DROP TABLE overlord_authority_head; DROP TABLE answer_marks; DROP TABLE continuity_soft_renewals; DROP TABLE continuity_renew_calls; DROP TABLE continuity_checkpoints;');
    fresh.exec('DROP TABLE continuity_start_loads; DROP TABLE continuity_quiz_runs; DROP TABLE portfolio_rank_revision; DROP TABLE portfolio_rank; DROP TABLE push_outbox_meta; DROP TABLE push_outbox; ALTER TABLE asks DROP COLUMN reachedOperatorAt; ALTER TABLE operator_items DROP COLUMN reachedOperatorAt;');
    fresh.exec('DROP TABLE advisor_settings; DROP TABLE advisor_calls; DROP TABLE advisor_reads;');
    fresh.exec('DROP TABLE continuity_quiz_status;');
    fresh.exec('DROP TABLE overlord_sequence_pruned; DROP TABLE overlord_sequence;');
    fresh.exec('DROP TABLE limit_samples;');
    fresh.exec('DROP TABLE continuity_timer_refusals;');
    fresh.exec('DROP TABLE continuity_renew_requests; DROP TABLE operator_marks; DROP TABLE operator_mark_quiet; DROP TABLE renewal_mode_settings;');
    fresh.exec('DROP TABLE continuity_reads; DROP TABLE continuity_probes; DROP TABLE continuity_handovers; DROP TABLE continuity_notes; DROP TABLE plain_memory_settings; DROP TABLE continuity_timers; DROP TABLE continuity_card_reads; DROP TABLE continuity_snapshots; DROP TABLE continuity_generations; DROP TABLE continuity_cursor; DROP TABLE face_settings; DROP TABLE continuity_starts; DROP INDEX mail_answers_once; ALTER TABLE mail DROP COLUMN answersMail; DROP TABLE testbox_staged_changes; ALTER TABLE claims DROP COLUMN chainedFrom; ALTER TABLE nodes DROP COLUMN reportedSweep; DROP TABLE claude_builds; DROP TABLE practice_cases; DROP TABLE testbox_events; DROP TABLE lane_arm_settings; DROP TABLE coordinator_calls; ALTER TABLE run_close_settings DROP COLUMN claimantGone; PRAGMA user_version = 53;');
    fresh.close();
    const coord = new CoordStore(openCoordDb(file));
    expect(coord.readDocsSettings()).toEqual({ kind: 'absent' });
    expect(coord.runCloseSetting()).toEqual({ kind: 'row', neverStarted: 'on', claimantCrashed: 'off', claimantGone: 'shadow', idle: 'shadow', updatedAt: 9 });
    coord.setRunCloseChoice('claimant-gone', 'on', 10);
    expect(coord.runCloseChoice('claimant-gone')).toBe('on');
    expect(coord.runCloseChoice('never-started')).toBe('on');
    expect(coord.runCloseChoice('claimant-crashed')).toBe('off');
  });

  it('SWITCHES carries a row per group, written by the one route', () => {
    for (const k of ['run-close-never-started-choice', 'run-close-claimant-crashed-choice', 'run-close-claimant-gone-choice'] as const) {
      expect(SWITCHES[k]).toMatchObject({ default: 'shadow', writer: 'POST /api/coord/run-close' });
    }
  });
});

describe('the lane: off, shadow and on', () => {
  it('shadow reads and counts down, and the row set on arms it without any marker', async () => {
    const r = await rig();
    r.open('programme-a', 1);
    r.seed('never-started', 'programme-a', 80 * H);
    const shadow = await r.pass();
    expect(shadow.warned).toEqual([]);
    expect(r.verdicts.reading()?.groups['never-started']?.would.map((w) => w.program)).toEqual(['programme-a']);
    r.coord.setRunCloseChoice('never-started', 'on', T0);
    const armed = await r.pass();
    expect(armed.warned).toEqual(['programme-a']);   // armed by the row: the warning goes first
  });

  it('off reads nothing, records nothing, keeps no clock and acts on nothing', async () => {
    const r = await rig({ choice: 'off' });
    r.coord.setRunCloseChoice('claimant-gone', 'off', T0);   // each group is off on its own: with all of them off the pass reads nothing at all
    r.coord.setRunCloseChoice('idle', 'off', T0);
    r.open('programme-a', 1);
    r.seed('never-started', 'programme-a', 80 * H);
    const out = await r.pass();
    expect(out).toMatchObject({ held: 'off', warned: [], closed: [] });
    expect(r.verdicts.reading()).toEqual({ at: T0, groups: {} });
    expect(r.coord.runCloseAnchors('never-started').size).toBe(0);
    expect(r.coord.db.prepare('SELECT COUNT(*) AS n FROM feed_events').get()).toEqual({ n: 0 });
  });

  it('one group off leaves the other running: never-started off still reads the claimant-gone group, and the reverse', async () => {
    const r = await rig({ choice: 'off' });
    r.open('programme-a', 1);
    r.seed('never-started', 'programme-a', 80 * H);
    await r.pass();
    expect(r.coord.runCloseAnchors('never-started').size).toBe(0);
    expect(r.verdicts.reading()?.groups['never-started']).toBeUndefined();
    expect(r.verdicts.reading()?.groups['claimant-gone']).toEqual({ would: [], named: [] });
    r.coord.setRunCloseChoice('claimant-gone', 'off', T0);
    r.coord.setRunCloseChoice('never-started', 'shadow', T0);
    await r.pass();
    expect(r.verdicts.reading()?.groups['claimant-gone']).toBeUndefined();
    expect(r.verdicts.reading()?.groups['never-started']).toBeDefined();
  });

  it('a marker remains an emergency override: it arms an off group, and the act-time guard honours it', async () => {
    const r = await rig({ choice: 'off', names: [RUNS_EXPIRE_NEVER_STARTED_MARKER] });
    r.open('programme-a', 1);
    r.seed('never-started', 'programme-a', 80 * H);
    const out = await r.pass();
    expect(out.held).toBeNull();
    expect(out.warned).toEqual(['programme-a']);
  });

  it('the crash row gets the same control: on arms it, off stops it, the marker overrides both', () => {
    expect(deadCoordinatorLaneArmed([], 'shadow')).toBe(false);
    expect(deadCoordinatorLaneArmed([], 'on')).toBe(true);
    expect(deadCoordinatorLaneArmed([DEAD_COORDINATOR_LANE_LIVE_MARKER], 'off')).toBe(true);
    expect(deadCoordinatorLaneOff([], 'off')).toBe(true);
    expect(deadCoordinatorLaneOff([DEAD_COORDINATOR_LANE_LIVE_MARKER], 'off')).toBe(false);
    expect(deadCoordinatorLaneOff([], 'shadow')).toBe(false);
  });
});

describe('the would-close reading', () => {
  it('lists every run that would close with its reason and time, and counts those closing now and those closing later', async () => {
    const r = await rig();
    const a = r.open('programme-a', 1);
    r.seed('never-started', 'programme-a', 80 * H);                    // 80 h quiet and never warned: arming warns first
    const b = r.open('programme-b', 1);
    r.seed('never-started', 'programme-b', 60 * H);                    // 60 h quiet and never warned: the same
    const work = r.open('programme-c', 1);
    r.coord.db.prepare("UPDATE runs SET state = 'done', closedAt = 5 WHERE id = ?").run(work);
    const review = r.open('programme-c', 1, { kind: 'review', reviews: work });
    r.coord.setRunCloseAnchor('review-orphaned', String(review), { firstAt: T0 - 2 * H, lastAt: T0 - 60_000 });
    await r.pass();
    const g = r.verdicts.reading()!.groups['never-started']!;
    expect(g.would.map((w) => [w.runId, w.why]).sort()).toEqual([[a, 'never-started'], [b, 'never-started'], [review, 'review-of-closed']].sort());
    expect(g.named).toEqual([]);
    const view = runCloseViewOf({
      names: [], choices: { 'never-started': 'shadow', 'claimant-crashed': 'shadow', 'claimant-gone': 'shadow', idle: 'shadow' }, updatedAt: 0,
      reading: r.verdicts.reading(),
      closed7d: { 'never-started': 0, 'claimant-crashed': 0, 'claimant-gone': 0, idle: 0 },
      refused7d: { 'never-started': 0, 'claimant-crashed': 0, 'claimant-gone': 0, idle: 0 }, nowMs: T0,
    });
    const list = view.groups.find((x) => x.group === 'never-started')!.list!;
    expect(list.would).toHaveLength(3);
    expect(list.now).toBe(1);       // the review: its hour is spent
    expect(list.later).toBe(2);     // programme-a and programme-b: arming sends their warning, and 24 h must pass
  });

  it('a run the row fits but the lane holds, such as one with a live session, is named under the list and not in it', async () => {
    const r = await rig({ verdicts: { 's-live': ALIVE } });
    const work = r.open('programme-a', 1);
    r.coord.db.prepare("UPDATE runs SET state = 'done', closedAt = 5 WHERE id = ?").run(work);
    const review = r.open('programme-a', 1, { kind: 'review', reviews: work });
    r.coord.db.prepare('UPDATE runs SET sessionId = ? WHERE id = ?').run('s-live', review);
    r.coord.setRunCloseAnchor('review-orphaned', String(review), { firstAt: T0 - 2 * H, lastAt: T0 - 60_000 });
    await r.pass();
    const g = r.verdicts.reading()!.groups['never-started']!;
    expect(g.would).toEqual([]);
    expect(g.named).toEqual([{ runId: review, program: 'programme-a', why: 'live-session' }]);
  });

  it('a run whose E1 warning cannot be delivered, under a coordinator that is gone, is named and not counted', async () => {
    const r = await rig({ verdicts: { 'coord-gone': DEAD } });
    const id = r.open('programme-a', 1, { claimedBy: 'coord-gone' });
    r.seed('never-started', 'programme-a', 80 * H);
    await r.pass();
    const g = r.verdicts.reading()!.groups['never-started']!;
    expect(g.would).toEqual([]);
    expect(g.named).toEqual([{ runId: id, program: 'programme-a', why: 'coordinator-not-reached' }]);
    // The run keeps its hours in shadow (o2): the closes map is the board's, the list is the sheet's.
    expect(r.verdicts.reading()!.at).toBe(T0);
  });
});

describe('the view', () => {
  const base = {
    choices: { 'never-started': 'shadow', 'claimant-crashed': 'shadow', 'claimant-gone': 'shadow', idle: 'shadow' } as const, updatedAt: 0, reading: null,
    closed7d: { 'never-started': 0, 'claimant-crashed': 0, 'claimant-gone': 0, idle: 0 }, refused7d: { 'never-started': 0, 'claimant-crashed': 0, 'claimant-gone': 0, idle: 0 }, nowMs: T0,
  };
  const reading = { at: T0, groups: { 'never-started': { would: [{ runId: 1, program: 'p', why: 'never-started' as const, at: T0 - 1 }], named: [] } } };

  it('three states per group: off, shadow, on, with the list only when the group is read and not off', () => {
    const states = (c: 'off' | 'shadow' | 'on') => runCloseViewOf({ ...base, names: [], choices: { 'never-started': c, 'claimant-crashed': c, 'claimant-gone': c, idle: c }, reading })
      .groups.map((g) => [g.group, g.state, g.list === null]);
    expect(states('shadow')).toEqual([['never-started', 'shadow', false], ['claimant-crashed', 'shadow', true], ['claimant-gone', 'shadow', true], ['idle', 'shadow', true]]);
    expect(states('on')).toEqual([['never-started', 'on', false], ['claimant-crashed', 'on', true], ['claimant-gone', 'on', true], ['idle', 'on', true]]);
    expect(states('off')).toEqual([['never-started', 'off', true], ['claimant-crashed', 'off', true], ['claimant-gone', 'off', true], ['idle', 'off', true]]);
  });

  it('the crash row lists what the dead-coordinator lane read, beside the never-started group, and the run-close lane never clears it', () => {
    const v = createRunVerdicts();
    v.setCrashReading({ would: [{ runId: 9, program: 'q', why: 'claimant-crashed', at: T0 + 5 }], named: [] }, T0);
    expect(v.reading()?.groups['claimant-crashed']?.would).toHaveLength(1);
    v.setReading(reading);
    v.setReading({ at: T0, groups: {} });
    const view = runCloseViewOf({ ...base, names: [], reading: v.reading() });
    expect(view.groups[1]!.list).toMatchObject({ now: 0, later: 1, would: [{ runId: 9, program: 'q' }] });
    v.setCrashReading(null, 0);
    expect(v.reading()?.groups['claimant-crashed']).toBeUndefined();
  });

  it('while coordination is paused every row reads held with no list; so do a reclaim pause and an unreadable registry', () => {
    for (const names of [[COORDINATOR_PAUSE_MARKER], [RECLAIM_PAUSE_MARKER], null]) {
      const v = runCloseViewOf({ ...base, names, reading });
      expect(v.groups.map((g) => [g.state, g.list])).toEqual([['held', null], ['held', null], ['held', null], ['held', null]]);
    }
  });

  it('a standing marker shows on whatever the row says, naming the override', () => {
    const v = runCloseViewOf({ ...base, names: [RUNS_EXPIRE_NEVER_STARTED_MARKER], choices: { 'never-started': 'off', 'claimant-crashed': 'shadow', 'claimant-gone': 'shadow', idle: 'shadow' }, reading });
    expect(v.groups[0]).toMatchObject({ state: 'on', choice: 'off', marker: 'set' });
    expect(v.groups[1]).toMatchObject({ state: 'shadow', marker: 'clear' });
  });

  it('closes and refusals of the last 7 days show per group', async () => {
    const r = await rig();
    const id = r.open('programme-a', 1);
    r.coord.db.prepare("UPDATE runs SET state = 'failed', closedAt = ?, closedBy = 'sweep', closeDetail = 'expired:never-started quiet-since=1' WHERE id = ?").run(T0 - H, id);
    const other = r.open('programme-b', 1);
    r.coord.db.prepare("UPDATE runs SET state = 'failed', closedAt = ?, closedBy = 'sweep', closeDetail = NULL WHERE id = ?").run(T0 - H, other);
    expect(closedByGroup(r.coord.sweepClosesBetween(T0 - 7 * 24 * H, T0 + 1))).toEqual({ 'never-started': 1, 'claimant-crashed': 1, 'claimant-gone': 0, idle: 0 });
    // A dispatch-abandon close is its own switch's: it counts under neither group.
    const dead = r.open('programme-c', 1);
    r.coord.db.prepare("UPDATE runs SET state = 'failed', closedAt = ?, closedBy = 'sweep', closeDetail = ? WHERE id = ?").run(T0 - H, DISPATCH_ABANDON_CLOSE_DETAIL, dead);
    expect(closedByGroup(r.coord.sweepClosesBetween(T0 - 7 * 24 * H, T0 + 1))).toEqual({ 'never-started': 1, 'claimant-crashed': 1, 'claimant-gone': 0, idle: 0 });
    // The claimant-gone rows name themselves in their close detail, and each row counts under the group that holds it (D-8078).
    for (const row of ['claimant-gone', 'claimant-stopped', 'name-reused']) {
      const gone = r.open(`programme-${row}`, 1);
      r.coord.db.prepare("UPDATE runs SET state = 'failed', closedAt = ?, closedBy = 'sweep', closeDetail = ? WHERE id = ?").run(T0 - H, `expired:${row}`, gone);
    }
    expect(closedByGroup(r.coord.sweepClosesBetween(T0 - 7 * 24 * H, T0 + 1))).toEqual({ 'never-started': 1, 'claimant-crashed': 1, 'claimant-gone': 3, idle: 0 });
    r.coord.recordRunCloseRefusal('never-started', id, 'claimant-changed', T0 - H);
    r.coord.recordRunCloseRefusal('never-started', id, 'claimant-changed', T0 - 30 * 60_000);   // the same refusal again: one row
    r.coord.recordRunCloseRefusal('claimant-crashed', other, 'x', T0 - 9 * 24 * H);               // older than 7 days
    expect(r.coord.runCloseRefusalCounts(T0 - 7 * 24 * H)).toEqual({ 'never-started': 1, 'claimant-crashed': 0, 'claimant-gone': 0, idle: 0 });
  });
});

describe('GET and POST /api/coord/run-close', () => {
  const setup = async (names: string[] = []) => {
    const r = await rig();
    const deps: Deps = { ...r.base, notifyLog: r.notifyLog, coord: r.coord, io: { ...r.base.io, readdirMeasured: async () => ({ ok: true as const, entries: names }) } } as Deps;
    const sessionAuth = (): GateDecision => ({ allow: true, verdict: 'ok', reason: 'session', device: null });
    const app = Fastify();
    registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
    apps.push(app);
    return { app, ...r };
  };
  const post = (app: FastifyInstance, payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/coord/run-close', payload: payload as Record<string, unknown> });

  it('a fresh database answers shadow for both groups', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'GET', url: '/api/coord/run-close' });
    expect(res.statusCode).toBe(200);
    expect(res.json().groups.map((g: { group: string; state: string }) => [g.group, g.state])).toEqual([['never-started', 'shadow'], ['claimant-crashed', 'shadow'], ['claimant-gone', 'shadow'], ['idle', 'shadow']]);
  });

  it('POST stores each choice for its group, answers the view, and records a change in the feed once', async () => {
    const { app, coord } = await setup();
    expect((await post(app, { group: 'never-started', choice: 'on' })).json().groups[0]).toMatchObject({ state: 'on', choice: 'on' });
    expect(coord.runCloseChoice('never-started')).toBe('on');
    expect(coord.runCloseChoice('claimant-crashed')).toBe('shadow');
    expect((await post(app, { group: 'never-started', choice: 'on' })).statusCode).toBe(200);
    expect((await post(app, { group: 'never-started', choice: 'shadow' })).json().groups[0]).toMatchObject({ state: 'shadow' });
    expect((await post(app, { group: 'claimant-crashed', choice: 'off' })).json().groups[1]).toMatchObject({ state: 'off' });
    const rows = coord.feedEvents(50).filter((e) => e.title === 'run close changed').map((e) => e.body);
    expect(rows).toEqual([
      'the never-started run-close group: shadow -> on; by flag-off',
      'the never-started run-close group: on -> shadow; by flag-off',
      'the claimant-crashed run-close group: shadow -> off; by flag-off',
    ]);
  });

  it('refuses any other body with bad-request and writes nothing', async () => {
    const { app, coord } = await setup();
    for (const body of [{}, { group: 'never-started' }, { choice: 'on' }, { group: 'nope', choice: 'on' }, { group: 'never-started', choice: 'live' },
      { group: 'never-started', choice: 'on', extra: 1 }, ['on']]) {
      const res = await post(app, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    }
    expect(coord.runCloseSetting()).toMatchObject({ neverStarted: 'shadow', claimantCrashed: 'shadow', claimantGone: 'shadow', idle: 'shadow', updatedAt: 0 });
  });

  it('while coordination is paused POST refuses to arm, and off and shadow still go through', async () => {
    for (const marker of [COORDINATOR_PAUSE_MARKER, RECLAIM_PAUSE_MARKER]) {
      const { app, coord } = await setup([marker]);
      const res = await post(app, { group: 'never-started', choice: 'on' });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ ok: false, error: 'coordination-paused' });
      expect(coord.runCloseChoice('never-started')).toBe('shadow');
      expect((await post(app, { group: 'never-started', choice: 'off' })).statusCode).toBe(200);
      expect((await post(app, { group: 'never-started', choice: 'shadow' })).statusCode).toBe(200);
      const view = (await app.inject({ method: 'GET', url: '/api/coord/run-close' })).json();
      expect(view.groups.map((g: { state: string; list: unknown }) => [g.state, g.list])).toEqual([['held', null], ['held', null], ['held', null], ['held', null]]);
    }
  });

  it('a registry that will not list refuses to arm', async () => {
    const r = await rig();
    const deps: Deps = { ...r.base, notifyLog: r.notifyLog, coord: r.coord, io: { ...r.base.io, readdirMeasured: async () => ({ ok: false as const, reason: 'unreadable' }) } } as Deps;
    const app = Fastify();
    registerCoordRoutes(app, deps, new Bus(), () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }), { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
    apps.push(app);
    const res = await post(app, { group: 'never-started', choice: 'on' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: 'registry-unread' });
  });
});
