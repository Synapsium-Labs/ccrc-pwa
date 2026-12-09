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
  /** The command that finishes step 1. The server always sends `FIRST_RUN_CLAUDE_COMMAND`; the reader takes any non-empty
   *  string, as a newer server may name a newer command (wave 6, review 5312 m1). */
  claudeCommand: string;
  /** Whether the console's sign-in is armed on this server. */
  signInArmed: boolean;
}

/** A step word outside the three is a newer server's: `unmeasured`, as the server's own decider reads a newer writer's
 *  word. Anything that is not a string is not a wire (`null`). */
const stepOf = (v: unknown): FirstRunStep | null =>
  typeof v !== 'string' ? null : Object.hasOwn(FIRST_RUN_STEP_MAP, v) ? (v as FirstRunStep) : 'unmeasured';

/** The console's one reader of the answer: the wire, or `null` for a body that is not one (not an object, a missing or
 *  mistyped field). A field a newer server adds is left out, a step word or command it adds is read as unmeasured or
 *  as said, so the reader stays additive-only. The caller reads `null` as an answer it cannot use, never as a box where
 *  nothing has run. */
export function readFirstRunWire(body: unknown): FirstRunWire | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b['everRan'] !== 'boolean' || typeof b['signInArmed'] !== 'boolean') return null;
  const claude = stepOf(b['claude']), project = stepOf(b['project']), session = stepOf(b['session']);
  if (claude === null || project === null || session === null) return null;
  if (typeof b['claudeCommand'] !== 'string' || b['claudeCommand'] === '') return null;
  return { everRan: b['everRan'], claude, project, session, claudeCommand: b['claudeCommand'], signInArmed: b['signInArmed'] };
}
