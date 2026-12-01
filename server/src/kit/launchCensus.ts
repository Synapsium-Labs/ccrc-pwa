// L3 adapter, context C12 (Kit): `readLaunchCensus`, the one reader of `ccd kit-launches --all` (Kit W3 PR B; spec §8 W3, "the
// census reads what a ccrc launch actually loads"). It runs the read-only verb through the server's ccd port, behind
// `kit-launches-v1`, and parses its one JSON line into the `LaunchCensusLine` of `shared/kit.ts`. The gate, the run and the
// failure words are `readCensusVerb`'s (homeCensus.ts), shared with the home census; this file keeps only the shape check.
// The decider (`driftOf`) takes a line's entry as an argument; nothing here decides what a launch means.
//
// THE SHAPE CHECK IS STRICT, FIELD BY FIELD, and a failing entry makes the whole line `unreadable`, naming the entry's position
// and the field: a half-parsed census would read a broken launch as one that loads nothing. An unknown extra field is kept.
import type { RunCcd } from '../coord/ports.js';
import type { FleetState } from '../fleetstate.js';
import type { LaunchCensusLine } from '../../../shared/kit.js';
import { READ_FAILURES } from '../../../shared/agent-protocol.js';
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import { readCensusVerb } from './homeCensus.js';

/** A launch settings file's words: a census part's (`CensusPartState`), as the home census reads them. */
const SETTINGS_STATES: readonly string[] = ['read', 'malformed', ...READ_FAILURES];

/** The answer: the parsed census, a ccd too old to have the verb, or why no census could be read. */
export type LaunchCensusRead =
  | { kind: 'read'; line: LaunchCensusLine }
  | { kind: 'ccd-too-old' }
  | { kind: 'unreadable'; detail: string };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** The name of the first known field of one launch that is missing or wrongly typed, or null when the launch is sound. */
function badLaunchField(l: Rec): string | null {
  if (!isStr(l.id) || l.id === '') return 'id';
  if (!Array.isArray(l.entries) || l.entries.some((e) => !isRec(e) || !isStr(e.name) || !isStr(e.version))) return 'entries';
  if (l.record !== null && !isStr(l.record)) return 'record';
  const s = l.settings;
  if (!isRec(s)) return 'settings';
  if (!SETTINGS_STATES.includes(s.state as string)) return 'settings.state';
  if (!Array.isArray(s.hooks) || s.hooks.some((h) => !isRec(h) || !isStr(h.event) || !isStr(h.fingerprint))) return 'settings.hooks';
  if (typeof s.statusLine !== 'boolean') return 'settings.statusLine';
  if (!isCount(s.envKeys)) return 'settings.envKeys';
  return null;
}

/** Why a parsed value is not the launch census line, or null when it is. */
export function launchLineFault(v: unknown): string | null {
  if (!isRec(v)) return 'shape: line is not an object';
  if (v.v !== 1) return 'shape: field v';
  if (v.verb !== 'kit-launches') return 'shape: field verb';
  if (v.ok !== true) return 'shape: field ok';
  if (!Array.isArray(v.launches)) return 'shape: field launches';
  for (let i = 0; i < v.launches.length; i++) {
    const l: unknown = v.launches[i];
    if (!isRec(l)) return `shape: launches[${i}] is not an object`;
    const bad = badLaunchField(l);
    if (bad !== null) return `shape: launches[${i}] field ${bad}`;
  }
  return null;
}

export async function readLaunchCensus(runCcd: RunCcd, fleetState: Pick<FleetState, 'ccdVerbs'> | undefined): Promise<LaunchCensusRead> {
  return readCensusVerb<LaunchCensusLine>(runCcd, fleetState, (s) => ccdCan(s, 'kitLaunches'), () => CCD_ARGV.kitLaunches(), launchLineFault);
}
