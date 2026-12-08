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
  type DriftUnmeasured, type KitDecision, type KitEntry, type KitLaunchView, type KitPinView, type LaunchCensusEntry,
} from '../../../shared/kit.js';
import { isGatewayServicePackage } from '../../../shared/gateway.js';
import { LAUNCH_HOOK_COMMAND } from '../continuity/launchProfile.js';
import { userSourceLoads } from './decideKit.js';
import { kitPinComposeOf } from './kitRoute.js';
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

/** The word a row carries for the ccrc package: the census's state, or `unmeasured` when an older ccd sent none. */
const ccrcPackageWord = (p: CcrcPackageState | undefined): DriftCcrcPackage => (p === undefined ? 'unmeasured' : p.state);

/** The launch answer a live pin gives a row (`kitPinComposeOf`, the one rule, held against ccd's own); undefined for no pin, a shadow
 *  pin and a pin that says nothing of its launch, which leave the launch as the profile reads. */
const launchOf = (pin: KitPinView | undefined): KitLaunchView | undefined => {
  const c = pin === undefined ? undefined : kitPinComposeOf(pin);
  return c === undefined || c.state === 'none' || c.state === 'shadow' ? undefined : c;
};

/** What a live pin's own launch settings file loads beside its kit (Kit W3 PR B): its state as the launch census read it, and how
 *  many of its hooks are not ccrc's (`OWN_HOOK_FINGERPRINT`, the one comparison: the ccrc package's hooks are all that command). A
 *  census that could not be read, or that does not list the session, is `unmeasured`, never a clean file. */
const launchSettingsOf = (entry: LaunchCensusEntry | 'unmeasured'): NonNullable<DriftRow['launchSettings']> =>
  entry === 'unmeasured' ? { state: 'unmeasured', foreignHooks: 0 }
    : { state: entry.settings.state, foreignHooks: entry.settings.hooks.filter((h) => h.fingerprint !== OWN_HOOK_FINGERPRINT).length };

export function driftOf(
  s: DriftSession, census: ReadonlyMap<string, CensusHome>, kitFor: (role: FleetRole) => KitDecision, seeded: boolean,
  ccrcPackage?: CcrcPackageState, pin?: KitPinView, launchEntry?: LaunchCensusEntry | 'unmeasured',
): DriftRow {
  // A live pin decides the launch (Kit W2, the live arm): ccd composes it from the pin's own entries with `--setting-sources
  // project,local`, so nothing loads from the home whatever the role's profile says, and where the pin refuses or cannot be
  // measured nothing is claimed of the home either. Any other pin (shadow, none, unreadable with no claim) leaves the launch as the profile reads.
  const launch = launchOf(pin);
  const loads = s.role === 'unmeasured' || launch !== undefined ? false : userSourceLoads(FLEET_ROLES[s.role].launchProfile);
  const packageWord = ccrcPackageWord(ccrcPackage);
  const unmeasured = (why: DriftUnmeasured | null): DriftRow => ({
    sessionId: s.sessionId, account: s.account, project: s.project, role: s.role, state: 'unmeasured', why,
    kit: [], loadsNow: [], missing: [], extra: [], homeOnly: NO_HOME_ONLY, userSourceLoads: loads, ccrcPackage: packageWord,
    ...(launch === undefined ? {} : { launch }),
  });

  if (!seeded) return unmeasured('not-seeded');
  if (s.role === 'unmeasured') return unmeasured('role-unmeasured');
  if (s.account === null) return unmeasured('account-unmeasured');
  const home = census.get(s.account);
  if (home === undefined) return unmeasured('account-not-in-census');
  // A pin that refuses its launch, or whose route could not be read, is its own news (`launch` says which and why): what loads is
  // neither the kit nor the home's setup, so no lists are compared and the row carries no reason of its own.
  if (launch !== undefined && launch.state !== 'composes') return unmeasured(null);
  // A home the launch never reads cannot make a row unreadable: with the user source off the Overlord loads nothing from it.
  if (loads && !homePartsMeasured(home, DRIFT_HOME_PARTS)) return unmeasured('home-unread');
  const decision = kitFor(s.role);
  if (decision.kind === 'refused') return unmeasured(`kit-refused:${decision.refusal}`);

  const entries = decision.kit.entries;
  // A gateway service's entry is built in like `ccrc`: ccd composes no plugin directory for it, so it is neither loaded nor missing.
  const isPlugin = (e: KitEntry): boolean => !e.builtin && e.name !== KIT_CCRC_PACKAGE && !isGatewayServicePackage(e.name);
  const kitNames = new Set(entries.filter(isPlugin).map((e) => e.name));
  // A live pin that composes launches its OWN entries and nothing from the home (`--plugin-dir` per package, `_kit_pin_read`'s
  // `KIT_LIST`), so what loads is the pin's kit, not the current layers' (D-9198): a layer changed since the mint shows as drift.
  const pinned = pin?.state === 'pinned' && launch?.state === 'composes' ? pin.pin.entries : undefined;
  const loadsNow = pinned !== undefined ? sorted(pinned.filter(isPlugin).map((e) => e.name))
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

  // The launch census (Kit W3 PR B): a live pin that composes loads its own settings file too, and a hook there that is not
  // ccrc's is drift. Only such a pin carries it, and only when the route asked the census (`launchEntry` given).
  const launchSettings = pinned !== undefined && launchEntry !== undefined ? launchSettingsOf(launchEntry) : undefined;
  const foreign = launchSettings !== undefined && launchSettings.foreignHooks > 0;

  return {
    sessionId: s.sessionId, account: s.account, project: s.project, role: s.role,
    state: missing.length === 0 && extra.length === 0 && !foreign ? 'same' : 'differs', why: null,
    kit: entries, loadsNow, missing, extra, homeOnly, userSourceLoads: loads, ccrcPackage: packageWord,
    ...(launch === undefined ? {} : { launch }),
    ...(launchSettings === undefined ? {} : { launchSettings }),
  };
}
