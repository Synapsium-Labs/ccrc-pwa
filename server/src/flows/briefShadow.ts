// The brief a programme's pinned flow would compose, beside the one a dispatch sent (Flows wave 2, plan
// `2026-11-19-flows-w2.md` Task 4). Ring: L1, context Coordination (C5): pure. `dispatchRun` (L4) records the answer as
// one `run_events` detail and sends nothing new: in this wave the composed brief is measured, never delivered.
import { briefBlockFor, renderFlowPrompt, type FlowParse, type FlowVar } from '../../../shared/flows.js';

export interface FlowBriefShadowInput {
  /** The programme's flow pin; null when it pinned none; `unreadable` when the read of the pin itself failed (D-9213). */
  pin: { flowId: number; version: number } | null | 'unreadable';
  /** The pinned version's document; null when its row is gone or could not be read. */
  doc: FlowParse | null;
  kind: 'work' | 'review';
  vars: Partial<Record<FlowVar, string>>;
  /** The kickoff prefix the flow's brief would carry, as today's does. */
  prefix: string;
  /** The UTF-8 size of the brief actually sent (prefix and the coordinator's text). */
  todayBytes: number;
}

const utf8 = (s: string): number => new TextEncoder().encode(s).length;

/** The sixth word (D-9214), recorded by `dispatchRun` when composing the shadow threw (Flows wave 3a, carried from wave 2's review):
 *  the brief mail still goes, and the row says the shadow failed rather than leaving none, which would read as "no brief
 *  queued". Spelled here, beside the five, so the vocabulary has one home. */
export const FLOW_BRIEF_FAILED = 'flow-brief:failed';

/** One of five words: `flow-brief:no-flow`, `flow-brief:unreadable programme` (the pin could not be read, D-9213),
 *  `flow-brief:unreadable <id>@<v>`, `flow-brief:no-block <id>@<v>`, or
 *  `flow-brief:composed <id>@<v> bytes=<n> today=<n> missing=<vars|none>`. */
export function flowBriefShadow(input: FlowBriefShadowInput): string {
  const { pin, doc } = input;
  if (pin === 'unreadable') return 'flow-brief:unreadable programme';
  if (pin === null) return 'flow-brief:no-flow';
  const at = `${pin.flowId}@${pin.version}`;
  if (doc === null || !doc.ok) return `flow-brief:unreadable ${at}`;
  const block = briefBlockFor(doc.doc, input.kind);
  if (block === null) return `flow-brief:no-block ${at}`;
  const r = renderFlowPrompt(block, input.vars);
  const missing = r.missing.length ? r.missing.join(',') : 'none';
  return `flow-brief:composed ${at} bytes=${utf8(input.prefix + r.text)} today=${input.todayBytes} missing=${missing}`;
}
