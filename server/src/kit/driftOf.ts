// L1 policy, context C12 (Kit): `driftOf`, how one live session's account home differs from the kit it would get (Kit W1,
// Task A4). Pure: the census and the kit decider arrive as arguments. It compares what the decider would compose for the
// session's role with the plugins the home LOADS today (installed and enabled, and only when the launch reads the home's
// `user` settings source), and names the difference, or why it cannot be measured. Unmeasured is never empty (spec §4): an
// unmeasured row carries empty lists and a word, never a guessed set. The census verb and the door that serves these rows
// are other tasks'; nothing here reads a file.
import { createHash } from 'node:crypto';
import { FLEET_ROLES, type FleetRole } from '../../../shared/fleetRoles.js';
import {
  KIT_CCRC_PACKAGE, type CcrcPackageState, type CensusHome, type CensusLine, type CensusPart, type DriftCcrcPackage, type DriftRow,
  type DriftUnmeasured, type KitDecision, type KitPinView,
} from '../../../shared/kit.js';
import { LAUNCH_HOOK_COMMAND } from '../continuity/launchProfile.js';
import { userSourceLoads } from './decideKit.js';
import { HOME_PLUGIN_PARTS, homePartsMeasured } from './seedOf.js';

/** The fingerprint the census prints for ccrc's own hook: the first 12 hex of the sha256 of `LAUNCH_HOOK_COMMAND`, the exact
 *  bytes the installer registers. A hook whose fingerprint differs is foreign. Computed once, here: the census verb only
 *  fingerprints (it never decides ownership), and this is the one place a fingerprint is compared. */
export const OWN_HOOK_FINGERPRINT: string = createHash('sha256').update(LAUNCH_HOOK_COMMAND).digest('hex').slice(0, 12);

export interface DriftSession {
  sessionId: string;
  /** null when the registry could not read the session's wrapper: its own answer (`account-unmeasured`), never `''`. */
  account: string | null;
  project: string;
  role: FleetRole | 'unmeasured';
}

/** Every part of a home the row reports on when the user source loads: the plugin parts, and the lists it names as the home's own. */
const DRIFT_HOME_PARTS: readonly CensusPart[] = [...HOME_PLUGIN_PARTS, 'skills', 'agents', 'userConfig'];

/** How many homes of one census the drift can measure and how many it cannot, by the drift's own test (`DRIFT_HOME_PARTS`: the
 *  parts a row reports on), not the seed's: the two read different parts, so the two counts can differ for one census. */
export function driftHomesOf(census: CensusLine): { homesRead: number; homesUnread: number } {
  const homesRead = census.homes.filter((h) => homePartsMeasured(h, DRIFT_HOME_PARTS)).length;
  return { homesRead, homesUnread: census.homes.length - homesRead };
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort(compare);
const NO_HOME_ONLY: DriftRow['homeOnly'] = { skills: [], agents: [], mcpServers: [], foreignHooks: 0 };

/** A live pin that still holds composed the session's launch without its home's user source (Kit W2, the live arm): nothing loads
 *  from the home, whatever the role's profile says. Any other pin (shadow, a check that does not hold, none, unreadable) leaves the
 *  launch as the profile reads. */
const livePinHolds = (pin: KitPinView | undefined): boolean => pin?.state === 'pinned' && pin.pin.mode === 'live' && pin.check === 'holds';

/** The word a row carries for the ccrc package: the census's state, or `unmeasured` when an older ccd sent none. */
const ccrcPackageWord = (p: CcrcPackageState | undefined): DriftCcrcPackage => (p === undefined ? 'unmeasured' : p.state);

export function driftOf(
  s: DriftSession, census: ReadonlyMap<string, CensusHome>, kitFor: (role: FleetRole) => KitDecision, seeded: boolean,
  ccrcPackage?: CcrcPackageState, pin?: KitPinView,
): DriftRow {
  const loads = s.role === 'unmeasured' || livePinHolds(pin) ? false : userSourceLoads(FLEET_ROLES[s.role].launchProfile);
  const packageWord = ccrcPackageWord(ccrcPackage);
  const unmeasured = (why: DriftUnmeasured): DriftRow => ({
    sessionId: s.sessionId, account: s.account, project: s.project, role: s.role, state: 'unmeasured', why,
    kit: [], loadsNow: [], missing: [], extra: [], homeOnly: NO_HOME_ONLY, userSourceLoads: loads, ccrcPackage: packageWord,
  });

  if (!seeded) return unmeasured('not-seeded');
  if (s.role === 'unmeasured') return unmeasured('role-unmeasured');
  if (s.account === null) return unmeasured('account-unmeasured');
  const home = census.get(s.account);
  if (home === undefined) return unmeasured('account-not-in-census');
  // A home the launch never reads cannot make a row unreadable: with the user source off the Overlord loads nothing from it.
  if (loads && !homePartsMeasured(home, DRIFT_HOME_PARTS)) return unmeasured('home-unread');
  const decision = kitFor(s.role);
  if (decision.kind === 'refused') return unmeasured(`kit-refused:${decision.refusal}`);

  const entries = decision.kit.entries;
  const kitNames = new Set(entries.filter((e) => !e.builtin && e.name !== KIT_CCRC_PACKAGE).map((e) => e.name));
  // A live pin that holds launched with its kit and nothing from the home (`--plugin-dir` per package), so what loads is the kit.
  const loadsNow = livePinHolds(pin) ? sorted(kitNames)
    : loads ? sorted(home.installedPlugins.map((p) => p.key).filter((k) => home.enabledPlugins[k] === true)) : [];
  const loaded = new Set(loadsNow);
  const missing = sorted([...kitNames].filter((n) => !loaded.has(n)));
  const extra = sorted(loadsNow.filter((n) => !kitNames.has(n)));
  // ccrc's own skills are the ccrc package's (K12), never the home's: the census verb reports which (`ccrcSkills`). When the
  // package itself was not read (absent, unreadable, or an older ccd that sent none) its skills cannot be told apart from the
  // home's, so none is listed as home-only and the row's `ccrcPackage` says why (review 4421 F4): never "every ccrc skill".
  const ccrcOwn = new Set(home.ccrcSkills ?? []);
  const homeSkills = packageWord === 'read' ? sorted(home.skills.filter((n) => !ccrcOwn.has(n))) : [];
  const homeOnly: DriftRow['homeOnly'] = loads
    ? { skills: homeSkills, agents: sorted(home.agents), mcpServers: sorted(home.mcpServers), foreignHooks: home.hooks.filter((h) => h.fingerprint !== OWN_HOOK_FINGERPRINT).length }
    : NO_HOME_ONLY;

  return {
    sessionId: s.sessionId, account: s.account, project: s.project, role: s.role,
    state: missing.length === 0 && extra.length === 0 ? 'same' : 'differs', why: null,
    kit: entries, loadsNow, missing, extra, homeOnly, userSourceLoads: loads, ccrcPackage: packageWord,
  };
}
