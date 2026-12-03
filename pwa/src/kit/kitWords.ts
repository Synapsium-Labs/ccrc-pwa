// The Kit place's words and its pure readers (Kit W1 Task B1; spec "Kit", §10, the console part). Ring L1, context C12: no React, no
// store, no DOM, no clock and no `lib/api.ts`. It imports L0 shared vocabulary, `lib/wire.ts` and the `ApiError` leaf only. The
// screen (`KitScreen.tsx`, L4) draws what these answer.
//
// NO RAW WORD IS EVER SHOWN. Every drift reason, every kit refusal and every door refusal (the kit doors' own words, the account
// gate's, the step-up's) has one sentence here, keyed so that a word the vocabulary lists gain without a sentence is a compile error
// (the maps are `Record`s over the lists' types; the door map is keyed by `KitDoorRefusal` plus the gate words) and `kit-words.test.ts` holds each list to its sentences. A word with no sentence, a
// body with no word and a failure that is no refusal read as ONE generic sentence, never as the server's text.
//
// THE CONSOLE NEVER DECIDES WHAT A DOOR DECIDES. Nothing here says whether a layer widens or a seed is stale: the screen sends the
// layer or the preview's expectation and the door answers. What is here is reading: the three answers whole or not at all, the rows'
// order, the picker's choices and the sentences.
import { FLEET_ROLE_NAMES } from '../../../shared/fleetRoles';
import { GATEWAY_SERVICE_PACKAGES, isGatewayServicePackage } from '../../../shared/gateway';
import { KIT_GATEWAY_OAUTH_LANE } from '../../../shared/lane-arm';
import {
  CATALOG_OUTCOME_PREFIX, CCRC_PACKAGE_STATES, KIT_CCRC_PACKAGE, KIT_LAUNCH_WORDS, TOOL_ERROR_OUTCOME, KIT_REFUSALS, KIT_SOURCE_KINDS, reviveKitLaunchView, reviveKitPinView, roleLayersHeldOf, type DriftCcrcPackage, type DriftRow, type DriftUnmeasured, type KitDriftAnswer, type KitEntry, type KitLayer,
  type KitLaunchView, type KitLaunchWord, type KitPackage, type KitPackageParts, type KitPinCheck, type KitPinView, type KitRefusal, type KitSeedAnswer, type KitSource, type KitSourceKind,
  type GatewayRecordRow, type GatewayRecordView, type KitStoreAnswer, type SeedExpectation, type SeedPlan, type KitServicesAnswer, type SignInService,
} from '../../../shared/kit';
import { resetClock } from '../lib/clock';
import type { KitDoorRefusal, KitOauthRefusal } from '../../../shared/refusal';
import { ApiError } from '../lib/apiError';
import { isCount, isOneOf, isRecord } from '../lib/wire';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const KIT_WORDS = {
  title: 'Kit',
  readAgain: 'Read again',
  loading: 'Reading the kit…',
  absent: 'This server has no kit.',
  absentPart: (part: string) => `This server has no kit read for the ${part}.`,
  unreadablePart: (part: string) => `This console could not read the ${part} answer. It may be older than the server: reload it.`,
  noAnswerPart: (part: string) => `The ${part} read got no answer. Read again.`,
  refusedPart: (part: string, why: string) => `The ${part} could not be read: ${why}`,
  driftTitle: 'Drift',
  driftPurpose: 'Each live session against the kit it would be given today.',
  noSessions: 'No live sessions to compare.',
  layersTitle: 'Layers',
  layersPurpose: 'The packages a role adds, and the packages a project adds. A session gets both, together.',
  packagesTitle: 'Packages and sources',
  packagesPurpose: 'What the store holds, and which sources may put packages into a launch.',
  seedTitle: 'Seed',
  seedPurpose: 'Start the store from what the account homes hold today. Nothing is written until you apply it.',
  accountUnknown: 'Account unknown',
  noneMissing: 'Nothing missing',
  noneExtra: 'Nothing extra',
  missing: 'Missing',
  extra: 'Extra',
  emptyLayer: 'No packages.',
  rolesFromSeed: 'Role layers come from the seed. Apply the seed first, then change a role layer here.',
  roleHeld: 'A layer for this role is already stored, so the seed does not run over it. This console cannot remove a stored layer.',
  homeOnly: 'Only in its home',
  sameWithOwn: 'Same, with items of its own',
  roleNotMeasured: 'role not measured',
  untrustedSource: (source: string) => `Its source, ${source}, is not trusted yet: press Trust on that source below, or a session given this package is refused its kit.`,
  noMarketplace: 'It names no marketplace, so its source cannot be trusted from this screen, and a session given this package is refused its kit.',
  notTrustedMark: 'source not trusted',
  gatewayServiceMark: 'gateway service',
  addChoose: 'Add a package…',
  add: 'Add',
  remove: 'Remove',
  noPackages: 'The store holds no packages.',
  noSources: 'No sources are registered.',
  noParts: 'No parts.',
  partsUnmeasured: 'Parts not measured.',
  hookMayBeHidden: 'Its parts could not be measured, so it may carry a hook.',
  trusted: 'Trusted',
  notTrusted: 'Not trusted',
  trust: 'Trust',
  stopTrusting: 'Stop trusting',
  saved: 'Saved.',
  saving: 'Saving…',
  apply: 'Apply the seed',
  applying: 'Applying…',
  seeded: 'The store is seeded.',
  seedMajority: 'The role layers would carry',
  seedNoMajority: 'No package is enabled in more than half of the homes read, so the role layers would be empty.',
  seedAllLeftOut: 'Every package that most homes enable is left out (below), so the role layers would be empty.',
  unnamedSource: 'A source with no name',
  seedLeftOutTitle: 'Left out of every layer',
  refusedGeneric: 'The server refused that. Read again, then try once more.',
} as const;

/** Why a drift row is unmeasured, one sentence per reason. Keyed so that a reason the type gains is a compile error. */
const UNMEASURED_BASE: Readonly<Record<Exclude<DriftUnmeasured, `kit-refused:${string}`>, string>> = {
  'role-unmeasured': "This session's role was not measured, so its kit cannot be worked out.",
  'account-unmeasured': "The account this session runs under could not be read, so its home was not compared.",
  'home-unread': "This account's home could not be read, so it was not compared.",
  'account-not-in-census': "The fleet box's answer did not include this account's home, so it was not compared.",
  'not-seeded': 'The store has not been seeded, so there is no kit to compare against.',
};

/** Why the kit was refused for a session: each word of `KIT_REFUSALS` has its own sentence, with its own remedy. */
export const KIT_REFUSAL_WORDS: Readonly<Record<KitRefusal, string>> = {
  'unknown-package': "A layer for this session names a package the store does not hold.",
  'untrusted-source': 'A package in this kit comes from a source that is not trusted yet.',
  'overlord-hook': "The Overlord's kit may not include a package that carries, or may carry, a hook.",
  'role-unmeasured': "The kit could not be worked out because the session's role is not measured.",
  'store-unreadable': 'The kit store could not be read, so no kit was worked out.',
};

/** Every reason a drift row can be unmeasured, derived from the two lists: a refusal added to `KIT_REFUSALS` joins it. */
export const DRIFT_UNMEASURED_WORDS: readonly DriftUnmeasured[] = [
  ...(Object.keys(UNMEASURED_BASE) as (keyof typeof UNMEASURED_BASE)[]),
  ...KIT_REFUSALS.map((r): DriftUnmeasured => `kit-refused:${r}`),
];

/** The sentence for one unmeasured reason; a reason this console does not know reads as the generic unmeasured sentence. */
export function unmeasuredWords(why: string | null): string {
  const unknown = 'This session was not measured.';
  if (why === null) return unknown;
  const refusal = KIT_REFUSALS.find((r) => `kit-refused:${r}` === why);
  if (refusal !== undefined) return KIT_REFUSAL_WORDS[refusal];
  const base: Readonly<Record<string, string>> = UNMEASURED_BASE;
  return Object.hasOwn(base, why) ? base[why]! : unknown;
}

export const DRIFT_STATE_LABEL: Readonly<Record<DriftRow['state'], string>> = { same: 'Same', differs: 'Differs', unmeasured: 'Unmeasured' };

/** The words the account gate, the step-up and the shared body checks add to the kit doors' own. */
type GateWord = 'bad-project' | 'bad-request' | 'write-failed' | 'auth-off' | 'insecure-origin' | 'unauthenticated' | 'unsupported' | 'step-up-required' | 'step-up-locked';

/** The kit doors' refusal words (`KIT_DOOR_REFUSALS`) and the gate's: a `Record` over both, so a kit door word without a sentence
 *  is a compile error. */
export const DOOR_REFUSAL_WORDS: Readonly<Record<KitDoorRefusal | GateWord, string>> = {
  'bad-scope': 'That is not a kind of layer the kit has.',
  'bad-role': 'That is not a role the fleet knows.',
  'bad-project': 'That is not a project name the registry accepts.',
  'unknown-package': 'A package you chose is not in the store. Read again, then pick from the list.',
  'overlord-hook': "The Overlord's layer may not hold a package that carries, or may carry, a hook.",
  'unknown-source': 'That source is no longer in the store. Read again.',
  'census-changed': 'The account homes changed since the preview was read. Read again, then apply the new preview.',
  'already-seeded': 'The store is already seeded. Read again.',
  'seed-first': 'Role layers come from the seed. Apply the seed first, then change a role layer.',
  'role-layers-exist': 'Role layers are already stored, so the seed does not run over them. This console cannot remove a stored layer.',
  'no-homes-read': 'No account home could be read, so there is nothing to seed from.',
  'store-unavailable': 'This server has no coordination store for the kit.',
  'store-unreadable': 'The kit store could not be read.',
  'census-unreadable': 'The fleet box could not read the account homes.',
  'ccd-too-old': "The fleet box's ccd is too old to read the account homes. Update the fleet box.",
  'fleet-unmeasured': 'The fleet could not be listed just now, so the sessions were not compared.',
  // The hand run's kit read (`GET /api/kit/route`, Kit W3 PR B) is a box-token door this console never calls; the sentence is
  // here because the map is keyed by every kit door word.
  'kit-refused': 'The kit for that project could not be worked out from the stored layers.',
  'auth-off': 'Sign-in is off on this box, so the kit cannot be changed from here.',
  'insecure-origin': 'This console is not on a secure address, so the kit cannot be changed from here.',
  'unauthenticated': 'You are not signed in. Sign in, then try again.',
  'unsupported': 'The fleet box does not support this yet. Update the fleet box.',
  'step-up-required': "Confirm it's you, then press the button again.",
  'step-up-locked': "Confirming it's you is locked on this device. Sign out and sign in again, then try once more.",
  'bad-request': 'The console sent something the server could not read. Reload, then try again.',
  'write-failed': 'The server could not save that. Try again.',
};

/** The refusal word a body carries, or null. */
function bodyWordOf(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const w = body['error'];
  return typeof w === 'string' ? w : null;
}

/** A refusal word in words: its sentence, or the generic one for a word this console does not know or no word at all. The raw
 *  word and the server's text are never drawn. */
export function doorWordText(word: string | null): string {
  const words: Readonly<Record<string, string>> = DOOR_REFUSAL_WORDS;
  return word !== null && Object.hasOwn(words, word) ? words[word]! : KIT_WORDS.refusedGeneric;
}

/** A write's refusal in words: the sentence of the word its `ApiError` carries, or the generic one for a body with none and a
 *  failure that is no refusal. */
export function kitRefusalText(err: unknown): string {
  return doorWordText(err instanceof ApiError ? bodyWordOf(err.body) : null);
}

// ─── Drift ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** "N of M sessions differ, K unmeasured": N the rows that differ, M every row, K the rows not measured. */
export function driftSummary(rows: readonly DriftRow[]): string {
  const differ = rows.filter((r) => r.state === 'differs').length;
  const unmeasured = rows.filter((r) => r.state === 'unmeasured').length;
  return `${differ} of ${rows.length} sessions differ, ${unmeasured} unmeasured`;
}

/** A drift row's role: the server sends the word `unmeasured` for a session whose role it could not read, which is drawn in words. */
export function driftRoleWords(role: string): string {
  return role === 'unmeasured' ? KIT_WORDS.roleNotMeasured : role;
}

/** Whether the row's session carries anything of its own that the kit does not give it: home-only skills, agents or MCP servers, or hooks that are not ccrc's. */
const hasHomeOnly = (r: DriftRow): boolean => homeOnlyLinesOf(r).length > 0;

/** The row's state word. A row that reads `same` but carries home-only items never reads plain "Same": the kit matches and the session has more. */
export function driftLabelOf(r: DriftRow): string {
  return r.state === 'same' && hasHomeOnly(r) ? KIT_WORDS.sameWithOwn : DRIFT_STATE_LABEL[r.state];
}

/** One line per kind of home-only item the session carries, by name; foreign hooks are counted (the census never names a command). */
export function homeOnlyLinesOf(r: DriftRow): string[] {
  const h = r.homeOnly;
  const lines: string[] = [];
  if (r.state === 'unmeasured') return lines; // nothing was compared, so nothing is said to be home-only
  if (h.skills.length > 0) lines.push(`Skills: ${h.skills.join(', ')}`);
  if (h.agents.length > 0) lines.push(`Agents: ${h.agents.join(', ')}`);
  if (h.mcpServers.length > 0) lines.push(`MCP servers: ${h.mcpServers.join(', ')}`);
  if (h.foreignHooks > 0) lines.push(`${h.foreignHooks} ${h.foreignHooks === 1 ? 'hook' : 'hooks'} that ${h.foreignHooks === 1 ? 'is' : 'are'} not ccrc's own`);
  return lines;
}

// ── The ccrc package's state (review 4421 F4) ──

/** Why a row names no ccrc skill of the home as its own, one sentence per state that is not read. */
export const CCRC_PACKAGE_LINE_TEXT: Readonly<Record<Exclude<DriftCcrcPackage, 'read'>, string>> = {
  absent: 'ccrc\'s own skills are not told apart: their package is not installed on the fleet box.',
  unreadable: 'ccrc\'s own skills are not told apart: their package could not be read on the fleet box.',
  unmeasured: 'ccrc\'s own skills are not told apart: the fleet box did not report their package.',
};

/** The one line a drift row shows when its ccrc package was not read, or null for a read package (and for a row built without
 *  the field, which only a test does: the wire reader always sets it). */
export function ccrcPackageLineOf(state: DriftCcrcPackage | undefined): string | null {
  return state === undefined || state === 'read' ? null : CCRC_PACKAGE_LINE_TEXT[state];
}

// ── The pin (Kit W2) ──

/** What ccd recorded at a pinned session's first launch, when it could not compose the kit, in words. */
export const KIT_LAUNCH_WORD_TEXT: Readonly<Record<KitLaunchWord, string>> = {
  'package-absent': 'a package is not on the fleet box',
  'ccrc-package-absent': 'ccrc\'s own package is not staged on the fleet box',
  'lane-env-unreadable': 'its lane\'s settings could not be read',
  'route-kit-malformed': 'the kit it was minted with could not be read',
  'kit-pin-mismatch': 'its pin no longer matches the kit it was minted with',
  'kit-pin-unreadable': 'the pin that holds its kit could not be read',
  'kit-pin-missing': 'the pin that holds its kit is gone',
  'kit-vocab-unavailable': 'the fleet box could not read the kit vocabulary it checks a route against',
  'kit-settings-unmergeable': 'the kit\'s settings could not be merged into its launch',
  'kit-flags-conflict': 'its launch profile already sets where settings and plugins load from',
  'home-instructions-dropped': 'its home\'s own instructions file would not be read, so it was not started',
  'home-instructions-unreadable': 'its account\'s own instructions file could not be read whole, so it was not started',
  'launch-credential-unwritten': 'the fleet box could not write its launch credential, so it was not started; the next start tries again',
};

/** The server's re-measure of a pin against the route it was minted from, in words; `holds` says nothing more. */
export const KIT_PIN_CHECK_TEXT: Readonly<Record<Exclude<KitPinCheck, 'holds'>, string>> = {
  'digest-differs': 'The pinned kit was changed on the fleet box after its first launch',
  'route-differs': 'The pinned kit differs from the kit it was minted with',
  'route-absent': 'The kit it was minted with is gone, so the pin stands alone',
  'route-unmeasured': 'The kit it was minted with could not be read, so the pin is not checked',
};

/** What a live pin makes of the session's launch (`kitPinComposeOf`, held against ccd's own check), one line per state that is not
 *  quiet: `composes` says nothing beside the pin line. A refusal names ccd's word in words (`word[:detail]`, the detail in brackets). */
export const KIT_LAUNCH_STATE_TEXT = {
  refused: 'Its launch is refused',
  unmeasured: 'Whether its pin can launch could not be measured: the kit it was minted with could not be read',
} as const;

/** The line a drift row shows for its live pin's launch, or null for a pin that composes (and for a row built without the field). */
export function launchLineOf(launch: KitLaunchView | undefined): { text: string; tone: 'warn' } | null {
  if (launch === undefined || launch.state === 'composes') return null;
  if (launch.state === 'unmeasured') return { text: KIT_LAUNCH_STATE_TEXT.unmeasured, tone: 'warn' };
  const word = launch.word ?? '';
  const colon = word.indexOf(':');
  const head = colon < 0 ? word : word.slice(0, colon);
  const detail = colon < 0 ? '' : ` (${word.slice(colon + 1)})`;
  const why = (KIT_LAUNCH_WORDS as readonly string[]).includes(head) ? `${KIT_LAUNCH_WORD_TEXT[head as KitLaunchWord]}${detail}` : 'for a reason this console does not list';
  return { text: `${KIT_LAUNCH_STATE_TEXT.refused}: ${why}`, tone: 'warn' };
}

/** The one line a drift row shows for its session's pin, or null when there is none. A pin that holds and launched clean is
 *  quiet (its mode, its package count and the first 12 of its digest); a check that does not hold, or a launch word, warns. */
export function pinLineOf(pin: KitPinView | undefined): { text: string; tone: 'quiet' | 'warn' } | null {
  if (pin === undefined || pin.state === 'none') return null;
  if (pin.state === 'unreadable') return { text: `Pin could not be read: ${pin.detail}`, tone: 'warn' };
  const head = `Pinned (${pin.pin.mode})`;
  if (pin.check !== 'holds') return { text: `${head}: ${KIT_PIN_CHECK_TEXT[pin.check]}`, tone: 'warn' };
  if (pin.pin.record !== 'ok') {
    const detail = pin.pin.recordDetail === null ? '' : ` (${pin.pin.recordDetail})`;
    return { text: `${head}: ${KIT_LAUNCH_WORD_TEXT[pin.pin.record]}${detail}`, tone: 'warn' };
  }
  const n = pin.pin.entries.length;
  return { text: `${head} · ${n} ${n === 1 ? 'package' : 'packages'} · ${pin.pin.digest.slice(0, 12)}`, tone: 'quiet' };
}

const STATE_RANK: Readonly<Record<DriftRow['state'], number>> = { differs: 0, unmeasured: 1, same: 2 };

/** The rows in the order they are read: what differs first, then what could not be measured, then the rest; each by project, role,
 *  account (an unknown account last) and id. A copy: the answer is not reordered in place. */
export function sortDriftRows(rows: readonly DriftRow[]): DriftRow[] {
  return [...rows].sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || compare(a.project, b.project) || compare(a.role, b.role)
    || compare(a.account ?? '￿', b.account ?? '￿') || compare(a.sessionId, b.sessionId));
}

// ─── Layers ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** One layer row: a role's (stored or not), or a stored project layer. */
export interface LayerRow { readonly scope: KitLayer['scope']; readonly key: string; readonly packages: readonly string[] }

/** One row per role in `FLEET_ROLE_NAMES` order (an empty one for a role with no stored layer), then the stored project layers sorted.
 *  No project is invented: a project layer exists once it is stored (this wave has no free-text creation). */
export function layerRowsOf(layers: readonly KitLayer[]): LayerRow[] {
  const roles = FLEET_ROLE_NAMES.map((role): LayerRow => ({ scope: 'role', key: role, packages: layers.find((l) => l.scope === 'role' && l.key === role)?.packages ?? [] }));
  const projects = layers.filter((l) => l.scope === 'project').sort((a, b) => compare(a.key, b.key))
    .map((l): LayerRow => ({ scope: 'project', key: l.key, packages: l.packages }));
  return [...roles, ...projects];
}

/** A package's source as the store's sources list it: a package whose key names no marketplace (its source is `''`) can never be
 *  trusted from this screen; one whose source is not listed or not trusted is not trusted yet. */
function trustOf(p: KitPackage, sources: readonly KitSource[]): 'trusted' | 'untrusted' | 'no-marketplace' {
  if (p.name === KIT_CCRC_PACKAGE) return 'trusted'; // the built-in has no source to trust
  if (p.source === '') return 'no-marketplace';
  return sources.some((s) => s.name === p.source && s.trusted) ? 'trusted' : 'untrusted';
}

/** The one sentence that marks a package whose source is not trusted (spec §10), or null: it names the source and points at its Trust
 *  control, or says that the package's source cannot be trusted from here. */
export function trustNoticeOf(p: KitPackage, sources: readonly KitSource[]): string | null {
  const t = trustOf(p, sources);
  return t === 'trusted' ? null : t === 'no-marketplace' ? KIT_WORDS.noMarketplace : KIT_WORDS.untrustedSource(p.source);
}

/** The notices for the packages a layer names: one per package of the store whose source is not trusted. */
export function layerNoticesOf(names: readonly string[], store: readonly KitPackage[], sources: readonly KitSource[]): { name: string; text: string }[] {
  return names.flatMap((name) => {
    const p = store.find((x) => x.name === name);
    const text = p === undefined ? null : trustNoticeOf(p, sources);
    return text === null ? [] : [{ name, text }];
  });
}

/** The picker's choices: store packages not already in the layer, never the built-in `ccrc` and never a package that names no
 *  marketplace (its source can never be trusted from this screen), plus the gateway's service packages (built in, held by no store,
 *  labelled "gateway service"), sorted. A package of an untrusted source is offered, marked. */
export function addChoicesOf(store: readonly KitPackage[], inLayer: readonly string[], sources: readonly KitSource[]): { name: string; label: string }[] {
  const held = new Set(inLayer);
  const services = GATEWAY_SERVICE_PACKAGES.filter((n) => !held.has(n)).map((n) => ({ name: n, label: `${n} (${KIT_WORDS.gatewayServiceMark})` }));
  return [
    // A service package is built in: the server reads its name before the store's, so a store row of the same name is not offered twice.
    ...store.filter((p) => p.name !== KIT_CCRC_PACKAGE && !isGatewayServicePackage(p.name) && !held.has(p.name) && trustOf(p, sources) !== 'no-marketplace')
      .map((p) => ({ name: p.name, label: trustOf(p, sources) === 'trusted' ? p.name : `${p.name} (${KIT_WORDS.notTrustedMark})` })),
    ...services,
  ].sort((a, b) => compare(a.name, b.name));
}

/** The roles whose stored layers the seed would not run over (A4). The preview's `roleLayersHeld` when it is in hand; else, while the
 *  store is unseeded, the role layers the store view itself lists (the preview read is in flight or refused); seeded, none. */
export function heldRolesOf(previewHeld: readonly string[] | null, layers: readonly KitLayer[], seeded: boolean): readonly string[] {
  if (previewHeld !== null) return previewHeld;
  if (seeded) return [];
  return roleLayersHeldOf(layers);
}

/** The role row's note before the seed. With any role layer held Apply is disabled for the whole store, so EVERY role row says the
 *  held store's sentence; otherwise the roles come from the seed. */
export function roleRowWords(role: string, held: readonly string[]): string {
  if (held.length === 0) return KIT_WORDS.rolesFromSeed;
  if (held.includes(role)) return KIT_WORDS.roleHeld;
  return `Role layers are already stored for ${held.join(', ')}, so the seed does not run and this role gets no layer from it. This console cannot remove a stored layer.`;
}

/** A source's name as drawn: a source with no name says so (A6). */
export function sourceNameWords(name: string): string {
  return name === '' ? KIT_WORDS.unnamedSource : name;
}

/** A source's kind in words, never the wire word. */
export const SOURCE_KIND_LABEL: Readonly<Record<KitSourceKind, string>> = {
  github: 'GitHub', git: 'Git', url: 'Web address', directory: 'Folder', other: 'Other',
};

/** A layer door's answer in words. A widening's step-up was asked and answered before the answer came, so both read as Saved. An
 *  answer it cannot read says nothing: the screen reads again either way. */
export function layerSavedWords(body: unknown): readonly string[] {
  return isRecord(body) && body['ok'] === true ? [KIT_WORDS.saved] : [];
}

/** A source door's answer in words. */
export const sourceSavedWords = layerSavedWords;
/** The seed door's answer in words. */
export const seedAppliedWords = (body: unknown): readonly string[] => (isRecord(body) && body['ok'] === true ? [KIT_WORDS.seeded] : []);

// ─── Packages ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A package's parts by name: "Skills: a, b; Agents: c". Hook events are named last. */
export function partsLine(p: KitPackage): string {
  if (p.parts === 'unmeasured') return KIT_WORDS.partsUnmeasured;
  const groups: [string, readonly string[]][] = [
    ['Skills', p.parts.skills], ['Agents', p.parts.agents], ['MCP servers', p.parts.mcpServers], ['Hook events', p.parts.hookEvents],
  ];
  const lines = groups.filter(([, names]) => names.length > 0).map(([label, names]) => `${label}: ${names.join(', ')}`);
  return lines.length === 0 ? KIT_WORDS.noParts : lines.join('; ');
}

/** The warning line a package with a hook gets (spec §10), or null. Unmeasured parts may conceal a hook, so they get one too. */
export function hookWarningOf(p: KitPackage): string | null {
  if (p.parts === 'unmeasured') return KIT_WORDS.hookMayBeHidden;
  if (p.parts.hookEvents.length === 0) return null;
  return `Carries a hook (${p.parts.hookEvents.join(', ')}). A hook runs code in every session that loads this package.`;
}

// ─── Seed ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const LEFT_OUT_REASON: Readonly<Record<SeedPlan['leftOut'][number]['reason'], string>> = { 'untrusted-source': 'its source is not trusted yet' };

/** One line per package the majority rule would have layered but whose source is untrusted. */
export function seedLeftOutLines(leftOut: SeedPlan['leftOut'], packages: SeedPlan['packages']): string[] {
  // The preview's own word: a package whose `source` is empty names no marketplace (the seed decided that; this console does not parse a key).
  const namesNone = (name: string): boolean => packages.find((p) => p.name === name)?.source === '';
  return leftOut.map((l) => `${l.name}: ${namesNone(l.name) ? 'the package names no marketplace' : (LEFT_OUT_REASON[l.reason] ?? 'it was left out')}.`);
}

/** Whether the Seed part is drawn, from the two reads that bear on it. `show`: the preview, or the seed read's failure, or an unseeded
 *  store while the preview is in flight; `seeded`: no part, and the screen says the store is seeded; `hidden`: not known yet. A
 *  failed seed read is shown unless the store itself is seeded, so it is never lost behind a failed store read. */
export function seedPartOf(store: KitRead<KitStoreAnswer> | null, seed: KitRead<KitSeedAnswer> | null): 'show' | 'seeded' | 'hidden' {
  const storeView = store?.kind === 'view' ? store.view : null;
  if (seed?.kind === 'view') return seed.view.seeded ? 'seeded' : 'show';
  if (seed === null) return storeView === null ? 'hidden' : storeView.seeded ? 'seeded' : 'show';
  return storeView?.seeded === true ? 'seeded' : 'show';
}

/** The sentence for a preview whose majority is empty: the rule found nothing, or found packages that were all left out. */
export function seedEmptyMajorityWords(plan: SeedPlan): string {
  return plan.leftOut.length === 0 ? KIT_WORDS.seedNoMajority : KIT_WORDS.seedAllLeftOut;
}

/** The line naming the roles whose stored layers make Apply refuse, or null when none stands. */
export function seedRoleLayersHeldLine(held: readonly string[]): string | null {
  return held.length === 0 ? null : `The seed does not run over stored role layers, and these roles have one: ${held.join(', ')}. This console cannot remove a stored layer.`;
}

/** "3 homes read, 1 home not read". */
export function seedCountsLine(plan: SeedPlan): string {
  const read = `${plan.homesRead} ${plan.homesRead === 1 ? 'home' : 'homes'} read`;
  const unread = plan.homesUnread.length;
  return `${read}, ${unread} ${unread === 1 ? 'home' : 'homes'} not read${unread > 0 ? ` (${plan.homesUnread.join(', ')})` : ''}`;
}

// ─── The credential gateway's record line (Kit W4) ─────────────────────────────────────────────────────────────────────

const GATEWAY_REFUSALS_SHOWN = 3;

/** What an outcome of the record is, as the line counts it: a failed catalog fetch of the tools door (`catalog:<word>`, no call),
 *  a call the service answered (`pass`, and for a passthrough service `tool-error`: the tool's own error is an answer), or a
 *  refusal. Linear's record never holds the first two kinds' passthrough words, so its line reads as it always has. */
const outcomeKind = (outcome: string): 'catalog' | 'answered' | 'refused' =>
  (outcome.startsWith(CATALOG_OUTCOME_PREFIX) ? 'catalog' : outcome === 'pass' || outcome === TOOL_ERROR_OUTCOME ? 'answered' : 'refused');

/** One record's line under its own name. The lane is the newest row's, and every figure is that lane's alone (review 4650 m2), so
 *  a flip never mixes shadow's would-pass with live's passed: N the sum of its call counts (a failed catalog fetch is no call), M
 *  its answered count; the refusals are the distinct refused outcomes of its newest rows, most frequent first (ties in order of
 *  first sight), at most three, left out when there are none; failed catalog fetches are counted apart, left out when none.
 *  `since` is when the record began (its first call or first read). `now` makes the time line identical in every time zone. */
function recordLineOf(name: string, answered: { live: string; shadow: string }, gateway: GatewayRecordView, now: Date): string {
  const newest = gateway.last[0];
  const counts = newest === undefined ? {} : gateway.counts[newest.lane];
  let calls = 0;
  let passed = 0;
  let fetches = 0;
  for (const [outcome, n] of Object.entries(counts)) {
    const kind = outcomeKind(outcome);
    if (kind === 'catalog') { fetches += n; continue; }
    calls += n;
    if (kind === 'answered') passed += n;
  }
  if (newest === undefined || calls + fetches === 0) return `${name}: no call recorded yet (a restart empties the record)`;
  const tally = new Map<string, number>();
  for (const r of gateway.last) if (r.lane === newest.lane && outcomeKind(r.outcome) === 'refused') tally.set(r.outcome, (tally.get(r.outcome) ?? 0) + 1);
  const refusals = [...tally].sort((a, b) => b[1] - a[1]).slice(0, GATEWAY_REFUSALS_SHOWN).map(([w, n]) => `${w} ×${n}`);
  const since = resetClock(gateway.since / 1000, now);
  const head = `${name} (${newest.lane}): ${calls} ${calls === 1 ? 'call' : 'calls'}${since === null ? '' : ` since ${since}`}, ${passed} ${answered[newest.lane]}`;
  const withRefusals = refusals.length === 0 ? head : `${head}; last refusals: ${refusals.join(', ')}`;
  return fetches === 0 ? withRefusals : `${withRefusals}; ${fetches} tool-list ${fetches === 1 ? 'fetch' : 'fetches'} failed`;
}

/** The Kit page's gateway line for Linear (the `kit-gateway` row's record), from the record `GET /api/kit` answers as `gateway`,
 *  or null when the server has none (an older server). */
export function gatewayLineOf(gateway: GatewayRecordView | undefined, now: Date = new Date()): string | null {
  return gateway === undefined ? null : recordLineOf('Gateway', { live: 'passed', shadow: 'would pass' }, gateway, now);
}

/** The Kit page's second gateway line (final review I1): the OAuth services' record (the `kit-gateway-oauth` row's, answered as
 *  `gatewayOAuth`), the shadow record its Live confirm points at; null when the server has none. A tool's own error
 *  (`tool-error`) counts as answered, and a failed catalog fetch is no call and is counted apart. */
export function gatewayOAuthLineOf(gateway: GatewayRecordView | undefined, now: Date = new Date()): string | null {
  return gateway === undefined ? null : recordLineOf('Gateway, Kit OAuth services', { live: 'answered', shadow: 'would pass' }, gateway, now);
}

/** The lines under the second gateway line (review 4749 F9b): one per service whose last tool-list fetch failed, naming the
 *  service, the refusal word (shown as the record shows its refusals, the word itself) and when. The record keys a failure by the
 *  gateway service, which is a Services row's `adapter`, not its `service` key (review 4749 m3); a row with no adapter has none.
 *  Only a row the Services part reads as signed in is named: an expired or signed-out service's failure is not news. Empty when
 *  the record holds none, or from a server older than the field. */
export function gatewayCatalogFailedLines(
  gateway: GatewayRecordView | undefined, services: readonly SignInService[] | null, now: Date = new Date(),
): readonly string[] {
  const failed = gateway?.catalogFailed;
  if (failed === undefined || services === null) return [];
  return services.flatMap((s) => {
    if (s.state !== 'signed-in' || s.adapter === null || !Object.hasOwn(failed, s.adapter)) return [];
    const f = failed[s.adapter]!;
    const at = resetClock(f.at / 1000, now);
    return [`${s.service}: the last tool-list fetch failed (${f.word})${at === null ? '' : ` at ${at}`}`];
  });
}

const GATEWAY_LANES: readonly GatewayRecordRow['lane'][] = ['live', 'shadow'];

/** The gateway record as read off the wire, or null for one this console cannot read (shown as no line, never as an empty record). */
function gatewayOf(v: unknown): GatewayRecordView | null {
  if (!isRecord(v) || !isRecord(v['counts']) || !Array.isArray(v['last']) || typeof v['since'] !== 'number') return null;
  const counts: GatewayRecordView['counts'] = { live: {}, shadow: {} };
  for (const lane of GATEWAY_LANES) {
    const of = v['counts'][lane];
    if (!isRecord(of)) return null;
    for (const [k, n] of Object.entries(of)) { if (!isCount(n)) return null; counts[lane][k] = n; }
  }
  const last: GatewayRecordRow[] = [];
  for (const r of v['last']) {
    if (!isRecord(r) || typeof r['at'] !== 'number' || !isRecord(r['launch']) || typeof r['service'] !== 'string' || typeof r['tool'] !== 'string'
      || !isOneOf(GATEWAY_LANES, r['lane']) || typeof r['outcome'] !== 'string') return null;
    const l = r['launch'];
    if ((l['kind'] !== 'fleet' && l['kind'] !== 'hand') || typeof l['id'] !== 'string') return null;
    last.push({ at: r['at'], launch: { kind: l['kind'], id: l['id'] }, service: r['service'], tool: r['tool'], lane: r['lane'], outcome: r['outcome'] });
  }
  const record: GatewayRecordView = { counts, last, since: v['since'] };
  // Review 4749 F9b: the last failed live catalog fetch per service. Absent from an older server (absence permits); an entry this
  // console cannot read is left out, never shown as a failure of no word.
  const failed = v['catalogFailed'];
  if (isRecord(failed)) {
    const entries = Object.entries(failed).flatMap(([service, f]): [string, { word: string; at: number }][] =>
      (isRecord(f) && typeof f['word'] === 'string' && f['word'] !== '' && typeof f['at'] === 'number' ? [[service, { word: f['word'], at: f['at'] }]] : []));
    if (entries.length > 0) record.catalogFailed = Object.fromEntries(entries);
  }
  return record;
}

// ─── The answers, read whole or not at all ─────────────────────────────────────────────────────────────────────────────

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isStr = (v: unknown): v is string => typeof v === 'string';

function partsOf(v: unknown): KitPackageParts | 'unmeasured' | null {
  if (v === 'unmeasured') return v;
  if (!isRecord(v)) return null;
  const { skills, agents, mcpServers, hookEvents } = v;
  return isStrings(skills) && isStrings(agents) && isStrings(mcpServers) && isStrings(hookEvents) ? { skills, agents, mcpServers, hookEvents } : null;
}

function packageOf(v: unknown): KitPackage | null {
  if (!isRecord(v) || !isStr(v['name']) || !isStr(v['version']) || !isStr(v['source']) || v['kind'] !== 'claude-code-plugin') return null;
  const parts = partsOf(v['parts']);
  return parts === null ? null : { name: v['name'], version: v['version'], source: v['source'], kind: v['kind'], parts };
}

function sourceOf(v: unknown): KitSource | null {
  if (!isRecord(v) || !isStr(v['name']) || !isStr(v['location']) || typeof v['trusted'] !== 'boolean' || !isOneOf(KIT_SOURCE_KINDS, v['kind'])) return null;
  return { name: v['name'], kind: v['kind'], location: v['location'], trusted: v['trusted'] };
}

function layerOf(v: unknown): KitLayer | null {
  if (!isRecord(v) || (v['scope'] !== 'role' && v['scope'] !== 'project') || !isStr(v['key']) || !isStrings(v['packages'])) return null;
  return { scope: v['scope'], key: v['key'], packages: v['packages'] };
}

function listOf<T>(v: unknown, one: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) { const r = one(x); if (r === null) return null; out.push(r); }
  return out;
}

/** `GET /api/kit`, or null for an answer this console cannot read. */
export function kitAnswerOf(body: unknown): KitStoreAnswer | null {
  if (!isRecord(body) || body['ok'] !== true || typeof body['seeded'] !== 'boolean') return null;
  const packages = listOf(body['packages'], packageOf);
  const sources = listOf(body['sources'], sourceOf);
  const layers = listOf(body['layers'], layerOf);
  const seededAt = body['seededAt'];
  if (packages === null || sources === null || layers === null || !(seededAt === null || typeof seededAt === 'number')) return null;
  const gateway = body['gateway'] === undefined ? null : gatewayOf(body['gateway']);
  // Kit W5 (final review I1): the OAuth services' record, read by the same reader, apart from Linear's.
  const gatewayOAuth = body['gatewayOAuth'] === undefined ? null : gatewayOf(body['gatewayOAuth']);
  return {
    ok: true, seeded: body['seeded'], seededAt, packages, sources, layers,
    ...(gateway === null ? {} : { gateway }), ...(gatewayOAuth === null ? {} : { gatewayOAuth }),
  };
}

const DRIFT_STATES: readonly DriftRow['state'][] = ['same', 'differs', 'unmeasured'];

function entryOf(v: unknown): KitEntry | null {
  return isRecord(v) && isStr(v['name']) && isStr(v['version']) && typeof v['builtin'] === 'boolean'
    ? { name: v['name'], version: v['version'], builtin: v['builtin'] } : null;
}

function driftRowOf(v: unknown): DriftRow | null {
  if (!isRecord(v) || !isStr(v['sessionId']) || !(v['account'] === null || isStr(v['account'])) || !isStr(v['project']) || !isStr(v['role'])) return null;
  if (!isOneOf(DRIFT_STATES, v['state']) || !(v['why'] === null || isStr(v['why']))) return null;
  const kit = listOf(v['kit'], entryOf);
  const homeOnly = v['homeOnly'];
  if (kit === null || !isStrings(v['loadsNow']) || !isStrings(v['missing']) || !isStrings(v['extra']) || typeof v['userSourceLoads'] !== 'boolean') return null;
  if (!isRecord(homeOnly) || !isStrings(homeOnly['skills']) || !isStrings(homeOnly['agents']) || !isStrings(homeOnly['mcpServers']) || !isCount(homeOnly['foreignHooks'])) return null;
  const why = v['why'];
  // Kit W2: the pin, through the shared reviver; absent (an older server) or a shape this console cannot read shows no pin line.
  const pin = v['pin'] === undefined ? null : reviveKitPinView(v['pin']);
  // Kit W2 fix round 1: what a live pin makes of the launch, through the shared reviver; absent or unreadable shows no launch line.
  const launch = v['launch'] === undefined ? null : reviveKitLaunchView(v['launch']);
  // Review 4421 F4: the ccrc package's state; absent (an older server) or a word this console does not list is `unmeasured`.
  const ccrcPackage: DriftCcrcPackage = isOneOf(CCRC_PACKAGE_STATES, v['ccrcPackage']) ? v['ccrcPackage'] : 'unmeasured';
  return {
    ...(pin === null ? {} : { pin }),
    ...(launch === null ? {} : { launch }),
    ccrcPackage,
    sessionId: v['sessionId'], account: v['account'], project: v['project'], role: v['role'], state: v['state'],
    // A reason this console does not list (a newer server's) is read as none, and `unmeasuredWords(null)` says the generic sentence.
    why: why === null ? null : (isOneOf(DRIFT_UNMEASURED_WORDS, why) ? why : null),
    kit, loadsNow: v['loadsNow'], missing: v['missing'], extra: v['extra'],
    homeOnly: { skills: homeOnly['skills'], agents: homeOnly['agents'], mcpServers: homeOnly['mcpServers'], foreignHooks: homeOnly['foreignHooks'] },
    userSourceLoads: v['userSourceLoads'],
  };
}

/** `GET /api/kit/drift`, or null for an answer this console cannot read. */
export function driftAnswerOf(body: unknown): KitDriftAnswer | null {
  if (!isRecord(body) || body['ok'] !== true) return null;
  const rows = listOf(body['rows'], driftRowOf);
  const census = body['census'];
  const rolesAt = body['rolesAt'];
  if (rows === null || !isRecord(census) || !isCount(census['homesRead']) || !isCount(census['homesUnread']) || !(rolesAt === null || typeof rolesAt === 'number')) return null;
  return { ok: true, rows, census: { homesRead: census['homesRead'], homesUnread: census['homesUnread'] }, rolesAt };
}

function expectationOf(v: unknown): SeedExpectation | null {
  if (!isRecord(v) || !isCount(v['homesRead']) || !isCount(v['homesUnread']) || !isStr(v['digest'])) return null;
  return { homesRead: v['homesRead'], homesUnread: v['homesUnread'], digest: v['digest'] };
}

function planOf(v: unknown): SeedPlan | null {
  if (!isRecord(v) || !isCount(v['homesRead']) || !isStrings(v['homesUnread']) || !isStrings(v['majority'])) return null;
  const packages = listOf(v['packages'], packageOf);
  const sources = listOf(v['sources'], sourceOf);
  const roleLayers = listOf(v['roleLayers'], layerOf);
  const leftOut = listOf(v['leftOut'], (x): SeedPlan['leftOut'][number] | null => (isRecord(x) && isStr(x['name']) && x['reason'] === 'untrusted-source' ? { name: x['name'], reason: 'untrusted-source' } : null));
  if (packages === null || sources === null || roleLayers === null || leftOut === null) return null;
  return { homesRead: v['homesRead'], homesUnread: v['homesUnread'], packages, sources, roleLayers, majority: v['majority'], leftOut };
}

/** `GET /api/kit/seed`, or null for an answer this console cannot read. */
export function seedAnswerOf(body: unknown): KitSeedAnswer | null {
  if (!isRecord(body) || body['ok'] !== true) return null;
  if (body['seeded'] === true) return { ok: true, seeded: true };
  if (body['seeded'] !== false) return null;
  const plan = planOf(body['plan']);
  const expect = expectationOf(body['expect']);
  const held = body['roleLayersHeld'];
  if (plan === null || expect === null || !isStrings(held)) return null;
  return { ok: true, seeded: false, plan, expect, roleLayersHeld: held };
}

// ─── The reads, every answer read (a refusal and a 404 included) ───────────────────────────────────────────────────────

/** What one of the three reads answered: its view, or why it has none. Each is its own state, none folded into another: a server
 *  without the read (`absent`), a refusal with its word (`refused`), an answer this console cannot read (`unreadable`), and a
 *  request that got no answer (`no-answer`). */
export type KitRead<T> =
  | { readonly kind: 'view'; readonly view: T }
  | { readonly kind: 'absent' }
  | { readonly kind: 'refused'; readonly word: string | null }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'no-answer' };

export const KIT_NO_ANSWER = { kind: 'no-answer' } as const;

function readKit<T>(status: number, body: unknown, of: (b: unknown) => T | null): KitRead<T> {
  if (status >= 200 && status < 300) {
    const view = of(body);
    return view === null ? { kind: 'unreadable' } : { kind: 'view', view };
  }
  if (status === 404) return { kind: 'absent' };
  return { kind: 'refused', word: bodyWordOf(body) };
}

export const readKitStore = (status: number, body: unknown): KitRead<KitStoreAnswer> => readKit(status, body, kitAnswerOf);
export const readKitDrift = (status: number, body: unknown): KitRead<KitDriftAnswer> => readKit(status, body, driftAnswerOf);
export const readKitSeed = (status: number, body: unknown): KitRead<KitSeedAnswer> => readKit(status, body, seedAnswerOf);

/** The three parts a read can fail for, by the name the sentence uses. */
export const KIT_PART_NAMES = { store: 'kit store', drift: 'drift', seed: 'seed preview', services: 'service sign-ins' } as const;

/** Why a read has no view, in words naming the part that failed; null for a read that has one. A refusal reads through
 *  `doorWordText`, so no raw word and no status is drawn. */
export function kitReadWords(part: keyof typeof KIT_PART_NAMES, read: KitRead<unknown>): string | null {
  const name = KIT_PART_NAMES[part];
  switch (read.kind) {
    case 'view': return null;
    case 'absent': return KIT_WORDS.absentPart(name);
    case 'refused': return KIT_WORDS.refusedPart(name, doorWordText(read.word));
    case 'unreadable': return KIT_WORDS.unreadablePart(name);
    case 'no-answer': return KIT_WORDS.noAnswerPart(name);
  }
}

// ─── The services part: the console's sign-in to a remote OAuth service (Kit W5) ───────────────────────────────────────

/** The words of the Services part, under the gateway line. Every figure and state is the server's reading; nothing here decides. */
export const SERVICE_WORDS = {
  title: 'Services',
  signIn: 'Sign in',
  signInPasted: 'Use a pasted address',
  checkAgain: 'Check again',
  signOut: 'Sign out',
  finishPaste: 'Finish sign-in',
  pasteLabel: 'The address the browser shows after you approve',
  pasteHelp: 'Approve the sign-in on the service\'s page. The browser then lands on a page that does not load: copy that page\'s address and paste it here.',
  pasteEmpty: 'Paste the address first.',
  noAdapter: 'The gateway has no sign-in for this service yet.',
  unreadableRow: 'The server sent a service this console cannot read.',
  signInGoing: 'Opening the service\'s sign-in page…',
  signInOpened: 'Open the service\'s sign-in page below and approve the sign-in there. Then paste the address it ends on.',
  openSignIn: 'Open the service\'s sign-in page',
  signInNoAddress: 'The server did not send a sign-in address. Try again.',
  signedInNow: 'Signed in.',
  signedOutNow: 'Signed out.',
  nothingToSignOut: 'There was no sign-in to remove.',
  revokeNotConfirmed: 'The service was not confirmed to have revoked the token. Remove ccrc\'s access on the service\'s own page too.',
  toolListUnread: (why: string) => `Signed in, but the tool list could not be fetched: ${why}`,
  checked: (tools: number, dropped: number) => `Checked: ${toolsWords(tools)}${dropped > 0 ? `, ${dropped} left out` : ''}.`,
  droppedLine: (n: number) => `${n} ${n === 1 ? 'tool is' : 'tools are'} left out of the gateway's list.`,
  notice: { ok: 'Signed in.', unknown: 'Sign-in did not finish.' },
} as const;

const toolsWords = (n: number): string => `${n} ${n === 1 ? 'tool' : 'tools'}`;
const dayMonth = (ms: number): string => { const d = new Date(ms); return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`; };

/** The words the sign-in doors and the return notice add to the kit doors' own: the gateway's answers about a service and the
 *  sign-in's. Keyed by the OAuth vocabulary (`KIT_OAUTH_REFUSALS`), so a word added there without a sentence is a compile error. */
type SignInExtraWord = 'service-unmeasured' | 'service-unreachable' | 'service-refused' | 'service-answer-too-large' | 'service-tools-unmeasured'
  | 'service-signed-out' | 'service-sign-in-expired';
export const SIGN_IN_REFUSAL_WORDS: Readonly<Record<KitOauthRefusal | SignInExtraWord, string>> = {
  'origin-unset': "This console's public address is not set on the server, so the automatic return cannot work. Use a pasted address instead.",
  'oauth-metadata-refused': "The service's sign-in details could not be fetched, or were refused. Try again later.",
  'oauth-registration-unoffered': 'The service does not let this console register itself as a client, so it cannot be signed in to from here.',
  'oauth-registration-refused': "The service refused ccrc's registration. Try again later.",
  'oauth-state-unknown': 'That sign-in is not one this server started, or it has already finished. Start it again.',
  'oauth-state-expired': 'That sign-in took too long and expired. Start it again.',
  'oauth-state-used': 'That sign-in was already used. Start it again.',
  'oauth-state-foreign': 'That sign-in was started from another console session. Start it again here.',
  'oauth-denied': "The sign-in was denied on the service's page. Start it again if that was a mistake.",
  'oauth-exchange-refused': 'The service refused to exchange the sign-in for access. Start it again.',
  'oauth-busy': 'A sign-in, check or sign-out for this service is already running. Wait, then try again.',
  'kit-service-unknown': 'This server does not know that service.',
  'service-unmeasured': "The server could not read this service's stored sign-in, so nothing was changed.",
  'service-unreachable': 'The service could not be reached. Try again.',
  'service-refused': 'The service refused the request.',
  'service-answer-too-large': "The service's answer was too large to use.",
  'service-tools-unmeasured': "The service's tool list could not be read.",
  'service-signed-out': 'You are not signed in to this service. Sign in first.',
  'service-sign-in-expired': 'Your sign-in to this service has expired. Sign in again.',
};

/** A sign-in word in words: its own sentence, else the kit doors' and the gate's, else the generic one. The raw word is never drawn. */
export function signInRefusalText(word: string | null): string {
  const own: Readonly<Record<string, string>> = SIGN_IN_REFUSAL_WORDS;
  return word !== null && Object.hasOwn(own, word) ? own[word]! : doorWordText(word);
}

/** A sign-in door's refusal in words. */
export function signInRefusalOf(err: unknown): string {
  return signInRefusalText(err instanceof ApiError ? bodyWordOf(err.body) : null);
}

/** The words the callback's account gate sends back when it refuses (final review M8: `oauthRoutes.ts#callbackGate`, the gate asked
 *  with no cap and no step-up), each a sentence about the service's sign-in that could not finish, not the kit doors' one. */
export const CALLBACK_GATE_WORDS: Readonly<Record<'auth-off' | 'unauthenticated' | 'insecure-origin', string>> = {
  'auth-off': "Sign-in to this console is off, so the service's sign-in could not finish here. Start it again once the console's sign-in is on.",
  'unauthenticated': "Your console session had ended when the service sent you back, so its sign-in could not finish. Sign in to the console, then start it again.",
  'insecure-origin': "This console is not on a secure address, so the service's sign-in could not finish here.",
};

/** The return notice for the `signin` word the callback sent back: `signed-in`, a word of the sign-in vocabulary, a refusal of the
 *  callback's account gate, or the generic line for anything else (including a value no server of ours sends). The raw value is
 *  never drawn. */
export function signInNoticeOf(word: string): { readonly tone: 'ok' | 'warn'; readonly text: string } {
  if (word === 'signed-in') return { tone: 'ok', text: SERVICE_WORDS.notice.ok };
  const own: Readonly<Record<string, string>> = SIGN_IN_REFUSAL_WORDS;
  if (Object.hasOwn(own, word)) return { tone: 'warn', text: own[word]! };
  const gate: Readonly<Record<string, string>> = CALLBACK_GATE_WORDS;
  if (Object.hasOwn(gate, word)) return { tone: 'warn', text: gate[word]! };
  // The callback also answers `store-unavailable`; the kit doors' sentence covers it.
  const door: Readonly<Record<string, string>> = DOOR_REFUSAL_WORDS;
  if (word === 'store-unavailable' && Object.hasOwn(door, word)) return { tone: 'warn', text: door[word]! };
  return { tone: 'warn', text: SERVICE_WORDS.notice.unknown };
}

/** The `signin` parameter of a query string, taken once: its value and the query without it, or null when there is none. */
export function takeSignInParam(search: string): { readonly word: string; readonly rest: string } | null {
  const params = new URLSearchParams(search);
  if (!params.has('signin')) return null;
  const word = params.get('signin') ?? '';
  params.delete('signin');
  const rest = params.toString();
  return { word, rest: rest === '' ? '' : `?${rest}` };
}

/** One service's state in words: "Signed in on 2 Dec, 18 tools", "Sign-in expired", "Not signed in", "Not measured: <why>". */
export function serviceStateLine(s: SignInService): string {
  switch (s.state) {
    case 'signed-in': {
      const on = s.signedInAt === null ? 'Signed in' : `Signed in on ${dayMonth(s.signedInAt)}`;
      return s.tools === null ? `${on}, tools not measured` : `${on}, ${toolsWords(s.tools)}`;
    }
    case 'expired': return 'Sign-in expired';
    case 'signed-out': return 'Not signed in';
    case 'unmeasured': return `Not measured: ${s.detail === undefined || s.detail === '' ? 'no reason was given' : s.detail}`;
  }
}

/** The fallback line: how many homes hold their own sign-in to the host. Shown for a service with no adapter and for one whose
 *  gateway lane is not live, since the home's own sign-in is then what a session uses. Null when no home census was read. */
export function serviceHomesLine(homes: SignInService['homes']): string | null {
  if (homes === null) return null;
  if (homes.m === 0) return 'No home was read';
  if (homes.unmeasured >= homes.m) return 'Not measured on any home';
  const base = `Signed in on ${homes.n} of ${homes.m} ${homes.m === 1 ? 'home' : 'homes'}`;
  return homes.unmeasured > 0 ? `${base}, ${homes.unmeasured} not measured` : base;
}

/** The authorization address a sign-in answered, or null for an answer with none or one that is no web address. */
export function authorizeUrlOf(answer: unknown): string | null {
  if (!isRecord(answer) || typeof answer['authorizeUrl'] !== 'string') return null;
  try {
    const u = new URL(answer['authorizeUrl']);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

const isRevoked = (v: unknown): boolean => v === 'revoked' || v === 'skipped';

/** The words of a sign-out answer. */
export function signOutWords(body: unknown): readonly string[] {
  if (!isRecord(body) || body['ok'] !== true) return [];
  if (body['signedOut'] === false) return [SERVICE_WORDS.nothingToSignOut];
  const r = body['revoked'];
  const confirmed = isRecord(r) && isRevoked(r['refresh']) && isRevoked(r['access']);
  return confirmed ? [SERVICE_WORDS.signedOutNow] : [SERVICE_WORDS.signedOutNow, SERVICE_WORDS.revokeNotConfirmed];
}

/** The words of a Check again answer. */
export function checkWords(body: unknown): readonly string[] {
  if (!isRecord(body) || body['ok'] !== true || !isCount(body['tools'])) return [];
  return [SERVICE_WORDS.checked(body['tools'], isCount(body['dropped']) ? body['dropped'] : 0)];
}

/** The words of the paste door's answer: signed in, and the tool list's own state when it could not be fetched. */
export function pasteFinishWords(body: unknown): readonly string[] {
  if (!isRecord(body) || body['ok'] !== true) return [];
  const c = body['catalog'];
  if (isRecord(c) && c['ok'] === false) return [SERVICE_WORDS.toolListUnread(signInRefusalText(typeof c['word'] === 'string' ? c['word'] : null))];
  return [SERVICE_WORDS.signedInNow];
}

function serviceOf(v: unknown): SignInService | null {
  if (!isRecord(v) || !isStr(v['service']) || !isStr(v['host']) || !(v['adapter'] === null || isStr(v['adapter']))) return null;
  if (!isOneOf(['signed-in', 'expired', 'signed-out', 'unmeasured'] as const, v['state'])) return null;
  const at = (x: unknown): number | null | undefined => (x === null ? null : isCount(x) ? x : undefined);
  const signedInAt = at(v['signedInAt']);
  // Read by destructuring, not by a quoted key: the archived-work document's `expiresAt` has one reader (`archivedExpiry.ts`, a guard in
  // `switches-history.test.ts`), and this is the sign-in answer's own field, a different fact.
  const { expiresAt: rawExpiresAt } = v;
  const expiresAt = at(rawExpiresAt);
  const tools = at(v['tools']);
  if (signedInAt === undefined || expiresAt === undefined || tools === undefined || !isCount(v['dropped'])) return null;
  const h = v['homes'];
  let homes: SignInService['homes'];
  if (h === null) homes = null;
  else if (isRecord(h) && isCount(h['n']) && isCount(h['m']) && isCount(h['unmeasured'])) homes = { n: h['n'], m: h['m'], unmeasured: h['unmeasured'] };
  else return null;
  const out: SignInService = { service: v['service'], host: v['host'], adapter: v['adapter'], state: v['state'], signedInAt, expiresAt, tools, dropped: v['dropped'], homes };
  if (isStr(v['detail'])) out.detail = v['detail'].slice(0, 300);
  return out;
}

/** `GET /api/kit/services`, or null for an answer this console cannot read (whole or not at all). */
export function servicesAnswerOf(body: unknown): KitServicesAnswer | null {
  if (!isRecord(body) || body['v'] !== 1) return null;
  const services = listOf(body['services'], serviceOf);
  return services === null ? null : { v: 1, services };
}

export const readKitServices = (status: number, body: unknown): KitRead<KitServicesAnswer> => readKit(status, body, servicesAnswerOf);

/** Where the OAuth services' gateway lane stands, as the Services part reads it: `live` or `shadow` from the lane's row, `absent`
 *  when the answer lists lanes but none is this one, `unread` when the read failed or its answer is not a list of lanes (an older or
 *  shape-wrong answer, landing fix of #4090: the page threw on one), `pending` until it answers. Only `live` hides the fallback
 *  line, so nothing is hidden on a guess. */
export type OauthLane = 'pending' | 'live' | 'shadow' | 'absent' | 'unread';

/** The lane-arm answer (`GET /api/coord/lane-arm`, read unchecked) as an {@link OauthLane}. Never throws on any input. */
export function oauthLaneOf(body: unknown): Exclude<OauthLane, 'pending'> {
  const lanes = isRecord(body) ? body['lanes'] : undefined;
  if (!Array.isArray(lanes)) return 'unread';
  const row: unknown = lanes.find((l: unknown) => isRecord(l) && l['lane'] === KIT_GATEWAY_OAUTH_LANE);
  if (row === undefined) return 'absent';
  const live = isRecord(row) ? row['live'] : undefined;
  return live === true ? 'live' : live === false ? 'shadow' : 'unread';
}
