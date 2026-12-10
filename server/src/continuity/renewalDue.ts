// L1, context C3 (Session Conversation): `renewalDue`, the one decider of when a long-lived role's generation is due a
// renewal, and of which class (Overlord spec §3.3.11, H13, Table 3.3.11b; C49: total over the roles). Pure: every
// reading arrives as an argument, and time arrives as numbers.
//
// Monotonic by construction (§11.7): a row whose input is unmeasured does not fire and is named in `blind`, so an
// unmeasured, stale or missing reading never makes a renewal due, and never moves the answer to an earlier row.
import type { FleetRole } from '../../../shared/fleetRoles.js';
import {
  COMPACTIONS_SOFT, HARD_CAP_TOKENS, IDLE_FLOOR_FRACTION, IDLE_SOFT_MS, RESUMED_LONG_FRACTION,
  SOFT_CEILING_FRACTION, TURNS_SOFT, WAVE_BOUNDARY_FLOOR_FRACTION, type RenewalTrigger, type TriggerClass,
} from '../../../shared/continuity.js';
import { GENERATION_HEADROOM_ROWS, type GenerationHeadroom, type GenerationHeadroomRow } from '../../../shared/sessionGeneration.js';

/** A reading: measured with its value, or unmeasured with the reason (a stale sample is unmeasured, never "below"). */
export type Reading<T> = { readonly kind: 'measured'; readonly value: T } | { readonly kind: 'unmeasured'; readonly why: string };

export interface RenewalInputs {
  readonly role: FleetRole;
  /** The statusline sidecar's token count and window size. */
  readonly contextTokens: Reading<number>; readonly windowTokens: Reading<number>;
  /** Overlord: the fitted ceiling from probes at depth; the caller passes the hard cap until probes fit one. */
  readonly fittedCeilingTokens: Reading<number>;
  /** Overlord: operator messages and answered holds this generation (W1's rows). */
  readonly turns: Reading<number>;
  /** This generation's compactions (`compactionsSince`). */
  readonly compactions: Reading<number>;
  /** How long the session has been idle (the turn marker). */
  readonly idleMs: Reading<number>;
  /** Overlord: the daily backstop's hour has come. */
  readonly backstopDue: Reading<boolean>;
  /** The roll's own "behind" test. */
  readonly installBehind: Reading<boolean>;
  readonly probeFailedUnfixed: Reading<boolean>;
  /** Overlord: the model-switch journal (W1). */
  readonly modelDrift: Reading<boolean>;
  /** The start report: this generation's start resumed a conversation. Its own reading (wave 357, fix A), measured whenever
   *  the start report was read, apart from the model class: a first generation has no predecessor's model, and that must not
   *  blind `resumed-long` or the gauge. */
  readonly startResumed: Reading<boolean>;
  /** The start resumed on another model class than the previous generation's: measured false when it did not resume, and
   *  unmeasured when either model is unknown, which blinds `resumed-other-class` alone. */
  readonly startOtherClass: Reading<boolean>;
  /** Overlord: the start resumed the conversation in another organization (the relation of the generation's account to the
   *  previous generation's, `orgRelation`). Apart from `startResumed`, as `startOtherClass` is, so an unknown organization blinds only its own row
   *  (slug `other-org-reading-apart`); unknown is unmeasured, never "same" (`unknown-org-is-no-preference`). */
  readonly startOtherOrg: Reading<boolean>;
  readonly entryRetired: Reading<boolean>;
  readonly termRaised: Reading<boolean>;
  readonly accountOutsideSet: Reading<boolean>;
  readonly classUnservable: Reading<boolean>;
  /** Overlord: the account's load is past the harder line, the session is idle, and another account can take it. */
  readonly accountLoadMove: Reading<boolean>;
  /** The PreCompact arm refused a proactive compaction. */
  readonly compactionRefused: Reading<boolean>;
  readonly classChanged: Reading<boolean>;
  readonly evaluationDue: Reading<boolean>;
  readonly notLocal: Reading<boolean>;
  /** Coordinator: wave N+1's run is open and wave N's is closed. */
  readonly waveBoundary: Reading<boolean>;
  /** The operator's Renew now. */
  readonly renewNow: boolean;
}

export type RenewalDue =
  | { readonly due: false; readonly blind: readonly RenewalTrigger[] }
  | { readonly due: true; readonly cls: TriggerClass; readonly why: RenewalTrigger; readonly blind: readonly RenewalTrigger[] };

/** Table 3.3.11b's class column, and the operator's Renew now, which is hard. */
export const TRIGGER_CLASS: Readonly<Record<RenewalTrigger, TriggerClass>> = {
  'hard-cap': 'hard', 'soft-ceiling': 'soft', turns: 'soft', 'two-compactions': 'soft', idle: 'soft',
  'daily-backstop': 'soft', 'new-install': 'soft', 'probe-failed': 'soft', 'model-drift': 'hard',
  'resumed-other-class': 'hard', 'resumed-other-org': 'hard', 'entry-retired': 'hard', 'term-raised': 'hard',
  'account-outside-set': 'hard', 'class-unservable': 'hard', 'account-load': 'hard', 'compaction-refused': 'soft',
  'class-changed': 'soft', 'evaluation-due': 'soft', 'not-local': 'hard', 'resumed-long': 'hard', 'wave-boundary': 'soft',
  operator: 'hard',
};

/** Table 3.3.11b, per role, the operator's Renew now first, then the hard rows, then the soft rows, each in the
 *  table's order. A role that is not long-lived has no row: its wave is its renewal. Total over `FleetRole` (C49). */
export const RENEWAL_ROWS: Readonly<Record<FleetRole, readonly RenewalTrigger[]>> = {
  overlord: ['operator', 'hard-cap', 'model-drift', 'resumed-other-class', 'resumed-other-org', 'entry-retired',
    'term-raised', 'account-outside-set', 'class-unservable', 'account-load', 'not-local', 'resumed-long',
    'soft-ceiling', 'turns', 'two-compactions', 'idle', 'daily-backstop', 'new-install', 'probe-failed',
    'compaction-refused', 'class-changed', 'evaluation-due'],
  auditor: [],
  replay: [],
  researcher: [],
  worker: [],
  reviewer: [],
  coordinator: ['operator', 'hard-cap', 'not-local', 'resumed-long',
    'two-compactions', 'new-install', 'probe-failed', 'compaction-refused', 'wave-boundary'],
  plain: [],
};

/** The hard cap: 250k tokens or half the window, whichever is lower (Table 3.3.11b). */
export function hardCapTokens(windowTokens: number): number {
  return Math.min(HARD_CAP_TOKENS, windowTokens / 2);
}

/** A row's verdict: fires, does not fire, or cannot tell because an input it needs is unmeasured. */
type Verdict = boolean | 'blind';

/** Kleene's and: false if any part is false, true if every part is true, else blind. A measured false decides the row
 *  whatever the unmeasured parts would say, so it is not blind. */
function all(...parts: Verdict[]): Verdict {
  if (parts.includes(false)) return false;
  return parts.every((p) => p === true) ? true : 'blind';
}

/** THE ONE READER of a measured count, size or duration for the renewal deciders: its value when it is measured,
 *  finite and not negative; null otherwise, so a value that is not one reads as unmeasured. */
export const measuredCount = (r: { readonly kind: string; readonly value?: unknown }): number | null =>
  r.kind === 'measured' && typeof r.value === 'number' && Number.isFinite(r.value) && r.value >= 0 ? r.value : null;
const num = measuredCount;

const flag = (r: Reading<boolean>): Verdict => (r.kind === 'measured' ? r.value === true : 'blind');

/** The hard cap for this reading of the window, or null when the window is unmeasured or not a positive size. */
function capOf(i: Pick<RenewalInputs, 'windowTokens'>): number | null {
  const w = num(i.windowTokens);
  return w === null || w <= 0 ? null : hardCapTokens(w);
}

/** Context strictly above `fraction` of the hard cap (or at or above the whole cap when `atCap`). With the window
 *  unmeasured the cap is still at most `HARD_CAP_TOKENS`, so a context past that bound is decided; below it, blind. */
function contextPast(i: RenewalInputs, fraction: number, atCap: boolean): Verdict {
  const c = num(i.contextTokens);
  if (c === null) return 'blind';
  const past = (cap: number): boolean => (atCap ? c >= cap * fraction : c > cap * fraction);
  const cap = capOf(i);
  if (cap !== null) return past(cap);
  return past(HARD_CAP_TOKENS) ? true : 'blind';
}

const ge = (r: Reading<number>, t: number): Verdict => { const v = num(r); return v === null ? 'blind' : v >= t; };
const gt = (r: Reading<number>, t: number): Verdict => { const v = num(r); return v === null ? 'blind' : v > t; };

/** One predicate per trigger, so a trigger without one is a compile error. */
const PREDICATES: Readonly<Record<RenewalTrigger, (i: RenewalInputs) => Verdict>> = {
  operator: (i) => i.renewNow,
  'hard-cap': (i) => contextPast(i, 1, true),
  'soft-ceiling': (i) => {
    const c = num(i.contextTokens);
    const f = num(i.fittedCeilingTokens);
    return c === null || f === null ? 'blind' : c > f * SOFT_CEILING_FRACTION;
  },
  turns: (i) => gt(i.turns, TURNS_SOFT),
  'two-compactions': (i) => ge(i.compactions, COMPACTIONS_SOFT),
  idle: (i) => all(ge(i.idleMs, IDLE_SOFT_MS), contextPast(i, IDLE_FLOOR_FRACTION, false)),
  'daily-backstop': (i) => flag(i.backstopDue),
  'new-install': (i) => flag(i.installBehind),
  'probe-failed': (i) => flag(i.probeFailedUnfixed),
  'model-drift': (i) => flag(i.modelDrift),
  'resumed-other-class': (i) => all(flag(i.startResumed), flag(i.startOtherClass)),
  'resumed-other-org': (i) => flag(i.startOtherOrg),
  'entry-retired': (i) => flag(i.entryRetired),
  'term-raised': (i) => flag(i.termRaised),
  'account-outside-set': (i) => flag(i.accountOutsideSet),
  'class-unservable': (i) => flag(i.classUnservable),
  'account-load': (i) => flag(i.accountLoadMove),
  'compaction-refused': (i) => flag(i.compactionRefused),
  'class-changed': (i) => flag(i.classChanged),
  'evaluation-due': (i) => flag(i.evaluationDue),
  'not-local': (i) => flag(i.notLocal),
  'resumed-long': (i) => all(flag(i.startResumed), contextPast(i, RESUMED_LONG_FRACTION, false)),
  'wave-boundary': (i) => all(flag(i.waveBoundary), contextPast(i, WAVE_BOUNDARY_FLOOR_FRACTION, false)),
};

/** One row's verdict alone, whatever the role takes (wave 357, fix A's report: how many generations stand past `resumed-long`'s
 *  threshold); `renewalDue` decides the due, this reports. */
export function renewalRowVerdict(i: RenewalInputs, t: RenewalTrigger): boolean | 'blind' {
  return PREDICATES[t](i);
}

/** The first firing row of `RENEWAL_ROWS[role]`, hard rows before soft ones; `blind` names every row of the role that
 *  could not be decided because an input it needs was unmeasured (such a row never fires). */
export function renewalDue(i: RenewalInputs): RenewalDue {
  const blind: RenewalTrigger[] = [];
  let why: RenewalTrigger | null = null;
  for (const t of RENEWAL_ROWS[i.role]) {
    const v = PREDICATES[t](i);
    if (v === 'blind') blind.push(t);
    else if (v && why === null) why = t;
  }
  return why === null ? { due: false, blind } : { due: true, cls: TRIGGER_CLASS[why], why, blind };
}

/** THE ONE LIST of the renewal rows that can be forecast: each a threshold on a measured number (`hard-cap`, `resumed-long`,
 *  `soft-ceiling`, `turns`, `two-compactions`). Every other trigger is an event, or an event with a context floor (`idle`,
 *  `wave-boundary`), and is never forecast. Spelled in `shared/sessionGeneration.ts`, whose wire reader checks a row against it
 *  and which imports nothing; typed here, so a name that is not a `RenewalTrigger` is a compile error. */
export const FORECAST_ROWS: readonly RenewalTrigger[] = GENERATION_HEADROOM_ROWS;

/** What `renewalHeadroom` reads: the role and the readings the forecastable rows take, all gathered for `renewalDue` already. */
export type HeadroomInputs = Pick<RenewalInputs,
  'role' | 'contextTokens' | 'windowTokens' | 'compactions' | 'startResumed' | 'fittedCeilingTokens' | 'turns'>;

/** One row's forecast: its fraction of its own threshold, `dropped` when the row cannot fire this generation (a start that was
 *  measured not resumed has no resumed-long row), or the reason a reading it needs is not measured. */
type Forecast = { readonly kind: 'fraction'; readonly value: number } | { readonly kind: 'dropped' }
  | { readonly kind: 'unmeasured'; readonly why: string };

/** Why a reading the fraction needs is not a measured count: its own reason, or that it is not one. */
const unmeasuredWhy = (what: string, r: Reading<number>): string => `${what}: ${r.kind === 'unmeasured' ? r.why : 'not a count'}`;
const unmeasuredOf = (what: string, r: Reading<number>): Forecast => ({ kind: 'unmeasured', why: unmeasuredWhy(what, r) });

/** The hard-cap row's share of the cap: the whole of it (its predicate is `contextPast(i, 1, true)`). */
const HARD_CAP_SHARE = 1;

/** The context's fraction of `share` of the hard cap, or why it cannot be read. */
function contextShare(i: HeadroomInputs, share: number): Forecast {
  const c = num(i.contextTokens);
  if (c === null) return unmeasuredOf('context', i.contextTokens);
  const cap = capOf(i);
  return cap === null ? unmeasuredOf('window', i.windowTokens) : { kind: 'fraction', value: c / (cap * share) };
}

/** The context's fraction of `share` of the fitted ceiling, or why it cannot be read; a fitted ceiling that is not a positive
 *  size is not a reading (as `capOf` reads the window). */
function ceilingShare(i: HeadroomInputs, share: number): Forecast {
  const c = num(i.contextTokens);
  if (c === null) return unmeasuredOf('context', i.contextTokens);
  const f = num(i.fittedCeilingTokens);
  if (f === null) return unmeasuredOf('fitted ceiling', i.fittedCeilingTokens);
  return f > 0 ? { kind: 'fraction', value: c / (f * share) } : { kind: 'unmeasured', why: 'fitted ceiling: not a positive size' };
}

/** A count's fraction of its row's threshold, or why it cannot be read. */
function countShare(what: string, r: Reading<number>, threshold: number): Forecast {
  const n = num(r);
  return n === null ? unmeasuredOf(what, r) : { kind: 'fraction', value: n / threshold };
}

/** One forecastable row's fraction, read from the constants and helpers its predicate in `PREDICATES` reads (`capOf`,
 *  `measuredCount`, the Table 3.3.11b figures), so 1 is that row's own threshold and no number is restated. */
function rowForecast(i: HeadroomInputs, row: GenerationHeadroomRow): Forecast {
  switch (row) {
    case 'hard-cap': return contextShare(i, HARD_CAP_SHARE);
    case 'resumed-long': {
      if (i.startResumed.kind === 'unmeasured') return { kind: 'unmeasured', why: `start report: ${i.startResumed.why}` };
      return i.startResumed.value ? contextShare(i, RESUMED_LONG_FRACTION) : { kind: 'dropped' };
    }
    case 'soft-ceiling': return ceilingShare(i, SOFT_CEILING_FRACTION);
    case 'turns': return countShare('turns', i.turns, TURNS_SOFT);
    case 'two-compactions': return countShare('compactions', i.compactions, COMPACTIONS_SOFT);
  }
}

/**
 * How close a generation is to its renewal (Overlord wave 355, the operator's "how close to its renewal"; fix round 1, F1): the
 * largest fraction over every row of `FORECAST_ROWS` that `RENEWAL_ROWS[role]` takes, each against its own threshold
 * (`rowForecast`), and `row` names that trigger. A tie goes to the row `RENEWAL_ROWS[role]` names first. A fraction of 1 is the
 * row's threshold: `hard-cap` and `two-compactions` fire at it, `resumed-long`, `soft-ceiling` and `turns` just past it. Events
 * are never forecast, so no countdown is promised. A role that takes no forecastable row is `none`; a reading one of its rows
 * needs that is not measured (a start report included, for `resumed-long`) makes the whole gauge `unmeasured`, never 0, since
 * the missing fraction could be the largest (§11.7's monotonic rule).
 */
export function renewalHeadroom(i: HeadroomInputs): GenerationHeadroom {
  let top: { fraction: number; row: GenerationHeadroomRow } | null = null;
  for (const t of RENEWAL_ROWS[i.role]) {
    const row = GENERATION_HEADROOM_ROWS.find((r) => r === t);
    if (row === undefined) continue;
    const f = rowForecast(i, row);
    if (f.kind === 'unmeasured') return { kind: 'unmeasured', why: f.why };
    if (f.kind === 'fraction' && (top === null || f.value > top.fraction)) top = { fraction: f.value, row };
  }
  return top === null ? { kind: 'none' } : { kind: 'measured', fraction: top.fraction, row: top.row };
}
