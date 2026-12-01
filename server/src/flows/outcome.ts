// A flow outcome a coordinator reports, and where the flow would go next (Flows wave 3b, plan `2026-11-20-flows-w3b.md`).
// Ring: L1, context Coordination (C5): pure. The engine's SHADOW: the answer is recorded (`flowsStore.recordFlowOutcome`)
// and returned, and nothing is sent. Only an instruction or a skill block takes a reported outcome: a protocol step is the
// run machine's to observe (spec §5) and a gate is the server's to measure (wave 4).
import { renderFlowPrompt, type FlowDoc, type FlowParse, type FlowVar } from '../../../shared/flows.js';
import { utf8Bytes } from '../../../shared/utf8.js';

export type OutcomeVerdict =
  | { ok: true; blockId: string; outcome: string; next: string; wouldSend: string }
  | { ok: false; refusal: 'bad-request' | 'conflict'; detail: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What entering `next` would do: compose a prompt, observe a protocol step, or measure a gate.
 *  `bytes=` counts the rendered prompt alone, including skill text but excluding the role's kickoff prefix.
 *  Wave 2's dispatch-brief shadow counts the prefix too (D-9215). */
export function wouldSendOf(doc: FlowDoc, next: string, vars: Partial<Record<FlowVar, string>>): string {
  const b = doc.blocks.find((x) => x.id === next);
  if (!b) return `nothing: ${next} is not a block`;
  if (b.kind === 'protocol') return `observe ${b.step}`;
  if (b.kind === 'gate') return `measure ${b.gate?.kind ?? 'gate'}`;
  const r = renderFlowPrompt(b, vars);
  return `send ${b.role} ${next} bytes=${utf8Bytes(r.text)} missing=${r.missing.length ? r.missing.join(',') : 'none'}`;
}

/** `{ block, outcome }` against the programme's pinned flow. `doc` null: the programme pinned none, or its version
 *  cannot be read; both are a conflict, said apart. */
export function decideOutcome(
  doc: FlowParse | null, pinned: boolean, body: unknown, vars: Partial<Record<FlowVar, string>>,
): OutcomeVerdict {
  const b = isObj(body) ? body : {};
  const block = b['block'];
  const outcome = b['outcome'];
  if (typeof block !== 'string' || block === '' || typeof outcome !== 'string' || outcome === '') {
    return { ok: false, refusal: 'bad-request', detail: 'block and outcome are required strings' };
  }
  if (!pinned) return { ok: false, refusal: 'conflict', detail: 'the programme follows no flow' };
  if (doc === null || !doc.ok) return { ok: false, refusal: 'conflict', detail: `the pinned version cannot be read${doc && !doc.ok ? `: ${doc.reason}` : ''}` };
  const d = doc.doc;
  const at = d.blocks.find((x) => x.id === block);
  if (!at) return { ok: false, refusal: 'conflict', detail: `${block} is not a block of the pinned flow` };
  if (at.kind === 'protocol') return { ok: false, refusal: 'conflict', detail: `${block} is ccrc's own step: the run machine reports it` };
  if (at.kind === 'gate') return { ok: false, refusal: 'conflict', detail: `${block} is a gate: the server measures it` };
  if (!at.outcomes.includes(outcome)) {
    return { ok: false, refusal: 'conflict', detail: `${block} answers ${at.outcomes.join(' or ')}, not ${outcome}` };
  }
  const edge = d.edges.find((e) => e.from === block && e.outcome === outcome);
  if (!edge) return { ok: false, refusal: 'conflict', detail: `${block}'s ${outcome} leads nowhere in the pinned flow` };
  return { ok: true, blockId: block, outcome, next: edge.to, wouldSend: wouldSendOf(d, edge.to, vars) };
}
