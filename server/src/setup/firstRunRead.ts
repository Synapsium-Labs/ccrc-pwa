// L3: gathers the first-run facts (effortless install, wave 10) from injected ports, so a test can feed them. The setup
// record is the one `ccd`'s terminal finish writes under the ccrc home; its `claude` entry is `null` or `{state, at}`.
// Nothing here decides: `firstRunOf` does. A read that fails is `unreadable` or `'unmeasured'`, never an empty answer.
import type { MeasuredRead } from '../io.js';
import type { FirstRunFacts } from './firstRun.js';

export interface FirstRunPorts {
  readSetup: () => Promise<MeasuredRead>;
  projectCount: () => Promise<number | 'unmeasured'>;
  fleetSessions: () => number | 'unmeasured';
  anyStart: () => boolean | 'unmeasured';
  signInArmed: boolean;
}

function parseSetup(text: string): FirstRunFacts['setup'] {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return { kind: 'unreadable' }; }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) return { kind: 'unreadable' };
  const claude = (doc as { claude?: unknown }).claude;
  if (claude === undefined || claude === null) return { kind: 'read', claude: null };
  const state = typeof claude === 'object' ? (claude as { state?: unknown }).state : undefined;
  return typeof state === 'string' ? { kind: 'read', claude: state } : { kind: 'unreadable' };
}

export async function readFirstRunFacts(ports: FirstRunPorts): Promise<FirstRunFacts> {
  const raw = await ports.readSetup();
  const setup: FirstRunFacts['setup'] = raw.ok ? parseSetup(raw.content)
    : raw.reason === 'absent' ? { kind: 'absent' } : { kind: 'unreadable' };
  let projects: number | 'unmeasured';
  try {
    projects = await ports.projectCount();
  } catch (e) {
    console.warn(`ccrc-server: first-run project count failed: ${e instanceof Error ? e.message : String(e)}`);
    projects = 'unmeasured';
  }
  return { setup, projects, fleetSessions: ports.fleetSessions(), anyStart: ports.anyStart(), signInArmed: ports.signInArmed };
}

/**
 * The project count from one listing: when no project was listed, a walk that could not be measured, a registry that could
 * not be listed, or an entry under the projects root that could not be read says nothing, so the count is not zero. A
 * listed project stands whatever else went unread.
 */
export function projectCountOf(walked: {
  projects: readonly unknown[]; walk: 'measured' | 'unmeasured'; registry: 'listed' | 'unlistable'; unreadable: readonly string[];
}): number | 'unmeasured' {
  if (walked.projects.length > 0) return walked.projects.length;
  return walked.walk === 'unmeasured' || walked.registry === 'unlistable' || walked.unreadable.length > 0 ? 'unmeasured' : 0;
}

/** The fleet listing's session count; no current listing is unmeasured. */
export const fleetCountOf = (listing: { sessions: readonly unknown[] } | null): number | 'unmeasured' =>
  listing === null ? 'unmeasured' : listing.sessions.length;

/** The start table's answer as the decider reads it; a failed read warns once and is unmeasured. */
export function anyStartOf(r: { ok: true; any: boolean } | { ok: false; detail: string }): boolean | 'unmeasured' {
  if (r.ok) return r.any;
  console.warn(`ccrc-server: first-run start read failed: ${r.detail}`);
  return 'unmeasured';
}
