// L1, pure: the first-run decider (effortless install, wave 10). Facts in, the wire out; no I/O, no clock.
// A fact that could not be read is `'unmeasured'` or `unreadable`, never zero or false: the wire says `unmeasured` then.
import { FIRST_RUN_CLAUDE_COMMAND, type FirstRunStep, type FirstRunWire } from '../../../shared/firstRun.js';

export interface FirstRunFacts {
  /** The setup record: `claude` is the state word of its `claude` entry, or null when that step has not run. */
  setup: { kind: 'read'; claude: string | null } | { kind: 'absent' } | { kind: 'unreadable' };
  projects: number | 'unmeasured';
  fleetSessions: number | 'unmeasured';
  anyStart: boolean | 'unmeasured';
  signInArmed: boolean;
}

/** The record's state words, enumerated once. A word not here (a newer writer's) is unmeasured. */
const CLAUDE_STATE: Record<string, FirstRunStep> = { 'signed-in': 'done', already: 'done', skipped: 'open', failed: 'open' };

function claudeOf(setup: FirstRunFacts['setup']): FirstRunStep {
  if (setup.kind === 'unreadable') return 'unmeasured';
  if (setup.kind === 'absent' || setup.claude === null) return 'open';
  return Object.hasOwn(CLAUDE_STATE, setup.claude) ? CLAUDE_STATE[setup.claude]! : 'unmeasured';
}

/** Whether this server serves the first-run read at all. The terminal finish writes its record on the box it runs on,
 *  so on the server box of a two-box fleet (`remote`) the record is on the other box: that server serves no read,
 *  rather than answer step 1 `open` with a command for the wrong box (coordinator's ruling, call 3822). Reading the
 *  record over the agent link is a later wave's. */
export const firstRunServedIn = (fleetMode: 'local' | 'remote'): boolean => fleetMode === 'local';

export function firstRunOf(f: FirstRunFacts): FirstRunWire {
  const everRan = (typeof f.fleetSessions === 'number' && f.fleetSessions > 0) || f.anyStart === true;
  const project: FirstRunStep = f.projects === 'unmeasured' ? 'unmeasured' : f.projects > 0 ? 'done' : 'open';
  const session: FirstRunStep = everRan ? 'done'
    : f.fleetSessions === 'unmeasured' || f.anyStart === 'unmeasured' ? 'unmeasured' : 'open';
  return {
    everRan, claude: claudeOf(f.setup), project, session, claudeCommand: FIRST_RUN_CLAUDE_COMMAND, signInArmed: f.signInArmed,
  };
}
