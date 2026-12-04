// The start lane's row and its one writer (Overlord spec §3.2.1, C84 and C85; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Tasks 9 and 11). Ring L3, context C3. ONE table,
// `overlord_autostart` (no authority value: it is not in `OVERLORD_AUTHORITY_TABLES`), its ONE row (`id = 1`), and the only
// functions that write it: `recordLaneBoot` (the boot record and the held mark, once a boot, from `index.ts`) and
// `armLaneUnderConsentInTx` (the spent marks, with the lane's arm). Its reader is `overlordConsentStore.ts#autoStartRowRead`.
//
// THE ARM UNDER THE CONSENT (C85, D-9293). The writer takes only the consent actor (`isConsentActor`), and reads the consent
// again in its own transaction: the actor's record (`consentRefOf`) must be the one that reads `on` now, so a consent switched
// off, retired, held or confirmed again since the actor was minted refuses it. A spent mark counts only for the record it names
// (`lanesSpentFor`): a new confirm reads every mark cleared.
import type { DatabaseSync } from 'node:sqlite';
import type { LaneArmChoice, LaneArmLane } from '../../../shared/lane-arm.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import { consentRefOf, isConsentActor } from '../auth/attributionIdentity.js';
import { autoStartBootVerdict, decideLaneArmStartLane, type LaneArmStartLaneVerdict } from './overlordAutoStart.js';
import { autoStartRowRead, consentRead } from './overlordConsentStore.js';
import { laneArmRowViewOf, type LaneArmBaseline, type LaneArmRead, type LaneArmRecordCount } from './laneArm.js';
import { tx } from './tx.js';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The start lane's boot (C84), right after this process's own `response_boots` row: records this boot's epoch, and holds the
 *  consent's `on` record when a boot of a build without the lane came between. Never throws: answers the lines to log. */
export function recordLaneBoot(db: DatabaseSync, thisEpoch: number | 'unwritten', at: number): string[] {
  try {
    return tx(db, () => {
      const lane = autoStartRowRead(db);
      if (lane.kind === 'unreadable') return [`the Overlord's start lane: its row could not be read (${lane.detail}); its boot was not recorded`];
      const read = consentRead(db);
      let epochs: { ok: true; epochs: number[] } | { ok: false; detail: string };
      try {
        epochs = { ok: true, epochs: (db.prepare('SELECT epoch FROM response_boots').all() as { epoch: number }[]).map((r) => r.epoch) };
      } catch (e) {
        epochs = { ok: false, detail: message(e) };
      }
      const v = autoStartBootVerdict({
        thisEpoch, lastBootEpoch: lane.kind === 'row' ? lane.lastBootEpoch : null, epochs,
        onOpKey: read.word === 'on' ? read.values.opKey : null,
      });
      if (v.record === null && v.hold === null) return [...v.lines];
      const wasHeld = lane.kind === 'row' ? lane.heldOpKey : null;
      const wasEpoch = lane.kind === 'row' ? lane.lastBootEpoch : null;
      db.prepare(
        "INSERT INTO overlord_autostart (id, lastBootEpoch, heldOpKey, lanesSpent, updatedAt) VALUES (1, ?, ?, '[]', ?) "
        + 'ON CONFLICT(id) DO UPDATE SET lastBootEpoch = excluded.lastBootEpoch, heldOpKey = excluded.heldOpKey, updatedAt = excluded.updatedAt',
      ).run(v.record ?? wasEpoch, v.hold ?? wasHeld, at);
      return [...v.lines];
    });
  } catch (e) {
    return [`the Overlord's start lane: its boot could not be recorded (${message(e)})`];
  }
}

/** The lane's arm, as the store reads and writes it (`CoordStore.laneArmSetting`, `CoordStore.setLaneArm`), and the replay quiz's
 *  baseline (`quizStore.ts#quizBaselineRead`), handed in by the store's delegation so this module names no other table. */
export interface LaneArmPorts {
  readonly read: (lane: LaneArmLane) => LaneArmRead;
  readonly write: (lane: LaneArmLane, choice: LaneArmChoice, at: number) => void;
  readonly baseline: () => LaneArmBaseline;
  /** The floored rows' shadow record (`flowsStore.ts#countShadowSends`), which the shared rule requires (Kit wave 15). */
  readonly recorded: () => LaneArmRecordCount;
}

export type ArmUnderConsentResult =
  | { readonly ok: true; readonly verdict: LaneArmStartLaneVerdict }
  | { readonly ok: false; readonly reason: 'actor'; readonly detail: string };

/** The start lane's Live on one lane, under the consent actor, inside the caller's transaction (C85): the actor and the consent
 *  checked again here, then the row, the baseline and the marks read, the decider asked, and on `write` the arm and the mark
 *  written; on `mark-spent` the mark only. Any other verdict writes nothing. */
export function armLaneUnderConsentInTx(db: DatabaseSync, ports: LaneArmPorts, i: { lane: LaneArmLane; actor: RecordedActor; at: number }): ArmUnderConsentResult {
  if (!db.isTransaction) throw new Error('armLaneUnderConsentInTx: only inside the caller\'s tx()');
  if (!isConsentActor(i.actor)) return { ok: false, reason: 'actor', detail: 'only the start consent\'s actor arms a lane here' };
  const read = consentRead(db);
  const ref = consentRefOf(i.actor);
  if (read.word !== 'on' || read.values.opKey !== ref) {
    return { ok: false, reason: 'actor', detail: `the start consent no longer stands for this actor (it reads ${read.word})` };
  }
  const opKey = read.values.opKey;
  const lane = autoStartRowRead(db);
  if (lane.kind === 'unreadable') return { ok: true, verdict: { kind: 'unreadable', detail: lane.detail } };
  const spentList = lane.kind === 'row' && lane.lanesSpentFor === opKey ? lane.lanesSpent : [];
  const verdict = decideLaneArmStartLane({
    lane: i.lane, row: laneArmRowViewOf(i.lane, ports.read(i.lane)), baseline: ports.baseline(), recorded: ports.recorded(),
    ticked: (read.values.lanes as readonly string[]).includes(i.lane), spent: (spentList as readonly string[]).includes(i.lane),
  });
  if (verdict.kind !== 'write' && verdict.kind !== 'mark-spent') return { ok: true, verdict };
  if (verdict.kind === 'write') ports.write(i.lane, 'live', i.at);
  const marks = [...new Set([...spentList, i.lane])].sort();
  db.prepare(
    'INSERT INTO overlord_autostart (id, lanesSpent, lanesSpentFor, updatedAt) VALUES (1, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET lanesSpent = excluded.lanesSpent, lanesSpentFor = excluded.lanesSpentFor, updatedAt = excluded.updatedAt',
  ).run(JSON.stringify(marks), opKey, i.at);
  return { ok: true, verdict };
}
