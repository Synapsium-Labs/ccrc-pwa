// Where a programme is on its flow (Flows wave 3a, plan `2026-11-20-flows-w3a.md`). Ring: L1, context Coordination (C5):
// pure. Protocol blocks are observations (spec §5): each stands for a fact the run machine already reports, so a position
// is derived from the work run of the programme's current wave and whether a review run is open, on every read, and stored
// nowhere. The blocks before `open-wave` and the instruction blocks between protocol steps are not observable until the
// outcome door (wave 3b); this answers "no block" with the reason rather than guessing.
//
// THE CURRENT WAVE has one owner, `shared/programmes.ts`: `waveRepresentative` picks a wave's run and
// `programmeCurrentWave` picks the wave, so a wave N+1 opened ahead (planned) never hides a wave N in flight (review 4528
// F1). A run state outside this build's vocabulary is its own answer, never a missing position (F2).
import { isRunState } from '../../../shared/api.js';
import type { FlowDoc, FlowParse, FlowPosition, ProtocolStep } from '../../../shared/flows.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import { WAVE_BUCKET, programmeCurrentWave, waveRepresentative } from '../../../shared/programmes.js';

/** One work run of the programme, as the store read it: `state` is the raw column, checked here (`isRunState`), and `open`
 *  says whether it is outside the terminal states. */
export interface FlowWorkRun { id: number; state: string; wave: number; waveOf: number | null; open: boolean }

/** Named apart from `programmeLifecycle.ts#ProgrammeRunFacts`, which carries the lifecycle's own two run facts. */
export interface FlowRunFacts {
  /** `programs.state`, the stored decision; ended per `isEnded`, the one end predicate (D-8983). */
  programmeState: string;
  /** Every work run of the programme, in any order. */
  works: readonly FlowWorkRun[];
  /** Whether a review run of this programme is open. */
  reviewOpen: boolean;
}

/** The work run that stands for the programme's current wave, by the two owners above; null with no work run. A state this
 *  build cannot read files under `working`, as `programmesRead.ts` files it. */
export function currentWorkRun(works: readonly FlowWorkRun[]): FlowWorkRun | null {
  const byWave = new Map<number, FlowWorkRun[]>();
  for (const w of works) byWave.set(w.wave, [...(byWave.get(w.wave) ?? []), w]);
  const reps = [...byWave.values()].map((list) => waveRepresentative(list)).filter((r): r is FlowWorkRun => r !== null);
  const cur = programmeCurrentWave(reps.map((r) => ({
    wave: r.wave, waveOf: r.waveOf, bucket: isRunState(r.state) ? WAVE_BUCKET[r.state] : 'working' })));
  return cur === null ? null : reps.find((r) => r.wave === cur.wave) ?? null;
}

const stepBlock = (doc: FlowDoc, step: ProtocolStep): string | null =>
  doc.blocks.find((b) => b.kind === 'protocol' && b.step === step)?.id ?? null;

/** The block the `dispatch` step's `dispatched` edge leads to; the dispatch block itself when that edge is missing. */
function building(doc: FlowDoc): string | null {
  const dispatch = stepBlock(doc, 'dispatch');
  const edge = doc.edges.find((e) => e.from === dispatch && e.outcome === 'dispatched');
  return edge && doc.blocks.some((b) => b.id === edge.to) ? edge.to : dispatch;
}

/** A position on `blockId`, titled from the pinned version the programme was placed on (review 4528 F6), never the draft. */
const on = (doc: FlowDoc, blockId: string | null, why: string): FlowPosition =>
  ({ blockId, blockTitle: blockId === null ? null : titleIn(doc, blockId), why });
const titleIn = (doc: FlowDoc, blockId: string): string | null => doc.blocks.find((b) => b.id === blockId)?.title ?? null;

/** A block's title in a stored version (wave 3b: a reported outcome's block, titled from the version it was reported
 *  against); null when that version cannot be read or holds no such block, so the console shows the id. */
export function flowBlockTitleOf(doc: FlowParse | null, blockId: string): string | null {
  return doc !== null && doc.ok ? titleIn(doc.doc, blockId) : null;
}
const nowhere = (why: string): FlowPosition => ({ blockId: null, blockTitle: null, why });

export function flowPositionOf(doc: FlowParse | null, facts: FlowRunFacts): FlowPosition {
  if (doc === null) return nowhere('the pinned version cannot be read');
  if (!doc.ok) return nowhere(`the pinned version cannot be read: ${doc.reason}`);
  const d = doc.doc;
  if (isEnded(facts.programmeState)) return on(d, stepBlock(d, 'end'), `the programme is ${facts.programmeState}`);
  const w = currentWorkRun(facts.works);
  if (w === null) return nowhere('before the first wave');
  const wave = w.waveOf === null ? `wave ${w.wave}` : `wave ${w.wave} of ${w.waveOf}`;
  if (!isRunState(w.state)) return nowhere(`run ${w.id}'s state cannot be read: ${w.state} (${wave})`);
  const why = `run ${w.id} ${w.state === 'failed' ? 'failed' : `is ${w.state}`} (${wave})`;
  if (facts.reviewOpen) return on(d, stepBlock(d, 'review'), `${why}; its review run is open`);
  switch (w.state) {
    case 'planned': return on(d, stepBlock(d, 'open-wave'), why);
    case 'dispatched': case 'working': case 'unknown': return on(d, building(d), why);
    case 'awaiting-review': return on(d, stepBlock(d, 'review'), why);
    case 'merging': case 'closing': return on(d, stepBlock(d, 'close-wave'), why);
    // The last wave ends the programme; a wave count nobody recorded never claims the end.
    case 'done': return on(d, stepBlock(d, w.waveOf !== null && w.wave >= w.waveOf ? 'end' : 'close-wave'), why);
    case 'failed': return nowhere(why);
  }
}
