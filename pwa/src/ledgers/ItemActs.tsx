// The controls an item or a review cap carries on `/waiting` (runs rebuild §8.7 and §10, F21; D-8076): one tap plus a confirm,
// on the row and in the item view, from this one place.
//   * An end-request item (`ItemAction` verb `end-run`): "Abandon run", which opens the single `AbandonSheet` whose confirm
//     calls `POST /api/items/:id/act`, and "Keep the run", which opens `KeepRunSheet` whose confirm calls `/decline`.
//   * A refused-close item (`ItemAction` verb `close-refused`, Task 27): one control per door it carries. "Abandon" and "Abandon
//     anyway" open the same `AbandonSheet` (its confirm calls `/act`; "Abandon anyway" adds "The branch stays on disk."), "Hand to
//     a coordinator" opens `ResumeSheet` at its third step, and the three links open the run, its worker or its coordinator.
//     D-8558: under a coordinator the registry no longer holds, "Close this run" opens the same sheet in its close-run mode (a
//     reason, and the programme's end when "Close and end the programme" is on the item too); that door opens it with "done" picked.
//   * A release-review item (`ItemAction` verb `release-review`, D-8293): a review child kept past its ceiling. "Release
//     workspace", which opens `ReleaseReviewSheet` whose confirm calls `/act`. It needs no run among the runs heard.
//   * A run whose review cap waits: "Lift cap", which opens the unchanged `LiftCapSheet`.
//   * A switch item (`ItemAction` verb `lane-arm`, overlord wave 311): "Set live" or "Set to shadow" with the Shadow lanes row's
//     name, and the row's own words for what it does. The tap calls `/act`; Live's 409 `confirm-required` opens the same
//     confirm the Shadow lanes card opens, with its words, and Go live re-sends with the server's key. Shadow is one tap.
// The sheets are mounted ONCE by whichever screen draws the controls (`useItemActs`), on `RunsScreen`'s idiom, and the controls
// only tell it which target to open. A saved copy of the list draws the controls disabled (`enabled`), like every other act.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, QuickConfirm, cn } from '@ccrc/ui';
import type { FleetSession, RunSummary } from '../../../shared/api';
import {
  LANE_ARM_ITEM_TAP, isCloseRefusedAction, isEndRunAction, isLaneArmItemAction, isLinearItemAction, isReleaseReviewAction, type CloseRefusedAction,
  type LaneArmItemAction, type LinearActionVerb, type ItemDoor, type ItemView, type LinearItemAction, type ReleaseReviewAction,
} from '../../../shared/ledgers';
import type { MigrationState } from '../../../shared/plan';
import { LANE_ARM_CONFIRM_EXTRA, LANE_ARM_TEXT, type LaneArmConfirmRequired } from '../../../shared/lane-arm';
import { ApiError, api } from '../lib/api';
import { isRecord } from '../lib/wire';
import { LEDGER_REFUSAL_TEXT, SWITCH_ITEM_DECLINE_UNANSWERED, SWITCH_ITEM_GATE_TEXT, refusalText } from '../lib/refusalWords';
import { laneArmWriteRefusal } from '../fleet/useLaneArmView';
import { AbandonSheet, abandonChildOf } from '../fleet/AbandonSheet';
import { KeepRunSheet, type KeepRunTarget } from '../fleet/KeepRunSheet';
import { LiftCapSheet } from '../fleet/LiftCapSheet';
import { ReleaseReviewSheet, type ReleaseReviewTarget } from '../fleet/ReleaseReviewSheet';
import { ResumeSheet } from '../fleet/ResumeSheet';
import { resumeHeirs } from '../fleet/resumeHeirs';
import { inAppClick } from '../fleet/settingsText';
import { capWaiting } from '../fleet/reviewCapWords';
import { workerOf } from '../fleet/runWords';
import { LinearItemControls } from './LinearItemControls';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { runPath, sessionPath } from '../lib/routes';
import './ledgers.css';

/** The controls' words, once. */
export const ITEM_ACT_WORDS = { abandon: 'Abandon run', keep: 'Keep the run', lift: 'Lift cap', release: 'Release workspace', notNow: 'Not now' } as const;

/** The words of each door of a refused-close item (spec §12.2, A19). */
export const ITEM_DOOR_WORDS: Readonly<Record<ItemDoor, string>> = {
  'open-pr': 'Open the PR',
  'hand-to-coordinator': 'Hand to a coordinator',
  abandon: 'Abandon',
  'abandon-anyway': 'Abandon anyway',
  'open-worker': 'Open the worker',
  'open-coordinator': 'Open the coordinator',
  'close-run': 'Close this run',
  'end-programme': 'Close and end the programme',
};

/** The page each link door opens (all three exist for the run): the run's own page, its worker's session, its coordinator's session.
 *  A session the run does not name falls back to the run's page, where the next act is. */
export function doorPath(door: 'open-pr' | 'open-worker' | 'open-coordinator', runId: number, run: RunSummary | null): string {
  if (door === 'open-worker' && run?.sessionId != null) return sessionPath(run.sessionId);
  if (door === 'open-coordinator' && run?.claimedBy != null) return sessionPath(run.claimedBy);
  return runPath(runId);
}

/** What a control does when tapped: opens the sheet of its target. */
export interface ItemActs {
  /** `anyway` is the "Abandon anyway" door: the same sheet and the same `/act`, with the line that the branch stays on disk. */
  readonly abandon: (item: ItemView, run: RunSummary, anyway?: boolean) => void;
  /** D-8558: "Close this run" (`endFirst` false) and "Close and end the programme" (true): the abandon sheet's close-run mode. */
  readonly close: (item: ItemView, run: RunSummary, endFirst: boolean) => void;
  readonly hand: (item: ItemView, run: RunSummary) => void;
  readonly keep: (item: ItemView, runId: number) => void;
  readonly lift: (run: RunSummary) => void;
  readonly release: (item: ItemView, action: ReleaseReviewAction) => void;
}

/** The run an end-request item asks to end, or `null` when it is not one, is not open, or the run is not among the runs heard. */
export const endRunOf = (item: ItemView, runs: readonly RunSummary[] | null): { runId: number; run: RunSummary | null } | null => {
  const action = item.action ?? null;
  if (!isEndRunAction(action) || item.state !== 'open') return null;
  return { runId: action.runId, run: runs?.find((r) => r.id === action.runId) ?? null };
};

/** The refused-close action an open item carries, or `null`. */
export const closeRefusedOf = (item: ItemView): CloseRefusedAction | null => {
  const action = item.action ?? null;
  return isCloseRefusedAction(action) && item.state === 'open' ? action : null;
};

/** The release-review action an open item carries, or `null` (D-8293). */
export const releaseReviewOf = (item: ItemView): ReleaseReviewAction | null => {
  const action = item.action ?? null;
  return isReleaseReviewAction(action) && item.state === 'open' ? action : null;
};

/** The switch action an open item carries, or `null` (overlord wave 311). */
export const switchItemOf = (item: ItemView): LaneArmItemAction | null => {
  const action = item.action ?? null;
  return isLaneArmItemAction(action) && item.state === 'open' ? action : null;
};

/** Where an item's controls are drawn: a row of the Waiting list, or the item's own page. */
export type ControlsPlace = 'row' | 'item';
/** The hierarchy actions whose controls are light enough for a row (Hand and Keep, Check again, the shared-key item's settings link).
 *  The map's Approve and the report's Put back need the body on screen and Name needs the coordinator list, so those three are the
 *  item page's alone. */
const ROW_LINEAR_VERBS: ReadonlySet<LinearActionVerb> = new Set<LinearActionVerb>(['linear-drift', 'linear-initiatives', 'linear-team-workspace']);

/** The hierarchy action an open item carries at `place`, or `null` (Linear hierarchy, D-8184). */
export const linearOf = (item: ItemView, place: ControlsPlace = 'item', migrationState: MigrationState | null = null): LinearItemAction | null => {
  const action = item.action ?? null;
  if (!isLinearItemAction(action)) return null;
  // A report the lane settled with Done (D-9223) keeps Put back, on the item page, only while its migration reads `applied`
  // (D-9492, P13); an unread, failed or any other state draws none. A settled map, or any other settled item, has nothing left.
  if (item.state === 'done') return action.verb === 'linear-report' && place === 'item' && migrationState === 'applied' ? action : null;
  return item.state === 'open' && (place === 'item' || ROW_LINEAR_VERBS.has(action.verb)) ? action : null;
};

/** Does this item carry controls of its own (an end request, a refused close, a review child to release, or a light hierarchy act)? The row then
 *  lays them beside itself. */
export const carriesControls = (item: ItemView, runs: readonly RunSummary[] | null): boolean =>
  endRunOf(item, runs) !== null || closeRefusedOf(item) !== null || releaseReviewOf(item) !== null || linearOf(item, 'row') !== null
  || switchItemOf(item) !== null;

/** The sheets and the targets that open them. Render `sheets` once, anywhere under the screen. `sessions` (the fleet
 *  rows heard, or `null`) lets the abandon sheet say whether the run's workspace is a child's. `onActed` is told when an
 *  Abandon run or a Keep the run landed (the item page steps back to its list). */
export function useItemActs(sessions: readonly FleetSession[] | null = null, onActed?: () => void): { acts: ItemActs; sheets: ReactNode } {
  const [abandon, setAbandon] = useState<{
    item: number; run: RunSummary; anyway: boolean; closeRun?: { offerEnd: boolean; endFirst: boolean };
  } | null>(null);
  const [hand, setHand] = useState<RunSummary | null>(null);
  const [keep, setKeep] = useState<KeepRunTarget | null>(null);
  const [lift, setLift] = useState<RunSummary | null>(null);
  const [release, setRelease] = useState<ReleaseReviewTarget | null>(null);
  const acts: ItemActs = {
    abandon: (item, run, anyway = false) => setAbandon({ item: item.id, run, anyway }),
    close: (item, run, endFirst) => setAbandon({ item: item.id, run, anyway: false, closeRun: {
      offerEnd: closeRefusedOf(item)?.doors.includes('end-programme') === true, endFirst } }),
    hand: (_item, run) => setHand(run),
    keep: (item, runId) => setKeep({ itemId: item.id, runId }),
    lift: setLift,
    release: (item, action) => setRelease({ itemId: item.id, sessionId: action.sessionId, reviewedRunId: action.runId }),
  };
  const sheets = (
    <>
      <AbandonSheet run={abandon?.run ?? null} {...(abandon === null ? {} : { itemId: abandon.item })}
                    workspaceChild={abandonChildOf(abandon === null || sessions === null ? undefined : workerOf(abandon.run, new Map(sessions.map((s) => [s.id, s] as const))) ?? undefined)}
                    {...(abandon?.anyway === true ? { anyway: true } : {})}
                    {...(abandon?.closeRun === undefined ? {} : { closeRun: abandon.closeRun })}
                    onClose={() => setAbandon(null)} {...(onActed === undefined ? {} : { onDone: onActed })} />
      <ResumeSheet run={hand} atReclaim onClose={() => setHand(null)} {...(onActed === undefined ? {} : { onDone: onActed })}
                   heirs={hand === null || sessions === null ? [] : resumeHeirs(sessions, hand.project, hand.claimedBy, true)} />
      <KeepRunSheet target={keep} onClose={() => setKeep(null)} {...(onActed === undefined ? {} : { onDone: onActed })} />
      <LiftCapSheet run={lift} onClose={() => setLift(null)} />
      <ReleaseReviewSheet target={release} onClose={() => setRelease(null)} {...(onActed === undefined ? {} : { onDone: onActed })} />
    </>
  );
  return { acts, sheets };
}

/** An end-request item's two controls, or nothing for any other item. "Abandon run" needs the run itself (the sheet names it),
 *  so it is drawn only once the run is among the runs heard; a run that has closed is the server's to settle. */
export function EndRunControls({ item, runs, acts, enabled = true }: {
  item: ItemView; runs: readonly RunSummary[] | null; acts: ItemActs; enabled?: boolean;
}): ReactNode {
  const end = endRunOf(item, runs);
  if (end === null) return null;
  return (
    <div className="wl-acts" role="group" aria-label={`Run ${end.runId}`} data-item-acts={item.id}>
      {end.run !== null && (
        <Button variant="danger" size="fit" disabled={!enabled} onClick={() => acts.abandon(item, end.run!)}>{ITEM_ACT_WORDS.abandon}</Button>
      )}
      <Button variant="ghost" size="fit" disabled={!enabled} onClick={() => acts.keep(item, end.runId)}>{ITEM_ACT_WORDS.keep}</Button>
    </div>
  );
}

/** A refused-close item's controls, one per door, or nothing for any other item. The abandoning and hand-over doors need the run
 *  itself (the sheet names it), so they are drawn once the run is among the runs heard; the three links need no run. */
export function CloseRefusedControls({ item, runs, acts, enabled = true }: {
  item: ItemView; runs: readonly RunSummary[] | null; acts: ItemActs; enabled?: boolean;
}): ReactNode {
  const action = closeRefusedOf(item);
  if (action === null) return null;
  const run = runs?.find((r) => r.id === action.runId) ?? null;
  return (
    <div className="wl-acts" role="group" aria-label={`Run ${action.runId}`} data-item-acts={item.id}>
      {action.doors.map((door) => {
        const words = ITEM_DOOR_WORDS[door];
        if (door === 'open-pr' || door === 'open-worker' || door === 'open-coordinator') {
          const href = doorPath(door, action.runId, run);
          return <a key={door} className={cn(GHOST_ANCHOR, 'wl-door')} href={href} data-door={door} onClick={inAppClick(href)}>{words}</a>;
        }
        if (run === null) return null;
        if (door === 'hand-to-coordinator') {
          return <Button key={door} variant="primary" size="fit" disabled={!enabled} data-door={door} onClick={() => acts.hand(item, run)}>{words}</Button>;
        }
        if (door === 'close-run' || door === 'end-programme') {
          return (
            <Button key={door} variant={door === 'close-run' ? 'danger' : 'ghost'} size="fit" disabled={!enabled} data-door={door}
                    onClick={() => acts.close(item, run, door === 'end-programme')}>{words}</Button>
          );
        }
        return (
          <Button key={door} variant="danger" size="fit" disabled={!enabled} data-door={door} onClick={() => acts.abandon(item, run, door === 'abandon-anyway')}>{words}</Button>
        );
      })}
    </div>
  );
}

/** A release-review item's one control (D-8293), or nothing for any other item. */
export function ReleaseReviewControls({ item, acts, enabled = true }: { item: ItemView; acts: ItemActs; enabled?: boolean }): ReactNode {
  const action = releaseReviewOf(item);
  if (action === null) return null;
  return (
    <div className="wl-acts" role="group" aria-label={`Workspace ${action.sessionId}`} data-item-acts={item.id}>
      <Button variant="primary" size="fit" disabled={!enabled} onClick={() => acts.release(item, action)}>{ITEM_ACT_WORDS.release}</Button>
    </div>
  );
}

/** What a switch item's tap answered, read: the server's confirm (Live's 409, with its facts and key), the account gate's
 *  refusal in the operator's words (`SWITCH_ITEM_GATE_TEXT`, never its code), a refusal the server sent (any 4xx with a code:
 *  nothing was written), or an answer that proves nothing about the write, which may have stored it and so is never called a
 *  refusal. */
export type SwitchItemRefusal =
  | { kind: 'confirm'; confirm: LaneArmConfirmRequired }
  | { kind: 'gate'; text: string }
  | { kind: 'refused'; detail: string }
  | { kind: 'unconfirmed'; detail: string | null };

export function switchItemRefusal(err: unknown): SwitchItemRefusal {
  const gate = refusalText(err, SWITCH_ITEM_GATE_TEXT);
  if (gate !== null) return { kind: 'gate', text: gate };
  const lane = laneArmWriteRefusal(err);
  if (lane.kind !== 'unconfirmed') return lane.kind === 'confirm' ? lane : { kind: 'refused', detail: lane.detail };
  // The act's own refusals (the account gate's, the item's state, the actor's): a 4xx with a code is the server's answer.
  if (err instanceof ApiError && err.status >= 400 && err.status < 500 && isRecord(err.body) && typeof err.body.error === 'string') {
    const detail = typeof err.body.detail === 'string' && err.body.detail.trim() !== '' ? err.body.detail.trim() : err.body.error;
    return { kind: 'refused', detail };
  }
  return lane;
}

/** What a refused or unanswered "Not now" says: the ledger doors' sentence for its code, else the server's own detail (a 4xx:
 *  nothing changed), else that the server did not answer, which leaves the item open or closed. */
export function switchItemDeclineSaid(err: unknown): string {
  const known = refusalText(err, LEDGER_REFUSAL_TEXT);
  if (known !== null) return known;
  if (err instanceof ApiError && err.status >= 400 && err.status < 500 && isRecord(err.body)
    && typeof err.body.detail === 'string' && err.body.detail.trim() !== '') return err.body.detail.trim();
  return SWITCH_ITEM_DECLINE_UNANSWERED;
}

/** A switch item's controls (overlord wave 311), or nothing for any other item: the tap named by its target and the row, the
 *  row's own words for what it does, never the coordinator's text, and "Not now", the decline door, which closes the item and
 *  flips nothing (review 4828 A). `call` and `decline` are injectable for tests. */
export function SwitchItemControls({ item, enabled = true, onActed, call = api.switchItem, decline = api.declineItem }: {
  item: ItemView; enabled?: boolean; onActed?: () => void; call?: (itemId: number, confirm?: string) => Promise<unknown>;
  decline?: (itemId: number) => Promise<unknown>;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<LaneArmConfirmRequired | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const action = switchItemOf(item);
  if (action === null) return null;
  const words = LANE_ARM_TEXT.rows[action.lane];
  const send = (confirm?: string): void => {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    void call(item.id, confirm)
      .then(
        () => { onActed?.(); },
        (err: unknown) => {
          const r = switchItemRefusal(err);
          if (r.kind === 'confirm') { setPending(r.confirm); return; }
          setSaid(r.kind === 'gate' ? r.text : r.kind === 'refused' ? `${LANE_ARM_TEXT.refused} (${r.detail})`
            : r.detail === null ? LANE_ARM_TEXT.unanswered : `${LANE_ARM_TEXT.unanswered} (${r.detail})`);
        },
      )
      .finally(() => { setBusy(false); });
  };
  const notNow = (): void => {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    void decline(item.id)
      .then(() => { onActed?.(); }, (err: unknown) => { setSaid(switchItemDeclineSaid(err)); })
      .finally(() => { setBusy(false); });
  };
  return (
    <div className="wl-acts" role="group" aria-label={words.legend} data-item-acts={item.id} data-switch={action.lane}>
      <Button variant="primary" size="fit" disabled={!enabled || busy || pending !== null} onClick={() => send()}>
        {`${LANE_ARM_ITEM_TAP[action.target]}: ${words.legend}`}
      </Button>
      <Button variant="ghost" size="fit" disabled={!enabled || busy || pending !== null} data-decline={item.id} onClick={notNow}>
        {ITEM_ACT_WORDS.notNow}
      </Button>
      <p className="wl-switch-note">{action.target === 'live' ? words.liveNote : words.shadowNote}</p>
      {said !== null && <p className="wl-switch-said" role="status">{said}</p>}
      <QuickConfirm
        open={pending !== null}
        title={LANE_ARM_TEXT.confirmTitle}
        consequence={pending === null ? [] : LANE_ARM_TEXT.confirmLines(words.legend, pending.facts.shadowLog, LANE_ARM_CONFIRM_EXTRA[pending.lane] ?? null)}
        confirmLabel={LANE_ARM_TEXT.confirmLabel}
        onConfirm={() => {
          const p = pending;
          if (p === null) return;
          setPending(null);
          send(p.confirmKey);
        }}
        onClose={() => setPending(null)}
      />
    </div>
  );
}

/** Whatever controls an item carries at `place`: an end request's two, a refused close's doors, a review child's Release, a hierarchy
 *  item's acts (on a row only Hand, Keep and Check again; the item page draws all five items'), a switch item's tap, or nothing. */
export function ItemControls({ place = 'item', ...props }: {
  item: ItemView; runs: readonly RunSummary[] | null; acts: ItemActs; enabled?: boolean; onActed?: () => void; place?: ControlsPlace;
  /** The state of the report's migration as read (`null`: not read, or the read failed); see `linearOf`. */
  migrationState?: MigrationState | null;
}): ReactNode {
  const { migrationState = null, ...rest } = props;
  return (
    <>
      {linearOf(props.item, place, migrationState) !== null && <LinearItemControls item={props.item} handWords={ITEM_DOOR_WORDS['hand-to-coordinator']} enabled={props.enabled ?? true} onActed={props.onActed} migrationState={migrationState} />}
      <EndRunControls {...rest} />
      <CloseRefusedControls {...rest} />
      <ReleaseReviewControls {...rest} />
      <SwitchItemControls item={props.item} enabled={props.enabled ?? true} {...(props.onActed === undefined ? {} : { onActed: props.onActed })} />
    </>
  );
}

/** The Lift cap control of a run whose review cap waits. */
export function LiftCapControl({ run, acts, enabled = true }: { run: RunSummary; acts: ItemActs; enabled?: boolean }): ReactNode {
  if (capWaiting(run) !== 'waiting') return null;
  return (
    <div className="wl-acts" data-cap-acts={run.id}>
      <Button variant="primary" size="fit" disabled={!enabled} onClick={() => acts.lift(run)}>{ITEM_ACT_WORDS.lift}</Button>
    </div>
  );
}
