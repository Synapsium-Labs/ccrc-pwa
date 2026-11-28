// The act read's views and the Overlord's half of "Calls made for you" (Overlord spec §6, §10.1, §10.2; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-reads.md` AR5, AR6, AR11, Task A3). Ring L1, context C5: pure deciders
// over an act row the store read (`overlordActsStore.ts`, L3). Nothing here reads or writes; the doors only map these answers.
//
//   actReadArm           which arm of `GET /api/acts` a request gets, from its credential (AR6)
//   actReadProjection    the coordinator's arm: exactly five fields, none that can carry words (AR5)
//   actViewOf            the console's arm: its view of the row, the Overlord's words masked
//   actIsCallForOperator an Overlord answer the operator has yet to see (AR11)
//   actCallClearedAt     when such an answer left the operator's group (AR2, AR11)
//   overlordCallViewOf   an answer as "Calls made for you" lists it (AR10)
//
// NO OPERATOR WORDS. The acts table holds none; `overturnNote` is the operator's correction to a coordinator and rides the
// console's arm only, masked. Every text on the console's arm passes `redactCommand`, as `coordCalls.ts#callViewOf` does.
import { OVERLORD_ACT_KINDS } from '../../../shared/overlord.js';
import { ACT_SETTLED_STATES, type ActCheckView, type ActReadRow, type ActTargetRef, type ActView, type OverlordCallView } from '../../../shared/overlordActs.js';
import { CALL_SEEN_WINDOW_MS } from './coordCalls.js';
import { redactCommand } from './redact.js';

/** One act row as the store reads it back (`overlordActsStore.ts#actRowsOf`). Stored words are carried as they are. */
export interface ActRow {
  readonly id: number; readonly at: number; readonly kind: string; readonly effect: string | null;
  readonly class: string | null; readonly effectiveClass: string | null; readonly evidenceClass: string | null;
  readonly requestId: number | null; readonly targets: readonly ActTargetRef[]; readonly programme: string | null;
  readonly widenedProgramme: string | null; readonly naturalKind: string; readonly naturalId: number;
  readonly naturalRevision: number; readonly summary: string; readonly why: string; readonly reason: string | null;
  readonly authority: string; readonly reversibility: string; readonly state: string; readonly term: number;
  readonly outcome: string | null; readonly outcomeAt: number | null; readonly overturnedAt: number | null;
  readonly overturnNote: string | null; readonly seenAt: number | null; readonly dependsSince: number | null;
  readonly actorKind: string; readonly actorSubject: string; readonly identityStrength: string;
  readonly chosen: string | null; readonly checks: readonly unknown[];
}

// ------------------------------------------------------------------------------------------------------------------ the arms

/** What the request carried (AR6): the box token's verdict (`token.ts#checkMailToken`, `legacy` when no header came), whether
 *  sign-in is armed, and whether the session check passed. */
export interface ActReadCredential {
  readonly token: 'ok' | 'legacy' | 'bad' | 'unconfigured';
  readonly authEnabled: boolean;
  readonly session: boolean;
}
/** The credential chooses the arm (AR6, slug `act-read-arm-by-credential`): a valid box token is the coordinator's five fields
 *  whether sign-in is armed or dark, a token that does not match is `unauthenticated`, and with no token the console's arm
 *  needs the session check, which a dark box passes (`flag-off`). A server given no box token (`unconfigured`) can match none,
 *  so the session decides there as with no header. */
export function actReadArm(c: ActReadCredential): 'coordinator' | 'console' | 'unauthenticated' {
  if (c.token === 'ok') return 'coordinator';
  if (c.token === 'bad') return 'unauthenticated';
  return !c.authEnabled || c.session ? 'console' : 'unauthenticated';
}

/** The coordinator's arm (AR5): kind, target, authority, state and term, and nothing else. */
export function actReadProjection(a: ActRow): ActReadRow {
  return { kind: a.kind, target: { kind: a.naturalKind, id: a.naturalId, revision: a.naturalRevision }, authority: a.authority,
    state: a.state, term: a.term };
}

const mask = (t: string): string => redactCommand(t);
const maskOrNull = (t: string | null): string | null => (t === null ? null : mask(t));
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A decision-model answer cut to its question, band and outcome (Table 2): an entry without a row id and an outcome word is
 *  left out, never invented. */
function checkViewOf(c: unknown): ActCheckView | null {
  if (!isRecord(c) || typeof c.row !== 'string' || typeof c.outcome !== 'string') return null;
  return { row: c.row, band: typeof c.band === 'string' ? c.band : null, outcome: c.outcome };
}

/** The console's arm (Table 2): its view of the row, `summary`, `why`, `reason`, `chosen` and `overturnNote` masked. It is
 *  narrower than the row by design (slug `console-arm-narrower-than-the-row`): it leaves out, among others, `dissent`,
 *  `options`, `recommended`, `citedIds`, `probability`, `model`, `lane`, the staged and performer columns and the op columns;
 *  any can be added later, in the safe direction. `overturn` is null until PR B's `overturnableNow` ships. */
export function actViewOf(a: ActRow): ActView {
  return {
    id: a.id, at: a.at, kind: a.kind, effect: a.effect, class: a.class, effectiveClass: a.effectiveClass,
    evidenceClass: a.evidenceClass, requestId: a.requestId, targets: a.targets, programme: a.programme,
    widenedProgramme: a.widenedProgramme, summary: mask(a.summary), why: mask(a.why), reason: maskOrNull(a.reason),
    authority: a.authority, reversibility: a.reversibility, state: a.state, term: a.term, outcome: a.outcome,
    outcomeAt: a.outcomeAt, overturnedAt: a.overturnedAt, overturnNote: maskOrNull(a.overturnNote), seenAt: a.seenAt,
    dependsSince: a.dependsSince, actor: { kind: a.actorKind, subject: a.actorSubject }, identityStrength: a.identityStrength,
    chosen: maskOrNull(a.chosen), checks: a.checks.map(checkViewOf).filter((c): c is ActCheckView => c !== null), overturn: null,
  };
}

// ------------------------------------------------------------------------------------------------------- calls made for you

/** The catalogue's answer kinds (`answer: true`), derived, so the store's read of the answers and this decider ask one list. */
export const ANSWER_ACT_KINDS: readonly string[] = Object.entries(OVERLORD_ACT_KINDS).filter(([, row]) => row.answer).map(([k]) => k);
const isAnswerKind = (kind: string): boolean => ANSWER_ACT_KINDS.includes(kind);
const isSettled = (state: string): boolean => (ACT_SETTLED_STATES as readonly string[]).includes(state);
/** An answer the operator's group can hold at all (§10.2): an answer kind, `big` or resting on no evidence, settled. */
const isListedAnswer = (a: ActRow): boolean =>
  isAnswerKind(a.kind) && (a.class === 'big' || a.evidenceClass === 'none') && isSettled(a.state);

/** An Overlord answer the operator has yet to see (AR11): listed, with no Seen and no outcome, inside D-8126's window. */
export const actIsCallForOperator = (a: ActRow, now: number): boolean =>
  isListedAnswer(a) && a.seenAt === null && a.outcome === null && a.at > now - CALL_SEEN_WINDOW_MS;

/** When a listed answer left the operator's group (AR2): the earliest of its Seen, its outcome and the window's end, or null
 *  while it is in the group, and for an act that was never in it. Mirrors `coordCalls.ts#callClearedAt`. */
export function actCallClearedAt(a: ActRow, now: number): number | null {
  if (!isListedAnswer(a)) return null;
  const agedAt = a.at + CALL_SEEN_WINDOW_MS;
  const times = [a.seenAt, a.outcomeAt, agedAt <= now ? agedAt : null].filter((t): t is number => t !== null);
  return times.length === 0 ? null : Math.min(...times);
}

/** An answer as "Calls made for you" lists it (AR10), every text masked; `clearedAt` on the cleared list only. */
export function overlordCallViewOf(a: ActRow, clearedAt: number | null = null): OverlordCallView {
  return {
    id: a.id, at: a.at, kind: a.kind, class: a.class, evidenceClass: a.evidenceClass, summary: mask(a.summary), why: mask(a.why),
    chosen: maskOrNull(a.chosen), state: a.state, seenAt: a.seenAt, outcome: a.outcome, outcomeAt: a.outcomeAt, targets: a.targets,
    ...(clearedAt === null ? {} : { clearedAt }),
  };
}
