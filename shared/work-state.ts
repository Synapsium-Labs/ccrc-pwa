/** The work state's vocabulary (collaboration design 2026-12-01, section 3.2; plan
 *  `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, Task 1). Ring L0, context C3 (continuity): pure
 *  vocabulary, no import of any kind, because the PWA bundles this file.
 *
 *  A session keeps a small typed state: its goal, a phase with the reason it changed, the approaches it tried and
 *  rejected, and its artifacts. The server stores each call as one entry and folds the entries into a `WorkState`; the
 *  view the console reads and the text the hook prints are drawn from that fold. The next step has one home, the
 *  `thread` note, so the state has no `next` field. The refusal words of the door live in `shared/refusal.ts`
 *  (`WORK_STATE_REFUSALS`), not here. */

/** The eight phases and what each means, in one plain line. The list below is derived from this map (`PR_REASON_MAP`'s
 *  idiom), so a ninth phase is one row and no second list. A phase moves only with its reason in the same entry. */
export type WorkStatePhase = 'reading' | 'planning' | 'building' | 'checking' | 'publishing' | 'waiting' | 'blocked' | 'done';
export const WORK_STATE_PHASE_MAP: Readonly<Record<WorkStatePhase, string>> = {
  reading: 'Reading the brief, the code or the docs; nothing changed yet.',
  planning: 'Deciding how to do it; writing or revising the plan.',
  building: 'Writing code, tests or docs.',
  checking: 'Running tests, reviewing the diff, measuring the result.',
  publishing: 'Pushing, opening or updating the pull request, reporting.',
  waiting: 'Waiting on someone or something outside this session (a ruling, a check, a reply).',
  blocked: 'Cannot go on without help; the reason says what is missing.',
  done: 'The work is finished and reported.',
};
export const WORK_STATE_PHASES = Object.keys(WORK_STATE_PHASE_MAP) as readonly WorkStatePhase[];
export function isWorkStatePhase(v: unknown): v is WorkStatePhase {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(WORK_STATE_PHASE_MAP, v);
}

/** The limits, in UTF-8 bytes unless a name says a count (`_KEEP` and `_PER_CALL` are counts of items). */
export const WORK_STATE_GOAL_MAX = 300;
export const WORK_STATE_REASON_MAX = 200;
/** How many tried-and-rejected approaches the fold keeps (the newest). */
export const WORK_STATE_TRIED_KEEP = 12;
export const WORK_STATE_TRIED_WHAT_MAX = 160;
export const WORK_STATE_TRIED_WHY_MAX = 200;
/** How many artifacts the fold keeps (the newest). */
export const WORK_STATE_ARTIFACTS_KEEP = 16;
export const WORK_STATE_ARTIFACT_LABEL_MAX = 60;
export const WORK_STATE_ARTIFACT_REF_MAX = 200;
/** The most items one write may add. */
export const WORK_STATE_TRIED_PER_CALL = 12;
export const WORK_STATE_ARTIFACTS_PER_CALL = 16;
/** The most the hook's slot may print, in UTF-8 bytes. */
export const WORK_STATE_HOOK_MAX_BYTES = 2048;

/** One write: only the fields the call sets, at least one. A `phase` comes with its `reason` (`phase-needs-reason`). */
export interface WorkStateWrite {
  goal?: string;
  phase?: WorkStatePhase;
  reason?: string;
  tried?: { what: string; why: string }[];
  artifacts?: { label: string; ref: string }[];
}

/** The fold of a key's entries. `phase`, `reason` and `phaseAt` come together from one entry, so a reader never sees a
 *  phase without its reason. `unreadable` counts the stored entries the reader could not read, so a damaged row is
 *  never folded into "nothing there". */
export interface WorkState {
  goal: string | null;
  phase: WorkStatePhase | null;
  reason: string | null;
  phaseAt: number | null;
  tried: { what: string; why: string; at: number }[];
  artifacts: { label: string; ref: string; at: number }[];
  updatedAt: number | null;
  unreadable: number;
}

/** The GET's JSON for the console and for the session's own read. `run` carries no plan path (no run row has one); its
 *  `closed` says whether that run, the session's newest, has closed (review 5147 F4), so the console never says the session
 *  "now works" it. This server always sends it; an older one sent none, and the console then names it the latest run.
 *  `thread` keeps "no thread note" apart from "the notes could not be read". */
export interface WorkStateView {
  sessionId: string;
  run: { id: number; program: string; wave: number; closed?: boolean } | null;
  state: WorkState;
  thread: { kind: 'none' } | { kind: 'note'; next: string; waitsOn: string } | { kind: 'unmeasured' };
  printable: boolean;
}

/** The hook's form of the read: the part it asked for, then one of dark (the row is shadow), empty, carded (the session reads
 *  its card at every start and the card carries the state, review 5147 F3), or the text. The hook prints only the text. */
export const WORK_STATE_HOOK_PART = 'work-state';
/** Every printed line of the slot starts with this prefix; the hook prints a text only when it has it. */
export const WORK_STATE_PREFIX = 'ccrc-work-state: ';
export type WorkStateHookAnswer =
  | { ok: true; part: typeof WORK_STATE_HOOK_PART; dark: true }
  | { ok: true; part: typeof WORK_STATE_HOOK_PART; empty: true }
  | { ok: true; part: typeof WORK_STATE_HOOK_PART; carded: true }
  | { ok: true; part: typeof WORK_STATE_HOOK_PART; text: string };
/** The line a clipped slot ends with. The hook's own copy is checked equal to this by a test. */
export const WORK_STATE_CUT_LINE = "ccrc-work-state: cut to fit; the whole state is on the console's Work state card and in ccrc-api work-state show.";
