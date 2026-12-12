// L1, context C3 (Session Conversation): `generationStep`, the generation machine (Overlord spec §3.3.11, H12, Table
// 3.3.11a, "The receipt has two halves", `degraded`). Pure: what each event does to one generation's view, and which
// acts the renewal lane should take for it. The lane owns the row and its compare-and-set; the deadline is a stored
// column the lane reads through the `Clock` port and reports here as a `deadline` event. Each deadline is set once, on
// entry, and the work of a state fits inside it (the coordinator's ruling, slug deadline-set-once-rounds-fit-inside):
// `carded`'s one re-nudge comes at its nudge point (`CARDED_NUDGE_AT_MS`, a second column set once on entry), and
// `probing`'s second round follows a failed first one, both inside their state's own seconds.
//
// The same machine for every long-lived role (C49, C50). Any event a state does not name is ignored: the same view, no
// action. So `active` is reached only through a proven generation: from `probing` after a matching card read and a
// passed round, or by `back()` for a generation that was proven before its renewal began. `ended` is terminal. The
// operator's Renew now reaches the machine as a hard `due` (`renewalDue`'s `operator` row); the machine has no event of its
// own for it (wave 354 retired the unsent `renew-now`).
import type { GenerationState, TriggerClass } from '../../../shared/continuity.js';

export type GenEvent =
  | { readonly kind: 'due'; readonly cls: TriggerClass }       // from active, or from degraded when hard
  | { readonly kind: 'drained' }                                // no reader running, deliveries held
  | { readonly kind: 'handover' }                               // the handover note arrived
  | { readonly kind: 'host-ended' }                             // the receipt's first half: the old conversation ended
  | { readonly kind: 'host-failed'; readonly afterEnd: boolean }
  | { readonly kind: 'host-gave-up' }                           // after the first half, and no retry can help (ccd's wake-failed)
  | { readonly kind: 'started'; readonly resumed: boolean }     // a SessionStart that is not a compaction
  | { readonly kind: 'card-read'; readonly hashMatches: boolean }
  | { readonly kind: 'probes'; readonly passed: boolean }
  | { readonly kind: 'nudge-due' }                              // carded's nudge point passed (set once on entry)
  | { readonly kind: 'deadline' }                               // the state's stored deadline passed (set once on entry)
  | { readonly kind: 'disarmed' }                               // the row was switched off while this live walk was in flight
  // Wave 356: the conversation the renewal would have ended still runs in the process that ran before this `clearing` began
  // (`ccd hibernate --roll --fresh` always replaces the process), so no try of it ended the conversation, whatever answer was
  // lost (`renewalFeed`'s re-measure at the clearing deadline).
  | { readonly kind: 'host-kept' }
  // Wave 356: a `degraded` generation proved itself late: its conversation read its current card and passed a start round, both
  // after it degraded (`probeSchedule`'s `degraded` branch decides it, after a matching card read only). The two times are the
  // proof's, for the words the settled item carries; the machine reads neither.
  | { readonly kind: 'late-proof'; readonly readAt: number; readonly passedAt: number }
  // Wave 361: a try refused before its call (the Overlord's write-set step, `renewalPreCall.ts#refusedBeforeCallEvent`), keyed to
  // that try by the feed. `lasting`: no retry heals the cause until the operator or the designation changes it, so the
  // generation degrades once; otherwise it fails as a ccd refusal does (`host-failed` before the first half). `why` is the
  // refusal's words for the item the degrade raises; the machine reads only `lasting`.
  | { readonly kind: 'refused-before-call'; readonly lasting: boolean; readonly why: string };

export interface GenView {
  readonly state: GenerationState;
  /** `renew` calls in this `clearing`: one per try. */
  readonly tries: number;
  readonly cls: TriggerClass | null;
  /** `carded` re-nudged its card once already (at its nudge point). */
  readonly renudged: boolean;
  /** Probe rounds that failed in this `probing` (0 or 1): the count of failed rounds, not of rounds opened. */
  readonly probeRounds: number;
  /** The receipt's first half came in this `clearing`: the old conversation ended. */
  readonly hostEnded: boolean;
  /** This generation has read its card and passed a round (or was already working when the machine began). It does
   *  not outlive the conversation: a renewal that degrades after the receipt's first half leaves it false (review
   *  1912, F5). */
  readonly proven: boolean;
}

export type GenAction = 'hold-deliveries' | 'release-deliveries' | 'assemble-checkpoint' | 'ask-handover' | 'renew'
  | 'renudge-card' | 'start-probes' | 'raise-item' | 'set-hold-off' | 'mint-next' | 'end-this' | 'settle-item';

/** `changed`: the next view differs from the view stepped, in any field (a step can keep the state and change a counter:
 *  `carded`'s re-nudge, `clearing`'s receipt and retries, `probing`'s second round). The lane writes every changed step and
 *  only those (the coordinator's ruling F5 on review 2023). */
export interface GenStep { readonly next: GenView; readonly actions: readonly GenAction[]; readonly changed: boolean }

/** A working generation, outside any renewal. */
export const GEN_ACTIVE: GenView = { state: 'active', tries: 0, cls: null, renudged: false, probeRounds: 0, hostEnded: false, proven: true };
/** A generation as a start mints it: at `carded`, not yet proven, its deliveries held until it is `active`. */
export const GEN_MINTED: GenView = { ...GEN_ACTIVE, state: 'carded', proven: false };

/** A step before `changed` is measured: `generationStep` measures it once, on the whole view. */
type Move = Omit<GenStep, 'changed'>;
const same = (g: GenView): Move => ({ next: g, actions: [] });
const to = (g: GenView, state: GenerationState, actions: readonly GenAction[], over: Partial<GenView> = {}): Move =>
  ({ next: { ...g, ...over, state }, actions });

/** Into `draining`, from `active` or `degraded`. */
const drain = (g: GenView, cls: TriggerClass): Move =>
  to(g, 'draining', ['hold-deliveries'], { cls, tries: 0, renudged: false, probeRounds: 0, hostEnded: false });

/** Into `degraded`: one operator item, on every step into it (review 1912, F1; one open item per generation is the
 *  renewal act's to keep, not the machine's). After the receipt's first half the old conversation has ended, so the
 *  generation is no longer proven (F5). */
const degrade = (g: GenView): Move =>
  to({ ...GEN_ACTIVE, proven: g.proven && !g.hostEnded }, 'degraded', ['release-deliveries', 'raise-item']);

/** A failure before the receipt's first half (§3.3.11): "returns the generation to `active` with a hold-off if it was
 *  proven, whichever state the renewal began from, and to `degraded` with one operator item if it was not" (the
 *  model's FAILED_RENEWAL_RETURNS='proven'; slug failed-renewal-returns-to-active-only-if-proven). */
const back = (g: GenView): Move => (g.proven
  ? to(GEN_ACTIVE, 'active', ['release-deliveries', 'set-hold-off'])
  : degrade(g));

/** A live walk whose row was switched off ends at once (review 2149 F13): before the receipt's first half it goes back as
 *  a failure before it does, and after it (or once a fresh conversation was minted, never proven) it degrades. */
const disarm = (g: GenView): Move => (g.hostEnded ? degrade(g) : back(g));

/** Into `clearing`: the host ends the conversation and starts a fresh one; this is the try's one `renew`. */
const clear = (g: GenView): Move => to(g, 'clearing', ['renew'], { tries: 1, hostEnded: false });

/** A failed `renew` in `clearing` (`host-failed`): before the receipt's first half it goes back; after it, or with the half
 *  unknown, it retries within the deadline. A passing refusal before the call (wave 361) takes the same edge as a ccd refusal. */
const hostFailed = (g: GenView, e: { readonly afterEnd: boolean }): Move => {
  if (!g.hostEnded && !e.afterEnd) return back(g);
  return to(g, 'clearing', ['renew'], { tries: g.tries + 1, hostEnded: true });
};

/** Every start that is not a compaction ends this generation; the lane mints the next at `carded` (`GEN_MINTED`). */
const startedHere = (g: GenView): Move => to(g, 'ended', ['end-this', 'mint-next']);

const HANDLERS: Readonly<Record<GenerationState, (g: GenView, e: GenEvent) => Move>> = {
  active: (g, e) => {
    if (e.kind === 'due') return drain(g, e.cls);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  draining: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'drained') {
      return g.cls === 'hard' ? clear(g) : to(g, 'checkpointed', ['assemble-checkpoint', 'ask-handover']);
    }
    if (e.kind === 'deadline') return back(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  checkpointed: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'handover' || e.kind === 'deadline') return clear(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  clearing: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'host-ended') return to(g, 'clearing', [], { hostEnded: true });
    // The re-measure denies the first half (wave 356): the clearing deadline then reads a failure before it.
    if (e.kind === 'host-kept') return to(g, 'clearing', [], { hostEnded: false });
    // ccd put the old conversation back to sleep and a retry would find no pane (review 2149 F5): degraded at once.
    if (e.kind === 'host-gave-up') return degrade({ ...g, hostEnded: true });
    // Wave 361: a lasting refusal before the call degrades once, and unproven: the machine never makes a proven degraded view
    // (review 1920, R4), and a proven one would go `back()` to active on its next failure and ask for a handover again. A
    // passing one takes the ccd refusal's edge, before the first half.
    if (e.kind === 'refused-before-call') return e.lasting ? degrade({ ...g, proven: false }) : hostFailed(g, { afterEnd: false });
    if (e.kind === 'host-failed') return hostFailed(g, e);
    if (e.kind === 'deadline') return g.hostEnded ? degrade(g) : back(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  carded: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'card-read' && e.hashMatches) return to(g, 'probing', ['start-probes'], { probeRounds: 0 });
    if (e.kind === 'nudge-due' && !g.renudged) return to(g, 'carded', ['renudge-card'], { renudged: true });
    if (e.kind === 'deadline') return degrade(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  // A failed first round asks the session to read its card again and opens round two. The re-read is advisory: a
  // `card-read` in `probing` is ignored, so round two can pass without one being seen; the card matched on entry
  // (review 1912, F17).
  probing: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'probes') {
      if (e.passed) return to(GEN_ACTIVE, 'active', ['release-deliveries']);
      return g.probeRounds >= 1 ? degrade(g) : to(g, 'probing', ['renudge-card', 'start-probes'], { probeRounds: 1 });
    }
    if (e.kind === 'deadline') return degrade(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  // A late proof (wave 356) is the one way out of `degraded` that is not a renewal: active and proven, and the lane settles the
  // renewal item it raised for the stay, if one is still open (`itemsToSettle`).
  degraded: (g, e) => {
    if (e.kind === 'late-proof') return to(GEN_ACTIVE, 'active', ['settle-item']);
    if (e.kind === 'due' && e.cls === 'hard') return drain(g, 'hard');
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  ended: (g) => same(g),
};

/** Does this step PROVE a new conversation (D-9495)? `probing` to `active`: the generation read its card and passed a probe
 *  round, the machine's one way to a proven conversation after a start; and `degraded` to `active`, the late proof (wave 356),
 *  whose only edge is `late-proof`: the conversation read its current card in the stay and passed a start round opened on that
 *  read, so the go-live rebind moves the binding inside the transaction of the step that leaves `degraded`. The settle of its
 *  renewal item is not in that transaction: it is a planned act (`settle-item`), taken after the pass.
 *  `back()` to `active` keeps the conversation it had, and a degrade proves nothing. The store asks it to know when a live step
 *  may carry the session's programme binding to the generation's conversation; the rebind's own proof is still the lineage's
 *  card reads (`decideIncarnationRebind`), never this edge alone. */
export function provesConversation(from: GenerationState, to: GenerationState): boolean {
  return to === 'active' && (from === 'probing' || from === 'degraded');
}

/** Every field of a view, so `changed` compares the whole of it: a record over `keyof GenView`, so a new field is a compile
 *  error here until it is listed. */
const VIEW_FIELDS: Readonly<Record<keyof GenView, true>> = {
  state: true, tries: true, cls: true, renudged: true, probeRounds: true, hostEnded: true, proven: true,
};
const VIEW_KEYS = Object.keys(VIEW_FIELDS) as readonly (keyof GenView)[];

/** One event on one generation: its next view, the acts the lane takes, and whether the view changed. */
export function generationStep(g: GenView, e: GenEvent): GenStep {
  const m = HANDLERS[g.state](g, e);
  return { ...m, changed: VIEW_KEYS.some((k) => m.next[k] !== g[k]) };
}
