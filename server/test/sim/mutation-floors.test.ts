// Mutation floors for deciders (Overlord W1a, D-8217): each decider's textual mutants run against its exhaustive test or
// seeded scenario, and its score may only rise. A new L1 decider adds one entry to MUTANT_SETS and one floor.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { mergeBaseText } from '../mergeBase.js';
import { COORD_BLOCKED_INVARIANTS, coordBlockedDay, type CoordBlockedModule } from './coordBlockedDay.js';
import { floorsFallen, rewriteRelativeImports, runMutants, type MutantSet, type SuiteCase } from './mutate.js';
import { FACE_MUTANT_SETS } from './faceSets.js';
import { HOME_MUTANT_SETS } from './homeSets.js';
import { MAIL_PACE_MUTANT_SETS } from './mailPaceSets.js';
import { MAIL_KEY_MUTANT_SETS } from './mailKeySets.js';
import { URGENT_MAIL_MUTANT_SETS } from './urgentMailSets.js';
import { MAIL_HOLD_POLICY_MUTANT_SETS } from './mailHoldPolicySets.js';
import { LAUNCH_PROFILE_MUTANT_SETS } from './launchProfileSets.js';
import { START_LOADS_MUTANT_SETS } from './startLoadsSets.js';
import { SANDBOX_MUTANT_SETS } from './sandboxSets.js';
import { COMPACTION_MUTANT_SETS } from './compactionSets.js';
import { RENEWAL_MUTANT_SETS } from './renewalDeciderSets.js';
import { GENERATION_START_MUTANT_SETS } from './generationStartSets.js';
import { PROBE_MUTANT_SETS } from './probeSets.js';
import { PROBE_DOOR_MUTANT_SETS } from './probeDoorSets.js';
import { OVERLORD_INBOX_MUTANT_SETS } from './overlordInboxSets.js';
import { FIXED_LINE_MAIL_MUTANT_SETS } from './fixedLineMailSets.js';
import { NOTES_MUTANT_SETS } from './notesMutants.js';
import { TIMER_MUTANT_SETS } from './timerSets.js';
import { ANCHOR_MUTANT_SETS } from './anchorSets.js';
import { CHECKPOINT_MUTANT_SETS } from './checkpointSets.js';
import { RENEWAL_ACT_MUTANT_SETS } from './renewalActSets.js';
import { QUIZ_MUTANT_SETS } from './quizSets.js';
import { PORTFOLIO_MUTANT_SETS } from './portfolioSets.js';
import { RATIFICATION_MUTANT_SETS } from './ratificationSets.js';
import { OVERLORD_HISTORY_MUTANT_SETS } from './overlordHistorySets.js';
import { HISTORY_DOOR_MUTANT_SETS } from './overlordHistoryDoorSets.js';
import { PUSH_OUTBOX_MUTANT_SETS } from './pushOutboxSets.js';
import { RESPONSES_MUTANT_SETS } from './responsesSets.js';
import { VOCABULARY_MUTANT_SETS } from './vocabularySets.js';
import { POOL_SET_MUTANT_SETS } from './poolSetSets.js';
import { CHAINED_JOURNAL_MUTANT_SETS } from './chainedJournalSets.js';
import { CHAINED_JOURNAL_FILE_MUTANT_SETS } from './chainedJournalFileSets.js';
import { OPERATOR_MODEL_MUTANT_SETS } from './operatorModelSets.js';
import { ANSWER_MARK_MUTANT_SETS } from './answerMarkSets.js';
import { SERVICEABILITY_MUTANT_SETS } from './serviceabilitySets.js';
import { OVERLORD_AUTHORITY_MUTANT_SETS } from './overlordAuthoritySets.js';
import { OVERLORD_ACT_JOURNAL_MUTANT_SETS } from './overlordActJournalSets.js';
import { OVERLORD_RESTORE_MUTANT_SETS } from './overlordRestoreSets.js';
import { HANDOFF_MUTANT_SETS } from './handoffSets.js';
import { ACT_KEY_MUTANT_SETS } from './actKeySets.js';
import { HOOK_REPORT_MUTANT_SETS } from './hookReportSets.js';
import { HOOK_READING_MUTANT_SETS } from './hookReadingSets.js';
import { FIRST_PROMPT_MUTANT_SETS } from './firstPromptSets.js';
import { DESIGNATION_MUTANT_SETS } from './designationSets.js';
import { DECISION_MODEL_MUTANT_SETS } from './decisionModelSets.js';
import { BINOMIAL_BOUND_MUTANT_SETS } from './binomialBoundSets.js';
import { PROGRAMME_FACTS_MUTANT_SETS } from './programmeFactsSets.js';
import { OVERLAPS_MUTANT_SETS } from './overlapsSets.js';
import { PRIVATE_NAMES_MUTANT_SETS } from './privateNamesSets.js';
import { RENEWAL_READING_MUTANT_SETS } from './renewalReadingSets.js';
import { GATE_MUTANT_SETS } from './gateSets.js';
import { OTHER_LANES_MUTANT_SETS } from './otherLanesSets.js';
import { PLAN_PHASES_MUTANT_SETS } from './planPhasesSets.js';
import { PLAN_TICKET_DONE_MUTANT_SETS } from './planTicketDoneSets.js';
import { PLAN_EPIC_WAVES_MUTANT_SETS } from './planEpicWavesSets.js';
import { WORK_MAP_MUTANT_SETS } from './workMapSets.js';
import { DONE_TEST_MUTANT_SETS } from './doneTestSets.js';
import { LADDER_MUTANT_SETS } from './ladderSets.js';
import { ACT_CATALOGUE_MUTANT_SETS } from './actCatalogueSets.js';
import { SEQUENCE_MUTANT_SETS } from './sequenceSets.js';
import { INVARIANT_MUTANT_SETS } from './invariantSets.js';
import { READINESS_MUTANT_SETS } from './readinessSets.js';
import { SEQUENCE_DOOR_MUTANT_SETS } from './sequenceDoorSets.js';
import { BOARD_MUTANT_SETS } from './overlordBoardSets.js';
import { ACCOUNT_LOAD_MUTANT_SETS } from './accountLoadSets.js';
import { LABEL_QUEUE_MUTANT_SETS } from './labelQueueSets.js';
import { FORECAST_MUTANT_SETS } from './forecastSets.js';
import { APPROVAL_DENY_FLOOR_MUTANT_SETS } from './approvalDenyFloorSets.js';
import { APPROVAL_ENVELOPE_MUTANT_SETS } from './approvalEnvelopeSets.js';
import { APPROVAL_PARK_MUTANT_SETS } from './approvalParkSets.js';
import { PROGRAMME_HEALTH_MUTANT_SETS } from './programmeHealthSets.js';
import { WITNESS_MUTANT_SETS } from './witnessSets.js';
import { ISOLATION_MUTANT_SETS } from './isolationSets.js';
import { CHAT_MUTANT_SETS } from './chatSets.js';
import { REPLY_MUTANT_SETS } from './replySets.js';
import { REQUEST_MUTANT_SETS } from './requestSets.js';
import { REQUEST_ID_MUTANT_SETS } from './requestIdSets.js';
import { ACT_ROWS_MUTANT_SETS } from './overlordActsSets.js';
import { FOLLOW_UP_MUTANT_SETS } from './followUpSets.js';
import { REQUEST_ANSWER_MUTANT_SETS } from './requestAnswerSets.js';
import { OP_KEY_MUTANT_SETS } from './overlordOpKeySets.js';
import { RELAY_MUTANT_SETS } from './relaySets.js';
import { ACT_READS_MUTANT_SETS } from './actReadsSets.js';
import { NEXT_STEP_MUTANT_SETS } from './nextStepSets.js';
import { SPEND_MUTANT_SETS } from './spendSets.js';
import { RESEARCH_MUTANT_SETS } from './researchSets.js';
import { AUTOSTART_MUTANT_SETS } from './autoStartSets.js';
import { AUTOSTART_LINE_MUTANT_SETS } from './autoStartLineSets.js';
import { CONSENT_WIRE_MUTANT_SETS } from './consentWireSets.js';
import { START_LINE_MUTANT_SETS } from './startLineSets.js';
import { simulate } from './run.js';
import {
  CARD_BLOCK_KEY, CARD_BLOCK_SET, CARD_NEVER_EMPTY_KEY, CARD_NEVER_EMPTY_SET, CARD_ONE_LINE_KEY, CARD_ONE_LINE_SET, CARD_TRIM_KEY,
  CARD_TRIM_SET, CARD_ROLE_KEY, CARD_ROLE_SET,
} from './cardMutants.js';
import { counterSuite, type Counter } from '../continuityCompactionsCases.js';

interface CompactionsModule { compactionsSince: Counter }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const FLOORS = JSON.parse(readFileSync(path.join(HERE, 'mutation-floors.json'), 'utf8')) as Record<string, number>;
const KEY = 'server/src/coord/stall.ts#stallCoordBlockedStep';
const SEEDS = Array.from({ length: 32 }, (_, i) => i + 1);

const COORD_BLOCKED_SET: MutantSet<CoordBlockedModule> = {
  modulePath: path.join(ROOT, 'server/src/coord/stall.ts'),
  mutants: [
    { id: 'M1', old: 'if (now - oldest.since < COORD_BLOCKED_HELD_MS) return 0;', new: 'if (now - oldest.since < COORD_BLOCKED_OLD_MS) return 0;' },
    { id: 'M2', old: 'Math.max(prev.rung, stallCoordRungNow(si, oldest, now))', new: 'stallCoordRungNow(si, oldest, now)' },
    { id: 'M3', old: 'input.episode ?? { since: oldest.since, rung: 0 }', new: '{ since: oldest.since, rung: 0 }' },
    { id: 'M4', old: 'if (oldest === undefined) return closed;', new: 'if (oldest === undefined) return { verdict: VERDICT_NONE, episode: input.episode };' },
    // M5 and M6 came from review run 1796: the decider hands back no episode, and the push comes one sweep late.
    { id: 'M5', old: "rung: 2, key: prev.since, to: 'operator' },\n    episode,", new: "rung: 2, key: prev.since, to: 'operator' },\n    episode: null," },
    { id: 'M6', old: 'if (now - oldest.since < COORD_BLOCKED_HELD_MS) return 0;', new: 'if (now - oldest.since <= COORD_BLOCKED_HELD_MS) return 0;' },
  ],
  suite(mod) {
    const cases: Record<string, SuiteCase> = {};
    for (const seed of SEEDS) {
      cases[`seed ${seed}`] = async () => {
        const r = await simulate(coordBlockedDay(mod), seed, COORD_BLOCKED_INVARIANTS);
        if (r.violations.length > 0) throw new Error(`${r.violations[0]!.invariant}: ${r.violations[0]!.message}`);
      };
    }
    return cases;
  },
};

// Overlord W1a, context readings: the compaction counter, against the very cases its suite asserts.
const COMPACTIONS_KEY = 'server/src/continuity/compactions.ts#compactionsSince';
const COMPACTIONS_SET: MutantSet<CompactionsModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/compactions.ts'),
  mutants: [
    { id: 'C1 pair across triggers', old: 'return pre.trigger === post.trigger\n    && ', new: 'return ' },
    { id: 'C2 window <= to <', old: 'post.at - pre.at <= COMPACTION_PAIR_MS', new: 'post.at - pre.at < COMPACTION_PAIR_MS' },
    { id: 'C3 count posts only', old: 'return pres.length + posts.length - matched;', new: 'return posts.length;' },
    { id: 'C4 transcripts ignored', old: '(pre.transcript === null || post.transcript === null || pre.transcript === post.transcript)', new: 'true' },
    { id: 'C5 since exclusive', old: 'l.at >= sinceMs && ', new: 'l.at > sinceMs && ' },
    { id: 'C6 a post before its pre pairs', old: 'post.at >= pre.at && ', new: '' },
    { id: 'C7 every scope counted', old: " && l.scope === 'main'", new: '' },
    { id: 'C8 a refused line counted as a pre', old: "kept.filter((l) => l.phase === 'pre')", new: "kept.filter((l) => l.phase !== 'post')" },
    { id: 'C9 first-found pairing, not maximum', old: 'if (preOf[i] === -1 || augment(preOf[i]!, seen))', new: 'if (preOf[i] === -1)' },
  ],
  suite: (mod) => counterSuite(mod.compactionsSince),
};

// #2726: the peer bound's decider (plan docs/superpowers/plans/2026-11-10-overlord/w1a-invited-replies.md, Task 6). Its
// suite is the decider's own cases, run over the loaded module; every mutant must be killed.
type PeerBoundModule = typeof import('../../src/coord/peerBound.js');
const PEER_KEY = 'server/src/coord/peerBound.ts#peerMailVerdict';
const PEER_SET: MutantSet<PeerBoundModule> = {
  modulePath: path.join(ROOT, 'server/src/coord/peerBound.ts'),
  mutants: [
    { id: 'P1', old: 'if (f.outstanding >= PEER_MAIL_MAX_OUTSTANDING) {', new: 'if (f.outstanding > PEER_MAIL_MAX_OUTSTANDING) {' },
    { id: 'P2', old: 'if (f.hourAts.length >= PEER_MAIL_HOURLY) {', new: 'if (f.hourAts.length > PEER_MAIL_HOURLY) {' },
    { id: 'P3', old: 'f.hourAts[f.hourAts.length - PEER_MAIL_HOURLY]!', new: 'f.hourAts[0]!' },
    { id: 'P4', old: 'if (inv.invited) return', new: 'if (inv.invited && !f.duplicate) return' },
    { id: 'P5', old: 'if (f.duplicate) {', new: 'if (f.duplicate && f.outstanding < PEER_MAIL_MAX_OUTSTANDING) {' },
    { id: 'C1', old: 'if (inv === null) return', new: 'if (inv === null && f.kind !== \'answer\') return' },
    { id: 'C2', old: "if (f.kind !== 'answer') return", new: 'if (false) return' },
    { id: 'C3', old: 'if (inv.invitee !== f.fromId) return', new: 'if (false) return' },
    { id: 'C4', old: 'if (inv.inviter !== f.toId) return', new: 'if (false) return' },
    { id: 'C5', old: 'if (inv.answered) return', new: 'if (false) return' },
    // Review 1907 F1: only an unasked mail invites, and never one to oneself.
    { id: 'C6', old: 'if (inv.inviter === inv.invitee) return', new: 'if (false) return' },
    { id: 'C7', old: 'if (inv.isReply) return', new: 'if (false) return' },
    { id: 'R1', old: "retry: { on: 'ack', toId: f.toId }", new: "retry: { on: 'ack', toId: f.fromId }" },
    { id: 'H1', old: 'const hint = inv.why !== null ? notInvited', new: 'const hint = inv.why === null ? notInvited' },
  ],
  suite(mod) {
    const NOW = 1_800_000_000_000;
    const HOUR = 3_600_000;
    const INVITE = { mailId: 41, inviter: 'demo-calm-ridge', invitee: 'demo-quiet-mesa', isReply: false, answered: false };
    type Facts = Parameters<PeerBoundModule['peerMailVerdict']>[0];
    const f = (over: Partial<Facts> = {}): Facts => ({ fromId: 'demo-quiet-mesa', toId: 'demo-calm-ridge',
      kind: 'question', inReplyTo: null, invitation: null, duplicate: false, outstanding: 0, hourAts: [], now: NOW, ...over });
    const ats = (n: number): number[] => Array.from({ length: n }, (_, i) => NOW - HOUR + 1_000 * (i + 1));
    const v = (over: Partial<Facts> = {}) => mod.peerMailVerdict(f(over)) as Record<string, unknown>;
    const reply = (over: Partial<Facts> = {}): Partial<Facts> => ({ kind: 'answer', inReplyTo: 7, invitation: INVITE,
      duplicate: true, outstanding: 3, hourAts: ats(12), ...over });
    const notInvited = (over: Partial<Facts>): void => { expect(v(reply({ duplicate: false, ...over }))['verdict']).toBe('peer-quota'); };
    return {
      bounded: () => { expect(v()).toEqual({ verdict: 'bounded' }); },
      'pair edge': () => { expect(v({ outstanding: 2 })['verdict']).toBe('bounded'); expect(v({ outstanding: 3 })['verdict']).toBe('peer-quota'); },
      'hour edge': () => { expect(v({ hourAts: ats(11) })['verdict']).toBe('bounded'); expect(v({ hourAts: ats(12) })['verdict']).toBe('peer-quota'); },
      'duplicate before the pair': () => { expect(v({ duplicate: true, outstanding: 3 })['verdict']).toBe('duplicate'); },
      'invited before every arm': () => { expect(v(reply())).toEqual({ verdict: 'invited', answersMail: 41 }); },
      'no delivery': () => { notInvited({ invitation: null }); },
      'not an answer': () => { notInvited({ kind: 'status' }); },
      'not to the sender': () => { notInvited({ invitation: { ...INVITE, invitee: 'demo-b' } }); },
      'not from the recipient': () => { notInvited({ invitation: { ...INVITE, inviter: 'demo-b' } }); },
      'already answered': () => { notInvited({ invitation: { ...INVITE, answered: true } }); },
      'a mail to oneself': () => { notInvited({ fromId: 'demo-calm-ridge', invitation: { ...INVITE, invitee: 'demo-calm-ridge' } }); },
      'an invited reply': () => { notInvited({ invitation: { ...INVITE, isReply: true } }); },
      'pair retry names the recipient': () => { expect(v({ outstanding: 3 })['retry']).toEqual({ on: 'ack', toId: 'demo-calm-ridge' }); },
      'hour retry at the 12th newest': () => {
        const h = ats(13);
        expect(v({ hourAts: h })['retry']).toEqual({ on: 'time', at: h[1]! + HOUR });
      },
      'the hint without inReplyTo, the reason with one': () => {
        expect(String(v({ outstanding: 3 })['detail'])).toContain('is outside this bound');
        expect(String(v({ outstanding: 3, kind: 'answer', inReplyTo: 7 })['detail'])).toContain('not an invited reply');
      },
    };
  },
};

// Overlord W1 home B, Task 7 (plan w1-home.md): the place mark's decider, against the cases `continuity-place-mark.test.ts`
// asserts, written out here as suite cases over the loaded module. P1 to P4 are the plan's; P5 to P9 pin the edges (the minute's
// edge, an unread mark, a future mark, no session designated and an absent mark).
type PlaceMarkModule = typeof import('../../src/continuity/placeMark.js');
const PLACE_MARK_KEY = 'server/src/continuity/placeMark.ts#placeMarkDue';
const PLACE_MARK_SET: MutantSet<PlaceMarkModule> = {
  modulePath: path.join(ROOT, 'server/src/continuity/placeMark.ts'),
  mutants: [
    { id: 'P1 write on a hidden frame', old: "if (!i.visible) return 'skip';", new: '' },
    { id: 'P2 write for another session', old: "if (i.bound.sessionId !== i.frameSessionId) return 'skip';", new: '' },
    { id: 'P3 write when the designation is unread', old: "if (i.bound.kind === 'unread') return 'skip';",
      new: "if (i.bound.kind === 'unread') return i.markAtMs === 'unread' ? 'skip' : 'write';" },
    { id: 'P4 ignore the minute', old: "return i.markAtMs <= i.nowMs && i.nowMs - i.markAtMs < PLACE_MARK_EVERY_MS ? 'skip' : 'write';", new: "return 'write';" },
    { id: 'P5 the minute is exclusive', old: 'i.nowMs - i.markAtMs < PLACE_MARK_EVERY_MS', new: 'i.nowMs - i.markAtMs <= PLACE_MARK_EVERY_MS' },
    { id: 'P6 write when the mark is unread', old: "if (i.markAtMs === 'unread') return 'skip';", new: "if (i.markAtMs === 'unread') return 'write';" },
    { id: 'P7 a mark from the future holds', old: 'return i.markAtMs <= i.nowMs && ', new: 'return ' },
    { id: 'P8 write when no session is designated', old: "if (i.bound.kind === 'not-designated') return 'skip';", new: "if (i.bound.kind === 'not-designated') return 'write';" },
    { id: 'P9 never write on an absent mark', old: "if (i.markAtMs === 'absent') return 'write';", new: "if (i.markAtMs === 'absent') return 'skip';" },
  ],
  suite(mod) {
    const NOW = 1_800_000_000_000;
    type Facts = Parameters<PlaceMarkModule['placeMarkDue']>[0];
    const f = (over: Partial<Facts> = {}): Facts => ({ frameSessionId: 'lane-a-overlord', visible: true,
      bound: { kind: 'bound', sessionId: 'lane-a-overlord' }, markAtMs: 'absent', nowMs: NOW, ...over });
    const due = (over: Partial<Facts> = {}): string => mod.placeMarkDue(f(over));
    return {
      'the bound session, a visible frame, no mark: write': () => { expect(due()).toBe('write'); },
      'a hidden frame': () => { expect(due({ visible: false })).toBe('skip'); expect(due({ visible: false, markAtMs: NOW - 600_000 })).toBe('skip'); },
      'another session': () => { expect(due({ frameSessionId: 'lane-b-project-a' })).toBe('skip'); },
      'no session designated': () => { expect(due({ bound: { kind: 'not-designated' } })).toBe('skip'); },
      'an unread designation, with the mark absent, old or readable': () => {
        for (const markAtMs of ['absent', NOW - 600_000, NOW] as const) expect(due({ bound: { kind: 'unread' }, markAtMs })).toBe('skip');
      },
      'an unread mark': () => { expect(due({ markAtMs: 'unread' })).toBe('skip'); },
      'the minute, at its edge': () => {
        expect(due({ markAtMs: NOW })).toBe('skip');
        expect(due({ markAtMs: NOW - 59_999 })).toBe('skip');
        expect(due({ markAtMs: NOW - 60_000 })).toBe('write');
        expect(due({ markAtMs: NOW - 300_000 })).toBe('write');
      },
      'a mark from the future is refreshed': () => { expect(due({ markAtMs: NOW + 1 })).toBe('write'); expect(due({ markAtMs: NOW + 3_600_000 })).toBe('write'); },
    };
  },
};

const MUTANT_SETS: Record<string, MutantSet<never>> = {
  [KEY]: COORD_BLOCKED_SET as MutantSet<never>,
  [PEER_KEY]: PEER_SET as MutantSet<never>,
  [PLACE_MARK_KEY]: PLACE_MARK_SET as MutantSet<never>,
  [CARD_TRIM_KEY]: CARD_TRIM_SET as MutantSet<never>,
  [CARD_NEVER_EMPTY_KEY]: CARD_NEVER_EMPTY_SET as MutantSet<never>,
  [CARD_ONE_LINE_KEY]: CARD_ONE_LINE_SET as MutantSet<never>,
  [CARD_BLOCK_KEY]: CARD_BLOCK_SET as MutantSet<never>,
  [CARD_ROLE_KEY]: CARD_ROLE_SET as MutantSet<never>,
  [COMPACTIONS_KEY]: COMPACTIONS_SET as MutantSet<never>,
  ...RENEWAL_MUTANT_SETS,
  ...GENERATION_START_MUTANT_SETS,
  ...MAIL_PACE_MUTANT_SETS,
  ...MAIL_KEY_MUTANT_SETS,
  ...URGENT_MAIL_MUTANT_SETS,
  ...MAIL_HOLD_POLICY_MUTANT_SETS,
  ...FACE_MUTANT_SETS,
  ...HOME_MUTANT_SETS,
  ...LAUNCH_PROFILE_MUTANT_SETS,
  ...START_LOADS_MUTANT_SETS,
  ...SANDBOX_MUTANT_SETS,
  ...COMPACTION_MUTANT_SETS,
  ...PROBE_MUTANT_SETS,
  ...PROBE_DOOR_MUTANT_SETS,
  ...OVERLORD_INBOX_MUTANT_SETS,
  ...FIXED_LINE_MAIL_MUTANT_SETS,
  ...NOTES_MUTANT_SETS,
  ...TIMER_MUTANT_SETS,
  ...ANCHOR_MUTANT_SETS,
  ...CHECKPOINT_MUTANT_SETS,
  ...RENEWAL_ACT_MUTANT_SETS,
  ...QUIZ_MUTANT_SETS,
  ...PORTFOLIO_MUTANT_SETS,
  ...RATIFICATION_MUTANT_SETS,
  ...OVERLORD_HISTORY_MUTANT_SETS,
  ...HISTORY_DOOR_MUTANT_SETS,
  ...PUSH_OUTBOX_MUTANT_SETS,
  ...VOCABULARY_MUTANT_SETS,
  ...POOL_SET_MUTANT_SETS,
  ...CHAINED_JOURNAL_MUTANT_SETS,
  ...CHAINED_JOURNAL_FILE_MUTANT_SETS,
  ...OPERATOR_MODEL_MUTANT_SETS,
  ...RESPONSES_MUTANT_SETS,
  ...ANSWER_MARK_MUTANT_SETS,
  ...SERVICEABILITY_MUTANT_SETS,
  ...OVERLORD_AUTHORITY_MUTANT_SETS,
  ...OVERLORD_ACT_JOURNAL_MUTANT_SETS,
  ...OVERLORD_RESTORE_MUTANT_SETS,
  ...HANDOFF_MUTANT_SETS,
  ...ACT_KEY_MUTANT_SETS,
  ...HOOK_REPORT_MUTANT_SETS,
  ...HOOK_READING_MUTANT_SETS,
  ...FIRST_PROMPT_MUTANT_SETS,
  ...DESIGNATION_MUTANT_SETS,
  ...BINOMIAL_BOUND_MUTANT_SETS,
  ...DECISION_MODEL_MUTANT_SETS,
  ...PROGRAMME_FACTS_MUTANT_SETS,
  ...OVERLAPS_MUTANT_SETS,
  ...PRIVATE_NAMES_MUTANT_SETS,
  ...RENEWAL_READING_MUTANT_SETS,
  ...GATE_MUTANT_SETS,
  ...OTHER_LANES_MUTANT_SETS,
  ...PLAN_PHASES_MUTANT_SETS,
  ...PLAN_TICKET_DONE_MUTANT_SETS,
  ...PLAN_EPIC_WAVES_MUTANT_SETS,
  ...WORK_MAP_MUTANT_SETS,
  ...DONE_TEST_MUTANT_SETS,
  ...LADDER_MUTANT_SETS,
  ...ACT_CATALOGUE_MUTANT_SETS,
  ...SEQUENCE_MUTANT_SETS,
  ...INVARIANT_MUTANT_SETS,
  ...READINESS_MUTANT_SETS,
  ...SEQUENCE_DOOR_MUTANT_SETS,
  ...BOARD_MUTANT_SETS,
  ...FORECAST_MUTANT_SETS,
  ...APPROVAL_DENY_FLOOR_MUTANT_SETS,
  ...APPROVAL_ENVELOPE_MUTANT_SETS,
  ...APPROVAL_PARK_MUTANT_SETS,
  ...PROGRAMME_HEALTH_MUTANT_SETS,
  ...WITNESS_MUTANT_SETS,
  ...ISOLATION_MUTANT_SETS,
  ...CHAT_MUTANT_SETS,
  ...REPLY_MUTANT_SETS,
  ...ACCOUNT_LOAD_MUTANT_SETS,
  ...LABEL_QUEUE_MUTANT_SETS,
  ...REQUEST_MUTANT_SETS,
  ...REQUEST_ID_MUTANT_SETS,
  ...ACT_ROWS_MUTANT_SETS,
  ...FOLLOW_UP_MUTANT_SETS,
  ...REQUEST_ANSWER_MUTANT_SETS,
  ...OP_KEY_MUTANT_SETS,
  ...RELAY_MUTANT_SETS,
  ...ACT_READS_MUTANT_SETS,
  ...NEXT_STEP_MUTANT_SETS,
  ...SPEND_MUTANT_SETS,
  ...RESEARCH_MUTANT_SETS,
  ...AUTOSTART_MUTANT_SETS,
  ...AUTOSTART_LINE_MUTANT_SETS,
  ...CONSENT_WIRE_MUTANT_SETS,
  ...START_LINE_MUTANT_SETS,
};

it('rewriteRelativeImports makes ./ and ../ absolute and leaves bare specifiers', () => {
  const out = rewriteRelativeImports(`import { a } from '../x.js';\nimport b from 'node:fs';\n`, '/r/src/coord');
  expect(out).toContain(`from '${path.resolve('/r/src/x.js')}'`);
  expect(out).toContain(`from 'node:fs'`);
});
it('BASELINE: an unmutated copy loaded the same way runs and passes every suite case', async () => {
  const r = await runMutants({ ...MUTANT_SETS[KEY]!, mutants: [] });
  expect([r.results, r.baselineCases]).toEqual([[], 32]);
}, 60_000);
it('a baseline whose case fails unmutated is a failure, never a run of kills', async () => {
  const broken = { ...MUTANT_SETS[KEY]!, suite: () => ({ broken: () => { throw new Error('unmutated'); } }) };
  await expect(runMutants(broken)).rejects.toThrow(/baseline failed: broken: Error: unmutated/);
}, 60_000);
it('a baseline that ran no case is a failure, never a pass', async () => {
  await expect(runMutants({ ...MUTANT_SETS[KEY]!, mutants: [], suite: () => ({}) })).rejects.toThrow(/baseline/);
}, 60_000);
it('a mutant whose old text is absent is invalid, and the run throws', async () => {
  await expect(runMutants({ ...MUTANT_SETS[KEY]!, mutants: [{ id: 'x', old: 'no such text', new: '' }] }))
    .rejects.toThrow(/invalid: x/);
}, 60_000);
it('a mutant that does not compile is invalid, never killed', async () => {
  const old = 'if (oldest === undefined) return closed;';
  await expect(runMutants({ ...MUTANT_SETS[KEY]!, mutants: [{ id: 'syntax', old, new: 'if (' }] }))
    .rejects.toThrow(/invalid: syntax/);
}, 60_000);
it.each(Object.keys(MUTANT_SETS))('%s: every mutant is killed, and the score is at least its floor', async (key) => {
  const r = await runMutants(MUTANT_SETS[key]!);
  expect(r.results.filter((x) => x.status !== 'killed')).toEqual([]);
  expect(r.score).toBeGreaterThanOrEqual(FLOORS[key]!);
}, 120_000);
it('the floors and the mutant sets name the same deciders', () => {
  expect(Object.keys(FLOORS).sort()).toEqual(Object.keys(MUTANT_SETS).sort());
});
it('CONTROL: floorsFallen names a lowered floor and a removed one, and nothing else', () => {
  expect(floorsFallen({ a: 1, b: 0.5, c: 0.5 }, { a: 0.75, b: 0.75 })).toEqual(['a', 'c']);
});
it('no floor falls below its value at the merge-base with origin/main', () => {
  const base = mergeBaseText(ROOT, 'server/test/sim/mutation-floors.json');
  if (base === null) { console.warn('mutation-floors: no floors file at the merge-base with origin/main, skipped'); return; }
  expect(floorsFallen(JSON.parse(base) as Record<string, number>, FLOORS)).toEqual([]);
});
