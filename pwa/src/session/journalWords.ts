// The journal's rendering vocabulary — the PWA word for each LifecycleAct
// and LifecycleOutcome, plus the one sanctioned door into `corroboration()`
// for a row that arrived over JSON. Same shape as lifecycleWords.ts's
// QUALIFIER and coordWords.ts's MARKER_WORD: each table is TOTAL over its
// union (a member added in shared/api.ts is a TS2739 here before it is a
// blank cell anywhere — `npm run build` runs tsc; journal-words.test.ts
// carries the runtime twin), and every door tolerates a token this build was
// never compiled to know.
//
// `LIFECYCLE_ACT_MAP` itself is module-private in shared/api.ts on purpose
// (its docstring: only the derived list and the guard are exported). These
// tables CONSUME that map through the type it derives — `Record<LifecycleAct,
// string>` is checked against the same union, so the two cannot drift without
// a compile error — and narrow raw strings only through `isLifecycleAct` /
// `isLifecycleOutcome`, never by indexing.
import type {
  Corroboration, LifecycleAct, LifecycleDec, LifecycleGap, LifecycleGapReason, LifecycleObs, LifecycleOutcome,
  MirroredLifecycleEvent,
} from '../../../shared/api';
import {
  LC_ACT_UNKNOWN, corroboration, isActorClass, isDecSurface, isLifecycleAct, isLifecycleGapReason,
  isLifecycleOutcome,
} from '../../../shared/api';
import { elapsedShort } from '@overlord/ui';
import { dayKey } from '../lib/clock';
import { humanBytes } from '../lib/format';

/** The operator's word for each act. `unknown`'s cell is the no-token
 *  fallback only — `actWord` below prefers the preserved `badact` — but the
 *  key must exist or the record stops being total, which is the guard. */
export const ACT_WORD: Record<LifecycleAct, string> = {
  create: 'created', claim: 'claimed', purge: 'registry row purged',
  supervise: 'supervised', unsupervise: 'unsupervised', destroy: 'destroyed',
  rename: 'branch renamed', hold: 'held', release: 'released',
  archive: 'archived', restore: 'restored', 'attic-drop': 'attic refs dropped',
  reap: 'reaped', reclaim: 'reclaimed', expire: 'expired', collect: 'temp root collected', rehome: 'home account moved', gc: 'garbage collected', spawn: 'respawned', route: 'routing written', start: 'started',
  ensure: 'ensured', swap: 'account swapped', enable: 'enabled',
  stop: 'stopped', forget: 'forgotten', hibernate: 'hibernated', 'shed-deps': 'dependencies removed', unarchive: 'archive stamp cleared',
  unknown: 'unmodelled act',
};

/** Each act as a plain verb, for the timeline's sentence when the act did not simply happen: "Refused to archive",
 *  "Set out to swap the account" (desktop polish wave 230). Total over the union, as ACT_WORD is. */
export const ACT_VERB: Record<LifecycleAct, string> = {
  create: 'create', claim: 'claim', purge: 'purge the row',
  supervise: 'supervise', unsupervise: 'unsupervise', destroy: 'destroy',
  rename: 'rename the branch', hold: 'hold', release: 'release',
  archive: 'archive', restore: 'restore', 'attic-drop': 'drop attic refs',
  reap: 'reap', reclaim: 'reclaim', expire: 'expire', collect: 'collect the temp root', rehome: 'move the home account', gc: 'collect garbage', spawn: 'respawn', route: 'write the routing', start: 'start',
  ensure: 'ensure', swap: 'swap the account', enable: 'enable',
  stop: 'stop', forget: 'forget', hibernate: 'hibernate', 'shed-deps': 'remove dependencies', unarchive: 'clear the archive stamp',
  unknown: 'run an unmodelled act',
};

export const OUTCOME_WORD: Record<LifecycleOutcome, string> = {
  intent: 'intent', done: 'done', refused: 'refused', failed: 'failed',
  unknown: 'unmodelled outcome',
};

/** How the sentence opens when the act did not simply happen. `done` has none: its sentence is the act's own past
 *  tense. The outcome is in these words as well as in the dot's tone, so no outcome is read out of colour alone. */
const OUTCOME_LEAD: Record<Exclude<LifecycleOutcome, 'done'>, string> = {
  intent: 'Set out to', refused: 'Refused to', failed: 'Failed to', unknown: 'Tried to',
};

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The outcome token the timeline draws its dot in: the outcome itself, and `unknown` for a token this build was never
 *  compiled to know, which wears the neutral tone. */
export function outcomeTone(outcome: string): LifecycleOutcome {
  return isLifecycleOutcome(outcome) ? outcome : 'unknown';
}

/** The ONE plain sentence the timeline says for an event (the session overview card design, section 2.8): the act and
 *  its outcome, and nothing about who, because nothing computes a single "who" (R3). An unmodelled act keeps its
 *  preserved token here too. */
export function eventSentence(act: string, badact: string | null, outcome: string): string {
  const tone = outcomeTone(outcome);
  if (!isLifecycleAct(act) || act === LC_ACT_UNKNOWN) {
    const word = actWord(act, badact);
    return tone === 'done' ? capital(word) : `${capital(OUTCOME_WORD[tone])} — ${word}`;
  }
  return tone === 'done' ? capital(ACT_WORD[act]) : `${OUTCOME_LEAD[tone]} ${ACT_VERB[act]}`;
}

/** "2h ago", the timeline's short time; "just now" under a minute, and a dash for a line with no readable time. */
export function agoWord(at: number | null, now: number): string {
  if (at === null) return '—';
  const ago = elapsedShort(now - at);
  return ago === null ? 'just now' : `${ago} ago`;
}

/** '14:05 · 12 Aug 2026' — the exact stamp: on hover and to a screen reader beside the short one at rest, and in plain
 *  view in an opened event or gap, for a reader with no hover. `null` = the line carried no readable time (never 0,
 *  which is a date, not an absence). */
export function exactWhen(at: number | null): string {
  if (at === null) return 'no time recorded';
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${d.getFullYear()}`;
}

/** The heading over a day of the timeline: Today, Yesterday, else the weekday and date, with the year only when it is
 *  not this one. */
export function dayWord(at: number | null, now: number): string {
  if (at === null) return 'No time recorded';
  const key = dayKey(at);
  if (key === dayKey(now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === dayKey(yesterday.getTime())) return 'Yesterday';
  const d = new Date(at);
  const date = `${d.toLocaleString('en', { weekday: 'short' })} ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
  return d.getFullYear() === new Date(now).getFullYear() ? date : `${date} ${d.getFullYear()}`;
}

/** Why the mirror could not read bytes it knew existed (D6), said as a sentence in an opened gap. */
export const GAP_REASON_WORD: Record<LifecycleGapReason, string> = {
  'rotated-away': 'The journal rotated away before it was read.',
  shrank: 'The journal shrank, so part of it was lost.',
  unknown: 'The journal could not be placed in order.',
};

/** A gap's one line: it is a gap, whose record it is in, and its span when the journal measured one, in the fleet's one
 *  size spelling (`lostFrom`/`lostTo` are byte offsets, `null` together when the range could not be bounded). The
 *  journal's gaps are the box's, not one session's: the read filters events by session but answers every gap, which
 *  carries no session. So the line says the box's record, never this session's. A gap is never silence (D6). */
export function gapLine(gap: LifecycleGap): string {
  const span = gap.lostFrom !== null && gap.lostTo !== null ? `${humanBytes(Math.max(0, gap.lostTo - gap.lostFrom))} lost` : 'size unknown';
  return `Gap in the box's record · ${span}`;
}

/** An opened gap's reason sentence; a reason token this build does not know reads as the unknown one. */
export function gapReasonWord(reason: string): string {
  return GAP_REASON_WORD[isLifecycleGapReason(reason) ? reason : 'unknown'];
}

/** What was observed, said whole: the classification and the pane. Never merged with the declaration (R3). */
export function observedWords(obs: LifecycleObs | null): string {
  if (obs === null) return 'nothing';
  return `${obs.cg ?? 'unclassified'}${obs.pane !== null ? ` · ${obs.pane}` : ''}`;
}

/** What was declared, said whole. Declared values render VERBATIM — attribution, not authentication, the same rule
 *  lifecycleWords applies to the stop stamp's surface. */
export function declaredWords(dec: LifecycleDec | null): string {
  if (dec === null) return 'nothing';
  return `${dec.surface}${dec.actor !== null ? ` · ${dec.actor}` : ''}${dec.reason !== null ? ` — ${dec.reason}` : ''}`;
}

/** The sheet's own words. */
export const HISTORY_WORDS = {
  eyebrow: 'history',
  title: 'What happened here',
  observed: 'Observed',
  declared: 'Declared',
  reading: 'Reading the journal…',
  unread: "Couldn't read the journal",
  badShape: 'the box answered in a shape this build cannot read',
  empty: "No journal rows for this session — nothing recorded yet, or this box's ccd predates the lifecycle journal.",
} as const;

export const CORROBORATION_WORD: Record<Corroboration, string> = {
  agrees: 'agrees', disagrees: 'disagrees',
  'not-comparable': 'not comparable', unmeasured: 'unmeasured',
};

/** The act's word, with the degrade rendered honestly: an `unknown` act
 *  keeps its preserved token (`badact`), and a token a NEWER server sends
 *  that this build's union has never heard of takes the same path — "a byte
 *  we saw and could not model is a different fact from a byte that was never
 *  there" (D6). */
export function actWord(act: string, badact: string | null): string {
  if (isLifecycleAct(act) && act !== LC_ACT_UNKNOWN) return ACT_WORD[act];
  const token = badact ?? (isLifecycleAct(act) ? null : act);
  return token === null || token === ''
    ? ACT_WORD[LC_ACT_UNKNOWN]
    : `unmodelled act: ${token}`;
}

export function outcomeWord(outcome: string): string {
  return isLifecycleOutcome(outcome) ? OUTCOME_WORD[outcome] : OUTCOME_WORD.unknown;
}

/** The one door into `corroboration()` for a row off the wire. The response
 *  is `getJson`-cast, not revived, so both fields reach this as raw strings
 *  wearing their types — `corroboration()`'s own contract is that arguments
 *  are NARROWED through `isActorClass`/`isDecSurface`, never cast, and a
 *  value that passes neither guard is a value this build cannot model, which
 *  degrades to the unmeasured rung rather than being reported as a lie. */
export function eventCorroboration(
  ev: Pick<MirroredLifecycleEvent, 'obs' | 'dec'>,
): Corroboration {
  const cgRaw: unknown = ev.obs?.cg ?? null;
  const surfaceRaw: unknown = ev.dec?.surface ?? 'none';
  return corroboration(
    isActorClass(cgRaw) ? cgRaw : null,
    isDecSurface(surfaceRaw) ? surfaceRaw : 'none',
  );
}
