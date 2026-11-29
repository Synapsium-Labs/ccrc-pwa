// The Kit place's words and its pure readers (Kit W1 Task B1; spec "Kit", §10, the console part). Ring L1, context C12: no React, no
// store, no DOM, no clock and no `lib/api.ts`. It imports L0 shared vocabulary, `lib/wire.ts` and the `ApiError` leaf only. The
// screen (`KitScreen.tsx`, L4) draws what these answer.
//
// NO RAW WORD IS EVER SHOWN. Every drift reason, every kit refusal and every door refusal (the kit doors' own words, the account
// gate's, the step-up's) has one sentence here, keyed so that a word the vocabulary lists gain without a sentence is a compile error
// (the maps are `Record`s over the lists' types) and `kit-words.test.ts` holds each list to its sentences. A word with no sentence, a
// body with no word and a failure that is no refusal read as ONE generic sentence, never as the server's text.
//
// THE CONSOLE NEVER DECIDES WHAT A DOOR DECIDES. Nothing here says whether a layer widens or a seed is stale: the screen sends the
// layer or the preview's expectation and the door answers. What is here is reading: the three answers whole or not at all, the rows'
// order, the picker's choices and the sentences.
import { FLEET_ROLE_NAMES } from '../../../shared/fleetRoles';
import {
  KIT_CCRC_PACKAGE, KIT_REFUSALS, type DriftRow, type DriftUnmeasured, type KitDriftAnswer, type KitEventWire, type KitLayer, type KitPackage,
  type KitPackageParts, type KitRefusal, type KitSeedAnswer, type KitSource, type KitStoreAnswer, type SeedExpectation, type SeedPlan,
} from '../../../shared/kit';
import { ApiError } from '../lib/apiError';
import { isCount, isOneOf, isRecord } from '../lib/wire';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const KIT_WORDS = {
  title: 'Kit',
  readAgain: 'Read again',
  loading: 'Reading the kit…',
  absent: 'This server has no kit.',
  unread: (error: string) => `The kit could not be read (${error}).`,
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
  if (why === null) return 'This session was not measured.';
  if (isOneOf(DRIFT_UNMEASURED_WORDS, why)) {
    return why.startsWith('kit-refused:') ? KIT_REFUSAL_WORDS[why.slice('kit-refused:'.length) as KitRefusal] : UNMEASURED_BASE[why as keyof typeof UNMEASURED_BASE];
  }
  return 'This session was not measured.';
}

export const DRIFT_STATE_LABEL: Readonly<Record<DriftRow['state'], string>> = { same: 'Same', differs: 'Differs', unmeasured: 'Unmeasured' };

/** The kit doors' refusal words (`KIT_DOOR_REFUSALS`) and the words the account gate, the step-up and the shared body checks add. */
const DOOR_REFUSAL_WORDS: Readonly<Record<string, string>> = {
  'bad-scope': 'That is not a kind of layer the kit has.',
  'bad-role': 'That is not a role the fleet knows.',
  'bad-project': 'That is not a project name the registry accepts.',
  'unknown-package': 'A package you chose is not in the store. Read again, then pick from the list.',
  'overlord-hook': "The Overlord's layer may not hold a package that carries, or may carry, a hook.",
  'unknown-source': 'That source is no longer in the store. Read again.',
  'census-changed': 'The account homes changed since the preview was read. Read again, then apply the new preview.',
  'already-seeded': 'The store is already seeded. Read again.',
  'role-layers-exist': 'Role layers are already stored, so the seed will not run over them. Clear them first.',
  'no-homes-read': 'No account home could be read, so there is nothing to seed from.',
  'store-unavailable': 'This server has no coordination store for the kit.',
  'store-unreadable': 'The kit store could not be read.',
  'census-unreadable': 'The fleet box could not read the account homes.',
  'ccd-too-old': "The fleet box's ccd is too old to read the account homes. Update the fleet box.",
  'fleet-unmeasured': 'The fleet could not be listed just now, so the sessions were not compared.',
  'auth-off': 'Sign-in is off on this box, so the kit cannot be changed from here.',
  'insecure-origin': 'This console is not on a secure address, so the kit cannot be changed from here.',
  'unauthenticated': 'You are not signed in. Sign in, then try again.',
  'unsupported': 'The fleet box does not support this yet. Update the fleet box.',
  'step-up-required': "Confirm it's you, then press the button again.",
  'step-up-locked': "Confirming it's you is locked on this device. Sign out and sign in again, then try once more.",
  'bad-request': 'The console sent something the server could not read. Reload, then try again.',
  'write-failed': 'The server could not save that. Try again.',
};

/** The refusal word an error carries in its body, or null. */
function wordOf(err: unknown): string | null {
  if (!(err instanceof ApiError) || !isRecord(err.body)) return null;
  const w = err.body['error'];
  return typeof w === 'string' ? w : null;
}

/** A door's refusal in words: the word's sentence, or the generic one for a word this console does not know, a body with none and
 *  a failure that is no refusal. The raw word and the server's text are never drawn. */
export function kitRefusalText(err: unknown): string {
  const w = wordOf(err);
  return w !== null && Object.hasOwn(DOOR_REFUSAL_WORDS, w) ? DOOR_REFUSAL_WORDS[w]! : KIT_WORDS.refusedGeneric;
}

// ─── Drift ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** "N of M sessions differ, K unmeasured": N the rows that differ, M every row, K the rows not measured. */
export function driftSummary(rows: readonly DriftRow[]): string {
  const differ = rows.filter((r) => r.state === 'differs').length;
  const unmeasured = rows.filter((r) => r.state === 'unmeasured').length;
  return `${differ} of ${rows.length} sessions differ, ${unmeasured} unmeasured`;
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

/** The picker's choices: store packages not already in the layer, never the built-in `ccrc`, sorted. */
export function addChoicesOf(store: readonly KitPackage[], inLayer: readonly string[]): string[] {
  const held = new Set(inLayer);
  return store.map((p) => p.name).filter((n) => n !== KIT_CCRC_PACKAGE && !held.has(n)).sort(compare);
}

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
export function seedLeftOutLines(leftOut: SeedPlan['leftOut']): string[] {
  return leftOut.map((l) => `${l.name}: ${LEFT_OUT_REASON[l.reason] ?? 'it was left out'}.`);
}

/** The line naming the roles whose stored layers make Apply refuse, or null when none stands. */
export function seedRoleLayersHeldLine(held: readonly string[]): string | null {
  return held.length === 0 ? null : `Layers are already stored for these roles: ${held.join(', ')}. Apply will refuse until they are cleared.`;
}

/** "3 homes read, 1 home not read". */
export function seedCountsLine(plan: SeedPlan): string {
  const read = `${plan.homesRead} ${plan.homesRead === 1 ? 'home' : 'homes'} read`;
  const unread = plan.homesUnread.length;
  return `${read}, ${unread} ${unread === 1 ? 'home' : 'homes'} not read${unread > 0 ? ` (${plan.homesUnread.join(', ')})` : ''}`;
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
  if (!isRecord(v) || !isStr(v['name']) || !isStr(v['location']) || typeof v['trusted'] !== 'boolean' || !isStr(v['kind'])) return null;
  return { name: v['name'], kind: v['kind'] as KitSource['kind'], location: v['location'], trusted: v['trusted'] };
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
  const events: KitEventWire[] = Array.isArray(body['events']) ? (body['events'] as KitEventWire[]) : [];
  return { ok: true, seeded: body['seeded'], seededAt, packages, sources, layers, events };
}

function driftRowOf(v: unknown): DriftRow | null {
  if (!isRecord(v) || !isStr(v['sessionId']) || !(v['account'] === null || isStr(v['account'])) || !isStr(v['project']) || !isStr(v['role'])) return null;
  if (!isOneOf(['same', 'differs', 'unmeasured'] as const, v['state']) || !(v['why'] === null || isStr(v['why']))) return null;
  if (!isStrings(v['missing']) || !isStrings(v['extra'])) return null;
  return v as unknown as DriftRow;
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
