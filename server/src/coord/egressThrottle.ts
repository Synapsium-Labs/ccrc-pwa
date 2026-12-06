// The egress doors' one throttle (Overlord spec §14, R24's list: "the egress-refused count and throttle … whichever lands first
// builds them"; plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Task 4). Ring L1, context C5 (Coordination):
// pure, total, no I/O, no clock.
//
// A rolling window: at most `EGRESS_THROTTLE.refusals` egress refusals in the last `windowMs` before `now`, across every egress
// door (`EGRESS_DOORS`). A throttled ask is recorded as throttled and does not count, so a loop that stops clears once the window
// passes. A count the caller could not read fails closed. The ask door is its first caller; W2's relay, answer, kickoff and brief
// doors join it when their routes are wired (the note, `docs/superpowers/programs/overlord/w325-rows-switch.md`).
import { EGRESS_THROTTLE } from '../../../shared/research.js';

export interface EgressRefusalAt { readonly at: number; readonly throttled: boolean }
export interface EgressThrottleValues { readonly refusals: number; readonly windowMs: number }
export type EgressThrottleVerdict =
  | { readonly throttled: false }
  | { readonly throttled: true; readonly why: 'cap' | 'unmeasured' };

/** Where the window starts: a refusal at or before it is outside. The store reads from here. */
export function egressWindowStart(now: number, values: EgressThrottleValues = EGRESS_THROTTLE): number {
  return now - values.windowMs;
}

/** Whether the next egress ask is throttled, over the refusals the store read since the window's start. */
export function egressThrottleVerdict(rows: readonly EgressRefusalAt[] | 'unmeasured', now: number,
  values: EgressThrottleValues = EGRESS_THROTTLE): EgressThrottleVerdict {
  if (rows === 'unmeasured') return { throttled: true, why: 'unmeasured' };
  const start = egressWindowStart(now, values);
  // A row stamped after `now` (a clock stepped back) still counts: the throttle errs toward refusing.
  const counted = rows.filter((r) => r.at > start && !r.throttled).length;
  return counted >= values.refusals ? { throttled: true, why: 'cap' } : { throttled: false };
}
