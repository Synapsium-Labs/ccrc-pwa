// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): the capture the operator allowed once. It asks each routable
// Linear slot which issues are attached to each of this repository's recent merged pull request URLs, with the reader's own ask
// (`attachmentsAsk`, `attachedIssues.ts`) through `runCcrcOp` (the central key, the one rate service), and keeps EVERY
// distinction the reader folds: per slot and per URL, the parsed nodes or the failure word `runCcrcOp` answered with its own
// fields, and the body Linear sent and the HTTP status of its response when the call layer handed them back (`keepBody`). A
// failure never stops the slot's next URL.
//
// L4 DELIVERY: it only asks and keeps; it decides nothing. What it returns is RAW (real ids, identifiers, team keys and
// workspace ids, and Linear's free error text): its one caller, the capture door, passes it through `scrubAttachedCapture`
// (`attachedCapturePolicy.ts`), which keeps no free text, before anything stores, logs or answers it. It never throws
// (`runCcrcOp` never does) and logs nothing.
//
// It is NOT the attached-issues read: it never counts, never calls the reader's entry, and nothing reads its answer as the team
// link's evidence (`linking-attached-off.test.ts` pins both). It is reached from the capture door only
// (`linking-attached-capture-reach.test.ts`).
import { runCcrcOp, type CcrcCallDeps, type CcrcOpOutcome } from '../linear/ccrcCall.js';
import type { LinearRouteSlot } from '../linear/route.js';
import { attachmentsAsk } from './attachedIssues.js';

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

/** Every slot asked every URL, one call each, in order. Never throws. */
export async function captureAttached(deps: CcrcCallDeps, slots: readonly LinearRouteSlot[], urls: readonly string[]): Promise<RawCapture> {
  const out: RawCapture = { urls: [...urls], slots: [] };
  for (const slot of slots) {
    const calls: RawCapture['slots'][number]['calls'] = [];
    for (const url of urls) calls.push({ url, outcome: outcomeOf(await runCcrcOp(deps, { ...attachmentsAsk(slot, url), keepBody: true })) });
    out.slots.push({ workspaceId: slot.workspaceId, urlKey: slot.urlKey, teamKeys: slot.teamKeys, calls });
  }
  return out;
}
