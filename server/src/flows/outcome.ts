// A flow outcome a coordinator reports, and where the flow would go next (Flows wave 3b, plan `2026-11-20-flows-w3b.md`).
// Ring: L1, context Coordination (C5): pure. The engine's SHADOW: the answer is recorded (`flowsStore.recordFlowOutcome`)
// and returned, and nothing is sent here; whether the step it leads to is entered (Kit wave 15) is `entry.ts`'s decision. Only an instruction or a skill block takes a reported outcome: a protocol step is the
// run machine's to observe (spec §5) and a gate is the server's to measure (wave 4), except an `attested` gate (wave 4a):
// the coordinator reports its outcome WITH the evidence, and the record names who attested it. The server runs nothing.
import { renderFlowPrompt, type FlowDoc, type FlowParse, type FlowVar } from '../../../shared/flows.js';
import { utf8Bytes } from '../../../shared/utf8.js';

export type OutcomeVerdict =
  | { ok: true; blockId: string; outcome: string; next: string; wouldSend: string; evidence: string | null;
      /** Kit wave 15 (Decision 3, D-9304): the report's identity, null when the body carries none. */
      key: string | null }
  | { ok: false; refusal: 'bad-request' | 'conflict'; detail: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A report's key (Kit wave 15, Decision 3): 1 to 80 of these characters, as the mail ingress's `clientKey` is a token. */
const KEY_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const KEY_GRAMMAR ='key is 1 to 80 characters of A-Z a-z 0-9 . _ : -';
/** The most an attested gate's evidence may hold, in characters (code points, so a character outside the basic plane
 *  counts once, not as its two UTF-16 halves). */
export const EVIDENCE_MAX = 2000;
const characters = (s: string): number => [...s].length;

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

/** `{ block, outcome }` against the programme's pinned flow, plus `evidence` for an attested gate (required there, and
 *  recorded NULL for an instruction or skill block whatever the body says), and an optional `key` (Kit wave 15: absent is
 *  null; present, it must match the grammar). `doc` null: the programme pinned none, or its
 *  version cannot be read; both are a conflict, said apart. The refusal's detail never echoes the evidence. */
export function decideOutcome(
  doc: FlowParse | null, pinned: boolean, body: unknown, vars: Partial<Record<FlowVar, string>>,
): OutcomeVerdict {
  const b = isObj(body) ? body : {};
  const block = b['block'];
  const outcome = b['outcome'];
  if (typeof block !== 'string' || block === '' || typeof outcome !== 'string' || outcome === '') {
    return { ok: false, refusal: 'bad-request', detail: 'block and outcome are required strings' };
  }
  const rawKey = b['key'];
  if (rawKey !== undefined && (typeof rawKey !== 'string' || !KEY_RE.test(rawKey))) {
    return { ok: false, refusal: 'bad-request', detail: KEY_GRAMMAR };
  }
  const key = rawKey === undefined ? null : rawKey;
  if (!pinned) return { ok: false, refusal: 'conflict', detail: 'the programme follows no flow' };
  if (doc === null || !doc.ok) return { ok: false, refusal: 'conflict', detail: `the pinned version cannot be read${doc && !doc.ok ? `: ${doc.reason}` : ''}` };
  const d = doc.doc;
  const at = d.blocks.find((x) => x.id === block);
  if (!at) return { ok: false, refusal: 'conflict', detail: `${block} is not a block of the pinned flow` };
  if (at.kind === 'protocol') return { ok: false, refusal: 'conflict', detail: `${block} is ccrc's own step: the run machine reports it` };
  const attested = at.kind === 'gate' && at.gate?.kind === 'attested';
  if (at.kind === 'gate' && !attested) return { ok: false, refusal: 'conflict', detail: `${block} is a gate: the server measures it` };
  const ev = b['evidence'];
  if (attested && (typeof ev !== 'string' || ev.trim() === '' || characters(ev) > EVIDENCE_MAX)) {
    return { ok: false, refusal: 'bad-request', detail: `an attested gate takes evidence: one to ${EVIDENCE_MAX} characters` };
  }
  if (!at.outcomes.includes(outcome)) {
    return { ok: false, refusal: 'conflict', detail: `${block} answers ${at.outcomes.join(' or ')}, not ${outcome}` };
  }
  const edge = d.edges.find((e) => e.from === block && e.outcome === outcome);
  if (!edge) return { ok: false, refusal: 'conflict', detail: `${block}'s ${outcome} leads nowhere in the pinned flow` };
  return { ok: true, blockId: block, outcome, next: edge.to, wouldSend: wouldSendOf(d, edge.to, vars), evidence: attested ? (ev as string) : null, key };
}
