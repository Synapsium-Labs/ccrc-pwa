/**
 * The work state's verdict, fold and render (collaboration section 3; plan
 * `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, Task 3).
 *
 * Ring L1, context C3 (continuity): pure decisions, no `fs`, no fastify, no database. The door measures (attribution,
 * incarnation, binding, the stored entries) and asks `workStateVerdict`; the GET asks `workStatePrintable` and
 * `renderWorkState`; the hook decides nothing about the text.
 */
import {
  WORK_STATE_ARTIFACTS_KEEP, WORK_STATE_ARTIFACTS_PER_CALL, WORK_STATE_ARTIFACT_LABEL_MAX, WORK_STATE_ARTIFACT_REF_MAX,
  WORK_STATE_CUT_LINE, WORK_STATE_GOAL_MAX, WORK_STATE_PREFIX, WORK_STATE_REASON_MAX, WORK_STATE_TRIED_KEEP,
  WORK_STATE_TRIED_PER_CALL, WORK_STATE_TRIED_WHAT_MAX, WORK_STATE_TRIED_WHY_MAX, isWorkStatePhase,
  type WorkState, type WorkStatePhase, type WorkStateView,
} from '../../../shared/work-state.js';
import type { WorkStateRefusal } from '../../../shared/refusal.js';
import { utf8Bytes } from '../../../shared/utf8.js';
import { capUtf8 } from '../coord/redact.js';
import { UNTRUSTED_PREFACE, untrustedBlock } from '../coord/untrusted.js';

/** What one stored entry holds. Each entry sets only its own fields; `phase` is the stored word, which a newer build
 *  may have written and this one cannot read (it then does not read, and counts as unreadable). */
export interface WorkStateEntry {
  at: number;
  goal: string | null;
  phase: string | null;
  reason: string | null;
  tried: { what: string; why: string }[] | null;
  artifacts: { label: string; ref: string }[] | null;
}

/** The session's run as the verdict and the printable decision see it. */
export type WorkStateRun = { kind: 'open'; id: number } | { kind: 'closed' } | { kind: 'none' };

/** The facts of the run, printed outside the fence (the server's own words). */
export type WorkStateFacts = { program: string; wave: number } | null;

/**
 * The fold of a key's entries, in the order given: the store's id order, oldest first (`workStateEntriesOf`). It never
 * sorts by `at`, the wall clock, so after a backward clock step the fold and `phaseOf` still agree on the newest entry
 * (fix round 1, F5). `phase`, `reason` and `phaseAt` come together from the newest entry whose phase reads (F12).
 * `unreadable` is the larger of the store's count and the entries whose stored phase does not read here, so a damaged row
 * is never folded into "nothing there" and never counted twice.
 */
export function workStateOf(entries: readonly WorkStateEntry[], unreadable: number): WorkState {
  let goal: string | null = null;
  let phase: WorkStatePhase | null = null;
  let reason: string | null = null;
  let phaseAt: number | null = null;
  let tried: { what: string; why: string; at: number }[] = [];
  const artifacts = new Map<string, { label: string; ref: string; at: number }>();
  let updatedAt: number | null = null;
  let unread = 0;
  for (const e of entries) {
    if (e.goal !== null) goal = e.goal;
    if (e.phase !== null) {
      if (isWorkStatePhase(e.phase)) {
        phase = e.phase;
        reason = e.reason;
        phaseAt = e.at;
      } else unread += 1;
    }
    if (e.tried) tried = tried.concat(e.tried.map((t) => ({ what: t.what, why: t.why, at: e.at }))).slice(-WORK_STATE_TRIED_KEEP);
    if (e.artifacts) {
      for (const a of e.artifacts) {
        artifacts.delete(a.label); // re-insert so the newest write is the newest in order
        artifacts.set(a.label, { label: a.label, ref: a.ref, at: e.at });
      }
    }
    updatedAt = e.at;
  }
  return {
    goal, phase, reason, phaseAt, tried,
    artifacts: [...artifacts.values()].slice(-WORK_STATE_ARTIFACTS_KEEP),
    updatedAt, unreadable: Math.max(unreadable, unread),
  };
}

export type WorkStateVerdictRefusal = WorkStateRefusal | 'bad-request' | 'too-large' | 'run-closed';
export type WorkStateVerdict =
  | { ok: true; entry: Omit<WorkStateEntry, 'at'> }
  | { ok: false; refusal: WorkStateVerdictRefusal; detail: string };

/** The shared UTF-8 counter (`shared/utf8.ts`) and the shared cut (`coord/redact.ts`'s `capUtf8`): no private copy here (F12). */
const bytes = utf8Bytes;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const bad = (detail: string): WorkStateVerdict => ({ ok: false, refusal: 'bad-request', detail });
const large = (field: string, limit: string): WorkStateVerdict => ({ ok: false, refusal: 'too-large', detail: `${field} is over its limit of ${limit}` });

/** A write's refusals, in order: bad-request, bad-phase, too-large, phase-needs-reason, run-closed. */
export function workStateVerdict(write: unknown, current: Pick<WorkState, 'phase'>, run: WorkStateRun): WorkStateVerdict {
  if (!isObj(write)) return bad('the body is not an object');
  const { goal, phase, reason, tried, artifacts } = write;
  if (goal === undefined && phase === undefined && reason === undefined && tried === undefined && artifacts === undefined) return bad('the body sets no field');
  if (goal !== undefined && !isText(goal)) return bad('goal is not a non-blank string');
  if (phase !== undefined && typeof phase !== 'string') return bad('phase is not a string');
  if (reason !== undefined && typeof reason !== 'string') return bad('reason is not a string');
  if (reason !== undefined && phase === undefined) return bad('a reason belongs to a phase move: send the phase with it');
  if (tried !== undefined) {
    if (!Array.isArray(tried) || tried.length === 0) return bad('tried is not a non-empty list');
    for (const t of tried) if (!isObj(t) || !isText(t.what) || !isText(t.why)) return bad('a tried item needs a non-blank what and why');
  }
  if (artifacts !== undefined) {
    if (!Array.isArray(artifacts) || artifacts.length === 0) return bad('artifacts is not a non-empty list');
    for (const a of artifacts) if (!isObj(a) || !isText(a.label) || !isText(a.ref)) return bad('an artifact needs a non-blank label and ref');
  }
  if (phase !== undefined && !isWorkStatePhase(phase)) return { ok: false, refusal: 'bad-phase', detail: 'phase is not one of the phase list' };
  if (goal !== undefined && bytes(goal as string) > WORK_STATE_GOAL_MAX) return large('goal', `${WORK_STATE_GOAL_MAX} bytes`);
  if (reason !== undefined && bytes(reason as string) > WORK_STATE_REASON_MAX) return large('reason', `${WORK_STATE_REASON_MAX} bytes`);
  if (tried !== undefined) {
    const list = tried as { what: string; why: string }[];
    if (list.length > WORK_STATE_TRIED_PER_CALL) return large('tried', `${WORK_STATE_TRIED_PER_CALL} items per call`);
    for (const t of list) {
      if (bytes(t.what) > WORK_STATE_TRIED_WHAT_MAX) return large('tried.what', `${WORK_STATE_TRIED_WHAT_MAX} bytes`);
      if (bytes(t.why) > WORK_STATE_TRIED_WHY_MAX) return large('tried.why', `${WORK_STATE_TRIED_WHY_MAX} bytes`);
    }
  }
  if (artifacts !== undefined) {
    const list = artifacts as { label: string; ref: string }[];
    if (list.length > WORK_STATE_ARTIFACTS_PER_CALL) return large('artifacts', `${WORK_STATE_ARTIFACTS_PER_CALL} items per call`);
    for (const a of list) {
      if (bytes(a.label) > WORK_STATE_ARTIFACT_LABEL_MAX) return large('artifacts.label', `${WORK_STATE_ARTIFACT_LABEL_MAX} bytes`);
      if (bytes(a.ref) > WORK_STATE_ARTIFACT_REF_MAX) return large('artifacts.ref', `${WORK_STATE_ARTIFACT_REF_MAX} bytes`);
    }
  }
  const reasonText = typeof reason === 'string' && reason.trim().length > 0 ? reason : null;
  if (phase !== undefined && phase !== current.phase && reasonText === null) {
    return { ok: false, refusal: 'phase-needs-reason', detail: 'a phase change comes with a non-blank reason' };
  }
  if (run.kind === 'closed') return { ok: false, refusal: 'run-closed', detail: "the session's run is closed" };
  // The current phase sent again with no reason stores no phase: the fold takes phase, reason and phase time together from
  // one entry, so storing it would wipe the reason the phase was set with (fix round 1, F6). With a reason it is a new pair.
  const storedPhase = phase !== undefined && (phase !== current.phase || reasonText !== null) ? (phase as string) : null;
  return {
    ok: true,
    entry: {
      goal: (goal as string | undefined) ?? null,
      phase: storedPhase,
      reason: storedPhase !== null ? reasonText : null,
      tried: (tried as { what: string; why: string }[] | undefined)?.map((t) => ({ what: t.what, why: t.why })) ?? null,
      artifacts: (artifacts as { label: string; ref: string }[] | undefined)?.map((a) => ({ label: a.label, ref: a.ref })) ?? null,
    },
  };
}

/** False when the phase is `done`, the run is closed, or no field was ever set. */
export function workStatePrintable(state: WorkState, run: WorkStateRun): boolean {
  if (state.phase === 'done') return false;
  if (run.kind === 'closed') return false;
  return !(state.goal === null && state.phase === null && state.tried.length === 0 && state.artifacts.length === 0);
}

/** Whether the hook's slot leaves a printable state to the card (review 5147 F3). The Overlord, designated live or with its
 *  start pending on this session, reads its card at every start (its skill's clause 16), and the card draws the state while
 *  the row is Live, so the slot would be its second copy while `anchor-slot` is shadow. A designation that could not be read
 *  prints: the slot errs toward one copy too many, never none. */
export function workStateHookCarded(designation: 'none' | 'pending' | 'live' | 'unmeasured'): boolean {
  return designation === 'pending' || designation === 'live';
}

function bodyOf(state: WorkState, thread: WorkStateView['thread']): string {
  const lines: string[] = [];
  if (state.goal !== null) lines.push(`goal: ${state.goal}`);
  if (state.phase !== null) lines.push(`phase: ${state.phase}${state.reason ? ` - ${state.reason}` : ''}`);
  if (state.tried.length > 0) {
    lines.push('tried and rejected:');
    for (const t of state.tried) lines.push(`- ${t.what} (${t.why})`);
  }
  if (state.artifacts.length > 0) {
    lines.push('artifacts:');
    for (const a of state.artifacts) lines.push(`- ${a.label}: ${a.ref}`);
  }
  if (thread.kind === 'note') {
    lines.push(`next step: ${thread.next}`);
    lines.push(`waits on: ${thread.waitsOn}`);
  } else if (thread.kind === 'unmeasured') lines.push('next step: not measured');
  return lines.join('\n');
}

/**
 * The hook's text: the prefix and the run's own facts outside the fence, then one untrusted block holding everything a
 * session wrote. The whole text never passes `maxBytes` UTF-8 bytes (F14): when the body does not fit it is cut and a
 * cut line follows, the cap being what is left after the head, the preface, the cut line and BOTH fences, each as long
 * as the longest backtick run of the cut text plus one, measured again until the whole fits.
 */
export function renderWorkState(state: WorkState, facts: WorkStateFacts, thread: WorkStateView['thread'], maxBytes: number): string {
  const head = facts ? `${WORK_STATE_PREFIX}programme ${facts.program}, wave ${facts.wave}.` : `${WORK_STATE_PREFIX}this session's own work state.`;
  const body = bodyOf(state, thread);
  const whole = `${head}\n${untrustedBlock(body, bytes(body), 'on the row', UNTRUSTED_PREFACE)}`;
  if (bytes(whole) <= maxBytes) return whole;
  const make = (shown: string): string => `${head}\n${untrustedBlock(shown, bytes(shown), 'on the row', UNTRUSTED_PREFACE)}\n${WORK_STATE_CUT_LINE}`;
  let cap = bytes(body);
  for (;;) {
    const shown = capUtf8(body, cap);
    const out = make(shown);
    const over = bytes(out) - maxBytes;
    if (over <= 0) return out;
    if (shown === '') return capUtf8(`${head}\n${WORK_STATE_CUT_LINE}`, maxBytes);
    cap = bytes(shown) - over; // measure again on exactly what is emitted
  }
}
