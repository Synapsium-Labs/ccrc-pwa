// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): the capture the operator allowed once. It asks each routable
// Linear slot which issues are attached to each of this repository's recent merged pull request URLs, with the reader's own ask
// (`attachmentsAsk`, `attachedIssues.ts`) through `runCcrcOp` (the central key, the one rate service), and keeps EVERY
// distinction the reader folds: per slot and per URL, the parsed nodes or the failure word `runCcrcOp` answered with its own
// fields, and the body Linear sent and the HTTP status of its response when the call layer handed them back (`keepBody`). A
// failure never stops the slot's next URL.
//
// THE GRANT (review 5767's A5). Every call is granted before the capture's record is created: `holdCapture` holds each slot's
// worst case (one call per URL) from the one rate service at once (`LinearRateService.hold`, all or none), and each slot's calls
// then go out through its hold's taker, so a lane closed or short at the start refuses before anything is taken, and nothing
// else spends the held calls meanwhile. The door releases every hold `holdCapture` returned when it is done
// (`releaseCaptureHolds`); if `holdCapture` throws, it gives back the holds it took before the throw and rethrows (review
// 5770's F6), so it returns no list for the door to release.
//
// L4 DELIVERY: it only asks and keeps; it decides nothing. What it returns is RAW (real ids, identifiers, team keys and
// workspace ids, and Linear's free error text): its one caller, the capture door, passes it through `scrubAttachedCapture`
// (`attachedCapturePolicy.ts`), which keeps no free text, before anything stores, logs or answers it. `captureAttached` never
// throws (`runCcrcOp` never does); `holdCapture` rethrows what a hold throws, as above. Nothing here logs.
//
// It is NOT the attached-issues read: it never counts (no capture file names the tally or its answer), and it is reached from
// the capture door only (both: `linking-attached-capture-reach.test.ts`). It never calls the reader's entry, and nothing builds
// the team link's inputs from it (`linking-attached-off.test.ts`).
import { runCcrcOp, type CcrcCallDeps, type CcrcOpOutcome } from '../linear/ccrcCall.js';
import type { LinearRateHold, LinearRateService, LinearRateTaker } from '../linear/rate.js';
import type { LinearRouteSlot } from '../linear/route.js';
import { attachmentsAsk } from './attachedIssues.js';

/** The call deps the capture is handed: `runCcrcOp`'s, with the one rate service itself, which `holdCapture` holds from. */
export type CaptureCallDeps = CcrcCallDeps & { rate: LinearRateService };

/** One slot and its hold, as `holdCapture` took it. */
export interface CaptureHold { slot: LinearRouteSlot; hold: LinearRateHold }

/** One call's outcome, kept whole: `runCcrcOp`'s answer, the `ok` arm's value narrowed to its parsed nodes. */
export type RawCaptureOutcome =
  | { ok: true; nodes: Array<{ issueId: string; identifier: string; teamKey: string }>; body?: unknown; status?: number }
  | Exclude<CcrcOpOutcome, { ok: true }>;

/** The capture before its scrub: per slot (its workspace, URL key and team keys) every URL's outcome, in the order asked. */
export interface RawCapture {
  urls: string[];
  slots: Array<{ workspaceId: string; urlKey: string | null; teamKeys: readonly string[]; calls: Array<{ url: string; outcome: RawCaptureOutcome }> }>;
}

/** Narrows a success to its nodes; a value with no node list is kept as the `malformed` it is (the shaper never answers one). */
function outcomeOf(r: CcrcOpOutcome): RawCaptureOutcome {
  if (!r.ok) return r;
  const kept = { ...('body' in r ? { body: r.body } : {}), ...(r.status !== undefined ? { status: r.status } : {}) };
  const nodes = r.value['nodes'];
  if (!Array.isArray(nodes)) return { ok: false, word: 'malformed', maybeSent: false, ...kept };
  return { ok: true, nodes: nodes as Array<{ issueId: string; identifier: string; teamKey: string }>, ...kept };
}

/** Holds every slot's calls from the one rate service, one per URL, on the ask's own lane and slot (`attachmentsAsk`): every
 *  slot is asked, whatever another answered, so the door's verdict sees them all. A hold that throws gives back every hold taken
 *  before it, then the throw goes on (review 5770's F6): the caller gets no list to release, so nothing else could. */
export function holdCapture(rate: LinearRateService, slots: readonly LinearRouteSlot[], urls: readonly string[]): CaptureHold[] {
  const holds: CaptureHold[] = [];
  try {
    for (const slot of slots) {
      const ask = attachmentsAsk(slot, urls[0] ?? '');
      holds.push({ slot, hold: rate.hold({ lane: ask.lane, slot: ask.slot, calls: urls.length }) });
    }
  } catch (e) {
    releaseCaptureHolds(holds);
    throw e;
  }
  return holds;
}

/** Gives back what each granted hold never drew. Once is enough; a second call gives nothing back. */
export function releaseCaptureHolds(holds: readonly CaptureHold[]): void {
  for (const h of holds) if (h.hold.ok) h.hold.release();
}

/** Every slot asked every URL, one call each, in order, each slot's calls through its granted taker. Never throws. */
export async function captureAttached(
  deps: CcrcCallDeps, held: ReadonlyArray<{ slot: LinearRouteSlot; rate: LinearRateTaker }>, urls: readonly string[],
): Promise<RawCapture> {
  const out: RawCapture = { urls: [...urls], slots: [] };
  for (const { slot, rate } of held) {
    const calls: RawCapture['slots'][number]['calls'] = [];
    for (const url of urls) calls.push({ url, outcome: outcomeOf(await runCcrcOp({ ...deps, rate }, { ...attachmentsAsk(slot, url), keepBody: true })) });
    out.slots.push({ workspaceId: slot.workspaceId, urlKey: slot.urlKey, teamKeys: slot.teamKeys, calls });
  }
  return out;
}
