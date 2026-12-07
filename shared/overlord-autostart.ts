// The start lane's words (Overlord spec §3.2.1, Table 3.2a, Figure 14, C83 to C87; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 3). Ring L0, context C3: the PWA may bundle this file, so
// it imports only `shared/` modules (none today). The verdict the lane's decider answers, the stops that end its tries, the
// causes the readiness reading carries, the gates a wait names, and the constants of its back-off, its windows and its ceilings.
// Every list is derived from its map, so a word is spelled once.

/** The thirteen words `autoStartVerdict` answers, in Figure 14's order. */
export const AUTOSTART_VERDICT_MAP = {
  'consent-off': true, unconfirmed: true, unmeasured: true, waiting: true, pending: true, live: true, failed: true,
  'backing-off': true, 'probe-due': true, arm: true, start: true, restart: true, rebind: true,
} as const;
export type AutoStartVerdictWord = keyof typeof AUTOSTART_VERDICT_MAP;
export const AUTOSTART_VERDICTS = Object.keys(AUTOSTART_VERDICT_MAP) as AutoStartVerdictWord[];
export const isAutoStartVerdictWord = (v: unknown): v is AutoStartVerdictWord => typeof v === 'string' && Object.hasOwn(AUTOSTART_VERDICT_MAP, v);

/** Why the lane stopped trying: three failed starts on one digest, three in 24 hours, or six recoveries in 24 hours. Only
 *  the operator's Try again lifts a stop (a changed digest lifts `third` alone). */
export const AUTOSTART_STOP_MAP = { third: true, ceiling: true, recoveries: true } as const;
export type AutoStartStop = keyof typeof AUTOSTART_STOP_MAP;
export const AUTOSTART_STOPS = Object.keys(AUTOSTART_STOP_MAP) as AutoStartStop[];
export const isAutoStartStop = (v: unknown): v is AutoStartStop => typeof v === 'string' && Object.hasOwn(AUTOSTART_STOP_MAP, v);

/** The readiness cause a verdict carries (PR 3 reads it). */
export const AUTOSTART_CAUSE_MAP = {
  'consent-off': true, unconfirmed: true, waiting: true, 'probe-due': true, recovering: true, 'backing-off': true, failed: true,
  unmeasured: true, live: true, pending: true,
} as const;
export type AutoStartCause = keyof typeof AUTOSTART_CAUSE_MAP;
export const AUTOSTART_CAUSES = Object.keys(AUTOSTART_CAUSE_MAP) as AutoStartCause[];
export const isAutoStartCause = (v: unknown): v is AutoStartCause => typeof v === 'string' && Object.hasOwn(AUTOSTART_CAUSE_MAP, v);

/** The gate a `waiting` verdict names. */
export const AUTOSTART_GATE_MAP = {
  'auth-off': true, 'insecure-origin': true, 'authority-rolled-back': true, 'journal-unreadable': true, 'capability-missing': true,
  'launch-profile-unmet': true, 'overlord-lanes-unarmed': true, 'baseline-missing': true, 'bad-request': true,
  'overlord-single-account': true,
} as const;
export type AutoStartGate = keyof typeof AUTOSTART_GATE_MAP;
export const AUTOSTART_GATES = Object.keys(AUTOSTART_GATE_MAP) as AutoStartGate[];
export const isAutoStartGate = (v: unknown): v is AutoStartGate => typeof v === 'string' && Object.hasOwn(AUTOSTART_GATE_MAP, v);

/** The console sign-in's state as the lane reads it (Table 3.2a, row 1). */
export const AUTOSTART_SIGN_IN_MAP = { armed: true, off: true, 'insecure-origin': true } as const;
export type AutoStartSignIn = keyof typeof AUTOSTART_SIGN_IN_MAP;

/** The wait after the first failed start on a digest (5 minutes) and after the second (30 minutes). */
export const AUTOSTART_BACKOFF_FIRST_MS = 300_000;
export const AUTOSTART_BACKOFF_SECOND_MS = 1_800_000;
/** A body that has stood live this long clears the back-off count (never the 24-hour lists). */
export const AUTOSTART_LIVE_CLEARS_MS = 7_200_000;
/** The sliding window of the two ceilings. */
export const AUTOSTART_WINDOW_MS = 86_400_000;
/** Failed starts on one digest, and in the window, that stop the lane. */
export const AUTOSTART_FAILED_STARTS_MAX = 3;
/** Restarts and rebinds in the window the lane makes; the seventh is refused. */
export const AUTOSTART_RECOVERIES_MAX = 6;
/** How often the lane asks the pool probe (the probe's reading is fresh for this long). */
export const AUTOSTART_PROBE_EVERY_MS = 60_000;
