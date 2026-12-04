// The start lane's deciders (Overlord spec §3.2.1, C84 and C85; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Tasks 9 and 11). Ring L1, context C3 (Table 11.5 places the start lane there): no fs, no clock, no randomness. The store
// (`overlordAutoStartStore.ts`) gathers the facts and writes what these answer.
//
// THE BOOT VERDICT (C84). Every server boot writes one `response_boots` row, and the lane records the epoch of each boot of a
// build that has the lane. A row between the lane's last recorded boot and this one is a boot of a build WITHOUT the lane (the
// console's rollback, `overlord rollback`, the watchdog's rollback, the fallback deploy script), and while such a build ran the
// consent's guards did not exist; so the consent's `on` record is held, and reads `unconfirmed` until the operator confirms
// again. The epoch is the row's id and the newest row is never deleted, so the comparison is by epoch, never by time.
//
// THE START LANE'S ARM (C85). The start lane may set a lane live only when the confirmed record ticked it, the lane is not spent
// for that record, and the two Live doors' shared rule (`laneArm.ts#laneArmRowRefusal`) passes. A lane already live is marked
// spent without a write, so a lane the operator later sets back to shadow is never armed again under the same record.
import { laneArmGate, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import { AUTOSTART_CAUSE_MAP, AUTOSTART_GATE_MAP, AUTOSTART_STOP_MAP, AUTOSTART_VERDICT_MAP } from '../../../shared/overlord-autostart.js';
import { isW1aArmRow } from '../continuity/quiz.js';
import { laneArmRowRefusal, type LaneArmBaseline } from './laneArm.js';
import { DESIGNATE_LANES } from './overlordDesignation.js';

/** The boot's facts. `thisEpoch` is this process's own `response_boots` epoch, or `unwritten` when its row could not be
 *  written; `epochs` every `response_boots` epoch the store read, or why it could not; `onOpKey` the consent's `on` record's key,
 *  or null when the consent is not `on`. */
export interface AutoStartBootFacts {
  readonly thisEpoch: number | 'unwritten';
  readonly lastBootEpoch: number | null;
  readonly epochs: { readonly ok: true; readonly epochs: readonly number[] } | { readonly ok: false; readonly detail: string };
  readonly onOpKey: string | null;
}

/** What the boot writes: the epoch the lane records as its own (or none), the record to hold (or none), and lines to log. */
export interface AutoStartBootVerdict {
  readonly record: number | null;
  readonly hold: string | null;
  readonly lines: readonly string[];
}

export function autoStartBootVerdict(f: AutoStartBootFacts): AutoStartBootVerdict {
  const record = f.thisEpoch === 'unwritten' ? null : f.thisEpoch;
  if (f.onOpKey === null) return { record, hold: null, lines: [] };
  // Every arm that cannot tell holds the record: the safe direction is a consent that waits for the operator.
  if (f.thisEpoch === 'unwritten') {
    return { record, hold: f.onOpKey, lines: ['the Overlord\'s start lane: this boot\'s row was not written, so the start consent is held until it is confirmed again'] };
  }
  if (!f.epochs.ok) {
    return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: the boot rows could not be read (${f.epochs.detail}), so the start consent is held until it is confirmed again`] };
  }
  if (f.lastBootEpoch === null) return { record, hold: null, lines: [] };
  if (f.lastBootEpoch >= f.thisEpoch) {
    return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: its last recorded boot (${f.lastBootEpoch}) is not before this one (${f.thisEpoch}), so the start consent is held until it is confirmed again`] };
  }
  const last = f.lastBootEpoch;
  const now = f.thisEpoch;
  const foreign = f.epochs.epochs.filter((e) => e > last && e < now);
  if (foreign.length === 0) return { record, hold: null, lines: [] };
  return { record, hold: f.onOpKey, lines: [`the Overlord's start lane: ${foreign.length} boot(s) of a build without the lane since its last boot, so the start consent is held until it is confirmed again`] };
}

/** The start lane's Live on one lane, under the standing consent actor (the writer checked the actor and read the consent). */
export type LaneArmStartLaneVerdict =
  | { readonly kind: 'not-w1a' }
  | { readonly kind: 'gated'; readonly reason: string }
  | { readonly kind: 'unreadable'; readonly detail: string }
  | { readonly kind: 'baseline-missing' }
  | { readonly kind: 'not-ticked' }
  | { readonly kind: 'spent' }
  | { readonly kind: 'mark-spent'; readonly lane: LaneArmLane }
  | { readonly kind: 'write'; readonly lane: LaneArmLane };

/** The start lane's own verdict words: a lane the record did not tick, and one already live that is marked spent. A verdict's
 *  `kind`, never a refusal sent on the wire: the coordination directory's kebab-token census admits them here. The shared rule's
 *  words (`baseline-missing`, `lane-gated`) are the lane-arm card's own. */
const START_LANE_WORD_MAP = { 'not-ticked': true, 'mark-spent': true } as const;
const AUTOSTART_KEBABS: ReadonlySet<string> = new Set(
  [AUTOSTART_VERDICT_MAP, AUTOSTART_STOP_MAP, AUTOSTART_CAUSE_MAP, AUTOSTART_GATE_MAP].flatMap((m) => Object.keys(m)).filter((w) => w.includes('-')),
);
/** The lane's own two words and every kebab word of its four maps (`shared/overlord-autostart.ts`): verdicts, stops, causes and
 *  gates, which the decider spells as literals and the lane's reading carries; none is sent as a refusal. */
export const isStartLaneKebab = (word: string): boolean => Object.hasOwn(START_LANE_WORD_MAP, word) || AUTOSTART_KEBABS.has(word);

/** Beside `decideLaneArmPost` and `decideLaneArmCoordLive`, on their shared rule: a W1a row only, never one whose gate stands,
 *  never over an unreadable row, and only once the replay quiz's baseline exists; then only a lane the record ticked and not
 *  spent for it; a lane already live is marked spent and not written. `gate` is `laneArmGate(lane)`; a caller passes another only
 *  to drive a gated lane in a test. */
export function decideLaneArmStartLane(i: {
  readonly lane: LaneArmLane; readonly row: LaneArmRowView; readonly baseline: LaneArmBaseline;
  readonly ticked: boolean; readonly spent: boolean; readonly gate?: string | null;
}): LaneArmStartLaneVerdict {
  if (!isW1aArmRow(i.lane)) return { kind: 'not-w1a' };
  const gate = i.gate === undefined ? laneArmGate(i.lane) : i.gate;
  if (gate !== null) return { kind: 'gated', reason: gate };
  const refused = laneArmRowRefusal(i.lane, i.row, true, i.baseline);
  if (refused !== null) return refused;
  if (!i.ticked) return { kind: 'not-ticked' };
  if (i.spent) return { kind: 'spent' };
  return i.row.live ? { kind: 'mark-spent', lane: i.lane } : { kind: 'write', lane: i.lane };
}

// ── PR 2: the decider (plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`, Tasks 4 to 6) ────────────────────────

/** C86's digest, "unchanged inputs, on a stable measure": a canonical string, compared by equality (open choice 4). It covers the
 *  build pair, the launch profile's digest, the set's MEMBERS (`overlordDesignation.ts#overlordMembers`, sorted), the three lanes'
 *  STORED choices (not whether they are live) and the consent record's key. Servability, sign-out, limits other than `disabled`,
 *  holds and the set's pool order never enter it, so a flapping account never resets the count. */
export function autoStartDigestOf(i: {
  readonly builds: { readonly server: string | null; readonly fleet: string | null };
  readonly profileDigest: string;
  readonly members: readonly string[];
  readonly lanes: readonly LaneArmRowView[];
  readonly consentOpKey: string;
}): string {
  const lanesPart = DESIGNATE_LANES.map((l) => [l, i.lanes.find((v) => v.lane === l)?.stored ?? 'unread']);
  return JSON.stringify(['autostart-digest-v1', i.builds.server, i.builds.fleet, i.profileDigest, [...i.members].sort(), lanesPart, i.consentOpKey]);
}
