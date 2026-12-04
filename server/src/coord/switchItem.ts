// SWITCH ITEMS (overlord wave 311, run 4796; plan `docs/superpowers/plans/2026-12-03-switch-item-act.md`): a coordinator raises
// a do item that names one Shadow lanes row and its target, and the operator's one tap on Waiting on you performs the switch.
// Ring L1, context C5: pure and clock-free, no I/O and no store. The raise route and the act's arm (`ledgersRoutes.ts`, L4)
// read the row and the baseline, hand them here, and act on the verdict.
//
// THE ACT IS THE SHADOW LANES DOOR'S OWN DECISION. Once the actor is entrusted and the row does not already read the target,
// the verdict is `decideLaneArmPost`'s, unchanged: its gate, its baseline and its confirm key. Its refusals are sent through
// the door's own sender (`laneArmAnswer.ts#sendLaneArmRefusal`), so the two doors answer them alike.
//
// THE OVERLORD SEAM. Who may perform a switch item is one table, `SWITCH_ITEM_ACTORS`. Today it holds the operator the account
// gate minted, and every other actor is refused here. The delegated-rulings amendment (#4060) widens THIS DECIDER to an
// entrusted actor by one row of that table. The rest is that amendment's own work, not this table's: the door the actor
// reaches the act through, the actor's mint, and the `signedIn` value the Shadow lanes decision is handed, which is `true`
// below only because an operator through the account gate is the one actor today. The table has no per-row column for
// whether a row may take Live: a new row that may not needs one.
//
// THE DECLINE. The operator's "Not now" (`POST /api/items/:id/decline`, review 4828 A) closes a switch item with
// `switchItemDeclineNote` and mails its raiser `switchItemDeclinedMail`. It reads and writes no row.
import { LANE_ARM_TEXT, laneArmGate, type LaneArmChoice, type LaneArmRowView } from '../../../shared/lane-arm.js';
import { LANE_ARM_ITEM_TAP, type LaneArmItemAction } from '../../../shared/ledgers.js';
import { ACCOUNT_GATE_ISSUER, type ActorIssuer, type ActorKind, type ActorWire, type CallerStrength } from '../../../shared/overlord-identity.js';
import { LEDGER_ROUTE_REFUSALS } from '../../../shared/refusal.js';
import { LANE_ARM_UNREADABLE_DETAIL, decideLaneArmPost, type LaneArmBaseline, type LaneArmPostVerdict, type LaneArmRecordCount } from './laneArm.js';

/** The actors that may perform a switch item: one row per kind of caller, matched on all three columns. */
export const SWITCH_ITEM_ACTORS: readonly { readonly kind: ActorKind; readonly issuer: ActorIssuer; readonly strength: CallerStrength }[] = [
  { kind: 'operator', issuer: ACCOUNT_GATE_ISSUER, strength: 'operator' },
];

/** Whether an actor is one `SWITCH_ITEM_ACTORS` names. */
export const isSwitchItemActor = (actor: ActorWire): boolean =>
  SWITCH_ITEM_ACTORS.some((row) => row.kind === actor.kind && row.issuer === actor.issuer && row.strength === actor.strength);

/** Whether a row reads the target now: its stored choice is exactly the target. An `unknown`, `absent` or `unreadable` row
 *  never reads one. The one definition; the raise and the act both ask it. */
export const laneArmReadsTarget = (row: LaneArmRowView, target: LaneArmChoice): boolean => row.stored === target;

/** The note a switch item closes with: the row's name and the state it was set to, or that it already read it. */
export function switchItemDoneNote(action: Pick<LaneArmItemAction, 'lane' | 'target'>, already: boolean): string {
  const legend = LANE_ARM_TEXT.rows[action.lane].legend;
  if (already) return `${legend} already read ${action.target}; nothing was changed`;
  return action.target === 'live' ? `${legend} set live` : `${legend} set to shadow`;
}

/** The mail the raiser gets when the operator's tap closes its switch item, queued in the move's own transaction. */
export function switchItemDoneMail(item: { readonly id: number }, note: string, switched: boolean): { subject: string; body: string } {
  return {
    subject: `switch item ${item.id} done: ${note}`,
    body: switched
      ? `The operator's tap on item ${item.id} switched the row and closed the item: ${note}. The Shadow lanes feed row names the item.`
      : `The operator's tap on item ${item.id} closed it with nothing written: ${note}.`,
  };
}

/** The note a switch item closes with when the operator declines it: the row and the state it was not set to. */
export function switchItemDeclineNote(action: Pick<LaneArmItemAction, 'lane' | 'target'>): string {
  return `not now: ${LANE_ARM_TEXT.rows[action.lane].legend} was not set ${action.target === 'live' ? 'live' : 'to shadow'}; nothing was changed`;
}

/** The mail the raiser gets when the operator declines its switch item, queued in the decline's own transaction. */
export function switchItemDeclinedMail(item: { readonly id: number }, note: string): { subject: string; body: string } {
  return {
    subject: `switch item ${item.id} declined: ${note}`,
    body: `The operator declined item ${item.id} with "Not now": ${note}. The row is free for another switch item; raise one `
      + 'again only when something has changed.',
  };
}

/** The detail of a refused tick on a switch item: the tap that does the switch. */
export const switchItemTickDetail = (id: number, action: Pick<LaneArmItemAction, 'target'>): string =>
  `item ${id} is a switch item: use ${LANE_ARM_ITEM_TAP[action.target]} on it, because a tick never switches the row`;

/** Why a raise naming this row and target is refused, or null: an unreadable row (`state-unreadable`: whether it reads the
 *  target cannot be known), a row already reading the target (`lane-already`), or Live on a row whose gate stands
 *  (`lane-gated`: the act could never pass). `gate` is `laneArmGate(lane)`; a caller passes another only in a test. */
export function switchItemRaiseRefusal(row: LaneArmRowView, target: LaneArmChoice, gate: string | null = laneArmGate(row.lane)):
  { readonly why: 'state-unreadable' | typeof LEDGER_ROUTE_REFUSALS.laneAlready | 'lane-gated'; readonly detail: string } | null {
  if (row.stored === 'unreadable') return { why: 'state-unreadable', detail: row.detail ?? LANE_ARM_UNREADABLE_DETAIL };
  if (laneArmReadsTarget(row, target)) return { why: LEDGER_ROUTE_REFUSALS.laneAlready, detail: `${LANE_ARM_TEXT.rows[row.lane].legend} already reads ${target}` };
  if (target === 'live' && gate !== null) return { why: 'lane-gated', detail: gate };
  return null;
}

/** The act's verdict: an actor the table does not name, a row already at the target, or the Shadow lanes decision's own. */
export type SwitchItemVerdict =
  | { readonly kind: 'unentrusted'; readonly detail: string }
  | { readonly kind: 'already'; readonly note: string }
  | LaneArmPostVerdict;

/** The act on a switch item, in order: the actor; a row that already reads the target closes the item with nothing written;
 *  then `decideLaneArmPost` over the item's row and target, as signed in, because only an entrusted actor reaches it. */
export function decideSwitchItemAct(i: {
  readonly actor: ActorWire; readonly action: Pick<LaneArmItemAction, 'lane' | 'target'>; readonly row: LaneArmRowView;
  readonly baseline: LaneArmBaseline;
  /** The floored rows' shadow record, REQUIRED here as in `decideLaneArmPost` (Kit wave 15, review 4868 N3): the act
   *  measures it at its door, so it can never pass a constant past the record floor. */
  readonly recorded: LaneArmRecordCount;
  readonly confirm: string | null; readonly gate?: string | null;
}): SwitchItemVerdict {
  if (!isSwitchItemActor(i.actor)) {
    return { kind: 'unentrusted', detail: `a switch item is performed by the operator through the account gate, not by ${i.actor.kind} `
      + `${i.actor.subject} (${i.actor.issuer}, ${i.actor.strength})` };
  }
  if (laneArmReadsTarget(i.row, i.action.target)) return { kind: 'already', note: switchItemDoneNote(i.action, true) };
  return decideLaneArmPost({
    request: { lane: i.action.lane, choice: i.action.target, ...(i.confirm === null ? {} : { confirm: i.confirm }) },
    row: i.row, signedIn: true, baseline: i.baseline, recorded: i.recorded, ...(i.gate === undefined ? {} : { gate: i.gate }),
  });
}
