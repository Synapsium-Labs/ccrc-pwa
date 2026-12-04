// The engine's entry into the block a reported outcome leads to (Kit wave 15, plan `2026-12-03-kit-flows-engine-live.md`
// Decisions 1 to 3, task B1). Ring: L1, context Coordination (C5): pure, no I/O, no store and no clock. The outcome door
// (`outcomeRoute.ts`, L4) reads the row's state and the programme's run facts, asks here, and hands the answer to the store's
// one write (`flowsStore.ts#recordFlowEntry`), which records the row and, for a send, queues the mail in one transaction.
//
// PROTOCOL BLOCKS AND GATES ARE OBSERVATIONS (spec §5, §11): a `next` that is one is `observe <step>` or `measure <gate>`
// whatever the row says, and nothing is sent. Only an instruction or skill block is entered, and only while the
// `flows-engine` row is Live; in Shadow its entry is `shadow` and the run facts are not even read. The engine writes no run.
//
// THE TARGET is the session the block's role names (Decision 1's table): the coordinator is the session that reported; a
// worker is the session of the programme's current work run, while that run is active; a reviewer is the session of its one
// open review run. A target that cannot be named is `held <why>`, decided once and never retried. A prompt naming a value
// the door does not have is held too (`held missing <vars>`): a prompt with an unfilled `{{var}}` is never sent.
//
// THE STORED ENTRY IS THE ANSWER (review 4868 N1): `entered` below is what the row records and the door answers, word for
// word; a send's words carry the mail id, which only the store's transaction knows, so they are made by `enteredSent`.
import { ACTIVE_RUN_STATES } from '../../../shared/api.js';
import { FLOW_STEP_SUBJECT, renderFlowPrompt, type FlowDoc, type FlowVar } from '../../../shared/flows.js';
import { currentWorkRun, type FlowWorkRun } from './position.js';

/** The session roles a block can be entered for; `operator` is no session (validator rule 5: only a gate has it). */
export type FlowEntryRole = 'coordinator' | 'worker' | 'reviewer';

/** One work run with the session dispatch minted for it (null until dispatch mints the workspace). */
export interface FlowEntryWorkRun extends FlowWorkRun { sessionId: string | null }

/** The one programme's run facts the entry reads (`flowsStore.ts#flowEntryFacts`): its work runs and its OPEN review runs,
 *  each with its session. Read only while the row is Live. */
export interface FlowEntryFacts {
  works: readonly FlowEntryWorkRun[];
  /** The programme's review runs outside the terminal states, in any order. */
  reviews: readonly { id: number; sessionId: string | null }[];
}

/** The mail a send queues: `toId` is the session, `run` the envelope's programme and wave. */
export interface FlowEntrySendMail {
  role: FlowEntryRole; toId: string; runId: number | null;
  run: { program: string; wave: number | null; waveOf: number | null } | null;
  subject: string; body: string;
}

export type FlowEntryDecision =
  | { entry: 'shadow' | 'observe' | 'measure' | 'held'; entered: string }
  | ({ entry: 'send' } & FlowEntrySendMail)
  | { refuse: 'key-required'; detail: string };

export interface FlowEntryInput {
  /** The pinned version's document and the block the reported outcome leads to (`decideOutcome`'s `next`). */
  doc: FlowDoc; next: string;
  /** The pin, for the body's footer line. */
  flowId: number; version: number;
  /** The row's state: Shadow, or Live with the programme's run facts read for it. */
  engine: { live: false } | { live: true; facts: FlowEntryFacts };
  /** The reporting session, the programme's bound coordinator (the door checked it by its current uuid). */
  reporter: string;
  slug: string;
  /** Whether the report carries a `key` (Decision 3: a live send requires one). */
  hasKey: boolean;
  /** The kickoff prefix of each role's brief, handed in by the door's registration (nothing under `flows/` imports the
   *  dispatch module, a run writer). */
  prefixes: { worker: string; reviewer: string };
}

/** A send's stored entry and the door's `entered`, made inside the store's transaction once the mail id exists. */
export const enteredSent = (role: FlowEntryRole, toId: string, mailId: number): string => `sent ${role} ${toId} mail ${mailId}`;

/** The variable the live entry fills that the door's shadow verdict cannot: the run's id, from the step's run (`decideEntry`'s
 *  `vars`; the door fills `programme.slug` for both). */
const ENTRY_FILLS: readonly string[] = ['run.id'] satisfies readonly FlowVar[];

/** Whether a recorded shadow verdict (`outcome.ts#wouldSendOf`) names a value Live would hold it for (review 4899 F2): its
 *  `missing=` list names a variable other than the one the entry fills. No list, or `missing=none`, is not held. */
export function shadowVerdictHolds(wouldSend: string): boolean {
  const list = / missing=(\S+)$/.exec(wouldSend)?.[1];
  if (list === undefined || list === 'none') return false;
  return list.split(',').some((v) => !ENTRY_FILLS.includes(v));
}

/** Whether `next` is a block the engine enters (an instruction or skill): the only `next` for which `decideEntry` reads the
 *  row and the run facts, so the door reads the facts only then (a protocol step, a gate or a missing block answers the same
 *  whatever the row says, and a store read that cannot answer must not refuse an observation). */
export function entersStep(doc: FlowDoc, next: string): boolean {
  const kind = doc.blocks.find((x) => x.id === next)?.kind;
  return kind === 'instruction' || kind === 'skill';
}

const held = (why: string): FlowEntryDecision => ({ entry: 'held', entered: `held ${why}` });
const isActive = (state: string): boolean => (ACTIVE_RUN_STATES as readonly string[]).includes(state);

type Target = { toId: string; run: { id: number; wave: number | null; waveOf: number | null } | null } | { why: string };

function targetOf(role: FlowEntryRole, facts: FlowEntryFacts, reporter: string): Target {
  const work = currentWorkRun(facts.works);
  // `currentWorkRun` answers one of `works`, so the session is read off the same row.
  const workRow = work === null ? null : facts.works.find((w) => w.id === work.id) ?? null;
  if (role === 'coordinator') return { toId: reporter, run: workRow };
  if (role === 'worker') {
    if (workRow === null || !isActive(workRow.state) || workRow.sessionId === null) return { why: 'no-session worker' };
    return { toId: workRow.sessionId, run: workRow };
  }
  if (facts.reviews.length > 1) return { why: 'ambiguous reviewer' };
  const review = facts.reviews[0];
  if (review === undefined || review.sessionId === null) return { why: 'no-session reviewer' };
  return { toId: review.sessionId, run: { id: review.id, wave: workRow?.wave ?? null, waveOf: workRow?.waveOf ?? null } };
}

/** The entry: `observe`/`measure` for a protocol step or a gate, `shadow` while the row is not Live, `held <why>`, a send,
 *  or a refusal of a live send that carries no key (400 before any write). A `next` naming no block and an `operator` role
 *  are held rather than thrown (D-9307): a published version's validator rules both out, and holding keeps the door total. */
export function decideEntry(i: FlowEntryInput): FlowEntryDecision {
  const b = i.doc.blocks.find((x) => x.id === i.next);
  if (b === undefined) return held(`no-block ${i.next}`);
  if (b.kind === 'protocol') return { entry: 'observe', entered: `observe ${b.step ?? b.id}` };
  if (b.kind === 'gate') return { entry: 'measure', entered: `measure ${b.gate?.kind ?? 'gate'}` };
  if (!i.engine.live) return { entry: 'shadow', entered: 'shadow' };
  const role = b.role;
  if (role === 'operator') return held('no-session operator');
  const t = targetOf(role, i.engine.facts, i.reporter);
  if ('why' in t) return held(t.why);
  const vars: Partial<Record<FlowVar, string>> = { 'programme.slug': i.slug, ...(t.run === null ? {} : { 'run.id': String(t.run.id) }) };
  const r = renderFlowPrompt(b, vars);
  if (r.missing.length > 0) return held(`missing ${r.missing.join(',')}`);
  if (!i.hasKey) {
    return { refuse: 'key-required', detail: 'the flows engine is live and this report enters a step: it needs a key (1 to 80 of A-Z a-z 0-9 . _ : -) so a repeat sends nothing again' };
  }
  const prefix = role === 'worker' ? i.prefixes.worker : role === 'reviewer' ? i.prefixes.reviewer : '';
  const body = `${prefix}${r.text}\n\n(flow ${i.flowId} version ${i.version}, step ${b.id})`;
  return {
    entry: 'send', role, toId: t.toId, runId: t.run?.id ?? null,
    run: t.run === null ? null : { program: i.slug, wave: t.run.wave, waveOf: t.run.waveOf },
    subject: FLOW_STEP_SUBJECT, body,
  };
}
