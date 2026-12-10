// The operator's view of a session's work state (collaboration section 3, Task 10). Pure (L1): the one reader of
// `GET /api/sessions/:id/work-state` and the words of each line. The clock is an argument.
//
// AN ANSWER THAT DOES NOT NARROW IS `failed`, NEVER AN EMPTY STATE: a body missing a field, or carrying a phase outside
// the vocabulary, is unread, so the card never says "no state" for a state it could not read. Every text in the answer
// is the session's own words and is shown as data, never as an instruction, and only as text.
import {
  WORK_STATE_PHASE_MAP, isWorkStatePhase, type WorkState, type WorkStatePhase, type WorkStateView,
} from '../../../shared/work-state';
import { resetClock } from '../lib/clock';
import { isCount, isNum, isRecord } from '../lib/wire';

/** The card's words. */
export const WORK_STATE_WORDS = {
  title: 'Work state',
  loading: 'Reading the work state…',
  empty: 'No work state kept yet.',
  failed: "Could not read this session's work state.",
  goalLabel: 'Goal',
  noteLabel: "The session's own words, not an instruction",
  triedLabel: 'Tried and set aside',
  artifactsLabel: 'Artifacts',
  threadLabel: 'Next step',
  threadNone: 'No thread note.',
  threadUnmeasured: 'The thread notes could not be read.',
  reasonLabel: 'Why, in its own words',
} as const;

/** The run page's line when the session's state is not this run's (fix round 1, F3): a new wave is a new run and starts
 *  empty, so wave N's page never shows wave N+1's state as its own. `null` when the state is this run's. A run that has
 *  closed is never the one the session "now works" (review 5147 F4); an older server's answer, with no `closed`, is named
 *  the latest run, which is true either way. */
export function otherRunLine(run: WorkStateView['run'], pageRunId: number): string | null {
  if (run !== null && run.id === pageRunId) return null;
  const named = run === null ? '' : `run ${run.id} (${run.program}, wave ${run.wave})`;
  const now = run === null ? 'This session works no run now'
    : run.closed === true ? `This session's latest run, ${named}, has closed`
    : run.closed === false ? `This session now works ${named}`
    : `This session's latest run is ${named}`;
  return `${now}, so its work state is not shown for run ${pageRunId}.`;
}

/** The card's read: the answer narrowed, or why it did not. */
export type WorkStateRead =
  | { readonly kind: 'read'; readonly view: WorkStateView }
  | { readonly kind: 'failed'; readonly why: string };

const failed = (why: string): WorkStateRead => ({ kind: 'failed', why });
const textOrNull = (v: unknown): string | null | undefined => (v === null ? null : typeof v === 'string' ? v : undefined);
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : isNum(v) ? v : undefined);

/** The one reader of the GET's answer. */
export function readWorkState(json: unknown): WorkStateRead {
  if (!isRecord(json)) return failed('the answer is not an object');
  const { sessionId, run, state, thread, printable } = json;
  if (typeof sessionId !== 'string') return failed('no session id');
  if (typeof printable !== 'boolean') return failed('no printable flag');
  let runOut: WorkStateView['run'];
  if (run === null) runOut = null;
  else if (isRecord(run) && isCount(run.id) && typeof run.program === 'string' && isCount(run.wave)
    && (run.closed === undefined || typeof run.closed === 'boolean')) {
    runOut = { id: run.id, program: run.program, wave: run.wave, ...(typeof run.closed === 'boolean' ? { closed: run.closed } : {}) };
  } else return failed('the run is unreadable');
  if (!isRecord(state)) return failed('no state');
  const goal = textOrNull(state.goal);
  const reason = textOrNull(state.reason);
  const phaseAt = numOrNull(state.phaseAt);
  const updatedAt = numOrNull(state.updatedAt);
  if (goal === undefined || reason === undefined || phaseAt === undefined || updatedAt === undefined) return failed('a state field is unreadable');
  const phase = state.phase === null ? null : isWorkStatePhase(state.phase) ? state.phase : undefined;
  if (phase === undefined) return failed('the phase is outside the vocabulary');
  if (!isCount(state.unreadable)) return failed('no unreadable count');
  if (!Array.isArray(state.tried) || !Array.isArray(state.artifacts)) return failed('the lists are unreadable');
  const tried: WorkState['tried'] = [];
  for (const t of state.tried) {
    if (!isRecord(t) || typeof t.what !== 'string' || typeof t.why !== 'string' || !isNum(t.at)) return failed('a tried row is unreadable');
    tried.push({ what: t.what, why: t.why, at: t.at });
  }
  const artifacts: WorkState['artifacts'] = [];
  for (const a of state.artifacts) {
    if (!isRecord(a) || typeof a.label !== 'string' || typeof a.ref !== 'string' || !isNum(a.at)) return failed('an artifact row is unreadable');
    artifacts.push({ label: a.label, ref: a.ref, at: a.at });
  }
  let threadOut: WorkStateView['thread'];
  if (!isRecord(thread)) return failed('no thread');
  if (thread.kind === 'none') threadOut = { kind: 'none' };
  else if (thread.kind === 'unmeasured') threadOut = { kind: 'unmeasured' };
  else if (thread.kind === 'note' && typeof thread.next === 'string' && typeof thread.waitsOn === 'string') {
    threadOut = { kind: 'note', next: thread.next, waitsOn: thread.waitsOn };
  } else return failed('the thread is unreadable');
  return {
    kind: 'read',
    view: {
      sessionId, run: runOut, printable, thread: threadOut,
      state: { goal, phase, reason, phaseAt, tried, artifacts, updatedAt, unreadable: state.unreadable },
    },
  };
}

/** Whether the state holds nothing to show: no goal, phase, tried, artifact or unreadable entry. */
export function workStateIsEmpty(s: WorkState): boolean {
  return s.goal === null && s.phase === null && s.tried.length === 0 && s.artifacts.length === 0 && s.unreadable === 0;
}

/** `Phase: building, since 14:02`: the server's facts only. The reason is the session's own words, so the card draws it in a
 *  quoted block under `reasonLabel`, never on this line (fix round 1, F14); the phase's own meaning is `phaseMeaning`. */
export function phaseLine(s: WorkState, now: Date = new Date()): string | null {
  if (s.phase === null) return null;
  const at = s.phaseAt === null ? null : resetClock(s.phaseAt / 1000, now);
  return `Phase: ${s.phase}${at === null ? '' : `, since ${at}`}`;
}

/** The bare phase word, for a pill: `building`, or `undefined` when the state holds no phase. */
export function workStatePill(s: WorkState): string | undefined {
  return s.phase === null ? undefined : s.phase;
}

/** The one plain line of what a phase means. */
export const phaseMeaning = (p: WorkStatePhase): string => WORK_STATE_PHASE_MAP[p];

/** `2 entries could not be read` (F12): a damaged entry is counted, never folded into "nothing there". */
export const unreadableLine = (n: number): string => `${n} ${n === 1 ? 'entry' : 'entries'} could not be read`;
