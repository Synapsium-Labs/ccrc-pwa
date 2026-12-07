// L0, imports nothing: the wire of `GET /api/setup`, the console's first-run panel (effortless install, wave 10).
// It lives here and not in `api.ts`, which is at its growth cap. Decided by `server/src/setup/firstRun.ts`.

/** `open`: the step has not been done. `unmeasured`: the server could not read what decides it, so it says so
 *  rather than call the step open (a failed read is not "nothing happened"). */
export type FirstRunStep = 'done' | 'open' | 'unmeasured';

const FIRST_RUN_STEP_MAP: Record<FirstRunStep, true> = { done: true, open: true, unmeasured: true };
/** The runtime list, derived from the type. */
export const FIRST_RUN_STEPS: readonly FirstRunStep[] = Object.keys(FIRST_RUN_STEP_MAP) as FirstRunStep[];

/** The one terminal command that finishes step 1 (the setup script's `--claude` step). */
export const FIRST_RUN_CLAUDE_COMMAND = 'overlord setup --claude';

export interface FirstRunWire {
  /** A session has ever started on this box: the fleet lists one now, or the start report holds a row. */
  everRan: boolean;
  /** Decided by the setup record's `claude` state; an absent record is `open`, an unreadable one `unmeasured`. */
  claude: FirstRunStep;
  /** Decided by the count of projects the console lists: one or more is `done`. */
  project: FirstRunStep;
  /** Decided by `everRan`; `unmeasured` when either the fleet or the start rows could not be read and no measured count shows a session ran. */
  session: FirstRunStep;
  /** The command that finishes step 1. */
  claudeCommand: typeof FIRST_RUN_CLAUDE_COMMAND;
  /** Whether the console's sign-in is armed on this server. */
  signInArmed: boolean;
}
