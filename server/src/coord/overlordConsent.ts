// The start consent's deciders (Overlord spec §3.2.1, C83 to C85; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Tasks 5 to 7). Ring L1, context C5: what the consent reads as, what its door does with a body, and what Retire does to it, from
// facts the store gathered. No fs, no clock, no randomness; the writer module (`overlordConsentStore.ts`) and the doors act.
//
// THE READ. A row that is absent reads `unconfirmed` (`never`); `off` reads `off`; `on` reads `on` unless the start lane holds its
// record (`overlord_autostart.heldOpKey` equal to the row's `opKey`, set at a boot after a build without the lane), when it reads
// `unconfirmed` (`held`) until the operator confirms again. A row or held mark that cannot be read reads `unmeasured`, never folded
// into a wait or into `off`.
import type { PoolSet } from '../../../shared/poolset.js';
import { parseAccountPools, parseOverlordModel, type OverlordModelClass } from '../../../shared/overlord-designation.js';
import {
  isConsentLaneList, type ConsentDoorBody, type ConsentLane, type ConsentProposal, type ConsentStartsWith, type ConsentState,
  type ConsentValuesWire, type ConsentWire,
} from '../../../shared/overlord-consent.js';
import { resolvedAccountPool } from '../poolrule.js';
import { overlordAccounts, type AccountFacts } from './overlordDesignation.js';
import type { AutoStartCause, AutoStartGate, AutoStartStop, AutoStartVerdictWord } from '../../../shared/overlord-autostart.js';
import { authorityEntry, canonicalAuthorityMove } from './overlordAuthority.js';

/** One confirmed record's values, as the row carries them: the account set in the operator's order (the record's is sorted). */
export interface ConsentValues {
  readonly opKey: string;
  readonly model: OverlordModelClass;
  readonly accountPools: PoolSet;
  readonly lanes: readonly ConsentLane[];
}

/** `overlord_consent` as the store read it. */
export type ConsentRowSeen =
  | { readonly kind: 'absent' }
  | { readonly kind: 'row'; readonly state: ConsentState; readonly values: ConsentValues; readonly tryAgainAt: number | null }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** The row's count fields, as the lane's stored row carries them (migration 156 holds them). Times are epoch ms, newest last.
 *  `failedStarts` and `recoveries` are the two 24-hour lists; `backoffCount` counts failed starts on `digest`. Declared here, not
 *  in `overlordAutoStart.ts` (which re-exports it), so this file imports nothing back from the decider: no import cycle. */
export interface AutoStartCountsRow {
  readonly failedStarts: readonly number[];
  readonly recoveries: readonly number[];
  readonly backoffCount: number;
  readonly nextTryAt: number | null;
  readonly digest: string | null;
  readonly stopped: AutoStartStop | null;
  readonly wentLiveAt: number | null;
  readonly tryAgainConsumedAt: number | null;
}

/** `overlord_autostart` as the store read it. `lanesSpent` counts only for the record named by `lanesSpentFor`. The pass columns
 *  (`lastOutcome` to `liveGeneration`) are the lane's last pass, written by `overlordAutoStartStore.ts#recordStartPassInTx`. */
export type AutoStartRowSeen =
  | { readonly kind: 'absent' }
  | {
    readonly kind: 'row'; readonly lastBootEpoch: number | null; readonly heldOpKey: string | null;
    readonly lanesSpent: readonly ConsentLane[]; readonly lanesSpentFor: string | null;
    readonly counts: AutoStartCountsRow;
    readonly lastOutcome: AutoStartVerdictWord | null; readonly cause: AutoStartCause | null; readonly gate: AutoStartGate | null;
    readonly probeAskedAt: number | null; readonly attemptId: string | null;
    readonly liveSessionId: string | null; readonly liveGeneration: string | null;
  }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** What the consent reads as. */
export type ConsentRead =
  | { readonly word: 'on'; readonly values: ConsentValues; readonly tryAgainAt: number | null }
  | { readonly word: 'off'; readonly values: ConsentValues }
  | { readonly word: 'unconfirmed'; readonly why: 'never' }
  | { readonly word: 'unconfirmed'; readonly why: 'held'; readonly values: ConsentValues }
  | { readonly word: 'unmeasured'; readonly detail: string };

/** The key a pass records its read of the consent under, and the writer compares again in its own transaction
 *  (`overlordAutoStartStore.ts#recordStartPassInTx`): the word and the record's key, when the read has values. A switch off, a
 *  hold or a new confirm changes it. */
export const consentKeyOf = (read: ConsentRead): string => `${read.word}:${'values' in read ? read.values.opKey : ''}`;

/** The consent's read, from its row and the lane's row. */
export function consentReadOf(row: ConsentRowSeen, autostart: AutoStartRowSeen): ConsentRead {
  if (row.kind === 'unreadable') return { word: 'unmeasured', detail: row.detail };
  if (row.kind === 'absent') return { word: 'unconfirmed', why: 'never' };
  if (row.state === 'off') return { word: 'off', values: row.values };
  if (autostart.kind === 'unreadable') return { word: 'unmeasured', detail: autostart.detail };
  if (autostart.kind === 'row' && autostart.heldOpKey === row.values.opKey) return { word: 'unconfirmed', why: 'held', values: row.values };
  return { word: 'on', values: row.values, tryAgainAt: row.tryAgainAt };
}

/** The class and set a start under the consent uses (C83; review 4831 F1; review 5078 F9): the consent's values while the
 *  designation row is absent or never went live (`designatedTerm` 0, a failed first start or a row Confirm the restore
 *  inserted), and the row's own once a designate has gone live. The one rule: the lane's verdict
 *  (`overlordAutoStart.ts#autoStartVerdict`), the consent actor's check (`overlordDesignationStore.ts#consentActorStands`) and
 *  the console's `startsWith` (`consentStartsWithOf`) each call it. */
export function consentStartValuesOf(
  row: { readonly designatedTerm: number; readonly model: OverlordModelClass; readonly accountPools: PoolSet } | null,
  values: { readonly model: OverlordModelClass; readonly accountPools: PoolSet },
): { readonly model: OverlordModelClass; readonly accountPools: PoolSet } {
  const source = row === null || row.designatedTerm === 0 ? values : row;
  return { model: source.model, accountPools: source.accountPools };
}

/** The consent's read as the console reads it (auto-start PR 4, D-9424): each arm of `ConsentRead` to its wire arm, with the
 *  record's `opKey` dropped (it stays on the server) and `tryAgainPending` true while the operator's Try again waits. */
export function consentWireOf(read: ConsentRead): ConsentWire {
  const valuesOf = (v: ConsentValues): ConsentValuesWire => ({ model: v.model, accountPools: v.accountPools, lanes: v.lanes });
  if (read.word === 'on') return { word: 'on', values: valuesOf(read.values), tryAgainPending: read.tryAgainAt !== null };
  if (read.word === 'off') return { word: 'off', values: valuesOf(read.values) };
  if (read.word === 'unmeasured') return { word: 'unmeasured', detail: read.detail };
  if (read.why === 'never') return { word: 'unconfirmed', why: 'never' };
  return { word: 'unconfirmed', why: 'held', values: valuesOf(read.values) };
}

/** What the product proposes on the confirm (C84, D-9428): class `opus`, and every pool that holds a COUNTED account for that
 *  class, in roster order (`overlordAccounts`' own count: serviceable, not signed out, not switched off), with untagged accounts
 *  only where no pool is tagged at all (C84: "It leaves untagged accounts out when pools exist", C46). So pools that exist but
 *  hold no counted account right now propose the empty set, which counts zero and waits on `overlord-single-account` (Table
 *  3.2a's row 8), never the untagged accounts. The facts are the designation read's own account facts; unread facts (`null`)
 *  propose nothing. A pool with no counted account is left out: a start would find no account in it. */
export function consentProposalOf(f: AccountFacts | null): ConsentProposal | null {
  if (f === null) return null;
  const tagged: string[] = [];
  for (const a of f.roster.accounts) {
    const p = resolvedAccountPool(a.id, a, f.edges);
    if (p.state === 'tagged') for (const name of p.pools) if (!tagged.includes(name)) tagged.push(name);
  }
  // Untagged accounts name no pool, so whether the set admits them changes no pool below.
  const counted = new Set(overlordAccounts({ pools: tagged, untagged: false }, 'opus', f).counted);
  const pools: string[] = [];
  for (const a of f.roster.accounts) {
    if (!counted.has(a.id)) continue;
    const p = resolvedAccountPool(a.id, a, f.edges);
    if (p.state === 'tagged') for (const name of p.pools) if (!pools.includes(name)) pools.push(name);
  }
  return { model: 'opus', accountPools: { pools, untagged: tagged.length === 0 } };
}

/** The class and set a start will use, for the console (review 4869 R1, C83): the row's once a designate has gone live
 *  (`from: 'row'`), else the consent's while it reads `on` or is held (`'consent'`), else the proposal (`'proposal'`); null when
 *  nothing is known (no row, no usable consent, no proposal). Where the first two apply it is `consentStartValuesOf`'s answer. */
export function consentStartsWithOf(
  row: { readonly designatedTerm: number; readonly model: OverlordModelClass; readonly accountPools: PoolSet } | null,
  read: ConsentRead, proposal: ConsentProposal | null,
): ConsentStartsWith | null {
  if (row !== null && row.designatedTerm > 0) {
    // A live row answers its own whatever the consent holds (the rule ignores the second argument for it), so pass the row's.
    const v = consentStartValuesOf(row, row);
    return { model: v.model, accountPools: v.accountPools, from: 'row' };
  }
  if (read.word === 'on' || (read.word === 'unconfirmed' && read.why === 'held')) {
    const v = consentStartValuesOf(row, read.values);
    return { model: v.model, accountPools: v.accountPools, from: 'consent' };
  }
  return proposal === null ? null : { model: proposal.model, accountPools: proposal.accountPools, from: 'proposal' };
}

/** The values an `off` record carries: the row's last values when it has them, else the narrowest (a fresh box's no). */
const NARROWEST_VALUES = { model: 'opus', accountPools: { pools: [], untagged: false }, lanes: [] } as const;
function offValues(read: ConsentRead, opKey: string): ConsentValues {
  const was = read.word === 'on' || read.word === 'off' || (read.word === 'unconfirmed' && read.why === 'held') ? read.values : NARROWEST_VALUES;
  return { opKey, model: was.model, accountPools: was.accountPools, lanes: was.lanes };
}

/** A write of the consent: the record first, then the row. */
export interface ConsentWrite { readonly act: 'write'; readonly state: ConsentState; readonly values: ConsentValues }
/** Why the consent door refuses. `unavailable` is an unmeasured read. */
export type ConsentDoorRefusal = 'consent-off' | 'consent-unconfirmed' | 'unavailable';

/** The consent door's verdict, on the serialiser, over the read made there. `opKey` is the fresh key this act would record. */
export type ConsentDoorVerdict =
  | ConsentWrite
  | { readonly act: 'unchanged' }
  | { readonly act: 'try-again' }
  | { readonly act: 'refuse'; readonly word: ConsentDoorRefusal; readonly detail: string };

/** The consent door's own act word (`try-again`): it picks the door's step, never a refusal sent on the wire, so the coordination
 *  directory's kebab-token census admits it here. The refusal words are `OVERLORD_REFUSALS`' (`shared/refusal.ts`). */
const CONSENT_DOOR_WORD_MAP = { 'try-again': true } as const;
export const isConsentDoorKebab = (word: string): boolean => Object.hasOwn(CONSENT_DOOR_WORD_MAP, word);

export function consentDoorVerdict(body: ConsentDoorBody, read: ConsentRead, opKey: string): ConsentDoorVerdict {
  if ('tryAgain' in body) {
    if (read.word === 'on') return { act: 'try-again' };
    if (read.word === 'off') return { act: 'refuse', word: 'consent-off', detail: 'the start consent is off' };
    if (read.word === 'unconfirmed') {
      return { act: 'refuse', word: 'consent-unconfirmed', detail: `the start consent is not confirmed (${read.why})` };
    }
    return { act: 'refuse', word: 'unavailable', detail: `the start consent could not be read: ${read.detail}` };
  }
  if (body.state === 'on') {
    // A confirm is always a new record with a new key, so a held mark or a spent mark of an earlier confirm no longer matches.
    return { act: 'write', state: 'on', values: { opKey, model: body.model, accountPools: body.accountPools, lanes: body.lanes } };
  }
  if (read.word === 'off') return { act: 'unchanged' };
  return { act: 'write', state: 'off', values: offValues(read, opKey) };
}

/** Retire turns the consent off in every state but `off` (C83): the operator's no is recorded even over a consent that was never
 *  confirmed, and a read that failed is written off too, the safe direction. The verdict asks for the write; the writer's one arm
 *  that writes nothing is the store's (`row-only` with no row, review 4831 F2), where the consent stays `unconfirmed` (review
 *  4869 A2). */
export function retireConsentVerdict(read: ConsentRead, opKey: string): ConsentWrite | { readonly act: 'keep' } {
  return read.word === 'off' ? { act: 'keep' } : { act: 'write', state: 'off', values: offValues(read, opKey) };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const keysAre = (o: Record<string, unknown>, keys: readonly string[]): boolean => {
  const k = Object.keys(o);
  return k.length === keys.length && keys.every((x) => k.includes(x));
};

/** The consent door's body, exactly one of its three shapes and nothing else (open choice 4): `{state: 'on', model, accountPools,
 *  lanes}`, `{state: 'off'}` or `{tryAgain: true}`. `lanes` is a sorted subset of the start's lanes, none twice; the account set
 *  must be one the authority grammar can spell, checked by the grammar itself. Anything else is `null` (400 `bad-request`). */
export function parseConsentBody(v: unknown): ConsentDoorBody | null {
  if (!isRecord(v)) return null;
  if (keysAre(v, ['tryAgain'])) return v['tryAgain'] === true ? { tryAgain: true } : null;
  if (keysAre(v, ['state'])) return v['state'] === 'off' ? { state: 'off' } : null;
  if (!keysAre(v, ['state', 'model', 'accountPools', 'lanes']) || v['state'] !== 'on') return null;
  const model = parseOverlordModel(v['model']);
  const accountPools = parseAccountPools(v['accountPools']);
  const lanes = v['lanes'];
  if (model === null || accountPools === null || !isConsentLaneList(lanes)) return null;
  try {
    authorityEntry(canonicalAuthorityMove({ kind: 'authority-consent', opKey: 'probe', state: 'on', modelClass: model, accountSet: accountPools, lanes }));
  } catch {
    return null;
  }
  return { state: 'on', model, accountPools, lanes: [...lanes] };
}
